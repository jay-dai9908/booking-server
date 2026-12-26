import type { ComponentType, ReactNode } from 'react';

export interface StatusPillProps {
  status?: string;
  label?: string | null;
  className?: string;
  children?: ReactNode;
  'data-testid'?: string;
}

declare const StatusPill: ComponentType<StatusPillProps>;
export default StatusPill;
