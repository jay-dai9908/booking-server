// @ts-check
import prisma from '../../prismaClient.js';
import {
  getChannelSecret,
  verifyLineSignature,
  recordLineOutboundLog
} from '../../utils/lineMessaging.js';
import { resolveAutoReplyForEvent } from './autoReplyEngine.js';
import { saveLineMediaBuffer } from './mediaRetention.js';
import { resolveLinePublicHttpsOrigin } from './publicOrigin.js';
import {
  buildMessagePreview,
  getErrCode,
  getErrMessage,
  getTestContentDownloader,
  getTestProfileFetcher,
  getTestReplyFn
} from './lineControllerHelpers.js';

/**
 * Process parsed LINE webhook events (exported for direct integration testing).
 * All auto-replies strictly use free Reply API and NEVER fall back to paid Push API.
 * @param {Array<Record<string, unknown>>} [events]
 * @param {Date} [now]
 * @param {{ httpsOrigin?: string | null }} [options]
 * @returns {Promise<{ processed: number; duplicates: number }>}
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
      const source = evt?.source && typeof evt.source === 'object' ? /** @type {{ userId?: unknown }} */ (evt.source) : null;
      const lineUserId = source?.userId;
      if (!lineUserId || typeof lineUserId !== 'string') continue;

      const eventType = String(evt.type || 'other');
      const replyToken = typeof evt.replyToken === 'string' && evt.replyToken.trim()
        ? evt.replyToken.trim()
        : null;
      const msgObj = evt?.message && typeof evt.message === 'object' ? /** @type {Record<string, unknown>} */ (evt.message) : null;
      const lineMessageId = msgObj?.id ? String(msgObj.id) : null;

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
      /** @type {string | null} */
      let content = null;
      let postbackData = '';
      /** @type {{ error_message?: string; media_path?: string; media_mime?: string; media_size?: number }} */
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
        const pb = evt?.postback && typeof evt.postback === 'object' ? /** @type {{ data?: unknown }} */ (evt.postback) : null;
        postbackData = String(pb?.data || '').trim();
        content = postbackData || '[按鈕互動]';
        isFollowing = true;
        defaultUnread = false;
      } else if (eventType === 'message') {
        defaultUnread = true;
        isFollowing = true;
        const msg = msgObj || {};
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
                mediaMeta = await saveLineMediaBuffer(buffer, String(mime || 'image/jpeg'), now);
              }
            } catch (dlErr) {
              const dlMsg = getErrMessage(dlErr, '圖片下載失敗');
              console.warn(`[lineWebhook] Image download failed (${lineMessageId}):`, dlMsg);
              content = '[圖片下載失敗]';
              mediaMeta = { error_message: String(dlMsg).slice(0, 300) };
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
        if (getErrCode(createErr) === 'P2002') {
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
            text: messageType === 'text' ? content || '' : '',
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
          console.warn('[lineWebhook] Auto-reply execution failed (preserving unread & replyToken):', getErrMessage(autoErr));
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
      console.error('[lineWebhook] Event handling error:', getErrMessage(evtErr));
    }
  }

  return { processed, duplicates };
}

/**
 * POST /api/line/webhook
 * @param {import('express').Request} req
 * @param {import('express').Response} res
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

  /** @type {{ events?: Array<Record<string, unknown>> } | null} */
  let parsed = null;
  try {
    parsed = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'Invalid JSON payload' });
  }

  const events = Array.isArray(parsed?.events) ? parsed.events : [];
  const httpsOrigin = resolveLinePublicHttpsOrigin(req);
  if (process.env['NODE_ENV'] === 'test') {
    await processLineWebhookEvents(events, new Date(), { httpsOrigin });
    return res.status(200).json({ ok: true });
  }

  res.status(200).json({ ok: true });
  setImmediate(() => {
    processLineWebhookEvents(events, new Date(), { httpsOrigin }).catch((err) => {
      console.error('[lineWebhook] Async processing error:', getErrMessage(err));
    });
  });
};
