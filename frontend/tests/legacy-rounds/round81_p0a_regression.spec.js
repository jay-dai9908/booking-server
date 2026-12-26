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
const { toTaipeiDateString, dateOnly } = await import('../../../shared/time.js');

const testDbUrl =
  process.env.TEST_DATABASE_URL ||
  'postgresql://user:password@localhost:5432/booking_db_p0a_verify_test?schema=public';
const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl.trim() } } });

const BASE_URL = process.env.BASE_URL || 'http://localhost:5183';
const HEADLESS = process.env.HEADLESS !== 'false';

async function checkNoHorizontalOverflow(page, label) {
  const res = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth
  }));
  assert.ok(
    res.scrollWidth <= res.clientWidth + 1,
    `Horizontal overflow at ${label}: scrollWidth=${res.scrollWidth} > clientWidth=${res.clientWidth}`
  );
}

async function loginAdmin(page, password) {
  await page.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
  const passInput = page.locator('input[type="password"]');
  await passInput.fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/admin\/(?!login)/, { timeout: 15000 });
}

async function run() {
  console.log('--- Starting Round 1-A (R81) P0 Regression E2E ---');
  const runId = Date.now().toString().slice(-6);
  const adminPass = `R81Admin_${runId}!`;
  const todayStr = toTaipeiDateString(new Date());
  const todayDate = dateOnly(todayStr);

  let adminUser = null;
  let customer = null;
  let session = null;
  let createdSession = false;
  let soldOutProduct = null;
  let shopOrder = null;
  let bookingRef = `BK-R81-${runId}`;

  const launchOptions = { headless: HEADLESS };
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) {
    launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  }
  const browser = await chromium.launch(launchOptions);

  try {
    adminUser = await prisma.adminUser.create({
      data: {
        name: `R81超管_${runId}`,
        password: adminPass,
        permissions: ['all'],
        is_active: true
      }
    });

    customer = await prisma.user.create({
      data: {
        line_user_id: `U_r81_${runId}`,
        name: `R81顧客`,
        phone: `0981${runId}`
      }
    });

    session = await prisma.session.findFirst({
      where: { session_date: todayDate, start_time: '14:00' }
    });
    if (!session) {
      session = await prisma.session.create({
        data: {
          session_date: todayDate,
          start_time: '14:00',
          end_time: '16:00',
          max_capacity: 20
        }
      });
      createdSession = true;
    }

    const now = new Date();
    await prisma.reservation.create({
      data: {
        booking_ref: bookingRef,
        session_id: session.id,
        user_id: customer.id,
        pax: 2,
        status: 'confirmed',
        attendance: 'checked_in',
        checked_in_at: now,
        assigned_seats: ['A1-1', 'A1-2'],
        checkout_details: {
          version: 2,
          rev: 1,
          split_mode: 'proportional',
          persons: [
            { person_no: 1, seat_code: 'A1-1', mode: 'hourly' },
            { person_no: 2, seat_code: 'A1-2', mode: 'hourly' }
          ],
          order_addons: [
            {
              key: 'r81-addon-1',
              name: '鑰匙圈',
              price: 60,
              qty: 2,
              split_mode: 'proportional',
              split: { mode: 'proportional' }
            }
          ]
        }
      }
    });

    await prisma.bookingPerson.createMany({
      data: [
        { booking_ref: bookingRef, person_no: 1, seat_code: 'A1-1', status: 'active', billing_start_at: now, timer_started_at: now },
        { booking_ref: bookingRef, person_no: 2, seat_code: 'A1-2', status: 'active', billing_start_at: now, timer_started_at: now }
      ]
    });

    soldOutProduct = await prisma.product.create({
      data: {
        code: `R81_SO_${runId}`,
        name: `R81已售完商品_${runId}`,
        category: 'boards',
        price: 200,
        deposit_amount: 100,
        is_preorder: true,
        visibility_status: 'SOLD_OUT'
      }
    });

    shopOrder = await prisma.productOrder.create({
      data: {
        order_ref: `PO-R81-${runId}`,
        user_id: customer.id,
        delivery_method: 'store_pickup',
        total_amount: 400,
        deposit_required: 200,
        paid_amount: 0,
        balance_amount: 400,
        payment_status: 'reported_pending_verify',
        order_status: 'preorder_placed',
        payment_method_code: 'transfer',
        remittance_last5: '12345',
        auto_expire: false
      }
    });

    // === 1. Desktop 1440x900 checks ===
    const dCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const dPage = await dCtx.newPage();
    await loginAdmin(dPage, adminPass);

    // A-3: Open CheckoutWorkbench from ReservationsPage and verify addons total != NT$0
    await dPage.goto(`${BASE_URL}/admin/reservations`, { waitUntil: 'networkidle' });
    await dPage.locator('input[type="month"]').first().fill(todayStr.slice(0, 7));
    await dPage.locator('input[placeholder="搜尋訂單編號、姓名或電話..."]').first().fill(bookingRef);
    await dPage.waitForTimeout(500);
    const rowBtn = dPage.locator(`[data-testid="reservation-card-${bookingRef}"] button:has-text("結帳"):visible, tr:has-text("${bookingRef.slice(-4)}") button:has-text("結帳"):visible`).first();
    await rowBtn.waitFor({ state: 'visible', timeout: 10000 });
    await rowBtn.click();
    const goBtn = dPage.locator('button:has-text("前往結帳"):visible').first();
    await goBtn.waitFor({ state: 'visible', timeout: 5000 });
    await Promise.all([
      dPage.waitForResponse((r) => r.url().includes(`/api/billing/${bookingRef}`) && r.request().method() === 'GET'),
      goBtn.click()
    ]);
    const addonsEl = dPage.locator('[data-testid="workbench-addons-total"]');
    await addonsEl.waitFor({ state: 'visible', timeout: 10000 });
    const addonsText = (await addonsEl.textContent())?.trim() || '';
    assert.equal(addonsText, 'NT$120', `Expected addons total NT$120, got "${addonsText}"`);

    // A-1: Open SplitCollectView and test Waive ReasonChips + 409 refresh
    await dPage.locator('button:has-text("分開收款"):visible').first().click();
    await dPage.locator('[data-testid="split-more-btn"]:visible').waitFor({ state: 'visible', timeout: 10000 });
    await dPage.locator('[data-testid="split-more-btn"]:visible').click();
    await dPage.locator('button:has-text("免收此對象"):visible').click();
    await dPage.locator('button:has-text("店家招待"):visible').click();
    const waiveInputVal = await dPage.locator('input[placeholder*="免收原因"]:visible').inputValue();
    assert.equal(waiveInputVal, '店家招待', `Expected waive ReasonChip to fill '店家招待', got '${waiveInputVal}'`);
    await dPage.locator('button:has-text("取消"):visible').last().click();

    // Mock 409 on collect and verify re-fetch of /api/billing/:ref
    let billReloadCount = 0;
    dPage.on('request', (req) => {
      if (req.method() === 'GET' && req.url().includes(`/api/billing/${bookingRef}`)) {
        billReloadCount += 1;
      }
    });
    await dPage.route(`**/api/billing/${bookingRef}/collect`, async (route) => {
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'AMOUNT_CHANGED', code: 'AMOUNT_CHANGED' })
      });
    });
    const beforeReloads = billReloadCount;
    await dPage.locator('button:has-text("確認收款 NT$"):visible').first().click();
    await dPage.waitForFunction(() => document.body.innerText.includes('已自動重新整理帳單'), { timeout: 5000 });
    await dPage.waitForTimeout(400);
    assert.ok(billReloadCount > beforeReloads, '409 AMOUNT_CHANGED should trigger onRefreshBill reload');
    await dPage.unroute(`**/api/billing/${bookingRef}/collect`);
    await dPage.locator('[data-testid="back-to-workbench-btn"]:visible').click();

    // A-5: KioskPage self-service OTA warning when today_mode.mode === 'self'
    await dPage.route('**/api/kiosk/admin/overview', async (route) => {
      const resp = await route.fetch();
      const json = await resp.json();
      json.today_mode = { ...(json.today_mode || {}), mode: 'self' };
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(json) });
    });
    await dPage.goto(`${BASE_URL}/admin/kiosk?tab=firmware`, { waitUntil: 'networkidle' });
    await dPage.locator('[data-testid="kiosk-self-service-ota-warning"]').waitFor({ state: 'visible', timeout: 10000 });
    await checkNoHorizontalOverflow(dPage, 'kiosk-desktop');
    await dPage.unroute('**/api/kiosk/admin/overview');

    // A-5: ShopAdminPage verify double-click idempotency
    const verifyPayloads = [];
    await dPage.route(`**/api/shop/admin/orders/${shopOrder.id}/verify-payment`, async (route) => {
      verifyPayloads.push(route.request().postDataJSON());
      await new Promise((r) => setTimeout(r, 350));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, message: 'ok' })
      });
    });
    await dPage.goto(`${BASE_URL}/admin/shop`, { waitUntil: 'networkidle' });
    const verifyBtn = dPage.locator(`[data-testid="shop-verify-btn-${shopOrder.id}"]`);
    await verifyBtn.waitFor({ state: 'visible', timeout: 10000 });
    await verifyBtn.click();
    const confirmBtn = dPage.locator('[data-testid="shop-verify-confirm-btn"]');
    await confirmBtn.waitFor({ state: 'visible', timeout: 5000 });
    await confirmBtn.click();
    // Attempt immediate duplicate DOM click while request is in flight (button should be disabled)
    const wasDisabledInFlight = await confirmBtn.isDisabled().catch(() => true);
    await dPage.evaluate(() => {
      document.querySelector('[data-testid="shop-verify-confirm-btn"]')?.click();
    });
    await dPage.waitForTimeout(500);
    assert.equal(wasDisabledInFlight, true, 'shop-verify-confirm-btn must be disabled while submitting');
    assert.equal(verifyPayloads.length, 1, `Expected 1 verify-payment request on double-click, got ${verifyPayloads.length}`);
    assert.ok(verifyPayloads[0]?.client_batch_id, 'verify-payment must send client_batch_id');
    await checkNoHorizontalOverflow(dPage, 'shop-admin-desktop');
    await dPage.unroute(`**/api/shop/admin/orders/${shopOrder.id}/verify-payment`);

    // A-5: Customer ShopPage SOLD_OUT badge & disabled button
    await dPage.goto(`${BASE_URL}/shop`, { waitUntil: 'networkidle' });
    const soldOutCard = dPage.locator(`div:has-text("R81已售完商品_${runId}")`).first();
    await soldOutCard.waitFor({ state: 'visible', timeout: 10000 });
    assert.ok((await dPage.locator('text=已售完').count()) >= 1, 'ShopPage should display 已售完 badge for SOLD_OUT visibility_status');
    const addBtn = dPage.locator(`button[aria-label="加入 R81已售完商品_${runId}"]`);
    assert.equal(await addBtn.isDisabled(), true, 'SOLD_OUT product add button must be disabled');
    await checkNoHorizontalOverflow(dPage, 'shop-customer-desktop');

    await dCtx.close();

    // === 2. Mobile 375x812 zero horizontal overflow check ===
    const mCtx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const mPage = await mCtx.newPage();
    await mPage.goto(`${BASE_URL}/shop`, { waitUntil: 'networkidle' });
    await checkNoHorizontalOverflow(mPage, 'shop-customer-mobile');
    await loginAdmin(mPage, adminPass);
    await mPage.goto(`${BASE_URL}/admin/kiosk?tab=firmware`, { waitUntil: 'networkidle' });
    await checkNoHorizontalOverflow(mPage, 'kiosk-mobile');
    await mPage.goto(`${BASE_URL}/admin/shop`, { waitUntil: 'networkidle' });
    await checkNoHorizontalOverflow(mPage, 'shop-admin-mobile');
    await mCtx.close();

    console.log('--- Round 1-A (R81) P0 Regression E2E PASSED ---');
  } finally {
    await browser.close().catch(() => {});
    if (shopOrder?.id) await prisma.productOrder.delete({ where: { id: shopOrder.id } }).catch(() => {});
    if (soldOutProduct?.id) await prisma.product.delete({ where: { id: soldOutProduct.id } }).catch(() => {});
    await prisma.payment.deleteMany({ where: { booking_ref: bookingRef } }).catch(() => {});
    await prisma.bookingPerson.deleteMany({ where: { booking_ref: bookingRef } }).catch(() => {});
    await prisma.reservation.deleteMany({ where: { booking_ref: bookingRef } }).catch(() => {});
    if (createdSession && session?.id) await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    if (customer?.id) await prisma.user.delete({ where: { id: customer.id } }).catch(() => {});
    if (adminUser?.id) await prisma.adminUser.delete({ where: { id: adminUser.id } }).catch(() => {});
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
