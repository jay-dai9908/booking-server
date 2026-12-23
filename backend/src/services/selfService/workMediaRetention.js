import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import prisma from '../../prismaClient.js';
import { toTaipeiDateString } from '../../../../shared/time.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const SELF_WORK_MEDIA_ROOT = path.resolve(__dirname, '../../../uploads/self-works');

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
};

/**
 * Resolve stored relative photo_path strictly inside SELF_WORK_MEDIA_ROOT.
 */
export function resolveSafeWorkPhotoPath(relativePath) {
  if (!relativePath || typeof relativePath !== 'string') return null;
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('..')) return null;
  const resolved = path.resolve(SELF_WORK_MEDIA_ROOT, normalized);
  const rootWithSep = SELF_WORK_MEDIA_ROOT.endsWith(path.sep)
    ? SELF_WORK_MEDIA_ROOT
    : `${SELF_WORK_MEDIA_ROOT}${path.sep}`;
  if (!resolved.startsWith(rootWithSep)) return null;
  return resolved;
}

/**
 * Save verified work photo buffer into backend/uploads/self-works/YYYY-MM-DD/<uuid>.<ext>.
 */
export async function saveSelfWorkPhotoBuffer(buffer, mime = 'image/jpeg', now = new Date()) {
  const cleanMime = String(mime || 'image/jpeg').split(';')[0].trim().toLowerCase();
  const ext = MIME_TO_EXT[cleanMime] || 'jpg';
  const dateFolder = toTaipeiDateString(now);
  const filename = `${crypto.randomUUID()}.${ext}`;
  const relativePath = `${dateFolder}/${filename}`;
  const absPath = resolveSafeWorkPhotoPath(relativePath);
  if (!absPath) {
    throw new Error('Invalid work photo path');
  }
  await fs.mkdir(path.dirname(absPath), { recursive: true });
  await fs.writeFile(absPath, buffer);
  return {
    photo_path: relativePath,
    photo_mime: cleanMime,
    photo_size: buffer.length
  };
}

/**
 * Get separate photo count & storage MB for iron vs storage works.
 */
export async function getSelfWorkMediaStats(client = prisma) {
  try {
    const [ironAgg, storageAgg, gs] = await Promise.all([
      client.selfServiceWork.aggregate({
        where: { work_type: 'iron', photo_path: { not: null }, photo_purged_at: null },
        _count: { _all: true },
        _sum: { photo_size: true }
      }),
      client.selfServiceWork.aggregate({
        where: { work_type: 'storage', photo_path: { not: null }, photo_purged_at: null },
        _count: { _all: true },
        _sum: { photo_size: true }
      }),
      client.globalSetting.findUnique({
        where: { id: 1 },
        select: {
          self_work_iron_retention_days: true,
          self_work_storage_retention_days: true,
          self_work_show_iron_note: true,
          self_work_show_storage_note: true
        }
      })
    ]);
    const ironBytes = ironAgg?._sum?.photo_size || 0;
    const storageBytes = storageAgg?._sum?.photo_size || 0;
    return {
      iron: {
        count: ironAgg?._count?._all || 0,
        total_bytes: ironBytes,
        total_mb: Number((ironBytes / (1024 * 1024)).toFixed(2)),
        retention_days: gs?.self_work_iron_retention_days ?? 14
      },
      storage: {
        count: storageAgg?._count?._all || 0,
        total_bytes: storageBytes,
        total_mb: Number((storageBytes / (1024 * 1024)).toFixed(2)),
        retention_days: gs?.self_work_storage_retention_days ?? 30
      },
      note_settings: {
        show_iron_note: gs?.self_work_show_iron_note !== false,
        show_storage_note: gs?.self_work_show_storage_note !== false
      }
    };
  } catch {
    return {
      iron: { count: 0, total_bytes: 0, total_mb: 0, retention_days: 14 },
      storage: { count: 0, total_bytes: 0, total_mb: 0, retention_days: 30 },
      note_settings: {
        show_iron_note: true,
        show_storage_note: true
      }
    };
  }
}

async function purgeCategory(db, { workType, retentionDays, now }) {
  const safeDays = Math.min(365, Math.max(1, Number(retentionDays) || (workType === 'storage' ? 30 : 14)));
  const cutoff = new Date(now.getTime() - safeDays * 24 * 60 * 60 * 1000);

  const expired = await db.selfServiceWork.findMany({
    where: {
      work_type: workType,
      photo_path: { not: null },
      photo_purged_at: null,
      created_at: { lt: cutoff }
    },
    select: { id: true, photo_path: true, photo_size: true }
  });

  let purgedCount = 0;
  let freedBytes = 0;
  const affectedDirs = new Set();

  for (const row of expired) {
    const absPath = resolveSafeWorkPhotoPath(row.photo_path);
    if (absPath) {
      try {
        await fs.unlink(absPath);
        affectedDirs.add(path.dirname(absPath));
      } catch (err) {
        if (err?.code !== 'ENOENT') {
          console.warn(`[workMediaRetention] Failed to unlink #${row.id}:`, err.message);
          continue;
        }
      }
    }
    await db.selfServiceWork.update({
      where: { id: row.id },
      data: { photo_purged_at: now }
    });
    purgedCount++;
    freedBytes += Number(row.photo_size) || 0;
  }

  for (const dir of affectedDirs) {
    if (dir !== SELF_WORK_MEDIA_ROOT) {
      await fs.rmdir(dir).catch(() => {});
    }
  }

  return { purged_count: purgedCount, freed_bytes: freedBytes, retention_days: safeDays };
}

/**
 * Purge expired iron & storage work photos using separate retention day windows.
 * Deletes physical files only and stamps photo_purged_at; text records remain intact.
 */
export async function purgeExpiredSelfWorkPhotos({
  now = new Date(),
  ironRetentionDays = null,
  storageRetentionDays = null,
  client = prisma
} = {}) {
  const db = client || prisma;
  let ironDays = ironRetentionDays;
  let storageDays = storageRetentionDays;

  if (ironDays === null || storageDays === null) {
    const gs = await db.globalSetting.findUnique({
      where: { id: 1 },
      select: {
        self_work_iron_retention_days: true,
        self_work_storage_retention_days: true
      }
    }).catch(() => null);
    if (ironDays === null) ironDays = gs?.self_work_iron_retention_days ?? 14;
    if (storageDays === null) storageDays = gs?.self_work_storage_retention_days ?? 30;
  }

  const ironRes = await purgeCategory(db, { workType: 'iron', retentionDays: ironDays, now });
  const storageRes = await purgeCategory(db, { workType: 'storage', retentionDays: storageDays, now });

  return {
    iron: ironRes,
    storage: storageRes,
    purged_count: ironRes.purged_count + storageRes.purged_count,
    freed_bytes: ironRes.freed_bytes + storageRes.freed_bytes
  };
}
