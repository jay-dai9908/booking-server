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

const jwt = require('../../../backend/node_modules/jsonwebtoken/index.js');
const { PrismaClient } = require('../../../backend/node_modules/@prisma/client/index.js');
const { toTaipeiDateString, dateOnly } = await import('../../../shared/time.js');

const testDbUrl =
  process.env.TEST_DATABASE_URL ||
  'postgresql://user:password@localhost:5432/booking_db_r77_verify_test?schema=public';
const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl.trim() } } });

const BASE_URL = process.env.BASE_URL || 'http://localhost:5183';
const HEADLESS = process.env.HEADLESS !== 'false';
if (!process.env.JWT_SECRET?.trim()) {
  console.error('請設定 JWT_SECRET 環境變數');
  process.exit(1);
}
const JWT_SECRET = process.env.JWT_SECRET.trim();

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

async function assertElementInsideViewport(locator, vpWidth, label) {
  const box = await locator.boundingBox();
  assert.ok(box, `${label}: missing boundingBox`);
  assert.ok(box.x >= -1, `${label}: clipped on left (x=${box.x})`);
  assert.ok(
    box.x + box.width <= vpWidth + 1,
    `${label}: clipped on right (right=${box.x + box.width} > viewport=${vpWidth})`
  );
}

async function run() {
  console.log('--- Starting Round 77 PriceCard / SelfCard / IronTime / Deadline 24 E2E ---');
  const runId = Date.now().toString().slice(-6);
  const adminPass = `R77Admin_${runId}!`;
  const todayStr = toTaipeiDateString(new Date());
  const tomorrowStr = addDaysYmd(todayStr, 1);
  const batchDate1 = addDaysYmd(todayStr, 3);
  const batchDate2 = addDaysYmd(todayStr, 4);
  const [, tmrMonth, tmrDay] = tomorrowStr.split('-').map(Number);
  const trackedDates = [todayStr, tomorrowStr, batchDate1, batchDate2];

  const refOpen = `R77-OPEN-${runId}`;
  const refCash = `R77-CASH-${runId}`;
  const createdRefs = [refOpen, refCash];

  const prevPublishedIds = (
    await prisma.seatLayout.findMany({ where: { status: 'published' }, select: { id: true } })
  ).map((r) => r.id);

  let prevKioskSetting = null;
  let prevGlobalSetting = null;
  const prevDailyMap = new Map();
  let pricePeriod = null;
  let adminUser = null;
  let custUser = null;
  let e2eLayout = null;
  let todaySession = null;
  let todayCashSession = null;
  let tomorrowSession = null;
  let batchSess1 = null;
  let batchSess2 = null;
  let browser = null;

  try {
    prevKioskSetting = await prisma.kioskSetting.findUnique({ where: { id: 1 } });
    prevGlobalSetting = await prisma.globalSetting.findUnique({ where: { id: 1 } });
    for (const dStr of trackedDates) {
      prevDailyMap.set(dStr, await prisma.dailySetting.findUnique({ where: { date: dateOnly(dStr) } }));
    }

    await prisma.kioskSetting.upsert({
      where: { id: 1 },
      update: { early_minutes: 60, after_close_minutes: 60, prepay_deadline_hour: 12, guide_config_json: null },
      create: { id: 1, early_minutes: 60, after_close_minutes: 60, prepay_deadline_hour: 12 }
    });

    await prisma.globalSetting.upsert({
      where: { id: 1 },
      update: {
        show_price_cards: true,
        enable_preview_page: true,
        seat_layout_enabled: true
      },
      create: {
        id: 1,
        weekday_hourly_price: 150,
        weekday_unlimited_price: 750,
        weekend_hourly_price: 180,
        weekend_unlimited_price: 1100,
        show_price_cards: true,
        enable_preview_page: true,
        seat_layout_enabled: true
      }
    });

    if (prevPublishedIds.length > 0) {
      await prisma.seatLayout.updateMany({
        where: { id: { in: prevPublishedIds } },
        data: { status: 'archived' }
      });
    }

    e2eLayout = await prisma.seatLayout.create({
      data: {
        name: `R77_E2E_Layout_${runId}`,
        status: 'published',
        effective_from: dateOnly('2025-01-01'),
        canvas_w: 720,
        canvas_h: 900,
        kiosk_map_rotation: 0,
        capacity: 4,
        elements_json: [
          { id: 'wall-r77', type: 'wall', points: [[0, 0], [720, 0], [720, 900], [0, 900]] },
          { id: 'door-r77', type: 'door', cx: 360, cy: 890, w: 80, h: 20, kiosk: { entrance: true } }
        ]
      }
    });
    const zone = await prisma.seatZone.create({
      data: { layout_id: e2eLayout.id, name: 'A 區', sort_order: 0 }
    });
    const table = await prisma.seatTable.create({
      data: {
        layout_id: e2eLayout.id,
        zone_id: zone.id,
        label: '桌 1',
        cx: 300,
        cy: 300,
        w: 80,
        h: 120,
        rotation: 0,
        sort_order: 0
      }
    });
    await prisma.seat.createMany({
      data: [
        { layout_id: e2eLayout.id, table_id: table.id, zone_id: zone.id, code: '1-1', lx: -45, ly: -35, sort_order: 0 },
        { layout_id: e2eLayout.id, table_id: table.id, zone_id: zone.id, code: '1-2', lx: -45, ly: 35, sort_order: 1 },
        { layout_id: e2eLayout.id, table_id: table.id, zone_id: zone.id, code: '1-3', lx: 45, ly: -35, sort_order: 2 },
        { layout_id: e2eLayout.id, table_id: table.id, zone_id: zone.id, code: '1-4', lx: 45, ly: 35, sort_order: 3 }
      ]
    });

    await prisma.dailySetting.upsert({
      where: { date: dateOnly(todayStr) },
      update: { day_type: 'self', is_self_service: true, closed_note: null, iron_mode: 'today', iron_time: '17:00' },
      create: { date: dateOnly(todayStr), day_type: 'self', is_self_service: true, iron_mode: 'today', iron_time: '17:00' }
    });
    await prisma.dailySetting.upsert({
      where: { date: dateOnly(tomorrowStr) },
      update: { day_type: 'self', is_self_service: true, closed_note: null, iron_mode: 'today', iron_time: null },
      create: { date: dateOnly(tomorrowStr), day_type: 'self', is_self_service: true, iron_mode: 'today', iron_time: null }
    });
    await prisma.dailySetting.deleteMany({ where: { date: { in: [dateOnly(batchDate1), dateOnly(batchDate2)] } } });

    todaySession = await prisma.session.upsert({
      where: { session_date_start_time: { session_date: dateOnly(todayStr), start_time: '01:00' } },
      update: { end_time: '23:59', max_capacity: 12, closed_at: null, closed_by: null },
      create: { session_date: dateOnly(todayStr), start_time: '01:00', end_time: '23:59', max_capacity: 12 }
    });
    todayCashSession = await prisma.session.upsert({
      where: { session_date_start_time: { session_date: dateOnly(todayStr), start_time: '23:00' } },
      update: { end_time: '23:59', max_capacity: 12, closed_at: null, closed_by: null },
      create: { session_date: dateOnly(todayStr), start_time: '23:00', end_time: '23:59', max_capacity: 12 }
    });
    tomorrowSession = await prisma.session.upsert({
      where: { session_date_start_time: { session_date: dateOnly(tomorrowStr), start_time: '14:00' } },
      update: { end_time: '18:00', max_capacity: 12, closed_at: null, closed_by: null },
      create: { session_date: dateOnly(tomorrowStr), start_time: '14:00', end_time: '18:00', max_capacity: 12 }
    });
    batchSess1 = await prisma.session.upsert({
      where: { session_date_start_time: { session_date: dateOnly(batchDate1), start_time: '14:00' } },
      update: { end_time: '18:00', max_capacity: 12, closed_at: null, closed_by: null },
      create: { session_date: dateOnly(batchDate1), start_time: '14:00', end_time: '18:00', max_capacity: 12 }
    });
    batchSess2 = await prisma.session.upsert({
      where: { session_date_start_time: { session_date: dateOnly(batchDate2), start_time: '14:00' } },
      update: { end_time: '18:00', max_capacity: 12, closed_at: null, closed_by: null },
      create: { session_date: dateOnly(batchDate2), start_time: '14:00', end_time: '18:00', max_capacity: 12 }
    });

    pricePeriod = await prisma.pricePeriod.create({
      data: {
        name: '平日半自助日優惠超長測試檔期活動名稱',
        start_date: dateOnly(todayStr),
        end_date: dateOnly(tomorrowStr),
        day_scope: 'self',
        hourly_price: 120,
        unlimited_price: 500,
        priority: 50,
        is_active: true,
        show_in_price_info: true
      }
    });

    adminUser = await prisma.adminUser.create({
      data: {
        name: `R77管理員_${runId}`,
        password: adminPass,
        role: 'super_admin',
        permissions: ['all'],
        is_active: true
      }
    });

    custUser = await prisma.user.create({
      data: {
        line_user_id: `U_r77_e2e_${runId}`,
        name: '林測試',
        phone: `0977${runId}` // check-secrets: fake-data
      }
    });

    // Booking 1: today verified (open 24/7)
    await prisma.reservation.create({
      data: {
        booking_ref: refOpen,
        session_id: todaySession.id,
        user_id: custUser.id,
        pax: 1,
        status: 'confirmed',
        is_self_service: true,
        is_unlimited: true,
        billing_status: 'paid',
        is_paid: true,
        total_amount: 500,
        assigned_seats: ['1-1']
      }
    });
    await prisma.bookingPrepay.create({
      data: {
        booking_ref: refOpen,
        user_id: custUser.id,
        status: 'verified',
        total_amount: 500,
        amount_due: 500
      }
    });

    // Booking 2: today 23:00-23:59 pay_at_store (confirmed before open window 22:00)
    await prisma.reservation.create({
      data: {
        booking_ref: refCash,
        session_id: todayCashSession.id,
        user_id: custUser.id,
        pax: 1,
        status: 'confirmed',
        is_self_service: true,
        is_unlimited: true,
        billing_status: 'unpaid',
        is_paid: false,
        total_amount: 500,
        assigned_seats: ['1-2']
      }
    });
    await prisma.bookingPrepay.create({
      data: {
        booking_ref: refCash,
        user_id: custUser.id,
        status: 'pay_at_store',
        total_amount: 500,
        amount_due: 500
      }
    });

    const launchOptions = { headless: HEADLESS };
    if (process.env.PLAYWRIGHT_CHROMIUM_PATH) {
      launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
    }
    browser = await chromium.launch(launchOptions);

    // =========================================================================
    // Flow A: PriceCard zero clipping & zero horizontal overflow on 360x780 & 375x812
    // =========================================================================
    for (const vp of [
      { name: '360x780', width: 360, height: 780 },
      { name: '375x812', width: 375, height: 812 }
    ]) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await ctx.newPage();
      page.on('pageerror', (err) => console.error(`[R77 HOME PAGEERROR ${vp.name}]`, err));

      for (const route of ['/', '/preview']) {
        await page.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle' });
        const toggleBtn = page.locator('button:has-text("看假日價格"), button:has-text("看平日價格")').first();
        await toggleBtn.waitFor({ state: 'visible', timeout: 10000 });
        const priceCard = toggleBtn.locator('xpath=ancestor::div[contains(@class,"rounded-[18px]")][1]');
        const unlimitedHeading = priceCard.locator('text=當日不限時暢玩').first();
        await unlimitedHeading.waitFor({ state: 'visible', timeout: 5000 });

        const cardText = await priceCard.innerText();
        assert.ok(cardText.includes('平日半自助日優惠超長測試檔期活動名稱'), `${route} ${vp.name}: full PriceCard title must wrap cleanly instead of clipping`);
        assert.ok(cardText.includes('NT$500') || cardText.includes('500'), `${route} ${vp.name}: expected NT$500`);

        await assertElementInsideViewport(priceCard, vp.width, `${route}-${vp.name}-PriceCard`);
        await assertElementInsideViewport(toggleBtn, vp.width, `${route}-${vp.name}-PriceCardToggle`);
        await assertElementInsideViewport(unlimitedHeading, vp.width, `${route}-${vp.name}-PriceCardRightCol`);
        await checkNoHorizontalOverflow(page, `${route}-${vp.name}`);
      }
      await ctx.close();
    }

    // =========================================================================
    // Flow B: Admin /admin/kiosk (deadline 24 + custom rule copy) & /admin/sessions (single + batch iron_time)
    // =========================================================================
    const admCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const admPage = await admCtx.newPage();
    admPage.on('pageerror', (err) => console.error('[R77 ADMIN PAGEERROR]', err));

    await admPage.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await admPage.locator('input[type="password"]').fill(adminPass);
    await admPage.locator('button[type="submit"]').click();
    await admPage.waitForURL((u) => u.pathname.includes('/admin/') && !u.pathname.includes('/admin/login'), { timeout: 15000 });

    await admPage.goto(`${BASE_URL}/admin/kiosk`, { waitUntil: 'networkidle' });
    await admPage.getByTestId('kiosk-deadline-quick-24').click();
    assert.equal(await admPage.getByTestId('kiosk-prepay-deadline-hour-input').inputValue(), '24');
    await admPage.locator('form:has([data-testid="kiosk-prepay-deadline-hour-input"]) button[type="submit"]').click();
    await admPage.locator('text=進場規則已儲存').waitFor({ state: 'visible', timeout: 8000 });

    await admPage.reload({ waitUntil: 'networkidle' });
    assert.equal(await admPage.getByTestId('kiosk-prepay-deadline-hour-input').inputValue(), '24');

    // Set custom entry rule on guide tab
    await admPage.goto(`${BASE_URL}/admin/kiosk?tab=guide`, { waitUntil: 'networkidle' });
    await admPage.getByTestId('self-rule-input-entry').fill('R77 自訂進場：最早提前 {提前分鐘} 分鐘到店');
    await admPage.getByTestId('self-rule-copy-save-btn').click();
    await admPage.locator('text=半自助日說明卡文案已儲存').waitFor({ state: 'visible', timeout: 8000 });

    // SessionsPage: single day iron_time = 17:00 + verify 23:59 readout + batch iron_time = 18:00
    await admPage.goto(`${BASE_URL}/admin/sessions`, { waitUntil: 'networkidle' });
    await admPage.locator('input[type="date"]').first().fill(tomorrowStr);
    await admPage.waitForTimeout(400);

    await admPage.getByTestId('daily-iron-time-preset-17:00').click();
    assert.equal(await admPage.getByTestId('daily-iron-time-input').inputValue(), '17:00');
    const previewCardText = await admPage.getByTestId('self-service-info-card').innerText();
    assert.ok(previewCardText.includes('17:00'), `SessionsPage preview card must include 17:00, got: ${previewCardText}`);

    await admPage.getByTestId('save-daily-self-service-btn').click();
    await admPage.locator(`text=已儲存 ${tomorrowStr} 的半自助日設定`).waitFor({ state: 'visible', timeout: 8000 });

    await admPage.reload({ waitUntil: 'networkidle' });
    await admPage.locator('input[type="date"]').first().fill(tomorrowStr);
    await admPage.waitForTimeout(400);
    assert.equal(await admPage.getByTestId('daily-iron-time-input').inputValue(), '17:00');
    const sessionsPageText = await admPage.locator('body').innerText();
    assert.ok(sessionsPageText.includes('23:59'), 'SessionsPage readonly kiosk summary should show 23:59 for hour 24');

    // Batch iron_time = 18:00 on batchDate1..batchDate2
    await admPage.locator('button:has-text("自訂起訖日期")').click();
    const batchForm = admPage.locator('form:has([data-testid="batch-day-type-select"])');
    const batchDateInputs = batchForm.locator('input[type="date"]');
    await batchDateInputs.nth(0).fill(batchDate1);
    await batchDateInputs.nth(1).fill(batchDate2);
    await admPage.getByTestId('batch-day-type-select').selectOption('self');
    await admPage.getByTestId('batch-iron-time-preset-18:00').click();
    assert.equal(await admPage.getByTestId('batch-iron-time-input').inputValue(), '18:00');

    await batchForm.locator('button[type="submit"]').click();
    const confirmModal = admPage.getByTestId('batch-confirm-modal');
    await confirmModal.waitFor({ state: 'visible', timeout: 8000 });
    const confirmText = await confirmModal.innerText();
    assert.ok(confirmText.includes('預計熨燙：18:00'), `Expected batch confirm modal to show 預計熨燙：18:00, got: ${confirmText}`);

    const [batchRes] = await Promise.all([
      admPage.waitForResponse(
        (res) => res.url().includes('/api/daily-settings/batch') && res.request().method() === 'POST',
        { timeout: 10000 }
      ),
      admPage.getByTestId('batch-confirm-submit-btn').click()
    ]);
    assert.equal(batchRes.status(), 200);
    await confirmModal.waitFor({ state: 'hidden', timeout: 8000 });

    for (const dStr of [batchDate1, batchDate2]) {
      const dsRes = await admPage.request.get(`${BASE_URL}/api/daily-settings?date=${dStr}`);
      assert.equal(dsRes.status(), 200);
      const dsJson = await dsRes.json();
      assert.equal(dsJson.iron_time, '18:00');
      assert.ok(dsJson.self_service.iron_text.includes('18:00'));
    }

    await checkNoHorizontalOverflow(admPage, 'admin-sessions-1440');
    await admCtx.close();

    // =========================================================================
    // Flow C: Customer /history unified EntryPassCard & /booking sync (375x812 & 1440x900)
    // =========================================================================
    const customerToken = jwt.sign(
      { id: custUser.id, role: 'customer', typ: 'customer', name: custUser.name, phone: custUser.phone },
      JWT_SECRET,
      { expiresIn: '1d' }
    );

    for (const vp of [
      { name: '375x812', width: 375, height: 812 },
      { name: '1440x900', width: 1440, height: 900 }
    ]) {
      const custCtx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      await custCtx.addInitScript((tok) => {
        try {
          sessionStorage.setItem('shiguang_auth_token', tok);
          sessionStorage.removeItem('shiguang_booking_draft');
        } catch {}
      }, customerToken);
      const custPage = await custCtx.newPage();
      custPage.on('pageerror', (err) => console.error(`[R77 CUST PAGEERROR ${vp.name}]`, err));

      // /history unified EntryPassCard checks (mobile lists all; desktop uses master-detail pane)
      const assertConfirmedCard = async (labelPrefix) => {
        const confirmedCard = custPage.getByTestId(`entry-pass-confirmed-${refCash}`);
        await confirmedCard.waitFor({ state: 'visible', timeout: 12000 });
        const confirmedText = await confirmedCard.innerText();
        assert.ok(
          confirmedText.includes('預約已確認（當天現場現金結帳）'),
          `${labelPrefix}: pay_at_store confirmed card must show 預約已確認（當天現場現金結帳）, got: ${confirmedText}`
        );
        assert.equal(await confirmedCard.getByTestId('self-service-info-card').count(), 1);
        assert.ok(confirmedText.includes('R77 自訂進場：最早提前 60 分鐘到店'), `${labelPrefix}: confirmed card must sync custom rule_entry_text`);
        assert.ok(confirmedText.includes('同行進門'), `${labelPrefix}: confirmed card must show extraItem 同行進門`);
        assert.ok(confirmedText.includes('17:00'), `${labelPrefix}: confirmed card must show iron_time 17:00`);
        assert.equal(confirmedText.includes('座位號碼牌'), false);
        assert.equal(confirmedText.includes('托盤'), false);
      };

      const assertOpenCard = async (labelPrefix) => {
        const openCard = custPage.getByTestId(`entry-pass-open-${refOpen}`);
        await openCard.waitFor({ state: 'visible', timeout: 12000 });
        const openText = await openCard.innerText();
        assert.equal(await openCard.getByTestId('self-service-info-card').count(), 1);
        assert.ok(openText.includes('R77 自訂進場：最早提前 60 分鐘到店'), `${labelPrefix}: open card must sync custom rule_entry_text`);
        assert.ok(openText.includes('同行進門'), `${labelPrefix}: open card must show extraItem 同行進門`);
        assert.ok(openText.includes('17:00'), `${labelPrefix}: open card must show iron_time 17:00`);
        assert.equal(openText.includes('座位號碼牌'), false);
        assert.equal(openText.includes('托盤'), false);
      };

      if (vp.width >= 1024) {
        await custPage.goto(`${BASE_URL}/history?tab=bookings&ref=${refCash}`, { waitUntil: 'networkidle' });
        await assertConfirmedCard(vp.name);
        await checkNoHorizontalOverflow(custPage, `cust-history-detail-cash-${vp.name}`);

        await custPage.goto(`${BASE_URL}/history?tab=bookings&ref=${refOpen}`, { waitUntil: 'networkidle' });
        await assertOpenCard(vp.name);
        await checkNoHorizontalOverflow(custPage, `cust-history-detail-open-${vp.name}`);

        await custPage.goto(`${BASE_URL}/history?tab=bookings`, { waitUntil: 'networkidle' });
        await checkNoHorizontalOverflow(custPage, `cust-history-${vp.name}`);
      } else {
        await custPage.goto(`${BASE_URL}/history?tab=bookings`, { waitUntil: 'networkidle' });
        await assertConfirmedCard(vp.name);
        await assertOpenCard(vp.name);
        await checkNoHorizontalOverflow(custPage, `cust-history-${vp.name}`);
      }

      // /booking select tomorrowStr and verify 23:59 & 17:00 inside expanded SelfServiceInfoCard
      await custPage.goto(`${BASE_URL}/booking`, { waitUntil: 'networkidle' });
      const dayBtn = custPage.locator(`button[aria-label*="${tmrMonth} 月 ${tmrDay} 日"]`).first();
      await dayBtn.waitFor({ state: 'visible', timeout: 10000 });
      await dayBtn.click();

      const bookingInfoCard = custPage.getByTestId('self-service-info-card');
      await bookingInfoCard.waitFor({ state: 'visible', timeout: 8000 });
      await bookingInfoCard.getByTestId('self-info-toggle-btn').click();
      const rulesListText = await bookingInfoCard.getByTestId('self-info-rules-list').innerText();
      assert.ok(rulesListText.includes('23:59'), `${vp.name}: booking SelfServiceInfoCard must display 23:59, got: ${rulesListText}`);
      assert.ok(rulesListText.includes('17:00'), `${vp.name}: booking SelfServiceInfoCard must display 17:00, got: ${rulesListText}`);
      assert.equal(rulesListText.includes('座位號碼牌'), false);
      assert.equal(rulesListText.includes('托盤'), false);

      await checkNoHorizontalOverflow(custPage, `cust-booking-${vp.name}`);
      await custCtx.close();
    }

    console.log('✅ Round 77 PriceCard / SelfCard / IronTime / Deadline 24 E2E passed');
  } finally {
    if (browser) await browser.close().catch(() => {});

    await prisma.accountingEvent.deleteMany({
      where: {
        target_ref: { in: ['1', tomorrowStr, `${batchDate1},${batchDate2}`] }
      }
    }).catch(() => {});
    await prisma.bookingPrepay.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    await prisma.reservation.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    if (pricePeriod?.id) await prisma.pricePeriod.delete({ where: { id: pricePeriod.id } }).catch(() => {});

    for (const s of [todaySession, todayCashSession, tomorrowSession, batchSess1, batchSess2]) {
      if (s?.id) await prisma.session.delete({ where: { id: s.id } }).catch(() => {});
    }
    if (custUser?.id) await prisma.user.delete({ where: { id: custUser.id } }).catch(() => {});
    if (adminUser?.id) await prisma.adminUser.delete({ where: { id: adminUser.id } }).catch(() => {});

    if (e2eLayout?.id) {
      await prisma.seat.deleteMany({ where: { layout_id: e2eLayout.id } }).catch(() => {});
      await prisma.seatTable.deleteMany({ where: { layout_id: e2eLayout.id } }).catch(() => {});
      await prisma.seatZone.deleteMany({ where: { layout_id: e2eLayout.id } }).catch(() => {});
      await prisma.seatLayout.delete({ where: { id: e2eLayout.id } }).catch(() => {});
    }
    if (prevPublishedIds.length > 0) {
      await prisma.seatLayout.updateMany({
        where: { id: { in: prevPublishedIds } },
        data: { status: 'published' }
      }).catch(() => {});
    }
    if (prevKioskSetting) {
      await prisma.kioskSetting.update({
        where: { id: 1 },
        data: {
          early_minutes: prevKioskSetting.early_minutes,
          after_close_minutes: prevKioskSetting.after_close_minutes,
          prepay_deadline_hour: prevKioskSetting.prepay_deadline_hour,
          guide_config_json: prevKioskSetting.guide_config_json ?? null
        }
      }).catch(() => {});
    }
    if (prevGlobalSetting) {
      await prisma.globalSetting.update({
        where: { id: 1 },
        data: {
          show_price_cards: prevGlobalSetting.show_price_cards,
          enable_preview_page: prevGlobalSetting.enable_preview_page,
          seat_layout_enabled: prevGlobalSetting.seat_layout_enabled
        }
      }).catch(() => {});
    }
    for (const [dStr, prev] of prevDailyMap.entries()) {
      const dObj = dateOnly(dStr);
      if (prev) {
        await prisma.dailySetting.update({
          where: { date: dObj },
          data: {
            day_type: prev.day_type,
            is_self_service: prev.is_self_service,
            closed_note: prev.closed_note,
            iron_mode: prev.iron_mode,
            iron_date: prev.iron_date,
            iron_time: prev.iron_time
          }
        }).catch(() => {});
      } else {
        await prisma.dailySetting.deleteMany({ where: { date: dObj } }).catch(() => {});
      }
    }

    await prisma.$disconnect().catch(() => {});
  }
}

run().catch((err) => {
  console.error('❌ Round 77 E2E failed:', err);
  process.exit(1);
});
