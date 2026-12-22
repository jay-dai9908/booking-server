import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ZoomIn } from 'lucide-react';
import {
  CAROUSEL_SLOT_KEYS,
  PIXDOTDOT_GUIDE_STEPS,
  SELF_GUIDE_SLOT_MAP,
  resolveSelfGuideAssetUrl
} from '../../../utils/customer/selfGuideDefaults';
import SelfGuideLightbox from './SelfGuideLightbox';

function SlotIllustrationSvg({ slotKey }) {
  switch (slotKey) {
    case 'IMG-01':
      return (
        <svg viewBox="0 0 120 84" className="w-[124px] h-[84px]" aria-hidden="true">
          <rect x="18" y="16" width="84" height="52" rx="6" fill="#FFFFFF" stroke="#7D4226" strokeWidth="2" />
          <line x1="18" y1="36" x2="102" y2="36" stroke="#DFDDD7" strokeWidth="1.5" />
          <rect x="26" y="22" width="18" height="9" rx="2" fill="#D96352" />
          <rect x="50" y="22" width="18" height="9" rx="2" fill="#1C4223" />
          <circle cx="38" cy="52" r="9" fill="#F6EFEA" stroke="#7D4226" strokeWidth="1.5" />
          <rect x="64" y="43" width="28" height="16" rx="3" fill="#F6EFEA" stroke="#7D4226" strokeWidth="1.5" />
        </svg>
      );
    case 'IMG-02':
      return (
        <svg viewBox="0 0 120 84" className="w-[124px] h-[84px]" aria-hidden="true">
          <rect x="16" y="12" width="88" height="60" rx="6" fill="#FFFFFF" stroke="#7D4226" strokeWidth="2" />
          <rect x="24" y="20" width="14" height="12" rx="2" fill="#D96352" />
          <rect x="42" y="20" width="14" height="12" rx="2" fill="#C9963B" />
          <rect x="60" y="20" width="14" height="12" rx="2" fill="#285230" />
          <rect x="78" y="20" width="14" height="12" rx="2" fill="#467294" />
          <rect x="24" y="38" width="14" height="12" rx="2" fill="#C7658A" />
          <rect x="42" y="38" width="14" height="12" rx="2" fill="#8C67B5" />
          <rect x="60" y="38" width="14" height="12" rx="2" fill="#C45240" />
          <rect x="78" y="38" width="14" height="12" rx="2" fill="#5D875F" />
          <text x="60" y="63" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#5D2E18">拼豆牆對格歸位</text>
        </svg>
      );
    case 'IMG-03':
      return (
        <svg viewBox="0 0 120 84" className="w-[124px] h-[84px]" aria-hidden="true">
          <rect x="24" y="14" width="72" height="48" rx="6" fill="#211F1D" stroke="#7D4226" strokeWidth="2" />
          <rect x="30" y="20" width="60" height="36" rx="3" fill="#FDF4E0" />
          <circle cx="46" cy="38" r="5" fill="#D96352" />
          <circle cx="60" cy="38" r="5" fill="#285230" />
          <circle cx="74" cy="38" r="5" fill="#467294" />
          <text x="60" y="74" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#5D2E18">智能板留置桌面</text>
        </svg>
      );
    case 'IMG-04':
      return (
        <svg viewBox="0 0 120 84" className="w-[124px] h-[84px]" aria-hidden="true">
          <rect x="16" y="16" width="88" height="52" rx="8" fill="#FFFFFF" stroke="#7D4226" strokeWidth="2" />
          <rect x="26" y="25" width="42" height="34" rx="4" fill="#EAF2EC" stroke="#1C4223" strokeWidth="1.8" />
          <circle cx="47" cy="42" r="9" fill="#D96352" />
          <rect x="76" y="29" width="20" height="26" rx="4" fill="#6B3F09" />
          <text x="86" y="46" textAnchor="middle" fontSize="10" fontWeight="800" fill="#FFFFFF">A1</text>
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 120 84" className="w-[124px] h-[84px]" aria-hidden="true">
          <rect x="24" y="12" width="44" height="60" rx="4" fill="#FFFFFF" stroke="#7D4226" strokeWidth="2" />
          <rect x="78" y="28" width="20" height="28" rx="4" fill="#FFFFFF" stroke="#7D4226" strokeWidth="2" />
          <circle cx="88" cy="42" r="6" fill="#1C4223" />
          <text x="46" y="45" textAnchor="middle" fontSize="9" fontWeight="800" fill="#5D2E18">大門</text>
        </svg>
      );
  }
}

export default function SelfGuidePhotoCarousel({
  assets = {},
  smartBoardGuideEnabled = true,
  hiddenSlots = [],
  title = '店內實景看圖照著做'
}) {
  const trackRef = useRef(null);
  const prevBtnRef = useRef(null);
  const nextBtnRef = useRef(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [lightboxItem, setLightboxItem] = useState(null);

  const hiddenSet = new Set(Array.isArray(hiddenSlots) ? hiddenSlots : []);
  const visibleKeys = CAROUSEL_SLOT_KEYS.filter((k) => !hiddenSet.has(k));
  const total = visibleKeys.length;

  useEffect(() => {
    if (total > 0 && activeIdx >= total) {
      setActiveIdx(total - 1);
    }
  }, [activeIdx, total]);

  const getSlideWidth = useCallback(() => {
    const track = trackRef.current;
    if (!track) return 0;
    const first = track.firstElementChild;
    return first ? first.getBoundingClientRect().width + 12 : track.clientWidth;
  }, []);

  const syncSlideState = useCallback((nextIdx, announce) => {
    const clamped = Math.max(0, Math.min(total - 1, nextIdx));
    setActiveIdx(clamped);
    if (announce) {
      setStatusText(`目前顯示第 ${clamped + 1} 張，共 ${total} 張`);
    }
  }, [total]);

  const goTo = useCallback((targetIdx, sourceDir = null) => {
    const clamped = Math.max(0, Math.min(total - 1, targetIdx));
    const track = trackRef.current;
    if (track) {
      const w = getSlideWidth();
      track.scrollTo({ left: clamped * w });
    }
    syncSlideState(clamped, true);

    if (sourceDir === 'prev' && clamped === 0) {
      requestAnimationFrame(() => nextBtnRef.current?.focus());
    } else if (sourceDir === 'next' && clamped === total - 1) {
      requestAnimationFrame(() => prevBtnRef.current?.focus());
    }
  }, [getSlideWidth, syncSlideState, total]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return undefined;
    let debounceTimer = null;

    const handleSettled = () => {
      const w = getSlideWidth();
      if (w <= 0) return;
      const idx = Math.round(track.scrollLeft / w);
      syncSlideState(idx, true);
    };

    if ('onscrollend' in window) {
      track.addEventListener('scrollend', handleSettled);
      return () => track.removeEventListener('scrollend', handleSettled);
    }

    const onScroll = () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(handleSettled, 120);
    };
    track.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearTimeout(debounceTimer);
      track.removeEventListener('scroll', onScroll);
    };
  }, [getSlideWidth, syncSlideState]);

  if (total === 0) {
    return null;
  }

  return (
    <section
      aria-roledescription="carousel"
      aria-label={title}
      data-testid="self-guide-carousel"
      className="min-w-0 max-w-full"
    >
      <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
        <h2 className="m-0 text-[16px] font-bold text-[#1C1A18]">{title}</h2>
        <div className="inline-flex items-center gap-1.5">
          <button
            ref={prevBtnRef}
            type="button"
            disabled={activeIdx === 0}
            onClick={() => goTo(activeIdx - 1, 'prev')}
            aria-label="上一張實景圖"
            className="min-w-[36px] min-h-[36px] rounded-full border border-[#C8C4BC] bg-white text-[#1C1A18] inline-flex items-center justify-center hover:bg-[#F6EFEA] hover:border-[#7D4226] disabled:opacity-35 disabled:cursor-not-allowed transition"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            ref={nextBtnRef}
            type="button"
            disabled={activeIdx === total - 1}
            onClick={() => goTo(activeIdx + 1, 'next')}
            aria-label="下一張實景圖"
            className="min-w-[36px] min-h-[36px] rounded-full border border-[#C8C4BC] bg-white text-[#1C1A18] inline-flex items-center justify-center hover:bg-[#F6EFEA] hover:border-[#7D4226] disabled:opacity-35 disabled:cursor-not-allowed transition"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        ref={trackRef}
        tabIndex={0}
        role="group"
        aria-label="實景步驟圖片"
        className="sg-carousel-track"
      >
        {visibleKeys.map((slotKey, idx) => {
          const spec = SELF_GUIDE_SLOT_MAP[slotKey];
          const uploadedUrl = resolveSelfGuideAssetUrl(assets?.[slotKey]);
          return (
            <div
              key={slotKey}
              role="group"
              aria-roledescription="slide"
              aria-label={`${idx + 1} / ${total}`}
              data-testid={`self-guide-slide-${slotKey}`}
              className="sg-carousel-slide grid gap-2.5 content-start"
            >
              <div className="flex items-center justify-between gap-2 min-w-0">
                <strong className="text-[14px] font-bold text-[#1C1A18] truncate">
                  {spec.shortTitle}
                </strong>
                <span className="font-num text-[12px] font-bold text-[#524D48] shrink-0">
                  {idx + 1} / {total}
                </span>
              </div>

              {uploadedUrl ? (
                <button
                  type="button"
                  onClick={() =>
                    setLightboxItem({
                      title: spec.shortTitle,
                      imageUrl: uploadedUrl,
                      imageAlt: spec.title,
                      caption: spec.customerCaption
                    })
                  }
                  aria-label={`放大檢視 ${spec.shortTitle}`}
                  className="relative aspect-square w-full rounded-[10px] overflow-hidden border border-[#DFDDD7] bg-[#211F1D] block p-0 group"
                >
                  <img
                    src={uploadedUrl}
                    alt={spec.title}
                    loading="lazy"
                    className="w-full h-full object-cover block"
                  />
                  <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-[8px] border border-[#C8C4BC] bg-white/95 px-2.5 py-1 text-[11.5px] font-bold text-[#1C1A18]">
                    <ZoomIn className="w-3.5 h-3.5" />
                    <span>放大看圖</span>
                  </span>
                </button>
              ) : (
                <div className="aspect-square w-full rounded-[10px] border border-[#DFDDD7] bg-[#F6EFEA] px-4 py-3 grid place-items-center text-center">
                  <div className="grid justify-items-center gap-1.5">
                    <SlotIllustrationSvg slotKey={slotKey} />
                    <div className="text-[13px] font-bold text-[#5D2E18]">
                      {spec.title}
                    </div>
                  </div>
                </div>
              )}

              <p className="m-0 text-[13px] text-[#524D48] leading-relaxed">
                {spec.customerCaption}
              </p>

              {slotKey === 'IMG-03' && smartBoardGuideEnabled !== false && (
                <details
                  data-testid="pixdotdot-guide-details"
                  className="sg-row-details mt-1 border-t border-[#DFDDD7]"
                >
                  <summary className="py-2.5 flex items-center gap-1.5 text-[13.5px] font-bold text-[#1C1A18] hover:text-[#7D4226]">
                    <ChevronRight className="w-4 h-4 text-[#7D4226] sg-chevron shrink-0" />
                    <span>展開「PixDotDot」智能板與 App 完整使用說明</span>
                  </summary>
                  <div className="pb-2 pl-5 grid gap-2.5 text-[13px] text-[#524D48] leading-relaxed">
                    {PIXDOTDOT_GUIDE_STEPS.map((sec, sIdx) => (
                      <div
                        key={sec.num}
                        className={sIdx > 0 ? 'pt-2.5 border-t border-[#DFDDD7]' : ''}
                      >
                        <div className="font-bold text-[#1C1A18] mb-1">{sec.title}</div>
                        <ul className="m-0 pl-4 list-disc grid gap-1">
                          {sec.items.map((item, itemIdx) => (
                            <li key={itemIdx}>
                              {typeof item === 'string' ? (
                                item
                              ) : (
                                <>
                                  {item.text}
                                  {item.strongRed && (
                                    <strong className="text-[#842316]">{item.strongRed}</strong>
                                  )}
                                  {item.strong && (
                                    <strong className="text-[#1C1A18]">{item.strong}</strong>
                                  )}
                                  {item.after}
                                </>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>
          );
        })}
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {statusText}
      </p>

      <nav className="flex items-center justify-center gap-1 mt-2.5" aria-label="選擇實景步驟圖片">
        {visibleKeys.map((slotKey, idx) => {
          const isCurrent = idx === activeIdx;
          return (
            <button
              key={slotKey}
              type="button"
              aria-label={`切換至第 ${idx + 1} 張實景圖`}
              aria-current={isCurrent ? 'true' : undefined}
              onClick={() => goTo(idx)}
              className="min-w-[28px] min-h-[28px] p-1 grid place-items-center bg-transparent border-0"
            >
              <span
                className={`block h-2 rounded-full transition-all ${
                  isCurrent ? 'w-6 bg-[#7D4226]' : 'w-2 bg-[#C8C4BC]'
                }`}
              />
            </button>
          );
        })}
      </nav>

      <SelfGuideLightbox
        open={Boolean(lightboxItem)}
        title={lightboxItem?.title || ''}
        imageUrl={lightboxItem?.imageUrl || ''}
        imageAlt={lightboxItem?.imageAlt || ''}
        caption={lightboxItem?.caption || ''}
        onClose={() => setLightboxItem(null)}
      />
    </section>
  );
}
