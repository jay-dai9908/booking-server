// @ts-check
import crypto from 'crypto';
import prisma from '../../prismaClient.js';
import { isPersonPaid } from './checkInService.js';
import { lockDaySessionsAndSeats } from '../seating/layoutService.js';
import { getAdminDeviceInfo } from '../../utils/deviceParser.js';
import { log as auditLog } from '../audit/auditService.js';
import { refreshBillingCache } from '../billing/billService.js';
import { toTaipeiDateString } from '../../../../shared/time.js';
import { resolveEquipmentTerms } from '../../../../shared/selfService.js';
import displayBus from '../display/displayBus.js';
import { asServiceError, isTestEnv, txAsDb } from '../booking/bookingHelpers.js';
import { resolveFloorDayEquipmentContext } from './boardFeeHelper.js';

/**
 * @typedef {import('../booking/bookingHelpers.js').ApiRequest} ApiRequest
 * @typedef {import('../booking/bookingHelpers.js').ApiResponse} ApiResponse
 */

/**
 * Add an onsite board rental for a seated person with EquipmentConfig FOR UPDATE inventory locking.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export async function addBoardRental(req, res) {
  const booking_ref = req.params.booking_ref || req.params.ref;
  const body = req.body || {};
  const person_no = body.person_no;
  const equipment_id = String(body.equipment_id || '');
  const from_at = /** @type {string | Date | null | undefined} */ (body.from_at);
  const to_at = /** @type {string | Date | null | undefined} */ (body.to_at);
  const bodyNow = /** @type {string | Date | null | undefined} */ (body.now);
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
        include: { session: true },
        orderBy: { session: { start_time: 'asc' } }
      });
      if (!reservations.length) {
        throw { status: 404, message: '找不到此筆預約' };
      }

      const firstRes = reservations[0];
      const pNo = Number(person_no);
      const targetPerson = await tx.bookingPerson.findFirst({
        where: { booking_ref, person_no: pNo }
      });
      if (!targetPerson) {
        throw { status: 404, message: `找不到第 ${String(person_no)} 位顧客` };
      }
      const actionNow = isTestEnv() && bodyNow ? new Date(bodyNow) : new Date();
      const paidAfterPayment = await isPersonPaid(tx, booking_ref, pNo, firstRes);
      const hasPersonLeft = targetPerson.status !== 'active'
        || firstRes.attendance === 'completed'
        || Boolean(targetPerson.left_at)
        || (!paidAfterPayment && Boolean(targetPerson.timer_ended_at) && new Date(targetPerson.timer_ended_at).getTime() <= actionNow.getTime());
      if (hasPersonLeft) {
        throw { status: 409, code: 'PERSON_INACTIVE', message: '此顧客已離場或已移除，不能加租智能板' };
      }

      const targetConfigs = /** @type {Array<{ id: string, name: string, total_stock: number | null } & Record<string, unknown>>} */ (
        await tx.$queryRaw`
          SELECT * FROM "EquipmentConfig" WHERE id = ${equipment_id} FOR UPDATE
        `
      );
      const targetConfig = targetConfigs[0];
      if (!targetConfig) {
        throw { status: 404, message: '找不到此設備尺寸' };
      }

      const lastRes = reservations[reservations.length - 1];
      const sessionDate = firstRes.session.session_date;
      const dStr = typeof sessionDate === 'string'
        ? String(sessionDate).slice(0, 10)
        : toTaipeiDateString(sessionDate);

      const bookingStartDt = new Date(`${dStr}T${firstRes.session.start_time}:00+08:00`);
      let bookingEndDt = new Date(`${dStr}T${lastRes.session.end_time}:00+08:00`);
      if (bookingEndDt <= bookingStartDt) {
        bookingEndDt = new Date(bookingEndDt.getTime() + 24 * 60 * 60 * 1000);
      }

      /** @type {Date} */
      let fromDt;
      if (from_at) {
        if (typeof from_at === 'string' && from_at.includes('T')) {
          fromDt = new Date(from_at);
        } else if (typeof from_at === 'string' && from_at.includes(':')) {
          const t = from_at.length === 5 ? `${from_at}:00` : from_at;
          fromDt = new Date(`${dStr}T${t}+08:00`);
          if (fromDt < bookingStartDt && bookingEndDt > bookingStartDt) {
            const nextDayFrom = new Date(fromDt.getTime() + 24 * 60 * 60 * 1000);
            if (nextDayFrom <= bookingEndDt) {
              fromDt = nextDayFrom;
            }
          }
        } else {
          fromDt = new Date(from_at);
        }
      } else {
        const nowDt = isTestEnv() && bodyNow ? new Date(bodyNow) : new Date();
        fromDt = nowDt < bookingStartDt ? bookingStartDt : nowDt;
      }

      /** @type {Date} */
      let toDt;
      if (to_at) {
        if (typeof to_at === 'string' && to_at.includes('T')) {
          toDt = new Date(to_at);
        } else if (typeof to_at === 'string' && to_at.includes(':')) {
          const t = to_at.length === 5 ? `${to_at}:00` : to_at;
          toDt = new Date(`${dStr}T${t}+08:00`);
          if (toDt <= fromDt) {
            toDt = new Date(toDt.getTime() + 24 * 60 * 60 * 1000);
          }
        } else {
          toDt = new Date(to_at);
        }
      } else {
        toDt = bookingEndDt;
      }

      if (fromDt.getTime() >= toDt.getTime()) {
        throw { status: 400, message: '加租開始時間必須早於結束時間' };
      }

      const existingPersonBoards = await tx.bookingEquipment.findMany({
        where: {
          booking_ref,
          person_id: targetPerson.id,
          ended_reason: null
        }
      });

      for (const ex of existingPersonBoards) {
        const exStart = ex.start_at ? new Date(ex.start_at) : bookingStartDt;
        const exEnd = ex.end_at ? new Date(ex.end_at) : (ex.planned_end_at ? new Date(ex.planned_end_at) : bookingEndDt);
        if (Math.max(fromDt.getTime(), exStart.getTime()) < Math.min(toDt.getTime(), exEnd.getTime())) {
          throw {
            status: 409,
            code: 'BOARD_TIME_OVERLAP',
            message: `第 ${String(person_no)} 位在此時段已租借智能板，不可同時租借兩台`
          };
        }
      }

      const allSessionsOnDate = await tx.session.findMany({
        where: { session_date: sessionDate },
        orderBy: { start_time: 'asc' }
      });

      const coveredSessions = allSessionsOnDate.filter((s) => {
        const sStart = new Date(`${dStr}T${s.start_time}:00+08:00`).getTime();
        let sEnd = new Date(`${dStr}T${s.end_time}:00+08:00`).getTime();
        if (sEnd <= sStart) {
          sEnd += 24 * 60 * 60 * 1000;
        }
        return Math.max(fromDt.getTime(), sStart) < Math.min(toDt.getTime(), sEnd);
      });

      const coveredSessionStrings = coveredSessions.map((s) => `${s.start_time}-${s.end_time}`);

      const totalStock = targetConfig.total_stock;
      if (totalStock !== null && totalStock !== undefined) {
        const dateReservations = await tx.reservation.findMany({
          where: {
            session: { session_date: sessionDate },
            status: { not: 'cancelled' }
          },
          include: { session: true }
        });
        const activeBookingRefs = Array.from(new Set(dateReservations.map((r) => r.booking_ref)));
        const bookedEquipments = await tx.bookingEquipment.findMany({
          where: {
            equipment_id,
            booking_ref: { in: activeBookingRefs },
            ended_reason: null
          }
        });

        for (const sess of coveredSessions) {
          const sId = sess.id;
          const sessTimeStr = `${sess.start_time}-${sess.end_time}`;
          let occupiedCount = 0;
          for (const be of bookedEquipments) {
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
              occupiedCount += (be.quantity || 1);
            }
          }

          const available = totalStock - occupiedCount;
          if (available < 1) {
            throw {
              status: 409,
              code: 'BOARD_OUT_OF_STOCK',
              message: `${targetConfig.name}庫存不足，剩餘 0 台`
            };
          }
        }
      }

      const diffMs = toDt.getTime() - fromDt.getTime();
      const rentalHours = Math.max(1, Math.ceil(diffMs / 3600000));
      const eqCtx = await resolveFloorDayEquipmentContext(tx, sessionDate, Boolean(firstRes.is_self_service));
      const targetTerms = resolveEquipmentTerms(targetConfig, eqCtx);
      const unitRate = targetTerms.hourly_rate ?? 60;
      const dailyCapSnapshot = targetTerms.daily_cap ?? null;
      const newUnitGroup = crypto.randomUUID();

      const newEquipment = await tx.bookingEquipment.create({
        data: {
          booking_ref,
          person_id: targetPerson.id,
          equipment_id,
          equipment_name_snapshot: targetConfig.name,
          quantity: 1,
          unit_group: newUnitGroup,
          segment_no: 1,
          start_at: fromDt,
          end_at: null,
          planned_end_at: toDt,
          unit_rate: unitRate,
          daily_cap_snapshot: dailyCapSnapshot,
          is_price_fixed: false,
          added_after_payment: paidAfterPayment,
          rental_hours: rentalHours,
          subtotal_price: 0,
          covered_sessions: coveredSessionStrings
        }
      });

      await auditLog(tx, {
        booking_ref,
        event_type: 'amount_adjusted',
        category: 'amount',
        summary: paidAfterPayment
          ? `第 ${pNo} 位付款後加租智能板（歸還時列待補收）`
          : `加租智能板：第 ${pNo} 位租借 ${targetConfig.name}`,
        reason: paidAfterPayment ? '付款後加租智能板' : '加租智能板',
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo?.device_id,
        device_label: deviceInfo?.device_label
      });

      await refreshBillingCache(db, booking_ref);

      return newEquipment;
    });

    displayBus.floorChanged();
    return res.json({
      success: true,
      booking_equipment: result,
      server_now: new Date().toISOString()
    });
  } catch (error) {
    console.error('[addBoardRental] Error:', error);
    const sErr = asServiceError(error);
    if (sErr.status) return res.status(sErr.status).json({ error: sErr.message, code: sErr.code });
    return res.status(500).json({ error: '加租智能板失敗' });
  }
}

/**
 * Pause an active board rental independently.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export async function pauseBoard(req, res) {
  const { booking_ref, unit_group } = req.params;
  const { at = null } = req.body || {};
  const deviceInfo = getAdminDeviceInfo(req);
  const staffName = req.user?.name || '門市人員';
  const staffId = req.user?.id || null;

  try {
    const pauseDt = isTestEnv() && at ? new Date(String(at)) : new Date();
    const result = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${booking_ref}))`;

      const segments = await tx.bookingEquipment.findMany({
        where: { booking_ref, unit_group },
        orderBy: { segment_no: 'asc' }
      });
      if (!segments.length) throw { status: 404, message: '找不到此板子' };

      const activeSeg = segments.find((seg) => !seg.end_at);
      if (!activeSeg) throw { status: 400, message: '此板子已歸還，無法暫停' };

      let pauseRow = await tx.boardPause.findFirst({
        where: { unit_group, ended_at: null }
      });
      if (!pauseRow) {
        pauseRow = await tx.boardPause.create({
          data: {
            unit_group,
            started_at: pauseDt,
            source: 'solo',
            staff_name: staffName
          }
        });
      }

      await auditLog(tx, {
        booking_ref,
        event_type: 'amount_adjusted',
        category: 'amount',
        summary: `單獨暫停 ${activeSeg.equipment_name_snapshot}`,
        reason: '智能板單獨暫停',
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo.device_id,
        device_label: deviceInfo.device_label
      });

      await refreshBillingCache(txAsDb(tx), booking_ref);
      return pauseRow;
    });

    displayBus.floorChanged();
    return res.json({ success: true, board_pause: result, server_now: new Date().toISOString() });
  } catch (error) {
    console.error('[pauseBoard] Error:', error);
    const sErr = asServiceError(error);
    if (sErr.status) return res.status(sErr.status).json({ error: sErr.message });
    return res.status(500).json({ error: '暫停智能板失敗' });
  }
}

/**
 * Resume a paused board rental.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export async function resumeBoard(req, res) {
  const { booking_ref, unit_group } = req.params;
  const { at = null } = req.body || {};
  const deviceInfo = getAdminDeviceInfo(req);
  const staffName = req.user?.name || '門市人員';
  const staffId = req.user?.id || null;

  try {
    const resumeDt = isTestEnv() && at ? new Date(String(at)) : new Date();
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${booking_ref}))`;

      const segments = await tx.bookingEquipment.findMany({
        where: { booking_ref, unit_group },
        orderBy: { segment_no: 'asc' }
      });
      if (!segments.length) throw { status: 404, message: '找不到此板子' };

      const activeSeg = segments.find((seg) => !seg.end_at) || segments[segments.length - 1];
      const openPauses = await tx.boardPause.findMany({
        where: { unit_group, ended_at: null }
      });
      for (const bp of openPauses) {
        const pEndDt = resumeDt.getTime() >= new Date(bp.started_at).getTime()
          ? resumeDt
          : new Date(bp.started_at);
        await tx.boardPause.update({
          where: { id: bp.id },
          data: { ended_at: pEndDt }
        });
      }

      await auditLog(tx, {
        booking_ref,
        event_type: 'amount_adjusted',
        category: 'amount',
        summary: `繼續使用 ${activeSeg.equipment_name_snapshot}`,
        reason: '繼續使用智能板',
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo.device_id,
        device_label: deviceInfo.device_label
      });

      await refreshBillingCache(txAsDb(tx), booking_ref);
    });

    displayBus.floorChanged();
    return res.json({ success: true, server_now: new Date().toISOString() });
  } catch (error) {
    console.error('[resumeBoard] Error:', error);
    const sErr = asServiceError(error);
    if (sErr.status) return res.status(sErr.status).json({ error: sErr.message });
    return res.status(500).json({ error: '恢復智能板失敗' });
  }
}
