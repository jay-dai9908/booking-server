// @ts-check
import prisma from '../../prismaClient.js';
import { assertNoSeatCollisions } from '../seating/allocator.js';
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
 * Move an entire group to another table (auto-selecting seats or using explicit to_seats).
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export async function moveGroup(req, res) {
  const { booking_ref } = req.params;
  const body = req.body || {};
  const { to_table_id, to_seats } = body;
  const staffName = req.user?.name || '門市人員';
  const staffId = req.user?.id || null;
  const deviceInfo = getAdminDeviceInfo(req);

  try {
    const targetTableId = parseInt(String(to_table_id), 10);
    if (!targetTableId || isNaN(targetTableId)) {
      return res.status(400).json({ error: '請指定目標桌' });
    }

    const preRes = await prisma.reservation.findFirst({
      where: { booking_ref, status: { not: 'cancelled' } },
      include: { session: true },
      orderBy: { session: { start_time: 'asc' } }
    });
    if (!preRes) {
      return res.status(404).json({ error: '找不到此筆預約' });
    }
    const preDateStr = toTaipeiDateString(preRes.session.session_date);

    /** @type {Record<string, unknown> | null} */
    let result = null;
    await prisma.$transaction(async (tx) => {
      const db = txAsDb(tx);
      await lockDaySessionsAndSeats(db, preDateStr);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${booking_ref}))`;

      const reservations = await tx.reservation.findMany({
        where: { booking_ref, status: { not: 'cancelled' } },
        include: { session: true }
      });
      if (!reservations.length) throw { status: 404, message: '找不到此筆預約' };

      const sessionIds = reservations.map((r) => r.session_id);
      const sessionDate = reservations[0].session.session_date;
      const dateStr = toTaipeiDateString(sessionDate);
      const seatedOccupants = await loadSeatedOccupants(db, dateStr, { excludeBookingRef: booking_ref });

      const activeLayout = await getActiveLayoutForDate(tx, sessionDate);
      const layoutTables = /** @type {Array<{ id: number, label: string }>} */ (activeLayout?.tables || []);
      const layoutSeats = /** @type {Array<{ table_id: number, code: string, is_active?: boolean, sort_order?: number | null }>} */ (
        activeLayout?.seats || []
      );
      const targetTable = layoutTables.find((t) => t.id === targetTableId);
      if (!targetTable) throw { status: 404, message: '目標桌不存在' };

      const allTargetSeats = layoutSeats.filter((s) => s.table_id === targetTableId);
      const targetSeatByCode = new Map(allTargetSeats.map((s) => [s.code, s]));
      const targetSeats = allTargetSeats.filter((s) => s.is_active);
      targetSeats.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.code.localeCompare(b.code));

      const conflictReservations = await tx.reservation.findMany({
        where: {
          session_id: { in: sessionIds },
          booking_ref: { not: booking_ref },
          status: { not: 'cancelled' },
          OR: [
            { attendance: null },
            { attendance: { not: 'completed' } }
          ]
        },
        select: { assigned_seats: true }
      });

      /** @type {Set<string>} */
      const occupiedSeatCodes = new Set();
      for (const cr of conflictReservations) {
        for (const s of cr.assigned_seats || []) {
          occupiedSeatCodes.add(s);
        }
      }
      for (const s of Object.keys(seatedOccupants)) {
        occupiedSeatCodes.add(s);
      }

      const availableTargetSeats = targetSeats.filter((s) => !occupiedSeatCodes.has(s.code));

      const persons = await tx.bookingPerson.findMany({
        where: { booking_ref, status: 'active' },
        orderBy: { person_no: 'asc' }
      });

      const currentRes = reservations[0];
      const countNeeded = persons.length > 0 ? persons.length : ((currentRes.assigned_seats || []).length || currentRes.pax);

      /** @type {string[]} */
      let newSeats;
      if (to_seats !== undefined && to_seats !== null) {
        if (!Array.isArray(to_seats)) {
          throw { status: 422, message: '目標座位格式錯誤' };
        }
        /** @type {Set<string>} */
        const seenSeats = new Set();
        for (const code of to_seats) {
          if (typeof code !== 'string' || !code.trim()) {
            throw { status: 422, message: `無效的座位代碼：${String(code)}` };
          }
          if (seenSeats.has(code)) {
            throw { status: 422, message: `目標座位 ${code} 重複指定` };
          }
          seenSeats.add(code);

          const seatObj = targetSeatByCode.get(code);
          if (!seatObj) {
            throw { status: 422, message: `座位 ${code} 不屬於目標桌「${targetTable.label}」` };
          }
          if (!seatObj.is_active) {
            throw { status: 422, message: `座位 ${code} 目前未啟用` };
          }
          if (seatedOccupants[code]) {
            const occ = seatedOccupants[code];
            throw {
              status: 409,
              code: 'SEAT_OCCUPIED',
              conflict_seat: code,
              message: `${code} 還有客人（${occ.name}，預約到 ${occ.end_time}），請選其他座位或先讓上一組離場`
            };
          }
          if (occupiedSeatCodes.has(code)) {
            throw { status: 422, message: `座位 ${code} 已被其他訂單佔用` };
          }
        }
        if (to_seats.length !== countNeeded) {
          throw { status: 422, message: `指定座位數量（${to_seats.length}）與這組人數（${countNeeded}）不符` };
        }
        newSeats = [...to_seats.map(String)];
      } else {
        if (availableTargetSeats.length < countNeeded) {
          throw { status: 422, message: `這桌只剩 ${availableTargetSeats.length} 個空位` };
        }
        newSeats = availableTargetSeats.slice(0, countNeeded).map((s) => s.code);
      }

      await tx.reservation.updateMany({
        where: { booking_ref },
        data: { assigned_seats: newSeats, seat_source: 'staff' }
      });

      for (let i = 0; i < persons.length; i++) {
        const p = persons[i];
        const newCode = newSeats[i];
        if (p.seat_code !== newCode) {
          await tx.bookingPerson.update({
            where: { id: p.id },
            data: { seat_code: newCode }
          });
        }
      }

      await auditLog(tx, {
        booking_ref,
        event_type: 'seats_changed',
        category: 'seating',
        summary: `整組換桌至 ${targetTable.label} (${newSeats.join(', ')})`,
        reason: '整組換桌',
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo?.device_id || null,
        device_label: deviceInfo?.device_label || null
      });

      await assertNoSeatCollisions(tx, sessionIds);
      await assertNoSeatedCollisions(db, dateStr);
      const rawAt = body.now || body.at;
      const actionNow = isTestEnv() && rawAt ? new Date(String(rawAt)) : new Date();
      const holdRes = await syncWalkInSeatHolds(db, booking_ref, actionNow);

      result = {
        success: true,
        new_seats: newSeats,
        table_label: targetTable.label,
        warnings: holdRes.warnings || [],
        seat_hold_until: holdRes.seat_hold_until || null,
        billing_end_at: holdRes.billing_end_at || null,
        server_now: new Date().toISOString()
      };
    });

    displayBus.floorChanged();
    return res.json(result);
  } catch (error) {
    console.error('[moveGroup] Error:', error);
    const sErr = asServiceError(error);
    if (sErr.status) {
      return res.status(sErr.status).json({
        error: sErr.message,
        message: sErr.message,
        ...(sErr.code ? { code: sErr.code } : {}),
        ...(sErr.conflict_seat ? { conflict_seat: sErr.conflict_seat } : {})
      });
    }
    return res.status(500).json({ error: '整組換桌失敗' });
  }
}
