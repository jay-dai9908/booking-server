// @ts-check
import prisma from '../../prismaClient.js';
import { syncWalkInSeatHolds } from '../seating/layoutService.js';
import { log as auditLog } from '../audit/auditService.js';
import { markUnpaid, collectPayment, saveDraft, getBookingBill, refreshBillingCache } from '../billing/billService.js';
import { getAdminDeviceInfo } from '../../utils/deviceParser.js';
import { toTaipeiDateString } from '../../../../shared/time.js';
import displayBus from '../display/displayBus.js';
import { asJsonRecord, asServiceError, isTestEnv, txAsDb } from './bookingHelpers.js';

export {
  cancelReservation,
  adminCancelReservation,
  archiveReservationRecord,
  deleteReservationRecord
} from './reservationCancelArchiveService.js';
export { extendReservation } from './reservationExtendService.js';

/**
 * @typedef {import('./bookingHelpers.js').ApiRequest} ApiRequest
 * @typedef {import('./bookingHelpers.js').ApiResponse} ApiResponse
 */

/**
 * Update reservation attendance (checked_in, no_show, or revert to pending/null).
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export const updateAttendance = async (req, res) => {
  const { id: booking_ref } = req.params;
  const body = req.body || {};
  const attendance = body.attendance === undefined ? undefined : (body.attendance === null ? null : String(body.attendance));
  const staffName = req.user?.name || '門市人員';
  const staffId = req.user?.id || null;
  const deviceInfo = getAdminDeviceInfo(req);
  const testNowRaw = isTestEnv() ? (body.now || req.query?.now) : null;
  const now = testNowRaw ? new Date(String(testNowRaw)) : new Date();

  try {
    if (attendance === null || attendance === '') {
      const result = await prisma.$transaction(async (tx) => {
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
        const prevAttendance = firstRes.attendance;
        if (prevAttendance !== 'checked_in' && prevAttendance !== 'no_show') {
          throw { status: 409, code: 'INVALID_ATTENDANCE_TRANSITION', message: '這筆預約目前不能改回未報到' };
        }

        const bookingDateStr = toTaipeiDateString(firstRes.session.session_date);
        const todayStr = toTaipeiDateString(now);
        if (bookingDateStr !== todayStr) {
          throw { status: 409, code: 'NOT_TODAY', message: '只能處理今天的預約' };
        }

        const payment = await tx.payment.findFirst({
          where: { booking_ref, status: 'valid' }
        });
        if (payment) {
          throw { status: 409, code: 'HAS_VALID_PAYMENT', message: '已有收款，不能取消報到' };
        }

        const equips = await tx.bookingEquipment.findMany({
          where: { booking_ref },
          select: { unit_group: true }
        });
        const unitGroups = /** @type {string[]} */ ([...new Set(equips.map((e) => e.unit_group).filter(Boolean))]);
        if (unitGroups.length > 0) {
          await tx.boardPause.updateMany({
            where: {
              unit_group: { in: unitGroups },
              source: 'person',
              ended_at: null
            },
            data: { ended_at: now }
          });
        }

        await tx.bookingEquipment.updateMany({
          where: { booking_ref },
          data: { person_id: null }
        });

        await tx.bookingPerson.deleteMany({
          where: { booking_ref }
        });

        const updated = await tx.reservation.updateMany({
          where: { booking_ref, status: { not: 'cancelled' } },
          data: {
            attendance: null,
            checked_in_at: null,
            checked_in_by: null,
            seat_source: 'auto'
          }
        });

        await auditLog(tx, {
          booking_ref,
          event_type: prevAttendance === 'no_show' ? 'no_show_reverted' : 'check_in_cancelled',
          category: 'seating',
          summary: prevAttendance === 'no_show' ? '未到還原為未報到' : '取消報到並清除板子人員指派',
          before_json: { attendance: prevAttendance },
          after_json: { attendance: null },
          staff_name: staffName,
          staff_id: staffId,
          device_id: deviceInfo?.device_id || null,
          device_label: deviceInfo?.device_label || null
        });

        await refreshBillingCache(txAsDb(tx), booking_ref);
        await syncWalkInSeatHolds(txAsDb(tx), booking_ref, now);
        return { count: updated.count };
      });

      displayBus.floorChanged();
      return res.json({ message: '報到已取消', count: result.count, attendance: null });
    }

    if (attendance === 'no_show') {
      const result = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${booking_ref}))`;

        const reservations = await tx.reservation.findMany({
          where: { booking_ref, status: { not: 'cancelled' } }
        });
        if (!reservations.length) {
          throw { status: 404, message: '找不到此筆預約' };
        }

        const currentAttendance = reservations[0].attendance;
        if (currentAttendance !== null && currentAttendance !== '' && currentAttendance !== 'pending') {
          throw { status: 409, code: 'INVALID_ATTENDANCE_TRANSITION', message: '只有未報到的預約才能標記未到' };
        }

        const updated = await tx.reservation.updateMany({
          where: { booking_ref, status: { not: 'cancelled' } },
          data: { attendance: 'no_show', checked_in_at: null }
        });
        return { count: updated.count };
      });

      displayBus.floorChanged();
      return res.json({
        message: 'Attendance updated successfully',
        count: result.count,
        attendance: 'no_show',
        checked_in_at: null
      });
    }

    /** @type {{ attendance?: string, checked_in_at: Date | null, checked_in_by?: string }} */
    const dataToUpdate = { attendance, checked_in_at: null };
    if (attendance === 'checked_in') {
      dataToUpdate.checked_in_at = now;
      dataToUpdate.checked_in_by = staffName;
    }

    const updated = await prisma.reservation.updateMany({
      where: { booking_ref, status: { not: 'cancelled' } },
      data: dataToUpdate
    });

    if (updated.count === 0) {
      return res.status(404).json({ error: 'Reservation not found' });
    }

    displayBus.floorChanged();
    return res.json({
      message: 'Attendance updated successfully',
      count: updated.count,
      attendance,
      checked_in_at: dataToUpdate.checked_in_at
    });
  } catch (error) {
    console.error('Error updating attendance:', error);
    const sErr = asServiceError(error);
    if (sErr.status) {
      return res.status(sErr.status).json({
        error: sErr.message,
        ...(sErr.code ? { code: sErr.code } : {}),
        ...(sErr.limit !== undefined ? { limit: sErr.limit } : {}),
        ...(sErr.closed_note !== undefined ? { closed_note: sErr.closed_note } : {})
      });
    }
    return res.status(500).json({ error: 'Failed to update attendance' });
  }
};

/**
 * Legacy payment status toggle endpoint delegating to billService.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export const updatePaymentStatus = async (req, res) => {
  const { booking_ref } = req.params;
  const body = req.body || {};
  const { is_paid, reason, payment_method } = body;
  const deviceInfo = getAdminDeviceInfo(req);

  if (typeof is_paid !== 'boolean') {
    return res.status(400).json({ error: 'Invalid payment status' });
  }

  try {
    if (!is_paid) {
      const result = await markUnpaid(booking_ref, reason ? String(reason) : '未填原因（舊版畫面）', req.user, deviceInfo);
      return res.json({ message: 'Payment status updated successfully', is_paid: false, ...result });
    }
    const billData = await getBookingBill(booking_ref);
    const persons = Array.isArray(billData.bill?.persons) ? billData.bill.persons : [];
    const unpaidPersonNos = persons
      .filter((/** @type {Record<string, unknown>} */ p) => !p.is_paid && !p.paid && !p.is_frozen && p.status !== 'removed')
      .map((/** @type {Record<string, unknown>} */ p) => Number(p.person_no));

    if (unpaidPersonNos.length === 0) {
      return res.json({ message: '所有顧客皆已完成付款', is_paid: true });
    }

    const result = await collectPayment(
      booking_ref,
      {
        person_nos: unpaidPersonNos,
        method: payment_method ? String(payment_method) : 'cash',
        note: reason ? String(reason) : '舊版收款更新'
      },
      req.user,
      deviceInfo
    );
    return res.json({ message: 'Payment status updated successfully', is_paid: true, ...result });
  } catch (error) {
    console.error('Error updating payment status:', error);
    const sErr = asServiceError(error);
    if (sErr.status) return res.status(sErr.status).json({ error: sErr.message });
    return res.status(500).json({ error: 'Failed to update payment status' });
  }
};

/**
 * Manual total_override endpoint delegating to saveDraft.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export const updateAmount = async (req, res) => {
  const { booking_ref } = req.params;
  const body = req.body || {};
  const { total_amount, reason, expected_rev, base_rev } = body;
  const deviceInfo = getAdminDeviceInfo(req);

  if (total_amount === undefined || isNaN(parseInt(String(total_amount), 10))) {
    return res.status(400).json({ error: 'Valid total_amount is required' });
  }

  const parsedAmount = parseInt(String(total_amount), 10);
  const callerBaseRev = expected_rev !== undefined ? expected_rev : base_rev;

  try {
    const newBill = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${booking_ref}))`;
      const db = txAsDb(tx);
      const billData = await getBookingBill(booking_ref, db);
      if (billData.status.code === 'paid' || billData.status.code === 'waived') {
        throw { status: 409, message: '已結清的訂單請用補收或退款' };
      }

      const draft = { ...asJsonRecord(billData.draft) };
      draft.total_override = {
        amount: parsedAmount,
        reason: reason ? String(reason).trim() : '金額手動調整'
      };

      const targetBaseRev = callerBaseRev !== undefined && callerBaseRev !== null
        ? Number(callerBaseRev)
        : Number(draft.rev || 0);

      return await saveDraft(
        booking_ref,
        targetBaseRev,
        draft,
        req.user?.name || '管理員',
        req.user?.id || null,
        deviceInfo,
        db
      );
    });

    return res.json({ message: 'Amount updated successfully', total_amount: parsedAmount, bill: newBill });
  } catch (error) {
    console.error('Error updating amount:', error);
    const sErr = /** @type {Record<string, unknown> & { status?: number, message?: string, code?: string, rev?: unknown, current_draft?: unknown }} */ (
      asServiceError(error)
    );
    if (sErr.status) {
      return res.status(sErr.status).json({
        error: sErr.message,
        ...(sErr.code ? { code: sErr.code } : {}),
        ...(sErr.rev !== undefined ? { rev: sErr.rev } : {}),
        ...(sErr.current_draft ? { current_draft: sErr.current_draft } : {})
      });
    }
    return res.status(500).json({ error: 'Failed to update amount' });
  }
};

/**
 * Shared notes updater for customer and admin endpoints.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 * @param {{ actor: 'customer' | 'admin' }} opts
 */
async function updateReservationNotesCore(req, res, { actor }) {
  const { booking_ref } = req.params;
  const body = req.body || {};
  const { customer_note, admin_note } = body;
  const userId = req.user?.id;
  const isStaff = actor === 'admin';

  try {
    const reservations = await prisma.reservation.findMany({
      where: { booking_ref }
    });

    if (reservations.length === 0) {
      return res.status(404).json({ error: '找不到該筆預約訂單' });
    }

    if (!isStaff && reservations[0].user_id !== userId) {
      return res.status(403).json({ error: '無權限修改此預約備註' });
    }

    /** @type {{ customer_note?: string | null, admin_note?: string | null }} */
    const dataToUpdate = {};
    if (customer_note !== undefined) {
      dataToUpdate.customer_note = customer_note ? String(customer_note).trim() : null;
    }
    if (isStaff && admin_note !== undefined) {
      dataToUpdate.admin_note = admin_note ? String(admin_note).trim() : null;
    }

    await prisma.reservation.updateMany({
      where: { booking_ref },
      data: dataToUpdate
    });

    /** @type {Record<string, unknown>} */
    const responseData = {
      message: '備註已更新！',
      customer_note: dataToUpdate.customer_note !== undefined ? dataToUpdate.customer_note : reservations[0].customer_note
    };
    if (isStaff) {
      responseData.admin_note = dataToUpdate.admin_note !== undefined ? dataToUpdate.admin_note : reservations[0].admin_note;
    }

    return res.json(responseData);
  } catch (error) {
    console.error('Error updating reservation notes:', error);
    return res.status(500).json({ error: '更新備註失敗' });
  }
}

/** @param {ApiRequest} req @param {ApiResponse} res */
export const updateReservationNotes = (req, res) => updateReservationNotesCore(req, res, { actor: 'customer' });

/** @param {ApiRequest} req @param {ApiResponse} res */
export const adminUpdateReservationNotes = (req, res) => updateReservationNotesCore(req, res, { actor: 'admin' });
