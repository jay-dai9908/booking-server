import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AxiosError } from 'axios';
import {
  getActiveSeatLayout,
  getGlobalSettings,
  getPrintStations,
  updateGlobalSettings,
  type PrintStationDto
} from '../../../api/settings';
import { setPrintGloballyEnabled } from '../../../utils/sunmiPrinter';
import { diffSettings } from '../../../utils/admin/settingsDiff';
import { normalizeMethodKey } from '@shared/paymentMethods.js';
import {
  buildSettingsDraft,
  DEFAULT_ANNOUNCEMENT_TEXT,
  DEFAULT_BOOKING_NOTE_CHIPS,
  DEFAULT_GUEST_LINE_HINT_TEXT,
  DEFAULT_LINE_URL,
  DEFAULT_PREVIEW_DISABLED_TEXT,
  DEFAULT_PRICE_NOTICE_TEXT,
  parseBusinessHours,
  type BusinessHoursConfig,
  type PaymentMethodItem,
  type SettingsFieldErrors
} from './settingsTypes';
import { useSettingsStationsActions } from './useSettingsStationsActions';

const DEFAULT_PAYMENT_METHODS: PaymentMethodItem[] = [
  { key: 'cash', label: '現金', enabled: true },
  { key: 'linepay', label: 'LINE Pay', enabled: true },
  { key: 'transfer', label: '銀行轉帳', enabled: true }
];

export function useSettingsState() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [toastType, setToastType] = useState<'success' | 'error' | 'info'>('success');
  const [fieldErrors, setFieldErrors] = useState<SettingsFieldErrors>({});
  const [savedSnapshot, setSavedSnapshot] = useState<Record<string, unknown>>({});

  // 1. Access & Preview Controls
  const [requireLineLoginEveryTime, setRequireLineLoginEveryTime] = useState(false);
  const [enablePreviewPage, setEnablePreviewPage] = useState(true);
  const [previewDisabledText, setPreviewDisabledText] = useState(DEFAULT_PREVIEW_DISABLED_TEXT);

  // 2. Customer Page Display Settings
  const [showAnnouncement, setShowAnnouncement] = useState(true);
  const [announcementText, setAnnouncementText] = useState(DEFAULT_ANNOUNCEMENT_TEXT);
  const [showPriceCards, setShowPriceCards] = useState(true);
  const [priceNoticeText, setPriceNoticeText] = useState(DEFAULT_PRICE_NOTICE_TEXT);
  const [showLineButton, setShowLineButton] = useState(true);
  const [showShopButton, setShowShopButton] = useState(true);
  const [lineButtonUrl, setLineButtonUrl] = useState(DEFAULT_LINE_URL);
  const [storePhone, setStorePhone] = useState('');
  const [storeAddress, setStoreAddress] = useState('');
  const [storeMapUrl, setStoreMapUrl] = useState('');
  const [storeHoursText, setStoreHoursText] = useState('');
  const [cancelPolicyText, setCancelPolicyText] = useState('');
  const [privacyNoticeText, setPrivacyNoticeText] = useState('');
  const [guestLineHintText, setGuestLineHintText] = useState(DEFAULT_GUEST_LINE_HINT_TEXT);
  const [bookingNoteChips, setBookingNoteChips] = useState<string[]>(DEFAULT_BOOKING_NOTE_CHIPS);

  // 3. Global Store Default Prices & Hours
  const [weekdayHourly, setWeekdayHourly] = useState<number | string>(100);
  const [weekdayUnlimited, setWeekdayUnlimited] = useState<number | string>(550);
  const [weekendHourly, setWeekendHourly] = useState<number | string>(150);
  const [weekendUnlimited, setWeekendUnlimited] = useState<number | string>(800);
  const [selfWeekdayHourly, setSelfWeekdayHourly] = useState<number | string>('');
  const [selfWeekdayUnlimited, setSelfWeekdayUnlimited] = useState<number | string>('');
  const [selfWeekendHourly, setSelfWeekendHourly] = useState<number | string>('');
  const [selfWeekendUnlimited, setSelfWeekendUnlimited] = useState<number | string>('');
  const [businessHours, setBusinessHours] = useState<BusinessHoursConfig>(() => parseBusinessHours(null));
  const [defaultSessionCapacity, setDefaultSessionCapacity] = useState<number | string>(16);
  const [maxActiveBookingsPerUser, setMaxActiveBookingsPerUser] = useState<number | string>(3);
  const [maxPaxPerBooking, setMaxPaxPerBooking] = useState<number | string>(8);
  const [layoutSeatCount, setLayoutSeatCount] = useState(16);

  // 4. Smart Board Global Rules (read-only summary)
  const [allowEquipmentExceedPax, setAllowEquipmentExceedPax] = useState(false);
  const [showEquipmentLiveStock, setShowEquipmentLiveStock] = useState(true);
  const [equipmentDiscountEnabled, setEquipmentDiscountEnabled] = useState(true);
  const [equipmentDiscountBuyHours, setEquipmentDiscountBuyHours] = useState(3);
  const [equipmentDiscountFreeHours, setEquipmentDiscountFreeHours] = useState(1);
  const [equipmentDiscount2Enabled, setEquipmentDiscount2Enabled] = useState(false);
  const [equipmentDiscount2BuyHours, setEquipmentDiscount2BuyHours] = useState(8);
  const [equipmentDiscount2FreeHours, setEquipmentDiscount2FreeHours] = useState(4);
  const [equipmentDiscountStackable, setEquipmentDiscountStackable] = useState(true);

  // 5. LINE Messaging API & Push Notifications
  const [hasLineMessagingToken, setHasLineMessagingToken] = useState(false);
  const [lineMessagingTokenInput, setLineMessagingTokenInput] = useState('');
  const [lineAutoNotifyBooking, setLineAutoNotifyBooking] = useState(false);
  const [lineAutoNotifyCancel, setLineAutoNotifyCancel] = useState(false);

  // 6. Checkout & Timer Rules
  const [billingGraceMinutes, setBillingGraceMinutes] = useState<number | string>(10);
  const [billingBlockMinutes, setBillingBlockMinutes] = useState(30);
  const [earlyLeaveMode, setEarlyLeaveMode] = useState('booked');
  const [boardSwapGraceMinutes, setBoardSwapGraceMinutes] = useState<number | string>(10);
  const [defaultSplitMode, setDefaultSplitMode] = useState('proportional');
  const [cashFloatAmount, setCashFloatAmount] = useState<number | string>(2000);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodItem[]>(DEFAULT_PAYMENT_METHODS);
  const [savedMethodKeys, setSavedMethodKeys] = useState<string[]>(['cash', 'linepay', 'transfer']);
  const [newPaymentMethodLabel, setNewPaymentMethodLabel] = useState('');
  const [paymentMethodError, setPaymentMethodError] = useState('');

  // 7. Printing & Station Settings
  const [printEnabled, setPrintEnabled] = useState(true);
  const [autoPrintReceipt, setAutoPrintReceipt] = useState(true);
  const [autoPrintSummary, setAutoPrintSummary] = useState(true);
  const [receiptFooterText, setReceiptFooterText] = useState('謝謝光臨，作品記得帶回家');
  const [printStations, setPrintStations] = useState<PrintStationDto[]>([]);

  const showToast = useCallback((msg: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToastType(type);
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3000);
  }, []);

  const fetchGlobalSettings = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const d = await getGlobalSettings();
      const str = (key: string, fb = '') => (typeof d[key] === 'string' ? (d[key] as string) : fb);
      const numOr = <T,>(key: string, fb: T): number | T =>
        typeof d[key] === 'number' ? (d[key] as number) : fb;

      setRequireLineLoginEveryTime(Boolean(d.require_line_login_every_time));
      setEnablePreviewPage(d.enable_preview_page !== false);
      setPreviewDisabledText((d.preview_disabled_text as string | null | undefined) ?? DEFAULT_PREVIEW_DISABLED_TEXT);
      setShowAnnouncement(d.show_announcement !== false);
      setAnnouncementText((d.announcement_text as string | null | undefined) ?? DEFAULT_ANNOUNCEMENT_TEXT);
      setShowPriceCards(d.show_price_cards !== false);
      setPriceNoticeText((d.price_notice_text as string | null | undefined) ?? DEFAULT_PRICE_NOTICE_TEXT);
      setShowLineButton(d.show_line_button !== false);
      setShowShopButton(d.show_shop_button !== false && d.shop_enabled !== false);
      const nextLineUrl =
        d.official_line_url !== undefined || d.line_button_url !== undefined
          ? String(d.official_line_url || d.line_button_url || '')
          : DEFAULT_LINE_URL;
      setLineButtonUrl(nextLineUrl);
      setStorePhone(str('store_phone'));
      setStoreAddress(str('store_address'));
      setStoreMapUrl(str('store_map_url'));
      setStoreHoursText(str('store_hours_text'));
      setCancelPolicyText(str('cancel_policy_text'));
      setPrivacyNoticeText(str('privacy_notice_text'));
      setGuestLineHintText((d.guest_line_hint_text as string | null | undefined) ?? DEFAULT_GUEST_LINE_HINT_TEXT);
      const loadedChips =
        Array.isArray(d.booking_note_chips) && d.booking_note_chips.length > 0
          ? (d.booking_note_chips as string[])
          : DEFAULT_BOOKING_NOTE_CHIPS;
      setBookingNoteChips(loadedChips);

      setWeekdayHourly(numOr('weekday_hourly_price', 100));
      setWeekdayUnlimited(numOr('weekday_unlimited_price', 550));
      setWeekendHourly(numOr('weekend_hourly_price', 150));
      setWeekendUnlimited(numOr('weekend_unlimited_price', 800));
      setSelfWeekdayHourly((d.self_weekday_hourly_price as number | null | undefined) ?? '');
      setSelfWeekdayUnlimited((d.self_weekday_unlimited_price as number | null | undefined) ?? '');
      setSelfWeekendHourly((d.self_weekend_hourly_price as number | null | undefined) ?? '');
      setSelfWeekendUnlimited((d.self_weekend_unlimited_price as number | null | undefined) ?? '');

      const loadedBusinessHours = parseBusinessHours(d.business_hours_json);
      setBusinessHours(loadedBusinessHours);
      setDefaultSessionCapacity(numOr('default_session_capacity', 16));
      setMaxActiveBookingsPerUser(numOr('max_active_bookings_per_user', 3));
      setMaxPaxPerBooking(numOr('max_pax_per_booking', 8));
      try {
        const lData = await getActiveSeatLayout();
        const count = lData?.capacity ?? (lData?.seats || []).filter((s) => s.is_active)?.length ?? 16;
        setLayoutSeatCount(count);
      } catch {
        /* ignore layout load fallback */
      }

      setAllowEquipmentExceedPax(Boolean(d.allow_equipment_exceed_pax));
      setShowEquipmentLiveStock(d.show_equipment_live_stock !== false);
      setEquipmentDiscountEnabled(d.equipment_discount_enabled !== false);
      setEquipmentDiscountBuyHours(numOr('equipment_discount_buy_hours', 3));
      setEquipmentDiscountFreeHours(numOr('equipment_discount_free_hours', 1));
      setEquipmentDiscount2Enabled(Boolean(d.equipment_discount2_enabled));
      setEquipmentDiscount2BuyHours(numOr('equipment_discount2_buy_hours', 8));
      setEquipmentDiscount2FreeHours(numOr('equipment_discount2_free_hours', 4));
      setEquipmentDiscountStackable(d.equipment_discount_stackable !== false);

      setHasLineMessagingToken(Boolean(d.has_line_messaging_token));
      setLineAutoNotifyBooking(Boolean(d.line_auto_notify_booking));
      setLineAutoNotifyCancel(Boolean(d.line_auto_notify_cancel));
      setLineMessagingTokenInput('');

      setBillingGraceMinutes(numOr('billing_grace_minutes', 10));
      setBillingBlockMinutes(numOr('billing_block_minutes', 30));
      setEarlyLeaveMode(str('early_leave_mode', 'booked') || 'booked');
      setBoardSwapGraceMinutes(numOr('board_swap_grace_minutes', 10));
      setDefaultSplitMode(str('default_split_mode', 'proportional') || 'proportional');
      setCashFloatAmount(numOr('cash_float_amount', 2000));

      const rawMethods = Array.isArray(d.payment_methods_json)
        ? (d.payment_methods_json as Array<{ key?: string; code?: string; label?: string; enabled?: boolean }>)
        : [];
      const loadedMethods: PaymentMethodItem[] =
        rawMethods.length > 0
          ? rawMethods
              .filter((m) => String(m.key || m.code || '').trim().toLowerCase() !== 'pass')
              .map((m) => {
                const k = String(m.key || m.code || '').trim();
                const isCash = normalizeMethodKey(k) === 'cash';
                return {
                  key: k,
                  label: isCash ? '現金' : String(m.label || k).trim(),
                  enabled: isCash ? true : Boolean(m.enabled)
                };
              })
          : DEFAULT_PAYMENT_METHODS.map((m) => ({ ...m }));
      setPaymentMethods(loadedMethods.map((m) => ({ ...m })));
      setSavedMethodKeys(loadedMethods.map((m) => m.key));
      setPaymentMethodError('');

      const nextPrintEnabled = d.print_enabled !== false;
      setPrintEnabled(nextPrintEnabled);
      setPrintGloballyEnabled(nextPrintEnabled);
      const nextAutoReceipt = d.auto_print_receipt !== false;
      setAutoPrintReceipt(nextAutoReceipt);
      const nextAutoSummary = d.auto_print_summary !== false;
      setAutoPrintSummary(nextAutoSummary);
      const nextFooterText = (d.receipt_footer_text as string | null | undefined) ?? '';
      setReceiptFooterText(nextFooterText);

      setSavedSnapshot({
        require_line_login_every_time: Boolean(d.require_line_login_every_time),
        enable_preview_page: d.enable_preview_page !== false,
        preview_disabled_text: (d.preview_disabled_text as string | null | undefined) ?? DEFAULT_PREVIEW_DISABLED_TEXT,
        show_announcement: d.show_announcement !== false,
        announcement_text: (d.announcement_text as string | null | undefined) ?? DEFAULT_ANNOUNCEMENT_TEXT,
        show_price_cards: d.show_price_cards !== false,
        price_notice_text: (d.price_notice_text as string | null | undefined) ?? DEFAULT_PRICE_NOTICE_TEXT,
        show_line_button: d.show_line_button !== false,
        show_shop_button: d.show_shop_button !== false && d.shop_enabled !== false,
        line_button_url: nextLineUrl,
        official_line_url: nextLineUrl,
        store_phone: str('store_phone'),
        store_address: str('store_address'),
        store_map_url: str('store_map_url'),
        store_hours_text: str('store_hours_text'),
        cancel_policy_text: str('cancel_policy_text'),
        privacy_notice_text: str('privacy_notice_text'),
        guest_line_hint_text: (d.guest_line_hint_text as string | null | undefined) ?? DEFAULT_GUEST_LINE_HINT_TEXT,
        booking_note_chips: loadedChips,
        weekday_hourly_price: numOr('weekday_hourly_price', 100),
        weekday_unlimited_price: numOr('weekday_unlimited_price', 550),
        weekend_hourly_price: numOr('weekend_hourly_price', 150),
        weekend_unlimited_price: numOr('weekend_unlimited_price', 800),
        self_weekday_hourly_price: (d.self_weekday_hourly_price as number | null | undefined) ?? null,
        self_weekday_unlimited_price: (d.self_weekday_unlimited_price as number | null | undefined) ?? null,
        self_weekend_hourly_price: (d.self_weekend_hourly_price as number | null | undefined) ?? null,
        self_weekend_unlimited_price: (d.self_weekend_unlimited_price as number | null | undefined) ?? null,
        line_auto_notify_booking: Boolean(d.line_auto_notify_booking),
        line_auto_notify_cancel: Boolean(d.line_auto_notify_cancel),
        billing_grace_minutes: numOr('billing_grace_minutes', 10),
        billing_block_minutes: numOr('billing_block_minutes', 30),
        early_leave_mode: str('early_leave_mode', 'booked') || 'booked',
        board_swap_grace_minutes: numOr('board_swap_grace_minutes', 10),
        default_split_mode: str('default_split_mode', 'proportional') || 'proportional',
        cash_float_amount: numOr('cash_float_amount', 2000),
        payment_methods_json: loadedMethods,
        print_enabled: nextPrintEnabled,
        auto_print_receipt: nextAutoReceipt,
        auto_print_summary: nextAutoSummary,
        receipt_footer_text: nextFooterText,
        business_hours_json: loadedBusinessHours,
        default_session_capacity: numOr('default_session_capacity', 16),
        max_active_bookings_per_user: numOr('max_active_bookings_per_user', 3),
        max_pax_per_booking: numOr('max_pax_per_booking', 8)
      });

      try {
        const stData = await getPrintStations();
        setPrintStations(Array.isArray(stData) ? stData : stData?.stations || []);
      } catch {
        /* ignore print station load fallback */
      }
    } catch (err) {
      console.error('Failed to fetch global settings:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchGlobalSettings();
  }, [fetchGlobalSettings]);

  const draftObject = useMemo(
    () =>
      buildSettingsDraft({
        requireLineLoginEveryTime, enablePreviewPage, previewDisabledText,
        showAnnouncement, announcementText, showPriceCards, priceNoticeText,
        showLineButton, showShopButton, lineButtonUrl, storePhone, storeAddress,
        storeMapUrl, storeHoursText, cancelPolicyText, privacyNoticeText,
        guestLineHintText, bookingNoteChips, weekdayHourly, weekdayUnlimited,
        weekendHourly, weekendUnlimited, selfWeekdayHourly, selfWeekdayUnlimited,
        selfWeekendHourly, selfWeekendUnlimited, lineAutoNotifyBooking,
        lineAutoNotifyCancel, billingGraceMinutes, billingBlockMinutes,
        earlyLeaveMode, boardSwapGraceMinutes, defaultSplitMode, cashFloatAmount,
        paymentMethods, printEnabled, autoPrintReceipt, autoPrintSummary,
        receiptFooterText, businessHours, defaultSessionCapacity,
        maxActiveBookingsPerUser, maxPaxPerBooking
      }),
    [
      requireLineLoginEveryTime, enablePreviewPage, previewDisabledText,
      showAnnouncement, announcementText, showPriceCards, priceNoticeText,
      showLineButton, showShopButton, lineButtonUrl, storePhone, storeAddress,
      storeMapUrl, storeHoursText, cancelPolicyText, privacyNoticeText,
      guestLineHintText, bookingNoteChips, weekdayHourly, weekdayUnlimited,
      weekendHourly, weekendUnlimited, selfWeekdayHourly, selfWeekdayUnlimited,
      selfWeekendHourly, selfWeekendUnlimited, lineAutoNotifyBooking,
      lineAutoNotifyCancel, billingGraceMinutes, billingBlockMinutes,
      earlyLeaveMode, boardSwapGraceMinutes, defaultSplitMode, cashFloatAmount,
      paymentMethods, printEnabled, autoPrintReceipt, autoPrintSummary,
      receiptFooterText, businessHours, defaultSessionCapacity,
      maxActiveBookingsPerUser, maxPaxPerBooking
    ]
  );

  const handleSaveAll = useCallback(
    async (overridePatch: Record<string, unknown> | null = null) => {
      setSaving(true);
      setFieldErrors({});
      try {
        let payloadToSend: Record<string, unknown>;
        let hasNewToken = false;
        if (overridePatch && typeof overridePatch === 'object' && Object.keys(overridePatch).length > 0) {
          payloadToSend = overridePatch;
        } else {
          payloadToSend = diffSettings(savedSnapshot, draftObject);
          if (
            lineMessagingTokenInput.trim() &&
            !lineMessagingTokenInput.includes('•') &&
            !lineMessagingTokenInput.includes('****')
          ) {
            payloadToSend.line_messaging_token = lineMessagingTokenInput.trim();
            hasNewToken = true;
          }
          if (Object.keys(payloadToSend).length === 0) {
            showToast('沒有變更', 'info');
            setSaving(false);
            return;
          }
        }
        await updateGlobalSettings(payloadToSend);
        try {
          localStorage.removeItem('shiguang_booking_global_settings_cache');
        } catch {
          /* ignore */
        }
        await fetchGlobalSettings({ silent: true });
        showToast('系統設定已成功儲存並立即生效！', 'success');
        if (hasNewToken || payloadToSend.line_messaging_token) setLineMessagingTokenInput('');
      } catch (err) {
        console.error('Failed to save global settings:', err);
        const axiosErr = err as AxiosError<{ field?: string; error?: string }> | null;
        const resData = axiosErr?.response?.data;
        if (axiosErr?.response?.status === 422 && resData?.field) {
          setFieldErrors({ [resData.field]: resData.error || '設定值不合法' });
          if (resData.field === 'payment_methods_json') setPaymentMethodError(resData.error || '付款方式設定不合法');
        }
        showToast(resData?.error || '儲存系統設定失敗', 'error');
      } finally {
        setSaving(false);
      }
    },
    [draftObject, fetchGlobalSettings, lineMessagingTokenInput, savedSnapshot, showToast]
  );

  const handleQuickToggle = async (field: string, nextValue: boolean, setter: (v: boolean) => void) => {
    setter(nextValue);
    setFieldErrors({});
    try {
      await updateGlobalSettings({ [field]: nextValue });
      try {
        localStorage.removeItem('shiguang_booking_global_settings_cache');
      } catch {
        /* ignore */
      }
      await fetchGlobalSettings({ silent: true });
      showToast('系統設定已成功儲存並立即生效！', 'success');
    } catch (err) {
      const axiosErr = err as AxiosError<{ error?: string }> | null;
      console.error('Quick toggle failed:', err);
      setter(!nextValue);
      showToast(axiosErr?.response?.data?.error || '更新設定失敗', 'error');
    }
  };

  const handleAddPaymentMethod = () => {
    setPaymentMethodError('');
    const trimmed = newPaymentMethodLabel.trim();
    if (!trimmed || trimmed.length > 12) return setPaymentMethodError('付款方式名稱須為 1～12 字');
    if (paymentMethods.some((pm) => String(pm.label || '').trim() === trimmed)) {
      return setPaymentMethodError(`付款方式名稱「${trimmed}」不可重複`);
    }
    if (paymentMethods.length >= 12) return setPaymentMethodError('付款方式最多 12 個');
    const usedNorm = new Set([
      ...paymentMethods.map((pm) => normalizeMethodKey(pm.key)),
      ...savedMethodKeys.map((k) => normalizeMethodKey(k))
    ]);
    let idx = 1;
    while (usedNorm.has(normalizeMethodKey(`custom_${idx}`))) idx += 1;
    setPaymentMethods([...paymentMethods, { key: `custom_${idx}`, label: trimmed, enabled: true }]);
    setNewPaymentMethodLabel('');
  };

  const dirtyCount = useMemo(() => {
    if (!savedSnapshot) return 0;
    const diff = diffSettings(savedSnapshot, draftObject);
    const hasNewToken = Boolean(
      lineMessagingTokenInput.trim() &&
        !lineMessagingTokenInput.includes('•') &&
        !lineMessagingTokenInput.includes('****')
    );
    return Object.keys(diff).length + (hasNewToken ? 1 : 0);
  }, [savedSnapshot, draftObject, lineMessagingTokenInput]);

  const stations = useSettingsStationsActions({
    printStations,
    setPrintStations,
    setPrintEnabled,
    showToast,
    handleSaveAll,
    fetchGlobalSettings
  });

  return {
    loading, saving, toastMsg, toastType, fieldErrors, dirtyCount,
    requireLineLoginEveryTime, setRequireLineLoginEveryTime,
    enablePreviewPage, setEnablePreviewPage, previewDisabledText, setPreviewDisabledText,
    showAnnouncement, setShowAnnouncement, announcementText, setAnnouncementText,
    showPriceCards, setShowPriceCards, priceNoticeText, setPriceNoticeText,
    showLineButton, setShowLineButton, showShopButton, setShowShopButton,
    lineButtonUrl, setLineButtonUrl, storePhone, setStorePhone,
    storeAddress, setStoreAddress, storeMapUrl, setStoreMapUrl,
    storeHoursText, setStoreHoursText, cancelPolicyText, setCancelPolicyText,
    privacyNoticeText, setPrivacyNoticeText, guestLineHintText, setGuestLineHintText,
    bookingNoteChips, setBookingNoteChips,
    weekdayHourly, setWeekdayHourly, weekdayUnlimited, setWeekdayUnlimited,
    weekendHourly, setWeekendHourly, weekendUnlimited, setWeekendUnlimited,
    selfWeekdayHourly, setSelfWeekdayHourly, selfWeekdayUnlimited, setSelfWeekdayUnlimited,
    selfWeekendHourly, setSelfWeekendHourly, selfWeekendUnlimited, setSelfWeekendUnlimited,
    businessHours, setBusinessHours, defaultSessionCapacity, setDefaultSessionCapacity,
    maxActiveBookingsPerUser, setMaxActiveBookingsPerUser,
    maxPaxPerBooking, setMaxPaxPerBooking, layoutSeatCount,
    allowEquipmentExceedPax, showEquipmentLiveStock, equipmentDiscountEnabled,
    equipmentDiscountBuyHours, equipmentDiscountFreeHours, equipmentDiscount2Enabled,
    equipmentDiscount2BuyHours, equipmentDiscount2FreeHours, equipmentDiscountStackable,
    hasLineMessagingToken, lineAutoNotifyBooking, lineAutoNotifyCancel,
    billingGraceMinutes, setBillingGraceMinutes, billingBlockMinutes, setBillingBlockMinutes,
    earlyLeaveMode, setEarlyLeaveMode, boardSwapGraceMinutes, setBoardSwapGraceMinutes,
    defaultSplitMode, setDefaultSplitMode, cashFloatAmount, setCashFloatAmount,
    paymentMethods, setPaymentMethods, savedMethodKeys, newPaymentMethodLabel,
    setNewPaymentMethodLabel, paymentMethodError, setPaymentMethodError,
    printEnabled, autoPrintReceipt, setAutoPrintReceipt,
    autoPrintSummary, setAutoPrintSummary, receiptFooterText, setReceiptFooterText,
    printStations, handleSaveAll, handleQuickToggle, handleAddPaymentMethod,
    ...stations
  };
}
