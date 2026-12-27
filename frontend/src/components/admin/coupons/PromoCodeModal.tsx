import type { Dispatch, FormEvent, SetStateAction } from 'react';
import { Tag, Ticket, X } from 'lucide-react';
import type { PromoCodeDto } from '../../../api/coupons';
import { parsePercentInput, formatPercentConversionHint } from '../../../utils/promoPercent';
import { DISCOUNT_TYPE_CONFIG, type PromoFormState } from './couponsTypes';

export interface PromoCodeModalProps {
  isOpen: boolean;
  editingPromo: PromoCodeDto | null;
  promoForm: PromoFormState;
  setPromoForm: Dispatch<SetStateAction<PromoFormState>>;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
}

export default function PromoCodeModal({
  isOpen,
  editingPromo,
  promoForm,
  setPromoForm,
  onClose,
  onSubmit
}: PromoCodeModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-xs" onClick={onClose} />
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden relative z-10 flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200">
        <div className="px-6 py-4.5 bg-[#FAF7F2] border-b border-[#E8DEC8] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-white border border-[#E8DEC8] flex items-center justify-center text-[#8B5B43]">
              <Ticket className="w-4 h-4" />
            </div>
            <h3 className="font-extrabold text-lg text-[#3E332B]">
              {editingPromo ? '編輯優惠券 / 折扣碼' : '新增優惠券 / 折扣碼'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#8C8279] hover:text-[#3E332B] rounded-full hover:bg-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="p-6 overflow-y-auto space-y-5 flex-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-[#3E332B] block mb-1">
                優惠代碼 (Code) *
              </label>
              <input
                type="text"
                required
                value={promoForm.code}
                onChange={(e) => setPromoForm({ ...promoForm, code: e.target.value.toUpperCase() })}
                placeholder="例如: CHECKIN50, VIP10OFF"
                className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-mono font-bold uppercase text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
              />
              <p className="text-[12px] text-[#8C8279] mt-1">顧客線上輸入或櫃檯輸入之代號，英數字自動轉大寫</p>
            </div>

            <div>
              <label className="text-xs font-bold text-[#3E332B] block mb-1">
                顯示名稱 (Title) *
              </label>
              <input
                type="text"
                required
                value={promoForm.name}
                onChange={(e) => setPromoForm({ ...promoForm, name: e.target.value })}
                placeholder="例如: IG拍照打卡折50元、雙人同行9折"
                className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
              />
              <p className="text-[12px] text-[#8C8279] mt-1">顯示於預約單明細、結帳單與 POS 快捷按鈕</p>
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-[#3E332B] block mb-1">說明與備註</label>
            <textarea
              rows={2}
              value={promoForm.description}
              onChange={(e) => setPromoForm({ ...promoForm, description: e.target.value })}
              placeholder="補充說明活動規則、出示憑證或適用條件..."
              className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-[#3E332B] block mb-1">適用通路渠道</label>
              <select
                value={promoForm.channel}
                onChange={(e) => setPromoForm({ ...promoForm, channel: e.target.value })}
                className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
              >
                <option value="all">全通路通用（線上顧客預約 + 櫃檯現場結帳）</option>
                <option value="online">僅限線上顧客預約（LINE 預約時輸入）</option>
                <option value="pos">僅限現場櫃檯（店員結帳時套用）</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-[#3E332B] block mb-1">平假日適用限制</label>
              <select
                value={promoForm.day_type_limit}
                onChange={(e) => setPromoForm({ ...promoForm, day_type_limit: e.target.value })}
                className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
              >
                <option value="all">平假日皆適用</option>
                <option value="weekday">僅限平日（週一至週五）</option>
                <option value="weekend">僅限假日（週六、週日）</option>
              </select>
            </div>
          </div>

          <div className="bg-[#FAF7F2] p-4 rounded-2xl border border-[#E8DEC8] space-y-3">
            <div className="text-xs font-black text-[#8B5B43] flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5" />
              <span>折扣計算方式與數值設定</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">折扣類型</label>
                <select
                  data-testid="coupon-discount-type-select"
                  value={promoForm.discount_type}
                  onChange={(e) => setPromoForm({ ...promoForm, discount_type: e.target.value })}
                  className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
                >
                  <option value="fixed_order">整單折抵固定金額 ($)</option>
                  <option value="fixed_per_pax">依人數每人折抵 ($)</option>
                  <option value="percentage">百分比折抵 (打幾折 / 折 %)</option>
                  <option value="free_hours">贈送免費時數 (小時)</option>
                </select>
              </div>

              {promoForm.discount_type === 'percentage' ? (
                <div>
                  <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">輸入方式與折數</label>
                  <div className="flex gap-1 mb-1.5">
                    <button
                      type="button"
                      data-testid="coupon-pct-mode-zhe"
                      onClick={() =>
                        setPromoForm((prev) => ({
                          ...prev,
                          percent_mode: 'zhe',
                          percent_input: prev.percent_mode === 'zhe' ? prev.percent_input : '9'
                        }))
                      }
                      className={`flex-1 py-1 px-2 rounded-lg text-[11px] font-bold border ${
                        promoForm.percent_mode === 'zhe'
                          ? 'bg-[#8B5B43] text-white border-[#8B5B43]'
                          : 'bg-white text-[#3E332B] border-[#E8DEC8]'
                      }`}
                    >
                      打幾折
                    </button>
                    <button
                      type="button"
                      data-testid="coupon-pct-mode-pct"
                      onClick={() =>
                        setPromoForm((prev) => ({
                          ...prev,
                          percent_mode: 'pct',
                          percent_input: prev.percent_mode === 'pct' ? prev.percent_input : '10'
                        }))
                      }
                      className={`flex-1 py-1 px-2 rounded-lg text-[11px] font-bold border ${
                        promoForm.percent_mode === 'pct'
                          ? 'bg-[#8B5B43] text-white border-[#8B5B43]'
                          : 'bg-white text-[#3E332B] border-[#E8DEC8]'
                      }`}
                    >
                      折掉幾 %
                    </button>
                  </div>
                  <input
                    type="number"
                    required
                    data-testid="coupon-pct-value-input"
                    min="1"
                    max={promoForm.percent_mode === 'zhe' ? '9.9' : '99'}
                    step={promoForm.percent_mode === 'zhe' ? '0.1' : '1'}
                    value={promoForm.percent_input}
                    onChange={(e) => setPromoForm({ ...promoForm, percent_input: e.target.value })}
                    placeholder={promoForm.percent_mode === 'zhe' ? '例：9 或 8.5' : '例：10 或 60'}
                    className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-black text-[#8B5B43]"
                  />
                </div>
              ) : (
                <div>
                  <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">
                    折抵數值 ({DISCOUNT_TYPE_CONFIG[promoForm.discount_type]?.unit})
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={promoForm.discount_value}
                    onChange={(e) => setPromoForm({ ...promoForm, discount_value: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-black text-[#8B5B43]"
                  />
                </div>
              )}

              <div>
                <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">
                  單筆最高折抵上限 ($，選填)
                </label>
                <input
                  type="number"
                  min="0"
                  value={promoForm.max_discount_amount}
                  onChange={(e) => setPromoForm({ ...promoForm, max_discount_amount: e.target.value })}
                  placeholder="無上限請留空"
                  className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
                />
              </div>
            </div>

            {promoForm.discount_type === 'percentage' && (
              <div data-testid="coupon-pct-conversion-hint" className="text-[12px] font-bold text-[#8B5B43]">
                {(() => {
                  const parsed = parsePercentInput({ mode: promoForm.percent_mode, value: promoForm.percent_input });
                  return parsed.valid
                    ? formatPercentConversionHint(parsed.percent_off, 600)
                    : parsed.error;
                })()}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">最低人數門檻</label>
              <input
                type="number"
                min="1"
                value={promoForm.min_pax}
                onChange={(e) => setPromoForm({ ...promoForm, min_pax: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
              />
            </div>

            <div>
              <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">最低預約時數</label>
              <input
                type="number"
                min="1"
                value={promoForm.min_hours}
                onChange={(e) => setPromoForm({ ...promoForm, min_hours: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
              />
            </div>

            <div>
              <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">最低消費門檻 ($)</label>
              <input
                type="number"
                min="0"
                value={promoForm.min_amount}
                onChange={(e) => setPromoForm({ ...promoForm, min_amount: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
              />
            </div>

            <div>
              <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">方案限制</label>
              <select
                value={promoForm.mode_limit}
                onChange={(e) => setPromoForm({ ...promoForm, mode_limit: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
              >
                <option value="all">全方案適用</option>
                <option value="hourly">僅一般計時</option>
                <option value="unlimited">僅不限時方案</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">總使用次數上限</label>
              <input
                type="number"
                min="1"
                value={promoForm.max_uses}
                onChange={(e) => setPromoForm({ ...promoForm, max_uses: e.target.value })}
                placeholder="無上限留空"
                className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
              />
            </div>

            <div>
              <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">每位會員限用次數</label>
              <input
                type="number"
                min="1"
                value={promoForm.max_uses_per_user}
                onChange={(e) => setPromoForm({ ...promoForm, max_uses_per_user: e.target.value })}
                placeholder="無限制留空"
                className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
              />
            </div>

            <div>
              <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">開始生效日期</label>
              <input
                type="date"
                value={promoForm.start_date}
                onChange={(e) => setPromoForm({ ...promoForm, start_date: e.target.value })}
                className="w-full px-2 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs text-[#3E332B]"
              />
            </div>

            <div>
              <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">截止日期</label>
              <input
                type="date"
                value={promoForm.end_date}
                onChange={(e) => setPromoForm({ ...promoForm, end_date: e.target.value })}
                className="w-full px-2 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs text-[#3E332B]"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-[#E8DEC8] flex flex-wrap items-center justify-between gap-4">
            <label className="flex items-center gap-2 cursor-pointer text-xs font-extrabold text-amber-900">
              <input
                type="checkbox"
                checked={promoForm.is_pos_quick_select}
                onChange={(e) => setPromoForm({ ...promoForm, is_pos_quick_select: e.target.checked })}
                className="rounded border-[#E8DEC8] text-[#8B5B43] focus:ring-[#8B5B43]"
              />
              <span>設為 POS 現場結帳快捷鍵（店員可在結帳頁面一鍵點擊帶入）</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-[#3E332B]">
              <input
                type="checkbox"
                checked={promoForm.is_active}
                onChange={(e) => setPromoForm({ ...promoForm, is_active: e.target.checked })}
                className="rounded border-[#E8DEC8] text-[#8B5B43] focus:ring-[#8B5B43]"
              />
              <span>即刻啟用生效</span>
            </label>
          </div>

          <div className="pt-4 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white hover:bg-[#FAF7F2] text-[#6D5D52] text-xs font-bold rounded-xl border border-[#E8DEC8] transition-colors"
            >
              取消
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-[#8B5B43] hover:bg-[#7A4F3A] text-white text-xs font-bold rounded-xl shadow-xs transition-colors"
            >
              {editingPromo ? '儲存變更' : '確認建立優惠券'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
