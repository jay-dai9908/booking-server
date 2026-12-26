import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import cookieParser from 'cookie-parser';
import prisma from '../../src/prismaClient.js';
import { ensureDefaultPaymentMethods } from '../../src/utils/shopDefaults.js';
import { ensureDefaultEquipmentConfigs } from '../../src/controllers/equipmentController.js';
import { generateToken, getSuperAdminFingerprint } from '../../src/middlewares/authMiddleware.js';
import kioskRoutes from '../../src/routes/kiosk.js';
import dailySettingRoutes from '../../src/routes/dailySettings.js';
import equipmentRoutes from '../../src/routes/equipment.js';
import { dateOnly, toTaipeiDateString } from '../../../shared/time.js';
import { SELF_RULE_CONFIG_KEYS } from '../../../shared/selfService.js';

function startLocalApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/kiosk', kioskRoutes);
  app.use('/api/daily-settings', dailySettingRoutes);
  app.use('/api/equipment', equipmentRoutes);

  const server = http.createServer(app);
  return new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', (err) => {
      if (err) return reject(err);
      resolve({
        baseUrl: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise((res) => server.close(res))
      });
    });
  });
}

function addDaysYmd(ymd, delta) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

test('Round 67: Kiosk guide_config rule_* CRUD, daily-settings rule_config isolation, and enable-upcoming-self-days API', async () => {
  const srv = await startLocalApp();
  const TS = Date.now();
  const todayStr = toTaipeiDateString(new Date());
  const pastSelfStr = addDaysYmd(todayStr, -2);
  const futureSelfOffStr = addDaysYmd(todayStr, 5);
  const futureNormalStr = addDaysYmd(todayStr, 6);
  const trackedDates = [pastSelfStr, futureSelfOffStr, futureNormalStr];

  let savedKiosk = null;
  let savedSelfCash = null;
  let savedPegboardS = null;
  let noPermStaff = null;
  let equipStaff = null;
  const savedDailyByStr = new Map();

  try {
    await ensureDefaultEquipmentConfigs();
    await ensureDefaultPaymentMethods();

    savedKiosk = await prisma.kioskSetting.findUnique({ where: { id: 1 } });
    savedSelfCash = await prisma.paymentMethodConfig.findUnique({ where: { code: 'self_cash' } });
    savedPegboardS = await prisma.equipmentConfig.findUnique({ where: { id: 'pegboard_s' } });

    for (const dStr of trackedDates) {
      const existing = await prisma.dailySetting.findUnique({ where: { date: dateOnly(dStr) } });
      savedDailyByStr.set(dStr, existing);
    }

    const adminToken = generateToken({
      role: 'admin',
      isSuperAdmin: true,
      name: 'R67SuperAdmin',
      pwd_hash: getSuperAdminFingerprint()
    });

    noPermStaff = await prisma.adminUser.create({
      data: {
        name: `R67_NoPerm_${TS}`,
        password: `r67_pw_${TS}`,
        role: 'staff',
        permissions: ['reservations'],
        is_active: true
      }
    });
    const noPermToken = generateToken({
      id: noPermStaff.id,
      role: 'admin',
      isSuperAdmin: false,
      name: noPermStaff.name,
      permissions: ['reservations'],
      token_version: noPermStaff.token_version
    });

    equipStaff = await prisma.adminUser.create({
      data: {
        name: `R67_Equip_${TS}`,
        password: `r67_eq_${TS}`,
        role: 'staff',
        permissions: ['equipment'],
        is_active: true
      }
    });
    const equipToken = generateToken({
      id: equipStaff.id,
      role: 'admin',
      isSuperAdmin: false,
      name: equipStaff.name,
      permissions: ['equipment'],
      token_version: equipStaff.token_version
    });

    // Seed wifi_ssid, wifi_password, and food_rule first
    await prisma.kioskSetting.upsert({
      where: { id: 1 },
      update: {
        early_minutes: 30,
        prepay_deadline_hour: 12,
        guide_config_json: {
          wifi_ssid: 'R67GuestWifi',
          wifi_password: 'r67-internal-wifi-password',
          iron_pickup_note: 'R67 custom pickup note',
          food_rule: 'R67 custom food rule',
          smart_board_guide_enabled: true,
          external_5f_guide_enabled: true
        }
      },
      create: {
        id: 1,
        early_minutes: 30,
        prepay_deadline_hour: 12,
        guide_config_json: {
          wifi_ssid: 'R67GuestWifi',
          wifi_password: 'r67-internal-wifi-password',
          iron_pickup_note: 'R67 custom pickup note',
          food_rule: 'R67 custom food rule',
          smart_board_guide_enabled: true,
          external_5f_guide_enabled: true
        }
      }
    });

    // 1. PUT /api/kiosk/settings updates only 7 rule_* fields without clobbering wifi/food_rule
    const customRulePatch = {
      rule_card_title: 'R67 自訂半自助標題',
      rule_summary_text: '自訂摘要・提前 {提前分鐘} 分',
      rule_audience_text: '限已會拼豆朋友',
      rule_teaching_text: '無現場教學',
      rule_iron_text: '{熨燙時間}，請連同底板放燙豆區',
      rule_entry_text: '請提前 {提前分鐘} 分鐘報到',
      rule_payment_text: '請於 {付款期限} 前完成付款'
    };

    const putRes = await fetch(`${srv.baseUrl}/api/kiosk/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ guide_config_json: customRulePatch })
    });
    assert.equal(putRes.status, 200);
    const putData = await putRes.json();
    assert.equal(putData.setting.guide_config.wifi_ssid, 'R67GuestWifi');
    assert.equal(putData.setting.guide_config.food_rule, 'R67 custom food rule');
    assert.equal(putData.setting.guide_config.rule_card_title, 'R67 自訂半自助標題');

    // 2. Over 300 chars returns 422
    const tooLongRes = await fetch(`${srv.baseUrl}/api/kiosk/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        guide_config_json: { rule_card_title: 'x'.repeat(301) }
      })
    });
    assert.equal(tooLongRes.status, 422);

    // 3. Seed self-service date + enable self_cash and inspect GET /api/daily-settings & public/self-guide
    if (savedSelfCash) {
      await prisma.paymentMethodConfig.update({
        where: { code: 'self_cash' },
        data: { is_enabled: true, enabled_for_self_service: true }
      });
    }

    await prisma.dailySetting.upsert({
      where: { date: dateOnly(futureSelfOffStr) },
      update: {
        day_type: 'self',
        is_self_service: true,
        self_allow_equipment: false,
        iron_mode: 'today'
      },
      create: {
        date: dateOnly(futureSelfOffStr),
        day_type: 'self',
        is_self_service: true,
        self_allow_equipment: false,
        iron_mode: 'today'
      }
    });

    const dailyRes = await fetch(`${srv.baseUrl}/api/daily-settings?date=${futureSelfOffStr}`);
    assert.equal(dailyRes.status, 200);
    const dailyData = await dailyRes.json();
    assert.equal(dailyData.self_service?.cash_open, true);
    assert.deepEqual(Object.keys(dailyData.self_service?.rule_config || {}), [...SELF_RULE_CONFIG_KEYS]);
    assert.equal(dailyData.self_service.rule_config.rule_card_title, 'R67 自訂半自助標題');
    assert.equal('wifi_password' in (dailyData.self_service.rule_config || {}), false);
    assert.equal(JSON.stringify(dailyData).includes('r67-internal-wifi-password'), false);

    const publicGuideRes = await fetch(`${srv.baseUrl}/api/kiosk/public/self-guide`);
    assert.equal(publicGuideRes.status, 200);
    const publicGuideData = await publicGuideRes.json();
    assert.equal(publicGuideData.guide_config.rule_card_title, 'R67 自訂半自助標題');
    assert.equal(publicGuideData.guide_config.rule_entry_text, '請提前 {提前分鐘} 分鐘報到');

    // 4. Clearing all 7 rule_* keys persists empty strings without clobbering wifi_ssid / food_rule
    const emptyPatch = Object.fromEntries(SELF_RULE_CONFIG_KEYS.map((k) => [k, '']));
    const clearRes = await fetch(`${srv.baseUrl}/api/kiosk/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ guide_config_json: emptyPatch })
    });
    assert.equal(clearRes.status, 200);
    const clearData = await clearRes.json();
    for (const k of SELF_RULE_CONFIG_KEYS) {
      assert.equal(clearData.setting.guide_config[k], '');
    }
    assert.equal(clearData.setting.guide_config.wifi_ssid, 'R67GuestWifi');
    assert.equal(clearData.setting.guide_config.food_rule, 'R67 custom food rule');

    const dailyClearedRes = await fetch(`${srv.baseUrl}/api/daily-settings?date=${futureSelfOffStr}`);
    const dailyCleared = await dailyClearedRes.json();
    assert.equal(dailyCleared.self_service.rule_config.rule_card_title, '');

    // 5. Equipment guard API: past self day + future normal day + future self day with equipment disabled
    await prisma.dailySetting.upsert({
      where: { date: dateOnly(pastSelfStr) },
      update: { day_type: 'self', is_self_service: true, self_allow_equipment: false },
      create: { date: dateOnly(pastSelfStr), day_type: 'self', is_self_service: true, self_allow_equipment: false }
    });
    await prisma.dailySetting.upsert({
      where: { date: dateOnly(futureNormalStr) },
      update: { day_type: 'weekday', is_self_service: false, self_allow_equipment: false },
      create: { date: dateOnly(futureNormalStr), day_type: 'weekday', is_self_service: false, self_allow_equipment: false }
    });
    await prisma.equipmentConfig.update({
      where: { id: 'pegboard_s' },
      data: { visibility_status: 'ACTIVE', self_enabled: true }
    });

    const equipAdminRes = await fetch(`${srv.baseUrl}/api/equipment/admin`, {
      headers: { Authorization: `Bearer ${equipToken}` }
    });
    assert.equal(equipAdminRes.status, 200);
    const equipAdminData = await equipAdminRes.json();
    assert.ok(Array.isArray(equipAdminData.self_days_without_equipment?.dates));
    assert.ok(equipAdminData.self_days_without_equipment.dates.includes(futureSelfOffStr));
    assert.equal(equipAdminData.self_days_without_equipment.dates.includes(pastSelfStr), false);
    assert.equal(equipAdminData.self_days_without_equipment.dates.includes(futureNormalStr), false);

    // Before enabling: customer availability on futureSelfOffStr returns []
    const availBeforeRes = await fetch(`${srv.baseUrl}/api/equipment/availability?date=${futureSelfOffStr}`);
    const availBeforeData = await availBeforeRes.json();
    assert.equal(availBeforeData.equipments.length, 0);

    // Unauthorized staff gets 403
    const forbiddenRes = await fetch(`${srv.baseUrl}/api/equipment/admin/enable-upcoming-self-days`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${noPermToken}` }
    });
    assert.equal(forbiddenRes.status, 403);

    // Authorized equipment staff bulk enables upcoming self days
    const enableRes = await fetch(`${srv.baseUrl}/api/equipment/admin/enable-upcoming-self-days`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${equipToken}` }
    });
    assert.equal(enableRes.status, 200);
    const enableData = await enableRes.json();
    assert.ok(enableData.updated_count >= 1);
    assert.ok(enableData.dates.includes(futureSelfOffStr));
    assert.equal(enableData.dates.includes(pastSelfStr), false);
    assert.equal(enableData.dates.includes(futureNormalStr), false);

    // Past self day and future normal day remain untouched
    const pastAfter = await prisma.dailySetting.findUnique({ where: { date: dateOnly(pastSelfStr) } });
    const normalAfter = await prisma.dailySetting.findUnique({ where: { date: dateOnly(futureNormalStr) } });
    const futureAfter = await prisma.dailySetting.findUnique({ where: { date: dateOnly(futureSelfOffStr) } });
    assert.equal(pastAfter.self_allow_equipment, false);
    assert.equal(normalAfter.self_allow_equipment, false);
    assert.equal(futureAfter.self_allow_equipment, true);

    // Audit record written in AccountingEvent
    const auditEvt = await prisma.accountingEvent.findFirst({
      where: {
        event_type: 'daily_setting_changed',
        target_type: 'daily_setting',
        staff_name: equipStaff.name
      },
      orderBy: { id: 'desc' }
    });
    assert.ok(auditEvt, 'Expected daily_setting_changed audit event');

    // After enabling: availability returns pegboard_s
    const availAfterRes = await fetch(`${srv.baseUrl}/api/equipment/availability?date=${futureSelfOffStr}`);
    const availAfterData = await availAfterRes.json();
    assert.ok(availAfterData.equipments.some((e) => e.id === 'pegboard_s'));

    // Refresh /api/equipment/admin no longer includes futureSelfOffStr
    const equipAdminAfter = await fetch(`${srv.baseUrl}/api/equipment/admin`, {
      headers: { Authorization: `Bearer ${equipToken}` }
    });
    const equipAdminAfterData = await equipAdminAfter.json();
    assert.equal(equipAdminAfterData.self_days_without_equipment.dates.includes(futureSelfOffStr), false);
  } finally {
    if (savedKiosk) {
      await prisma.kioskSetting.update({
        where: { id: 1 },
        data: {
          early_minutes: savedKiosk.early_minutes,
          prepay_deadline_hour: savedKiosk.prepay_deadline_hour,
          guide_config_json: savedKiosk.guide_config_json
        }
      }).catch(() => {});
    }
    if (savedSelfCash) {
      await prisma.paymentMethodConfig.update({
        where: { code: 'self_cash' },
        data: {
          is_enabled: savedSelfCash.is_enabled,
          enabled_for_self_service: savedSelfCash.enabled_for_self_service
        }
      }).catch(() => {});
    }
    if (savedPegboardS) {
      await prisma.equipmentConfig.update({
        where: { id: 'pegboard_s' },
        data: {
          visibility_status: savedPegboardS.visibility_status,
          self_enabled: savedPegboardS.self_enabled
        }
      }).catch(() => {});
    }
    for (const [dStr, orig] of savedDailyByStr.entries()) {
      const dObj = dateOnly(dStr);
      if (orig) {
        await prisma.dailySetting.update({
          where: { date: dObj },
          data: {
            day_type: orig.day_type,
            is_self_service: orig.is_self_service,
            self_allow_equipment: orig.self_allow_equipment,
            iron_mode: orig.iron_mode
          }
        }).catch(() => {});
      } else {
        await prisma.dailySetting.delete({ where: { date: dObj } }).catch(() => {});
      }
    }
    if (noPermStaff) {
      await prisma.adminUser.delete({ where: { id: noPermStaff.id } }).catch(() => {});
    }
    if (equipStaff) {
      await prisma.adminUser.delete({ where: { id: equipStaff.id } }).catch(() => {});
    }
    await srv.close();
  }
});
