import type { ComponentType } from 'react';
import type { CheckoutBookingView, PaymentCompletePayload } from './checkoutTypes';

export interface PaymentCompleteViewProps {
  data: PaymentCompletePayload;
  bookingRef: string;
  booking?: CheckoutBookingView | null;
  onNextPerson: (nextPersonNo: number) => void;
  onDone: () => void;
}

declare const PaymentCompleteView: ComponentType<PaymentCompleteViewProps>;
export default PaymentCompleteView;
