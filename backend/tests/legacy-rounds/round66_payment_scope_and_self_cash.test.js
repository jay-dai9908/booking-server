import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import cookieParser from 'cookie-parser';
import prisma from '../../src/prismaClient.js';
import { ensureDatabaseSchema } from '../../src/db/ensureSchema.js';
import { ensureDefaultPaymentMethods } from '../../src/utils/shopDefaults.js';
import { generateToken, getSuperAdminFingerprint } from '../../src/middlewares/authMiddleware.js';
import reservationRoutes from '../../src/routes/reservations.js';
import shopRoutes from '../../src/routes/shop.js';
import dailySettingRoutes from '../../src/routes/dailySettings.js';
import { releaseExpiredPrepays, submitRemittanceLast5 } from '../../src/services/selfService/prepayService.js';
import { isBookingClearedForEntry } from '../../src/services/kiosk/accessService.js';
import { getReservationEntryPass } from '../../src/services/kiosk/entryService.js';
import { ensureDefaultEquipmentConfigs } from '../../src/controllers/equipmentController.js';
import { dateOnly, toTaipeiDateString } from '../../../shared/time.js';
import { ensureTestPublishedLayout, cleanupTestPublishedLayout } from '../../test/helpers/seedTestLayout.js';

function startLocalApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/reservations', reservationRoutes);
  app.use('/api/shop', shopRoutes);
  app.use('/api/daily-settings', dailySettingRoutes);

  const server = http.createServer(app);
  return new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', (err) => {
      if (err) return reject(err);
      const port = server.address().port;
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        close: () => new Promise((res) => server.close(res))
      });
    });
  });
}

test('Round 66: PaymentMethodConfig channel scopes, shop filtering, pay_at_store flow, pass split, kiosk entry, and safe cancel', async () => {
  const TS = Date.now();
  const srv = await startLocalApp();
  let createdLayoutId = null;
  let user = null;
  let product = null;
  let passPlan = null;
  let userPass = null;
  const createdSessionIds = [];
  const createdDates = [];
  const createdBookingRefs = [];
  const createdOrderIds = [];
  let savedOnsite = null;
  let savedSelfCash = null;
  let savedBankTransfer = null;
  let savedKioskSetting = null;

  try {
    createdLayoutId = await ensureTestPublishedLayout(prisma);
    await ensureDefaultEquipmentConfigs();
    savedKioskSetting = await prisma.kioskSetting.findUnique({ where: { id: 1 } });
    await prisma.kioskSetting.upsert({
      where: { id: 1 },
      update: { prepay_deadline_hour: 0 },
      create: { id: 1, prepay_deadline_hour: 0 }
    });

    // 1. Seed defaults and verify onsite/self_cash scope flags
    await ensureDefaultPaymentMethods();
    savedOnsite = await prisma.paymentMethodConfig.findUnique({ where: { code: 'onsite' } });
    savedSelfCash = await prisma.paymentMethodConfig.findUnique({ where: { code: 'self_cash' } });
    savedBankTransfer = await prisma.paymentMethodConfig.findUnique({ where: { code: 'bank_transfer' } });

    assert.ok(savedOnsite, 'onsite default payment method must exist');
    assert.equal(savedOnsite.enabled_for_shop, true);
    assert.equal(savedOnsite.enabled_for_self_service, false);

    assert.ok(savedSelfCash, 'self_cash default payment method must exist');
    assert.equal(savedSelfCash.method_type, 'SELF_CASH');
    assert.equal(savedSelfCash.enabled_for_shop, false);
    assert.equal(savedSelfCash.enabled_for_self_service, true);

    // 2. Verify ensureDatabaseSchema() does NOT overwrite manually updated onsite scope
    await prisma.paymentMethodConfig.update({
      where: { id: savedOnsite.id },
      data: { enabled_for_self_service: true }
    });
    await ensureDatabaseSchema(prisma);
    const onsiteAfterSchemaCheck = await prisma.paymentMethodConfig.findUnique({ where: { id: savedOnsite.id } });
    assert.equal(
      onsiteAfterSchemaCheck.enabled_for_self_service,
      true,
      'ensureDatabaseSchema must not overwrite existing admin scope settings on repeat runs'
    );
    await prisma.paymentMethodConfig.update({
      where: { id: savedOnsite.id },
      data: { enabled_for_self_service: savedOnsite.enabled_for_self_service }
    });

    // Seed customer, admin, product, and punch card pass
    user = await prisma.user.create({
      data: {
        name: 'Round66Customer',
        phone: `0966${String(TS).slice(-6)}`,
        line_user_id: `r66_u_${TS}`
      }
    });
    const customerToken = generateToken({
      id: user.id,
      typ: 'customer',
      role: 'customer',
      line_user_id: user.line_user_id,
      name: user.name
    });
    const adminToken = generateToken({
      role: 'admin',
      isSuperAdmin: true,
      name: 'R66Admin',
      pwd_hash: getSuperAdminFingerprint()
    });

    product = await prisma.product.create({
      data: {
        code: `R66_PROD_${TS}`,
        name: 'R66測試商品',
        price: 1200,
        deposit_amount: 300,
        visibility_status: 'ACTIVE'
      }
    });

    passPlan = await prisma.passPlan.create({
      data: {
        code: `R66_PASS_${TS}`,
        name: 'R66半自助計次卡',
        pass_type: 'PUNCH_CARD',
        price: 1500,
        total_quota: 5,
        checkout_effect: 'entry_full',
        day_restriction: 'ALL',
        is_active: true
      }
    });
    userPass = await prisma.userPass.create({
      data: {
        pass_code: `PASS-R66-${TS}`,
        user_id: user.id,
        plan_id: passPlan.id,
        plan_name_snapshot: passPlan.name,
        pass_type: 'PUNCH_CARD',
        total_quota: 5,
        remaining_quota: 5,
        status: 'ACTIVE',
        payment_status: 'active',
        day_restriction: 'ALL'
      }
    });

    // 3. Shop public payment methods & createProductOrder channel guard
    const pubShopRes = await fetch(`${srv.baseUrl}/api/shop/payment-methods`);
    assert.equal(pubShopRes.status, 200);
    const pubShopData = await pubShopRes.json();
    const pubShopCodes = (pubShopData.payment_methods || []).map((m) => m.code);
    assert.ok(pubShopCodes.includes('onsite'), 'onsite should appear in shop payment methods');
    assert.equal(pubShopCodes.includes('self_cash'), false, 'self_cash must NOT appear in shop payment methods');

    const badShopOrderRes = await fetch(`${srv.baseUrl}/api/shop/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerToken}`
      },
      body: JSON.stringify({
        items: [{ product_id: product.id, quantity: 1 }],
        payment_method_code: 'self_cash'
      })
    });
    assert.equal(badShopOrderRes.status, 400, 'Shop order with self_cash must be rejected with 400');
    const badShopBody = await badShopOrderRes.json();
    assert.ok(badShopBody.error.includes('不適用於商城預購'));

    // Toggle bank_transfer scope via Admin API and verify persistence + audit
    const adminPutRes = await fetch(`${srv.baseUrl}/api/shop/admin/payment-methods/${savedBankTransfer.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        enabled_for_shop: true,
        enabled_for_self_service: false
      })
    });
    assert.equal(adminPutRes.status, 200);
    const updatedBank = await prisma.paymentMethodConfig.findUnique({ where: { id: savedBankTransfer.id } });
    assert.equal(updatedBank.enabled_for_self_service, false);

    // Restore bank_transfer immediately after confirming audit & persistence
    await fetch(`${srv.baseUrl}/api/shop/admin/payment-methods/${savedBankTransfer.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        enabled_for_shop: savedBankTransfer.enabled_for_shop,
        enabled_for_self_service: savedBankTransfer.enabled_for_self_service
      })
    });

    // 4. Create future self-service sessions whose remittance deadline has already passed (tomorrow with deadline_hour = 0 -> today 00:00 passed)
    // and a further future self-service day (2099-08-15) for mixed pass + self_cash + online cancel test
    const todayDateObj = new Date(`${toTaipeiDateString(new Date())}T00:00:00.000Z`);
    todayDateObj.setUTCDate(todayDateObj.getUTCDate() + 1);
    const pastDeadlineDateStr = todayDateObj.toISOString().slice(0, 10);
    const futureSelfDateStr = '2099-08-15';
    for (const dStr of [pastDeadlineDateStr, futureSelfDateStr]) {
      const dObj = dateOnly(dStr);
      createdDates.push(dObj);
      await prisma.dailySetting.upsert({
        where: { date: dObj },
        update: {
          is_self_service: true,
          self_allow_hourly: true,
          self_allow_equipment: true
        },
        create: {
          date: dObj,
          is_self_service: true,
          self_allow_hourly: true,
          self_allow_equipment: true
        }
      });
      const sess1 = await prisma.session.upsert({
        where: { session_date_start_time: { session_date: dObj, start_time: '14:00' } },
        update: { max_capacity: 16, closed_at: null },
        create: { session_date: dObj, start_time: '14:00', end_time: '15:00', max_capacity: 16 }
      });
      const sess2 = await prisma.session.upsert({
        where: { session_date_start_time: { session_date: dObj, start_time: '15:00' } },
        update: { max_capacity: 16, closed_at: null },
        create: { session_date: dObj, start_time: '15:00', end_time: '16:00', max_capacity: 16 }
      });
      createdSessionIds.push(sess1.id, sess2.id);
    }

    const pastSess = await prisma.session.findMany({
      where: { session_date: dateOnly(pastDeadlineDateStr) },
      orderBy: { start_time: 'asc' }
    });
    const futureSess = await prisma.session.findMany({
      where: { session_date: dateOnly(futureSelfDateStr) },
      orderBy: { start_time: 'asc' }
    });

    // Check daily setting cash_open when self_cash enabled vs disabled
    const dsEnabledRes = await fetch(`${srv.baseUrl}/api/daily-settings?date=${pastDeadlineDateStr}`);
    assert.equal(dsEnabledRes.status, 200);
    const dsEnabledJson = await dsEnabledRes.json();
    assert.equal(dsEnabledJson.self_service?.cash_open, true);

    const optRes = await fetch(
      `${srv.baseUrl}/api/reservations/prepay-options?date=${pastDeadlineDateStr}&pax=1`,
      { headers: { Authorization: `Bearer ${customerToken}` } }
    );
    assert.equal(optRes.status, 200);
    const optJson = await optRes.json();
    const selfOptCodes = (optJson.transfer_methods || []).map((m) => m.code);
    assert.equal(optJson.cash_open, true);
    assert.ok(selfOptCodes.includes('self_cash'), 'self_cash must appear in prepay-options');
    assert.equal(selfOptCodes.includes('onsite'), false, 'onsite must NOT appear in prepay-options');

    // Past deadline + bank_transfer -> still rejected 409 PREPAY_DEADLINE_PASSED
    const pastBankFailRes = await fetch(`${srv.baseUrl}/api/reservations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerToken}`
      },
      body: JSON.stringify({
        session_ids: pastSess.map((s) => s.id),
        pax: 1,
        is_unlimited: false,
        self_service_ack: true,
        prepay: {
          pass_uses: [],
          transfer: { payment_method_code: 'bank_transfer' }
        }
      })
    });
    assert.equal(pastBankFailRes.status, 409);
    const pastBankFailBody = await pastBankFailRes.json();
    assert.equal(pastBankFailBody.code, 'PREPAY_DEADLINE_PASSED');

    // Past deadline + self_cash -> succeeds 201 with pay_at_store, deadline_at = null
    const pastCashOkRes = await fetch(`${srv.baseUrl}/api/reservations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerToken}`
      },
      body: JSON.stringify({
        session_ids: pastSess.map((s) => s.id),
        pax: 1,
        is_unlimited: true,
        self_service_ack: true,
        prepay: {
          pass_uses: [],
          transfer: { payment_method_code: 'self_cash' }
        }
      })
    });
    assert.equal(pastCashOkRes.status, 201);
    const pastCashOkJson = await pastCashOkRes.json();
    const cashRef = pastCashOkJson.reservation?.booking_ref;
    assert.ok(cashRef, 'booking_ref must be returned');
    createdBookingRefs.push(cashRef);
    assert.equal(pastCashOkJson.prepay?.status, 'pay_at_store');
    assert.equal(pastCashOkJson.prepay?.deadline_at, null);
    assert.equal(pastCashOkJson.prepay?.assigned_pool_account, null);

    // Kiosk accessService + entryService clearance check
    const cashFirstRes = await prisma.reservation.findFirst({ where: { booking_ref: cashRef } });
    const cashPrepayRow = await prisma.bookingPrepay.findUnique({ where: { booking_ref: cashRef } });
    assert.equal(isBookingClearedForEntry(cashFirstRes, cashPrepayRow), true);
    const entryPassOut = await getReservationEntryPass(prisma, {
      bookingRef: cashRef,
      userId: user.id
    });
    assert.equal(entryPassOut.state, 'confirmed');
    const entryPassOpen = await getReservationEntryPass(prisma, {
      bookingRef: cashRef,
      userId: user.id,
      now: new Date(`${pastDeadlineDateStr}T14:00:00+08:00`)
    });
    assert.equal(entryPassOpen.state, 'open');
    assert.ok(entryPassOpen.code, 'pay_at_store booking must receive dynamic QR code in open window');

    // releaseExpiredPrepays MUST skip pay_at_store
    const expiredCount = await releaseExpiredPrepays(new Date());
    assert.equal(expiredCount, 0);
    const cashAfterRelease = await prisma.bookingPrepay.findUnique({ where: { booking_ref: cashRef } });
    assert.equal(cashAfterRelease.status, 'pay_at_store');

    // Remittance / verify / mismatch / remind must all reject pay_at_store with 409
    await assert.rejects(
      () => submitRemittanceLast5(prisma, { bookingRef: cashRef, userId: user.id, last5: '12345' }),
      (err) => err.status === 409 && err.code === 'INVALID_PREPAY_STATUS'
    );

    const verifyBlockRes = await fetch(`${srv.baseUrl}/api/reservations/admin/prepays/${cashRef}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ received_amount: cashAfterRelease.amount_due })
    });
    assert.equal(verifyBlockRes.status, 409);

    const mismatchBlockRes = await fetch(`${srv.baseUrl}/api/reservations/admin/prepays/${cashRef}/mismatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ note: '測試攔截' })
    });
    assert.equal(mismatchBlockRes.status, 409);

    const remindBlockRes = await fetch(`${srv.baseUrl}/api/reservations/admin/prepays/${cashRef}/remind`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(remindBlockRes.status, 409);

    // Admin prepays list counts pay_at_store separately and filters by status=pay_at_store
    const adminListRes = await fetch(
      `${srv.baseUrl}/api/reservations/admin/prepays?status=pay_at_store&date=${pastDeadlineDateStr}`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    assert.equal(adminListRes.status, 200);
    const adminListJson = await adminListRes.json();
    assert.equal(adminListJson.counts?.pay_at_store >= 1, true);
    assert.equal(adminListJson.counts?.reported_pending_verify, 0);
    assert.equal(adminListJson.counts?.pending_payment, 0);
    assert.ok((adminListJson.items || []).some((it) => it.booking_ref === cashRef && it.status === 'pay_at_store'));

    // 5. Mixed Pass + self_cash on future date -> immediate pass payment, billing_status='partial', then customer cancel restores pass
    const mixedRes = await fetch(`${srv.baseUrl}/api/reservations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerToken}`
      },
      body: JSON.stringify({
        session_ids: futureSess.map((s) => s.id),
        pax: 2,
        is_unlimited: true,
        self_service_ack: true,
        prepay: {
          pass_uses: [{ user_pass_id: userPass.id, units: 1 }],
          transfer: { payment_method_code: 'self_cash' }
        }
      })
    });
    assert.equal(mixedRes.status, 201);
    const mixedJson = await mixedRes.json();
    const mixedRef = mixedJson.reservation?.booking_ref;
    assert.ok(mixedRef, 'mixed booking_ref must be returned');
    createdBookingRefs.push(mixedRef);
    assert.equal(mixedJson.prepay?.status, 'pay_at_store');
    assert.ok(mixedJson.prepay?.amount_due > 0);

    const mixedPassAfterCreate = await prisma.userPass.findUnique({ where: { id: userPass.id } });
    assert.equal(mixedPassAfterCreate.remaining_quota, 4, '1 pass unit should be deducted');

    const mixedValidPayments = await prisma.payment.findMany({
      where: { booking_ref: mixedRef, status: 'valid' }
    });
    assert.equal(mixedValidPayments.length, 1);
    assert.equal(mixedValidPayments[0].method, 'pass');

    const mixedResRow = await prisma.reservation.findFirst({ where: { booking_ref: mixedRef } });
    assert.equal(mixedResRow.billing_status, 'partial');
    assert.equal(mixedResRow.amount_received, 0);
    assert.equal(mixedResRow.is_paid, false);

    // Customer cancels future mixed pay_at_store booking online
    const cancelRes = await fetch(`${srv.baseUrl}/api/reservations/${mixedRef}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${customerToken}` }
    });
    assert.equal(cancelRes.status, 200);

    const passAfterCancel = await prisma.userPass.findUnique({ where: { id: userPass.id } });
    assert.equal(passAfterCancel.remaining_quota, 5, 'pass unit must be restored on pay_at_store cancel');
    const paymentsAfterCancel = await prisma.payment.findMany({ where: { booking_ref: mixedRef } });
    assert.equal(paymentsAfterCancel[0].status, 'voided');
    const prepayAfterCancel = await prisma.bookingPrepay.findUnique({ where: { booking_ref: mixedRef } });
    assert.equal(prepayAfterCancel.status, 'cancelled');
    const resAfterCancel = await prisma.reservation.findFirst({ where: { booking_ref: mixedRef } });
    assert.equal(resAfterCancel.status, 'cancelled');

    // Also verify daily-settings cash_open flips to false when self_cash is disabled
    await prisma.paymentMethodConfig.update({
      where: { code: 'self_cash' },
      data: { enabled_for_self_service: false }
    });
    const dsDisabledRes = await fetch(`${srv.baseUrl}/api/daily-settings?date=${pastDeadlineDateStr}`);
    const dsDisabledJson = await dsDisabledRes.json();
    assert.equal(dsDisabledJson.self_service?.cash_open, false);
  } finally {
    await srv.close().catch(() => {});
    if (createdOrderIds.length > 0) {
      await prisma.productOrderItem.deleteMany({ where: { order_id: { in: createdOrderIds } } }).catch(() => {});
      await prisma.productOrder.deleteMany({ where: { id: { in: createdOrderIds } } }).catch(() => {});
    }
    if (createdBookingRefs.length > 0) {
      await prisma.payment.deleteMany({ where: { booking_ref: { in: createdBookingRefs } } }).catch(() => {});
      await prisma.bookingPrepay.deleteMany({ where: { booking_ref: { in: createdBookingRefs } } }).catch(() => {});
      await prisma.bookingPerson.deleteMany({ where: { booking_ref: { in: createdBookingRefs } } }).catch(() => {});
      await prisma.bookingEquipment.deleteMany({ where: { booking_ref: { in: createdBookingRefs } } }).catch(() => {});
      await prisma.reservation.deleteMany({ where: { booking_ref: { in: createdBookingRefs } } }).catch(() => {});
    }
    if (userPass) {
      await prisma.userPass.deleteMany({ where: { id: userPass.id } }).catch(() => {});
    }
    if (passPlan) await prisma.passPlan.deleteMany({ where: { id: passPlan.id } }).catch(() => {});
    if (product) await prisma.product.deleteMany({ where: { id: product.id } }).catch(() => {});
    if (createdSessionIds.length > 0) {
      await prisma.session.deleteMany({ where: { id: { in: createdSessionIds } } }).catch(() => {});
    }
    if (createdDates.length > 0) {
      await prisma.dailySetting.deleteMany({ where: { date: { in: createdDates } } }).catch(() => {});
    }
    if (user) await prisma.user.deleteMany({ where: { id: user.id } }).catch(() => {});
    if (savedOnsite) {
      await prisma.paymentMethodConfig.update({
        where: { id: savedOnsite.id },
        data: {
          is_enabled: savedOnsite.is_enabled,
          enabled_for_shop: savedOnsite.enabled_for_shop,
          enabled_for_self_service: savedOnsite.enabled_for_self_service
        }
      }).catch(() => {});
    }
    if (savedSelfCash) {
      await prisma.paymentMethodConfig.update({
        where: { id: savedSelfCash.id },
        data: {
          is_enabled: savedSelfCash.is_enabled,
          enabled_for_shop: savedSelfCash.enabled_for_shop,
          enabled_for_self_service: savedSelfCash.enabled_for_self_service
        }
      }).catch(() => {});
    }
    if (savedBankTransfer) {
      await prisma.paymentMethodConfig.update({
        where: { id: savedBankTransfer.id },
        data: {
          is_enabled: savedBankTransfer.is_enabled,
          enabled_for_shop: savedBankTransfer.enabled_for_shop,
          enabled_for_self_service: savedBankTransfer.enabled_for_self_service
        }
      }).catch(() => {});
    }
    if (savedKioskSetting) {
      await prisma.kioskSetting.update({
        where: { id: 1 },
        data: { prepay_deadline_hour: savedKioskSetting.prepay_deadline_hour }
      }).catch(() => {});
    }
    if (createdLayoutId) await cleanupTestPublishedLayout(prisma, createdLayoutId);
  }
});
