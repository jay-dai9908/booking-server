import api from './axios';
import type {
  AddPromoRequest,
  BillingDetailsResponse,
  CollectPaymentRequest,
  MarkUnpaidRequest,
  MemberPassesResponse,
  PassQuoteRequest,
  PassQuoteResponse,
  PaymentMutationResponse,
  RefundPaymentRequest,
  SaveDraftRequest,
  SaveDraftResponse,
  SupplementPaymentRequest,
  VoidPaymentRequest,
  WaivePaymentRequest
} from '@shared/types/billing.js';

export async function getBillingDetails(
  bookingRef: string,
  params?: { now?: string }
): Promise<BillingDetailsResponse> {
  const res = await api.get<BillingDetailsResponse>(
    `/billing/${encodeURIComponent(bookingRef)}`,
    params ? { params } : undefined
  );
  return res.data;
}

export async function saveBillingDraft(
  bookingRef: string,
  payload: SaveDraftRequest
): Promise<SaveDraftResponse> {
  const res = await api.put<SaveDraftResponse>(
    `/billing/${encodeURIComponent(bookingRef)}/draft`,
    payload
  );
  return res.data;
}

export async function addBillingPromo(
  bookingRef: string,
  payload: AddPromoRequest
): Promise<SaveDraftResponse> {
  const res = await api.post<SaveDraftResponse>(
    `/billing/${encodeURIComponent(bookingRef)}/promos`,
    payload
  );
  return res.data;
}

export async function removeBillingPromo(
  bookingRef: string,
  code: string,
  baseRev?: number
): Promise<SaveDraftResponse> {
  const res = await api.delete<SaveDraftResponse>(
    `/billing/${encodeURIComponent(bookingRef)}/promos/${encodeURIComponent(code)}`,
    baseRev !== undefined ? { data: { base_rev: baseRev } } : undefined
  );
  return res.data;
}

export async function collectBillingPayment(
  bookingRef: string,
  payload: CollectPaymentRequest
): Promise<PaymentMutationResponse> {
  const res = await api.post<PaymentMutationResponse>(
    `/billing/${encodeURIComponent(bookingRef)}/collect`,
    payload
  );
  return res.data;
}

export async function quoteBillingPasses(
  bookingRef: string,
  payload: PassQuoteRequest
): Promise<PassQuoteResponse> {
  const res = await api.post<PassQuoteResponse>(
    `/billing/${encodeURIComponent(bookingRef)}/pass-quote`,
    payload
  );
  return res.data;
}

export async function supplementBillingPayment(
  bookingRef: string,
  payload: SupplementPaymentRequest
): Promise<PaymentMutationResponse> {
  const res = await api.post<PaymentMutationResponse>(
    `/billing/${encodeURIComponent(bookingRef)}/supplement`,
    payload
  );
  return res.data;
}

export async function refundBillingPayment(
  bookingRef: string,
  payload: RefundPaymentRequest
): Promise<PaymentMutationResponse> {
  const res = await api.post<PaymentMutationResponse>(
    `/billing/${encodeURIComponent(bookingRef)}/refund`,
    payload
  );
  return res.data;
}

export async function waiveBillingPayment(
  bookingRef: string,
  payload: WaivePaymentRequest
): Promise<PaymentMutationResponse> {
  const res = await api.post<PaymentMutationResponse>(
    `/billing/${encodeURIComponent(bookingRef)}/waive`,
    payload
  );
  return res.data;
}

export async function voidBillingPayment(
  paymentId: number | string,
  payload: VoidPaymentRequest
): Promise<PaymentMutationResponse> {
  const res = await api.post<PaymentMutationResponse>(
    `/billing/payments/${encodeURIComponent(String(paymentId))}/void`,
    payload
  );
  return res.data;
}

export async function markBillingUnpaid(
  bookingRef: string,
  payload: MarkUnpaidRequest
): Promise<PaymentMutationResponse> {
  const res = await api.post<PaymentMutationResponse>(
    `/billing/${encodeURIComponent(bookingRef)}/mark-unpaid`,
    payload
  );
  return res.data;
}

export async function getBillingMemberPasses(
  bookingRef: string
): Promise<MemberPassesResponse> {
  const res = await api.get<MemberPassesResponse>(
    `/billing/${encodeURIComponent(bookingRef)}/passes`
  );
  return res.data;
}

export async function queuePrintJob(payload: {
  type: string;
  booking_ref: string;
  person_no?: number;
}): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>('/print/jobs', payload);
  return res.data;
}
