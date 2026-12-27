import api from './axios';

export interface PrintStationDto {
  id: number;
  name: string;
  accepting?: boolean;
  is_default?: boolean;
  is_online?: boolean;
  last_heartbeat?: string | null;
  last_seen_at?: string | null;
  device_code?: string | null;
}

export async function getGlobalSettings(): Promise<Record<string, unknown>> {
  const res = await api.get<Record<string, unknown>>('/daily-settings/global');
  return res.data;
}

export async function updateGlobalSettings(
  payload: Record<string, unknown>
): Promise<{ message?: string; setting: Record<string, unknown> }> {
  const res = await api.put<{ message?: string; setting: Record<string, unknown> }>(
    '/daily-settings/global',
    payload
  );
  return res.data;
}

export async function getActiveSeatLayout(): Promise<{ capacity?: number; seats?: Array<{ is_active?: boolean }> }> {
  const res = await api.get<{ capacity?: number; seats?: Array<{ is_active?: boolean }> }>('/seat-layouts/active');
  return res.data;
}

export async function getPrintJobs(): Promise<{ jobs?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>> {
  const res = await api.get<{ jobs?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>('/print/jobs');
  return res.data;
}

export async function getPrintStations(): Promise<{ stations?: PrintStationDto[] } | PrintStationDto[]> {
  const res = await api.get<{ stations?: PrintStationDto[] } | PrintStationDto[]>('/print/stations');
  return res.data;
}

export async function updatePrintStation(
  stationId: number,
  payload: { name?: string; accepting?: boolean }
): Promise<Record<string, unknown>> {
  const res = await api.patch<Record<string, unknown>>(`/print/stations/${stationId}`, payload);
  return res.data;
}

export async function testPrintStation(stationId: number): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>(`/print/stations/${stationId}/test`);
  return res.data;
}

export async function unpairPrintStation(stationId: number): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>(`/print/stations/${stationId}/unpair`);
  return res.data;
}
