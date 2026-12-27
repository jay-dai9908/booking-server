import api from './axios';

export interface HistoryEquipmentDto {
  id?: number;
  equipment_id: string;
  equipment_name_snapshot?: string;
  quantity: number;
  unit_price?: number;
  total_price?: number;
  start_time?: string | null;
  end_time?: string | null;
  duration_hours?: number | null;
  duration_minutes?: number | null;
  status?: string;
  is_board?: boolean;
  pricing_mode?: string;
  is_hourly?: boolean;
  hourly_rate?: number;
  promo_applied?: string | null;
  name?: string;
  covered_sessions?: string[];
  rental_hours?: number | null;
  [key: string]: unknown;
}

export interface HistoryPrepayDto {
  status?: string | null;
  payment_method?: string | null;
  payment_method_code?: string | null;
  payment_method_label?: string | null;
  amount_due?: number | null;
  total_amount?: number | null;
  pass_persons?: number | null;
  deadline_at?: string | null;
  remittance_last5?: string | null;
  transfer_last5?: string | null;
  assigned_pool_account?: string | null;
  bank_code?: string | null;
  bank_name?: string | null;
  account_number?: string | null;
  account_name?: string | null;
  rejection_note?: string | null;
  mismatch_note?: string | null;
  verified_at?: string | null;
}

export interface HistoryReservationDto {
  id?: number;
  booking_ref: string;
  date?: string;
  session_date?: string;
  server_now?: string;
  start_time?: string;
  end_time?: string;
  session_count?: number;
  pax: number;
  is_unlimited?: boolean;
  customer_name?: string | null;
  customer_phone?: string | null;
  status: string;
  attendance?: string | null;
  checked_in_at?: string | null;
  created_at?: string;
  total_amount?: number | null;
  amount_due?: number | null;
  amount_received?: number | null;
  is_paid?: boolean;
  billing_status?: string | null;
  billing?: { status?: string | null; [key: string]: unknown } | null;
  is_self_service?: boolean;
  needs_seating?: boolean;
  assigned_seats?: string[];
  seat_zone?: string | null;
  customer_note?: string | null;
  admin_note?: string | null;
  checkin_qr_token?: string | null;
  early_entry_at?: string | null;
  iron_mode?: string | null;
  iron_date?: string | null;
  iron_time?: string | null;
  iron_text?: string | null;
  early_minutes?: number | null;
  self_info?: { open_at?: string; early_minutes?: number } | null;
  guide_config?: Record<string, unknown> | null;
  prepay?: HistoryPrepayDto | null;
  equipments?: HistoryEquipmentDto[];
  session?: {
    id?: number;
    session_date?: string;
    start_time?: string;
    end_time?: string;
  } | null;
  sessions?: Array<{
    id?: number;
    session_date?: string;
    start_time?: string;
    end_time?: string;
  }>;
}

export interface HistoryShopOrderItemDto {
  id: number;
  product_name_snapshot?: string;
  product_name?: string;
  variant_name?: string | null;
  quantity: number;
  unit_price?: number;
  subtotal?: number;
}

export interface HistoryShopOrderDto {
  id: number;
  order_ref?: string;
  order_number?: string;
  order_status: string;
  payment_status: string;
  payment_method?: string | null;
  payment_method_code?: string | null;
  payment_method_label?: string | null;
  total_amount: number;
  deposit_required?: number;
  paid_amount?: number;
  balance_amount?: number;
  deposit_amount?: number;
  delivery_method?: string | null;
  shipping_method?: string | null;
  remittance_last5?: string | null;
  assigned_pool_account?: string | null;
  selected_bank_info?: string | null;
  assigned_pool_url?: string | null;
  payment_deadline_at?: string | null;
  payment_deadline?: string | null;
  bank_code?: string | null;
  bank_name?: string | null;
  account_number?: string | null;
  account_name?: string | null;
  estimated_arrival?: string | null;
  wish_note?: string | null;
  wish_reply?: string | null;
  payment_info?: {
    needs_payment?: boolean;
    method_type?: string | null;
    bank_label?: string;
    account?: string | null;
    payment_url?: string | null;
    instructions?: string | null;
    require_last5?: boolean;
    account_missing?: boolean;
  } | null;
  created_at: string;
  items?: HistoryShopOrderItemDto[];
}

export interface HistoryPassUsageDto {
  id?: number;
  used_at?: string;
  created_at?: string;
  booking_ref?: string | null;
  units?: number;
  delta?: number;
  action?: string;
  type?: string;
  at?: string | null;
  use_date?: string | null;
  note?: string | null;
}

export interface HistoryPassDto {
  id: number;
  pass_code: string;
  plan_name_snapshot?: string;
  name?: string;
  pass_type: string;
  display_status?: string;
  status: string;
  payment_status?: string | null;
  total_quota?: number | null;
  remaining_quota?: number | null;
  expires_at?: string | null;
  created_at?: string;
  order_product_name?: string | null;
  order_ref?: string | null;
  day_restriction?: string | null;
  usage?: HistoryPassUsageDto[];
  usages?: HistoryPassUsageDto[];
}

export async function getMyReservations(): Promise<{ reservations?: HistoryReservationDto[] } | HistoryReservationDto[]> {
  const res = await api.get<{ reservations?: HistoryReservationDto[] } | HistoryReservationDto[]>('/reservations/my');
  return res.data;
}

export async function getMyShopOrders(): Promise<{ orders?: HistoryShopOrderDto[] } | HistoryShopOrderDto[]> {
  const res = await api.get<{ orders?: HistoryShopOrderDto[] } | HistoryShopOrderDto[]>('/shop/my-orders');
  return res.data;
}

export async function getMyPasses(): Promise<{ passes?: HistoryPassDto[] } | HistoryPassDto[]> {
  const res = await api.get<{ passes?: HistoryPassDto[] } | HistoryPassDto[]>('/passes/my');
  return res.data;
}

export async function logoutCustomer(): Promise<void> {
  await api.post('/auth/logout');
}

export async function updateReservationCustomerNote(
  bookingRef: string,
  customerNote: string | null
): Promise<Record<string, unknown>> {
  const res = await api.patch<Record<string, unknown>>(
    `/reservations/${encodeURIComponent(bookingRef)}/notes`,
    { customer_note: customerNote }
  );
  return res.data;
}

export async function cancelMyReservation(
  bookingRef: string,
  confirmNoTransfer = false
): Promise<Record<string, unknown>> {
  const res = await api.delete<Record<string, unknown>>(
    `/reservations/${encodeURIComponent(bookingRef)}`,
    confirmNoTransfer ? { data: { confirm_no_transfer: true } } : undefined
  );
  return res.data;
}

export async function reportShopOrderRemittance(
  orderId: number,
  remittanceLast5: string
): Promise<Record<string, unknown>> {
  const res = await api.patch<Record<string, unknown>>(
    `/shop/orders/${orderId}/remittance`,
    { remittance_last5: remittanceLast5 }
  );
  return res.data;
}
