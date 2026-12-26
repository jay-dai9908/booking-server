import type { ComponentType } from 'react';

export interface MonthCalendarProps {
  year?: number;
  month?: number;
  currentMonth?: Date | string;
  dayStateMap?: Record<string, string>;
  sessionsByDate?: Record<string, unknown[]>;
  selfServiceDates?: Record<string, unknown>;
  dayInfoByDate?: Record<string, unknown>;
  selectedDate?: string;
  onSelectDate?: (dateStr: string) => void;
  allowPast?: boolean;
  allowClosed?: boolean;
  className?: string;
}

declare const MonthCalendar: ComponentType<MonthCalendarProps>;
export default MonthCalendar;
