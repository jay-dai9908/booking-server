// @ts-check
import prisma from '../../prismaClient.js';
import { computePassTenderValue, resolvePassCheckoutEffect } from '../../../../shared/passValue.js';
import { validatePassUsage } from './passTender.js';
import { getDayInfo } from '../calendar/dayType.js';
import { txAsDb } from '../booking/bookingHelpers.js';
import { getBookingBill } from './billDraftService.js';

/**
 * @typedef {import('../booking/bookingHelpers.js').PrismaTx} PrismaTx
 */

/**
 * Plan pass tenders on server without mutating quota or payment records.
 * @param {PrismaTx} [txOrPrisma]
 * @param {{
 *   booking_ref?: string,
 *   bill?: Record<string, unknown> | null,
 *   pricing?: { hourly?: number } | null,
 *   targetPersonNos?: Array<number | string>,
 *   pass_tenders?: Array<{ user_pass_id?: number | string, person_no?: number | string, units?: number | string }>,
 *   reservation?: { user_id?: number, session?: { session_date?: Date | string } | null, session_date?: Date | string } | null
 * }} [params]
 */
export async function planPassTenders(txOrPrisma = prisma, {
  booking_ref = '',
  bill = null,
  pricing = null,
  targetPersonNos = [],
  pass_tenders = [],
  reservation = null
} = {}) {
  const normalizedNos = Array.isArray(targetPersonNos)
    ? targetPersonNos.map(Number).filter((n) => !Number.isNaN(n))
    : [];
  const billPersons = /** @type {Array<{ person_no: number, total?: number } & Record<string, unknown>>} */ (
    Array.isArray(bill?.persons) ? bill.persons : []
  );
  const targetPersons = billPersons.filter((p) => normalizedNos.includes(p.person_no));
  const grossDue = targetPersons.reduce((sum, p) => sum + (p.total || 0), 0);

  if (!Array.isArray(pass_tenders) || pass_tenders.length === 0 || targetPersons.length === 0) {
    return {
      tenders: [],
      gross_due: grossDue,
      total_discount: 0,
      net_due: grossDue
    };
  }

  const firstRes = reservation || await txOrPrisma.reservation.findFirst({
    where: { booking_ref, status: { not: 'cancelled' } },
    include: { session: true }
  });
  const firstResObj = /** @type {{ session?: { session_date?: Date | string } | null, session_date?: Date | string } | null} */ (
    firstRes
  );
  const rawSessionDate = firstResObj?.session?.session_date || firstResObj?.session_date || new Date();
  const sessionDate = rawSessionDate instanceof Date ? rawSessionDate : new Date(rawSessionDate);
  const dayInfo = await getDayInfo(txAsDb(txOrPrisma), sessionDate);

  /** @type {Set<number>} */
  const usedPassIds = new Set();
  /** @type {Map<number, number>} */
  const personCovered = new Map();
  const plannedTenders = [];
  let totalDiscount = 0;

  for (const pt of pass_tenders) {
    const passId = Number(pt?.user_pass_id);
    if (!passId || usedPassIds.has(passId)) {
      throw { status: 422, message: '同一次收款不能重複使用同一張卡券' };
    }
    usedPassIds.add(passId);

    const pass = await txOrPrisma.userPass.findUnique({
      where: { id: passId },
      include: { plan: true }
    });
    if (!pass) {
      throw { status: 422, message: '找不到卡券' };
    }
    if (firstRes && pass.user_id !== firstRes.user_id) {
      throw { status: 422, message: '此卡券不屬於此預約會員' };
    }

    const effect = resolvePassCheckoutEffect(pass.plan?.checkout_effect, pass.pass_type);
    const effectiveUnits = effect === 'entry_full' ? 1 : (Number(pt.units) || 1);

    const validation = validatePassUsage(pass, {
      date: sessionDate,
      units: effectiveUnits,
      priceType: dayInfo.price_type
    });
    if (!validation.usable) {
      throw { status: 422, message: validation.reason };
    }

    const tenderPersonNo = Number(pt?.person_no);
    if (!Number.isInteger(tenderPersonNo) || !normalizedNos.includes(tenderPersonNo)) {
      throw { status: 422, message: '卡券對應的人不在這次收款名單' };
    }
    const pBill = targetPersons.find((p) => p.person_no === tenderPersonNo);
    if (!pBill) {
      throw { status: 422, message: '卡券對應的人不在這次收款名單' };
    }
    const alreadyCovered = personCovered.get(pBill.person_no) || 0;
    const rawValue = computePassTenderValue({
      checkout_effect: pass.plan?.checkout_effect,
      pass_type: pass.pass_type,
      checkout_scope: pass.plan?.checkout_scope,
      discount_percent: pass.plan?.discount_percent,
      checkout_value: pass.plan?.checkout_value,
      units: effectiveUnits,
      person: pBill,
      hourly_price: pricing?.hourly || 150,
      already_covered: alreadyCovered
    });

    const remainingOrderDue = Math.max(0, grossDue - totalDiscount);
    const value = Math.min(rawValue, remainingOrderDue);
    personCovered.set(pBill.person_no, alreadyCovered + value);
    totalDiscount += value;

    plannedTenders.push({
      user_pass_id: pass.id,
      person_no: pBill.person_no,
      units: effectiveUnits,
      value,
      pass,
      plan_name: pass.plan_name_snapshot,
      pass_type: pass.pass_type,
      pass_code: pass.pass_code
    });
  }

  return {
    tenders: plannedTenders,
    gross_due: grossDue,
    total_discount: totalDiscount,
    net_due: Math.max(0, grossDue - totalDiscount)
  };
}

/**
 * Quote endpoint helper for POST /api/billing/:booking_ref/pass-quote.
 * @param {string} booking_ref
 * @param {{ person_nos?: Array<number | string>, pass_tenders?: Array<{ user_pass_id?: number | string, person_no?: number | string, units?: number | string }> }} [payload]
 */
export async function quotePassTenders(booking_ref, payload = {}) {
  const { person_nos = [], pass_tenders = [] } = payload || {};
  const billData = await getBookingBill(booking_ref, prisma);
  const { bill, pricing } = billData;
  const normalizedNos = Array.isArray(person_nos)
    ? person_nos.map(Number).filter((n) => !Number.isNaN(n))
    : [];

  const planned = await planPassTenders(prisma, {
    booking_ref,
    bill,
    pricing,
    targetPersonNos: normalizedNos,
    pass_tenders: Array.isArray(pass_tenders) ? pass_tenders : []
  });

  return {
    gross_due: planned.gross_due,
    net_due: planned.net_due,
    total_discount: planned.total_discount,
    tenders: planned.tenders.map(({ user_pass_id, person_no, units, value, plan_name, pass_type }) => ({
      user_pass_id,
      person_no,
      units,
      value,
      plan_name,
      pass_type
    }))
  };
}
