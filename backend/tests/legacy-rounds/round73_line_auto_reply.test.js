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

function taipeiTodayYmd() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

test('Round 73: free Reply auto-reply engine, 5-bubble builder, postbacks, store coords, and permissions', async (t) => {
  const runId = `${Date.now().toString().slice(-6)}_${Math.random().toString(36).slice(2, 5)}`;
  const fakeToken = `R73_TOKEN_${runId}_k8m2`;
  const fakeSecret = `R73_SECRET_${runId}_s9n3`;
  const custLineId = `U_r73_cust_${runId}`;
  const unreadLineId = `U_r73_unrd_${runId}`;
  const bookingRef = `R73BK${runId}`.replace(/[^A-Z0-9]/gi, '').slice(0, 14);
  const passBookingRef = `R73PS${runId}`.replace(/[^A-Z0-9]/gi, '').slice(0, 14);
  const todayStr = taipeiTodayYmd();

  const origPost = axios.post;
  const origPublicSiteUrl = process.env.PUBLIC_SITE_URL;
  const origFrontendUrl = process.env.FRONTEND_URL;
  const origGlobal = await prisma.globalSetting.findUnique({ where: { id: 1 } });

  const pushedCalls = [];
  const repliedCalls = [];
  const createdRuleIds = [];
  const createdAssetIds = [];
  const createdAssetFiles = [];
  const createdUserIds = [];
  const createdAdminIds = [];
  let createdSessionId = null;
  let createdEquipId = null;
  let origDailySetting = null;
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
          { line_user_id: { in: [custLineId, unreadLineId] } },
          { booking_ref: { in: [bookingRef, passBookingRef] } }
        ]
      }
    }).catch(() => {});
    await prisma.lineConversation.deleteMany({
      where: { line_user_id: { in: [custLineId, unreadLineId] } }
    }).catch(() => {});
    if (createdRuleIds.length > 0) {
      await prisma.lineAutoReplyRule.deleteMany({ where: { id: { in: createdRuleIds } } }).catch(() => {});
    }
    await prisma.lineAutoReplyRule.deleteMany({
      where: {
        name: {
          in: [
            '加入好友迎賓主選單',
            '價目與營業時間查詢',
            '半自助日怎麼玩',
            '門市地址與交通',
            '查詢我的預約',
            '聯絡真人店員'
          ]
        }
      }
    }).catch(() => {});
    if (createdAssetIds.length > 0) {
      await prisma.lineAsset.deleteMany({ where: { id: { in: createdAssetIds } } }).catch(() => {});
    }
    await prisma.bookingPrepay.deleteMany({ where: { booking_ref: { in: [bookingRef, passBookingRef] } } }).catch(() => {});
    await prisma.reservation.deleteMany({ where: { booking_ref: { in: [bookingRef, passBookingRef] } } }).catch(() => {});
    if (createdSessionId) await prisma.session.delete({ where: { id: createdSessionId } }).catch(() => {});
    if (createdEquipId) await prisma.equipmentConfig.delete({ where: { id: createdEquipId } }).catch(() => {});
    if (origDailySetting) {
      await prisma.dailySetting.update({
        where: { date: new Date(`${todayStr}T00:00:00.000Z`) },
        data: origDailySetting
      }).catch(() => {});
    } else {
      await prisma.dailySetting.deleteMany({
        where: { date: new Date(`${todayStr}T00:00:00.000Z`) }
      }).catch(() => {});
    }
    if (createdUserIds.length > 0) await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
    if (createdAdminIds.length > 0) await prisma.adminUser.deleteMany({ where: { id: { in: createdAdminIds } } }).catch(() => {});
    if (origGlobal) {
      await prisma.globalSetting.update({
        where: { id: 1 },
        data: {
          line_messaging_token: origGlobal.line_messaging_token,
          line_channel_secret: origGlobal.line_channel_secret,
          store_address: origGlobal.store_address,
          store_latitude: origGlobal.store_latitude,
          store_longitude: origGlobal.store_longitude
        }
      }).catch(() => {});
    }
  });

  process.env.PUBLIC_SITE_URL = 'https://r73-test.example.com';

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
      name: `R73設定員_${runId}`,
      password: `R73Set_${runId}`,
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

  const memberAdmin = await prisma.adminUser.create({
    data: {
      name: `R73會員員_${runId}`,
      password: `R73Mem_${runId}`,
      role: 'staff',
      permissions: ['members']
    }
  });
  createdAdminIds.push(memberAdmin.id);
  const memberToken = jwt.sign(
    { id: memberAdmin.id, role: 'admin', token_version: memberAdmin.token_version },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  await prisma.globalSetting.upsert({
    where: { id: 1 },
    update: {
      line_messaging_token: fakeToken,
      line_channel_secret: fakeSecret,
      store_address: '台北市中正區測試路 100 號 5 樓',
      store_latitude: null,
      store_longitude: null
    },
    create: {
      id: 1,
      line_messaging_token: fakeToken,
      line_channel_secret: fakeSecret,
      store_address: '台北市中正區測試路 100 號 5 樓'
    }
  });

  // 1. Store latitude/longitude validation, permissions, and persistence
  const coordForbidden = await fetch(`${baseUrl}/api/daily-settings/global`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${memberToken}` },
    body: JSON.stringify({ store_latitude: 25.0478, store_longitude: 121.517 })
  });
  assert.equal(coordForbidden.status, 403);

  const coordInvalid = await fetch(`${baseUrl}/api/daily-settings/global`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({ store_latitude: 120.5 })
  });
  assert.equal(coordInvalid.status, 422);

  const coordOk = await fetch(`${baseUrl}/api/daily-settings/global`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({ store_latitude: 25.0478, store_longitude: 121.517 })
  });
  assert.equal(coordOk.status, 200);
  const coordOkJson = await coordOk.json();
  assert.equal(coordOkJson.setting.store_latitude, 25.0478);
  assert.equal(coordOkJson.setting.store_longitude, 121.517);

  // Clear coords to null then restore for location fallback check later
  const coordClear = await fetch(`${baseUrl}/api/daily-settings/global`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({ store_latitude: '', store_longitude: null })
  });
  assert.equal(coordClear.status, 200);
  const coordClearJson = await coordClear.json();
  assert.equal(coordClearJson.setting.store_latitude, null);
  assert.equal(coordClearJson.setting.store_longitude, null);

  // 2. Permissions + 5-bubble cap + empty keyword 422 + seed defaults (idempotent)
  const seedForbidden = await fetch(`${baseUrl}/api/line/admin/auto-replies/seed-defaults`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  assert.equal(seedForbidden.status, 403);

  const tooManyBubblesRes = await fetch(`${baseUrl}/api/line/admin/auto-replies`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      name: '超過五氣泡',
      trigger_type: 'keyword',
      keywords: ['test6'],
      bubbles_json: [1, 2, 3, 4, 5, 6].map((n) => ({ type: 'text', text: `氣泡 ${n}` }))
    })
  });
  assert.equal(tooManyBubblesRes.status, 422);

  const emptyKwRes = await fetch(`${baseUrl}/api/line/admin/auto-replies`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      name: '空關鍵字',
      trigger_type: 'keyword',
      keywords: [],
      bubbles_json: [{ type: 'text', text: '內容' }]
    })
  });
  assert.equal(emptyKwRes.status, 422);

  const seed1 = await fetch(`${baseUrl}/api/line/admin/auto-replies/seed-defaults`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${settingsToken}` }
  });
  assert.equal(seed1.status, 200);
  const seed1Data = await seed1.json();
  assert.equal(seed1Data.created_count, 6);
  for (const r of seed1Data.rules) createdRuleIds.push(r.id);

  const seed2 = await fetch(`${baseUrl}/api/line/admin/auto-replies/seed-defaults`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${settingsToken}` }
  });
  assert.equal(seed2.status, 200);
  const seed2Data = await seed2.json();
  assert.equal(seed2Data.created_count, 0);
  assert.equal(seed2Data.skipped_count, 6);

  // 3. Asset reference check (409 when referenced by LineAutoReplyRule)
  const assetRes = await fetch(`${baseUrl}/api/line/admin/assets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      title: `R73引用圖_${runId}`,
      category: 'guide',
      image_base64: TINY_PNG_BASE64
    })
  });
  assert.equal(assetRes.status, 201);
  const assetData = await assetRes.json();
  createdAssetIds.push(assetData.asset.id);
  createdAssetFiles.push(assetData.asset.file_path);

  const exactRuleRes = await fetch(`${baseUrl}/api/line/admin/auto-replies`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      name: `R73精準測試_${runId}`,
      trigger_type: 'keyword',
      keywords: ['Hello', '價格'],
      match_mode: 'exact',
      priority: 50,
      mark_unread: false,
      bubbles_json: [
        { type: 'text', text: '哈囉 {{name}}，這是精準回覆' },
        { type: 'image', asset_id: assetData.asset.id }
      ],
      quick_replies_json: [{ type: 'postback', label: '今日價目', data: 'sg:today_info' }]
    })
  });
  assert.equal(exactRuleRes.status, 201);
  const exactRule = (await exactRuleRes.json()).rule;
  createdRuleIds.push(exactRule.id);

  const delReferencedAsset = await fetch(`${baseUrl}/api/line/admin/assets/${assetData.asset.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${settingsToken}` }
  });
  assert.equal(delReferencedAsset.status, 409, 'Asset referenced by LineAutoReplyRule must return 409');

  // 4. Custom postback rule (sg:rule:menu)
  const customPbRes = await fetch(`${baseUrl}/api/line/admin/auto-replies`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      name: `R73自訂Postback_${runId}`,
      trigger_type: 'postback',
      postback_key: `menu_${runId}`,
      priority: 15,
      mark_unread: false,
      bubbles_json: [{ type: 'text', text: '自訂菜單內容：智能板與基礎拼豆板' }]
    })
  });
  assert.equal(customPbRes.status, 201);
  const customPbRule = (await customPbRes.json()).rule;
  createdRuleIds.push(customPbRule.id);

  // 5. Simulate endpoint does NOT call LINE API
  const simRes = await fetch(`${baseUrl}/api/line/admin/auto-replies/simulate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({ text: '  hello  ' })
  });
  assert.equal(simRes.status, 200);
  const simData = await simRes.json();
  assert.equal(simData.matched, true);
  assert.equal(simData.rule.id, exactRule.id, 'Exact match should win regardless of whitespace/casing');
  assert.equal(simData.messages.length, 2);
  assert.ok(Array.isArray(simData.messages[1].quickReply?.items), 'Quick reply attaches to last bubble');
  assert.equal(repliedCalls.length, 0, 'Simulate must not call LINE Reply API');
  assert.equal(pushedCalls.length, 0, 'Simulate must not call LINE Push API');

  // 6. Webhook follow welcome + exact keyword (case-insensitive) -> Reply only, clears replyToken, mark_unread=false
  const custUser = await prisma.user.create({
    data: {
      line_user_id: custLineId,
      name: `R73顧客_${runId}`,
      phone: `0973${runId.slice(0, 6)}` // check-secrets: fake-data
    }
  });
  createdUserIds.push(custUser.id);

  const followPayload = JSON.stringify({
    events: [
      {
        type: 'follow',
        timestamp: Date.now(),
        replyToken: `rt_follow_${runId}`,
        source: { userId: custLineId }
      },
      {
        type: 'message',
        timestamp: Date.now() + 10,
        replyToken: `rt_kw_exact_${runId}`,
        source: { userId: custLineId },
        message: { id: `m_exact_${runId}`, type: 'text', text: '  價格  ' }
      }
    ]
  });

  const whFollowRes = await fetch(`${baseUrl}/api/line/webhook`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-line-signature': signWebhookBody(followPayload, fakeSecret)
    },
    body: followPayload
  });
  assert.equal(whFollowRes.status, 200);
  assert.equal(repliedCalls.length, 2, 'Follow + keyword must both trigger free Reply');
  assert.equal(pushedCalls.length, 0, 'Auto-reply must NEVER fall back to paid Push');

  const convAfterAuto = await prisma.lineConversation.findUnique({ where: { line_user_id: custLineId } });
  assert.equal(convAfterAuto.last_reply_token, null, 'replyToken must be cleared after free Reply');
  assert.equal(convAfterAuto.unread_count, 0, 'mark_unread=false must keep unread_count=0');

  const autoLogs = await prisma.lineMessageLog.findMany({
    where: { line_user_id: custLineId, event_type: 'auto_reply' }
  });
  assert.equal(autoLogs.length, 2);
  assert.ok(autoLogs.every((l) => l.delivery_mode === 'reply' && l.status === 'sent'));

  const exactRuleReloaded = await prisma.lineAutoReplyRule.findUnique({ where: { id: exactRule.id } });
  assert.equal(exactRuleReloaded.hit_count, 1);

  // 7. Unmatched keyword keeps last_reply_token and bumps unread_count + unread_only filter works
  const unmatchedPayload = JSON.stringify({
    events: [
      {
        type: 'message',
        timestamp: Date.now(),
        replyToken: `rt_unmatched_${runId}`,
        source: { userId: unreadLineId },
        message: { id: `m_unmatched_${runId}`, type: 'text', text: '請問週三下午可以包場嗎？' }
      }
    ]
  });
  const whUnmatchedRes = await fetch(`${baseUrl}/api/line/webhook`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-line-signature': signWebhookBody(unmatchedPayload, fakeSecret)
    },
    body: unmatchedPayload
  });
  assert.equal(whUnmatchedRes.status, 200);
  assert.equal(repliedCalls.length, 2, 'Unmatched message must not call Reply');
  assert.equal(pushedCalls.length, 0);

  const convUnread = await prisma.lineConversation.findUnique({ where: { line_user_id: unreadLineId } });
  assert.equal(convUnread.unread_count, 1);
  assert.equal(convUnread.last_reply_token, `rt_unmatched_${runId}`);

  const unreadListRes = await fetch(`${baseUrl}/api/line/admin/conversations?unread_only=true`, {
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  assert.equal(unreadListRes.status, 200);
  const unreadListData = await unreadListRes.json();
  assert.ok(unreadListData.conversations.some((c) => c.line_user_id === unreadLineId));
  assert.equal(unreadListData.conversations.some((c) => c.line_user_id === custLineId), false);

  // 8. All 5 built-in Postbacks + custom sg:rule:<key> + sg:location with/without coords
  origDailySetting = await prisma.dailySetting.findUnique({ where: { date: new Date(`${todayStr}T00:00:00.000Z`) } });
  await prisma.dailySetting.upsert({
    where: { date: new Date(`${todayStr}T00:00:00.000Z`) },
    update: { is_self_service: true, allow_unlimited: true, self_allow_equipment: true },
    create: { date: new Date(`${todayStr}T00:00:00.000Z`), is_self_service: true, allow_unlimited: true, self_allow_equipment: true }
  });
  const sess = await prisma.session.create({
    data: { session_date: new Date(`${todayStr}T00:00:00.000Z`), start_time: '14:00', end_time: '17:00', max_capacity: 12 }
  });
  createdSessionId = sess.id;
  const eq = await prisma.equipmentConfig.create({
    data: {
      id: `r73_eq_${runId}`,
      name: 'R73智能板',
      visibility_status: 'ACTIVE',
      hourly_rate: 80,
      self_enabled: true,
      self_hourly_rate: 60,
      self_daily_cap: 200
    }
  });
  createdEquipId = eq.id;

  await prisma.reservation.create({
    data: {
      booking_ref: bookingRef,
      session_id: sess.id,
      user_id: custUser.id,
      pax: 2,
      status: 'confirmed',
      is_self_service: true
    }
  });
  await prisma.bookingPrepay.create({
    data: {
      booking_ref: bookingRef,
      user_id: custUser.id,
      total_amount: 1200,
      amount_due: 1200,
      status: 'verified'
    }
  });

  // 8a. sg:location WITHOUT coordinates falls back cleanly to text bubble
  const pbLocNoCoord = JSON.stringify({
    events: [
      { type: 'postback', timestamp: Date.now(), replyToken: `rt_loc1_${runId}`, source: { userId: custLineId }, postback: { data: 'sg:location' } }
    ]
  });
  await fetch(`${baseUrl}/api/line/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-line-signature': signWebhookBody(pbLocNoCoord, fakeSecret) },
    body: pbLocNoCoord
  });
  const locFallbackCall = repliedCalls[repliedCalls.length - 1];
  assert.equal(locFallbackCall.payload.messages[0].type, 'text', 'Missing coords must fall back to text');

  // Restore store coordinates then test 5 built-ins + custom postback
  await prisma.globalSetting.update({ where: { id: 1 }, data: { store_latitude: 25.0478, store_longitude: 121.517 } });

  const pbEventsPayload = JSON.stringify({
    events: [
      { type: 'postback', timestamp: Date.now(), replyToken: `rt_pb1_${runId}`, source: { userId: custLineId }, postback: { data: 'sg:my_bookings' } },
      { type: 'postback', timestamp: Date.now() + 1, replyToken: `rt_pb2_${runId}`, source: { userId: custLineId }, postback: { data: 'sg:today_info' } },
      { type: 'postback', timestamp: Date.now() + 2, replyToken: `rt_pb3_${runId}`, source: { userId: custLineId }, postback: { data: 'sg:self_guide' } },
      { type: 'postback', timestamp: Date.now() + 3, replyToken: `rt_pb4_${runId}`, source: { userId: custLineId }, postback: { data: 'sg:location' } },
      { type: 'postback', timestamp: Date.now() + 4, replyToken: `rt_pb5_${runId}`, source: { userId: custLineId }, postback: { data: `sg:rule:menu_${runId}` } },
      { type: 'postback', timestamp: Date.now() + 5, replyToken: `rt_pb6_${runId}`, source: { userId: custLineId }, postback: { data: 'sg:handoff' } }
    ]
  });
  const pbRes = await fetch(`${baseUrl}/api/line/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-line-signature': signWebhookBody(pbEventsPayload, fakeSecret) },
    body: pbEventsPayload
  });
  assert.equal(pbRes.status, 200);
  assert.equal(pushedCalls.length, 0, 'All postbacks must cost 0 Push');

  const recentCalls = repliedCalls.slice(-6);
  assert.ok(JSON.stringify(recentCalls[0].payload).includes(`/self-work/${bookingRef}?tab=pass&t=`), 'sg:my_bookings includes self-work pass link');
  assert.ok(JSON.stringify(recentCalls[1].payload).includes('R73智能板'), 'sg:today_info includes active board price');
  assert.ok(JSON.stringify(recentCalls[2].payload).includes('/guide/self-service'), 'sg:self_guide includes guide URL');
  assert.equal(recentCalls[3].payload.messages[0].type, 'location', 'sg:location sends location bubble when coords present');
  assert.ok(JSON.stringify(recentCalls[4].payload).includes('自訂菜單內容'), 'Custom sg:rule:<key> triggers custom rule');
  assert.ok(JSON.stringify(recentCalls[5].payload).includes('通知門市店員'), 'sg:handoff replies handoff confirmation');

  const convAfterHandoff = await prisma.lineConversation.findUnique({ where: { line_user_id: custLineId } });
  assert.equal(convAfterHandoff.unread_count, 1, 'sg:handoff must bump unread_count');
  assert.equal(convAfterHandoff.last_reply_token, null);

  // Verify webhook_postback log recorded
  const pbLog = await prisma.lineMessageLog.findFirst({
    where: { line_user_id: custLineId, event_type: 'webhook_postback' }
  });
  assert.ok(pbLog, 'webhook_postback inbound log must exist');

  // 9. Transitional FRONTEND_URL (http) vs PUBLIC_SITE_URL (https) split + pass-paid self booking in sg:my_bookings
  process.env.FRONTEND_URL = 'http://r73-front.example.com';
  process.env.PUBLIC_SITE_URL = 'https://r73-test.example.com';

  const splitRuleRes = await fetch(`${baseUrl}/api/line/admin/auto-replies`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({
      name: `R73網址分流_${runId}`,
      trigger_type: 'keyword',
      keywords: [`spliturl_${runId}`],
      match_mode: 'exact',
      priority: 10,
      bubbles_json: [
        { type: 'image', asset_id: assetData.asset.id },
        {
          type: 'flex',
          title: '分流測試卡片',
          hero_asset_id: assetData.asset.id,
          buttons: [
            { type: 'uri', label: '立即預約', uri: '{{booking_url}}' },
            { type: 'uri', label: '我的預約', uri: '{{history_url}}' }
          ]
        }
      ]
    })
  });
  assert.equal(splitRuleRes.status, 201);
  const splitRule = (await splitRuleRes.json()).rule;
  createdRuleIds.push(splitRule.id);

  const splitSimRes = await fetch(`${baseUrl}/api/line/admin/auto-replies/simulate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settingsToken}` },
    body: JSON.stringify({ text: `spliturl_${runId}` })
  });
  assert.equal(splitSimRes.status, 200);
  const splitSimData = await splitSimRes.json();
  assert.equal(splitSimData.matched, true);
  assert.equal(splitSimData.messages.length, 2);
  assert.ok(splitSimData.messages[0].originalContentUrl.startsWith('https://r73-test.example.com/api/line/assets/'));
  assert.ok(splitSimData.messages[0].previewImageUrl.startsWith('https://r73-test.example.com/api/line/assets/'));
  assert.ok(splitSimData.messages[1].contents.hero.url.startsWith('https://r73-test.example.com/api/line/assets/'));
  const footerContents = splitSimData.messages[1].contents.footer.contents;
  assert.equal(footerContents[0].action.uri, 'http://r73-front.example.com/booking');
  assert.equal(footerContents[1].action.uri, 'http://r73-front.example.com/history?tab=bookings');

  await prisma.reservation.create({
    data: {
      booking_ref: passBookingRef,
      session_id: sess.id,
      user_id: custUser.id,
      pax: 1,
      status: 'confirmed',
      is_self_service: true,
      is_paid: true,
      billing_status: 'paid'
    }
  });

  const pbPassPayload = JSON.stringify({
    events: [
      {
        type: 'postback',
        timestamp: Date.now() + 20,
        replyToken: `rt_pb_pass_${runId}`,
        source: { userId: custLineId },
        postback: { data: 'sg:my_bookings' }
      }
    ]
  });
  const pbPassRes = await fetch(`${baseUrl}/api/line/webhook`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-line-signature': signWebhookBody(pbPassPayload, fakeSecret)
    },
    body: pbPassPayload
  });
  assert.equal(pbPassRes.status, 200);
  assert.equal(pushedCalls.length, 0, 'Pass-paid my_bookings postback must cost 0 Push');
  const passReplyStr = JSON.stringify(repliedCalls[repliedCalls.length - 1].payload);
  assert.ok(passReplyStr.includes('已成立（可掃碼進場）'), 'Pass-paid self booking must display 已成立（可掃碼進場）');
  assert.ok(passReplyStr.includes('打開進場條碼'), 'Pass-paid self booking must include 打開進場條碼 button');
  assert.ok(
    passReplyStr.includes(`http://r73-front.example.com/self-work/${passBookingRef}?tab=pass&t=`),
    'Pass-paid self booking entry pass URI must prefer FRONTEND_URL'
  );
});
