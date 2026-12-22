import React, { useState } from 'react';
import { Clock, Sparkles, ChevronRight, Info } from 'lucide-react';
import Button from './Button.jsx';
import Skeleton from './Skeleton.jsx';
import { formatMoney, formatDateShort } from '../../utils/customer/format.js';
import { DAY_TYPE_LABEL } from '../../utils/customer/pricing.js';
import { taipeiToday } from '../../utils/customer/taipeiTime.js';
import { resolveSyncedPriceTable } from '../../../../shared/selfService.js';

export default function PriceCard({
  variant = 'full', // 'full' | 'compact'
  todayStr: todayStrProp = '',
  todayPricing: todayPricingProp,
  globalSettings,
  activePeriods = [],
  selectedDateStr: selectedDateStrProp = '',
  selectedDayPricing: selectedDayPricingProp,
  onOpenPriceInfo,
  onOpenDetail,
  className = '',
  selectedDate,
  dayPricing,
}) {
  const handleOpenInfo = onOpenPriceInfo || onOpenDetail;
  const todayStr = todayStrProp || selectedDate || '';
  const todayPricing = todayPricingProp || dayPricing;
  const selectedDateStr = selectedDateStrProp || selectedDate || '';
  const selectedDayPricing = selectedDayPricingProp || dayPricing;

  const [viewOverride, setViewOverride] = useState(null); // 'weekend' | 'weekday' | null

  if (variant === 'compact') {
    const isWeekend = selectedDayPricing?.isWeekend;
    const isSpecial = selectedDayPricing?.dayType === 'special';
    const isSelf = Boolean(selectedDayPricing?.isSelfService);
    const dayLabel = selectedDateStr ? formatDateShort(selectedDateStr) : '';
    const specialLabel = selectedDayPricing?.specialLabel || '';
    const typeLabel = specialLabel || DAY_TYPE_LABEL[selectedDayPricing?.dayType || 'weekday'] || '平日';
    const headerTitle = isSelf
      ? `${dayLabel ? `${dayLabel} · ` : ''}半自助日（${isWeekend ? '假日' : '平日'}）${specialLabel ? ` · ${specialLabel}` : isSpecial ? ' · 特別價' : ''}`
      : `${dayLabel} · ${typeLabel}`;

    const hourly = selectedDayPricing?.hourly ?? globalSettings?.weekday_hourly_price;
    const unlimited = selectedDayPricing?.cap ?? globalSettings?.weekday_unlimited_price;
    const allowUnlimited = selectedDayPricing?.allowUnlimited !== false;
    const allowHourly = selectedDayPricing?.allowHourly !== false;

    return (
      <div
        className={`flex flex-col w-full min-w-0 max-w-full overflow-hidden rounded-[18px] border border-sg-line bg-sg-paper shadow-sg-card ${className}`}
      >
        <div
          className={`flex items-center justify-between gap-2 min-w-0 px-[14px] py-[9px] ${
            isWeekend || isSpecial ? 'bg-sg-peach-soft' : 'bg-sg-brown-soft'
          }`}
        >
          <span
            className={`min-w-0 flex-1 break-words leading-snug text-[12.5px] font-bold ${
              isWeekend || isSpecial ? 'text-sg-peach-ink' : 'text-sg-brown'
            }`}
          >
            {headerTitle}
          </span>
          {handleOpenInfo && (
            <button
              type="button"
              onClick={handleOpenInfo}
              aria-label="價格說明"
              className="-mr-2 h-11 w-11 shrink-0 grid place-items-center rounded-full text-sg-muted hover:text-sg-ink transition active:scale-[0.98]"
            >
              <Info className="w-4 h-4" strokeWidth={2} />
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 min-w-0">
          {/* 計時 */}
          <div className="grid gap-px min-w-0 px-[14px] py-3">
            <span className="flex items-center gap-1 text-[12px] font-bold text-sg-muted whitespace-nowrap">
              <Clock className="w-[14px] h-[14px]" strokeWidth={2} />
              計時
            </span>
            <span
              className={`font-num font-extrabold text-[26px] leading-[1.15] mt-[2px] ${
                !allowHourly ? 'text-sg-full' : 'text-sg-brown'
              }`}
            >
              {!allowHourly ? '—' : hourly != null ? formatMoney(hourly) : <Skeleton className="h-7 w-20 inline-block my-1 rounded" />}
            </span>
            <span className="text-[12px] text-sg-muted">
              {!allowHourly ? '半自助日僅開放不限時' : '每小時'}
            </span>
          </div>

          {/* 當日不限時暢玩 */}
          <div className="grid gap-px min-w-0 px-[14px] py-3 border-l border-sg-line">
            <span className="flex items-center gap-1 text-[12px] font-bold text-sg-muted whitespace-nowrap">
              <Sparkles className="w-[14px] h-[14px]" strokeWidth={2} />
              當日不限時暢玩
            </span>
            <span
              className={`font-num font-extrabold text-[26px] leading-[1.15] mt-[2px] ${
                !allowUnlimited ? 'text-sg-full' : 'text-sg-brown'
              }`}
            >
              {!allowUnlimited ? '—' : unlimited != null ? formatMoney(unlimited) : <Skeleton className="h-7 w-20 inline-block my-1 rounded" />}
            </span>
            <span className="text-[12px] text-sg-muted">
              {!allowUnlimited ? '這天不開放' : '每人，中途可離場'}
            </span>
          </div>
        </div>
      </div>
    );
  }

  // variant === 'full' (Home page)
  const isTodayWeekend = todayPricing?.isWeekend;
  const isTodaySpecial = todayPricing?.dayType === 'special';
  const isTodaySelf = Boolean(todayPricing?.isSelfService);
  const todayLabel = todayStr ? formatDateShort(todayStr) : '';
  const todaySpecialLabel = todayPricing?.specialLabel || '';
  const todayType = todaySpecialLabel || DAY_TYPE_LABEL[todayPricing?.dayType || 'weekday'] || '平日';

  let titleText = isTodaySelf
    ? `${todayLabel ? `${todayLabel} · ` : ''}半自助日（${isTodayWeekend ? '假日' : '平日'}）${todaySpecialLabel ? ` · ${todaySpecialLabel}` : isTodaySpecial ? ' · 特別價' : ''}`
    : `今天 ${todayLabel} · ${todayType}`;
  let toggleText = isTodayWeekend ? '看平日價格' : '看假日價格';
  let isPinkHeader = isTodayWeekend || isTodaySpecial;

  let hourly = todayPricing?.hourly ?? globalSettings?.weekday_hourly_price;
  let unlimited = todayPricing?.cap ?? globalSettings?.weekday_unlimited_price;
  let allowUnlimited = todayPricing?.allowUnlimited !== false;
  let allowHourly = todayPricing?.allowHourly !== false;

  const g = globalSettings || {};
  const priceTable = resolveSyncedPriceTable({
    globalSetting: g,
    periods: activePeriods,
    refDate: todayStr || taipeiToday()
  });

  if (viewOverride === 'weekend') {
    const hBucket = priceTable.holiday;
    titleText = hBucket.period?.name ? `假日（六、日） · ${hBucket.period.name}` : '假日（六、日）';
    toggleText = '看今天價格';
    isPinkHeader = true;
    hourly = hBucket.hourly;
    unlimited = hBucket.cap;
    allowUnlimited = hBucket.allow_unlimited !== false;
    allowHourly = true;
  } else if (viewOverride === 'weekday') {
    const wBucket = priceTable.weekday;
    titleText = wBucket.period?.name ? `平日（一到五） · ${wBucket.period.name}` : '平日（一到五）';
    toggleText = '看今天價格';
    isPinkHeader = false;
    hourly = wBucket.hourly;
    unlimited = wBucket.cap;
    allowUnlimited = wBucket.allow_unlimited !== false;
    allowHourly = true;
  }

  const hasSelfPricing = priceTable.has_self_section;
  const selfWdCap = priceTable.self_weekday.cap;
  const selfWeCap = priceTable.self_holiday.cap;

  const handleToggle = () => {
    if (viewOverride !== null) {
      setViewOverride(null);
    } else if (isTodayWeekend) {
      setViewOverride('weekday');
    } else {
      setViewOverride('weekend');
    }
  };

  return (
    <div
      className={`flex flex-col w-full min-w-0 max-w-full overflow-hidden rounded-[18px] border border-sg-line bg-sg-paper shadow-sg-card ${className}`}
    >
      <div
        className={`flex items-center justify-between gap-2 min-w-0 px-[14px] py-[9px] ${
          isPinkHeader ? 'bg-sg-peach-soft' : 'bg-sg-brown-soft'
        }`}
      >
        <span
          className={`text-[12.5px] font-bold min-w-0 flex-1 break-words leading-snug ${
            isPinkHeader ? 'text-sg-peach-ink' : 'text-sg-brown'
          }`}
        >
          {titleText}
        </span>
        <Button
          variant="text"
          onClick={handleToggle}
          className="text-[12px] h-8 -mr-1 whitespace-nowrap shrink-0"
        >
          <span>{toggleText}</span>
          <ChevronRight className="w-[14px] h-[14px] -ml-1 shrink-0" strokeWidth={2} />
        </Button>
      </div>

      <div className="grid grid-cols-2 min-w-0">
        {/* 計時 */}
        <div className="grid gap-px min-w-0 px-[14px] py-3">
          <span className="flex items-center gap-1 text-[12px] font-bold text-sg-muted whitespace-nowrap">
            <Clock className="w-[14px] h-[14px]" strokeWidth={2} />
            計時
          </span>
          <span
            className={`font-num font-extrabold text-[26px] leading-[1.15] mt-[2px] ${
              !allowHourly ? 'text-sg-full' : 'text-sg-brown'
            }`}
          >
            {!allowHourly ? '—' : hourly != null ? formatMoney(hourly) : <Skeleton className="h-7 w-20 inline-block my-1 rounded" />}
          </span>
          <span className="text-[12px] text-sg-muted">
            {!allowHourly ? '半自助日僅開放不限時' : '每小時'}
          </span>
        </div>

        {/* 當日不限時暢玩 */}
        <div className="grid gap-px min-w-0 px-[14px] py-3 border-l border-sg-line">
          <span className="flex items-center gap-1 text-[12px] font-bold text-sg-muted whitespace-nowrap">
            <Sparkles className="w-[14px] h-[14px]" strokeWidth={2} />
            當日不限時暢玩
          </span>
          <span
            className={`font-num font-extrabold text-[26px] leading-[1.15] mt-[2px] ${
              !allowUnlimited ? 'text-sg-full' : 'text-sg-brown'
            }`}
          >
            {!allowUnlimited ? '—' : unlimited != null ? formatMoney(unlimited) : <Skeleton className="h-7 w-20 inline-block my-1 rounded" />}
          </span>
          <span className="text-[12px] text-sg-muted">
            {!allowUnlimited ? '這天不開放' : '每人，中途可離場'}
          </span>
        </div>
      </div>

      <div className="min-w-0 text-[12px] text-sg-muted px-[14px] pt-2 pb-[10px] border-t border-dashed border-sg-line grid gap-1">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <span className="min-w-0">每位都附傳統拼豆板、豆子無限使用</span>
          {handleOpenInfo && !hasSelfPricing && (
            <button
              type="button"
              onClick={handleOpenInfo}
              className="text-sg-brown font-bold underline shrink-0"
            >
              價格說明
            </button>
          )}
        </div>
        {hasSelfPricing && (
          <div data-testid="price-card-self-note" className="flex items-center justify-between gap-2 min-w-0 text-[12px]">
            <span className="min-w-0">
              半自助日不限時：平日 {selfWdCap != null ? formatMoney(selfWdCap) : '—'} · 假日 {selfWeCap != null ? formatMoney(selfWeCap) : '—'}
            </span>
            {handleOpenInfo && (
              <button
                type="button"
                onClick={handleOpenInfo}
                className="text-sg-brown font-bold underline shrink-0"
              >
                價格說明
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
