import crypto from 'node:crypto';
import { toTaipeiDateString } from '../../../../shared/time.js';

const TOKEN_INFO = 'sg-self-work-token-v1';

function getWorkTokenKey() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET missing or too short for self-work token derivation');
  }
  const derived = crypto.hkdfSync(
    'sha256',
    Buffer.from(secret, 'utf8'),
    Buffer.alloc(0),
    Buffer.from(TOKEN_INFO, 'utf8'),
    32
  );
  return Buffer.from(derived);
}

/**
 * Compute expiry epoch seconds: next day 03:00:00+08:00 (Asia/Taipei) after sessionDate.
 */
export function computeWorkTokenExpiry(sessionDateInput) {
  const ymd = toTaipeiDateString(sessionDateInput || new Date());
  const [y, m, d] = ymd.split('-').map(Number);
  const nextDayUtc = new Date(Date.UTC(y, m - 1, d + 1));
  const nextYmd = nextDayUtc.toISOString().slice(0, 10);
  const expMs = new Date(`${nextYmd}T03:00:00.000+08:00`).getTime();
  return Math.floor(expMs / 1000);
}

/**
 * Sign a scoped self-work token bound to one booking_ref with next-day 03:00+08:00 expiry.
 * Format: <base64url(JSON { ref, exp })>.<base64url(HMAC-SHA256)>
 */
export function signSelfWorkToken(bookingRef, sessionDateOrExp) {
  const ref = String(bookingRef || '').trim();
  if (!ref) throw new Error('bookingRef is required to sign self-work token');
  const exp =
    typeof sessionDateOrExp === 'number' && Number.isFinite(sessionDateOrExp)
      ? Math.floor(sessionDateOrExp)
      : computeWorkTokenExpiry(sessionDateOrExp);

  const payloadB64 = Buffer.from(JSON.stringify({ ref, exp }), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', getWorkTokenKey())
    .update(payloadB64, 'utf8')
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

/**
 * Verify a scoped self-work token.
 * Returns { valid: true, ref, exp } or { valid: false, reason: 'missing'|'malformed'|'bad_signature'|'expired' }.
 */
export function verifySelfWorkToken(token, now = new Date()) {
  if (!token || typeof token !== 'string') {
    return { valid: false, reason: 'missing' };
  }
  const parts = token.trim().split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, reason: 'malformed' };
  }
  const [payloadB64, sigB64] = parts;
  let expectedB64 = '';
  try {
    expectedB64 = crypto
      .createHmac('sha256', getWorkTokenKey())
      .update(payloadB64, 'utf8')
      .digest('base64url');
  } catch {
    return { valid: false, reason: 'bad_signature' };
  }

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expBuf = Buffer.from(expectedB64, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, reason: 'bad_signature' };
  }

  let payload = null;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return { valid: false, reason: 'malformed' };
  }
  if (!payload?.ref || typeof payload.ref !== 'string' || !Number.isFinite(payload.exp)) {
    return { valid: false, reason: 'malformed' };
  }
  const nowSec = Math.floor(now.getTime() / 1000);
  if (nowSec > payload.exp) {
    return { valid: false, reason: 'expired' };
  }

  return { valid: true, ref: payload.ref, exp: payload.exp };
}

/**
 * Extract scoped self-work token from X-Self-Work-Token header or ?t= query parameter.
 */
export function extractSelfWorkTokenFromReq(req) {
  const fromHeader = req?.headers?.['x-self-work-token'];
  if (typeof fromHeader === 'string' && fromHeader.trim()) return fromHeader.trim();
  const fromQuery = req?.query?.t;
  if (typeof fromQuery === 'string' && fromQuery.trim()) return fromQuery.trim();
  return '';
}

/**
 * Mask Chinese/English customer name for unauthenticated external-browser hints.
 */
export function maskCustomerName(rawName) {
  const name = String(rawName || '').trim();
  if (!name) return '';
  if (name.length === 1) return name;
  if (name.length === 2) return `${name[0]}○`;
  return `${name[0]}${'○'.repeat(Math.min(2, name.length - 2))}${name[name.length - 1]}`;
}

/**
 * Mask Taiwan mobile phone (e.g. 0912-***-678) for unauthenticated external-browser hints.
 */
export function maskCustomerPhone(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.length >= 10) {
    return `${digits.slice(0, 4)}-***-${digits.slice(-3)}`;
  }
  if (digits.length >= 6) {
    return `${digits.slice(0, 2)}***${digits.slice(-2)}`;
  }
  return digits ? '***' : '';
}
