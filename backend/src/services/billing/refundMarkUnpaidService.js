// @ts-check
import prisma from '../../prismaClient.js';
import { calculatePersonRefundInfo } from '../../../../shared/billing.js';
import { releasePromo } from '../promo/redemption.js';
import { log as auditLog } from '../audit/auditService.js';
import { restorePass } from './passTender.js';
import { getShiftLock, canVoidPayment } from './shiftLock.js';
import { queuePrintJob } from '../print/printService.js';
import { asJsonRecord, txAsDb } from '../booking/bookingHelpers.js';
import {
  resolveConfiguredPaymentMethodKey,
  resolveBillingDate,
  nextSerialNo
} from './billCoreHelpers.js';
import { getBookingBill, refreshBillingCache } from './billDraftService.js';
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
 * Record refund (spec 5.4 POST /refund).
 * @param {string} booking_ref
 * @param {Record<string, unknown>} payload
 * @param {ReqUser | null | undefined} staffUser
 * @param {DeviceInfo | null | undefined} deviceInfo
 */
export async function refundPayment(booking_ref, payload, staffUser, deviceInfo) {
  const staffName = staffUser?.name || '門市人員';
  const staffId = staffUser?.id || null;
  const client_batch_id = payload.client_batch_id ? String(payload.client_batch_id) : undefined;
  const person_no = payload.person_no;
  const amount = payload.amount;
  const method = payload.method ? String(payload.method) : 'cash';
  const reason = payload.reason;
  const note = payload.note ? String(payload.note) : '';
  const payment_id = payload.payment_id;
  const pNo = Number(person_no);
  const refundAmt = Math.round(Number(amount));

  if (!reason || !String(reason).trim()) {
    throw { status: 422, message: '退款請填寫原因' };
  }
  if (method === 'pass') {
    if (!payment_id) {
      throw { status: 422, message: '卡券退回必須指定要退回的卡券收款紀錄' };
    }
  } else if (!(refundAmt > 0)) {
    throw { status: 400, message: '退款金額必須大於 0' };
  }

  return await prisma.$transaction(async (tx) => {
    const db = txAsDb(tx);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${booking_ref}))`;

    if (client_batch_id) {
      const existing = await tx.payment.findFirst({
        where: { client_batch_id }
      });
      if (existing) {
        const { bill, status } = await getBookingBill(booking_ref, tx);
        return { payment: existing, bill, status, print_jobs: [] };
      }
    }

    const priorPayments = await tx.payment.findMany({
      where: {
        booking_ref,
        status: 'valid'
      }
    });

    let effectiveRefundAmt = refundAmt;
    /** @type {number | null} */
    let relatedPaymentId = null;
    /** @type {{ user_pass_id: number, plan_name: string, units: number, orig_payment_no: string } | null} */
    let passRestoreTarget = null;
    /** @type {Record<string, unknown>} */
    let extraBreakdown = {};

    if (method === 'pass') {
      const targetPassPay = priorPayments.find(
        (p) => p.id === Number(payment_id) && p.kind === 'charge' && p.method === 'pass'
      );
      if (!targetPassPay || !Array.isArray(targetPassPay.person_nos) || !targetPassPay.person_nos.includes(pNo)) {
        throw { status: 422, message: '找不到該位顧客的有效卡券收款紀錄' };
      }

      const passArr = Array.isArray(targetPassPay.pass_json) ? targetPassPay.pass_json : [];
      const rawPj = passArr.find((x) => Number(asJsonRecord(x).person_no) === pNo) || passArr[0];
      const pj = rawPj ? asJsonRecord(rawPj) : null;
      if (!pj || !pj.user_pass_id) {
        throw { status: 422, message: '該筆收款紀錄缺少卡券明細' };
      }

      const origUnits = Math.max(1, Number(pj.units || 1));
      const origValue = Number(pj.value ?? targetPassPay.amount) || 0;
      const alreadyRefundedUnits = priorPayments
        .filter((r) => r.kind === 'refund' && r.method === 'pass' && r.related_payment_id === targetPassPay.id)
        .reduce((s, r) => s + (Number(asJsonRecord(r.breakdown_json).restored_units ?? origUnits) || 0), 0);
      const remainingUnits = Math.max(0, origUnits - alreadyRefundedUnits);

      if (remainingUnits <= 0) {
        throw { status: 409, message: '這筆卡券已經退回過' };
      }

      effectiveRefundAmt = Math.round((origValue * remainingUnits) / origUnits);
      relatedPaymentId = targetPassPay.id;
      passRestoreTarget = {
        user_pass_id: Number(pj.user_pass_id),
        plan_name: String(pj.plan_name || ''),
        units: remainingUnits,
        orig_payment_no: targetPassPay.payment_no
      };
      extraBreakdown = {
        restored_units: remainingUnits,
        orig_units: origUnits,
        user_pass_id: pj.user_pass_id
      };
    } else {
      /** @param {typeof priorPayments[number]} p */
      const cashEligible = (p) =>
        p.status === 'valid' &&
        p.method !== 'pass' &&
        (p.kind === 'charge' || p.kind === 'supplement') &&
        Array.isArray(p.person_nos) &&
        p.person_nos.includes(pNo);

      if (payment_id !== undefined && payment_id !== null && payment_id !== '') {
        const targetCashPay = priorPayments.find((p) => p.id === Number(payment_id) && cashEligible(p));
        if (!targetCashPay) {
          throw { status: 422, message: '找不到該位顧客的有效收款紀錄' };
        }
        relatedPaymentId = targetCashPay.id;
      } else {
        const latestCashPay = [...priorPayments].reverse().find(cashEligible);
        relatedPaymentId = latestCashPay?.id || null;
      }

      const refundInfo = calculatePersonRefundInfo(priorPayments, pNo);
      const maxRefundable = refundInfo.max_refundable;
      if (effectiveRefundAmt > maxRefundable) {
        throw { status: 400, message: `退款金額超過此顧客已付金額上限（最多可退 NT$${maxRefundable}）` };
      }
    }

    const canonicalRefundMethod = await resolveConfiguredPaymentMethodKey(tx, method);
    const billingDateCustom = /** @type {Date | string | number | null} */ (resolveBillingDate(payload));
    const payNo = await nextSerialNo(tx, 'payment', billingDateCustom);
    const batchNo = `B-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const payment = await tx.payment.create({
      data: {
        payment_no: payNo,
        batch_no: batchNo,
        client_batch_id: client_batch_id || null,
        booking_ref,
        kind: 'refund',
        status: 'valid',
        method: canonicalRefundMethod,
        amount: effectiveRefundAmt,
        related_payment_id: relatedPaymentId,
        person_nos: [pNo],
        breakdown_json: {
          refund_amount: effectiveRefundAmt,
          reason: String(reason),
          snapshot_at: new Date().toISOString(),
          ...extraBreakdown
        },
        reason: String(reason).trim(),
        note: note ? note.trim() : null,
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo?.device_id,
        device_label: deviceInfo?.device_label || '櫃檯'
      }
    });

    const refundMethodName = method === 'cash'
      ? '現金退回'
      : (method === 'linepay' || method === 'line_pay'
          ? 'LINE Pay 退回'
          : (method === 'transfer' ? '銀行轉帳退回' : (method === 'pass' ? '卡券退回' : `${method}退回`)));

    await auditLog(tx, {
      booking_ref,
      event_type: 'refund_created',
      category: 'refund',
      summary: `退款 第 ${pNo} 位 NT$${effectiveRefundAmt} · ${refundMethodName}。原因「${String(reason)}」`,
      amount: effectiveRefundAmt,
      payment_id: payment.id,
      reason: String(reason),
      staff_name: staffName,
      staff_id: staffId,
      device_id: deviceInfo?.device_id,
      device_label: deviceInfo?.device_label
    });

    if (method === 'pass' && passRestoreTarget) {
      await restorePass(tx, {
        user_pass_id: passRestoreTarget.user_pass_id,
        units: passRestoreTarget.units,
        booking_ref,
        payment_no: payNo,
        orig_payment_no: passRestoreTarget.orig_payment_no,
        person_no: pNo,
        staff_name: staffName
      });
      await auditLog(tx, {
        booking_ref,
        event_type: 'pass_restored',
        category: 'pass',
        summary: `卡券退款退回 · ${passRestoreTarget.plan_name || '卡券'} · ${passRestoreTarget.units} 單位`,
        payment_id: payment.id,
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo?.device_id,
        device_label: deviceInfo?.device_label
      });
    }

    const print_jobs = [];
    const globalSetting = (await tx.globalSetting.findFirst()) || { print_enabled: true, auto_print_receipt: true };
    if (payload.print !== false && globalSetting.print_enabled !== false && globalSetting.auto_print_receipt !== false) {
      const job = await queuePrintJob({
        type: 'refund',
        booking_ref,
        payment_id: payment.id,
        user: staffUser,
        device: deviceInfo,
        now: resolveBillingDate(payload)
      }, db);
      if (job) print_jobs.push(job);
    }

    const { bill, status } = await refreshBillingCache(tx, booking_ref);
    return { payment, bill, status, print_jobs };
  });
}

/**
 * Mark booking unpaid by voiding all valid payments (spec 5.4 POST /mark-unpaid).
 * @param {string} booking_ref
 * @param {string} reason
 * @param {ReqUser | null | undefined} staffUser
 * @param {DeviceInfo | null | undefined} deviceInfo
 */
export async function markUnpaid(booking_ref, reason, staffUser, deviceInfo) {
  const staffName = staffUser?.name || '門市人員';
  const staffId = staffUser?.id || null;

  if (!reason || !String(reason).trim()) {
    throw { status: 422, message: '標記未結帳請填寫原因' };
  }

  return await prisma.$transaction(async (tx) => {
    const db = txAsDb(tx);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${booking_ref}))`;

    const activeRefund = await tx.payment.findFirst({
      where: { booking_ref, status: 'valid', kind: 'refund' }
    });
    if (activeRefund) {
      throw { status: 409, message: '已有退款紀錄，請先處理退款' };
    }

    const validPayments = await tx.payment.findMany({
      where: { booking_ref, status: 'valid' }
    });

    const now = new Date();
    const shiftLockAt = await getShiftLock(db, now);
    for (const p of validPayments) {
      if (!canVoidPayment(p, { shiftLockAt, now })) {
        throw {
          status: 409,
          code: 'VOID_LOCKED',
          message: '這筆收款已跨日或已交班，請改用退款'
        };
      }
    }

    const bookingPrepay = await tx.bookingPrepay.findUnique({ where: { booking_ref } });
    let voidedTotal = 0;

    for (const p of validPayments) {
      voidedTotal += p.amount;
      await tx.payment.update({
        where: { id: p.id },
        data: {
          status: 'voided',
          voided_at: now,
          voided_by_name: staffName,
          void_reason: String(reason).trim()
        }
      });

      if (p.method === 'pass' && p.pass_json && Array.isArray(p.pass_json) && !isSelfPrepayHoldPayment(p, bookingPrepay)) {
        for (const rawPj of p.pass_json) {
          const pj = asJsonRecord(rawPj);
          if (pj.user_pass_id) {
            await restorePass(tx, {
              user_pass_id: Number(pj.user_pass_id),
              units: Number(pj.units || 1),
              booking_ref,
              payment_no: p.payment_no,
              person_no: Number(pj.person_no),
              staff_name: staffName
            });
            await auditLog(tx, {
              booking_ref,
              event_type: 'pass_restored',
              category: 'pass',
              summary: `卡券退回 · ${String(pj.plan_name || '卡券')} · ${Number(pj.units || 1)} 單位`,
              payment_id: p.id,
              staff_name: staffName,
              staff_id: staffId,
              device_id: deviceInfo?.device_id,
              device_label: deviceInfo?.device_label
            });
          }
        }
      }
    }

    await releasePromo(tx, {
      booking_ref,
      reason: 'marked_unpaid',
      channels: ['pos']
    });

    await auditLog(tx, {
      booking_ref,
      event_type: 'marked_unpaid',
      category: 'void',
      summary: `標記未結帳：作廢共 NT$${voidedTotal}。原因「${reason}」`,
      amount: voidedTotal,
      reason,
      staff_name: staffName,
      staff_id: staffId,
      device_id: deviceInfo?.device_id,
      device_label: deviceInfo?.device_label
    });

    await reconcileAfterPaymentBoardsOnVoidTx(tx, booking_ref, staffName, staffId, deviceInfo);
    const { bill, status } = await refreshBillingCache(tx, booking_ref);
    await reopenVerifiedPrepayIfUnsettled(tx, {
      booking_ref,
      reason,
      staffName,
      staffId,
      deviceInfo,
      statusAfter: status
    });
    return { voided_count: validPayments.length, bill, status };
  });
}
