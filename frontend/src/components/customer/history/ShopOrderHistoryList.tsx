import type { Dispatch, SetStateAction } from 'react';
import { Clock, Copy, MessageCircle } from 'lucide-react';
import type { NavigateFunction } from 'react-router-dom';
import type { HistoryShopOrderDto } from '../../../api/history';
import Button from '../Button';
import Pill from '../Pill';
import { Card } from '../Card';
import { SoftBox } from '../Banners';
import StepIndicator from '../StepIndicator';
import EmptyState from '../EmptyState';
import { BeadLoader } from '../Bead';
import { safeHttpUrl } from '@shared/safeUrl.js';
import { formatDateTime, formatMoney } from '../../../utils/customer/format';
import { ORDER_PROGRESS_STEPS, getOrderStatusInfo } from '../../../utils/customer/orderStatus';

export interface ShopOrderHistoryListProps {
  loadingOrders: boolean;
  orders: HistoryShopOrderDto[];
  globalSettings?: Record<string, unknown> | null;
  safeOfficialLineUrl: string | null;
  remittanceInputs: Record<number, string>;
  setRemittanceInputs: Dispatch<SetStateAction<Record<number, string>>>;
  editingRemittance: Record<number, boolean>;
  setEditingRemittance: Dispatch<SetStateAction<Record<number, boolean>>>;
  reportingRemittance: Record<number, boolean>;
  onReportRemittance: (orderId: number) => void | Promise<void>;
  onCopyAccount: (account: string | null | undefined) => void | Promise<void>;
  navigate: NavigateFunction;
}

export default function ShopOrderHistoryList({
  loadingOrders,
  orders,
  globalSettings,
  safeOfficialLineUrl,
  remittanceInputs,
  setRemittanceInputs,
  editingRemittance,
  setEditingRemittance,
  reportingRemittance,
  onReportRemittance,
  onCopyAccount,
  navigate
}: ShopOrderHistoryListProps) {
  return (
    <div className="grid gap-3">
      {loadingOrders ? (
        <div className="py-12 flex justify-center">
          <BeadLoader />
        </div>
      ) : orders.length === 0 ? (
        <EmptyState
          title="還沒有預購"
          actionLabel="去逛商城"
          onAction={() => navigate('/shop')}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
          {orders.map((o) => {
            const statusInfo = getOrderStatusInfo(o);
            const firstItem = (o.items && o.items[0]) || null;
            const firstItemName = firstItem?.product_name_snapshot || firstItem?.product_name;
            const otherCount = (o.items?.length || 1) - 1;
            const itemSummary = firstItemName
              ? `${firstItemName}${otherCount > 0 ? ` 等 ${otherCount + 1} 項` : ''}`
              : '預購商品';
            const totalAmount = o.total_amount || 0;
            const depositRequired = o.deposit_required || 0;
            const paidAmount = o.paid_amount || 0;
            const depositRemain = Math.max(0, depositRequired - paidAmount);

            const paymentInfo = o.payment_info || {
              needs_payment: o.payment_method_code !== 'onsite',
              method_type: null,
              bank_label: '',
              account: o.assigned_pool_account || o.selected_bank_info || null,
              payment_url: o.assigned_pool_url || null,
              instructions: null,
              require_last5: o.payment_method_code !== 'onsite',
              account_missing: false
            };
            const isCancelledOrder = o.order_status === 'cancelled';
            const isVerifiedUnpaidOrder = !isCancelledOrder && o.payment_status === 'verified_unpaid';
            const isVerifiedOrder =
              !isCancelledOrder &&
              (o.payment_status === 'deposit_verified' ||
                o.payment_status === 'fully_paid');
            const isPendingPayment =
              !isCancelledOrder &&
              (o.payment_status === 'pending_payment' ||
                o.payment_status === 'reported_pending_verify');
            const isTransfer = Boolean(paymentInfo.needs_payment);
            const safeOrderPaymentUrl = safeHttpUrl(paymentInfo.payment_url);
            const safeOrderLineUrl = safeOfficialLineUrl || safeHttpUrl(globalSettings?.line_button_url);

            const deadlineStr = o.payment_deadline ? formatDateTime(o.payment_deadline, 'MM/dd HH:mm') : '';
            const hasReportedLast5 = !!o.remittance_last5;
            const isEditingLast5 = editingRemittance[o.id];

            return (
              <Card key={o.id} gap={10}>
                <div className="flex justify-between items-center">
                  <span className="font-num sg-small">{o.order_ref || o.order_number || o.id}</span>
                  <Pill variant={statusInfo.pill.variant}>{statusInfo.pill.text}</Pill>
                </div>

                <div>
                  <div className="text-[15px] font-bold text-sg-ink">
                    {itemSummary}
                  </div>
                  <div className="sg-small mt-0.5">
                    ×{o.items?.reduce((a, b) => a + (b.quantity || 1), 0) || 1} · 總額 {formatMoney(totalAmount)} · 訂金 {formatMoney(depositRequired)}
                    {(o.delivery_method === 'shipping' || o.shipping_method === 'DELIVERY') && ' · 宅配'}
                  </div>
                </div>

                <StepIndicator
                  steps={ORDER_PROGRESS_STEPS}
                  currentStep={statusInfo.step}
                  className="my-1"
                />

                {isCancelledOrder && (
                  <div className="rounded-[12px] bg-sg-bg px-3 py-2 text-[12px] font-bold text-sg-muted">
                    已取消
                  </div>
                )}
                {isVerifiedUnpaidOrder && (
                  <div
                    data-testid={`shop-order-unpaid-notice-${o.id}`}
                    className="rounded-[12px] bg-rose-50 border border-rose-200 px-3 py-2.5 space-y-2"
                  >
                    <div className="text-[12px] font-bold text-rose-800">
                      店家查無匯款，請聯繫店家
                    </div>
                    {safeOfficialLineUrl && (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<MessageCircle className="w-4 h-4" />}
                        onClick={() => window.open(safeOfficialLineUrl, '_blank', 'noopener,noreferrer')}
                        className="w-full"
                      >
                        聯繫店家 LINE
                      </Button>
                    )}
                  </div>
                )}
                {isVerifiedOrder && isTransfer && (
                  <div className="rounded-[12px] bg-sg-bg px-3 py-2 text-[12px] font-bold text-sg-sage-ink">
                    已核對{o.remittance_last5 ? `（匯款末五碼 ${o.remittance_last5}）` : ''}
                  </div>
                )}
                {isPendingPayment && !isTransfer && (
                  <div className="rounded-[12px] bg-sg-bg px-3 py-[10px] text-[13px] font-bold text-sg-ink">
                    到店付款，不用先匯款
                  </div>
                )}
                {isPendingPayment && isTransfer && (
                  <div className="grid gap-[6px] rounded-[12px] bg-sg-bg px-3 py-[10px]">
                    <div className="text-[13px] font-bold text-sg-ink">
                      {deadlineStr ? `請在 ${deadlineStr} 前完成付款 ${formatMoney(depositRemain)}` : `請盡快完成付款 ${formatMoney(depositRemain)}`}
                    </div>

                    {paymentInfo.account_missing ? (
                      <div className="rounded-[10px] bg-sg-danger-soft border border-sg-danger/30 px-3 py-2 text-[12px] font-bold text-sg-danger grid gap-2">
                        <div>這筆訂單還沒有收款帳號，請先不要匯款，傳 LINE 給我們</div>
                        {safeOrderLineUrl && (
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<MessageCircle className="w-4 h-4" />}
                            onClick={() => window.open(safeOrderLineUrl, '_blank', 'noopener,noreferrer')}
                            className="w-full"
                          >
                            傳 LINE 給我們
                          </Button>
                        )}
                      </div>
                    ) : (
                      <>
                        {paymentInfo.account && (
                          <div className="grid gap-1">
                            <div className="flex justify-between items-center gap-2">
                              <div className="min-w-0">
                                {paymentInfo.bank_label && (
                                  <div className="sg-small">{paymentInfo.bank_label}</div>
                                )}
                                <div className="font-num text-[14px] font-bold text-sg-ink tracking-wide break-all">
                                  {paymentInfo.account}
                                </div>
                              </div>
                              <Button
                                variant="text"
                                size="sm"
                                icon={<Copy className="w-4 h-4" />}
                                onClick={() => onCopyAccount(paymentInfo.account)}
                                className="text-sg-brown font-bold shrink-0"
                              >
                                複製
                              </Button>
                            </div>
                            {safeOrderPaymentUrl && (
                              <a
                                href={safeOrderPaymentUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[12px] font-bold text-sg-brown underline"
                              >
                                開啟付款連結 →
                              </a>
                            )}
                          </div>
                        )}
                        {paymentInfo.instructions && (
                          <div className="text-[12.5px] text-sg-ink whitespace-pre-line">
                            {paymentInfo.instructions}
                          </div>
                        )}
                      </>
                    )}

                    {!paymentInfo.account_missing && paymentInfo.require_last5 && (
                      hasReportedLast5 && !isEditingLast5 ? (
                        <div className="flex items-center justify-between text-[12px] text-sg-sage-ink font-bold pt-1">
                          <span>已回報末五碼 {o.remittance_last5}，等待店家確認</span>
                          <Button
                            variant="text"
                            size="sm"
                            onClick={() => setEditingRemittance((prev) => ({ ...prev, [o.id]: true }))}
                            className="text-[12px] text-sg-muted"
                          >
                            修改
                          </Button>
                        </div>
                      ) : (
                        <div className="flex gap-[6px] pt-1">
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={5}
                            value={remittanceInputs[o.id] || ''}
                            onChange={(e) =>
                              setRemittanceInputs((prev) => ({
                                ...prev,
                                [o.id]: e.target.value.replace(/\D/g, '').slice(0, 5)
                              }))
                            }
                            placeholder="匯款帳號末五碼"
                            className="flex-1 min-w-0 rounded-[10px] border-[1.5px] border-sg-line bg-sg-paper px-3 py-[6px] text-[16px] text-sg-ink placeholder:text-sg-full focus:border-sg-brown focus:outline-none"
                          />
                          <Button
                            variant="secondary"
                            size="sm"
                            loading={reportingRemittance[o.id]}
                            onClick={() => onReportRemittance(o.id)}
                            className="min-h-[44px] px-4"
                          >
                            回報
                          </Button>
                        </div>
                      )
                    )}

                    {!paymentInfo.account_missing && safeOrderLineUrl && (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<MessageCircle className="w-4 h-4" />}
                        onClick={() => window.open(safeOrderLineUrl, '_blank', 'noopener,noreferrer')}
                        className="w-full mt-1"
                      >
                        傳 LINE 給我們對帳
                      </Button>
                    )}
                  </div>
                )}

                {!isCancelledOrder && o.estimated_arrival && (
                  <div className="flex items-center gap-[6px] sg-small">
                    <Clock className="w-[15px] h-[15px] text-sg-muted shrink-0" />
                    <span>{o.estimated_arrival}</span>
                  </div>
                )}

                {o.wish_note && (
                  <div className="sg-small">
                    許願款式：{o.wish_note}
                  </div>
                )}
                {o.wish_reply && (
                  <SoftBox>
                    店家回覆：{o.wish_reply}
                  </SoftBox>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
