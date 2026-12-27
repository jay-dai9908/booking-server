import { Link } from 'react-router-dom';
import { Cpu, CreditCard } from 'lucide-react';
import type { SettingsFieldErrors } from './settingsTypes';

interface PricingAndEquipmentSectionProps {
  canSessions: boolean;
  canEquipment: boolean;
  saving: boolean;
  fieldErrors: SettingsFieldErrors;
  weekdayHourly: number | string;
  onChangeWeekdayHourly: (val: string) => void;
  weekdayUnlimited: number | string;
  onChangeWeekdayUnlimited: (val: string) => void;
  weekendHourly: number | string;
  onChangeWeekendHourly: (val: string) => void;
  weekendUnlimited: number | string;
  onChangeWeekendUnlimited: (val: string) => void;
  selfWeekdayHourly: number | string;
  onChangeSelfWeekdayHourly: (val: string) => void;
  selfWeekdayUnlimited: number | string;
  onChangeSelfWeekdayUnlimited: (val: string) => void;
  selfWeekendHourly: number | string;
  onChangeSelfWeekendHourly: (val: string) => void;
  selfWeekendUnlimited: number | string;
  onChangeSelfWeekendUnlimited: (val: string) => void;
  allowEquipmentExceedPax: boolean;
  showEquipmentLiveStock: boolean;
  equipmentDiscountEnabled: boolean;
  equipmentDiscountBuyHours: number;
  equipmentDiscountFreeHours: number;
  equipmentDiscount2Enabled: boolean;
  equipmentDiscount2BuyHours: number;
  equipmentDiscount2FreeHours: number;
  equipmentDiscountStackable: boolean;
  onSaveAll: () => Promise<void>;
}

export function PricingAndEquipmentSection({
  canSessions,
  canEquipment,
  saving,
  fieldErrors,
  weekdayHourly,
  onChangeWeekdayHourly,
  weekdayUnlimited,
  onChangeWeekdayUnlimited,
  weekendHourly,
  onChangeWeekendHourly,
  weekendUnlimited,
  onChangeWeekendUnlimited,
  selfWeekdayHourly,
  onChangeSelfWeekdayHourly,
  selfWeekdayUnlimited,
  onChangeSelfWeekdayUnlimited,
  selfWeekendHourly,
  onChangeSelfWeekendHourly,
  selfWeekendUnlimited,
  onChangeSelfWeekendUnlimited,
  allowEquipmentExceedPax,
  showEquipmentLiveStock,
  equipmentDiscountEnabled,
  equipmentDiscountBuyHours,
  equipmentDiscountFreeHours,
  equipmentDiscount2Enabled,
  equipmentDiscount2BuyHours,
  equipmentDiscount2FreeHours,
  equipmentDiscountStackable,
  onSaveAll
}: PricingAndEquipmentSectionProps) {
  return (
    <div id="sec-pricing" className="scroll-mt-24 grid grid-cols-1 lg:grid-cols-2 gap-6">
      <fieldset disabled={!canSessions} className={`bg-white p-6 rounded-2xl shadow-sm border border-[#E8DEC8] flex flex-col justify-between space-y-5 ${!canSessions ? 'opacity-65' : ''}`}>
        <div>
          <h2 className="text-lg font-bold text-[#3E332B] flex items-center gap-2 mb-1">
            <CreditCard className="w-5 h-5 text-[#8B5B43]" />
            3. 全店預設入場收費標準
          </h2>
          <p className="text-xs text-gray-500">
            設定平日與假日的基礎計時與不限時封頂價格（單日特殊覆蓋可於「營業時段設定」調整）
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="bg-[#FAF7F2] p-3.5 rounded-xl border border-[#E8DEC8]">
            <label className="block text-xs font-bold text-[#3E332B] mb-1">平日每小時 ($/hr)</label>
            <input
              type="number"
              value={weekdayHourly}
              onChange={(e) => onChangeWeekdayHourly(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-lg text-sm font-bold text-[#8B5B43] focus:outline-none focus:border-[#8B5B43]"
            />
            {fieldErrors.weekday_hourly_price && (
              <p className="text-xs text-red-600 font-bold mt-1" data-testid="error-weekday_hourly_price">{fieldErrors.weekday_hourly_price}</p>
            )}
          </div>
          <div className="bg-[#FAF7F2] p-3.5 rounded-xl border border-[#E8DEC8]">
            <label className="block text-xs font-bold text-[#3E332B] mb-1">平日不限時封頂 ($/人)</label>
            <input
              type="number"
              value={weekdayUnlimited}
              onChange={(e) => onChangeWeekdayUnlimited(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-lg text-sm font-bold text-[#8B5B43] focus:outline-none focus:border-[#8B5B43]"
            />
            {fieldErrors.weekday_unlimited_price && (
              <p className="text-xs text-red-600 font-bold mt-1" data-testid="error-weekday_unlimited_price">{fieldErrors.weekday_unlimited_price}</p>
            )}
          </div>
          <div className="bg-[#FAF7F2] p-3.5 rounded-xl border border-[#E8DEC8]">
            <label className="block text-xs font-bold text-[#3E332B] mb-1">假日每小時 ($/hr)</label>
            <input
              type="number"
              value={weekendHourly}
              onChange={(e) => onChangeWeekendHourly(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-lg text-sm font-bold text-[#8B5B43] focus:outline-none focus:border-[#8B5B43]"
            />
            {fieldErrors.weekend_hourly_price && (
              <p className="text-xs text-red-600 font-bold mt-1" data-testid="error-weekend_hourly_price">{fieldErrors.weekend_hourly_price}</p>
            )}
          </div>
          <div className="bg-[#FAF7F2] p-3.5 rounded-xl border border-[#E8DEC8]">
            <label className="block text-xs font-bold text-[#3E332B] mb-1">假日不限時封頂 ($/人)</label>
            <input
              type="number"
              value={weekendUnlimited}
              onChange={(e) => onChangeWeekendUnlimited(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-lg text-sm font-bold text-[#8B5B43] focus:outline-none focus:border-[#8B5B43]"
            />
            {fieldErrors.weekend_unlimited_price && (
              <p className="text-xs text-red-600 font-bold mt-1" data-testid="error-weekend_unlimited_price">{fieldErrors.weekend_unlimited_price}</p>
            )}
          </div>
        </div>

        <div className="pt-3 border-t border-dashed border-[#E8DEC8] space-y-3">
          <div>
            <h3 className="text-sm font-bold text-[#3E332B]">半自助日預設入場價</h3>
            <p className="text-xs text-gray-500">選填，留空則沿用上方平日／假日價</p>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-[#FAF7F2] p-3.5 rounded-xl border border-[#E8DEC8]">
              <label htmlFor="input-self_weekday_hourly_price" className="block text-xs font-bold text-[#3E332B] mb-1">平日半自助每小時 ($/hr)</label>
              <input
                id="input-self_weekday_hourly_price"
                data-testid="input-self_weekday_hourly_price"
                type="number"
                value={selfWeekdayHourly}
                onChange={(e) => onChangeSelfWeekdayHourly(e.target.value)}
                placeholder={`留空沿用平日（NT$ ${weekdayHourly !== '' ? weekdayHourly : 100}）`}
                className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-lg text-sm font-bold text-[#8B5B43] placeholder:text-xs placeholder:font-normal placeholder:text-gray-400 focus:outline-none focus:border-[#8B5B43]"
              />
              {fieldErrors.self_weekday_hourly_price && (
                <p className="text-xs text-red-600 font-bold mt-1" data-testid="error-self_weekday_hourly_price">{fieldErrors.self_weekday_hourly_price}</p>
              )}
            </div>
            <div className="bg-[#FAF7F2] p-3.5 rounded-xl border border-[#E8DEC8]">
              <label htmlFor="input-self_weekday_unlimited_price" className="block text-xs font-bold text-[#3E332B] mb-1">平日半自助不限時 ($/人)</label>
              <input
                id="input-self_weekday_unlimited_price"
                data-testid="input-self_weekday_unlimited_price"
                type="number"
                value={selfWeekdayUnlimited}
                onChange={(e) => onChangeSelfWeekdayUnlimited(e.target.value)}
                placeholder={`留空沿用平日（NT$ ${weekdayUnlimited !== '' ? weekdayUnlimited : 550}）`}
                className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-lg text-sm font-bold text-[#8B5B43] placeholder:text-xs placeholder:font-normal placeholder:text-gray-400 focus:outline-none focus:border-[#8B5B43]"
              />
              {fieldErrors.self_weekday_unlimited_price && (
                <p className="text-xs text-red-600 font-bold mt-1" data-testid="error-self_weekday_unlimited_price">{fieldErrors.self_weekday_unlimited_price}</p>
              )}
            </div>
            <div className="bg-[#FAF7F2] p-3.5 rounded-xl border border-[#E8DEC8]">
              <label htmlFor="input-self_weekend_hourly_price" className="block text-xs font-bold text-[#3E332B] mb-1">假日半自助每小時 ($/hr)</label>
              <input
                id="input-self_weekend_hourly_price"
                data-testid="input-self_weekend_hourly_price"
                type="number"
                value={selfWeekendHourly}
                onChange={(e) => onChangeSelfWeekendHourly(e.target.value)}
                placeholder={`留空沿用假日（NT$ ${weekendHourly !== '' ? weekendHourly : 150}）`}
                className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-lg text-sm font-bold text-[#8B5B43] placeholder:text-xs placeholder:font-normal placeholder:text-gray-400 focus:outline-none focus:border-[#8B5B43]"
              />
              {fieldErrors.self_weekend_hourly_price && (
                <p className="text-xs text-red-600 font-bold mt-1" data-testid="error-self_weekend_hourly_price">{fieldErrors.self_weekend_hourly_price}</p>
              )}
            </div>
            <div className="bg-[#FAF7F2] p-3.5 rounded-xl border border-[#E8DEC8]">
              <label htmlFor="input-self_weekend_unlimited_price" className="block text-xs font-bold text-[#3E332B] mb-1">假日半自助不限時 ($/人)</label>
              <input
                id="input-self_weekend_unlimited_price"
                data-testid="input-self_weekend_unlimited_price"
                type="number"
                value={selfWeekendUnlimited}
                onChange={(e) => onChangeSelfWeekendUnlimited(e.target.value)}
                placeholder={`留空沿用假日（NT$ ${weekendUnlimited !== '' ? weekendUnlimited : 800}）`}
                className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-lg text-sm font-bold text-[#8B5B43] placeholder:text-xs placeholder:font-normal placeholder:text-gray-400 focus:outline-none focus:border-[#8B5B43]"
              />
              {fieldErrors.self_weekend_unlimited_price && (
                <p className="text-xs text-red-600 font-bold mt-1" data-testid="error-self_weekend_unlimited_price">{fieldErrors.self_weekend_unlimited_price}</p>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void onSaveAll()}
          disabled={saving}
          className="w-full py-2.5 bg-[#3E332B] hover:bg-[#2C241E] text-white font-bold rounded-xl text-xs sm:text-sm transition-all"
        >
          儲存全店預設價格
        </button>
      </fieldset>

      <div data-testid="settings-equipment-rules-card" className="bg-white p-6 rounded-2xl shadow-sm border border-[#E8DEC8] flex flex-col justify-between space-y-4">
        <div>
          <div className="flex items-start justify-between gap-2 mb-1">
            <h2 className="text-lg font-bold text-[#3E332B] flex items-center gap-2">
              <Cpu className="w-5 h-5 text-[#8B5B43]" />
              4. 智能板全域租借與買送規則
            </h2>
            {canEquipment ? (
              <Link to="/admin/equipment" data-testid="link-to-equipment-settings" className="text-xs font-bold text-[#8B5B43] hover:underline shrink-0">
                到智能板頁修改 →
              </Link>
            ) : (
              <span data-testid="equipment-rules-readonly-notice" className="text-xs font-bold text-gray-400 shrink-0">
                需要智能板權限
              </span>
            )}
          </div>
          <p className="text-xs text-gray-500">唯讀檢視目前規則；為避免多處編輯互相覆蓋，請統一於智能板庫存管理頁修改</p>
        </div>

        <div className="space-y-2.5 text-xs">
          <div className="bg-[#FAF7F2] p-3 rounded-xl border border-[#E8DEC8] flex items-center justify-between gap-3">
            <span className="font-bold text-[#3E332B]">允許單筆訂單設備總數超過預約人數</span>
            <span className="font-bold text-[#8B5B43]">{allowEquipmentExceedPax ? '允許超過人數' : '不超過人數'}</span>
          </div>
          <div className="bg-[#FAF7F2] p-3 rounded-xl border border-[#E8DEC8] flex items-center justify-between gap-3">
            <span className="font-bold text-[#3E332B]">於顧客預約頁顯示「即時庫存狀況卡片」</span>
            <span className="font-bold text-[#8B5B43]">{showEquipmentLiveStock ? '顯示' : '隱藏'}</span>
          </div>
          <div className="bg-[#FAF7F2] p-3 rounded-xl border border-[#E8DEC8] space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#3E332B]">智能板時數買送方案</span>
              <span className="font-bold text-[#8B5B43]">{equipmentDiscountEnabled ? '已啟用' : '未啟用'}</span>
            </div>
            {equipmentDiscountEnabled && (
              <div className="text-[12px] text-[#6D5D52] space-y-1 pt-1 border-t border-[#E8DEC8]/70">
                <div>一階優惠：買 {equipmentDiscountBuyHours} 小時送 {equipmentDiscountFreeHours} 小時</div>
                <div>二階優惠：{equipmentDiscount2Enabled ? `買 ${equipmentDiscount2BuyHours} 小時送 ${equipmentDiscount2FreeHours} 小時` : '未啟用'}</div>
                <div>連續累贈：{equipmentDiscountStackable ? '允許疊加' : '不疊加'}</div>
              </div>
            )}
          </div>
        </div>

        <div className="pt-1">
          {canEquipment ? (
            <Link to="/admin/equipment" className="block w-full text-center py-2.5 bg-[#FAF7F2] hover:bg-[#F2ECE4] text-[#8B5B43] border border-[#E8DEC8] font-bold rounded-xl text-xs sm:text-sm transition-all">
              到智能板頁修改
            </Link>
          ) : (
            <div className="w-full text-center py-2.5 bg-gray-50 text-gray-400 border border-gray-200 font-bold rounded-xl text-xs sm:text-sm">
              需要智能板權限
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
