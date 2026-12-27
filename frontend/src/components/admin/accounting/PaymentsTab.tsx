import { Download } from 'lucide-react';
import Button from '../../customer/Button';
import type {
  AccountingMethodStat,
  AccountingPaymentDto,
  AccountingSummaryDto
} from '../../../api/accounting';
import { isPrintGloballyEnabled } from '../../../utils/sunmiPrinter';
import { formatBookingRef } from '../../../utils/admin/floorSelectors';
import { formatMoney, formatMinus } from '../../../utils/format';
import type { FormatPaymentMethodFn } from './accountingTypes';

export interface PaymentsTabProps {
  summary: AccountingSummaryDto | null;
  visibleSummaryMethods: AccountingMethodStat[];
  paymentFilterOptions: ReadonlyArray<{ key: string; label: string }>;
  paymentKindFilter: string;
  setPaymentKindFilter: (kind: string) => void;
  paymentMethodFilter: string;
  setPaymentMethodFilter: (method: string) => void;
  payments: AccountingPaymentDto[];
  paymentsCursor: string | number | null;
  paymentsTotalCount: number;
  loadingPayments: boolean;
  loadingMorePayments: boolean;
  canMoneyWrite: boolean;
  formatPaymentMethod: FormatPaymentMethodFn;
  onDownloadCsv: () => void;
  onReprintPayment: (pay: AccountingPaymentDto) => void;
  onRequestVoid: (pay: AccountingPaymentDto) => void;
  onRequestVoidLocked: (pay: AccountingPaymentDto) => void;
  onLoadMore: (cursor: string | number) => void;
}

export default function PaymentsTab({
  summary,
  visibleSummaryMethods,
  paymentFilterOptions,
  paymentKindFilter,
  setPaymentKindFilter,
  paymentMethodFilter,
  setPaymentMethodFilter,
  payments,
  paymentsCursor,
  paymentsTotalCount,
  loadingPayments,
  loadingMorePayments,
  canMoneyWrite,
  formatPaymentMethod,
  onDownloadCsv,
  onReprintPayment,
  onRequestVoid,
  onRequestVoidLocked,
  onLoadMore
}: PaymentsTabProps) {
  return (
    <div className="space-y-4">
      {/* Summary Cards */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="p-3.5 rounded-2xl bg-white border border-sg-line">
            <span className="text-sg-muted text-[11px] block">實收淨額</span>
            <span className="text-[18px] font-bold text-sg-ink font-num">
              {formatMoney(summary.net_revenue ?? 0)}
            </span>
          </div>
          {visibleSummaryMethods.map((m) => (
            <div key={m.key} className="p-3.5 rounded-2xl bg-white border border-sg-line">
              <span className="text-sg-muted text-[11px] block">{m.label || formatPaymentMethod(m.key)}</span>
              <span className="text-[18px] font-bold text-sg-ink font-num">
                {formatMoney(m.amount || 0)}
              </span>
            </div>
          ))}
          <div className="p-3.5 rounded-2xl bg-white border border-sg-line">
            <span className="text-sg-muted text-[11px] block">退款合計</span>
            <span className="text-[18px] font-bold text-sg-danger font-num">
              {formatMinus(summary.total_refunds || 0)}
            </span>
          </div>
          <div className="p-3.5 rounded-2xl bg-white border border-sg-line">
            <span className="text-sg-muted text-[11px] block">卡券折抵額</span>
            <span className="text-[18px] font-bold text-sg-brown font-num">
              {formatMoney(summary.pass_value || 0)}
            </span>
            {(summary.pass_refunds?.count || 0) > 0 && (
              <span className="text-[11px] text-sg-muted block mt-0.5">
                卡券退回 {summary.pass_refunds?.count} 筆（不計入營收）
              </span>
            )}
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] text-sg-muted">種類：</span>
          {['all', 'charge', 'supplement', 'refund', 'waive'].map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setPaymentKindFilter(k)}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border ${
                paymentKindFilter === k
                  ? 'bg-sg-brown text-white border-sg-brown'
                  : 'bg-white text-sg-ink border-sg-line'
              }`}
            >
              {k === 'all' ? '全部種類' : k === 'charge' ? '收款' : k === 'supplement' ? '補收' : k === 'refund' ? '退款' : '免收'}
            </button>
          ))}

          <span className="text-[12px] text-sg-muted ml-3">方式：</span>
          {[
            { key: 'all', label: '全部方式' },
            ...paymentFilterOptions,
            { key: 'pass', label: '卡券折抵' }
          ].map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setPaymentMethodFilter(opt.key)}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border ${
                paymentMethodFilter === opt.key
                  ? 'bg-sg-brown text-white border-sg-brown'
                  : 'bg-white text-sg-ink border-sg-line'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[12px] text-sg-muted font-bold" data-testid="payments-total-count">
            共 {paymentsTotalCount} 筆
          </span>
          <Button
            variant="secondary"
            size="sm"
            data-testid="download-payments-csv-btn"
            onClick={onDownloadCsv}
            className="whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 mr-1 text-sg-muted" />
            匯出 CSV
          </Button>
        </div>
      </div>

      {/* Desktop Table (>= 768px) */}
      <div className="hidden md:block bg-white rounded-3xl border border-sg-line overflow-hidden shadow-xs">
        <table className="w-full text-left border-collapse text-[13px]">
          <thead>
            <tr className="bg-sg-paper/80 border-b border-sg-line text-[12px] text-sg-muted">
              <th className="py-2.5 px-3 font-semibold">時間</th>
              <th className="py-2.5 px-3 font-semibold">收款編號</th>
              <th className="py-2.5 px-3 font-semibold">預約單號</th>
              <th className="py-2.5 px-2 font-semibold">顧客</th>
              <th className="py-2.5 px-2 font-semibold">種類</th>
              <th className="py-2.5 px-2 font-semibold">方式</th>
              <th className="py-2.5 px-3 font-semibold text-right">金額</th>
              <th className="py-2.5 px-3 font-semibold">經手店員</th>
              <th className="py-2.5 px-3 font-semibold text-right">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-sg-line">
            {loadingPayments ? (
              <tr>
                <td colSpan={9} className="py-12 text-center text-sg-muted">載入明細中...</td>
              </tr>
            ) : payments.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-12 text-center text-sg-muted">尚無符合條件的收款紀錄</td>
              </tr>
            ) : (
              payments.map((p) => {
                const isVoided = p.status === 'voided';
                const timeStr = new Date(p.created_at).toLocaleTimeString('zh-TW', {
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: false,
                  timeZone: 'Asia/Taipei'
                });

                return (
                  <tr
                    key={p.id}
                    className={`transition ${isVoided ? 'bg-sg-paper/50 opacity-60 line-through' : 'hover:bg-sg-paper/30'}`}
                  >
                    <td className="py-3 px-3 font-mono text-[12px] text-sg-muted">{timeStr}</td>
                    <td className="py-3 px-3 font-mono font-bold text-sg-ink text-[12px]">{p.payment_no}</td>
                    <td className="py-3 px-3 font-mono text-[12px] text-sg-brown font-bold">
                      {p.source && p.source !== 'booking' ? (p.source_ref || p.booking_ref) : formatBookingRef(p.booking_ref)}
                    </td>
                    <td className="py-3 px-2 font-bold text-sg-ink">
                      {p.target_label || p.user_name || (typeof p.breakdown_json?.customer_name === 'string' ? p.breakdown_json.customer_name : '') || '現場顧客'}
                      {p.session_date && (
                        <span className="block text-[10px] font-normal text-sg-muted">{p.session_date}</span>
                      )}
                    </td>
                    <td className="py-3 px-2">
                      <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                        p.kind === 'refund' ? 'bg-sg-danger-soft text-sg-danger' :
                        p.kind === 'supplement' ? 'bg-sg-honey-soft text-sg-honey' :
                        p.kind === 'waive' ? 'bg-sg-paper text-sg-muted' :
                        'bg-sg-sage-soft text-sg-sage-ink'
                      }`}>
                        {p.kind === 'refund' ? '退款' : p.kind === 'supplement' ? '補收' : p.kind === 'waive' ? '免收' : '收款'}
                      </span>
                    </td>
                    <td className="py-3 px-2 text-[12px] text-sg-ink">
                      {formatPaymentMethod(p.method)}
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-sg-ink font-num">
                      {p.kind === 'refund' ? formatMinus(p.amount) : formatMoney(p.amount)}
                    </td>
                    <td className="py-3 px-3 text-[12px]">
                      <span className="font-bold text-sg-ink">{p.staff_name || '門市人員'}</span>
                      {p.device_label && (
                        <span className="block text-[10px] text-sg-muted">{p.device_label}</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right space-x-2">
                      {isPrintGloballyEnabled() && (
                        <button
                          type="button"
                          onClick={() => onReprintPayment(p)}
                          className="text-sg-brown font-bold text-[12px] hover:underline"
                        >
                          補印
                        </button>
                      )}
                      {!isVoided && (
                        canMoneyWrite ? (
                          <button
                            type="button"
                            data-testid={`accounting-void-btn-${p.id}`}
                            onClick={() => {
                              if (p.can_void === false) {
                                onRequestVoidLocked(p);
                                return;
                              }
                              onRequestVoid(p);
                            }}
                            className={p.can_void === false
                              ? 'px-2 py-0.5 rounded-lg border border-sg-line bg-sg-paper text-sg-muted font-medium text-[12px]'
                              : 'text-sg-danger font-bold text-[12px] hover:underline'}
                          >
                            作廢
                          </button>
                        ) : (
                          <span className="text-[11px] text-sg-muted">退款與作廢需要帳務或預約權限</span>
                        )
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Card List (< 768px) */}
      <div className="md:hidden space-y-2.5" data-testid="mobile-payments-list">
        {loadingPayments ? (
          <div className="bg-white p-6 rounded-3xl border border-sg-line text-center text-sg-muted text-[13px]">
            載入明細中...
          </div>
        ) : payments.length === 0 ? (
          <div className="bg-white p-6 rounded-3xl border border-sg-line text-center text-sg-muted text-[13px]">
            尚無符合條件的收款紀錄
          </div>
        ) : (
          payments.map((p) => {
            const isVoided = p.status === 'voided';
            const timeStr = new Date(p.created_at).toLocaleTimeString('zh-TW', {
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
              timeZone: 'Asia/Taipei'
            });
            return (
              <div
                key={p.id}
                className={`bg-white p-3.5 rounded-2xl border border-sg-line shadow-xs space-y-2 ${
                  isVoided ? 'opacity-60 bg-sg-paper/50' : ''
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-[13px] text-sg-ink">{p.payment_no}</span>
                    <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                      p.kind === 'refund' ? 'bg-sg-danger-soft text-sg-danger' :
                      p.kind === 'supplement' ? 'bg-sg-honey-soft text-sg-honey' :
                      p.kind === 'waive' ? 'bg-sg-paper text-sg-muted' :
                      'bg-sg-sage-soft text-sg-sage-ink'
                    }`}>
                      {p.kind === 'refund' ? '退款' : p.kind === 'supplement' ? '補收' : p.kind === 'waive' ? '免收' : '收款'}
                    </span>
                    {isVoided && (
                      <span className="px-1.5 py-0.5 rounded bg-sg-paper text-sg-danger text-[10px] font-bold">
                        已作廢
                      </span>
                    )}
                  </div>
                  <span className={`font-num font-bold text-[15px] ${
                    p.kind === 'refund' ? 'text-sg-danger' : 'text-sg-ink'
                  }`}>
                    {p.kind === 'refund' ? formatMinus(p.amount) : formatMoney(p.amount)}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[12px] text-sg-muted">
                  <div>
                    <span className="font-bold text-sg-ink mr-2">
                      {p.target_label || (typeof p.breakdown_json?.customer_name === 'string' ? p.breakdown_json.customer_name : '') || '現場顧客'}
                    </span>
                    <span className="font-mono text-sg-brown">
                      {p.source && p.source !== 'booking' ? (p.source_ref || p.booking_ref) : formatBookingRef(p.booking_ref)}
                    </span>
                  </div>
                  <span>{formatPaymentMethod(p.method)}</span>
                </div>

                <div className="flex items-center justify-between text-[11px] text-sg-muted pt-1 border-t border-sg-line/50">
                  <div>
                    <span>{timeStr}</span>
                    <span className="mx-1.5">·</span>
                    <span>{p.staff_name || '門市人員'}</span>
                    {p.device_label && <span> ({p.device_label})</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    {isPrintGloballyEnabled() && (
                      <button
                        type="button"
                        onClick={() => onReprintPayment(p)}
                        className="text-sg-brown font-bold text-[12px] hover:underline"
                      >
                        補印
                      </button>
                    )}
                    {!isVoided && (
                      canMoneyWrite ? (
                        <button
                          type="button"
                          onClick={() => onRequestVoid(p)}
                          className="text-sg-danger font-bold text-[12px] hover:underline"
                        >
                          作廢
                        </button>
                      ) : (
                        <span className="text-[11px] text-sg-muted">退款與作廢需要帳務或預約權限</span>
                      )
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {paymentsCursor && (
        <div className="flex justify-center pt-1">
          <Button
            variant="secondary"
            size="sm"
            data-testid="load-more-payments-btn"
            loading={loadingMorePayments}
            onClick={() => onLoadMore(paymentsCursor)}
          >
            載入更多（目前已顯示 {payments.length} / {paymentsTotalCount} 筆）
          </Button>
        </div>
      )}
    </div>
  );
}
