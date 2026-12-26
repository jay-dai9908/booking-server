import type { ComponentType } from 'react';
import type { FloorBoardUnit, FloorLiveBooking } from '@shared/types/floor.js';

export interface SeatActionPanelProps {
  isOpen?: boolean;
  onClose?: () => void;
  target?: { seat?: unknown; seatInfo?: unknown; booking?: FloorLiveBooking | null } | null;
  onCheckout?: (bookingRef: string) => void;
  onDetails?: (bookingRef: string) => void;
  onTimerAction?: (bookingRef: string, personNos: number[] | 'all', action: string) => void;
  onMoveSeat?: (args: { booking: FloorLiveBooking; fromSeat: string | null; personNo: number; isSeatAssign?: boolean }) => void;
  onMoveToWait?: (booking: FloorLiveBooking, fromSeat: string | null) => void;
  onBoardPauseToggle?: (bookingRef: string, unitGroup: string, isCurrentlyPaused: boolean) => void;
  onBoardReturn?: (args: { booking: FloorLiveBooking; board: FloorBoardUnit; personNo: number; seatCode: string | null }) => void;
  onBoardSwap?: (args: { booking: FloorLiveBooking; board: FloorBoardUnit; personNo: number; seatCode: string | null }) => void;
  onAddBoard?: (booking: FloorLiveBooking, personNo: number, person?: unknown) => void;
  onExtendTime?: (booking: FloorLiveBooking) => void;
  onForceAdd?: (seatCode?: string) => void;
  onCheckIn?: (booking: FloorLiveBooking) => void;
  onLeave?: (bookingRef: string, personNo: number) => void;
  onRemovePerson?: (bookingRef: string, personNo: number) => void;
  onSupplement?: (bookingRef: string) => void;
  onRefund?: (bookingRef: string) => void;
  serverNow?: Date;
}

declare const SeatActionPanel: ComponentType<SeatActionPanelProps>;
export default SeatActionPanel;
