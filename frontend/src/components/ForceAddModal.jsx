import React, { useState, useEffect, useMemo } from 'react';
import { User, Phone, Users, Clock, Sparkles } from 'lucide-react';
import api from '../api/axios';
import ResponsivePanel from './admin/ResponsivePanel';
import Button from './customer/Button';
import { isSessionPast } from '../utils/admin/floorSelectors';
import { walkInBillingEndAt } from '../../../shared/floorSelectors.js';
import { formatTimeHHmm, toTaipeiDateString } from '../../../shared/time.js';
import { useFloorOffline } from '../contexts/FloorOfflineContext';

export default function ForceAddModal({
  isOpen,
  onClose,
  selectedSessionId,
  preselectedSeats = [],
  initialPax = null,
  sessions = [],
  selectedDate = null,
  now = null,
  onSuccess
}) {
  const { offline: floorOffline, reason: offlineReason } = useFloorOffline();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [pax, setPax] = useState(() => (initialPax || (preselectedSeats.length > 0 ? preselectedSeats.length : 1)));
  const [isUnlimited, setIsUnlimited] = useState(false);
  const [isForceWait, setIsForceWait] = useState(false);
  const [selectedSessionIds, setSelectedSessionIds] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [seatConflict, setSeatConflict] = useState(false);
  const [insufficientSeats, setInsufficientSeats] = useState(false);

  // Sort sessions chronologically
  const sortedSessions = useMemo(() => {
    return [...sessions].sort((a, b) => a.start_time.localeCompare(b.start_time));
  }, [sessions]);

  const rawBaseNow = now ? (now instanceof Date ? now : new Date(now)) : new Date();
  const validBaseNow = Number.isFinite(rawBaseNow.getTime()) ? rawBaseNow : new Date();
  const todayStr = toTaipeiDateString(validBaseNow);
  const rawTargetDate = sortedSessions[0]?.session_date || selectedDate || null;
  const targetDateStr = rawTargetDate ? toTaipeiDateString(rawTargetDate) : '';
  const isTargetToday = !targetDateStr || targetDateStr === todayStr;

  // Default selection starting from "now"
  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setSeatConflict(false);
    setInsufficientSeats(false);
    setIsSubmitting(false);
    if (initialPax != null) {
      setPax(initialPax);
    } else if (preselectedSeats.length > 0) {
      setPax(preselectedSeats.length);
    }

    if (selectedSessionId) {
      setSelectedSessionIds([selectedSessionId]);
      return;
    }

    if (sortedSessions.length > 0) {
      const foundIdx = sortedSessions.findIndex(s => !isSessionPast(s));
      const startIdx = foundIdx >= 0 ? foundIdx : Math.max(0, sortedSessions.length - 1);
      const endIdx = foundIdx >= 0 ? Math.min(sortedSessions.length - 1, startIdx + 1) : startIdx;
      const validRange = foundIdx >= 0
        ? sortedSessions.slice(startIdx, endIdx + 1).filter(s => !isSessionPast(s))
        : [sortedSessions[startIdx]];
      setSelectedSessionIds(validRange.map(s => s.id));
    } else {
      setSelectedSessionIds([]);
    }
  }, [isOpen, selectedSessionId, sortedSessions, initialPax, preselectedSeats]);

  if (!isOpen) return null;

  const handleToggleSession = (sId) => {
    const sIndex = sortedSessions.findIndex(s => s.id === sId);
    const hasUpcoming = sortedSessions.some(s => !isSessionPast(s));
    if (sIndex < 0 || (hasUpcoming && isSessionPast(sortedSessions[sIndex]))) return;

    if (selectedSessionIds.length === 0) {
      setSelectedSessionIds([sId]);
      return;
    }

    const currentIndices = selectedSessionIds
      .map(id => sortedSessions.findIndex(s => s.id === id))
      .filter(i => i >= 0)
      .sort((a, b) => a - b);

    const minIdx = currentIndices[0];
    const maxIdx = currentIndices[currentIndices.length - 1];

    if (sIndex < minIdx) {
      // Extend range left
      setSelectedSessionIds(sortedSessions.slice(sIndex, maxIdx + 1).map(s => s.id));
    } else if (sIndex > maxIdx) {
      // Extend range right
      setSelectedSessionIds(sortedSessions.slice(minIdx, sIndex + 1).map(s => s.id));
    } else {
      // Clicked inside or boundary: reset to just this slot
      setSelectedSessionIds([sId]);
    }
  };

  const handleSubmit = async (e, { skipPreselected = false, forceWait = false } = {}) => {
    if (e) e.preventDefault();
    const cleanName = name.trim();
    const paxNum = parseInt(pax, 10);
    const effectiveForceWait = Boolean(forceWait || isForceWait);

    if (!cleanName) {
      setError('請輸入顧客姓名');
      return;
    }
    if (!paxNum || paxNum < 1) {
      setError('人數必須至少 1 位');
      return;
    }
    if (selectedSessionIds.length === 0) {
      setError('請至少選擇一個時段');
      return;
    }

    try {
      setIsSubmitting(true);
      setError('');
      setSeatConflict(false);
      setInsufficientSeats(false);

      // Chronologically sorted session IDs
      const sortedIds = [...selectedSessionIds].sort((a, b) => {
        const sA = sortedSessions.find(s => s.id === a);
        const sB = sortedSessions.find(s => s.id === b);
        return (sA?.start_time || '').localeCompare(sB?.start_time || '');
      });

      const res = await api.post('/reservations/admin', {
        name: cleanName,
        phone: phone.trim() || null,
        pax: paxNum,
        session_ids: sortedIds,
        isUnlimited,
        isForceWait: effectiveForceWait,
        forceSplit: true,
        isWalkIn: isTargetToday,
        attendance: isTargetToday ? (effectiveForceWait ? null : 'checked_in') : null,
        autoCheckIn: isTargetToday ? !effectiveForceWait : false,
        assigned_seats: (!effectiveForceWait && !skipPreselected && preselectedSeats.length > 0)
          ? preselectedSeats.slice(0, paxNum)
          : undefined,
        equipments: []
      });

      const bookingRef = res.data?.reservation?.booking_ref;
      const assignedSeats = res.data?.reservation?.assigned_seats || [];
      const serverAttendance = res.data?.reservation?.attendance ?? null;
      const isAutoCheckedIn = serverAttendance === 'checked_in';

      const bookedSessions = sortedSessions.filter(s => sortedIds.includes(s.id));
      const startTime = bookedSessions[0]?.start_time || '';
      const endTime = bookedSessions[bookedSessions.length - 1]?.end_time || '';

      const createdBooking = {
        booking_ref: bookingRef,
        name: cleanName,
        phone: phone.trim() || null,
        pax: paxNum,
        assigned_seats: assignedSeats,
        attendance: serverAttendance,
        is_auto_checked_in: isAutoCheckedIn,
        reason: res.data?.reservation?.reason,
        start_time: startTime,
        end_time: endTime,
        sessions: bookedSessions,
        is_unlimited: isUnlimited,
        isForceWait: effectiveForceWait
      };

      onClose();
      if (onSuccess) {
        onSuccess(
          (effectiveForceWait || !isTargetToday || !isAutoCheckedIn) ? null : createdBooking,
          effectiveForceWait,
          createdBooking
        );
      }

      // Reset
      setName('');
      setPhone('');
      setPax(1);
      setIsUnlimited(false);
      setIsForceWait(false);
    } catch (err) {
      console.error('Failed to create walk-in reservation:', err);
      const errCode = err.response?.data?.code;
      const isConflict = err.response?.status === 409 && errCode === 'SEAT_CONFLICT';
      setSeatConflict(isConflict);
      setInsufficientSeats(errCode === 'INSUFFICIENT_SEATS');
      setError(err.response?.data?.error || '建立失敗，請稍後再試');
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedSessionsList = sortedSessions.filter(s => selectedSessionIds.includes(s.id));
  const timeSummary = selectedSessionsList.length > 0
    ? `${selectedSessionsList[0].start_time} 到 ${selectedSessionsList[selectedSessionsList.length - 1].end_time}（${selectedSessionsList.length} 小時）`
    : '尚未選取時段';
  const estWalkInEnd = (() => {
    if (!isTargetToday || !selectedSessionsList.length) return null;
    return walkInBillingEndAt({
      billingStartAt: validBaseNow,
      bookedMinutes: selectedSessionsList.length * 60
    });
  })();
  const estWalkInEndHM = estWalkInEnd ? formatTimeHHmm(estWalkInEnd) : '';

  return (
    <ResponsivePanel
      isOpen={isOpen}
      onClose={onClose}
      title={isTargetToday ? '現場加人' : '補建／預建預約'}
      subtitle={
        isTargetToday
          ? (isForceWait ? '加入等待區' : '建立後直接帶位')
          : (isForceWait ? '加入等待區（非今日不自動報到）' : '非今日不自動報到')
      }
      footer={
        <div className="space-y-2">
          {error && (
            <div className="p-2.5 rounded-xl bg-sg-danger-soft text-sg-danger text-[12px] font-bold flex items-center justify-between gap-2 flex-wrap">
              <span>{error}</span>
              {seatConflict && (
                <button
                  type="button"
                  data-testid="force-add-auto-seat-btn"
                  onClick={() => handleSubmit(null, { skipPreselected: true })}
                  disabled={floorOffline || isSubmitting}
                  className="px-2.5 py-1 rounded-lg bg-white border border-sg-danger/40 text-sg-danger hover:bg-sg-paper text-[11px] font-bold cursor-pointer disabled:opacity-50"
                >
                  改由系統安排座位
                </button>
              )}
              {insufficientSeats && (
                <button
                  type="button"
                  data-testid="force-add-fallback-wait-btn"
                  onClick={() => {
                    setIsForceWait(true);
                    handleSubmit(null, { forceWait: true });
                  }}
                  disabled={floorOffline || isSubmitting}
                  className="px-2.5 py-1 rounded-lg bg-white border border-sg-danger/40 text-sg-danger hover:bg-sg-paper text-[11px] font-bold cursor-pointer disabled:opacity-50"
                >
                  放入等待區
                </button>
              )}
            </div>
          )}
          <div className="flex items-center justify-between">
            <Button
              variant="secondary"
              size="sm"
              onClick={onClose}
              disabled={isSubmitting}
            >
              取消
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={handleSubmit}
              loading={isSubmitting}
              disabled={floorOffline}
              title={floorOffline ? offlineReason : undefined}
            >
              {isForceWait ? '放入等待區' : (isTargetToday ? '下一步：安排座位' : '建立預約')}
            </Button>
          </div>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4 py-2">
        {/* Name and Phone */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[12px] font-bold text-sg-ink mb-1">
              顧客姓名 <span className="text-sg-danger">*</span>
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-sg-muted absolute left-3 top-2.5" />
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：王先生"
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-sg-line text-[13px] text-sg-ink focus:outline-none focus:border-sg-brown"
              />
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-bold text-sg-ink mb-1">
              電話 <span className="text-sg-muted text-[11px] font-normal">（選填）</span>
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-sg-muted absolute left-3 top-2.5" />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={'0912345678' /* // check-secrets: fake-data */}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-sg-line text-[13px] text-sg-ink focus:outline-none focus:border-sg-brown"
              />
            </div>
          </div>
        </div>

        {/* Pax */}
        <div>
          <label className="block text-[12px] font-bold text-sg-ink mb-1">
            人數
          </label>
          <div className="flex items-center gap-3">
            <div className="flex items-center border border-sg-line rounded-xl overflow-hidden bg-white">
              <button
                type="button"
                onClick={() => setPax(prev => Math.max(1, prev - 1))}
                className="px-3.5 py-2 text-[14px] font-bold text-sg-ink hover:bg-sg-paper active:bg-sg-line transition"
              >
                −
              </button>
              <span className="w-12 text-center text-[14px] font-bold font-num text-sg-ink">
                {pax}
              </span>
              <button
                type="button"
                onClick={() => setPax(prev => prev + 1)}
                className="px-3.5 py-2 text-[14px] font-bold text-sg-ink hover:bg-sg-paper active:bg-sg-line transition"
              >
                +
              </button>
            </div>
            <span className="text-[12px] text-sg-muted">位顧客</span>
          </div>
        </div>

        {/* Sessions Continuous Selection */}
        <div className="space-y-1.5 pt-2 border-t border-sg-line">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-bold text-sg-ink">時段選擇</span>
            <span className="text-[11px] text-sg-muted font-num">{timeSummary}</span>
          </div>
          {estWalkInEndHM && (
            <div data-testid="walkin-hold-hint" className="text-[11px] text-sg-muted text-right font-num">
              從入座起算 {selectedSessionsList.length} 小時，可使用到 {estWalkInEndHM}，座位保留到 {estWalkInEndHM}
            </div>
          )}

          <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 max-h-48 overflow-y-auto p-1 bg-sg-paper/40 rounded-2xl border border-sg-line">
            {sortedSessions.map((s) => {
              const hasUpcoming = sortedSessions.some(sess => !isSessionPast(sess));
              const isPast = hasUpcoming && isSessionPast(s);
              const isSelected = selectedSessionIds.includes(s.id);
              const remaining = s.remaining_capacity ?? s.max_capacity ?? 0;
              return (
                <button
                  key={s.id}
                  type="button"
                  disabled={isPast}
                  onClick={() => !isPast && handleToggleSession(s.id)}
                  className={`p-2 rounded-xl border text-center transition ${
                    isPast
                      ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed opacity-60'
                      : isSelected
                      ? 'bg-sg-brown text-white border-sg-brown font-bold shadow-xs'
                      : 'bg-white text-sg-ink border-sg-line hover:border-sg-brown'
                  }`}
                >
                  <span className="block text-[12px] font-num">{s.start_time}</span>
                  <span className="block text-[10px] opacity-75">
                    {isPast ? '已過' : `餘 ${remaining}`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Toggles */}
        <div className="space-y-3 pt-2 border-t border-sg-line">
          {/* Unlimited play */}
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[13px] font-bold text-sg-ink block">是否當日不限時</span>
              <span className="text-[11px] text-sg-muted block">依全日不限時費率計價</span>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={isUnlimited}
                onChange={(e) => setIsUnlimited(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-sg-line peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-sg-line after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-sg-brown"></div>
            </label>
          </div>

          {/* Wait area toggle */}
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[13px] font-bold text-sg-ink block">先放入等待區</span>
              <span className="text-[11px] text-sg-muted block">預設直接安排座位帶位；如現場爆滿可改放入等候區</span>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={isForceWait}
                onChange={(e) => setIsForceWait(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-sg-line peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-sg-line after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-sg-brown"></div>
            </label>
          </div>
        </div>
      </form>
    </ResponsivePanel>
  );
}
