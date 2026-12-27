import api from './axios';
import type { YmdDateString } from '@shared/types/api.d.ts';
import type { FloorLayout } from '@shared/types/floor.d.ts';

export type SeatLayoutApiDto = Omit<FloorLayout, 'elements_json' | 'zones' | 'tables' | 'seats'> & {
  elements_json?: Array<{ id: string; type: string; [key: string]: unknown }>;
  zones?: Array<Record<string, unknown> & { id: number | string; name: string }>;
  tables?: Array<Record<string, unknown> & { id: number; zone_id: number | string; label: string; cx: number; cy: number; w: number; h: number }>;
  seats?: Array<Record<string, unknown> & { code: string; zone_id: number | string; lx: number; ly: number }>;
  [key: string]: unknown;
};

export interface SeatLayoutSummaryDto {
  id: number;
  name?: string;
  status: string;
  effective_from?: YmdDateString | null;
  capacity?: number;
  created_at?: string;
  updated_at?: string;
}

export interface SeatLayoutListResponseDto {
  layouts?: SeatLayoutSummaryDto[];
}

export interface SeatLayoutDetailResponseDto {
  layout?: SeatLayoutApiDto;
}

export interface SeatLayoutCreateDraftResponseDto {
  layout_id: number;
  layout?: SeatLayoutApiDto;
}

export interface SeatLayoutPublishImpactItemDto {
  booking_ref: string;
  name?: string;
  pax?: number;
  time?: string;
  note?: string;
  from?: string[];
  to?: string[];
}

export interface SeatLayoutPreviewPublishResponseDto {
  effective_from?: YmdDateString;
  sessions_capacity_exceeding_seats_count?: number;
  category_c?: SeatLayoutPublishImpactItemDto[];
  in_store_reseat?: SeatLayoutPublishImpactItemDto[];
  category_b?: SeatLayoutPublishImpactItemDto[];
  needs_manual?: SeatLayoutPublishImpactItemDto[];
}

export interface SeatLayoutPublishResponseDto {
  layout?: SeatLayoutApiDto;
  category_c?: SeatLayoutPublishImpactItemDto[];
  in_store_reseat?: SeatLayoutPublishImpactItemDto[];
}

export interface AllocatePreviewResponseDto {
  seats?: string[];
  allocatedSeats?: string[];
  occupancy?: Record<string, boolean>;
  reason?: string;
  score?: number;
}

export async function getActiveSeatLayout(
  date: YmdDateString
): Promise<SeatLayoutApiDto> {
  const res = await api.get<SeatLayoutApiDto>('/seat-layouts/active', {
    params: { date }
  });
  return res.data;
}

export async function listSeatLayouts(): Promise<SeatLayoutListResponseDto> {
  const res = await api.get<SeatLayoutListResponseDto>('/seat-layouts');
  return res.data;
}

export async function getSeatLayoutById(
  id: number | string
): Promise<SeatLayoutDetailResponseDto> {
  const res = await api.get<SeatLayoutDetailResponseDto>(`/seat-layouts/${id}`);
  return res.data;
}

export async function createSeatLayout(
  payload: Record<string, unknown>
): Promise<SeatLayoutCreateDraftResponseDto> {
  const res = await api.post<SeatLayoutCreateDraftResponseDto>('/seat-layouts', payload);
  return res.data;
}

export async function createSeatLayoutDraft(
  fromId?: number | string
): Promise<SeatLayoutCreateDraftResponseDto> {
  const res = await api.post<SeatLayoutCreateDraftResponseDto>('/seat-layouts/draft', {
    from_id: fromId || undefined
  });
  return res.data;
}

export async function updateSeatLayoutDraft(
  id: number | string,
  payload: Record<string, unknown>
): Promise<SeatLayoutDetailResponseDto> {
  const res = await api.put<SeatLayoutDetailResponseDto>(`/seat-layouts/${id}`, payload);
  return res.data;
}

export async function previewPublishSeatLayout(
  id: number | string,
  payload: { effective_from?: YmdDateString }
): Promise<SeatLayoutPreviewPublishResponseDto> {
  const res = await api.post<SeatLayoutPreviewPublishResponseDto>(
    `/seat-layouts/${id}/preview-publish`,
    payload
  );
  return res.data;
}

export async function publishSeatLayout(
  id: number | string,
  payload: {
    effective_from?: YmdDateString;
    confirm?: boolean;
    manual_overrides?: Record<string, string[]>;
  }
): Promise<SeatLayoutPublishResponseDto> {
  const res = await api.post<SeatLayoutPublishResponseDto>(
    `/seat-layouts/${id}/publish`,
    payload
  );
  return res.data;
}

export async function updateSeatLayoutRules(
  id: number | string,
  payload: {
    rules_json: Record<string, unknown>;
    zone_order: Array<number | string>;
  }
): Promise<SeatLayoutDetailResponseDto> {
  const res = await api.put<SeatLayoutDetailResponseDto>(
    `/seat-layouts/${id}/rules`,
    payload
  );
  return res.data;
}

export async function deleteSeatLayout(
  id: number | string
): Promise<Record<string, unknown>> {
  const res = await api.delete<Record<string, unknown>>(`/seat-layouts/${id}`);
  return res.data;
}

export async function previewSeatAllocation(
  payload: {
    layout_id: number | string;
    draft: Record<string, unknown>;
    rules: Record<string, unknown>;
    pax: number;
    demo?: boolean;
    date?: YmdDateString;
  }
): Promise<AllocatePreviewResponseDto> {
  const res = await api.post<AllocatePreviewResponseDto>(
    '/seat-layouts/allocate-preview',
    payload
  );
  return res.data;
}
