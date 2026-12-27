import { Edit2, Layers } from 'lucide-react';
import type { PassPlanDto } from '../../../api/coupons';

export interface PassPlansTabProps {
  loading: boolean;
  canCouponWrite: boolean;
  passPlans: PassPlanDto[];
  onTogglePlanActive: (plan: PassPlanDto) => void;
  onEditPlan: (plan: PassPlanDto) => void;
}

const PASS_TYPE_LABELS: Record<string, string> = {
  TIME_PASS: '時數券',
  PUNCH_CARD: '計次卡',
  MONTHLY_PASS: '月票',
  DISCOUNT_VOUCHER: '折扣券'
};

export default function PassPlansTab({
  loading,
  canCouponWrite,
  passPlans,
  onTogglePlanActive,
  onEditPlan
}: PassPlansTabProps) {
  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-[#E8DEC8] p-5 shadow-2xs space-y-4">
        <div>
          <h3 className="font-extrabold text-base text-[#3E332B]">會員卡券方案範本</h3>
          <p className="text-xs text-[#8C8279] mt-0.5">
            定義時數券、計次卡與方案的結帳折抵規則（折抵方式、範圍與金額），由店員或系統發行給會員。
          </p>
        </div>

        {loading ? (
          <div className="py-12 text-center text-[#8C8279]">載入卡券方案中...</div>
        ) : passPlans.length === 0 ? (
          <div className="py-12 text-center text-[#8C8279]">
            <Layers className="w-10 h-10 mx-auto text-[#D5CFC9] mb-2" />
            <p className="font-bold text-[#3E332B]">尚未建立任何卡券方案</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {passPlans.map((plan) => {
              const effectLabels: Record<string, string> = {
                entry_hours: '每單位折 1 小時入場',
                entry_full: '每次折一位入場費',
                percent_off: '打折優惠',
                fixed_amount: `每次折固定金額 NT$${plan.checkout_value || 0}`
              };
              const effectText = plan.checkout_effect ? effectLabels[plan.checkout_effect] : undefined;
              return (
                <div
                  key={plan.id}
                  className={`rounded-2xl border p-5 shadow-2xs hover:shadow-warm transition-all relative flex flex-col justify-between ${
                    plan.is_active ? 'bg-white border-[#E8DEC8]' : 'bg-stone-50/70 border-stone-200 opacity-80'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2.5">
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#FAF7F2] text-[#8B5B43] border border-[#E8DEC8]">
                        {PASS_TYPE_LABELS[plan.pass_type] || plan.pass_type}
                      </span>
                      {!canCouponWrite && (
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                            plan.is_active
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-stone-100 text-stone-600 border-stone-200'
                          }`}
                        >
                          {plan.is_active ? '啟用中' : '已停用'}
                        </span>
                      )}
                    </div>

                    <h4 className="font-extrabold text-base text-[#3E332B]">{plan.name}</h4>
                    {plan.description && (
                      <p className="text-xs text-[#8C8279] mt-1 line-clamp-2">{plan.description}</p>
                    )}

                    <div className="mt-3.5 p-3 rounded-xl bg-[#FAF7F2] border border-[#E8DEC8]/80 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#8C8279] shrink-0">售價 / 額度</span>
                        <span className="font-extrabold text-[#3E332B] text-right font-mono">
                          NT$ {plan.price} / {plan.total_quota != null ? `${plan.total_quota} ${plan.unit_name || '次'}` : '不限次數'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#8C8279] shrink-0">折抵方式</span>
                        <span className="font-bold text-[#8B5B43] text-right">
                          {effectText || '依卡券類型（預設）'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#8C8279] shrink-0">折抵範圍</span>
                        <span className="font-medium text-[#3E332B] text-right">
                          {plan.checkout_scope === 'all' ? '入場＋智能板＋加購' : '只折入場'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#8C8279] shrink-0">有效期限</span>
                        <span className="font-medium text-[#3E332B] text-right">
                          {plan.valid_days ? `${plan.valid_days} 天` : '永久有效'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {canCouponWrite && (
                    <div className="mt-4 pt-3 border-t border-[#E8DEC8]/70 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onTogglePlanActive(plan)}
                        className={`text-xs font-bold px-2.5 py-1 rounded-lg border transition-colors inline-flex items-center gap-1.5 ${
                          plan.is_active
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100/70'
                            : 'bg-stone-100 text-stone-600 border-stone-200 hover:bg-stone-200'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            plan.is_active ? 'bg-emerald-600' : 'bg-stone-400'
                          }`}
                        />
                        <span>{plan.is_active ? '啟用中' : '已停用'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditPlan(plan)}
                        className="px-3 py-1 bg-white hover:bg-[#FAF7F2] text-[#8B5B43] border border-[#E8DEC8] rounded-lg text-xs font-bold transition-colors flex items-center gap-1"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>編輯</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
