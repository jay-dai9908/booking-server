import prisma from '../../prismaClient.js';
import { dateOnly, toTaipeiDateString } from '../../../../shared/time.js';
import { earliestEntry, ironText } from '../../../../shared/selfService.js';
import { qrKeyFrom, parseQr, bookingRefPrefix, verifyQrMac } from './sgk1.js';
import { ensureKioskSetting } from '../selfService/prepayService.js';
import { getActiveLayoutForDate, lockDaySeats } from '../seating/layoutService.js';
import { reseatBookings } from '../seating/allocator.js';
import { applyCheckInRecords } from '../floor/checkInService.js';
import displayBus from '../display/displayBus.js';
import { sendSelfServiceFirstCheckinOnce } from '../../utils/lineMessaging.js';
import { activeUserWhere } from '../../utils/userQuery.js';
import { getDayInfo } from '../calendar/dayType.js';

export function getTaipeiHour(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return 0;
  const raw = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Taipei',
    hour: '2-digit',
    hourCycle: 'h23'
  }).format(d);
  const h = Number(raw === '24' ? '0' : raw);
  return Number.isFinite(h) ? h : 0;
}

export function previousTaipeiYmd(ymd) {
  const prev = new Date(dateOnly(ymd).getTime() - 24 * 60 * 60 * 1000);
  return toTaipeiDateString(prev);
}

export function resolveSessionEndDt(sessionDateStr, startTime, endTime) {
  const safeStart = startTime || '00:00';
  const safeEnd = endTime || '21:00';
  const startDt = new Date(`${sessionDateStr}T${safeStart}:00+08:00`);
  if (safeEnd === '24:00') {
    const nextYmd = toTaipeiDateString(new Date(dateOnly(sessionDateStr).getTime() + 24 * 60 * 60 * 1000));
    return new Date(`${nextYmd}T00:00:00+08:00`);
  }
  const endDt = new Date(`${sessionDateStr}T${safeEnd}:00+08:00`);
  if (!Number.isNaN(startDt.getTime()) && !Number.isNaN(endDt.getTime()) && endDt <= startDt) {
    return new Date(endDt.getTime() + 24 * 60 * 60 * 1000);
  }
  return endDt;
}

export function resolveDayUntil(sessionDateStr, allDaySessions = []) {
  if (!Array.isArray(allDaySessions) || allDaySessions.length === 0) {
    return {
      until: '21:00',
      untilDt: new Date(`${sessionDateStr}T21:00:00+08:00`)
    };
  }
  let maxEndDt = null;
  let maxUntil = '21:00';
  for (const s of allDaySessions) {
    const dt = resolveSessionEndDt(sessionDateStr, s.start_time, s.end_time);
    if (!maxEndDt || dt > maxEndDt) {
      maxEndDt = dt;
      maxUntil = s.end_time || '21:00';
    }
  }
  return { until: maxUntil, untilDt: maxEndDt };
}

export async function isGroupActiveInHouse(dbOrTx, group) {
  if (!Array.isArray(group) || group.length === 0) return false;
  const first = group[0];
  if (!first.checked_in_at) return false;
  if (first.attendance === 'completed' || first.attendance === 'no_show') return false;
  const persons = await dbOrTx.bookingPerson.findMany({
    where: { booking_ref: first.booking_ref, status: { not: 'removed' } },
    select: { left_at: true }
  });
  if (persons.length === 0) return true;
  return persons.some((p) => p.left_at === null);
}

export function isBookingClearedForEntry(firstRes, prepay) {
  if (!firstRes) return false;
  if (prepay?.status === 'verified' || prepay?.status === 'pay_at_store') return true;
  if (firstRes.billing_status === 'paid' || firstRes.billing_status === 'waived') return true;
  return false;
}

export async function resolveZoneForSeats(dbOrTx, sessionDate, seats = []) {
  const realSeats = (Array.isArray(seats) ? seats : []).filter((s) => s && !String(s).startsWith('WAIT-'));
  if (realSeats.length === 0) return '';
  const layout = await getActiveLayoutForDate(dbOrTx, sessionDate);
  if (!layout?.seats?.length) return '';
  const seatObj = layout.seats.find((ls) => ls.code === realSeats[0]);
  if (!seatObj) return '';
  const zoneObj = (layout.zones || []).find((z) => z.id === seatObj.zone_id);
  return zoneObj?.name || '';
}

export async function summarizeBookingBoards(dbOrTx, bookingRef) {
  const rows = await dbOrTx.bookingEquipment.findMany({
    where: {
      booking_ref: bookingRef,
      end_at: null,
      ended_reason: null
    }
  });
  const byName = new Map();
  for (const eq of rows) {
    if (!eq || eq.equipment_id === 'bring_own') continue;
    const name = eq.equipment_name_snapshot || eq.equipment_id;
    const qty = Number(eq.quantity) || 1;
    byName.set(name, (byName.get(name) || 0) + qty);
  }
  return Array.from(byName.entries()).map(([name, quantity]) => ({ name, quantity }));
}

function buildBookingBody({
  user,
  pax,
  zone = '',
  seats,
  start,
  openAt,
  until,
  ironStr,
  includeSeats = false
}) {
  const out = {
    name: user?.name || '會員',
    pax,
    zone: includeSeats ? (zone || '') : '',
    start,
    open_at: openAt,
    until,
    iron_text: ironStr
  };
  if (includeSeats) {
    out.seats = Array.isArray(seats) ? seats : [];
  }
  return out;
}

function groupReservationsByRef(rows) {
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.booking_ref)) map.set(r.booking_ref, []);
    map.get(r.booking_ref).push(r);
  }
  for (const list of map.values()) {
    list.sort((a, b) => a.session.start_time.localeCompare(b.session.start_time));
  }
  return map;
}

async function recordAccessLog(db, {
  deviceId = null,
  at,
  method,
  result,
  openDoor,
  bookingRef = null,
  userId = null,
  hint = null
}) {
  await db.kioskAccessLog.create({
    data: {
      device_id: deviceId,
      at,
      method,
      result,
      open_door: openDoor,
      booking_ref: bookingRef,
      user_id: userId,
      hint,
      offline: false,
      event_id: null
    }
  });
}

/**
 * 報到機 POST /api/kiosk/v1/access 核心判斷與首次報到交易
 * 判斷順序嚴格遵守：NORMAL_DAY -> 格式驗證(NOT_FOUND) -> 查今日 confirmed 預約(NOT_FOUND/QR_EXPIRED)
 *   -> 未付清(UNVERIFIED) -> TOO_EARLY -> ENDED -> RE_ENTRY -> FIRST_CHECKIN
 */
export async function processKioskAccess(db = prisma, {
  device = null,
  method,
  payload,
  now = new Date(),
  notifyFn = undefined,
  reseatFn = reseatBookings
}) {
  const cleanMethod = method === 'qr' ? 'qr' : (method === 'phone' ? 'phone' : String(method || 'qr'));
  const rawPayload = String(payload ?? '').trim();
  const deviceId = device?.id ?? null;

  let parsedQr = null;
  let hint = null;
  if (cleanMethod === 'qr') {
    parsedQr = parseQr(rawPayload);
    hint = parsedQr ? parsedQr.entry : null;
  } else if (cleanMethod === 'phone') {
    const digitsOnly = rawPayload.replace(/\D/g, '');
    hint = digitsOnly.length >= 3 ? digitsOnly.slice(-3) : null;
  }

  const finish = async (result, openDoor, booking = undefined, meta = {}) => {
    await recordAccessLog(db, {
      deviceId,
      at: now,
      method: cleanMethod,
      result,
      openDoor,
      bookingRef: meta.bookingRef || null,
      userId: meta.userId || null,
      hint
    });
    return booking ? { result, open_door: openDoor, booking } : { result, open_door: openDoor };
  };

  const todayStr = toTaipeiDateString(now);
  const todayDate = dateOnly(todayStr);
  const taipeiHour = getTaipeiHour(now);
  const isMidnightWindow = taipeiHour < 5;
  const yesterdayStr = previousTaipeiYmd(todayStr);
  const yesterdayDate = dateOnly(yesterdayStr);
  const candidateDates = isMidnightWindow ? [todayDate, yesterdayDate] : [todayDate];

  const [dayInfo, dailySetting, yesterdayDailySetting] = await Promise.all([
    getDayInfo(db, todayStr),
    db.dailySetting.findUnique({ where: { date: todayDate } }),
    isMidnightWindow ? db.dailySetting.findUnique({ where: { date: yesterdayDate } }) : Promise.resolve(null)
  ]);

  const loadMatchingGroups = async (dates, { skipFormatCheck = false } = {}) => {
    if (!skipFormatCheck) {
      if (cleanMethod === 'qr' && !parsedQr) return { invalidFormat: true, groups: [] };
      if (cleanMethod === 'phone' && !/^09\d{8}$/.test(rawPayload)) return { invalidFormat: true, groups: [] };
      if (cleanMethod !== 'qr' && cleanMethod !== 'phone') return { invalidFormat: true, groups: [] };
    }
    const whereBase = {
      status: 'confirmed',
      session: { session_date: { in: dates } }
    };
    const matchingRows = cleanMethod === 'qr'
      ? await db.reservation.findMany({
          where: { ...whereBase, booking_ref: { startsWith: bookingRefPrefix(parsedQr.entry) } },
          include: {
            session: true,
            user: { select: { id: true, name: true, phone: true, line_user_id: true } }
          },
          orderBy: { session: { start_time: 'asc' } }
        })
      : await db.reservation.findMany({
          where: { ...whereBase, user: activeUserWhere({ phone: rawPayload }) },
          include: {
            session: true,
            user: { select: { id: true, name: true, phone: true, line_user_id: true } }
          },
          orderBy: { session: { start_time: 'asc' } }
        });
    const map = groupReservationsByRef(matchingRows);
    return { invalidFormat: false, groups: Array.from(map.values()) };
  };

  // 0. 今天是公休日（含手動臨時公休）：
  //    已報到且尚未全組離場之有效在店客（含跨午夜在店客）優先放行 RE_ENTRY；
  //    未報到新客 / 已離場 completed / no_show 一律回 ENDED (open_door: false)，無預約者回 NOT_FOUND。
  if (dayInfo.type === 'closed') {
    const loaded = await loadMatchingGroups(candidateDates);
    if (loaded.invalidFormat || loaded.groups.length === 0) {
      return finish('NOT_FOUND', false);
    }

    const [kioskSetting, todaySessions, yesterdaySessions] = await Promise.all([
      ensureKioskSetting(db),
      db.session.findMany({
        where: { session_date: todayDate },
        select: { id: true, start_time: true, end_time: true },
        orderBy: { start_time: 'asc' }
      }),
      isMidnightWindow
        ? db.session.findMany({
            where: { session_date: yesterdayDate },
            select: { id: true, start_time: true, end_time: true },
            orderBy: { start_time: 'asc' }
          })
        : Promise.resolve([])
    ]);
    const earlyMinutes = kioskSetting?.early_minutes ?? 30;
    const qrKey = cleanMethod === 'qr' ? qrKeyFrom(process.env.JWT_SECRET) : null;

    let selectedClosed = null;
    let selectedIsActive = false;
    for (const grp of loaded.groups) {
      const active = await isGroupActiveInHouse(db, grp);
      if (!selectedClosed || (active && !selectedIsActive)) {
        selectedClosed = grp;
        selectedIsActive = active;
      }
    }

    const firstClosedRes = selectedClosed[0];
    if (cleanMethod === 'qr') {
      const macStatus = verifyQrMac(qrKey, firstClosedRes.booking_ref, parsedQr.mac, Math.floor(now.getTime() / 1000));
      if (macStatus !== 'ok') {
        return finish('QR_EXPIRED', false, undefined, {
          bookingRef: firstClosedRes.booking_ref,
          userId: firstClosedRes.user_id
        });
      }
    }

    const closedDateStr = toTaipeiDateString(firstClosedRes.session.session_date);
    const closedDateObj = dateOnly(closedDateStr);
    const closedSetting = closedDateStr === yesterdayStr ? yesterdayDailySetting : dailySetting;
    const closedSessions = closedDateStr === yesterdayStr ? yesterdaySessions : todaySessions;
    const { until: closedUntil } = resolveDayUntil(closedDateStr, closedSessions);
    const closedIronStr = closedSetting?.iron_mode
      ? ironText({
          iron_mode: closedSetting.iron_mode || 'today',
          iron_date: closedSetting.iron_date,
          iron_time: closedSetting.iron_time || null,
          date: closedDateStr,
          today: todayStr
        })
      : '';
    const start = firstClosedRes.session.start_time;
    const openAt = earliestEntry(start, earlyMinutes);

    if (selectedIsActive) {
      const physicalSeats = (firstClosedRes.assigned_seats || []).filter((s) => s && !String(s).startsWith('WAIT-'));
      const zone = await resolveZoneForSeats(db, closedDateObj, physicalSeats);
      return finish(
        'RE_ENTRY',
        true,
        buildBookingBody({
          user: firstClosedRes.user,
          pax: firstClosedRes.pax,
          zone,
          seats: physicalSeats,
          start,
          openAt,
          until: closedUntil,
          ironStr: closedIronStr,
          includeSeats: true
        }),
        { bookingRef: firstClosedRes.booking_ref, userId: firstClosedRes.user_id }
      );
    }

    return finish(
      'ENDED',
      false,
      buildBookingBody({
        user: firstClosedRes.user,
        pax: firstClosedRes.pax,
        start,
        openAt,
        until: closedUntil,
        ironStr: closedIronStr,
        includeSeats: false
      }),
      { bookingRef: firstClosedRes.booking_ref, userId: firstClosedRes.user_id }
    );
  }

  // 1. 今天不是半自助日：若非跨午夜窗口或昨日無符合資格的半自助預約 -> NORMAL_DAY
  const checkYesterdayOnly = !dailySetting?.is_self_service;
  if (checkYesterdayOnly && (!isMidnightWindow || !yesterdayDailySetting?.is_self_service)) {
    return finish('NORMAL_DAY', false);
  }

  // 2. 格式檢查 -> NOT_FOUND
  if (cleanMethod === 'qr') {
    if (!parsedQr) {
      return checkYesterdayOnly ? finish('NORMAL_DAY', false) : finish('NOT_FOUND', false);
    }
  } else if (cleanMethod === 'phone') {
    if (!/^09\d{8}$/.test(rawPayload)) {
      return checkYesterdayOnly ? finish('NORMAL_DAY', false) : finish('NOT_FOUND', false);
    }
  } else {
    return checkYesterdayOnly ? finish('NORMAL_DAY', false) : finish('NOT_FOUND', false);
  }

  // 預讀今日（與跨午夜時昨日）時段與報到機規則
  const [kioskSetting, todaySessions, yesterdaySessions] = await Promise.all([
    ensureKioskSetting(db),
    db.session.findMany({
      where: { session_date: todayDate },
      select: { id: true, start_time: true, end_time: true },
      orderBy: { start_time: 'asc' }
    }),
    isMidnightWindow
      ? db.session.findMany({
          where: { session_date: yesterdayDate },
          select: { id: true, start_time: true, end_time: true },
          orderBy: { start_time: 'asc' }
        })
      : Promise.resolve([])
  ]);

  const earlyMinutes = kioskSetting?.early_minutes ?? 30;
  const afterCloseMinutes = kioskSetting?.after_close_minutes ?? 60;
  const queryDates = checkYesterdayOnly ? [yesterdayDate] : candidateDates;

  const { until: todayUntil, untilDt: todayUntilDt } = resolveDayUntil(todayStr, todaySessions);
  const todayCloseWindowEndDt = new Date(todayUntilDt.getTime() + afterCloseMinutes * 60000);
  const { until: yestUntil, untilDt: yestUntilDt } = resolveDayUntil(yesterdayStr, yesterdaySessions);
  const yestCloseWindowEndDt = new Date(yestUntilDt.getTime() + afterCloseMinutes * 60000);

  // 3. 找今日（或跨午夜視窗內昨日）、狀態 confirmed 的預約
  const loadedGroups = await loadMatchingGroups(queryDates, { skipFormatCheck: true });
  const rawCandidateGroups = loadedGroups.groups;

  const eligibleGroups = [];
  for (const grp of rawCandidateGroups) {
    const grpDateStr = toTaipeiDateString(grp[0].session.session_date);
    if (grpDateStr === yesterdayStr) {
      const active = await isGroupActiveInHouse(db, grp);
      if (active || now <= yestCloseWindowEndDt) {
        eligibleGroups.push({ grp, isActiveInHouse: active });
      }
    } else {
      const active = await isGroupActiveInHouse(db, grp);
      eligibleGroups.push({ grp, isActiveInHouse: active });
    }
  }

  if (eligibleGroups.length === 0) {
    return checkYesterdayOnly ? finish('NORMAL_DAY', false) : finish('NOT_FOUND', false);
  }

  let selectedGroup = null;
  let selectedPrepay = null;
  let selectedIsActiveInHouse = false;

  if (cleanMethod === 'qr') {
    const chosen = eligibleGroups[0];
    selectedGroup = chosen.grp;
    selectedIsActiveInHouse = chosen.isActiveInHouse;
    const targetRef = selectedGroup[0].booking_ref;

    const qrKey = qrKeyFrom(process.env.JWT_SECRET);
    const macStatus = verifyQrMac(qrKey, targetRef, parsedQr.mac, Math.floor(now.getTime() / 1000));
    if (macStatus !== 'ok') {
      return finish('QR_EXPIRED', false, undefined, {
        bookingRef: targetRef,
        userId: selectedGroup[0].user_id
      });
    }

    selectedPrepay = await db.bookingPrepay.findUnique({ where: { booking_ref: targetRef } });
  } else {
    const candidateRefs = eligibleGroups.map((e) => e.grp[0].booking_ref);
    const prepays = await db.bookingPrepay.findMany({
      where: { booking_ref: { in: candidateRefs } }
    });
    const prepayMap = new Map(prepays.map((p) => [p.booking_ref, p]));

    const ranked = eligibleGroups.map(({ grp, isActiveInHouse }) => {
      const first = grp[0];
      const p = prepayMap.get(first.booking_ref) || null;
      const cleared = isBookingClearedForEntry(first, p);
      const grpDateStr = toTaipeiDateString(first.session.session_date);
      const grpCloseEndDt = grpDateStr === yesterdayStr ? yestCloseWindowEndDt : todayCloseWindowEndDt;
      const startTime = first.session.start_time;
      const openAt = earliestEntry(startTime, earlyMinutes);
      const openAtDt = new Date(`${grpDateStr}T${openAt}:00+08:00`);
      const inWindow = (isActiveInHouse && isMidnightWindow && grpDateStr === yesterdayStr) || (now >= openAtDt && now <= grpCloseEndDt);
      return { grp, prepay: p, cleared, inWindow, startTime, grpDateStr, isActiveInHouse };
    });

    ranked.sort((a, b) => {
      const aActiveRe = a.isActiveInHouse ? 0 : 1;
      const bActiveRe = b.isActiveInHouse ? 0 : 1;
      if (aActiveRe !== bActiveRe) return aActiveRe - bActiveRe;
      const aTier = a.cleared && a.inWindow ? 0 : (a.cleared ? 1 : 2);
      const bTier = b.cleared && b.inWindow ? 0 : (b.cleared ? 1 : 2);
      if (aTier !== bTier) return aTier - bTier;
      return a.startTime.localeCompare(b.startTime);
    });

    selectedGroup = ranked[0].grp;
    selectedPrepay = ranked[0].prepay;
    selectedIsActiveInHouse = ranked[0].isActiveInHouse;
  }

  const firstRes = selectedGroup[0];
  const targetRef = firstRes.booking_ref;
  const user = firstRes.user;
  const bookingDateStr = toTaipeiDateString(firstRes.session.session_date);
  const bookingDateObj = dateOnly(bookingDateStr);
  const effectiveSetting = bookingDateStr === yesterdayStr ? yesterdayDailySetting : dailySetting;
  const until = bookingDateStr === yesterdayStr ? yestUntil : todayUntil;
  const closeWindowEndDt = bookingDateStr === yesterdayStr ? yestCloseWindowEndDt : todayCloseWindowEndDt;
  const ironStr = ironText({
    iron_mode: effectiveSetting?.iron_mode || 'today',
    iron_date: effectiveSetting?.iron_date,
    iron_time: effectiveSetting?.iron_time || null,
    date: bookingDateStr,
    today: todayStr
  });
  const start = firstRes.session.start_time;
  const openAt = earliestEntry(start, earlyMinutes);
  const openAtDt = new Date(`${bookingDateStr}T${openAt}:00+08:00`);

  // 已離場 completed 或未到 no_show 一律禁止再入場
  if (firstRes.attendance === 'completed' || firstRes.attendance === 'no_show') {
    return finish(
      'ENDED',
      false,
      buildBookingBody({ user, pax: firstRes.pax, start, openAt, until, ironStr, includeSeats: false }),
      { bookingRef: targetRef, userId: firstRes.user_id }
    );
  }

  // 4. 還沒付清 -> UNVERIFIED
  if (!isBookingClearedForEntry(firstRes, selectedPrepay)) {
    return finish(
      'UNVERIFIED',
      false,
      buildBookingBody({ user, pax: firstRes.pax, start, openAt, until, ironStr, includeSeats: false }),
      { bookingRef: targetRef, userId: firstRes.user_id }
    );
  }

  const isMidnightInHouseReEntry = selectedIsActiveInHouse && isMidnightWindow && bookingDateStr === yesterdayStr;

  // 5. 早於可進場時間 -> TOO_EARLY
  if (!selectedIsActiveInHouse && now < openAtDt) {
    return finish(
      'TOO_EARLY',
      false,
      buildBookingBody({ user, pax: firstRes.pax, start, openAt, until, ironStr, includeSeats: false }),
      { bookingRef: targetRef, userId: firstRes.user_id }
    );
  }

  // 6. 晚於打烊後寬限時間 -> ENDED（跨午夜在店客不擋門）
  if (!isMidnightInHouseReEntry && now > closeWindowEndDt) {
    return finish(
      'ENDED',
      false,
      buildBookingBody({ user, pax: firstRes.pax, start, openAt, until, ironStr, includeSeats: false }),
      { bookingRef: targetRef, userId: firstRes.user_id }
    );
  }

  // 7 & 8. 在同一筆 booking_ref 的交易鎖內判斷是否首次報到或再次進門
  const preBookingDateStr = toTaipeiDateString(firstRes.session.session_date);
  const txOutcome = await db.$transaction(async (tx) => {
    await lockDaySeats(tx, preBookingDateStr);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${targetRef}))`;

    const lockedRows = await tx.reservation.findMany({
      where: { booking_ref: targetRef, status: 'confirmed' },
      include: {
        session: true,
        user: { select: { id: true, name: true, phone: true, line_user_id: true } }
      },
      orderBy: { session: { start_time: 'asc' } }
    });

    if (lockedRows.length === 0) {
      return { notFound: true };
    }

    const lockedFirst = lockedRows[0];
    const sessionIds = lockedRows.map((r) => r.session_id);

    if (lockedFirst.attendance === 'completed' || lockedFirst.attendance === 'no_show') {
      return { ended: true, user: lockedFirst.user, pax: lockedFirst.pax };
    }

    // 7. 已經報到過 -> RE_ENTRY（開門、只記錄、不推 LINE；若全組皆已離場則回 ENDED）
    if (lockedFirst.checked_in_at) {
      const stillInHouse = await isGroupActiveInHouse(tx, lockedRows);
      if (!stillInHouse) {
        return { ended: true, user: lockedFirst.user, pax: lockedFirst.pax };
      }
      const physicalSeats = (lockedFirst.assigned_seats || []).filter((s) => s && !String(s).startsWith('WAIT-'));
      const zone = await resolveZoneForSeats(tx, bookingDateObj, physicalSeats);
      return {
        result: 'RE_ENTRY',
        isFirstCheckin: false,
        seats: physicalSeats,
        zone,
        user: lockedFirst.user,
        pax: lockedFirst.pax
      };
    }

    // 8. 首次進門 -> FIRST_CHECKIN
    const rawSeats = Array.isArray(lockedFirst.assigned_seats) ? lockedFirst.assigned_seats.filter(Boolean) : [];
    const needsPhysicalSeat = rawSeats.length === 0 || rawSeats.some((s) => String(s).startsWith('WAIT-'));

    let finalSeats = rawSeats.filter((s) => !String(s).startsWith('WAIT-'));
    let touchedSessionIds = [];

    if (needsPhysicalSeat) {
      // 呼叫 reseatBookings 前先建立 SAVEPOINT：
      // 1. reseatBookings (allocator.js) 是一邊計算一邊寫入資料庫；若在處理後續預約時拋出
      //    CANNOT_DISPLACE 等業務異常，ROLLBACK TO SAVEPOINT 可確保前面已被修改的其他顧客座位
      //    完全復原，絕不留下改了一半的狀態。
      // 2. 若重排過程中發生任何資料庫異常（如唯一約束或 SQL 錯誤），PostgreSQL 會將整筆交易標記為
      //    aborted；透過回滾至 SAVEPOINT 可清除錯誤狀態，使外層報到交易能順利提交並開門，
      //    嚴格貫徹「排不到座位也照樣開門」的業務原則。
      await tx.$executeRaw`SAVEPOINT kiosk_reseat`;
      try {
        const displaced = await reseatFn(tx, {
          bookingRefs: [targetRef],
          reservedSeats: [],
          sessionIds
        });
        await tx.$executeRaw`RELEASE SAVEPOINT kiosk_reseat`;
        touchedSessionIds = displaced?.touchedSessionIds || [];
        const updatedRow = await tx.reservation.findFirst({
          where: { booking_ref: targetRef, status: 'confirmed' },
          select: { assigned_seats: true }
        });
        const candidateSeats = (updatedRow?.assigned_seats || []).filter(Boolean);
        finalSeats = candidateSeats.some((s) => String(s).startsWith('WAIT-')) ? [] : candidateSeats;
      } catch (err) {
        // 重排失敗或資料庫異常：回滾到 SAVEPOINT，復原所有已被異動的座位並復原交易可用狀態
        await tx.$executeRaw`ROLLBACK TO SAVEPOINT kiosk_reseat`;
        // 仍然排不到實體座位：照樣開門，seats 回空陣列
        finalSeats = [];
        touchedSessionIds = [];
      }
    }

    await applyCheckInRecords(tx, {
      booking_ref: targetRef,
      reservations: lockedRows,
      seats: finalSeats,
      start_timer: true,
      staffName: '報到機',
      seat_source: undefined,
      is_seat_locked: true,
      now,
      touchedSessionIds
    });

    const [zone, boards] = await Promise.all([
      resolveZoneForSeats(tx, bookingDateObj, finalSeats),
      summarizeBookingBoards(tx, targetRef)
    ]);

    return {
      result: 'FIRST_CHECKIN',
      isFirstCheckin: true,
      seats: finalSeats,
      zone,
      boards,
      user: lockedFirst.user,
      pax: lockedFirst.pax
    };
  });

  if (txOutcome.notFound) {
    return finish('NOT_FOUND', false);
  }
  if (txOutcome.ended) {
    return finish(
      'ENDED',
      false,
      buildBookingBody({ user: txOutcome.user, pax: txOutcome.pax, start, openAt, until, ironStr, includeSeats: false }),
      { bookingRef: targetRef, userId: txOutcome.user?.id || firstRes.user_id }
    );
  }

  const bookingBody = buildBookingBody({
    user: txOutcome.user,
    pax: txOutcome.pax,
    zone: txOutcome.zone,
    seats: txOutcome.seats,
    start,
    openAt,
    until,
    ironStr,
    includeSeats: true
  });

  const out = await finish(txOutcome.result, true, bookingBody, {
    bookingRef: targetRef,
    userId: txOutcome.user?.id || firstRes.user_id
  });

  // 首次成功進門於交易完成後通知顯示屏並推 LINE（推播失敗不影響開門；不看 line_auto_notify_booking；與手動報到共用防重發）
  if (txOutcome.isFirstCheckin) {
    try {
      displayBus.floorChanged();
    } catch (busErr) {
      console.warn('[accessService] displayBus.floorChanged failed:', busErr?.message || busErr);
    }
  }

  if (txOutcome.isFirstCheckin && notifyFn !== null) {
    const runLineNotify = () =>
      sendSelfServiceFirstCheckinOnce(
        db,
        {
          booking_ref: targetRef,
          session_date: bookingDateStr,
          seats: txOutcome.seats,
          zone: txOutcome.zone,
          open_at: openAt,
          until,
          iron_text: ironStr,
          boards: txOutcome.boards || []
        },
        txOutcome.user,
        notifyFn ? { notifyFn } : undefined
      );

    if (process.env.NODE_ENV === 'test' || typeof notifyFn === 'function') {
      try {
        await runLineNotify();
      } catch (lineErr) {
        console.warn('[accessService] first check-in LINE notify failed:', lineErr?.message || lineErr);
      }
    } else {
      Promise.resolve()
        .then(runLineNotify)
        .catch((lineErr) => {
          console.warn('[accessService] first check-in LINE notify failed:', lineErr?.message || lineErr);
        });
    }
  }

  return out;
}
