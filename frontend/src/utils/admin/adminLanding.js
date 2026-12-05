const ADMIN_LANDING_ROUTES = [
  { to: '/admin/seating', perm: 'seating' },
  { to: '/admin/seat-layout', perm: 'seating' },
  { to: '/admin/reservations', perm: 'reservations' },
  { to: '/admin/shop', perm: 'shop', fallbackPerm: 'reservations' },
  { to: '/admin/print-station', perm: 'reservations', fallbackPerm: 'settings' },
  { to: '/admin/members', perm: 'members' },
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
 * Resolve the default landing route after admin login based on account permissions.
 * SuperAdmin and staff with `seating` permission land on `/admin/seating` directly.
 */
export function resolveAdminLandingPath(adminInfo) {
  const userPerms = Array.isArray(adminInfo?.permissions) ? adminInfo.permissions : [];
  const isSuper = Boolean(adminInfo?.isSuperAdmin || userPerms.includes('all'));
  if (isSuper) return '/admin/seating';

  const match = ADMIN_LANDING_ROUTES.find((item) => {
    if (item.superAdminOnly) return false;
    return userPerms.includes(item.perm) || (item.fallbackPerm && userPerms.includes(item.fallbackPerm));
  });
  return match ? match.to : '/admin/seating';
}
