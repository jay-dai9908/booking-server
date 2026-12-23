import axios from 'axios';
import crypto from 'node:crypto';
import prisma from '../prismaClient.js';
import { toTaipeiDateString } from '../../../shared/time.js';
import { signSelfWorkToken } from '../services/selfService/workToken.js';
import { resolveLineTemplate, TEMPLATE_KEY_MAP } from '../services/line/templates.js';
import { mergeCardTheme } from '../services/line/cardTheme.js';
import { resolveLinePublicHttpsOrigin } from '../services/line/publicOrigin.js';
import { buildMessagesFromBubbles, buildQuickReplyItems } from '../services/line/autoReplyEngine.js';

/**
 * Get active LINE Messaging API Channel Access Token
 * Priority: Database GlobalSetting.line_messaging_token -> process.env.LINE_MESSAGING_ACCESS_TOKEN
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
    console.warn('[lineMessaging] Error fetching token from DB:', err.message);
  }
  return process.env.LINE_MESSAGING_ACCESS_TOKEN || '';
};

/**
 * Get active LINE Messaging API Channel Secret
 * Priority: Database GlobalSetting.line_channel_secret -> process.env.LINE_MESSAGING_CHANNEL_SECRET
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
    console.warn('[lineMessaging] Error fetching channel secret from DB:', err.message);
  }
  return process.env.LINE_MESSAGING_CHANNEL_SECRET || '';
};

/**
 * Verify X-Line-Signature header using HMAC-SHA256 base64 and timingSafeEqual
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
 * Download binary content (e.g. image) from LINE Content API
 */
export const downloadLineMessageContent = async (messageId) => {
  const token = await getMessagingToken();
  if (!token) {
    const err = new Error('尚未設定 LINE Messaging Channel Access Token');
    err.status = 400;
    throw err;
  }
  const response = await axios.get(`https://api-data.line.me/v2/bot/message/${encodeURIComponent(messageId)}/content`, {
    headers: { Authorization: `Bearer ${token}` },
    responseType: 'arraybuffer',
    timeout: 15000,
    maxContentLength: 10 * 1024 * 1024
  });
  return {
    buffer: Buffer.from(response.data),
    mime: response.headers?.['content-type'] || 'image/jpeg'
  };
};

/**
 * Fetch LINE user profile (displayName, pictureUrl) best-effort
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

const SNAPSHOT_HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

function toSnapshotPreviewUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return { preview_url: null, original_url: null };
  const trimmed = rawUrl.trim();
  if (!trimmed) return { preview_url: null, original_url: null };
  const match = trimmed.match(/\/api\/line\/(assets|public-media)\/([A-Za-z0-9_-]+)/);
  if (match) {
    return {
      preview_url: `/api/line/${match[1]}/${match[2]}`,
      original_url: trimmed.slice(0, 500)
    };
  }
  if (/^https?:\/\//i.test(trimmed)) {
    const clean = trimmed.slice(0, 500);
    return { preview_url: clean, original_url: clean };
  }
  return { preview_url: null, original_url: null };
}

function collectFallbackTexts(node, bucket, limit = 8) {
  if (!node || bucket.length >= limit) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectFallbackTexts(item, bucket, limit);
    }
    return;
  }
  if (typeof node !== 'object') return;
  if (node.type === 'text' && typeof node.text === 'string' && node.text.trim()) {
    bucket.push(node.text.trim());
    return;
  }
  if (Array.isArray(node.contents)) {
    collectFallbackTexts(node.contents, bucket, limit);
  }
}

function collectFooterButtons(node, buttons, limit = 6) {
  if (!node || buttons.length >= limit) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectFooterButtons(item, buttons, limit);
    }
    return;
  }
  if (typeof node !== 'object') return;
  if (node.type === 'button' && node.action) {
    const act = node.action;
    const actType = String(act.type || 'uri');
    buttons.push({
      label: String(act.label || node.label || '按鈕').slice(0, 40),
      type: actType,
      uri: act.uri ? String(act.uri).slice(0, 500) : null,
      data: act.data ? String(act.data).slice(0, 300) : null,
      text: act.text ? String(act.text).slice(0, 300) : null,
      style: node.style === 'secondary' ? 'secondary' : 'primary',
      color: typeof node.color === 'string' && SNAPSHOT_HEX_COLOR_RE.test(node.color.trim())
        ? node.color.trim().toUpperCase()
        : null,
      height: node.height === 'md' ? 'md' : 'sm'
    });
    return;
  }
  if (Array.isArray(node.contents)) {
    collectFooterButtons(node.contents, buttons, limit);
  }
}

function extractFlexBubbleSnapshot(bubbleObj, altText = '') {
  if (!bubbleObj || typeof bubbleObj !== 'object') {
    return {
      type: 'flex',
      title: String(altText || '卡片訊息').slice(0, 150),
      subtitle: '',
      tag_text: '',
      body_text: '',
      heroPreviewUrl: null,
      hero_url: null,
      info_rows: [],
      buttons: [],
      style: null
    };
  }

  const style = {};
  if (['kilo', 'mega', 'giga'].includes(bubbleObj.size)) {
    style.bubble_size = bubbleObj.size;
  }

  let brandText = '';
  let tagText = '';
  let title = '';
  let subtitle = '';

  const header = bubbleObj.header;
  if (header && typeof header === 'object') {
    if (typeof header.backgroundColor === 'string' && SNAPSHOT_HEX_COLOR_RE.test(header.backgroundColor.trim())) {
      style.header_bg = header.backgroundColor.trim().toUpperCase();
    }
    const headerContents = Array.isArray(header.contents) ? header.contents : [];
    const headerTexts = [];
    headerContents.forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      if (idx === 0 && item.type === 'box' && item.layout === 'horizontal' && Array.isArray(item.contents)) {
        const left = item.contents[0];
        const right = item.contents[1];
        if (left?.type === 'text' && left.text) {
          brandText = String(left.text).trim().slice(0, 40);
          if (typeof left.color === 'string' && SNAPSHOT_HEX_COLOR_RE.test(left.color.trim())) {
            style.header_brand_color = left.color.trim().toUpperCase();
          }
        }
        if (right?.type === 'text' && right.text) {
          tagText = String(right.text).trim().slice(0, 60);
        }
      } else if (item.type === 'text' && typeof item.text === 'string' && item.text.trim()) {
        headerTexts.push(item);
      }
    });

    if (headerTexts.length > 0) {
      title = String(headerTexts[0].text).trim().slice(0, 150);
      if (typeof headerTexts[0].color === 'string' && SNAPSHOT_HEX_COLOR_RE.test(headerTexts[0].color.trim())) {
        style.header_text_color = headerTexts[0].color.trim().toUpperCase();
      }
    }
    if (headerTexts.length > 1) {
      subtitle = String(headerTexts[1].text).trim().slice(0, 200);
      if (typeof headerTexts[1].color === 'string' && SNAPSHOT_HEX_COLOR_RE.test(headerTexts[1].color.trim())) {
        style.subtitle_color = headerTexts[1].color.trim().toUpperCase();
      }
    }
  }

  if (brandText) style.brand_text = brandText;
  if (!title && altText) {
    title = String(altText).trim().slice(0, 150);
  }

  let heroPreviewUrl = null;
  let heroUrl = null;
  if (bubbleObj.hero?.type === 'image' && bubbleObj.hero.url) {
    const urls = toSnapshotPreviewUrl(bubbleObj.hero.url);
    heroPreviewUrl = urls.preview_url;
    heroUrl = urls.original_url;
  }

  const bodyTexts = [];
  const infoRows = [];
  const body = bubbleObj.body;
  if (body && typeof body === 'object') {
    if (typeof body.backgroundColor === 'string' && SNAPSHOT_HEX_COLOR_RE.test(body.backgroundColor.trim())) {
      style.body_bg = body.backgroundColor.trim().toUpperCase();
    }
    const bodyContents = Array.isArray(body.contents) ? body.contents : [];
    for (const item of bodyContents) {
      if (!item || typeof item !== 'object') continue;
      if (item.type === 'text' && typeof item.text === 'string' && item.text.trim()) {
        bodyTexts.push(item.text.trim());
        if (!style.body_text_color && typeof item.color === 'string' && SNAPSHOT_HEX_COLOR_RE.test(item.color.trim())) {
          style.body_text_color = item.color.trim().toUpperCase();
        }
      } else if (item.type === 'box' && Array.isArray(item.contents)) {
        const horizRows = item.contents.filter(
          (sub) => sub && sub.type === 'box' && sub.layout === 'horizontal' && Array.isArray(sub.contents) && sub.contents.length >= 2
        );
        if (horizRows.length > 0 && infoRows.length === 0) {
          if (typeof item.backgroundColor === 'string' && SNAPSHOT_HEX_COLOR_RE.test(item.backgroundColor.trim())) {
            style.info_box_bg = item.backgroundColor.trim().toUpperCase();
          }
          if (typeof item.borderColor === 'string' && SNAPSHOT_HEX_COLOR_RE.test(item.borderColor.trim())) {
            style.info_box_border_color = item.borderColor.trim().toUpperCase();
          }
          for (const rowBox of horizRows) {
            if (infoRows.length >= 15) break;
            const textNodes = rowBox.contents.filter((c) => c?.type === 'text');
            if (textNodes.length >= 2) {
              const label = String(textNodes[0].text || '').trim().slice(0, 60);
              const value = String(textNodes[1].text || '').trim().slice(0, 240);
              const rowColor = typeof textNodes[1].color === 'string' && SNAPSHOT_HEX_COLOR_RE.test(textNodes[1].color.trim())
                ? textNodes[1].color.trim().toUpperCase()
                : undefined;
              if (label && value) {
                infoRows.push(rowColor ? { label, value, color: rowColor } : { label, value });
              }
            }
          }
        } else {
          const fallback = [];
          collectFallbackTexts(item, fallback, 6);
          if (fallback.length > 0) {
            bodyTexts.push(fallback.join('\n'));
          }
        }
      }
    }
  }

  const buttons = [];
  if (bubbleObj.footer) {
    collectFooterButtons(bubbleObj.footer, buttons, 6);
    if (buttons.length > 0) {
      style.button_height = buttons[0].height === 'md' ? 'md' : 'sm';
      if (buttons[0].color && buttons[0].style === 'primary') {
        style.primary_btn_color = buttons[0].color;
      }
    }
  }

  const cleanButtons = buttons.map(({ height, ...rest }) => rest);

  return {
    type: 'flex',
    title,
    subtitle,
    tag_text: tagText,
    body_text: bodyTexts.join('\n').slice(0, 1200),
    heroPreviewUrl,
    hero_url: heroUrl,
    info_rows: infoRows,
    buttons: cleanButtons,
    style: Object.keys(style).length > 0 ? style : null
  };
}

/**
 * Extract structured bubble & quick_reply snapshots from LINE messages array while keeping all existing summary fields intact.
 */
export function extractPayloadSnapshotFromMessages(messageList = [], existingSummary = null) {
  const base = existingSummary && typeof existingSummary === 'object' && !Array.isArray(existingSummary)
    ? { ...existingSummary }
    : {};

  const list = Array.isArray(messageList) ? messageList.slice(0, 5) : [];
  const extractedBubbles = [];
  let extractedQuickReplies = [];

  for (const msg of list) {
    if (!msg || typeof msg !== 'object') continue;

    if (Array.isArray(msg.quickReply?.items) && msg.quickReply.items.length > 0) {
      extractedQuickReplies = msg.quickReply.items.slice(0, 13).map((item) => {
        const act = item?.action || {};
        return {
          label: String(act.label || '選項').slice(0, 40),
          type: String(act.type || 'message'),
          text: act.text ? String(act.text).slice(0, 300) : null,
          data: act.data ? String(act.data).slice(0, 300) : null,
          uri: act.uri ? String(act.uri).slice(0, 500) : null
        };
      });
    }

    if (msg.type === 'text') {
      extractedBubbles.push({
        type: 'text',
        text: String(msg.text || '').slice(0, 1500)
      });
    } else if (msg.type === 'image') {
      const urls = toSnapshotPreviewUrl(msg.originalContentUrl || msg.previewImageUrl || '');
      extractedBubbles.push({
        type: 'image',
        preview_url: urls.preview_url,
        original_url: urls.original_url
      });
    } else if (msg.type === 'flex') {
      const contents = msg.contents;
      if (contents?.type === 'carousel' && Array.isArray(contents.contents)) {
        extractedBubbles.push({
          type: 'flex_carousel',
          alt_text: String(msg.altText || '').slice(0, 150),
          bubbles: contents.contents.slice(0, 10).map((sub) => extractFlexBubbleSnapshot(sub, msg.altText || ''))
        });
      } else {
        extractedBubbles.push(extractFlexBubbleSnapshot(contents, msg.altText || ''));
      }
    } else if (msg.type === 'location') {
      extractedBubbles.push({
        type: 'location',
        title: String(msg.title || '門市位置').slice(0, 120),
        address: String(msg.address || '').slice(0, 300),
        latitude: msg.latitude ?? null,
        longitude: msg.longitude ?? null
      });
    } else if (msg.type === 'sticker') {
      extractedBubbles.push({
        type: 'sticker',
        packageId: msg.packageId ? String(msg.packageId) : '',
        stickerId: msg.stickerId ? String(msg.stickerId) : ''
      });
    }
  }

  if (Array.isArray(base.bubbles) && base.bubbles.length > 0) {
    base.bubbles = base.bubbles.map((existingB, idx) => {
      const extB = extractedBubbles[idx];
      if (!existingB || typeof existingB !== 'object') return extB || existingB;
      if (!extB || extB.type !== existingB.type) return existingB;
      return { ...extB, ...existingB };
    });
  } else if (extractedBubbles.length > 0) {
    base.bubbles = extractedBubbles;
  }

  if ((!Array.isArray(base.quick_replies) || base.quick_replies.length === 0) && extractedQuickReplies.length > 0) {
    base.quick_replies = extractedQuickReplies;
  }

  if (base.bubble_count === undefined && Array.isArray(base.bubbles) && base.bubbles.length > 0) {
    base.bubble_count = base.bubbles.length;
  }

  return Object.keys(base).length > 0 ? base : undefined;
}

function summarizeMessagesForLog(messageList, meta = {}) {
  const first = messageList[0] || {};
  const messageType = meta.messageType || first.type || 'text';
  const title = meta.title || (first.type === 'flex' ? first.altText : null) || null;
  let content = meta.content ?? null;
  if (content === null) {
    if (first.type === 'text') content = first.text || '';
    else if (first.type === 'flex') content = first.altText || title || '[卡片訊息]';
    else content = `[${messageType}]`;
  }
  const previewRaw = String(content || title || `[${messageType}]`).replace(/\s+/g, ' ').trim();
  return {
    messageType,
    title: title ? String(title).slice(0, 200) : null,
    content: content !== null ? String(content) : null,
    preview: previewRaw.slice(0, 120)
  };
}

async function lookupUserByLineId(lineUserId) {
  if (!prisma?.user?.findUnique || !lineUserId) return null;
  try {
    return await prisma.user.findUnique({
      where: { line_user_id: lineUserId },
      select: { id: true, name: true, line_display_name: true, line_picture_url: true, is_staff_account: true }
    });
  } catch {
    return null;
  }
}

async function shouldSkipStaffAutoNotify(lineUserId, meta = {}, preloadedUser = null) {
  if (meta.isAuto !== true) return false;
  let skipSetting = true;
  if (prisma?.globalSetting?.findUnique) {
    try {
      const gs = await prisma.globalSetting.findUnique({
        where: { id: 1 },
        select: { line_skip_staff_auto_notify: true }
      });
      if (typeof gs?.line_skip_staff_auto_notify === 'boolean') {
        skipSetting = gs.line_skip_staff_auto_notify;
      }
    } catch {
      skipSetting = true;
    }
  }
  if (!skipSetting) return false;

  if (typeof meta.isStaffAccount === 'boolean') {
    return meta.isStaffAccount;
  }
  const user = preloadedUser || (await lookupUserByLineId(lineUserId));
  return Boolean(user?.is_staff_account);
}

/**
 * Record outbound LINE message log & optionally update conversation preview (best-effort)
 */
export async function recordLineOutboundLog({
  lineUserId,
  userId = null,
  conversationId = null,
  eventType = 'manual_push',
  messageList = [],
  status = 'sent',
  deliveryMode = 'push',
  errorMessage = null,
  meta = {},
  updateConversation = true
}) {
  if (!prisma?.lineMessageLog?.create || !lineUserId) return null;
  try {
    const { messageType, title, content, preview } = summarizeMessagesForLog(messageList, meta);
    const now = new Date();
    let resolvedConvId = conversationId;

    if (!resolvedConvId && updateConversation && prisma?.lineConversation?.upsert && (status === 'sent' || status === 'delivered')) {
      const conv = await prisma.lineConversation.upsert({
        where: { line_user_id: lineUserId },
        update: {
          ...(userId ? { user_id: userId } : {}),
          last_message_at: now,
          last_message_preview: preview
        },
        create: {
          line_user_id: lineUserId,
          user_id: userId || null,
          last_message_at: now,
          last_message_preview: preview,
          is_following: true,
          unread_count: 0
        }
      });
      resolvedConvId = conv?.id || null;
    } else if (resolvedConvId && updateConversation && prisma?.lineConversation?.update && (status === 'sent' || status === 'delivered')) {
      await prisma.lineConversation.update({
        where: { id: resolvedConvId },
        data: {
          last_message_at: now,
          last_message_preview: preview
        }
      }).catch(() => {});
    }

    const mergedSummary = extractPayloadSnapshotFromMessages(messageList, meta.payloadSummaryJson || null);

    return await prisma.lineMessageLog.create({
      data: {
        conversation_id: resolvedConvId || null,
        line_user_id: lineUserId,
        user_id: userId || null,
        direction: 'outbound',
        event_type: eventType,
        message_type: messageType,
        title,
        content,
        status,
        delivery_mode: deliveryMode,
        error_message: errorMessage ? String(errorMessage).slice(0, 500) : null,
        media_path: meta.mediaPath || null,
        media_mime: meta.mediaMime || null,
        media_size: meta.mediaSize ?? null,
        public_token: meta.publicToken || null,
        payload_summary_json: mergedSummary,
        booking_ref: meta.bookingRef || null,
        staff_id: meta.staffId || null,
        staff_name: meta.staffName || null
      }
    });
  } catch (err) {
    console.warn('[lineMessaging] Failed to record outbound log:', err.message);
    return null;
  }
}

function mapLineApiError(error) {
  const status = error.response?.status;
  const errorDetails = error.response?.data;
  console.error('[lineMessaging] LINE API failed:', status, errorDetails || error.message);

  let friendlyMessage = '發送 LINE 訊息失敗';
  if (status === 400) {
    if (errorDetails?.message === 'Failed to send messages') {
      friendlyMessage = '發送失敗：該會員尚未加入官方帳號好友、已封鎖官方帳號，或是該會員的 LINE 帳號屬於舊的 Provider（請讓該會員重新登入一次預約系統以更新 LINE 識別碼）';
    } else if (errorDetails?.message) {
      const detailsText = Array.isArray(errorDetails.details) && errorDetails.details.length > 0
        ? ` (${errorDetails.details.map(d => `${d.property ? d.property + ': ' : ''}${d.message}`).join('; ')})`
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

  const err = new Error(friendlyMessage);
  err.status = status || 500;
  err.details = errorDetails;
  return err;
}

/**
 * Send LINE Reply Message using a replyToken (free quota within ~50s)
 * @param {string} replyToken
 * @param {Array|Object} messages
 * @param {Object} [meta]
 */
export const sendLineReplyMessage = async (replyToken, messages, meta = {}) => {
  if (!replyToken || typeof replyToken !== 'string') {
    const err = new Error('缺少有效的 Reply Token');
    err.status = 400;
    throw err;
  }

  const token = await getMessagingToken();
  if (!token) {
    const err = new Error('尚未設定 LINE Messaging Channel Access Token，請先至「LINE 管理中心」填寫');
    err.status = 400;
    throw err;
  }

  const messageList = Array.isArray(messages) ? messages : [messages];
  if (messageList.length === 0) {
    const err = new Error('訊息內容不能為空');
    err.status = 400;
    throw err;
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
 * Send LINE Push Message to a single user
 * @param {string} lineUserId - Target user's LINE userId
 * @param {Array|Object} messages - One message object or array of message objects (max 5)
 * @param {Object} [meta] - { isAuto, eventType, userId, bookingRef, title, content, staffId, staffName, conversationId, skipLog, isStaffAccount }
 */
export const sendLinePushMessage = async (lineUserId, messages, meta = {}) => {
  if (!lineUserId || typeof lineUserId !== 'string' || lineUserId.startsWith('manual_')) {
    const err = new Error('此會員為櫃檯手動建檔，尚未綁定真實 LINE 帳號');
    err.status = 400;
    throw err;
  }

  const messageList = Array.isArray(messages) ? messages : [messages];
  if (messageList.length === 0) {
    const err = new Error('訊息內容不能為空');
    err.status = 400;
    throw err;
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
    const err = new Error('尚未設定 LINE Messaging Channel Access Token，請先至後台「LINE 管理中心」填寫');
    err.status = 400;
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

/**
 * Build a branded Flex Message Bubble for 《拾光製所》
 * Strict rule: Never display any seat number (e.g. A1, B2) or split seating phrasing
 */
export const buildBrandFlexMessage = ({
  title,
  subtitle,
  bodyText,
  infoRows = [],
  buttonLabel,
  buttonUrl,
  secondaryButtonLabel,
  secondaryButtonUrl,
  buttons = null,
  tagText,
  heroUrl = null,
  allowSeatRow = false,
  theme = null,
  styleOverride = null
}) => {
  const resolvedTheme = mergeCardTheme(theme, styleOverride);

  // Filter out any accidental seat-related keys or text unless explicitly permitted (e.g. kiosk post-checkin card)
  const safeInfoRows = infoRows
    .filter(row => {
      if (!row || !row.label) return false;
      if (allowSeatRow) return true;
      const lowerLabel = String(row.label).toLowerCase();
      if (lowerLabel.includes('座位') || lowerLabel.includes('桌號') || lowerLabel.includes('seat')) {
        return false;
      }
      return true;
    })
    .map(row => ({
      type: 'box',
      layout: 'horizontal',
      spacing: 'sm',
      contents: [
        {
          type: 'text',
          text: String(row.label),
          size: 'xs',
          color: '#8C8279',
          flex: 4
        },
        {
          type: 'text',
          text: String(row.value),
          size: 'xs',
          color: row.color || resolvedTheme.body_text_color,
          weight: 'bold',
          flex: 6,
          align: 'end',
          wrap: true
        }
      ]
    }));

  const bubbleContents = {
    type: 'bubble',
    size: resolvedTheme.bubble_size,
    header: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: resolvedTheme.header_bg,
      paddingAll: '18px',
      spacing: 'xs',
      contents: [
        {
          type: 'box',
          layout: 'horizontal',
          contents: [
            {
              type: 'text',
              text: resolvedTheme.brand_text,
              size: 'xxs',
              color: resolvedTheme.header_brand_color,
              weight: 'bold'
            },
            ...(tagText
              ? [
                  {
                    type: 'text',
                    text: tagText,
                    size: 'xxs',
                    color: resolvedTheme.header_brand_color,
                    align: 'end',
                    weight: 'bold'
                  }
                ]
              : [])
          ]
        },
        {
          type: 'text',
          text: title || '會員專屬通知',
          size: 'lg',
          color: resolvedTheme.header_text_color,
          weight: 'bold',
          wrap: true,
          margin: 'sm'
        },
        ...(subtitle
          ? [
              {
                type: 'text',
                text: subtitle,
                size: 'xs',
                color: resolvedTheme.subtitle_color,
                wrap: true
              }
            ]
          : [])
      ]
    },
    body: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: resolvedTheme.body_bg,
      paddingAll: '18px',
      spacing: 'md',
      contents: [
        ...(bodyText
          ? [
              {
                type: 'text',
                text: bodyText,
                size: 'sm',
                color: resolvedTheme.body_text_color,
                wrap: true,
                lineSpacing: '4px'
              }
            ]
          : []),
        ...(safeInfoRows.length > 0
          ? [
              {
                type: 'box',
                layout: 'vertical',
                backgroundColor: resolvedTheme.info_box_bg,
                cornerRadius: '12px',
                paddingAll: '14px',
                spacing: 'sm',
                borderColor: resolvedTheme.info_box_border_color,
                borderWidth: '1px',
                contents: safeInfoRows
              }
            ]
          : [])
      ]
    }
  };

  const customButtons = Array.isArray(buttons)
    ? buttons
        .filter((b) => b && b.label && (b.url || b.uri || b.data || b.text))
        .slice(0, 4)
    : [];

  if (heroUrl && /^https?:\/\//i.test(String(heroUrl).trim())) {
    bubbleContents.hero = {
      type: 'image',
      url: String(heroUrl).trim(),
      size: 'full',
      aspectRatio: '20:13',
      aspectMode: 'cover'
    };
  }

  if (customButtons.length > 0 || (buttonLabel && buttonUrl) || (secondaryButtonLabel && secondaryButtonUrl)) {
    const footerButtons = [];
    if (customButtons.length > 0) {
      customButtons.forEach((btn, idx) => {
        const label = String(btn.label).trim().slice(0, 20);
        let action;
        if (btn.type === 'postback' && btn.data) {
          action = {
            type: 'postback',
            label,
            data: String(btn.data).slice(0, 300),
            ...(btn.displayText ? { displayText: String(btn.displayText).slice(0, 300) } : {})
          };
        } else if (btn.type === 'message' && btn.text) {
          action = {
            type: 'message',
            label,
            text: String(btn.text).slice(0, 300)
          };
        } else {
          action = {
            type: 'uri',
            label,
            uri: String(btn.uri || btn.url)
          };
        }
        footerButtons.push({
          type: 'button',
          style: btn.style || (idx === 0 ? 'primary' : 'secondary'),
          color: btn.color || (idx === 0 ? resolvedTheme.primary_btn_color : resolvedTheme.secondary_btn_color),
          height: resolvedTheme.button_height,
          action
        });
      });
    } else {
      if (buttonLabel && buttonUrl) {
        footerButtons.push({
          type: 'button',
          style: 'primary',
          color: resolvedTheme.primary_btn_color,
          height: resolvedTheme.button_height,
          action: {
            type: 'uri',
            label: buttonLabel,
            uri: buttonUrl
          }
        });
      }
      if (secondaryButtonLabel && secondaryButtonUrl) {
        footerButtons.push({
          type: 'button',
          style: 'secondary',
          color: resolvedTheme.secondary_btn_color,
          height: resolvedTheme.button_height,
          action: {
            type: 'uri',
            label: secondaryButtonLabel,
            uri: secondaryButtonUrl
          }
        });
      }
    }
    bubbleContents.footer = {
      type: 'box',
      layout: 'vertical',
      backgroundColor: resolvedTheme.body_bg,
      paddingAll: '14px',
      paddingTop: '0px',
      spacing: 'sm',
      contents: footerButtons
    };
  }

  return {
    type: 'flex',
    altText: title || '拾光製所 通知訊息',
    contents: bubbleContents
  };
};

/**
 * Assemble main Brand Flex card (with theme + style_json + hero_asset_id) + extra_bubbles_json (<=4) + quick_replies_json.
 * Total messages are capped at 5 bubbles so the entire notification sends in ONE LINE Push call.
 */
export async function assembleTemplateMessages({
  mainFlexParams,
  tpl = null,
  vars = {},
  client = prisma,
  httpsOrigin = null
}) {
  const warnings = [];
  const gs = client?.globalSetting?.findUnique
    ? await client.globalSetting.findUnique({ where: { id: 1 } }).catch(() => null)
    : null;

  const resolvedHttpsOrigin = httpsOrigin || resolveLinePublicHttpsOrigin(null);
  let heroUrl = mainFlexParams?.heroUrl || null;

  if (!heroUrl && tpl?.hero_asset_id && client?.lineAsset?.findUnique) {
    const asset = await client.lineAsset.findUnique({
      where: { id: Number(tpl.hero_asset_id) },
      select: { id: true, title: true, public_token: true }
    }).catch(() => null);
    if (!asset) {
      warnings.push(`範本封面素材 #${tpl.hero_asset_id} 不存在，已略過封面圖`);
    } else if (!resolvedHttpsOrigin) {
      warnings.push(`未設定公開 HTTPS 網域，已略過封面圖「${asset.title}」`);
    } else {
      heroUrl = `${resolvedHttpsOrigin}/api/line/assets/${asset.public_token}`;
    }
  }

  const mainFlex = buildBrandFlexMessage({
    ...mainFlexParams,
    heroUrl,
    theme: gs?.line_card_theme_json || null,
    styleOverride: tpl?.style_json || null
  });

  const messages = [mainFlex];
  const rawExtras = Array.isArray(tpl?.extra_bubbles_json) ? tpl.extra_bubbles_json.slice(0, 4) : [];
  if (rawExtras.length > 0) {
    const extraBuilt = await buildMessagesFromBubbles(rawExtras, {
      db: client,
      globalSetting: gs,
      httpsOrigin: resolvedHttpsOrigin,
      extraVars: vars,
      maxBubbles: 4
    });
    if (Array.isArray(extraBuilt?.messages) && extraBuilt.messages.length > 0) {
      messages.push(...extraBuilt.messages);
    }
    if (Array.isArray(extraBuilt?.warnings) && extraBuilt.warnings.length > 0) {
      warnings.push(...extraBuilt.warnings);
    }
  }

  const cappedMessages = messages.slice(0, 5);
  const rawQrs = Array.isArray(tpl?.quick_replies_json) ? tpl.quick_replies_json : [];
  if (cappedMessages.length > 0 && rawQrs.length > 0) {
    const siteBase = String(process.env.FRONTEND_URL || resolvedHttpsOrigin || 'https://shiguangstudio.com')
      .trim()
      .replace(/\/+$/, '');
    const qrVars = {
      booking_url: `${siteBase}/booking`,
      history_url: `${siteBase}/history?tab=bookings`,
      guide_url: `${siteBase}/guide/self-service`,
      ...vars
    };
    const qrItems = buildQuickReplyItems(rawQrs, qrVars);
    if (qrItems.length > 0) {
      cappedMessages[cappedMessages.length - 1] = {
        ...cappedMessages[cappedMessages.length - 1],
        quickReply: { items: qrItems }
      };
    }
  }

  return {
    messages: cappedMessages,
    flexMessage: cappedMessages[0],
    warnings
  };
}

/**
 * Format booking reference to consistent BK-XXXX-XXXX display
 */
export const formatBookingRef = (ref) => {
  if (!ref) return '';
  const str = String(ref);
  if (str.startsWith('BK-') && str.length === 12) return str;
  const clean = str.replace(/[^a-zA-Z0-9]/g, '');
  if (clean.length >= 8) {
    return `BK-${clean.slice(0, 4).toUpperCase()}-${clean.slice(-4).toUpperCase()}`;
  }
  return str;
};

/**
 * Format date string safely as YYYY/MM/DD
 */
export const formatDateStr = (dateVal) => {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return String(dateVal);
  return toTaipeiDateString(d).replace(/-/g, '/');
};

/**
 * Build booking confirmation Flex card using centralized template
 */
export const buildBookingConfirmationFlex = async (reservation, user = {}, { client = prisma, overrideDraft = null, force = false, httpsOrigin = null } = {}) => {
  const shortRef = formatBookingRef(reservation.booking_ref);
  const frontendUrl = process.env.FRONTEND_URL || 'https://shiguangstudio.com';
  const historyUrl = `${frontendUrl}/history`;
  const dateDisplay = formatDateStr(reservation.session_date);

  const vars = {
    name: user?.name || '貴賓',
    booking_ref: shortRef,
    date: dateDisplay,
    time_range: reservation.time_range || '已排定時段',
    pax: String(reservation.pax ?? ''),
    equipment_summary: reservation.equipment_summary || '',
    total_amount: reservation.total_amount != null ? reservation.total_amount.toLocaleString() : ''
  };

  const tpl = await resolveLineTemplate(
    'booking_confirmed',
    vars,
    client,
    overrideDraft
  );

  if (!force && !overrideDraft && tpl.template_row_disabled) {
    return { skipped: true, reason: 'template_disabled', tpl };
  }

  const infoRows = [
    { label: '預約單號', value: shortRef },
    { label: '預約日期', value: dateDisplay },
    { label: '預約時段', value: reservation.time_range || '已排定時段' },
    { label: '預約人數', value: `${reservation.pax} 位` }
  ];

  if (reservation.equipment_summary) {
    infoRows.push({ label: '智能板', value: reservation.equipment_summary });
  }

  if (reservation.total_amount != null) {
    infoRows.push({
      label: '應付金額',
      value: `NT$ ${reservation.total_amount.toLocaleString()}`,
      color: '#8B5B43'
    });
  }

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: tpl.title,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows,
      buttonLabel: tpl.button_label || '查看 / 管理我的預約',
      buttonUrl: historyUrl,
      tagText: tpl.tag_text
    },
    tpl,
    vars,
    client,
    httpsOrigin
  });

  return { skipped: false, tpl, flexMessage: assembled.flexMessage, messages: assembled.messages, warnings: assembled.warnings };
};

/**
 * Send automated booking confirmation Flex card
 */
export const sendBookingConfirmationNotification = async (reservation, user, options = {}) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;

  const built = await buildBookingConfirmationFlex(reservation, user, options);
  if (built.skipped) return { skipped: true, reason: built.reason };

  return sendLinePushMessage(user.line_user_id, built.messages || [built.flexMessage], {
    isAuto: options.isAuto !== undefined ? options.isAuto : true,
    eventType: 'booking_confirmed',
    userId: user.id || null,
    bookingRef: reservation.booking_ref || null,
    title: built.tpl.title,
    content: `${formatDateStr(reservation.session_date)} ${reservation.time_range || ''}（${reservation.pax} 位）`
  });
};

/**
 * Send automated booking cancellation notification
 */
export const sendBookingCancellationNotification = async (reservation, user, cancelledBy = 'admin', options = {}) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;

  const shortRef = formatBookingRef(reservation.booking_ref);
  const frontendUrl = process.env.FRONTEND_URL || 'https://shiguangstudio.com';
  const bookingUrl = `${frontendUrl}/booking`;
  const dateDisplay = formatDateStr(reservation.session_date);
  const cancelledSource = cancelledBy === 'admin' ? '門市人員取消' : '顧客自行取消';
  const client = options.client || prisma;

  const vars = {
    name: user.name || '貴賓',
    booking_ref: shortRef,
    date: dateDisplay,
    time_range: reservation.time_range || '原時段',
    cancelled_by: cancelledSource
  };

  const tpl = await resolveLineTemplate(
    'booking_cancelled',
    vars,
    client,
    options.overrideDraft || null
  );
  if (!options.force && !options.overrideDraft && tpl.template_row_disabled) {
    return { skipped: true, reason: 'template_disabled' };
  }

  const infoRows = [
    { label: '預約單號', value: shortRef },
    { label: '預約日期', value: dateDisplay },
    { label: '預約時段', value: reservation.time_range || '原時段' },
    { label: '取消來源', value: cancelledSource }
  ];

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: tpl.title,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows,
      buttonLabel: tpl.button_label || '前往重新線上預約',
      buttonUrl: bookingUrl,
      tagText: tpl.tag_text
    },
    tpl,
    vars,
    client,
    httpsOrigin: options.httpsOrigin || null
  });

  return sendLinePushMessage(user.line_user_id, assembled.messages, {
    isAuto: options.isAuto !== undefined ? options.isAuto : true,
    eventType: 'booking_cancelled',
    userId: user.id || null,
    bookingRef: reservation.booking_ref || null,
    title: tpl.title,
    content: `${dateDisplay} ${reservation.time_range || ''}`
  });
};

/**
 * Build 24h-before booking reminder Flex card (regular & self-service)
 */
export const buildBookingReminderFlex = async (
  info,
  user = {},
  { client = prisma, overrideDraft = null, force = false, httpsOrigin = null } = {}
) => {
  const frontendUrl = (process.env.FRONTEND_URL || 'https://shiguangstudio.com').replace(/\/+$/, '');
  const isSelf = Boolean(info.is_self_service);
  const templateKey = isSelf ? 'booking_reminder_1d_self' : 'booking_reminder_1d_regular';
  const shortRef = formatBookingRef(info.booking_ref);
  const dateDisplay = formatDateStr(info.session_date);

  const vars = {
    name: user?.name || '貴賓',
    booking_ref: shortRef,
    date: dateDisplay,
    time_range: info.time_range || '',
    pax: String(info.pax ?? ''),
    open_at: info.open_at || '',
    iron_text: info.iron_text || '店員會在今天下午到店協助熨燙',
    store_address: info.store_address || '請依門市公告地址前往',
    store_hours_text: info.store_hours_text || ''
  };

  const tpl = await resolveLineTemplate(
    templateKey,
    vars,
    client,
    overrideDraft
  );

  if (!force && !overrideDraft && !tpl.is_enabled) {
    return { skipped: true, reason: 'template_disabled', tpl };
  }

  const infoRows = [
    { label: '預約編號', value: shortRef },
    { label: '預約日期', value: dateDisplay },
    { label: '預約時段', value: info.time_range || '' },
    { label: '預約人數', value: `${info.pax || 1} 位` }
  ];
  if (isSelf && info.open_at) {
    infoRows.push({ label: '最早進場', value: `${info.open_at} 起`, color: '#2E7D32' });
  }
  if (info.store_address) {
    infoRows.push({ label: '門市地址', value: info.store_address });
  }

  const selfGuideBtn = {
    label: '半自助進店注意事項與指南',
    url: `${frontendUrl}/guide/self-service`,
    style: 'primary',
    color: '#7D4226'
  };
  const primaryActionLabel = tpl.button_label || (isSelf ? '打開我的預約 / 進場 QR' : '查看我的預約');
  const historyBookingsUrl = `${frontendUrl}/history?tab=bookings`;

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: tpl.title,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows,
      ...(isSelf
        ? {
            buttons: [
              selfGuideBtn,
              {
                label: primaryActionLabel,
                url: historyBookingsUrl,
                style: 'secondary'
              }
            ]
          }
        : {
            buttonLabel: primaryActionLabel,
            buttonUrl: historyBookingsUrl
          }),
      tagText: tpl.tag_text
    },
    tpl,
    vars,
    client,
    httpsOrigin
  });

  return {
    skipped: false,
    tpl,
    dateDisplay,
    flexMessage: assembled.flexMessage,
    messages: assembled.messages,
    warnings: assembled.warnings
  };
};

/**
 * Send automated 24h-before booking reminder Flex card (regular & self-service)
 */
export const sendBookingReminderNotification = async (info, user, options = {}) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;

  const built = await buildBookingReminderFlex(info, user, options);
  if (built.skipped) return { skipped: true, reason: built.reason };

  return sendLinePushMessage(user.line_user_id, built.messages, {
    isAuto: options.isAuto !== undefined ? options.isAuto : true,
    eventType: options.eventType || 'booking_reminder_1d',
    userId: user.id || null,
    bookingRef: info.booking_ref || null,
    title: built.tpl.title,
    content: `${built.dateDisplay} ${info.time_range || ''}（${info.pax || 1} 位）`
  });
};

/**
 * Send preorder deposit verified notification
 */
export const sendProductOrderDepositVerifiedNotification = async (order, user, options = {}) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;

  const frontendUrl = process.env.FRONTEND_URL || 'https://shiguangstudio.com';
  const historyUrl = `${frontendUrl}/history?tab=orders`;
  const client = options.client || prisma;

  const itemsSummary = (order.items || [])
    .map(i => `${i.product_name_snapshot} x${i.quantity}`)
    .join('、') || '預購商品';

  const vars = {
    name: user.name || '貴賓',
    order_ref: order.order_ref,
    items_summary: itemsSummary,
    paid_amount: (order.paid_amount || 0).toLocaleString(),
    balance_amount: (order.balance_amount || 0).toLocaleString()
  };

  const tpl = await resolveLineTemplate(
    'shop_deposit_verified',
    vars,
    client,
    options.overrideDraft || null
  );
  if (!options.force && !options.overrideDraft && (!tpl.is_enabled || tpl.template_row_disabled)) {
    return { skipped: true, reason: 'template_disabled' };
  }

  const infoRows = [
    { label: '預購單號', value: order.order_ref },
    { label: '預購品項', value: itemsSummary },
    { label: '已收訂金', value: `NT$ ${(order.paid_amount || 0).toLocaleString()}`, color: '#2E7D32' },
    { label: '取貨待付尾款', value: `NT$ ${(order.balance_amount || 0).toLocaleString()}`, color: '#8B5B43' }
  ];

  if (order.estimated_arrival) {
    infoRows.push({ label: '預計到貨', value: order.estimated_arrival });
  }

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: tpl.title,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows,
      buttonLabel: tpl.button_label || '查看我的預購訂單',
      buttonUrl: historyUrl,
      tagText: tpl.tag_text
    },
    tpl,
    vars,
    client,
    httpsOrigin: options.httpsOrigin || null
  });

  return sendLinePushMessage(user.line_user_id, assembled.messages, {
    isAuto: options.isAuto !== undefined ? options.isAuto : true,
    eventType: 'shop_deposit_verified',
    userId: user.id || null,
    bookingRef: order.order_ref || null,
    title: tpl.title,
    content: `${order.order_ref}：${itemsSummary}`
  });
};

/**
 * Send product arrival notification
 */
export const sendProductArrivalNotification = async (order, user, options = {}) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;

  const frontendUrl = process.env.FRONTEND_URL || 'https://shiguangstudio.com';
  const historyUrl = `${frontendUrl}/history?tab=orders`;
  const client = options.client || prisma;

  let storeHoursText = order?.store_hours_text ? String(order.store_hours_text).trim() : '';
  if (!storeHoursText) {
    try {
      const gs = await client.globalSetting.findUnique({
        where: { id: 1 },
        select: { store_hours_text: true }
      });
      storeHoursText = gs?.store_hours_text ? String(gs.store_hours_text).trim() : '';
    } catch {
      storeHoursText = '';
    }
  }

  const itemsSummary = (order.items || [])
    .map(i => `${i.product_name_snapshot} x${i.quantity}`)
    .join('、') || '預購商品';

  const hoursReminder = storeHoursText
    ? `可於門市營業時間（${storeHoursText}）內`
    : '歡迎於門市營業時間內';

  const vars = {
    name: user.name || '貴賓',
    order_ref: order.order_ref,
    items_summary: itemsSummary,
    hours_reminder: hoursReminder,
    store_hours_text: storeHoursText,
    balance_amount: (order.balance_amount || 0).toLocaleString()
  };

  const tpl = await resolveLineTemplate(
    'shop_arrival',
    vars,
    client,
    options.overrideDraft || null
  );
  if (!options.force && !options.overrideDraft && (!tpl.is_enabled || tpl.template_row_disabled)) {
    return { skipped: true, reason: 'template_disabled' };
  }

  const infoRows = [
    { label: '預購單號', value: order.order_ref },
    { label: '到貨品項', value: itemsSummary },
    { label: '取貨地點', value: '拾光製所 門市櫃檯' }
  ];

  if (storeHoursText) {
    infoRows.push({ label: '可取貨時段', value: storeHoursText });
  }

  if (order.balance_amount > 0) {
    infoRows.push({
      label: '取貨待付尾款',
      value: `NT$ ${order.balance_amount.toLocaleString()}`,
      color: '#8B5B43'
    });
  }

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: tpl.title,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows,
      buttonLabel: tpl.button_label || '查看預購單號與取貨詳情',
      buttonUrl: historyUrl,
      tagText: tpl.tag_text
    },
    tpl,
    vars,
    client,
    httpsOrigin: options.httpsOrigin || null
  });

  return sendLinePushMessage(user.line_user_id, assembled.messages, {
    isAuto: options.isAuto !== undefined ? options.isAuto : true,
    eventType: 'shop_arrival',
    userId: user.id || null,
    bookingRef: order.order_ref || null,
    title: tpl.title,
    content: `${order.order_ref}：${itemsSummary}`
  });
};

const WEEKDAY_ZH_LINE = ['日', '一', '二', '三', '四', '五', '六'];

export function formatTaipeiDateTimeZh(dtInput) {
  if (!dtInput) return '';
  const dt = new Date(dtInput);
  if (isNaN(dt.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    hourCycle: 'h23'
  }).formatToParts(dt);
  const map = Object.fromEntries(parts.map(p => [p.type, p.value]));
  const ymd = `${map.year}-${map.month}-${map.day}`;
  const hourStr = map.hour === '24' ? '00' : map.hour;
  const wkIdx = new Date(`${ymd}T12:00:00Z`).getUTCDay();
  return `${Number(map.month)}/${Number(map.day)}（${WEEKDAY_ZH_LINE[wkIdx]}）${hourStr}:${map.minute}`;
}

/**
 * Build half-self-service transfer-pending Flex card
 */
export const buildSelfServiceTransferPendingFlex = async (
  info,
  user = {},
  { client = prisma, overrideDraft = null, force = false, httpsOrigin = null } = {}
) => {
  const frontendUrl = process.env.FRONTEND_URL || 'https://shiguangstudio.com';
  const deadlineDisplay = formatTaipeiDateTimeZh(info.deadline_at);
  const amountText = `NT$ ${(info.amount_due || 0).toLocaleString()}`;
  const dateStr = toTaipeiDateString(info.session_date) || '指定日期';

  const vars = {
    name: user?.name || '貴賓',
    booking_ref: formatBookingRef(info.booking_ref),
    date: dateStr,
    time_range: info.time_range || '',
    amount_due: (info.amount_due || 0).toLocaleString(),
    deadline: deadlineDisplay
  };

  const tpl = await resolveLineTemplate(
    'self_prepay_pending',
    vars,
    client,
    overrideDraft
  );
  if (!force && !overrideDraft && (!tpl.is_enabled || tpl.template_row_disabled)) {
    return { skipped: true, reason: 'template_disabled', tpl };
  }

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: tpl.title,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows: [
        { label: '預約編號', value: formatBookingRef(info.booking_ref) },
        { label: '預約日期', value: dateStr },
        { label: '預約時段', value: info.time_range || '' },
        { label: '需匯金額', value: amountText, color: '#8B5B43' },
        { label: '付款期限', value: deadlineDisplay, color: '#C65332' }
      ],
      buttonLabel: tpl.button_label || '查看匯款帳號與回報末五碼',
      buttonUrl: `${frontendUrl}/history?tab=bookings`,
      tagText: tpl.tag_text
    },
    tpl,
    vars,
    client,
    httpsOrigin
  });

  return {
    skipped: false,
    tpl,
    amountText,
    deadlineDisplay,
    flexMessage: assembled.flexMessage,
    messages: assembled.messages,
    warnings: assembled.warnings
  };
};

/**
 * 半自助預約（需匯款）：建立後通知請於期限前完成匯款
 */
export const sendSelfServiceTransferPendingNotification = async (info, user, options = {}) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;

  const built = await buildSelfServiceTransferPendingFlex(info, user, options);
  if (built.skipped) return { skipped: true, reason: built.reason };

  return sendLinePushMessage(user.line_user_id, built.messages, {
    isAuto: options.isAuto !== undefined ? options.isAuto : true,
    eventType: 'self_prepay_pending',
    userId: user.id || null,
    bookingRef: info.booking_ref || null,
    title: built.tpl.title,
    content: `${built.amountText}（期限：${built.deadlineDisplay}）`
  });
};

/**
 * 半自助預約逾期未付款：系統自動取消通知
 */
export const sendSelfServiceExpiredNotification = async (info, user, options = {}) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;
  const frontendUrl = process.env.FRONTEND_URL || 'https://shiguangstudio.com';
  const dateStr = toTaipeiDateString(info.session_date) || '';
  const passRestoredLine = info.pass_restored ? '\n\n先前扣除的計次不限時卡次數已退回您的帳戶。' : '';
  const client = options.client || prisma;

  const vars = {
    name: user.name || '貴賓',
    booking_ref: formatBookingRef(info.booking_ref),
    date: dateStr,
    time_range: info.time_range || '',
    pass_restored_line: passRestoredLine
  };

  const tpl = await resolveLineTemplate(
    'self_prepay_expired',
    vars,
    client,
    options.overrideDraft || null
  );
  if (!options.force && !options.overrideDraft && (!tpl.is_enabled || tpl.template_row_disabled)) {
    return { skipped: true, reason: 'template_disabled' };
  }

  const infoRows = [
    { label: '預約編號', value: formatBookingRef(info.booking_ref) },
    { label: '預約日期', value: dateStr },
    { label: '預約時段', value: info.time_range || '' }
  ];
  if (info.pass_restored) {
    infoRows.push({ label: '卡券次數', value: '計次不限時卡的次數已退回', color: '#2E7D32' });
  }

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: tpl.title,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows,
      buttonLabel: tpl.button_label || '前往重新線上預約',
      buttonUrl: `${frontendUrl}/booking`,
      tagText: tpl.tag_text
    },
    tpl,
    vars,
    client,
    httpsOrigin: options.httpsOrigin || null
  });

  return sendLinePushMessage(user.line_user_id, assembled.messages, {
    isAuto: options.isAuto !== undefined ? options.isAuto : true,
    eventType: 'self_prepay_expired',
    userId: user.id || null,
    bookingRef: info.booking_ref || null,
    title: tpl.title,
    content: `${dateStr} ${info.time_range || ''}`.trim()
  });
};

/**
 * 半自助預約對帳完成：確認可進場通知
 */
export const sendSelfServiceVerifiedNotification = async (info, user, options = {}) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;
  const frontendUrl = (process.env.FRONTEND_URL || 'https://shiguangstudio.com').replace(/\/+$/, '');
  const dateStr = toTaipeiDateString(info.session_date) || '';
  const client = options.client || prisma;

  const vars = {
    name: user.name || '貴賓',
    booking_ref: formatBookingRef(info.booking_ref),
    date: dateStr,
    time_range: info.time_range || '',
    open_at: info.open_at || ''
  };

  const tpl = await resolveLineTemplate(
    'self_prepay_verified',
    vars,
    client,
    options.overrideDraft || null
  );
  if (!options.force && !options.overrideDraft && (!tpl.is_enabled || tpl.template_row_disabled)) {
    return { skipped: true, reason: 'template_disabled' };
  }

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: tpl.title,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows: [
        { label: '預約編號', value: formatBookingRef(info.booking_ref) },
        { label: '預約日期', value: dateStr },
        { label: '預約時段', value: info.time_range || '' },
        { label: '最早進場', value: `${info.open_at || ''} 起`, color: '#2E7D32' }
      ],
      buttons: [
        {
          label: '半自助進店注意事項與指南',
          url: `${frontendUrl}/guide/self-service`,
          style: 'primary',
          color: '#7D4226'
        },
        {
          label: tpl.button_label || '查看預約詳情',
          url: `${frontendUrl}/history?tab=bookings`,
          style: 'secondary'
        }
      ],
      tagText: tpl.tag_text
    },
    tpl,
    vars,
    client,
    httpsOrigin: options.httpsOrigin || null
  });

  return sendLinePushMessage(user.line_user_id, assembled.messages, {
    isAuto: options.isAuto !== undefined ? options.isAuto : true,
    eventType: 'self_prepay_verified',
    userId: user.id || null,
    bookingRef: info.booking_ref || null,
    title: tpl.title,
    content: `當天 ${info.open_at || ''} 起可進場`
  });
};

/**
 * 半自助預約金額不符通知
 */
export const sendSelfServiceMismatchNotification = async (info, user, options = {}) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;
  const frontendUrl = process.env.FRONTEND_URL || 'https://shiguangstudio.com';
  const client = options.client || prisma;

  const vars = {
    name: user.name || '貴賓',
    booking_ref: formatBookingRef(info.booking_ref),
    amount_due: (info.amount_due || 0).toLocaleString(),
    note_suffix: info.note ? `（說明：${info.note}）` : ''
  };

  const tpl = await resolveLineTemplate(
    'self_prepay_mismatch',
    vars,
    client,
    options.overrideDraft || null
  );
  if (!options.force && !options.overrideDraft && (!tpl.is_enabled || tpl.template_row_disabled)) {
    return { skipped: true, reason: 'template_disabled' };
  }

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: tpl.title,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows: [
        { label: '預約編號', value: formatBookingRef(info.booking_ref) },
        { label: '應匯金額', value: `NT$ ${(info.amount_due || 0).toLocaleString()}`, color: '#C65332' },
        ...(info.note ? [{ label: '備註說明', value: info.note }] : [])
      ],
      buttonLabel: tpl.button_label || '查看我的預約',
      buttonUrl: `${frontendUrl}/history?tab=bookings`,
      tagText: tpl.tag_text
    },
    tpl,
    vars,
    client,
    httpsOrigin: options.httpsOrigin || null
  });

  return sendLinePushMessage(user.line_user_id, assembled.messages, {
    isAuto: options.isAuto !== undefined ? options.isAuto : true,
    eventType: 'self_prepay_mismatch',
    userId: user.id || null,
    bookingRef: info.booking_ref || null,
    title: tpl.title,
    content: info.note || `應匯金額 NT$ ${(info.amount_due || 0).toLocaleString()}`
  });
};

/**
 * 半自助預約催款提醒通知
 */
export const sendSelfServiceRemindNotification = async (info, user, options = {}) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;
  const frontendUrl = process.env.FRONTEND_URL || 'https://shiguangstudio.com';
  const deadlineDisplay = formatTaipeiDateTimeZh(info.deadline_at);
  const dateStr = toTaipeiDateString(info.session_date) || '';
  const client = options.client || prisma;

  const vars = {
    name: user.name || '貴賓',
    booking_ref: formatBookingRef(info.booking_ref),
    date: dateStr,
    amount_due: (info.amount_due || 0).toLocaleString(),
    deadline: deadlineDisplay
  };

  const tpl = await resolveLineTemplate(
    'self_prepay_remind',
    vars,
    client,
    options.overrideDraft || null
  );
  if (!options.force && !options.overrideDraft && (!tpl.is_enabled || tpl.template_row_disabled)) {
    return { skipped: true, reason: 'template_disabled' };
  }

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: tpl.title,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows: [
        { label: '預約編號', value: formatBookingRef(info.booking_ref) },
        { label: '預約日期', value: dateStr },
        { label: '需匯金額', value: `NT$ ${(info.amount_due || 0).toLocaleString()}`, color: '#8B5B43' },
        { label: '付款期限', value: deadlineDisplay, color: '#C65332' }
      ],
      buttonLabel: tpl.button_label || '前往回報末五碼',
      buttonUrl: `${frontendUrl}/history?tab=bookings`,
      tagText: tpl.tag_text
    },
    tpl,
    vars,
    client,
    httpsOrigin: options.httpsOrigin || null
  });

  return sendLinePushMessage(user.line_user_id, assembled.messages, {
    isAuto: options.isAuto !== undefined ? options.isAuto : true,
    eventType: 'self_prepay_remind',
    userId: user.id || null,
    bookingRef: info.booking_ref || null,
    title: tpl.title,
    content: `請於 ${deadlineDisplay} 前完成匯款並回報末五碼`
  });
};

/**
 * Build half-self-service 3-button first-checkin Flex card using centralized template
 */
export const buildSelfServiceFirstCheckinFlex = async (info, { client = prisma, overrideDraft = null, force = false, httpsOrigin = null } = {}) => {
  const frontendUrl = (process.env.FRONTEND_URL || 'https://shiguangstudio.com').replace(/\/+$/, '');

  const hasSeats = Array.isArray(info.seats) && info.seats.length > 0;
  const seatText = hasSeats
    ? `${info.seats.join('、')}${info.zone ? `（${info.zone}）` : ''}`
    : '請自由選擇空位';

  const infoRows = [
    { label: '座位', value: seatText, color: '#8B5B43' },
    { label: '可使用到', value: `今天 ${info.until || ''}` }
  ];

  if (Array.isArray(info.boards) && info.boards.length > 0) {
    const boardSummary = info.boards.map((b) => `${b.name} ×${b.quantity}`).join('、');
    infoRows.push({ label: '智能板', value: `${boardSummary}（已放置於座位桌上）` });
  }

  infoRows.push({ label: '進出方式', value: '期間憑進場 QR 或輸入預約人手機可自由進出' });

  const resolvedIronText = info.iron_text || '店員會在今天下午到店協助熨燙';
  const seatStepLine = hasSeats ? '請對照「我的預約」座位圖入座。' : '請先在店內自由選擇空位入座。';

  const vars = {
    until: info.until || '',
    seat_step_line: seatStepLine,
    iron_text: resolvedIronText
  };

  const tpl = await resolveLineTemplate(
    'self_first_checkin',
    vars,
    client,
    overrideDraft
  );

  if (!force && !overrideDraft && (!tpl.is_enabled || tpl.template_row_disabled)) {
    return { skipped: true, reason: 'template_disabled', tpl };
  }

  const selfGuideBtn = {
    label: '半自助進店注意事項與指南',
    url: `${frontendUrl}/guide/self-service`,
    style: 'primary',
    color: '#7D4226'
  };

  let buttons;
  if (info.booking_ref) {
    let scopedToken = '';
    try {
      scopedToken = signSelfWorkToken(info.booking_ref, info.session_date || new Date());
    } catch {
      scopedToken = '';
    }
    const qs = scopedToken ? `&t=${encodeURIComponent(scopedToken)}` : '';
    const refEnc = encodeURIComponent(info.booking_ref);
    buttons = [
      selfGuideBtn,
      {
        label: tpl.button_label || '打開進場條碼',
        url: `${frontendUrl}/self-work/${refEnc}?tab=pass${qs}`,
        style: 'primary',
        color: '#085E2B'
      },
      {
        label: '選擇作品燙法',
        url: `${frontendUrl}/self-work/${refEnc}?tab=iron${qs}`,
        style: 'primary',
        color: '#8B5B43'
      },
      {
        label: '未完成作品・存版上傳',
        url: `${frontendUrl}/self-work/${refEnc}?tab=storage${qs}`,
        style: 'secondary',
        color: '#EFE6DC'
      }
    ];
  } else {
    buttons = [
      selfGuideBtn,
      {
        label: '查看我的預約',
        url: `${frontendUrl}/history?tab=bookings`,
        style: 'secondary'
      }
    ];
  }

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: tpl.title,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows,
      buttons,
      tagText: tpl.tag_text,
      allowSeatRow: true
    },
    tpl,
    vars,
    client,
    httpsOrigin
  });

  return { skipped: false, tpl, flexMessage: assembled.flexMessage, messages: assembled.messages, warnings: assembled.warnings };
};

/**
 * 報到機首次成功進門推播通知（示意圖 P5）
 */
export const sendSelfServiceFirstCheckinNotification = async (info, user, options = {}) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;

  const built = await buildSelfServiceFirstCheckinFlex(info, options);
  if (built.skipped) return { skipped: true, reason: built.reason };

  return sendLinePushMessage(user.line_user_id, built.messages || [built.flexMessage], {
    isAuto: options.isAuto !== undefined ? options.isAuto : true,
    eventType: 'self_first_checkin',
    userId: user.id || null,
    bookingRef: info.booking_ref || null,
    title: built.tpl.title,
    content: `今天可使用到 ${info.until || ''}`
  });
};

/**
 * Helper to build & send a test preview card for any template_key in templates.js.
 */
export async function sendTemplateTestPreview(
  templateKey,
  user,
  { overrideDraft = null, staffName = '管理員', staffId = null, pushFn = sendLinePushMessage, httpsOrigin = null } = {}
) {
  const def = TEMPLATE_KEY_MAP.get(templateKey);
  if (!def) {
    const err = new Error('找不到此通知範本');
    err.status = 404;
    throw err;
  }

  const frontendUrl = process.env.FRONTEND_URL || 'https://shiguangstudio.com';
  const { SAMPLE_TEMPLATE_VARS } = await import('../services/line/templates.js');
  const vars = { ...SAMPLE_TEMPLATE_VARS, name: user?.name || SAMPLE_TEMPLATE_VARS.name };

  const tpl = await resolveLineTemplate(templateKey, vars, prisma, overrideDraft || null);
  const infoRows = [
    { label: '測試範本', value: def.name },
    { label: '測試對象', value: user?.name || '員工測試帳號' }
  ];

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: `[測試] ${tpl.title}`,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows,
      buttonLabel: tpl.button_label || '前往查看',
      buttonUrl: `${frontendUrl}/history`,
      tagText: tpl.tag_text
    },
    tpl,
    vars,
    client: prisma,
    httpsOrigin
  });

  return pushFn(user.line_user_id, assembled.messages, {
    isAuto: false,
    eventType: 'template_test',
    userId: user.id || null,
    title: `[測試] ${tpl.title}`,
    content: `範本測試（${def.name}）`,
    staffId,
    staffName
  });
}

/**
 * Shared dedup helper for kiosk & manual staff check-in first-checkin notification.
 * Skips sending if LineMessageLog already has a sent or skipped_staff self_first_checkin for this booking_ref.
 */
export const sendSelfServiceFirstCheckinOnce = async (
  db = prisma,
  info = {},
  user = null,
  { notifyFn = sendSelfServiceFirstCheckinNotification } = {}
) => {
  const ref = info?.booking_ref ? String(info.booking_ref) : '';
  if (!ref || !user?.line_user_id || user.line_user_id.startsWith('manual_')) {
    return { skipped: true, reason: 'no_line_or_ref' };
  }

  if (db?.lineMessageLog?.findFirst) {
    try {
      const existing = await db.lineMessageLog.findFirst({
        where: {
          booking_ref: ref,
          event_type: 'self_first_checkin',
          status: { in: ['sent', 'skipped_staff'] }
        },
        select: { id: true, status: true }
      });
      if (existing) {
        return { deduplicated: true, existing_log_id: existing.id };
      }
    } catch (err) {
      console.warn('[lineMessaging] dedup lookup failed:', err.message);
    }
  }

  return notifyFn(info, user);
};
