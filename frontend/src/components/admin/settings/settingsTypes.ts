export const DEFAULT_PREVIEW_DISABLED_TEXT = '系統維護中，請點擊下方按鈕使用 LINE 進行預約';
export const DEFAULT_ANNOUNCEMENT_TEXT =
  '歡迎來到拾光製所！線上預約享即時選位，智能板租借滿時數再享買送折抵優惠';
export const DEFAULT_PRICE_NOTICE_TEXT =
  '費用皆含基礎傳統拼豆板與豆子無限使用．預約現場保留 15 分鐘．離場前請預留 10 分鐘壓平作品';
export const DEFAULT_LINE_URL = 'https://lin.ee/vsZhRW5';
export const DEFAULT_BOOKING_NOTE_CHIPS = ['第一次玩', '有小孩同行', '生日慶祝', '希望坐一起'];
export const DEFAULT_GUEST_LINE_HINT_TEXT = '會打開拾光製所的官方 LINE，從選單點『預約』就能登入';

export const SETTINGS_ANCHOR_ITEMS = [
  { id: 'sec-auth', label: '登入預覽' },
  { id: 'sec-display', label: '首頁區塊' },
  { id: 'sec-store', label: '店家資訊' },
  { id: 'sec-notes', label: '備註選項' },
  { id: 'sec-pricing', label: '費率與規則' },
  { id: 'sec-hours', label: '營業時間' },
  { id: 'sec-staff-accounts', label: '員工帳號' },
  { id: 'sec-line', label: 'LINE 推播' },
  { id: 'sec-checkout', label: '結帳計時' },
  { id: 'sec-print', label: '列印站' }
] as const;

export interface PaymentMethodItem {
  key: string;
  label: string;
  enabled: boolean;
}

export interface BusinessHoursDayRange {
  start: string;
  end: string;
}

export interface BusinessHoursConfig {
  weekday: BusinessHoursDayRange;
  saturday: BusinessHoursDayRange;
  sunday: BusinessHoursDayRange;
}

export interface ConfirmDisablePrintState {
  count: number;
}

export type SettingsFieldErrors = Record<string, string>;

export interface SettingsDraftInput {
  requireLineLoginEveryTime: boolean;
  enablePreviewPage: boolean;
  previewDisabledText: string;
  showAnnouncement: boolean;
  announcementText: string;
  showPriceCards: boolean;
  priceNoticeText: string;
  showLineButton: boolean;
  showShopButton: boolean;
  lineButtonUrl: string;
  storePhone: string;
  storeAddress: string;
  storeMapUrl: string;
  storeHoursText: string;
  cancelPolicyText: string;
  privacyNoticeText: string;
  guestLineHintText: string;
  bookingNoteChips: string[];
  weekdayHourly: number | string;
  weekdayUnlimited: number | string;
  weekendHourly: number | string;
  weekendUnlimited: number | string;
  selfWeekdayHourly: number | string;
  selfWeekdayUnlimited: number | string;
  selfWeekendHourly: number | string;
  selfWeekendUnlimited: number | string;
  lineAutoNotifyBooking: boolean;
  lineAutoNotifyCancel: boolean;
  billingGraceMinutes: number | string;
  billingBlockMinutes: number;
  earlyLeaveMode: string;
  boardSwapGraceMinutes: number | string;
  defaultSplitMode: string;
  cashFloatAmount: number | string;
  paymentMethods: PaymentMethodItem[];
  printEnabled: boolean;
  autoPrintReceipt: boolean;
  autoPrintSummary: boolean;
  receiptFooterText: string;
  businessHours: BusinessHoursConfig;
  defaultSessionCapacity: number | string;
  maxActiveBookingsPerUser: number | string;
  maxPaxPerBooking: number | string;
}

export function toNumericOrRaw(val: unknown): number | string {
  if (typeof val === 'number') return val;
  const str = String(val ?? '').trim();
  if (/^-?\d+$/.test(str)) return parseInt(str, 10);
  return str;
}

export function toNullableNumericOrRaw(val: unknown): number | string | null {
  if (val === null || val === undefined) return null;
  if (String(val).trim() === '') return null;
  return toNumericOrRaw(val);
}

export function parseBusinessHours(raw: unknown): BusinessHoursConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Partial<BusinessHoursConfig>) : null;
  return {
    weekday: {
      start: obj?.weekday?.start || '10:00',
      end: obj?.weekday?.end || '21:00'
    },
    saturday: {
      start: obj?.saturday?.start || '09:00',
      end: obj?.saturday?.end || '21:00'
    },
    sunday: {
      start: obj?.sunday?.start || '09:00',
      end: obj?.sunday?.end || '21:00'
    }
  };
}

export function buildSettingsDraft(input: SettingsDraftInput): Record<string, unknown> {
  return {
    require_line_login_every_time: input.requireLineLoginEveryTime,
    enable_preview_page: input.enablePreviewPage,
    preview_disabled_text: input.previewDisabledText || DEFAULT_PREVIEW_DISABLED_TEXT,
    show_announcement: input.showAnnouncement,
    announcement_text: input.announcementText,
    show_price_cards: input.showPriceCards,
    price_notice_text: input.priceNoticeText,
    show_line_button: input.showLineButton,
    show_shop_button: input.showShopButton,
    line_button_url: input.lineButtonUrl,
    official_line_url: input.lineButtonUrl,
    store_phone: input.storePhone,
    store_address: input.storeAddress,
    store_map_url: input.storeMapUrl,
    store_hours_text: input.storeHoursText,
    cancel_policy_text: input.cancelPolicyText,
    privacy_notice_text: input.privacyNoticeText,
    guest_line_hint_text: input.guestLineHintText,
    booking_note_chips: input.bookingNoteChips
      .map((s) => String(s || '').trim())
      .filter(Boolean)
      .map((s) => s.slice(0, 12))
      .slice(0, 8),
    weekday_hourly_price: toNumericOrRaw(input.weekdayHourly),
    weekday_unlimited_price: toNumericOrRaw(input.weekdayUnlimited),
    weekend_hourly_price: toNumericOrRaw(input.weekendHourly),
    weekend_unlimited_price: toNumericOrRaw(input.weekendUnlimited),
    self_weekday_hourly_price: toNullableNumericOrRaw(input.selfWeekdayHourly),
    self_weekday_unlimited_price: toNullableNumericOrRaw(input.selfWeekdayUnlimited),
    self_weekend_hourly_price: toNullableNumericOrRaw(input.selfWeekendHourly),
    self_weekend_unlimited_price: toNullableNumericOrRaw(input.selfWeekendUnlimited),
    line_auto_notify_booking: input.lineAutoNotifyBooking,
    line_auto_notify_cancel: input.lineAutoNotifyCancel,
    billing_grace_minutes: toNumericOrRaw(input.billingGraceMinutes),
    billing_block_minutes: toNumericOrRaw(input.billingBlockMinutes),
    early_leave_mode: input.earlyLeaveMode,
    board_swap_grace_minutes: toNumericOrRaw(input.boardSwapGraceMinutes),
    default_split_mode: input.defaultSplitMode,
    cash_float_amount: toNumericOrRaw(input.cashFloatAmount),
    payment_methods_json: input.paymentMethods,
    print_enabled: input.printEnabled,
    auto_print_receipt: input.autoPrintReceipt,
    auto_print_summary: input.autoPrintSummary,
    receipt_footer_text: input.receiptFooterText,
    business_hours_json: input.businessHours,
    default_session_capacity: toNumericOrRaw(input.defaultSessionCapacity),
    max_active_bookings_per_user: toNumericOrRaw(input.maxActiveBookingsPerUser),
    max_pax_per_booking: toNumericOrRaw(input.maxPaxPerBooking)
  };
}
