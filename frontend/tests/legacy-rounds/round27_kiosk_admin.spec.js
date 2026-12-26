import { chromium } from 'playwright';
import path from 'path';
import { fileURLToPath } from 'url';
import assert from 'node:assert/strict';
import prisma from '../../../backend/src/prismaClient.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BASE_URL = 'http://localhost:5173';
const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR
  ? path.resolve(process.env.SCREENSHOT_DIR)
  : path.resolve(__dirname, '../screenshots');
const HEADLESS = process.env.HEADLESS !== 'false';

async function run() {
  console.log('--- Starting Round 27 Admin Kiosk Playwright Test ---');

  const testPass = `spec_pwd_${Date.now()}`;
  const testStaff = await prisma.adminUser.create({
    data: {
      name: 'Kiosk Spec Admin',
      password: testPass,
      role: 'staff',
      permissions: ['settings'],
      is_active: true
    }
  });

  let staleDev = null;
  let onlineDev = null;
  try {
    // Seed a stale active device and a newer online active device to verify primary card priority
    staleDev = await prisma.kioskDevice.create({
      data: {
        name: 'R54-Stale-Kiosk',
        key_wrapped: 'dummy-stale',
        is_active: true,
        last_seen_at: new Date(Date.now() - 2 * 60 * 60 * 1000),
        status_json: { reset_reason: 'brownout' }
      }
    });
    onlineDev = await prisma.kioskDevice.create({
      data: {
        name: 'R54-Online-Kiosk',
        key_wrapped: 'dummy-online',
        is_active: true,
        last_seen_at: new Date(Date.now() + 60 * 1000),
        status_json: { reset_reason: 'poweron' }
      }
    });

    // Seed dummy slide and firmware so the UI displays populated content
    await prisma.kioskSlide.deleteMany();
    await prisma.kioskSlide.create({
      data: {
        title: '門市特選豆',
        sort_order: 0,
        duration_sec: 10,
        enabled: true,
        sha256: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2',
        bytes: Buffer.alloc(768000, 0x11)
      }
    });

    await prisma.kioskFirmware.deleteMany();
    const fw = await prisma.kioskFirmware.create({
      data: {
        version: 'v1.0.4',
        size: 1048576,
        sha256: 'e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6',
        bytes: Buffer.alloc(1024, 0xe9),
        note: '穩定版本修復掃碼問題',
        uploaded_by: '店長'
      }
    });

    await prisma.kioskSetting.upsert({
      where: { id: 1 },
      update: { fw_target_id: fw.id, fw_policy: 'idle_only' },
      create: { id: 1, fw_target_id: fw.id, fw_policy: 'idle_only' }
    });

    const browser = await chromium.launch({ headless: HEADLESS });
    const context = await browser.newContext({ viewport: { width: 1280, height: 1200 } });
    const page = await context.newPage();

    console.log('Navigating admin to /admin/login...');
    await page.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await page.locator('input[type="password"]').fill(testPass);
    await page.click('button[type="submit"]');
    await page.waitForURL((u) => !u.pathname.includes('/login'), { timeout: 10000 });
    await page.waitForTimeout(500);

    console.log('Navigating admin to /admin/kiosk...');
    await page.goto(`${BASE_URL}/admin/kiosk`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);

    // Verify primary device card selects the most recently seen active device (not the stale one)
    await page.getByText('裝置：R54-Online-Kiosk').waitFor({ state: 'visible', timeout: 8000 });
    await page.getByText('上線', { exact: true }).first().waitFor({ state: 'visible', timeout: 5000 });
    console.log('Verified multi-active-device primary status picks R54-Online-Kiosk (上線)');

    // Verify Carousel Section
    await page.getByRole('tab', { name: '待機輪播' }).click();
    const carouselSec = page.locator('[data-testid="kiosk-carousel-section"]');
    await carouselSec.waitFor({ state: 'visible', timeout: 8000 });
    console.log('Found [data-testid="kiosk-carousel-section"]');

    // Verify Firmware Section
    await page.getByRole('tab', { name: 'OTA 韌體' }).click();
    const fwSec = page.locator('[data-testid="kiosk-firmware-section"]');
    await fwSec.waitFor({ state: 'visible', timeout: 8000 });
    console.log('Found [data-testid="kiosk-firmware-section"]');

    // Round 54: Verify >2MB (2.6MB) ESP32 .bin raw binary upload succeeds via UI
    const bigFwBuf = Buffer.alloc(2600000, 0);
    bigFwBuf[0] = 0xe9;
    bigFwBuf[32] = 0x32;
    bigFwBuf[33] = 0x54;
    bigFwBuf[34] = 0xcd;
    bigFwBuf[35] = 0xab;
    Buffer.from('0.9.9').copy(bigFwBuf, 48);
    Buffer.from('kiosk-firmware').copy(bigFwBuf, 80);

    await fwSec.locator('input[type="file"]').setInputFiles({
      name: 'kiosk-firmware-0.9.9.bin',
      mimeType: 'application/octet-stream',
      buffer: bigFwBuf
    });
    await fwSec.getByText('偵測到版本：0.9.9').waitFor({ state: 'visible', timeout: 5000 });
    await fwSec.getByPlaceholder('版本備註（例：修正掃碼穩定度）').fill('R54 4MB raw test');
    await fwSec.getByRole('button', { name: '上傳韌體' }).click();
    await fwSec.getByText('0.9.9').first().waitFor({ state: 'visible', timeout: 10000 });
    await fwSec.getByRole('cell', { name: 'R54 4MB raw test' }).waitFor({ state: 'visible', timeout: 5000 });
    console.log('Verified >2MB raw binary firmware upload in /admin/kiosk UI');

    // Verify Alerts Section
    await page.getByRole('tab', { name: '異常與紀錄' }).click();
    const alertSec = page.locator('[data-testid="kiosk-alerts-section"]');
    await alertSec.waitFor({ state: 'visible', timeout: 8000 });
    console.log('Found [data-testid="kiosk-alerts-section"]');

    // Screenshot 4: Desktop view of Admin Kiosk page
    const shot4 = path.join(SCREENSHOT_DIR, 'round27_shot4_admin_kiosk.png');
    await page.screenshot({ path: shot4, fullPage: true });
    console.log(`Saved Screenshot 4 (Admin Kiosk Carousel, OTA, Alerts): ${shot4}`);

    await browser.close();
    console.log('✅ Round 27 Admin Kiosk Playwright Test PASSED successfully!');
  } finally {
    const cleanupIds = [staleDev?.id, onlineDev?.id].filter(Boolean);
    if (cleanupIds.length > 0) {
      await prisma.kioskDevice.deleteMany({ where: { id: { in: cleanupIds } } }).catch(() => {});
    }
    await prisma.kioskSetting.updateMany({
      where: { id: 1 },
      data: { fw_target_id: null, fw_policy: 'none', slides_rev: 0 }
    }).catch(() => {});
    await prisma.kioskSlide.deleteMany({}).catch(() => {});
    await prisma.kioskFirmware.deleteMany({}).catch(() => {});
    await prisma.adminUser.delete({ where: { id: testStaff.id } }).catch(() => {});
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error('❌ Round 27 Admin Kiosk Playwright Test Failed:', err);
  process.exit(1);
});
