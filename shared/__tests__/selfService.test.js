// shared/__tests__/selfService.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  prepayDeadline,
  earliestEntry,
  ironText,
  selfEquipmentTerms,
  matchesPricePeriod,
  pickActivePricePeriod,
  resolveEffectiveDailyRates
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
