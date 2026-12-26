import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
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

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function buildSolidPng(width = 64, height = 64, rgba = [125, 66, 38, 255]) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const rowSize = 1 + width * 4;
  const raw = Buffer.alloc(rowSize * height);
  for (let y = 0; y < height; y++) {
    const rowOff = y * rowSize;
    raw[rowOff] = 0;
    for (let x = 0; x < width; x++) {
      const pxOff = rowOff + 1 + x * 4;
      raw[pxOff] = rgba[0];
      raw[pxOff + 1] = rgba[1];
      raw[pxOff + 2] = rgba[2];
      raw[pxOff + 3] = rgba[3];
    }
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', idat),
    makePngChunk('IEND', Buffer.alloc(0))
  ]);
}

async function run() {
  console.log('--- Starting Round 61 Self-Guide E2E Playwright Test ---');
  await ensureFreshDbSeeded(prisma);

  const todayStr = toTaipeiDateString(new Date());
  const todayDateObj = dateOnly(todayStr);
  const TS = Date.now();
  const testPhone = `0987${String(TS).slice(-6)}`;
  const testAdminPass = `r61_adm_${TS}`;

  let adminStaff = null;
  let customerUser = null;
  let bookingRef = null;
  let sessionObj = null;
  let prevKioskSetting = null;
  let browser = null;

  try {
    prevKioskSetting = await prisma.kioskSetting.findUnique({ where: { id: 1 } });
    await prisma.kioskSetting.updateMany({
      where: { id: 1 },
      data: { guide_config_json: null }
    }).catch(() => {});
    await prisma.selfGuideAsset.deleteMany({}).catch(() => {});

    adminStaff = await prisma.adminUser.create({
      data: {
        name: `R61_Admin_${TS}`,
        password: testAdminPass,
        role: 'staff',
        permissions: ['settings'],
        is_active: true
      }
    });

    const layout = await prisma.seatLayout.upsert({
      where: { id: 998 },
      update: {
        status: 'published',
        effective_from: dateOnly('2020-01-01'),
        kiosk_map_rotation: 0,
        elements_json: [
          { id: 'wall-r61', type: 'wall', points: [[0, 0], [720, 0], [720, 1160], [0, 1160]] },
          { id: 'door-r61', type: 'door', cx: 360, cy: 1150, w: 80, h: 20, kiosk: { entrance: true } },
          { id: 'counter-r61', type: 'counter', label: '櫃檯', cx: 180, cy: 1000, w: 100, h: 50, kiosk: { show: 'icon_name', icon: 'counter', color: 'brown' } }
        ]
      },
      create: {
        id: 998,
        name: 'R61測試格局',
        status: 'published',
        effective_from: dateOnly('2020-01-01'),
        canvas_w: 720,
        canvas_h: 1160,
        kiosk_map_rotation: 0,
        elements_json: [
          { id: 'wall-r61', type: 'wall', points: [[0, 0], [720, 0], [720, 1160], [0, 1160]] },
          { id: 'door-r61', type: 'door', cx: 360, cy: 1150, w: 80, h: 20, kiosk: { entrance: true } },
          { id: 'counter-r61', type: 'counter', label: '櫃檯', cx: 180, cy: 1000, w: 100, h: 50, kiosk: { show: 'icon_name', icon: 'counter', color: 'brown' } }
        ]
      }
    });

    const zone = await prisma.seatZone.upsert({
      where: { id: 998 },
      update: { layout_id: layout.id, name: 'R61區', sort_order: 1 },
      create: { id: 998, layout_id: layout.id, name: 'R61區', sort_order: 1 }
    });
    const table = await prisma.seatTable.upsert({
      where: { id: 998 },
      update: { layout_id: layout.id, zone_id: zone.id, label: 'R61桌', cx: 200, cy: 300, w: 100, h: 100 },
      create: { id: 998, layout_id: layout.id, zone_id: zone.id, label: 'R61桌', cx: 200, cy: 300, w: 100, h: 100 }
    });
    await prisma.seat.upsert({
      where: { layout_id_code: { layout_id: layout.id, code: 'R61-1' } },
      update: { table_id: table.id, zone_id: zone.id, is_active: true, lx: -30, ly: 0 },
      create: { layout_id: layout.id, table_id: table.id, zone_id: zone.id, code: 'R61-1', is_active: true, lx: -30, ly: 0 }
    });

    sessionObj = await prisma.session.upsert({
      where: {
        session_date_start_time: {
          session_date: todayDateObj,
          start_time: '00:00'
        }
      },
      update: { end_time: '23:59', max_capacity: 16 },
      create: { session_date: todayDateObj, start_time: '00:00', end_time: '23:59', max_capacity: 16 }
    });

    await prisma.dailySetting.upsert({
      where: { date: todayDateObj },
      update: { is_self_service: true, iron_mode: 'today' },
      create: { date: todayDateObj, is_self_service: true, iron_mode: 'today' }
    });

    await prisma.globalSetting.upsert({
      where: { id: 1 },
      update: { seat_layout_enabled: true },
      create: { id: 1, seat_layout_enabled: true }
    });

    customerUser = await prisma.user.create({
      data: {
        name: `R61引導客_${TS}`,
        phone: testPhone,
        line_user_id: `r61_line_${TS}`
      }
    });

    bookingRef = crypto.randomUUID();
    await prisma.reservation.create({
      data: {
        booking_ref: bookingRef,
        session_id: sessionObj.id,
        user_id: customerUser.id,
        status: 'confirmed',
        pax: 1,
        assigned_seats: ['R61-1'],
        checked_in_at: new Date(),
        is_self_service: true,
        billing_status: 'paid'
      }
    });
    await prisma.bookingPrepay.create({
      data: {
        booking_ref: bookingRef,
        user_id: customerUser.id,
        total_amount: 550,
        amount_due: 0,
        status: 'verified',
        deadline_at: new Date(Date.now() + 86400000),
        settled_at: new Date(),
        verified_at: new Date()
      }
    });

    browser = await chromium.launch({ headless: HEADLESS });

    // =========================================================================
    // 1. Public /guide/self-service (390px mobile, no auth, zero 401, no PII)
    // =========================================================================
    const pubCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true
    });
    const pubPage = await pubCtx.newPage();
    const unauth401Urls = [];
    pubPage.on('response', (res) => {
      if (res.status() === 401 && res.url().startsWith('http://localhost')) {
        unauth401Urls.push(res.url());
      }
    });

    await pubPage.goto(`${BASE_URL}/guide/self-service`, { waitUntil: 'networkidle' });
    await pubPage.locator('[data-testid="self-service-guide-page"]').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(unauth401Urls.length, 0, `Expected zero 401 responses on /guide/self-service, got: ${unauth401Urls.join(', ')}`);

    // Check 390px mobile zero horizontal overflow
    const pubOverflow = await pubPage.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth
    }));
    assert.ok(
      pubOverflow.scrollWidth <= pubOverflow.clientWidth,
      `Mobile horizontal overflow on /guide/self-service: ${pubOverflow.scrollWidth} > ${pubOverflow.clientWidth}`
    );

    // Verify no personal booking data leaked
    const pubText = await pubPage.locator('body').innerText();
    assert.equal(pubText.includes(testPhone), false, 'Public page leaked testPhone');
    assert.equal(pubText.includes(bookingRef), false, 'Public page leaked bookingRef');

    // Expand PixDotDot guide on step 3
    const pixDetails = pubPage.locator('[data-testid="pixdotdot-guide-details"]');
    await pixDetails.locator('summary').click();
    const pixText = await pixDetails.innerText();
    assert.ok(pixText.includes('Android'), 'PixDotDot guide missing Android notice');
    assert.ok(pixText.includes('定位'), 'PixDotDot guide missing 定位 notice');

    // Expand 5F external route details & verify SVG map + 3 built-in 5F images load
    const ext5fDetails = pubPage.locator('[data-testid="practical-5f-details"]');
    await ext5fDetails.locator('summary').click();
    await pubPage.locator('[data-testid="external-5f-map"]').waitFor({ state: 'visible', timeout: 5000 });
    for (const slotKey of ['EXT-01', 'EXT-02', 'EXT-03']) {
      const img = pubPage.locator(`[data-testid="ext-5f-photo-${slotKey}"] img`);
      await img.waitFor({ state: 'visible', timeout: 5000 });
      const loaded = await img.evaluate((el) => el.complete && el.naturalWidth > 0);
      assert.equal(loaded, true, `5F built-in photo ${slotKey} failed to load`);
    }
    await pubCtx.close();
    console.log('✅ Verified Test 1: Public /guide/self-service (no 401, no overflow, 5F map + 3 photos, PixDotDot)');

    // =========================================================================
    // 2. Customer EntryPassCard state='in' (390px mobile)
    // =========================================================================
    const customerToken = jwt.sign(
      { id: customerUser.id, role: 'customer', typ: 'customer', name: customerUser.name, phone: customerUser.phone },
      JWT_SECRET,
      { expiresIn: '1d' }
    );
    const custCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true
    });
    await custCtx.addInitScript((tok) => {
      try {
        sessionStorage.setItem('shiguang_auth_token', tok);
      } catch {}
    }, customerToken);

    const custPage = await custCtx.newPage();
    await custPage.goto(`${BASE_URL}/history?tab=bookings`, { waitUntil: 'networkidle' });
    const inCard = custPage.locator(`[data-testid="entry-pass-in-${bookingRef}"]`);
    await inCard.waitFor({ state: 'visible', timeout: 12000 });

    // Re-entry button sits inside checked-in status section and toggles QR canvas
    const statusSection = inCard.locator('section[aria-label="報到進場狀態"]');
    const reentryToggle = statusSection.locator('[data-testid="entry-pass-reentry-toggle"]');
    await reentryToggle.waitFor({ state: 'visible', timeout: 5000 });
    await reentryToggle.click();
    await statusSection.locator('[data-testid="reentry-pass-qr-canvas"]').waitFor({ state: 'visible', timeout: 5000 });

    // Check all 3 departure checklist checkboxes -> done banner appears
    const depList = inCard.locator('[data-testid="departure-checklist"]');
    for (const idx of [1, 2, 3]) {
      await depList.locator(`[data-testid="departure-check-${idx}"]`).check();
    }
    await depList.locator('[data-testid="departure-done-banner"]').waitFor({ state: 'visible', timeout: 5000 });

    // Expand 5F map and click photo -> opens native <dialog> lightbox
    await inCard.locator('[data-testid="practical-5f-details"] summary').click();
    await inCard.locator('[data-testid="ext-5f-photo-EXT-01"]').click();
    const openLightbox = custPage.locator('[data-testid="practical-5f-details"] [data-testid="self-guide-lightbox"]');
    await openLightbox.waitFor({ state: 'visible', timeout: 5000 });
    const isDialogOpen = await openLightbox.evaluate((el) => el.open === true);
    assert.equal(isDialogOpen, true, 'Lightbox native <dialog> should be open');
    await openLightbox.locator('[data-testid="self-guide-lightbox-close"]').click();
    const isDialogClosed = await openLightbox.evaluate((el) => el.open === false);
    assert.equal(isDialogClosed, true, 'Lightbox native <dialog> should close cleanly');

    const custOverflow = await custPage.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth
    }));
    assert.ok(
      custOverflow.scrollWidth <= custOverflow.clientWidth,
      `Mobile horizontal overflow on EntryPassCard state=in: ${custOverflow.scrollWidth} > ${custOverflow.clientWidth}`
    );
    await custCtx.close();
    console.log('✅ Verified Test 2: Customer EntryPassCard state=in (re-entry QR, 3/3 checklist, lightbox, no overflow)');

    // =========================================================================
    // 3. Admin /admin/kiosk "進店引導" tab -> upload IMG-01 & update text -> live on /guide/self-service
    // =========================================================================
    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const adminPage = await adminCtx.newPage();
    await adminPage.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await adminPage.locator('input[type="password"]').fill(testAdminPass);
    await adminPage.click('button[type="submit"]');
    await adminPage.waitForURL((u) => !u.pathname.includes('/login'), { timeout: 10000 });

    await adminPage.goto(`${BASE_URL}/admin/kiosk`, { waitUntil: 'networkidle' });
    await adminPage.locator('[data-testid="kiosk-tab-guide"]').click();
    const guideSec = adminPage.locator('[data-testid="kiosk-guide-section"]');
    await guideSec.waitFor({ state: 'visible', timeout: 8000 });

    const testSsid = `R61_Guest_${TS}`;
    const testFoodRule = `R61僅限無氣味飲料_${TS}`;
    await guideSec.locator('[data-testid="guide-wifi-ssid"]').fill(testSsid);
    await guideSec.locator('[data-testid="guide-wifi-password"]').fill(`pw${TS}`);
    await guideSec.locator('[data-testid="guide-food-rule"]').fill(testFoodRule);
    await guideSec.locator('[data-testid="guide-config-save-btn"]').click();
    await adminPage.getByText('半自助進店引導設定已儲存').waitFor({ state: 'visible', timeout: 8000 });

    // Upload real generated PNG to IMG-01 (frontend canvas compresses to JPEG <2MB and PUTs to API)
    const pngBuf = buildSolidPng(120, 68);
    await guideSec.locator('[data-testid="guide-asset-input-IMG-01"]').setInputFiles({
      name: 'r61-step1.png',
      mimeType: 'image/png',
      buffer: pngBuf
    });
    await guideSec.locator('[data-testid="guide-asset-delete-IMG-01"]').waitFor({ state: 'visible', timeout: 10000 });
    await adminCtx.close();

    // Open fresh public /guide/self-service to confirm persistence
    const verifyCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const verifyPage = await verifyCtx.newPage();
    await verifyPage.goto(`${BASE_URL}/guide/self-service`, { waitUntil: 'networkidle' });

    const img01 = verifyPage.locator('[data-testid="self-guide-slide-IMG-01"] img');
    await img01.waitFor({ state: 'visible', timeout: 8000 });
    const imgSrc = await img01.getAttribute('src');
    assert.ok(imgSrc && imgSrc.includes('/api/kiosk/files/guide/IMG-01/'), `Expected IMG-01 uploaded src, got: ${imgSrc}`);
    const imgLoaded = await img01.evaluate((el) => el.complete && el.naturalWidth > 0);
    assert.equal(imgLoaded, true, 'Uploaded IMG-01 image did not load on /guide/self-service');

    await verifyPage.locator('[data-testid="practical-wifi-details"] summary').click();
    await verifyPage.getByText(testSsid).waitFor({ state: 'visible', timeout: 5000 });
    await verifyPage.locator('[data-testid="copy-wifi-password-btn"]').waitFor({ state: 'visible', timeout: 5000 });

    await verifyPage.locator('[data-testid="practical-5f-details"] summary').click();
    await verifyPage.getByText(testFoodRule).waitFor({ state: 'visible', timeout: 5000 });
    await verifyCtx.close();

    console.log('✅ Verified Test 3: Admin guide config + IMG-01 upload live on /guide/self-service');
    console.log('✅ Round 61 Self-Guide E2E Playwright Test PASSED successfully!');
  } finally {
    if (browser) await browser.close().catch(() => {});
    await prisma.selfGuideAsset.deleteMany({}).catch(() => {});
    if (prevKioskSetting) {
      await prisma.kioskSetting.update({
        where: { id: 1 },
        data: { guide_config_json: prevKioskSetting.guide_config_json ?? null }
      }).catch(() => {});
    }
    if (bookingRef) {
      await prisma.bookingPrepay.deleteMany({ where: { booking_ref: bookingRef } }).catch(() => {});
      await prisma.reservation.deleteMany({ where: { booking_ref: bookingRef } }).catch(() => {});
    }
    if (customerUser) {
      await prisma.userLoginLog.deleteMany({ where: { user_id: customerUser.id } }).catch(() => {});
      await prisma.user.delete({ where: { id: customerUser.id } }).catch(() => {});
    }
    if (sessionObj) {
      await prisma.session.delete({ where: { id: sessionObj.id } }).catch(() => {});
    }
    await prisma.seat.deleteMany({ where: { layout_id: 998 } }).catch(() => {});
    await prisma.seatTable.deleteMany({ where: { layout_id: 998 } }).catch(() => {});
    await prisma.seatZone.deleteMany({ where: { layout_id: 998 } }).catch(() => {});
    await prisma.seatLayout.deleteMany({ where: { id: 998 } }).catch(() => {});
    await prisma.dailySetting.deleteMany({ where: { date: todayDateObj } }).catch(() => {});
    if (adminStaff) {
      await prisma.adminUser.delete({ where: { id: adminStaff.id } }).catch(() => {});
    }
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error('❌ Round 61 Self-Guide Playwright Test Failed:', err);
  process.exit(1);
});
