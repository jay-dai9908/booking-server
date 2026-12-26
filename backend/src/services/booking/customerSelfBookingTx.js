// @ts-check
import { Prisma } from '@prisma/client';
import { getBookingBill } from '../billing/billService.js';
import { redeemPromo } from '../promo/redemption.js';
import { deductPass } from '../billing/passTender.js';
import { assignPoolAccount } from '../selfService/poolAccountService.js';
import { log as auditLog } from '../audit/auditService.js';
import {
  ensureKioskSetting,
  computeSelfServiceQuote,
  settleSelfServiceBooking,
  settleSelfServicePassPayments,
  makePrepayError
} from '../selfService/prepayService.js';
import { earliestEntry, ironText, extractSelfRuleConfig } from '../../../../shared/selfService.js';
import { toTaipeiDateString } from '../../../../shared/time.js';
import { getEffectiveDailyRates } from './pricingService.js';
import { applyMovableSeatUpdates } from './seatMutationService.js';
import { buildPrepayQuoteResponse, txAsDb } from './bookingHelpers.js';

/**
 * @typedef {import('./bookingHelpers.js').PrismaTx} PrismaTx
 */

/**
 * Execute transactional self-service reservation creation (quote, pool, pass holds, promo, bill verification).
 * @param {PrismaTx} tx
 * @param {{
 *   booking_ref: string,
 *   userId: number,
 *   isStaffAccount: boolean,
 *   parsedPax: number,
 *   session_ids: number[],
 *   sessionDate: Date,
 *   dateStr: string,
 *   sortedRequestedSessions: Array<{ id: number, session_date: Date, start_time: string, end_time: string }>,
 *   dailySetting: { is_self_service?: boolean, iron_mode?: string | null, iron_date?: Date | null, iron_time?: string | null },
 *   allocUpdates: Array<{ booking_ref?: string, assigned_seats?: string[] }>,
 *   mySeats: string[],
 *   forceSplit: boolean,
 *   is_unlimited: boolean,
 *   cleanCustomerNote: string | null,
 *   body: Record<string, unknown>,
 *   getBillFn?: typeof getBookingBill
 * }} params
 * @returns {Promise<Record<string, unknown>>}
 */
export async function executeSelfServiceBookingTx(tx, params) {
  const {
    booking_ref,
    userId,
    isStaffAccount,
    parsedPax,
    session_ids,
    sessionDate,
    dateStr,
    sortedRequestedSessions,
    dailySetting,
    allocUpdates,
    mySeats,
    forceSplit,
    is_unlimited,
    cleanCustomerNote,
    body,
    getBillFn = getBookingBill
  } = params;

  const db = txAsDb(tx);
  const prepayPayload = /** @type {Record<string, unknown>} */ (body.prepay || {});
  const kioskSetting = await ensureKioskSetting(db);
  const dailyRates = await getEffectiveDailyRates(tx, sessionDate);

  const quote = await computeSelfServiceQuote(db, {
    userId,
    requestedSessions: sortedRequestedSessions,
    dailySetting,
    dailyRates,
    kioskSetting,
    pax: parsedPax,
    isUnlimited: is_unlimited,
    equipments: Array.isArray(body.equipments) ? body.equipments : [],
    promoCode: body.promo_code ? String(body.promo_code) : null,
    passUses: Array.isArray(prepayPayload.pass_uses) ? prepayPayload.pass_uses : [],
    strict: true,
    skipUsageCheck: false
  });

  if (
    prepayPayload.expected_transfer_amount !== undefined &&
    prepayPayload.expected_transfer_amount !== null &&
    Number(prepayPayload.expected_transfer_amount) !== quote.transfer_amount
  ) {
    throw makePrepayError('AMOUNT_CHANGED', '預約金額已變動，請確認最新金額後再送出', 409, {
      quote: buildPrepayQuoteResponse(quote)
    });
  }

  /** @type {string | null} */
  let paymentMethodCode = null;
  /** @type {string | null} */
  let selectedBankInfo = null;
  /** @type {string | null} */
  let assignedPoolAccount = null;
  /** @type {string | null} */
  let assignedPoolUrl = null;
  let isSelfCashMethod = false;

  if (quote.transfer_amount > 0) {
    const transferInput = /** @type {Record<string, unknown>} */ (
      prepayPayload.transfer && typeof prepayPayload.transfer === 'object' ? prepayPayload.transfer : {}
    );
    paymentMethodCode = (transferInput.payment_method_code || transferInput.code || null)
      ? String(transferInput.payment_method_code || transferInput.code)
      : null;
    const rawBankInfo = transferInput.selected_bank_info || transferInput.bank_info || null;
    selectedBankInfo = rawBankInfo != null ? String(rawBankInfo) : null;
    if (!paymentMethodCode) {
      throw makePrepayError('PREPAY_REQUIRED', '請選擇付款方式', 400);
    }

    const methodCfg = await tx.paymentMethodConfig.findUnique({
      where: { code: String(paymentMethodCode) }
    });
    if (!methodCfg || !methodCfg.is_enabled || !methodCfg.enabled_for_self_service) {
      throw makePrepayError('PREPAY_REQUIRED', '選擇的付款方式無效或未啟用', 400);
    }

    isSelfCashMethod = methodCfg.method_type === 'SELF_CASH' || methodCfg.code === 'self_cash';

    if (!isSelfCashMethod) {
      if (!quote.transfer_open) {
        throw makePrepayError('PREPAY_DEADLINE_PASSED', '已超過半自助日匯款期限，無法成立需要匯款的預約', 409);
      }

      // Serialize concurrent self-service bookings from the same member before counting unpaid orders
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;

      if (!isStaffAccount) {
        const maxUnpaid = kioskSetting.max_unpaid_self_bookings ?? 2;
        const todayDateObj = new Date(`${toTaipeiDateString(new Date())}T00:00:00.000Z`);
        const candidatePrepays = await tx.bookingPrepay.findMany({
          where: {
            user_id: userId,
            status: { in: ['pending_payment', 'reported_pending_verify', 'mismatch'] }
          },
          select: { booking_ref: true }
        });
        let unpaidCount = 0;
        if (candidatePrepays.length > 0) {
          const activeUnpaidRefs = await tx.reservation.findMany({
            where: {
              booking_ref: { in: candidatePrepays.map((p) => p.booking_ref) },
              status: 'confirmed',
              session: { session_date: { gte: todayDateObj } }
            },
            distinct: ['booking_ref'],
            select: { booking_ref: true }
          });
          unpaidCount = activeUnpaidRefs.length;
        }
        if (unpaidCount >= maxUnpaid) {
          throw makePrepayError('TOO_MANY_UNPAID', `待付款或待對帳的半自助預約已達上限（${maxUnpaid} 筆）`, 409);
        }
      }

      const needsPoolAccount =
        methodCfg.method_type === 'POOL_ACCOUNT' || methodCfg.code === 'ctbc_pool';
      if (needsPoolAccount) {
        const allocated = await assignPoolAccount(tx, {
          userId,
          orderRef: booking_ref,
          paymentMethodCode: methodCfg.code,
          maxHolds: 2,
          checkHoldLimit: !isStaffAccount,
          holdLimitMessage: '您目前已有 2 筆待付款並佔用專屬收款帳號的訂單／預約，請先完成匯款回報，或聯繫門市人員協助！'
        });
        if (!allocated) {
          throw makePrepayError('NO_POOL_ACCOUNT', '目前專屬收款帳號已發完，請改選其他匯款方式', 409);
        }
        assignedPoolAccount = allocated.accountNumber;
        assignedPoolUrl = allocated.paymentUrl;
      }
    }
  }

  // Deduct punch card holds immediately upon reservation submission
  /** @type {Array<{ user_pass_id: number, pass_code: string, plan_name: string, units: number, person_nos: number[], remaining_after: number }>} */
  const passHolds = [];
  const holdUseDateStr = toTaipeiDateString(sessionDate);
  for (const hold of quote.pass_holds_plan) {
    const updatedPass = await deductPass(tx, {
      user_pass_id: hold.user_pass_id,
      units: hold.units,
      booking_ref,
      payment_no: null,
      person_no: null,
      staff_name: '半自助預約',
      source: 'self_service_prepay',
      date: sessionDate
    });
    await auditLog(tx, {
      booking_ref,
      event_type: 'pass_held',
      category: 'pass',
      summary: `半自助預約扣卡 · ${hold.plan_name || '計次卡'} · ${hold.units} 次 · 使用日 ${holdUseDateStr}`,
      after_json: {
        user_pass_id: hold.user_pass_id,
        units: hold.units,
        remaining_after: updatedPass.remaining_quota
      },
      staff_name: 'customer',
      device_label: '線上預約'
    });
    passHolds.push({
      user_pass_id: hold.user_pass_id,
      pass_code: hold.pass_code,
      plan_name: hold.plan_name,
      units: hold.units,
      person_nos: hold.person_nos,
      remaining_after: updatedPass.remaining_quota
    });
  }

  const appliedPromoCode = quote.promo?.code || null;
  const appliedDiscountAmount = quote.promo?.discount || 0;
  if (quote.promo?.promo_row?.id) {
    try {
      await redeemPromo(tx, {
        promo: quote.promo.promo_row,
        booking_ref,
        user_id: userId,
        channel: 'self'
      });
    } catch (redeemErr) {
      const rErr = /** @type {{ error?: string, message?: string }} */ (redeemErr || {});
      throw makePrepayError('PROMO_ERROR', rErr.error || rErr.message || '優惠碼已達使用上限', 400);
    }
  }

  await applyMovableSeatUpdates(tx, allocUpdates);

  const resRowsData = session_ids.map((sessionId) => ({
    booking_ref,
    session_id: sessionId,
    user_id: userId,
    pax: parsedPax,
    status: 'confirmed',
    assigned_seats: mySeats,
    is_force_split: forceSplit === true,
    is_unlimited: is_unlimited,
    is_self_service: true,
    total_amount: quote.total_amount,
    promo_code: appliedPromoCode,
    discount_amount: appliedDiscountAmount,
    checkout_details: /** @type {Prisma.InputJsonValue} */ (quote.draft),
    customer_note: cleanCustomerNote
  }));

  const createdRes = await tx.reservation.createMany({ data: resRowsData });

  if (quote.equipmentRecordsSpec.length > 0) {
    await tx.bookingEquipment.createMany({
      data: quote.equipmentRecordsSpec.map((eq) => ({
        booking_ref,
        equipment_id: eq.equipment_id,
        equipment_name_snapshot: eq.equipment_name_snapshot,
        quantity: eq.quantity,
        rental_hours: eq.rental_hours,
        unit_rate: eq.unit_rate,
        daily_cap_snapshot: eq.daily_cap_snapshot ?? null,
        subtotal_price: eq.subtotal_price,
        covered_sessions: eq.covered_sessions
      }))
    });
  }

  // Authoritative amount verification against persisted getBookingBill
  const authoritativeBillData = await getBillFn(booking_ref, db);
  const authoritativeTotal = authoritativeBillData.bill?.summary?.amount_due ?? quote.total_amount;

  if (authoritativeTotal !== quote.total_amount) {
    console.error('[createReservation] Self-service quote differed from getBookingBill; aborting:', {
      booking_ref,
      quoteTotal: quote.total_amount,
      billTotal: authoritativeTotal
    });
    const passCover = quote.total_amount - quote.transfer_amount;
    const recalculatedTransfer = Math.max(0, authoritativeTotal - passCover);
    throw makePrepayError('AMOUNT_CHANGED', '預約金額已變動，請確認最新金額後再送出', 409, {
      quote: buildPrepayQuoteResponse(quote, {
        total_amount: authoritativeTotal,
        transfer_amount: recalculatedTransfer
      })
    });
  }

  let createdPrepay = await tx.bookingPrepay.create({
    data: {
      booking_ref,
      user_id: userId,
      total_amount: quote.total_amount,
      pass_persons: quote.pass_persons,
      pass_holds: passHolds,
      pricing_snapshot: {
        hourly: dailyRates.hourly_price,
        unlimited: dailyRates.unlimited_price,
        allow_unlimited: dailyRates.allow_unlimited,
        is_weekend: dailyRates.is_weekend
      },
      amount_due: quote.transfer_amount,
      status: isSelfCashMethod ? 'pay_at_store' : 'pending_payment',
      deadline_at: isSelfCashMethod ? null : quote.deadline_at,
      payment_method_code: paymentMethodCode,
      selected_bank_info: selectedBankInfo,
      assigned_pool_account: assignedPoolAccount,
      assigned_pool_url: assignedPoolUrl,
      agreed_terms_at: new Date()
    }
  });

  if (quote.transfer_amount === 0) {
    const settleResult = await settleSelfServiceBooking(tx, {
      booking_ref,
      staffName: '系統'
    });
    createdPrepay = settleResult.prepay;
  } else if (isSelfCashMethod && passHolds.length > 0) {
    await settleSelfServicePassPayments(tx, {
      booking_ref,
      prepay: createdPrepay,
      staffName: '系統'
    });
  }

  const [allDaySess, selfCashMethod] = await Promise.all([
    tx.session.findMany({
      where: { session_date: sessionDate },
      select: { end_time: true }
    }),
    tx.paymentMethodConfig.findFirst({
      where: {
        is_enabled: true,
        enabled_for_self_service: true,
        OR: [{ method_type: 'SELF_CASH' }, { code: 'self_cash' }]
      },
      select: { id: true }
    })
  ]);
  const maxDayEnd = allDaySess.reduce((mx, s) => (s.end_time > mx ? s.end_time : mx), '') ||
    sortedRequestedSessions[sortedRequestedSessions.length - 1].end_time;
  const openAt = earliestEntry(
    sortedRequestedSessions[0].start_time,
    kioskSetting.early_minutes ?? 30
  );
  const iText = ironText({
    iron_mode: dailySetting.iron_mode,
    iron_date: dailySetting.iron_date,
    iron_time: dailySetting.iron_time || null,
    date: dateStr
  });

  return {
    booking_ref,
    count: createdRes.count,
    pax: parsedPax,
    is_unlimited,
    session_date: dateStr,
    start_time: sortedRequestedSessions[0].start_time,
    end_time: sortedRequestedSessions[sortedRequestedSessions.length - 1].end_time,
    sessions: sortedRequestedSessions,
    assigned_seats: mySeats,
    total_amount: quote.total_amount,
    promo_code: appliedPromoCode,
    discount_amount: appliedDiscountAmount,
    requested_sessions: sortedRequestedSessions,
    is_self_service: true,
    prepay: createdPrepay,
    self_info: {
      open_at: openAt,
      earliest_entry: openAt,
      until: maxDayEnd,
      iron_time: dailySetting.iron_time || null,
      iron_text: iText,
      early_minutes: kioskSetting.early_minutes ?? 30,
      prepay_deadline_hour: kioskSetting.prepay_deadline_hour ?? 12,
      cash_open: Boolean(selfCashMethod),
      rule_config: extractSelfRuleConfig(kioskSetting?.guide_config_json)
    }
  };
}
