import { Clock } from 'lucide-react';
import { PaymentMethodsSection } from './PaymentMethodsSection';
import type { PaymentMethodItem, SettingsFieldErrors } from './settingsTypes';

interface CheckoutTimerSectionProps {
  canSettings: boolean;
  saving: boolean;
  fieldErrors: SettingsFieldErrors;
  billingGraceMinutes: number | string;
  onChangeBillingGraceMinutes: (val: string) => void;
  billingBlockMinutes: number;
  onChangeBillingBlockMinutes: (val: number) => void;
  boardSwapGraceMinutes: number | string;
  onChangeBoardSwapGraceMinutes: (val: string) => void;
  earlyLeaveMode: string;
  onChangeEarlyLeaveMode: (val: string) => void;
  defaultSplitMode: string;
  onChangeDefaultSplitMode: (val: string) => void;
  cashFloatAmount: number | string;
  onChangeCashFloatAmount: (val: string) => void;
  paymentMethods: PaymentMethodItem[];
  onChangePaymentMethods: (next: PaymentMethodItem[]) => void;
  savedMethodKeys: string[];
  newPaymentMethodLabel: string;
  onChangeNewPaymentMethodLabel: (val: string) => void;
  paymentMethodError: string;
  onChangePaymentMethodError: (val: string) => void;
  onAddPaymentMethod: () => void;
  onSaveAll: () => Promise<void>;
}

export function CheckoutTimerSection({
  canSettings,
  saving,
  fieldErrors,
  billingGraceMinutes,
  onChangeBillingGraceMinutes,
  billingBlockMinutes,
  onChangeBillingBlockMinutes,
  boardSwapGraceMinutes,
  onChangeBoardSwapGraceMinutes,
  earlyLeaveMode,
  onChangeEarlyLeaveMode,
  defaultSplitMode,
  onChangeDefaultSplitMode,
  cashFloatAmount,
  onChangeCashFloatAmount,
  paymentMethods,
  onChangePaymentMethods,
  savedMethodKeys,
  newPaymentMethodLabel,
  onChangeNewPaymentMethodLabel,
  paymentMethodError,
  onChangePaymentMethodError,
  onAddPaymentMethod,
  onSaveAll
}: CheckoutTimerSectionProps) {
  return (
    <fieldset
      id="sec-checkout"
      disabled={!canSettings}
      data-testid="checkout-timer-settings-card"
      className={`scroll-mt-24 min-w-0 w-full bg-white rounded-3xl border border-gray-200 shadow-xs overflow-hidden ${!canSettings ? 'opacity-65' : ''}`}
    >
      <div className="p-5 sm:p-6 bg-[#FAF7F2] border-b border-gray-200">
        <div className="flex items-center gap-2 text-[#8B5B43] font-bold text-base mb-1">
          <Clock className="w-5 h-5" />
          <h2>結帳與計時設定</h2>
        </div>
        <p className="text-xs text-gray-500">
          設定現場計時寬限期、超時加收單位、提早離開計費規則、分攤方式與收銀機預設零用金。只影響還沒付款的人，已付款的帳單不會變。
        </p>
      </div>

      <div className="p-5 sm:p-6 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">超時寬限（分鐘）</label>
            <input
              type="number"
              data-testid="billing-grace-input"
              value={billingGraceMinutes}
              onChange={(e) => onChangeBillingGraceMinutes(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
            />
            {fieldErrors.billing_grace_minutes && (
              <p className="text-xs text-red-600 font-bold mt-1" data-testid="error-billing_grace_minutes">{fieldErrors.billing_grace_minutes}</p>
            )}
            <span className="text-[12px] text-gray-400 mt-0.5 block">超過預約在此分鐘內不加收，預設 10 分</span>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">計費單位（分鐘）</label>
            <select
              data-testid="billing-block-select"
              value={billingBlockMinutes}
              onChange={(e) => onChangeBillingBlockMinutes(parseInt(e.target.value, 10) || 30)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white"
            >
              <option value={15}>15 分鐘</option>
              <option value={30}>30 分鐘（預設）</option>
              <option value={60}>60 分鐘</option>
            </select>
            {fieldErrors.billing_block_minutes && (
              <p className="text-xs text-red-600 font-bold mt-1" data-testid="error-billing_block_minutes">{fieldErrors.billing_block_minutes}</p>
            )}
            <span className="text-[12px] text-gray-400 mt-0.5 block">每達到此區間加收 0.5 小時</span>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">換板寬限（分鐘）</label>
            <input
              type="number"
              data-testid="board-swap-grace-input"
              value={boardSwapGraceMinutes}
              onChange={(e) => onChangeBoardSwapGraceMinutes(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
            />
            {fieldErrors.board_swap_grace_minutes && (
              <p className="text-xs text-red-600 font-bold mt-1" data-testid="error-board_swap_grace_minutes">{fieldErrors.board_swap_grace_minutes}</p>
            )}
            <span className="text-[12px] text-gray-400 mt-0.5 block">10/30 換板時間取整寬限，預設 10 分</span>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">提早離開計費</label>
            <div className="flex items-center gap-4 pt-1">
              <label className="flex items-center gap-1.5 text-xs text-gray-700 cursor-pointer">
                <input
                  type="radio"
                  name="early_leave"
                  checked={earlyLeaveMode === 'booked'}
                  onChange={() => onChangeEarlyLeaveMode('booked')}
                  className="text-[#8B5B43] focus:ring-[#8B5B43]"
                />
                <span>照預約時數收（預設）</span>
              </label>
              <label className="flex items-center gap-1.5 text-xs text-gray-700 cursor-pointer">
                <input
                  type="radio"
                  name="early_leave"
                  checked={earlyLeaveMode === 'actual'}
                  onChange={() => onChangeEarlyLeaveMode('actual')}
                  className="text-[#8B5B43] focus:ring-[#8B5B43]"
                />
                <span>照實際時數收（最少 1 小時）</span>
              </label>
            </div>
            {fieldErrors.early_leave_mode && (
              <p className="text-xs text-red-600 font-bold mt-1" data-testid="error-early_leave_mode">{fieldErrors.early_leave_mode}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">整單金額預設怎麼分</label>
            <select
              value={defaultSplitMode}
              onChange={(e) => onChangeDefaultSplitMode(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white"
            >
              <option value="proportional">依金額比例（預設）</option>
              <option value="even">平均分攤</option>
              <option value="first">全算第 1 位</option>
            </select>
            {fieldErrors.default_split_mode && (
              <p className="text-xs text-red-600 font-bold mt-1" data-testid="error-default_split_mode">{fieldErrors.default_split_mode}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">收銀機起始零用金（元）</label>
            <input
              type="number"
              data-testid="cash-float-input"
              value={cashFloatAmount}
              onChange={(e) => onChangeCashFloatAmount(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
            />
            {fieldErrors.cash_float_amount && (
              <p className="text-xs text-red-600 font-bold mt-1" data-testid="error-cash_float_amount">{fieldErrors.cash_float_amount}</p>
            )}
            <span className="text-[12px] text-gray-400 mt-0.5 block">每日交班基準零用金額，預設 NT$2,000</span>
          </div>
        </div>

        <PaymentMethodsSection
          paymentMethods={paymentMethods}
          onChangePaymentMethods={onChangePaymentMethods}
          savedMethodKeys={savedMethodKeys}
          newPaymentMethodLabel={newPaymentMethodLabel}
          onChangeNewPaymentMethodLabel={onChangeNewPaymentMethodLabel}
          paymentMethodError={paymentMethodError}
          onChangePaymentMethodError={onChangePaymentMethodError}
          fieldErrors={fieldErrors}
          onAddPaymentMethod={onAddPaymentMethod}
        />

        <div className="flex justify-end pt-2">
          <button
            type="button"
            data-testid="save-billing-settings-btn"
            onClick={() => void onSaveAll()}
            disabled={saving}
            className="px-6 py-2.5 bg-[#8B5B43] hover:bg-[#724a35] text-white font-bold rounded-xl text-xs sm:text-sm shadow-xs transition-all disabled:opacity-50"
          >
            {saving ? '儲存中...' : '儲存結帳與計時設定'}
          </button>
        </div>
      </div>
    </fieldset>
  );
}
