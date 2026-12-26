import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import prisma from '../../src/prismaClient.js';
import authRoutes from '../../src/routes/auth.js';
import dailySettingsRoutes from '../../src/routes/dailySettings.js';
import reservationRoutes from '../../src/routes/reservations.js';
import selfWorkRoutes from '../../src/routes/selfWorks.js';
import { getGlobalSetting } from '../../src/controllers/dailySettingController.js';
import { applyBodyParsers } from '../../src/middlewares/bodyParsers.js';
import { ensureDefaultIroningMethods } from '../../src/services/selfService/ironingDefaults.js';
import { signSelfWorkToken } from '../../src/services/selfService/workToken.js';
import { ensureTestPublishedLayout, cleanupTestPublishedLayout } from '../../test/helpers/seedTestLayout.js';
import { dateOnly, toTaipeiDateString } from '../../../shared/time.js';

function addDaysYmd(ymd, delta) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

function startLocalServer() {
  const app = express();
  applyBodyParsers(app);
  app.use(cookieParser());
  app.use('/api/auth', authRoutes);
  app.use('/api/daily-settings', dailySettingsRoutes);
  app.get('/api/global-settings', getGlobalSetting);
  app.use('/api/reservations', reservationRoutes);
  app.use('/api/self-works', selfWorkRoutes);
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

test('Round 79: self-work note visibility toggles and non-today manual booking auto check-in guard', async (t) => {
  const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const todayStr = toTaipeiDateString(new Date());
  const futureStr = addDaysYmd(todayStr, 5);
  const pastStr = addDaysYmd(todayStr, -2);
  const todayDate = dateOnly(todayStr);
  const futureDate = dateOnly(futureStr);
  const pastDate = dateOnly(pastStr);
  const workBookingRef = `R79-WORK-${runId}`;
  const createdRefs = [workBookingRef];

  let server = null;
  let layoutId = null;
  let customer = null;
  let adminSettings = null;
  let adminNoSettings = null;
  let prevGlobal = null;
  let sessToday = null;
  let sessFuture = null;
  let sessPast = null;
  const createdUserIds = [];

  t.after(async () => {
    if (server) await server.close().catch(() => {});
    await prisma.accountingEvent.deleteMany({
      where: {
        category: 'setting',
        staff_name: { startsWith: 'R79' }
      }
    }).catch(() => {});
    await prisma.selfServiceWork.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    await prisma.bookingPerson.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    await prisma.reservation.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    for (const s of [sessToday, sessFuture, sessPast]) {
      if (s?.id) await prisma.session.delete({ where: { id: s.id } }).catch(() => {});
    }
    await prisma.dailySetting.deleteMany({ where: { date: { in: [todayDate, futureDate, pastDate] } } }).catch(() => {});
    if (customer?.id) await prisma.user.delete({ where: { id: customer.id } }).catch(() => {});
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
    }
    if (adminSettings?.id) await prisma.adminUser.delete({ where: { id: adminSettings.id } }).catch(() => {});
    if (adminNoSettings?.id) await prisma.adminUser.delete({ where: { id: adminNoSettings.id } }).catch(() => {});
    await cleanupTestPublishedLayout(prisma, layoutId).catch(() => {});

    if (prevGlobal) {
      await prisma.globalSetting.update({
        where: { id: 1 },
        data: {
          self_work_show_iron_note: prevGlobal.self_work_show_iron_note,
          self_work_show_storage_note: prevGlobal.self_work_show_storage_note
        }
      }).catch(() => {});
    }
  });

  prevGlobal = await prisma.globalSetting.findUnique({ where: { id: 1 } });
  await prisma.globalSetting.upsert({
    where: { id: 1 },
    update: { self_work_show_iron_note: true, self_work_show_storage_note: true },
    create: {
      id: 1,
      weekday_hourly_price: 100,
      weekday_unlimited_price: 550,
      weekend_hourly_price: 150,
      weekend_unlimited_price: 800,
      self_work_show_iron_note: true,
      self_work_show_storage_note: true
    }
  });

  await ensureDefaultIroningMethods(prisma);
  const ironMethod = await prisma.ironingMethodOption.findFirst({ where: { is_active: true }, orderBy: { id: 'asc' } });
  assert.ok(ironMethod, 'Need an active ironing method');

  layoutId = await ensureTestPublishedLayout(prisma, {
    name: `R79 Layout ${runId}`,
    effectiveFrom: '2020-01-01',
    effectiveDate: futureStr,
    codePrefix: 'A1-',
    seatCount: 8
  });

  for (const d of [todayDate, futureDate, pastDate]) {
    await prisma.dailySetting.upsert({
      where: { date: d },
      update: { day_type: 'weekday', is_self_service: false },
      create: { date: d, day_type: 'weekday', is_self_service: false }
    });
  }

  sessToday = await prisma.session.upsert({
    where: { session_date_start_time: { session_date: todayDate, start_time: '19:00' } },
    update: { max_capacity: 12, closed_at: null },
    create: { session_date: todayDate, start_time: '19:00', end_time: '20:00', max_capacity: 12 }
  });
  sessFuture = await prisma.session.upsert({
    where: { session_date_start_time: { session_date: futureDate, start_time: '14:00' } },
    update: { max_capacity: 12, closed_at: null },
    create: { session_date: futureDate, start_time: '14:00', end_time: '15:00', max_capacity: 12 }
  });
  sessPast = await prisma.session.upsert({
    where: { session_date_start_time: { session_date: pastDate, start_time: '14:00' } },
    update: { max_capacity: 12, closed_at: null },
    create: { session_date: pastDate, start_time: '14:00', end_time: '15:00', max_capacity: 12 }
  });

  customer = await prisma.user.create({
    data: {
      line_user_id: `U_r79_cust_${runId}`,
      name: 'R79測試顧客',
      phone: '0987654321' // check-secrets: fake-data
    }
  });

  await prisma.reservation.create({
    data: {
      booking_ref: workBookingRef,
      session_id: sessToday.id,
      user_id: customer.id,
      pax: 1,
      status: 'confirmed',
      is_self_service: true,
      assigned_seats: ['A1-1']
    }
  });

  adminSettings = await prisma.adminUser.create({
    data: {
      name: `R79設定管理員_${runId}`,
      password: `r79_s_${runId}`,
      role: 'staff',
      permissions: ['settings', 'reservations'],
      is_active: true
    }
  });
  adminNoSettings = await prisma.adminUser.create({
    data: {
      name: `R79一般店員_${runId}`,
      password: `r79_r_${runId}`,
      role: 'staff',
      permissions: ['reservations'],
      is_active: true
    }
  });

  const tokenSettings = jwt.sign(
    { id: adminSettings.id, role: 'admin', name: adminSettings.name, token_version: adminSettings.token_version, permissions: adminSettings.permissions },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  const tokenNoSettings = jwt.sign(
    { id: adminNoSettings.id, role: 'admin', name: adminNoSettings.name, token_version: adminNoSettings.token_version, permissions: adminNoSettings.permissions },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  const workToken = signSelfWorkToken(workBookingRef, todayStr);

  server = await startLocalServer();
  const baseUrl = server.baseUrl;

  await t.test('Part A: self-work note visibility toggles, permission, audit, ignore-when-off, and keep historical notes', async () => {
    const gsInitRes = await fetch(`${baseUrl}/api/global-settings`);
    assert.equal(gsInitRes.status, 200);
    const gsInit = await gsInitRes.json();
    assert.equal(gsInit.self_work_show_iron_note, true);
    assert.equal(gsInit.self_work_show_storage_note, true);

    const statsInitRes = await fetch(`${baseUrl}/api/self-works/admin/media-stats`, {
      headers: { Authorization: `Bearer ${tokenSettings}` }
    });
    assert.equal(statsInitRes.status, 200);
    const statsInit = await statsInitRes.json();
    assert.deepEqual(statsInit.note_settings, { show_iron_note: true, show_storage_note: true });

    const custInitRes = await fetch(`${baseUrl}/api/self-works/booking/${workBookingRef}`, {
      headers: { 'X-Self-Work-Token': workToken }
    });
    assert.equal(custInitRes.status, 200);
    const custInit = await custInitRes.json();
    assert.equal(custInit.show_iron_note, true);
    assert.equal(custInit.show_storage_note, true);

    // Seed historical works while note toggles are ON
    const histIronRes = await fetch(`${baseUrl}/api/self-works/booking/${workBookingRef}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Self-Work-Token': workToken },
      body: JSON.stringify({
        work_type: 'iron',
        iron_method_id: ironMethod.id,
        customer_name: 'R79測試顧客',
        customer_phone: '0987654321', // check-secrets: fake-data
        note: '歷史燙法備註應保留'
      })
    });
    assert.equal(histIronRes.status, 201);
    const histIronId = (await histIronRes.json()).work.id;

    const histStorageRes = await fetch(`${baseUrl}/api/self-works/booking/${workBookingRef}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Self-Work-Token': workToken },
      body: JSON.stringify({
        work_type: 'storage',
        customer_name: 'R79測試顧客',
        customer_phone: '0987654321', // check-secrets: fake-data
        note: '歷史存版說明應保留'
      })
    });
    assert.equal(histStorageRes.status, 201);
    const histStorageId = (await histStorageRes.json()).work.id;

    // Non-settings staff blocked with 403
    const forbiddenRes = await fetch(`${baseUrl}/api/daily-settings/global`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenNoSettings}` },
      body: JSON.stringify({ self_work_show_iron_note: false })
    });
    assert.equal(forbiddenRes.status, 403);
    assert.equal((await forbiddenRes.json()).code, 'PERMISSION_REQUIRED');

    // Settings staff updates both toggles to false -> 200 & audit logged
    const updateOffRes = await fetch(`${baseUrl}/api/daily-settings/global`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenSettings}` },
      body: JSON.stringify({
        self_work_show_iron_note: false,
        self_work_show_storage_note: false
      })
    });
    assert.equal(updateOffRes.status, 200);
    const updateOffBody = await updateOffRes.json();
    assert.equal(updateOffBody.setting.self_work_show_iron_note, false);
    assert.equal(updateOffBody.setting.self_work_show_storage_note, false);

    const auditLogRow = await prisma.accountingEvent.findFirst({
      where: {
        category: 'setting',
        event_type: 'setting_changed',
        staff_id: adminSettings.id
      },
      orderBy: { id: 'desc' }
    });
    assert.ok(auditLogRow, 'Setting toggle change must emit AccountingEvent audit log');
    assert.ok(auditLogRow.summary.includes('作品燙法頁顯示顧客備註'), `Unexpected audit summary: ${auditLogRow.summary}`);
    assert.ok(auditLogRow.summary.includes('未完成存版頁顯示存版說明'), `Unexpected audit summary: ${auditLogRow.summary}`);

    const statsOffRes = await fetch(`${baseUrl}/api/self-works/admin/media-stats`, {
      headers: { Authorization: `Bearer ${tokenSettings}` }
    });
    assert.deepEqual((await statsOffRes.json()).note_settings, { show_iron_note: false, show_storage_note: false });

    // New uploads while toggles are OFF -> note ignored (stored null), historical notes untouched
    const newIronOffRes = await fetch(`${baseUrl}/api/self-works/booking/${workBookingRef}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Self-Work-Token': workToken },
      body: JSON.stringify({
        work_type: 'iron',
        iron_method_id: ironMethod.id,
        customer_name: 'R79測試顧客',
        customer_phone: '0987654321', // check-secrets: fake-data
        note: '這段備註關閉時應被忽略'
      })
    });
    assert.equal(newIronOffRes.status, 201);
    const newIronOffId = (await newIronOffRes.json()).work.id;

    const newStorageOffRes = await fetch(`${baseUrl}/api/self-works/booking/${workBookingRef}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Self-Work-Token': workToken },
      body: JSON.stringify({
        work_type: 'storage',
        customer_name: 'R79測試顧客',
        customer_phone: '0987654321', // check-secrets: fake-data
        note: '這段存版關閉時應被忽略'
      })
    });
    assert.equal(newStorageOffRes.status, 201);
    const newStorageOffId = (await newStorageOffRes.json()).work.id;

    const dbNewIron = await prisma.selfServiceWork.findUnique({ where: { id: newIronOffId } });
    const dbNewStorage = await prisma.selfServiceWork.findUnique({ where: { id: newStorageOffId } });
    const dbHistIron = await prisma.selfServiceWork.findUnique({ where: { id: histIronId } });
    const dbHistStorage = await prisma.selfServiceWork.findUnique({ where: { id: histStorageId } });
    assert.equal(dbNewIron.note, null);
    assert.equal(dbNewStorage.note, null);
    assert.equal(dbHistIron.note, '歷史燙法備註應保留');
    assert.equal(dbHistStorage.note, '歷史存版說明應保留');

    const custOffRes = await fetch(`${baseUrl}/api/self-works/booking/${workBookingRef}`, {
      headers: { 'X-Self-Work-Token': workToken }
    });
    assert.equal(custOffRes.status, 200);
    const custOff = await custOffRes.json();
    assert.equal(custOff.show_iron_note, false);
    assert.equal(custOff.show_storage_note, false);
    assert.equal(custOff.works.find((w) => w.id === histIronId)?.note, '歷史燙法備註應保留');
    assert.equal(custOff.works.find((w) => w.id === newIronOffId)?.note, '');

    // Toggle back to true and verify note saves again
    const restoreOnRes = await fetch(`${baseUrl}/api/daily-settings/global`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenSettings}` },
      body: JSON.stringify({
        self_work_show_iron_note: true,
        self_work_show_storage_note: true
      })
    });
    assert.equal(restoreOnRes.status, 200);

    const ironOnAgainRes = await fetch(`${baseUrl}/api/self-works/booking/${workBookingRef}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Self-Work-Token': workToken },
      body: JSON.stringify({
        work_type: 'iron',
        iron_method_id: ironMethod.id,
        customer_name: 'R79測試顧客',
        customer_phone: '0987654321', // check-secrets: fake-data
        note: '恢復開啟後備註'
      })
    });
    assert.equal(ironOnAgainRes.status, 201);
    assert.equal((await ironOnAgainRes.json()).work.note, '恢復開啟後備註');
  });

  await t.test('Part B: adminCreateReservation only auto-checks-in on Taipei today and clears walk-in on future dates', async () => {
    // 1. Future date even with isWalkIn: true, autoCheckIn: true, attendance: 'checked_in' -> attendance: null, is_walk_in: false
    const futureRes = await fetch(`${baseUrl}/api/reservations/admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenSettings}` },
      body: JSON.stringify({
        session_ids: [sessFuture.id],
        pax: 2,
        name: 'R79未來預約',
        phone: `09791${runId.slice(-5)}`, // check-secrets: fake-data
        isWalkIn: true,
        autoCheckIn: true,
        attendance: 'checked_in'
      })
    });
    assert.equal(futureRes.status, 201);
    const futureJson = await futureRes.json();
    const futureRef = futureJson.reservation.booking_ref;
    createdRefs.push(futureRef);
    assert.equal(futureJson.reservation.attendance, null);
    assert.equal(futureJson.reservation.is_walk_in, false);

    const futureRow = await prisma.reservation.findFirst({ where: { booking_ref: futureRef } });
    createdUserIds.push(futureRow.user_id);
    assert.equal(futureRow.attendance, null);
    assert.equal(futureRow.checked_in_at, null);
    assert.equal(futureRow.is_walk_in, false);

    // 2. Past date with autoCheckIn: true, attendance: 'checked_in' -> attendance: null, checked_in_at: null
    const pastRes = await fetch(`${baseUrl}/api/reservations/admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenSettings}` },
      body: JSON.stringify({
        session_ids: [sessPast.id],
        pax: 1,
        name: 'R79補建過去',
        phone: `09792${runId.slice(-5)}`, // check-secrets: fake-data
        isWalkIn: false,
        autoCheckIn: true,
        attendance: 'checked_in'
      })
    });
    assert.equal(pastRes.status, 201);
    const pastRef = (await pastRes.json()).reservation.booking_ref;
    createdRefs.push(pastRef);
    const pastRow = await prisma.reservation.findFirst({ where: { booking_ref: pastRef } });
    createdUserIds.push(pastRow.user_id);
    assert.equal(pastRow.attendance, null);
    assert.equal(pastRow.checked_in_at, null);

    // 3. Today walk-in (isWalkIn: true, autoCheckIn: true) -> attendance: 'checked_in', checked_in_at != null, is_walk_in: true
    const todayWalkInRes = await fetch(`${baseUrl}/api/reservations/admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenSettings}` },
      body: JSON.stringify({
        session_ids: [sessToday.id],
        pax: 1,
        name: 'R79今日現場客',
        phone: `09793${runId.slice(-5)}`, // check-secrets: fake-data
        isWalkIn: true,
        autoCheckIn: true
      })
    });
    assert.equal(todayWalkInRes.status, 201);
    const todayWalkInJson = await todayWalkInRes.json();
    const todayWalkInRef = todayWalkInJson.reservation.booking_ref;
    createdRefs.push(todayWalkInRef);
    assert.equal(todayWalkInJson.reservation.attendance, 'checked_in');
    assert.equal(todayWalkInJson.reservation.is_walk_in, true);

    const todayWalkInRow = await prisma.reservation.findFirst({ where: { booking_ref: todayWalkInRef } });
    createdUserIds.push(todayWalkInRow.user_id);
    assert.equal(todayWalkInRow.attendance, 'checked_in');
    assert.ok(todayWalkInRow.checked_in_at instanceof Date);
    assert.equal(todayWalkInRow.is_walk_in, true);

    // 4. Today ReservationsPage manual booking (isWalkIn: false, autoCheckIn: false) -> attendance: null, is_walk_in: false
    const todayManualRes = await fetch(`${baseUrl}/api/reservations/admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenSettings}` },
      body: JSON.stringify({
        session_ids: [sessToday.id],
        pax: 1,
        name: 'R79今日一般手動',
        phone: `09794${runId.slice(-5)}`, // check-secrets: fake-data
        isWalkIn: false,
        autoCheckIn: false
      })
    });
    assert.equal(todayManualRes.status, 201);
    const todayManualJson = await todayManualRes.json();
    const todayManualRef = todayManualJson.reservation.booking_ref;
    createdRefs.push(todayManualRef);
    assert.equal(todayManualJson.reservation.attendance, null);
    assert.equal(todayManualJson.reservation.is_walk_in, false);

    const todayManualRow = await prisma.reservation.findFirst({ where: { booking_ref: todayManualRef } });
    createdUserIds.push(todayManualRow.user_id);
    assert.equal(todayManualRow.attendance, null);
    assert.equal(todayManualRow.checked_in_at, null);
    assert.equal(todayManualRow.is_walk_in, false);
  });
});
