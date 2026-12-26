import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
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
  'postgresql://user:password@localhost:5432/booking_db_r72_verify_test?schema=public';
const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl.trim() } } });

const BASE_URL = process.env.BASE_URL || 'http://localhost:5183';
const HEADLESS = process.env.HEADLESS !== 'false';

const TINY_PNG_BUF = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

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
  console.log('--- Starting Round 72 LINE Hub v2 Playwright E2E ---');
  const runId = Date.now().toString().slice(-6);
  const adminPass = `R72Admin_${runId}!`;
  const custLineId = `U_r72_e2e_c_${runId}`;
  const staffLineId = `U_r72_e2e_s_${runId}`;
  const origGlobal = await prisma.globalSetting.findUnique({ where: { id: 1 } });

  let adminUser = null;
  let custUser = null;
  let staffUser = null;
  let conv = null;
  let createdSession = null;
  const bookingRef = `R72E2E${runId}`;
  const todayStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());

  const launchOptions = { headless: HEADLESS };
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) {
    launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  }
  const browser = await chromium.launch(launchOptions);

  try {
    await prisma.globalSetting.update({
      where: { id: 1 },
      data: {
        line_messaging_token: `R72_E2E_TOKEN_${runId}`,
        line_auto_reminder_regular: false,
        line_auto_reminder_self: false
      }
    });

    adminUser = await prisma.adminUser.create({
      data: {
        name: `R72E2E管理員_${runId}`,
        password: adminPass,
        role: 'super_admin',
        permissions: ['all'],
        is_active: true
      }
    });

    custUser = await prisma.user.create({
      data: {
        line_user_id: custLineId,
        name: `R72E2E顧客_${runId}`,
        phone: `0987${runId}`, // check-secrets: fake-data
        is_staff_account: false
      }
    });

    staffUser = await prisma.user.create({
      data: {
        line_user_id: staffLineId,
        name: `R72E2E員工_${runId}`,
        phone: `0986${runId}`, // check-secrets: fake-data
        is_staff_account: true
      }
    });

    createdSession = await prisma.session.create({
      data: {
        session_date: new Date(`${todayStr}T00:00:00.000Z`),
        start_time: '15:00',
        end_time: '17:00',
        max_capacity: 10
      }
    });

    await prisma.reservation.create({
      data: {
        booking_ref: bookingRef,
        session_id: createdSession.id,
        user_id: custUser.id,
        pax: 2,
        status: 'confirmed',
        is_self_service: false
      }
    });

    conv = await prisma.lineConversation.create({
      data: {
        line_user_id: custLineId,
        user_id: custUser.id,
        display_name: custUser.name,
        is_following: true,
        last_reply_token: `R72_REPLY_TOKEN_${runId}`,
        last_reply_token_at: new Date(),
        last_message_at: new Date(),
        last_message_preview: '請問有位置嗎？',
        unread_count: 1
      }
    });

    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.on('pageerror', (err) => console.error('[R72 PAGEERROR]', err));

    await page.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await page.locator('input[type="password"]').fill(adminPass);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL((url) => url.pathname.includes('/admin/') && !url.pathname.includes('/admin/login'), {
      timeout: 15000
    });
    await page.waitForLoadState('networkidle');

    // Navigate to /admin/line and verify AdminLayout route guard keeps URL
    await page.goto(`${BASE_URL}/admin/line`, { waitUntil: 'networkidle' });
    await page.locator('[data-testid="line-panel-inbox"]').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(new URL(page.url()).pathname, '/admin/line', 'Must stay on /admin/line');

    // 1. Templates & 24h Reminder Tab
    await page.locator('[data-testid="line-tab-templates"]').click();
    await page.locator('[data-testid="line-panel-templates"]').waitFor({ state: 'visible', timeout: 10000 });
    await checkNoHorizontalOverflow(page, 'desktop-1440-templates');

    const regToggle = page.locator('[data-testid="line-toggle-reminder-regular"]');
    const selfToggle = page.locator('[data-testid="line-toggle-reminder-self"]');
    await regToggle.click();
    await page.waitForTimeout(300);
    await selfToggle.click();
    await page.waitForTimeout(400);

    // Insert variable chip + save + reload + verify + reset
    const bodyField = page.locator('[data-testid="line-tpl-body-booking_confirmed"]');
    await bodyField.waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-testid="line-var-chip-booking_confirmed-date"]').click();
    await page.locator('[data-testid="line-tpl-save-booking_confirmed"]').click();
    await page.locator('[data-testid="line-tpl-feedback-booking_confirmed"]').waitFor({ state: 'visible', timeout: 10000 });

    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('[data-testid="line-panel-templates"]').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await regToggle.isChecked(), true, 'Regular 24h toggle must persist');
    assert.equal(await selfToggle.isChecked(), true, 'Self 24h toggle must persist');
    const savedBody = await bodyField.inputValue();
    assert.ok(savedBody.includes('{{date}}'), 'Variable chip insertion & save must persist');

    await page.locator('[data-testid="line-tpl-reset-booking_confirmed"]').click();
    await page.locator('[data-testid="line-tpl-feedback-booking_confirmed"]').waitFor({ state: 'visible', timeout: 10000 });

    // 2. Quick Replies & Asset Library Tab
    await page.locator('[data-testid="line-tab-quick-replies"]').click();
    await page.locator('[data-testid="line-panel-quick-replies"]').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(
      await page.locator('[data-testid="line-https-origin-warning"]').count(),
      0,
      'Warning must be hidden when PUBLIC_SITE_URL is HTTPS'
    );
    await checkNoHorizontalOverflow(page, 'desktop-1440-quick-replies');

    const assetTitle = `R72指引圖_${runId}`;
    await page.locator('[data-testid="line-asset-title-input"]').fill(assetTitle);
    await page.locator('[data-testid="line-asset-file-input"]').setInputFiles({
      name: 'r72-test.png',
      mimeType: 'image/png',
      buffer: TINY_PNG_BUF
    });
    await page.locator('[data-testid="line-asset-upload-btn"]').waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForFunction(() => {
      const btn = document.querySelector('[data-testid="line-asset-upload-btn"]');
      return btn && !btn.disabled;
    });
    await page.locator('[data-testid="line-asset-upload-btn"]').click();
    await page.locator('[data-testid="line-asset-feedback"]').waitFor({ state: 'visible', timeout: 10000 });

    // Select the uploaded asset in quick reply form & submit `/r72`
    await page.locator('[data-testid="line-qr-title-input"]').fill(`R72歡迎指引_${runId}`);
    await page.locator('[data-testid="line-qr-shortcut-input"]').fill(`/r72_${runId}`);
    await page.locator('[data-testid="line-qr-text-input"]').fill('歡迎來到拾光製所，請參考附圖！');
    const pickBtn = page.locator('[data-testid^="line-qr-pick-asset-"]').first();
    await pickBtn.waitFor({ state: 'visible', timeout: 5000 });
    await pickBtn.click();
    await page.locator('[data-testid="line-qr-submit-btn"]').click();
    await page.locator('[data-testid="line-qr-feedback"]').waitFor({ state: 'visible', timeout: 10000 });

    // 3. Inbox Tab: slash quick-reply popover + temp image upload + send reply + card resend
    await page.locator('[data-testid="line-tab-inbox"]').click();
    await page.locator('[data-testid="line-panel-inbox"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator(`[data-testid="line-conv-item-${conv.id}"]`).click();
    await page.locator('[data-testid="line-reply-mode-badge"]').waitFor({ state: 'visible', timeout: 10000 });
    await checkNoHorizontalOverflow(page, 'desktop-1440-inbox');

    const replyInput = page.locator('[data-testid="line-reply-input"]');
    await replyInput.fill(`/r72_${runId}`);
    await page.locator('[data-testid="line-slash-popover"]').waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('[data-testid="line-slash-popover"] button:has-text("帶入編輯")').first().click();
    const filledText = await replyInput.inputValue();
    assert.ok(filledText.includes('歡迎來到拾光製所'));

    // Attach 1 temp image and send
    await page.locator('[data-testid="line-inbox-image-input"]').setInputFiles({
      name: 'reply-img.png',
      mimeType: 'image/png',
      buffer: TINY_PNG_BUF
    });
    await page.waitForTimeout(300);
    await page.locator('[data-testid="line-reply-send-btn"]').click();
    await page.locator('[data-testid="line-reply-feedback"]').waitFor({ state: 'visible', timeout: 10000 });

    // Resend booking confirmation card
    await page.locator(`[data-testid="line-resend-confirm-${bookingRef}"]`).click();
    await page.waitForTimeout(400);

    // 4. Logs & Settings Tabs + Mobile 375x812 Zero Overflow on all 5 tabs
    await page.locator('[data-testid="line-tab-logs"]').click();
    await page.locator('[data-testid="line-panel-logs"]').waitFor({ state: 'visible', timeout: 10000 });
    await checkNoHorizontalOverflow(page, 'desktop-1440-logs');

    await page.locator('[data-testid="line-tab-settings"]').click();
    await page.locator('[data-testid="line-panel-settings"]').waitFor({ state: 'visible', timeout: 10000 });
    await checkNoHorizontalOverflow(page, 'desktop-1440-settings');

    await page.setViewportSize({ width: 375, height: 812 });
    for (const tab of ['inbox', 'templates', 'quick-replies', 'logs', 'settings']) {
      await page.locator(`[data-testid="line-tab-${tab}"]`).click();
      await page.locator(`[data-testid="line-panel-${tab}"]`).waitFor({ state: 'visible', timeout: 10000 });
      await page.waitForTimeout(250);
      await checkNoHorizontalOverflow(page, `mobile-375-${tab}`);
    }

    await context.close();
    console.log('--- Round 72 LINE Hub v2 Playwright E2E PASSED ---');
  } finally {
    await browser.close().catch(() => {});

    // Delete uploaded files created during E2E
    const assetRows = await prisma.lineAsset.findMany({
      where: { title: { startsWith: `R72指引圖_${runId}` } }
    }).catch(() => []);
    for (const a of assetRows) {
      await fs.unlink(path.resolve(__dirname, '../../../backend/uploads/line-assets', a.file_path)).catch(() => {});
    }
    const mediaRows = await prisma.lineMessageLog.findMany({
      where: { line_user_id: custLineId, media_path: { not: null } }
    }).catch(() => []);
    for (const m of mediaRows) {
      await fs.unlink(path.resolve(__dirname, '../../../backend/uploads/line-media', m.media_path)).catch(() => {});
    }

    await prisma.lineMessageLog.deleteMany({
      where: { OR: [{ line_user_id: { in: [custLineId, staffLineId] } }, { booking_ref: bookingRef }] }
    }).catch(() => {});
    await prisma.lineConversation.deleteMany({
      where: { line_user_id: { in: [custLineId, staffLineId] } }
    }).catch(() => {});
    await prisma.lineQuickReply.deleteMany({ where: { shortcut: `/r72_${runId}` } }).catch(() => {});
    await prisma.lineAsset.deleteMany({ where: { title: { startsWith: `R72指引圖_${runId}` } } }).catch(() => {});
    await prisma.lineMessageTemplate.deleteMany({ where: { updated_by: { contains: `R72E2E管理員_${runId}` } } }).catch(() => {});
    await prisma.reservation.deleteMany({ where: { booking_ref: bookingRef } }).catch(() => {});
    if (createdSession?.id) {
      await prisma.session.delete({ where: { id: createdSession.id } }).catch(() => {});
    }
    if (custUser?.id) await prisma.user.delete({ where: { id: custUser.id } }).catch(() => {});
    if (staffUser?.id) await prisma.user.delete({ where: { id: staffUser.id } }).catch(() => {});
    if (adminUser?.id) await prisma.adminUser.delete({ where: { id: adminUser.id } }).catch(() => {});
    if (origGlobal) {
      await prisma.globalSetting.update({
        where: { id: 1 },
        data: {
          line_messaging_token: origGlobal.line_messaging_token,
          line_auto_reminder_regular: origGlobal.line_auto_reminder_regular,
          line_auto_reminder_self: origGlobal.line_auto_reminder_self
        }
      }).catch(() => {});
    }
    await prisma.$disconnect().catch(() => {});
  }
}

run().catch((err) => {
  console.error('Round 72 E2E FAILED:', err);
  process.exit(1);
});
