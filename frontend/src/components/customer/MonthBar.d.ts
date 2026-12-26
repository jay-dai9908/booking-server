import type { ComponentType } from 'react';

export interface MonthBarProps {
  monthTitle?: string;
  calendarMonth?: Date | string;
  selectedDate?: string;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  onPrevMonth?: () => void;
  onNextMonth?: () => void;
  onChangeCalendarMonth?: (month: string) => void;
  canPrevMonth?: boolean;
  canNextMonth?: boolean;
  className?: string;
}

declare const MonthBar: ComponentType<MonthBarProps>;
export default MonthBar;
