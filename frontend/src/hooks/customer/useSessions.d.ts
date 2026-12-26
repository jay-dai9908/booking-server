export const BOOKING_LOOKAHEAD_DAYS: number;

export interface SessionRangeResult {
  sessionsByDate: Record<string, Array<Record<string, unknown>>>;
  loading: boolean;
  error: unknown;
  reload: () => Promise<void>;
}

export function useSessionRange(startDate?: string, endDate?: string): SessionRangeResult;
