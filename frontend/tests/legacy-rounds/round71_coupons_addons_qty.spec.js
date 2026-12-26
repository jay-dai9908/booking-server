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
const { ensureFreshDbSeeded } = await import('../helpers/seedFreshDb.js');

const testDbUrl =
  process.env.TEST_DATABASE_URL ||
  'postgresql://user:password@localhost:5432/booking_db_r71_verify_test?schema=public';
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
  console.log('--- Starting Round 71 Coupons UI & POS Multi-Qty Addons E2E ---');
  await ensureFreshDbSeeded(prisma);

  const runId = Date.now().toString().slice(-6);
  const adminPass = `R71Admin_${runId}!`;
  const todayStr = toTaipeiDateString(new Date());
  const todayDate = dateOnly(todayStr);

  const promoCodeStr = `R71CODE${runId}`;
  const bookingRef = `BK-R71-${runId}`;
  const supplementRef = `BK-R71S-${runId}`;

  let adminUser = null;
  let testUser = null;
  let seededPromo = null;
  let seededAddons = [];
  let seededPlan = null;
  let session1 = null;
  let session2 = null;

  const launchOptions = { headless: HEADLESS };
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) {
    launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  }
  const browser = await chromium.launch(launchOptions);

  try {
    adminUser = await prisma.adminUser.create({
      data: {
        name: `R71管理員_${runId}`,
        password: adminPass,
        role: 'super_admin',
        permissions: ['all'],
        is_active: true
      }
    });

    testUser = await prisma.user.create({
      data: {
        line_user_id: `U_r71_cust_${runId}`,
        name: 'R71測試顧客',
        phone: `0966${runId}`
      }
    });

    seededPromo = await prisma.promoCode.create({
      data: {
        code: promoCodeStr,
        name: `R71優惠券_${runId}`,
        description: '驗證單一狀態徽章與優惠碼複製',
        discount_type: 'fixed_order',
        discount_value: 80,
        channel: 'all',
        is_pos_quick_select: true,
        is_active: true
      }
    });

    seededPlan = await prisma.passPlan.create({
      data: {
        code: `r71_plan_${runId}`,
        name: `R71測試方案_${runId}`,
        pass_type: 'PUNCH_CARD',
        price: 1200,
        total_quota: 6,
        unit_name: '次',
        valid_days: 90,
        is_active: true
      }
    });

    // Clear and seed predictable addon items for sorting & category filter test
    const charmA = await prisma.addonItem.create({
      data: { name: `R71鑰匙圈A_${runId}`, price: 60, category: 'charm', sort_order: 101, is_active: true }
    });
    const serviceB = await prisma.addonItem.create({
      data: { name: `R71代燙B_${runId}`, price: 100, category: 'service', sort_order: 102, is_active: true }
    });
    const otherC = await prisma.addonItem.create({
      data: { name: `R71周邊C_${runId}`, price: 120, category: 'other', sort_order: 103, is_active: true }
    });
    // Ensure plain 鑰匙圈 exists for CheckoutWorkbench preset test
    let plainKeychain = await prisma.addonItem.findFirst({ where: { name: '鑰匙圈' } });
    if (!plainKeychain) {
      plainKeychain = await prisma.addonItem.create({
        data: { name: '鑰匙圈', price: 60, category: 'charm', sort_order: 0, is_active: true }
      });
      seededAddons.push(plainKeychain);
    } else if (!plainKeychain.is_active) {
      await prisma.addonItem.update({ where: { id: plainKeychain.id }, data: { is_active: true } });
    }
    seededAddons.push(charmA, serviceB, otherC);

    await prisma.dailySetting.upsert({
      where: { date: todayDate },
      update: { hourly_price: 150, unlimited_price: 750, allow_unlimited: true, is_self_service: false },
      create: { date: todayDate, hourly_price: 150, unlimited_price: 750, allow_unlimited: true, is_self_service: false }
    });

    session1 = await prisma.session.upsert({
      where: { session_date_start_time: { session_date: todayDate, start_time: '13:00' } },
      update: { end_time: '14:00', max_capacity: 20 },
      create: { session_date: todayDate, start_time: '13:00', end_time: '14:00', max_capacity: 20 }
    });
    session2 = await prisma.session.upsert({
      where: { session_date_start_time: { session_date: todayDate, start_time: '14:00' } },
      update: { end_time: '15:00', max_capacity: 20 },
      create: { session_date: todayDate, start_time: '14:00', end_time: '15:00', max_capacity: 20 }
    });

    // 2 pax x 2h x 150 = NT$600
    for (const s of [session1, session2]) {
      await prisma.reservation.create({
        data: {
          booking_ref: bookingRef,
          session_id: s.id,
          user_id: testUser.id,
          pax: 2,
          status: 'confirmed',
          assigned_seats: ['A1-1', 'A1-2'],
          attendance: 'checked_in',
          checked_in_at: new Date(),
          pricing_snapshot: { hourly: 150, unlimited: 750, allow_unlimited: true, is_weekend: false, captured_at: new Date().toISOString() },
          checkout_details: {
            version: 2,
            rev: 0,
            split_mode: 'proportional',
            persons: [
              { person_no: 1, seat_code: 'A1-1', mode: 'hourly', addons: [] },
              { person_no: 2, seat_code: 'A1-2', mode: 'hourly', addons: [] }
            ],
            order_addons: [],
            order_promos: []
          }
        }
      });
    }
    await prisma.bookingPerson.createMany({
      data: [
        { booking_ref: bookingRef, person_no: 1, seat_code: 'A1-1', status: 'active', billing_start_at: new Date(), timer_started_at: new Date() },
        { booking_ref: bookingRef, person_no: 2, seat_code: 'A1-2', status: 'active', billing_start_at: new Date(), timer_started_at: new Date() }
      ]
    });

    // Paid booking for SplitCollectView supplement multi-qty input test
    for (const s of [session1, session2]) {
      await prisma.reservation.create({
        data: {
          booking_ref: supplementRef,
          session_id: s.id,
          user_id: testUser.id,
          pax: 1,
          status: 'confirmed',
          assigned_seats: ['A2-1'],
          attendance: 'checked_in',
          checked_in_at: new Date(),
          pricing_snapshot: { hourly: 150, unlimited: 750, allow_unlimited: true, is_weekend: false, captured_at: new Date().toISOString() },
          checkout_details: {
            version: 2,
            rev: 0,
            split_mode: 'proportional',
            persons: [{ person_no: 1, seat_code: 'A2-1', mode: 'hourly', is_paid: true, is_frozen: true }],
            order_addons: [],
            order_promos: []
          }
        }
      });
    }
    await prisma.bookingPerson.create({
      data: { booking_ref: supplementRef, person_no: 1, seat_code: 'A2-1', status: 'paid', billing_start_at: new Date(), timer_started_at: new Date() }
    });
    await prisma.payment.create({
      data: {
        payment_no: `PAY-R71-${runId}`,
        batch_no: `BATCH-R71-${runId}`,
        booking_ref: supplementRef,
        kind: 'charge',
        method: 'cash',
        amount: 300,
        cash_received: 300,
        change_given: 0,
        person_nos: [1],
        breakdown_json: { persons: [{ person_no: 1, entry: { mode: 'hourly', hours: 2, amount: 300 }, board: { amount: 0, units: [] }, addons: [], total: 300 }] },
        status: 'valid',
        staff_name: 'R71管理員',
        device_label: 'POS'
      }
    });

    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.on('pageerror', (err) => console.error('[R71 PAGEERROR]', err));

    // Login
    await page.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await page.locator('input[type="password"]').fill(adminPass);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL((url) => !url.pathname.includes('/admin/login'), { timeout: 15000 });

    // =====================================================================
    // Part A: /admin/coupons 4 tabs UI & double viewport overflow check
    // =====================================================================
    await page.goto(`${BASE_URL}/admin/coupons`, { waitUntil: 'networkidle' });

    // Tab 1: Coupons
    const promoCard = page.locator(`[data-testid="promo-card-${promoCodeStr}"]`);
    await promoCard.waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await page.locator('[data-testid="coupons-primary-add-btn"]').count(), 1, 'Must show single primary add button');
    assert.equal(await page.locator('button:has-text("新增優惠券")').count(), 1, 'No duplicate 新增優惠券 buttons');
    const promoCardText = await promoCard.innerText();
    const activeCountInCard = (promoCardText.match(/啟用中/g) || []).length;
    assert.equal(activeCountInCard, 1, `Expected exactly 1 "啟用中" label per promo card, got ${activeCountInCard}`);

    // Copy promo code
    await page.locator(`[data-testid="copy-promo-code-${promoCodeStr}"]`).click();
    await page.locator(`[data-testid="copy-promo-code-${promoCodeStr}"]:has-text("已複製")`).waitFor({ state: 'visible', timeout: 5000 });

    await checkNoHorizontalOverflow(page, 'coupons-tab1-desktop-1440');
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(200);
    await checkNoHorizontalOverflow(page, 'coupons-tab1-mobile-375');
    await page.setViewportSize({ width: 1440, height: 900 });

    // Tab 2: Addons (single button, no "排序權重：", category filter, reorder persistence)
    await page.locator('[data-testid="coupons-tab-addons"]').click();
    await page.locator(`[data-testid="addon-row-${charmA.id}"]`).waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await page.locator('button:has-text("新增加購品項")').count(), 1, 'No duplicate 新增加購品項 buttons');
    assert.equal(await page.locator('text=排序權重：').count(), 0, 'Must not show 排序權重： text');

    // Category filters
    await page.locator('[data-testid="addon-cat-filter-service"]').click();
    await page.locator(`[data-testid="addon-row-${serviceB.id}"]`).waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await page.locator(`[data-testid="addon-row-${charmA.id}"]`).count(), 0, 'Charm item must be hidden in service filter');
    await page.locator('[data-testid="addon-cat-filter-all"]').click();
    await page.locator(`[data-testid="addon-row-${charmA.id}"]`).waitFor({ state: 'visible', timeout: 5000 });

    // Reorder: move serviceB UP before charmA, reload and verify order persisted
    const idsBefore = await page.locator('[data-testid^="addon-row-"]').evaluateAll((els) =>
      els.map((el) => Number(el.getAttribute('data-testid').replace('addon-row-', '')))
    );
    const idxABefore = idsBefore.indexOf(charmA.id);
    const idxBBefore = idsBefore.indexOf(serviceB.id);
    assert.ok(idxABefore >= 0 && idxBBefore > idxABefore, 'charmA should appear before serviceB initially');

    await page.locator(`[data-testid="addon-move-up-${serviceB.id}"]`).click();
    await page.waitForTimeout(400);
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('[data-testid="coupons-tab-addons"]').click();
    await page.locator(`[data-testid="addon-row-${serviceB.id}"]`).waitFor({ state: 'visible', timeout: 10000 });
    const idsAfter = await page.locator('[data-testid^="addon-row-"]').evaluateAll((els) =>
      els.map((el) => Number(el.getAttribute('data-testid').replace('addon-row-', '')))
    );
    assert.ok(idsAfter.indexOf(serviceB.id) < idsAfter.indexOf(charmA.id), 'serviceB should persist above charmA after reload');

    await checkNoHorizontalOverflow(page, 'coupons-tab2-desktop-1440');
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(200);
    await checkNoHorizontalOverflow(page, 'coupons-tab2-mobile-375');
    await page.setViewportSize({ width: 1440, height: 900 });

    // Tab 3: Pass plans
    await page.locator('[data-testid="coupons-tab-plans"]').click();
    await page.locator(`text=R71測試方案_${runId}`).waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await page.locator('button:has-text("新增卡券方案")').count(), 1, 'No duplicate 新增卡券方案 buttons');
    await checkNoHorizontalOverflow(page, 'coupons-tab3-desktop-1440');
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(200);
    await checkNoHorizontalOverflow(page, 'coupons-tab3-mobile-375');
    await page.setViewportSize({ width: 1440, height: 900 });

    // Tab 4: All passes
    await page.locator('[data-testid="coupons-tab-all-passes"]').click();
    await page.locator('[data-testid="pass-overview-summary"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-testid="filter-expiring-30d-btn"]').waitFor({ state: 'visible', timeout: 10000 });
    await checkNoHorizontalOverflow(page, 'coupons-tab4-desktop-1440');
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(200);
    await checkNoHorizontalOverflow(page, 'coupons-tab4-mobile-375');
    await page.setViewportSize({ width: 1440, height: 900 });

    console.log('Part A (/admin/coupons 4 tabs) PASSED');

    // =====================================================================
    // Part B: CheckoutWorkbench multi-qty addons & SplitCollectView supplement
    // =====================================================================
    const keychainPrice = plainKeychain.price;

    await page.goto(`${BASE_URL}/admin/reservations`, { waitUntil: 'networkidle' });
    await page.locator('input[placeholder="搜尋訂單編號、姓名或電話..."]').first().fill(bookingRef);
    await page.waitForTimeout(500);
    const openRowBtn = page.locator(`[data-testid="reservation-card-${bookingRef}"] button:has-text("結帳"):visible, tr:has-text("${bookingRef.slice(-4)}") button:has-text("結帳"):visible`).first();
    await openRowBtn.waitFor({ state: 'visible', timeout: 10000 });
    await openRowBtn.click();
    await page.locator('button:has-text("前往結帳"):visible').first().click();

    const netDueEl = page.locator('[data-testid="workbench-net-due"]:visible').first();
    await netDueEl.waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="workbench-net-due"]');
      return el && el.innerText.includes('600');
    }, { timeout: 10000 });

    // Switch target to 整單共同 & click 鑰匙圈 twice
    await page.locator('button:has-text("整單共同"):visible').first().click();
    const presetBtn = page.locator('[data-testid="addon-preset-鑰匙圈"]:visible').first();
    await presetBtn.click();
    await presetBtn.click();
    const badgeText2 = await page.locator('[data-testid="addon-preset-qty-鑰匙圈"]:visible').first().innerText();
    assert.equal(badgeText2.trim(), '×2', `Expected ×2 badge, got ${badgeText2}`);
    assert.equal((await netDueEl.innerText()).trim(), `NT$${600 + 2 * keychainPrice}`);

    // + button -> 3
    await page.locator('[data-testid="addon-qty-plus-order-鑰匙圈"]:visible').first().click();
    assert.equal((await netDueEl.innerText()).trim(), `NT$${600 + 3 * keychainPrice}`);

    // Direct input -> 5
    const qtyInputOrder = page.locator('[data-testid="addon-qty-input-order-鑰匙圈"]:visible').first();
    await qtyInputOrder.fill('5');
    assert.equal((await page.locator('[data-testid="addon-preset-qty-鑰匙圈"]:visible').first().innerText()).trim(), '×5');
    assert.equal((await netDueEl.innerText()).trim(), `NT$${600 + 5 * keychainPrice}`);

    // - button -> 4
    await page.locator('[data-testid="addon-qty-minus-order-鑰匙圈"]:visible').first().click();
    assert.equal((await netDueEl.innerText()).trim(), `NT$${600 + 4 * keychainPrice}`);

    // Custom addon with qty 3 (NT$45 x 3 = NT$135)
    await page.locator('button:has-text("＋ 自訂加購"):visible').first().click();
    await page.locator('[data-testid="custom-addon-name-input"]:visible').fill('手縫吊繩');
    await page.locator('[data-testid="custom-addon-price-input"]:visible').fill('45');
    await page.locator('[data-testid="custom-addon-qty-input"]:visible').fill('3');
    await page.locator('[data-testid="custom-addon-add-btn"]:visible').click();
    assert.equal((await netDueEl.innerText()).trim(), `NT$${600 + 4 * keychainPrice + 135}`);

    // Input 0 -> auto remove 鑰匙圈
    await qtyInputOrder.fill('0');
    await page.waitForTimeout(150);
    assert.equal(await page.locator('[data-testid="addon-qty-input-order-鑰匙圈"]:visible').count(), 0, 'Qty 0 should remove addon');
    assert.equal((await netDueEl.innerText()).trim(), `NT$${600 + 135}`);

    // Per-person addon qty -> 2
    await page.locator('button:has-text("第 1 位"):visible').first().click();
    await presetBtn.click();
    await page.locator('[data-testid="addon-qty-input-p1-鑰匙圈"]:visible').first().fill('2');
    assert.equal((await page.locator('[data-testid="addon-preset-qty-鑰匙圈"]:visible').first().innerText()).trim(), '×2');
    assert.equal((await netDueEl.innerText()).trim(), `NT$${600 + 135 + 2 * keychainPrice}`);

    await page.locator('[data-testid="workbench-close-btn"]:visible').click();

    // SplitCollectView supplement modal multi-qty direct input
    await page.goto(`${BASE_URL}/admin/reservations`, { waitUntil: 'networkidle' });
    await page.locator('input[placeholder="搜尋訂單編號、姓名或電話..."]').first().fill(supplementRef);
    await page.waitForTimeout(500);
    const openSuppRow = page.locator(`[data-testid="reservation-card-${supplementRef}"] button:has-text("結帳"):visible, tr:has-text("${supplementRef.slice(-4)}") button:has-text("結帳"):visible`).first();
    await openSuppRow.waitFor({ state: 'visible', timeout: 10000 });
    await openSuppRow.click();
    await page.locator('button:has-text("前往結帳"):visible').first().click();
    await page.locator('button:has-text("分開收款"):visible').first().click();
    await page.locator('button:has-text("補收"):visible').first().click();
    await page.locator('[data-testid="supplement-chip-addon"]').click();
    const suppInput = page.locator(`[data-testid="supplement-addon-qty-input-${await page.locator('[data-testid^="supplement-addon-qty-input-"]').first().getAttribute('data-testid').then(t => t.replace('supplement-addon-qty-input-', ''))}"]`).first();
    const firstSuppName = (await suppInput.getAttribute('data-testid')).replace('supplement-addon-qty-input-', '');
    const suppAddonDb = await prisma.addonItem.findFirst({ where: { name: firstSuppName } });
    const suppUnitPrice = suppAddonDb ? suppAddonDb.price : 60;
    await suppInput.fill('4');
    await page.waitForFunction(
      (expected) => {
        const btn = document.querySelector('[data-testid="confirm-supplement-btn"]');
        return btn && btn.innerText.includes(`NT$${expected}`);
      },
      4 * suppUnitPrice,
      { timeout: 5000 }
    );

    console.log('Part B (CheckoutWorkbench & SplitCollectView multi-qty) PASSED');
    await context.close();
    console.log('--- Round 71 E2E ALL PASSED ---');
  } finally {
    await browser.close().catch(() => {});
    await prisma.payment.deleteMany({ where: { booking_ref: { in: [bookingRef, supplementRef] } } }).catch(() => {});
    await prisma.bookingPerson.deleteMany({ where: { booking_ref: { in: [bookingRef, supplementRef] } } }).catch(() => {});
    await prisma.reservation.deleteMany({ where: { booking_ref: { in: [bookingRef, supplementRef] } } }).catch(() => {});
    if (seededAddons.length > 0) {
      await prisma.addonItem.deleteMany({ where: { id: { in: seededAddons.map((a) => a.id) } } }).catch(() => {});
    }
    if (seededPlan?.id) await prisma.passPlan.delete({ where: { id: seededPlan.id } }).catch(() => {});
    if (seededPromo?.id) await prisma.promoCode.delete({ where: { id: seededPromo.id } }).catch(() => {});
    if (session1?.id) await prisma.session.delete({ where: { id: session1.id } }).catch(() => {});
    if (session2?.id) await prisma.session.delete({ where: { id: session2.id } }).catch(() => {});
    if (testUser?.id) await prisma.user.delete({ where: { id: testUser.id } }).catch(() => {});
    if (adminUser?.id) await prisma.adminUser.delete({ where: { id: adminUser.id } }).catch(() => {});
    await prisma.$disconnect().catch(() => {});
  }
}

run().catch((err) => {
  console.error('Round 71 E2E FAILED:', err);
  process.exit(1);
});
