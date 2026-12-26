import type { ComponentType } from 'react';

export interface MoneyInputProps {
  value?: number | string | null;
  onChange: (val: number) => void;
  allowNegative?: boolean;
  allowEmpty?: boolean;
  label?: string | null;
  placeholder?: string;
  className?: string;
}

declare const MoneyInput: ComponentType<MoneyInputProps>;
export default MoneyInput;
