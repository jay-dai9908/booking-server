import api from './axios';
import type { MessageResponse } from '@shared/types/api.js';
import type {
  AccountPoolStatus,
  AdminAccountPoolResponse,
  AdminShopOrdersResponse,
  AdminUpdateShopOrderRequest,
  BatchImportAccountPoolRequest,
  CancelShopOrderRequest,
  CollectShopOrderBalanceRequest,
  CreateShopOrderRequest,
  OneTimeAccountPoolItem,
  PaymentMethodConfigItem,
  PublicPaymentMethodsResponse,
  ShopOrder,
  ShopProduct,
  UpdateShopGlobalSettingsRequest,
  VerifyShopOrderPaymentRequest
} from '@shared/types/shop.js';

export async function getPublicShopProducts(): Promise<ShopProduct[]> {
  const res = await api.get<ShopProduct[]>('/shop/products');
  return res.data;
}

export async function getPublicShopPaymentMethods(): Promise<PublicPaymentMethodsResponse> {
  const res = await api.get<PublicPaymentMethodsResponse>('/shop/payment-methods');
  return res.data;
}

export async function createShopOrder(
  payload: CreateShopOrderRequest
): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>('/shop/orders', payload);
  return res.data;
}

export async function updateMyShopOrderRemittance(
  orderId: number | string,
  payload: { remittance_last5: string }
): Promise<Record<string, unknown>> {
  const res = await api.patch<Record<string, unknown>>(
    `/shop/orders/${encodeURIComponent(String(orderId))}/remittance`,
    payload
  );
  return res.data;
}

export async function getMyShopOrders(): Promise<ShopOrder[]> {
  const res = await api.get<ShopOrder[]>('/shop/my-orders');
  return res.data;
}

export async function getAdminShopOrders(
  params?: Record<string, string | number | boolean | undefined>
): Promise<AdminShopOrdersResponse> {
  const res = await api.get<AdminShopOrdersResponse>(
    '/shop/admin/orders',
    params ? { params } : undefined
  );
  return res.data;
}

export async function verifyAdminShopOrderPayment(
  orderId: number | string,
  payload: VerifyShopOrderPaymentRequest
): Promise<MessageResponse & Record<string, unknown>> {
  const res = await api.patch<MessageResponse & Record<string, unknown>>(
    `/shop/admin/orders/${encodeURIComponent(String(orderId))}/verify-payment`,
    payload
  );
  return res.data;
}

export async function collectAdminShopOrderBalance(
  orderId: number | string,
  payload: CollectShopOrderBalanceRequest
): Promise<MessageResponse & Record<string, unknown>> {
  const res = await api.post<MessageResponse & Record<string, unknown>>(
    `/shop/admin/orders/${encodeURIComponent(String(orderId))}/collect`,
    payload
  );
  return res.data;
}

export async function releaseAdminShopOrderPoolAccount(
  orderId: number | string,
  payload?: { reason?: string; note?: string }
): Promise<MessageResponse & Record<string, unknown>> {
  const res = await api.post<MessageResponse & Record<string, unknown>>(
    `/shop/admin/orders/${encodeURIComponent(String(orderId))}/release-account`,
    payload || {}
  );
  return res.data;
}

export async function cancelAdminShopOrder(
  orderId: number | string,
  payload?: CancelShopOrderRequest
): Promise<MessageResponse & Record<string, unknown>> {
  const res = await api.post<MessageResponse & Record<string, unknown>>(
    `/shop/admin/orders/${encodeURIComponent(String(orderId))}/cancel`,
    payload || {}
  );
  return res.data;
}

export async function adminUpdateShopOrderRemittance(
  orderId: number | string,
  payload: { remittance_last5: string }
): Promise<MessageResponse & Record<string, unknown>> {
  const res = await api.patch<MessageResponse & Record<string, unknown>>(
    `/shop/admin/orders/${encodeURIComponent(String(orderId))}/remittance`,
    payload
  );
  return res.data;
}

export async function updateAdminShopOrder(
  orderId: number | string,
  payload: AdminUpdateShopOrderRequest
): Promise<MessageResponse & Record<string, unknown>> {
  const res = await api.patch<MessageResponse & Record<string, unknown>>(
    `/shop/admin/orders/${encodeURIComponent(String(orderId))}`,
    payload
  );
  return res.data;
}

export async function notifyAdminShopOrderArrival(payload: {
  order_ids: number[];
}): Promise<MessageResponse & Record<string, unknown>> {
  const res = await api.post<MessageResponse & Record<string, unknown>>(
    '/shop/admin/orders/notify-arrival',
    payload
  );
  return res.data;
}

export async function getAdminAccountPool(): Promise<AdminAccountPoolResponse> {
  const res = await api.get<AdminAccountPoolResponse>('/shop/admin/account-pool');
  return res.data;
}

export async function batchImportAccountPool(
  payload: BatchImportAccountPoolRequest
): Promise<MessageResponse & { addedCount: number; skippedCount: number; invalid_url_lines: number[] }> {
  const res = await api.post<
    MessageResponse & { addedCount: number; skippedCount: number; invalid_url_lines: number[] }
  >('/shop/admin/account-pool/batch', payload);
  return res.data;
}

export async function updateAdminAccountPoolItem(
  id: number | string,
  payload: { status?: AccountPoolStatus; note?: string | null; payment_url?: string | null }
): Promise<MessageResponse & { item: OneTimeAccountPoolItem }> {
  const res = await api.patch<MessageResponse & { item: OneTimeAccountPoolItem }>(
    `/shop/admin/account-pool/${encodeURIComponent(String(id))}`,
    payload
  );
  return res.data;
}

export async function getAdminPaymentMethods(): Promise<{
  payment_methods: PaymentMethodConfigItem[];
  settings: Record<string, unknown>;
}> {
  const res = await api.get<{
    payment_methods: PaymentMethodConfigItem[];
    settings: Record<string, unknown>;
  }>('/shop/admin/payment-methods');
  return res.data;
}

export async function updateAdminPaymentMethod(
  id: number | string,
  payload: Partial<PaymentMethodConfigItem>
): Promise<MessageResponse & { method: PaymentMethodConfigItem }> {
  const res = await api.put<MessageResponse & { method: PaymentMethodConfigItem }>(
    `/shop/admin/payment-methods/${encodeURIComponent(String(id))}`,
    payload
  );
  return res.data;
}

export async function updateAdminShopGlobalSettings(
  payload: UpdateShopGlobalSettingsRequest
): Promise<MessageResponse & { setting: Record<string, unknown> }> {
  const res = await api.post<MessageResponse & { setting: Record<string, unknown> }>(
    '/shop/admin/settings',
    payload
  );
  return res.data;
}

export async function getAdminShopProducts(): Promise<ShopProduct[]> {
  const res = await api.get<ShopProduct[]>('/shop/admin/products');
  return res.data;
}

export async function createAdminShopProduct(
  payload: Partial<ShopProduct>
): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>('/shop/admin/products', payload);
  return res.data;
}

export async function updateAdminShopProduct(
  id: number | string,
  payload: Partial<ShopProduct>
): Promise<Record<string, unknown>> {
  const res = await api.put<Record<string, unknown>>(
    `/shop/admin/products/${encodeURIComponent(String(id))}`,
    payload
  );
  return res.data;
}

export interface GlobalPaymentMethodEntry {
  key?: string;
  code?: string;
  label?: string;
  name?: string;
  enabled?: boolean;
}

export async function getShopGlobalPaymentMethods(): Promise<GlobalPaymentMethodEntry[]> {
  const res = await api.get<{ payment_methods_json?: GlobalPaymentMethodEntry[] }>('/global-settings');
  return Array.isArray(res.data?.payment_methods_json) ? res.data.payment_methods_json : [];
}
