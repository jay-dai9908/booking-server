import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import cookieParser from 'cookie-parser';
import prisma from '../../src/prismaClient.js';
import { generateToken } from '../../src/middlewares/authMiddleware.js';
import floorRoutes from '../../src/routes/floor.js';
import billingRoutes from '../../src/routes/billing.js';
import reservationRoutes from '../../src/routes/reservations.js';
import { cancelBooking } from '../../src/services/booking/cancelService.js';
import { dateOnly, toTaipeiDateString } from '../../../shared/time.js';

function startTestApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/floor', floorRoutes);
  app.use('/api/billing', billingRoutes);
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

test('Domain (B-3): swapBoard vs addBoardRental concurrency, updateAmount vs putDraft concurrency, and force cancel pass/waive', async (t) => {
  const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const todayStr = toTaipeiDateString(new Date());
  const todayDate = dateOnly(todayStr);

  const refSwap = `DOMB3_SW_${runId}`;
  const refAdd = `DOMB3_AD_${runId}`;
  const refAmt = `DOMB3_AM_${runId}`;
  const refPassCancel = `DOMB3_PC_${runId}`;
  const refWaiveCancel = `DOMB3_WC_${runId}`;
  const allRefs = [refSwap, refAdd, refAmt, refPassCancel, refWaiveCancel];

  const srcBoardId = `dom_src_${runId}`;
  const dstBoardId = `dom_dst_${runId}`;

  let srv = null;
  let admin = null;
  let customer = null;
  let session = null;
  let passPlan = null;
  let userPass = null;
  let createdSession = false;

  t.after(async () => {
    if (srv) await srv.close().catch(() => {});
    for (const ref of allRefs) {
      await prisma.boardPause.deleteMany({ where: { unit_group: { startsWith: `ug_${runId}` } } }).catch(() => {});
      await prisma.bookingEquipment.deleteMany({ where: { booking_ref: ref } }).catch(() => {});
      await prisma.printJob.deleteMany({ where: { booking_ref: ref } }).catch(() => {});
      await prisma.payment.deleteMany({ where: { booking_ref: ref } }).catch(() => {});
      await prisma.bookingPerson.deleteMany({ where: { booking_ref: ref } }).catch(() => {});
      await prisma.reservation.deleteMany({ where: { booking_ref: ref } }).catch(() => {});
    }
    if (userPass?.id) await prisma.userPass.delete({ where: { id: userPass.id } }).catch(() => {});
    if (passPlan?.id) await prisma.passPlan.delete({ where: { id: passPlan.id } }).catch(() => {});
    await prisma.equipmentConfig.deleteMany({ where: { id: { in: [srcBoardId, dstBoardId] } } }).catch(() => {});
    if (createdSession && session?.id) await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    if (customer?.id) await prisma.user.delete({ where: { id: customer.id } }).catch(() => {});
    if (admin?.id) await prisma.adminUser.delete({ where: { id: admin.id } }).catch(() => {});
  });

  srv = await startTestApp();
  admin = await prisma.adminUser.create({
    data: { name: `DOMB3管理_${runId}`, password: `domb3-${runId}`, permissions: ['all'], is_active: true }
  });
  const token = generateToken({ id: admin.id, name: admin.name, role: 'admin', isSuperAdmin: true, permissions: ['all'], token_version: admin.token_version });
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  customer = await prisma.user.create({
    data: { line_user_id: `U_domb3_${runId}`, name: 'DOMB3顧客', phone: `0983${String(Date.now()).slice(-6)}` }
  });

  session = await prisma.session.findUnique({
    where: { session_date_start_time: { session_date: todayDate, start_time: '14:00' } }
  });
  if (!session) {
    session = await prisma.session.create({
      data: { session_date: todayDate, start_time: '14:00', end_time: '16:00', max_capacity: 30 }
    });
    createdSession = true;
  }

  await prisma.equipmentConfig.createMany({
    data: [
      { id: srcBoardId, name: `來源板_${runId}`, visibility_status: 'ACTIVE', total_stock: 5, hourly_rate: 100 },
      { id: dstBoardId, name: `稀有板_${runId}`, visibility_status: 'ACTIVE', total_stock: 1, hourly_rate: 150 }
    ]
  });

  const nowDt = new Date(`${todayStr}T14:30:00+08:00`);
  const startDt = new Date(`${todayStr}T14:00:00+08:00`);
  const endDt = new Date(`${todayStr}T16:00:00+08:00`);

  for (const ref of allRefs) {
    await prisma.reservation.create({
      data: {
        booking_ref: ref,
        session_id: session.id,
        user_id: customer.id,
        pax: 1,
        status: 'confirmed',
        attendance: 'checked_in',
        checked_in_at: startDt,
        assigned_seats: ['A1-1'],
        checkout_details: {
          version: 2,
          rev: 1,
          split_mode: 'proportional',
          persons: [{ person_no: 1, seat_code: 'A1-1', mode: 'hourly' }]
        }
      }
    });
    await prisma.bookingPerson.create({
      data: {
        booking_ref: ref,
        person_no: 1,
        seat_code: 'A1-1',
        status: 'active',
        billing_start_at: startDt,
        timer_started_at: startDt
      }
    });
  }

  const unitGroup = `ug_${runId}`;
  await prisma.bookingEquipment.create({
    data: {
      booking_ref: refSwap,
      equipment_id: srcBoardId,
      equipment_name_snapshot: `來源板_${runId}`,
      quantity: 1,
      rental_hours: 2,
      unit_group: unitGroup,
      segment_no: 1,
      start_at: startDt,
      planned_end_at: endDt,
      covered_sessions: ['14:00-16:00'],
      unit_rate: 100
    }
  });

  // Case 1: Concurrent swapBoard vs addBoardRental competing for the last 1 unit of dstBoardId
  const [swapRes, addRes] = await Promise.all([
    fetch(`${srv.baseUrl}/api/floor/${refSwap}/boards/${unitGroup}/swap`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ to_equipment_id: dstBoardId, now: nowDt.toISOString() })
    }),
    fetch(`${srv.baseUrl}/api/floor/${refAdd}/boards`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        person_no: 1,
        equipment_id: dstBoardId,
        from_at: startDt.toISOString(),
        to_at: endDt.toISOString(),
        now: nowDt.toISOString()
      })
    })
  ]);
  const statuses = [swapRes.status, addRes.status].sort((a, b) => a - b);
  assert.ok(
    (statuses[0] === 200 || statuses[0] === 201) && statuses[1] === 409,
    `Expected exactly 1 success and 1 409 conflict, got [${swapRes.status}, ${addRes.status}]`
  );
  const dstCount = await prisma.bookingEquipment.count({
    where: {
      equipment_id: dstBoardId,
      booking_ref: { in: [refSwap, refAdd] },
      ended_reason: null
    }
  });
  assert.equal(dstCount, 1, 'Zero oversell: exactly 1 active rental of dstBoardId allowed');

  // Case 2: Concurrent updateAmount vs putDraft with same rev -> serialized, loser gets 409
  const [amtRes, draftRes] = await Promise.all([
    fetch(`${srv.baseUrl}/api/reservations/admin/${refAmt}/amount`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ total_amount: 500, reason: '改價A', expected_rev: 1 })
    }),
    fetch(`${srv.baseUrl}/api/billing/${refAmt}/draft`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        base_rev: 1,
        draft: {
          version: 2,
          split_mode: 'proportional',
          persons: [{ person_no: 1, seat_code: 'A1-1', mode: 'hourly' }],
          note: '草稿B'
        }
      })
    })
  ]);
  const amtStatuses = [amtRes.status, draftRes.status].sort((a, b) => a - b);
  assert.deepEqual(amtStatuses, [200, 409], `Expected [200, 409] for concurrent updateAmount vs putDraft, got [${amtRes.status}, ${draftRes.status}]`);

  // Case 3 (Decision ②): Admin confirmPaidCancel=true force cancels pass payment & waive payment
  passPlan = await prisma.passPlan.create({
    data: { code: `DOMB3P_${runId}`, name: '領域測試卡券', pass_type: 'PUNCH_CARD', total_quota: 5, price: 1000 }
  });
  userPass = await prisma.userPass.create({
    data: {
      pass_code: `DOMPC-${runId}`,
      user_id: customer.id,
      plan_id: passPlan.id,
      plan_name_snapshot: passPlan.name,
      pass_type: passPlan.pass_type,
      total_quota: 5,
      remaining_quota: 4,
      status: 'ACTIVE'
    }
  });
  await prisma.reservation.updateMany({ where: { booking_ref: refPassCancel }, data: { is_paid: true, billing_status: 'paid' } });
  await prisma.payment.create({
    data: {
      payment_no: `PAY-DOMP-${runId}`,
      batch_no: `B-DOMP-${runId}`,
      booking_ref: refPassCancel,
      kind: 'charge',
      status: 'valid',
      method: 'pass',
      amount: 0,
      person_nos: [1],
      pass_json: [{ user_pass_id: userPass.id, plan_name: passPlan.name, units: 1, person_no: 1 }],
      breakdown_json: {},
      staff_name: admin.name,
      device_label: '測試櫃檯'
    }
  });
  const passCancelOutcome = await prisma.$transaction((tx) =>
    cancelBooking(tx, {
      booking_ref: refPassCancel,
      actor: 'admin',
      operatorName: admin.name,
      isAdmin: true,
      confirmPaidCancel: true,
      reason: '強制取消測試'
    })
  );
  assert.ok(!passCancelOutcome.errorStatus, `Expected force cancel pass booking success, got ${passCancelOutcome.errorStatus}`);
  const passPayAfter = await prisma.payment.findFirst({ where: { booking_ref: refPassCancel } });
  assert.equal(passPayAfter.status, 'voided');
  const userPassAfter = await prisma.userPass.findUnique({ where: { id: userPass.id } });
  assert.equal(userPassAfter.remaining_quota, 5, 'UserPass remaining_quota must be restored after force cancel');
  const passEvents = await prisma.accountingEvent.findMany({ where: { booking_ref: refPassCancel } });
  assert.ok(passEvents.some((e) => e.event_type === 'pass_restored'));
  assert.ok(passEvents.some((e) => e.event_type === 'payment_voided'));

  await prisma.reservation.updateMany({ where: { booking_ref: refWaiveCancel }, data: { is_paid: true, billing_status: 'waived' } });
  await prisma.payment.create({
    data: {
      payment_no: `PAY-DOMW-${runId}`,
      batch_no: `B-DOMW-${runId}`,
      booking_ref: refWaiveCancel,
      kind: 'waive',
      status: 'valid',
      method: 'none',
      amount: 0,
      waived_amount: 300,
      person_nos: [1],
      breakdown_json: {},
      staff_name: admin.name,
      device_label: '測試櫃檯'
    }
  });
  const waiveCancelOutcome = await prisma.$transaction((tx) =>
    cancelBooking(tx, {
      booking_ref: refWaiveCancel,
      actor: 'admin',
      operatorName: admin.name,
      isAdmin: true,
      confirmPaidCancel: true,
      reason: '強制取消免收單'
    })
  );
  assert.ok(!waiveCancelOutcome.errorStatus, `Expected force cancel waive booking success, got ${waiveCancelOutcome.errorStatus}`);
  const waivePayAfter = await prisma.payment.findFirst({ where: { booking_ref: refWaiveCancel } });
  assert.equal(waivePayAfter.status, 'voided');
});
