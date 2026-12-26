// @ts-check
import prisma from '../../prismaClient.js';

/**
 * @typedef {import('./bookingHelpers.js').ApiRequest} ApiRequest
 * @typedef {import('./bookingHelpers.js').ApiResponse} ApiResponse
 */

/**
 * Fetch confirmed reservations and self-healed seat assignments for a session.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export const getSessionSeats = async (req, res) => {
  const { id } = req.params;

  try {
    const session = await prisma.session.findUnique({
      where: { id: parseInt(id, 10) }
    });

    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    const reservations = await prisma.reservation.findMany({
      where: { session_id: parseInt(id, 10), status: 'confirmed' },
      include: {
        user: {
          select: { name: true, phone: true }
        }
      }
    });

    // --- Self-Healing Mechanism ---
    const SEAT_REGEX = /^[AB][12]-[1-4]$/;
    const WAIT_REGEX = /^WAIT-\d+$/;
    /** @type {Set<string>} */
    const occupiedSeats = new Set();
    let maxWait = 0;

    for (const r of reservations) {
      if (r.assigned_seats && Array.isArray(r.assigned_seats)) {
        for (const s of r.assigned_seats) {
          if (WAIT_REGEX.test(s)) {
            const num = parseInt(s.split('-')[1], 10);
            if (num > maxWait) maxWait = num;
          }
        }
      }
    }

    let waitCounter = maxWait + 1;
    const healUpdates = [];

    for (let i = 0; i < reservations.length; i++) {
      const r = reservations[i];
      let isMissing = false;

      if (!r.assigned_seats || !Array.isArray(r.assigned_seats) || r.assigned_seats.length === 0) {
        isMissing = true;
      } else {
        for (const s of r.assigned_seats) {
          if (!SEAT_REGEX.test(s) && !WAIT_REGEX.test(s)) {
            isMissing = true;
            break;
          }
          if (occupiedSeats.has(s)) {
            isMissing = true; // Overlap detected! One of them must be pushed to wait.
            break;
          }
        }
      }

      if (isMissing) {
        /** @type {string[]} */
        const waitSeats = [];
        const paxCount = r.pax || 1;
        for (let j = 0; j < paxCount; j++) {
          waitSeats.push(`WAIT-${waitCounter++}`);
        }
        r.assigned_seats = waitSeats; // Update memory for current response
        healUpdates.push(
          prisma.reservation.updateMany({
            where: { booking_ref: r.booking_ref },
            data: { assigned_seats: waitSeats }
          })
        );
      } else {
        // Valid and no overlap, mark seats as occupied
        for (const s of r.assigned_seats) {
          occupiedSeats.add(s);
        }
      }
    }

    if (healUpdates.length > 0) {
      await prisma.$transaction(healUpdates);
      console.log(`Self-healed ${healUpdates.length} missing/overlapping reservations in session ${id}`);
    }
    // --- End Self-Healing ---

    const bookingRefs = [...new Set(reservations.map((r) => r.booking_ref))];
    const [allRelatedReservations, equipments] = await Promise.all([
      prisma.reservation.findMany({
        where: {
          booking_ref: { in: bookingRefs },
          status: 'confirmed'
        },
        include: {
          session: true
        }
      }),
      prisma.bookingEquipment.findMany({
        where: {
          booking_ref: { in: bookingRefs }
        }
      })
    ]);

    /** @type {Record<string, string>} */
    const endTimeMap = {};
    /** @type {Record<string, string>} */
    const attendanceMap = {};
    /** @type {Record<string, Date>} */
    const checkedInAtMap = {};
    /** @type {Record<string, string>} */
    const customerNoteMap = {};
    /** @type {Record<string, string>} */
    const adminNoteMap = {};

    allRelatedReservations.forEach((r) => {
      if (!endTimeMap[r.booking_ref] || r.session.end_time > endTimeMap[r.booking_ref]) {
        endTimeMap[r.booking_ref] = r.session.end_time;
      }
      if (r.attendance === 'checked_in') {
        attendanceMap[r.booking_ref] = 'checked_in';
      } else if (!attendanceMap[r.booking_ref] && r.attendance) {
        attendanceMap[r.booking_ref] = r.attendance;
      }
      if (r.checked_in_at) {
        if (!checkedInAtMap[r.booking_ref] || new Date(r.checked_in_at) < new Date(checkedInAtMap[r.booking_ref])) {
          checkedInAtMap[r.booking_ref] = r.checked_in_at;
        }
      }
      if (r.customer_note && !customerNoteMap[r.booking_ref]) {
        customerNoteMap[r.booking_ref] = r.customer_note;
      }
      if (r.admin_note && !adminNoteMap[r.booking_ref]) {
        adminNoteMap[r.booking_ref] = r.admin_note;
      }
    });

    // Auto-heal any desynced attendance records in database
    /** @type {string[]} */
    const desyncedRefs = [];
    allRelatedReservations.forEach((r) => {
      const targetAtt = attendanceMap[r.booking_ref];
      const targetTime = checkedInAtMap[r.booking_ref];
      if (targetAtt && (r.attendance !== targetAtt || (targetTime && !r.checked_in_at))) {
        desyncedRefs.push(r.booking_ref);
      }
    });
    if (desyncedRefs.length > 0) {
      const uniqueRefs = [...new Set(desyncedRefs)];
      for (const uRef of uniqueRefs) {
        prisma.reservation.updateMany({
          where: { booking_ref: uRef },
          data: {
            attendance: attendanceMap[uRef],
            checked_in_at: checkedInAtMap[uRef]
          }
        }).catch((err) => console.error('Failed to auto-heal attendance desync in getSessionSeats:', err));
      }
    }

    /** @type {Record<string, typeof equipments>} */
    const equipmentsMap = {};
    equipments.forEach((eq) => {
      if (!equipmentsMap[eq.booking_ref]) equipmentsMap[eq.booking_ref] = [];
      equipmentsMap[eq.booking_ref].push(eq);
    });

    const reservationsWithEndTime = reservations.map((r) => ({
      ...r,
      attendance: attendanceMap[r.booking_ref] || r.attendance,
      checked_in_at: checkedInAtMap[r.booking_ref] || r.checked_in_at,
      customer_note: customerNoteMap[r.booking_ref] || r.customer_note || null,
      admin_note: adminNoteMap[r.booking_ref] || r.admin_note || null,
      booking_end_time: endTimeMap[r.booking_ref] || session.end_time,
      equipments: equipmentsMap[r.booking_ref] || []
    }));

    return res.json({
      session,
      reservations: reservationsWithEndTime
    });
  } catch (error) {
    console.error('Error fetching session seats:', error);
    return res.status(500).json({ error: 'Failed to fetch session seats' });
  }
};
