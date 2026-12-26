import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useServerClock } from '../../../hooks/admin/useServerClock';
import { useSessionRange, BOOKING_LOOKAHEAD_DAYS } from '../../../hooks/customer/useSessions';
import { parseYMD } from '../../../utils/customer/pricing';
import { dayState } from '../../../utils/customer/availability';
import { toTaipeiDateString } from '@shared/time.js';
import { getFloorLiveWithEtag } from '../../../api/floor';
import { nextSelectedDate } from '../../../utils/admin/floorSelectors';
import { FLOOR_OFFLINE_MSG } from '../../../contexts/FloorOfflineContext';
import type { FloorLiveResponse } from '@shared/types/floor.js';

export interface UseSeatingLiveResult {
  todayStr: string;
  selectedDate: string;
  setSelectedDate: React.Dispatch<React.SetStateAction<string>>;
  calendarMonth: Date;
  setCalendarMonth: React.Dispatch<React.SetStateAction<Date>>;
  sessionsByDate: Record<string, Array<Record<string, unknown>>>;
  adminDateItems: Array<{ dateStr: string; state: string }>;
  floorData: FloorLiveResponse | null;
  setFloorData: React.Dispatch<React.SetStateAction<FloorLiveResponse | null>>;
  loading: boolean;
  error: string | null;
  lastOkAt: string | null;
  floorOffline: boolean;
  offlineContextValue: { offline: boolean; reason: string };
  refresh: () => Promise<void>;
  getServerNow: () => Date;
  toastMessage: string | null;
  showToast: (msg: string) => void;
}

export function useSeatingLive(): UseSeatingLiveResult {
  const [searchParams] = useSearchParams();
  const queryDateParam = searchParams.get('date');
  const { getServerNow, syncWithServerNow } = useServerClock();
  const [clockTick, setClockTick] = useState(0);
  const todayStr = toTaipeiDateString(getServerNow());
  const [selectedDate, setSelectedDate] = useState(() =>
    queryDateParam && /^\d{4}-\d{2}-\d{2}$/.test(queryDateParam)
      ? queryDateParam
      : toTaipeiDateString(new Date())
  );
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => parseYMD(selectedDate) as Date);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  }, []);

  useEffect(() => {
    if (queryDateParam && /^\d{4}-\d{2}-\d{2}$/.test(queryDateParam)) {
      setSelectedDate(queryDateParam);
      setCalendarMonth(parseYMD(queryDateParam) as Date);
    }
  }, [queryDateParam]);

  const { rangeStartStr, rangeEndStr } = useMemo(() => {
    const addDays = (baseStr: string, delta: number): string => {
      const dt = parseYMD(baseStr) as Date;
      dt.setDate(dt.getDate() + delta);
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    };
    const baseStart = addDays(todayStr, -14);
    const baseEnd = addDays(todayStr, BOOKING_LOOKAHEAD_DAYS - 1);
    if (selectedDate && (selectedDate < baseStart || selectedDate > baseEnd)) {
      return { rangeStartStr: addDays(selectedDate, -14), rangeEndStr: addDays(selectedDate, 14) };
    }
    return { rangeStartStr: baseStart, rangeEndStr: baseEnd };
  }, [todayStr, selectedDate]);

  const { sessionsByDate } = useSessionRange(rangeStartStr, rangeEndStr);

  const adminDateItems = useMemo(() => {
    const items: Array<{ dateStr: string; state: string }> = [];
    const cur = parseYMD(rangeStartStr) as Date;
    const end = parseYMD(rangeEndStr) as Date;
    let guard = 0;
    while (cur <= end && guard < 180) {
      const dStr = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`;
      const daySessions = sessionsByDate[dStr] || [];
      items.push({ dateStr: dStr, state: String(dayState(dStr, daySessions)) });
      cur.setDate(cur.getDate() + 1);
      guard++;
    }
    return items;
  }, [rangeStartStr, rangeEndStr, sessionsByDate]);

  // Live floor polling with ETag 304 (only polls while page is visible; refreshes immediately on visibility restore)
  const [floorData, setFloorData] = useState<FloorLiveResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastOkAt, setLastOkAt] = useState<string | null>(null);
  const [floorOffline, setFloorOffline] = useState(false);
  const etagRef = useRef<string | null>(null);
  const requestSeqRef = useRef(0);
  const failCountRef = useRef(0);
  const syncClockRef = useRef(syncWithServerNow);
  const getClockRef = useRef(getServerNow);
  syncClockRef.current = syncWithServerNow;
  getClockRef.current = getServerNow;

  const fetchLive = useCallback(async (isManual = false) => {
    const seq = ++requestSeqRef.current;
    try {
      const res = await getFloorLiveWithEtag(
        selectedDate ? { date: selectedDate } : undefined,
        !isManual ? etagRef.current : null
      );
      if (seq !== requestSeqRef.current) return;

      failCountRef.current = 0;
      setFloorOffline(false);
      setError(null);

      if (res.status === 304) {
        if (res.serverNow) {
          syncClockRef.current?.(res.serverNow);
          setLastOkAt(res.serverNow);
        } else {
          const fallbackNow = getClockRef.current?.();
          setLastOkAt(
            fallbackNow instanceof Date && !Number.isNaN(fallbackNow.getTime())
              ? fallbackNow.toISOString()
              : new Date().toISOString()
          );
        }
        setLoading(false);
        return;
      }

      if (res.etag) etagRef.current = res.etag;
      const okNow = res.data?.server_now || res.serverNow || new Date().toISOString();
      syncClockRef.current?.(okNow);
      setLastOkAt(okNow);
      setFloorData(res.data);
    } catch (err: unknown) {
      if (seq !== requestSeqRef.current) return;
      console.error('[useSeatingLive] Error fetching live floor:', err);
      const resp = (err as { response?: { status?: number; data?: { error?: string } } })?.response;
      if (resp?.status !== 401 && resp?.status !== 403) {
        failCountRef.current += 1;
        if (failCountRef.current >= 2) setFloorOffline(true);
      }
      setError(resp?.data?.error || (err instanceof Error ? err.message : '載入失敗'));
    } finally {
      if (seq === requestSeqRef.current) setLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    setLoading(true);
    etagRef.current = null;
    fetchLive(true);

    const timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        fetchLive(false);
      }
    }, 8000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchLive(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [fetchLive]);

  const refresh = useCallback(() => fetchLive(true), [fetchLive]);

  const offlineContextValue = useMemo(
    () => ({ offline: floorOffline, reason: FLOOR_OFFLINE_MSG }),
    [floorOffline]
  );

  useEffect(() => {
    const timer = setInterval(() => setClockTick((t) => t + 1), 60000);
    return () => clearInterval(timer);
  }, []);

  const prevTodayRef = useRef(todayStr);
  useEffect(() => {
    const prevToday = prevTodayRef.current;
    if (!prevToday && todayStr) {
      prevTodayRef.current = todayStr;
      return;
    }
    if (todayStr && prevToday && todayStr > prevToday) {
      prevTodayRef.current = todayStr;
      setSelectedDate((cur) => {
        const next = nextSelectedDate({ selectedDate: cur, prevToday, newToday: todayStr });
        if (next !== cur) {
          setCalendarMonth(parseYMD(next) as Date);
          const [, m, d] = next.split('-');
          showToast(`已切換到今天（${Number(m)}/${Number(d)}）`);
        }
        return next;
      });
    }
  }, [todayStr, clockTick, showToast]);

  useEffect(() => {
    const handleSyncError = (e: Event) => {
      const detail = (e as CustomEvent<{ message?: string }>).detail;
      showToast(detail?.message || '結帳修改沒有存到，請重新打開確認');
    };
    window.addEventListener('sg-sync-error', handleSyncError);
    return () => window.removeEventListener('sg-sync-error', handleSyncError);
  }, [showToast]);

  return {
    todayStr,
    selectedDate,
    setSelectedDate,
    calendarMonth,
    setCalendarMonth,
    sessionsByDate,
    adminDateItems,
    floorData,
    setFloorData,
    loading,
    error,
    lastOkAt,
    floorOffline,
    offlineContextValue,
    refresh,
    getServerNow,
    toastMessage,
    showToast
  };
}
