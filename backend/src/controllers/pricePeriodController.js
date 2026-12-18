import prisma from '../prismaClient.js';
import auditService from '../services/audit/auditService.js';
import displayBus from '../services/display/displayBus.js';
import { getDayInfoRange } from '../services/calendar/dayType.js';
import { buildBillInput } from '../services/billing/billInput.js';
import { refreshBillingCache } from '../services/billing/billService.js';
import { computeBill } from '../../../shared/billing.js';
import { computeDayInfo, enumerateDateStrs } from '../../../shared/dayType.js';
import {
  matchesPricePeriod,
  pickActivePricePeriod,
  resolveEffectiveDailyRates
} from '../../../shared/selfService.js';
import { dateOnly, toTaipeiDateString } from '../../../shared/time.js';
import { getAdminDeviceInfo } from '../utils/deviceParser.js';

const VALID_DAY_SCOPES = new Set(['all', 'weekday', 'holiday', 'self']);

function shiftTaipeiYmd(ymd, deltaDays) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
  return dt.toISOString().slice(0, 10);
}

function isValidYmd(str) {
  if (typeof str !== 'string') return false;
  const trimmed = str.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const d = dateOnly(trimmed);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === trimmed;
}

function parseStrictNullableInt(raw, { min = 0, max = 10000 } = {}) {
  if (raw === null || raw === undefined || raw === '') {
    return { ok: true, value: null };
  }
  if (typeof raw === 'boolean') {
    return { ok: false, error: `必須為 ${min}–${max} 的整數` };
  }
  const str = String(raw).trim();
  if (!/^-?\d+$/.test(str)) {
    return { ok: false, error: `必須為 ${min}–${max} 的整數` };
  }
  const num = Number(str);
  if (!Number.isSafeInteger(num) || num < min || num > max) {
    return { ok: false, error: `必須為 ${min}–${max} 的整數` };
  }
  return { ok: true, value: num };
}

function validatePricePeriodPayload(body = {}) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 30) {
    return { error: '請填寫 1–30 字的檔期名稱', field: 'name' };
  }

  const startStr = typeof body.start_date === 'string' ? body.start_date.trim() : '';
  const endStr = typeof body.end_date === 'string' ? body.end_date.trim() : '';
  if (!isValidYmd(startStr)) {
    return { error: '請提供有效的開始日期 (YYYY-MM-DD)', field: 'start_date' };
  }
  if (!isValidYmd(endStr)) {
    return { error: '請提供有效的結束日期 (YYYY-MM-DD)', field: 'end_date' };
  }
  if (endStr < startStr) {
    return { error: '結束日期不可早於開始日期', field: 'end_date' };
  }

  const startDate = dateOnly(startStr);
  const endDate = dateOnly(endStr);
  const spanDays = Math.round((endDate.getTime() - startDate.getTime()) / 86400000) + 1;
  if (spanDays > 365) {
    return { error: '單筆檔期最長不可超過 365 天', field: 'end_date' };
  }

  const day_scope = body.day_scope !== undefined && body.day_scope !== null && body.day_scope !== ''
    ? String(body.day_scope).trim()
    : 'all';
  if (!VALID_DAY_SCOPES.has(day_scope)) {
    return { error: '適用日型須為 all、weekday、holiday 或 self', field: 'day_scope' };
  }

  let days_of_week = [];
  if (body.days_of_week !== undefined && body.days_of_week !== null) {
    if (!Array.isArray(body.days_of_week)) {
      return { error: '星期幾設定須為陣列', field: 'days_of_week' };
    }
    const seen = new Set();
    for (const item of body.days_of_week) {
      if (typeof item === 'boolean' || !/^\d+$/.test(String(item).trim())) {
        return { error: '星期幾須為 0–6 的整數', field: 'days_of_week' };
      }
      const dow = Number(String(item).trim());
      if (dow < 0 || dow > 6) {
        return { error: '星期幾須介於 0（日）至 6（六）', field: 'days_of_week' };
      }
      if (seen.has(dow)) {
        return { error: '星期幾不可重複', field: 'days_of_week' };
      }
      seen.add(dow);
      days_of_week.push(dow);
    }
    days_of_week.sort((a, b) => a - b);
  }

  const hourlyRes = parseStrictNullableInt(body.hourly_price, { min: 0, max: 10000 });
  if (!hourlyRes.ok) {
    return { error: `每小時價格${hourlyRes.error}`, field: 'hourly_price' };
  }
  const unlimitedRes = parseStrictNullableInt(body.unlimited_price, { min: 0, max: 10000 });
  if (!unlimitedRes.ok) {
    return { error: `不限時價格${unlimitedRes.error}`, field: 'unlimited_price' };
  }

  let allow_unlimited = null;
  if (body.allow_unlimited !== undefined && body.allow_unlimited !== null && body.allow_unlimited !== '') {
    if (typeof body.allow_unlimited !== 'boolean') {
      return { error: '是否開放不限時須為布林值或 null', field: 'allow_unlimited' };
    }
    allow_unlimited = body.allow_unlimited;
  }

  if (hourlyRes.value === null && unlimitedRes.value === null && allow_unlimited === null) {
    return {
      error: '每小時價格、不限時價格與是否開放不限時至少須設定一項',
      field: 'hourly_price'
    };
  }

  const priorityRes = parseStrictNullableInt(body.priority, { min: -1000, max: 1000 });
  if (!priorityRes.ok) {
    return { error: '優先序須為 -1000 至 1000 的整數', field: 'priority' };
  }

  let show_in_price_info = false;
  if (body.show_in_price_info !== undefined && body.show_in_price_info !== null) {
    if (typeof body.show_in_price_info !== 'boolean') {
      return { error: '是否於價格說明公開須為布林值', field: 'show_in_price_info' };
    }
    show_in_price_info = body.show_in_price_info;
  }

  return {
    data: {
      name,
      start_date: startDate,
      end_date: endDate,
      startStr,
      endStr,
      day_scope,
      days_of_week,
      hourly_price: hourlyRes.value,
      unlimited_price: unlimitedRes.value,
      allow_unlimited,
      priority: priorityRes.value ?? 0,
      show_in_price_info
    }
  };
}

function computePeriodStatus(period, todayStr) {
  if (!period.is_active) return 'inactive';
  const startStr = toTaipeiDateString(period.start_date);
  const endStr = toTaipeiDateString(period.end_date);
  if (endStr < todayStr) return 'ended';
  if (startStr > todayStr) return 'upcoming';
  return 'active';
}

function serializePeriod(period, todayStr, extra = {}) {
  return {
    id: period.id,
    name: period.name,
    start_date: toTaipeiDateString(period.start_date),
    end_date: toTaipeiDateString(period.end_date),
    day_scope: period.day_scope,
    days_of_week: Array.isArray(period.days_of_week) ? period.days_of_week : [],
    hourly_price: period.hourly_price ?? null,
    unlimited_price: period.unlimited_price ?? null,
    allow_unlimited: period.allow_unlimited ?? null,
    priority: period.priority ?? 0,
    is_active: Boolean(period.is_active),
    show_in_price_info: Boolean(period.show_in_price_info),
    status: computePeriodStatus(period, todayStr),
    created_by: period.created_by || null,
    updated_by: period.updated_by || null,
    created_at: period.created_at,
    updated_at: period.updated_at,
    ...extra
  };
}

function serializePublicPeriod(period) {
  return {
    id: period.id,
    name: period.name,
    start_date: toTaipeiDateString(period.start_date),
    end_date: toTaipeiDateString(period.end_date),
    day_scope: period.day_scope,
    days_of_week: Array.isArray(period.days_of_week) ? period.days_of_week : [],
    hourly_price: period.hourly_price ?? null,
    unlimited_price: period.unlimited_price ?? null,
    allow_unlimited: period.allow_unlimited ?? null,
    priority: period.priority ?? 0,
    show_in_price_info: Boolean(period.show_in_price_info)
  };
}

function scopesCanOverlap(scopeA, scopeB) {
  if (scopeA === 'all' || scopeB === 'all') return true;
  return scopeA === scopeB;
}

function weekdaysCanOverlap(dowsA = [], dowsB = []) {
  if (!Array.isArray(dowsA) || dowsA.length === 0) return true;
  if (!Array.isArray(dowsB) || dowsB.length === 0) return true;
  const setB = new Set(dowsB.map(Number));
  return dowsA.some((d) => setB.has(Number(d)));
}

function computeDraftWinsOverlap(draftPriority, excludeId, existingPeriod) {
  if (draftPriority > existingPeriod.priority) return true;
  if (draftPriority < existingPeriod.priority) return false;
  if (excludeId == null) return true;
  return Number(excludeId) > existingPeriod.id;
}

async function analyzePricePeriodImpact(client, draft, { excludeId = null, todayStr = toTaipeiDateString(new Date()) } = {}) {
  const effectiveStartStr = draft.startStr > todayStr ? draft.startStr : todayStr;
  const simulatedDraft = {
    id: excludeId != null ? Number(excludeId) : 999999999,
    name: draft.name,
    start_date: draft.startStr,
    end_date: draft.endStr,
    day_scope: draft.day_scope,
    days_of_week: draft.days_of_week,
    hourly_price: draft.hourly_price,
    unlimited_price: draft.unlimited_price,
    allow_unlimited: draft.allow_unlimited,
    priority: draft.priority,
    is_active: true
  };

  const existingActivePeriods = await client.pricePeriod.findMany({
    where: {
      is_active: true,
      start_date: { lte: draft.end_date },
      end_date: { gte: draft.start_date },
      ...(excludeId != null ? { id: { not: Number(excludeId) } } : {})
    },
    orderBy: [{ priority: 'desc' }, { id: 'desc' }]
  });

  const overlapping_periods = existingActivePeriods
    .filter((p) =>
      scopesCanOverlap(draft.day_scope, p.day_scope) &&
      weekdaysCanOverlap(draft.days_of_week, p.days_of_week)
    )
    .map((p) => ({
      id: p.id,
      name: p.name,
      start_date: toTaipeiDateString(p.start_date),
      end_date: toTaipeiDateString(p.end_date),
      day_scope: p.day_scope,
      priority: p.priority,
      winner: computeDraftWinsOverlap(draft.priority, excludeId, p) ? 'draft' : 'existing'
    }));

  if (draft.endStr < effectiveStartStr) {
    return {
      overlapping_periods,
      eligible_bookings: [],
      skipped_protected_count: 0,
      has_price_increase: false,
      has_any_drop: false,
      is_pure_price_drop: false,
      _internalTargets: []
    };
  }

  const evalStartDate = dateOnly(effectiveStartStr);
  const evalEndDate = draft.end_date;

  const [globalSetting, dailySettings, dayInfoMap, existingInFutureRange] = await Promise.all([
    client.globalSetting.findUnique({ where: { id: 1 } }),
    client.dailySetting.findMany({
      where: { date: { gte: evalStartDate, lte: evalEndDate } }
    }),
    getDayInfoRange(client, effectiveStartStr, draft.endStr),
    client.pricePeriod.findMany({
      where: {
        is_active: true,
        start_date: { lte: evalEndDate },
        end_date: { gte: evalStartDate },
        ...(excludeId != null ? { id: { not: Number(excludeId) } } : {})
      }
    })
  ]);

  const dailyByDate = new Map(dailySettings.map((ds) => [toTaipeiDateString(ds.date), ds]));
  const simulatedPeriods = [...existingInFutureRange, simulatedDraft];

  let has_price_increase = false;
  let has_any_drop = false;
  const evalDateStrs = enumerateDateStrs(effectiveStartStr, draft.endStr);

  for (const dStr of evalDateStrs) {
    const ds = dailyByDate.get(dStr) || null;
    const rawDayInfo = dayInfoMap.get(dStr) || computeDayInfo({ date: dStr, dailySetting: ds });
    const dayInfo = {
      ...rawDayInfo,
      type: rawDayInfo.type === 'closed' ? (ds?.day_type === 'closed' ? 'closed' : computeDayInfo({ date: dStr, dailySetting: ds }).type) : rawDayInfo.type
    };
    const isSelf = Boolean(ds?.is_self_service) || dayInfo.type === 'self';
    if (!matchesPricePeriod(simulatedDraft, { date: dStr, dayInfo, isSelf })) continue;

    const beforeRates = resolveEffectiveDailyRates({
      globalSetting,
      dailySetting: ds,
      dayInfo,
      pricePeriods: existingInFutureRange,
      date: dStr
    });
    const afterRates = resolveEffectiveDailyRates({
      globalSetting,
      dailySetting: ds,
      dayInfo,
      pricePeriods: simulatedPeriods,
      date: dStr
    });

    if (
      afterRates.hourly_price > beforeRates.hourly_price ||
      afterRates.unlimited_price > beforeRates.unlimited_price ||
      (beforeRates.allow_unlimited && !afterRates.allow_unlimited)
    ) {
      has_price_increase = true;
    }
    if (
      afterRates.hourly_price < beforeRates.hourly_price ||
      afterRates.unlimited_price < beforeRates.unlimited_price
    ) {
      has_any_drop = true;
    }
  }

  // Query confirmed reservations inside [effectiveStartDate, evalEndDate] (NO user PII selected)
  const resRows = await client.reservation.findMany({
    where: {
      status: 'confirmed',
      session: {
        session_date: { gte: evalStartDate, lte: evalEndDate }
      }
    },
    select: {
      id: true,
      booking_ref: true,
      session_id: true,
      pax: true,
      status: true,
      is_unlimited: true,
      is_walk_in: true,
      is_paid: true,
      is_amount_manual: true,
      is_self_service: true,
      billing_status: true,
      amount_received: true,
      has_refund: true,
      total_amount: true,
      checkout_details: true,
      pricing_snapshot: true,
      assigned_seats: true,
      session: {
        select: {
          session_date: true,
          start_time: true,
          end_time: true
        }
      }
    },
    orderBy: [{ session: { start_time: 'asc' } }]
  });

  if (resRows.length === 0) {
    return {
      overlapping_periods,
      eligible_bookings: [],
      skipped_protected_count: 0,
      has_price_increase,
      has_any_drop,
      is_pure_price_drop: has_any_drop && !has_price_increase,
      _internalTargets: []
    };
  }

  const byRef = new Map();
  for (const row of resRows) {
    if (!byRef.has(row.booking_ref)) byRef.set(row.booking_ref, []);
    byRef.get(row.booking_ref).push(row);
  }
  const allRefs = Array.from(byRef.keys());

  const [validPayments, prepays, persons, equipments] = await Promise.all([
    client.payment.findMany({
      where: { booking_ref: { in: allRefs }, voided_at: null },
      select: { booking_ref: true }
    }),
    client.bookingPrepay.findMany({
      where: { booking_ref: { in: allRefs } },
      select: { booking_ref: true }
    }),
    client.bookingPerson.findMany({
      where: { booking_ref: { in: allRefs } },
      include: { pauses: true },
      orderBy: { person_no: 'asc' }
    }),
    client.bookingEquipment.findMany({
      where: { booking_ref: { in: allRefs } },
      include: { equipment: true },
      orderBy: [{ unit_group: 'asc' }, { segment_no: 'asc' }]
    })
  ]);

  const unitGroups = [...new Set(equipments.map((be) => be.unit_group).filter(Boolean))];
  const boardPauses = unitGroups.length > 0
    ? await client.boardPause.findMany({
        where: { unit_group: { in: unitGroups } },
        orderBy: { started_at: 'asc' }
      })
    : [];

  const refsWithActivePayment = new Set(validPayments.map((p) => p.booking_ref));
  const refsWithPrepay = new Set(prepays.map((p) => p.booking_ref));
  const personsByRef = new Map();
  for (const p of persons) {
    if (!personsByRef.has(p.booking_ref)) personsByRef.set(p.booking_ref, []);
    personsByRef.get(p.booking_ref).push(p);
  }
  const equipsByRef = new Map();
  for (const eq of equipments) {
    if (!equipsByRef.has(eq.booking_ref)) equipsByRef.set(eq.booking_ref, []);
    equipsByRef.get(eq.booking_ref).push(eq);
  }
  const pausesByGroup = new Map();
  for (const bp of boardPauses) {
    if (!bp.unit_group) continue;
    if (!pausesByGroup.has(bp.unit_group)) pausesByGroup.set(bp.unit_group, []);
    pausesByGroup.get(bp.unit_group).push(bp);
  }

  const eligible_bookings = [];
  const _internalTargets = [];
  let skipped_protected_count = 0;
  const nowDate = new Date();

  for (const [bookingRef, groupRows] of byRef.entries()) {
    const firstRes = groupRows[0];
    const dateStr = toTaipeiDateString(firstRes.session.session_date);
    const ds = dailyByDate.get(dateStr) || null;
    const dayInfo = dayInfoMap.get(dateStr) || computeDayInfo({ date: dateStr, dailySetting: ds });
    const isSelf = Boolean(firstRes.is_self_service) || Boolean(ds?.is_self_service);

    if (!matchesPricePeriod(simulatedDraft, { date: dateStr, dayInfo, isSelf })) {
      continue;
    }

    const isProtected =
      Boolean(firstRes.is_self_service) ||
      refsWithPrepay.has(bookingRef) ||
      Boolean(firstRes.is_paid) ||
      Number(firstRes.amount_received || 0) > 0 ||
      ['paid', 'partial', 'waived'].includes(firstRes.billing_status || '') ||
      refsWithActivePayment.has(bookingRef) ||
      Boolean(firstRes.is_amount_manual);

    if (isProtected) {
      skipped_protected_count += 1;
      continue;
    }

    // Blocked by DailySetting override? Resolve full daily vs simulated period
    const afterRates = resolveEffectiveDailyRates({
      globalSetting,
      dailySetting: ds,
      dayInfo,
      pricePeriods: simulatedPeriods,
      date: dateStr
    });
    if (afterRates.has_daily_override && ds?.hourly_price != null && ds?.unlimited_price != null) {
      continue;
    }
    if (afterRates.price_period?.id !== simulatedDraft.id) {
      continue;
    }

    const snap = firstRes.pricing_snapshot || groupRows.find((r) => r.pricing_snapshot)?.pricing_snapshot;
    let oldRates;
    if (snap && typeof snap === 'object' && snap.hourly !== undefined && snap.unlimited !== undefined) {
      oldRates = {
        hourly_price: Number(snap.hourly),
        unlimited_price: Number(snap.unlimited),
        allow_unlimited: snap.allow_unlimited !== false,
        is_weekend: Boolean(snap.is_weekend)
      };
    } else {
      oldRates = resolveEffectiveDailyRates({
        globalSetting,
        dailySetting: ds,
        dayInfo,
        pricePeriods: existingInFutureRange,
        date: dateStr
      });
    }

    const newHourly = afterRates.hourly_price;
    const newUnlimited = afterRates.unlimited_price;
    const oldHourly = oldRates.hourly_price;
    const oldUnlimited = oldRates.unlimited_price;

    if (newHourly > oldHourly || newUnlimited > oldUnlimited) {
      continue;
    }
    if (!(newHourly < oldHourly || newUnlimited < oldUnlimited)) {
      continue;
    }
    if (firstRes.is_unlimited && afterRates.allow_unlimited === false) {
      continue;
    }

    const bookingEquips = equipsByRef.get(bookingRef) || [];
    const relevantPauses = [];
    for (const eq of bookingEquips) {
      if (eq.unit_group && pausesByGroup.has(eq.unit_group)) {
        relevantPauses.push(...pausesByGroup.get(eq.unit_group));
      }
    }
    const bookingPersons = personsByRef.get(bookingRef) || [];
    const effectiveDraft = firstRes.checkout_details || (firstRes.is_unlimited
      ? {
          version: 2,
          persons: Array.from({ length: firstRes.pax || 1 }, (_, idx) => ({
            person_no: idx + 1,
            mode: 'unlimited'
          }))
        }
      : null);

    const oldBillInput = buildBillInput({
      bookingRef,
      reservations: groupRows,
      bookingPersons,
      bookingEquipments: bookingEquips,
      boardPauses: relevantPauses,
      payments: [],
      globalSetting: globalSetting || {},
      pricing: oldRates,
      now: nowDate,
      draft: effectiveDraft
    });
    const newBillInput = buildBillInput({
      bookingRef,
      reservations: groupRows,
      bookingPersons,
      bookingEquipments: bookingEquips,
      boardPauses: relevantPauses,
      payments: [],
      globalSetting: globalSetting || {},
      pricing: afterRates,
      now: nowDate,
      draft: effectiveDraft
    });

    const oldTotal = computeBill(oldBillInput)?.summary?.amount_due ?? firstRes.total_amount ?? 0;
    const newTotal = computeBill(newBillInput)?.summary?.amount_due ?? oldTotal;

    if (newTotal >= oldTotal) {
      continue;
    }

    eligible_bookings.push({
      booking_ref: bookingRef,
      date: dateStr,
      pax: firstRes.pax,
      old_hourly: oldHourly,
      new_hourly: newHourly,
      old_unlimited: oldUnlimited,
      new_unlimited: newUnlimited,
      old_total: oldTotal,
      new_total: newTotal
    });

    _internalTargets.push({
      booking_ref: bookingRef,
      old_snapshot: snap && typeof snap === 'object' ? snap : null,
      new_hourly: newHourly,
      new_unlimited: newUnlimited,
      new_allow_unlimited: afterRates.allow_unlimited,
      is_weekend: afterRates.is_weekend,
      old_total: oldTotal,
      new_total: newTotal
    });
  }

  return {
    overlapping_periods,
    eligible_bookings,
    skipped_protected_count,
    has_price_increase,
    has_any_drop,
    is_pure_price_drop: has_any_drop && !has_price_increase,
    _internalTargets
  };
}

function coversDateYmd(period, targetYmd) {
  if (!period || !period.is_active) return false;
  const s = toTaipeiDateString(period.start_date);
  const e = toTaipeiDateString(period.end_date);
  return s <= targetYmd && e >= targetYmd;
}

export const getPublicPricePeriods = async (req, res) => {
  try {
    const todayStr = toTaipeiDateString(new Date());
    const maxStartStr = shiftTaipeiYmd(todayStr, 60);
    const allPeriods = await prisma.pricePeriod.findMany({
      where: {
        is_active: true,
        end_date: { gte: dateOnly(todayStr) },
        start_date: { lte: dateOnly(maxStartStr) }
      },
      orderBy: [{ start_date: 'asc' }, { priority: 'desc' }, { id: 'desc' }]
    });
    const active_periods = allPeriods.map(serializePublicPeriod);
    const periods = allPeriods
      .filter((p) => p.show_in_price_info === true)
      .map(serializePublicPeriod);
    res.json({ periods, active_periods });
  } catch (error) {
    console.error('Error fetching public price periods:', error);
    res.status(500).json({ error: '取得期間特價失敗' });
  }
};

export const listPricePeriods = async (req, res) => {
  try {
    const todayStr = toTaipeiDateString(new Date());
    const periods = await prisma.pricePeriod.findMany({
      orderBy: [{ is_active: 'desc' }, { start_date: 'desc' }, { priority: 'desc' }, { id: 'desc' }]
    });
    if (periods.length === 0) {
      return res.json({ periods: [] });
    }

    let minStart = periods[0].start_date;
    let maxEnd = periods[0].end_date;
    for (const p of periods) {
      if (p.start_date < minStart) minStart = p.start_date;
      if (p.end_date > maxEnd) maxEnd = p.end_date;
    }

    const dailySettings = await prisma.dailySetting.findMany({
      where: { date: { gte: minStart, lte: maxEnd } }
    });
    const dailyMap = new Map(dailySettings.map((ds) => [toTaipeiDateString(ds.date), ds]));

    const serialized = periods.map((p) => {
      const startStr = toTaipeiDateString(p.start_date);
      const endStr = toTaipeiDateString(p.end_date);
      const dates = enumerateDateStrs(startStr, endStr);
      let appliedCount = 0;
      for (const dStr of dates) {
        const ds = dailyMap.get(dStr) || null;
        const info = computeDayInfo({ date: dStr, dailySetting: ds });
        if (matchesPricePeriod(p, { date: dStr, dayInfo: info, isSelf: info.type === 'self' })) {
          appliedCount += 1;
        }
      }
      return serializePeriod(p, todayStr, { applied_days_count: appliedCount });
    });

    res.json({ periods: serialized });
  } catch (error) {
    console.error('Error listing price periods:', error);
    res.status(500).json({ error: '取得期間特價列表失敗' });
  }
};

export const previewPricePeriodImpact = async (req, res) => {
  const parsed = validatePricePeriodPayload(req.body || {});
  if (parsed.error) {
    return res.status(422).json({ error: parsed.error, field: parsed.field });
  }

  let excludeId = null;
  if (req.body?.exclude_id !== undefined && req.body?.exclude_id !== null && req.body?.exclude_id !== '') {
    const idNum = Number(req.body.exclude_id);
    if (!Number.isSafeInteger(idNum) || idNum <= 0) {
      return res.status(422).json({ error: 'exclude_id 無效' });
    }
    excludeId = idNum;
  }

  try {
    const todayStr = toTaipeiDateString(new Date());
    const impact = await analyzePricePeriodImpact(prisma, parsed.data, { excludeId, todayStr });
    res.json({
      overlapping_periods: impact.overlapping_periods,
      eligible_bookings: impact.eligible_bookings,
      skipped_protected_count: impact.skipped_protected_count,
      is_pure_price_drop: impact.is_pure_price_drop,
      has_price_increase: impact.has_price_increase
    });
  } catch (error) {
    console.error('Error previewing price period impact:', error);
    res.status(500).json({ error: '預覽檔期影響失敗' });
  }
};

export const createPricePeriod = async (req, res) => {
  const parsed = validatePricePeriodPayload(req.body || {});
  if (parsed.error) {
    return res.status(422).json({ error: parsed.error, field: parsed.field });
  }

  const todayStr = toTaipeiDateString(new Date());
  if (parsed.data.startStr < todayStr) {
    return res.status(422).json({ error: '新增檔期的開始日期不可早於今天（台北時間）', field: 'start_date' });
  }

  const syncRequested = req.body?.sync_unpaid_lower_bookings === true;
  const deviceInfo = getAdminDeviceInfo(req);
  const staffName = req.user?.name || '管理員';
  const staffId = req.user?.id || null;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const impact = await analyzePricePeriodImpact(tx, parsed.data, { excludeId: null, todayStr });
      if (syncRequested && (impact.has_price_increase || !impact.has_any_drop)) {
        const err = new Error('僅純降價促銷檔期可同步調降一般日未付款預約；目前包含漲價或無降價項目，無法同步');
        err.status = 422;
        throw err;
      }

      const saved = await tx.pricePeriod.create({
        data: {
          name: parsed.data.name,
          start_date: parsed.data.start_date,
          end_date: parsed.data.end_date,
          day_scope: parsed.data.day_scope,
          days_of_week: parsed.data.days_of_week,
          hourly_price: parsed.data.hourly_price,
          unlimited_price: parsed.data.unlimited_price,
          allow_unlimited: parsed.data.allow_unlimited,
          priority: parsed.data.priority,
          is_active: true,
          show_in_price_info: parsed.data.show_in_price_info,
          created_by: staffName,
          updated_by: staffName
        }
      });

      await auditService.log(tx, {
        event_type: 'price_period_created',
        category: 'setting',
        target_type: 'price_period',
        target_ref: String(saved.id),
        summary: `新增促銷檔期「${saved.name}」（${parsed.data.startStr}～${parsed.data.endStr}）`,
        after_json: serializePublicPeriod(saved),
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo?.device_id || null,
        device_label: deviceInfo?.device_label || '後台'
      });

      let syncedBookings = [];
      if (syncRequested && impact._internalTargets.length > 0) {
        const nowIso = new Date().toISOString();
        for (const target of impact._internalTargets) {
          const prevSnap = target.old_snapshot || {};
          const nextSnapshot = {
            ...prevSnap,
            hourly: target.new_hourly,
            unlimited: target.new_unlimited,
            allow_unlimited: target.new_allow_unlimited,
            is_weekend: target.is_weekend,
            captured_at: prevSnap.captured_at || nowIso,
            synced_price_period_id: saved.id,
            synced_price_period_name: saved.name,
            synced_at: nowIso
          };
          await tx.reservation.updateMany({
            where: { booking_ref: target.booking_ref, status: 'confirmed' },
            data: { pricing_snapshot: nextSnapshot }
          });
          await refreshBillingCache(tx, target.booking_ref);
          syncedBookings.push({
            booking_ref: target.booking_ref,
            old_total: target.old_total,
            new_total: target.new_total
          });
        }

        await auditService.log(tx, {
          event_type: 'price_period_synced_bookings',
          category: 'setting',
          target_type: 'price_period',
          target_ref: String(saved.id),
          summary: `促銷檔期「${saved.name}」降價同步 ${syncedBookings.length} 筆一般日未付款預約`,
          after_json: {
            price_period_id: saved.id,
            synced_count: syncedBookings.length,
            synced_bookings: syncedBookings
          },
          staff_name: staffName,
          staff_id: staffId,
          device_id: deviceInfo?.device_id || null,
          device_label: deviceInfo?.device_label || '後台'
        });
      }

      return { saved, syncedBookings };
    });

    if (coversDateYmd(result.saved, todayStr)) {
      displayBus.settingsChanged();
    }

    res.status(201).json({
      period: serializePeriod(result.saved, todayStr),
      synced_count: result.syncedBookings.length,
      synced_bookings: result.syncedBookings
    });
  } catch (error) {
    if (error.status === 422) {
      return res.status(422).json({ error: error.message });
    }
    console.error('Error creating price period:', error);
    res.status(500).json({ error: '建立促銷檔期失敗' });
  }
};

export const updatePricePeriod = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return res.status(400).json({ error: '無效的檔期 ID' });
  }

  const parsed = validatePricePeriodPayload(req.body || {});
  if (parsed.error) {
    return res.status(422).json({ error: parsed.error, field: parsed.field });
  }

  const todayStr = toTaipeiDateString(new Date());
  const syncRequested = req.body?.sync_unpaid_lower_bookings === true;
  const deviceInfo = getAdminDeviceInfo(req);
  const staffName = req.user?.name || '管理員';
  const staffId = req.user?.id || null;

  try {
    const existing = await prisma.pricePeriod.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: '找不到此促銷檔期' });
    }

    const origStartStr = toTaipeiDateString(existing.start_date);
    const origEndStr = toTaipeiDateString(existing.end_date);

    if (!existing.is_active || origEndStr < todayStr) {
      return res.status(422).json({ error: '已結束或已停用的檔期不可修改價格，請複製為新檔期' });
    }

    if (origStartStr <= todayStr) {
      if (parsed.data.startStr !== origStartStr && parsed.data.startStr < todayStr) {
        return res.status(422).json({ error: '進行中檔期的開始日期不可改到今天之前', field: 'start_date' });
      }
      if (parsed.data.endStr < todayStr) {
        return res.status(422).json({ error: '進行中檔期的結束日期不可早於今天（若要立刻停止請按「立即結束」）', field: 'end_date' });
      }
    } else if (parsed.data.startStr < todayStr) {
      return res.status(422).json({ error: '開始日期不可早於今天（台北時間）', field: 'start_date' });
    }

    const result = await prisma.$transaction(async (tx) => {
      const impact = await analyzePricePeriodImpact(tx, parsed.data, { excludeId: id, todayStr });
      if (syncRequested && (impact.has_price_increase || !impact.has_any_drop)) {
        const err = new Error('僅純降價促銷檔期可同步調降一般日未付款預約；目前包含漲價或無降價項目，無法同步');
        err.status = 422;
        throw err;
      }

      const saved = await tx.pricePeriod.update({
        where: { id },
        data: {
          name: parsed.data.name,
          start_date: parsed.data.start_date,
          end_date: parsed.data.end_date,
          day_scope: parsed.data.day_scope,
          days_of_week: parsed.data.days_of_week,
          hourly_price: parsed.data.hourly_price,
          unlimited_price: parsed.data.unlimited_price,
          allow_unlimited: parsed.data.allow_unlimited,
          priority: parsed.data.priority,
          show_in_price_info: parsed.data.show_in_price_info,
          updated_by: staffName
        }
      });

      await auditService.log(tx, {
        event_type: 'price_period_updated',
        category: 'setting',
        target_type: 'price_period',
        target_ref: String(saved.id),
        summary: `修改促銷檔期「${saved.name}」（${parsed.data.startStr}～${parsed.data.endStr}）`,
        before_json: serializePublicPeriod(existing),
        after_json: serializePublicPeriod(saved),
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo?.device_id || null,
        device_label: deviceInfo?.device_label || '後台'
      });

      let syncedBookings = [];
      if (syncRequested && impact._internalTargets.length > 0) {
        const nowIso = new Date().toISOString();
        for (const target of impact._internalTargets) {
          const prevSnap = target.old_snapshot || {};
          const nextSnapshot = {
            ...prevSnap,
            hourly: target.new_hourly,
            unlimited: target.new_unlimited,
            allow_unlimited: target.new_allow_unlimited,
            is_weekend: target.is_weekend,
            captured_at: prevSnap.captured_at || nowIso,
            synced_price_period_id: saved.id,
            synced_price_period_name: saved.name,
            synced_at: nowIso
          };
          await tx.reservation.updateMany({
            where: { booking_ref: target.booking_ref, status: 'confirmed' },
            data: { pricing_snapshot: nextSnapshot }
          });
          await refreshBillingCache(tx, target.booking_ref);
          syncedBookings.push({
            booking_ref: target.booking_ref,
            old_total: target.old_total,
            new_total: target.new_total
          });
        }

        await auditService.log(tx, {
          event_type: 'price_period_synced_bookings',
          category: 'setting',
          target_type: 'price_period',
          target_ref: String(saved.id),
          summary: `促銷檔期「${saved.name}」降價同步 ${syncedBookings.length} 筆一般日未付款預約`,
          after_json: {
            price_period_id: saved.id,
            synced_count: syncedBookings.length,
            synced_bookings: syncedBookings
          },
          staff_name: staffName,
          staff_id: staffId,
          device_id: deviceInfo?.device_id || null,
          device_label: deviceInfo?.device_label || '後台'
        });
      }

      return { saved, syncedBookings };
    });

    if (coversDateYmd(existing, todayStr) || coversDateYmd(result.saved, todayStr)) {
      displayBus.settingsChanged();
    }

    res.json({
      period: serializePeriod(result.saved, todayStr),
      synced_count: result.syncedBookings.length,
      synced_bookings: result.syncedBookings
    });
  } catch (error) {
    if (error.status === 422) {
      return res.status(422).json({ error: error.message });
    }
    console.error('Error updating price period:', error);
    res.status(500).json({ error: '更新促銷檔期失敗' });
  }
};

export const endEarlyPricePeriod = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return res.status(400).json({ error: '無效的檔期 ID' });
  }

  const todayStr = toTaipeiDateString(new Date());
  const yesterdayStr = shiftTaipeiYmd(todayStr, -1);
  const deviceInfo = getAdminDeviceInfo(req);
  const staffName = req.user?.name || '管理員';
  const staffId = req.user?.id || null;

  try {
    const existing = await prisma.pricePeriod.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: '找不到此促銷檔期' });
    }

    const origStartStr = toTaipeiDateString(existing.start_date);
    const origEndStr = toTaipeiDateString(existing.end_date);
    if (!existing.is_active || origEndStr < todayStr) {
      return res.status(422).json({ error: '此檔期已結束或已停用' });
    }

    const updateData = origStartStr < todayStr
      ? { end_date: dateOnly(yesterdayStr), updated_by: staffName }
      : { is_active: false, updated_by: staffName };

    const saved = await prisma.$transaction(async (tx) => {
      const updated = await tx.pricePeriod.update({
        where: { id },
        data: updateData
      });
      await auditService.log(tx, {
        event_type: 'price_period_ended_early',
        category: 'setting',
        target_type: 'price_period',
        target_ref: String(updated.id),
        summary: `提前結束促銷檔期「${updated.name}」`,
        before_json: serializePublicPeriod(existing),
        after_json: serializePublicPeriod(updated),
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo?.device_id || null,
        device_label: deviceInfo?.device_label || '後台'
      });
      return updated;
    });

    if (origStartStr <= todayStr && origEndStr >= todayStr) {
      displayBus.settingsChanged();
    }

    res.json({ period: serializePeriod(saved, todayStr) });
  } catch (error) {
    console.error('Error ending price period early:', error);
    res.status(500).json({ error: '提前結束檔期失敗' });
  }
};

export const deletePricePeriod = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return res.status(400).json({ error: '無效的檔期 ID' });
  }

  const todayStr = toTaipeiDateString(new Date());
  const deviceInfo = getAdminDeviceInfo(req);
  const staffName = req.user?.name || '管理員';
  const staffId = req.user?.id || null;

  try {
    const existing = await prisma.pricePeriod.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: '找不到此促銷檔期' });
    }

    const origStartStr = toTaipeiDateString(existing.start_date);
    if (existing.is_active && origStartStr <= todayStr) {
      return res.status(422).json({
        error: '進行中或已結束之促銷檔期不可直接刪除，請改用「立即結束」保留稽核紀錄'
      });
    }

    await prisma.$transaction(async (tx) => {
      await tx.pricePeriod.delete({ where: { id } });
      await auditService.log(tx, {
        event_type: 'price_period_deleted',
        category: 'setting',
        target_type: 'price_period',
        target_ref: String(id),
        summary: `刪除促銷檔期「${existing.name}」（${origStartStr}～${toTaipeiDateString(existing.end_date)}）`,
        before_json: serializePublicPeriod(existing),
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo?.device_id || null,
        device_label: deviceInfo?.device_label || '後台'
      });
    });

    res.json({ ok: true, id });
  } catch (error) {
    console.error('Error deleting price period:', error);
    res.status(500).json({ error: '刪除促銷檔期失敗' });
  }
};
