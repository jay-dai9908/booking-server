// @ts-check
import { Prisma } from '@prisma/client';
import prisma from '../../prismaClient.js';
import { log as auditLog } from '../audit/auditService.js';
import { queuePrintJob } from '../print/printService.js';
import displayBus from '../display/displayBus.js';
import { asJsonRecord, txAsDb } from '../booking/bookingHelpers.js';
import {
  resolveConfiguredPaymentMethodKey,
  resolveBillingDate,
  nextSerialNo
} from './billCoreHelpers.js';
import { getBookingBill, refreshBillingCache } from './billDraftService.js';

/**
 * @typedef {import('./billCoreHelpers.js').ReqUser} ReqUser
 * @typedef {import('./billCoreHelpers.js').DeviceInfo} DeviceInfo
 */

/**
 * Record supplement payment (spec 5.4 POST /supplement).
 * @param {string} booking_ref
 * @param {Record<string, unknown>} payload
 * @param {ReqUser | null | undefined} staffUser
 * @param {DeviceInfo | null | undefined} deviceInfo
 */
export async function supplementPayment(booking_ref, payload, staffUser, deviceInfo) {
  const staffName = staffUser?.name || '門市人員';
  const staffId = staffUser?.id || null;
  const client_batch_id = payload.client_batch_id ? String(payload.client_batch_id) : undefined;
  const person_no = payload.person_no;
  const items = Array.isArray(payload.items) ? payload.items : [];
  const method = payload.method ? String(payload.method) : 'cash';
  const cash_received = payload.cash_received ?? null;
  const note = payload.note ? String(payload.note) : '';
  const pNo = Number(person_no);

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

    const priorPayment = await tx.payment.findFirst({
      where: {
        booking_ref,
        status: 'valid',
        kind: { in: ['charge', 'waive'] },
        person_nos: { has: pNo }
      },
      orderBy: { created_at: 'desc' }
    });

    if (!priorPayment) {
      throw { status: 400, message: `第 ${pNo} 位尚未付款，請直接在帳單結帳` };
    }

    if (method.trim().toLowerCase() === 'pass') {
      throw { status: 422, message: '卡券請用卡券折抵' };
    }

    const now = new Date();
    const billData = await getBookingBill(booking_ref, tx, now);
    const serverPricing = billData.pricing || { hourly: 150, unlimited: 750 };
    const billPersons = /** @type {Array<Record<string, unknown>>} */ (
      Array.isArray(billData.bill?.persons) ? billData.bill.persons : []
    );
    const targetPersonBill = billPersons.find((p) => Number(p.person_no) === pNo);
    const priorBreakdown = asJsonRecord(priorPayment.breakdown_json);
    const priorPricing = asJsonRecord(priorBreakdown.pricing);
    const rawHourly = serverPricing.hourly ?? priorPricing.hourly ?? 150;
    const hourly_price = Number.isFinite(Number(rawHourly)) ? Number(rawHourly) : 150;
    const rawUnlimited = serverPricing.unlimited ?? priorPricing.unlimited ?? 750;
    const unlimited_price = Number.isFinite(Number(rawUnlimited)) ? Number(rawUnlimited) : 750;

    let supplementAmount = 0;
    /** @type {string[]} */
    const itemSummaries = [];
    /** @type {Array<Record<string, unknown>>} */
    const sanitizedItems = [];
    /** @type {Array<Record<string, unknown>>} */
    const collectedPendingItems = [];

    for (const rawIt of items) {
      const it = asJsonRecord(rawIt);
      if (it.type === 'addon') {
        const addonId = Number(it.addon_id);
        const qty = it.qty === undefined || it.qty === null ? 1 : Number(it.qty);
        if (!Number.isInteger(addonId) || addonId <= 0) {
          throw { status: 422, message: '加購品項必須指定有效的 addon_id' };
        }
        if (!Number.isInteger(qty) || qty <= 0) {
          throw { status: 422, message: '加購數量必須為正整數' };
        }
        const addonRow = await tx.addonItem.findUnique({ where: { id: addonId } });
        if (!addonRow || !addonRow.is_active) {
          throw { status: 422, message: '找不到或已停用的加購品項' };
        }
        const cost = addonRow.price * qty;
        supplementAmount += cost;
        itemSummaries.push(`${addonRow.name} ×${qty}`);
        sanitizedItems.push({
          type: 'addon',
          addon_id: addonRow.id,
          name: addonRow.name,
          price: addonRow.price,
          qty,
          amount: cost
        });
      } else if (it.type === 'hours') {
        const hrs = Number(it.hours);
        if (!Number.isFinite(hrs) || hrs <= 0 || Math.abs((hrs * 2) - Math.round(hrs * 2)) > 1e-9) {
          throw { status: 422, message: '加時時數必須是 0.5 的正倍數' };
        }
        const cost = Math.round(hrs * hourly_price);
        supplementAmount += cost;
        itemSummaries.push(`時數 +${hrs} 小時`);
        sanitizedItems.push({
          type: 'hours',
          hours: hrs,
          hourly_rate: hourly_price,
          label: `時數 +${hrs} 小時`,
          amount: cost
        });
      } else if (it.type === 'unlimited_diff') {
        const priorPersons = Array.isArray(priorBreakdown.persons)
          ? /** @type {Array<Record<string, unknown>>} */ (priorBreakdown.persons)
          : [];
        const targetPerson = priorPersons.find((p) => Number(p.person_no) === pNo) || priorPersons[0];
        const targetEntry = asJsonRecord(asJsonRecord(targetPerson).entry);
        const targetEntryPaid = Number(targetEntry.amount || 0);
        const diff = Math.max(0, unlimited_price - targetEntryPaid);
        if (diff > 0) {
          supplementAmount += diff;
          itemSummaries.push('升級不限時差額');
          sanitizedItems.push({
            type: 'unlimited_diff',
            unlimited_price,
            entry_paid: targetEntryPaid,
            label: '升級不限時差額',
            amount: diff
          });
        }
      } else if (it.type === 'other') {
        const amt = Number(it.amount);
        const cleanLabel = String(it.label || '').trim();
        if (!Number.isInteger(amt) || amt <= 0) {
          throw { status: 422, message: '其他補收金額必須為正整數' };
        }
        if (!cleanLabel) {
          throw { status: 422, message: '請填寫補收項目說明' };
        }
        supplementAmount += amt;
        itemSummaries.push(cleanLabel);
        sanitizedItems.push({
          type: 'other',
          label: cleanLabel,
          amount: amt
        });
      } else if (it.type === 'pending') {
        const personPendingItems = Array.isArray(targetPersonBill?.pending_items)
          ? /** @type {Array<Record<string, unknown>>} */ (targetPersonBill.pending_items)
          : [];
        const pendingTotal = Math.max(0, Number(targetPersonBill?.pending_supplement) || 0);
        if (pendingTotal > 0) {
          supplementAmount += pendingTotal;
          itemSummaries.push('結清待補收');
          sanitizedItems.push({
            type: 'pending',
            label: '結清待補收',
            amount: pendingTotal
          });
          for (const pi of personPendingItems) {
            if (pi && pi.source_key && Number(pi.amount) > 0) {
              collectedPendingItems.push({
                person_no: pNo,
                source_key: pi.source_key,
                source_type: pi.source_type || 'order_item',
                label: pi.label || '待補收項目',
                amount: Number(pi.amount),
                ...(pi.computed_until ? { computed_until: pi.computed_until } : {})
              });
            }
          }
        }
      }
    }

    if (!(supplementAmount > 0)) {
      throw { status: 422, message: '沒有需要補收的金額' };
    }

    const canonicalMethod = await resolveConfiguredPaymentMethodKey(tx, method);
    const billingDateCustom = /** @type {Date | string | number | null} */ (resolveBillingDate(payload));
    const payNo = await nextSerialNo(tx, 'payment', billingDateCustom);
    const batchNo = `B-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    /** @type {number | null} */
    let effectiveCashReceived = null;
    /** @type {number | null} */
    let change = null;
    if (canonicalMethod === 'cash') {
      const hasCashInput = cash_received !== null && cash_received !== undefined && cash_received !== '';
      const cashAmt = hasCashInput ? Number(cash_received) : supplementAmount;
      if (!Number.isFinite(cashAmt) || cashAmt < supplementAmount) {
        throw { status: 400, message: `實收現金（NT$${cashAmt}）不可小於補收金額（NT$${supplementAmount}）` };
      }
      effectiveCashReceived = Math.round(cashAmt);
      change = effectiveCashReceived - supplementAmount;
    }

    const payment = await tx.payment.create({
      data: {
        payment_no: payNo,
        batch_no: batchNo,
        client_batch_id: client_batch_id || null,
        booking_ref,
        kind: 'supplement',
        status: 'valid',
        method: canonicalMethod,
        amount: supplementAmount,
        cash_received: effectiveCashReceived,
        change_given: change,
        person_nos: [pNo],
        breakdown_json: /** @type {Prisma.InputJsonValue} */ ({
          items: sanitizedItems,
          ...(collectedPendingItems.length > 0 ? { pending_items: collectedPendingItems } : {}),
          snapshot_at: now.toISOString()
        }),
        related_payment_id: priorPayment.id,
        note: note ? note.trim() : null,
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo?.device_id,
        device_label: deviceInfo?.device_label || '櫃檯'
      }
    });

    await auditLog(tx, {
      booking_ref,
      event_type: 'supplement_created',
      category: 'payment',
      summary: `補收 第 ${pNo} 位 · ${itemSummaries.join('、')} · ${method === 'cash' ? '現金' : method} NT$${supplementAmount}`,
      amount: supplementAmount,
      payment_id: payment.id,
      staff_name: staffName,
      staff_id: staffId,
      device_id: deviceInfo?.device_id,
      device_label: deviceInfo?.device_label
    });

    const print_jobs = [];
    const globalSetting = (await tx.globalSetting.findFirst()) || { print_enabled: true, auto_print_receipt: true };
    if (payload.print !== false && globalSetting.print_enabled !== false && globalSetting.auto_print_receipt !== false) {
      const job = await queuePrintJob({
        type: 'supplement',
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
 * Waive payment for one or more persons (spec 5.4 POST /waive).
 * Stops active timers and notifies displayBus.floorChanged().
 * @param {string} booking_ref
 * @param {Record<string, unknown>} payload
 * @param {ReqUser | null | undefined} staffUser
 * @param {DeviceInfo | null | undefined} deviceInfo
 */
export async function waivePayment(booking_ref, payload, staffUser, deviceInfo) {
  const staffName = staffUser?.name || '門市人員';
  const staffId = staffUser?.id || null;
  const person_nos = Array.isArray(payload.person_nos) ? payload.person_nos : [];
  const reason = payload.reason;

  if (!reason || !String(reason).trim()) {
    throw { status: 422, message: '免收請填寫原因' };
  }

  const result = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${booking_ref}))`;

    const billData = await getBookingBill(booking_ref, tx);
    const { bill, pricing } = billData;
    const targetPersonNos = person_nos.map(Number);
    if (!targetPersonNos.length) {
      throw { status: 400, message: '請選擇免收人數' };
    }

    const billPersons = /** @type {Array<{ person_no: number, total?: number, is_paid?: boolean } & Record<string, unknown>>} */ (
      Array.isArray(bill.persons) ? bill.persons : []
    );
    const inputPersons = /** @type {Array<{ person_no: number, status?: string }>} */ (
      Array.isArray(billData.persons) ? billData.persons : []
    );

    for (const pno of targetPersonNos) {
      const pObj = inputPersons.find((p) => p.person_no === pno);
      if (!pObj) {
        throw { status: 409, message: `第 ${pno} 位不存在` };
      }
      if (pObj.status === 'removed') {
        throw { status: 409, message: `第 ${pno} 位已移除，無法免收` };
      }
      const computedP = billPersons.find((p) => p.person_no === pno);
      if (computedP?.is_paid) {
        throw { status: 409, message: `第 ${pno} 位已經付過款` };
      }
    }

    const priorValidPayments = await tx.payment.findMany({
      where: { booking_ref, status: 'valid' }
    });
    for (const p of priorValidPayments) {
      if ((p.kind === 'charge' || p.kind === 'waive') && Array.isArray(p.person_nos)) {
        for (const pno of targetPersonNos) {
          if (p.person_nos.includes(pno)) {
            throw { status: 409, message: `第 ${pno} 位已經付過款` };
          }
        }
      }
    }

    const targetPersons = billPersons.filter((p) => targetPersonNos.includes(p.person_no));
    const waiveAmount = targetPersons.reduce((sum, p) => sum + (p.total || 0), 0);
    const billingDateCustom = /** @type {Date | string | number | null} */ (resolveBillingDate(payload));
    const payNo = await nextSerialNo(tx, 'payment', billingDateCustom);
    const batchNo = `B-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const payment = await tx.payment.create({
      data: {
        payment_no: payNo,
        batch_no: batchNo,
        booking_ref,
        kind: 'waive',
        status: 'valid',
        method: 'none',
        amount: 0,
        waived_amount: waiveAmount,
        person_nos: targetPersonNos,
        breakdown_json: /** @type {Prisma.InputJsonValue} */ ({
          persons: targetPersons,
          pricing,
          snapshot_at: new Date().toISOString()
        }),
        reason: String(reason).trim(),
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo?.device_id,
        device_label: deviceInfo?.device_label || '櫃檯'
      }
    });

    await auditLog(tx, {
      booking_ref,
      event_type: 'waived',
      category: 'status',
      summary: `免收 第 ${targetPersonNos.join('～')} 位 NT$${waiveAmount}。原因「${String(reason)}」`,
      amount: waiveAmount,
      payment_id: payment.id,
      reason: String(reason),
      staff_name: staffName,
      staff_id: staffId,
      device_id: deviceInfo?.device_id,
      device_label: deviceInfo?.device_label
    });

    // End timer for these persons if still running (parity with collectPayment)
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
    return { payment, bill: finalBill, status: finalStatus };
  });

  displayBus.floorChanged();
  return result;
}
