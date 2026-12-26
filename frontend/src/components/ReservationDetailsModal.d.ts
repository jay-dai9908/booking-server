import type { ComponentType } from 'react';

export interface ReservationDetailsModalProps {
  bookingRef: string;
  onClose?: () => void;
  onUpdate?: () => void;
}

declare const ReservationDetailsModal: ComponentType<ReservationDetailsModalProps>;
export default ReservationDetailsModal;
