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
const { ensureDefaultIroningMethods } = await import('../../../backend/src/services/selfService/ironingDefaults.js');
const { ensureTestPublishedLayout, cleanupTestPublishedLayout } = await import('../../../backend/test/helpers/seedTestLayout.js');

const testDbUrl =
  process.env.TEST_DATABASE_URL ||
  'postgresql://user:password@localhost:5432/booking_db_r79_verify_test?schema=public';
const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl.trim() } } });

const BASE_URL = process.env.BASE_URL || 'http://localhost:5183';
const HEADLESS = process.env.HEADLESS !== 'false';

function addDaysYmd(ymd, delta) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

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
  console.log('--- Starting Round 79 Note Toggle & Manual Booking Playwright E2E ---');
  const runId = Date.now().toString().slice(-6);
  const adminPass = `R79Admin_${runId}!`;
  const todayStr = toTaipeiDateString(new Date());
  const futureStr = addDaysYmd(todayStr, 3);
  const todayDate = dateOnly(todayStr);
  const futureDate = dateOnly(futureStr);
  const workBookingRef = `R79E2E-${runId}`;
  const custLineId = `U_r79_e2e_${runId}`;
  const origGlobal = await prisma.globalSetting.findUnique({ where: { id: 1 } });

  let layoutId = null;
  let adminUser = null;
  let custUser = null;
  let sessToday = null;
  let sessFuture = null;
  const createdRefs = [workBookingRef];

  const launchOptions = { headless: HEADLESS };
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) {
    launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  }
  const browser = await chromium.launch(launchOptions);

  try {
    await prisma.globalSetting.upsert({
      where: { id: 1 },
      update: { self_work_show_iron_note: true, self_work_show_storage_note: true },
      create: {
        id: 1,
        weekday_hourly_price: 100,
        weekday_unlimited_price: 550,
        weekend_hourly_price: 150,
        weekend_unlimited_price: 800,
        self_work_show_iron_note: true,
        self_work_show_storage_note: true
      }
    });

    await ensureDefaultIroningMethods(prisma);
    const firstMethod = await prisma.ironingMethodOption.findFirst({ where: { is_active: true }, orderBy: { id: 'asc' } });

    layoutId = await ensureTestPublishedLayout(prisma, {
      name: `R79 E2E Layout ${runId}`,
      effectiveFrom: '2020-01-01',
      effectiveDate: futureStr,
      codePrefix: 'A1-',
      seatCount: 8
    });

    for (const d of [todayDate, futureDate]) {
      await prisma.dailySetting.upsert({
        where: { date: d },
        update: { day_type: 'weekday', is_self_service: false },
        create: { date: d, day_type: 'weekday', is_self_service: false }
      });
    }

    sessToday = await prisma.session.upsert({
      where: { session_date_start_time: { session_date: todayDate, start_time: '19:00' } },
      update: { max_capacity: 12, closed_at: null },
      create: { session_date: todayDate, start_time: '19:00', end_time: '20:00', max_capacity: 12 }
    });
    sessFuture = await prisma.session.upsert({
      where: { session_date_start_time: { session_date: futureDate, start_time: '14:00' } },
      update: { max_capacity: 12, closed_at: null },
      create: { session_date: futureDate, start_time: '14:00', end_time: '15:00', max_capacity: 12 }
    });

    adminUser = await prisma.adminUser.create({
      data: {
        name: `R79管理員_${runId}`,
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
        phone: `0979${runId}`, // check-secrets: fake-data
        is_staff_account: false
      }
    });

    await prisma.reservation.create({
      data: {
        booking_ref: workBookingRef,
        session_id: sessToday.id,
        user_id: custUser.id,
        pax: 1,
        status: 'confirmed',
        is_self_service: true,
        assigned_seats: ['A1-1']
      }
    });

    await prisma.selfServiceWork.create({
      data: {
        booking_ref: workBookingRef,
        user_id: custUser.id,
        session_date: todayDate,
        work_type: 'iron',
        iron_method_id: firstMethod?.id || null,
        iron_method_name_snapshot: firstMethod?.name || '一般燙',
        customer_name: '林測試',
        customer_phone: `0979${runId}`, // check-secrets: fake-data
        assigned_seats_snapshot: ['A1-1'],
        note: '原有歷史備註保留'
      }
    });

    const scopedToken = signSelfWorkToken(workBookingRef, todayStr);

    // =========================================================================
    // Part A: Admin toggles off note fields -> Customer /self-work hides input & renumbers steps
    // =========================================================================
    const admCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const admPage = await admCtx.newPage();
    admPage.on('pageerror', (err) => console.error('[R79 ADMIN PAGEERROR]', err));

    await admPage.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await admPage.locator('input[type="password"]').fill(adminPass);
    await admPage.locator('button[type="submit"]').click();
    await admPage.waitForURL((url) => url.pathname.includes('/admin/') && !url.pathname.includes('/admin/login'), { timeout: 15000 });

    await admPage.goto(`${BASE_URL}/admin/self-works`, { waitUntil: 'networkidle' });
    await admPage.locator('[data-testid="sec-methods-toggle"]').click();

    const ironToggle = admPage.locator('[data-testid="toggle-self-work-show-iron-note"]');
    const storageToggle = admPage.locator('[data-testid="toggle-self-work-show-storage-note"]');
    await ironToggle.waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await ironToggle.isChecked(), true);
    assert.equal(await storageToggle.isChecked(), true);
    await checkNoHorizontalOverflow(admPage, 'admin-self-works-1440');

    await ironToggle.uncheck();
    await admPage.locator('[data-testid="admin-self-works-feedback"]').filter({ hasText: '已儲存' }).waitFor({ state: 'visible', timeout: 10000 });
    await storageToggle.uncheck();
    await admPage.locator('[data-testid="admin-self-works-feedback"]').filter({ hasText: '已儲存' }).waitFor({ state: 'visible', timeout: 10000 });

    await admPage.setViewportSize({ width: 375, height: 812 });
    await admPage.waitForTimeout(150);
    await checkNoHorizontalOverflow(admPage, 'admin-self-works-375');
    await admPage.setViewportSize({ width: 1440, height: 900 });

    await admPage.reload({ waitUntil: 'networkidle' });
    await admPage.locator('[data-testid="sec-methods-toggle"]').click();
    assert.equal(await admPage.locator('[data-testid="toggle-self-work-show-iron-note"]').isChecked(), false);
    assert.equal(await admPage.locator('[data-testid="toggle-self-work-show-storage-note"]').isChecked(), false);

    // Open customer /self-work/:ref on 375x812 and 1440x900
    const custCtx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const custPage = await custCtx.newPage();
    custPage.on('pageerror', (err) => console.error('[R79 CUST PAGEERROR]', err));

    await custPage.goto(`${BASE_URL}/self-work/${workBookingRef}?tab=iron&t=${encodeURIComponent(scopedToken)}`, {
      waitUntil: 'networkidle'
    });
    await custPage.locator('[data-testid="self-work-form-iron"]').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await custPage.locator('[data-testid="self-work-note-input"]').count(), 0, 'Iron note input must be hidden when disabled');
    await custPage.locator('text=3. 確認聯絡姓名與手機號碼（必填）').waitFor({ state: 'visible', timeout: 5000 });
    await custPage.locator('text=原有歷史備註保留').waitFor({ state: 'visible', timeout: 5000 });
    await checkNoHorizontalOverflow(custPage, 'cust-self-work-iron-375');

    await custPage.locator('[data-testid="self-work-name-input"]').fill('林測試');
    await custPage.locator('[data-testid="self-work-phone-input"]').fill(`0979${runId}`);
    await custPage.locator('[data-testid="self-work-submit-btn"]').click();
    await custPage.locator('[data-testid="self-work-feedback"]').waitFor({ state: 'visible', timeout: 10000 });

    // Switch to storage tab -> hidden note & step 2.
    await custPage.locator('[data-testid="self-work-tab-storage"]').click();
    await custPage.locator('[data-testid="self-work-form-storage"]').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await custPage.locator('[data-testid="self-work-note-input"]').count(), 0, 'Storage note input must be hidden when disabled');
    await custPage.locator('text=2. 確認聯絡姓名與手機號碼（必填）').waitFor({ state: 'visible', timeout: 5000 });
    await checkNoHorizontalOverflow(custPage, 'cust-self-work-storage-375');

    await custPage.setViewportSize({ width: 1440, height: 900 });
    await custPage.waitForTimeout(150);
    await checkNoHorizontalOverflow(custPage, 'cust-self-work-storage-1440');

    await custPage.locator('[data-testid="self-work-submit-btn"]').click();
    await custPage.locator('[data-testid="self-work-feedback"]').waitFor({ state: 'visible', timeout: 10000 });
    await custCtx.close();

    // =========================================================================
    // Part B: Manual future reservation on /admin/reservations & /admin/seating
    // =========================================================================
    const manualCustName = `R79未來手客_${runId}`;
    const manualCustPhone = `0988${runId}`; // check-secrets: fake-data
    await admPage.goto(`${BASE_URL}/admin/reservations`, { waitUntil: 'networkidle' });
    await admPage.locator('button:has-text("新增手動預約"):visible').click();
    await admPage.locator('input[placeholder*="王小明"]').waitFor({ state: 'visible', timeout: 10000 });
    await admPage.locator('input[placeholder*="王小明"]').fill(manualCustName);
    await admPage.locator('input[type="tel"]').fill(manualCustPhone);
    await admPage.locator('input[type="date"]').fill(futureStr);
    await admPage.locator('button:has-text("14:00"):visible').waitFor({ state: 'visible', timeout: 10000 });
    await admPage.locator('button:has-text("14:00"):visible').click();
    await admPage.locator('button[type="submit"]:has-text("確認預約")').click();
    await admPage.locator('text=手動預約建立成功！').waitFor({ state: 'visible', timeout: 10000 });

    const manualRow = await prisma.reservation.findFirst({
      where: { session_id: sessFuture.id, user: { name: manualCustName } }
    });
    assert.ok(manualRow, 'Future manual reservation must exist in DB');
    createdRefs.push(manualRow.booking_ref);
    assert.equal(manualRow.attendance, null, 'Future manual booking must have attendance=null');
    assert.equal(manualRow.is_walk_in, false, 'Future manual booking must have is_walk_in=false');

    // Navigate to future date /admin/seating list view -> appears in 待入座 (not 使用中 / 待帶位)
    await admPage.goto(`${BASE_URL}/admin/seating?date=${futureStr}`, { waitUntil: 'networkidle' });
    await admPage.locator('button:has-text("名單"):visible').first().click();
    await admPage.locator('h2:has-text("使用中 (0)")').waitFor({ state: 'visible', timeout: 10000 });
    const pendingCard = admPage.locator(`[data-booking-ref="${manualRow.booking_ref}"]`);
    await pendingCard.waitFor({ state: 'visible', timeout: 10000 });
    const cardText = await pendingCard.innerText();
    assert.ok(cardText.includes(manualCustName), `Pending card missing customer name: ${cardText}`);
    assert.ok(cardText.includes('報到並帶位'), `Future booking must show 報到並帶位, got: ${cardText}`);
    assert.ok(!cardText.includes('待帶位'), `Future booking must not say 待帶位: ${cardText}`);
    await checkNoHorizontalOverflow(admPage, 'admin-seating-future-1440');

    // Mobile 375 overflow + ForceAddModal on future date
    await admPage.setViewportSize({ width: 375, height: 812 });
    await admPage.waitForTimeout(150);
    await checkNoHorizontalOverflow(admPage, 'admin-seating-future-375');

    await admPage.setViewportSize({ width: 1440, height: 900 });
    await admPage.locator('button:has-text("現場加人"):visible').first().click();
    await admPage.locator('text=補建／預建預約').waitFor({ state: 'visible', timeout: 10000 });
    await admPage.locator('text=非今日不自動報到').waitFor({ state: 'visible', timeout: 5000 });

    const secondFutureName = `R79預建客_${runId}`;
    await admPage.locator('input[placeholder*="王先生"]').fill(secondFutureName);
    await admPage.locator('button:has-text("建立預約"):visible').click();
    await admPage.locator('text=已建立預約（尚未報到）').waitFor({ state: 'visible', timeout: 10000 });
    // CheckInPanel must NOT open automatically
    assert.equal(await admPage.locator('button:has-text("確認報到"):visible').count(), 0, 'CheckInPanel must not open for future booking');

    const secondRow = await prisma.reservation.findFirst({
      where: { session_id: sessFuture.id, user: { name: secondFutureName } }
    });
    assert.ok(secondRow, 'Second future booking created via ForceAddModal must exist in DB');
    createdRefs.push(secondRow.booking_ref);
    assert.equal(secondRow.attendance, null);
    assert.equal(secondRow.is_walk_in, false);

    await admPage.locator('h2:has-text("使用中 (0)")').waitFor({ state: 'visible', timeout: 10000 });
    await admPage.locator(`[data-booking-ref="${secondRow.booking_ref}"]`).waitFor({ state: 'visible', timeout: 10000 });

    await admCtx.close();
    console.log('--- Round 79 Playwright E2E PASSED ---');
  } finally {
    await browser.close().catch(() => {});

    if (origGlobal) {
      await prisma.globalSetting.update({
        where: { id: 1 },
        data: {
          self_work_show_iron_note: origGlobal.self_work_show_iron_note,
          self_work_show_storage_note: origGlobal.self_work_show_storage_note
        }
      }).catch(() => {});
    }

    const resRows = await prisma.reservation.findMany({
      where: { booking_ref: { in: createdRefs } },
      select: { user_id: true }
    }).catch(() => []);
    const extraUserIds = [...new Set(resRows.map((r) => r.user_id).filter(Boolean))];

    await prisma.selfServiceWork.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    await prisma.bookingPerson.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    await prisma.reservation.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    for (const s of [sessToday, sessFuture]) {
      if (s?.id) await prisma.session.delete({ where: { id: s.id } }).catch(() => {});
    }
    await prisma.dailySetting.deleteMany({ where: { date: { in: [todayDate, futureDate] } } }).catch(() => {});
    if (extraUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: extraUserIds } } }).catch(() => {});
    }
    if (custUser?.id) await prisma.user.delete({ where: { id: custUser.id } }).catch(() => {});
    if (adminUser?.id) await prisma.adminUser.delete({ where: { id: adminUser.id } }).catch(() => {});
    if (layoutId) await cleanupTestPublishedLayout(prisma, layoutId).catch(() => {});
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error('[Round 79 E2E FAILED]', err);
  process.exit(1);
});
