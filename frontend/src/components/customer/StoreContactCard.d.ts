import type { ComponentType } from 'react';

export interface StoreContactCardProps {
  globalSettings?: Record<string, unknown> | null;
  urgent?: boolean;
  title?: string;
  message?: string;
  showLine?: boolean;
  showPhone?: boolean;
  lineLabel?: string;
  className?: string;
}

declare const StoreContactCard: ComponentType<StoreContactCardProps>;
export default StoreContactCard;
