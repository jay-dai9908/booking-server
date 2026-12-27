import api from './axios';

export interface PromoCodeDto {
  id: number;
  code: string;
  name: string;
  description?: string | null;
  discount_type: 'fixed_order' | 'fixed_per_pax' | 'percentage' | 'free_hours' | string;
  discount_value: number;
  percent_off?: number | null;
  max_discount_amount?: number | null;
  channel?: 'all' | 'online' | 'pos' | string;
  target_scope?: string | null;
  day_type_limit?: string | null;
  applicable_days?: string | null;
  mode_limit?: string | null;
  applicable_mode?: string | null;
  min_pax: number;
  min_hours: number;
  min_amount: number;
  max_uses?: number | null;
  max_uses_per_user?: number | null;
  used_count?: number;
  start_date?: string | null;
  end_date?: string | null;
  is_pos_quick_select?: boolean;
  is_active: boolean;
}

export interface AddonItemDto {
  id: number;
  code?: string;
  name: string;
  category?: string | null;
  price: number;
  sort_order?: number;
  is_active: boolean;
  description?: string | null;
}

export interface PassPlanDto {
  id: number;
  code?: string;
  name: string;
  pass_type: 'TIME_PASS' | 'PUNCH_CARD' | 'MONTHLY_PASS' | 'DISCOUNT_VOUCHER' | string;
  price: number;
  original_value?: number | null;
  total_quota?: number | null;
  unit_name?: string | null;
  description?: string | null;
  max_hours_per_day?: number | null;
  max_days_per_week?: number | null;
  max_hours_per_week?: number | null;
  valid_days?: number | null;
  day_restriction?: string | null;
  is_active: boolean;
  sort_order?: number;
  checkout_effect?: string | null;
  checkout_scope?: string | null;
  checkout_value?: number | null;
}

export interface UserPassOverviewRowDto {
  id: number;
  pass_code: string;
  plan_id: number;
  plan_name_snapshot?: string;
  pass_type: string;
  display_status?: string;
  status: string;
  payment_status?: string;
  total_quota?: number | null;
  remaining_quota?: number | null;
  expires_at?: string | null;
  created_at?: string;
  source_label?: string | null;
  source_type?: string | null;
  sale_amount?: number | null;
  sale_method?: string | null;
  gift_reason?: string | null;
  refundable_remaining?: number;
  user?: {
    id: number;
    name?: string | null;
    phone?: string | null;
  } | null;
  plan?: { name?: string | null } | null;
}

export interface PassesSummaryDto {
  active_count?: number;
  active_remaining_quota?: number;
  expiring_30d_count?: number;
  expired_count?: number;
}

export interface PassesOverviewResponse {
  passes?: UserPassOverviewRowDto[];
  items?: UserPassOverviewRowDto[];
  total?: number;
  totalPages?: number;
}

export async function getPromoCodes(): Promise<PromoCodeDto[]> {
  const res = await api.get<PromoCodeDto[]>('/checkout/promo-codes');
  return Array.isArray(res.data) ? res.data : [];
}

export async function createPromoCode(payload: Record<string, unknown>): Promise<PromoCodeDto> {
  const res = await api.post<PromoCodeDto>('/checkout/promo-codes', payload);
  return res.data;
}

export async function updatePromoCode(id: number, payload: Record<string, unknown>): Promise<PromoCodeDto> {
  const res = await api.put<PromoCodeDto>(`/checkout/promo-codes/${id}`, payload);
  return res.data;
}

export async function deletePromoCode(id: number): Promise<void> {
  await api.delete(`/checkout/promo-codes/${id}`);
}

export async function getAddonItems(): Promise<AddonItemDto[]> {
  const res = await api.get<AddonItemDto[]>('/checkout/addons');
  return Array.isArray(res.data) ? res.data : [];
}

export async function createAddonItem(payload: Record<string, unknown>): Promise<AddonItemDto> {
  const res = await api.post<AddonItemDto>('/checkout/addons', payload);
  return res.data;
}

export async function updateAddonItem(id: number, payload: Record<string, unknown>): Promise<AddonItemDto> {
  const res = await api.put<AddonItemDto>(`/checkout/addons/${id}`, payload);
  return res.data;
}

export async function deleteAddonItem(id: number): Promise<void> {
  await api.delete(`/checkout/addons/${id}`);
}

export async function getAdminPassPlans(): Promise<PassPlanDto[]> {
  const res = await api.get<PassPlanDto[]>('/passes/admin/plans');
  return Array.isArray(res.data) ? res.data : [];
}

export async function createPassPlan(payload: Record<string, unknown>): Promise<PassPlanDto> {
  const res = await api.post<PassPlanDto>('/passes/admin/plans', payload);
  return res.data;
}

export async function updatePassPlan(id: number, payload: Record<string, unknown>): Promise<PassPlanDto> {
  const res = await api.put<PassPlanDto>(`/passes/admin/plans/${id}`, payload);
  return res.data;
}

export async function getPassesSummaryAdmin(): Promise<PassesSummaryDto> {
  const res = await api.get<PassesSummaryDto>('/passes/admin/summary');
  return res.data;
}

export async function getAllPassesAdmin(params: {
  status?: string;
  plan_id?: string | number;
  expiring_days?: string | number;
  q?: string;
  page?: number;
  limit?: number;
}): Promise<PassesOverviewResponse> {
  const res = await api.get<PassesOverviewResponse>('/passes/admin/all', { params });
  return res.data;
}

export async function getCouponMemberDetails(userId: number): Promise<{ user?: Record<string, unknown>; [key: string]: unknown }> {
  const res = await api.get<{ user?: Record<string, unknown>; [key: string]: unknown }>(`/users/${userId}`);
  return res.data;
}
