import type { ComponentType } from 'react';
import type { PassTenderSelection } from './checkoutTypes';

export interface PassTenderSheetProps {
  isOpen?: boolean;
  onClose?: () => void;
  bookingRef: string;
  personNo: number;
  onSelectPass: (passTender: PassTenderSelection) => void;
  existingTenders?: PassTenderSelection[];
}

declare const PassTenderSheet: ComponentType<PassTenderSheetProps>;
export default PassTenderSheet;
