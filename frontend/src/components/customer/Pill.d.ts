import type { ComponentType, MouseEventHandler, ReactNode } from 'react';

export type PillVariant = 'ok' | 'low' | 'full' | 'brand' | 'peach';

export interface PillProps {
  children?: ReactNode;
  variant?: PillVariant | string;
  selected?: boolean;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  className?: string;
  disabled?: boolean;
  'data-testid'?: string;
}

declare const Pill: ComponentType<PillProps>;
export default Pill;
