// @ts-check
/// <reference path="../../types/node.d.ts" />
import { Prisma } from '@prisma/client';

/**
 * @typedef {import('@prisma/client').Prisma.TransactionClient} PrismaTx
 * @typedef {import('@prisma/client').PrismaClient} PrismaDbClient
 * @typedef {Record<string, unknown>} JsonRecord
 * @typedef {{ id?: number, name?: string, role?: string, permissions?: string[] }} ReqUser
 * @typedef {{
 *   params: Record<string, string>,
 *   query: Record<string, string | undefined>,
 *   body: Record<string, unknown>,
 *   headers: Record<string, string | string[] | undefined>,
 *   user?: ReqUser,
 *   ip?: string,
 *   get?: (name: string) => string | undefined
 * }} ApiRequest
 * @typedef {{
 *   status: (code: number) => ApiResponse,
 *   json: (body: unknown) => ApiResponse,
 *   setHeader: (name: string, value: string) => void,
 *   end: () => void
 * }} ApiResponse
 * @typedef {{
 *   status?: number,
 *   statusCode?: number,
 *   code?: string,
 *   message?: string,
 *   isPrepayError?: boolean,
 *   isBusinessError?: boolean,
 *   quote?: unknown,
 *   limit?: number,
 *   split_kind?: string,
 *   pax?: number,
 *   is_self_service?: boolean,
 *   closed_note?: string,
 *   conflicts?: string[],
 *   conflict_seat?: string
 * }} ServiceError
 */

/**
 * Narrow an unknown/JsonValue into a plain key-value record when possible.
 * @param {unknown} val
 * @returns {JsonRecord}
 */
export function asJsonRecord(val) {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return /** @type {JsonRecord} */ (val);
  }
  return {};
}

/**
 * Adapt a Prisma TransactionClient to untyped legacy helpers whose default arg inferred PrismaClient.
 * @param {PrismaTx} tx
 * @returns {PrismaDbClient}
 */
export function txAsDb(tx) {
  return /** @type {PrismaDbClient} */ (/** @type {unknown} */ (tx));
}

/**
 * Check if running under NODE_ENV=test without hitting Prisma's narrowed `typeof env`.
 * @returns {boolean}
 */
export function isTestEnv() {
  const env = /** @type {Record<string, string | undefined>} */ (
    /** @type {unknown} */ (process.env)
  );
  return env.NODE_ENV === 'test';
}

/**
 * Extract an error object with typed optional fields for catch blocks.
 * @param {unknown} err
 * @returns {ServiceError}
 */
export function asServiceError(err) {
  if (err && typeof err === 'object') {
    return /** @type {ServiceError} */ (err);
  }
  return { message: String(err || '') };
}

/**
 * Create an Error with optional status/code metadata without `any`.
 * @param {string} message
 * @param {number} [status]
 * @param {string} [code]
 * @returns {Error & ServiceError}
 */
export function createServiceError(message, status, code) {
  /** @type {Error & ServiceError} */
  const err = new Error(message);
  if (status !== undefined) err.status = status;
  if (code !== undefined) err.code = code;
  return err;
}

/**
 * Merge customer equipment rows (preserving swapped segments, combining identical unswapped records).
 * @param {Array<Record<string, unknown>>} [rawList]
 * @returns {Array<Record<string, unknown>>}
 */
export function mergeCustomerEquipments(rawList = []) {
  if (!Array.isArray(rawList) || rawList.length === 0) return [];

  /** @type {Map<string, Array<Record<string, unknown>>>} */
  const byUnitGroup = new Map();
  /** @type {Array<Record<string, unknown>>} */
  const withoutUnitGroup = [];

  for (const eq of rawList) {
    if (eq.unit_group) {
      const ug = String(eq.unit_group);
      const list = byUnitGroup.get(ug);
      if (list) {
        list.push(eq);
      } else {
        byUnitGroup.set(ug, [eq]);
      }
    } else {
      withoutUnitGroup.push(eq);
    }
  }

  /** @type {Array<Record<string, unknown>>} */
  const result = [];

  for (const [, segs] of byUnitGroup.entries()) {
    if (segs.length > 1 || segs.some((s) => s.ended_reason === 'swapped')) {
      for (const s of segs) {
        let timeSuffix = '';
        if (s.start_at && s.end_at) {
          const from = new Date(String(s.start_at)).toLocaleTimeString('zh-TW', {
            hour12: false,
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Asia/Taipei'
          });
          const to = new Date(String(s.end_at)).toLocaleTimeString('zh-TW', {
            hour12: false,
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Asia/Taipei'
          });
          timeSuffix = ` (${from}-${to})`;
        }
        result.push({
          ...s,
          equipment_name_snapshot: `${String(s.equipment_name_snapshot || '')}${timeSuffix}`
        });
      }
    } else {
      withoutUnitGroup.push(segs[0]);
    }
  }

  /** @type {Map<string, Record<string, unknown>>} */
  const mergedMap = new Map();
  for (const eq of withoutUnitGroup) {
    const covered = Array.isArray(eq.covered_sessions) ? eq.covered_sessions.join(',') : '';
    const key = `${String(eq.equipment_id)}|${covered}|${String(eq.rental_hours)}`;
    if (!mergedMap.has(key)) {
      mergedMap.set(key, { ...eq });
    } else {
      const existing = /** @type {Record<string, unknown>} */ (mergedMap.get(key));
      existing.quantity = (Number(existing.quantity) || 1) + (Number(eq.quantity) || 1);
      existing.subtotal_price = (Number(existing.subtotal_price) || 0) + (Number(eq.subtotal_price) || 0);
    }
  }

  return [...result, ...Array.from(mergedMap.values())];
}

/**
 * Group reservation rows by booking_ref into booking summary DTOs.
 * @param {Array<Record<string, unknown>>} reservations
 * @param {Record<string, Array<Record<string, unknown>>>} [equipmentsMap]
 * @param {{ includeAdminNote?: boolean, mergeEquipments?: boolean }} [options]
 * @returns {Array<Record<string, unknown>>}
 */
export const groupReservations = (reservations, equipmentsMap = {}, options = {}) => {
  const includeAdminNote = options.includeAdminNote !== false;
  /** @type {Record<string, Record<string, unknown>>} */
  const groups = {};
  for (const r of reservations) {
    const ref = String(r.booking_ref);
    const session = /** @type {Record<string, unknown>} */ (r.session);
    if (!groups[ref]) {
      groups[ref] = {
        booking_ref: ref,
        user_id: r.user_id,
        user: r.user,
        pax: r.pax,
        status: r.status,
        attendance: r.attendance,
        checked_in_at: r.checked_in_at || null,
        checked_in_by: r.checked_in_by || null,
        seat_source: r.seat_source || 'auto',
        billing_status: r.billing_status || null,
        amount_due: r.amount_due ?? null,
        amount_received: r.amount_received ?? 0,
        paid_persons: r.paid_persons ?? 0,
        has_refund: r.has_refund || false,
        created_at: r.created_at,
        session_date: session.session_date,
        sessions: [],
        assigned_seats: r.assigned_seats || [],
        is_seat_locked: r.is_seat_locked || false,
        is_force_split: r.is_force_split || false,
        is_unlimited: r.is_unlimited || false,
        is_paid: r.is_paid || false,
        paid_at: r.paid_at || null,
        payment_method: r.payment_method || null,
        total_amount: r.total_amount ?? null,
        is_amount_manual: r.is_amount_manual || false,
        checkout_unlimited_pax: r.checkout_unlimited_pax ?? null,
        checkout_regular_hours: r.checkout_regular_hours ?? null,
        checkout_details: r.checkout_details || null,
        promo_code: r.promo_code || null,
        discount_amount: r.discount_amount || 0,
        addons_amount: r.addons_amount || 0,
        customer_note: r.customer_note || null,
        admin_note: includeAdminNote ? (r.admin_note || null) : undefined,
        is_self_service: Boolean(r.is_self_service),
        cancelled_at: r.cancelled_at || null,
        cancelled_by: r.cancelled_by || null,
        archived_at: r.archived_at || null,
        archived_by: r.archived_by || null
      };
    } else {
      const g = groups[ref];
      if (r.attendance === 'checked_in') {
        g.attendance = 'checked_in';
      } else if (!g.attendance && r.attendance) {
        g.attendance = r.attendance;
      }
      if (r.checked_in_by && !g.checked_in_by) {
        g.checked_in_by = r.checked_in_by;
      }
      if (r.seat_source && g.seat_source === 'auto') {
        g.seat_source = r.seat_source;
      }
      if (r.billing_status) g.billing_status = r.billing_status;
      if (r.amount_due != null) g.amount_due = r.amount_due;
      if (r.amount_received) g.amount_received = r.amount_received;
      if (r.paid_persons) g.paid_persons = r.paid_persons;
      if (r.has_refund) g.has_refund = true;

      if (r.checked_in_at) {
        if (!g.checked_in_at || new Date(String(r.checked_in_at)) < new Date(String(g.checked_in_at))) {
          g.checked_in_at = r.checked_in_at;
        }
      }

      if (r.created_at) {
        if (!g.created_at || new Date(String(r.created_at)) < new Date(String(g.created_at))) {
          g.created_at = r.created_at;
        }
      }

      if (r.is_paid) {
        g.is_paid = true;
      }
      if (r.paid_at && !g.paid_at) {
        g.paid_at = r.paid_at;
      }
      if (r.payment_method && !g.payment_method) {
        g.payment_method = r.payment_method;
      }
      if (r.total_amount != null && g.total_amount == null) {
        g.total_amount = r.total_amount;
      }
      if (r.checkout_details && !g.checkout_details) {
        g.checkout_details = r.checkout_details;
      }
      if (r.promo_code && !g.promo_code) {
        g.promo_code = r.promo_code;
      }
      if (r.discount_amount && !g.discount_amount) {
        g.discount_amount = r.discount_amount;
      }
      if (r.addons_amount && !g.addons_amount) {
        g.addons_amount = r.addons_amount;
      }
      if (r.customer_note && !g.customer_note) {
        g.customer_note = r.customer_note;
      }
      if (includeAdminNote && r.admin_note && !g.admin_note) {
        g.admin_note = r.admin_note;
      }
    }
    /** @type {Array<Record<string, unknown>>} */ (groups[ref].sessions).push(session);
  }

  return Object.values(groups).map((group) => {
    const sessions = /** @type {Array<{ start_time: string, end_time: string }>} */ (group.sessions);
    sessions.sort((a, b) => a.start_time.localeCompare(b.start_time));
    const start_time = sessions[0].start_time;
    const end_time = sessions[sessions.length - 1].end_time;

    /** @type {Array<{ start_time: string, end_time: string }>} */
    const time_blocks = [];
    /** @type {{ start_time: string, end_time: string } | null} */
    let current_block = null;

    for (const session of sessions) {
      if (!current_block) {
        current_block = { start_time: session.start_time, end_time: session.end_time };
      } else if (session.start_time === current_block.end_time) {
        current_block.end_time = session.end_time;
      } else {
        time_blocks.push(current_block);
        current_block = { start_time: session.start_time, end_time: session.end_time };
      }
    }
    if (current_block) time_blocks.push(current_block);

    const refStr = String(group.booking_ref);
    const cleanRef = refStr.replace(/^BK-/i, '');
    const ref_display = `BK-${cleanRef.slice(0, 4).toUpperCase()}-${cleanRef.slice(-4).toUpperCase()}`;

    const paxNum = Number(group.pax) || 0;
    const billing = {
      status: group.billing_status || (group.is_paid ? 'paid' : 'unpaid'),
      amount_due: group.amount_due ?? group.total_amount ?? 0,
      amount_received: group.amount_received ?? (group.is_paid ? (group.total_amount ?? 0) : 0),
      paid_persons: group.paid_persons ?? (group.is_paid ? paxNum : 0),
      persons_total: paxNum,
      has_refund: Boolean(group.has_refund)
    };

    const rawEquipments = equipmentsMap[refStr] || [];
    const finalEquipments = options.mergeEquipments ? mergeCustomerEquipments(rawEquipments) : rawEquipments;

    return {
      booking_ref: refStr,
      ref_display,
      user_id: group.user_id,
      user: group.user,
      pax: group.pax,
      status: group.status,
      attendance: group.attendance,
      checked_in_by: group.checked_in_by,
      seat_source: group.seat_source,
      billing,
      created_at: group.created_at,
      session_date: group.session_date,
      start_time,
      end_time,
      time_blocks,
      session_count: sessions.length,
      assigned_seats: group.assigned_seats,
      is_seat_locked: group.is_seat_locked,
      is_force_split: group.is_force_split,
      is_unlimited: group.is_unlimited,
      is_paid: group.is_paid,
      paid_at: group.paid_at,
      payment_method: group.payment_method,
      total_amount: group.total_amount,
      is_amount_manual: group.is_amount_manual,
      checkout_unlimited_pax: group.checkout_unlimited_pax,
      checkout_regular_hours: group.checkout_regular_hours,
      checkout_details: group.checkout_details,
      promo_code: group.promo_code,
      discount_amount: group.discount_amount,
      addons_amount: group.addons_amount,
      customer_note: group.customer_note || null,
      admin_note: group.admin_note || null,
      is_self_service: Boolean(group.is_self_service),
      cancelled_at: group.cancelled_at,
      cancelled_by: group.cancelled_by,
      archived_at: group.archived_at || null,
      archived_by: group.archived_by || null,
      checked_in_at: group.checked_in_at || null,
      equipments: finalEquipments
    };
  });
};

/**
 * Compute booked hours from sorted sessions.
 * @param {Array<{ start_time: string, end_time: string }>} [sortedSessions]
 * @param {number} [fallbackCount]
 * @returns {number}
 */
export function computeBookedHours(sortedSessions = [], fallbackCount = 1) {
  if (!Array.isArray(sortedSessions) || sortedSessions.length === 0) return fallbackCount;
  const first = sortedSessions[0];
  const last = sortedSessions[sortedSessions.length - 1];
  const startDt = new Date(`2000-01-01T${first.start_time}:00+08:00`);
  const endDt = new Date(`2000-01-01T${last.end_time}:00+08:00`);
  const mins = Math.max(0, Math.floor((endDt.getTime() - startDt.getTime()) / 60000));
  return mins > 0 ? mins / 60 : fallbackCount;
}

/**
 * Format prepay quote object for API response.
 * @param {Record<string, unknown>} quote
 * @param {Record<string, unknown>} [overrides]
 * @returns {Record<string, unknown>}
 */
export function buildPrepayQuoteResponse(quote, overrides = {}) {
  const promo = /** @type {{ code?: string, discount?: number, applies_to_persons?: unknown } | null} */ (quote.promo || null);
  return {
    total_amount: quote.total_amount,
    persons: quote.persons,
    pass_persons: quote.pass_persons,
    unpaid_entry_persons: quote.unpaid_entry_persons,
    entry_amount: quote.entry_amount,
    board_amount: quote.board_amount,
    promo: promo
      ? {
          code: promo.code,
          discount: promo.discount,
          applies_to_persons: promo.applies_to_persons
        }
      : null,
    pass_units: quote.pass_units,
    transfer_amount: quote.transfer_amount,
    transfer_open: quote.transfer_open,
    ...overrides
  };
}

/**
 * Resolve session end timestamp in milliseconds (Asia/Taipei).
 * @param {Date | string} sessionDate
 * @param {string} startTime
 * @param {string} endTime
 * @returns {number}
 */
export function resolveSessionEndMs(sessionDate, startTime, endTime) {
  const dStr = sessionDate instanceof Date
    ? sessionDate.toISOString().slice(0, 10)
    : String(sessionDate).slice(0, 10);
  if (endTime === '24:00') {
    return new Date(`${dStr}T00:00:00+08:00`).getTime() + 86400000;
  }
  const baseMs = new Date(`${dStr}T${endTime}:00+08:00`).getTime();
  if (startTime && endTime && endTime <= startTime) {
    return baseMs + 86400000;
  }
  return baseMs;
}

/**
 * Clone a Prisma Reservation row preserving all scalar fields except id/session_id/timestamps.
 * @param {Record<string, unknown>} base
 * @param {Record<string, unknown>} [overrides]
 * @returns {Record<string, unknown>}
 */
export function cloneReservationRow(base, overrides = {}) {
  const excluded = new Set(['id', 'session_id', 'created_at', 'updated_at']);
  /** @type {Record<string, unknown>} */
  const row = {};
  for (const field of Object.values(Prisma.ReservationScalarFieldEnum)) {
    if (excluded.has(field)) continue;
    if (base[field] !== undefined && base[field] !== null) {
      row[field] = base[field];
    }
  }
  return { ...row, ...overrides };
}

/**
 * Synchronize BookingPerson seat_code rows with updated reservation assigned_seats.
 * @param {PrismaTx} tx
 * @param {string} bookingRef
 * @param {string[]} [assignedSeats]
 * @returns {Promise<void>}
 */
export async function syncBookingPersonsSeatsTx(tx, bookingRef, assignedSeats = []) {
  const persons = await tx.bookingPerson.findMany({
    where: { booking_ref: bookingRef, status: { not: 'removed' } },
    orderBy: { person_no: 'asc' }
  });
  for (let i = 0; i < persons.length; i++) {
    const nextSeat = assignedSeats[i] ?? null;
    if (persons[i].seat_code !== nextSeat) {
      await tx.bookingPerson.update({
        where: { id: persons[i].id },
        data: { seat_code: nextSeat }
      });
    }
  }
}
