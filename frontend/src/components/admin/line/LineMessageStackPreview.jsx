import React from 'react';
import { MapPin, Image as ImageIcon, Smile } from 'lucide-react';
import LineFlexPreview, { renderPreviewVars } from './LineFlexPreview';

export default function LineMessageStackPreview({
  bubbles = [],
  quickReplies = [],
  assets = [],
  globalTheme = null,
  sampleVars = {},
  headerLabel = 'LINE 聊天室 1:1 即時預覽',
  testId = 'line-message-stack-preview',
  emptyText = '尚未加入任何訊息氣泡'
}) {
  const assetMap = new Map((assets || []).map((a) => [Number(a.id), a]));
  const safeBubbles = Array.isArray(bubbles) ? bubbles.slice(0, 5) : [];
  const safeQuickReplies = Array.isArray(quickReplies) ? quickReplies.slice(0, 13) : [];

  return (
    <div
      data-testid={testId}
      className="rounded-xl p-4 bg-[#8EA8C3] border border-[#7994B0] space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold text-white/95">{headerLabel}</span>
        <span
          data-testid="line-stack-bubble-count"
          className="px-2 py-0.5 rounded-full bg-black/25 text-white text-[10px] font-bold"
        >
          {safeBubbles.length} / 5 氣泡
        </span>
      </div>

      {safeBubbles.length === 0 ? (
        <div className="rounded-xl bg-white/85 px-3 py-5 text-center text-xs text-[#7D7066]">
          {emptyText}
        </div>
      ) : (
        <div className="space-y-2.5">
          {safeBubbles.map((b, idx) => {
            if (!b) return null;

            if (b.type === 'text') {
              const txt = renderPreviewVars(b.text || '', sampleVars);
              return (
                <div
                  key={idx}
                  data-testid={`line-stack-bubble-${idx}-text`}
                  className="bg-white rounded-2xl px-3.5 py-2.5 text-xs text-[#2B221B] whitespace-pre-wrap break-words max-w-[300px] shadow-sm leading-relaxed"
                >
                  {txt || '（未填寫文字內容）'}
                </div>
              );
            }

            if (b.type === 'image') {
              const asset = b.asset_id ? assetMap.get(Number(b.asset_id)) : null;
              const imgSrc = b.preview_url || b.dataUrl || asset?.preview_url || null;
              return (
                <div
                  key={idx}
                  data-testid={`line-stack-bubble-${idx}-image`}
                  className="rounded-2xl overflow-hidden bg-white max-w-[240px] border border-black/10 shadow-sm"
                >
                  {imgSrc ? (
                    <img
                      src={imgSrc}
                      alt={asset?.title || b.title || '圖片氣泡'}
                      className="w-full max-h-48 object-cover"
                    />
                  ) : (
                    <div className="p-4 text-[11px] text-[#7D7066] flex items-center gap-1.5">
                      <ImageIcon className="w-4 h-4" />
                      <span>尚未選擇素材圖片</span>
                    </div>
                  )}
                </div>
              );
            }

            if (b.type === 'flex') {
              const heroAsset = b.hero_asset_id ? assetMap.get(Number(b.hero_asset_id)) : null;
              const heroUrl = b.heroPreviewUrl || heroAsset?.preview_url || null;
              const sampleRows =
                b.sampleRows !== undefined
                  ? b.sampleRows
                  : Array.isArray(b.info_rows)
                    ? b.info_rows.filter((r) => r && r.label && r.value)
                    : [];

              return (
                <div key={idx} data-testid={`line-stack-bubble-${idx}-flex`}>
                  <LineFlexPreview
                    embedded
                    tagText={b.tag_text || b.tagText || ''}
                    title={b.title || ''}
                    subtitle={b.subtitle || ''}
                    bodyText={b.body_text || b.bodyText || ''}
                    buttonLabel={b.button_label || b.buttonLabel || ''}
                    buttons={Array.isArray(b.buttons) ? b.buttons : null}
                    heroPreviewUrl={heroUrl}
                    sampleVars={sampleVars}
                    sampleRows={sampleRows}
                    theme={globalTheme}
                    styleOverride={b.style || b.styleOverride || null}
                  />
                </div>
              );
            }

            if (b.type === 'location') {
              const locTitle = renderPreviewVars(b.title || '拾光製所門市位置', sampleVars);
              const locAddr = renderPreviewVars(
                b.address || sampleVars.store_address || '尚未設定門市地址',
                sampleVars
              );
              return (
                <div
                  key={idx}
                  data-testid={`line-stack-bubble-${idx}-location`}
                  className="bg-white rounded-2xl overflow-hidden max-w-[270px] border border-black/10 shadow-sm"
                >
                  <div className="h-16 bg-[#E6EFE9] flex items-center justify-center text-[#3B5E4C] gap-1.5 text-xs font-semibold">
                    <MapPin className="w-4 h-4" />
                    <span>LINE 地圖位置卡片</span>
                  </div>
                  <div className="p-3 space-y-0.5 text-xs text-[#3E332B]">
                    <div className="font-bold">{locTitle}</div>
                    <div className="text-[11px] text-[#7D7066] break-words">{locAddr}</div>
                  </div>
                </div>
              );
            }

            if (b.type === 'sticker') {
              return (
                <div
                  key={idx}
                  data-testid={`line-stack-bubble-${idx}-sticker`}
                  className="inline-flex items-center gap-1.5 bg-white/95 rounded-2xl px-3 py-2 text-xs text-[#5C493D] border border-black/10 shadow-sm"
                >
                  <Smile className="w-4 h-4 text-[#8B5B43]" />
                  <span>貼圖 #{b.packageId || '?'}/{b.stickerId || '?'}</span>
                </div>
              );
            }

            return null;
          })}
        </div>
      )}

      {safeQuickReplies.length > 0 && (
        <div className="pt-2 border-t border-white/25 flex gap-1.5 overflow-x-auto pb-0.5">
          {safeQuickReplies.map((qr, qi) => (
            <span
              key={qi}
              className="px-2.5 py-1 rounded-full bg-white text-[#3E332B] text-[11px] font-semibold shadow-sm border border-[#E5DDD4] whitespace-nowrap shrink-0"
            >
              {qr.label || '選項'}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
