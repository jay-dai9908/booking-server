// @ts-check
import { Prisma } from '@prisma/client';
import prisma from '../../prismaClient.js';
import { assignPoolAccount } from '../selfService/poolAccountService.js';
import { getNextDailySeq } from '../billing/billService.js';
import { toTaipeiDateString } from '../../../../shared/time.js';
import { buildOrderPaymentInfo, formatMultiBankChoice } from './orderPaymentInfo.js';

/** @typedef {import('express').Request & { user?: { id?: number | null; name?: string | null } }} AuthReq */
/** @typedef {{ isBusinessError?: boolean; code?: string; status?: number; message?: string }} ShopBizError */

/**
 * Public/Customer: Place preorder
 * @param {AuthReq} req
 * @param {import('express').Response} res
 */
export const createProductOrder = async (req, res) => {
  const userId = req.user?.id;
  if (!userId) {
    return res.status(401).json({ error: '請先登入後再進行預購下單' });
  }

  const {
    items = [],
    payment_method_code,
    selected_bank_info = null,
    delivery_method = 'store_pickup',
    shipping_info = null,
    wish_note = null,
    customer_note = null,
    remittance_last5 = null
  } = req.body;

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: '請至少選擇一項商品' });
  }

  if (!payment_method_code) {
    return res.status(400).json({ error: '請選擇付款方式' });
  }

  try {
    const globalSetting = await prisma.globalSetting.findUnique({ where: { id: 1 } });
    if (globalSetting && globalSetting.shop_enabled === false) {
      return res.status(403).json({ error: '預購商城目前維護暫停中' });
    }

    // 所有付款方式（包含到店付款）皆套用付款期限 = 下單時間 + shop_deposit_deadline_days 天
    const now = (process.env['NODE_ENV'] === 'test' && req.body?.now)
      ? new Date(req.body.now)
      : new Date();
    const deadlineDays = globalSetting?.shop_deposit_deadline_days ?? 2;
    const paymentDeadline = new Date(now.getTime() + deadlineDays * 24 * 60 * 60 * 1000);

    // 檢查付款方式是否存在且已啟用
    const paymentMethod = await prisma.paymentMethodConfig.findUnique({
      where: { code: payment_method_code }
    });
    if (!paymentMethod || !paymentMethod.is_enabled) {
      return res.status(400).json({ error: '選擇的付款方式不存在或未啟用' });
    }
    if (!paymentMethod.enabled_for_shop) {
      return res.status(400).json({ error: '選擇的付款方式目前不適用於商城預購' });
    }

    let resolvedSelectedBankInfo = null;
    if (paymentMethod.method_type === 'MULTI_BANK') {
      const rawAccounts = paymentMethod.bank_accounts_json;
      /** @type {Array<Record<string, unknown>>} */
      let bankAccounts = [];
      if (Array.isArray(rawAccounts)) {
        bankAccounts = /** @type {Array<Record<string, unknown>>} */ (rawAccounts);
      } else if (typeof rawAccounts === 'string') {
        try {
          const parsed = JSON.parse(rawAccounts);
          bankAccounts = Array.isArray(parsed) ? parsed : [];
        } catch {
          bankAccounts = [];
        }
      }
      if (bankAccounts.length === 0) {
        return res.status(400).json({ code: 'NO_BANK_ACCOUNTS', error: '這個付款方式還沒設定帳號' });
      }
      const allowedChoices = bankAccounts.map((b) => formatMultiBankChoice(b).trim());
      const cleanBankInfo = selected_bank_info ? String(selected_bank_info).trim() : '';
      if (!cleanBankInfo && allowedChoices.length === 1) {
        resolvedSelectedBankInfo = allowedChoices[0];
      } else if (cleanBankInfo && allowedChoices.includes(cleanBankInfo)) {
        resolvedSelectedBankInfo = cleanBankInfo;
      } else {
        return res.status(400).json({ code: 'INVALID_BANK_INFO', error: '請重新選擇匯款帳號' });
      }
    }

    const productIds = items.map((i) => parseInt(i.product_id, 10)).filter(Boolean);
    const dbProducts = await prisma.product.findMany({
      where: { id: { in: productIds } }
    });
    const productMap = new Map(dbProducts.map((p) => [p.id, p]));

    let totalAmount = 0;
    let depositRequired = 0;
    /** @type {Array<{ product_id: number; product_code_snapshot: string; product_name_snapshot: string; price_snapshot: number; quantity: number; subtotal: number; customization_note: string | null }>} */
    const orderItemsData = [];
    let arrivalNote = '';

    for (const item of items) {
      const pid = parseInt(item.product_id, 10);
      const prod = productMap.get(pid);
      if (!prod) {
        return res.status(400).json({ error: `找不到商品 ID: ${item.product_id}` });
      }

      if (prod.visibility_status === 'HIDDEN' || prod.visibility_status === 'SOLD_OUT') {
        return res.status(400).json({ error: `商品「${prod.name}」目前已下架或售完，無法預購` });
      }

      const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
      const unitPrice = prod.price;

      /** @param {number} targetQty */
      const calcTieredPriceForQty = (targetQty) => {
        if (!Array.isArray(prod.tier_pricing) || prod.tier_pricing.length === 0) {
          return unitPrice * targetQty;
        }
        const tierList = /** @type {Array<{ qty?: number; price?: number }>} */ (prod.tier_pricing);
        const sortedTiers = [...tierList].sort((a, b) => (b.qty || 0) - (a.qty || 0));
        let remainingQty = targetQty;
        let tierTotal = 0;
        for (const tier of sortedTiers) {
          if (tier.qty && remainingQty >= tier.qty && tier.qty > 0) {
            const count = Math.floor(remainingQty / tier.qty);
            tierTotal += count * (tier.price || 0);
            remainingQty = remainingQty % tier.qty;
          }
        }
        if (remainingQty > 0) {
          tierTotal += remainingQty * prod.price;
        }
        return tierTotal;
      };

      let lineSubtotal = 0;
      const discountMode = prod.tier_discount_mode || 'combined';
      const colorBreakdown = item.color_breakdown && typeof item.color_breakdown === 'object' ? item.color_breakdown : null;
      const breakdownEntries = colorBreakdown
        ? Object.entries(colorBreakdown).filter(([, cQty]) => (parseInt(String(cQty), 10) || 0) > 0)
        : [];

      if (discountMode === 'per_color' && breakdownEntries.length > 0) {
        let sumByColor = 0;
        let remainingToAllocate = qty;
        for (const [, rawCQty] of breakdownEntries) {
          if (remainingToAllocate <= 0) break;
          const cQty = Math.min(remainingToAllocate, Math.max(0, parseInt(String(rawCQty), 10) || 0));
          if (cQty > 0) {
            remainingToAllocate -= cQty;
            sumByColor += calcTieredPriceForQty(cQty);
          }
        }
        if (remainingToAllocate > 0) {
          sumByColor += remainingToAllocate * prod.price;
        }
        lineSubtotal = sumByColor;
      } else {
        lineSubtotal = calcTieredPriceForQty(qty);
      }

      totalAmount += lineSubtotal;

      if (prod.is_preorder) {
        if (prod.deposit_amount && prod.deposit_amount > 0) {
          depositRequired += Math.min(prod.deposit_amount * qty, lineSubtotal);
        } else {
          depositRequired += lineSubtotal;
        }
      }

      if (prod.estimated_arrival_text && !arrivalNote) {
        arrivalNote = prod.estimated_arrival_text;
      }

      orderItemsData.push({
        product_id: prod.id,
        product_code_snapshot: prod.code,
        product_name_snapshot: prod.name,
        price_snapshot: unitPrice,
        quantity: qty,
        subtotal: lineSubtotal,
        customization_note: item.customization_note || null
      });
    }

    const shippingFee = delivery_method === 'shipping' ? (globalSetting?.shop_shipping_fee ?? 60) : 0;
    const grandTotal = totalAmount + shippingFee;
    const finalDeposit = Math.min(depositRequired, grandTotal);

    const taipeiDateCompact = toTaipeiDateString(now).replace(/-/g, '');

    /** @type {{ bank_code: string; bank_name: string; payment_url: string | null } | null} */
    let allocatedPoolRow = null;
    const order = await prisma.$transaction(async (tx) => {
      const seq = await getNextDailySeq(tx, 'shop_order', now);
      const orderRef = `PO-${taipeiDateCompact}-${String(seq).padStart(4, '0')}`;

      let assignedPoolAccount = null;
      let assignedPoolUrl = null;

      if (paymentMethod.method_type === 'POOL_ACCOUNT') {
        const userRow = await tx.user.findUnique({
          where: { id: userId },
          select: { is_staff_account: true }
        });
        const isStaffAccount = Boolean(userRow?.is_staff_account);
        const allocated = await assignPoolAccount(tx, {
          userId,
          orderRef,
          paymentMethodCode: paymentMethod.code,
          maxHolds: 2,
          checkHoldLimit: !isStaffAccount,
          holdLimitMessage: '您目前已有 2 筆待繳納訂金並佔用專屬收款帳號的訂單／預約，請先完成現有款項之匯款與回報，或聯繫門市人員協助！'
        });

        if (!allocated) {
          /** @type {ShopBizError & Error} */
          const err = new Error('專屬收款帳號剛好發完了，請改選其他付款方式');
          err.isBusinessError = true;
          err.code = 'NO_POOL_ACCOUNT';
          err.status = 409;
          throw err;
        }
        assignedPoolAccount = allocated.accountNumber;
        assignedPoolUrl = allocated.paymentUrl;
        allocatedPoolRow = {
          bank_code: allocated.bankCode,
          bank_name: allocated.bankName,
          payment_url: allocated.paymentUrl
        };
      }

      const cleanLast5 = remittance_last5 ? String(remittance_last5).trim() : null;
      const initialPaymentStatus = cleanLast5 ? 'reported_pending_verify' : 'pending_payment';

      const newOrder = await tx.productOrder.create({
        data: {
          order_ref: orderRef,
          user_id: userId,
          total_amount: grandTotal,
          shipping_fee: shippingFee,
          deposit_required: finalDeposit,
          paid_amount: 0,
          balance_amount: grandTotal,
          payment_method_code,
          selected_bank_info: resolvedSelectedBankInfo,
          assigned_pool_account: assignedPoolAccount,
          assigned_pool_url: assignedPoolUrl,
          remittance_last5: cleanLast5,
          remittance_reported_at: cleanLast5 ? now : null,
          payment_deadline: paymentDeadline,
          auto_expire: true,
          payment_status: initialPaymentStatus,
          order_status: 'preorder_placed',
          delivery_method,
          shipping_info_json: shipping_info ? /** @type {Prisma.InputJsonValue} */ (shipping_info) : Prisma.DbNull,
          estimated_arrival: arrivalNote,
          wish_note: wish_note ? String(wish_note).trim() : null,
          customer_note: customer_note ? String(customer_note).trim() : null,
          items: {
            create: orderItemsData
          }
        },
        include: {
          items: true
        }
      });

      return newOrder;
    });

    const sanitizedOrder = /** @type {Record<string, unknown>} */ ({
      ...order,
      payment_info: buildOrderPaymentInfo({
        order,
        method: paymentMethod,
        poolRow: allocatedPoolRow
      })
    });
    delete sanitizedOrder.admin_note;

    res.json({
      message: '預購訂單建立成功！',
      order: sanitizedOrder
    });
  } catch (error) {
    const bizErr = /** @type {ShopBizError} */ (error);
    if (bizErr?.isBusinessError) {
      return res.status(bizErr.status || 400).json({
        error: bizErr.message,
        ...(bizErr.code ? { code: bizErr.code } : {})
      });
    }
    console.error('createProductOrder error:', error);
    return res.status(500).json({ error: '建立訂單失敗，請稍後再試' });
  }
};
