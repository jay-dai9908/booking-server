// @ts-check
import prisma from '../../prismaClient.js';
import { sanitizeGlobalSetting } from '../../utils/sanitizeGlobalSetting.js';
import { DEFAULT_BUSINESS_HOURS, DEFAULT_PAYMENT_METHODS } from './globalSettingHelpers.js';

/**
 * @param {import('express').Request} _req
 * @param {import('express').Response} res
 */
export const getGlobalSetting = async (_req, res) => {
  try {
    let setting = await prisma.globalSetting.findUnique({ where: { id: 1 } });
    if (!setting) {
      setting = await prisma.globalSetting.create({
        data: {
          weekday_hourly_price: 100,
          weekday_unlimited_price: 550,
          weekend_hourly_price: 150,
          weekend_unlimited_price: 800
        }
      });
    }

    const rawMethods = Array.isArray(setting.payment_methods_json) && setting.payment_methods_json.length > 0
      ? setting.payment_methods_json
      : DEFAULT_PAYMENT_METHODS;
    const payment_methods_json = rawMethods.filter((m) => {
      const item = /** @type {Record<string, unknown>} */ (m || {});
      return String(item.key || item.code || '').trim().toLowerCase() !== 'pass';
    });

    const baseSafe = sanitizeGlobalSetting(setting);
    const safeSetting = {
      ...baseSafe,
      payment_methods_json,
      line_automation_master_enabled: setting.line_automation_master_enabled ?? true,
      line_auto_push_enabled: setting.line_auto_push_enabled ?? true,
      line_auto_reply_enabled: setting.line_auto_reply_enabled ?? true,
      line_postback_enabled: setting.line_postback_enabled ?? true,
      line_card_theme_json: setting.line_card_theme_json ?? null,
      business_hours_json: setting.business_hours_json || DEFAULT_BUSINESS_HOURS,
      line_auto_notify_booking: setting.line_auto_notify_booking ?? false,
      line_auto_notify_cancel: setting.line_auto_notify_cancel ?? false,
      line_auto_reminder_regular: setting.line_auto_reminder_regular ?? false,
      line_auto_reminder_self: setting.line_auto_reminder_self ?? false,
      line_skip_staff_auto_notify: setting.line_skip_staff_auto_notify ?? true,
      line_media_retention_days: setting.line_media_retention_days ?? 14,
      line_last_webhook_at: setting.line_last_webhook_at ?? null,
      self_work_iron_retention_days: setting.self_work_iron_retention_days ?? 14,
      self_work_storage_retention_days: setting.self_work_storage_retention_days ?? 30,
      self_work_show_iron_note: setting.self_work_show_iron_note ?? true,
      self_work_show_storage_note: setting.self_work_show_storage_note ?? true,
      shop_enabled: setting.shop_enabled ?? true,
      show_shop_button: setting.show_shop_button ?? setting.shop_enabled ?? true,
      default_session_capacity: setting.default_session_capacity ?? 16,
      print_enabled: setting.print_enabled ?? true,
      billing_grace_minutes: setting.billing_grace_minutes ?? 10,
      billing_block_minutes: setting.billing_block_minutes ?? 30,
      board_swap_grace_minutes: setting.board_swap_grace_minutes ?? 10,
      early_leave_mode: setting.early_leave_mode || 'booked',
      default_split_mode: setting.default_split_mode || 'proportional',
      cash_float_amount: setting.cash_float_amount ?? 2000,
      auto_print_receipt: setting.auto_print_receipt ?? true,
      auto_print_summary: setting.auto_print_summary ?? true,
      receipt_footer_text: setting.receipt_footer_text ?? null,
      store_phone: setting.store_phone ?? null,
      store_address: setting.store_address ?? null,
      store_map_url: setting.store_map_url ?? null,
      store_latitude: setting.store_latitude ?? null,
      store_longitude: setting.store_longitude ?? null,
      store_hours_text: setting.store_hours_text ?? null,
      cancel_policy_text: setting.cancel_policy_text ?? null,
      privacy_notice_text: setting.privacy_notice_text ?? null,
      max_active_bookings_per_user: setting.max_active_bookings_per_user ?? 3,
      max_pax_per_booking: setting.max_pax_per_booking ?? 8,
      self_weekday_hourly_price: setting.self_weekday_hourly_price ?? null,
      self_weekday_unlimited_price: setting.self_weekday_unlimited_price ?? null,
      self_weekend_hourly_price: setting.self_weekend_hourly_price ?? null,
      self_weekend_unlimited_price: setting.self_weekend_unlimited_price ?? null
    };

    res.json(safeSetting);
  } catch (error) {
    console.error('Error fetching global setting:', error);
    res.status(500).json({ error: 'Failed to fetch global setting' });
  }
};
