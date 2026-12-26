import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dotenv = require('../../../backend/node_modules/dotenv/lib/main.js');
dotenv.config({ path: path.resolve(__dirname, '../../../backend/.env') });
const { PrismaClient } = require('../../../backend/node_modules/@prisma/client/index.js');

const testDbUrl =
  process.env.TEST_DATABASE_URL ||
  'postgresql://user:password@localhost:5432/booking_db_r78_verify_test?schema=public';
const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl.trim() } } });

const BASE_URL = process.env.BASE_URL || 'http://localhost:5183';
const HEADLESS = process.env.HEADLESS !== 'false';

function toTaipeiYmd(d) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(d);
}

function addDaysYmd(ymd, delta) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

async function checkNoHorizontalOverflow(page, label) {
  const result = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth
  }));
  assert.ok(
    result.scrollWidth <= result.clientWidth + 1,
    `Horizontal overflow at ${label}: scrollWidth=${result.scrollWidth} > clientWidth=${result.clientWidth}`
  );
}

async function run() {
  console.log('--- Starting Round 78 LINE Hub Polish Playwright E2E ---');
  const runId = Date.now().toString().slice(-6);
  const adminPass = `R78Admin_${runId}!`;
  const custLineId = `U_r78_e2e_${runId}`;
  const openLineId = `U_r78_open_${runId}`;
  const origGlobal = await prisma.globalSetting.findUnique({ where: { id: 1 } });

  const todayYmd = toTaipeiYmd(new Date());
  const ymdF1 = addDaysYmd(todayYmd, 1);
  const ymdF2 = addDaysYmd(todayYmd, 2);
  const ymdPast = addDaysYmd(todayYmd, -2);

  const bkF1 = `BK-78E1-${runId.slice(-4)}`;
  const bkF2 = `R78E2${runId}`;
  const bkP1 = `R78EP${runId}`;
  const bkP2 = `R78EP2${runId}`;
  const orderRef = `R78EO${runId}`;

  let adminUser = null;
  let custUser = null;
  let openUser = null;
  let conv = null;
  const createdSessionIds = [];
  let createdOrderId = null;

  const launchOptions = { headless: HEADLESS };
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) {
    launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  }
  const browser = await chromium.launch(launchOptions);

  try {
    await prisma.globalSetting.upsert({
      where: { id: 1 },
      update: { line_messaging_token: `R78_E2E_TOKEN_${runId}` },
      create: { id: 1, line_messaging_token: `R78_E2E_TOKEN_${runId}` }
    });

    adminUser = await prisma.adminUser.create({
      data: {
        name: `R78E2E管理員_${runId}`,
        password: adminPass,
        role: 'super_admin',
        permissions: ['all'],
        is_active: true
      }
    });

    custUser = await prisma.user.create({
      data: {
        line_user_id: custLineId,
        name: `R78顧客_${runId}`,
        phone: `0955${runId}`,
        line_display_name: `R78LINE_${runId}`,
        notes: '備註測試：常坐靠窗',
        is_staff_account: false
      }
    });

    openUser = await prisma.user.create({
      data: {
        line_user_id: openLineId,
        name: `R78開聊會員_${runId}`,
        phone: `0966${runId}`,
        line_display_name: `OpenUser_${runId}`,
        is_staff_account: false
      }
    });

    const s1 = await prisma.session.upsert({
      where: { session_date_start_time: { session_date: new Date(`${ymdF1}T00:00:00.000Z`), start_time: '13:00' } },
      update: { end_time: '15:00', max_capacity: 10, closed_at: null },
      create: { session_date: new Date(`${ymdF1}T00:00:00.000Z`), start_time: '13:00', end_time: '15:00', max_capacity: 10 }
    });
    const s2 = await prisma.session.upsert({
      where: { session_date_start_time: { session_date: new Date(`${ymdF2}T00:00:00.000Z`), start_time: '14:00' } },
      update: { end_time: '16:00', max_capacity: 10, closed_at: null },
      create: { session_date: new Date(`${ymdF2}T00:00:00.000Z`), start_time: '14:00', end_time: '16:00', max_capacity: 10 }
    });
    const s3 = await prisma.session.upsert({
      where: { session_date_start_time: { session_date: new Date(`${ymdPast}T00:00:00.000Z`), start_time: '10:00' } },
      update: { end_time: '12:00', max_capacity: 10, closed_at: null },
      create: { session_date: new Date(`${ymdPast}T00:00:00.000Z`), start_time: '10:00', end_time: '12:00', max_capacity: 10 }
    });
    const s4 = await prisma.session.upsert({
      where: { session_date_start_time: { session_date: new Date(`${ymdPast}T00:00:00.000Z`), start_time: '16:00' } },
      update: { end_time: '18:00', max_capacity: 10, closed_at: null },
      create: { session_date: new Date(`${ymdPast}T00:00:00.000Z`), start_time: '16:00', end_time: '18:00', max_capacity: 10 }
    });
    createdSessionIds.push(s1.id, s2.id, s3.id, s4.id);

    await prisma.reservation.createMany({
      data: [
        {
          booking_ref: bkF1,
          session_id: s1.id,
          user_id: custUser.id,
          pax: 2,
          status: 'confirmed',
          is_self_service: true,
          total_amount: 1100,
          amount_due: 1100
        },
        {
          booking_ref: bkF2,
          session_id: s2.id,
          user_id: custUser.id,
          pax: 3,
          status: 'confirmed',
          is_self_service: false,
          total_amount: 900,
          amount_due: 900
        },
        {
          booking_ref: bkP1,
          session_id: s3.id,
          user_id: custUser.id,
          pax: 1,
          status: 'confirmed',
          attendance: 'completed',
          is_paid: true,
          billing_status: 'paid',
          total_amount: 350
        },
        {
          booking_ref: bkP2,
          session_id: s4.id,
          user_id: custUser.id,
          pax: 1,
          status: 'cancelled',
          total_amount: 300
        }
      ]
    });

    await prisma.bookingPrepay.create({
      data: {
        booking_ref: bkF1,
        user_id: custUser.id,
        total_amount: 1100,
        amount_due: 1100,
        status: 'pending_payment',
        payment_method_code: 'ctbc_pool',
        deadline_at: new Date(Date.now() + 7200 * 1000)
      }
    });

    const ord = await prisma.productOrder.create({
      data: {
        order_ref: orderRef,
        user_id: custUser.id,
        order_status: 'preorder_placed',
        payment_status: 'pending_payment',
        payment_method_code: 'ctbc_pool',
        total_amount: 680,
        deposit_required: 200,
        paid_amount: 0,
        balance_amount: 680
      }
    });
    createdOrderId = ord.id;

    conv = await prisma.lineConversation.create({
      data: {
        line_user_id: custLineId,
        user_id: custUser.id,
        display_name: custUser.line_display_name,
        is_following: true,
        last_reply_token: `R78_REPLY_${runId}`,
        last_reply_token_at: new Date(Date.now() - 47500),
        last_message_at: new Date(),
        last_message_preview: '請問半自助怎麼進場？',
        unread_count: 1
      }
    });

    const snapshotCardPayload = {
      flex_title: '半自助進場通知',
      booking_ref: bkF1,
      bubbles: [
        {
          type: 'flex',
          title: '半自助進場通知',
          subtitle: '當天 12:30 起可進場',
          tag_text: '預約成立',
          body_text: '請由入口報到機掃碼進場。',
          info_rows: [
            { label: '預約編號', value: bkF1 },
            { label: '日期時段', value: `${ymdF1} 13:00-15:00` }
          ],
          buttons: [
            { label: '半自助進店指南', type: 'uri', uri: `${BASE_URL}/guide/self-service`, style: 'primary', color: '#7D4226' },
            { label: '打開進場條碼', type: 'uri', uri: `${BASE_URL}/self-work/${bkF1}?tab=pass`, style: 'secondary' }
          ]
        }
      ],
      quick_replies: [{ label: '查我的預約', type: 'postback', data: 'sg:my_bookings' }]
    };

    const seededCardLog = await prisma.lineMessageLog.create({
      data: {
        conversation_id: conv.id,
        line_user_id: custLineId,
        user_id: custUser.id,
        direction: 'outbound',
        event_type: 'self_first_checkin',
        message_type: 'flex',
        title: '半自助進場通知',
        content: '卡片通知',
        status: 'sent',
        delivery_mode: 'push',
        booking_ref: bkF1,
        payload_summary_json: snapshotCardPayload
      }
    });

    const failedLog = await prisma.lineMessageLog.create({
      data: {
        conversation_id: conv.id,
        line_user_id: custLineId,
        user_id: custUser.id,
        direction: 'outbound',
        event_type: 'booking_confirmed',
        message_type: 'flex',
        title: '失敗測試紀錄',
        content: '測試失敗跳轉',
        status: 'failed',
        delivery_mode: 'push',
        booking_ref: bkF2,
        error_message: '測試失敗錯誤：Token 測試'
      }
    });

    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.on('pageerror', (err) => console.error('[R78 PAGEERROR]', err));

    await page.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await page.locator('input[type="password"]').fill(adminPass);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL((url) => url.pathname.includes('/admin/') && !url.pathname.includes('/admin/login'), { timeout: 15000 });

    // 1. Open /admin/line Inbox -> check Reply live countdown to Push, snapshot card modal & copy link, recent bookings & orders
    await page.goto(`${BASE_URL}/admin/line`, { waitUntil: 'networkidle' });
    await page.locator(`[data-testid="line-conv-item-${conv.id}"]`).waitFor({ state: 'visible', timeout: 10000 });
    await page.locator(`[data-testid="line-conv-item-${conv.id}"]`).click();

    const badgeLoc = page.locator('[data-testid="line-reply-mode-badge"]');
    await badgeLoc.waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForFunction(
      () => document.querySelector('[data-testid="line-reply-mode-badge"]')?.textContent?.includes('超過時限'),
      null,
      { timeout: 6000 }
    );

    // Visual card snapshot viewer & modal
    await page.locator(`[data-testid="line-inbox-snapshot-${seededCardLog.id}"]`).waitFor({ state: 'visible', timeout: 10000 });
    await page.locator(`[data-testid="line-snapshot-inspect-${seededCardLog.id}"]`).click();
    await page.locator('[data-testid="line-snapshot-modal"]').waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('[data-testid="line-snapshot-copy-b-0-btn-0"]').click();
    await page.locator('[data-testid="line-snapshot-modal-close"]').click();

    // Rich recent bookings (expand all 4, rename check: 補發進場卡片, prepay button, orders toggle)
    await page.locator(`[data-testid="line-recent-booking-${bkF1}"]`).waitFor({ state: 'visible', timeout: 10000 });
    const checkinBtnText = await page.locator(`[data-testid="line-resend-checkin-${bkF1}"]`).textContent();
    assert.equal(checkinBtnText.trim(), '補發進場卡片');
    await page.locator(`[data-testid="line-resend-prepay-${bkF1}"]`).waitFor({ state: 'visible', timeout: 5000 });
    await page.locator(`[data-testid="line-resend-reminder-${bkF1}"]`).waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('[data-testid="line-recent-bookings-toggle"]').click();
    await page.locator(`[data-testid="line-recent-booking-${bkP2}"]`).waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('[data-testid="line-recent-orders-toggle"]').click();
    await page.locator('[data-testid="line-recent-orders-list"]').waitFor({ state: 'visible', timeout: 5000 });
    assert.ok((await page.locator('[data-testid="line-recent-orders-list"]').textContent()).includes(orderRef));

    // Mark unread + mark all read
    await page.locator('[data-testid="line-inbox-mark-unread-btn"]').click();
    await page.locator(`[data-testid="line-conv-unread-${conv.id}"]`).waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('[data-testid="line-inbox-read-all-btn"]').click();
    await page.waitForFunction(
      (id) => !document.querySelector(`[data-testid="line-conv-unread-${id}"]`),
      conv.id,
      { timeout: 5000 }
    );

    // Ctrl+Enter submit vs Enter newline
    const replyInput = page.locator('[data-testid="line-reply-input"]');
    await replyInput.fill('第一行');
    await replyInput.press('Enter');
    await replyInput.type('第二行');
    assert.ok((await replyInput.inputValue()).includes('\n'), 'Plain Enter must insert newline');
    await replyInput.press('Control+Enter');
    await page.locator('[data-testid="line-reply-feedback"]').waitFor({ state: 'visible', timeout: 10000 });

    // Header links & notes
    await page.locator('[data-testid="line-inbox-member-notes"]').waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('[data-testid="line-inbox-member-link"]').waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('[data-testid="line-inbox-reservations-link"]').waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('[data-testid="line-inbox-self-works-link"]').waitFor({ state: 'visible', timeout: 5000 });
    await checkNoHorizontalOverflow(page, 'desktop-1440-inbox');

    // Search unbound user -> click 開啟 LINE 對話
    await page.locator('[data-testid="line-inbox-search"]').fill(openUser.phone);
    await page.locator('[data-testid="line-inbox-matched-users"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator(`[data-testid="line-open-user-conv-${openUser.id}"]`).click();
    await page.waitForFunction(
      (name) => document.body.innerText.includes(name),
      openUser.name,
      { timeout: 10000 }
    );
    await page.locator('[data-testid="line-inbox-search"]').fill('');

    // 2. Logs tab: snapshot card + date filter + failed goto conv + links
    await page.locator('[data-testid="line-tab-logs"]').click();
    await page.locator('[data-testid="line-panel-logs"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-testid="line-logs-date-today"]').click();
    await page.waitForTimeout(300);
    await page.locator(`[data-testid="line-log-expand-${seededCardLog.id}"]`).click();
    await page.locator(`[data-testid="line-log-snapshot-${seededCardLog.id}"]`).waitFor({ state: 'visible', timeout: 5000 });
    await page.locator(`[data-testid="line-log-member-link-${seededCardLog.id}"]`).waitFor({ state: 'visible', timeout: 5000 });
    await page.locator(`[data-testid="line-log-booking-link-${seededCardLog.id}"]`).waitFor({ state: 'visible', timeout: 5000 });
    await page.locator(`[data-testid="line-log-expand-${failedLog.id}"]`).click();
    await page.locator(`[data-testid="line-log-failed-goto-conv-${failedLog.id}"]`).waitFor({ state: 'visible', timeout: 5000 });
    await checkNoHorizontalOverflow(page, 'desktop-1440-logs');

    await page.locator(`[data-testid="line-log-failed-goto-conv-${failedLog.id}"]`).click();
    await page.locator('[data-testid="line-panel-inbox"]').waitFor({ state: 'visible', timeout: 10000 });

    // 3. Bidirectional links: Members -> MemberDetailsModal -> LINE 對話 -> Inbox
    await page.goto(`${BASE_URL}/admin/members?userId=${custUser.id}`, { waitUntil: 'networkidle' });
    await page.locator('[data-testid="member-detail-open-line-conv"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-testid="member-detail-open-line-conv"]').click();
    await page.waitForURL('**/admin/line*', { timeout: 10000 });
    await page.locator(`[data-testid="line-recent-booking-${bkF1}"]`).waitFor({ state: 'visible', timeout: 10000 });

    // Reservations ?search=<booking_ref> -> ReservationDetailsModal -> LINE 對話
    await page.goto(`${BASE_URL}/admin/reservations?search=${encodeURIComponent(bkF1)}`, { waitUntil: 'networkidle' });
    const resRow = page.locator(`[data-testid="reservation-card-${bkF1}"]:visible`).first();
    await resRow.waitFor({ state: 'visible', timeout: 10000 });
    await resRow.click();
    await page.locator('[data-testid="reservation-detail-open-line-conv"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-testid="reservation-detail-open-line-conv"]').click();
    await page.waitForURL('**/admin/line*', { timeout: 10000 });
    await page.locator('[data-testid="line-panel-inbox"]').waitFor({ state: 'visible', timeout: 10000 });

    // 4. Mobile viewport 375x812 zero horizontal overflow
    await page.setViewportSize({ width: 375, height: 812 });
    await page.locator('[data-testid="line-tab-inbox"]').click();
    await page.waitForTimeout(300);
    await checkNoHorizontalOverflow(page, 'mobile-375-inbox');
    await page.locator('[data-testid="line-tab-logs"]').click();
    await page.waitForTimeout(300);
    await checkNoHorizontalOverflow(page, 'mobile-375-logs');

    await context.close();
    console.log('--- Round 78 Playwright E2E PASSED ---');
  } finally {
    await browser.close().catch(() => {});
    await prisma.lineMessageLog.deleteMany({
      where: {
        OR: [
          { line_user_id: { in: [custLineId, openLineId] } },
          { booking_ref: { in: [bkF1, bkF2, bkP1, bkP2] } }
        ]
      }
    }).catch(() => {});
    await prisma.lineConversation.deleteMany({
      where: { line_user_id: { in: [custLineId, openLineId] } }
    }).catch(() => {});
    await prisma.bookingPrepay.deleteMany({ where: { booking_ref: bkF1 } }).catch(() => {});
    await prisma.reservation.deleteMany({
      where: { booking_ref: { in: [bkF1, bkF2, bkP1, bkP2] } }
    }).catch(() => {});
    if (createdOrderId) {
      await prisma.productOrder.delete({ where: { id: createdOrderId } }).catch(() => {});
    }
    if (createdSessionIds.length > 0) {
      await prisma.session.deleteMany({ where: { id: { in: createdSessionIds } } }).catch(() => {});
    }
    if (custUser?.id) await prisma.user.delete({ where: { id: custUser.id } }).catch(() => {});
    if (openUser?.id) await prisma.user.delete({ where: { id: openUser.id } }).catch(() => {});
    if (adminUser?.id) await prisma.adminUser.delete({ where: { id: adminUser.id } }).catch(() => {});
    if (origGlobal) {
      await prisma.globalSetting.update({
        where: { id: 1 },
        data: { line_messaging_token: origGlobal.line_messaging_token }
      }).catch(() => {});
    }
    await prisma.$disconnect().catch(() => {});
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
