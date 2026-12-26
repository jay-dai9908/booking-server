// @ts-check
import prisma from '../../prismaClient.js';
import auditService from '../audit/auditService.js';
import { diffFields } from '../audit/settingAudit.js';
import { getDayInfo } from './dayType.js';
import { computeDayInfo } from '../../../../shared/dayType.js';
import { dateOnly, toTaipeiDateString } from '../../../../shared/time.js';
import displayBus from '../display/displayBus.js';
import { getAdminDeviceInfo } from '../../utils/deviceParser.js';
import {
  VALID_IRON_MODES,
  countConfirmedBookingsForDate,
  findAffectedLegacyUnpaidBookingsForDates,
  parseDayTypeInputs,
  parseIronTime
} from './dailySettingHelpers.js';

/** @typedef {import('express').Request & { user?: { id?: number | null; name?: string | null } }} AdminReq */

/**
 * @param {AdminReq} req
 * @param {import('express').Response} res
 */
export const updateDailySetting = async (req, res) => {
  const {
    date,
    allow_unlimited,
    hourly_price,
    unlimited_price,
    is_self_service,
    self_allow_hourly,
    self_allow_equipment,
    iron_mode,
    iron_date,
    iron_time
  } = req.body;

  if (!date) {
    return res.status(400).json({ error: 'Date is required' });
  }

  try {
    const targetDate = dateOnly(date);
    const targetDateStr = toTaipeiDateString(targetDate);
    const existing = await prisma.dailySetting.findUnique({ where: { date: targetDate } });

    const prevIsSelf = Boolean(existing?.is_self_service);
    if (typeof is_self_service === 'boolean' && is_self_service !== prevIsSelf) {
      const bookingCount = await countConfirmedBookingsForDate(targetDate);
      if (bookingCount > 0) {
        return res.status(422).json({
          error: `這天已經有 ${bookingCount} 筆預約，請先處理後再切換`,
          booking_count: bookingCount
        });
      }
    }

    const effectiveIronMode = iron_mode !== undefined ? String(iron_mode) : (existing?.iron_mode || 'today');
    if (!VALID_IRON_MODES.has(effectiveIronMode)) {
      return res.status(422).json({ error: '熨燙時間模式必須為 today、next 或 date' });
    }

    const parsedIronTime = parseIronTime(iron_time);
    if (parsedIronTime.error) {
      return res.status(422).json({ error: parsedIronTime.error });
    }

    let parsedIronDate = existing?.iron_date ?? null;
    if (effectiveIronMode === 'date') {
      const rawIronDate = iron_date !== undefined ? iron_date : existing?.iron_date;
      if (!rawIronDate) {
        return res.status(422).json({ error: '選擇指定日期時，請填寫熨燙日期' });
      }
      const d = dateOnly(rawIronDate);
      if (isNaN(d.getTime())) {
        return res.status(422).json({ error: '熨燙日期格式無效' });
      }
      if (d < targetDate) {
        return res.status(422).json({ error: `指定熨燙日期（${toTaipeiDateString(d)}）不可早於使用日（${targetDateStr}）` });
      }
      parsedIronDate = d;
    } else if (iron_mode !== undefined) {
      parsedIronDate = null;
    }

    /** @type {Record<string, unknown>} */
    const dataToUpdate = {};
    if (typeof allow_unlimited === 'boolean') dataToUpdate.allow_unlimited = allow_unlimited;
    if (hourly_price !== undefined) dataToUpdate.hourly_price = (hourly_price === null || hourly_price === '') ? null : parseInt(hourly_price, 10);
    if (unlimited_price !== undefined) dataToUpdate.unlimited_price = (unlimited_price === null || unlimited_price === '') ? null : parseInt(unlimited_price, 10);
    if (typeof is_self_service === 'boolean') dataToUpdate.is_self_service = is_self_service;
    if (typeof self_allow_hourly === 'boolean') dataToUpdate.self_allow_hourly = self_allow_hourly;
    if (typeof self_allow_equipment === 'boolean') dataToUpdate.self_allow_equipment = self_allow_equipment;
    if (iron_mode !== undefined) {
      dataToUpdate.iron_mode = effectiveIronMode;
      dataToUpdate.iron_date = parsedIronDate;
    } else if (iron_date !== undefined && effectiveIronMode === 'date') {
      dataToUpdate.iron_date = parsedIronDate;
    }
    if (parsedIronTime.provided) {
      dataToUpdate.iron_time = parsedIronTime.value;
    }

    const setting = await prisma.$transaction(async (tx) => {
      const saved = await tx.dailySetting.upsert({
        where: { date: targetDate },
        update: dataToUpdate,
        create: {
          date: targetDate,
          ...dataToUpdate,
          allow_unlimited: allow_unlimited !== undefined ? allow_unlimited : true,
          is_self_service: is_self_service !== undefined ? Boolean(is_self_service) : false,
          self_allow_hourly: self_allow_hourly !== undefined ? Boolean(self_allow_hourly) : false,
          self_allow_equipment: self_allow_equipment !== undefined ? Boolean(self_allow_equipment) : false,
          iron_mode: effectiveIronMode,
          iron_date: parsedIronDate,
          iron_time: parsedIronTime.provided ? parsedIronTime.value : null
        }
      });

      /** @type {Record<string, unknown>} */
      const beforeSnap = existing
        ? {
            allow_unlimited: existing.allow_unlimited,
            hourly_price: existing.hourly_price,
            unlimited_price: existing.unlimited_price,
            is_self_service: existing.is_self_service,
            self_allow_hourly: existing.self_allow_hourly,
            self_allow_equipment: existing.self_allow_equipment,
            iron_mode: existing.iron_mode,
            iron_date: existing.iron_date ? toTaipeiDateString(existing.iron_date) : null,
            iron_time: existing.iron_time ?? null
          }
        : {};
      /** @type {Record<string, unknown>} */
      const afterSnap = {
        allow_unlimited: saved.allow_unlimited,
        hourly_price: saved.hourly_price,
        unlimited_price: saved.unlimited_price,
        is_self_service: saved.is_self_service,
        self_allow_hourly: saved.self_allow_hourly,
        self_allow_equipment: saved.self_allow_equipment,
        iron_mode: saved.iron_mode,
        iron_date: saved.iron_date ? toTaipeiDateString(saved.iron_date) : null,
        iron_time: saved.iron_time ?? null
      };
      const auditFields = existing
        ? diffFields(beforeSnap, Object.fromEntries(Object.keys(dataToUpdate).map((k) => [k, afterSnap[k]])))
        : { beforeChanged: {}, afterChanged: afterSnap, changedKeys: Object.keys(afterSnap) };

      if (auditFields.changedKeys.length > 0) {
        const deviceInfo = getAdminDeviceInfo(req);
        await auditService.log(tx, {
          event_type: 'daily_setting_changed',
          category: 'setting',
          target_type: 'daily_setting',
          target_ref: targetDateStr,
          summary: `修改單日設定 ${targetDateStr}：${auditFields.changedKeys.join('、')}`,
          before_json: auditFields.beforeChanged,
          after_json: auditFields.afterChanged,
          staff_name: req.user?.name || '管理員',
          staff_id: req.user?.id || null,
          device_id: deviceInfo?.device_id || null,
          device_label: deviceInfo?.device_label || '後台'
        });
      }

      return saved;
    });

    res.json({ message: 'Daily setting updated successfully', setting });
    displayBus.settingsChanged();
  } catch (error) {
    console.error('Error updating daily setting:', error);
    res.status(500).json({ error: 'Failed to update daily setting' });
  }
};

/**
 * @param {AdminReq} req
 * @param {import('express').Response} res
 */
export const updateDayType = async (req, res) => {
  const { date, day_type, price_type, closed_note, confirm_affected, confirm_in_house } = req.body || {};
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(String(date).trim())) {
    return res.status(400).json({ error: '請提供有效日期 (YYYY-MM-DD)' });
  }

  const targetDateStr = String(date).trim();
  const targetDate = dateOnly(targetDateStr);
  if (isNaN(targetDate.getTime()) || targetDate.toISOString().slice(0, 10) !== targetDateStr) {
    return res.status(400).json({ error: '日期格式無效' });
  }

  const todayStr = toTaipeiDateString(new Date());
  if (targetDateStr < todayStr) {
    return res.status(422).json({ error: '不可修改今天以前（台北時間）的日期類型' });
  }

  const parsed = parseDayTypeInputs({ day_type, price_type, closed_note });
  if (parsed.error) {
    return res.status(parsed.error.status).json({ error: parsed.error.message });
  }

  const cleanDayType = parsed.cleanDayType || 'auto';
  const dbDayType = parsed.dbDayType ?? null;
  const dbPriceType = parsed.dbPriceType ?? null;
  const dbClosedNote = parsed.dbClosedNote ?? null;

  try {
    const existing = await prisma.dailySetting.findUnique({ where: { date: targetDate } });
    const prevIsSelf = Boolean(existing?.is_self_service);
    const nextIsSelf = cleanDayType === 'self'
      ? true
      : (cleanDayType === 'closed' ? prevIsSelf : false);

    if (nextIsSelf !== prevIsSelf) {
      const bookingCount = await countConfirmedBookingsForDate(targetDate);
      if (bookingCount > 0) {
        return res.status(422).json({
          error: `這天已經有 ${bookingCount} 筆預約，請先處理後再切換半自助模式`,
          booking_count: bookingCount
        });
      }
    }

    const prevPriceType = computeDayInfo({
      date: targetDateStr,
      dailySetting: existing,
      bookableSessionCount: 1
    }).price_type;
    const nextPriceType = computeDayInfo({
      date: targetDateStr,
      dailySetting: {
        ...(existing || {}),
        day_type: dbDayType,
        price_type: dbPriceType,
        is_self_service: nextIsSelf
      },
      bookableSessionCount: 1
    }).price_type;

    if (cleanDayType === 'closed' && targetDateStr === todayStr && confirm_in_house !== true) {
      const checkedInRows = await prisma.reservation.findMany({
        where: {
          status: 'confirmed',
          attendance: 'checked_in',
          session: { session_date: targetDate }
        },
        include: {
          user: { select: { name: true } },
          session: { select: { start_time: true, end_time: true } }
        },
        orderBy: { session: { start_time: 'asc' } }
      });
      const uniqueRefs = Array.from(new Set(checkedInRows.map((r) => r.booking_ref).filter(Boolean)));
      if (uniqueRefs.length > 0) {
        const persons = await prisma.bookingPerson.findMany({
          where: { booking_ref: { in: uniqueRefs }, status: { not: 'removed' } },
          select: { booking_ref: true, left_at: true }
        });
        /** @type {Map<string, Array<{ booking_ref: string; left_at: Date | null }>>} */
        const personsByRef = new Map();
        for (const p of persons) {
          const list = personsByRef.get(p.booking_ref) || [];
          list.push(p);
          personsByRef.set(p.booking_ref, list);
        }
        /** @type {Map<string, { booking_ref: string; user_name: string; seats: string[]; start_time: string | null }>} */
        const activeByRef = new Map();
        for (const r of checkedInRows) {
          if (activeByRef.has(r.booking_ref)) continue;
          const grpPersons = personsByRef.get(r.booking_ref) || [];
          const stillInHouse = grpPersons.length === 0 || grpPersons.some((p) => p.left_at === null);
          if (stillInHouse) {
            activeByRef.set(r.booking_ref, {
              booking_ref: r.booking_ref,
              user_name: r.user?.name || '顧客',
              seats: r.assigned_seats || [],
              start_time: r.session?.start_time || null
            });
          }
        }
        if (activeByRef.size > 0) {
          const bookings = Array.from(activeByRef.values());
          return res.status(409).json({
            code: 'IN_HOUSE_GUESTS_EXIST',
            count: bookings.length,
            bookings,
            error: `今天尚有 ${bookings.length} 組在店未離場顧客，確認後才可設為臨時公休`
          });
        }
      }
    }

    if (prevPriceType !== nextPriceType && confirm_affected !== true) {
      const affected = await findAffectedLegacyUnpaidBookingsForDates(prisma, [targetDate]);
      if (affected.length > 0) {
        const fromLabel = prevPriceType === 'holiday' ? '假日' : '平日';
        const toLabel = nextPriceType === 'holiday' ? '假日' : '平日';
        return res.status(409).json({
          code: 'AFFECTS_UNPAID',
          count: affected.length,
          bookings: affected,
          from_price_type: prevPriceType,
          to_price_type: nextPriceType,
          error: `這天有 ${affected.length} 筆舊預約還沒付款，價格會從${fromLabel}改成${toLabel}`
        });
      }
    }

    const actorName = req.user?.name || '管理員';
    const nowAt = new Date();
    const setting = await prisma.$transaction(async (tx) => {
      const saved = await tx.dailySetting.upsert({
        where: { date: targetDate },
        update: {
          day_type: dbDayType,
          price_type: dbPriceType,
          day_type_source: 'manual',
          day_type_updated_by: actorName,
          day_type_updated_at: nowAt,
          closed_note: dbClosedNote,
          ...(cleanDayType !== 'closed' ? { is_self_service: nextIsSelf } : {})
        },
        create: {
          date: targetDate,
          allow_unlimited: true,
          is_self_service: nextIsSelf,
          self_allow_hourly: false,
          self_allow_equipment: false,
          iron_mode: 'today',
          iron_date: null,
          iron_time: null,
          day_type: dbDayType,
          price_type: dbPriceType,
          day_type_source: 'manual',
          day_type_updated_by: actorName,
          day_type_updated_at: nowAt,
          closed_note: dbClosedNote
        }
      });

      const deviceInfo = getAdminDeviceInfo(req);
      await auditService.log(tx, {
        event_type: 'daily_setting_changed',
        category: 'setting',
        target_type: 'daily_setting',
        target_ref: targetDateStr,
        summary: `設定日期類型 ${targetDateStr}：${cleanDayType}${dbPriceType ? `（價格比照 ${dbPriceType}）` : ''}`,
        before_json: existing
          ? {
              day_type: existing.day_type ?? null,
              price_type: existing.price_type ?? null,
              closed_note: existing.closed_note ?? null,
              is_self_service: existing.is_self_service
            }
          : {},
        after_json: {
          day_type: saved.day_type ?? null,
          price_type: saved.price_type ?? null,
          closed_note: saved.closed_note ?? null,
          is_self_service: saved.is_self_service
        },
        staff_name: actorName,
        staff_id: req.user?.id || null,
        device_id: deviceInfo?.device_id || null,
        device_label: deviceInfo?.device_label || '後台'
      });

      return saved;
    });

    const dayInfo = await getDayInfo(prisma, targetDateStr);
    displayBus.settingsChanged();

    res.json({
      message: '日期類型已更新',
      setting: {
        ...setting,
        day_type: dayInfo.type,
        price_type: dayInfo.price_type,
        day_type_source: dayInfo.source,
        closed_note: dayInfo.closed_note,
        raw_day_type: setting.day_type ?? null,
        raw_price_type: setting.price_type ?? null
      }
    });
  } catch (error) {
    console.error('Error updating day type:', error);
    res.status(500).json({ error: '更新日期類型失敗' });
  }
};
