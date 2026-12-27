import type { ComponentType } from 'react';
import type { HistoryReservationDto } from '../../api/history';

export interface EntryPassCardProps {
  bookingRef: string;
  reservation: HistoryReservationDto;
  customerPhone?: string | null;
  globalSettings?: Record<string, unknown> | null;
  onCheckInSuccess?: () => void | Promise<void>;
  onRefreshParent?: () => void | Promise<void>;
  onCopyCompanionGuide?: (reservation: HistoryReservationDto) => void | Promise<void>;
}

declare const EntryPassCard: ComponentType<EntryPassCardProps>;
export default EntryPassCard;
