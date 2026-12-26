import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import cookieParser from 'cookie-parser';
import prisma from '../../src/prismaClient.js';
import { generateToken } from '../../src/middlewares/authMiddleware.js';
import shopRoutes from '../../src/routes/shop.js';
import { countActivePoolHolds, assignPoolAccount } from '../../src/services/selfService/poolAccountService.js';
import { applyShopOrderPayment } from '../../src/services/shop/shopPayment.js';

function startTestApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/shop', shopRoutes);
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

test('Domain (B-4): verified_unpaid counts toward maxHolds, cash/linepay does not mark USED, and cancel auto-releases verified_unpaid (Decision ①)', async (t) => {
  const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const accts = [`9981${runId.slice(-6)}11`, `9981${runId.slice(-6)}22`, `9981${runId.slice(-6)}33`];
  const orderRefs = [`PO-D1-${runId}`, `PO-D2-${runId}`, `PO-D3-${runId}`];
  let srv = null;
  let admin = null;
  let customer = null;
  let poolMethodCreated = false;

  t.after(async () => {
    if (srv) await srv.close().catch(() => {});
    for (const ref of orderRefs) {
      await prisma.payment.deleteMany({ where: { booking_ref: ref } }).catch(() => {});
    }
    await prisma.productOrder.deleteMany({ where: { order_ref: { in: orderRefs } } }).catch(() => {});
    await prisma.oneTimeAccountPool.deleteMany({ where: { account_number: { in: accts } } }).catch(() => {});
    if (poolMethodCreated) {
      await prisma.paymentMethodConfig.delete({ where: { code: 'ctbc_pool' } }).catch(() => {});
    }
    if (customer?.id) await prisma.user.delete({ where: { id: customer.id } }).catch(() => {});
    if (admin?.id) await prisma.adminUser.delete({ where: { id: admin.id } }).catch(() => {});
  });

  srv = await startTestApp();
  admin = await prisma.adminUser.create({
    data: { name: `DOMB4管理_${runId}`, password: `domb4-${runId}`, permissions: ['all'], is_active: true }
  });
  const token = generateToken({ id: admin.id, name: admin.name, role: 'admin', isSuperAdmin: true, permissions: ['all'], token_version: admin.token_version });
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  customer = await prisma.user.create({
    data: { line_user_id: `U_domb4_${runId}`, name: 'DOMB4顧客', phone: `0985${String(Date.now()).slice(-6)}` }
  });

  const existingPool = await prisma.paymentMethodConfig.findUnique({ where: { code: 'ctbc_pool' } });
  if (!existingPool) {
    await prisma.paymentMethodConfig.create({
      data: { code: 'ctbc_pool', name: '專屬帳號測試', method_type: 'POOL_ACCOUNT', is_enabled: true }
    });
    poolMethodCreated = true;
  }

  for (const acct of accts) {
    await prisma.oneTimeAccountPool.create({
      data: { account_number: acct, payment_method_code: 'ctbc_pool', status: 'ASSIGNED', assigned_user_id: customer.id }
    });
  }
  await prisma.oneTimeAccountPool.update({ where: { account_number: accts[2] }, data: { status: 'AVAILABLE', assigned_user_id: null } });

  const o1 = await prisma.productOrder.create({
    data: {
      order_ref: orderRefs[0], user_id: customer.id, total_amount: 600, deposit_required: 300,
      paid_amount: 0, balance_amount: 600, payment_method_code: 'ctbc_pool',
      assigned_pool_account: accts[0], payment_status: 'verified_unpaid', order_status: 'preorder_placed'
    }
  });
  const o2 = await prisma.productOrder.create({
    data: {
      order_ref: orderRefs[1], user_id: customer.id, total_amount: 600, deposit_required: 300,
      paid_amount: 0, balance_amount: 600, payment_method_code: 'ctbc_pool',
      assigned_pool_account: accts[1], payment_status: 'verified_unpaid', order_status: 'preorder_placed'
    }
  });
  await prisma.oneTimeAccountPool.update({ where: { account_number: accts[0] }, data: { assigned_order_ref: o1.order_ref } });
  await prisma.oneTimeAccountPool.update({ where: { account_number: accts[1] }, data: { assigned_order_ref: o2.order_ref } });

  // 1. verified_unpaid counts toward maxHolds=2 -> 3rd assign throws 409 POOL_HOLD_LIMIT
  const holds = await countActivePoolHolds(prisma, customer.id);
  assert.equal(holds, 2, 'Two verified_unpaid orders must count as 2 active holds');
  await assert.rejects(
    () => prisma.$transaction((tx) => assignPoolAccount(tx, { userId: customer.id, orderRef: orderRefs[2], paymentMethodCode: 'ctbc_pool', maxHolds: 2 })),
    (err) => err.status === 409 && err.code === 'POOL_HOLD_LIMIT'
  );

  // 2. Paying o1 in cash does NOT mark pool account USED
  await applyShopOrderPayment({
    orderId: o1.id,
    amountInput: 600,
    isFullPayment: true,
    method: 'cash',
    cashReceived: 600,
    staffUser: admin,
    markPoolUsed: true
  });
  const acct0AfterCash = await prisma.oneTimeAccountPool.findUnique({ where: { account_number: accts[0] } });
  assert.notEqual(acct0AfterCash.status, 'USED', 'Cash payment must NOT mark pool account as USED');

  // 3. Decision ①: Cancel verified_unpaid o2 (paid_amount === 0) auto-releases accts[1] to AVAILABLE
  const cancelRes = await fetch(`${srv.baseUrl}/api/shop/admin/orders/${o2.id}/cancel`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ reason: '查無入帳取消測試' })
  });
  assert.equal(cancelRes.status, 200);
  const acct1AfterCancel = await prisma.oneTimeAccountPool.findUnique({ where: { account_number: accts[1] } });
  assert.equal(acct1AfterCancel.status, 'AVAILABLE');
  assert.equal(acct1AfterCancel.assigned_order_ref, null);

  const auditRow = await prisma.accountingEvent.findFirst({
    where: { booking_ref: o2.order_ref, event_type: 'pool_account_released' }
  });
  assert.ok(auditRow, 'Auto-release should write pool_account_released audit log');
  assert.ok(auditRow.summary.includes(accts[1].slice(-4)));
  assert.ok(!auditRow.summary.includes(accts[1]), 'Audit log must NEVER contain full pool account number');
});
