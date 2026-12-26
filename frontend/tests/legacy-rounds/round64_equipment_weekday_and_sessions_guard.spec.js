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

const jwt = require('../../../backend/node_modules/jsonwebtoken');
const { ensureFreshDbSeeded } = await import('../helpers/seedFreshDb.js');
const { toTaipeiDateString, dateOnly } = await import('../../../shared/time.js');
const { PrismaClient } = require('../../../backend/node_modules/@prisma/client/index.js');

const testDbUrl =
  process.env.TEST_DATABASE_URL ||
  'postgresql://user:password@localhost:5432/booking_db_test?schema=public';
const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl.trim() } } });

const BASE_URL = process.env.BASE_URL || 'http://localhost:5173';
const HEADLESS = process.env.HEADLESS !== 'false';
if (!process.env.JWT_SECRET?.trim()) {
  console.error('請設定 JWT_SECRET 環境變數');
  process.exit(1);
}
const JWT_SECRET = process.env.JWT_SECRET.trim();

function shiftYmd(ymd, deltaDays) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0)).toISOString().slice(0, 10);
}

async function adminLogin(page, password) {
  await page.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
  const pwdInput = page.locator('input[type="password"]');
  await pwdInput.waitFor({ state: 'visible', timeout: 10000 });
  await pwdInput.fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => url.pathname.includes('/admin/') && !url.pathname.includes('/login'), {
    timeout: 15000
  });
  await page.waitForLoadState('networkidle');
}

async function run() {
  console.log('--- Starting Round 64 Equipment Day-Scope, Weekday Discount & SessionsPage Guard E2E ---');
  await ensureFreshDbSeeded(prisma);

  const TS = Date.now();
  const todayStr = toTaipeiDateString(new Date());

  // Pick a future weekday (+3..+9, Mon-Fri) and a future weekend (+3..+9, Sat/Sun)
  let weekdayStr = '';
  let weekendStr = '';
  for (let off = 3; off <= 10; off++) {
    const cand = shiftYmd(todayStr, off);
    const dow = new Date(`${cand}T12:00:00Z`).getUTCDay();
    if (!weekdayStr && dow >= 1 && dow <= 5) weekdayStr = cand;
    if (!weekendStr && (dow === 0 || dow === 6)) weekendStr = cand;
  }

  // Find a future date in the current month (excluding weekdayStr/weekendStr) with 0 sessions for SessionsPage guard test
  const currentYm = todayStr.slice(0, 7);
  let emptyDateStr = '';
  for (let off = 5; off <= 28; off++) {
    const cand = shiftYmd(todayStr, off);
    if (cand.slice(0, 7) !== currentYm || cand === weekdayStr || cand === weekendStr) continue;
    const cnt = await prisma.session.count({ where: { session_date: dateOnly(cand) } });
    if (cnt === 0) {
      emptyDateStr = cand;
      break;
    }
  }
  if (!emptyDateStr) {
    emptyDateStr = shiftYmd(todayStr, 25);
  }

  const adminPassword = `r64_e2e_adm_${TS}`;
  const createdSessionIds = [];
  const createdDates = [dateOnly(weekdayStr), dateOnly(weekendStr), dateOnly(emptyDateStr)];
  let adminUser = null;
  let customerUser = null;
  let origPegS = null;
  let origPegM = null;
  let browser = null;

  try {
    origPegS = await prisma.equipmentConfig.findUnique({ where: { id: 'pegboard_s' } });
    origPegM = await prisma.equipmentConfig.findUnique({ where: { id: 'pegboard_m' } });

    await prisma.dailySetting.deleteMany({ where: { date: { in: [dateOnly(weekdayStr), dateOnly(weekendStr)] } } });
    await prisma.dailySetting.createMany({
      data: [
        { date: dateOnly(weekdayStr), is_self_service: false, day_type: 'weekday', price_type: 'weekday' },
        { date: dateOnly(weekendStr), is_self_service: false, day_type: 'holiday', price_type: 'holiday' }
      ]
    });

    const ensureSessions = async (dateStr) => {
      const dObj = dateOnly(dateStr);
      for (const h of [14, 15]) {
        const start_time = `${String(h).padStart(2, '0')}:00`;
        const end_time = `${String(h + 1).padStart(2, '0')}:00`;
        let s = await prisma.session.findUnique({ where: { session_date_start_time: { session_date: dObj, start_time } } });
        if (!s) {
          s = await prisma.session.create({ data: { session_date: dObj, start_time, end_time, max_capacity: 16 } });
          createdSessionIds.push(s.id);
        } else if (s.closed_at) {
          await prisma.session.update({ where: { id: s.id }, data: { closed_at: null, closed_by: null } });
        }
      }
    };
    await ensureSessions(weekdayStr);
    await ensureSessions(weekendStr);

    adminUser = await prisma.adminUser.create({
      data: {
        name: `R64_Admin_${TS}`,
        password: adminPassword,
        role: 'staff',
        permissions: ['sessions', 'equipment', 'settings'],
        is_active: true
      }
    });

    customerUser = await prisma.user.create({
      data: {
        line_user_id: `r64_e2e_cust_${TS}`,
        name: 'R64網頁測試客',
        phone: `09641${String(TS).slice(-5)}`
      }
    });
    const customerToken = jwt.sign(
      { id: customerUser.id, typ: 'customer', line_user_id: customerUser.line_user_id, role: 'customer', name: customerUser.name },
      JWT_SECRET,
      { expiresIn: '2h' }
    );

    const launchOptions = { headless: HEADLESS };
    if (process.env.PLAYWRIGHT_CHROMIUM_PATH) {
      launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
    }
    browser = await chromium.launch(launchOptions);

    // 1) Admin /admin/equipment: configure pegboard_s weekday-only + weekday rate 70, pegboard_m self_enabled=false
    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const adminPage = await adminCtx.newPage();
    await adminLogin(adminPage, adminPassword);
    await adminPage.goto(`${BASE_URL}/admin/equipment`, { waitUntil: 'networkidle' });

    const sWeekdayChk = adminPage.locator('[data-testid="equipment-weekday-enabled-pegboard_s"]');
    const sHolidayChk = adminPage.locator('[data-testid="equipment-holiday-enabled-pegboard_s"]');
    const sSelfChk = adminPage.locator('[data-testid="equipment-self-enabled-pegboard_s"]');
    const sWeekdayRate = adminPage.locator('[data-testid="equipment-weekday-rate-pegboard_s"]');
    const sSaveBtn = adminPage.locator('[data-testid="equipment-save-btn-pegboard_s"]');

    await sWeekdayChk.waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await adminPage.locator('[data-testid="equipment-self-enabled-pegboard_s"]').count(), 1, 'unique self-enabled testid per card');
    if (!(await sWeekdayChk.isChecked())) await sWeekdayChk.check();
    if (await sHolidayChk.isChecked()) await sHolidayChk.uncheck();
    if (await sSelfChk.isChecked()) await sSelfChk.uncheck();
    await sWeekdayRate.fill('70');
    await sSaveBtn.click();
    await adminPage.waitForTimeout(800);

    const mSelfChk = adminPage.locator('[data-testid="equipment-self-enabled-pegboard_m"]');
    if (await mSelfChk.isChecked()) {
      await mSelfChk.uncheck();
      await adminPage.locator('[data-testid="equipment-save-btn-pegboard_m"]').click();
      await adminPage.waitForTimeout(800);
    }

    await adminPage.reload({ waitUntil: 'networkidle' });
    await sWeekdayChk.waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await sWeekdayChk.isChecked(), true);
    assert.equal(await sHolidayChk.isChecked(), false);
    assert.equal(await sSelfChk.isChecked(), false);
    assert.equal(await sWeekdayRate.inputValue(), '70');

    // 2) Admin /admin/sessions: missing-session warning & link
    await adminPage.goto(`${BASE_URL}/admin/sessions`, { waitUntil: 'networkidle' });
    const emptyDayBtn = adminPage.locator(`[data-testid="admin-calendar-day-${emptyDateStr}"]`);
    if ((await emptyDayBtn.count()) === 0) {
      await adminPage.locator('button[title="下個月"]').click();
      await adminPage.waitForTimeout(500);
    }
    await emptyDayBtn.click();
    await adminPage.waitForTimeout(400);

    // Ensure only emptyDateStr is selected by clearing first if multi-selected, then clicking emptyDateStr
    await adminPage.locator('button:has-text("清空")').click();
    await emptyDayBtn.click();
    await adminPage.waitForTimeout(500);

    const selfToggle = adminPage.locator('[data-testid="daily-self-service-toggle"]');
    await selfToggle.waitFor({ state: 'attached', timeout: 8000 });
    if (!(await selfToggle.isChecked())) {
      await selfToggle.locator('..').click();
    }
    await adminPage.locator('[data-testid="self-day-no-sessions-warning"]').waitFor({ state: 'visible', timeout: 8000 });
    const settingsLink = adminPage.locator('[data-testid="self-price-settings-link"]');
    await settingsLink.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await settingsLink.getAttribute('href'), '/admin/settings');

    // Create sessions for emptyDateStr -> warning must disappear automatically
    await adminPage.locator('button[type="submit"]:has-text("確認新增")').click();
    await adminPage.locator('[data-testid="self-day-no-sessions-warning"]').waitFor({ state: 'hidden', timeout: 10000 });
    await adminCtx.close();

    // 3) Customer /booking on mobile 375x812 and desktop 1440x900
    for (const vp of [
      { width: 375, height: 812 },
      { width: 1440, height: 900 }
    ]) {
      const custCtx = await browser.newContext({ viewport: vp });
      await custCtx.addInitScript((tok) => {
        try {
          sessionStorage.setItem('shiguang_auth_token', tok);
          sessionStorage.removeItem('shiguang_booking_draft');
        } catch {}
      }, customerToken);
      const custPage = await custCtx.newPage();

      // Open weekday via ?date=...
      await custPage.goto(`${BASE_URL}/booking?date=${weekdayStr}`, { waitUntil: 'networkidle' });
      await custPage.locator('button', { hasText: /14:00[\s\S]*到\s*15:00/ }).first().click();
      await custPage.locator('button', { hasText: /15:00[\s\S]*到\s*16:00/ }).first().click();
      await custPage.locator('button:has-text("下一步")').last().click();

      const badge = custPage.locator('[data-testid="board-weekday-discount-badge-pegboard_s"]');
      await badge.waitFor({ state: 'visible', timeout: 10000 });
      const bodyTextWd = await custPage.locator('body').innerText();
      assert.equal(bodyTextWd.includes('平日優惠'), true);
      assert.equal(bodyTextWd.includes('70'), true);
      const wdOverflow = await custPage.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      assert.equal(wdOverflow, false, `Weekday Step 2 must not overflow at ${vp.width}x${vp.height}`);

      // Switch to weekend (holiday): weekday-only pegboard_s must be hidden, pegboard_m must be visible
      await custPage.goto(`${BASE_URL}/booking?date=${weekendStr}`, { waitUntil: 'networkidle' });
      await custPage.locator('button', { hasText: /14:00[\s\S]*到\s*15:00/ }).first().click();
      await custPage.locator('button', { hasText: /15:00[\s\S]*到\s*16:00/ }).first().click();
      await custPage.locator('button:has-text("下一步")').last().click();
      await custPage.waitForLoadState('networkidle');
      await custPage.waitForTimeout(500);

      const hasSmallOnHoliday = await custPage.locator('[data-testid="board-weekday-discount-badge-pegboard_s"]').count();
      assert.equal(hasSmallOnHoliday, 0);
      const bodyTextHd = await custPage.locator('body').innerText();
      assert.equal(bodyTextHd.includes('小板'), false, 'Weekday-only small board must be hidden on holiday');
      assert.equal(bodyTextHd.includes('中板'), true, 'Holiday-enabled medium board must remain visible');

      await custCtx.close();
    }

    console.log('--- Round 64 E2E Passed! ---');
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (origPegS) {
      await prisma.equipmentConfig.update({
        where: { id: 'pegboard_s' },
        data: {
          weekday_enabled: origPegS.weekday_enabled,
          holiday_enabled: origPegS.holiday_enabled,
          self_enabled: origPegS.self_enabled,
          weekday_hourly_rate: origPegS.weekday_hourly_rate,
          weekday_daily_cap: origPegS.weekday_daily_cap
        }
      }).catch(() => {});
    }
    if (origPegM) {
      await prisma.equipmentConfig.update({
        where: { id: 'pegboard_m' },
        data: {
          weekday_enabled: origPegM.weekday_enabled,
          holiday_enabled: origPegM.holiday_enabled,
          self_enabled: origPegM.self_enabled,
          weekday_hourly_rate: origPegM.weekday_hourly_rate,
          weekday_daily_cap: origPegM.weekday_daily_cap
        }
      }).catch(() => {});
    }
    await prisma.session.deleteMany({ where: { session_date: dateOnly(emptyDateStr) } }).catch(() => {});
    if (createdSessionIds.length > 0) {
      await prisma.session.deleteMany({ where: { id: { in: createdSessionIds } } }).catch(() => {});
    }
    await prisma.dailySetting.deleteMany({ where: { date: { in: createdDates } } }).catch(() => {});
    if (customerUser?.id) await prisma.user.delete({ where: { id: customerUser.id } }).catch(() => {});
    if (adminUser?.id) await prisma.adminUser.delete({ where: { id: adminUser.id } }).catch(() => {});
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error('Round 64 E2E FAILED:', err);
  process.exit(1);
});
