// @ts-check
import prisma from '../../prismaClient.js';
import {
  buildMessagesFromBubbles,
  buildStoreLocationBubble,
  buildQuickReplyItems
} from './autoReplyEngine.js';
import { saveLineMediaBuffer } from './mediaRetention.js';
import { resolveLinePublicHttpsOrigin } from './publicOrigin.js';
import {
  generatePublicToken,
  inspectLineImageDataUrl
} from './assetService.js';
import {
  buildQuickReplyFlexMessage,
  dispatchWithReplyOrPush,
  getErrMessage,
  getErrStatus
} from './lineControllerHelpers.js';

/** @typedef {import('./lineControllerHelpers.js').LineAdminRequest} LineAdminRequest */

/**
 * POST /api/line/admin/conversations/:id/reply
 * Supports content, up to 4 temp images (image_base64s), reusable assets (asset_ids), quick_reply_id, or include_location.
 * LINE Messaging API allows at most 5 message bubbles per Reply/Push call.
 * Temp images are written as pending LineMessageLog rows BEFORE dispatch so LINE fetches never hit 404.
 * @param {LineAdminRequest} req
 * @param {import('express').Response} res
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
  /** @type {number[]} */
  const rawAssetIds = Array.isArray(req.body?.asset_ids)
    ? req.body.asset_ids.map(/** @param {unknown} x */ (x) => Number(x)).filter(/** @returns {n is number} */ (n) => Number.isInteger(n) && n > 0)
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

    const parsedTempImages = rawImages.map(/** @param {string} dataUrl */ (dataUrl) =>
      inspectLineImageDataUrl(dataUrl, { maxBytes: 2 * 1024 * 1024 })
    );

    const requestedAssetIds = [...rawAssetIds];
    let qrText = '';
    /** @type {number | null} */
    let qrHeroAssetId = null;
    /** @type {Array<Record<string, unknown>>} */
    let qrBubbles = [];
    /** @type {Array<Record<string, unknown>> | null} */
    let qrQuickReplies = null;
    const isQuickReplyFlex = Boolean(quickReply && quickReply.reply_mode === 'flex');
    const isQuickReplyBubbles = Boolean(quickReply && quickReply.reply_mode === 'bubbles');

    if (quickReply) {
      const mj = quickReply.messages_json && typeof quickReply.messages_json === 'object'
        ? /** @type {Record<string, unknown>} */ (quickReply.messages_json)
        : {};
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

    /** @type {number[]} */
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

    /** @type {Array<Record<string, unknown>>} */
    const messageList = [];
    /** @type {Array<Record<string, unknown>>} */
    const summaryImages = [];

    if (effectiveText) {
      messageList.push({ type: 'text', text: effectiveText });
    }

    if (isQuickReplyFlex && quickReply) {
      const heroAsset = qrHeroAssetId ? assetMap.get(qrHeroAssetId) || null : null;
      const qrPayload = /** @type {{ title?: string | null; messages_json?: Record<string, unknown> | null }} */ (quickReply);
      const rawTheme = globalSetting?.line_card_theme_json;
      const globalTheme = rawTheme && typeof rawTheme === 'object' && !Array.isArray(rawTheme)
        ? /** @type {Record<string, unknown>} */ (rawTheme)
        : null;
      const flexMsg = buildQuickReplyFlexMessage(qrPayload, {
        httpsOrigin,
        heroAsset,
        globalTheme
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
      if (!asset) continue;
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
      isQuickReplyFlex && quickReply ? `[卡片] ${quickReply.title}` : '',
      isQuickReplyBubbles && quickReply ? `[多氣泡] ${quickReply.title}` : '',
      summaryImages.length > 0 ? `[圖片×${summaryImages.length}]` : '',
      includeLocation ? '[門市地圖]' : ''
    ].filter(Boolean).join(' ').trim();

    const qrMessagesJson = quickReply?.messages_json && typeof quickReply.messages_json === 'object' && !Array.isArray(quickReply.messages_json)
      ? /** @type {Record<string, unknown>} */ (quickReply.messages_json)
      : null;
    const qrFlexTitle = isQuickReplyFlex && quickReply
      ? (typeof qrMessagesJson?.title === 'string' && qrMessagesJson.title ? qrMessagesJson.title : quickReply.title)
      : null;

    const payloadSummaryJson = {
      text: effectiveText || null,
      images: summaryImages,
      quick_reply: quickReply ? { id: quickReply.id, title: quickReply.title, reply_mode: quickReply.reply_mode } : null,
      flex_title: qrFlexTitle,
      include_location: includeLocation,
      location: locationSummary,
      bubble_count: messageList.length
    };

    const meta = {
      isAuto: false,
      eventType: quickReply ? 'quick_reply' : 'admin_reply',
      messageType: messageList.length > 1 ? String(messageList[0].type || 'text') : String(messageList[0]?.type || 'text'),
      lineUserId: conv.line_user_id,
      userId: conv.user_id || null,
      conversationId: conv.id,
      title: qrFlexTitle,
      content: summaryPreview || '[多媒體回覆]',
      payloadSummaryJson,
      staffId: req.user?.id || null,
      staffName: req.user?.name || '管理員'
    };

    // Persist ALL temp image attachment rows BEFORE LINE API dispatch so LINE never gets 404 when fetching public-media/:token
    /** @type {number[]} */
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
    res.status(getErrStatus(err) || 500).json({ error: getErrMessage(err, '發送回覆失敗') });
  }
};
