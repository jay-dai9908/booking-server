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
  'postgresql://user:password@localhost:5432/booking_db_r74_verify_test?schema=public';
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
  console.log('--- Starting Round 74 LINE Master Switches, Card Theme & Multi-Bubble Playwright E2E ---');
  const runId = Date.now().toString().slice(-6);
  const adminPass = `R74Admin_${runId}!`;
  const custLineId = `U_r74_e2e_${runId}`;
  const origGlobal = await prisma.globalSetting.findUnique({ where: { id: 1 } });
  const origTpl = await prisma.lineMessageTemplate.findUnique({ where: { template_key: 'booking_confirmed' } });

  let adminUser = null;
  let conv = null;
  const createdQrIds = [];

  const launchOptions = { headless: HEADLESS };
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) {
    launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  }
  const browser = await chromium.launch(launchOptions);

  try {
    adminUser = await prisma.adminUser.create({
      data: {
        name: `R74E2E管理員_${runId}`,
        password: adminPass,
        role: 'super_admin',
        permissions: ['all'],
        is_active: true
      }
    });

    await prisma.globalSetting.upsert({
      where: { id: 1 },
      update: {
        line_automation_master_enabled: true,
        line_auto_push_enabled: true,
        line_auto_reply_enabled: true,
        line_postback_enabled: true,
        line_card_theme_json: null,
        store_address: '台北市測試區拼豆街 74 號 5 樓',
        store_latitude: 25.0478,
        store_longitude: 121.517
      },
      create: {
        id: 1,
        store_address: '台北市測試區拼豆街 74 號 5 樓',
        store_latitude: 25.0478,
        store_longitude: 121.517
      }
    });

    conv = await prisma.lineConversation.create({
      data: {
        line_user_id: custLineId,
        display_name: `R74測試顧客_${runId}`,
        is_following: true,
        last_message_at: new Date(),
        last_message_preview: '請問店址在哪裡？',
        unread_count: 1
      }
    });

    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.on('pageerror', (err) => console.error('[R74 PAGEERROR]', err));

    await page.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await page.locator('input[type="password"]').fill(adminPass);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL((url) => url.pathname.includes('/admin/') && !url.pathname.includes('/admin/login'), {
      timeout: 15000
    });

    await page.goto(`${BASE_URL}/admin/line?tab=settings`, { waitUntil: 'networkidle' });
    await page.locator('[data-testid="line-panel-settings"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-testid="line-automation-status-bar"]').waitFor({ state: 'visible', timeout: 5000 });
    await checkNoHorizontalOverflow(page, 'desktop-1440-settings');

    // 1. Master switch toggle shows paused banner, then re-enable hides banner
    const masterToggle = page.locator('[data-testid="line-toggle-master"]');
    assert.equal(await masterToggle.isChecked(), true);
    await masterToggle.click();
    await page.locator('[data-testid="line-master-paused-banner"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-testid="line-tab-templates"]').click();
    await page.locator('[data-testid="line-master-paused-goto-settings"]').click();
    await page.locator('[data-testid="line-panel-settings"]').waitFor({ state: 'visible', timeout: 10000 });
    await masterToggle.click();
    await page.waitForFunction(
      () => !document.querySelector('[data-testid="line-master-paused-banner"]'),
      null,
      { timeout: 10000 }
    );

    // 2. Card theme preset switch updates LineFlexPreview 1:1 header color immediately & persists after reload
    await page.locator('[data-testid="line-theme-preset-forest_morandi"]').click();
    const headerBg = await page.locator('[data-testid="line-flex-card-header"]').first().evaluate(
      (el) => getComputedStyle(el).backgroundColor
    );
    assert.equal(headerBg, 'rgb(59, 94, 76)', 'Forest morandi preset must update preview header_bg to #3B5E4C');
    await page.locator('[data-testid="line-theme-save-btn"]').click();
    await page.locator('[data-testid="line-settings-feedback"]').waitFor({ state: 'visible', timeout: 10000 });

    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('[data-testid="line-panel-settings"]').waitFor({ state: 'visible', timeout: 10000 });
    const reloadedHeaderBg = await page.locator('[data-testid="line-flex-card-header"]').first().evaluate(
      (el) => getComputedStyle(el).backgroundColor
    );
    assert.equal(reloadedHeaderBg, 'rgb(59, 94, 76)', 'Saved theme must persist across reload');

    // Reset back to classic warm brown
    await page.locator('[data-testid="line-theme-reset-btn"]').click();
    await page.locator('[data-testid="line-settings-feedback"]').waitFor({ state: 'visible', timeout: 10000 });

    // 3. Templates tab: attach extra text bubble & verify 1:1 LineMessageStackPreview shows 2 / 5 氣泡
    await page.locator('[data-testid="line-tab-templates"]').click();
    await page.locator('[data-testid="line-panel-templates"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-testid="line-tpl-add-extra-booking_confirmed-text"]').click();
    await page.locator('[data-testid="line-tpl-extra-booking_confirmed-text-0"]').fill('R74附加氣泡：預約 {{booking_ref}}');
    const tplCountText = await page
      .locator('[data-testid="line-tpl-preview-booking_confirmed"] [data-testid="line-stack-bubble-count"]')
      .textContent();
    assert.ok(tplCountText.includes('2 / 5 氣泡'), `Expected 2 / 5 氣泡, got: ${tplCountText}`);
    await page.locator('[data-testid="line-tpl-save-booking_confirmed"]').click();
    await page.locator('[data-testid="line-tpl-feedback-booking_confirmed"]').waitFor({ state: 'visible', timeout: 10000 });
    await checkNoHorizontalOverflow(page, 'desktop-1440-templates');

    // Reset template back cleanly
    await page.locator('[data-testid="line-tpl-reset-booking_confirmed"]').click();
    await page.locator('[data-testid="line-tpl-feedback-booking_confirmed"]').waitFor({ state: 'visible', timeout: 10000 });

    // 4. Quick Replies tab: switch to 'bubbles' mode and create multi-bubble reply
    await page.locator('[data-testid="line-tab-quick-replies"]').click();
    await page.locator('[data-testid="line-panel-quick-replies"]').waitFor({ state: 'visible', timeout: 10000 });
    const qrTitle = `R74多氣泡快捷_${runId}`;
    await page.locator('[data-testid="line-qr-title-input"]').fill(qrTitle);
    await page.locator('[data-testid="line-qr-shortcut-input"]').fill(`/r74e2e_${runId}`);
    await page.locator('[data-testid="line-qr-mode-select"]').selectOption('bubbles');
    await page.locator('[data-testid="line-qr-bubble-text-0"]').fill('R74第一則文字');
    await page.locator('[data-testid="line-qr-add-bubble-location"]').click();
    const qrPreviewCount = await page
      .locator('[data-testid="line-qr-bubbles-preview"] [data-testid="line-stack-bubble-count"]')
      .textContent();
    assert.ok(qrPreviewCount.includes('2 / 5 氣泡'));
    await page.locator('[data-testid="line-qr-submit-btn"]').click();
    await page.locator('[data-testid="line-qr-feedback"]').waitFor({ state: 'visible', timeout: 10000 });

    const createdQr = await prisma.lineQuickReply.findFirst({ where: { title: qrTitle } });
    assert.ok(createdQr, 'Multi-bubble quick reply must be saved in DB');
    createdQrIds.push(createdQr.id);
    await checkNoHorizontalOverflow(page, 'desktop-1440-quick-replies');

    // 5. Inbox tab: toggle include_location + pre-send preview
    await page.locator('[data-testid="line-tab-inbox"]').click();
    await page.locator('[data-testid="line-panel-inbox"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator(`[data-testid="line-conv-item-${conv.id}"]`).click();
    await page.locator('[data-testid="line-reply-input"]').fill('請依以下門市位置前來');
    await page.locator('[data-testid="line-inbox-location-toggle"]').click();
    const inboxBubbleCount = await page.locator('[data-testid="line-inbox-bubble-count"]').textContent();
    assert.ok(inboxBubbleCount.includes('2 / 5'), `Expected 2 / 5 in inbox, got: ${inboxBubbleCount}`);
    await page.locator('[data-testid="line-inbox-preview-toggle"]').click();
    await page.locator('[data-testid="line-inbox-pre-send-preview"]').waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('[data-testid="line-inbox-pre-send-preview"] [data-testid="line-stack-bubble-1-location"]').waitFor({
      state: 'visible',
      timeout: 5000
    });
    await checkNoHorizontalOverflow(page, 'desktop-1440-inbox');

    // 6. Mobile 375x812 zero horizontal overflow across all key tabs
    await page.setViewportSize({ width: 375, height: 812 });
    for (const tab of ['inbox', 'templates', 'auto-replies', 'quick-replies', 'logs', 'settings']) {
      await page.locator(`[data-testid="line-tab-${tab}"]`).click();
      await page.waitForTimeout(250);
      await checkNoHorizontalOverflow(page, `mobile-375-${tab}`);
    }

    console.log('--- Round 74 Playwright E2E PASSED ---');
  } finally {
    await browser.close();
    if (createdQrIds.length > 0) {
      await prisma.lineQuickReply.deleteMany({ where: { id: { in: createdQrIds } } }).catch(() => {});
    }
    if (conv) {
      await prisma.lineMessageLog.deleteMany({ where: { line_user_id: custLineId } }).catch(() => {});
      await prisma.lineConversation.deleteMany({ where: { id: conv.id } }).catch(() => {});
    }
    if (origTpl) {
      await prisma.lineMessageTemplate.upsert({
        where: { template_key: 'booking_confirmed' },
        update: origTpl,
        create: origTpl
      }).catch(() => {});
    } else {
      await prisma.lineMessageTemplate.deleteMany({ where: { template_key: 'booking_confirmed' } }).catch(() => {});
    }
    if (adminUser) {
      await prisma.adminUser.deleteMany({ where: { id: adminUser.id } }).catch(() => {});
    }
    if (origGlobal) {
      await prisma.globalSetting.update({
        where: { id: 1 },
        data: {
          line_automation_master_enabled: origGlobal.line_automation_master_enabled,
          line_auto_push_enabled: origGlobal.line_auto_push_enabled,
          line_auto_reply_enabled: origGlobal.line_auto_reply_enabled,
          line_postback_enabled: origGlobal.line_postback_enabled,
          line_card_theme_json: origGlobal.line_card_theme_json,
          store_address: origGlobal.store_address,
          store_latitude: origGlobal.store_latitude,
          store_longitude: origGlobal.store_longitude
        }
      }).catch(() => {});
    }
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
