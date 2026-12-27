import type { ComponentType } from 'react';

export interface ConfirmSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title?: string;
  summary?: string;
  description?: string;
  confirmText?: string;
  cancelText?: string;
  confirmVariant?: 'primary' | 'secondary' | 'danger' | 'text';
  loading?: boolean;
}

declare const ConfirmSheet: ComponentType<ConfirmSheetProps>;
export default ConfirmSheet;
