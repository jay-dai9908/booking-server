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
const { ensureFreshDbSeeded, cleanOperationalData } = await import('../helpers/seedFreshDb.js');
const { toTaipeiDateString, dateOnly } = await import('../../../shared/time.js');

const testDbUrl =
  process.env.TEST_DATABASE_URL ||
  'postgresql://user:password@localhost:5432/booking_db_test?schema=public';
const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl.trim() } } });

const BASE_URL = process.env.BASE_URL || 'http://localhost:5173';
const API_BASE_URL =
  process.env.API_BASE_URL ||
  (BASE_URL.includes(':5173') ? 'http://localhost:3001/api' : `${BASE_URL}/api`);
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
  await page.waitForURL((url) => url.pathname.includes('/admin/') && !url.pathname.includes('/login'), { timeout: 15000 });
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(250);
}

async function assertNoHorizontalOverflow(page, label) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  assert.ok(overflow <= 2, `${label}: horizontal overflow detected (${overflow}px)`);
}

async function run() {
  console.log(`--- Starting Round 68 Batch Self-Service Hourly E2E (${BASE_URL}) ---`);
  await ensureFreshDbSeeded(prisma);
  await cleanOperationalData(prisma);

  const TS = Date.now();
  const todayStr = toTaipeiDateString(new Date());
  const d1Str = addDaysYmd(todayStr, 4);
  const d2Str = addDaysYmd(todayStr, 5);
  const [, d1Month, d1Day] = d1Str.split('-').map(Number);

  const createdSessionIds = [];
  let customer = null;
  let browser = null;

  try {
    for (const dStr of [d1Str, d2Str]) {
      const dObj = dateOnly(dStr);
      await prisma.dailySetting.deleteMany({ where: { date: dObj } });
      for (const h of [14, 15, 16]) {
        const start_time = `${String(h).padStart(2, '0')}:00`;
        const end_time = `${String(h + 1).padStart(2, '0')}:00`;
        const existing = await prisma.session.findUnique({
          where: { session_date_start_time: { session_date: dObj, start_time } }
        });
        if (!existing) {
          const s = await prisma.session.create({
            data: { session_date: dObj, start_time, end_time, max_capacity: 16 }
          });
          createdSessionIds.push(s.id);
        } else if (existing.closed_at) {
          await prisma.session.update({ where: { id: existing.id }, data: { closed_at: null, closed_by: null } });
        }
      }
    }

    customer = await prisma.user.create({
      data: {
        line_user_id: `r68_e2e_${TS}`,
        name: 'R68 Customer',
        phone: `0968${String(TS).slice(-6)}`
      }
    });
    const customerToken = jwt.sign(
      { id: customer.id, typ: 'customer', line_user_id: customer.line_user_id, role: 'customer', name: customer.name },
      JWT_SECRET,
      { expiresIn: '2h' }
    );

    const launchOptions = { headless: HEADLESS };
    if (process.env.PLAYWRIGHT_CHROMIUM_PATH) {
      launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
    }
    browser = await chromium.launch(launchOptions);

    // 1. Admin /admin/sessions: batch range update -> self-service with self_allow_hourly = true
    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const adminPage = await adminCtx.newPage();
    await adminLogin(adminPage);

    await adminPage.goto(`${BASE_URL}/admin/sessions`, { waitUntil: 'networkidle' });

    // Verify single-day helper text changed to "可只預約幾個小時"
    await adminPage.getByTestId('day-type-opt-self').click();
    await adminPage.getByTestId('daily-self-allow-hourly-toggle').waitFor({ state: 'visible', timeout: 8000 });
    const singleDayPanelText = await adminPage.locator('body').innerText();
    assert.ok(singleDayPanelText.includes('可只預約幾個小時'), 'Single-day hourly hint should be 可只預約幾個小時');
    assert.equal(singleDayPanelText.includes('前期先不開放'), false, 'Legacy hint 前期先不開放 must be removed');

    // Switch batch mode to range
    await adminPage.locator('button:has-text("自訂起訖日期")').click();
    const batchForm = adminPage.locator('form:has([data-testid="batch-day-type-select"])');
    const dateInputs = batchForm.locator('input[type="date"]');
    await dateInputs.nth(0).fill(d1Str);
    await dateInputs.nth(1).fill(d2Str);

    await adminPage.getByTestId('batch-day-type-select').selectOption('self');

    const batchHourlyToggle = adminPage.getByTestId('batch-self-allow-hourly-toggle');
    await batchHourlyToggle.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await batchHourlyToggle.isChecked(), false, 'batch-self-allow-hourly-toggle must default to unchecked');

    await batchHourlyToggle.check();
    assert.equal(await batchHourlyToggle.isChecked(), true);

    await assertNoHorizontalOverflow(adminPage, 'Admin /admin/sessions batch self hourly 1440x900');

    // Open confirm modal and verify summary includes 計時：開放
    await batchForm.locator('button[type="submit"]').click();
    const confirmModal = adminPage.getByTestId('batch-confirm-modal');
    await confirmModal.waitFor({ state: 'visible', timeout: 8000 });
    const modalText = await confirmModal.innerText();
    assert.ok(modalText.includes('計時：開放'), `Confirm modal must show 計時：開放, got: ${modalText}`);

    const [batchRes] = await Promise.all([
      adminPage.waitForResponse(
        (res) => res.url().includes('/api/daily-settings/batch') && res.request().method() === 'POST',
        { timeout: 10000 }
      ),
      adminPage.getByTestId('batch-confirm-submit-btn').click()
    ]);
    assert.equal(batchRes.status(), 200, `Batch update API failed with ${batchRes.status()}`);
    await confirmModal.waitFor({ state: 'hidden', timeout: 8000 });

    // Verify both dates via API return is_self_service === true and self_allow_hourly === true
    for (const dStr of [d1Str, d2Str]) {
      const dsRes = await adminPage.request.get(`${API_BASE_URL}/daily-settings?date=${dStr}`);
      assert.equal(dsRes.status(), 200);
      const dsJson = await dsRes.json();
      assert.equal(dsJson.is_self_service, true, `${dStr} should be self-service`);
      assert.equal(dsJson.self_allow_hourly, true, `${dStr} should have self_allow_hourly === true`);
    }

    await adminCtx.close();

    // 2. Customer /booking on both Mobile (375x812) and Desktop (1440x900)
    for (const vp of [
      { name: 'mobile', width: 375, height: 812 },
      { name: 'desktop', width: 1440, height: 900 }
    ]) {
      const custCtx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      await custCtx.addInitScript((tok) => {
        try {
          sessionStorage.setItem('shiguang_auth_token', tok);
          sessionStorage.removeItem('shiguang_booking_draft');
        } catch {}
      }, customerToken);
      const custPage = await custCtx.newPage();

      await custPage.goto(`${BASE_URL}/booking`, { waitUntil: 'networkidle' });
      const dayBtn = custPage.locator(`button[aria-label*="${d1Month} 月 ${d1Day} 日"]`).first();
      await dayBtn.waitFor({ state: 'visible', timeout: 10000 });
      await dayBtn.click();

      await custPage.getByTestId('self-service-info-card').waitFor({ state: 'visible', timeout: 8000 });

      const timedCard = custPage.locator('[role="radio"]:has-text("計時")').first();
      await timedCard.waitFor({ state: 'visible', timeout: 8000 });
      assert.notEqual(
        await timedCard.getAttribute('aria-disabled'),
        'true',
        `[${vp.name}] Timed plan card should be enabled`
      );
      await timedCard.click();
      assert.equal(
        await timedCard.getAttribute('aria-checked'),
        'true',
        `[${vp.name}] Timed plan card should become checked`
      );

      // Select two consecutive 1-hour slots: 14:00 and 15:00 -> 14:00 到 16:00 · 2 小時
      const slot14 = custPage.locator('button[aria-label^="14:00 到"]').first();
      const slot15 = custPage.locator('button[aria-label^="15:00 到"]').first();
      await slot14.waitFor({ state: 'visible', timeout: 8000 });
      await slot14.click();
      await slot15.click();

      await custPage.locator('text=14:00 到 16:00 · 2 小時').waitFor({ state: 'visible', timeout: 8000 });
      const nextBtn = custPage.locator('button:has-text("下一步")').first();
      assert.equal(await nextBtn.isEnabled(), true, `[${vp.name}] Next button should be enabled`);
      await assertNoHorizontalOverflow(custPage, `[${vp.name}] /booking self hourly`);

      await custCtx.close();
    }

    console.log('Round 68 Playwright E2E PASSED!');
  } finally {
    if (browser) await browser.close().catch(() => {});
    for (const dStr of [d1Str, d2Str]) {
      await prisma.dailySetting.deleteMany({ where: { date: dateOnly(dStr) } }).catch(() => {});
    }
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
  console.error(err);
  process.exit(1);
});
