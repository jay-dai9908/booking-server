// @ts-check
import prisma from '../../prismaClient.js';
import { computeDayInfo } from '../../../../shared/dayType.js';
import { dateOnly, toTaipeiDateString } from '../../../../shared/time.js';
import { prepayDeadline, ironText } from '../../../../shared/selfService.js';

export const VALID_IRON_MODES = new Set(['today', 'next', 'date']);
export const VALID_DAY_TYPE_INPUTS = new Set(['auto', 'weekday', 'holiday', 'self', 'closed']);

/**
 * @param {unknown} raw
 * @returns {{ provided: boolean; value: string | null; error?: string }}
 */
export function parseIronTime(raw) {
  if (raw === undefined) return { provided: false, value: null };
  if (raw === null) return { provided: true, value: null };
  if (typeof raw !== 'string') {
    return { provided: true, value: null, error: '預計熨燙時間格式必須為 HH:mm（例如 17:00）' };
  }
  const trimmed = raw.trim();
  if (!trimmed) return { provided: true, value: null };
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(trimmed)) {
    return { provided: true, value: null, error: '預計熨燙時間格式必須為 HH:mm（例如 17:00）' };
  }
  return { provided: true, value: trimmed };
}

/**
 * @param {{ is_self_service?: boolean; iron_mode?: string | null; iron_date?: Date | null; iron_time?: string | null; self_allow_hourly?: boolean; self_allow_equipment?: boolean } | null | undefined} setting
 * @param {{ prepay_deadline_hour?: number | null; early_minutes?: number | null } | null | undefined} kioskSetting
 * @param {string} dateStr
 * @param {number} [nowMs]
 * @returns {Record<string, unknown> | null}
 */
export function buildSelfServiceMeta(setting, kioskSetting, dateStr, nowMs = Date.now()) {
  if (!setting?.is_self_service) return null;
  const deadlineHour = kioskSetting?.prepay_deadline_hour ?? 12;
  const earlyMinutes = kioskSetting?.early_minutes ?? 30;
  const deadlineAt = prepayDeadline(dateStr, deadlineHour);
  return {
    early_minutes: earlyMinutes,
    prepay_deadline_hour: deadlineHour,
    prepay_deadline_at: deadlineAt.toISOString(),
    transfer_open: nowMs <= deadlineAt.getTime(),
    iron_mode: setting.iron_mode || 'today',
    iron_date: setting.iron_date ? toTaipeiDateString(setting.iron_date) : null,
    iron_time: setting.iron_time || null,
    iron_text: ironText({
      iron_mode: setting.iron_mode || 'today',
      iron_date: setting.iron_date,
      iron_time: setting.iron_time || null,
      date: dateStr,
      today: toTaipeiDateString(new Date(nowMs))
    }),
    allow_hourly: Boolean(setting.self_allow_hourly),
    allow_equipment: Boolean(setting.self_allow_equipment)
  };
}

/**
 * @param {{ id: number; name: string; start_date: Date; end_date: Date; day_scope: string; days_of_week?: number[]; hourly_price?: number | null; unlimited_price?: number | null; allow_unlimited?: boolean | null; priority?: number | null } | null | undefined} p
 * @returns {Record<string, unknown> | null}
 */
export function serializeActivePricePeriod(p) {
  if (!p) return null;
  return {
    id: p.id,
    name: p.name,
    start_date: toTaipeiDateString(p.start_date),
    end_date: toTaipeiDateString(p.end_date),
    day_scope: p.day_scope,
    days_of_week: Array.isArray(p.days_of_week) ? p.days_of_week : [],
    hourly_price: p.hourly_price ?? null,
    unlimited_price: p.unlimited_price ?? null,
    allow_unlimited: p.allow_unlimited ?? null,
    priority: p.priority ?? 0
  };
}

/**
 * @param {Date} targetDate
 * @returns {Promise<number>}
 */
export async function countConfirmedBookingsForDate(targetDate) {
  const rows = await prisma.reservation.findMany({
    where: {
      status: 'confirmed',
      session: { session_date: targetDate }
    },
    select: { booking_ref: true }
  });
  return new Set(rows.map((r) => r.booking_ref)).size;
}

/**
 * @param {{ day_type?: unknown; price_type?: unknown; closed_note?: unknown }} input
 * @returns {{ error?: { status: number; message: string }; cleanDayType?: string; dbDayType?: string | null; dbPriceType?: string | null; dbClosedNote?: string | null }}
 */
export function parseDayTypeInputs({ day_type, price_type, closed_note }) {
  const cleanDayType = String(day_type ?? '').trim();
  if (!VALID_DAY_TYPE_INPUTS.has(cleanDayType)) {
    return { error: { status: 422, message: '日期類型必須為 auto、weekday、holiday、self 或 closed' } };
  }
  const dbDayType = cleanDayType === 'auto' ? null : cleanDayType;

  let dbPriceType = null;
  if (cleanDayType === 'self' || cleanDayType === 'closed') {
    const rawPt = price_type === undefined || price_type === null ? '' : String(price_type).trim();
    if (rawPt && rawPt !== 'auto') {
      if (rawPt !== 'weekday' && rawPt !== 'holiday') {
        return { error: { status: 422, message: '價格比照必須為依星期、平日或假日' } };
      }
      dbPriceType = rawPt;
    }
  }

  let dbClosedNote = null;
  if (cleanDayType === 'closed' && closed_note !== undefined && closed_note !== null) {
    const trimmedNote = String(closed_note).trim();
    if (trimmedNote.length > 60) {
      return { error: { status: 422, message: '公休說明最多 60 個字' } };
    }
    dbClosedNote = trimmedNote || null;
  }

  return {
    cleanDayType,
    dbDayType,
    dbPriceType,
    dbClosedNote
  };
}

/**
 * @param {typeof prisma} client
 * @param {Date[]} dateObjs
 * @returns {Promise<Array<{ booking_ref: string; date: string; user_name: string; pax: number }>>}
 */
export async function findAffectedLegacyUnpaidBookingsForDates(client, dateObjs) {
  const rows = await client.reservation.findMany({
    where: {
      status: 'confirmed',
      is_paid: false,
      session: { session_date: { in: dateObjs } }
    },
    select: {
      booking_ref: true,
      pax: true,
      is_paid: true,
      is_self_service: true,
      billing_status: true,
      pricing_snapshot: true,
      user: { select: { name: true } },
      session: { select: { session_date: true } }
    }
  });

  const candidateRows = rows.filter((r) => {
    if (r.is_paid) return false;
    if (r.billing_status === 'paid' || r.billing_status === 'waived') return false;
    if (r.pricing_snapshot !== null && r.pricing_snapshot !== undefined) return false;
    return true;
  });

  if (candidateRows.length === 0) return [];

  const refs = Array.from(new Set(candidateRows.map((r) => r.booking_ref)));
  const prepays = await client.bookingPrepay.findMany({
    where: { booking_ref: { in: refs } },
    select: { booking_ref: true, pricing_snapshot: true }
  });
  const prepayWithSnap = new Set(
    prepays.filter((p) => p.pricing_snapshot !== null && p.pricing_snapshot !== undefined).map((p) => p.booking_ref)
  );

  /** @type {Map<string, { booking_ref: string; date: string; user_name: string; pax: number }>} */
  const byRef = new Map();
  for (const r of candidateRows) {
    if (prepayWithSnap.has(r.booking_ref)) continue;
    if (!byRef.has(r.booking_ref)) {
      byRef.set(r.booking_ref, {
        booking_ref: r.booking_ref,
        date: toTaipeiDateString(r.session.session_date),
        user_name: r.user?.name || '顧客',
        pax: r.pax
      });
    }
  }
  return Array.from(byRef.values());
}

/**
 * Re-export helper for date/day info computations inside calendar services.
 */
export { computeDayInfo, dateOnly, toTaipeiDateString };
