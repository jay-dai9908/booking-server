// @ts-check
import { Prisma } from '@prisma/client';
import prisma from '../../prismaClient.js';
import { redeemPromo } from '../promo/redemption.js';
import { log as auditLog } from '../audit/auditService.js';
import { deductPass } from './passTender.js';
import { queuePrintJob } from '../print/printService.js';
import { asJsonRecord, txAsDb } from '../booking/bookingHelpers.js';
import {
  assertEnabledPaymentMethod,
  resolveConfiguredPaymentMethodKey,
  resolveBillingDate,
  nextSerialNo
} from './billCoreHelpers.js';
import { getBookingBill, refreshBillingCache } from './billDraftService.js';
import { planPassTenders } from './passTenderService.js';

/**
 * @typedef {import('./billCoreHelpers.js').ReqUser} ReqUser
 * @typedef {import('./billCoreHelpers.js').DeviceInfo} DeviceInfo
 * @typedef {{ person_no: number, total?: number, is_paid?: boolean, status?: string } & Record<string, unknown>} BillPersonRow
 */

/**
 * Collect payment for one or more persons (spec 5.4 POST /collect).
 * @param {string} booking_ref
 * @param {Record<string, unknown>} payload
 * @param {ReqUser | null | undefined} staffUser
 * @param {DeviceInfo | null | undefined} deviceInfo
 */
export async function collectPayment(booking_ref, payload, staffUser, deviceInfo) {
  const staffName = staffUser?.name || '門市人員';
  const staffId = staffUser?.id || null;
  const client_batch_id = payload.client_batch_id ? String(payload.client_batch_id) : undefined;
  const person_nos = Array.isArray(payload.person_nos) ? payload.person_nos : [];
  const expected_amount = payload.expected_amount;
  const expected_net_amount = payload.expected_net_amount;
  const method = payload.method ? String(payload.method) : 'cash';
  const cash_received = payload.cash_received ?? null;
  const pass_tenders = Array.isArray(payload.pass_tenders) ? payload.pass_tenders : [];
  const note = payload.note ? String(payload.note) : '';
  const print = payload.print;

  const result = await prisma.$transaction(async (tx) => {
    const db = txAsDb(tx);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${booking_ref}))`;

    if (client_batch_id) {
      const existingPayments = await tx.payment.findMany({
        where: { client_batch_id }
      });
      if (existingPayments.length > 0) {
        const { bill, status } = await getBookingBill(booking_ref, tx);
        return { payments: existingPayments, bill, status, print_jobs: [] };
      }
    }

    const priorValidPayments = await tx.payment.findMany({
      where: { booking_ref, status: 'valid' }
    });
    const priorValidCount = priorValidPayments.length;

    const testNowRaw = resolveBillingDate(payload);
    const testNowParsed = testNowRaw ? new Date(String(testNowRaw)) : null;
    const validTestNow = testNowParsed && !Number.isNaN(testNowParsed.getTime()) ? testNowParsed : null;
    const billData = await getBookingBill(booking_ref, tx, validTestNow || new Date());
    const { bill, pricing, draft } = billData;

    const targetPersonNos = person_nos.map(Number);
    if (!targetPersonNos.length) {
      throw { status: 400, message: '請選擇收款人數' };
    }

    const billPersons = /** @type {BillPersonRow[]} */ (Array.isArray(bill.persons) ? bill.persons : []);
    const inputPersons = /** @type {Array<{ person_no: number, status?: string }>} */ (
      Array.isArray(billData.persons) ? billData.persons : []
    );

    for (const pno of targetPersonNos) {
      const pObj = inputPersons.find((p) => p.person_no === pno);
      if (!pObj) {
        throw { status: 409, message: `第 ${pno} 位不存在` };
      }
      if (pObj.status === 'removed') {
        throw { status: 409, message: `第 ${pno} 位已移除，無法收款` };
      }
      const computedP = billPersons.find((p) => p.person_no === pno);
      if (computedP?.is_paid) {
        throw { status: 409, message: `第 ${pno} 位已經付過款` };
      }
    }

    /** @type {Set<number>} */
    const priorPaidPersons = new Set();
    for (const p of priorValidPayments) {
      if ((p.kind === 'charge' || p.kind === 'waive') && Array.isArray(p.person_nos)) {
        for (const pno of p.person_nos) priorPaidPersons.add(pno);
      }
    }
    for (const pno of targetPersonNos) {
      if (priorPaidPersons.has(pno)) {
        throw { status: 409, message: `第 ${pno} 位已經付過款` };
      }
    }

    const hasPassTenders = pass_tenders.length > 0;

    if (!hasPassTenders && method.trim().toLowerCase() === 'pass') {
      throw { status: 422, message: '卡券請用卡券折抵' };
    }

    let canonicalMethod = await resolveConfiguredPaymentMethodKey(tx, method);
    if (!hasPassTenders) {
      const matched = await assertEnabledPaymentMethod(tx, method);
      canonicalMethod = matched.key;
    }

    const targetPersons = billPersons.filter((p) => targetPersonNos.includes(p.person_no));
    const calculatedTotal = targetPersons.reduce((sum, p) => sum + (p.total || 0), 0);
    if (expected_amount !== undefined && expected_amount !== null && calculatedTotal !== Number(expected_amount)) {
      throw {
        status: 409,
        code: 'AMOUNT_CHANGED',
        message: '金額剛剛有變動，請確認後再收款',
        bill
      };
    }

    const firstRes = hasPassTenders
      ? await tx.reservation.findFirst({ where: { booking_ref }, include: { session: true } })
      : null;

    const passQuote = await planPassTenders(tx, {
      booking_ref,
      bill,
      pricing,
      targetPersonNos,
      pass_tenders,
      reservation: firstRes
    });

    if (expected_net_amount !== undefined && expected_net_amount !== null && passQuote.net_due !== Number(expected_net_amount)) {
      throw {
        status: 409,
        code: 'AMOUNT_CHANGED',
        message: '金額剛剛有變動，請確認後再收款',
        bill,
        quote: {
          tenders: passQuote.tenders.map(({ user_pass_id, person_no, units, value, plan_name, pass_type }) => ({
            user_pass_id, person_no, units, value, plan_name, pass_type
          })),
          gross_due: passQuote.gross_due,
          net_due: passQuote.net_due
        }
      };
    }

    const batchNo = `B-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const createdPayments = [];
    const remainingAmount = passQuote.net_due;

    /** @type {Array<{ pass_code: string, value: number }>} */
    const passRecords = [];
    /** @type {Map<number, number>} */
    const personPassDiscounts = new Map();
    const billingDateCustom = /** @type {Date | string | number | null} */ (resolveBillingDate(payload));

    for (const tender of passQuote.tenders) {
      const { pass, value: discountValue, units: usedUnits, person_no: tenderPersonNo } = tender;
      const pBill = targetPersons.find((p) => p.person_no === tenderPersonNo) || targetPersons[0];
      if (discountValue > 0) {
        personPassDiscounts.set(pBill.person_no, (personPassDiscounts.get(pBill.person_no) || 0) + discountValue);
        const passPayNo = await nextSerialNo(tx, 'payment', billingDateCustom);

        await deductPass(tx, {
          user_pass_id: pass.id,
          units: usedUnits,
          booking_ref,
          payment_no: passPayNo,
          person_no: pBill.person_no,
          staff_name: staffName,
          date: firstRes?.session?.session_date || new Date()
        });

        const passPay = await tx.payment.create({
          data: {
            payment_no: passPayNo,
            batch_no: batchNo,
            client_batch_id: client_batch_id || null,
            booking_ref,
            kind: 'charge',
            status: 'valid',
            method: 'pass',
            amount: discountValue,
            person_nos: [pBill.person_no],
            breakdown_json: /** @type {Prisma.InputJsonValue} */ ({
              persons: [{ ...pBill, amount: discountValue }],
              pricing,
              snapshot_at: new Date().toISOString()
            }),
            pass_json: [{
              user_pass_id: pass.id,
              pass_code: pass.pass_code,
              plan_name: pass.plan_name_snapshot,
              units: usedUnits,
              unit_label: pass.pass_type === 'TIME_PASS' ? '小時' : '次',
              value: discountValue,
              person_no: pBill.person_no
            }],
            staff_name: staffName,
            staff_id: staffId,
            device_id: deviceInfo?.device_id,
            device_label: deviceInfo?.device_label || '櫃檯'
          }
        });

        createdPayments.push(passPay);
        passRecords.push({ pass_code: pass.pass_code, value: discountValue });

        await auditLog(tx, {
          booking_ref,
          event_type: 'pass_redeemed',
          category: 'pass',
          summary: `卡券折抵 第 ${pBill.person_no} 位 · ${pass.plan_name_snapshot} · NT$${discountValue}`,
          amount: discountValue,
          payment_id: passPay.id,
          staff_name: staffName,
          staff_id: staffId,
          device_id: deviceInfo?.device_id,
          device_label: deviceInfo?.device_label
        });
      }
    }
    void passRecords;

    if (remainingAmount > 0 || (calculatedTotal === 0 && createdPayments.length === 0)) {
      if (hasPassTenders) {
        if (method.trim().toLowerCase() === 'pass') {
          throw { status: 422, message: '卡券請用卡券折抵' };
        }
        const matched = await assertEnabledPaymentMethod(tx, method);
        canonicalMethod = matched.key;
      }
      const payNo = await nextSerialNo(tx, 'payment', billingDateCustom);

      let change = 0;
      const providedCash = (cash_received !== null && cash_received !== undefined && cash_received !== '')
        ? Number(cash_received)
        : remainingAmount;
      if (canonicalMethod === 'cash') {
        if (!Number.isFinite(providedCash) || providedCash < remainingAmount) {
          throw { status: 400, message: `實收現金（NT$${Number.isFinite(providedCash) ? providedCash : 0}）不足（應收 NT$${remainingAmount}）` };
        }
        change = providedCash - remainingAmount;
      }

      const targetPersonsWithNet = targetPersons.map((tp) => ({
        ...tp,
        amount: Math.max(0, (tp.total || 0) - (personPassDiscounts.get(tp.person_no) || 0))
      }));

      const billStatusObj = asJsonRecord(bill.status);
      const billSummaryObj = asJsonRecord(bill.summary);

      const mainPay = await tx.payment.create({
        data: {
          payment_no: payNo,
          batch_no: batchNo,
          client_batch_id: client_batch_id || null,
          booking_ref,
          kind: 'charge',
          status: 'valid',
          method: canonicalMethod,
          amount: remainingAmount,
          cash_received: canonicalMethod === 'cash' ? providedCash : null,
          change_given: canonicalMethod === 'cash' ? change : null,
          person_nos: targetPersonNos,
          breakdown_json: /** @type {Prisma.InputJsonValue} */ ({
            persons: targetPersonsWithNet,
            pricing,
            order: {
              persons_total: billStatusObj.total ?? targetPersons.length,
              persons_paid_after: priorPaidPersons.size + targetPersonNos.length,
              amount_due: billSummaryObj.amount_due,
              amount_received: billSummaryObj.amount_received
            },
            snapshot_at: new Date().toISOString()
          }),
          note: note ? note.trim() : null,
          staff_name: staffName,
          staff_id: staffId,
          device_id: deviceInfo?.device_id,
          device_label: deviceInfo?.device_label || '櫃檯'
        }
      });
      createdPayments.push(mainPay);

      await auditLog(tx, {
        booking_ref,
        event_type: 'payment_created',
        category: 'payment',
        summary: `收款 第 ${targetPersonNos.join('、')} 位 · ${canonicalMethod === 'cash' ? '現金' : canonicalMethod} NT$${remainingAmount}`,
        amount: remainingAmount,
        payment_id: mainPay.id,
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo?.device_id,
        device_label: deviceInfo?.device_label
      });
    }

    if (priorValidCount === 0 && createdPayments.length > 0) {
      /** @type {string[]} */
      const promoCodes = [];
      const orderPromos = Array.isArray(draft?.order_promos) ? draft.order_promos : [];
      for (const op of orderPromos) {
        const rec = asJsonRecord(op);
        if (rec.code) promoCodes.push(String(rec.code));
      }
      const draftPersons = Array.isArray(draft?.persons) ? draft.persons : [];
      for (const p of draftPersons) {
        const pPromos = Array.isArray(asJsonRecord(p).promos)
          ? /** @type {unknown[]} */ (asJsonRecord(p).promos)
          : [];
        for (const pr of pPromos) {
          const rec = asJsonRecord(pr);
          if (rec.code) promoCodes.push(String(rec.code));
        }
      }
      const uniqueCodes = [...new Set(promoCodes.map((c) => c.trim().toUpperCase()).filter(Boolean))];
      if (uniqueCodes.length > 0) {
        const bookingMeta = await tx.reservation.findFirst({
          where: { booking_ref },
          select: { user_id: true }
        });
        for (const c of uniqueCodes) {
          const promoRow = await tx.promoCode.findUnique({ where: { code: c } });
          if (promoRow) {
            await redeemPromo(tx, {
              promo: promoRow,
              booking_ref,
              user_id: bookingMeta?.user_id ?? null,
              channel: 'pos'
            });
          }
        }
      }
    }

    const now = new Date();
    await tx.bookingPerson.updateMany({
      where: {
        booking_ref,
        person_no: { in: targetPersonNos },
        timer_started_at: { not: null },
        timer_ended_at: null
      },
      data: {
        timer_ended_at: now
      }
    });

    const { bill: finalBill, status: finalStatus } = await refreshBillingCache(tx, booking_ref);

    const print_jobs = [];
    const globalSetting = (await tx.globalSetting.findFirst()) || { print_enabled: true, auto_print_receipt: true, auto_print_summary: true };

    if (print !== false && globalSetting.print_enabled !== false && globalSetting.auto_print_receipt !== false) {
      for (const pay of createdPayments) {
        const job = await queuePrintJob({
          type: 'receipt',
          booking_ref,
          payment_id: pay.id,
          user: staffUser,
          device: deviceInfo,
          now: resolveBillingDate(payload)
        }, db);
        if (job) print_jobs.push(job);
      }
    }

    if (
      print !== false &&
      globalSetting.print_enabled !== false &&
      globalSetting.auto_print_summary !== false &&
      (finalStatus.code === 'paid' || finalStatus.code === 'waived')
    ) {
      const allValid = await tx.payment.findMany({
        where: { booking_ref, status: 'valid', kind: { in: ['charge', 'waive'] } }
      });
      const batchSet = new Set(allValid.map((p) => p.batch_no));
      if (batchSet.size > 1 || allValid.length > 1) {
        const sumJob = await queuePrintJob({
          type: 'summary',
          booking_ref,
          user: staffUser,
          device: deviceInfo,
          now: resolveBillingDate(payload)
        }, db);
        if (sumJob) print_jobs.push(sumJob);
      }
    }

    return {
      payments: createdPayments,
      bill: finalBill,
      status: finalStatus,
      print_jobs
    };
  });

  return result;
}
