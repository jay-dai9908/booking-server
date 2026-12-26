// shared/types/booking.d.ts
// 預約狀態、營業日別、半自助預付與進場憑證型別契約

import type { IsoDateString, YmdDateString } from './api.js';
import type { BillingPricingSnapshot, BillingStatusCode } from './billing.js';

export type ReservationStatus = 'confirmed' | 'cancelled' | 'completed' | 'no_show';
export type AttendanceStatus = 'checked_in' | 'completed' | 'no_show' | null;

export type DayType = 'weekday' | 'holiday' | 'self' | 'closed';
export type PriceType = 'weekday' | 'holiday';
export type DayTypeSource = 'manual' | 'migrated' | 'auto';

export interface DayInfo {
  date: YmdDateString;
  type: DayType;
  price_type: PriceType;
  source: DayTypeSource;
  closed_note: string | null;
}

export type PrepayStatus =
  | 'pending_payment'
  | 'reported_pending_verify'
  | 'mismatch'
  | 'verified'
  | 'expired'
  | 'cancelled';

export type EntryPassState =
  | 'unpaid'
  | 'reported'
  | 'mismatch'
  | 'confirmed'
  | 'open'
  | 'in'
  | 'ended'
  | 'cancelled';

export interface TimerPauseRecord {
  id: number;
  person_id?: number;
  started_at: IsoDateString;
  ended_at: IsoDateString | null;
  reason?: string | null;
  staff_name?: string | null;
}

export interface BookingPersonRecord {
  id: number;
  booking_ref: string;
  person_no: number;
  seat_code: string | null;
  status: 'active' | 'removed' | string;
  is_onsite_added?: boolean;
  billing_start_at?: IsoDateString | null;
  timer_started_at?: IsoDateString | null;
  timer_ended_at?: IsoDateString | null;
  left_at?: IsoDateString | null;
  paused_at?: IsoDateString | null;
  paused_seconds?: number;
  paid?: boolean;
  is_paid?: boolean;
  pauses?: TimerPauseRecord[];
}

export interface BookingPrepayRecord {
  id?: number;
  booking_ref: string;
  user_id?: number;
  total_amount?: number;
  pass_persons: number;
  pass_holds?: unknown[];
  amount_due: number;
  status: PrepayStatus;
  deadline_at: IsoDateString | null;
  payment_method_code?: string | null;
  selected_bank_info?: string | null;
  assigned_pool_account?: string | null;
  assigned_pool_url?: string | null;
  remittance_last5: string | null;
  remittance_reported_at?: IsoDateString | null;
  verified_at?: IsoDateString | null;
  verified_by_name?: string | null;
  received_amount?: number | null;
  overpaid_amount?: number | null;
  overpaid_refunded_at?: IsoDateString | null;
  overpaid_refund_note?: string | null;
  reminded_at?: IsoDateString | null;
  admin_note?: string | null;
}

export interface EntryPassBoardSummary {
  name: string;
  quantity: number;
}

export interface ReservationEntryPassResponse {
  state: EntryPassState;
  start: string;
  open_at: string;
  until: string | null;
  early_minutes: number;
  first_checkin_at: IsoDateString | null;
  seats: string[];
  zone: string;
  iron_text: string;
  boards: EntryPassBoardSummary[];
  code: string | null;
  code_expires_at: number | null;
  floor_map_url: string | null;
  server_now: IsoDateString;
}

export interface ReservationUserSummary {
  id: number;
  name: string | null;
  phone: string | null;
  line_user_id?: string | null;
  line_display_name?: string | null;
  line_picture_url?: string | null;
}

export interface ReservationEquipmentSummary {
  id?: number;
  equipment_id: string;
  equipment_name_snapshot?: string;
  quantity?: number;
  rental_hours?: number;
  subtotal_price?: number;
  covered_sessions?: string[];
  unit_group?: string | null;
}

export interface ReservationSummary {
  booking_ref: string;
  session_date: YmdDateString;
  start_time: string;
  end_time: string;
  pax: number;
  status: ReservationStatus;
  attendance: AttendanceStatus;
  checked_in_at: IsoDateString | null;
  assigned_seats: string[];
  is_seat_locked?: boolean;
  is_unlimited: boolean;
  is_walk_in: boolean;
  is_paid: boolean;
  is_self_service?: boolean;
  total_amount: number | null;
  billing_status?: BillingStatusCode | null;
  billing?: { status: BillingStatusCode };
  has_refund?: boolean;
  paid_persons?: number;
  amount_due?: number | null;
  amount_received?: number;
  customer_note?: string | null;
  admin_note?: string | null;
  user?: ReservationUserSummary;
  equipments?: ReservationEquipmentSummary[];
  prepay?: BookingPrepayRecord | null;
  server_now?: IsoDateString;
}

export interface AdminReservationCounts {
  all: number;
  pending_checkin: number;
  checked_in: number;
  unpaid: number;
  partial: number;
  paid: number;
  refund: number;
  cancelled: number;
  archived: number;
}

export interface AdminReservationsListResponse {
  data: ReservationSummary[];
  total: number;
  page: number;
  totalPages: number;
  total_daily_revenue: number;
  scope: 'day' | 'month' | 'all';
  range_note: string | null;
  counts: AdminReservationsCounts;
}

export interface AdminReservationDetailsResponse extends ReservationSummary {
  pricing_info?: BillingPricingSnapshot & {
    hourly_price?: number;
    unlimited_price?: number;
  };
  can_permanent_delete: boolean;
}

export interface AdminNavBadgesResponse {
  today_total_groups: number;
  today_pending_checkin: number;
  today_unpaid: number;
  shop_pending_verify: number;
  shop_arrived_unpicked: number;
  self_prepay_pending_verify: number;
  line_unread_messages: number;
  self_works_pending: number;
}

export interface AdminQuickLookupResponse {
  reservations: ReservationSummary[];
  passes: Array<Record<string, unknown>>;
  shop_orders: Array<Record<string, unknown>>;
}

export interface BookingEquipmentInput {
  equipment_id: string;
  quantity?: number;
  hours?: number;
  covered_sessions?: string[];
}

export interface PrepayPassUseInput {
  user_pass_id: number;
  units?: number;
  person_no?: number;
}

export interface CreateReservationRequest {
  session_ids: number[];
  pax: number;
  is_unlimited?: boolean;
  isUnlimited?: boolean;
  equipments?: BookingEquipmentInput[];
  promo_code?: string | null;
  customer_note?: string | null;
  payment_method_code?: string | null;
  selected_bank_info?: string | null;
  remittance_last5?: string | null;
  agreed_terms?: boolean;
  pass_uses?: PrepayPassUseInput[];
}

export interface AdminCreateReservationRequest {
  session_ids: number[];
  pax: number;
  name?: string;
  phone?: string;
  user_id?: number;
  is_unlimited?: boolean;
  is_walk_in?: boolean;
  assigned_seats?: string[];
  equipments?: BookingEquipmentInput[];
  promo_code?: string | null;
  admin_note?: string | null;
  customer_note?: string | null;
  defer_seating?: boolean;
}

export interface ExtendReservationRequest {
  session_ids?: number[];
  session_id?: number;
  hours?: number;
}

export interface PrepayQuoteRequest {
  session_ids: number[];
  pax: number;
  isUnlimited?: boolean;
  equipments?: BookingEquipmentInput[];
  promo_code?: string | null;
  pass_uses?: PrepayPassUseInput[];
}

export interface PrepayQuoteResponse {
  total_amount: number;
  persons: Array<Record<string, unknown>>;
  pass_persons: number;
  unpaid_entry_persons: number;
  entry_amount: number;
  board_amount: number;
  promo: {
    code: string;
    discount: number;
    applies_to_persons?: number[];
  } | null;
  pass_units: number;
  transfer_amount: number;
  transfer_open: boolean;
  deadline_at: IsoDateString | null;
  errors: string[];
}

export interface PrepayVerifyRequest {
  received_amount?: number;
  admin_note?: string | null;
  overpaid_refund_note?: string | null;
}
