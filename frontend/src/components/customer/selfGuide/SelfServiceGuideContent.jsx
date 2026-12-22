import React, { useState } from 'react';
import { MapPin, MessageCircle, Smartphone, ZoomIn } from 'lucide-react';
import FloorGuideMap from '../../common/FloorGuideMap';
import SelfGuidePhotoCarousel from './SelfGuidePhotoCarousel';
import StorePracticalAccordion from './StorePracticalAccordion';
import SelfGuideLightbox from './SelfGuideLightbox';
import { safeHttpUrl } from '../../../../../shared/safeUrl.js';
import { resolveSelfServiceRuleTexts } from '../../../../../shared/selfService.js';
import {
  CAROUSEL_SLOT_KEYS,
  DEFAULT_GUIDE_CONFIG,
  SELF_GUIDE_SLOT_MAP,
  buildEmptyPublicSelfGuide,
  resolveSelfGuideAssetUrl
} from '../../../utils/customer/selfGuideDefaults';

export default function SelfServiceGuideContent({
  guideData,
  floorMapData = null,
  loading = false,
  isSheet = false,
  showPublicBanner = false,
  dayRuleSummary = null
}) {
  const [lightboxItem, setLightboxItem] = useState(null);

  const data = guideData || buildEmptyPublicSelfGuide();
  const guideConfig = { ...DEFAULT_GUIDE_CONFIG, ...(data?.guide_config || {}) };
  const hiddenSlots = Array.isArray(guideConfig.hidden_slots) ? guideConfig.hidden_slots : [];
  const hiddenSlotSet = new Set(hiddenSlots);
  const hasVisibleCarouselSlots = CAROUSEL_SLOT_KEYS.some((k) => !hiddenSlotSet.has(k));
  const assets = data?.assets || {};
  const store = data?.store || {};
  const kioskScannerUrl = resolveSelfGuideAssetUrl(assets['IMG-06']);
  const kioskSpec = SELF_GUIDE_SLOT_MAP['IMG-06'];
  const lineUrl = safeHttpUrl(store.line_url, '');
  const mapUrl = safeHttpUrl(store.map_url, '');
  const effectiveRuleConfig = loading && dayRuleSummary?.ruleConfig ? dayRuleSummary.ruleConfig : guideConfig;
  const resolvedRules = dayRuleSummary
    ? resolveSelfServiceRuleTexts({
        ruleConfig: effectiveRuleConfig,
        ironText: dayRuleSummary.ironText,
        earlyMinutes: dayRuleSummary.earlyMinutes ?? 30,
        deadlineHour: dayRuleSummary.deadlineHour ?? 12,
        cashOpen: Boolean(dayRuleSummary.cashOpen),
        showPaymentLine: dayRuleSummary.showPaymentLine !== false
      })
    : null;

  return (
    <>
      <div className="grid gap-3 text-[#1C1A18] min-w-0 max-w-full">
        {showPublicBanner && (
          <div className="rounded-[14px] border border-[#C9963B] bg-[#FDF4E0] px-4 py-3 text-[#6B3F09]">
            <div className="text-[14.5px] font-bold mb-0.5">
              這是免登入的公開指南頁（同行友人也能直接看）
            </div>
            <div className="text-[13px] leading-relaxed">
              本頁不包含任何個人預約資料、座位編號或動態 QR，只提供同行友人「怎麼開門進來」與店內自助流程。
            </div>
          </div>
        )}

        {dayRuleSummary && resolvedRules && (
          <section
            aria-label="本日半自助重點"
            className="rounded-[12px] border border-[#C9963B] bg-[#FDF4E0] px-3.5 py-2.5 text-[#1C1A18] grid gap-1 min-w-0"
          >
            <div className="text-[13.5px] font-bold text-[#6B3F09]">本日半自助重點</div>
            <ul className="m-0 pl-4 list-disc grid gap-0.5 text-[12.5px] leading-relaxed text-[#524D48]">
              <li>{resolvedRules.audienceText}（{resolvedRules.teachingText}）</li>
              <li>{resolvedRules.entryRuleText}</li>
              <li>{resolvedRules.ironRuleText}</li>
              {dayRuleSummary.showPaymentLine !== false && (
                <li>{resolvedRules.paymentRuleText}</li>
              )}
            </ul>
          </section>
        )}

        {loading && (
          <div className="rounded-[14px] border border-[#DFDDD7] bg-white p-4 text-center text-[13px] text-[#524D48] animate-pulse">
            載入最新門市進店指南中...
          </div>
        )}

        <div
          className={
            isSheet
              ? 'grid gap-3 min-w-0'
              : 'grid grid-cols-1 lg:grid-cols-2 gap-3 items-start min-w-0'
          }
        >
          {/* 門口開門指引 + 店內空間平面圖 */}
          <div className="grid gap-3 min-w-0">
            <section
              aria-label="抵達門口開門方式"
              className="rounded-[14px] border border-[#DFDDD7] bg-white p-4 grid gap-3 min-w-0"
            >
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-[#7D4226] shrink-0" />
                <h2 className="m-0 text-[17px] font-bold text-[#1C1A18]">抵達門口怎麼開門？</h2>
              </div>

              <div className="rounded-[10px] bg-[#F6EFEA] px-3.5 py-2.5 text-[13.5px] font-bold text-[#5D2E18] leading-relaxed">
                請在門口報到機點「輸入手機」→ 輸入【預約人的手機號碼】即可開門！
              </div>

              <ul className="m-0 pl-4 list-disc grid gap-1.5 text-[13px] text-[#524D48] leading-relaxed">
                <li>
                  動態 QR 每 5 分鐘更新一次，
                  <strong className="text-[#1C1A18]">請勿請朋友傳 QR 截圖</strong>
                  （截圖會掃不開）。
                </li>
                <li>若預約人已經在店內，點進手機「我的預約」也能查看到座位號。</li>
              </ul>

              {kioskScannerUrl && !hiddenSlotSet.has('IMG-06') && (
                <div className="pt-2 border-t border-[#DFDDD7] grid gap-2">
                  <div className="text-[13px] font-bold text-[#1C1A18]">報到機掃碼口與螢幕位置</div>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxItem({
                        title: kioskSpec.shortTitle,
                        imageUrl: kioskScannerUrl,
                        imageAlt: kioskSpec.title,
                        caption: kioskSpec.customerCaption
                      })
                    }
                    aria-label="放大檢視門口報到機位置"
                    className="relative aspect-square w-full rounded-[10px] overflow-hidden border border-[#DFDDD7] bg-[#211F1D] block p-0"
                  >
                    <img
                      src={kioskScannerUrl}
                      alt={kioskSpec.title}
                      loading="lazy"
                      className="w-full h-full object-cover block"
                    />
                    <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-[8px] border border-[#C8C4BC] bg-white/95 px-2.5 py-1 text-[11.5px] font-bold text-[#1C1A18]">
                      <ZoomIn className="w-3.5 h-3.5" />
                      <span>放大看圖</span>
                    </span>
                  </button>
                </div>
              )}
            </section>

            {floorMapData && (
              <section
                aria-label="店內空間位置導覽"
                data-testid="public-guide-floor-map"
                className="rounded-[14px] border border-[#DFDDD7] bg-white p-4 grid gap-2 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h2 className="m-0 text-[16px] font-bold text-[#1C1A18]">店內空間位置導覽</h2>
                  <span className="text-[12px] text-[#524D48]">從入口進來先看拼豆牆與燙豆區</span>
                </div>
                <div className="rounded-[10px] bg-[#F7F7F5] p-2 overflow-hidden flex items-center justify-center">
                  <FloorGuideMap floor={floorMapData} seatCodes={[]} />
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[#524D48] pt-1 border-t border-[#DFDDD7]">
                  <span className="inline-flex items-center gap-1.5">
                    <i className="w-2.5 h-2.5 rounded-full bg-[#7D4226] inline-block" />
                    入口
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <i className="w-2.5 h-2.5 rounded-full bg-[#C8C4BC] inline-block" />
                    座位
                  </span>
                </div>
              </section>
            )}
          </div>

          {/* 5 步實景輪播（含 PixDotDot）、實用小抄（含 5F 路線圖）、門市聯絡 */}
          <div className="rounded-[14px] border border-[#DFDDD7] bg-white divide-y divide-[#DFDDD7] overflow-hidden min-w-0">
            {hasVisibleCarouselSlots && (
              <div className="p-4 min-w-0">
                <SelfGuidePhotoCarousel
                  assets={assets}
                  smartBoardGuideEnabled={guideConfig.smart_board_guide_enabled}
                  hiddenSlots={hiddenSlots}
                  title="進門後 5 個重點實景圖"
                />
              </div>
            )}

            <div className="p-4 min-w-0">
              <StorePracticalAccordion
                guideConfig={guideConfig}
                assets={assets}
                ironText={dayRuleSummary?.ironText || ''}
              />
            </div>

            <div className="p-4 grid gap-3 min-w-0" data-testid="public-guide-store-info">
              <h2 className="m-0 text-[16px] font-bold text-[#1C1A18]">門市資訊與即時聯繫</h2>
              <div className="grid gap-1 text-[13px] text-[#524D48]">
                {store.address && (
                  <div>
                    <strong className="text-[#1C1A18]">地址：</strong>
                    <span>{store.address}</span>
                  </div>
                )}
                {store.hours_text && (
                  <div>
                    <strong className="text-[#1C1A18]">營業時間：</strong>
                    <span>{store.hours_text}</span>
                  </div>
                )}
                {store.phone && (
                  <div>
                    <strong className="text-[#1C1A18]">電話：</strong>
                    <a href={`tel:${store.phone.replace(/[^0-9+]/g, '')}`} className="font-num font-bold text-[#5D2E18] underline">
                      {store.phone}
                    </a>
                  </div>
                )}
              </div>

              {(lineUrl || mapUrl) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {lineUrl && (
                    <a
                      href={lineUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] rounded-[10px] bg-[#085E2B] hover:bg-[#054921] text-white text-[13.5px] font-bold px-3 py-2 inline-flex items-center justify-center gap-1.5 no-underline"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" />
                      <span>官方 LINE 聯絡</span>
                    </a>
                  )}
                  {mapUrl && (
                    <a
                      href={mapUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] rounded-[10px] border border-[#C8C4BC] bg-white hover:bg-[#F6EFEA] hover:border-[#7D4226] text-[#5D2E18] text-[13.5px] font-bold px-3 py-2 inline-flex items-center justify-center gap-1.5 no-underline"
                    >
                      <MapPin className="w-4 h-4 shrink-0" />
                      <span>開啟地圖路線</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <SelfGuideLightbox
        open={Boolean(lightboxItem)}
        title={lightboxItem?.title || ''}
        imageUrl={lightboxItem?.imageUrl || ''}
        imageAlt={lightboxItem?.imageAlt || ''}
        caption={lightboxItem?.caption || ''}
        onClose={() => setLightboxItem(null)}
      />
    </>
  );
}
