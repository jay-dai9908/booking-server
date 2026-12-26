import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import cookieParser from 'cookie-parser';
import prisma from '../../src/prismaClient.js';
import equipmentRoutes from '../../src/routes/equipment.js';
import reservationRoutes from '../../src/routes/reservations.js';
import floorRoutes from '../../src/routes/floor.js';
import { generateToken } from '../../src/middlewares/authMiddleware.js';
import { getBookingBill } from '../../src/services/billing/billService.js';
import { ensureTestPublishedLayout, cleanupTestPublishedLayout } from '../../test/helpers/seedTestLayout.js';
import { dateOnly, toTaipeiDateString } from '../../../shared/time.js';

function startLocalApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/equipment', equipmentRoutes);
  app.use('/api/reservations', reservationRoutes);
  app.use('/api/floor', floorRoutes);

  const server = http.createServer(app);
  return new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', (err) => {
      if (err) return reject(err);
      resolve({
        baseUrl: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise((r) => server.close(r))
      });
    });
  });
}

function shiftYmd(ymd, deltaDays) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0)).toISOString().slice(0, 10);
}

test('Round 64: EquipmentConfig day-scope matrix, weekday pricing, 0-dollar safety, quote/create parity, and snapshot immutability', async (t) => {
  const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const todayStr = toTaipeiDateString(new Date());

  // Pick a future Wednesday (+14..+24 days), Friday (+2 after Wed), Saturday (+3 after Wed), and Monday (+5 after Wed) for self-service
  let wedStr = '';
  for (let off = 14; off <= 24; off++) {
    const cand = shiftYmd(todayStr, off);
    if (new Date(`${cand}T12:00:00Z`).getUTCDay() === 3) {
      wedStr = cand;
      break;
    }
  }
  const friHolidayStr = shiftYmd(wedStr, 2); // Friday manually overridden to holiday
  const satHolidayStr = shiftYmd(wedStr, 3); // Saturday natural holiday
  const selfWeekdayStr = shiftYmd(wedStr, 5); // Monday self-service weekday
  const selfHolidayStr = shiftYmd(wedStr, 6); // Tuesday self-service forced holiday

  const testDateObjs = [wedStr, friHolidayStr, satHolidayStr, selfWeekdayStr, selfHolidayStr].map((d) =>
    dateOnly(d)
  );

  const customIds = [
    `r64_wd_only_${runId}`,
    `r64_hd_only_${runId}`,
    `r64_self_only_${runId}`,
    `r64_no_self_${runId}`,
    `r64_zero_wd_${runId}`
  ];

  let srv = null;
  let origGlobal = null;
  let createdLayoutId = null;
  let equipStaff = null;
  let customerUser = null;
  let passPlan = null;
  let userPass = null;
  const createdSessionIds = [];
  const createdRefs = [];
  let createdBankCode = null;

  t.after(async () => {
    if (srv) await srv.close().catch(() => {});
    if (createdRefs.length > 0) {
      await prisma.payment.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
      await prisma.bookingPrepay.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
      await prisma.bookingPerson.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
      await prisma.bookingEquipment.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
      await prisma.reservation.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    }
    if (createdSessionIds.length > 0) {
      await prisma.session.deleteMany({ where: { id: { in: createdSessionIds } } }).catch(() => {});
    }
    await prisma.dailySetting.deleteMany({ where: { date: { in: testDateObjs } } }).catch(() => {});
    await prisma.equipmentConfig.deleteMany({ where: { id: { in: customIds } } }).catch(() => {});
    if (userPass?.id) await prisma.userPass.delete({ where: { id: userPass.id } }).catch(() => {});
    if (passPlan?.id) await prisma.passPlan.delete({ where: { id: passPlan.id } }).catch(() => {});
    if (createdBankCode) {
      await prisma.paymentMethodConfig.deleteMany({ where: { code: createdBankCode } }).catch(() => {});
    }
    if (customerUser?.id) await prisma.user.delete({ where: { id: customerUser.id } }).catch(() => {});
    if (equipStaff?.id) await prisma.adminUser.delete({ where: { id: equipStaff.id } }).catch(() => {});
    if (origGlobal) {
      await prisma.globalSetting
        .update({
          where: { id: origGlobal.id },
          data: {
            weekday_hourly_price: origGlobal.weekday_hourly_price,
            weekday_unlimited_price: origGlobal.weekday_unlimited_price,
            weekend_hourly_price: origGlobal.weekend_hourly_price,
            weekend_unlimited_price: origGlobal.weekend_unlimited_price
          }
        })
        .catch(() => {});
    }
    await cleanupTestPublishedLayout(prisma, createdLayoutId);
  });

  createdLayoutId = await ensureTestPublishedLayout(prisma);
  srv = await startLocalApp();
  const baseUrl = srv.baseUrl;

  origGlobal = await prisma.globalSetting.findUnique({ where: { id: 1 } });
  if (!origGlobal) {
    origGlobal = await prisma.globalSetting.create({
      data: {
        id: 1,
        weekday_hourly_price: 100,
        weekday_unlimited_price: 550,
        weekend_hourly_price: 150,
        weekend_unlimited_price: 800
      }
    });
  } else {
    await prisma.globalSetting.update({
      where: { id: 1 },
      data: {
        weekday_hourly_price: 100,
        weekday_unlimited_price: 550,
        weekend_hourly_price: 150,
        weekend_unlimited_price: 800
      }
    });
  }

  equipStaff = await prisma.adminUser.create({
    data: {
      name: `R64_Admin_${runId}`,
      password: `r64_pwd_${runId}`,
      role: 'staff',
      permissions: ['equipment', 'reservations', 'seating'],
      is_active: true
    }
  });
  const staffToken = generateToken({
    id: equipStaff.id,
    role: 'admin',
    isSuperAdmin: false,
    name: equipStaff.name,
    token_version: equipStaff.token_version
  });

  const phone = `09640${String(Date.now()).slice(-5)}`;
  customerUser = await prisma.user.create({
    data: {
      line_user_id: `r64_cust_${runId}`,
      name: 'R64測試顧客',
      phone
    }
  });
  const customerToken = generateToken({
    id: customerUser.id,
    typ: 'customer',
    role: 'customer',
    isTemp: false,
    line_user_id: customerUser.line_user_id,
    name: customerUser.name
  });

  passPlan = await prisma.passPlan.create({
    data: {
      code: `r64_pass_${runId}`,
      name: 'R64計次卡',
      pass_type: 'PUNCH_CARD',
      price: 1000,
      total_quota: 10,
      checkout_effect: 'entry_full',
      day_restriction: 'ALL',
      is_active: true
    }
  });
  userPass = await prisma.userPass.create({
    data: {
      pass_code: `PASS-R64-${runId}`,
      user_id: customerUser.id,
      plan_id: passPlan.id,
      plan_name_snapshot: passPlan.name,
      pass_type: 'PUNCH_CARD',
      total_quota: 10,
      remaining_quota: 10,
      day_restriction: 'ALL',
      status: 'ACTIVE',
      payment_status: 'active'
    }
  });

  const bankMethod = await prisma.paymentMethodConfig.create({
    data: {
      code: `r64_bank_${runId}`,
      name: 'R64匯款測試',
      method_type: 'MULTI_BANK',
      is_enabled: true,
      bank_accounts_json: [{ bank_code: '822', bank_name: '測試銀行', account_number: '000012345678' }]
    }
  });
  createdBankCode = bankMethod.code;

  const ensureSessionsForDate = async (dObj) => {
    const out = [];
    for (const h of [14, 15, 16]) {
      const start_time = `${String(h).padStart(2, '0')}:00`;
      const end_time = `${String(h + 1).padStart(2, '0')}:00`;
      let s = await prisma.session.findUnique({ where: { session_date_start_time: { session_date: dObj, start_time } } });
      if (!s) {
        s = await prisma.session.create({ data: { session_date: dObj, start_time, end_time, max_capacity: 16 } });
        createdSessionIds.push(s.id);
      }
      out.push(s);
    }
    return out;
  };

  const wedSessions = await ensureSessionsForDate(dateOnly(wedStr));
  const friSessions = await ensureSessionsForDate(dateOnly(friHolidayStr));
  const satSessions = await ensureSessionsForDate(dateOnly(satHolidayStr));
  const selfWdSessions = await ensureSessionsForDate(dateOnly(selfWeekdayStr));
  const selfHdSessions = await ensureSessionsForDate(dateOnly(selfHolidayStr));

  // Setup DailySettings
  await prisma.dailySetting.deleteMany({ where: { date: { in: testDateObjs } } });
  await prisma.dailySetting.createMany({
    data: [
      { date: dateOnly(wedStr), is_self_service: false, day_type: 'weekday', price_type: 'weekday' },
      { date: dateOnly(friHolidayStr), is_self_service: false, day_type: 'holiday', price_type: 'holiday' },
      { date: dateOnly(satHolidayStr), is_self_service: false, day_type: 'holiday', price_type: 'holiday' },
      {
        date: dateOnly(selfWeekdayStr),
        is_self_service: true,
        day_type: 'self',
        price_type: 'weekday',
        self_allow_hourly: true,
        self_allow_equipment: true
      },
      {
        date: dateOnly(selfHolidayStr),
        is_self_service: true,
        day_type: 'self',
        price_type: 'holiday',
        self_allow_hourly: true,
        self_allow_equipment: true
      }
    ]
  });

  // 1) Schema & validation tests (POST /api/equipment/admin and PUT /api/equipment/admin/:id)
  const negRateRes = await fetch(`${baseUrl}/api/equipment/admin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
    body: JSON.stringify({
      id: customIds[0],
      name: '僅平日測試板',
      hourly_rate: 120,
      total_stock: 4,
      weekday_hourly_rate: -10
    })
  });
  assert.equal(negRateRes.status, 422);

  const createSpecs = [
    {
      id: customIds[0],
      name: '僅平日優惠板',
      total_stock: 5,
      hourly_rate: 120,
      daily_cap: 500,
      weekday_enabled: true,
      holiday_enabled: false,
      self_enabled: false,
      weekday_hourly_rate: 70,
      weekday_daily_cap: 250
    },
    {
      id: customIds[1],
      name: '僅假日板',
      total_stock: 5,
      hourly_rate: 140,
      daily_cap: 600,
      weekday_enabled: false,
      holiday_enabled: true,
      self_enabled: false
    },
    {
      id: customIds[2],
      name: '僅半自助板',
      total_stock: 5,
      hourly_rate: 150,
      daily_cap: 700,
      weekday_enabled: false,
      holiday_enabled: false,
      self_enabled: true,
      weekday_hourly_rate: 100,
      self_hourly_rate: 85,
      self_daily_cap: 320,
      self_stock: 2
    },
    {
      id: customIds[3],
      name: '平假復選無半自助板',
      total_stock: 5,
      hourly_rate: 110,
      daily_cap: 480,
      weekday_enabled: true,
      holiday_enabled: true,
      self_enabled: false,
      weekday_hourly_rate: 90
    },
    {
      id: customIds[4],
      name: '零元平日體驗板',
      total_stock: 5,
      hourly_rate: 100,
      daily_cap: 400,
      weekday_enabled: true,
      holiday_enabled: true,
      self_enabled: true,
      weekday_hourly_rate: 0,
      weekday_daily_cap: 0, // <=0 normalizes to null -> falls back to base daily_cap 400
      self_hourly_rate: null
    }
  ];

  for (const spec of createSpecs) {
    const res = await fetch(`${baseUrl}/api/equipment/admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
      body: JSON.stringify(spec)
    });
    assert.equal(res.status, 201, `create ${spec.id} should succeed`);
  }

  // PUT validation: non-numeric cap -> 422, <= 0 cap -> null
  const badCapRes = await fetch(`${baseUrl}/api/equipment/admin/${customIds[0]}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
    body: JSON.stringify({ weekday_daily_cap: 'not_a_number' })
  });
  assert.equal(badCapRes.status, 422);

  const checkZero = await prisma.equipmentConfig.findUnique({ where: { id: customIds[4] } });
  assert.equal(checkZero.weekday_hourly_rate, 0);
  assert.equal(checkZero.weekday_daily_cap, null);

  // 2) /api/equipment/availability across 4 scenarios
  const availWed = await (
    await fetch(`${baseUrl}/api/equipment/availability?date=${wedStr}&sessions=14:00,15:00`)
  ).json();
  assert.equal(availWed.day_price_type, 'weekday');
  const wedIds = new Set(availWed.equipments.map((e) => e.id));
  assert.equal(wedIds.has(customIds[0]), true);
  assert.equal(wedIds.has(customIds[1]), false);
  assert.equal(wedIds.has(customIds[2]), false);
  assert.equal(wedIds.has(customIds[3]), true);
  const wdEq0 = availWed.equipments.find((e) => e.id === customIds[0]);
  assert.equal(wdEq0.hourly_rate, 70);
  assert.equal(wdEq0.daily_cap, 250);
  assert.equal(wdEq0.base_hourly_rate, 120);
  assert.equal(wdEq0.is_weekday_discount, true);
  const zeroWdEq = availWed.equipments.find((e) => e.id === customIds[4]);
  assert.equal(zeroWdEq.hourly_rate, 0);
  assert.equal(zeroWdEq.daily_cap, 400);
  assert.equal(zeroWdEq.is_weekday_discount, true);

  // Friday manually set to holiday must hide weekday-only & NOT apply weekday discount
  const availFriHd = await (
    await fetch(`${baseUrl}/api/equipment/availability?date=${friHolidayStr}&sessions=14:00,15:00`)
  ).json();
  assert.equal(availFriHd.day_price_type, 'holiday');
  const friIds = new Set(availFriHd.equipments.map((e) => e.id));
  assert.equal(friIds.has(customIds[0]), false);
  assert.equal(friIds.has(customIds[1]), true);
  assert.equal(friIds.has(customIds[3]), true);
  const friEq3 = availFriHd.equipments.find((e) => e.id === customIds[3]);
  assert.equal(friEq3.hourly_rate, 110);
  assert.equal(friEq3.is_weekday_discount, false);

  // Self-service weekday: only self_enabled=true boards visible; self_hourly_rate (85) beats weekday_hourly_rate (100);
  // zeroWdEq has self_hourly_rate=null so self weekday falls back to weekday_hourly_rate=0!
  const availSelfWd = await (
    await fetch(`${baseUrl}/api/equipment/availability?date=${selfWeekdayStr}&sessions=14:00,15:00`)
  ).json();
  assert.equal(availSelfWd.day_price_type, 'weekday');
  const selfWdIds = new Set(availSelfWd.equipments.map((e) => e.id));
  assert.equal(selfWdIds.has(customIds[2]), true);
  assert.equal(selfWdIds.has(customIds[3]), false);
  const selfEq2 = availSelfWd.equipments.find((e) => e.id === customIds[2]);
  assert.equal(selfEq2.hourly_rate, 85);
  assert.equal(selfEq2.daily_cap, 320);
  assert.equal(selfEq2.total_stock, 2);
  assert.equal(selfEq2.is_weekday_discount, false);
  const selfZeroEq = availSelfWd.equipments.find((e) => e.id === customIds[4]);
  assert.equal(selfZeroEq.hourly_rate, 0);
  assert.equal(selfZeroEq.is_weekday_discount, true);

  // Self-service forced holiday: selfZeroEq falls back to base 100 (NOT weekday 0)
  const availSelfHd = await (
    await fetch(`${baseUrl}/api/equipment/availability?date=${selfHolidayStr}&sessions=14:00,15:00`)
  ).json();
  assert.equal(availSelfHd.day_price_type, 'holiday');
  const selfHdZeroEq = availSelfHd.equipments.find((e) => e.id === customIds[4]);
  assert.equal(selfHdZeroEq.hourly_rate, 100);
  assert.equal(selfHdZeroEq.is_weekday_discount, false);

  // 3) POST /api/reservations enforces day-scope & snapshot pricing
  const blockedSatRes = await fetch(`${baseUrl}/api/reservations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      session_ids: satSessions.slice(0, 2).map((s) => s.id),
      pax: 1,
      isUnlimited: false,
      equipments: [{ equipment_id: customIds[0], quantity: 1, rental_hours: 2 }]
    })
  });
  assert.equal(blockedSatRes.status, 400);

  // Valid weekday booking with 0-dollar weekday discount board + weekday discounted board
  const wedBookRes = await fetch(`${baseUrl}/api/reservations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      session_ids: wedSessions.map((s) => s.id), // 3 hours -> 300 * 2 pax = 600 seating
      pax: 2,
      isUnlimited: false,
      equipments: [
        { equipment_id: customIds[0], quantity: 1, rental_hours: 2 }, // 70 * 2 = 140
        { equipment_id: customIds[4], quantity: 1, rental_hours: 2 } // 0 * 2 = 0
      ]
    })
  });
  const wedBookJson = await wedBookRes.json();
  assert.equal(wedBookRes.status, 201, `wed booking failed: ${JSON.stringify(wedBookJson)}`);
  const wedRef = wedBookJson.reservation.booking_ref;
  createdRefs.push(wedRef);

  const wedEqRows = await prisma.bookingEquipment.findMany({ where: { booking_ref: wedRef } });
  const wedRow0 = wedEqRows.find((r) => r.equipment_id === customIds[0]);
  const wedRow4 = wedEqRows.find((r) => r.equipment_id === customIds[4]);
  assert.equal(wedRow0.unit_rate, 70);
  assert.equal(wedRow0.daily_cap_snapshot, 250);
  assert.equal(wedRow0.subtotal_price, 140);
  assert.equal(wedRow4.unit_rate, 0);
  assert.equal(wedRow4.daily_cap_snapshot, 400);
  assert.equal(wedRow4.subtotal_price, 0);

  // Mutating EquipmentConfig afterward must NOT affect existing booking bill
  await prisma.equipmentConfig.update({
    where: { id: customIds[0] },
    data: { weekday_hourly_rate: 95, weekday_daily_cap: 450 }
  });
  const wedBillAfterMutate = await getBookingBill(wedRef);
  assert.equal(wedBillAfterMutate.bill.summary.amount_due, 740); // 600 seating + 140 board + 0 zero board

  // Customer modifyBookingEquipment rejects holiday-only board on Wednesday with EQUIPMENT_DAY_NOT_OPEN
  const badModRes = await fetch(`${baseUrl}/api/reservations/${wedRef}/equipment`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      equipments: [{ equipment_id: customIds[1], quantity: 1, rental_hours: 2 }]
    })
  });
  const badModJson = await badModRes.json();
  assert.equal(badModRes.status, 400);
  assert.equal(badModJson.code, 'EQUIPMENT_DAY_NOT_OPEN');

  // 4) Self-service prepay-quote + createReservation parity (self_* rate + zero-dollar weekday fallback)
  const quoteRes = await fetch(`${baseUrl}/api/reservations/prepay-quote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      session_ids: selfWdSessions.slice(0, 2).map((s) => s.id),
      pax: 1,
      isUnlimited: true,
      pass_uses: [{ user_pass_id: userPass.id, persons: 1 }],
      equipments: [
        { equipment_id: customIds[2], quantity: 1, rental_hours: 2 } // self_hourly_rate 85 * 2 = 170
      ]
    })
  });
  const quoteJson = await quoteRes.json();
  assert.equal(quoteRes.status, 200);
  assert.equal(quoteJson.board_amount, 170);
  assert.equal(quoteJson.transfer_amount, 170);
  assert.equal(quoteJson.errors.length, 0);

  // Blocked board on self-service day returns SELF_EQUIPMENT_NOT_OPEN
  const badQuoteRes = await fetch(`${baseUrl}/api/reservations/prepay-quote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      session_ids: selfWdSessions.slice(0, 2).map((s) => s.id),
      pax: 1,
      isUnlimited: true,
      equipments: [{ equipment_id: customIds[3], quantity: 1, rental_hours: 2 }]
    })
  });
  const badQuoteJson = await badQuoteRes.json();
  assert.equal(badQuoteRes.status, 200);
  assert.equal(badQuoteJson.errors[0]?.code, 'SELF_EQUIPMENT_NOT_OPEN');

  const selfBookRes = await fetch(`${baseUrl}/api/reservations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      session_ids: selfWdSessions.slice(0, 2).map((s) => s.id),
      pax: 1,
      isUnlimited: true,
      self_service_ack: true,
      equipments: [{ equipment_id: customIds[2], quantity: 1, rental_hours: 2 }],
      prepay: {
        pass_uses: [{ user_pass_id: userPass.id, persons: 1 }],
        expected_transfer_amount: quoteJson.transfer_amount,
        transfer: { payment_method_code: createdBankCode, selected_bank_info: '822 測試銀行' }
      }
    })
  });
  const selfBookJson = await selfBookRes.json();
  assert.equal(selfBookRes.status, 201, `self booking failed: ${JSON.stringify(selfBookJson)}`);
  const selfRef = selfBookJson.reservation.booking_ref;
  createdRefs.push(selfRef);
  const selfEqRow = await prisma.bookingEquipment.findFirst({ where: { booking_ref: selfRef } });
  assert.equal(selfEqRow.unit_rate, 85);
  assert.equal(selfEqRow.daily_cap_snapshot, 320);

  // 5) Floor addBoardRental on checked-in Friday (holiday override) uses base 110 (not weekday 90)
  const friBookRes = await fetch(`${baseUrl}/api/reservations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      session_ids: friSessions.slice(0, 2).map((s) => s.id),
      pax: 1,
      isUnlimited: false
    })
  });
  const friBookJson = await friBookRes.json();
  assert.equal(friBookRes.status, 201);
  const friRef = friBookJson.reservation.booking_ref;
  createdRefs.push(friRef);

  const ciRes = await fetch(`${baseUrl}/api/floor/${friRef}/check-in`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
    body: JSON.stringify({ seats: [] })
  });
  assert.equal(ciRes.status, 200);

  const addBoardRes = await fetch(`${baseUrl}/api/floor/${friRef}/boards`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
    body: JSON.stringify({
      person_no: 1,
      equipment_id: customIds[3], // base 110, weekday 90
      from_at: '14:00',
      to_at: '16:00'
    })
  });
  const addBoardJson = await addBoardRes.json();
  assert.equal(addBoardRes.status, 200, `addBoard failed: ${JSON.stringify(addBoardJson)}`);
  const addedBoard = await prisma.bookingEquipment.findFirst({
    where: { booking_ref: friRef, equipment_id: customIds[3] }
  });
  assert.equal(addedBoard.unit_rate, 110);
  assert.equal(addedBoard.daily_cap_snapshot, 480);
});
