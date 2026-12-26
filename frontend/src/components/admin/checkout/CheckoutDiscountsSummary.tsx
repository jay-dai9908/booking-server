import { Plus } from 'lucide-react';
import Button from '../../customer/Button';
import MoneyInput from '../MoneyInput';
import ReasonChips from '../ReasonChips';
import type { BillDraft, ComputedBill, ComputedPersonBill } from '@shared/types/billing.js';
import type { CheckoutBillData } from './checkoutTypes';
import { isPersonUnlimitedMode } from './checkoutTypes';

export interface CheckoutDiscountsCardProps {
  canCouponWrite: boolean;
  billData: CheckoutBillData | null;
  draftState: BillDraft | null;
  promoInput: string;
  promoError: string;
  isValidatingPromo: boolean;
  onChangePromoInput: (val: string) => void;
  onValidatePromo: (code?: string) => void;
  onRemovePromo: (code: string) => void;
  onOpenQuickPromoModal: () => void;
}

export function CheckoutDiscountsCard({
  canCouponWrite,
  billData,
  draftState,
  promoInput,
  promoError,
  isValidatingPromo,
  onChangePromoInput,
  onValidatePromo,
  onRemovePromo,
  onOpenQuickPromoModal
}: CheckoutDiscountsCardProps) {
  return (
    <div className="p-4 rounded-2xl border border-sg-line bg-white shadow-sm space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[14px] font-bold text-sg-ink">優惠券與折扣碼</h3>
        {canCouponWrite && (
          <button
            type="button"
            data-testid="add-quick-pos-promo-btn"
            onClick={onOpenQuickPromoModal}
            className="text-[12px] font-bold text-sg-brown hover:text-sg-brown-dark hover:underline flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            新增櫃檯優惠
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {(billData?.quick_promos || []).map((qp) => (
          <button
            key={qp.id}
            type="button"
            onClick={() => onValidatePromo(qp.code)}
            className="px-2.5 py-1 rounded-xl border border-sg-line bg-sg-paper/60 hover:bg-sg-brown-soft hover:border-sg-brown text-[12px] font-bold text-sg-ink"
          >
            {qp.name}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <input
          type="text"
          value={promoInput}
          onChange={(e) => onChangePromoInput(e.target.value)}
          placeholder="輸入折扣碼，例如 VIP2026"
          className="flex-1 px-3 py-1.5 rounded-xl border border-sg-line text-[13px] uppercase"
        />
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onValidatePromo()}
          loading={isValidatingPromo}
        >
          驗證套用
        </Button>
      </div>
      {promoError && <div className="text-[12px] text-sg-danger font-bold">{promoError}</div>}

      {(draftState?.order_promos || []).length > 0 && (
        <div className="space-y-1.5 pt-2 border-t border-sg-line">
          <span className="text-[11px] font-bold text-sg-muted uppercase">已套用優惠</span>
          {(draftState?.order_promos || []).map((p) => (
            <div
              key={p.code}
              className="flex items-center justify-between p-2 rounded-xl bg-sg-peach-soft text-sg-peach text-[12px] font-bold"
            >
              <span>{p.name} ({p.code})</span>
              <button
                type="button"
                disabled={isValidatingPromo}
                onClick={() => onRemovePromo(p.code)}
                className="hover:underline text-[11px] disabled:opacity-50"
              >
                移除
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function CheckoutManualDiscountCard({
  draftState,
  onChangeSplitMode,
  onManualDiscountChange
}: {
  draftState: BillDraft | null;
  onChangeSplitMode: (mode: 'proportional' | 'even' | 'first') => void;
  onManualDiscountChange: (amount: number, reason?: string | null) => void;
}) {
  return (
    <div className="p-4 rounded-2xl border border-sg-line bg-white shadow-sm space-y-3">
      <h3 className="text-[14px] font-bold text-sg-ink">店員手動折讓與分攤</h3>

      <div>
        <span className="text-[11px] text-sg-muted block mb-1">整單折扣分攤方式</span>
        <div className="grid grid-cols-3 gap-1.5">
          {([
            { key: 'proportional', label: '依金額比例' },
            { key: 'even', label: '平均分攤' },
            { key: 'first', label: '全算第 1 位' }
          ] as const).map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => onChangeSplitMode(m.key)}
              className={`py-1 rounded-xl text-[11px] font-bold border transition ${
                (draftState?.split_mode || 'proportional') === m.key
                  ? 'bg-sg-brown text-white border-sg-brown'
                  : 'bg-sg-paper text-sg-ink border-sg-line'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <MoneyInput
          label="手動折讓金額"
          value={draftState?.manual_discount?.amount || 0}
          onChange={(val: number) => onManualDiscountChange(val, draftState?.manual_discount?.reason)}
        />
        <div className="pt-2">
          <ReasonChips
            presets={['熟客優惠', '設備問題', '抹零']}
            value={draftState?.manual_discount?.reason || '熟客優惠'}
            onChange={(r: string) => onManualDiscountChange(draftState?.manual_discount?.amount || 0, r)}
          />
        </div>
      </div>
    </div>
  );
}

export function CheckoutSummarySection({
  bill,
  persons,
  draftState,
  netDue,
  onOpenOverrideModal,
  onChangeNote
}: {
  bill: Partial<ComputedBill>;
  persons: ComputedPersonBill[];
  draftState: BillDraft | null;
  netDue: number;
  onOpenOverrideModal: () => void;
  onChangeNote: (note: string) => void;
}) {
  return (
    <div className="p-5 rounded-2xl border border-sg-line bg-sg-paper/40 space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div className="space-y-2 text-[13px]">
          <h4 className="font-bold text-sg-ink text-[14px]">整單費用結算</h4>
          <div className="flex justify-between text-sg-muted">
            <span>入場人時合計</span>
            <span className="font-num">
              NT${bill.summary?.entry_total ?? bill.order_summary?.entry_total ?? persons.reduce((s, p) => s + (p.entry?.amount || 0), 0)}
            </span>
          </div>
          <div className="flex justify-between text-sg-muted">
            <span>智能板租借</span>
            <span className="font-num">
              NT${bill.summary?.board_total ?? bill.order_summary?.board_total ?? persons.reduce((s, p) => s + (p.board?.amount || 0), 0)}
            </span>
          </div>
          <div className="flex justify-between text-sg-muted">
            <span>加購品項</span>
            <span data-testid="workbench-addons-total" className="font-num">
              NT${bill.summary?.addons_total ?? bill.order_summary?.addon_total ?? 0}
            </span>
          </div>
          {(draftState?.manual_discount?.amount ?? 0) > 0 && (
            <div className="flex justify-between text-sg-brown font-bold">
              <span>手動折讓（{draftState?.manual_discount?.reason}）</span>
              <span className="font-num">-NT${draftState?.manual_discount?.amount}</span>
            </div>
          )}
          {draftState?.total_override && (
            <div className="flex justify-between text-sg-peach font-bold">
              <span>直接改應收（{draftState.total_override.reason}）</span>
              <span className="font-num">NT${draftState.total_override.amount}</span>
            </div>
          )}
          <div className="pt-2 border-t border-sg-line flex items-baseline justify-between">
            <div className="flex items-center gap-2">
              <span className="text-[16px] font-bold text-sg-ink">整單應收總額</span>
              <button
                type="button"
                onClick={onOpenOverrideModal}
                className="text-[11px] text-sg-brown hover:underline font-bold"
              >
                直接改應收金額
              </button>
            </div>
            <span className="text-[22px] font-bold text-sg-ink font-num">NT${bill.total_amount ?? netDue}</span>
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-[12px] font-bold text-sg-muted mb-1">收據備註（會印在收據上）</label>
            <textarea
              value={draftState?.note || ''}
              onChange={(e) => onChangeNote(e.target.value)}
              placeholder="選填，例如：特別包場、自備材料..."
              rows={2}
              className="w-full px-3 py-2 rounded-xl border border-sg-line text-[13px]"
            />
          </div>

          <div className="p-3 rounded-xl bg-white border border-sg-line text-[12px]">
            <span className="text-sg-muted block text-[11px]">會員時數累計（結帳後自動寫入）</span>
            <span className="font-bold text-sg-ink">
              計時 {persons.reduce((s, p) => s + (p.entry?.hours || 0), 0)} 人時 · 不限時{' '}
              {persons.filter((p) => isPersonUnlimitedMode(p, draftState)).length} 人次
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
