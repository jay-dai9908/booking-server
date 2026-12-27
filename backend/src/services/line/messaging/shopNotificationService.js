// @ts-check
import prisma from '../../../prismaClient.js';
import {
  TEMPLATE_KEY_MAP,
  SAMPLE_TEMPLATE_VARS,
  resolveLineTemplate
} from '../templates.js';
import { createHttpError } from '../lineControllerHelpers.js';
import { assembleTemplateMessages } from './outboundLogService.js';
import { sendLinePushMessage } from './lineApiClient.js';

/** @typedef {import('./bookingFlexBuilder.js').LineRecipientUser} LineRecipientUser */
/** @typedef {import('./bookingFlexBuilder.js').NotificationBuildOptions} NotificationBuildOptions */

/**
 * @typedef {{
 *   order_ref?: string;
 *   items?: Array<{ product_name_snapshot?: string; quantity?: number }>;
 *   paid_amount?: number;
 *   balance_amount?: number;
 *   estimated_arrival?: string | null;
 *   store_hours_text?: string | null;
 * }} ShopOrderNotifyPayload
 */

/**
 * Send preorder deposit verified notification.
 * @param {ShopOrderNotifyPayload} order
 * @param {LineRecipientUser | null | undefined} user
 * @param {NotificationBuildOptions} [options]
 */
export const sendProductOrderDepositVerifiedNotification = async (order, user, options = {}) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;

  const frontendUrl = process.env['FRONTEND_URL'] || 'https://shiguangstudio.com';
  const historyUrl = `${frontendUrl}/history?tab=orders`;
  const client = options.client || prisma;

  const itemsSummary = (order.items || [])
    .map((i) => `${i.product_name_snapshot} x${i.quantity}`)
    .join('、') || '預購商品';

  const vars = {
    name: user.name || '貴賓',
    order_ref: order.order_ref || '',
    items_summary: itemsSummary,
    paid_amount: (order.paid_amount || 0).toLocaleString(),
    balance_amount: (order.balance_amount || 0).toLocaleString()
  };

  const tpl = await resolveLineTemplate(
    'shop_deposit_verified',
    vars,
    client,
    options.overrideDraft || null
  );
  if (!options.force && !options.overrideDraft && (!tpl.is_enabled || tpl.template_row_disabled)) {
    return { skipped: true, reason: 'template_disabled' };
  }

  const infoRows = [
    { label: '預購單號', value: order.order_ref || '' },
    { label: '預購品項', value: itemsSummary },
    { label: '已收訂金', value: `NT$ ${(order.paid_amount || 0).toLocaleString()}`, color: '#2E7D32' },
    { label: '取貨待付尾款', value: `NT$ ${(order.balance_amount || 0).toLocaleString()}`, color: '#8B5B43' }
  ];

  if (order.estimated_arrival) {
    infoRows.push({ label: '預計到貨', value: order.estimated_arrival });
  }

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: tpl.title,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows,
      buttonLabel: tpl.button_label || '查看我的預購訂單',
      buttonUrl: historyUrl,
      tagText: tpl.tag_text
    },
    tpl,
    vars,
    client,
    httpsOrigin: options.httpsOrigin || null
  });

  return sendLinePushMessage(user.line_user_id, assembled.messages, {
    isAuto: options.isAuto !== undefined ? options.isAuto : true,
    eventType: 'shop_deposit_verified',
    userId: user.id || null,
    bookingRef: order.order_ref || null,
    title: tpl.title,
    content: `${order.order_ref}：${itemsSummary}`
  });
};

/**
 * Send product arrival notification.
 * @param {ShopOrderNotifyPayload} order
 * @param {LineRecipientUser | null | undefined} user
 * @param {NotificationBuildOptions} [options]
 */
export const sendProductArrivalNotification = async (order, user, options = {}) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;

  const frontendUrl = process.env['FRONTEND_URL'] || 'https://shiguangstudio.com';
  const historyUrl = `${frontendUrl}/history?tab=orders`;
  const client = options.client || prisma;

  let storeHoursText = order?.store_hours_text ? String(order.store_hours_text).trim() : '';
  if (!storeHoursText) {
    try {
      const gs = await client.globalSetting.findUnique({
        where: { id: 1 },
        select: { store_hours_text: true }
      });
      storeHoursText = gs?.store_hours_text ? String(gs.store_hours_text).trim() : '';
    } catch {
      storeHoursText = '';
    }
  }

  const itemsSummary = (order.items || [])
    .map((i) => `${i.product_name_snapshot} x${i.quantity}`)
    .join('、') || '預購商品';

  const hoursReminder = storeHoursText
    ? `可於門市營業時間（${storeHoursText}）內`
    : '歡迎於門市營業時間內';

  const balanceAmount = Number(order.balance_amount || 0);

  const vars = {
    name: user.name || '貴賓',
    order_ref: order.order_ref || '',
    items_summary: itemsSummary,
    hours_reminder: hoursReminder,
    store_hours_text: storeHoursText,
    balance_amount: balanceAmount.toLocaleString()
  };

  const tpl = await resolveLineTemplate(
    'shop_arrival',
    vars,
    client,
    options.overrideDraft || null
  );
  if (!options.force && !options.overrideDraft && (!tpl.is_enabled || tpl.template_row_disabled)) {
    return { skipped: true, reason: 'template_disabled' };
  }

  const infoRows = [
    { label: '預購單號', value: order.order_ref || '' },
    { label: '到貨品項', value: itemsSummary },
    { label: '取貨地點', value: '拾光製所 門市櫃檯' }
  ];

  if (storeHoursText) {
    infoRows.push({ label: '可取貨時段', value: storeHoursText });
  }

  if (balanceAmount > 0) {
    infoRows.push({
      label: '取貨待付尾款',
      value: `NT$ ${balanceAmount.toLocaleString()}`,
      color: '#8B5B43'
    });
  }

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: tpl.title,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows,
      buttonLabel: tpl.button_label || '查看預購單號與取貨詳情',
      buttonUrl: historyUrl,
      tagText: tpl.tag_text
    },
    tpl,
    vars,
    client,
    httpsOrigin: options.httpsOrigin || null
  });

  return sendLinePushMessage(user.line_user_id, assembled.messages, {
    isAuto: options.isAuto !== undefined ? options.isAuto : true,
    eventType: 'shop_arrival',
    userId: user.id || null,
    bookingRef: order.order_ref || null,
    title: tpl.title,
    content: `${order.order_ref}：${itemsSummary}`
  });
};

/**
 * Helper to build & send a test preview card for any template_key in templates.js.
 * @param {string} templateKey
 * @param {LineRecipientUser} user
 * @param {{
 *   overrideDraft?: Record<string, unknown> | null;
 *   staffName?: string;
 *   staffId?: number | null;
 *   pushFn?: typeof sendLinePushMessage;
 *   httpsOrigin?: string | null;
 * }} [opts]
 */
export async function sendTemplateTestPreview(
  templateKey,
  user,
  { overrideDraft = null, staffName = '管理員', staffId = null, pushFn = sendLinePushMessage, httpsOrigin = null } = {}
) {
  const def = TEMPLATE_KEY_MAP.get(templateKey);
  if (!def) {
    throw createHttpError(404, '找不到此通知範本');
  }

  const frontendUrl = process.env['FRONTEND_URL'] || 'https://shiguangstudio.com';
  const vars = { ...SAMPLE_TEMPLATE_VARS, name: user?.name || SAMPLE_TEMPLATE_VARS.name };

  const tpl = await resolveLineTemplate(templateKey, vars, prisma, overrideDraft || null);
  const infoRows = [
    { label: '測試範本', value: def.name },
    { label: '測試對象', value: user?.name || '員工測試帳號' }
  ];

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: `[測試] ${tpl.title}`,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows,
      buttonLabel: tpl.button_label || '前往查看',
      buttonUrl: `${frontendUrl}/history`,
      tagText: tpl.tag_text
    },
    tpl,
    vars,
    client: prisma,
    httpsOrigin
  });

  if (!user.line_user_id) {
    throw createHttpError(422, '此員工帳號尚未綁定真實 LINE 帳號');
  }

  return pushFn(user.line_user_id, assembled.messages, {
    isAuto: false,
    eventType: 'template_test',
    userId: user.id || null,
    title: `[測試] ${tpl.title}`,
    content: `範本測試（${def.name}）`,
    staffId,
    staffName
  });
}
