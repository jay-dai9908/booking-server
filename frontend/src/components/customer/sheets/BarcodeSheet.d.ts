import type { ComponentType } from 'react';

export interface BarcodeSheetData {
  ref?: string;
  bookingRef?: string;
  summary?: string;
  summaryText?: string;
  isPass?: boolean;
  passCode?: string;
  passName?: string;
}

export interface BarcodeSheetProps {
  isOpen: boolean;
  onClose: () => void;
  data?: BarcodeSheetData | null;
  bookingRef?: string;
  summaryText?: string;
  isPass?: boolean;
  passCode?: string;
  passName?: string;
}

declare const BarcodeSheet: ComponentType<BarcodeSheetProps>;
export default BarcodeSheet;
