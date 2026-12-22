import React, { useState } from 'react';
import {
  DEFAULT_GUIDE_CONFIG,
  EXT_5F_SLOT_KEYS,
  SELF_GUIDE_SLOT_MAP,
  resolveSelfGuideAssetUrl
} from '../../../utils/customer/selfGuideDefaults';
import SelfGuideLightbox from './SelfGuideLightbox';

export default function External5fGuideSection({
  assets = {},
  foodRule = DEFAULT_GUIDE_CONFIG.food_rule,
  hiddenSlots = []
}) {
  const [lightboxItem, setLightboxItem] = useState(null);
  const resolvedFoodRule =
    typeof foodRule === 'string' && foodRule.trim()
      ? foodRule.trim()
      : DEFAULT_GUIDE_CONFIG.food_rule;
  const hiddenSet = new Set(Array.isArray(hiddenSlots) ? hiddenSlots : []);
  const visibleExtKeys = EXT_5F_SLOT_KEYS.filter((k) => !hiddenSet.has(k));

  return (
    <div className="grid gap-2.5 text-[13px] text-[#524D48] leading-relaxed min-w-0 max-w-full">
      <div className="font-bold text-[#842316]">
        提醒：洗手間與垃圾桶位於門市外的 5F 公共區域！外出前請務必攜帶手機（或記住預約人手機號碼），回店時需在門口報到機掃碼或輸手機開門。
      </div>

      <div className="rounded-[10px] bg-[#F7F7F5] p-2 overflow-hidden">
        <svg
          viewBox="0 0 360 280"
          role="img"
          aria-label="5樓門市外洗手間與垃圾桶實景路線圖"
          data-testid="external-5f-map"
          className="block w-full h-auto"
        >
          <rect x="6" y="6" width="348" height="268" rx="12" fill="#FFFFFF" stroke="#DFDDD7" strokeWidth="1.5" />

          {/* Left Side: White-tiled Public Corridor */}
          <rect x="14" y="16" width="110" height="248" rx="6" fill="#F6F6F3" stroke="#DFDDD7" strokeWidth="1.2" />
          <text x="104" y="34" textAnchor="middle" fontSize="10" fontWeight="800" fill="#524D48">白色走廊</text>

          {/* Neighbor frosted unit (upper) */}
          <rect x="18" y="42" width="58" height="114" rx="4" fill="#FFFFFF" stroke="#C8C4BC" strokeDasharray="3 2" />
          <text x="47" y="102" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#524D48">鄰近空間</text>

          {/* Studio 505 (Highlighted Origin) */}
          <rect x="18" y="166" width="58" height="90" rx="5" fill="#FCEEEB" stroke="#7D4226" strokeWidth="2.4" />
          <text x="47" y="205" textAnchor="middle" fontSize="13.5" fontWeight="900" fill="#7D4226">505</text>
          <text x="47" y="223" textAnchor="middle" fontSize="10.5" fontWeight="800" fill="#5D2E18">拾光製所</text>
          <rect x="74" y="196" width="7" height="24" rx="2" fill="#7D4226" />

          {/* Corridor Bench */}
          <rect x="112" y="178" width="9" height="32" rx="2" fill="#DFDDD7" stroke="#C8C4BC" />

          {/* Right Side: Dark-tiled Elevator Lobby */}
          <rect x="130" y="96" width="214" height="168" rx="8" fill="#E8E7E3" stroke="#C8C4BC" strokeWidth="1.5" />
          <text x="236" y="176" textAnchor="middle" fontSize="11.5" fontWeight="800" fill="#524D48">深色地磚電梯廳</text>

          {/* Automatic Sliding Glass Door */}
          <rect x="122" y="114" width="12" height="54" rx="3" fill="#FFFFFF" stroke="#7D4226" strokeWidth="2" />
          <text x="128" y="108" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#7D4226">玻璃門</text>

          {/* Back Window */}
          <rect x="336" y="120" width="8" height="120" rx="2" fill="#D5E3F0" stroke="#526D85" />
          <text x="326" y="182" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#2A5685" writingMode="tb">底端大窗</text>

          {/* EXIT 1 & Women's WC */}
          <rect x="148" y="85" width="44" height="18" rx="4" fill="#EAF2EC" stroke="#1C4223" strokeWidth="1.6" />
          <text x="170" y="97.5" textAnchor="middle" fontSize="9" fontWeight="900" fill="#1C4223">EXIT 1</text>
          <rect x="136" y="14" width="70" height="44" rx="6" fill="#FCEEEB" stroke="#842316" strokeWidth="2" />
          <text x="171" y="34" textAnchor="middle" fontSize="11.5" fontWeight="900" fill="#842316">女 WC</text>
          <text x="171" y="49" textAnchor="middle" fontSize="9" fontWeight="700" fill="#842316">直走到底</text>

          {/* Elevators */}
          <rect x="200" y="102" width="38" height="24" rx="4" fill="#FDF4E0" stroke="#C9963B" strokeWidth="1.6" />
          <text x="219" y="118" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#6B3F09">電梯</text>
          <rect x="242" y="102" width="38" height="24" rx="4" fill="#FDF4E0" stroke="#C9963B" strokeWidth="1.6" />
          <text x="261" y="118" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#6B3F09">電梯</text>
          <rect x="200" y="232" width="38" height="24" rx="4" fill="#FDF4E0" stroke="#C9963B" strokeWidth="1.6" />
          <text x="219" y="248" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#6B3F09">電梯</text>
          <rect x="242" y="232" width="38" height="24" rx="4" fill="#FDF4E0" stroke="#C9963B" strokeWidth="1.6" />
          <text x="261" y="248" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#6B3F09">電梯</text>

          {/* EXIT 2 & Trash + Men's WC */}
          <rect x="286" y="85" width="44" height="18" rx="4" fill="#EAF2EC" stroke="#1C4223" strokeWidth="1.6" />
          <text x="308" y="97.5" textAnchor="middle" fontSize="9" fontWeight="900" fill="#1C4223">EXIT 2</text>
          <rect x="274" y="48" width="70" height="26" rx="5" fill="#EAF2EC" stroke="#1C4223" strokeWidth="1.8" />
          <text x="309" y="65" textAnchor="middle" fontSize="10.5" fontWeight="900" fill="#1C4223">垃圾桶區</text>
          <rect x="274" y="14" width="70" height="28" rx="6" fill="#EBF2FA" stroke="#2A5685" strokeWidth="2" />
          <text x="309" y="32" textAnchor="middle" fontSize="11.5" fontWeight="900" fill="#2A5685">男 WC</text>

          {/* Walk Routes */}
          <path d="M81 208 H94 V141 H170" fill="none" stroke="#7D4226" strokeWidth="2.2" strokeDasharray="4 3" />
          <path d="M170 141 V58" fill="none" stroke="#842316" strokeWidth="2.2" strokeDasharray="4 3" />
          <path d="M170 141 H308 V42" fill="none" stroke="#2A5685" strokeWidth="2.2" strokeDasharray="4 3" />
        </svg>
      </div>

      <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-[12px] text-[#524D48]">
        <span className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-full bg-[#7D4226] inline-block" />505 拾光製所</span>
        <span className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-full bg-[#C9963B] inline-block" />電梯廳</span>
        <span className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-full bg-[#842316] inline-block" />第 1 扇門：女 WC</span>
        <span className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-full bg-[#1C4223] inline-block" />第 2 扇門：垃圾桶</span>
        <span className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-full bg-[#2A5685] inline-block" />第 2 扇門底：男 WC</span>
      </div>

      <div className="grid gap-1 text-[13px]">
        <div>• <strong className="text-[#1C1A18]">路線 1｜進電梯廳：</strong>走出「505 拾光製所」大門<strong>左轉</strong>走幾步 → 從右手邊<strong>透明自動玻璃門</strong>進入深色地磚電梯廳。</div>
        <div>• <strong className="text-[#1C1A18]">路線 2｜女洗手間：</strong>進玻璃門後，左手邊（盆栽與黑立牌旁）<strong>第 1 個綠色 EXIT 門</strong>進入直走到底。</div>
        <div>• <strong className="text-[#1C1A18]">路線 3｜垃圾桶 & 男洗手間：</strong>沿電梯廳直走經過 2 座黃色電梯，靠近大窗前的左手邊<strong>第 2 個綠色 EXIT 門</strong>進入 → 右手邊一排即為<strong>垃圾桶（含分類）</strong>，直走到底為<strong>男洗手間</strong>。</div>
        <div>• <strong className="text-[#1C1A18]">飲食規定：</strong>{resolvedFoodRule}</div>
      </div>

      {visibleExtKeys.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5 pt-1" data-testid="external-5f-photo-grid">
          {visibleExtKeys.map((slotKey, idx) => {
            const spec = SELF_GUIDE_SLOT_MAP[slotKey];
            const src = resolveSelfGuideAssetUrl(assets?.[slotKey]) || spec.defaultAsset;
            const spanFull = visibleExtKeys.length === 1 || (visibleExtKeys.length === 3 && idx === 0);
            return (
              <button
                key={slotKey}
                type="button"
                data-testid={`ext-5f-photo-${slotKey}`}
                aria-label={`放大檢視 ${spec.title}`}
                onClick={() =>
                  setLightboxItem({
                    title: spec.title,
                    imageUrl: src,
                    imageAlt: spec.title,
                    caption: spec.customerCaption
                  })
                }
                className={`${spanFull ? 'col-span-2' : ''} p-0 border-0 bg-transparent text-left grid gap-1.5 group`}
              >
                <img
                  src={src}
                  alt={spec.title}
                  loading="lazy"
                  className="w-full aspect-square object-cover rounded-[8px] border border-[#DFDDD7] group-hover:border-[#7D4226] bg-[#F7F7F5] block"
                />
                <span className="text-[12px] font-bold text-[#1C1A18] leading-snug">
                  {spec.shortTitle}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <SelfGuideLightbox
        open={Boolean(lightboxItem)}
        title={lightboxItem?.title || ''}
        imageUrl={lightboxItem?.imageUrl || ''}
        imageAlt={lightboxItem?.imageAlt || ''}
        caption={lightboxItem?.caption || ''}
        onClose={() => setLightboxItem(null)}
      />
    </div>
  );
}
