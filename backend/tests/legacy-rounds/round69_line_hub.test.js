import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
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
import { sanitizeGlobalSetting } from '../../src/utils/sanitizeGlobalSetting.js';
import { sendLinePushMessage, verifyLineSignature, getChannelSecret } from '../../src/utils/lineMessaging.js';
import { purgeExpiredLineMedia, LINE_MEDIA_ROOT } from '../../src/services/line/mediaRetention.js';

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

function signWebhookBody(rawStr, secret) {
  return crypto.createHmac('sha256', secret).update(rawStr, 'utf8').digest('base64');
}

test('Round 69 LINE Hub: masking, audit, webhook HMAC, dedup, staff skip, 50s reply fallback, and media purge', async (t) => {
  const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const fakeToken = `R69_TOKEN_${runId}_t9x8`;
  const fakeSecret = `R69_SECRET_${runId}_s1z2`;
  const staffLineId = `U_r69_staff_${runId}`;
  const custLineId = `U_r69_cust_${runId}`;
  const createdUserIds = [];
  const createdAdminIds = [];
  const savedMediaFiles = [];

  const origPost = axios.post;
  const origGlobal = await prisma.globalSetting.findUnique({ where: { id: 1 } });
  const prevDownload = globalThis.__TEST_LINE_DOWNLOAD_FN__;
  const prevProfile = globalThis.__TEST_LINE_PROFILE_FN__;

  let server = null;
  const pushedCalls = [];
  const repliedCalls = [];

  t.after(async () => {
    axios.post = origPost;
    globalThis.__TEST_LINE_DOWNLOAD_FN__ = prevDownload;
    globalThis.__TEST_LINE_PROFILE_FN__ = prevProfile;
    if (server) await server.close();

    // Remove test media files
    for (const rel of savedMediaFiles) {
      await fs.unlink(path.resolve(LINE_MEDIA_ROOT, rel)).catch(() => {});
    }
    await prisma.lineMessageLog.deleteMany({
      where: { line_user_id: { in: [staffLineId, custLineId] } }
    }).catch(() => {});
    await prisma.lineConversation.deleteMany({
      where: { line_user_id: { in: [staffLineId, custLineId] } }
    }).catch(() => {});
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
          line_skip_staff_auto_notify: origGlobal.line_skip_staff_auto_notify,
          line_media_retention_days: origGlobal.line_media_retention_days,
          line_last_webhook_at: origGlobal.line_last_webhook_at
        }
      }).catch(() => {});
    }
  });

  // 1. Unit check sanitizeGlobalSetting & verifyLineSignature
  const san = sanitizeGlobalSetting({
    id: 1,
    line_messaging_token: fakeToken,
    line_channel_secret: fakeSecret
  });
  assert.equal('line_messaging_token' in san, false);
  assert.equal('line_channel_secret' in san, false);
  assert.equal(san.has_line_channel_secret, true);
  assert.equal(san.line_channel_secret_masked, '••••••••s1z2');
  const sampleBody = '{"events":[]}';
  const goodSig = signWebhookBody(sampleBody, fakeSecret);
  assert.equal(verifyLineSignature(sampleBody, goodSig, fakeSecret), true);
  assert.equal(verifyLineSignature(sampleBody, 'invalid_sig', fakeSecret), false);

  // Mock axios.post for Reply & Push
  axios.post = async (url, body) => {
    if (url.includes('/message/reply')) {
      repliedCalls.push({ url, body });
      if (body.replyToken === 'FORCE_FAIL_TOKEN') {
        const err = new Error('Reply failed');
        err.response = { status: 400, data: { message: 'Invalid reply token' } };
        throw err;
      }
      return { data: { ok: true } };
    }
    if (url.includes('/message/push')) {
      pushedCalls.push({ url, body });
      return { data: { ok: true } };
    }
    return { data: {} };
  };

  // Mock LINE content downloader & profile fetcher
  const tinyJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
  globalThis.__TEST_LINE_DOWNLOAD_FN__ = async () => ({ buffer: tinyJpeg, mime: 'image/jpeg' });
  globalThis.__TEST_LINE_PROFILE_FN__ = async () => ({ display_name: 'R69測試顧客', picture_url: null });

  const settingsAdmin = await prisma.adminUser.create({
    data: {
      name: `R69設定員_${runId}`,
      password: `r69_set_${runId}`,
      role: 'staff',
      permissions: ['settings'],
      is_active: true
    }
  });
  createdAdminIds.push(settingsAdmin.id);

  const memberAdmin = await prisma.adminUser.create({
    data: {
      name: `R69會員員_${runId}`,
      password: `r69_mem_${runId}`,
      role: 'staff',
      permissions: ['members'],
      is_active: true
    }
  });
  createdAdminIds.push(memberAdmin.id);

  const settingsToken = jwt.sign(
    { id: settingsAdmin.id, role: 'admin', token_version: settingsAdmin.token_version },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  const memberToken = jwt.sign(
    { id: memberAdmin.id, role: 'admin', token_version: memberAdmin.token_version },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  const staffUser = await prisma.user.create({
    data: {
      line_user_id: staffLineId,
      name: 'R69員工顧客',
      phone: '0912345601', // check-secrets: fake-data
      is_staff_account: true
    }
  });
  createdUserIds.push(staffUser.id);

  const custUser = await prisma.user.create({
    data: {
      line_user_id: custLineId,
      name: 'R69一般顧客',
      phone: '0912345602', // check-secrets: fake-data
      is_staff_account: false
    }
  });
  createdUserIds.push(custUser.id);

  server = await startLocalServer();
  const baseUrl = server.baseUrl;

  // 2. PUT global-settings saves secret & retention days; 422 on invalid retention days; zero plaintext leak
  const badDaysRes = await fetch(`${baseUrl}/api/daily-settings/global`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({ line_media_retention_days: 0 })
  });
  assert.equal(badDaysRes.status, 422);

  const putRes = await fetch(`${baseUrl}/api/daily-settings/global`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      line_messaging_token: fakeToken,
      line_channel_secret: fakeSecret,
      line_skip_staff_auto_notify: true,
      line_media_retention_days: 14
    })
  });
  assert.equal(putRes.status, 200);
  const putRaw = await putRes.text();
  assert.equal(putRaw.includes(fakeToken), false, 'Must not leak token');
  assert.equal(putRaw.includes(fakeSecret), false, 'Must not leak channel secret');

  // Verify audit log has no plaintext secret
  const latestAudit = await prisma.accountingEvent.findFirst({
    where: { event_type: 'setting_changed' },
    orderBy: { id: 'desc' }
  });
  const auditStr = JSON.stringify(latestAudit || {});
  assert.equal(auditStr.includes(fakeSecret), false, 'Audit log must not contain plaintext channel secret');
  assert.equal(auditStr.includes(fakeToken), false, 'Audit log must not contain plaintext token');

  // Mask string ignored
  const maskedPutRes = await fetch(`${baseUrl}/api/daily-settings/global`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({ line_channel_secret: '••••••••s1z2' })
  });
  assert.equal(maskedPutRes.status, 200);
  const reloadedSecretRow = await prisma.globalSetting.findUnique({ where: { id: 1 } });
  assert.equal(reloadedSecretRow?.line_channel_secret, fakeSecret, 'Masked string must not overwrite real secret');

  // 3. Webhook signature check: 401 on bad signature
  const badWebhookRes = await fetch(`${baseUrl}/api/line/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-line-signature': 'wrong==' },
    body: JSON.stringify({ events: [] })
  });
  assert.equal(badWebhookRes.status, 401);

  // 4. Webhook valid events: text, duplicate text, image, follow, unfollow
  const msgIdText = `r69_msg_txt_${runId}`;
  const msgIdImg = `r69_msg_img_${runId}`;
  const webhookPayload = JSON.stringify({
    events: [
      {
        type: 'follow',
        timestamp: Date.now(),
        source: { userId: custLineId }
      },
      {
        type: 'message',
        timestamp: Date.now(),
        replyToken: `rt_fresh_${runId}`,
        source: { userId: custLineId },
        message: { id: msgIdText, type: 'text', text: '請問今天有位子嗎？' }
      },
      // Duplicate message id must be ignored
      {
        type: 'message',
        timestamp: Date.now(),
        replyToken: `rt_dup_${runId}`,
        source: { userId: custLineId },
        message: { id: msgIdText, type: 'text', text: '請問今天有位子嗎？' }
      },
      {
        type: 'message',
        timestamp: Date.now(),
        replyToken: `rt_img_${runId}`,
        source: { userId: custLineId },
        message: { id: msgIdImg, type: 'image' }
      }
    ]
  });

  const okWebhookRes = await fetch(`${baseUrl}/api/line/webhook`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-line-signature': signWebhookBody(webhookPayload, fakeSecret)
    },
    body: webhookPayload
  });
  assert.equal(okWebhookRes.status, 200);

  const conv = await prisma.lineConversation.findUnique({ where: { line_user_id: custLineId } });
  assert.ok(conv, 'Conversation should be created');
  assert.equal(conv.user_id, custUser.id);
  assert.equal(conv.unread_count, 2, 'Duplicate text message must not bump unread_count');

  const imgLog = await prisma.lineMessageLog.findUnique({ where: { line_message_id: msgIdImg } });
  assert.ok(imgLog?.media_path, 'Image should be saved to disk');
  savedMediaFiles.push(imgLog.media_path);

  // Stream image with auth & nosniff header
  const mediaRes = await fetch(`${baseUrl}/api/line/admin/media/${imgLog.id}`, {
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  assert.equal(mediaRes.status, 200);
  assert.equal(mediaRes.headers.get('x-content-type-options'), 'nosniff');

  // Nav badge reports unread count
  const badgeRes = await fetch(`${baseUrl}/api/reservations/admin/nav-badges`, {
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  assert.equal(badgeRes.status, 200);
  const badgeData = await badgeRes.json();
  assert.ok(badgeData.line_unread_messages >= 2);

  // 5. Staff account skips auto notify, manual push still sends
  const autoSkipRes = await sendLinePushMessage(
    staffLineId,
    [{ type: 'text', text: '自動通知測試' }],
    { isAuto: true, eventType: 'booking_confirmed', title: '自動憑證' }
  );
  assert.equal(autoSkipRes?.skipped, true);
  assert.equal(autoSkipRes?.reason, 'staff_account');
  assert.equal(pushedCalls.length, 0, 'Skipped auto notify must not call LINE API');

  const skippedLog = await prisma.lineMessageLog.findFirst({
    where: { line_user_id: staffLineId, status: 'skipped_staff' }
  });
  assert.ok(skippedLog, 'skipped_staff log must be persisted');

  await sendLinePushMessage(
    staffLineId,
    [{ type: 'text', text: '手動推播測試' }],
    { isAuto: false, eventType: 'manual_push', title: '手動通知' }
  );
  assert.equal(pushedCalls.length, 1, 'Manual push must still call LINE API for staff account');

  // 6. Reply within 50s uses Reply API; expired replyToken falls back to Push API
  const reply1Res = await fetch(`${baseUrl}/api/line/admin/conversations/${conv.id}/reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${memberToken}` },
    body: JSON.stringify({ content: '有的，歡迎預約！' })
  });
  assert.equal(reply1Res.status, 200);
  const reply1Data = await reply1Res.json();
  assert.equal(reply1Data.delivery_mode, 'reply');
  assert.equal(repliedCalls.length, 1);

  // Simulate expired replyToken (60s old) -> must use push
  await prisma.lineConversation.update({
    where: { id: conv.id },
    data: {
      last_reply_token: `rt_old_${runId}`,
      last_reply_token_at: new Date(Date.now() - 60 * 1000)
    }
  });
  const reply2Res = await fetch(`${baseUrl}/api/line/admin/conversations/${conv.id}/reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${memberToken}` },
    body: JSON.stringify({ content: '超過 50 秒自動走 Push' })
  });
  assert.equal(reply2Res.status, 200);
  const reply2Data = await reply2Res.json();
  assert.equal(reply2Data.delivery_mode, 'push');

  // 7. Purge permission check (members -> 403) and purge deletes file while retaining log
  const forbiddenPurge = await fetch(`${baseUrl}/api/line/admin/media/purge`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  assert.equal(forbiddenPurge.status, 403);

  const futureNow = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000);
  const purgeRes = await purgeExpiredLineMedia({ now: futureNow, retentionDays: 14, client: prisma });
  assert.ok(purgeRes.purged_count >= 1);

  const purgedLog = await prisma.lineMessageLog.findUnique({ where: { id: imgLog.id } });
  assert.ok(purgedLog, 'Text log row must remain after media purge');
  assert.ok(purgedLog.media_purged_at, 'media_purged_at must be stamped');

  // 8. Messaging API Channel Secret env fallback must NOT read LINE Login's LINE_CHANNEL_SECRET
  const origLoginSecret = process.env.LINE_CHANNEL_SECRET;
  const origMsgSecret = process.env.LINE_MESSAGING_CHANNEL_SECRET;
  const origPublicUrl = process.env.PUBLIC_SITE_URL;
  try {
    await prisma.globalSetting.update({ where: { id: 1 }, data: { line_channel_secret: null } });
    process.env.LINE_CHANNEL_SECRET = `login_only_secret_${runId}_9999`;
    delete process.env.LINE_MESSAGING_CHANNEL_SECRET;

    const sanLoginOnly = sanitizeGlobalSetting({ id: 1, line_channel_secret: null });
    assert.equal(sanLoginOnly.has_line_channel_secret, false, 'Must NOT treat LINE_CHANNEL_SECRET as Messaging API secret');
    assert.equal(await getChannelSecret(), '', 'getChannelSecret() must NOT fall back to LINE_CHANNEL_SECRET');

    const msgEnvSecret = `msg_only_secret_${runId}_m4k8`;
    process.env.LINE_MESSAGING_CHANNEL_SECRET = msgEnvSecret;
    const sanMsgEnv = sanitizeGlobalSetting({ id: 1, line_channel_secret: null });
    assert.equal(sanMsgEnv.has_line_channel_secret, true, 'Must recognize LINE_MESSAGING_CHANNEL_SECRET');
    assert.equal(sanMsgEnv.line_channel_secret_masked, '••••••••m4k8');
    assert.equal(await getChannelSecret(), msgEnvSecret);

    // 9. GET /api/line/admin/overview webhook_url HTTPS fallback
    process.env.PUBLIC_SITE_URL = 'https://booking.example.com/subpath/';
    const ovFallbackRes = await fetch(`${baseUrl}/api/line/admin/overview`, {
      headers: { Authorization: `Bearer ${settingsToken}` }
    });
    assert.equal(ovFallbackRes.status, 200);
    const ovFallback = await ovFallbackRes.json();
    assert.equal(ovFallback.webhook_url, 'https://booking.example.com/api/line/webhook');

    const ovHttpsRes = await fetch(`${baseUrl}/api/line/admin/overview`, {
      headers: {
        Authorization: `Bearer ${settingsToken}`,
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'proxy.example.com'
      }
    });
    assert.equal(ovHttpsRes.status, 200);
    const ovHttps = await ovHttpsRes.json();
    assert.equal(ovHttps.webhook_url, 'https://proxy.example.com/api/line/webhook');
  } finally {
    if (origLoginSecret === undefined) delete process.env.LINE_CHANNEL_SECRET;
    else process.env.LINE_CHANNEL_SECRET = origLoginSecret;
    if (origMsgSecret === undefined) delete process.env.LINE_MESSAGING_CHANNEL_SECRET;
    else process.env.LINE_MESSAGING_CHANNEL_SECRET = origMsgSecret;
    if (origPublicUrl === undefined) delete process.env.PUBLIC_SITE_URL;
    else process.env.PUBLIC_SITE_URL = origPublicUrl;
  }
});
