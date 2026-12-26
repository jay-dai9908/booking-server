// shared/selfService.js
// 半自助日共用純函式（前後端皆可直接引用）

import { toTaipeiDateString } from './time.js';

const WEEKDAY_ZH = ['日', '一', '二', '三', '四', '五', '六'];

function normalizeYmd(input) {
  if (!input) return '';
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      return trimmed.slice(0, 10);
    }
  }
  return toTaipeiDateString(input);
}

/**
 * 計算半自助日付款期限（使用日前一日的 hour:00 台北時間）
 * @param {string|Date} dateStr
 * @param {number|string|null} [hour=12]
 * @returns {Date}
 */
export function prepayDeadline(dateStr, hour = 12) {
  const ymd = normalizeYmd(dateStr);
  if (!ymd) return new Date(NaN);
  const hRaw = (hour === undefined || hour === null || hour === '') ? 12 : Number(hour);
  const hSafe = Math.max(0, Math.min(24, Number.isFinite(hRaw) ? Math.floor(hRaw) : 12));
  if (hSafe === 24) {
    return new Date(`${ymd}T00:00:00+08:00`);
  }
  const [y, m, d] = ymd.split('-').map(Number);
  const prevUtc = new Date(Date.UTC(y, m - 1, d - 1));
  const py = prevUtc.getUTCFullYear();
  const pm = String(prevUtc.getUTCMonth() + 1).padStart(2, '0');
  const pd = String(prevUtc.getUTCDate()).padStart(2, '0');
  const hh = String(hSafe).padStart(2, '0');
  return new Date(`${py}-${pm}-${pd}T${hh}:00:00+08:00`);
}

/**
 * 格式化半自助日付款期限小時為顯示字串（24 → 23:59、0..23 → HH:00）
 * @param {number|string|null} [hour=12]
 * @returns {string}
 */
export function formatPrepayDeadlineHour(hour = 12) {
  const hRaw = (hour === undefined || hour === null || hour === '') ? 12 : Number(hour);
  const hSafe = Math.max(0, Math.min(24, Number.isFinite(hRaw) ? Math.floor(hRaw) : 12));
  if (hSafe === 24) return '23:59';
  return `${String(hSafe).padStart(2, '0')}:00`;
}

/**
 * 計算最早可進場時間（HH:MM），不跨到前一天（最小 00:00）
 * @param {string} startTime
 * @param {number} [earlyMinutes=30]
 * @returns {string}
 */
export function earliestEntry(startTime, earlyMinutes = 30) {
  if (!startTime || typeof startTime !== 'string') return '';
  const [h, m] = startTime.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return startTime;
  const early = Math.max(0, Number(earlyMinutes) || 0);
  const totalMins = Math.max(0, h * 60 + m - early);
  const resH = Math.floor(totalMins / 60);
  const resM = totalMins % 60;
  return `${String(resH).padStart(2, '0')}:${String(resM).padStart(2, '0')}`;
}

/**
 * 產生半自助日熨燙時間說明文字
 * @param {{ iron_mode?: string, iron_date?: string|Date|null, iron_time?: string|null, date?: string|Date|null, today?: string|Date|null }} [options]
 * @returns {string}
 */
export function ironText({ iron_mode = 'today', iron_date = null, iron_time = null, date = null, today = null } = {}) {
  const mode = iron_mode || 'today';
  const rawTime = typeof iron_time === 'string' ? iron_time.trim() : '';
  const timeStr = /^([01]\d|2[0-3]):[0-5]\d$/.test(rawTime) ? rawTime : '';

  if (mode === 'next') {
    return timeStr ? `店員會在隔天 ${timeStr} 協助熨燙` : '店員會在隔天協助熨燙';
  }
  if (mode === 'date') {
    const dStr = normalizeYmd(iron_date);
    if (!dStr) {
      return timeStr ? `店員會在指定日期 ${timeStr} 協助熨燙` : '店員會在指定日期協助熨燙';
    }
    const [y, m, d] = dStr.split('-').map(Number);
    const utcDt = new Date(Date.UTC(y, m - 1, d));
    const wk = WEEKDAY_ZH[utcDt.getUTCDay()];
    return timeStr ? `店員會在 ${m}/${d}（${wk}）${timeStr} 協助熨燙` : `店員會在 ${m}/${d}（${wk}）協助熨燙`;
  }
  const targetStr = normalizeYmd(date);
  const todayStr = today ? normalizeYmd(today) : toTaipeiDateString(new Date());
  if (targetStr && todayStr && targetStr === todayStr) {
    return timeStr ? `店員會在今天 ${timeStr} 到店協助熨燙` : '店員會在今天下午到店協助熨燙';
  }
  return timeStr ? `店員會在當天 ${timeStr} 到店協助熨燙` : '店員會在當天下午到店協助熨燙';
}

/**
 * 取得智能板在半自助日的適用條件（空值退回平常設定，可租數量取較小值）
 * @param {object} config
 * @returns {{ hourly_rate: number, daily_cap: number|null, stock: number|null }}
 */
export function selfEquipmentTerms(config = {}) {
  const hourly_rate = config.self_hourly_rate != null
    ? Number(config.self_hourly_rate)
    : Number(config.hourly_rate || 0);

  const daily_cap = config.self_daily_cap != null
    ? Number(config.self_daily_cap)
    : (config.daily_cap != null ? Number(config.daily_cap) : null);

  let stock = null;
  if (config.id === 'bring_own') {
    stock = null;
  } else {
    const baseStock = config.total_stock != null ? Number(config.total_stock) : null;
    const selfStock = config.self_stock != null ? Number(config.self_stock) : null;
    if (baseStock != null && selfStock != null) {
      stock = Math.min(baseStock, selfStock);
    } else if (selfStock != null) {
      stock = selfStock;
    } else {
      stock = baseStock;
    }
  }

  return { hourly_rate, daily_cap, stock };
}

function positiveCapOrNull(val) {
  if (val == null || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * 判斷指定智能板規格於該營業日別是否開放線上租借
 * @param {object|null} config
 * @param {{ isSelfService?: boolean, priceType?: 'weekday'|'holiday' }} [options]
 * @returns {boolean}
 */
export function isEquipmentOpenForDay(config, { isSelfService = false, priceType = 'weekday' } = {}) {
  if (!config) return false;
  if (isSelfService) {
    return Boolean(config.self_enabled);
  }
  if (priceType === 'weekday') {
    return config.weekday_enabled !== false;
  }
  return config.holiday_enabled !== false;
}

/**
 * 解析智能板於指定營業日別的有效費率、單日上限、可租庫存與平日優惠標記
 * 優先序：半自助專屬價 (self_*) > 平日優惠價 (weekday_*，僅 priceType==='weekday') > 原價 (hourly_rate / daily_cap)
 * 一律使用 != null / ?? 確保 0 元設定不被當成空值；daily_cap <= 0 或 null 視為未設、退回下一層。
 *
 * @param {object} config
 * @param {{ isSelfService?: boolean, priceType?: 'weekday'|'holiday' }} [options]
 * @returns {{ hourly_rate: number, daily_cap: number|null, stock: number|null, base_hourly_rate: number, base_daily_cap: number|null, is_weekday_discount: boolean }}
 */
export function resolveEquipmentTerms(config = {}, { isSelfService = false, priceType = 'weekday' } = {}) {
  const base_hourly_rate = Number(config?.hourly_rate ?? 0);
  const base_daily_cap = positiveCapOrNull(config?.daily_cap);
  const isWeekday = priceType === 'weekday';

  let hourly_rate;
  let hourlySource = 'base';
  if (isSelfService && config?.self_hourly_rate != null) {
    hourly_rate = Number(config.self_hourly_rate);
    hourlySource = 'self';
  } else if (isWeekday && config?.weekday_hourly_rate != null) {
    hourly_rate = Number(config.weekday_hourly_rate);
    hourlySource = 'weekday';
  } else {
    hourly_rate = base_hourly_rate;
  }

  const selfCap = positiveCapOrNull(config?.self_daily_cap);
  const weekdayCap = positiveCapOrNull(config?.weekday_daily_cap);
  let daily_cap;
  let capSource = 'base';
  if (isSelfService && selfCap !== null) {
    daily_cap = selfCap;
    capSource = 'self';
  } else if (isWeekday && weekdayCap !== null) {
    daily_cap = weekdayCap;
    capSource = 'weekday';
  } else {
    daily_cap = base_daily_cap;
  }

  let stock = null;
  if (config?.id === 'bring_own') {
    stock = null;
  } else if (isSelfService) {
    const baseStock = config?.total_stock != null ? Number(config.total_stock) : null;
    const selfStock = config?.self_stock != null ? Number(config.self_stock) : null;
    if (baseStock != null && selfStock != null) {
      stock = Math.min(baseStock, selfStock);
    } else if (selfStock != null) {
      stock = selfStock;
    } else {
      stock = baseStock;
    }
  } else {
    stock = config?.total_stock != null ? Number(config.total_stock) : null;
  }

  const is_weekday_discount = Boolean(isWeekday && (hourlySource === 'weekday' || capSource === 'weekday'));

  return {
    hourly_rate,
    daily_cap,
    stock,
    base_hourly_rate,
    base_daily_cap,
    is_weekday_discount
  };
}

/**
 * 計算台北日期 YYYY-MM-DD 對應的星期幾（0=日..6=六）
 * @param {string} ymd
 * @returns {number}
 */
function getTaipeiWeekdayFromYmd(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return -1;
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function matchesPricePeriodScope(period, { isSelf = false, priceType = 'weekday' } = {}) {
  const scope = period?.day_scope || 'all';
  if (scope === 'all') return true;
  if (scope === 'weekday') return !isSelf && priceType === 'weekday';
  if (scope === 'holiday') return !isSelf && priceType === 'holiday';
  if (scope === 'self') return isSelf === true;
  return false;
}

/**
 * 判斷單筆 PricePeriod 是否命中指定日期與日別情境
 * @param {object|null} period
 * @param {{ date?: string|Date|null, dayInfo?: object|null, isSelf?: boolean|null }} [context]
 * @returns {boolean}
 */
export function matchesPricePeriod(period, { date = null, dayInfo = null, isSelf = null } = {}) {
  if (!period || period.is_active === false) return false;
  if (dayInfo?.type === 'closed') return false;

  const ymd = normalizeYmd(date || dayInfo?.date);
  if (!ymd) return false;

  if (period.start_date) {
    const startYmd = normalizeYmd(period.start_date);
    if (startYmd && ymd < startYmd) return false;
  }
  if (period.end_date) {
    const endYmd = normalizeYmd(period.end_date);
    if (endYmd && ymd > endYmd) return false;
  }

  const effectiveIsSelf =
    typeof isSelf === 'boolean'
      ? isSelf
      : (dayInfo?.type === 'self' || Boolean(dayInfo?.is_self_service));
  const wk = getTaipeiWeekdayFromYmd(ymd);
  const priceType = dayInfo?.price_type || ((wk === 0 || wk === 6) ? 'holiday' : 'weekday');

  if (!matchesPricePeriodScope(period, { isSelf: effectiveIsSelf, priceType })) {
    return false;
  }

  if (Array.isArray(period.days_of_week) && period.days_of_week.length > 0) {
    const allowed = new Set(period.days_of_week.map((n) => Number(n)));
    if (!allowed.has(wk)) return false;
  }

  return true;
}

/**
 * 從候選期間特價中挑出命中的最高優先檔期（priority DESC, id DESC）
 * @param {Array<object>} periods
 * @param {{ date?: string|Date|null, dayInfo?: object|null, isSelf?: boolean|null }} [context]
 * @returns {object|null}
 */
export function pickActivePricePeriod(periods = [], context = {}) {
  if (!Array.isArray(periods) || periods.length === 0) return null;
  const matched = periods.filter((p) => matchesPricePeriod(p, context));
  if (matched.length === 0) return null;
  matched.sort((a, b) => {
    const pDiff = Number(b?.priority ?? 0) - Number(a?.priority ?? 0);
    if (pDiff !== 0) return pDiff;
    return Number(b?.id ?? 0) - Number(a?.id ?? 0);
  });
  return matched[0];
}

/**
 * 統一解析單日有效入場費率（前後端與固化共用）
 * 優先序：單日覆蓋 (DailySetting) > 命中之促銷檔期 (PricePeriod) > 半自助全店預設（僅半自助日）> 一般平假日全店預設 > 預設退回值
 * 一律使用 ?? 確保 0 元設定不被當成空值。
 *
 * @param {{ globalSetting?: object|null, dailySetting?: object|null, dayInfo?: object|null, pricePeriod?: object|null, pricePeriods?: Array<object>|null, date?: string|Date|null }} [options]
 * @returns {{ hourly_price: number, unlimited_price: number, base_hourly_price: number, base_unlimited_price: number, allow_unlimited: boolean, is_weekend: boolean, is_self_service: boolean, price_period: object|null, has_daily_override: boolean }}
 */
export function resolveEffectiveDailyRates({
  globalSetting = null,
  dailySetting = null,
  dayInfo = null,
  pricePeriod = null,
  pricePeriods = null,
  date = null
} = {}) {
  const isSelf = Boolean(dailySetting?.is_self_service) || dayInfo?.type === 'self';
  const isWeekend = (dayInfo?.price_type ?? 'weekday') === 'holiday';
  const priceType = isWeekend ? 'holiday' : 'weekday';

  const normalHourly = isWeekend
    ? (globalSetting?.weekend_hourly_price ?? 180)
    : (globalSetting?.weekday_hourly_price ?? 150);
  const normalUnlimited = isWeekend
    ? (globalSetting?.weekend_unlimited_price ?? 1100)
    : (globalSetting?.weekday_unlimited_price ?? 750);

  const baseHourly = isSelf
    ? (isWeekend
        ? (globalSetting?.self_weekend_hourly_price ?? normalHourly)
        : (globalSetting?.self_weekday_hourly_price ?? normalHourly))
    : normalHourly;

  const baseUnlimited = isSelf
    ? (isWeekend
        ? (globalSetting?.self_weekend_unlimited_price ?? normalUnlimited)
        : (globalSetting?.self_weekday_unlimited_price ?? normalUnlimited))
    : normalUnlimited;

  const effectiveDate = normalizeYmd(date || dayInfo?.date || dailySetting?.date);
  let activePeriod = null;
  if (Array.isArray(pricePeriods)) {
    activePeriod = pickActivePricePeriod(pricePeriods, {
      date: effectiveDate,
      dayInfo,
      isSelf
    });
  } else if (pricePeriod) {
    if (effectiveDate) {
      activePeriod = matchesPricePeriod(pricePeriod, { date: effectiveDate, dayInfo, isSelf })
        ? pricePeriod
        : null;
    } else if (
      pricePeriod.is_active !== false &&
      dayInfo?.type !== 'closed' &&
      matchesPricePeriodScope(pricePeriod, { isSelf, priceType })
    ) {
      activePeriod = pricePeriod;
    }
  }

  const has_daily_override =
    dailySetting?.hourly_price != null || dailySetting?.unlimited_price != null;

  const hourly_price = dailySetting?.hourly_price ?? activePeriod?.hourly_price ?? baseHourly;
  const unlimited_price = dailySetting?.unlimited_price ?? activePeriod?.unlimited_price ?? baseUnlimited;
  const allow_unlimited =
    dailySetting?.allow_unlimited === false
      ? false
      : (activePeriod?.allow_unlimited ?? dailySetting?.allow_unlimited ?? true);

  return {
    hourly_price,
    unlimited_price,
    base_hourly_price: baseHourly,
    base_unlimited_price: baseUnlimited,
    allow_unlimited,
    is_weekend: isWeekend,
    is_self_service: isSelf,
    price_period: activePeriod
      ? {
          id: activePeriod.id ?? null,
          name: activePeriod.name || '',
          start_date: normalizeYmd(activePeriod.start_date) || null,
          end_date: normalizeYmd(activePeriod.end_date) || null,
          day_scope: activePeriod.day_scope || 'all',
          priority: Number(activePeriod.priority ?? 0)
        }
      : null,
    has_daily_override
  };
}

function coversFullBucketDays(daysOfWeek, requiredDays) {
  if (!Array.isArray(daysOfWeek) || daysOfWeek.length === 0) return true;
  const set = new Set(daysOfWeek.map((d) => Number(d)));
  return requiredDays.every((d) => set.has(d));
}

function pickBucketPeriod(periods, { refYmd, allowedScopes, requiredDays }) {
  if (!Array.isArray(periods) || periods.length === 0) return null;
  const matched = periods.filter((p) => {
    if (!p || p.is_active === false) return false;
    const startYmd = normalizeYmd(p.start_date);
    const endYmd = normalizeYmd(p.end_date);
    if (startYmd && refYmd < startYmd) return false;
    if (endYmd && refYmd > endYmd) return false;
    const scope = p.day_scope || 'all';
    if (!allowedScopes.includes(scope)) return false;
    return coversFullBucketDays(p.days_of_week, requiredDays);
  });
  if (matched.length === 0) return null;
  matched.sort((a, b) => {
    const pDiff = Number(b?.priority ?? 0) - Number(a?.priority ?? 0);
    if (pDiff !== 0) return pDiff;
    return Number(b?.id ?? 0) - Number(a?.id ?? 0);
  });
  return matched[0];
}

function buildSyncedBucket(active, baseHourly, baseCap) {
  const hourly = active?.hourly_price ?? baseHourly;
  const cap = active?.unlimited_price ?? baseCap;
  const allow_unlimited = active?.allow_unlimited ?? true;
  const period = active
    ? {
        id: active.id ?? null,
        name: active.name || '',
        start_date: normalizeYmd(active.start_date) || null,
        end_date: normalizeYmd(active.end_date) || null,
        day_scope: active.day_scope || 'all',
        priority: Number(active.priority ?? 0)
      }
    : null;
  const is_discounted = Boolean(
    active && (
      (hourly != null && baseHourly != null && hourly < baseHourly) ||
      (cap != null && baseCap != null && cap < baseCap)
    )
  );
  return {
    hourly,
    cap,
    base_hourly: baseHourly,
    base_cap: baseCap,
    allow_unlimited,
    period,
    is_discounted
  };
}

/**
 * 依基準日計算並同步現行檔期至 4 個標準價目桶（平日／假日／平日半自助／假日半自助）
 * - 一般平日／假日看 day_scope IN ['all', 'weekday'|'holiday']
 * - 半自助平日／假日看 day_scope === 'self'
 * - 限特定星期幾（且未完整涵蓋該桶全週日：平日 1..5、假日 0,6）的檔期不同步至整週標準卡
 *
 * @param {{ globalSetting?: object|null, periods?: Array<object>|null, refDate?: string|Date|null }} [options]
 */
export function resolveSyncedPriceTable({ globalSetting = {}, periods = [], refDate = null } = {}) {
  const refYmd = normalizeYmd(refDate) || toTaipeiDateString(new Date());
  const g = globalSetting || {};
  const list = Array.isArray(periods) ? periods : [];

  const baseWeekdayHourly = g.weekday_hourly_price ?? 150;
  const baseWeekdayCap = g.weekday_unlimited_price ?? 750;
  const baseHolidayHourly = g.weekend_hourly_price ?? 180;
  const baseHolidayCap = g.weekend_unlimited_price ?? 1100;

  const baseSelfWeekdayHourly = g.self_weekday_hourly_price ?? null;
  const baseSelfWeekdayCap = g.self_weekday_unlimited_price ?? baseWeekdayCap;
  const baseSelfHolidayHourly = g.self_weekend_hourly_price ?? null;
  const baseSelfHolidayCap = g.self_weekend_unlimited_price ?? baseHolidayCap;

  const weekdayPeriod = pickBucketPeriod(list, {
    refYmd,
    allowedScopes: ['all', 'weekday'],
    requiredDays: [1, 2, 3, 4, 5]
  });
  const holidayPeriod = pickBucketPeriod(list, {
    refYmd,
    allowedScopes: ['all', 'holiday'],
    requiredDays: [0, 6]
  });
  const selfWeekdayPeriod = pickBucketPeriod(list, {
    refYmd,
    allowedScopes: ['self'],
    requiredDays: [1, 2, 3, 4, 5]
  });
  const selfHolidayPeriod = pickBucketPeriod(list, {
    refYmd,
    allowedScopes: ['self'],
    requiredDays: [0, 6]
  });

  const weekday = buildSyncedBucket(weekdayPeriod, baseWeekdayHourly, baseWeekdayCap);
  const holiday = buildSyncedBucket(holidayPeriod, baseHolidayHourly, baseHolidayCap);
  const self_weekday = buildSyncedBucket(selfWeekdayPeriod, baseSelfWeekdayHourly, baseSelfWeekdayCap);
  const self_holiday = buildSyncedBucket(selfHolidayPeriod, baseSelfHolidayHourly, baseSelfHolidayCap);

  const hasSelfGlobal = [
    g.self_weekday_hourly_price,
    g.self_weekday_unlimited_price,
    g.self_weekend_hourly_price,
    g.self_weekend_unlimited_price
  ].some((v) => v != null);

  return {
    weekday,
    holiday,
    self_weekday,
    self_holiday,
    has_self_section: hasSelfGlobal || Boolean(self_weekday.period) || Boolean(self_holiday.period)
  };
}

export const SELF_RULE_CONFIG_KEYS = Object.freeze([
  'rule_card_title',
  'rule_summary_text',
  'rule_audience_text',
  'rule_teaching_text',
  'rule_iron_text',
  'rule_entry_text',
  'rule_payment_text'
]);

export const DEFAULT_SELF_RULE_CONFIG = Object.freeze({
  rule_card_title: '',
  rule_summary_text: '',
  rule_audience_text: '',
  rule_teaching_text: '',
  rule_iron_text: '',
  rule_entry_text: '',
  rule_payment_text: ''
});

/**
 * 僅抽取半自助說明卡 7 個 rule_* 字串設定，避免混入 wifi_password 等內部欄位
 * @param {object|null} raw
 * @returns {{ rule_card_title: string, rule_summary_text: string, rule_audience_text: string, rule_teaching_text: string, rule_iron_text: string, rule_entry_text: string, rule_payment_text: string }}
 */
export function extractSelfRuleConfig(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  /** @type {Record<string, string>} */
  const result = {};
  for (const key of SELF_RULE_CONFIG_KEYS) {
    result[key] = typeof src[key] === 'string' ? src[key].trim() : '';
  }
  return /** @type {{ rule_card_title: string, rule_summary_text: string, rule_audience_text: string, rule_teaching_text: string, rule_iron_text: string, rule_entry_text: string, rule_payment_text: string }} */ (result);
}

/**
 * 解析半自助說明卡與圖文指南「本日半自助重點」文字，支援自訂覆寫、佔位變數與現金開關連動預設文案
 */
export function resolveSelfServiceRuleTexts({
  ruleConfig = null,
  title = null,
  useCustomTitle = true,
  ironText: ironTextOverride = null,
  ironMode = 'today',
  ironDate = null,
  ironTime = null,
  date = null,
  earlyMinutes = 30,
  deadlineHour = 12,
  cashOpen = false,
  showPaymentLine = true
} = {}) {
  const resolvedIronText =
    (typeof ironTextOverride === 'string' && ironTextOverride.trim())
      ? ironTextOverride.trim()
      : ironText({ iron_mode: ironMode, iron_date: ironDate, iron_time: ironTime, date });
  const resolvedEarlyMinutes = earlyMinutes ?? 30;
  const resolvedDeadlineHour = deadlineHour ?? 12;
  const deadlineStr = formatPrepayDeadlineHour(resolvedDeadlineHour);

  const applyVars = (text) =>
    String(text || '')
      .replaceAll('{熨燙時間}', resolvedIronText)
      .replaceAll('{提前分鐘}', String(resolvedEarlyMinutes))
      .replaceAll('{付款期限}', deadlineStr);

  const cfg = extractSelfRuleConfig(ruleConfig);
  const customTitle = cfg.rule_card_title ? applyVars(cfg.rule_card_title) : '';
  const resolvedTitle =
    useCustomTitle === false
      ? (title || '這天是半自助時段')
      : (customTitle || title || '這天是半自助時段');

  const audienceText = applyVars(
    cfg.rule_audience_text || '僅限已經會玩拼豆的朋友'
  );
  const teachingText = applyVars(
    cfg.rule_teaching_text || '當天部分時段沒有店員，無法現場教學'
  );
  const ironRuleText = applyVars(
    cfg.rule_iron_text || '{熨燙時間}。作品完成後請連同底板放至燙豆區，並於手機完成「選擇作品燙法」或「未完成存版」上傳'
  );
  const entryRuleText = applyVars(
    cfg.rule_entry_text || '當天在「我的預約」打開進場 QR，或輸入預約人手機號碼，在門口報到機報到；最早可提前 {提前分鐘} 分鐘進場'
  );
  const defaultPaymentTemplate = cashOpen
    ? '可用匯款、計次不限時卡或當天現金結帳；選擇匯款需在前一日 {付款期限} 前完成'
    : '需在前一日 {付款期限} 前完成付款，可用匯款或計次不限時卡';
  const paymentRuleText = applyVars(cfg.rule_payment_text || defaultPaymentTemplate);

  const summaryText = cfg.rule_summary_text
    ? applyVars(cfg.rule_summary_text)
    : [
        '僅限已會拼豆',
        `最早提前 ${resolvedEarlyMinutes} 分鐘進場`,
        resolvedIronText,
        ...(showPaymentLine !== false
          ? [cashOpen ? `匯款前一日 ${deadlineStr} 前／可當天現金` : `前一日 ${deadlineStr} 前付款`]
          : [])
      ].join(' · ');

  return {
    title: resolvedTitle,
    summaryText,
    audienceText,
    teachingText,
    ironRuleText,
    entryRuleText,
    paymentRuleText,
    resolvedIronText,
    resolvedEarlyMinutes,
    resolvedDeadlineHour,
    deadlineStr
  };
}
