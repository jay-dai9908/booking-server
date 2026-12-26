import type { ComponentType } from 'react';
import type { FloorLiveBooking, FloorSeat, FloorSessionSlot } from '@shared/types/floor.js';

export interface TimelineGridProps {
  seats?: FloorSeat[];
  bookings?: FloorLiveBooking[];
  sessions?: FloorSessionSlot[];
  onBookingClick?: ((booking: FloorLiveBooking) => void) | null;
  onEmptySlotClick?: ((seatCode: string, session?: FloorSessionSlot) => void) | null;
  className?: string;
}

declare const TimelineGrid: ComponentType<TimelineGridProps>;
export default TimelineGrid;
