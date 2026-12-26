import type { ComponentType } from 'react';
import type { FloorLiveBooking, FloorSeat, FloorTable } from '@shared/types/floor.js';

export interface TablePanelProps {
  isOpen?: boolean;
  onClose?: () => void;
  table?: FloorTable | null;
  seats?: FloorSeat[];
  seatStates?: Record<string, unknown>;
  bookings?: FloorLiveBooking[];
  onCheckout?: (bookingRef: string) => void;
  onDetails?: (bookingRef: string) => void;
  onCheckIn?: (booking: FloorLiveBooking) => void;
  onExtendTime?: (booking: FloorLiveBooking) => void;
  onMoveGroup?: (booking: FloorLiveBooking) => void;
  onTimerAction?: (bookingRef: string, personNos: number[] | 'all', action: string) => void;
  onOpenSeatAction?: (seat: FloorSeat, seatInfo: unknown, booking: FloorLiveBooking | null) => void;
  onMoveSeat?: (args: { booking: FloorLiveBooking; fromSeat: string | null; personNo: number; isSeatAssign?: boolean }) => void;
  onSwapBoard?: (args: { booking: FloorLiveBooking; personNo: number; seatCode: string | null }) => void;
  onAddBoard?: (args: { booking: FloorLiveBooking; personNo: number }) => void;
  onRemovePerson?: (bookingRef: string, personNo: number) => void;
  onForceAdd?: (initialSessionId?: number | null, preselectedSeats?: string[]) => void;
  refresh?: () => Promise<unknown>;
  serverNow?: Date;
  showToast?: (msg: string) => void;
}

declare const TablePanel: ComponentType<TablePanelProps>;
export default TablePanel;
