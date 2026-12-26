// @ts-check
import { Prisma } from '@prisma/client';
import crypto from 'crypto';
import prisma from '../../prismaClient.js';
import { lockDaySessionsAndSeats } from '../seating/layoutService.js';
import { applyCheckInRecords } from '../floor/checkInService.js';
import { calculateEquipmentChargeableHours } from '../../utils/equipmentPricing.js';
import { getBookingBill, buildInitialDraft } from '../billing/billService.js';
import { resolveEquipmentTerms } from '../../../../shared/selfService.js';
import { computeDayInfo } from '../../../../shared/dayType.js';
import { toTaipeiDateString } from '../../../../shared/time.js';
import { assertDateBookable } from '../calendar/sessionFilters.js';
import { isPlainString } from '../../utils/phone.js';
import { activeUserWhere } from '../../utils/userQuery.js';
import displayBus from '../display/displayBus.js';
import { calculateTotalAmount, getEffectiveDailyRates } from './pricingService.js';
import { asServiceError, computeBookedHours, isTestEnv, txAsDb } from './bookingHelpers.js';
import { resolveAdminCreateSeatsTx } from './adminCreateSeatHelper.js';

/**
 * @typedef {import('./bookingHelpers.js').ApiRequest} ApiRequest
 * @typedef {import('./bookingHelpers.js').ApiResponse} ApiResponse
 */

/**
 * Create an administrative or walk-in reservation.
 * @param {ApiRequest} req
 * @param {ApiResponse} res
 */
export const adminCreateReservation = async (req, res) => {
  const body = req.body || {};
  const { session_ids: rawSessionIds, pax, name, phone, forceSplit, isForceWait, isWalkIn, is_walk_in, attendance, autoCheckIn, assigned_seats } = body;
  const requestedWalkIn = isWalkIn === true || isWalkIn === 'true' || is_walk_in === true || is_walk_in === 'true';

  const parsedPax = parseInt(String(pax), 10);
  if (!Array.isArray(rawSessionIds) || rawSessionIds.length === 0 || !Number.isInteger(parsedPax) || parsedPax < 1) {
    return res.status(400).json({ error: '人數必須為大於 0 的正整數，且必須選擇至少一個時段' });
  }
  const session_ids = rawSessionIds.map(Number);

  /** @type {string[]} */
  let cleanPreselectedSeats = [];
  if (assigned_seats !== undefined && assigned_seats !== null) {
    if (!Array.isArray(assigned_seats) || assigned_seats.some((s) => !isPlainString(s) || !String(s).trim())) {
      return res.status(422).json({ error: '指定座位格式不正確' });
    }
    cleanPreselectedSeats = assigned_seats.map((s) => String(s).trim());
    if (new Set(cleanPreselectedSeats).size !== cleanPreselectedSeats.length) {
      return res.status(422).json({ error: '指定座位不可重複' });
    }
    if (cleanPreselectedSeats.length > parsedPax) {
      return res.status(422).json({ error: `指定座位數（${cleanPreselectedSeats.length}）不可超過預約人數（${parsedPax} 位）` });
    }
  }

  if (!isPlainString(name) || !String(name).trim()) {
    return res.status(400).json({ error: '請輸入顧客姓名', code: 'NAME_REQUIRED' });
  }

  if (phone !== undefined && phone !== null && !isPlainString(phone)) {
    return res.status(400).json({ error: '電話號碼格式不正確' });
  }
  const cleanName = String(name).trim();
  const cleanPhone = isPlainString(phone) ? String(phone).trim() : '';

  try {
    const booking_ref = crypto.randomUUID();

    const result = await prisma.$transaction(async (tx) => {
      // 0. Handle user finding / creation (exclude merged users; prefer real LINE user over manual user)
      let targetUser = null;
      if (cleanPhone) {
        const matchedUsers = await tx.user.findMany({
          where: activeUserWhere({ phone: cleanPhone }),
          orderBy: { id: 'asc' }
        });
        targetUser =
          matchedUsers.find((u) => u.line_user_id && !u.line_user_id.startsWith('manual_')) ||
          matchedUsers[0] ||
          null;
      }

      if (!targetUser) {
        targetUser = await tx.user.create({
          data: {
            line_user_id: `manual_${crypto.randomUUID()}`,
            name: cleanName,
            phone: cleanPhone || null
          }
        });
      }

      // 1. Read requested sessions without row lock first to resolve Taipei date & validate
      const preRequestedSessions = await tx.session.findMany({
        where: { id: { in: session_ids } },
        select: { id: true, max_capacity: true, session_date: true, start_time: true, end_time: true, closed_at: true }
      });

      if (preRequestedSessions.length !== session_ids.length) {
        throw new Error('SOME_SESSIONS_NOT_FOUND');
      }
      if (preRequestedSessions.some((s) => Boolean(s.closed_at))) {
        throw { status: 409, code: 'SESSION_CLOSED', message: '這個時段已關閉' };
      }

      const uniqueDates = new Set(
        preRequestedSessions.map((s) => {
          return s.session_date instanceof Date
            ? s.session_date.toISOString().slice(0, 10)
            : String(s.session_date).slice(0, 10);
        })
      );
      if (uniqueDates.size > 1) {
        throw new Error('CROSS_DATE_SESSIONS');
      }

      const sessionDate = preRequestedSessions[0].session_date;

      // Lock ALL sessions for the same date in canonical id ASC order, then lockDaySeats
      const db = txAsDb(tx);
      const { dateStr, sessions: allSessionsOfDay } = await lockDaySessionsAndSeats(db, sessionDate);
      const rawTestNow = isTestEnv() && body.now ? new Date(String(body.now)) : null;
      const effectiveNow = (rawTestNow && !Number.isNaN(rawTestNow.getTime())) ? rawTestNow : new Date();
      const todayStr = toTaipeiDateString(effectiveNow);
      const isTodaySession = dateStr === todayStr;
      const isFutureSession = dateStr > todayStr;
      // 非未來日期才允許現場臨時加人標記，未來日期一律視為一般預約
      const effectiveWalkIn = isFutureSession ? false : requestedWalkIn;
      await assertDateBookable(db, dateStr, { isAdmin: true });
      const reqSessionIdSet = new Set(session_ids);
      const requestedSessions = allSessionsOfDay.filter((s) => reqSessionIdSet.has(s.id));
      if (requestedSessions.some((s) => Boolean(s.closed_at))) {
        throw { status: 409, code: 'SESSION_CLOSED', message: '這個時段已關閉' };
      }
      const allSessionIdsOfDay = allSessionsOfDay.map((s) => s.id);

      const { mySeats, allocReason, usedPreselected } = await resolveAdminCreateSeatsTx(tx, {
        sessionDate,
        dateStr,
        session_ids,
        allSessionIdsOfDay,
        parsedPax,
        cleanPreselectedSeats,
        isForceWait,
        forceSplit,
        effectiveWalkIn
      });

      // Smart Pegboard / Equipment fee calculation
      const sortedRequestedSessions = [...requestedSessions].sort((a, b) => a.start_time.localeCompare(b.start_time));
      const bookedHours = computeBookedHours(sortedRequestedSessions, session_ids.length);
      const equipments = /** @type {Array<{ equipment_id: string, quantity?: unknown, rental_hours?: unknown }> | undefined} */ (
        body.equipments
      );
      let totalEquipmentFee = 0;
      /** @type {Array<{
       *   booking_ref: string,
       *   equipment_id: string,
       *   equipment_name_snapshot: string,
       *   quantity: number,
       *   rental_hours: number,
       *   unit_rate: number,
       *   daily_cap_snapshot: number | null,
       *   subtotal_price: number,
       *   covered_sessions: string[]
       * }>} */
      const newEquipmentRecords = [];

      const adminDailySetting = await tx.dailySetting.findUnique({
        where: { date: new Date(`${dateStr}T00:00:00.000Z`) }
      });
      const adminIsSelfServiceDay = Boolean(adminDailySetting?.is_self_service);
      const adminPriceType = computeDayInfo({ date: dateStr, dailySetting: adminDailySetting, bookableSessionCount: 1 }).price_type;

      if (Array.isArray(equipments) && equipments.length > 0) {
        const allConfigs = await tx.equipmentConfig.findMany();
        /** @type {Record<string, typeof allConfigs[number]>} */
        const configMap = {};
        allConfigs.forEach((c) => {
          configMap[c.id] = c;
        });

        const globalSetting = await tx.globalSetting.findUnique({ where: { id: 1 } });
        const discountConfig = {
          enabled: globalSetting ? globalSetting.equipment_discount_enabled !== false : true,
          buy_hours: globalSetting?.equipment_discount_buy_hours ?? 3,
          free_hours: globalSetting?.equipment_discount_free_hours ?? 1,
          stackable: globalSetting ? globalSetting.equipment_discount_stackable !== false : true,
          tier2_enabled: !!globalSetting?.equipment_discount2_enabled,
          tier2_buy_hours: globalSetting?.equipment_discount2_buy_hours ?? 8,
          tier2_free_hours: globalSetting?.equipment_discount2_free_hours ?? 4
        };

        const totalHours = session_ids.length;

        for (const eq of equipments) {
          const qty = parseInt(String(eq.quantity), 10) || 0;
          if (qty <= 0) continue;

          const config = configMap[eq.equipment_id];
          if (!config) continue;

          const terms = resolveEquipmentTerms(config, {
            isSelfService: adminIsSelfServiceDay,
            priceType: adminPriceType
          });

          const minHours = config.min_contiguous_hours || 2;
          const rentalHours = totalHours < minHours
            ? totalHours
            : Math.max(minHours, Math.min(totalHours, parseInt(String(eq.rental_hours), 10) || totalHours));

          const chargeableHours = calculateEquipmentChargeableHours(rentalHours, discountConfig);

          const singlePrice = (terms.daily_cap != null && terms.daily_cap > 0)
            ? Math.min(terms.hourly_rate * chargeableHours, terms.daily_cap)
            : (terms.hourly_rate * chargeableHours);
          const subtotal = singlePrice * qty;
          totalEquipmentFee += subtotal;

          const coveredSessionsStrings = sortedRequestedSessions
            .slice(0, rentalHours)
            .map((s) => `${s.start_time}-${s.end_time}`);

          newEquipmentRecords.push({
            booking_ref,
            equipment_id: eq.equipment_id,
            equipment_name_snapshot: config.name,
            quantity: qty,
            rental_hours: rentalHours,
            unit_rate: terms.hourly_rate,
            daily_cap_snapshot: terms.daily_cap ?? null,
            subtotal_price: subtotal,
            covered_sessions: coveredSessionsStrings
          });
        }
      }

      const is_unlimited = body.isUnlimited === true || body.isUnlimited === 'true' || body.is_unlimited === true || body.is_unlimited === 'true';
      const adminDailyRates = await getEffectiveDailyRates(tx, sessionDate);
      const adminPricingSnapshot = {
        hourly: adminDailyRates.hourly_price,
        unlimited: adminDailyRates.unlimited_price,
        allow_unlimited: adminDailyRates.allow_unlimited,
        is_weekend: adminDailyRates.is_weekend,
        captured_at: new Date().toISOString()
      };
      const baseSeatingPrice = await calculateTotalAmount(tx, sessionDate, parsedPax, bookedHours, is_unlimited);
      const totalAmount = baseSeatingPrice + totalEquipmentFee;

      const requestedAutoCheckIn = attendance === 'checked_in' || autoCheckIn === true || autoCheckIn === 'true' || effectiveWalkIn;
      // 僅台北今日允許建立時同步自動報到；非今日即使傳 autoCheckIn / attendance='checked_in' 亦降回未報到
      const shouldAutoCheckIn = isTodaySession && requestedAutoCheckIn;
      const sanitizedAttendance = (!isTodaySession && attendance === 'checked_in') ? null : (attendance ? String(attendance) : null);
      const checkInStatus = shouldAutoCheckIn ? 'checked_in' : sanitizedAttendance;
      const checkInTime = shouldAutoCheckIn ? effectiveNow : null;
      const cleanCustomerNote = body.customer_note ? String(body.customer_note).trim() : null;
      const cleanAdminNote = body.admin_note ? String(body.admin_note).trim() : null;
      const initialAdminDraft = buildInitialDraft({
        pax: parsedPax,
        isUnlimited: is_unlimited,
        updatedBy: req.user?.name || '門市人員'
      });

      const newReservationsData = session_ids.map((sessionId) => ({
        booking_ref,
        session_id: sessionId,
        user_id: targetUser.id,
        pax: parsedPax,
        status: 'confirmed',
        attendance: checkInStatus,
        checked_in_at: checkInTime,
        assigned_seats: mySeats,
        seat_source: usedPreselected ? 'staff' : 'auto',
        is_force_split: forceSplit === true || forceSplit === 'true',
        is_walk_in: effectiveWalkIn,
        is_unlimited: is_unlimited,
        is_self_service: adminIsSelfServiceDay,
        total_amount: totalAmount,
        checkout_details: /** @type {Prisma.InputJsonValue} */ (initialAdminDraft),
        customer_note: cleanCustomerNote,
        admin_note: cleanAdminNote,
        pricing_snapshot: adminPricingSnapshot
      }));

      const newReservations = await tx.reservation.createMany({
        data: newReservationsData
      });

      if (newEquipmentRecords.length > 0) {
        await tx.bookingEquipment.createMany({
          data: newEquipmentRecords
        });
      }

      if (shouldAutoCheckIn) {
        const createdRows = await tx.reservation.findMany({
          where: { booking_ref, status: 'confirmed' },
          include: { session: true },
          orderBy: { session: { start_time: 'asc' } }
        });
        await applyCheckInRecords(tx, {
          booking_ref,
          reservations: createdRows,
          seats: mySeats,
          start_timer: true,
          staffName: req.user?.name || '門市人員',
          seat_source: usedPreselected ? 'staff' : 'auto',
          is_seat_locked: true,
          now: effectiveNow
        });
      }

      const { bill: verifiedAdminBill } = await getBookingBill(booking_ref, db);
      if ((verifiedAdminBill?.summary?.amount_due ?? 0) !== totalAmount) {
        throw new Error(`BILL_MISMATCH: expected total=${totalAmount}, got due=${verifiedAdminBill?.summary?.amount_due}`);
      }

      return {
        booking_ref,
        count: newReservations.count,
        assigned_seats: mySeats,
        attendance: checkInStatus,
        is_walk_in: effectiveWalkIn,
        autoCheckedIn: shouldAutoCheckIn,
        reason: allocReason || (isForceWait ? '放入等待區' : undefined),
        allocation_reason: allocReason || (isForceWait ? '放入等待區' : undefined)
      };
    });

    if (result.autoCheckedIn) {
      displayBus.floorChanged();
    }

    return res.status(201).json({ message: 'Manual reservation successful', reservation: result });
  } catch (error) {
    console.error('Manual Reservation error:', error);
    const sErr = asServiceError(error);
    if (sErr.status) {
      return res.status(sErr.status).json({
        error: sErr.message,
        ...(sErr.code ? { code: sErr.code } : {}),
        ...(sErr.limit !== undefined ? { limit: sErr.limit } : {}),
        ...(sErr.closed_note !== undefined ? { closed_note: sErr.closed_note } : {})
      });
    }
    const msg = sErr.message || '';
    if (msg === 'CROSS_DATE_SESSIONS') {
      return res.status(400).json({ error: '一筆預約只能包含同一天的時段' });
    }
    if (msg === 'SOME_SESSIONS_NOT_FOUND') {
      return res.status(404).json({ error: '找不到選擇的時段，請重新整理後再試', code: 'SESSION_NOT_FOUND' });
    }
    if (msg === 'INSUFFICIENT_CAPACITY') {
      return res.status(400).json({ error: '所選時段的座位不夠', code: 'INSUFFICIENT_SEATS' });
    }
    if (msg === 'SPLIT_REQUIRED') {
      return res.status(409).json({ error: '連續座位不足，同行者將被拆散。是否確認預約？', code: 'SPLIT_REQUIRED' });
    }
    return res.status(500).json({ error: '建立現場預約失敗，請稍後再試', code: 'CREATE_FAILED' });
  }
};
