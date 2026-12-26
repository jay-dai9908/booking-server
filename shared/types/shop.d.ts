// shared/types/shop.d.ts
// 商城商品、預購訂單 (含 verified_unpaid)、收款設定與一次性帳號池型別契約

import type { IsoDateString } from './api.js';

export type ProductVisibilityStatus = 'ACTIVE' | 'SOLD_OUT' | 'HIDDEN';
export type ProductCategory = 'bundle' | 'beads' | 'tools' | 'boards' | 'cloth' | string;
export type TierDiscountMode = 'combined' | 'per_color';

export type ShopPaymentStatus =
  | 'pending_payment'
  | 'reported_pending_verify'
  | 'verified_unpaid'
  | 'deposit_verified'
  | 'fully_paid'
  | 'refunded';

export type ShopOrderStatus =
  | 'preorder_placed'
  | 'preparing'
  | 'arrived'
  | 'picked_up'
  | 'cancelled';

export type ShopDeliveryMethod = 'store_pickup' | 'shipping';
export type PaymentMethodType = 'POOL_ACCOUNT' | 'MULTI_BANK' | 'EWALLET' | 'ONSITE' | 'SELF_CASH';
export type AccountPoolStatus = 'AVAILABLE' | 'ASSIGNED' | 'USED' | 'VOID';

export interface ProductTierPrice {
  qty: number;
  price: number;
}

export interface ShopProduct {
  id: number;
  code: string;
  name: string;
  category: ProductCategory;
  description: string | null;
  image_url: string | null;
  images_json: string[] | null;
  price: number;
  is_preorder: boolean;
  deposit_amount: number;
  estimated_arrival_text: string | null;
  allow_wish_input: boolean;
  wish_input_placeholder: string | null;
  bonus_pass_plan_code: string | null;
  tier_pricing: ProductTierPrice[] | null;
  tier_discount_mode: TierDiscountMode;
  visibility_status: ProductVisibilityStatus;
  sort_order: number;
  created_at?: IsoDateString;
  updated_at?: IsoDateString;
}

export interface ShopOrderItem {
  id: number;
  order_id: number;
  product_id: number | null;
  product_code_snapshot: string;
  product_name_snapshot: string;
  price_snapshot: number;
  quantity: number;
  subtotal: number;
  customization_note: string | null;
}

export interface ShopOrderUserSummary {
  id: number;
  name: string | null;
  phone: string | null;
  line_display_name?: string | null;
}

export interface ShopOrder {
  id: number;
  order_ref: string;
  user_id: number;
  total_amount: number;
  shipping_fee: number;
  deposit_required: number;
  paid_amount: number;
  paid_before_payments?: number | null;
  balance_amount: number;
  payment_method_code: string;
  selected_bank_info: string | null;
  assigned_pool_account: string | null;
  assigned_pool_url: string | null;
  remittance_last5: string | null;
  remittance_reported_at: IsoDateString | null;
  payment_deadline: IsoDateString | null;
  auto_expire: boolean;
  is_overdue?: boolean;
  has_held_pool_account?: boolean;
  payment_status: ShopPaymentStatus;
  order_status: ShopOrderStatus;
  delivery_method: ShopDeliveryMethod;
  shipping_info_json: Record<string, unknown> | null;
  estimated_arrival: string | null;
  wish_note: string | null;
  wish_reply: string | null;
  customer_note: string | null;
  admin_note: string | null;
  arrived_notified_at: IsoDateString | null;
  picked_up_at: IsoDateString | null;
  created_at: IsoDateString;
  updated_at: IsoDateString;
  items: ShopOrderItem[];
  user?: ShopOrderUserSummary;
}

export interface PaymentMethodBankAccount {
  bank_code?: string;
  bank_name?: string;
  account_number?: string;
  account?: string;
  account_name?: string;
  label?: string;
  url?: string;
}

export interface PaymentMethodConfigItem {
  id: number;
  code: string;
  name: string;
  method_type: PaymentMethodType;
  is_enabled: boolean;
  enabled_for_shop: boolean;
  enabled_for_self_service: boolean;
  display_instructions: string | null;
  bank_accounts_json: PaymentMethodBankAccount[] | string | null;
  require_last5: boolean;
  show_line_verify_btn: boolean;
  sort_order: number;
}

export interface OneTimeAccountPoolItem {
  id: number;
  payment_method_code: string;
  bank_code: string;
  bank_name: string;
  account_number: string;
  payment_url: string | null;
  note: string | null;
  status: AccountPoolStatus;
  assigned_order_ref: string | null;
  assigned_user_id: number | null;
  assigned_at: IsoDateString | null;
  verified_at: IsoDateString | null;
  created_at: IsoDateString;
}

export interface ShopBeadColorItem {
  code: string;
  series: string;
  hex: string;
  name?: string;
  effect?: string;
  subHex?: string;
  gradient?: string | null;
  is_available?: boolean;
}

export interface PublicPaymentMethodsResponse {
  payment_methods: PaymentMethodConfigItem[];
  pool_available_counts: Record<string, number>;
  ctbc_pool_available_count: number;
  deposit_deadline_days: number;
  official_line_url: string | null;
  line_button_url: string | null;
  enable_shipping: boolean;
  shipping_fee: number;
  default_arrival_note: string;
  bead_colors_json: Array<ShopBeadColorItem | Record<string, unknown>>;
}

export interface CreateShopOrderItemInput {
  product_id: number;
  quantity: number;
  customization_note?: string | null;
  color_breakdown?: Record<string, number> | null;
}

export interface CreateShopOrderRequest {
  items: CreateShopOrderItemInput[];
  payment_method_code: string;
  selected_bank_info?: string | null;
  delivery_method?: ShopDeliveryMethod;
  shipping_info?: Record<string, unknown> | null;
  wish_note?: string | null;
  customer_note?: string | null;
  remittance_last5?: string | null;
}

export interface VerifyShopOrderPaymentRequest {
  action?: 'verify_deposit' | 'verify_full' | 'mark_unpaid' | string;
  verified_amount?: number;
  amount?: number;
  method?: string;
  cash_received?: number;
  client_batch_id?: string;
  is_full_payment?: boolean;
  send_line_notification?: boolean;
  no_payment_found?: boolean;
  note?: string;
  admin_note?: string | null;
}

export interface CollectShopOrderBalanceRequest {
  amount?: number;
  method: string;
  cash_received?: number | null;
  note?: string | null;
  client_batch_id?: string;
}

export interface CancelShopOrderRequest {
  reason?: string;
  refund_amount?: number;
  refund_method?: string;
  release_pool_account?: boolean;
}

export interface AdminUpdateShopOrderRequest {
  order_status?: ShopOrderStatus;
  estimated_arrival?: string | null;
  wish_reply?: string | null;
  admin_note?: string | null;
}

export interface AdminAccountPoolResponse {
  pool: OneTimeAccountPoolItem[];
  summary: {
    total?: number;
    available?: number;
    assigned?: number;
    used?: number;
    void?: number;
  };
}

export interface AdminShopOrdersResponse {
  orders: ShopOrder[];
  totalCount?: number;
  page?: number;
  totalPages?: number;
  summary?: Record<string, unknown>;
}

export interface BatchImportAccountPoolRequest {
  text_lines: string;
  payment_method_code?: string;
  bank_code?: string;
  note?: string | null;
}

export interface UpdateShopGlobalSettingsRequest {
  shop_enabled?: boolean;
  show_shop_button?: boolean;
  shop_deposit_deadline_days?: number | string;
  shop_default_arrival_note?: string | null;
  shop_enable_shipping?: boolean;
  shop_shipping_fee?: number | string;
  official_line_url?: string | null;
  bead_colors_json?: Array<ShopBeadColorItem | Record<string, unknown>>;
}
