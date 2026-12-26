import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import express from 'express';
import cookieParser from 'cookie-parser';
import prisma from '../../src/prismaClient.js';
import { generateToken } from '../../src/middlewares/authMiddleware.js';
import dailySettingsRoutes from '../../src/routes/dailySettings.js';
import reservationRoutes from '../../src/routes/reservations.js';
import { markPastCheckedInAsCompleted } from '../../src/cronJobs.js';
import { processKioskAccess, summarizeBookingBoards } from '../../src/services/kiosk/accessService.js';
import { getReservationEntryPass } from '../../src/services/kiosk/entryService.js';
import { dateOnly, toTaipeiDateString } from '../../../shared/time.js';
import { bookedMinutes } from '../../../frontend/src/utils/admin/floorSelectors.js';

function startTestApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/daily-settings', dailySettingsRoutes);
  app.use('/api/reservations', reservationRoutes);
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

test('Domain (B-1 & B-2): midnight cron protection, RE_ENTRY on closed day & overnight, completed/no_show block, moveSeat sync', async (t) => {
  const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const dYestStr = '2026-12-28';
  const dTodayStr = toTaipeiDateString(new Date());
  const dYestObj = dateOnly(dYestStr);
  const dTodayObj = dateOnly(dTodayStr);
  const midnightNow = new Date('2026-12-29T00:05:00+08:00');
  const dNextStr = '2026-12-29';
  const dNextObj = dateOnly(dNextStr);

  const refOvernight = `DOMB1_ON_${runId}`;
  const refOldDone = `DOMB1_OD_${runId}`;
  const refCompleted = `DOMB1_CP_${runId}`;
  const refNoShow = `DOMB1_NS_${runId}`;
  const refInHouseClosed = `DOMB1_IH_${runId}`;
  const refNewClosed = `DOMB1_NC_${runId}`;
  const refMove = `DOMB1_MV_${runId}`;
  const allRefs = [refOvernight, refOldDone, refCompleted, refNoShow, refInHouseClosed, refNewClosed, refMove];

  const eqId = `dom_eq_${runId}`;
  let srv = null;
  let admin = null;
  let customer = null;
  let sOvernight = null;
  let sOld = null;
  let sToday = null;
  let prevTodaySetting = null;
  const createdUserIds = [];

  t.after(async () => {
    if (srv) await srv.close().catch(() => {});
    for (const ref of allRefs) {
      await prisma.kioskAccessLog.deleteMany({ where: { booking_ref: ref } }).catch(() => {});
      await prisma.bookingEquipment.deleteMany({ where: { booking_ref: ref } }).catch(() => {});
      await prisma.bookingPrepay.deleteMany({ where: { booking_ref: ref } }).catch(() => {});
      await prisma.bookingPerson.deleteMany({ where: { booking_ref: ref } }).catch(() => {});
      await prisma.reservation.deleteMany({ where: { booking_ref: ref } }).catch(() => {});
    }
    await prisma.equipmentConfig.deleteMany({ where: { id: eqId } }).catch(() => {});
    if (sOvernight?.id) await prisma.session.delete({ where: { id: sOvernight.id } }).catch(() => {});
    if (sOld?.id) await prisma.session.delete({ where: { id: sOld.id } }).catch(() => {});
    if (sToday?.id) await prisma.session.delete({ where: { id: sToday.id } }).catch(() => {});
    await prisma.dailySetting.deleteMany({ where: { date: { in: [dYestObj, dNextObj] } } }).catch(() => {});
    if (prevTodaySetting) {
      await prisma.dailySetting.upsert({
        where: { date: dTodayObj },
        update: {
          day_type: prevTodaySetting.day_type,
          is_self_service: prevTodaySetting.is_self_service,
          closed_note: prevTodaySetting.closed_note
        },
        create: prevTodaySetting
      }).catch(() => {});
    } else {
      await prisma.dailySetting.deleteMany({ where: { date: dTodayObj } }).catch(() => {});
    }
    if (createdUserIds.length) await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
    if (admin?.id) await prisma.adminUser.delete({ where: { id: admin.id } }).catch(() => {});
  });

  // Case 3a: bookedMinutes handles overnight 23:00-01:00 === 120
  assert.equal(bookedMinutes({ start_time: '23:00', end_time: '01:00' }), 120);

  srv = await startTestApp();
  admin = await prisma.adminUser.create({
    data: { name: `DOMB1管理_${runId}`, password: `domb1-${runId}`, permissions: ['all'], is_active: true }
  });
  const token = generateToken({ id: admin.id, name: admin.name, role: 'admin', isSuperAdmin: true, permissions: ['all'], token_version: admin.token_version });
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  const mkUser = async (suffix, phoneSuffix) => {
    const u = await prisma.user.create({
      data: {
        line_user_id: `U_domb1_${suffix}_${runId}`,
        name: `DOMB1顧客_${suffix}`,
        phone: `0984${phoneSuffix}`
      }
    });
    createdUserIds.push(u.id);
    return u;
  };
  const rand6 = String(Math.floor(100000 + Math.random() * 899999));
  customer = await mkUser('ov', rand6);
  const uOld = await mkUser('old', String((Number(rand6) + 1) % 999999).padStart(6, '0'));
  const uComp = await mkUser('cp', String((Number(rand6) + 2) % 999999).padStart(6, '0'));
  const uNs = await mkUser('ns', String((Number(rand6) + 3) % 999999).padStart(6, '0'));
  const uInHouse = await mkUser('ih', String((Number(rand6) + 4) % 999999).padStart(6, '0'));
  const uNew = await mkUser('nw', String((Number(rand6) + 5) % 999999).padStart(6, '0'));

  prevTodaySetting = await prisma.dailySetting.findUnique({ where: { date: dTodayObj } });
  await prisma.dailySetting.upsert({
    where: { date: dYestObj },
    update: { is_self_service: true, day_type: 'auto' },
    create: { date: dYestObj, is_self_service: true, day_type: 'auto' }
  });
  await prisma.dailySetting.upsert({
    where: { date: dNextObj },
    update: { is_self_service: true, day_type: 'auto' },
    create: { date: dNextObj, is_self_service: true, day_type: 'auto' }
  });
  await prisma.dailySetting.upsert({
    where: { date: dTodayObj },
    update: { is_self_service: true, day_type: 'auto' },
    create: { date: dTodayObj, is_self_service: true, day_type: 'auto' }
  });

  sOvernight = await prisma.session.create({
    data: { session_date: dYestObj, start_time: '23:00', end_time: '01:00', max_capacity: 20 }
  });
  sOld = await prisma.session.create({
    data: { session_date: dYestObj, start_time: '10:00', end_time: '12:00', max_capacity: 20 }
  });
  sToday = await prisma.session.create({
    data: { session_date: dTodayObj, start_time: '13:00', end_time: '15:00', max_capacity: 20 }
  });

  const ovStart = new Date('2026-12-28T23:00:00+08:00');
  const oldStart = new Date('2026-12-28T10:00:00+08:00');
  const oldEnd = new Date('2026-12-28T12:00:00+08:00');

  // Overnight active booking
  await prisma.reservation.create({
    data: {
      booking_ref: refOvernight, session_id: sOvernight.id, user_id: customer.id,
      pax: 1, status: 'confirmed', attendance: 'checked_in', checked_in_at: ovStart,
      assigned_seats: ['A1-1'], is_self_service: true, billing_status: 'paid', is_paid: true
    }
  });
  await prisma.bookingPerson.create({
    data: { booking_ref: refOvernight, person_no: 1, seat_code: 'A1-1', status: 'active', billing_start_at: ovStart, timer_started_at: ovStart }
  });

  // Old past-grace booking (eligible for cron completion)
  await prisma.reservation.create({
    data: {
      booking_ref: refOldDone, session_id: sOld.id, user_id: uOld.id,
      pax: 1, status: 'confirmed', attendance: 'checked_in', checked_in_at: oldStart,
      assigned_seats: ['A1-2'], is_self_service: true, billing_status: 'paid', is_paid: true
    }
  });
  await prisma.bookingPerson.create({
    data: { booking_ref: refOldDone, person_no: 1, seat_code: 'A1-2', status: 'active', billing_start_at: oldStart, timer_started_at: oldStart, timer_ended_at: oldEnd }
  });

  // Case 3b: midnight cron does NOT kill overnight active booking, DOES complete old past-grace booking
  const cronRes = await markPastCheckedInAsCompleted(midnightNow);
  assert.ok(cronRes.skippedCount >= 1, 'Overnight active booking should be skipped by cron');
  const ovAfterCron = await prisma.reservation.findFirst({ where: { booking_ref: refOvernight } });
  assert.equal(ovAfterCron.attendance, 'checked_in', 'Overnight booking must stay checked_in');
  const oldAfterCron = await prisma.reservation.findFirst({ where: { booking_ref: refOldDone } });
  assert.equal(oldAfterCron.attendance, 'completed', 'Past-grace ended booking should be completed');

  // Case 4: 00:05 overnight RE_ENTRY opens door and does NOT push LINE
  let notifyCount = 0;
  const ovAccess = await processKioskAccess(prisma, {
    method: 'phone',
    payload: customer.phone,
    now: midnightNow,
    notifyFn: async () => { notifyCount += 1; }
  });
  assert.equal(ovAccess.result, 'RE_ENTRY');
  assert.equal(ovAccess.open_door, true);
  assert.equal(notifyCount, 0);

  // Completed / no_show bookings cannot RE_ENTRY and entryService reports state='ended'
  await prisma.reservation.create({
    data: {
      booking_ref: refCompleted, session_id: sToday.id, user_id: uComp.id,
      pax: 1, status: 'confirmed', attendance: 'completed', checked_in_at: new Date(),
      assigned_seats: ['A1-3'], is_self_service: true, billing_status: 'paid', is_paid: true
    }
  });
  await prisma.reservation.create({
    data: {
      booking_ref: refNoShow, session_id: sToday.id, user_id: uNs.id,
      pax: 1, status: 'confirmed', attendance: 'no_show', checked_in_at: null,
      assigned_seats: ['A1-4'], is_self_service: true, billing_status: 'paid', is_paid: true
    }
  });
  const nowToday = new Date(`${dTodayStr}T13:30:00+08:00`);
  const compAccess = await processKioskAccess(prisma, { method: 'phone', payload: uComp.phone, now: nowToday, notifyFn: null });
  assert.equal(compAccess.result, 'ENDED');
  assert.equal(compAccess.open_door, false);
  const compEntry = await getReservationEntryPass(prisma, { bookingRef: refCompleted, userId: uComp.id, now: nowToday });
  assert.equal(compEntry.state, 'ended');
  const nsAccess = await processKioskAccess(prisma, { method: 'phone', payload: uNs.phone, now: nowToday, notifyFn: null });
  assert.equal(nsAccess.result, 'ENDED');
  assert.equal(nsAccess.open_door, false);
  const nsEntry = await getReservationEntryPass(prisma, { bookingRef: refNoShow, userId: uNs.id, now: nowToday });
  assert.equal(nsEntry.state, 'ended');

  // Case 5A: Today closed guards in-house guests (409), force close still lets in-house RE_ENTRY and blocks new guests
  await prisma.reservation.create({
    data: {
      booking_ref: refInHouseClosed, session_id: sToday.id, user_id: uInHouse.id,
      pax: 1, status: 'confirmed', attendance: 'checked_in', checked_in_at: nowToday,
      assigned_seats: ['B1-1'], is_self_service: true, billing_status: 'paid', is_paid: true
    }
  });
  await prisma.bookingPerson.create({
    data: { booking_ref: refInHouseClosed, person_no: 1, seat_code: 'B1-1', status: 'active', billing_start_at: nowToday, timer_started_at: nowToday }
  });
  await prisma.reservation.create({
    data: {
      booking_ref: refNewClosed, session_id: sToday.id, user_id: uNew.id,
      pax: 1, status: 'confirmed', attendance: null, checked_in_at: null,
      assigned_seats: ['B1-2'], is_self_service: true, billing_status: 'paid', is_paid: true
    }
  });

  const blockCloseRes = await fetch(`${srv.baseUrl}/api/daily-settings/day-type`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ date: dTodayStr, day_type: 'closed', closed_note: '暴雨臨時休' })
  });
  assert.equal(blockCloseRes.status, 409);
  const blockCloseJson = await blockCloseRes.json();
  assert.equal(blockCloseJson.code, 'IN_HOUSE_GUESTS_EXIST');

  const forceCloseRes = await fetch(`${srv.baseUrl}/api/daily-settings/day-type`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ date: dTodayStr, day_type: 'closed', closed_note: '暴雨臨時休', confirm_in_house: true })
  });
  assert.equal(forceCloseRes.status, 200);

  const ihAccess = await processKioskAccess(prisma, { method: 'phone', payload: uInHouse.phone, now: nowToday, notifyFn: null });
  assert.equal(ihAccess.result, 'RE_ENTRY');
  assert.equal(ihAccess.open_door, true);
  const newAccess = await processKioskAccess(prisma, { method: 'phone', payload: uNew.phone, now: nowToday, notifyFn: null });
  assert.equal(newAccess.result, 'ENDED');
  assert.equal(newAccess.open_door, false);

  // Case B-2: moveSeat syncs BookingPerson.seat_code & summarizeBookingBoards excludes returned boards
  const mvRow = await prisma.reservation.create({
    data: {
      booking_ref: refMove, session_id: sToday.id, user_id: uInHouse.id,
      pax: 1, status: 'confirmed', attendance: 'checked_in', checked_in_at: nowToday,
      assigned_seats: ['B1-3'], is_self_service: false
    }
  });
  await prisma.bookingPerson.create({
    data: { booking_ref: refMove, person_no: 1, seat_code: 'B1-3', status: 'active', billing_start_at: nowToday, timer_started_at: nowToday }
  });
  const mvRes = await fetch(`${srv.baseUrl}/api/reservations/admin/move-seat`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ id: mvRow.id, assigned_seats: ['B1-4'] })
  });
  assert.equal(mvRes.status, 200);
  const mvPerson = await prisma.bookingPerson.findFirst({ where: { booking_ref: refMove, person_no: 1 } });
  assert.equal(mvPerson.seat_code, 'B1-4', 'moveSeat must sync BookingPerson.seat_code');

  await prisma.equipmentConfig.create({
    data: { id: eqId, name: `板測試_${runId}`, visibility_status: 'ACTIVE', total_stock: 5, hourly_rate: 100 }
  });
  await prisma.bookingEquipment.createMany({
    data: [
      { booking_ref: refMove, equipment_id: eqId, equipment_name_snapshot: '舊板已歸還', quantity: 1, rental_hours: 1, end_at: nowToday, ended_reason: 'returned' },
      { booking_ref: refMove, equipment_id: eqId, equipment_name_snapshot: '現役智能板', quantity: 1, rental_hours: 1, end_at: null, ended_reason: null }
    ]
  });
  const boards = await summarizeBookingBoards(prisma, refMove);
  assert.equal(boards.length, 1);
  assert.equal(boards[0].name, '現役智能板');
});
