// @ts-check
import prisma from '../../prismaClient.js';
import { normalizeMethodKey, RESERVED_PAYMENT_KEYS } from '../../../../shared/paymentMethods.js';

/**
 * @param {typeof prisma} [txOrPrisma]
 */
export async function ensureKioskSetting(txOrPrisma = prisma) {
  let ks = await txOrPrisma.kioskSetting.findUnique({ where: { id: 1 } });
  if (!ks) {
    ks = await txOrPrisma.kioskSetting.create({
      data: {
        id: 1,
        early_minutes: 30,
        after_close_minutes: 60,
        prepay_deadline_hour: 12,
        max_unpaid_self_bookings: 2
      }
    });
  }
  return ks;
}

export const DEFAULT_BUSINESS_HOURS = {
  weekday: { start: '10:00', end: '21:00' },
  saturday: { start: '09:00', end: '21:00' },
  sunday: { start: '09:00', end: '21:00' }
};

export const DEFAULT_PAYMENT_METHODS = [
  { key: 'cash', label: '現金', enabled: true },
  { key: 'linepay', label: 'LINE Pay', enabled: true },
  { key: 'transfer', label: '銀行轉帳', enabled: true },
  { key: 'card', label: '信用卡', enabled: true }
];

export const READONLY_GLOBAL_META_FIELDS = new Set([
  'id',
  'created_at',
  'updated_at',
  'has_line_messaging_token',
  'line_messaging_token_masked',
  'has_line_channel_secret',
  'line_channel_secret_masked',
  'line_last_webhook_at',
]);

export const STORE_TEXT_FIELD_SPECS = [
  { key: 'store_address', label: '店面地址', maxLen: 100 },
  { key: 'store_map_url', label: '地圖連結', maxLen: 300, requireHttps: true },
  { key: 'store_hours_text', label: '營業時間說明', maxLen: 100 },
  { key: 'cancel_policy_text', label: '取消與退款規則', maxLen: 1000 },
  { key: 'privacy_notice_text', label: '電話與資料使用說明', maxLen: 2000 },
];
export const STORE_TEXT_FIELD_MAP = Object.fromEntries(STORE_TEXT_FIELD_SPECS.map((s) => [s.key, s]));

export const GLOBAL_BOOLEAN_FIELDS = new Set([
  'show_price_cards',
  'show_announcement',
  'show_line_button',
  'require_line_login_every_time',
  'enable_preview_page',
  'allow_equipment_exceed_pax',
  'show_equipment_live_stock',
  'equipment_discount_enabled',
  'equipment_discount_stackable',
  'equipment_discount2_enabled',
  'line_automation_master_enabled',
  'line_auto_push_enabled',
  'line_auto_reply_enabled',
  'line_postback_enabled',
  'line_auto_notify_booking',
  'line_auto_notify_cancel',
  'line_auto_reminder_regular',
  'line_auto_reminder_self',
  'line_skip_staff_auto_notify',
  'self_work_show_iron_note',
  'self_work_show_storage_note',
  'show_shop_button',
  'shop_enabled',
  'print_enabled',
  'auto_print_receipt',
  'auto_print_summary',
]);

export const GLOBAL_INT_FIELDS = new Set([
  'weekday_hourly_price',
  'weekday_unlimited_price',
  'weekend_hourly_price',
  'weekend_unlimited_price',
  'default_session_capacity',
  'max_active_bookings_per_user',
  'max_pax_per_booking',
  'billing_grace_minutes',
  'billing_block_minutes',
  'board_swap_grace_minutes',
  'cash_float_amount',
  'line_media_retention_days',
  'self_work_iron_retention_days',
  'self_work_storage_retention_days',
]);

export const GLOBAL_NULLABLE_PRICE_FIELDS = new Set([
  'self_weekday_hourly_price',
  'self_weekday_unlimited_price',
  'self_weekend_hourly_price',
  'self_weekend_unlimited_price',
]);

export const GLOBAL_NULLABLE_FLOAT_FIELDS = new Set([
  'store_latitude',
  'store_longitude',
]);

export const HH_MM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * @param {unknown} val
 * @returns {number | null}
 */
export function parseStrictFiniteNumber(val) {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed || !/^-?\d+(?:\.\d+)?$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * @param {unknown} val
 * @returns {number | null}
 */
export function parseStrictInt(val) {
  if (typeof val === 'number') {
    return Number.isInteger(val) ? val : null;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!/^-?\d+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return null;
}

export const VALID_BILLING_BLOCKS = new Set([15, 30, 60]);
export const VALID_EARLY_LEAVE_MODES = new Set(['booked', 'actual']);
export const VALID_DEFAULT_SPLIT_MODES = new Set(['proportional', 'even', 'first']);

/** @type {Record<string, number>} */
export const EQUIPMENT_HOUR_FALLBACKS = {
  equipment_discount_buy_hours: 3,
  equipment_discount_free_hours: 1,
  equipment_discount2_buy_hours: 8,
  equipment_discount2_free_hours: 4,
};

/**
 * @param {unknown} raw
 * @returns {Array<{ key: string; label: string; enabled: boolean }> | null}
 */
export function normalizePaymentMethods(raw) {
  if (!Array.isArray(raw)) return null;
  const methods = raw
    .filter((pm) => String(pm?.key || pm?.code || '').trim().toLowerCase() !== 'pass')
    .map((pm) => {
      const key = String(pm?.key || pm?.code || '').trim();
      const isCash = key.toLowerCase() === 'cash';
      return {
        key,
        label: String(pm?.label || (isCash ? '現金' : key)),
        enabled: isCash ? true : Boolean(pm?.enabled)
      };
    });
  const hasCash = methods.some((m) => m.key.toLowerCase() === 'cash');
  if (!hasCash) {
    methods.unshift({ key: 'cash', label: '現金', enabled: true });
  }
  return methods;
}

/**
 * @param {unknown} arr
 * @returns {string[] | null}
 */
export function normalizeBookingNoteChips(arr) {
  if (!Array.isArray(arr)) return null;
  return arr
    .map((s) => String(s || '').trim())
    .filter(Boolean)
    .map((s) => s.slice(0, 12))
    .slice(0, 8);
}

/**
 * @param {Record<string, unknown> | null | undefined} oldSetting
 * @returns {Record<string, unknown>}
 */
export function getEffectiveOldSetting(oldSetting) {
  const rawMethods = Array.isArray(oldSetting?.payment_methods_json) && oldSetting.payment_methods_json.length > 0
    ? oldSetting.payment_methods_json
    : DEFAULT_PAYMENT_METHODS;
  const lineButtonUrl = oldSetting?.line_button_url ?? 'https://lin.ee/vsZhRW5';
  return {
    weekday_hourly_price: oldSetting?.weekday_hourly_price ?? 100,
    weekday_unlimited_price: oldSetting?.weekday_unlimited_price ?? 550,
    weekend_hourly_price: oldSetting?.weekend_hourly_price ?? 150,
    weekend_unlimited_price: oldSetting?.weekend_unlimited_price ?? 800,
    self_weekday_hourly_price: oldSetting?.self_weekday_hourly_price ?? null,
    self_weekday_unlimited_price: oldSetting?.self_weekday_unlimited_price ?? null,
    self_weekend_hourly_price: oldSetting?.self_weekend_hourly_price ?? null,
    self_weekend_unlimited_price: oldSetting?.self_weekend_unlimited_price ?? null,
    show_price_cards: oldSetting?.show_price_cards ?? true,
    price_notice_text: oldSetting?.price_notice_text ?? '費用皆含基礎傳統拼豆板與豆子無限使用．預約現場保留 15 分鐘．離場前請預留 10 分鐘壓平作品',
    show_announcement: oldSetting?.show_announcement ?? true,
    announcement_text: oldSetting?.announcement_text ?? '✨ 歡迎來到拾光製所！線上預約享即時選位，智能板租借滿時數再享買送折抵優惠',
    show_line_button: oldSetting?.show_line_button ?? true,
    line_button_url: lineButtonUrl,
    official_line_url: oldSetting?.official_line_url ?? lineButtonUrl,
    store_phone: oldSetting?.store_phone ?? null,
    store_address: oldSetting?.store_address ?? null,
    store_map_url: oldSetting?.store_map_url ?? null,
    store_latitude: oldSetting?.store_latitude ?? null,
    store_longitude: oldSetting?.store_longitude ?? null,
    store_hours_text: oldSetting?.store_hours_text ?? null,
    cancel_policy_text: oldSetting?.cancel_policy_text ?? null,
    privacy_notice_text: oldSetting?.privacy_notice_text ?? null,
    require_line_login_every_time: oldSetting?.require_line_login_every_time ?? false,
    enable_preview_page: oldSetting?.enable_preview_page ?? true,
    preview_disabled_text: oldSetting?.preview_disabled_text ?? '系統維護中，請點擊下方按鈕使用 LINE 進行預約',
    allow_equipment_exceed_pax: oldSetting?.allow_equipment_exceed_pax ?? false,
    show_equipment_live_stock: oldSetting?.show_equipment_live_stock ?? true,
    equipment_discount_enabled: oldSetting?.equipment_discount_enabled ?? true,
    equipment_discount_buy_hours: oldSetting?.equipment_discount_buy_hours ?? 3,
    equipment_discount_free_hours: oldSetting?.equipment_discount_free_hours ?? 1,
    equipment_discount_stackable: oldSetting?.equipment_discount_stackable ?? true,
    equipment_discount2_enabled: oldSetting?.equipment_discount2_enabled ?? false,
    equipment_discount2_buy_hours: oldSetting?.equipment_discount2_buy_hours ?? 8,
    equipment_discount2_free_hours: oldSetting?.equipment_discount2_free_hours ?? 4,
    line_automation_master_enabled: oldSetting?.line_automation_master_enabled ?? true,
    line_auto_push_enabled: oldSetting?.line_auto_push_enabled ?? true,
    line_auto_reply_enabled: oldSetting?.line_auto_reply_enabled ?? true,
    line_postback_enabled: oldSetting?.line_postback_enabled ?? true,
    line_card_theme_json: oldSetting?.line_card_theme_json ?? null,
    line_auto_notify_booking: oldSetting?.line_auto_notify_booking ?? false,
    line_auto_notify_cancel: oldSetting?.line_auto_notify_cancel ?? false,
    line_auto_reminder_regular: oldSetting?.line_auto_reminder_regular ?? false,
    line_auto_reminder_self: oldSetting?.line_auto_reminder_self ?? false,
    line_skip_staff_auto_notify: oldSetting?.line_skip_staff_auto_notify ?? true,
    line_media_retention_days: oldSetting?.line_media_retention_days ?? 14,
    self_work_iron_retention_days: oldSetting?.self_work_iron_retention_days ?? 14,
    self_work_storage_retention_days: oldSetting?.self_work_storage_retention_days ?? 30,
    self_work_show_iron_note: oldSetting?.self_work_show_iron_note ?? true,
    self_work_show_storage_note: oldSetting?.self_work_show_storage_note ?? true,
    show_shop_button: oldSetting?.show_shop_button ?? oldSetting?.shop_enabled ?? true,
    shop_enabled: oldSetting?.shop_enabled ?? true,
    business_hours_json: oldSetting?.business_hours_json || DEFAULT_BUSINESS_HOURS,
    booking_note_chips: Array.isArray(oldSetting?.booking_note_chips)
      ? normalizeBookingNoteChips(oldSetting.booking_note_chips)
      : null,
    guest_line_hint_text: oldSetting?.guest_line_hint_text ?? null,
    default_session_capacity: oldSetting?.default_session_capacity ?? 16,
    max_active_bookings_per_user: oldSetting?.max_active_bookings_per_user ?? 3,
    max_pax_per_booking: oldSetting?.max_pax_per_booking ?? 8,
    payment_methods_json: normalizePaymentMethods(rawMethods),
    print_enabled: oldSetting?.print_enabled ?? true,
    billing_grace_minutes: oldSetting?.billing_grace_minutes ?? 10,
    billing_block_minutes: oldSetting?.billing_block_minutes ?? 30,
    board_swap_grace_minutes: oldSetting?.board_swap_grace_minutes ?? 10,
    early_leave_mode: oldSetting?.early_leave_mode ?? 'booked',
    default_split_mode: oldSetting?.default_split_mode ?? 'proportional',
    cash_float_amount: oldSetting?.cash_float_amount ?? 2000,
    auto_print_receipt: oldSetting?.auto_print_receipt ?? true,
    auto_print_summary: oldSetting?.auto_print_summary ?? true,
    receipt_footer_text: oldSetting?.receipt_footer_text ?? '謝謝光臨，作品記得帶回家',
    has_line_messaging_token: Boolean(oldSetting?.line_messaging_token && String(oldSetting.line_messaging_token).trim()),
    has_line_channel_secret: Boolean(oldSetting?.line_channel_secret && String(oldSetting.line_channel_secret).trim()),
  };
}

/**
 * @param {string} field
 * @param {unknown} incoming
 * @param {Record<string, unknown> | null | undefined} oldSetting
 * @param {Record<string, unknown>} effectiveOld
 * @returns {boolean}
 */
export function didGlobalSettingFieldChange(field, incoming, oldSetting, effectiveOld) {
  if (incoming === undefined || READONLY_GLOBAL_META_FIELDS.has(field)) return false;

  if (field === 'cancel_pending_jobs' || field === 'cancel_unprinted_jobs') {
    return Boolean(incoming);
  }
  if (field === 'line_messaging_token' || field === 'line_channel_secret') {
    if (typeof incoming === 'string' && (incoming.includes('•') || incoming.includes('****'))) {
      return false;
    }
    if (incoming === '' || incoming === null) {
      return Boolean(oldSetting?.[field]);
    }
    return String(incoming).trim() !== String(oldSetting?.[field] || '').trim();
  }
  if (field === 'payment_methods_json') {
    if (!Array.isArray(incoming)) return false;
    return JSON.stringify(normalizePaymentMethods(incoming)) !== JSON.stringify(effectiveOld.payment_methods_json);
  }
  if (field === 'business_hours_json') {
    return JSON.stringify(incoming) !== JSON.stringify(effectiveOld.business_hours_json);
  }
  if (field === 'booking_note_chips') {
    if (!Array.isArray(incoming)) return false;
    return JSON.stringify(normalizeBookingNoteChips(incoming)) !== JSON.stringify(effectiveOld.booking_note_chips);
  }
  if (field === 'official_line_url' || field === 'line_button_url') {
    const normalizedIn = incoming === null ? null : String(incoming).trim();
    const normalizedOld = effectiveOld[field] === null ? null : String(effectiveOld[field]).trim();
    return normalizedIn !== normalizedOld;
  }
  if (field === 'store_phone' || STORE_TEXT_FIELD_MAP[field]) {
    const normalizedIn = typeof incoming === 'string' ? (incoming.trim() || null) : (incoming === null ? null : String(incoming).trim());
    const normalizedOld = effectiveOld[field] ?? null;
    return normalizedIn !== normalizedOld;
  }
  if (field === 'guest_line_hint_text') {
    const normalizedIn = typeof incoming === 'string' ? incoming.trim() : null;
    const normalizedOld = typeof effectiveOld.guest_line_hint_text === 'string'
      ? effectiveOld.guest_line_hint_text.trim()
      : null;
    return normalizedIn !== normalizedOld;
  }
  if (GLOBAL_INT_FIELDS.has(field)) {
    if (incoming === null || incoming === '') return true;
    const parsed = parseStrictInt(incoming);
    if (parsed === null) return true;
    return parsed !== effectiveOld[field];
  }
  if (GLOBAL_NULLABLE_PRICE_FIELDS.has(field)) {
    const prevVal = effectiveOld[field] ?? null;
    if (incoming === null || (typeof incoming === 'string' && incoming.trim() === '')) {
      return prevVal !== null;
    }
    const parsed = parseStrictInt(incoming);
    if (parsed === null) return true;
    return parsed !== prevVal;
  }
  if (GLOBAL_NULLABLE_FLOAT_FIELDS.has(field)) {
    const prevVal = effectiveOld[field] ?? null;
    if (incoming === null || (typeof incoming === 'string' && incoming.trim() === '')) {
      return prevVal !== null;
    }
    const parsed = parseStrictFiniteNumber(incoming);
    if (parsed === null) return true;
    return parsed !== prevVal;
  }
  if (field === 'receipt_footer_text') {
    const normalizedIn = typeof incoming === 'string' ? (incoming.trim() || null) : null;
    const normalizedOld = typeof effectiveOld.receipt_footer_text === 'string'
      ? (effectiveOld.receipt_footer_text.trim() || null)
      : null;
    return normalizedIn !== normalizedOld;
  }
  if (Object.prototype.hasOwnProperty.call(EQUIPMENT_HOUR_FALLBACKS, field)) {
    const parsed = Math.max(1, parseInt(String(incoming), 10) || EQUIPMENT_HOUR_FALLBACKS[field]);
    return parsed !== effectiveOld[field];
  }
  if (GLOBAL_BOOLEAN_FIELDS.has(field)) {
    return Boolean(incoming) !== Boolean(effectiveOld[field]);
  }
  if (incoming !== null && typeof incoming === 'object') {
    return JSON.stringify(incoming) !== JSON.stringify(oldSetting?.[field] ?? null);
  }
  const currentVal = Object.prototype.hasOwnProperty.call(effectiveOld, field)
    ? effectiveOld[field]
    : oldSetting?.[field];
  return incoming !== currentVal;
}

/**
 * Validate `payment_methods_json` and determine removed non-reserved keys.
 * @param {unknown} payment_methods_json
 * @param {unknown} effectiveOldMethods
 * @returns {{ error?: Record<string, unknown>; validatedMethods?: Array<{ key: string; label: string; enabled: boolean }>; removedPaymentMethodsToCheck?: Array<{ key?: string; code?: string; label?: string }> }}
 */
export function validatePaymentMethodsList(payment_methods_json, effectiveOldMethods) {
  if (!Array.isArray(payment_methods_json) || payment_methods_json.length === 0) {
    return { error: { error: '付款方式清單不可為空', field: 'payment_methods_json' } };
  }
  if (payment_methods_json.length > 12) {
    return { error: { error: '付款方式最多 12 個', field: 'payment_methods_json' } };
  }

  const keyRe = /^[a-z][a-z0-9_]{1,23}$/;
  const seenNormKeys = new Set();
  const seenLabels = new Set();
  const validatedMethods = [];

  for (const pm of payment_methods_json) {
    const key = String(pm?.key ?? pm?.code ?? '').trim();
    if (!keyRe.test(key)) {
      return {
        error: {
          error: `付款方式代碼「${key || '(空)'}」須為小寫英文開頭、僅含小寫英數與底線（2～24 字）`,
          field: 'payment_methods_json'
        }
      };
    }
    const normKey = normalizeMethodKey(key);
    if (RESERVED_PAYMENT_KEYS.has(key) || RESERVED_PAYMENT_KEYS.has(normKey)) {
      return {
        error: {
          error: `保留字「${key}」不可作為付款方式代碼`,
          field: 'payment_methods_json'
        }
      };
    }
    if (seenNormKeys.has(normKey)) {
      return {
        error: {
          error: `付款方式代碼「${key}」正規化後重複`,
          field: 'payment_methods_json'
        }
      };
    }
    seenNormKeys.add(normKey);

    const isCash = normKey === 'cash';
    const label = isCash ? '現金' : String(pm?.label ?? '').trim();
    if (!isCash && (!label || label.length > 12)) {
      return { error: { error: '付款方式名稱須為 1～12 字', field: 'payment_methods_json' } };
    }
    if (seenLabels.has(label)) {
      return { error: { error: `付款方式名稱「${label}」不可重複`, field: 'payment_methods_json' } };
    }
    seenLabels.add(label);

    validatedMethods.push({ key, label, enabled: isCash ? true : Boolean(pm?.enabled) });
  }

  if (!seenNormKeys.has('cash')) {
    if (validatedMethods.length >= 12) {
      return { error: { error: '付款方式最多 12 個（須保留現金）', field: 'payment_methods_json' } };
    }
    if (seenLabels.has('現金')) {
      return { error: { error: '付款方式名稱「現金」不可重複', field: 'payment_methods_json' } };
    }
    validatedMethods.unshift({ key: 'cash', label: '現金', enabled: true });
    seenNormKeys.add('cash');
  }

  const oldMethods = /** @type {Array<{ key?: string; code?: string; label?: string }>} */ (
    Array.isArray(effectiveOldMethods) ? effectiveOldMethods : []
  );
  const removedPaymentMethodsToCheck = oldMethods.filter((oldPm) => {
    const oldNorm = normalizeMethodKey(oldPm?.key || oldPm?.code || '');
    return Boolean(oldNorm) && !RESERVED_PAYMENT_KEYS.has(oldNorm) && !seenNormKeys.has(oldNorm);
  });

  return { validatedMethods, removedPaymentMethodsToCheck };
}
