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
