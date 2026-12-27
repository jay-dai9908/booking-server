import type { Dispatch, FormEvent, SetStateAction } from 'react';
import { Layers, Tag, X } from 'lucide-react';
import type { PassPlanDto } from '../../../api/coupons';
import type { PlanFormState } from './couponsTypes';

export interface PassPlanModalProps {
  isOpen: boolean;
  editingPlan: PassPlanDto | null;
  planForm: PlanFormState;
  setPlanForm: Dispatch<SetStateAction<PlanFormState>>;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
}

export default function PassPlanModal({
  isOpen,
  editingPlan,
  planForm,
  setPlanForm,
  onClose,
  onSubmit
}: PassPlanModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-xs" onClick={onClose} />
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden relative z-10 flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200">
        <div className="px-6 py-4.5 bg-[#FAF7F2] border-b border-[#E8DEC8] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-white border border-[#E8DEC8] flex items-center justify-center text-[#8B5B43]">
              <Layers className="w-4 h-4" />
            </div>
            <h3 className="font-extrabold text-lg text-[#3E332B]">
              {editingPlan ? '編輯卡券方案' : '新增卡券方案'}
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
          {editingPlan && (
            <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-900">
              修改只影響之後發出的卡券（已發出的卡券保留原本剩餘額度與效期）。
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-[#3E332B] block mb-1">
                方案名稱 *
              </label>
              <input
                type="text"
                required
                value={planForm.name}
                onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
                placeholder="例如: 平日10小時券、單次暢遊卡"
                className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[#3E332B] block mb-1">
                卡券類型 *
              </label>
              <select
                value={planForm.pass_type}
                onChange={(e) => setPlanForm({ ...planForm, pass_type: e.target.value })}
                className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
              >
                <option value="TIME_PASS">時數券 (TIME_PASS)</option>
                <option value="PUNCH_CARD">次數卡 (PUNCH_CARD)</option>
                <option value="MONTHLY_PASS">月票 (MONTHLY_PASS)</option>
                <option value="DISCOUNT_VOUCHER">折扣券 (DISCOUNT_VOUCHER)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">售價 ($) *</label>
              <input
                type="number"
                min="0"
                required
                value={planForm.price}
                onChange={(e) => setPlanForm({ ...planForm, price: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
              />
            </div>
            <div>
              <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">參考原價 ($)</label>
              <input
                type="number"
                min="0"
                value={planForm.original_value}
                onChange={(e) => setPlanForm({ ...planForm, original_value: e.target.value })}
                placeholder="無則留空"
                className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
              />
            </div>
            <div>
              <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">
                額度 {planForm.pass_type === 'MONTHLY_PASS' || planForm.pass_type === 'TIME_PASS' ? '（選填）' : '*'}
              </label>
              <input
                type="number"
                min="1"
                required={planForm.pass_type !== 'MONTHLY_PASS' && planForm.pass_type !== 'TIME_PASS'}
                value={planForm.total_quota}
                onChange={(e) => setPlanForm({ ...planForm, total_quota: e.target.value })}
                placeholder={planForm.pass_type === 'MONTHLY_PASS' || planForm.pass_type === 'TIME_PASS' ? '不限次數可留空' : ''}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
              />
            </div>
            <div>
              <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">單位名稱 *</label>
              <input
                type="text"
                required
                maxLength={4}
                value={planForm.unit_name}
                onChange={(e) => setPlanForm({ ...planForm, unit_name: e.target.value })}
                placeholder="小時 / 次 / 天"
                className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-[#3E332B] block mb-1">適用日期限制</label>
              <select
                value={planForm.day_restriction}
                onChange={(e) => setPlanForm({ ...planForm, day_restriction: e.target.value })}
                className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B]"
              >
                <option value="ALL">全日通用 (平日+假日)</option>
                <option value="WEEKDAY_ONLY">僅限平日使用</option>
                <option value="WEEKEND_ONLY">僅限週末假日使用</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-[#3E332B] block mb-1">有效天數 (發行日起算)</label>
              <input
                type="number"
                min="1"
                value={planForm.valid_days}
                onChange={(e) => setPlanForm({ ...planForm, valid_days: e.target.value })}
                placeholder="永久有效請留空"
                className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B]"
              />
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#FAF0ED] border border-[#F2D6CD] space-y-3">
            <div className="flex items-center gap-2">
              <Tag className="w-4 h-4 text-[#C25E3E]" />
              <span className="text-xs font-extrabold text-[#3E332B]">結帳時怎麼折抵 (Section 3.9)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">折抵方式</label>
                <select
                  value={planForm.checkout_effect}
                  onChange={(e) => setPlanForm({ ...planForm, checkout_effect: e.target.value })}
                  className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
                >
                  <option value="">依卡券類型（預設）</option>
                  <option value="entry_hours">每單位折 1 小時入場</option>
                  <option value="entry_full">每次折一位的入場費</option>
                  <option value="percent_off">打折</option>
                  <option value="fixed_amount">每次折固定金額</option>
                </select>
              </div>
              <div>
                <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">折抵範圍</label>
                <select
                  value={planForm.checkout_scope}
                  onChange={(e) => setPlanForm({ ...planForm, checkout_scope: e.target.value })}
                  className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
                >
                  <option value="entry">只折入場</option>
                  <option value="all">入場、智能板、加購都折</option>
                </select>
              </div>
            </div>

            {planForm.checkout_effect === 'fixed_amount' && (
              <div>
                <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">每次折固定金額 ($) *</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={planForm.checkout_value}
                  onChange={(e) => setPlanForm({ ...planForm, checkout_value: e.target.value })}
                  placeholder="例如: 100 代表每次核銷折 NT$100"
                  className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
                />
              </div>
            )}
          </div>

          <div>
            <label className="text-xs font-bold text-[#3E332B] block mb-1">方案說明</label>
            <textarea
              rows={2}
              value={planForm.description}
              onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
              placeholder="顯示於前台或會員中心之卡券權益說明..."
              className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs text-[#3E332B]"
            />
          </div>

          <div className="pt-2 border-t border-[#E8DEC8] flex items-center justify-between">
            <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-[#3E332B]">
              <input
                type="checkbox"
                checked={planForm.is_active}
                onChange={(e) => setPlanForm({ ...planForm, is_active: e.target.checked })}
                className="rounded border-[#E8DEC8] text-[#8B5B43] focus:ring-[#8B5B43]"
              />
              <span>即刻啟用方案（可在會員中心發行）</span>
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
              {editingPlan ? '儲存變更' : '確認建立方案'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
