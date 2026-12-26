import prisma from '../prismaClient.js';
import { getClientIp } from '../utils/deviceParser.js';
import { unwrapPairKey, deriveKeys, openRequest, sealResponse } from '../services/kiosk/sgk1.js';

const AUTH_FAIL_WINDOW_MS = 10 * 60 * 1000;
const AUTH_FAIL_MAX = 10;
const DEVICE_RATE_WINDOW_MS = 60 * 1000;
const DEVICE_RATE_MAX = 60;
const REPLAY_TTL_MS = 10 * 60 * 1000;
const REPLAY_PRUNE_INTERVAL = 100;
const MAX_BODY_BYTES = 16 * 1024;

// 防重放 rid 已改存 PG UNLOGGED TABLE "kiosk_seen_rids"（跨重啟與多進程共享）。
// IP 失敗鎖定與單裝置頻率限流仍保留記憶體滑動視窗（對應 ecosystem.config.cjs 單行程 fork 模式）。
let ridInsertCounter = 0;
const authFailuresByIp = new Map();
const deviceRequestRates = new Map();

function isIpAuthLimited(ip, nowMs) {
  const entry = authFailuresByIp.get(ip);
  if (!entry) return false;
  if (nowMs > entry.resetAt) {
    authFailuresByIp.delete(ip);
    return false;
  }
  return entry.count >= AUTH_FAIL_MAX;
}

function recordAuthFailure(ip, nowMs) {
  const entry = authFailuresByIp.get(ip);
  if (!entry || nowMs > entry.resetAt) {
    authFailuresByIp.set(ip, { count: 1, resetAt: nowMs + AUTH_FAIL_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function isDeviceRateLimited(deviceId, nowMs) {
  const entry = deviceRequestRates.get(deviceId);
  if (!entry || nowMs > entry.resetAt) {
    deviceRequestRates.set(deviceId, { count: 1, resetAt: nowMs + DEVICE_RATE_WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > DEVICE_RATE_MAX;
}

/**
 * 清理已過期的報到機防重放 rid（使用 JS Date 參數避免 session 時區偏移）
 */
export async function purgeExpiredKioskSeenRids(nowDate = new Date(), db = prisma) {
  const cutoff = nowDate instanceof Date ? nowDate : new Date(nowDate);
  const deleted = await db.$executeRaw`
    DELETE FROM "kiosk_seen_rids"
    WHERE "expires_at" <= ${cutoff}
  `;
  return Number(deleted) || 0;
}

/** 僅供單元測試清除 DB 防重放紀錄 */
export async function clearKioskSeenRidsForTest(db = prisma, deviceId = null) {
  if (deviceId != null) {
    const prefix = `${deviceId}:%`;
    await db.$executeRaw`DELETE FROM "kiosk_seen_rids" WHERE "rid" LIKE ${prefix}`;
    return;
  }
  await db.$executeRaw`DELETE FROM "kiosk_seen_rids"`;
}

/** 僅供單元測試重置記憶體計數器使用 */
export function resetKioskEnvelopeStateForTest() {
  ridInsertCounter = 0;
  authFailuresByIp.clear();
  deviceRequestRates.clear();
}

/**
 * 報到機 SGK1 加密信封驗證中介層（依協定第 3 節檢查順序）
 * @param {'sync'|'access'} op
 * @param {object} [options]
 */
export function createKioskEnvelope(op, options = {}) {
  const getNow = options.getNow || (() => Date.now());
  const db = options.prisma || prisma;

  return async function kioskEnvelopeMiddleware(req, res, next) {
    const nowMs = getNow();
    const clientIp = getClientIp(req);

    if (isIpAuthLimited(clientIp, nowMs)) {
      return res.status(429).json({ error: 'TOO_MANY_REQUESTS' });
    }

    const body = req.body;
    if (!body || typeof body !== 'object') {
      recordAuthFailure(clientIp, nowMs);
      return res.status(401).json({ error: 'KIOSK_AUTH' });
    }

    if (Buffer.byteLength(JSON.stringify(body), 'utf8') > MAX_BODY_BYTES) {
      return res.status(413).json({ error: 'PAYLOAD_TOO_LARGE' });
    }

    const deviceId = Number(body.d);
    if (body.v !== 1 || !Number.isInteger(deviceId) || deviceId < 1 || typeof body.n !== 'string' || typeof body.c !== 'string') {
      recordAuthFailure(clientIp, nowMs);
      return res.status(401).json({ error: 'KIOSK_AUTH' });
    }

    let device;
    let keys;
    let plaintext;

    try {
      device = await db.kioskDevice.findUnique({ where: { id: deviceId } });
      if (!device || !device.is_active) {
        recordAuthFailure(clientIp, nowMs);
        return res.status(401).json({ error: 'KIOSK_AUTH' });
      }

      const pairKey = unwrapPairKey(device.key_wrapped, options.jwtSecret || process.env.JWT_SECRET);
      keys = deriveKeys(pairKey);
      plaintext = openRequest(keys, op, body);
    } catch {
      recordAuthFailure(clientIp, nowMs);
      return res.status(401).json({ error: 'KIOSK_AUTH' });
    }

    if (isDeviceRateLimited(device.id, nowMs)) {
      return res.status(429).json({ error: 'TOO_MANY_REQUESTS' });
    }

    const replyFn = ({ ok = true, code = 'OK', body: replyBody = {} } = {}) => {
      const serverTs = Math.floor(getNow() / 1000);
      const sealed = sealResponse(keys, device.id, op, plaintext.rid, { ok, code, body: replyBody }, { ts: serverTs });
      return res.status(200).json(sealed);
    };

    const serverNowSec = Math.floor(nowMs / 1000);
    if (Math.abs(plaintext.ts - serverNowSec) > 120) {
      return replyFn({ ok: false, code: 'CLOCK_SKEW', body: {} });
    }

    const nowDate = new Date(nowMs);
    const expiresAtDate = new Date(nowMs + REPLAY_TTL_MS);
    const replayKey = `${device.id}:${plaintext.rid}`;
    const insertedRows = await db.$queryRaw`
      INSERT INTO "kiosk_seen_rids" ("rid", "expires_at")
      VALUES (${replayKey}, ${expiresAtDate})
      ON CONFLICT ("rid") DO UPDATE
        SET "expires_at" = EXCLUDED."expires_at"
        WHERE "kiosk_seen_rids"."expires_at" <= ${nowDate}
      RETURNING "rid"
    `;
    if (!Array.isArray(insertedRows) || insertedRows.length === 0) {
      return replyFn({ ok: false, code: 'REPLAY', body: {} });
    }

    ridInsertCounter += 1;
    if (ridInsertCounter >= REPLAY_PRUNE_INTERVAL) {
      ridInsertCounter = 0;
      purgeExpiredKioskSeenRids(nowDate, db).catch((err) => {
        console.warn('[kioskEnvelope] background prune failed:', err?.message || err);
      });
    }

    req.kiosk = {
      device,
      keys,
      rid: plaintext.rid,
      ts: plaintext.ts,
      body: plaintext.body || {},
      clientIp
    };
    res.kioskReply = replyFn;

    next();
  };
}

export const kioskEnvelope = (op) => createKioskEnvelope(op);
