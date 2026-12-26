import type { ComponentType } from 'react';
import type { FloorLayout, FloorLiveBooking, FloorSeat } from '@shared/types/floor.js';

export interface CheckInPanelProps {
  isOpen?: boolean;
  onClose?: () => void;
  target?: FloorLiveBooking | null;
  activeSeats?: FloorSeat[];
  seatStatesMap?: Record<string, unknown>;
  layout?: Partial<FloorLayout> | Record<string, unknown> | null;
  onSuccess?: (data?: Record<string, unknown>, deferSeating?: boolean) => void;
  showToast?: (msg: string) => void;
}

declare const CheckInPanel: ComponentType<CheckInPanelProps>;
export default CheckInPanel;
