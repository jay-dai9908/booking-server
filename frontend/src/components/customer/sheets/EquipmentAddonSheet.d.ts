import type { ComponentType } from 'react';
import type { HistoryReservationDto } from '../../../api/history';

export interface EquipmentAddonSheetProps {
  isOpen: boolean;
  onClose: () => void;
  reservation: HistoryReservationDto | null;
  onSuccess?: () => void | Promise<void>;
}

declare const EquipmentAddonSheet: ComponentType<EquipmentAddonSheetProps>;
export default EquipmentAddonSheet;
