// @ts-check
import prisma from '../../prismaClient.js';
import {
  sendProductOrderDepositVerifiedNotification,
  sendProductArrivalNotification
} from '../../utils/lineMessaging.js';
import { activeUserWhere } from '../../utils/userQuery.js';
import auditService from '../audit/auditService.js';
import { getAdminDeviceInfo } from '../../utils/deviceParser.js';
import { applyShopOrderPayment } from './shopPayment.js';

/** @typedef {import('express').Request & { user?: { id?: number | null; name?: string | null } }} AdminReq */
/** @typedef {{ status?: number; message?: string }} HttpLikeError */

/**
 * Admin: Get all preorder orders with filtering & search
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export const getAdminProductOrders = async (req, res) => {
  const { search, payment_status, order_status, overdue, page = '1', limit = '30' } = req.query;

  try {
    const now = new Date();
    /** @type {Array<Record<string, unknown>>} */
    const andConditions = [];

    if (payment_status && payment_status !== 'all') {
      andConditions.push({ payment_status: String(payment_status) });
    }
    if (order_status && order_status !== 'all') {
      andConditions.push({ order_status: String(order_status) });
    }
    if (overdue === '1' || overdue === 'true') {
      andConditions.push({
        order_status: { not: 'cancelled' },
        payment_status: { in: ['pending_payment', 'reported_pending_verify'] },
        payment_deadline: { lt: now }
      });
    }

    if (search && String(search).trim()) {
      const q = String(search).trim();
      andConditions.push({
        OR: [
          { order_ref: { contains: q, mode: 'insensitive' } },
          { assigned_pool_account: { contains: q, mode: 'insensitive' } },
          { remittance_last5: { contains: q, mode: 'insensitive' } },
          { user: activeUserWhere({ name: { contains: q, mode: 'insensitive' } }) },
          { user: activeUserWhere({ phone: { contains: q, mode: 'insensitive' } }) }
        ]
      });
    }

    const whereClause = andConditions.length > 0 ? { AND: andConditions } : {};

    const pageNum = Math.max(1, parseInt(String(page), 10) || 1);
    const take = Math.min(100, Math.max(1, parseInt(String(limit), 10) || 30));
    const skip = (pageNum - 1) * take;

    const [orders, totalCount] = await Promise.all([
      prisma.productOrder.findMany({
        where: whereClause,
        include: {
          items: true,
          user: {
            select: { id: true, name: true, phone: true, line_display_name: true, line_picture_url: true, line_user_id: true }
          }
        },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip,
        take
      }),
      prisma.productOrder.count({ where: whereClause })
    ]);

    const orderRefs = orders.map((o) => o.order_ref).filter(Boolean);
    const heldAccounts = orderRefs.length > 0
      ? await prisma.oneTimeAccountPool.findMany({
          where: { assigned_order_ref: { in: orderRefs }, status: 'ASSIGNED' },
          select: { assigned_order_ref: true }
        })
      : [];
    const heldOrderRefSet = new Set(heldAccounts.map((a) => a.assigned_order_ref));
    const ordersWithHold = orders.map((o) => {
      const isOverdue =
        o.order_status !== 'cancelled' &&
        ['pending_payment', 'reported_pending_verify'].includes(o.payment_status) &&
        Boolean(o.payment_deadline) &&
        new Date(/** @type {Date} */ (o.payment_deadline)) < now;
      return {
        ...o,
        has_held_pool_account: Boolean(o.assigned_pool_account) && heldOrderRefSet.has(o.order_ref),
        is_overdue: isOverdue
      };
    });

    res.json({
      orders: ordersWithHold,
      totalCount,
      page: pageNum,
      totalPages: Math.max(1, Math.ceil(totalCount / take))
    });
  } catch (error) {
    console.error('getAdminProductOrders error:', error);
    res.status(500).json({ error: '獲取預購訂單列表失敗' });
  }
};

/**
 * Admin: Verify payment (✅ 對帳確認按鈕)
 * @param {AdminReq} req
 * @param {import('express').Response} res
 */
export const verifyOrderPayment = async (req, res) => {
  const { id } = req.params;
  const {
    amount,
    paid_amount,
    method = 'transfer',
    cash_received,
    client_batch_id,
    is_full_payment = false,
    send_line_notification = true,
    note,
    no_payment_found = false
  } = req.body || {};

  try {
    if (no_payment_found === true) {
      const cleanNote = String(note || '').trim();
      if (!cleanNote) {
        return res.status(422).json({ error: '標記「查無入帳」請填寫備註說明' });
      }
      const orderId = parseInt(String(id), 10);
      if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ error: '訂單編號格式不正確' });
      }

      const staffName = req.user?.name || '門市人員';
      const staffId = req.user?.id || null;
      const deviceInfo = getAdminDeviceInfo(req);

      const updated = await prisma.$transaction(async (tx) => {
        const locked = /** @type {Array<{ id: number; order_ref: string; order_status: string; payment_status: string; paid_amount: number | null; admin_note: string | null }>} */ (
          await tx.$queryRaw`
            SELECT * FROM "ProductOrder" WHERE id = ${orderId} FOR UPDATE
          `
        );
        const order = locked?.[0];
        if (!order) {
          throw { status: 404, message: '找不到該筆訂單' };
        }
        if (order.order_status === 'cancelled' || order.order_status === 'picked_up') {
          throw { status: 409, message: '此訂單已取消或已完成取貨，不可再對帳' };
        }
        if (order.payment_status === 'fully_paid' || order.payment_status === 'refunded') {
          throw { status: 409, message: '此訂單已結清或已退款，不可標記查無入帳' };
        }
        if ((order.paid_amount || 0) > 0) {
          throw { status: 409, message: '此訂單已有實收金額，請改用取消退款或補收處理' };
        }

        const nextAdminNote = order.admin_note
          ? `${order.admin_note}｜查無入帳：${cleanNote}`
          : `查無入帳：${cleanNote}`;

        // Do NOT call markPoolAccountUsed: keep ASSIGNED pool account held on this order
        const row = await tx.productOrder.update({
          where: { id: order.id },
          data: {
            payment_status: 'verified_unpaid',
            admin_note: nextAdminNote
          },
          include: { items: true, user: true }
        });

        await auditService.log(tx, {
          booking_ref: order.order_ref,
          event_type: 'shop_payment_not_found',
          category: 'shop',
          summary: `商城訂單 ${order.order_ref} 對帳查無入帳（實收 NT$0）`,
          amount: 0,
          reason: cleanNote,
          before_json: {
            payment_status: order.payment_status,
            paid_amount: order.paid_amount
          },
          after_json: {
            payment_status: 'verified_unpaid',
            paid_amount: 0
          },
          staff_name: staffName,
          staff_id: staffId,
          device_id: deviceInfo.device_id,
          device_label: deviceInfo.device_label
        });

        return row;
      });

      return res.json({
        message: '已標記為「已對帳・查無入帳」（帳號仍保留，可取消後釋放）',
        order: updated,
        no_payment_found: true
      });
    }

    const rawAmount = amount !== undefined && amount !== null && amount !== ''
      ? amount
      : paid_amount;

    const { order: updated, payment, idempotent } = await applyShopOrderPayment({
      orderId: id,
      amountInput: rawAmount,
      isFullPayment: Boolean(is_full_payment),
      method: method || 'transfer',
      cashReceived: cash_received,
      clientBatchId: client_batch_id,
      staffUser: req.user,
      deviceInfo: getAdminDeviceInfo(req),
      markPoolUsed: true,
      note,
      reqBody: req.body || {},
      defaultToDeposit: true
    });

    if (!idempotent && send_line_notification && updated.user?.line_user_id) {
      try {
        await sendProductOrderDepositVerifiedNotification(updated, updated.user);
      } catch (lineErr) {
        const msg = lineErr instanceof Error ? lineErr.message : String(lineErr);
        console.warn('[shopController] Push LINE deposit verification notice failed:', msg);
      }
    }

    res.json({
      message: '款項對帳確認完成！',
      order: updated,
      payment,
      idempotent
    });
  } catch (error) {
    console.error('verifyOrderPayment error:', error);
    const httpErr = /** @type {HttpLikeError} */ (error);
    if (httpErr?.status) return res.status(httpErr.status).json({ error: httpErr.message });
    res.status(500).json({ error: '對帳確認失敗' });
  }
};

/**
 * Admin: Collect balance payment (收尾款)
 * @param {AdminReq} req
 * @param {import('express').Response} res
 */
export const collectOrderBalance = async (req, res) => {
  const { id } = req.params;
  const { amount, method = 'cash', cash_received, client_batch_id, note } = req.body || {};

  try {
    const { order: updated, payment, idempotent } = await applyShopOrderPayment({
      orderId: id,
      amountInput: amount,
      isFullPayment: false,
      method: method || 'cash',
      cashReceived: cash_received,
      clientBatchId: client_batch_id,
      staffUser: req.user,
      deviceInfo: getAdminDeviceInfo(req),
      markPoolUsed: true,
      note,
      reqBody: req.body || {},
      defaultToDeposit: false
    });

    return res.json({
      message: '尾款收款完成！',
      order: updated,
      payment,
      idempotent
    });
  } catch (error) {
    console.error('collectOrderBalance error:', error);
    const httpErr = /** @type {HttpLikeError} */ (error);
    if (httpErr?.status) return res.status(httpErr.status).json({ error: httpErr.message });
    return res.status(500).json({ error: '收尾款失敗' });
  }
};

/**
 * Admin: Notify order arrival via LINE (single or batch)
 * @param {AdminReq} req
 * @param {import('express').Response} res
 */
export const notifyOrderArrival = async (req, res) => {
  const { order_ids = [] } = req.body;
  if (!Array.isArray(order_ids) || order_ids.length === 0) {
    return res.status(400).json({ error: '請提供欲通知的訂單編號陣列' });
  }

  const staffName = req.user?.name || '門市人員';
  const staffId = req.user?.id || null;
  const deviceInfo = getAdminDeviceInfo(req);

  try {
    const orders = await prisma.productOrder.findMany({
      where: { id: { in: order_ids.map((idVal) => parseInt(String(idVal), 10)) } },
      include: { items: true, user: true }
    });

    let successCount = 0;
    /** @type {string[]} */
    const errors = [];

    for (const order of orders) {
      try {
        await prisma.$transaction(async (tx) => {
          await tx.productOrder.update({
            where: { id: order.id },
            data: {
              order_status: 'arrived',
              arrived_notified_at: new Date()
            }
          });

          let lineSent = false;
          let sendError = null;
          if (order.user?.line_user_id) {
            try {
              const pushRes = await sendProductArrivalNotification(order, order.user);
              if (pushRes?.skipped) {
                lineSent = false;
              } else {
                lineSent = true;
                successCount++;
              }
            } catch (pushErr) {
              sendError = pushErr instanceof Error ? pushErr.message : String(pushErr);
              errors.push(`單號 ${order.order_ref}: ${sendError}`);
            }
          }

          await auditService.log(tx, {
            booking_ref: order.order_ref,
            event_type: 'shop_arrival_notified',
            category: 'shop',
            target_type: 'product_order',
            target_ref: order.order_ref,
            summary: `發送商城到貨通知 ${order.order_ref}${lineSent ? '（LINE 已送出）' : '（未送出 LINE）'}`,
            after_json: {
              order_ref: order.order_ref,
              order_status: 'arrived',
              has_line: Boolean(order.user?.line_user_id),
              line_sent: lineSent,
              ...(sendError ? { line_error: sendError } : {})
            },
            staff_name: staffName,
            staff_id: staffId,
            device_id: deviceInfo.device_id,
            device_label: deviceInfo.device_label
          });
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`單號 ${order.order_ref}: ${msg}`);
      }
    }

    res.json({
      message: `已完成到貨通知發送！成功通知 ${successCount} 筆顧客。`,
      successCount,
      errors
    });
  } catch (error) {
    console.error('notifyOrderArrival error:', error);
    res.status(500).json({ error: '發送到貨通知失敗' });
  }
};
