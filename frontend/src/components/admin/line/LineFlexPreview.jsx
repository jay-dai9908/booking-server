import React from 'react';
import { ExternalLink } from 'lucide-react';

function renderPreviewVars(templateStr, vars = {}) {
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

export default function LineFlexPreview({
  tagText = '',
  title = '',
  subtitle = '',
  bodyText = '',
  buttonLabel = '',
  heroPreviewUrl = null,
  sampleVars = {},
  sampleRows = null,
  category = ''
}) {
  const resolvedTag = renderPreviewVars(tagText, sampleVars);
  const resolvedTitle = renderPreviewVars(title, sampleVars);
  const resolvedSubtitle = renderPreviewVars(subtitle, sampleVars);
  const resolvedBody = renderPreviewVars(bodyText, sampleVars);
  const resolvedButton = renderPreviewVars(buttonLabel, sampleVars);

  const isCancel = category === 'cancel' || String(resolvedTag).includes('取消') || String(resolvedTag).includes('異常');
  const tagBg = isCancel ? '#FDECEC' : '#EFE7DE';
  const tagColor = isCancel ? '#B91C1C' : '#8B5B43';

  const defaultRows = sampleRows || [
    { label: '日期時段', value: `${sampleVars.date || '2026/12/25'} ${sampleVars.time_range || '14:00-17:00'}` },
    { label: '預約編號', value: sampleVars.booking_ref || 'BK-TEST-0001' }
  ];

  return (
    <div
      className="rounded-xl p-4 bg-[#8EA8C3] border border-[#7994B0]"
      data-testid="line-flex-preview"
    >
      <div className="text-[11px] text-white/90 font-medium mb-2">
        LINE Flex 氣泡即時預覽（示意）
      </div>
      <div className="bg-white rounded-2xl shadow-sm overflow-hidden max-w-[300px] border border-[#E5DDD4]">
        {heroPreviewUrl && (
          <div className="w-full h-36 bg-[#F3ECE4] overflow-hidden border-b border-[#E5DDD4]">
            <img
              src={heroPreviewUrl}
              alt="主視覺預覽"
              className="w-full h-full object-cover"
            />
          </div>
        )}
        <div className="p-4 space-y-2.5">
          {resolvedTag && (
            <span
              className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold"
              style={{ backgroundColor: tagBg, color: tagColor }}
            >
              {resolvedTag}
            </span>
          )}
          <div className="text-[16px] font-bold text-[#3E332B] leading-snug break-words">
            {resolvedTitle || '（未填寫主標題）'}
          </div>
          {resolvedSubtitle && (
            <div className="text-[12px] text-[#7D7066] leading-relaxed break-words">
              {resolvedSubtitle}
            </div>
          )}

          {defaultRows.length > 0 && (
            <div className="pt-2 border-t border-[#EFE7DE] space-y-1.5 text-[12px]">
              {defaultRows.map((row) => (
                <div key={row.label} className="flex items-start justify-between gap-2">
                  <span className="text-[#8E8075] shrink-0">{row.label}</span>
                  <span className="text-[#3E332B] font-medium text-right break-all">
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
          )}

          {resolvedBody && (
            <div className="pt-2 border-t border-[#EFE7DE] text-[12px] text-[#4E4239] whitespace-pre-wrap leading-relaxed break-words">
              {resolvedBody}
            </div>
          )}

          {resolvedButton && (
            <div className="pt-2">
              <div className="w-full py-2 px-3 rounded-lg bg-[#8B5B43] text-white text-[13px] font-semibold text-center flex items-center justify-center gap-1.5">
                <span className="truncate">{resolvedButton}</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-85" />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
