// @ts-check
import prisma from '../../prismaClient.js';
import { activeUserWhere } from '../../utils/userQuery.js';
import { groupReservations } from './bookingHelpers.js';

/**
 * @typedef {import('./bookingHelpers.js').ApiRequest} ApiRequest
 * @typedef {import('./bookingHelpers.js').ApiResponse} ApiResponse
 */

/**
 * Admin Sidebar Navigation Live Badges
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export const getAdminNavBadges = async (req, res) => {
  try {
    const now = new Date();
    const taipeiDateStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(now);

    const startDate = new Date(`${taipeiDateStr}T00:00:00.000Z`);
    const endDate = new Date(startDate);
    endDate.setDate(endDate.getDate() + 1);

    const [
      todayReservations,
      pendingShopVerifyCount,
      arrivedShopCount,
      selfPrepayPendingVerifyCount,
      lineUnreadAgg,
      selfWorksPendingCount
    ] = await Promise.all([
      prisma.reservation.findMany({
        where: {
          status: 'confirmed',
          session: {
            session_date: {
              gte: startDate,
              lt: endDate
            }
          }
        },
        select: {
          booking_ref: true,
          attendance: true,
          is_paid: true
        }
      }),
      prisma.productOrder ? prisma.productOrder.count({
        where: {
          order_status: { not: 'cancelled' },
          payment_status: 'reported_pending_verify'
        }
      }).catch(() => 0) : Promise.resolve(0),
      prisma.productOrder ? prisma.productOrder.count({
        where: {
          order_status: 'arrived'
        }
      }).catch(() => 0) : Promise.resolve(0),
      prisma.bookingPrepay ? prisma.bookingPrepay.count({
        where: {
          status: { in: ['reported_pending_verify', 'mismatch'] },
          amount_due: { gt: 0 }
        }
      }).catch(() => 0) : Promise.resolve(0),
      prisma.lineConversation ? prisma.lineConversation.aggregate({
        _sum: { unread_count: true }
      }).catch(() => ({ _sum: { unread_count: 0 } })) : Promise.resolve({ _sum: { unread_count: 0 } }),
      prisma.selfServiceWork ? prisma.selfServiceWork.count({
        where: {
          session_date: startDate,
          status: 'pending'
        }
      }).catch(() => 0) : Promise.resolve(0)
    ]);

    /** @type {Map<string, { checked_in: boolean, is_paid: boolean }>} */
    const refMap = new Map();
    for (const r of todayReservations) {
      const existing = refMap.get(r.booking_ref) || { checked_in: false, is_paid: false };
      if (r.attendance === 'checked_in') existing.checked_in = true;
      if (r.is_paid) existing.is_paid = true;
      refMap.set(r.booking_ref, existing);
    }

    const todayTotalGroups = refMap.size;
    let todayPendingCheckin = 0;
    let todayUnpaid = 0;
    for (const val of refMap.values()) {
      if (!val.checked_in) todayPendingCheckin++;
      if (!val.is_paid) todayUnpaid++;
    }

    return res.json({
      today_total_groups: todayTotalGroups,
      today_pending_checkin: todayPendingCheckin,
      today_unpaid: todayUnpaid,
      shop_pending_verify: pendingShopVerifyCount,
      shop_arrived_unpicked: arrivedShopCount,
      self_prepay_pending_verify: selfPrepayPendingVerifyCount,
      line_unread_messages: lineUnreadAgg?._sum?.unread_count || 0,
      self_works_pending: selfWorksPendingCount || 0
    });
  } catch (error) {
    console.error('getAdminNavBadges error:', error);
    return res.json({
      today_total_groups: 0,
      today_pending_checkin: 0,
      today_unpaid: 0,
      shop_pending_verify: 0,
      shop_arrived_unpicked: 0,
      self_prepay_pending_verify: 0,
      line_unread_messages: 0,
      self_works_pending: 0
    });
  }
};

/**
 * Admin Universal Counter Quick Lookup (Reservations + Passes + Shop Preorders)
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export const adminQuickLookup = async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) {
    return res.json({ reservations: [], passes: [], shop_orders: [] });
  }

  try {
    const shortRefMatch = q.match(/^(?:BK-)?([0-9a-zA-Z]{4})-([0-9a-zA-Z]{4})$/i);
    const cleanRefPrefix = q.replace(/^BK-/i, '');
    /** @type {Array<Record<string, unknown>>} */
    const resOrConditions = [
      { booking_ref: { contains: q, mode: 'insensitive' } },
      { user: activeUserWhere({ name: { contains: q, mode: 'insensitive' } }) },
      { user: activeUserWhere({ phone: { contains: q } }) }
    ];
    if (cleanRefPrefix && cleanRefPrefix !== q) {
      resOrConditions.push({ booking_ref: { contains: cleanRefPrefix, mode: 'insensitive' } });
    }
    if (shortRefMatch) {
      resOrConditions.push({
        AND: [
          { booking_ref: { startsWith: shortRefMatch[1], mode: 'insensitive' } },
          { booking_ref: { endsWith: shortRefMatch[2], mode: 'insensitive' } }
        ]
      });
    }

    const [matchedRefRows, passes, shopOrders] = await Promise.all([
      prisma.reservation.findMany({
        where: { OR: resOrConditions },
        select: { booking_ref: true, created_at: true },
        orderBy: { created_at: 'desc' },
        take: 100
      }),
      prisma.userPass ? prisma.userPass.findMany({
        where: {
          OR: [
            { pass_code: { contains: q, mode: 'insensitive' } },
            { user: activeUserWhere({ name: { contains: q, mode: 'insensitive' } }) },
            { user: activeUserWhere({ phone: { contains: q } }) }
          ]
        },
        include: {
          user: {
            select: { id: true, name: true, phone: true }
          }
        },
        orderBy: { created_at: 'desc' },
        take: 10
      }).catch(() => []) : Promise.resolve([]),
      prisma.productOrder ? prisma.productOrder.findMany({
        where: {
          OR: [
            { order_ref: { contains: q, mode: 'insensitive' } },
            { remittance_last5: { contains: q } },
            { assigned_pool_account: { contains: q } },
            { user: activeUserWhere({ name: { contains: q, mode: 'insensitive' } }) },
            { user: activeUserWhere({ phone: { contains: q } }) }
          ]
        },
        include: {
          user: {
            select: { id: true, name: true, phone: true }
          },
          items: true
        },
        orderBy: { created_at: 'desc' },
        take: 10
      }).catch(() => []) : Promise.resolve([])
    ]);

    const bookingRefs = [...new Set(matchedRefRows.map((r) => r.booking_ref))].slice(0, 10);
    const [rawReservations, equipments] = bookingRefs.length > 0
      ? await Promise.all([
          prisma.reservation.findMany({
            where: { booking_ref: { in: bookingRefs } },
            include: {
              session: true,
              user: {
                select: { id: true, name: true, phone: true, line_user_id: true, line_display_name: true }
              }
            },
            orderBy: { created_at: 'desc' }
          }),
          prisma.bookingEquipment.findMany({ where: { booking_ref: { in: bookingRefs } } })
        ])
      : [[], []];

    /** @type {Record<string, typeof equipments>} */
    const equipmentsMap = {};
    equipments.forEach((eq) => {
      if (!equipmentsMap[eq.booking_ref]) equipmentsMap[eq.booking_ref] = [];
      equipmentsMap[eq.booking_ref].push(eq);
    });

    const groupedReservations = groupReservations(rawReservations, equipmentsMap);

    return res.json({
      reservations: groupedReservations,
      passes,
      shop_orders: shopOrders
    });
  } catch (error) {
    console.error('adminQuickLookup error:', error);
    return res.status(500).json({ error: '查詢失敗' });
  }
};
