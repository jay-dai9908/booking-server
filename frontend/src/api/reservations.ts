import api from './axios';
import type { MessageResponse } from '@shared/types/api.js';
import type {
  AdminCreateReservationRequest,
  AdminNavBadgesResponse,
  AdminQuickLookupResponse,
  AdminReservationDetailsResponse,
  AdminReservationsListResponse,
  BookingPrepayRecord,
  CreateReservationRequest,
  ExtendReservationRequest,
  PrepayQuoteRequest,
  PrepayQuoteResponse,
  PrepayVerifyRequest,
  ReservationEntryPassResponse,
  ReservationSummary
} from '@shared/types/booking.js';

export async function getPrepayOptions(params: {
  date: string;
  pax?: number;
}): Promise<Record<string, unknown>> {
  const res = await api.get<Record<string, unknown>>('/reservations/prepay-options', { params });
  return res.data;
}

export async function quotePrepay(payload: PrepayQuoteRequest): Promise<PrepayQuoteResponse> {
  const res = await api.post<PrepayQuoteResponse>('/reservations/prepay-quote', payload);
  return res.data;
}

export async function submitPrepayRemittance(
  bookingRef: string,
  payload: { remittance_last5: string }
): Promise<BookingPrepayRecord> {
  const res = await api.patch<BookingPrepayRecord>(
    `/reservations/${encodeURIComponent(bookingRef)}/prepay/remittance`,
    payload
  );
  return res.data;
}

export async function getReservationEntryPass(
  bookingRef: string,
  params?: { t?: string }
): Promise<ReservationEntryPassResponse> {
  const res = await api.get<ReservationEntryPassResponse>(
    `/reservations/${encodeURIComponent(bookingRef)}/entry`,
    params ? { params } : undefined
  );
  return res.data;
}

export async function getAdminPrepays(
  params?: Record<string, string | number | boolean>
): Promise<Record<string, unknown>> {
  const res = await api.get<Record<string, unknown>>(
    '/reservations/admin/prepays',
    params ? { params } : undefined
  );
  return res.data;
}

export async function verifyAdminPrepay(
  bookingRef: string,
  payload?: PrepayVerifyRequest
): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>(
    `/reservations/admin/prepays/${encodeURIComponent(bookingRef)}/verify`,
    payload || {}
  );
  return res.data;
}

export async function mismatchAdminPrepay(
  bookingRef: string,
  payload?: { admin_note?: string | null; reason?: string | null }
): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>(
    `/reservations/admin/prepays/${encodeURIComponent(bookingRef)}/mismatch`,
    payload || {}
  );
  return res.data;
}

export async function markPrepayOverpaidRefunded(
  bookingRef: string,
  payload?: { overpaid_refund_note?: string | null }
): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>(
    `/reservations/admin/prepays/${encodeURIComponent(bookingRef)}/overpaid-refunded`,
    payload || {}
  );
  return res.data;
}

export async function remindAdminPrepay(bookingRef: string): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>(
    `/reservations/admin/prepays/${encodeURIComponent(bookingRef)}/remind`,
    {}
  );
  return res.data;
}

export async function releasePrepayPoolAccount(
  bookingRef: string,
  payload?: { reason?: string }
): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>(
    `/reservations/admin/prepays/${encodeURIComponent(bookingRef)}/release-account`,
    payload || {}
  );
  return res.data;
}

export async function createReservation(
  payload: CreateReservationRequest
): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>('/reservations', payload);
  return res.data;
}

export async function getMyReservations(): Promise<ReservationSummary[]> {
  const res = await api.get<ReservationSummary[]>('/reservations/my');
  return res.data;
}

export async function cancelMyReservation(
  bookingRefOrId: string | number
): Promise<MessageResponse & { count?: number }> {
  const res = await api.delete<MessageResponse & { count?: number }>(
    `/reservations/${encodeURIComponent(String(bookingRefOrId))}`
  );
  return res.data;
}

export async function updateMyReservationNotes(
  bookingRef: string,
  payload: { customer_note?: string | null }
): Promise<Record<string, unknown>> {
  const res = await api.patch<Record<string, unknown>>(
    `/reservations/${encodeURIComponent(bookingRef)}/notes`,
    payload
  );
  return res.data;
}

export async function modifyMyBookingEquipment(
  bookingRef: string,
  payload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const res = await api.patch<Record<string, unknown>>(
    `/reservations/${encodeURIComponent(bookingRef)}/equipment`,
    payload
  );
  return res.data;
}

export async function archiveReservation(
  bookingRefOrId: string | number
): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>(
    `/reservations/${encodeURIComponent(String(bookingRefOrId))}/archive`,
    {}
  );
  return res.data;
}

export async function deleteReservationRecord(
  bookingRefOrId: string | number
): Promise<Record<string, unknown>> {
  const res = await api.delete<Record<string, unknown>>(
    `/reservations/${encodeURIComponent(String(bookingRefOrId))}/record`
  );
  return res.data;
}

export async function getAdminNavBadges(): Promise<AdminNavBadgesResponse> {
  const res = await api.get<AdminNavBadgesResponse>('/reservations/admin/nav-badges');
  return res.data;
}

export async function quickLookupAdmin(q: string): Promise<AdminQuickLookupResponse> {
  const res = await api.get<AdminQuickLookupResponse>('/reservations/admin/quick-lookup', {
    params: { q }
  });
  return res.data;
}

export async function getAdminReservations(params?: {
  page?: number;
  limit?: number;
  search?: string;
  scope?: 'day' | 'month' | 'all';
  month?: string;
  date?: string;
  status?: string;
}): Promise<AdminReservationsListResponse> {
  const res = await api.get<AdminReservationsListResponse>(
    '/reservations/admin',
    params ? { params } : undefined
  );
  return res.data;
}

export async function getAdminReservationDetails(
  bookingRef: string
): Promise<AdminReservationDetailsResponse> {
  const res = await api.get<AdminReservationDetailsResponse>(
    `/reservations/admin/${encodeURIComponent(bookingRef)}/details`
  );
  return res.data;
}

export async function createAdminReservation(
  payload: AdminCreateReservationRequest
): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>('/reservations/admin', payload);
  return res.data;
}

export async function cancelAdminReservation(
  bookingRef: string,
  payload?: { confirmPaidCancel?: boolean; confirm_no_transfer?: boolean }
): Promise<MessageResponse & { count?: number }> {
  const res = await api.post<MessageResponse & { count?: number }>(
    `/reservations/admin/${encodeURIComponent(bookingRef)}/cancel`,
    payload || {}
  );
  return res.data;
}

export async function updateAdminReservationNotes(
  bookingRef: string,
  payload: { customer_note?: string | null; admin_note?: string | null }
): Promise<Record<string, unknown>> {
  const res = await api.patch<Record<string, unknown>>(
    `/reservations/admin/${encodeURIComponent(bookingRef)}/notes`,
    payload
  );
  return res.data;
}

export async function modifyAdminBookingEquipment(
  bookingRef: string,
  payload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const res = await api.patch<Record<string, unknown>>(
    `/reservations/admin/${encodeURIComponent(bookingRef)}/equipment`,
    payload
  );
  return res.data;
}

export async function extendAdminReservation(
  bookingRef: string,
  payload: ExtendReservationRequest
): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>(
    `/reservations/admin/${encodeURIComponent(bookingRef)}/extend`,
    payload
  );
  return res.data;
}

export async function updateAdminPaymentStatus(
  bookingRef: string,
  payload: { is_paid: boolean; reason?: string; payment_method?: string }
): Promise<Record<string, unknown>> {
  const res = await api.patch<Record<string, unknown>>(
    `/reservations/admin/${encodeURIComponent(bookingRef)}/payment`,
    payload
  );
  return res.data;
}

export async function updateAdminAmount(
  bookingRef: string,
  payload: { total_amount: number; reason?: string; expected_rev?: number; base_rev?: number }
): Promise<Record<string, unknown>> {
  const res = await api.patch<Record<string, unknown>>(
    `/reservations/admin/${encodeURIComponent(bookingRef)}/amount`,
    payload
  );
  return res.data;
}

export async function updateReservationAttendance(
  bookingRefOrId: string | number,
  payload: { attendance: string | null }
): Promise<Record<string, unknown>> {
  const res = await api.patch<Record<string, unknown>>(
    `/reservations/${encodeURIComponent(String(bookingRefOrId))}/attendance`,
    payload
  );
  return res.data;
}

export async function moveAdminSeat(
  payload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const res = await api.put<Record<string, unknown>>('/reservations/admin/move-seat', payload);
  return res.data;
}

export async function swapAdminSeats(
  payload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const res = await api.put<Record<string, unknown>>('/reservations/admin/swap-seats', payload);
  return res.data;
}

export async function getAdminSessionSeats(
  sessionId: number | string
): Promise<Record<string, unknown>> {
  const res = await api.get<Record<string, unknown>>(
    `/reservations/admin/sessions/${encodeURIComponent(String(sessionId))}/seats`
  );
  return res.data;
}
