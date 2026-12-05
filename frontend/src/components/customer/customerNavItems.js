import { Calendar, ShoppingBag, User } from 'lucide-react';

export const CUSTOMER_NAV_ITEMS = [
  { key: 'booking', to: '/booking', label: '預約', icon: Calendar, requiresShop: false },
  { key: 'shop', to: '/shop', label: '商城', icon: ShoppingBag, requiresShop: true },
  { key: 'history', to: '/history', label: '我的', icon: User, requiresShop: false }
];

export function getCustomerNavItems(shopEnabled = true) {
  return CUSTOMER_NAV_ITEMS.filter((item) => shopEnabled || !item.requiresShop);
}

export function isCustomerNavActive(itemKey, pathname = '') {
  if (itemKey === 'booking') return pathname.startsWith('/booking');
  if (itemKey === 'shop') return pathname.startsWith('/shop') || pathname.startsWith('/preorder');
  if (itemKey === 'history') return pathname.startsWith('/history');
  return false;
}
