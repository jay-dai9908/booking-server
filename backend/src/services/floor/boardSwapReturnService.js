// @ts-check
import prisma from '../../prismaClient.js';
import { lockDaySessionsAndSeats } from '../seating/layoutService.js';
import { getAdminDeviceInfo } from '../../utils/deviceParser.js';
import { log as auditLog } from '../audit/auditService.js';
import { refreshBillingCache, getBookingBill } from '../billing/billService.js';
import { toTaipeiDateString } from '../../../../shared/time.js';
import displayBus from '../display/displayBus.js';
import { asJsonRecord, asServiceError, isTestEnv, txAsDb } from '../booking/bookingHelpers.js';
import { computeAfterPaymentBoardFee, findBoardInBill } from './boardFeeHelper.js';
import { applySwapBoardTx, applyReturnBoardTx } from './boardMutationTx.js';

/**
 * @typedef {import('../booking/bookingHelpers.js').ApiRequest} ApiRequest
 * @typedef {import('../booking/bookingHelpers.js').ApiResponse} ApiResponse
 */

/**
 * Preview board swap or return fee impact using an intentionally rolled-back transaction.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export async function previewBoardChange(req, res) {
  const { booking_ref, unit_group } = req.params;
  const body = req.body || {};
  const action = body.action;
  const to_equipment_id = body.to_equipment_id ? String(body.to_equipment_id) : '';
  const now = /** @type {string | Date | null | undefined} */ (body.now);
  const at = /** @type {string | Date | null | undefined} */ (body.at ?? body.boundary_at);

  if (action !== 'swap' && action !== 'return') {
    return res.status(400).json({ error: 'action 必須是 swap 或 return' });
  }

  const nowDate = isTestEnv() && now ? new Date(now) : new Date();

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

    await prisma.$transaction(async (tx) => {
      const db = txAsDb(tx);
      await lockDaySessionsAndSeats(db, preDateStr);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${booking_ref}))`;

      const beforeData = await getBookingBill(booking_ref, db, nowDate);
      const beforeMatch = findBoardInBill(asJsonRecord(beforeData.bill), unit_group);
      const board_amount_before = beforeMatch.unit ? beforeMatch.unit.total : 0;

      let actionResult;
      if (action === 'return') {
        actionResult = await applyReturnBoardTx(tx, { booking_ref, unit_group, at, now });
      } else {
        if (!to_equipment_id) throw { status: 400, message: '缺少目標板子尺寸' };
        actionResult = await applySwapBoardTx(tx, {
          booking_ref,
          unit_group,
          to_equipment_id,
          boundary_at: at,
          now
        });
      }

      const afterData = await getBookingBill(booking_ref, db, nowDate);
      const afterBill = asJsonRecord(afterData.bill);
      const afterMatch = findBoardInBill(afterBill, unit_group);
      const afterPersons = Array.isArray(afterBill.persons)
        ? /** @type {Array<Record<string, unknown>>} */ (afterBill.persons)
        : [];
      const targetPersonNo = afterMatch.person?.person_no ?? beforeMatch.person?.person_no;
      const targetPerson = afterMatch.person
        || afterPersons.find((p) => Number(p.person_no) === Number(targetPersonNo));

      const previewResult = {
        board_amount_before,
        board_amount_after: afterMatch.unit ? afterMatch.unit.total : 0,
        person_total_after: targetPerson ? targetPerson.total : 0,
        at: actionResult.actionDt.toISOString(),
        board: afterMatch.unit
          ? {
              total: afterMatch.unit.total,
              gross: afterMatch.unit.gross,
              discount: afterMatch.unit.discount,
              H: afterMatch.unit.H
            }
          : null
      };

      throw { isPreviewRollback: true, previewResult };
    });
    return res.status(500).json({ error: '預覽試算失敗' });
  } catch (error) {
    const errRec = /** @type {{ isPreviewRollback?: boolean, previewResult?: Record<string, unknown>, status?: number, message?: string }} */ (
      error && typeof error === 'object' ? error : {}
    );
    if (errRec?.isPreviewRollback) {
      return res.json({ success: true, ...(errRec.previewResult || {}) });
    }
    console.error('[previewBoardChange] Error:', error);
    if (errRec?.status) return res.status(errRec.status).json({ error: errRec.message });
    return res.status(500).json({ error: '預覽試算失敗' });
  }
}

/**
 * Swap board size for an active rental unit_group.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export async function swapBoard(req, res) {
  const { booking_ref, unit_group } = req.params;
  const body = req.body || {};
  const to_equipment_id = String(body.to_equipment_id || '');
  const boundary_at = /** @type {string | Date | null | undefined} */ (body.boundary_at);
  const now = /** @type {string | Date | null | undefined} */ (body.now);
  const deviceInfo = getAdminDeviceInfo(req);
  const staffName = req.user?.name || '門市人員';
  const staffId = req.user?.id || null;

  try {
    const updatedBill = await prisma.$transaction(async (tx) => {
      const db = txAsDb(tx);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${booking_ref}))`;

      const { activeSeg, targetConfig } = await applySwapBoardTx(tx, {
        booking_ref,
        unit_group,
        to_equipment_id,
        boundary_at,
        now
      });

      await auditLog(tx, {
        booking_ref,
        event_type: 'amount_adjusted',
        category: 'amount',
        summary: `換板 ${activeSeg.equipment_name_snapshot} → ${targetConfig.name}`,
        reason: '更換智能板尺寸',
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo.device_id,
        device_label: deviceInfo.device_label
      });

      await refreshBillingCache(db, booking_ref);
      const billData = await getBookingBill(booking_ref, db);
      return billData.bill;
    });

    displayBus.floorChanged();
    return res.json({ success: true, bill: updatedBill, server_now: new Date().toISOString() });
  } catch (error) {
    console.error('[swapBoard] Error:', error);
    const sErr = asServiceError(error);
    if (sErr.status) return res.status(sErr.status).json({ error: sErr.message });
    return res.status(500).json({ error: '換板失敗' });
  }
}

/**
 * Return an active board rental unit_group.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export async function returnBoard(req, res) {
  const { booking_ref, unit_group } = req.params;
  const body = req.body || {};
  const at = /** @type {string | Date | null | undefined} */ (body.at);
  const now = /** @type {string | Date | null | undefined} */ (body.now);
  const deviceInfo = getAdminDeviceInfo(req);
  const staffName = req.user?.name || '門市人員';
  const staffId = req.user?.id || null;

  try {
    const updatedBill = await prisma.$transaction(async (tx) => {
      const db = txAsDb(tx);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${booking_ref}))`;

      const { activeSeg, actionDt } = await applyReturnBoardTx(tx, {
        booking_ref,
        unit_group,
        at,
        now
      });

      if (activeSeg?.added_after_payment) {
        await computeAfterPaymentBoardFee(tx, booking_ref, unit_group, actionDt, {
          staffName,
          staffId,
          deviceInfo
        });
      }

      await auditLog(tx, {
        booking_ref,
        event_type: 'amount_adjusted',
        category: 'amount',
        summary: `歸還 ${activeSeg.equipment_name_snapshot}`,
        reason: '提前歸還智能板',
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo.device_id,
        device_label: deviceInfo.device_label
      });

      await refreshBillingCache(db, booking_ref);
      const billData = await getBookingBill(booking_ref, db);
      return billData.bill;
    });

    displayBus.floorChanged();
    return res.json({ success: true, bill: updatedBill, server_now: new Date().toISOString() });
  } catch (error) {
    console.error('[returnBoard] Error:', error);
    const sErr = asServiceError(error);
    if (sErr.status) return res.status(sErr.status).json({ error: sErr.message });
    return res.status(500).json({ error: '歸還板子失敗' });
  }
}

/**
 * Reassign a board unit_group to another active BookingPerson in the group.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export async function reassignBoard(req, res) {
  const { booking_ref, unit_group } = req.params;
  const { person_no } = req.body || {};
  const staffName = req.user?.name || '門市人員';
  const staffId = req.user?.id || null;
  const deviceInfo = getAdminDeviceInfo(req);

  const pNo = Number(person_no);
  if (!Number.isInteger(pNo) || pNo <= 0) {
    return res.status(400).json({ error: '請指定正確的顧客編號' });
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${booking_ref}))`;

      const person = await tx.bookingPerson.findUnique({
        where: { booking_ref_person_no: { booking_ref, person_no: pNo } }
      });
      if (!person || person.status !== 'active') {
        throw { status: 404, message: `找不到第 ${pNo} 位，或這位已移除` };
      }

      const segCount = await tx.bookingEquipment.count({
        where: { booking_ref, unit_group }
      });
      if (segCount === 0) {
        throw { status: 404, message: '此智能板不屬於這筆預約' };
      }

      await tx.bookingEquipment.updateMany({
        where: { booking_ref, unit_group },
        data: { person_id: person.id }
      });

      await auditLog(tx, {
        booking_ref,
        event_type: 'board_reassigned',
        category: 'seating',
        summary: `智能板改給第 ${pNo} 位`,
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo?.device_id || null,
        device_label: deviceInfo?.device_label || null
      });

      await refreshBillingCache(txAsDb(tx), booking_ref);
    });

    displayBus.floorChanged();
    return res.json({ success: true, server_now: new Date().toISOString() });
  } catch (error) {
    console.error('[reassignBoard] Error:', error);
    const sErr = asServiceError(error);
    if (sErr.status) {
      return res.status(sErr.status).json({
        error: sErr.message,
        ...(sErr.code ? { code: sErr.code } : {})
      });
    }
    return res.status(500).json({ error: '指派板子失敗' });
  }
}
