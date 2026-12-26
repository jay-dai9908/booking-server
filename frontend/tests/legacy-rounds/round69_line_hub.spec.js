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
  'postgresql://user:password@localhost:5432/booking_db_r69_verify_test?schema=public';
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
  console.log('--- Starting Round 69 LINE Hub Playwright E2E ---');
  const runId = Date.now().toString().slice(-6);
  const adminPass = `R69Admin_${runId}!`;
  const custLineId = `U_r69_e2e_${runId}`;
  const origGlobal = await prisma.globalSetting.findUnique({ where: { id: 1 } });

  let adminUser = null;
  let custUser = null;
  let conv = null;

  const launchOptions = { headless: HEADLESS };
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) {
    launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  }
  const browser = await chromium.launch(launchOptions);

  try {
    adminUser = await prisma.adminUser.create({
      data: {
        name: `R69管理員_${runId}`,
        password: adminPass,
        role: 'super_admin',
        permissions: ['all'],
        is_active: true
      }
    });

    custUser = await prisma.user.create({
      data: {
        line_user_id: custLineId,
        name: `R69測試客_${runId}`,
        phone: `0988${runId}`,
        is_staff_account: false
      }
    });

    conv = await prisma.lineConversation.create({
      data: {
        line_user_id: custLineId,
        user_id: custUser.id,
        display_name: `R69LINE_${runId}`,
        is_following: true,
        last_message_at: new Date(),
        last_message_preview: '請問週末可預約嗎？',
        unread_count: 1
      }
    });

    await prisma.lineMessageLog.createMany({
      data: [
        {
          conversation_id: conv.id,
          line_user_id: custLineId,
          user_id: custUser.id,
          direction: 'inbound',
          event_type: 'webhook_text',
          message_type: 'text',
          content: '請問週末可預約嗎？',
          status: 'delivered'
        },
        {
          conversation_id: conv.id,
          line_user_id: custLineId,
          user_id: custUser.id,
          direction: 'outbound',
          event_type: 'booking_confirmed',
          message_type: 'flex',
          title: '預約確認',
          content: '測試發送失敗訊息',
          status: 'failed',
          delivery_mode: 'push',
          error_message: 'LINE Token 測試無效 (401)'
        },
        {
          conversation_id: conv.id,
          line_user_id: custLineId,
          user_id: custUser.id,
          direction: 'outbound',
          event_type: 'booking_cancelled',
          message_type: 'flex',
          title: '員工略過測試',
          content: '員工帳號略過自動通知',
          status: 'skipped_staff',
          delivery_mode: 'push'
        }
      ]
    });

    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.on('pageerror', (err) => console.error('[R69 PAGEERROR]', err));

    await page.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await page.locator('input[type="password"]').fill(adminPass);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL((url) => url.pathname.includes('/admin/') && !url.pathname.includes('/admin/login'), { timeout: 15000 });
    await page.waitForLoadState('networkidle');

    // Navigate via sidebar link to /admin/line
    const navLink = page.locator('aside a[href="/admin/line"]');
    await navLink.waitFor({ state: 'visible', timeout: 10000 });
    await navLink.click();
    await page.waitForURL('**/admin/line*', { timeout: 10000 });
    await page.locator('[data-testid="line-panel-inbox"]').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(new URL(page.url()).pathname, '/admin/line', 'Must stay on /admin/line and not bounce to /admin/seating');

    // Select conversation and verify unread cleared & desktop zero overflow
    const convItem = page.locator(`[data-testid="line-conv-item-${conv.id}"]`);
    await convItem.waitFor({ state: 'visible', timeout: 10000 });
    await convItem.click();
    await page.locator('[data-testid="line-reply-mode-badge"]').waitFor({ state: 'visible', timeout: 10000 });
    await checkNoHorizontalOverflow(page, 'desktop-1440-inbox');

    // Tab 2: Logs filter + expand failed error reason
    await page.locator('[data-testid="line-tab-logs"]').click();
    await page.locator('[data-testid="line-panel-logs"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-testid="line-logs-status-select"]').selectOption('failed');
    await page.waitForTimeout(400);
    const failedRow = page.locator('[data-testid^="line-log-expand-"]').first();
    await failedRow.waitFor({ state: 'visible', timeout: 10000 });
    await failedRow.click();
    await page.locator('text=LINE Token 測試無效 (401)').waitFor({ state: 'visible', timeout: 5000 });
    await checkNoHorizontalOverflow(page, 'desktop-1440-logs');

    // Tab 3: Settings save & embedded StaffAccountsCard
    await page.locator('[data-testid="line-tab-settings"]').click();
    await page.locator('[data-testid="line-panel-settings"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-testid="staff-accounts-card"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-testid="line-retention-days-input"]').fill('21');
    await page.locator('[data-testid="line-save-settings-btn"]').click();
    await page.locator('[data-testid="line-settings-feedback"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('[data-testid="line-retention-days-input"]').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(new URL(page.url()).pathname, '/admin/line', 'Reload must stay on /admin/line');
    assert.equal(await page.locator('[data-testid="line-retention-days-input"]').inputValue(), '21');
    await checkNoHorizontalOverflow(page, 'desktop-1440-settings');

    // Mobile viewport check (375x812) across all 3 tabs
    await page.setViewportSize({ width: 375, height: 812 });
    await page.locator('[data-testid="line-tab-inbox"]').click();
    await page.waitForTimeout(300);
    await checkNoHorizontalOverflow(page, 'mobile-375-inbox');

    await page.locator('[data-testid="line-tab-logs"]').click();
    await page.waitForTimeout(300);
    await checkNoHorizontalOverflow(page, 'mobile-375-logs');

    await page.locator('[data-testid="line-tab-settings"]').click();
    await page.waitForTimeout(300);
    await checkNoHorizontalOverflow(page, 'mobile-375-settings');

    await context.close();
    console.log('--- Round 69 LINE Hub Playwright E2E PASSED ---');
  } finally {
    await browser.close().catch(() => {});
    await prisma.lineMessageLog.deleteMany({ where: { line_user_id: custLineId } }).catch(() => {});
    await prisma.lineConversation.deleteMany({ where: { line_user_id: custLineId } }).catch(() => {});
    if (custUser?.id) await prisma.user.delete({ where: { id: custUser.id } }).catch(() => {});
    if (adminUser?.id) await prisma.adminUser.delete({ where: { id: adminUser.id } }).catch(() => {});
    if (origGlobal) {
      await prisma.globalSetting.update({
        where: { id: 1 },
        data: { line_media_retention_days: origGlobal.line_media_retention_days ?? 14 }
      }).catch(() => {});
    }
    await prisma.$disconnect().catch(() => {});
  }
}

run().catch((err) => {
  console.error('Round 69 E2E FAILED:', err);
  process.exit(1);
});
