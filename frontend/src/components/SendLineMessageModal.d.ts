import type { ComponentType } from 'react';
import type { FloorLiveBooking } from '@shared/types/floor.js';

export interface SendLineMessageModalProps {
  isOpen?: boolean;
  onClose?: () => void;
  user?: Record<string, unknown> | null;
  reservation?: FloorLiveBooking | null;
  onSuccess?: () => void;
}

declare const SendLineMessageModal: ComponentType<SendLineMessageModalProps>;
export default SendLineMessageModal;
