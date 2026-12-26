// @ts-check
import prisma from '../../prismaClient.js';
import {
  sendBookingConfirmationNotification,
  sendSelfServiceTransferPendingNotification
} from '../../utils/lineMessaging.js';
import { sendBookingReminderOnce } from '../line/reminderService.js';
import { formatSessionsToTimeRange } from './pricingService.js';
import { asServiceError } from './bookingHelpers.js';

/**
 * @typedef {import('./bookingHelpers.js').ApiResponse} ApiResponse
 */

/**
 * Dispatch asynchronous LINE confirmation / self-service prepay pending notification after response is sent.
 * Never rejects or throws into caller.
 * @param {{
 *   userId: number,
 *   parsedPax: number,
 *   body: Record<string, unknown>,
 *   result: Record<string, unknown>
 * }} params
 * @returns {Promise<void>}
 */
export async function dispatchCustomerBookingNotificationsAsync({ userId, parsedPax, body, result }) {
  try {
    const globalSetting = await prisma.globalSetting.findUnique({
      where: { id: 1 },
      select: { line_auto_notify_booking: true }
    });
    const prepayObj = /** @type {{ status?: string, amount_due?: number, deadline_at?: Date | string | null } | undefined} */ (
      result.prepay
    );
    if (globalSetting?.line_auto_notify_booking) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, line_user_id: true }
      });
      if (user?.line_user_id && !user.line_user_id.startsWith('manual_')) {
        const reqSessions = /** @type {Array<{ session_date?: Date, start_time?: string, end_time?: string }>} */ (
          result.requested_sessions || []
        );
        const firstSession = reqSessions[0];
        const timeRange = formatSessionsToTimeRange(reqSessions);

        if (result.is_self_service && prepayObj?.status === 'pending_payment') {
          await sendSelfServiceTransferPendingNotification(
            {
              booking_ref: result.booking_ref,
              session_date: firstSession?.session_date,
              time_range: timeRange,
              amount_due: prepayObj.amount_due,
              deadline_at: prepayObj.deadline_at
            },
            user
          );
          return;
        }

        const equipments = /** @type {Array<{ equipment_id: string, quantity?: unknown }> | undefined} */ (
          body.equipments
        );
        let equipmentSummary = '';
        if (Array.isArray(equipments) && equipments.length > 0) {
          const eqConfigs = await prisma.equipmentConfig.findMany({
            where: { id: { in: equipments.map((e) => e.equipment_id) } },
            select: { id: true, name: true }
          });
          const eqMap = Object.fromEntries(eqConfigs.map((c) => [c.id, c.name]));
          /** @type {Record<string, number>} */
          const qtyByEq = {};
          for (const e of equipments) {
            const q = parseInt(String(e.quantity), 10) || 0;
            if (q > 0) {
              qtyByEq[e.equipment_id] = (qtyByEq[e.equipment_id] || 0) + q;
            }
          }
          equipmentSummary = Object.entries(qtyByEq)
            .map(([eqId, qty]) => `${eqMap[eqId] || eqId}×${qty}`)
            .join(' + ');
        }

        await sendBookingConfirmationNotification(
          {
            booking_ref: result.booking_ref,
            session_date: firstSession?.session_date,
            time_range: timeRange,
            pax: parsedPax,
            equipment_summary: equipmentSummary,
            total_amount: result.total_amount
          },
          user
        );
      }
    }
    if (!(result.is_self_service && prepayObj?.status === 'pending_payment')) {
      await sendBookingReminderOnce(prisma, String(result.booking_ref)).catch((remErr) => {
        console.warn('[createReservation] Immediate 24h reminder check failed:', remErr.message);
      });
    }
  } catch (notifyErr) {
    console.warn('[createReservation] Auto LINE booking notification failed:', asServiceError(notifyErr).message);
  }
}

/**
 * Map domain/service errors thrown during customer reservation creation to HTTP responses.
 * @param {ApiResponse} res
 * @param {unknown} error
 */
export function sendCustomerCreateReservationError(res, error) {
  console.error('Reservation error:', error);
  const sErr = asServiceError(error);
  if (sErr.isPrepayError) {
    return res.status(sErr.status || 400).json({
      error: sErr.message,
      code: sErr.code,
      ...(sErr.quote ? { quote: sErr.quote } : {})
    });
  }
  if (sErr.isBusinessError) {
    return res.status(sErr.status || 409).json({
      error: sErr.message,
      code: sErr.code || 'POOL_HOLD_LIMIT'
    });
  }
  if (sErr.status) {
    return res.status(sErr.status).json({
      error: sErr.message,
      ...(sErr.code ? { code: sErr.code } : {}),
      ...(sErr.limit !== undefined ? { limit: sErr.limit } : {}),
      ...(sErr.split_kind !== undefined ? { split_kind: sErr.split_kind } : {}),
      ...(sErr.pax !== undefined ? { pax: sErr.pax } : {}),
      ...(sErr.is_self_service !== undefined ? { is_self_service: sErr.is_self_service } : {}),
      ...(sErr.closed_note !== undefined ? { closed_note: sErr.closed_note } : {})
    });
  }
  const msg = sErr.message || '';
  if (msg.startsWith('EQUIPMENT_WINDOW_INVALID:')) {
    return res.status(400).json({ error: msg.replace('EQUIPMENT_WINDOW_INVALID:', '') });
  }
  if (msg === 'CROSS_DATE_SESSIONS') {
    return res.status(400).json({ error: '一筆預約只能包含同一天的時段' });
  }
  if (msg === 'BLACKLISTED_USER') {
    return res.status(403).json({ error: '您的帳號目前無法使用線上預約服務，請直接聯繫門市人員。' });
  }
  if (msg.startsWith('EQUIPMENT_OUT_OF_STOCK:')) {
    return res.status(409).json({ error: msg.replace('EQUIPMENT_OUT_OF_STOCK:', '') });
  }
  if (msg.startsWith('EQUIPMENT_UNAVAILABLE:')) {
    return res.status(400).json({ error: msg.replace('EQUIPMENT_UNAVAILABLE:', '') });
  }
  if (msg === 'EQUIPMENT_EXCEED_PAX') {
    return res.status(400).json({ error: '預約之智能板總數不得超過同行人數上限。' });
  }
  if (msg.startsWith('PROMO_ERROR:')) {
    return res.status(400).json({ error: msg.replace('PROMO_ERROR:', ''), code: 'PROMO_ERROR' });
  }
  if (msg === 'SOME_SESSIONS_NOT_FOUND') {
    return res.status(404).json({ error: '找不到選擇的時段，請重新整理後再試', code: 'SESSION_NOT_FOUND' });
  }
  if (msg === 'INSUFFICIENT_CAPACITY') {
    return res.status(409).json({ error: '該時段已額滿或剩餘人數不足，請選擇其他時段。', code: 'INSUFFICIENT_CAPACITY' });
  }
  if (msg === 'SPLIT_REQUIRED') {
    return res.status(409).json({ error: '連續座位不足，同行者將被拆散。是否確認預約？', code: 'SPLIT_REQUIRED' });
  }
  return res.status(500).json({ error: '建立預約失敗，請稍後再試', code: 'CREATE_FAILED' });
}
