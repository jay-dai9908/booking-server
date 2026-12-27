// @ts-check
import prisma from '../../../prismaClient.js';
import { resolveLineTemplate } from '../templates.js';
import { formatBookingRef, formatDateStr } from './brandFlexBuilder.js';
import { assembleTemplateMessages } from './outboundLogService.js';
import { sendLinePushMessage } from './lineApiClient.js';

/**
 * @typedef {{
 *   id?: number | null;
 *   name?: string | null;
 *   line_user_id?: string | null;
 * }} LineRecipientUser
 */

/**
 * @typedef {{
 *   client?: typeof prisma;
 *   overrideDraft?: Record<string, unknown> | null;
 *   force?: boolean;
 *   httpsOrigin?: string | null;
 *   isAuto?: boolean;
 *   eventType?: string;
 * }} NotificationBuildOptions
 */

/**
 * Build booking confirmation Flex card using centralized template.
 * @param {{
 *   booking_ref?: unknown;
 *   session_date?: Date | string | null;
 *   time_range?: string;
 *   pax?: number;
 *   equipment_summary?: string;
 *   total_amount?: unknown;
 * }} reservation
 * @param {LineRecipientUser} [user]
 * @param {NotificationBuildOptions} [opts]
 */
export const buildBookingConfirmationFlex = async (
  reservation,
  user = {},
  { client = prisma, overrideDraft = null, force = false, httpsOrigin = null } = {}
) => {
  const shortRef = formatBookingRef(reservation.booking_ref ? String(reservation.booking_ref) : '');
  const frontendUrl = process.env['FRONTEND_URL'] || 'https://shiguangstudio.com';
  const historyUrl = `${frontendUrl}/history`;
  const dateDisplay = formatDateStr(reservation.session_date);
  const totalAmountNum = reservation.total_amount != null ? Number(reservation.total_amount) : null;

  const vars = {
    name: user?.name || '貴賓',
    booking_ref: shortRef,
    date: dateDisplay,
    time_range: reservation.time_range || '已排定時段',
    pax: String(reservation.pax ?? ''),
    equipment_summary: reservation.equipment_summary || '',
    total_amount: totalAmountNum != null && !Number.isNaN(totalAmountNum) ? totalAmountNum.toLocaleString() : ''
  };

  const tpl = await resolveLineTemplate(
    'booking_confirmed',
    vars,
    client,
    overrideDraft
  );

  if (!force && !overrideDraft && tpl.template_row_disabled) {
    return { skipped: /** @type {const} */ (true), reason: 'template_disabled', tpl };
  }

  const infoRows = [
    { label: '預約單號', value: shortRef },
    { label: '預約日期', value: dateDisplay },
    { label: '預約時段', value: reservation.time_range || '已排定時段' },
    { label: '預約人數', value: `${reservation.pax} 位` }
  ];

  if (reservation.equipment_summary) {
    infoRows.push({ label: '智能板', value: reservation.equipment_summary });
  }

  if (totalAmountNum != null && !Number.isNaN(totalAmountNum)) {
    infoRows.push({
      label: '應付金額',
      value: `NT$ ${totalAmountNum.toLocaleString()}`,
      color: '#8B5B43'
    });
  }

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: tpl.title,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows,
      buttonLabel: tpl.button_label || '查看 / 管理我的預約',
      buttonUrl: historyUrl,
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
    flexMessage: assembled.flexMessage,
    messages: assembled.messages,
    warnings: assembled.warnings
  };
};

/**
 * Send automated booking confirmation Flex card.
 * @param {Parameters<typeof buildBookingConfirmationFlex>[0]} reservation
 * @param {LineRecipientUser | null | undefined} user
 * @param {NotificationBuildOptions} [options]
 */
export const sendBookingConfirmationNotification = async (reservation, user, options = {}) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;

  const built = await buildBookingConfirmationFlex(reservation, user, options);
  if (built.skipped) return { skipped: true, reason: built.reason };

  return sendLinePushMessage(user.line_user_id, built.messages || [built.flexMessage], {
    isAuto: options.isAuto !== undefined ? options.isAuto : true,
    eventType: 'booking_confirmed',
    userId: user.id || null,
    bookingRef: reservation.booking_ref ? String(reservation.booking_ref) : null,
    title: built.tpl.title,
    content: `${formatDateStr(reservation.session_date)} ${reservation.time_range || ''}（${reservation.pax} 位）`
  });
};

/**
 * Send automated booking cancellation notification.
 * @param {{
 *   booking_ref?: string;
 *   session_date?: Date | string | null;
 *   time_range?: string;
 * }} reservation
 * @param {LineRecipientUser | null | undefined} user
 * @param {'admin' | 'customer' | string} [cancelledBy]
 * @param {NotificationBuildOptions} [options]
 */
export const sendBookingCancellationNotification = async (reservation, user, cancelledBy = 'admin', options = {}) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;

  const shortRef = formatBookingRef(reservation.booking_ref);
  const frontendUrl = process.env['FRONTEND_URL'] || 'https://shiguangstudio.com';
  const bookingUrl = `${frontendUrl}/booking`;
  const dateDisplay = formatDateStr(reservation.session_date);
  const cancelledSource = cancelledBy === 'admin' ? '門市人員取消' : '顧客自行取消';
  const client = options.client || prisma;

  const vars = {
    name: user.name || '貴賓',
    booking_ref: shortRef,
    date: dateDisplay,
    time_range: reservation.time_range || '原時段',
    cancelled_by: cancelledSource
  };

  const tpl = await resolveLineTemplate(
    'booking_cancelled',
    vars,
    client,
    options.overrideDraft || null
  );
  if (!options.force && !options.overrideDraft && tpl.template_row_disabled) {
    return { skipped: true, reason: 'template_disabled' };
  }

  const infoRows = [
    { label: '預約單號', value: shortRef },
    { label: '預約日期', value: dateDisplay },
    { label: '預約時段', value: reservation.time_range || '原時段' },
    { label: '取消來源', value: cancelledSource }
  ];

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: tpl.title,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows,
      buttonLabel: tpl.button_label || '前往重新線上預約',
      buttonUrl: bookingUrl,
      tagText: tpl.tag_text
    },
    tpl,
    vars,
    client,
    httpsOrigin: options.httpsOrigin || null
  });

  return sendLinePushMessage(user.line_user_id, assembled.messages, {
    isAuto: options.isAuto !== undefined ? options.isAuto : true,
    eventType: 'booking_cancelled',
    userId: user.id || null,
    bookingRef: reservation.booking_ref ? String(reservation.booking_ref) : null,
    title: tpl.title,
    content: `${dateDisplay} ${reservation.time_range || ''}`
  });
};

/**
 * Build 24h-before booking reminder Flex card (regular & self-service).
 * @param {{
 *   booking_ref?: string;
 *   is_self_service?: boolean;
 *   session_date?: Date | string | null;
 *   time_range?: string;
 *   pax?: number;
 *   open_at?: string;
 *   iron_text?: string;
 *   store_address?: string;
 *   store_hours_text?: string;
 * }} info
 * @param {LineRecipientUser} [user]
 * @param {NotificationBuildOptions} [opts]
 */
export const buildBookingReminderFlex = async (
  info,
  user = {},
  { client = prisma, overrideDraft = null, force = false, httpsOrigin = null } = {}
) => {
  const frontendUrl = (process.env['FRONTEND_URL'] || 'https://shiguangstudio.com').replace(/\/+$/, '');
  const isSelf = Boolean(info.is_self_service);
  const templateKey = isSelf ? 'booking_reminder_1d_self' : 'booking_reminder_1d_regular';
  const shortRef = formatBookingRef(info.booking_ref);
  const dateDisplay = formatDateStr(info.session_date);

  const vars = {
    name: user?.name || '貴賓',
    booking_ref: shortRef,
    date: dateDisplay,
    time_range: info.time_range || '',
    pax: String(info.pax ?? ''),
    open_at: info.open_at || '',
    iron_text: info.iron_text || '店員會在今天下午到店協助熨燙',
    store_address: info.store_address || '請依門市公告地址前往',
    store_hours_text: info.store_hours_text || ''
  };

  const tpl = await resolveLineTemplate(
    templateKey,
    vars,
    client,
    overrideDraft
  );

  if (!force && !overrideDraft && !tpl.is_enabled) {
    return { skipped: /** @type {const} */ (true), reason: 'template_disabled', tpl };
  }

  const infoRows = [
    { label: '預約編號', value: shortRef },
    { label: '預約日期', value: dateDisplay },
    { label: '預約時段', value: info.time_range || '' },
    { label: '預約人數', value: `${info.pax || 1} 位` }
  ];
  if (isSelf && info.open_at) {
    infoRows.push({ label: '最早進場', value: `${info.open_at} 起`, color: '#2E7D32' });
  }
  if (info.store_address) {
    infoRows.push({ label: '門市地址', value: info.store_address });
  }

  const selfGuideBtn = {
    label: '半自助進店注意事項與指南',
    url: `${frontendUrl}/guide/self-service`,
    style: 'primary',
    color: '#7D4226'
  };
  const primaryActionLabel = tpl.button_label || (isSelf ? '打開我的預約 / 進場 QR' : '查看我的預約');
  const historyBookingsUrl = `${frontendUrl}/history?tab=bookings`;

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: tpl.title,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows,
      ...(isSelf
        ? {
            buttons: [
              selfGuideBtn,
              {
                label: primaryActionLabel,
                url: historyBookingsUrl,
                style: 'secondary'
              }
            ]
          }
        : {
            buttonLabel: primaryActionLabel,
            buttonUrl: historyBookingsUrl
          }),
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
    dateDisplay,
    flexMessage: assembled.flexMessage,
    messages: assembled.messages,
    warnings: assembled.warnings
  };
};

/**
 * Send automated 24h-before booking reminder Flex card (regular & self-service).
 * @param {Parameters<typeof buildBookingReminderFlex>[0]} info
 * @param {LineRecipientUser | null | undefined} user
 * @param {NotificationBuildOptions} [options]
 */
export const sendBookingReminderNotification = async (info, user, options = {}) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;

  const built = await buildBookingReminderFlex(info, user, options);
  if (built.skipped) return { skipped: true, reason: built.reason };

  return sendLinePushMessage(user.line_user_id, built.messages, {
    isAuto: options.isAuto !== undefined ? options.isAuto : true,
    eventType: options.eventType || 'booking_reminder_1d',
    userId: user.id || null,
    bookingRef: info.booking_ref || null,
    title: built.tpl.title,
    content: `${built.dateDisplay} ${info.time_range || ''}（${info.pax || 1} 位）`
  });
};
