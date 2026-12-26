// @ts-check
import { Prisma } from '@prisma/client';
import prisma from '../../prismaClient.js';
import { evaluatePromoCode } from '../../controllers/checkoutController.js';
import { redeemPromo, releasePromo } from '../promo/redemption.js';
import { log as auditLog } from '../audit/auditService.js';
import { asJsonRecord } from '../booking/bookingHelpers.js';
import { currentRevOf } from './billCoreHelpers.js';
import { getBookingBill, refreshBillingCache } from './billDraftService.js';

/**
 * @typedef {import('./billCoreHelpers.js').ReqUser} ReqUser
 * @typedef {import('./billCoreHelpers.js').DeviceInfo} DeviceInfo
 */

/**
 * Add promo code onto a booking bill server-side (Round 34 Item 2).
 * @param {string} booking_ref
 * @param {{ code?: string, base_rev?: number | null }} params
 * @param {ReqUser | null | undefined} staffUser
 * @param {DeviceInfo | null | undefined} deviceInfo
 */
export async function addPromoToBill(booking_ref, { code, base_rev }, staffUser, deviceInfo) {
  const staffName = staffUser?.name || '門市人員';
  const staffId = staffUser?.id || null;
  const cleanCode = (code || '').trim().toUpperCase();
  if (!cleanCode) {
    throw { status: 400, message: '請輸入折扣碼' };
  }

  return await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${booking_ref}))`;

    const reservations = await tx.reservation.findMany({
      where: { booking_ref, status: { not: 'cancelled' } }
    });
    if (!reservations.length) {
      throw { status: 404, message: '找不到此筆預約' };
    }

    const currentDetails = reservations[0].checkout_details;
    const currentRev = currentRevOf(currentDetails);
    if (base_rev !== undefined && base_rev !== null && Number(base_rev) !== currentRev) {
      throw {
        status: 409,
        code: 'REV_CONFLICT',
        message: '另一台裝置剛改過這筆帳，已重新載入'
      };
    }

    const currentData = await getBookingBill(booking_ref, tx);
    const existingPromos = Array.isArray(currentData.draft?.order_promos)
      ? /** @type {Array<Record<string, unknown>>} */ (currentData.draft.order_promos)
      : [];
    if (existingPromos.some((op) => String(op?.code || '').trim().toUpperCase() === cleanCode)) {
      throw {
        status: 409,
        code: 'PROMO_ALREADY_APPLIED',
        message: `優惠碼 ${cleanCode} 已經套用在此帳單上`
      };
    }

    const billPersons = /** @type {Array<{ person_no: number, is_paid?: boolean, status?: string, base_amount?: number, entry?: { mode?: string, amount?: number }, board?: { amount?: number } }>} */ (
      currentData.bill?.persons || []
    );
    const unpaidPersons = billPersons.filter((p) => !p.is_paid && p.status !== 'removed');
    if (unpaidPersons.length === 0) {
      throw { status: 400, message: '沒有未付款的人員，無法套用優惠碼' };
    }

    const allUnlimited = unpaidPersons.every((p) => p.entry?.mode === 'unlimited');
    const allHourly = unpaidPersons.every((p) => p.entry?.mode !== 'unlimited');
    const hasMixedModes = !allUnlimited && !allHourly;

    const unpaidBase = unpaidPersons.reduce((s, p) => s + (p.base_amount || 0), 0);
    const unpaidSeating = unpaidPersons.reduce((s, p) => s + (p.entry?.amount || 0), 0);
    const unpaidBoard = unpaidPersons.reduce((s, p) => s + (p.board?.amount || 0), 0);
    const bookedHours = Math.max(1, (currentData.booking?.booked_minutes || 60) / 60);

    const evalRes = await evaluatePromoCode(tx, {
      code: cleanCode,
      session_date: currentData.booking?.session_date,
      pax: unpaidPersons.length,
      hours: bookedHours,
      is_unlimited: allUnlimited,
      has_mixed_modes: hasMixedModes,
      base_amount: unpaidBase,
      hourly_price: currentData.pricing?.hourly,
      user_id: reservations[0].user_id,
      is_pos: true,
      skip_usage_check: false,
      exclude_booking_ref: booking_ref,
      seating_amount: unpaidSeating,
      equipment_amount: unpaidBoard,
      persons: unpaidPersons.map((p) => ({
        person_no: p.person_no,
        entry_amount: p.entry?.amount || 0,
        board_amount: p.board?.amount || 0,
        base_amount: p.base_amount || 0
      }))
    });

    if (!evalRes.valid) {
      throw { status: 400, message: evalRes.error || '折扣碼無效或未達門檻' };
    }

    const defaultSplitMode = currentData.draft?.split_mode || currentData.rules?.default_split_mode || 'proportional';
    const nextPromos = [
      ...existingPromos,
      {
        ...evalRes.rule,
        split_mode: defaultSplitMode
      }
    ];
    const updatedRev = currentRev + 1;
    const draftToSave = {
      ...currentData.draft,
      version: 2,
      order_promos: nextPromos,
      rev: updatedRev,
      updated_at: new Date().toISOString(),
      updated_by: staffName
    };

    await tx.reservation.updateMany({
      where: { booking_ref },
      data: { checkout_details: /** @type {Prisma.InputJsonValue} */ (draftToSave) }
    });

    await refreshBillingCache(tx, booking_ref);

    const nextPromoCodeStr = [...new Set(nextPromos.map((op) => op?.code).filter(Boolean))].join(',') || null;
    await tx.reservation.updateMany({
      where: { booking_ref },
      data: { promo_code: nextPromoCodeStr }
    });

    await auditLog(tx, {
      booking_ref,
      event_type: 'promo_applied',
      category: 'amount',
      summary: `套用優惠碼 ${evalRes.rule.code}（折抵 NT$${evalRes.discount_amount}）`,
      amount: -evalRes.discount_amount,
      after_json: { code: evalRes.rule.code, discount_amount: evalRes.discount_amount },
      staff_name: staffName,
      staff_id: staffId,
      device_id: deviceInfo?.device_id,
      device_label: deviceInfo?.device_label
    });

    const finalData = await getBookingBill(booking_ref, tx);
    return {
      bill: finalData.bill,
      draft: draftToSave,
      billInput: finalData.billInput,
      rev: updatedRev
    };
  });
}

/**
 * Remove promo code from a booking bill server-side (Round 34 Item 2).
 * @param {string} booking_ref
 * @param {{ code?: string, base_rev?: number | null }} params
 * @param {ReqUser | null | undefined} staffUser
 * @param {DeviceInfo | null | undefined} deviceInfo
 */
export async function removePromoFromBill(booking_ref, { code, base_rev }, staffUser, deviceInfo) {
  const staffName = staffUser?.name || '門市人員';
  const staffId = staffUser?.id || null;
  const cleanCode = decodeURIComponent(code || '').trim().toUpperCase();
  if (!cleanCode) {
    throw { status: 400, message: '請指定要移除的優惠碼' };
  }

  return await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${booking_ref}))`;

    const reservations = await tx.reservation.findMany({
      where: { booking_ref, status: { not: 'cancelled' } }
    });
    if (!reservations.length) {
      throw { status: 404, message: '找不到此筆預約' };
    }

    const currentDetails = reservations[0].checkout_details;
    const currentRev = currentRevOf(currentDetails);
    if (base_rev !== undefined && base_rev !== null && Number(base_rev) !== currentRev) {
      throw {
        status: 409,
        code: 'REV_CONFLICT',
        message: '另一台裝置剛改過這筆帳，已重新載入'
      };
    }

    const currentData = await getBookingBill(booking_ref, tx);
    const existingPromos = Array.isArray(currentData.draft?.order_promos)
      ? /** @type {Array<Record<string, unknown>>} */ (currentData.draft.order_promos)
      : [];
    const targetPromo = existingPromos.find(
      (op) => String(op?.code || '').trim().toUpperCase() === cleanCode
    );
    if (!targetPromo) {
      throw { status: 404, message: `帳單未套用優惠碼 ${cleanCode}` };
    }

    const nextPromos = existingPromos.filter(
      (op) => String(op?.code || '').trim().toUpperCase() !== cleanCode
    );
    const updatedRev = currentRev + 1;
    const draftToSave = {
      ...currentData.draft,
      version: 2,
      order_promos: nextPromos,
      rev: updatedRev,
      updated_at: new Date().toISOString(),
      updated_by: staffName
    };

    await tx.reservation.updateMany({
      where: { booking_ref },
      data: { checkout_details: /** @type {Prisma.InputJsonValue} */ (draftToSave) }
    });

    await refreshBillingCache(tx, booking_ref);

    const nextPromoCodeStr = [...new Set(nextPromos.map((op) => op?.code).filter(Boolean))].join(',') || null;
    await tx.reservation.updateMany({
      where: { booking_ref },
      data: { promo_code: nextPromoCodeStr }
    });

    const billPersons = /** @type {Array<{ is_frozen?: boolean, is_paid?: boolean, promos?: Array<Record<string, unknown>>, shares?: Array<Record<string, unknown>> }>} */ (
      currentData.bill?.persons || []
    );
    const usedInFrozenPaid = billPersons
      .filter((p) => p.is_frozen || p.is_paid)
      .some(
        (p) =>
          (p.promos || []).some((pr) => String(pr?.code || '').trim().toUpperCase() === cleanCode) ||
          (p.shares || []).some((sh) => sh?.source_key === `promo:${cleanCode}`)
      );
    if (!usedInFrozenPaid) {
      let targetPromoId = targetPromo.promo_id ?? null;
      if (targetPromoId == null) {
        const foundPromo = await tx.promoCode.findUnique({ where: { code: cleanCode }, select: { id: true } });
        targetPromoId = foundPromo?.id ?? null;
      }
      if (targetPromoId != null) {
        await releasePromo(tx, {
          booking_ref,
          promo_id: Number(targetPromoId),
          reason: 'promo_removed_from_bill'
        });
      }
    }

    await auditLog(tx, {
      booking_ref,
      event_type: 'promo_removed',
      category: 'amount',
      summary: `移除優惠碼 ${cleanCode}`,
      before_json: { code: cleanCode, rule: asJsonRecord(targetPromo) },
      staff_name: staffName,
      staff_id: staffId,
      device_id: deviceInfo?.device_id,
      device_label: deviceInfo?.device_label
    });

    const finalData = await getBookingBill(booking_ref, tx);
    return {
      bill: finalData.bill,
      draft: draftToSave,
      billInput: finalData.billInput,
      rev: updatedRev
    };
  });
}
