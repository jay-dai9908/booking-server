// @ts-check
import prisma from '../../prismaClient.js';
import { releasePoolAccount } from '../selfService/poolAccountService.js';
import auditService from '../audit/auditService.js';
import { getAdminDeviceInfo } from '../../utils/deviceParser.js';
import { refundShopOrder } from './shopRefund.js';
import { diffFields } from '../audit/settingAudit.js';

/** @typedef {import('express').Request & { user?: { id?: number | null; name?: string | null } }} AdminReq */
/** @typedef {{ status?: number; message?: string }} HttpLikeError */

/**
 * Admin: Edit order details (estimated arrival date, admin note, order status, wish reply)
 * STRICT REQUIREMENT: When wish_reply is updated, NEVER send LINE notification!
 * @param {AdminReq} req
 * @param {import('express').Response} res
 */
export const updateAdminOrder = async (req, res) => {
  const { id } = req.params;
  const {
    estimated_arrival,
    admin_note,
    order_status,
    wish_reply,
    paid_amount,
    payment_status,
    reason
  } = req.body || {};

  const staffName = req.user?.name || '門市人員';
  const staffId = req.user?.id || null;
  const deviceInfo = getAdminDeviceInfo(req);

  if (paid_amount !== undefined) {
    return res.status(422).json({ error: '已付金額請用收款或退款' });
  }

  try {
    const order = await prisma.productOrder.findUnique({
      where: { id: parseInt(String(id), 10) },
      include: { items: true, user: true }
    });

    if (!order) {
      return res.status(404).json({ error: '找不到該筆訂單' });
    }

    if (order_status === 'cancelled') {
      return res.status(409).json({ error: '請改用取消訂單並退款操作' });
    }

    if (payment_status !== undefined && payment_status !== order.payment_status) {
      return res.status(409).json({ error: '付款狀態不可直接修改，請透過收款或取消訂單並退款更新' });
    }

    if (order_status === 'picked_up' && order.order_status !== 'picked_up') {
      if ((order.balance_amount || 0) > 0) {
        return res.status(409).json({ error: `還有尾款 NT$${order.balance_amount}，請先收尾款` });
      }
    }

    /** @type {Record<string, unknown>} */
    const dataToUpdate = {};
    if (estimated_arrival !== undefined) dataToUpdate.estimated_arrival = estimated_arrival;
    if (admin_note !== undefined) dataToUpdate.admin_note = admin_note;
    if (wish_reply !== undefined) dataToUpdate.wish_reply = wish_reply;
    if (order_status !== undefined) dataToUpdate.order_status = order_status;

    if (order_status === 'picked_up' && order.order_status !== 'picked_up') {
      dataToUpdate.picked_up_at = new Date();
    }

    const beforeSnapshot = {
      estimated_arrival: order.estimated_arrival ?? null,
      admin_note: order.admin_note ?? null,
      wish_reply: order.wish_reply ?? null,
      order_status: order.order_status
    };

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.productOrder.update({
        where: { id: order.id },
        data: dataToUpdate,
        include: { items: true, user: true }
      });

      const { beforeChanged, afterChanged, changedKeys } = diffFields(beforeSnapshot, {
        estimated_arrival: row.estimated_arrival ?? null,
        admin_note: row.admin_note ?? null,
        wish_reply: row.wish_reply ?? null,
        order_status: row.order_status
      });
      if (changedKeys.length > 0) {
        await auditService.log(tx, {
          booking_ref: order.order_ref,
          event_type: 'shop_order_updated',
          category: 'shop',
          target_type: 'product_order',
          target_ref: order.order_ref,
          summary: `修改商城訂單 ${order.order_ref}（${changedKeys.join('、')}）`,
          reason: reason ? String(reason).trim() : null,
          before_json: beforeChanged,
          after_json: afterChanged,
          staff_name: staffName,
          staff_id: staffId,
          device_id: deviceInfo.device_id,
          device_label: deviceInfo.device_label
        });
      }

      if (order_status === 'picked_up' && order.order_status !== 'picked_up' && order.payment_status === 'fully_paid') {
        for (const item of order.items) {
          if (item.product_id) {
            const prod = await tx.product.findUnique({ where: { id: item.product_id } });
            if (prod?.bonus_pass_plan_code) {
              const plan = await tx.passPlan.findUnique({ where: { code: prod.bonus_pass_plan_code } });
              if (plan) {
                const existingPass = await tx.userPass.findFirst({
                  where: {
                    order_ref: order.order_ref,
                    plan_id: plan.id
                  }
                });

                if (!existingPass) {
                  const qty = item.quantity || 1;
                  const totalQuota = plan.total_quota != null ? plan.total_quota * qty : null;
                  const passCode = `PASS-${Math.floor(10000000 + Math.random() * 90000000)}`;

                  const createdPass = await tx.userPass.create({
                    data: {
                      pass_code: passCode,
                      user_id: order.user_id,
                      plan_id: plan.id,
                      plan_name_snapshot: plan.name,
                      pass_type: plan.pass_type,
                      remaining_quota: totalQuota,
                      total_quota: totalQuota,
                      day_restriction: plan.day_restriction,
                      payment_status: 'active',
                      order_ref: order.order_ref,
                      status: 'ACTIVE'
                    }
                  });

                  await auditService.log(tx, {
                    booking_ref: order.order_ref,
                    event_type: 'pass_granted',
                    category: 'pass',
                    summary: `商城取貨發放贈品券「${plan.name}」(${passCode})`,
                    reason: `商城贈品 單號 ${order.order_ref}`,
                    after_json: {
                      pass_id: createdPass.id,
                      pass_code: passCode,
                      plan_code: plan.code,
                      order_ref: order.order_ref
                    },
                    staff_name: staffName,
                    staff_id: staffId,
                    device_id: deviceInfo.device_id,
                    device_label: deviceInfo.device_label
                  });
                }
              }
            }
          }
        }
      }

      return row;
    });

    res.json({ message: '訂單資訊已更新', order: updated });
  } catch (error) {
    console.error('updateAdminOrder error:', error);
    const httpErr = /** @type {HttpLikeError} */ (error);
    if (httpErr?.status) return res.status(httpErr.status).json({ error: httpErr.message });
    res.status(500).json({ error: '更新訂單失敗' });
  }
};

/**
 * Admin: Cancel order with explicit refund validation & audit log
 * @param {AdminReq} req
 * @param {import('express').Response} res
 */
export const cancelAdminOrder = async (req, res) => {
  const orderId = parseInt(String(req.params.id), 10);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return res.status(400).json({ error: '訂單編號格式不正確' });
  }

  const { refund_amount, refund_method = 'cash', reason = '' } = req.body || {};
  const cleanReason = String(reason || '').trim();
  const staffName = req.user?.name || '門市人員';
  const staffId = req.user?.id || null;
  const deviceInfo = getAdminDeviceInfo(req);

  try {
    const result = await prisma.$transaction(async (tx) => {
      const locked = /** @type {Array<{ id: number; order_ref: string; order_status: string; payment_status: string; paid_amount: number | null; assigned_pool_account: string | null }>} */ (
        await tx.$queryRaw`
          SELECT * FROM "ProductOrder" WHERE id = ${orderId} FOR UPDATE
        `
      );
      const order = locked?.[0];
      if (!order) {
        throw { status: 404, message: '找不到該筆訂單' };
      }
      if (order.order_status === 'cancelled') {
        throw { status: 409, message: '此訂單已取消' };
      }
      if (order.order_status === 'picked_up') {
        throw { status: 409, message: '已取貨完成的訂單不可取消' };
      }
      if (order.payment_status === 'reported_pending_verify') {
        throw { status: 409, message: '請先對帳確認實收金額' };
      }

      const paidAmt = order.paid_amount || 0;
      let effectiveRefundAmt = 0;

      if (paidAmt > 0) {
        if (refund_amount === undefined || refund_amount === null || refund_amount === '') {
          throw { status: 422, message: '此訂單已有收款，請填寫退款金額' };
        }
        const parsedRefund = Number(refund_amount);
        if (!Number.isInteger(parsedRefund) || parsedRefund < 0 || parsedRefund > paidAmt) {
          throw { status: 422, message: `退款金額須為 0 到 ${paidAmt} 之間的整數` };
        }
        if (parsedRefund < paidAmt && !cleanReason) {
          throw { status: 422, message: '部分退款或不退款請填寫原因' };
        }
        effectiveRefundAmt = parsedRefund;

        if (effectiveRefundAmt > 0) {
          await refundShopOrder(tx, {
            order,
            amount: effectiveRefundAmt,
            method: refund_method,
            reason: cleanReason || '商城取消訂單全額退款',
            staffName,
            staffId,
            deviceInfo,
            reqBody: req.body
          });
        }
      }

      // 拍板①：待付款（pending_payment）或已對帳查無入帳且實收為 0（verified_unpaid && paid_amount === 0）取消時自動釋放帳號池
      if (
        order.assigned_pool_account &&
        (order.payment_status === 'pending_payment' || (order.payment_status === 'verified_unpaid' && paidAmt === 0))
      ) {
        await releasePoolAccount(tx, {
          accountNumber: order.assigned_pool_account,
          orderRef: order.order_ref
        });
        if (order.payment_status === 'verified_unpaid') {
          await auditService.log(tx, {
            booking_ref: order.order_ref,
            event_type: 'pool_account_released',
            category: 'shop',
            summary: `取消查無入帳訂單自動釋放專屬帳號（末四碼 ${String(order.assigned_pool_account).slice(-4)}）`,
            reason: cleanReason || '查無入帳訂單取消自動釋放',
            staff_name: staffName,
            staff_id: staffId,
            device_id: deviceInfo.device_id,
            device_label: deviceInfo.device_label
          });
        }
      }

      /** @type {Record<string, unknown>} */
      const updateData = { order_status: 'cancelled' };
      if (paidAmt > 0 && effectiveRefundAmt === paidAmt) {
        updateData.payment_status = 'refunded';
      }

      const cancelledOrder = await tx.productOrder.update({
        where: { id: order.id },
        data: updateData,
        include: { items: true, user: true }
      });

      await auditService.log(tx, {
        booking_ref: order.order_ref,
        event_type: 'shop_order_cancelled',
        category: 'shop',
        summary:
          paidAmt > 0
            ? `取消商城訂單 ${order.order_ref}（原已付 NT$${paidAmt}，退款 NT$${effectiveRefundAmt}）`
            : `取消商城訂單 ${order.order_ref}`,
        reason: cleanReason || (paidAmt > 0 && effectiveRefundAmt === paidAmt ? '商城取消訂單全額退款' : '取消訂單'),
        before_json: {
          order_status: order.order_status,
          payment_status: order.payment_status,
          paid_amount: paidAmt
        },
        after_json: {
          order_status: cancelledOrder.order_status,
          payment_status: cancelledOrder.payment_status,
          paid_amount: cancelledOrder.paid_amount,
          refund_amount: effectiveRefundAmt
        },
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo.device_id,
        device_label: deviceInfo.device_label
      });

      return { order: cancelledOrder, refund_amount: effectiveRefundAmt };
    });

    return res.json({
      message: result.refund_amount > 0
        ? `訂單已取消並退款 NT$${result.refund_amount}`
        : '訂單已取消',
      order: result.order
    });
  } catch (error) {
    console.error('cancelAdminOrder error:', error);
    const httpErr = /** @type {HttpLikeError} */ (error);
    if (httpErr?.status) return res.status(httpErr.status).json({ error: httpErr.message });
    return res.status(500).json({ error: '取消訂單失敗' });
  }
};
