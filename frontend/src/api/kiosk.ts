import api from './axios';

export interface KioskOverviewDeviceDto {
  id: number;
  device_uid?: string;
  device_name?: string;
  device_code?: string;
  paired?: boolean;
  paired_at?: string | null;
  last_sync_at?: string | null;
  online?: boolean;
  firmware_version?: string | null;
  target_firmware_version?: string | null;
  floor_version?: string | null;
  wifi_rssi?: number | null;
  uptime_sec?: number | null;
  slides_version?: string | null;
}

export interface KioskOverviewResponse {
  device?: KioskOverviewDeviceDto | null;
  today_mode?: {
    mode?: string;
    is_self_service?: boolean;
    date?: string;
  } | null;
  settings?: Record<string, unknown> | null;
  self_cash_open?: boolean;
  stats_today?: {
    total?: number;
    granted?: number;
    denied?: number;
  };
  pending_alerts?: Array<Record<string, unknown>>;
  [key: string]: unknown;
}

export async function getKioskOverview(): Promise<KioskOverviewResponse> {
  const res = await api.get<KioskOverviewResponse>('/kiosk/admin/overview');
  return res.data;
}

export async function getKioskAccessLogs(dateStr: string): Promise<Array<Record<string, unknown>>> {
  const res = await api.get<{ logs?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>(
    '/kiosk/admin/access-logs',
    { params: { date: dateStr } }
  );
  return Array.isArray(res.data) ? res.data : res.data?.logs || [];
}

export async function getKioskSlides(): Promise<Array<Record<string, unknown>>> {
  const res = await api.get<{ slides?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>(
    '/kiosk/admin/slides'
  );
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

export async function getKioskFirmwares(): Promise<Array<Record<string, unknown>>> {
  const res = await api.get<{ firmwares?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>(
    '/kiosk/admin/firmware'
  );
  return Array.isArray(res.data) ? res.data : res.data?.firmwares || [];
}

export async function uploadKioskFirmware(
  blob: ArrayBuffer | Uint8Array | File,
  headers: Record<string, string>
): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>('/kiosk/admin/firmware', blob, { headers });
  return res.data;
}

export async function setKioskFirmwareTarget(targetVersion: string | null): Promise<Record<string, unknown>> {
  const res = await api.put<Record<string, unknown>>('/kiosk/admin/firmware/target', {
    target_version: targetVersion
  });
  return res.data;
}

export async function deleteKioskFirmware(id: number): Promise<Record<string, unknown>> {
  const res = await api.delete<Record<string, unknown>>(`/kiosk/admin/firmware/${id}`);
  return res.data;
}

export async function getKioskAlertRecipients(): Promise<Record<string, unknown>> {
  const res = await api.get<Record<string, unknown>>('/kiosk/admin/alerts/recipients');
  return res.data;
}

export async function updateKioskAlertRecipients(userIds: number[]): Promise<Record<string, unknown>> {
  const res = await api.put<Record<string, unknown>>('/kiosk/admin/alerts/recipients', { user_ids: userIds });
  return res.data;
}

export async function sendKioskTestAlert(): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>('/kiosk/admin/alerts/test');
  return res.data;
}

export async function updateKioskSettings(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await api.put<Record<string, unknown>>('/kiosk/settings', payload);
  return res.data;
}

export async function getKioskGuideAssets(): Promise<Record<string, unknown>> {
  const res = await api.get<Record<string, unknown>>('/kiosk/admin/guide-assets');
  return res.data;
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

export async function getKioskBackupCode(): Promise<Record<string, unknown>> {
  const res = await api.get<Record<string, unknown>>('/kiosk/admin/backup-code');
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
