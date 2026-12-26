// @ts-check
import prisma from '../../prismaClient.js';
import { log as auditLog } from '../audit/auditService.js';
import { getAdminDeviceInfo } from '../../utils/deviceParser.js';
import { toTaipeiDateString } from '../../../../shared/time.js';
import { cancelBooking, sendAutoCancelNotification } from './cancelService.js';

/**
 * @typedef {import('./bookingHelpers.js').ApiRequest} ApiRequest
 * @typedef {import('./bookingHelpers.js').ApiResponse} ApiResponse
 */

/**
 * Core reservation cancellation handler shared between customer and admin endpoints.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 * @param {{ actor: 'customer' | 'admin' }} opts
 */
async function cancelReservationCore(req, res, { actor }) {
  const isAdmin = actor === 'admin';
  const booking_ref = isAdmin ? req.params.booking_ref : req.params.id;
  const userId = req.user?.id;
  const body = req.body || {};
  const confirmPaidCancel = isAdmin ? Boolean(body.confirmPaidCancel || req.query?.confirmPaidCancel === 'true') : false;
  const confirmNoTransfer = Boolean(body.confirm_no_transfer);
  const operatorName = isAdmin ? (req.user?.name || '管理員') : 'customer';

  try {
    const txResult = await prisma.$transaction((tx) =>
      cancelBooking(tx, {
        booking_ref,
        actor,
        userId,
        operatorName,
        isAdmin,
        confirmPaidCancel,
        confirmNoTransfer,
        suppressAutoNotify: false
      })
    );

    if (txResult.errorStatus) {
      return res.status(txResult.errorStatus).json(txResult.errorBody);
    }

    const updated = txResult.cancelledRes;
    const reservations = txResult.reservations;

    res.json({ message: '預約已成功取消', count: updated.count });

    if (!txResult.suppressAutoNotify) {
      sendAutoCancelNotification(reservations, { booking_ref, isAdmin });
    }
    return undefined;
  } catch (error) {
    console.error('Error cancelling reservation:', error);
    return res.status(500).json({ error: 'Failed to cancel reservation' });
  }
}

/** @param {ApiRequest} req @param {ApiResponse} res */
export const cancelReservation = (req, res) => cancelReservationCore(req, res, { actor: 'customer' });

/** @param {ApiRequest} req @param {ApiResponse} res */
export const adminCancelReservation = (req, res) => cancelReservationCore(req, res, { actor: 'admin' });

/**
 * Archive a cancelled reservation record.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export const archiveReservationRecord = async (req, res) => {
  const { id: booking_ref } = req.params;
  const staffName = req.user?.name || '管理員';
  const staffId = req.user?.id || null;
  const deviceInfo = getAdminDeviceInfo(req);

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const reservations = await tx.reservation.findMany({
        where: { booking_ref },
        include: { session: true }
      });
      if (reservations.length === 0) {
        return { notFound: true };
      }
      if (reservations.some((r) => r.status !== 'cancelled')) {
        return { notCancelled: true };
      }
      if (reservations.every((r) => Boolean(r.archived_at))) {
        return { alreadyArchived: true, count: reservations.length };
      }

      const now = new Date();
      const updated = await tx.reservation.updateMany({
        where: { booking_ref },
        data: {
          archived_at: now,
          archived_by: staffName
        }
      });

      const first = reservations[0];
      const dateStr = first.session ? toTaipeiDateString(first.session.session_date) : null;
      await auditLog(tx, {
        booking_ref,
        event_type: 'reservation_archived',
        category: 'status',
        target_type: 'reservation',
        target_ref: booking_ref,
        summary: `封存已取消預約 ${booking_ref}${dateStr ? `（${dateStr}）` : ''}`,
        after_json: {
          archived_at: now.toISOString(),
          archived_by: staffName,
          session_date: dateStr,
          pax: first.pax,
          user_id: first.user_id
        },
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo.device_id,
        device_label: deviceInfo.device_label
      });

      return { count: updated.count };
    });

    if (outcome.notFound) {
      return res.status(404).json({ error: 'Reservation not found' });
    }
    if (outcome.notCancelled) {
      return res.status(409).json({ error: '只有已取消的預約可以封存' });
    }

    return res.json({ message: '預約紀錄已封存', count: outcome.count });
  } catch (error) {
    console.error('Error archiving reservation record:', error);
    return res.status(500).json({ error: 'Failed to archive reservation record' });
  }
};

/**
 * Permanently delete a cancelled reservation with zero payments or prepays.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export const deleteReservationRecord = async (req, res) => {
  const { id: booking_ref } = req.params;
  const staffName = req.user?.name || '管理員';
  const staffId = req.user?.id || null;
  const deviceInfo = getAdminDeviceInfo(req);

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const reservations = await tx.reservation.findMany({
        where: { booking_ref },
        include: { session: true },
        orderBy: { id: 'asc' }
      });

      if (reservations.length === 0) {
        return { notFound: true };
      }

      if (reservations.some((r) => r.status !== 'cancelled')) {
        return { notCancelled: true };
      }

      const [paymentCount, prepayCount] = await Promise.all([
        tx.payment.count({ where: { booking_ref } }),
        tx.bookingPrepay.count({ where: { booking_ref } })
      ]);

      if (paymentCount > 0 || prepayCount > 0) {
        return { hasPayments: true };
      }

      const first = reservations[0];
      const dateStr = first.session ? toTaipeiDateString(first.session.session_date) : null;
      const sessionSlots = reservations
        .filter((r) => r.session)
        .map((r) => `${r.session.start_time}-${r.session.end_time}`)
        .sort();

      await tx.bookingEquipment.deleteMany({ where: { booking_ref } });
      await tx.bookingPerson.deleteMany({ where: { booking_ref } });
      const deleted = await tx.reservation.deleteMany({ where: { booking_ref } });

      await auditLog(tx, {
        booking_ref,
        event_type: 'reservation_deleted',
        category: 'status',
        target_type: 'reservation',
        target_ref: booking_ref,
        summary: `永久刪除無收款預約紀錄 ${booking_ref}${dateStr ? `（${dateStr}）` : ''}`,
        before_json: {
          booking_ref,
          session_date: dateStr,
          sessions: sessionSlots,
          pax: first.pax,
          user_id: first.user_id
        },
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo.device_id,
        device_label: deviceInfo.device_label
      });

      return { count: deleted.count };
    });

    if (outcome.notFound) {
      return res.status(404).json({ error: 'Reservation not found' });
    }
    if (outcome.notCancelled) {
      return res.status(400).json({ error: 'Only cancelled reservations can be permanently deleted' });
    }
    if (outcome.hasPayments) {
      return res.status(409).json({ error: '有收款紀錄，只能封存' });
    }

    return res.json({ message: 'Reservation record deleted permanently', count: outcome.count });
  } catch (error) {
    console.error('Error deleting reservation record:', error);
    return res.status(500).json({ error: 'Failed to delete reservation record' });
  }
};
