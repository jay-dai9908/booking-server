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
  'postgresql://user:password@localhost:5432/booking_db_r73_verify_test?schema=public';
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
  console.log('--- Starting Round 73 LINE Auto-Reply Playwright E2E ---');
  const runId = Date.now().toString().slice(-6);
  const adminPass = `R73Admin_${runId}!`;
  const unreadLineId = `U_r73_e2e_u_${runId}`;
  const readLineId = `U_r73_e2e_r_${runId}`;
  const customRuleName = `R73自訂規則_${runId}`;
  const editedRuleName = `R73已改規則_${runId}`;
  const origGlobal = await prisma.globalSetting.findUnique({ where: { id: 1 } });

  let adminUser = null;
  let unreadConv = null;
  let readConv = null;

  const launchOptions = { headless: HEADLESS };
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) {
    launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  }
  const browser = await chromium.launch(launchOptions);

  try {
    adminUser = await prisma.adminUser.create({
      data: {
        name: `R73E2E管理員_${runId}`,
        password: adminPass,
        role: 'super_admin',
        permissions: ['all'],
        is_active: true
      }
    });

    readConv = await prisma.lineConversation.create({
      data: {
        line_user_id: readLineId,
        display_name: `R73已讀客_${runId}`,
        is_following: true,
        last_message_at: new Date(),
        last_message_preview: '謝謝',
        unread_count: 0
      }
    });

    unreadConv = await prisma.lineConversation.create({
      data: {
        line_user_id: unreadLineId,
        display_name: `R73未讀客_${runId}`,
        is_following: true,
        last_message_at: new Date(Date.now() - 30000),
        last_message_preview: '請問能保留座位嗎',
        unread_count: 2
      }
    });

    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.on('pageerror', (err) => console.error('[R73 PAGEERROR]', err));

    await page.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await page.locator('input[type="password"]').fill(adminPass);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL((url) => url.pathname.includes('/admin/') && !url.pathname.includes('/admin/login'), {
      timeout: 15000
    });
    await page.waitForLoadState('networkidle');

    // Navigate directly to auto-replies tab
    await page.goto(`${BASE_URL}/admin/line?tab=auto-replies`, { waitUntil: 'networkidle' });
    await page.locator('[data-testid="line-panel-auto-replies"]').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(new URL(page.url()).pathname, '/admin/line');
    await checkNoHorizontalOverflow(page, 'desktop-1440-auto-replies-initial');

    // 1. Seed 6 default rules
    await page.locator('[data-testid="seed-default-auto-replies-btn"]').click();
    await page.locator('[data-testid="auto-reply-feedback"]').waitFor({ state: 'visible', timeout: 10000 });
    const countText = await page.locator('[data-testid="auto-reply-active-count"]').textContent();
    assert.ok(countText && countText.includes('6'), `Expected >= 6 active rules, got: ${countText}`);

    // 2. Simulate keyword "價目"
    await page.locator('[data-testid="auto-reply-sim-input"]').fill('價目');
    await page.locator('[data-testid="auto-reply-sim-btn"]').click();
    await page.locator('[data-testid="auto-reply-sim-result"]').waitFor({ state: 'visible', timeout: 10000 });
    const simText = await page.locator('[data-testid="auto-reply-sim-result"]').textContent();
    assert.ok(simText && simText.includes('價目與營業時間查詢'), `Simulation should match price rule, got: ${simText}`);

    // 3. Create 2-bubble rule (text + flex)
    await page.locator('[data-testid="add-auto-reply-btn"]').click();
    await page.locator('[data-testid="auto-reply-editor"]').waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('[data-testid="auto-reply-name-input"]').fill(customRuleName);
    await page.locator('[data-testid="auto-reply-keywords-input"]').fill(`r73kw_${runId}`);
    await page.locator('[data-testid="auto-reply-bubble-text-0"]').fill('歡迎 {{name}}，請參考下方卡片');
    await page.locator('[data-testid="add-bubble-flex-btn"]').click();
    await page.locator('[data-testid="auto-reply-bubble-flex-title-1"]').fill('拾光活動卡片');
    await page.locator('[data-testid="auto-reply-live-preview"]').waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('[data-testid="auto-reply-save-btn"]').click();
    await page.locator('[data-testid="auto-reply-feedback"]').waitFor({ state: 'visible', timeout: 10000 });

    const createdRow = page.locator('[data-testid^="auto-reply-row-"]', { hasText: customRuleName }).first();
    await createdRow.waitFor({ state: 'visible', timeout: 5000 });
    const testIdAttr = await createdRow.getAttribute('data-testid');
    const ruleId = testIdAttr.replace('auto-reply-row-', '');

    // Edit rule
    await page.locator(`[data-testid="auto-reply-edit-${ruleId}"]`).click();
    await page.locator('[data-testid="auto-reply-name-input"]').fill(editedRuleName);
    await page.locator('[data-testid="auto-reply-save-btn"]').click();
    await page.locator('[data-testid^="auto-reply-row-"]', { hasText: editedRuleName }).first().waitFor({
      state: 'visible',
      timeout: 5000
    });

    // Quick toggle off & on
    const toggleBox = page.locator(`[data-testid="auto-reply-toggle-${ruleId}"]`);
    assert.equal(await toggleBox.isChecked(), true);
    await toggleBox.click();
    await page.waitForTimeout(350);
    assert.equal(await toggleBox.isChecked(), false);
    await toggleBox.click();
    await page.waitForTimeout(350);
    assert.equal(await toggleBox.isChecked(), true);

    // Delete custom rule
    await page.locator(`[data-testid="auto-reply-delete-${ruleId}"]`).click();
    await page.waitForTimeout(350);
    assert.equal(await page.locator(`[data-testid="auto-reply-row-${ruleId}"]`).count(), 0);

    // 4. Store coordinates save
    await page.locator('[data-testid="store-latitude-input"]').fill('25.0478');
    await page.locator('[data-testid="store-longitude-input"]').fill('121.5170');
    await page.locator('[data-testid="save-store-coords-btn"]').click();
    await page.locator('[data-testid="store-coords-feedback"]').waitFor({ state: 'visible', timeout: 10000 });

    // 5. Switch to inbox tab & test unread filter
    await page.locator('[data-testid="line-tab-inbox"]').click();
    await page.locator('[data-testid="line-panel-inbox"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-testid="line-inbox-filter-unread"]').click();
    await page.waitForTimeout(400);
    await page.locator(`[data-testid="line-conv-item-${unreadConv.id}"]`).waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await page.locator(`[data-testid="line-conv-item-${readConv.id}"]`).count(), 0);

    // 6. Mobile 375x812 zero horizontal overflow on auto-replies and inbox
    await page.setViewportSize({ width: 375, height: 812 });
    await page.locator('[data-testid="line-tab-auto-replies"]').click();
    await page.locator('[data-testid="line-panel-auto-replies"]').waitFor({ state: 'visible', timeout: 10000 });
    await checkNoHorizontalOverflow(page, 'mobile-375-auto-replies');

    await page.locator('[data-testid="line-tab-inbox"]').click();
    await page.locator('[data-testid="line-panel-inbox"]').waitFor({ state: 'visible', timeout: 10000 });
    await checkNoHorizontalOverflow(page, 'mobile-375-inbox');

    await context.close();
    console.log('--- Round 73 LINE Auto-Reply Playwright E2E PASSED ---');
  } finally {
    await browser.close().catch(() => {});

    await prisma.lineAutoReplyRule.deleteMany({
      where: {
        name: {
          in: [
            customRuleName,
            editedRuleName,
            '加入好友迎賓主選單',
            '價目與營業時間查詢',
            '半自助日怎麼玩',
            '門市地址與交通',
            '查詢我的預約',
            '聯絡真人店員'
          ]
        }
      }
    }).catch(() => {});
    await prisma.lineConversation.deleteMany({
      where: { line_user_id: { in: [unreadLineId, readLineId] } }
    }).catch(() => {});
    if (adminUser?.id) await prisma.adminUser.delete({ where: { id: adminUser.id } }).catch(() => {});
    if (origGlobal) {
      await prisma.globalSetting.update({
        where: { id: 1 },
        data: {
          store_latitude: origGlobal.store_latitude,
          store_longitude: origGlobal.store_longitude
        }
      }).catch(() => {});
    }
    await prisma.$disconnect().catch(() => {});
  }
}

run().catch((err) => {
  console.error('Round 73 E2E FAILED:', err);
  process.exit(1);
});
