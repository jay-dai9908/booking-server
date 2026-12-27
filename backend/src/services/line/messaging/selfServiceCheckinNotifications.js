// @ts-check
import prisma from '../../../prismaClient.js';
import { signSelfWorkToken } from '../../selfService/workToken.js';
import { resolveLineTemplate } from '../templates.js';
import { getErrMessage } from '../lineControllerHelpers.js';
import { assembleTemplateMessages } from './outboundLogService.js';
import { sendLinePushMessage } from './lineApiClient.js';

/** @typedef {import('./bookingFlexBuilder.js').LineRecipientUser} LineRecipientUser */
/** @typedef {import('./bookingFlexBuilder.js').NotificationBuildOptions} NotificationBuildOptions */

/**
 * @typedef {{
 *   booking_ref?: string;
 *   session_date?: Date | string;
 *   seats?: string[];
 *   zone?: string;
 *   open_at?: string;
 *   until?: string;
 *   iron_text?: string;
 *   boards?: Array<{ name: string; quantity: number }>;
 * }} SelfServiceFirstCheckinInfo
 */

/**
 * Build half-self-service 3-button first-checkin Flex card using centralized template.
 * @param {SelfServiceFirstCheckinInfo} info
 * @param {NotificationBuildOptions} [opts]
 */
export const buildSelfServiceFirstCheckinFlex = async (
  info,
  { client = prisma, overrideDraft = null, force = false, httpsOrigin = null } = {}
) => {
  const frontendUrl = (process.env['FRONTEND_URL'] || 'https://shiguangstudio.com').replace(/\/+$/, '');

  const hasSeats = Array.isArray(info.seats) && info.seats.length > 0;
  const seatText = hasSeats
    ? `${info.seats.join('、')}${info.zone ? `（${info.zone}）` : ''}`
    : '請自由選擇空位';

  const infoRows = [
    { label: '座位', value: seatText, color: '#8B5B43' },
    { label: '可使用到', value: `今天 ${info.until || ''}` }
  ];

  if (Array.isArray(info.boards) && info.boards.length > 0) {
    const boardSummary = info.boards.map((b) => `${b.name} ×${b.quantity}`).join('、');
    infoRows.push({ label: '智能板', value: `${boardSummary}（已放置於座位桌上）` });
  }

  infoRows.push({ label: '進出方式', value: '期間憑進場 QR 或輸入預約人手機可自由進出' });

  const resolvedIronText = info.iron_text || '店員會在今天下午到店協助熨燙';
  const seatStepLine = hasSeats ? '請對照「我的預約」座位圖入座。' : '請先在店內自由選擇空位入座。';

  const vars = {
    until: info.until || '',
    seat_step_line: seatStepLine,
    iron_text: resolvedIronText
  };

  const tpl = await resolveLineTemplate(
    'self_first_checkin',
    vars,
    client,
    overrideDraft
  );

  if (!force && !overrideDraft && (!tpl.is_enabled || tpl.template_row_disabled)) {
    return { skipped: /** @type {const} */ (true), reason: 'template_disabled', tpl };
  }

  const selfGuideBtn = {
    label: '半自助進店注意事項與指南',
    url: `${frontendUrl}/guide/self-service`,
    style: 'primary',
    color: '#7D4226'
  };

  let buttons;
  if (info.booking_ref) {
    let scopedToken = '';
    try {
      scopedToken = signSelfWorkToken(info.booking_ref, info.session_date || new Date());
    } catch {
      scopedToken = '';
    }
    const qs = scopedToken ? `&t=${encodeURIComponent(scopedToken)}` : '';
    const refEnc = encodeURIComponent(info.booking_ref);
    buttons = [
      selfGuideBtn,
      {
        label: tpl.button_label || '打開進場條碼',
        url: `${frontendUrl}/self-work/${refEnc}?tab=pass${qs}`,
        style: 'primary',
        color: '#085E2B'
      },
      {
        label: '選擇作品燙法',
        url: `${frontendUrl}/self-work/${refEnc}?tab=iron${qs}`,
        style: 'primary',
        color: '#8B5B43'
      },
      {
        label: '未完成作品・存版上傳',
        url: `${frontendUrl}/self-work/${refEnc}?tab=storage${qs}`,
        style: 'secondary',
        color: '#EFE6DC'
      }
    ];
  } else {
    buttons = [
      selfGuideBtn,
      {
        label: '查看我的預約',
        url: `${frontendUrl}/history?tab=bookings`,
        style: 'secondary'
      }
    ];
  }

  const assembled = await assembleTemplateMessages({
    mainFlexParams: {
      title: tpl.title,
      subtitle: tpl.subtitle,
      bodyText: tpl.body_text,
      infoRows,
      buttons,
      tagText: tpl.tag_text,
      allowSeatRow: true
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
 * 報到機首次成功進門推播通知（示意圖 P5）
 * @param {SelfServiceFirstCheckinInfo} info
 * @param {LineRecipientUser | null | undefined} user
 * @param {NotificationBuildOptions} [options]
 */
export const sendSelfServiceFirstCheckinNotification = async (info, user, options = {}) => {
  if (!user?.line_user_id || user.line_user_id.startsWith('manual_')) return;

  const built = await buildSelfServiceFirstCheckinFlex(info, options);
  if (built.skipped) return { skipped: true, reason: built.reason };

  return sendLinePushMessage(user.line_user_id, built.messages || [built.flexMessage], {
    isAuto: options.isAuto !== undefined ? options.isAuto : true,
    eventType: 'self_first_checkin',
    userId: user.id || null,
    bookingRef: info.booking_ref || null,
    title: built.tpl.title,
    content: `今天可使用到 ${info.until || ''}`
  });
};

/**
 * Shared dedup helper for kiosk & manual staff check-in first-checkin notification.
 * Skips sending if LineMessageLog already has a sent or skipped_staff self_first_checkin for this booking_ref.
 * @param {typeof prisma} [db]
 * @param {SelfServiceFirstCheckinInfo} [info]
 * @param {LineRecipientUser | null} [user]
 * @param {{ notifyFn?: typeof sendSelfServiceFirstCheckinNotification }} [opts]
 */
export const sendSelfServiceFirstCheckinOnce = async (
  db = prisma,
  info = {},
  user = null,
  { notifyFn = sendSelfServiceFirstCheckinNotification } = {}
) => {
  const ref = info?.booking_ref ? String(info.booking_ref) : '';
  if (!ref || !user?.line_user_id || user.line_user_id.startsWith('manual_')) {
    return { skipped: true, reason: 'no_line_or_ref' };
  }

  if (db?.lineMessageLog?.findFirst) {
    try {
      const existing = await db.lineMessageLog.findFirst({
        where: {
          booking_ref: ref,
          event_type: 'self_first_checkin',
          status: { in: ['sent', 'skipped_staff'] }
        },
        select: { id: true, status: true }
      });
      if (existing) {
        return { deduplicated: true, existing_log_id: existing.id };
      }
    } catch (err) {
      console.warn('[lineMessaging] dedup lookup failed:', getErrMessage(err));
    }
  }

  return notifyFn(info, user);
};
