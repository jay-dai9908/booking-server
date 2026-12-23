import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import prisma from '../prismaClient.js';
import { dateOnly, toTaipeiDateString } from '../../../shared/time.js';
import { inspectImageBuffer } from '../utils/imageInspect.js';
import {
  signSelfWorkToken,
  verifySelfWorkToken,
  extractSelfWorkTokenFromReq,
  maskCustomerName,
  maskCustomerPhone
} from '../services/selfService/workToken.js';
import {
  resolveSafeWorkPhotoPath,
  saveSelfWorkPhotoBuffer,
  getSelfWorkMediaStats,
  purgeExpiredSelfWorkPhotos
} from '../services/selfService/workMediaRetention.js';
import {
  resolveSafeIronSamplePath,
  saveIronSamplePhotoBuffer,
  deleteIronSamplePhotoFile
} from '../services/selfService/ironSampleStorage.js';
import { ensureDefaultIroningMethods } from '../services/selfService/ironingDefaults.js';

function serializeIronMethod(m, { stripPath = false } = {}) {
  const hasSamplePhoto = Boolean(m?.sample_photo_path);
  const ver = m?.updated_at ? new Date(m.updated_at).getTime() : Date.now();
  const base = { ...m };
  if (stripPath) {
    delete base.sample_photo_path;
  }
  return {
    ...base,
    has_sample_photo: hasSamplePhoto,
    sample_photo_url: hasSamplePhoto ? `/api/self-works/iron-methods/${m.id}/photo?v=${ver}` : null
  };
}

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VALID_WORK_TYPES = new Set(['iron', 'storage']);
const VALID_STATUSES = new Set(['pending', 'done', 'picked_up']);
const PHONE_RE = /^09\d{8}$/;

function parseDataUrlToBuffer(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const match = raw.match(/^data:([^;]+);base64,(.+)$/s);
  const b64 = match ? match[2] : raw;
  try {
    return Buffer.from(b64.trim(), 'base64');
  } catch {
    return null;
  }
}

function serializeWorkPublic(w, isOwnerLoggedIn = false) {
  return {
    id: w.id,
    booking_ref: w.booking_ref,
    session_date: toTaipeiDateString(w.session_date),
    work_type: w.work_type,
    iron_method_id: w.iron_method_id,
    iron_method_name_snapshot: w.iron_method_name_snapshot,
    iron_extra_price_snapshot: w.iron_extra_price_snapshot ?? 0,
    customer_name: isOwnerLoggedIn ? w.customer_name : maskCustomerName(w.customer_name),
    customer_phone: isOwnerLoggedIn ? w.customer_phone : maskCustomerPhone(w.customer_phone),
    assigned_seats_snapshot: Array.isArray(w.assigned_seats_snapshot) ? w.assigned_seats_snapshot : [],
    note: w.note || '',
    has_photo: Boolean(w.photo_path),
    photo_purged: Boolean(w.photo_purged_at),
    photo_url: w.photo_path && !w.photo_purged_at ? `/api/self-works/photo/${w.id}` : null,
    status: w.status,
    staff_note: w.staff_note || '',
    created_at: w.created_at
  };
}

/**
 * Resolve booking + auth context for customer self-work endpoints.
 * Accepts either logged-in booking owner JWT OR valid same-day scoped token.
 */
async function resolveBookingAccess(req, res, bookingRef) {
  const scopedToken = extractSelfWorkTokenFromReq(req);
  let viaToken = false;
  if (scopedToken) {
    const v = verifySelfWorkToken(scopedToken);
    if (!v.valid) {
      res.status(401).json({ error: v.reason === 'expired' ? '連結已過期，請從我的預約開啟' : '無效的連結憑證' });
      return null;
    }
    if (v.ref !== bookingRef) {
      res.status(403).json({ error: '此連結無權存取這筆預約' });
      return null;
    }
    viaToken = true;
  }

  const rows = await prisma.reservation.findMany({
    where: { booking_ref: bookingRef },
    include: {
      session: true,
      user: { select: { id: true, name: true, phone: true } }
    },
    orderBy: { session: { start_time: 'asc' } }
  });
  if (!rows.length) {
    res.status(404).json({ error: '找不到此筆預約' });
    return null;
  }
  const firstRes = rows[0];
  const isOwnerLoggedIn = Boolean(
    req.user &&
      req.user.typ === 'customer' &&
      req.user.role === 'customer' &&
      req.user.id === firstRes.user_id
  );

  if (!isOwnerLoggedIn && !viaToken) {
    res.status(401).json({ error: '請先登入或使用報到通知連結開啟此頁面' });
    return null;
  }

  return { rows, firstRes, isOwnerLoggedIn };
}

/**
 * GET /api/self-works/booking/:bookingRef
 */
export const getBookingSelfWorks = async (req, res) => {
  try {
    const bookingRef = String(req.params.bookingRef || '').trim();
    const access = await resolveBookingAccess(req, res, bookingRef);
    if (!access) return;
    const { firstRes, isOwnerLoggedIn } = access;

    await ensureDefaultIroningMethods(prisma).catch(() => {});

    const [ironMethods, works, gs] = await Promise.all([
      prisma.ironingMethodOption.findMany({
        where: { is_active: true },
        orderBy: [{ extra_price: 'asc' }, { sort_order: 'asc' }, { id: 'asc' }]
      }),
      prisma.selfServiceWork.findMany({
        where: { booking_ref: bookingRef },
        orderBy: { created_at: 'desc' }
      }),
      prisma.globalSetting.findUnique({
        where: { id: 1 },
        select: {
          self_work_show_iron_note: true,
          self_work_show_storage_note: true
        }
      })
    ]);

    const seats = (Array.isArray(firstRes.assigned_seats) ? firstRes.assigned_seats : []).filter(
      (s) => s && !String(s).startsWith('WAIT-')
    );
    const rawName = firstRes.user?.name || '';
    const rawPhone = firstRes.user?.phone || '';

    res.json({
      booking_ref: bookingRef,
      session_date: toTaipeiDateString(firstRes.session.session_date),
      assigned_seats: seats,
      is_logged_in: isOwnerLoggedIn,
      scoped_token: isOwnerLoggedIn ? signSelfWorkToken(bookingRef, firstRes.session.session_date) : null,
      show_iron_note: gs?.self_work_show_iron_note !== false,
      show_storage_note: gs?.self_work_show_storage_note !== false,
      customer_hint: {
        name_masked: maskCustomerName(rawName),
        phone_masked: maskCustomerPhone(rawPhone)
      },
      prefill: isOwnerLoggedIn
        ? { customer_name: rawName, customer_phone: rawPhone }
        : null,
      iron_methods: ironMethods.map((m) => serializeIronMethod(m, { stripPath: true })),
      works: works.map((w) => serializeWorkPublic(w, isOwnerLoggedIn))
    });
  } catch (err) {
    console.error('[selfWorkController] getBookingSelfWorks error:', err);
    res.status(500).json({ error: '無法載入作品資料' });
  }
};

/**
 * POST /api/self-works/booking/:bookingRef
 */
export const createBookingSelfWork = async (req, res) => {
  try {
    const bookingRef = String(req.params.bookingRef || '').trim();
    const access = await resolveBookingAccess(req, res, bookingRef);
    if (!access) return;
    const { firstRes, isOwnerLoggedIn } = access;

    const workType = String(req.body?.work_type || '').trim();
    if (!VALID_WORK_TYPES.has(workType)) {
      return res.status(422).json({ error: '作品類型必須為 iron 或 storage' });
    }

    const customerName = String(req.body?.customer_name || '').trim();
    if (!customerName || customerName.length > 30) {
      return res.status(422).json({ field: 'customer_name', error: '請填寫顧客姓名（1 至 30 字）' });
    }

    const customerPhone = String(req.body?.customer_phone || '').replace(/\D/g, '');
    if (!PHONE_RE.test(customerPhone)) {
      return res.status(422).json({ field: 'customer_phone', error: '請填寫 09 開頭的 10 碼手機號碼' });
    }

    const gs = await prisma.globalSetting.findUnique({
      where: { id: 1 },
      select: {
        self_work_show_iron_note: true,
        self_work_show_storage_note: true
      }
    });
    const noteAllowed = workType === 'iron'
      ? gs?.self_work_show_iron_note !== false
      : gs?.self_work_show_storage_note !== false;

    const noteRaw = noteAllowed && req.body?.note !== undefined && req.body?.note !== null
      ? String(req.body.note).trim()
      : '';
    if (noteAllowed && noteRaw.length > 300) {
      return res.status(422).json({ field: 'note', error: '備註不可超過 300 字' });
    }

    let ironMethodId = null;
    let ironMethodNameSnapshot = null;
    let ironExtraPriceSnapshot = 0;

    if (workType === 'iron') {
      const methodId = Number(req.body?.iron_method_id);
      if (!Number.isInteger(methodId) || methodId <= 0) {
        return res.status(422).json({ field: 'iron_method_id', error: '請選擇一種燙法' });
      }
      const method = await prisma.ironingMethodOption.findFirst({
        where: { id: methodId, is_active: true }
      });
      if (!method) {
        return res.status(422).json({ field: 'iron_method_id', error: '選擇的燙法不存在或已停用' });
      }
      ironMethodId = method.id;
      ironMethodNameSnapshot = method.name;
      ironExtraPriceSnapshot = method.extra_price ?? 0;
    }

    // Validate & store optional photo
    let photoMeta = {};
    const photoDataUrl = req.body?.photo_data_url || req.body?.photo_base64 || null;
    if (photoDataUrl) {
      const buf = parseDataUrlToBuffer(photoDataUrl);
      if (!buf || buf.length === 0) {
        return res.status(422).json({ field: 'photo', error: '圖片資料無效' });
      }
      if (buf.length > MAX_PHOTO_BYTES) {
        return res.status(422).json({ field: 'photo', error: '圖片大小不可超過 2MB' });
      }
      const inspected = inspectImageBuffer(buf);
      if (!inspected || !ALLOWED_MIME.has(inspected.mime)) {
        return res.status(422).json({ field: 'photo', error: '只接受 JPEG、PNG 或 WebP 圖片檔案' });
      }
      photoMeta = await saveSelfWorkPhotoBuffer(buf, inspected.mime, new Date());
    }

    const seats = (Array.isArray(firstRes.assigned_seats) ? firstRes.assigned_seats : []).filter(
      (s) => s && !String(s).startsWith('WAIT-')
    );

    const created = await prisma.selfServiceWork.create({
      data: {
        booking_ref: bookingRef,
        user_id: firstRes.user_id || null,
        session_date: firstRes.session.session_date,
        work_type: workType,
        iron_method_id: ironMethodId,
        iron_method_name_snapshot: ironMethodNameSnapshot,
        iron_extra_price_snapshot: ironExtraPriceSnapshot,
        customer_name: customerName,
        customer_phone: customerPhone,
        assigned_seats_snapshot: seats,
        note: noteAllowed ? (noteRaw || null) : null,
        photo_path: photoMeta.photo_path || null,
        photo_mime: photoMeta.photo_mime || null,
        photo_size: photoMeta.photo_size || null,
        status: 'pending'
      }
    });

    res.status(201).json({
      ok: true,
      work: serializeWorkPublic(created, isOwnerLoggedIn)
    });
  } catch (err) {
    console.error('[selfWorkController] createBookingSelfWork error:', err);
    res.status(500).json({ error: '上傳作品失敗，請稍後再試' });
  }
};

/**
 * GET /api/self-works/photo/:id
 */
export const streamSelfWorkPhoto = async (req, res) => {
  const workId = Number(req.params.id);
  if (!Number.isInteger(workId) || workId <= 0) {
    return res.status(400).json({ error: '無效的作品 ID' });
  }

  try {
    const work = await prisma.selfServiceWork.findUnique({ where: { id: workId } });
    if (!work || !work.photo_path) {
      return res.status(404).json({ error: '找不到照片' });
    }

    const isAdmin = Boolean(req.user && req.user.role === 'admin' && req.user.isVerifiedAdmin);
    const isOwner = Boolean(req.user && req.user.typ === 'customer' && req.user.id === work.user_id);
    const scopedToken = extractSelfWorkTokenFromReq(req);
    const tokenCheck = scopedToken ? verifySelfWorkToken(scopedToken) : { valid: false };
    const isTokenAllowed = tokenCheck.valid && tokenCheck.ref === work.booking_ref;

    if (!isAdmin && !isOwner && !isTokenAllowed) {
      return res.status(403).json({ error: '無權檢視此照片' });
    }

    if (work.photo_purged_at) {
      return res.status(410).json({ error: '照片已超過保存期限並自動清理' });
    }

    const absPath = resolveSafeWorkPhotoPath(work.photo_path);
    if (!absPath) {
      return res.status(403).json({ error: '非法的檔案路徑' });
    }

    const buf = await fs.readFile(absPath).catch((err) => {
      if (err?.code === 'ENOENT') return null;
      throw err;
    });
    if (!buf) {
      return res.status(404).json({ error: '照片檔案不存在' });
    }

    res.setHeader('Content-Type', work.photo_mime || 'image/jpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(buf);
  } catch (err) {
    console.error('[selfWorkController] streamSelfWorkPhoto error:', err);
    res.status(500).json({ error: '讀取照片失敗' });
  }
};

/**
 * GET /api/self-works/admin/list
 */
export const listAdminSelfWorks = async (req, res) => {
  try {
    const startDate = String(req.query.start_date || '').trim();
    const endDate = String(req.query.end_date || '').trim();
    const workType = String(req.query.work_type || '').trim();
    const status = String(req.query.status || '').trim();
    const q = String(req.query.q || '').trim();

    const where = {};
    if (VALID_WORK_TYPES.has(workType)) where.work_type = workType;
    if (VALID_STATUSES.has(status)) where.status = status;

    if (/^\d{4}-\d{2}-\d{2}$/.test(startDate) || /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      where.session_date = {};
      if (/^\d{4}-\d{2}-\d{2}$/.test(startDate)) where.session_date.gte = dateOnly(startDate);
      if (/^\d{4}-\d{2}-\d{2}$/.test(endDate)) where.session_date.lte = dateOnly(endDate);
    }

    if (q) {
      where.OR = [
        { customer_name: { contains: q, mode: 'insensitive' } },
        { customer_phone: { contains: q } },
        { booking_ref: { contains: q, mode: 'insensitive' } },
        { assigned_seats_snapshot: { has: q } },
        { note: { contains: q, mode: 'insensitive' } }
      ];
    }

    const rows = await prisma.selfServiceWork.findMany({
      where,
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      take: 200
    });

    res.json({
      works: rows.map((w) => ({
        ...w,
        session_date: toTaipeiDateString(w.session_date),
        has_photo: Boolean(w.photo_path),
        photo_purged: Boolean(w.photo_purged_at),
        photo_url: w.photo_path && !w.photo_purged_at ? `/api/self-works/photo/${w.id}` : null
      }))
    });
  } catch (err) {
    console.error('[selfWorkController] listAdminSelfWorks error:', err);
    res.status(500).json({ error: '無法載入作品清單' });
  }
};

/**
 * PATCH /api/self-works/admin/:id/status
 */
export const updateAdminSelfWorkStatus = async (req, res) => {
  const workId = Number(req.params.id);
  if (!Number.isInteger(workId) || workId <= 0) {
    return res.status(400).json({ error: '無效的作品 ID' });
  }
  const status = String(req.body?.status || '').trim();
  if (!VALID_STATUSES.has(status)) {
    return res.status(422).json({ error: '狀態必須為 pending、done 或 picked_up' });
  }
  const staffNote = req.body?.staff_note !== undefined ? String(req.body.staff_note || '').trim().slice(0, 300) : undefined;

  try {
    const updated = await prisma.selfServiceWork.update({
      where: { id: workId },
      data: {
        status,
        ...(staffNote !== undefined ? { staff_note: staffNote || null } : {}),
        handled_by: req.user?.name || '管理員',
        handled_at: new Date()
      }
    });
    res.json({
      ok: true,
      work: {
        ...updated,
        session_date: toTaipeiDateString(updated.session_date)
      }
    });
  } catch (err) {
    if (err?.code === 'P2025') return res.status(404).json({ error: '找不到此筆作品紀錄' });
    console.error('[selfWorkController] updateAdminSelfWorkStatus error:', err);
    res.status(500).json({ error: '更新作品狀態失敗' });
  }
};

/**
 * GET /api/self-works/admin/iron-methods
 */
export const listAdminIronMethods = async (_req, res) => {
  try {
    await ensureDefaultIroningMethods(prisma).catch(() => {});
    const methods = await prisma.ironingMethodOption.findMany({
      orderBy: [{ extra_price: 'asc' }, { sort_order: 'asc' }, { id: 'asc' }]
    });
    res.json({ methods: methods.map((m) => serializeIronMethod(m)) });
  } catch (err) {
    console.error('[selfWorkController] listAdminIronMethods error:', err);
    res.status(500).json({ error: '無法載入燙法選項' });
  }
};

/**
 * POST /api/self-works/admin/iron-methods
 */
export const createAdminIronMethod = async (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name || name.length > 20) {
    return res.status(422).json({ error: '燙法名稱必須為 1 至 20 字' });
  }
  const extraPrice = Number(req.body?.extra_price ?? 0);
  if (!Number.isInteger(extraPrice) || extraPrice < 0 || extraPrice > 500) {
    return res.status(422).json({ error: '加價金額必須為 0 至 500 的整數' });
  }
  const sortOrder = Number.isInteger(Number(req.body?.sort_order)) ? Number(req.body.sort_order) : 100;
  const code = String(req.body?.code || `custom_${crypto.randomBytes(3).toString('hex')}`).trim();

  try {
    const created = await prisma.ironingMethodOption.create({
      data: {
        code,
        name,
        extra_price: extraPrice,
        is_popular: Boolean(req.body?.is_popular),
        sort_order: sortOrder,
        is_active: req.body?.is_active !== false
      }
    });
    res.status(201).json({ method: serializeIronMethod(created) });
  } catch (err) {
    if (err?.code === 'P2002') return res.status(409).json({ error: '此燙法代碼已存在' });
    console.error('[selfWorkController] createAdminIronMethod error:', err);
    res.status(500).json({ error: '新增燙法失敗' });
  }
};

/**
 * PUT /api/self-works/admin/iron-methods/:id
 */
export const updateAdminIronMethod = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: '無效的燙法 ID' });
  }
  const data = {};
  if (req.body?.name !== undefined) {
    const name = String(req.body.name || '').trim();
    if (!name || name.length > 20) return res.status(422).json({ error: '燙法名稱必須為 1 至 20 字' });
    data.name = name;
  }
  if (req.body?.extra_price !== undefined) {
    const extraPrice = Number(req.body.extra_price);
    if (!Number.isInteger(extraPrice) || extraPrice < 0 || extraPrice > 500) {
      return res.status(422).json({ error: '加價金額必須為 0 至 500 的整數' });
    }
    data.extra_price = extraPrice;
  }
  if (req.body?.is_popular !== undefined) data.is_popular = Boolean(req.body.is_popular);
  if (req.body?.sort_order !== undefined && Number.isInteger(Number(req.body.sort_order))) {
    data.sort_order = Number(req.body.sort_order);
  }
  if (req.body?.is_active !== undefined) data.is_active = Boolean(req.body.is_active);

  try {
    const updated = await prisma.ironingMethodOption.update({ where: { id }, data });
    res.json({ method: serializeIronMethod(updated) });
  } catch (err) {
    if (err?.code === 'P2025') return res.status(404).json({ error: '找不到此燙法選項' });
    console.error('[selfWorkController] updateAdminIronMethod error:', err);
    res.status(500).json({ error: '更新燙法失敗' });
  }
};

/**
 * DELETE /api/self-works/admin/iron-methods/:id
 */
export const deleteAdminIronMethod = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: '無效的燙法 ID' });
  }
  try {
    const deleted = await prisma.ironingMethodOption.delete({ where: { id } });
    if (deleted?.sample_photo_path) {
      await deleteIronSamplePhotoFile(deleted.sample_photo_path).catch((e) => {
        console.warn('[selfWorkController] delete sample file failed:', e.message);
      });
    }
    res.json({ ok: true });
  } catch (err) {
    if (err?.code === 'P2025') return res.status(404).json({ error: '找不到此燙法選項' });
    console.error('[selfWorkController] deleteAdminIronMethod error:', err);
    res.status(500).json({ error: '刪除燙法失敗' });
  }
};

/**
 * PUT /api/self-works/admin/iron-methods/:id/photo
 */
export const uploadAdminIronMethodPhoto = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: '無效的燙法 ID' });
  }

  const photoDataUrl = req.body?.photo_data_url || req.body?.photo_base64 || null;
  if (!photoDataUrl) {
    return res.status(422).json({ field: 'photo_data_url', error: '請提供樣本圖片資料' });
  }
  const buf = parseDataUrlToBuffer(photoDataUrl);
  if (!buf || buf.length === 0) {
    return res.status(422).json({ field: 'photo_data_url', error: '圖片資料無效' });
  }
  if (buf.length > MAX_PHOTO_BYTES) {
    return res.status(422).json({ field: 'photo_data_url', error: '樣本圖片大小不可超過 2MB' });
  }
  const inspected = inspectImageBuffer(buf);
  if (!inspected || !ALLOWED_MIME.has(inspected.mime)) {
    return res.status(422).json({ field: 'photo_data_url', error: '只接受 JPEG、PNG 或 WebP 圖片檔案' });
  }

  try {
    const existing = await prisma.ironingMethodOption.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: '找不到此燙法選項' });
    }

    const saved = await saveIronSamplePhotoBuffer(buf, inspected.mime);
    let updated;
    try {
      updated = await prisma.ironingMethodOption.update({
        where: { id },
        data: saved
      });
    } catch (dbErr) {
      await deleteIronSamplePhotoFile(saved.sample_photo_path).catch(() => {});
      throw dbErr;
    }

    if (existing.sample_photo_path && existing.sample_photo_path !== saved.sample_photo_path) {
      await deleteIronSamplePhotoFile(existing.sample_photo_path).catch((e) => {
        console.warn('[selfWorkController] cleanup old sample photo failed:', e.message);
      });
    }

    return res.json({ ok: true, method: serializeIronMethod(updated) });
  } catch (err) {
    console.error('[selfWorkController] uploadAdminIronMethodPhoto error:', err);
    return res.status(500).json({ error: '上傳樣本圖片失敗' });
  }
};

/**
 * DELETE /api/self-works/admin/iron-methods/:id/photo
 */
export const deleteAdminIronMethodPhoto = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: '無效的燙法 ID' });
  }

  try {
    const existing = await prisma.ironingMethodOption.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: '找不到此燙法選項' });
    }

    const updated = await prisma.ironingMethodOption.update({
      where: { id },
      data: {
        sample_photo_path: null,
        sample_photo_mime: null,
        sample_photo_size: null
      }
    });

    if (existing.sample_photo_path) {
      await deleteIronSamplePhotoFile(existing.sample_photo_path).catch((e) => {
        console.warn('[selfWorkController] delete sample file failed:', e.message);
      });
    }

    return res.json({ ok: true, method: serializeIronMethod(updated) });
  } catch (err) {
    console.error('[selfWorkController] deleteAdminIronMethodPhoto error:', err);
    return res.status(500).json({ error: '移除樣本圖片失敗' });
  }
};

/**
 * GET /api/self-works/iron-methods/:id/photo (public, no PII)
 */
export const streamIronMethodSamplePhoto = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: '無效的燙法 ID' });
  }

  try {
    const method = await prisma.ironingMethodOption.findUnique({
      where: { id },
      select: { id: true, sample_photo_path: true, sample_photo_mime: true }
    });
    if (!method || !method.sample_photo_path) {
      return res.status(404).json({ error: '找不到燙法樣本圖' });
    }

    const absPath = resolveSafeIronSamplePath(method.sample_photo_path);
    if (!absPath) {
      return res.status(403).json({ error: '非法的檔案路徑' });
    }

    const buf = await fs.readFile(absPath).catch((err) => {
      if (err?.code === 'ENOENT') return null;
      throw err;
    });
    if (!buf) {
      return res.status(404).json({ error: '燙法樣本圖檔案不存在' });
    }

    res.setHeader('Content-Type', method.sample_photo_mime || 'image/jpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.send(buf);
  } catch (err) {
    console.error('[selfWorkController] streamIronMethodSamplePhoto error:', err);
    return res.status(500).json({ error: '讀取燙法樣本圖失敗' });
  }
};

/**
 * GET /api/self-works/admin/media-stats
 */
export const getAdminSelfWorkMediaStats = async (_req, res) => {
  const stats = await getSelfWorkMediaStats(prisma);
  res.json(stats);
};

/**
 * POST /api/self-works/admin/media/purge
 */
export const purgeAdminSelfWorkMedia = async (_req, res) => {
  try {
    const result = await purgeExpiredSelfWorkPhotos({ now: new Date(), client: prisma });
    const stats = await getSelfWorkMediaStats(prisma);
    res.json({ ok: true, ...result, stats });
  } catch (err) {
    console.error('[selfWorkController] purgeAdminSelfWorkMedia error:', err);
    res.status(500).json({ error: '清理逾期圖片失敗' });
  }
};
