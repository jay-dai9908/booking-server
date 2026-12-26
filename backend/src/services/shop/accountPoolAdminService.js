// @ts-check
import prisma from '../../prismaClient.js';
import { releasePoolAccount } from '../selfService/poolAccountService.js';
import auditService from '../audit/auditService.js';
import { isSafeHttpUrl, safeHttpUrl } from '../../../../shared/safeUrl.js';
import { getAdminDeviceInfo } from '../../utils/deviceParser.js';
import { diffFields } from '../audit/settingAudit.js';

/** @typedef {import('express').Request & { user?: { id?: number | null; name?: string | null } }} AdminReq */
/** @typedef {{ status?: number; message?: string }} HttpLikeError */

/**
 * Admin: Manually release held pool account from a cancelled order after verifying no incoming remittance
 * @param {AdminReq} req
 * @param {import('express').Response} res
 */
export const releaseOrderPoolAccount = async (req, res) => {
  const orderId = parseInt(String(req.params.id), 10);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return res.status(400).json({ error: '訂單編號格式不正確' });
  }
  const cleanNote = String(req.body?.note || '').trim();
  if (!cleanNote) {
    return res.status(422).json({ error: '請填寫查帳無入帳之釋放說明' });
  }

  const staffName = req.user?.name || '管理員';
  const staffId = req.user?.id || null;
  const deviceInfo = getAdminDeviceInfo(req);

  try {
    const txResult = await prisma.$transaction(async (tx) => {
      const locked = /** @type {Array<{ id: number; order_ref: string; order_status: string; payment_status: string; assigned_pool_account: string | null }>} */ (
        await tx.$queryRaw`
          SELECT id, order_ref, order_status, payment_status, assigned_pool_account
          FROM "ProductOrder"
          WHERE id = ${orderId}
          FOR UPDATE
        `
      );
      const order = locked?.[0];
      if (!order) {
        return { errorStatus: 404, errorBody: { error: '找不到該筆訂單' } };
      }
      if (order.order_status !== 'cancelled') {
        return { errorStatus: 409, errorBody: { error: '僅已取消的訂單可手動釋放收款帳號' } };
      }
      if (!order.assigned_pool_account) {
        return { errorStatus: 409, errorBody: { error: '此訂單沒有綁定收款帳號' } };
      }

      const released = await releasePoolAccount(tx, {
        accountNumber: order.assigned_pool_account,
        orderRef: order.order_ref
      });
      if (!released || released.count === 0) {
        return { errorStatus: 409, errorBody: { error: '此訂單的收款帳號已釋放或已入帳' } };
      }

      const last4 = String(order.assigned_pool_account).slice(-4);
      await auditService.log(tx, {
        booking_ref: order.order_ref,
        event_type: 'pool_account_released',
        category: 'shop',
        summary: `手動釋放訂單 #${order.order_ref} 保留中帳號末四碼 ${last4}`,
        reason: cleanNote,
        staff_name: staffName,
        staff_id: staffId,
        device_id: deviceInfo.device_id,
        device_label: deviceInfo.device_label
      });

      return { ok: true, order_ref: order.order_ref, account_last4: last4 };
    });

    if (txResult.errorStatus) {
      return res.status(txResult.errorStatus).json(txResult.errorBody);
    }

    return res.json({
      message: `已確認無入帳並釋放帳號（末四碼 ${txResult.account_last4}）回帳號池`,
      ...txResult
    });
  } catch (error) {
    console.error('releaseOrderPoolAccount error:', error);
    return res.status(500).json({ error: '釋放收款帳號失敗' });
  }
};

/**
 * Admin: One-Time Account Pool Management
 * @param {import('express').Request} _req
 * @param {import('express').Response} res
 */
export const getAdminAccountPool = async (_req, res) => {
  try {
    const pool = await prisma.oneTimeAccountPool.findMany({
      orderBy: [{ status: 'asc' }, { id: 'desc' }]
    });

    const summary = {
      total: pool.length,
      available: pool.filter((p) => p.status === 'AVAILABLE').length,
      assigned: pool.filter((p) => p.status === 'ASSIGNED').length,
      used: pool.filter((p) => p.status === 'USED').length,
      void: pool.filter((p) => p.status === 'VOID').length
    };

    res.json({ pool, summary });
  } catch (error) {
    console.error('getAdminAccountPool error:', error);
    res.status(500).json({ error: '獲取帳號池失敗' });
  }
};

/**
 * @param {AdminReq} req
 * @param {import('express').Response} res
 */
export const batchImportAccountPool = async (req, res) => {
  const { text_lines, payment_method_code = 'ctbc_pool', bank_code = '822', note = null } = req.body;
  if (!text_lines || !String(text_lines).trim()) {
    return res.status(400).json({ error: '請輸入欲匯入的帳號文字' });
  }

  const staffName = req.user?.name || '門市人員';
  const staffId = req.user?.id || null;
  const deviceInfo = getAdminDeviceInfo(req);

  try {
    const rawLines = String(text_lines).split('\n');

    const { addedCount, skippedCount, invalid_url_lines } = await prisma.$transaction(async (tx) => {
      let added = 0;
      let skipped = 0;
      /** @type {number[]} */
      const invalidUrls = [];
      /** @type {string[]} */
      const addedLast4 = [];

      for (let i = 0; i < rawLines.length; i += 1) {
        const lineNo = i + 1;
        const line = rawLines[i].trim();
        if (!line) continue;

        const parts = line.split(/[,\t]/).map((s) => s.trim());
        const account = parts[0];
        const rawUrl = parts[1] || '';
        const customNote = parts[2] || note || null;

        if (!account) continue;

        if (rawUrl && !isSafeHttpUrl(rawUrl)) {
          skipped++;
          invalidUrls.push(lineNo);
          continue;
        }
        const url = rawUrl ? safeHttpUrl(rawUrl, null) : null;

        const existing = await tx.oneTimeAccountPool.findUnique({
          where: { account_number: account }
        });

        if (existing) {
          skipped++;
          continue;
        }

        await tx.oneTimeAccountPool.create({
          data: {
            payment_method_code,
            bank_code,
            bank_name: '中國信託（社群收款專屬帳號）',
            account_number: account,
            payment_url: url,
            note: customNote,
            status: 'AVAILABLE'
          }
        });
        added++;
        addedLast4.push(`****${String(account).slice(-4)}`);
      }

      if (added > 0) {
        await auditService.log(tx, {
          event_type: 'pool_account_imported',
          category: 'shop',
          target_type: 'account_pool',
          target_ref: payment_method_code,
          summary: `匯入 ${added} 組一次性帳號（略過 ${skipped} 組）`,
          after_json: {
            payment_method_code,
            added_count: added,
            skipped_count: skipped,
            last4_list: addedLast4
          },
          staff_name: staffName,
          staff_id: staffId,
          device_id: deviceInfo.device_id,
          device_label: deviceInfo.device_label
        });
      }

      return { addedCount: added, skippedCount: skipped, invalid_url_lines: invalidUrls };
    });

    res.json({
      message: `匯入完成！成功新增 ${addedCount} 組帳號，略過 ${skippedCount} 組。`,
      addedCount,
      skippedCount,
      invalid_url_lines
    });
  } catch (error) {
    console.error('batchImportAccountPool error:', error);
    res.status(500).json({ error: '批次匯入帳號池失敗' });
  }
};

/**
 * @param {AdminReq} req
 * @param {import('express').Response} res
 */
export const updateAccountPoolItem = async (req, res) => {
  const { id } = req.params;
  const { status, note, payment_url } = req.body;

  if (payment_url !== undefined && payment_url !== null) {
    if (typeof payment_url !== 'string' || (payment_url.trim() && !isSafeHttpUrl(payment_url))) {
      return res.status(422).json({ code: 'INVALID_URL', error: '網址必須以 http:// 或 https:// 開頭' });
    }
  }

  const staffName = req.user?.name || '門市人員';
  const staffId = req.user?.id || null;
  const deviceInfo = getAdminDeviceInfo(req);

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const poolId = parseInt(String(id), 10);
      const before = await tx.oneTimeAccountPool.findUnique({ where: { id: poolId } });
      if (!before) {
        /** @type {HttpLikeError & Error} */
        const err = new Error('找不到該帳號項目');
        err.status = 404;
        throw err;
      }

      const row = await tx.oneTimeAccountPool.update({
        where: { id: poolId },
        data: {
          ...(status ? { status } : {}),
          ...(note !== undefined ? { note } : {}),
          ...(payment_url !== undefined ? { payment_url: safeHttpUrl(payment_url, null) } : {})
        }
      });

      const last4 = String(row.account_number || '').slice(-4);
      const { beforeChanged, afterChanged, changedKeys } = diffFields(
        { status: before.status, note: before.note, payment_url: before.payment_url },
        { status: row.status, note: row.note, payment_url: row.payment_url }
      );

      if (changedKeys.length > 0) {
        await auditService.log(tx, {
          event_type: 'pool_account_updated',
          category: 'shop',
          target_type: 'account_pool',
          target_ref: last4,
          summary: `修改帳號池 ****${last4}（${changedKeys.join('、')}）`,
          before_json: beforeChanged,
          after_json: afterChanged,
          staff_name: staffName,
          staff_id: staffId,
          device_id: deviceInfo.device_id,
          device_label: deviceInfo.device_label
        });
      }

      return row;
    });
    res.json({ message: '帳號資訊已更新', item: updated });
  } catch (error) {
    const httpErr = /** @type {HttpLikeError} */ (error);
    if (httpErr?.status) return res.status(httpErr.status).json({ error: httpErr.message });
    res.status(500).json({ error: '更新帳號失敗' });
  }
};
