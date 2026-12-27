// @ts-check
import prisma from '../../../prismaClient.js';
import { resolveLinePublicHttpsOrigin } from '../publicOrigin.js';
import { buildMessagesFromBubbles, buildQuickReplyItems } from '../autoReplyEngine.js';
import { buildBrandFlexMessage } from './brandFlexBuilder.js';
import {
  extractPayloadSnapshotFromMessages,
  summarizeMessagesForLog
} from './payloadSnapshotService.js';
import { toJsonObj } from '../lineControllerHelpers.js';

/**
 * Look up a user by LINE userId (best-effort).
 * @param {string} lineUserId
 * @returns {Promise<{
 *   id: number;
 *   name: string;
 *   line_display_name: string | null;
 *   line_picture_url: string | null;
 *   is_staff_account: boolean;
 * } | null>}
 */
export async function lookupUserByLineId(lineUserId) {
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

/**
 * Determine whether automatic notifications should be skipped for staff/test accounts.
 * @param {string} lineUserId
 * @param {{ isAuto?: boolean; isStaffAccount?: boolean }} [meta]
 * @param {{ is_staff_account?: boolean } | null} [preloadedUser]
 * @returns {Promise<boolean>}
 */
export async function shouldSkipStaffAutoNotify(lineUserId, meta = {}, preloadedUser = null) {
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
 * @typedef {{
 *   isAuto?: boolean;
 *   isStaffAccount?: boolean;
 *   eventType?: string;
 *   messageType?: string;
 *   userId?: number | null;
 *   conversationId?: number | null;
 *   bookingRef?: string | null;
 *   title?: string | null;
 *   content?: string | null;
 *   mediaPath?: string | null;
 *   mediaMime?: string | null;
 *   mediaSize?: number | null;
 *   publicToken?: string | null;
 *   payloadSummaryJson?: Record<string, unknown> | null;
 *   staffId?: number | null;
 *   staffName?: string | null;
 *   skipLog?: boolean;
 *   lineUserId?: string;
 * }} OutboundLogMeta
 */

/**
 * Record outbound LINE message log & optionally update conversation preview (best-effort).
 * @param {{
 *   lineUserId: string;
 *   userId?: number | null;
 *   conversationId?: number | null;
 *   eventType?: string;
 *   messageList?: Array<Record<string, unknown>>;
 *   status?: string;
 *   deliveryMode?: string;
 *   errorMessage?: string | null;
 *   meta?: OutboundLogMeta;
 *   updateConversation?: boolean;
 * }} params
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
        payload_summary_json: mergedSummary ? toJsonObj(mergedSummary) : undefined,
        booking_ref: meta.bookingRef || null,
        staff_id: meta.staffId || null,
        staff_name: meta.staffName || null
      }
    });
  } catch (err) {
    const msg = err && typeof err === 'object' && 'message' in err ? String(err.message) : String(err);
    console.warn('[lineMessaging] Failed to record outbound log:', msg);
    return null;
  }
}

/**
 * Assemble main Brand Flex card (with theme + style_json + hero_asset_id) + extra_bubbles_json (<=4) + quick_replies_json.
 * Total messages are capped at 5 bubbles so the entire notification sends in ONE LINE Push call.
 * @param {{
 *   mainFlexParams: Parameters<typeof buildBrandFlexMessage>[0];
 *   tpl?: {
 *     hero_asset_id?: number | null;
 *     style_json?: unknown;
 *     extra_bubbles_json?: unknown;
 *     quick_replies_json?: unknown;
 *   } | null;
 *   vars?: Record<string, string>;
 *   client?: typeof prisma;
 *   httpsOrigin?: string | null;
 * }} params
 * @returns {Promise<{
 *   messages: Array<Record<string, unknown>>;
 *   flexMessage: Record<string, unknown>;
 *   warnings: string[];
 * }>}
 */
export async function assembleTemplateMessages({
  mainFlexParams,
  tpl = null,
  vars = {},
  client = prisma,
  httpsOrigin = null
}) {
  /** @type {string[]} */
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

  /** @type {Array<Record<string, unknown>>} */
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
    const siteBase = String(process.env['FRONTEND_URL'] || resolvedHttpsOrigin || 'https://shiguangstudio.com')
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
