import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dotenv = require('../../../backend/node_modules/dotenv/lib/main.js');
dotenv.config({ path: path.resolve(__dirname, '../../../backend/.env') });

const { ensureFreshDbSeeded } = await import('../helpers/seedFreshDb.js');
const { toTaipeiDateString, dateOnly } = await import('../../../shared/time.js');

const jwt = require('../../../backend/node_modules/jsonwebtoken/index.js');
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
  console.log('--- Starting Round 62 Self-Default Pricing & Clipboard Fallback E2E ---');
  await ensureFreshDbSeeded(prisma);

  const TS = Date.now();
  const todayStr = toTaipeiDateString(new Date());
  const todayDate = dateOnly(todayStr);

  // Pick a future Wednesday (+14 to +21 days) so it's definitely weekday unless set
  let futureSelfStr = '';
  for (let offset = 10; offset <= 25; offset++) {
    const candidate = toTaipeiDateString(new Date(Date.now() + offset * 86400000));
    const dt = new Date(`${candidate}T00:00:00Z`);
    if (dt.getUTCDay() === 3) {
      futureSelfStr = candidate;
      break;
    }
  }
  const futureSelfDate = dateOnly(futureSelfStr);

  const testPhone = `0988${String(TS).slice(-6)}`;
  const adminPassword = `r62_adm_${TS}`;
  const createdRefs = [];
  const createdSessionIds = [];
  let adminStaff = null;
  let customerUser = null;
  let origGlobal = null;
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
        seat_layout_enabled: true,
        store_address: 'R62 測試地址',
        store_phone: '02-2345-6789',
      },
    });

    adminStaff = await prisma.adminUser.create({
      data: {
        name: `R62_Admin_${TS}`,
        password: adminPassword,
        role: 'staff',
        permissions: ['sessions', 'settings'],
        is_active: true,
      },
    });

    customerUser = await prisma.user.create({
      data: {
        name: `R62測試客_${TS}`,
        phone: testPhone,
        line_user_id: `r62_line_${TS}`,
      },
    });

    // Seed future self-service weekday (no daily price override!) + session
    await prisma.dailySetting.upsert({
      where: { date: futureSelfDate },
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
        date: futureSelfDate,
        is_self_service: true,
        day_type: 'self',
        price_type: 'weekday',
        self_allow_hourly: false,
        hourly_price: null,
        unlimited_price: null,
        allow_unlimited: true,
      },
    });
    const futureSess = await prisma.session.upsert({
      where: { session_date_start_time: { session_date: futureSelfDate, start_time: '13:00' } },
      update: { end_time: '14:00', max_capacity: 16, closed_at: null },
      create: { session_date: futureSelfDate, start_time: '13:00', end_time: '14:00', max_capacity: 16 },
    });
    createdSessionIds.push(futureSess.id);

    // Seed today checked-in self-service booking + future pending prepay booking for clipboard/LINE tests
    const todaySess = await prisma.session.upsert({
      where: { session_date_start_time: { session_date: todayDate, start_time: '00:00' } },
      update: { end_time: '23:59', max_capacity: 16, closed_at: null },
      create: { session_date: todayDate, start_time: '00:00', end_time: '23:59', max_capacity: 16 },
    });
    createdSessionIds.push(todaySess.id);
    await prisma.dailySetting.upsert({
      where: { date: todayDate },
      update: { is_self_service: true, day_type: 'self', iron_mode: 'today' },
      create: { date: todayDate, is_self_service: true, day_type: 'self', iron_mode: 'today' },
    });

    const checkedInRef = crypto.randomUUID();
    createdRefs.push(checkedInRef);
    await prisma.reservation.create({
      data: {
        booking_ref: checkedInRef,
        session_id: todaySess.id,
        user_id: customerUser.id,
        pax: 2,
        status: 'confirmed',
        is_unlimited: true,
        is_self_service: true,
        checked_in_at: new Date(),
        billing_status: 'paid',
        assigned_seats: [],
      },
    });
    await prisma.bookingPrepay.create({
      data: {
        booking_ref: checkedInRef,
        user_id: customerUser.id,
        total_amount: 900,
        amount_due: 0,
        status: 'verified',
        deadline_at: new Date(Date.now() + 86400000),
        settled_at: new Date(),
        verified_at: new Date(),
      },
    });

    const pendingRef = crypto.randomUUID();
    createdRefs.push(pendingRef);
    await prisma.reservation.create({
      data: {
        booking_ref: pendingRef,
        session_id: futureSess.id,
        user_id: customerUser.id,
        pax: 1,
        status: 'confirmed',
        is_unlimited: true,
        is_self_service: true,
        total_amount: 450,
      },
    });
    await prisma.bookingPrepay.create({
      data: {
        booking_ref: pendingRef,
        user_id: customerUser.id,
        total_amount: 450,
        amount_due: 450,
        status: 'pending_payment',
        payment_method_code: 'ctbc_pool',
        assigned_pool_account: '822-000999888777',
        deadline_at: new Date(Date.now() + 86400000),
      },
    });

    browser = await chromium.launch({ headless: HEADLESS });

    // =========================================================================
    // Part A1: Admin /admin/settings save & persist + /admin/sessions display
    // =========================================================================
    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const adminPage = await adminCtx.newPage();
    await adminLogin(adminPage, adminPassword);

    await adminPage.goto(`${BASE_URL}/admin/settings`, { waitUntil: 'networkidle' });
    await adminPage.locator('[data-testid="input-self_weekday_hourly_price"]').fill('90');
    await adminPage.locator('[data-testid="input-self_weekday_unlimited_price"]').fill('450');
    await adminPage.locator('[data-testid="input-self_weekend_hourly_price"]').fill('140');
    await adminPage.locator('[data-testid="input-self_weekend_unlimited_price"]').fill('680');

    await adminPage.getByRole('button', { name: '儲存全店預設價格' }).click();
    await adminPage.locator('[data-testid="settings-toast"]').waitFor({ state: 'visible', timeout: 8000 });

    await adminPage.reload({ waitUntil: 'networkidle' });
    assert.equal(await adminPage.locator('[data-testid="input-self_weekday_hourly_price"]').inputValue(), '90');
    assert.equal(await adminPage.locator('[data-testid="input-self_weekday_unlimited_price"]').inputValue(), '450');
    assert.equal(await adminPage.locator('[data-testid="input-self_weekend_hourly_price"]').inputValue(), '140');
    assert.equal(await adminPage.locator('[data-testid="input-self_weekend_unlimited_price"]').inputValue(), '680');

    await adminPage.goto(`${BASE_URL}/admin/sessions`, { waitUntil: 'networkidle' });
    const readonlySelf = adminPage.locator('[data-testid="readonly-self-prices"]');
    await readonlySelf.waitFor({ state: 'visible', timeout: 8000 });
    const readonlyText = await readonlySelf.innerText();
    assert.ok(readonlyText.includes('NT$ 90') && readonlyText.includes('NT$ 450'));
    assert.ok(readonlyText.includes('NT$ 140') && readonlyText.includes('NT$ 680'));

    // Select futureSelfStr on SessionsPage date input -> placeholder shows 半自助平日預設（NT$ 90 / NT$ 450）
    const dateInput = adminPage.locator('input[type="date"]').first();
    await dateInput.fill(futureSelfStr);
    await adminPage.waitForTimeout(500);
    const hourlyPh = await adminPage.locator('[data-testid="daily-hourly-override-input"]').getAttribute('placeholder');
    const unlimitedPh = await adminPage.locator('[data-testid="daily-unlimited-override-input"]').getAttribute('placeholder');
    assert.ok(hourlyPh?.includes('半自助平日預設') && hourlyPh?.includes('90'), `Unexpected hourly placeholder: ${hourlyPh}`);
    assert.ok(unlimitedPh?.includes('半自助平日預設') && unlimitedPh?.includes('450'), `Unexpected unlimited placeholder: ${unlimitedPh}`);
    console.log('✅ Verified Part A1: SettingsPage save/reload + SessionsPage readonly & dynamic placeholders');

    // =========================================================================
    // Part A2: Customer Home & Preview PriceCard + PriceInfoSheet (Desktop & 390px Mobile)
    // =========================================================================
    const [, fMonthStr, fDayStr] = futureSelfStr.split('-');
    const fMonth = Number(fMonthStr);
    const fDay = Number(fDayStr);
    const selfDateBtnName = new RegExp(`${fMonth} 月 ${fDay} 日 .*半自助`);

    for (const vp of [{ width: 390, height: 844, mobile: true }, { width: 1280, height: 900, mobile: false }]) {
      const guestCtx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        isMobile: vp.mobile,
        hasTouch: vp.mobile,
      });
      const guestPage = await guestCtx.newPage();
      await guestPage.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
      const selfNote = guestPage.locator('[data-testid="price-card-self-note"]');
      await selfNote.waitFor({ state: 'visible', timeout: 10000 });
      const noteText = await selfNote.innerText();
      assert.ok(noteText.includes('450') && noteText.includes('680'));

      await selfNote.getByRole('button', { name: '價格說明' }).click();
      const infoSelf = guestPage.locator('[data-testid="price-info-self-section"]');
      await infoSelf.waitFor({ state: 'visible', timeout: 5000 });
      const infoSelfText = await infoSelf.innerText();
      assert.ok(infoSelfText.includes('平日半自助') && infoSelfText.includes('450'));
      assert.ok(infoSelfText.includes('假日半自助') && infoSelfText.includes('680'));

      // Visit /preview and pick futureSelfStr -> verifies PriceCard for self-service day (no hourly)
      await guestPage.goto(`${BASE_URL}/preview`, { waitUntil: 'networkidle' });
      const targetDateBtn = guestPage.getByRole('button', { name: selfDateBtnName }).first();
      await targetDateBtn.waitFor({ state: 'visible', timeout: 10000 });
      await targetDateBtn.click();
      await guestPage.getByText('半自助日（平日）').first().waitFor({ state: 'visible', timeout: 8000 });
      await guestPage.getByText('半自助日僅開放不限時').first().waitFor({ state: 'visible', timeout: 5000 });
      const previewBodyText = await guestPage.locator('body').innerText();
      assert.ok(previewBodyText.includes('450'), 'Preview PriceCard missing 450 self weekday unlimited price');

      if (vp.mobile) {
        const overflow = await guestPage.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));
        assert.ok(overflow.scrollWidth <= overflow.clientWidth, `Mobile overflow on Preview: ${overflow.scrollWidth} > ${overflow.clientWidth}`);
      }
      await guestCtx.close();
    }

    // Clear all 4 back to empty -> save -> PriceInfoSheet reverts to normal 2 columns
    await adminPage.goto(`${BASE_URL}/admin/settings`, { waitUntil: 'networkidle' });
    await adminPage.locator('[data-testid="input-self_weekday_hourly_price"]').fill('');
    await adminPage.locator('[data-testid="input-self_weekday_unlimited_price"]').fill('');
    await adminPage.locator('[data-testid="input-self_weekend_hourly_price"]').fill('');
    await adminPage.locator('[data-testid="input-self_weekend_unlimited_price"]').fill('');
    await adminPage.getByRole('button', { name: '儲存全店預設價格' }).click();
    await adminPage.locator('[data-testid="settings-toast"]').waitFor({ state: 'visible', timeout: 8000 });

    const verifyClearedPage = await adminCtx.newPage();
    await verifyClearedPage.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    assert.equal(await verifyClearedPage.locator('[data-testid="price-card-self-note"]').count(), 0);
    await adminCtx.close();
    console.log('✅ Verified Part A2: PriceCard + PriceInfoSheet self section & revert on clear');

    // =========================================================================
    // Part B: Clipboard fallback & LINE share (390px Mobile HTTP / LINE WebView sim)
    // =========================================================================
    const customerToken = jwt.sign(
      { id: customerUser.id, role: 'customer', typ: 'customer', name: customerUser.name, phone: customerUser.phone },
      JWT_SECRET,
      { expiresIn: '1d' }
    );

    // (a) navigator.clipboard = undefined, document.execCommand('copy') succeeds -> success toast
    const ctxExecOk = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    await ctxExecOk.addInitScript((tok) => {
      try {
        sessionStorage.setItem('shiguang_auth_token', tok);
      } catch {}
      Object.defineProperty(navigator, 'clipboard', {
        value: undefined,
        configurable: true,
      });
      window.__copiedLog = [];
      document.execCommand = function (cmd) {
        if (cmd === 'copy') {
          const active = document.activeElement;
          window.__copiedLog.push(active?.value || '');
          return true;
        }
        return false;
      };
    }, customerToken);

    const pageOk = await ctxExecOk.newPage();
    await pageOk.goto(`${BASE_URL}/history?tab=bookings`, { waitUntil: 'networkidle' });
    const inCard = pageOk.locator(`[data-testid="entry-pass-in-${checkedInRef}"]`);
    await inCard.waitFor({ state: 'visible', timeout: 12000 });

    // Verify LINE share button href encodes guide text + /guide/self-service
    const lineShareBtn = inCard.locator('[data-testid="entry-pass-line-share-btn"]');
    await lineShareBtn.waitFor({ state: 'visible', timeout: 5000 });
    const lineHref = await lineShareBtn.getAttribute('href');
    assert.ok(lineHref?.startsWith('https://line.me/R/share?text='), `Bad LINE share href: ${lineHref}`);
    const decodedShare = decodeURIComponent(lineHref.replace('https://line.me/R/share?text=', ''));
    assert.ok(decodedShare.includes('/guide/self-service'), 'LINE share payload missing /guide/self-service');

    // Click copy companion guide -> execCommand path succeeds & toast appears
    await inCard.locator('[data-testid="entry-pass-copy-companion-btn"]').click();
    await pageOk.getByText('已複製給同行友人的進場指南').waitFor({ state: 'visible', timeout: 5000 });
    const copiedLog = await pageOk.evaluate(() => window.__copiedLog);
    assert.ok(copiedLog.some((t) => t.includes('/guide/self-service')), 'execCommand did not receive companion guide text');

    // Verify mobile zero overflow on HistoryPage
    const histOverflow = await pageOk.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    assert.ok(histOverflow.scrollWidth <= histOverflow.clientWidth, `History mobile overflow: ${histOverflow.scrollWidth} > ${histOverflow.clientWidth}`);
    await ctxExecOk.close();
    console.log('✅ Verified Part B(a): execCommand fallback + LINE share URL encoding');

    // (b) navigator.clipboard = undefined AND document.execCommand returns false -> CopyFallbackSheet opens
    const ctxFail = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    await ctxFail.addInitScript((tok) => {
      try {
        sessionStorage.setItem('shiguang_auth_token', tok);
      } catch {}
      Object.defineProperty(navigator, 'clipboard', {
        value: undefined,
        configurable: true,
      });
      document.execCommand = () => false;
    }, customerToken);

    const pageFail = await ctxFail.newPage();
    await pageFail.goto(`${BASE_URL}/history?tab=bookings`, { waitUntil: 'networkidle' });
    const inCardFail = pageFail.locator(`[data-testid="entry-pass-in-${checkedInRef}"]`);
    await inCardFail.waitFor({ state: 'visible', timeout: 12000 });

    await inCardFail.locator('[data-testid="entry-pass-copy-companion-btn"]').click();
    const fallbackTextarea = pageFail.locator('[data-testid="copy-fallback-textarea"]');
    await fallbackTextarea.waitFor({ state: 'visible', timeout: 5000 });
    const fallbackTextVal = await fallbackTextarea.inputValue();
    assert.ok(fallbackTextVal.includes('/guide/self-service'), 'Fallback textarea missing /guide/self-service');

    const fallbackLineBtn = pageFail.locator('[data-testid="copy-fallback-line-share-btn"]');
    await fallbackLineBtn.waitFor({ state: 'visible', timeout: 5000 });
    const fallbackLineHref = await fallbackLineBtn.getAttribute('href');
    assert.ok(fallbackLineHref?.startsWith('https://line.me/R/share?text='));

    await pageFail.locator('[data-testid="copy-fallback-select-btn"]').click();
    await pageFail.getByRole('button', { name: '關閉' }).click();
    await fallbackTextarea.waitFor({ state: 'hidden', timeout: 5000 });

    // Also test copy account button on pending booking's PrepayTransferCard opens CopyFallbackSheet
    const copyAccBtn = pageFail.locator('button[aria-label="複製帳號"]').first();
    await copyAccBtn.waitFor({ state: 'visible', timeout: 5000 });
    await copyAccBtn.click();
    await fallbackTextarea.waitFor({ state: 'visible', timeout: 5000 });
    const acctVal = await fallbackTextarea.inputValue();
    assert.equal(acctVal, '822-000999888777');
    await ctxFail.close();
    console.log('✅ Verified Part B(b): CopyFallbackSheet opens for companion guide and bank account when execCommand fails');
  } finally {
    if (browser) await browser.close().catch(() => {});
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
          seat_layout_enabled: origGlobal.seat_layout_enabled,
          store_address: origGlobal.store_address,
          store_phone: origGlobal.store_phone,
        },
      }).catch(() => {});
    }
    if (createdRefs.length > 0) {
      await prisma.bookingPrepay.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
      await prisma.reservation.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    }
    if (createdSessionIds.length > 0) {
      await prisma.session.deleteMany({ where: { id: { in: createdSessionIds } } }).catch(() => {});
    }
    await prisma.dailySetting.deleteMany({ where: { date: { in: [futureSelfDate, todayDate] } } }).catch(() => {});
    if (customerUser?.id) await prisma.user.delete({ where: { id: customerUser.id } }).catch(() => {});
    if (adminStaff?.id) await prisma.adminUser.delete({ where: { id: adminStaff.id } }).catch(() => {});
    await prisma.$disconnect().catch(() => {});
  }
}

run().catch((err) => {
  console.error('Round 62 E2E FAILED:', err);
  process.exit(1);
});
