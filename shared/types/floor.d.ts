// shared/types/floor.d.ts
// 現場帶位、樓面平面圖、即時場況 (/floor/live)、智能板租借與計時動作型別契約

import type { IsoDateString, YmdDateString } from './api.js';
import type { BillingStatusInfo, ComputedBoardSegment } from './billing.js';
import type { AttendanceStatus, ReservationStatus, TimerPauseRecord } from './booking.js';

export type TimerAction = 'pause' | 'resume' | 'end' | 'restart' | 'start' | 'undo_leave_all';
export type SeatPriority = 'normal' | 'second' | 'last' | 'manual_only';
export type SeatTableShape = 'rect' | 'square' | 'round' | 'long';
export type SeatArrangement = 'two_sides' | 'one_side' | 'around' | 'free';

export interface FloorZone {
  id: number;
  layout_id: number;
  name: string;
  note: string | null;
  sort_order: number;
  polygon?: number[][] | null;
}

export interface FloorTable {
  id: number;
  layout_id: number;
  zone_id: number;
  label: string;
  shape: SeatTableShape;
  arrangement: SeatArrangement;
  cx: number;
  cy: number;
  w: number;
  h: number;
  rotation: number;
  sort_order: number;
}

export interface FloorSeat {
  id: number;
  layout_id: number;
  table_id: number | null;
  zone_id: number;
  code: string;
  lx: number;
  ly: number;
  side_mode: 'auto' | 'manual' | string;
  side: 'L' | 'R' | string | null;
  tags: string[];
  priority: SeatPriority;
  is_active: boolean;
  adjacent_codes: string[];
  opposite_codes: string[];
  sort_order: number;
}

export interface FloorLayout {
  id: number;
  name: string;
  status: 'draft' | 'published' | 'archived' | string;
  effective_from: YmdDateString | null;
  canvas_w: number;
  canvas_h: number;
  seat_tile_w: number;
  seat_tile_h: number;
  grid_size: number;
  elements_json: Array<Record<string, unknown>>;
  rules_json: Record<string, unknown>;
  capacity: number;
  kiosk_map_rotation: number;
  zones: FloorZone[];
  tables: FloorTable[];
  seats: FloorSeat[];
}

export interface FloorSessionSlot {
  id: number;
  start_time: string;
  end_time: string;
  max_capacity: number;
  booked: number;
}

export interface FloorBoardPause {
  id: number;
  unit_group: string;
  started_at: IsoDateString | null;
  ended_at: IsoDateString | null;
  source: 'person' | 'solo' | string;
  staff_name?: string | null;
}

export interface FloorBoardUnit {
  unit_group: string | null;
  person_no: number | null;
  added_after_payment?: boolean;
  pauses: FloorBoardPause[];
  segments: ComputedBoardSegment[];
}

export interface FloorBookingPerson {
  id: number;
  booking_ref: string;
  person_no: number;
  seat_code: string | null;
  status: 'active' | 'removed' | string;
  is_onsite_added?: boolean;
  billing_start_at: IsoDateString | null;
  timer_started_at: IsoDateString | null;
  timer_ended_at: IsoDateString | null;
  left_at: IsoDateString | null;
  paused_at: IsoDateString | null;
  pause_reason?: string | null;
  paused_seconds: number;
  paid: boolean;
  is_paid: boolean;
  pauses: TimerPauseRecord[];
  timer?: {
    billing_start_at?: IsoDateString | null;
    timer_started_at?: IsoDateString | null;
    timer_ended_at?: IsoDateString | null;
    left_at?: IsoDateString | null;
    paused_at?: IsoDateString | null;
    pause_reason?: string | null;
    paused_seconds?: number;
  };
}

export interface FloorLiveBooking {
  booking_ref: string;
  ref_display: string;
  table_display: string;
  session_ids: number[];
  start_time: string;
  end_time: string;
  start_at: IsoDateString;
  end_at: IsoDateString;
  booked_minutes: number;
  pax: number;
  persons_total: number;
  status: ReservationStatus;
  attendance: AttendanceStatus;
  checked_in_at: IsoDateString | null;
  assigned_seats: string[];
  is_unlimited: boolean;
  is_walk_in: boolean;
  is_self_service: boolean;
  is_paid: boolean;
  user_id: number;
  name: string;
  phone?: string;
  phone_masked: string;
  customer_note: string | null;
  admin_note: string | null;
  notes?: string | null;
  seat_hold_until?: IsoDateString | null;
  billing_end_at?: IsoDateString | null;
  unseated_count?: number;
  needs_seating?: boolean;
  session_date?: YmdDateString | null;
  billing_status?: string;
  is_auto_checked_in?: boolean;
  billing: BillingStatusInfo;
  persons: FloorBookingPerson[];
  boards: FloorBoardUnit[];
  seat_holds?: Array<Record<string, unknown>>;
}

export interface FloorBoardUsage {
  equipment_id: string;
  name: string;
  status_note: string | null;
  hourly_rate: number;
  in_use: number;
  total: number;
}

export interface FloorAlert {
  type: string;
  booking_ref?: string;
  conflict_booking_ref?: string;
  seat?: string;
  seat_code?: string;
  action?: string;
  session_id?: number;
  title: string;
  subtitle?: string;
  text?: string;
  hint?: string;
}

export interface FloorPrinterStatus {
  online: boolean;
  state: 'ok' | 'offline' | 'no_paper' | 'overheat' | 'cover_open' | 'error' | 'not_found' | string;
  label: string;
}

export interface FloorLiveResponse {
  server_now: IsoDateString;
  date: YmdDateString;
  is_self_service_day: boolean;
  layout: FloorLayout | null;
  pricing: {
    hourly: number;
    unlimited: number;
    allow_unlimited: boolean;
  };
  equipment_discount: {
    enabled: boolean;
    buy_hours: number;
    free_hours: number;
    tier2_enabled: boolean;
    tier2_buy_hours: number;
    tier2_free_hours: number;
    stackable: boolean;
  };
  board_swap_grace_minutes: number;
  sessions: FloorSessionSlot[];
  bookings: FloorLiveBooking[];
  board_usage: FloorBoardUsage[];
  alerts: FloorAlert[];
  printer: FloorPrinterStatus;
}

export interface FloorBoardAssignmentInput {
  person_no: number;
  equipment_id: string;
}

export interface FloorCheckInRequest {
  seats?: string[];
  board_assignments?: FloorBoardAssignmentInput[];
  start_timer?: boolean;
  defer_seating?: boolean;
}

export interface FloorMoveSeatRequest {
  from_seat: string;
  to_seat: string;
  mode?: 'move' | 'swap';
}

export interface FloorSeatPersonRequest {
  seat_code: string;
  start_timer?: boolean;
}

export interface FloorMoveGroupRequest {
  seat_map: Record<string, string>;
}

export interface FloorTimerRequest {
  action: TimerAction;
  person_nos?: number[] | 'all';
  reason?: string;
}

export interface FloorAddPersonRequest {
  seat_code?: string | null;
  start_timer?: boolean;
  force?: boolean;
}

export interface FloorAddBoardRequest {
  person_no?: number;
  equipment_id: string;
  from_at?: IsoDateString;
  to_at?: IsoDateString;
}

export interface FloorBoardPreviewRequest {
  action: 'swap' | 'return';
  to_equipment_id?: string;
  at?: IsoDateString;
  boundary_at?: IsoDateString;
}

export interface FloorSwapBoardRequest {
  to_equipment_id: string;
  boundary_at?: IsoDateString;
}

export interface FloorReturnBoardRequest {
  at?: IsoDateString;
}

export interface FloorReassignBoardRequest {
  person_no: number;
}

export interface FloorMutationResponse {
  success: boolean;
  server_now?: IsoDateString;
  warnings?: string[];
  seat_hold_until?: IsoDateString | null;
  billing_end_at?: IsoDateString | null;
  bill?: unknown;
  [key: string]: unknown;
}

export interface FloorKioskRecentLog {
  at: IsoDateString | null;
  at_unknown: boolean;
  method: 'qr' | 'phone' | 'backup_code' | 'keypad' | string;
  result: string;
  open_door: boolean;
  booking_ref_display: string | null;
  user_name: string | null;
  hint: string | null;
}

export interface FloorKioskRecentResponse {
  date: YmdDateString;
  logs: FloorKioskRecentLog[];
}

export interface FloorKioskBookingStatusResponse {
  state: string;
  open_at: string;
  until: string | null;
  first_checkin_at: IsoDateString | null;
  seats: string[];
  reason: string;
}
