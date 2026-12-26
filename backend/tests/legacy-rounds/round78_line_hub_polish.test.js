import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import cookieParser from 'cookie-parser';
import axios from 'axios';
import jwt from 'jsonwebtoken';
import prisma from '../../src/prismaClient.js';
import lineRoutes from '../../src/routes/line.js';
import { applyBodyParsers } from '../../src/middlewares/bodyParsers.js';
import {
  extractPayloadSnapshotFromMessages,
  sendBookingConfirmationNotification,
  sendBookingReminderNotification,
  sendSelfServiceFirstCheckinNotification
} from '../../src/utils/lineMessaging.js';
import { toTaipeiDateString, dateOnly } from '../../../shared/time.js';

function startLocalServer() {
  const app = express();
  applyBodyParsers(app);
  app.use(cookieParser());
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

function addDaysYmd(ymd, delta) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

test('Round 78: snapshot extraction, recent booking aggregation/ordering, card resend, conversation open & unread/date filters', async (t) => {
  const runId = `${Date.now().toString().slice(-6)}_${Math.random().toString(36).slice(2, 5)}`;
  const fakeToken = `R78_TOKEN_${runId}_k2m8`;
  const custLineId = `U_r78_cust_${runId}`;
  const unboundOpenLineId = `U_r78_new_${runId}`;
  const manualLineId = `manual_r78_${runId}`;
  const otherConvLineId = `U_r78_other_${runId}`;

  const todayYmd = toTaipeiDateString(new Date());
  const ymdFuture1 = addDaysYmd(todayYmd, 1);
  const ymdFuture2 = addDaysYmd(todayYmd, 2);
  const ymdFuture3 = addDaysYmd(todayYmd, 3);
  const ymdPast = addDaysYmd(todayYmd, -3);

  const bkF1 = `R78F1${runId}`.replace(/[^A-Z0-9]/gi, '').slice(0, 16);
  const bkF2 = `R78F2${runId}`.replace(/[^A-Z0-9]/gi, '').slice(0, 16);
  const bkC1 = `R78C1${runId}`.replace(/[^A-Z0-9]/gi, '').slice(0, 16);
  const bkP1 = `R78P1${runId}`.replace(/[^A-Z0-9]/gi, '').slice(0, 16);
  const orderRef = `R78ORD${runId}`.replace(/[^A-Z0-9]/gi, '').slice(0, 16);

  const origPost = axios.post;
  const origFrontendUrl = process.env.FRONTEND_URL;
  const origPublicSiteUrl = process.env.PUBLIC_SITE_URL;
  const origGlobal = await prisma.globalSetting.findUnique({ where: { id: 1 } });

  const pushedPayloads = [];
  const createdUserIds = [];
  const createdAdminIds = [];
  const createdSessionIds = [];
  const createdConvIds = [];
  let createdOrderId = null;
  let server = null;

  t.after(async () => {
    axios.post = origPost;
    if (origFrontendUrl === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = origFrontendUrl;
    if (origPublicSiteUrl === undefined) delete process.env.PUBLIC_SITE_URL;
    else process.env.PUBLIC_SITE_URL = origPublicSiteUrl;
    if (server) await server.close();

    await prisma.lineMessageLog.deleteMany({
      where: {
        OR: [
          { line_user_id: { in: [custLineId, unboundOpenLineId, otherConvLineId] } },
          { booking_ref: { in: [bkF1, bkF2, bkC1, bkP1] } }
        ]
      }
    }).catch(() => {});
    if (createdConvIds.length > 0) {
      await prisma.lineConversation.deleteMany({ where: { id: { in: createdConvIds } } }).catch(() => {});
    }
    await prisma.lineConversation.deleteMany({
      where: { line_user_id: { in: [custLineId, unboundOpenLineId, otherConvLineId] } }
    }).catch(() => {});
    await prisma.bookingPrepay.deleteMany({
      where: { booking_ref: { in: [bkF1, bkF2, bkC1, bkP1] } }
    }).catch(() => {});
    await prisma.reservation.deleteMany({
      where: { booking_ref: { in: [bkF1, bkF2, bkC1, bkP1] } }
    }).catch(() => {});
    if (createdOrderId) {
      await prisma.productOrder.delete({ where: { id: createdOrderId } }).catch(() => {});
    }
    if (createdSessionIds.length > 0) {
      await prisma.session.deleteMany({ where: { id: { in: createdSessionIds } } }).catch(() => {});
    }
    await prisma.dailySetting.deleteMany({
      where: { date: { in: [dateOnly(ymdFuture2), dateOnly(ymdFuture1)] } }
    }).catch(() => {});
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
          line_automation_master_enabled: origGlobal.line_automation_master_enabled,
          line_auto_push_enabled: origGlobal.line_auto_push_enabled,
          line_auto_notify_booking: origGlobal.line_auto_notify_booking,
          line_auto_reminder_regular: origGlobal.line_auto_reminder_regular,
          line_auto_reminder_self: origGlobal.line_auto_reminder_self,
          line_skip_staff_auto_notify: origGlobal.line_skip_staff_auto_notify
        }
      }).catch(() => {});
    }
  });

  process.env.FRONTEND_URL = 'http://localhost:5173';
  process.env.PUBLIC_SITE_URL = 'https://r78-test.example.com';

  axios.post = async (url, body) => {
    pushedPayloads.push({ url, body });
    return { status: 200, data: { ok: true } };
  };

  await prisma.globalSetting.upsert({
    where: { id: 1 },
    update: {
      line_messaging_token: fakeToken,
      line_automation_master_enabled: true,
      line_auto_push_enabled: true,
      line_auto_notify_booking: true,
      line_auto_reminder_regular: true,
      line_auto_reminder_self: true,
      line_skip_staff_auto_notify: false
    },
    create: {
      id: 1,
      line_messaging_token: fakeToken,
      line_automation_master_enabled: true,
      line_auto_push_enabled: true,
      line_auto_notify_booking: true,
      line_auto_reminder_regular: true,
      line_auto_reminder_self: true,
      line_skip_staff_auto_notify: false
    }
  });

  const admin = await prisma.adminUser.create({
    data: {
      name: `R78Admin_${runId}`,
      password: `R78Pass_${runId}!`,
      role: 'super_admin',
      permissions: ['all'],
      is_active: true
    }
  });
  createdAdminIds.push(admin.id);

  const adminToken = jwt.sign(
    { id: admin.id, role: 'admin', token_version: admin.token_version },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  const custUser = await prisma.user.create({
    data: {
      line_user_id: custLineId,
      name: `R78顧客_${runId}`,
      phone: `0911${runId.slice(0, 6)}`,
      line_display_name: `R78LINE_${runId}`,
      notes: '喜歡靠窗座位',
      is_staff_account: false
    }
  });
  createdUserIds.push(custUser.id);

  const unboundUser = await prisma.user.create({
    data: {
      line_user_id: unboundOpenLineId,
      name: `R78待開聊_${runId}`,
      phone: `0922${runId.slice(0, 6)}`,
      line_display_name: `OpenMe_${runId}`,
      is_staff_account: false
    }
  });
  createdUserIds.push(unboundUser.id);

  const manualUser = await prisma.user.create({
    data: {
      line_user_id: manualLineId,
      name: `R78手動建檔_${runId}`,
      phone: `0933${runId.slice(0, 6)}`,
      is_staff_account: false
    }
  });
  createdUserIds.push(manualUser.id);

  const conv = await prisma.lineConversation.create({
    data: {
      line_user_id: custLineId,
      user_id: custUser.id,
      display_name: custUser.line_display_name,
      is_following: true,
      unread_count: 0
    }
  });
  createdConvIds.push(conv.id);

  const otherConv = await prisma.lineConversation.create({
    data: {
      line_user_id: otherConvLineId,
      display_name: `OtherConv_${runId}`,
      is_following: true,
      unread_count: 2
    }
  });
  createdConvIds.push(otherConv.id);

  // Unit check: extractPayloadSnapshotFromMessages preserves existing fields & parses carousel/multi-bubble
  const snap = extractPayloadSnapshotFromMessages(
    [
      { type: 'text', text: '前置說明文字' },
      {
        type: 'image',
        originalContentUrl: 'https://r78-test.example.com/api/line/assets/tok_abc123',
        previewImageUrl: 'https://r78-test.example.com/api/line/assets/tok_abc123'
      },
      {
        type: 'flex',
        altText: '輪播卡片',
        contents: {
          type: 'carousel',
          contents: [
            {
              type: 'bubble',
              header: {
                type: 'box',
                layout: 'vertical',
                backgroundColor: '#8B5B43',
                contents: [
                  {
                    type: 'box',
                    layout: 'horizontal',
                    contents: [
                      { type: 'text', text: '拾光製所', color: '#FAF7F2' },
                      { type: 'text', text: '測試標', color: '#FAF7F2' }
                    ]
                  },
                  { type: 'text', text: '輪播子卡 1', color: '#FFFFFF' }
                ]
              },
              body: {
                type: 'box',
                layout: 'vertical',
                contents: [{ type: 'text', text: '內文說明 1' }]
              },
              footer: {
                type: 'box',
                layout: 'vertical',
                contents: [
                  {
                    type: 'button',
                    style: 'primary',
                    color: '#085E2B',
                    action: { type: 'uri', label: '立即查看', uri: 'http://localhost:5173/history' }
                  }
                ]
              }
            }
          ]
        }
      },
      { type: 'location', title: '門市位置', address: '測試路 1 號', latitude: 25.04, longitude: 121.51 },
      {
        type: 'sticker',
        packageId: '446',
        stickerId: '1988',
        quickReply: { items: [{ type: 'action', action: { type: 'postback', label: '查預約', data: 'sg:my_bookings' } }] }
      }
    ],
    {
      text: '前置說明文字',
      images: [{ kind: 'asset', preview_url: '/api/line/assets/tok_abc123' }],
      booking_ref: 'BK-KEEP-001',
      include_location: true
    }
  );
  assert.equal(snap.booking_ref, 'BK-KEEP-001');
  assert.equal(snap.include_location, true);
  assert.equal(snap.bubbles.length, 5);
  assert.equal(snap.bubbles[1].preview_url, '/api/line/assets/tok_abc123');
  assert.equal(snap.bubbles[2].type, 'flex_carousel');
  assert.equal(snap.bubbles[2].bubbles[0].title, '輪播子卡 1');
  assert.equal(snap.bubbles[2].bubbles[0].buttons[0].uri, 'http://localhost:5173/history');
  assert.equal(snap.bubbles[3].type, 'location');
  assert.equal(snap.bubbles[4].type, 'sticker');
  assert.equal(snap.quick_replies[0].data, 'sg:my_bookings');

  // Verify real outbound notification writers populate payload_summary_json.bubbles
  await sendBookingConfirmationNotification(
    {
      booking_ref: bkF1,
      session_date: dateOnly(ymdFuture1),
      time_range: '11:00-12:00',
      pax: 2,
      total_amount: 400
    },
    custUser,
    { isAuto: false, force: true }
  );
  await sendBookingReminderNotification(
    {
      booking_ref: bkF2,
      is_self_service: true,
      session_date: dateOnly(ymdFuture2),
      time_range: '14:00-16:00',
      pax: 3,
      open_at: '13:30',
      iron_text: '預計 17:15 到店協助熨燙',
      store_address: '台北市測試路 78 號'
    },
    custUser,
    { isAuto: false, force: true }
  );
  await sendSelfServiceFirstCheckinNotification(
    {
      booking_ref: bkF2,
      session_date: dateOnly(ymdFuture2),
      seats: ['A1-1'],
      zone: '靠窗區',
      until: '16:00',
      iron_text: '預計 17:15 到店協助熨燙'
    },
    custUser,
    { isAuto: false, force: true }
  );

  const writtenLogs = await prisma.lineMessageLog.findMany({
    where: { booking_ref: { in: [bkF1, bkF2] } },
    orderBy: { id: 'asc' }
  });
  assert.equal(writtenLogs.length, 3);
  assert.equal(writtenLogs[0].payload_summary_json?.bubbles?.[0]?.type, 'flex');
  assert.ok(writtenLogs[0].payload_summary_json?.bubbles?.[0]?.info_rows?.length >= 4);
  assert.equal(writtenLogs[1].payload_summary_json?.bubbles?.[0]?.buttons?.length, 2);
  assert.equal(writtenLogs[2].payload_summary_json?.bubbles?.[0]?.buttons?.length, 4);

  // Seed sessions, multi-hour & multi-status reservations, prepay & product order
  const sF1 = await prisma.session.create({
    data: { session_date: dateOnly(ymdFuture1), start_time: '11:00', end_time: '12:00', max_capacity: 10 }
  });
  const sF2a = await prisma.session.create({
    data: { session_date: dateOnly(ymdFuture2), start_time: '14:00', end_time: '15:00', max_capacity: 10 }
  });
  const sF2b = await prisma.session.create({
    data: { session_date: dateOnly(ymdFuture2), start_time: '15:00', end_time: '16:00', max_capacity: 10 }
  });
  const sF3 = await prisma.session.create({
    data: { session_date: dateOnly(ymdFuture3), start_time: '10:00', end_time: '11:00', max_capacity: 10 }
  });
  const sPast = await prisma.session.create({
    data: { session_date: dateOnly(ymdPast), start_time: '13:00', end_time: '14:00', max_capacity: 10 }
  });
  createdSessionIds.push(sF1.id, sF2a.id, sF2b.id, sF3.id, sPast.id);

  await prisma.dailySetting.upsert({
    where: { date: dateOnly(ymdFuture2) },
    update: { is_self_service: true, iron_mode: 'today', iron_time: '17:15' },
    create: { date: dateOnly(ymdFuture2), is_self_service: true, iron_mode: 'today', iron_time: '17:15' }
  });

  await prisma.reservation.createMany({
    data: [
      {
        booking_ref: bkF1,
        session_id: sF1.id,
        user_id: custUser.id,
        pax: 2,
        status: 'confirmed',
        attendance: 'checked_in',
        checked_in_at: new Date(),
        is_paid: true,
        billing_status: 'paid',
        total_amount: 400,
        amount_due: 400,
        is_self_service: false
      },
      {
        booking_ref: bkF2,
        session_id: sF2a.id,
        user_id: custUser.id,
        pax: 3,
        status: 'confirmed',
        is_self_service: true,
        total_amount: 1650,
        amount_due: 1650
      },
      {
        booking_ref: bkF2,
        session_id: sF2b.id,
        user_id: custUser.id,
        pax: 3,
        status: 'confirmed',
        is_self_service: true,
        total_amount: 1650,
        amount_due: 1650
      },
      {
        booking_ref: bkC1,
        session_id: sF3.id,
        user_id: custUser.id,
        pax: 1,
        status: 'cancelled',
        is_self_service: false,
        total_amount: 200
      },
      {
        booking_ref: bkP1,
        session_id: sPast.id,
        user_id: custUser.id,
        pax: 2,
        status: 'confirmed',
        attendance: 'completed',
        is_paid: true,
        billing_status: 'paid',
        total_amount: 500,
        is_self_service: false
      }
    ]
  });

  await prisma.bookingPrepay.create({
    data: {
      booking_ref: bkF2,
      user_id: custUser.id,
      total_amount: 1650,
      amount_due: 1650,
      status: 'pending_payment',
      payment_method_code: 'ctbc_pool',
      deadline_at: new Date(Date.now() + 3600 * 1000)
    }
  });

  const order = await prisma.productOrder.create({
    data: {
      order_ref: orderRef,
      user_id: custUser.id,
      order_status: 'preorder_placed',
      payment_status: 'pending_payment',
      payment_method_code: 'ctbc_pool',
      total_amount: 880,
      deposit_required: 300,
      paid_amount: 0,
      balance_amount: 880
    }
  });
  createdOrderId = order.id;

  server = await startLocalServer();
  const headers = { Cookie: `token=${adminToken}`, Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' };

  // 1. GET /conversations/:id/messages: check ordering, merged sessions, prepay, checked_in, recent_orders
  const msgRes = await fetch(`${server.baseUrl}/api/line/admin/conversations/${conv.id}/messages`, { headers });
  assert.equal(msgRes.status, 200);
  const msgBody = await msgRes.json();
  assert.equal(msgBody.recent_bookings.length, 4);
  assert.equal(msgBody.recent_bookings[0].booking_ref, bkF1);
  assert.equal(msgBody.recent_bookings[0].is_checked_in, true);
  assert.equal(msgBody.recent_bookings[1].booking_ref, bkF2);
  assert.equal(msgBody.recent_bookings[1].start_time, '14:00');
  assert.equal(msgBody.recent_bookings[1].end_time, '16:00');
  assert.equal(msgBody.recent_bookings[1].session_count, 2);
  assert.equal(msgBody.recent_bookings[1].prepay?.status, 'pending_payment');
  assert.equal(msgBody.recent_bookings[1].total_amount, 1650);
  assert.equal(msgBody.recent_orders.length, 1);
  assert.equal(msgBody.recent_orders[0].order_ref, orderRef);

  // 2. Resend reminder_1d (with iron_time 17:15) & prepay & self_checkin, plus 422 guards
  const remRes = await fetch(`${server.baseUrl}/api/line/admin/conversations/${conv.id}/send-booking-card`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ booking_ref: bkF2, card_type: 'reminder_1d' })
  });
  assert.equal(remRes.status, 200);
  const remJson = await remRes.json();
  assert.equal(remJson.log?.payload_summary_json?.card_type, 'reminder_1d');
  assert.equal(remJson.log?.payload_summary_json?.booking_ref, bkF2);
  assert.ok(remJson.log?.payload_summary_json?.bubbles?.[0]?.body_text?.includes('17:15'));

  const prepayRes = await fetch(`${server.baseUrl}/api/line/admin/conversations/${conv.id}/send-booking-card`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ booking_ref: bkF2, card_type: 'prepay' })
  });
  assert.equal(prepayRes.status, 200);
  const prepayJson = await prepayRes.json();
  assert.equal(prepayJson.log?.payload_summary_json?.card_type, 'prepay');
  assert.equal(prepayJson.log?.payload_summary_json?.bubbles?.[0]?.type, 'flex');

  const invalidRemRes = await fetch(`${server.baseUrl}/api/line/admin/conversations/${conv.id}/send-booking-card`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ booking_ref: bkC1, card_type: 'reminder_1d' })
  });
  assert.equal(invalidRemRes.status, 422);

  const invalidPrepayRes = await fetch(`${server.baseUrl}/api/line/admin/conversations/${conv.id}/send-booking-card`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ booking_ref: bkF1, card_type: 'prepay' })
  });
  assert.equal(invalidPrepayRes.status, 422);

  // 3. listLineConversations?q=... matched_users & POST /conversations/open
  const searchRes = await fetch(
    `${server.baseUrl}/api/line/admin/conversations?q=${encodeURIComponent(runId)}`,
    { headers }
  );
  assert.equal(searchRes.status, 200);
  const searchJson = await searchRes.json();
  assert.ok(searchJson.matched_users.some((u) => u.id === unboundUser.id));
  assert.ok(!searchJson.matched_users.some((u) => u.id === manualUser.id));
  assert.ok(!searchJson.matched_users.some((u) => u.id === custUser.id));

  const openRes1 = await fetch(`${server.baseUrl}/api/line/admin/conversations/open`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ user_id: unboundUser.id })
  });
  assert.equal(openRes1.status, 200);
  const openJson1 = await openRes1.json();
  assert.equal(openJson1.conversation.user_id, unboundUser.id);
  createdConvIds.push(openJson1.conversation.id);

  const openRes2 = await fetch(`${server.baseUrl}/api/line/admin/conversations/open`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ user_id: unboundUser.id })
  });
  assert.equal(openRes2.status, 200);
  const openJson2 = await openRes2.json();
  assert.equal(openJson2.conversation.id, openJson1.conversation.id);

  const manualOpenRes = await fetch(`${server.baseUrl}/api/line/admin/conversations/open`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ user_id: manualUser.id })
  });
  assert.equal(manualOpenRes.status, 422);

  // 4. unread / read-all & date range logs filtering
  const unreadRes = await fetch(`${server.baseUrl}/api/line/admin/conversations/${conv.id}/unread`, {
    method: 'POST',
    headers
  });
  assert.equal(unreadRes.status, 200);
  const unreadJson = await unreadRes.json();
  assert.equal(unreadJson.unread_count, 1);

  const readAllRes = await fetch(`${server.baseUrl}/api/line/admin/conversations/read-all`, {
    method: 'POST',
    headers
  });
  assert.equal(readAllRes.status, 200);
  const checkConv = await prisma.lineConversation.findUnique({ where: { id: conv.id } });
  const checkOther = await prisma.lineConversation.findUnique({ where: { id: otherConv.id } });
  assert.equal(checkConv.unread_count, 0);
  assert.equal(checkOther.unread_count, 0);

  const logsTodayRes = await fetch(
    `${server.baseUrl}/api/line/admin/logs?start_date=${todayYmd}&end_date=${todayYmd}&q=${encodeURIComponent(bkF2)}`,
    { headers }
  );
  assert.equal(logsTodayRes.status, 200);
  const logsTodayJson = await logsTodayRes.json();
  assert.ok(logsTodayJson.logs.length >= 2);

  const logsPastRes = await fetch(
    `${server.baseUrl}/api/line/admin/logs?start_date=${ymdPast}&end_date=${ymdPast}&q=${encodeURIComponent(bkF2)}`,
    { headers }
  );
  assert.equal(logsPastRes.status, 200);
  const logsPastJson = await logsPastRes.json();
  assert.equal(logsPastJson.logs.length, 0);
});
