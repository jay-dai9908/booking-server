import type { ComponentType } from 'react';
import type { FloorLiveBooking } from '@shared/types/floor.js';

export interface KioskQuickPanelProps {
  isOpen?: boolean;
  onClose?: () => void;
  bookings?: FloorLiveBooking[];
  initialBooking?: FloorLiveBooking | null;
}

declare const KioskQuickPanel: ComponentType<KioskQuickPanelProps>;
export default KioskQuickPanel;
