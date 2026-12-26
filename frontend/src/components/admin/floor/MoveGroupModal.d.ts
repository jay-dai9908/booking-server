import type { ComponentType } from 'react';
import type { FloorLiveBooking } from '@shared/types/floor.js';

export interface MoveGroupModalProps {
  isOpen?: boolean;
  onClose?: () => void;
  booking?: FloorLiveBooking | null;
  layout?: Record<string, unknown> | null;
  seatStates?: Record<string, unknown>;
  onSuccess?: () => void;
  showToast?: (msg: string) => void;
}

declare const MoveGroupModal: ComponentType<MoveGroupModalProps>;
export default MoveGroupModal;
