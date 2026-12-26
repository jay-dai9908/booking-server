// @ts-check
import prisma from '../../prismaClient.js';
import { normalizeMethodKey, methodLabel as resolveMethodDisplayLabel } from '../../../../shared/paymentMethods.js';
import { toTaipeiDateString } from '../../../../shared/time.js';
import { asJsonRecord, isTestEnv } from '../booking/bookingHelpers.js';

/**
 * @typedef {import('../booking/bookingHelpers.js').PrismaTx} PrismaTx
 * @typedef {import('../booking/bookingHelpers.js').ReqUser} ReqUser
 * @typedef {{ device_id?: string | null, device_label?: string | null }} DeviceInfo
 */

/**
 * Build initial v2 checkout_details draft structure for a reservation.
 * @param {{
 *   pax?: number | string,
 *   isUnlimited?: boolean,
 *   promoRule?: Record<string, unknown> | null,
 *   promoPersonNos?: number[] | null,
 *   updatedBy?: string,
 *   splitMode?: string
 * }} [opts]
 */
export function buildInitialDraft({
  pax = 1,
  isUnlimited = false,
  promoRule = null,
  promoPersonNos = null,
  updatedBy = '系統',
  splitMode = 'proportional'
} = {}) {
  const count = Math.max(1, parseInt(String(pax), 10) || 1);
  const personMode = isUnlimited ? 'unlimited' : 'hourly';
  const persons = Array.from({ length: count }, (_, i) => ({
    person_no: i + 1,
    mode: personMode
  }));

  const order_promos = promoRule
    ? [
        {
          ...promoRule,
          ...(Array.isArray(promoPersonNos) ? { person_nos: promoPersonNos } : {})
        }
      ]
    : [];

  return {
    version: 2,
    persons,
    order_addons: [],
    order_promos,
    manual_discount: null,
    total_override: null,
    pending_supplements: [],
    note: '',
    rev: 1,
    updated_at: new Date().toISOString(),
    updated_by: updatedBy,
    split_mode: splitMode
  };
}

/**
 * Assert that a requested POS payment method is enabled in GlobalSetting and return its canonical key & label.
 * @param {PrismaTx | null | undefined} txOrPrisma
 * @param {string | null | undefined} method
 * @returns {Promise<{ key: string, label: string, enabled: boolean }>}
 */
export async function assertEnabledPaymentMethod(txOrPrisma, method) {
  const client = txOrPrisma || prisma;
  const gs = await client.globalSetting.findUnique({ where: { id: 1 } });
  const configured = Array.isArray(gs?.payment_methods_json) && gs.payment_methods_json.length > 0
    ? /** @type {Array<{ key?: string, code?: string, label?: string, enabled?: boolean }>} */ (
        gs.payment_methods_json
      )
    : [
        { key: 'cash', label: '現金', enabled: true },
        { key: 'linepay', label: 'LINE Pay', enabled: true },
        { key: 'transfer', label: '銀行轉帳', enabled: true },
        { key: 'card', label: '信用卡', enabled: true }
      ];
  const rawMethods = configured.filter((m) => normalizeMethodKey(m.key || m.code || '') !== 'pass');

  const enabledMethods = rawMethods.filter((m) => {
    const k = normalizeMethodKey(m.key || m.code || '');
    return k === 'cash' ? true : Boolean(m.enabled);
  });

  const reqMethodNorm = normalizeMethodKey(method || 'cash');
  const matched = enabledMethods.find((m) => normalizeMethodKey(m.key || m.code || '') === reqMethodNorm);
  if (!matched) {
    throw { status: 422, message: `付款方式「${method}」未啟用或不支援` };
  }
  const canonicalKey = String(matched.key || matched.code || '').trim();
  return {
    key: canonicalKey,
    label: resolveMethodDisplayLabel(canonicalKey, rawMethods),
    enabled: true
  };
}

/**
 * Resolve the canonical payment method key configured in GlobalSetting.
 * @param {PrismaTx | null | undefined} txOrPrisma
 * @param {string | null | undefined} method
 * @returns {Promise<string>}
 */
export async function resolveConfiguredPaymentMethodKey(txOrPrisma, method) {
  const raw = String(method || '').trim();
  if (!raw) return 'cash';
  const norm = normalizeMethodKey(raw);
  if (norm === 'pass') return 'pass';

  const client = txOrPrisma || prisma;
  const gs = await client.globalSetting.findUnique({ where: { id: 1 } });
  const rawMethods = Array.isArray(gs?.payment_methods_json) ? gs.payment_methods_json : [];
  const matched = rawMethods.find((m) => {
    const rec = asJsonRecord(m);
    return normalizeMethodKey(String(rec.key || rec.code || '')) === norm;
  });
  if (matched) {
    const rec = asJsonRecord(matched);
    return String(rec.key || rec.code || '').trim();
  }
  return norm || raw;
}

/**
 * Atomically increment and return daily counter sequence for a key & date.
 * @param {PrismaTx | null | undefined} tx
 * @param {string} key
 * @param {Date | string} [date]
 * @returns {Promise<number>}
 */
export async function getNextDailySeq(tx, key, date = new Date()) {
  const client = tx || prisma;
  const dateStr = toTaipeiDateString(date);
  const rows = /** @type {Array<{ value?: number | bigint }>} */ (
    await client.$queryRaw`
      INSERT INTO "DailyCounter" ("date", "key", "value")
      VALUES (${dateStr}::date, ${key}, 1)
      ON CONFLICT ("date", "key")
      DO UPDATE SET "value" = "DailyCounter"."value" + 1
      RETURNING "value"
    `
  );
  return Number(rows?.[0]?.value || 1);
}

/**
 * Extract test-only payment date override from payload.
 * @param {Record<string, unknown> | null | undefined} payload
 * @returns {unknown}
 */
export function resolveBillingDate(payload) {
  if (isTestEnv()) {
    return payload?.now || payload?.payment_date || null;
  }
  return null;
}

/**
 * Generate unique serial number with Taipei date prefix:
 * - payment: R-YYMMDD-XXXX (e.g. R-261110-0001)
 * - job:     P-YYMMDD-XXXX (e.g. P-261110-0001)
 * Scoped by Taipei date aligning with getNextDailySeq.
 * @param {PrismaTx | null | undefined} tx
 * @param {string} [type]
 * @param {Date | string | number | null} [customDate]
 * @returns {Promise<string>}
 */
export async function nextSerialNo(tx, type = 'payment', customDate = null) {
  const rawDate = customDate ? (customDate instanceof Date ? customDate : new Date(customDate)) : new Date();
  const dateObj = isNaN(rawDate.getTime()) ? new Date() : rawDate;
  const dateStr = toTaipeiDateString(dateObj);
  const normalizedType = String(type || 'payment').toLowerCase();
  const seq = await getNextDailySeq(tx, normalizedType, dateObj);
  const [y, m, d] = dateStr.split('-');
  const yymmdd = `${y.slice(-2)}${m}${d}`;
  const prefix = normalizedType === 'job' || normalizedType === 'print' ? 'P' : 'R';
  return `${prefix}-${yymmdd}-${String(seq).padStart(4, '0')}`;
}

/**
 * Read current draft revision integer from checkout_details.
 * @param {unknown} checkout_details
 * @returns {number}
 */
export function currentRevOf(checkout_details) {
  if (!checkout_details || typeof checkout_details !== 'object' || Array.isArray(checkout_details)) return 0;
  const rec = /** @type {Record<string, unknown>} */ (checkout_details);
  if (rec.version !== 2) return 0;
  if (typeof rec.rev !== 'number') return 0;
  return rec.rev;
}
