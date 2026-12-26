import ResponsivePanel from '../ResponsivePanel';
import ConfirmPanel from '../ConfirmPanel';
import ReasonChips from '../ReasonChips';
import Button from '../../customer/Button';
import type { ActiveAfterPaymentBoard, PaymentRecord } from '@shared/types/billing.js';

export interface SplitReasonChipsProps {
  presets: string[];
  value: string;
  onChange: (val: string) => void;
  label?: string;
  required?: boolean;
}

export interface SplitVoidModalProps {
  showWaiveModal: boolean;
  onCloseWaiveModal: () => void;
  selectedPersonNos: number[];
  netCashDue: number;
  actionReason: string;
  onChangeActionReason: (val: string) => void;
  loading: boolean;
  onWaive: () => void;
  voidTargetPayment: PaymentRecord | null;
  onCloseVoidModal: () => void;
  onVoidPayment: () => void;
  voidLockedTarget: PaymentRecord | null;
  onCloseVoidLocked: () => void;
  onSwitchVoidLockedToRefund: (pay: PaymentRecord) => void;
  showMarkUnpaidModal: boolean;
  onCloseMarkUnpaid: () => void;
  unpaidReason: string;
  onChangeUnpaidReason: (val: string) => void;
  unpaidLoading: boolean;
  onMarkUnpaid: () => void;
  settleBoardTarget: ActiveAfterPaymentBoard | null;
  onCloseSettleBoard: () => void;
  settleBoardLoading: boolean;
  onSettleBoardNow: () => void;
  toastMsg: string | null;
}

export function SplitVoidModal({
  showWaiveModal,
  onCloseWaiveModal,
  selectedPersonNos,
  netCashDue,
  actionReason,
  onChangeActionReason,
  loading,
  onWaive,
  voidTargetPayment,
  onCloseVoidModal,
  onVoidPayment,
  voidLockedTarget,
  onCloseVoidLocked,
  onSwitchVoidLockedToRefund,
  showMarkUnpaidModal,
  onCloseMarkUnpaid,
  unpaidReason,
  onChangeUnpaidReason,
  unpaidLoading,
  onMarkUnpaid,
  settleBoardTarget,
  onCloseSettleBoard,
  settleBoardLoading,
  onSettleBoardNow,
  toastMsg
}: SplitVoidModalProps) {
  return (
    <>
      {showWaiveModal && (
        <ResponsivePanel
          isOpen={showWaiveModal}
          onClose={onCloseWaiveModal}
          title="免收帳款"
          subtitle={`第 ${selectedPersonNos.join('、')} 位 · 金額 NT$${netCashDue}`}
          footer={
            <div className="flex items-center justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={onCloseWaiveModal}>
                取消
              </Button>
              <Button variant="danger" size="sm" onClick={onWaive} loading={loading}>
                確認免收
              </Button>
            </div>
          }
        >
          <div className="space-y-3 py-2">
            <span className="text-[12px] font-bold text-sg-muted uppercase tracking-wider block">免收原因</span>
            <ReasonChips
              presets={['店家招待', '體驗滿額折扣', '熟客招待', '客訴補償']}
              value={actionReason}
              onChange={onChangeActionReason}
              label=""
            />
            <input
              type="text"
              value={actionReason}
              onChange={(e) => onChangeActionReason(e.target.value)}
              placeholder="請填寫或選擇免收原因..."
              className="w-full px-3 py-2 rounded-xl border border-sg-line text-[13px]"
            />
          </div>
        </ResponsivePanel>
      )}

      {voidTargetPayment && (
        <ConfirmPanel
          isOpen={Boolean(voidTargetPayment)}
          onClose={onCloseVoidModal}
          onConfirm={onVoidPayment}
          title="確認作廢收款"
          message={`確定要作廢收款 ${voidTargetPayment.payment_no} (NT$${voidTargetPayment.amount}) 嗎？作廢後不可復原。`}
          danger={true}
          loading={loading}
          disabled={!actionReason?.trim()}
        >
          <div className="space-y-2.5">
            <ReasonChips
              presets={['收錯方式', '收錯金額', '重複收款', '客人改單']}
              value={actionReason}
              onChange={onChangeActionReason}
              label="作廢原因"
              required={true}
            />
            <input
              type="text"
              data-testid="void-reason-input"
              value={actionReason}
              onChange={(e) => onChangeActionReason(e.target.value)}
              placeholder="請填寫作廢原因..."
              className="w-full px-3 py-2 rounded-xl border border-sg-line text-[13px] text-sg-ink bg-white focus:outline-none focus:border-sg-brown"
            />
          </div>
        </ConfirmPanel>
      )}

      {voidLockedTarget && (
        <ResponsivePanel
          isOpen={Boolean(voidLockedTarget)}
          onClose={onCloseVoidLocked}
          title="無法作廢此筆收款"
          footer={
            <div className="flex items-center justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={onCloseVoidLocked}>
                關閉
              </Button>
              <Button
                variant="primary"
                size="sm"
                data-testid="switch-to-refund-btn"
                onClick={() => onSwitchVoidLockedToRefund(voidLockedTarget)}
              >
                改用退款
              </Button>
            </div>
          }
        >
          <div className="py-2 text-[13px] text-sg-ink font-medium" data-testid="void-locked-message">
            已跨日或已交班，請用退款
          </div>
        </ResponsivePanel>
      )}

      <ConfirmPanel
        isOpen={showMarkUnpaidModal}
        onClose={onCloseMarkUnpaid}
        onConfirm={onMarkUnpaid}
        title="標記未結帳？"
        message="將作廢此預約的所有收款紀錄並重設為未結帳狀態，此動作將記入帳務異動紀錄。"
        danger={true}
        loading={unpaidLoading}
        disabled={!unpaidReason?.trim()}
      >
        <ReasonChips
          presets={['收錯訂單']}
          value={unpaidReason}
          onChange={onChangeUnpaidReason}
          label="原因"
          required={true}
        />
      </ConfirmPanel>

      <ConfirmPanel
        isOpen={Boolean(settleBoardTarget)}
        onClose={onCloseSettleBoard}
        onConfirm={onSettleBoardNow}
        title="現在結算智能板"
        message="會以現在時間結算並歸還這台智能板"
        loading={settleBoardLoading}
      />

      {toastMsg && (
        <div
          data-testid="split-toast"
          className="fixed top-6 left-1/2 -translate-x-1/2 z-[250] px-4 py-2 bg-emerald-600 text-white text-[13px] font-bold rounded-2xl shadow-xl animate-in fade-in slide-in-from-top duration-200"
        >
          {toastMsg}
        </div>
      )}
    </>
  );
}
