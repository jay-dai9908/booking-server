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
const { PrismaClient } = require('../../../backend/node_modules/@prisma/client/index.js');

const testDbUrl =
  process.env.TEST_DATABASE_URL ||
  'postgresql://user:password@localhost:5432/booking_db_test?schema=public';
const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl.trim() } } });

const BASE_URL = process.env.BASE_URL || 'http://localhost:5173';
const HEADLESS = process.env.HEADLESS !== 'false';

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
  console.log('--- Starting Round 63 PricePeriod Admin & Customer E2E ---');
  await ensureFreshDbSeeded(prisma);

  const TS = Date.now();
  const todayStr = toTaipeiDateString(new Date());
  const tomorrowStr = shiftYmd(todayStr, 1);
  const nextWeekStr = shiftYmd(todayStr, 6);
  const todayDate = dateOnly(todayStr);
  const tomorrowDate = dateOnly(tomorrowStr);

  const adminPassword = `r63_e2e_adm_${TS}`;
  const createdRefs = [];
  const createdSessionIds = [];
  let adminStaff = null;
  let customerUser = null;
  let origGlobal = null;
  let origTodayDs = null;
  let origTomorrowDs = null;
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
        show_price_cards: true,
        enable_preview_page: true,
      },
    });

    origTodayDs = await prisma.dailySetting.findUnique({ where: { date: todayDate } });
    origTomorrowDs = await prisma.dailySetting.findUnique({ where: { date: tomorrowDate } });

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
      where: { date: tomorrowDate },
      update: {
        is_self_service: false,
        day_type: 'weekday',
        price_type: 'weekday',
        hourly_price: null,
        unlimited_price: null,
        allow_unlimited: true,
      },
      create: {
        date: tomorrowDate,
        is_self_service: false,
        day_type: 'weekday',
        price_type: 'weekday',
        hourly_price: null,
        unlimited_price: null,
        allow_unlimited: true,
      },
    });

    adminStaff = await prisma.adminUser.create({
      data: {
        name: `R63_E2E_Admin_${TS}`,
        password: adminPassword,
        role: 'staff',
        permissions: ['sessions', 'settings'],
        is_active: true,
      },
    });

    customerUser = await prisma.user.create({
      data: {
        line_user_id: `r63_e2e_user_${TS}`,
        name: 'R63 E2E 顧客',
        phone: `09876${String(TS).slice(-5)}`, // check-secrets: fake-data
      },
    });

    const ensureSession = async (sessionDate, startTime, endTime) => {
      const existing = await prisma.session.findUnique({
        where: { session_date_start_time: { session_date: sessionDate, start_time: startTime } },
      });
      if (existing) return existing;
      const created = await prisma.session.create({
        data: { session_date: sessionDate, start_time: startTime, end_time: endTime, max_capacity: 20 },
      });
      createdSessionIds.push(created.id);
      return created;
    };
    await ensureSession(todayDate, '14:00', '15:00');
    const sTom1 = await ensureSession(tomorrowDate, '14:00', '15:00');
    const sTom2 = await ensureSession(tomorrowDate, '15:00', '16:00');

    const unpaidRef = `r63-e2e-unpaid-${TS}`;
    const paidRef = `r63-e2e-paid-${TS}`;
    createdRefs.push(unpaidRef, paidRef);

    await prisma.reservation.createMany({
      data: [
        {
          booking_ref: unpaidRef,
          session_id: sTom1.id,
          user_id: customerUser.id,
          pax: 1,
          status: 'confirmed',
          is_unlimited: false,
          is_paid: false,
          total_amount: 200,
          amount_due: 200,
          pricing_snapshot: { hourly: 100, unlimited: 550, allow_unlimited: true, is_weekend: false },
          checkout_details: { version: 2, persons: [{ person_no: 1, mode: 'hourly' }] },
        },
        {
          booking_ref: unpaidRef,
          session_id: sTom2.id,
          user_id: customerUser.id,
          pax: 1,
          status: 'confirmed',
          is_unlimited: false,
          is_paid: false,
          total_amount: 200,
          amount_due: 200,
          pricing_snapshot: { hourly: 100, unlimited: 550, allow_unlimited: true, is_weekend: false },
          checkout_details: { version: 2, persons: [{ person_no: 1, mode: 'hourly' }] },
        },
        {
          booking_ref: paidRef,
          session_id: sTom1.id,
          user_id: customerUser.id,
          pax: 1,
          status: 'confirmed',
          is_unlimited: false,
          is_paid: true,
          billing_status: 'paid',
          total_amount: 100,
          amount_due: 100,
          amount_received: 100,
          pricing_snapshot: { hourly: 100, unlimited: 550, allow_unlimited: true, is_weekend: false },
        },
      ],
    });

    browser = await chromium.launch({ headless: HEADLESS });

    // =========================================================================
    // Part 1: Admin creates PricePeriod with optional sync of unpaid booking
    // =========================================================================
    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const adminPage = await adminCtx.newPage();
    await adminLogin(adminPage, adminPassword);
    await adminPage.goto(`${BASE_URL}/admin/sessions`, { waitUntil: 'networkidle' });

    const panel = adminPage.getByTestId('price-periods-panel');
    await panel.waitFor({ state: 'visible', timeout: 10000 });

    await adminPage.getByTestId('price-periods-add-btn').click();
    await adminPage.getByTestId('price-period-modal').waitFor({ state: 'visible', timeout: 5000 });

    await adminPage.getByTestId('pp-input-name').fill('聖誕特價');
    await adminPage.getByTestId('pp-input-start-date').fill(todayStr);
    await adminPage.getByTestId('pp-input-end-date').fill(nextWeekStr);
    await adminPage.getByTestId('pp-input-hourly-price').fill('70');
    await adminPage.getByTestId('pp-input-unlimited-price').fill('400');
    await adminPage.getByTestId('pp-input-show-in-price-info').check();

    const syncCheckbox = adminPage.getByTestId('pp-sync-unpaid-checkbox');
    await syncCheckbox.waitFor({ state: 'visible', timeout: 10000 });
    const impactText = await adminPage.getByTestId('pp-impact-box').innerText();
    assert.ok(impactText.includes('預設不影響已預約訂單'));
    assert.ok(impactText.includes('1 筆一般日未付款預約調降為促銷價'));
    assert.ok(impactText.includes('另有 1 筆已付款或半自助預約維持原價不動'));

    await syncCheckbox.check();
    await adminPage.getByTestId('pp-submit-btn').click();
    await adminPage.getByTestId('price-period-modal').waitFor({ state: 'hidden', timeout: 10000 });

    const createdPeriod = await prisma.pricePeriod.findFirst({
      where: { name: '聖誕特價' },
      orderBy: { id: 'desc' },
    });
    assert.ok(createdPeriod, 'PricePeriod 聖誕特價 should exist in DB');

    await adminPage.getByTestId(`price-period-card-${createdPeriod.id}`).waitFor({ state: 'visible', timeout: 10000 });
    await adminPage.getByTestId(`pp-public-badge-${createdPeriod.id}`).waitFor({ state: 'visible', timeout: 5000 });
    const cardText = await adminPage.getByTestId(`price-period-card-${createdPeriod.id}`).innerText();
    assert.ok(cardText.includes('聖誕特價'));
    assert.ok(cardText.includes('進行中'));
    assert.ok(cardText.includes('NT$ 70'));
    assert.ok(cardText.includes('NT$ 400'));

    // Verify DB sync results: unpaid lowered to 140, paid untouched at 100
    const unpaidAfter = await prisma.reservation.findFirst({ where: { booking_ref: unpaidRef } });
    const paidAfter = await prisma.reservation.findFirst({ where: { booking_ref: paidRef } });
    assert.equal(unpaidAfter.total_amount, 140);
    assert.equal(unpaidAfter.pricing_snapshot?.hourly, 70);
    assert.equal(paidAfter.total_amount, 100);

    // Calendar dot & daily override banner for todayStr
    await adminPage.getByTestId(`period-dot-${todayStr}`).waitFor({ state: 'visible', timeout: 10000 });
    await adminPage.getByTestId(`admin-calendar-day-${todayStr}`).click();
    const banner = adminPage.getByTestId('daily-active-price-period-banner');
    await banner.waitFor({ state: 'visible', timeout: 10000 });
    assert.ok((await banner.innerText()).includes('聖誕特價'));

    // =========================================================================
    // Part 2: Customer Home & Preview show period name + PriceInfoSheet lists periods (375x812 & 1440x900)
    // =========================================================================
    for (const vp of [
      { name: 'mobile', width: 375, height: 812 },
      { name: 'desktop', width: 1440, height: 900 },
    ]) {
      const custCtx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const custPage = await custCtx.newPage();

      // Home page
      await custPage.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
      await custPage.getByText('聖誕特價').first().waitFor({ state: 'visible', timeout: 10000 });
      const homeBody = await custPage.locator('body').innerText();
      assert.ok(homeBody.includes('聖誕特價'), `[${vp.name}] Home should show period name 聖誕特價`);
      assert.ok(homeBody.includes('70'), `[${vp.name}] Home should show period hourly 70`);
      assert.ok(homeBody.includes('400'), `[${vp.name}] Home should show period unlimited 400`);

      const homeOverflow = await custPage.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      assert.equal(homeOverflow, false, `[${vp.name}] Home should have no horizontal overflow`);

      // Open PriceInfoSheet from Home
      await custPage.getByRole('button', { name: '價格說明' }).first().click();
      const periodsSection = custPage.getByTestId('price-info-periods-section');
      await periodsSection.waitFor({ state: 'visible', timeout: 10000 });
      assert.ok((await periodsSection.innerText()).includes('聖誕特價'));

      const sheetOverflow = await custPage.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      assert.equal(sheetOverflow, false, `[${vp.name}] PriceInfoSheet should have no horizontal overflow`);

      // Preview page
      await custPage.goto(`${BASE_URL}/preview`, { waitUntil: 'networkidle' });
      await custPage.getByText('聖誕特價').first().waitFor({ state: 'visible', timeout: 10000 });
      const previewOverflow = await custPage.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      assert.equal(previewOverflow, false, `[${vp.name}] Preview should have no horizontal overflow`);

      await custCtx.close();
    }

    // =========================================================================
    // Part 3: Admin Edit, End Early, Upcoming Create + Delete
    // =========================================================================
    await adminPage.getByTestId(`pp-edit-btn-${createdPeriod.id}`).click();
    await adminPage.getByTestId('price-period-modal').waitFor({ state: 'visible', timeout: 5000 });
    await adminPage.getByTestId('pp-input-name').fill('聖誕暖心價');
    await adminPage.getByTestId('pp-submit-btn').click();
    await adminPage.getByTestId('price-period-modal').waitFor({ state: 'hidden', timeout: 10000 });
    assert.ok((await adminPage.getByTestId(`price-period-card-${createdPeriod.id}`).innerText()).includes('聖誕暖心價'));

    await adminPage.getByTestId(`pp-end-early-btn-${createdPeriod.id}`).click();
    await adminPage.getByRole('button', { name: '確認立即結束' }).click();
    await adminPage.getByTestId(`price-period-card-${createdPeriod.id}`).waitFor({ state: 'hidden', timeout: 10000 });

    await adminPage.getByTestId('price-periods-tab-ended').click();
    await adminPage.getByTestId(`price-period-card-${createdPeriod.id}`).waitFor({ state: 'visible', timeout: 10000 });

    // Create upcoming and delete it
    await adminPage.getByTestId('price-periods-add-btn').click();
    await adminPage.getByTestId('pp-input-name').fill('未來測試檔期');
    await adminPage.getByTestId('pp-input-start-date').fill(tomorrowStr);
    await adminPage.getByTestId('pp-input-end-date').fill(nextWeekStr);
    await adminPage.getByTestId('pp-input-hourly-price').fill('90');
    await adminPage.getByTestId('pp-submit-btn').click();
    await adminPage.getByTestId('price-period-modal').waitFor({ state: 'hidden', timeout: 10000 });

    const upcomingPeriod = await prisma.pricePeriod.findFirst({
      where: { name: '未來測試檔期' },
      orderBy: { id: 'desc' },
    });
    assert.ok(upcomingPeriod);
    await adminPage.getByTestId('price-periods-tab-current').click();
    await adminPage.getByTestId(`pp-delete-btn-${upcomingPeriod.id}`).click();
    await adminPage.getByRole('button', { name: '確認刪除' }).click();
    await adminPage.getByTestId(`price-period-card-${upcomingPeriod.id}`).waitFor({ state: 'hidden', timeout: 10000 });

    await adminCtx.close();
    console.log('✅ Round 63 PricePeriod E2E passed!');
  } finally {
    if (browser) await browser.close().catch(() => {});
    await prisma.pricePeriod.deleteMany({
      where: { name: { in: ['聖誕特價', '聖誕暖心價', '未來測試檔期'] } },
    }).catch(() => {});
    if (createdRefs.length > 0) {
      await prisma.payment.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
      await prisma.bookingPerson.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
      await prisma.reservation.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    }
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
    if (origTomorrowDs) {
      await prisma.dailySetting.update({
        where: { date: tomorrowDate },
        data: {
          is_self_service: origTomorrowDs.is_self_service,
          day_type: origTomorrowDs.day_type,
          price_type: origTomorrowDs.price_type,
          hourly_price: origTomorrowDs.hourly_price,
          unlimited_price: origTomorrowDs.unlimited_price,
          allow_unlimited: origTomorrowDs.allow_unlimited,
        },
      }).catch(() => {});
    } else {
      await prisma.dailySetting.deleteMany({ where: { date: tomorrowDate } }).catch(() => {});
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
          show_price_cards: origGlobal.show_price_cards,
          enable_preview_page: origGlobal.enable_preview_page,
        },
      }).catch(() => {});
    }
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error('❌ Round 63 E2E failed:', err);
  process.exit(1);
});
