// @ts-check
import { Prisma } from '@prisma/client';
import { calculateEquipmentChargeableHours } from '../../utils/equipmentPricing.js';
import { resolveEquipmentWindow } from '../../utils/equipmentWindow.js';
import { evaluatePromoCode } from '../../controllers/checkoutController.js';
import { getBookingBill, buildInitialDraft } from '../billing/billService.js';
import { redeemPromo } from '../promo/redemption.js';
import { isEquipmentOpenForDay, resolveEquipmentTerms } from '../../../../shared/selfService.js';
import { computeDayInfo } from '../../../../shared/dayType.js';
import { calculateTotalAmount, getEffectiveDailyRates } from './pricingService.js';
import { applyMovableSeatUpdates } from './seatMutationService.js';
import { computeBookedHours, txAsDb } from './bookingHelpers.js';

/**
 * @typedef {import('./bookingHelpers.js').PrismaTx} PrismaTx
 */

/**
 * Execute transactional regular (non-self-service) reservation creation.
 * @param {PrismaTx} tx
 * @param {{
 *   booking_ref: string,
 *   userId: number,
 *   parsedPax: number,
 *   session_ids: number[],
 *   sessionDate: Date,
 *   dateStr: string,
 *   requestedSessions: Array<{ id: number, session_date: Date, start_time: string, end_time: string }>,
 *   sortedRequestedSessions: Array<{ id: number, session_date: Date, start_time: string, end_time: string }>,
 *   dailySetting: { is_self_service?: boolean } | null,
 *   allocUpdates: Array<{ booking_ref?: string, assigned_seats?: string[] }>,
 *   mySeats: string[],
 *   forceSplit: boolean,
 *   is_unlimited: boolean,
 *   cleanCustomerNote: string | null,
 *   body: Record<string, unknown>
 * }} params
 * @returns {Promise<Record<string, unknown>>}
 */
export async function executeRegularBookingTx(tx, params) {
  const {
    booking_ref,
    userId,
    parsedPax,
    session_ids,
    sessionDate,
    dateStr,
    requestedSessions,
    sortedRequestedSessions,
    dailySetting,
    allocUpdates,
    mySeats,
    forceSplit,
    is_unlimited,
    cleanCustomerNote,
    body
  } = params;

  const equipments = /** @type {Array<{ equipment_id: string, quantity?: unknown, rental_hours?: unknown, start_session_id?: unknown }> | undefined} */ (
    body.equipments
  );
  let totalEquipmentFee = 0;
  /** @type {Array<{
   *   booking_ref: string,
   *   equipment_id: string,
   *   equipment_name_snapshot: string,
   *   quantity: number,
   *   rental_hours: number,
   *   unit_rate: number,
   *   daily_cap_snapshot: number | null,
   *   subtotal_price: number,
   *   covered_sessions: string[]
   * }>} */
  const newEquipmentRecords = [];

  if (Array.isArray(equipments) && equipments.length > 0) {
    const allConfigs = await tx.equipmentConfig.findMany();
    /** @type {Record<string, typeof allConfigs[number]>} */
    const configMap = {};
    allConfigs.forEach((c) => {
      configMap[c.id] = c;
    });

    const globalSetting = await tx.globalSetting.findUnique({ where: { id: 1 } });
    const allowExceedPax = globalSetting?.allow_equipment_exceed_pax === true;
    const discountConfig = {
      enabled: globalSetting ? globalSetting.equipment_discount_enabled !== false : true,
      buy_hours: globalSetting?.equipment_discount_buy_hours ?? 3,
      free_hours: globalSetting?.equipment_discount_free_hours ?? 1,
      stackable: globalSetting ? globalSetting.equipment_discount_stackable !== false : true,
      tier2_enabled: !!globalSetting?.equipment_discount2_enabled,
      tier2_buy_hours: globalSetting?.equipment_discount2_buy_hours ?? 8,
      tier2_free_hours: globalSetting?.equipment_discount2_free_hours ?? 4
    };

    const sortedReqSessions = [...requestedSessions].sort((a, b) => a.start_time.localeCompare(b.start_time));

    // Verify concurrent boards against pax quota across all covered sessions
    if (!allowExceedPax) {
      for (const session of sortedReqSessions) {
        let concurrentBoards = 0;
        for (const eq of equipments) {
          if (eq.equipment_id === 'bring_own') continue;
          const qty = parseInt(String(eq.quantity), 10) || 0;
          if (qty <= 0) continue;
          const config = configMap[eq.equipment_id];
          const minHours = config?.min_contiguous_hours || 2;
          const { windowSessions } = resolveEquipmentWindow(sortedReqSessions, eq, minHours);
          if (windowSessions.some((ws) => ws.id === session.id)) {
            concurrentBoards += qty;
          }
        }
        if (concurrentBoards > parsedPax) {
          throw new Error('EQUIPMENT_EXCEED_PAX');
        }
      }
    }

    // Pre-fetch all confirmed reservations and their equipment on this date to verify stock
    const dateReservations = await tx.reservation.findMany({
      where: {
        session: { session_date: sessionDate },
        status: 'confirmed'
      },
      include: { session: true }
    });
    const activeBookingRefs = Array.from(new Set(dateReservations.map((r) => r.booking_ref)));
    const bookedEquipments = await tx.bookingEquipment.findMany({
      where: { booking_ref: { in: activeBookingRefs } }
    });

    const priceType = computeDayInfo({ date: dateStr, dailySetting, bookableSessionCount: 1 }).price_type;
    /** @type {Record<string, number>} */
    const requestUsage = {};

    for (const eq of equipments) {
      const qty = parseInt(String(eq.quantity), 10) || 0;
      if (qty <= 0) continue;

      const config = configMap[eq.equipment_id];
      if (!config) continue;

      if (eq.equipment_id !== 'bring_own' && config.visibility_status !== 'ACTIVE') {
        throw new Error(`EQUIPMENT_UNAVAILABLE:智能板「${config.name}」目前維護中，暫停借用。`);
      }
      if (!isEquipmentOpenForDay(config, { isSelfService: false, priceType })) {
        throw new Error(`EQUIPMENT_UNAVAILABLE:智能板「${config.name}」於此營業日未開放租借。`);
      }

      const terms = resolveEquipmentTerms(config, { isSelfService: false, priceType });
      const minHours = config.min_contiguous_hours || 2;
      const { rentalHours, windowSessions, coveredSessions: eqCoveredSessions } =
        resolveEquipmentWindow(sortedReqSessions, eq, minHours);

      // Real-time stock verification across each covered session
      if (eq.equipment_id !== 'bring_own') {
        const totalStock = terms.stock ?? 0;
        for (const sess of windowSessions) {
          const sessTimeStr = `${sess.start_time}-${sess.end_time}`;
          const usageKey = `${eq.equipment_id}|${sess.start_time}`;
          let bookedInThisSession = 0;
          for (const be of bookedEquipments) {
            if (be.equipment_id !== eq.equipment_id) continue;
            let isCovered = false;
            if (Array.isArray(be.covered_sessions) && be.covered_sessions.length > 0) {
              isCovered = be.covered_sessions.some(
                (cs) => cs === sess.start_time || cs === sessTimeStr || cs.startsWith(sess.start_time)
              );
            } else {
              const bRes = dateReservations.filter((r) => r.booking_ref === be.booking_ref);
              isCovered = bRes.some((r) => r.session?.start_time === sess.start_time);
            }
            if (isCovered) {
              bookedInThisSession += be.quantity;
            }
          }

          if (bookedInThisSession + (requestUsage[usageKey] || 0) + qty > totalStock) {
            throw new Error(
              `EQUIPMENT_OUT_OF_STOCK:智能板「${config.name}」在 ${sess.start_time} 時段庫存不足（僅剩 ${Math.max(0, totalStock - bookedInThisSession - (requestUsage[usageKey] || 0))} 台）`
            );
          }
        }
        for (const sess of windowSessions) {
          const usageKey = `${eq.equipment_id}|${sess.start_time}`;
          requestUsage[usageKey] = (requestUsage[usageKey] || 0) + qty;
        }
      }

      const chargeableHours = calculateEquipmentChargeableHours(rentalHours, discountConfig);

      const singlePrice = (terms.daily_cap != null && terms.daily_cap > 0)
        ? Math.min(terms.hourly_rate * chargeableHours, terms.daily_cap)
        : (terms.hourly_rate * chargeableHours);
      const subtotal = singlePrice * qty;
      totalEquipmentFee += subtotal;

      newEquipmentRecords.push({
        booking_ref,
        equipment_id: eq.equipment_id,
        equipment_name_snapshot: config.name,
        quantity: qty,
        rental_hours: rentalHours,
        unit_rate: terms.hourly_rate,
        daily_cap_snapshot: terms.daily_cap ?? null,
        subtotal_price: subtotal,
        covered_sessions: eqCoveredSessions
      });
    }
  }

  const dailyRates = await getEffectiveDailyRates(tx, sessionDate);
  const { hourly_price } = dailyRates;
  const pricingSnapshot = {
    hourly: dailyRates.hourly_price,
    unlimited: dailyRates.unlimited_price,
    allow_unlimited: dailyRates.allow_unlimited,
    is_weekend: dailyRates.is_weekend,
    captured_at: new Date().toISOString()
  };
  const bookedHours = computeBookedHours(sortedRequestedSessions, session_ids.length);
  const baseSeatingPrice = await calculateTotalAmount(tx, sessionDate, parsedPax, bookedHours, is_unlimited);
  const subtotalAmount = baseSeatingPrice + totalEquipmentFee;

  // Promo code evaluation if provided by customer
  /** @type {string | null} */
  let appliedPromoCode = null;
  let appliedPromoRule = null;
  let appliedDiscountAmount = 0;
  if (body.promo_code && String(body.promo_code).trim()) {
    const promoEval = await evaluatePromoCode(tx, {
      code: String(body.promo_code),
      session_date: sessionDate,
      pax: parsedPax,
      hours: session_ids.length,
      is_unlimited,
      base_amount: subtotalAmount,
      hourly_price,
      user_id: userId,
      seating_amount: baseSeatingPrice,
      equipment_amount: totalEquipmentFee
    });
    if (!promoEval.valid) {
      throw new Error(`PROMO_ERROR:${promoEval.error}`);
    }
    appliedPromoCode = promoEval.promo.code;
    appliedPromoRule = promoEval.rule;
    appliedDiscountAmount = promoEval.discount_amount;
    try {
      await redeemPromo(tx, {
        promo: promoEval.promo,
        booking_ref,
        user_id: userId,
        channel: 'online'
      });
    } catch (redeemErr) {
      const rErr = /** @type {{ error?: string, message?: string }} */ (redeemErr || {});
      throw new Error(`PROMO_ERROR:${rErr.error || rErr.message || '優惠碼已達使用上限'}`);
    }
  }

  const totalAmount = Math.max(0, subtotalAmount - appliedDiscountAmount);
  const initialDraft = buildInitialDraft({
    pax: parsedPax,
    isUnlimited: is_unlimited,
    promoRule: appliedPromoRule
  });

  const newReservationsData = session_ids.map((sessionId) => ({
    booking_ref,
    session_id: sessionId,
    user_id: userId,
    pax: parsedPax,
    status: 'confirmed',
    assigned_seats: mySeats,
    is_force_split: forceSplit === true,
    is_unlimited: is_unlimited,
    total_amount: totalAmount,
    promo_code: appliedPromoCode,
    discount_amount: appliedDiscountAmount,
    checkout_details: /** @type {Prisma.InputJsonValue} */ (initialDraft),
    customer_note: cleanCustomerNote,
    pricing_snapshot: pricingSnapshot
  }));

  await applyMovableSeatUpdates(tx, allocUpdates);

  const newReservations = await tx.reservation.createMany({
    data: newReservationsData
  });

  if (newEquipmentRecords.length > 0) {
    await tx.bookingEquipment.createMany({
      data: newEquipmentRecords
    });
  }

  const { bill: verifiedBill } = await getBookingBill(booking_ref, txAsDb(tx));
  if (
    (verifiedBill?.summary?.amount_due ?? 0) !== totalAmount ||
    (verifiedBill?.summary?.discounts_total ?? 0) !== appliedDiscountAmount
  ) {
    throw new Error(
      `BILL_MISMATCH: expected total=${totalAmount} discount=${appliedDiscountAmount}, got due=${verifiedBill?.summary?.amount_due} discount=${verifiedBill?.summary?.discounts_total}`
    );
  }

  return {
    booking_ref,
    count: newReservations.count,
    assigned_seats: mySeats,
    total_amount: totalAmount,
    promo_code: appliedPromoCode,
    discount_amount: appliedDiscountAmount,
    requested_sessions: sortedRequestedSessions
  };
}
