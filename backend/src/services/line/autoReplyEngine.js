import prisma from '../../prismaClient.js';
import { dateOnly, toTaipeiDateString } from '../../../../shared/time.js';
import {
  resolveEffectiveDailyRates,
  isEquipmentOpenForDay,
  resolveEquipmentTerms,
  resolveSelfServiceRuleTexts
} from '../../../../shared/selfService.js';
import { getDayInfo } from '../calendar/dayType.js';
import { ensureKioskSetting } from '../pricing/globalSettingHelpers.js';
import { signSelfWorkToken } from '../selfService/workToken.js';
import { buildBrandFlexMessage } from './messaging/brandFlexBuilder.js';
import { validateCardThemePatch } from './cardTheme.js';

export const VALID_TRIGGER_TYPES = new Set(['keyword', 'follow', 'postback']);
export const VALID_MATCH_MODES = new Set(['exact', 'contains']);
export const VALID_BUBBLE_TYPES = new Set(['text', 'image', 'flex', 'location', 'sticker']);

export const BUILTIN_POSTBACK_OPTIONS = [
  { data: 'sg:my_bookings', label: '查詢我的預約' },
  { data: 'sg:today_info', label: '今日價目與營業' },
  { data: 'sg:self_guide', label: '半自助日說明' },
  { data: 'sg:location', label: '門市位置與交通' },
  { data: 'sg:handoff', label: '轉接真人店員' }
];

const PLACEHOLDER_URL_TOKEN_RE = /^\{\{(booking_url|history_url|guide_url)\}\}$/;

export function normalizeKeyword(raw) {
  return String(raw || '').trim().toLowerCase();
}

function isAllowedActionUri(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return false;
  if (PLACEHOLDER_URL_TOKEN_RE.test(s)) return true;
  return /^https?:\/\/\S+$/i.test(s) || /^line:\/\/\S+$/i.test(s);
}

function resolveSiteBaseUrl(httpsOrigin = null) {
  const candidates = [
    process.env.FRONTEND_URL,
    httpsOrigin,
    process.env.PUBLIC_SITE_URL
  ];
  for (const raw of candidates) {
    const clean = String(raw || '').trim().replace(/\/+$/, '');
    if (clean && /^https?:\/\//i.test(clean)) return clean;
  }
  return 'https://shiguangstudio.com';
}

function formatStoreHoursSummary(globalSetting) {
  if (globalSetting?.store_hours_text && String(globalSetting.store_hours_text).trim()) {
    return String(globalSetting.store_hours_text).trim();
  }
  const bh = globalSetting?.business_hours_json;
  if (bh && typeof bh === 'object') {
    const parts = [];
    if (bh.weekday?.start && bh.weekday?.end) parts.push(`平日 ${bh.weekday.start}-${bh.weekday.end}`);
    if (bh.saturday?.start && bh.saturday?.end) parts.push(`週六 ${bh.saturday.start}-${bh.saturday.end}`);
    if (bh.sunday?.start && bh.sunday?.end) parts.push(`週日 ${bh.sunday.start}-${bh.sunday.end}`);
    if (parts.length > 0) return parts.join('｜');
  }
  return '平日 10:00-21:00｜假日 09:00-21:00';
}

export function interpolateAutoReplyText(text, vars = {}) {
  const raw = String(text ?? '');
  if (!raw) return '';
  return raw.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key) => {
    if (Object.prototype.hasOwnProperty.call(vars, key) && vars[key] != null) {
      return String(vars[key]);
    }
    return match;
  });
}

function normalizeBubbleActionButton(btn, idx) {
  if (!btn || typeof btn !== 'object') {
    const err = new Error(`第 ${idx + 1} 顆按鈕格式無效`);
    err.status = 422;
    throw err;
  }
  const label = String(btn.label || '').trim();
  if (!label || label.length > 20) {
    const err = new Error(`第 ${idx + 1} 顆按鈕文字必須為 1 至 20 字`);
    err.status = 422;
    throw err;
  }
  const rawType = String(btn.type || 'uri').trim();
  if (rawType === 'postback') {
    const data = String(btn.data || '').trim();
    if (!data || data.length > 300) {
      const err = new Error(`按鈕「${label}」的 Postback 參數不可為空且須在 300 字內`);
      err.status = 422;
      throw err;
    }
    const displayText = String(btn.displayText || label).trim().slice(0, 300);
    return {
      type: 'postback',
      label,
      data,
      ...(displayText ? { displayText } : {})
    };
  }
  if (rawType === 'message') {
    const msgText = String(btn.text || label).trim();
    if (!msgText || msgText.length > 300) {
      const err = new Error(`按鈕「${label}」的傳送文字須為 1 至 300 字`);
      err.status = 422;
      throw err;
    }
    return {
      type: 'message',
      label,
      text: msgText
    };
  }
  if (rawType === 'uri') {
    const uri = String(btn.uri || btn.url || '').trim();
    if (!isAllowedActionUri(uri)) {
      const err = new Error(`按鈕「${label}」的網址須為 http://、https:// 或頁面變數（如 {{booking_url}}）`);
      err.status = 422;
      throw err;
    }
    return {
      type: 'uri',
      label,
      uri
    };
  }

  const err = new Error(`按鈕「${label}」類型不支援：${rawType}`);
  err.status = 422;
  throw err;
}

export async function validateBubblesList(
  rawBubblesInput,
  { db = prisma, minBubbles = 1, maxBubbles = 5, allowEmpty = false } = {}
) {
  if (rawBubblesInput === undefined || rawBubblesInput === null) {
    if (allowEmpty || minBubbles === 0) return [];
    const err = new Error('至少需要設定 1 則回覆氣泡');
    err.status = 422;
    throw err;
  }
  if (!Array.isArray(rawBubblesInput)) {
    const err = new Error('氣泡清單格式無效，必須為陣列');
    err.status = 422;
    throw err;
  }

  const rawBubbles = rawBubblesInput;
  if (rawBubbles.length < minBubbles) {
    const err = new Error(`至少需要設定 ${minBubbles} 則回覆氣泡`);
    err.status = 422;
    throw err;
  }
  if (rawBubbles.length > maxBubbles) {
    const err = new Error(`最多只能設定 ${maxBubbles} 則氣泡`);
    err.status = 422;
    throw err;
  }

  const referencedAssetIds = new Set();
  const cleanBubbles = [];

  for (let i = 0; i < rawBubbles.length; i++) {
    const b = rawBubbles[i];
    if (!b || typeof b !== 'object') {
      const err = new Error(`第 ${i + 1} 則氣泡格式無效`);
      err.status = 422;
      throw err;
    }
    const bType = String(b.type || '').trim();
    if (!VALID_BUBBLE_TYPES.has(bType)) {
      const err = new Error(`第 ${i + 1} 則氣泡類型無效：${bType}`);
      err.status = 422;
      throw err;
    }

    if (bType === 'text') {
      const text = String(b.text || '').trim();
      if (!text || text.length > 2000) {
        const err = new Error(`第 ${i + 1} 則文字氣泡內容須為 1 至 2000 字`);
        err.status = 422;
        throw err;
      }
      cleanBubbles.push({ type: 'text', text });
    } else if (bType === 'image') {
      const assetId = Number(b.asset_id);
      if (!Number.isInteger(assetId) || assetId <= 0) {
        const err = new Error(`第 ${i + 1} 則圖片氣泡必須選擇有效的素材圖片`);
        err.status = 422;
        throw err;
      }
      referencedAssetIds.add(assetId);
      cleanBubbles.push({ type: 'image', asset_id: assetId });
    } else if (bType === 'flex') {
      const title = String(b.title || '').trim();
      if (!title || title.length > 100) {
        const err = new Error(`第 ${i + 1} 則互動卡片主標題必須為 1 至 100 字`);
        err.status = 422;
        throw err;
      }
      const subtitle = String(b.subtitle || '').trim().slice(0, 150);
      const tagText = String(b.tag_text || '').trim().slice(0, 40);
      const bodyText = String(b.body_text || '').trim().slice(0, 1000);
      let heroAssetId = null;
      if (b.hero_asset_id !== undefined && b.hero_asset_id !== null && b.hero_asset_id !== '') {
        heroAssetId = Number(b.hero_asset_id);
        if (!Number.isInteger(heroAssetId) || heroAssetId <= 0) {
          const err = new Error(`第 ${i + 1} 則互動卡片封面圖 ID 無效`);
          err.status = 422;
          throw err;
        }
        referencedAssetIds.add(heroAssetId);
      }

      const rawRows = Array.isArray(b.info_rows) ? b.info_rows : [];
      const infoRows = rawRows
        .filter((r) => r && String(r.label || '').trim() && String(r.value || '').trim())
        .slice(0, 10)
        .map((r) => ({
          label: String(r.label).trim().slice(0, 30),
          value: String(r.value).trim().slice(0, 120)
        }));

      const rawBtns = Array.isArray(b.buttons) ? b.buttons : [];
      if (rawBtns.length > 4) {
        const err = new Error(`第 ${i + 1} 則互動卡片最多只能設定 4 顆按鈕`);
        err.status = 422;
        throw err;
      }
      const buttons = rawBtns.map((btn, btnIdx) => normalizeBubbleActionButton(btn, btnIdx));
      const style = b.style !== undefined
        ? validateCardThemePatch(b.style, { allowNull: true, fieldName: 'bubbles_json' })
        : null;

      cleanBubbles.push({
        type: 'flex',
        title,
        subtitle,
        tag_text: tagText,
        body_text: bodyText,
        hero_asset_id: heroAssetId,
        info_rows: infoRows,
        buttons,
        ...(style ? { style } : {})
      });
    } else if (bType === 'location') {
      const title = String(b.title || '').trim().slice(0, 100);
      const address = String(b.address || '').trim().slice(0, 200);
      let lat = null;
      let lng = null;
      if (b.latitude !== undefined && b.latitude !== null && b.latitude !== '') {
        const parsedLat = Number(b.latitude);
        if (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90) {
          const err = new Error(`第 ${i + 1} 則地圖氣泡緯度必須介於 -90 至 90`);
          err.status = 422;
          throw err;
        }
        lat = parsedLat;
      }
      if (b.longitude !== undefined && b.longitude !== null && b.longitude !== '') {
        const parsedLng = Number(b.longitude);
        if (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180) {
          const err = new Error(`第 ${i + 1} 則地圖氣泡經度必須介於 -180 至 180`);
          err.status = 422;
          throw err;
        }
        lng = parsedLng;
      }
      cleanBubbles.push({ type: 'location', title, address, latitude: lat, longitude: lng });
    } else if (bType === 'sticker') {
      const packageId = String(b.packageId || '').trim();
      const stickerId = String(b.stickerId || '').trim();
      if (!/^\d+$/.test(packageId) || !/^\d+$/.test(stickerId)) {
        const err = new Error(`第 ${i + 1} 則貼圖氣泡須填寫純數字的 packageId 與 stickerId`);
        err.status = 422;
        throw err;
      }
      cleanBubbles.push({ type: 'sticker', packageId, stickerId });
    }
  }

  if (referencedAssetIds.size > 0 && db?.lineAsset?.findMany) {
    const ids = Array.from(referencedAssetIds);
    const foundAssets = await db.lineAsset.findMany({
      where: { id: { in: ids } },
      select: { id: true }
    });
    const foundSet = new Set(foundAssets.map((a) => a.id));
    for (const reqId of ids) {
      if (!foundSet.has(reqId)) {
        const err = new Error(`找不到素材圖片 #${reqId}`);
        err.status = 404;
        throw err;
      }
    }
  }

  return cleanBubbles;
}

export function validateQuickRepliesList(rawQuickRepliesInput) {
  if (rawQuickRepliesInput === undefined || rawQuickRepliesInput === null) return null;
  if (!Array.isArray(rawQuickRepliesInput)) {
    const err = new Error('LINE Quick Reply 格式無效，必須為陣列');
    err.status = 422;
    throw err;
  }
  if (rawQuickRepliesInput.length > 13) {
    const err = new Error('LINE Quick Reply 快捷按鈕最多只能設定 13 顆');
    err.status = 422;
    throw err;
  }
  if (rawQuickRepliesInput.length === 0) return null;
  return rawQuickRepliesInput.map((item, idx) => normalizeBubbleActionButton(item, idx));
}

/**
 * Validate & normalize LineAutoReplyRule payload (create / update).
 */
export async function validateAutoReplyRulePayload(body, db = prisma) {
  const name = String(body?.name || '').trim();
  if (!name || name.length > 40) {
    const err = new Error('規則名稱必須為 1 至 40 字');
    err.status = 422;
    throw err;
  }

  const triggerType = String(body?.trigger_type || 'keyword').trim();
  if (!VALID_TRIGGER_TYPES.has(triggerType)) {
    const err = new Error('觸發類型必須為 keyword、follow 或 postback');
    err.status = 422;
    throw err;
  }

  const matchModeRaw = String(body?.match_mode || 'contains').trim();
  const matchMode = VALID_MATCH_MODES.has(matchModeRaw) ? matchModeRaw : 'contains';

  let keywords = [];
  if (Array.isArray(body?.keywords)) {
    keywords = body.keywords;
  } else if (typeof body?.keywords === 'string') {
    keywords = body.keywords.split(/[,，\n\r]+/);
  }
  const seenKw = new Set();
  const cleanKeywords = [];
  for (const rawKw of keywords) {
    const trimmed = String(rawKw || '').trim();
    const norm = normalizeKeyword(trimmed);
    if (!norm || seenKw.has(norm)) continue;
    seenKw.add(norm);
    cleanKeywords.push(trimmed.slice(0, 60));
    if (cleanKeywords.length >= 30) break;
  }

  if (triggerType === 'keyword' && cleanKeywords.length === 0) {
    const err = new Error('關鍵字規則至少需填寫 1 個有效關鍵字');
    err.status = 422;
    throw err;
  }

  let postbackKey = body?.postback_key != null ? String(body.postback_key).trim() : null;
  if (postbackKey) {
    postbackKey = postbackKey.replace(/^sg:rule:/i, '').trim().slice(0, 60);
  }
  if (triggerType === 'postback' && !postbackKey) {
    const err = new Error('Postback 規則必須填寫自訂觸發鍵（如 menu）');
    err.status = 422;
    throw err;
  }

  const rawPriority = body?.priority !== undefined && body?.priority !== null && body?.priority !== ''
    ? Number(body.priority)
    : 100;
  if (!Number.isInteger(rawPriority) || rawPriority < 0 || rawPriority > 9999) {
    const err = new Error('優先序必須為 0 至 9999 的整數');
    err.status = 422;
    throw err;
  }

  const isActive = body?.is_active !== false;
  const markUnread = Boolean(body?.mark_unread);

  const cleanBubbles = await validateBubblesList(body?.bubbles_json, {
    db,
    minBubbles: 1,
    maxBubbles: 5,
    allowEmpty: false
  });
  const cleanQuickReplies = validateQuickRepliesList(body?.quick_replies_json);

  return {
    name,
    trigger_type: triggerType,
    keywords: triggerType === 'keyword' ? cleanKeywords : [],
    match_mode: matchMode,
    postback_key: triggerType === 'postback' ? postbackKey : null,
    priority: rawPriority,
    is_active: isActive,
    mark_unread: markUnread,
    bubbles_json: cleanBubbles,
    quick_replies_json: cleanQuickReplies
  };
}

/**
 * Match inbound text against active keyword rules:
 * Priority: exact matches first (priority ASC, id ASC), then contains matches (priority ASC, id ASC).
 */
export function matchKeywordRule(text, rules = []) {
  const input = normalizeKeyword(text);
  if (!input || !Array.isArray(rules) || rules.length === 0) return null;

  const activeKeywordRules = rules
    .filter((r) => r && r.is_active !== false && r.trigger_type === 'keyword')
    .sort((a, b) => {
      const pDiff = Number(a.priority ?? 100) - Number(b.priority ?? 100);
      if (pDiff !== 0) return pDiff;
      return Number(a.id ?? 0) - Number(b.id ?? 0);
    });

  for (const rule of activeKeywordRules) {
    if (rule.match_mode !== 'exact') continue;
    const kws = Array.isArray(rule.keywords) ? rule.keywords : [];
    if (kws.some((k) => normalizeKeyword(k) === input)) {
      return rule;
    }
  }

  for (const rule of activeKeywordRules) {
    if (rule.match_mode === 'exact') continue;
    const kws = Array.isArray(rule.keywords) ? rule.keywords : [];
    if (kws.some((k) => {
      const nk = normalizeKeyword(k);
      return nk && input.includes(nk);
    })) {
      return rule;
    }
  }

  return null;
}

export function buildStoreLocationBubble(globalSetting = null, { title, address, latitude, longitude, vars = {} } = {}) {
  const resolvedTitle = String(title || '拾光製所門市位置').trim().slice(0, 100) || '拾光製所門市位置';
  const resolvedAddress = String(address || globalSetting?.store_address || '').trim();
  const lat = latitude != null && latitude !== '' ? Number(latitude) : globalSetting?.store_latitude;
  const lng = longitude != null && longitude !== '' ? Number(longitude) : globalSetting?.store_longitude;
  if (Number.isFinite(lat) && Number.isFinite(lng) && resolvedAddress) {
    return {
      isLocationBubble: true,
      message: {
        type: 'location',
        title: resolvedTitle,
        address: resolvedAddress.slice(0, 100),
        latitude: lat,
        longitude: lng
      }
    };
  }
  const hoursSummary = vars.store_hours || formatStoreHoursSummary(globalSetting);
  const mapLink = globalSetting?.store_map_url
    || (Number.isFinite(lat) && Number.isFinite(lng) ? `https://maps.google.com/?q=${lat},${lng}` : '');
  const lines = [
    resolvedTitle,
    resolvedAddress ? `地址：${resolvedAddress}` : '門市地址尚未設定',
    `營業時間：${hoursSummary}`,
    ...(mapLink ? [`地圖連結：${mapLink}`] : [])
  ];
  return {
    isLocationBubble: false,
    message: { type: 'text', text: lines.join('\n') }
  };
}

export function buildQuickReplyItems(quickRepliesJson, vars = {}) {
  if (!Array.isArray(quickRepliesJson) || quickRepliesJson.length === 0) return [];
  return quickRepliesJson.slice(0, 13).map((item) => {
    const label = String(item?.label || '').trim().slice(0, 20);
    if (!label) return null;
    if (item.type === 'postback' && item.data) {
      return {
        type: 'action',
        action: {
          type: 'postback',
          label,
          data: String(item.data).slice(0, 300),
          ...(item.displayText ? { displayText: String(item.displayText).slice(0, 300) } : {})
        }
      };
    }
    if (item.type === 'uri' && (item.uri || item.url)) {
      const uri = interpolateAutoReplyText(String(item.uri || item.url), vars);
      return {
        type: 'action',
        action: {
          type: 'uri',
          label,
          uri
        }
      };
    }
    return {
      type: 'action',
      action: {
        type: 'message',
        label,
        text: String(item.text || label).slice(0, 300)
      }
    };
  }).filter(Boolean);
}

/**
 * Shared builder for multi-bubble arrays (used by auto-reply rules, templates, and multi-bubble quick replies).
 */
export async function buildMessagesFromBubbles(
  rawBubblesInput = [],
  {
    db = prisma,
    globalSetting = null,
    user = null,
    conv = null,
    httpsOrigin = null,
    extraVars = {},
    quickRepliesJson = null,
    maxBubbles = 5
  } = {}
) {
  const warnings = [];
  const rawBubbles = Array.isArray(rawBubblesInput) ? rawBubblesInput : [];
  if (rawBubbles.length > maxBubbles) {
    const err = new Error(`單次訊息最多只能包含 ${maxBubbles} 則氣泡`);
    err.status = 422;
    throw err;
  }

  const resolvedGlobal = globalSetting || (db?.globalSetting?.findUnique
    ? await db.globalSetting.findUnique({ where: { id: 1 } })
    : null);

  const siteBase = resolveSiteBaseUrl(httpsOrigin);
  const vars = {
    name: user?.name || conv?.display_name || user?.line_display_name || '貴賓',
    store_hours: formatStoreHoursSummary(resolvedGlobal),
    store_address: resolvedGlobal?.store_address || '尚未設定門市地址',
    store_phone: resolvedGlobal?.store_phone || '請透過官方 LINE 聯繫',
    booking_url: `${siteBase}/booking`,
    history_url: `${siteBase}/history?tab=bookings`,
    guide_url: `${siteBase}/guide/self-service`,
    ...(extraVars && typeof extraVars === 'object' ? extraVars : {})
  };

  const assetIds = new Set();
  for (const b of rawBubbles) {
    if (b?.type === 'image' && b.asset_id) assetIds.add(Number(b.asset_id));
    if (b?.type === 'flex' && b.hero_asset_id) assetIds.add(Number(b.hero_asset_id));
  }

  const assets = assetIds.size > 0 && db?.lineAsset?.findMany
    ? await db.lineAsset.findMany({ where: { id: { in: Array.from(assetIds) } } })
    : [];
  const assetMap = new Map(assets.map((a) => [a.id, a]));

  const messages = [];

  for (const b of rawBubbles) {
    if (!b || !b.type) continue;
    if (b.type === 'text') {
      const txt = interpolateAutoReplyText(b.text, vars).trim();
      if (txt) {
        messages.push({ type: 'text', text: txt.slice(0, 2000) });
      }
    } else if (b.type === 'image') {
      const asset = assetMap.get(Number(b.asset_id));
      if (!asset) {
        warnings.push(`素材圖片 #${b.asset_id} 不存在，已略過`);
        continue;
      }
      if (!httpsOrigin) {
        warnings.push(`未設定公開 HTTPS 網域，已略過圖片「${asset.title}」`);
        continue;
      }
      const imageUrl = `${httpsOrigin}/api/line/assets/${asset.public_token}`;
      messages.push({
        type: 'image',
        originalContentUrl: imageUrl,
        previewImageUrl: imageUrl
      });
    } else if (b.type === 'flex') {
      let heroUrl = null;
      if (b.hero_asset_id) {
        const heroAsset = assetMap.get(Number(b.hero_asset_id));
        if (!heroAsset) {
          warnings.push(`封面素材 #${b.hero_asset_id} 不存在，已略過封面圖`);
        } else if (!httpsOrigin) {
          warnings.push(`未設定公開 HTTPS 網域，已略過互動卡片封面圖「${heroAsset.title}」`);
        } else {
          heroUrl = `${httpsOrigin}/api/line/assets/${heroAsset.public_token}`;
        }
      }

      const infoRows = Array.isArray(b.info_rows)
        ? b.info_rows.map((r) => ({
            label: interpolateAutoReplyText(r.label, vars),
            value: interpolateAutoReplyText(r.value, vars)
          }))
        : [];

      const buttons = Array.isArray(b.buttons)
        ? b.buttons.slice(0, 4).map((btn) => {
            if (btn.type === 'uri') {
              return { ...btn, uri: interpolateAutoReplyText(btn.uri || btn.url, vars) };
            }
            if (btn.type === 'message') {
              return { ...btn, text: interpolateAutoReplyText(btn.text || btn.label, vars) };
            }
            return btn;
          })
        : [];

      messages.push(
        buildBrandFlexMessage({
          title: interpolateAutoReplyText(b.title, vars),
          subtitle: b.subtitle ? interpolateAutoReplyText(b.subtitle, vars) : undefined,
          bodyText: b.body_text ? interpolateAutoReplyText(b.body_text, vars) : undefined,
          tagText: b.tag_text ? interpolateAutoReplyText(b.tag_text, vars) : undefined,
          heroUrl,
          infoRows,
          buttons: buttons.length > 0 ? buttons : null,
          theme: resolvedGlobal?.line_card_theme_json || null,
          styleOverride: b.style || null
        })
      );
    } else if (b.type === 'location') {
      const locTitle = interpolateAutoReplyText(b.title || '拾光製所門市位置', vars).trim() || '拾光製所門市位置';
      const locAddress = interpolateAutoReplyText(b.address || resolvedGlobal?.store_address || '', vars).trim();
      const locRes = buildStoreLocationBubble(resolvedGlobal, {
        title: locTitle,
        address: locAddress,
        latitude: b.latitude,
        longitude: b.longitude,
        vars
      });
      if (!locRes.isLocationBubble) {
        warnings.push('尚未設定完整門市地址與座標，已自動降級為純文字位置說明');
      }
      messages.push(locRes.message);
    } else if (b.type === 'sticker') {
      messages.push({
        type: 'sticker',
        packageId: String(b.packageId),
        stickerId: String(b.stickerId)
      });
    }
  }

  if (messages.length > 0 && Array.isArray(quickRepliesJson) && quickRepliesJson.length > 0) {
    const items = buildQuickReplyItems(quickRepliesJson, vars);
    if (items.length > 0) {
      messages[messages.length - 1] = {
        ...messages[messages.length - 1],
        quickReply: { items }
      };
    }
  }

  return { messages: messages.slice(0, maxBubbles), warnings };
}

/**
 * Assemble up to 5 LINE message bubbles + optional Quick Reply items from a LineAutoReplyRule.
 */
export async function buildReplyMessagesFromRule(
  rule,
  {
    db = prisma,
    globalSetting = null,
    user = null,
    conv = null,
    httpsOrigin = null
  } = {}
) {
  return buildMessagesFromBubbles(rule?.bubbles_json || [], {
    db,
    globalSetting,
    user,
    conv,
    httpsOrigin,
    quickRepliesJson: rule?.quick_replies_json || null,
    maxBubbles: 5
  });
}

function formatDayTypeLabel(dayInfo) {
  if (!dayInfo) return '一般營業日';
  if (dayInfo.type === 'closed') return '本日公休';
  if (dayInfo.type === 'self') return '半自助日';
  return dayInfo.price_type === 'holiday' ? '一般假日' : '一般平日';
}

function getTodayBusinessHoursText(globalSetting, now = new Date()) {
  if (globalSetting?.store_hours_text && String(globalSetting.store_hours_text).trim()) {
    return String(globalSetting.store_hours_text).trim();
  }
  const ymd = toTaipeiDateString(now);
  const [y, m, d] = ymd.split('-').map(Number);
  const wk = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const bh = globalSetting?.business_hours_json || {};
  const bucket = wk === 6 ? bh.saturday : wk === 0 ? bh.sunday : bh.weekday;
  if (bucket?.start && bucket?.end) return `${bucket.start} - ${bucket.end}`;
  return wk === 0 || wk === 6 ? '09:00 - 21:00' : '10:00 - 21:00';
}

/**
 * Handle built-in dynamic Postbacks (sg:*) and custom Postback rules (sg:rule:<key>).
 */
export async function handleBuiltinPostback(
  data,
  {
    db = prisma,
    lineUserId = '',
    user = null,
    conv = null,
    globalSetting = null,
    httpsOrigin = null,
    now = new Date()
  } = {}
) {
  const action = String(data || '').trim();
  if (!action) return { matched: false };

  const resolvedGlobal = globalSetting || (db?.globalSetting?.findUnique
    ? await db.globalSetting.findUnique({ where: { id: 1 } })
    : null);
  const siteBase = resolveSiteBaseUrl(httpsOrigin);

  if (action === 'sg:handoff') {
    return {
      matched: true,
      source: 'builtin_postback',
      postback_action: 'sg:handoff',
      rule: null,
      messages: [
        {
          type: 'text',
          text: '已為您通知門市店員，請直接在此輸入您的問題，我們會盡快回覆！'
        }
      ],
      markUnread: true,
      forceUnread: true,
      warnings: []
    };
  }

  if (action === 'sg:location') {
    const address = String(resolvedGlobal?.store_address || '').trim();
    const lat = resolvedGlobal?.store_latitude;
    const lng = resolvedGlobal?.store_longitude;
    const hours = formatStoreHoursSummary(resolvedGlobal);
    const phone = resolvedGlobal?.store_phone || '請於官方 LINE 留言聯繫';
    const mapUrl = resolvedGlobal?.store_map_url
      || (Number.isFinite(lat) && Number.isFinite(lng) ? `https://maps.google.com/?q=${lat},${lng}` : '');

    const textLines = [
      '拾光製所 門市位置與營業時間',
      `地址：${address || '尚未設定門市地址'}`,
      `營業時間：${hours}`,
      `門市電話：${phone}`,
      ...(mapUrl ? [`Google 地圖：${mapUrl}`] : [])
    ];
    const messages = [];
    const warnings = [];
    if (Number.isFinite(lat) && Number.isFinite(lng) && address) {
      messages.push({
        type: 'location',
        title: '拾光製所',
        address: address.slice(0, 100),
        latitude: lat,
        longitude: lng
      });
    } else {
      warnings.push('尚未設定完整門市經緯度與地址，已改以純文字位置氣泡回覆');
    }
    messages.push({ type: 'text', text: textLines.join('\n') });

    return {
      matched: true,
      source: 'builtin_postback',
      postback_action: 'sg:location',
      rule: null,
      messages,
      markUnread: false,
      forceUnread: false,
      warnings
    };
  }

  if (action === 'sg:today_info') {
    const todayYmd = toTaipeiDateString(now);
    const todayDate = dateOnly(todayYmd);
    const [dayInfo, dailySetting, pricePeriods, equipments] = await Promise.all([
      getDayInfo(db, todayYmd),
      db.dailySetting.findUnique({ where: { date: todayDate } }),
      db.pricePeriod.findMany({
        where: { is_active: true, start_date: { lte: todayDate }, end_date: { gte: todayDate } }
      }),
      db.equipmentConfig.findMany({
        where: { visibility_status: 'ACTIVE', id: { not: 'bring_own' } },
        orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }]
      })
    ]);

    const rates = resolveEffectiveDailyRates({
      globalSetting: resolvedGlobal,
      dailySetting,
      dayInfo,
      pricePeriods,
      date: todayYmd
    });
    const dayLabel = formatDayTypeLabel(dayInfo);
    const openBoards = equipments
      .filter((eq) => isEquipmentOpenForDay(eq, { isSelfService: rates.is_self_service, priceType: dayInfo.price_type }))
      .map((eq) => {
        const terms = resolveEquipmentTerms(eq, { isSelfService: rates.is_self_service, priceType: dayInfo.price_type });
        const capPart = terms.daily_cap != null ? `（單日上限 $${terms.daily_cap}）` : '';
        return `${eq.name} $${terms.hourly_rate}/hr${capPart}`;
      });

    const entryFeeStr = dayInfo.type === 'closed'
      ? (dayInfo.closed_note || '本日公休')
      : rates.allow_unlimited
        ? `計時 $${rates.hourly_price}/hr｜不限時 $${rates.unlimited_price}`
        : `計時 $${rates.hourly_price}/hr（本日不開放不限時）`;

    const infoRows = [
      { label: '今日日期', value: todayYmd },
      { label: '日別型態', value: dayLabel },
      { label: '營業時間', value: dayInfo.type === 'closed' ? '本日公休' : getTodayBusinessHoursText(resolvedGlobal, now) },
      { label: '入場費率', value: entryFeeStr },
      ...(rates.price_period ? [{ label: '適用檔期', value: rates.price_period.name }] : []),
      {
        label: '智能板租借',
        value: dayInfo.type === 'closed'
          ? '本日未營業'
          : (openBoards.length > 0 ? openBoards.slice(0, 3).join('、') : '本日僅提供基礎拼豆板')
      }
    ];

    const card = buildBrandFlexMessage({
      title: `今日營業與價目（${dayLabel}）`,
      subtitle: rates.is_self_service ? '本日採半自助預付掃碼進場' : '歡迎線上即時選位預約',
      bodyText: '費用皆含基礎傳統拼豆板與拼豆牆豆子使用，歡迎點擊下方查看即時空位或預約。',
      infoRows,
      tagText: dayLabel,
      buttons: [
        { type: 'uri', label: '立即線上預約', uri: `${siteBase}/booking` },
        { type: 'uri', label: '查看空位預覽', uri: `${siteBase}/preview` }
      ],
      theme: resolvedGlobal?.line_card_theme_json || null
    });

    return {
      matched: true,
      source: 'builtin_postback',
      postback_action: 'sg:today_info',
      rule: null,
      messages: [card],
      markUnread: false,
      forceUnread: false,
      warnings: []
    };
  }

  if (action === 'sg:self_guide') {
    const [kioskSetting, selfCashMethod] = await Promise.all([
      ensureKioskSetting(db),
      db.paymentMethodConfig.findFirst({
        where: {
          is_enabled: true,
          enabled_for_self_service: true,
          OR: [{ method_type: 'SELF_CASH' }, { code: 'self_cash' }]
        },
        select: { id: true }
      })
    ]);

    const resolvedRules = resolveSelfServiceRuleTexts({
      ruleConfig: kioskSetting?.guide_config_json,
      earlyMinutes: kioskSetting?.early_minutes ?? 30,
      deadlineHour: kioskSetting?.prepay_deadline_hour ?? 12,
      cashOpen: Boolean(selfCashMethod)
    });

    const card = buildBrandFlexMessage({
      title: resolvedRules.title || '這天是半自助時段',
      subtitle: resolvedRules.summaryText,
      infoRows: [
        { label: '適合對象', value: resolvedRules.audienceText },
        { label: '教學服務', value: resolvedRules.teachingText },
        { label: '燙豆區', value: resolvedRules.ironRuleText },
        { label: '門口進場', value: resolvedRules.entryRuleText },
        { label: '付款說明', value: resolvedRules.paymentRuleText }
      ],
      tagText: '半自助日說明',
      buttons: [
        { type: 'uri', label: '打開圖文進店指南', uri: `${siteBase}/guide/self-service` },
        { type: 'postback', label: '查詢我的預約', data: 'sg:my_bookings', displayText: '查詢我的預約' }
      ],
      theme: resolvedGlobal?.line_card_theme_json || null
    });

    return {
      matched: true,
      source: 'builtin_postback',
      postback_action: 'sg:self_guide',
      rule: null,
      messages: [card],
      markUnread: false,
      forceUnread: false,
      warnings: []
    };
  }

  if (action === 'sg:my_bookings') {
    const resolvedUser = user || (lineUserId && db?.user?.findUnique
      ? await db.user.findUnique({ where: { line_user_id: lineUserId }, select: { id: true, name: true } })
      : null);

    if (!resolvedUser?.id) {
      const card = buildBrandFlexMessage({
        title: '尚未綁定預約會員帳號',
        subtitle: '請先透過官方預約頁完成 LINE 登入與手機認證',
        bodyText: '完成綁定後即可直接查詢您的預約紀錄、半自助進場條碼與作品狀態。',
        tagText: '我的預約',
        buttons: [
          { type: 'uri', label: '前往我的預約', uri: `${siteBase}/history?tab=bookings` },
          { type: 'uri', label: '立即線上預約', uri: `${siteBase}/booking` }
        ],
        theme: resolvedGlobal?.line_card_theme_json || null
      });
      return {
        matched: true,
        source: 'builtin_postback',
        postback_action: 'sg:my_bookings',
        rule: null,
        messages: [card],
        markUnread: false,
        forceUnread: false,
        warnings: []
      };
    }

    const todayYmd = toTaipeiDateString(now);
    const resRows = await db.reservation.findMany({
      where: {
        user_id: resolvedUser.id,
        status: 'confirmed',
        session: { session_date: { gte: dateOnly(todayYmd) } }
      },
      include: {
        session: { select: { session_date: true, start_time: true, end_time: true } }
      },
      orderBy: [{ session: { session_date: 'asc' } }, { session: { start_time: 'asc' } }],
      take: 30
    });

    const grouped = new Map();
    for (const r of resRows) {
      if (!grouped.has(r.booking_ref)) {
        if (grouped.size >= 3) break;
        grouped.set(r.booking_ref, []);
      }
      grouped.get(r.booking_ref).push(r);
    }

    if (grouped.size === 0) {
      const card = buildBrandFlexMessage({
        title: '目前沒有即將到來的預約',
        subtitle: `${resolvedUser.name || '貴賓'} 您好`,
        bodyText: '目前查無今日或未來的有效預約，歡迎點擊下方按鈕立即選位。',
        tagText: '預約查詢',
        buttons: [
          { type: 'uri', label: '立即線上預約', uri: `${siteBase}/booking` },
          { type: 'uri', label: '查看歷史紀錄', uri: `${siteBase}/history?tab=bookings` }
        ],
        theme: resolvedGlobal?.line_card_theme_json || null
      });
      return {
        matched: true,
        source: 'builtin_postback',
        postback_action: 'sg:my_bookings',
        rule: null,
        messages: [card],
        markUnread: false,
        forceUnread: false,
        warnings: []
      };
    }

    const refs = Array.from(grouped.keys());
    const prepays = db?.bookingPrepay?.findMany
      ? await db.bookingPrepay.findMany({
          where: { booking_ref: { in: refs } },
          select: { booking_ref: true, status: true, payment_method_code: true, settled_at: true }
        })
      : [];
    const prepayMap = new Map(prepays.map((p) => [p.booking_ref, p]));

    const flexBubbles = [];
    for (const ref of refs) {
      const rows = grouped.get(ref);
      const sortedSess = rows.map((r) => r.session).filter(Boolean).sort((a, b) => a.start_time.localeCompare(b.start_time));
      const first = rows[0];
      const dateYmd = sortedSess[0]?.session_date ? toTaipeiDateString(sortedSess[0].session_date) : todayYmd;
      const timeRange = sortedSess.length > 0 ? `${sortedSess[0].start_time}-${sortedSess[sortedSess.length - 1].end_time}` : '未定';
      const prepay = prepayMap.get(ref);
      const isSelf = Boolean(first.is_self_service);
      const isPassOrPaidNoPrepay = !prepay && (Boolean(first.is_paid) || ['paid', 'waived'].includes(first.billing_status));
      const canPass = isSelf && (prepay?.status === 'verified' || prepay?.status === 'pay_at_store' || Boolean(prepay?.settled_at) || isPassOrPaidNoPrepay);

      const statusLabel = !isSelf
        ? '一般預約（現場報到）'
        : prepay?.status === 'verified'
          ? '已對帳（可掃碼進場）'
          : prepay?.status === 'pay_at_store'
            ? '當天現金結帳（可掃碼進場）'
            : isPassOrPaidNoPrepay
              ? '已成立（可掃碼進場）'
              : prepay?.status === 'reported_pending_verify'
                ? '已回報待對帳'
                : '待完成付款';

      const buttons = [];
      if (canPass) {
        const token = signSelfWorkToken(ref, dateYmd);
        buttons.push({
          type: 'uri',
          label: '打開進場條碼',
          uri: `${siteBase}/self-work/${encodeURIComponent(ref)}?tab=pass&t=${encodeURIComponent(token)}`
        });
      }
      buttons.push({
        type: 'uri',
        label: '我的預約',
        uri: `${siteBase}/history?tab=bookings`
      });

      const msg = buildBrandFlexMessage({
        title: isSelf ? '半自助預約單' : '一般預約單',
        subtitle: `${dateYmd} ${timeRange}`,
        tagText: ref,
        infoRows: [
          { label: '預約編號', value: ref },
          { label: '預約人數', value: `${first.pax} 位` },
          { label: '目前狀態', value: statusLabel }
        ],
        buttons,
        theme: resolvedGlobal?.line_card_theme_json || null
      });
      flexBubbles.push(msg);
    }

    const finalMsg = flexBubbles.length === 1
      ? flexBubbles[0]
      : {
          type: 'flex',
          altText: `您共有 ${flexBubbles.length} 筆近期預約`,
          contents: {
            type: 'carousel',
            contents: flexBubbles.map((b) => b.contents)
          }
        };

    return {
      matched: true,
      source: 'builtin_postback',
      postback_action: 'sg:my_bookings',
      rule: null,
      messages: [finalMsg],
      markUnread: false,
      forceUnread: false,
      warnings: []
    };
  }

  if (action.startsWith('sg:rule:')) {
    const postbackKey = action.slice('sg:rule:'.length).trim();
    if (!postbackKey || !db?.lineAutoReplyRule?.findFirst) return { matched: false };
    const rule = await db.lineAutoReplyRule.findFirst({
      where: { trigger_type: 'postback', postback_key: postbackKey, is_active: true },
      orderBy: [{ priority: 'asc' }, { id: 'asc' }]
    });
    if (!rule) return { matched: false };

    const built = await buildReplyMessagesFromRule(rule, {
      db,
      globalSetting: resolvedGlobal,
      user,
      conv,
      httpsOrigin
    });
    return {
      matched: true,
      source: 'postback_rule',
      postback_action: action,
      rule,
      messages: built.messages,
      markUnread: Boolean(rule.mark_unread),
      forceUnread: false,
      warnings: built.warnings
    };
  }

  return { matched: false };
}

/**
 * Resolve free-reply auto-reply response for webhook events or admin simulation.
 */
export async function resolveAutoReplyForEvent({
  db = prisma,
  eventType = 'message',
  text = '',
  postbackData = '',
  lineUserId = '',
  user = null,
  conv = null,
  globalSetting = null,
  httpsOrigin = null,
  now = new Date()
} = {}) {
  if (eventType === 'postback') {
    const cleanData = String(postbackData || '').trim();
    if (!cleanData) return { matched: false };
    const builtinRes = await handleBuiltinPostback(cleanData, {
      db,
      lineUserId,
      user,
      conv,
      globalSetting,
      httpsOrigin,
      now
    });
    if (builtinRes?.matched) return builtinRes;

    // Fallback: match postback rule directly by raw postback_key
    if (db?.lineAutoReplyRule?.findFirst) {
      const rule = await db.lineAutoReplyRule.findFirst({
        where: { trigger_type: 'postback', postback_key: cleanData, is_active: true },
        orderBy: [{ priority: 'asc' }, { id: 'asc' }]
      });
      if (rule) {
        const built = await buildReplyMessagesFromRule(rule, {
          db,
          globalSetting,
          user,
          conv,
          httpsOrigin
        });
        return {
          matched: true,
          source: 'postback_rule',
          postback_action: cleanData,
          rule,
          messages: built.messages,
          markUnread: Boolean(rule.mark_unread),
          forceUnread: false,
          warnings: built.warnings
        };
      }
    }
    return { matched: false };
  }

  if (eventType === 'follow') {
    const rule = await db.lineAutoReplyRule.findFirst({
      where: { trigger_type: 'follow', is_active: true },
      orderBy: [{ priority: 'asc' }, { id: 'asc' }]
    });
    if (!rule) return { matched: false };
    const built = await buildReplyMessagesFromRule(rule, {
      db,
      globalSetting,
      user,
      conv,
      httpsOrigin
    });
    return {
      matched: true,
      source: 'follow_rule',
      postback_action: null,
      rule,
      messages: built.messages,
      markUnread: Boolean(rule.mark_unread),
      forceUnread: false,
      warnings: built.warnings
    };
  }

  if (eventType === 'message') {
    const rules = await db.lineAutoReplyRule.findMany({
      where: { trigger_type: 'keyword', is_active: true },
      orderBy: [{ priority: 'asc' }, { id: 'asc' }]
    });
    const matchedRule = matchKeywordRule(text, rules);
    if (!matchedRule) return { matched: false };
    const built = await buildReplyMessagesFromRule(matchedRule, {
      db,
      globalSetting,
      user,
      conv,
      httpsOrigin
    });
    return {
      matched: true,
      source: 'keyword_rule',
      postback_action: null,
      rule: matchedRule,
      messages: built.messages,
      markUnread: Boolean(matchedRule.mark_unread),
      forceUnread: false,
      warnings: built.warnings
    };
  }

  return { matched: false };
}

/**
 * Default 6 Shiguang Studio preset auto-reply rules (idempotently imported by rule name).
 */
export function getDefaultAutoReplySeeds() {
  return [
    {
      name: '加入好友迎賓主選單',
      trigger_type: 'follow',
      keywords: [],
      match_mode: 'contains',
      postback_key: null,
      priority: 10,
      is_active: true,
      mark_unread: false,
      bubbles_json: [
        {
          type: 'flex',
          title: '歡迎來到拾光製所',
          subtitle: '{{name}} 您好！很高興與您相見',
          tag_text: '加入好友迎賓',
          body_text: '店內備有基礎拼豆板、豐富拼豆牆與可加租智能板。點選下方功能按鈕即可立即查詢今日價目、預約空位或看半自助進場指南。',
          info_rows: [
            { label: '營業時間', value: '{{store_hours}}' },
            { label: '門市地址', value: '{{store_address}}' }
          ],
          buttons: [
            { type: 'uri', label: '立即線上預約', uri: '{{booking_url}}' },
            { type: 'postback', label: '今日價目與營業', data: 'sg:today_info', displayText: '今日價目與營業' },
            { type: 'postback', label: '半自助日怎麼玩', data: 'sg:self_guide', displayText: '半自助日說明' },
            { type: 'postback', label: '查詢我的預約', data: 'sg:my_bookings', displayText: '查詢我的預約' }
          ]
        }
      ],
      quick_replies_json: [
        { type: 'postback', label: '今日價目', data: 'sg:today_info', displayText: '今日價目' },
        { type: 'postback', label: '門市位置', data: 'sg:location', displayText: '門市位置' },
        { type: 'postback', label: '半自助說明', data: 'sg:self_guide', displayText: '半自助說明' },
        { type: 'postback', label: '聯絡真人店員', data: 'sg:handoff', displayText: '聯絡真人店員' }
      ]
    },
    {
      name: '價目與營業時間查詢',
      trigger_type: 'keyword',
      keywords: ['價格', '價目', '收費', '多少錢', '營業'],
      match_mode: 'contains',
      postback_key: null,
      priority: 20,
      is_active: true,
      mark_unread: false,
      bubbles_json: [
        {
          type: 'flex',
          title: '營業時間與即時價目查詢',
          subtitle: '平日／假日／半自助日依現場排班與促銷檔期即時更新',
          tag_text: '價目查詢',
          body_text: '費用皆含基礎傳統拼豆板與拼豆牆豆子無限使用，亦可加租智能板體驗發光底板創作。點下方按鈕可即時查看今日實際費率！',
          info_rows: [
            { label: '營業時間', value: '{{store_hours}}' },
            { label: '線上預約', value: '即時顯示今日與各日標準售價' }
          ],
          buttons: [
            { type: 'postback', label: '點我查今日實際價目', data: 'sg:today_info', displayText: '查詢今日價目' },
            { type: 'uri', label: '前往線上預約選位', uri: '{{booking_url}}' }
          ]
        }
      ],
      quick_replies_json: [
        { type: 'postback', label: '今日價目', data: 'sg:today_info', displayText: '今日價目' },
        { type: 'postback', label: '半自助說明', data: 'sg:self_guide', displayText: '半自助說明' },
        { type: 'postback', label: '聯絡真人店員', data: 'sg:handoff', displayText: '聯絡真人店員' }
      ]
    },
    {
      name: '半自助日怎麼玩',
      trigger_type: 'keyword',
      keywords: ['半自助', '自助', '報到', '進場'],
      match_mode: 'contains',
      postback_key: null,
      priority: 30,
      is_active: true,
      mark_unread: false,
      bubbles_json: [
        {
          type: 'flex',
          title: '半自助日預約與掃碼進場指南',
          subtitle: '僅限已經會玩拼豆的朋友參加',
          tag_text: '半自助說明',
          body_text: '半自助時段無店員現場教學。對帳完成後，當天至門口報到機掃描進場 QR 或輸入預約手機號碼即可自助開門進場；作品完成後請連同底板放至燙豆區，並於手機完成燙法或存版上傳。',
          info_rows: [
            { label: '動線指引', value: '含入口、拼豆牆、燙豆區與智能板說明' }
          ],
          buttons: [
            { type: 'postback', label: '讀取最新半自助規則', data: 'sg:self_guide', displayText: '半自助說明' },
            { type: 'uri', label: '打開圖文進店指南', uri: '{{guide_url}}' }
          ]
        }
      ],
      quick_replies_json: [
        { type: 'postback', label: '查詢我的預約', data: 'sg:my_bookings', displayText: '查詢我的預約' },
        { type: 'postback', label: '門市位置', data: 'sg:location', displayText: '門市位置' }
      ]
    },
    {
      name: '門市地址與交通',
      trigger_type: 'keyword',
      keywords: ['地址', '在哪', '位置', '交通', '停車'],
      match_mode: 'contains',
      postback_key: null,
      priority: 40,
      is_active: true,
      mark_unread: false,
      bubbles_json: [
        {
          type: 'location',
          title: '拾光製所門市位置',
          address: '',
          latitude: null,
          longitude: null
        },
        {
          type: 'text',
          text: '門市地址：{{store_address}}\n營業時間：{{store_hours}}\n門市電話：{{store_phone}}\n若有找不到入口或停車疑問，點下方按鈕可由店員為您指引！'
        }
      ],
      quick_replies_json: [
        { type: 'uri', label: '立即線上預約', uri: '{{booking_url}}' },
        { type: 'postback', label: '聯絡真人店員', data: 'sg:handoff', displayText: '聯絡真人店員' }
      ]
    },
    {
      name: '查詢我的預約',
      trigger_type: 'keyword',
      keywords: ['預約', '查詢', '我的預約', '條碼'],
      match_mode: 'contains',
      postback_key: null,
      priority: 50,
      is_active: true,
      mark_unread: false,
      bubbles_json: [
        {
          type: 'flex',
          title: '即時查詢我的預約與進場條碼',
          subtitle: '可查近期已確認場次與半自助進場憑證',
          tag_text: '預約查詢',
          body_text: '點擊「即時查詢我的預約」即可直接拉取您綁定帳號的近期預約與進場條碼；若欲新增或更改預約，請前往預約系統。',
          buttons: [
            { type: 'postback', label: '即時查詢我的預約', data: 'sg:my_bookings', displayText: '查詢我的預約' },
            { type: 'uri', label: '打開我的預約頁', uri: '{{history_url}}' },
            { type: 'uri', label: '新增線上預約', uri: '{{booking_url}}' }
          ]
        }
      ],
      quick_replies_json: null
    },
    {
      name: '聯絡真人店員',
      trigger_type: 'keyword',
      keywords: ['真人', '店員', '客服', '人工'],
      match_mode: 'contains',
      postback_key: null,
      priority: 60,
      is_active: true,
      mark_unread: true,
      bubbles_json: [
        {
          type: 'text',
          text: '已為您通知門市店員，請直接在此輸入您的問題或預約需求，店員看到後會盡快回覆您！'
        }
      ],
      quick_replies_json: null
    }
  ];
}
