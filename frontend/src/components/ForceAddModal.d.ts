import type { ComponentType } from 'react';
import type { FloorLiveBooking, FloorSessionSlot } from '@shared/types/floor.js';

export interface ForceAddModalProps {
  isOpen?: boolean;
  onClose?: () => void;
  selectedSessionId?: number | null;
  preselectedSeats?: string[];
  initialPax?: number | null;
  sessions?: FloorSessionSlot[];
  selectedDate?: string | null;
  now?: Date | null;
  onSuccess?: (createdBooking?: FloorLiveBooking | null, isWait?: boolean) => void;
}

declare const ForceAddModal: ComponentType<ForceAddModalProps>;
export default ForceAddModal;
