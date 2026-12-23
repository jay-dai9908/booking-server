import fs from 'node:fs/promises';
import prisma from '../prismaClient.js';
import {
  getMessagingToken,
  getChannelSecret,
  verifyLineSignature,
  sendLineReplyMessage,
  sendLinePushMessage,
  recordLineOutboundLog,
  downloadLineMessageContent,
  fetchLineUserProfile,
  buildBrandFlexMessage,
  buildBookingConfirmationFlex,
  buildBookingReminderFlex,
  buildSelfServiceTransferPendingFlex,
  buildSelfServiceFirstCheckinFlex,
  sendTemplateTestPreview
} from '../utils/lineMessaging.js';
import {
  resolveAutoReplyForEvent,
  validateAutoReplyRulePayload,
  validateBubblesList,
  validateQuickRepliesList,
  buildMessagesFromBubbles,
  buildStoreLocationBubble,
  buildQuickReplyItems,
  getDefaultAutoReplySeeds,
  BUILTIN_POSTBACK_OPTIONS
} from '../services/line/autoReplyEngine.js';
import {
  CARD_THEME_PRESETS,
  validateCardThemePatch,
  mergeCardTheme
} from '../services/line/cardTheme.js';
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
  findQuickRepliesReferencingAsset,
  findAutoRepliesReferencingAsset,
  findTemplatesReferencingAsset
} from '../services/line/assetService.js';
import {
  TEMPLATE_KEY_MAP,
  TEMPLATE_FIELD_LIMITS,
  getAllLineTemplatesWithState
} from '../services/line/templates.js';
import { previewUpcomingReminders } from '../services/line/reminderService.js';
import { earliestEntry, ironText } from '../../../shared/selfService.js';
import { getDayInfo } from '../services/calendar/dayType.js';
import { ensureKioskSetting } from '../services/selfService/prepayService.js';
import { resolveZoneForSeats } from '../services/kiosk/accessService.js';
import { logSettingChange } from '../services/audit/settingAudit.js';
import { getAdminDeviceInfo } from '../utils/deviceParser.js';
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
  if (messageType === 'postback') {
    const clean = String(content || '[點選按鈕]').replace(/\s+/g, ' ').trim();
    return `[按鈕] ${clean}`.slice(0, 120);
  }
  const clean = String(content || `[${messageType}]`).replace(/\s+/g, ' ').trim();
  return clean.slice(0, 120);
}

/**
 * Process parsed LINE webhook events (exported for direct integration testing).
 */
export async function processLineWebhookEvents(events = [], now = new Date(), options = {}) {
  if (!Array.isArray(events)) return { processed: 0, duplicates: 0 };
  const httpsOrigin = options?.httpsOrigin || resolveLinePublicHttpsOrigin(null);

  await prisma.globalSetting.upsert({
    where: { id: 1 },
    update: { line_last_webhook_at: now },
    create: { id: 1, line_last_webhook_at: now }
  }).catch(() => {});

  const automationSettings = await prisma.globalSetting.findUnique({
    where: { id: 1 },
    select: {
      line_automation_master_enabled: true,
      line_auto_reply_enabled: true,
      line_postback_enabled: true
    }
  }).catch(() => null);
  const masterAutomationOn = automationSettings?.line_automation_master_enabled !== false;
  const autoReplyGateOn = masterAutomationOn && automationSettings?.line_auto_reply_enabled !== false;
  const postbackGateOn = masterAutomationOn && automationSettings?.line_postback_enabled !== false;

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
      let postbackData = '';
      let mediaMeta = {};
      let defaultUnread = false;
      let isFollowing = conv ? conv.is_following : true;

      if (eventType === 'follow') {
        messageType = 'follow';
        content = '已加入官方帳號好友';
        isFollowing = true;
      } else if (eventType === 'unfollow') {
        messageType = 'unfollow';
        content = '已封鎖或解除官方帳號好友';
        isFollowing = false;
      } else if (eventType === 'postback') {
        messageType = 'postback';
        postbackData = String(evt?.postback?.data || '').trim();
        content = postbackData || '[按鈕互動]';
        isFollowing = true;
        defaultUnread = false;
      } else if (eventType === 'message') {
        defaultUnread = true;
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
            unread_count: 0,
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
          continue;
        } else {
          throw createErr;
        }
      }

      // Free Reply auto-reply engine (NEVER falls back to paid Push API)
      let autoHandled = false;
      let shouldBumpUnread = defaultUnread;

      const eligibleAutoReply =
        eventType === 'follow' ||
        (eventType === 'message' && messageType === 'text') ||
        eventType === 'postback';
      const canRunAutoEngine = eventType === 'postback' ? postbackGateOn : autoReplyGateOn;

      if (eligibleAutoReply && canRunAutoEngine) {
        try {
          const autoRes = await resolveAutoReplyForEvent({
            db: prisma,
            eventType,
            text: messageType === 'text' ? content : '',
            postbackData,
            lineUserId,
            user: linkedUser,
            conv,
            httpsOrigin,
            now
          });

          if (autoRes?.matched) {
            if (autoRes.forceUnread) {
              shouldBumpUnread = true;
            }
            if (replyToken && Array.isArray(autoRes.messages) && autoRes.messages.length > 0) {
              await getTestReplyFn()(replyToken, autoRes.messages, {
                skipLog: true,
                lineUserId,
                userId: linkedUser?.id || conv.user_id || null,
                conversationId: conv.id,
                eventType: 'auto_reply'
              });

              autoHandled = true;
              shouldBumpUnread = Boolean(autoRes.forceUnread || autoRes.markUnread);

              await recordLineOutboundLog({
                lineUserId,
                userId: linkedUser?.id || conv.user_id || null,
                conversationId: conv.id,
                eventType: 'auto_reply',
                messageList: autoRes.messages,
                status: 'sent',
                deliveryMode: 'reply',
                meta: {
                  title: autoRes.rule?.name || (autoRes.postback_action ? `互動查詢 ${autoRes.postback_action}` : '自動回覆'),
                  payloadSummaryJson: {
                    source: autoRes.source,
                    rule_id: autoRes.rule?.id || null,
                    rule_name: autoRes.rule?.name || null,
                    postback_action: autoRes.postback_action || null,
                    message_count: autoRes.messages.length
                  }
                }
              });

              await prisma.lineConversation.update({
                where: { id: conv.id },
                data: {
                  last_reply_token: null,
                  last_reply_token_at: null,
                  ...(shouldBumpUnread ? { unread_count: { increment: 1 } } : {})
                }
              }).catch(() => {});

              if (autoRes.rule?.id) {
                await prisma.lineAutoReplyRule.update({
                  where: { id: autoRes.rule.id },
                  data: { hit_count: { increment: 1 }, last_hit_at: now }
                }).catch(() => {});
              }
            }
          }
        } catch (autoErr) {
          console.warn('[lineWebhook] Auto-reply execution failed (preserving unread & replyToken):', autoErr?.message || autoErr);
          autoHandled = false;
        }
      }

      if (!autoHandled && shouldBumpUnread) {
        await prisma.lineConversation.update({
          where: { id: conv.id },
          data: { unread_count: { increment: 1 } }
        }).catch(() => {});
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
  const httpsOrigin = resolveLinePublicHttpsOrigin(req);
  if (process.env.NODE_ENV === 'test') {
    await processLineWebhookEvents(events, new Date(), { httpsOrigin });
    return res.status(200).json({ ok: true });
  }

  res.status(200).json({ ok: true });
  setImmediate(() => {
    processLineWebhookEvents(events, new Date(), { httpsOrigin }).catch((err) => {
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
    const [
      globalSetting,
      token,
      secret,
      mediaStats,
      pushCount,
      replyCount,
      failedCount,
      skippedStaffCount,
      skippedDisabledCount,
      unreadAgg,
      upcomingReminders,
      autoReplyActiveCount,
      activeQuickRepliesCount,
      templatesState
    ] = await Promise.all([
      prisma.globalSetting.findUnique({ where: { id: 1 } }),
      getMessagingToken(),
      getChannelSecret(),
      getLineMediaStats(prisma),
      prisma.lineMessageLog.count({
        where: {
          direction: 'outbound',
          delivery_mode: 'push',
          status: 'sent',
          event_type: { not: 'admin_reply_attachment' },
          created_at: { gte: monthStart }
        }
      }),
      prisma.lineMessageLog.count({
        where: {
          direction: 'outbound',
          delivery_mode: 'reply',
          status: 'sent',
          event_type: { not: 'admin_reply_attachment' },
          created_at: { gte: monthStart }
        }
      }),
      prisma.lineMessageLog.count({
        where: {
          direction: 'outbound',
          status: 'failed',
          event_type: { not: 'admin_reply_attachment' },
          created_at: { gte: monthStart }
        }
      }),
      prisma.lineMessageLog.count({
        where: {
          direction: 'outbound',
          status: 'skipped_staff',
          event_type: { not: 'admin_reply_attachment' },
          created_at: { gte: monthStart }
        }
      }),
      prisma.lineMessageLog.count({
        where: {
          direction: 'outbound',
          status: 'skipped_disabled',
          event_type: { not: 'admin_reply_attachment' },
          created_at: { gte: monthStart }
        }
      }),
      prisma.lineConversation.aggregate({
        _sum: { unread_count: true }
      }),
      previewUpcomingReminders(now, prisma).catch(() => ({ regular: 0, self: 0 })),
      prisma.lineAutoReplyRule.count({ where: { is_active: true } }).catch(() => 0),
      prisma.lineQuickReply.count({ where: { is_active: true } }).catch(() => 0),
      getAllLineTemplatesWithState(prisma).catch(() => [])
    ]);

    const safeSetting = sanitizeGlobalSetting(globalSetting);
    const httpsOrigin = resolveLinePublicHttpsOrigin(req);
    const forwardedProto = String(req.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
    const proto = forwardedProto || req.protocol || 'http';
    const host = String(req.get('x-forwarded-host') || req.get('host') || 'localhost:3001').split(',')[0].trim();
    const webhookUrl =
      forwardedProto === 'https'
        ? `${forwardedProto}://${host}/api/line/webhook`
        : httpsOrigin
          ? `${httpsOrigin}/api/line/webhook`
          : `${proto}://${host}/api/line/webhook`;

    const activeTemplatesCount = templatesState.filter((t) => t.is_enabled).length;
    const totalTemplatesCount = templatesState.length || TEMPLATE_KEY_MAP.size;

    res.json({
      has_token: Boolean(token),
      has_channel_secret: Boolean(secret),
      line_messaging_token_masked: safeSetting?.line_messaging_token_masked || '',
      line_channel_secret_masked: safeSetting?.line_channel_secret_masked || '',
      line_automation_master_enabled: globalSetting?.line_automation_master_enabled ?? true,
      line_auto_push_enabled: globalSetting?.line_auto_push_enabled ?? true,
      line_auto_reply_enabled: globalSetting?.line_auto_reply_enabled ?? true,
      line_postback_enabled: globalSetting?.line_postback_enabled ?? true,
      line_card_theme: mergeCardTheme(globalSetting?.line_card_theme_json),
      line_card_theme_raw: globalSetting?.line_card_theme_json || null,
      card_theme_presets: CARD_THEME_PRESETS,
      line_auto_notify_booking: Boolean(globalSetting?.line_auto_notify_booking),
      line_auto_notify_cancel: Boolean(globalSetting?.line_auto_notify_cancel),
      line_auto_reminder_regular: Boolean(globalSetting?.line_auto_reminder_regular),
      line_auto_reminder_self: Boolean(globalSetting?.line_auto_reminder_self),
      line_skip_staff_auto_notify: globalSetting?.line_skip_staff_auto_notify ?? true,
      line_media_retention_days: globalSetting?.line_media_retention_days ?? 14,
      line_last_webhook_at: globalSetting?.line_last_webhook_at || null,
      store_latitude: globalSetting?.store_latitude ?? null,
      store_longitude: globalSetting?.store_longitude ?? null,
      store_address: globalSetting?.store_address || '',
      store_hours_text: globalSetting?.store_hours_text || '',
      auto_reply_active_count: autoReplyActiveCount,
      active_auto_replies_count: autoReplyActiveCount,
      active_quick_replies_count: activeQuickRepliesCount,
      active_templates_count: activeTemplatesCount,
      total_templates_count: totalTemplatesCount,
      webhook_url: webhookUrl,
      public_https_origin: httpsOrigin,
      upcoming_reminder_counts: upcomingReminders,
      unread_total: unreadAgg?._sum?.unread_count || 0,
      monthly_stats: {
        month_start: monthStart.toISOString(),
        push_sent: pushCount,
        reply_sent: replyCount,
        failed: failedCount,
        skipped_staff: skippedStaffCount,
        skipped_disabled: skippedDisabledCount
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
    if (filter === 'unread' || req.query.unread_only === 'true') {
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

    let matchedUsers = [];
    if (q) {
      const existingConvs = await prisma.lineConversation.findMany({
        select: { line_user_id: true }
      });
      const existingLineIds = existingConvs.map((c) => c.line_user_id).filter(Boolean);
      matchedUsers = await prisma.user.findMany({
        where: {
          merged_into_user_id: null,
          AND: [
            { NOT: { line_user_id: { startsWith: 'manual_' } } },
            ...(existingLineIds.length > 0 ? [{ line_user_id: { notIn: existingLineIds } }] : [])
          ],
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { phone: { contains: q, mode: 'insensitive' } },
            { line_display_name: { contains: q, mode: 'insensitive' } }
          ]
        },
        select: {
          id: true,
          name: true,
          phone: true,
          line_display_name: true,
          line_picture_url: true,
          is_staff_account: true,
          is_blacklisted: true
        },
        orderBy: { id: 'desc' },
        take: 5
      });
    }

    res.json({ conversations: items, matched_users: matchedUsers });
  } catch (err) {
    console.error('[lineController] listLineConversations error:', err);
    res.status(500).json({ error: '無法載入對話清單' });
  }
};

/**
 * POST /api/line/admin/conversations/open
 * Ensure/create a LineConversation for a bound User so staff can open chat proactively.
 */
export const openLineConversationForUser = async (req, res) => {
  const userId = Number(req.body?.user_id);
  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: '無效的會員 ID' });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        phone: true,
        line_user_id: true,
        line_display_name: true,
        line_picture_url: true,
        is_staff_account: true,
        is_blacklisted: true
      }
    });
    if (!user) {
      return res.status(404).json({ error: '找不到此會員' });
    }
    if (!user.line_user_id || user.line_user_id.startsWith('manual_')) {
      return res.status(422).json({ error: '此會員尚未綁定真實 LINE 帳號，無法開啟 LINE 對話' });
    }

    const conv = await prisma.lineConversation.upsert({
      where: { line_user_id: user.line_user_id },
      update: {
        user_id: user.id,
        ...(user.line_display_name ? { display_name: user.line_display_name } : {}),
        ...(user.line_picture_url ? { picture_url: user.line_picture_url } : {})
      },
      create: {
        line_user_id: user.line_user_id,
        user_id: user.id,
        display_name: user.line_display_name || user.name || null,
        picture_url: user.line_picture_url || null,
        is_following: true,
        unread_count: 0
      }
    });

    const nowMs = Date.now();
    const replyAgeMs = conv.last_reply_token_at ? nowMs - new Date(conv.last_reply_token_at).getTime() : Infinity;
    const canFreeReply = Boolean(conv.last_reply_token && replyAgeMs <= REPLY_TOKEN_SAFE_WINDOW_MS);
    const replyRemainingSec = canFreeReply
      ? Math.max(0, Math.floor((REPLY_TOKEN_SAFE_WINDOW_MS - replyAgeMs) / 1000))
      : 0;

    res.json({
      ok: true,
      conversation: {
        ...conv,
        user,
        can_free_reply: canFreeReply,
        reply_remaining_seconds: replyRemainingSec
      }
    });
  } catch (err) {
    console.error('[lineController] openLineConversationForUser error:', err);
    res.status(500).json({ error: '無法開啟此會員的 LINE 對話' });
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
          orderBy: [{ session: { session_date: 'desc' } }, { created_at: 'desc' }],
          take: 60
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

      const grouped = new Map();
      for (const r of resRows) {
        if (!r.booking_ref) continue;
        if (!grouped.has(r.booking_ref)) {
          grouped.set(r.booking_ref, []);
        }
        grouped.get(r.booking_ref).push(r);
      }

      const refs = Array.from(grouped.keys());
      const prepayRows = refs.length > 0
        ? await prisma.bookingPrepay.findMany({
            where: { booking_ref: { in: refs } },
            select: {
              booking_ref: true,
              status: true,
              payment_method_code: true,
              verified_at: true,
              settled_at: true,
              remittance_last5: true,
              deadline_at: true,
              amount_due: true,
              total_amount: true
            }
          }).catch(() => [])
        : [];
      const prepayMap = new Map(prepayRows.map((p) => [p.booking_ref, p]));

      const aggregated = [];
      for (const [ref, rows] of grouped.entries()) {
        const sortedSessions = rows
          .map((r) => r.session)
          .filter(Boolean)
          .sort((a, b) => String(a.start_time || '').localeCompare(String(b.start_time || '')));
        const firstSess = sortedSessions[0] || null;
        const lastSess = sortedSessions[sortedSessions.length - 1] || null;
        const activeRow = rows.find((r) => r.status !== 'cancelled') || rows[0];
        const bp = prepayMap.get(ref) || null;
        const isCheckedIn = rows.some((r) => r.attendance === 'checked_in' || Boolean(r.checked_in_at));
        const checkedInAt = rows.find((r) => r.checked_in_at)?.checked_in_at || null;
        const effectiveStatus = rows.some((r) => r.status === 'confirmed') ? 'confirmed' : activeRow.status;

        aggregated.push({
          booking_ref: ref,
          date: firstSess?.session_date ? toTaipeiDateString(firstSess.session_date) : '',
          start_time: firstSess?.start_time || '',
          end_time: lastSess?.end_time || '',
          session_count: sortedSessions.length || rows.length,
          pax: activeRow.pax,
          status: effectiveStatus,
          attendance: isCheckedIn ? 'checked_in' : (activeRow.attendance || null),
          checked_in_at: checkedInAt,
          is_checked_in: isCheckedIn,
          billing_status: activeRow.billing_status || null,
          is_paid: Boolean(activeRow.is_paid),
          is_self_service: rows.some((r) => Boolean(r.is_self_service)),
          total_amount: activeRow.amount_due ?? activeRow.total_amount ?? bp?.total_amount ?? null,
          notes: activeRow.admin_note || activeRow.customer_note || null,
          created_at: activeRow.created_at,
          prepay: bp
            ? {
                status: bp.status,
                payment_method: bp.payment_method_code || null,
                payment_method_code: bp.payment_method_code || null,
                paid_at: bp.verified_at || bp.settled_at || null,
                transfer_last5: bp.remittance_last5 || null,
                deadline_at: bp.deadline_at || null,
                amount_due: bp.amount_due ?? null,
                total_amount: bp.total_amount ?? null
              }
            : null
        });
      }

      const todayYmd = toTaipeiDateString(new Date());
      const isUpcomingActive = (b) =>
        b.status !== 'cancelled' &&
        b.date >= todayYmd &&
        b.attendance !== 'completed' &&
        b.attendance !== 'no_show';

      const upcomingList = aggregated
        .filter(isUpcomingActive)
        .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.start_time || '').localeCompare(b.start_time || ''));
      const pastOrCancelledList = aggregated
        .filter((b) => !isUpcomingActive(b))
        .sort((a, b) =>
          (b.date || '').localeCompare(a.date || '') ||
          (b.start_time || '').localeCompare(a.start_time || '') ||
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );

      recentBookings = [...upcomingList, ...pastOrCancelledList].slice(0, 8);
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
      recent_orders: recentOrders,
      public_https_origin: resolveLinePublicHttpsOrigin(req)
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
 * POST /api/line/admin/conversations/:id/unread
 */
export const markLineConversationUnread = async (req, res) => {
  const convId = Number(req.params.id);
  if (!Number.isInteger(convId) || convId <= 0) {
    return res.status(400).json({ error: '無效的對話 ID' });
  }
  try {
    const existing = await prisma.lineConversation.findUnique({
      where: { id: convId },
      select: { id: true, unread_count: true }
    });
    if (!existing) {
      return res.status(404).json({ error: '找不到此對話紀錄' });
    }
    const updated = await prisma.lineConversation.update({
      where: { id: convId },
      data: { unread_count: Math.max(1, Number(existing.unread_count || 0)) }
    });
    res.json({ ok: true, unread_count: updated.unread_count });
  } catch (err) {
    console.error('[lineController] markLineConversationUnread error:', err);
    res.status(500).json({ error: '標記未讀失敗' });
  }
};

/**
 * POST /api/line/admin/conversations/read-all
 */
export const markAllLineConversationsRead = async (_req, res) => {
  try {
    const result = await prisma.lineConversation.updateMany({
      where: { unread_count: { gt: 0 } },
      data: { unread_count: 0 }
    });
    res.json({ ok: true, updated_count: result.count || 0 });
  } catch (err) {
    console.error('[lineController] markAllLineConversationsRead error:', err);
    res.status(500).json({ error: '全部標記已讀失敗' });
  }
};

async function dispatchWithReplyOrPush(conv, messageList, meta) {
  const nowMs = Date.now();
  const tokenAgeMs = conv.last_reply_token_at ? nowMs - new Date(conv.last_reply_token_at).getTime() : Infinity;
  const canTryReply = Boolean(conv.last_reply_token && tokenAgeMs <= REPLY_TOKEN_SAFE_WINDOW_MS);

  let deliveryMode = 'push';
  let fallbackFromReply = false;

  if (canTryReply) {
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
      console.warn('[lineController] Reply API failed, falling back to Push:', replyErr.message);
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

function buildQuickReplyFlexMessage(quickReply, { httpsOrigin = null, heroAsset = null, globalTheme = null } = {}) {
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
    buttonLabel: buttonLabel && /^https?:\/\//i.test(buttonUrl) ? buttonLabel : undefined,
    buttonUrl: buttonLabel && /^https?:\/\//i.test(buttonUrl) ? buttonUrl : undefined,
    tagText: tagText || undefined,
    heroUrl: heroAsset && httpsOrigin ? `${httpsOrigin}/api/line/assets/${heroAsset.public_token}` : null,
    theme: globalTheme,
    styleOverride: mj.style || null
  });

  return flexMsg;
}

/**
 * POST /api/line/admin/conversations/:id/reply
 * Supports content, up to 4 temp images (image_base64s), reusable assets (asset_ids), quick_reply_id, or include_location.
 * LINE Messaging API allows at most 5 message bubbles per Reply/Push call.
 */
export const replyLineConversation = async (req, res) => {
  const convId = Number(req.params.id);
  if (!Number.isInteger(convId) || convId <= 0) {
    return res.status(400).json({ error: '無效的對話 ID' });
  }

  const content = String(req.body?.content || '').trim();
  if (content.length > 2000) {
    return res.status(422).json({ error: '回覆內容不可超過 2000 字' });
  }

  const rawImages = Array.isArray(req.body?.image_base64s) ? req.body.image_base64s.filter(Boolean) : [];
  const rawAssetIds = Array.isArray(req.body?.asset_ids)
    ? req.body.asset_ids.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0)
    : [];
  const quickReplyId = req.body?.quick_reply_id != null ? Number(req.body.quick_reply_id) : null;
  const includeLocation = Boolean(req.body?.include_location);

  try {
    const conv = await prisma.lineConversation.findUnique({ where: { id: convId } });
    if (!conv) {
      return res.status(404).json({ error: '找不到此對話紀錄' });
    }

    let quickReply = null;
    if (quickReplyId !== null) {
      if (!Number.isInteger(quickReplyId) || quickReplyId <= 0) {
        return res.status(400).json({ error: '無效的快捷回覆 ID' });
      }
      quickReply = await prisma.lineQuickReply.findUnique({ where: { id: quickReplyId } });
      if (!quickReply) {
        return res.status(404).json({ error: '找不到此快捷回覆' });
      }
    }

    // Parse images first (do not write disk until HTTPS origin & 5-bubble check pass)
    const parsedTempImages = rawImages.map((dataUrl) => inspectLineImageDataUrl(dataUrl, { maxBytes: 2 * 1024 * 1024 }));

    // Resolve asset references (including quickReply if applicable)
    const requestedAssetIds = [...rawAssetIds];
    let qrText = '';
    let qrHeroAssetId = null;
    let qrBubbles = [];
    let qrQuickReplies = null;
    const isQuickReplyFlex = Boolean(quickReply && quickReply.reply_mode === 'flex');
    const isQuickReplyBubbles = Boolean(quickReply && quickReply.reply_mode === 'bubbles');

    if (quickReply) {
      const mj = quickReply.messages_json && typeof quickReply.messages_json === 'object' ? quickReply.messages_json : {};
      if (isQuickReplyFlex) {
        if (mj.hero_asset_id) qrHeroAssetId = Number(mj.hero_asset_id);
      } else if (isQuickReplyBubbles) {
        qrBubbles = Array.isArray(mj.bubbles) ? mj.bubbles : [];
        qrQuickReplies = Array.isArray(mj.quick_replies) ? mj.quick_replies : null;
      } else {
        if (!content && typeof mj.text === 'string' && mj.text.trim()) {
          qrText = mj.text.trim();
        }
        if (Array.isArray(mj.asset_ids) && requestedAssetIds.length === 0) {
          for (const aid of mj.asset_ids) {
            const n = Number(aid);
            if (Number.isInteger(n) && n > 0) requestedAssetIds.push(n);
          }
        }
      }
    }

    const qrBubbleAssetIds = [];
    for (const b of qrBubbles) {
      if (b?.type === 'image' && b.asset_id) qrBubbleAssetIds.push(Number(b.asset_id));
      if (b?.type === 'flex' && b.hero_asset_id) qrBubbleAssetIds.push(Number(b.hero_asset_id));
    }

    const allAssetIdsToLoad = Array.from(
      new Set([...requestedAssetIds, ...(qrHeroAssetId ? [qrHeroAssetId] : []), ...qrBubbleAssetIds].filter((n) => Number.isInteger(n) && n > 0))
    );
    const loadedAssets = allAssetIdsToLoad.length > 0
      ? await prisma.lineAsset.findMany({ where: { id: { in: allAssetIdsToLoad } } })
      : [];
    const assetMap = new Map(loadedAssets.map((a) => [a.id, a]));
    for (const idCheck of allAssetIdsToLoad) {
      if (!assetMap.has(idCheck)) {
        return res.status(404).json({ error: `找不到素材圖片 #${idCheck}` });
      }
    }

    const effectiveText = content || qrText;
    const totalImageBubbles = parsedTempImages.length + requestedAssetIds.length;
    const totalBubbles =
      (effectiveText ? 1 : 0) +
      (isQuickReplyFlex ? 1 : 0) +
      (isQuickReplyBubbles ? qrBubbles.length : 0) +
      totalImageBubbles +
      (includeLocation ? 1 : 0);

    if (totalBubbles === 0) {
      return res.status(422).json({ error: '回覆內容或圖片不可皆為空' });
    }
    if (totalBubbles > 5) {
      return res.status(422).json({ error: `單次最多只能傳送 5 則 LINE 訊息氣泡（目前共 ${totalBubbles} 則）` });
    }

    const needsHttpsImageOrigin = totalImageBubbles > 0 || Boolean(qrHeroAssetId) || qrBubbleAssetIds.length > 0;
    const httpsOrigin = resolveLinePublicHttpsOrigin(req);
    if (needsHttpsImageOrigin && !httpsOrigin) {
      return res.status(422).json({
        error: '發送圖片或含圖卡片需要設定公開 HTTPS 網域（請於伺服器環境變數設定 PUBLIC_SITE_URL=https://...）'
      });
    }

    const globalSetting = await prisma.globalSetting.findUnique({ where: { id: 1 } }).catch(() => null);

    // Persist temp images now that validation passed
    const savedTempImages = [];
    for (const img of parsedTempImages) {
      const saved = await saveLineMediaBuffer(img.buffer, img.mime);
      const token = generatePublicToken();
      savedTempImages.push({
        ...saved,
        public_token: token,
        public_url: `${httpsOrigin}/api/line/public-media/${token}`
      });
    }

    const messageList = [];
    const summaryImages = [];

    if (effectiveText) {
      messageList.push({ type: 'text', text: effectiveText });
    }

    if (isQuickReplyFlex && quickReply) {
      const heroAsset = qrHeroAssetId ? assetMap.get(qrHeroAssetId) : null;
      const flexMsg = buildQuickReplyFlexMessage(quickReply, {
        httpsOrigin,
        heroAsset,
        globalTheme: globalSetting?.line_card_theme_json || null
      });
      messageList.push(flexMsg);
    }

    if (isQuickReplyBubbles && qrBubbles.length > 0) {
      const builtQr = await buildMessagesFromBubbles(qrBubbles, {
        db: prisma,
        globalSetting,
        conv,
        httpsOrigin,
        quickRepliesJson: null,
        maxBubbles: 5
      });
      for (const msgItem of builtQr.messages) {
        messageList.push(msgItem);
      }
      for (const aid of qrBubbleAssetIds) {
        const asset = assetMap.get(aid);
        if (asset) {
          summaryImages.push({
            kind: 'asset',
            asset_id: asset.id,
            title: asset.title,
            public_token: asset.public_token,
            preview_url: `/api/line/assets/${asset.public_token}`
          });
        }
      }
    }

    for (const aid of requestedAssetIds) {
      const asset = assetMap.get(aid);
      const imageUrl = `${httpsOrigin}/api/line/assets/${asset.public_token}`;
      messageList.push({
        type: 'image',
        originalContentUrl: imageUrl,
        previewImageUrl: imageUrl
      });
      summaryImages.push({
        kind: 'asset',
        asset_id: asset.id,
        title: asset.title,
        public_token: asset.public_token,
        preview_url: `/api/line/assets/${asset.public_token}`
      });
    }

    for (const tmp of savedTempImages) {
      messageList.push({
        type: 'image',
        originalContentUrl: tmp.public_url,
        previewImageUrl: tmp.public_url
      });
      summaryImages.push({
        kind: 'temp_media',
        public_token: tmp.public_token,
        preview_url: `/api/line/public-media/${tmp.public_token}`
      });
    }

    let locationSummary = null;
    if (includeLocation) {
      const locRes = buildStoreLocationBubble(globalSetting);
      messageList.push(locRes.message);
      locationSummary = {
        is_location_bubble: locRes.isLocationBubble,
        address: globalSetting?.store_address || ''
      };
    }

    if (messageList.length > 0 && Array.isArray(qrQuickReplies) && qrQuickReplies.length > 0) {
      const qrItems = buildQuickReplyItems(qrQuickReplies, {
        name: conv.display_name || '貴賓',
        store_address: globalSetting?.store_address || '',
        store_phone: globalSetting?.store_phone || ''
      });
      if (qrItems.length > 0) {
        messageList[messageList.length - 1] = {
          ...messageList[messageList.length - 1],
          quickReply: { items: qrItems }
        };
      }
    }

    const summaryPreview = [
      effectiveText,
      isQuickReplyFlex ? `[卡片] ${quickReply.title}` : '',
      isQuickReplyBubbles ? `[多氣泡] ${quickReply.title}` : '',
      summaryImages.length > 0 ? `[圖片×${summaryImages.length}]` : '',
      includeLocation ? '[門市地圖]' : ''
    ].filter(Boolean).join(' ').trim();

    const payloadSummaryJson = {
      text: effectiveText || null,
      images: summaryImages,
      quick_reply: quickReply ? { id: quickReply.id, title: quickReply.title, reply_mode: quickReply.reply_mode } : null,
      flex_title: isQuickReplyFlex ? (quickReply.messages_json?.title || quickReply.title) : null,
      include_location: includeLocation,
      location: locationSummary,
      bubble_count: messageList.length
    };

    const meta = {
      isAuto: false,
      eventType: quickReply ? 'quick_reply' : 'admin_reply',
      messageType: messageList.length > 1 ? messageList[0].type : (messageList[0]?.type || 'text'),
      lineUserId: conv.line_user_id,
      userId: conv.user_id || null,
      conversationId: conv.id,
      title: isQuickReplyFlex ? (quickReply.messages_json?.title || quickReply.title) : null,
      content: summaryPreview || '[多媒體回覆]',
      payloadSummaryJson,
      staffId: req.user?.id || null,
      staffName: req.user?.name || '管理員'
    };

    // Persist ALL temp image attachment rows BEFORE LINE API dispatch so LINE never gets 404 when fetching public-media/:token
    const attachmentLogIds = [];
    for (const tmp of savedTempImages) {
      const attRow = await prisma.lineMessageLog.create({
        data: {
          conversation_id: null,
          line_user_id: conv.line_user_id,
          user_id: conv.user_id || null,
          direction: 'outbound',
          event_type: 'admin_reply_attachment',
          message_type: 'image',
          content: '[附加圖片]',
          status: 'pending',
          delivery_mode: null,
          media_path: tmp.media_path,
          media_mime: tmp.media_mime,
          media_size: tmp.media_size,
          public_token: tmp.public_token
        },
        select: { id: true }
      });
      attachmentLogIds.push(attRow.id);
    }

    let dispatchResult;
    try {
      dispatchResult = await dispatchWithReplyOrPush(conv, messageList, meta);
      if (attachmentLogIds.length > 0) {
        await prisma.lineMessageLog.updateMany({
          where: { id: { in: attachmentLogIds } },
          data: { status: 'sent' }
        });
      }
    } catch (dispatchErr) {
      if (attachmentLogIds.length > 0) {
        await prisma.lineMessageLog.updateMany({
          where: { id: { in: attachmentLogIds } },
          data: { status: 'failed' }
        }).catch(() => {});
      }
      throw dispatchErr;
    }

    const latestLog = await prisma.lineMessageLog.findFirst({
      where: { conversation_id: conv.id, direction: 'outbound' },
      orderBy: { id: 'desc' }
    });

    res.json({
      ok: true,
      delivery_mode: dispatchResult.deliveryMode,
      fallback_from_reply: dispatchResult.fallbackFromReply,
      log: latestLog
    });
  } catch (err) {
    console.error('[lineController] replyLineConversation error:', err);
    res.status(err.status || 500).json({ error: err.message || '發送回覆失敗' });
  }
};

/**
 * POST /api/line/admin/conversations/:id/send-booking-card
 * Manually resend booking confirmation card or half-self-service 3-button check-in card.
 */
export const sendBookingCardToConversation = async (req, res) => {
  const convId = Number(req.params.id);
  if (!Number.isInteger(convId) || convId <= 0) {
    return res.status(400).json({ error: '無效的對話 ID' });
  }

  const bookingRef = String(req.body?.booking_ref || '').trim();
  const cardType = String(req.body?.card_type || '').trim();
  if (!bookingRef || !['confirm', 'self_checkin', 'reminder_1d', 'prepay'].includes(cardType)) {
    return res.status(422).json({ error: '請提供有效的 booking_ref 與 card_type（confirm、self_checkin、reminder_1d 或 prepay）' });
  }

  try {
    const conv = await prisma.lineConversation.findUnique({ where: { id: convId } });
    if (!conv) {
      return res.status(404).json({ error: '找不到此對話紀錄' });
    }

    const rows = await prisma.reservation.findMany({
      where: { booking_ref: bookingRef },
      include: {
        session: true,
        user: { select: { id: true, name: true, line_user_id: true } }
      }
    });
    if (rows.length === 0) {
      return res.status(404).json({ error: '找不到此預約單號' });
    }

    const sortedSess = rows.map((r) => r.session).filter(Boolean).sort((a, b) => a.start_time.localeCompare(b.start_time));
    const firstRes = rows[0];
    const targetUser = firstRes.user || { id: conv.user_id || null, name: conv.display_name || '貴賓', line_user_id: conv.line_user_id };
    const timeRange = sortedSess.length > 0 ? `${sortedSess[0].start_time}-${sortedSess[sortedSess.length - 1].end_time}` : '';
    const dateYmd = sortedSess[0]?.session_date ? toTaipeiDateString(sortedSess[0].session_date) : '';
    const isAllCancelled = rows.every((r) => r.status === 'cancelled');
    const isSelf = rows.some((r) => Boolean(r.is_self_service));

    let outgoingMessages = [];
    let cardTitle = '';
    let contentSummary = '';
    const httpsOrigin = resolveLinePublicHttpsOrigin(req);

    if (cardType === 'self_checkin') {
      const [kioskSetting, dailySetting, equips] = await Promise.all([
        ensureKioskSetting(prisma),
        dateYmd
          ? prisma.dailySetting.findUnique({ where: { date: new Date(`${dateYmd}T00:00:00.000Z`) } }).catch(() => null)
          : null,
        prisma.bookingEquipment.findMany({
          where: { booking_ref: bookingRef },
          select: { equipment_id: true, equipment_name_snapshot: true, quantity: true }
        })
      ]);

      const boardsByName = new Map();
      for (const eq of equips) {
        if (!eq || eq.equipment_id === 'bring_own') continue;
        const label = eq.equipment_name_snapshot || eq.equipment_id;
        boardsByName.set(label, (boardsByName.get(label) || 0) + (Number(eq.quantity) || 1));
      }
      const boards = Array.from(boardsByName.entries()).map(([name, quantity]) => ({ name, quantity }));
      const seats = Array.isArray(firstRes.assigned_seats) ? firstRes.assigned_seats : [];
      const zone = dateYmd ? await resolveZoneForSeats(prisma, new Date(`${dateYmd}T00:00:00.000Z`), seats) : '';
      const until = sortedSess[sortedSess.length - 1]?.end_time || '';
      const openAt = sortedSess[0] ? earliestEntry(sortedSess[0].start_time, kioskSetting?.early_minutes ?? 30) : '';
      const ironStr = dateYmd
        ? ironText({
            iron_mode: dailySetting?.iron_mode || 'today',
            iron_date: dailySetting?.iron_date,
            iron_time: dailySetting?.iron_time || null,
            date: dateYmd,
            today: toTaipeiDateString(new Date())
          })
        : '店員會在今天下午到店協助熨燙';

      const built = await buildSelfServiceFirstCheckinFlex(
        {
          booking_ref: bookingRef,
          session_date: dateYmd,
          seats,
          zone,
          open_at: openAt,
          until,
          iron_text: ironStr,
          boards
        },
        { force: true, httpsOrigin }
      );
      outgoingMessages = built.messages || [built.flexMessage];
      cardTitle = built.tpl.title;
      contentSummary = `半自助進場卡片（${bookingRef}）`;
    } else if (cardType === 'reminder_1d') {
      if (isAllCancelled) {
        return res.status(422).json({ error: '已取消的預約無法補發 24h 提醒卡片' });
      }
      const [globalSetting, kioskSetting, dailySetting] = await Promise.all([
        prisma.globalSetting.findUnique({
          where: { id: 1 },
          select: { store_address: true, store_hours_text: true }
        }).catch(() => null),
        ensureKioskSetting(prisma),
        isSelf && dateYmd
          ? prisma.dailySetting.findUnique({ where: { date: new Date(`${dateYmd}T00:00:00.000Z`) } }).catch(() => null)
          : null
      ]);

      const openAt = sortedSess[0] ? earliestEntry(sortedSess[0].start_time, kioskSetting?.early_minutes ?? 30) : '';
      const ironStr = isSelf && dateYmd
        ? ironText({
            iron_mode: dailySetting?.iron_mode || 'today',
            iron_date: dailySetting?.iron_date,
            iron_time: dailySetting?.iron_time || null,
            date: dateYmd,
            today: toTaipeiDateString(new Date())
          })
        : '';

      const built = await buildBookingReminderFlex(
        {
          booking_ref: bookingRef,
          is_self_service: isSelf,
          session_date: sortedSess[0]?.session_date || dateYmd,
          time_range: timeRange,
          pax: firstRes.pax || 1,
          open_at: openAt,
          iron_text: ironStr,
          store_address: globalSetting?.store_address || '',
          store_hours_text: globalSetting?.store_hours_text || ''
        },
        targetUser,
        { client: prisma, force: true, httpsOrigin }
      );
      outgoingMessages = built.messages || [built.flexMessage];
      cardTitle = built.tpl.title;
      contentSummary = `24h 進場提醒卡片（${bookingRef}）`;
    } else if (cardType === 'prepay') {
      const prepay = await prisma.bookingPrepay.findUnique({ where: { booking_ref: bookingRef } });
      if (isAllCancelled || !isSelf || !prepay || !['pending_payment', 'reported_pending_verify', 'mismatch'].includes(prepay.status)) {
        return res.status(422).json({ error: '此預約目前沒有待付款或需補匯的半自助預付紀錄' });
      }
      const built = await buildSelfServiceTransferPendingFlex(
        {
          booking_ref: bookingRef,
          session_date: sortedSess[0]?.session_date || dateYmd,
          time_range: timeRange,
          amount_due: prepay.amount_due,
          deadline_at: prepay.deadline_at
        },
        targetUser,
        { client: prisma, force: true, httpsOrigin }
      );
      outgoingMessages = built.messages || [built.flexMessage];
      cardTitle = built.tpl.title;
      contentSummary = `匯款通知卡片（${bookingRef}）`;
    } else {
      const equips = await prisma.bookingEquipment.findMany({
        where: { booking_ref: bookingRef },
        select: { equipment_id: true, equipment_name_snapshot: true, quantity: true }
      });
      const qtyByName = new Map();
      for (const eq of equips) {
        if (!eq || eq.equipment_id === 'bring_own') continue;
        const label = eq.equipment_name_snapshot || eq.equipment_id;
        qtyByName.set(label, (qtyByName.get(label) || 0) + (Number(eq.quantity) || 1));
      }
      const equipmentSummary = Array.from(qtyByName.entries()).map(([n, q]) => `${n}×${q}`).join(' + ');

      const built = await buildBookingConfirmationFlex(
        {
          booking_ref: bookingRef,
          session_date: sortedSess[0]?.session_date,
          time_range: timeRange,
          pax: firstRes.pax,
          equipment_summary: equipmentSummary,
          total_amount: firstRes.total_amount
        },
        targetUser,
        { force: true, httpsOrigin }
      );
      outgoingMessages = built.messages || [built.flexMessage];
      cardTitle = built.tpl.title;
      contentSummary = `重送預約憑證（${bookingRef}）`;
    }

    const meta = {
      isAuto: false,
      eventType: 'manual_booking_card',
      messageType: 'flex',
      lineUserId: conv.line_user_id,
      userId: conv.user_id || targetUser?.id || null,
      conversationId: conv.id,
      bookingRef,
      title: cardTitle,
      content: contentSummary,
      payloadSummaryJson: {
        text: null,
        images: [],
        flex_title: cardTitle,
        booking_ref: bookingRef,
        card_type: cardType
      },
      staffId: req.user?.id || null,
      staffName: req.user?.name || '管理員'
    };

    const dispatchResult = await dispatchWithReplyOrPush(conv, outgoingMessages, meta);
    const latestLog = await prisma.lineMessageLog.findFirst({
      where: { conversation_id: conv.id, direction: 'outbound' },
      orderBy: { id: 'desc' }
    });

    res.json({
      ok: true,
      delivery_mode: dispatchResult.deliveryMode,
      fallback_from_reply: dispatchResult.fallbackFromReply,
      log: latestLog
    });
  } catch (err) {
    console.error('[lineController] sendBookingCardToConversation error:', err);
    res.status(err.status || 500).json({ error: err.message || '發送卡片失敗' });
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

    const where = {
      event_type: eventType || { not: 'admin_reply_attachment' }
    };
    if (direction === 'inbound' || direction === 'outbound') where.direction = direction;
    if (['sent', 'delivered', 'failed', 'skipped_staff', 'skipped_disabled'].includes(status)) where.status = status;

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

    const [qrRefs, autoReplyRefs, templateRefs] = await Promise.all([
      findQuickRepliesReferencingAsset(prisma, assetId),
      findAutoRepliesReferencingAsset(prisma, assetId),
      findTemplatesReferencingAsset(prisma, assetId)
    ]);
    if (qrRefs.length > 0 || autoReplyRefs.length > 0 || templateRefs.length > 0) {
      const parts = [];
      if (qrRefs.length > 0) parts.push(`快捷回覆（${qrRefs.map((r) => r.title).join('、')}）`);
      if (autoReplyRefs.length > 0) parts.push(`自動回覆規則（${autoReplyRefs.map((r) => r.name).join('、')}）`);
      if (templateRefs.length > 0) parts.push(`通知範本（${templateRefs.map((r) => r.name).join('、')}）`);
      return res.status(409).json({
        error: `此素材正被 ${parts.join('及')} 引用，請先解除引用再刪除`,
        referencing_quick_replies: qrRefs,
        referencing_auto_replies: autoReplyRefs,
        referencing_templates: templateRefs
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
 * GET /api/line/admin/templates
 */
export const listLineTemplates = async (_req, res) => {
  try {
    const [templates, staffRecipients] = await Promise.all([
      getAllLineTemplatesWithState(prisma),
      prisma.user.findMany({
        where: {
          is_staff_account: true,
          NOT: { line_user_id: { startsWith: 'manual_' } }
        },
        select: { id: true, name: true, phone: true, line_display_name: true, line_user_id: true },
        orderBy: { id: 'asc' },
        take: 30
      })
    ]);
    res.json({ templates, staff_test_recipients: staffRecipients });
  } catch (err) {
    console.error('[lineController] listLineTemplates error:', err);
    res.status(500).json({ error: '無法載入 LINE 通知範本' });
  }
};

/**
 * PUT /api/line/admin/templates/:key
 */
export const updateLineTemplate = async (req, res) => {
  const key = String(req.params.key || '').trim();
  const def = TEMPLATE_KEY_MAP.get(key);
  if (!def) {
    return res.status(404).json({ error: '找不到此通知範本' });
  }

  const pickOptionalText = (field, label) => {
    if (req.body?.[field] === undefined) return undefined;
    const raw = req.body[field];
    if (raw === null) return null;
    const clean = String(raw).trim();
    if (!clean) return null;
    const maxLen = TEMPLATE_FIELD_LIMITS[field];
    if (maxLen && clean.length > maxLen) {
      const err = new Error(`${label}不可超過 ${maxLen} 字`);
      err.status = 422;
      throw err;
    }
    return clean;
  };

  let titleVal;
  let subtitleVal;
  let bodyVal;
  let tagVal;
  let buttonVal;
  let heroAssetIdVal;
  let styleJsonVal;
  let extraBubblesVal;
  let quickRepliesVal;
  try {
    titleVal = pickOptionalText('title', '主標題');
    subtitleVal = pickOptionalText('subtitle', '副標題');
    bodyVal = pickOptionalText('body_text', '內文');
    tagVal = pickOptionalText('tag_text', '頂部標籤');
    buttonVal = pickOptionalText('button_label', '按鈕文字');

    if (req.body?.hero_asset_id !== undefined) {
      if (req.body.hero_asset_id === null || req.body.hero_asset_id === '') {
        heroAssetIdVal = null;
      } else {
        const parsedId = Number(req.body.hero_asset_id);
        if (!Number.isInteger(parsedId) || parsedId <= 0) {
          const err = new Error('封面素材 ID 無效');
          err.status = 422;
          throw err;
        }
        const exists = await prisma.lineAsset.findUnique({ where: { id: parsedId }, select: { id: true } });
        if (!exists) {
          const err = new Error(`找不到素材圖片 #${parsedId}`);
          err.status = 404;
          throw err;
        }
        heroAssetIdVal = parsedId;
      }
    }

    if (req.body?.style_json !== undefined) {
      styleJsonVal = validateCardThemePatch(req.body.style_json, {
        allowNull: true,
        fieldName: 'style_json'
      });
    }

    if (req.body?.extra_bubbles_json !== undefined) {
      const cleanExtras = await validateBubblesList(req.body.extra_bubbles_json, {
        db: prisma,
        minBubbles: 0,
        maxBubbles: 4,
        allowEmpty: true
      });
      extraBubblesVal = cleanExtras.length > 0 ? cleanExtras : null;
    }

    if (req.body?.quick_replies_json !== undefined) {
      quickRepliesVal = validateQuickRepliesList(req.body.quick_replies_json);
    }
  } catch (valErr) {
    return res.status(valErr.status || 422).json({
      error: valErr.message,
      ...(valErr.field ? { field: valErr.field } : {})
    });
  }

  const hasEnabled = req.body?.is_enabled !== undefined;
  const nextEnabled = hasEnabled ? Boolean(req.body.is_enabled) : undefined;
  const staffName = req.user?.name || '管理員';
  const deviceInfo = getAdminDeviceInfo(req);

  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.lineMessageTemplate.findUnique({ where: { template_key: key } });
      await tx.lineMessageTemplate.upsert({
        where: { template_key: key },
        update: {
          ...(hasEnabled ? { is_enabled: nextEnabled } : {}),
          ...(titleVal !== undefined ? { title: titleVal } : {}),
          ...(subtitleVal !== undefined ? { subtitle: subtitleVal } : {}),
          ...(bodyVal !== undefined ? { body_text: bodyVal } : {}),
          ...(tagVal !== undefined ? { tag_text: tagVal } : {}),
          ...(buttonVal !== undefined ? { button_label: buttonVal } : {}),
          ...(heroAssetIdVal !== undefined ? { hero_asset_id: heroAssetIdVal } : {}),
          ...(styleJsonVal !== undefined ? { style_json: styleJsonVal } : {}),
          ...(extraBubblesVal !== undefined ? { extra_bubbles_json: extraBubblesVal } : {}),
          ...(quickRepliesVal !== undefined ? { quick_replies_json: quickRepliesVal } : {}),
          updated_by: staffName
        },
        create: {
          template_key: key,
          category: def.category,
          is_enabled: hasEnabled ? nextEnabled : def.default_enabled,
          title: titleVal ?? null,
          subtitle: subtitleVal ?? null,
          body_text: bodyVal ?? null,
          tag_text: tagVal ?? null,
          button_label: buttonVal ?? null,
          hero_asset_id: heroAssetIdVal ?? null,
          style_json: styleJsonVal ?? null,
          extra_bubbles_json: extraBubblesVal ?? null,
          quick_replies_json: quickRepliesVal ?? null,
          updated_by: staffName
        }
      });

      if (hasEnabled && def.global_switch) {
        const prevGs = await tx.globalSetting.findUnique({
          where: { id: 1 },
          select: { [def.global_switch]: true }
        });
        await tx.globalSetting.upsert({
          where: { id: 1 },
          update: { [def.global_switch]: nextEnabled },
          create: { id: 1, [def.global_switch]: nextEnabled }
        });
        await logSettingChange(tx, {
          before: prevGs || {},
          after: { [def.global_switch]: nextEnabled },
          staff: {
            id: req.user?.id || null,
            name: staffName,
            device_id: deviceInfo?.device_id || null,
            device_label: deviceInfo?.device_label || '後台'
          },
          scope: 'global'
        });
      } else if (
        !existing ||
        titleVal !== undefined ||
        subtitleVal !== undefined ||
        bodyVal !== undefined ||
        tagVal !== undefined ||
        buttonVal !== undefined ||
        heroAssetIdVal !== undefined ||
        styleJsonVal !== undefined ||
        extraBubblesVal !== undefined ||
        quickRepliesVal !== undefined
      ) {
        await logSettingChange(tx, {
          before: existing ? { template_key: key, is_enabled: existing.is_enabled } : {},
          after: { template_key: key, is_enabled: hasEnabled ? nextEnabled : (existing?.is_enabled ?? def.default_enabled) },
          staff: {
            id: req.user?.id || null,
            name: staffName,
            device_id: deviceInfo?.device_id || null,
            device_label: deviceInfo?.device_label || '後台'
          },
          scope: 'line_template',
          summaryPrefix: `更新 LINE 範本「${def.name}」：`
        });
      }
    });

    const templates = await getAllLineTemplatesWithState(prisma);
    const updated = templates.find((t) => t.template_key === key);
    res.json({ ok: true, template: updated, templates });
  } catch (err) {
    console.error('[lineController] updateLineTemplate error:', err);
    res.status(500).json({ error: '儲存 LINE 範本失敗' });
  }
};

/**
 * POST /api/line/admin/templates/:key/reset
 */
export const resetLineTemplate = async (req, res) => {
  const key = String(req.params.key || '').trim();
  const def = TEMPLATE_KEY_MAP.get(key);
  if (!def) {
    return res.status(404).json({ error: '找不到此通知範本' });
  }
  try {
    await prisma.lineMessageTemplate.deleteMany({ where: { template_key: key } });
    const templates = await getAllLineTemplatesWithState(prisma);
    const template = templates.find((t) => t.template_key === key);
    res.json({ ok: true, template, templates });
  } catch (err) {
    console.error('[lineController] resetLineTemplate error:', err);
    res.status(500).json({ error: '還原預設範本失敗' });
  }
};

/**
 * POST /api/line/admin/templates/:key/test
 */
export const testLineTemplate = async (req, res) => {
  const key = String(req.params.key || '').trim();
  if (!TEMPLATE_KEY_MAP.get(key)) {
    return res.status(404).json({ error: '找不到此通知範本' });
  }
  const userId = Number(req.body?.user_id);
  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(422).json({ error: '請選擇一位已綁定 LINE 的員工帳號作為測試接收人' });
  }

  try {
    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, line_user_id: true, is_staff_account: true }
    });
    if (!targetUser || !targetUser.is_staff_account) {
      return res.status(422).json({ error: '僅能寄送範本測試卡片給已標記「員工／測試帳號」的會員' });
    }
    if (!targetUser.line_user_id || targetUser.line_user_id.startsWith('manual_')) {
      return res.status(422).json({ error: '此員工帳號尚未綁定真實 LINE 帳號' });
    }

    await sendTemplateTestPreview(key, targetUser, {
      overrideDraft: req.body?.draft_override || null,
      staffId: req.user?.id || null,
      staffName: req.user?.name || '管理員',
      pushFn: getTestPushFn(),
      httpsOrigin: resolveLinePublicHttpsOrigin(req)
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('[lineController] testLineTemplate error:', err);
    res.status(err.status || 500).json({ error: err.message || '發送範本測試失敗' });
  }
};

function normalizeShortcut(raw) {
  if (raw == null) return null;
  const s = String(raw).trim().replace(/^\/+/, '');
  if (!s) return null;
  return `/${s.toLowerCase()}`.slice(0, 30);
}

async function validateQuickReplyPayload(body) {
  const title = String(body?.title || '').trim();
  if (!title || title.length > 40) {
    const err = new Error('快捷回覆標題必須為 1 至 40 字');
    err.status = 422;
    throw err;
  }
  const shortcut = normalizeShortcut(body?.shortcut);
  const category = String(body?.category || 'general').trim().slice(0, 30) || 'general';
  const rawMode = String(body?.reply_mode || 'messages').trim();
  const replyMode = ['flex', 'bubbles', 'messages'].includes(rawMode) ? rawMode : 'messages';
  const sortOrder = Number.isInteger(Number(body?.sort_order)) ? Number(body.sort_order) : 0;
  const isActive = body?.is_active !== false;
  const mjRaw = body?.messages_json && typeof body.messages_json === 'object' ? body.messages_json : {};

  let messagesJson;
  if (replyMode === 'bubbles') {
    const cleanBubbles = await validateBubblesList(mjRaw.bubbles, {
      db: prisma,
      minBubbles: 1,
      maxBubbles: 5,
      allowEmpty: false
    });
    const cleanQuickReplies = validateQuickRepliesList(mjRaw.quick_replies);
    messagesJson = {
      bubbles: cleanBubbles,
      quick_replies: cleanQuickReplies
    };
  } else if (replyMode === 'flex') {
    const flexTitle = String(mjRaw.title || '').trim();
    if (!flexTitle || flexTitle.length > 100) {
      const err = new Error('卡片主標題必須為 1 至 100 字');
      err.status = 422;
      throw err;
    }
    const heroAssetId = mjRaw.hero_asset_id != null && mjRaw.hero_asset_id !== '' ? Number(mjRaw.hero_asset_id) : null;
    if (heroAssetId !== null) {
      const exists = await prisma.lineAsset.findUnique({ where: { id: heroAssetId }, select: { id: true } });
      if (!exists) {
        const err = new Error(`找不到素材圖片 #${heroAssetId}`);
        err.status = 404;
        throw err;
      }
    }
    const buttonLabel = String(mjRaw.button_label || '').trim().slice(0, 20);
    const buttonUrl = String(mjRaw.button_url || '').trim();
    if (buttonUrl && !/^https?:\/\//i.test(buttonUrl)) {
      const err = new Error('按鈕網址必須為 http:// 或 https:// 開頭');
      err.status = 422;
      throw err;
    }
    const style = mjRaw.style !== undefined
      ? validateCardThemePatch(mjRaw.style, { allowNull: true, fieldName: 'style' })
      : null;

    messagesJson = {
      title: flexTitle,
      subtitle: String(mjRaw.subtitle || '').trim().slice(0, 150),
      body_text: String(mjRaw.body_text || '').trim().slice(0, 1000),
      tag_text: String(mjRaw.tag_text || '').trim().slice(0, 40),
      hero_asset_id: heroAssetId,
      button_label: buttonLabel,
      button_url: buttonUrl,
      ...(style ? { style } : {})
    };
  } else {
    const text = String(mjRaw.text || '').trim().slice(0, 2000);
    const assetIds = Array.isArray(mjRaw.asset_ids)
      ? Array.from(new Set(mjRaw.asset_ids.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0)))
      : [];
    if (assetIds.length > 4) {
      const err = new Error('單則快捷回覆最多可選 4 張圖片素材');
      err.status = 422;
      throw err;
    }
    const bubbleCount = (text ? 1 : 0) + assetIds.length;
    if (bubbleCount === 0) {
      const err = new Error('快捷回覆文字或圖片素材不可皆為空');
      err.status = 422;
      throw err;
    }
    if (bubbleCount > 5) {
      const err = new Error('單則快捷回覆最多支援 5 則氣泡');
      err.status = 422;
      throw err;
    }
    if (assetIds.length > 0) {
      const found = await prisma.lineAsset.findMany({ where: { id: { in: assetIds } }, select: { id: true } });
      if (found.length !== assetIds.length) {
        const err = new Error('選取的圖片素材不存在或已被刪除');
        err.status = 404;
        throw err;
      }
    }
    messagesJson = { text, asset_ids: assetIds };
  }

  return { title, shortcut, category, reply_mode: replyMode, messages_json: messagesJson, sort_order: sortOrder, is_active: isActive };
}

/**
 * GET /api/line/admin/quick-replies
 */
export const listLineQuickReplies = async (req, res) => {
  try {
    const activeOnly = req.query.active_only === 'true';
    const [rows, assets] = await Promise.all([
      prisma.lineQuickReply.findMany({
        where: activeOnly ? { is_active: true } : {},
        orderBy: [{ sort_order: 'asc' }, { id: 'asc' }]
      }),
      prisma.lineAsset.findMany({
        select: { id: true, title: true, public_token: true, category: true }
      })
    ]);

    const httpsOrigin = resolveLinePublicHttpsOrigin(req);
    const assetMap = new Map(
      assets.map((a) => [
        a.id,
        {
          id: a.id,
          title: a.title,
          category: a.category,
          preview_url: `/api/line/assets/${a.public_token}`,
          public_url: httpsOrigin ? `${httpsOrigin}/api/line/assets/${a.public_token}` : null
        }
      ])
    );

    const quickReplies = rows.map((r) => {
      const mj = r.messages_json && typeof r.messages_json === 'object' ? r.messages_json : {};
      let resolvedAssets = Array.isArray(mj.asset_ids) ? mj.asset_ids.map((id) => assetMap.get(Number(id))).filter(Boolean) : [];
      if (r.reply_mode === 'bubbles' && Array.isArray(mj.bubbles)) {
        const bubbleAssetIds = [];
        for (const b of mj.bubbles) {
          if (b?.type === 'image' && b.asset_id) bubbleAssetIds.push(Number(b.asset_id));
          if (b?.type === 'flex' && b.hero_asset_id) bubbleAssetIds.push(Number(b.hero_asset_id));
        }
        resolvedAssets = Array.from(new Set(bubbleAssetIds)).map((id) => assetMap.get(id)).filter(Boolean);
      }
      const resolvedHero = mj.hero_asset_id ? assetMap.get(Number(mj.hero_asset_id)) || null : null;
      return {
        ...r,
        resolved_assets: resolvedAssets,
        resolved_hero_asset: resolvedHero
      };
    });

    res.json({ quick_replies: quickReplies, public_https_origin: httpsOrigin });
  } catch (err) {
    console.error('[lineController] listLineQuickReplies error:', err);
    res.status(500).json({ error: '無法載入快捷回覆清單' });
  }
};

/**
 * POST /api/line/admin/quick-replies
 */
export const createLineQuickReply = async (req, res) => {
  try {
    const data = await validateQuickReplyPayload(req.body);
    if (data.shortcut) {
      const dup = await prisma.lineQuickReply.findFirst({ where: { shortcut: data.shortcut }, select: { id: true } });
      if (dup) {
        return res.status(409).json({ error: `快捷碼 ${data.shortcut} 已被其他快捷回覆使用` });
      }
    }
    const created = await prisma.lineQuickReply.create({ data });
    res.status(201).json({ quick_reply: created });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('[lineController] createLineQuickReply error:', err);
    res.status(500).json({ error: '建立快捷回覆失敗' });
  }
};

/**
 * PUT /api/line/admin/quick-replies/:id
 */
export const updateLineQuickReply = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: '無效的快捷回覆 ID' });
  }
  try {
    const existing = await prisma.lineQuickReply.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: '找不到此快捷回覆' });
    }
    const data = await validateQuickReplyPayload(req.body);
    if (data.shortcut) {
      const dup = await prisma.lineQuickReply.findFirst({
        where: { shortcut: data.shortcut, id: { not: id } },
        select: { id: true }
      });
      if (dup) {
        return res.status(409).json({ error: `快捷碼 ${data.shortcut} 已被其他快捷回覆使用` });
      }
    }
    const updated = await prisma.lineQuickReply.update({ where: { id }, data });
    res.json({ quick_reply: updated });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('[lineController] updateLineQuickReply error:', err);
    res.status(500).json({ error: '更新快捷回覆失敗' });
  }
};

/**
 * DELETE /api/line/admin/quick-replies/:id
 */
export const deleteLineQuickReply = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: '無效的快捷回覆 ID' });
  }
  try {
    await prisma.lineQuickReply.delete({ where: { id } });
    res.json({ ok: true });
  } catch (err) {
    if (err?.code === 'P2025') return res.status(404).json({ error: '找不到此快捷回覆' });
    console.error('[lineController] deleteLineQuickReply error:', err);
    res.status(500).json({ error: '刪除快捷回覆失敗' });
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

/**
 * GET /api/line/admin/auto-replies
 */
export const listLineAutoReplies = async (req, res) => {
  try {
    const rules = await prisma.lineAutoReplyRule.findMany({
      orderBy: [{ priority: 'asc' }, { id: 'asc' }]
    });
    res.json({
      rules,
      builtin_postbacks: BUILTIN_POSTBACK_OPTIONS,
      public_https_origin: resolveLinePublicHttpsOrigin(req)
    });
  } catch (err) {
    console.error('[lineController] listLineAutoReplies error:', err);
    res.status(500).json({ error: '無法載入自動回覆規則' });
  }
};

/**
 * POST /api/line/admin/auto-replies
 */
export const createLineAutoReply = async (req, res) => {
  try {
    const data = await validateAutoReplyRulePayload(req.body, prisma);
    const created = await prisma.lineAutoReplyRule.create({ data });
    res.status(201).json({ rule: created });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('[lineController] createLineAutoReply error:', err);
    res.status(500).json({ error: '建立自動回覆規則失敗' });
  }
};

/**
 * PUT /api/line/admin/auto-replies/:id
 */
export const updateLineAutoReply = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: '無效的規則 ID' });
  }
  try {
    const existing = await prisma.lineAutoReplyRule.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: '找不到此自動回覆規則' });
    }
    const merged = {
      name: existing.name,
      trigger_type: existing.trigger_type,
      keywords: existing.keywords,
      match_mode: existing.match_mode,
      postback_key: existing.postback_key,
      priority: existing.priority,
      is_active: existing.is_active,
      mark_unread: existing.mark_unread,
      bubbles_json: existing.bubbles_json,
      quick_replies_json: existing.quick_replies_json,
      ...(req.body && typeof req.body === 'object' ? req.body : {})
    };
    const data = await validateAutoReplyRulePayload(merged, prisma);
    const updated = await prisma.lineAutoReplyRule.update({ where: { id }, data });
    res.json({ rule: updated });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('[lineController] updateLineAutoReply error:', err);
    res.status(500).json({ error: '更新自動回覆規則失敗' });
  }
};

/**
 * DELETE /api/line/admin/auto-replies/:id
 */
export const deleteLineAutoReply = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: '無效的規則 ID' });
  }
  try {
    await prisma.lineAutoReplyRule.delete({ where: { id } });
    res.json({ ok: true });
  } catch (err) {
    if (err?.code === 'P2025') return res.status(404).json({ error: '找不到此自動回覆規則' });
    console.error('[lineController] deleteLineAutoReply error:', err);
    res.status(500).json({ error: '刪除自動回覆規則失敗' });
  }
};

/**
 * POST /api/line/admin/auto-replies/seed-defaults
 */
export const seedDefaultLineAutoReplies = async (_req, res) => {
  try {
    const seeds = getDefaultAutoReplySeeds();
    const existingRows = await prisma.lineAutoReplyRule.findMany({
      select: { name: true }
    });
    const existingNames = new Set(existingRows.map((r) => String(r.name || '').trim()));

    let createdCount = 0;
    let skippedCount = 0;
    for (const seed of seeds) {
      if (existingNames.has(seed.name)) {
        skippedCount++;
        continue;
      }
      await prisma.lineAutoReplyRule.create({ data: seed });
      existingNames.add(seed.name);
      createdCount++;
    }

    const rules = await prisma.lineAutoReplyRule.findMany({
      orderBy: [{ priority: 'asc' }, { id: 'asc' }]
    });
    res.json({
      ok: true,
      created_count: createdCount,
      skipped_count: skippedCount,
      rules
    });
  } catch (err) {
    console.error('[lineController] seedDefaultLineAutoReplies error:', err);
    res.status(500).json({ error: '匯入預設自動回覆規則失敗' });
  }
};

/**
 * POST /api/line/admin/auto-replies/simulate
 */
export const simulateLineAutoReply = async (req, res) => {
  try {
    const postbackData = String(req.body?.postback_data || '').trim();
    const text = String(req.body?.text || '').trim();
    const rawEventType = String(req.body?.event_type || '').trim();

    let eventType = 'message';
    if (postbackData || rawEventType === 'postback') {
      eventType = 'postback';
    } else if (rawEventType === 'follow') {
      eventType = 'follow';
    }

    if (eventType === 'message' && !text) {
      return res.status(422).json({ error: '請輸入要模擬測試的顧客關鍵字訊息' });
    }
    if (eventType === 'postback' && !postbackData) {
      return res.status(422).json({ error: '請提供要模擬的 Postback 參數' });
    }

    const simRes = await resolveAutoReplyForEvent({
      db: prisma,
      eventType,
      text,
      postbackData,
      lineUserId: '',
      httpsOrigin: resolveLinePublicHttpsOrigin(req),
      now: new Date()
    });

    res.json({
      matched: Boolean(simRes?.matched),
      source: simRes?.source || null,
      rule: simRes?.rule
        ? {
            id: simRes.rule.id,
            name: simRes.rule.name,
            trigger_type: simRes.rule.trigger_type,
            match_mode: simRes.rule.match_mode,
            mark_unread: Boolean(simRes.rule.mark_unread)
          }
        : null,
      postback_action: simRes?.postback_action || null,
      messages: simRes?.messages || [],
      mark_unread: Boolean(simRes?.markUnread),
      force_unread: Boolean(simRes?.forceUnread),
      warnings: simRes?.warnings || []
    });
  } catch (err) {
    console.error('[lineController] simulateLineAutoReply error:', err);
    res.status(500).json({ error: '模擬測試失敗' });
  }
};
