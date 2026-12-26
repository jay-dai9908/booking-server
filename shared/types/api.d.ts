// shared/types/api.d.ts
// 共用 API 錯誤、成功回應、樂觀鎖 409 與分頁型別契約

export type IsoDateString = string;
export type YmdDateString = string;

export interface ApiErrorResponse {
  error: string;
  code?: string;
  status?: number;
  details?: Record<string, unknown>;
}

export interface ApiSuccessResponse<T = Record<string, unknown>> {
  success: boolean;
  message?: string;
  server_now?: IsoDateString;
  data?: T;
}

export interface Conflict409Response<TDraft = unknown> {
  error: string;
  code?: 'DRAFT_CONFLICT' | 'AMOUNT_CHANGED' | 'SESSION_CLOSED' | 'SEAT_OCCUPIED' | string;
  rev?: number;
  current_draft?: TDraft;
  updated_by?: string | null;
  updated_at?: IsoDateString | null;
  bill?: unknown;
  quote?: unknown;
  conflict_seat?: string;
}

export interface PaginatedResponse<T> {
  items?: T[];
  data?: T[];
  total: number;
  page: number;
  limit?: number;
  totalPages?: number;
  server_now?: IsoDateString;
}

export interface MessageResponse {
  message: string;
  server_now?: IsoDateString;
}
