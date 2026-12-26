// @ts-check
import { allocateSeats } from '../../utils/SeatAllocator.js';
import {
  loadAllocatorContext,
  loadSeatedOccupants,
  loadActiveSeatHolds,
  seatHoldsToPinnedReservations
} from '../seating/layoutService.js';
import { isReservationPinned, reseatBookings } from '../seating/allocator.js';
import { applyMovableSeatUpdates } from './seatMutationService.js';
import { txAsDb } from './bookingHelpers.js';

/** @typedef {import('./bookingHelpers.js').PrismaTx} PrismaTx */

/**
 * Resolve seats for adminCreateReservation across forceWait, preselected seats, and system allocation branches.
 * @param {PrismaTx} tx
 * @param {{
 *   sessionDate: Date,
 *   dateStr: string,
 *   session_ids: number[],
 *   allSessionIdsOfDay: number[],
 *   parsedPax: number,
 *   cleanPreselectedSeats: string[],
 *   isForceWait: unknown,
 *   forceSplit: unknown,
 *   effectiveWalkIn: boolean
 * }} params
 * @returns {Promise<{ mySeats: string[], allocReason: string | null, usedPreselected: boolean }>}
 */
export async function resolveAdminCreateSeatsTx(tx, params) {
  const {
    sessionDate,
    dateStr,
    session_ids,
    allSessionIdsOfDay,
    parsedPax,
    cleanPreselectedSeats,
    isForceWait,
    forceSplit,
    effectiveWalkIn
  } = params;

  const db = txAsDb(tx);
  const currentReservations = await tx.reservation.findMany({
    where: { session_id: { in: allSessionIdsOfDay }, status: 'confirmed' }
  });

  const newReservationBlock = {
    booking_ref: 'NEW_RES',
    pax: parsedPax,
    session_ids
  };

  /** @type {string[]} */
  let mySeats = [];
  /** @type {string | null} */
  let allocReason = null;
  let usedPreselected = false;

  if (isForceWait === true || isForceWait === 'true') {
    let waitCounter = 1;
    const requestedSessionIdsSet = new Set(session_ids);
    for (const r of currentReservations) {
      if (requestedSessionIdsSet.has(r.session_id) && r.assigned_seats) {
        for (const s of r.assigned_seats) {
          if (s.startsWith('WAIT-')) {
            const num = parseInt(s.split('-')[1], 10);
            if (num >= waitCounter) waitCounter = num + 1;
          }
        }
      }
    }
    for (let i = 0; i < parsedPax; i++) {
      mySeats.push(`WAIT-${waitCounter++}`);
    }
  } else if (cleanPreselectedSeats.length > 0) {
    const [ctx, activeHolds, seatedOccupants] = await Promise.all([
      loadAllocatorContext(tx, sessionDate),
      loadActiveSeatHolds(db, allSessionIdsOfDay),
      loadSeatedOccupants(db, dateStr)
    ]);
    const layoutSeats = /** @type {Array<{ code: string, is_active: boolean }>} */ (ctx.layout?.seats || []);
    for (const sc of cleanPreselectedSeats) {
      const foundSeat = layoutSeats.find((s) => s.code === sc);
      if (!foundSeat || !foundSeat.is_active) {
        throw { status: 422, code: 'INVALID_SEAT', message: `座位 ${sc} 不存在或未啟用` };
      }
      if (seatedOccupants[sc]) {
        throw { status: 409, code: 'SEAT_CONFLICT', conflict_seat: sc, message: `${sc} 已有人，請選其他座位` };
      }
    }

    const requestedSessionSet = new Set(session_ids);
    for (const h of activeHolds) {
      if (!requestedSessionSet.has(h.session_id)) continue;
      const hit = cleanPreselectedSeats.find((sc) => (h.seat_codes || []).includes(sc));
      if (hit) {
        throw { status: 409, code: 'SEAT_CONFLICT', conflict_seat: hit, message: `${hit} 已有人，請選其他座位` };
      }
    }

    /** @type {string[]} */
    const displaceableRefs = [];
    for (const r of currentReservations) {
      if (!requestedSessionSet.has(r.session_id)) continue;
      if (r.attendance === 'completed' || r.attendance === 'no_show') continue;
      const hit = cleanPreselectedSeats.find((sc) => (r.assigned_seats || []).includes(sc));
      if (!hit) continue;
      if (isReservationPinned(r)) {
        throw { status: 409, code: 'SEAT_CONFLICT', conflict_seat: hit, message: `${hit} 已有人，請選其他座位` };
      }
      displaceableRefs.push(r.booking_ref);
    }

    if (displaceableRefs.length > 0) {
      await reseatBookings(tx, {
        bookingRefs: [...new Set(displaceableRefs)],
        reservedSeats: cleanPreselectedSeats,
        sessionIds: session_ids
      });
    }

    if (cleanPreselectedSeats.length < parsedPax) {
      const freshReservations = displaceableRefs.length > 0
        ? await tx.reservation.findMany({ where: { session_id: { in: allSessionIdsOfDay }, status: 'confirmed' } })
        : currentReservations;
      /** @type {Array<Record<string, unknown>>} */
      const allocInput = [
        ...freshReservations,
        ...seatHoldsToPinnedReservations(activeHolds)
      ];
      if (effectiveWalkIn) {
        for (const sCode of Object.keys(seatedOccupants)) {
          for (const sId of session_ids) {
            allocInput.push({
              booking_ref: `__SEATED_${seatedOccupants[sCode].booking_ref}_${sCode}__`,
              session_id: sId,
              assigned_seats: [sCode],
              pax: 1,
              status: 'confirmed',
              attendance: 'checked_in',
              is_seat_locked: true,
              seat_source: 'staff',
              is_pinned: true
            });
          }
        }
      }
      for (const sId of session_ids) {
        allocInput.push({
          booking_ref: `__PRESELECTED_${sId}__`,
          session_id: sId,
          assigned_seats: cleanPreselectedSeats,
          pax: cleanPreselectedSeats.length,
          status: 'confirmed',
          attendance: 'checked_in',
          is_seat_locked: true,
          seat_source: 'staff',
          is_pinned: true
        });
      }
      const remainingBlock = {
        booking_ref: 'NEW_RES',
        pax: parsedPax - cleanPreselectedSeats.length,
        session_ids
      };
      const allocResult = allocateSeats(allocInput, remainingBlock, forceSplit === true || forceSplit === 'true', ctx);
      if (!allocResult.success) {
        if (allocResult.error === 'INSUFFICIENT_SEATS') throw new Error('INSUFFICIENT_CAPACITY');
        if (allocResult.error === 'SPLIT_REQUIRED') throw new Error('SPLIT_REQUIRED');
        throw { status: 400, code: 'CREATE_FAILED', message: '建立現場預約失敗，請稍後再試' };
      }
      const allocUpdates = /** @type {Array<{ booking_ref?: string, assigned_seats?: string[] }>} */ (
        allocResult.updates || []
      );
      const remainingSeats = allocUpdates.find((u) => u.booking_ref === 'NEW_RES')?.assigned_seats || [];
      if (remainingSeats.some((s) => String(s).startsWith('WAIT-'))) {
        throw new Error('INSUFFICIENT_CAPACITY');
      }
      await applyMovableSeatUpdates(tx, allocUpdates);
      mySeats = [...cleanPreselectedSeats, ...remainingSeats];
    } else {
      mySeats = [...cleanPreselectedSeats];
    }
    allocReason = '店員指定座位';
    usedPreselected = true;
  } else {
    const [ctx, activeHolds] = await Promise.all([
      loadAllocatorContext(tx, sessionDate),
      loadActiveSeatHolds(db, allSessionIdsOfDay)
    ]);
    /** @type {Array<Record<string, unknown>>} */
    const allocCurrentReservations = [
      ...currentReservations,
      ...seatHoldsToPinnedReservations(activeHolds)
    ];
    if (effectiveWalkIn) {
      const seatedOccupants = await loadSeatedOccupants(db, dateStr);
      for (const sCode of Object.keys(seatedOccupants)) {
        for (const sId of session_ids) {
          allocCurrentReservations.push({
            booking_ref: `__SEATED_${seatedOccupants[sCode].booking_ref}_${sCode}__`,
            session_id: sId,
            assigned_seats: [sCode],
            pax: 1,
            status: 'confirmed',
            attendance: 'checked_in',
            is_seat_locked: true,
            seat_source: 'staff',
            is_pinned: true
          });
        }
      }
    }
    const allocResult = allocateSeats(allocCurrentReservations, newReservationBlock, forceSplit === true || forceSplit === 'true', ctx);

    if (!allocResult.success) {
      if (allocResult.error === 'INSUFFICIENT_SEATS') throw new Error('INSUFFICIENT_CAPACITY');
      if (allocResult.error === 'SPLIT_REQUIRED') throw new Error('SPLIT_REQUIRED');
      throw { status: 400, code: 'CREATE_FAILED', message: '建立現場預約失敗，請稍後再試' };
    }

    const allocUpdates = /** @type {Array<{ booking_ref?: string, assigned_seats?: string[] }>} */ (
      allocResult.updates || []
    );
    mySeats = allocUpdates.find((u) => u.booking_ref === 'NEW_RES')?.assigned_seats || [];
    if (mySeats.some((s) => String(s).startsWith('WAIT-'))) {
      throw new Error('INSUFFICIENT_CAPACITY');
    }
    allocReason = allocResult.reason || null;

    await applyMovableSeatUpdates(tx, allocUpdates);
  }

  return { mySeats, allocReason, usedPreselected };
}
