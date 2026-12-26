import test from 'node:test';
import assert from 'node:assert/strict';
import { toTaipeiDateString } from '../../../shared/time.js';
import { getAccountingSummary } from '../../src/controllers/accountingController.js';
import { formatDateStr, formatTaipeiDateTimeZh } from '../../src/utils/lineMessaging.js';

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(c) {
      this.statusCode = c;
      return this;
    },
    json(b) {
      this.body = b;
      return this;
    }
  };
}

test('Round 54: LINE date/weekday formatters and accounting summary default range stay anchored to Asia/Taipei', async () => {
  assert.equal(formatTaipeiDateTimeZh('2026-12-06T04:00:00Z'), '12/6（日）12:00');
  assert.equal(formatTaipeiDateTimeZh('2026-12-05T16:05:00Z'), '12/6（日）00:05');
  assert.equal(formatDateStr('2026-12-05T16:30:00Z'), '2026/12/06');

  const expectedToday = toTaipeiDateString(new Date());
  const res = createMockRes();
  await getAccountingSummary({ query: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.period.start_date, expectedToday);
  assert.equal(res.body.period.end_date, expectedToday);
});
