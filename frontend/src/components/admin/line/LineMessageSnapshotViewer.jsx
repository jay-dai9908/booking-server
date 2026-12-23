import React, { useState, useMemo } from 'react';
import { Eye, ExternalLink, Copy, Check, X, Image as ImageIcon } from 'lucide-react';
import LineMessageStackPreview from './LineMessageStackPreview';
import { safeHttpUrl } from '@shared/safeUrl.js';
import { copyTextReliable } from '../../../utils/customer/clipboard';

function extractActionsFromBubble(b, prefix, result) {
  if (!b || typeof b !== 'object') return;
  if (b.type === 'flex' && Array.isArray(b.buttons)) {
    b.buttons.forEach((btn, bIdx) => {
      if (!btn || !btn.label) return;
      result.push({
        key: `${prefix}-btn-${bIdx}`,
        label: btn.label,
        type: btn.type || 'uri',
        target: btn.uri || btn.url || btn.data || btn.text || ''
      });
    });
  } else if (b.type === 'flex_carousel' && Array.isArray(b.bubbles)) {
    b.bubbles.forEach((sub, sIdx) => {
      extractActionsFromBubble(sub, `${prefix}-c-${sIdx}`, result);
    });
  }
}

function extractImagesFromBubble(b, prefix, result) {
  if (!b || typeof b !== 'object') return;
  if (b.type === 'image') {
    const url = b.preview_url || b.original_url || b.dataUrl || '';
    if (url) {
      result.push({ key: `${prefix}-img`, url, label: b.title || '圖片氣泡' });
    }
  } else if (b.type === 'flex') {
    const url = b.heroPreviewUrl || b.hero_url || '';
    if (url) {
      result.push({ key: `${prefix}-hero`, url, label: b.title ? `${b.title} 封面圖` : '卡片封面圖' });
    }
  } else if (b.type === 'flex_carousel' && Array.isArray(b.bubbles)) {
    b.bubbles.forEach((sub, sIdx) => {
      extractImagesFromBubble(sub, `${prefix}-c-${sIdx}`, result);
    });
  }
}

export default function LineMessageSnapshotViewer({
  log,
  globalTheme = null,
  assets = [],
  mode = 'inbox',
  onOpenLightbox = null
}) {
  const [inspectOpen, setInspectOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');
  const [localZoomImage, setLocalZoomImage] = useState(null);

  const summary = log?.payload_summary_json && typeof log.payload_summary_json === 'object'
    ? log.payload_summary_json
    : null;
  const bubbles = useMemo(
    () => (Array.isArray(summary?.bubbles) ? summary.bubbles : []),
    [summary?.bubbles]
  );
  const quickReplies = useMemo(
    () => (Array.isArray(summary?.quick_replies) ? summary.quick_replies : []),
    [summary?.quick_replies]
  );

  const { actionItems, imageItems } = useMemo(() => {
    const actions = [];
    const images = [];
    bubbles.forEach((b, idx) => {
      extractActionsFromBubble(b, `b-${idx}`, actions);
      extractImagesFromBubble(b, `b-${idx}`, images);
    });
    quickReplies.forEach((qr, qi) => {
      if (!qr || !qr.label) return;
      actions.push({
        key: `qr-${qi}`,
        label: `Quick Reply：${qr.label}`,
        type: qr.type || 'message',
        target: qr.uri || qr.data || qr.text || ''
      });
    });
    return { actionItems: actions, imageItems: images };
  }, [bubbles, quickReplies]);

  if (bubbles.length === 0) {
    return null;
  }

  const handleCopy = async (key, text) => {
    const res = await copyTextReliable(text);
    if (res.ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 2000);
    }
  };

  const handleImageZoom = (url, label) => {
    if (onOpenLightbox) {
      onOpenLightbox(url, label);
    } else {
      setLocalZoomImage({ url, label });
    }
  };

  const actionTypeBadge = (type) => {
    if (type === 'postback') return 'Postback';
    if (type === 'message') return '文字訊息';
    return '連結 URI';
  };

  return (
    <div className="mt-1.5 space-y-2 min-w-0 max-w-full">
      <LineMessageStackPreview
        testId={mode === 'logs' ? `line-log-snapshot-${log.id}` : `line-inbox-snapshot-${log.id}`}
        headerLabel={mode === 'logs' ? '實際發送內容 1:1 還原預覽' : '已發送 LINE 訊息還原'}
        bubbles={bubbles}
        quickReplies={quickReplies}
        assets={assets}
        globalTheme={globalTheme}
        compact={mode === 'inbox'}
        onImageClick={handleImageZoom}
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setInspectOpen(true)}
          data-testid={`line-snapshot-inspect-${log.id}`}
          className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg border inline-flex items-center gap-1 transition-colors ${
            mode === 'inbox'
              ? 'bg-white/95 text-[#3E332B] border-[#DCD2C7] hover:bg-[#FAF7F2]'
              : 'bg-[#FDFBF7] text-[#5C493D] border-[#DCD2C7] hover:bg-[#F7F1E8]'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          <span>
            檢視大圖與按鈕連結{actionItems.length > 0 ? `（${actionItems.length}）` : ''}
          </span>
        </button>
      </div>

      {inspectOpen && (
        <div
          data-testid="line-snapshot-modal"
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-3 sm:p-4 text-[#3E332B]"
          onClick={() => setInspectOpen(false)}
        >
          <div
            className="bg-white rounded-2xl border border-[#E5DDD4] shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[#EFE7DE] bg-[#FDFBF7] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#3E332B] truncate">
                  {log.title || summary?.flex_title || 'LINE 訊息完整檢視'}
                </h3>
                {log.booking_ref && (
                  <div className="text-[11px] font-mono text-[#7D7066]">單號：{log.booking_ref}</div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setInspectOpen(false)}
                data-testid="line-snapshot-modal-close"
                className="p-1.5 rounded-lg text-[#7D7066] hover:bg-[#EFE7DE] hover:text-[#3E332B]"
                aria-label="關閉檢視"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4">
              <LineMessageStackPreview
                testId={`line-snapshot-modal-preview-${log.id}`}
                headerLabel="LINE 聊天室 1:1 放大預覽"
                bubbles={bubbles}
                quickReplies={quickReplies}
                assets={assets}
                globalTheme={globalTheme}
                onImageClick={handleImageZoom}
              />

              {imageItems.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-[#5C493D] flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>附帶圖片／封面大圖（點擊可放大）</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {imageItems.map((img) => (
                      <button
                        key={img.key}
                        type="button"
                        onClick={() => handleImageZoom(img.url, img.label)}
                        className="rounded-xl border border-[#E5DDD4] bg-[#FDFBF7] p-2 text-left hover:border-[#8B5B43]"
                      >
                        <img
                          src={img.url}
                          alt={img.label}
                          className="w-full max-h-48 object-contain rounded-lg bg-white"
                        />
                        <div className="mt-1.5 text-[11px] font-medium text-[#5C493D] truncate">
                          {img.label}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="text-xs font-bold text-[#5C493D]">
                  按鈕與跳轉連結核對（共 {actionItems.length} 項）
                </div>
                {actionItems.length === 0 ? (
                  <div className="rounded-xl border border-[#EFE7DE] bg-[#FDFBF7] px-3 py-2.5 text-xs text-[#7D7066]">
                    此則訊息未包含互動按鈕或連結。
                  </div>
                ) : (
                  <div className="space-y-2">
                    {actionItems.map((act) => {
                      const validHref = act.type === 'uri' ? safeHttpUrl(act.target) : null;
                      const isCopied = copiedKey === act.key;
                      return (
                        <div
                          key={act.key}
                          data-testid={`line-snapshot-action-${act.key}`}
                          className="rounded-xl border border-[#E5DDD4] bg-[#FDFBF7] p-3 space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-bold text-[#3E332B]">{act.label}</span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#EFE7DE] text-[#5C493D] font-semibold">
                                {actionTypeBadge(act.type)}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {act.target && (
                                <button
                                  type="button"
                                  onClick={() => handleCopy(act.key, act.target)}
                                  data-testid={`line-snapshot-copy-${act.key}`}
                                  className="px-2 py-1 text-[11px] font-semibold rounded-lg border border-[#DCD2C7] bg-white text-[#5C493D] hover:bg-[#F7F1E8] inline-flex items-center gap-1"
                                >
                                  {isCopied ? <Check className="w-3 h-3 text-[#085E2B]" /> : <Copy className="w-3 h-3" />}
                                  <span>{isCopied ? '已複製' : '複製連結'}</span>
                                </button>
                              )}
                              {validHref && (
                                <a
                                  href={validHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2 py-1 text-[11px] font-semibold rounded-lg bg-[#8B5B43] text-white hover:bg-[#744A35] inline-flex items-center gap-1"
                                >
                                  <span>開啟</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          </div>
                          <div className="text-[11px] font-mono text-[#6D5D52] break-all bg-white rounded-lg border border-[#EFE7DE] px-2.5 py-1.5">
                            {act.target || '—'}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {localZoomImage && (
        <div
          className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4"
          onClick={() => setLocalZoomImage(null)}
        >
          <div
            className="relative max-w-3xl max-h-[90vh] bg-white rounded-2xl p-2 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLocalZoomImage(null)}
              className="absolute top-3 right-3 p-1.5 rounded-full bg-black/60 text-white hover:bg-black/80"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={localZoomImage.url}
              alt={localZoomImage.label || '大圖預覽'}
              className="max-h-[82vh] w-auto object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}
