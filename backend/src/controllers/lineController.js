import fs from 'node:fs/promises';
import prisma from '../prismaClient.js';
import {
  getMessagingToken,
  getChannelSecret,
  verifyLineSignature,
  sendLineReplyMessage,
  sendLinePushMessage,
  downloadLineMessageContent,
  fetchLineUserProfile
} from '../utils/lineMessaging.js';
import {
  resolveSafeMediaPath,
  saveLineMediaBuffer,
  getLineMediaStats,
  purgeExpiredLineMedia
} from '../services/line/mediaRetention.js';
import { resolveLinePublicHttpsOrigin } from '../services/line/publicOrigin.js';
import {
  ASSET_CATEGORIES,
  generatePublicToken,
  isValidPublicToken,
  resolveSafeAssetPath,
  inspectLineImageDataUrl,
  saveLineAssetBuffer,
  deleteLineAssetFile,
  findQuickRepliesReferencingAsset
} from '../services/line/assetService.js';
import { sanitizeGlobalSetting } from '../utils/sanitizeGlobalSetting.js';
import { toTaipeiDateString } from '../../../shared/time.js';

const REPLY_TOKEN_SAFE_WINDOW_MS = 50 * 1000;

function getTaipeiMonthStartUtc(now = new Date()) {
  const ymd = toTaipeiDateString(now);
  const [y, m] = ymd.split('-');
  // 00:00:00+08:00 of the 1st of the month in Taipei
  return new Date(`${y}-${m}-01T00:00:00.000+08:00`);
}

function getTestContentDownloader() {
  if (process.env.NODE_ENV === 'test' && typeof globalThis.__TEST_LINE_DOWNLOAD_FN__ === 'function') {
    return globalThis.__TEST_LINE_DOWNLOAD_FN__;
  }
  return downloadLineMessageContent;
}

function getTestProfileFetcher() {
  if (process.env.NODE_ENV === 'test' && typeof globalThis.__TEST_LINE_PROFILE_FN__ === 'function') {
    return globalThis.__TEST_LINE_PROFILE_FN__;
  }
  return fetchLineUserProfile;
}

function getTestPushFn() {
  if (process.env.NODE_ENV === 'test' && typeof globalThis.__TEST_LINE_PUSH_FN__ === 'function') {
    return globalThis.__TEST_LINE_PUSH_FN__;
  }
  return sendLinePushMessage;
}

function getTestReplyFn() {
  if (process.env.NODE_ENV === 'test' && typeof globalThis.__TEST_LINE_REPLY_FN__ === 'function') {
    return globalThis.__TEST_LINE_REPLY_FN__;
  }
  return sendLineReplyMessage;
}

function buildMessagePreview(messageType, content) {
  if (messageType === 'image') return '[圖片]';
  if (messageType === 'sticker') return '[貼圖]';
  if (messageType === 'follow') return '[加入好友]';
  if (messageType === 'unfollow') return '[封鎖／解除好友]';
  const clean = String(content || `[${messageType}]`).replace(/\s+/g, ' ').trim();
  return clean.slice(0, 120);
}

/**
 * Process parsed LINE webhook events (exported for direct integration testing).
 */
export async function processLineWebhookEvents(events = [], now = new Date()) {
  if (!Array.isArray(events)) return { processed: 0, duplicates: 0 };

  await prisma.globalSetting.upsert({
    where: { id: 1 },
    update: { line_last_webhook_at: now },
    create: { id: 1, line_last_webhook_at: now }
  }).catch(() => {});

  let processed = 0;
  let duplicates = 0;

  for (const evt of events) {
    try {
      const lineUserId = evt?.source?.userId;
      if (!lineUserId || typeof lineUserId !== 'string') continue;

      const eventType = String(evt.type || 'other');
      const replyToken = typeof evt.replyToken === 'string' && evt.replyToken.trim()
        ? evt.replyToken.trim()
        : null;
      const lineMessageId = evt?.message?.id ? String(evt.message.id) : null;

      // Deduplicate by LINE message ID before downloading media or bumping unread_count
      if (lineMessageId) {
        const existingLog = await prisma.lineMessageLog.findUnique({
          where: { line_message_id: lineMessageId },
          select: { id: true }
        });
        if (existingLog) {
          duplicates++;
          continue;
        }
      }

      const linkedUser = await prisma.user.findUnique({
        where: { line_user_id: lineUserId },
        select: { id: true, name: true, line_display_name: true, line_picture_url: true }
      });

      let conv = await prisma.lineConversation.findUnique({
        where: { line_user_id: lineUserId }
      });

      let displayName = conv?.display_name || linkedUser?.line_display_name || linkedUser?.name || null;
      let pictureUrl = conv?.picture_url || linkedUser?.line_picture_url || null;
      if (!displayName) {
        const profile = await getTestProfileFetcher()(lineUserId);
        if (profile?.display_name) displayName = profile.display_name;
        if (profile?.picture_url) pictureUrl = profile.picture_url;
      }

      let messageType = 'other';
      let content = null;
      let mediaMeta = {};
      let bumpUnread = false;
      let isFollowing = conv ? conv.is_following : true;

      if (eventType === 'follow') {
        messageType = 'follow';
        content = '已加入官方帳號好友';
        isFollowing = true;
      } else if (eventType === 'unfollow') {
        messageType = 'unfollow';
        content = '已封鎖或解除官方帳號好友';
        isFollowing = false;
      } else if (eventType === 'message') {
        bumpUnread = true;
        isFollowing = true;
        const msg = evt.message || {};
        const rawType = String(msg.type || 'other');
        if (rawType === 'text') {
          messageType = 'text';
          content = String(msg.text || '');
        } else if (rawType === 'image') {
          messageType = 'image';
          content = '[圖片]';
          if (lineMessageId) {
            try {
              const { buffer, mime } = await getTestContentDownloader()(lineMessageId);
              if (buffer && buffer.length > 0) {
                mediaMeta = await saveLineMediaBuffer(buffer, mime, now);
              }
            } catch (dlErr) {
              console.warn(`[lineWebhook] Image download failed (${lineMessageId}):`, dlErr.message);
              content = '[圖片下載失敗]';
              mediaMeta = { error_message: String(dlErr.message || '圖片下載失敗').slice(0, 300) };
            }
          }
        } else if (rawType === 'sticker') {
          messageType = 'sticker';
          const keywords = Array.isArray(msg.keywords) && msg.keywords.length > 0
            ? `（${msg.keywords.slice(0, 3).join('、')}）`
            : '';
          content = `[貼圖]${keywords}`;
        } else {
          messageType = rawType;
          content = `[${rawType} 訊息]`;
        }
      } else {
        continue;
      }

      const eventTime = evt.timestamp ? new Date(Number(evt.timestamp)) : now;
      const validTime = Number.isNaN(eventTime.getTime()) ? now : eventTime;
      const preview = buildMessagePreview(messageType, content);

      if (!conv) {
        conv = await prisma.lineConversation.create({
          data: {
            line_user_id: lineUserId,
            user_id: linkedUser?.id || null,
            display_name: displayName,
            picture_url: pictureUrl,
            is_following: isFollowing,
            last_message_at: validTime,
            last_message_preview: preview,
            unread_count: bumpUnread ? 1 : 0,
            last_reply_token: replyToken,
            last_reply_token_at: replyToken ? validTime : null
          }
        });
      } else {
        conv = await prisma.lineConversation.update({
          where: { id: conv.id },
          data: {
            ...(linkedUser?.id && !conv.user_id ? { user_id: linkedUser.id } : {}),
            ...(displayName ? { display_name: displayName } : {}),
            ...(pictureUrl ? { picture_url: pictureUrl } : {}),
            is_following: isFollowing,
            last_message_at: validTime,
            last_message_preview: preview,
            ...(bumpUnread ? { unread_count: { increment: 1 } } : {}),
            ...(replyToken ? { last_reply_token: replyToken, last_reply_token_at: validTime } : {})
          }
        });
      }

      try {
        await prisma.lineMessageLog.create({
          data: {
            conversation_id: conv.id,
            line_user_id: lineUserId,
            user_id: linkedUser?.id || conv.user_id || null,
            direction: 'inbound',
            event_type: eventType === 'message' ? `webhook_${messageType}` : `webhook_${eventType}`,
            message_type: messageType,
            title: null,
            content,
            status: 'delivered',
            delivery_mode: null,
            error_message: mediaMeta.error_message || null,
            line_message_id: lineMessageId,
            media_path: mediaMeta.media_path || null,
            media_mime: mediaMeta.media_mime || null,
            media_size: mediaMeta.media_size || null,
            created_at: validTime
          }
        });
        processed++;
      } catch (createErr) {
        if (createErr?.code === 'P2002') {
          duplicates++;
        } else {
          throw createErr;
        }
      }
    } catch (evtErr) {
      console.error('[lineWebhook] Event handling error:', evtErr?.message || evtErr);
    }
  }

  return { processed, duplicates };
}

/**
 * POST /api/line/webhook
 */
export const handleLineWebhook = async (req, res) => {
  const secret = await getChannelSecret();
  const signature = req.get('x-line-signature') || '';
  const rawBody = Buffer.isBuffer(req.body)
    ? req.body
    : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}), 'utf8');

  if (!secret || !verifyLineSignature(rawBody, signature, secret)) {
    return res.status(401).json({ error: 'Invalid LINE webhook signature' });
  }

  let parsed = null;
  try {
    parsed = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'Invalid JSON payload' });
  }

  const events = Array.isArray(parsed?.events) ? parsed.events : [];
  if (process.env.NODE_ENV === 'test') {
    await processLineWebhookEvents(events, new Date());
    return res.status(200).json({ ok: true });
  }

  res.status(200).json({ ok: true });
  setImmediate(() => {
    processLineWebhookEvents(events, new Date()).catch((err) => {
      console.error('[lineWebhook] Async processing error:', err?.message || err);
    });
  });
};

/**
 * GET /api/line/admin/overview
 */
export const getLineOverview = async (req, res) => {
  try {
    const now = new Date();
    const monthStart = getTaipeiMonthStartUtc(now);
    const [globalSetting, token, secret, mediaStats, pushCount, replyCount, failedCount, skippedStaffCount, unreadAgg] =
      await Promise.all([
        prisma.globalSetting.findUnique({ where: { id: 1 } }),
        getMessagingToken(),
        getChannelSecret(),
        getLineMediaStats(prisma),
        prisma.lineMessageLog.count({
          where: {
            direction: 'outbound',
            delivery_mode: 'push',
            status: 'sent',
            created_at: { gte: monthStart }
          }
        }),
        prisma.lineMessageLog.count({
          where: {
            direction: 'outbound',
            delivery_mode: 'reply',
            status: 'sent',
            created_at: { gte: monthStart }
          }
        }),
        prisma.lineMessageLog.count({
          where: {
            direction: 'outbound',
            status: 'failed',
            created_at: { gte: monthStart }
          }
        }),
        prisma.lineMessageLog.count({
          where: {
            direction: 'outbound',
            status: 'skipped_staff',
            created_at: { gte: monthStart }
          }
        }),
        prisma.lineConversation.aggregate({
          _sum: { unread_count: true }
        })
      ]);

    const safeSetting = sanitizeGlobalSetting(globalSetting);
    const forwardedProto = String(req.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
    const proto = forwardedProto || req.protocol || 'http';
    const host = String(req.get('x-forwarded-host') || req.get('host') || 'localhost:3001').split(',')[0].trim();
    let webhookUrl = `${proto}://${host}/api/line/webhook`;
    if (forwardedProto !== 'https') {
      const candidateOriginUrl = [process.env.PUBLIC_SITE_URL, process.env.FRONTEND_URL]
        .map((v) => String(v || '').trim())
        .find((v) => v.toLowerCase().startsWith('https://'));
      if (candidateOriginUrl) {
        try {
          const parsedOrigin = new URL(candidateOriginUrl).origin.replace(/\/+$/, '');
          webhookUrl = `${parsedOrigin}/api/line/webhook`;
        } catch {
          // Keep fallback webhookUrl
        }
      }
    }

    res.json({
      has_token: Boolean(token),
      has_channel_secret: Boolean(secret),
      line_messaging_token_masked: safeSetting?.line_messaging_token_masked || '',
      line_channel_secret_masked: safeSetting?.line_channel_secret_masked || '',
      line_auto_notify_booking: Boolean(globalSetting?.line_auto_notify_booking),
      line_auto_notify_cancel: Boolean(globalSetting?.line_auto_notify_cancel),
      line_skip_staff_auto_notify: globalSetting?.line_skip_staff_auto_notify ?? true,
      line_media_retention_days: globalSetting?.line_media_retention_days ?? 14,
      line_last_webhook_at: globalSetting?.line_last_webhook_at || null,
      webhook_url: webhookUrl,
      unread_total: unreadAgg?._sum?.unread_count || 0,
      monthly_stats: {
        month_start: monthStart.toISOString(),
        push_sent: pushCount,
        reply_sent: replyCount,
        failed: failedCount,
        skipped_staff: skippedStaffCount
      },
      media_stats: mediaStats
    });
  } catch (err) {
    console.error('[lineController] getLineOverview error:', err);
    res.status(500).json({ error: '無法載入 LINE 總覽資料' });
  }
};

/**
 * GET /api/line/admin/conversations
 */
export const listLineConversations = async (req, res) => {
  try {
    const filter = String(req.query.filter || 'all').trim();
    const q = String(req.query.q || '').trim().toLowerCase();

    const where = {};
    if (filter === 'unread') {
      where.unread_count = { gt: 0 };
    }

    const conversations = await prisma.lineConversation.findMany({
      where,
      orderBy: [{ last_message_at: { sort: 'desc', nulls: 'last' } }, { updated_at: 'desc' }],
      take: 100
    });

    const userIds = Array.from(new Set(conversations.map((c) => c.user_id).filter(Boolean)));
    const users = userIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: {
            id: true,
            name: true,
            phone: true,
            line_display_name: true,
            line_picture_url: true,
            is_staff_account: true,
            is_blacklisted: true
          }
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    const nowMs = Date.now();
    let items = conversations.map((c) => {
      const u = c.user_id ? userMap.get(c.user_id) || null : null;
      const replyAgeMs = c.last_reply_token_at ? nowMs - new Date(c.last_reply_token_at).getTime() : Infinity;
      const canFreeReply = Boolean(c.last_reply_token && replyAgeMs <= REPLY_TOKEN_SAFE_WINDOW_MS);
      const replyRemainingSec = canFreeReply
        ? Math.max(0, Math.floor((REPLY_TOKEN_SAFE_WINDOW_MS - replyAgeMs) / 1000))
        : 0;
      return {
        ...c,
        user: u,
        can_free_reply: canFreeReply,
        reply_remaining_seconds: replyRemainingSec
      };
    });

    if (q) {
      items = items.filter((c) => {
        const hay = [
          c.display_name,
          c.line_user_id,
          c.last_message_preview,
          c.user?.name,
          c.user?.phone,
          c.user?.line_display_name
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      });
    }

    res.json({ conversations: items });
  } catch (err) {
    console.error('[lineController] listLineConversations error:', err);
    res.status(500).json({ error: '無法載入對話清單' });
  }
};

/**
 * GET /api/line/admin/conversations/:id/messages
 */
export const getLineConversationMessages = async (req, res) => {
  const convId = Number(req.params.id);
  if (!Number.isInteger(convId) || convId <= 0) {
    return res.status(400).json({ error: '無效的對話 ID' });
  }

  try {
    const conv = await prisma.lineConversation.findUnique({ where: { id: convId } });
    if (!conv) {
      return res.status(404).json({ error: '找不到此對話紀錄' });
    }

    const [messages, user] = await Promise.all([
      prisma.lineMessageLog.findMany({
        where: { conversation_id: convId },
        orderBy: { created_at: 'asc' },
        take: 200
      }),
      conv.user_id
        ? prisma.user.findUnique({
            where: { id: conv.user_id },
            select: {
              id: true,
              name: true,
              phone: true,
              line_display_name: true,
              line_picture_url: true,
              is_staff_account: true,
              is_blacklisted: true,
              notes: true,
              created_at: true
            }
          })
        : prisma.user.findUnique({
            where: { line_user_id: conv.line_user_id },
            select: {
              id: true,
              name: true,
              phone: true,
              line_display_name: true,
              line_picture_url: true,
              is_staff_account: true,
              is_blacklisted: true,
              notes: true,
              created_at: true
            }
          })
    ]);

    let recentBookings = [];
    let recentOrders = [];
    if (user?.id) {
      const [resRows, orderRows] = await Promise.all([
        prisma.reservation.findMany({
          where: { user_id: user.id },
          include: { session: { select: { session_date: true, start_time: true, end_time: true } } },
          orderBy: { created_at: 'desc' },
          take: 20
        }),
        prisma.productOrder.findMany({
          where: { user_id: user.id },
          select: {
            id: true,
            order_ref: true,
            order_status: true,
            payment_status: true,
            total_amount: true,
            created_at: true
          },
          orderBy: { created_at: 'desc' },
          take: 5
        })
      ]);

      const seenRefs = new Set();
      for (const r of resRows) {
        if (seenRefs.has(r.booking_ref)) continue;
        seenRefs.add(r.booking_ref);
        recentBookings.push({
          booking_ref: r.booking_ref,
          date: r.session?.session_date ? toTaipeiDateString(r.session.session_date) : '',
          start_time: r.session?.start_time || '',
          pax: r.pax,
          status: r.status,
          billing_status: r.billing_status,
          is_self_service: Boolean(r.is_self_service)
        });
        if (recentBookings.length >= 5) break;
      }
      recentOrders = orderRows;
    }

    const nowMs = Date.now();
    const replyAgeMs = conv.last_reply_token_at ? nowMs - new Date(conv.last_reply_token_at).getTime() : Infinity;
    const canFreeReply = Boolean(conv.last_reply_token && replyAgeMs <= REPLY_TOKEN_SAFE_WINDOW_MS);
    const replyRemainingSec = canFreeReply
      ? Math.max(0, Math.floor((REPLY_TOKEN_SAFE_WINDOW_MS - replyAgeMs) / 1000))
      : 0;

    res.json({
      conversation: {
        ...conv,
        can_free_reply: canFreeReply,
        reply_remaining_seconds: replyRemainingSec
      },
      user: user || null,
      messages,
      recent_bookings: recentBookings,
      recent_orders: recentOrders
    });
  } catch (err) {
    console.error('[lineController] getLineConversationMessages error:', err);
    res.status(500).json({ error: '無法載入訊息內容' });
  }
};

/**
 * POST /api/line/admin/conversations/:id/read
 */
export const markLineConversationRead = async (req, res) => {
  const convId = Number(req.params.id);
  if (!Number.isInteger(convId) || convId <= 0) {
    return res.status(400).json({ error: '無效的對話 ID' });
  }
  try {
    await prisma.lineConversation.update({
      where: { id: convId },
      data: { unread_count: 0 }
    });
    res.json({ ok: true });
  } catch (err) {
    if (err?.code === 'P2025') {
      return res.status(404).json({ error: '找不到此對話紀錄' });
    }
    console.error('[lineController] markLineConversationRead error:', err);
    res.status(500).json({ error: '標記已讀失敗' });
  }
};

/**
 * POST /api/line/admin/conversations/:id/reply
 * Uses free Reply API when last_reply_token_at is within 50 seconds; falls back to Push API otherwise.
 */
export const replyLineConversation = async (req, res) => {
  const convId = Number(req.params.id);
  if (!Number.isInteger(convId) || convId <= 0) {
    return res.status(400).json({ error: '無效的對話 ID' });
  }

  const content = String(req.body?.content || '').trim();
  if (!content) {
    return res.status(422).json({ error: '回覆內容不可為空白' });
  }
  if (content.length > 2000) {
    return res.status(422).json({ error: '回覆內容不可超過 2000 字' });
  }

  try {
    const conv = await prisma.lineConversation.findUnique({ where: { id: convId } });
    if (!conv) {
      return res.status(404).json({ error: '找不到此對話紀錄' });
    }

    const nowMs = Date.now();
    const tokenAgeMs = conv.last_reply_token_at ? nowMs - new Date(conv.last_reply_token_at).getTime() : Infinity;
    const canTryReply = Boolean(conv.last_reply_token && tokenAgeMs <= REPLY_TOKEN_SAFE_WINDOW_MS);

    const payload = { type: 'text', text: content };
    const meta = {
      isAuto: false,
      eventType: 'admin_reply',
      lineUserId: conv.line_user_id,
      userId: conv.user_id || null,
      conversationId: conv.id,
      content,
      staffId: req.user?.id || null,
      staffName: req.user?.name || '管理員'
    };

    let deliveryMode = 'push';
    let fallbackFromReply = false;

    if (canTryReply) {
      try {
        await getTestReplyFn()(conv.last_reply_token, [payload], {
          ...meta,
          skipLog: false
        });
        deliveryMode = 'reply';
        // Consume replyToken after successful reply (LINE replyTokens are single-use)
        await prisma.lineConversation.update({
          where: { id: conv.id },
          data: {
            last_reply_token: null,
            last_reply_token_at: null,
            unread_count: 0
          }
        }).catch(() => {});
      } catch (replyErr) {
        console.warn('[lineController] Reply API failed, falling back to Push:', replyErr.message);
        fallbackFromReply = true;
        await getTestPushFn()(conv.line_user_id, [payload], meta);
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
      await getTestPushFn()(conv.line_user_id, [payload], meta);
      deliveryMode = 'push';
      await prisma.lineConversation.update({
        where: { id: conv.id },
        data: { unread_count: 0 }
      }).catch(() => {});
    }

    const latestLog = await prisma.lineMessageLog.findFirst({
      where: { conversation_id: conv.id, direction: 'outbound' },
      orderBy: { id: 'desc' }
    });

    res.json({
      ok: true,
      delivery_mode: deliveryMode,
      fallback_from_reply: fallbackFromReply,
      log: latestLog
    });
  } catch (err) {
    console.error('[lineController] replyLineConversation error:', err);
    res.status(err.status || 500).json({ error: err.message || '發送回覆失敗' });
  }
};

/**
 * GET /api/line/admin/logs
 */
export const listLineMessageLogs = async (req, res) => {
  try {
    const direction = String(req.query.direction || '').trim();
    const eventType = String(req.query.event_type || '').trim();
    const status = String(req.query.status || '').trim();
    const q = String(req.query.q || '').trim();
    const startDate = String(req.query.start_date || '').trim();
    const endDate = String(req.query.end_date || '').trim();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 30));

    const where = {};
    if (direction === 'inbound' || direction === 'outbound') where.direction = direction;
    if (eventType) where.event_type = eventType;
    if (['sent', 'delivered', 'failed', 'skipped_staff'].includes(status)) where.status = status;

    if (/^\d{4}-\d{2}-\d{2}$/.test(startDate) || /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      where.created_at = {};
      if (/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
        where.created_at.gte = new Date(`${startDate}T00:00:00.000+08:00`);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
        where.created_at.lte = new Date(`${endDate}T23:59:59.999+08:00`);
      }
    }

    if (q) {
      where.OR = [
        { content: { contains: q, mode: 'insensitive' } },
        { title: { contains: q, mode: 'insensitive' } },
        { booking_ref: { contains: q, mode: 'insensitive' } },
        { line_user_id: { contains: q, mode: 'insensitive' } },
        { staff_name: { contains: q, mode: 'insensitive' } }
      ];
    }

    const [total, logs] = await Promise.all([
      prisma.lineMessageLog.count({ where }),
      prisma.lineMessageLog.findMany({
        where,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit
      })
    ]);

    const userIds = Array.from(new Set(logs.map((l) => l.user_id).filter(Boolean)));
    const users = userIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, name: true, phone: true, line_display_name: true, is_staff_account: true }
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    res.json({
      total,
      page,
      limit,
      logs: logs.map((l) => ({
        ...l,
        user: l.user_id ? userMap.get(l.user_id) || null : null
      }))
    });
  } catch (err) {
    console.error('[lineController] listLineMessageLogs error:', err);
    res.status(500).json({ error: '無法載入發送紀錄' });
  }
};

/**
 * GET /api/line/admin/media/:messageId
 */
export const streamLineMedia = async (req, res) => {
  const idParam = Number(req.params.messageId);
  if (!Number.isInteger(idParam) || idParam <= 0) {
    return res.status(400).json({ error: '無效的訊息 ID' });
  }

  try {
    const log = await prisma.lineMessageLog.findUnique({
      where: { id: idParam },
      select: { id: true, media_path: true, media_mime: true, media_purged_at: true }
    });
    if (!log || !log.media_path) {
      return res.status(404).json({ error: '找不到圖片檔案' });
    }
    if (log.media_purged_at) {
      return res.status(410).json({ error: '圖片已超過保存期限並清理' });
    }

    const absPath = resolveSafeMediaPath(log.media_path);
    if (!absPath) {
      return res.status(403).json({ error: '非法的檔案路徑' });
    }

    const buf = await fs.readFile(absPath).catch((err) => {
      if (err?.code === 'ENOENT') return null;
      throw err;
    });
    if (!buf) {
      return res.status(404).json({ error: '圖片檔案不存在' });
    }

    res.setHeader('Content-Type', log.media_mime || 'image/jpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(buf);
  } catch (err) {
    console.error('[lineController] streamLineMedia error:', err);
    res.status(500).json({ error: '讀取圖片失敗' });
  }
};

/**
 * GET /api/line/public-media/:publicToken
 * Public tokenized media streaming for LINE Messaging API image fetches.
 */
export const streamPublicLineMedia = async (req, res) => {
  const token = String(req.params.publicToken || '').trim();
  if (!isValidPublicToken(token)) {
    return res.status(404).json({ error: '找不到圖片檔案' });
  }

  try {
    const log = await prisma.lineMessageLog.findUnique({
      where: { public_token: token },
      select: { id: true, media_path: true, media_mime: true, media_purged_at: true }
    });
    if (!log || !log.media_path) {
      return res.status(404).json({ error: '找不到圖片檔案' });
    }
    if (log.media_purged_at) {
      return res.status(410).json({ error: '圖片已超過保存期限並清理' });
    }

    const absPath = resolveSafeMediaPath(log.media_path);
    if (!absPath) {
      return res.status(403).json({ error: '非法的檔案路徑' });
    }

    const buf = await fs.readFile(absPath).catch((err) => {
      if (err?.code === 'ENOENT') return null;
      throw err;
    });
    if (!buf) {
      return res.status(404).json({ error: '圖片檔案不存在' });
    }

    res.setHeader('Content-Type', log.media_mime || 'image/jpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buf);
  } catch (err) {
    console.error('[lineController] streamPublicLineMedia error:', err);
    res.status(500).json({ error: '讀取圖片失敗' });
  }
};

/**
 * GET /api/line/assets/:publicToken
 * Public tokenized asset streaming for permanent LINE assets.
 */
export const streamPublicLineAsset = async (req, res) => {
  const token = String(req.params.publicToken || '').trim();
  if (!isValidPublicToken(token)) {
    return res.status(404).json({ error: '找不到素材圖片' });
  }

  try {
    const asset = await prisma.lineAsset.findUnique({
      where: { public_token: token },
      select: { id: true, file_path: true, mime: true }
    });
    if (!asset || !asset.file_path) {
      return res.status(404).json({ error: '找不到素材圖片' });
    }

    const absPath = resolveSafeAssetPath(asset.file_path);
    if (!absPath) {
      return res.status(403).json({ error: '非法的檔案路徑' });
    }

    const buf = await fs.readFile(absPath).catch((err) => {
      if (err?.code === 'ENOENT') return null;
      throw err;
    });
    if (!buf) {
      return res.status(404).json({ error: '素材檔案不存在' });
    }

    res.setHeader('Content-Type', asset.mime || 'image/jpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buf);
  } catch (err) {
    console.error('[lineController] streamPublicLineAsset error:', err);
    res.status(500).json({ error: '讀取素材圖片失敗' });
  }
};

/**
 * GET /api/line/admin/assets
 */
export const listLineAssets = async (req, res) => {
  try {
    const httpsOrigin = resolveLinePublicHttpsOrigin(req);
    const category = String(req.query.category || '').trim();
    const where = category && ASSET_CATEGORIES.has(category) ? { category } : {};
    const assets = await prisma.lineAsset.findMany({
      where,
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }]
    });

    res.json({
      public_https_origin: httpsOrigin,
      assets: assets.map((a) => ({
        ...a,
        preview_url: `/api/line/assets/${a.public_token}`,
        public_url: httpsOrigin ? `${httpsOrigin}/api/line/assets/${a.public_token}` : null
      }))
    });
  } catch (err) {
    console.error('[lineController] listLineAssets error:', err);
    res.status(500).json({ error: '無法載入素材圖庫' });
  }
};

/**
 * POST /api/line/admin/assets
 */
export const createLineAsset = async (req, res) => {
  const title = String(req.body?.title || '').trim();
  if (!title || title.length > 40) {
    return res.status(422).json({ error: '素材標題必須為 1 至 40 字' });
  }
  const rawCategory = String(req.body?.category || 'general').trim();
  const category = ASSET_CATEGORIES.has(rawCategory) ? rawCategory : 'general';

  let parsedImage;
  try {
    parsedImage = inspectLineImageDataUrl(req.body?.image_base64, { maxBytes: 2 * 1024 * 1024 });
  } catch (imgErr) {
    return res.status(imgErr.status || 422).json({ error: imgErr.message });
  }

  let savedFile = null;
  try {
    savedFile = await saveLineAssetBuffer(parsedImage.buffer, parsedImage.mime);
    const publicToken = generatePublicToken();
    const created = await prisma.lineAsset.create({
      data: {
        title,
        category,
        public_token: publicToken,
        file_path: savedFile.file_path,
        mime: savedFile.mime,
        size: savedFile.size,
        created_by: req.user?.name || '管理員'
      }
    });
    const httpsOrigin = resolveLinePublicHttpsOrigin(req);
    res.status(201).json({
      asset: {
        ...created,
        preview_url: `/api/line/assets/${created.public_token}`,
        public_url: httpsOrigin ? `${httpsOrigin}/api/line/assets/${created.public_token}` : null
      }
    });
  } catch (err) {
    if (savedFile?.file_path) {
      await deleteLineAssetFile(savedFile.file_path).catch(() => {});
    }
    console.error('[lineController] createLineAsset error:', err);
    res.status(500).json({ error: '上傳素材失敗' });
  }
};

/**
 * DELETE /api/line/admin/assets/:id
 */
export const deleteLineAsset = async (req, res) => {
  const assetId = Number(req.params.id);
  if (!Number.isInteger(assetId) || assetId <= 0) {
    return res.status(400).json({ error: '無效的素材 ID' });
  }

  try {
    const existing = await prisma.lineAsset.findUnique({ where: { id: assetId } });
    if (!existing) {
      return res.status(404).json({ error: '找不到此素材' });
    }

    const refs = await findQuickRepliesReferencingAsset(prisma, assetId);
    if (refs.length > 0) {
      return res.status(409).json({
        error: `此素材正被快捷回覆引用（${refs.map((r) => r.title).join('、')}），請先解除引用再刪除`,
        referencing_quick_replies: refs
      });
    }

    await prisma.lineAsset.delete({ where: { id: assetId } });
    await deleteLineAssetFile(existing.file_path);
    res.json({ ok: true });
  } catch (err) {
    console.error('[lineController] deleteLineAsset error:', err);
    res.status(500).json({ error: '刪除素材失敗' });
  }
};

/**
 * POST /api/line/admin/media/purge
 */
export const purgeLineMediaHandler = async (req, res) => {
  try {
    const result = await purgeExpiredLineMedia({ now: new Date(), client: prisma });
    const stats = await getLineMediaStats(prisma);
    res.json({
      ok: true,
      ...result,
      media_stats: stats
    });
  } catch (err) {
    console.error('[lineController] purgeLineMediaHandler error:', err);
    res.status(500).json({ error: '清理逾期圖片失敗' });
  }
};
