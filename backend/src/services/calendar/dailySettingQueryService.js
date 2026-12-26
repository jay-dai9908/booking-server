// @ts-check
import prisma from '../../prismaClient.js';
import { getDayInfo, getDayInfoRange } from './dayType.js';
import { dateOnly, toTaipeiDateString } from '../../../../shared/time.js';
import { pickActivePricePeriod, extractSelfRuleConfig } from '../../../../shared/selfService.js';
import { ensureKioskSetting } from '../pricing/globalSettingHelpers.js';
import { buildSelfServiceMeta, serializeActivePricePeriod } from './dailySettingHelpers.js';

/**
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export const getDailySetting = async (req, res) => {
  const { date, now } = req.query;

  if (!date) {
    return res.status(400).json({ error: 'Date query parameter is required' });
  }

  try {
    const dOnly = dateOnly(String(date));
    const dateStr = toTaipeiDateString(dOnly);
    const nowMs = (process.env['NODE_ENV'] === 'test' && now) ? new Date(String(now)).getTime() : Date.now();
    const [setting, dayInfo, periodCandidates] = await Promise.all([
      prisma.dailySetting.findUnique({ where: { date: dOnly } }),
      getDayInfo(prisma, dateStr),
      prisma.pricePeriod.findMany({
        where: {
          is_active: true,
          start_date: { lte: dOnly },
          end_date: { gte: dOnly }
        }
      })
    ]);

    const activePeriod = pickActivePricePeriod(periodCandidates, {
      date: dateStr,
      dayInfo,
      isSelf: Boolean(setting?.is_self_service)
    });
    const active_price_period = serializeActivePricePeriod(activePeriod);

    if (!setting) {
      return res.json({
        date,
        allow_unlimited: true,
        is_self_service: false,
        self_allow_hourly: false,
        self_allow_equipment: false,
        iron_mode: 'today',
        iron_date: null,
        iron_time: null,
        self_service: null,
        day_type: dayInfo.type,
        price_type: dayInfo.price_type,
        day_type_source: dayInfo.source,
        closed_note: dayInfo.closed_note,
        raw_day_type: null,
        raw_price_type: null,
        active_price_period
      });
    }

    let self_service = null;
    if (setting.is_self_service) {
      const [kioskSetting, selfCashMethod] = await Promise.all([
        ensureKioskSetting(prisma),
        prisma.paymentMethodConfig.findFirst({
          where: {
            is_enabled: true,
            enabled_for_self_service: true,
            OR: [{ method_type: 'SELF_CASH' }, { code: 'self_cash' }]
          },
          select: { id: true }
        })
      ]);
      self_service = {
        ...buildSelfServiceMeta(setting, kioskSetting, dateStr, nowMs),
        cash_open: Boolean(selfCashMethod),
        rule_config: extractSelfRuleConfig(kioskSetting?.guide_config_json)
      };
    }

    res.json({
      ...setting,
      iron_date: setting.iron_date ? toTaipeiDateString(setting.iron_date) : null,
      iron_time: setting.iron_time || null,
      self_service,
      day_type: dayInfo.type,
      price_type: dayInfo.price_type,
      day_type_source: dayInfo.source,
      closed_note: dayInfo.closed_note,
      raw_day_type: setting.day_type ?? null,
      raw_price_type: setting.price_type ?? null,
      active_price_period
    });
  } catch (error) {
    console.error('Error fetching daily setting:', error);
    res.status(500).json({ error: 'Failed to fetch daily setting' });
  }
};

/**
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export const getDailySettingsRange = async (req, res) => {
  const { start, end } = req.query;
  if (!start || !end || !/^\d{4}-\d{2}-\d{2}$/.test(String(start)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(end))) {
    return res.status(400).json({ error: '請提供有效的起訖日期 (start, end YYYY-MM-DD)' });
  }

  const startDate = dateOnly(String(start));
  const endDate = dateOnly(String(end));
  if (isNaN(startDate.getTime()) || isNaN(endDate.getTime()) || endDate < startDate) {
    return res.status(400).json({ error: '起訖日期範圍無效' });
  }

  const diffDays = Math.round((endDate.getTime() - startDate.getTime()) / (24 * 60 * 60 * 1000)) + 1;
  if (diffDays > 120) {
    return res.status(400).json({ error: '查詢範圍最多 120 天' });
  }

  try {
    const [infoMap, dailyOverrides, pricePeriods] = await Promise.all([
      getDayInfoRange(prisma, startDate, endDate),
      prisma.dailySetting.findMany({
        where: { date: { gte: startDate, lte: endDate } },
        select: {
          date: true,
          hourly_price: true,
          unlimited_price: true
        }
      }),
      prisma.pricePeriod.findMany({
        where: {
          is_active: true,
          start_date: { lte: endDate },
          end_date: { gte: startDate }
        }
      })
    ]);

    const overrideMap = new Map(
      dailyOverrides.map((ov) => [toTaipeiDateString(ov.date), ov])
    );

    res.json(
      Array.from(infoMap.values()).map((info) => {
        const ov = overrideMap.get(info.date);
        const hasDailyOverride = Boolean(ov && (ov.hourly_price != null || ov.unlimited_price != null));
        const activePeriod = pickActivePricePeriod(pricePeriods, {
          date: info.date,
          dayInfo: info,
          isSelf: Boolean(info.is_self_service)
        });
        return {
          date: info.date,
          is_self_service: Boolean(info.is_self_service),
          day_type: info.type,
          price_type: info.price_type,
          day_type_source: info.source,
          closed_note: info.closed_note,
          hourly_price: ov?.hourly_price ?? null,
          unlimited_price: ov?.unlimited_price ?? null,
          has_daily_override: hasDailyOverride,
          price_period_id: activePeriod?.id ?? null,
          price_period_name: activePeriod?.name ?? null,
          has_price_override: hasDailyOverride || Boolean(activePeriod)
        };
      })
    );
  } catch (error) {
    console.error('Error fetching daily settings range:', error);
    res.status(500).json({ error: 'Failed to fetch daily settings range' });
  }
};
