import type { ComponentType, ReactNode } from 'react';

export interface ResponsivePanelProps {
  isOpen?: boolean;
  onClose?: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  children?: ReactNode;
  width?: number;
  dismissible?: boolean;
  className?: string;
  headerRight?: ReactNode;
  footer?: ReactNode;
}

declare const ResponsivePanel: ComponentType<ResponsivePanelProps>;
export default ResponsivePanel;
