import api from './axios';

export interface ActivePricePeriodSummary {
  id: number;
  name: string;
  start_date: string;
  end_date: string;
  day_scope: string;
  days_of_week: number[];
  hourly_price: number | null;
  unlimited_price: number | null;
  allow_unlimited: boolean | null;
  priority: number;
}

export interface SessionItemDto {
  id: number;
  session_date: string;
  start_time: string;
  end_time: string;
  max_capacity: number;
  remaining_capacity: number;
  closed_at?: string | null;
}

export interface DailySettingDto {
  date: string;
  allow_unlimited: boolean;
  hourly_price?: number | null;
  unlimited_price?: number | null;
  is_self_service: boolean;
  self_allow_hourly: boolean;
  self_allow_equipment: boolean;
  iron_mode?: string;
  iron_date?: string | null;
  iron_time?: string | null;
  day_type?: string;
  price_type?: string;
  day_type_source?: string;
  closed_note?: string | null;
  raw_day_type?: string | null;
  raw_price_type?: string | null;
  active_price_period?: ActivePricePeriodSummary | null;
}

export interface DailyRangeItemDto {
  date: string;
  is_self_service: boolean;
  day_type: string;
  price_type: string;
  day_type_source: string;
  closed_note: string | null;
  hourly_price: number | null;
  unlimited_price: number | null;
  has_daily_override: boolean;
  price_period_id: number | null;
  price_period_name: string | null;
  has_price_override: boolean;
}

export interface ClosureImpactBookingItem {
  booking_ref: string;
  user_name: string;
  time_range: string;
  pax: number;
  has_line?: boolean;
  paid_amount?: number;
  payments?: Array<{ method_label?: string }>;
  passes?: Array<{ last4?: string; units?: number }>;
  remittance_last5?: string | null;
  prepay_status?: string;
}

export interface ClosureImpactResponse {
  is_closed: boolean;
  closed_note?: string | null;
  counts?: {
    total?: number;
    direct_cancel?: number;
    need_refund?: number;
    pass_deducted?: number;
    pending_reconcile?: number;
  };
  groups?: {
    direct_cancel?: ClosureImpactBookingItem[];
    need_refund?: ClosureImpactBookingItem[];
    pass_deducted?: ClosureImpactBookingItem[];
    pending_reconcile?: ClosureImpactBookingItem[];
  };
}

export interface ClosureCancelResult {
  cancelled?: Array<{
    booking_ref: string;
    user_name?: string;
    line_status?: string;
    line_error?: string;
  }>;
  skipped?: Array<{ booking_ref: string; reason: string }>;
  failed?: Array<{ booking_ref: string; reason?: string }>;
}

export async function getActiveSeatCount(date?: string): Promise<number> {
  const url = date ? `/seat-layouts/active?date=${encodeURIComponent(date)}` : '/seat-layouts/active';
  const res = await api.get<{ capacity?: number; seats?: Array<{ is_active?: boolean }> }>(url);
  return res.data?.capacity ?? (res.data?.seats || []).filter((s) => s.is_active).length ?? 16;
}

export async function getSessionsGlobalDefaults(): Promise<Record<string, unknown>> {
  const res = await api.get<Record<string, unknown>>('/daily-settings/global');
  return res.data;
}

export async function getDailySettingByDate(date: string): Promise<DailySettingDto> {
  const res = await api.get<DailySettingDto>(`/daily-settings?date=${encodeURIComponent(date)}`);
  return res.data;
}

export async function updateDailySettingByDate(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await api.put<Record<string, unknown>>('/daily-settings', payload);
  return res.data;
}

export async function updateDailyDayType(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await api.put<Record<string, unknown>>('/daily-settings/day-type', payload);
  return res.data;
}

export async function batchUpdateDailySettings(
  payload: Record<string, unknown>
): Promise<{ message?: string }> {
  const res = await api.post<{ message?: string }>('/daily-settings/batch', payload);
  return res.data;
}

export async function getSessionsByRange(
  startDate: string,
  endDate: string
): Promise<SessionItemDto[]> {
  const res = await api.get<SessionItemDto[] | { sessions?: SessionItemDto[] }>(
    `/sessions?start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}`
  );
  return Array.isArray(res.data) ? res.data : res.data?.sessions || [];
}

export async function getDailySettingsRange(
  startDate: string,
  endDate: string
): Promise<DailyRangeItemDto[]> {
  const res = await api.get<DailyRangeItemDto[]>(
    `/daily-settings/range?start=${encodeURIComponent(startDate)}&end=${encodeURIComponent(endDate)}`
  );
  return Array.isArray(res.data) ? res.data : [];
}

export async function getSessionsForDate(date: string): Promise<SessionItemDto[]> {
  const res = await api.get<SessionItemDto[]>(`/sessions?date=${encodeURIComponent(date)}&include_closed=1`);
  return Array.isArray(res.data) ? res.data : [];
}

export async function createBulkSessions(payload: {
  session_dates: string[];
  start_time: string;
  end_time: string;
  max_capacity: number;
}): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>('/sessions', payload);
  return res.data;
}

export async function deleteSessionById(id: number): Promise<{ action?: string }> {
  const res = await api.delete<{ action?: string }>(`/sessions/${id}`);
  return res.data;
}

export async function deleteSessionsByDate(
  date: string
): Promise<{ deletedCount?: number; closedCount?: number; keptCount?: number }> {
  const res = await api.delete<{ deletedCount?: number; closedCount?: number; keptCount?: number }>(
    `/sessions/date/${encodeURIComponent(date)}`
  );
  return res.data;
}

export async function getClosureImpact(date: string): Promise<ClosureImpactResponse> {
  const res = await api.get<ClosureImpactResponse>(`/daily-settings/${encodeURIComponent(date)}/closure-impact`);
  return res.data;
}

export async function downloadClosureImpactCsv(date: string): Promise<Blob> {
  const res = await api.get<Blob>(`/daily-settings/${encodeURIComponent(date)}/closure-impact.csv`, {
    responseType: 'blob'
  });
  return res.data;
}

export async function batchCancelClosureBookings(
  date: string,
  payload: { booking_refs: string[]; notify_line: boolean; message: string }
): Promise<ClosureCancelResult> {
  const res = await api.post<ClosureCancelResult>(
    `/daily-settings/${encodeURIComponent(date)}/closure/cancel`,
    payload
  );
  return res.data;
}

export async function sendSingleClosureNotice(
  date: string,
  payload: { booking_ref: string; message: string }
): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>(
    `/daily-settings/${encodeURIComponent(date)}/closure/notify`,
    payload
  );
  return res.data;
}

export async function getSessionKioskSettings(): Promise<Record<string, unknown>> {
  const res = await api.get<Record<string, unknown>>('/kiosk/settings');
  return res.data;
}

export async function getAdminEquipmentConfigs(): Promise<Array<Record<string, unknown>>> {
  const res = await api.get<{ configs?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>(
    '/equipment/admin'
  );
  return Array.isArray(res.data) ? res.data : res.data?.configs || [];
}
