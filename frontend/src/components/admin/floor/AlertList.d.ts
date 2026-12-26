import type { ComponentType } from 'react';
import type { FloorAlert } from '@shared/types/floor.js';

export interface AlertListProps {
  alerts?: FloorAlert[];
  onSelectAlert?: (alert: FloorAlert) => void;
  onMarkNoShow?: (bookingRef: string) => void;
  onMarkLeftAll?: (bookingRef: string) => void;
  disabled?: boolean;
  disabledMessage?: string;
}

declare const AlertList: ComponentType<AlertListProps>;
export default AlertList;
