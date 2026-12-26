import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import express from 'express';
import cookieParser from 'cookie-parser';
import axios from 'axios';
import jwt from 'jsonwebtoken';
import prisma from '../../src/prismaClient.js';
import authRoutes from '../../src/routes/auth.js';
import kioskRoutes from '../../src/routes/kiosk.js';
import reservationRoutes from '../../src/routes/reservations.js';
import { applyBodyParsers } from '../../src/middlewares/bodyParsers.js';
import { processKioskAccess } from '../../src/services/kiosk/accessService.js';
import { getReservationEntryPass } from '../../src/services/kiosk/entryService.js';
import { wrapPairKey } from '../../src/services/kiosk/sgk1.js';
import {
  setDisplayStateProvider,
  subscribeDisplayClient,
  resetDisplayBusForTests
} from '../../src/services/display/displayBus.js';
import {
  buildSelfServiceFirstCheckinFlex,
  sendBookingReminderNotification,
  sendSelfServiceVerifiedNotification
} from '../../src/utils/lineMessaging.js';
import { TEMPLATE_KEY_MAP } from '../../src/services/line/templates.js';
import { ensureTestPublishedLayout, cleanupTestPublishedLayout } from '../../test/helpers/seedTestLayout.js';
import { dateOnly, toTaipeiDateString } from '../../../shared/time.js';

function startFullTestServer() {
  const app = express();
  applyBodyParsers(app);
  app.use(cookieParser());
  app.use('/api/auth', authRoutes);
  app.use('/api/kiosk', kioskRoutes);
  app.use('/api/reservations', reservationRoutes);
  app.use((err, _req, res, _next) => {
    res.status(err?.status || 500).json({ error: err?.message || 'Internal error' });
  });
  const server = http.createServer(app);
  return new Promise((resolve, reject) => {
    server.listen(0, (err) => {
      if (err) return reject(err);
      resolve({
        baseUrl: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise((r) => server.close(r))
      });
    });
  });
}

test('Round 76: kiosk non-blocking push & start_timer, LINE guide buttons, guide hidden_slots/checklist, and admin is_self_service', async (t) => {
  const runId = `${Date.now().toString().slice(-6)}_${Math.random().toString(36).slice(2, 6)}`;
  const selfDateStr = '2099-12-23';
  const normalDateStr = '2099-12-24';
  const selfDate = dateOnly(selfDateStr);
  const normalDate = dateOnly(normalDateStr);
  const testDates = [selfDate, normalDate];

  const refPayAtStore = `R76-CASH-${runId}`;
  const refVerified = `R76-VER-${runId}`;
  const refAsync = `R76-ASYNC-${runId}`;
  const createdRefs = [refPayAtStore, refVerified, refAsync];

  const origPost = axios.post;
  const origToken = process.env.LINE_MESSAGING_ACCESS_TOKEN;
  const origFrontendUrl = process.env.FRONTEND_URL;

  let srv = null;
  let layoutId = null;
  let device = null;
  let admin = null;
  let custCash = null;
  let custVer = null;
  let custAsync = null;
  let custManual = null;
  let prevKioskSetting = null;
  let prevGlobalSetting = null;
  let selfSession = null;
  let normalSession = null;

  t.after(async () => {
    axios.post = origPost;
    if (origToken === undefined) delete process.env.LINE_MESSAGING_ACCESS_TOKEN;
    else process.env.LINE_MESSAGING_ACCESS_TOKEN = origToken;
    if (origFrontendUrl === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = origFrontendUrl;

    resetDisplayBusForTests();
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
    await prisma.lineConversation.deleteMany({
      where: { line_user_id: { startsWith: `U_r76_${runId}` } }
    }).catch(() => {});
    await prisma.payment.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    await prisma.bookingPrepay.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    await prisma.bookingPerson.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    await prisma.bookingEquipment.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    await prisma.reservation.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    if (selfSession?.id) await prisma.session.delete({ where: { id: selfSession.id } }).catch(() => {});
    if (normalSession?.id) await prisma.session.delete({ where: { id: normalSession.id } }).catch(() => {});
    await prisma.dailySetting.deleteMany({ where: { date: { in: testDates } } }).catch(() => {});

    for (const u of [custCash, custVer, custAsync, custManual]) {
      if (u?.id) await prisma.user.delete({ where: { id: u.id } }).catch(() => {});
    }
    if (admin?.id) await prisma.adminUser.delete({ where: { id: admin.id } }).catch(() => {});
    if (device?.id) await prisma.kioskDevice.delete({ where: { id: device.id } }).catch(() => {});
    if (layoutId) await cleanupTestPublishedLayout(prisma, layoutId).catch(() => {});

    if (prevKioskSetting) {
      await prisma.kioskSetting.update({
        where: { id: 1 },
        data: { guide_config_json: prevKioskSetting.guide_config_json ?? null }
      }).catch(() => {});
    }
    if (prevGlobalSetting) {
      await prisma.globalSetting.update({
        where: { id: 1 },
        data: {
          line_auto_reminder_self: prevGlobalSetting.line_auto_reminder_self,
          line_automation_master_enabled: prevGlobalSetting.line_automation_master_enabled,
          line_auto_push_enabled: prevGlobalSetting.line_auto_push_enabled
        }
      }).catch(() => {});
    }
  });

  prevKioskSetting = await prisma.kioskSetting.findUnique({ where: { id: 1 } });
  prevGlobalSetting = await prisma.globalSetting.findUnique({ where: { id: 1 } });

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
      weekend_hourly_price: 200,
      weekend_unlimited_price: 900,
      line_automation_master_enabled: true,
      line_auto_push_enabled: true,
      line_auto_reminder_self: true
    }
  });

  await prisma.kioskSetting.upsert({
    where: { id: 1 },
    update: { early_minutes: 30, after_close_minutes: 60, prepay_deadline_hour: 12 },
    create: { id: 1, early_minutes: 30, after_close_minutes: 60, prepay_deadline_hour: 12 }
  });

  // Clean up any pre-existing sessions on 2099-12-23/24
  const existingSess = await prisma.session.findMany({ where: { session_date: { in: testDates } }, select: { id: true } });
  if (existingSess.length > 0) {
    const sIds = existingSess.map((s) => s.id);
    const oldRes = await prisma.reservation.findMany({ where: { session_id: { in: sIds } }, select: { booking_ref: true } });
    const oldRefs = [...new Set(oldRes.map((r) => r.booking_ref))];
    if (oldRefs.length) {
      await prisma.payment.deleteMany({ where: { booking_ref: { in: oldRefs } } });
      await prisma.bookingPrepay.deleteMany({ where: { booking_ref: { in: oldRefs } } });
      await prisma.bookingPerson.deleteMany({ where: { booking_ref: { in: oldRefs } } });
      await prisma.bookingEquipment.deleteMany({ where: { booking_ref: { in: oldRefs } } });
      await prisma.reservation.deleteMany({ where: { booking_ref: { in: oldRefs } } });
    }
    await prisma.session.deleteMany({ where: { id: { in: sIds } } });
  }

  layoutId = await ensureTestPublishedLayout(prisma, {
    name: `R76 Layout ${runId}`,
    effectiveFrom: '2020-01-01',
    effectiveDate: selfDateStr,
    codePrefix: 'R',
    seatCount: 8
  });

  await prisma.dailySetting.upsert({
    where: { date: selfDate },
    update: { day_type: 'self', is_self_service: true, self_allow_hourly: false, iron_mode: 'today' },
    create: { date: selfDate, day_type: 'self', is_self_service: true, self_allow_hourly: false, iron_mode: 'today' }
  });
  await prisma.dailySetting.upsert({
    where: { date: normalDate },
    update: { day_type: 'weekday', is_self_service: false },
    create: { date: normalDate, day_type: 'weekday', is_self_service: false }
  });

  selfSession = await prisma.session.create({
    data: { session_date: selfDate, start_time: '14:00', end_time: '18:00', max_capacity: 8 }
  });
  normalSession = await prisma.session.create({
    data: { session_date: normalDate, start_time: '14:00', end_time: '16:00', max_capacity: 8 }
  });

  device = await prisma.kioskDevice.create({
    data: {
      name: `R76 Device ${runId}`,
      key_wrapped: wrapPairKey(crypto.randomBytes(32), process.env.JWT_SECRET),
      is_active: true
    }
  });

  const phoneSuffix = String(Math.floor(100000 + Math.random() * 899999));
  custCash = await prisma.user.create({
    data: {
      line_user_id: `U_r76_${runId}_cash`,
      name: 'R76現金客',
      phone: `0971${phoneSuffix}` // check-secrets: fake-data
    }
  });
  custVer = await prisma.user.create({
    data: {
      line_user_id: `U_r76_${runId}_ver`,
      name: 'R76預付客',
      phone: `0972${phoneSuffix}` // check-secrets: fake-data
    }
  });
  custAsync = await prisma.user.create({
    data: {
      line_user_id: `U_r76_${runId}_async`,
      name: 'R76非阻塞客',
      phone: `0973${phoneSuffix}` // check-secrets: fake-data
    }
  });
  custManual = await prisma.user.create({
    data: {
      line_user_id: `U_r76_${runId}_manual`,
      name: 'R76後台單客',
      phone: `0974${phoneSuffix}` // check-secrets: fake-data
    }
  });

  admin = await prisma.adminUser.create({
    data: {
      name: `R76管理員_${runId}`,
      password: `r76_adm_${runId}`,
      role: 'staff',
      permissions: ['settings', 'reservations', 'seating'],
      is_active: true
    }
  });

  // =========================================================================
  // 1. Item 1: pay_at_store start_timer, verified timer_started_at null, displayBus, non-blocking push
  // =========================================================================
  await t.test('Item 1: pay_at_store check-in starts timer, triggers displayBus, and non-test LINE push is non-blocking', async () => {
    await prisma.reservation.create({
      data: {
        booking_ref: refPayAtStore,
        session_id: selfSession.id,
        user_id: custCash.id,
        pax: 1,
        status: 'confirmed',
        is_self_service: true,
        billing_status: 'unpaid',
        is_paid: false,
        assigned_seats: ['R1-1']
      }
    });
    await prisma.bookingPrepay.create({
      data: {
        booking_ref: refPayAtStore,
        user_id: custCash.id,
        status: 'pay_at_store',
        total_amount: 900,
        amount_due: 900
      }
    });

    await prisma.reservation.create({
      data: {
        booking_ref: refVerified,
        session_id: selfSession.id,
        user_id: custVer.id,
        pax: 1,
        status: 'confirmed',
        is_self_service: true,
        billing_status: 'paid',
        is_paid: true,
        assigned_seats: ['R1-2']
      }
    });
    await prisma.bookingPrepay.create({
      data: {
        booking_ref: refVerified,
        user_id: custVer.id,
        status: 'verified',
        total_amount: 900,
        amount_due: 900
      }
    });

    await prisma.reservation.create({
      data: {
        booking_ref: refAsync,
        session_id: selfSession.id,
        user_id: custAsync.id,
        pax: 1,
        status: 'confirmed',
        is_self_service: true,
        billing_status: 'paid',
        is_paid: true,
        assigned_seats: ['R1-3']
      }
    });
    await prisma.bookingPrepay.create({
      data: {
        booking_ref: refAsync,
        user_id: custAsync.id,
        status: 'verified',
        total_amount: 900,
        amount_due: 900
      }
    });

    let busBroadcastCount = 0;
    setDisplayStateProvider(async () => ({ ok: true, seq: busBroadcastCount + 1 }));
    const unsub = subscribeDisplayClient({
      deviceId: 999,
      sendEvent: (evtName) => {
        if (evtName === 'state') busBroadcastCount += 1;
      },
      close: () => {}
    });

    const tOpen = new Date(`${selfDateStr}T14:05:00.000+08:00`);
    const cashOutcome = await processKioskAccess(prisma, {
      device,
      method: 'phone',
      payload: custCash.phone,
      now: tOpen,
      notifyFn: async () => ({ skipped: true })
    });
    assert.equal(cashOutcome.result, 'FIRST_CHECKIN');
    assert.equal(cashOutcome.open_door, true);

    const cashPerson = await prisma.bookingPerson.findFirst({
      where: { booking_ref: refPayAtStore, person_no: 1 }
    });
    assert.ok(cashPerson?.timer_started_at, 'pay_at_store first check-in must write timer_started_at');
    assert.equal(cashPerson?.seat_code, 'R1-1');

    // Wait slightly > 1000ms debounce so displayBus flushes state event
    await new Promise((r) => setTimeout(r, 1150));
    unsub();
    assert.ok(busBroadcastCount >= 1, `Expected displayBus state broadcast >= 1, got ${busBroadcastCount}`);

    // Paid / verified booking must remain timer_started_at === null
    const verOutcome = await processKioskAccess(prisma, {
      device,
      method: 'phone',
      payload: custVer.phone,
      now: tOpen,
      notifyFn: async () => ({ skipped: true })
    });
    assert.equal(verOutcome.result, 'FIRST_CHECKIN');
    const verPerson = await prisma.bookingPerson.findFirst({
      where: { booking_ref: refVerified, person_no: 1 }
    });
    assert.equal(verPerson?.timer_started_at, null, 'Paid booking must NOT start timer');
    assert.equal(verPerson?.seat_code, 'R1-2');

    // Non-test environment: LINE push must NOT block HTTP response
    const prevNodeEnv = process.env.NODE_ENV;
    let delayedResolve = null;
    const delayedDone = new Promise((r) => {
      delayedResolve = r;
    });
    let linePushStarted = false;
    process.env.LINE_MESSAGING_ACCESS_TOKEN = `r76_tok_${runId}`;
    axios.post = async () => {
      linePushStarted = true;
      await new Promise((r) => setTimeout(r, 320));
      delayedResolve();
      return { data: { sentMessages: [] } };
    };
    try {
      process.env.NODE_ENV = 'production';
      const tStart = Date.now();
      const asyncOutcome = await processKioskAccess(prisma, {
        device,
        method: 'phone',
        payload: custAsync.phone,
        now: tOpen
      });
      const elapsedMs = Date.now() - tStart;
      assert.equal(asyncOutcome.result, 'FIRST_CHECKIN');
      assert.ok(elapsedMs < 250, `Expected non-blocking processKioskAccess < 250ms, took ${elapsedMs}ms`);
      await Promise.race([
        delayedDone,
        new Promise((_, rej) => setTimeout(() => rej(new Error('Background LINE push did not run')), 2000))
      ]);
      assert.equal(linePushStarted, true);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      axios.post = origPost;
      await new Promise((r) => setTimeout(r, 50));
    }
  });

  // =========================================================================
  // 2. Item 2: LINE cards prepend self-service guide button & templates drop 座位號碼牌
  // =========================================================================
  await t.test('Item 2: LINE self-service cards prepend guide button and templates drop 座位號碼牌', async () => {
    process.env.FRONTEND_URL = 'https://example.shiguang.test/';
    process.env.LINE_MESSAGING_ACCESS_TOKEN = `r76_tok_${runId}`;
    const pushed = [];
    axios.post = async (_url, payload) => {
      pushed.push(payload);
      return { data: { sentMessages: [] } };
    };

    try {
      // Check templates default text
      const remSelfTpl = TEMPLATE_KEY_MAP.get('booking_reminder_1d_self');
      const firstInTpl = TEMPLATE_KEY_MAP.get('self_first_checkin');
      assert.equal(remSelfTpl.defaults.body_text.includes('座位號碼牌'), false);
      assert.equal(firstInTpl.defaults.body_text.includes('座位號碼牌'), false);

      // 1) buildSelfServiceFirstCheckinFlex with booking_ref -> 4 buttons, first is guide
      const flexWithRef = await buildSelfServiceFirstCheckinFlex({
        booking_ref: refVerified,
        session_date: selfDateStr,
        seats: ['R1-2'],
        zone: '測試區',
        until: '18:00'
      }, { force: true });
      const btnsWithRef = flexWithRef.flexMessage.contents.footer.contents;
      assert.equal(btnsWithRef.length, 4);
      assert.equal(btnsWithRef[0].action.label, '半自助進店注意事項與指南');
      assert.equal(btnsWithRef[0].action.uri, 'https://example.shiguang.test/guide/self-service');
      assert.ok(btnsWithRef[1].action.uri.includes('tab=pass'));
      assert.ok(btnsWithRef[2].action.uri.includes('tab=iron'));
      assert.ok(btnsWithRef[3].action.uri.includes('tab=storage'));

      // 2) buildSelfServiceFirstCheckinFlex without booking_ref -> 2 buttons
      const flexNoRef = await buildSelfServiceFirstCheckinFlex({
        session_date: selfDateStr,
        seats: [],
        until: '18:00'
      }, { force: true });
      const btnsNoRef = flexNoRef.flexMessage.contents.footer.contents;
      assert.equal(btnsNoRef.length, 2);
      assert.equal(btnsNoRef[0].action.label, '半自助進店注意事項與指南');
      assert.equal(btnsNoRef[0].action.uri, 'https://example.shiguang.test/guide/self-service');
      assert.equal(btnsNoRef[1].action.uri, 'https://example.shiguang.test/history?tab=bookings');

      // 3) sendBookingReminderNotification (self vs regular)
      await sendBookingReminderNotification({
        booking_ref: refVerified,
        is_self_service: true,
        session_date: selfDateStr,
        time_range: '14:00-18:00',
        pax: 1,
        open_at: '13:30'
      }, custVer, { isAuto: false, force: true });
      await sendBookingReminderNotification({
        booking_ref: refVerified,
        is_self_service: false,
        session_date: normalDateStr,
        time_range: '14:00-16:00',
        pax: 1
      }, custVer, { isAuto: false, force: true });

      // 4) sendSelfServiceVerifiedNotification
      await sendSelfServiceVerifiedNotification({
        booking_ref: refVerified,
        session_date: selfDateStr,
        time_range: '14:00-18:00',
        open_at: '13:30'
      }, custVer, { isAuto: false, force: true });

      assert.equal(pushed.length, 3);
      const selfRemBtns = pushed[0].messages[0].contents.footer.contents;
      assert.equal(selfRemBtns.length, 2);
      assert.equal(selfRemBtns[0].action.label, '半自助進店注意事項與指南');
      assert.equal(selfRemBtns[0].action.uri, 'https://example.shiguang.test/guide/self-service');
      assert.equal(selfRemBtns[1].action.uri, 'https://example.shiguang.test/history?tab=bookings');

      const regRemBtns = pushed[1].messages[0].contents.footer.contents;
      assert.equal(regRemBtns.length, 1);

      const verifiedBtns = pushed[2].messages[0].contents.footer.contents;
      assert.equal(verifiedBtns.length, 2);
      assert.equal(verifiedBtns[0].action.label, '半自助進店注意事項與指南');
      assert.equal(verifiedBtns[0].action.uri, 'https://example.shiguang.test/guide/self-service');
      assert.equal(verifiedBtns[1].action.uri, 'https://example.shiguang.test/history?tab=bookings');
    } finally {
      axios.post = origPost;
    }
  });

  // =========================================================================
  // 3. Items 4, 5, 6 via real HTTP test server
  // =========================================================================
  srv = await startFullTestServer();
  const baseUrl = srv.baseUrl;
  const adminToken = jwt.sign(
    {
      id: admin.id,
      role: 'admin',
      isSuperAdmin: false,
      name: admin.name,
      token_version: admin.token_version,
      permissions: admin.permissions
    },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  const custManualToken = jwt.sign(
    {
      id: custManual.id,
      role: 'customer',
      typ: 'customer',
      name: custManual.name,
      phone: custManual.phone
    },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  await t.test('Items 4 & 5: PUT /api/kiosk/settings validates & saves hidden_slots and departure_checklist', async () => {
    const badSlotRes = await fetch(`${baseUrl}/api/kiosk/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ guide_config_json: { hidden_slots: ['IMG-99'] } })
    });
    assert.equal(badSlotRes.status, 422);

    const badEmptyChecklist = await fetch(`${baseUrl}/api/kiosk/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ guide_config_json: { departure_checklist: [] } })
    });
    assert.equal(badEmptyChecklist.status, 422);

    const badTooManyChecklist = await fetch(`${baseUrl}/api/kiosk/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        guide_config_json: {
          departure_checklist: ['1', '2', '3', '4', '5', '6', '7', '8', '9']
        }
      })
    });
    assert.equal(badTooManyChecklist.status, 422);

    const saveRes = await fetch(`${baseUrl}/api/kiosk/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        guide_config_json: {
          hidden_slots: ['IMG-04', 'IMG-04', 'EXT-02'],
          departure_checklist: ['1. 第一點自訂清單', '2. 第二點自訂清單']
        }
      })
    });
    assert.equal(saveRes.status, 200);
    const saveBody = await saveRes.json();
    assert.deepEqual(saveBody.setting.guide_config.hidden_slots, ['IMG-04', 'EXT-02']);
    assert.deepEqual(saveBody.setting.guide_config.departure_checklist, ['1. 第一點自訂清單', '2. 第二點自訂清單']);

    const pubRes = await fetch(`${baseUrl}/api/kiosk/public/self-guide`);
    assert.equal(pubRes.status, 200);
    const pubBody = await pubRes.json();
    assert.deepEqual(pubBody.guide_config.hidden_slots, ['IMG-04', 'EXT-02']);
    assert.deepEqual(pubBody.guide_config.departure_checklist, ['1. 第一點自訂清單', '2. 第二點自訂清單']);
  });

  await t.test('Item 6: adminCreateReservation sets is_self_service and waived manual booking returns billing.status + entry pass', async () => {
    // Normal day -> is_self_service = false
    const normalRes = await fetch(`${baseUrl}/api/reservations/admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        session_ids: [normalSession.id],
        pax: 1,
        name: custManual.name,
        phone: custManual.phone
      })
    });
    assert.equal(normalRes.status, 201);
    const normalBody = await normalRes.json();
    const normalRef = normalBody.reservation.booking_ref;
    createdRefs.push(normalRef);

    const dbNormal = await prisma.reservation.findFirst({ where: { booking_ref: normalRef } });
    assert.equal(dbNormal.is_self_service, false);

    // Self-service day -> is_self_service = true
    const selfRes = await fetch(`${baseUrl}/api/reservations/admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        session_ids: [selfSession.id],
        pax: 1,
        name: custManual.name,
        phone: custManual.phone,
        isUnlimited: true
      })
    });
    assert.equal(selfRes.status, 201);
    const selfBody = await selfRes.json();
    const selfManualRef = selfBody.reservation.booking_ref;
    createdRefs.push(selfManualRef);

    const dbSelf = await prisma.reservation.findFirst({ where: { booking_ref: selfManualRef } });
    assert.equal(dbSelf.is_self_service, true, 'Admin booking created on self-service day must persist is_self_service=true');

    // Mark waived with NO BookingPrepay
    await prisma.reservation.updateMany({
      where: { booking_ref: selfManualRef },
      data: { billing_status: 'waived', is_paid: true }
    });

    const myRes = await fetch(`${baseUrl}/api/reservations/my`, {
      headers: { Authorization: `Bearer ${custManualToken}` }
    });
    assert.equal(myRes.status, 200);
    const myList = await myRes.json();
    const item = myList.find((x) => x.booking_ref === selfManualRef);
    assert.ok(item, 'Waived manual self booking must appear in /reservations/my');
    assert.equal(item.is_self_service, true);
    assert.equal(item.billing?.status, 'waived');
    assert.equal(item.prepay, null);

    const entry = await getReservationEntryPass(prisma, {
      bookingRef: selfManualRef,
      userId: custManual.id,
      now: new Date(`${selfDateStr}T14:05:00.000+08:00`)
    });
    assert.equal(entry.state, 'open');
    assert.ok(entry.code && entry.code.startsWith('SG1-'), 'Waived self manual booking must produce valid dynamic QR');
  });
});
