import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import cookieParser from 'cookie-parser';
import prisma from '../../src/prismaClient.js';
import dailySettingsRoutes from '../../src/routes/dailySettings.js';
import reservationRoutes from '../../src/routes/reservations.js';
import { generateToken } from '../../src/middlewares/authMiddleware.js';
import { solidifyDailyPrices } from '../../src/services/pricing/solidify.js';
import { getBookingBill } from '../../src/services/billing/billService.js';
import { ensureTestPublishedLayout, cleanupTestPublishedLayout } from '../../test/helpers/seedTestLayout.js';
import { dateOnly } from '../../../shared/time.js';

function startLocalApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/daily-settings', dailySettingsRoutes);
  app.use('/api/reservations', reservationRoutes);

  const server = http.createServer(app);
  return new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', (err) => {
      if (err) return reject(err);
      resolve({
        baseUrl: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

test('Round 62: Global self-service default prices CRUD, validation, permissions, quote, snapshot freeze, and solidify', async (t) => {
  const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const futureSelfWeekday = '2099-09-09'; // Wednesday
  const futureSelfWeekend = '2099-09-12'; // Saturday
  const pastSelfWeekday = '2001-04-04'; // Wednesday
  const testDates = [
    dateOnly(futureSelfWeekday),
    dateOnly(futureSelfWeekend),
    dateOnly(pastSelfWeekday),
  ];

  let srv = null;
  let origGlobal = null;
  let createdLayoutId = null;
  let customerUser = null;
  let sessionsStaff = null;
  let equipmentStaff = null;
  const createdSessionIds = [];
  const createdRefs = [];
  let createdMethodCode = null;

  t.after(async () => {
    if (srv) await srv.close().catch(() => {});
    if (createdRefs.length > 0) {
      await prisma.accountingEvent.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
      await prisma.bookingPrepay.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
      await prisma.bookingPerson.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
      await prisma.bookingEquipment.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
      await prisma.reservation.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    }
    if (createdSessionIds.length > 0) {
      await prisma.session.deleteMany({ where: { id: { in: createdSessionIds } } }).catch(() => {});
    }
    await prisma.dailySetting.deleteMany({ where: { date: { in: testDates } } }).catch(() => {});
    if (createdMethodCode) {
      await prisma.paymentMethodConfig.deleteMany({ where: { code: createdMethodCode } }).catch(() => {});
    }
    if (customerUser?.id) await prisma.user.delete({ where: { id: customerUser.id } }).catch(() => {});
    if (sessionsStaff?.id) await prisma.adminUser.delete({ where: { id: sessionsStaff.id } }).catch(() => {});
    if (equipmentStaff?.id) await prisma.adminUser.delete({ where: { id: equipmentStaff.id } }).catch(() => {});
    if (origGlobal) {
      await prisma.globalSetting.update({
        where: { id: origGlobal.id },
        data: {
          weekday_hourly_price: origGlobal.weekday_hourly_price,
          weekday_unlimited_price: origGlobal.weekday_unlimited_price,
          weekend_hourly_price: origGlobal.weekend_hourly_price,
          weekend_unlimited_price: origGlobal.weekend_unlimited_price,
          self_weekday_hourly_price: origGlobal.self_weekday_hourly_price,
          self_weekday_unlimited_price: origGlobal.self_weekday_unlimited_price,
          self_weekend_hourly_price: origGlobal.self_weekend_hourly_price,
          self_weekend_unlimited_price: origGlobal.self_weekend_unlimited_price,
          equipment_discount_buy_hours: origGlobal.equipment_discount_buy_hours,
        },
      }).catch(() => {});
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
        weekend_unlimited_price: 800,
      },
    });
  } else {
    await prisma.globalSetting.update({
      where: { id: 1 },
      data: {
        weekday_hourly_price: 100,
        weekday_unlimited_price: 550,
        weekend_hourly_price: 150,
        weekend_unlimited_price: 800,
        self_weekday_hourly_price: null,
        self_weekday_unlimited_price: null,
        self_weekend_hourly_price: null,
        self_weekend_unlimited_price: null,
      },
    });
  }

  sessionsStaff = await prisma.adminUser.create({
    data: {
      name: `r62_sess_${runId}`,
      password: `r62_sess_pw_${runId}`,
      role: 'staff',
      permissions: ['sessions'],
      is_active: true,
    },
  });
  equipmentStaff = await prisma.adminUser.create({
    data: {
      name: `r62_eq_${runId}`,
      password: `r62_eq_pw_${runId}`,
      role: 'staff',
      permissions: ['equipment'],
      is_active: true,
    },
  });
  customerUser = await prisma.user.create({
    data: {
      line_user_id: `r62_cust_${runId}`,
      name: 'R62測試顧客',
      phone: `09962${String(Date.now()).slice(-5)}`, // check-secrets: fake-data
    },
  });

  const sessionsToken = generateToken({
    id: sessionsStaff.id,
    role: 'admin',
    isSuperAdmin: false,
    token_version: sessionsStaff.token_version,
  });
  const equipmentToken = generateToken({
    id: equipmentStaff.id,
    role: 'admin',
    isSuperAdmin: false,
    token_version: equipmentStaff.token_version,
  });
  const customerToken = generateToken({
    id: customerUser.id,
    typ: 'customer',
    role: 'customer',
    isTemp: false,
  });

  // 1. Cross-permission checks: equipment-only staff cannot change self_* fields (403),
  //    but sending untouched empty strings ("") when DB is null must NOT trigger false 403!
  const forbiddenRes = await fetch(`${baseUrl}/api/daily-settings/global`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${equipmentToken}` },
    body: JSON.stringify({ self_weekday_unlimited_price: 450 }),
  });
  assert.equal(forbiddenRes.status, 403);
  const forbiddenBody = await forbiddenRes.json();
  assert.equal(forbiddenBody.code, 'PERMISSION_REQUIRED');
  assert.ok(forbiddenBody.required.includes('sessions'));

  const allowedEmptyPassthrough = await fetch(`${baseUrl}/api/daily-settings/global`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${equipmentToken}` },
    body: JSON.stringify({
      equipment_discount_buy_hours: 4,
      self_weekday_hourly_price: '',
      self_weekday_unlimited_price: null,
      self_weekend_hourly_price: '',
      self_weekend_unlimited_price: null,
    }),
  });
  assert.equal(allowedEmptyPassthrough.status, 200);

  // 2. 422 strict integer validations for invalid values
  for (const invalidVal of [-1, 12.5, 10001, 'abc']) {
    const badRes = await fetch(`${baseUrl}/api/daily-settings/global`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionsToken}` },
      body: JSON.stringify({ self_weekday_unlimited_price: invalidVal }),
    });
    assert.equal(badRes.status, 422, `Expected 422 for ${invalidVal}`);
    const badJson = await badRes.json();
    assert.equal(badJson.field, 'self_weekday_unlimited_price');
  }

  // 3. Sessions staff saves numbers (including 0) and audit log captures Chinese labels
  const saveRes = await fetch(`${baseUrl}/api/daily-settings/global`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionsToken}` },
    body: JSON.stringify({
      self_weekday_hourly_price: 90,
      self_weekday_unlimited_price: 450,
      self_weekend_hourly_price: 0,
      self_weekend_unlimited_price: 680,
    }),
  });
  assert.equal(saveRes.status, 200);
  const savedJson = await saveRes.json();
  assert.equal(savedJson.setting.self_weekday_hourly_price, 90);
  assert.equal(savedJson.setting.self_weekday_unlimited_price, 450);
  assert.equal(savedJson.setting.self_weekend_hourly_price, 0);
  assert.equal(savedJson.setting.self_weekend_unlimited_price, 680);

  const getGlobalRes = await fetch(`${baseUrl}/api/daily-settings/global`);
  assert.equal(getGlobalRes.status, 200);
  const fetchedGlobal = await getGlobalRes.json();
  assert.equal(fetchedGlobal.self_weekday_unlimited_price, 450);
  assert.equal(fetchedGlobal.self_weekend_hourly_price, 0);

  const auditEvents = await prisma.accountingEvent.findMany({
    where: { category: 'setting', target_ref: '1' },
    orderBy: { id: 'desc' },
    take: 3,
  });
  assert.ok(
    auditEvents.some((ev) => String(ev.summary || '').includes('半自助平日不限時價格')),
    'Expected setting audit summary to include Chinese label for self_weekday_unlimited_price'
  );

  // 4. Clearing with "" and null returns values to null
  const clearRes = await fetch(`${baseUrl}/api/daily-settings/global`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionsToken}` },
    body: JSON.stringify({
      self_weekend_hourly_price: '',
      self_weekend_unlimited_price: null,
    }),
  });
  assert.equal(clearRes.status, 200);
  const clearedJson = await clearRes.json();
  assert.equal(clearedJson.setting.self_weekend_hourly_price, null);
  assert.equal(clearedJson.setting.self_weekend_unlimited_price, null);
  assert.equal(clearedJson.setting.self_weekday_unlimited_price, 450);

  // Re-set weekend self unlimited to 680 while leaving self_weekend_hourly_price null (fallback to 150)
  await prisma.globalSetting.update({
    where: { id: 1 },
    data: {
      self_weekday_hourly_price: 90,
      self_weekday_unlimited_price: 450,
      self_weekend_hourly_price: null,
      self_weekend_unlimited_price: 680,
    },
  });

  // 5. Quote & Create reservation on self-service weekday -> uses 450, writes pricing_snapshot,
  //    and stays frozen after GlobalSetting changes; daily override > self default!
  createdMethodCode = `r62_bank_${runId}`;
  await prisma.paymentMethodConfig.create({
    data: {
      code: createdMethodCode,
      name: 'R62轉帳測試',
      method_type: 'MULTI_BANK',
      display_instructions: '測試匯款帳號',
      bank_accounts_json: [{ bank: '測試銀行', account: '822-000123456789' }],
      is_enabled: true,
      sort_order: 99,
    },
  });

  await prisma.dailySetting.upsert({
    where: { date: dateOnly(futureSelfWeekday) },
    update: { is_self_service: true, day_type: 'self', hourly_price: null, unlimited_price: null, allow_unlimited: true },
    create: { date: dateOnly(futureSelfWeekday), is_self_service: true, day_type: 'self', hourly_price: null, unlimited_price: null, allow_unlimited: true },
  });
  await prisma.dailySetting.upsert({
    where: { date: dateOnly(futureSelfWeekend) },
    update: { is_self_service: true, day_type: 'self', hourly_price: null, unlimited_price: 620, allow_unlimited: true },
    create: { date: dateOnly(futureSelfWeekend), is_self_service: true, day_type: 'self', hourly_price: null, unlimited_price: 620, allow_unlimited: true },
  });

  const sessWd = await prisma.session.create({
    data: { session_date: dateOnly(futureSelfWeekday), start_time: '14:00', end_time: '15:00', max_capacity: 20 },
  });
  const sessWe = await prisma.session.create({
    data: { session_date: dateOnly(futureSelfWeekend), start_time: '14:00', end_time: '15:00', max_capacity: 20 },
  });
  createdSessionIds.push(sessWd.id, sessWe.id);

  const quoteWdRes = await fetch(`${baseUrl}/api/reservations/prepay-quote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      session_ids: [sessWd.id],
      pax: 2,
      is_unlimited: true,
      equipments: [],
      pass_uses: [],
    }),
  });
  assert.equal(quoteWdRes.status, 200);
  const quoteWd = await quoteWdRes.json();
  assert.equal(quoteWd.total_amount, 900); // 2 * 450 (self_weekday_unlimited_price)

  const quoteWeRes = await fetch(`${baseUrl}/api/reservations/prepay-quote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      session_ids: [sessWe.id],
      pax: 1,
      is_unlimited: true,
      equipments: [],
      pass_uses: [],
    }),
  });
  assert.equal(quoteWeRes.status, 200);
  const quoteWe = await quoteWeRes.json();
  assert.equal(quoteWe.total_amount, 620); // DailySetting override (620) beats self_weekend_unlimited_price (680)

  const createRes = await fetch(`${baseUrl}/api/reservations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      session_ids: [sessWd.id],
      pax: 2,
      isUnlimited: true,
      self_service_ack: true,
      equipments: [],
      prepay: {
        transfer: { payment_method_code: createdMethodCode },
        pass_uses: [],
        expected_transfer_amount: 900,
      },
    }),
  });
  assert.equal(createRes.status, 201);
  const createdJson = await createRes.json();
  const bookingRef = createdJson.booking_ref || createdJson.reservation?.booking_ref;
  createdRefs.push(bookingRef);

  const prepayRow = await prisma.bookingPrepay.findUnique({ where: { booking_ref: bookingRef } });
  assert.equal(prepayRow.pricing_snapshot?.unlimited, 450);
  assert.equal(prepayRow.pricing_snapshot?.hourly, 90);

  // Change GlobalSetting later -> existing booking bill stays 900 because of pricing_snapshot
  await prisma.globalSetting.update({
    where: { id: 1 },
    data: { self_weekday_unlimited_price: 520, self_weekday_hourly_price: 120 },
  });
  const frozenBill = await getBookingBill(bookingRef, prisma);
  assert.equal(frozenBill.bill.summary.amount_due, 900);

  // 6. solidifyDailyPrices on a past self-service day uses self_* defaults
  await prisma.dailySetting.upsert({
    where: { date: dateOnly(pastSelfWeekday) },
    update: { is_self_service: true, day_type: 'self', hourly_price: null, unlimited_price: null, allow_unlimited: true },
    create: { date: dateOnly(pastSelfWeekday), is_self_service: true, day_type: 'self', hourly_price: null, unlimited_price: null, allow_unlimited: true },
  });
  const pastSess = await prisma.session.create({
    data: { session_date: dateOnly(pastSelfWeekday), start_time: '13:00', end_time: '14:00', max_capacity: 16 },
  });
  createdSessionIds.push(pastSess.id);

  await solidifyDailyPrices({ through: pastSelfWeekday, txOrPrisma: prisma });
  const solidifiedDaily = await prisma.dailySetting.findUnique({ where: { date: dateOnly(pastSelfWeekday) } });
  assert.equal(solidifiedDaily.hourly_price, 120);
  assert.equal(solidifiedDaily.unlimited_price, 520);
});
