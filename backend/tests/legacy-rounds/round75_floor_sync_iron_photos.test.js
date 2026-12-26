import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import prisma from '../../src/prismaClient.js';
import floorRoutes from '../../src/routes/floor.js';
import selfWorkRoutes from '../../src/routes/selfWorks.js';
import { applyBodyParsers } from '../../src/middlewares/bodyParsers.js';
import { runSyncKioskFloorLayout } from '../../scripts/sync-kiosk-floor-layout.mjs';
import { getActiveLayoutForDate } from '../../src/services/seating/layoutService.js';
import { IRON_METHOD_SAMPLE_ROOT } from '../../src/services/selfService/ironSampleStorage.js';
import { purgeExpiredSelfWorkPhotos } from '../../src/services/selfService/workMediaRetention.js';
import { signSelfWorkToken } from '../../src/services/selfService/workToken.js';
import { dateOnly, toTaipeiDateString } from '../../../shared/time.js';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

const TINY_JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00,
  0xff, 0xd9
]);

function addDaysYmd(ymd, delta) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

function startLocalServer() {
  const app = express();
  applyBodyParsers(app);
  app.use(cookieParser());
  app.use('/api/floor', floorRoutes);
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

async function createLegacy40SeatPublishedLayout(tx, labelTag) {
  const layout = await tx.seatLayout.create({
    data: {
      name: `既有正式版面_${labelTag}`,
      status: 'published',
      effective_from: dateOnly('2025-01-01'),
      canvas_w: 1000,
      canvas_h: 625,
      seat_tile_w: 60,
      seat_tile_h: 46,
      grid_size: 10,
      kiosk_map_rotation: 90,
      elements_json: [],
      rules_json: {
        spread_tables: true,
        avoid_opposite: true,
        avoid_beside: false,
        zone_mode: 'round_robin',
        max_wait_capacity: 6
      },
      capacity: 40
    }
  });

  const zA = await tx.seatZone.create({
    data: { layout_id: layout.id, name: 'A 區', note: '主桌區', sort_order: 0 }
  });
  const zB = await tx.seatZone.create({
    data: { layout_id: layout.id, name: 'B 區', note: '靠窗區', sort_order: 1 }
  });
  const zC = await tx.seatZone.create({
    data: { layout_id: layout.id, name: 'C 區', note: '靠牆長桌', sort_order: 2 }
  });

  const tableSpecs = [
    { zone: zA, label: '桌 1', prefix: '1', sort: 0 },
    { zone: zA, label: '桌 2', prefix: '2', sort: 1 },
    { zone: zA, label: '桌 3', prefix: '3', sort: 2 },
    { zone: zA, label: '桌 4', prefix: '4', sort: 3 },
    { zone: zA, label: '桌 5', prefix: '5', sort: 4 },
    { zone: zB, label: '桌 6', prefix: '6', sort: 5 },
    { zone: zB, label: '桌 7', prefix: '7', sort: 6 },
    { zone: zB, label: '桌 8', prefix: '8', sort: 7 },
    { zone: zB, label: '桌 9', prefix: '9', sort: 8 },
    { zone: zC, label: 'A1', prefix: 'A1', sort: 9 }
  ];

  for (const spec of tableSpecs) {
    const tbl = await tx.seatTable.create({
      data: {
        layout_id: layout.id,
        zone_id: spec.zone.id,
        label: spec.label,
        shape: spec.prefix === 'A1' ? 'long' : 'rect',
        arrangement: spec.prefix === 'A1' ? 'one_side' : 'two_sides',
        cx: 200 + spec.sort * 40,
        cy: 200,
        w: 70,
        h: 140,
        rotation: 0,
        sort_order: spec.sort
      }
    });
    for (let i = 1; i <= 4; i++) {
      await tx.seat.create({
        data: {
          layout_id: layout.id,
          table_id: tbl.id,
          zone_id: spec.zone.id,
          code: `${spec.prefix}-${i}`,
          lx: i <= 2 ? -45 : 45,
          ly: i % 2 === 1 ? -35 : 35,
          side_mode: 'auto',
          priority: 'normal',
          is_active: true,
          sort_order: i - 1
        }
      });
    }
  }
  return layout;
}

test('Round 75: sync-kiosk-floor-layout, moveSeat is_seat_locked, and iron method sample photos', async (t) => {
  const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const todayStr = toTaipeiDateString(new Date());
  const futureStr = addDaysYmd(todayStr, 2);
  const futureDate = dateOnly(futureStr);
  const todayDate = dateOnly(todayStr);

  const prevPublishedIds = (
    await prisma.seatLayout.findMany({ where: { status: 'published' }, select: { id: true } })
  ).map((r) => r.id);

  const createdLayoutIds = [];
  const sampleFilesToClean = [];
  let server = null;
  let admin = null;
  let cust = null;
  let futureSession = null;
  let todaySession = null;
  let method = null;
  const bookingRefs = [`R75-SYNC-${runId}`, `R75-MOVE-${runId}`, `R75-SELF-${runId}`];

  t.after(async () => {
    if (server) await server.close();
    for (const rel of sampleFilesToClean) {
      if (rel) await fs.unlink(path.resolve(IRON_METHOD_SAMPLE_ROOT, rel)).catch(() => {});
    }
    await prisma.bookingPerson.deleteMany({ where: { booking_ref: { in: bookingRefs } } }).catch(() => {});
    await prisma.reservation.deleteMany({ where: { booking_ref: { in: bookingRefs } } }).catch(() => {});
    if (futureSession?.id) await prisma.session.delete({ where: { id: futureSession.id } }).catch(() => {});
    if (todaySession?.id) await prisma.session.delete({ where: { id: todaySession.id } }).catch(() => {});
    if (method?.id) await prisma.ironingMethodOption.delete({ where: { id: method.id } }).catch(() => {});
    if (cust?.id) await prisma.user.delete({ where: { id: cust.id } }).catch(() => {});
    if (admin?.id) await prisma.adminUser.delete({ where: { id: admin.id } }).catch(() => {});
    if (createdLayoutIds.length > 0) {
      await prisma.seatLayout.deleteMany({ where: { id: { in: createdLayoutIds } } }).catch(() => {});
    }
    if (prevPublishedIds.length > 0) {
      await prisma.seatLayout.updateMany({
        where: { id: { in: prevPublishedIds } },
        data: { status: 'published' }
      }).catch(() => {});
    }
  });

  // Archive pre-existing published layouts cleanly for isolated sync test
  if (prevPublishedIds.length > 0) {
    await prisma.seatLayout.updateMany({
      where: { id: { in: prevPublishedIds } },
      data: { status: 'archived' }
    });
  }

  const legacyLayout = await prisma.$transaction((tx) => createLegacy40SeatPublishedLayout(tx, runId));
  createdLayoutIds.push(legacyLayout.id);

  // =========================================================================
  // Part 1: sync-kiosk-floor-layout.mjs (--dry-run, --draft, --publish guard & ok, --use-demo-codes)
  // =========================================================================
  const dryRes = await runSyncKioskFloorLayout({ mode: 'dry-run', client: prisma });
  assert.equal(dryRes.created_layout_id, null);
  assert.equal(dryRes.counts.seats, 40);
  assert.equal(dryRes.counts.tables, 10);
  assert.equal(dryRes.counts.zones, 3);
  assert.deepEqual(dryRes.canvas, { w: 720, h: 1167, rotation: 0 });
  assert.deepEqual(dryRes.door, [375, 1160]);
  const allowedFixtureLabels = new Set(['', '櫃檯', '燙豆區', '拼豆牆', '置物櫃', '展示島', '沙發']);
  for (const sh of dryRes.floor_map.shapes) {
    if (sh.kind === 'fixture') {
      assert.ok(allowedFixtureLabels.has(sh.label), `Unexpected fixture label: ${sh.label}`);
    }
  }

  const draftRes = await runSyncKioskFloorLayout({ mode: 'draft', client: prisma });
  assert.ok(draftRes.created_layout_id);
  createdLayoutIds.push(draftRes.created_layout_id);
  const draftRow = await prisma.seatLayout.findUnique({
    where: { id: draftRes.created_layout_id },
    include: { zones: true, tables: { include: { zone: true } }, seats: true }
  });
  assert.equal(draftRow.status, 'draft');
  assert.equal(draftRow.canvas_w, 720);
  assert.equal(draftRow.canvas_h, 1167);
  assert.equal(draftRow.kiosk_map_rotation, 0);
  assert.deepEqual(draftRow.rules_json, legacyLayout.rules_json);
  assert.equal(draftRow.seats.length, 40);
  const seat41 = draftRow.seats.find((s) => s.code === '4-1');
  const tbl4 = draftRow.tables.find((tbl) => tbl.id === seat41?.table_id);
  assert.equal(tbl4?.cx, 350);
  assert.equal(tbl4?.cy, 840);
  assert.equal(tbl4?.w, 140);
  assert.equal(tbl4?.h, 70);

  // Create future session & locked booking to test --publish guard
  admin = await prisma.adminUser.create({
    data: { name: `R75Mgr_${runId}`, password: `R75Pass_${runId}!`, role: 'super_admin', permissions: ['all'], is_active: true }
  });
  cust = await prisma.user.create({
    data: { line_user_id: `U_r75_${runId}`, name: '張樣本', phone: '0912345678' }
  });
  futureSession = await prisma.session.create({
    data: { session_date: futureDate, start_time: '14:00', end_time: '15:00', max_capacity: 10 }
  });
  todaySession = await prisma.session.create({
    data: { session_date: todayDate, start_time: '14:00', end_time: '15:00', max_capacity: 10 }
  });

  await prisma.reservation.create({
    data: {
      booking_ref: bookingRefs[0],
      session_id: futureSession.id,
      user_id: cust.id,
      pax: 1,
      status: 'confirmed',
      is_seat_locked: true,
      assigned_seats: ['MISSING-99']
    }
  });

  await assert.rejects(
    () => runSyncKioskFloorLayout({ mode: 'publish', client: prisma }),
    (err) => err?.code === 'MISSING_LOCKED_SEATS'
  );
  const stillPublished = await prisma.seatLayout.findUnique({ where: { id: legacyLayout.id } });
  assert.equal(stillPublished.status, 'published');

  await prisma.reservation.updateMany({
    where: { booking_ref: bookingRefs[0] },
    data: { assigned_seats: ['4-1'] }
  });

  const pubRes = await runSyncKioskFloorLayout({ mode: 'publish', client: prisma });
  assert.ok(pubRes.created_layout_id);
  createdLayoutIds.push(pubRes.created_layout_id);
  const oldAfterPub = await prisma.seatLayout.findUnique({ where: { id: legacyLayout.id } });
  const newAfterPub = await prisma.seatLayout.findUnique({ where: { id: pubRes.created_layout_id } });
  // Historical layout (effective_from < today) stays published so past dates resolve accurately
  assert.equal(oldAfterPub.status, 'published');
  assert.equal(newAfterPub.status, 'published');
  assert.equal((await getActiveLayoutForDate(prisma, '2025-06-01')).id, legacyLayout.id);
  assert.equal((await getActiveLayoutForDate(prisma, todayStr)).id, newAfterPub.id);
  assert.equal((await getActiveLayoutForDate(prisma, addDaysYmd(todayStr, 1))).id, newAfterPub.id);

  // Publishing again on the same day archives the same-day layout while preserving historical layout
  const pubRes2 = await runSyncKioskFloorLayout({ mode: 'publish', client: prisma });
  assert.ok(pubRes2.created_layout_id);
  createdLayoutIds.push(pubRes2.created_layout_id);
  const oldAfterPub2 = await prisma.seatLayout.findUnique({ where: { id: legacyLayout.id } });
  const firstSameDayAfterPub2 = await prisma.seatLayout.findUnique({ where: { id: pubRes.created_layout_id } });
  const secondSameDayAfterPub2 = await prisma.seatLayout.findUnique({ where: { id: pubRes2.created_layout_id } });
  assert.equal(oldAfterPub2.status, 'published');
  assert.equal(firstSameDayAfterPub2.status, 'archived');
  assert.equal(secondSameDayAfterPub2.status, 'published');
  assert.equal((await getActiveLayoutForDate(prisma, todayStr)).id, pubRes2.created_layout_id);

  const demoDry = await runSyncKioskFloorLayout({ mode: 'dry-run', useDemoCodes: true, client: prisma });
  assert.equal(demoDry.counts.seats, 40);
  assert.ok(demoDry.floor_map.seats.some((s) => s.code === 'A1-1'));
  assert.ok(demoDry.floor_map.seats.some((s) => s.code === 'C1-4'));

  // =========================================================================
  // Part 2: moveSeat sets is_seat_locked: true while preserving attendance
  // =========================================================================
  server = await startLocalServer();
  const adminToken = jwt.sign(
    { id: admin.id, name: admin.name, role: 'admin', token_version: admin.token_version },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  await prisma.reservation.create({
    data: {
      booking_ref: bookingRefs[1],
      session_id: futureSession.id,
      user_id: cust.id,
      pax: 2,
      status: 'confirmed',
      seat_source: 'auto',
      is_seat_locked: false,
      attendance: null,
      checked_in_at: null,
      assigned_seats: ['1-1', '1-2']
    }
  });
  await prisma.bookingPerson.createMany({
    data: [
      { booking_ref: bookingRefs[1], person_no: 1, seat_code: '1-1', status: 'active' },
      { booking_ref: bookingRefs[1], person_no: 2, seat_code: '1-2', status: 'active' }
    ]
  });

  const moveResp = await fetch(`${server.baseUrl}/api/floor/${bookingRefs[1]}/move-seat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ from_seat: '1-2', to_seat: '1-3', mode: 'move' })
  });
  assert.equal(moveResp.status, 200);
  const afterMove = await prisma.reservation.findFirst({ where: { booking_ref: bookingRefs[1] } });
  assert.deepEqual(afterMove.assigned_seats, ['1-1', '1-3']);
  assert.equal(afterMove.seat_source, 'staff');
  assert.equal(afterMove.is_seat_locked, true);
  assert.equal(afterMove.attendance, null);
  assert.equal(afterMove.checked_in_at, null);

  // Reset is_seat_locked and test internal swap
  await prisma.reservation.updateMany({
    where: { booking_ref: bookingRefs[1] },
    data: { is_seat_locked: false, seat_source: 'auto' }
  });
  const swapResp = await fetch(`${server.baseUrl}/api/floor/${bookingRefs[1]}/move-seat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ from_seat: '1-1', to_seat: '1-3', mode: 'swap' })
  });
  assert.equal(swapResp.status, 200);
  const afterSwap = await prisma.reservation.findFirst({ where: { booking_ref: bookingRefs[1] } });
  assert.deepEqual(afterSwap.assigned_seats, ['1-3', '1-1']);
  assert.equal(afterSwap.seat_source, 'staff');
  assert.equal(afterSwap.is_seat_locked, true);
  assert.equal(afterSwap.attendance, null);
  assert.equal(afterSwap.checked_in_at, null);

  // =========================================================================
  // Part 3: IroningMethodOption sample photo upload, stream, retention isolation, delete
  // =========================================================================
  method = await prisma.ironingMethodOption.create({
    data: { code: `r75_sample_${runId}`, name: '樣本測試燙', extra_price: 0, is_active: true, sort_order: 99 }
  });

  // Invalid magic bytes -> 422
  const badPhotoResp = await fetch(`${server.baseUrl}/api/self-works/admin/iron-methods/${method.id}/photo`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ photo_data_url: `data:image/png;base64,${Buffer.from('not-an-image').toString('base64')}` })
  });
  assert.equal(badPhotoResp.status, 422);

  // Upload PNG -> 200
  const pngResp = await fetch(`${server.baseUrl}/api/self-works/admin/iron-methods/${method.id}/photo`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ photo_data_url: `data:image/png;base64,${TINY_PNG.toString('base64')}` })
  });
  assert.equal(pngResp.status, 200);
  const pngBody = await pngResp.json();
  assert.equal(pngBody.method.has_sample_photo, true);
  assert.ok(pngBody.method.sample_photo_url.startsWith(`/api/self-works/iron-methods/${method.id}/photo?v=`));
  const firstFileRel = pngBody.method.sample_photo_path;
  sampleFilesToClean.push(firstFileRel);
  const firstAbs = path.resolve(IRON_METHOD_SAMPLE_ROOT, firstFileRel);
  assert.ok(await fs.stat(firstAbs));

  // Public unauthenticated stream returns 200 with nosniff and exact bytes
  const publicImgResp = await fetch(`${server.baseUrl}${pngBody.method.sample_photo_url}`);
  assert.equal(publicImgResp.status, 200);
  assert.equal(publicImgResp.headers.get('x-content-type-options'), 'nosniff');
  assert.match(publicImgResp.headers.get('cache-control') || '', /max-age=3600/);
  const streamBuf = Buffer.from(await publicImgResp.arrayBuffer());
  assert.deepEqual(streamBuf, TINY_PNG);

  // Overwrite with JPEG -> old PNG file must be deleted
  const jpgResp = await fetch(`${server.baseUrl}/api/self-works/admin/iron-methods/${method.id}/photo`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ photo_data_url: `data:image/jpeg;base64,${TINY_JPEG.toString('base64')}` })
  });
  assert.equal(jpgResp.status, 200);
  const jpgBody = await jpgResp.json();
  const secondFileRel = jpgBody.method.sample_photo_path;
  sampleFilesToClean.push(secondFileRel);
  assert.notEqual(secondFileRel, firstFileRel);
  await assert.rejects(() => fs.stat(firstAbs), { code: 'ENOENT' });
  assert.ok(await fs.stat(path.resolve(IRON_METHOD_SAMPLE_ROOT, secondFileRel)));

  // Customer getBookingSelfWorks exposes sample_photo_url & strips internal sample_photo_path
  await prisma.reservation.create({
    data: {
      booking_ref: bookingRefs[2],
      session_id: todaySession.id,
      user_id: cust.id,
      pax: 1,
      status: 'confirmed',
      is_self_service: true,
      assigned_seats: ['1-1']
    }
  });
  const scopedToken = signSelfWorkToken(bookingRefs[2], todayStr);
  const bookingSelfResp = await fetch(
    `${server.baseUrl}/api/self-works/booking/${bookingRefs[2]}?t=${encodeURIComponent(scopedToken)}`
  );
  assert.equal(bookingSelfResp.status, 200);
  const bookingSelfJson = await bookingSelfResp.json();
  const publicMethod = bookingSelfJson.iron_methods.find((m) => m.id === method.id);
  assert.ok(publicMethod);
  assert.equal(publicMethod.has_sample_photo, true);
  assert.ok(publicMethod.sample_photo_url.startsWith(`/api/self-works/iron-methods/${method.id}/photo?v=`));
  assert.equal('sample_photo_path' in publicMethod, false);

  // Retention purge MUST NOT delete iron method sample photos
  await purgeExpiredSelfWorkPhotos({
    now: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    ironRetentionDays: 1,
    storageRetentionDays: 1,
    client: prisma
  });
  assert.ok(await fs.stat(path.resolve(IRON_METHOD_SAMPLE_ROOT, secondFileRel)));

  // Delete photo clears DB & file and public stream becomes 404
  const delPhotoResp = await fetch(`${server.baseUrl}/api/self-works/admin/iron-methods/${method.id}/photo`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.equal(delPhotoResp.status, 200);
  const delPhotoBody = await delPhotoResp.json();
  assert.equal(delPhotoBody.method.has_sample_photo, false);
  assert.equal(delPhotoBody.method.sample_photo_url, null);
  await assert.rejects(() => fs.stat(path.resolve(IRON_METHOD_SAMPLE_ROOT, secondFileRel)), { code: 'ENOENT' });
  const afterDelStream = await fetch(`${server.baseUrl}/api/self-works/iron-methods/${method.id}/photo`);
  assert.equal(afterDelStream.status, 404);

  // Upload again and delete whole method -> cleans physical file
  const pngResp2 = await fetch(`${server.baseUrl}/api/self-works/admin/iron-methods/${method.id}/photo`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ photo_data_url: `data:image/png;base64,${TINY_PNG.toString('base64')}` })
  });
  assert.equal(pngResp2.status, 200);
  const rel3 = (await pngResp2.json()).method.sample_photo_path;
  sampleFilesToClean.push(rel3);

  const delMethodResp = await fetch(`${server.baseUrl}/api/self-works/admin/iron-methods/${method.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.equal(delMethodResp.status, 200);
  method = null;
  await assert.rejects(() => fs.stat(path.resolve(IRON_METHOD_SAMPLE_ROOT, rel3)), { code: 'ENOENT' });
});
