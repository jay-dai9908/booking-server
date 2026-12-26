// @ts-check
import { lockDaySessionsAndSeats } from '../seating/layoutService.js';
import { swapBoundaryOptions, toTaipeiDateString } from '../../../../shared/time.js';
import { resolveEquipmentTerms } from '../../../../shared/selfService.js';
import { formatCoveredSessions } from '../../utils/equipmentWindow.js';
import { isTestEnv, txAsDb } from '../booking/bookingHelpers.js';
import { resolveBoardSegStartMs, resolveFloorDayEquipmentContext } from './boardFeeHelper.js';

/**
 * @typedef {import('../booking/bookingHelpers.js').PrismaTx} PrismaTx
 */

/**
 * Execute transactional board size swap (respecting lockDaySessionsAndSeats + EquipmentConfig FOR UPDATE).
 * @param {PrismaTx} tx
 * @param {{
 *   booking_ref: string,
 *   unit_group: string,
 *   to_equipment_id: string,
 *   boundary_at?: string | Date | null,
 *   now?: string | Date | null
 * }} params
 */
export async function applySwapBoardTx(tx, { booking_ref, unit_group, to_equipment_id, boundary_at, now }) {
  const segments = await tx.bookingEquipment.findMany({
    where: { booking_ref, unit_group },
    orderBy: { segment_no: 'asc' }
  });
  if (!segments.length) throw { status: 404, message: '找不到此板子' };

  const activeSeg = segments[segments.length - 1];
  const bookingReservations = await tx.reservation.findMany({
    where: { booking_ref, status: { not: 'cancelled' } },
    include: { session: true },
    orderBy: { session: { start_time: 'asc' } }
  });

  const lockDateStr = toTaipeiDateString(bookingReservations[0]?.session?.session_date || now || new Date());
  await lockDaySessionsAndSeats(txAsDb(tx), lockDateStr);

  const equipIdsToLock = Array.from(new Set([activeSeg.equipment_id, to_equipment_id].filter(Boolean))).sort();
  if (equipIdsToLock.length > 0) {
    await tx.$queryRaw`SELECT id FROM "EquipmentConfig" WHERE id = ANY(${equipIdsToLock}::text[]) FOR UPDATE`;
  }

  const targetConfig = await tx.equipmentConfig.findUnique({
    where: { id: to_equipment_id }
  });
  if (!targetConfig) throw { status: 404, message: '找不到目標尺寸' };

  const { segStartMs, coveredSessions, sessionDate } = await resolveBoardSegStartMs(tx, activeSeg, bookingReservations);
  const globalSetting = await tx.globalSetting.findFirst();
  const swapGrace = globalSetting?.board_swap_grace_minutes ?? 10;

  const nowMs = isTestEnv() && now ? new Date(now).getTime() : Date.now();
  const { options, suggested } = swapBoundaryOptions(segStartMs, nowMs, { grace: swapGrace });

  /** @type {number} */
  let boundaryMs;
  if (boundary_at !== undefined && boundary_at !== null) {
    boundaryMs = new Date(boundary_at).getTime();
    const isValid = Number.isFinite(boundaryMs) && options.some((opt) => Math.abs(opt - boundaryMs) < 60000);
    if (!isValid) {
      throw { status: 422, message: '換板時間必須是建議的半小時選項之一' };
    }
  } else {
    boundaryMs = suggested;
  }

  const boundaryDt = new Date(boundaryMs);
  const isStartBoundary = Math.abs(boundaryMs - segStartMs) < 60000;

  let swapSessionIndex = 0;
  if (coveredSessions.length > 0) {
    const foundIdx = coveredSessions.findIndex((s) => {
      const dStr = typeof s.session_date === 'string'
        ? s.session_date.slice(0, 10)
        : toTaipeiDateString(s.session_date);
      const sStart = new Date(`${dStr}T${s.start_time}:00+08:00`).getTime();
      const sEnd = new Date(`${dStr}T${s.end_time}:00+08:00`).getTime();
      return sStart <= boundaryMs && boundaryMs < sEnd;
    });
    if (foundIdx !== -1) {
      swapSessionIndex = foundIdx;
    } else {
      const lastS = coveredSessions[coveredSessions.length - 1];
      const dStr = typeof lastS.session_date === 'string'
        ? lastS.session_date.slice(0, 10)
        : toTaipeiDateString(lastS.session_date);
      const lastEnd = new Date(`${dStr}T${lastS.end_time}:00+08:00`).getTime();
      swapSessionIndex = boundaryMs >= lastEnd ? coveredSessions.length - 1 : 0;
    }
  }

  const oldCoveredSessions = formatCoveredSessions(coveredSessions.slice(0, swapSessionIndex + 1));
  const newCoveredSessionObjs = isStartBoundary
    ? coveredSessions
    : coveredSessions.slice(swapSessionIndex);
  const newCoveredSessions = formatCoveredSessions(newCoveredSessionObjs);

  const totalStock = targetConfig.total_stock;
  if (totalStock !== null && totalStock !== undefined && newCoveredSessionObjs.length > 0) {
    const stockDate = sessionDate || new Date(newCoveredSessionObjs[0]?.session_date);
    const dateReservations = await tx.reservation.findMany({
      where: {
        session: { session_date: stockDate },
        status: { not: 'cancelled' }
      },
      include: { session: true }
    });
    const activeBookingRefs = Array.from(new Set(dateReservations.map((r) => r.booking_ref)));
    const uncancelledEquips = await tx.bookingEquipment.findMany({
      where: {
        equipment_id: to_equipment_id,
        booking_ref: { in: activeBookingRefs },
        ended_reason: null,
        OR: [
          { unit_group: null },
          { unit_group: { not: unit_group } }
        ]
      }
    });

    const dStr = typeof stockDate === 'string'
      ? String(stockDate).slice(0, 10)
      : toTaipeiDateString(stockDate);

    for (const sess of newCoveredSessionObjs) {
      const sId = sess.id;
      const sessTimeStr = `${sess.start_time}-${sess.end_time}`;
      let occupiedCount = 0;

      for (const be of uncancelledEquips) {
        let isCovered = false;
        if (Array.isArray(be.covered_sessions) && be.covered_sessions.length > 0) {
          isCovered = be.covered_sessions.some((cs) => {
            if (typeof cs === 'number' || (!isNaN(Number(cs)) && !String(cs).includes(':'))) {
              return Number(cs) === sId;
            }
            return cs === sess.start_time || cs === sessTimeStr || String(cs).startsWith(sess.start_time);
          });
        } else if (be.start_at && (be.end_at || be.planned_end_at)) {
          const sStart = new Date(`${dStr}T${sess.start_time}:00+08:00`).getTime();
          let sEnd = new Date(`${dStr}T${sess.end_time}:00+08:00`).getTime();
          if (sEnd <= sStart) sEnd += 24 * 60 * 60 * 1000;
          const bStart = new Date(be.start_at).getTime();
          const bEnd = new Date(/** @type {Date} */ (be.end_at || be.planned_end_at)).getTime();
          isCovered = Math.max(bStart, sStart) < Math.min(bEnd, sEnd);
        } else {
          const bRes = dateReservations.filter((r) => r.booking_ref === be.booking_ref);
          isCovered = bRes.some((r) => r.session?.start_time === sess.start_time);
        }
        if (isCovered) {
          occupiedCount += (be.quantity ?? 1);
        }
      }

      const available = totalStock - occupiedCount;
      if (available < 1) {
        throw { status: 409, message: `${targetConfig.name}剩 0 台` };
      }
    }
  }

  const openSwapPauses = await tx.boardPause.findMany({
    where: { unit_group, ended_at: null }
  });
  for (const bp of openSwapPauses) {
    const pEndDt = boundaryDt.getTime() >= new Date(bp.started_at).getTime()
      ? boundaryDt
      : new Date(bp.started_at);
    await tx.boardPause.update({
      where: { id: bp.id },
      data: { ended_at: pEndDt }
    });
  }

  const eqCtx = await resolveFloorDayEquipmentContext(
    tx,
    bookingReservations[0]?.session?.session_date || sessionDate,
    Boolean(bookingReservations[0]?.is_self_service)
  );
  const targetTerms = resolveEquipmentTerms(targetConfig, eqCtx);
  const isSameBoard = to_equipment_id === activeSeg.equipment_id;
  const nextRate = (isSameBoard && activeSeg.unit_rate != null)
    ? activeSeg.unit_rate
    : targetTerms.hourly_rate;
  const nextCap = (isSameBoard && activeSeg.daily_cap_snapshot != null)
    ? activeSeg.daily_cap_snapshot
    : (targetTerms.daily_cap ?? null);

  if (isStartBoundary) {
    await tx.bookingEquipment.update({
      where: { id: activeSeg.id },
      data: {
        equipment_id: to_equipment_id,
        equipment_name_snapshot: targetConfig.name,
        unit_rate: nextRate,
        daily_cap_snapshot: nextCap,
        covered_sessions: newCoveredSessions
      }
    });
  } else {
    await tx.bookingEquipment.update({
      where: { id: activeSeg.id },
      data: {
        end_at: boundaryDt,
        ended_reason: 'swapped',
        covered_sessions: oldCoveredSessions
      }
    });

    await tx.bookingEquipment.create({
      data: {
        booking_ref,
        equipment_id: to_equipment_id,
        equipment_name_snapshot: targetConfig.name,
        quantity: 1,
        rental_hours: activeSeg.rental_hours,
        subtotal_price: 0,
        covered_sessions: newCoveredSessions,
        person_id: activeSeg.person_id,
        unit_group: activeSeg.unit_group,
        segment_no: activeSeg.segment_no + 1,
        start_at: boundaryDt,
        end_at: null,
        unit_rate: nextRate,
        daily_cap_snapshot: nextCap,
        is_price_fixed: activeSeg.is_price_fixed !== false,
        planned_end_at: activeSeg.planned_end_at,
        added_after_payment: Boolean(activeSeg.added_after_payment)
      }
    });
  }

  return { activeSeg, targetConfig, actionDt: boundaryDt };
}

/**
 * Execute transactional board return.
 * @param {PrismaTx} tx
 * @param {{ booking_ref: string, unit_group: string, at?: string | Date | null, now?: string | Date | null }} params
 */
export async function applyReturnBoardTx(tx, { booking_ref, unit_group, at, now }) {
  const segments = await tx.bookingEquipment.findMany({
    where: { booking_ref, unit_group },
    orderBy: { segment_no: 'asc' }
  });
  if (!segments.length) throw { status: 404, message: '找不到此板子' };

  const activeSeg = segments[segments.length - 1];
  if (activeSeg.ended_reason === 'returned' && activeSeg.end_at) {
    return { activeSeg, actionDt: new Date(activeSeg.end_at), alreadyReturned: true };
  }
  const bookingReservations = await tx.reservation.findMany({
    where: { booking_ref, status: { not: 'cancelled' } },
    include: { session: true },
    orderBy: { session: { start_time: 'asc' } }
  });

  const { segStartMs, coveredSessions } = await resolveBoardSegStartMs(tx, activeSeg, bookingReservations);
  const globalSetting = await tx.globalSetting.findFirst();
  const swapGrace = globalSetting?.board_swap_grace_minutes ?? 10;

  const nowMs = isTestEnv() && now ? new Date(now).getTime() : Date.now();
  const { options, suggested } = swapBoundaryOptions(segStartMs, nowMs, { grace: swapGrace });

  /** @type {number} */
  let returnMs;
  if (at !== undefined && at !== null) {
    const parsedMs = new Date(at).getTime();
    const isValid = Number.isFinite(parsedMs) && options.some((opt) => Math.abs(opt - parsedMs) < 60000);
    if (!isValid) {
      throw { status: 422, message: '歸還時間必須是建議的半小時選項之一' };
    }
    returnMs = parsedMs;
  } else {
    returnMs = suggested;
  }

  const returnDt = new Date(returnMs);

  let returnIndex = coveredSessions.length - 1;
  if (coveredSessions.length > 0) {
    const foundIdx = coveredSessions.findIndex((s) => {
      const dStr = typeof s.session_date === 'string'
        ? s.session_date.slice(0, 10)
        : toTaipeiDateString(s.session_date);
      const sStart = new Date(`${dStr}T${s.start_time}:00+08:00`).getTime();
      const sEnd = new Date(`${dStr}T${s.end_time}:00+08:00`).getTime();
      return sStart <= returnMs && returnMs < sEnd;
    });
    if (foundIdx !== -1) {
      returnIndex = foundIdx;
    } else {
      const firstS = coveredSessions[0];
      const dStr = typeof firstS.session_date === 'string'
        ? firstS.session_date.slice(0, 10)
        : toTaipeiDateString(firstS.session_date);
      const firstStart = new Date(`${dStr}T${firstS.start_time}:00+08:00`).getTime();
      if (returnMs < firstStart) {
        returnIndex = -1;
      }
    }
  }

  const keptCoveredSessions = returnIndex >= 0
    ? formatCoveredSessions(coveredSessions.slice(0, returnIndex + 1))
    : [];

  const openRetPauses = await tx.boardPause.findMany({
    where: { unit_group, ended_at: null }
  });
  for (const bp of openRetPauses) {
    const pEndDt = returnDt.getTime() >= new Date(bp.started_at).getTime()
      ? returnDt
      : new Date(bp.started_at);
    await tx.boardPause.update({
      where: { id: bp.id },
      data: { ended_at: pEndDt }
    });
  }

  await tx.bookingEquipment.update({
    where: { id: activeSeg.id },
    data: {
      end_at: returnDt,
      ended_reason: 'returned',
      bill_until_return: true,
      covered_sessions: keptCoveredSessions
    }
  });

  return { activeSeg, actionDt: returnDt };
}
