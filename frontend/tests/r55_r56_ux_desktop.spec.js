import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dotenv = require('../../backend/node_modules/dotenv/lib/main.js');
dotenv.config({ path: path.resolve(__dirname, '../../backend/.env') });
const jwt = require('../../backend/node_modules/jsonwebtoken');
const { PrismaClient } = require('../../backend/node_modules/@prisma/client/index.js');
const { ensureFreshDbSeeded, cleanOperationalData } = await import('./helpers/seedFreshDb.js');
const { toTaipeiDateString, dateOnly } = await import('../../shared/time.js');

const testDbUrl =
  process.env.TEST_DATABASE_URL ||
  'postgresql://user:password@localhost:5432/booking_db_test?schema=public';
const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl.trim() } } });

const BASE_URL = process.env.BASE_URL || 'http://localhost:5173';
const HEADLESS = process.env.HEADLESS !== 'false';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD?.trim();
if (!process.env.JWT_SECRET?.trim() || !ADMIN_PASSWORD) {
  console.error('請設定 JWT_SECRET 與 ADMIN_PASSWORD 環境變數');
  process.exit(1);
}
const JWT_SECRET = process.env.JWT_SECRET.trim();

function addDaysYmd(ymd, days) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

async function assertNoMobileHorizontalOverflow(page, label) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  assert.ok(
    overflow.scrollWidth <= overflow.clientWidth + 1,
    `[${label}] Mobile overflow detected: scrollWidth=${overflow.scrollWidth}, clientWidth=${overflow.clientWidth}`
  );
}

async function run() {
  console.log('--- Starting R55-R56 UX & Desktop RWD Playwright Test ---');
  assert.ok(JWT_SECRET.length >= 32, 'JWT_SECRET must be set (>=32 chars)');
  await ensureFreshDbSeeded(prisma);
  await cleanOperationalData(prisma);

  const runId = Date.now().toString().slice(-6);
  const todayStr = toTaipeiDateString(new Date());
  const d1Str = addDaysYmd(todayStr, 1);
  const d1Date = dateOnly(d1Str);
  const [, d1M, d1D] = d1Str.split('-').map(Number);

  const createdSessionIds = [];
  let customer = null;
  let browser = null;

  try {
    // Ensure sessions exist for tomorrow (d1Str)
    const s1 = await prisma.session.upsert({
      where: { session_date_start_time: { session_date: d1Date, start_time: '14:00' } },
      update: { closed_at: null, max_capacity: 12 },
      create: {
        session_date: d1Date,
        start_time: '14:00',
        end_time: '15:00',
        max_capacity: 12,
      },
    });
    const s2 = await prisma.session.upsert({
      where: { session_date_start_time: { session_date: d1Date, start_time: '15:00' } },
      update: { closed_at: null, max_capacity: 12 },
      create: {
        session_date: d1Date,
        start_time: '15:00',
        end_time: '16:00',
        max_capacity: 12,
      },
    });
    void s1;
    void s2;

    customer = await prisma.user.create({
      data: {
        line_user_id: `r56_ux_${runId}`,
        name: `R56顧客_${runId}`,
        phone: `0912${runId}`,
      },
    });

    const customerToken = jwt.sign(
      { id: customer.id, typ: 'customer', line_user_id: customer.line_user_id, role: 'customer', name: customer.name },
      JWT_SECRET,
      { expiresIn: '2h' }
    );

    browser = await chromium.launch({ headless: HEADLESS });

    // ------------------------------------------------------------------
    // 1. Desktop (1440x900) Guest Home + Preview
    // ------------------------------------------------------------------
    const guestDesktopCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const gdPage = await guestDesktopCtx.newPage();

    await gdPage.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    await gdPage.getByText('營業模式說明').waitFor({ state: 'visible', timeout: 8000 });
    await gdPage.getByText('半自助日（預付掃碼入場）').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await gdPage.getByRole('button', { name: '先看看空位' }).count(), 1, 'Home desktop must render single 先看看空位 CTA');

    await gdPage.goto(`${BASE_URL}/preview`, { waitUntil: 'networkidle' });
    await gdPage.getByText(`${todayStr} 時段空位一覽`).waitFor({ state: 'visible', timeout: 8000 });
    assert.equal(
      await gdPage.locator('[data-testid="preview-scroll-to-slots-button"]').count(),
      0,
      'Preview desktop must not mount mobile scroll-to-slots button'
    );
    await guestDesktopCtx.close();
    console.log('1. Desktop Guest Home & Preview verified.');

    // ------------------------------------------------------------------
    // 2. Desktop (1440x900) vs Mobile (375x812) Single-DOM & Overflow Check
    // ------------------------------------------------------------------
    const custDesktopCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await custDesktopCtx.addInitScript((tok) => {
      try {
        sessionStorage.setItem('shiguang_auth_token', tok);
      } catch {}
    }, customerToken);
    const cdPage = await custDesktopCtx.newPage();
    await cdPage.goto(`${BASE_URL}/booking?date=${d1Str}`, { waitUntil: 'networkidle' });

    assert.equal(await cdPage.locator('nav[aria-label="主導覽"]').count(), 1, 'Desktop /booking must show top nav');
    assert.equal(await cdPage.locator('nav[aria-label="底部分頁導覽"]').count(), 0, 'Desktop /booking must NOT mount BottomTabBar');

    // Select 14:00 slot and verify single Next button in DOM
    await cdPage.getByRole('button', { name: /14:00 到 15:00/ }).click();
    assert.equal(await cdPage.locator('button:has-text("下一步")').count(), 1, 'Desktop Booking Step 1 must have single 下一步 CTA');

    await cdPage.goto(`${BASE_URL}/shop`, { waitUntil: 'networkidle' });
    await cdPage.getByText('預購購物車').waitFor({ state: 'visible', timeout: 8000 });
    await cdPage.goto(`${BASE_URL}/history`, { waitUntil: 'networkidle' });
    await cdPage.getByRole('tab', { name: '手作預約' }).waitFor({ state: 'visible', timeout: 8000 });
    await custDesktopCtx.close();
    console.log('2. Desktop Customer Single-DOM Booking/Shop/History verified.');

    const custMobileCtx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const cmPage = await custMobileCtx.newPage();

    await cmPage.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    await assertNoMobileHorizontalOverflow(cmPage, 'Mobile Home');
    await cmPage.goto(`${BASE_URL}/preview`, { waitUntil: 'networkidle' });
    assert.equal(await cmPage.locator('[data-testid="preview-scroll-to-slots-button"]').count(), 1);
    await assertNoMobileHorizontalOverflow(cmPage, 'Mobile Preview');

    await cmPage.evaluate((tok) => {
      sessionStorage.setItem('shiguang_auth_token', tok);
    }, customerToken);
    await custMobileCtx.addInitScript((tok) => {
      try {
        sessionStorage.setItem('shiguang_auth_token', tok);
      } catch {}
    }, customerToken);
    await cmPage.goto(`${BASE_URL}/booking?date=${d1Str}`, { waitUntil: 'networkidle' });
    assert.equal(await cmPage.locator('nav[aria-label="底部分頁導覽"]').count(), 1, 'Mobile /booking must mount BottomTabBar');
    assert.equal(await cmPage.locator('nav[aria-label="主導覽"]').count(), 0, 'Mobile /booking must NOT mount desktop top nav');
    await cmPage.getByRole('button', { name: /14:00 到 15:00/ }).click();
    assert.equal(await cmPage.locator('button:has-text("下一步")').count(), 1, 'Mobile Booking Step 1 must have single 下一步 CTA');
    await assertNoMobileHorizontalOverflow(cmPage, 'Mobile Booking');

    await cmPage.goto(`${BASE_URL}/shop`, { waitUntil: 'networkidle' });
    await assertNoMobileHorizontalOverflow(cmPage, 'Mobile Shop');
    await cmPage.goto(`${BASE_URL}/history`, { waitUntil: 'networkidle' });
    await assertNoMobileHorizontalOverflow(cmPage, 'Mobile History');
    await custMobileCtx.close();
    console.log('3. Mobile Customer Single-DOM & zero overflow verified.');

    // ------------------------------------------------------------------
    // 3. Admin Desktop (1440x900) Landing, Seating Active List, Settings Anchor Nav, Kiosk Tabs
    // ------------------------------------------------------------------
    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const aPage = await adminCtx.newPage();
    await aPage.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await aPage.locator('input[type="password"]').fill(ADMIN_PASSWORD);
    await aPage.click('button[type="submit"]');
    await aPage.waitForURL((u) => u.pathname.includes('/admin/seating'), { timeout: 10000 });
    await aPage.waitForLoadState('networkidle');

    await aPage.locator('[data-testid="seating-active-tables-list"]').waitFor({ state: 'visible', timeout: 8000 });

    await aPage.goto(`${BASE_URL}/admin/settings`, { waitUntil: 'networkidle' });
    await aPage.locator('[data-testid="settings-anchor-nav"]').waitFor({ state: 'visible', timeout: 8000 });

    await aPage.goto(`${BASE_URL}/admin/kiosk`, { waitUntil: 'networkidle' });
    await aPage.locator('[data-testid="kiosk-admin-tabs"]').waitFor({ state: 'visible', timeout: 8000 });
    await aPage.getByRole('tab', { name: '待機輪播' }).click();
    await aPage.locator('[data-testid="kiosk-carousel-section"]').waitFor({ state: 'visible', timeout: 5000 });
    await aPage.getByRole('tab', { name: 'OTA 韌體' }).click();
    await aPage.locator('[data-testid="kiosk-firmware-section"]').waitFor({ state: 'visible', timeout: 5000 });
    await aPage.getByRole('tab', { name: '異常與紀錄' }).click();
    await aPage.locator('[data-testid="kiosk-alerts-section"]').waitFor({ state: 'visible', timeout: 5000 });

    // Confirm date variable referenced cleanly for future extension (d1M/d1D)
    assert.ok(d1M >= 1 && d1D >= 1);

    await adminCtx.close();
    console.log('4. Admin Desktop landing, Seating active list, Settings nav & Kiosk tabs verified.');
    console.log('✅ R55-R56 UX & Desktop RWD Playwright Test PASSED!');
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (createdSessionIds.length > 0) {
      await prisma.session.deleteMany({ where: { id: { in: createdSessionIds } } }).catch(() => {});
    }
    if (customer) {
      await prisma.user.delete({ where: { id: customer.id } }).catch(() => {});
    }
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error('❌ R55-R56 UX & Desktop RWD Playwright Test Failed:', err);
  process.exit(1);
});
