import type { AxiosError } from 'axios';
import type { PaymentMethodBankAccount, ShopProduct, TierDiscountMode } from '@shared/types/shop.js';
import type { BeadColorEntry } from '../../../utils/mardBeadColors';

export type ShopAdminTabKey = 'orders' | 'payments' | 'products' | 'bead_colors';

export type ToastType = 'info' | 'success' | 'error';

export interface ToastState {
  message: string;
  type: ToastType;
}

export type ShowToastFn = (message: string, type?: ToastType) => void;

export interface ConfirmDialogState {
  title: string;
  message: string;
  confirmText?: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
}

export interface StorePaymentOption {
  key: string;
  label: string;
}

export interface ShopSettingsForm {
  show_shop_button: boolean;
  shop_deposit_deadline_days: number | string;
  shop_default_arrival_note: string;
  shop_enable_shipping: boolean;
  shop_shipping_fee: number | string;
  official_line_url: string;
  bead_colors_json: BeadColorEntry[];
}

export const DEFAULT_SHOP_SETTINGS: ShopSettingsForm = {
  show_shop_button: true,
  shop_deposit_deadline_days: 2,
  shop_default_arrival_note: '',
  shop_enable_shipping: false,
  shop_shipping_fee: 60,
  official_line_url: 'https://lin.ee/vsZhRW5',
  bead_colors_json: []
};

export interface PaymentMethodEditDraft {
  display_instructions?: string | null;
  enabled_for_shop?: boolean;
  enabled_for_self_service?: boolean;
  bank_name?: string;
  bank_code?: string;
  bank_account_number?: string;
  bank_account_name?: string;
}

export interface ProductEditDraft {
  id?: number;
  code?: string;
  name?: string;
  category?: string;
  description?: string | null;
  image_url?: string | null;
  images_json?: string[];
  price?: number | string;
  deposit_amount?: number | string;
  estimated_arrival_text?: string | null;
  allow_wish_input?: boolean;
  tier_pricing?: ShopProduct['tier_pricing'];
  tier_discount_mode?: TierDiscountMode;
}

export interface ColorEditDraft extends BeadColorEntry {
  isNew?: boolean;
}

export interface PickingProductTotal {
  code: string;
  name: string;
  qty: number;
  ordersCount: number;
}

export interface PickingUnparsedNote {
  order_ref: string;
  customer: string;
  qty: number;
  note: string;
}

export interface PickingSummary {
  targetOrders: Array<{ id: number }>;
  products: PickingProductTotal[];
  beadColors: Array<[string, number]>;
  totalBeadBags: number;
  unparsedNotes: PickingUnparsedNote[];
}

export function genShopBatchId(prefix: string): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getShopErrorMessage(err: unknown): string {
  const axiosErr = err as AxiosError<{ error?: string }> | null | undefined;
  if (axiosErr?.response?.data?.error) return axiosErr.response.data.error;
  if (err instanceof Error) return err.message;
  return String(err);
}

export function parseBankAccounts(raw: PaymentMethodBankAccount[] | string | null | undefined): PaymentMethodBankAccount[] {
  if (Array.isArray(raw)) return raw;
  return [];
}

export function compressImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1000;
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/webp', 0.82);
        resolve(dataUrl);
      };
      img.onerror = reject;
      img.src = String(ev.target?.result || '');
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
