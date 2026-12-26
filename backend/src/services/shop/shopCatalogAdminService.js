// @ts-check
import { Prisma } from '@prisma/client';
import prisma from '../../prismaClient.js';
import { sanitizeGlobalSetting } from '../../utils/sanitizeGlobalSetting.js';
import auditService from '../audit/auditService.js';
import { isSafeHttpUrl, safeHttpUrl } from '../../../../shared/safeUrl.js';
import { getAdminDeviceInfo } from '../../utils/deviceParser.js';
import { diffFields, maskBankAccountsForAudit } from '../audit/settingAudit.js';

/** @typedef {import('express').Request & { user?: { id?: number | null; name?: string | null } }} AdminReq */
/** @typedef {{ status?: number; message?: string }} HttpLikeError */

/**
 * @param {unknown} val
 * @returns {unknown}
 */
export function normalizeBankAccountsForAudit(val) {
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? maskBankAccountsForAudit(parsed) : val;
    } catch {
      return val;
    }
  }
  return Array.isArray(val) ? maskBankAccountsForAudit(val) : (val ?? null);
}

/**
 * Admin: Payment Methods CRUD & Settings
 * @param {import('express').Request} _req
 * @param {import('express').Response} res
 */
export const getAdminPaymentMethods = async (_req, res) => {
  try {
    const methods = await prisma.paymentMethodConfig.findMany({
      orderBy: [{ sort_order: 'asc' }, { id: 'asc' }]
    });
    const globalSetting = await prisma.globalSetting.findUnique({ where: { id: 1 } });

    res.json({
      payment_methods: methods,
      settings: {
        shop_enabled: globalSetting?.shop_enabled ?? true,
        show_shop_button: globalSetting?.show_shop_button ?? globalSetting?.shop_enabled ?? true,
        shop_deposit_deadline_days: globalSetting?.shop_deposit_deadline_days ?? 2,
        shop_default_arrival_note: globalSetting?.shop_default_arrival_note || '',
        shop_enable_shipping: !!globalSetting?.shop_enable_shipping,
        shop_shipping_fee: globalSetting?.shop_shipping_fee ?? 60,
        official_line_url: globalSetting?.official_line_url || 'https://lin.ee/vsZhRW5',
        bead_colors_json: Array.isArray(globalSetting?.bead_colors_json) ? globalSetting.bead_colors_json : []
      }
    });
  } catch {
    res.status(500).json({ error: '獲取付款設定失敗' });
  }
};

/**
 * @param {AdminReq} req
 * @param {import('express').Response} res
 */
export const updateAdminPaymentMethod = async (req, res) => {
  const { id } = req.params;
  const {
    name,
    is_enabled,
    enabled_for_shop,
    enabled_for_self_service,
    display_instructions,
    bank_accounts_json,
    require_last5,
    show_line_verify_btn,
    sort_order
  } = req.body;

  const staffName = req.user?.name || '門市人員';
  const staffId = req.user?.id || null;
  const deviceInfo = getAdminDeviceInfo(req);

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const methodId = parseInt(String(id), 10);
      const before = await tx.paymentMethodConfig.findUnique({ where: { id: methodId } });
      if (!before) {
        /** @type {HttpLikeError & Error} */
        const err = new Error('找不到該付款方式');
        err.status = 404;
        throw err;
      }

      const row = await tx.paymentMethodConfig.update({
        where: { id: methodId },
        data: {
          ...(name !== undefined ? { name } : {}),
          ...(is_enabled !== undefined ? { is_enabled: Boolean(is_enabled) } : {}),
          ...(enabled_for_shop !== undefined ? { enabled_for_shop: Boolean(enabled_for_shop) } : {}),
          ...(enabled_for_self_service !== undefined
            ? { enabled_for_self_service: Boolean(enabled_for_self_service) }
            : {}),
          ...(display_instructions !== undefined ? { display_instructions } : {}),
          ...(bank_accounts_json !== undefined ? { bank_accounts_json } : {}),
          ...(require_last5 !== undefined ? { require_last5: Boolean(require_last5) } : {}),
          ...(show_line_verify_btn !== undefined ? { show_line_verify_btn: Boolean(show_line_verify_btn) } : {}),
          ...(sort_order !== undefined ? { sort_order: parseInt(String(sort_order), 10) || 0 } : {})
        }
      });

      const auditKeys = [
        'name',
        'is_enabled',
        'enabled_for_shop',
        'enabled_for_self_service',
        'display_instructions',
        'bank_accounts_json',
        'require_last5',
        'show_line_verify_btn',
        'sort_order'
      ];
      const beforeRec = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (before));
      const rowRec = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (row));
      /** @type {Record<string, unknown>} */
      const beforeAudit = {};
      /** @type {Record<string, unknown>} */
      const afterAudit = {};
      for (const k of auditKeys) {
        if (k === 'bank_accounts_json') {
          beforeAudit[k] = normalizeBankAccountsForAudit(beforeRec[k]);
          afterAudit[k] = normalizeBankAccountsForAudit(rowRec[k]);
        } else {
          beforeAudit[k] = beforeRec[k] ?? null;
          afterAudit[k] = rowRec[k] ?? null;
        }
      }
      const { beforeChanged, afterChanged, changedKeys } = diffFields(beforeAudit, afterAudit);
      if (changedKeys.length > 0) {
        await auditService.log(tx, {
          event_type: 'shop_payment_method_changed',
          category: 'setting',
          target_type: 'payment_method',
          target_ref: row.code,
          summary: `修改付款方式「${row.name}」：${changedKeys.join('、')}`,
          before_json: beforeChanged,
          after_json: afterChanged,
          staff_name: staffName,
          staff_id: staffId,
          device_id: deviceInfo.device_id,
          device_label: deviceInfo.device_label
        });
      }

      return row;
    });

    res.json({ message: '付款方式已更新', method: updated });
  } catch (error) {
    const httpErr = /** @type {HttpLikeError} */ (error);
    if (httpErr?.status) return res.status(httpErr.status).json({ error: httpErr.message });
    res.status(500).json({ error: '更新付款方式失敗' });
  }
};

/**
 * @param {AdminReq} req
 * @param {import('express').Response} res
 */
export const updateShopGlobalSettings = async (req, res) => {
  const {
    shop_enabled,
    show_shop_button,
    shop_deposit_deadline_days,
    shop_default_arrival_note,
    shop_enable_shipping,
    shop_shipping_fee,
    official_line_url,
    bead_colors_json
  } = req.body;

  const staffName = req.user?.name || '門市人員';
  const staffId = req.user?.id || null;
  const deviceInfo = getAdminDeviceInfo(req);

  try {
    /** @type {Record<string, unknown>} */
    const dataToUpdate = {};
    if (shop_enabled !== undefined) dataToUpdate.shop_enabled = Boolean(shop_enabled);
    if (show_shop_button !== undefined) dataToUpdate.show_shop_button = Boolean(show_shop_button);
    if (shop_deposit_deadline_days !== undefined) {
      dataToUpdate.shop_deposit_deadline_days = Math.max(1, parseInt(String(shop_deposit_deadline_days), 10) || 2);
    }
    if (shop_default_arrival_note !== undefined) dataToUpdate.shop_default_arrival_note = shop_default_arrival_note;
    if (shop_enable_shipping !== undefined) dataToUpdate.shop_enable_shipping = Boolean(shop_enable_shipping);
    if (shop_shipping_fee !== undefined) dataToUpdate.shop_shipping_fee = Math.max(0, parseInt(String(shop_shipping_fee), 10) || 0);
    if (official_line_url !== undefined) {
      if (official_line_url !== null && (typeof official_line_url !== 'string' || (official_line_url.trim() && !isSafeHttpUrl(official_line_url)))) {
        return res.status(422).json({ code: 'INVALID_URL', error: '網址必須以 http:// 或 https:// 開頭' });
      }
      dataToUpdate.official_line_url = safeHttpUrl(official_line_url, null);
    }
    if (bead_colors_json !== undefined) {
      dataToUpdate.bead_colors_json = /** @type {Prisma.InputJsonValue} */ (Array.isArray(bead_colors_json) ? bead_colors_json : []);
    }

    const setting = await prisma.$transaction(async (tx) => {
      const before = await tx.globalSetting.findUnique({ where: { id: 1 } });
      const row = await tx.globalSetting.upsert({
        where: { id: 1 },
        update: dataToUpdate,
        create: { id: 1, ...dataToUpdate }
      });

      const beforeRec = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (before || {}));
      const { beforeChanged, afterChanged, changedKeys } = diffFields(beforeRec, dataToUpdate);
      if (changedKeys.length > 0) {
        await auditService.log(tx, {
          event_type: 'shop_setting_changed',
          category: 'setting',
          target_type: 'shop_setting',
          target_ref: '1',
          summary: `修改商城全域設定：${changedKeys.join('、')}`,
          before_json: beforeChanged,
          after_json: afterChanged,
          staff_name: staffName,
          staff_id: staffId,
          device_id: deviceInfo.device_id,
          device_label: deviceInfo.device_label
        });
      }

      return row;
    });

    res.json({ message: '預購商城全域設定已儲存', setting: sanitizeGlobalSetting(setting) });
  } catch {
    res.status(500).json({ error: '儲存設定失敗' });
  }
};

/**
 * Admin: Products CRUD
 * @param {import('express').Request} _req
 * @param {import('express').Response} res
 */
export const getAdminProducts = async (_req, res) => {
  try {
    const products = await prisma.product.findMany({
      orderBy: [{ sort_order: 'asc' }, { id: 'asc' }]
    });
    res.json(products);
  } catch {
    res.status(500).json({ error: '獲取商品列表失敗' });
  }
};

/**
 * @param {AdminReq} req
 * @param {import('express').Response} res
 */
export const createAdminProduct = async (req, res) => {
  const {
    code,
    name,
    category = 'bundle',
    description,
    image_url,
    images_json,
    price,
    is_preorder = true,
    deposit_amount = 600,
    estimated_arrival_text,
    allow_wish_input = false,
    wish_input_placeholder,
    bonus_pass_plan_code,
    tier_pricing,
    tier_discount_mode = 'combined',
    visibility_status = 'ACTIVE',
    sort_order = 0
  } = req.body;

  if (!code || !name || price === undefined) {
    return res.status(400).json({ error: '商品代碼、名稱與售價為必填欄位' });
  }

  const staffName = req.user?.name || '門市人員';
  const staffId = req.user?.id || null;
  const deviceInfo = getAdminDeviceInfo(req);

  try {
    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.product.create({
        data: {
          code: String(code).trim(),
          name: String(name).trim(),
          category,
          description,
          image_url: image_url || (Array.isArray(images_json) && images_json[0] ? images_json[0] : null),
          images_json: Array.isArray(images_json) ? /** @type {Prisma.InputJsonValue} */ (images_json) : Prisma.DbNull,
          price: parseInt(String(price), 10) || 0,
          is_preorder: Boolean(is_preorder),
          deposit_amount: parseInt(String(deposit_amount), 10) || 0,
          estimated_arrival_text,
          allow_wish_input: Boolean(allow_wish_input),
          wish_input_placeholder,
          bonus_pass_plan_code,
          tier_pricing: tier_pricing ? /** @type {Prisma.InputJsonValue} */ (tier_pricing) : Prisma.DbNull,
          tier_discount_mode: tier_discount_mode === 'per_color' ? 'per_color' : 'combined',
          visibility_status,
          sort_order: parseInt(String(sort_order), 10) || 0
        }
      });

      await auditService.log(tx, {
        event_type: 'product_created',
        category: 'shop',
        target_type: 'product',
        target_ref: row.code,
        summary: `新增商品「${row.name}」(${row.code})`,
        after_json: {
          code: row.code,
          name: row.name,
          category: row.category,
          price: row.price,
          deposit_amount: row.deposit_amount,
          visibility_status: row.visibility_status
        },
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo.device_id,
        device_label: deviceInfo.device_label
      });

      return row;
    });

    res.json({ message: '商品建立成功！', product: created });
  } catch (error) {
    console.error('createAdminProduct error:', error);
    const msg = error instanceof Error ? error.message : '建立商品失敗';
    res.status(500).json({ error: msg || '建立商品失敗' });
  }
};

/**
 * @param {AdminReq} req
 * @param {import('express').Response} res
 */
export const updateAdminProduct = async (req, res) => {
  const { id } = req.params;
  const updateData = /** @type {Record<string, unknown>} */ ({ ...req.body });
  delete updateData.id;
  delete updateData.created_at;
  delete updateData.updated_at;
  delete updateData.items;

  if (updateData.price !== undefined) updateData.price = parseInt(String(updateData.price), 10) || 0;
  if (updateData.deposit_amount !== undefined) updateData.deposit_amount = parseInt(String(updateData.deposit_amount), 10) || 0;
  if (updateData.sort_order !== undefined) updateData.sort_order = parseInt(String(updateData.sort_order), 10) || 0;
  if (updateData.tier_discount_mode !== undefined) {
    updateData.tier_discount_mode = updateData.tier_discount_mode === 'per_color' ? 'per_color' : 'combined';
  }
  if (Array.isArray(updateData.images_json) && updateData.images_json.length > 0 && !updateData.image_url) {
    updateData.image_url = updateData.images_json[0];
  }

  const staffName = req.user?.name || '門市人員';
  const staffId = req.user?.id || null;
  const deviceInfo = getAdminDeviceInfo(req);

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const productId = parseInt(String(id), 10);
      const before = await tx.product.findUnique({ where: { id: productId } });
      if (!before) {
        /** @type {HttpLikeError & Error} */
        const err = new Error('找不到該商品');
        err.status = 404;
        throw err;
      }

      const row = await tx.product.update({
        where: { id: productId },
        data: updateData
      });

      const beforeRec = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (before));
      const { beforeChanged, afterChanged, changedKeys } = diffFields(beforeRec, updateData);
      if (changedKeys.length > 0) {
        await auditService.log(tx, {
          event_type: 'product_updated',
          category: 'shop',
          target_type: 'product',
          target_ref: row.code,
          summary: `修改商品「${row.name}」(${row.code})：${changedKeys.join('、')}`,
          before_json: beforeChanged,
          after_json: afterChanged,
          staff_name: staffName,
          staff_id: staffId,
          device_id: deviceInfo.device_id,
          device_label: deviceInfo.device_label
        });
      }

      return row;
    });

    res.json({ message: '商品更新成功！', product: updated });
  } catch (error) {
    console.error('updateAdminProduct error:', error);
    const httpErr = /** @type {HttpLikeError} */ (error);
    if (httpErr?.status) return res.status(httpErr.status).json({ error: httpErr.message });
    res.status(500).json({ error: '更新商品失敗' });
  }
};
