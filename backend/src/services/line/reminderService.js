import prisma from '../../prismaClient.js';
import { toTaipeiDateString, dateOnly } from '../../../../shared/time.js';
import { earliestEntry, ironText } from '../../../../shared/selfService.js';
import { sendBookingReminderNotification } from '../../utils/lineMessaging.js';

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const EXCLUDED_ATTENDANCES = new Set(['checked_in', 'completed', 'cancelled', 'no_show']);

/**
 * Compute exact booking start Date in +08:00 Taipei timezone from session_date & start_time ("HH:mm").
 */
export function computeBookingStartAt(sessionDate, startTime) {
  const ymd = toTaipeiDateString(sessionDate);
  const cleanTime = String(startTime || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd) || !/^\d{2}:\d{2}$/.test(cleanTime)) {
    return null;
  }
  const dt = new Date(`${ymd}T${cleanTime}:00+08:00`);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

/**
 * Rolling 24h window: strictly now < bookingStartAt && (bookingStartAt - now) <= 24h.
 */
export function shouldSend24hReminder(now, bookingStartAt) {
  if (!bookingStartAt) return false;
  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const startMs = bookingStartAt instanceof Date ? bookingStartAt.getTime() : new Date(bookingStartAt).getTime();
  if (Number.isNaN(nowMs) || Number.isNaN(startMs)) return false;
  const diff = startMs - nowMs;
  return diff > 0 && diff <= TWENTY_FOUR_HOURS_MS;
}

function addDaysYmd(ymd, delta) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

function isBookingEligibleForReminder(rows, prepay, now) {
  if (!Array.isArray(rows) || rows.length === 0) return { eligible: false, reason: 'no_rows' };
  const confirmed = rows.filter((r) => r.status === 'confirmed');
  if (confirmed.length === 0) return { eligible: false, reason: 'not_confirmed' };
  if (confirmed.some((r) => r.attendance && EXCLUDED_ATTENDANCES.has(r.attendance))) {
    return { eligible: false, reason: 'attendance_excluded' };
  }

  const sessions = confirmed.map((r) => r.session).filter(Boolean).sort((a, b) => a.start_time.localeCompare(b.start_time));
  if (sessions.length === 0) return { eligible: false, reason: 'no_session' };

  const firstSess = sessions[0];
  const lastSess = sessions[sessions.length - 1];
  const bookingStartAt = computeBookingStartAt(firstSess.session_date, firstSess.start_time);
  if (!shouldSend24hReminder(now, bookingStartAt)) {
    return { eligible: false, reason: 'outside_24h_window', bookingStartAt };
  }

  const isSelf = confirmed.some((r) => Boolean(r.is_self_service));
  if (isSelf) {
    const first = confirmed[0];
    const isPaidOrPayAtStore =
      Boolean(first.is_paid) ||
      ['paid', 'waived'].includes(first.billing_status) ||
      prepay?.status === 'verified' ||
      prepay?.status === 'pay_at_store';
    // If prepay exists and is not verified/pay_at_store, skip (e.g. pending_payment / reported / mismatch / expired)
    if (prepay && !isPaidOrPayAtStore) {
      return { eligible: false, reason: 'self_prepay_unverified', isSelf };
    }
    if (!prepay && !isPaidOrPayAtStore) {
      return { eligible: false, reason: 'self_prepay_missing', isSelf };
    }
  }

  return {
    eligible: true,
    isSelf,
    confirmed,
    firstSess,
    lastSess,
    bookingStartAt
  };
}

/**
 * Send 24h-before reminder once for a single booking_ref (deduplicated via LineMessageLog).
 */
export async function sendBookingReminderOnce(
  db = prisma,
  bookingRef,
  { now = new Date(), notifyFn = sendBookingReminderNotification } = {}
) {
  const ref = bookingRef ? String(bookingRef).trim() : '';
  if (!ref) return { skipped: true, reason: 'empty_ref' };

  const [rows, prepay, globalSetting, kioskSetting] = await Promise.all([
    db.reservation.findMany({
      where: { booking_ref: ref },
      include: {
        session: true,
        user: {
          select: {
            id: true,
            name: true,
            line_user_id: true,
            is_staff_account: true
          }
        }
      }
    }),
    db.bookingPrepay?.findUnique?.({ where: { booking_ref: ref } }).catch(() => null) ?? null,
    db.globalSetting?.findUnique?.({
      where: { id: 1 },
      select: {
        line_automation_master_enabled: true,
        line_auto_push_enabled: true,
        line_auto_reminder_regular: true,
        line_auto_reminder_self: true,
        store_address: true,
        store_hours_text: true
      }
    }).catch(() => null) ?? null,
    db.kioskSetting?.findUnique?.({ where: { id: 1 } }).catch(() => null) ?? null
  ]);

  if (globalSetting?.line_automation_master_enabled === false || globalSetting?.line_auto_push_enabled === false) {
    return { skipped: true, reason: 'automation_disabled', disabled: true };
  }

  const check = isBookingEligibleForReminder(rows, prepay, now);
  if (!check.eligible) {
    return { skipped: true, reason: check.reason };
  }

  const switchOn = check.isSelf
    ? Boolean(globalSetting?.line_auto_reminder_self)
    : Boolean(globalSetting?.line_auto_reminder_regular);
  if (!switchOn) {
    return { skipped: true, reason: 'reminder_switch_off' };
  }

  const user = check.confirmed[0]?.user;
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) {
    return { skipped: true, reason: 'no_line_user' };
  }

  // Deduplication check
  if (db.lineMessageLog?.findFirst) {
    const existing = await db.lineMessageLog.findFirst({
      where: {
        booking_ref: ref,
        event_type: 'booking_reminder_1d',
        status: { in: ['sent', 'skipped_staff'] }
      },
      select: { id: true, status: true }
    });
    if (existing) {
      return { deduplicated: true, existing_log_id: existing.id };
    }
  }

  const dateYmd = toTaipeiDateString(check.firstSess.session_date);
  const dailySetting = check.isSelf
    ? await db.dailySetting?.findUnique?.({ where: { date: dateOnly(dateYmd) } }).catch(() => null)
    : null;

  const openAt = earliestEntry(check.firstSess.start_time, kioskSetting?.early_minutes ?? 30);
  const ironStr = check.isSelf
    ? ironText({
        iron_mode: dailySetting?.iron_mode || 'today',
        iron_date: dailySetting?.iron_date,
        iron_time: dailySetting?.iron_time || null,
        date: dateYmd,
        today: toTaipeiDateString(now)
      })
    : '';

  const info = {
    booking_ref: ref,
    is_self_service: check.isSelf,
    session_date: check.firstSess.session_date,
    time_range: `${check.firstSess.start_time}-${check.lastSess.end_time}`,
    pax: check.confirmed[0].pax || 1,
    open_at: openAt,
    iron_text: ironStr,
    store_address: globalSetting?.store_address || '',
    store_hours_text: globalSetting?.store_hours_text || ''
  };

  return notifyFn(info, user, { isAuto: true, client: db, force: true });
}

/**
 * Scan today + tomorrow Taipei dates and dispatch rolling 24h reminders once per booking_ref.
 */
export async function runBooking24hReminderScan(
  now = new Date(),
  client = prisma,
  { notifyFn = sendBookingReminderNotification } = {}
) {
  const gs = await client.globalSetting?.findUnique?.({
    where: { id: 1 },
    select: {
      line_automation_master_enabled: true,
      line_auto_push_enabled: true,
      line_auto_reminder_regular: true,
      line_auto_reminder_self: true
    }
  }).catch(() => null);

  if (gs?.line_automation_master_enabled === false || gs?.line_auto_push_enabled === false) {
    return { scanned: 0, sent: 0, skipped: 0, deduplicated: 0, disabled: true };
  }

  if (!gs?.line_auto_reminder_regular && !gs?.line_auto_reminder_self) {
    return { scanned: 0, sent: 0, skipped: 0, deduplicated: 0, disabled: true };
  }

  const todayYmd = toTaipeiDateString(now);
  const tomorrowYmd = addDaysYmd(todayYmd, 1);

  const candidateRows = await client.reservation.findMany({
    where: {
      status: 'confirmed',
      session: {
        session_date: {
          in: [dateOnly(todayYmd), dateOnly(tomorrowYmd)]
        }
      }
    },
    select: { booking_ref: true }
  });

  const refs = Array.from(new Set(candidateRows.map((r) => r.booking_ref).filter(Boolean)));
  let sent = 0;
  let skipped = 0;
  let deduplicated = 0;
  let failed = 0;

  for (const ref of refs) {
    try {
      const outcome = await sendBookingReminderOnce(client, ref, { now, notifyFn });
      if (outcome?.deduplicated) deduplicated++;
      else if (outcome?.skipped) skipped++;
      else sent++;
    } catch (err) {
      failed++;
      console.warn(`[reminderService] Failed sending reminder for ${ref}:`, err.message);
    }
  }

  return { scanned: refs.length, sent, skipped, deduplicated, failed };
}

/**
 * Preview eligible pending reminders within the next 24h without exposing customer PII.
 */
export async function previewUpcomingReminders(now = new Date(), client = prisma) {
  const todayYmd = toTaipeiDateString(now);
  const tomorrowYmd = addDaysYmd(todayYmd, 1);

  const rows = await client.reservation.findMany({
    where: {
      status: 'confirmed',
      session: {
        session_date: {
          in: [dateOnly(todayYmd), dateOnly(tomorrowYmd)]
        }
      }
    },
    include: {
      session: true,
      user: { select: { line_user_id: true } }
    }
  });

  const byRef = new Map();
  for (const r of rows) {
    if (!r.booking_ref) continue;
    if (!byRef.has(r.booking_ref)) byRef.set(r.booking_ref, []);
    byRef.get(r.booking_ref).push(r);
  }

  const refs = Array.from(byRef.keys());
  if (refs.length === 0) return { regular: 0, self: 0 };

  const [prepays, sentLogs] = await Promise.all([
    client.bookingPrepay?.findMany?.({
      where: { booking_ref: { in: refs } },
      select: { booking_ref: true, status: true }
    }).catch(() => []) ?? [],
    client.lineMessageLog?.findMany?.({
      where: {
        booking_ref: { in: refs },
        event_type: 'booking_reminder_1d',
        status: { in: ['sent', 'skipped_staff'] }
      },
      select: { booking_ref: true }
    }).catch(() => []) ?? []
  ]);

  const prepayMap = new Map(prepays.map((p) => [p.booking_ref, p]));
  const sentSet = new Set(sentLogs.map((l) => l.booking_ref));

  let regular = 0;
  let self = 0;
  for (const ref of refs) {
    if (sentSet.has(ref)) continue;
    const refRows = byRef.get(ref);
    const user = refRows[0]?.user;
    if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) continue;
    const check = isBookingEligibleForReminder(refRows, prepayMap.get(ref) || null, now);
    if (!check.eligible) continue;
    if (check.isSelf) self++;
    else regular++;
  }

  return { regular, self };
}
