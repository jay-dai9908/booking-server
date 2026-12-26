import { AlertTriangle } from 'lucide-react';
import ResponsivePanel from '../ResponsivePanel';
import ReasonChips from '../ReasonChips';
import MoneyInput from '../MoneyInput';
import Button from '../../customer/Button';
import type { ComputedPersonBill, PassRefundableItem, PaymentRecord } from '@shared/types/billing.js';

export interface SplitRefundModalProps {
  refundTarget: ComputedPersonBill | null;
  onCloseRefund: () => void;
  onConfirmRefund: () => void;
  loading: boolean;
  refundMethod: string;
  onSelectRefundMethod: (code: string) => void;
  refundMethodOptions: Array<{ code: string; label: string }>;
  passRefundableList: PassRefundableItem[];
  selectedPassRefundItem: PassRefundableItem | null;
  selectedPassRefundAmount: number;
  onSelectPassPaymentId: (id: number) => void;
  cashChargePaymentsForTarget: PaymentRecord[];
  selectedCashPaymentId: number | null;
  onSelectCashPaymentId: (id: number | null) => void;
  refundTargetMaxRefundable: number;
  actionAmount: number;
  onChangeActionAmount: (val: number) => void;
  actionReason: string;
  onChangeActionReason: (val: string) => void;
}

export function SplitRefundModal({
  refundTarget,
  onCloseRefund,
  onConfirmRefund,
  loading,
  refundMethod,
  onSelectRefundMethod,
  refundMethodOptions,
  passRefundableList,
  selectedPassRefundItem,
  selectedPassRefundAmount,
  onSelectPassPaymentId,
  cashChargePaymentsForTarget,
  selectedCashPaymentId,
  onSelectCashPaymentId,
  refundTargetMaxRefundable,
  actionAmount,
  onChangeActionAmount,
  actionReason,
  onChangeActionReason
}: SplitRefundModalProps) {
  if (!refundTarget) return null;

  return (
    <ResponsivePanel
      isOpen={Boolean(refundTarget)}
      onClose={onCloseRefund}
      title={`退款：第 ${refundTarget.person_no} 位`}
      subtitle={refundMethod === 'pass' ? `卡券可退 NT$${selectedPassRefundAmount}` : `已付 NT$${refundTargetMaxRefundable}`}
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onCloseRefund}>
            取消
          </Button>
          <Button
            variant="danger"
            size="sm"
            data-testid="confirm-refund-btn"
            onClick={onConfirmRefund}
            loading={loading}
            disabled={refundMethod === 'pass' && (!selectedPassRefundItem || selectedPassRefundItem.remaining_units <= 0)}
          >
            確認退款 NT${refundMethod === 'pass' ? selectedPassRefundAmount : actionAmount}
          </Button>
        </div>
      }
    >
      <div className="space-y-3 py-2">
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 text-[12px] text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-700 flex-shrink-0 mt-0.5" />
          <span>退款會記到帳務的異動紀錄，訂單狀態變成「有退款」。</span>
        </div>

        <div className="space-y-1.5">
          <label className="block text-[12px] font-bold text-sg-ink">退款方式</label>
          <div className="grid grid-cols-2 gap-2">
            {refundMethodOptions.map((opt) => {
              const isSelected = refundMethod === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  data-testid={`refund-method-${opt.code}`}
                  onClick={() => onSelectRefundMethod(opt.code)}
                  className={`min-h-[40px] p-2 rounded-xl border text-[13px] font-bold flex items-center justify-center text-center transition active:scale-[0.98] ${
                    isSelected
                      ? 'bg-sg-brown text-white border-sg-brown shadow-sm'
                      : 'bg-sg-paper text-sg-ink border-sg-line hover:border-sg-muted hover:bg-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {refundMethod === 'pass' ? (
          <div className="space-y-2.5">
            <label className="block text-[12px] font-bold text-sg-ink">選擇要退回的卡券付款</label>
            <div className="space-y-1.5">
              {passRefundableList.map((pr) => {
                const isPassSelected = selectedPassRefundItem?.payment_id === pr.payment_id;
                const isFullyRefunded = pr.remaining_units <= 0;
                const itemServerVal = isFullyRefunded
                  ? 0
                  : Math.round((pr.value * pr.remaining_units) / pr.units);
                return (
                  <button
                    key={pr.payment_id}
                    type="button"
                    disabled={isFullyRefunded}
                    data-testid={`refund-pass-option-${pr.payment_id}`}
                    onClick={() => onSelectPassPaymentId(pr.payment_id)}
                    className={`w-full text-left p-2.5 rounded-xl border transition flex items-center justify-between text-[12px] ${
                      isFullyRefunded
                        ? 'bg-sg-paper/50 border-sg-line/60 text-sg-muted opacity-60 cursor-not-allowed'
                        : isPassSelected
                          ? 'bg-sg-brown-soft border-sg-brown text-sg-ink'
                          : 'bg-white border-sg-line hover:border-sg-muted text-sg-ink'
                    }`}
                  >
                    <div>
                      <div className="font-bold">{pr.plan_name}</div>
                      <div className="text-[11px] text-sg-muted mt-0.5">
                        使用 {pr.units} 單位 · 已退 {pr.units_refunded} 單位{isFullyRefunded ? '（已全退）' : ` · 可退 ${pr.remaining_units} 單位`}
                      </div>
                    </div>
                    <span className="font-bold font-num text-sg-brown">NT${itemServerVal}</span>
                  </button>
                );
              })}
            </div>
            <div>
              <label className="block text-[12px] font-bold text-sg-ink mb-1">退回金額（伺服器依紀錄試算）</label>
              <input
                type="text"
                readOnly
                data-testid="refund-pass-readonly-amount"
                value={`NT$${selectedPassRefundAmount}`}
                className="w-full px-3 py-2 rounded-xl border border-sg-line bg-sg-paper text-[14px] font-bold font-num text-sg-ink cursor-not-allowed"
              />
            </div>
          </div>
        ) : (
          <div>
            {cashChargePaymentsForTarget.length >= 2 && (
              <div className="mb-2.5">
                <label className="block text-[12px] font-bold text-sg-ink mb-1">退哪一筆收款</label>
                <select
                  data-testid="refund-target-payment-select"
                  value={selectedCashPaymentId || ''}
                  onChange={(e) => onSelectCashPaymentId(Number(e.target.value) || null)}
                  className="w-full px-3 py-2 rounded-xl border border-sg-line bg-white text-[13px] font-medium"
                >
                  {[...cashChargePaymentsForTarget].reverse().map((pay) => (
                    <option key={pay.id} value={pay.id}>
                      {pay.payment_no} · {pay.method} · NT${pay.amount}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <label className="block text-[12px] font-bold text-sg-ink mb-1">退款金額</label>
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <MoneyInput value={actionAmount} onChange={onChangeActionAmount} />
              </div>
              <button
                type="button"
                data-testid="refund-full-amount-btn"
                onClick={() => onChangeActionAmount(refundTargetMaxRefundable)}
                className="min-h-[44px] px-3 rounded-xl border border-sg-line bg-white hover:bg-sg-paper text-sg-ink text-[12px] font-bold whitespace-nowrap active:scale-[0.98] transition"
              >
                全額 NT${refundTargetMaxRefundable}
              </button>
            </div>
            <div className="text-[12px] text-sg-muted mt-1">最多可退 NT${refundTargetMaxRefundable}</div>
          </div>
        )}

        <div className="space-y-1.5">
          <label className="block text-[12px] font-bold text-sg-ink">退款原因</label>
          <ReasonChips
            presets={['客人提前離場', '操作失誤多收', '作品未完成退費']}
            value={actionReason}
            onChange={onChangeActionReason}
            label=""
          />
          <input
            type="text"
            value={actionReason}
            onChange={(e) => onChangeActionReason(e.target.value)}
            placeholder="請填寫退款原因..."
            className="w-full px-3 py-2 rounded-xl border border-sg-line text-[13px]"
          />
        </div>
      </div>
    </ResponsivePanel>
  );
}
