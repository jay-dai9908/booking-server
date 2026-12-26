import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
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
const { IRON_METHOD_SAMPLE_ROOT } = await import('../../../backend/src/services/selfService/ironSampleStorage.js');

const testDbUrl =
  process.env.TEST_DATABASE_URL ||
  'postgresql://user:password@localhost:5432/booking_db_r75_verify_test?schema=public';
const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl.trim() } } });

const BASE_URL = process.env.BASE_URL || 'http://localhost:5183';
const HEADLESS = process.env.HEADLESS !== 'false';

// Valid 1x1 PNG buffer for real Canvas upload & decoding
const SAMPLE_PNG_BUF = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8BQzwAEjFAMAA+AAgO4W2S8AAAAAElFTkSuQmCC',
  'base64'
);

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
  console.log('--- Starting Round 75 Ironing Sample Photos & Pre-Seating E2E ---');
  const runId = Date.now().toString().slice(-6);
  const adminPass = `R75Admin_${runId}!`;
  const todayStr = toTaipeiDateString(new Date());
  const todayDate = dateOnly(todayStr);
  const futureStr = addDaysYmd(todayStr, 2);
  const futureDate = dateOnly(futureStr);

  const todayRef = `R75-TODAY-${runId}`;
  const futureRef = `R75-FUTURE-${runId}`;

  const prevPublishedIds = (
    await prisma.seatLayout.findMany({ where: { status: 'published' }, select: { id: true } })
  ).map((r) => r.id);

  let adminUser = null;
  let custUser = null;
  let todaySession = null;
  let futureSession = null;
  let e2eLayout = null;
  let targetMethod = null;
  let otherMethod = null;
  let uploadedSampleRel = null;

  const launchOptions = { headless: HEADLESS };
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) {
    launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  }
  const browser = await chromium.launch(launchOptions);

  try {
    await ensureDefaultIroningMethods(prisma);

    if (prevPublishedIds.length > 0) {
      await prisma.seatLayout.updateMany({
        where: { id: { in: prevPublishedIds } },
        data: { status: 'archived' }
      });
    }

    e2eLayout = await prisma.seatLayout.create({
      data: {
        name: `R75E2E版面_${runId}`,
        status: 'published',
        effective_from: dateOnly('2025-01-01'),
        canvas_w: 800,
        canvas_h: 600,
        capacity: 4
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
        w: 70,
        h: 140,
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

    adminUser = await prisma.adminUser.create({
      data: {
        name: `R75管理員_${runId}`,
        password: adminPass,
        role: 'super_admin',
        permissions: ['all'],
        is_active: true
      }
    });
    custUser = await prisma.user.create({
      data: {
        line_user_id: `U_r75_e2e_${runId}`,
        name: '王預排',
        phone: `0988${runId}`
      }
    });
    todaySession = await prisma.session.create({
      data: { session_date: todayDate, start_time: '15:00', end_time: '16:00', max_capacity: 10 }
    });
    futureSession = await prisma.session.create({
      data: { session_date: futureDate, start_time: '14:00', end_time: '15:00', max_capacity: 10 }
    });

    await prisma.reservation.create({
      data: {
        booking_ref: todayRef,
        session_id: todaySession.id,
        user_id: custUser.id,
        pax: 1,
        status: 'confirmed',
        is_self_service: true,
        assigned_seats: ['1-1']
      }
    });
    await prisma.reservation.create({
      data: {
        booking_ref: futureRef,
        session_id: futureSession.id,
        user_id: custUser.id,
        pax: 1,
        status: 'confirmed',
        is_self_service: true,
        is_seat_locked: false,
        seat_source: 'auto',
        attendance: null,
        assigned_seats: ['1-1']
      }
    });
    await prisma.bookingPerson.create({
      data: { booking_ref: futureRef, person_no: 1, seat_code: '1-1', status: 'active' }
    });

    const activeMethods = await prisma.ironingMethodOption.findMany({
      where: { is_active: true },
      orderBy: [{ extra_price: 'asc' }, { sort_order: 'asc' }, { id: 'asc' }]
    });
    assert.ok(activeMethods.length >= 2);
    otherMethod = activeMethods[0];
    targetMethod = activeMethods[1];

    // 1. Admin logs in, navigates to /admin/self-works, uploads ironing sample photo
    const admCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const admPage = await admCtx.newPage();
    admPage.on('pageerror', (err) => console.error('[R75 ADMIN PAGEERROR]', err));

    await admPage.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await admPage.locator('input[type="password"]').fill(adminPass);
    await admPage.locator('button[type="submit"]').click();
    await admPage.waitForURL((u) => u.pathname.includes('/admin/') && !u.pathname.includes('/admin/login'), { timeout: 15000 });

    await admPage.goto(`${BASE_URL}/admin/self-works`, { waitUntil: 'networkidle' });
    await admPage.locator('[data-testid="sec-methods-toggle"]').click();
    await admPage.locator(`[data-testid="iron-method-row-${targetMethod.id}"]`).waitFor({ state: 'visible', timeout: 10000 });

    await admPage.locator(`[data-testid="iron-method-photo-input-${targetMethod.id}"]`).setInputFiles({
      name: 'sample.png',
      mimeType: 'image/png',
      buffer: SAMPLE_PNG_BUF
    });
    await admPage.locator('[data-testid="admin-self-works-feedback"]').filter({ hasText: '檯面樣本圖' }).waitFor({ state: 'visible', timeout: 10000 });
    await admPage.locator(`[data-testid="iron-method-thumb-${targetMethod.id}"]`).waitFor({ state: 'visible', timeout: 10000 });

    const afterUploadMethod = await prisma.ironingMethodOption.findUnique({ where: { id: targetMethod.id } });
    uploadedSampleRel = afterUploadMethod?.sample_photo_path || null;
    assert.ok(uploadedSampleRel, 'Sample photo path must be saved in DB');

    // Open admin lightbox on thumbnail click
    await admPage.locator(`[data-testid="iron-method-thumb-${targetMethod.id}"]`).click();
    await admPage.locator('button[aria-label="關閉預覽"]').waitFor({ state: 'visible', timeout: 5000 });
    await admPage.locator('button[aria-label="關閉預覽"]').click();

    await checkNoHorizontalOverflow(admPage, 'admin-self-works-1440');
    await admPage.setViewportSize({ width: 375, height: 812 });
    await admPage.waitForTimeout(200);
    await checkNoHorizontalOverflow(admPage, 'admin-self-works-375');
    await admPage.setViewportSize({ width: 1440, height: 900 });

    // 2. Customer external browser views thumbnail & lightbox without accidentally toggling selection
    const scopedToken = signSelfWorkToken(todayRef, todayStr);
    const custCtx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const custPage = await custCtx.newPage();
    custPage.on('pageerror', (err) => console.error('[R75 CUST PAGEERROR]', err));

    await custPage.goto(`${BASE_URL}/self-work/${todayRef}?tab=iron&t=${encodeURIComponent(scopedToken)}`, {
      waitUntil: 'networkidle'
    });
    const zoomBtn = custPage.locator(`[data-testid="iron-method-zoom-${targetMethod.code}"]`);
    await zoomBtn.waitFor({ state: 'visible', timeout: 10000 });

    // Select otherMethod first, then click targetMethod's zoom icon -> selection must NOT change
    const otherBtn = custPage.locator(`[data-testid="iron-method-btn-${otherMethod.code}"]`);
    await otherBtn.click();
    assert.equal(await otherBtn.getAttribute('aria-pressed'), 'true');

    await zoomBtn.click();
    await custPage.locator('[data-testid="iron-sample-lightbox"]').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await otherBtn.getAttribute('aria-pressed'), 'true', 'Clicking zoom must not switch selected method');
    await custPage.locator('[data-testid="iron-sample-lightbox-close"]').click();
    await custPage.locator('[data-testid="iron-sample-lightbox"]').waitFor({ state: 'hidden', timeout: 5000 });

    // Now click targetMethod card -> becomes selected
    const targetCard = custPage.locator(`[data-testid="iron-method-btn-${targetMethod.code}"]`);
    await targetCard.click();
    assert.equal(await targetCard.getAttribute('aria-pressed'), 'true');

    await checkNoHorizontalOverflow(custPage, 'cust-self-work-375');
    await custPage.setViewportSize({ width: 1440, height: 900 });
    await custPage.waitForTimeout(200);
    await checkNoHorizontalOverflow(custPage, 'cust-self-work-1440');
    await custCtx.close();

    // 3. Admin removes sample photo -> thumbnail placeholder returns & file deleted
    await admPage.locator(`[data-testid="delete-iron-method-photo-${targetMethod.id}"]`).click();
    await admPage.locator('[data-testid="admin-self-works-feedback"]').filter({ hasText: '已移除' }).waitFor({ state: 'visible', timeout: 10000 });
    await admPage.locator(`[data-testid="iron-method-thumb-empty-${targetMethod.id}"]`).waitFor({ state: 'visible', timeout: 10000 });
    uploadedSampleRel = null;

    // 4. ReservationsPage pre-seating shortcut -> /admin/seating?date=futureStr -> moveSeat -> is_seat_locked = true
    await admPage.goto(`${BASE_URL}/admin/reservations`, { waitUntil: 'networkidle' });
    const preseatBtn = admPage.locator(`[data-testid="btn-preseat-${futureRef}"]:visible`).first();
    await preseatBtn.waitFor({ state: 'visible', timeout: 10000 });
    await checkNoHorizontalOverflow(admPage, 'admin-reservations-1440');

    await admPage.setViewportSize({ width: 375, height: 812 });
    await admPage.waitForTimeout(200);
    await checkNoHorizontalOverflow(admPage, 'admin-reservations-375');
    await admPage.setViewportSize({ width: 1440, height: 900 });
    await admPage.waitForTimeout(200);

    await admPage.locator(`[data-testid="btn-preseat-${futureRef}"]:visible`).first().click();
    await admPage.waitForURL((u) => u.pathname === '/admin/seating' && u.searchParams.get('date') === futureStr, { timeout: 10000 });
    await admPage.locator('[data-testid="seating-date-toggle"]').filter({ hasText: futureStr }).waitFor({ state: 'visible', timeout: 10000 });

    // Select seat 1-1 on floor plan and move to 1-2
    const floorSeat11 = admPage.locator('[data-testid="floor-plan-container"] button').filter({ hasText: '1-1' }).first();
    await floorSeat11.waitFor({ state: 'visible', timeout: 10000 });
    await floorSeat11.click();

    await admPage.locator('[data-testid="seat-panel-move-btn"]').waitFor({ state: 'visible', timeout: 10000 });
    await admPage.locator('[data-testid="seat-panel-move-btn"]').click();

    await admPage.locator('[data-testid="move-seat-option-1-2"]').waitFor({ state: 'visible', timeout: 10000 });
    const [moveRes] = await Promise.all([
      admPage.waitForResponse((res) => res.url().includes(`/api/floor/${futureRef}/move-seat`) && res.request().method() === 'POST'),
      admPage.locator('[data-testid="move-seat-option-1-2"]').click()
    ]);
    assert.equal(moveRes.status(), 200);

    const movedRow = await prisma.reservation.findFirst({ where: { booking_ref: futureRef } });
    assert.deepEqual(movedRow.assigned_seats, ['1-2']);
    assert.equal(movedRow.seat_source, 'staff');
    assert.equal(movedRow.is_seat_locked, true);
    assert.equal(movedRow.checked_in_at, null);

    await checkNoHorizontalOverflow(admPage, 'admin-seating-1440');
    await admPage.setViewportSize({ width: 375, height: 812 });
    await admPage.waitForTimeout(200);
    await checkNoHorizontalOverflow(admPage, 'admin-seating-375');
    await admCtx.close();

    console.log('--- Round 75 Playwright E2E PASSED ---');
  } finally {
    await browser.close().catch(() => {});
    if (uploadedSampleRel) {
      await fs.unlink(path.resolve(IRON_METHOD_SAMPLE_ROOT, uploadedSampleRel)).catch(() => {});
    }
    if (targetMethod?.id) {
      await prisma.ironingMethodOption.update({
        where: { id: targetMethod.id },
        data: { sample_photo_path: null, sample_photo_mime: null, sample_photo_size: null }
      }).catch(() => {});
    }
    await prisma.bookingPerson.deleteMany({ where: { booking_ref: { in: [todayRef, futureRef] } } }).catch(() => {});
    await prisma.reservation.deleteMany({ where: { booking_ref: { in: [todayRef, futureRef] } } }).catch(() => {});
    if (todaySession?.id) await prisma.session.delete({ where: { id: todaySession.id } }).catch(() => {});
    if (futureSession?.id) await prisma.session.delete({ where: { id: futureSession.id } }).catch(() => {});
    if (custUser?.id) await prisma.user.delete({ where: { id: custUser.id } }).catch(() => {});
    if (adminUser?.id) await prisma.adminUser.delete({ where: { id: adminUser.id } }).catch(() => {});
    if (e2eLayout?.id) await prisma.seatLayout.delete({ where: { id: e2eLayout.id } }).catch(() => {});
    if (prevPublishedIds.length > 0) {
      await prisma.seatLayout.updateMany({
        where: { id: { in: prevPublishedIds } },
        data: { status: 'published' }
      }).catch(() => {});
    }
    await prisma.$disconnect().catch(() => {});
  }
}

run().catch((err) => {
  console.error('Round 75 E2E FAILED:', err);
  process.exit(1);
});
