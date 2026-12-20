import React from 'react';
import { ExternalLink } from 'lucide-react';

export const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export const DEFAULT_CARD_THEME = {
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
    theme: { ...DEFAULT_CARD_THEME }
  },
  {
    id: 'cream_oat',
    name: '奶油燕麥',
    theme: {
      ...DEFAULT_CARD_THEME,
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
    theme: {
      ...DEFAULT_CARD_THEME,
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
    theme: {
      ...DEFAULT_CARD_THEME,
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

export const CARD_COLOR_FIELDS_META = [
  { key: 'header_bg', label: 'Header 頂部底色' },
  { key: 'header_text_color', label: '主標題文字色' },
  { key: 'header_brand_color', label: '頂標／右上標籤色' },
  { key: 'subtitle_color', label: '副標題文字色' },
  { key: 'body_bg', label: '卡片內文底色' },
  { key: 'body_text_color', label: '內文文字色' },
  { key: 'info_box_bg', label: '資訊白框底色' },
  { key: 'info_box_border_color', label: '資訊框邊線色' },
  { key: 'primary_btn_color', label: '主要按鈕底色' },
  { key: 'secondary_btn_color', label: '次要按鈕底色' }
];

function applyThemeLayer(target, layer) {
  if (!layer || typeof layer !== 'object' || Array.isArray(layer)) return;
  if (typeof layer.brand_text === 'string' && layer.brand_text.trim()) {
    target.brand_text = layer.brand_text.trim().slice(0, 40);
  }
  for (const meta of CARD_COLOR_FIELDS_META) {
    const raw = layer[meta.key];
    if (typeof raw === 'string' && HEX_COLOR_RE.test(raw.trim())) {
      target[meta.key] = raw.trim().toUpperCase();
    }
  }
  if (['kilo', 'mega', 'giga'].includes(layer.bubble_size)) {
    target.bubble_size = layer.bubble_size;
  }
  if (['sm', 'md'].includes(layer.button_height)) {
    target.button_height = layer.button_height;
  }
}

export function mergePreviewTheme(globalTheme = null, styleOverride = null) {
  const merged = { ...DEFAULT_CARD_THEME };
  applyThemeLayer(merged, globalTheme);
  applyThemeLayer(merged, styleOverride);
  return merged;
}

export function renderPreviewVars(templateStr, vars = {}) {
  const raw = String(templateStr || '');
  if (!raw) return '';
  return raw
    .replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key) => {
      if (vars[key] !== undefined && vars[key] !== null) {
        return String(vars[key]);
      }
      return match;
    })
    .replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) => {
      if (vars[key] !== undefined && vars[key] !== null) {
        return String(vars[key]);
      }
      return match;
    });
}

function getBubbleMaxWidthClass(size) {
  if (size === 'kilo') return 'max-w-[240px]';
  if (size === 'giga') return 'max-w-[340px]';
  return 'max-w-[300px]';
}

export default function LineFlexPreview({
  tagText = '',
  title = '',
  subtitle = '',
  bodyText = '',
  buttonLabel = '',
  buttons = null,
  heroPreviewUrl = null,
  sampleVars = {},
  sampleRows = null,
  theme = null,
  styleOverride = null,
  embedded = false
}) {
  const merged = mergePreviewTheme(theme, styleOverride);
  const resolvedTag = renderPreviewVars(tagText, sampleVars);
  const resolvedTitle = renderPreviewVars(title, sampleVars);
  const resolvedSubtitle = renderPreviewVars(subtitle, sampleVars);
  const resolvedBody = renderPreviewVars(bodyText, sampleVars);
  const resolvedButton = renderPreviewVars(buttonLabel, sampleVars);

  const defaultRows = sampleRows === null
    ? [
        { label: '日期時段', value: `${sampleVars.date || '2026/12/25'} ${sampleVars.time_range || '14:00-17:00'}` },
        { label: '預約編號', value: sampleVars.booking_ref || 'BK-TEST-0001' }
      ]
    : Array.isArray(sampleRows)
      ? sampleRows
      : [];

  const renderedButtons = Array.isArray(buttons) && buttons.length > 0
    ? buttons.slice(0, 4).map((b, idx) => ({
        label: renderPreviewVars(b.label || '按鈕', sampleVars),
        isSecondary: b.style === 'secondary' || (b.style !== 'primary' && idx > 0),
        color: b.color || null
      }))
    : resolvedButton
      ? [{ label: resolvedButton, isSecondary: false, color: null }]
      : [];

  const widthClass = getBubbleMaxWidthClass(merged.bubble_size);
  const btnHeightClass = merged.button_height === 'md' ? 'py-2.5 text-[13px]' : 'py-1.5 text-[12px]';

  const cardNode = (
    <div
      data-testid={embedded ? 'line-flex-card' : 'line-flex-card'}
      className={`rounded-2xl shadow-sm overflow-hidden w-full ${widthClass} border border-black/10`}
    >
      {/* Header matching buildBrandFlexMessage */}
      <div
        data-testid="line-flex-card-header"
        className="p-[18px] space-y-1"
        style={{ backgroundColor: merged.header_bg }}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className="text-[10px] font-bold tracking-wide truncate"
            style={{ color: merged.header_brand_color }}
          >
            {merged.brand_text}
          </span>
          {resolvedTag && (
            <span
              className="text-[10px] font-bold shrink-0 text-right"
              style={{ color: merged.header_brand_color }}
            >
              {resolvedTag}
            </span>
          )}
        </div>
        <div
          className="text-[17px] font-bold leading-snug break-words pt-1"
          style={{ color: merged.header_text_color }}
        >
          {resolvedTitle || '（未填寫主標題）'}
        </div>
        {resolvedSubtitle && (
          <div
            className="text-[12px] leading-relaxed break-words"
            style={{ color: merged.subtitle_color }}
          >
            {resolvedSubtitle}
          </div>
        )}
      </div>

      {/* Hero image (20:13 aspect ratio) */}
      {heroPreviewUrl && (
        <div className="w-full aspect-[20/13] bg-[#F3ECE4] overflow-hidden">
          <img
            src={heroPreviewUrl}
            alt="封面預覽"
            className="w-full h-full object-cover"
          />
        </div>
      )}

      {/* Body */}
      <div
        data-testid="line-flex-card-body"
        className="p-[18px] space-y-3"
        style={{ backgroundColor: merged.body_bg }}
      >
        {resolvedBody && (
          <div
            className="text-[13px] whitespace-pre-wrap leading-relaxed break-words"
            style={{ color: merged.body_text_color }}
          >
            {resolvedBody}
          </div>
        )}

        {defaultRows.length > 0 && (
          <div
            className="rounded-xl p-3.5 space-y-2 text-[12px]"
            style={{
              backgroundColor: merged.info_box_bg,
              border: `1px solid ${merged.info_box_border_color}`
            }}
          >
            {defaultRows.map((row, rIdx) => (
              <div key={`${row.label}-${rIdx}`} className="flex items-start justify-between gap-2">
                <span className="text-[#8C8279] shrink-0">
                  {renderPreviewVars(row.label, sampleVars)}
                </span>
                <span
                  className="font-bold text-right break-words"
                  style={{ color: row.color || merged.body_text_color }}
                >
                  {renderPreviewVars(row.value, sampleVars)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer buttons */}
      {renderedButtons.length > 0 && (
        <div
          className="px-[14px] pb-[14px] space-y-2"
          style={{ backgroundColor: merged.body_bg }}
        >
          {renderedButtons.map((btn, idx) => {
            const bgColor = btn.color || (btn.isSecondary ? merged.secondary_btn_color : merged.primary_btn_color);
            const textColor = btn.isSecondary ? '#3E332B' : '#FFFFFF';
            return (
              <div
                key={idx}
                className={`w-full px-3 rounded-lg font-semibold text-center flex items-center justify-center gap-1.5 ${btnHeightClass}`}
                style={{ backgroundColor: bgColor, color: textColor }}
              >
                <span className="truncate">{btn.label}</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-85" />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  if (embedded) {
    return cardNode;
  }

  return (
    <div
      className="rounded-xl p-4 bg-[#8EA8C3] border border-[#7994B0]"
      data-testid="line-flex-preview"
    >
      <div className="text-[11px] text-white/95 font-semibold mb-2">
        LINE Flex 氣泡 1:1 即時預覽
      </div>
      {cardNode}
    </div>
  );
}
