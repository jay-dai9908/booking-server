// @ts-check
import { Prisma } from '@prisma/client';
import prisma from '../../prismaClient.js';
import { computeBill, billingStatus, calculatePersonRefundInfo } from '../../../../shared/billing.js';
import { log as auditLog } from '../audit/auditService.js';
import { getShiftLock, canVoidPayment } from './shiftLock.js';
import { buildBillInput } from './billInput.js';
import { getEffectiveDailyRates } from '../booking/pricingService.js';
import { asJsonRecord, txAsDb } from '../booking/bookingHelpers.js';
import { currentRevOf } from './billCoreHelpers.js';

/**
 * @typedef {import('../booking/bookingHelpers.js').PrismaTx} PrismaTx
 * @typedef {import('./billCoreHelpers.js').DeviceInfo} DeviceInfo
 */

/**
 * Get the full bill and related entities for a booking.
 * @param {string} booking_ref
 * @param {PrismaTx} [tx]
 * @param {Date} [now]
 */
export async function getBookingBill(booking_ref, tx = prisma, now = new Date()) {
  const db = txAsDb(tx);
  const reservations = await tx.reservation.findMany({
    where: { booking_ref, status: { not: 'cancelled' } },
    include: { user: true, session: true },
    orderBy: { session: { start_time: 'asc' } }
  });

  if (!reservations.length) {
    throw { status: 404, message: '找不到此筆預約' };
  }

  const firstRes = reservations[0];
  const lastRes = reservations[reservations.length - 1];
  const user = firstRes.user || { name: null, phone: null };
  const sessionDate = firstRes.session.session_date;
  const dStr = typeof sessionDate === 'string'
    ? String(sessionDate).slice(0, 10)
    : sessionDate.toISOString().slice(0, 10);

  const globalSetting = (await tx.globalSetting.findFirst()) || /** @type {Record<string, unknown>} */ ({});
  /** @type {{ hourly_price: number, unlimited_price: number, allow_unlimited: boolean, is_weekend: boolean } | null} */
  let effectiveRates = null;
  if (firstRes.is_self_service) {
    const prepaySnapRow = await tx.bookingPrepay.findUnique({
      where: { booking_ref },
      select: { pricing_snapshot: true }
    });
    const snap = asJsonRecord(prepaySnapRow?.pricing_snapshot);
    if (snap.hourly !== undefined && snap.unlimited !== undefined) {
      effectiveRates = {
        hourly_price: Number(snap.hourly),
        unlimited_price: Number(snap.unlimited),
        allow_unlimited: Boolean(snap.allow_unlimited),
        is_weekend: Boolean(snap.is_weekend)
      };
    }
  } else {
    const rawSnap = firstRes.pricing_snapshot || reservations.find((r) => r.pricing_snapshot)?.pricing_snapshot;
    const resSnap = asJsonRecord(rawSnap);
    if (resSnap.hourly !== undefined && resSnap.unlimited !== undefined) {
      effectiveRates = {
        hourly_price: Number(resSnap.hourly),
        unlimited_price: Number(resSnap.unlimited),
        allow_unlimited: Boolean(resSnap.allow_unlimited),
        is_weekend: Boolean(resSnap.is_weekend)
      };
    }
  }
  if (!effectiveRates) {
    effectiveRates = await getEffectiveDailyRates(tx, sessionDate);
  }
  const { hourly_price, unlimited_price, allow_unlimited, is_weekend } = effectiveRates;

  const gsRec = asJsonRecord(globalSetting);
  const pricing = {
    hourly: hourly_price,
    unlimited: unlimited_price,
    allow_unlimited,
    day_type: is_weekend ? 'weekend' : 'weekday',
    billing_grace_minutes: gsRec.billing_grace_minutes ?? 10,
    billing_block_minutes: gsRec.billing_block_minutes ?? 30,
    early_leave_mode: gsRec.early_leave_mode || 'booked',
    default_split_mode: gsRec.default_split_mode || 'proportional',
    board_swap_grace_minutes: gsRec.board_swap_grace_minutes ?? 10
  };

  const rawDraft = firstRes.checkout_details;
  /** @type {Record<string, unknown>} */
  let draft = {
    version: 2,
    persons: [],
    order_addons: [],
    order_promos: [],
    manual_discount: null,
    total_override: null,
    pending_supplements: [],
    note: '',
    updated_at: new Date().toISOString(),
    updated_by: firstRes.checked_in_by || '系統',
    rev: currentRevOf(rawDraft)
  };

  if (rawDraft && typeof rawDraft === 'object' && !Array.isArray(rawDraft)) {
    const rawObj = /** @type {Record<string, unknown>} */ (rawDraft);
    if (rawObj.version === 2) {
      draft = { ...rawObj, rev: currentRevOf(rawDraft) };
    }
  }

  const persons = await tx.bookingPerson.findMany({
    where: { booking_ref },
    include: { pauses: true },
    orderBy: { person_no: 'asc' }
  });

  const bookingEquipments = await tx.bookingEquipment.findMany({
    where: { booking_ref },
    include: { equipment: true },
    orderBy: [{ unit_group: 'asc' }, { segment_no: 'asc' }]
  });

  const unitGroups = /** @type {string[]} */ ([...new Set(bookingEquipments.map((be) => be.unit_group).filter(Boolean))]);
  const boardPauses = unitGroups.length
    ? await tx.boardPause.findMany({
        where: { unit_group: { in: unitGroups } },
        orderBy: { started_at: 'asc' }
      })
    : [];

  const payments = await tx.payment.findMany({
    where: { booking_ref },
    orderBy: { created_at: 'asc' }
  });

  const billInput = buildBillInput({
    bookingRef: booking_ref,
    reservations,
    bookingPersons: persons,
    bookingEquipments,
    boardPauses,
    payments,
    globalSetting,
    pricing: {
      hourly_price,
      unlimited_price,
      allow_unlimited,
      is_weekend
    },
    now: now instanceof Date ? now.getTime() : Number(now),
    draft
  });

  const bill = computeBill(billInput);

  const hasRefund = Boolean(firstRes.has_refund) || payments.some((p) => p.status === 'valid' && p.kind === 'refund');

  const status = billingStatus({
    persons: billInput.persons,
    payments,
    hasRefund
  });

  const shiftLockAt = await getShiftLock(db, now);
  const paymentsWithVoidFlag = payments.map((p) => ({
    ...p,
    can_void: canVoidPayment(p, { shiftLockAt, now })
  }));

  const validPayments = paymentsWithVoidFlag.filter((p) => p.status === 'valid');
  for (const ep of (billInput.effectivePersons || [])) {
    const rInfo = calculatePersonRefundInfo(validPayments, ep.person_no);
    ep.paid_amount = rInfo.paid_amount;
    ep.refunded_amount = rInfo.refunded_amount;
    ep.max_refundable = rInfo.max_refundable;
    ep.pass_refundable = rInfo.pass_refundable;
  }

  return {
    bill,
    booking: {
      booking_ref,
      ref_display: `BK-${booking_ref.replace(/^BK-/i, '').slice(0, 4).toUpperCase()}-${booking_ref.replace(/^BK-/i, '').slice(-4).toUpperCase()}`,
      name: user.name || '現場客人',
      customer_name: user.name || null,
      phone: user.phone || '',
      pax: firstRes.pax,
      session_date: dStr,
      start_time: firstRes.session.start_time,
      end_time: lastRes.session.end_time,
      start_at: `${dStr}T${firstRes.session.start_time}:00+08:00`,
      end_at: `${dStr}T${lastRes.session.end_time}:00+08:00`,
      is_walk_in: Boolean(firstRes.is_walk_in),
      attendance: firstRes.attendance,
      checked_in_at: firstRes.checked_in_at,
      checked_in_by: firstRes.checked_in_by,
      seat_source: firstRes.seat_source || 'auto',
      is_seat_locked: Boolean(firstRes.is_seat_locked),
      assigned_seats: firstRes.assigned_seats || [],
      booked_minutes: billInput.booking.booked_minutes
    },
    draft,
    pricing,
    rules: billInput.rules,
    discountConfig: billInput.discountConfig,
    billInput,
    persons: billInput.effectivePersons,
    boards: billInput.boards,
    payments: paymentsWithVoidFlag,
    status
  };
}

/**
 * Save bill draft with optimistic revision concurrency check and audit logging (spec 4.6.5 & 5.4 PUT /draft).
 * @param {string} booking_ref
 * @param {number | null | undefined} base_rev
 * @param {Record<string, unknown>} newDraft
 * @param {string} staffName
 * @param {number | null} staffId
 * @param {DeviceInfo | null | undefined} deviceInfo
 * @param {PrismaTx} [tx]
 */
export async function saveDraft(booking_ref, base_rev, newDraft, staffName, staffId, deviceInfo, tx = prisma) {
  const reservations = await tx.reservation.findMany({
    where: { booking_ref, status: { not: 'cancelled' } }
  });
  if (!reservations.length) throw { status: 404, message: '找不到此筆預約' };

  const currentDetails = reservations[0].checkout_details;
  const currentDetailsRec = asJsonRecord(currentDetails);
  const currentRev = currentRevOf(currentDetails);

  if (base_rev !== undefined && base_rev !== null && base_rev !== currentRev) {
    const latestBill = await getBookingBill(booking_ref, tx);
    throw {
      status: 409,
      code: 'REV_CONFLICT',
      message: '這筆帳剛被其他人修改，請選擇要保留哪一份修改',
      current_draft: latestBill.draft,
      rev: latestBill.draft?.rev ?? currentRev,
      updated_by: latestBill.draft?.updated_by || currentDetailsRec.updated_by || '其他店員',
      updated_at: latestBill.draft?.updated_at || currentDetailsRec.updated_at || null
    };
  }

  const newManualDiscount = newDraft.manual_discount ? asJsonRecord(newDraft.manual_discount) : null;
  const newTotalOverride = newDraft.total_override ? asJsonRecord(newDraft.total_override) : null;
  if (newManualDiscount && !newManualDiscount.reason) {
    throw { status: 422, message: '手動折讓請選擇原因' };
  }
  if (newTotalOverride && !newTotalOverride.reason) {
    throw { status: 422, message: '直接改應收金額請選擇原因' };
  }
  if (Array.isArray(newDraft.persons)) {
    for (const rawP of newDraft.persons) {
      const p = asJsonRecord(rawP);
      const adj = p.adjust ? asJsonRecord(p.adjust) : null;
      if (adj && adj.amount !== 0 && !adj.reason) {
        throw { status: 422, message: `第 ${String(p.person_no)} 位金額調整請選擇原因` };
      }
    }
  }

  const curManualDiscount = currentDetailsRec.manual_discount ? asJsonRecord(currentDetailsRec.manual_discount) : null;
  if (newManualDiscount?.amount !== curManualDiscount?.amount) {
    await auditLog(tx, {
      booking_ref,
      event_type: 'amount_adjusted',
      category: 'amount',
      summary: `手動折讓 NT$${Math.abs(Number(newManualDiscount?.amount || 0))}。原因「${String(newManualDiscount?.reason || '優惠')}」`,
      amount: Number(newManualDiscount?.amount || 0),
      reason: newManualDiscount?.reason ? String(newManualDiscount.reason) : undefined,
      staff_name: staffName,
      staff_id: staffId,
      device_id: deviceInfo?.device_id,
      device_label: deviceInfo?.device_label
    });
  }

  const curTotalOverride = currentDetailsRec.total_override ? asJsonRecord(currentDetailsRec.total_override) : null;
  if (newTotalOverride?.amount !== curTotalOverride?.amount) {
    await auditLog(tx, {
      booking_ref,
      event_type: 'amount_adjusted',
      category: 'amount',
      summary: `直接改應收金額 NT$${Number(newTotalOverride?.amount || 0)}。原因「${String(newTotalOverride?.reason || '調整')}」`,
      amount: Number(newTotalOverride?.amount || 0),
      reason: newTotalOverride?.reason ? String(newTotalOverride.reason) : undefined,
      staff_name: staffName,
      staff_id: staffId,
      device_id: deviceInfo?.device_id,
      device_label: deviceInfo?.device_label
    });
  }

  const existingPromos = Array.isArray(currentDetailsRec.order_promos) ? currentDetailsRec.order_promos : [];
  const incomingPromos = Array.isArray(newDraft?.order_promos) ? newDraft.order_promos : [];
  const incomingPromoByCode = new Map(
    incomingPromos
      .filter((p) => p && asJsonRecord(p).code)
      .map((p) => {
        const rec = asJsonRecord(p);
        return [String(rec.code).trim().toUpperCase(), rec];
      })
  );
  const preservedOrderPromos = existingPromos.map((ep) => {
    const epRec = asJsonRecord(ep);
    const match = incomingPromoByCode.get(String(epRec.code || '').trim().toUpperCase());
    if (!match) return ep;
    const matchSplit = match.split ? asJsonRecord(match.split) : null;
    const nextSplitMode = matchSplit?.mode || match.split_mode;
    if (!nextSplitMode) return ep;
    const epSplit = epRec.split ? asJsonRecord(epRec.split) : null;
    return {
      ...epRec,
      split_mode: nextSplitMode,
      ...(epSplit ? { split: { ...epSplit, mode: nextSplitMode } } : {})
    };
  });

  const updatedRev = currentRev + 1;
  const draftToSave = {
    ...newDraft,
    order_promos: preservedOrderPromos,
    version: 2,
    rev: updatedRev,
    updated_at: new Date().toISOString(),
    updated_by: staffName
  };

  await tx.reservation.updateMany({
    where: { booking_ref },
    data: { checkout_details: /** @type {Prisma.InputJsonValue} */ (draftToSave) }
  });

  await refreshBillingCache(tx, booking_ref);
  const result = await getBookingBill(booking_ref, tx);
  return {
    bill: result.bill,
    draft: draftToSave,
    billInput: result.billInput,
    rev: updatedRev
  };
}

/**
 * Refresh cached billing columns on Reservation rows (spec 4.6.2).
 * @param {PrismaTx} [tx]
 * @param {string} booking_ref
 */
export async function refreshBillingCache(tx = prisma, booking_ref = '') {
  const { bill, status, payments } = await getBookingBill(booking_ref, tx);

  const validPayments = payments.filter((p) => p.status === 'valid');
  const latestPayment = validPayments[validPayments.length - 1];

  const hasRefund = validPayments.some((p) => p.kind === 'refund');
  const paidPersons = status.covered ?? 0;
  const amountDue = bill.summary?.amount_due ?? 0;
  const amountReceived = bill.summary?.amount_received ?? 0;

  const isPaid = status.code === 'paid' || status.code === 'waived';

  const chargeMethods = [...new Set(
    validPayments
      .filter((p) => p.kind === 'charge' || p.kind === 'supplement')
      .map((p) => p.method)
      .filter((m) => m && m !== 'none')
  )];
  /** @type {string | null} */
  let paymentMethod = null;
  if (chargeMethods.length > 1) {
    paymentMethod = 'mixed';
  } else if (chargeMethods.length === 1) {
    paymentMethod = chargeMethods[0];
  } else if (status.code === 'waived') {
    paymentMethod = 'none';
  }

  const existingRes = await tx.reservation.findFirst({
    where: { booking_ref },
    select: { paid_at: true, is_paid: true, checkout_details: true }
  });

  let paidAt = existingRes?.paid_at || null;
  if (isPaid) {
    if (!paidAt) {
      paidAt = latestPayment?.created_at || new Date();
    }
  } else {
    paidAt = null;
  }

  if (existingRes?.is_paid && !isPaid) {
    await auditLog(tx, {
      booking_ref,
      event_type: 'bill_reopened',
      category: 'status',
      summary: `帳單重新開啟（未結清），目前應收 NT$${amountDue}，已收 NT$${amountReceived}`,
      amount: Math.max(0, amountDue - amountReceived),
      staff_name: '系統',
      device_label: '系統'
    });
  }

  await tx.reservation.updateMany({
    where: { booking_ref },
    data: {
      billing_status: status.code,
      has_refund: hasRefund,
      paid_persons: paidPersons,
      amount_due: amountDue,
      amount_received: amountReceived,
      is_paid: isPaid,
      total_amount: amountDue,
      paid_at: paidAt,
      payment_method: paymentMethod,
      checkout_unlimited_pax: isPaid ? (bill.summary?.unlimited_pax_total ?? 0) : null,
      checkout_regular_hours: isPaid ? (bill.summary?.regular_hours_total ?? 0) : null,
      discount_amount: bill.summary?.discounts_total ?? 0,
      addons_amount: bill.summary?.addons_total ?? 0
    }
  });

  return { bill, status };
}
