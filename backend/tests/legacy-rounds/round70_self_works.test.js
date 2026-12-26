import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import axios from 'axios';
import jwt from 'jsonwebtoken';
import prisma from '../../src/prismaClient.js';
import authRoutes from '../../src/routes/auth.js';
import dailySettingsRoutes from '../../src/routes/dailySettings.js';
import reservationRoutes from '../../src/routes/reservations.js';
import selfWorkRoutes from '../../src/routes/selfWorks.js';
import { getGlobalSetting } from '../../src/controllers/dailySettingController.js';
import { applyBodyParsers } from '../../src/middlewares/bodyParsers.js';
import { ensureDefaultIroningMethods } from '../../src/services/selfService/ironingDefaults.js';
import { signSelfWorkToken, verifySelfWorkToken } from '../../src/services/selfService/workToken.js';
import { sendSelfServiceFirstCheckinOnce } from '../../src/utils/lineMessaging.js';
import { purgeExpiredSelfWorkPhotos, SELF_WORK_MEDIA_ROOT } from '../../src/services/selfService/workMediaRetention.js';
import { dateOnly, toTaipeiDateString } from '../../../shared/time.js';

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

test('Round 70 Self Works: seed, scoped token, masking, 3-button deduped push, magic bytes, split retention purge', async (t) => {
  const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const todayStr = toTaipeiDateString(new Date());
  const todayDate = dateOnly(todayStr);
  const bookingRef = `R70-TEST-${runId}`;
  const otherRef = `R70-OTHER-${runId}`;
  const custLineId = `U_r70_cust_${runId}`;
  const otherCustLineId = `U_r70_other_${runId}`;
  const origPost = axios.post;
  const origToken = process.env.LINE_MESSAGING_ACCESS_TOKEN;

  const createdFiles = [];
  let server = null;
  let user = null;
  let otherUser = null;
  let admin = null;
  let session = null;
  const pushedPayloads = [];

  t.after(async () => {
    axios.post = origPost;
    if (origToken === undefined) delete process.env.LINE_MESSAGING_ACCESS_TOKEN;
    else process.env.LINE_MESSAGING_ACCESS_TOKEN = origToken;
    if (server) await server.close();
    for (const rel of createdFiles) {
      await fs.unlink(path.resolve(SELF_WORK_MEDIA_ROOT, rel)).catch(() => {});
    }
    await prisma.selfServiceWork.deleteMany({ where: { booking_ref: { in: [bookingRef, otherRef] } } }).catch(() => {});
    await prisma.lineMessageLog.deleteMany({ where: { booking_ref: bookingRef } }).catch(() => {});
    await prisma.lineConversation.deleteMany({ where: { line_user_id: { in: [custLineId, otherCustLineId] } } }).catch(() => {});
    await prisma.reservation.deleteMany({ where: { booking_ref: { in: [bookingRef, otherRef] } } }).catch(() => {});
    if (session?.id) await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    if (user?.id) await prisma.user.delete({ where: { id: user.id } }).catch(() => {});
    if (otherUser?.id) await prisma.user.delete({ where: { id: otherUser.id } }).catch(() => {});
    if (admin?.id) await prisma.adminUser.delete({ where: { id: admin.id } }).catch(() => {});
  });

  // 1. Default 9 ironing methods seed on empty table
  await ensureDefaultIroningMethods(prisma);
  const methods = await prisma.ironingMethodOption.findMany({ where: { is_active: true } });
  assert.ok(methods.length >= 9, `Expected >= 9 ironing methods, got ${methods.length}`);
  const freeMethods = methods.filter((m) => m.extra_price === 0);
  const paidMethods = methods.filter((m) => m.extra_price === 10);
  assert.ok(freeMethods.length >= 7);
  assert.ok(paidMethods.length >= 2);
  const pickedMethod = paidMethods[0];

  // 2. Scoped token unit checks: valid, expired, tampered
  const goodToken = signSelfWorkToken(bookingRef, todayStr);
  const checkGood = verifySelfWorkToken(goodToken);
  assert.equal(checkGood.valid, true);
  assert.equal(checkGood.ref, bookingRef);

  const expiredToken = signSelfWorkToken(bookingRef, Math.floor(Date.now() / 1000) - 60);
  assert.equal(verifySelfWorkToken(expiredToken).reason, 'expired');
  assert.equal(verifySelfWorkToken(`${goodToken}x`).reason, 'bad_signature');

  // Seed user, session, reservation
  user = await prisma.user.create({
    data: {
      line_user_id: custLineId,
      name: '王小明',
      phone: '0912345678', // check-secrets: fake-data
      is_staff_account: false
    }
  });
  admin = await prisma.adminUser.create({
    data: {
      name: `R70管理員_${runId}`,
      password: `r70_adm_${runId}`,
      role: 'staff',
      permissions: ['settings', 'reservations'],
      is_active: true
    }
  });
  const adminToken = jwt.sign(
    { id: admin.id, role: 'admin', token_version: admin.token_version },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  session = await prisma.session.upsert({
    where: { session_date_start_time: { session_date: todayDate, start_time: '14:00' } },
    update: {},
    create: { session_date: todayDate, start_time: '14:00', end_time: '15:00', max_capacity: 10 }
  });
  await prisma.reservation.create({
    data: {
      booking_ref: bookingRef,
      session_id: session.id,
      user_id: user.id,
      pax: 1,
      status: 'confirmed',
      is_self_service: true,
      assigned_seats: ['A1-1']
    }
  });

  // 3. 3-button LINE card + dedup across kiosk & manual check-in
  process.env.LINE_MESSAGING_ACCESS_TOKEN = `r70_line_${runId}`;
  axios.post = async (_url, payload) => {
    pushedPayloads.push(payload);
    return { data: { ok: true } };
  };

  await sendSelfServiceFirstCheckinOnce(
    prisma,
    {
      booking_ref: bookingRef,
      session_date: todayStr,
      seats: ['A1-1'],
      zone: 'A區',
      until: '21:00'
    },
    user
  );
  // Second call (e.g. manual staff check-in after kiosk) must be deduplicated
  const secondPush = await sendSelfServiceFirstCheckinOnce(
    prisma,
    {
      booking_ref: bookingRef,
      session_date: todayStr,
      seats: ['A1-1'],
      zone: 'A區',
      until: '21:00'
    },
    user
  );
  assert.equal(pushedPayloads.length, 1, 'First check-in push must be sent only once per booking_ref');
  assert.equal(secondPush?.deduplicated, true);
  const footerBtns = pushedPayloads[0]?.messages?.[0]?.contents?.footer?.contents || [];
  assert.equal(footerBtns.length, 4, 'First check-in Flex card must have 4 buttons');
  assert.ok(footerBtns[0].action?.uri?.includes('/guide/self-service'));
  assert.ok(footerBtns.some((b) => b.action?.uri?.includes('tab=pass')));
  assert.ok(footerBtns.some((b) => b.action?.uri?.includes('tab=iron')));
  assert.ok(footerBtns.some((b) => b.action?.uri?.includes('tab=storage')));

  server = await startLocalServer();
  const baseUrl = server.baseUrl;

  // 4. Scoped token cross-booking 403 & expired 401 & unauthenticated masking
  const crossRes = await fetch(`${baseUrl}/api/self-works/booking/${otherRef}`, {
    headers: { 'X-Self-Work-Token': goodToken }
  });
  assert.equal(crossRes.status, 403);

  const expRes = await fetch(`${baseUrl}/api/self-works/booking/${bookingRef}`, {
    headers: { 'X-Self-Work-Token': expiredToken }
  });
  assert.equal(expRes.status, 401);

  const maskedRes = await fetch(`${baseUrl}/api/self-works/booking/${bookingRef}`, {
    headers: { 'X-Self-Work-Token': goodToken }
  });
  assert.equal(maskedRes.status, 200);
  const maskedText = await maskedRes.text();
  assert.equal(maskedText.includes('0912345678'), false, 'Unauthenticated scoped response must NOT leak raw phone'); // check-secrets: fake-data
  const maskedJson = JSON.parse(maskedText);
  assert.equal(maskedJson.is_logged_in, false);
  assert.equal(maskedJson.prefill, null);
  assert.equal(maskedJson.scoped_token, null);
  assert.ok(maskedJson.customer_hint.phone_masked.includes('***'));

  // 4b. Logged-in owner receives a valid scoped_token for external browser handoff; non-owner gets 401
  const ownerJwt = jwt.sign(
    { id: user.id, typ: 'customer', role: 'customer', line_user_id: user.line_user_id },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  const ownerRes = await fetch(`${baseUrl}/api/self-works/booking/${bookingRef}`, {
    headers: { Authorization: `Bearer ${ownerJwt}` }
  });
  assert.equal(ownerRes.status, 200);
  const ownerJson = await ownerRes.json();
  assert.equal(ownerJson.is_logged_in, true);
  assert.ok(ownerJson.scoped_token, 'Logged-in owner must receive scoped_token');
  const ownerTokenCheck = await fetch(`${baseUrl}/api/self-works/booking/${bookingRef}`, {
    headers: { 'X-Self-Work-Token': ownerJson.scoped_token }
  });
  assert.equal(ownerTokenCheck.status, 200, 'Returned scoped_token must work without cookie/JWT');

  otherUser = await prisma.user.create({
    data: {
      line_user_id: otherCustLineId,
      name: '非本人顧客',
      phone: '0912345699', // check-secrets: fake-data
      is_staff_account: false
    }
  });
  const otherJwt = jwt.sign(
    { id: otherUser.id, typ: 'customer', role: 'customer', line_user_id: otherUser.line_user_id },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  const nonOwnerRes = await fetch(`${baseUrl}/api/self-works/booking/${bookingRef}`, {
    headers: { Authorization: `Bearer ${otherJwt}` }
  });
  assert.ok(nonOwnerRes.status === 401 || nonOwnerRes.status === 403, `Non-owner must be rejected, got ${nonOwnerRes.status}`);
  const nonOwnerJson = await nonOwnerRes.json();
  assert.equal(nonOwnerJson.scoped_token ?? null, null);

  // 5. Reject non-image magic bytes (422)
  const fakeImgRes = await fetch(`${baseUrl}/api/self-works/booking/${bookingRef}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Self-Work-Token': goodToken },
    body: JSON.stringify({
      work_type: 'iron',
      iron_method_id: pickedMethod.id,
      customer_name: '王小明',
      customer_phone: '0912345678', // check-secrets: fake-data
      photo_data_url: `data:image/jpeg;base64,${Buffer.from('NOT_A_REAL_IMAGE_12345').toString('base64')}`
    })
  });
  assert.equal(fakeImgRes.status, 422);

  // 6. Upload valid PNG for both iron & storage
  const tinyPng = Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
    'hex'
  );
  const pngDataUrl = `data:image/png;base64,${tinyPng.toString('base64')}`;

  const ironRes = await fetch(`${baseUrl}/api/self-works/booking/${bookingRef}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Self-Work-Token': goodToken },
    body: JSON.stringify({
      work_type: 'iron',
      iron_method_id: pickedMethod.id,
      customer_name: '王小明',
      customer_phone: '0912345678', // check-secrets: fake-data
      note: 'R70燙法測試',
      photo_data_url: pngDataUrl
    })
  });
  assert.equal(ironRes.status, 201);
  const ironWorkId = (await ironRes.json()).work.id;

  const storageRes = await fetch(`${baseUrl}/api/self-works/booking/${bookingRef}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Self-Work-Token': goodToken },
    body: JSON.stringify({
      work_type: 'storage',
      customer_name: '王小明',
      customer_phone: '0912345678', // check-secrets: fake-data
      note: 'R70存版測試',
      photo_data_url: pngDataUrl
    })
  });
  assert.equal(storageRes.status, 201);
  const storageWorkId = (await storageRes.json()).work.id;

  const ironRow = await prisma.selfServiceWork.findUnique({ where: { id: ironWorkId } });
  const storageRow = await prisma.selfServiceWork.findUnique({ where: { id: storageWorkId } });
  if (ironRow?.photo_path) createdFiles.push(ironRow.photo_path);
  if (storageRow?.photo_path) createdFiles.push(storageRow.photo_path);

  // Stream photo with nosniff header
  const photoRes = await fetch(`${baseUrl}/api/self-works/photo/${ironWorkId}`, {
    headers: { 'X-Self-Work-Token': goodToken }
  });
  assert.equal(photoRes.status, 200);
  assert.equal(photoRes.headers.get('x-content-type-options'), 'nosniff');

  // Admin nav badge includes pending today work
  const badgeRes = await fetch(`${baseUrl}/api/reservations/admin/nav-badges`, {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.equal(badgeRes.status, 200);
  const badgeJson = await badgeRes.json();
  assert.ok(badgeJson.self_works_pending >= 2);

  // 7. Split retention purge: 20 days later, iron (14d) purged while storage (30d) retained!
  const plus20Days = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000);
  const purgeRes = await purgeExpiredSelfWorkPhotos({
    now: plus20Days,
    ironRetentionDays: 14,
    storageRetentionDays: 30,
    client: prisma
  });
  assert.equal(purgeRes.iron.purged_count >= 1, true);
  assert.equal(purgeRes.storage.purged_count, 0);

  const ironAfter = await prisma.selfServiceWork.findUnique({ where: { id: ironWorkId } });
  const storageAfter = await prisma.selfServiceWork.findUnique({ where: { id: storageWorkId } });
  assert.ok(ironAfter.photo_purged_at, 'Iron photo must be purged after 20d (>14d)');
  assert.equal(ironAfter.note, 'R70燙法測試', 'Text record must remain intact after photo purge');
  assert.equal(storageAfter.photo_purged_at, null, 'Storage photo must NOT be purged after 20d (<30d)');
});
