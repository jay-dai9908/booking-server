import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  ORDER_PROGRESS_STEPS,
  getOrderStatusInfo,
  resolveNonCancellableNotice,
} from '../src/utils/customer/orderStatus.js';
import { resolveAdminLandingPath } from '../src/utils/admin/adminLanding.js';
import { getCustomerNavItems, isCustomerNavActive } from '../src/components/customer/customerNavItems.js';

describe('R55-1: orderStatus 5-step progress & self-service notices', () => {
  test('ORDER_PROGRESS_STEPS has 5 canonical steps ending in 已取貨', () => {
    assert.deepEqual(ORDER_PROGRESS_STEPS, ['已下單', '付訂金', '備貨中', '已到貨', '已取貨']);
  });

  test('maps shop order payment and pickup states to exact 0-indexed steps', () => {
    assert.equal(getOrderStatusInfo({ order_status: 'active', payment_status: 'pending_payment' }).step, 1);
    assert.equal(getOrderStatusInfo({ order_status: 'active', payment_status: 'reported_pending_verify' }).step, 1);
    assert.equal(getOrderStatusInfo({ order_status: 'active', payment_status: 'verified_unpaid' }).step, 1);
    assert.equal(getOrderStatusInfo({ order_status: 'active', payment_status: 'deposit_verified' }).step, 2);
    assert.equal(getOrderStatusInfo({ order_status: 'arrived', payment_status: 'deposit_verified' }).step, 3);
    assert.equal(getOrderStatusInfo({ order_status: 'picked_up', payment_status: 'fully_paid' }).step, 'all');
  });

  test('resolves accurate non-cancellable notice for self-service prepay states', () => {
    assert.equal(
      resolveNonCancellableNotice(
        { status: 'confirmed', is_self_service: true, prepay: { status: 'reported_pending_verify' } },
        { canCancel: false, isDetailEnded: false }
      ),
      '已回報匯款待對帳，如需取消或異動請洽門市'
    );
    assert.equal(
      resolveNonCancellableNotice(
        { status: 'confirmed', is_self_service: true, prepay: { status: 'mismatch' } },
        { canCancel: false, isDetailEnded: false }
      ),
      '匯款對帳異常，如需修改或取消請洽門市'
    );
    assert.equal(
      resolveNonCancellableNotice(
        { status: 'confirmed', is_self_service: true, prepay: { status: 'verified', amount_due: 500 } },
        { canCancel: false, isDetailEnded: false }
      ),
      '已付款的預約請洽門市取消'
    );
    assert.equal(
      resolveNonCancellableNotice(
        { status: 'confirmed', attendance: 'pending', is_self_service: false, is_paid: false },
        { canCancel: false, isDetailEnded: false }
      ),
      '預約已開始，如需協助請洽門市'
    );
  });
});

describe('R55-4: resolveAdminLandingPath permission routing', () => {
  test('superadmin and seating staff land on /admin/seating', () => {
    assert.equal(resolveAdminLandingPath({ isSuperAdmin: true, permissions: [] }), '/admin/seating');
    assert.equal(resolveAdminLandingPath({ isSuperAdmin: false, permissions: ['all'] }), '/admin/seating');
    assert.equal(resolveAdminLandingPath({ isSuperAdmin: false, permissions: ['seating', 'sessions'] }), '/admin/seating');
  });

  test('staff without seating permission lands on first accessible route', () => {
    assert.equal(resolveAdminLandingPath({ isSuperAdmin: false, permissions: ['sessions'] }), '/admin/sessions');
    assert.equal(resolveAdminLandingPath({ isSuperAdmin: false, permissions: ['accounting'] }), '/admin/coupons');
    assert.equal(resolveAdminLandingPath({ isSuperAdmin: false, permissions: ['members'] }), '/admin/members');
    assert.equal(resolveAdminLandingPath({ isSuperAdmin: false, permissions: [] }), '/admin/seating');
  });
});

describe('R56-1: customerNavItems filtering and active route matching', () => {
  test('filters shop route when shopEnabled is false', () => {
    assert.deepEqual(
      getCustomerNavItems(true).map((i) => i.key),
      ['booking', 'shop', 'history']
    );
    assert.deepEqual(
      getCustomerNavItems(false).map((i) => i.key),
      ['booking', 'history']
    );
  });

  test('matches active nav items accurately', () => {
    assert.equal(isCustomerNavActive('booking', '/booking'), true);
    assert.equal(isCustomerNavActive('shop', '/preorder'), true);
    assert.equal(isCustomerNavActive('history', '/history'), true);
    assert.equal(isCustomerNavActive('booking', '/history'), false);
  });
});
