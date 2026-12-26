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
const { PrismaClient } = require('../../../backend/node_modules/@prisma/client/index.js');
const { ensureFreshDbSeeded, cleanOperationalData } = await import('../helpers/seedFreshDb.js');
const { toTaipeiDateString, dateOnly } = await import('../../../shared/time.js');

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

function addDaysYmd(ymd, days) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

async function run() {
  console.log('--- Starting Round 58 Staff Account Whitelist & Booking Pax Exemption E2E ---');
  await ensureFreshDbSeeded(prisma);
  await cleanOperationalData(prisma);

  const runId = Date.now().toString().slice(-6);
  const todayStr = toTaipeiDateString(new Date());
  const d1Str = addDaysYmd(todayStr, 2);
  const d1Date = dateOnly(d1Str);
  const [, d1M, d1D] = d1Str.split('-').map(Number);

  const createdSessionIds = [];
  let customer = null;
  let adminUser = null;
  const origGlobal = await prisma.globalSetting.findUnique({ where: { id: 1 } });

  const launchOptions = { headless: HEADLESS };
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) {
    launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  }
  const browser = await chromium.launch(launchOptions);

  try {
    const adminPass = `R58Admin_${runId}!`;
    adminUser = await prisma.adminUser.create({
      data: {
        name: `R58設定管理員_${runId}`,
        password: adminPass,
        role: 'superadmin',
        permissions: ['all'],
        is_active: true
      }
    });

    const targetPhone = `0966${runId}`;
    customer = await prisma.user.create({
      data: {
        name: `R58測試員工客_${runId}`,
        phone: targetPhone,
        line_user_id: `r58_e2e_cust_${runId}`,
        line_display_name: 'R58LineDisplay',
        is_staff_account: false
      }
    });

    await prisma.globalSetting.update({
      where: { id: 1 },
      data: { max_pax_per_booking: 8, max_active_bookings_per_user: 3 }
    });

    await prisma.dailySetting.deleteMany({ where: { date: d1Date } });
    for (const h of [10, 11, 12, 13, 14, 15, 16]) {
      const start_time = `${String(h).padStart(2, '0')}:00`;
      const end_time = `${String(h + 1).padStart(2, '0')}:00`;
      const existing = await prisma.session.findUnique({
        where: { session_date_start_time: { session_date: d1Date, start_time } }
      });
      if (existing) {
        await prisma.session.update({
          where: { id: existing.id },
          data: { max_capacity: 12, closed_at: null, closed_by: null }
        });
      } else {
        const s = await prisma.session.create({
          data: { session_date: d1Date, start_time, end_time, max_capacity: 12 }
        });
        createdSessionIds.push(s.id);
      }
    }

    // 1. Admin logs in, navigates to /admin/settings, searches by phone, adds staff account, verifies reload persistence
    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const admPage = await adminCtx.newPage();
    admPage.on('pageerror', (err) => console.error('[ADMIN PAGEERROR]', err));

    await admPage.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await admPage.locator('input[type="password"]').fill(adminPass);
    await admPage.locator('button[type="submit"]').click();
    await admPage.waitForURL((url) => url.pathname.includes('/admin/') && !url.pathname.includes('/admin/login'), { timeout: 15000 });
    await admPage.waitForLoadState('networkidle');
    await admPage.goto(`${BASE_URL}/admin/settings`, { waitUntil: 'networkidle' });

    const card = admPage.locator('[data-testid="staff-accounts-card"]');
    await card.waitFor({ state: 'visible', timeout: 10000 });
    await admPage.locator('[data-testid="staff-account-search-input"]').fill(targetPhone);
    await admPage.locator('[data-testid="staff-account-search-btn"]').click();

    const addBtn = admPage.locator(`[data-testid="staff-account-add-${customer.id}"]`);
    await addBtn.waitFor({ state: 'visible', timeout: 8000 });
    await addBtn.click();

    const rowInList = admPage.locator(`[data-testid="staff-account-row-${customer.id}"]`);
    await rowInList.waitFor({ state: 'visible', timeout: 8000 });

    await admPage.reload({ waitUntil: 'networkidle' });
    await rowInList.waitFor({ state: 'visible', timeout: 10000 });

    const userAfterAdd = await prisma.user.findUnique({ where: { id: customer.id } });
    assert.equal(userAfterAdd?.is_staff_account, true);

    // 2. Customer opens /booking with staff account JWT, selects slot, increases pax to 9 (>8, <=12) and completes booking
    const custToken = jwt.sign(
      { id: customer.id, typ: 'customer', line_user_id: customer.line_user_id, role: 'customer', name: customer.name },
      JWT_SECRET,
      { expiresIn: '2h' }
    );
    const custCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    await custCtx.addInitScript((tok) => {
      try {
        sessionStorage.setItem('shiguang_auth_token', tok);
        if (!sessionStorage.getItem('__r58_cust_init')) {
          sessionStorage.setItem('__r58_cust_init', '1');
          sessionStorage.removeItem('shiguang_booking_draft');
          localStorage.removeItem('shiguang_customer_settings_v2');
        }
      } catch {}
    }, custToken);

    const custPage = await custCtx.newPage();
    custPage.on('pageerror', (err) => console.error('[CUSTOMER PAGEERROR]', err));

    await custPage.goto(`${BASE_URL}/booking`, { waitUntil: 'networkidle' });
    await custPage.locator(`button[aria-label*="${d1M} 月 ${d1D} 日"]`).first().click();
    await custPage.locator('button:has-text("10:00")').first().click();
    await custPage.locator('button:has-text("下一步")').click();
    await custPage.waitForURL('**/booking?step=2', { timeout: 8000 });

    const plusBtn = custPage.locator('button[aria-label="增加人數"]');
    await plusBtn.waitFor({ state: 'visible', timeout: 8000 });
    for (let i = 1; i < 9; i++) {
      await plusBtn.click();
    }
    assert.equal(await custPage.locator('[data-testid="pax-limit-notice"]').count(), 0, 'Staff account should not see pax limit notice');
    assert.equal(await plusBtn.isDisabled(), false, 'Staff account at pax=9 with cap=12 should still be able to increment');

    await custPage.locator('button:has-text("下一步")').click();
    await custPage.waitForURL('**/booking?step=3', { timeout: 8000 });
    await custPage.locator('button:has-text("送出預約")').click();

    const forceSplitBtn = custPage.locator('button:has-text("仍要預約")');
    await Promise.race([
      custPage.waitForURL('**/booking?step=done*', { timeout: 10000 }),
      forceSplitBtn.waitFor({ state: 'visible', timeout: 10000 })
    ]);
    if (await forceSplitBtn.isVisible().catch(() => false)) {
      await forceSplitBtn.click();
      await custPage.waitForURL('**/booking?step=done*', { timeout: 10000 });
    }

    const createdRes = await prisma.reservation.findFirst({
      where: { user_id: customer.id, status: 'confirmed' },
      orderBy: { id: 'desc' }
    });
    assert.ok(createdRes, 'Staff customer reservation should be persisted');
    assert.equal(createdRes.pax, 9);
    await custCtx.close();

    // 3. Remove staff account via /admin/settings and verify reload persistence
    const removeBtn = admPage.locator(`[data-testid="staff-account-remove-${customer.id}"]`);
    await removeBtn.click();
    await rowInList.waitFor({ state: 'detached', timeout: 8000 });
    await admPage.reload({ waitUntil: 'networkidle' });
    assert.equal(await rowInList.count(), 0);

    const userAfterRemove = await prisma.user.findUnique({ where: { id: customer.id } });
    assert.equal(userAfterRemove?.is_staff_account, false);
    await adminCtx.close();

    console.log('--- Round 58 E2E PASSED ---');
  } finally {
    await browser.close().catch(() => {});
    if (customer?.id) {
      const refs = (await prisma.reservation.findMany({ where: { user_id: customer.id }, select: { booking_ref: true } })).map((r) => r.booking_ref);
      if (refs.length) {
        await prisma.bookingPrepay.deleteMany({ where: { booking_ref: { in: refs } } }).catch(() => {});
        await prisma.bookingPerson.deleteMany({ where: { booking_ref: { in: refs } } }).catch(() => {});
        await prisma.reservation.deleteMany({ where: { booking_ref: { in: refs } } }).catch(() => {});
      }
      await prisma.userLoginLog.deleteMany({ where: { user_id: customer.id } }).catch(() => {});
      await prisma.user.delete({ where: { id: customer.id } }).catch(() => {});
    }
    if (createdSessionIds.length) {
      await prisma.session.deleteMany({ where: { id: { in: createdSessionIds } } }).catch(() => {});
    }
    if (adminUser?.id) {
      await prisma.adminUser.delete({ where: { id: adminUser.id } }).catch(() => {});
    }
    if (origGlobal) {
      await prisma.globalSetting.update({
        where: { id: 1 },
        data: {
          max_pax_per_booking: origGlobal.max_pax_per_booking,
          max_active_bookings_per_user: origGlobal.max_active_bookings_per_user
        }
      }).catch(() => {});
    }
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error('Round 58 E2E FAILED:', err);
  process.exit(1);
});
