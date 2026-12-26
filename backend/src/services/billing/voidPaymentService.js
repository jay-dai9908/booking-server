// @ts-check
import prisma from '../../prismaClient.js';
import { releasePromo } from '../promo/redemption.js';
import { log as auditLog } from '../audit/auditService.js';
import { restorePass } from './passTender.js';
import { getShiftLock, canVoidPayment } from './shiftLock.js';
import { recalcOrderPaid } from '../shop/shopPayment.js';
import { asJsonRecord, txAsDb } from '../booking/bookingHelpers.js';
import { refreshBillingCache } from './billDraftService.js';
import {
  reconcileAfterPaymentBoardsOnVoidTx,
  isSelfPrepayHoldPayment,
  reopenVerifiedPrepayIfUnsettled
} from './voidAndUnpaidHelpers.js';

/**
 * @typedef {import('./billCoreHelpers.js').ReqUser} ReqUser
 * @typedef {import('./billCoreHelpers.js').DeviceInfo} DeviceInfo
 */

/**
 * Void payment batch (spec 5.4 POST /payments/:id/void).
 * @param {number | string} paymentId
 * @param {string} reason
 * @param {ReqUser | null | undefined} staffUser
 * @param {DeviceInfo | null | undefined} deviceInfo
 */
export async function voidPayment(paymentId, reason, staffUser, deviceInfo) {
  const staffName = staffUser?.name || '門市人員';
  const staffId = staffUser?.id || null;

  if (!reason || !String(reason).trim()) {
    throw { status: 422, message: '作廢請填寫原因' };
  }

  return await prisma.$transaction(async (tx) => {
    const db = txAsDb(tx);
    const payment = await tx.payment.findUnique({
      where: { id: Number(paymentId) }
    });
    if (!payment) throw { status: 404, message: '找不到此筆收款' };
    if (payment.status === 'voided') throw { status: 400, message: '此收款已經作廢' };

    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${payment.booking_ref}))`;

    const connected = await tx.payment.findFirst({
      where: {
        related_payment_id: payment.id,
        status: 'valid'
      }
    });
    if (connected) {
      throw { status: 409, message: '請先作廢這筆的補收或退款' };
    }

    const batchPayments = await tx.payment.findMany({
      where: {
        booking_ref: payment.booking_ref,
        batch_no: payment.batch_no,
        status: 'valid'
      }
    });

    const now = new Date();
    const shiftLockAt = await getShiftLock(db, now);
    for (const bp of batchPayments) {
      if (!canVoidPayment(bp, { shiftLockAt, now })) {
        throw {
          status: 409,
          code: 'VOID_LOCKED',
          message: '這筆收款已跨日或已交班，請改用退款'
        };
      }
    }

    if (payment.source === 'pass_sale') {
      const passCode = payment.source_ref || payment.booking_ref;
      const userPass = await tx.userPass.findUnique({
        where: { pass_code: passCode }
      });
      if (userPass) {
        const logs = Array.isArray(userPass.usage_logs_json) ? userPass.usage_logs_json : [];
        const quotaChanged = userPass.total_quota != null && userPass.remaining_quota !== userPass.total_quota;
        if (logs.length > 0 || quotaChanged) {
          throw { status: 409, message: '這張卡已使用，請改用退款' };
        }
      }

      const nowVoidedAt = new Date();
      for (const bp of batchPayments) {
        await tx.payment.update({
          where: { id: bp.id },
          data: {
            status: 'voided',
            voided_at: nowVoidedAt,
            voided_by_name: staffName,
            void_reason: String(reason).trim()
          }
        });

        await auditLog(tx, {
          booking_ref: bp.booking_ref,
          event_type: 'payment_voided',
          category: 'void',
          summary: `作廢卡券販售 ${bp.payment_no}（${passCode}）· ${bp.method === 'cash' ? '現金' : bp.method} NT$${bp.amount}。原因「${reason}」`,
          amount: bp.amount,
          payment_id: bp.id,
          reason,
          staff_name: staffName,
          staff_id: staffId,
          device_id: deviceInfo?.device_id,
          device_label: deviceInfo?.device_label
        });
      }

      if (userPass && userPass.status !== 'REVOKED') {
        await tx.userPass.update({
          where: { id: userPass.id },
          data: {
            status: 'REVOKED',
            payment_status: 'voided'
          }
        });
      }

      return { voided_count: batchPayments.length, voided_source: 'pass_sale' };
    }

    if (payment.source === 'shop') {
      const orderRef = payment.source_ref || payment.booking_ref;
      const nowVoidedAt = new Date();
      for (const bp of batchPayments) {
        await tx.payment.update({
          where: { id: bp.id },
          data: {
            status: 'voided',
            voided_at: nowVoidedAt,
            voided_by_name: staffName,
            void_reason: String(reason).trim()
          }
        });

        await auditLog(tx, {
          booking_ref: bp.booking_ref,
          event_type: 'payment_voided',
          category: 'void',
          summary: `作廢商城收款 ${bp.payment_no}（${orderRef}）· ${bp.method === 'cash' ? '現金' : bp.method} NT$${bp.amount}。原因「${reason}」`,
          amount: bp.amount,
          payment_id: bp.id,
          reason,
          staff_name: staffName,
          staff_id: staffId,
          device_id: deviceInfo?.device_id,
          device_label: deviceInfo?.device_label
        });
      }

      const shopOrder = await tx.productOrder.findUnique({ where: { order_ref: orderRef } });
      const updatedOrder = shopOrder ? await recalcOrderPaid(tx, shopOrder.id) : null;
      return { voided_count: batchPayments.length, voided_source: 'shop', order: updatedOrder };
    }

    const nonRefundBatch = batchPayments.filter((bp) => bp.kind !== 'refund');
    if (nonRefundBatch.length > 0) {
      const activeCashRefunds = await tx.payment.findMany({
        where: {
          booking_ref: payment.booking_ref,
          status: 'valid',
          kind: 'refund',
          method: { not: 'pass' }
        }
      });
      /** @type {Set<number>} */
      const coveredPersons = new Set();
      for (const bp of nonRefundBatch) {
        if (Array.isArray(bp.person_nos)) {
          for (const pno of bp.person_nos) coveredPersons.add(Number(pno));
        }
      }
      for (const pno of coveredPersons) {
        const hasCashRefund = activeCashRefunds.some(
          (r) => Array.isArray(r.person_nos) && r.person_nos.includes(pno)
        );
        if (hasCashRefund) {
          throw { status: 409, message: `第 ${pno} 位有退款紀錄，請先作廢退款` };
        }
      }
    }

    const bookingPrepay = await tx.bookingPrepay.findUnique({
      where: { booking_ref: payment.booking_ref }
    });

    const nowVoidedAt = new Date();
    for (const bp of batchPayments) {
      await tx.payment.update({
        where: { id: bp.id },
        data: {
          status: 'voided',
          voided_at: nowVoidedAt,
          voided_by_name: staffName,
          void_reason: String(reason).trim()
        }
      });

      if (bp.method === 'pass' && bp.pass_json && Array.isArray(bp.pass_json) && !isSelfPrepayHoldPayment(bp, bookingPrepay)) {
        for (const rawPj of bp.pass_json) {
          const pj = asJsonRecord(rawPj);
          if (pj.user_pass_id) {
            await restorePass(tx, {
              user_pass_id: Number(pj.user_pass_id),
              units: Number(pj.units || 1),
              booking_ref: bp.booking_ref,
              payment_no: bp.payment_no,
              person_no: Number(pj.person_no),
              staff_name: staffName
            });
            await auditLog(tx, {
              booking_ref: bp.booking_ref,
              event_type: 'pass_restored',
              category: 'pass',
              summary: `卡券退回 · ${String(pj.plan_name || '卡券')} · ${Number(pj.units || 1)} 單位`,
              payment_id: bp.id,
              staff_name: staffName,
              staff_id: staffId,
              device_id: deviceInfo?.device_id,
              device_label: deviceInfo?.device_label
            });
          }
        }
      }

      await auditLog(tx, {
        booking_ref: bp.booking_ref,
        event_type: 'payment_voided',
        category: 'void',
        summary: `作廢 ${bp.payment_no} · ${bp.method === 'cash' ? '現金' : bp.method} NT$${bp.amount}。原因「${reason}」`,
        amount: bp.amount,
        payment_id: bp.id,
        reason,
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo?.device_id,
        device_label: deviceInfo?.device_label
      });
    }

    const remainingValid = await tx.payment.count({
      where: { booking_ref: payment.booking_ref, status: 'valid' }
    });
    if (remainingValid === 0) {
      await releasePromo(tx, {
        booking_ref: payment.booking_ref,
        reason: 'payment_voided',
        channels: ['pos']
      });
    }

    await reconcileAfterPaymentBoardsOnVoidTx(tx, payment.booking_ref, staffName, staffId, deviceInfo);
    const { bill, status } = await refreshBillingCache(tx, payment.booking_ref);
    await reopenVerifiedPrepayIfUnsettled(tx, {
      booking_ref: payment.booking_ref,
      reason,
      staffName,
      staffId,
      deviceInfo,
      statusAfter: status
    });
    return { voided_count: batchPayments.length, bill, status };
  });
}
