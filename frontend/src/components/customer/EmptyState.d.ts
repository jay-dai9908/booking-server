import type { ComponentType, ReactNode } from 'react';

export interface EmptyStateProps {
  title?: string;
  description?: string;
  action?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
  children?: ReactNode;
}

declare const EmptyState: ComponentType<EmptyStateProps>;
export default EmptyState;
