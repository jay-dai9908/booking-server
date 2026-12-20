import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import prisma from '../../prismaClient.js';
import { toTaipeiDateString } from '../../../../shared/time.js';
import { TEMPLATE_KEY_MAP } from './templates.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const LINE_ASSETS_ROOT = path.resolve(__dirname, '../../../uploads/line-assets');

export const ASSET_CATEGORIES = new Set(['general', 'guide', 'price', 'map', 'product', 'promo']);

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
};

export function generatePublicToken() {
  return crypto.randomBytes(32).toString('hex');
}

export function isValidPublicToken(token) {
  return typeof token === 'string' && /^[a-f0-9]{32,128}$/i.test(token.trim());
}

/**
 * Strictly resolve relative path inside LINE_ASSETS_ROOT to prevent path traversal.
 */
export function resolveSafeAssetPath(relativePath) {
  if (!relativePath || typeof relativePath !== 'string') return null;
  if (relativePath.includes('\0') || path.isAbsolute(relativePath)) return null;
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('..')) return null;
  const resolved = path.resolve(LINE_ASSETS_ROOT, normalized);
  const rootWithSep = LINE_ASSETS_ROOT.endsWith(path.sep) ? LINE_ASSETS_ROOT : `${LINE_ASSETS_ROOT}${path.sep}`;
  if (!resolved.startsWith(rootWithSep)) return null;
  return resolved;
}

/**
 * Detect actual image type from binary magic bytes (JPEG / PNG / WEBP).
 */
export function detectImageMimeFromMagicBytes(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WEBP: RIFF....WEBP
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

/**
 * Parse data:image/...;base64,... URL, validate magic bytes & byte budget (<= 2MB).
 */
export function inspectLineImageDataUrl(dataUrl, { maxBytes = 2 * 1024 * 1024 } = {}) {
  const raw = String(dataUrl || '').trim();
  const match = raw.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\r\n]+)$/i);
  if (!match) {
    const err = new Error('圖片格式須為 JPEG、PNG 或 WEBP base64 Data URL');
    err.status = 422;
    throw err;
  }

  const base64Clean = match[2].replace(/[\r\n\s]/g, '');
  const buffer = Buffer.from(base64Clean, 'base64');
  if (!buffer || buffer.length === 0) {
    const err = new Error('圖片內容不可為空');
    err.status = 422;
    throw err;
  }
  if (buffer.length > maxBytes) {
    const maxMb = (maxBytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '');
    const err = new Error(`單張圖片大小不可超過 ${maxMb}MB`);
    err.status = 422;
    throw err;
  }

  const detectedMime = detectImageMimeFromMagicBytes(buffer);
  if (!detectedMime) {
    const err = new Error('圖片檔頭驗證失敗，僅支援有效之 JPEG、PNG 或 WEBP 圖片');
    err.status = 422;
    throw err;
  }

  return {
    buffer,
    mime: detectedMime,
    ext: MIME_TO_EXT[detectedMime] || 'jpg',
    size: buffer.length
  };
}

export async function saveLineAssetBuffer(buffer, mime = 'image/jpeg', now = new Date()) {
  const ext = MIME_TO_EXT[mime] || 'jpg';
  const dateFolder = toTaipeiDateString(now);
  const filename = `${crypto.randomUUID()}.${ext}`;
  const relativePath = `${dateFolder}/${filename}`;
  const absPath = resolveSafeAssetPath(relativePath);
  if (!absPath) {
    throw new Error('Invalid asset file path');
  }
  await fs.mkdir(path.dirname(absPath), { recursive: true });
  await fs.writeFile(absPath, buffer);
  return {
    file_path: relativePath,
    mime,
    size: buffer.length
  };
}

export async function deleteLineAssetFile(relativePath) {
  const absPath = resolveSafeAssetPath(relativePath);
  if (!absPath) return;
  await fs.unlink(absPath).catch((err) => {
    if (err?.code !== 'ENOENT') {
      console.warn('[assetService] Failed to delete asset file:', err.message);
    }
  });
}

/**
 * Find any LineQuickReply rows (active or inactive) whose messages_json references assetId.
 */
export async function findQuickRepliesReferencingAsset(db = prisma, assetId) {
  const idNum = Number(assetId);
  if (!Number.isInteger(idNum) || idNum <= 0 || !db?.lineQuickReply?.findMany) return [];

  const rows = await db.lineQuickReply.findMany({
    select: { id: true, title: true, messages_json: true }
  });

  const refs = [];
  for (const row of rows) {
    const mj = row.messages_json;
    if (!mj || typeof mj !== 'object') continue;
    let matched = false;
    if (Array.isArray(mj.asset_ids) && mj.asset_ids.some((x) => Number(x) === idNum)) {
      matched = true;
    }
    if (!matched && Array.isArray(mj.items) && mj.items.some((it) => Number(it?.asset_id) === idNum)) {
      matched = true;
    }
    if (!matched && Number(mj.hero_asset_id) === idNum) {
      matched = true;
    }
    if (!matched && Array.isArray(mj.bubbles)) {
      matched = mj.bubbles.some(
        (b) => b && (Number(b.asset_id) === idNum || Number(b.hero_asset_id) === idNum)
      );
    }
    if (matched) {
      refs.push({ id: row.id, title: row.title });
    }
  }
  return refs;
}

/**
 * Find any LineAutoReplyRule rows (active or inactive) whose bubbles_json references assetId.
 */
export async function findAutoRepliesReferencingAsset(db = prisma, assetId) {
  const idNum = Number(assetId);
  if (!Number.isInteger(idNum) || idNum <= 0 || !db?.lineAutoReplyRule?.findMany) return [];

  const rows = await db.lineAutoReplyRule.findMany({
    select: { id: true, name: true, bubbles_json: true }
  });

  const refs = [];
  for (const row of rows) {
    const bubbles = Array.isArray(row.bubbles_json) ? row.bubbles_json : [];
    const matched = bubbles.some(
      (b) => b && (Number(b.asset_id) === idNum || Number(b.hero_asset_id) === idNum)
    );
    if (matched) {
      refs.push({ id: row.id, name: row.name });
    }
  }
  return refs;
}

/**
 * Find any LineMessageTemplate rows whose hero_asset_id or extra_bubbles_json references assetId.
 */
export async function findTemplatesReferencingAsset(db = prisma, assetId) {
  const idNum = Number(assetId);
  if (!Number.isInteger(idNum) || idNum <= 0 || !db?.lineMessageTemplate?.findMany) return [];

  const rows = await db.lineMessageTemplate.findMany({
    select: { template_key: true, hero_asset_id: true, extra_bubbles_json: true }
  });

  const refs = [];
  for (const row of rows) {
    const extras = Array.isArray(row.extra_bubbles_json) ? row.extra_bubbles_json : [];
    const matched =
      Number(row.hero_asset_id) === idNum ||
      extras.some((b) => b && (Number(b.asset_id) === idNum || Number(b.hero_asset_id) === idNum));
    if (matched) {
      const def = TEMPLATE_KEY_MAP.get(row.template_key);
      refs.push({ template_key: row.template_key, name: def?.name || row.template_key });
    }
  }
  return refs;
}
