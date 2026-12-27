import { useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import type { AxiosError } from 'axios';
import { batchUpdateDailySettings } from '../../../api/sessions';
import { toTaipeiDateString } from '@shared/time.js';
import {
  DAY_TYPE_LABELS,
  type AffectConfirmState,
  type BatchConfirmState
} from './sessionsTypes';

interface UseBatchOverrideStateOptions {
  selectedDates: string[];
  listDate: string;
  currentMonth: Date;
  showToast: (msg: string) => void;
  fetchDailySetting: (date: string) => Promise<void>;
  fetchMonthSessions: (monthDate?: Date) => Promise<void>;
  setAffectConfirmState: Dispatch<SetStateAction<AffectConfirmState | null>>;
}

export function useBatchOverrideState({
  selectedDates,
  listDate,
  currentMonth,
  showToast,
  fetchDailySetting,
  fetchMonthSessions,
  setAffectConfirmState
}: UseBatchOverrideStateOptions) {
  const [batchMode, setBatchMode] = useState<'selected' | 'range'>('selected');
  const [batchStartDate, setBatchStartDate] = useState(() => toTaipeiDateString(new Date()));
  const [batchEndDate, setBatchEndDate] = useState(() => toTaipeiDateString(new Date()));
  const [batchHourly, setBatchHourly] = useState('');
  const [batchUnlimited, setBatchUnlimited] = useState('');
  const [batchClearHourly, setBatchClearHourly] = useState(false);
  const [batchClearUnlimited, setBatchClearUnlimited] = useState(false);
  const [batchAllowUnlimited, setBatchAllowUnlimited] = useState<'unchanged' | 'true' | 'false'>('unchanged');
  const [batchConfirmState, setBatchConfirmState] = useState<BatchConfirmState | null>(null);
  const [batchDayType, setBatchDayType] = useState('unchanged');
  const [batchPriceType, setBatchPriceType] = useState('');
  const [batchClosedNote, setBatchClosedNote] = useState('');
  const [batchSelfAllowHourly, setBatchSelfAllowHourly] = useState(false);
  const [batchSelfAllowEquipment, setBatchSelfAllowEquipment] = useState(false);
  const [batchIronMode, setBatchIronMode] = useState('today');
  const [batchIronDate, setBatchIronDate] = useState('');
  const [batchIronTime, setBatchIronTime] = useState('');
  const [isBatching, setIsBatching] = useState(false);

  const handleBatchUpdatePrices = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const payload: Record<string, unknown> = {};
    let hourlySummary = '不變';
    if (batchClearHourly) {
      payload.clear_hourly_price = true;
      hourlySummary = '清除特價（改回全店價格）';
    } else if (String(batchHourly).trim() !== '') {
      const parsed = /^-?\d+$/.test(String(batchHourly).trim()) ? parseInt(String(batchHourly).trim(), 10) : batchHourly;
      payload.hourly_price = parsed;
      hourlySummary = `NT$ ${parsed}`;
    }

    let unlimitedSummary = '不變';
    if (batchClearUnlimited) {
      payload.clear_unlimited_price = true;
      unlimitedSummary = '清除特價（改回全店價格）';
    } else if (String(batchUnlimited).trim() !== '') {
      const parsed = /^-?\d+$/.test(String(batchUnlimited).trim()) ? parseInt(String(batchUnlimited).trim(), 10) : batchUnlimited;
      payload.unlimited_price = parsed;
      unlimitedSummary = `NT$ ${parsed}`;
    }

    const allowUnlimitedSummary = batchAllowUnlimited === 'true' ? '開放' : batchAllowUnlimited === 'false' ? '不開放' : '不變';
    if (batchAllowUnlimited === 'true') payload.allow_unlimited = true;
    else if (batchAllowUnlimited === 'false') payload.allow_unlimited = false;

    if (batchDayType !== 'unchanged') {
      payload.day_type = batchDayType;
      if (batchDayType === 'self' || batchDayType === 'closed') payload.price_type = batchPriceType || null;
      if (batchDayType === 'closed') payload.closed_note = batchClosedNote || null;
      if (batchDayType === 'self') {
        payload.self_allow_hourly = batchSelfAllowHourly;
        payload.self_allow_equipment = batchSelfAllowEquipment;
        payload.iron_mode = batchIronMode;
        payload.iron_date = batchIronMode === 'date' ? batchIronDate : null;
        payload.iron_time = batchIronTime.trim() || null;
      }
    }

    let daysCount = 0;
    if (batchMode === 'selected') {
      if (selectedDates.length === 0) return showToast('請先在上方月曆勾選日期');
      payload.dates = selectedDates;
      daysCount = selectedDates.length;
    } else {
      if (!batchStartDate || !batchEndDate || batchEndDate < batchStartDate) return showToast('請選擇有效的起訖日期');
      payload.start_date = batchStartDate;
      payload.end_date = batchEndDate;
      const startMs = new Date(`${batchStartDate}T00:00:00Z`).getTime();
      const endMs = new Date(`${batchEndDate}T00:00:00Z`).getTime();
      daysCount = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
    }

    setBatchConfirmState({
      payload,
      daysCount,
      hourlySummary,
      unlimitedSummary,
      allowUnlimitedSummary,
      selfServiceSummary:
        batchDayType === 'self'
          ? `半自助日（計時：${batchSelfAllowHourly ? '開放' : '未開放'}；智能板：${batchSelfAllowEquipment ? '開放' : '未開放'}${batchIronTime.trim() ? `；預計熨燙：${batchIronTime.trim()}` : ''}）`
          : DAY_TYPE_LABELS[batchDayType] || '不變'
    });
  };

  const executeBatchSubmit = async (payload: Record<string, unknown>, confirmAffected = false) => {
    setIsBatching(true);
    try {
      const res = await batchUpdateDailySettings({ ...payload, ...(confirmAffected ? { confirm_affected: true } : {}) });
      showToast(`批次修改成功！${res?.message || ''}`);
      await fetchDailySetting(listDate);
      await fetchMonthSessions(currentMonth);
    } catch (err) {
      const axiosErr = err as AxiosError<{ code?: string; error?: string; count?: number }> | null;
      const data = axiosErr?.response?.data;
      if (axiosErr?.response?.status === 409 && data?.code === 'AFFECTS_UNPAID' && !confirmAffected) {
        setAffectConfirmState({
          mode: 'batch',
          payload,
          message: data.error || `這些日期中有 ${data.count} 筆舊預約還沒付款，價格會變動，確定套用嗎？`
        });
        return;
      }
      showToast(data?.error || '批次修改失敗');
    } finally {
      setIsBatching(false);
    }
  };

  return {
    batchMode,
    setBatchMode,
    batchStartDate,
    setBatchStartDate,
    batchEndDate,
    setBatchEndDate,
    batchHourly,
    setBatchHourly,
    batchUnlimited,
    setBatchUnlimited,
    batchClearHourly,
    setBatchClearHourly,
    batchClearUnlimited,
    setBatchClearUnlimited,
    batchAllowUnlimited,
    setBatchAllowUnlimited,
    batchConfirmState,
    setBatchConfirmState,
    batchDayType,
    setBatchDayType,
    batchPriceType,
    setBatchPriceType,
    batchClosedNote,
    setBatchClosedNote,
    batchSelfAllowHourly,
    setBatchSelfAllowHourly,
    batchSelfAllowEquipment,
    setBatchSelfAllowEquipment,
    batchIronMode,
    setBatchIronMode,
    batchIronDate,
    setBatchIronDate,
    batchIronTime,
    setBatchIronTime,
    isBatching,
    handleBatchUpdatePrices,
    executeBatchSubmit
  };
}
