import type { ComponentType } from 'react';

export interface ReasonChipsProps {
  presets?: string[];
  value?: string;
  onChange: (reason: string) => void;
  label?: string | null;
  required?: boolean;
  className?: string;
}

declare const ReasonChips: ComponentType<ReasonChipsProps>;
export default ReasonChips;
