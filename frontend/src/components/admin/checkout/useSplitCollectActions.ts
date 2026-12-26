import { useState, useRef } from 'react';
import {
  collectBillingPayment,
  markBillingUnpaid,
  refundBillingPayment,
  supplementBillingPayment,
  voidBillingPayment,
  waiveBillingPayment
} from '../../../api/billing';
import { returnFloorBoard } from '../../../api/floor';
import { postDisplayCheckout } from '../../../utils/display/checkoutSync';
import type { ActiveAfterPaymentBoard, ComputedPersonBill, PaymentRecord } from '@shared/types/billing.js';
import type { CheckoutBillData, PaymentCompletePayload } from './checkoutTypes';
import { genBatchUuid, getCheckoutErrorMessage, getErrorStatus } from './checkoutTypes';

interface UseSplitCollectActionsArgs {
  bookingRef: string;
  billData: CheckoutBillData | null;
  selectedPersonNos: number[];
  rawDueAmount: number;
  netCashDue: number;
  method: string;
  cashReceived: number;
  activePassTenders: Array<{ user_pass_id: number; person_no: number; units: number }>;
  note: string;
  autoPrint: boolean;
  displaySyncEnabled: boolean;
  onDisplayPaid?: (() => void) | null;
  onPaymentSuccess?: ((data: PaymentCompletePayload) => void) | null;
  onRefreshBill?: (() => Promise<unknown>) | null;
  onClose: () => void;
  setSuccessPaymentData: (d: PaymentCompletePayload | null) => void;
  splitPaidRef: React.MutableRefObject<boolean>;
}

export function useSplitCollectActions(args: UseSplitCollectActionsArgs) {
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [unpaidLoading, setUnpaidLoading] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [settleBoardLoading, setSettleBoardLoading] = useState(false);
  const supplementBatchIdRef = useRef(genBatchUuid());
  const refundBatchIdRef = useRef(genBatchUuid());

  const handleCollect = async () => {
    if (args.selectedPersonNos.length === 0) {
      setErrorMessage('請至少勾選一位顧客收款');
      return;
    }
    if (args.method === 'cash' && args.cashReceived > 0 && args.cashReceived < args.netCashDue) {
      setErrorMessage(`實收現金不足（應收 NT$${args.netCashDue}）`);
      return;
    }
    try {
      setLoading(true);
      setErrorMessage(null);
      const resData = await collectBillingPayment(args.bookingRef, {
        client_batch_id: genBatchUuid('b'),
        person_nos: args.selectedPersonNos,
        expected_amount: args.rawDueAmount,
        expected_net_amount: args.netCashDue,
        method: args.method === 'pass' ? 'cash' : args.method,
        cash_received: args.method === 'cash' ? (args.cashReceived > 0 ? args.cashReceived : args.netCashDue) : null,
        pass_tenders: args.activePassTenders,
        note: args.note,
        print: args.autoPrint
      });
      args.splitPaidRef.current = true;
      if (args.onDisplayPaid) args.onDisplayPaid();
      if (args.displaySyncEnabled) {
        postDisplayCheckout({
          booking_ref: args.bookingRef,
          phase: 'paid',
          person_nos: args.selectedPersonNos,
          method: args.method === 'pass' ? 'cash' : args.method,
          cash_received: args.method === 'cash' ? (args.cashReceived || args.netCashDue) : null
        });
      }
      const payData: PaymentCompletePayload = {
        ...resData,
        booking_ref: resData?.booking_ref || args.bookingRef,
        status: resData?.status || { code: 'paid', label: '已結清', pill_style: 'ok', covered: 0, total: 0, tags: [] }
      };
      args.setSuccessPaymentData(payData);
      if (args.onPaymentSuccess) args.onPaymentSuccess(payData);
    } catch (err) {
      console.error(err);
      if (getErrorStatus(err) === 409) {
        setErrorMessage('金額剛剛有變動，已自動重新整理帳單，請確認後再收款！');
        if (args.onRefreshBill) args.onRefreshBill();
      } else {
        setErrorMessage(getCheckoutErrorMessage(err, '收款失敗'));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSupplement = async (params: {
    supplementTarget: ComputedPersonBill | null;
    supplementType: string;
    selectedAddons: Record<string, number>;
    addonPresets: Array<{ id?: number | string; name: string }>;
    extraHours: number;
    actionItemLabel: string;
    actionAmount: number;
    supplementMethod: string;
    supplementCashReceived: number;
    currentSupplementAmount: number;
    onDone: () => void;
  }) => {
    if (!params.supplementTarget) return;
    const effectiveCash = params.supplementCashReceived > 0 ? params.supplementCashReceived : params.currentSupplementAmount;
    if (params.supplementMethod === 'cash' && effectiveCash < params.currentSupplementAmount) {
      setErrorMessage('實收現金不可小於補收金額');
      return;
    }
    try {
      setLoading(true);
      let items: Array<Record<string, unknown>> = [];
      if (params.supplementType === 'pending') {
        items = [{ type: 'pending', label: '結清待補收' }];
      } else if (params.supplementType === 'addon') {
        items = Object.entries(params.selectedAddons)
          .filter(([, qty]) => qty > 0)
          .map(([name, qty]) => {
            const preset = params.addonPresets.find((a) => a.name === name);
            return { type: 'addon', addon_id: preset?.id, name, qty };
          });
        if (items.length === 0) {
          setErrorMessage('請至少選擇一項加購品');
          setLoading(false);
          return;
        }
      } else if (params.supplementType === 'hours') {
        items = [{ type: 'hours', hours: params.extraHours }];
      } else if (params.supplementType === 'unlimited_diff') {
        items = [{ type: 'unlimited_diff' }];
      } else if (params.supplementType === 'other') {
        items = [{ type: 'other', label: params.actionItemLabel || '其他', amount: params.actionAmount }];
      }
      const resData = await supplementBillingPayment(args.bookingRef, {
        client_batch_id: supplementBatchIdRef.current,
        person_no: params.supplementTarget.person_no,
        items,
        method: params.supplementMethod,
        cash_received: params.supplementMethod === 'cash' ? effectiveCash : null,
        print: args.autoPrint
      });
      supplementBatchIdRef.current = genBatchUuid();
      params.onDone();
      if (args.onPaymentSuccess) args.onPaymentSuccess(resData);
      args.onClose();
    } catch (err) {
      setErrorMessage(getCheckoutErrorMessage(err, '補收失敗'));
    } finally {
      setLoading(false);
    }
  };

  const handleRefund = async (params: {
    refundTarget: ComputedPersonBill | null;
    actionReason: string;
    refundMethod: string;
    selectedPassRefundItem: { payment_id: number; remaining_units: number } | null;
    selectedPassRefundAmount: number;
    actionAmount: number;
    selectedCashPaymentId: number | null;
    onDone: () => void;
  }) => {
    if (!params.refundTarget) return;
    if (!params.actionReason) {
      setErrorMessage('請填寫退款原因');
      return;
    }
    if (params.refundMethod === 'pass' && (!params.selectedPassRefundItem || params.selectedPassRefundItem.remaining_units <= 0)) {
      setErrorMessage('請選擇一筆可退回的卡券付款紀錄');
      return;
    }
    try {
      setLoading(true);
      const resData = await refundBillingPayment(args.bookingRef, {
        client_batch_id: refundBatchIdRef.current,
        person_no: params.refundTarget.person_no,
        amount: params.refundMethod === 'pass' ? params.selectedPassRefundAmount : params.actionAmount,
        method: params.refundMethod,
        ...(params.refundMethod === 'pass' && params.selectedPassRefundItem
          ? { payment_id: params.selectedPassRefundItem.payment_id }
          : (params.selectedCashPaymentId ? { payment_id: params.selectedCashPaymentId } : {})),
        reason: params.actionReason,
        print: args.autoPrint
      });
      refundBatchIdRef.current = genBatchUuid();
      params.onDone();
      if (args.onPaymentSuccess) args.onPaymentSuccess(resData);
      args.onClose();
    } catch (err) {
      setErrorMessage(getCheckoutErrorMessage(err, '退款失敗'));
    } finally {
      setLoading(false);
    }
  };

  const handleVoidPayment = async (voidTargetPayment: PaymentRecord | null, actionReason: string, onDone: () => void) => {
    if (!voidTargetPayment) return;
    const trimmedReason = String(actionReason || '').trim();
    if (!trimmedReason) {
      setErrorMessage('請填寫作廢原因');
      return;
    }
    try {
      setLoading(true);
      const resData = await voidBillingPayment(voidTargetPayment.id, { reason: trimmedReason });
      onDone();
      if (args.onPaymentSuccess) args.onPaymentSuccess(resData);
      args.onClose();
    } catch (err) {
      setErrorMessage(getCheckoutErrorMessage(err, '作廢失敗'));
    } finally {
      setLoading(false);
    }
  };

  const handleWaive = async (actionReason: string, onDone: () => void) => {
    if (!String(actionReason || '').trim()) {
      setErrorMessage('請填寫免收原因');
      return;
    }
    try {
      setLoading(true);
      const resData = await waiveBillingPayment(args.bookingRef, {
        person_nos: args.selectedPersonNos,
        reason: String(actionReason).trim()
      });
      onDone();
      if (args.onPaymentSuccess) args.onPaymentSuccess(resData);
      args.onClose();
    } catch (err) {
      setErrorMessage(getCheckoutErrorMessage(err, '免收失敗'));
    } finally {
      setLoading(false);
    }
  };

  const handleMarkUnpaid = async (unpaidReason: string, onDone: () => void) => {
    if (!unpaidReason || !unpaidReason.trim()) return;
    try {
      setUnpaidLoading(true);
      const resData = await markBillingUnpaid(args.bookingRef, { reason: unpaidReason.trim() });
      onDone();
      setToastMsg('已標記未結帳');
      window.dispatchEvent(new CustomEvent('admin-data-updated'));
      if (args.onPaymentSuccess) {
        args.onPaymentSuccess({
          booking_ref: args.bookingRef,
          status: resData?.status || { code: 'unpaid', label: '未結帳', pill_style: 'danger', covered: 0, total: 0, tags: [] },
          message: '已標記未結帳'
        });
      }
      setTimeout(() => { args.onClose(); }, 800);
    } catch (err) {
      console.error('[handleMarkUnpaid] Error:', err);
      setErrorMessage(getCheckoutErrorMessage(err, '標記未結帳失敗'));
    } finally {
      setUnpaidLoading(false);
    }
  };

  const handleSettleBoardNow = async (settleBoardTarget: ActiveAfterPaymentBoard | null, onDone: () => void) => {
    if (!settleBoardTarget || !args.bookingRef) return;
    try {
      setSettleBoardLoading(true);
      await returnFloorBoard(args.bookingRef, settleBoardTarget.unit_group, {});
      onDone();
      if (args.onRefreshBill) await args.onRefreshBill();
      setToastMsg('已結算智能板費用，已列為待補收');
      setTimeout(() => setToastMsg(null), 2500);
    } catch (err) {
      setToastMsg(getCheckoutErrorMessage(err, '結算智能板失敗'));
      setTimeout(() => setToastMsg(null), 2500);
    } finally {
      setSettleBoardLoading(false);
    }
  };

  return {
    loading,
    errorMessage,
    setErrorMessage,
    unpaidLoading,
    toastMsg,
    settleBoardLoading,
    resetSupplementBatchId: () => { supplementBatchIdRef.current = genBatchUuid(); },
    resetRefundBatchId: () => { refundBatchIdRef.current = genBatchUuid(); },
    handleCollect,
    handleSupplement,
    handleRefund,
    handleVoidPayment,
    handleWaive,
    handleMarkUnpaid,
    handleSettleBoardNow
  };
}
