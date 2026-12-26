import { useRef, useState, type FormEvent } from 'react';
import type { CancelShopOrderRequest, ShopOrder } from '@shared/types/shop.js';
import {
  cancelAdminShopOrder,
  collectAdminShopOrderBalance,
  notifyAdminShopOrderArrival,
  releaseAdminShopOrderPoolAccount,
  updateAdminShopOrder,
  verifyAdminShopOrderPayment
} from '../../../api/shop';
import {
  genShopBatchId,
  getShopErrorMessage,
  type ConfirmDialogState,
  type ShowToastFn,
  type StorePaymentOption
} from './shopTypes';

interface UseShopOrdersActionsArgs {
  storePaymentMethods: StorePaymentOption[];
  fetchAdminOrders: () => Promise<void>;
  showToast: ShowToastFn;
  onConfirmDialog: (dialog: ConfirmDialogState) => void;
}

export function useShopOrdersActions({
  storePaymentMethods,
  fetchAdminOrders,
  showToast,
  onConfirmDialog
}: UseShopOrdersActionsArgs) {
  const [verifyModalOrder, setVerifyModalOrder] = useState<ShopOrder | null>(null);
  const [verifyPaidAmount, setVerifyPaidAmount] = useState('');
  const [verifyMethod, setVerifyMethod] = useState('transfer');
  const [verifyCashReceived, setVerifyCashReceived] = useState('');
  const [verifyIsFullPayment, setVerifyIsFullPayment] = useState(false);
  const [verifySendLine, setVerifySendLine] = useState(true);
  const [verifyNotFoundConfirm, setVerifyNotFoundConfirm] = useState(false);
  const [verifyNotFoundNote, setVerifyNotFoundNote] = useState('');
  const [verifyNotFoundSubmitting, setVerifyNotFoundSubmitting] = useState(false);
  const [verifySubmitting, setVerifySubmitting] = useState(false);
  const verifyBatchIdRef = useRef<string | null>(null);

  const [collectModalOrder, setCollectModalOrder] = useState<ShopOrder | null>(null);
  const [collectAmount, setCollectAmount] = useState('');
  const [collectMethod, setCollectMethod] = useState('cash');
  const [collectCashReceived, setCollectCashReceived] = useState('');
  const [collectSubmitting, setCollectSubmitting] = useState(false);
  const collectBatchIdRef = useRef<string | null>(null);

  const [wishReplyOrder, setWishReplyOrder] = useState<ShopOrder | null>(null);
  const [wishReplyText, setWishReplyText] = useState('');

  const [releasePoolOrder, setReleasePoolOrder] = useState<ShopOrder | null>(null);
  const [releasePoolNote, setReleasePoolNote] = useState('');
  const [releasingPool, setReleasingPool] = useState(false);

  const [cancelModalOrder, setCancelModalOrder] = useState<ShopOrder | null>(null);
  const [cancelRefundAmount, setCancelRefundAmount] = useState('0');
  const [cancelRefundMethod, setCancelRefundMethod] = useState('cash');
  const [cancelReason, setCancelReason] = useState('');
  const [cancelSubmitting, setCancelSubmitting] = useState(false);

  const [arrivalDateOrder, setArrivalDateOrder] = useState<ShopOrder | null>(null);
  const [arrivalDateText, setArrivalDateText] = useState('');

  const openVerifyModal = (order: ShopOrder) => {
    const bal = Math.max(0, order.balance_amount ?? order.total_amount - (order.paid_amount || 0));
    verifyBatchIdRef.current = genShopBatchId('sv');
    setVerifyModalOrder(order);
    setVerifyPaidAmount(String(Math.min(bal, order.deposit_required || bal)));
    setVerifyMethod('transfer');
    setVerifyCashReceived('');
    setVerifyIsFullPayment(false);
    setVerifySendLine(true);
    setVerifyNotFoundConfirm(false);
    setVerifyNotFoundNote('');
  };

  const closeVerifyModal = () => {
    verifyBatchIdRef.current = null;
    setVerifyModalOrder(null);
  };

  const openCollectModal = (order: ShopOrder) => {
    collectBatchIdRef.current = genShopBatchId('sc');
    setCollectModalOrder(order);
    setCollectAmount(String(order.balance_amount));
    setCollectMethod('cash');
    setCollectCashReceived('');
  };

  const closeCollectModal = () => {
    collectBatchIdRef.current = null;
    setCollectModalOrder(null);
  };

  const handleVerifyPaymentSubmit = async () => {
    if (!verifyModalOrder || verifySubmitting || verifyNotFoundSubmitting) return;
    setVerifySubmitting(true);
    try {
      if (!verifyBatchIdRef.current) {
        verifyBatchIdRef.current = genShopBatchId('sv');
      }
      const amtNum = parseInt(verifyPaidAmount, 10);
      const balance = Math.max(
        0,
        verifyModalOrder.balance_amount ?? verifyModalOrder.total_amount - (verifyModalOrder.paid_amount || 0)
      );
      const finalAmt = verifyIsFullPayment
        ? balance
        : Number.isInteger(amtNum) && amtNum > 0
          ? amtNum
          : Math.min(balance, verifyModalOrder.deposit_required);

      await verifyAdminShopOrderPayment(verifyModalOrder.id, {
        amount: finalAmt,
        method: verifyMethod || 'transfer',
        cash_received: verifyMethod === 'cash' && verifyCashReceived !== '' ? parseInt(verifyCashReceived, 10) : undefined,
        client_batch_id: verifyBatchIdRef.current,
        is_full_payment: verifyIsFullPayment,
        send_line_notification: verifySendLine
      });
      verifyBatchIdRef.current = null;
      setVerifyModalOrder(null);
      setVerifyNotFoundConfirm(false);
      setVerifyNotFoundNote('');
      await fetchAdminOrders();
      window.dispatchEvent(new CustomEvent('admin-data-updated'));
    } catch (err) {
      showToast('對帳確認失敗：' + getShopErrorMessage(err), 'error');
    } finally {
      setVerifySubmitting(false);
    }
  };

  const handleVerifyNotFoundSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!verifyModalOrder || !verifyNotFoundNote.trim() || verifySubmitting || verifyNotFoundSubmitting) return;
    setVerifyNotFoundSubmitting(true);
    try {
      const res = await verifyAdminShopOrderPayment(verifyModalOrder.id, {
        no_payment_found: true,
        note: verifyNotFoundNote.trim()
      });
      showToast(res.message || '已標記為「已對帳・查無入帳」', 'info');
      verifyBatchIdRef.current = null;
      setVerifyModalOrder(null);
      setVerifyNotFoundConfirm(false);
      setVerifyNotFoundNote('');
      await fetchAdminOrders();
      window.dispatchEvent(new CustomEvent('admin-data-updated'));
    } catch (err) {
      showToast('標記查無入帳失敗：' + getShopErrorMessage(err), 'error');
    } finally {
      setVerifyNotFoundSubmitting(false);
    }
  };

  const handleCollectBalanceSubmit = async () => {
    if (!collectModalOrder || collectSubmitting) return;
    try {
      setCollectSubmitting(true);
      if (!collectBatchIdRef.current) {
        collectBatchIdRef.current = genShopBatchId('sc');
      }
      const amtNum = parseInt(collectAmount, 10);
      await collectAdminShopOrderBalance(collectModalOrder.id, {
        amount: amtNum,
        method: collectMethod || 'cash',
        cash_received: collectMethod === 'cash' && collectCashReceived !== '' ? parseInt(collectCashReceived, 10) : undefined,
        client_batch_id: collectBatchIdRef.current
      });
      collectBatchIdRef.current = null;
      setCollectModalOrder(null);
      await fetchAdminOrders();
      window.dispatchEvent(new CustomEvent('admin-data-updated'));
      showToast('尾款收款完成！');
    } catch (err) {
      showToast('收尾款失敗：' + getShopErrorMessage(err), 'error');
    } finally {
      setCollectSubmitting(false);
    }
  };

  const handleWishReplySubmit = async () => {
    if (!wishReplyOrder) return;
    try {
      await updateAdminShopOrder(wishReplyOrder.id, { wish_reply: wishReplyText.trim() || null });
      setWishReplyOrder(null);
      await fetchAdminOrders();
    } catch (err) {
      showToast('儲存許願回覆失敗：' + getShopErrorMessage(err), 'error');
    }
  };

  const handleArrivalDateSubmit = async () => {
    if (!arrivalDateOrder) return;
    try {
      await updateAdminShopOrder(arrivalDateOrder.id, { estimated_arrival: arrivalDateText.trim() || null });
      setArrivalDateOrder(null);
      await fetchAdminOrders();
    } catch (err) {
      showToast('更新預計到貨日失敗：' + getShopErrorMessage(err), 'error');
    }
  };

  const handleNotifyArrival = (orderIds: number[]) => {
    if (!orderIds || orderIds.length === 0) return;
    onConfirmDialog({
      title: '發送到貨通知',
      message: `確定要向選取的 ${orderIds.length} 筆訂單發送「商品到貨 LINE 取件通知」嗎？`,
      confirmText: '發送通知',
      danger: false,
      onConfirm: async () => {
        try {
          const res = await notifyAdminShopOrderArrival({ order_ids: orderIds });
          showToast(res.message || '到貨通知已成功推播！', 'success');
          await fetchAdminOrders();
          window.dispatchEvent(new CustomEvent('admin-data-updated'));
        } catch (err) {
          showToast('發送到貨通知失敗：' + getShopErrorMessage(err), 'error');
        }
      }
    });
  };

  const handleMarkPickedUp = (orderId: number) => {
    onConfirmDialog({
      title: '確認現場取貨',
      message: '確定顧客已完成現場取貨嗎？取貨完成後若含有贈品卡將自動發放至會員帳號！',
      confirmText: '確認取貨',
      danger: false,
      onConfirm: async () => {
        try {
          await updateAdminShopOrder(orderId, { order_status: 'picked_up' });
          await fetchAdminOrders();
          window.dispatchEvent(new CustomEvent('admin-data-updated'));
        } catch (err) {
          showToast('更新取貨狀態失敗：' + getShopErrorMessage(err), 'error');
        }
      }
    });
  };

  const handleCancelOrder = (order: ShopOrder) => {
    const paidAmt = order.paid_amount || 0;
    const defaultMethod = storePaymentMethods[0]?.key || 'cash';
    setCancelModalOrder(order);
    setCancelRefundAmount(String(paidAmt));
    setCancelRefundMethod(defaultMethod);
    setCancelReason('');
  };

  const handleConfirmCancelOrder = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!cancelModalOrder) return;
    const paidAmt = cancelModalOrder.paid_amount || 0;
    const body: CancelShopOrderRequest = { reason: cancelReason.trim() };
    if (paidAmt > 0) {
      const parsed = Number(cancelRefundAmount);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > paidAmt) {
        showToast(`退款金額須為 0 到 ${paidAmt} 之間的整數`, 'error');
        return;
      }
      if (parsed < paidAmt && !cancelReason.trim()) {
        showToast('部分退款或不退款請填寫原因', 'error');
        return;
      }
      body.refund_amount = parsed;
      if (parsed > 0) {
        body.refund_method = cancelRefundMethod || 'cash';
      }
    }

    setCancelSubmitting(true);
    try {
      const res = await cancelAdminShopOrder(cancelModalOrder.id, body);
      showToast(res.message || '訂單已取消', 'success');
      setCancelModalOrder(null);
      await fetchAdminOrders();
      window.dispatchEvent(new CustomEvent('admin-data-updated'));
    } catch (err) {
      showToast('取消訂單失敗：' + getShopErrorMessage(err), 'error');
    } finally {
      setCancelSubmitting(false);
    }
  };

  const handleConfirmReleasePool = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!releasePoolOrder || !releasePoolNote.trim()) return;
    setReleasingPool(true);
    try {
      const res = await releaseAdminShopOrderPoolAccount(releasePoolOrder.id, {
        note: releasePoolNote.trim()
      });
      showToast(res.message || '已釋放收款帳號回帳號池', 'success');
      setReleasePoolOrder(null);
      setReleasePoolNote('');
      await fetchAdminOrders();
      window.dispatchEvent(new CustomEvent('admin-data-updated'));
    } catch (err) {
      showToast('釋放收款帳號失敗：' + getShopErrorMessage(err), 'error');
    } finally {
      setReleasingPool(false);
    }
  };

  return {
    verifyModalOrder,
    verifyPaidAmount,
    setVerifyPaidAmount,
    verifyMethod,
    setVerifyMethod,
    verifyCashReceived,
    setVerifyCashReceived,
    verifyIsFullPayment,
    setVerifyIsFullPayment,
    verifySendLine,
    setVerifySendLine,
    verifyNotFoundConfirm,
    setVerifyNotFoundConfirm,
    verifyNotFoundNote,
    setVerifyNotFoundNote,
    verifyNotFoundSubmitting,
    verifySubmitting,
    openVerifyModal,
    closeVerifyModal,
    handleVerifyPaymentSubmit,
    handleVerifyNotFoundSubmit,
    collectModalOrder,
    collectAmount,
    setCollectAmount,
    collectMethod,
    setCollectMethod,
    collectCashReceived,
    setCollectCashReceived,
    collectSubmitting,
    openCollectModal,
    closeCollectModal,
    handleCollectBalanceSubmit,
    wishReplyOrder,
    setWishReplyOrder,
    wishReplyText,
    setWishReplyText,
    handleWishReplySubmit,
    arrivalDateOrder,
    setArrivalDateOrder,
    arrivalDateText,
    setArrivalDateText,
    handleArrivalDateSubmit,
    cancelModalOrder,
    setCancelModalOrder,
    cancelRefundAmount,
    setCancelRefundAmount,
    cancelRefundMethod,
    setCancelRefundMethod,
    cancelReason,
    setCancelReason,
    cancelSubmitting,
    handleCancelOrder,
    handleConfirmCancelOrder,
    releasePoolOrder,
    setReleasePoolOrder,
    releasePoolNote,
    setReleasePoolNote,
    releasingPool,
    handleConfirmReleasePool,
    handleNotifyArrival,
    handleMarkPickedUp
  };
}
