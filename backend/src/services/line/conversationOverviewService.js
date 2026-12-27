// @ts-check
import prisma from '../../prismaClient.js';
import { getMessagingToken, getChannelSecret } from '../../utils/lineMessaging.js';
import { CARD_THEME_PRESETS, mergeCardTheme } from './cardTheme.js';
import { getLineMediaStats } from './mediaRetention.js';
import { resolveLinePublicHttpsOrigin } from './publicOrigin.js';
import { TEMPLATE_KEY_MAP, getAllLineTemplatesWithState } from './templates.js';
import { previewUpcomingReminders } from './reminderService.js';
import { sanitizeGlobalSetting } from '../../utils/sanitizeGlobalSetting.js';
import {
  computeReplyWindowState,
  getTaipeiMonthStartUtc
} from './lineControllerHelpers.js';

/**
 * GET /api/line/admin/overview
 * @param {import('express').Request} req
 * @param {import('express').Response} res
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
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export const listLineConversations = async (req, res) => {
  try {
    const filter = String(req.query.filter || 'all').trim();
    const q = String(req.query.q || '').trim().toLowerCase();

    /** @type {import('@prisma/client').Prisma.LineConversationWhereInput} */
    const where = {};
    if (filter === 'unread' || req.query.unread_only === 'true') {
      where.unread_count = { gt: 0 };
    }

    const conversations = await prisma.lineConversation.findMany({
      where,
      orderBy: [{ last_message_at: { sort: 'desc', nulls: 'last' } }, { updated_at: 'desc' }],
      take: 100
    });

    const userIds = Array.from(new Set(
      conversations.map((c) => c.user_id).filter(/** @returns {id is number} */ (id) => typeof id === 'number')
    ));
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
      const win = computeReplyWindowState(c.last_reply_token_at, c.last_reply_token, nowMs);
      return {
        ...c,
        user: u,
        ...win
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

    /** @type {Array<Record<string, unknown>>} */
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
 * @param {import('express').Request} req
 * @param {import('express').Response} res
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

    const win = computeReplyWindowState(conv.last_reply_token_at, conv.last_reply_token);

    res.json({
      ok: true,
      conversation: {
        ...conv,
        user,
        ...win
      }
    });
  } catch (err) {
    console.error('[lineController] openLineConversationForUser error:', err);
    res.status(500).json({ error: '無法開啟此會員的 LINE 對話' });
  }
};

/**
 * GET /api/line/admin/logs
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export const listLineMessageLogs = async (req, res) => {
  try {
    const direction = String(req.query.direction || '').trim();
    const eventType = String(req.query.event_type || '').trim();
    const status = String(req.query.status || '').trim();
    const q = String(req.query.q || '').trim();
    const startDate = String(req.query.start_date || '').trim();
    const endDate = String(req.query.end_date || '').trim();
    const page = Math.max(1, parseInt(String(req.query.page || ''), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || ''), 10) || 30));

    /** @type {import('@prisma/client').Prisma.LineMessageLogWhereInput} */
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

    const userIds = Array.from(new Set(
      logs.map((l) => l.user_id).filter(/** @returns {id is number} */ (id) => typeof id === 'number')
    ));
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
