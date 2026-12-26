import { format } from 'date-fns';
import { Bell, Calendar, Check, MessageSquare, Package, Pencil, X } from 'lucide-react';
import type { ShopOrder } from '@shared/types/shop.js';

interface ShopOrdersTableProps {
  orders: ShopOrder[];
  loadingOrders: boolean;
  selectedOrderIds: number[];
  onToggleSelectAll: (checked: boolean) => void;
  onToggleSelectOrder: (orderId: number, checked: boolean) => void;
  onOpenVerify: (order: ShopOrder) => void;
  onOpenCollect: (order: ShopOrder) => void;
  onOpenWishReply: (order: ShopOrder) => void;
  onOpenArrivalDate: (order: ShopOrder) => void;
  onNotifyArrival: (orderIds: number[]) => void;
  onMarkPickedUp: (orderId: number) => void;
  onCancelOrder: (order: ShopOrder) => void;
  onOpenReleasePool: (order: ShopOrder) => void;
}

export function ShopOrdersTable({
  orders,
  loadingOrders,
  selectedOrderIds,
  onToggleSelectAll,
  onToggleSelectOrder,
  onOpenVerify,
  onOpenCollect,
  onOpenWishReply,
  onOpenArrivalDate,
  onNotifyArrival,
  onMarkPickedUp,
  onCancelOrder,
  onOpenReleasePool
}: ShopOrdersTableProps) {
  return (
    <div className="bg-white rounded-2xl border border-[#E8DEC8] shadow-xs overflow-hidden">
      {loadingOrders ? (
        <div className="py-20 text-center text-[#8C8279] text-sm">載入訂單資料中...</div>
      ) : orders.length === 0 ? (
        <div className="py-20 text-center text-[#8C8279] text-sm">查無符合條件的預購訂單</div>
      ) : (
        <div
          role="region"
          tabIndex={0}
          aria-label="預購訂單與對帳列表"
          className="overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5B43]/40"
        >
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[#FAF7F2] text-[#6D5D52] font-black border-b border-[#E8DEC8]">
              <tr>
                <th className="p-2.5 w-9 text-center">
                  <input
                    type="checkbox"
                    checked={selectedOrderIds.length === orders.length && orders.length > 0}
                    onChange={(e) => onToggleSelectAll(e.target.checked)}
                    className="w-4 h-4 accent-[#8B5B43]"
                  />
                </th>
                <th className="p-2.5 whitespace-nowrap">預購單號 / 時間</th>
                <th className="p-2.5 whitespace-nowrap">顧客資訊</th>
                <th className="p-2.5">品項與許願備註</th>
                <th className="p-2.5 whitespace-nowrap">付款 / 末五碼</th>
                <th className="p-2.5 whitespace-nowrap">金額明細</th>
                <th className="p-2.5 whitespace-nowrap">進度 / 付款期限</th>
                <th className="p-2.5 text-right whitespace-nowrap sticky right-0 z-10 bg-[#FAF7F2] border-l border-[#E8DEC8]/70 shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.06)]">
                  操作
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F5F0EB]">
              {orders.map((order) => {
                const isSelected = selectedOrderIds.includes(order.id);
                const isPaidDeposit =
                  order.payment_status === 'deposit_verified' || order.payment_status === 'fully_paid';
                const isReported = order.payment_status === 'reported_pending_verify';

                return (
                  <tr
                    key={order.id}
                    data-testid={`shop-order-row-${order.id}`}
                    className="group hover:bg-[#FAF7F2]/60 transition"
                  >
                    <td className="p-2.5 text-center align-top">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={(e) => onToggleSelectOrder(order.id, e.target.checked)}
                        className="w-4 h-4 accent-[#8B5B43]"
                      />
                    </td>

                    <td className="p-2.5 whitespace-nowrap align-top">
                      <span className="font-mono font-black text-[#3E332B] block">#{order.order_ref}</span>
                      <span className="text-[11px] text-[#8C8279]">
                        {format(new Date(order.created_at), 'MM/dd HH:mm')}
                      </span>
                    </td>

                    <td className="p-2.5 whitespace-nowrap align-top">
                      <span className="font-bold text-[#3E332B] block">{order.user?.name || '無姓名'}</span>
                      <span className="text-[11px] text-[#8C8279] block">{order.user?.phone || '無電話'}</span>
                      {order.user?.line_display_name && (
                        <span className="text-[10px] text-[#059941] font-semibold">
                          LINE: {order.user.line_display_name}
                        </span>
                      )}
                    </td>

                    <td className="p-2.5 min-w-[180px] max-w-[240px] align-top">
                      <div className="space-y-1.5">
                        <div className="space-y-0.5">
                          {order.items?.map((item) => (
                            <div key={item.id} className="text-[11px] leading-snug">
                              <strong className="text-[#3E332B]">{item.product_name_snapshot}</strong>
                              <span className="text-[#8C8279] ml-1">x{item.quantity}</span>
                              {item.customization_note && (
                                <div className="text-[10px] text-[#8B5B43] bg-[#FAF7F2] px-1.5 py-0.5 rounded mt-0.5 break-words">
                                  色號：{item.customization_note}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>

                        {order.wish_note && (
                          <div className="bg-amber-50 p-1.5 rounded-lg border border-amber-200 text-amber-900 leading-snug text-[11px]">
                            <span className="font-bold text-[10px] block text-amber-700">🎁 顧客許願：</span>
                            {order.wish_note}
                          </div>
                        )}

                        {order.wish_reply ? (
                          <div className="bg-[#FAF7F2] p-1.5 rounded-lg border border-[#E8DEC8] text-[#3E332B] text-[11px]">
                            <strong className="text-[#8B5B43]">💬 已回覆：</strong> {order.wish_reply}
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onOpenWishReply(order)}
                            className="text-[11px] text-[#8B5B43] hover:underline font-bold inline-flex items-center gap-1"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>填寫店家許願回覆</span>
                          </button>
                        )}
                      </div>
                    </td>

                    <td className="p-2.5 whitespace-nowrap align-top">
                      <span className="font-bold text-[#3E332B] block">
                        {order.payment_method_code === 'ctbc_pool'
                          ? '中信社群收款'
                          : order.payment_method_code === 'onsite'
                            ? '到店付款'
                            : order.payment_method_code === 'jkopay'
                              ? '街口支付'
                              : order.payment_method_code === 'bank_transfer'
                                ? '銀行匯款'
                                : '銀行匯款/其他'}
                      </span>
                      {order.payment_method_code === 'onsite' && (
                        <span className="mt-0.5 inline-block px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-bold">
                          到店付款
                        </span>
                      )}
                      {order.assigned_pool_account && (
                        <span className="font-mono text-emerald-800 text-[11px] font-bold block">
                          中信: {order.assigned_pool_account}
                        </span>
                      )}
                      {order.remittance_last5 && (
                        <span className="font-mono text-blue-800 text-[11px] font-bold block">
                          末五碼: {order.remittance_last5}
                        </span>
                      )}
                    </td>

                    <td className="p-2.5 whitespace-nowrap align-top">
                      <span className="font-mono font-bold text-[#3E332B] block">
                        總額 NT$ {order.total_amount?.toLocaleString()}
                      </span>
                      <span className={`text-[11px] font-bold block ${isPaidDeposit ? 'text-emerald-700' : 'text-amber-700'}`}>
                        已收訂金 NT$ {order.paid_amount?.toLocaleString()}
                      </span>
                      {order.balance_amount > 0 && (
                        <span className="text-[11px] text-[#8B5B43] font-bold block">
                          尾款 NT$ {order.balance_amount?.toLocaleString()}
                        </span>
                      )}
                    </td>

                    <td className="p-2.5 whitespace-nowrap align-top">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold block w-fit mb-1 ${
                          order.order_status === 'cancelled'
                            ? 'bg-gray-100 text-gray-500 line-through'
                            : order.order_status === 'arrived'
                              ? 'bg-rose-100 text-rose-800'
                              : order.order_status === 'picked_up'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {order.order_status === 'cancelled'
                          ? '已取消'
                          : order.order_status === 'arrived'
                            ? '商品已到貨'
                            : order.order_status === 'picked_up'
                              ? '已取貨完成'
                              : '備貨登記中'}
                      </span>

                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold block w-fit ${
                          order.order_status === 'cancelled'
                            ? 'bg-gray-100 text-gray-400'
                            : order.payment_status === 'fully_paid'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : isPaidDeposit
                                ? 'bg-teal-50 text-teal-700 border border-teal-200'
                                : order.payment_status === 'verified_unpaid'
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : isReported
                                    ? 'bg-sg-brown-soft text-sg-brown border border-sg-line'
                                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}
                      >
                        {order.order_status === 'cancelled'
                          ? '已作廢'
                          : order.payment_status === 'fully_paid'
                            ? '全額結清'
                            : isPaidDeposit
                              ? '已收訂金'
                              : order.payment_status === 'verified_unpaid'
                                ? '已對帳・查無入帳'
                                : isReported
                                  ? '已報待對帳'
                                  : '待繳訂金'}
                      </span>

                      {order.payment_deadline && (
                        <div className="mt-1.5">
                          <span className="font-mono text-[11px] text-[#3E332B] block">
                            期限 {format(new Date(order.payment_deadline), 'MM/dd HH:mm')}
                          </span>
                          {order.order_status !== 'cancelled' &&
                            ['pending_payment', 'reported_pending_verify'].includes(order.payment_status) &&
                            (() => {
                              const diffMs = new Date(order.payment_deadline).getTime() - Date.now();
                              if (order.is_overdue || diffMs <= 0) {
                                if (order.payment_status === 'reported_pending_verify') {
                                  return (
                                    <span className="mt-0.5 inline-block px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 border border-orange-200 text-[10px] font-bold">
                                      已回報，逾期待處理
                                    </span>
                                  );
                                }
                                if (!order.auto_expire && order.payment_method_code !== 'ctbc_pool') {
                                  return (
                                    <span className="mt-0.5 inline-block px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold">
                                      逾期（舊單，不自動取消）
                                    </span>
                                  );
                                }
                                return (
                                  <span className="mt-0.5 inline-block px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200 text-[10px] font-bold">
                                    已逾期
                                  </span>
                                );
                              }
                              const hrsLeft = Math.max(1, Math.ceil(diffMs / 3600000));
                              return <span className="text-[11px] text-emerald-700 font-bold block">剩 {hrsLeft} 小時</span>;
                            })()}
                        </div>
                      )}

                      {order.order_status === 'cancelled' && order.has_held_pool_account && (
                        <span
                          data-testid={`shop-held-pool-badge-${order.id}`}
                          className="mt-1 px-2 py-0.5 rounded-md text-[10px] font-bold block w-fit bg-amber-100 text-amber-800 border border-amber-200"
                        >
                          帳號保留中（已回報匯款）
                        </span>
                      )}
                    </td>

                    <td className="p-2.5 text-right align-top sticky right-0 z-10 bg-white group-hover:bg-[#FAF7F2] border-l border-[#E8DEC8]/70 shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.06)]">
                      <div className="flex flex-wrap justify-end gap-1 min-w-[168px] max-w-[220px] ml-auto">
                        {!isPaidDeposit &&
                          order.order_status !== 'cancelled' &&
                          order.order_status !== 'picked_up' &&
                          order.payment_status !== 'fully_paid' &&
                          order.payment_status !== 'refunded' && (
                            <button
                              type="button"
                              data-testid={`shop-verify-btn-${order.id}`}
                              onClick={() => onOpenVerify(order)}
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition shadow-2xs inline-flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>對帳確認</span>
                            </button>
                          )}

                        {order.balance_amount > 0 &&
                          order.order_status !== 'picked_up' &&
                          order.order_status !== 'cancelled' &&
                          order.payment_status !== 'refunded' && (
                            <button
                              type="button"
                              data-testid={`shop-collect-btn-${order.id}`}
                              onClick={() => onOpenCollect(order)}
                              className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold transition inline-flex items-center gap-1"
                            >
                              <span>收尾款</span>
                            </button>
                          )}

                        {order.order_status !== 'cancelled' && (
                          <>
                            <button
                              type="button"
                              onClick={() => onOpenWishReply(order)}
                              className="px-2 py-1 bg-[#FAF7F2] hover:bg-[#F0EBE5] text-[#8B5B43] border border-[#E8DEC8] rounded-lg text-xs font-bold transition inline-flex items-center gap-1"
                              title="回覆許願"
                            >
                              <MessageSquare className="w-3 h-3" />
                              <span>許願</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => onOpenArrivalDate(order)}
                              className="px-2 py-1 bg-[#FAF7F2] hover:bg-[#F0EBE5] text-[#3E332B] border border-[#E8DEC8] rounded-lg text-xs font-bold transition inline-flex items-center gap-1"
                              title="修改預計到貨日"
                            >
                              <Calendar className="w-3 h-3" />
                              <span>到貨日</span>
                            </button>
                          </>
                        )}

                        {order.order_status !== 'picked_up' && order.order_status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => onNotifyArrival([order.id])}
                            className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-bold transition inline-flex items-center gap-1"
                            title="發送 LINE 到貨通知"
                          >
                            <Bell className="w-3 h-3" />
                            <span>通知到貨</span>
                          </button>
                        )}

                        {order.order_status !== 'picked_up' && order.order_status !== 'cancelled' && (
                          <button
                            type="button"
                            data-testid={`shop-pickup-btn-${order.id}`}
                            disabled={order.balance_amount > 0}
                            title={
                              order.balance_amount > 0
                                ? `還有尾款 NT$${order.balance_amount}，請先收尾款`
                                : '確認現場取貨'
                            }
                            onClick={() => onMarkPickedUp(order.id)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition inline-flex items-center gap-1 ${
                              order.balance_amount > 0
                                ? 'bg-gray-200 text-gray-500 cursor-not-allowed'
                                : 'bg-[#8B5B43] hover:bg-[#724a35] text-white'
                            }`}
                          >
                            <Package className="w-3.5 h-3.5" />
                            <span>{order.balance_amount > 0 ? `尚欠 $${order.balance_amount}` : '取貨完成'}</span>
                          </button>
                        )}

                        {order.order_status !== 'picked_up' && order.order_status !== 'cancelled' && (
                          <button
                            type="button"
                            data-testid={`shop-cancel-btn-${order.id}`}
                            onClick={() => onCancelOrder(order)}
                            className="px-2 py-1 bg-gray-50 hover:bg-rose-50 text-gray-500 hover:text-rose-700 border border-gray-200 hover:border-rose-200 rounded-lg text-xs font-bold transition inline-flex items-center gap-1"
                            title="取消此預購訂單並釋放中信帳號"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>取消</span>
                          </button>
                        )}

                        {order.order_status === 'cancelled' && order.has_held_pool_account && (
                          <button
                            type="button"
                            data-testid={`shop-release-pool-btn-${order.id}`}
                            onClick={() => onOpenReleasePool(order)}
                            className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold transition inline-flex items-center gap-1"
                          >
                            <span>確認沒有入帳，釋放帳號</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
