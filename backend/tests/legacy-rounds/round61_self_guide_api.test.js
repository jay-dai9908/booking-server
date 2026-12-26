import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../../src/prismaClient.js';
import { startTestServer } from '../../test/helpers/testServer.js';
import { generateToken } from '../../src/middlewares/authMiddleware.js';

// Minimal valid 1x1 RGBA PNG (89 50 4E 47 + IHDR + IDAT + IEND)
const VALID_1X1_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64'
);

describe('Round 61: Self-Guide API, Asset Storage & Permissions', () => {
  let srv = null;
  let baseUrl = '';
  let adminToken = '';
  let noPermToken = '';
  let settingsAdmin = null;
  let noPermStaff = null;
  let prevKioskSetting = null;

  before(async () => {
    srv = await startTestServer();
    baseUrl = srv.baseUrl;

    prevKioskSetting = await prisma.kioskSetting.findUnique({ where: { id: 1 } });

    const ts = Date.now();
    settingsAdmin = await prisma.adminUser.create({
      data: {
        name: `R61設定測試_${ts}`,
        password: `r61_pwd_set_${ts}`,
        role: 'staff',
        permissions: ['settings'],
        is_active: true
      }
    });
    noPermStaff = await prisma.adminUser.create({
      data: {
        name: `R61無權限測試_${ts}`,
        password: `r61_pwd_noperm_${ts}`,
        role: 'staff',
        permissions: ['reservations'],
        is_active: true
      }
    });

    adminToken = generateToken({
      id: settingsAdmin.id,
      role: 'admin',
      isSuperAdmin: false,
      name: settingsAdmin.name,
      token_version: settingsAdmin.token_version,
      permissions: settingsAdmin.permissions
    });

    noPermToken = generateToken({
      id: noPermStaff.id,
      role: 'admin',
      isSuperAdmin: false,
      name: noPermStaff.name,
      token_version: noPermStaff.token_version,
      permissions: noPermStaff.permissions
    });
  });

  after(async () => {
    await prisma.selfGuideAsset.deleteMany({ where: { slot_key: { in: ['IMG-01', 'EXT-01'] } } }).catch(() => {});
    await prisma.kioskSetting.updateMany({
      where: { id: 1 },
      data: { guide_config_json: prevKioskSetting?.guide_config_json ?? null }
    }).catch(() => {});
    if (settingsAdmin?.id) {
      await prisma.adminUser.delete({ where: { id: settingsAdmin.id } }).catch(() => {});
    }
    if (noPermStaff?.id) {
      await prisma.adminUser.delete({ where: { id: noPermStaff.id } }).catch(() => {});
    }
    if (srv) await srv.close();
    await prisma.$disconnect();
  });

  test('Public GET /api/kiosk/public/self-guide returns safe defaults with zero secrets', async () => {
    const res = await fetch(`${baseUrl}/api/kiosk/public/self-guide`);
    assert.equal(res.status, 200);
    const body = await res.json();
    const raw = JSON.stringify(body);

    assert.ok(body.guide_config && typeof body.guide_config === 'object');
    assert.equal(typeof body.guide_config.food_rule, 'string');
    assert.equal(typeof body.guide_config.smart_board_guide_enabled, 'boolean');
    assert.equal(typeof body.guide_config.external_5f_guide_enabled, 'boolean');
    assert.ok(body.assets && typeof body.assets === 'object');
    assert.ok(body.store && typeof body.store === 'object');

    for (const forbiddenKey of [
      'line_messaging_token',
      'backup_code',
      'setup_pin',
      'alert_user_ids',
      'booking_ref',
      'reservations'
    ]) {
      assert.equal(raw.includes(forbiddenKey), false, `Public response leaked forbidden key: ${forbiddenKey}`);
    }
  });

  test('Admin endpoints enforce 401 (unauthenticated) and 403 (missing settings permission)', async () => {
    const unauthList = await fetch(`${baseUrl}/api/kiosk/admin/guide-assets`);
    assert.equal(unauthList.status, 401);

    const unauthPut = await fetch(`${baseUrl}/api/kiosk/admin/guide-assets/IMG-01`, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/png' },
      body: VALID_1X1_PNG
    });
    assert.equal(unauthPut.status, 401);

    const forbidList = await fetch(`${baseUrl}/api/kiosk/admin/guide-assets`, {
      headers: { Authorization: `Bearer ${noPermToken}` }
    });
    assert.equal(forbidList.status, 403);

    const forbidDel = await fetch(`${baseUrl}/api/kiosk/admin/guide-assets/IMG-01`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${noPermToken}` }
    });
    assert.equal(forbidDel.status, 403);
  });

  test('Invalid slot_key returns 400 across file and admin endpoints', async () => {
    const badPublicFile = await fetch(`${baseUrl}/api/kiosk/files/guide/IMG-99/deadbeef`);
    assert.equal(badPublicFile.status, 400);

    const badUpload = await fetch(`${baseUrl}/api/kiosk/admin/guide-assets/BAD-SLOT`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'image/png'
      },
      body: VALID_1X1_PNG
    });
    assert.equal(badUpload.status, 400);

    const badDelete = await fetch(`${baseUrl}/api/kiosk/admin/guide-assets/BAD-SLOT`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(badDelete.status, 400);
  });

  test('Upload image -> public immutable read -> bad sha 404 -> delete restores 404', async () => {
    // Reject invalid magic bytes
    const invalidRes = await fetch(`${baseUrl}/api/kiosk/admin/guide-assets/IMG-01`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'image/png'
      },
      body: Buffer.from('not-a-real-image-file')
    });
    assert.equal(invalidRes.status, 422);

    // Valid upload
    const putRes = await fetch(`${baseUrl}/api/kiosk/admin/guide-assets/IMG-01`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'image/png'
      },
      body: VALID_1X1_PNG
    });
    assert.equal(putRes.status, 200);
    const putBody = await putRes.json();
    assert.equal(putBody.ok, true);
    assert.equal(putBody.asset.slot_key, 'IMG-01');
    assert.equal(putBody.asset.mime, 'image/png');
    assert.ok(putBody.asset.url.startsWith('/api/kiosk/files/guide/IMG-01/'));

    // Listed in public self-guide
    const pubRes = await fetch(`${baseUrl}/api/kiosk/public/self-guide`);
    assert.equal(pubRes.status, 200);
    const pubBody = await pubRes.json();
    assert.equal(pubBody.assets['IMG-01'], putBody.asset.url);

    // Served with immutable cache header
    const imgRes = await fetch(`${baseUrl}${putBody.asset.url}`);
    assert.equal(imgRes.status, 200);
    assert.equal(imgRes.headers.get('content-type'), 'image/png');
    assert.equal(imgRes.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    const fetchedBuf = Buffer.from(await imgRes.arrayBuffer());
    assert.deepEqual(fetchedBuf, VALID_1X1_PNG);

    // Mismatched sha256 returns 404
    const wrongShaRes = await fetch(`${baseUrl}/api/kiosk/files/guide/IMG-01/wrongsha256hash`);
    assert.equal(wrongShaRes.status, 404);

    // Delete restores 404
    const delRes = await fetch(`${baseUrl}/api/kiosk/admin/guide-assets/IMG-01`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(delRes.status, 200);
    const delBody = await delRes.json();
    assert.equal(delBody.deleted, true);

    const afterDelImg = await fetch(`${baseUrl}${putBody.asset.url}`);
    assert.equal(afterDelImg.status, 404);
  });

  test('PUT /api/kiosk/settings validates guide_config_json whitelist & merges defaults', async () => {
    // Reject over 300 chars
    const tooLongRes = await fetch(`${baseUrl}/api/kiosk/settings`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        guide_config_json: {
          food_rule: '字'.repeat(301)
        }
      })
    });
    assert.equal(tooLongRes.status, 422);

    // Reject unknown field
    const unknownKeyRes = await fetch(`${baseUrl}/api/kiosk/settings`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        guide_config_json: {
          injected_field: 'bad'
        }
      })
    });
    assert.equal(unknownKeyRes.status, 422);

    // Valid update
    const saveRes = await fetch(`${baseUrl}/api/kiosk/settings`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        guide_config_json: {
          wifi_ssid: 'Studio_Test_WiFi',
          food_rule: '僅限有蓋飲料與無氣味輕食',
          smart_board_guide_enabled: false
        }
      })
    });
    assert.equal(saveRes.status, 200);
    const saveBody = await saveRes.json();
    assert.equal(saveBody.setting.guide_config.wifi_ssid, 'Studio_Test_WiFi');
    assert.equal(saveBody.setting.guide_config.food_rule, '僅限有蓋飲料與無氣味輕食');
    assert.equal(saveBody.setting.guide_config.smart_board_guide_enabled, false);
    assert.equal(saveBody.setting.guide_config.external_5f_guide_enabled, true);

    const pubRes = await fetch(`${baseUrl}/api/kiosk/public/self-guide`);
    const pubBody = await pubRes.json();
    assert.equal(pubBody.guide_config.wifi_ssid, 'Studio_Test_WiFi');
    assert.equal(pubBody.guide_config.food_rule, '僅限有蓋飲料與無氣味輕食');
  });
});
