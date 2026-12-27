// @ts-check
import prisma from '../../prismaClient.js';
import {
  buildBookingConfirmationFlex,
  buildBookingReminderFlex,
  buildSelfServiceTransferPendingFlex,
  buildSelfServiceFirstCheckinFlex
} from '../../utils/lineMessaging.js';
import { resolveLinePublicHttpsOrigin } from './publicOrigin.js';
import { earliestEntry, ironText } from '../../../../shared/selfService.js';
import { ensureKioskSetting } from '../selfService/prepayService.js';
import { resolveZoneForSeats } from '../kiosk/accessService.js';
import { toTaipeiDateString } from '../../../../shared/time.js';
import {
  dispatchWithReplyOrPush,
  getErrMessage,
  getErrStatus
} from './lineControllerHelpers.js';

/** @typedef {import('./lineControllerHelpers.js').LineAdminRequest} LineAdminRequest */

/**
 * POST /api/line/admin/conversations/:id/send-booking-card
 * Manually resend booking confirmation card or half-self-service 3-button check-in card.
 * @param {LineAdminRequest} req
 * @param {import('express').Response} res
 */
export const sendBookingCardToConversation = async (req, res) => {
  const convId = Number(req.params.id);
  if (!Number.isInteger(convId) || convId <= 0) {
    return res.status(400).json({ error: '無效的對話 ID' });
  }

  const bookingRef = String(req.body?.booking_ref || '').trim();
  const cardType = String(req.body?.card_type || '').trim();
  if (!bookingRef || !['confirm', 'self_checkin', 'reminder_1d', 'prepay'].includes(cardType)) {
    return res.status(422).json({ error: '請提供有效的 booking_ref 與 card_type（confirm、self_checkin、reminder_1d 或 prepay）' });
  }

  try {
    const conv = await prisma.lineConversation.findUnique({ where: { id: convId } });
    if (!conv) {
      return res.status(404).json({ error: '找不到此對話紀錄' });
    }

    const rows = await prisma.reservation.findMany({
      where: { booking_ref: bookingRef },
      include: {
        session: true,
        user: { select: { id: true, name: true, line_user_id: true } }
      }
    });
    if (rows.length === 0) {
      return res.status(404).json({ error: '找不到此預約單號' });
    }

    const sortedSess = rows.map((r) => r.session).filter(Boolean).sort((a, b) => a.start_time.localeCompare(b.start_time));
    const firstRes = rows[0];
    const targetUser = firstRes.user || { id: conv.user_id || null, name: conv.display_name || '貴賓', line_user_id: conv.line_user_id };
    const timeRange = sortedSess.length > 0 ? `${sortedSess[0].start_time}-${sortedSess[sortedSess.length - 1].end_time}` : '';
    const dateYmd = sortedSess[0]?.session_date ? toTaipeiDateString(sortedSess[0].session_date) : '';
    const isAllCancelled = rows.every((r) => r.status === 'cancelled');
    const isSelf = rows.some((r) => Boolean(r.is_self_service));

    /** @type {Array<Record<string, unknown>>} */
    let outgoingMessages = [];
    let cardTitle = '';
    let contentSummary = '';
    const httpsOrigin = resolveLinePublicHttpsOrigin(req);

    if (cardType === 'self_checkin') {
      const [kioskSetting, dailySetting, equips] = await Promise.all([
        ensureKioskSetting(prisma),
        dateYmd
          ? prisma.dailySetting.findUnique({ where: { date: new Date(`${dateYmd}T00:00:00.000Z`) } }).catch(() => null)
          : null,
        prisma.bookingEquipment.findMany({
          where: { booking_ref: bookingRef },
          select: { equipment_id: true, equipment_name_snapshot: true, quantity: true }
        })
      ]);

      /** @type {Map<string, number>} */
      const boardsByName = new Map();
      for (const eq of equips) {
        if (!eq || eq.equipment_id === 'bring_own') continue;
        const label = eq.equipment_name_snapshot || eq.equipment_id;
        boardsByName.set(label, (boardsByName.get(label) || 0) + (Number(eq.quantity) || 1));
      }
      const boards = Array.from(boardsByName.entries()).map(([name, quantity]) => ({ name, quantity }));
      const seats = Array.isArray(firstRes.assigned_seats) ? firstRes.assigned_seats : [];
      const zone = dateYmd ? await resolveZoneForSeats(prisma, new Date(`${dateYmd}T00:00:00.000Z`), seats) : '';
      const until = sortedSess[sortedSess.length - 1]?.end_time || '';
      const openAt = sortedSess[0] ? earliestEntry(sortedSess[0].start_time, kioskSetting?.early_minutes ?? 30) : '';
      const ironStr = dateYmd
        ? ironText({
            iron_mode: dailySetting?.iron_mode || 'today',
            iron_date: dailySetting?.iron_date,
            iron_time: dailySetting?.iron_time || null,
            date: dateYmd,
            today: toTaipeiDateString(new Date())
          })
        : '店員會在今天下午到店協助熨燙';

      const built = await buildSelfServiceFirstCheckinFlex(
        {
          booking_ref: bookingRef,
          session_date: dateYmd,
          seats,
          zone,
          open_at: openAt,
          until,
          iron_text: ironStr,
          boards
        },
        { force: true, httpsOrigin }
      );
      outgoingMessages = built.messages || [built.flexMessage];
      cardTitle = built.tpl.title;
      contentSummary = `半自助進場卡片（${bookingRef}）`;
    } else if (cardType === 'reminder_1d') {
      if (isAllCancelled) {
        return res.status(422).json({ error: '已取消的預約無法補發 24h 提醒卡片' });
      }
      const [globalSetting, kioskSetting, dailySetting] = await Promise.all([
        prisma.globalSetting.findUnique({
          where: { id: 1 },
          select: { store_address: true, store_hours_text: true }
        }).catch(() => null),
        ensureKioskSetting(prisma),
        isSelf && dateYmd
          ? prisma.dailySetting.findUnique({ where: { date: new Date(`${dateYmd}T00:00:00.000Z`) } }).catch(() => null)
          : null
      ]);

      const openAt = sortedSess[0] ? earliestEntry(sortedSess[0].start_time, kioskSetting?.early_minutes ?? 30) : '';
      const ironStr = isSelf && dateYmd
        ? ironText({
            iron_mode: dailySetting?.iron_mode || 'today',
            iron_date: dailySetting?.iron_date,
            iron_time: dailySetting?.iron_time || null,
            date: dateYmd,
            today: toTaipeiDateString(new Date())
          })
        : '';

      const built = await buildBookingReminderFlex(
        {
          booking_ref: bookingRef,
          is_self_service: isSelf,
          session_date: sortedSess[0]?.session_date || dateYmd,
          time_range: timeRange,
          pax: firstRes.pax || 1,
          open_at: openAt,
          iron_text: ironStr,
          store_address: globalSetting?.store_address || '',
          store_hours_text: globalSetting?.store_hours_text || ''
        },
        targetUser,
        { client: prisma, force: true, httpsOrigin }
      );
      outgoingMessages = built.messages || [built.flexMessage];
      cardTitle = built.tpl.title;
      contentSummary = `24h 進場提醒卡片（${bookingRef}）`;
    } else if (cardType === 'prepay') {
      const prepay = await prisma.bookingPrepay.findUnique({ where: { booking_ref: bookingRef } });
      if (isAllCancelled || !isSelf || !prepay || !['pending_payment', 'reported_pending_verify', 'mismatch'].includes(prepay.status)) {
        return res.status(422).json({ error: '此預約目前沒有待付款或需補匯的半自助預付紀錄' });
      }
      const built = await buildSelfServiceTransferPendingFlex(
        {
          booking_ref: bookingRef,
          session_date: sortedSess[0]?.session_date || dateYmd,
          time_range: timeRange,
          amount_due: prepay.amount_due,
          deadline_at: prepay.deadline_at
        },
        targetUser,
        { client: prisma, force: true, httpsOrigin }
      );
      outgoingMessages = built.messages || [built.flexMessage];
      cardTitle = built.tpl.title;
      contentSummary = `匯款通知卡片（${bookingRef}）`;
    } else {
      const equips = await prisma.bookingEquipment.findMany({
        where: { booking_ref: bookingRef },
        select: { equipment_id: true, equipment_name_snapshot: true, quantity: true }
      });
      /** @type {Map<string, number>} */
      const qtyByName = new Map();
      for (const eq of equips) {
        if (!eq || eq.equipment_id === 'bring_own') continue;
        const label = eq.equipment_name_snapshot || eq.equipment_id;
        qtyByName.set(label, (qtyByName.get(label) || 0) + (Number(eq.quantity) || 1));
      }
      const equipmentSummary = Array.from(qtyByName.entries()).map(([n, q]) => `${n}×${q}`).join(' + ');

      const built = await buildBookingConfirmationFlex(
        {
          booking_ref: bookingRef,
          session_date: sortedSess[0]?.session_date,
          time_range: timeRange,
          pax: firstRes.pax,
          equipment_summary: equipmentSummary,
          total_amount: firstRes.total_amount
        },
        targetUser,
        { force: true, httpsOrigin }
      );
      outgoingMessages = built.messages || [built.flexMessage];
      cardTitle = built.tpl.title;
      contentSummary = `重送預約憑證（${bookingRef}）`;
    }

    const meta = {
      isAuto: false,
      eventType: 'manual_booking_card',
      messageType: 'flex',
      lineUserId: conv.line_user_id,
      userId: conv.user_id || targetUser?.id || null,
      conversationId: conv.id,
      bookingRef,
      title: cardTitle,
      content: contentSummary,
      payloadSummaryJson: {
        text: null,
        images: [],
        flex_title: cardTitle,
        booking_ref: bookingRef,
        card_type: cardType
      },
      staffId: req.user?.id || null,
      staffName: req.user?.name || '管理員'
    };

    const dispatchResult = await dispatchWithReplyOrPush(conv, outgoingMessages, meta);
    const latestLog = await prisma.lineMessageLog.findFirst({
      where: { conversation_id: conv.id, direction: 'outbound' },
      orderBy: { id: 'desc' }
    });

    res.json({
      ok: true,
      delivery_mode: dispatchResult.deliveryMode,
      fallback_from_reply: dispatchResult.fallbackFromReply,
      log: latestLog
    });
  } catch (err) {
    console.error('[lineController] sendBookingCardToConversation error:', err);
    res.status(getErrStatus(err) || 500).json({ error: getErrMessage(err, '發送卡片失敗') });
  }
};
