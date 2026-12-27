import {
  Clock,
  DollarSign,
  Percent,
  ShoppingBag,
  Sparkles,
  Users,
  type LucideIcon
} from 'lucide-react';
import type { AddonItemDto, PromoCodeDto } from '../../../api/coupons';

export type CouponsTabId = 'coupons' | 'addons' | 'plans' | 'all_passes';

export interface DiscountTypeConfigItem {
  label: string;
  shortLabel: string;
  unit: string;
  icon: LucideIcon;
  color: string;
}

export const DISCOUNT_TYPE_CONFIG: Record<string, DiscountTypeConfigItem> = {
  fixed_order: {
    label: '整單折抵固定金額 ($)',
    shortLabel: '整單折抵',
    unit: 'NT$',
    icon: DollarSign,
    color: 'text-amber-800 bg-amber-50 border-amber-200'
  },
  fixed_per_pax: {
    label: '依人數每人折抵 ($)',
    shortLabel: '每人折抵',
    unit: 'NT$/人',
    icon: Users,
    color: 'text-[#8B5B43] bg-[#FAF7F2] border-[#E8DEC8]'
  },
  percentage: {
    label: '百分比折抵 (打幾折 / 折 %)',
    shortLabel: '折數優惠',
    unit: '折 / %',
    icon: Percent,
    color: 'text-rose-700 bg-rose-50 border-rose-200'
  },
  free_hours: {
    label: '贈送免費時數 (小時)',
    shortLabel: '贈送時數',
    unit: '小時',
    icon: Clock,
    color: 'text-emerald-700 bg-emerald-50 border-emerald-200'
  }
};

export interface ChannelConfigItem {
  label: string;
  short: string;
  color: string;
}

export const CHANNEL_CONFIG: Record<string, ChannelConfigItem> = {
  all: { label: '全通路通用 (線上+櫃檯)', short: '全通路', color: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  online: { label: '僅限顧客線上預約', short: '線上專用', color: 'bg-sg-brown-soft text-sg-brown border-sg-line' },
  pos: { label: '僅限現場 POS 櫃檯', short: '現場櫃檯', color: 'bg-amber-50 text-amber-900 border-amber-200' }
};

export interface AddonCategoryConfigItem {
  label: string;
  icon: LucideIcon;
  color: string;
}

export const ADDON_CATEGORIES: Record<string, AddonCategoryConfigItem> = {
  charm: { label: '吊飾配件', icon: Sparkles, color: 'text-amber-800 bg-amber-50 border-amber-200' },
  service: { label: '專人服務', icon: Clock, color: 'text-[#8B5B43] bg-[#FAF7F2] border-[#E8DEC8]' },
  other: { label: '其他周邊', icon: ShoppingBag, color: 'text-stone-700 bg-stone-50 border-stone-200' }
};

export interface PromoFormState {
  code: string;
  name: string;
  description: string;
  discount_type: string;
  discount_value: number | string;
  percent_mode: 'zhe' | 'pct' | string;
  percent_input: string;
  max_discount_amount: number | string;
  channel: string;
  target_scope: string;
  day_type_limit: string;
  mode_limit: string;
  min_pax: number | string;
  min_hours: number | string;
  min_amount: number | string;
  max_uses: number | string;
  max_uses_per_user: number | string;
  start_date: string;
  end_date: string;
  is_pos_quick_select: boolean;
  is_active: boolean;
}

export interface AddonFormState {
  name: string;
  price: number | string;
  category: string;
  sort_order: number | string;
  is_active: boolean;
}

export interface PlanFormState {
  name: string;
  pass_type: string;
  price: number | string;
  original_value: number | string;
  total_quota: number | string;
  unit_name: string;
  description: string;
  max_hours_per_day: number | string;
  max_days_per_week: number | string;
  max_hours_per_week: number | string;
  valid_days: number | string;
  day_restriction: string;
  is_active: boolean;
  checkout_effect: string;
  checkout_scope: string;
  checkout_value: number | string;
}

export type DeletingCouponItem =
  | { type: 'promo'; item: PromoCodeDto }
  | { type: 'addon'; item: AddonItemDto };

export function extractCouponsApiError(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'response' in err && err.response && typeof err.response === 'object') {
    const resp = err.response;
    if ('data' in resp && resp.data && typeof resp.data === 'object' && 'error' in resp.data && typeof resp.data.error === 'string') {
      return resp.data.error;
    }
  }
  return fallback;
}
