import prisma from '../../prismaClient.js';
import { toTaipeiDateString } from '../../../../shared/time.js';
import { earliestEntry, ironText } from '../../../../shared/selfService.js';
import { qrKeyFrom, qrCodeFor } from './sgk1.js';
import { ensureKioskSetting } from '../selfService/prepayService.js';
import {
  isBookingClearedForEntry,
  resolveZoneForSeats,
  summarizeBookingBoards,
  resolveDayUntil
} from './accessService.js';
import { getActiveLayoutForDate } from '../seating/layoutService.js';
import { buildFloorMap } from '../../../../shared/floorMap.js';

/**
 * 取得顧客半自助預約之進場資訊（狀態、可進場時間、動態 QR 等）
 * @param {object} [db]
 * @param {object} params
 * @param {string} params.bookingRef
 * @param {number} [params.userId] - 呼叫端使用者 ID，必須為預約本人
 * @param {Date} [params.now] - 台北時間戳記，預設為當前時間
 * @returns {Promise<{
 *   state: 'unpaid' | 'reported' | 'mismatch' | 'confirmed' | 'open' | 'in' | 'ended' | 'cancelled',
 *   start: string,
 *   open_at: string,
 *   until: string,
 *   first_checkin_at: string | null,
 *   seats: string[],
 *   zone: string,
 *   iron_text: string,
 *   boards: Array<{ name: string, quantity: number }>,
 *   code: string | null,
 *   code_expires_at: number | null,
 *   server_now: string
 * }>}
 */
export async function getReservationEntryPass(db = prisma, {
  bookingRef,
  userId = null,
  now = new Date()
}) {
  const rows = await db.reservation.findMany({
    where: { booking_ref: bookingRef },
    include: {
      session: true,
      user: { select: { id: true, name: true, phone: true } }
    },
    orderBy: { session: { start_time: 'asc' } }
  });

  if (!rows || rows.length === 0) {
    const err = new Error('RESERVATION_NOT_FOUND');
    err.statusCode = 404;
    throw err;
  }

  const firstRes = rows[0];
  if (userId && firstRes.user_id !== userId) {
    const err = new Error('FORBIDDEN');
    err.statusCode = 403;
    throw err;
  }

  const sessionDate = firstRes.session.session_date;
  const sessionDateStr = toTaipeiDateString(sessionDate);

  const [prepay, dailySetting, kioskSetting, allDaySessions] = await Promise.all([
    db.bookingPrepay.findUnique({ where: { booking_ref: bookingRef } }),
    db.dailySetting.findUnique({ where: { date: sessionDate } }),
    ensureKioskSetting(db),
    db.session.findMany({
      where: { session_date: sessionDate },
      select: { id: true, start_time: true, end_time: true },
      orderBy: { start_time: 'asc' }
    })
  ]);

  const earlyMinutes = kioskSetting?.early_minutes ?? 30;
  const afterCloseMinutes = kioskSetting?.after_close_minutes ?? 60;
  const start = firstRes.session.start_time;
  const openAt = earliestEntry(start, earlyMinutes);
  const openAtDt = new Date(`${sessionDateStr}T${openAt}:00+08:00`);

  const resolvedDayUntil = allDaySessions.length > 0
    ? resolveDayUntil(sessionDateStr, allDaySessions)
    : { until: null, untilDt: null };
  const until = resolvedDayUntil.until;
  const untilDt = resolvedDayUntil.untilDt;
  const closeWindowEndDt = untilDt ? new Date(untilDt.getTime() + afterCloseMinutes * 60000) : null;

  const isCancelled = rows.every((r) => r.status === 'cancelled');
  const cleared = isBookingClearedForEntry(firstRes, prepay);
  const persons = isCancelled
    ? []
    : await db.bookingPerson.findMany({
        where: { booking_ref: bookingRef, status: { not: 'removed' } },
        select: { left_at: true }
      });
  const allPersonsLeft = persons.length > 0 && persons.every((p) => p.left_at !== null);
  const isCompletedOrNoShow = firstRes.attendance === 'completed' || firstRes.attendance === 'no_show' || allPersonsLeft;

  let state = 'unpaid';
  if (isCancelled) {
    state = 'cancelled';
  } else if (isCompletedOrNoShow) {
    state = 'ended';
  } else if (!cleared) {
    if (prepay) {
      if (prepay.status === 'reported_pending_verify') {
        state = 'reported';
      } else if (prepay.status === 'mismatch') {
        state = 'mismatch';
      } else {
        state = 'unpaid';
      }
    } else {
      state = 'unpaid';
    }
  } else {
    // 已付清
    if (closeWindowEndDt && now > closeWindowEndDt) {
      state = 'ended';
    } else if (firstRes.checked_in_at) {
      state = 'in';
    } else if (now < openAtDt) {
      state = 'confirmed';
    } else {
      state = 'open';
    }
  }

  let code = null;
  let codeExpiresAt = null;
  if (state === 'open' || state === 'in') {
    const qrKey = qrKeyFrom();
    const unixSec = Math.floor(now.getTime() / 1000);
    const generated = qrCodeFor(qrKey, bookingRef, unixSec);
    code = generated.code;
    codeExpiresAt = generated.expires_at;
  }

  let activeSeats = [];
  if (!isCancelled) {
    if (Array.isArray(firstRes.assigned_seats) && firstRes.assigned_seats.length > 0) {
      activeSeats = firstRes.assigned_seats.filter((s) => s && !String(s).startsWith('WAIT-'));
    } else {
      activeSeats = rows.map((r) => r.seat_code).filter((s) => s && !String(s).startsWith('WAIT-'));
    }
  }
  const zone = await resolveZoneForSeats(db, sessionDate, activeSeats);
  const boards = await summarizeBookingBoards(db, bookingRef);
  const ironStr = ironText({
    iron_mode: dailySetting?.iron_mode || 'today',
    iron_date: dailySetting?.iron_date,
    iron_time: dailySetting?.iron_time || null,
    date: sessionDateStr,
    today: toTaipeiDateString(now)
  });

  const globalSetting = await db.globalSetting.findUnique({
    where: { id: 1 },
    select: { seat_layout_enabled: true }
  });
  let floorMapUrl = null;
  if (globalSetting?.seat_layout_enabled) {
    const activeLayout = await getActiveLayoutForDate(db, sessionDate || now);
    if (activeLayout && activeLayout.id && activeLayout.status === 'published') {
      const map = buildFloorMap(activeLayout);
      floorMapUrl = `/api/kiosk/files/floor-map/${map.version}.json`;
    }
  }

  return {
    state,
    start,
    open_at: openAt,
    until,
    early_minutes: earlyMinutes,
    first_checkin_at: firstRes.checked_in_at ? firstRes.checked_in_at.toISOString() : null,
    seats: activeSeats,
    zone: zone || '',
    iron_text: ironStr,
    boards,
    code,
    code_expires_at: codeExpiresAt,
    floor_map_url: floorMapUrl,
    server_now: now.toISOString()
  };
}
