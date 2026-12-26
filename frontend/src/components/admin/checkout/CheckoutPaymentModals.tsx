import React from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Clock, Printer } from 'lucide-react';
import ResponsivePanel from '../ResponsivePanel';
import PayMethodGrid from '../PayMethodGrid';
import CashPad from '../CashPad';
import ReasonChips from '../ReasonChips';
import MoneyInput from '../MoneyInput';
import ConfirmPanel from '../ConfirmPanel';
import PrinterStatusLine from '../PrinterStatusLine';
import Button from '../../customer/Button';
import { formatBillingHours, formatTimeHHmm } from '@shared/time.js';
import { formatBookingRef } from '../../../utils/admin/floorSelectors';
import { isPrintGloballyEnabled } from '../../../utils/sunmiPrinter';
import type { ActiveAfterPaymentBoard, BillDraft, ComputedPersonBill } from '@shared/types/billing.js';
import type { CheckoutBookingView, DraftConflictModalState, PersonHoursData } from './checkoutTypes';
import { isPersonUnlimitedMode } from './checkoutTypes';

export interface CheckoutPaymentModalsProps {
  bookingRef: string;
  booking: CheckoutBookingView;
  persons: ComputedPersonBill[];
  unpaidPersons: ComputedPersonBill[];
  draftState: BillDraft | null;
  netDue: number;
  mobileAdjustPersonNo: number | null;
  onCloseMobileAdjust: () => void;
  getPersonHoursData: (p: ComputedPersonBill) => PersonHoursData;
  renderHoursControl: (p: ComputedPersonBill) => React.ReactNode;
  onToggleMode: (personNo: number) => void;
  showMobileAddonDiscountSheet: boolean;
  onCloseMobileAddonDiscountSheet: () => void;
  renderMobileAddonDiscountBody: () => React.ReactNode;
  showOverrideModal: boolean;
  onCloseOverrideModal: () => void;
  overrideAmount: number;
  onChangeOverrideAmount: (val: number) => void;
  overrideReason: string;
  onChangeOverrideReason: (val: string) => void;
  onApplyOverride: () => void;
  onClearOverride: () => void;
  showPreviewModal: boolean;
  onClosePreviewModal: () => void;
  previewHtml: string;
  showCollectModal: boolean;
  onCloseCollectModal: () => void;
  collectMethod: string;
  onSelectCollectMethod: (m: string) => void;
  collectCashReceived: number;
  onChangeCollectCashReceived: (val: number) => void;
  collectAutoPrint: boolean;
  onChangeCollectAutoPrint: (checked: boolean) => void;
  collectNote: string;
  onChangeCollectNote: (val: string) => void;
  collectLoading: boolean;
  collectError: string | null;
  onCollectFullOrder: () => void;
  showWaiveModal: boolean;
  onCloseWaiveModal: () => void;
  waiveReason: string;
  onChangeWaiveReason: (val: string) => void;
  waiveLoading: boolean;
  waiveError: string | null;
  onWaiveOrder: () => void;
  showMarkUnpaidModal: boolean;
  onCloseMarkUnpaidModal: () => void;
  unpaidReason: string;
  onChangeUnpaidReason: (val: string) => void;
  unpaidLoading: boolean;
  unpaidError: string | null;
  onMarkUnpaid: () => void;
  settleBoardTarget: ActiveAfterPaymentBoard | null;
  onCloseSettleBoard: () => void;
  settleBoardLoading: boolean;
  onSettleBoardNow: () => void;
  toastMsg: string | null;
  draftConflictModal: DraftConflictModalState | null;
  conflictResolving: boolean;
  onConflictUseTheirs: () => void;
  onConflictMergeMine: () => void;
}

export function CheckoutPaymentModals({
  bookingRef,
  booking,
  persons,
  unpaidPersons,
  draftState,
  netDue,
  mobileAdjustPersonNo,
  onCloseMobileAdjust,
  getPersonHoursData,
  renderHoursControl,
  onToggleMode,
  showMobileAddonDiscountSheet,
  onCloseMobileAddonDiscountSheet,
  renderMobileAddonDiscountBody,
  showOverrideModal,
  onCloseOverrideModal,
  overrideAmount,
  onChangeOverrideAmount,
  overrideReason,
  onChangeOverrideReason,
  onApplyOverride,
  onClearOverride,
  showPreviewModal,
  onClosePreviewModal,
  previewHtml,
  showCollectModal,
  onCloseCollectModal,
  collectMethod,
  onSelectCollectMethod,
  collectCashReceived,
  onChangeCollectCashReceived,
  collectAutoPrint,
  onChangeCollectAutoPrint,
  collectNote,
  onChangeCollectNote,
  collectLoading,
  collectError,
  onCollectFullOrder,
  showWaiveModal,
  onCloseWaiveModal,
  waiveReason,
  onChangeWaiveReason,
  waiveLoading,
  waiveError,
  onWaiveOrder,
  showMarkUnpaidModal,
  onCloseMarkUnpaidModal,
  unpaidReason,
  onChangeUnpaidReason,
  unpaidLoading,
  unpaidError,
  onMarkUnpaid,
  settleBoardTarget,
  onCloseSettleBoard,
  settleBoardLoading,
  onSettleBoardNow,
  toastMsg,
  draftConflictModal,
  conflictResolving,
  onConflictUseTheirs,
  onConflictMergeMine
}: CheckoutPaymentModalsProps) {
  const mobileTarget = mobileAdjustPersonNo
    ? persons.find((p) => p.person_no === mobileAdjustPersonNo) || null
    : null;
  const mobileTargetHours = mobileTarget ? getPersonHoursData(mobileTarget) : null;
  const mobileTargetUnl = mobileTarget ? isPersonUnlimitedMode(mobileTarget, draftState) : false;

  return (
    <>
      {mobileTarget && mobileTargetHours && (
        <ResponsivePanel
          isOpen={Boolean(mobileAdjustPersonNo)}
          onClose={onCloseMobileAdjust}
          title="調整時數與金額"
          subtitle={`第 ${mobileTarget.person_no} 位${mobileTarget.seat_code ? ` · 座位 ${mobileTarget.seat_code}` : ''}`}
          footer={
            <div className="flex items-center justify-between gap-3">
              <div className="text-sg-ink font-bold text-[14px]">
                小計：<span className="text-sg-brown font-num text-[17px]">NT${mobileTarget.total || 0}</span>
              </div>
              <Button variant="primary" size="md" onClick={onCloseMobileAdjust}>
                完成
              </Button>
            </div>
          }
        >
          <div className="space-y-4 py-2">
            <div className="p-3.5 rounded-2xl border border-sg-line bg-sg-paper/40 space-y-2">
              <span className="text-[12px] font-bold text-sg-ink block">收費時數調整</span>
              {renderHoursControl(mobileTarget)}
            </div>

            <div className="p-3.5 rounded-2xl bg-sg-paper border border-sg-line text-[12px] space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold text-sg-ink">
                <Clock className="w-3.5 h-3.5 text-sg-brown shrink-0" />
                <span>計時說明</span>
              </div>
              <p className="text-sg-muted leading-relaxed font-medium">
                {mobileTarget.entry?.explainDetail
                  ? `${mobileTarget.entry.explainDetail} → ${formatBillingHours(mobileTarget.entry?.hours || mobileTargetHours.totalHours)}`
                  : (mobileTarget.entry?.explain || '依預約時數計算')}
              </p>
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-2xl border border-sg-line bg-white">
              <div>
                <span className="text-[13px] font-bold text-sg-ink block">計費方案切換</span>
                <span className="text-[11px] text-sg-muted">
                  目前：{mobileTargetUnl ? '不限時方案' : '計時方案'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onToggleMode(mobileTarget.person_no)}
                className={`px-3 py-1.5 rounded-xl font-bold text-[12px] border transition ${
                  mobileTargetUnl
                    ? 'bg-sg-peach-soft text-sg-peach border-sg-peach'
                    : 'bg-sg-paper text-sg-ink border-sg-line hover:border-sg-brown'
                }`}
              >
                {mobileTargetUnl ? '切換為計時' : '切換為不限時'}
              </button>
            </div>
          </div>
        </ResponsivePanel>
      )}

      <ResponsivePanel
        isOpen={showMobileAddonDiscountSheet}
        onClose={onCloseMobileAddonDiscountSheet}
        title="加購與折扣"
        subtitle="吊飾、周邊、優惠券與手動折讓"
        footer={
          <div className="space-y-2">
            <div className="p-2.5 bg-sg-paper rounded-xl text-center text-[12px] text-sg-muted font-bold border border-sg-line/60">
              折讓、改金額都會記到帳務的異動紀錄
            </div>
            <Button variant="primary" size="md" className="w-full" onClick={onCloseMobileAddonDiscountSheet}>
              完成
            </Button>
          </div>
        }
      >
        <div className="space-y-4 py-2">{renderMobileAddonDiscountBody()}</div>
      </ResponsivePanel>

      <ResponsivePanel
        isOpen={showOverrideModal}
        onClose={onCloseOverrideModal}
        title="直接修改整單應收金額"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={onCloseOverrideModal}>取消</Button>
            <Button variant="primary" size="sm" onClick={onApplyOverride}>套用金額</Button>
          </div>
        }
      >
        <div className="space-y-4 py-2">
          <MoneyInput label="新的整單應收金額" value={overrideAmount} onChange={onChangeOverrideAmount} />
          <ReasonChips
            presets={['熟客優惠', '活動促銷', '設備問題補償', '包場特惠']}
            value={overrideReason}
            onChange={onChangeOverrideReason}
          />
          {draftState?.total_override && (
            <button
              type="button"
              onClick={onClearOverride}
              className="text-sg-danger text-[12px] font-bold hover:underline"
            >
              清除直接改應收，改回依細項計算
            </button>
          )}
        </div>
      </ResponsivePanel>

      <ResponsivePanel
        isOpen={showPreviewModal}
        onClose={onClosePreviewModal}
        title="總單收據預覽 (58mm)"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={onClosePreviewModal}>關閉</Button>
            {isPrintGloballyEnabled() && (
              <Button variant="primary" size="sm" onClick={() => window.print()}>
                瀏覽器列印
              </Button>
            )}
          </div>
        }
      >
        <div
          className="bg-sg-paper/60 p-4 rounded-xl border border-sg-line font-mono text-[12px] overflow-x-auto max-h-[60vh]"
          dangerouslySetInnerHTML={{ __html: previewHtml }}
        />
      </ResponsivePanel>

      <ResponsivePanel
        isOpen={showCollectModal}
        onClose={onCloseCollectModal}
        title={`收款 NT$${Number(netDue).toLocaleString()}`}
        subtitle={`${unpaidPersons.length} 位一起 · ${booking.ref_display || formatBookingRef(bookingRef)}`}
        footer={
          <div className="space-y-3">
            {collectError && (
              <div className="p-2.5 rounded-xl bg-sg-danger-soft text-sg-danger text-[12px] font-bold">
                {collectError}
              </div>
            )}
            <div className="flex items-center justify-between">
              {isPrintGloballyEnabled() ? (
                <label className="flex items-center gap-2 text-[13px] text-sg-ink cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={collectAutoPrint}
                    onChange={(e) => onChangeCollectAutoPrint(e.target.checked)}
                    className="w-4 h-4 rounded text-sg-brown focus:ring-sg-brown"
                  />
                  <Printer className="w-4 h-4 text-sg-muted" />
                  <span>結帳完成自動列印收據</span>
                </label>
              ) : <div />}
              <Button variant="primary" size="md" onClick={onCollectFullOrder} loading={collectLoading}>
                確認收款 NT${Number(netDue).toLocaleString()}
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4 py-2">
          <div>
            <span className="text-[13px] font-bold text-sg-ink block mb-2">付款方式</span>
            <PayMethodGrid value={collectMethod} onChange={onSelectCollectMethod} hidePass />
          </div>

          {collectMethod === 'cash' && (
            <CashPad
              dueAmount={netDue}
              cashReceived={collectCashReceived || netDue}
              onChange={onChangeCollectCashReceived}
            />
          )}

          <div>
            <label className="block text-[12px] text-sg-muted font-medium mb-1">收款備註</label>
            <input
              type="text"
              value={collectNote}
              onChange={(e) => onChangeCollectNote(e.target.value)}
              placeholder="可選填..."
              className="w-full px-3 py-1.5 rounded-xl border border-sg-line text-[13px]"
            />
          </div>

          {isPrintGloballyEnabled() && <PrinterStatusLine />}
        </div>
      </ResponsivePanel>

      <ConfirmPanel
        isOpen={showWaiveModal}
        onClose={onCloseWaiveModal}
        onConfirm={onWaiveOrder}
        title="確認免收整筆訂單？"
        message={`將免收剩餘 ${unpaidPersons.length} 位的全部費用（NT$${netDue}），此動作將記入帳務異動紀錄。`}
        danger={false}
        loading={waiveLoading}
      >
        {waiveError && (
          <div className="mb-3 p-2.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl font-bold">
            {waiveError}
          </div>
        )}
        <ReasonChips
          presets={['店家招待', '活動特惠', '熟客免收', '客訴補償']}
          value={waiveReason}
          onChange={onChangeWaiveReason}
        />
      </ConfirmPanel>

      <ConfirmPanel
        isOpen={showMarkUnpaidModal}
        onClose={onCloseMarkUnpaidModal}
        onConfirm={onMarkUnpaid}
        title="標記未結帳？"
        message="將作廢此預約的所有收款紀錄並重設為未結帳狀態，此動作將記入帳務異動紀錄。"
        danger={true}
        loading={unpaidLoading}
        disabled={!unpaidReason?.trim()}
      >
        {unpaidError && (
          <div className="mb-3 p-2.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl font-bold">
            {unpaidError}
          </div>
        )}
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
          data-testid="workbench-toast"
          className="fixed top-6 left-1/2 -translate-x-1/2 z-[250] px-4 py-2 bg-emerald-600 text-white text-[13px] font-bold rounded-2xl shadow-xl animate-in fade-in slide-in-from-top duration-200"
        >
          {toastMsg}
        </div>
      )}

      {draftConflictModal && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          data-testid="draft-conflict-modal"
          className="fixed inset-0 z-[200] flex items-center justify-center bg-sg-ink/50 backdrop-blur-xs p-4"
        >
          <div className="bg-white rounded-3xl border border-sg-line shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-sg-honey-soft text-sg-honey flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-[16px] font-bold text-sg-ink">帳單剛被另一台裝置修改</h3>
                <p className="text-[13px] text-sg-ink font-medium" data-testid="draft-conflict-who-when">
                  {draftConflictModal.updated_by || '另一位店員'} 在 {draftConflictModal.updated_at ? formatTimeHHmm(draftConflictModal.updated_at) : '剛剛'} 改過這筆帳
                </p>
              </div>
            </div>

            {draftConflictModal.bothChangedLabels?.length > 0 && (
              <div className="p-3 rounded-2xl bg-sg-honey-soft/50 border border-sg-honey/30 text-[12px] space-y-1">
                <div className="font-bold text-sg-ink">雙方都改過的部分</div>
                <div className="text-sg-ink" data-testid="draft-conflict-both-parts">
                  {draftConflictModal.bothChangedLabels.join('、')}
                </div>
              </div>
            )}

            {draftConflictModal.localChangedLabels?.length > 0 && (
              <div className="p-3 rounded-2xl bg-sg-paper border border-sg-line text-[12px] space-y-1">
                <div className="font-bold text-sg-muted">這台裝置尚未存檔的修改</div>
                <div className="text-sg-ink">{draftConflictModal.localChangedLabels.join('、')}</div>
              </div>
            )}

            <p className="text-[12px] text-sg-muted">在選擇解決方式之前，暫時不能繼續編輯或收款。</p>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <Button
                variant="secondary"
                size="md"
                data-testid="conflict-use-theirs-btn"
                disabled={conflictResolving}
                onClick={onConflictUseTheirs}
                className="flex-1"
              >
                用對方的版本
              </Button>
              <Button
                variant="primary"
                size="md"
                data-testid="conflict-merge-mine-btn"
                loading={conflictResolving}
                disabled={conflictResolving}
                onClick={onConflictMergeMine}
                className="flex-1"
              >
                把我的修改加上去
              </Button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
