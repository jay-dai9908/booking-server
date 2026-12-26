import type { ComponentType } from 'react';
import type { PaymentMethodOption } from '@shared/types/billing.js';

export interface PayMethodGridProps {
  value?: string;
  onChange: (methodKey: string) => void;
  methods?: PaymentMethodOption[];
  hidePass?: boolean;
  className?: string;
}

declare const PayMethodGrid: ComponentType<PayMethodGridProps>;
export default PayMethodGrid;
