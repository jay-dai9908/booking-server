import test from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import {
  sendProductOrderDepositVerifiedNotification,
  sendProductArrivalNotification,
  sendSelfServiceExpiredNotification,
  sendSelfServiceVerifiedNotification,
  sendSelfServiceMismatchNotification,
  sendSelfServiceRemindNotification,
  sendSelfServiceFirstCheckinNotification
} from '../../src/utils/lineMessaging.js';
import { dispatchClosureLineNotice } from '../../src/services/calendar/closureService.js';

const BANNED_TERMS = ['色豆架', '你在這裡', '熨燙區', '洞洞板', '智能拼豆板', '預約條碼', '領取作品與套裝'];

test('Round 60 Item 4: LINE notifications use unified terms, deep links, and rebooking link', async () => {
  const prevToken = process.env.LINE_MESSAGING_ACCESS_TOKEN;
  const origPost = axios.post;
  const prevPushFn = globalThis.__TEST_LINE_PUSH_FN__;
  const captured = [];
  const closureCaptured = [];

  try {
    process.env.LINE_MESSAGING_ACCESS_TOKEN = `r60_test_${Date.now()}`;
    axios.post = async (url, payload) => {
      captured.push({ url, payload });
      return { data: { sentMessages: [] } };
    };
    globalThis.__TEST_LINE_PUSH_FN__ = async (lineUserId, payload) => {
      closureCaptured.push({ lineUserId, payload });
      return { ok: true };
    };

    const ts = Date.now();
    const user = {
      id: 1,
      name: 'R60測試顧客',
      line_user_id: `U_r60_${ts}`
    };

    // 1. Self-service verified (no seat rows, dynamic QR + phone + 拼豆牆 + 燙豆區)
    await sendSelfServiceVerifiedNotification(
      {
        booking_ref: 'aaaa1111-2222-3333-4444-555566667777',
        session_date: '2026-12-20',
        time_range: '13:00-18:00',
        open_at: '12:30'
      },
      user
    );

    // 2. First check-in with seat and boards
    await sendSelfServiceFirstCheckinNotification(
      {
        booking_ref: 'bbbb1111-2222-3333-4444-555566667777',
        seats: ['A1-1'],
        zone: 'A區',
        until: '21:00',
        boards: [{ name: '中板', quantity: 1 }]
      },
      user
    );

    // 3. First check-in without seat (open seating fallback)
    await sendSelfServiceFirstCheckinNotification(
      {
        booking_ref: 'cccc1111-2222-3333-4444-555566667777',
        seats: [],
        zone: '',
        until: '21:00',
        boards: []
      },
      user
    );

    // 4. Shop deposit verified & arrival (?tab=orders, store hours, no hardcoded 領取作品與套裝)
    const sampleOrder = {
      order_ref: `ORD-R60-${ts}`,
      paid_amount: 500,
      balance_amount: 700,
      store_hours_text: '週二～週日 12:00-21:00',
      items: [{ product_name_snapshot: '測試拼豆材料包', quantity: 2 }]
    };
    await sendProductOrderDepositVerifiedNotification(sampleOrder, user);
    await sendProductArrivalNotification(sampleOrder, user);

    // 5. Mismatch / Expired / Remind include transfer screenshot reply prompt
    const prepayInfo = {
      booking_ref: 'dddd1111-2222-3333-4444-555566667777',
      session_date: '2026-12-20',
      time_range: '13:00-18:00',
      amount_due: 500,
      deadline_at: '2026-12-19T04:00:00.000Z',
      note: '金額少匯 100 元'
    };
    await sendSelfServiceMismatchNotification(prepayInfo, user);
    await sendSelfServiceExpiredNotification(prepayInfo, user);
    await sendSelfServiceRemindNotification(prepayInfo, user);

    assert.equal(captured.length, 8);

    for (const item of captured) {
      const jsonStr = JSON.stringify(item.payload);
      for (const banned of BANNED_TERMS) {
        assert.equal(jsonStr.includes(banned), false, `Payload must NOT contain banned term "${banned}"`);
      }
    }

    const verifiedStr = JSON.stringify(captured[0].payload);
    assert.ok(verifiedStr.includes('進場 QR'));
    assert.ok(verifiedStr.includes('截圖無效'));
    assert.ok(verifiedStr.includes('拼豆牆'));
    assert.ok(verifiedStr.includes('燙豆區'));
    assert.equal(verifiedStr.includes('A1-1'), false, 'Verified push must NOT leak seat numbers');

    const checkinSeatStr = JSON.stringify(captured[1].payload);
    assert.ok(checkinSeatStr.includes('A1-1（A區）'));
    assert.ok(checkinSeatStr.includes('可使用到'));
    assert.ok(checkinSeatStr.includes('智能板'));
    assert.ok(checkinSeatStr.includes('已放置於座位桌上'));
    assert.ok(checkinSeatStr.includes('進出方式'));
    assert.ok(checkinSeatStr.includes('拼豆牆'));
    assert.ok(checkinSeatStr.includes('燙豆區'));

    const checkinFreeStr = JSON.stringify(captured[2].payload);
    assert.ok(checkinFreeStr.includes('請自由選擇空位'));

    const shopDepositStr = JSON.stringify(captured[3].payload);
    assert.ok(shopDepositStr.includes('/history?tab=orders'), 'Shop deposit push must link to ?tab=orders');

    const shopArrivalStr = JSON.stringify(captured[4].payload);
    assert.ok(shopArrivalStr.includes('/history?tab=orders'), 'Shop arrival push must link to ?tab=orders');
    assert.ok(shopArrivalStr.includes('週二～週日 12:00-21:00'));

    for (const idx of [5, 6, 7]) {
      const s = JSON.stringify(captured[idx].payload);
      assert.ok(s.includes('回傳轉帳截圖'), `Push index ${idx} must guide customer to reply with transfer screenshot`);
    }

    // 6. Closure notice includes /booking rebook link + audit log stub
    const mockDb = {
      accountingEvent: {
        create: async () => ({ id: 1 })
      }
    };
    await dispatchClosureLineNotice(mockDb, {
      booking_ref: 'eeee1111-2222-3333-4444-555566667777',
      user,
      dateStr: '2026-12-21',
      timeRange: '14:00 - 16:00',
      pax: 2,
      closedNote: '門市消毒',
      messageTemplate: '',
      staffName: '測試管理員'
    });

    assert.equal(closureCaptured.length, 1);
    const closureStr = JSON.stringify(closureCaptured[0].payload);
    assert.ok(closureStr.includes('/booking'), 'Closure notice must include /booking rebook link');
    assert.ok(closureStr.includes('前往重新預約'));
    assert.ok(closureStr.includes('/history?tab=bookings'));
  } finally {
    axios.post = origPost;
    globalThis.__TEST_LINE_PUSH_FN__ = prevPushFn;
    if (prevToken === undefined) delete process.env.LINE_MESSAGING_ACCESS_TOKEN;
    else process.env.LINE_MESSAGING_ACCESS_TOKEN = prevToken;
  }
});
