import React, { useState } from 'react';
import { Palette, ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import {
  DEFAULT_CARD_THEME,
  CARD_THEME_PRESETS,
  CARD_COLOR_FIELDS_META,
  HEX_COLOR_RE
} from './LineFlexPreview';

export default function CardStyleOverrideEditor({
  value = null,
  globalTheme = null,
  disabled = false,
  testIdPrefix = 'card-style',
  onChange
}) {
  const [open, setOpen] = useState(false);
  const override = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const hasOverrides = Object.keys(override).some((k) => override[k] !== undefined && override[k] !== null && override[k] !== '');

  const baseTheme = { ...DEFAULT_CARD_THEME, ...(globalTheme || {}) };

  const updateField = (key, nextVal) => {
    const next = { ...override };
    if (nextVal === undefined || nextVal === null || nextVal === '') {
      delete next[key];
    } else {
      next[key] = nextVal;
    }
    onChange(Object.keys(next).length > 0 ? next : null);
  };

  const applyPreset = (presetTheme) => {
    onChange({ ...presetTheme });
  };

  return (
    <div className="rounded-xl border border-[#E5DDD4] bg-white overflow-hidden">
      <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 bg-[#FAF7F2]">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          data-testid={`${testIdPrefix}-toggle`}
          className="text-xs font-semibold text-[#5C493D] inline-flex items-center gap-1.5 hover:text-[#3E332B]"
        >
          <Palette className="w-3.5 h-3.5 text-[#8B5B43]" />
          <span>單卡配色與尺寸微調</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
              hasOverrides
                ? 'bg-[#EFE7DE] text-[#8B5B43]'
                : 'bg-white border border-[#E5DDD4] text-[#7D7066]'
            }`}
          >
            {hasOverrides ? '已自訂覆寫' : '沿用全站預設'}
          </span>
          {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>

        {hasOverrides && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange(null)}
            data-testid={`${testIdPrefix}-clear`}
            className="text-[11px] text-[#8B5B43] hover:underline inline-flex items-center gap-1 disabled:opacity-50"
          >
            <RotateCcw className="w-3 h-3" />
            <span>清除覆寫</span>
          </button>
        )}
      </div>

      {open && (
        <div className="p-3 border-t border-[#EFE7DE] space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {CARD_THEME_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                disabled={disabled}
                onClick={() => applyPreset(preset.theme)}
                data-testid={`${testIdPrefix}-preset-${preset.id}`}
                className="px-2.5 py-1 rounded-lg border border-[#DCD2C7] bg-[#FDFBF7] hover:bg-[#F7F1E8] text-[11px] font-semibold text-[#3E332B] inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <span
                  className="w-3 h-3 rounded-full border border-black/15"
                  style={{ backgroundColor: preset.theme.header_bg }}
                />
                <span>{preset.name}</span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-[#5C493D] mb-1">品牌頂標覆寫</label>
              <input
                type="text"
                maxLength={40}
                disabled={disabled}
                value={override.brand_text || ''}
                onChange={(e) => updateField('brand_text', e.target.value)}
                placeholder={baseTheme.brand_text}
                className="w-full px-2.5 py-1 text-xs rounded border border-[#DCD2C7] bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#5C493D] mb-1">卡片寬度</label>
              <select
                disabled={disabled}
                value={override.bubble_size || ''}
                onChange={(e) => updateField('bubble_size', e.target.value)}
                className="w-full px-2.5 py-1 text-xs rounded border border-[#DCD2C7] bg-white"
              >
                <option value="">沿用全站（{baseTheme.bubble_size}）</option>
                <option value="kilo">精巧（kilo）</option>
                <option value="mega">標準（mega）</option>
                <option value="giga">寬幅（giga）</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#5C493D] mb-1">按鈕高度</label>
              <select
                disabled={disabled}
                value={override.button_height || ''}
                onChange={(e) => updateField('button_height', e.target.value)}
                className="w-full px-2.5 py-1 text-xs rounded border border-[#DCD2C7] bg-white"
              >
                <option value="">沿用全站（{baseTheme.button_height}）</option>
                <option value="sm">精簡（sm）</option>
                <option value="md">標準高（md）</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {CARD_COLOR_FIELDS_META.map((meta) => {
              const rawVal = override[meta.key] || '';
              const pickerVal = HEX_COLOR_RE.test(rawVal) ? rawVal : baseTheme[meta.key];
              return (
                <div
                  key={meta.key}
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded border border-[#EFE7DE] bg-[#FDFBF7]"
                >
                  <span className="text-[11px] text-[#5C493D] truncate">{meta.label}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <input
                      type="color"
                      disabled={disabled}
                      value={pickerVal}
                      onChange={(e) => updateField(meta.key, e.target.value.toUpperCase())}
                      className="w-6 h-6 rounded border border-[#DCD2C7] bg-white cursor-pointer p-0.5"
                    />
                    <input
                      type="text"
                      maxLength={7}
                      disabled={disabled}
                      value={rawVal}
                      placeholder={baseTheme[meta.key]}
                      onChange={(e) => updateField(meta.key, e.target.value)}
                      data-testid={`${testIdPrefix}-color-${meta.key}`}
                      className="w-[72px] px-1.5 py-0.5 text-[11px] font-mono rounded border border-[#DCD2C7] bg-white"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
