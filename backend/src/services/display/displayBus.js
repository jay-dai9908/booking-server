import crypto from 'node:crypto';
import pg from 'pg';
import defaultPrisma from '../../prismaClient.js';

export const DISPLAY_BUS_CHANNEL = 'sg_display_bus';

const DEBOUNCE_MS = 1000; // Coalesce rapid floor/billing/setting changes within 1-2s
const MAX_NOTIFY_BYTES = 7500;
const RECONNECT_BACKOFF_MS = [1000, 2000, 5000, 10000, 30000];
const FORBIDDEN_NOTIFY_KEYS = [
  'booking_ref',
  'customer_name',
  'name',
  'phone',
  'customer_phone',
  'line_user_id',
  'twqr_account',
  'twqr_payload'
];

function hashBookingRef(bookingRef) {
  return crypto
    .createHash('sha256')
    .update(String(bookingRef || ''))
    .digest('hex')
    .slice(0, 32);
}

function sanitizeNotifyPayload(payload) {
  if (!payload || typeof payload !== 'object') return payload;
  const clone = { ...payload };
  for (const key of FORBIDDEN_NOTIFY_KEYS) {
    if (Object.prototype.hasOwnProperty.call(clone, key)) {
      delete clone[key];
    }
  }
  return clone;
}

function serializeNotifyEvent(eventObj) {
  let msg = eventObj;
  let serialized = JSON.stringify(msg);
  if (Buffer.byteLength(serialized, 'utf8') < MAX_NOTIFY_BYTES) {
    return serialized;
  }

  // Fallback for large checkout payloads: drop per-person line items before giving up
  if (msg?.type === 'checkout_set' && msg.payload && typeof msg.payload === 'object') {
    msg = {
      ...msg,
      payload: {
        ...msg.payload,
        persons: [],
        per_person_detail: false
      }
    };
    serialized = JSON.stringify(msg);
    if (Buffer.byteLength(serialized, 'utf8') < MAX_NOTIFY_BYTES) {
      return serialized;
    }
  }

  console.warn(`[displayBus] NOTIFY payload exceeded ${MAX_NOTIFY_BYTES} bytes (type=${msg?.type}); skipping cross-process publish`);
  return null;
}

function resolveDefaultConnectionString() {
  if (process.env.NODE_ENV === 'test' && process.env.TEST_DATABASE_URL) {
    return process.env.TEST_DATABASE_URL;
  }
  return process.env.DATABASE_URL || '';
}

/**
 * Create a display event bus backed by PostgreSQL LISTEN/NOTIFY with local debounce & fallback.
 * Calling start() opens a dedicated PG LISTEN connection; without start(), events still dispatch locally
 * and attempt non-blocking pg_notify via Prisma when possible.
 */
export function createDisplayBus(options = {}) {
  const instanceId = crypto.randomUUID();
  const db = options.prisma || defaultPrisma;
  const getConnectionString = () => options.connectionString || resolveDefaultConnectionString();

  const subscribers = new Set();
  let stateProvider = null;
  let debounceTimer = null;
  let flushInFlight = false;
  let pendingReflush = false;

  // Single active checkout sync state (booking_ref kept strictly server-side; only hash sent over NOTIFY)
  let activeCheckoutRef = null;
  let activeCheckoutRefHash = null;
  let activeCheckoutPayload = null;
  let checkoutClearTimer = null;

  // Single active staff push message state
  let activeMessagePayload = null;
  let messageExpiresAtMs = 0;
  let messageClearTimer = null;

  // PG LISTEN/NOTIFY connection state
  let listenClient = null;
  let listenReady = false;
  let starting = false;
  let stopped = false;
  let reconnectTimer = null;
  let reconnectAttempt = 0;
  let notifyChain = Promise.resolve();

  function broadcastEvent(eventName, payload) {
    for (const client of Array.from(subscribers)) {
      try {
        client.sendEvent(eventName, payload);
      } catch {
        subscribers.delete(client);
      }
    }
  }

  async function broadcastStateNow() {
    if (subscribers.size === 0 || typeof stateProvider !== 'function') return;
    if (flushInFlight) {
      pendingReflush = true;
      return;
    }
    flushInFlight = true;
    try {
      const state = await stateProvider();
      broadcastEvent('state', state);
    } catch (err) {
      console.error('[displayBus] broadcastStateNow error:', err.message);
    } finally {
      flushInFlight = false;
      if (pendingReflush) {
        pendingReflush = false;
        scheduleFloorChanged();
      }
    }
  }

  function scheduleFloorChanged() {
    if (subscribers.size === 0) return;
    if (debounceTimer) return;
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      broadcastStateNow();
    }, DEBOUNCE_MS);
    if (debounceTimer.unref) debounceTimer.unref();
  }

  function applyReloadDevice(deviceId) {
    const id = Number(deviceId);
    for (const client of Array.from(subscribers)) {
      if (client.deviceId === id) {
        try {
          client.sendEvent('reload', { reason: 'admin_reload', at: new Date().toISOString() });
        } catch {
          subscribers.delete(client);
        }
      }
    }
  }

  function applyDeviceLoggedOut(deviceId) {
    const id = Number(deviceId);
    for (const client of Array.from(subscribers)) {
      if (client.deviceId === id) {
        try {
          client.sendEvent('logout', { error: 'DISPLAY_LOGGED_OUT' });
          client.close();
        } catch {
          // ignore close errors
        }
        subscribers.delete(client);
      }
    }
  }

  function applyCheckoutSet({ booking_ref = null, refHash = null, payload, autoClearMs }) {
    if (checkoutClearTimer) {
      clearTimeout(checkoutClearTimer);
      checkoutClearTimer = null;
    }
    activeCheckoutRef = booking_ref;
    activeCheckoutRefHash = refHash || (booking_ref ? hashBookingRef(booking_ref) : null);
    activeCheckoutPayload = payload;
    broadcastEvent('checkout', payload);

    if (autoClearMs && autoClearMs > 0) {
      checkoutClearTimer = setTimeout(() => {
        checkoutClearTimer = null;
        activeCheckoutRef = null;
        activeCheckoutRefHash = null;
        activeCheckoutPayload = null;
        broadcastEvent('checkout', { active: false, phase: 'close' });
      }, autoClearMs);
      if (checkoutClearTimer.unref) checkoutClearTimer.unref();
    }
  }

  function applyCheckoutClearByHash(refHash) {
    if (!activeCheckoutRefHash || activeCheckoutRefHash !== refHash) {
      return false;
    }
    if (checkoutClearTimer) {
      clearTimeout(checkoutClearTimer);
      checkoutClearTimer = null;
    }
    activeCheckoutRef = null;
    activeCheckoutRefHash = null;
    activeCheckoutPayload = null;
    broadcastEvent('checkout', { active: false, phase: 'close' });
    return true;
  }

  function applyForceClearCheckout() {
    if (checkoutClearTimer) {
      clearTimeout(checkoutClearTimer);
      checkoutClearTimer = null;
    }
    if (activeCheckoutRef || activeCheckoutRefHash || activeCheckoutPayload) {
      activeCheckoutRef = null;
      activeCheckoutRefHash = null;
      activeCheckoutPayload = null;
      broadcastEvent('checkout', { active: false, phase: 'close' });
    }
  }

  function applyStaffMessage({ payload, ttlMs }) {
    if (messageClearTimer) {
      clearTimeout(messageClearTimer);
      messageClearTimer = null;
    }
    activeMessagePayload = payload;
    messageExpiresAtMs = Date.now() + Math.max(1000, Number(ttlMs) || 180000);
    broadcastEvent('message', payload);

    if (ttlMs && ttlMs > 0) {
      messageClearTimer = setTimeout(() => {
        messageClearTimer = null;
        activeMessagePayload = null;
        messageExpiresAtMs = 0;
        broadcastEvent('message', { active: false });
      }, ttlMs);
      if (messageClearTimer.unref) messageClearTimer.unref();
    }
  }

  function applyClearStaffMessage() {
    if (messageClearTimer) {
      clearTimeout(messageClearTimer);
      messageClearTimer = null;
    }
    activeMessagePayload = null;
    messageExpiresAtMs = 0;
    broadcastEvent('message', { active: false });
  }

  function handleNotification(notification) {
    if (!notification || notification.channel !== DISPLAY_BUS_CHANNEL || !notification.payload) return;
    let msg;
    try {
      msg = JSON.parse(notification.payload);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    if (msg.origin === instanceId) return; // Already applied locally on sender

    switch (msg.type) {
      case 'state_dirty':
        scheduleFloorChanged();
        break;
      case 'reload':
        applyReloadDevice(msg.deviceId);
        break;
      case 'logout':
        applyDeviceLoggedOut(msg.deviceId);
        break;
      case 'checkout_set':
        if (msg.payload) {
          applyCheckoutSet({
            booking_ref: null,
            refHash: msg.refHash || null,
            payload: sanitizeNotifyPayload(msg.payload),
            autoClearMs: msg.autoClearMs
          });
        }
        break;
      case 'checkout_clear':
        if (msg.refHash) {
          applyCheckoutClearByHash(msg.refHash);
        }
        break;
      case 'checkout_force_clear':
        applyForceClearCheckout();
        break;
      case 'message_set':
        if (msg.payload) {
          applyStaffMessage({ payload: msg.payload, ttlMs: msg.ttlMs });
        }
        break;
      case 'message_clear':
        applyClearStaffMessage();
        break;
      default:
        break;
    }
  }

  function publish(eventObj) {
    const serialized = serializeNotifyEvent({ ...eventObj, origin: instanceId });
    if (!serialized) return;

    if (listenReady && listenClient) {
      const client = listenClient;
      notifyChain = notifyChain
        .then(() => {
          if (!listenReady || listenClient !== client) return null;
          return client.query('SELECT pg_notify($1, $2)', [DISPLAY_BUS_CHANNEL, serialized]);
        })
        .catch((err) => {
          console.warn('[displayBus] pg_notify failed (listener client):', err?.message || err);
        });
      return;
    }

    // Fallback: publish through Prisma pool when listener isn't started yet (keeps default singleton tests clean)
    if (!options.connectionString && !stopped && db && typeof db.$executeRawUnsafe === 'function') {
      db.$executeRawUnsafe('SELECT pg_notify($1, $2)', DISPLAY_BUS_CHANNEL, serialized).catch(() => {
        // Local broadcast already ran; silently degrade when DB is unavailable
      });
    }
  }

  function scheduleReconnect() {
    if (stopped || reconnectTimer) return;
    const delay = RECONNECT_BACKOFF_MS[Math.min(reconnectAttempt, RECONNECT_BACKOFF_MS.length - 1)];
    reconnectAttempt += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (!stopped) {
        start().catch(() => {});
      }
    }, delay);
    if (reconnectTimer.unref) reconnectTimer.unref();
  }

  async function detachClient() {
    const client = listenClient;
    listenClient = null;
    listenReady = false;
    if (!client) return;
    client.removeAllListeners('notification');
    client.removeAllListeners('error');
    client.removeAllListeners('end');
    try {
      await client.end();
    } catch {
      // ignore close errors during teardown/reconnect
    }
  }

  async function start() {
    if (stopped || starting || listenReady) return;
    const connStr = getConnectionString();
    if (!connStr) {
      console.warn('[displayBus] No DATABASE_URL configured; running in local-only mode.');
      return;
    }

    starting = true;
    const client = new pg.Client({ connectionString: connStr });
    client.on('notification', handleNotification);
    client.on('error', (err) => {
      if (stopped) return;
      console.warn('[displayBus] PG LISTEN client error:', err?.message || err);
      listenReady = false;
      detachClient().finally(scheduleReconnect);
    });
    client.on('end', () => {
      if (stopped) return;
      listenReady = false;
      listenClient = null;
      scheduleReconnect();
    });

    try {
      await client.connect();
      if (stopped) {
        client.removeAllListeners();
        await client.end().catch(() => {});
        return;
      }
      await client.query(`LISTEN ${DISPLAY_BUS_CHANNEL}`);
      if (stopped) {
        client.removeAllListeners();
        await client.end().catch(() => {});
        return;
      }
      listenClient = client;
      listenReady = true;
      reconnectAttempt = 0;
    } catch (err) {
      client.removeAllListeners();
      await client.end().catch(() => {});
      console.warn('[displayBus] Failed to start PG LISTEN; falling back to local bus:', err?.message || err);
      scheduleReconnect();
    } finally {
      starting = false;
    }
  }

  async function stop() {
    stopped = true;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (checkoutClearTimer) {
      clearTimeout(checkoutClearTimer);
      checkoutClearTimer = null;
    }
    if (messageClearTimer) {
      clearTimeout(messageClearTimer);
      messageClearTimer = null;
    }
    await detachClient();
  }

  function resetForTests() {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (checkoutClearTimer) {
      clearTimeout(checkoutClearTimer);
      checkoutClearTimer = null;
    }
    if (messageClearTimer) {
      clearTimeout(messageClearTimer);
      messageClearTimer = null;
    }
    activeCheckoutRef = null;
    activeCheckoutRefHash = null;
    activeCheckoutPayload = null;
    activeMessagePayload = null;
    messageExpiresAtMs = 0;
    pendingReflush = false;
    for (const client of Array.from(subscribers)) {
      try {
        client.close();
      } catch {
        // ignore
      }
    }
    subscribers.clear();
  }

  return {
    instanceId,
    start,
    stop,
    isListening: () => listenReady,
    setDisplayStateProvider(fn) {
      stateProvider = fn;
    },
    subscribeDisplayClient(client) {
      subscribers.add(client);
      return () => {
        subscribers.delete(client);
      };
    },
    getDisplaySubscriberCount() {
      return subscribers.size;
    },
    floorChanged() {
      scheduleFloorChanged();
      publish({ type: 'state_dirty' });
    },
    settingsChanged() {
      scheduleFloorChanged();
      publish({ type: 'state_dirty' });
    },
    reloadDevice(deviceId) {
      applyReloadDevice(deviceId);
      publish({ type: 'reload', deviceId: Number(deviceId) });
    },
    deviceLoggedOut(deviceId) {
      applyDeviceLoggedOut(deviceId);
      publish({ type: 'logout', deviceId: Number(deviceId) });
    },
    setCheckoutSync({ booking_ref, payload, autoClearMs }) {
      const refHash = hashBookingRef(booking_ref);
      const safePayload = sanitizeNotifyPayload(payload);
      applyCheckoutSet({ booking_ref, refHash, payload, autoClearMs });
      publish({ type: 'checkout_set', refHash, payload: safePayload, autoClearMs });
    },
    clearCheckoutSync(booking_ref) {
      const refHash = hashBookingRef(booking_ref);
      const clearedLocally = applyCheckoutClearByHash(refHash);
      publish({ type: 'checkout_clear', refHash });
      return clearedLocally;
    },
    forceClearCheckoutSync() {
      applyForceClearCheckout();
      publish({ type: 'checkout_force_clear' });
    },
    getActiveCheckout() {
      return activeCheckoutPayload;
    },
    setStaffMessage({ payload, ttlMs }) {
      applyStaffMessage({ payload, ttlMs });
      publish({ type: 'message_set', payload, ttlMs });
    },
    clearStaffMessage() {
      applyClearStaffMessage();
      publish({ type: 'message_clear' });
    },
    getActiveMessage() {
      if (!activeMessagePayload) return null;
      if (messageExpiresAtMs > 0 && Date.now() >= messageExpiresAtMs) {
        activeMessagePayload = null;
        messageExpiresAtMs = 0;
        return null;
      }
      return activeMessagePayload;
    },
    resetDisplayBusForTests: resetForTests
  };
}

const defaultBus = createDisplayBus();

export const startDisplayBusListener = () => defaultBus.start();
export const stopDisplayBusListener = () => defaultBus.stop();
export const setDisplayStateProvider = (fn) => defaultBus.setDisplayStateProvider(fn);
export const subscribeDisplayClient = (client) => defaultBus.subscribeDisplayClient(client);
export const getDisplaySubscriberCount = () => defaultBus.getDisplaySubscriberCount();
export const floorChanged = () => defaultBus.floorChanged();
export const settingsChanged = () => defaultBus.settingsChanged();
export const reloadDevice = (deviceId) => defaultBus.reloadDevice(deviceId);
export const deviceLoggedOut = (deviceId) => defaultBus.deviceLoggedOut(deviceId);
export const setCheckoutSync = (arg) => defaultBus.setCheckoutSync(arg);
export const clearCheckoutSync = (booking_ref) => defaultBus.clearCheckoutSync(booking_ref);
export const forceClearCheckoutSync = () => defaultBus.forceClearCheckoutSync();
export const getActiveCheckout = () => defaultBus.getActiveCheckout();
export const setStaffMessage = (arg) => defaultBus.setStaffMessage(arg);
export const clearStaffMessage = () => defaultBus.clearStaffMessage();
export const getActiveMessage = () => defaultBus.getActiveMessage();
export const resetDisplayBusForTests = () => defaultBus.resetDisplayBusForTests();

export default defaultBus;
