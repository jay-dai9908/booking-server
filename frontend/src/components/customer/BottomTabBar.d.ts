import type { ComponentType } from 'react';

export interface BottomTabBarProps {
  shopEnabled?: boolean;
  className?: string;
}

declare const BottomTabBar: ComponentType<BottomTabBarProps>;
export default BottomTabBar;
