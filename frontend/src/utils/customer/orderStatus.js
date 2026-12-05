export const ORDER_PROGRESS_STEPS = ['已下單', '付訂金', '備貨中', '已到貨', '已取貨'];

/**
 * Compute status pill and 0-indexed StepIndicator step for a customer shop order.
 * Steps: 0=已下單, 1=付訂金, 2=備貨中, 3=已到貨, 4=已取貨.
 */
export function getOrderStatusInfo(o) {
  if (!o) {
    return { pill: { variant: 'low', text: '待付訂金' }, step: 1 };
  }
  if (o.order_status === 'cancelled') {
    return { pill: { variant: 'full', text: '已取消' }, step: 'none' };
  }
  if (o.payment_status === 'refunded') {
    return { pill: { variant: 'full', text: '已退款' }, step: 'none' };
  }
  if (o.order_status === 'picked_up') {
    return { pill: { variant: 'full', text: '已取貨' }, step: 'all' };
  }
  if (o.order_status === 'arrived') {
    return { pill: { variant: 'peach', text: '已到貨，可取貨' }, step: 3 };
  }
  if (o.payment_status === 'deposit_verified' || o.payment_status === 'fully_paid') {
    return { pill: { variant: 'brand', text: '備貨中' }, step: 2 };
  }
  if (o.payment_status === 'verified_unpaid') {
    return { pill: { variant: 'full', text: '查無匯款' }, step: 1 };
  }
  if (o.payment_status === 'reported_pending_verify') {
    return { pill: { variant: 'low', text: '待確認入帳' }, step: 1 };
  }
  return { pill: { variant: 'low', text: '待付訂金' }, step: 1 };
}

/**
 * Compute cancellation guidance message when online cancel is disabled for an active reservation.
 */
export function resolveNonCancellableNotice(r, { canCancel, isDetailEnded }) {
  if (!r || canCancel || r.status === 'cancelled') return null;
  if (r.is_paid) {
    return '已付款的預約請洽門市取消';
  }
  if (isDetailEnded) return null;
  if (r.is_self_service && r.prepay) {
    const st = r.prepay.status;
    if (st === 'reported_pending_verify') {
      return '已回報匯款待對帳，如需取消或異動請洽門市';
    }
    if (st === 'mismatch') {
      return '匯款對帳異常，如需修改或取消請洽門市';
    }
    if (st === 'verified' && (r.prepay.amount_due ?? 0) > 0) {
      return '已付款的預約請洽門市取消';
    }
  }
  return '預約已開始，如需協助請洽門市';
}
