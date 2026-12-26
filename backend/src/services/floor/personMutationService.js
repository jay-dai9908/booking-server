// @ts-check
import prisma from '../../prismaClient.js';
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
import { refreshBillingCache } from '../billing/billService.js';
import { toTaipeiDateString } from '../../../../shared/time.js';
import displayBus from '../display/displayBus.js';
import { asServiceError, isTestEnv, txAsDb } from '../booking/bookingHelpers.js';

/**
 * @typedef {import('../booking/bookingHelpers.js').ApiRequest} ApiRequest
 * @typedef {import('../booking/bookingHelpers.js').ApiResponse} ApiResponse
 */

/**
 * Add an onsite person to a confirmed booking.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export async function addPerson(req, res) {
  const { booking_ref } = req.params;
  const body = req.body || {};
  const seat_code = body.seat_code ? String(body.seat_code) : null;
  const force = Boolean(body.force);
  const staffName = req.user?.name || '門市人員';
  const staffId = req.user?.id || null;
  const deviceInfo = getAdminDeviceInfo(req);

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

    const result = await prisma.$transaction(async (tx) => {
      const db = txAsDb(tx);
      await lockDaySessionsAndSeats(db, preDateStr);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${booking_ref}))`;

      const reservations = await tx.reservation.findMany({
        where: { booking_ref, status: { not: 'cancelled' } },
        include: { session: true }
      });
      if (!reservations.length) throw { status: 404, message: '找不到此筆預約' };

      const firstRes = reservations[0];
      const sessionIds = reservations.map((r) => r.session_id);
      const dateStr = toTaipeiDateString(firstRes.session.session_date);
      let displaced = null;

      if (seat_code) {
        if ((firstRes.assigned_seats || []).includes(seat_code)) {
          throw { status: 400, message: `座位 ${seat_code} 已被本筆預約的其他人員佔用` };
        }

        const sessionDate = firstRes.session.session_date;
        const activeLayout = await getActiveLayoutForDate(tx, sessionDate);
        const layoutSeats = /** @type {Array<{ code: string, is_active?: boolean }>} */ (activeLayout?.seats || []);
        const targetSeatObj = layoutSeats.find((ls) => ls.code === seat_code);
        if (!targetSeatObj || !targetSeatObj.is_active) {
          throw { status: 400, message: `座位 ${seat_code} 不存在或未啟用` };
        }

        const seatedOccupants = await loadSeatedOccupants(db, dateStr, { excludeBookingRef: booking_ref });
        if (seatedOccupants[seat_code]) {
          const occ = seatedOccupants[seat_code];
          throw {
            status: 409,
            code: 'SEAT_OCCUPIED',
            conflict_seat: seat_code,
            message: `${seat_code} 還有客人（${occ.name}，預約到 ${occ.end_time}），請選其他座位或先讓上一組離場`
          };
        }

        const conflictReservations = await tx.reservation.findMany({
          where: {
            session_id: { in: sessionIds },
            booking_ref: { not: booking_ref },
            status: { not: 'cancelled' },
            OR: [{ attendance: null }, { attendance: { notIn: ['completed', 'no_show'] } }],
            assigned_seats: { has: seat_code }
          },
          include: { user: true }
        });

        for (const cr of conflictReservations) {
          if (cr.is_seat_locked || cr.attendance === 'checked_in' || cr.seat_source === 'staff') {
            throw {
              status: 409,
              code: 'SEAT_CONFLICT',
              message: `座位已被固定的預約（${cr.user?.name || '客人'} · ${cr.booking_ref}）佔用，無法排入`
            };
          }
        }

        const conflictRefs = [...new Set(conflictReservations.map((cr) => cr.booking_ref))];
        displaced = await reseatBookings(tx, {
          bookingRefs: conflictRefs,
          reservedSeats: [seat_code],
          sessionIds,
          primaryBookingRef: booking_ref
        });
      }

      if (!force) {
        for (const r of reservations) {
          const bookedPax = await tx.reservation.aggregate({
            where: { session_id: r.session_id, status: { not: 'cancelled' } },
            _sum: { pax: true }
          });
          const totalBooked = (bookedPax._sum.pax || 0) + 1;
          const activeLayout = await getActiveLayoutForDate(tx, r.session.session_date);
          const layoutSeats = /** @type {Array<{ is_active?: boolean }>} */ (activeLayout?.seats || []);
          const layoutCapacity = (activeLayout?.capacity && activeLayout.capacity > 0)
            ? activeLayout.capacity
            : (layoutSeats.filter((s) => s.is_active).length || 16);
          if (totalBooked > layoutCapacity) {
            throw {
              status: 409,
              code: 'OVER_CAPACITY',
              message: `該時段（${r.session.start_time} - ${r.session.end_time}）座位已滿（共 ${layoutCapacity} 個座位）`
            };
          }
        }
      }

      await tx.reservation.updateMany({
        where: { booking_ref },
        data: {
          pax: { increment: 1 },
          ...(seat_code ? { assigned_seats: [...(firstRes.assigned_seats || []), seat_code] } : {})
        }
      });

      if (seat_code) {
        const touchedSessionIds = /** @type {{ touchedSessionIds?: number[] } | null} */ (displaced)?.touchedSessionIds || [];
        const allSessionsToCheck = [...new Set([...sessionIds, ...touchedSessionIds])];
        await assertNoSeatCollisions(tx, allSessionsToCheck);
        await assertNoSeatedCollisions(db, dateStr);
      }

      const existingPersons = await tx.bookingPerson.findMany({
        where: { booking_ref },
        orderBy: { person_no: 'desc' }
      });
      const newPersonNo = (existingPersons[0]?.person_no || 0) + 1;

      const now = new Date();
      const newPerson = await tx.bookingPerson.create({
        data: {
          booking_ref,
          person_no: newPersonNo,
          seat_code: seat_code || null,
          status: 'active',
          is_onsite_added: true,
          billing_start_at: seat_code ? now : null,
          timer_started_at: seat_code ? now : null,
          created_by_name: staffName
        }
      });

      await auditLog(tx, {
        booking_ref,
        event_type: 'amount_adjusted',
        category: 'amount',
        summary: `現場加人 第 ${newPersonNo} 位`,
        reason: '現場加人',
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo.device_id,
        device_label: deviceInfo.device_label
      });

      await refreshBillingCache(db, booking_ref);
      return newPerson;
    });

    displayBus.floorChanged();
    return res.json({ success: true, person: result, server_now: new Date().toISOString() });
  } catch (error) {
    console.error('[addPerson] Error:', error);
    const sErr = asServiceError(error);
    if (sErr.status) return res.status(sErr.status).json({ error: sErr.message, code: sErr.code });
    return res.status(500).json({ error: '加人失敗' });
  }
}

/**
 * Remove an unpaid person within the 15-minute grace window and release seat/boards.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export async function removePerson(req, res) {
  const { booking_ref, person_no } = req.params;
  const pNo = parseInt(person_no, 10);
  const staffName = req.user?.name || '門市人員';
  const staffId = req.user?.id || null;
  const deviceInfo = getAdminDeviceInfo(req);
  const body = req.body || {};
  const rawNow = body.now || req.query?.now;
  const now = isTestEnv() && rawNow ? new Date(String(rawNow)) : new Date();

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

    const removeResult = await prisma.$transaction(async (tx) => {
      const db = txAsDb(tx);
      await lockDaySessionsAndSeats(db, preDateStr);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${booking_ref}))`;

      const firstRes = await tx.reservation.findFirst({
        where: { booking_ref, status: { not: 'cancelled' } }
      });
      const isBookingPaid =
        firstRes?.is_paid === true ||
        firstRes?.billing_status === 'paid' ||
        firstRes?.billing_status === 'waived';

      const paid = isBookingPaid || Boolean(await tx.payment.findFirst({
        where: {
          booking_ref,
          status: 'valid',
          kind: { in: ['charge', 'waive'] },
          OR: [
            { person_nos: { has: pNo } },
            { person_nos: { equals: [] } }
          ]
        }
      }));
      if (paid) {
        throw { status: 400, message: `第 ${pNo} 位已付款，無法直接移除` };
      }

      const person = await tx.bookingPerson.findUnique({
        where: { booking_ref_person_no: { booking_ref, person_no: pNo } }
      });
      if (!person || person.status === 'removed') {
        throw { status: 404, message: '找不到該顧客資料' };
      }

      const activeCount = await tx.bookingPerson.count({
        where: { booking_ref, status: 'active' }
      });
      if (activeCount <= 1) {
        throw { status: 422, message: '這組只剩這一位，要取消整組請到訂單管理' };
      }

      if (person.timer_started_at) {
        const refEndMs = person.paused_at
          ? Math.min(now.getTime(), new Date(person.paused_at).getTime())
          : now.getTime();
        const elapsedSec = Math.max(
          0,
          Math.floor((refEndMs - new Date(person.timer_started_at).getTime()) / 1000) - (person.paused_seconds || 0)
        );
        if (elapsedSec > 15 * 60) {
          throw { status: 422, message: '已計時超過 15 分鐘，請改用離場' };
        }
      }

      await tx.timerPause.updateMany({
        where: { person_id: person.id, ended_at: null },
        data: { ended_at: now }
      });

      await tx.bookingPerson.update({
        where: { id: person.id },
        data: {
          status: 'removed',
          seat_code: null,
          paused_at: null,
          timer_ended_at: now,
          left_at: now
        }
      });

      if (person.seat_code) {
        const reservations = await tx.reservation.findMany({ where: { booking_ref } });
        for (const r of reservations) {
          const updatedSeats = (r.assigned_seats || []).filter((sc) => sc !== person.seat_code);
          await tx.reservation.update({
            where: { id: r.id },
            data: { assigned_seats: updatedSeats }
          });
        }
      }

      const personBoards = await tx.bookingEquipment.findMany({
        where: { booking_ref, person_id: person.id },
        select: { id: true, unit_group: true }
      });
      const uGroups = /** @type {string[]} */ ([...new Set(personBoards.map((b) => b.unit_group).filter(Boolean))]);
      if (uGroups.length > 0) {
        await tx.boardPause.updateMany({
          where: { unit_group: { in: uGroups }, ended_at: null },
          data: { ended_at: now }
        });
      }
      if (personBoards.length > 0) {
        await tx.bookingEquipment.updateMany({
          where: { booking_ref, person_id: person.id },
          data: {
            end_at: now,
            ended_reason: 'person_removed',
            subtotal_price: 0,
            covered_sessions: [],
            quantity: 0
          }
        });
      }

      await tx.reservation.updateMany({
        where: { booking_ref },
        data: { pax: { decrement: 1 } }
      });

      await auditLog(tx, {
        booking_ref,
        event_type: 'amount_adjusted',
        category: 'amount',
        summary: `移除 第 ${pNo} 位（這位不玩了）`,
        reason: '現場減人（未收費移除）',
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo.device_id,
        device_label: deviceInfo.device_label
      });

      await refreshBillingCache(db, booking_ref);
      const holdRes = await syncWalkInSeatHolds(db, booking_ref, now);
      return { holdRes };
    });

    displayBus.floorChanged();
    return res.json({
      success: true,
      server_now: new Date().toISOString(),
      warnings: removeResult?.holdRes?.warnings || [],
      seat_hold_until: removeResult?.holdRes?.seat_hold_until || null
    });
  } catch (error) {
    console.error('[removePerson] Error:', error);
    const sErr = asServiceError(error);
    if (sErr.status) return res.status(sErr.status).json({ error: sErr.message });
    return res.status(500).json({ error: '移除顧客失敗' });
  }
}
