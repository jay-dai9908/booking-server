// @ts-check
import fs from 'node:fs/promises';
import prisma from '../../prismaClient.js';
import {
  resolveSafeMediaPath,
  getLineMediaStats,
  purgeExpiredLineMedia
} from './mediaRetention.js';
import { resolveLinePublicHttpsOrigin } from './publicOrigin.js';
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
} from './assetService.js';
import { getErrCode, getErrMessage, getErrStatus } from './lineControllerHelpers.js';

/** @typedef {import('./lineControllerHelpers.js').LineAdminRequest} LineAdminRequest */

/**
 * GET /api/line/admin/media/:messageId
 * @param {import('express').Request} req
 * @param {import('express').Response} res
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
      if (getErrCode(err) === 'ENOENT') return null;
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
 * @param {import('express').Request} req
 * @param {import('express').Response} res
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
      if (getErrCode(err) === 'ENOENT') return null;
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
 * @param {import('express').Request} req
 * @param {import('express').Response} res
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
      if (getErrCode(err) === 'ENOENT') return null;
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
 * @param {import('express').Request} req
 * @param {import('express').Response} res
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
 * @param {LineAdminRequest} req
 * @param {import('express').Response} res
 */
export const createLineAsset = async (req, res) => {
  const title = String(req.body?.title || '').trim();
  if (!title || title.length > 40) {
    return res.status(422).json({ error: '素材標題必須為 1 至 40 字' });
  }
  const rawCategory = String(req.body?.category || 'general').trim();
  const category = ASSET_CATEGORIES.has(rawCategory) ? rawCategory : 'general';

  /** @type {{ buffer: Buffer; mime: string }} */
  let parsedImage;
  try {
    parsedImage = inspectLineImageDataUrl(req.body?.image_base64, { maxBytes: 2 * 1024 * 1024 });
  } catch (imgErr) {
    return res.status(getErrStatus(imgErr) || 422).json({ error: getErrMessage(imgErr, '圖片格式不正確') });
  }

  /** @type {{ file_path: string; mime: string; size: number } | null} */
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
 * @param {import('express').Request} req
 * @param {import('express').Response} res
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
      if (qrRefs.length > 0) parts.push(`快捷回覆（${qrRefs.map(/** @param {{ title: string }} r */ (r) => r.title).join('、')}）`);
      if (autoReplyRefs.length > 0) parts.push(`自動回覆規則（${autoReplyRefs.map(/** @param {{ name: string }} r */ (r) => r.name).join('、')}）`);
      if (templateRefs.length > 0) parts.push(`通知範本（${templateRefs.map(/** @param {{ name: string }} r */ (r) => r.name).join('、')}）`);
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
 * POST /api/line/admin/media/purge
 * @param {import('express').Request} req
 * @param {import('express').Response} res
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
