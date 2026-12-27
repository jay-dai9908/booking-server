import api from './axios';
import type { PaymentRecord } from '@shared/types/billing.js';

export interface AccountingMethodStat {
  key: string;
  label?: string;
  enabled?: boolean;
  count?: number;
  amount?: number;
  refund_count?: number;
  refund_amount?: number;
}

export interface AccountingUnpaidSummary {
  count?: number;
  amount?: number;
  no_show_count?: number;
}

export interface AccountingSummaryDto {
  net_revenue?: number;
  total_refunds?: number;
  unpaid?: AccountingUnpaidSummary;
  paid_booking_count?: number;
  avg_ticket?: number;
  methods?: AccountingMethodStat[];
  pass_value?: number;
  pass_refunds?: { count?: number; amount?: number };
}

export interface DailyRevenuePointDto {
  date: string;
  revenue?: number;
  net?: number;
  income?: number;
}

export interface AccountingPaymentDto extends PaymentRecord {
  target_label?: string | null;
  user_name?: string | null;
  session_date?: string | null;
  device_label?: string | null;
}

export interface AccountingPaymentsResponse {
  payments: AccountingPaymentDto[];
  next_cursor?: string | number | null;
  total_count?: number;
}

export interface AccountingEventDto {
  id: number;
  created_at: string;
  category: string;
  summary: string;
  reason?: string | null;
  staff_name?: string | null;
  device_label?: string | null;
  booking_ref?: string | null;
  target_type?: string | null;
  target_ref?: string | null;
  payment_id?: number | null;
  print_job_id?: number | null;
  before_json?: Record<string, unknown> | null;
  after_json?: Record<string, unknown> | null;
}

export interface AccountingEventsResponse {
  events: AccountingEventDto[];
  next_cursor?: string | number | null;
  total_count?: number;
}

export interface PrintJobDto {
  id: number;
  job_no?: string | number | null;
  title?: string | null;
  type?: string;
  status: string;
  requested_device?: string | null;
  source_device?: string | null;
  printed_by?: string | null;
  lease_until?: string | null;
  claimed_at?: string | null;
  created_at: string;
}

export interface ClosingPreviewDto {
  is_today?: boolean;
  period_start_at: string;
  period_end_at: string;
  last_closed_at?: string | null;
  net_revenue: number;
  expected_cash: number;
  float_amount?: number;
  float_source?: 'previous_shift' | 'default' | string;
  shop_cash_income?: number;
  shop_cash_refund?: number;
  shop?: {
    cash_income?: number;
    cash_refund?: number;
    non_cash_amount?: number;
  } | null;
  methods?: AccountingMethodStat[];
  by_method?: Record<string, { count?: number; amount?: number }>;
  refunds?: Record<string, { count?: number; amount?: number }>;
  passes?: { count?: number; amount?: number };
  pass_refunds?: { count?: number; amount?: number };
  voids?: { count?: number; amount?: number };
  unpaid?: AccountingUnpaidSummary;
}

export interface ClosingRecordDto {
  id: number;
  business_date?: string;
  period_start_at?: string | null;
  period_end_at?: string | null;
  created_at: string;
  staff_name?: string | null;
  expected_cash: number;
  counted_cash: number;
  handed_over_amount?: number | null;
  left_in_drawer?: number | null;
  difference: number;
  totals_json?: {
    period?: { start_at?: string; end_at?: string };
    [key: string]: unknown;
  } | null;
}

export interface UnpaidReservationDto {
  booking_ref: string;
  ref_display?: string;
  session_date?: string | null;
  name?: string | null;
  user?: { name?: string | null } | null;
  pax: number;
  billing_status?: string | null;
  pass_value?: number;
  unpaid_amount?: number;
  amount_due?: number;
  amount_received?: number;
}

export interface ShopSummaryDto {
  income?: number;
  charge_count?: number;
  refunds?: number;
  refund_count?: number;
  net?: number;
  order_count?: number;
  methods?: AccountingMethodStat[];
  daily?: DailyRevenuePointDto[];
}

export async function getAccountingSummary(params: { start_date: string; end_date: string }): Promise<AccountingSummaryDto> {
  const res = await api.get<AccountingSummaryDto>('/accounting/summary', { params });
  return res.data;
}

export async function getAccountingDaily(params: { date_from: string; date_to: string }): Promise<{ daily: DailyRevenuePointDto[] }> {
  const res = await api.get<{ daily: DailyRevenuePointDto[] }>('/accounting/daily', { params });
  return res.data;
}

export async function getAccountingPayments(params: {
  date_from: string;
  date_to: string;
  kind?: string;
  method?: string;
  staff?: string;
  q?: string;
  cursor?: string | number;
}): Promise<AccountingPaymentsResponse> {
  const res = await api.get<AccountingPaymentsResponse>('/accounting/payments', { params });
  return res.data;
}

export async function getAccountingEvents(params: {
  date_from: string;
  date_to: string;
  category?: string;
  target_type?: string;
  target_ref?: string;
  staff?: string;
  q?: string;
  cursor?: string | number;
}): Promise<AccountingEventsResponse> {
  const res = await api.get<AccountingEventsResponse>('/accounting/events', { params });
  return res.data;
}

export async function getAccountingPrintJobs(params: { date: string; status?: string }): Promise<{ print_jobs: PrintJobDto[] }> {
  const res = await api.get<{ print_jobs: PrintJobDto[] }>('/accounting/print-jobs', { params });
  return res.data;
}

export async function getClosingPreview(date: string): Promise<ClosingPreviewDto> {
  const res = await api.get<ClosingPreviewDto>('/accounting/closing/preview', { params: { date } });
  return res.data;
}

export async function getClosingsList(date: string): Promise<{ closings: ClosingRecordDto[] }> {
  const res = await api.get<{ closings: ClosingRecordDto[] }>('/accounting/closings', { params: { date } });
  return res.data;
}

export async function submitShiftClosing(payload: {
  date: string;
  float_amount: number;
  counted_cash: number;
  handed_over_amount: number;
  note: string;
  print: boolean;
}): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>('/accounting/closing', payload);
  return res.data;
}

export async function getUnpaidFollowUp(params: { date_from: string; date_to: string }): Promise<{
  unpaid?: UnpaidReservationDto[];
  reservations?: UnpaidReservationDto[];
  no_show_count?: number;
  summary?: { no_show_count?: number };
}> {
  const res = await api.get<{
    unpaid?: UnpaidReservationDto[];
    reservations?: UnpaidReservationDto[];
    no_show_count?: number;
    summary?: { no_show_count?: number };
  }>('/accounting/unpaid', { params });
  return res.data;
}

export async function getAccountingShopSummary(params: { date_from: string; date_to: string }): Promise<ShopSummaryDto> {
  const res = await api.get<ShopSummaryDto>('/accounting/shop-summary', { params });
  return res.data;
}

export async function voidAccountingPayment(paymentId: number, reason: string): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>(`/billing/payments/${paymentId}/void`, { reason });
  return res.data;
}

export async function reprintReceiptJob(payload: {
  type: 'receipt';
  payment_id: number;
  booking_ref: string;
  is_reprint: boolean;
}): Promise<{ job?: PrintJobDto }> {
  const res = await api.post<{ job?: PrintJobDto }>('/print/jobs', payload);
  return res.data;
}

export async function markPrintJobPrinted(jobId: number): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>(`/print/jobs/${jobId}/mark-printed`);
  return res.data;
}

export async function retryPrintJob(jobId: number): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>(`/print/jobs/${jobId}/retry`);
  return res.data;
}

export async function downloadPaymentsCsv(params: {
  date_from: string;
  date_to: string;
  kind?: string;
  method?: string;
  staff?: string;
  q?: string;
}): Promise<Blob> {
  const res = await api.get<Blob>('/accounting/payments.csv', { params, responseType: 'blob' });
  return res.data;
}

export async function downloadShopPaymentsCsv(params: { date_from: string; date_to: string }): Promise<Blob> {
  const res = await api.get<Blob>('/accounting/shop-payments.csv', { params, responseType: 'blob' });
  return res.data;
}

export async function downloadEventsCsv(params: {
  date_from: string;
  date_to: string;
  category?: string;
  target_type?: string;
  target_ref?: string;
  staff?: string;
  q?: string;
}): Promise<Blob> {
  const res = await api.get<Blob>('/accounting/events.csv', { params, responseType: 'blob' });
  return res.data;
}
