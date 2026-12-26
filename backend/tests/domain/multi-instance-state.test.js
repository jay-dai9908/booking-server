import '../../src/loadEnv.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import prisma from '../../src/prismaClient.js';
import {
  deriveKeys,
  sealRequest,
  openResponse,
  wrapPairKey
} from '../../src/services/kiosk/sgk1.js';
import {
  createKioskEnvelope,
  purgeExpiredKioskSeenRids,
  clearKioskSeenRidsForTest,
  resetKioskEnvelopeStateForTest
} from '../../src/middlewares/kioskEnvelope.js';
import { createDisplayBus } from '../../src/services/display/displayBus.js';

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; }
  };
}

function makeReq(body, ip = '10.9.0.1') {
  return {
    body,
    ip,
    headers: { 'x-forwarded-for': ip },
    socket: { remoteAddress: ip }
  };
}

async function waitFor(predicate, timeoutMs = 4000, stepMs = 40) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, stepMs));
  }
  throw new Error(`waitFor timed out after ${timeoutMs}ms`);
}

test('Domain (2B-4): kiosk_seen_rids is UNLOGGED, blocks cross-instance replay, allows expired reuse, and purges cleanly', async (t) => {
  const pairKey = crypto.randomBytes(32);
  const keys = deriveKeys(pairKey);
  const jwtSecret = process.env.JWT_SECRET;
  const keyWrapped = wrapPairKey(pairKey, jwtSecret);
  let device = null;

  t.after(async () => {
    resetKioskEnvelopeStateForTest();
    if (device?.id) {
      await clearKioskSeenRidsForTest(prisma, device.id).catch(() => {});
      await prisma.kioskDevice.deleteMany({ where: { id: device.id } }).catch(() => {});
    }
  });

  const relRows = await prisma.$queryRaw`
    SELECT relpersistence
    FROM pg_class
    WHERE relname = 'kiosk_seen_rids'
  `;
  assert.equal(relRows.length, 1, 'kiosk_seen_rids table must exist');
  assert.equal(relRows[0].relpersistence, 'u', 'kiosk_seen_rids must be an UNLOGGED table');

  resetKioskEnvelopeStateForTest();
  device = await prisma.kioskDevice.create({
    data: {
      name: 'R2B 雙實例測試報到機',
      key_wrapped: keyWrapped,
      is_active: true,
      paired_at: new Date()
    }
  });

  let nowSec = 1795000000;
  const getNow = () => nowSec * 1000;
  const rid = crypto.randomBytes(16).toString('hex');

  const mwA = createKioskEnvelope('access', { getNow });
  const mwB = createKioskEnvelope('access', { getNow });

  const sealed1 = sealRequest(keys, device.id, 'access', { step: 1 }, { rid, ts: nowSec });
  let nextA = 0;
  const resA = createMockRes();
  await mwA(makeReq(sealed1.httpBody, '10.9.0.10'), resA, () => {
    nextA += 1;
    resA.kioskReply({ ok: true, code: 'OK', body: { from: 'A' } });
  });
  assert.equal(nextA, 1);
  assert.equal(openResponse(keys, device.id, 'access', rid, resA.body).code, 'OK');

  // Second independent middleware instance (simulates restart / second worker) must reject replay
  let nextB1 = 0;
  const resB1 = createMockRes();
  await mwB(makeReq(sealed1.httpBody, '10.9.0.11'), resB1, () => {
    nextB1 += 1;
    resB1.kioskReply({ ok: true, code: 'OK', body: { from: 'B' } });
  });
  assert.equal(nextB1, 0);
  const replayReply = openResponse(keys, device.id, 'access', rid, resB1.body);
  assert.equal(replayReply.ok, false);
  assert.equal(replayReply.code, 'REPLAY');

  // Advance clock past 10-minute replay TTL -> same rid should be accepted again
  nowSec += 601;
  const sealedAfterExpiry = sealRequest(keys, device.id, 'access', { step: 2 }, { rid, ts: nowSec });
  let nextB2 = 0;
  const resB2 = createMockRes();
  await mwB(makeReq(sealedAfterExpiry.httpBody, '10.9.0.12'), resB2, () => {
    nextB2 += 1;
    resB2.kioskReply({ ok: true, code: 'OK', body: { from: 'B-reused' } });
  });
  assert.equal(nextB2, 1);
  assert.equal(openResponse(keys, device.id, 'access', rid, resB2.body).code, 'OK');

  // Verify purgeExpiredKioskSeenRids removes expired rows cleanly
  const replayKey = `${device.id}:${rid}`;
  const deletedCount = await purgeExpiredKioskSeenRids(new Date((nowSec + 601) * 1000), prisma);
  assert.ok(deletedCount >= 1, 'Expected purgeExpiredKioskSeenRids to delete at least 1 expired row');
  const remaining = await prisma.$queryRaw`
    SELECT "rid" FROM "kiosk_seen_rids" WHERE "rid" = ${replayKey}
  `;
  assert.equal(remaining.length, 0);
});

test('Domain (2B-4): displayBus PG LISTEN/NOTIFY syncs debounced state, message, sanitized checkout, and reload across instances', async (t) => {
  const connStr = process.env.TEST_DATABASE_URL;
  assert.ok(connStr, 'TEST_DATABASE_URL must be set');

  const busA = createDisplayBus({ connectionString: connStr });
  const busB = createDisplayBus({ connectionString: connStr });

  const received = [];
  let stateBuildCount = 0;

  t.after(async () => {
    busA.resetDisplayBusForTests();
    busB.resetDisplayBusForTests();
    await busA.stop();
    await busB.stop();
  });

  await busA.start();
  await busB.start();
  assert.equal(busA.isListening(), true);
  assert.equal(busB.isListening(), true);

  busB.setDisplayStateProvider(async () => {
    stateBuildCount += 1;
    return { seq: stateBuildCount };
  });
  busB.subscribeDisplayClient({
    deviceId: 42,
    sendEvent: (event, data) => {
      received.push({ event, data });
    },
    close: () => {}
  });

  // 1. Rapid floorChanged() x3 on busA -> coalesced to exactly 1 state event on busB
  busA.floorChanged();
  busA.floorChanged();
  busA.floorChanged();
  await waitFor(() => received.some((e) => e.event === 'state'), 3000);
  await new Promise((r) => setTimeout(r, 350));
  const stateEvents = received.filter((e) => e.event === 'state');
  assert.equal(stateEvents.length, 1, `Expected 1 debounced state event on busB, got ${stateEvents.length}`);

  // 2. Staff message set & clear
  busA.setStaffMessage({ payload: { active: true, id: 'msg-r2b', text: '跨進程通知測試' }, ttlMs: 10000 });
  await waitFor(() => received.some((e) => e.event === 'message' && e.data?.id === 'msg-r2b'), 3000);
  assert.equal(busB.getActiveMessage()?.text, '跨進程通知測試');

  busA.clearStaffMessage();
  await waitFor(() => received.some((e) => e.event === 'message' && e.data?.active === false), 3000);
  assert.equal(busB.getActiveMessage(), null);

  // 3. Checkout sync strips PII / booking_ref on NOTIFY wire, and clearCheckoutSync matches by hash
  const secretRef = `R2B-PRIVATE-REF-${Date.now()}`;
  busA.setCheckoutSync({
    booking_ref: secretRef,
    payload: {
      active: true,
      phase: 'open',
      amount_due: 300,
      booking_ref: secretRef,
      customer_name: '機密姓名',
      phone: '555-0100'
    },
    autoClearMs: 0
  });
  await waitFor(() => received.some((e) => e.event === 'checkout' && e.data?.phase === 'open'), 3000);
  const coEvent = received.find((e) => e.event === 'checkout' && e.data?.phase === 'open');
  assert.equal(coEvent.data.amount_due, 300);
  assert.equal(Object.prototype.hasOwnProperty.call(coEvent.data, 'booking_ref'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(coEvent.data, 'customer_name'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(coEvent.data, 'phone'), false);

  busA.clearCheckoutSync(secretRef);
  await waitFor(() => received.some((e) => e.event === 'checkout' && e.data?.phase === 'close'), 3000);
  assert.equal(busB.getActiveCheckout(), null);

  // 4. Targeted device reload
  busA.reloadDevice(42);
  await waitFor(() => received.some((e) => e.event === 'reload'), 3000);
});
