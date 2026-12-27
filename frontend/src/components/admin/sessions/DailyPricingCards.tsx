import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { ActivePricePeriodSummary } from '../../../api/sessions';
import { computeDayInfo } from '@shared/dayType.js';
import { resolveEffectiveDailyRates } from '@shared/selfService.js';

interface DailyPricingCardsProps {
  listDate: string;
  globalWeekdayHourly: number | string;
  globalWeekdayUnlimited: number | string;
  globalWeekendHourly: number | string;
  globalWeekendUnlimited: number | string;
  globalSelfWeekdayHourly: number | null;
  globalSelfWeekdayUnlimited: number | null;
  globalSelfWeekendHourly: number | null;
  globalSelfWeekendUnlimited: number | null;
  selectedDayType: string;
  selectedPriceType: string;
  isSelfService: boolean;
  allowUnlimited: boolean;
  resolvedDayPriceType: string;
  activePricePeriod: ActivePricePeriodSummary | null;
  dailyHourly: string;
  onChangeDailyHourly: (val: string) => void;
  dailyUnlimited: string;
  onChangeDailyUnlimited: (val: string) => void;
  onSubmitDailyPrice: (e: FormEvent<HTMLFormElement>) => void;
}

export function DailyPricingCards({
  listDate,
  globalWeekdayHourly,
  globalWeekdayUnlimited,
  globalWeekendHourly,
  globalWeekendUnlimited,
  globalSelfWeekdayHourly,
  globalSelfWeekdayUnlimited,
  globalSelfWeekendHourly,
  globalSelfWeekendUnlimited,
  selectedDayType,
  selectedPriceType,
  isSelfService,
  allowUnlimited,
  resolvedDayPriceType,
  activePricePeriod,
  dailyHourly,
  onChangeDailyHourly,
  dailyUnlimited,
  onChangeDailyUnlimited,
  onSubmitDailyPrice
}: DailyPricingCardsProps) {
  const dayInfoForPlaceholder = computeDayInfo({
    date: listDate,
    dailySetting: {
      day_type: selectedDayType === 'auto' ? null : selectedDayType,
      price_type: selectedPriceType || null,
      is_self_service: isSelfService
    },
    bookableSessionCount: 1
  });
  const effectivePreview = resolveEffectiveDailyRates({
    globalSetting: {
      weekday_hourly_price: globalWeekdayHourly !== '' ? Number(globalWeekdayHourly) : null,
      weekday_unlimited_price: globalWeekdayUnlimited !== '' ? Number(globalWeekdayUnlimited) : null,
      weekend_hourly_price: globalWeekendHourly !== '' ? Number(globalWeekendHourly) : null,
      weekend_unlimited_price: globalWeekendUnlimited !== '' ? Number(globalWeekendUnlimited) : null,
      self_weekday_hourly_price: globalSelfWeekdayHourly,
      self_weekday_unlimited_price: globalSelfWeekdayUnlimited,
      self_weekend_hourly_price: globalSelfWeekendHourly,
      self_weekend_unlimited_price: globalSelfWeekendUnlimited
    },
    dailySetting: { is_self_service: isSelfService, allow_unlimited: allowUnlimited },
    dayInfo: {
      type: isSelfService ? 'self' : dayInfoForPlaceholder.type,
      price_type: selectedPriceType || resolvedDayPriceType || dayInfoForPlaceholder.price_type
    },
    pricePeriod: activePricePeriod,
    date: listDate
  });
  const periodObj = effectivePreview.price_period;
  const periodName =
    periodObj && 'name' in periodObj && typeof periodObj.name === 'string'
      ? periodObj.name
      : activePricePeriod?.name || '';
  const scopeLabel = periodObj
    ? `檔期「${periodName}」`
    : `${effectivePreview.is_self_service ? '半自助' : ''}${effectivePreview.is_weekend ? '假日' : '平日'}預設`;
  const hourlyPh = `留空使用${scopeLabel}（NT$ ${effectivePreview.hourly_price}）`;
  const unlimitedPh = `留空使用${scopeLabel}（NT$ ${effectivePreview.unlimited_price}）`;

  return (
    <>
      <div
        data-testid="sessions-global-prices-card"
        className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200 flex flex-col justify-between space-y-5"
      >
        <div>
          <div className="flex items-start justify-between gap-2 mb-1">
            <h2 className="text-lg font-bold text-gray-900">預設全店價格</h2>
            <Link
              to="/admin/settings"
              data-testid="link-to-global-settings"
              className="text-xs font-bold text-[#8B5B43] hover:underline shrink-0"
            >
              到系統設定修改 →
            </Link>
          </div>
          <p className="text-xs text-gray-500">
            唯讀顯示；為避免互相覆蓋，全店預設價格統一於「系統設定」修改
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4 text-sm">
          <div className="bg-gray-50 border border-gray-100 rounded-xl p-3">
            <div className="text-xs font-semibold text-gray-500 mb-1">平日 / 時</div>
            <div className="text-base font-bold text-gray-900" data-testid="readonly-weekday-hourly">
              NT$ {globalWeekdayHourly !== '' ? globalWeekdayHourly : '—'}
            </div>
          </div>
          <div className="bg-gray-50 border border-gray-100 rounded-xl p-3">
            <div className="text-xs font-semibold text-gray-500 mb-1">平日 / 上限</div>
            <div className="text-base font-bold text-gray-900" data-testid="readonly-weekday-unlimited">
              NT$ {globalWeekdayUnlimited !== '' ? globalWeekdayUnlimited : '—'}
            </div>
          </div>
          <div className="bg-gray-50 border border-gray-100 rounded-xl p-3">
            <div className="text-xs font-semibold text-gray-500 mb-1">假日 / 時</div>
            <div className="text-base font-bold text-gray-900" data-testid="readonly-weekend-hourly">
              NT$ {globalWeekendHourly !== '' ? globalWeekendHourly : '—'}
            </div>
          </div>
          <div className="bg-gray-50 border border-gray-100 rounded-xl p-3">
            <div className="text-xs font-semibold text-gray-500 mb-1">假日 / 上限</div>
            <div className="text-base font-bold text-gray-900" data-testid="readonly-weekend-unlimited">
              NT$ {globalWeekendUnlimited !== '' ? globalWeekendUnlimited : '—'}
            </div>
          </div>
        </div>

        <div
          data-testid="readonly-self-prices"
          className="rounded-xl bg-[#FAF7F2] border border-[#E8DEC8] px-3 py-2.5 text-xs text-gray-700"
        >
          {[
            globalSelfWeekdayHourly,
            globalSelfWeekdayUnlimited,
            globalSelfWeekendHourly,
            globalSelfWeekendUnlimited
          ].some((v) => v !== null && v !== undefined) ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
              <div>
                <span className="font-semibold text-[#3E332B]">半自助平日：</span>
                <span>
                  時 {globalSelfWeekdayHourly !== null ? `NT$ ${globalSelfWeekdayHourly}` : '沿用平日'} · 上限{' '}
                  {globalSelfWeekdayUnlimited !== null ? `NT$ ${globalSelfWeekdayUnlimited}` : '沿用平日'}
                </span>
              </div>
              <div>
                <span className="font-semibold text-[#3E332B]">半自助假日：</span>
                <span>
                  時 {globalSelfWeekendHourly !== null ? `NT$ ${globalSelfWeekendHourly}` : '沿用假日'} · 上限{' '}
                  {globalSelfWeekendUnlimited !== null ? `NT$ ${globalSelfWeekendUnlimited}` : '沿用假日'}
                </span>
              </div>
            </div>
          ) : (
            <span>半自助日：目前皆沿用平日／假日預設價</span>
          )}
        </div>

        <Link
          to="/admin/settings"
          className="block w-full text-center bg-[#FAF7F2] hover:bg-[#F2ECE4] text-[#8B5B43] border border-[#E8DEC8] font-bold py-3 rounded-xl transition-all text-sm"
        >
          到系統設定修改
        </Link>
      </div>

      <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200">
        <h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
          {listDate} 單日覆蓋設定
        </h2>
        {activePricePeriod && (
          <div
            data-testid="daily-active-price-period-banner"
            className="mb-4 rounded-xl bg-violet-50 border border-violet-200 px-3 py-2 text-xs text-violet-900"
          >
            目前命中促銷檔期「<strong>{activePricePeriod.name}</strong>」
            （{activePricePeriod.hourly_price != null ? `時 NT$ ${activePricePeriod.hourly_price}` : '每小時沿用預設'}
            {' / '}
            {activePricePeriod.unlimited_price != null ? `不限時 NT$ ${activePricePeriod.unlimited_price}` : '不限時沿用預設'}）；單日覆蓋若填寫將成為最高優先。
          </div>
        )}
        <form onSubmit={onSubmitDailyPrice} className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1.5">每小時價格 (留空使用預設)</label>
            <input
              type="number"
              data-testid="daily-hourly-override-input"
              value={dailyHourly}
              onChange={(e) => onChangeDailyHourly(e.target.value)}
              placeholder={hourlyPh}
              className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-gray-900 focus:outline-none transition-all text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1.5">不限時價格 (留空使用預設)</label>
            <input
              type="number"
              data-testid="daily-unlimited-override-input"
              value={dailyUnlimited}
              onChange={(e) => onChangeDailyUnlimited(e.target.value)}
              placeholder={unlimitedPh}
              className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-gray-900 focus:outline-none transition-all text-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full bg-sg-brown hover:bg-sg-brown-hover text-white font-medium py-3 rounded-xl transition-all shadow-sm"
          >
            儲存單日覆蓋
          </button>
        </form>
      </div>
    </>
  );
}
