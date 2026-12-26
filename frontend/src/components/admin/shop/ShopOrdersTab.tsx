import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, RefreshCw, Search, Send } from 'lucide-react';
import type { ShopOrder } from '@shared/types/shop.js';
import {
  getAdminPaymentMethods,
  getAdminShopOrders,
  getShopGlobalPaymentMethods
} from '../../../api/shop';
import { getMergedBeadColors, type BeadColorEntry } from '../../../utils/mardBeadColors';
import { computePickingSummary } from './shopPickingHelper';
import type { ConfirmDialogState, ShowToastFn, StorePaymentOption } from './shopTypes';
import { ShopOrderCollectModal, ShopOrderVerifyModal } from './ShopOrderVerifyModal';
import { ShopOrderActionModals } from './ShopOrderActionModals';
import { ShopOrdersTable } from './ShopOrdersTable';
import { useShopOrdersActions } from './useShopOrdersActions';

interface ShopOrdersTabProps {
  showToast: ShowToastFn;
  onConfirmDialog: (dialog: ConfirmDialogState) => void;
  onBeadColorsLoaded?: (customColors: BeadColorEntry[]) => void;
}

interface FetchOrdersOverrides {
  search?: string;
  payment_status?: string;
  order_status?: string;
  overdue?: boolean;
  page?: number;
}

export function ShopOrdersTab({ showToast, onConfirmDialog, onBeadColorsLoaded }: ShopOrdersTabProps) {
  const [orders, setOrders] = useState<ShopOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderPaymentStatusFilter, setOrderPaymentStatusFilter] = useState('all');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [orderOverdueOnly, setOrderOverdueOnly] = useState(false);
  const [orderPage, setOrderPage] = useState(1);
  const [orderTotalCount, setOrderTotalCount] = useState(0);
  const [orderTotalPages, setOrderTotalPages] = useState(1);
  const [selectedOrderIds, setSelectedOrderIds] = useState<number[]>([]);
  const [depositDeadlineDays, setDepositDeadlineDays] = useState<number | string>(2);
  const [customBeadColors, setCustomBeadColors] = useState<BeadColorEntry[]>([]);
  const [showPickingModal, setShowPickingModal] = useState(false);
  const didInitRef = useRef(false);

  const [storePaymentMethods, setStorePaymentMethods] = useState<StorePaymentOption[]>([
    { key: 'cash', label: '現金' },
    { key: 'linepay', label: 'LINE Pay' },
    { key: 'transfer', label: '銀行轉帳' },
    { key: 'card', label: '信用卡' }
  ]);

  const fetchAdminOrders = useCallback(
    async (overrides: FetchOrdersOverrides = {}) => {
      try {
        setLoadingOrders(true);
        const nextSearch = overrides.search !== undefined ? overrides.search : orderSearch;
        const nextPayStatus =
          overrides.payment_status !== undefined ? overrides.payment_status : orderPaymentStatusFilter;
        const nextOrdStatus =
          overrides.order_status !== undefined ? overrides.order_status : orderStatusFilter;
        const nextOverdue = overrides.overdue !== undefined ? overrides.overdue : orderOverdueOnly;
        const nextPage = overrides.page !== undefined ? overrides.page : orderPage;

        const data = await getAdminShopOrders({
          search: nextSearch,
          payment_status: nextPayStatus,
          order_status: nextOrdStatus,
          overdue: nextOverdue ? '1' : undefined,
          page: nextPage,
          limit: 30
        });
        const list = data.orders || [];
        setOrders(list);
        setOrderTotalCount(data.totalCount ?? list.length);
        setOrderPage(data.page ?? nextPage);
        setOrderTotalPages(data.totalPages ?? 1);
        setSelectedOrderIds([]);
      } catch (err) {
        console.error('Failed to fetch admin orders:', err);
      } finally {
        setLoadingOrders(false);
      }
    },
    [orderSearch, orderPaymentStatusFilter, orderStatusFilter, orderOverdueOnly, orderPage]
  );

  const fetchStorePaymentMethods = useCallback(async () => {
    try {
      const raw = await getShopGlobalPaymentMethods();
      if (raw.length > 0) {
        const list = raw
          .filter((m) => String(m.key || m.code || '').toLowerCase() !== 'pass')
          .filter((m) => {
            const k = String(m.key || m.code || '').toLowerCase();
            return k === 'cash' ? true : Boolean(m.enabled);
          })
          .map((m) => ({
            key: String(m.key || m.code || ''),
            label: String(m.label || m.name || m.key || m.code || '')
          }))
          .filter((m) => m.key !== '');
        if (list.length > 0) setStorePaymentMethods(list);
      }
    } catch (err) {
      console.error('Failed to fetch global payment methods:', err);
    }
  }, []);

  const fetchSettingsSnapshot = useCallback(async () => {
    try {
      const data = await getAdminPaymentMethods();
      const settings = data.settings || {};
      if (settings.shop_deposit_deadline_days !== undefined && settings.shop_deposit_deadline_days !== null) {
        setDepositDeadlineDays(settings.shop_deposit_deadline_days as number | string);
      }
      if (Array.isArray(settings.bead_colors_json)) {
        const list = settings.bead_colors_json as BeadColorEntry[];
        setCustomBeadColors(list);
        onBeadColorsLoaded?.(list);
      }
    } catch (err) {
      console.error('Failed to fetch payment settings:', err);
    }
  }, [onBeadColorsLoaded]);

  useEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;
    void fetchAdminOrders();
    void fetchStorePaymentMethods();
    void fetchSettingsSnapshot();
  }, [fetchAdminOrders, fetchStorePaymentMethods, fetchSettingsSnapshot]);

  useEffect(() => {
    if (showPickingModal) {
      void fetchSettingsSnapshot();
    }
  }, [showPickingModal, fetchSettingsSnapshot]);

  useEffect(() => {
    const handleAdminDataUpdated = () => {
      void fetchAdminOrders();
    };
    window.addEventListener('admin-data-updated', handleAdminDataUpdated);
    return () => window.removeEventListener('admin-data-updated', handleAdminDataUpdated);
  }, [fetchAdminOrders]);

  const actions = useShopOrdersActions({
    storePaymentMethods,
    fetchAdminOrders,
    showToast,
    onConfirmDialog
  });

  const allMergedBeadColors = useMemo(() => getMergedBeadColors(customBeadColors), [customBeadColors]);
  const pickingSummary = useMemo(
    () => computePickingSummary(showPickingModal, orders, selectedOrderIds),
    [showPickingModal, orders, selectedOrderIds]
  );

  return (
    <div className="space-y-4">
      <div className="px-4 py-2 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs text-[#6D5D52]">
        逾期規則：<strong className="text-[#3E332B]">所有付款方式（含到店付款）</strong>皆套用付款期限（目前設定下單後 {depositDeadlineDays || 2} 天），逾時未付款（待繳訂金）將自動取消；已回報末五碼者不會自動取消，請於對帳後處理。
      </div>

      <div className="bg-white rounded-2xl p-4 border border-[#E8DEC8] shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap flex-1 min-w-[280px]">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setOrderPage(1);
                  void fetchAdminOrders({ page: 1 });
                }
              }}
              placeholder="搜尋單號、姓名、電話、中信帳號或末五碼..."
              className="w-full pl-9 pr-3 py-1.5 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs font-medium outline-none focus:border-[#8B5B43]"
            />
          </div>

          <select
            value={orderPaymentStatusFilter}
            onChange={(e) => {
              const val = e.target.value;
              setOrderPaymentStatusFilter(val);
              setOrderPage(1);
              void fetchAdminOrders({ payment_status: val, page: 1 });
            }}
            className="px-3 py-1.5 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] outline-none"
          >
            <option value="all">所有付款狀態</option>
            <option value="pending_payment">待繳納訂金</option>
            <option value="reported_pending_verify">已回報末五碼 (待對帳)</option>
            <option value="verified_unpaid">已對帳・查無入帳</option>
            <option value="deposit_verified">已收訂金 (已對帳)</option>
            <option value="fully_paid">已全額結清</option>
          </select>

          <select
            value={orderStatusFilter}
            onChange={(e) => {
              const val = e.target.value;
              setOrderStatusFilter(val);
              setOrderPage(1);
              void fetchAdminOrders({ order_status: val, page: 1 });
            }}
            className="px-3 py-1.5 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] outline-none"
          >
            <option value="all">所有訂單進度</option>
            <option value="preorder_placed">預購登記中</option>
            <option value="preparing">備貨中</option>
            <option value="arrived">商品已到貨</option>
            <option value="picked_up">已取貨完成</option>
            <option value="cancelled">已取消</option>
          </select>

          <button
            type="button"
            data-testid="shop-overdue-filter-btn"
            onClick={() => {
              const next = !orderOverdueOnly;
              setOrderOverdueOnly(next);
              setOrderPage(1);
              void fetchAdminOrders({ overdue: next, page: 1 });
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition whitespace-nowrap ${
              orderOverdueOnly
                ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                : 'bg-[#FAF7F2] hover:bg-rose-50 text-[#3E332B] border-[#E8DEC8]'
            }`}
          >
            逾期
          </button>

          <Link
            to="/admin/accounting?tab=shop"
            className="px-3 py-1.5 bg-[#FAF7F2] hover:bg-[#EFE6D8] border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#8B5B43] inline-flex items-center gap-1 whitespace-nowrap"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            看商城收入統計
          </Link>

          <button
            type="button"
            onClick={() => void fetchAdminOrders()}
            className="p-1.5 bg-[#8B5B43] hover:bg-[#724a35] text-white rounded-xl transition"
            title="重新整理"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setShowPickingModal(true)}
            className="px-3.5 py-2 bg-[#2C241E] hover:bg-[#3E332B] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition"
          >
            <BarChart3 className="w-3.5 h-3.5 text-amber-300" />
            <span>
              備貨揀貨統計單 ({selectedOrderIds.length > 0 ? `已勾選 ${selectedOrderIds.length} 筆` : `待備貨 ${pickingSummary.targetOrders.length} 筆`})
            </span>
          </button>

          {selectedOrderIds.length > 0 && (
            <button
              type="button"
              onClick={() => actions.handleNotifyArrival(selectedOrderIds)}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition"
            >
              <Send className="w-3.5 h-3.5" />
              <span>批次推播 LINE 到貨通知 ({selectedOrderIds.length})</span>
            </button>
          )}
        </div>
      </div>

      <ShopOrdersTable
        orders={orders}
        loadingOrders={loadingOrders}
        selectedOrderIds={selectedOrderIds}
        onToggleSelectAll={(checked) => {
          if (checked) setSelectedOrderIds(orders.map((o) => o.id));
          else setSelectedOrderIds([]);
        }}
        onToggleSelectOrder={(orderId, checked) => {
          if (checked) setSelectedOrderIds((prev) => [...prev, orderId]);
          else setSelectedOrderIds((prev) => prev.filter((id) => id !== orderId));
        }}
        onOpenVerify={actions.openVerifyModal}
        onOpenCollect={actions.openCollectModal}
        onOpenWishReply={(order) => {
          actions.setWishReplyOrder(order);
          actions.setWishReplyText(order.wish_reply || '');
        }}
        onOpenArrivalDate={(order) => {
          actions.setArrivalDateOrder(order);
          actions.setArrivalDateText(order.estimated_arrival || '');
        }}
        onNotifyArrival={actions.handleNotifyArrival}
        onMarkPickedUp={actions.handleMarkPickedUp}
        onCancelOrder={actions.handleCancelOrder}
        onOpenReleasePool={(order) => {
          actions.setReleasePoolOrder(order);
          actions.setReleasePoolNote('');
        }}
      />

      {orderTotalCount > 0 && (
        <div
          data-testid="shop-orders-pagination"
          className="flex items-center justify-between text-xs text-[#6D5D52] bg-white rounded-xl border border-[#E8DEC8] px-4 py-2.5"
        >
          <span>共 {orderTotalCount} 筆（第 {orderPage} / {orderTotalPages} 頁）</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={orderPage <= 1}
              onClick={() => {
                const prev = Math.max(1, orderPage - 1);
                setOrderPage(prev);
                void fetchAdminOrders({ page: prev });
              }}
              className="px-3 py-1 rounded-lg border border-[#E8DEC8] font-bold disabled:opacity-40 hover:bg-[#FAF7F2]"
            >
              上一頁
            </button>
            <button
              type="button"
              disabled={orderPage >= orderTotalPages}
              onClick={() => {
                const next = Math.min(orderTotalPages, orderPage + 1);
                setOrderPage(next);
                void fetchAdminOrders({ page: next });
              }}
              className="px-3 py-1 rounded-lg border border-[#E8DEC8] font-bold disabled:opacity-40 hover:bg-[#FAF7F2]"
            >
              下一頁
            </button>
          </div>
        </div>
      )}

      <ShopOrderVerifyModal
        order={actions.verifyModalOrder}
        storePaymentMethods={storePaymentMethods}
        verifyPaidAmount={actions.verifyPaidAmount}
        onVerifyPaidAmountChange={actions.setVerifyPaidAmount}
        verifyMethod={actions.verifyMethod}
        onVerifyMethodChange={actions.setVerifyMethod}
        verifyCashReceived={actions.verifyCashReceived}
        onVerifyCashReceivedChange={actions.setVerifyCashReceived}
        verifyIsFullPayment={actions.verifyIsFullPayment}
        onVerifyIsFullPaymentChange={actions.setVerifyIsFullPayment}
        verifySendLine={actions.verifySendLine}
        onVerifySendLineChange={actions.setVerifySendLine}
        verifyNotFoundConfirm={actions.verifyNotFoundConfirm}
        onVerifyNotFoundConfirmChange={actions.setVerifyNotFoundConfirm}
        verifyNotFoundNote={actions.verifyNotFoundNote}
        onVerifyNotFoundNoteChange={actions.setVerifyNotFoundNote}
        verifySubmitting={actions.verifySubmitting}
        verifyNotFoundSubmitting={actions.verifyNotFoundSubmitting}
        onClose={actions.closeVerifyModal}
        onSubmitVerify={() => void actions.handleVerifyPaymentSubmit()}
        onSubmitNotFound={actions.handleVerifyNotFoundSubmit}
      />

      <ShopOrderCollectModal
        order={actions.collectModalOrder}
        storePaymentMethods={storePaymentMethods}
        collectAmount={actions.collectAmount}
        onCollectAmountChange={actions.setCollectAmount}
        collectMethod={actions.collectMethod}
        onCollectMethodChange={actions.setCollectMethod}
        collectCashReceived={actions.collectCashReceived}
        onCollectCashReceivedChange={actions.setCollectCashReceived}
        collectSubmitting={actions.collectSubmitting}
        onClose={actions.closeCollectModal}
        onSubmitCollect={() => void actions.handleCollectBalanceSubmit()}
      />

      <ShopOrderActionModals
        wishReplyOrder={actions.wishReplyOrder}
        wishReplyText={actions.wishReplyText}
        onWishReplyTextChange={actions.setWishReplyText}
        onCloseWishReply={() => actions.setWishReplyOrder(null)}
        onSubmitWishReply={() => void actions.handleWishReplySubmit()}
        arrivalDateOrder={actions.arrivalDateOrder}
        arrivalDateText={actions.arrivalDateText}
        onArrivalDateTextChange={actions.setArrivalDateText}
        onCloseArrivalDate={() => actions.setArrivalDateOrder(null)}
        onSubmitArrivalDate={() => void actions.handleArrivalDateSubmit()}
        showPickingModal={showPickingModal}
        onClosePickingModal={() => setShowPickingModal(false)}
        pickingSummary={pickingSummary}
        selectedOrderCount={selectedOrderIds.length}
        allMergedBeadColors={allMergedBeadColors}
        showToast={showToast}
        cancelModalOrder={actions.cancelModalOrder}
        cancelRefundAmount={actions.cancelRefundAmount}
        onCancelRefundAmountChange={actions.setCancelRefundAmount}
        cancelRefundMethod={actions.cancelRefundMethod}
        onCancelRefundMethodChange={actions.setCancelRefundMethod}
        cancelReason={actions.cancelReason}
        onCancelReasonChange={actions.setCancelReason}
        cancelSubmitting={actions.cancelSubmitting}
        storePaymentMethods={storePaymentMethods}
        onCloseCancelModal={() => actions.setCancelModalOrder(null)}
        onSubmitCancelOrder={actions.handleConfirmCancelOrder}
        releasePoolOrder={actions.releasePoolOrder}
        releasePoolNote={actions.releasePoolNote}
        onReleasePoolNoteChange={actions.setReleasePoolNote}
        releasingPool={actions.releasingPool}
        onCloseReleasePool={() => actions.setReleasePoolOrder(null)}
        onSubmitReleasePool={actions.handleConfirmReleasePool}
      />
    </div>
  );
}
