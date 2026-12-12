export const DEFAULT_AUTH_ME_TTL_MS = 5000;

let cachedEntry = null;
let inflightEntry = null;
let cacheEpoch = 0;

export function getCurrentAuthTokenKey() {
  try {
    if (typeof sessionStorage === 'undefined') return '';
    const token = sessionStorage.getItem('shiguang_auth_token') || '';
    const fresh = sessionStorage.getItem('shiguang_line_fresh_login') || '';
    return `${token}|${fresh}`;
  } catch {
    return '';
  }
}

export function invalidateAuthMeCache() {
  cacheEpoch += 1;
  cachedEntry = null;
  inflightEntry = null;
}

export function seedAuthMeCache(data, { now = Date.now(), tokenKey = getCurrentAuthTokenKey() } = {}) {
  if (!data) {
    invalidateAuthMeCache();
    return;
  }
  cacheEpoch += 1;
  inflightEntry = null;
  cachedEntry = {
    data,
    fetchedAt: now,
    tokenKey
  };
}

export function fetchAuthMeCached(
  fetcher,
  {
    force = false,
    ttlMs = DEFAULT_AUTH_ME_TTL_MS,
    now = Date.now(),
    tokenKey = getCurrentAuthTokenKey()
  } = {}
) {
  if (
    !force &&
    cachedEntry &&
    cachedEntry.tokenKey === tokenKey &&
    now - cachedEntry.fetchedAt < ttlMs
  ) {
    return Promise.resolve(cachedEntry.data);
  }

  if (!force && inflightEntry && inflightEntry.tokenKey === tokenKey) {
    return inflightEntry.promise;
  }

  const startEpoch = cacheEpoch;
  const entry = { tokenKey, promise: null };

  let rawPromise;
  try {
    rawPromise = Promise.resolve(fetcher());
  } catch (err) {
    rawPromise = Promise.reject(err);
  }

  const promise = rawPromise
    .then((data) => {
      if (cacheEpoch === startEpoch) {
        cachedEntry = {
          data,
          fetchedAt: now,
          tokenKey
        };
      }
      return data;
    })
    .finally(() => {
      if (inflightEntry === entry) {
        inflightEntry = null;
      }
    });

  entry.promise = promise;
  inflightEntry = entry;
  return promise;
}
