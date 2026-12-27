// @ts-check
import prisma from '../../../prismaClient.js';
import { toTaipeiDateString } from '../../../../../shared/time.js';
import { resolveLineTemplate } from '../templates.js';
import { formatBookingRef, formatTaipeiDateTimeZh } from './brandFlexBuilder.js';
import { assembleTemplateMessages } from './outboundLogService.js';
import { sendLinePushMessage } from './lineApiClient.js';

/** @typedef {import('./bookingFlexBuilder.js').LineRecipientUser} LineRecipientUser */
/** @typedef {import('./bookingFlexBuilder.js').NotificationBuildOptions} NotificationBuildOptions */

/**
 * @typedef {{
 *   booking_ref?: unknown;
 *   session_date?: Date | string | null;
 *   time_range?: string;
 *   amount_due?: number;
 *   deadline_at?: Date | string | null;
 *   pass_restored?: boolean;
 *   open_at?: string;
 *   note?: string | null;
 * }} SelfServicePrepayInfo
 */

/**
 * Build half-self-service transfer-pending Flex card.
 * @param {SelfServicePrepayInfo} info
 * @param {LineRecipientUser} [user]
 * @param {NotificationBuildOptions} [opts]
 */
export const buildSelfServiceTransferPendingFlex = async (
  info,
  user = {},
  { client = prisma, overrideDraft = null, force = false, httpsOrigin = null } = {}
) => {
  const frontendUrl = process.env['FRONTEND_URL'] || 'https://shiguangstudio.com';
  const deadlineDisplay = formatTaipeiDateTimeZh(info.deadline_at);
  const amountText = `NT$ ${(info.amount_due || 0).toLocaleString()}`;
  const dateStr = toTaipeiDateString(info.session_date) || '指定日期';

  const refStr = info.booking_ref ? String(info.booking_ref) : '';
  const vars = {
    name: user?.name || '貴賓',
    booking_ref: formatBookingRef(refStr),
    date: dateStr,
    time_range: info.time_range || '',
    amount_due: (info.amount_due || 0).toLocaleString(),
    deadline: deadlineDisplay
  };

  const tpl = await resolveLineTemplate(
    'self_prepay_pending',
    vars,
    client,
    overrideDraft
  );
  if (!force && !overrideDraft && (!tpl.is_enabled || tpl.template_row_disabled)) {
    return { skipped: /** @type {const} */ (true), reason: 'template_disabled', tpl };
  }

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: tpl.title,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows: [
        { label: '預約編號', value: formatBookingRef(refStr) },
        { label: '預約日期', value: dateStr },
        { label: '預約時段', value: info.time_range || '' },
        { label: '需匯金額', value: amountText, color: '#8B5B43' },
        { label: '付款期限', value: deadlineDisplay, color: '#C65332' }
      ],
      buttonLabel: tpl.button_label || '查看匯款帳號與回報末五碼',
      buttonUrl: `${frontendUrl}/history?tab=bookings`,
      tagText: tpl.tag_text
    },
    tpl,
    vars,
    client,
    httpsOrigin
  });

  return {
    skipped: /** @type {const} */ (false),
    tpl,
    amountText,
    deadlineDisplay,
    flexMessage: assembled.flexMessage,
    messages: assembled.messages,
    warnings: assembled.warnings
  };
};

/**
 * 半自助預約（需匯款）：建立後通知請於期限前完成匯款
 * @param {SelfServicePrepayInfo} info
 * @param {LineRecipientUser | null | undefined} user
 * @param {NotificationBuildOptions} [options]
 */
export const sendSelfServiceTransferPendingNotification = async (info, user, options = {}) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;

  const built = await buildSelfServiceTransferPendingFlex(info, user, options);
  if (built.skipped) return { skipped: true, reason: built.reason };

  return sendLinePushMessage(user.line_user_id, built.messages, {
    isAuto: options.isAuto !== undefined ? options.isAuto : true,
    eventType: 'self_prepay_pending',
    userId: user.id || null,
    bookingRef: info.booking_ref ? String(info.booking_ref) : null,
    title: built.tpl.title,
    content: `${built.amountText}（期限：${built.deadlineDisplay}）`
  });
};

/**
 * 半自助預約逾期未付款：系統自動取消通知
 * @param {SelfServicePrepayInfo} info
 * @param {LineRecipientUser | null | undefined} user
 * @param {NotificationBuildOptions} [options]
 */
export const sendSelfServiceExpiredNotification = async (info, user, options = {}) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;
  const frontendUrl = process.env['FRONTEND_URL'] || 'https://shiguangstudio.com';
  const dateStr = toTaipeiDateString(info.session_date) || '';
  const passRestoredLine = info.pass_restored ? '\n\n先前扣除的計次不限時卡次數已退回您的帳戶。' : '';
  const client = options.client || prisma;

  const refStr = info.booking_ref ? String(info.booking_ref) : '';
  const vars = {
    name: user.name || '貴賓',
    booking_ref: formatBookingRef(refStr),
    date: dateStr,
    time_range: info.time_range || '',
    pass_restored_line: passRestoredLine
  };

  const tpl = await resolveLineTemplate(
    'self_prepay_expired',
    vars,
    client,
    options.overrideDraft || null
  );
  if (!options.force && !options.overrideDraft && (!tpl.is_enabled || tpl.template_row_disabled)) {
    return { skipped: true, reason: 'template_disabled' };
  }

  const infoRows = [
    { label: '預約編號', value: formatBookingRef(refStr) },
    { label: '預約日期', value: dateStr },
    { label: '預約時段', value: info.time_range || '' }
  ];
  if (info.pass_restored) {
    infoRows.push({ label: '卡券次數', value: '計次不限時卡的次數已退回', color: '#2E7D32' });
  }

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: tpl.title,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows,
      buttonLabel: tpl.button_label || '前往重新線上預約',
      buttonUrl: `${frontendUrl}/booking`,
      tagText: tpl.tag_text
    },
    tpl,
    vars,
    client,
    httpsOrigin: options.httpsOrigin || null
  });

  return sendLinePushMessage(user.line_user_id, assembled.messages, {
    isAuto: options.isAuto !== undefined ? options.isAuto : true,
    eventType: 'self_prepay_expired',
    userId: user.id || null,
    bookingRef: info.booking_ref ? String(info.booking_ref) : null,
    title: tpl.title,
    content: `${dateStr} ${info.time_range || ''}`.trim()
  });
};

/**
 * 半自助預約對帳完成：確認可進場通知
 * @param {SelfServicePrepayInfo} info
 * @param {LineRecipientUser | null | undefined} user
 * @param {NotificationBuildOptions} [options]
 */
export const sendSelfServiceVerifiedNotification = async (info, user, options = {}) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;
  const frontendUrl = (process.env['FRONTEND_URL'] || 'https://shiguangstudio.com').replace(/\/+$/, '');
  const dateStr = toTaipeiDateString(info.session_date) || '';
  const client = options.client || prisma;

  const refStr = info.booking_ref ? String(info.booking_ref) : '';
  const vars = {
    name: user.name || '貴賓',
    booking_ref: formatBookingRef(refStr),
    date: dateStr,
    time_range: info.time_range || '',
    open_at: info.open_at || ''
  };

  const tpl = await resolveLineTemplate(
    'self_prepay_verified',
    vars,
    client,
    options.overrideDraft || null
  );
  if (!options.force && !options.overrideDraft && (!tpl.is_enabled || tpl.template_row_disabled)) {
    return { skipped: true, reason: 'template_disabled' };
  }

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: tpl.title,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows: [
        { label: '預約編號', value: formatBookingRef(refStr) },
        { label: '預約日期', value: dateStr },
        { label: '預約時段', value: info.time_range || '' },
        { label: '最早進場', value: `${info.open_at || ''} 起`, color: '#2E7D32' }
      ],
      buttons: [
        {
          label: '半自助進店注意事項與指南',
          url: `${frontendUrl}/guide/self-service`,
          style: 'primary',
          color: '#7D4226'
        },
        {
          label: tpl.button_label || '查看預約詳情',
          url: `${frontendUrl}/history?tab=bookings`,
          style: 'secondary'
        }
      ],
      tagText: tpl.tag_text
    },
    tpl,
    vars,
    client,
    httpsOrigin: options.httpsOrigin || null
  });

  return sendLinePushMessage(user.line_user_id, assembled.messages, {
    isAuto: options.isAuto !== undefined ? options.isAuto : true,
    eventType: 'self_prepay_verified',
    userId: user.id || null,
    bookingRef: info.booking_ref ? String(info.booking_ref) : null,
    title: tpl.title,
    content: `當天 ${info.open_at || ''} 起可進場`
  });
};

/**
 * 半自助預約金額不符通知
 * @param {SelfServicePrepayInfo} info
 * @param {LineRecipientUser | null | undefined} user
 * @param {NotificationBuildOptions} [options]
 */
export const sendSelfServiceMismatchNotification = async (info, user, options = {}) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;
  const frontendUrl = process.env['FRONTEND_URL'] || 'https://shiguangstudio.com';
  const client = options.client || prisma;

  const refStr = info.booking_ref ? String(info.booking_ref) : '';
  const vars = {
    name: user.name || '貴賓',
    booking_ref: formatBookingRef(refStr),
    amount_due: (info.amount_due || 0).toLocaleString(),
    note_suffix: info.note ? `（說明：${info.note}）` : ''
  };

  const tpl = await resolveLineTemplate(
    'self_prepay_mismatch',
    vars,
    client,
    options.overrideDraft || null
  );
  if (!options.force && !options.overrideDraft && (!tpl.is_enabled || tpl.template_row_disabled)) {
    return { skipped: true, reason: 'template_disabled' };
  }

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: tpl.title,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows: [
        { label: '預約編號', value: formatBookingRef(refStr) },
        { label: '應匯金額', value: `NT$ ${(info.amount_due || 0).toLocaleString()}`, color: '#C65332' },
        ...(info.note ? [{ label: '備註說明', value: info.note }] : [])
      ],
      buttonLabel: tpl.button_label || '查看我的預約',
      buttonUrl: `${frontendUrl}/history?tab=bookings`,
      tagText: tpl.tag_text
    },
    tpl,
    vars,
    client,
    httpsOrigin: options.httpsOrigin || null
  });

  return sendLinePushMessage(user.line_user_id, assembled.messages, {
    isAuto: options.isAuto !== undefined ? options.isAuto : true,
    eventType: 'self_prepay_mismatch',
    userId: user.id || null,
    bookingRef: info.booking_ref ? String(info.booking_ref) : null,
    title: tpl.title,
    content: info.note || `應匯金額 NT$ ${(info.amount_due || 0).toLocaleString()}`
  });
};

/**
 * 半自助預約催款提醒通知
 * @param {SelfServicePrepayInfo} info
 * @param {LineRecipientUser | null | undefined} user
 * @param {NotificationBuildOptions} [options]
 */
export const sendSelfServiceRemindNotification = async (info, user, options = {}) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;
  const frontendUrl = process.env['FRONTEND_URL'] || 'https://shiguangstudio.com';
  const deadlineDisplay = formatTaipeiDateTimeZh(info.deadline_at);
  const dateStr = toTaipeiDateString(info.session_date) || '';
  const client = options.client || prisma;

  const refStr = info.booking_ref ? String(info.booking_ref) : '';
  const vars = {
    name: user.name || '貴賓',
    booking_ref: formatBookingRef(refStr),
    date: dateStr,
    amount_due: (info.amount_due || 0).toLocaleString(),
    deadline: deadlineDisplay
  };

  const tpl = await resolveLineTemplate(
    'self_prepay_remind',
    vars,
    client,
    options.overrideDraft || null
  );
  if (!options.force && !options.overrideDraft && (!tpl.is_enabled || tpl.template_row_disabled)) {
    return { skipped: true, reason: 'template_disabled' };
  }

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: tpl.title,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows: [
        { label: '預約編號', value: formatBookingRef(refStr) },
        { label: '預約日期', value: dateStr },
        { label: '需匯金額', value: `NT$ ${(info.amount_due || 0).toLocaleString()}`, color: '#8B5B43' },
        { label: '付款期限', value: deadlineDisplay, color: '#C65332' }
      ],
      buttonLabel: tpl.button_label || '前往回報末五碼',
      buttonUrl: `${frontendUrl}/history?tab=bookings`,
      tagText: tpl.tag_text
    },
    tpl,
    vars,
    client,
    httpsOrigin: options.httpsOrigin || null
  });

  return sendLinePushMessage(user.line_user_id, assembled.messages, {
    isAuto: options.isAuto !== undefined ? options.isAuto : true,
    eventType: 'self_prepay_remind',
    userId: user.id || null,
    bookingRef: info.booking_ref ? String(info.booking_ref) : null,
    title: tpl.title,
    content: `請於 ${deadlineDisplay} 前完成匯款並回報末五碼`
  });
};
