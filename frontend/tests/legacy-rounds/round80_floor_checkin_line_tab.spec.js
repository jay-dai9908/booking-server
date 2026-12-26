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

const testDbUrl =
  process.env.TEST_DATABASE_URL ||
  'postgresql://user:password@localhost:5432/booking_db_r80_verify_test?schema=public';
const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl.trim() } } });

const BASE_URL = process.env.BASE_URL || 'http://localhost:5183';
const HEADLESS = process.env.HEADLESS !== 'false';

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
  console.log('--- Starting Round 80 Playwright E2E ---');
  const runId = Date.now().toString().slice(-6);
  const adminPass = `R80Admin_${runId}!`;
  const custLineId = `U_r80_e2e_${runId}`;
  const todayStr = toTaipeiDateString(new Date());
  const todayDate = dateOnly(todayStr);

  const origGlobal = await prisma.globalSetting.findUnique({ where: { id: 1 } });
  let prevPublishedIds = [];
  let layout = null;
  let adminUser = null;
  let occupiedUser = null;
  let pendingUser = null;
  let lineCustUser = null;
  let conv = null;
  let createdSession = null;
  const createdRefs = [];

  const launchOptions = { headless: HEADLESS };
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) {
    launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  }
  const browser = await chromium.launch(launchOptions);

  try {
    await prisma.globalSetting.upsert({
      where: { id: 1 },
      update: {
        seat_layout_enabled: true,
        line_messaging_token: `R80_E2E_TOKEN_${runId}`
      },
      create: {
        id: 1,
        seat_layout_enabled: true,
        line_messaging_token: `R80_E2E_TOKEN_${runId}`
      }
    });

    const existingLayouts = await prisma.seatLayout.findMany({
      where: { status: 'published' },
      select: { id: true }
    });
    prevPublishedIds = existingLayouts.map((l) => l.id);
    if (prevPublishedIds.length > 0) {
      await prisma.seatLayout.updateMany({
        where: { id: { in: prevPublishedIds } },
        data: { status: 'archived' }
      });
    }

    // Create vertical 720x1167 layout matching studio proportions to test compact containerHeight fit
    layout = await prisma.seatLayout.create({
      data: {
        name: `R80測試平面圖-${runId}`,
        status: 'published',
        effective_from: dateOnly('2020-01-01'),
        canvas_w: 720,
        canvas_h: 1167,
        capacity: 4
      }
    });
    const zone = await prisma.seatZone.create({
      data: { layout_id: layout.id, name: 'A區', sort_order: 0 }
    });
    const table1 = await prisma.seatTable.create({
      data: {
        layout_id: layout.id,
        zone_id: zone.id,
        label: '1',
        shape: 'rect',
        arrangement: 'two_side',
        cx: 240,
        cy: 560,
        w: 90,
        h: 180,
        sort_order: 0
      }
    });
    const table2 = await prisma.seatTable.create({
      data: {
        layout_id: layout.id,
        zone_id: zone.id,
        label: '2',
        shape: 'rect',
        arrangement: 'two_side',
        cx: 480,
        cy: 560,
        w: 90,
        h: 180,
        sort_order: 1
      }
    });
    await prisma.seat.createMany({
      data: [
        { layout_id: layout.id, table_id: table1.id, zone_id: zone.id, code: '1-1', lx: -60, ly: -40, side: 'L', side_mode: 'auto', is_active: true, sort_order: 0 },
        { layout_id: layout.id, table_id: table1.id, zone_id: zone.id, code: '1-2', lx: -60, ly: 40, side: 'L', side_mode: 'auto', is_active: true, sort_order: 1 },
        { layout_id: layout.id, table_id: table2.id, zone_id: zone.id, code: '2-1', lx: 60, ly: -40, side: 'R', side_mode: 'auto', is_active: true, sort_order: 0 },
        { layout_id: layout.id, table_id: table2.id, zone_id: zone.id, code: '2-2', lx: 60, ly: 40, side: 'R', side_mode: 'auto', is_active: true, sort_order: 1 }
      ]
    });

    adminUser = await prisma.adminUser.create({
      data: {
        name: `R80管理員_${runId}`,
        password: adminPass,
        role: 'super_admin',
        permissions: ['all'],
        is_active: true
      }
    });

    occupiedUser = await prisma.user.create({
      data: {
        line_user_id: `U_r80_occ_${runId}`,
        name: `在座甲_${runId}`,
        phone: `0911${runId}`
      }
    });
    pendingUser = await prisma.user.create({
      data: {
        line_user_id: `U_r80_pen_${runId}`,
        name: `待位乙_${runId}`,
        phone: `0922${runId}`
      }
    });
    lineCustUser = await prisma.user.create({
      data: {
        line_user_id: custLineId,
        name: `R80對話客_${runId}`,
        phone: `0933${runId}`,
        line_display_name: `R80LINE_${runId}`,
        notes: '初始備註測試',
        is_staff_account: false
      }
    });

    createdSession = await prisma.session.upsert({
      where: { session_date_start_time: { session_date: todayDate, start_time: '13:00' } },
      update: { end_time: '16:00', max_capacity: 12, closed_at: null },
      create: { session_date: todayDate, start_time: '13:00', end_time: '16:00', max_capacity: 12 }
    });

    const occRef = `BK-80OC-${runId.slice(-4)}`;
    const penRef = `BK-80PN-${runId.slice(-4)}`;
    createdRefs.push(occRef, penRef);

    const startDt = new Date(`${todayStr}T13:00:00+08:00`);
    const endDt = new Date(`${todayStr}T16:00:00+08:00`);

    await prisma.reservation.create({
      data: {
        booking_ref: occRef,
        session_id: createdSession.id,
        user_id: occupiedUser.id,
        pax: 1,
        status: 'confirmed',
        attendance: 'checked_in',
        checked_in_at: new Date(),
        assigned_seats: ['1-1']
      }
    });
    await prisma.bookingPerson.create({
      data: {
        booking_ref: occRef,
        person_no: 1,
        seat_code: '1-1',
        status: 'active',
        timer_started_at: new Date(Date.now() - 20 * 60000),
        billing_start_at: startDt
      }
    });

    await prisma.reservation.create({
      data: {
        booking_ref: penRef,
        session_id: createdSession.id,
        user_id: pendingUser.id,
        pax: 2,
        status: 'confirmed',
        attendance: 'pending',
        assigned_seats: ['1-2']
      }
    });

    conv = await prisma.lineConversation.create({
      data: {
        line_user_id: custLineId,
        user_id: lineCustUser.id,
        display_name: `R80LINE_${runId}`,
        is_following: true,
        last_message_at: new Date(),
        last_message_preview: '請問半自助日怎麼報到？',
        unread_count: 2
      }
    });

    const baseMsgMs = Date.now() - 12 * 60000;
    const msgRows = [];
    for (let i = 1; i <= 10; i++) {
      msgRows.push({
        conversation_id: conv.id,
        line_user_id: custLineId,
        user_id: lineCustUser.id,
        direction: i % 2 === 1 ? 'inbound' : 'outbound',
        event_type: i % 2 === 1 ? 'webhook_text' : 'admin_reply',
        message_type: 'text',
        content: `測試歷史訊息第 ${i} 則`,
        status: i % 2 === 1 ? 'delivered' : 'sent',
        created_at: new Date(baseMsgMs + i * 60000)
      });
    }
    await prisma.lineMessageLog.createMany({ data: msgRows });

    // ==================== 1. AdminAppBar Midnight 00:05 Clock Test ====================
    const midnightCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const midnightPage = await midnightCtx.newPage();
    await midnightPage.clock.install({ time: new Date(`${todayStr}T00:05:00+08:00`) });
    await midnightPage.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await midnightPage.locator('input[type="password"]').fill(adminPass);
    await midnightPage.locator('button[type="submit"]').click();
    await midnightPage.waitForURL('**/admin/seating*', { timeout: 15000 });
    await midnightPage.waitForLoadState('networkidle');

    const headerText = await midnightPage.locator('header').first().innerText();
    assert.ok(headerText.includes('00:05'), `Expected header time to include 00:05, got: ${headerText}`);
    assert.ok(!headerText.includes('24:05'), `Header time must NOT display 24:05, got: ${headerText}`);
    await midnightCtx.close();

    // ==================== 2. Desktop (1440x900): Sidebar Group & CheckInPanel FloorPlan ====================
    const desktopCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const dPage = await desktopCtx.newPage();
    dPage.on('pageerror', (err) => console.error('[R80 Desktop PAGEERROR]', err));

    await dPage.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await dPage.locator('input[type="password"]').fill(adminPass);
    await dPage.locator('button[type="submit"]').click();
    await dPage.waitForURL('**/admin/seating*', { timeout: 15000 });
    await dPage.waitForLoadState('networkidle');

    // Verify LINE 管理中心 is inside 現場櫃檯營運 sidebar group
    const lineSidebarLink = dPage.locator('aside [data-nav-group="現場櫃檯營運"] a[href="/admin/line"]');
    await lineSidebarLink.waitFor({ state: 'visible', timeout: 10000 });
    assert.ok((await lineSidebarLink.innerText()).includes('LINE 管理中心'));

    // Open CheckInPanel for pending reservation (Switch to list tab for deterministic card button click)
    await dPage.locator('button:has-text("名單"):visible').first().click();
    const pendingCard = dPage.locator(`[data-booking-ref="${penRef}"]`).first();
    await pendingCard.waitFor({ state: 'visible', timeout: 10000 });
    await pendingCard.locator('button:has-text("報到並帶位")').click();

    const dialog = dPage.locator('div[role="dialog"]');
    await dialog.waitFor({ state: 'visible', timeout: 10000 });
    await dialog.locator('[data-testid="checkin-mode-floor"]').waitFor({ state: 'visible', timeout: 5000 });
    const dialogFloorPlan = dialog.locator('[data-testid="floor-plan-container"]');
    await dialogFloorPlan.waitFor({ state: 'visible', timeout: 5000 });

    // Confirm compact containerHeight applied (~360px)
    const fpBox = await dialogFloorPlan.boundingBox();
    assert.ok(fpBox && fpBox.height <= 370, `CheckInPanel FloorPlan height should fit containerHeight=360, got ${fpBox?.height}`);

    // Clicking occupied seat 1-1 must NOT select it and must show occupied toast
    const occSeatBtn = dialogFloorPlan.locator('[data-seat-code="1-1"]');
    await occSeatBtn.click();
    await dialog.locator('text=目前有人在座').waitFor({ state: 'visible', timeout: 5000 });
    assert.ok((await dialog.innerText()).includes('已選 1 / 2 位'), 'Occupied seat 1-1 must not be added to selection');

    // Click empty seat 2-1 -> selected becomes 2 / 2; click again -> unselects back to 1 / 2
    const emptySeatBtn = dialogFloorPlan.locator('[data-seat-code="2-1"]');
    await emptySeatBtn.click();
    await dialog.locator('text=已選 2 / 2 位').waitFor({ state: 'visible', timeout: 5000 });
    await emptySeatBtn.click();
    await dialog.locator('text=已選 1 / 2 位').waitFor({ state: 'visible', timeout: 5000 });

    // Switch to 清單 mode and verify 左側/右側 appears, then switch back to 平面圖
    await dialog.locator('[data-testid="checkin-mode-list"]').click();
    await dialog.locator('text=左側').first().waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await dialogFloorPlan.count(), 0);
    await dialog.locator('[data-testid="checkin-mode-floor"]').click();
    await dialogFloorPlan.waitFor({ state: 'visible', timeout: 5000 });
    await checkNoHorizontalOverflow(dPage, 'desktop-1440-checkin-panel');
    await desktopCtx.close();

    // ==================== 3. Mobile (375x812): Bottom LINE Tab + Badge + Single-Column Inbox UX ====================
    const mobileCtx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const mPage = await mobileCtx.newPage();
    mPage.on('pageerror', (err) => console.error('[R80 Mobile PAGEERROR]', err));

    await mPage.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await mPage.locator('input[type="password"]').fill(adminPass);
    await mPage.locator('button[type="submit"]').click();
    await mPage.waitForURL('**/admin/seating*', { timeout: 15000 });
    await mPage.waitForLoadState('networkidle');

    // Bottom TabBar shows LINE with unread badge
    const lineTab = mPage.locator('[data-testid="admin-tab-line"]');
    await lineTab.waitFor({ state: 'visible', timeout: 10000 });
    const lineTabBadge = mPage.locator('[data-testid="admin-tab-line-badge"]');
    await lineTabBadge.waitFor({ state: 'visible', timeout: 10000 });
    assert.ok(Number(await lineTabBadge.innerText()) >= 2, 'Expected LINE unread badge >= 2');
    await checkNoHorizontalOverflow(mPage, 'mobile-375-seating-tabbar');

    // Tap LINE tab -> navigates to /admin/line
    await lineTab.click();
    await mPage.waitForURL('**/admin/line*', { timeout: 10000 });
    const convItem = mPage.locator(`[data-testid="line-conv-item-${conv.id}"]`);
    await convItem.waitFor({ state: 'visible', timeout: 10000 });
    await checkNoHorizontalOverflow(mPage, 'mobile-375-line-list');

    // Tap conversation -> single-column chat view opens with back button & input composer
    await convItem.click();
    const mobileBackBtn = mPage.locator('[data-testid="line-inbox-mobile-back"]');
    await mobileBackBtn.waitFor({ state: 'visible', timeout: 5000 });
    const replyInput = mPage.locator('[data-testid="line-reply-input"]');
    await replyInput.waitFor({ state: 'visible', timeout: 5000 });
    await checkNoHorizontalOverflow(mPage, 'mobile-375-line-chat');

    // Inline edit member notes and persist across reload
    await mPage.locator('[data-testid="line-inbox-edit-notes-btn"]').click();
    const notesInput = mPage.locator('[data-testid="line-inbox-notes-input"]');
    await notesInput.waitFor({ state: 'visible', timeout: 5000 });
    const updatedNoteText = `R80已更新備註_${runId}`;
    await notesInput.fill(updatedNoteText);
    await mPage.locator('[data-testid="line-inbox-notes-save-btn"]').click();
    await mPage.locator('[data-testid="line-reply-feedback"]').waitFor({ state: 'visible', timeout: 10000 });
    await mPage.locator('[data-testid="line-inbox-member-notes"]').waitFor({ state: 'visible', timeout: 5000 });
    assert.ok((await mPage.locator('[data-testid="line-inbox-member-notes"]').innerText()).includes(updatedNoteText));

    // Insert self-service guide snippet (populates textarea without auto-sending)
    await mPage.locator('[data-testid="line-inbox-insert-guide-btn"]').click();
    const draftVal = await replyInput.inputValue();
    assert.ok(draftVal.includes('/guide/self-service'), `Expected /guide/self-service in textarea, got: ${draftVal}`);
    assert.ok(draftVal.includes('燙豆區') && draftVal.includes('智能板') && draftVal.includes('入口'));

    // Return back to conversation list cleanly
    await mobileBackBtn.click();
    await convItem.waitFor({ state: 'visible', timeout: 5000 });
    await checkNoHorizontalOverflow(mPage, 'mobile-375-line-back-to-list');

    // Verify updated member note persisted in DB after page reload
    await mPage.reload({ waitUntil: 'networkidle' });
    await mPage.locator(`[data-testid="line-conv-item-${conv.id}"]`).click();
    await mPage.locator('[data-testid="line-inbox-member-notes"]').waitFor({ state: 'visible', timeout: 10000 });
    assert.ok((await mPage.locator('[data-testid="line-inbox-member-notes"]').innerText()).includes(updatedNoteText));

    await mobileCtx.close();
    console.log('--- Round 80 Playwright E2E PASSED ---');
  } finally {
    await browser.close().catch(() => {});
    await prisma.lineMessageLog.deleteMany({ where: { line_user_id: custLineId } }).catch(() => {});
    await prisma.lineConversation.deleteMany({ where: { line_user_id: custLineId } }).catch(() => {});
    await prisma.bookingPerson.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    await prisma.reservation.deleteMany({ where: { booking_ref: { in: createdRefs } } }).catch(() => {});
    if (createdSession?.id) await prisma.session.delete({ where: { id: createdSession.id } }).catch(() => {});
    if (layout?.id) {
      await prisma.seat.deleteMany({ where: { layout_id: layout.id } }).catch(() => {});
      await prisma.seatTable.deleteMany({ where: { layout_id: layout.id } }).catch(() => {});
      await prisma.seatZone.deleteMany({ where: { layout_id: layout.id } }).catch(() => {});
      await prisma.seatLayout.delete({ where: { id: layout.id } }).catch(() => {});
    }
    if (prevPublishedIds.length > 0) {
      await prisma.seatLayout.updateMany({ where: { id: { in: prevPublishedIds } }, data: { status: 'published' } }).catch(() => {});
    }
    for (const u of [occupiedUser, pendingUser, lineCustUser]) {
      if (u?.id) await prisma.user.delete({ where: { id: u.id } }).catch(() => {});
    }
    if (adminUser?.id) await prisma.adminUser.delete({ where: { id: adminUser.id } }).catch(() => {});
    if (origGlobal) {
      await prisma.globalSetting.update({
        where: { id: 1 },
        data: {
          seat_layout_enabled: origGlobal.seat_layout_enabled,
          line_messaging_token: origGlobal.line_messaging_token
        }
      }).catch(() => {});
    }
    await prisma.$disconnect().catch(() => {});
  }
}

run().catch((err) => {
  console.error('Round 80 E2E FAILED:', err);
  process.exit(1);
});
