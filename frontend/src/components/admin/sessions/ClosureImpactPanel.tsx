import type { Dispatch, SetStateAction } from 'react';
import { Link } from 'react-router-dom';
import type { ClosureCancelResult, ClosureImpactResponse } from '../../../api/sessions';

interface ClosureImpactPanelProps {
  listDate: string;
  closureImpact: ClosureImpactResponse | null;
  closureLoading: boolean;
  closureResult: ClosureCancelResult | null;
  selectedClosureRefs: string[];
  onChangeSelectedClosureRefs: Dispatch<SetStateAction<string[]>>;
  onOpenCancelModal: () => void;
  onDownloadCsv: () => void;
  onOpenCheckout: (bookingRef: string) => void;
  onSendSingleNotice: (bookingRef: string) => void;
}

export function ClosureImpactPanel({
  listDate,
  closureImpact,
  closureLoading,
  closureResult,
  selectedClosureRefs,
  onChangeSelectedClosureRefs,
  onOpenCancelModal,
  onDownloadCsv,
  onOpenCheckout,
  onSendSingleNotice
}: ClosureImpactPanelProps) {
  if (!closureImpact?.is_closed) return null;

  return (
    <div data-testid="closure-impact-panel" className="pt-4 mt-4 border-t border-rose-200 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-gray-900">當天預約處理（{listDate}）</h3>
          <p className="text-xs text-gray-500">
            {closureLoading ? '載入受影響預約中...' : `共 ${closureImpact.counts?.total || 0} 筆確認中預約`}
          </p>
        </div>
        {((closureImpact.counts?.need_refund ?? 0) > 0 ||
          (closureImpact.counts?.pass_deducted ?? 0) > 0 ||
          (closureImpact.counts?.pending_reconcile ?? 0) > 0) && (
          <button
            type="button"
            data-testid="download-closure-csv-btn"
            onClick={onDownloadCsv}
            className="px-3 py-1.5 rounded-xl border border-gray-300 bg-white text-xs font-bold text-gray-700 hover:bg-gray-50"
          >
            下載需處理清單
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2">
          <div className="text-emerald-700 font-semibold">可以直接取消</div>
          <div className="text-lg font-extrabold text-emerald-900" data-testid="impact-count-direct">
            {closureImpact.counts?.direct_cancel ?? 0}
          </div>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-2">
          <div className="text-amber-700 font-semibold">需退款</div>
          <div className="text-lg font-extrabold text-amber-900" data-testid="impact-count-refund">
            {closureImpact.counts?.need_refund ?? 0}
          </div>
        </div>
        <div className="bg-purple-50 border border-purple-200 rounded-xl p-2">
          <div className="text-purple-700 font-semibold">卡券已扣</div>
          <div className="text-lg font-extrabold text-purple-900" data-testid="impact-count-pass">
            {closureImpact.counts?.pass_deducted ?? 0}
          </div>
        </div>
        <div className="bg-sky-50 border border-sky-200 rounded-xl p-2">
          <div className="text-sky-700 font-semibold">半自助待對帳</div>
          <div className="text-lg font-extrabold text-sky-900" data-testid="impact-count-pending">
            {closureImpact.counts?.pending_reconcile ?? 0}
          </div>
        </div>
      </div>

      {closureResult && (
        <div
          data-testid="closure-cancel-result"
          className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs space-y-1 text-emerald-900"
        >
          <div className="font-bold">
            處理結果：已取消 {closureResult.cancelled?.length || 0} 筆、已推播 LINE{' '}
            {(closureResult.cancelled || []).filter((c) => c.line_status === 'sent').length} 筆、沒有 LINE{' '}
            {(closureResult.cancelled || []).filter((c) => c.line_status === 'no_line').length} 筆、略過{' '}
            {closureResult.skipped?.length || 0} 筆、失敗 {closureResult.failed?.length || 0} 筆
          </div>
          {(closureResult.cancelled || []).map((c) => (
            <div key={c.booking_ref}>
              • {c.user_name}（{c.booking_ref.slice(0, 8)}）：已取消 ·{' '}
              {c.line_status === 'sent'
                ? '已推播 LINE'
                : c.line_status === 'no_line'
                  ? '沒有 LINE'
                  : c.line_status === 'failed'
                    ? `LINE 推播失敗（${c.line_error || ''}）`
                    : '未推播'}
            </div>
          ))}
          {(closureResult.skipped || []).map((s) => (
            <div key={s.booking_ref} className="text-amber-800">
              • {s.booking_ref.slice(0, 8)}：已略過（{s.reason}）
            </div>
          ))}
        </div>
      )}

      {(closureImpact.groups?.direct_cancel || []).length > 0 && (
        <div className="space-y-2 border border-gray-200 rounded-xl p-3 bg-gray-50/70">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-gray-800">可以直接取消（沒有有效收款）</span>
            <button
              type="button"
              data-testid="open-closure-cancel-btn"
              disabled={selectedClosureRefs.length === 0}
              onClick={onOpenCancelModal}
              className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50"
            >
              批次取消並推送 LINE 公告 ({selectedClosureRefs.length})
            </button>
          </div>
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {(closureImpact.groups?.direct_cancel || []).map((item) => {
              const checked = selectedClosureRefs.includes(item.booking_ref);
              return (
                <label
                  key={item.booking_ref}
                  className="flex items-center justify-between gap-2 bg-white border border-gray-200 rounded-lg px-2.5 py-2 text-xs cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      data-testid={`closure-select-${item.booking_ref}`}
                      checked={checked}
                      onChange={(e) => {
                        if (e.target.checked) onChangeSelectedClosureRefs((prev) => [...prev, item.booking_ref]);
                        else onChangeSelectedClosureRefs((prev) => prev.filter((r) => r !== item.booking_ref));
                      }}
                      className="w-4 h-4 accent-[#8B5B43]"
                    />
                    <span className="font-bold text-gray-900 truncate">{item.user_name}</span>
                    <span className="text-gray-500">{item.time_range}（{item.pax} 位）</span>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded font-semibold shrink-0 ${
                      item.has_line ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    {item.has_line ? '可推 LINE' : '無 LINE'}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      )}

      {(closureImpact.groups?.need_refund || []).length > 0 && (
        <div className="space-y-2 border border-amber-200 rounded-xl p-3 bg-amber-50/40">
          <div className="text-xs font-bold text-amber-900">需退款（請先至結帳工作台退款後再取消）</div>
          <div className="space-y-1.5">
            {(closureImpact.groups?.need_refund || []).map((item) => (
              <div
                key={item.booking_ref}
                className="flex flex-wrap items-center justify-between gap-2 bg-white border border-amber-200 rounded-lg px-2.5 py-2 text-xs"
              >
                <div>
                  <span className="font-bold text-gray-900">{item.user_name}</span>{' '}
                  <span className="text-gray-500">{item.time_range}（{item.pax} 位）</span>{' '}
                  <span className="font-bold text-amber-800">
                    已收 NT${item.paid_amount}（{(item.payments || []).map((p) => p.method_label).join('、')}）
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenCheckout(item.booking_ref)}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-bold hover:bg-amber-700"
                  >
                    結帳／退款
                  </button>
                  {item.has_line && (
                    <button
                      type="button"
                      onClick={() => onSendSingleNotice(item.booking_ref)}
                      className="px-2 py-1 rounded-lg border border-gray-300 text-gray-700 font-semibold hover:bg-gray-50"
                    >
                      補發公告
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {(closureImpact.groups?.pass_deducted || []).length > 0 && (
        <div className="space-y-2 border border-purple-200 rounded-xl p-3 bg-purple-50/40">
          <div className="text-xs font-bold text-purple-900">卡券已扣（需先作廢收款退回次數才能取消）</div>
          <div className="space-y-1.5">
            {(closureImpact.groups?.pass_deducted || []).map((item) => (
              <div
                key={item.booking_ref}
                className="flex flex-wrap items-center justify-between gap-2 bg-white border border-purple-200 rounded-lg px-2.5 py-2 text-xs"
              >
                <div>
                  <span className="font-bold text-gray-900">{item.user_name}</span>{' '}
                  <span className="text-gray-500">{item.time_range}（{item.pax} 位）</span>{' '}
                  <span className="text-purple-800 font-semibold">
                    {(item.passes || []).map((p) => `末4碼 ${p.last4} 扣 ${p.units} 次`).join('、')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenCheckout(item.booking_ref)}
                  className="px-2.5 py-1 rounded-lg bg-purple-600 text-white font-bold hover:bg-purple-700"
                >
                  結帳／作廢
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {(closureImpact.groups?.pending_reconcile || []).length > 0 && (
        <div className="space-y-2 border border-sky-200 rounded-xl p-3 bg-sky-50/40">
          <div className="text-xs font-bold text-sky-900">半自助待對帳（需先到對帳區確認實收金額）</div>
          <div className="space-y-1.5">
            {(closureImpact.groups?.pending_reconcile || []).map((item) => (
              <div
                key={item.booking_ref}
                className="flex flex-wrap items-center justify-between gap-2 bg-white border border-sky-200 rounded-lg px-2.5 py-2 text-xs"
              >
                <div>
                  <span className="font-bold text-gray-900">{item.user_name}</span>{' '}
                  <span className="text-gray-500">{item.time_range}（{item.pax} 位）</span>{' '}
                  <span className="text-sky-800 font-semibold">
                    {item.remittance_last5 ? `末五碼 ${item.remittance_last5}` : item.prepay_status}
                  </span>
                </div>
                <Link
                  to="/admin/reservations"
                  className="px-2.5 py-1 rounded-lg bg-sky-600 text-white font-bold hover:bg-sky-700"
                >
                  前往對帳
                </Link>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
