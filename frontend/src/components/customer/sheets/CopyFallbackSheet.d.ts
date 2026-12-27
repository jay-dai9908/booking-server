import type { ComponentType } from 'react';

export interface CopyFallbackSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  text?: string;
  lineShareText?: string;
}

declare const CopyFallbackSheet: ComponentType<CopyFallbackSheetProps>;
export default CopyFallbackSheet;
