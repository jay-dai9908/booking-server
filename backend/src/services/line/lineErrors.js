// @ts-check

/** @typedef {Error & { status?: number; field?: string; code?: string }} HttpTaggedError */
/** @typedef {import('@prisma/client').Prisma.InputJsonValue} JsonVal */
/** @typedef {import('@prisma/client').Prisma.InputJsonValue | null} JsonValOrNull */
/** @typedef {import('@prisma/client').Prisma.InputJsonObject} JsonObj */

/**
 * Narrow unknown JSON-like object to a Prisma-compatible InputJsonObject.
 * Preserves explicit null property values while stripping undefined properties.
 * @param {unknown} val
 * @returns {JsonObj}
 */
export function toJsonObj(val) {
  /** @type {Record<string, JsonValOrNull>} */
  const out = {};
  if (!val || typeof val !== 'object' || Array.isArray(val)) return out;
  for (const [k, v] of Object.entries(val)) {
    if (v === null) {
      out[k] = null;
      continue;
    }
    const normalized = toJsonVal(v);
    if (normalized !== undefined) out[k] = normalized;
  }
  return out;
}

/**
 * Narrow unknown JSON-like value to Prisma InputJsonValue without type-escape casts.
 * @param {unknown} val
 * @returns {JsonVal | undefined}
 */
export function toJsonVal(val) {
  if (val === null || val === undefined) return undefined;
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') return val;
  if (Array.isArray(val)) {
    /** @type {JsonValOrNull[]} */
    const arr = [];
    for (const item of val) {
      if (item === null) {
        arr.push(null);
      } else {
        const normalized = toJsonVal(item);
        if (normalized !== undefined) arr.push(normalized);
      }
    }
    return /** @type {JsonVal} */ (arr);
  }
  if (typeof val === 'object') {
    return toJsonObj(val);
  }
  return undefined;
}

/**
 * Create an Error instance with an HTTP status code and optional field tag.
 * @param {number} status
 * @param {string} message
 * @param {string} [field]
 * @returns {HttpTaggedError}
 */
export function createHttpError(status, message, field) {
  const err = /** @type {HttpTaggedError} */ (new Error(message));
  err.status = status;
  if (field) err.field = field;
  return err;
}

/**
 * Safely extract error message from unknown caught value.
 * @param {unknown} err
 * @param {string} [fallback]
 * @returns {string}
 */
export function getErrMessage(err, fallback = '操作失敗') {
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    return err.message;
  }
  return fallback;
}
