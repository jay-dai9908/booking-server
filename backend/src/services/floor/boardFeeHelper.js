// @ts-check
import { refreshBillingCache, saveDraft } from '../billing/billService.js';
import { toTaipeiDateString, dateOnly } from '../../../../shared/time.js';
import { computeDayInfo } from '../../../../shared/dayType.js';
import { calculateBoardTotal } from '../../../../shared/boardPricing.js';
import { resolveCoveredSessions } from '../../utils/equipmentWindow.js';
import { asJsonRecord, txAsDb } from '../booking/bookingHelpers.js';

/**
 * @typedef {import('../booking/bookingHelpers.js').PrismaTx} PrismaTx
 * @typedef {{ id: number, session_date: Date | string, start_time: string, end_time: string }} SessionSlot
 */

/**
 * Resolve segment start time in ms and covered session slots.
 * @param {PrismaTx} tx
 * @param {{ start_at?: Date | null, covered_sessions?: string[] }} activeSeg
 * @param {Array<{ session?: { session_date?: Date | null } }>} bookingReservations
 * @returns {Promise<{ segStartMs: number, coveredSessions: SessionSlot[], sessionDate: Date | null }>}
 */
export async function resolveBoardSegStartMs(tx, activeSeg, bookingReservations) {
  const sessionDate = bookingReservations[0]?.session?.session_date || null;
  const coveredSessions = /** @type {SessionSlot[]} */ (
    await resolveCoveredSessions(txAsDb(tx), sessionDate, activeSeg.covered_sessions || [])
  );

  let segStartMs;
  if (activeSeg.start_at) {
    segStartMs = new Date(activeSeg.start_at).getTime();
  } else if (coveredSessions.length > 0) {
    const firstSess = coveredSessions[0];
    const dStr = typeof firstSess.session_date === 'string'
      ? firstSess.session_date.slice(0, 10)
      : toTaipeiDateString(firstSess.session_date);
    segStartMs = new Date(`${dStr}T${firstSess.start_time}:00+08:00`).getTime();
  } else {
    segStartMs = Date.now();
  }
  return { segStartMs, coveredSessions, sessionDate };
}

/**
 * Resolve floor day equipment pricing context.
 * @param {PrismaTx} tx
 * @param {Date | string | null} sessionDate
 * @param {boolean} [bookingIsSelfService]
 * @returns {Promise<{ isSelfService: boolean, priceType: 'weekday' | 'holiday' }>}
 */
export async function resolveFloorDayEquipmentContext(tx, sessionDate, bookingIsSelfService = false) {
  if (!sessionDate) {
    return { isSelfService: Boolean(bookingIsSelfService), priceType: 'weekday' };
  }
  const ymd = typeof sessionDate === 'string'
    ? sessionDate.slice(0, 10)
    : toTaipeiDateString(sessionDate);
  const dailySetting = await tx.dailySetting.findUnique({
    where: { date: dateOnly(ymd) }
  });
  const isSelfService = Boolean(bookingIsSelfService || dailySetting?.is_self_service);
  const dayInfo = computeDayInfo({ date: ymd, dailySetting, bookableSessionCount: 1 });
  return {
    isSelfService,
    priceType: dayInfo.price_type === 'holiday' ? 'holiday' : 'weekday'
  };
}

/**
 * Locate a board unit_group inside a computed bill snapshot.
 * @param {Record<string, unknown> | null | undefined} bill
 * @param {string} unitGroup
 * @returns {{ person: Record<string, unknown> | null, unit: Record<string, unknown> | null }}
 */
export function findBoardInBill(bill, unitGroup) {
  const persons = Array.isArray(bill?.persons) ? /** @type {Array<Record<string, unknown>>} */ (bill.persons) : [];
  for (const p of persons) {
    const board = asJsonRecord(p.board);
    const units = Array.isArray(board.units) ? /** @type {Array<Record<string, unknown>>} */ (board.units) : [];
    const unit = units.find((u) => u.unit_group === unitGroup);
    if (unit) {
      return { person: p, unit };
    }
  }
  return { person: null, unit: null };
}

/**
 * Compute and record pending_supplements for a returned after-payment board rental.
 * @param {PrismaTx} tx
 * @param {string} booking_ref
 * @param {string} unit_group
 * @param {Date | string} endAt
 * @param {{ staffName?: string, staffId?: number | null, deviceInfo?: { device_id?: string | null, device_label?: string | null } | null }} [opts]
 */
export async function computeAfterPaymentBoardFee(
  tx,
  booking_ref,
  unit_group,
  endAt,
  { staffName = '系統', staffId = null, deviceInfo = null } = {}
) {
  const db = txAsDb(tx);
  const segments = await tx.bookingEquipment.findMany({
    where: { booking_ref, unit_group },
    orderBy: { segment_no: 'asc' }
  });
  if (!segments.length || !segments.some((s) => s.added_after_payment === true)) {
    return null;
  }

  const activeSegments = segments.filter((s) => s.ended_reason !== 'person_removed');
  if (!activeSegments.length) return null;

  const reservations = await tx.reservation.findMany({
    where: { booking_ref, status: { not: 'cancelled' } },
    include: { session: true },
    orderBy: { session: { start_time: 'asc' } }
  });
  const firstRes = reservations[0];
  const lastRes = reservations[reservations.length - 1];
  if (!firstRes) return null;

  const sessionDate = firstRes.session.session_date;
  const dStr = typeof sessionDate === 'string'
    ? String(sessionDate).slice(0, 10)
    : toTaipeiDateString(sessionDate);
  const bookingStartDt = new Date(`${dStr}T${firstRes.session.start_time}:00+08:00`);
  let bookingEndDt = new Date(`${dStr}T${lastRes.session.end_time}:00+08:00`);
  if (bookingEndDt <= bookingStartDt) {
    bookingEndDt = new Date(bookingEndDt.getTime() + 24 * 60 * 60 * 1000);
  }

  let personNo = 1;
  if (activeSegments[0].person_id) {
    const bp = await tx.bookingPerson.findUnique({
      where: { id: activeSegments[0].person_id },
      select: { person_no: true }
    });
    if (bp?.person_no) personNo = bp.person_no;
  }

  const endDt = endAt instanceof Date ? endAt : new Date(endAt);
  const pauses = await tx.boardPause.findMany({
    where: { unit_group },
    orderBy: { started_at: 'asc' }
  });
  const globalSetting = await tx.globalSetting.findFirst();
  const discountConfig = {
    enabled: globalSetting?.equipment_discount_enabled ?? true,
    buy_hours: globalSetting?.equipment_discount_buy_hours ?? 3,
    free_hours: globalSetting?.equipment_discount_free_hours ?? 1,
    tier2_enabled: globalSetting?.equipment_discount2_enabled ?? false,
    tier2_buy_hours: globalSetting?.equipment_discount2_buy_hours ?? 8,
    tier2_free_hours: globalSetting?.equipment_discount2_free_hours ?? 4,
    stackable: globalSetting?.equipment_discount_stackable ?? true
  };
  const graceMinutes = globalSetting?.board_swap_grace_minutes ?? 10;

  const capVals = activeSegments
    .map((s) => s.daily_cap_snapshot)
    .filter((v) => v !== null && v !== undefined && Number.isFinite(Number(v)))
    .map(Number);
  const dailyCap = capVals.length > 0 ? Math.max(...capVals) : null;

  const mappedSegs = activeSegments.map((s) => {
    const startDt = s.start_at ? new Date(s.start_at) : bookingStartDt;
    const segEnd = s.end_at ? new Date(s.end_at) : endDt;
    return {
      equipment_id: s.equipment_id,
      name: s.equipment_name_snapshot,
      rate: s.unit_rate ?? 60,
      hours: 0,
      start_at: startDt.toISOString(),
      end_at: segEnd.toISOString(),
      effective_end_at: segEnd.toISOString(),
      ended_reason: s.ended_reason || 'returned',
      bill_until_return: true
    };
  });

  const calc = calculateBoardTotal({
    segments: mappedSegs,
    pauses,
    discountConfig,
    now: endDt,
    dailyCap,
    graceMinutes
  });
  const amount = Math.max(0, Math.round(calc.total || 0));
  const sourceKey = `board:${unit_group}`;

  const validSupplements = await tx.payment.findMany({
    where: { booking_ref, status: 'valid', kind: 'supplement' }
  });
  const alreadyCollected = validSupplements.some((pay) => {
    const breakdown = asJsonRecord(pay.breakdown_json);
    const items = Array.isArray(breakdown.pending_items) ? breakdown.pending_items : [];
    return items.some((pi) => asJsonRecord(pi).source_key === sourceKey);
  });
  if (alreadyCollected) {
    return { unit_group, person_no: personNo, source_key: sourceKey, amount, skippedBecauseCollected: true };
  }

  const currentDraft = asJsonRecord(firstRes.checkout_details);
  const currentRev = Number.isInteger(currentDraft.rev) ? /** @type {number} */ (currentDraft.rev) : 0;
  const prevPending = Array.isArray(currentDraft.pending_supplements)
    ? /** @type {Array<Record<string, unknown>>} */ (currentDraft.pending_supplements)
    : [];

  if (amount <= 0) {
    if (prevPending.some((ps) => ps?.source_key === sourceKey)) {
      const nextDraft = {
        ...currentDraft,
        pending_supplements: prevPending.filter((ps) => ps?.source_key !== sourceKey)
      };
      await saveDraft(booking_ref, currentRev, nextDraft, staffName, staffId, deviceInfo, db);
      await refreshBillingCache(db, booking_ref);
    }
    return { unit_group, person_no: personNo, source_key: sourceKey, amount: 0 };
  }

  const firstStartDt = mappedSegs[0]?.start_at ? new Date(mappedSegs[0].start_at) : endDt;
  /** @param {Date} d */
  const fmtHHmm = (d) =>
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Taipei',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(d);
  const boardNames = [...new Set(activeSegments.map((s) => s.equipment_name_snapshot).filter(Boolean))].join('/');
  const label = `智能板加租 ${boardNames || '智能板'} ${fmtHHmm(firstStartDt)}–${fmtHHmm(endDt)}`;

  const existingSame = prevPending.find((ps) => ps?.source_key === sourceKey);
  if (
    existingSame &&
    Number(existingSame.person_no) === personNo &&
    Number(existingSame.amount) === amount &&
    existingSame.source_type === 'board_addon'
  ) {
    return { unit_group, person_no: personNo, source_key: sourceKey, amount };
  }

  const nextPending = [
    ...prevPending.filter((ps) => ps?.source_key !== sourceKey),
    {
      person_no: personNo,
      source_key: sourceKey,
      source_type: 'board_addon',
      label,
      amount,
      computed_until: endDt.toISOString()
    }
  ];
  await saveDraft(
    booking_ref,
    currentRev,
    { ...currentDraft, pending_supplements: nextPending },
    staffName,
    staffId,
    deviceInfo,
    db
  );
  await refreshBillingCache(db, booking_ref);
  return { unit_group, person_no: personNo, source_key: sourceKey, amount, label };
}
