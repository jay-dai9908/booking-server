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
const { signSelfWorkToken } = await import('../../../backend/src/services/selfService/workToken.js');

const testDbUrl =
  process.env.TEST_DATABASE_URL ||
  'postgresql://user:password@localhost:5432/booking_db_r70_verify_test?schema=public';
const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl.trim() } } });

const BASE_URL = process.env.BASE_URL || 'http://localhost:5183';
const HEADLESS = process.env.HEADLESS !== 'false';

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
  console.log('--- Starting Round 70 Self Works Playwright E2E ---');
  const runId = Date.now().toString().slice(-6);
  const adminPass = `R70Admin_${runId}!`;
  const todayStr = toTaipeiDateString(new Date());
  const todayDate = dateOnly(todayStr);
  const bookingRef = `R70E2E-${runId}`;
  const custLineId = `U_r70_e2e_${runId}`;
  const origGlobal = await prisma.globalSetting.findUnique({ where: { id: 1 } });

  let adminUser = null;
  let custUser = null;
  let session = null;
  let targetMethod = null;
  let origMethodSnapshot = null;

  const launchOptions = { headless: HEADLESS };
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) {
    launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  }
  const browser = await chromium.launch(launchOptions);

  try {
    adminUser = await prisma.adminUser.create({
      data: {
        name: `R70管理員_${runId}`,
        password: adminPass,
        role: 'super_admin',
        permissions: ['all'],
        is_active: true
      }
    });
    custUser = await prisma.user.create({
      data: {
        line_user_id: custLineId,
        name: '林測試',
        phone: `0977${runId}`,
        is_staff_account: false
      }
    });
    session = await prisma.session.upsert({
      where: { session_date_start_time: { session_date: todayDate, start_time: '15:00' } },
      update: {},
      create: { session_date: todayDate, start_time: '15:00', end_time: '16:00', max_capacity: 10 }
    });
    await prisma.reservation.create({
      data: {
        booking_ref: bookingRef,
        session_id: session.id,
        user_id: custUser.id,
        pax: 1,
        status: 'confirmed',
        is_self_service: true,
        assigned_seats: ['B1-1']
      }
    });

    const scopedToken = signSelfWorkToken(bookingRef, todayStr);

    // 1. Customer external browser (NO login cookie/JWT) uploads iron & storage works
    const custCtx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const custPage = await custCtx.newPage();
    custPage.on('pageerror', (err) => console.error('[R70 CUST PAGEERROR]', err));

    await custPage.goto(`${BASE_URL}/self-work/${bookingRef}?tab=iron&t=${encodeURIComponent(scopedToken)}`, {
      waitUntil: 'networkidle'
    });

    const extHref = await custPage.locator('[data-testid="open-external-browser-link"]').getAttribute('href');
    assert.ok(extHref?.includes('openExternalBrowser=1'), 'Must include openExternalBrowser=1 fallback link');
    assert.ok(extHref?.includes('t='), 'External browser link must preserve scoped token');

    await custPage.locator('[data-testid="iron-method-btn-fine_glitter"]').waitFor({ state: 'visible', timeout: 10000 });
    await custPage.locator('[data-testid="iron-method-btn-fine_glitter"]').click();
    await custPage.locator('[data-testid="self-work-note-input"]').fill('雙面細閃測試');
    await custPage.locator('[data-testid="self-work-name-input"]').fill('林測試');
    await custPage.locator('[data-testid="self-work-phone-input"]').fill(`0977${runId}`);
    await custPage.locator('[data-testid="self-work-submit-btn"]').click();
    await custPage.locator('[data-testid="self-work-feedback"]').waitFor({ state: 'visible', timeout: 10000 });
    await checkNoHorizontalOverflow(custPage, 'customer-mobile-375-iron');

    // Switch to storage tab & submit
    await custPage.locator('[data-testid="self-work-tab-storage"]').click();
    await custPage.locator('[data-testid="self-work-form-storage"]').waitFor({ state: 'visible', timeout: 10000 });
    await custPage.locator('[data-testid="self-work-note-input"]').fill('未完成存版測試');
    await custPage.locator('[data-testid="self-work-submit-btn"]').click();
    await custPage.locator('[data-testid="self-work-feedback"]').waitFor({ state: 'visible', timeout: 10000 });
    await checkNoHorizontalOverflow(custPage, 'customer-mobile-375-storage');
    await custCtx.close();

    // 2. Admin /admin/self-works: 5 collapsible sections, mark done, retention settings
    const admCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const admPage = await admCtx.newPage();
    admPage.on('pageerror', (err) => console.error('[R70 ADMIN PAGEERROR]', err));

    await admPage.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await admPage.locator('input[type="password"]').fill(adminPass);
    await admPage.locator('button[type="submit"]').click();
    await admPage.waitForURL((url) => url.pathname.includes('/admin/') && !url.pathname.includes('/admin/login'), { timeout: 15000 });
    await admPage.goto(`${BASE_URL}/admin/self-works`, { waitUntil: 'networkidle' });

    // Section 1 default open and URL stays on /admin/self-works
    await admPage.locator('text=雙面細閃測試').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(new URL(admPage.url()).pathname, '/admin/self-works', 'Must stay on /admin/self-works and not bounce to /admin/seating');
    await checkNoHorizontalOverflow(admPage, 'admin-desktop-1440');

    // Mark iron work as done
    await admPage.locator('[data-testid^="admin-work-mark-done-"]').first().click();
    await admPage.locator('[data-testid="admin-self-works-feedback"]').waitFor({ state: 'visible', timeout: 10000 });

    // Expand sections 2, 3, 4, 5
    await admPage.locator('[data-testid="sec-storage-toggle"]').click();
    await admPage.locator('text=未完成存版測試').waitFor({ state: 'visible', timeout: 10000 });

    await admPage.locator('[data-testid="sec-methods-toggle"]').click();
    await admPage.locator('[data-testid="new-iron-method-name"]').waitFor({ state: 'visible', timeout: 10000 });

    // Inline edit an ironing method option and verify persistence + overflow
    targetMethod =
      (await prisma.ironingMethodOption.findFirst({ where: { code: 'towel_bath' } })) ||
      (await prisma.ironingMethodOption.findFirst({ orderBy: { id: 'asc' } }));
    assert.ok(targetMethod, 'Must have at least one ironing method option to edit');
    origMethodSnapshot = {
      name: targetMethod.name,
      extra_price: targetMethod.extra_price,
      sort_order: targetMethod.sort_order,
      is_popular: targetMethod.is_popular
    };

    await admPage.locator(`[data-testid="edit-iron-method-${targetMethod.id}"]`).click();
    await admPage.locator(`[data-testid="edit-iron-method-name-${targetMethod.id}"]`).waitFor({ state: 'visible', timeout: 10000 });
    await checkNoHorizontalOverflow(admPage, 'admin-desktop-1440-edit-method');

    await admPage.locator(`[data-testid="edit-iron-method-name-${targetMethod.id}"]`).fill('澡巾特調燙');
    await admPage.locator(`[data-testid="edit-iron-method-price-${targetMethod.id}"]`).fill('25');
    await admPage.locator(`[data-testid="edit-iron-method-sort-${targetMethod.id}"]`).fill('15');
    await admPage.locator(`[data-testid="edit-iron-method-popular-${targetMethod.id}"]`).check();

    await admPage.setViewportSize({ width: 375, height: 812 });
    await admPage.waitForTimeout(200);
    await checkNoHorizontalOverflow(admPage, 'admin-mobile-375-edit-method');
    await admPage.setViewportSize({ width: 1440, height: 900 });
    await admPage.waitForTimeout(200);

    await admPage.locator(`[data-testid="save-iron-method-${targetMethod.id}"]`).click();
    await admPage.locator('[data-testid="admin-self-works-feedback"]').filter({ hasText: '已更新燙法' }).waitFor({ state: 'visible', timeout: 10000 });

    const editedRow = admPage.locator(`[data-testid="iron-method-row-${targetMethod.id}"]`);
    await editedRow.filter({ hasText: '澡巾特調燙' }).waitFor({ state: 'visible', timeout: 10000 });
    const rowText = await editedRow.innerText();
    assert.ok(rowText.includes('澡巾特調燙'), `Expected updated name, got: ${rowText}`);
    assert.ok(rowText.includes('+NT$25'), `Expected updated price +NT$25, got: ${rowText}`);
    assert.ok(rowText.includes('熱門'), `Expected popular badge, got: ${rowText}`);

    // Reload and verify persistence + both viewports overflow
    await admPage.reload({ waitUntil: 'networkidle' });
    assert.equal(new URL(admPage.url()).pathname, '/admin/self-works', 'Must stay on /admin/self-works after reload');
    await admPage.locator('[data-testid="sec-methods-toggle"]').click();
    const persistedRow = admPage.locator(`[data-testid="iron-method-row-${targetMethod.id}"]`);
    await persistedRow.filter({ hasText: '澡巾特調燙' }).waitFor({ state: 'visible', timeout: 10000 });
    const persistedText = await persistedRow.innerText();
    assert.ok(persistedText.includes('澡巾特調燙'), `Expected persisted name, got: ${persistedText}`);
    assert.ok(persistedText.includes('+NT$25'), `Expected persisted price +NT$25, got: ${persistedText}`);
    assert.ok(persistedText.includes('熱門'), `Expected persisted popular badge, got: ${persistedText}`);
    await checkNoHorizontalOverflow(admPage, 'admin-desktop-1440-after-edit-reload');

    await admPage.setViewportSize({ width: 375, height: 812 });
    await admPage.waitForTimeout(200);
    await checkNoHorizontalOverflow(admPage, 'admin-mobile-375-after-edit-reload');
    await admPage.setViewportSize({ width: 1440, height: 900 });
    await admPage.waitForTimeout(200);

    await admPage.locator('[data-testid="sec-retention-toggle"]').click();
    await admPage.locator('[data-testid="iron-retention-days-input"]').fill('10');
    await admPage.locator('[data-testid="storage-retention-days-input"]').fill('45');
    await admPage.locator('[data-testid="save-retention-btn"]').click();
    await admPage.locator('text=圖片保存天數設定已儲存').waitFor({ state: 'visible', timeout: 10000 });

    // Mobile overflow check on admin page
    await admPage.setViewportSize({ width: 375, height: 812 });
    await admPage.waitForTimeout(300);
    await checkNoHorizontalOverflow(admPage, 'admin-mobile-375');
    await admCtx.close();

    console.log('--- Round 70 Self Works Playwright E2E PASSED ---');
  } finally {
    await browser.close().catch(() => {});
    await prisma.selfServiceWork.deleteMany({ where: { booking_ref: bookingRef } }).catch(() => {});
    await prisma.reservation.deleteMany({ where: { booking_ref: bookingRef } }).catch(() => {});
    if (session?.id) await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    if (custUser?.id) await prisma.user.delete({ where: { id: custUser.id } }).catch(() => {});
    if (adminUser?.id) await prisma.adminUser.delete({ where: { id: adminUser.id } }).catch(() => {});
    if (targetMethod?.id && origMethodSnapshot) {
      await prisma.ironingMethodOption.update({
        where: { id: targetMethod.id },
        data: origMethodSnapshot
      }).catch(() => {});
    }
    if (origGlobal) {
      await prisma.globalSetting.update({
        where: { id: 1 },
        data: {
          self_work_iron_retention_days: origGlobal.self_work_iron_retention_days ?? 14,
          self_work_storage_retention_days: origGlobal.self_work_storage_retention_days ?? 30
        }
      }).catch(() => {});
    }
    await prisma.$disconnect().catch(() => {});
  }
}

run().catch((err) => {
  console.error('Round 70 E2E FAILED:', err);
  process.exit(1);
});
