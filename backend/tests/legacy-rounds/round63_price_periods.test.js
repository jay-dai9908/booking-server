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
import { getEffectiveDailyRates } from '../../src/controllers/reservationController.js';
import { ensureTestPublishedLayout, cleanupTestPublishedLayout } from '../../test/helpers/seedTestLayout.js';
import { dateOnly, toTaipeiDateString } from '../../../shared/time.js';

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
        close: () => new Promise((r) => server.close(r))
      });
    });
  });
}

function shiftYmd(ymd, deltaDays) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0)).toISOString().slice(0, 10);
}

test('Round 63: PricePeriod CRUD, validation, overlap priority, solidify, lifecycle, and safe unpaid lower-price sync', async (t) => {
  const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const todayStr = toTaipeiDateString(new Date());
  const yesterdayStr = shiftYmd(todayStr, -1);
  const tomorrowStr = shiftYmd(todayStr, 1);

  // Pick a future weekday (+14..+25 days) that is Wednesday (dow === 3)
  let targetWeekdayStr = '';
  for (let off = 14; off <= 25; off++) {
    const cand = shiftYmd(todayStr, off);
    const dt = new Date(`${cand}T12:00:00Z`);
    if (dt.getUTCDay() === 3) {
      targetWeekdayStr = cand;
      break;
    }
  }
  const targetSelfStr = shiftYmd(targetWeekdayStr, 1); // Thursday
  const farFutureStr = shiftYmd(todayStr, 90);
  const farFutureEndStr = shiftYmd(todayStr, 92);
  const pastSessionStr = '2002-05-08'; // Wednesday
  const testDates = [
    dateOnly(targetWeekdayStr),
    dateOnly(targetSelfStr),
    dateOnly(pastSessionStr)
  ];

  let srv = null;
  let origGlobal = null;
  let createdLayoutId = null;
  let customerUser = null;
  let sessionsStaff = null;
  let equipmentStaff = null;
  const createdSessionIds = [];
  const createdRefs = [];
  const createdPeriodIds = [];

  t.after(async () => {
    if (srv) await srv.close().catch(() => {});
    if (createdPeriodIds.length > 0) {
      await prisma.pricePeriod.deleteMany({ where: { id: { in: createdPeriodIds } } }).catch(() => {});
    }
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
    await prisma.dailySetting.deleteMany({ where: { date: { in: testDates } } }).catch(() => {});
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
          weekend_unlimited_price: origGlobal.weekend_unlimited_price
        }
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

  sessionsStaff = await prisma.adminUser.create({
    data: {
      name: `R63_Sessions_${runId}`,
      password: `r63_pwd_s_${runId}`,
      role: 'staff',
      permissions: ['sessions'],
      is_active: true
    }
  });
  equipmentStaff = await prisma.adminUser.create({
    data: {
      name: `R63_Equip_${runId}`,
      password: `r63_pwd_e_${runId}`,
      role: 'staff',
      permissions: ['equipment'],
      is_active: true
    }
  });
  const sessionsToken = generateToken({
    id: sessionsStaff.id,
    role: 'admin',
    isSuperAdmin: false,
    name: sessionsStaff.name,
    token_version: sessionsStaff.token_version
  });
  const equipToken = generateToken({
    id: equipmentStaff.id,
    role: 'admin',
    isSuperAdmin: false,
    name: equipmentStaff.name,
    token_version: equipmentStaff.token_version
  });

  const secretPhone = `09963${String(Date.now()).slice(-5)}`; // check-secrets: fake-data
  customerUser = await prisma.user.create({
    data: {
      line_user_id: `r63_user_${runId}`,
      name: 'R63測試秘密顧客姓名',
      phone: secretPhone
    }
  });
  const customerToken = generateToken({
    id: customerUser.id,
    typ: 'customer',
    role: 'customer',
    isTemp: false
  });

  // 1. Permission guard (403 for non-sessions staff)
  const forbiddenRes = await fetch(`${baseUrl}/api/daily-settings/price-periods`, {
    headers: { Authorization: `Bearer ${equipToken}` }
  });
  assert.equal(forbiddenRes.status, 403);

  // 2. Validation 422 cases
  const badPayloads = [
    { name: '', start_date: tomorrowStr, end_date: tomorrowStr, hourly_price: 80 },
    { name: 'X'.repeat(31), start_date: tomorrowStr, end_date: tomorrowStr, hourly_price: 80 },
    { name: '結束早於開始', start_date: targetWeekdayStr, end_date: tomorrowStr, hourly_price: 80 },
    { name: '超過一年', start_date: todayStr, end_date: shiftYmd(todayStr, 366), hourly_price: 80 },
    { name: '壞scope', start_date: tomorrowStr, end_date: tomorrowStr, day_scope: 'vip', hourly_price: 80 },
    { name: '重複星期', start_date: tomorrowStr, end_date: tomorrowStr, days_of_week: [3, 3], hourly_price: 80 },
    { name: '全空價格', start_date: tomorrowStr, end_date: tomorrowStr, hourly_price: null, unlimited_price: null, allow_unlimited: null },
    { name: '負價格', start_date: tomorrowStr, end_date: tomorrowStr, hourly_price: -1 },
    { name: '過去開始日', start_date: yesterdayStr, end_date: tomorrowStr, hourly_price: 80 }
  ];
  for (const payload of badPayloads) {
    const r = await fetch(`${baseUrl}/api/daily-settings/price-periods`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionsToken}`
      },
      body: JSON.stringify(payload)
    });
    assert.equal(r.status, 422, `Expected 422 for payload ${payload.name}`);
  }

  // 3. Setup future sessions & bookings for targetWeekdayStr and targetSelfStr
  const s1 = await prisma.session.create({
    data: { session_date: dateOnly(targetWeekdayStr), start_time: '13:00', end_time: '14:00', max_capacity: 30 }
  });
  const s2 = await prisma.session.create({
    data: { session_date: dateOnly(targetWeekdayStr), start_time: '14:00', end_time: '15:00', max_capacity: 30 }
  });
  const sSelf = await prisma.session.create({
    data: { session_date: dateOnly(targetSelfStr), start_time: '13:00', end_time: '14:00', max_capacity: 20 }
  });
  const sPast = await prisma.session.create({
    data: { session_date: dateOnly(pastSessionStr), start_time: '13:00', end_time: '14:00', max_capacity: 20 }
  });
  createdSessionIds.push(s1.id, s2.id, sSelf.id, sPast.id);

  await prisma.dailySetting.create({
    data: {
      date: dateOnly(targetSelfStr),
      is_self_service: true,
      day_type: 'self',
      allow_unlimited: true
    }
  });

  // Booking A: normal unpaid hourly (2h * 100 = 200)
  const bookResA = await fetch(`${baseUrl}/api/reservations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      session_ids: [s1.id, s2.id],
      pax: 1,
      isUnlimited: false
    })
  });
  assert.equal(bookResA.status, 201);
  const bookDataA = await bookResA.json();
  const refA = bookDataA.reservation.booking_ref;
  createdRefs.push(refA);

  // Booking B: normal unpaid unlimited (1 pax * 550 = 550)
  const bookResB = await fetch(`${baseUrl}/api/reservations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      session_ids: [s1.id],
      pax: 1,
      isUnlimited: true
    })
  });
  assert.equal(bookResB.status, 201);
  const bookDataB = await bookResB.json();
  const refB = bookDataB.reservation.booking_ref;
  createdRefs.push(refB);

  // Booking C: normal with active partial payment (must remain locked!)
  const bookResC = await fetch(`${baseUrl}/api/reservations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      session_ids: [s1.id, s2.id],
      pax: 1,
      isUnlimited: false
    })
  });
  assert.equal(bookResC.status, 201);
  const bookDataC = await bookResC.json();
  const refC = bookDataC.reservation.booking_ref;
  createdRefs.push(refC);
  await prisma.reservation.updateMany({
    where: { booking_ref: refC },
    data: { billing_status: 'partial', amount_received: 50 }
  });
  await prisma.payment.create({
    data: {
      payment_no: `R-R63-${runId}`,
      batch_no: `B-R63-${runId}`,
      booking_ref: refC,
      source: 'pos',
      kind: 'charge',
      status: 'valid',
      method: 'cash',
      amount: 50,
      person_nos: [1],
      breakdown_json: { persons: [{ person_no: 1, amount: 50 }] },
      staff_name: 'R63Staff',
      device_label: '測試'
    }
  });

  // Booking D: fully paid normal booking (must remain locked!)
  const refD = `r63-paid-${runId}`;
  createdRefs.push(refD);
  await prisma.reservation.create({
    data: {
      booking_ref: refD,
      session_id: s1.id,
      user_id: customerUser.id,
      pax: 1,
      status: 'confirmed',
      is_unlimited: false,
      is_paid: true,
      billing_status: 'paid',
      total_amount: 100,
      amount_due: 100,
      amount_received: 100,
      pricing_snapshot: { hourly: 100, unlimited: 550, allow_unlimited: true, is_weekend: false }
    }
  });

  // Booking E: self-service booking with BookingPrepay (must remain locked!)
  const refE = `r63-self-${runId}`;
  createdRefs.push(refE);
  await prisma.reservation.create({
    data: {
      booking_ref: refE,
      session_id: sSelf.id,
      user_id: customerUser.id,
      pax: 1,
      status: 'confirmed',
      is_unlimited: true,
      is_self_service: true,
      total_amount: 550,
      amount_due: 550,
      pricing_snapshot: { hourly: 100, unlimited: 550, allow_unlimited: true, is_weekend: false }
    }
  });
  await prisma.bookingPrepay.create({
    data: {
      booking_ref: refE,
      user_id: customerUser.id,
      total_amount: 550,
      amount_due: 550,
      status: 'pending_payment'
    }
  });

  // 4. Higher-price draft: preview-impact rejects drop & sync returns 422
  const hikePreviewRes = await fetch(`${baseUrl}/api/daily-settings/price-periods/preview-impact`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionsToken}` },
    body: JSON.stringify({
      name: '旺季微調',
      start_date: targetWeekdayStr,
      end_date: targetSelfStr,
      day_scope: 'all',
      hourly_price: 160,
      unlimited_price: 700
    })
  });
  assert.equal(hikePreviewRes.status, 200);
  const hikePreview = await hikePreviewRes.json();
  assert.equal(hikePreview.has_price_increase, true);
  assert.equal(hikePreview.is_pure_price_drop, false);
  assert.equal(hikePreview.eligible_bookings.length, 0);

  const hikeSyncRes = await fetch(`${baseUrl}/api/daily-settings/price-periods`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionsToken}` },
    body: JSON.stringify({
      name: '旺季微調',
      start_date: targetWeekdayStr,
      end_date: targetSelfStr,
      day_scope: 'all',
      hourly_price: 160,
      unlimited_price: 700,
      sync_unpaid_lower_bookings: true
    })
  });
  assert.equal(hikeSyncRes.status, 422);

  // 5. Lower-price draft preview-impact: PII-free + exactly [refA, refB] eligible + 3 protected skipped
  const dropPayload = {
    name: '聖誕特價',
    start_date: targetWeekdayStr,
    end_date: targetSelfStr,
    day_scope: 'all',
    hourly_price: 70,
    unlimited_price: 400,
    priority: 5,
    show_in_price_info: true
  };
  const dropPreviewRes = await fetch(`${baseUrl}/api/daily-settings/price-periods/preview-impact`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionsToken}` },
    body: JSON.stringify(dropPayload)
  });
  assert.equal(dropPreviewRes.status, 200);
  const dropPreview = await dropPreviewRes.json();
  assert.equal(dropPreview.is_pure_price_drop, true);
  assert.equal(dropPreview.has_price_increase, false);
  assert.equal(dropPreview.skipped_protected_count, 3);
  assert.equal(dropPreview.eligible_bookings.length, 2);
  const eligibleRefs = dropPreview.eligible_bookings.map((b) => b.booking_ref).sort();
  assert.deepEqual(eligibleRefs, [refA, refB].sort());

  // Verify zero PII in preview-impact JSON
  const previewJsonStr = JSON.stringify(dropPreview);
  assert.equal(previewJsonStr.includes('R63測試秘密顧客姓名'), false);
  assert.equal(previewJsonStr.includes(secretPhone), false);

  // 6. Create lower-price period WITHOUT sync -> existing bookings MUST stay unchanged
  const createNoSyncRes = await fetch(`${baseUrl}/api/daily-settings/price-periods`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionsToken}` },
    body: JSON.stringify(dropPayload)
  });
  assert.equal(createNoSyncRes.status, 201);
  const createdNoSync = await createNoSyncRes.json();
  const xmasId = createdNoSync.period.id;
  createdPeriodIds.push(xmasId);
  assert.equal(createdNoSync.synced_count, 0);

  const rowABeforeSync = await prisma.reservation.findFirst({ where: { booking_ref: refA } });
  assert.equal(rowABeforeSync.total_amount, 200);
  assert.equal(rowABeforeSync.pricing_snapshot?.hourly, 100);

  // Check getDailySetting & getDailySettingsRange include active_price_period
  const dsRes = await fetch(`${baseUrl}/api/daily-settings?date=${targetWeekdayStr}`);
  assert.equal(dsRes.status, 200);
  const dsJson = await dsRes.json();
  assert.equal(dsJson.active_price_period?.name, '聖誕特價');
  assert.equal(dsJson.active_price_period?.hourly_price, 70);

  const rangeRes = await fetch(`${baseUrl}/api/daily-settings/range?start=${targetWeekdayStr}&end=${targetSelfStr}`);
  assert.equal(rangeRes.status, 200);
  const rangeJson = await rangeRes.json();
  const targetDayItem = rangeJson.find((d) => d.date === targetWeekdayStr);
  assert.equal(targetDayItem?.price_period_name, '聖誕特價');
  assert.equal(targetDayItem?.has_price_override, true);

  // 7. Update period WITH sync_unpaid_lower_bookings: true -> A (200->140) & B (550->400) lowered, C/D/E untouched
  const updateSyncRes = await fetch(`${baseUrl}/api/daily-settings/price-periods/${xmasId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionsToken}` },
    body: JSON.stringify({
      ...dropPayload,
      sync_unpaid_lower_bookings: true
    })
  });
  assert.equal(updateSyncRes.status, 200);
  const updateSyncData = await updateSyncRes.json();
  assert.equal(updateSyncData.synced_count, 2);

  const [afterA, afterB, afterC, afterD, afterE] = await Promise.all([
    prisma.reservation.findFirst({ where: { booking_ref: refA } }),
    prisma.reservation.findFirst({ where: { booking_ref: refB } }),
    prisma.reservation.findFirst({ where: { booking_ref: refC } }),
    prisma.reservation.findFirst({ where: { booking_ref: refD } }),
    prisma.reservation.findFirst({ where: { booking_ref: refE } })
  ]);
  assert.equal(afterA.total_amount, 140);
  assert.equal(afterA.amount_due, 140);
  assert.equal(afterA.pricing_snapshot?.hourly, 70);
  assert.equal(afterA.pricing_snapshot?.synced_price_period_id, xmasId);

  assert.equal(afterB.total_amount, 400);
  assert.equal(afterB.amount_due, 400);
  assert.equal(afterB.pricing_snapshot?.unlimited, 400);

  // Protected C, D, E unchanged
  assert.equal(afterC.pricing_snapshot?.hourly, 100);
  assert.equal(afterD.total_amount, 100);
  assert.equal(afterE.total_amount, 550);

  // Verify AccountingEvent recorded sync with zero PII
  const syncEvent = await prisma.accountingEvent.findFirst({
    where: { event_type: 'price_period_synced_bookings', target_ref: String(xmasId) },
    orderBy: { id: 'desc' }
  });
  assert.ok(syncEvent);
  const eventStr = JSON.stringify(syncEvent);
  assert.equal(eventStr.includes('R63測試秘密顧客姓名'), false);
  assert.equal(eventStr.includes(secretPhone), false);

  // 8. Overlap priority + DailySetting override priority
  const lowPrioRes = await fetch(`${baseUrl}/api/daily-settings/price-periods`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionsToken}` },
    body: JSON.stringify({
      name: '低權重檔期',
      start_date: targetWeekdayStr,
      end_date: targetWeekdayStr,
      day_scope: 'weekday',
      hourly_price: 95,
      priority: 1
    })
  });
  assert.equal(lowPrioRes.status, 201);
  const lowPrioId = (await lowPrioRes.json()).period.id;
  createdPeriodIds.push(lowPrioId);

  let effRates = await getEffectiveDailyRates(prisma, dateOnly(targetWeekdayStr));
  assert.equal(effRates.hourly_price, 70);
  assert.equal(effRates.price_period?.name, '聖誕特價');

  // Single-day override wins over PricePeriod
  await prisma.dailySetting.upsert({
    where: { date: dateOnly(targetWeekdayStr) },
    update: { hourly_price: 88 },
    create: { date: dateOnly(targetWeekdayStr), hourly_price: 88 }
  });
  effRates = await getEffectiveDailyRates(prisma, dateOnly(targetWeekdayStr));
  assert.equal(effRates.hourly_price, 88);
  assert.equal(effRates.unlimited_price, 400);
  assert.equal(effRates.has_daily_override, true);

  // 9. solidifyDailyPrices uses PricePeriod on past session date
  const pastPeriod = await prisma.pricePeriod.create({
    data: {
      name: '歷史檔期固化測試',
      start_date: dateOnly(pastSessionStr),
      end_date: dateOnly(pastSessionStr),
      day_scope: 'weekday',
      hourly_price: 65,
      unlimited_price: 390,
      priority: 1,
      is_active: true
    }
  });
  createdPeriodIds.push(pastPeriod.id);
  await solidifyDailyPrices({ through: dateOnly(pastSessionStr), txOrPrisma: prisma });
  const solidifiedPastDs = await prisma.dailySetting.findUnique({ where: { date: dateOnly(pastSessionStr) } });
  assert.equal(solidifiedPastDs?.hourly_price, 65);
  assert.equal(solidifiedPastDs?.unlimited_price, 390);

  // 10. Lifecycle: upcoming delete, far-future public excluded (>60d), ongoing end-early & edit lock
  const farPeriodRes = await fetch(`${baseUrl}/api/daily-settings/price-periods`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionsToken}` },
    body: JSON.stringify({
      name: '九十天後檔期',
      start_date: farFutureStr,
      end_date: farFutureEndStr,
      day_scope: 'all',
      hourly_price: 85,
      show_in_price_info: true
    })
  });
  assert.equal(farPeriodRes.status, 201);
  const farId = (await farPeriodRes.json()).period.id;
  createdPeriodIds.push(farId);

  const pubRes = await fetch(`${baseUrl}/api/daily-settings/price-periods/public`);
  assert.equal(pubRes.status, 200);
  const pubJson = await pubRes.json();
  assert.ok(pubJson.periods.some((p) => p.id === xmasId));
  assert.equal(pubJson.periods.some((p) => p.id === farId), false);
  const pubStr = JSON.stringify(pubJson);
  assert.equal(pubStr.includes('created_by'), false);

  const delUpcomingRes = await fetch(`${baseUrl}/api/daily-settings/price-periods/${farId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${sessionsToken}` }
  });
  assert.equal(delUpcomingRes.status, 200);

  // Ongoing period (started yesterday) cannot be deleted, cannot move start_date to past, can end-early -> end_date = yesterday
  const ongoingPeriod = await prisma.pricePeriod.create({
    data: {
      name: '進行中測試檔期',
      start_date: dateOnly(yesterdayStr),
      end_date: dateOnly(tomorrowStr),
      day_scope: 'all',
      hourly_price: 75,
      is_active: true
    }
  });
  createdPeriodIds.push(ongoingPeriod.id);

  const delOngoingRes = await fetch(`${baseUrl}/api/daily-settings/price-periods/${ongoingPeriod.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${sessionsToken}` }
  });
  assert.equal(delOngoingRes.status, 422);

  const moveStartPastRes = await fetch(`${baseUrl}/api/daily-settings/price-periods/${ongoingPeriod.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionsToken}` },
    body: JSON.stringify({
      name: '進行中測試檔期',
      start_date: shiftYmd(todayStr, -3),
      end_date: dateOnly(tomorrowStr).toISOString().slice(0, 10),
      day_scope: 'all',
      hourly_price: 75
    })
  });
  assert.equal(moveStartPastRes.status, 422);

  const endEarlyOngoingRes = await fetch(`${baseUrl}/api/daily-settings/price-periods/${ongoingPeriod.id}/end-early`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${sessionsToken}` }
  });
  assert.equal(endEarlyOngoingRes.status, 200);
  const endedOngoing = await endEarlyOngoingRes.json();
  assert.equal(endedOngoing.period.end_date, yesterdayStr);
  assert.equal(endedOngoing.period.status, 'ended');

  // Ended period cannot be updated with PUT
  const editEndedRes = await fetch(`${baseUrl}/api/daily-settings/price-periods/${ongoingPeriod.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionsToken}` },
    body: JSON.stringify({
      name: '想偷改已結束',
      start_date: yesterdayStr,
      end_date: tomorrowStr,
      day_scope: 'all',
      hourly_price: 60
    })
  });
  assert.equal(editEndedRes.status, 422);
});
