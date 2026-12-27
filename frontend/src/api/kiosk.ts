import api from './axios';

export interface KioskDeviceStatusJson {
  fw_state?: string;
  ota_failed?: string;
}

export interface KioskOverviewDeviceDto {
  id: number;
  name?: string;
  device_uid?: string;
  device_name?: string;
  device_code?: string;
  is_active?: boolean;
  paired?: boolean;
  paired_at?: string | null;
  last_seen_at?: string | null;
  last_sync_at?: string | null;
  online?: boolean;
  fw_version?: string | null;
  firmware_version?: string | null;
  target_firmware_version?: string | null;
  floor_version?: string | null;
  rssi?: number | null;
  wifi_rssi?: number | null;
  uptime_s?: number | null;
  uptime_sec?: number | null;
  scanner_ok?: boolean | null;
  reset_reason?: string | null;
  status_json?: KioskDeviceStatusJson | null;
  slides_version?: string | null;
}

export interface KioskBackupCodeStatus {
  is_set?: boolean;
  used_count_since_set?: number;
  last_used_at?: string | null;
  synced?: boolean;
  synced_at?: string | null;
}

export interface KioskSetupPinStatus {
  is_set?: boolean;
}

export interface KioskTodayModeDto {
  mode?: string;
  is_self_service?: boolean;
  date?: string;
}

export interface KioskOverviewSettingsDto {
  early_minutes?: number;
  after_close_minutes?: number;
  prepay_deadline_hour?: number;
  max_unpaid_self_bookings?: number;
  line_url?: string;
  line_id?: string;
  self_cash_open?: boolean;
  guide_config?: Record<string, unknown> | null;
  [key: string]: unknown;
}

export interface KioskOverviewResponse {
  device?: KioskOverviewDeviceDto | null;
  devices?: KioskOverviewDeviceDto[];
  today_mode?: KioskTodayModeDto | null;
  settings?: KioskOverviewSettingsDto | null;
  self_cash_open?: boolean;
  backup_code_status?: KioskBackupCodeStatus | null;
  setup_pin_status?: KioskSetupPinStatus | null;
  has_self_service_in_7_days?: boolean;
  stats_today?: {
    total?: number;
    granted?: number;
    denied?: number;
  };
  pending_alerts?: Array<Record<string, unknown>>;
  [key: string]: unknown;
}

export interface KioskAccessLogDto {
  id: number;
  at?: string | null;
  at_unknown?: boolean;
  user_name?: string | null;
  hint?: string | null;
  method: string;
  result: string;
}

export interface KioskSlideDto {
  id: number;
  title: string;
  duration_sec?: number;
  seconds?: number;
  sha256: string;
  preview?: string | null;
  enabled: boolean;
  sort_order?: number;
}

export interface KioskFirmwareDto {
  id: number;
  version: string;
  size: number;
  sha256: string;
  note?: string | null;
}

export interface KioskFirmwareTargetDto {
  id: number | null;
  policy: string;
}

export interface KioskAlertCandidateDto {
  id: number;
  name?: string | null;
  phone: string;
}

export interface KioskGuideSlotDto {
  slot_key: string;
  uploaded?: boolean;
  url?: string | null;
}

export async function getKioskOverview(): Promise<KioskOverviewResponse> {
  const res = await api.get<KioskOverviewResponse>('/kiosk/admin/overview');
  return res.data;
}

export async function getKioskAccessLogs(dateStr: string): Promise<KioskAccessLogDto[]> {
  const res = await api.get<{ logs?: KioskAccessLogDto[] } | KioskAccessLogDto[]>(
    '/kiosk/admin/access-logs',
    { params: { date: dateStr } }
  );
  return Array.isArray(res.data) ? res.data : res.data?.logs || [];
}

export async function getKioskSlides(): Promise<KioskSlideDto[]> {
  const res = await api.get<{ slides?: KioskSlideDto[] } | KioskSlideDto[]>('/kiosk/admin/slides');
  return Array.isArray(res.data) ? res.data : res.data?.slides || [];
}

export async function uploadKioskSlide(
  payload: ArrayBuffer | Blob | Uint8Array | Record<string, unknown>,
  headers?: Record<string, string>
): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>('/kiosk/admin/slides', payload, headers ? { headers } : undefined);
  return res.data;
}

export async function toggleKioskSlide(slideId: number, enabled: boolean): Promise<Record<string, unknown>> {
  const res = await api.patch<Record<string, unknown>>(`/kiosk/admin/slides/${slideId}`, { enabled });
  return res.data;
}

export async function reorderKioskSlides(
  orders: Array<{ id: number; sort_order: number }>
): Promise<Record<string, unknown>> {
  const res = await api.put<Record<string, unknown>>('/kiosk/admin/slides/order', { orders });
  return res.data;
}

export async function deleteKioskSlide(slideId: number): Promise<Record<string, unknown>> {
  const res = await api.delete<Record<string, unknown>>(`/kiosk/admin/slides/${slideId}`);
  return res.data;
}

export async function getKioskFirmwares(): Promise<{
  firmwares: KioskFirmwareDto[];
  target: KioskFirmwareTargetDto | null;
}> {
  const res = await api.get<{
    firmwares?: KioskFirmwareDto[];
    target?: { id?: number | null; policy?: string } | null;
  }>('/kiosk/admin/firmware');
  const firmwares = Array.isArray(res.data?.firmwares) ? res.data.firmwares : [];
  const target = res.data?.target
    ? { id: res.data.target.id || null, policy: res.data.target.policy || 'none' }
    : null;
  return { firmwares, target };
}

export async function uploadKioskFirmware(
  blob: Blob | ArrayBuffer | Uint8Array | File,
  headers: Record<string, string>,
  note?: string
): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>('/kiosk/admin/firmware', blob, {
    headers,
    params: note ? { note } : undefined
  });
  return res.data;
}

export async function setKioskFirmwareTarget(payload: {
  firmware_id: number | null;
  policy: string;
}): Promise<Record<string, unknown>> {
  const res = await api.put<Record<string, unknown>>('/kiosk/admin/firmware/target', payload);
  return res.data;
}

export async function deleteKioskFirmware(id: number): Promise<Record<string, unknown>> {
  const res = await api.delete<Record<string, unknown>>(`/kiosk/admin/firmware/${id}`);
  return res.data;
}

export async function getKioskAlertRecipients(): Promise<{
  alert_user_ids: number[];
  candidates: KioskAlertCandidateDto[];
}> {
  const res = await api.get<{
    alert_user_ids?: number[];
    candidates?: KioskAlertCandidateDto[];
  }>('/kiosk/admin/alerts/recipients');
  return {
    alert_user_ids: Array.isArray(res.data?.alert_user_ids) ? res.data.alert_user_ids : [],
    candidates: Array.isArray(res.data?.candidates) ? res.data.candidates : []
  };
}

export async function updateKioskAlertRecipients(userIds: number[]): Promise<Record<string, unknown>> {
  const res = await api.put<Record<string, unknown>>('/kiosk/admin/alerts/recipients', { user_ids: userIds });
  return res.data;
}

export async function sendKioskTestAlert(): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>('/kiosk/admin/alerts/test');
  return res.data;
}

export async function updateKioskSettings(payload: Record<string, unknown>): Promise<{
  setting?: { guide_config?: Record<string, unknown> | null };
  [key: string]: unknown;
}> {
  const res = await api.put<{
    setting?: { guide_config?: Record<string, unknown> | null };
    [key: string]: unknown;
  }>('/kiosk/settings', payload);
  return res.data;
}

export async function getKioskGuideAssets(): Promise<KioskGuideSlotDto[]> {
  const res = await api.get<{ slots?: KioskGuideSlotDto[] }>('/kiosk/admin/guide-assets');
  return Array.isArray(res.data?.slots) ? res.data.slots : [];
}

export async function uploadKioskGuideAsset(
  slotKey: string,
  buffer: ArrayBuffer | Uint8Array | Blob,
  headers?: Record<string, string>
): Promise<Record<string, unknown>> {
  const res = await api.put<Record<string, unknown>>(
    `/kiosk/admin/guide-assets/${encodeURIComponent(slotKey)}`,
    buffer,
    headers ? { headers } : undefined
  );
  return res.data;
}

export async function deleteKioskGuideAsset(slotKey: string): Promise<Record<string, unknown>> {
  const res = await api.delete<Record<string, unknown>>(
    `/kiosk/admin/guide-assets/${encodeURIComponent(slotKey)}`
  );
  return res.data;
}

export async function getKioskBackupCode(): Promise<{ code?: string }> {
  const res = await api.get<{ code?: string }>('/kiosk/admin/backup-code');
  return res.data;
}

export async function updateKioskBackupCode(code: string): Promise<Record<string, unknown>> {
  const res = await api.put<Record<string, unknown>>('/kiosk/admin/backup-code', { code });
  return res.data;
}

export async function updateKioskSetupPin(pin: string): Promise<Record<string, unknown>> {
  const res = await api.put<Record<string, unknown>>('/kiosk/admin/setup-pin', { pin });
  return res.data;
}
