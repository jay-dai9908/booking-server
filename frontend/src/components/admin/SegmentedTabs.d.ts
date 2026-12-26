import type { ComponentType, ReactNode } from 'react';

export interface SegmentedTabItem {
  id: string;
  label: string;
  icon?: ReactNode;
  badge?: string | number | null;
  'data-testid'?: string;
}

export interface SegmentedTabsProps {
  tabs?: SegmentedTabItem[];
  activeId?: string;
  activeTab?: string;
  onChange: (id: string) => void;
  className?: string;
}

declare const SegmentedTabs: ComponentType<SegmentedTabsProps>;
export default SegmentedTabs;
