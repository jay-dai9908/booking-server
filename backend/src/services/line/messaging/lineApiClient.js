// @ts-check
import axios from 'axios';
import crypto from 'node:crypto';
import prisma from '../../../prismaClient.js';
import { createHttpError, getErrMessage } from '../lineControllerHelpers.js';
import {
  lookupUserByLineId,
  recordLineOutboundLog,
  shouldSkipStaffAutoNotify
} from './outboundLogService.js';

/** @typedef {import('./outboundLogService.js').OutboundLogMeta} OutboundLogMeta */
/** @typedef {Error & { status?: number; details?: unknown }} LineHttpError */

/**
 * Get active LINE Messaging API Channel Access Token.
 * Priority: Database GlobalSetting.line_messaging_token -> process.env.LINE_MESSAGING_ACCESS_TOKEN
 * @returns {Promise<string>}
 */
export const getMessagingToken = async () => {
  try {
    const globalSetting = await prisma.globalSetting.findUnique({
      where: { id: 1 },
      select: { line_messaging_token: true }
    });
    if (globalSetting?.line_messaging_token && globalSetting.line_messaging_token.trim()) {
      return globalSetting.line_messaging_token.trim();
    }
  } catch (err) {
    console.warn('[lineMessaging] Error fetching token from DB:', getErrMessage(err));
  }
  return process.env['LINE_MESSAGING_ACCESS_TOKEN'] || '';
};

/**
 * Get active LINE Messaging API Channel Secret.
 * Priority: Database GlobalSetting.line_channel_secret -> process.env.LINE_MESSAGING_CHANNEL_SECRET
 * Strictly never falls back to LINE Login's LINE_CHANNEL_SECRET.
 * @returns {Promise<string>}
 */
export const getChannelSecret = async () => {
  try {
    const globalSetting = await prisma.globalSetting.findUnique({
      where: { id: 1 },
      select: { line_channel_secret: true }
    });
    if (globalSetting?.line_channel_secret && globalSetting.line_channel_secret.trim()) {
      return globalSetting.line_channel_secret.trim();
    }
  } catch (err) {
    console.warn('[lineMessaging] Error fetching channel secret from DB:', getErrMessage(err));
  }
  return process.env['LINE_MESSAGING_CHANNEL_SECRET'] || '';
};

/**
 * Verify X-Line-Signature header using HMAC-SHA256 base64 and timingSafeEqual.
 * @param {string | Buffer} rawBody
 * @param {string} signature
 * @param {string} secret
 * @returns {boolean}
 */
export const verifyLineSignature = (rawBody, signature, secret) => {
  if (!secret || !signature || rawBody === undefined || rawBody === null) {
    return false;
  }
  const bodyBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), 'utf8');
  const expected = crypto.createHmac('sha256', String(secret)).update(bodyBuf).digest('base64');
  const sigBuf = Buffer.from(String(signature).trim(), 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, expBuf);
};

/**
 * Download binary content (e.g. image) from LINE Content API.
 * @param {string} messageId
 * @returns {Promise<{ buffer: Buffer; mime: string }>}
 */
export const downloadLineMessageContent = async (messageId) => {
  const token = await getMessagingToken();
  if (!token) {
    throw createHttpError(400, '尚未設定 LINE Messaging Channel Access Token');
  }
  const response = await axios.get(`https://api-data.line.me/v2/bot/message/${encodeURIComponent(messageId)}/content`, {
    headers: { Authorization: `Bearer ${token}` },
    responseType: 'arraybuffer',
    timeout: 15000,
    maxContentLength: 10 * 1024 * 1024
  });
  const ct = response.headers?.['content-type'];
  return {
    buffer: Buffer.from(response.data),
    mime: typeof ct === 'string' && ct ? ct : 'image/jpeg'
  };
};

/**
 * Fetch LINE user profile (displayName, pictureUrl) best-effort.
 * @param {string} lineUserId
 * @returns {Promise<{ display_name: string | null; picture_url: string | null } | null>}
 */
export const fetchLineUserProfile = async (lineUserId) => {
  if (!lineUserId || String(lineUserId).startsWith('manual_')) return null;
  const token = await getMessagingToken();
  if (!token) return null;
  try {
    const response = await axios.get(`https://api.line.me/v2/bot/profile/${encodeURIComponent(lineUserId)}`, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 5000
    });
    return {
      display_name: response.data?.displayName || null,
      picture_url: response.data?.pictureUrl || null
    };
  } catch {
    return null;
  }
};

/**
 * Map Axios/LINE HTTP errors into friendly messages while keeping status and details.
 * @param {unknown} error
 * @returns {LineHttpError}
 */
function mapLineApiError(error) {
  const axiosLike = error && typeof error === 'object'
    ? /** @type {{ response?: { status?: number; data?: { message?: string; details?: Array<{ property?: string; message?: string }> } }; message?: string }} */ (error)
    : {};
  const status = axiosLike.response?.status;
  const errorDetails = axiosLike.response?.data;
  console.error('[lineMessaging] LINE API failed:', status, errorDetails || axiosLike.message);

  let friendlyMessage = '發送 LINE 訊息失敗';
  if (status === 400) {
    if (errorDetails?.message === 'Failed to send messages') {
      friendlyMessage = '發送失敗：該會員尚未加入官方帳號好友、已封鎖官方帳號，或是該會員的 LINE 帳號屬於舊的 Provider（請讓該會員重新登入一次預約系統以更新 LINE 識別碼）';
    } else if (errorDetails?.message) {
      const detailsText = Array.isArray(errorDetails.details) && errorDetails.details.length > 0
        ? ` (${errorDetails.details.map((d) => `${d.property ? `${d.property}: ` : ''}${d.message || ''}`).join('; ')})`
        : '';
      friendlyMessage = `LINE 訊息格式錯誤：${errorDetails.message}${detailsText}`;
    } else {
      friendlyMessage = '發送失敗：LINE API 回報請求無效 (400)';
    }
  } else if (status === 401) {
    friendlyMessage = 'LINE Messaging Token 無效或已過期，請至 LINE 管理中心檢查 Channel Access Token';
  } else if (status === 429) {
    friendlyMessage = '已達 LINE 官方帳號當月推播訊息配額上限';
  } else if (errorDetails?.message) {
    friendlyMessage = `LINE 發送錯誤：${errorDetails.message}`;
  }

  const err = /** @type {LineHttpError} */ (new Error(friendlyMessage));
  err.status = status || 500;
  err.details = errorDetails;
  return err;
}

/**
 * Send LINE Reply Message using a replyToken (free quota within ~50s).
 * @param {string} replyToken
 * @param {Array<Record<string, unknown>> | Record<string, unknown>} messages
 * @param {OutboundLogMeta} [meta]
 */
export const sendLineReplyMessage = async (replyToken, messages, meta = {}) => {
  if (!replyToken || typeof replyToken !== 'string') {
    throw createHttpError(400, '缺少有效的 Reply Token');
  }

  const token = await getMessagingToken();
  if (!token) {
    throw createHttpError(400, '尚未設定 LINE Messaging Channel Access Token，請先至「LINE 管理中心」填寫');
  }

  const messageList = Array.isArray(messages) ? messages : [messages];
  if (messageList.length === 0) {
    throw createHttpError(400, '訊息內容不能為空');
  }

  try {
    const response = await axios.post(
      'https://api.line.me/v2/bot/message/reply',
      {
        replyToken,
        messages: messageList.slice(0, 5)
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        timeout: 10000
      }
    );
    if (!meta.skipLog && meta.lineUserId) {
      await recordLineOutboundLog({
        lineUserId: meta.lineUserId,
        userId: meta.userId || null,
        conversationId: meta.conversationId || null,
        eventType: meta.eventType || 'admin_reply',
        messageList,
        status: 'sent',
        deliveryMode: 'reply',
        meta
      });
    }
    return response.data;
  } catch (error) {
    const err = mapLineApiError(error);
    if (!meta.skipLog && meta.lineUserId) {
      await recordLineOutboundLog({
        lineUserId: meta.lineUserId,
        userId: meta.userId || null,
        conversationId: meta.conversationId || null,
        eventType: meta.eventType || 'admin_reply',
        messageList,
        status: 'failed',
        deliveryMode: 'reply',
        errorMessage: err.message,
        meta,
        updateConversation: false
      });
    }
    throw err;
  }
};

/**
 * Check if automatic push is disabled by global master/push switches.
 * @returns {Promise<boolean>}
 */
async function isAutoPushDisabled() {
  if (!prisma?.globalSetting?.findUnique) return false;
  try {
    const gs = await prisma.globalSetting.findUnique({
      where: { id: 1 },
      select: {
        line_automation_master_enabled: true,
        line_auto_push_enabled: true
      }
    });
    if (!gs) return false;
    return gs.line_automation_master_enabled === false || gs.line_auto_push_enabled === false;
  } catch {
    return false;
  }
}

/**
 * Send LINE Push Message to a single user.
 * @param {string} lineUserId
 * @param {Array<Record<string, unknown>> | Record<string, unknown>} messages
 * @param {OutboundLogMeta} [meta]
 */
export const sendLinePushMessage = async (lineUserId, messages, meta = {}) => {
  if (!lineUserId || typeof lineUserId !== 'string' || lineUserId.startsWith('manual_')) {
    throw createHttpError(400, '此會員為櫃檯手動建檔，尚未綁定真實 LINE 帳號');
  }

  const messageList = Array.isArray(messages) ? messages : [messages];
  if (messageList.length === 0) {
    throw createHttpError(400, '訊息內容不能為空');
  }

  const dbUser = await lookupUserByLineId(lineUserId);
  const resolvedUserId = dbUser?.id || null;
  const eventType = meta.eventType || (meta.isAuto ? 'auto_notify' : 'manual_push');

  // Skip automated pushes if LINE master switch or auto-push switch is turned off
  if (meta.isAuto === true && (await isAutoPushDisabled())) {
    if (!meta.skipLog) {
      await recordLineOutboundLog({
        lineUserId,
        userId: resolvedUserId,
        conversationId: meta.conversationId || null,
        eventType,
        messageList,
        status: 'skipped_disabled',
        deliveryMode: 'push',
        meta,
        updateConversation: false
      });
    }
    return { skipped: true, reason: 'automation_disabled' };
  }

  // Skip automated notifications for staff/test customer accounts when enabled
  if (await shouldSkipStaffAutoNotify(lineUserId, meta, dbUser)) {
    if (!meta.skipLog) {
      await recordLineOutboundLog({
        lineUserId,
        userId: resolvedUserId,
        conversationId: meta.conversationId || null,
        eventType,
        messageList,
        status: 'skipped_staff',
        deliveryMode: 'push',
        meta,
        updateConversation: false
      });
    }
    return { skipped: true, reason: 'staff_account' };
  }

  const token = await getMessagingToken();
  if (!token) {
    const err = createHttpError(400, '尚未設定 LINE Messaging Channel Access Token，請先至後台「LINE 管理中心」填寫');
    if (!meta.skipLog) {
      await recordLineOutboundLog({
        lineUserId,
        userId: resolvedUserId,
        conversationId: meta.conversationId || null,
        eventType,
        messageList,
        status: 'failed',
        deliveryMode: 'push',
        errorMessage: err.message,
        meta,
        updateConversation: false
      });
    }
    throw err;
  }

  try {
    const response = await axios.post(
      'https://api.line.me/v2/bot/message/push',
      {
        to: lineUserId,
        messages: messageList.slice(0, 5)
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        timeout: 10000
      }
    );
    if (!meta.skipLog) {
      await recordLineOutboundLog({
        lineUserId,
        userId: resolvedUserId,
        conversationId: meta.conversationId || null,
        eventType,
        messageList,
        status: 'sent',
        deliveryMode: 'push',
        meta
      });
    }
    return response.data;
  } catch (error) {
    const err = mapLineApiError(error);
    if (!meta.skipLog) {
      await recordLineOutboundLog({
        lineUserId,
        userId: resolvedUserId,
        conversationId: meta.conversationId || null,
        eventType,
        messageList,
        status: 'failed',
        deliveryMode: 'push',
        errorMessage: err.message,
        meta,
        updateConversation: false
      });
    }
    throw err;
  }
};
