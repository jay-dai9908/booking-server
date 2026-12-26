import type { ForwardRefExoticComponent, RefAttributes } from 'react';

export interface DateStripItem {
  dateStr: string;
  state?: string;
  [key: string]: unknown;
}

export interface DateStripProps {
  dates?: DateStripItem[];
  selectedDate?: string;
  onSelectDate?: (dateStr: string) => void;
  onVisibleMonthChange?: (dateStr: string) => void;
  sessionsByDate?: Record<string, unknown[]>;
  selfServiceDates?: Record<string, unknown>;
  allowClosed?: boolean;
  className?: string;
}

declare const DateStrip: ForwardRefExoticComponent<DateStripProps & RefAttributes<HTMLDivElement>>;
export default DateStrip;
