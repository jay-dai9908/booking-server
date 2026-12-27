import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { AxiosError } from 'axios';
import { addDays, endOfMonth, endOfWeek, format, startOfMonth, startOfWeek } from 'date-fns';
import {
  createBulkSessions,
  deleteSessionById,
  deleteSessionsByDate,
  getActiveSeatCount,
  getAdminEquipmentConfigs,
  getDailySettingByDate,
  getDailySettingsRange,
  getSessionKioskSettings,
  getSessionsByRange,
  getSessionsForDate,
  getSessionsGlobalDefaults,
  updateDailyDayType,
  updateDailySettingByDate,
  type ActivePricePeriodSummary,
  type DailyRangeItemDto,
  type SessionItemDto
} from '../../../api/sessions';
import { toTaipeiDateString } from '@shared/time.js';
import {
  filterMonthDaysByPredicate,
  getSessionsApiError,
  type AffectConfirmState,
  type BusinessHoursConfig,
  type KioskSettingsSummary
} from './sessionsTypes';
import { useClosureImpactActions } from './useClosureImpactActions';
import { useBatchOverrideState } from './useBatchOverrideState';

export function useSessionsPageState() {
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  }, []);

  const [deleteSessionTargetId, setDeleteSessionTargetId] = useState<number | null>(null);
  const [showDeleteAllConfirm, setShowDeleteAllConfirm] = useState(false);

  const [currentMonth, setCurrentMonth] = useState(() =>
    startOfMonth(new Date(`${toTaipeiDateString(new Date())}T00:00:00`))
  );
  const [selectedDates, setSelectedDates] = useState<string[]>(() => [toTaipeiDateString(new Date())]);
  const [listDate, setListDate] = useState(() => toTaipeiDateString(new Date()));
  const [monthSessionsMap, setMonthSessionsMap] = useState<Record<string, number>>({});
  const [monthDayInfoMap, setMonthDayInfoMap] = useState<Record<string, DailyRangeItemDto>>({});

  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('21:00');
  const [businessHours, setBusinessHours] = useState<BusinessHoursConfig>({
    weekday: { start: '10:00', end: '21:00' },
    saturday: { start: '09:00', end: '21:00' },
    sunday: { start: '09:00', end: '21:00' }
  });
  const [maxCapacity, setMaxCapacity] = useState<number | string>(16);
  const [seatCount, setSeatCount] = useState(16);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sessions, setSessions] = useState<SessionItemDto[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [allowUnlimited, setAllowUnlimited] = useState(true);

  const [globalWeekdayHourly, setGlobalWeekdayHourly] = useState<number | string>('');
  const [globalWeekdayUnlimited, setGlobalWeekdayUnlimited] = useState<number | string>('');
  const [globalWeekendHourly, setGlobalWeekendHourly] = useState<number | string>('');
  const [globalWeekendUnlimited, setGlobalWeekendUnlimited] = useState<number | string>('');
  const [globalSelfWeekdayHourly, setGlobalSelfWeekdayHourly] = useState<number | null>(null);
  const [globalSelfWeekdayUnlimited, setGlobalSelfWeekdayUnlimited] = useState<number | null>(null);
  const [globalSelfWeekendHourly, setGlobalSelfWeekendHourly] = useState<number | null>(null);
  const [globalSelfWeekendUnlimited, setGlobalSelfWeekendUnlimited] = useState<number | null>(null);
  const [resolvedDayPriceType, setResolvedDayPriceType] = useState('weekday');

  const [dailyHourly, setDailyHourly] = useState<string>('');
  const [dailyUnlimited, setDailyUnlimited] = useState<string>('');
  const [activePricePeriod, setActivePricePeriod] = useState<ActivePricePeriodSummary | null>(null);

  const [selectedDayType, setSelectedDayType] = useState('auto');
  const [selectedPriceType, setSelectedPriceType] = useState('');
  const [closedNote, setClosedNote] = useState('');
  const [affectConfirmState, setAffectConfirmState] = useState<AffectConfirmState | null>(null);
  const [isSelfService, setIsSelfService] = useState(false);
  const [selfAllowHourly, setSelfAllowHourly] = useState(false);
  const [selfAllowEquipment, setSelfAllowEquipment] = useState(false);
  const [ironMode, setIronMode] = useState('today');
  const [ironDate, setIronDate] = useState('');
  const [ironTime, setIronTime] = useState('');
  const [savingDailySelf, setSavingDailySelf] = useState(false);
  const [dailySelfError, setDailySelfError] = useState('');

  const didInitRef = useRef(false);
  const [kioskSettings, setKioskSettings] = useState<KioskSettingsSummary>({
    prepay_deadline_hour: 12,
    early_minutes: 30,
    after_close_minutes: 60,
    max_unpaid_self_bookings: 2,
    guide_config: null,
    self_cash_open: false
  });
  const [anySelfEquipmentEnabled, setAnySelfEquipmentEnabled] = useState(false);

  const fetchSeatCount = useCallback(async (date = listDate) => {
    try {
      const activeCount = await getActiveSeatCount(date);
      setSeatCount(activeCount);
    } catch {
      setSeatCount(16);
    }
  }, [listDate]);

  const fetchSessions = useCallback(async (date = listDate) => {
    setIsLoading(true);
    try {
      const list = await getSessionsForDate(date);
      setSessions(list);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  }, [listDate]);

  const closure = useClosureImpactActions({ listDate, showToast, refreshSessions: fetchSessions });
  const { resetClosureResult, fetchClosureImpact, clearClosureView } = closure;

  const fetchGlobalSetting = useCallback(async () => {
    try {
      const data = await getSessionsGlobalDefaults();
      setGlobalWeekdayHourly((data.weekday_hourly_price as number | string | undefined) ?? '');
      setGlobalWeekdayUnlimited((data.weekday_unlimited_price as number | string | undefined) ?? '');
      setGlobalWeekendHourly((data.weekend_hourly_price as number | string | undefined) ?? '');
      setGlobalWeekendUnlimited((data.weekend_unlimited_price as number | string | undefined) ?? '');
      setGlobalSelfWeekdayHourly((data.self_weekday_hourly_price as number | null | undefined) ?? null);
      setGlobalSelfWeekdayUnlimited((data.self_weekday_unlimited_price as number | null | undefined) ?? null);
      setGlobalSelfWeekendHourly((data.self_weekend_hourly_price as number | null | undefined) ?? null);
      setGlobalSelfWeekendUnlimited((data.self_weekend_unlimited_price as number | null | undefined) ?? null);
      const bh = data.business_hours_json as Partial<BusinessHoursConfig> | undefined;
      if (bh) {
        setBusinessHours({
          weekday: { start: bh.weekday?.start || '10:00', end: bh.weekday?.end || '21:00' },
          saturday: { start: bh.saturday?.start || '09:00', end: bh.saturday?.end || '21:00' },
          sunday: { start: bh.sunday?.start || '09:00', end: bh.sunday?.end || '21:00' }
        });
        if (bh.weekday?.start) setStartTime(bh.weekday.start);
        if (bh.weekday?.end) setEndTime(bh.weekday.end);
      }
      setMaxCapacity((data.default_session_capacity as number | undefined) ?? 16);
      void fetchSeatCount(listDate);
    } catch (err) {
      console.error('Error fetching global setting:', err);
    }
  }, [fetchSeatCount, listDate]);

  const fetchDailySetting = useCallback(async (date: string) => {
    try {
      const data = await getDailySettingByDate(date);
      setAllowUnlimited(data.allow_unlimited);
      setDailyHourly(data.hourly_price != null ? String(data.hourly_price) : '');
      setDailyUnlimited(data.unlimited_price != null ? String(data.unlimited_price) : '');
      setActivePricePeriod(data.active_price_period || null);
      setIsSelfService(Boolean(data.is_self_service));
      setResolvedDayPriceType(data.price_type || 'weekday');
      setSelectedDayType(data.raw_day_type || (data.is_self_service ? 'self' : 'auto'));
      setSelectedPriceType(data.raw_price_type || '');
      setClosedNote(data.closed_note || '');
      setSelfAllowHourly(Boolean(data.self_allow_hourly));
      setSelfAllowEquipment(Boolean(data.self_allow_equipment));
      setIronMode(data.iron_mode || 'today');
      setIronDate(data.iron_date ? String(data.iron_date).slice(0, 10) : '');
      setIronTime(data.iron_time ? String(data.iron_time).trim() : '');
      setDailySelfError('');
      if (data.day_type === 'closed') {
        resetClosureResult();
        void fetchClosureImpact(date);
      } else {
        clearClosureView();
      }
    } catch (err) {
      console.error('Error fetching daily setting:', err);
    }
  }, [clearClosureView, fetchClosureImpact, resetClosureResult]);

  const fetchMonthSessions = useCallback(async (monthDate = currentMonth) => {
    try {
      const mStart = format(startOfWeek(startOfMonth(monthDate)), 'yyyy-MM-dd');
      const mEnd = format(endOfWeek(endOfMonth(monthDate)), 'yyyy-MM-dd');
      const [sessList, rangeList] = await Promise.all([
        getSessionsByRange(mStart, mEnd),
        getDailySettingsRange(mStart, mEnd).catch(() => [] as DailyRangeItemDto[])
      ]);
      const map: Record<string, number> = {};
      sessList.forEach((s) => {
        const dStr =
          typeof s.session_date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s.session_date)
            ? s.session_date.slice(0, 10)
            : toTaipeiDateString(s.session_date);
        map[dStr] = (map[dStr] || 0) + 1;
      });
      setMonthSessionsMap(map);

      const infoMap: Record<string, DailyRangeItemDto> = {};
      rangeList.forEach((item) => {
        if (item?.date) infoMap[item.date] = item;
      });
      setMonthDayInfoMap(infoMap);
    } catch (err) {
      console.error('Error fetching month sessions:', err);
    }
  }, [currentMonth]);

  useEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;
    void fetchGlobalSetting();
    void getSessionKioskSettings()
      .then((d) => {
        if (d) {
          setKioskSettings({
            prepay_deadline_hour: (d.prepay_deadline_hour as number | undefined) ?? 12,
            early_minutes: (d.early_minutes as number | undefined) ?? 30,
            after_close_minutes: (d.after_close_minutes as number | undefined) ?? 60,
            max_unpaid_self_bookings: (d.max_unpaid_self_bookings as number | undefined) ?? 2,
            guide_config: (d.guide_config as Record<string, string> | null | undefined) || null,
            self_cash_open: Boolean(d.self_cash_open)
          });
        }
      })
      .catch((err) => console.error('Error fetching kiosk settings:', err));
    void getAdminEquipmentConfigs()
      .then((list) => setAnySelfEquipmentEnabled(list.some((c) => Boolean(c.self_enabled) && c.visibility_status !== 'HIDDEN')))
      .catch((err) => console.error('Error fetching equipment status:', err));
  }, [fetchGlobalSetting]);

  useEffect(() => {
    void fetchSessions(listDate);
    void fetchDailySetting(listDate);
    void fetchSeatCount(listDate);
  }, [listDate, fetchSessions, fetchDailySetting, fetchSeatCount]);

  useEffect(() => {
    void fetchMonthSessions(currentMonth);
  }, [currentMonth, fetchMonthSessions]);

  const saveDailyDayTypeAndSelf = async (confirmAffected = false) => {
    setSavingDailySelf(true);
    setDailySelfError('');
    try {
      await updateDailyDayType({
        date: listDate,
        day_type: selectedDayType,
        price_type: selectedDayType === 'self' || selectedDayType === 'closed' ? selectedPriceType || null : null,
        closed_note: selectedDayType === 'closed' ? closedNote : null,
        confirm_affected: confirmAffected
      });
      if (selectedDayType === 'self') {
        await updateDailySettingByDate({
          date: listDate,
          allow_unlimited: true,
          hourly_price: dailyHourly || null,
          unlimited_price: dailyUnlimited || null,
          is_self_service: true,
          self_allow_hourly: selfAllowHourly,
          self_allow_equipment: selfAllowEquipment,
          iron_mode: ironMode,
          iron_date: ironMode === 'date' ? ironDate : null,
          iron_time: ironTime.trim() || null
        });
        setAllowUnlimited(true);
        setIsSelfService(true);
      } else if (selectedDayType !== 'closed') {
        setIsSelfService(false);
      }
      showToast(selectedDayType === 'self' ? `已儲存 ${listDate} 的半自助日設定` : `已儲存 ${listDate} 的日期類型`);
      await fetchDailySetting(listDate);
      await fetchMonthSessions(currentMonth);
      await fetchSessions(listDate);
    } catch (err) {
      const axiosErr = err as AxiosError<{ code?: string; error?: string; count?: number }> | null;
      const data = axiosErr?.response?.data;
      if (axiosErr?.response?.status === 409 && data?.code === 'AFFECTS_UNPAID' && !confirmAffected) {
        setAffectConfirmState({
          mode: 'single',
          message: data.error || `這天有 ${data.count} 筆舊預約還沒付款，價格會變動，確定要套用嗎？`
        });
        return;
      }
      const msg = data?.error || '儲存日期設定失敗';
      setDailySelfError(msg);
      showToast(msg);
      await fetchDailySetting(listDate);
    } finally {
      setSavingDailySelf(false);
    }
  };

  const handleToggleUnlimited = async () => {
    const newValue = !allowUnlimited;
    setAllowUnlimited(newValue);
    try {
      await updateDailySettingByDate({ date: listDate, allow_unlimited: newValue });
    } catch (err) {
      console.error('Error updating daily setting:', err);
      setAllowUnlimited(!newValue);
      showToast('更新設定失敗');
    }
  };

  const handleUpdateDailyPrice = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    try {
      await updateDailySettingByDate({
        date: listDate,
        hourly_price: dailyHourly !== '' ? dailyHourly : null,
        unlimited_price: dailyUnlimited !== '' ? dailyUnlimited : null
      });
      showToast('單日覆蓋價格更新成功！');
      await fetchDailySetting(listDate);
      await fetchMonthSessions(currentMonth);
    } catch {
      showToast('更新失敗');
    }
  };

  const batch = useBatchOverrideState({
    selectedDates,
    listDate,
    currentMonth,
    showToast,
    fetchDailySetting,
    fetchMonthSessions,
    setAffectConfirmState
  });

  const handleCreateSession = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (selectedDates.length === 0) return showToast('請先在月曆上勾選至少一個欲新增時段的日期');
    setIsSubmitting(true);
    try {
      const sortedDates = [...selectedDates].sort();
      await createBulkSessions({
        session_dates: sortedDates,
        start_time: startTime,
        end_time: endTime,
        max_capacity: parseInt(String(maxCapacity), 10)
      });
      showToast(`時段新增成功！已為 ${sortedDates.length} 天新增 ${startTime} ~ ${endTime} 時段`);
      await fetchSessions(listDate);
      await fetchMonthSessions(currentMonth);
    } catch (err) {
      showToast(getSessionsApiError(err, '新增失敗'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDeleteSession = async () => {
    if (!deleteSessionTargetId) return;
    try {
      const data = await deleteSessionById(deleteSessionTargetId);
      showToast(data?.action === 'closed' ? '此時段有已取消的預約紀錄，已改為關閉' : '時段已刪除');
      await fetchSessions(listDate);
      await fetchMonthSessions(currentMonth);
    } catch (err) {
      showToast(getSessionsApiError(err, '刪除失敗'));
    } finally {
      setDeleteSessionTargetId(null);
    }
  };

  const handleConfirmDeleteAllForDate = async () => {
    try {
      const data = await deleteSessionsByDate(listDate);
      const d = data?.deletedCount ?? 0;
      const c = data?.closedCount ?? 0;
      const k = data?.keptCount ?? 0;
      showToast(`刪除 ${d} 個、關閉 ${c} 個（有已取消的預約紀錄）${k > 0 ? `；另有 ${k} 個確認中時段保留` : ''}`);
      await fetchSessions(listDate);
      await fetchMonthSessions(currentMonth);
    } catch (err) {
      showToast(getSessionsApiError(err, '刪除失敗'));
    } finally {
      setShowDeleteAllConfirm(false);
    }
  };

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(monthStart);
  const calendarStartDate = startOfWeek(monthStart);
  const calendarEndDate = endOfWeek(monthEnd);
  const calendarDays: Date[] = [];
  let cursor = calendarStartDate;
  while (cursor <= calendarEndDate) {
    calendarDays.push(cursor);
    cursor = addDays(cursor, 1);
  }

  const applyQuickSelection = (dates: string[]) => {
    setSelectedDates(dates);
    if (dates.length > 0) setListDate(dates[0]);
  };

  return {
    toastMsg,
    showToast,
    deleteSessionTargetId,
    setDeleteSessionTargetId,
    showDeleteAllConfirm,
    setShowDeleteAllConfirm,
    currentMonth,
    setCurrentMonth,
    selectedDates,
    setSelectedDates,
    listDate,
    setListDate,
    monthSessionsMap,
    monthDayInfoMap,
    calendarDays,
    startTime,
    setStartTime,
    endTime,
    setEndTime,
    businessHours,
    maxCapacity,
    setMaxCapacity,
    seatCount,
    isSubmitting,
    sessions,
    isLoading,
    allowUnlimited,
    globalWeekdayHourly,
    globalWeekdayUnlimited,
    globalWeekendHourly,
    globalWeekendUnlimited,
    globalSelfWeekdayHourly,
    globalSelfWeekdayUnlimited,
    globalSelfWeekendHourly,
    globalSelfWeekendUnlimited,
    resolvedDayPriceType,
    dailyHourly,
    setDailyHourly,
    dailyUnlimited,
    setDailyUnlimited,
    activePricePeriod,
    ...batch,
    selectedDayType,
    setSelectedDayType,
    selectedPriceType,
    setSelectedPriceType,
    closedNote,
    setClosedNote,
    affectConfirmState,
    setAffectConfirmState,
    isSelfService,
    setIsSelfService,
    selfAllowHourly,
    setSelfAllowHourly,
    selfAllowEquipment,
    setSelfAllowEquipment,
    ironMode,
    setIronMode,
    ironDate,
    setIronDate,
    ironTime,
    setIronTime,
    savingDailySelf,
    dailySelfError,
    setDailySelfError,
    kioskSettings,
    anySelfEquipmentEnabled,
    closure,
    fetchDailySetting,
    fetchMonthSessions,
    saveDailyDayTypeAndSelf,
    handleToggleUnlimited,
    handleUpdateDailyPrice,
    handleCreateSession,
    handleConfirmDeleteSession,
    handleConfirmDeleteAllForDate,
    handleSelectWeekdays: () => applyQuickSelection(filterMonthDaysByPredicate(monthStart, monthEnd, (_d, _s, dow) => dow >= 2 && dow <= 5)),
    handleSelectMonToFri: () => applyQuickSelection(filterMonthDaysByPredicate(monthStart, monthEnd, (_d, _s, dow) => dow >= 1 && dow <= 5)),
    handleSelectWeekends: () => applyQuickSelection(filterMonthDaysByPredicate(monthStart, monthEnd, (_d, _s, dow) => dow === 0 || dow === 6)),
    handleSelectUnscheduledDays: () => applyQuickSelection(filterMonthDaysByPredicate(monthStart, monthEnd, (_d, s) => !monthSessionsMap[s])),
    handleSelectAllMonth: () => applyQuickSelection(filterMonthDaysByPredicate(monthStart, monthEnd, () => true)),
    handleClearSelected: () => setSelectedDates([]),
    handleDateCellClick: (date: Date) => {
      const dateStr = format(date, 'yyyy-MM-dd');
      const isPast = dateStr < toTaipeiDateString(new Date());
      setListDate(dateStr);
      if (!isPast) {
        setSelectedDates((prev) => (prev.includes(dateStr) ? prev.filter((d) => d !== dateStr) : [...prev, dateStr].sort()));
      }
    }
  };
}
