import axios from 'axios';
import crypto from 'node:crypto';
import prisma from '../prismaClient.js';
import { toTaipeiDateString } from '../../../shared/time.js';
import { signSelfWorkToken } from '../services/selfService/workToken.js';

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
  allowSeatRow = false
}) => {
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
          color: row.color || '#3E332B',
          weight: 'bold',
          flex: 6,
          align: 'end',
          wrap: true
        }
      ]
    }));

  const bubbleContents = {
    type: 'bubble',
    size: 'mega',
    header: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: '#8B5B43',
      paddingAll: '18px',
      spacing: 'xs',
      contents: [
        {
          type: 'box',
          layout: 'horizontal',
          contents: [
            {
              type: 'text',
              text: '拾光製所 SHIGUANG STUDIO',
              size: 'xxs',
              color: '#FAF7F2',
              weight: 'bold'
            },
            ...(tagText
              ? [
                  {
                    type: 'text',
                    text: tagText,
                    size: 'xxs',
                    color: '#FAF7F2',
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
          color: '#FFFFFF',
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
                color: '#E8DEC8',
                wrap: true
              }
            ]
          : [])
      ]
    },
    body: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: '#FAF7F2',
      paddingAll: '18px',
      spacing: 'md',
      contents: [
        ...(bodyText
          ? [
              {
                type: 'text',
                text: bodyText,
                size: 'sm',
                color: '#3E332B',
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
                backgroundColor: '#FFFFFF',
                cornerRadius: '12px',
                paddingAll: '14px',
                spacing: 'sm',
                borderColor: '#E8DEC8',
                borderWidth: '1px',
                contents: safeInfoRows
              }
            ]
          : [])
      ]
    }
  };

  const customButtons = Array.isArray(buttons)
    ? buttons.filter((b) => b && b.label && b.url)
    : [];

  if (customButtons.length > 0 || (buttonLabel && buttonUrl) || (secondaryButtonLabel && secondaryButtonUrl)) {
    const footerButtons = [];
    if (customButtons.length > 0) {
      customButtons.forEach((btn, idx) => {
        footerButtons.push({
          type: 'button',
          style: btn.style || (idx === 0 ? 'primary' : 'secondary'),
          color: btn.color || (idx === 0 ? '#8B5B43' : '#EFE6DC'),
          height: 'sm',
          action: {
            type: 'uri',
            label: btn.label,
            uri: btn.url
          }
        });
      });
    } else {
      if (buttonLabel && buttonUrl) {
        footerButtons.push({
          type: 'button',
          style: 'primary',
          color: '#8B5B43',
          height: 'sm',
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
          color: '#EFE6DC',
          height: 'sm',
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
      backgroundColor: '#FAF7F2',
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
 * Send automated booking confirmation Flex card
 */
export const sendBookingConfirmationNotification = async (reservation, user) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;

  const shortRef = formatBookingRef(reservation.booking_ref);

  const frontendUrl = process.env.FRONTEND_URL || 'https://shiguangstudio.com';
  const historyUrl = `${frontendUrl}/history`;

  const infoRows = [
    { label: '預約單號', value: shortRef },
    { label: '預約日期', value: formatDateStr(reservation.session_date) },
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

  const flexMessage = buildBrandFlexMessage({
    title: '預約成功電子憑證',
    subtitle: '感謝您的預約，我們期待您的蒞臨！',
    bodyText: `親愛的 ${user.name || '貴賓'} 您好：\n您於【拾光製所】的手作時段已預約完成！現場預約保留 15 分鐘，請預留充裕時間前來門市體驗。`,
    infoRows,
    buttonLabel: '查看 / 管理我的預約',
    buttonUrl: historyUrl,
    tagText: '✅ 預約確認'
  });

  return sendLinePushMessage(user.line_user_id, [flexMessage], {
    isAuto: true,
    eventType: 'booking_confirmed',
    userId: user.id || null,
    bookingRef: reservation.booking_ref || null,
    title: '預約成功電子憑證',
    content: `${formatDateStr(reservation.session_date)} ${reservation.time_range || ''}（${reservation.pax} 位）`
  });
};

/**
 * Send automated booking cancellation notification
 */
export const sendBookingCancellationNotification = async (reservation, user, cancelledBy = 'admin') => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;

  const shortRef = formatBookingRef(reservation.booking_ref);

  const frontendUrl = process.env.FRONTEND_URL || 'https://shiguangstudio.com';
  const bookingUrl = `${frontendUrl}/booking`;

  const infoRows = [
    { label: '預約單號', value: shortRef },
    { label: '預約日期', value: formatDateStr(reservation.session_date) },
    { label: '預約時段', value: reservation.time_range || '原時段' },
    { label: '取消來源', value: cancelledBy === 'admin' ? '門市人員取消' : '顧客自行取消' }
  ];

  const flexMessage = buildBrandFlexMessage({
    title: '預約已取消通知',
    subtitle: '您的預約時段已成功取消釋出',
    bodyText: `親愛的 ${user.name || '貴賓'} 您好：\n您原定於【拾光製所】的預約體驗已取消。若需重新預約其他時段，歡迎隨時點擊下方按鈕線上挑選！`,
    infoRows,
    buttonLabel: '前往重新線上預約',
    buttonUrl: bookingUrl,
    tagText: '⚠️ 預約取消'
  });

  return sendLinePushMessage(user.line_user_id, [flexMessage], {
    isAuto: true,
    eventType: 'booking_cancelled',
    userId: user.id || null,
    bookingRef: reservation.booking_ref || null,
    title: '預約已取消通知',
    content: `${formatDateStr(reservation.session_date)} ${reservation.time_range || ''}`
  });
};

/**
 * Send preorder deposit verified notification
 */
export const sendProductOrderDepositVerifiedNotification = async (order, user) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;

  const frontendUrl = process.env.FRONTEND_URL || 'https://shiguangstudio.com';
  const historyUrl = `${frontendUrl}/history?tab=orders`;

  const itemsSummary = (order.items || [])
    .map(i => `${i.product_name_snapshot} x${i.quantity}`)
    .join('、') || '預購商品';

  const infoRows = [
    { label: '預購單號', value: order.order_ref },
    { label: '預購品項', value: itemsSummary },
    { label: '已收訂金', value: `NT$ ${(order.paid_amount || 0).toLocaleString()}`, color: '#2E7D32' },
    { label: '取貨待付尾款', value: `NT$ ${(order.balance_amount || 0).toLocaleString()}`, color: '#8B5B43' }
  ];

  if (order.estimated_arrival) {
    infoRows.push({ label: '預計到貨', value: order.estimated_arrival });
  }

  const flexMessage = buildBrandFlexMessage({
    title: '預購訂金收款成功',
    subtitle: '您的訂金已成功對帳完成！',
    bodyText: `親愛的 ${user.name || '貴賓'} 您好：\n您於【拾光製所】的預購訂單訂金款項已對帳完成！商品抵達門市時我們將第一時間透過 LINE 通知您前來取貨。`,
    infoRows,
    buttonLabel: '查看我的預購訂單',
    buttonUrl: historyUrl,
    tagText: '🎉 款項對帳完成'
  });

  return sendLinePushMessage(user.line_user_id, [flexMessage], {
    isAuto: true,
    eventType: 'shop_deposit_verified',
    userId: user.id || null,
    bookingRef: order.order_ref || null,
    title: '預購訂金收款成功',
    content: `${order.order_ref}：${itemsSummary}`
  });
};

/**
 * Send product arrival notification
 */
export const sendProductArrivalNotification = async (order, user) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;

  const frontendUrl = process.env.FRONTEND_URL || 'https://shiguangstudio.com';
  const historyUrl = `${frontendUrl}/history?tab=orders`;

  let storeHoursText = order?.store_hours_text ? String(order.store_hours_text).trim() : '';
  if (!storeHoursText) {
    try {
      const gs = await prisma.globalSetting.findUnique({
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

  const hoursReminder = storeHoursText
    ? `可於門市營業時間（${storeHoursText}）內`
    : '歡迎於門市營業時間內';

  const flexMessage = buildBrandFlexMessage({
    title: '商品已到貨取件通知',
    subtitle: '您預購的商品已送達門市囉！',
    bodyText: `親愛的 ${user.name || '貴賓'} 您好：\n您預購的拼豆商品已備妥抵達門市！${hoursReminder}攜帶手機至門市櫃檯出示預購單號取貨，如需確認取貨時段可直接在此 LINE 聯繫我們。`,
    infoRows,
    buttonLabel: '查看預購單號與取貨詳情',
    buttonUrl: historyUrl,
    tagText: '🎁 到貨取件通知'
  });

  return sendLinePushMessage(user.line_user_id, [flexMessage], {
    isAuto: true,
    eventType: 'shop_arrival',
    userId: user.id || null,
    bookingRef: order.order_ref || null,
    title: '商品已到貨取件通知',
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
 * 半自助預約（需匯款）：建立後通知請於期限前完成匯款
 */
export const sendSelfServiceTransferPendingNotification = async (info, user) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;
  const frontendUrl = process.env.FRONTEND_URL || 'https://shiguangstudio.com';
  const deadlineDisplay = formatTaipeiDateTimeZh(info.deadline_at);
  const amountText = `NT$ ${(info.amount_due || 0).toLocaleString()}`;

  const flexMessage = buildBrandFlexMessage({
    title: `預約已保留，請在 ${deadlineDisplay} 前完成匯款`,
    subtitle: '完成匯款並回報末五碼後，預約才算正式成立',
    bodyText: `親愛的 ${user.name || '貴賓'} 您好：\n您於【拾光製所】的半自助時段預約已暫時保留，請於 ${deadlineDisplay} 前完成匯款並於頁面回報帳號末五碼；逾時未完成匯款將自動取消。`,
    infoRows: [
      { label: '預約編號', value: formatBookingRef(info.booking_ref) },
      { label: '預約日期', value: toTaipeiDateString(info.session_date) || '指定日期' },
      { label: '預約時段', value: info.time_range || '' },
      { label: '需匯金額', value: amountText, color: '#8B5B43' },
      { label: '付款期限', value: deadlineDisplay, color: '#C65332' }
    ],
    buttonLabel: '查看匯款帳號與回報末五碼',
    buttonUrl: `${frontendUrl}/history?tab=bookings`,
    tagText: '⏳ 半自助預約待付款'
  });

  return sendLinePushMessage(user.line_user_id, [flexMessage], {
    isAuto: true,
    eventType: 'self_prepay_pending',
    userId: user.id || null,
    bookingRef: info.booking_ref || null,
    title: `預約已保留，請在 ${deadlineDisplay} 前完成匯款`,
    content: `${amountText}（期限：${deadlineDisplay}）`
  });
};

/**
 * 半自助預約逾期未付款：系統自動取消通知
 */
export const sendSelfServiceExpiredNotification = async (info, user) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;
  const frontendUrl = process.env.FRONTEND_URL || 'https://shiguangstudio.com';
  const infoRows = [
    { label: '預約編號', value: formatBookingRef(info.booking_ref) },
    { label: '預約日期', value: toTaipeiDateString(info.session_date) || '' },
    { label: '預約時段', value: info.time_range || '' }
  ];
  if (info.pass_restored) {
    infoRows.push({ label: '卡券次數', value: '計次不限時卡的次數已退回', color: '#2E7D32' });
  }

  const flexMessage = buildBrandFlexMessage({
    title: '預約已取消（超過付款期限）',
    subtitle: '逾時未完成匯款，預約名額已釋出',
    bodyText: `親愛的 ${user.name || '貴賓'} 您好：\n您預約的半自助時段因超過付款期限未完成匯款，系統已自動取消。${info.pass_restored ? '\n\n先前扣除的計次不限時卡次數已退回您的帳戶。' : ''}\n如已匯款或有疑問，可直接在此 LINE 回傳轉帳截圖聯絡我們。`,
    infoRows,
    buttonLabel: '前往重新線上預約',
    buttonUrl: `${frontendUrl}/booking`,
    tagText: '⚠️ 預約逾期取消'
  });

  return sendLinePushMessage(user.line_user_id, [flexMessage], {
    isAuto: true,
    eventType: 'self_prepay_expired',
    userId: user.id || null,
    bookingRef: info.booking_ref || null,
    title: '預約已取消（超過付款期限）',
    content: `${toTaipeiDateString(info.session_date) || ''} ${info.time_range || ''}`.trim()
  });
};

/**
 * 半自助預約對帳完成：確認可進場通知
 */
export const sendSelfServiceVerifiedNotification = async (info, user) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;
  const frontendUrl = process.env.FRONTEND_URL || 'https://shiguangstudio.com';

  const flexMessage = buildBrandFlexMessage({
    title: '付款已確認，半自助預約成立',
    subtitle: `當天 ${info.open_at || ''} 起可進場`,
    bodyText: `親愛的 ${user.name || '貴賓'} 您好：\n您的半自助時段款項已核對完成！\n• 進場方式：當天 ${info.open_at || ''} 起打開「我的預約」動態進場 QR 掃碼（每 5 分鐘換新，截圖無效），或在門口報到機輸入預約人手機號碼（同行友人分開抵達亦適用）。\n• 店內自助：色豆請至「拼豆牆」取用並倒回原格；作品完成後請連同底板放至「燙豆區」托盤，旁邊放上座位號碼牌。`,
    infoRows: [
      { label: '預約編號', value: formatBookingRef(info.booking_ref) },
      { label: '預約日期', value: toTaipeiDateString(info.session_date) || '' },
      { label: '預約時段', value: info.time_range || '' },
      { label: '最早進場', value: `${info.open_at || ''} 起`, color: '#2E7D32' }
    ],
    buttonLabel: '查看預約詳情',
    buttonUrl: `${frontendUrl}/history?tab=bookings`,
    tagText: '✅ 付款已確認'
  });

  return sendLinePushMessage(user.line_user_id, [flexMessage], {
    isAuto: true,
    eventType: 'self_prepay_verified',
    userId: user.id || null,
    bookingRef: info.booking_ref || null,
    title: '付款已確認，半自助預約成立',
    content: `當天 ${info.open_at || ''} 起可進場`
  });
};

/**
 * 半自助預約金額不符通知
 */
export const sendSelfServiceMismatchNotification = async (info, user) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;
  const frontendUrl = process.env.FRONTEND_URL || 'https://shiguangstudio.com';

  const flexMessage = buildBrandFlexMessage({
    title: '匯款金額核對異常通知',
    subtitle: '請確認匯款金額或聯繫拾光製所',
    bodyText: `親愛的 ${user.name || '貴賓'} 您好：\n您回報的半自助時段預約款項與應匯金額不符${info.note ? `（說明：${info.note}）` : ''}，請查看預約頁資訊，或可直接在此 LINE 回傳轉帳截圖聯絡我們。`,
    infoRows: [
      { label: '預約編號', value: formatBookingRef(info.booking_ref) },
      { label: '應匯金額', value: `NT$ ${(info.amount_due || 0).toLocaleString()}`, color: '#C65332' },
      ...(info.note ? [{ label: '備註說明', value: info.note }] : [])
    ],
    buttonLabel: '查看我的預約',
    buttonUrl: `${frontendUrl}/history?tab=bookings`,
    tagText: '⚠️ 對帳異常通知'
  });

  return sendLinePushMessage(user.line_user_id, [flexMessage], {
    isAuto: true,
    eventType: 'self_prepay_mismatch',
    userId: user.id || null,
    bookingRef: info.booking_ref || null,
    title: '匯款金額核對異常通知',
    content: info.note || `應匯金額 NT$ ${(info.amount_due || 0).toLocaleString()}`
  });
};

/**
 * 半自助預約催款提醒通知
 */
export const sendSelfServiceRemindNotification = async (info, user) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;
  const frontendUrl = process.env.FRONTEND_URL || 'https://shiguangstudio.com';
  const deadlineDisplay = formatTaipeiDateTimeZh(info.deadline_at);

  const flexMessage = buildBrandFlexMessage({
    title: '半自助預約匯款提醒',
    subtitle: `請於 ${deadlineDisplay} 前完成匯款並回報末五碼`,
    bodyText: `親愛的 ${user.name || '貴賓'} 您好：\n提醒您於【拾光製所】的半自助時段預約尚未完成匯款與末五碼回報，逾時系統將自動取消預約。若已完成匯款或有疑問，可直接在此 LINE 回傳轉帳截圖聯絡我們。`,
    infoRows: [
      { label: '預約編號', value: formatBookingRef(info.booking_ref) },
      { label: '預約日期', value: toTaipeiDateString(info.session_date) || '' },
      { label: '需匯金額', value: `NT$ ${(info.amount_due || 0).toLocaleString()}`, color: '#8B5B43' },
      { label: '付款期限', value: deadlineDisplay, color: '#C65332' }
    ],
    buttonLabel: '前往回報末五碼',
    buttonUrl: `${frontendUrl}/history?tab=bookings`,
    tagText: '🔔 匯款提醒'
  });

  return sendLinePushMessage(user.line_user_id, [flexMessage], {
    isAuto: true,
    eventType: 'self_prepay_remind',
    userId: user.id || null,
    bookingRef: info.booking_ref || null,
    title: '半自助預約匯款提醒',
    content: `請於 ${deadlineDisplay} 前完成匯款並回報末五碼`
  });
};

/**
 * 報到機首次成功進門推播通知（示意圖 P5）
 */
export const sendSelfServiceFirstCheckinNotification = async (info, user) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;
  const frontendUrl = process.env.FRONTEND_URL || 'https://shiguangstudio.com';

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
  const stepLines = [
    `1. ${hasSeats ? '請對照「我的預約」座位圖入座。' : '請先在店內自由選擇空位入座。'}`,
    '2. 自助區拿取傳統板與鑷子；色豆請至「拼豆牆」取用，用完請務必倒回原本相同色號的格子。',
    `3. 作品完成後，請連同底板放至「燙豆區」托盤，旁邊放上您的座位號碼牌（${resolvedIronText}）。`
  ];

  let buttons = null;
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
      {
        label: '打開進場條碼',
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
  }

  const flexMessage = buildBrandFlexMessage({
    title: '報到成功',
    subtitle: `今天可使用到 ${info.until || ''}`,
    bodyText: stepLines.join('\n'),
    infoRows,
    ...(buttons
      ? { buttons }
      : {
          buttonLabel: '查看我的預約',
          buttonUrl: `${frontendUrl}/history?tab=bookings`
        }),
    tagText: '🎉 歡迎進場',
    allowSeatRow: true
  });

  return sendLinePushMessage(user.line_user_id, [flexMessage], {
    isAuto: true,
    eventType: 'self_first_checkin',
    userId: user.id || null,
    bookingRef: info.booking_ref || null,
    title: '報到成功',
    content: `今天可使用到 ${info.until || ''}`
  });
};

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
