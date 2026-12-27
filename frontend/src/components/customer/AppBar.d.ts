import type { ComponentType, ReactNode } from 'react';

export interface AppBarProps {
  variant?: 'brandTwoLine' | 'back' | 'backTwoLine';
  subtitle?: string;
  right?: ReactNode;
  onBack?: () => void;
  showDesktopNav?: boolean;
  shopEnabled?: boolean;
  className?: string;
}

declare const AppBar: ComponentType<AppBarProps>;
export default AppBar;
