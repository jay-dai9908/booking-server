// shared/__tests__/selfService.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  prepayDeadline,
  formatPrepayDeadlineHour,
  earliestEntry,
  ironText,
  selfEquipmentTerms,
  matchesPricePeriod,
  pickActivePricePeriod,
  resolveEffectiveDailyRates,
  resolveSyncedPriceTable,
  isEquipmentOpenForDay,
  resolveEquipmentTerms,
  SELF_RULE_CONFIG_KEYS,
  DEFAULT_SELF_RULE_CONFIG,
  extractSelfRuleConfig,
  resolveSelfServiceRuleTexts
} from '../selfService.js';

test('prepayDeadline computes previous day in Asia/Taipei including month and year boundaries', () => {
  const d1 = prepayDeadline('2026-11-22', 12);
  assert.equal(d1.toISOString(), '2026-11-21T04:00:00.000Z'); // 2026-11-21 12:00+08:00

  // 跨月: 2026-12-01 -> 2026-11-30 12:00+08:00
  const dMonth = prepayDeadline('2026-12-01', 12);
  assert.equal(dMonth.toISOString(), '2026-11-30T04:00:00.000Z');

  // 跨年: 2026-01-01 -> 2025-12-31 12:00+08:00
  const dYear = prepayDeadline('2026-01-01', 12);
  assert.equal(dYear.toISOString(), '2025-12-31T04:00:00.000Z');

  // 24 -> 使用日前一日晚上 24:00（當日 00:00+08:00），含跨月跨年
  const d24 = prepayDeadline('2026-11-22', 24);
  assert.equal(d24.toISOString(), '2026-11-21T16:00:00.000Z');
  assert.equal(prepayDeadline('2026-12-01', 24).toISOString(), '2026-11-30T16:00:00.000Z');
  assert.equal(prepayDeadline('2026-01-01', 24).toISOString(), '2025-12-31T16:00:00.000Z');
  // Clamp >24 / <0
  assert.equal(prepayDeadline('2026-11-22', 30).toISOString(), '2026-11-21T16:00:00.000Z');
  assert.equal(prepayDeadline('2026-11-22', -2).toISOString(), '2026-11-20T16:00:00.000Z');
});

test('formatPrepayDeadlineHour formats 24 as 23:59 and 0..23 as HH:00', () => {
  assert.equal(formatPrepayDeadlineHour(24), '23:59');
  assert.equal(formatPrepayDeadlineHour('24'), '23:59');
  assert.equal(formatPrepayDeadlineHour(99), '23:59');
  assert.equal(formatPrepayDeadlineHour(12), '12:00');
  assert.equal(formatPrepayDeadlineHour(0), '00:00');
  assert.equal(formatPrepayDeadlineHour(-5), '00:00');
  assert.equal(formatPrepayDeadlineHour(null), '12:00');
  assert.equal(formatPrepayDeadlineHour(undefined), '12:00');
  assert.equal(formatPrepayDeadlineHour(''), '12:00');
});

test('earliestEntry subtracts earlyMinutes and clamps at 00:00 without crossing day', () => {
  assert.equal(earliestEntry('09:00', 30), '08:30');
  assert.equal(earliestEntry('13:00', 30), '12:30');
  assert.equal(earliestEntry('00:10', 30), '00:00');
});

test('ironText handles today, next, and date modes', () => {
  assert.equal(
    ironText({ iron_mode: 'today', date: '2026-11-22', today: '2026-11-22' }),
    '店員會在今天下午到店協助熨燙'
  );
  assert.equal(
    ironText({ iron_mode: 'today', date: '2026-11-25', today: '2026-11-22' }),
    '店員會在當天下午到店協助熨燙'
  );
  assert.equal(
    ironText({ iron_mode: 'next', date: '2026-11-22', today: '2026-11-22' }),
    '店員會在隔天協助熨燙'
  );
  assert.equal(
    ironText({ iron_mode: 'date', iron_date: '2026-11-25' }),
    '店員會在 11/25（三）協助熨燙'
  );
  assert.equal(
    ironText({ iron_mode: 'date', iron_date: '2025-11-25' }),
    '店員會在 11/25（二）協助熨燙'
  );

  // iron_time (HH:mm) across all 3 modes & invalid fallback
  assert.equal(
    ironText({ iron_mode: 'today', iron_time: '17:00', date: '2026-11-22', today: '2026-11-22' }),
    '店員會在今天 17:00 到店協助熨燙'
  );
  assert.equal(
    ironText({ iron_mode: 'today', iron_time: '17:00', date: '2026-11-25', today: '2026-11-22' }),
    '店員會在當天 17:00 到店協助熨燙'
  );
  assert.equal(
    ironText({ iron_mode: 'next', iron_time: '14:30', date: '2026-11-22', today: '2026-11-22' }),
    '店員會在隔天 14:30 協助熨燙'
  );
  assert.equal(
    ironText({ iron_mode: 'date', iron_date: '2026-11-25', iron_time: '18:00' }),
    '店員會在 11/25（三）18:00 協助熨燙'
  );
  assert.equal(
    ironText({ iron_mode: 'today', iron_time: '25:99', date: '2026-11-22', today: '2026-11-22' }),
    '店員會在今天下午到店協助熨燙'
  );
  assert.equal(
    ironText({ iron_mode: 'next', iron_time: '', date: '2026-11-22', today: '2026-11-22' }),
    '店員會在隔天協助熨燙'
  );
});

test('selfEquipmentTerms falls back to regular terms and caps stock to total_stock', () => {
  const fallbackTerms = selfEquipmentTerms({
    id: 'pegboard_m',
    hourly_rate: 120,
    daily_cap: 500,
    total_stock: 5,
    self_hourly_rate: null,
    self_daily_cap: null,
    self_stock: null
  });
  assert.deepEqual(fallbackTerms, { hourly_rate: 120, daily_cap: 500, stock: 5 });

  const cappedTerms = selfEquipmentTerms({
    id: 'pegboard_m',
    hourly_rate: 120,
    daily_cap: 500,
    total_stock: 5,
    self_hourly_rate: 100,
    self_daily_cap: 400,
    self_stock: 8
  });
  assert.deepEqual(cappedTerms, { hourly_rate: 100, daily_cap: 400, stock: 5 });

  const smallerTerms = selfEquipmentTerms({
    id: 'pegboard_m',
    hourly_rate: 120,
    daily_cap: 500,
    total_stock: 5,
    self_hourly_rate: 100,
    self_daily_cap: null,
    self_stock: 2
  });
  assert.deepEqual(smallerTerms, { hourly_rate: 100, daily_cap: 500, stock: 2 });
});

test('resolveEffectiveDailyRates follows daily override > self global > normal global > fallback and preserves 0', () => {
  const globalCfg = {
    weekday_hourly_price: 100,
    weekday_unlimited_price: 550,
    weekend_hourly_price: 150,
    weekend_unlimited_price: 800,
    self_weekday_hourly_price: 80,
    self_weekday_unlimited_price: 450,
    self_weekend_hourly_price: null,
    self_weekend_unlimited_price: 700
  };

  // Normal weekday ignores self prices
  assert.deepEqual(
    resolveEffectiveDailyRates({
      globalSetting: globalCfg,
      dailySetting: { is_self_service: false, allow_unlimited: true },
      dayInfo: { type: 'weekday', price_type: 'weekday' }
    }),
    {
      hourly_price: 100,
      unlimited_price: 550,
      base_hourly_price: 100,
      base_unlimited_price: 550,
      allow_unlimited: true,
      is_weekend: false,
      is_self_service: false,
      price_period: null,
      has_daily_override: false
    }
  );

  // Self weekday uses self defaults
  assert.deepEqual(
    resolveEffectiveDailyRates({
      globalSetting: globalCfg,
      dailySetting: { is_self_service: true, allow_unlimited: true },
      dayInfo: { type: 'self', price_type: 'weekday' }
    }),
    {
      hourly_price: 80,
      unlimited_price: 450,
      base_hourly_price: 80,
      base_unlimited_price: 450,
      allow_unlimited: true,
      is_weekend: false,
      is_self_service: true,
      price_period: null,
      has_daily_override: false
    }
  );

  // Self weekend falls back to normal weekend when self_weekend_hourly_price is null
  assert.deepEqual(
    resolveEffectiveDailyRates({
      globalSetting: globalCfg,
      dailySetting: { is_self_service: true, allow_unlimited: true },
      dayInfo: { type: 'self', price_type: 'holiday' }
    }),
    {
      hourly_price: 150,
      unlimited_price: 700,
      base_hourly_price: 150,
      base_unlimited_price: 700,
      allow_unlimited: true,
      is_weekend: true,
      is_self_service: true,
      price_period: null,
      has_daily_override: false
    }
  );

  // Daily override beats self defaults & preserves 0
  assert.deepEqual(
    resolveEffectiveDailyRates({
      globalSetting: {
        ...globalCfg,
        self_weekday_unlimited_price: 0
      },
      dailySetting: { is_self_service: true, hourly_price: 0, unlimited_price: null, allow_unlimited: true },
      dayInfo: { type: 'self', price_type: 'weekday' }
    }),
    {
      hourly_price: 0,
      unlimited_price: 0,
      base_hourly_price: 80,
      base_unlimited_price: 0,
      allow_unlimited: true,
      is_weekend: false,
      is_self_service: true,
      price_period: null,
      has_daily_override: true
    }
  );

  // Missing globalSetting falls back safely
  assert.deepEqual(
    resolveEffectiveDailyRates({
      globalSetting: null,
      dailySetting: null,
      dayInfo: { type: 'holiday', price_type: 'holiday' }
    }),
    {
      hourly_price: 180,
      unlimited_price: 1100,
      base_hourly_price: 180,
      base_unlimited_price: 1100,
      allow_unlimited: true,
      is_weekend: true,
      is_self_service: false,
      price_period: null,
      has_daily_override: false
    }
  );
});

test('matchesPricePeriod and pickActivePricePeriod handle scope, days_of_week, closed, and priority/id tie-breaking', () => {
  const xmas = {
    id: 10,
    name: '聖誕特價',
    start_date: '2026-12-20',
    end_date: '2026-12-28',
    day_scope: 'all',
    days_of_week: [],
    hourly_price: 90,
    unlimited_price: 499,
    allow_unlimited: true,
    priority: 1,
    is_active: true
  };
  const friOnly = {
    id: 15,
    name: '週五夜優惠',
    start_date: '2026-12-01',
    end_date: '2026-12-31',
    day_scope: 'weekday',
    days_of_week: [5], // 2026-12-25 is Friday (UTC day 5)
    hourly_price: 70,
    unlimited_price: 399,
    allow_unlimited: false,
    priority: 5,
    is_active: true
  };
  const selfOnly = {
    id: 20,
    name: '半自助暖冬',
    start_date: '2026-12-20',
    end_date: '2026-12-28',
    day_scope: 'self',
    days_of_week: [],
    hourly_price: null,
    unlimited_price: 420,
    allow_unlimited: true,
    priority: 10,
    is_active: true
  };

  assert.equal(matchesPricePeriod(xmas, { date: '2026-12-25', dayInfo: { type: 'weekday', price_type: 'weekday' } }), true);
  assert.equal(matchesPricePeriod(xmas, { date: '2026-12-25', dayInfo: { type: 'closed', price_type: 'weekday' } }), false);
  assert.equal(matchesPricePeriod(friOnly, { date: '2026-12-25', dayInfo: { type: 'weekday', price_type: 'weekday' } }), true);
  assert.equal(matchesPricePeriod(friOnly, { date: '2026-12-24', dayInfo: { type: 'weekday', price_type: 'weekday' } }), false);
  assert.equal(matchesPricePeriod(friOnly, { date: '2026-12-25', dayInfo: { type: 'self', price_type: 'weekday' } }), false);
  assert.equal(matchesPricePeriod(selfOnly, { date: '2026-12-25', dayInfo: { type: 'self', price_type: 'weekday' } }), true);
  assert.equal(matchesPricePeriod(selfOnly, { date: '2026-12-25', dayInfo: { type: 'weekday', price_type: 'weekday' } }), false);

  // Higher priority wins
  const pickedFri = pickActivePricePeriod([xmas, friOnly, selfOnly], {
    date: '2026-12-25',
    dayInfo: { type: 'weekday', price_type: 'weekday' }
  });
  assert.equal(pickedFri?.id, 15);

  // Equal priority: higher id wins
  const tieOld = { ...xmas, id: 1, priority: 5, name: '舊檔期' };
  const tieNew = { ...xmas, id: 9, priority: 5, name: '新檔期' };
  const pickedTie = pickActivePricePeriod([tieOld, tieNew], {
    date: '2026-12-24',
    dayInfo: { type: 'weekday', price_type: 'weekday' }
  });
  assert.equal(pickedTie?.id, 9);
});

test('resolveEffectiveDailyRates prioritizes DailySetting > PricePeriod > GlobalSetting and preserves 0', () => {
  const globalCfg = {
    weekday_hourly_price: 100,
    weekday_unlimited_price: 550,
    weekend_hourly_price: 150,
    weekend_unlimited_price: 800,
    self_weekday_hourly_price: 90,
    self_weekday_unlimited_price: 480
  };
  const zeroPeriod = {
    id: 33,
    name: '零元體驗',
    start_date: '2026-12-24',
    end_date: '2026-12-26',
    day_scope: 'all',
    days_of_week: [],
    hourly_price: 0,
    unlimited_price: null,
    allow_unlimited: false,
    priority: 2,
    is_active: true
  };

  // Period overrides global, keeps global/self fallback for null fields, applies allow_unlimited=false
  const resPeriod = resolveEffectiveDailyRates({
    globalSetting: globalCfg,
    dailySetting: { is_self_service: false, allow_unlimited: true },
    dayInfo: { type: 'weekday', price_type: 'weekday' },
    pricePeriods: [zeroPeriod],
    date: '2026-12-24'
  });
  assert.equal(resPeriod.hourly_price, 0);
  assert.equal(resPeriod.unlimited_price, 550);
  assert.equal(resPeriod.allow_unlimited, false);
  assert.equal(resPeriod.has_daily_override, false);
  assert.equal(resPeriod.price_period?.id, 33);
  assert.equal(resPeriod.price_period?.name, '零元體驗');

  // DailySetting override beats PricePeriod price while daily allow_unlimited=false cannot be re-enabled by period
  const resDailyWins = resolveEffectiveDailyRates({
    globalSetting: globalCfg,
    dailySetting: { is_self_service: false, hourly_price: 120, unlimited_price: 600, allow_unlimited: true },
    dayInfo: { type: 'weekday', price_type: 'weekday' },
    pricePeriods: [{ ...zeroPeriod, allow_unlimited: false }],
    date: '2026-12-24'
  });
  assert.equal(resDailyWins.hourly_price, 120);
  assert.equal(resDailyWins.unlimited_price, 600);
  assert.equal(resDailyWins.allow_unlimited, false);
  assert.equal(resDailyWins.has_daily_override, true);
});

test('isEquipmentOpenForDay covers all 8 flag combinations across weekday, holiday, and self-service', () => {
  for (let mask = 0; mask < 8; mask++) {
    const weekday_enabled = Boolean(mask & 1);
    const holiday_enabled = Boolean(mask & 2);
    const self_enabled = Boolean(mask & 4);
    const cfg = { weekday_enabled, holiday_enabled, self_enabled };

    assert.equal(isEquipmentOpenForDay(cfg, { isSelfService: false, priceType: 'weekday' }), weekday_enabled);
    assert.equal(isEquipmentOpenForDay(cfg, { isSelfService: false, priceType: 'holiday' }), holiday_enabled);
    assert.equal(isEquipmentOpenForDay(cfg, { isSelfService: true, priceType: 'weekday' }), self_enabled);
    assert.equal(isEquipmentOpenForDay(cfg, { isSelfService: true, priceType: 'holiday' }), self_enabled);
  }

  // Defaults when boolean flags undefined: weekday/holiday true, self false
  assert.equal(isEquipmentOpenForDay({}, { isSelfService: false, priceType: 'weekday' }), true);
  assert.equal(isEquipmentOpenForDay({}, { isSelfService: false, priceType: 'holiday' }), true);
  assert.equal(isEquipmentOpenForDay({}, { isSelfService: true, priceType: 'weekday' }), false);
  assert.equal(isEquipmentOpenForDay(null, { isSelfService: false, priceType: 'weekday' }), false);
});

test('resolveEquipmentTerms enforces self > weekday > base priority, 0-dollar safety, and cap fallback', () => {
  const cfg = {
    id: 'pegboard_m',
    hourly_rate: 120,
    daily_cap: 600,
    total_stock: 5,
    weekday_hourly_rate: 80,
    weekday_daily_cap: 400,
    self_hourly_rate: 60,
    self_daily_cap: 300,
    self_stock: 3
  };

  // Normal weekday uses weekday_* discount
  assert.deepEqual(resolveEquipmentTerms(cfg, { isSelfService: false, priceType: 'weekday' }), {
    hourly_rate: 80,
    daily_cap: 400,
    stock: 5,
    base_hourly_rate: 120,
    base_daily_cap: 600,
    is_weekday_discount: true
  });

  // Holiday (or Friday overridden to holiday) ignores weekday_* discount
  assert.deepEqual(resolveEquipmentTerms(cfg, { isSelfService: false, priceType: 'holiday' }), {
    hourly_rate: 120,
    daily_cap: 600,
    stock: 5,
    base_hourly_rate: 120,
    base_daily_cap: 600,
    is_weekday_discount: false
  });

  // Self-service weekday: self_* beats weekday_* and is_weekday_discount=false
  assert.deepEqual(resolveEquipmentTerms(cfg, { isSelfService: true, priceType: 'weekday' }), {
    hourly_rate: 60,
    daily_cap: 300,
    stock: 3,
    base_hourly_rate: 120,
    base_daily_cap: 600,
    is_weekday_discount: false
  });

  // Self-service weekday with null self_* falls back to weekday_*
  const selfFallbackCfg = {
    ...cfg,
    self_hourly_rate: null,
    self_daily_cap: null,
    self_stock: 10
  };
  assert.deepEqual(resolveEquipmentTerms(selfFallbackCfg, { isSelfService: true, priceType: 'weekday' }), {
    hourly_rate: 80,
    daily_cap: 400,
    stock: 5,
    base_hourly_rate: 120,
    base_daily_cap: 600,
    is_weekday_discount: true
  });

  // Self-service holiday with null self_* falls back to base (never weekday_*)
  assert.deepEqual(resolveEquipmentTerms(selfFallbackCfg, { isSelfService: true, priceType: 'holiday' }), {
    hourly_rate: 120,
    daily_cap: 600,
    stock: 5,
    base_hourly_rate: 120,
    base_daily_cap: 600,
    is_weekday_discount: false
  });

  // 0-dollar safety & <= 0 cap fallback & bring_own stock null
  const zeroRateCfg = {
    id: 'bring_own',
    hourly_rate: 50,
    daily_cap: 400,
    total_stock: 99,
    weekday_hourly_rate: 0,
    weekday_daily_cap: 0,
    self_hourly_rate: 0,
    self_daily_cap: -1
  };
  assert.deepEqual(resolveEquipmentTerms(zeroRateCfg, { isSelfService: false, priceType: 'weekday' }), {
    hourly_rate: 0,
    daily_cap: 400,
    stock: null,
    base_hourly_rate: 50,
    base_daily_cap: 400,
    is_weekday_discount: true
  });
  assert.deepEqual(resolveEquipmentTerms(zeroRateCfg, { isSelfService: true, priceType: 'holiday' }), {
    hourly_rate: 0,
    daily_cap: 400,
    stock: null,
    base_hourly_rate: 50,
    base_daily_cap: 400,
    is_weekday_discount: false
  });
});

test('resolveSyncedPriceTable syncs 4 buckets with scope/weekday rules, priority, 0-dollar safety, and has_self_section', () => {
  const baseGlobal = {
    weekday_hourly_price: 100,
    weekday_unlimited_price: 550,
    weekend_hourly_price: 150,
    weekend_unlimited_price: 800,
    self_weekday_hourly_price: null,
    self_weekday_unlimited_price: null,
    self_weekend_hourly_price: null,
    self_weekend_unlimited_price: null
  };

  // 1. No periods & no self global defaults -> falls back to normal prices, has_self_section=false
  const emptyTable = resolveSyncedPriceTable({ globalSetting: baseGlobal, periods: [], refDate: '2026-12-23' });
  assert.equal(emptyTable.weekday.hourly, 100);
  assert.equal(emptyTable.weekday.cap, 550);
  assert.equal(emptyTable.holiday.hourly, 150);
  assert.equal(emptyTable.holiday.cap, 800);
  assert.equal(emptyTable.self_weekday.cap, 550);
  assert.equal(emptyTable.self_holiday.cap, 800);
  assert.equal(emptyTable.has_self_section, false);

  // 2. Active self weekday period activates has_self_section and does NOT touch weekday/holiday
  const periods = [
    {
      id: 1,
      name: '平日半自助優惠',
      start_date: '2026-12-20',
      end_date: '2026-12-30',
      day_scope: 'self',
      days_of_week: [1, 2, 3, 4, 5],
      hourly_price: null,
      unlimited_price: 420,
      allow_unlimited: true,
      priority: 1,
      is_active: true
    },
    {
      id: 2,
      name: '週二限定特價',
      start_date: '2026-12-20',
      end_date: '2026-12-30',
      day_scope: 'weekday',
      days_of_week: [2],
      hourly_price: 50,
      unlimited_price: 300,
      priority: 10,
      is_active: true
    },
    {
      id: 3,
      name: '全店零元體驗',
      start_date: '2026-12-20',
      end_date: '2026-12-30',
      day_scope: 'all',
      days_of_week: [],
      hourly_price: 0,
      unlimited_price: 0,
      priority: 2,
      is_active: true
    },
    {
      id: 4,
      name: '未來更優惠但尚未開始',
      start_date: '2026-12-28',
      end_date: '2026-12-31',
      day_scope: 'all',
      days_of_week: [],
      hourly_price: 10,
      unlimited_price: 10,
      priority: 99,
      is_active: true
    },
    {
      id: 5,
      name: '已停用高優先',
      start_date: '2026-12-20',
      end_date: '2026-12-30',
      day_scope: 'self',
      days_of_week: [],
      unlimited_price: 100,
      priority: 99,
      is_active: false
    }
  ];

  const synced = resolveSyncedPriceTable({ globalSetting: baseGlobal, periods, refDate: '2026-12-23' });
  assert.equal(synced.has_self_section, true);
  assert.equal(synced.self_weekday.period?.id, 1);
  assert.equal(synced.self_weekday.cap, 420);
  assert.equal(synced.self_weekday.base_cap, 550);
  assert.equal(synced.self_weekday.is_discounted, true);
  assert.equal(synced.self_holiday.period, null);
  assert.equal(synced.self_holiday.cap, 800);

  // Tuesday-only period (#2) must NOT override full weekday bucket; full-week #3 wins with 0-dollar safety
  assert.equal(synced.weekday.period?.id, 3);
  assert.equal(synced.weekday.hourly, 0);
  assert.equal(synced.weekday.cap, 0);
  assert.equal(synced.weekday.is_discounted, true);
  assert.equal(synced.holiday.period?.id, 3);
  assert.equal(synced.holiday.hourly, 0);
  assert.equal(synced.holiday.cap, 0);

  // Priority DESC / id DESC tie-breaker on holiday [0,6]
  const weekendTie = resolveSyncedPriceTable({
    globalSetting: baseGlobal,
    periods: [
      {
        id: 10,
        name: '假日促銷一',
        start_date: '2026-12-01',
        end_date: '2026-12-31',
        day_scope: 'holiday',
        days_of_week: [0, 6],
        unlimited_price: 700,
        priority: 5,
        is_active: true
      },
      {
        id: 11,
        name: '假日促銷二',
        start_date: '2026-12-01',
        end_date: '2026-12-31',
        day_scope: 'holiday',
        days_of_week: [0, 6],
        unlimited_price: 650,
        priority: 5,
        is_active: true
      }
    ],
    refDate: '2026-12-23'
  });
  assert.equal(weekendTie.holiday.period?.id, 11);
  assert.equal(weekendTie.holiday.cap, 650);
});

test('extractSelfRuleConfig filters non-rule keys and trims rule_* strings', () => {
  const extracted = extractSelfRuleConfig({
    wifi_ssid: 'StoreWifi',
    wifi_password: 'secret-password',
    rule_card_title: '  自訂半自助標題  ',
    rule_payment_text: 123,
    extra: 'nope'
  });

  assert.deepEqual(Object.keys(extracted), [...SELF_RULE_CONFIG_KEYS]);
  assert.equal(extracted.rule_card_title, '自訂半自助標題');
  assert.equal(extracted.rule_payment_text, '');
  assert.equal('wifi_password' in extracted, false);
  assert.equal(DEFAULT_SELF_RULE_CONFIG.rule_card_title, '');
});

test('resolveSelfServiceRuleTexts switches default payment copy by cashOpen, applies variables, and falls back when blank', () => {
  const withoutCash = resolveSelfServiceRuleTexts({
    ironText: '店員會在隔天協助熨燙',
    earlyMinutes: 45,
    deadlineHour: 15,
    cashOpen: false
  });
  assert.equal(withoutCash.title, '這天是半自助時段');
  assert.equal(withoutCash.paymentRuleText, '需在前一日 15:00 前完成付款，可用匯款或計次不限時卡');
  assert.ok(withoutCash.summaryText.includes('前一日 15:00 前付款'));
  assert.ok(!withoutCash.summaryText.includes('當天現金'));
  assert.ok(withoutCash.entryRuleText.includes('提前 45 分鐘進場'));
  assert.ok(withoutCash.ironRuleText.startsWith('店員會在隔天協助熨燙。'));

  const withCash = resolveSelfServiceRuleTexts({
    ironText: '店員會在隔天協助熨燙',
    earlyMinutes: 45,
    deadlineHour: 15,
    cashOpen: true
  });
  assert.equal(
    withCash.paymentRuleText,
    '可用匯款、計次不限時卡或當天現金結帳；選擇匯款需在前一日 15:00 前完成'
  );
  assert.ok(withCash.summaryText.includes('匯款前一日 15:00 前／可當天現金'));

  const custom = resolveSelfServiceRuleTexts({
    ruleConfig: {
      rule_card_title: '假日半自助特別須知',
      rule_summary_text: '自訂摘要：{提前分鐘}分／{付款期限}',
      rule_audience_text: '自訂對象',
      rule_teaching_text: '   ',
      rule_iron_text: '{熨燙時間}（自訂後綴）',
      rule_entry_text: '自訂進場 {提前分鐘}',
      rule_payment_text: '自訂付款 {付款期限}'
    },
    ironText: '店員會在 12/25（五）協助熨燙',
    earlyMinutes: 20,
    deadlineHour: 9,
    cashOpen: true
  });
  assert.equal(custom.title, '假日半自助特別須知');
  assert.equal(custom.summaryText, '自訂摘要：20分／09:00');
  assert.equal(custom.audienceText, '自訂對象');
  assert.equal(custom.teachingText, '當天部分時段沒有店員，無法現場教學');
  assert.equal(custom.ironRuleText, '店員會在 12/25（五）協助熨燙（自訂後綴）');
  assert.equal(custom.entryRuleText, '自訂進場 20');
  assert.equal(custom.paymentRuleText, '自訂付款 09:00');

  const noCustomTitle = resolveSelfServiceRuleTexts({
    ruleConfig: { rule_card_title: '會被忽略的標題' },
    title: '半自助時段提醒',
    useCustomTitle: false,
    showPaymentLine: false,
    ironText: '店員會在當天下午到店協助熨燙',
    earlyMinutes: 30,
    cashOpen: true
  });
  assert.equal(noCustomTitle.title, '半自助時段提醒');
  assert.ok(!noCustomTitle.summaryText.includes('付款'));
  assert.ok(!noCustomTitle.summaryText.includes('現金'));
  assert.ok(!noCustomTitle.ironRuleText.includes('托盤'));
  assert.ok(!noCustomTitle.ironRuleText.includes('座位號碼牌'));

  const deadline24WithIronTime = resolveSelfServiceRuleTexts({
    ironMode: 'next',
    ironTime: '17:00',
    date: '2026-12-23',
    deadlineHour: 24,
    cashOpen: true
  });
  assert.equal(deadline24WithIronTime.deadlineStr, '23:59');
  assert.ok(deadline24WithIronTime.ironRuleText.includes('店員會在隔天 17:00 協助熨燙'));
  assert.ok(deadline24WithIronTime.paymentRuleText.includes('前一日 23:59 前完成'));
  assert.ok(deadline24WithIronTime.summaryText.includes('前一日 23:59 前'));
});
