// @ts-check
import prisma from '../../prismaClient.js';
import auditService from '../audit/auditService.js';
import { isSafeHttpUrl, safeHttpUrl } from '../../../../shared/safeUrl.js';
import { validateCardThemePatch } from '../line/cardTheme.js';
import {
  HH_MM_RE,
  STORE_TEXT_FIELD_SPECS,
  VALID_BILLING_BLOCKS,
  VALID_DEFAULT_SPLIT_MODES,
  VALID_EARLY_LEAVE_MODES,
  didGlobalSettingFieldChange,
  parseStrictFiniteNumber,
  parseStrictInt,
  validatePaymentMethodsList
} from './globalSettingHelpers.js';

/**
 * Validate and build update payload for GlobalSetting without altering existing validation order.
 * @param {Record<string, unknown>} body
 * @param {{ oldSetting: Record<string, unknown> | null; effectiveOld: Record<string, unknown>; actorName: string }} ctx
 * @returns {Promise<{ error?: { status: number; payload: Record<string, unknown> }; dataToUpdate?: Record<string, unknown>; removedPaymentMethodsToCheck?: Array<{ key?: string; code?: string; label?: string }> }>}
 */
export async function buildGlobalSettingUpdateData(body, { oldSetting, effectiveOld, actorName }) {
  const {
    weekday_hourly_price,
    weekday_unlimited_price,
    weekend_hourly_price,
    weekend_unlimited_price,
    self_weekday_hourly_price,
    self_weekday_unlimited_price,
    self_weekend_hourly_price,
    self_weekend_unlimited_price,
    show_price_cards,
    price_notice_text,
    show_announcement,
    announcement_text,
    show_line_button,
    line_button_url,
    official_line_url,
    store_phone,
    store_latitude,
    store_longitude,
    require_line_login_every_time,
    enable_preview_page,
    preview_disabled_text,
    allow_equipment_exceed_pax,
    show_equipment_live_stock,
    equipment_discount_enabled,
    equipment_discount_buy_hours,
    equipment_discount_free_hours,
    equipment_discount_stackable,
    equipment_discount2_enabled,
    equipment_discount2_buy_hours,
    equipment_discount2_free_hours,
    line_messaging_token,
    line_channel_secret,
    line_automation_master_enabled,
    line_auto_push_enabled,
    line_auto_reply_enabled,
    line_postback_enabled,
    line_card_theme_json,
    line_auto_notify_booking,
    line_auto_notify_cancel,
    line_auto_reminder_regular,
    line_auto_reminder_self,
    line_skip_staff_auto_notify,
    line_media_retention_days,
    self_work_iron_retention_days,
    self_work_storage_retention_days,
    self_work_show_iron_note,
    self_work_show_storage_note,
    show_shop_button,
    shop_enabled,
    business_hours_json,
    booking_note_chips,
    guest_line_hint_text,
    default_session_capacity,
    max_active_bookings_per_user,
    max_pax_per_booking,
    payment_methods_json,
    print_enabled,
    cancel_pending_jobs,
    cancel_unprinted_jobs,
    billing_grace_minutes,
    billing_block_minutes,
    board_swap_grace_minutes,
    early_leave_mode,
    default_split_mode,
    cash_float_amount,
    auto_print_receipt,
    auto_print_summary,
    receipt_footer_text
  } = body;

  /** @type {Record<string, unknown>} */
  const dataToUpdate = {};
  const fail = (/** @type {Record<string, unknown>} */ payload) => ({ error: { status: 422, payload } });

  if (billing_grace_minutes !== undefined) {
    const parsed = parseStrictInt(billing_grace_minutes);
    if (parsed === null || parsed < 0 || parsed > 30) {
      return fail({ field: 'billing_grace_minutes', error: '超時寬限必須為 0 至 30 的整數' });
    }
    dataToUpdate.billing_grace_minutes = parsed;
  }
  if (billing_block_minutes !== undefined) {
    const parsed = parseStrictInt(billing_block_minutes);
    if (parsed === null || !VALID_BILLING_BLOCKS.has(parsed)) {
      return fail({ field: 'billing_block_minutes', error: '計費單位只能是 15、30 或 60 分鐘' });
    }
    dataToUpdate.billing_block_minutes = parsed;
  }
  if (board_swap_grace_minutes !== undefined) {
    const parsed = parseStrictInt(board_swap_grace_minutes);
    if (parsed === null || parsed < 0 || parsed > 30) {
      return fail({ field: 'board_swap_grace_minutes', error: '換板寬限必須為 0 至 30 的整數' });
    }
    dataToUpdate.board_swap_grace_minutes = parsed;
  }
  if (early_leave_mode !== undefined) {
    if (typeof early_leave_mode !== 'string' || !VALID_EARLY_LEAVE_MODES.has(early_leave_mode)) {
      return fail({ field: 'early_leave_mode', error: '提早離開計費模式必須為 booked 或 actual' });
    }
    dataToUpdate.early_leave_mode = early_leave_mode;
  }
  if (default_split_mode !== undefined) {
    if (typeof default_split_mode !== 'string' || !VALID_DEFAULT_SPLIT_MODES.has(default_split_mode)) {
      return fail({ field: 'default_split_mode', error: '預設分攤方式必須為 proportional、even 或 first' });
    }
    dataToUpdate.default_split_mode = default_split_mode;
  }
  if (cash_float_amount !== undefined) {
    const parsed = parseStrictInt(cash_float_amount);
    if (parsed === null || parsed < 0 || parsed > 100000) {
      return fail({ field: 'cash_float_amount', error: '收銀機起始零用金必須為 0 至 100000 的整數' });
    }
    dataToUpdate.cash_float_amount = parsed;
  }
  if (auto_print_receipt !== undefined) {
    if (typeof auto_print_receipt !== 'boolean') {
      return fail({ field: 'auto_print_receipt', error: '完成結帳就列印必須為布林值' });
    }
    dataToUpdate.auto_print_receipt = auto_print_receipt;
  }
  if (auto_print_summary !== undefined) {
    if (typeof auto_print_summary !== 'boolean') {
      return fail({ field: 'auto_print_summary', error: '整組結清時自動印總表必須為布林值' });
    }
    dataToUpdate.auto_print_summary = auto_print_summary;
  }
  if (receipt_footer_text !== undefined) {
    if (receipt_footer_text === null) {
      dataToUpdate.receipt_footer_text = null;
    } else if (typeof receipt_footer_text !== 'string') {
      return fail({ field: 'receipt_footer_text', error: '收據頁尾文字必須為字串' });
    } else {
      const trimmed = receipt_footer_text.trim();
      if (trimmed === '') {
        dataToUpdate.receipt_footer_text = null;
      } else {
        if (trimmed.length > 60) {
          return fail({ field: 'receipt_footer_text', error: '收據頁尾文字不可超過 60 字' });
        }
        const newlineCount = (trimmed.match(/\r?\n/g) || []).length;
        if (newlineCount > 2) {
          return fail({ field: 'receipt_footer_text', error: '收據頁尾文字最多只能有 2 個換行' });
        }
        dataToUpdate.receipt_footer_text = trimmed;
      }
    }
  }

  /** @type {Array<[string, unknown, string]>} */
  const priceFields = [
    ['weekday_hourly_price', weekday_hourly_price, '平日每小時價格'],
    ['weekday_unlimited_price', weekday_unlimited_price, '平日不限時價格'],
    ['weekend_hourly_price', weekend_hourly_price, '假日每小時價格'],
    ['weekend_unlimited_price', weekend_unlimited_price, '假日不限時價格']
  ];
  for (const [pKey, pVal, pLabel] of priceFields) {
    if (pVal !== undefined) {
      const parsed = parseStrictInt(pVal);
      if (parsed === null || parsed < 0 || parsed > 10000) {
        return fail({ field: pKey, error: `${pLabel}必須為 0 至 10000 的整數` });
      }
      dataToUpdate[pKey] = parsed;
    }
  }

  /** @type {Array<[string, unknown, string]>} */
  const nullablePriceFields = [
    ['self_weekday_hourly_price', self_weekday_hourly_price, '半自助平日每小時價格'],
    ['self_weekday_unlimited_price', self_weekday_unlimited_price, '半自助平日不限時價格'],
    ['self_weekend_hourly_price', self_weekend_hourly_price, '半自助假日每小時價格'],
    ['self_weekend_unlimited_price', self_weekend_unlimited_price, '半自助假日不限時價格']
  ];
  for (const [pKey, pVal, pLabel] of nullablePriceFields) {
    if (pVal !== undefined) {
      if (pVal === null || (typeof pVal === 'string' && pVal.trim() === '')) {
        dataToUpdate[pKey] = null;
      } else {
        const parsed = parseStrictInt(pVal);
        if (parsed === null || parsed < 0 || parsed > 10000) {
          return fail({ field: pKey, error: `${pLabel}必須為 0 至 10000 的整數` });
        }
        dataToUpdate[pKey] = parsed;
      }
    }
  }

  if (default_session_capacity !== undefined) {
    const parsed = parseStrictInt(default_session_capacity);
    if (parsed === null || parsed < 1 || parsed > 200) {
      return fail({ field: 'default_session_capacity', error: '預設時段人數上限必須為 1 至 200 的整數' });
    }
    dataToUpdate.default_session_capacity = parsed;
  }
  if (max_active_bookings_per_user !== undefined) {
    const parsed = parseStrictInt(max_active_bookings_per_user);
    if (parsed === null || parsed < 0 || parsed > 100) {
      return fail({ field: 'max_active_bookings_per_user', error: '每位會員有效預約筆數上限必須為 0 至 100 的整數' });
    }
    dataToUpdate.max_active_bookings_per_user = parsed;
  }
  if (max_pax_per_booking !== undefined) {
    const parsed = parseStrictInt(max_pax_per_booking);
    if (parsed === null || parsed < 0 || parsed > 100) {
      return fail({ field: 'max_pax_per_booking', error: '單筆線上預約人數上限必須為 0 至 100 的整數' });
    }
    dataToUpdate.max_pax_per_booking = parsed;
  }

  if (business_hours_json !== undefined && didGlobalSettingFieldChange('business_hours_json', business_hours_json, oldSetting, effectiveOld)) {
    if (!business_hours_json || typeof business_hours_json !== 'object' || Array.isArray(business_hours_json)) {
      return fail({ field: 'business_hours_json', error: '營業時間格式無效' });
    }
    for (const [, dayHours] of Object.entries(business_hours_json)) {
      if (
        !dayHours ||
        typeof dayHours !== 'object' ||
        typeof dayHours.start !== 'string' ||
        typeof dayHours.end !== 'string' ||
        !HH_MM_RE.test(dayHours.start) ||
        !HH_MM_RE.test(dayHours.end) ||
        dayHours.start >= dayHours.end
      ) {
        return fail({
          field: 'business_hours_json',
          error: '每天的營業時間須為 HH:MM，且開始時間必須早於結束時間'
        });
      }
    }
    dataToUpdate.business_hours_json = business_hours_json;
  }

  if (official_line_url !== undefined) {
    if (official_line_url !== null && (typeof official_line_url !== 'string' || (official_line_url.trim() && !isSafeHttpUrl(official_line_url)))) {
      return fail({ field: 'official_line_url', code: 'INVALID_URL', error: '網址必須以 http:// 或 https:// 開頭' });
    }
    const cleanOfficialUrl = safeHttpUrl(official_line_url, null);
    dataToUpdate.official_line_url = cleanOfficialUrl;
    if (line_button_url === undefined) {
      dataToUpdate.line_button_url = cleanOfficialUrl;
    }
  }
  if (line_button_url !== undefined) {
    if (line_button_url !== null && (typeof line_button_url !== 'string' || (line_button_url.trim() && !isSafeHttpUrl(line_button_url)))) {
      return fail({ field: 'line_button_url', code: 'INVALID_URL', error: '網址必須以 http:// 或 https:// 開頭' });
    }
    const cleanBtnUrl = safeHttpUrl(line_button_url, null);
    dataToUpdate.line_button_url = cleanBtnUrl;
    if (dataToUpdate.official_line_url === undefined) {
      dataToUpdate.official_line_url = cleanBtnUrl;
    }
  }
  if (store_phone !== undefined) {
    if (store_phone === null) {
      dataToUpdate.store_phone = null;
    } else if (typeof store_phone !== 'string') {
      return fail({ field: 'store_phone', error: '店家電話必須為字串' });
    } else {
      const trimmed = store_phone.trim();
      if (trimmed.length > 30) {
        return fail({ field: 'store_phone', error: '店家電話不可超過 30 字' });
      }
      dataToUpdate.store_phone = trimmed || null;
    }
  }

  if (store_latitude !== undefined) {
    if (store_latitude === null || (typeof store_latitude === 'string' && store_latitude.trim() === '')) {
      dataToUpdate.store_latitude = null;
    } else {
      const parsedLat = parseStrictFiniteNumber(store_latitude);
      if (parsedLat === null || parsedLat < -90 || parsedLat > 90) {
        return fail({ field: 'store_latitude', error: '門市緯度必須為 -90 至 90 的數值' });
      }
      dataToUpdate.store_latitude = parsedLat;
    }
  }
  if (store_longitude !== undefined) {
    if (store_longitude === null || (typeof store_longitude === 'string' && store_longitude.trim() === '')) {
      dataToUpdate.store_longitude = null;
    } else {
      const parsedLng = parseStrictFiniteNumber(store_longitude);
      if (parsedLng === null || parsedLng < -180 || parsedLng > 180) {
        return fail({ field: 'store_longitude', error: '門市經度必須為 -180 至 180 的數值' });
      }
      dataToUpdate.store_longitude = parsedLng;
    }
  }

  for (const spec of STORE_TEXT_FIELD_SPECS) {
    const rawVal = body[spec.key];
    if (rawVal === undefined) continue;
    if (rawVal === null) {
      dataToUpdate[spec.key] = null;
      continue;
    }
    if (typeof rawVal !== 'string') {
      return fail({ field: spec.key, error: `${spec.label}必須為字串` });
    }
    const trimmed = rawVal.trim();
    if (trimmed.length > spec.maxLen) {
      return fail({ field: spec.key, error: `${spec.label}不可超過 ${spec.maxLen} 字` });
    }
    if (spec.requireHttps && trimmed && !/^https:\/\/\S+$/i.test(trimmed)) {
      return fail({ field: spec.key, error: `${spec.label}須以 https:// 開頭，且不可包含空白` });
    }
    dataToUpdate[spec.key] = trimmed || null;
  }

  if (print_enabled !== undefined) {
    dataToUpdate.print_enabled = Boolean(print_enabled);
    if (dataToUpdate.print_enabled === false && (cancel_pending_jobs || cancel_unprinted_jobs)) {
      const unprintedJobs = await prisma.printJob.findMany({
        where: { status: { in: ['queued', 'claimed'] } }
      });
      if (unprintedJobs.length > 0) {
        await prisma.printJob.updateMany({
          where: { id: { in: unprintedJobs.map((j) => j.id) } },
          data: { status: 'cancelled' }
        });
        await auditService.log(prisma, {
          event_type: 'print_jobs_cancelled',
          category: 'print',
          summary: `關閉列印，已取消 ${unprintedJobs.length} 張未印單據`,
          staff_name: actorName,
          device_label: '後台'
        }).catch((err) => console.error('Failed to log audit event for print_jobs_cancelled:', err));
      }
    }
  }

  /** @type {Array<{ key?: string; code?: string; label?: string }>} */
  let removedPaymentMethodsToCheck = [];
  if (payment_methods_json !== undefined) {
    const pmResult = validatePaymentMethodsList(payment_methods_json, effectiveOld.payment_methods_json);
    if (pmResult.error) return fail(pmResult.error);
    dataToUpdate.payment_methods_json = pmResult.validatedMethods;
    removedPaymentMethodsToCheck = pmResult.removedPaymentMethodsToCheck || [];
  }

  if (booking_note_chips !== undefined && Array.isArray(booking_note_chips)) {
    dataToUpdate.booking_note_chips = booking_note_chips
      .map((s) => String(s || '').trim())
      .filter(Boolean)
      .map((s) => s.slice(0, 12))
      .slice(0, 8);
  }
  if (guest_line_hint_text !== undefined) {
    dataToUpdate.guest_line_hint_text = typeof guest_line_hint_text === 'string' ? guest_line_hint_text.trim() : null;
  }
  if (show_price_cards !== undefined) dataToUpdate.show_price_cards = Boolean(show_price_cards);
  if (price_notice_text !== undefined) dataToUpdate.price_notice_text = price_notice_text;
  if (show_announcement !== undefined) dataToUpdate.show_announcement = Boolean(show_announcement);
  if (announcement_text !== undefined) dataToUpdate.announcement_text = announcement_text;
  if (show_line_button !== undefined) dataToUpdate.show_line_button = Boolean(show_line_button);
  if (require_line_login_every_time !== undefined) dataToUpdate.require_line_login_every_time = Boolean(require_line_login_every_time);
  if (enable_preview_page !== undefined) dataToUpdate.enable_preview_page = Boolean(enable_preview_page);
  if (preview_disabled_text !== undefined) dataToUpdate.preview_disabled_text = preview_disabled_text;
  if (allow_equipment_exceed_pax !== undefined) dataToUpdate.allow_equipment_exceed_pax = Boolean(allow_equipment_exceed_pax);
  if (show_equipment_live_stock !== undefined) dataToUpdate.show_equipment_live_stock = Boolean(show_equipment_live_stock);
  if (equipment_discount_enabled !== undefined) dataToUpdate.equipment_discount_enabled = Boolean(equipment_discount_enabled);
  if (equipment_discount_buy_hours !== undefined) dataToUpdate.equipment_discount_buy_hours = Math.max(1, parseInt(String(equipment_discount_buy_hours), 10) || 3);
  if (equipment_discount_free_hours !== undefined) dataToUpdate.equipment_discount_free_hours = Math.max(1, parseInt(String(equipment_discount_free_hours), 10) || 1);
  if (equipment_discount_stackable !== undefined) dataToUpdate.equipment_discount_stackable = Boolean(equipment_discount_stackable);
  if (equipment_discount2_enabled !== undefined) dataToUpdate.equipment_discount2_enabled = Boolean(equipment_discount2_enabled);
  if (equipment_discount2_buy_hours !== undefined) dataToUpdate.equipment_discount2_buy_hours = Math.max(1, parseInt(String(equipment_discount2_buy_hours), 10) || 8);
  if (equipment_discount2_free_hours !== undefined) dataToUpdate.equipment_discount2_free_hours = Math.max(1, parseInt(String(equipment_discount2_free_hours), 10) || 4);

  if (line_messaging_token !== undefined) {
    if (line_messaging_token === '' || line_messaging_token === null) {
      dataToUpdate.line_messaging_token = null;
    } else if (typeof line_messaging_token === 'string' && !line_messaging_token.includes('•') && !line_messaging_token.includes('****')) {
      dataToUpdate.line_messaging_token = line_messaging_token.trim();
    }
  }
  if (line_channel_secret !== undefined) {
    if (line_channel_secret === '' || line_channel_secret === null) {
      dataToUpdate.line_channel_secret = null;
    } else if (typeof line_channel_secret === 'string' && !line_channel_secret.includes('•') && !line_channel_secret.includes('****')) {
      dataToUpdate.line_channel_secret = line_channel_secret.trim();
    }
  }
  if (line_automation_master_enabled !== undefined) dataToUpdate.line_automation_master_enabled = Boolean(line_automation_master_enabled);
  if (line_auto_push_enabled !== undefined) dataToUpdate.line_auto_push_enabled = Boolean(line_auto_push_enabled);
  if (line_auto_reply_enabled !== undefined) dataToUpdate.line_auto_reply_enabled = Boolean(line_auto_reply_enabled);
  if (line_postback_enabled !== undefined) dataToUpdate.line_postback_enabled = Boolean(line_postback_enabled);
  if (line_card_theme_json !== undefined) {
    dataToUpdate.line_card_theme_json = validateCardThemePatch(line_card_theme_json, {
      allowNull: true,
      fieldName: 'line_card_theme_json'
    });
  }
  if (line_auto_notify_booking !== undefined) dataToUpdate.line_auto_notify_booking = Boolean(line_auto_notify_booking);
  if (line_auto_notify_cancel !== undefined) dataToUpdate.line_auto_notify_cancel = Boolean(line_auto_notify_cancel);
  if (line_auto_reminder_regular !== undefined) dataToUpdate.line_auto_reminder_regular = Boolean(line_auto_reminder_regular);
  if (line_auto_reminder_self !== undefined) dataToUpdate.line_auto_reminder_self = Boolean(line_auto_reminder_self);
  if (line_skip_staff_auto_notify !== undefined) dataToUpdate.line_skip_staff_auto_notify = Boolean(line_skip_staff_auto_notify);

  for (const [k, label] of /** @type {const} */ ([
    ['line_media_retention_days', 'LINE 圖片保存天數'],
    ['self_work_iron_retention_days', '已完成作品圖片保存天數'],
    ['self_work_storage_retention_days', '未完成存版圖片保存天數']
  ])) {
    if (body[k] !== undefined) {
      const parsedDays = parseStrictInt(body[k]);
      if (parsedDays === null || parsedDays < 1 || parsedDays > 365) {
        return fail({ field: k, error: `${label}必須為 1 至 365 的整數` });
      }
      dataToUpdate[k] = parsedDays;
    }
  }
  if (self_work_show_iron_note !== undefined) dataToUpdate.self_work_show_iron_note = Boolean(self_work_show_iron_note);
  if (self_work_show_storage_note !== undefined) dataToUpdate.self_work_show_storage_note = Boolean(self_work_show_storage_note);
  if (show_shop_button !== undefined) dataToUpdate.show_shop_button = Boolean(show_shop_button);
  if (shop_enabled !== undefined) dataToUpdate.shop_enabled = Boolean(shop_enabled);

  return { dataToUpdate, removedPaymentMethodsToCheck };
}
