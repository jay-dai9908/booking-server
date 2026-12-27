// @ts-check
import prisma from '../../prismaClient.js';
import {
  resolveAutoReplyForEvent,
  validateAutoReplyRulePayload,
  getDefaultAutoReplySeeds,
  BUILTIN_POSTBACK_OPTIONS
} from './autoReplyEngine.js';
import { resolveLinePublicHttpsOrigin } from './publicOrigin.js';
import {
  getErrCode,
  getErrMessage,
  getErrStatus,
  toJsonVal
} from './lineControllerHelpers.js';

/**
 * GET /api/line/admin/auto-replies
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export const listLineAutoReplies = async (req, res) => {
  try {
    const rules = await prisma.lineAutoReplyRule.findMany({
      orderBy: [{ priority: 'asc' }, { id: 'asc' }]
    });
    res.json({
      rules,
      builtin_postbacks: BUILTIN_POSTBACK_OPTIONS,
      public_https_origin: resolveLinePublicHttpsOrigin(req)
    });
  } catch (err) {
    console.error('[lineController] listLineAutoReplies error:', err);
    res.status(500).json({ error: '無法載入自動回覆規則' });
  }
};

/**
 * POST /api/line/admin/auto-replies
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export const createLineAutoReply = async (req, res) => {
  try {
    const rawData = await validateAutoReplyRulePayload(req.body, prisma);
    const created = await prisma.lineAutoReplyRule.create({
      data: {
        ...rawData,
        bubbles_json: toJsonVal(rawData.bubbles_json) || [],
        quick_replies_json: toJsonVal(rawData.quick_replies_json) || []
      }
    });
    res.status(201).json({ rule: created });
  } catch (err) {
    const status = getErrStatus(err);
    if (status) return res.status(status).json({ error: getErrMessage(err) });
    console.error('[lineController] createLineAutoReply error:', err);
    res.status(500).json({ error: '建立自動回覆規則失敗' });
  }
};

/**
 * PUT /api/line/admin/auto-replies/:id
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export const updateLineAutoReply = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: '無效的規則 ID' });
  }
  try {
    const existing = await prisma.lineAutoReplyRule.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: '找不到此自動回覆規則' });
    }
    const merged = {
      name: existing.name,
      trigger_type: existing.trigger_type,
      keywords: existing.keywords,
      match_mode: existing.match_mode,
      postback_key: existing.postback_key,
      priority: existing.priority,
      is_active: existing.is_active,
      mark_unread: existing.mark_unread,
      bubbles_json: existing.bubbles_json,
      quick_replies_json: existing.quick_replies_json,
      ...(req.body && typeof req.body === 'object' ? req.body : {})
    };
    const rawData = await validateAutoReplyRulePayload(merged, prisma);
    const updated = await prisma.lineAutoReplyRule.update({
      where: { id },
      data: {
        ...rawData,
        bubbles_json: toJsonVal(rawData.bubbles_json) || [],
        quick_replies_json: toJsonVal(rawData.quick_replies_json) || []
      }
    });
    res.json({ rule: updated });
  } catch (err) {
    const status = getErrStatus(err);
    if (status) return res.status(status).json({ error: getErrMessage(err) });
    console.error('[lineController] updateLineAutoReply error:', err);
    res.status(500).json({ error: '更新自動回覆規則失敗' });
  }
};

/**
 * DELETE /api/line/admin/auto-replies/:id
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export const deleteLineAutoReply = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: '無效的規則 ID' });
  }
  try {
    await prisma.lineAutoReplyRule.delete({ where: { id } });
    res.json({ ok: true });
  } catch (err) {
    if (getErrCode(err) === 'P2025') return res.status(404).json({ error: '找不到此自動回覆規則' });
    console.error('[lineController] deleteLineAutoReply error:', err);
    res.status(500).json({ error: '刪除自動回覆規則失敗' });
  }
};

/**
 * POST /api/line/admin/auto-replies/seed-defaults
 * @param {import('express').Request} _req
 * @param {import('express').Response} res
 */
export const seedDefaultLineAutoReplies = async (_req, res) => {
  try {
    const seeds = getDefaultAutoReplySeeds();
    const existingRows = await prisma.lineAutoReplyRule.findMany({
      select: { name: true }
    });
    const existingNames = new Set(existingRows.map((r) => String(r.name || '').trim()));

    let createdCount = 0;
    let skippedCount = 0;
    for (const seed of seeds) {
      if (existingNames.has(seed.name)) {
        skippedCount++;
        continue;
      }
      await prisma.lineAutoReplyRule.create({ data: seed });
      existingNames.add(seed.name);
      createdCount++;
    }

    const rules = await prisma.lineAutoReplyRule.findMany({
      orderBy: [{ priority: 'asc' }, { id: 'asc' }]
    });
    res.json({
      ok: true,
      created_count: createdCount,
      skipped_count: skippedCount,
      rules
    });
  } catch (err) {
    console.error('[lineController] seedDefaultLineAutoReplies error:', err);
    res.status(500).json({ error: '匯入預設自動回覆規則失敗' });
  }
};

/**
 * POST /api/line/admin/auto-replies/simulate
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export const simulateLineAutoReply = async (req, res) => {
  try {
    const postbackData = String(req.body?.postback_data || '').trim();
    const text = String(req.body?.text || '').trim();
    const rawEventType = String(req.body?.event_type || '').trim();

    let eventType = 'message';
    if (postbackData || rawEventType === 'postback') {
      eventType = 'postback';
    } else if (rawEventType === 'follow') {
      eventType = 'follow';
    }

    if (eventType === 'message' && !text) {
      return res.status(422).json({ error: '請輸入要模擬測試的顧客關鍵字訊息' });
    }
    if (eventType === 'postback' && !postbackData) {
      return res.status(422).json({ error: '請提供要模擬的 Postback 參數' });
    }

    const simRes = await resolveAutoReplyForEvent({
      db: prisma,
      eventType,
      text,
      postbackData,
      lineUserId: '',
      httpsOrigin: resolveLinePublicHttpsOrigin(req),
      now: new Date()
    });

    res.json({
      matched: Boolean(simRes?.matched),
      source: simRes?.source || null,
      rule: simRes?.rule
        ? {
            id: simRes.rule.id,
            name: simRes.rule.name,
            trigger_type: simRes.rule.trigger_type,
            match_mode: simRes.rule.match_mode,
            mark_unread: Boolean(simRes.rule.mark_unread)
          }
        : null,
      postback_action: simRes?.postback_action || null,
      messages: simRes?.messages || [],
      mark_unread: Boolean(simRes?.markUnread),
      force_unread: Boolean(simRes?.forceUnread),
      warnings: simRes?.warnings || []
    });
  } catch (err) {
    console.error('[lineController] simulateLineAutoReply error:', err);
    res.status(500).json({ error: '模擬測試失敗' });
  }
};
