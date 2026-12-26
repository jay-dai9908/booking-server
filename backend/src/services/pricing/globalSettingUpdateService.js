// @ts-check
import { Prisma } from '@prisma/client';
import prisma from '../../prismaClient.js';
import { logSettingChange } from '../audit/settingAudit.js';
import displayBus from '../display/displayBus.js';
import { normalizeMethodKey } from '../../../../shared/paymentMethods.js';
import { sanitizeGlobalSetting } from '../../utils/sanitizeGlobalSetting.js';
import { getAdminDeviceInfo } from '../../utils/deviceParser.js';
import {
  PERMISSION_LABELS,
  findSettingGroupForField,
  canAdminPermission,
} from '../../middlewares/permissionGroups.js';
import {
  DEFAULT_BUSINESS_HOURS,
  didGlobalSettingFieldChange,
  getEffectiveOldSetting
} from './globalSettingHelpers.js';
import { buildGlobalSettingUpdateData } from './globalSettingValidationHelper.js';

/** @typedef {import('express').Request & { user?: { id?: number | null; name?: string | null; permissions?: string[]; role?: string } }} AdminReq */
/** @typedef {{ status?: number; field?: string; message?: string }} HttpLikeError */

/**
 * @param {AdminReq} req
 * @param {import('express').Response} res
 */
export const updateGlobalSetting = async (req, res) => {
  try {
    const oldSetting = await prisma.globalSetting.findUnique({ where: { id: 1 } });
    const oldSettingRecord = /** @type {Record<string, unknown> | null} */ (/** @type {unknown} */ (oldSetting));
    const effectiveOld = getEffectiveOldSetting(oldSettingRecord);

    if (!canAdminPermission(req.user, 'settings')) {
      /** @type {string[]} */
      const disallowedFields = [];
      /** @type {string[]} */
      const missingGroups = [];

      for (const field of Object.keys(req.body || {})) {
        if (!didGlobalSettingFieldChange(field, req.body[field], oldSettingRecord, effectiveOld)) {
          continue;
        }
        const requiredGroup = findSettingGroupForField(field);
        if (!canAdminPermission(req.user, requiredGroup)) {
          disallowedFields.push(field);
          if (!missingGroups.includes(requiredGroup)) {
            missingGroups.push(requiredGroup);
          }
        }
      }

      if (disallowedFields.length > 0) {
        const labels = missingGroups.map((g) => PERMISSION_LABELS[g] || g);
        return res.status(403).json({
          code: 'PERMISSION_REQUIRED',
          fields: disallowedFields,
          required: missingGroups,
          error: `修改這些欄位需要「${labels.join('、')}」權限`,
        });
      }
    }

    const actorName = req.user?.name || '管理員';
    const built = await buildGlobalSettingUpdateData(req.body || {}, {
      oldSetting: oldSettingRecord,
      effectiveOld,
      actorName
    });
    if (built.error) {
      return res.status(built.error.status).json(built.error.payload);
    }

    const dataToUpdate = built.dataToUpdate || {};
    const removedPaymentMethodsToCheck = built.removedPaymentMethodsToCheck || [];

    const deviceInfo = req?.headers
      ? getAdminDeviceInfo(req)
      : { device_id: null, device_label: '後台' };
    const auditBefore = {
      ...effectiveOld,
      line_messaging_token: oldSetting?.line_messaging_token || null,
      has_line_messaging_token: Boolean(oldSetting?.line_messaging_token && String(oldSetting.line_messaging_token).trim()),
      line_channel_secret: oldSetting?.line_channel_secret || null,
      has_line_channel_secret: Boolean(oldSetting?.line_channel_secret && String(oldSetting.line_channel_secret).trim())
    };

    const setting = await prisma.$transaction(async (tx) => {
      if (removedPaymentMethodsToCheck.length > 0) {
        const usedRows = await tx.payment.findMany({
          distinct: ['method'],
          select: { method: true }
        });
        const usedNormSet = new Set(usedRows.map((r) => normalizeMethodKey(r.method)).filter(Boolean));
        for (const oldPm of removedPaymentMethodsToCheck) {
          const oldNorm = normalizeMethodKey(oldPm?.key || oldPm?.code || '');
          if (usedNormSet.has(oldNorm)) {
            throw {
              status: 422,
              field: 'payment_methods_json',
              message: `付款方式「${oldPm.label || oldPm.key}」已有收款紀錄，只能停用`
            };
          }
        }
      }

      const saved = await tx.globalSetting.upsert({
        where: { id: 1 },
        update: dataToUpdate,
        create: {
          id: 1,
          weekday_hourly_price: /** @type {number} */ (dataToUpdate.weekday_hourly_price ?? 100),
          weekday_unlimited_price: /** @type {number} */ (dataToUpdate.weekday_unlimited_price ?? 550),
          weekend_hourly_price: /** @type {number} */ (dataToUpdate.weekend_hourly_price ?? 150),
          weekend_unlimited_price: /** @type {number} */ (dataToUpdate.weekend_unlimited_price ?? 800),
          self_weekday_hourly_price: /** @type {number | null} */ (dataToUpdate.self_weekday_hourly_price ?? null),
          self_weekday_unlimited_price: /** @type {number | null} */ (dataToUpdate.self_weekday_unlimited_price ?? null),
          self_weekend_hourly_price: /** @type {number | null} */ (dataToUpdate.self_weekend_hourly_price ?? null),
          self_weekend_unlimited_price: /** @type {number | null} */ (dataToUpdate.self_weekend_unlimited_price ?? null),
          show_price_cards: Boolean(dataToUpdate.show_price_cards ?? true),
          price_notice_text: /** @type {string} */ (dataToUpdate.price_notice_text ?? '費用皆含基礎傳統拼豆板與豆子無限使用．預約現場保留 15 分鐘．離場前請預留 10 分鐘壓平作品'),
          show_announcement: Boolean(dataToUpdate.show_announcement ?? true),
          announcement_text: /** @type {string} */ (dataToUpdate.announcement_text ?? '✨ 歡迎來到拾光製所！線上預約享即時選位，智能板租借滿時數再享買送折抵優惠'),
          show_line_button: Boolean(dataToUpdate.show_line_button ?? true),
          line_button_url: /** @type {string | null} */ (dataToUpdate.line_button_url ?? 'https://lin.ee/vsZhRW5'),
          require_line_login_every_time: Boolean(dataToUpdate.require_line_login_every_time ?? false),
          enable_preview_page: Boolean(dataToUpdate.enable_preview_page ?? true),
          preview_disabled_text: /** @type {string} */ (dataToUpdate.preview_disabled_text ?? '系統維護中，請點擊下方按鈕使用 LINE 進行預約'),
          business_hours_json: /** @type {Prisma.InputJsonValue} */ (dataToUpdate.business_hours_json ?? DEFAULT_BUSINESS_HOURS),
          default_session_capacity: /** @type {number} */ (dataToUpdate.default_session_capacity ?? 16),
          max_active_bookings_per_user: /** @type {number} */ (dataToUpdate.max_active_bookings_per_user ?? 3),
          max_pax_per_booking: /** @type {number} */ (dataToUpdate.max_pax_per_booking ?? 8),
          store_phone: /** @type {string | null} */ (dataToUpdate.store_phone ?? null),
          store_address: /** @type {string | null} */ (dataToUpdate.store_address ?? null),
          store_map_url: /** @type {string | null} */ (dataToUpdate.store_map_url ?? null),
          store_latitude: /** @type {number | null} */ (dataToUpdate.store_latitude ?? null),
          store_longitude: /** @type {number | null} */ (dataToUpdate.store_longitude ?? null),
          store_hours_text: /** @type {string | null} */ (dataToUpdate.store_hours_text ?? null),
          cancel_policy_text: /** @type {string | null} */ (dataToUpdate.cancel_policy_text ?? null),
          privacy_notice_text: /** @type {string | null} */ (dataToUpdate.privacy_notice_text ?? null),
          billing_grace_minutes: /** @type {number} */ (dataToUpdate.billing_grace_minutes ?? 10),
          billing_block_minutes: /** @type {number} */ (dataToUpdate.billing_block_minutes ?? 30),
          board_swap_grace_minutes: /** @type {number} */ (dataToUpdate.board_swap_grace_minutes ?? 10),
          early_leave_mode: /** @type {string} */ (dataToUpdate.early_leave_mode ?? 'booked'),
          default_split_mode: /** @type {string} */ (dataToUpdate.default_split_mode ?? 'proportional'),
          cash_float_amount: /** @type {number} */ (dataToUpdate.cash_float_amount ?? 2000),
          auto_print_receipt: Boolean(dataToUpdate.auto_print_receipt ?? true),
          auto_print_summary: Boolean(dataToUpdate.auto_print_summary ?? true),
          receipt_footer_text: dataToUpdate.receipt_footer_text !== undefined ? /** @type {string | null} */ (dataToUpdate.receipt_footer_text) : '謝謝光臨，作品記得帶回家',
          line_messaging_token: /** @type {string | null} */ (dataToUpdate.line_messaging_token ?? null),
          line_channel_secret: /** @type {string | null} */ (dataToUpdate.line_channel_secret ?? null),
          line_automation_master_enabled: Boolean(dataToUpdate.line_automation_master_enabled ?? true),
          line_auto_push_enabled: Boolean(dataToUpdate.line_auto_push_enabled ?? true),
          line_auto_reply_enabled: Boolean(dataToUpdate.line_auto_reply_enabled ?? true),
          line_postback_enabled: Boolean(dataToUpdate.line_postback_enabled ?? true),
          line_card_theme_json: /** @type {Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput} */ (dataToUpdate.line_card_theme_json ?? Prisma.DbNull),
          line_auto_notify_booking: Boolean(dataToUpdate.line_auto_notify_booking ?? false),
          line_auto_notify_cancel: Boolean(dataToUpdate.line_auto_notify_cancel ?? false),
          line_auto_reminder_regular: Boolean(dataToUpdate.line_auto_reminder_regular ?? false),
          line_auto_reminder_self: Boolean(dataToUpdate.line_auto_reminder_self ?? false),
          line_skip_staff_auto_notify: Boolean(dataToUpdate.line_skip_staff_auto_notify ?? true),
          line_media_retention_days: /** @type {number} */ (dataToUpdate.line_media_retention_days ?? 14),
          self_work_iron_retention_days: /** @type {number} */ (dataToUpdate.self_work_iron_retention_days ?? 14),
          self_work_storage_retention_days: /** @type {number} */ (dataToUpdate.self_work_storage_retention_days ?? 30),
          self_work_show_iron_note: Boolean(dataToUpdate.self_work_show_iron_note ?? true),
          self_work_show_storage_note: Boolean(dataToUpdate.self_work_show_storage_note ?? true)
        }
      });

      const templateSwitchPairs = [
        ['line_auto_notify_booking', 'booking_confirmed'],
        ['line_auto_notify_cancel', 'booking_cancelled'],
        ['line_auto_reminder_regular', 'booking_reminder_1d_regular'],
        ['line_auto_reminder_self', 'booking_reminder_1d_self']
      ];
      for (const [gsField, tplKey] of templateSwitchPairs) {
        if (dataToUpdate[gsField] !== undefined && tx.lineMessageTemplate?.updateMany) {
          await tx.lineMessageTemplate.updateMany({
            where: { template_key: tplKey },
            data: { is_enabled: Boolean(dataToUpdate[gsField]) }
          });
        }
      }

      await logSettingChange(tx, {
        before: auditBefore,
        after: dataToUpdate,
        staff: {
          id: req.user?.id || null,
          name: actorName,
          device_id: deviceInfo?.device_id || null,
          device_label: deviceInfo?.device_label || '後台'
        },
        scope: 'global'
      });

      return saved;
    });

    if (dataToUpdate.payment_methods_json !== undefined) {
      displayBus.settingsChanged();
    }

    res.json({ message: 'Global setting updated successfully', setting: sanitizeGlobalSetting(setting) });
  } catch (error) {
    const httpErr = /** @type {HttpLikeError} */ (error);
    if (httpErr?.status) {
      return res.status(httpErr.status).json({
        error: httpErr.message,
        ...(httpErr.field ? { field: httpErr.field } : {})
      });
    }
    console.error('Error updating global setting:', error);
    res.status(500).json({ error: 'Failed to update global setting' });
  }
};
