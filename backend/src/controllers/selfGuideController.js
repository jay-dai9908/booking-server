import crypto from 'crypto';
import prisma from '../prismaClient.js';
import { ensureKioskSetting } from './dailySettingController.js';
import { mergeGuideConfig } from './kioskSettingController.js';
import { inspectImageBuffer } from '../utils/imageInspect.js';
import { safeHttpUrl } from '../../../shared/safeUrl.js';
import { getActiveLayoutForDate } from '../services/seating/layoutService.js';
import { buildFloorMap } from '../../../shared/floorMap.js';
import auditService from '../services/audit/auditService.js';
import { getAdminDeviceInfo } from '../utils/deviceParser.js';

export const SELF_GUIDE_SLOT_KEYS = Object.freeze([
  'IMG-01',
  'IMG-02',
  'IMG-03',
  'IMG-04',
  'IMG-05',
  'IMG-06',
  'EXT-01',
  'EXT-02',
  'EXT-03'
]);
export const SELF_GUIDE_SLOT_SET = new Set(SELF_GUIDE_SLOT_KEYS);
export const MAX_GUIDE_ASSET_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const SLOT_TITLES = {
  'IMG-01': '自助器材區位置與拿取品項',
  'IMG-02': '拼豆牆取豆與倒回相同色號示範',
  'IMG-03': '智能板桌面擺放與電源開關示意',
  'IMG-04': '燙豆區作品擺放方式（連同底板＋手機上傳燙法）',
  'IMG-05': '店內大門「開門按鈕」特寫位置',
  'IMG-06': '門口報到機「掃碼口位置＋輸入手機鍵」實景',
  'EXT-01': '5F 電梯廳全景導引',
  'EXT-02': '5F 第 1 扇綠色 EXIT 門：女洗手間',
  'EXT-03': '5F 第 2 扇綠色 EXIT 門：垃圾桶區與男洗手間'
};

function buildAssetUrl(slotKey, sha256) {
  return `/api/kiosk/files/guide/${slotKey}/${sha256}`;
}

/**
 * GET /api/kiosk/public/self-guide
 * 免登入公開端點：僅回傳進店引導設定、圖片 URL、公開門市資訊與座位圖版本 URL
 */
export const getPublicSelfGuideHandler = async (req, res) => {
  try {
    const now = new Date();
    const [kioskSetting, assetRows, globalSetting] = await Promise.all([
      ensureKioskSetting(prisma),
      prisma.selfGuideAsset.findMany({
        select: { slot_key: true, sha256: true }
      }),
      prisma.globalSetting.findUnique({
        where: { id: 1 },
        select: {
          store_address: true,
          store_phone: true,
          store_map_url: true,
          official_line_url: true,
          line_button_url: true,
          store_hours_text: true,
          seat_layout_enabled: true
        }
      })
    ]);

    const assets = {};
    for (const row of assetRows) {
      if (SELF_GUIDE_SLOT_SET.has(row.slot_key) && row.sha256) {
        assets[row.slot_key] = buildAssetUrl(row.slot_key, row.sha256);
      }
    }

    let floorMapUrl = null;
    if (globalSetting?.seat_layout_enabled) {
      const activeLayout = await getActiveLayoutForDate(prisma, now);
      if (activeLayout && activeLayout.id && activeLayout.status === 'published') {
        const floorMap = buildFloorMap(activeLayout);
        floorMapUrl = `/api/kiosk/files/floor-map/${floorMap.version}.json`;
      }
    }

    const lineUrlRaw =
      (kioskSetting?.line_url && kioskSetting.line_url.trim()) ||
      globalSetting?.official_line_url ||
      globalSetting?.line_button_url ||
      '';

    return res.json({
      guide_config: mergeGuideConfig(kioskSetting?.guide_config_json),
      assets,
      store: {
        address: (globalSetting?.store_address || '').trim(),
        phone: (globalSetting?.store_phone || '').trim(),
        map_url: safeHttpUrl(globalSetting?.store_map_url, '') || '',
        line_url: safeHttpUrl(lineUrlRaw, '') || '',
        line_id: (kioskSetting?.line_id || '').trim(),
        hours_text: (globalSetting?.store_hours_text || '').trim()
      },
      floor_map_url: floorMapUrl
    });
  } catch (err) {
    console.error('[selfGuideController] getPublicSelfGuideHandler error:', err);
    return res.status(500).json({ error: '無法讀取半自助進店引導資料' });
  }
};

/**
 * GET /api/kiosk/files/guide/:slotKey/:sha256
 * 公開圖檔下載（強快取 immutable，嚴檢 slot_key 白名單與 sha256）
 */
export const getSelfGuideFileHandler = async (req, res) => {
  const slotKey = String(req.params.slotKey || '').trim();
  const sha = String(req.params.sha256 || '').trim();

  if (!SELF_GUIDE_SLOT_SET.has(slotKey)) {
    return res.status(400).json({ error: 'INVALID_SLOT_KEY', message: '不支援的引導圖片槽位' });
  }
  if (!sha) {
    return res.status(404).json({ error: 'GUIDE_ASSET_NOT_FOUND' });
  }

  try {
    const asset = await prisma.selfGuideAsset.findUnique({
      where: { slot_key: slotKey }
    });
    if (!asset || asset.sha256 !== sha) {
      return res.status(404).json({ error: 'GUIDE_ASSET_NOT_FOUND' });
    }

    res.setHeader('Content-Type', asset.mime);
    res.setHeader('Content-Length', asset.bytes.length);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('ETag', `"${asset.sha256}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.end(asset.bytes);
  } catch (err) {
    console.error('[selfGuideController] getSelfGuideFileHandler error:', err);
    return res.status(500).json({ error: '讀取引導圖片失敗' });
  }
};

/**
 * GET /api/kiosk/admin/guide-assets
 * 後台取得全部 9 個槽位之圖片狀態
 */
export const listAdminGuideAssetsHandler = async (req, res) => {
  try {
    const rows = await prisma.selfGuideAsset.findMany({
      select: {
        slot_key: true,
        title: true,
        mime: true,
        sha256: true,
        updated_at: true
      }
    });
    const byKey = new Map(rows.map((r) => [r.slot_key, r]));
    const slots = SELF_GUIDE_SLOT_KEYS.map((slotKey) => {
      const row = byKey.get(slotKey);
      return {
        slot_key: slotKey,
        uploaded: Boolean(row),
        title: row?.title || SLOT_TITLES[slotKey] || slotKey,
        mime: row?.mime || null,
        sha256: row?.sha256 || null,
        url: row ? buildAssetUrl(slotKey, row.sha256) : null,
        updated_at: row?.updated_at || null
      };
    });
    return res.json({ ok: true, slots });
  } catch (err) {
    console.error('[selfGuideController] listAdminGuideAssetsHandler error:', err);
    return res.status(500).json({ error: '讀取進店引導圖片清單失敗' });
  }
};

/**
 * PUT /api/kiosk/admin/guide-assets/:slotKey
 * 後台上傳或覆寫單一槽位圖片（express.raw 上限 2MB，嚴格驗 magic bytes）
 */
export const uploadAdminGuideAssetHandler = async (req, res) => {
  const slotKey = String(req.params.slotKey || '').trim();
  if (!SELF_GUIDE_SLOT_SET.has(slotKey)) {
    return res.status(400).json({ error: 'INVALID_SLOT_KEY', message: '不支援的引導圖片槽位' });
  }

  const buffer = Buffer.isBuffer(req.body) ? req.body : null;
  if (!buffer || buffer.length === 0) {
    return res.status(422).json({ error: 'GUIDE_ASSET_EMPTY', message: '請提供有效的圖片二進位資料' });
  }
  if (buffer.length > MAX_GUIDE_ASSET_BYTES) {
    return res.status(413).json({ error: 'GUIDE_ASSET_TOO_LARGE', message: '圖片檔案不可超過 2 MB' });
  }

  const meta = inspectImageBuffer(buffer);
  if (!meta || !ALLOWED_IMAGE_MIMES.has(meta.mime)) {
    return res.status(422).json({
      error: 'GUIDE_ASSET_INVALID_IMAGE',
      message: '僅支援有效的 JPEG、PNG 或 WebP 圖片檔案'
    });
  }

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const titleQuery = typeof req.query?.title === 'string' ? req.query.title.trim().slice(0, 80) : '';
  const title = titleQuery || SLOT_TITLES[slotKey] || slotKey;

  try {
    const deviceInfo = getAdminDeviceInfo(req);
    const saved = await prisma.$transaction(async (tx) => {
      const record = await tx.selfGuideAsset.upsert({
        where: { slot_key: slotKey },
        update: {
          title,
          mime: meta.mime,
          sha256,
          bytes: buffer
        },
        create: {
          slot_key: slotKey,
          title,
          mime: meta.mime,
          sha256,
          bytes: buffer
        },
        select: {
          slot_key: true,
          title: true,
          mime: true,
          sha256: true,
          updated_at: true
        }
      });

      await auditService.log(tx, {
        event_type: 'self_guide_asset_uploaded',
        category: 'setting',
        target_type: 'self_guide_asset',
        target_ref: slotKey,
        summary: `上傳半自助進店引導圖片：${slotKey}（${title}）`,
        after_json: { slot_key: slotKey, mime: meta.mime, sha256, size: buffer.length },
        staff_name: req.user?.name || '管理員',
        staff_id: req.user?.id || null,
        device_id: deviceInfo?.device_id || null,
        device_label: deviceInfo?.device_label || '後台'
      });

      return record;
    });

    return res.json({
      ok: true,
      asset: {
        slot_key: saved.slot_key,
        uploaded: true,
        title: saved.title,
        mime: saved.mime,
        sha256: saved.sha256,
        size: buffer.length,
        url: buildAssetUrl(saved.slot_key, saved.sha256),
        updated_at: saved.updated_at
      }
    });
  } catch (err) {
    console.error('[selfGuideController] uploadAdminGuideAssetHandler error:', err);
    return res.status(500).json({ error: '上傳進店引導圖片失敗' });
  }
};

/**
 * DELETE /api/kiosk/admin/guide-assets/:slotKey
 * 後台刪除單一槽位圖片，恢復系統預設樣式
 */
export const deleteAdminGuideAssetHandler = async (req, res) => {
  const slotKey = String(req.params.slotKey || '').trim();
  if (!SELF_GUIDE_SLOT_SET.has(slotKey)) {
    return res.status(400).json({ error: 'INVALID_SLOT_KEY', message: '不支援的引導圖片槽位' });
  }

  try {
    const deviceInfo = getAdminDeviceInfo(req);
    const deleted = await prisma.$transaction(async (tx) => {
      const existing = await tx.selfGuideAsset.findUnique({
        where: { slot_key: slotKey },
        select: { slot_key: true, title: true, sha256: true }
      });
      if (!existing) return false;

      await tx.selfGuideAsset.delete({ where: { slot_key: slotKey } });
      await auditService.log(tx, {
        event_type: 'self_guide_asset_deleted',
        category: 'setting',
        target_type: 'self_guide_asset',
        target_ref: slotKey,
        summary: `移除半自助進店引導圖片恢復預設：${slotKey}`,
        before_json: { slot_key: slotKey, sha256: existing.sha256 },
        staff_name: req.user?.name || '管理員',
        staff_id: req.user?.id || null,
        device_id: deviceInfo?.device_id || null,
        device_label: deviceInfo?.device_label || '後台'
      });
      return true;
    });

    return res.json({ ok: true, slot_key: slotKey, deleted });
  } catch (err) {
    console.error('[selfGuideController] deleteAdminGuideAssetHandler error:', err);
    return res.status(500).json({ error: '移除進店引導圖片失敗' });
  }
};
