// @ts-check
import prisma from '../../prismaClient.js';
import {
  sendLineReplyMessage,
  sendLinePushMessage,
  downloadLineMessageContent,
  fetchLineUserProfile,
  buildBrandFlexMessage
} from '../../utils/lineMessaging.js';
import { toTaipeiDateString } from '../../../../shared/time.js';

/** @typedef {import('express').Request & { user?: { id?: number | null; name?: string | null } }} LineAdminRequest */
/** @typedef {Error & { status?: number; field?: string; code?: string }} HttpTaggedError */
/** @typedef {import('@prisma/client').Prisma.InputJsonValue} JsonVal */
/** @typedef {import('@prisma/client').Prisma.InputJsonValue | null} JsonValOrNull */
/** @typedef {import('@prisma/client').Prisma.InputJsonObject} JsonObj */

export const REPLY_TOKEN_SAFE_WINDOW_MS = 50 * 1000;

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

/**
 * Safely extract HTTP status from unknown caught value.
 * @param {unknown} err
 * @returns {number | undefined}
 */
export function getErrStatus(err) {
  if (err && typeof err === 'object' && 'status' in err && typeof err.status === 'number') {
    return err.status;
  }
  return undefined;
}

/**
 * Safely extract Prisma/Node error code from unknown caught value.
 * @param {unknown} err
 * @returns {string | undefined}
 */
export function getErrCode(err) {
  if (err && typeof err === 'object' && 'code' in err && typeof err.code === 'string') {
    return err.code;
  }
  return undefined;
}

/**
 * Compute 00:00:00+08:00 of the 1st of the Taipei month as a UTC Date.
 * @param {Date} [now]
 * @returns {Date}
 */
export function getTaipeiMonthStartUtc(now = new Date()) {
  const ymd = toTaipeiDateString(now);
  const [y, m] = ymd.split('-');
  return new Date(`${y}-${m}-01T00:00:00.000+08:00`);
}

/**
 * Compute whether a conversation currently has a valid free reply token window.
 * @param {Date | string | null | undefined} lastReplyTokenAt
 * @param {string | null | undefined} lastReplyToken
 * @param {number} [nowMs]
 * @returns {{ can_free_reply: boolean; reply_remaining_seconds: number }}
 */
export function computeReplyWindowState(lastReplyTokenAt, lastReplyToken, nowMs = Date.now()) {
  const replyAgeMs = lastReplyTokenAt ? nowMs - new Date(lastReplyTokenAt).getTime() : Infinity;
  const canFreeReply = Boolean(lastReplyToken && replyAgeMs <= REPLY_TOKEN_SAFE_WINDOW_MS);
  const replyRemainingSec = canFreeReply
    ? Math.max(0, Math.floor((REPLY_TOKEN_SAFE_WINDOW_MS - replyAgeMs) / 1000))
    : 0;
  return {
    can_free_reply: canFreeReply,
    reply_remaining_seconds: replyRemainingSec
  };
}

/**
 * @returns {typeof downloadLineMessageContent}
 */
export function getTestContentDownloader() {
  const g = /** @type {{ __TEST_LINE_DOWNLOAD_FN__?: typeof downloadLineMessageContent }} */ (globalThis);
  if (process.env['NODE_ENV'] === 'test' && typeof g.__TEST_LINE_DOWNLOAD_FN__ === 'function') {
    return g.__TEST_LINE_DOWNLOAD_FN__;
  }
  return downloadLineMessageContent;
}

/**
 * @returns {typeof fetchLineUserProfile}
 */
export function getTestProfileFetcher() {
  const g = /** @type {{ __TEST_LINE_PROFILE_FN__?: typeof fetchLineUserProfile }} */ (globalThis);
  if (process.env['NODE_ENV'] === 'test' && typeof g.__TEST_LINE_PROFILE_FN__ === 'function') {
    return g.__TEST_LINE_PROFILE_FN__;
  }
  return fetchLineUserProfile;
}

/**
 * @returns {typeof sendLinePushMessage}
 */
export function getTestPushFn() {
  const g = /** @type {{ __TEST_LINE_PUSH_FN__?: typeof sendLinePushMessage }} */ (globalThis);
  if (process.env['NODE_ENV'] === 'test' && typeof g.__TEST_LINE_PUSH_FN__ === 'function') {
    return g.__TEST_LINE_PUSH_FN__;
  }
  return sendLinePushMessage;
}

/**
 * @returns {typeof sendLineReplyMessage}
 */
export function getTestReplyFn() {
  const g = /** @type {{ __TEST_LINE_REPLY_FN__?: typeof sendLineReplyMessage }} */ (globalThis);
  if (process.env['NODE_ENV'] === 'test' && typeof g.__TEST_LINE_REPLY_FN__ === 'function') {
    return g.__TEST_LINE_REPLY_FN__;
  }
  return sendLineReplyMessage;
}

/**
 * Build single-line conversation preview text from message type and content.
 * @param {string} messageType
 * @param {string | null | undefined} content
 * @returns {string}
 */
export function buildMessagePreview(messageType, content) {
  if (messageType === 'image') return '[圖片]';
  if (messageType === 'sticker') return '[貼圖]';
  if (messageType === 'follow') return '[加入好友]';
  if (messageType === 'unfollow') return '[封鎖／解除好友]';
  if (messageType === 'postback') {
    const clean = String(content || '[點選按鈕]').replace(/\s+/g, ' ').trim();
    return `[按鈕] ${clean}`.slice(0, 120);
  }
  const clean = String(content || `[${messageType}]`).replace(/\s+/g, ' ').trim();
  return clean.slice(0, 120);
}

/**
 * Dispatch an admin-initiated conversation reply via free Reply API if token is fresh, else Push API.
 * @param {{ id: number; line_user_id: string; last_reply_token: string | null; last_reply_token_at: Date | null }} conv
 * @param {Array<Record<string, unknown>>} messageList
 * @param {Record<string, unknown>} meta
 * @returns {Promise<{ deliveryMode: 'reply' | 'push'; fallbackFromReply: boolean }>}
 */
export async function dispatchWithReplyOrPush(conv, messageList, meta) {
  const nowMs = Date.now();
  const tokenAgeMs = conv.last_reply_token_at ? nowMs - new Date(conv.last_reply_token_at).getTime() : Infinity;
  const canTryReply = Boolean(conv.last_reply_token && tokenAgeMs <= REPLY_TOKEN_SAFE_WINDOW_MS);

  /** @type {'reply' | 'push'} */
  let deliveryMode = 'push';
  let fallbackFromReply = false;

  if (canTryReply && conv.last_reply_token) {
    try {
      await getTestReplyFn()(conv.last_reply_token, messageList, {
        ...meta,
        skipLog: false
      });
      deliveryMode = 'reply';
      await prisma.lineConversation.update({
        where: { id: conv.id },
        data: {
          last_reply_token: null,
          last_reply_token_at: null,
          unread_count: 0
        }
      }).catch(() => {});
    } catch (replyErr) {
      console.warn('[lineController] Reply API failed, falling back to Push:', getErrMessage(replyErr));
      fallbackFromReply = true;
      await getTestPushFn()(conv.line_user_id, messageList, meta);
      deliveryMode = 'push';
      await prisma.lineConversation.update({
        where: { id: conv.id },
        data: {
          last_reply_token: null,
          last_reply_token_at: null,
          unread_count: 0
        }
      }).catch(() => {});
    }
  } else {
    await getTestPushFn()(conv.line_user_id, messageList, meta);
    deliveryMode = 'push';
    await prisma.lineConversation.update({
      where: { id: conv.id },
      data: { unread_count: 0 }
    }).catch(() => {});
  }

  return { deliveryMode, fallbackFromReply };
}

/**
 * Build a branded Flex message from a quick-reply flex definition.
 * @param {{ title?: string | null; messages_json?: Record<string, unknown> | null }} quickReply
 * @param {{ httpsOrigin?: string | null; heroAsset?: { public_token: string } | null; globalTheme?: Record<string, unknown> | null }} [opts]
 * @returns {Record<string, unknown>}
 */
export function buildQuickReplyFlexMessage(quickReply, { httpsOrigin = null, heroAsset = null, globalTheme = null } = {}) {
  const mj = quickReply.messages_json && typeof quickReply.messages_json === 'object' ? quickReply.messages_json : {};
  const title = String(mj.title || quickReply.title || '訊息通知').trim().slice(0, 100);
  const subtitle = String(mj.subtitle || '').trim().slice(0, 150);
  const bodyText = String(mj.body_text || '').trim().slice(0, 1000);
  const tagText = String(mj.tag_text || '').trim().slice(0, 40);
  const buttonLabel = String(mj.button_label || '').trim().slice(0, 20);
  const buttonUrl = String(mj.button_url || '').trim();

  const flexMsg = buildBrandFlexMessage({
    title,
    subtitle: subtitle || undefined,
    bodyText: bodyText || undefined,
    infoRows: undefined,
    buttonLabel: buttonLabel && /^https?:\/\//i.test(buttonUrl) ? buttonLabel : undefined,
    buttonUrl: buttonLabel && /^https?:\/\//i.test(buttonUrl) ? buttonUrl : undefined,
    secondaryButtonLabel: undefined,
    secondaryButtonUrl: undefined,
    buttons: undefined,
    tagText: tagText || undefined,
    heroUrl: heroAsset && httpsOrigin ? `${httpsOrigin}/api/line/assets/${heroAsset.public_token}` : null,
    allowSeatRow: false,
    theme: globalTheme,
    styleOverride: mj.style && typeof mj.style === 'object' ? mj.style : null
  });

  return flexMsg;
}
