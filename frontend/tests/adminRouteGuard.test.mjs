import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN_ROUTES,
  canAccessAdminRoute,
  resolveAdminLandingPath
} from '../src/utils/admin/adminLanding.js';

function findRoute(path) {
  const found = ADMIN_ROUTES.find((r) => r.to === path);
  assert.ok(found, `Route ${path} must exist in ADMIN_ROUTES`);
  return found;
}

test('ADMIN_ROUTES includes /admin/line and /admin/self-works with expected fallbackPerms', () => {
  const lineRoute = findRoute('/admin/line');
  const selfWorksRoute = findRoute('/admin/self-works');

  assert.equal(lineRoute.perm, 'settings');
  assert.deepEqual(lineRoute.fallbackPerms, ['members', 'reservations']);
  assert.equal(selfWorksRoute.perm, 'reservations');
  assert.deepEqual(selfWorksRoute.fallbackPerms, ['seating', 'settings']);
});

test('canAccessAdminRoute enforces super_admin, all, perm, fallbackPerm, fallbackPerms, and denials', () => {
  const lineRoute = findRoute('/admin/line');
  const selfWorksRoute = findRoute('/admin/self-works');
  const staffRoute = findRoute('/admin/staff');

  // Null / empty
  assert.equal(canAccessAdminRoute(null, lineRoute), false);
  assert.equal(canAccessAdminRoute({ permissions: [] }, lineRoute), false);
  assert.equal(canAccessAdminRoute({ permissions: [] }, selfWorksRoute), false);

  // super_admin flag
  const superAdmin = { isSuperAdmin: true, permissions: [] };
  assert.equal(canAccessAdminRoute(superAdmin, lineRoute), true);
  assert.equal(canAccessAdminRoute(superAdmin, selfWorksRoute), true);
  assert.equal(canAccessAdminRoute(superAdmin, staffRoute), true);

  // permissions: ['all']
  const allPerms = { isSuperAdmin: false, permissions: ['all'] };
  assert.equal(canAccessAdminRoute(allPerms, lineRoute), true);
  assert.equal(canAccessAdminRoute(allPerms, selfWorksRoute), true);
  assert.equal(canAccessAdminRoute(allPerms, staffRoute), true);

  // Regular staff permissions
  const membersOnly = { isSuperAdmin: false, permissions: ['members'] };
  assert.equal(canAccessAdminRoute(membersOnly, lineRoute), true);
  assert.equal(canAccessAdminRoute(membersOnly, selfWorksRoute), false);
  assert.equal(canAccessAdminRoute(membersOnly, staffRoute), false);

  const seatingOnly = { isSuperAdmin: false, permissions: ['seating'] };
  assert.equal(canAccessAdminRoute(seatingOnly, selfWorksRoute), true);
  assert.equal(canAccessAdminRoute(seatingOnly, lineRoute), false);

  const reservationsOnly = { isSuperAdmin: false, permissions: ['reservations'] };
  assert.equal(canAccessAdminRoute(reservationsOnly, lineRoute), true);
  assert.equal(canAccessAdminRoute(reservationsOnly, selfWorksRoute), true);

  const settingsOnly = { isSuperAdmin: false, permissions: ['settings'] };
  assert.equal(canAccessAdminRoute(settingsOnly, lineRoute), true);
  assert.equal(canAccessAdminRoute(settingsOnly, selfWorksRoute), true);

  const couponsOnly = { isSuperAdmin: false, permissions: ['coupons'] };
  assert.equal(canAccessAdminRoute(couponsOnly, lineRoute), false);
  assert.equal(canAccessAdminRoute(couponsOnly, selfWorksRoute), false);

  // Landing path resolution
  assert.equal(resolveAdminLandingPath(superAdmin), '/admin/seating');
  assert.equal(resolveAdminLandingPath(allPerms), '/admin/seating');
  assert.equal(resolveAdminLandingPath(membersOnly), '/admin/members');
  assert.equal(resolveAdminLandingPath(seatingOnly), '/admin/seating');
});
