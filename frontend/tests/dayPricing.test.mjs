import test from 'node:test';
import assert from 'node:assert/strict';
import { getDayPricing } from '../src/utils/customer/pricing.js';

const globalMock = {
  weekday_hourly_price: 150,
  weekday_unlimited_price: 750,
  weekend_hourly_price: 180,
  weekend_unlimited_price: 1100
};

test('getDayPricing respects daily.price_type override for manual holidays and weekdays', () => {
  const wedAuto = getDayPricing('2026-11-25', globalMock, null);
  assert.equal(wedAuto.isWeekend, false);
  assert.equal(wedAuto.dayType, 'weekday');
  assert.equal(wedAuto.hourly, 150);

  const wedHoliday = getDayPricing('2026-11-25', globalMock, {
    day_type: 'holiday',
    price_type: 'holiday',
    hourly_price: null,
    unlimited_price: null
  });
  assert.equal(wedHoliday.isWeekend, true);
  assert.equal(wedHoliday.dayType, 'weekend');
  assert.equal(wedHoliday.hourly, 180);

  const satWeekday = getDayPricing('2026-11-28', globalMock, {
    day_type: 'weekday',
    price_type: 'weekday',
    hourly_price: null,
    unlimited_price: null
  });
  assert.equal(satWeekday.isWeekend, false);
  assert.equal(satWeekday.dayType, 'weekday');
  assert.equal(satWeekday.hourly, 150);
  assert.equal(satWeekday.isSelfService, false);
  assert.equal(satWeekday.allowHourly, true);
});

test('getDayPricing resolves self-service defaults, partial null fallback, daily overrides, and 0 prices', () => {
  const globalWithSelf = {
    ...globalMock,
    self_weekday_hourly_price: 90,
    self_weekday_unlimited_price: 450,
    self_weekend_hourly_price: null,
    self_weekend_unlimited_price: 700
  };

  // Self weekday uses self defaults and is NOT marked special
  const selfWed = getDayPricing('2026-11-25', globalWithSelf, {
    is_self_service: true,
    day_type: 'self',
    price_type: null,
    self_allow_hourly: false,
    hourly_price: null,
    unlimited_price: null
  });
  assert.equal(selfWed.isSelfService, true);
  assert.equal(selfWed.isWeekend, false);
  assert.equal(selfWed.dayType, 'weekday');
  assert.equal(selfWed.hourly, 90);
  assert.equal(selfWed.cap, 450);
  assert.equal(selfWed.allowHourly, false);

  // Self weekend with null self_weekend_hourly_price falls back to weekend_hourly_price (180)
  const selfSat = getDayPricing('2026-11-28', globalWithSelf, {
    is_self_service: true,
    day_type: 'self',
    price_type: null,
    self_allow_hourly: true,
    hourly_price: null,
    unlimited_price: null
  });
  assert.equal(selfSat.isSelfService, true);
  assert.equal(selfSat.isWeekend, true);
  assert.equal(selfSat.dayType, 'weekend');
  assert.equal(selfSat.hourly, 180);
  assert.equal(selfSat.cap, 700);
  assert.equal(selfSat.allowHourly, true);

  // Daily override beats self default and marks special
  const selfOverride = getDayPricing('2026-11-28', globalWithSelf, {
    is_self_service: true,
    day_type: 'self',
    hourly_price: null,
    unlimited_price: 600
  });
  assert.equal(selfOverride.dayType, 'special');
  assert.equal(selfOverride.cap, 600);
  assert.equal(selfOverride.base_unlimited_price, 700);

  // Zero prices are preserved without fallback
  const selfZero = getDayPricing('2026-11-25', {
    ...globalWithSelf,
    self_weekday_hourly_price: 0,
    self_weekday_unlimited_price: 0
  }, {
    is_self_service: true,
    day_type: 'self',
    hourly_price: null,
    unlimited_price: null
  });
  assert.equal(selfZero.hourly, 0);
  assert.equal(selfZero.cap, 0);
  assert.equal(selfZero.dayType, 'weekday');
});

test('getDayPricing resolves active_price_period specialLabel and respects single-day override priority', () => {
  const xmasPeriod = {
    id: 5,
    name: '聖誕特價',
    start_date: '2026-12-20',
    end_date: '2026-12-28',
    day_scope: 'all',
    days_of_week: [],
    hourly_price: 90,
    unlimited_price: 499,
    allow_unlimited: true,
    priority: 1
  };

  // Active price period without daily override shows period name
  const withPeriod = getDayPricing('2026-12-24', globalMock, {
    hourly_price: null,
    unlimited_price: null,
    allow_unlimited: true,
    active_price_period: xmasPeriod
  });
  assert.equal(withPeriod.dayType, 'special');
  assert.equal(withPeriod.hourly, 90);
  assert.equal(withPeriod.cap, 499);
  assert.equal(withPeriod.specialLabel, '聖誕特價');
  assert.equal(withPeriod.pricePeriod?.id, 5);
  assert.equal(withPeriod.hasDailyOverride, false);

  // Daily manual override beats price period and hides specialLabel
  const withDailyOverride = getDayPricing('2026-12-24', globalMock, {
    hourly_price: 120,
    unlimited_price: 600,
    allow_unlimited: true,
    active_price_period: xmasPeriod
  });
  assert.equal(withDailyOverride.dayType, 'special');
  assert.equal(withDailyOverride.hourly, 120);
  assert.equal(withDailyOverride.cap, 600);
  assert.equal(withDailyOverride.specialLabel, null);
  assert.equal(withDailyOverride.hasDailyOverride, true);

  // Self-service day with matching period keeps isSelfService and specialLabel
  const selfWithPeriod = getDayPricing('2026-12-24', globalMock, {
    is_self_service: true,
    day_type: 'self',
    self_allow_hourly: false,
    hourly_price: null,
    unlimited_price: null,
    active_price_period: {
      ...xmasPeriod,
      day_scope: 'self',
      unlimited_price: 450,
      allow_unlimited: false
    }
  });
  assert.equal(selfWithPeriod.isSelfService, true);
  assert.equal(selfWithPeriod.dayType, 'special');
  assert.equal(selfWithPeriod.cap, 450);
  assert.equal(selfWithPeriod.allowUnlimited, false);
  assert.equal(selfWithPeriod.specialLabel, '聖誕特價');
});
