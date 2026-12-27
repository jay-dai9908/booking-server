import type { ComponentType, ReactNode } from 'react';

export interface CustomerLayoutProps {
  header?: ReactNode;
  bottom?: ReactNode;
  children?: ReactNode;
  bare?: boolean;
  desktopWidth?: 'narrow' | 'wide';
  mainClassName?: string;
}

declare const CustomerLayout: ComponentType<CustomerLayoutProps>;
export default CustomerLayout;
