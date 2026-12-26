import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import cookieParser from 'cookie-parser';
import prisma from '../../src/prismaClient.js';
import { generateToken } from '../../src/middlewares/authMiddleware.js';
import authRoutes from '../../src/routes/auth.js';
import reservationRoutes from '../../src/routes/reservations.js';
import shopRoutes from '../../src/routes/shop.js';
import userRoutes from '../../src/routes/users.js';
import { resetReservationCreateLimiter } from '../../src/middlewares/rateLimiter.js';
import { ensureDatabaseSchema } from '../../src/db/ensureSchema.js';
import { ensureTestPublishedLayout, cleanupTestPublishedLayout } from '../../test/helpers/seedTestLayout.js';
import { dateOnly, toTaipeiDateString } from '../../../shared/time.js';

function startLocalApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/auth', authRoutes);
  app.use('/api/reservations', reservationRoutes);
  app.use('/api/shop', shopRoutes);
  app.use('/api/users', userRoutes);

  const server = http.createServer(app);
  return new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', (err) => {
      if (err) return reject(err);
      resolve({
        baseUrl: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise((r) => server.close(r))
      });
    });
  });
}

test('Round 58: User.is_staff_account exemptions, physical/promo guards, merge inheritance, and management APIs', async (t) => {
  const ts = Date.now();
  const suffix = String(ts).slice(-6);
  const normalDateStr = toTaipeiDateString(new Date(Date.now() + 20 * 86400000));
  const selfDateStr = toTaipeiDateString(new Date(Date.now() + 21 * 86400000));
  const normalDate = dateOnly(normalDateStr);
  const selfDate = dateOnly(selfDateStr);
  const poolMethodCode = `r58_pool_${suffix}`;
  const acct1 = `998581${suffix}`;
  const acct2 = `998582${suffix}`;
  const acct3 = `998583${suffix}`;
  const acct4 = `998584${suffix}`;
  const createdPoolAccounts = [acct1, acct2, acct3, acct4];
  const promoCodeStr = `R58PROMO_${suffix}`;

  let srv = null;
  let createdLayoutId = null;
  let origGlobal = null;
  let origKiosk = null;
  let staffCustomer = null;
  let normalCustomer = null;
  let manualUser = null;
  let mergeLineUser = null;
  let mergedOldUser = null;
  let settingsAdmin = null;
  let membersAdmin = null;
  let resOnlyAdmin = null;
  let product = null;
  let promo = null;
  let bindReq = null;
  const createdSessionIds = [];
  const createdBookingRefs = [];
  const createdOrderRefs = [];

  t.after(async () => {
    if (srv) await srv.close().catch(() => {});
    if (promo?.id) {
      await prisma.promoRedemption.deleteMany({ where: { promo_id: promo.id } }).catch(() => {});
      await prisma.promoCode.delete({ where: { id: promo.id } }).catch(() => {});
    }
    const userIds = [staffCustomer?.id, normalCustomer?.id, manualUser?.id, mergeLineUser?.id, mergedOldUser?.id].filter(Boolean);
    const validRefs = createdBookingRefs.filter(Boolean);
    if (validRefs.length) {
      await prisma.bookingPrepay.deleteMany({ where: { booking_ref: { in: validRefs } } }).catch(() => {});
      await prisma.bookingEquipment.deleteMany({ where: { booking_ref: { in: validRefs } } }).catch(() => {});
      await prisma.bookingPerson.deleteMany({ where: { booking_ref: { in: validRefs } } }).catch(() => {});
      await prisma.reservation.deleteMany({ where: { booking_ref: { in: validRefs } } }).catch(() => {});
    }
    if (userIds.length) {
      const userResRefs = (await prisma.reservation.findMany({ where: { user_id: { in: userIds } }, select: { booking_ref: true } }).catch(() => [])).map((r) => r.booking_ref);
      const allRefs = Array.from(new Set([...validRefs, ...userResRefs])).filter(Boolean);
      if (allRefs.length) {
        await prisma.bookingPrepay.deleteMany({ where: { booking_ref: { in: allRefs } } }).catch(() => {});
        await prisma.bookingEquipment.deleteMany({ where: { booking_ref: { in: allRefs } } }).catch(() => {});
        await prisma.bookingPerson.deleteMany({ where: { booking_ref: { in: allRefs } } }).catch(() => {});
        await prisma.reservation.deleteMany({ where: { booking_ref: { in: allRefs } } }).catch(() => {});
      }
      await prisma.bookingPrepay.deleteMany({ where: { user_id: { in: userIds } } }).catch(() => {});
      const userOrders = await prisma.productOrder.findMany({ where: { user_id: { in: userIds } }, select: { id: true, order_ref: true } }).catch(() => []);
      const userOrderIds = userOrders.map((o) => o.id);
      if (userOrderIds.length) {
        await prisma.productOrderItem.deleteMany({ where: { product_order_id: { in: userOrderIds } } }).catch(() => {});
      }
      await prisma.productOrder.deleteMany({ where: { user_id: { in: userIds } } }).catch(() => {});
    }
    const validOrderRefs = createdOrderRefs.filter(Boolean);
    if (validOrderRefs.length) {
      await prisma.productOrder.deleteMany({ where: { order_ref: { in: validOrderRefs } } }).catch(() => {});
    }
    await prisma.oneTimeAccountPool.deleteMany({ where: { account_number: { in: createdPoolAccounts } } }).catch(() => {});
    await prisma.paymentMethodConfig.deleteMany({ where: { code: poolMethodCode } }).catch(() => {});
    if (product?.id) {
      await prisma.product.delete({ where: { id: product.id } }).catch(() => {});
    }
    if (bindReq?.id) {
      await prisma.memberBindRequest.delete({ where: { id: bindReq.id } }).catch(() => {});
    }
    if (createdSessionIds.length) {
      await prisma.session.deleteMany({ where: { id: { in: createdSessionIds } } }).catch(() => {});
    }
    await prisma.dailySetting.deleteMany({ where: { date: { in: [normalDate, selfDate] } } }).catch(() => {});
    if (userIds.length) {
      await prisma.userLoginLog.deleteMany({ where: { user_id: { in: userIds } } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: { in: userIds } } }).catch(() => {});
    }
    const adminIds = [settingsAdmin?.id, membersAdmin?.id, resOnlyAdmin?.id].filter(Boolean);
    if (adminIds.length) {
      await prisma.adminUser.deleteMany({ where: { id: { in: adminIds } } }).catch(() => {});
    }
    await cleanupTestPublishedLayout(prisma, createdLayoutId);
    if (origGlobal) {
      await prisma.globalSetting.update({
        where: { id: 1 },
        data: {
          max_pax_per_booking: origGlobal.max_pax_per_booking,
          max_active_bookings_per_user: origGlobal.max_active_bookings_per_user,
          require_line_login_every_time: origGlobal.require_line_login_every_time,
          shop_enabled: origGlobal.shop_enabled
        }
      }).catch(() => {});
    } else {
      await prisma.globalSetting.delete({ where: { id: 1 } }).catch(() => {});
    }
    if (origKiosk) {
      await prisma.kioskSetting.update({
        where: { id: 1 },
        data: { max_unpaid_self_bookings: origKiosk.max_unpaid_self_bookings }
      }).catch(() => {});
    } else {
      await prisma.kioskSetting.delete({ where: { id: 1 } }).catch(() => {});
    }
  });

  await ensureDatabaseSchema();
  resetReservationCreateLimiter();
  createdLayoutId = await ensureTestPublishedLayout(prisma);
  srv = await startLocalApp();

  origGlobal = await prisma.globalSetting.findUnique({ where: { id: 1 } });
  origKiosk = await prisma.kioskSetting.findUnique({ where: { id: 1 } });

  await prisma.globalSetting.upsert({
    where: { id: 1 },
    update: {
      max_pax_per_booking: 2,
      max_active_bookings_per_user: 1,
      require_line_login_every_time: false,
      shop_enabled: true
    },
    create: {
      id: 1,
      max_pax_per_booking: 2,
      max_active_bookings_per_user: 1,
      require_line_login_every_time: false,
      shop_enabled: true
    }
  });

  await prisma.kioskSetting.upsert({
    where: { id: 1 },
    update: { max_unpaid_self_bookings: 1 },
    create: {
      id: 1,
      early_minutes: 30,
      after_close_minutes: 60,
      prepay_deadline_hour: 12,
      max_unpaid_self_bookings: 1
    }
  });

  [staffCustomer, normalCustomer, manualUser, mergeLineUser, mergedOldUser] = await Promise.all([
    prisma.user.create({
      data: {
        name: 'R58員工客',
        phone: `0981${suffix}`,
        line_user_id: `r58_staff_${ts}`,
        line_display_name: 'R58StaffLine',
        is_blacklisted: true // Intentionally blacklisted first to test auto-clear & defence-in-depth
      }
    }),
    prisma.user.create({
      data: {
        name: 'R58一般客',
        phone: `0982${suffix}`,
        line_user_id: `r58_normal_${ts}`,
        line_display_name: 'R58NormalLine'
      }
    }),
    prisma.user.create({
      data: {
        name: 'R58代建未綁定',
        phone: `0983${suffix}`,
        line_user_id: `manual_r58_${ts}`,
        is_staff_account: true
      }
    }),
    prisma.user.create({
      data: {
        name: 'R58合併正式客',
        phone: `0983${suffix}`,
        line_user_id: `r58_merge_line_${ts}`,
        is_blacklisted: true,
        is_staff_account: false
      }
    }),
    prisma.user.create({
      data: {
        name: 'R58已合併舊客',
        phone: `0984${suffix}`,
        line_user_id: `r58_old_merged_${ts}`,
        merged_into_user_id: 1
      }
    })
  ]);

  [settingsAdmin, membersAdmin, resOnlyAdmin] = await Promise.all([
    prisma.adminUser.create({
      data: { name: `R58設定_${suffix}`, password: `P1_${suffix}`, permissions: ['settings'], is_active: true }
    }),
    prisma.adminUser.create({
      data: { name: `R58會員_${suffix}`, password: `P2_${suffix}`, permissions: ['members'], is_active: true }
    }),
    prisma.adminUser.create({
      data: { name: `R58預約_${suffix}`, password: `P3_${suffix}`, permissions: ['reservations'], is_active: true }
    })
  ]);

  const makeAdminHeaders = (admin) => ({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${generateToken({
      id: admin.id,
      role: 'admin',
      name: admin.name,
      permissions: admin.permissions,
      token_version: 0
    })}`
  });
  const makeCustHeaders = (user) => ({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${generateToken({
      id: user.id,
      role: 'customer',
      typ: 'customer',
      line_user_id: user.line_user_id,
      name: user.name
    })}`
  });

  const settingsHeaders = makeAdminHeaders(settingsAdmin);
  const membersHeaders = makeAdminHeaders(membersAdmin);
  const resOnlyHeaders = makeAdminHeaders(resOnlyAdmin);
  const staffCustHeaders = makeCustHeaders(staffCustomer);
  const normalCustHeaders = makeCustHeaders(normalCustomer);

  // 1. Permission checks on staff-accounts endpoints (settings|members allowed; reservations & customer -> 403)
  let res = await fetch(`${srv.baseUrl}/api/users/staff-accounts`, { headers: resOnlyHeaders });
  assert.equal(res.status, 403);
  res = await fetch(`${srv.baseUrl}/api/users/staff-accounts`, { headers: staffCustHeaders });
  assert.equal(res.status, 403);
  res = await fetch(`${srv.baseUrl}/api/users/${staffCustomer.id}/staff-account`, {
    method: 'PATCH',
    headers: resOnlyHeaders,
    body: JSON.stringify({ is_staff_account: true })
  });
  assert.equal(res.status, 403);

  // 2. Reject manual_ and already-merged accounts with 422
  res = await fetch(`${srv.baseUrl}/api/users/${manualUser.id}/staff-account`, {
    method: 'PATCH',
    headers: settingsHeaders,
    body: JSON.stringify({ is_staff_account: true })
  });
  assert.equal(res.status, 422);

  res = await fetch(`${srv.baseUrl}/api/users/${mergedOldUser.id}/staff-account`, {
    method: 'PATCH',
    headers: settingsHeaders,
    body: JSON.stringify({ is_staff_account: true })
  });
  assert.equal(res.status, 422);

  // 3. Phone search + add via settingsAdmin (auto-clears blacklist + writes AccountingEvent)
  res = await fetch(`${srv.baseUrl}/api/users/staff-accounts?q=${encodeURIComponent(staffCustomer.phone)}`, {
    headers: settingsHeaders
  });
  assert.equal(res.status, 200);
  let body = await res.json();
  assert.equal(body.users[0]?.id, staffCustomer.id);

  res = await fetch(`${srv.baseUrl}/api/users/${staffCustomer.id}/staff-account`, {
    method: 'PATCH',
    headers: settingsHeaders,
    body: JSON.stringify({ is_staff_account: true })
  });
  assert.equal(res.status, 200);
  body = await res.json();
  assert.equal(body.user.is_staff_account, true);
  assert.equal(body.user.is_blacklisted, false);

  const staffAudit = await prisma.accountingEvent.findFirst({
    where: { target_ref: String(staffCustomer.id), event_type: 'member_staff_account_added' },
    orderBy: { id: 'desc' }
  });
  assert.ok(staffAudit, 'AccountingEvent member_staff_account_added should be recorded');

  // Cannot blacklist a staff account directly via PUT/PATCH /api/users/:id (422)
  res = await fetch(`${srv.baseUrl}/api/users/${staffCustomer.id}`, {
    method: 'PATCH',
    headers: membersHeaders,
    body: JSON.stringify({ is_blacklisted: true })
  });
  assert.equal(res.status, 422);
  body = await res.json();
  assert.equal(body.code, 'STAFF_ACCOUNT_CANNOT_BLACKLIST');

  // GET /api/users/staff-accounts without query returns whitelisted user
  res = await fetch(`${srv.baseUrl}/api/users/staff-accounts`, { headers: membersHeaders });
  assert.equal(res.status, 200);
  body = await res.json();
  assert.ok(body.users.some((u) => u.id === staffCustomer.id));

  // 4. /api/auth/me exposes is_staff_account
  res = await fetch(`${srv.baseUrl}/api/auth/me`, { headers: staffCustHeaders });
  assert.equal(res.status, 200);
  body = await res.json();
  assert.equal(body.user.is_staff_account, true);

  res = await fetch(`${srv.baseUrl}/api/auth/me`, { headers: normalCustHeaders });
  assert.equal(res.status, 200);
  body = await res.json();
  assert.equal(body.user.is_staff_account, false);

  // 5. Merge inheritance: manualUser (is_staff_account=true) -> mergeLineUser (blacklisted, false)
  bindReq = await prisma.memberBindRequest.create({
    data: {
      new_user_id: mergeLineUser.id,
      manual_user_id: manualUser.id,
      phone: manualUser.phone,
      status: 'pending',
      pass_summary: []
    }
  });
  res = await fetch(`${srv.baseUrl}/api/users/bind-requests/${bindReq.id}/approve`, {
    method: 'POST',
    headers: membersHeaders,
    body: JSON.stringify({ note: 'R58繼承測試' })
  });
  assert.equal(res.status, 200);
  const mergedLineAfter = await prisma.user.findUnique({ where: { id: mergeLineUser.id } });
  assert.equal(mergedLineAfter.is_staff_account, true);
  assert.equal(mergedLineAfter.is_blacklisted, false);

  // 6. Seed normal-day & self-service-day sessions, daily settings, pool accounts, product, promo
  await prisma.dailySetting.upsert({
    where: { date: normalDate },
    update: { is_self_service: false, allow_unlimited: true, hourly_price: 120, unlimited_price: 500 },
    create: { date: normalDate, is_self_service: false, allow_unlimited: true, hourly_price: 120, unlimited_price: 500 }
  });
  await prisma.dailySetting.upsert({
    where: { date: selfDate },
    update: { is_self_service: true, self_allow_hourly: true, allow_unlimited: true, hourly_price: 120, unlimited_price: 500 },
    create: { date: selfDate, is_self_service: true, self_allow_hourly: true, allow_unlimited: true, hourly_price: 120, unlimited_price: 500 }
  });

  const sN1 = await prisma.session.create({ data: { session_date: normalDate, start_time: '10:00', end_time: '11:00', max_capacity: 5 } });
  const sN2 = await prisma.session.create({ data: { session_date: normalDate, start_time: '11:00', end_time: '12:00', max_capacity: 5 } });
  const sS1 = await prisma.session.create({ data: { session_date: selfDate, start_time: '14:00', end_time: '15:00', max_capacity: 20 } });
  const sS2 = await prisma.session.create({ data: { session_date: selfDate, start_time: '15:00', end_time: '16:00', max_capacity: 20 } });
  createdSessionIds.push(sN1.id, sN2.id, sS1.id, sS2.id);

  await prisma.paymentMethodConfig.create({
    data: { code: poolMethodCode, name: 'R58專屬帳號', method_type: 'POOL_ACCOUNT', is_enabled: true }
  });
  await prisma.oneTimeAccountPool.createMany({
    data: createdPoolAccounts.map((acct) => ({
      account_number: acct,
      payment_method_code: poolMethodCode,
      status: 'AVAILABLE'
    }))
  });

  product = await prisma.product.create({
    data: {
      code: `R58P_${suffix}`,
      name: 'R58測試商品',
      price: 200,
      is_preorder: true,
      deposit_amount: 100,
      visibility_status: 'ACTIVE'
    }
  });

  promo = await prisma.promoCode.create({
    data: {
      code: promoCodeStr,
      name: 'R58單人限一次',
      discount_type: 'fixed',
      discount_value: 50,
      channel: 'all',
      is_active: true,
      max_uses_per_user: 1
    }
  });

  // 7. Defence-in-depth blacklist exemption: force is_blacklisted=true in DB on staffCustomer
  await prisma.user.update({ where: { id: staffCustomer.id }, data: { is_blacklisted: true } });

  // Staff customer breaks max_pax=2 (books pax=4 inside cap=5) and applies promo once
  res = await fetch(`${srv.baseUrl}/api/reservations`, {
    method: 'POST',
    headers: staffCustHeaders,
    body: JSON.stringify({ session_ids: [sN1.id], pax: 4, promo_code: promoCodeStr, forceSplit: true })
  });
  assert.equal(res.status, 201, `Expected staff pax=4 booking 201, got ${res.status}`);
  body = await res.json();
  createdBookingRefs.push(body.reservation?.booking_ref);

  // Physical capacity check still enforced (remaining=1, pax=2 -> rejected)
  res = await fetch(`${srv.baseUrl}/api/reservations`, {
    method: 'POST',
    headers: staffCustHeaders,
    body: JSON.stringify({ session_ids: [sN1.id], pax: 2, forceSplit: true })
  });
  assert.notEqual(res.status, 201);

  // Staff customer breaks max_active_bookings_per_user=1 with 2nd booking, BUT same promo_code (max_uses_per_user=1) MUST still fail
  res = await fetch(`${srv.baseUrl}/api/reservations`, {
    method: 'POST',
    headers: staffCustHeaders,
    body: JSON.stringify({ session_ids: [sN2.id], pax: 1, promo_code: promoCodeStr, forceSplit: true })
  });
  assert.equal(res.status, 400, 'Promo max_uses_per_user=1 must still restrict staff accounts');

  // Without promo, 2nd active booking succeeds (max_active_bookings_per_user=1 exempted)
  res = await fetch(`${srv.baseUrl}/api/reservations`, {
    method: 'POST',
    headers: staffCustHeaders,
    body: JSON.stringify({ session_ids: [sN2.id], pax: 1, forceSplit: true })
  });
  assert.equal(res.status, 201);
  body = await res.json();
  createdBookingRefs.push(body.reservation?.booking_ref);

  // Normal customer still restricted by blacklist, max_pax=2, and max_active=1
  await prisma.user.update({ where: { id: normalCustomer.id }, data: { is_blacklisted: true } });
  res = await fetch(`${srv.baseUrl}/api/reservations`, {
    method: 'POST',
    headers: normalCustHeaders,
    body: JSON.stringify({ session_ids: [sN2.id], pax: 1, forceSplit: true })
  });
  assert.equal(res.status, 403);
  await prisma.user.update({ where: { id: normalCustomer.id }, data: { is_blacklisted: false } });

  res = await fetch(`${srv.baseUrl}/api/reservations`, {
    method: 'POST',
    headers: normalCustHeaders,
    body: JSON.stringify({ session_ids: [sN2.id], pax: 3, forceSplit: true })
  });
  assert.equal(res.status, 400);
  body = await res.json();
  assert.equal(body.code, 'PAX_LIMIT');

  // 8. Self-service unpaid limit (max_unpaid=1) & pool hold limit (maxHolds=2) exempted across prepay + shop
  // 2 self-service bookings with pool account -> uses acct1, acct2
  for (const sessId of [sS1.id, sS2.id]) {
    res = await fetch(`${srv.baseUrl}/api/reservations`, {
      method: 'POST',
      headers: staffCustHeaders,
      body: JSON.stringify({
        session_ids: [sessId],
        pax: 1,
        isUnlimited: true,
        forceSplit: true,
        self_service_ack: true,
        prepay: {
          pass_uses: [],
          transfer: { code: poolMethodCode },
          expected_transfer_amount: 500
        }
      })
    });
    assert.equal(res.status, 201, `Self-service booking should succeed for staff account, got ${res.status}`);
    body = await res.json();
    createdBookingRefs.push(body.reservation?.booking_ref);
  }

  // prepay-options reports unpaid_limit_exempt=true & unpaid_limit_reached=false even when unpaid_count >= max_unpaid
  res = await fetch(`${srv.baseUrl}/api/reservations/prepay-options?date=${selfDateStr}&pax=1`, {
    headers: staffCustHeaders
  });
  assert.equal(res.status, 200);
  body = await res.json();
  assert.equal(body.is_staff_account, true);
  assert.equal(body.unpaid_limit_exempt, true);
  assert.equal(body.unpaid_limit_reached, false);
  assert.ok(body.unpaid_count >= 2);

  // Shop pre-orders with pool account (3rd & 4th holds -> acct3, acct4; breaks maxHolds=2)
  for (let i = 0; i < 2; i++) {
    res = await fetch(`${srv.baseUrl}/api/shop/orders`, {
      method: 'POST',
      headers: staffCustHeaders,
      body: JSON.stringify({
        items: [{ product_id: product.id, quantity: 1 }],
        payment_method_code: poolMethodCode,
        delivery_method: 'pickup'
      })
    });
    assert.equal(res.status, 200, `Shop pool hold #${i + 3} should succeed for staff account`);
    body = await res.json();
    createdOrderRefs.push(body.order.order_ref);
  }

  // When pool is completely empty (all 4 used), staff account still gets 409 NO_POOL_ACCOUNT
  res = await fetch(`${srv.baseUrl}/api/shop/orders`, {
    method: 'POST',
    headers: staffCustHeaders,
    body: JSON.stringify({
      items: [{ product_id: product.id, quantity: 1 }],
      payment_method_code: poolMethodCode,
      delivery_method: 'pickup'
    })
  });
  assert.equal(res.status, 409);
  body = await res.json();
  assert.equal(body.code, 'NO_POOL_ACCOUNT');
});
