import prisma from '../../prismaClient.js';

export const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
export const VALID_BUBBLE_SIZES = new Set(['kilo', 'mega', 'giga']);
export const VALID_BUTTON_HEIGHTS = new Set(['sm', 'md']);

export const CARD_COLOR_FIELDS = [
  'header_bg',
  'header_text_color',
  'header_brand_color',
  'subtitle_color',
  'body_bg',
  'body_text_color',
  'info_box_bg',
  'info_box_border_color',
  'primary_btn_color',
  'secondary_btn_color'
];

export const CARD_COLOR_FIELD_LABELS = {
  header_bg: 'Header 頂部底色',
  header_text_color: '主標題文字色',
  header_brand_color: '品牌頂標／右上標籤色',
  subtitle_color: '副標題文字色',
  body_bg: '卡片內文底色',
  body_text_color: '內文文字色',
  info_box_bg: '資訊白框底色',
  info_box_border_color: '資訊框邊線色',
  primary_btn_color: '主要按鈕底色',
  secondary_btn_color: '次要按鈕底色'
};

export const DEFAULT_LINE_CARD_THEME = {
  brand_text: '拾光製所 SHIGUANG STUDIO',
  header_bg: '#8B5B43',
  header_text_color: '#FFFFFF',
  header_brand_color: '#FAF7F2',
  subtitle_color: '#E8DEC8',
  body_bg: '#FAF7F2',
  body_text_color: '#3E332B',
  info_box_bg: '#FFFFFF',
  info_box_border_color: '#E8DEC8',
  primary_btn_color: '#8B5B43',
  secondary_btn_color: '#EFE6DC',
  bubble_size: 'mega',
  button_height: 'sm'
};

export const CARD_THEME_PRESETS = [
  {
    id: 'classic_brown',
    name: '拾光經典暖咖',
    description: '溫潤品牌暖咖配奶油米白，適合一般預約與日常通知。',
    theme: { ...DEFAULT_LINE_CARD_THEME }
  },
  {
    id: 'cream_oat',
    name: '奶油燕麥',
    description: '柔和奶茶燕麥色調，適合溫馨提醒與門市日常指引。',
    theme: {
      ...DEFAULT_LINE_CARD_THEME,
      header_bg: '#A68A6D',
      header_text_color: '#FFFFFF',
      header_brand_color: '#FAF7F2',
      subtitle_color: '#F3ECE2',
      body_bg: '#FDFBF7',
      body_text_color: '#3E332B',
      info_box_bg: '#FFFFFF',
      info_box_border_color: '#E5DDD0',
      primary_btn_color: '#8F7054',
      secondary_btn_color: '#EFE8DD'
    }
  },
  {
    id: 'forest_morandi',
    name: '森林莫蘭迪',
    description: '沉穩森林綠搭配米綠底色，適合半自助進場與確認完成通知。',
    theme: {
      ...DEFAULT_LINE_CARD_THEME,
      header_bg: '#3B5E4C',
      header_text_color: '#FFFFFF',
      header_brand_color: '#E6F4EA',
      subtitle_color: '#CFE3D7',
      body_bg: '#F4F8F5',
      body_text_color: '#1F3329',
      info_box_bg: '#FFFFFF',
      info_box_border_color: '#CFE0D5',
      primary_btn_color: '#2F5241',
      secondary_btn_color: '#E2ECE5'
    }
  },
  {
    id: 'warm_alert',
    name: '暖紅警示',
    description: '醒目磚紅標頭，適合取消通知、匯款期限或對帳異常提醒。',
    theme: {
      ...DEFAULT_LINE_CARD_THEME,
      header_bg: '#A63A2B',
      header_text_color: '#FFFFFF',
      header_brand_color: '#FDECEC',
      subtitle_color: '#F8D4CE',
      body_bg: '#FFF8F6',
      body_text_color: '#3E2723',
      info_box_bg: '#FFFFFF',
      info_box_border_color: '#F0CFC9',
      primary_btn_color: '#A63A2B',
      secondary_btn_color: '#F7E2DE'
    }
  }
];

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

/**
 * Strictly validate a global theme or single-card style override patch.
 * Throws err.status = 422 on invalid hex color / size / height / brand_text.
 */
export function validateCardThemePatch(input, { allowNull = true, fieldName = 'line_card_theme_json' } = {}) {
  if (input === undefined) return undefined;
  if (input === null) {
    if (allowNull) return null;
    const err = new Error('卡片樣式設定不可為 null');
    err.status = 422;
    err.field = fieldName;
    throw err;
  }
  if (!isPlainObject(input)) {
    const err = new Error('卡片樣式設定必須為 JSON 物件');
    err.status = 422;
    err.field = fieldName;
    throw err;
  }

  const clean = {};

  if (input.brand_text !== undefined && input.brand_text !== null) {
    if (typeof input.brand_text !== 'string') {
      const err = new Error('品牌頂標字必須為字串');
      err.status = 422;
      err.field = fieldName;
      throw err;
    }
    const trimmed = input.brand_text.trim();
    if (trimmed.length > 40) {
      const err = new Error('品牌頂標字不可超過 40 字');
      err.status = 422;
      err.field = fieldName;
      throw err;
    }
    if (trimmed) {
      clean.brand_text = trimmed;
    }
  }

  for (const colorKey of CARD_COLOR_FIELDS) {
    const raw = input[colorKey];
    if (raw === undefined || raw === null) continue;
    if (typeof raw !== 'string') {
      const err = new Error(`${CARD_COLOR_FIELD_LABELS[colorKey] || colorKey} 必須為色碼字串（#RRGGBB）`);
      err.status = 422;
      err.field = fieldName;
      throw err;
    }
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (!HEX_COLOR_RE.test(trimmed)) {
      const err = new Error(`${CARD_COLOR_FIELD_LABELS[colorKey] || colorKey} 色碼格式無效，須為 #RRGGBB（例如 #8B5B43）`);
      err.status = 422;
      err.field = fieldName;
      throw err;
    }
    clean[colorKey] = trimmed.toUpperCase();
  }

  if (input.bubble_size !== undefined && input.bubble_size !== null && String(input.bubble_size).trim() !== '') {
    const sz = String(input.bubble_size).trim();
    if (!VALID_BUBBLE_SIZES.has(sz)) {
      const err = new Error('卡片尺寸必須為 kilo、mega 或 giga');
      err.status = 422;
      err.field = fieldName;
      throw err;
    }
    clean.bubble_size = sz;
  }

  if (input.button_height !== undefined && input.button_height !== null && String(input.button_height).trim() !== '') {
    const bh = String(input.button_height).trim();
    if (!VALID_BUTTON_HEIGHTS.has(bh)) {
      const err = new Error('按鈕高度必須為 sm 或 md');
      err.status = 422;
      err.field = fieldName;
      throw err;
    }
    clean.button_height = bh;
  }

  return Object.keys(clean).length > 0 ? clean : null;
}

function applySafeThemeLayer(target, layer) {
  if (!isPlainObject(layer)) return;
  if (typeof layer.brand_text === 'string' && layer.brand_text.trim()) {
    target.brand_text = layer.brand_text.trim().slice(0, 40);
  }
  for (const colorKey of CARD_COLOR_FIELDS) {
    const raw = layer[colorKey];
    if (typeof raw === 'string' && HEX_COLOR_RE.test(raw.trim())) {
      target[colorKey] = raw.trim().toUpperCase();
    }
  }
  if (typeof layer.bubble_size === 'string' && VALID_BUBBLE_SIZES.has(layer.bubble_size.trim())) {
    target.bubble_size = layer.bubble_size.trim();
  }
  if (typeof layer.button_height === 'string' && VALID_BUTTON_HEIGHTS.has(layer.button_height.trim())) {
    target.button_height = layer.button_height.trim();
  }
}

/**
 * Merge DEFAULT_LINE_CARD_THEME -> globalTheme -> cardOverride safely.
 */
export function mergeCardTheme(globalTheme = null, cardOverride = null) {
  const merged = { ...DEFAULT_LINE_CARD_THEME };
  applySafeThemeLayer(merged, globalTheme);
  applySafeThemeLayer(merged, cardOverride);
  return merged;
}

export async function getGlobalLineCardTheme(client = prisma) {
  if (!client?.globalSetting?.findUnique) return null;
  try {
    const gs = await client.globalSetting.findUnique({
      where: { id: 1 },
      select: { line_card_theme_json: true }
    });
    return gs?.line_card_theme_json ?? null;
  } catch {
    return null;
  }
}
