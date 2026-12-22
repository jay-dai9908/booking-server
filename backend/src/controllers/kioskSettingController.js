import prisma from '../prismaClient.js';
import { ensureKioskSetting } from './dailySettingController.js';
import { isSafeHttpUrl, safeHttpUrl } from '../../../shared/safeUrl.js';
import auditService from '../services/audit/auditService.js';
import { diffFields } from '../services/audit/settingAudit.js';
import { getAdminDeviceInfo } from '../utils/deviceParser.js';
import {
  DEFAULT_SELF_RULE_CONFIG,
  SELF_RULE_CONFIG_KEYS,
  extractSelfRuleConfig
} from '../../../shared/selfService.js';

export const VALID_GUIDE_SLOT_KEYS = Object.freeze([
  'IMG-01',
  'IMG-02',
  'IMG-03',
  'IMG-04',
  'IMG-05',
  'IMG-06',
  'EXT-01',
  'EXT-02',
  'EXT-03'
]);
const VALID_GUIDE_SLOT_SET = new Set(VALID_GUIDE_SLOT_KEYS);

export const DEFAULT_DEPARTURE_CHECKLIST = Object.freeze([
  '1. 剩餘豆子已依色號倒回「拼豆牆」原本那一格',
  '2. 作品已連同底板放好，並於手機完成「選擇作品燙法」或「未完成存版」上傳',
  '3. 椅子靠好、垃圾已丟、加租的智能板已留置桌面歸位'
]);

export const DEFAULT_GUIDE_CONFIG = Object.freeze({
  wifi_ssid: '',
  wifi_password: '',
  iron_pickup_note: '店員到店熨燙完成並裝袋後，將透過官方 LINE 通知您取件；可於營業時間內至門市自取。',
  food_rule: '可攜帶味道不要太重的食物與飲料。',
  smart_board_guide_enabled: true,
  external_5f_guide_enabled: true,
  hidden_slots: [],
  departure_checklist: DEFAULT_DEPARTURE_CHECKLIST,
  ...DEFAULT_SELF_RULE_CONFIG
});

const GUIDE_STRING_KEYS = ['wifi_ssid', 'wifi_password', 'iron_pickup_note', 'food_rule', ...SELF_RULE_CONFIG_KEYS];
const GUIDE_BOOL_KEYS = ['smart_board_guide_enabled', 'external_5f_guide_enabled'];
const GUIDE_ALLOWED_KEYS = new Set([...GUIDE_STRING_KEYS, ...GUIDE_BOOL_KEYS, 'hidden_slots', 'departure_checklist']);

function normalizeHiddenSlots(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (VALID_GUIDE_SLOT_SET.has(trimmed) && !seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
}

function normalizeDepartureChecklist(list) {
  if (!Array.isArray(list)) return [...DEFAULT_DEPARTURE_CHECKLIST];
  const out = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (trimmed.length >= 1 && trimmed.length <= 120) {
      out.push(trimmed);
      if (out.length >= 8) break;
    }
  }
  return out.length > 0 ? out : [...DEFAULT_DEPARTURE_CHECKLIST];
}

/**
 * 將資料庫 guide_config_json 與預設值安全合併
 */
export function mergeGuideConfig(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    wifi_ssid: typeof src.wifi_ssid === 'string' ? src.wifi_ssid.trim() : DEFAULT_GUIDE_CONFIG.wifi_ssid,
    wifi_password: typeof src.wifi_password === 'string' ? src.wifi_password.trim() : DEFAULT_GUIDE_CONFIG.wifi_password,
    iron_pickup_note:
      typeof src.iron_pickup_note === 'string' && src.iron_pickup_note.trim()
        ? src.iron_pickup_note.trim()
        : DEFAULT_GUIDE_CONFIG.iron_pickup_note,
    food_rule:
      typeof src.food_rule === 'string' && src.food_rule.trim()
        ? src.food_rule.trim()
        : DEFAULT_GUIDE_CONFIG.food_rule,
    smart_board_guide_enabled:
      typeof src.smart_board_guide_enabled === 'boolean'
        ? src.smart_board_guide_enabled
        : DEFAULT_GUIDE_CONFIG.smart_board_guide_enabled,
    external_5f_guide_enabled:
      typeof src.external_5f_guide_enabled === 'boolean'
        ? src.external_5f_guide_enabled
        : DEFAULT_GUIDE_CONFIG.external_5f_guide_enabled,
    hidden_slots: normalizeHiddenSlots(src.hidden_slots),
    departure_checklist: normalizeDepartureChecklist(src.departure_checklist),
    ...extractSelfRuleConfig(src)
  };
}

/**
 * 驗證 guide_config_json 白名單與型別／字長（字串上限 300 字）
 */
export function validateGuideConfigPatch(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: '進店引導設定必須為 JSON 物件' };
  }
  const patch = {};
  for (const [key, val] of Object.entries(input)) {
    if (!GUIDE_ALLOWED_KEYS.has(key)) {
      return { error: `不允許的進店引導欄位：${key}` };
    }
    if (GUIDE_STRING_KEYS.includes(key)) {
      if (typeof val !== 'string') {
        return { error: `${key} 必須為文字字串` };
      }
      const trimmed = val.trim();
      if (trimmed.length > 300) {
        return { error: `${key} 長度不可超過 300 字` };
      }
      patch[key] = trimmed;
    } else if (GUIDE_BOOL_KEYS.includes(key)) {
      if (typeof val !== 'boolean') {
        return { error: `${key} 必須為布林值` };
      }
      patch[key] = val;
    } else if (key === 'hidden_slots') {
      if (!Array.isArray(val)) {
        return { error: 'hidden_slots 必須為陣列' };
      }
      const seen = new Set();
      const cleaned = [];
      for (const item of val) {
        if (typeof item !== 'string') {
          return { error: 'hidden_slots 元素必須為槽位代號字串' };
        }
        const trimmed = item.trim();
        if (!VALID_GUIDE_SLOT_SET.has(trimmed)) {
          return { error: `hidden_slots 包含不合法的槽位代號：${trimmed || '(空字串)'}` };
        }
        if (!seen.has(trimmed)) {
          seen.add(trimmed);
          cleaned.push(trimmed);
        }
      }
      patch.hidden_slots = cleaned;
    } else if (key === 'departure_checklist') {
      if (!Array.isArray(val)) {
        return { error: '離場前確認清單必須為陣列' };
      }
      if (val.length < 1 || val.length > 8) {
        return { error: '離場前確認清單項目數量必須為 1 到 8 條' };
      }
      const cleaned = [];
      for (const item of val) {
        if (typeof item !== 'string') {
          return { error: '離場前確認清單每條內容必須為文字字串' };
        }
        const trimmed = item.trim();
        if (trimmed.length < 1 || trimmed.length > 120) {
          return { error: '離場前確認清單每條內容須為 1 到 120 字' };
        }
        cleaned.push(trimmed);
      }
      patch.departure_checklist = cleaned;
    }
  }
  return { patch };
}

export async function isSelfCashMethodOpen(client = prisma) {
  const row = await client.paymentMethodConfig.findFirst({
    where: {
      is_enabled: true,
      enabled_for_self_service: true,
      OR: [{ method_type: 'SELF_CASH' }, { code: 'self_cash' }]
    },
    select: { id: true }
  });
  return Boolean(row);
}

export function sanitizeKioskSetting(setting, globalSetting = null, { selfCashOpen } = {}) {
  if (!setting) return null;
  const effectiveLineUrl =
    (setting.line_url && setting.line_url.trim()) ||
    globalSetting?.official_line_url ||
    globalSetting?.line_button_url ||
    '';

  return {
    id: setting.id,
    early_minutes: setting.early_minutes,
    after_close_minutes: setting.after_close_minutes,
    prepay_deadline_hour: setting.prepay_deadline_hour,
    max_unpaid_self_bookings: setting.max_unpaid_self_bookings,
    line_url: effectiveLineUrl,
    line_id: setting.line_id || '',
    config_rev: setting.config_rev ?? 1,
    has_backup_code: Boolean(setting.backup_code),
    backup_code_rev: setting.backup_code_rev ?? 0,
    backup_code_set_at: setting.backup_code_set_at || null,
    has_setup_pin: Boolean(setting.setup_pin),
    setup_pin_rev: setting.setup_pin_rev ?? 0,
    guide_config: mergeGuideConfig(setting.guide_config_json),
    ...(selfCashOpen !== undefined ? { self_cash_open: Boolean(selfCashOpen) } : {}),
    updated_at: setting.updated_at
  };
}

export const getKioskSettings = async (req, res) => {
  try {
    const [setting, globalSetting, selfCashOpen] = await Promise.all([
      ensureKioskSetting(prisma),
      prisma.globalSetting.findUnique({
        where: { id: 1 },
        select: { official_line_url: true, line_button_url: true }
      }),
      isSelfCashMethodOpen(prisma)
    ]);
    res.json(sanitizeKioskSetting(setting, globalSetting, { selfCashOpen }));
  } catch (error) {
    console.error('Error fetching kiosk settings:', error);
    res.status(500).json({ error: '無法讀取報到機與半自助共用設定' });
  }
};

export const updateKioskSettings = async (req, res) => {
  const {
    early_minutes,
    after_close_minutes,
    prepay_deadline_hour,
    max_unpaid_self_bookings,
    line_url,
    line_id,
    guide_config_json
  } = req.body;

  const dataToUpdate = {};
  let guidePatch = null;

  const parseIntStrict = (val, min, max, label) => {
    const num = Number(val);
    if (!Number.isInteger(num) || num < min || num > max) {
      return { error: `${label}必須為 ${min} 到 ${max} 的整數` };
    }
    return { value: num };
  };

  if (early_minutes !== undefined) {
    const r = parseIntStrict(early_minutes, 0, 120, '最早提前進場分鐘');
    if (r.error) return res.status(422).json({ error: r.error });
    dataToUpdate.early_minutes = r.value;
  }
  if (after_close_minutes !== undefined) {
    const r = parseIntStrict(after_close_minutes, 0, 240, '打烊後可進門分鐘');
    if (r.error) return res.status(422).json({ error: r.error });
    dataToUpdate.after_close_minutes = r.value;
  }
  if (prepay_deadline_hour !== undefined) {
    const r = parseIntStrict(prepay_deadline_hour, 0, 24, '付款期限小時');
    if (r.error) return res.status(422).json({ error: r.error });
    dataToUpdate.prepay_deadline_hour = r.value;
  }
  if (max_unpaid_self_bookings !== undefined) {
    const r = parseIntStrict(max_unpaid_self_bookings, 1, 10, '每位會員最多同時待付款筆數');
    if (r.error) return res.status(422).json({ error: r.error });
    dataToUpdate.max_unpaid_self_bookings = r.value;
  }
  if (line_url !== undefined) {
    if (line_url !== null && (typeof line_url !== 'string' || (line_url.trim() && !isSafeHttpUrl(line_url)))) {
      return res.status(422).json({ code: 'INVALID_URL', error: '網址必須以 http:// 或 https:// 開頭' });
    }
    dataToUpdate.line_url = safeHttpUrl(line_url, null);
  }
  if (line_id !== undefined) {
    const cleanId = String(line_id ?? '').trim().slice(0, 64);
    dataToUpdate.line_id = cleanId || null;
  }
  if (guide_config_json !== undefined) {
    const validated = validateGuideConfigPatch(guide_config_json);
    if (validated.error) {
      return res.status(422).json({ error: validated.error });
    }
    guidePatch = validated.patch;
  }

  try {
    const [setting, globalSetting, selfCashOpen] = await Promise.all([
      prisma.$transaction(async (tx) => {
        const before = await tx.kioskSetting.findUnique({ where: { id: 1 } });
        const txUpdate = { ...dataToUpdate };
        if (guidePatch) {
          txUpdate.guide_config_json = mergeGuideConfig({
            ...(before?.guide_config_json && typeof before.guide_config_json === 'object'
              ? before.guide_config_json
              : {}),
            ...guidePatch
          });
        }
        const saved = await tx.kioskSetting.upsert({
          where: { id: 1 },
          update: {
            ...txUpdate,
            config_rev: { increment: 1 }
          },
          create: {
            id: 1,
            early_minutes: txUpdate.early_minutes ?? 30,
            after_close_minutes: txUpdate.after_close_minutes ?? 60,
            prepay_deadline_hour: txUpdate.prepay_deadline_hour ?? 12,
            max_unpaid_self_bookings: txUpdate.max_unpaid_self_bookings ?? 2,
            line_url: txUpdate.line_url ?? null,
            line_id: txUpdate.line_id ?? null,
            guide_config_json: txUpdate.guide_config_json ?? mergeGuideConfig(null),
            config_rev: 1
          }
        });

        const { beforeChanged, afterChanged, changedKeys } = diffFields(before || {}, txUpdate, {
          secretFields: ['backup_code', 'setup_pin']
        });
        if (changedKeys.length > 0) {
          const deviceInfo = getAdminDeviceInfo(req);
          await auditService.log(tx, {
            event_type: 'kiosk_setting_changed',
            category: 'setting',
            target_type: 'kiosk_setting',
            target_ref: '1',
            summary: `修改半自助與進場規則設定：${changedKeys.join('、')}`,
            before_json: beforeChanged,
            after_json: afterChanged,
            staff_name: req.user?.name || '管理員',
            staff_id: req.user?.id || null,
            device_id: deviceInfo?.device_id || null,
            device_label: deviceInfo?.device_label || '後台'
          });
        }
        return saved;
      }),
      prisma.globalSetting.findUnique({
        where: { id: 1 },
        select: { official_line_url: true, line_button_url: true }
      }),
      isSelfCashMethodOpen(prisma)
    ]);
    res.json({
      message: '半自助與進場共用設定已儲存',
      setting: sanitizeKioskSetting(setting, globalSetting, { selfCashOpen })
    });
  } catch (error) {
    console.error('Error updating kiosk settings:', error);
    res.status(500).json({ error: '儲存半自助與進場共用設定失敗' });
  }
};
