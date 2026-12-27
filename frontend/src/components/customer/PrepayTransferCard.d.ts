import type { ComponentType } from 'react';
import type { HistoryReservationDto } from '../../api/history';

export interface PrepayTransferCardProps {
  reservation: HistoryReservationDto;
  onReported?: () => void | Promise<void>;
  mode?: 'create' | 'edit';
  onCancelEdit?: () => void;
}

declare const PrepayTransferCard: ComponentType<PrepayTransferCardProps>;
export default PrepayTransferCard;
