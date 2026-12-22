import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Isolated permanent directory; MUST NEVER be touched by workMediaRetention.js
export const IRON_METHOD_SAMPLE_ROOT = path.resolve(__dirname, '../../../uploads/iron-method-samples');

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
};

/**
 * Resolve relative filename strictly inside IRON_METHOD_SAMPLE_ROOT (prevents path traversal).
 */
export function resolveSafeIronSamplePath(relativePath) {
  if (!relativePath || typeof relativePath !== 'string') return null;
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('..')) return null;
  const resolved = path.resolve(IRON_METHOD_SAMPLE_ROOT, normalized);
  const rootWithSep = IRON_METHOD_SAMPLE_ROOT.endsWith(path.sep)
    ? IRON_METHOD_SAMPLE_ROOT
    : `${IRON_METHOD_SAMPLE_ROOT}${path.sep}`;
  if (!resolved.startsWith(rootWithSep)) return null;
  return resolved;
}

/**
 * Save verified sample image buffer into backend/uploads/iron-method-samples/<uuid>.<ext>.
 */
export async function saveIronSamplePhotoBuffer(buffer, mime = 'image/jpeg') {
  const cleanMime = String(mime || 'image/jpeg').split(';')[0].trim().toLowerCase();
  const ext = MIME_TO_EXT[cleanMime] || 'jpg';
  const filename = `${crypto.randomUUID()}.${ext}`;
  const absPath = resolveSafeIronSamplePath(filename);
  if (!absPath) {
    throw new Error('Invalid iron method sample photo path');
  }
  await fs.mkdir(IRON_METHOD_SAMPLE_ROOT, { recursive: true });
  await fs.writeFile(absPath, buffer);
  return {
    sample_photo_path: filename,
    sample_photo_mime: cleanMime,
    sample_photo_size: buffer.length
  };
}

/**
 * Safely delete an existing sample photo file if present.
 */
export async function deleteIronSamplePhotoFile(relativePath) {
  const absPath = resolveSafeIronSamplePath(relativePath);
  if (!absPath) return false;
  try {
    await fs.unlink(absPath);
    return true;
  } catch (err) {
    if (err?.code === 'ENOENT') return false;
    throw err;
  }
}
