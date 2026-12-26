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

const { ensureFreshDbSeeded } = await import('../helpers/seedFreshDb.js');
const { toTaipeiDateString, dateOnly } = await import('../../../shared/time.js');
const jwt = require('../../../backend/node_modules/jsonwebtoken');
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
  await page.waitForURL((url) => url.pathname.includes('/admin/') && !url.pathname.includes('/login'), { timeout: 15000 });
  await page.waitForLoadState('networkidle');
}

async function run() {
  console.log('--- Starting Round 65 SelfGuide Sheet, Collapsed InfoCard & Price Sync E2E ---');
  await ensureFreshDbSeeded(prisma);

  const TS = Date.now();
  const todayStr = toTaipeiDateString(new Date());

  // Pick a future weekday (+10..+20 days, Wednesday) for booking self-service test
  let selfDateStr = '';
  for (let off = 10; off <= 20; off++) {
    const cand = shiftYmd(todayStr, off);
    const dt = new Date(`${cand}T12:00:00Z`);
    if (dt.getUTCDay() === 3) {
      selfDateStr = cand;
      break;
    }
  }
  const promoEndStr = shiftYmd(selfDateStr, 2);
  const selfDate = dateOnly(selfDateStr);
  const todayDate = dateOnly(todayStr);
  const [, sMonth, sDay] = selfDateStr.split('-').map(Number);

  const adminPassword = `r65_e2e_adm_${TS}`;
  let adminStaff = null;
  let customerUser = null;
  let origGlobal = null;
  let origTodayDs = null;
  let origSelfDs = null;
  const createdSessionIds = [];
  let browser = null;

  try {
    origGlobal = await prisma.globalSetting.findUnique({ where: { id: 1 } });
    await prisma.globalSetting.update({
      where: { id: 1 },
      data: {
        weekday_hourly_price: 100,
        weekday_unlimited_price: 550,
        weekend_hourly_price: 150,
        weekend_unlimited_price: 800,
        self_weekday_hourly_price: null,
        self_weekday_unlimited_price: null,
        self_weekend_hourly_price: null,
        self_weekend_unlimited_price: null,
        show_price_cards: true,
        enable_preview_page: true,
      },
    });

    origTodayDs = await prisma.dailySetting.findUnique({ where: { date: todayDate } });
    origSelfDs = await prisma.dailySetting.findUnique({ where: { date: selfDate } });

    await prisma.dailySetting.upsert({
      where: { date: todayDate },
      update: {
        is_self_service: false,
        day_type: 'weekday',
        price_type: 'weekday',
        hourly_price: null,
        unlimited_price: null,
        allow_unlimited: true,
      },
      create: {
        date: todayDate,
        is_self_service: false,
        day_type: 'weekday',
        price_type: 'weekday',
        hourly_price: null,
        unlimited_price: null,
        allow_unlimited: true,
      },
    });

    await prisma.dailySetting.upsert({
      where: { date: selfDate },
      update: {
        is_self_service: true,
        day_type: 'self',
        price_type: 'weekday',
        self_allow_hourly: false,
        hourly_price: null,
        unlimited_price: null,
        allow_unlimited: true,
      },
      create: {
        date: selfDate,
        is_self_service: true,
        day_type: 'self',
        price_type: 'weekday',
        self_allow_hourly: false,
        hourly_price: null,
        unlimited_price: null,
        allow_unlimited: true,
      },
    });

    for (const [st, et] of [['13:00', '14:00'], ['14:00', '15:00'], ['15:00', '16:00']]) {
      const existing = await prisma.session.findUnique({
        where: { session_date_start_time: { session_date: selfDate, start_time: st } },
      });
      if (!existing) {
        const created = await prisma.session.create({
          data: { session_date: selfDate, start_time: st, end_time: et, max_capacity: 16 },
        });
        createdSessionIds.push(created.id);
      } else if (existing.closed_at) {
        await prisma.session.update({
          where: { id: existing.id },
          data: { closed_at: null, closed_by: null },
        });
      }
    }

    adminStaff = await prisma.adminUser.create({
      data: {
        name: `R65_E2E_Admin_${TS}`,
        password: adminPassword,
        role: 'staff',
        permissions: ['sessions', 'settings'],
        is_active: true,
      },
    });

    customerUser = await prisma.user.create({
      data: {
        line_user_id: `r65_e2e_user_${TS}`,
        name: `R65測試客_${TS}`,
        phone: `09855${String(TS).slice(-5)}`, // check-secrets: fake-data
      },
    });
    const customerToken = jwt.sign(
      { id: customerUser.id, typ: 'customer', role: 'customer', line_user_id: customerUser.line_user_id, name: customerUser.name },
      JWT_SECRET,
      { expiresIn: '2h' }
    );

    browser = await chromium.launch({ headless: HEADLESS });

    // =========================================================================
    // Test 1: SelfServiceInfoCard collapsed by default, inline toggle, and BottomSheet modal
    //         (across 375x812 & 1440x900 viewports) + SessionsPage button does NOT submit form
    // =========================================================================
    for (const vp of [
      { name: 'mobile', width: 375, height: 812, mobile: true },
      { name: 'desktop', width: 1440, height: 900, mobile: false },
    ]) {
      const custCtx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        isMobile: vp.mobile,
        hasTouch: vp.mobile,
      });
      await custCtx.addInitScript((tok) => {
        try {
          sessionStorage.setItem('shiguang_auth_token', tok);
          sessionStorage.removeItem('shiguang_booking_draft');
        } catch {}
      }, customerToken);
      const page = await custCtx.newPage();

      await page.goto(`${BASE_URL}/booking`, { waitUntil: 'networkidle' });
      const dayBtn = page.locator(`button[aria-label*="${sMonth} 月 ${sDay} 日"]`).first();
      await dayBtn.waitFor({ state: 'visible', timeout: 10000 });
      await dayBtn.click();

      const infoCard = page.getByTestId('self-service-info-card');
      await infoCard.waitFor({ state: 'visible', timeout: 8000 });
      assert.equal(await page.getByTestId('self-info-rules-list').count(), 0, `[${vp.name}] Rules list must be collapsed by default`);

      const cardBox = await infoCard.boundingBox();
      assert.ok(cardBox && cardBox.height < 210, `[${vp.name}] Collapsed info card height too tall: ${cardBox?.height}`);

      // Select arrival time 14:00 before opening rule/sheet
      const slotBtn = page.locator('button:has-text("14:00")').first();
      await slotBtn.waitFor({ state: 'visible', timeout: 8000 });
      await slotBtn.click();

      // Toggle rules inline
      await page.getByTestId('self-info-toggle-btn').click();
      await page.getByTestId('self-info-rules-list').waitFor({ state: 'visible', timeout: 5000 });
      assert.ok((await page.getByTestId('self-info-rules-list').innerText()).includes('燙豆區'));
      await page.getByTestId('self-info-toggle-btn').click();
      await page.getByTestId('self-info-rules-list').waitFor({ state: 'hidden', timeout: 5000 });

      // Open guide modal sheet
      await page.getByTestId('self-info-open-guide-btn').click();
      const guideSheet = page.getByTestId('self-guide-sheet');
      await guideSheet.waitFor({ state: 'visible', timeout: 8000 });
      assert.ok((await guideSheet.innerText()).includes('抵達門口怎麼開門'));

      const sheetOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      assert.equal(sheetOverflow, false, `[${vp.name}] SelfServiceGuideSheet should have zero horizontal overflow`);

      // Close via "我知道了" button and verify selected slot/day remain intact
      await page.getByTestId('self-guide-sheet-close-btn').click();
      await guideSheet.waitFor({ state: 'hidden', timeout: 5000 });
      await page.getByTestId('self-unlimited-closing-line').waitFor({ state: 'visible', timeout: 5000 });

      await custCtx.close();
    }

    // Verify SessionsPage preview card buttons do NOT trigger form submission
    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const adminPage = await adminCtx.newPage();
    await adminLogin(adminPage, adminPassword);
    await adminPage.goto(`${BASE_URL}/admin/sessions`, { waitUntil: 'networkidle' });

    const dateInput = adminPage.locator('input[type="date"]').first();
    await dateInput.fill(selfDateStr);
    await adminPage.waitForTimeout(400);

    let saveDailyPutCount = 0;
    adminPage.on('request', (req) => {
      if (req.method() === 'PUT' && req.url().includes('/api/daily-settings/')) {
        saveDailyPutCount += 1;
      }
    });
    const previewCard = adminPage.getByTestId('self-service-info-card');
    await previewCard.waitFor({ state: 'visible', timeout: 8000 });
    await previewCard.getByTestId('self-info-toggle-btn').click();
    await adminPage.getByTestId('self-info-rules-list').waitFor({ state: 'visible', timeout: 5000 });
    await previewCard.getByTestId('self-info-open-guide-btn').click();
    await adminPage.getByTestId('self-guide-sheet').waitFor({ state: 'visible', timeout: 8000 });
    await adminPage.getByTestId('self-guide-sheet-close-btn').click();
    await adminPage.getByTestId('self-guide-sheet').waitFor({ state: 'hidden', timeout: 5000 });
    assert.equal(saveDailyPutCount, 0, 'Preview buttons inside SessionsPage must not trigger form submit');

    // =========================================================================
    // Test 2: PricePeriod show_in_price_info (default false -> true) + 4-bucket sync & no duplicate brown banner
    // =========================================================================
    await adminPage.getByTestId('price-periods-add-btn').click();
    await adminPage.getByTestId('price-period-modal').waitFor({ state: 'visible', timeout: 5000 });

    const showCheckbox = adminPage.getByTestId('pp-input-show-in-price-info');
    assert.equal(await showCheckbox.isChecked(), false, 'show_in_price_info checkbox must default to unchecked');

    await adminPage.getByTestId('pp-input-name').fill('平日半自助日優惠');
    await adminPage.getByTestId('pp-input-start-date').fill(todayStr);
    await adminPage.getByTestId('pp-input-end-date').fill(promoEndStr);
    await adminPage.getByTestId('pp-select-day-scope').selectOption('self');
    for (const d of [1, 2, 3, 4, 5]) {
      await adminPage.getByTestId(`pp-dow-btn-${d}`).click();
    }
    await adminPage.getByTestId('pp-input-unlimited-price').fill('420');
    await adminPage.getByTestId('pp-submit-btn').click();
    await adminPage.getByTestId('price-period-modal').waitFor({ state: 'hidden', timeout: 10000 });

    const createdPeriod = await prisma.pricePeriod.findFirst({
      where: { name: '平日半自助日優惠' },
      orderBy: { id: 'desc' },
    });
    assert.ok(createdPeriod);
    assert.equal(createdPeriod.show_in_price_info, false);
    assert.equal(await adminPage.getByTestId(`pp-public-badge-${createdPeriod.id}`).count(), 0);

    // Check Customer Home & PriceInfoSheet (375x812 & 1440x900) while show_in_price_info=false
    for (const vp of [
      { name: 'mobile', width: 375, height: 812, mobile: true },
      { name: 'desktop', width: 1440, height: 900, mobile: false },
    ]) {
      const guestCtx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        isMobile: vp.mobile,
        hasTouch: vp.mobile,
      });
      const guestPage = await guestCtx.newPage();
      await guestPage.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });

      const selfNote = guestPage.getByTestId('price-card-self-note');
      await selfNote.waitFor({ state: 'visible', timeout: 10000 });
      assert.ok((await selfNote.innerText()).includes('420'), `[${vp.name}] PriceCard self note should sync 420`);

      await selfNote.getByRole('button', { name: '價格說明' }).click();
      await guestPage.getByTestId('price-info-self-section').waitFor({ state: 'visible', timeout: 8000 });
      assert.equal(await guestPage.getByTestId('price-info-periods-section').count(), 0, `[${vp.name}] Bottom periods section must stay hidden when unchecked`);
      assert.equal(await guestPage.getByTestId('price-info-special-banner').count(), 0, `[${vp.name}] Must NOT show duplicate top special banner`);
      const badgeText = await guestPage.getByTestId('price-table-period-badge-self_weekday').innerText();
      assert.ok(badgeText.includes('平日半自助日優惠'));
      const selfSectionText = await guestPage.getByTestId('price-info-self-section').innerText();
      assert.ok(selfSectionText.includes('420') && selfSectionText.includes('當日不限時'));

      const overflow = await guestPage.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      assert.equal(overflow, false, `[${vp.name}] PriceInfoSheet should have zero horizontal overflow`);

      // Also visit /booking on selfDateStr and open PriceInfoSheet -> verify NO duplicate top special banner!
      await guestPage.addInitScript((tok) => {
        try {
          sessionStorage.setItem('shiguang_auth_token', tok);
          sessionStorage.removeItem('shiguang_booking_draft');
        } catch {}
      }, customerToken);
      await guestPage.goto(`${BASE_URL}/booking`, { waitUntil: 'networkidle' });
      const selfDayBtn = guestPage.locator(`button[aria-label*="${sMonth} 月 ${sDay} 日"]`).first();
      await selfDayBtn.waitFor({ state: 'visible', timeout: 10000 });
      await selfDayBtn.click();
      await guestPage.getByRole('button', { name: '價格說明' }).first().click();
      await guestPage.getByTestId('price-table-period-badge-self_weekday').waitFor({ state: 'visible', timeout: 8000 });
      assert.equal(await guestPage.getByTestId('price-info-special-banner').count(), 0, `[${vp.name}] Booking PriceInfoSheet should NOT duplicate top special banner when synced to 平日半自助`);

      await guestCtx.close();
    }

    // Back in admin: edit period to check show_in_price_info -> verify badge & customer bottom section
    await adminPage.getByTestId(`pp-edit-btn-${createdPeriod.id}`).click();
    await adminPage.getByTestId('price-period-modal').waitFor({ state: 'visible', timeout: 5000 });
    await adminPage.getByTestId('pp-input-show-in-price-info').check();
    await adminPage.getByTestId('pp-submit-btn').click();
    await adminPage.getByTestId('price-period-modal').waitFor({ state: 'hidden', timeout: 10000 });
    await adminPage.getByTestId(`pp-public-badge-${createdPeriod.id}`).waitFor({ state: 'visible', timeout: 5000 });

    const verifyCtx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    const verifyPage = await verifyCtx.newPage();
    await verifyPage.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    await verifyPage.getByRole('button', { name: '價格說明' }).first().click();
    const periodsSec = verifyPage.getByTestId('price-info-periods-section');
    await periodsSec.waitFor({ state: 'visible', timeout: 8000 });
    assert.ok((await periodsSec.innerText()).includes('平日半自助日優惠'));

    await verifyCtx.close();
    await adminCtx.close();
    console.log('✅ Round 65 E2E passed!');
  } finally {
    if (browser) await browser.close().catch(() => {});
    await prisma.pricePeriod.deleteMany({ where: { name: '平日半自助日優惠' } }).catch(() => {});
    if (createdSessionIds.length > 0) {
      await prisma.session.deleteMany({ where: { id: { in: createdSessionIds } } }).catch(() => {});
    }
    if (origTodayDs) {
      await prisma.dailySetting.update({
        where: { date: todayDate },
        data: {
          is_self_service: origTodayDs.is_self_service,
          day_type: origTodayDs.day_type,
          price_type: origTodayDs.price_type,
          hourly_price: origTodayDs.hourly_price,
          unlimited_price: origTodayDs.unlimited_price,
          allow_unlimited: origTodayDs.allow_unlimited,
        },
      }).catch(() => {});
    } else {
      await prisma.dailySetting.deleteMany({ where: { date: todayDate } }).catch(() => {});
    }
    if (origSelfDs) {
      await prisma.dailySetting.update({
        where: { date: selfDate },
        data: {
          is_self_service: origSelfDs.is_self_service,
          day_type: origSelfDs.day_type,
          price_type: origSelfDs.price_type,
          self_allow_hourly: origSelfDs.self_allow_hourly,
          hourly_price: origSelfDs.hourly_price,
          unlimited_price: origSelfDs.unlimited_price,
          allow_unlimited: origSelfDs.allow_unlimited,
        },
      }).catch(() => {});
    } else {
      await prisma.dailySetting.deleteMany({ where: { date: selfDate } }).catch(() => {});
    }
    if (customerUser?.id) await prisma.user.delete({ where: { id: customerUser.id } }).catch(() => {});
    if (adminStaff?.id) await prisma.adminUser.delete({ where: { id: adminStaff.id } }).catch(() => {});
    if (origGlobal) {
      await prisma.globalSetting.update({
        where: { id: origGlobal.id },
        data: {
          weekday_hourly_price: origGlobal.weekday_hourly_price,
          weekday_unlimited_price: origGlobal.weekday_unlimited_price,
          weekend_hourly_price: origGlobal.weekend_hourly_price,
          weekend_unlimited_price: origGlobal.weekend_unlimited_price,
          self_weekday_hourly_price: origGlobal.self_weekday_hourly_price,
          self_weekday_unlimited_price: origGlobal.self_weekday_unlimited_price,
          self_weekend_hourly_price: origGlobal.self_weekend_hourly_price,
          self_weekend_unlimited_price: origGlobal.self_weekend_unlimited_price,
          show_price_cards: origGlobal.show_price_cards,
          enable_preview_page: origGlobal.enable_preview_page,
        },
      }).catch(() => {});
    }
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error('❌ Round 65 E2E failed:', err);
  process.exit(1);
});
