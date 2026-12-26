import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import express from 'express';
import cookieParser from 'cookie-parser';
import prisma from '../../src/prismaClient.js';
import kioskRoutes from '../../src/routes/kiosk.js';
import dailySettingRoutes from '../../src/routes/dailySettings.js';
import reservationRoutes from '../../src/routes/reservations.js';
import { applyBodyParsers } from '../../src/middlewares/bodyParsers.js';
import { generateToken, getSuperAdminFingerprint } from '../../src/middlewares/authMiddleware.js';
import { processKioskAccess } from '../../src/services/kiosk/accessService.js';
import { getReservationEntryPass } from '../../src/services/kiosk/entryService.js';
import { buildSevenDaysSchedule } from '../../src/services/kiosk/syncService.js';
import { wrapPairKey } from '../../src/services/kiosk/sgk1.js';
import { sendBookingReminderOnce } from '../../src/services/line/reminderService.js';
import { TEMPLATE_KEY_MAP } from '../../src/services/line/templates.js';
import { getDefaultAutoReplySeeds } from '../../src/services/line/autoReplyEngine.js';
import { ensureTestPublishedLayout, cleanupTestPublishedLayout } from '../../test/helpers/seedTestLayout.js';
import { dateOnly, toTaipeiDateString } from '../../../shared/time.js';

function startLocalServer() {
  const app = express();
  applyBodyParsers(app);
  app.use(cookieParser());
  app.use('/api/kiosk', kioskRoutes);
  app.use('/api/daily-settings', dailySettingRoutes);
  app.use('/api/reservations', reservationRoutes);
  app.use((err, _req, res, _next) => {
    res.status(err?.status || 500).json({ error: err?.message || 'Internal error' });
  });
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

function addDaysYmd(ymd, delta) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

test('Round 77: prepay_deadline_hour=24, DailySetting.iron_time full sync, and zero legacy tray/seat-card copy', async (t) => {
  const runId = `${Date.now().toString().slice(-6)}_${Math.random().toString(36).slice(2, 6)}`;
  const todayStr = toTaipeiDateString(new Date());
  const dateA = '2099-12-23';
  const dateB = '2099-12-24';
  const dateC = '2099-12-25';
  const nearDate = addDaysYmd(todayStr, 1);
  const testDates = [dateOnly(dateA), dateOnly(dateB), dateOnly(dateC), dateOnly(todayStr), dateOnly(nearDate)];

  const refEntry = `R77-ENTRY-${runId}`;
  const refRemind = `R77-REM-${runId}`;
  const createdRefs = [refEntry, refRemind];

  let srv = null;
  let layoutId = null;
  let device = null;
  let customer = null;
  let prevKioskSetting = null;
  let prevGlobalSetting = null;
  const prevDailyMap = new Map();
  const createdSessions = [];

  t.after(async () => {
    if (srv) await srv.close();

    await prisma.kioskAccessLog.deleteMany({
      where: {
        OR: [
          { booking_ref: { in: createdRefs } },
          ...(device?.id ? [{ device_id: device.id }] : [])
        ]
      }
    }).catch(() => {});
    await prisma.lineMessageLog.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    await prisma.payment.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    await prisma.bookingPrepay.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    await prisma.bookingPerson.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    await prisma.bookingEquipment.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    await prisma.reservation.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    await prisma.accountingEvent.deleteMany({
      where: {
        OR: [
          { target_ref: { in: [dateA, dateB, dateC, `${dateB},${dateC}`] } },
          { booking_ref: { in: createdRefs } }
        ]
      }
    }).catch(() => {});

    for (const s of createdSessions) {
      await prisma.session.delete({ where: { id: s.id } }).catch(() => {});
    }
    for (const [dStr, prev] of prevDailyMap.entries()) {
      const dObj = dateOnly(dStr);
      if (prev) {
        await prisma.dailySetting.upsert({
          where: { date: dObj },
          update: {
            is_self_service: prev.is_self_service,
            self_allow_hourly: prev.self_allow_hourly,
            self_allow_equipment: prev.self_allow_equipment,
            iron_mode: prev.iron_mode,
            iron_date: prev.iron_date,
            iron_time: prev.iron_time,
            day_type: prev.day_type,
            price_type: prev.price_type
          },
          create: {
            date: dObj,
            is_self_service: prev.is_self_service,
            self_allow_hourly: prev.self_allow_hourly,
            self_allow_equipment: prev.self_allow_equipment,
            iron_mode: prev.iron_mode,
            iron_date: prev.iron_date,
            iron_time: prev.iron_time,
            day_type: prev.day_type,
            price_type: prev.price_type
          }
        }).catch(() => {});
      } else {
        await prisma.dailySetting.deleteMany({ where: { date: dObj } }).catch(() => {});
      }
    }
    if (customer?.id) await prisma.user.delete({ where: { id: customer.id } }).catch(() => {});
    if (device?.id) await prisma.kioskDevice.delete({ where: { id: device.id } }).catch(() => {});
    if (layoutId) await cleanupTestPublishedLayout(prisma, layoutId).catch(() => {});
    if (prevKioskSetting) {
      await prisma.kioskSetting.update({
        where: { id: 1 },
        data: {
          prepay_deadline_hour: prevKioskSetting.prepay_deadline_hour,
          early_minutes: prevKioskSetting.early_minutes,
          after_close_minutes: prevKioskSetting.after_close_minutes
        }
      }).catch(() => {});
    }
    if (prevGlobalSetting) {
      await prisma.globalSetting.update({
        where: { id: 1 },
        data: {
          line_automation_master_enabled: prevGlobalSetting.line_automation_master_enabled,
          line_auto_push_enabled: prevGlobalSetting.line_auto_push_enabled,
          line_auto_reminder_self: prevGlobalSetting.line_auto_reminder_self
        }
      }).catch(() => {});
    }
  });

  srv = await startLocalServer();
  layoutId = await ensureTestPublishedLayout(prisma);

  prevKioskSetting = await prisma.kioskSetting.findUnique({ where: { id: 1 } });
  prevGlobalSetting = await prisma.globalSetting.findUnique({ where: { id: 1 } });
  for (const dStr of [dateA, dateB, dateC, todayStr, nearDate]) {
    prevDailyMap.set(dStr, await prisma.dailySetting.findUnique({ where: { date: dateOnly(dStr) } }));
  }

  await prisma.kioskSetting.upsert({
    where: { id: 1 },
    update: { early_minutes: 30, after_close_minutes: 60, prepay_deadline_hour: 12 },
    create: { id: 1, early_minutes: 30, after_close_minutes: 60, prepay_deadline_hour: 12 }
  });
  await prisma.globalSetting.upsert({
    where: { id: 1 },
    update: {
      line_automation_master_enabled: true,
      line_auto_push_enabled: true,
      line_auto_reminder_self: true
    },
    create: {
      id: 1,
      weekday_hourly_price: 150,
      weekday_unlimited_price: 750,
      weekend_hourly_price: 180,
      weekend_unlimited_price: 1100,
      line_automation_master_enabled: true,
      line_auto_push_enabled: true,
      line_auto_reminder_self: true
    }
  });

  const adminToken = generateToken({
    role: 'admin',
    isSuperAdmin: true,
    name: 'R77SuperAdmin',
    pwd_hash: getSuperAdminFingerprint()
  });

  customer = await prisma.user.create({
    data: {
      line_user_id: `U_r77_${runId}`,
      name: 'R77測試顧客',
      phone: `0977${runId.slice(0, 6).replace(/[^0-9]/g, '1').padEnd(6, '1')}`
    }
  });

  const rawKey = crypto.randomBytes(32);
  device = await prisma.kioskDevice.create({
    data: {
      name: `R77 Test Kiosk ${runId}`,
      key_wrapped: wrapPairKey(rawKey, process.env.JWT_SECRET),
      is_active: true
    }
  });

  await t.test('1. PUT /api/kiosk/settings supports prepay_deadline_hour=24 (23:59) and rejects 25/-1 with 422', async () => {
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`
    };

    const badHigh = await fetch(`${srv.baseUrl}/api/kiosk/settings`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ prepay_deadline_hour: 25 })
    });
    assert.equal(badHigh.status, 422);

    const badLow = await fetch(`${srv.baseUrl}/api/kiosk/settings`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ prepay_deadline_hour: -1 })
    });
    assert.equal(badLow.status, 422);

    const ok24 = await fetch(`${srv.baseUrl}/api/kiosk/settings`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ prepay_deadline_hour: 24 })
    });
    assert.equal(ok24.status, 200);
    const body24 = await ok24.json();
    assert.equal(body24.setting.prepay_deadline_hour, 24);

    // Ensure dateA is self-service
    await prisma.dailySetting.upsert({
      where: { date: dateOnly(dateA) },
      update: { is_self_service: true, day_type: 'self', iron_mode: 'today' },
      create: { date: dateOnly(dateA), is_self_service: true, day_type: 'self', iron_mode: 'today' }
    });

    // At 23:30 the night before (2099-12-22T23:30:00+08:00), transfer_open MUST be true
    const beforeMidnightRes = await fetch(
      `${srv.baseUrl}/api/daily-settings?date=${dateA}&now=${encodeURIComponent('2099-12-22T23:30:00+08:00')}`
    );
    assert.equal(beforeMidnightRes.status, 200);
    const beforeData = await beforeMidnightRes.json();
    assert.equal(beforeData.self_service.prepay_deadline_hour, 24);
    assert.equal(beforeData.self_service.transfer_open, true);

    // At 00:01 on target date (2099-12-23T00:01:00+08:00), transfer_open MUST be false
    const afterMidnightRes = await fetch(
      `${srv.baseUrl}/api/daily-settings?date=${dateA}&now=${encodeURIComponent('2099-12-23T00:01:00+08:00')}`
    );
    assert.equal(afterMidnightRes.status, 200);
    const afterData = await afterMidnightRes.json();
    assert.equal(afterData.self_service.transfer_open, false);
  });

  await t.test('2. Daily & batch APIs validate/store/preserve/clear iron_time and expose iron_text', async () => {
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`
    };

    for (const invalidTime of ['25:00', '17:60', '1700', 'abc']) {
      const badSingle = await fetch(`${srv.baseUrl}/api/daily-settings`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ date: dateA, is_self_service: true, iron_mode: 'today', iron_time: invalidTime })
      });
      assert.equal(badSingle.status, 422, `Single PUT must reject ${invalidTime}`);

      const badBatch = await fetch(`${srv.baseUrl}/api/daily-settings/batch`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ dates: [dateB, dateC], is_self_service: true, iron_mode: 'today', iron_time: invalidTime })
      });
      assert.equal(badBatch.status, 422, `Batch POST must reject ${invalidTime}`);
    }

    // Single PUT save 17:00
    const singleSave = await fetch(`${srv.baseUrl}/api/daily-settings`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        date: dateA,
        is_self_service: true,
        iron_mode: 'today',
        iron_time: '17:00'
      })
    });
    assert.equal(singleSave.status, 200);
    const singleSavedBody = await singleSave.json();
    assert.equal(singleSavedBody.setting.iron_time, '17:00');

    const getSingle = await fetch(`${srv.baseUrl}/api/daily-settings?date=${dateA}`);
    assert.equal(getSingle.status, 200);
    const getSingleBody = await getSingle.json();
    assert.equal(getSingleBody.iron_time, '17:00');
    assert.equal(getSingleBody.self_service.iron_time, '17:00');
    assert.ok(getSingleBody.self_service.iron_text.includes('17:00'));

    // Batch POST save 18:30 on dateB & dateC
    const batchSave = await fetch(`${srv.baseUrl}/api/daily-settings/batch`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        dates: [dateB, dateC],
        day_type: 'self',
        iron_mode: 'next',
        iron_time: '18:30'
      })
    });
    assert.equal(batchSave.status, 200);

    const rowB = await prisma.dailySetting.findUnique({ where: { date: dateOnly(dateB) } });
    const rowC = await prisma.dailySetting.findUnique({ where: { date: dateOnly(dateC) } });
    assert.equal(rowB.iron_time, '18:30');
    assert.equal(rowC.iron_time, '18:30');

    // Batch POST omitting iron_time preserves existing value
    const batchKeep = await fetch(`${srv.baseUrl}/api/daily-settings/batch`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        dates: [dateB],
        self_allow_hourly: true
      })
    });
    assert.equal(batchKeep.status, 200);
    const rowBAfterKeep = await prisma.dailySetting.findUnique({ where: { date: dateOnly(dateB) } });
    assert.equal(rowBAfterKeep.iron_time, '18:30');

    // Empty string clears iron_time back to null
    const singleClear = await fetch(`${srv.baseUrl}/api/daily-settings`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        date: dateA,
        is_self_service: true,
        iron_mode: 'today',
        iron_time: ''
      })
    });
    assert.equal(singleClear.status, 200);
    const getCleared = await fetch(`${srv.baseUrl}/api/daily-settings?date=${dateA}`);
    const getClearedBody = await getCleared.json();
    assert.equal(getClearedBody.iron_time, null);
    assert.equal(getClearedBody.self_service.iron_text, '店員會在當天下午到店協助熨燙');
  });

  await t.test('3. entryService, syncService, accessService, and reminderService sync iron_time and LINE defaults drop tray/seat-card copy', async () => {
    await prisma.dailySetting.upsert({
      where: { date: dateOnly(todayStr) },
      update: { is_self_service: true, day_type: 'self', iron_mode: 'today', iron_time: '17:00' },
      create: { date: dateOnly(todayStr), is_self_service: true, day_type: 'self', iron_mode: 'today', iron_time: '17:00' }
    });
    await prisma.dailySetting.upsert({
      where: { date: dateOnly(nearDate) },
      update: { is_self_service: true, day_type: 'self', iron_mode: 'next', iron_time: '16:30' },
      create: { date: dateOnly(nearDate), is_self_service: true, day_type: 'self', iron_mode: 'next', iron_time: '16:30' }
    });

    const sessToday = await prisma.session.upsert({
      where: { session_date_start_time: { session_date: dateOnly(todayStr), start_time: '01:00' } },
      update: { end_time: '23:59', max_capacity: 12, closed_at: null, closed_by: null },
      create: { session_date: dateOnly(todayStr), start_time: '01:00', end_time: '23:59', max_capacity: 12 }
    });
    createdSessions.push(sessToday);

    const sessTomorrow = await prisma.session.upsert({
      where: { session_date_start_time: { session_date: dateOnly(nearDate), start_time: '14:00' } },
      update: { end_time: '18:00', max_capacity: 12, closed_at: null, closed_by: null },
      create: { session_date: dateOnly(nearDate), start_time: '14:00', end_time: '18:00', max_capacity: 12 }
    });
    createdSessions.push(sessTomorrow);

    await prisma.reservation.create({
      data: {
        booking_ref: refEntry,
        session_id: sessToday.id,
        user_id: customer.id,
        pax: 1,
        status: 'confirmed',
        is_self_service: true,
        is_unlimited: true,
        is_paid: true,
        billing_status: 'paid',
        assigned_seats: ['1-1']
      }
    });
    await prisma.bookingPrepay.create({
      data: {
        booking_ref: refEntry,
        user_id: customer.id,
        total_amount: 500,
        pass_persons: 0,
        amount_due: 500,
        status: 'verified',
        deadline_at: new Date()
      }
    });

    // entryService
    const pass = await getReservationEntryPass(prisma, {
      bookingRef: refEntry,
      userId: customer.id,
      now: new Date(`${todayStr}T12:00:00+08:00`)
    });
    assert.equal(pass.iron_text, '店員會在今天 17:00 到店協助熨燙');

    // syncService 7-day schedule
    const schedule = await buildSevenDaysSchedule(prisma, new Date(`${todayStr}T12:00:00+08:00`));
    const todayItem = schedule.find((d) => d.date === todayStr);
    const tomorrowItem = schedule.find((d) => d.date === nearDate);
    assert.equal(todayItem?.iron_text, '店員會在今天 17:00 到店協助熨燙');
    assert.equal(tomorrowItem?.iron_text, '店員會在隔天 16:30 協助熨燙');

    // accessService
    let capturedCheckinPayload = null;
    const accResult = await processKioskAccess(prisma, {
      device,
      method: 'phone',
      payload: customer.phone,
      now: new Date(`${todayStr}T12:00:00+08:00`),
      notifyFn: async (info) => {
        capturedCheckinPayload = info;
        return { skipped: true };
      }
    });
    assert.equal(accResult.result, 'FIRST_CHECKIN');
    assert.equal(accResult.open_door, true);
    assert.equal(accResult.booking.iron_text, '店員會在今天 17:00 到店協助熨燙');
    assert.equal(capturedCheckinPayload?.iron_text, '店員會在今天 17:00 到店協助熨燙');

    // reminderService (24h window for tomorrow 14:00)
    await prisma.reservation.create({
      data: {
        booking_ref: refRemind,
        session_id: sessTomorrow.id,
        user_id: customer.id,
        pax: 1,
        status: 'confirmed',
        is_self_service: true,
        is_unlimited: true,
        is_paid: true,
        billing_status: 'paid'
      }
    });
    let capturedReminderInfo = null;
    const remRes = await sendBookingReminderOnce(prisma, refRemind, {
      now: new Date(`${todayStr}T16:00:00+08:00`),
      notifyFn: async (info) => {
        capturedReminderInfo = info;
        return { skipped: false, messageId: 'stub-r77' };
      }
    });
    assert.ok(!remRes.skipped, `Expected reminder sent, got ${JSON.stringify(remRes)}`);
    assert.equal(capturedReminderInfo?.iron_text, '店員會在隔天 16:30 協助熨燙');

    // LINE templates & autoReplyEngine defaults have zero 托盤 / 號碼牌
    for (const [key, tpl] of Object.entries(TEMPLATE_KEY_MAP)) {
      const joined = JSON.stringify(tpl.defaults || {});
      assert.equal(joined.includes('托盤'), false, `${key} template must not mention 托盤`);
      assert.equal(joined.includes('號碼牌'), false, `${key} template must not mention 號碼牌`);
    }
    const rulesJson = JSON.stringify(getDefaultAutoReplySeeds());
    assert.equal(rulesJson.includes('托盤'), false, 'Default auto-reply rules must not mention 托盤');
    assert.equal(rulesJson.includes('號碼牌'), false, 'Default auto-reply rules must not mention 號碼牌');
  });
});
