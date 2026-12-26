import { BarChart3, ClipboardList, X } from 'lucide-react';
import type { FormEvent } from 'react';
import type { ShopOrder } from '@shared/types/shop.js';
import { getBeadSwatchStyle, type BeadColorEntry } from '../../../utils/mardBeadColors';
import type { PickingSummary, ShowToastFn, StorePaymentOption } from './shopTypes';

interface ShopOrderActionModalsProps {
  wishReplyOrder: ShopOrder | null;
  wishReplyText: string;
  onWishReplyTextChange: (val: string) => void;
  onCloseWishReply: () => void;
  onSubmitWishReply: () => void;
  arrivalDateOrder: ShopOrder | null;
  arrivalDateText: string;
  onArrivalDateTextChange: (val: string) => void;
  onCloseArrivalDate: () => void;
  onSubmitArrivalDate: () => void;
  showPickingModal: boolean;
  onClosePickingModal: () => void;
  pickingSummary: PickingSummary;
  selectedOrderCount: number;
  allMergedBeadColors: BeadColorEntry[];
  showToast: ShowToastFn;
  cancelModalOrder: ShopOrder | null;
  cancelRefundAmount: string;
  onCancelRefundAmountChange: (val: string) => void;
  cancelRefundMethod: string;
  onCancelRefundMethodChange: (val: string) => void;
  cancelReason: string;
  onCancelReasonChange: (val: string) => void;
  cancelSubmitting: boolean;
  storePaymentMethods: StorePaymentOption[];
  onCloseCancelModal: () => void;
  onSubmitCancelOrder: (e: FormEvent<HTMLFormElement>) => void;
  releasePoolOrder: ShopOrder | null;
  releasePoolNote: string;
  onReleasePoolNoteChange: (val: string) => void;
  releasingPool: boolean;
  onCloseReleasePool: () => void;
  onSubmitReleasePool: (e: FormEvent<HTMLFormElement>) => void;
}

export function ShopOrderActionModals({
  wishReplyOrder,
  wishReplyText,
  onWishReplyTextChange,
  onCloseWishReply,
  onSubmitWishReply,
  arrivalDateOrder,
  arrivalDateText,
  onArrivalDateTextChange,
  onCloseArrivalDate,
  onSubmitArrivalDate,
  showPickingModal,
  onClosePickingModal,
  pickingSummary,
  selectedOrderCount,
  allMergedBeadColors,
  showToast,
  cancelModalOrder,
  cancelRefundAmount,
  onCancelRefundAmountChange,
  cancelRefundMethod,
  onCancelRefundMethodChange,
  cancelReason,
  onCancelReasonChange,
  cancelSubmitting,
  storePaymentMethods,
  onCloseCancelModal,
  onSubmitCancelOrder,
  releasePoolOrder,
  releasePoolNote,
  onReleasePoolNoteChange,
  releasingPool,
  onCloseReleasePool,
  onSubmitReleasePool
}: ShopOrderActionModalsProps) {
  return (
    <>
      {wishReplyOrder && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl p-6 shadow-2xl border border-[#E8DEC8] w-full max-w-md space-y-4 animate-zoom-in">
            <div className="flex justify-between items-center border-b border-[#E8DEC8] pb-3">
              <h3 className="font-black text-base text-[#3E332B]">💬 店家許願回覆（直接顯示於訂單內）</h3>
              <button type="button" onClick={onCloseWishReply} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            {wishReplyOrder.wish_note && (
              <div className="bg-amber-50 p-3 rounded-xl border border-amber-200 text-xs text-amber-900">
                <strong>顧客當初許願：</strong> {wishReplyOrder.wish_note}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#6D5D52]">店家回覆內容：</label>
              <textarea
                rows={3}
                value={wishReplyText}
                onChange={(e) => onWishReplyTextChange(e.target.value)}
                placeholder="例如：已為您備妥吉伊卡哇配色款工具組！到店時將一併交付給您✨"
                className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl text-xs outline-none focus:border-[#8B5B43]"
              />
              <p className="text-[11px] text-[#8C8279]">
                💡 此回覆將即時顯示在顧客端的「我的預購訂單」內，不會發送 LINE 干擾顧客。
              </p>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={onCloseWishReply}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-[#3E332B] rounded-xl text-xs font-bold"
              >
                取消
              </button>
              <button
                type="button"
                onClick={onSubmitWishReply}
                className="px-5 py-2 bg-[#8B5B43] hover:bg-[#724a35] text-white rounded-xl text-xs font-bold shadow-xs"
              >
                儲存回覆
              </button>
            </div>
          </div>
        </div>
      )}

      {arrivalDateOrder && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl p-6 shadow-2xl border border-[#E8DEC8] w-full max-w-md space-y-4 animate-zoom-in">
            <div className="flex justify-between items-center border-b border-[#E8DEC8] pb-3">
              <h3 className="font-black text-base text-[#3E332B]">📅 修改預計到貨／取貨日期區間</h3>
              <button type="button" onClick={onCloseArrivalDate} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#6D5D52]">預計到貨文字：</label>
              <input
                type="text"
                value={arrivalDateText}
                onChange={(e) => onArrivalDateTextChange(e.target.value)}
                placeholder="例如：預計 11/10 ~ 11/15 到貨"
                className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl text-xs font-bold outline-none"
              />
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={onCloseArrivalDate}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-[#3E332B] rounded-xl text-xs font-bold"
              >
                取消
              </button>
              <button
                type="button"
                onClick={onSubmitArrivalDate}
                className="px-5 py-2 bg-[#8B5B43] hover:bg-[#724a35] text-white rounded-xl text-xs font-bold shadow-xs"
              >
                儲存日期
              </button>
            </div>
          </div>
        </div>
      )}

      {showPickingModal && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          onClick={onClosePickingModal}
        >
          <div
            className="bg-white rounded-3xl p-6 shadow-2xl border border-[#E8DEC8] w-full max-w-2xl space-y-5 max-h-[90vh] overflow-y-auto animate-zoom-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center border-b border-[#E8DEC8] pb-3">
              <div>
                <h3 className="font-black text-base sm:text-lg text-[#3E332B] flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-[#8B5B43]" />
                  <span>
                    預購商品與拼豆色號揀貨總表（共匯總 {pickingSummary.targetOrders.length} 筆訂單）
                  </span>
                </h3>
                <p className="text-xs text-[#8C8279] mt-0.5">
                  {selectedOrderCount > 0
                    ? `目前僅計算您手動勾選的 ${selectedOrderCount} 筆訂單`
                    : '目前自動計算列表中所有「未取消且尚未取貨」的預購訂單'}
                </p>
              </div>
              <button type="button" onClick={onClosePickingModal} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            {pickingSummary.targetOrders.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#8C8279]">目前尚無待備貨的預購訂單</div>
            ) : (
              <div className="space-y-5 text-xs">
                <div className="space-y-2">
                  <h4 className="font-black text-sm text-[#3E332B]">各項商品需求總數：</h4>
                  <div className="bg-[#FAF7F2] rounded-2xl border border-[#E8DEC8] divide-y divide-[#E8DEC8]/70">
                    {pickingSummary.products.map((prod, idx) => (
                      <div key={idx} className="p-3 flex items-center justify-between">
                        <div>
                          <span className="font-bold text-[#3E332B] text-sm">{prod.name}</span>
                          <span className="text-[11px] text-[#8C8279] ml-2">
                            (來自 {prod.ordersCount} 筆訂單)
                          </span>
                        </div>
                        <span className="font-mono font-black text-base text-[#8B5B43] bg-white px-3 py-1 rounded-xl border border-[#E8DEC8]">
                          共 × {prod.qty}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {pickingSummary.beadColors.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="font-black text-sm text-[#3E332B]">
                        10g 融合豆 — 各色號揀貨總包數（共 {pickingSummary.beadColors.length} 種色號、合計 {pickingSummary.totalBeadBags} 包）：
                      </h4>
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2 bg-[#FAF7F2] p-3.5 rounded-2xl border border-[#E8DEC8]">
                      {pickingSummary.beadColors.map(([code, totalBags]) => {
                        const colorObj = allMergedBeadColors.find((c) => c.code === code);
                        const swatchStyle = getBeadSwatchStyle(colorObj);
                        return (
                          <div
                            key={code}
                            className="bg-white border border-[#E5DFD7] rounded-xl p-2 flex items-center justify-between shadow-2xs"
                          >
                            <span
                              className="w-7 h-7 rounded-full inline-flex items-center justify-center font-mono font-black text-xs border border-[#E8DEC8]/80 shrink-0"
                              style={swatchStyle}
                            >
                              {code}
                            </span>
                            <span className="font-mono font-black text-sm text-[#3E332B]">×{totalBags}包</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {pickingSummary.unparsedNotes.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="font-black text-sm text-amber-800">
                      手動備註（未指定標準色號格式，需人工確認）：
                    </h4>
                    <div className="bg-amber-50 rounded-2xl border border-amber-200 p-3 space-y-1.5">
                      {pickingSummary.unparsedNotes.map((u, i) => (
                        <div key={i} className="text-amber-950">
                          <span className="font-mono font-bold">#{u.order_ref}</span> ({u.customer} · {u.qty}包)：
                          <span className="font-bold ml-1">{u.note}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="pt-3 border-t border-[#E8DEC8] flex justify-between items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const lines = [
                    `【拾光製所 預購揀貨統計單】（共 ${pickingSummary.targetOrders.length} 筆訂單）`,
                    '',
                    '商品總數：',
                    ...pickingSummary.products.map((p) => `- ${p.name}：共 ${p.qty}`),
                    ''
                  ];
                  if (pickingSummary.beadColors.length > 0) {
                    lines.push(
                      `融合豆色號總計（共 ${pickingSummary.totalBeadBags} 包）：`,
                      pickingSummary.beadColors.map(([c, q]) => `${c}×${q}包`).join('、')
                    );
                  }
                  navigator.clipboard?.writeText(lines.join('\n'));
                  showToast('已複製揀貨統計清單文字！可直接貼至 LINE 或備忘錄', 'success');
                }}
                className="px-4 py-2 bg-[#FAF7F2] hover:bg-[#EBE5DF] text-[#8B5B43] border border-[#E8DEC8] rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5"
              >
                <ClipboardList className="w-4 h-4" />
                <span>一鍵複製揀貨單文字</span>
              </button>

              <button
                type="button"
                onClick={onClosePickingModal}
                className="px-6 py-2 bg-[#8B5B43] hover:bg-[#724a35] text-white rounded-xl text-xs font-bold shadow-xs"
              >
                關閉視窗
              </button>
            </div>
          </div>
        </div>
      )}

      {cancelModalOrder && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={onSubmitCancelOrder} className="bg-white rounded-2xl shadow-xl max-w-md w-full p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold text-[#3E332B]">取消商城訂單並處理退款</h3>
              <p className="text-xs text-[#6D5D52] mt-1">
                單號 #{cancelModalOrder.order_ref} · 已收金額 NT$ {(cancelModalOrder.paid_amount || 0).toLocaleString()}
              </p>
              {cancelModalOrder.payment_status === 'reported_pending_verify' && (
                <p className="text-xs font-bold text-rose-700 mt-1.5 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                  顧客已回報匯款（待對帳），請先對帳確認實收金額後再取消。
                </p>
              )}
            </div>

            {(cancelModalOrder.paid_amount || 0) > 0 && (
              <>
                <div>
                  <label className="block text-xs font-bold text-[#3E332B] mb-1">
                    退款金額（最多可退 NT$ {cancelModalOrder.paid_amount}）
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={cancelModalOrder.paid_amount}
                    step={1}
                    required
                    data-testid="shop-cancel-refund-amount"
                    value={cancelRefundAmount}
                    onChange={(e) => onCancelRefundAmountChange(e.target.value)}
                    className="w-full rounded-xl border border-[#E8DEC8] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#8B5B43]"
                  />
                </div>
                {Number(cancelRefundAmount) > 0 && (
                  <div>
                    <label className="block text-xs font-bold text-[#3E332B] mb-1">退款方式</label>
                    <select
                      data-testid="shop-cancel-refund-method"
                      value={cancelRefundMethod}
                      onChange={(e) => onCancelRefundMethodChange(e.target.value)}
                      className="w-full rounded-xl border border-[#E8DEC8] px-3 py-2 text-sm focus:outline-none focus:border-[#8B5B43]"
                    >
                      {storePaymentMethods
                        .filter((m) => String(m.key || '').toLowerCase() !== 'pass')
                        .map((m) => (
                          <option key={m.key} value={m.key}>{m.label}</option>
                        ))}
                    </select>
                  </div>
                )}
              </>
            )}

            <div>
              <label className="block text-xs font-bold text-[#3E332B] mb-1">
                取消／退款原因
                {(cancelModalOrder.paid_amount || 0) > 0 && Number(cancelRefundAmount) < cancelModalOrder.paid_amount
                  ? '（部分／不退款必填）'
                  : '（選填）'}
              </label>
              <textarea
                rows={2}
                data-testid="shop-cancel-reason"
                value={cancelReason}
                onChange={(e) => onCancelReasonChange(e.target.value)}
                required={(cancelModalOrder.paid_amount || 0) > 0 && Number(cancelRefundAmount) < cancelModalOrder.paid_amount}
                placeholder="例如：客人改約其他商品／同意保留部分手續費"
                className="w-full rounded-xl border border-[#E8DEC8] px-3 py-2 text-sm focus:outline-none focus:border-[#8B5B43]"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={cancelSubmitting}
                onClick={onCloseCancelModal}
                className="px-4 py-2 rounded-xl border border-gray-200 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                返回
              </button>
              <button
                type="submit"
                data-testid="shop-cancel-submit"
                disabled={
                  cancelSubmitting ||
                  cancelModalOrder.payment_status === 'reported_pending_verify' ||
                  ((cancelModalOrder.paid_amount || 0) > 0 &&
                    Number(cancelRefundAmount) < cancelModalOrder.paid_amount &&
                    !cancelReason.trim())
                }
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold disabled:opacity-50"
              >
                {cancelSubmitting ? '處理中...' : '確認取消訂單'}
              </button>
            </div>
          </form>
        </div>
      )}

      {releasePoolOrder && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={onSubmitReleasePool} className="bg-white rounded-2xl shadow-xl max-w-md w-full p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold text-[#3E332B]">確認沒有入帳，釋放帳號</h3>
              <p className="text-xs text-[#6D5D52] mt-1">
                訂單 #{releasePoolOrder.order_ref} 已取消但仍保留專屬收款帳號（{releasePoolOrder.assigned_pool_account}）。請先查明銀行明細確認未收到此筆匯款後再釋放回帳號池。
              </p>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#3E332B] mb-1">查帳確認說明（必填）</label>
              <textarea
                rows={3}
                required
                data-testid="shop-release-pool-note"
                value={releasePoolNote}
                onChange={(e) => onReleasePoolNoteChange(e.target.value)}
                placeholder="例如：已核對網銀明細，確認無末五碼匯入"
                className="w-full rounded-xl border border-[#E8DEC8] px-3 py-2 text-sm focus:outline-none focus:border-[#8B5B43]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={releasingPool}
                onClick={onCloseReleasePool}
                className="px-4 py-2 rounded-xl border border-gray-200 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                取消
              </button>
              <button
                type="submit"
                data-testid="shop-release-pool-submit"
                disabled={releasingPool || !releasePoolNote.trim()}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold disabled:opacity-50"
              >
                {releasingPool ? '釋放中...' : '確認沒有入帳，釋放帳號'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
