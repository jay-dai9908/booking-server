import type { ComponentType } from 'react';
import type { PaymentCompletePayload, PaymentRecord } from './checkoutTypes';

export interface CheckoutWorkbenchProps {
  isOpen?: boolean;
  onClose?: () => void;
  bookingRef: string;
  onPaymentSuccess?: (data: PaymentCompletePayload) => void;
  onSyncError?: (msg: string) => void;
  initialRefundPayment?: PaymentRecord | null;
}

declare const CheckoutWorkbench: ComponentType<CheckoutWorkbenchProps>;
export default CheckoutWorkbench;
