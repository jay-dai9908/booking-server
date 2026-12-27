import ConfirmPanel from '../../admin/ConfirmPanel';
import ResponsivePanel from '../../admin/ResponsivePanel';
import ReasonChips from '../../admin/ReasonChips';
import Button from '../../customer/Button';
import CheckoutWorkbench from '../../admin/checkout/CheckoutWorkbench';
import ReservationDetailsModal from '../../ReservationDetailsModal';
import type { AccountingEventDto, AccountingPaymentDto } from '../../../api/accounting';
import { isPrintGloballyEnabled } from '../../../utils/sunmiPrinter';
import { formatBookingRef } from '../../../utils/admin/floorSelectors';
import { formatMoney } from '../../../utils/format';
import {
  flattenEventObject,
  type AccountingTabId,
  type EventTargetFilter
} from './accountingTypes';

export interface AccountingModalsProps {
  voidPaymentTarget: AccountingPaymentDto | null;
  setVoidPaymentTarget: (p: AccountingPaymentDto | null) => void;
  voidReason: string;
  setVoidReason: (r: string) => void;
  voidLoading: boolean;
  onConfirmVoid: () => void;
  voidLockedTarget: AccountingPaymentDto | null;
  setVoidLockedTarget: (p: AccountingPaymentDto | null) => void;
  onStartRefundFromLocked: (p: AccountingPaymentDto) => void;
  showClosingPreviewModal: boolean;
  setShowClosingPreviewModal: (v: boolean) => void;
  closingSlipHtml: string;
  selectedEventDetail: AccountingEventDto | null;
  setSelectedEventDetail: (ev: AccountingEventDto | null) => void;
  setEventTargetFilter: (f: EventTargetFilter | null) => void;
  setActiveTab: (tab: AccountingTabId) => void;
  setSearchTerm: (q: string) => void;
  setDetailsBookingRef: (ref: string | null) => void;
  checkoutBookingRef: string | null;
  setCheckoutBookingRef: (ref: string | null) => void;
  checkoutRefundPayment: AccountingPaymentDto | null;
  setCheckoutRefundPayment: (p: AccountingPaymentDto | null) => void;
  detailsBookingRef: string | null;
  onRefreshActiveTab: () => void;
}

export default function AccountingModals({
  voidPaymentTarget,
  setVoidPaymentTarget,
  voidReason,
  setVoidReason,
  voidLoading,
  onConfirmVoid,
  voidLockedTarget,
  setVoidLockedTarget,
  onStartRefundFromLocked,
  showClosingPreviewModal,
  setShowClosingPreviewModal,
  closingSlipHtml,
  selectedEventDetail,
  setSelectedEventDetail,
  setEventTargetFilter,
  setActiveTab,
  setSearchTerm,
  setDetailsBookingRef,
  checkoutBookingRef,
  setCheckoutBookingRef,
  checkoutRefundPayment,
  setCheckoutRefundPayment,
  detailsBookingRef,
  onRefreshActiveTab
}: AccountingModalsProps) {
  return (
    <>
      {/* Void Payment Modal */}
      <ConfirmPanel
        isOpen={Boolean(voidPaymentTarget)}
        onClose={() => setVoidPaymentTarget(null)}
        onConfirm={onConfirmVoid}
        title="作廢這筆收款？"
        message={`確定要作廢 ${voidPaymentTarget?.payment_no}（${formatMoney(voidPaymentTarget?.amount)}）？作廢會記到帳務異動紀錄，資料不會刪除。`}
        danger={true}
        loading={voidLoading}
      >
        <ReasonChips
          presets={['收錯付款方式', '收錯金額', '客人改用其他方式']}
          value={voidReason}
          onChange={setVoidReason}
        />
      </ConfirmPanel>

      {/* Void Locked Modal (Cross-day or post-shift) */}
      <ConfirmPanel
        isOpen={Boolean(voidLockedTarget)}
        onClose={() => setVoidLockedTarget(null)}
        onConfirm={() => {
          const target = voidLockedTarget;
          setVoidLockedTarget(null);
          if (target) onStartRefundFromLocked(target);
        }}
        title="無法作廢此筆收款"
        message="已跨日或已交班，請用退款"
        confirmText="改用退款"
        cancelText="關閉"
      />

      {/* Closing Slip Preview Modal */}
      <ResponsivePanel
        isOpen={showClosingPreviewModal}
        onClose={() => setShowClosingPreviewModal(false)}
        title="日結單預覽 (58mm)"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowClosingPreviewModal(false)}>
              關閉
            </Button>
            {isPrintGloballyEnabled() && (
              <Button variant="primary" size="sm" onClick={() => window.print()}>
                列印
              </Button>
            )}
          </div>
        }
      >
        <div
          className="bg-sg-paper/60 p-4 rounded-xl border border-sg-line font-mono text-[12px] overflow-x-auto max-h-[60vh]"
          dangerouslySetInnerHTML={{ __html: closingSlipHtml }}
        />
      </ResponsivePanel>

      {/* Event Detail Modal */}
      <ResponsivePanel
        isOpen={Boolean(selectedEventDetail)}
        onClose={() => setSelectedEventDetail(null)}
        title="異動詳細紀錄"
        subtitle={`事件 #${selectedEventDetail?.id} · ${
          selectedEventDetail?.created_at
            ? new Date(selectedEventDetail.created_at).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })
            : ''
        }`}
      >
        {selectedEventDetail && (() => {
          const flatBefore = flattenEventObject(selectedEventDetail.before_json);
          const flatAfter = flattenEventObject(selectedEventDetail.after_json);
          const allKeys = Array.from(new Set([...Object.keys(flatBefore), ...Object.keys(flatAfter)])).sort();

          return (
            <div className="space-y-4 py-2 text-[13px]">
              <div className="p-3.5 rounded-2xl bg-sg-paper/40 border border-sg-line space-y-2">
                <div className="flex items-center justify-between text-xs text-sg-muted">
                  <span>{new Date(selectedEventDetail.created_at).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}</span>
                  <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                    selectedEventDetail.category === 'void' ? 'bg-sg-danger-soft text-sg-danger' :
                    selectedEventDetail.category === 'refund' ? 'bg-sg-peach-soft text-sg-peach' :
                    'bg-sg-paper text-sg-muted'
                  }`}>
                    {selectedEventDetail.category}
                  </span>
                </div>

                <div className="text-[14px] font-bold text-sg-ink">
                  {selectedEventDetail.summary}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[12px] pt-1 border-t border-sg-line/60">
                  <div>
                    <span className="text-sg-muted">操作人員：</span>
                    <span className="font-bold text-sg-ink">{selectedEventDetail.staff_name || '門市人員'}</span>
                    <span className="text-sg-muted text-[11px] ml-1">({selectedEventDetail.device_label || '裝置'})</span>
                  </div>
                  <div>
                    <span className="text-sg-muted">訂單：</span>
                    {selectedEventDetail.booking_ref ? (
                      <button
                        type="button"
                        onClick={() => {
                          setDetailsBookingRef(selectedEventDetail.booking_ref || null);
                        }}
                        className="font-mono text-sg-brown font-bold hover:underline cursor-pointer inline-flex items-center gap-1"
                        title="點擊查看訂單詳情"
                      >
                        {formatBookingRef(selectedEventDetail.booking_ref)}
                        <span className="text-[10px] bg-sg-brown-soft text-sg-brown px-1.5 py-0.2 rounded font-normal">查看</span>
                      </button>
                    ) : (
                      <span className="text-sg-muted">無</span>
                    )}
                  </div>
                </div>

                {(selectedEventDetail.reason ||
                  selectedEventDetail.payment_id ||
                  selectedEventDetail.print_job_id ||
                  (selectedEventDetail.target_type && selectedEventDetail.target_ref)) && (
                  <div className="pt-2 border-t border-sg-line/60 text-[12px] space-y-1">
                    {selectedEventDetail.reason && (
                      <div>
                        <span className="text-sg-muted">原因：</span>
                        <span className="font-bold text-sg-danger">{selectedEventDetail.reason}</span>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {selectedEventDetail.target_type && selectedEventDetail.target_ref && (
                        <button
                          type="button"
                          data-testid="filter-same-target-btn"
                          onClick={() => {
                            setEventTargetFilter({
                              type: selectedEventDetail.target_type || '',
                              ref: selectedEventDetail.target_ref || ''
                            });
                            setSelectedEventDetail(null);
                          }}
                          className="text-xs text-sg-brown bg-sg-brown-soft px-2 py-0.5 rounded font-bold hover:bg-sg-line transition"
                        >
                          只看這個對象 ({selectedEventDetail.target_ref})
                        </button>
                      )}
                      {selectedEventDetail.payment_id && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('payments');
                            setSearchTerm(String(selectedEventDetail.payment_id));
                            setSelectedEventDetail(null);
                          }}
                          className="text-xs text-sg-brown bg-sg-brown-soft px-2 py-0.5 rounded font-bold hover:bg-sg-line transition"
                        >
                          相關收款紀錄 #{selectedEventDetail.payment_id} &rarr;
                        </button>
                      )}
                      {selectedEventDetail.print_job_id && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('print-jobs');
                            setSelectedEventDetail(null);
                          }}
                          className="text-xs text-sg-muted bg-sg-paper px-2 py-0.5 rounded font-bold hover:bg-sg-line transition"
                        >
                          相關列印單 #{selectedEventDetail.print_job_id} &rarr;
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <span className="font-bold text-sg-ink block mb-1.5 text-xs">改前 / 改後對照</span>
                {allKeys.length === 0 ? (
                  <div className="p-4 rounded-2xl bg-sg-paper/40 border border-sg-line text-center text-sg-muted text-xs">
                    此紀錄無快照內容
                  </div>
                ) : (
                  <div className="border border-sg-line rounded-2xl overflow-hidden bg-white max-h-72 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-sg-paper text-sg-muted border-b border-sg-line text-[11px]">
                          <th className="py-2 px-3 font-semibold w-1/3">欄位</th>
                          <th className="py-2 px-3 font-semibold w-1/3">改前</th>
                          <th className="py-2 px-3 font-semibold w-1/3">改後</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-sg-line">
                        {allKeys.map((key) => {
                          const valBefore = flatBefore[key];
                          const valAfter = flatAfter[key];
                          const isChanged = JSON.stringify(valBefore) !== JSON.stringify(valAfter);
                          const strBefore = valBefore === undefined ? '—' : (typeof valBefore === 'object' ? JSON.stringify(valBefore) : String(valBefore));
                          const strAfter = valAfter === undefined ? '—' : (typeof valAfter === 'object' ? JSON.stringify(valAfter) : String(valAfter));

                          return (
                            <tr
                              key={key}
                              className={isChanged ? 'bg-amber-100/60 font-medium' : 'hover:bg-sg-paper/20'}
                            >
                              <td className="py-2 px-3 font-mono text-[11px] text-sg-ink break-all">{key}</td>
                              <td className="py-2 px-3 text-sg-muted break-all">{strBefore}</td>
                              <td className={`py-2 px-3 break-all ${isChanged ? 'text-amber-900 font-bold' : 'text-sg-ink'}`}>{strAfter}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-sg-muted text-center pt-2 border-t border-sg-line/50">
                每一筆都記錄改之前和改之後的內容，不能刪除；作廢、退款、改金額一定要填原因。
              </p>
            </div>
          );
        })()}
      </ResponsivePanel>

      {/* Checkout Workbench Modal */}
      {checkoutBookingRef && (
        <CheckoutWorkbench
          isOpen={Boolean(checkoutBookingRef)}
          onClose={() => {
            setCheckoutBookingRef(null);
            setCheckoutRefundPayment(null);
          }}
          bookingRef={checkoutBookingRef}
          initialRefundPayment={checkoutRefundPayment}
          onPaymentSuccess={onRefreshActiveTab}
        />
      )}

      {/* Reservation Details Modal */}
      {detailsBookingRef && (
        <ReservationDetailsModal
          bookingRef={detailsBookingRef}
          onClose={() => setDetailsBookingRef(null)}
          onUpdate={onRefreshActiveTab}
        />
      )}
    </>
  );
}
