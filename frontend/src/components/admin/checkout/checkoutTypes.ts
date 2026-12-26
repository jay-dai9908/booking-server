import type {
  ActiveAfterPaymentBoard,
  BillDraft,
  BillingDetailsResponse,
  BillingStatusInfo,
  ComputedBill,
  ComputedPersonBill,
  PaymentMutationResponse,
  PaymentRecord
} from '@shared/types/billing.js';

export type SyncStatus = 'synced' | 'unsynced' | 'syncing' | 'error';

export interface CheckoutBookingView {
  booking_ref?: string;
  customer_name?: string;
  name?: string;
  is_walk_in?: boolean;
  pax?: number;
  ref_display?: string;
  checked_in_at?: string | null;
  checked_in_by?: string | null;
  assigned_seats?: string[];
  start_at?: string;
  end_at?: string;
  table_label?: string | null;
  booked_minutes?: number;
  start_time?: string;
  end_time?: string;
}

export interface PassTenderSelection {
  user_pass_id: number;
  person_no: number;
  units: number;
  plan_name?: string;
  value?: number;
}

export interface DraftConflictModalState {
  updated_by: string;
  updated_at: string | null;
  serverDraft: Partial<BillDraft> | Record<string, unknown>;
  localDraft: Partial<BillDraft> | Record<string, unknown>;
  baseDraft: Partial<BillDraft> | Record<string, unknown>;
  bothChangedLabels: string[];
  localChangedLabels: string[];
}

export interface PersonHoursData {
  bookedHours: number;
  defaultIntHours: number;
  defaultOvertimeChip: number;
  intHours: number;
  overtimeChip: number;
  hasOverride: boolean;
  totalHours: number;
  actualMinutes: number | null;
  pausedMinutes: number;
}

export interface PaymentCompletePayload extends Partial<PaymentMutationResponse> {
  booking_ref?: string;
  status?: BillingStatusInfo;
  message?: string;
  payments?: PaymentRecord[];
  bill?: ComputedBill;
}

export interface CheckoutDisplaySyncWatch {
  showCollectModal: boolean;
  togetherMethodSelected: boolean;
  collectMethod: string;
  collectCashReceived: number;
}

export function getErrorStatus(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null && 'response' in err) {
    const resp = (err as { response?: { status?: number } }).response;
    return typeof resp?.status === 'number' ? resp.status : undefined;
  }
  return undefined;
}

export function getErrorResponseData(err: unknown): Record<string, unknown> {
  if (typeof err === 'object' && err !== null && 'response' in err) {
    const resp = (err as { response?: { data?: unknown } }).response;
    if (typeof resp?.data === 'object' && resp.data !== null) {
      return resp.data as Record<string, unknown>;
    }
  }
  return {};
}

export function getCheckoutErrorMessage(err: unknown, fallback: string): string {
  const data = getErrorResponseData(err);
  if (typeof data.error === 'string' && data.error) return data.error;
  if (typeof data.message === 'string' && data.message) return data.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export function genBatchUuid(prefix = 'b'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getDefaultDraft(rev = 0): BillDraft {
  return {
    version: 2,
    rev,
    split_mode: 'proportional',
    persons: [],
    order_addons: [],
    order_promos: [],
    manual_discount: null,
    total_override: null,
    note: ''
  };
}

export function isPersonUnlimitedMode(
  p: ComputedPersonBill | null | undefined,
  draftState: BillDraft | null | undefined
): boolean {
  if (!p) return false;
  if (p.is_frozen) return (p.entry?.mode || p.mode) === 'unlimited';
  const dp = (draftState?.persons || []).find((d) => d.person_no === p.person_no);
  if (dp?.mode) return dp.mode === 'unlimited';
  if (p.mode) return p.mode === 'unlimited';
  return p.entry?.mode === 'unlimited' && !p.entry?.isCapped;
}

export type CheckoutBillData = BillingDetailsResponse;
export type { ActiveAfterPaymentBoard, BillDraft, ComputedBill, ComputedPersonBill, PaymentRecord };
