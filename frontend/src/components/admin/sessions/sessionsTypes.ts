import type { AxiosError } from 'axios';
import { addDays, format, getDay } from 'date-fns';
import { toTaipeiDateString } from '@shared/time.js';

export const DEFAULT_CLOSURE_ANNOUNCEMENT =
  '拾光製所 {日期} 臨時公休，您預約的 {時段}（{人數} 位）已取消。{店家說明}造成不便非常抱歉，如需改約請直接回覆這個 LINE。';

export const DAY_TYPE_LABELS: Record<string, string> = {
  unchanged: '不變',
  auto: '自動（依星期與時段）',
  weekday: '平日',
  holiday: '假日',
  self: '半自助日',
  closed: '公休'
};

export interface BusinessHoursDay {
  start: string;
  end: string;
}

export interface BusinessHoursConfig {
  weekday: BusinessHoursDay;
  saturday: BusinessHoursDay;
  sunday: BusinessHoursDay;
}

export interface KioskSettingsSummary {
  prepay_deadline_hour: number;
  early_minutes: number;
  after_close_minutes: number;
  max_unpaid_self_bookings: number;
  guide_config: Record<string, string> | null;
  self_cash_open: boolean;
}

export interface BatchConfirmState {
  payload: Record<string, unknown>;
  daysCount: number;
  hourlySummary: string;
  unlimitedSummary: string;
  allowUnlimitedSummary: string;
  selfServiceSummary: string;
}

export interface AffectConfirmState {
  mode: 'single' | 'batch';
  message: string;
  payload?: Record<string, unknown>;
}

export function renderClosurePreview(
  template: string | null | undefined,
  {
    dateStr,
    timeRange,
    pax,
    closedNote
  }: { dateStr?: string; timeRange?: string; pax?: number; closedNote?: string | null }
): string {
  const raw =
    template && String(template).trim() ? String(template).trim() : DEFAULT_CLOSURE_ANNOUNCEMENT;
  const noteText = closedNote && String(closedNote).trim() ? `${String(closedNote).trim()}。` : '';
  return raw
    .split('{日期}').join(dateStr || '')
    .split('{時段}').join(timeRange || '')
    .split('{人數}').join(String(pax ?? ''))
    .split('{店家說明}').join(noteText);
}

export function getSessionsApiError(err: unknown, fallback: string): string {
  const axiosErr = err as AxiosError<{ error?: string }> | null | undefined;
  return axiosErr?.response?.data?.error || fallback;
}

export function getAvailableMonthDays(monthStart: Date, monthEnd: Date): Date[] {
  const todayStr = toTaipeiDateString(new Date());
  const days: Date[] = [];
  let d = monthStart;
  while (d <= monthEnd) {
    if (format(d, 'yyyy-MM-dd') >= todayStr) {
      days.push(d);
    }
    d = addDays(d, 1);
  }
  return days;
}

export function filterMonthDaysByPredicate(
  monthStart: Date,
  monthEnd: Date,
  predicate: (date: Date, dateStr: string, dayOfWeek: number) => boolean
): string[] {
  return getAvailableMonthDays(monthStart, monthEnd)
    .filter((d) => predicate(d, format(d, 'yyyy-MM-dd'), getDay(d)))
    .map((d) => format(d, 'yyyy-MM-dd'));
}
