import React, { useState, useEffect } from 'react';
import BottomSheet from '../BottomSheet';
import Button from '../Button';
import Skeleton from '../Skeleton';
import EmptyState from '../EmptyState';
import api from '../../../api/axios';
import { boardDiscountTexts } from '../../../utils/customer/discountText';
import { buildDiscountConfig, shortBoardName } from '../../../utils/customer/pricing';
import { formatMoney, formatDateShort } from '../../../utils/customer/format';
import { taipeiToday } from '../../../utils/customer/taipeiTime';
import { resolveSyncedPriceTable } from '../../../../../shared/selfService.js';

/**
 * PriceInfoSheet (Section 6.11)
 * Explains pricing rules, hourly vs cap, and smart board rental.
 */
export default function PriceInfoSheet({
  isOpen,
  onClose,
  globalSettings,
  dayPricing = null,
  dateStr = '',
  equipmentConfigs = [],
  activePeriods = null,
  publicPeriods = null,
  error = null,
  onReload,
}) {
  const [internalConfigs, setInternalConfigs] = useState([]);
  const [internalPublicPeriods, setInternalPublicPeriods] = useState([]);
  const [internalActivePeriods, setInternalActivePeriods] = useState([]);

  useEffect(() => {
    if (!isOpen || (equipmentConfigs && equipmentConfigs.length > 0)) return;
    api.get(`/equipment/availability${dateStr ? `?date=${dateStr}` : ''}`)
      .then((res) => {
        setInternalConfigs(res.data?.equipments || []);
      })
      .catch(() => {});
  }, [isOpen, equipmentConfigs, dateStr]);

  useEffect(() => {
    if (!isOpen) return;
    if (Array.isArray(activePeriods) && Array.isArray(publicPeriods)) return;
    let active = true;
    api.get('/daily-settings/price-periods/public')
      .then((res) => {
        if (active) {
          setInternalPublicPeriods(Array.isArray(res.data?.periods) ? res.data.periods : []);
          setInternalActivePeriods(
            Array.isArray(res.data?.active_periods)
              ? res.data.active_periods
              : (Array.isArray(res.data?.periods) ? res.data.periods : [])
          );
        }
      })
      .catch(() => {
        if (active) {
          setInternalPublicPeriods([]);
          setInternalActivePeriods([]);
        }
      });
    return () => { active = false; };
  }, [isOpen, activePeriods, publicPeriods]);

  const effectivePublicPeriods = Array.isArray(publicPeriods) ? publicPeriods : internalPublicPeriods;
  const effectiveActivePeriods = Array.isArray(activePeriods) ? activePeriods : internalActivePeriods;
  const effectiveConfigs = (equipmentConfigs && equipmentConfigs.length > 0) ? equipmentConfigs : internalConfigs;

  const g = globalSettings || {};
  const hasPricing = g.weekday_hourly_price != null;
  const refDate = dateStr || taipeiToday();
  const priceTable = resolveSyncedPriceTable({
    globalSetting: g,
    periods: effectiveActivePeriods,
    refDate
  });
  const wd = priceTable.weekday;
  const hd = priceTable.holiday;
  const swd = priceTable.self_weekday;
  const shd = priceTable.self_holiday;

  const discountCfg = buildDiscountConfig(g);
  const discountTexts = hasPricing ? boardDiscountTexts(discountCfg) : null;

  // Active boards (excluding bring_own)
  const isBoardActive = (b) => {
    return b.visibility_status === 'ACTIVE' && b.id !== 'bring_own';
  };

  const activeBoards = (effectiveConfigs || [])
    .filter(isBoardActive)
    .map((b) => `${shortBoardName(b.name)} ${formatMoney(b.hourly_rate)}`)
    .join('、');

  let smartBoardNode = null;
  if (!hasPricing) {
    smartBoardNode = <Skeleton className="h-4 w-4/5 rounded inline-block" />;
  } else {
    let line = activeBoards ? `智能板：${activeBoards} / 小時` : '智能板可現場選租';
    if (discountTexts && discountTexts.deals) {
      line += `，${discountTexts.deals}`;
    }
    smartBoardNode = line;
  }

  const isSpecial = dayPricing?.dayType === 'special';
  const isSpecialSelf = Boolean(isSpecial && dayPricing?.isSelfService);
  const targetBucket = isSpecialSelf
    ? (dayPricing?.isWeekend ? shd : swd)
    : (dayPricing?.isWeekend ? hd : wd);
  const isTargetRendered = isSpecialSelf ? priceTable.has_self_section : true;
  const isSyncedToStandardCard = Boolean(
    isSpecial &&
    !dayPricing?.hasDailyOverride &&
    isTargetRendered &&
    targetBucket.cap === dayPricing?.cap &&
    targetBucket.allow_unlimited === dayPricing?.allowUnlimited &&
    (isSpecialSelf
      ? (dayPricing?.allowHourly === false || targetBucket.hourly === dayPricing?.hourly)
      : targetBucket.hourly === dayPricing?.hourly) &&
    (!dayPricing?.pricePeriod?.id || targetBucket.period?.id === dayPricing.pricePeriod.id)
  );
  const showSpecialBanner = isSpecial && !isSyncedToStandardCard;
  const specialName = dayPricing?.specialLabel || '';
  const specialTitle = dateStr
    ? `${formatDateShort(dateStr)}${specialName ? ` ${specialName}` : (isSpecialSelf ? '半自助特別價' : '特別價')}`
    : (specialName || (isSpecialSelf ? '半自助特別價' : '特別價'));

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="價格說明">
      <div className="grid gap-[10px] min-w-0">
        {error && !hasPricing ? (
          <EmptyState
            title="暫時抓不到價格"
            description="請檢查網路後重新整理"
            action={onReload ? <Button size="sm" onClick={onReload}>重新整理</Button> : undefined}
          />
        ) : (
          <>
            {showSpecialBanner && (
              <div
                data-testid="price-info-special-banner"
                className="grid gap-[2px] rounded-[12px] bg-sg-brown-soft p-[10px]"
              >
                <div className="text-[13px] font-bold text-sg-brown">
                  {specialTitle}
                </div>
                {(!isSpecialSelf || dayPricing?.allowHourly !== false) ? (
                  <>
                    <div className="flex items-baseline">
                      <span className="font-num font-extrabold text-[18px] text-sg-brown">
                        {formatMoney(dayPricing.hourly)}
                      </span>
                      <span className="text-[12px] font-bold text-sg-brown"> / 小時</span>
                    </div>
                    <div className="sg-small">
                      不限時封頂 {formatMoney(dayPricing.cap)} / 人
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-baseline">
                      <span className="font-num font-extrabold text-[18px] text-sg-brown">
                        {formatMoney(dayPricing.cap)}
                      </span>
                      <span className="text-[12px] font-bold text-sg-brown"> / 人（當日不限時）</span>
                    </div>
                    <div className="sg-small">
                      半自助日僅開放不限時暢玩
                    </div>
                  </>
                )}
              </div>
            )}

            {!hasPricing ? (
              <div className="grid grid-cols-2 gap-2">
                <Skeleton className="h-[84px] rounded-[12px]" />
                <Skeleton className="h-[84px] rounded-[12px]" />
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {/* Weekday */}
                  <div className="grid gap-[3px] rounded-[12px] bg-sg-bg p-[10px] min-w-0">
                    <div className="flex items-center justify-between gap-1.5 flex-wrap min-w-0">
                      <span className="text-[13px] font-bold">平日（一到五）</span>
                      {wd.period && (
                        <span
                          data-testid="price-table-period-badge-weekday"
                          className="text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-white border border-[#E8DEC8] text-sg-brown truncate max-w-full"
                        >
                          {wd.period.name}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-baseline gap-x-1">
                      <span className="inline-flex items-baseline whitespace-nowrap">
                        <span className="font-num font-extrabold text-[18px] text-sg-brown">
                          {formatMoney(wd.hourly)}
                        </span>
                        <span className="text-[12px] font-bold"> / 小時</span>
                      </span>
                      {wd.hourly != null && wd.base_hourly != null && wd.hourly < wd.base_hourly && (
                        <span className="text-[11px] text-sg-muted line-through font-num whitespace-nowrap">
                          {formatMoney(wd.base_hourly)}
                        </span>
                      )}
                    </div>
                    <div className="sg-small flex flex-wrap items-baseline gap-x-1">
                      {wd.allow_unlimited === false ? (
                        <span>當日不開放不限時</span>
                      ) : (
                        <>
                          <span>不限時封頂 {formatMoney(wd.cap)} / 人</span>
                          {wd.cap != null && wd.base_cap != null && wd.cap < wd.base_cap && (
                            <span className="text-[11px] text-sg-muted line-through font-num whitespace-nowrap">
                              {formatMoney(wd.base_cap)}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Weekend */}
                  <div className="grid gap-[3px] rounded-[12px] bg-sg-peach-soft p-[10px] min-w-0">
                    <div className="flex items-center justify-between gap-1.5 flex-wrap min-w-0">
                      <span className="text-[13px] font-bold text-sg-peach-ink">假日（六、日）</span>
                      {hd.period && (
                        <span
                          data-testid="price-table-period-badge-holiday"
                          className="text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-white/90 border border-[#F0D5C8] text-sg-peach-ink truncate max-w-full"
                        >
                          {hd.period.name}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-baseline gap-x-1">
                      <span className="inline-flex items-baseline whitespace-nowrap">
                        <span className="font-num font-extrabold text-[18px] text-sg-brown">
                          {formatMoney(hd.hourly)}
                        </span>
                        <span className="text-[12px] font-bold"> / 小時</span>
                      </span>
                      {hd.hourly != null && hd.base_hourly != null && hd.hourly < hd.base_hourly && (
                        <span className="text-[11px] text-sg-muted line-through font-num whitespace-nowrap">
                          {formatMoney(hd.base_hourly)}
                        </span>
                      )}
                    </div>
                    <div className="sg-small flex flex-wrap items-baseline gap-x-1">
                      {hd.allow_unlimited === false ? (
                        <span>當日不開放不限時</span>
                      ) : (
                        <>
                          <span>不限時封頂 {formatMoney(hd.cap)} / 人</span>
                          {hd.cap != null && hd.base_cap != null && hd.cap < hd.base_cap && (
                            <span className="text-[11px] text-sg-muted line-through font-num whitespace-nowrap">
                              {formatMoney(hd.base_cap)}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {priceTable.has_self_section && (
                  <div
                    data-testid="price-info-self-section"
                    className="grid gap-2 rounded-[12px] border border-[#DFDDD7] bg-[#FAF7F2] p-[10px]"
                  >
                    <div className="text-[13px] font-bold text-[#3E332B]">
                      半自助日（須提前預約預付）
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { key: 'self_weekday', label: '平日半自助', labelCls: 'text-sg-ink', bucket: swd },
                        { key: 'self_holiday', label: '假日半自助', labelCls: 'text-sg-peach-ink', bucket: shd }
                      ].map(({ key, label, labelCls, bucket }) => (
                        <div key={key} className="grid gap-1 rounded-[10px] bg-white border border-[#E8DEC8] p-2.5 min-w-0 content-start">
                          <div className="flex items-center justify-between gap-1.5 flex-wrap min-w-0">
                            <span className={`text-[12.5px] font-bold ${labelCls}`}>{label}</span>
                            {bucket.period && (
                              <span
                                data-testid={`price-table-period-badge-${key}`}
                                className="text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-[#F6EFEA] border border-[#E8DEC8] text-sg-brown truncate max-w-full"
                              >
                                {bucket.period.name}
                              </span>
                            )}
                          </div>
                          {bucket.allow_unlimited === false ? (
                            <div className="text-[12px] font-bold text-sg-muted">
                              當日不開放不限時
                            </div>
                          ) : (
                            <>
                              <div className="flex flex-wrap items-baseline gap-x-1.5">
                                <span className="inline-flex items-baseline whitespace-nowrap">
                                  <span className="font-num font-extrabold text-[17px] text-sg-brown">
                                    {bucket.cap != null ? formatMoney(bucket.cap) : '—'}
                                  </span>
                                  <span className="text-[11.5px] font-bold text-sg-muted ml-0.5">/ 人</span>
                                </span>
                                {bucket.cap != null && bucket.base_cap != null && bucket.cap < bucket.base_cap && (
                                  <span className="text-[11px] text-sg-muted line-through font-num whitespace-nowrap">
                                    {formatMoney(bucket.base_cap)}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11.5px] font-medium text-sg-muted">
                                當日不限時
                              </div>
                            </>
                          )}
                          {bucket.hourly != null && (
                            <div className="text-[11.5px] text-sg-muted flex flex-wrap items-baseline gap-x-1">
                              <span>計時 {formatMoney(bucket.hourly)} / 小時</span>
                              {bucket.base_hourly != null && bucket.hourly < bucket.base_hourly && (
                                <span className="text-[10.5px] line-through font-num">
                                  {formatMoney(bucket.base_hourly)}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {effectivePublicPeriods.length > 0 && (
                  <div
                    data-testid="price-info-periods-section"
                    className="grid gap-1.5 rounded-[12px] border border-[#DDD3EE] bg-[#FAF8FE] p-[10px] min-w-0"
                  >
                    <div className="text-[13px] font-bold text-[#4C2F80]">
                      近期特價檔期
                    </div>
                    <div className="grid gap-1.5 min-w-0">
                      {effectivePublicPeriods.map((p) => {
                        const scopeText =
                          p.day_scope === 'weekday' ? '僅平日'
                            : p.day_scope === 'holiday' ? '僅假日'
                              : p.day_scope === 'self' ? '僅半自助日'
                                : '全營業日';
                        const dowNames = ['日', '一', '二', '三', '四', '五', '六'];
                        const dowText = Array.isArray(p.days_of_week) && p.days_of_week.length > 0
                          ? ` · 限週${p.days_of_week.map((d) => dowNames[d]).filter(Boolean).join('、')}`
                          : '';
                        const startLabel = formatDateShort(p.start_date);
                        const endLabel = formatDateShort(p.end_date);
                        const dateRange = startLabel === endLabel ? startLabel : `${startLabel}–${endLabel}`;
                        const priceParts = [];
                        if (p.hourly_price != null) priceParts.push(`計時 ${formatMoney(p.hourly_price)}/時`);
                        if (p.unlimited_price != null) priceParts.push(`不限時 ${formatMoney(p.unlimited_price)}`);
                        if (p.allow_unlimited === false) priceParts.push('不開放不限時');
                        return (
                          <div
                            key={p.id}
                            className="rounded-[10px] bg-white border border-[#E7DFF5] px-2.5 py-2 grid gap-0.5 min-w-0"
                          >
                            <div className="flex items-center justify-between gap-2 min-w-0">
                              <span className="text-[12.5px] font-bold text-sg-ink truncate">{p.name}</span>
                              <span className="text-[11px] font-bold text-[#4C2F80] shrink-0">{dateRange}</span>
                            </div>
                            <div className="text-[11.5px] text-sg-muted flex flex-wrap gap-x-2">
                              <span>{scopeText}{dowText}</span>
                              {priceParts.length > 0 && (
                                <span className="font-semibold text-sg-brown">{priceParts.join(' · ')}</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}

            <ul className="list-disc pl-[1.1em] grid gap-1 text-[12.5px] text-sg-muted">
              <li>每位都附傳統拼豆板、豆子無限使用</li>
              <li>計時玩到封頂金額，會自動改收封頂價</li>
              <li>{smartBoardNode}</li>
              <li>座位保留 15 分鐘，離場前請留 10 分鐘壓平作品</li>
            </ul>
          </>
        )}

        <Button variant="secondary" size="sm" onClick={onClose} className="w-full mt-1">
          知道了
        </Button>
      </div>
    </BottomSheet>
  );
}
