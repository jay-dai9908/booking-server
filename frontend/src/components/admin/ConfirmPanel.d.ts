import type { ComponentType, ReactNode } from 'react';

export interface ConfirmPanelProps {
  isOpen?: boolean;
  onClose?: () => void;
  onConfirm?: () => void;
  title?: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  variant?: string;
  loading?: boolean;
  disabled?: boolean;
  children?: ReactNode;
}

declare const ConfirmPanel: ComponentType<ConfirmPanelProps>;
export default ConfirmPanel;
