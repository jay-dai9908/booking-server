// @ts-check
import { loadSeatedOccupants, syncWalkInSeatHolds } from '../seating/layoutService.js';
import { log as auditLog } from '../audit/auditService.js';
import { refreshBillingCache } from '../billing/billService.js';
import { toTaipeiDateString } from '../../../../shared/time.js';
import { asJsonRecord, txAsDb } from '../booking/bookingHelpers.js';

/**
 * @typedef {import('../booking/bookingHelpers.js').PrismaTx} PrismaTx
 */

/**
 * Close any open TimerPause rows on a person at closeAtDt and return pause duration in seconds.
 * @param {PrismaTx} tx
 * @param {{ id: number, pauses?: Array<{ started_at: Date, ended_at?: Date | null }> }} person
 * @param {Date} closeAtDt
 * @returns {Promise<number>}
 */
export async function closeOpenPersonPausesTx(tx, person, closeAtDt) {
  const openPauses = (person.pauses || []).filter((pa) => !pa.ended_at);
  let pauseDurationSec = 0;
  if (openPauses.length > 0) {
    const earliestStartMs = Math.min(...openPauses.map((pa) => new Date(pa.started_at).getTime()));
    pauseDurationSec = Math.max(0, Math.floor((closeAtDt.getTime() - earliestStartMs) / 1000));
    await tx.timerPause.updateMany({
      where: { person_id: person.id, ended_at: null },
      data: { ended_at: closeAtDt }
    });
  }
  return pauseDurationSec;
}

/**
 * Execute transactional undo_leave_all timer action.
 * @param {PrismaTx} tx
 * @param {{
 *   booking_ref: string,
 *   now: Date,
 *   staffName: string,
 *   staffId: number | null,
 *   deviceInfo: { device_id?: string | null, device_label?: string | null } | null
 * }} params
 */
export async function executeUndoLeaveAllTx(tx, { booking_ref, now, staffName, staffId, deviceInfo }) {
  const db = txAsDb(tx);
  const reservations = await tx.reservation.findMany({
    where: { booking_ref, status: { not: 'cancelled' } },
    include: { session: true },
    orderBy: { session: { start_time: 'asc' } }
  });
  if (!reservations.length) {
    throw { status: 404, message: '找不到此筆預約' };
  }
  const firstRes = reservations[0];
  const bookingDateStr = toTaipeiDateString(firstRes.session.session_date);
  const todayStr = toTaipeiDateString(now);
  if (bookingDateStr !== todayStr) {
    throw { status: 409, code: 'NOT_TODAY', message: '只能取消當天的全組離場' };
  }
  if (firstRes.attendance !== 'completed') {
    throw { status: 409, code: 'NOT_COMPLETED', message: '這組目前不是已離場狀態' };
  }
  const validPayCount = await tx.payment.count({
    where: { booking_ref, status: 'valid', kind: { in: ['charge', 'waive'] } }
  });
  if (validPayCount > 0) {
    throw { status: 409, code: 'ALREADY_PAID', message: '這組已有收款或免收紀錄，不能取消全組離場' };
  }

  const activePersons = await tx.bookingPerson.findMany({
    where: { booking_ref, status: 'active' },
    orderBy: { person_no: 'asc' }
  });
  const [lastGroupLeft, lastUndone] = await Promise.all([
    tx.accountingEvent.findFirst({
      where: { booking_ref, event_type: 'group_left' },
      orderBy: { id: 'desc' }
    }),
    tx.accountingEvent.findFirst({
      where: { booking_ref, event_type: 'group_leave_undone' },
      orderBy: { id: 'desc' }
    })
  ]);

  /** @type {number[]} */
  let restorePersonNos = [];
  if (lastGroupLeft) {
    const undoneAfter = asJsonRecord(lastUndone?.after_json);
    const alreadyUndone = Boolean(
      lastUndone && (
        lastUndone.id > lastGroupLeft.id ||
        undoneAfter.group_left_id === lastGroupLeft.id
      )
    );
    if (alreadyUndone) {
      throw { status: 409, code: 'ALREADY_UNDONE', message: '已經復原過這一次全組離場' };
    }
    const leftAfter = asJsonRecord(lastGroupLeft.after_json);
    const rawNos = Array.isArray(leftAfter.person_nos) ? leftAfter.person_nos : [];
    const activeSet = new Set(activePersons.map((ap) => ap.person_no));
    restorePersonNos = rawNos.map(Number).filter((n) => activeSet.has(n));
  } else {
    if (lastUndone) {
      throw { status: 409, code: 'ALREADY_UNDONE', message: '已經復原過這一次全組離場' };
    }
    const endedPersons = activePersons.filter((ap) => ap.timer_ended_at != null);
    if (endedPersons.length > 0) {
      const maxSec = Math.max(
        ...endedPersons.map((ap) => Math.floor(new Date(/** @type {Date} */ (ap.timer_ended_at)).getTime() / 1000))
      );
      restorePersonNos = endedPersons
        .filter((ap) => Math.floor(new Date(/** @type {Date} */ (ap.timer_ended_at)).getTime() / 1000) === maxSec)
        .map((ap) => ap.person_no);
    }
  }

  if (restorePersonNos.length === 0) {
    throw { status: 409, code: 'NOTHING_TO_UNDO', message: '找不到可復原的離場人員' };
  }

  const seatsToRestore = /** @type {string[]} */ (
    activePersons
      .filter((ap) => restorePersonNos.includes(ap.person_no) && ap.seat_code && !String(ap.seat_code).startsWith('WAIT-'))
      .map((ap) => ap.seat_code)
  );
  if (seatsToRestore.length > 0) {
    const occupied = await loadSeatedOccupants(db, bookingDateStr, { excludeBookingRef: booking_ref });
    const conflictSeats = [...new Set(seatsToRestore.filter((sc) => Boolean(occupied[sc])))];
    if (conflictSeats.length > 0) {
      throw {
        status: 409,
        code: 'SEAT_OCCUPIED',
        conflicts: conflictSeats,
        message: `座位 ${conflictSeats.join('、')} 已被其他組使用，無法取消全組離場`
      };
    }
  }

  await tx.bookingPerson.updateMany({
    where: { booking_ref, person_no: { in: restorePersonNos }, status: 'active' },
    data: { timer_ended_at: null, left_at: null }
  });
  await tx.reservation.updateMany({
    where: { booking_ref, status: { not: 'cancelled' } },
    data: { attendance: 'checked_in' }
  });
  await auditLog(tx, {
    booking_ref,
    event_type: 'group_leave_undone',
    category: 'seating',
    summary: `取消全組離場（第 ${restorePersonNos.join('、')} 位回到計時）`,
    after_json: {
      group_left_id: lastGroupLeft?.id || null,
      person_nos: restorePersonNos,
      at: now.toISOString()
    },
    staff_name: staffName,
    staff_id: staffId,
    device_id: deviceInfo?.device_id || null,
    device_label: deviceInfo?.device_label || null
  });
  await refreshBillingCache(db, booking_ref);
  const holdRes = await syncWalkInSeatHolds(db, booking_ref, now);
  return { holdRes };
}
