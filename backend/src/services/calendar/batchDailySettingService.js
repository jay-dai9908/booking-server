// @ts-check
import prisma from '../../prismaClient.js';
import auditService from '../audit/auditService.js';
import { computeDayInfo } from '../../../../shared/dayType.js';
import { dateOnly, toTaipeiDateString } from '../../../../shared/time.js';
import displayBus from '../display/displayBus.js';
import { getAdminDeviceInfo } from '../../utils/deviceParser.js';
import { parseStrictInt } from '../pricing/globalSettingHelpers.js';
import {
  VALID_IRON_MODES,
  findAffectedLegacyUnpaidBookingsForDates,
  parseDayTypeInputs,
  parseIronTime
} from './dailySettingHelpers.js';

/** @typedef {import('express').Request & { user?: { id?: number | null; name?: string | null } }} AdminReq */

/**
 * @param {AdminReq} req
 * @param {import('express').Response} res
 */
export const batchUpdateDailySettings = async (req, res) => {
  const {
    start_date,
    end_date,
    days_of_week,
    hourly_price,
    unlimited_price,
    clear_hourly_price,
    clear_unlimited_price,
    allow_unlimited,
    dates,
    is_self_service,
    self_allow_hourly,
    self_allow_equipment,
    iron_mode,
    iron_date,
    iron_time,
    day_type,
    price_type,
    closed_note,
    confirm_affected
  } = req.body;

  /** @type {Date[]} */
  let datesToUpdate = [];

  if (dates && Array.isArray(dates) && dates.length > 0) {
    datesToUpdate = dates.map((d) => dateOnly(d));
  } else if (start_date && end_date) {
    const startDate = dateOnly(start_date);
    const endDate = dateOnly(end_date);

    const currentDate = new Date(startDate);
    while (currentDate <= endDate) {
      const day = currentDate.getUTCDay(); // 0 (Sun) to 6 (Sat)

      if (!days_of_week || days_of_week.includes(day)) {
        datesToUpdate.push(new Date(currentDate));
      }
      currentDate.setUTCDate(currentDate.getUTCDate() + 1);
    }
  } else {
    return res.status(400).json({ error: '請提供日期陣列 (dates) 或起訖日期 (start_date, end_date)' });
  }

  if (datesToUpdate.length === 0) {
    return res.status(400).json({ error: '未選取任何有效日期' });
  }

  try {
    if (iron_mode !== undefined && !VALID_IRON_MODES.has(String(iron_mode))) {
      return res.status(422).json({ error: '熨燙時間模式必須為 today、next 或 date' });
    }

    const parsedIronTime = parseIronTime(iron_time);
    if (parsedIronTime.error) {
      return res.status(422).json({ error: parsedIronTime.error });
    }

    let parsedIronDate = null;
    if (iron_mode === 'date') {
      if (!iron_date) {
        return res.status(422).json({ error: '選擇指定日期時，請填寫熨燙日期' });
      }
      parsedIronDate = dateOnly(iron_date);
      if (isNaN(parsedIronDate.getTime())) {
        return res.status(422).json({ error: '熨燙日期格式無效' });
      }
      const earlierDates = datesToUpdate.filter((d) => /** @type {Date} */ (parsedIronDate) < d);
      if (earlierDates.length > 0) {
        return res.status(422).json({
          error: `指定熨燙日期不可早於使用日（${earlierDates.map((d) => toTaipeiDateString(d)).join('、')}）`
        });
      }
    }

    /** @type {Record<string, unknown>} */
    const dataToUpdate = {};
    if (typeof allow_unlimited === 'boolean') {
      dataToUpdate.allow_unlimited = allow_unlimited;
    }

    if (clear_hourly_price === true) {
      dataToUpdate.hourly_price = null;
    } else if (hourly_price !== undefined && hourly_price !== null && String(hourly_price).trim() !== '') {
      const parsedHourly = parseStrictInt(hourly_price);
      if (parsedHourly === null || parsedHourly < 0 || parsedHourly > 10000) {
        return res.status(422).json({ field: 'hourly_price', error: '每小時價格必須為 0 至 10000 的整數' });
      }
      dataToUpdate.hourly_price = parsedHourly;
    }

    if (clear_unlimited_price === true) {
      dataToUpdate.unlimited_price = null;
    } else if (unlimited_price !== undefined && unlimited_price !== null && String(unlimited_price).trim() !== '') {
      const parsedUnlimited = parseStrictInt(unlimited_price);
      if (parsedUnlimited === null || parsedUnlimited < 0 || parsedUnlimited > 10000) {
        return res.status(422).json({ field: 'unlimited_price', error: '不限時價格必須為 0 至 10000 的整數' });
      }
      dataToUpdate.unlimited_price = parsedUnlimited;
    }

    const hasDayTypeChange = day_type !== undefined && day_type !== null && String(day_type).trim() !== '';
    let parsedDayType = null;
    if (hasDayTypeChange) {
      parsedDayType = parseDayTypeInputs({ day_type, price_type, closed_note });
      if (parsedDayType.error) {
        return res.status(parsedDayType.error.status).json({ error: parsedDayType.error.message });
      }
    }

    const touchesPricingOrUnlimited =
      dataToUpdate.hourly_price !== undefined ||
      dataToUpdate.unlimited_price !== undefined ||
      dataToUpdate.allow_unlimited !== undefined ||
      hasDayTypeChange;

    if (touchesPricingOrUnlimited) {
      const todayStr = toTaipeiDateString(new Date());
      const pastDates = datesToUpdate
        .map((d) => toTaipeiDateString(d))
        .filter((dStr) => dStr < todayStr);
      if (pastDates.length > 0) {
        return res.status(422).json({
          field: 'dates',
          past_dates: pastDates,
          error: `不可批次修改今天以前日期的設定（${pastDates.join('、')}），整批未修改`
        });
      }
    }

    const targetIsSelfService = hasDayTypeChange
      ? (parsedDayType?.cleanDayType === 'self' ? true : (parsedDayType?.cleanDayType === 'closed' ? null : false))
      : (typeof is_self_service === 'boolean' ? is_self_service : null);

    const existingRowsForCheck = (targetIsSelfService !== null || hasDayTypeChange)
      ? await prisma.dailySetting.findMany({ where: { date: { in: datesToUpdate } } })
      : [];
    const existingRowByDate = new Map(existingRowsForCheck.map((r) => [toTaipeiDateString(r.date), r]));

    if (targetIsSelfService !== null) {
      const confirmedRows = await prisma.reservation.findMany({
        where: {
          status: 'confirmed',
          session: { session_date: { in: datesToUpdate } }
        },
        include: { session: { select: { session_date: true } } }
      });
      /** @type {Map<string, Set<string>>} */
      const refsByDate = new Map();
      for (const r of confirmedRows) {
        const dStr = toTaipeiDateString(r.session.session_date);
        let set = refsByDate.get(dStr);
        if (!set) {
          set = new Set();
          refsByDate.set(dStr, set);
        }
        set.add(r.booking_ref);
      }

      const conflicts = [];
      for (const dt of datesToUpdate) {
        const dStr = toTaipeiDateString(dt);
        const prev = Boolean(existingRowByDate.get(dStr)?.is_self_service);
        if (targetIsSelfService !== prev) {
          const cnt = refsByDate.get(dStr)?.size || 0;
          if (cnt > 0) {
            conflicts.push({ date: dStr, count: cnt });
          }
        }
      }

      if (conflicts.length > 0) {
        const detail = conflicts.map((c) => `${c.date}（${c.count} 筆）`).join('、');
        return res.status(422).json({
          error: `以下日期已有確認預約，整批未修改，請先處理後再切換：${detail}`,
          conflict_dates: conflicts
        });
      }
    }

    if (hasDayTypeChange && parsedDayType && confirm_affected !== true) {
      /** @type {Date[]} */
      const priceChangingDates = [];
      for (const dt of datesToUpdate) {
        const dStr = toTaipeiDateString(dt);
        const prevRow = existingRowByDate.get(dStr) || null;
        const nextIsSelf = parsedDayType.cleanDayType === 'self'
          ? true
          : (parsedDayType.cleanDayType === 'closed' ? Boolean(prevRow?.is_self_service) : false);
        const prevPt = computeDayInfo({ date: dStr, dailySetting: prevRow, bookableSessionCount: 1 }).price_type;
        const nextPt = computeDayInfo({
          date: dStr,
          dailySetting: {
            ...(prevRow || {}),
            day_type: parsedDayType.dbDayType ?? null,
            price_type: parsedDayType.dbPriceType ?? null,
            is_self_service: nextIsSelf
          },
          bookableSessionCount: 1
        }).price_type;
        if (prevPt !== nextPt) {
          priceChangingDates.push(dt);
        }
      }
      if (priceChangingDates.length > 0) {
        const affected = await findAffectedLegacyUnpaidBookingsForDates(prisma, priceChangingDates);
        if (affected.length > 0) {
          return res.status(409).json({
            code: 'AFFECTS_UNPAID',
            count: affected.length,
            bookings: affected,
            error: `這些日期中有 ${affected.length} 筆舊預約還沒付款，價格將會變動`
          });
        }
      }
    }

    if (hasDayTypeChange && parsedDayType) {
      const actorName = req.user?.name || '管理員';
      dataToUpdate.day_type = parsedDayType.dbDayType ?? null;
      dataToUpdate.price_type = parsedDayType.dbPriceType ?? null;
      dataToUpdate.day_type_source = 'manual';
      dataToUpdate.day_type_updated_by = actorName;
      dataToUpdate.day_type_updated_at = new Date();
      dataToUpdate.closed_note = parsedDayType.dbClosedNote ?? null;
      if (parsedDayType.cleanDayType !== 'closed') {
        dataToUpdate.is_self_service = parsedDayType.cleanDayType === 'self';
      }
    } else if (typeof is_self_service === 'boolean') {
      dataToUpdate.is_self_service = is_self_service;
    }
    if (typeof self_allow_hourly === 'boolean') dataToUpdate.self_allow_hourly = self_allow_hourly;
    if (typeof self_allow_equipment === 'boolean') dataToUpdate.self_allow_equipment = self_allow_equipment;
    if (iron_mode !== undefined) {
      dataToUpdate.iron_mode = String(iron_mode);
      dataToUpdate.iron_date = iron_mode === 'date' ? parsedIronDate : null;
    }
    if (parsedIronTime.provided) {
      dataToUpdate.iron_time = parsedIronTime.value;
    }

    await prisma.$transaction(async (tx) => {
      const existingBeforeRows = await tx.dailySetting.findMany({
        where: { date: { in: datesToUpdate } }
      });
      /** @type {Map<string, Record<string, unknown>>} */
      const existingByDateStr = new Map(existingBeforeRows.map((r) => [toTaipeiDateString(r.date), /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (r))]));

      for (const date of datesToUpdate) {
        await tx.dailySetting.upsert({
          where: { date },
          update: dataToUpdate,
          create: {
            date,
            ...dataToUpdate,
            allow_unlimited: typeof allow_unlimited === 'boolean' ? allow_unlimited : true,
            is_self_service: dataToUpdate.is_self_service !== undefined
              ? Boolean(dataToUpdate.is_self_service)
              : (is_self_service !== undefined ? Boolean(is_self_service) : false),
            self_allow_hourly: self_allow_hourly !== undefined ? Boolean(self_allow_hourly) : false,
            self_allow_equipment: self_allow_equipment !== undefined ? Boolean(self_allow_equipment) : false,
            iron_mode: iron_mode !== undefined ? String(iron_mode) : 'today',
            iron_date: iron_mode === 'date' ? parsedIronDate : null,
            iron_time: parsedIronTime.provided ? parsedIronTime.value : null
          }
        });
      }

      const dateStrings = datesToUpdate.map((d) => toTaipeiDateString(d));
      /** @type {Record<string, Record<string, unknown> | null>} */
      const beforeByDate = {};
      const changedFields = Object.keys(dataToUpdate);
      for (const dStr of dateStrings) {
        const prev = existingByDateStr.get(dStr);
        if (!prev) {
          beforeByDate[dStr] = null;
        } else {
          /** @type {Record<string, unknown>} */
          const snap = {};
          for (const f of changedFields) {
            const pv = prev[f];
            snap[f] = f === 'iron_date' && pv instanceof Date ? toTaipeiDateString(pv) : (pv ?? null);
          }
          beforeByDate[dStr] = snap;
        }
      }

      const serializedChanges = { ...dataToUpdate };
      if (serializedChanges.iron_date instanceof Date) {
        serializedChanges.iron_date = toTaipeiDateString(serializedChanges.iron_date);
      }

      const deviceInfo = getAdminDeviceInfo(req);
      await auditService.log(tx, {
        event_type: 'daily_setting_changed',
        category: 'setting',
        target_type: 'daily_setting',
        target_ref: dateStrings.join(','),
        summary: `批次修改 ${dateStrings.length} 天設定（${dateStrings[0]}～${dateStrings[dateStrings.length - 1]}）：${changedFields.join('、')}`,
        before_json: beforeByDate,
        after_json: { dates: dateStrings, changes: serializedChanges },
        staff_name: req.user?.name || '管理員',
        staff_id: req.user?.id || null,
        device_id: deviceInfo?.device_id || null,
        device_label: deviceInfo?.device_label || '後台'
      });
    });

    displayBus.settingsChanged();
    res.json({ message: `Successfully updated ${datesToUpdate.length} days` });
  } catch (error) {
    console.error('Error batch updating daily settings:', error);
    res.status(500).json({ error: 'Failed to batch update daily settings' });
  }
};
