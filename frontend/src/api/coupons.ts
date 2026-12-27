import api from './axios';

export interface PromoCodeDto {
  id: number;
  code: string;
  name: string;
  discount_type: 'fixed' | 'percent' | 'cap_price' | string;
  discount_value: number;
  min_subtotal?: number | null;
  max_discount?: number | null;
  applicable_channel?: string | null;
  is_active: boolean;
  is_quick_pos?: boolean;
  valid_from?: string | null;
  valid_to?: string | null;
  max_total_uses?: number | null;
  used_count?: number;
  description?: string | null;
}

export interface AddonItemDto {
  id: number;
  code: string;
  name: string;
  category?: string | null;
  price: number;
  sort_order?: number;
  is_active: boolean;
  description?: string | null;
}

export interface PassPlanDto {
  id: number;
  code: string;
  name: string;
  pass_type: 'PUNCH_CARD' | 'TERM_PASS' | 'FIXED_VALUE' | string;
  price: number;
  total_quota?: number | null;
  validity_days?: number | null;
  unit_face_value?: number | null;
  description?: string | null;
  is_active: boolean;
  sort_order?: number;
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
  user?: {
    id: number;
    name?: string | null;
    phone?: string | null;
  } | null;
  plan?: { name?: string | null } | null;
}

export interface PassesSummaryDto {
  active_count?: number;
  active_total_remaining_quota?: number;
  expiring_30d_count?: number;
  expired_count?: number;
}

export interface PassesOverviewResponse {
  passes?: UserPassOverviewRowDto[];
  items?: UserPassOverviewRowDto[];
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
  expiring_days?: number;
  q?: string;
}): Promise<PassesOverviewResponse> {
  const res = await api.get<PassesOverviewResponse>('/passes/admin/all', { params });
  return res.data;
}

export async function getCouponMemberDetails(userId: number): Promise<Record<string, unknown>> {
  const res = await api.get<Record<string, unknown>>(`/users/${userId}`);
  return res.data;
}
