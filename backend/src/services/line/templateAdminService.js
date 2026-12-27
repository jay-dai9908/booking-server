// @ts-check
import prisma from '../../prismaClient.js';
import { sendTemplateTestPreview } from '../../utils/lineMessaging.js';
import { validateBubblesList, validateQuickRepliesList } from './autoReplyEngine.js';
import { validateCardThemePatch } from './cardTheme.js';
import { resolveLinePublicHttpsOrigin } from './publicOrigin.js';
import {
  TEMPLATE_KEY_MAP,
  TEMPLATE_FIELD_LIMITS,
  getAllLineTemplatesWithState
} from './templates.js';
import { logSettingChange } from '../audit/settingAudit.js';
import { getAdminDeviceInfo } from '../../utils/deviceParser.js';
import {
  createHttpError,
  getErrMessage,
  getErrStatus,
  getTestPushFn,
  toJsonObj,
  toJsonVal
} from './lineControllerHelpers.js';

/** @typedef {import('./lineControllerHelpers.js').LineAdminRequest} LineAdminRequest */
/** @typedef {import('./lineControllerHelpers.js').JsonObj} JsonObj */
/** @typedef {import('./lineControllerHelpers.js').JsonVal} JsonVal */

/**
 * GET /api/line/admin/templates
 * @param {import('express').Request} _req
 * @param {import('express').Response} res
 */
export const listLineTemplates = async (_req, res) => {
  try {
    const [templates, staffRecipients] = await Promise.all([
      getAllLineTemplatesWithState(prisma),
      prisma.user.findMany({
        where: {
          is_staff_account: true,
          NOT: { line_user_id: { startsWith: 'manual_' } }
        },
        select: { id: true, name: true, phone: true, line_display_name: true, line_user_id: true },
        orderBy: { id: 'asc' },
        take: 30
      })
    ]);
    res.json({ templates, staff_test_recipients: staffRecipients });
  } catch (err) {
    console.error('[lineController] listLineTemplates error:', err);
    res.status(500).json({ error: '無法載入 LINE 通知範本' });
  }
};

/**
 * PUT /api/line/admin/templates/:key
 * @param {LineAdminRequest} req
 * @param {import('express').Response} res
 */
export const updateLineTemplate = async (req, res) => {
  const key = String(req.params.key || '').trim();
  const def = TEMPLATE_KEY_MAP.get(key);
  if (!def) {
    return res.status(404).json({ error: '找不到此通知範本' });
  }

  /**
   * @param {keyof typeof TEMPLATE_FIELD_LIMITS} field
   * @param {string} label
   * @returns {string | null | undefined}
   */
  const pickOptionalText = (field, label) => {
    if (req.body?.[field] === undefined) return undefined;
    const raw = req.body[field];
    if (raw === null) return null;
    const clean = String(raw).trim();
    if (!clean) return null;
    const maxLen = TEMPLATE_FIELD_LIMITS[field];
    if (maxLen && clean.length > maxLen) {
      throw createHttpError(422, `${label}不可超過 ${maxLen} 字`);
    }
    return clean;
  };

  /** @type {string | null | undefined} */
  let titleVal;
  /** @type {string | null | undefined} */
  let subtitleVal;
  /** @type {string | null | undefined} */
  let bodyVal;
  /** @type {string | null | undefined} */
  let tagVal;
  /** @type {string | null | undefined} */
  let buttonVal;
  /** @type {number | null | undefined} */
  let heroAssetIdVal;
  /** @type {JsonObj | null | undefined} */
  let styleJsonVal;
  /** @type {JsonVal | null | undefined} */
  let extraBubblesVal;
  /** @type {JsonVal | null | undefined} */
  let quickRepliesVal;

  try {
    titleVal = pickOptionalText('title', '主標題');
    subtitleVal = pickOptionalText('subtitle', '副標題');
    bodyVal = pickOptionalText('body_text', '內文');
    tagVal = pickOptionalText('tag_text', '頂部標籤');
    buttonVal = pickOptionalText('button_label', '按鈕文字');

    if (req.body?.hero_asset_id !== undefined) {
      if (req.body.hero_asset_id === null || req.body.hero_asset_id === '') {
        heroAssetIdVal = null;
      } else {
        const parsedId = Number(req.body.hero_asset_id);
        if (!Number.isInteger(parsedId) || parsedId <= 0) {
          throw createHttpError(422, '封面素材 ID 無效');
        }
        const exists = await prisma.lineAsset.findUnique({ where: { id: parsedId }, select: { id: true } });
        if (!exists) {
          throw createHttpError(404, `找不到素材圖片 #${parsedId}`);
        }
        heroAssetIdVal = parsedId;
      }
    }

    if (req.body?.style_json !== undefined) {
      const validatedStyle = validateCardThemePatch(req.body.style_json, {
        allowNull: true,
        fieldName: 'style_json'
      });
      styleJsonVal = validatedStyle ? toJsonObj(validatedStyle) : null;
    }

    if (req.body?.extra_bubbles_json !== undefined) {
      const cleanExtras = await validateBubblesList(req.body.extra_bubbles_json, {
        db: prisma,
        minBubbles: 0,
        maxBubbles: 4,
        allowEmpty: true
      });
      extraBubblesVal = cleanExtras.length > 0 ? (toJsonVal(cleanExtras) ?? null) : null;
    }

    if (req.body?.quick_replies_json !== undefined) {
      quickRepliesVal = toJsonVal(validateQuickRepliesList(req.body.quick_replies_json)) ?? null;
    }
  } catch (valErr) {
    const fieldProp = valErr && typeof valErr === 'object' && 'field' in valErr && valErr.field
      ? { field: String(valErr.field) }
      : {};
    return res.status(getErrStatus(valErr) || 422).json({
      error: getErrMessage(valErr, '參數驗證失敗'),
      ...fieldProp
    });
  }

  const hasEnabled = req.body?.is_enabled !== undefined;
  const nextEnabled = hasEnabled ? Boolean(req.body.is_enabled) : undefined;
  const staffName = req.user?.name || '管理員';
  const deviceInfo = getAdminDeviceInfo(req);

  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.lineMessageTemplate.findUnique({ where: { template_key: key } });
      await tx.lineMessageTemplate.upsert({
        where: { template_key: key },
        update: {
          ...(hasEnabled ? { is_enabled: nextEnabled } : {}),
          ...(titleVal !== undefined ? { title: titleVal } : {}),
          ...(subtitleVal !== undefined ? { subtitle: subtitleVal } : {}),
          ...(bodyVal !== undefined ? { body_text: bodyVal } : {}),
          ...(tagVal !== undefined ? { tag_text: tagVal } : {}),
          ...(buttonVal !== undefined ? { button_label: buttonVal } : {}),
          ...(heroAssetIdVal !== undefined ? { hero_asset_id: heroAssetIdVal } : {}),
          ...(styleJsonVal !== undefined ? { style_json: styleJsonVal } : {}),
          ...(extraBubblesVal !== undefined ? { extra_bubbles_json: extraBubblesVal } : {}),
          ...(quickRepliesVal !== undefined ? { quick_replies_json: quickRepliesVal } : {}),
          updated_by: staffName
        },
        create: {
          template_key: key,
          category: def.category,
          is_enabled: hasEnabled && nextEnabled !== undefined ? nextEnabled : def.default_enabled,
          title: titleVal ?? null,
          subtitle: subtitleVal ?? null,
          body_text: bodyVal ?? null,
          tag_text: tagVal ?? null,
          button_label: buttonVal ?? null,
          hero_asset_id: heroAssetIdVal ?? null,
          style_json: styleJsonVal ?? null,
          extra_bubbles_json: extraBubblesVal ?? null,
          quick_replies_json: quickRepliesVal ?? null,
          updated_by: staffName
        }
      });

      if (hasEnabled && def.global_switch) {
        const switchKey = def.global_switch;
        const prevGs = await tx.globalSetting.findUnique({
          where: { id: 1 },
          select: { [switchKey]: true }
        });
        await tx.globalSetting.upsert({
          where: { id: 1 },
          update: { [switchKey]: nextEnabled },
          create: { id: 1, [switchKey]: nextEnabled }
        });
        await logSettingChange(tx, {
          before: prevGs || {},
          after: { [switchKey]: nextEnabled },
          staff: {
            id: req.user?.id || null,
            name: staffName,
            device_id: deviceInfo?.device_id || null,
            device_label: deviceInfo?.device_label || '後台'
          },
          scope: 'global'
        });
      } else if (
        !existing ||
        titleVal !== undefined ||
        subtitleVal !== undefined ||
        bodyVal !== undefined ||
        tagVal !== undefined ||
        buttonVal !== undefined ||
        heroAssetIdVal !== undefined ||
        styleJsonVal !== undefined ||
        extraBubblesVal !== undefined ||
        quickRepliesVal !== undefined
      ) {
        await logSettingChange(tx, {
          before: existing ? { template_key: key, is_enabled: existing.is_enabled } : {},
          after: { template_key: key, is_enabled: hasEnabled ? nextEnabled : (existing?.is_enabled ?? def.default_enabled) },
          staff: {
            id: req.user?.id || null,
            name: staffName,
            device_id: deviceInfo?.device_id || null,
            device_label: deviceInfo?.device_label || '後台'
          },
          scope: 'line_template',
          summaryPrefix: `更新 LINE 範本「${def.name}」：`
        });
      }
    });

    const templates = await getAllLineTemplatesWithState(prisma);
    const updated = templates.find((t) => t.template_key === key);
    res.json({ ok: true, template: updated, templates });
  } catch (err) {
    console.error('[lineController] updateLineTemplate error:', err);
    res.status(500).json({ error: '儲存 LINE 範本失敗' });
  }
};

/**
 * POST /api/line/admin/templates/:key/reset
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export const resetLineTemplate = async (req, res) => {
  const key = String(req.params.key || '').trim();
  const def = TEMPLATE_KEY_MAP.get(key);
  if (!def) {
    return res.status(404).json({ error: '找不到此通知範本' });
  }
  try {
    await prisma.lineMessageTemplate.deleteMany({ where: { template_key: key } });
    const templates = await getAllLineTemplatesWithState(prisma);
    const template = templates.find((t) => t.template_key === key);
    res.json({ ok: true, template, templates });
  } catch (err) {
    console.error('[lineController] resetLineTemplate error:', err);
    res.status(500).json({ error: '還原預設範本失敗' });
  }
};

/**
 * POST /api/line/admin/templates/:key/test
 * @param {LineAdminRequest} req
 * @param {import('express').Response} res
 */
export const testLineTemplate = async (req, res) => {
  const key = String(req.params.key || '').trim();
  if (!TEMPLATE_KEY_MAP.get(key)) {
    return res.status(404).json({ error: '找不到此通知範本' });
  }
  const userId = Number(req.body?.user_id);
  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(422).json({ error: '請選擇一位已綁定 LINE 的員工帳號作為測試接收人' });
  }

  try {
    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, line_user_id: true, is_staff_account: true }
    });
    if (!targetUser || !targetUser.is_staff_account) {
      return res.status(422).json({ error: '僅能寄送範本測試卡片給已標記「員工／測試帳號」的會員' });
    }
    if (!targetUser.line_user_id || targetUser.line_user_id.startsWith('manual_')) {
      return res.status(422).json({ error: '此員工帳號尚未綁定真實 LINE 帳號' });
    }

    await sendTemplateTestPreview(key, targetUser, {
      overrideDraft: req.body?.draft_override || null,
      staffId: req.user?.id || null,
      staffName: req.user?.name || '管理員',
      pushFn: getTestPushFn(),
      httpsOrigin: resolveLinePublicHttpsOrigin(req)
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('[lineController] testLineTemplate error:', err);
    res.status(getErrStatus(err) || 500).json({ error: getErrMessage(err, '發送範本測試失敗') });
  }
};
