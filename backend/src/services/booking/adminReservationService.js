// @ts-check
import prisma from '../../prismaClient.js';
import { toTaipeiDateString } from '../../../../shared/time.js';
import { activeUserWhere } from '../../utils/userQuery.js';
import { getEffectiveDailyRates, recalculateReservationTotal } from './pricingService.js';
import { groupReservations } from './bookingHelpers.js';

export { adminCreateReservation } from './adminCreateReservationService.js';
export { getAdminNavBadges, adminQuickLookup } from './adminReservationLookupService.js';

/**
 * @typedef {import('./bookingHelpers.js').ApiRequest} ApiRequest
 * @typedef {import('./bookingHelpers.js').ApiResponse} ApiResponse
 */

/**
 * Fetch paginated admin reservations with scope/status filters and summary counts.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export const getAdminReservations = async (req, res) => {
  try {
    const page = parseInt(String(req.query.page), 10) || 1;
    const limit = parseInt(String(req.query.limit), 10) || 20;
    const search = (req.query.search || '').trim();
    const scopeParam = req.query.scope || '';
    const month = req.query.month;
    const date = req.query.date;
    const statusFilter = (req.query.status || 'all').trim();

    const resolvedScope = ['day', 'month', 'all'].includes(scopeParam)
      ? scopeParam
      : (date ? 'day' : 'month');

    /** @type {Record<string, unknown>} */
    const whereClause = {};
    /** @type {string | null} */
    let rangeNote = null;

    if (resolvedScope === 'day') {
      const targetDay = date || toTaipeiDateString(new Date());
      const startDate = new Date(`${targetDay}T00:00:00.000Z`);
      const endDate = new Date(startDate);
      endDate.setDate(endDate.getDate() + 1);
      whereClause.session = {
        session_date: {
          gte: startDate,
          lt: endDate
        }
      };
    } else if (resolvedScope === 'all') {
      if (!search) {
        const todayStr = toTaipeiDateString(new Date());
        const cutoff = new Date(`${todayStr}T00:00:00.000Z`);
        cutoff.setUTCMonth(cutoff.getUTCMonth() - 12);
        whereClause.session = {
          session_date: { gte: cutoff }
        };
        rangeNote = '最近 12 個月';
      }
    } else {
      const targetMonth = month || toTaipeiDateString(new Date()).slice(0, 7);
      const startDate = new Date(`${targetMonth}-01T00:00:00.000Z`);
      const endDate = new Date(startDate);
      endDate.setMonth(endDate.getMonth() + 1);
      whereClause.session = {
        session_date: {
          gte: startDate,
          lt: endDate
        }
      };
    }

    if (search) {
      const shortRefMatch = search.match(/^(?:BK-)?([0-9a-fA-F]{4})-([0-9a-fA-F]{4})$/i);
      const cleanRefPrefix = search.replace(/^BK-/i, '');
      /** @type {Array<Record<string, unknown>>} */
      const orConditions = [
        { booking_ref: { contains: search, mode: 'insensitive' } },
        { user: activeUserWhere({ name: { contains: search, mode: 'insensitive' } }) },
        { user: activeUserWhere({ phone: { contains: search } }) },
        { customer_note: { contains: search, mode: 'insensitive' } },
        { admin_note: { contains: search, mode: 'insensitive' } }
      ];
      if (cleanRefPrefix && cleanRefPrefix !== search) {
        orConditions.push({ booking_ref: { contains: cleanRefPrefix, mode: 'insensitive' } });
      }
      if (shortRefMatch) {
        orConditions.push({
          AND: [
            { booking_ref: { startsWith: shortRefMatch[1], mode: 'insensitive' } },
            { booking_ref: { endsWith: shortRefMatch[2], mode: 'insensitive' } }
          ]
        });
      }
      whereClause.OR = orConditions;
    }

    const baseScopeWhere = { ...whereClause };
    if (statusFilter === 'archived') {
      whereClause.archived_at = { not: null };
    } else {
      whereClause.archived_at = null;
    }

    const archivedBookingRefs = await prisma.reservation.findMany({
      where: { ...baseScopeWhere, archived_at: { not: null } },
      distinct: ['booking_ref'],
      select: { booking_ref: true }
    });

    const reservations = await prisma.reservation.findMany({
      where: whereClause,
      include: {
        session: true,
        user: {
          select: { id: true, name: true, phone: true, line_user_id: true, line_display_name: true, line_picture_url: true }
        }
      },
      orderBy: {
        created_at: 'desc'
      }
    });

    const bookingRefs = [...new Set(reservations.map((r) => r.booking_ref))];
    const equipments = await prisma.bookingEquipment.findMany({
      where: { booking_ref: { in: bookingRefs } }
    });
    /** @type {Record<string, typeof equipments>} */
    const equipmentsMap = {};
    equipments.forEach((eq) => {
      if (!equipmentsMap[eq.booking_ref]) equipmentsMap[eq.booking_ref] = [];
      equipmentsMap[eq.booking_ref].push(eq);
    });

    let grouped = groupReservations(reservations, equipmentsMap);

    const prepays = bookingRefs.length
      ? await prisma.bookingPrepay.findMany({
          where: { booking_ref: { in: bookingRefs } },
          select: {
            booking_ref: true,
            status: true,
            amount_due: true,
            pass_persons: true,
            remittance_last5: true,
            deadline_at: true
          }
        })
      : [];
    const prepayByRef = new Map(prepays.map((p) => [p.booking_ref, p]));
    grouped = grouped.map((g) => ({
      ...g,
      prepay: prepayByRef.get(String(g.booking_ref)) || null
    }));

    grouped.sort((a, b) => {
      const aDate = /** @type {Date} */ (a.session_date);
      const bDate = /** @type {Date} */ (b.session_date);
      if (aDate > bDate) return 1;
      if (aDate < bDate) return -1;
      return String(a.start_time).localeCompare(String(b.start_time));
    });

    let total_daily_revenue = 0;
    if (date && !search) {
      total_daily_revenue = grouped.reduce((sum, r) => {
        if (r.status === 'confirmed' && r.is_paid && r.total_amount) {
          return sum + Number(r.total_amount);
        }
        return sum;
      }, 0);
    }

    const counts = {
      all: statusFilter === 'archived' ? 0 : grouped.length,
      pending_checkin: 0,
      checked_in: 0,
      unpaid: 0,
      partial: 0,
      paid: 0,
      refund: 0,
      cancelled: 0,
      archived: archivedBookingRefs.length
    };
    /**
     * @param {Record<string, unknown>} r
     * @returns {string}
     */
    const classifyBillingKey = (r) => {
      const billing = /** @type {Record<string, unknown> | undefined} */ (r.billing);
      if (r.has_refund || billing?.has_refund) return 'refund';
      const bs = billing?.status || r.billing_status;
      if (bs === 'waived') return 'waived';
      if (bs === 'paid' || r.is_paid) return 'paid';
      const paidPersons = Number(billing?.paid_persons ?? r.paid_persons ?? 0);
      const totalPax = Number(r.pax || 1);
      if (bs === 'partial' || (paidPersons > 0 && paidPersons < totalPax)) return 'partial';
      if (bs === 'pending') return 'pending';
      return 'unpaid';
    };

    if (statusFilter !== 'archived') {
      for (const r of grouped) {
        if (r.status === 'cancelled') {
          counts.cancelled += 1;
        } else {
          if (r.attendance === 'checked_in') counts.checked_in += 1;
          else counts.pending_checkin += 1;
          const bk = classifyBillingKey(r);
          if (bk === 'unpaid') counts.unpaid += 1;
          else if (bk === 'partial') counts.partial += 1;
          else if (bk === 'paid') counts.paid += 1;
          if (bk === 'refund' || r.has_refund) counts.refund += 1;
        }
      }
    }

    const statusFiltered = (statusFilter === 'all' || statusFilter === 'archived')
      ? grouped
      : grouped.filter((r) => {
          if (statusFilter === 'cancelled') return r.status === 'cancelled';
          if (r.status === 'cancelled') return false;
          if (statusFilter === 'pending_checkin') return r.attendance !== 'checked_in';
          if (statusFilter === 'checked_in') return r.attendance === 'checked_in';
          const bk = classifyBillingKey(r);
          if (statusFilter === 'refund') return bk === 'refund' || Boolean(r.has_refund);
          return bk === statusFilter;
        });

    const total = statusFiltered.length;
    const totalPages = Math.ceil(total / limit);
    const paginatedData = statusFiltered.slice((page - 1) * limit, page * limit);

    return res.json({
      data: paginatedData,
      total,
      page,
      totalPages,
      total_daily_revenue,
      scope: resolvedScope,
      range_note: rangeNote,
      counts
    });
  } catch (error) {
    console.error('Error fetching reservations:', error);
    return res.status(500).json({ error: 'Failed to fetch reservations' });
  }
};

/**
 * Fetch detailed reservation info for admin view (with auto-recalculation and attendance heal).
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export const getAdminReservationDetails = async (req, res) => {
  const { booking_ref } = req.params;
  try {
    const reservations = await prisma.reservation.findMany({
      where: { booking_ref },
      include: {
        session: true,
        user: { select: { id: true, name: true, phone: true, line_user_id: true, line_display_name: true, line_picture_url: true } }
      },
      orderBy: { created_at: 'desc' }
    });
    if (reservations.length === 0) {
      return res.status(404).json({ error: 'Reservation not found' });
    }

    const eqRecords = await prisma.bookingEquipment.findMany({ where: { booking_ref } });

    await recalculateReservationTotal(prisma, booking_ref);

    const refreshedReservations = await prisma.reservation.findMany({
      where: { booking_ref },
      include: {
        session: true,
        user: { select: { id: true, name: true, phone: true, line_user_id: true, line_display_name: true, line_picture_url: true } }
      },
      orderBy: { created_at: 'desc' }
    });

    const sessionDate = refreshedReservations[0].session.session_date;
    const pricingInfo = await getEffectiveDailyRates(prisma, sessionDate);

    const [prepay, paymentCount, prepayCount] = await Promise.all([
      prisma.bookingPrepay.findUnique({ where: { booking_ref } }),
      prisma.payment.count({ where: { booking_ref } }),
      prisma.bookingPrepay.count({ where: { booking_ref } })
    ]);

    const equipmentsMap = { [booking_ref]: eqRecords };
    const grouped = groupReservations(refreshedReservations, equipmentsMap);
    const firstGrouped = grouped[0];
    /** @type {Record<string, unknown>} */
    const result = {
      ...firstGrouped,
      prepay: prepay || null,
      pricing_info: pricingInfo,
      can_permanent_delete:
        refreshedReservations.every((r) => r.status === 'cancelled') &&
        paymentCount === 0 &&
        prepayCount === 0
    };

    if (result && result.attendance) {
      const needsSync = refreshedReservations.some(
        (r) => r.attendance !== result.attendance || (result.checked_in_at && !r.checked_in_at)
      );
      if (needsSync) {
        prisma.reservation.updateMany({
          where: { booking_ref },
          data: {
            attendance: String(result.attendance),
            checked_in_at: /** @type {Date | null} */ (result.checked_in_at)
          }
        }).catch((e) => console.error('Error auto-healing reservation details attendance:', e));
      }
    }

    return res.json(result);
  } catch (error) {
    console.error('Error fetching reservation details:', error);
    return res.status(500).json({ error: 'Failed to fetch reservation details' });
  }
};
