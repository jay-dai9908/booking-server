import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import cookieParser from 'cookie-parser';
import prisma from '../../src/prismaClient.js';
import dailySettingsRoutes from '../../src/routes/dailySettings.js';
import { generateToken } from '../../src/middlewares/authMiddleware.js';
import { resolveSyncedPriceTable } from '../../../shared/selfService.js';
import { dateOnly, toTaipeiDateString } from '../../../shared/time.js';

function startLocalApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/daily-settings', dailySettingsRoutes);

  const server = http.createServer(app);
  return new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', (err) => {
      if (err) return reject(err);
      resolve({
        baseUrl: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise((r) => server.close(r))
      });
    });
  });
}

function shiftYmd(ymd, deltaDays) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0)).toISOString().slice(0, 10);
}

test('Round 65: PricePeriod.show_in_price_info default false, /public periods vs active_periods split, and resolveSyncedPriceTable', async (t) => {
  const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const todayStr = toTaipeiDateString(new Date());
  const nextWeekStr = shiftYmd(todayStr, 7);

  let srv = null;
  let staffUser = null;
  const createdPeriodIds = [];

  t.after(async () => {
    if (srv) await srv.close().catch(() => {});
    if (createdPeriodIds.length > 0) {
      await prisma.pricePeriod.deleteMany({ where: { id: { in: createdPeriodIds } } }).catch(() => {});
    }
    if (staffUser?.id) {
      await prisma.adminUser.delete({ where: { id: staffUser.id } }).catch(() => {});
    }
  });

  srv = await startLocalApp();
  const baseUrl = srv.baseUrl;

  staffUser = await prisma.adminUser.create({
    data: {
      name: `R65_Staff_${runId}`,
      password: `r65_pwd_${runId}`,
      role: 'staff',
      permissions: ['sessions'],
      is_active: true
    }
  });

  const sessionsToken = generateToken({
    id: staffUser.id,
    role: 'admin',
    isSuperAdmin: false,
    name: staffUser.name,
    token_version: staffUser.token_version
  });

  // 1. Non-boolean show_in_price_info -> 422
  const badBoolRes = await fetch(`${baseUrl}/api/daily-settings/price-periods`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionsToken}` },
    body: JSON.stringify({
      name: '壞布林值檔期',
      start_date: todayStr,
      end_date: nextWeekStr,
      day_scope: 'self',
      unlimited_price: 420,
      show_in_price_info: 'yes'
    })
  });
  assert.equal(badBoolRes.status, 422);

  // 2. Create period without show_in_price_info -> defaults to false
  const createRes = await fetch(`${baseUrl}/api/daily-settings/price-periods`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionsToken}` },
    body: JSON.stringify({
      name: '平日半自助日優惠',
      start_date: todayStr,
      end_date: nextWeekStr,
      day_scope: 'self',
      days_of_week: [1, 2, 3, 4, 5],
      unlimited_price: 420,
      priority: 3
    })
  });
  assert.equal(createRes.status, 201);
  const createdJson = await createRes.json();
  const pid = createdJson.period.id;
  createdPeriodIds.push(pid);
  assert.equal(createdJson.period.show_in_price_info, false);

  const dbRow = await prisma.pricePeriod.findUnique({ where: { id: pid } });
  assert.equal(dbRow.show_in_price_info, false);

  // 3. Public endpoint: appears in active_periods, NOT in periods, includes priority, leaks zero internal fields
  const pubHiddenRes = await fetch(`${baseUrl}/api/daily-settings/price-periods/public`);
  assert.equal(pubHiddenRes.status, 200);
  const pubHidden = await pubHiddenRes.json();
  assert.equal(Array.isArray(pubHidden.periods), true);
  assert.equal(Array.isArray(pubHidden.active_periods), true);
  assert.equal(pubHidden.periods.some((p) => p.id === pid), false);
  const activeItem = pubHidden.active_periods.find((p) => p.id === pid);
  assert.ok(activeItem, 'Unchecked period must still appear in active_periods');
  assert.equal(activeItem.priority, 3);
  assert.equal(activeItem.show_in_price_info, false);
  assert.equal(JSON.stringify(pubHidden).includes('created_by'), false);

  // Synced price table using active_periods reflects 420 on self_weekday even when hidden from bottom list
  const syncedTable = resolveSyncedPriceTable({
    globalSetting: {
      weekday_hourly_price: 100,
      weekday_unlimited_price: 550,
      weekend_hourly_price: 150,
      weekend_unlimited_price: 800
    },
    periods: pubHidden.active_periods,
    refDate: todayStr
  });
  assert.equal(syncedTable.has_self_section, true);
  assert.equal(syncedTable.self_weekday.cap, 420);
  assert.equal(syncedTable.self_weekday.period?.id, pid);

  // 4. Update show_in_price_info -> true, verify both arrays contain it
  const updateRes = await fetch(`${baseUrl}/api/daily-settings/price-periods/${pid}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionsToken}` },
    body: JSON.stringify({
      name: '平日半自助日優惠',
      start_date: todayStr,
      end_date: nextWeekStr,
      day_scope: 'self',
      days_of_week: [1, 2, 3, 4, 5],
      unlimited_price: 420,
      priority: 3,
      show_in_price_info: true
    })
  });
  assert.equal(updateRes.status, 200);
  const updatedJson = await updateRes.json();
  assert.equal(updatedJson.period.show_in_price_info, true);

  const pubShownRes = await fetch(`${baseUrl}/api/daily-settings/price-periods/public`);
  assert.equal(pubShownRes.status, 200);
  const pubShown = await pubShownRes.json();
  assert.equal(pubShown.periods.some((p) => p.id === pid), true);
  assert.equal(pubShown.active_periods.some((p) => p.id === pid), true);

  // Clean up test period explicitly before end-of-test
  await prisma.pricePeriod.update({
    where: { id: pid },
    data: { start_date: dateOnly(todayStr), is_active: false }
  });
});
