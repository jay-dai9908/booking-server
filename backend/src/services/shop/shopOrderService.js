// @ts-check
import prisma from '../../prismaClient.js';
import auditService from '../audit/auditService.js';
import { safeHttpUrl } from '../../../../shared/safeUrl.js';
import { buildOrderPaymentInfo } from './orderPaymentInfo.js';

/** @typedef {import('express').Request & { user?: { id?: number | null; name?: string | null } }} AuthReq */

/**
 * Public: Get active products for customer shop
 * @param {import('express').Request} _req
 * @param {import('express').Response} res
 */
export const getPublicProducts = async (_req, res) => {
  try {
    const products = await prisma.product.findMany({
      where: {
        visibility_status: { not: 'HIDDEN' }
      },
      orderBy: [{ sort_order: 'asc' }, { id: 'asc' }]
    });
    res.json(products);
  } catch (error) {
    console.error('getPublicProducts error:', error);
    res.status(500).json({ error: '獲取商品列表失敗' });
  }
};

/**
 * Public: Get enabled payment methods
 * @param {import('express').Request} _req
 * @param {import('express').Response} res
 */
export const getPublicPaymentMethods = async (_req, res) => {
  try {
    const [methods, poolCountsRaw, globalSetting] = await Promise.all([
      prisma.paymentMethodConfig.findMany({
        where: { is_enabled: true, enabled_for_shop: true },
        orderBy: [{ sort_order: 'asc' }, { id: 'asc' }]
      }),
      prisma.oneTimeAccountPool.groupBy({
        by: ['payment_method_code'],
        where: { status: 'AVAILABLE' },
        _count: { _all: true }
      }),
      prisma.globalSetting.findUnique({ where: { id: 1 } })
    ]);

    const countByCode = new Map(poolCountsRaw.map((row) => [row.payment_method_code, row._count._all]));
    /** @type {Record<string, number>} */
    const pool_available_counts = {};
    for (const m of methods) {
      if (m.method_type === 'POOL_ACCOUNT') {
        pool_available_counts[m.code] = countByCode.get(m.code) || 0;
      }
    }
    const ctbcPoolAvailableCount = countByCode.get('ctbc_pool') || 0;

    res.json({
      payment_methods: methods,
      pool_available_counts,
      ctbc_pool_available_count: ctbcPoolAvailableCount,
      deposit_deadline_days: globalSetting?.shop_deposit_deadline_days ?? 2,
      official_line_url: safeHttpUrl(globalSetting?.official_line_url || globalSetting?.line_button_url, null),
      line_button_url: safeHttpUrl(globalSetting?.line_button_url || globalSetting?.official_line_url, null),
      enable_shipping: !!globalSetting?.shop_enable_shipping,
      shipping_fee: globalSetting?.shop_shipping_fee ?? 60,
      default_arrival_note: globalSetting?.shop_default_arrival_note || '',
      bead_colors_json: Array.isArray(globalSetting?.bead_colors_json) ? globalSetting.bead_colors_json : []
    });
  } catch (error) {
    console.error('getPublicPaymentMethods error:', error);
    res.status(500).json({ error: '獲取付款方式失敗' });
  }
};

/**
 * @param {AuthReq} req
 * @param {import('express').Response} res
 * @param {{ actor: 'customer' | 'admin' }} opts
 */
async function updateRemittanceLast5Core(req, res, { actor }) {
  const { id } = req.params;
  const userId = req.user?.id;
  const { remittance_last5 } = req.body;
  const isAdmin = actor === 'admin';

  if (!remittance_last5 || !String(remittance_last5).trim()) {
    return res.status(400).json({ error: '請輸入匯款末五碼' });
  }

  const orderId = parseInt(String(id), 10);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return res.status(404).json({ error: '找不到該筆預購訂單' });
  }

  const cleanLast5 = String(remittance_last5).trim();

  try {
    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.productOrder.findUnique({
        where: { id: orderId }
      });

      if (!order) {
        return { status: 404, body: { error: '找不到該筆預購訂單' } };
      }

      if (!isAdmin && order.user_id !== userId) {
        return { status: 403, body: { error: '無權限修改此訂單' } };
      }

      if (!isAdmin && !/^\d{5}$/.test(cleanLast5)) {
        return { status: 400, body: { error: '帳號末五碼必須是 5 位數字' } };
      }

      if (!isAdmin && order.order_status === 'cancelled') {
        return { status: 409, body: { error: '這筆訂單已取消' } };
      }

      if (!isAdmin && ['deposit_verified', 'fully_paid', 'refunded'].includes(order.payment_status)) {
        return { status: 409, body: { error: '這筆已對帳完成，不能修改末五碼' } };
      }

      if (!isAdmin && !['pending_payment', 'reported_pending_verify'].includes(order.payment_status)) {
        return { status: 409, body: { error: '已核對的訂單不能修改末五碼' } };
      }

      if (
        !isAdmin &&
        order.payment_status === 'pending_payment' &&
        order.payment_deadline &&
        new Date(order.payment_deadline).getTime() < Date.now()
      ) {
        return {
          status: 409,
          body: {
            code: 'PREPAY_DEADLINE_PASSED',
            error: '已超過付款期限，無法線上回報。如果已經匯款，請用 LINE 聯絡我們'
          }
        };
      }

      const nextPaymentStatus = order.payment_status === 'pending_payment'
        ? 'reported_pending_verify'
        : order.payment_status;

      let updated;
      if (!isAdmin) {
        const upd = await tx.productOrder.updateMany({
          where: {
            id: order.id,
            user_id: /** @type {number} */ (userId),
            order_status: { not: 'cancelled' },
            payment_status: order.payment_status
          },
          data: {
            remittance_last5: cleanLast5,
            remittance_reported_at: new Date(),
            payment_status: nextPaymentStatus
          }
        });
        if (upd.count === 0) {
          return { status: 409, body: { error: '訂單狀態已變更，請重新整理後再試' } };
        }
        updated = await tx.productOrder.findUnique({ where: { id: order.id } });
      } else {
        updated = await tx.productOrder.update({
          where: { id: order.id },
          data: {
            remittance_last5: cleanLast5,
            remittance_reported_at: new Date(),
            payment_status: nextPaymentStatus
          }
        });

        await auditService.log(tx, {
          booking_ref: order.order_ref,
          event_type: 'shop_remittance_updated',
          category: 'shop',
          summary: `後台更新商城訂單 ${order.order_ref} 匯款末五碼`,
          before_json: { remittance_last5: order.remittance_last5, payment_status: order.payment_status },
          after_json: { remittance_last5: updated.remittance_last5, payment_status: updated.payment_status },
          staff_name: req.user?.name || '店員',
          staff_id: req.user?.id || null,
          device_label: undefined
        });
      }

      const sanitizedUpdated = /** @type {Record<string, unknown>} */ ({ ...updated });
      if (!isAdmin) {
        delete sanitizedUpdated.admin_note;
      }

      return {
        status: 200,
        body: {
          message: '匯款末五碼已成功回填！門市人員將於確認入帳後更新狀態。',
          order: sanitizedUpdated
        }
      };
    });

    return res.status(result.status).json(result.body);
  } catch (error) {
    console.error('updateRemittanceLast5 error:', error);
    return res.status(500).json({ error: '回報末五碼失敗' });
  }
}

/**
 * @param {AuthReq} req
 * @param {import('express').Response} res
 */
export const updateRemittanceLast5 = (req, res) => updateRemittanceLast5Core(req, res, { actor: 'customer' });

/**
 * @param {AuthReq} req
 * @param {import('express').Response} res
 */
export const adminUpdateRemittanceLast5 = (req, res) => updateRemittanceLast5Core(req, res, { actor: 'admin' });

/**
 * Customer: Get my preorder orders
 * @param {AuthReq} req
 * @param {import('express').Response} res
 */
export const getMyProductOrders = async (req, res) => {
  const userId = req.user?.id;
  if (!userId) {
    return res.status(401).json({ error: '尚未登入' });
  }

  try {
    const orders = await prisma.productOrder.findMany({
      where: { user_id: userId },
      include: {
        items: {
          include: {
            product: {
              select: { image_url: true, images_json: true, category: true, allow_wish_input: true }
            }
          }
        }
      },
      orderBy: { created_at: 'desc' }
    });

    const poolAccountNumbers = [
      ...new Set(orders.map((o) => o.assigned_pool_account).filter(/** @returns {o is string} */ (o) => Boolean(o)))
    ];
    const [allMethods, poolRows] = await Promise.all([
      prisma.paymentMethodConfig.findMany({ orderBy: [{ sort_order: 'asc' }, { id: 'asc' }] }),
      poolAccountNumbers.length > 0
        ? prisma.oneTimeAccountPool.findMany({
            where: { account_number: { in: poolAccountNumbers } },
            select: { account_number: true, bank_code: true, bank_name: true, payment_url: true }
          })
        : Promise.resolve([])
    ]);
    const methodByCode = new Map(allMethods.map((m) => [m.code, m]));
    const poolByAccount = new Map(poolRows.map((p) => [p.account_number, p]));

    const sanitizedOrders = orders.map((ord) => {
      const copy = /** @type {Record<string, unknown>} */ ({
        ...ord,
        payment_info: buildOrderPaymentInfo({
          order: ord,
          method: methodByCode.get(ord.payment_method_code) || null,
          poolRow: ord.assigned_pool_account ? poolByAccount.get(ord.assigned_pool_account) || null : null
        })
      });
      delete copy.admin_note;
      return copy;
    });

    res.json(sanitizedOrders);
  } catch (error) {
    console.error('getMyProductOrders error:', error);
    res.status(500).json({ error: '獲取預購訂單失敗' });
  }
};
