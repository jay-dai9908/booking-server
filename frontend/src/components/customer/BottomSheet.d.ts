import type { ComponentType, ReactNode } from 'react';

export interface BottomSheetProps {
  isOpen?: boolean;
  onClose?: () => void;
  title?: string;
  subtitle?: string;
  children?: ReactNode;
  size?: 'normal' | 'tall';
  desktopMaxWidth?: 'normal' | 'wide';
  dismissible?: boolean;
  className?: string;
  headerRight?: ReactNode;
  footer?: ReactNode;
  gap?: number;
}

declare const BottomSheet: ComponentType<BottomSheetProps>;
export default BottomSheet;
