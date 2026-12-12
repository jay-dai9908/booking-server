import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_AUTH_ME_TTL_MS,
  fetchAuthMeCached,
  seedAuthMeCache,
  invalidateAuthMeCache
} from '../src/utils/customer/authMeCache.js';

test('authMeCache: deduplicates inflight requests, hits 5s TTL cache, refreshes on expiry/force/token change, and never caches errors', async () => {
  invalidateAuthMeCache();

  // 1. Concurrent callers share a single inflight request
  let calls = 0;
  let resolveSlow;
  const slowFetcher = () => {
    calls += 1;
    return new Promise((resolve) => {
      resolveSlow = resolve;
    });
  };

  const p1 = fetchAuthMeCached(slowFetcher, { now: 1000, tokenKey: 'tokA|0' });
  const p2 = fetchAuthMeCached(slowFetcher, { now: 1010, tokenKey: 'tokA|0' });
  assert.equal(calls, 1, 'Concurrent calls should deduplicate into 1 request');
  resolveSlow({ role: 'customer', user: { id: 1, is_staff_account: false } });
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1.user.id, 1);
  assert.equal(r2.user.id, 1);

  // 2. Subsequent call within 5s TTL uses cached value
  const cachedRes = await fetchAuthMeCached(
    () => {
      calls += 1;
      return Promise.resolve({ role: 'customer', user: { id: 999 } });
    },
    { now: 1000 + DEFAULT_AUTH_ME_TTL_MS - 1, tokenKey: 'tokA|0' }
  );
  assert.equal(calls, 1);
  assert.equal(cachedRes.user.id, 1);

  // 3. TTL expiry triggers a fresh fetch
  const expiredRes = await fetchAuthMeCached(
    () => {
      calls += 1;
      return Promise.resolve({ role: 'customer', user: { id: 1, is_staff_account: true } });
    },
    { now: 1000 + DEFAULT_AUTH_ME_TTL_MS, tokenKey: 'tokA|0' }
  );
  assert.equal(calls, 2);
  assert.equal(expiredRes.user.is_staff_account, true);

  // 4. force: true (reload) bypasses TTL immediately
  const forcedRes = await fetchAuthMeCached(
    () => {
      calls += 1;
      return Promise.resolve({ role: 'customer', user: { id: 1, is_staff_account: false } });
    },
    { force: true, now: 6100, tokenKey: 'tokA|0' }
  );
  assert.equal(calls, 3);
  assert.equal(forcedRes.user.is_staff_account, false);

  // 5. Token change invalidates prior token cache
  const switchedTokenRes = await fetchAuthMeCached(
    () => {
      calls += 1;
      return Promise.resolve({ role: 'customer', user: { id: 2, is_staff_account: true } });
    },
    { now: 6200, tokenKey: 'tokB|1' }
  );
  assert.equal(calls, 4);
  assert.equal(switchedTokenRes.user.id, 2);

  // 6. seedAuthMeCache avoids duplicate initial fetch
  seedAuthMeCache({ role: 'customer', user: { id: 7, is_staff_account: true } }, { now: 10000, tokenKey: 'tokSeed|0' });
  const seeded = await fetchAuthMeCached(
    () => {
      calls += 1;
      return Promise.resolve({ role: 'customer', user: { id: 99 } });
    },
    { now: 11000, tokenKey: 'tokSeed|0' }
  );
  assert.equal(calls, 4);
  assert.equal(seeded.user.id, 7);

  // 7. Errors are not cached & invalidateAuthMeCache clears state
  invalidateAuthMeCache();
  await assert.rejects(
    () =>
      fetchAuthMeCached(
        () => {
          calls += 1;
          return Promise.reject(new Error('401 Unauthorized'));
        },
        { now: 12000, tokenKey: 'tokSeed|0' }
      ),
    /401 Unauthorized/
  );
  assert.equal(calls, 5);
  const afterErr = await fetchAuthMeCached(
    () => {
      calls += 1;
      return Promise.resolve({ role: 'customer', user: { id: 8 } });
    },
    { now: 12100, tokenKey: 'tokSeed|0' }
  );
  assert.equal(calls, 6);
  assert.equal(afterErr.user.id, 8);
});
