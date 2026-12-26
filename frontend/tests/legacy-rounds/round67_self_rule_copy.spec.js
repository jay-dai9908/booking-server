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
  console.log('--- Starting Round 67 Self-Rule Copy Editor & Equipment Guard E2E ---');
  await ensureFreshDbSeeded(prisma);
  await cleanOperationalData(prisma);

  const TS = Date.now();
  const todayStr = toTaipeiDateString(new Date());
  const selfDateStr = addDaysYmd(todayStr, 4);
  const normalSwitchStr = addDaysYmd(todayStr, 5);
  const [, sMonth, sDay] = selfDateStr.split('-').map(Number);

  let savedKiosk = null;
  let savedSelfCash = null;
  let savedPegboardS = null;
  let origSelfDs = null;
  let origSwitchDs = null;
  let customer = null;
  const createdSessionIds = [];
  let browser = null;

  try {
    savedKiosk = await prisma.kioskSetting.findUnique({ where: { id: 1 } });
    savedSelfCash = await prisma.paymentMethodConfig.findUnique({ where: { code: 'self_cash' } });
    savedPegboardS = await prisma.equipmentConfig.findUnique({ where: { id: 'pegboard_s' } });
    origSelfDs = await prisma.dailySetting.findUnique({ where: { date: dateOnly(selfDateStr) } });
    origSwitchDs = await prisma.dailySetting.findUnique({ where: { date: dateOnly(normalSwitchStr) } });

    await prisma.globalSetting.update({
      where: { id: 1 },
      data: { enable_preview_page: true, show_price_cards: true }
    });

    await prisma.kioskSetting.upsert({
      where: { id: 1 },
      update: { early_minutes: 30, prepay_deadline_hour: 12 },
      create: { id: 1, early_minutes: 30, prepay_deadline_hour: 12 }
    });

    if (savedSelfCash) {
      await prisma.paymentMethodConfig.update({
        where: { code: 'self_cash' },
        data: { is_enabled: true, enabled_for_self_service: true }
      });
    }

    await prisma.equipmentConfig.update({
      where: { id: 'pegboard_s' },
      data: { visibility_status: 'ACTIVE', self_enabled: true }
    });

    for (const dStr of [selfDateStr, normalSwitchStr]) {
      const dObj = dateOnly(dStr);
      for (const h of [14, 15]) {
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

    // selfDateStr starts as self-service with equipment disabled; normalSwitchStr starts as normal weekday
    await prisma.dailySetting.upsert({
      where: { date: dateOnly(selfDateStr) },
      update: { day_type: 'self', is_self_service: true, self_allow_equipment: false, iron_mode: 'today' },
      create: { date: dateOnly(selfDateStr), day_type: 'self', is_self_service: true, self_allow_equipment: false, iron_mode: 'today' }
    });
    await prisma.dailySetting.upsert({
      where: { date: dateOnly(normalSwitchStr) },
      update: { day_type: 'weekday', is_self_service: false, self_allow_equipment: false },
      create: { date: dateOnly(normalSwitchStr), day_type: 'weekday', is_self_service: false, self_allow_equipment: false }
    });

    customer = await prisma.user.create({
      data: {
        line_user_id: `r67_e2e_${TS}`,
        name: 'R67 Customer',
        phone: `0967${String(TS).slice(-6)}`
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

    // =========================================================================
    // Flow A: SessionsPage shortcut -> KioskPage rule copy editor -> Preview/Booking sync -> Reset & cashOpen toggle
    // =========================================================================
    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const adminPage = await adminCtx.newPage();
    await adminLogin(adminPage);

    await adminPage.goto(`${BASE_URL}/admin/sessions`, { waitUntil: 'networkidle' });
    await adminPage.locator('input[type="date"]').first().fill(selfDateStr);
    await adminPage.waitForTimeout(400);

    // Reverse hint shown while self_allow_equipment is false and pegboard_s self_enabled is true
    await adminPage.getByTestId('self-day-equipment-disabled-hint').waitFor({ state: 'visible', timeout: 8000 });

    const editLink = adminPage.getByTestId('sessions-edit-self-rule-link');
    await editLink.waitFor({ state: 'visible', timeout: 8000 });
    await editLink.click();

    await adminPage.waitForURL((url) => url.pathname === '/admin/kiosk' && url.search.includes('tab=guide'), { timeout: 10000 });
    const ruleCopySection = adminPage.getByTestId('kiosk-self-rule-copy-section');
    await ruleCopySection.waitFor({ state: 'visible', timeout: 10000 });

    await adminPage.getByTestId('self-rule-input-title').fill('R67 假日半自助說明');
    await adminPage.getByTestId('self-rule-input-entry').fill('自訂報到：請提前 {提前分鐘} 分鐘到店');
    const previewText = await adminPage.getByTestId('self-rule-live-preview').innerText();
    assert.ok(previewText.includes('R67 假日半自助說明'), 'Live preview should update title immediately');
    assert.ok(previewText.includes('自訂報到：請提前 30 分鐘到店'), 'Live preview should substitute {提前分鐘}');

    await adminPage.getByTestId('self-rule-copy-save-btn').click();
    await adminPage.locator('text=半自助日說明卡文案已儲存').waitFor({ state: 'visible', timeout: 8000 });

    // Reload and verify persistence
    await adminPage.reload({ waitUntil: 'networkidle' });
    await adminPage.getByTestId('self-rule-input-title').waitFor({ state: 'visible', timeout: 8000 });
    assert.equal(await adminPage.getByTestId('self-rule-input-title').inputValue(), 'R67 假日半自助說明');
    assert.equal(await adminPage.getByTestId('self-rule-input-entry').inputValue(), '自訂報到：請提前 {提前分鐘} 分鐘到店');

    // Customer /booking and /preview on Mobile (375x812) and Desktop (1440x900)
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
      const dayBtn = custPage.locator(`button[aria-label*="${sMonth} 月 ${sDay} 日"]`).first();
      await dayBtn.waitFor({ state: 'visible', timeout: 10000 });
      await dayBtn.click();

      const infoCard = custPage.getByTestId('self-service-info-card');
      await infoCard.waitFor({ state: 'visible', timeout: 8000 });
      assert.ok((await infoCard.innerText()).includes('R67 假日半自助說明'), `[${vp.name}] Booking card title should match custom copy`);

      await infoCard.getByTestId('self-info-toggle-btn').click();
      const rulesList = custPage.getByTestId('self-info-rules-list');
      await rulesList.waitFor({ state: 'visible', timeout: 5000 });
      assert.ok((await rulesList.innerText()).includes('自訂報到：請提前 30 分鐘到店'));

      await infoCard.getByTestId('self-info-open-guide-btn').click();
      const guideSheet = custPage.getByTestId('self-guide-sheet');
      await guideSheet.waitFor({ state: 'visible', timeout: 8000 });
      assert.ok((await guideSheet.innerText()).includes('自訂報到：請提前 30 分鐘到店'), `[${vp.name}] Guide sheet should match custom entry rule`);
      await assertNoHorizontalOverflow(custPage, `[${vp.name}] booking + guide sheet`);
      await custPage.getByTestId('self-guide-sheet-close-btn').click();
      await guideSheet.waitFor({ state: 'hidden', timeout: 5000 });

      // Preview page
      await custPage.goto(`${BASE_URL}/preview`, { waitUntil: 'networkidle' });
      const prevDayBtn = custPage.locator(`button[aria-label*="${sMonth} 月 ${sDay} 日"]`).first();
      await prevDayBtn.waitFor({ state: 'visible', timeout: 10000 });
      await prevDayBtn.click();
      const prevCard = custPage.getByTestId('self-service-info-card');
      await prevCard.waitFor({ state: 'visible', timeout: 8000 });
      await prevCard.locator('text=R67 假日半自助說明').waitFor({ state: 'visible', timeout: 8000 });
      assert.ok((await prevCard.innerText()).includes('R67 假日半自助說明'), `[${vp.name}] Preview card title should match custom copy`);
      await assertNoHorizontalOverflow(custPage, `[${vp.name}] preview`);

      await custCtx.close();
    }

    // Reset back to defaults and check cashOpen default payment copy toggle
    await adminPage.getByTestId('self-rule-copy-reset-btn').click();
    assert.equal(await adminPage.getByTestId('self-rule-input-title').inputValue(), '');
    await adminPage.getByTestId('self-rule-copy-save-btn').click();
    await adminPage.locator('text=半自助日說明卡文案已儲存').waitFor({ state: 'visible', timeout: 8000 });

    const previewWithCash = await adminPage.getByTestId('self-rule-live-preview').innerText();
    assert.ok(previewWithCash.includes('當天現金結帳'), 'Default payment copy should mention 當天現金結帳 when self_cash is enabled');

    await prisma.paymentMethodConfig.update({
      where: { code: 'self_cash' },
      data: { enabled_for_self_service: false }
    });
    await adminPage.reload({ waitUntil: 'networkidle' });
    const previewWithoutCash = await adminPage.getByTestId('self-rule-live-preview').innerText();
    assert.equal(previewWithoutCash.includes('當天現金結帳'), false, 'Default payment copy should hide 當天現金結帳 when self_cash is disabled');

    // =========================================================================
    // Flow B: EquipmentPage guard banner + bulk enable + Customer Step 2 + SessionsPage auto-precheck
    // =========================================================================
    await adminPage.goto(`${BASE_URL}/admin/equipment`, { waitUntil: 'networkidle' });
    const banner = adminPage.getByTestId('equipment-self-days-disabled-banner');
    await banner.waitFor({ state: 'visible', timeout: 10000 });

    await adminPage.getByTestId('enable-upcoming-self-equipment-btn').click();
    await banner.waitFor({ state: 'hidden', timeout: 10000 });

    // Customer Step 2 now shows pegboard_s on selfDateStr
    const custCtx2 = await browser.newContext({ viewport: { width: 375, height: 812 } });
    await custCtx2.addInitScript((tok) => {
      try {
        sessionStorage.setItem('shiguang_auth_token', tok);
        sessionStorage.removeItem('shiguang_booking_draft');
      } catch {}
    }, customerToken);
    const custPage2 = await custCtx2.newPage();
    await custPage2.goto(`${BASE_URL}/booking`, { waitUntil: 'networkidle' });
    await custPage2.locator(`button[aria-label*="${sMonth} 月 ${sDay} 日"]`).first().click();
    await custPage2.locator('button:has-text("14:00")').first().click();
    await custPage2.locator('button:has-text("下一步")').click();
    await custPage2.waitForURL('**/booking?step=2', { timeout: 10000 });
    await custPage2.locator('button[aria-label="增加小板"]').first().waitFor({ state: 'visible', timeout: 10000 });
    await custCtx2.close();

    // SessionsPage auto-precheck when switching a normal day to self-service
    await adminPage.goto(`${BASE_URL}/admin/sessions`, { waitUntil: 'networkidle' });
    await adminPage.locator('input[type="date"]').first().fill(normalSwitchStr);
    await adminPage.waitForTimeout(400);
    await adminPage.getByTestId('day-type-opt-self').click();
    const allowEqChk = adminPage.getByTestId('daily-self-allow-equipment-toggle');
    await allowEqChk.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await allowEqChk.isChecked(), true, 'Switching to self day should auto-precheck daily-self-allow-equipment-toggle');

    await adminCtx.close();
    console.log('Round 67 Playwright E2E completed successfully!');
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (savedKiosk) {
      await prisma.kioskSetting.update({
        where: { id: 1 },
        data: {
          early_minutes: savedKiosk.early_minutes,
          prepay_deadline_hour: savedKiosk.prepay_deadline_hour,
          guide_config_json: savedKiosk.guide_config_json
        }
      }).catch(() => {});
    }
    if (savedSelfCash) {
      await prisma.paymentMethodConfig.update({
        where: { code: 'self_cash' },
        data: {
          is_enabled: savedSelfCash.is_enabled,
          enabled_for_self_service: savedSelfCash.enabled_for_self_service
        }
      }).catch(() => {});
    }
    if (savedPegboardS) {
      await prisma.equipmentConfig.update({
        where: { id: 'pegboard_s' },
        data: {
          visibility_status: savedPegboardS.visibility_status,
          self_enabled: savedPegboardS.self_enabled
        }
      }).catch(() => {});
    }
    for (const [dStr, orig] of [
      [selfDateStr, origSelfDs],
      [normalSwitchStr, origSwitchDs]
    ]) {
      const dObj = dateOnly(dStr);
      if (orig) {
        await prisma.dailySetting.update({
          where: { date: dObj },
          data: {
            day_type: orig.day_type,
            is_self_service: orig.is_self_service,
            self_allow_equipment: orig.self_allow_equipment,
            iron_mode: orig.iron_mode
          }
        }).catch(() => {});
      } else {
        await prisma.dailySetting.delete({ where: { date: dObj } }).catch(() => {});
      }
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
