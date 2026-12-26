// @ts-check
import crypto from 'crypto';
import prisma from '../../prismaClient.js';
import { getLiveFloorData } from './liveService.js';
import { applyCheckInRecords } from './checkInService.js';
import { reseatBookings } from '../seating/allocator.js';
import {
  getActiveLayoutForDate,
  loadSeatedOccupants,
  assertNoSeatedCollisions,
  lockDaySessionsAndSeats,
  syncWalkInSeatHolds
} from '../seating/layoutService.js';
import { getAdminDeviceInfo } from '../../utils/deviceParser.js';
import { toTaipeiDateString, dateOnly } from '../../../../shared/time.js';
import { ironText } from '../../../../shared/selfService.js';
import { sendSelfServiceFirstCheckinOnce } from '../../utils/lineMessaging.js';
import displayBus from '../display/displayBus.js';
import { asServiceError, isTestEnv, txAsDb } from '../booking/bookingHelpers.js';

export { moveSeat, seatPerson } from './seatMoveService.js';
export { moveGroup } from './groupMoveService.js';

/**
 * @typedef {import('../booking/bookingHelpers.js').ApiRequest} ApiRequest
 * @typedef {import('../booking/bookingHelpers.js').ApiResponse} ApiResponse
 */

/**
 * Fetch live floor state with ETag and X-Server-Now headers.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export async function getLive(req, res) {
  try {
    const dateStr = req.query.date || null;
    const rawNow = isTestEnv() && req.query.now ? new Date(String(req.query.now)) : null;
    const serverNow = rawNow && !Number.isNaN(rawNow.getTime()) ? rawNow : new Date();
    const data = await getLiveFloorData(dateStr, serverNow);

    const { server_now, ...rest } = data;
    const jsonStr = JSON.stringify(rest);
    const etag = `"${crypto.createHash('md5').update(jsonStr).digest('hex')}"`;

    const serverNowIso = server_now || serverNow.toISOString();
    res.setHeader('X-Server-Now', serverNowIso);
    res.setHeader('Access-Control-Expose-Headers', 'X-Server-Now, ETag');
    res.setHeader('ETag', etag);

    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }

    return res.json(data);
  } catch (error) {
    console.error('[getLive] Error:', error);
    return res.status(500).json({ error: '無法讀取現場狀態' });
  }
}

/**
 * Check in a reservation, optionally assign seats/boards and start timers.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export async function checkIn(req, res) {
  const { booking_ref } = req.params;
  const body = req.body || {};
  const seats = Array.isArray(body.seats) ? body.seats.map(String) : [];
  const board_assignments = Array.isArray(body.board_assignments) ? body.board_assignments : [];
  const start_timer = Boolean(body.start_timer);
  const defer_seating = Boolean(body.defer_seating);
  const staffName = req.user?.name || '門市人員';
  const deviceInfo = getAdminDeviceInfo(req);
  void deviceInfo;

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
        include: { session: true },
        orderBy: { session: { start_time: 'asc' } }
      });

      if (!reservations.length) {
        throw { status: 404, message: '找不到此筆預約' };
      }

      const firstRes = reservations[0];
      const pax = firstRes.pax;
      const wasAlreadyCheckedIn = Boolean(firstRes.checked_in_at);

      if (defer_seating) {
        await tx.reservation.updateMany({
          where: { booking_ref },
          data: {
            attendance: 'checked_in',
            checked_in_at: firstRes.checked_in_at || new Date(),
            checked_in_by: staffName
          }
        });
        return {
          booking_ref,
          deferred: true,
          displaced: [],
          was_already_checked_in: wasAlreadyCheckedIn,
          session_date_str: toTaipeiDateString(firstRes.session.session_date),
          is_self_service: Boolean(firstRes.is_self_service),
          user_id: firstRes.user_id,
          final_seats: seats
        };
      }

      if (seats.length > pax) {
        throw { status: 400, message: `選擇的座位數（${seats.length}）不可超過預約人數（${pax} 人）` };
      }

      const seatSet = new Set(seats);
      if (seatSet.size !== seats.length) {
        throw { status: 400, message: '選擇的座位不可重複' };
      }

      const activeLayout = await getActiveLayoutForDate(tx, firstRes.session.session_date);
      const layoutSeats = /** @type {Array<{ code: string, is_active?: boolean }>} */ (activeLayout?.seats || []);
      for (const s of seats) {
        const found = layoutSeats.find((ls) => ls.code === s);
        if (!found || !found.is_active) {
          throw { status: 400, message: `座位 ${s} 不存在或未啟用` };
        }
      }

      const dateStr = toTaipeiDateString(firstRes.session.session_date);
      const seatedOccupants = await loadSeatedOccupants(db, dateStr, { excludeBookingRef: booking_ref });
      for (const s of seats) {
        if (seatedOccupants[s]) {
          const occ = seatedOccupants[s];
          throw {
            status: 409,
            code: 'SEAT_OCCUPIED',
            conflict_seat: s,
            message: `${s} 還有客人（${occ.name}，預約到 ${occ.end_time}），請選其他座位或先讓上一組離場`
          };
        }
      }

      const sessionIds = reservations.map((r) => r.session_id);
      const conflictReservations = await tx.reservation.findMany({
        where: {
          session_id: { in: sessionIds },
          booking_ref: { not: booking_ref },
          status: { not: 'cancelled' },
          OR: [{ attendance: null }, { attendance: { notIn: ['completed', 'no_show'] } }],
          assigned_seats: { hasSome: seats }
        },
        include: { user: true, session: true }
      });

      for (const cr of conflictReservations) {
        if (cr.is_seat_locked || cr.attendance === 'checked_in' || cr.seat_source === 'staff') {
          const conflictingSeat = cr.assigned_seats.find((s) => seats.includes(s)) || seats[0];
          const crTime = cr.session?.start_time || '16:00';
          throw {
            status: 409,
            code: 'SEAT_CONFLICT',
            conflict_seat: conflictingSeat,
            conflict_time: crTime,
            message: `${conflictingSeat} 在 ${crTime} 有已鎖定的預約，請選其他座位`
          };
        }
      }

      const displacedRefs = [...new Set(conflictReservations.map((cr) => cr.booking_ref))];
      const displaced = await reseatBookings(tx, {
        bookingRefs: displacedRefs,
        reservedSeats: seats,
        sessionIds,
        primaryBookingRef: booking_ref
      });

      const rawAt = body.now || body.at;
      const now = isTestEnv() && rawAt ? new Date(String(rawAt)) : new Date();
      const touchedSessionIds = /** @type {{ touchedSessionIds?: number[] }} */ (displaced)?.touchedSessionIds || [];
      await applyCheckInRecords(tx, {
        booking_ref,
        reservations,
        seats,
        board_assignments,
        start_timer,
        staffName,
        seat_source: 'staff',
        is_seat_locked: true,
        now,
        touchedSessionIds
      });

      await assertNoSeatedCollisions(db, dateStr);
      const holdRes = await syncWalkInSeatHolds(db, booking_ref, now);
      const allDisplaced = [...displaced, ...(holdRes.displaced || [])];

      return {
        booking_ref,
        displaced: allDisplaced,
        displaced_reservations: allDisplaced.map((d) => ({ ...d, new_seats: d.to })),
        warnings: holdRes.warnings || [],
        seat_hold_until: holdRes.seat_hold_until,
        billing_end_at: holdRes.billing_end_at,
        was_already_checked_in: wasAlreadyCheckedIn,
        session_date_str: toTaipeiDateString(firstRes.session.session_date),
        is_self_service: Boolean(firstRes.is_self_service),
        user_id: firstRes.user_id,
        final_seats: seats
      };
    });

    if (!result.was_already_checked_in && result.session_date_str) {
      try {
        const sDateObj = dateOnly(result.session_date_str);
        const [dailySetting, user, allDaySessions, equipRows] = await Promise.all([
          prisma.dailySetting.findUnique({ where: { date: sDateObj } }),
          prisma.user.findUnique({
            where: { id: result.user_id },
            select: { id: true, name: true, line_user_id: true, is_staff_account: true }
          }),
          prisma.session.findMany({
            where: { session_date: sDateObj },
            select: { end_time: true }
          }),
          prisma.bookingEquipment.findMany({ where: { booking_ref } })
        ]);
        const isSelfDay = Boolean(dailySetting?.is_self_service || result.is_self_service);
        if (isSelfDay && user?.line_user_id && !user.line_user_id.startsWith('manual_')) {
          const until = allDaySessions.length > 0
            ? allDaySessions.reduce((mx, s) => (s.end_time > mx ? s.end_time : mx), '')
            : '21:00';
          const ironStr = ironText({
            iron_mode: dailySetting?.iron_mode || 'today',
            iron_date: dailySetting?.iron_date,
            iron_time: dailySetting?.iron_time || null,
            date: result.session_date_str,
            today: toTaipeiDateString(new Date())
          });
          /** @type {Map<string, number>} */
          const boardsByName = new Map();
          for (const eq of equipRows) {
            if (!eq || eq.equipment_id === 'bring_own') continue;
            const label = eq.equipment_name_snapshot || eq.equipment_id;
            boardsByName.set(label, (boardsByName.get(label) || 0) + (Number(eq.quantity) || 1));
          }
          const boards = Array.from(boardsByName.entries()).map(([name, quantity]) => ({ name, quantity }));
          await sendSelfServiceFirstCheckinOnce(
            prisma,
            {
              booking_ref,
              session_date: result.session_date_str,
              seats: result.final_seats || [],
              zone: '',
              until,
              iron_text: ironStr,
              boards
            },
            user
          );
        }
      } catch (lineErr) {
        console.warn('[floorController.checkIn] first check-in LINE notify failed:', asServiceError(lineErr).message);
      }
    }

    displayBus.floorChanged();
    return res.json({
      success: true,
      server_now: new Date().toISOString(),
      ...result
    });
  } catch (error) {
    console.error('[checkIn] Error:', error);
    const sErr = asServiceError(error);
    if (sErr.status) {
      return res.status(sErr.status).json({
        error: sErr.message,
        code: sErr.code || 'CHECK_IN_FAILED'
      });
    }
    return res.status(500).json({ error: '報到帶位失敗' });
  }
}
