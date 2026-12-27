// @ts-check
import prisma from '../../prismaClient.js';
import { resolveLinePublicHttpsOrigin } from './publicOrigin.js';
import { toTaipeiDateString } from '../../../../shared/time.js';
import { computeReplyWindowState, getErrCode } from './lineControllerHelpers.js';

/**
 * GET /api/line/admin/conversations/:id/messages
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export const getLineConversationMessages = async (req, res) => {
  const convId = Number(req.params.id);
  if (!Number.isInteger(convId) || convId <= 0) {
    return res.status(400).json({ error: '無效的對話 ID' });
  }

  try {
    const conv = await prisma.lineConversation.findUnique({ where: { id: convId } });
    if (!conv) {
      return res.status(404).json({ error: '找不到此對話紀錄' });
    }

    const [messages, user] = await Promise.all([
      prisma.lineMessageLog.findMany({
        where: { conversation_id: convId },
        orderBy: { created_at: 'asc' },
        take: 200
      }),
      conv.user_id
        ? prisma.user.findUnique({
            where: { id: conv.user_id },
            select: {
              id: true,
              name: true,
              phone: true,
              line_display_name: true,
              line_picture_url: true,
              is_staff_account: true,
              is_blacklisted: true,
              notes: true,
              created_at: true
            }
          })
        : prisma.user.findUnique({
            where: { line_user_id: conv.line_user_id },
            select: {
              id: true,
              name: true,
              phone: true,
              line_display_name: true,
              line_picture_url: true,
              is_staff_account: true,
              is_blacklisted: true,
              notes: true,
              created_at: true
            }
          })
    ]);

    /** @type {Array<Record<string, unknown>>} */
    let recentBookings = [];
    /** @type {Array<Record<string, unknown>>} */
    let recentOrders = [];
    if (user?.id) {
      const [resRows, orderRows] = await Promise.all([
        prisma.reservation.findMany({
          where: { user_id: user.id },
          include: { session: { select: { session_date: true, start_time: true, end_time: true } } },
          orderBy: [{ session: { session_date: 'desc' } }, { created_at: 'desc' }],
          take: 60
        }),
        prisma.productOrder.findMany({
          where: { user_id: user.id },
          select: {
            id: true,
            order_ref: true,
            order_status: true,
            payment_status: true,
            total_amount: true,
            created_at: true
          },
          orderBy: { created_at: 'desc' },
          take: 5
        })
      ]);

      /** @type {Map<string, typeof resRows>} */
      const grouped = new Map();
      for (const r of resRows) {
        if (!r.booking_ref) continue;
        const bucket = grouped.get(r.booking_ref) || [];
        bucket.push(r);
        grouped.set(r.booking_ref, bucket);
      }

      const refs = Array.from(grouped.keys());
      const prepayRows = refs.length > 0
        ? await prisma.bookingPrepay.findMany({
            where: { booking_ref: { in: refs } },
            select: {
              booking_ref: true,
              status: true,
              payment_method_code: true,
              verified_at: true,
              settled_at: true,
              remittance_last5: true,
              deadline_at: true,
              amount_due: true,
              total_amount: true
            }
          }).catch(() => [])
        : [];
      const prepayMap = new Map(prepayRows.map((p) => [p.booking_ref, p]));

      const aggregated = [];
      for (const [ref, rows] of grouped.entries()) {
        const sortedSessions = rows
          .map((r) => r.session)
          .filter(Boolean)
          .sort((a, b) => String(a.start_time || '').localeCompare(String(b.start_time || '')));
        const firstSess = sortedSessions[0] || null;
        const lastSess = sortedSessions[sortedSessions.length - 1] || null;
        const activeRow = rows.find((r) => r.status !== 'cancelled') || rows[0];
        const bp = prepayMap.get(ref) || null;
        const isCheckedIn = rows.some((r) => r.attendance === 'checked_in' || Boolean(r.checked_in_at));
        const checkedInAt = rows.find((r) => r.checked_in_at)?.checked_in_at || null;
        const effectiveStatus = rows.some((r) => r.status === 'confirmed') ? 'confirmed' : activeRow.status;

        aggregated.push({
          booking_ref: ref,
          date: firstSess?.session_date ? toTaipeiDateString(firstSess.session_date) : '',
          start_time: firstSess?.start_time || '',
          end_time: lastSess?.end_time || '',
          session_count: sortedSessions.length || rows.length,
          pax: activeRow.pax,
          status: effectiveStatus,
          attendance: isCheckedIn ? 'checked_in' : (activeRow.attendance || null),
          checked_in_at: checkedInAt,
          is_checked_in: isCheckedIn,
          billing_status: activeRow.billing_status || null,
          is_paid: Boolean(activeRow.is_paid),
          is_self_service: rows.some((r) => Boolean(r.is_self_service)),
          total_amount: activeRow.amount_due ?? activeRow.total_amount ?? bp?.total_amount ?? null,
          notes: activeRow.admin_note || activeRow.customer_note || null,
          created_at: activeRow.created_at,
          prepay: bp
            ? {
                status: bp.status,
                payment_method: bp.payment_method_code || null,
                payment_method_code: bp.payment_method_code || null,
                paid_at: bp.verified_at || bp.settled_at || null,
                transfer_last5: bp.remittance_last5 || null,
                deadline_at: bp.deadline_at || null,
                amount_due: bp.amount_due ?? null,
                total_amount: bp.total_amount ?? null
              }
            : null
        });
      }

      const todayYmd = toTaipeiDateString(new Date());
      /**
       * @param {(typeof aggregated)[number]} b
       * @returns {boolean}
       */
      const isUpcomingActive = (b) =>
        b.status !== 'cancelled' &&
        b.date >= todayYmd &&
        b.attendance !== 'completed' &&
        b.attendance !== 'no_show';

      const upcomingList = aggregated
        .filter(isUpcomingActive)
        .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.start_time || '').localeCompare(b.start_time || ''));
      const pastOrCancelledList = aggregated
        .filter((b) => !isUpcomingActive(b))
        .sort((a, b) =>
          (b.date || '').localeCompare(a.date || '') ||
          (b.start_time || '').localeCompare(a.start_time || '') ||
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );

      recentBookings = [...upcomingList, ...pastOrCancelledList].slice(0, 8);
      recentOrders = orderRows;
    }

    const win = computeReplyWindowState(conv.last_reply_token_at, conv.last_reply_token);

    res.json({
      conversation: {
        ...conv,
        ...win
      },
      user: user || null,
      messages,
      recent_bookings: recentBookings,
      recent_orders: recentOrders,
      public_https_origin: resolveLinePublicHttpsOrigin(req)
    });
  } catch (err) {
    console.error('[lineController] getLineConversationMessages error:', err);
    res.status(500).json({ error: '無法載入訊息內容' });
  }
};

/**
 * POST /api/line/admin/conversations/:id/read
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export const markLineConversationRead = async (req, res) => {
  const convId = Number(req.params.id);
  if (!Number.isInteger(convId) || convId <= 0) {
    return res.status(400).json({ error: '無效的對話 ID' });
  }
  try {
    await prisma.lineConversation.update({
      where: { id: convId },
      data: { unread_count: 0 }
    });
    res.json({ ok: true });
  } catch (err) {
    if (getErrCode(err) === 'P2025') {
      return res.status(404).json({ error: '找不到此對話紀錄' });
    }
    console.error('[lineController] markLineConversationRead error:', err);
    res.status(500).json({ error: '標記已讀失敗' });
  }
};

/**
 * POST /api/line/admin/conversations/:id/unread
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export const markLineConversationUnread = async (req, res) => {
  const convId = Number(req.params.id);
  if (!Number.isInteger(convId) || convId <= 0) {
    return res.status(400).json({ error: '無效的對話 ID' });
  }
  try {
    const existing = await prisma.lineConversation.findUnique({
      where: { id: convId },
      select: { id: true, unread_count: true }
    });
    if (!existing) {
      return res.status(404).json({ error: '找不到此對話紀錄' });
    }
    const updated = await prisma.lineConversation.update({
      where: { id: convId },
      data: { unread_count: Math.max(1, Number(existing.unread_count || 0)) }
    });
    res.json({ ok: true, unread_count: updated.unread_count });
  } catch (err) {
    console.error('[lineController] markLineConversationUnread error:', err);
    res.status(500).json({ error: '標記未讀失敗' });
  }
};

/**
 * POST /api/line/admin/conversations/read-all
 * @param {import('express').Request} _req
 * @param {import('express').Response} res
 */
export const markAllLineConversationsRead = async (_req, res) => {
  try {
    const result = await prisma.lineConversation.updateMany({
      where: { unread_count: { gt: 0 } },
      data: { unread_count: 0 }
    });
    res.json({ ok: true, updated_count: result.count || 0 });
  } catch (err) {
    console.error('[lineController] markAllLineConversationsRead error:', err);
    res.status(500).json({ error: '全部標記已讀失敗' });
  }
};
