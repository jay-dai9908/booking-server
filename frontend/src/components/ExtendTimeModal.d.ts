import type { ComponentType } from 'react';
import type { FloorLiveBooking } from '@shared/types/floor.js';

export interface ExtendTimeModalProps {
  isOpen?: boolean;
  onClose?: () => void;
  reservation?: FloorLiveBooking | null;
  onSuccess?: () => void;
}

declare const ExtendTimeModal: ComponentType<ExtendTimeModalProps>;
export default ExtendTimeModal;
