import type { ComponentType } from 'react';

export interface CashPadProps {
  dueAmount?: number;
  cashReceived?: number;
  onChange: (val: number) => void;
  className?: string;
}

declare const CashPad: ComponentType<CashPadProps>;
export default CashPad;
