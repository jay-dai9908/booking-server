// @ts-check
import prisma from '../../prismaClient.js';
import { validateBubblesList, validateQuickRepliesList } from './autoReplyEngine.js';
import { validateCardThemePatch } from './cardTheme.js';
import { resolveLinePublicHttpsOrigin } from './publicOrigin.js';
import {
  createHttpError,
  getErrCode,
  getErrMessage,
  getErrStatus,
  toJsonObj
} from './lineControllerHelpers.js';

/** @typedef {import('./lineControllerHelpers.js').JsonObj} JsonObj */

/**
 * Normalize optional slash-command shortcut.
 * @param {unknown} raw
 * @returns {string | null}
 */
export function normalizeShortcut(raw) {
  if (raw == null) return null;
  const s = String(raw).trim().replace(/^\/+/, '');
  if (!s) return null;
  return `/${s.toLowerCase()}`.slice(0, 30);
}

/**
 * Validate quick reply creation/update payload.
 * @param {Record<string, unknown> | undefined} body
 * @returns {Promise<{
 *   title: string;
 *   shortcut: string | null;
 *   category: string;
 *   reply_mode: string;
 *   messages_json: JsonObj;
 *   sort_order: number;
 *   is_active: boolean;
 * }>}
 */
export async function validateQuickReplyPayload(body) {
  const title = String(body?.title || '').trim();
  if (!title || title.length > 40) {
    throw createHttpError(422, '快捷回覆標題必須為 1 至 40 字');
  }
  const shortcut = normalizeShortcut(body?.shortcut);
  const category = String(body?.category || 'general').trim().slice(0, 30) || 'general';
  const rawMode = String(body?.reply_mode || 'messages').trim();
  const replyMode = ['flex', 'bubbles', 'messages'].includes(rawMode) ? rawMode : 'messages';
  const sortOrder = Number.isInteger(Number(body?.sort_order)) ? Number(body?.sort_order) : 0;
  const isActive = body?.is_active !== false;
  const mjRaw = body?.messages_json && typeof body.messages_json === 'object'
    ? /** @type {Record<string, unknown>} */ (body.messages_json)
    : {};

  /** @type {JsonObj} */
  let messagesJson;
  if (replyMode === 'bubbles') {
    const cleanBubbles = await validateBubblesList(mjRaw.bubbles, {
      db: prisma,
      minBubbles: 1,
      maxBubbles: 5,
      allowEmpty: false
    });
    const cleanQuickReplies = validateQuickRepliesList(mjRaw.quick_replies);
    messagesJson = toJsonObj({
      bubbles: cleanBubbles,
      quick_replies: cleanQuickReplies
    });
  } else if (replyMode === 'flex') {
    const flexTitle = String(mjRaw.title || '').trim();
    if (!flexTitle || flexTitle.length > 100) {
      throw createHttpError(422, '卡片主標題必須為 1 至 100 字');
    }
    const heroAssetId = mjRaw.hero_asset_id != null && mjRaw.hero_asset_id !== '' ? Number(mjRaw.hero_asset_id) : null;
    if (heroAssetId !== null) {
      const exists = await prisma.lineAsset.findUnique({ where: { id: heroAssetId }, select: { id: true } });
      if (!exists) {
        throw createHttpError(404, `找不到素材圖片 #${heroAssetId}`);
      }
    }
    const buttonLabel = String(mjRaw.button_label || '').trim().slice(0, 20);
    const buttonUrl = String(mjRaw.button_url || '').trim();
    if (buttonUrl && !/^https?:\/\//i.test(buttonUrl)) {
      throw createHttpError(422, '按鈕網址必須為 http:// 或 https:// 開頭');
    }
    const style = mjRaw.style !== undefined
      ? validateCardThemePatch(mjRaw.style, { allowNull: true, fieldName: 'style' })
      : null;

    messagesJson = toJsonObj({
      title: flexTitle,
      subtitle: String(mjRaw.subtitle || '').trim().slice(0, 150),
      body_text: String(mjRaw.body_text || '').trim().slice(0, 1000),
      tag_text: String(mjRaw.tag_text || '').trim().slice(0, 40),
      hero_asset_id: heroAssetId,
      button_label: buttonLabel,
      button_url: buttonUrl,
      ...(style ? { style } : {})
    });
  } else {
    const text = String(mjRaw.text || '').trim().slice(0, 2000);
    const assetIds = Array.isArray(mjRaw.asset_ids)
      ? Array.from(new Set(mjRaw.asset_ids.map(/** @param {unknown} n */ (n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0)))
      : [];
    if (assetIds.length > 4) {
      throw createHttpError(422, '單則快捷回覆最多可選 4 張圖片素材');
    }
    const bubbleCount = (text ? 1 : 0) + assetIds.length;
    if (bubbleCount === 0) {
      throw createHttpError(422, '快捷回覆文字或圖片素材不可皆為空');
    }
    if (bubbleCount > 5) {
      throw createHttpError(422, '單則快捷回覆最多支援 5 則氣泡');
    }
    if (assetIds.length > 0) {
      const found = await prisma.lineAsset.findMany({ where: { id: { in: assetIds } }, select: { id: true } });
      if (found.length !== assetIds.length) {
        throw createHttpError(404, '選取的圖片素材不存在或已被刪除');
      }
    }
    messagesJson = { text, asset_ids: assetIds };
  }

  return { title, shortcut, category, reply_mode: replyMode, messages_json: messagesJson, sort_order: sortOrder, is_active: isActive };
}

/**
 * GET /api/line/admin/quick-replies
 * @param {import('express').Request} req
 * @param {import('express').Response} res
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
      const mj = r.messages_json && typeof r.messages_json === 'object' && !Array.isArray(r.messages_json)
        ? /** @type {Record<string, unknown>} */ (r.messages_json)
        : {};
      let resolvedAssets = Array.isArray(mj.asset_ids)
        ? mj.asset_ids.map(/** @param {unknown} id */ (id) => assetMap.get(Number(id))).filter(Boolean)
        : [];
      if (r.reply_mode === 'bubbles' && Array.isArray(mj.bubbles)) {
        /** @type {number[]} */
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
 * @param {import('express').Request} req
 * @param {import('express').Response} res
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
    const status = getErrStatus(err);
    if (status) return res.status(status).json({ error: getErrMessage(err) });
    console.error('[lineController] createLineQuickReply error:', err);
    res.status(500).json({ error: '建立快捷回覆失敗' });
  }
};

/**
 * PUT /api/line/admin/quick-replies/:id
 * @param {import('express').Request} req
 * @param {import('express').Response} res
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
    const status = getErrStatus(err);
    if (status) return res.status(status).json({ error: getErrMessage(err) });
    console.error('[lineController] updateLineQuickReply error:', err);
    res.status(500).json({ error: '更新快捷回覆失敗' });
  }
};

/**
 * DELETE /api/line/admin/quick-replies/:id
 * @param {import('express').Request} req
 * @param {import('express').Response} res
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
    if (getErrCode(err) === 'P2025') return res.status(404).json({ error: '找不到此快捷回覆' });
    console.error('[lineController] deleteLineQuickReply error:', err);
    res.status(500).json({ error: '刪除快捷回覆失敗' });
  }
};
