// shared/types/billing.d.ts
// 帳單試算、結帳草稿、樂觀鎖 rev、拆帳與收款／退款／作廢／卡券型別契約

import type { IsoDateString } from './api.js';

export type BillingStatusCode = 'unpaid' | 'partial' | 'paid' | 'waived';

export interface BillingStatusTag {
  code: 'refund' | 'pending' | string;
  label: string;
  style: 'danger' | 'low' | 'ok' | 'full' | string;
}

export interface BillingStatusInfo {
  code?: BillingStatusCode;
  status?: BillingStatusCode;
  label: string;
  pill_style: string;
  covered: number;
  total: number;
  tags: BillingStatusTag[];
}

export type PaymentKind = 'charge' | 'supplement' | 'refund' | 'waive';
export type PaymentRecordStatus = 'valid' | 'voided';
export type PaymentSource = 'booking' | 'shop' | 'pass_sale';
export type SplitMode = 'proportional' | 'even' | 'first' | 'person';
export type EntryMode = 'hourly' | 'unlimited';

export type PaymentMethodKey =
  | 'cash'
  | 'line_pay'
  | 'linepay'
  | 'jkopay'
  | 'card'
  | 'transfer'
  | 'pass'
  | 'other'
  | 'none'
  | 'mixed'
  | string;

export interface PaymentMethodOption {
  key?: string;
  code?: string;
  label: string;
  enabled?: boolean;
}

export interface BillSplitSpec {
  mode?: SplitMode;
  person_no?: number | null;
}

export interface BillAddonItem {
  id?: number;
  key?: string;
  name: string;
  price: number;
  qty: number;
  subtotal?: number;
  split?: BillSplitSpec;
  split_mode?: SplitMode;
  target_person_no?: number | null;
  person_no?: number | null;
  added_after_payment?: boolean;
  include_paid?: boolean;
}

export interface BillOrderPromo {
  code: string;
  name: string;
  rule_v?: number;
  discount_type: 'fixed_order' | 'fixed_per_pax' | 'percentage' | 'free_hours' | string;
  discount_value?: number;
  value?: number;
  percent_off?: number | null;
  max_discount_amount?: number | null;
  free_hours_amount?: number | null;
  target_scope?: 'all' | 'seating' | 'equipment' | string;
  split?: BillSplitSpec;
  split_mode?: SplitMode;
  target_person_no?: number | null;
  person_no?: number | null;
  person_nos?: number[] | null;
}

export interface BillManualDiscount {
  amount: number;
  reason?: string | null;
  split?: BillSplitSpec;
  split_mode?: SplitMode;
  target_person_no?: number | null;
  person_no?: number | null;
}

export interface BillTotalOverride {
  amount: number;
  reason?: string | null;
}

export interface BillPendingSupplement {
  person_no: number;
  source_key: string;
  source_type?: 'order_item' | 'board_addon' | string;
  label: string;
  amount: number;
  computed_until?: IsoDateString | null;
}

export interface BillPersonAdjust {
  amount: number;
  reason?: string | null;
}

export interface BillDraftPerson {
  person_no: number;
  mode?: EntryMode;
  hours_override?: number | null;
  int_hours?: number | null;
  overtime_chip?: number | null;
  addons?: BillAddonItem[];
  promos?: BillOrderPromo[];
  adjust?: BillPersonAdjust | null;
}

export interface BillDraft {
  version: number;
  persons: BillDraftPerson[];
  order_addons: BillAddonItem[];
  order_promos: BillOrderPromo[];
  manual_discount: BillManualDiscount | null;
  total_override: BillTotalOverride | null;
  pending_supplements?: BillPendingSupplement[];
  note: string;
  rev: number;
  updated_at?: IsoDateString | null;
  updated_by?: string | null;
  split_mode: SplitMode;
}

export interface ComputedPersonEntry {
  hours: number;
  amount: number;
  mode: EntryMode;
  isCapped: boolean;
  actual_minutes?: number | null;
  paused_minutes?: number;
  booked_minutes?: number;
  explain?: string;
  explainDetail?: string;
}

export interface ComputedBoardSegment {
  equipment_id?: string;
  name?: string;
  hours?: number;
  rate?: number;
  start_at?: IsoDateString | null;
  end_at?: IsoDateString | null;
  effective_end_at?: IsoDateString | null;
  planned_end_at?: IsoDateString | null;
  ended_reason?: string | null;
  bill_until_return?: boolean;
  unit_group?: string | null;
}

export interface ComputedBoardUnit {
  unit_group?: string | null;
  person_no?: number | null;
  H: number;
  gross: number;
  chargeable: number;
  free: number;
  cheapest: number;
  discount: number;
  total: number;
  capped: boolean;
  pausedMinutes: number;
  effectiveMinutes: number;
  computed_until?: IsoDateString;
  board_label?: string;
  segments?: ComputedBoardSegment[];
}

export interface ComputedPersonBoard {
  amount: number;
  units: ComputedBoardUnit[];
}

export interface ComputedPersonShare {
  source_key: string;
  label: string;
  amount: number;
}

export interface ComputedPersonPromo {
  code: string;
  name: string;
  amount: number;
}

export interface PassRefundableItem {
  payment_id: number;
  payment_no: string | null;
  user_pass_id: number | null;
  plan_name: string;
  units: number;
  units_refunded: number;
  remaining_units: number;
  value: number;
}

export interface ActiveAfterPaymentBoard {
  unit_group: string;
  board_label: string;
  start_at: IsoDateString | null;
}

export interface ComputedPersonBill {
  person_no: number;
  seat_code?: string | null;
  label?: string;
  status?: string;
  mode?: EntryMode;
  hours_override?: number | null;
  is_paid: boolean;
  paid?: boolean;
  is_frozen: boolean;
  hours?: number;
  entry: ComputedPersonEntry;
  board: ComputedPersonBoard;
  addons: BillAddonItem[];
  base_amount: number;
  shares: ComputedPersonShare[];
  promos: ComputedPersonPromo[];
  adjust?: BillPersonAdjust | null;
  total: number;
  pending_items?: BillPendingSupplement[];
  pending_supplement?: number;
  paid_amount?: number;
  refunded_amount?: number;
  max_refundable?: number;
  pass_refundable?: PassRefundableItem[];
  active_after_payment_boards?: ActiveAfterPaymentBoard[];
}

export interface BillSummary {
  regular_hours_total?: number;
  unlimited_pax_total?: number;
  entry_total: number;
  board_total: number;
  addons_total: number;
  discounts_total?: number;
  amount_due?: number;
  amount_received?: number;
  amount_remaining?: number;
  pass_value_total?: number;
}

export interface ComputedBill {
  persons: ComputedPersonBill[];
  summary?: BillSummary;
  order_summary?: {
    entry_total?: number;
    board_total?: number;
    addon_total?: number;
  };
  order_addons?: BillAddonItem[];
  total_amount?: number;
  status?: BillingStatusInfo;
  pending_supplements?: BillPendingSupplement[];
}

export interface PaymentPassTenderJson {
  person_no?: number;
  user_pass_id?: number;
  plan_name?: string;
  units?: number;
  value?: number;
}

export interface PaymentBreakdownJson {
  persons?: Array<{ person_no: number; amount?: number; total?: number }>;
  pending_items?: BillPendingSupplement[];
  restored_units?: number;
  [key: string]: unknown;
}

export interface PaymentRecord {
  id: number;
  payment_no: string;
  batch_no: string;
  client_batch_id?: string | null;
  booking_ref: string;
  source: PaymentSource;
  source_ref?: string | null;
  kind: PaymentKind;
  status: PaymentRecordStatus;
  can_void?: boolean;
  method: PaymentMethodKey;
  amount: number;
  waived_amount?: number | null;
  cash_received?: number | null;
  change_given?: number | null;
  person_nos: number[];
  breakdown_json: PaymentBreakdownJson;
  pass_json?: PaymentPassTenderJson[] | null;
  related_payment_id?: number | null;
  reason?: string | null;
  note?: string | null;
  staff_name: string;
  staff_id?: number | null;
  receipt_status: 'none' | 'queued' | 'printed' | 'failed' | 'local' | string;
  created_at: IsoDateString;
  voided_at?: IsoDateString | null;
  voided_by_name?: string | null;
  void_reason?: string | null;
}

export interface BillingPricingSnapshot {
  hourly: number;
  unlimited: number;
  allow_unlimited: boolean;
  day_type?: string;
  is_weekend?: boolean;
  board_swap_grace_minutes?: number;
}

export interface MemberPassSuggestion {
  person_no: number;
  units: number;
  value: number;
}

export interface MemberPassForBilling {
  id: number;
  pass_code: string;
  plan_name: string;
  pass_type: string;
  checkout_effect: string;
  remaining_quota: number | null;
  total_quota: number | null;
  expires_at: IsoDateString | null;
  usable: boolean;
  reason: string | null;
  suggest: MemberPassSuggestion[];
}

export interface AddonPresetItem {
  id: number;
  name: string;
  price: number;
  category: string;
  is_active: boolean;
  sort_order: number;
}

export interface QuickPromoItem {
  id: number;
  code: string;
  name: string;
  discount_type: string;
  discount_value: number;
  channel: string;
}

export interface BillingDetailsResponse {
  server_now: IsoDateString;
  booking: Record<string, unknown>;
  pricing: BillingPricingSnapshot;
  rules?: Record<string, unknown>;
  discountConfig?: Record<string, unknown>;
  billInput?: Record<string, unknown>;
  printer?: {
    online: boolean;
    state: string;
    label: string;
  };
  draft: BillDraft;
  persons: ComputedPersonBill[];
  boards: ComputedBoardUnit[];
  payments: PaymentRecord[];
  addon_presets: AddonPresetItem[];
  quick_promos: QuickPromoItem[];
  bill: ComputedBill;
  status: BillingStatusInfo;
  message?: string;
}

export interface SaveDraftRequest {
  base_rev?: number;
  draft: BillDraft | Record<string, unknown>;
}

export interface SaveDraftResponse {
  success: boolean;
  server_now: IsoDateString;
  bill: ComputedBill;
  billInput?: Record<string, unknown>;
  draft: BillDraft;
  rev: number;
}

export interface AddPromoRequest {
  code: string;
  base_rev?: number;
  person_nos?: number[] | null;
  split_mode?: SplitMode;
  target_person_no?: number | null;
}

export interface PassTenderInput {
  user_pass_id: number;
  person_no?: number;
  units?: number;
}

export interface PassQuoteRequest {
  pass_tenders?: PassTenderInput[];
  person_nos?: number[];
  base_rev?: number;
}

export interface PassQuoteResponse {
  success: boolean;
  server_now: IsoDateString;
  total_due?: number;
  net_due?: number;
  total_discount?: number;
  pass_value?: number;
  cash_due?: number;
  tenders?: Array<{ user_pass_id?: number; person_no?: number; plan_name?: string; value?: number; [key: string]: unknown }>;
  [key: string]: unknown;
}
export interface CollectPaymentRequest {
  person_nos: number[];
  method: PaymentMethodKey;
  amount?: number;
  cash_received?: number | null;
  pass_tenders?: PassTenderInput[];
  note?: string | null;
  reason?: string | null;
  base_rev?: number;
  expected_amount?: number;
  expected_net_amount?: number;
  print?: boolean;
  client_batch_id?: string;
}
export interface SupplementPaymentRequest {
  person_nos?: number[];
  person_no?: number;
  method: PaymentMethodKey;
  amount?: number;
  cash_received?: number | null;
  pending_items?: BillPendingSupplement[];
  items?: Array<Record<string, unknown>>;
  note?: string | null;
  reason?: string | null;
  base_rev?: number;
  client_batch_id?: string;
  print?: boolean;
}
export interface RefundPaymentRequest {
  person_nos?: number[];
  person_no?: number;
  method: PaymentMethodKey;
  amount?: number;
  related_payment_id?: number;
  payment_id?: number;
  restored_units?: number;
  reason: string;
  note?: string | null;
  client_batch_id?: string;
  print?: boolean;
}
export interface WaivePaymentRequest { person_nos: number[]; reason: string; note?: string | null; base_rev?: number; }
export interface VoidPaymentRequest { reason: string; }
export interface MarkUnpaidRequest { reason: string; }
export interface PaymentMutationResponse {
  success: boolean;
  booking_ref?: string;
  server_now: IsoDateString;
  bill?: ComputedBill;
  status?: BillingStatusInfo;
  message?: string;
  payment?: PaymentRecord;
  payments?: PaymentRecord[];
  draft?: BillDraft;
  rev?: number;
  print_jobs?: Array<Record<string, unknown>>;
  [key: string]: unknown;
}
export interface MemberPassesResponse { server_now: IsoDateString; passes: MemberPassForBilling[]; }
