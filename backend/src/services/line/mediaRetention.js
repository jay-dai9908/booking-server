import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import prisma from '../../prismaClient.js';
import { toTaipeiDateString } from '../../../../shared/time.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const LINE_MEDIA_ROOT = path.resolve(__dirname, '../../../uploads/line-media');

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif'
};

/**
 * Resolve a stored relative media_path strictly inside LINE_MEDIA_ROOT.
 * Returns null if missing, absolute, or attempts path traversal.
 */
export function resolveSafeMediaPath(relativePath) {
  if (!relativePath || typeof relativePath !== 'string') return null;
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('..')) return null;
  const resolved = path.resolve(LINE_MEDIA_ROOT, normalized);
  const rootWithSep = LINE_MEDIA_ROOT.endsWith(path.sep) ? LINE_MEDIA_ROOT : `${LINE_MEDIA_ROOT}${path.sep}`;
  if (!resolved.startsWith(rootWithSep)) return null;
  return resolved;
}

/**
 * Save inbound LINE media binary into backend/uploads/line-media/YYYY-MM-DD/<uuid>.<ext>
 */
export async function saveLineMediaBuffer(buffer, mime = 'image/jpeg', now = new Date()) {
  const cleanMime = String(mime || 'image/jpeg').split(';')[0].trim().toLowerCase();
  const ext = MIME_TO_EXT[cleanMime] || 'jpg';
  const dateFolder = toTaipeiDateString(now);
  const filename = `${crypto.randomUUID()}.${ext}`;
  const relativePath = `${dateFolder}/${filename}`;
  const absPath = resolveSafeMediaPath(relativePath);
  if (!absPath) {
    throw new Error('Invalid media path');
  }

  await fs.mkdir(path.dirname(absPath), { recursive: true });
  await fs.writeFile(absPath, buffer);
  return {
    media_path: relativePath,
    media_mime: cleanMime || 'image/jpeg',
    media_size: buffer.length
  };
}

/**
 * Compute active (non-purged) LINE media count and total bytes.
 */
export async function getLineMediaStats(client = prisma) {
  try {
    const agg = await client.lineMessageLog.aggregate({
      where: {
        media_path: { not: null },
        media_purged_at: null
      },
      _count: { _all: true },
      _sum: { media_size: true }
    });
    const count = agg?._count?._all || 0;
    const totalBytes = agg?._sum?.media_size || 0;
    return {
      count,
      total_bytes: totalBytes,
      total_mb: Number((totalBytes / (1024 * 1024)).toFixed(2))
    };
  } catch {
    return { count: 0, total_bytes: 0, total_mb: 0 };
  }
}

/**
 * Purge expired inbound LINE media files while preserving message logs (sets media_purged_at).
 */
export async function purgeExpiredLineMedia({ now = new Date(), retentionDays = null, client = prisma } = {}) {
  const db = client || prisma;
  let days = retentionDays;
  if (days === null || days === undefined) {
    const gs = await db.globalSetting.findUnique({
      where: { id: 1 },
      select: { line_media_retention_days: true }
    }).catch(() => null);
    days = gs?.line_media_retention_days ?? 14;
  }
  const safeDays = Math.min(365, Math.max(1, Number(days) || 14));
  const cutoff = new Date(now.getTime() - safeDays * 24 * 60 * 60 * 1000);

  const expiredLogs = await db.lineMessageLog.findMany({
    where: {
      media_path: { not: null },
      media_purged_at: null,
      created_at: { lt: cutoff }
    },
    select: {
      id: true,
      media_path: true,
      media_size: true
    }
  });

  if (expiredLogs.length === 0) {
    return { purged_count: 0, freed_bytes: 0, retention_days: safeDays, cutoff: cutoff.toISOString() };
  }

  let purgedCount = 0;
  let freedBytes = 0;
  const affectedDirs = new Set();

  for (const log of expiredLogs) {
    const absPath = resolveSafeMediaPath(log.media_path);
    if (absPath) {
      try {
        await fs.unlink(absPath);
        affectedDirs.add(path.dirname(absPath));
      } catch (err) {
        if (err?.code !== 'ENOENT') {
          console.warn(`[mediaRetention] Failed to delete file for log #${log.id}:`, err.message);
          continue;
        }
      }
    }

    await db.lineMessageLog.update({
      where: { id: log.id },
      data: { media_purged_at: now }
    });
    purgedCount++;
    freedBytes += Number(log.media_size) || 0;
  }

  // Remove empty date folders safely
  for (const dir of affectedDirs) {
    if (dir !== LINE_MEDIA_ROOT) {
      await fs.rmdir(dir).catch(() => {});
    }
  }

  return {
    purged_count: purgedCount,
    freed_bytes: freedBytes,
    retention_days: safeDays,
    cutoff: cutoff.toISOString()
  };
}
