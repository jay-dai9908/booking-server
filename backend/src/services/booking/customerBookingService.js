// @ts-check
import crypto from 'crypto';
import prisma from '../../prismaClient.js';
import { allocateSeats } from '../../utils/SeatAllocator.js';
import {
  loadAllocatorContext,
  lockDaySessionsAndSeats,
  loadActiveSeatHolds,
  seatHoldsToPinnedReservations
} from '../seating/layoutService.js';
import { getBookingBill } from '../billing/billService.js';
import { attachSelfInfoToReservations, makePrepayError } from '../selfService/prepayService.js';
import { assertDateBookable } from '../calendar/sessionFilters.js';
import { getReservationEntryPass } from '../kiosk/entryService.js';
import {
  asServiceError,
  groupReservations,
  isTestEnv,
  resolveSessionEndMs,
  txAsDb
} from './bookingHelpers.js';
import { executeSelfServiceBookingTx } from './customerSelfBookingTx.js';
import { executeRegularBookingTx } from './customerRegularBookingTx.js';
import {
  dispatchCustomerBookingNotificationsAsync,
  sendCustomerCreateReservationError
} from './customerBookingNotifyAndErrors.js';

/**
 * @typedef {import('./bookingHelpers.js').ApiRequest} ApiRequest
 * @typedef {import('./bookingHelpers.js').ApiResponse} ApiResponse
 */

/**
 * Factory for customer reservation creation endpoint handler.
 * @param {{ getBookingBill?: typeof getBookingBill, now?: () => Date }} [deps]
 */
export const createReservationHandler = (deps = {}) => async (
  /** @type {ApiRequest} */ req,
  /** @type {ApiResponse} */ res
) => {
  const getBillFn = deps.getBookingBill || getBookingBill;
  const getNowFn = typeof deps.now === 'function' ? deps.now : () => new Date();
  const body = req.body || {};
  const { session_ids: rawSessionIds, pax, forceSplit } = body;
  const userId = req.user?.id;
  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const parsedPax = parseInt(String(pax), 10);
  if (!Array.isArray(rawSessionIds) || rawSessionIds.length === 0 || !Number.isInteger(parsedPax) || parsedPax < 1) {
    return res.status(400).json({ error: '人數必須為大於 0 的正整數，且必須選擇至少一個時段' });
  }
  const session_ids = rawSessionIds.map(Number);

  try {
    const now = getNowFn();
    const booking_ref = crypto.randomUUID();

    const result = await prisma.$transaction(async (tx) => {
      // 0. Verify customer blacklist status (O(1) staff-account exemption)
      const user = await tx.user.findUnique({ where: { id: userId } });
      const isStaffAccount = Boolean(user?.is_staff_account);
      if (user?.is_blacklisted && !isStaffAccount) {
        throw new Error('BLACKLISTED_USER');
      }

      // 0b. Lock customer row inside transaction to serialize per-user limit checks
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;

      // 0c. Global booking limits (0 = unlimited; staff/test accounts exempt from booking count & per-booking pax limits)
      const globalLimits = await tx.globalSetting.findUnique({
        where: { id: 1 },
        select: { max_pax_per_booking: true, max_active_bookings_per_user: true }
      });
      const maxPaxLimit = globalLimits?.max_pax_per_booking ?? 8;
      const maxActiveLimit = globalLimits?.max_active_bookings_per_user ?? 3;

      if (!isStaffAccount && maxPaxLimit > 0 && parsedPax > maxPaxLimit) {
        throw {
          status: 400,
          code: 'PAX_LIMIT',
          limit: maxPaxLimit,
          message: `線上預約一次最多 ${maxPaxLimit} 位；超過 ${maxPaxLimit} 人請用 LINE 聯繫我們`
        };
      }

      if (!isStaffAccount && maxActiveLimit > 0) {
        const confirmedRows = await tx.reservation.findMany({
          where: { user_id: userId, status: 'confirmed' },
          select: {
            booking_ref: true,
            session: { select: { session_date: true, start_time: true, end_time: true } }
          }
        });
        /** @type {Map<string, number>} */
        const maxEndByRef = new Map();
        for (const r of confirmedRows) {
          if (!r.session) continue;
          const endMs = resolveSessionEndMs(r.session.session_date, r.session.start_time, r.session.end_time);
          const prev = maxEndByRef.get(r.booking_ref);
          if (prev === undefined || endMs > prev) {
            maxEndByRef.set(r.booking_ref, endMs);
          }
        }
        let activeCount = 0;
        for (const endMs of maxEndByRef.values()) {
          if (endMs > now.getTime()) activeCount += 1;
        }
        if (activeCount >= maxActiveLimit) {
          throw {
            status: 409,
            code: 'TOO_MANY_ACTIVE_BOOKINGS',
            limit: maxActiveLimit,
            message: `你目前已有 ${maxActiveLimit} 筆還沒到的預約，請先完成或取消再預約；需要預約更多請用 LINE 聯繫我們`
          };
        }
      }

      // 1. Read requested sessions without row lock first to resolve Taipei date & validate
      const preRequestedSessions = await tx.session.findMany({
        where: { id: { in: session_ids } },
        select: { id: true, max_capacity: true, session_date: true, start_time: true, end_time: true, closed_at: true }
      });

      if (preRequestedSessions.length !== session_ids.length) {
        throw new Error('SOME_SESSIONS_NOT_FOUND');
      }
      if (preRequestedSessions.some((s) => Boolean(s.closed_at))) {
        throw { status: 409, code: 'SESSION_CLOSED', message: '這個時段已關閉' };
      }

      const uniqueDates = new Set(
        preRequestedSessions.map((s) => {
          return s.session_date instanceof Date
            ? s.session_date.toISOString().slice(0, 10)
            : String(s.session_date).slice(0, 10);
        })
      );
      if (uniqueDates.size > 1) {
        throw new Error('CROSS_DATE_SESSIONS');
      }

      const preDateStr = [...uniqueDates][0];
      const preSorted = [...preRequestedSessions].sort((a, b) => a.start_time.localeCompare(b.start_time));
      for (const s of preSorted) {
        const startAt = new Date(`${preDateStr}T${s.start_time}:00+08:00`);
        if (startAt.getTime() <= now.getTime()) {
          throw {
            status: 400,
            code: 'SESSION_STARTED',
            message: '選的時段已經開始或已經過去，請重新選擇'
          };
        }
      }
      for (let i = 0; i < preSorted.length - 1; i++) {
        if (preSorted[i].end_time !== preSorted[i + 1].start_time) {
          throw {
            status: 400,
            code: 'SESSIONS_NOT_CONTIGUOUS',
            message: '時段必須連續，請重新選擇'
          };
        }
      }

      const sessionDate = preRequestedSessions[0].session_date;

      // Lock ALL sessions for the same date in canonical id ASC order, then lockDaySeats
      const db = txAsDb(tx);
      const { dateStr, sessions: allSessionsOfDay } = await lockDaySessionsAndSeats(db, sessionDate);
      await assertDateBookable(db, dateStr);
      const reqSessionIdSet = new Set(session_ids);
      const requestedSessions = allSessionsOfDay.filter((s) => reqSessionIdSet.has(s.id));
      if (requestedSessions.some((s) => Boolean(s.closed_at))) {
        throw { status: 409, code: 'SESSION_CLOSED', message: '這個時段已關閉' };
      }
      const allSessionIdsOfDay = allSessionsOfDay.map((s) => s.id);

      const [currentReservations, activeHolds] = await Promise.all([
        tx.reservation.findMany({
          where: { session_id: { in: allSessionIdsOfDay }, status: 'confirmed' }
        }),
        loadActiveSeatHolds(db, allSessionIdsOfDay)
      ]);

      const newReservationBlock = {
        booking_ref: 'NEW_RES',
        pax: parsedPax,
        session_ids
      };

      for (const reqSession of requestedSessions) {
        const bookedPax = currentReservations
          .filter((r) => r.session_id === reqSession.id)
          .reduce((sum, r) => sum + r.pax, 0);
        const heldPax = activeHolds
          .filter((h) => h.session_id === reqSession.id)
          .reduce((sum, h) => sum + h.pax, 0);

        if (reqSession.max_capacity - bookedPax - heldPax < parsedPax) {
          throw new Error('INSUFFICIENT_CAPACITY');
        }
      }

      const ctx = await loadAllocatorContext(tx, sessionDate);
      const allocCurrentReservations = [
        ...currentReservations,
        ...seatHoldsToPinnedReservations(activeHolds)
      ];
      const allocResult = allocateSeats(allocCurrentReservations, newReservationBlock, forceSplit === true, ctx);

      const dailySetting = await tx.dailySetting.findUnique({
        where: { date: new Date(`${dateStr}T00:00:00.000Z`) }
      });
      const isSelfServiceDay = Boolean(dailySetting?.is_self_service);

      if (!allocResult.success) {
        if (allocResult.error === 'INSUFFICIENT_SEATS') throw new Error('INSUFFICIENT_CAPACITY');
        if (allocResult.error === 'SPLIT_REQUIRED') {
          const trialResult = allocateSeats(allocCurrentReservations, newReservationBlock, true, ctx);
          const trialSeats = (trialResult?.updates || []).flatMap(
            (/** @type {{ assigned_seats?: string[] }} */ u) => u.assigned_seats || []
          );
          const hasWait = trialSeats.some((/** @type {unknown} */ s) => typeof s === 'string' && s.startsWith('WAIT-'));
          const split_kind = hasWait ? 'no_seat' : 'split';
          throw {
            status: 409,
            code: 'SPLIT_REQUIRED',
            split_kind,
            pax: parsedPax,
            is_self_service: isSelfServiceDay,
            message: '連續座位不足，同行者將被拆散。是否確認預約？'
          };
        }
        throw new Error('ALLOCATION_FAILED');
      }

      if (isTestEnv() && Number(body.__testDelayAfterAllocMs) > 0) {
        await new Promise((resolve) => setTimeout(resolve, Math.min(Number(body.__testDelayAfterAllocMs), 5000)));
      }

      const allocUpdates = /** @type {Array<{ booking_ref?: string, assigned_seats?: string[] }>} */ (
        allocResult.updates || []
      );
      const mySeats = allocUpdates.find((u) => u.booking_ref === 'NEW_RES')?.assigned_seats || [];
      const is_unlimited = body.isUnlimited === true;
      const cleanCustomerNote = body.customer_note ? String(body.customer_note).trim() : null;
      const sortedRequestedSessions = [...requestedSessions].sort((a, b) => a.start_time.localeCompare(b.start_time));

      if (isSelfServiceDay) {
        if (body.self_service_ack !== true) {
          throw makePrepayError('SELF_ACK_REQUIRED', '請先勾選同意半自助時段須知', 400);
        }
        if (!body.prepay || typeof body.prepay !== 'object') {
          throw makePrepayError('PREPAY_REQUIRED', '半自助預約必須提供預付付款資訊', 400);
        }
        return await executeSelfServiceBookingTx(tx, {
          booking_ref,
          userId,
          isStaffAccount,
          parsedPax,
          session_ids,
          sessionDate,
          dateStr,
          sortedRequestedSessions,
          dailySetting: dailySetting || {},
          allocUpdates,
          mySeats,
          forceSplit: forceSplit === true,
          is_unlimited,
          cleanCustomerNote,
          body,
          getBillFn
        });
      }

      return await executeRegularBookingTx(tx, {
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
        forceSplit: forceSplit === true,
        is_unlimited,
        cleanCustomerNote,
        body
      });
    });

    res.status(201).json({
      message: 'Reservation successful',
      reservation: result,
      ...(result.is_self_service
        ? { prepay: result.prepay, self_info: result.self_info }
        : {})
    });

    void dispatchCustomerBookingNotificationsAsync({ userId, parsedPax, body, result });
    return undefined;
  } catch (error) {
    return sendCustomerCreateReservationError(res, error);
  }
};

export const createReservation = createReservationHandler();

/**
 * Fetch logged-in customer's reservations enriched with self-service info.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export const getMyReservations = async (req, res) => {
  const userId = req.user?.id;
  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    const reservations = await prisma.reservation.findMany({
      where: { user_id: userId },
      include: {
        session: true,
        user: {
          select: {
            id: true,
            name: true,
            phone: true,
            line_user_id: true,
            line_display_name: true,
            line_picture_url: true
          }
        }
      },
      orderBy: {
        created_at: 'desc'
      }
    });

    const bookingRefs = [...new Set(reservations.map((r) => r.booking_ref))];
    const equipments = await prisma.bookingEquipment.findMany({
      where: { booking_ref: { in: bookingRefs } }
    });
    /** @type {Record<string, typeof equipments>} */
    const equipmentsMap = {};
    equipments.forEach((eq) => {
      if (!equipmentsMap[eq.booking_ref]) equipmentsMap[eq.booking_ref] = [];
      equipmentsMap[eq.booking_ref].push(eq);
    });

    // 顧客端不回傳 admin_note 與敏感資料，並合併未換板的設備
    const grouped = groupReservations(reservations, equipmentsMap, { includeAdminNote: false, mergeEquipments: true });
    const enriched = await attachSelfInfoToReservations(grouped, prisma);
    const serverNowIso = new Date().toISOString();
    return res.json(enriched.map((item) => ({ ...item, server_now: serverNowIso })));
  } catch (error) {
    console.error('Error fetching my reservations:', error);
    return res.status(500).json({ error: 'Failed to fetch your reservations' });
  }
};

/**
 * 顧客手機進場條碼與狀態端點
 * GET /api/reservations/:booking_ref/entry
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export const getReservationEntryPassHandler = async (req, res) => {
  try {
    const { booking_ref } = req.params;
    const userId = req.user?.id;
    const result = await getReservationEntryPass(prisma, { bookingRef: booking_ref, userId });
    return res.json(result);
  } catch (err) {
    const sErr = asServiceError(err);
    if (sErr.statusCode) {
      return res.status(sErr.statusCode).json({ error: sErr.message });
    }
    console.error('getReservationEntryPassHandler error:', err);
    return res.status(500).json({ error: '無法取得進場資訊' });
  }
};
