// @ts-check
import { log as auditLog } from '../audit/auditService.js';
import { isPersonPaid } from '../floor/checkInService.js';
import { toTaipeiDateString } from '../../../../shared/time.js';
import { asJsonRecord } from '../booking/bookingHelpers.js';
import { currentRevOf } from './billCoreHelpers.js';
import { saveDraft } from './billDraftService.js';

/**
 * @typedef {import('../booking/bookingHelpers.js').PrismaTx} PrismaTx
 * @typedef {import('./billCoreHelpers.js').DeviceInfo} DeviceInfo
 */

/**
 * Reconcile added_after_payment boards when payments are voided so unsettled boards re-enter normal flow.
 * @param {PrismaTx} tx
 * @param {string} booking_ref
 * @param {string} staffName
 * @param {number | null} staffId
 * @param {DeviceInfo | null | undefined} deviceInfo
 */
export async function reconcileAfterPaymentBoardsOnVoidTx(tx, booking_ref, staffName, staffId, deviceInfo) {
  const afterPayRows = await tx.bookingEquipment.findMany({
    where: { booking_ref, added_after_payment: true }
  });
  if (!afterPayRows.length) return;

  const firstRes = await tx.reservation.findFirst({
    where: { booking_ref, status: { not: 'cancelled' } },
    include: { session: true },
    orderBy: { session: { start_time: 'asc' } }
  });
  if (!firstRes) return;

  const persons = await tx.bookingPerson.findMany({
    where: { booking_ref },
    select: { id: true, person_no: true }
  });
  const personNoById = new Map(persons.map((p) => [p.id, p.person_no]));

  const validSupplements = await tx.payment.findMany({
    where: { booking_ref, status: 'valid', kind: 'supplement' }
  });
  /** @type {Set<string>} */
  const collectedSourceKeys = new Set();
  for (const sup of validSupplements) {
    const bd = asJsonRecord(sup.breakdown_json);
    const pis = Array.isArray(bd.pending_items) ? bd.pending_items : [];
    for (const pi of pis) {
      const piRec = asJsonRecord(pi);
      if (piRec.source_key) collectedSourceKeys.add(String(piRec.source_key));
    }
  }

  /** @type {Map<string, typeof afterPayRows[number]>} */
  const byUnitGroup = new Map();
  for (const row of afterPayRows) {
    const ug = row.unit_group || `single-${row.id}`;
    if (!byUnitGroup.has(ug)) byUnitGroup.set(ug, row);
  }

  /** @type {Set<string>} */
  const sourceKeysToRemove = new Set();
  for (const [ug, repRow] of byUnitGroup.entries()) {
    const pNo = repRow.person_id ? (personNoById.get(repRow.person_id) || 1) : 1;
    const stillPaid = await isPersonPaid(tx, booking_ref, pNo, firstRes);
    if (!stillPaid) {
      if (repRow.unit_group) {
        await tx.bookingEquipment.updateMany({
          where: { booking_ref, unit_group: repRow.unit_group },
          data: { added_after_payment: false }
        });
      } else {
        await tx.bookingEquipment.update({
          where: { id: repRow.id },
          data: { added_after_payment: false }
        });
      }
      const sKey = `board:${ug}`;
      if (!collectedSourceKeys.has(sKey)) {
        sourceKeysToRemove.add(sKey);
      }
    }
  }

  if (sourceKeysToRemove.size > 0) {
    const draft = asJsonRecord(firstRes.checkout_details);
    const prevPending = Array.isArray(draft.pending_supplements) ? draft.pending_supplements : [];
    const nextPending = prevPending.filter((ps) => {
      const psRec = asJsonRecord(ps);
      return !sourceKeysToRemove.has(String(psRec.source_key || ''));
    });
    if (nextPending.length !== prevPending.length) {
      const currentRev = currentRevOf(draft);
      await saveDraft(
        booking_ref,
        currentRev,
        { ...draft, pending_supplements: nextPending },
        staffName || '系統',
        staffId || null,
        deviceInfo || null,
        tx
      );
    }
  }
}

/**
 * Determine if a pass payment belongs to a self-service prepay hold.
 * @param {{ method?: string, breakdown_json?: unknown, pass_json?: unknown } | null | undefined} payment
 * @param {{ pass_holds?: unknown } | null | undefined} prepay
 * @returns {boolean}
 */
export function isSelfPrepayHoldPayment(payment, prepay) {
  if (!payment || payment.method !== 'pass') return false;
  if (asJsonRecord(payment.breakdown_json).source === 'self_prepay') return true;
  if (!prepay) return false;
  const holds = Array.isArray(prepay.pass_holds) ? prepay.pass_holds : [];
  const holdCodes = new Set(holds.map((h) => asJsonRecord(h).pass_code).filter(Boolean));
  const passJsonArr = Array.isArray(payment.pass_json) ? payment.pass_json : [];
  const passCodes = passJsonArr.map((p) => asJsonRecord(p).pass_code);
  return passCodes.length > 0 && passCodes.some((c) => holdCodes.has(c));
}

/**
 * Reopen a verified BookingPrepay back to reported_pending_verify if voiding leaves bill unsettled.
 * @param {PrismaTx} tx
 * @param {{
 *   booking_ref: string,
 *   reason: unknown,
 *   staffName: string,
 *   staffId: number | null,
 *   deviceInfo: DeviceInfo | null | undefined,
 *   statusAfter: { code?: string } | null | undefined
 * }} params
 */
export async function reopenVerifiedPrepayIfUnsettled(
  tx,
  { booking_ref, reason, staffName, staffId, deviceInfo, statusAfter }
) {
  if (statusAfter?.code === 'paid' || statusAfter?.code === 'waived') return;
  const prepay = await tx.bookingPrepay.findUnique({ where: { booking_ref } });
  if (!prepay || prepay.status !== 'verified') return;

  const nowDate = new Date();
  const datePart = toTaipeiDateString(nowDate);
  const timePart = nowDate.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Taipei',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  const noteLine = `${datePart} ${timePart} 作廢入帳，待重新對帳（${staffName}）`;
  const nextNote = prepay.admin_note ? `${prepay.admin_note}\n${noteLine}` : noteLine;

  await tx.bookingPrepay.update({
    where: { booking_ref },
    data: {
      status: 'reported_pending_verify',
      settled_at: null,
      verified_at: null,
      verified_by_name: null,
      received_amount: null,
      overpaid_amount: null,
      admin_note: nextNote
    }
  });

  await auditLog(tx, {
    booking_ref,
    event_type: 'prepay_reopened',
    category: 'status',
    summary: `預付單 ${booking_ref} 因作廢入帳改回待重新對帳`,
    reason: String(reason || '').trim() || undefined,
    staff_name: staffName,
    staff_id: staffId,
    device_id: deviceInfo?.device_id,
    device_label: deviceInfo?.device_label
  });

  await auditLog(tx, {
    booking_ref,
    event_type: 'prepay_received_reset',
    category: 'status',
    summary: `預付單 ${booking_ref} 已清除累計實收金額，待重新核對`,
    reason: String(reason || '').trim() || undefined,
    staff_name: staffName,
    staff_id: staffId,
    device_id: deviceInfo?.device_id,
    device_label: deviceInfo?.device_label
  });
}
