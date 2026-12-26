import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
const { ensureFreshDbSeeded, cleanOperationalData } = await import('../helpers/seedFreshDb.js');
const { toTaipeiDateString, dateOnly } = await import('../../../shared/time.js');

const testDbUrl =
  process.env.TEST_DATABASE_URL ||
  'postgresql://user:password@localhost:5432/booking_db_test?schema=public';
const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl.trim() } } });

const BASE_URL = process.env.BASE_URL || 'http://localhost:5173';
const HEADLESS = process.env.HEADLESS !== 'false';
if (!process.env.ADMIN_PASSWORD?.trim()) {
  console.error('請設定 ADMIN_PASSWORD 環境變數');
  process.exit(1);
}
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD.trim();
if (!process.env.JWT_SECRET?.trim()) {
  console.error('請設定 JWT_SECRET 環境變數');
  process.exit(1);
}
const JWT_SECRET = process.env.JWT_SECRET.trim();

const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR
  ? path.resolve(process.env.SCREENSHOT_DIR)
  : path.resolve(__dirname, '../screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

function addDaysYmd(ymd, delta) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

async function adminLogin(page) {
  await page.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
  const pwdInput = page.locator('input[type="password"]');
  await pwdInput.waitFor({ state: 'visible', timeout: 10000 });
  await pwdInput.fill(ADMIN_PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => url.pathname.includes('/admin/'), { timeout: 15000 });
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(300);
}

async function assertNoHorizontalOverflow(page, label) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  assert.ok(overflow <= 2, `${label}: horizontal overflow detected (${overflow}px)`);
}

async function run() {
  console.log('--- Starting Round 66 Payment Scope & Self-Cash E2E ---');
  await ensureFreshDbSeeded(prisma);
  await cleanOperationalData(prisma);

  const runId = Date.now().toString().slice(-6);
  const nowTaipeiHour = Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Taipei',
      hour: '2-digit',
      hour12: false
    }).format(new Date())
  );
  const todayStr = toTaipeiDateString(new Date());
  const targetStr = nowTaipeiHour < 22 ? todayStr : addDaysYmd(todayStr, 1);
  const targetDate = dateOnly(targetStr);
  const [, tM, tD] = targetStr.split('-').map(Number);
  const bookStartHour = nowTaipeiHour < 22 ? Math.max(nowTaipeiHour + 1, 14) : 14;
  const bookStartStr = `${String(bookStartHour).padStart(2, '0')}:00`;

  let savedBankTransfer = null;
  let savedSelfCash = null;
  let savedOnsite = null;
  const createdSessionIds = [];
  let customer = null;

  const launchOptions = { headless: HEADLESS };
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) {
    launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  }
  const browser = await chromium.launch(launchOptions);

  try {
    savedBankTransfer = await prisma.paymentMethodConfig.findUnique({ where: { code: 'bank_transfer' } });
    savedSelfCash = await prisma.paymentMethodConfig.findUnique({ where: { code: 'self_cash' } });
    savedOnsite = await prisma.paymentMethodConfig.findUnique({ where: { code: 'onsite' } });

    // Ensure self_cash & bank_transfer are cleanly enabled for E2E
    if (savedSelfCash && (!savedSelfCash.is_enabled || !savedSelfCash.enabled_for_self_service)) {
      await prisma.paymentMethodConfig.update({
        where: { code: 'self_cash' },
        data: { is_enabled: true, enabled_for_shop: false, enabled_for_self_service: true }
      });
    }
    if (savedBankTransfer && (!savedBankTransfer.is_enabled || !savedBankTransfer.enabled_for_self_service)) {
      await prisma.paymentMethodConfig.update({
        where: { code: 'bank_transfer' },
        data: { is_enabled: true, enabled_for_shop: true, enabled_for_self_service: true }
      });
    }

    // --------------------------------------------------------
    // 1. Desktop (1440x900) Admin ShopAdminPage channel scope toggles
    // --------------------------------------------------------
    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const adminPage = await adminCtx.newPage();
    await adminLogin(adminPage);
    await adminPage.goto(`${BASE_URL}/admin/shop`, { waitUntil: 'networkidle' });
    await adminPage.locator('button:has-text("中信帳號池與金流")').click();
    await adminPage.locator('[data-testid="pm-scope-shop-self_cash"]').waitFor({ state: 'visible', timeout: 10000 });

    assert.equal(await adminPage.locator('[data-testid="pm-scope-shop-self_cash"]').isChecked(), false);
    assert.equal(await adminPage.locator('[data-testid="pm-scope-self-self_cash"]').isChecked(), true);
    assert.equal(await adminPage.locator('[data-testid="pm-scope-shop-onsite"]').isChecked(), true);
    assert.equal(await adminPage.locator('[data-testid="pm-scope-self-onsite"]').isChecked(), false);

    // Toggle bank_transfer self-service scope off -> save -> reload -> verify persisted -> restore
    const bankSelfChk = adminPage.locator('[data-testid="pm-scope-self-bank_transfer"]');
    assert.equal(await bankSelfChk.isChecked(), true);
    await bankSelfChk.uncheck();
    await adminPage.locator('[data-testid="pm-save-btn-bank_transfer"]').click();
    await adminPage.waitForLoadState('networkidle');
    await adminPage.waitForTimeout(300);

    await adminPage.reload({ waitUntil: 'networkidle' });
    await adminPage.locator('button:has-text("中信帳號池與金流")').click();
    await adminPage.locator('[data-testid="pm-scope-self-bank_transfer"]').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await adminPage.locator('[data-testid="pm-scope-self-bank_transfer"]').isChecked(), false);

    // Restore bank_transfer self-service scope to true
    await adminPage.locator('[data-testid="pm-scope-self-bank_transfer"]').check();
    await adminPage.locator('[data-testid="pm-save-btn-bank_transfer"]').click();
    await adminPage.waitForLoadState('networkidle');
    await assertNoHorizontalOverflow(adminPage, 'Admin ShopAdminPage payments tab 1440x900');
    await adminPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'round66_shot1_admin_payment_scopes.png'), fullPage: true });
    console.log('Shot 1 saved: Admin ShopAdminPage channel scopes.');

    // --------------------------------------------------------
    // 2. Mobile (375x812) Customer past-deadline self-cash flow + HistoryPage
    // --------------------------------------------------------
    await prisma.dailySetting.upsert({
      where: { date: targetDate },
      update: {
        is_self_service: true,
        self_allow_hourly: true,
        self_allow_equipment: false,
        iron_mode: 'today'
      },
      create: {
        date: targetDate,
        is_self_service: true,
        self_allow_hourly: true,
        self_allow_equipment: false,
        iron_mode: 'today'
      }
    });
    for (let h = 14; h < 23; h++) {
      const sTime = `${String(h).padStart(2, '0')}:00`;
      const eTime = `${String(h + 1).padStart(2, '0')}:00`;
      let sess = await prisma.session.findUnique({
        where: { session_date_start_time: { session_date: targetDate, start_time: sTime } }
      });
      if (!sess) {
        sess = await prisma.session.create({
          data: { session_date: targetDate, start_time: sTime, end_time: eTime, max_capacity: 16 }
        });
        createdSessionIds.push(sess.id);
      } else if (sess.closed_at) {
        await prisma.session.update({ where: { id: sess.id }, data: { closed_at: null, closed_by: null } });
      }
    }

    customer = await prisma.user.create({
      data: {
        name: 'R66現結測試客',
        phone: `0966${runId}`,
        line_user_id: `r66_cust_${runId}`
      }
    });
    const custToken = jwt.sign(
      { id: customer.id, typ: 'customer', role: 'customer', line_user_id: customer.line_user_id, name: customer.name },
      JWT_SECRET,
      { expiresIn: '2h' }
    );

    const mobileCtx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2 });
    await mobileCtx.addInitScript((tok) => {
      try {
        sessionStorage.setItem('shiguang_auth_token', tok);
        if (!sessionStorage.getItem('__r66_cust_init')) {
          sessionStorage.setItem('__r66_cust_init', '1');
          sessionStorage.removeItem('shiguang_booking_draft');
        }
      } catch {}
    }, custToken);
    const mobilePage = await mobileCtx.newPage();

    // Step 1: Select past-deadline self-service date -> amber deadline banner mentioning 當天現金結帳
    await mobilePage.goto(`${BASE_URL}/booking`, { waitUntil: 'networkidle' });
    await mobilePage.locator(`button[aria-label*="${tM} 月 ${tD} 日"]`).first().click();
    const step1Banner = mobilePage.locator('[data-testid="step1-self-deadline-banner"]');
    await step1Banner.waitFor({ state: 'visible', timeout: 10000 });
    assert.ok((await step1Banner.innerText()).includes('當天現金結帳'));
    await assertNoHorizontalOverflow(mobilePage, 'Mobile StepSelectTime past deadline');

    await mobilePage.locator(`button[aria-label^="${bookStartStr} 到"]`).first().click();
    await mobilePage.locator('button:has-text("下一步")').click();
    await mobilePage.waitForURL('**/booking?step=2', { timeout: 8000 });
    await mobilePage.locator('button:has-text("下一步")').click();
    await mobilePage.waitForURL('**/booking?step=3', { timeout: 8000 });

    // Step 3: self-cash-only-notice visible, self_cash selected, check ack, submit
    await mobilePage.locator('[data-testid="self-cash-only-notice"]').waitFor({ state: 'visible', timeout: 8000 });
    const selfCashRadioLabel = mobilePage.locator('[data-testid="self-payment-method-self_cash"]');
    await selfCashRadioLabel.waitFor({ state: 'visible', timeout: 8000 });
    assert.equal(await selfCashRadioLabel.locator('input[type="radio"]').isChecked(), true);
    assert.ok((await mobilePage.locator('body').innerText()).includes('現場應付現金'));
    await assertNoHorizontalOverflow(mobilePage, 'Mobile StepConfirm self_cash');

    await mobilePage.locator('[data-testid="self-ack-checkbox"]').check();
    await mobilePage.locator('button:has-text("送出預約")').first().click();
    await mobilePage.waitForURL('**/booking?step=done**', { timeout: 12000 });

    // StepDone: self-pay-at-store-card visible
    const doneCashCard = mobilePage.locator('[data-testid="self-pay-at-store-card"]');
    await doneCashCard.waitFor({ state: 'visible', timeout: 10000 });
    assert.ok((await doneCashCard.innerText()).includes('當天現場現金結帳'));
    await assertNoHorizontalOverflow(mobilePage, 'Mobile StepDone pay_at_store');
    await mobilePage.screenshot({ path: path.join(SCREENSHOT_DIR, 'round66_shot2_mobile_stepdone_self_cash.png'), fullPage: true });
    console.log('Shot 2 saved: Mobile StepDone self-cash confirmation.');

    // Fetch created booking_ref from DB for exact History & Admin verification
    const createdResRow = await prisma.reservation.findFirst({
      where: { user_id: customer.id, status: 'confirmed' },
      orderBy: { id: 'desc' }
    });
    assert.ok(createdResRow?.booking_ref, 'Created booking_ref must exist in DB');
    const bookingRef = createdResRow.booking_ref;

    // --------------------------------------------------------
    // 3. Admin (1440x900) SelfServicePrepaysPanel -> pay_at_store tab
    // --------------------------------------------------------
    await adminPage.goto(`${BASE_URL}/admin/reservations`, { waitUntil: 'networkidle' });
    await adminPage.locator('[data-testid="reservations-tab-prepays"]').click();
    await adminPage.locator('[data-testid="prepay-filter-pay_at_store"]').click();
    const prepayRow = adminPage.locator(`[data-testid="prepay-row-${bookingRef}"]`);
    await prepayRow.waitFor({ state: 'visible', timeout: 10000 });
    const prepayRowText = await prepayRow.innerText();
    assert.ok(prepayRowText.includes('當天現場現金結帳'), 'Prepays row must show 當天現場現金結帳 badge');
    assert.ok(prepayRowText.includes('免對帳'), 'Prepays row must show 免對帳 note');
    assert.equal(await adminPage.locator(`[data-testid="prepay-verify-btn-${bookingRef}"]`).count(), 0);
    assert.equal(await adminPage.locator(`[data-testid="prepay-mismatch-btn-${bookingRef}"]`).count(), 0);
    await assertNoHorizontalOverflow(adminPage, 'Admin SelfServicePrepaysPanel pay_at_store 1440x900');
    await adminPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'round66_shot3_admin_prepays_pay_at_store.png'), fullPage: true });
    console.log('Shot 3 saved: Admin SelfServicePrepaysPanel pay_at_store tab.');

    // --------------------------------------------------------
    // 4. Mobile HistoryPage list + detail + online cancellation
    // --------------------------------------------------------
    await mobilePage.goto(`${BASE_URL}/history`, { waitUntil: 'networkidle' });
    await mobilePage.locator(`[data-testid="list-prepay-pay-at-store-${bookingRef}"]`).waitFor({ state: 'visible', timeout: 10000 });
    await assertNoHorizontalOverflow(mobilePage, 'Mobile HistoryPage list pay_at_store');
    await mobilePage.screenshot({ path: path.join(SCREENSHOT_DIR, 'round66_shot4_mobile_history_list.png'), fullPage: true });
    console.log('Shot 4 saved: Mobile HistoryPage pay_at_store card.');

    await mobilePage.goto(`${BASE_URL}/history?ref=${bookingRef}`, { waitUntil: 'networkidle' });
    await mobilePage.locator('[data-testid="history-prepay-pay-at-store"]').waitFor({ state: 'visible', timeout: 10000 });
    const cancelBtn = mobilePage.locator('button:has-text("取消這筆預約")');
    await cancelBtn.waitFor({ state: 'visible', timeout: 8000 });
    await cancelBtn.click();
    await mobilePage.locator('button:has-text("確定取消")').click();
    await mobilePage.waitForURL('**/history?tab=bookings', { timeout: 10000 });

    const cancelledRow = await prisma.reservation.findFirst({ where: { booking_ref: bookingRef } });
    assert.equal(cancelledRow.status, 'cancelled', 'pay_at_store booking must be cancelled cleanly by customer');

    await adminCtx.close();
    await mobileCtx.close();
    console.log('Round 66 E2E PASSED!');
  } finally {
    await browser.close().catch(() => {});
    await cleanOperationalData(prisma).catch(() => {});
    if (createdSessionIds.length > 0) {
      await prisma.session.deleteMany({ where: { id: { in: createdSessionIds } } }).catch(() => {});
    }
    await prisma.dailySetting.deleteMany({ where: { date: targetDate } }).catch(() => {});
    if (customer) await prisma.user.deleteMany({ where: { id: customer.id } }).catch(() => {});
    for (const saved of [savedBankTransfer, savedSelfCash, savedOnsite]) {
      if (saved) {
        await prisma.paymentMethodConfig.update({
          where: { id: saved.id },
          data: {
            is_enabled: saved.is_enabled,
            enabled_for_shop: saved.enabled_for_shop,
            enabled_for_self_service: saved.enabled_for_self_service
          }
        }).catch(() => {});
      }
    }
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error('Round 66 E2E FAILED:', err);
  process.exit(1);
});
