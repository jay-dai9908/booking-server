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
import lineRoutes from '../../src/routes/line.js';
import { applyBodyParsers } from '../../src/middlewares/bodyParsers.js';
import { LINE_ASSETS_ROOT } from '../../src/services/line/assetService.js';
import {
  buildBrandFlexMessage,
  sendBookingConfirmationNotification
} from '../../src/utils/lineMessaging.js';
import { runBooking24hReminderScan } from '../../src/services/line/reminderService.js';
import { sendKioskAlertMessage } from '../../src/services/kiosk/alertService.js';

function startLocalServer() {
  const app = express();
  applyBodyParsers(app);
  app.use(cookieParser());
  app.use('/api/auth', authRoutes);
  app.use('/api/daily-settings', dailySettingsRoutes);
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

function signWebhookBody(rawBody, secret) {
  return crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('base64');
}

const TINY_PNG_BASE64 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

test('Round 74: LINE master switches, card theme validation/merge, multi-bubble templates & quick replies, and inbox location', async (t) => {
  const runId = `${Date.now().toString().slice(-6)}_${Math.random().toString(36).slice(2, 5)}`;
  const fakeToken = `R74_TOKEN_${runId}_k8m2`;
  const fakeSecret = `R74_SECRET_${runId}_s9n3`;
  const custLineId = `U_r74_cust_${runId}`;
  const staffLineId = `U_r74_staff_${runId}`;
  const bookingRef = `R74BK${runId}`.replace(/[^A-Z0-9]/gi, '').slice(0, 14);

  const origPost = axios.post;
  const origPublicSiteUrl = process.env.PUBLIC_SITE_URL;
  const origFrontendUrl = process.env.FRONTEND_URL;
  const origGlobal = await prisma.globalSetting.findUnique({ where: { id: 1 } });
  const origKiosk = await prisma.kioskSetting.findUnique({ where: { id: 1 } });
  const origTplConfirm = await prisma.lineMessageTemplate.findUnique({ where: { template_key: 'booking_confirmed' } });

  const pushedCalls = [];
  const repliedCalls = [];
  const createdRuleIds = [];
  const createdQrIds = [];
  const createdAssetIds = [];
  const createdAssetFiles = [];
  const createdUserIds = [];
  const createdAdminIds = [];
  let server = null;

  t.after(async () => {
    axios.post = origPost;
    if (origPublicSiteUrl === undefined) delete process.env.PUBLIC_SITE_URL;
    else process.env.PUBLIC_SITE_URL = origPublicSiteUrl;
    if (origFrontendUrl === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = origFrontendUrl;
    if (server) await server.close();

    for (const rel of createdAssetFiles) {
      await fs.unlink(path.resolve(LINE_ASSETS_ROOT, rel)).catch(() => {});
    }

    await prisma.lineMessageLog.deleteMany({
      where: {
        OR: [
          { line_user_id: { in: [custLineId, staffLineId] } },
          { booking_ref: bookingRef }
        ]
      }
    }).catch(() => {});
    await prisma.lineConversation.deleteMany({
      where: { line_user_id: { in: [custLineId, staffLineId] } }
    }).catch(() => {});
    if (createdRuleIds.length > 0) {
      await prisma.lineAutoReplyRule.deleteMany({ where: { id: { in: createdRuleIds } } }).catch(() => {});
    }
    if (createdQrIds.length > 0) {
      await prisma.lineQuickReply.deleteMany({ where: { id: { in: createdQrIds } } }).catch(() => {});
    }
    if (origTplConfirm) {
      await prisma.lineMessageTemplate.upsert({
        where: { template_key: 'booking_confirmed' },
        update: {
          is_enabled: origTplConfirm.is_enabled,
          title: origTplConfirm.title,
          subtitle: origTplConfirm.subtitle,
          body_text: origTplConfirm.body_text,
          tag_text: origTplConfirm.tag_text,
          button_label: origTplConfirm.button_label,
          hero_asset_id: origTplConfirm.hero_asset_id,
          style_json: origTplConfirm.style_json,
          extra_bubbles_json: origTplConfirm.extra_bubbles_json,
          quick_replies_json: origTplConfirm.quick_replies_json
        },
        create: origTplConfirm
      }).catch(() => {});
    } else {
      await prisma.lineMessageTemplate.deleteMany({ where: { template_key: 'booking_confirmed' } }).catch(() => {});
    }
    if (createdAssetIds.length > 0) {
      await prisma.lineAsset.deleteMany({ where: { id: { in: createdAssetIds } } }).catch(() => {});
    }
    if (origKiosk) {
      await prisma.kioskSetting.update({
        where: { id: 1 },
        data: { alert_user_ids: origKiosk.alert_user_ids }
      }).catch(() => {});
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
    }
    if (createdAdminIds.length > 0) {
      await prisma.adminUser.deleteMany({ where: { id: { in: createdAdminIds } } }).catch(() => {});
    }
    if (origGlobal) {
      await prisma.globalSetting.update({
        where: { id: 1 },
        data: {
          line_messaging_token: origGlobal.line_messaging_token,
          line_channel_secret: origGlobal.line_channel_secret,
          line_automation_master_enabled: origGlobal.line_automation_master_enabled,
          line_auto_push_enabled: origGlobal.line_auto_push_enabled,
          line_auto_reply_enabled: origGlobal.line_auto_reply_enabled,
          line_postback_enabled: origGlobal.line_postback_enabled,
          line_card_theme_json: origGlobal.line_card_theme_json,
          line_auto_notify_booking: origGlobal.line_auto_notify_booking,
          store_address: origGlobal.store_address,
          store_latitude: origGlobal.store_latitude,
          store_longitude: origGlobal.store_longitude
        }
      }).catch(() => {});
    }
  });

  process.env.PUBLIC_SITE_URL = 'https://r74-test.example.com';
  process.env.FRONTEND_URL = 'http://r74-front.example.com';

  axios.post = async (url, payload, config) => {
    if (typeof url === 'string' && url.startsWith('https://api.line.me/v2/bot/message/reply')) {
      repliedCalls.push({ url, payload });
      return { status: 200, data: { sentMessages: [] } };
    }
    if (typeof url === 'string' && url.startsWith('https://api.line.me/v2/bot/message/push')) {
      pushedCalls.push({ url, payload });
      return { status: 200, data: { sentMessages: [] } };
    }
    return origPost(url, payload, config);
  };

  server = await startLocalServer();
  const baseUrl = server.baseUrl;

  const settingsAdmin = await prisma.adminUser.create({
    data: {
      name: `R74設定員_${runId}`,
      password: `R74Set_${runId}`,
      role: 'staff',
      permissions: ['settings']
    }
  });
  createdAdminIds.push(settingsAdmin.id);
  const settingsToken = jwt.sign(
    { id: settingsAdmin.id, role: 'admin', token_version: settingsAdmin.token_version },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  const custUser = await prisma.user.create({
    data: {
      line_user_id: custLineId,
      name: `R74顧客_${runId}`,
      phone: `0974${runId.slice(0, 6)}` // check-secrets: fake-data
    }
  });
  createdUserIds.push(custUser.id);

  const staffTestUser = await prisma.user.create({
    data: {
      line_user_id: staffLineId,
      name: `R74員工_${runId}`,
      phone: `0975${runId.slice(0, 6)}`, // check-secrets: fake-data
      is_staff_account: true
    }
  });
  createdUserIds.push(staffTestUser.id);

  await prisma.globalSetting.upsert({
    where: { id: 1 },
    update: {
      line_messaging_token: fakeToken,
      line_channel_secret: fakeSecret,
      line_automation_master_enabled: true,
      line_auto_push_enabled: true,
      line_auto_reply_enabled: true,
      line_postback_enabled: true,
      line_card_theme_json: null,
      line_auto_notify_booking: true,
      store_address: '台北市測試區拼豆路 74 號 5 樓',
      store_latitude: 25.0478,
      store_longitude: 121.517
    },
    create: {
      id: 1,
      line_messaging_token: fakeToken,
      line_channel_secret: fakeSecret,
      store_address: '台北市測試區拼豆路 74 號 5 樓',
      store_latitude: 25.0478,
      store_longitude: 121.517
    }
  });

  await prisma.kioskSetting.upsert({
    where: { id: 1 },
    update: { alert_user_ids: [staffTestUser.id] },
    create: { id: 1, alert_user_ids: [staffTestUser.id] }
  });

  // 1. Overview defaults to all 4 master switches = true & card theme presets
  const ovRes = await fetch(`${baseUrl}/api/line/admin/overview`, {
    headers: { Authorization: `Bearer ${settingsToken}` }
  });
  assert.equal(ovRes.status, 200);
  const ovData = await ovRes.json();
  assert.equal(ovData.line_automation_master_enabled, true);
  assert.equal(ovData.line_auto_push_enabled, true);
  assert.equal(ovData.line_auto_reply_enabled, true);
  assert.equal(ovData.line_postback_enabled, true);
  assert.equal(ovData.card_theme_presets.length, 4);
  assert.equal(ovData.line_card_theme.header_bg, '#8B5B43');

  // 2. Card theme validation (invalid hex => 422; valid hex => 200 + buildBrandFlexMessage merge)
  const badHexRes = await fetch(`${baseUrl}/api/daily-settings/global`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      line_card_theme_json: { header_bg: '#FFF' }
    })
  });
  assert.equal(badHexRes.status, 422);

  const badColorNameRes = await fetch(`${baseUrl}/api/daily-settings/global`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      line_card_theme_json: { body_bg: 'red' }
    })
  });
  assert.equal(badColorNameRes.status, 422);

  const validThemeRes = await fetch(`${baseUrl}/api/daily-settings/global`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      line_card_theme_json: {
        header_bg: '#3B5E4C',
        body_bg: '#F4F8F5',
        bubble_size: 'giga',
        button_height: 'md'
      }
    })
  });
  assert.equal(validThemeRes.status, 200);

  const mergedFlex = buildBrandFlexMessage({
    title: '主題合併檢查',
    buttonLabel: '確認',
    buttonUrl: 'http://r74-front.example.com/booking',
    theme: { header_bg: '#3B5E4C', body_bg: '#F4F8F5', bubble_size: 'giga' },
    styleOverride: { header_bg: '#A63A2B' }
  });
  assert.equal(mergedFlex.contents.size, 'giga');
  assert.equal(mergedFlex.contents.header.backgroundColor, '#A63A2B');
  assert.equal(mergedFlex.contents.body.backgroundColor, '#F4F8F5');

  // 3. Upload asset + configure template with hero_asset_id, style_json, extra_bubbles_json, quick_replies_json
  const assetRes = await fetch(`${baseUrl}/api/line/admin/assets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      title: `R74範本圖_${runId}`,
      category: 'guide',
      image_base64: TINY_PNG_BASE64
    })
  });
  assert.equal(assetRes.status, 201);
  const asset = (await assetRes.json()).asset;
  createdAssetIds.push(asset.id);
  createdAssetFiles.push(asset.file_path);

  const tplUpdateRes = await fetch(`${baseUrl}/api/line/admin/templates/booking_confirmed`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      is_enabled: true,
      hero_asset_id: asset.id,
      style_json: { header_bg: '#2F5241' },
      extra_bubbles_json: [
        { type: 'text', text: '附加說明：單號 {{booking_ref}}，預約人數 {{pax}} 位' },
        { type: 'image', asset_id: asset.id },
        { type: 'location', title: '門市交通', address: '' }
      ],
      quick_replies_json: [
        { type: 'postback', label: '查詢我的預約', data: 'sg:my_bookings' }
      ]
    })
  });
  assert.equal(tplUpdateRes.status, 200);

  // Asset referenced by LineMessageTemplate cannot be deleted (409)
  const delRefTplRes = await fetch(`${baseUrl}/api/line/admin/assets/${asset.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${settingsToken}` }
  });
  assert.equal(delRefTplRes.status, 409);
  const delRefBody = await delRefTplRes.json();
  assert.ok(Array.isArray(delRefBody.referencing_templates) && delRefBody.referencing_templates.length === 1);

  // Send booking confirmation => sends 4 bubbles in ONE Push API call + Quick Reply on last bubble
  const pushBeforeTpl = pushedCalls.length;
  await sendBookingConfirmationNotification(
    {
      booking_ref: bookingRef,
      session_date: '2026-12-25',
      time_range: '14:00-17:00',
      pax: 2,
      total_amount: 600
    },
    custUser
  );
  assert.equal(pushedCalls.length - pushBeforeTpl, 1, 'Multi-bubble template must dispatch in 1 Push API call');
  const sentMsgs = pushedCalls[pushedCalls.length - 1].payload.messages;
  assert.equal(sentMsgs.length, 4);
  assert.equal(sentMsgs[0].type, 'flex');
  assert.equal(sentMsgs[0].contents.header.backgroundColor, '#2F5241');
  assert.ok(sentMsgs[0].contents.hero.url.startsWith('https://r74-test.example.com/api/line/assets/'));
  assert.equal(sentMsgs[1].type, 'text');
  assert.ok(sentMsgs[1].text.includes('2 位'));
  assert.equal(sentMsgs[2].type, 'image');
  assert.equal(sentMsgs[3].type, 'location');
  assert.equal(sentMsgs[3].quickReply.items[0].action.data, 'sg:my_bookings');

  // Without HTTPS origin, images are safely skipped while main card + non-image extras still send
  delete process.env.PUBLIC_SITE_URL;
  const pushBeforeNoHttps = pushedCalls.length;
  await sendBookingConfirmationNotification(
    {
      booking_ref: bookingRef,
      session_date: '2026-12-26',
      time_range: '14:00-17:00',
      pax: 2,
      total_amount: 600
    },
    custUser
  );
  assert.equal(pushedCalls.length - pushBeforeNoHttps, 1);
  const noHttpsMsgs = pushedCalls[pushedCalls.length - 1].payload.messages;
  assert.equal(noHttpsMsgs.length, 3, 'Image bubble skipped safely when no HTTPS origin');
  assert.equal(noHttpsMsgs[0].contents.hero, undefined);
  process.env.PUBLIC_SITE_URL = 'https://r74-test.example.com';

  // 4. Seed keyword rule + test master switch & layered switches
  const kwRuleRes = await fetch(`${baseUrl}/api/line/admin/auto-replies`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      name: `R74測試關鍵字_${runId}`,
      trigger_type: 'keyword',
      keywords: [`r74kw_${runId}`],
      match_mode: 'exact',
      bubbles_json: [{ type: 'text', text: 'R74 自動回覆正常' }]
    })
  });
  assert.equal(kwRuleRes.status, 201);
  createdRuleIds.push((await kwRuleRes.json()).rule.id);

  // Turn OFF master switch
  const masterOffRes = await fetch(`${baseUrl}/api/daily-settings/global`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({ line_automation_master_enabled: false })
  });
  assert.equal(masterOffRes.status, 200);

  // Auto push blocked & logged as skipped_disabled
  const autoPushWhenOff = await sendBookingConfirmationNotification(
    { booking_ref: bookingRef, session_date: '2026-12-27', time_range: '14:00-17:00', pax: 1 },
    custUser
  );
  assert.equal(autoPushWhenOff.skipped, true);
  assert.equal(autoPushWhenOff.reason, 'automation_disabled');

  const disabledLog = await prisma.lineMessageLog.findFirst({
    where: { line_user_id: custLineId, status: 'skipped_disabled' }
  });
  assert.ok(disabledLog, 'skipped_disabled log must be persisted');

  // 24h reminder scan skipped cleanly
  const reminderWhenOff = await runBooking24hReminderScan(new Date(), prisma);
  assert.equal(reminderWhenOff.disabled, true);

  // Webhook keyword & postback skipped when master switch OFF, keeping unread & last_reply_token
  const replyBeforeWh = repliedCalls.length;
  const whMasterOffPayload = JSON.stringify({
    events: [
      {
        type: 'message',
        timestamp: Date.now(),
        replyToken: `rt_off_kw_${runId}`,
        source: { userId: custLineId },
        message: { id: `m_off_kw_${runId}`, type: 'text', text: `r74kw_${runId}` }
      },
      {
        type: 'postback',
        timestamp: Date.now() + 5,
        replyToken: `rt_off_pb_${runId}`,
        source: { userId: custLineId },
        postback: { data: 'sg:today_info' }
      }
    ]
  });
  const whMasterOffRes = await fetch(`${baseUrl}/api/line/webhook`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-line-signature': signWebhookBody(whMasterOffPayload, fakeSecret)
    },
    body: whMasterOffPayload
  });
  assert.equal(whMasterOffRes.status, 200);
  assert.equal(repliedCalls.length, replyBeforeWh, 'Webhook must not auto-reply when master switch is OFF');

  const convWhileOff = await prisma.lineConversation.findUnique({ where: { line_user_id: custLineId } });
  assert.equal(convWhileOff.unread_count, 1);
  assert.equal(convWhileOff.last_reply_token, `rt_off_pb_${runId}`);

  // Manual inbox reply, template_test, and kiosk_alert STILL work when master switch is OFF!
  const pushBeforeManual = pushedCalls.length;
  const replyBeforeManual = repliedCalls.length;

  // Test template_test (staff recipient)
  const tplTestRes = await fetch(`${baseUrl}/api/line/admin/templates/booking_confirmed/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({ user_id: staffTestUser.id })
  });
  assert.equal(tplTestRes.status, 200);
  assert.equal(pushedCalls.length, pushBeforeManual + 1, 'template_test must ignore master switch');

  // Test kiosk_alert
  const alertRes = await sendKioskAlertMessage(prisma, `R74報到機離線測試_${runId}`);
  assert.equal(alertRes.sent, 1);
  assert.equal(pushedCalls.length, pushBeforeManual + 2, 'kiosk_alert must ignore master switch');

  // Manual reply via inbox (include_location: true) using preserved replyToken (or fallback push)
  const inboxManualRes = await fetch(`${baseUrl}/api/line/admin/conversations/${convWhileOff.id}/reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      content: '店員手動回覆，附上門市地圖',
      include_location: true
    })
  });
  assert.equal(inboxManualRes.status, 200);
  const inboxManualData = await inboxManualRes.json();
  assert.equal(inboxManualData.delivery_mode, 'reply');
  assert.equal(repliedCalls.length, replyBeforeManual + 1);
  const manualSentMsgs = repliedCalls[repliedCalls.length - 1].payload.messages;
  assert.equal(manualSentMsgs.length, 2);
  assert.equal(manualSentMsgs[0].type, 'text');
  assert.equal(manualSentMsgs[1].type, 'location');

  // Over 5 bubbles in inbox reply (text + 4 assets + include_location = 6) => 422
  const over5InboxRes = await fetch(`${baseUrl}/api/line/admin/conversations/${convWhileOff.id}/reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      content: '一',
      asset_ids: [asset.id, asset.id, asset.id, asset.id],
      include_location: true
    })
  });
  assert.equal(over5InboxRes.status, 422);

  // Restore master switch ON, verify logs filter status=skipped_disabled
  await fetch(`${baseUrl}/api/daily-settings/global`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({ line_automation_master_enabled: true })
  });

  const skippedLogsRes = await fetch(`${baseUrl}/api/line/admin/logs?status=skipped_disabled`, {
    headers: { Authorization: `Bearer ${settingsToken}` }
  });
  assert.equal(skippedLogsRes.status, 200);
  const skippedLogsData = await skippedLogsRes.json();
  assert.ok(skippedLogsData.logs.some((l) => l.line_user_id === custLineId && l.status === 'skipped_disabled'));

  // 5. Multi-bubble Quick Reply (reply_mode: 'bubbles') + 6 bubbles 422
  const qrOver5Res = await fetch(`${baseUrl}/api/line/admin/quick-replies`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      title: '超過五氣泡',
      reply_mode: 'bubbles',
      messages_json: {
        bubbles: [1, 2, 3, 4, 5, 6].map((n) => ({ type: 'text', text: `第${n}` }))
      }
    })
  });
  assert.equal(qrOver5Res.status, 422);

  const qrBubblesRes = await fetch(`${baseUrl}/api/line/admin/quick-replies`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      title: `R74多氣泡快捷_${runId}`,
      shortcut: `/r74_${runId}`,
      category: 'guide',
      reply_mode: 'bubbles',
      messages_json: {
        bubbles: [
          { type: 'text', text: '歡迎參考以下資訊' },
          { type: 'flex', title: '單卡覆寫', body_text: '測試內文', style: { header_bg: '#A68A6D' } },
          { type: 'location', title: '拾光製所', address: '' }
        ],
        quick_replies: [
          { type: 'postback', label: '今日價目', data: 'sg:today_info' }
        ]
      }
    })
  });
  assert.equal(qrBubblesRes.status, 201);
  const qrBubbles = (await qrBubblesRes.json()).quick_reply;
  createdQrIds.push(qrBubbles.id);

  // Send bubbles quick reply from inbox (no active replyToken -> falls to Push)
  const pushBeforeQr = pushedCalls.length;
  const sendQrRes = await fetch(`${baseUrl}/api/line/admin/conversations/${convWhileOff.id}/reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({ quick_reply_id: qrBubbles.id })
  });
  assert.equal(sendQrRes.status, 200);
  assert.equal(pushedCalls.length, pushBeforeQr + 1);
  const qrSentMsgs = pushedCalls[pushedCalls.length - 1].payload.messages;
  assert.equal(qrSentMsgs.length, 3);
  assert.equal(qrSentMsgs[1].contents.header.backgroundColor, '#A68A6D');
  assert.equal(qrSentMsgs[2].type, 'location');
  assert.equal(qrSentMsgs[2].quickReply.items[0].action.data, 'sg:today_info');
});
