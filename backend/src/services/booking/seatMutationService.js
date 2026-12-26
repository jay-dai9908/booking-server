// @ts-check
import prisma from '../../prismaClient.js';
import { lockDaySessionsAndSeats, loadActiveSeatHolds } from '../seating/layoutService.js';
import { isReservationPinned, reseatBookings, MOVABLE_RESERVATION_FILTER } from '../seating/allocator.js';
import { toTaipeiDateString } from '../../../../shared/time.js';
import displayBus from '../display/displayBus.js';
import { asServiceError, createServiceError, syncBookingPersonsSeatsTx, txAsDb } from './bookingHelpers.js';

export { getSessionSeats } from './sessionSeatsQueryService.js';

/**
 * @typedef {import('./bookingHelpers.js').PrismaTx} PrismaTx
 * @typedef {import('./bookingHelpers.js').ApiRequest} ApiRequest
 * @typedef {import('./bookingHelpers.js').ApiResponse} ApiResponse
 */

/**
 * Apply allocator updates onto movable confirmed reservations.
 * @param {PrismaTx} tx
 * @param {Array<{ booking_ref?: string, assigned_seats?: string[] }>} [updates]
 * @returns {Promise<void>}
 */
export async function applyMovableSeatUpdates(tx, updates = []) {
  for (const update of updates) {
    if (!update?.booking_ref || update.booking_ref === 'NEW_RES') continue;
    const expectedCount = await tx.reservation.count({
      where: { booking_ref: update.booking_ref, status: 'confirmed' }
    });
    if (expectedCount === 0) continue;

    const updateRes = await tx.reservation.updateMany({
      where: {
        booking_ref: update.booking_ref,
        status: 'confirmed',
        ...MOVABLE_RESERVATION_FILTER
      },
      data: { assigned_seats: update.assigned_seats || [] }
    });

    if (updateRes.count !== expectedCount) {
      throw createServiceError('座位剛被其他店員調整，請重新整理後再試', 409, 'SEAT_RACE');
    }
  }
}

/**
 * Reshuffle movable bookings that collide with manually moved/swapped seats.
 * @param {PrismaTx} tx
 * @param {number[]} sessionIds
 * @param {string[]} updatedBookingRefs
 * @returns {Promise<number>}
 */
export async function reshuffleAfterSeatChange(tx, sessionIds, updatedBookingRefs) {
  const currentReservations = await tx.reservation.findMany({
    where: { session_id: { in: sessionIds }, status: 'confirmed' },
    include: {
      user: { select: { name: true } },
      session: { select: { session_date: true } }
    }
  });

  const nonUpdatedRefs = [...new Set(
    currentReservations
      .filter((r) => !updatedBookingRefs.includes(r.booking_ref))
      .map((r) => r.booking_ref)
  )];
  /** @type {Set<string>} */
  const seatedPersonRefs = new Set();
  if (nonUpdatedRefs.length > 0) {
    const bpRows = await tx.bookingPerson.findMany({
      where: { booking_ref: { in: nonUpdatedRefs }, seat_code: { not: null }, status: 'active' },
      select: { booking_ref: true }
    });
    for (const bp of bpRows) seatedPersonRefs.add(bp.booking_ref);
  }

  /** @type {Map<number, Set<string>>} */
  const updatedSeatsMap = new Map();
  for (const r of currentReservations) {
    if (updatedBookingRefs.includes(r.booking_ref)) {
      if (!updatedSeatsMap.has(r.session_id)) updatedSeatsMap.set(r.session_id, new Set());
      const seatSet = /** @type {Set<string>} */ (updatedSeatsMap.get(r.session_id));
      for (const s of r.assigned_seats || []) {
        if (s && !String(s).startsWith('WAIT-')) {
          seatSet.add(s);
        }
      }
    }
  }

  /** @type {Set<string>} */
  const collidingRefs = new Set();
  /** @type {Set<string>} */
  const hitSeatsSet = new Set();
  for (const r of currentReservations) {
    if (updatedBookingRefs.includes(r.booking_ref)) continue;
    const updatedSeatsForSession = updatedSeatsMap.get(r.session_id);
    if (!updatedSeatsForSession || !r.assigned_seats) continue;

    const hitSeats = r.assigned_seats.filter(
      (seat) => seat && !String(seat).startsWith('WAIT-') && updatedSeatsForSession.has(seat)
    );
    if (hitSeats.length > 0) {
      if (isReservationPinned(r) || seatedPersonRefs.has(r.booking_ref)) {
        throw createServiceError(
          `${hitSeats[0]} 已被 ${r.user?.name || '客人'} 固定（已報到或店員帶位），不能自動移開`,
          409,
          'SEAT_PINNED'
        );
      }
      collidingRefs.add(r.booking_ref);
      hitSeats.forEach((s) => hitSeatsSet.add(s));
    }
  }

  const activeHolds = await loadActiveSeatHolds(txAsDb(tx), sessionIds);
  for (const h of activeHolds) {
    if (updatedBookingRefs.includes(h.booking_ref)) continue;
    const updatedSeatsForSession = updatedSeatsMap.get(h.session_id);
    if (!updatedSeatsForSession) continue;
    const hitSeat = (h.seat_codes || []).find((s) => updatedSeatsForSession.has(s));
    if (hitSeat) {
      throw createServiceError(`${hitSeat} 已被臨時客延伸佔位固定，不能自動移開`, 409, 'SEAT_PINNED');
    }
  }

  const displacedCount = collidingRefs.size;
  if (displacedCount > 0) {
    try {
      await reseatBookings(tx, {
        bookingRefs: Array.from(collidingRefs),
        reservedSeats: Array.from(hitSeatsSet),
        sessionIds,
        primaryBookingRef: updatedBookingRefs[0] || null
      });
    } catch (err) {
      const sErr = asServiceError(err);
      if (sErr?.code !== 'CANNOT_DISPLACE') {
        throw err;
      }

      const sampleDate = currentReservations[0]?.session?.session_date;
      /** @type {Array<{ booking_ref: string, session_id: number, assigned_seats: string[], pax: number, is_seat_locked?: boolean, seat_source?: string, attendance?: string | null, user?: { name?: string | null } | null }>} */
      let allDayReservations = currentReservations;
      if (sampleDate) {
        const allSessionsOfDay = await tx.session.findMany({
          where: { session_date: sampleDate },
          select: { id: true }
        });
        allDayReservations = await tx.reservation.findMany({
          where: { session_id: { in: allSessionsOfDay.map((s) => s.id) }, status: 'confirmed' },
          include: {
            user: { select: { name: true } }
          }
        });
      }

      let maxWait = 0;
      for (const resRow of allDayReservations) {
        for (const seat of resRow.assigned_seats || []) {
          if (String(seat).startsWith('WAIT-')) {
            const num = parseInt(String(seat).replace('WAIT-', ''), 10);
            if (!Number.isNaN(num) && num > maxWait) maxWait = num;
          }
        }
      }

      let waitCounter = maxWait + 1;
      for (const ref of collidingRefs) {
        const refRows = allDayReservations.filter((resRow) => resRow.booking_ref === ref);
        if (!refRows.length) continue;

        const stillCollides = refRows.some((r) => {
          const updatedSet = updatedSeatsMap.get(r.session_id);
          return updatedSet && (r.assigned_seats || []).some((s) => updatedSet.has(s));
        });
        if (!stillCollides) continue;

        if (refRows.some((r) => isReservationPinned(r))) {
          throw createServiceError(
            `${Array.from(hitSeatsSet)[0] || '座位'} 已被 ${refRows[0]?.user?.name || '客人'} 固定（已報到或店員帶位），不能自動移開`,
            409,
            'SEAT_PINNED'
          );
        }

        const paxCount = refRows[0]?.pax || 1;
        /** @type {string[]} */
        const waitSeats = [];
        for (let i = 0; i < paxCount; i++) {
          waitSeats.push(`WAIT-${waitCounter++}`);
        }
        const expectedCount = await tx.reservation.count({
          where: { booking_ref: ref, status: 'confirmed' }
        });
        const updateRes = await tx.reservation.updateMany({
          where: {
            booking_ref: ref,
            status: 'confirmed',
            ...MOVABLE_RESERVATION_FILTER
          },
          data: { assigned_seats: waitSeats }
        });
        if (updateRes.count !== expectedCount) {
          throw createServiceError('座位剛被其他店員調整，請重新整理後再試', 409, 'SEAT_RACE');
        }
      }
    }
  }

  return displacedCount;
}

/**
 * Move a reservation's assigned seats and reshuffle displaced movable bookings.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export const moveSeat = async (req, res) => {
  const { id, assigned_seats } = req.body || {};

  if (!id || !assigned_seats || !Array.isArray(assigned_seats)) {
    return res.status(400).json({ error: 'Valid reservation id and assigned_seats array are required.' });
  }
  const cleanSeats = assigned_seats.map(String);

  try {
    const parsedId = parseInt(String(id), 10);
    const preTarget = await prisma.reservation.findUnique({
      where: { id: parsedId },
      include: { session: true }
    });
    if (!preTarget) {
      return res.status(404).json({ error: 'Reservation not found' });
    }
    const dateStr = toTaipeiDateString(preTarget.session.session_date);

    const { singleUpdated, displacedCount } = await prisma.$transaction(async (tx) => {
      await lockDaySessionsAndSeats(tx, dateStr);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${preTarget.booking_ref}))`;

      const group = await tx.reservation.findMany({
        where: { booking_ref: preTarget.booking_ref, status: 'confirmed' }
      });
      if (!group.length) {
        throw createServiceError('Reservation not found', 404);
      }
      const sessionIds = group.map((r) => r.session_id);

      await tx.reservation.updateMany({
        where: { booking_ref: preTarget.booking_ref, status: 'confirmed' },
        data: {
          assigned_seats: cleanSeats,
          is_seat_locked: true
        }
      });

      await syncBookingPersonsSeatsTx(tx, preTarget.booking_ref, cleanSeats);

      const dCount = await reshuffleAfterSeatChange(tx, sessionIds, [preTarget.booking_ref]);
      const updated = await tx.reservation.findUnique({ where: { id: parsedId } });
      return { singleUpdated: updated, displacedCount: dCount };
    });

    displayBus.floorChanged();

    return res.json({
      message: 'Seat moved successfully',
      reservation: singleUpdated,
      displacedCount
    });
  } catch (error) {
    console.error('Error moving seat:', error);
    const sErr = asServiceError(error);
    if (sErr.status) {
      return res.status(sErr.status).json({
        error: sErr.message,
        ...(sErr.code ? { code: sErr.code } : {}),
        ...(sErr.limit !== undefined ? { limit: sErr.limit } : {}),
        ...(sErr.closed_note !== undefined ? { closed_note: sErr.closed_note } : {})
      });
    }
    return res.status(500).json({ error: 'Failed to move seat' });
  }
};

/**
 * Swap seats between two confirmed reservations.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export const swapSeats = async (req, res) => {
  const { source_booking_ref, source_assigned_seats, target_booking_ref, target_assigned_seats } = req.body || {};

  if (
    !source_booking_ref ||
    !target_booking_ref ||
    !Array.isArray(source_assigned_seats) ||
    !Array.isArray(target_assigned_seats)
  ) {
    return res.status(400).json({ error: 'Invalid parameters for swapping seats' });
  }

  const srcRef = String(source_booking_ref);
  const tgtRef = String(target_booking_ref);
  const srcSeats = source_assigned_seats.map(String);
  const tgtSeats = target_assigned_seats.map(String);

  try {
    const preSource = await prisma.reservation.findMany({
      where: { booking_ref: srcRef, status: 'confirmed' },
      include: { session: true }
    });
    const preTarget = await prisma.reservation.findMany({
      where: { booking_ref: tgtRef, status: 'confirmed' },
      include: { session: true }
    });
    if (!preSource.length || !preTarget.length) {
      return res.status(404).json({ error: 'Reservation not found' });
    }
    const dateStr = toTaipeiDateString(preSource[0].session.session_date);

    const displacedCount = await prisma.$transaction(async (tx) => {
      await lockDaySessionsAndSeats(tx, dateStr);
      const refsSorted = [...new Set([srcRef, tgtRef])].sort();
      for (const ref of refsSorted) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${ref}))`;
      }

      const sourceGroup = await tx.reservation.findMany({
        where: { booking_ref: srcRef, status: 'confirmed' }
      });
      const targetGroup = await tx.reservation.findMany({
        where: { booking_ref: tgtRef, status: 'confirmed' }
      });
      const sessionIds = Array.from(
        new Set([...sourceGroup.map((r) => r.session_id), ...targetGroup.map((r) => r.session_id)])
      );

      await tx.reservation.updateMany({
        where: { booking_ref: srcRef, status: 'confirmed' },
        data: { assigned_seats: srcSeats, is_seat_locked: true }
      });
      await tx.reservation.updateMany({
        where: { booking_ref: tgtRef, status: 'confirmed' },
        data: { assigned_seats: tgtSeats, is_seat_locked: true }
      });

      await syncBookingPersonsSeatsTx(tx, srcRef, srcSeats);
      await syncBookingPersonsSeatsTx(tx, tgtRef, tgtSeats);

      return await reshuffleAfterSeatChange(tx, sessionIds, [srcRef, tgtRef]);
    });

    displayBus.floorChanged();

    return res.json({ message: 'Seats swapped successfully', displacedCount });
  } catch (error) {
    console.error('Error swapping seats:', error);
    const sErr = asServiceError(error);
    if (sErr.status) {
      return res.status(sErr.status).json({
        error: sErr.message,
        ...(sErr.code ? { code: sErr.code } : {}),
        ...(sErr.limit !== undefined ? { limit: sErr.limit } : {}),
        ...(sErr.closed_note !== undefined ? { closed_note: sErr.closed_note } : {})
      });
    }
    return res.status(500).json({ error: 'Failed to swap seats' });
  }
};
