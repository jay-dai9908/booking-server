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
const { toTaipeiDateString, dateOnly } = await import('../../../shared/time.js');

const testDbUrl =
  process.env.TEST_DATABASE_URL ||
  'postgresql://user:password@localhost:5432/booking_db_r76_verify_test?schema=public';
const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl.trim() } } });

const BASE_URL = process.env.BASE_URL || 'http://localhost:5183';
const HEADLESS = process.env.HEADLESS !== 'false';
if (!process.env.JWT_SECRET?.trim()) {
  console.error('請設定 JWT_SECRET 環境變數');
  process.exit(1);
}
const JWT_SECRET = process.env.JWT_SECRET.trim();

const SAMPLE_PNG_BUF = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8BQzwAEjFAMAA+AAgO4W2S8AAAAAElFTkSuQmCC',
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
  console.log('--- Starting Round 76 Self-Launch Polish E2E ---');
  const runId = Date.now().toString().slice(-6);
  const adminPass = `R76Admin_${runId}!`;
  const todayStr = toTaipeiDateString(new Date());
  const todayDate = dateOnly(todayStr);

  const waivedRef = `R76-WAIVED-${runId}`;
  const inRef = `R76-IN-${runId}`;
  const cashRef = `R76-CASH-${runId}`;
  const createdRefs = [waivedRef, inRef, cashRef];

  const prevPublishedIds = (
    await prisma.seatLayout.findMany({ where: { status: 'published' }, select: { id: true } })
  ).map((r) => r.id);

  let prevKioskSetting = null;
  let prevDailySetting = null;
  let adminUser = null;
  let custUser = null;
  let todaySession = null;
  let e2eLayout = null;
  let browser = null;

  try {
    prevKioskSetting = await prisma.kioskSetting.findUnique({ where: { id: 1 } });
    prevDailySetting = await prisma.dailySetting.findUnique({ where: { date: todayDate } });

    await prisma.kioskSetting.upsert({
      where: { id: 1 },
      update: { early_minutes: 60, after_close_minutes: 60, guide_config_json: null },
      create: { id: 1, early_minutes: 60, after_close_minutes: 60 }
    });

    await prisma.globalSetting.upsert({
      where: { id: 1 },
      update: { seat_layout_enabled: true },
      create: {
        id: 1,
        weekday_hourly_price: 150,
        weekday_unlimited_price: 750,
        weekend_hourly_price: 200,
        weekend_unlimited_price: 900,
        seat_layout_enabled: true
      }
    });

    if (prevPublishedIds.length > 0) {
      await prisma.seatLayout.updateMany({
        where: { id: { in: prevPublishedIds } },
        data: { status: 'archived' }
      });
    }

    e2eLayout = await prisma.seatLayout.create({
      data: {
        name: `R76_E2E_Layout_${runId}`,
        status: 'published',
        effective_from: dateOnly('2025-01-01'),
        canvas_w: 720,
        canvas_h: 900,
        kiosk_map_rotation: 0,
        capacity: 4,
        elements_json: [
          { id: 'wall-r76', type: 'wall', points: [[0, 0], [720, 0], [720, 900], [0, 900]] },
          { id: 'door-r76', type: 'door', cx: 360, cy: 890, w: 80, h: 20, kiosk: { entrance: true } }
        ]
      }
    });
    const zone = await prisma.seatZone.create({
      data: { layout_id: e2eLayout.id, name: 'A 區', sort_order: 0 }
    });
    const table = await prisma.seatTable.create({
      data: {
        layout_id: e2eLayout.id,
        zone_id: zone.id,
        label: '桌 1',
        cx: 300,
        cy: 300,
        w: 80,
        h: 120,
        rotation: 0,
        sort_order: 0
      }
    });
    await prisma.seat.createMany({
      data: [
        { layout_id: e2eLayout.id, table_id: table.id, zone_id: zone.id, code: '1-1', lx: -45, ly: -35, sort_order: 0 },
        { layout_id: e2eLayout.id, table_id: table.id, zone_id: zone.id, code: '1-2', lx: -45, ly: 35, sort_order: 1 },
        { layout_id: e2eLayout.id, table_id: table.id, zone_id: zone.id, code: '1-3', lx: 45, ly: -35, sort_order: 2 },
        { layout_id: e2eLayout.id, table_id: table.id, zone_id: zone.id, code: '1-4', lx: 45, ly: 35, sort_order: 3 }
      ]
    });

    await prisma.dailySetting.upsert({
      where: { date: todayDate },
      update: { day_type: 'self', is_self_service: true, closed_note: null, iron_mode: 'today' },
      create: { date: todayDate, day_type: 'self', is_self_service: true, iron_mode: 'today' }
    });

    todaySession = await prisma.session.upsert({
      where: { session_date_start_time: { session_date: todayDate, start_time: '01:00' } },
      update: { end_time: '23:59', max_capacity: 10, closed_at: null, closed_by: null },
      create: { session_date: todayDate, start_time: '01:00', end_time: '23:59', max_capacity: 10 }
    });

    adminUser = await prisma.adminUser.create({
      data: {
        name: `R76管理員_${runId}`,
        password: adminPass,
        role: 'super_admin',
        permissions: ['all'],
        is_active: true
      }
    });

    custUser = await prisma.user.create({
      data: {
        line_user_id: `U_r76_e2e_${runId}`,
        name: '林測試',
        phone: `0976${runId}` // check-secrets: fake-data
      }
    });

    // Booking 1: Today self-service manual booking with billing_status = 'waived', NO BookingPrepay, not checked in
    await prisma.reservation.create({
      data: {
        booking_ref: waivedRef,
        session_id: todaySession.id,
        user_id: custUser.id,
        pax: 1,
        status: 'confirmed',
        is_self_service: true,
        is_unlimited: true,
        billing_status: 'waived',
        is_paid: true,
        total_amount: 0,
        assigned_seats: ['1-1']
      }
    });

    // Booking 2: Today self-service checked-in booking with verified prepay -> shows state='in' card with carousel & checklist
    await prisma.reservation.create({
      data: {
        booking_ref: inRef,
        session_id: todaySession.id,
        user_id: custUser.id,
        pax: 1,
        status: 'confirmed',
        is_self_service: true,
        is_unlimited: true,
        billing_status: 'paid',
        is_paid: true,
        total_amount: 900,
        attendance: 'checked_in',
        checked_in_at: new Date(),
        checked_in_by: '報到機',
        is_seat_locked: true,
        assigned_seats: ['1-2']
      }
    });
    await prisma.bookingPrepay.create({
      data: {
        booking_ref: inRef,
        user_id: custUser.id,
        status: 'verified',
        total_amount: 900,
        amount_due: 900
      }
    });
    await prisma.bookingPerson.create({
      data: { booking_ref: inRef, person_no: 1, seat_code: '1-2', status: 'active' }
    });

    // Booking 3: Today self-service checked-in unpaid booking with physical seat & null timer -> SeatingPage must show 「已報到」, NOT 「待帶位」
    await prisma.reservation.create({
      data: {
        booking_ref: cashRef,
        session_id: todaySession.id,
        user_id: custUser.id,
        pax: 1,
        status: 'confirmed',
        is_self_service: true,
        is_unlimited: true,
        billing_status: 'unpaid',
        is_paid: false,
        total_amount: 900,
        attendance: 'checked_in',
        checked_in_at: new Date(),
        checked_in_by: '報到機',
        is_seat_locked: true,
        assigned_seats: ['1-3']
      }
    });
    await prisma.bookingPrepay.create({
      data: {
        booking_ref: cashRef,
        user_id: custUser.id,
        status: 'pay_at_store',
        total_amount: 900,
        amount_due: 900
      }
    });
    await prisma.bookingPerson.create({
      data: {
        booking_ref: cashRef,
        person_no: 1,
        seat_code: '1-3',
        status: 'active',
        timer_started_at: null
      }
    });

    const launchOptions = { headless: HEADLESS };
    if (process.env.PLAYWRIGHT_CHROMIUM_PATH) {
      launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
    }
    browser = await chromium.launch(launchOptions);

    // =========================================================================
    // 1. Admin /admin/kiosk?tab=guide: verify 1:1 previews, hide IMG-04, edit departure_checklist, check SeatingPage pill
    // =========================================================================
    const admCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const admPage = await admCtx.newPage();
    admPage.on('pageerror', (err) => console.error('[R76 ADMIN PAGEERROR]', err));

    await admPage.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await admPage.locator('input[type="password"]').fill(adminPass);
    await admPage.locator('button[type="submit"]').click();
    await admPage.waitForURL((u) => u.pathname.includes('/admin/') && !u.pathname.includes('/admin/login'), { timeout: 15000 });

    await admPage.goto(`${BASE_URL}/admin/kiosk?tab=guide`, { waitUntil: 'networkidle' });
    await admPage.locator('[data-testid="kiosk-guide-section"]').waitFor({ state: 'visible', timeout: 10000 });

    // Confirm admin preview container uses aspect-square instead of aspect-video
    const adminAspectVideoCount = await admPage.locator('[data-testid="kiosk-guide-section"] .aspect-video').count();
    assert.equal(adminAspectVideoCount, 0, 'Admin kiosk guide must not use aspect-video');

    // Toggle IMG-04 hidden
    const img04Toggle = admPage.locator('[data-testid="guide-slot-toggle-IMG-04"]');
    await img04Toggle.waitFor({ state: 'visible', timeout: 5000 });
    await img04Toggle.click();
    await admPage.locator('[data-testid="guide-slot-toggle-IMG-04"]').filter({ hasText: '已隱藏' }).waitFor({ state: 'visible', timeout: 8000 });

    // Upload IMG-01 to verify carousel image & lightbox aspect
    await admPage.locator('[data-testid="guide-asset-input-IMG-01"]').setInputFiles({
      name: 'img01.png',
      mimeType: 'image/png',
      buffer: SAMPLE_PNG_BUF
    });
    await admPage.locator('[data-testid="guide-asset-delete-IMG-01"]').waitFor({ state: 'visible', timeout: 10000 });

    // Edit departure checklist to custom 2 items (removing 3rd item)
    const checklistEditor = admPage.locator('[data-testid="guide-checklist-editor"]');
    await checklistEditor.waitFor({ state: 'visible', timeout: 5000 });
    await checklistEditor.locator('[data-testid="guide-checklist-remove-2"]').click();
    await checklistEditor.locator('[data-testid="guide-checklist-input-0"]').fill('1. 豆子歸位完成');
    await checklistEditor.locator('[data-testid="guide-checklist-input-1"]').fill('2. 手機送出燙法完成');
    await admPage.locator('[data-testid="guide-config-save-btn"]').click();
    await admPage.locator('text=半自助進店引導設定已儲存').waitFor({ state: 'visible', timeout: 8000 });

    await checkNoHorizontalOverflow(admPage, 'admin-kiosk-guide-1440');
    await admPage.setViewportSize({ width: 375, height: 812 });
    await admPage.waitForTimeout(200);
    await checkNoHorizontalOverflow(admPage, 'admin-kiosk-guide-375');
    await admPage.setViewportSize({ width: 1440, height: 900 });

    // Verify /admin/seating shows 「已報到」 instead of 「待帶位」 for cashRef
    await admPage.goto(`${BASE_URL}/admin/seating`, { waitUntil: 'networkidle' });
    await admPage.locator('[data-testid="tab-list"]').first().click();
    const cashCard = admPage.locator(`[data-booking-ref="${cashRef}"]`);
    await cashCard.waitFor({ state: 'visible', timeout: 10000 });
    const cashCardText = await cashCard.innerText();
    assert.ok(cashCardText.includes('已報到'), `Expected 已報到 on seated checked-in booking, got: ${cashCardText}`);
    assert.equal(cashCardText.includes('待帶位'), false, `Seated checked-in booking must NOT show 待帶位: ${cashCardText}`);

    await checkNoHorizontalOverflow(admPage, 'admin-seating-1440');
    await admPage.setViewportSize({ width: 375, height: 812 });
    await admPage.waitForTimeout(200);
    await checkNoHorizontalOverflow(admPage, 'admin-seating-375');
    await admCtx.close();

    // =========================================================================
    // 2. Public /guide/self-service (both viewports): IMG-04 hidden, 4 slides, 1:1 boxes, native lightbox
    // =========================================================================
    const pubCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pubPage = await pubCtx.newPage();
    pubPage.on('pageerror', (err) => console.error('[R76 PUBLIC PAGEERROR]', err));

    await pubPage.goto(`${BASE_URL}/guide/self-service`, { waitUntil: 'networkidle' });
    await pubPage.locator('[data-testid="self-service-guide-page"]').waitFor({ state: 'visible', timeout: 10000 });

    const carouselSlides = await pubPage.locator('[data-testid^="self-guide-slide-"]').count();
    assert.equal(carouselSlides, 4, `Expected 4 carousel slides with IMG-04 hidden, got ${carouselSlides}`);
    assert.equal(await pubPage.locator('[data-testid="self-guide-slide-IMG-04"]').count(), 0);

    const publicAspectVideo = await pubPage.locator('.aspect-video').count();
    assert.equal(publicAspectVideo, 0, 'Public guide page must NOT contain aspect-video');

    // Open 5F lightbox and inspect image sizing (native ratio object-contain without 16:9 wrapper)
    await pubPage.locator('[data-testid="practical-5f-details"] summary').click();
    await pubPage.locator('[data-testid="ext-5f-photo-EXT-01"]').click();
    const dlg = pubPage.locator('[data-testid="practical-5f-details"] [data-testid="self-guide-lightbox"]');
    await dlg.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await dlg.locator('.aspect-video').count(), 0, 'Lightbox must not enforce aspect-video');
    const lbImgStyle = await dlg.locator('img').evaluate((img) => getComputedStyle(img).objectFit);
    assert.equal(lbImgStyle, 'contain');
    await dlg.locator('[data-testid="self-guide-lightbox-close"]').click();

    await checkNoHorizontalOverflow(pubPage, 'public-guide-1440');
    await pubPage.setViewportSize({ width: 375, height: 812 });
    await pubPage.waitForTimeout(200);
    await checkNoHorizontalOverflow(pubPage, 'public-guide-375');
    await pubCtx.close();

    // =========================================================================
    // 3. Customer /history?tab=bookings & detail ?ref=<waivedRef> (both viewports)
    // =========================================================================
    const customerToken = jwt.sign(
      { id: custUser.id, role: 'customer', typ: 'customer', name: custUser.name, phone: custUser.phone },
      JWT_SECRET,
      { expiresIn: '1d' }
    );
    const custCtx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    await custCtx.addInitScript((tok) => {
      try {
        sessionStorage.setItem('shiguang_auth_token', tok);
      } catch {}
    }, customerToken);
    const custPage = await custCtx.newPage();
    custPage.on('pageerror', (err) => console.error('[R76 CUST PAGEERROR]', err));

    // List view mobile (375x812): waived booking without prepay renders EntryPassCard QR, checked-in booking renders 2-item custom checklist & hides IMG-04
    await custPage.goto(`${BASE_URL}/history?tab=bookings`, { waitUntil: 'networkidle' });
    await custPage.locator(`[data-testid="entry-pass-open-${waivedRef}"]`).waitFor({ state: 'visible', timeout: 12000 });
    const inCard = custPage.locator(`[data-testid="entry-pass-in-${inRef}"]`);
    await inCard.waitFor({ state: 'visible', timeout: 12000 });
    assert.equal(await inCard.locator('[data-testid="self-guide-slide-IMG-04"]').count(), 0);

    const depList = inCard.locator('[data-testid="departure-checklist"]');
    await depList.waitFor({ state: 'visible', timeout: 5000 });
    const depText = await depList.innerText();
    assert.ok(depText.includes('離場前 2 件事確認'), `Expected 2-item title, got: ${depText}`);
    assert.ok(depText.includes('1. 豆子歸位完成'));
    assert.ok(depText.includes('2. 手機送出燙法完成'));
    await depList.locator('[data-testid="departure-check-1"]').check();
    await depList.locator('[data-testid="departure-check-2"]').check();
    await depList.locator('[data-testid="departure-done-banner"]').waitFor({ state: 'visible', timeout: 5000 });
    await checkNoHorizontalOverflow(custPage, 'cust-history-list-375');

    // Detail view (?ref=waivedRef) both viewports
    await custPage.goto(`${BASE_URL}/history?tab=bookings&ref=${waivedRef}`, { waitUntil: 'networkidle' });
    await custPage.locator(`[data-testid="entry-pass-open-${waivedRef}"]`).waitFor({ state: 'visible', timeout: 12000 });
    await checkNoHorizontalOverflow(custPage, 'cust-history-detail-375');

    await custPage.setViewportSize({ width: 1440, height: 900 });
    await custPage.waitForTimeout(200);
    await checkNoHorizontalOverflow(custPage, 'cust-history-detail-1440');

    await custPage.goto(`${BASE_URL}/history?tab=bookings`, { waitUntil: 'networkidle' });
    await custPage.waitForTimeout(300);
    await checkNoHorizontalOverflow(custPage, 'cust-history-list-1440');

    await custCtx.close();
    console.log('✅ Round 76 Self-Launch Polish E2E passed on both 1440x900 and 375x812');
  } finally {
    if (browser) await browser.close().catch(() => {});

    await prisma.selfGuideAsset.deleteMany({ where: { slot_key: 'IMG-01' } }).catch(() => {});
    await prisma.bookingPrepay.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    await prisma.bookingPerson.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    await prisma.reservation.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    if (todaySession?.id) await prisma.session.delete({ where: { id: todaySession.id } }).catch(() => {});
    if (custUser?.id) await prisma.user.delete({ where: { id: custUser.id } }).catch(() => {});
    if (adminUser?.id) await prisma.adminUser.delete({ where: { id: adminUser.id } }).catch(() => {});

    if (e2eLayout?.id) {
      await prisma.seat.deleteMany({ where: { layout_id: e2eLayout.id } }).catch(() => {});
      await prisma.seatTable.deleteMany({ where: { layout_id: e2eLayout.id } }).catch(() => {});
      await prisma.seatZone.deleteMany({ where: { layout_id: e2eLayout.id } }).catch(() => {});
      await prisma.seatLayout.delete({ where: { id: e2eLayout.id } }).catch(() => {});
    }
    if (prevPublishedIds.length > 0) {
      await prisma.seatLayout.updateMany({
        where: { id: { in: prevPublishedIds } },
        data: { status: 'published' }
      }).catch(() => {});
    }
    if (prevKioskSetting) {
      await prisma.kioskSetting.update({
        where: { id: 1 },
        data: {
          early_minutes: prevKioskSetting.early_minutes,
          after_close_minutes: prevKioskSetting.after_close_minutes,
          guide_config_json: prevKioskSetting.guide_config_json ?? null
        }
      }).catch(() => {});
    }
    if (prevDailySetting) {
      await prisma.dailySetting.update({
        where: { date: todayDate },
        data: {
          day_type: prevDailySetting.day_type,
          is_self_service: prevDailySetting.is_self_service,
          closed_note: prevDailySetting.closed_note,
          iron_mode: prevDailySetting.iron_mode
        }
      }).catch(() => {});
    } else {
      await prisma.dailySetting.deleteMany({ where: { date: todayDate } }).catch(() => {});
    }

    await prisma.$disconnect().catch(() => {});
  }
}

run().catch((err) => {
  console.error('❌ Round 76 E2E failed:', err);
  process.exit(1);
});
