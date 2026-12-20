export const ADMIN_ROUTES = [
  { to: '/admin/seating', perm: 'seating' },
  { to: '/admin/seat-layout', perm: 'seating' },
  { to: '/admin/reservations', perm: 'reservations' },
  { to: '/admin/self-works', perm: 'reservations', fallbackPerms: ['seating', 'settings'] },
  { to: '/admin/shop', perm: 'shop', fallbackPerm: 'reservations' },
  { to: '/admin/print-station', perm: 'reservations', fallbackPerm: 'settings' },
  { to: '/admin/members', perm: 'members' },
  { to: '/admin/line', perm: 'settings', fallbackPerms: ['members', 'reservations'] },
  { to: '/admin/coupons', perm: 'coupons', fallbackPerm: 'accounting' },
  { to: '/admin/sessions', perm: 'sessions' },
  { to: '/admin/equipment', perm: 'equipment', fallbackPerm: 'sessions' },
  { to: '/admin/weekly', perm: 'weekly' },
  { to: '/admin/accounting', perm: 'accounting' },
  { to: '/admin/kiosk', perm: 'settings' },
  { to: '/admin/display', perm: 'settings' },
  { to: '/admin/settings', perm: 'settings', fallbackPerm: 'sessions' },
  { to: '/admin/staff', perm: 'staff', superAdminOnly: true }
];

/**
 * Shared route-level permission check used by AdminLayout guard and login landing resolver.
 */
export function canAccessAdminRoute(adminInfo, route) {
  if (!adminInfo || !route) return false;
  const userPerms = Array.isArray(adminInfo.permissions) ? adminInfo.permissions : [];
  const isSuper = Boolean(adminInfo.isSuperAdmin || adminInfo.is_super_admin || userPerms.includes('all'));
  if (isSuper) return true;
  if (route.superAdminOnly) return false;

  if (route.perm && userPerms.includes(route.perm)) return true;
  if (route.fallbackPerm && userPerms.includes(route.fallbackPerm)) return true;
  if (Array.isArray(route.fallbackPerms) && route.fallbackPerms.some((p) => userPerms.includes(p))) {
    return true;
  }
  return false;
}

/**
 * Resolve the default landing route after admin login based on account permissions.
 * SuperAdmin and staff with `seating` permission land on `/admin/seating` directly.
 */
export function resolveAdminLandingPath(adminInfo) {
  const userPerms = Array.isArray(adminInfo?.permissions) ? adminInfo.permissions : [];
  const isSuper = Boolean(adminInfo?.isSuperAdmin || adminInfo?.is_super_admin || userPerms.includes('all'));
  if (isSuper) return '/admin/seating';

  const match = ADMIN_ROUTES.find((item) => canAccessAdminRoute(adminInfo, item));
  return match ? match.to : '/admin/seating';
}
