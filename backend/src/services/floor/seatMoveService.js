// @ts-check
import prisma from '../../prismaClient.js';
import { applyCheckInRecords, resolveBillingStartAt, isPersonPaid } from './checkInService.js';
import { reseatBookings, assertNoSeatCollisions } from '../seating/allocator.js';
import {
  getActiveLayoutForDate,
  loadSeatedOccupants,
  assertNoSeatedCollisions,
  lockDaySessionsAndSeats,
  syncWalkInSeatHolds
} from '../seating/layoutService.js';
import { getAdminDeviceInfo } from '../../utils/deviceParser.js';
import { log as auditLog } from '../audit/auditService.js';
import { toTaipeiDateString } from '../../../../shared/time.js';
import displayBus from '../display/displayBus.js';
import { asServiceError, isTestEnv, txAsDb } from '../booking/bookingHelpers.js';

/**
 * @typedef {import('../booking/bookingHelpers.js').ApiRequest} ApiRequest
 * @typedef {import('../booking/bookingHelpers.js').ApiResponse} ApiResponse
 */

/**
 * Move or swap a single seat for a reservation group.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export async function moveSeat(req, res) {
  const { booking_ref } = req.params;
  const body = req.body || {};
  const from_seat = body.from_seat;
  const to_seat = String(body.to_seat || '');
  const mode = body.mode ? String(body.mode) : 'move';

  if (!from_seat || typeof from_seat !== 'string' || !from_seat.trim()) {
    return res.status(400).json({ code: 'FROM_SEAT_REQUIRED', error: '這位還沒有座位，請用「帶位」' });
  }

  try {
    const preRes = await prisma.reservation.findFirst({
      where: { booking_ref, status: { not: 'cancelled' } },
      include: { session: true },
      orderBy: { session: { start_time: 'asc' } }
    });
    if (!preRes) {
      return res.status(404).json({ error: '找不到此筆預約' });
    }
    const preDateStr = toTaipeiDateString(preRes.session.session_date);

    const moveResult = await prisma.$transaction(async (tx) => {
      const db = txAsDb(tx);
      await lockDaySessionsAndSeats(db, preDateStr);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${booking_ref}))`;

      const reservations = await tx.reservation.findMany({
        where: { booking_ref, status: { not: 'cancelled' } },
        include: { session: true }
      });
      if (!reservations.length) throw { status: 404, message: '找不到此筆預約' };

      if (!(reservations[0].assigned_seats || []).includes(from_seat)) {
        throw { status: 400, code: 'FROM_SEAT_REQUIRED', message: '這位還沒有座位，請用「帶位」' };
      }

      const sessionIds = reservations.map((r) => r.session_id);
      const dateStr = toTaipeiDateString(reservations[0].session.session_date);

      const isWaitSeat = to_seat.startsWith('WAIT-');
      if (!isWaitSeat) {
        const sessionDate = reservations[0].session.session_date;
        const activeLayout = await getActiveLayoutForDate(tx, sessionDate);
        const layoutSeats = /** @type {Array<{ code: string, is_active?: boolean }>} */ (activeLayout?.seats || []);
        const targetSeatObj = layoutSeats.find((ls) => ls.code === to_seat);
        if (!targetSeatObj || !targetSeatObj.is_active) {
          throw { status: 400, message: `目標座位 ${to_seat} 不存在或未啟用` };
        }
      }

      const currentRes = reservations[0];
      const isInternalSeat = (currentRes.assigned_seats || []).includes(to_seat);

      if (isInternalSeat) {
        if (mode === 'swap') {
          const newSeats = currentRes.assigned_seats.map((s) =>
            s === from_seat ? to_seat : (s === to_seat ? from_seat : s)
          );
          await tx.reservation.updateMany({
            where: { booking_ref },
            data: { assigned_seats: newSeats, seat_source: 'staff', is_seat_locked: true }
          });
          const pFrom = await tx.bookingPerson.findFirst({ where: { booking_ref, seat_code: from_seat } });
          const pTo = await tx.bookingPerson.findFirst({ where: { booking_ref, seat_code: to_seat } });
          if (pFrom) {
            await tx.bookingPerson.update({ where: { id: pFrom.id }, data: { seat_code: '__TEMP_SWAP__' } });
          }
          if (pTo) {
            await tx.bookingPerson.update({ where: { id: pTo.id }, data: { seat_code: from_seat } });
          }
          if (pFrom) {
            await tx.bookingPerson.update({ where: { id: pFrom.id }, data: { seat_code: to_seat } });
          }
          return null;
        }
        throw { status: 400, message: `座位 ${to_seat} 已被本筆預約的其他人員佔用` };
      }

      if (!isWaitSeat && mode !== 'swap') {
        const seatedOccupants = await loadSeatedOccupants(db, dateStr, { excludeBookingRef: booking_ref });
        if (seatedOccupants[to_seat]) {
          const occ = seatedOccupants[to_seat];
          throw {
            status: 409,
            code: 'SEAT_OCCUPIED',
            conflict_seat: to_seat,
            message: `${to_seat} 還有客人（${occ.name}，預約到 ${occ.end_time}），請選其他座位或先讓上一組離場`
          };
        }
      }

      let displaced = null;
      const conflictReservations = isWaitSeat
        ? []
        : await tx.reservation.findMany({
            where: {
              session_id: { in: sessionIds },
              booking_ref: { not: booking_ref },
              status: { not: 'cancelled' },
              assigned_seats: { has: to_seat }
            },
            include: { user: true }
          });

      if (conflictReservations.length > 0) {
        if (mode === 'swap') {
          const targetConflict = conflictReservations[0];
          const targetAllResvs = await tx.reservation.findMany({
            where: { booking_ref: targetConflict.booking_ref, status: { not: 'cancelled' } }
          });
          const allSitToSeat = targetAllResvs.every((r) => r.assigned_seats?.includes(to_seat));
          if (!allSitToSeat) {
            throw { status: 409, message: '目標座位佔用者在不同時段座位不一致，無法對調' };
          }

          const targetSessionIds = targetAllResvs.map((r) => r.session_id);
          const fromSeatConflicts = await tx.reservation.findMany({
            where: {
              session_id: { in: targetSessionIds },
              booking_ref: { notIn: [booking_ref, targetConflict.booking_ref] },
              status: { not: 'cancelled' },
              assigned_seats: { has: from_seat }
            }
          });
          if (fromSeatConflicts.length > 0) {
            throw { status: 409, message: `對調座位的原座位 ${from_seat} 在其他時段已被佔用，無法對調` };
          }

          const newTargetSeats = targetConflict.assigned_seats.map((s) => (s === to_seat ? from_seat : s));
          await tx.reservation.updateMany({
            where: { booking_ref: targetConflict.booking_ref },
            data: { assigned_seats: newTargetSeats }
          });
          await tx.bookingPerson.updateMany({
            where: { booking_ref: targetConflict.booking_ref, seat_code: to_seat },
            data: { seat_code: from_seat }
          });
        } else {
          for (const targetConflict of conflictReservations) {
            if (targetConflict.is_seat_locked || targetConflict.attendance === 'checked_in' || targetConflict.seat_source === 'staff') {
              throw { status: 409, message: `目標座位已被固定的預約（${targetConflict.user?.name || '客人'}）佔用` };
            }
          }

          const conflictRefs = [...new Set(conflictReservations.map((cr) => cr.booking_ref))];
          displaced = await reseatBookings(tx, {
            bookingRefs: conflictRefs,
            reservedSeats: [to_seat],
            sessionIds,
            primaryBookingRef: booking_ref
          });
        }
      }

      const newSeats = currentRes.assigned_seats.map((s) => (s === from_seat ? to_seat : s));
      await tx.reservation.updateMany({
        where: { booking_ref },
        data: { assigned_seats: newSeats, seat_source: 'staff', is_seat_locked: true }
      });

      await tx.bookingPerson.updateMany({
        where: { booking_ref, seat_code: from_seat },
        data: { seat_code: to_seat }
      });

      const touchedSessionIds = /** @type {{ touchedSessionIds?: number[] } | null} */ (displaced)?.touchedSessionIds || [];
      const allSessionsToCheck = [...new Set([...sessionIds, ...touchedSessionIds])];
      await assertNoSeatCollisions(tx, allSessionsToCheck);
      await assertNoSeatedCollisions(db, dateStr);
      const rawAt = body.now || body.at;
      const actionNow = isTestEnv() && rawAt ? new Date(String(rawAt)) : new Date();
      const holdRes = await syncWalkInSeatHolds(db, booking_ref, actionNow);
      return {
        warnings: holdRes.warnings || [],
        seat_hold_until: holdRes.seat_hold_until,
        billing_end_at: holdRes.billing_end_at
      };
    });

    displayBus.floorChanged();
    return res.json({
      success: true,
      server_now: new Date().toISOString(),
      warnings: moveResult?.warnings || [],
      seat_hold_until: moveResult?.seat_hold_until || null,
      billing_end_at: moveResult?.billing_end_at || null
    });
  } catch (error) {
    console.error('[moveSeat] Error:', error);
    const sErr = asServiceError(error);
    if (sErr.status) {
      return res.status(sErr.status).json({
        error: sErr.message,
        ...(sErr.code ? { code: sErr.code } : {}),
        ...(sErr.conflict_seat ? { conflict_seat: sErr.conflict_seat } : {})
      });
    }
    return res.status(500).json({ error: '換位失敗' });
  }
}

/**
 * Seat a single deferred-seating person into a target seat and optionally start timer.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export async function seatPerson(req, res) {
  const { booking_ref, person_no } = req.params;
  const pNo = parseInt(person_no, 10);
  const body = req.body || {};
  const { seat_code, start_timer = true } = body;
  const staffName = req.user?.name || '門市人員';
  const staffId = req.user?.id || null;
  const deviceInfo = getAdminDeviceInfo(req);

  if (!Number.isInteger(pNo) || pNo <= 0 || !seat_code || typeof seat_code !== 'string' || !seat_code.trim()) {
    return res.status(400).json({ error: '請指定客人編號與目標座位' });
  }
  const cleanSeatCode = seat_code.trim();
  const isWaitSeat = cleanSeatCode.startsWith('WAIT-');

  try {
    const preRes = await prisma.reservation.findFirst({
      where: { booking_ref, status: { not: 'cancelled' } },
      include: { session: true },
      orderBy: { session: { start_time: 'asc' } }
    });
    if (!preRes) {
      return res.status(404).json({ error: '找不到此筆預約' });
    }
    const dateStr = toTaipeiDateString(preRes.session.session_date);

    const result = await prisma.$transaction(async (tx) => {
      const db = txAsDb(tx);
      await lockDaySessionsAndSeats(db, dateStr);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${booking_ref}))`;

      const reservations = await tx.reservation.findMany({
        where: { booking_ref, status: { not: 'cancelled' } },
        include: { session: true },
        orderBy: { session: { start_time: 'asc' } }
      });
      if (!reservations.length) throw { status: 404, message: '找不到此筆預約' };

      const firstRes = reservations[0];
      if (firstRes.attendance !== 'checked_in') {
        throw { status: 409, message: '請先報到' };
      }

      const person = await tx.bookingPerson.findFirst({
        where: { booking_ref, person_no: pNo }
      });
      if (!person || person.status !== 'active') {
        throw { status: 409, code: 'PERSON_REMOVED', message: `第 ${pNo} 位不存在或已移除` };
      }
      if (person.seat_code && !String(person.seat_code).startsWith('WAIT-')) {
        throw { status: 409, code: 'ALREADY_SEATED', message: `第 ${pNo} 位已經有座位 ${person.seat_code}` };
      }

      const sessionIds = reservations.map((r) => r.session_id);
      let displaced = null;

      if (!isWaitSeat) {
        const activeLayout = await getActiveLayoutForDate(tx, firstRes.session.session_date);
        const layoutSeats = /** @type {Array<{ code: string, is_active?: boolean }>} */ (activeLayout?.seats || []);
        const targetSeatObj = layoutSeats.find((ls) => ls.code === cleanSeatCode);
        if (!targetSeatObj || !targetSeatObj.is_active) {
          throw { status: 400, message: `座位 ${cleanSeatCode} 不存在或未啟用` };
        }

        const otherSeated = await tx.bookingPerson.findFirst({
          where: {
            booking_ref,
            status: 'active',
            person_no: { not: pNo },
            seat_code: cleanSeatCode
          }
        });
        if (otherSeated || (firstRes.assigned_seats || []).includes(cleanSeatCode)) {
          throw { status: 400, message: `座位 ${cleanSeatCode} 已被本筆預約的其他人員佔用` };
        }

        const seatedOccupants = await loadSeatedOccupants(db, dateStr, { excludeBookingRef: booking_ref });
        if (seatedOccupants[cleanSeatCode]) {
          const occ = seatedOccupants[cleanSeatCode];
          throw {
            status: 409,
            code: 'SEAT_OCCUPIED',
            conflict_seat: cleanSeatCode,
            message: `${cleanSeatCode} 還有客人（${occ.name}，預約到 ${occ.end_time}），請選其他座位或先讓上一組離場`
          };
        }

        const conflictReservations = await tx.reservation.findMany({
          where: {
            session_id: { in: sessionIds },
            booking_ref: { not: booking_ref },
            status: { not: 'cancelled' },
            OR: [{ attendance: null }, { attendance: { notIn: ['completed', 'no_show'] } }],
            assigned_seats: { has: cleanSeatCode }
          },
          include: { user: true, session: true }
        });

        for (const cr of conflictReservations) {
          if (cr.is_seat_locked || cr.attendance === 'checked_in' || cr.seat_source === 'staff') {
            const crTime = cr.session?.start_time || '';
            throw {
              status: 409,
              code: 'SEAT_CONFLICT',
              conflict_seat: cleanSeatCode,
              conflict_time: crTime,
              message: `${cleanSeatCode} 在 ${crTime} 有已鎖定的預約，請選其他座位`
            };
          }
        }

        const conflictRefs = [...new Set(conflictReservations.map((cr) => cr.booking_ref))];
        displaced = await reseatBookings(tx, {
          bookingRefs: conflictRefs,
          reservedSeats: [cleanSeatCode],
          sessionIds,
          primaryBookingRef: booking_ref
        });
      }

      const rawAt = body.now || body.at;
      const now = isTestEnv() && rawAt ? new Date(String(rawAt)) : new Date();

      const personPaid = await isPersonPaid(tx, booking_ref, pNo, firstRes);

      /** @type {{ seat_code: string, timer_started_at?: Date, billing_start_at?: Date }} */
      const personUpdate = { seat_code: cleanSeatCode };
      if (start_timer && !personPaid) {
        if (!person.timer_started_at) {
          personUpdate.timer_started_at = now;
        }
        if (!person.billing_start_at) {
          personUpdate.billing_start_at = resolveBillingStartAt(firstRes, now);
        }
      }

      const updatedPerson = await tx.bookingPerson.update({
        where: { id: person.id },
        data: personUpdate
      });

      const currentSeats = Array.isArray(firstRes.assigned_seats) ? [...firstRes.assigned_seats] : [];
      if (person.seat_code && String(person.seat_code).startsWith('WAIT-')) {
        const wIdx = currentSeats.indexOf(person.seat_code);
        if (wIdx >= 0) currentSeats[wIdx] = cleanSeatCode;
        else currentSeats.push(cleanSeatCode);
      } else if (!currentSeats.includes(cleanSeatCode)) {
        currentSeats.push(cleanSeatCode);
      }

      await tx.reservation.updateMany({
        where: { booking_ref },
        data: {
          assigned_seats: currentSeats,
          seat_source: 'staff',
          is_seat_locked: true
        }
      });

      await auditLog(tx, {
        booking_ref,
        event_type: 'seats_changed',
        category: 'seating',
        summary: `第 ${pNo} 位帶位至 ${cleanSeatCode}`,
        reason: '分批帶位',
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo?.device_id || null,
        device_label: deviceInfo?.device_label || null
      });

      const touchedSessionIds = /** @type {{ touchedSessionIds?: number[] } | null} */ (displaced)?.touchedSessionIds || [];
      const allSessionsToCheck = [...new Set([...sessionIds, ...touchedSessionIds])];
      await assertNoSeatCollisions(tx, allSessionsToCheck);
      await assertNoSeatedCollisions(db, dateStr);
      const holdRes = await syncWalkInSeatHolds(db, booking_ref, now);

      return { updatedPerson, holdRes };
    });

    displayBus.floorChanged();
    return res.json({
      success: true,
      person: result.updatedPerson,
      warnings: result.holdRes?.warnings || [],
      seat_hold_until: result.holdRes?.seat_hold_until || null,
      billing_end_at: result.holdRes?.billing_end_at || null,
      server_now: new Date().toISOString()
    });
  } catch (error) {
    console.error('[seatPerson] Error:', error);
    const sErr = asServiceError(error);
    if (sErr.status) {
      return res.status(sErr.status).json({
        error: sErr.message,
        ...(sErr.code ? { code: sErr.code } : {}),
        ...(sErr.conflict_seat ? { conflict_seat: sErr.conflict_seat } : {})
      });
    }
    return res.status(500).json({ error: '帶位失敗' });
  }
}
