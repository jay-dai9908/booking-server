import test from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../../src/prismaClient.js';
import { waivePayment, supplementPayment } from '../../src/services/billing/billService.js';
import {
  setDisplayStateProvider,
  subscribeDisplayClient
} from '../../src/services/display/displayBus.js';
import { dateOnly, toTaipeiDateString } from '../../../shared/time.js';

test('Round 1-A (A-3): waivePayment stops running timer, triggers displayBus.floorChanged, and allows supplementPayment', async (t) => {
  const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const bookingRef = `R81WAIVE_${runId}`;
  const todayStr = toTaipeiDateString(new Date());
  const todayDate = dateOnly(todayStr);

  let session = null;
  let customer = null;
  let addon = null;
  let unsubscribeDisplay = null;

  t.after(async () => {
    if (unsubscribeDisplay) unsubscribeDisplay();
    setDisplayStateProvider(null);
    await prisma.printJob.deleteMany({ where: { booking_ref: bookingRef } }).catch(() => {});
    await prisma.payment.deleteMany({ where: { booking_ref: bookingRef } }).catch(() => {});
    await prisma.bookingPerson.deleteMany({ where: { booking_ref: bookingRef } }).catch(() => {});
    await prisma.reservation.deleteMany({ where: { booking_ref: bookingRef } }).catch(() => {});
    if (addon?.id) await prisma.addonItem.delete({ where: { id: addon.id } }).catch(() => {});
    if (customer?.id) await prisma.user.delete({ where: { id: customer.id } }).catch(() => {});
    if (session?.id) await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
  });

  customer = await prisma.user.create({
    data: {
      line_user_id: `line_r81_${runId}`,
      name: `R81免收測試客`,
      phone: `0981${String(Date.now()).slice(-6)}`
    }
  });

  session = await prisma.session.create({
    data: {
      session_date: todayDate,
      start_time: '14:00',
      end_time: '16:00',
      max_capacity: 20
    }
  });

  const startedAt = new Date(Date.now() - 45 * 60 * 1000);
  await prisma.reservation.create({
    data: {
      booking_ref: bookingRef,
      session_id: session.id,
      user_id: customer.id,
      pax: 1,
      status: 'confirmed',
      attendance: 'checked_in',
      checked_in_at: startedAt,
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
      booking_ref: bookingRef,
      person_no: 1,
      seat_code: 'A1-1',
      status: 'active',
      billing_start_at: startedAt,
      timer_started_at: startedAt,
      timer_ended_at: null
    }
  });

  addon = await prisma.addonItem.create({
    data: {
      name: `R81測試鑰匙圈_${runId}`,
      price: 60,
      is_active: true
    }
  });

  let displayStateEvents = 0;
  setDisplayStateProvider(async () => ({ ok: true, seq: displayStateEvents + 1 }));
  unsubscribeDisplay = subscribeDisplayClient({
    sendEvent: (eventName) => {
      if (eventName === 'state') displayStateEvents += 1;
    }
  });

  // 1. Waive payment for person 1
  const waiveRes = await waivePayment(
    bookingRef,
    { person_nos: [1], reason: '店家招待' },
    { id: null, name: 'R81測試店員' },
    { device_id: 'dev-r81', device_label: '測試櫃檯' }
  );
  assert.equal(waiveRes.payment.kind, 'waive');
  assert.equal(waiveRes.payment.status, 'valid');
  assert.equal(waiveRes.status.code, 'waived');

  // Verify timer was ended inside waivePayment transaction
  const bpAfterWaive = await prisma.bookingPerson.findFirst({
    where: { booking_ref: bookingRef, person_no: 1 }
  });
  assert.ok(bpAfterWaive.timer_ended_at, 'waivePayment should set timer_ended_at for running timer');

  // Wait for displayBus debounce (1000ms)
  await new Promise((r) => setTimeout(r, 1250));
  assert.ok(displayStateEvents >= 1, `expected displayBus floorChanged event >= 1, got ${displayStateEvents}`);

  // 2. Supplement payment after waive should succeed
  const supRes = await supplementPayment(
    bookingRef,
    {
      client_batch_id: `r81-sup-${runId}`,
      person_no: 1,
      items: [{ type: 'addon', addon_id: addon.id, qty: 2 }],
      method: 'cash',
      cash_received: 120,
      print: false
    },
    { id: null, name: 'R81測試店員' },
    { device_id: 'dev-r81', device_label: '測試櫃檯' }
  );
  assert.equal(supRes.payment.kind, 'supplement');
  assert.equal(supRes.payment.amount, 120);
  assert.equal(supRes.payment.status, 'valid');

  // 3. Verify AccountingEvent remained append-only (has waive/supplement records, no corruption)
  const waiveEvents = await prisma.accountingEvent.findMany({
    where: { booking_ref: bookingRef }
  });
  assert.ok(waiveEvents.length >= 1, 'should record accounting events for waive/supplement');
});
