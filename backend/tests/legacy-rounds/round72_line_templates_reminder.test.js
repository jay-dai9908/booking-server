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
import lineRoutes from '../../src/routes/line.js';
import { getGlobalSetting } from '../../src/controllers/dailySettingController.js';
import { applyBodyParsers } from '../../src/middlewares/bodyParsers.js';
import { LINE_ASSETS_ROOT } from '../../src/services/line/assetService.js';
import { LINE_MEDIA_ROOT, purgeExpiredLineMedia } from '../../src/services/line/mediaRetention.js';
import { runBooking24hReminderScan, sendBookingReminderOnce } from '../../src/services/line/reminderService.js';
import { sendLinePushMessage } from '../../src/utils/lineMessaging.js';

function startLocalServer() {
  const app = express();
  applyBodyParsers(app);
  app.use(cookieParser());
  app.use('/api/auth', authRoutes);
  app.use('/api/daily-settings', dailySettingsRoutes);
  app.get('/api/global-settings', getGlobalSetting);
  app.use('/api/reservations', reservationRoutes);
  app.use('/api/line', lineRoutes);
  app.use((err, _req, res, _next) => {
    res.status(err?.status || 500).json({ error: err?.message || 'Internal error' });
  });
  const server = http.createServer(app);
  return new Promise((resolve, reject) => {
    server.listen(0, (err) => {
      if (err) return reject(err);
      const port = server.address().port;
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        close: () => new Promise((r) => server.close(r))
      });
    });
  });
}

// Minimal valid 1x1 PNG (68 bytes)
const TINY_PNG_BASE64 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function formatTaipeiDateOffset(offsetDays) {
  const now = new Date(Date.now() + offsetDays * 86400000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
  return parts;
}

function taipeiTimePlusHours(hours) {
  const target = new Date(Date.now() + hours * 3600000);
  const dateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(target);
  const timeParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Taipei',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(target);
  return { dateStr, startTime: timeParts };
}

test('Round 72: templates CRUD/4-switch sync, 24h rolling reminder, HTTPS asset library, and multi-bubble inbox reply', async (t) => {
  const runId = `${Date.now().toString().slice(-6)}_${Math.random().toString(36).slice(2, 5)}`;
  const fakeToken = `R72_TOKEN_${runId}_k8m2`;
  const fakeSecret = `R72_SECRET_${runId}_s9n3`;
  const custLineId = `U_r72_cust_${runId}`;
  const staffLineId = `U_r72_staff_${runId}`;

  const createdUserIds = [];
  const createdAdminIds = [];
  const createdSessionIds = [];
  const createdDailyDates = [];
  const createdResRefs = [];
  const createdAssetFiles = [];
  const createdMediaFiles = [];

  const origPost = axios.post;
  const origPublicSiteUrl = process.env.PUBLIC_SITE_URL;
  const origGlobal = await prisma.globalSetting.findUnique({ where: { id: 1 } });

  const pushedCalls = [];
  const repliedCalls = [];
  const inFlightMediaChecks = [];
  let baseUrl = '';
  let server = null;

  t.after(async () => {
    axios.post = origPost;
    if (origPublicSiteUrl === undefined) delete process.env.PUBLIC_SITE_URL;
    else process.env.PUBLIC_SITE_URL = origPublicSiteUrl;
    if (server) await server.close();

    for (const rel of createdAssetFiles) {
      await fs.unlink(path.resolve(LINE_ASSETS_ROOT, rel)).catch(() => {});
    }
    for (const rel of createdMediaFiles) {
      await fs.unlink(path.resolve(LINE_MEDIA_ROOT, rel)).catch(() => {});
    }

    await prisma.lineMessageLog.deleteMany({
      where: {
        OR: [
          { line_user_id: { in: [custLineId, staffLineId] } },
          { booking_ref: { in: createdResRefs } }
        ]
      }
    }).catch(() => {});
    await prisma.lineConversation.deleteMany({
      where: { line_user_id: { in: [custLineId, staffLineId] } }
    }).catch(() => {});
    await prisma.lineQuickReply.deleteMany({ where: { shortcut: { startsWith: `/r72_${runId}` } } }).catch(() => {});
    await prisma.lineAsset.deleteMany({ where: { title: { startsWith: `R72測試素材_${runId}` } } }).catch(() => {});
    await prisma.lineMessageTemplate.deleteMany({ where: { updated_by: { contains: runId } } }).catch(() => {});

    await prisma.bookingPrepay.deleteMany({
      where: { booking_ref: { in: createdResRefs } }
    }).catch(() => {});
    if (createdResRefs.length) {
      await prisma.reservation.deleteMany({ where: { booking_ref: { in: createdResRefs } } }).catch(() => {});
    }
    if (createdSessionIds.length) {
      await prisma.session.deleteMany({ where: { id: { in: createdSessionIds } } }).catch(() => {});
    }
    if (createdDailyDates.length) {
      await prisma.dailySetting.deleteMany({
        where: { date: { in: createdDailyDates.map((d) => new Date(`${d}T00:00:00.000Z`)) } }
      }).catch(() => {});
    }
    if (createdUserIds.length) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
    }
    if (createdAdminIds.length) {
      await prisma.adminUser.deleteMany({ where: { id: { in: createdAdminIds } } }).catch(() => {});
    }
    if (origGlobal) {
      await prisma.globalSetting.update({
        where: { id: 1 },
        data: {
          line_messaging_token: origGlobal.line_messaging_token,
          line_channel_secret: origGlobal.line_channel_secret,
          line_auto_notify_booking: origGlobal.line_auto_notify_booking,
          line_auto_notify_cancel: origGlobal.line_auto_notify_cancel,
          line_auto_reminder_regular: origGlobal.line_auto_reminder_regular,
          line_auto_reminder_self: origGlobal.line_auto_reminder_self,
          line_skip_staff_auto_notify: origGlobal.line_skip_staff_auto_notify
        }
      }).catch(() => {});
    }
  });

  const checkInFlightPublicMedia = async (phase, body) => {
    if (!baseUrl || !Array.isArray(body?.messages)) return;
    for (const msg of body.messages) {
      if (msg?.type === 'image' && typeof msg.originalContentUrl === 'string' && msg.originalContentUrl.includes('/api/line/public-media/')) {
        const tokenPath = msg.originalContentUrl.slice(msg.originalContentUrl.indexOf('/api/line/public-media/'));
        const res = await fetch(`${baseUrl}${tokenPath}`);
        const buf = Buffer.from(await res.arrayBuffer());
        inFlightMediaChecks.push({ phase, tokenPath, status: res.status, byteLength: buf.length, isPng: buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 });
      }
    }
  };

  axios.post = async (url, body) => {
    if (url.includes('/message/reply')) {
      await checkInFlightPublicMedia('reply', body);
      if (body.replyToken === 'EXPIRED_TOKEN') {
        const err = new Error('Invalid reply token');
        err.response = { status: 400, data: { message: 'Invalid reply token' } };
        throw err;
      }
      repliedCalls.push({ url, body });
      return { data: { ok: true } };
    }
    if (url.includes('/message/push')) {
      await checkInFlightPublicMedia('push', body);
      pushedCalls.push({ url, body });
      return { data: { ok: true } };
    }
    return { data: {} };
  };

  // Seed admin users
  const settingsAdmin = await prisma.adminUser.create({
    data: {
      name: `R72管理_${runId}`,
      password: `r72_set_${runId}`,
      role: 'staff',
      permissions: ['settings'],
      is_active: true
    }
  });
  createdAdminIds.push(settingsAdmin.id);

  const nonSettingsAdmin = await prisma.adminUser.create({
    data: {
      name: `R72無設定權_${runId}`,
      password: `r72_mem_${runId}`,
      role: 'staff',
      permissions: ['members'],
      is_active: true
    }
  });
  createdAdminIds.push(nonSettingsAdmin.id);

  const settingsToken = jwt.sign(
    { id: settingsAdmin.id, role: 'admin', token_version: settingsAdmin.token_version },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  const nonSettingsToken = jwt.sign(
    { id: nonSettingsAdmin.id, role: 'admin', token_version: nonSettingsAdmin.token_version },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  // Seed customer & staff customer
  const custUser = await prisma.user.create({
    data: {
      line_user_id: custLineId,
      name: `R72顧客_${runId}`,
      phone: `0972${runId.slice(0, 6)}`, // check-secrets: fake-data
      is_staff_account: false
    }
  });
  createdUserIds.push(custUser.id);

  const staffUser = await prisma.user.create({
    data: {
      line_user_id: staffLineId,
      name: `R72員工_${runId}`,
      phone: `0973${runId.slice(0, 6)}`, // check-secrets: fake-data
      is_staff_account: true
    }
  });
  createdUserIds.push(staffUser.id);

  await prisma.globalSetting.update({
    where: { id: 1 },
    data: {
      line_messaging_token: fakeToken,
      line_channel_secret: fakeSecret,
      line_auto_notify_booking: true,
      line_auto_notify_cancel: true,
      line_auto_reminder_regular: false,
      line_auto_reminder_self: false,
      line_skip_staff_auto_notify: true
    }
  });

  server = await startLocalServer();
  baseUrl = server.baseUrl;

  // 1. Permission guard: non-settings admin gets 403 on templates/assets/quick-replies
  const forbiddenTpl = await fetch(`${baseUrl}/api/line/admin/templates/booking_confirmed`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${nonSettingsToken}` },
    body: JSON.stringify({ title: 'Unauthorized' })
  });
  assert.equal(forbiddenTpl.status, 403);

  const forbiddenAsset = await fetch(`${baseUrl}/api/line/admin/assets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${nonSettingsToken}` },
    body: JSON.stringify({ title: 'x', image_base64: TINY_PNG_BASE64 })
  });
  assert.equal(forbiddenAsset.status, 403);

  // 2. Templates CRUD + character limits + 4-switch bidirectional sync
  const tplListRes = await fetch(`${baseUrl}/api/line/admin/templates`, {
    headers: { Authorization: `Bearer ${settingsToken}` }
  });
  assert.equal(tplListRes.status, 200);
  const tplListBody = await tplListRes.json();
  assert.equal(tplListBody.templates.length, 12);
  assert.ok(tplListBody.staff_test_recipients.some((s) => s.id === staffUser.id));

  // Reject >100 char title with 422
  const overLimitRes = await fetch(`${baseUrl}/api/line/admin/templates/booking_confirmed`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({ title: '甲'.repeat(105) })
  });
  assert.equal(overLimitRes.status, 422);

  // Update booking_reminder_1d_regular & verify GlobalSetting.line_auto_reminder_regular syncs to true
  const updateRemRegRes = await fetch(`${baseUrl}/api/line/admin/templates/booking_reminder_1d_regular`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      is_enabled: true,
      title: '明日預約提醒 {{date}}',
      body_text: '時段 {{time_range}}，請準時報到 ({{booking_ref}})',
      button_label: '查看預約'
    })
  });
  assert.equal(updateRemRegRes.status, 200);
  let gsAfter = await prisma.globalSetting.findUnique({ where: { id: 1 } });
  assert.equal(gsAfter.line_auto_reminder_regular, true, 'Template toggle must sync GlobalSetting.line_auto_reminder_regular');

  // Toggle GlobalSetting.line_auto_reminder_self via PUT /api/daily-settings/global -> syncs template state
  const gsPutRes = await fetch(`${baseUrl}/api/daily-settings/global`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({ line_auto_reminder_self: true })
  });
  assert.equal(gsPutRes.status, 200);
  const tplListAfterRes = await fetch(`${baseUrl}/api/line/admin/templates`, {
    headers: { Authorization: `Bearer ${settingsToken}` }
  });
  const tplListAfterBody = await tplListAfterRes.json();
  const selfRemTpl = tplListAfterBody.templates.find((x) => x.template_key === 'booking_reminder_1d_self');
  assert.equal(selfRemTpl?.is_enabled, true, 'GlobalSetting toggle must sync template is_enabled');

  // Test template preview sends to staff user even when skip_staff is true
  pushedCalls.length = 0;
  const testSendRes = await fetch(`${baseUrl}/api/line/admin/templates/booking_reminder_1d_regular/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({ user_id: staffUser.id })
  });
  assert.equal(testSendRes.status, 200);
  assert.equal(pushedCalls.length, 1);
  assert.ok(JSON.stringify(pushedCalls[0].body).includes('明日預約提醒'));

  // Reset restores DB overrides to empty (falling back to defaults) while preserving is_enabled
  const resetRes = await fetch(`${baseUrl}/api/line/admin/templates/booking_reminder_1d_regular/reset`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${settingsToken}` }
  });
  assert.equal(resetRes.status, 200);
  const resetBody = await resetRes.json();
  assert.equal(resetBody.template.is_enabled, true);
  assert.equal(resetBody.template.title, '');
  assert.ok(resetBody.template.defaults.title.length > 0);

  // 3. Rolling 24h Booking Reminder Scan + Dedup + Prepay/Staff/Window Boundaries
  const futureFarDate = formatTaipeiDateOffset(5); // > 24h
  const soonWindow = taipeiTimePlusHours(6); // ~6h from now (<= 24h)
  const soonWindowSelf = taipeiTimePlusHours(8);

  for (const d of [futureFarDate, soonWindow.dateStr, soonWindowSelf.dateStr]) {
    if (!createdDailyDates.includes(d)) createdDailyDates.push(d);
  }

  // Ensure daily settings for test dates (iron_mode: 'next' to verify snake_case ironText integration)
  await prisma.dailySetting.upsert({
    where: { date: new Date(`${soonWindowSelf.dateStr}T00:00:00.000Z`) },
    update: { is_self_service: true, iron_mode: 'next' },
    create: { date: new Date(`${soonWindowSelf.dateStr}T00:00:00.000Z`), is_self_service: true, iron_mode: 'next' }
  });

  const farSession = await prisma.session.create({
    data: {
      session_date: new Date(`${futureFarDate}T00:00:00.000Z`),
      start_time: '14:00',
      end_time: '15:00',
      max_capacity: 10
    }
  });
  createdSessionIds.push(farSession.id);

  const soonRegSession = await prisma.session.create({
    data: {
      session_date: new Date(`${soonWindow.dateStr}T00:00:00.000Z`),
      start_time: soonWindow.startTime,
      end_time: '23:59',
      max_capacity: 10
    }
  });
  createdSessionIds.push(soonRegSession.id);

  const soonSelfSession = await prisma.session.create({
    data: {
      session_date: new Date(`${soonWindowSelf.dateStr}T00:00:00.000Z`),
      start_time: soonWindowSelf.startTime,
      end_time: '23:59',
      max_capacity: 10
    }
  });
  createdSessionIds.push(soonSelfSession.id);

  const refFar = `R72FAR${runId.slice(0, 6)}`;
  const refRegSoon = `R72REG${runId.slice(0, 6)}`;
  const refStaffSoon = `R72STF${runId.slice(0, 6)}`;
  const refSelfUnpaid = `R72UNP${runId.slice(0, 6)}`;
  const refSelfCash = `R72CSH${runId.slice(0, 6)}`;
  createdResRefs.push(refFar, refRegSoon, refStaffSoon, refSelfUnpaid, refSelfCash);

  await prisma.reservation.createMany({
    data: [
      {
        booking_ref: refFar,
        session_id: farSession.id,
        user_id: custUser.id,
        pax: 1,
        status: 'confirmed',
        is_self_service: false
      },
      {
        booking_ref: refRegSoon,
        session_id: soonRegSession.id,
        user_id: custUser.id,
        pax: 2,
        status: 'confirmed',
        is_self_service: false
      },
      {
        booking_ref: refStaffSoon,
        session_id: soonRegSession.id,
        user_id: staffUser.id,
        pax: 1,
        status: 'confirmed',
        is_self_service: false
      },
      {
        booking_ref: refSelfUnpaid,
        session_id: soonSelfSession.id,
        user_id: custUser.id,
        pax: 1,
        status: 'pending_payment',
        is_self_service: true
      },
      {
        booking_ref: refSelfCash,
        session_id: soonSelfSession.id,
        user_id: custUser.id,
        pax: 1,
        status: 'confirmed',
        is_self_service: true,
        payment_method: 'pay_at_store'
      }
    ]
  });

  await prisma.bookingPrepay.createMany({
    data: [
      {
        booking_ref: refSelfUnpaid,
        user_id: custUser.id,
        total_amount: 400,
        amount_due: 400,
        status: 'pending_payment'
      },
      {
        booking_ref: refSelfCash,
        user_id: custUser.id,
        total_amount: 400,
        amount_due: 400,
        status: 'pay_at_store'
      }
    ]
  });

  // First test regular enabled ONLY, self disabled
  await prisma.globalSetting.update({
    where: { id: 1 },
    data: { line_auto_reminder_regular: true, line_auto_reminder_self: false }
  });
  pushedCalls.length = 0;
  await runBooking24hReminderScan();

  let regLog = await prisma.lineMessageLog.findFirst({ where: { booking_ref: refRegSoon, event_type: 'booking_reminder_1d' } });
  let farLog = await prisma.lineMessageLog.findFirst({ where: { booking_ref: refFar, event_type: 'booking_reminder_1d' } });
  let staffLog = await prisma.lineMessageLog.findFirst({ where: { booking_ref: refStaffSoon, event_type: 'booking_reminder_1d' } });
  let selfCashLog = await prisma.lineMessageLog.findFirst({ where: { booking_ref: refSelfCash, event_type: 'booking_reminder_1d' } });
  assert.equal(regLog?.status, 'sent', 'Regular within 24h must send reminder');
  assert.equal(farLog, null, '>24h reservation must NOT receive reminder yet');
  assert.equal(staffLog?.status, 'skipped_staff', 'Staff customer must be marked skipped_staff');
  assert.equal(selfCashLog, null, 'Self reminder disabled -> must NOT send for self booking');

  // Enable self reminder ONLY, regular disabled -> refSelfCash gets reminder, refSelfUnpaid skipped, refRegSoon NOT duplicated
  await prisma.globalSetting.update({
    where: { id: 1 },
    data: { line_auto_reminder_regular: false, line_auto_reminder_self: true }
  });
  pushedCalls.length = 0;
  await runBooking24hReminderScan();

  selfCashLog = await prisma.lineMessageLog.findFirst({ where: { booking_ref: refSelfCash, event_type: 'booking_reminder_1d' } });
  const selfUnpaidLog = await prisma.lineMessageLog.findFirst({ where: { booking_ref: refSelfUnpaid, event_type: 'booking_reminder_1d' } });
  assert.equal(selfCashLog?.status, 'sent', 'Self pay_at_store within 24h must send reminder when self toggle enabled');
  assert.equal(selfUnpaidLog, null, 'Unverified pending_payment self reservation must NOT send reminder');
  assert.ok(
    JSON.stringify(pushedCalls).includes('店員會在隔天協助熨燙'),
    '24h reminder card must honor DailySetting iron_mode=next via snake_case ironText params'
  );

  // Re-run scan with both true -> zero duplicate logs for refRegSoon & refSelfCash
  await prisma.globalSetting.update({
    where: { id: 1 },
    data: { line_auto_reminder_regular: true, line_auto_reminder_self: true }
  });
  await runBooking24hReminderScan();
  const regCount = await prisma.lineMessageLog.count({ where: { booking_ref: refRegSoon, event_type: 'booking_reminder_1d' } });
  const selfCount = await prisma.lineMessageLog.count({ where: { booking_ref: refSelfCash, event_type: 'booking_reminder_1d' } });
  assert.equal(regCount, 1);
  assert.equal(selfCount, 1);

  // Explicit helper immediate trigger after prepay verified
  await prisma.reservation.updateMany({ where: { booking_ref: refSelfUnpaid }, data: { status: 'confirmed' } });
  await prisma.bookingPrepay.updateMany({ where: { booking_ref: refSelfUnpaid }, data: { status: 'verified' } });
  const immRes = await sendBookingReminderOnce(prisma, refSelfUnpaid);
  assert.equal(immRes.ok, true);
  const immLog = await prisma.lineMessageLog.findFirst({
    where: { booking_ref: refSelfUnpaid, event_type: 'booking_reminder_1d' }
  });
  assert.equal(immLog?.status, 'sent');

  // 4. Public Asset Library + Magic Bytes + 409 Reference Guard + 422 without HTTPS origin
  const badAssetRes = await fetch(`${baseUrl}/api/line/admin/assets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      title: `R72測試素材_${runId}_bad`,
      image_base64: `data:image/png;base64,${Buffer.from('not-an-image').toString('base64')}`
    })
  });
  assert.equal(badAssetRes.status, 422, 'Non-image magic bytes must return 422');

  const okAssetRes = await fetch(`${baseUrl}/api/line/admin/assets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      title: `R72測試素材_${runId}_ok`,
      category: 'guide',
      image_base64: TINY_PNG_BASE64
    })
  });
  assert.equal(okAssetRes.status, 201);
  const okAssetBody = await okAssetRes.json();
  const asset = okAssetBody.asset;
  createdAssetFiles.push(asset.file_path);

  // Public stream asset
  const streamAssetRes = await fetch(`${baseUrl}${asset.preview_url}`);
  assert.equal(streamAssetRes.status, 200);
  assert.equal(streamAssetRes.headers.get('x-content-type-options'), 'nosniff');

  // Create Quick Reply referencing asset -> DELETE asset returns 409
  const qrRes = await fetch(`${baseUrl}/api/line/admin/quick-replies`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      title: 'WiFi 引導',
      shortcut: `/r72_${runId}`,
      category: 'faq',
      reply_mode: 'messages',
      messages_json: { text: '請參考附圖連上店內 Wi-Fi', asset_ids: [asset.id] }
    })
  });
  assert.equal(qrRes.status, 201);
  const qrBody = await qrRes.json();
  const qrId = qrBody.quick_reply.id;

  const delLockedAsset = await fetch(`${baseUrl}/api/line/admin/assets/${asset.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${settingsToken}` }
  });
  assert.equal(delLockedAsset.status, 409, 'Asset referenced by quick reply must be protected with 409');

  // 5. Multi-bubble Inbox Reply, HTTPS Origin Requirement, >5 cap, Temp Media Purge vs Permanent Asset
  const conv = await prisma.lineConversation.upsert({
    where: { line_user_id: custLineId },
    update: {
      user_id: custUser.id,
      display_name: custUser.name,
      is_following: true,
      last_reply_token: 'EXPIRED_TOKEN',
      last_reply_token_at: new Date(),
      last_message_at: new Date()
    },
    create: {
      line_user_id: custLineId,
      user_id: custUser.id,
      display_name: custUser.name,
      is_following: true,
      last_reply_token: 'EXPIRED_TOKEN',
      last_reply_token_at: new Date(),
      last_message_at: new Date()
    }
  });

  // Without HTTPS origin -> 422 when attaching image/asset
  delete process.env.PUBLIC_SITE_URL;
  const noHttpsReply = await fetch(`${baseUrl}/api/line/admin/conversations/${conv.id}/reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({ content: '請看圖', asset_ids: [asset.id] })
  });
  assert.equal(noHttpsReply.status, 422, 'Sending images without HTTPS origin must fail with 422');

  // With HTTPS origin -> >5 bubbles rejected (1 text + 5 images = 6 bubbles)
  process.env.PUBLIC_SITE_URL = 'https://r72-test.example.com';
  const overBubbleRes = await fetch(`${baseUrl}/api/line/admin/conversations/${conv.id}/reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      content: '六氣泡超限',
      image_base64s: [TINY_PNG_BASE64, TINY_PNG_BASE64, TINY_PNG_BASE64, TINY_PNG_BASE64, TINY_PNG_BASE64]
    })
  });
  assert.equal(overBubbleRes.status, 422);

  // Valid multi-bubble reply: 1 text + 2 temp images + 1 asset = 4 bubbles, expired reply token falls back to Push
  pushedCalls.length = 0;
  inFlightMediaChecks.length = 0;
  const multiReplyRes = await fetch(`${baseUrl}/api/line/admin/conversations/${conv.id}/reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      content: '這是多圖回覆',
      image_base64s: [TINY_PNG_BASE64, TINY_PNG_BASE64],
      asset_ids: [asset.id]
    })
  });
  assert.equal(multiReplyRes.status, 200);
  const multiReplyBody = await multiReplyRes.json();
  assert.equal(multiReplyBody.fallback_from_reply, true);
  assert.equal(multiReplyBody.delivery_mode, 'push');
  assert.equal(multiReplyBody.log.status, 'sent');
  assert.equal(multiReplyBody.log.delivery_mode, 'push');
  assert.equal(multiReplyBody.log.public_token, null, 'Main log row must not hold attachment public_token');
  assert.equal(pushedCalls.length, 1);
  assert.equal(pushedCalls[0].body.messages.length, 4);

  // Verify ALL 2 temp images returned 200 OK with valid PNG bytes DURING in-flight reply & push dispatch
  const replyMediaChecks = inFlightMediaChecks.filter((c) => c.phase === 'reply');
  const pushMediaChecks = inFlightMediaChecks.filter((c) => c.phase === 'push');
  assert.equal(replyMediaChecks.length, 2, 'Must inspect all 2 temp image URLs during reply dispatch');
  assert.equal(pushMediaChecks.length, 2, 'Must inspect all 2 temp image URLs during push fallback dispatch');
  for (const chk of [...replyMediaChecks, ...pushMediaChecks]) {
    assert.equal(chk.status, 200, `In-flight ${chk.phase} fetch for ${chk.tokenPath} must be 200 OK`);
    assert.equal(chk.isPng, true, `In-flight ${chk.phase} fetch for ${chk.tokenPath} must return valid PNG bytes`);
  }

  const attRowsAfter = await prisma.lineMessageLog.findMany({
    where: { line_user_id: custLineId, event_type: 'admin_reply_attachment' }
  });
  assert.equal(attRowsAfter.length, 2);
  assert.ok(attRowsAfter.every((r) => r.status === 'sent'), 'All pre-persisted attachment rows must be updated to sent');

  const summaryImages = multiReplyBody.log.payload_summary_json?.images || [];
  assert.equal(summaryImages.length, 3);
  const tempImgs = summaryImages.filter((i) => i.kind === 'temp_media');
  assert.equal(tempImgs.length, 2);

  // Track temp files & verify public-media streams them cleanly
  const logRows = await prisma.lineMessageLog.findMany({
    where: { line_user_id: custLineId, media_path: { not: null } }
  });
  for (const r of logRows) createdMediaFiles.push(r.media_path);

  for (const imgInfo of tempImgs) {
    const pmRes = await fetch(`${baseUrl}${imgInfo.preview_url}`);
    assert.equal(pmRes.status, 200);
  }

  // Backdate temp logs & run purgeExpiredLineMedia -> temp returns 410, permanent asset stays 200
  await prisma.lineMessageLog.updateMany({
    where: { line_user_id: custLineId, media_path: { not: null } },
    data: { created_at: new Date(Date.now() - 20 * 86400000) }
  });
  await purgeExpiredLineMedia(14);
  const purgedRes = await fetch(`${baseUrl}${tempImgs[0].preview_url}`);
  assert.equal(purgedRes.status, 410);
  const assetStillAliveRes = await fetch(`${baseUrl}${asset.preview_url}`);
  assert.equal(assetStillAliveRes.status, 200, 'Permanent LineAsset must NOT be deleted by media purge');

  // Card resend endpoint works for confirm & self_checkin
  const resendSelfRes = await fetch(`${baseUrl}/api/line/admin/conversations/${conv.id}/send-booking-card`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({ booking_ref: refSelfCash, card_type: 'self_checkin' })
  });
  assert.equal(resendSelfRes.status, 200);

  // Delete quick reply then delete asset succeeds
  const delQrRes = await fetch(`${baseUrl}/api/line/admin/quick-replies/${qrId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${settingsToken}` }
  });
  assert.equal(delQrRes.status, 200);
  const delAssetRes = await fetch(`${baseUrl}/api/line/admin/assets/${asset.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${settingsToken}` }
  });
  assert.equal(delAssetRes.status, 200);

  // Silence unused import lint
  assert.equal(typeof sendLinePushMessage, 'function');
});
