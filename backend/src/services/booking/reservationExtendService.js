// @ts-check
import prisma from '../../prismaClient.js';
import { allocateSeats } from '../../utils/SeatAllocator.js';
import {
  loadAllocatorContext,
  getActiveLayoutForDate,
  lockDaySessionsAndSeats,
  loadActiveSeatHolds,
  seatHoldsToPinnedReservations,
  syncWalkInSeatHolds
} from '../seating/layoutService.js';
import { assertNoSeatCollisions } from '../seating/allocator.js';
import { isPersonPaid } from '../floor/checkInService.js';
import { log as auditLog } from '../audit/auditService.js';
import { saveDraft, refreshBillingCache } from '../billing/billService.js';
import { getAdminDeviceInfo } from '../../utils/deviceParser.js';
import { toTaipeiDateString } from '../../../../shared/time.js';
import { assertDateBookable, bookableSessionWhere } from '../calendar/sessionFilters.js';
import displayBus from '../display/displayBus.js';
import { getEffectiveDailyRates, recalculateReservationTotal } from './pricingService.js';
import { applyMovableSeatUpdates, reshuffleAfterSeatChange } from './seatMutationService.js';
import { asJsonRecord, asServiceError, cloneReservationRow, txAsDb } from './bookingHelpers.js';

/**
 * @typedef {import('./bookingHelpers.js').ApiRequest} ApiRequest
 * @typedef {import('./bookingHelpers.js').ApiResponse} ApiResponse
 */

/**
 * Extend an existing reservation with contiguous sessions and compute any pending supplements.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export const extendReservation = async (req, res) => {
  const { booking_ref } = req.params;
  const body = req.body || {};
  const { session_ids, extendMode, forceSplit } = body;
  const staffName = req.user?.name || '門市人員';
  const staffId = req.user?.id || null;
  const deviceInfo = getAdminDeviceInfo(req);

  if (!Array.isArray(session_ids) || session_ids.length === 0) {
    return res.status(400).json({ error: '請至少選擇一個加時時段', code: 'SESSIONS_REQUIRED' });
  }

  const uniqueSessionIds = [...new Set(session_ids.map(Number).filter(Number.isInteger))];
  if (uniqueSessionIds.length !== session_ids.length || uniqueSessionIds.length === 0) {
    return res.status(400).json({ error: '選取的時段格式不正確或有重複', code: 'SESSIONS_REQUIRED' });
  }

  try {
    const sessionsPre = await prisma.session.findMany({
      where: { id: { in: uniqueSessionIds } },
      select: { id: true, session_date: true, closed_at: true }
    });
    if (sessionsPre.length !== uniqueSessionIds.length) {
      return res.status(404).json({ error: '找不到選擇的時段，請重新整理後再試', code: 'SESSION_NOT_FOUND' });
    }
    if (sessionsPre.some((s) => Boolean(s.closed_at))) {
      return res.status(409).json({ error: '這個時段已關閉', code: 'SESSION_CLOSED' });
    }
    const extendDateStr = toTaipeiDateString(sessionsPre[0].session_date);

    const result = await prisma.$transaction(async (tx) => {
      const db = txAsDb(tx);
      await lockDaySessionsAndSeats(db, extendDateStr);
      await assertDateBookable(db, extendDateStr, { isAdmin: true });
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${booking_ref}))`;

      const existingReservations = await tx.reservation.findMany({
        where: { booking_ref, status: 'confirmed' },
        include: { session: true },
        orderBy: { session: { start_time: 'asc' } }
      });

      if (existingReservations.length === 0) {
        throw { status: 404, code: 'RESERVATION_NOT_FOUND', message: '找不到原本的預約' };
      }

      const baseReservation = existingReservations[0];
      if (baseReservation.attendance === 'completed' || baseReservation.attendance === 'no_show') {
        throw { status: 409, code: 'ATTENDANCE_NOT_EXTENDABLE', message: '已離場或未到的預約不能加時' };
      }

      const bookingDateStr = toTaipeiDateString(baseReservation.session.session_date);

      const sessions = await tx.session.findMany({
        where: { id: { in: uniqueSessionIds } },
        include: {
          reservations: {
            where: {
              status: 'confirmed',
              OR: [{ attendance: null }, { attendance: { notIn: ['completed', 'no_show'] } }]
            },
            select: { pax: true, assigned_seats: true }
          }
        },
        orderBy: { start_time: 'asc' }
      });

      if (sessions.length !== uniqueSessionIds.length) {
        throw { status: 404, code: 'SESSION_NOT_FOUND', message: '找不到選擇的時段，請重新整理後再試' };
      }
      if (sessions.some((s) => Boolean(s.closed_at))) {
        throw { status: 409, code: 'SESSION_CLOSED', message: '這個時段已關閉' };
      }

      if (sessions.some((s) => toTaipeiDateString(s.session_date) !== bookingDateStr)) {
        throw { status: 400, code: 'CROSS_DATE_EXTEND', message: '加時只能加同一天的時段' };
      }

      const existingSessIdSet = new Set(existingReservations.map((r) => r.session_id));
      const dupSession = sessions.find((s) => existingSessIdSet.has(s.id));
      if (dupSession) {
        throw {
          status: 409,
          code: 'DUPLICATE_SESSION',
          message: `${dupSession.start_time.slice(0, 5)} 這個時段已經在這筆預約裡`
        };
      }

      // Check contiguity: all new sessions form one block immediately before or after existing sessions
      const allDaySessions = await tx.session.findMany({
        where: { session_date: baseReservation.session.session_date, ...bookableSessionWhere() },
        orderBy: { start_time: 'asc' },
        select: { id: true, start_time: true, end_time: true }
      });
      const indexById = new Map(allDaySessions.map((s, idx) => [s.id, idx]));
      const existingIndices = existingReservations
        .map((r) => indexById.get(r.session_id))
        .filter((i) => i !== undefined)
        .sort((a, b) => /** @type {number} */ (a) - /** @type {number} */ (b));
      const newIndices = sessions
        .map((s) => indexById.get(s.id))
        .filter((i) => i !== undefined)
        .sort((a, b) => /** @type {number} */ (a) - /** @type {number} */ (b));

      let newIsContiguous = newIndices.length === sessions.length;
      for (let i = 1; i < newIndices.length; i++) {
        if (/** @type {number} */ (newIndices[i]) !== /** @type {number} */ (newIndices[i - 1]) + 1) {
          newIsContiguous = false;
          break;
        }
      }
      const existMinIdx = /** @type {number} */ (existingIndices[0]);
      const existMaxIdx = /** @type {number} */ (existingIndices[existingIndices.length - 1]);
      const newMinIdx = /** @type {number} */ (newIndices[0]);
      const newMaxIdx = /** @type {number} */ (newIndices[newIndices.length - 1]);
      const attachesToExisting = existingIndices.length > 0 && (
        newMaxIdx === existMinIdx - 1 || newMinIdx === existMaxIdx + 1
      );
      if (!newIsContiguous || !attachesToExisting) {
        throw { status: 400, code: 'NON_CONTIGUOUS_EXTEND', message: '加時的時段要和原本的時段相連' };
      }

      const { pax, assigned_seats } = baseReservation;

      const checkedInRes = existingReservations.find((r) => r.attendance === 'checked_in') || existingReservations.find((r) => r.attendance != null);
      const inheritedAttendance = checkedInRes ? checkedInRes.attendance : (baseReservation.attendance || null);
      const inheritedCheckedInAt = checkedInRes ? checkedInRes.checked_in_at : (baseReservation.checked_in_at || null);

      const paidRes = existingReservations.find((r) => r.is_paid) || baseReservation;
      const inheritedIsPaid = paidRes.is_paid || false;
      const inheritedPaidAt = paidRes.paid_at || null;
      const inheritedIsAmountManual = baseReservation.is_amount_manual || false;

      if (inheritedAttendance) {
        await tx.reservation.updateMany({
          where: { booking_ref, status: 'confirmed' },
          data: {
            attendance: inheritedAttendance,
            checked_in_at: inheritedCheckedInAt
          }
        });
      }

      /** @type {string[]} */
      let mySeats = [];

      const [allCurrentReservations, activeHolds] = await Promise.all([
        tx.reservation.findMany({
          where: {
            session_id: { in: uniqueSessionIds },
            status: 'confirmed',
            OR: [{ attendance: null }, { attendance: { notIn: ['completed', 'no_show'] } }]
          }
        }),
        loadActiveSeatHolds(db, uniqueSessionIds, { excludeBookingRef: booking_ref })
      ]);

      if (extendMode === 'force_wait') {
        let maxWait = 0;
        for (const r of allCurrentReservations) {
          if (r.assigned_seats) {
            for (const seat of r.assigned_seats) {
              if (seat.startsWith('WAIT-')) {
                const num = parseInt(seat.replace('WAIT-', ''), 10);
                if (!isNaN(num) && num > maxWait) maxWait = num;
              }
            }
          }
        }
        let waitCounter = maxWait + 1;
        for (let i = 0; i < pax; i++) {
          mySeats.push(`WAIT-${waitCounter++}`);
        }
      } else {
        for (const session of sessions) {
          const bookedPax = session.reservations.reduce((sum, r) => sum + r.pax, 0);
          const heldPax = activeHolds
            .filter((h) => h.session_id === session.id)
            .reduce((sum, h) => sum + h.pax, 0);
          const activeLayout = await getActiveLayoutForDate(tx, session.session_date);
          const layoutSeats = /** @type {Array<{ is_active?: boolean }>} */ (activeLayout?.seats || []);
          const layoutCapacity = (activeLayout?.capacity && activeLayout.capacity > 0)
            ? activeLayout.capacity
            : (layoutSeats.filter((s) => s.is_active).length || 16);
          if (layoutCapacity - bookedPax - heldPax < pax) {
            throw { status: 400, code: 'INSUFFICIENT_SEATS', message: '所選時段的座位不夠' };
          }
        }

        if (extendMode === 'keep_seat') {
          mySeats = assigned_seats || [];
        } else if (extendMode === 'system_allocate') {
          const newBlock = { booking_ref: 'NEW_RES', pax, session_ids: uniqueSessionIds };
          const ctx = await loadAllocatorContext(tx, sessions[0]?.session_date);
          const allocInput = [...allCurrentReservations, ...seatHoldsToPinnedReservations(activeHolds)];
          const allocResult = allocateSeats(allocInput, newBlock, forceSplit === true || forceSplit === 'true', ctx);

          if (!allocResult.success) {
            if (allocResult.error === 'INSUFFICIENT_SEATS') {
              throw { status: 400, code: 'INSUFFICIENT_SEATS', message: '所選時段的座位不夠' };
            }
            if (allocResult.error === 'SPLIT_REQUIRED') {
              throw { status: 409, code: 'SPLIT_REQUIRED', message: '連續座位不足，同行者將被拆散。是否確認預約？' };
            }
            throw { status: 400, code: 'EXTEND_FAILED', message: '加時失敗，請稍後再試' };
          }

          const allocUpdates = /** @type {Array<{ booking_ref?: string, assigned_seats?: string[] }>} */ (
            allocResult.updates || []
          );
          mySeats = allocUpdates.find((u) => u.booking_ref === 'NEW_RES')?.assigned_seats || [];
          await applyMovableSeatUpdates(tx, allocUpdates);
        }
      }

      const newReservationsData = uniqueSessionIds.map((sessionId) =>
        cloneReservationRow(/** @type {Record<string, unknown>} */ (/** @type {unknown} */ (baseReservation)), {
          session_id: sessionId,
          assigned_seats: mySeats,
          is_force_split: forceSplit === true || forceSplit === 'true',
          attendance: inheritedAttendance,
          checked_in_at: inheritedCheckedInAt,
          is_paid: inheritedIsPaid,
          paid_at: inheritedPaidAt,
          is_amount_manual: inheritedIsAmountManual
        })
      );

      const newReservations = await tx.reservation.createMany({
        data: /** @type {Array<import('@prisma/client').Prisma.ReservationCreateManyInput>} */ (newReservationsData)
      });

      if (extendMode === 'keep_seat') {
        await reshuffleAfterSeatChange(tx, uniqueSessionIds, [booking_ref]);
      }
      if (extendMode !== 'force_wait') {
        await assertNoSeatCollisions(tx, uniqueSessionIds);
      }

      const activePersons = await tx.bookingPerson.findMany({
        where: { booking_ref, status: 'active' },
        orderBy: { person_no: 'asc' }
      });
      const validPayments = await tx.payment.findMany({
        where: { booking_ref, status: 'valid', kind: { in: ['charge', 'waive'] } },
        orderBy: { created_at: 'desc' }
      });

      let addedHours = 0;
      for (const s of sessions) {
        const sStart = new Date(`${bookingDateStr}T${s.start_time}:00+08:00`);
        let sEnd = new Date(`${bookingDateStr}T${s.end_time}:00+08:00`);
        if (sEnd <= sStart) sEnd = new Date(sEnd.getTime() + 24 * 60 * 60 * 1000);
        addedHours += Math.max(0, (sEnd.getTime() - sStart.getTime()) / 3600000);
      }

      const dailyRates = await getEffectiveDailyRates(tx, baseReservation.session.session_date);
      const hourlyPrice = Number(dailyRates.hourly_price ?? 150);
      const unlimitedPrice = dailyRates.unlimited_price != null ? Number(dailyRates.unlimited_price) : null;
      const allowUnlimited = Boolean(dailyRates.allow_unlimited);

      const currentDraft = asJsonRecord(baseReservation.checkout_details);
      const currentRev = Number.isInteger(currentDraft.rev) ? /** @type {number} */ (currentDraft.rev) : 0;
      const prevPending = Array.isArray(currentDraft.pending_supplements)
        ? /** @type {Array<Record<string, unknown>>} */ (currentDraft.pending_supplements)
        : [];
      const draftPersons = Array.isArray(currentDraft.persons)
        ? /** @type {Array<Record<string, unknown>>} */ (currentDraft.persons)
        : [];

      const sourceKey = `extend:${uniqueSessionIds.slice().sort((a, b) => a - b).join('-')}`;
      const hoursText = Number.isInteger(addedHours) ? String(addedHours) : addedHours.toFixed(1);
      const extendLabel = `加時 ${hoursText} 小時`;

      const personNosToCheck = activePersons.length > 0
        ? activePersons.map((p) => p.person_no)
        : Array.from({ length: pax }, (_, idx) => idx + 1);

      /** @type {Array<{ person_no: number, source_key: string, source_type: string, label: string, amount: number }>} */
      const addedSupplements = [];
      for (const pNo of personNosToCheck) {
        const paid = await isPersonPaid(tx, booking_ref, pNo, baseReservation);
        if (!paid) continue;

        const dPerson = draftPersons.find((dp) => Number(dp.person_no) === pNo);
        const isUnl = dPerson?.mode ? dPerson.mode === 'unlimited' : Boolean(baseReservation.is_unlimited);
        if (isUnl) continue;

        const alreadyHas = prevPending.some(
          (ps) => Number(ps?.person_no) === pNo && ps?.source_key === sourceKey
        );
        if (alreadyHas) continue;

        /** @type {number | null} */
        let snapshotEntry = null;
        for (const pay of validPayments) {
          const breakdown = asJsonRecord(pay.breakdown_json);
          const snapList = Array.isArray(breakdown.persons) ? breakdown.persons : [];
          const snapPerson = snapList.find((sp) => Number(asJsonRecord(sp).person_no) === pNo);
          if (snapPerson) {
            const spObj = asJsonRecord(snapPerson);
            const entryObj = asJsonRecord(spObj.entry);
            snapshotEntry = Number(entryObj.amount ?? spObj.total ?? 0);
            break;
          }
        }
        if (snapshotEntry === null) snapshotEntry = 0;

        const rawExtended = snapshotEntry + Math.round(addedHours * hourlyPrice);
        const cappedExtended = (allowUnlimited && unlimitedPrice != null)
          ? Math.min(rawExtended, unlimitedPrice)
          : rawExtended;
        const suppAmount = Math.max(0, Math.round(cappedExtended - snapshotEntry));
        if (suppAmount > 0) {
          addedSupplements.push({
            person_no: pNo,
            source_key: sourceKey,
            source_type: 'other',
            label: extendLabel,
            amount: suppAmount
          });
        }
      }

      if (addedSupplements.length > 0) {
        await saveDraft(
          booking_ref,
          currentRev,
          { ...currentDraft, pending_supplements: [...prevPending, ...addedSupplements] },
          staffName,
          staffId,
          deviceInfo,
          db
        );

        const rangeStr = `${sessions[0].start_time.slice(0, 5)}–${sessions[sessions.length - 1].end_time.slice(0, 5)}`;
        const detailText = addedSupplements.map((s) => `第 ${s.person_no} 位待補收 NT$${s.amount}`).join('、');
        await auditLog(tx, {
          booking_ref,
          event_type: 'amount_adjusted',
          category: 'amount',
          summary: `加時 ${rangeStr}，${detailText}`,
          reason: '已付款加時待補收',
          staff_name: staffName,
          staff_id: staffId,
          device_id: deviceInfo?.device_id || null,
          device_label: deviceInfo?.device_label || null
        });
      }

      await recalculateReservationTotal(tx, booking_ref);
      await refreshBillingCache(db, booking_ref);
      const holdSync = await syncWalkInSeatHolds(db, booking_ref, new Date());

      return { count: newReservations.count, warnings: holdSync.warnings || [] };
    });

    displayBus.floorChanged();
    return res.status(201).json({ message: '加時成功', result, warnings: result.warnings || [] });
  } catch (error) {
    console.error('Extend Reservation error:', error);
    const sErr = asServiceError(error);
    if (sErr.status) {
      return res.status(sErr.status).json({
        error: sErr.message,
        ...(sErr.code ? { code: sErr.code } : {}),
        ...(sErr.limit !== undefined ? { limit: sErr.limit } : {}),
        ...(sErr.closed_note !== undefined ? { closed_note: sErr.closed_note } : {})
      });
    }
    const msg = sErr.message || '';
    if (msg === 'RESERVATION_NOT_FOUND') {
      return res.status(404).json({ error: '找不到原本的預約', code: 'RESERVATION_NOT_FOUND' });
    }
    if (msg === 'SOME_SESSIONS_NOT_FOUND') {
      return res.status(404).json({ error: '找不到選擇的時段，請重新整理後再試', code: 'SESSION_NOT_FOUND' });
    }
    if (msg === 'INSUFFICIENT_CAPACITY') {
      return res.status(400).json({ error: '所選時段的座位不夠', code: 'INSUFFICIENT_SEATS' });
    }
    if (msg === 'SPLIT_REQUIRED') {
      return res.status(409).json({ error: '連續座位不足，同行者將被拆散。是否確認預約？', code: 'SPLIT_REQUIRED' });
    }
    return res.status(500).json({ error: '加時失敗，請稍後再試', code: 'EXTEND_FAILED' });
  }
};
