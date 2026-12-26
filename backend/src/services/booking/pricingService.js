// @ts-check
import { evaluatePromoCode } from '../../controllers/checkoutController.js';
import { resolveEffectiveDailyRates } from '../../../../shared/selfService.js';
import { dateOnly } from '../../../../shared/time.js';
import { getDayInfo } from '../calendar/dayType.js';
import { txAsDb } from './bookingHelpers.js';

/** @typedef {import('./bookingHelpers.js').PrismaTx} PrismaTx */

/**
 * Format session objects into a merged, continuous timeRange string
 * e.g. "10:00 - 12:00" or "10:00 - 11:00, 14:00 - 15:00"
 * @param {Array<{ start_time?: string | null, end_time?: string | null }>} [sessions]
 * @returns {string}
 */
export const formatSessionsToTimeRange = (sessions = []) => {
  if (!Array.isArray(sessions) || sessions.length === 0) return '';
  const sorted = [...sessions].sort((a, b) => (a.start_time || '').localeCompare(b.start_time || ''));
  /** @type {Array<{ start_time?: string | null, end_time?: string | null }>} */
  const blocks = [];
  /** @type {{ start_time?: string | null, end_time?: string | null } | null} */
  let currentBlock = null;

  for (const s of sorted) {
    if (!currentBlock) {
      currentBlock = { start_time: s.start_time, end_time: s.end_time };
    } else if (s.start_time === currentBlock.end_time) {
      currentBlock.end_time = s.end_time;
    } else {
      blocks.push(currentBlock);
      currentBlock = { start_time: s.start_time, end_time: s.end_time };
    }
  }
  if (currentBlock) blocks.push(currentBlock);

  return blocks.map((b) => `${b.start_time} - ${b.end_time}`).join(', ');
};

/**
 * Resolve effective daily pricing rates for a session date.
 * @param {PrismaTx} tx
 * @param {Date | string} sessionDate
 */
export const getEffectiveDailyRates = async (tx, sessionDate) => {
  const dOnly = dateOnly(sessionDate);
  const [dailySetting, dayInfo, globalSetting, pricePeriods] = await Promise.all([
    tx.dailySetting.findUnique({
      where: { date: dOnly }
    }),
    getDayInfo(txAsDb(tx), dOnly),
    tx.globalSetting.findUnique({
      where: { id: 1 }
    }),
    tx.pricePeriod.findMany({
      where: {
        is_active: true,
        start_date: { lte: dOnly },
        end_date: { gte: dOnly }
      }
    })
  ]);

  return resolveEffectiveDailyRates({
    globalSetting,
    dailySetting,
    dayInfo,
    pricePeriods,
    date: dOnly
  });
};

/**
 * Calculate total seating amount based on pricing rules.
 * @param {PrismaTx} tx
 * @param {Date | string} sessionDate
 * @param {number} pax
 * @param {number} sessionCount
 * @param {boolean} is_unlimited
 * @returns {Promise<number>}
 */
export const calculateTotalAmount = async (tx, sessionDate, pax, sessionCount, is_unlimited) => {
  const { hourly_price, unlimited_price, allow_unlimited } = await getEffectiveDailyRates(tx, sessionDate);

  const perPaxHourlyCost = Math.round(hourly_price * sessionCount);
  const calculatedHourlyTotal = pax * perPaxHourlyCost;
  const calculatedUnlimitedTotal = pax * unlimited_price;

  if (is_unlimited && allow_unlimited) {
    return calculatedUnlimitedTotal;
  }
  if (allow_unlimited) {
    return Math.min(calculatedHourlyTotal, calculatedUnlimitedTotal);
  }
  return calculatedHourlyTotal;
};

/**
 * Master unified order recalculation engine.
 * Ensures seating fees (with unlimited auto-cap), equipment fees (with buy/free discounts & daily caps),
 * addon amounts, and valid promo discounts are never wiped or desynchronized across operations.
 * @param {PrismaTx} txOrPrisma
 * @param {string} booking_ref
 * @returns {Promise<number>}
 */
export const recalculateReservationTotal = async (txOrPrisma, booking_ref) => {
  const reservations = await txOrPrisma.reservation.findMany({
    where: { booking_ref, status: 'confirmed' },
    include: { session: true }
  });
  if (!reservations || reservations.length === 0) return 0;
  const firstRes = reservations[0];
  if (firstRes.is_amount_manual) {
    return firstRes.total_amount;
  }

  const sessionDate = firstRes.session.session_date;
  const pax = firstRes.pax;
  const is_unlimited = Boolean(firstRes.is_unlimited);
  const baseSeatingPrice = await calculateTotalAmount(txOrPrisma, sessionDate, pax, reservations.length, is_unlimited);

  const eqRecords = await txOrPrisma.bookingEquipment.findMany({
    where: { booking_ref }
  });
  const equipmentTotal = eqRecords.reduce((sum, e) => sum + (e.subtotal_price || 0), 0);
  const addonsAmount = firstRes.addons_amount || 0;
  const subtotalBeforeDiscount = baseSeatingPrice + equipmentTotal + addonsAmount;

  let discountAmount = firstRes.discount_amount || 0;
  if (firstRes.promo_code) {
    try {
      const { hourly_price } = await getEffectiveDailyRates(txOrPrisma, sessionDate);
      const promoEval = await evaluatePromoCode(txOrPrisma, {
        code: firstRes.promo_code,
        session_date: sessionDate,
        pax,
        hours: reservations.length,
        is_unlimited,
        base_amount: subtotalBeforeDiscount,
        hourly_price,
        user_id: firstRes.user_id,
        skip_usage_check: true,
        seating_amount: baseSeatingPrice,
        equipment_amount: equipmentTotal
      });
      if (promoEval.valid) {
        discountAmount = promoEval.discount_amount;
      }
    } catch (err) {
      console.warn(`[recalculateReservationTotal] Promo re-eval failed for ${booking_ref}:`, err);
    }
  }

  const finalTotal = Math.max(0, subtotalBeforeDiscount - discountAmount);

  await txOrPrisma.reservation.updateMany({
    where: { booking_ref },
    data: {
      total_amount: finalTotal,
      discount_amount: discountAmount
    }
  });

  return finalTotal;
};
