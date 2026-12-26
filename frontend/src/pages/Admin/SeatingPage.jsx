import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Users,
  Clock,
  Sparkles,
  AlertTriangle,
  Play,
  Pause,
  RotateCcw,
  CheckCircle2,
  X,
  Plus,
  MoreVertical,
  ChevronRight,
  ChevronDown,
  Info,
  Calendar,
  Layers,
  ArrowRightLeft,
  Ticket,
  Search,
  MessageSquare,
  Lock,
  UserX,
  MoreHorizontal,
  LogOut,
  Monitor,
  DoorOpen
} from 'lucide-react';
import api from '../../api/axios';
import { useLiveFloor } from '../../hooks/admin/useLiveFloor';
import { useServerClock } from '../../hooks/admin/useServerClock';
import SegmentedTabs from '../../components/admin/SegmentedTabs';
import StatusPill from '../../components/admin/StatusPill';
import ResponsivePanel from '../../components/admin/ResponsivePanel';
import ReasonChips from '../../components/admin/ReasonChips';
import ConfirmPanel from '../../components/admin/ConfirmPanel';
import Button from '../../components/customer/Button';
import DateStrip from '../../components/customer/DateStrip';
import MonthBar from '../../components/customer/MonthBar';
import MonthCalendar from '../../components/customer/MonthCalendar';
import { useSessionRange, BOOKING_LOOKAHEAD_DAYS } from '../../hooks/customer/useSessions';
import { parseYMD } from '../../utils/customer/pricing';
import { dayState } from '../../utils/customer/availability';

// Floor components
import FloorPlan from '../../components/admin/floor/FloorPlan';
import MiniMap from '../../components/admin/floor/MiniMap';
import TableCard from '../../components/admin/floor/TableCard';
import TimelineGrid from '../../components/admin/floor/TimelineGrid';
import CheckInPanel from '../../components/admin/floor/CheckInPanel';
import SeatActionPanel from '../../components/admin/floor/SeatActionPanel';
import TablePanel from '../../components/admin/floor/TablePanel';
import MoveGroupModal from '../../components/admin/floor/MoveGroupModal';
import AlertList from '../../components/admin/floor/AlertList';
import KioskQuickPanel from '../../components/admin/floor/KioskQuickPanel';

// Modals
import CheckoutWorkbench from '../../components/admin/checkout/CheckoutWorkbench';
import ReservationDetailsModal from '../../components/ReservationDetailsModal';
import ForceAddModal from '../../components/ForceAddModal';
import EquipmentAddonModal from '../../components/EquipmentAddonModal';
import ExtendTimeModal from '../../components/ExtendTimeModal';
import SendLineMessageModal from '../../components/SendLineMessageModal';

import { swapBoundaryOptions, formatTimerHMM, formatTimeHHmm, formatDiffMinutesText, toTaipeiDateString } from '@shared/time.js';
import { displayBoardName } from '@shared/billing.js';
import {
  bookedMinutes,
  bookingTimeRange,
  bookingDurationText,
  personElapsedMinutes,
  formatElapsedText,
  personTimerState,
  formatOverdueText,
  groupTimerPill,
  formatBookingRef,
  isBookingCompleted,
  groupBookingsByAttendance,
  isSeatOccupied,
  buildSeatStates,
  matchesFilter,
  nextSelectedDate
} from '../../utils/admin/floorSelectors';
import { FloorOfflineContext, FLOOR_OFFLINE_MSG } from '../../contexts/FloorOfflineContext';

function getBookingHourSlots(booking) {
  if (!booking?.start_at || !booking?.end_at) return [];
  const sStr = formatTimeHHmm(booking.start_at);
  const eStr = formatTimeHHmm(booking.end_at);
  if (!sStr || !eStr) return [];
  const sHour = parseInt(sStr.split(':')[0], 10);
  let eHour = parseInt(eStr.split(':')[0], 10);
  const eMin = parseInt(eStr.split(':')[1] || '0', 10);
  if (eMin > 0) eHour += 1;
  if (eHour < sHour) eHour += 24;

  const slots = [];
  for (let h = sHour; h <= eHour; h++) {
    const displayH = (h % 24).toString().padStart(2, '0');
    slots.push(`${displayH}:00`);
  }
  return slots;
}

export default function SeatingPage() {
  // Navigation & Tabs
  const [activeTab, setActiveTab] = useState(() => {
    const saved = localStorage.getItem('shiguang_seating_tab');
    if (saved) return saved;
    return typeof window !== 'undefined' && window.innerWidth >= 768 ? 'floor' : 'list';
  });

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    localStorage.setItem('shiguang_seating_tab', tab);
  };

  // Date selection & live data polling (server clock drives midnight auto-switch)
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
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [isMonthExpanded, setIsMonthExpanded] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => parseYMD(selectedDate));

  useEffect(() => {
    if (queryDateParam && /^\d{4}-\d{2}-\d{2}$/.test(queryDateParam)) {
      setSelectedDate(queryDateParam);
      setCalendarMonth(parseYMD(queryDateParam));
    }
  }, [queryDateParam]);

  const { rangeStartStr, rangeEndStr } = useMemo(() => {
    const addDays = (baseStr, delta) => {
      const dt = parseYMD(baseStr);
      dt.setDate(dt.getDate() + delta);
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    };
    const baseStart = addDays(todayStr, -14);
    const baseEnd = addDays(todayStr, BOOKING_LOOKAHEAD_DAYS - 1);
    if (selectedDate && (selectedDate < baseStart || selectedDate > baseEnd)) {
      return {
        rangeStartStr: addDays(selectedDate, -14),
        rangeEndStr: addDays(selectedDate, 14)
      };
    }
    return {
      rangeStartStr: baseStart,
      rangeEndStr: baseEnd
    };
  }, [todayStr, selectedDate]);

  const { sessionsByDate } = useSessionRange(rangeStartStr, rangeEndStr);

  const adminDateItems = useMemo(() => {
    const items = [];
    const cur = parseYMD(rangeStartStr);
    const end = parseYMD(rangeEndStr);
    let guard = 0;
    while (cur <= end && guard < 180) {
      const dStr = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`;
      const daySessions = sessionsByDate[dStr] || [];
      items.push({ dateStr: dStr, state: dayState(dStr, daySessions) });
      cur.setDate(cur.getDate() + 1);
      guard++;
    }
    return items;
  }, [rangeStartStr, rangeEndStr, sessionsByDate]);

  const handleSelectSeatingDate = (newDate) => {
    setSelectedDate(newDate);
    setCalendarMonth(parseYMD(newDate));
    setSelectedSlot('現在');
    setSeatActionTarget(null);
    setSelectedTableForPanel(null);
    setIsMonthExpanded(false);
    setShowDatePicker(false);
  };

  // Time slot filter for floor plan: '現在' | '10:00' | '11:00' ...
  const [selectedSlot, setSelectedSlot] = useState('現在');

  // Search input state
  const [searchQuery, setSearchQuery] = useState('');

  // Filter chips: 'all' | 'alert' | 'pending' | 'empty'
  const [filterMode, setFilterMode] = useState('all');

  // Live data polling
  const {
    data: floorData,
    loading,
    error,
    lastOkAt,
    offline: floorOffline,
    refresh,
    setData: setFloorData
  } = useLiveFloor(selectedDate, 8000, { syncWithServerNow, getServerNow });

  const offlineContextValue = useMemo(() => ({
    offline: floorOffline,
    reason: FLOOR_OFFLINE_MSG
  }), [floorOffline]);

  useEffect(() => {
    const timer = setInterval(() => {
      setClockTick(t => t + 1);
    }, 60000);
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
      setSelectedDate(cur => {
        const next = nextSelectedDate({ selectedDate: cur, prevToday, newToday: todayStr });
        if (next !== cur) {
          setCalendarMonth(parseYMD(next));
          const [, m, d] = next.split('-');
          setToastMessage(`已切換到今天（${Number(m)}/${Number(d)}）`);
        }
        return next;
      });
    }
  }, [todayStr, clockTick]);

  // Modals & Panels
  const [checkoutBookingRef, setCheckoutBookingRef] = useState(null);
  const [detailsBookingRef, setDetailsBookingRef] = useState(null);
  const [showForceAdd, setShowForceAdd] = useState(false);
  const [forceAddInitialSessionId, setForceAddInitialSessionId] = useState(null);
  const [extendReservation, setExtendReservation] = useState(null);
  const [addonReservation, setAddonReservation] = useState(null);
  const [lineMsgReservation, setLineMsgReservation] = useState(null);
  const [cardMenuBookingRef, setCardMenuBookingRef] = useState(null);
  const [cancelReservationTarget, setCancelReservationTarget] = useState(null);
  const [kioskQuickOpen, setKioskQuickOpen] = useState(false);
  const [kioskQuickInitialBooking, setKioskQuickInitialBooking] = useState(null);

  // Round 29 Item 3: Staff message push to store display
  const [activeDisplayMsg, setActiveDisplayMsg] = useState(null);
  const [showDisplayMsgModal, setShowDisplayMsgModal] = useState(false);
  const [displayMsgText, setDisplayMsgText] = useState('');
  const [displayMsgError, setDisplayMsgError] = useState('');
  const [displayMsgSending, setDisplayMsgSending] = useState(false);

  useEffect(() => {
    if (!activeDisplayMsg?.expires_at) return undefined;
    const expMs = new Date(activeDisplayMsg.expires_at).getTime();
    if (!Number.isFinite(expMs)) return undefined;
    const delay = expMs - Date.now();
    if (delay <= 0) {
      setActiveDisplayMsg(null);
      return undefined;
    }
    const id = setTimeout(() => setActiveDisplayMsg(null), delay);
    return () => clearTimeout(id);
  }, [activeDisplayMsg]);

  const handlePushDisplayMessage = async (e) => {
    if (e) e.preventDefault();
    const cleaned = displayMsgText.replace(/[\r\n]+/g, ' ').trim();
    if (!cleaned) {
      setDisplayMsgError('請輸入要顯示的訊息');
      return;
    }
    if (cleaned.length > 40) {
      setDisplayMsgError('訊息最多 40 個字');
      return;
    }
    setDisplayMsgSending(true);
    setDisplayMsgError('');
    try {
      const res = await api.post('/display/message', { text: cleaned });
      const msg = res.data?.message || {
        text: cleaned,
        expires_at: new Date(Date.now() + 3 * 60000).toISOString()
      };
      setActiveDisplayMsg(msg);
      setShowDisplayMsgModal(false);
      setDisplayMsgText('');
      showToast('已推送訊息到店內顯示屏');
    } catch (err) {
      setDisplayMsgError(err.response?.data?.error || '推送訊息失敗');
    } finally {
      setDisplayMsgSending(false);
    }
  };

  const handleClearDisplayMessage = async () => {
    try {
      await api.delete('/display/message');
      setActiveDisplayMsg(null);
      showToast('已收回顯示屏訊息');
    } catch (err) {
      showToast(err.response?.data?.error || '收回訊息失敗', 'error');
    }
  };

  const handleCancelReservation = async () => {
    if (!cancelReservationTarget) return;
    try {
      await api.post(`/reservations/admin/${cancelReservationTarget.booking_ref}/cancel`, {});
      showToast('已取消預約');
      setCancelReservationTarget(null);
      refresh();
    } catch (err) {
      console.error('Failed to cancel reservation', err);
      showToast(err.response?.data?.error || '取消預約失敗');
    }
  };

  // Seating-specific interactive sheets
  const [checkInTarget, setCheckInTarget] = useState(null); // booking
  const [timerTarget, setTimerTarget] = useState(null); // booking
  const [personMenuOpen, setPersonMenuOpen] = useState(null); // person_no
  const [showAllLeaveConfirm, setShowAllLeaveConfirm] = useState(false);

  // Keep timerTarget in sync with live floor data
  useEffect(() => {
    if (timerTarget && floorData?.bookings) {
      const updated = floorData.bookings.find(b => b.booking_ref === timerTarget.booking_ref);
      if (updated) {
        setTimerTarget(updated);
      }
    }
  }, [floorData]);

  // Keep seatActionTarget in sync with live floor data
  useEffect(() => {
    if (seatActionTarget?.booking && floorData?.bookings) {
      const updated = floorData.bookings.find(b => b.booking_ref === seatActionTarget.booking.booking_ref);
      if (updated) {
        setSeatActionTarget(prev => prev ? { ...prev, booking: updated } : null);
      }
    }
  }, [floorData]);

  const [seatActionTarget, setSeatActionTarget] = useState(null); // seat object + booking
  const [moveSeatModalTarget, setMoveSeatModalTarget] = useState(null); // { booking, fromSeat, personNo }
  const [swapConfirmTarget, setSwapConfirmTarget] = useState(null); // { bookingRef, fromSeat, toSeat, occupantName }

  // Board swap states
  const [boardSwapTarget, setBoardSwapTarget] = useState(null); // { booking, unit_group, board }
  const [selectedSwapSize, setSelectedSwapSize] = useState(null);
  const [selectedBoundary, setSelectedBoundary] = useState(null);
  const [swapSubmitting, setSwapSubmitting] = useState(false);
  const [swapError, setSwapError] = useState(null);
  const [boardPreview, setBoardPreview] = useState({ loading: false, data: null, error: null });
  const previewSeqRef = useRef(0);

  useEffect(() => {
    if (!boardSwapTarget || !selectedSwapSize) {
      setBoardPreview({ loading: false, data: null, error: null });
      return undefined;
    }
    const b = boardSwapTarget.booking;
    const currentBoard = boardSwapTarget.board
      || (b.boards || []).find(bd => bd.person_no != null
        ? Number(bd.person_no) === Number(boardSwapTarget.personNo)
        : ((b.persons || []).filter(p => p.status !== 'removed').length <= 1));
    const unitGroup = currentBoard?.unit_group;
    if (!b?.booking_ref || !unitGroup) {
      setBoardPreview({ loading: false, data: null, error: null });
      return undefined;
    }

    const lastSeg = currentBoard?.segments ? currentBoard.segments[currentBoard.segments.length - 1] : null;
    const segStartMs = lastSeg?.start_at
      ? new Date(lastSeg.start_at).getTime()
      : (b.start_at ? new Date(b.start_at).getTime() : Date.now());
    const nowMs = getServerNow().getTime();
    const grace = floorData?.board_swap_grace_minutes ?? 10;
    const { suggested } = swapBoundaryOptions(segStartMs, nowMs, { grace });
    const atIso = new Date(selectedBoundary !== null ? selectedBoundary : suggested).toISOString();

    const seq = ++previewSeqRef.current;
    setBoardPreview(prev => ({ ...prev, loading: true, error: null }));

    const timer = setTimeout(async () => {
      try {
        const res = await api.post(`/floor/${b.booking_ref}/boards/${unitGroup}/preview`, {
          action: selectedSwapSize === 'return' ? 'return' : 'swap',
          to_equipment_id: selectedSwapSize === 'return' ? undefined : selectedSwapSize,
          at: atIso
        });
        if (previewSeqRef.current !== seq) return;
        setBoardPreview({ loading: false, data: res.data, error: null });
      } catch (err) {
        if (previewSeqRef.current !== seq) return;
        setBoardPreview({
          loading: false,
          data: null,
          error: err.response?.data?.error || '預覽金額失敗'
        });
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [boardSwapTarget, selectedSwapSize, selectedBoundary]); // eslint-disable-line react-hooks/exhaustive-deps

  // Add person states (Section 5.2.2)
  const [showAddPersonModalTarget, setShowAddPersonModalTarget] = useState(null);
  const [selectedAddPersonSeat, setSelectedAddPersonSeat] = useState(null);
  const [addPersonSubmitting, setAddPersonSubmitting] = useState(false);
  const [undoLeaveTarget, setUndoLeaveTarget] = useState(null);
  const [undoLeaveLoading, setUndoLeaveLoading] = useState(false);
  const [overCapacityTarget, setOverCapacityTarget] = useState(null);

  // Add board states (Section 5.2.4)
  const [addBoardModalTarget, setAddBoardModalTarget] = useState(null);
  const [selectedAddBoardEqId, setSelectedAddBoardEqId] = useState('medium');
  const [addBoardFromTime, setAddBoardFromTime] = useState('');
  const [addBoardToTime, setAddBoardToTime] = useState('');
  const [addBoardSubmitting, setAddBoardSubmitting] = useState(false);
  const [addBoardError, setAddBoardError] = useState(null);

  const handleAddPersonSubmit = async (force = false) => {
    const target = showAddPersonModalTarget || (overCapacityTarget ? timerTarget : null);
    const seatCode = selectedAddPersonSeat || overCapacityTarget?.seatCode;
    if (!target) return;
    setAddPersonSubmitting(true);
    try {
      await api.post(`/floor/${target.booking_ref}/persons`, {
        seat_code: seatCode,
        force
      });
      setShowAddPersonModalTarget(null);
      setSelectedAddPersonSeat(null);
      setOverCapacityTarget(null);
      await refresh();
      showToast('現場加人成功，已開始計時');
    } catch (err) {
      if (err.response?.status === 409 && err.response?.data?.code === 'OVER_CAPACITY') {
        setOverCapacityTarget({
          bookingRef: target.booking_ref,
          seatCode
        });
      } else {
        showToast(err.response?.data?.error || '加人失敗');
      }
    } finally {
      setAddPersonSubmitting(false);
    }
  };

  const handleAddBoardSubmit = async () => {
    if (!selectedAddBoardEqId || !addBoardModalTarget) {
      setAddBoardError('請選擇智能板尺寸');
      return;
    }
    setAddBoardSubmitting(true);
    setAddBoardError(null);
    try {
      await api.post(`/floor/${addBoardModalTarget.booking.booking_ref}/boards`, {
        person_no: addBoardModalTarget.personNo,
        equipment_id: selectedAddBoardEqId,
        from_at: addBoardFromTime,
        to_at: addBoardToTime
      });
      setAddBoardModalTarget(null);
      await refresh();
      showToast('加租智能板成功');
    } catch (err) {
      setAddBoardError(err.response?.data?.error || '加租智能板失敗');
    } finally {
      setAddBoardSubmitting(false);
    }
  };

  const [selectedTableForPanel, setSelectedTableForPanel] = useState(null); // table object for TablePanel
  const [forceAddPreselectedSeats, setForceAddPreselectedSeats] = useState([]);
  const [moveGroupTarget, setMoveGroupTarget] = useState(null);
  const [activeMobileTableId, setActiveMobileTableId] = useState(null);
  const [flashingTableId, setFlashingTableId] = useState(null);
  const mobileStickyHeaderRef = useRef(null);

  const handleMiniMapTableClick = (table) => {
    setActiveMobileTableId(table.id);
    const el = document.getElementById(`table-card-${table.id}`);
    if (el) {
      const rect = el.getBoundingClientRect();
      const offset = mobileStickyHeaderRef.current ? mobileStickyHeaderRef.current.offsetHeight + 8 : 160;
      const targetY = window.pageYOffset + rect.top - offset;
      window.scrollTo({ top: targetY, behavior: 'smooth' });
      setFlashingTableId(table.id);
      setTimeout(() => {
        setFlashingTableId((curr) => (curr === table.id ? null : curr));
      }, 1200);
    }
  };

  // Timer sheet pause menu states
  const [pausePersonTarget, setPausePersonTarget] = useState(null);
  const [pauseReason, setPauseReason] = useState('外出用餐');

  // Reseated hints for Category C guests (Spec 1.3)
  const [reseatedHints, setReseatedHints] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem('sg_reseated_c_hints') || '{}');
    } catch {
      return {};
    }
  });

  const handleDismissReseatHint = (bRef) => {
    setReseatedHints(prev => {
      const next = { ...prev };
      delete next[bRef];
      try {
        sessionStorage.setItem('sg_reseated_c_hints', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  // Toast message
  const [toastMessage, setToastMessage] = useState(null);
  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  useEffect(() => {
    const handleSyncError = (e) => {
      showToast(e.detail?.message || '結帳修改沒有存到，請重新打開確認');
    };
    window.addEventListener('sg-sync-error', handleSyncError);
    return () => window.removeEventListener('sg-sync-error', handleSyncError);
  }, []);

  // Collapsed state for completed & no-show bookings
  const [isCompletedExpanded, setIsCompletedExpanded] = useState(false);
  const [isNoShowExpanded, setIsNoShowExpanded] = useState(false);
  const [isMobileAlertsOpen, setIsMobileAlertsOpen] = useState(() => {
    try {
      return localStorage.getItem('shiguang_seating_mobile_alerts') === 'true';
    } catch {
      return false;
    }
  });
  const toggleMobileAlerts = () => {
    setIsMobileAlertsOpen(prev => {
      const next = !prev;
      try {
        localStorage.setItem('shiguang_seating_mobile_alerts', String(next));
      } catch {
        // Ignore storage errors (private mode / quota)
      }
      return next;
    });
  };
  const [markNoShowTarget, setMarkNoShowTarget] = useState(null);
  const [markNoShowLoading, setMarkNoShowLoading] = useState(false);
  const [revertingNoShowRef, setRevertingNoShowRef] = useState(null);

  const layout = floorData?.layout || {};
  const bookings = floorData?.bookings || [];
  const backendAlerts = floorData?.alerts || [];
  const boardUsage = floorData?.board_usage || [];
  const sessions = floorData?.sessions || [];

  const openSwapBoardModal = ({ booking, board = null, personNo = 1, seatCode = null }) => {
    if (!booking) return;
    const activePersons = (booking.persons || []).filter(p => p.status !== 'removed');
    const isUnreturned = (bd) => (bd?.segments || []).some(s => !s.end_at && s.ended_reason !== 'person_removed');
    const resolvedBoard = (board && isUnreturned(board))
      ? board
      : (booking.boards || []).find(bd => {
          const ownerMatch = bd.person_no != null
            ? Number(bd.person_no) === Number(personNo)
            : (activePersons.length <= 1);
          return ownerMatch && isUnreturned(bd);
        });
    if (!resolvedBoard) {
      showToast(`第 ${personNo} 位沒有租智能板`);
      return;
    }
    const personObj = (booking.persons || []).find(p => Number(p.person_no) === Number(personNo));
    setBoardSwapTarget({
      booking,
      board: resolvedBoard,
      personNo,
      seatCode: seatCode || personObj?.seat_code || '未排座'
    });
    setSelectedSwapSize(null);
    setSelectedBoundary(null);
    setSwapError(null);
  };

  const openAddBoardModal = (booking, personNo = 1, person = null) => {
    if (!booking) return;
    const bookingSlots = getBookingHourSlots(booking);
    const serverNowMs = getServerNow();
    const nowHHmm = formatTimeHHmm(serverNowMs);
    const startMs = booking.start_at ? new Date(booking.start_at).getTime() : Date.now();
    const bookedEndMs = booking.end_at ? new Date(booking.end_at).getTime() : (startMs + 2 * 3600000);

    const startSlot = bookingSlots[0] || formatTimeHHmm(startMs);
    const endSlot = bookingSlots[bookingSlots.length - 1] || formatTimeHHmm(bookedEndMs);

    // 預設目前的 HH:MM（伺服器時間）；早於預約開始時用預約開始
    let defaultFrom = serverNowMs < startMs
      ? formatTimeHHmm(startMs)
      : nowHHmm;
    if (serverNowMs >= bookedEndMs && startSlot) {
      defaultFrom = startSlot;
    }

    let defaultTo = endSlot;
    if (defaultTo <= defaultFrom) {
      const laterSlots = bookingSlots.filter(s => s > defaultFrom);
      defaultTo = laterSlots[laterSlots.length - 1] || laterSlots[0] || endSlot;
    }

    const firstAvailableEq = (boardUsage || []).find(b => (b.total - b.in_use) > 0);
    setSelectedAddBoardEqId(firstAvailableEq ? firstAvailableEq.equipment_id : (boardUsage?.[0]?.equipment_id || ''));
    setAddBoardFromTime(defaultFrom);
    setAddBoardToTime(defaultTo);
    setAddBoardError(null);
    setAddBoardModalTarget({
      booking,
      person: person || (booking.persons || []).find(p => Number(p.person_no) === Number(personNo)) || null,
      personNo: Number(personNo) || 1
    });
  };

  // Keep selectedTableForPanel in sync with layout
  useEffect(() => {
    if (selectedTableForPanel && layout?.tables) {
      const updated = layout.tables.find(t => t.id === selectedTableForPanel.id);
      if (updated) setSelectedTableForPanel(updated);
    }
  }, [layout, selectedTableForPanel]);

  // Group bookings by attendance
  const {
    completed: completedBookings,
    checkedIn: checkedInBookings,
    pending: pendingBookings,
    noShow: noShowBookings
  } = useMemo(
    () => groupBookingsByAttendance(bookings, getServerNow()),
    [bookings, getServerNow]
  );

  // In-use pax & empty count
  const inUsePax = checkedInBookings.reduce((sum, b) => sum + (b.pax || 0), 0);
  const pendingPax = pendingBookings.reduce((sum, b) => sum + (b.pax || 0), 0);
  const activeSeats = useMemo(
    () => (layout.seats || []).filter(s => s.is_active),
    [layout.seats]
  );
  const emptySeatCount = Math.max(0, activeSeats.length - inUsePax);

  // Compute next available WAIT-n code
  const nextEmptyWaitSeat = useMemo(() => {
    const allAssigned = bookings.flatMap(b => b.assigned_seats || []);
    let i = 1;
    while (allAssigned.includes(`WAIT-${i}`)) {
      i++;
    }
    return `WAIT-${i}`;
  }, [bookings]);

  // Compute occupied wait seats & wait slots
  const { waitSlots, waitPax } = useMemo(() => {
    const waitSeatMap = {};
    let totalWaitPax = 0;
    for (const b of bookings) {
      const seats = b.assigned_seats || [];
      const hasWait = seats.some(s => s && s.startsWith('WAIT-'));
      if (hasWait) totalWaitPax += (b.pax || 0);

      seats.forEach((seatCode, idx) => {
        if (seatCode && seatCode.startsWith('WAIT-')) {
          const person = (b.persons || [])[idx];
          waitSeatMap[seatCode] = {
            booking: b,
            person,
            personNo: idx + 1
          };
        }
      });
    }

    const occupiedNums = Object.keys(waitSeatMap)
      .map(k => parseInt(k.replace('WAIT-', ''), 10))
      .filter(n => !isNaN(n));
    const maxWaitNum = occupiedNums.length > 0 ? Math.max(...occupiedNums) : 0;
    const totalWaitSlots = Math.max(2, maxWaitNum + 2);

    const slots = [];
    for (let i = 1; i <= totalWaitSlots; i++) {
      const code = `WAIT-${i}`;
      const occ = waitSeatMap[code];
      slots.push({
        code,
        label: `等待 ${i}`,
        occupied: Boolean(occ),
        booking: occ?.booking,
        person: occ?.person,
        personNo: occ?.personNo
      });
    }

    return { waitSlots: slots, waitPax: totalWaitPax };
  }, [bookings]);

  // Effective now: when a time slot chip is selected, use that slot's start time (Round 13b Item 3)
  const effectiveNow = useMemo(() => {
    if (!selectedSlot || selectedSlot === '現在' || selectedSlot === 'now') {
      return getServerNow();
    }
    const dateStr = selectedDate || toTaipeiDateString(getServerNow());
    const slotIso = `${dateStr}T${selectedSlot}:00+08:00`;
    const d = new Date(slotIso);
    return isNaN(d.getTime()) ? getServerNow() : d;
  }, [selectedSlot, selectedDate, getServerNow]);

  // Seat state map for FloorPlan and SeatTiles (Round 13b Item 1 & 3)
  const isSlotSelected = Boolean(selectedSlot && selectedSlot !== '現在' && selectedSlot !== 'now');
  const seatStatesMap = useMemo(() => {
    return buildSeatStates(layout, bookings, effectiveNow, {
      isSlotPreview: isSlotSelected,
      realNow: getServerNow()
    });
  }, [layout, bookings, effectiveNow, isSlotSelected, getServerNow]);

  // Combined alerts (backend alerts + unattended un-checked-in bookings past their slot)
  const alerts = useMemo(() => {
    const list = [...backendAlerts];
    const unattended = seatStatesMap?.attentionList || [];
    for (const u of unattended) {
      if (!list.some(a => a.booking_ref === u.booking_ref)) {
        list.push(u);
      }
    }
    return list;
  }, [backendAlerts, seatStatesMap]);

  const { alertBookingRefs, alertSeatCodes } = useMemo(() => {
    const refs = new Set();
    const seats = new Set();
    for (const a of alerts) {
      if (a.booking_ref) refs.add(a.booking_ref);
      if (a.seat_code) seats.add(a.seat_code);
    }
    for (const [code, info] of Object.entries(seatStatesMap || {})) {
      if (code === 'attentionList') continue;
      if (info?.conflict) {
        seats.add(code);
        if (info.bookingRef) refs.add(info.bookingRef);
      }
    }
    return { alertBookingRefs: refs, alertSeatCodes: seats };
  }, [alerts, seatStatesMap]);

  // Group tables by zone
  const zoneGroupedTables = useMemo(() => {
    const zones = [...(layout.zones || [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    const allTables = layout.tables || [];
    const allSeats = layout.seats || [];

    const groups = [];

    for (const zone of zones) {
      const zoneTables = allTables
        .filter(t => t.zone_id === zone.id)
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

      if (zoneTables.length === 0) continue;

      const zoneSeats = allSeats.filter(s => s.zone_id === zone.id && s.is_active);
      const totalSeats = zoneSeats.length;
      const inUseSeats = zoneSeats.filter(s => isSeatOccupied(seatStatesMap[s.code])).length;

      const prefix = (zone.sort_order != null && !zone.name.startsWith(String(zone.sort_order + 1)))
        ? `${zone.sort_order + 1} `
        : '';
      const zoneTitle = `${prefix}${zone.name}`;

      groups.push({
        zone,
        zoneTitle,
        totalSeats,
        inUseSeats,
        tables: zoneTables
      });
    }

    const unzonedTables = allTables
      .filter(t => !t.zone_id || !zones.some(z => z.id === t.zone_id))
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

    if (unzonedTables.length > 0) {
      const unzonedSeats = allSeats.filter(s => unzonedTables.some(t => t.id === s.table_id) && s.is_active);
      groups.push({
        zone: null,
        zoneTitle: '其他區域',
        totalSeats: unzonedSeats.length,
        inUseSeats: unzonedSeats.filter(s => isSeatOccupied(seatStatesMap[s.code])).length,
        tables: unzonedTables
      });
    }

    return groups;
  }, [layout.zones, layout.tables, layout.seats, seatStatesMap]);

  const filteredZoneGroupedTables = useMemo(() => {
    if (!filterMode || filterMode === 'all') return zoneGroupedTables;
    const allSeats = layout.seats || [];
    return zoneGroupedTables
      .map(grp => {
        const filteredTables = grp.tables.filter(t => {
          const tableSeats = allSeats.filter(s => s.table_id === t.id);
          return tableSeats.some(s =>
            matchesFilter(
              { ...(seatStatesMap[s.code] || { state: s.is_active === false ? 'off' : 'empty' }), isActive: s.is_active },
              filterMode,
              alertBookingRefs
            )
          );
        });
        return { ...grp, tables: filteredTables };
      })
      .filter(grp => grp.tables.length > 0);
  }, [zoneGroupedTables, filterMode, layout.seats, seatStatesMap, alertBookingRefs]);

  const emptySeatGroups = useMemo(() => {
    const allSeats = layout.seats || [];
    const groups = [];
    for (const grp of zoneGroupedTables) {
      const tableIds = new Set(grp.tables.map(t => t.id));
      const seatCodes = allSeats
        .filter(s =>
          tableIds.has(s.table_id) &&
          s.is_active !== false &&
          matchesFilter({ ...(seatStatesMap[s.code] || { state: 'empty' }), isActive: s.is_active }, 'empty', alertBookingRefs)
        )
        .map(s => s.code);
      if (seatCodes.length > 0) {
        groups.push({
          key: grp.zone?.id || 'unzoned',
          title: grp.zone?.name || grp.zoneTitle,
          seatCodes
        });
      }
    }
    return groups;
  }, [zoneGroupedTables, layout.seats, seatStatesMap, alertBookingRefs]);

  const totalFilteredEmptySeats = useMemo(
    () => emptySeatGroups.reduce((sum, g) => sum + g.seatCodes.length, 0),
    [emptySeatGroups]
  );

  // Scroll spy for MiniMap
  useEffect(() => {
    if (activeTab !== 'floor') return;
    const handleScroll = () => {
      if (window.innerWidth >= 1024) return;
      const tables = layout.tables || [];
      const stickyOffset = mobileStickyHeaderRef.current ? mobileStickyHeaderRef.current.offsetHeight + 16 : 180;
      for (const t of tables) {
        const el = document.getElementById(`table-card-${t.id}`);
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.bottom > stickyOffset) {
            setActiveMobileTableId(t.id);
            break;
          }
        }
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [activeTab, layout.tables]);

  // Available slots for Slot Selector chips
  const slotChips = useMemo(() => {
    const chips = ['現在'];
    const times = new Set();
    for (const s of sessions) {
      if (s.start_time) times.add(s.start_time.slice(0, 5));
    }
    if (times.size === 0) {
      for (let h = 10; h <= 20; h++) {
        times.add(`${String(h).padStart(2, '0')}:00`);
      }
    }
    const sorted = [...times].sort();
    return [...chips, ...sorted];
  }, [sessions]);

  // Filtered bookings based on search query
  const filterBySearch = (list) => {
    if (!searchQuery.trim()) return list;
    const q = searchQuery.trim().toLowerCase();
    return list.filter(b => {
      const matchName = b.name && b.name.toLowerCase().includes(q);
      const matchPhone = b.phone && b.phone.includes(q);
      const matchRef = b.booking_ref && b.booking_ref.toLowerCase().includes(q);
      const matchNotes = (b.customer_note && b.customer_note.toLowerCase().includes(q)) ||
                         (b.admin_note && b.admin_note.toLowerCase().includes(q)) ||
                         (b.notes && b.notes.toLowerCase().includes(q));
      return matchName || matchPhone || matchRef || matchNotes;
    });
  };

  const searchedPending = useMemo(() => filterBySearch(pendingBookings), [pendingBookings, searchQuery]);
  const searchedCheckedIn = useMemo(() => filterBySearch(checkedInBookings), [checkedInBookings, searchQuery]);
  const searchedCompleted = useMemo(() => filterBySearch(completedBookings), [completedBookings, searchQuery]);
  const searchedNoShow = useMemo(() => filterBySearch(noShowBookings), [noShowBookings, searchQuery]);

  const matchesBookingAlert = (b) => (
    alertBookingRefs.has(b.booking_ref) ||
    (b.assigned_seats || []).some(sc => alertSeatCodes.has(sc))
  );
  const displayedPending = filterMode === 'alert'
    ? searchedPending.filter(matchesBookingAlert)
    : searchedPending;
  const displayedCheckedIn = filterMode === 'alert'
    ? searchedCheckedIn.filter(matchesBookingAlert)
    : searchedCheckedIn;

  // Timer controls
  const handleTimerAction = async (bookingRef, personNos, action, reason = null) => {
    try {
      const res = await api.post(`/floor/${bookingRef}/timer`, {
        action,
        person_nos: personNos === 'all' ? 'all' : (Array.isArray(personNos) ? personNos : [Number(personNos)]),
        reason
      });
      await refresh();
      setPausePersonTarget(null);
      const warns = res.data?.warnings || [];
      if (warns.length > 0 && warns[0]?.message) {
        showToast(warns[0].message);
      } else {
        showToast('計時更新成功');
      }
    } catch (err) {
      showToast(err.response?.data?.error || '計時操作失敗');
    }
  };

  const handleBoardPauseToggle = async (bookingRef, unitGroup, isCurrentlyPaused) => {
    try {
      const endpoint = isCurrentlyPaused ? 'resume' : 'pause';
      await api.post(`/floor/${bookingRef}/boards/${unitGroup}/${endpoint}`, {});
      await refresh();
      showToast(isCurrentlyPaused ? '已繼續使用智能板' : '智能板已單獨暫停');
    } catch (err) {
      showToast(err.response?.data?.error || '操作智能板失敗');
    }
  };

  const handleBoardReturn = ({ booking, board, personNo, seatCode }) => {
    setSeatActionTarget(null);
    setBoardSwapTarget({
      booking,
      board,
      personNo,
      seatCode
    });
    setSelectedSwapSize('return');
    setSelectedBoundary(null);
    setSwapError(null);
  };

  const handleRemovePerson = async (bookingRef, personNo) => {
    try {
      const res = await api.delete(`/floor/${bookingRef}/persons/${personNo}`);
      await refresh();
      setSeatActionTarget(null);
      const warns = res.data?.warnings || [];
      if (warns.length > 0 && warns[0]?.message) {
        showToast(warns[0].message);
      } else {
        showToast(`已移除第 ${personNo} 位`);
      }
    } catch (err) {
      showToast(err.response?.data?.error || err.response?.data?.message || '移除失敗');
    }
  };

  // Move seat action
  const handleMoveSeat = async (bookingRef, fromSeat, toSeat, mode = 'move') => {
    try {
      const res = await api.post(`/floor/${bookingRef}/move-seat`, {
        from_seat: fromSeat,
        to_seat: toSeat,
        mode
      });
      refresh();
      setSeatActionTarget(null);
      setMoveSeatModalTarget(null);
      setSwapConfirmTarget(null);
      const warns = res.data?.warnings || [];
      if (warns.length > 0 && warns[0]?.message) {
        showToast(warns[0].message);
      } else {
        showToast(`已換至座位 ${toSeat}`);
      }
    } catch (err) {
      showToast(err.response?.data?.error || '換座位失敗');
    }
  };

  // Seat an unseated person in an already checked-in group
  const handleSeatPerson = async (bookingRef, personNo, seatCode) => {
    try {
      const res = await api.post(`/floor/${bookingRef}/persons/${personNo}/seat`, {
        seat_code: seatCode,
        start_timer: true
      });
      refresh();
      setSeatActionTarget(null);
      setMoveSeatModalTarget(null);
      const warns = res.data?.warnings || [];
      if (warns.length > 0 && warns[0]?.message) {
        showToast(warns[0].message);
      } else {
        showToast(`已為第 ${personNo} 位帶位至 ${seatCode}`);
      }
    } catch (err) {
      showToast(err.response?.data?.error || '帶位失敗');
    }
  };

  const handleSelectAlert = (al) => {
    if (!al) return;
    if (al.type === 'seat_conflict' && al.seat_code) {
      const seatObj = (layout.seats || []).find(s => s.code === al.seat_code);
      if (seatObj) {
        handleSeatClick(seatObj);
        return;
      }
    }
    const b = bookings.find(bk => bk.booking_ref === al.booking_ref);
    if (b) {
      if (b.attendance === 'checked_in') setTimerTarget(b);
      else setCheckInTarget(b);
    }
  };

  // Mark no-show (opens confirmation panel first)
  const handleMarkNoShow = (targetOrRef) => {
    const target = typeof targetOrRef === 'string'
      ? bookings.find(b => b.booking_ref === targetOrRef) || { booking_ref: targetOrRef }
      : targetOrRef;
    if (!target?.booking_ref) return;
    setMarkNoShowTarget(target);
  };

  const confirmMarkNoShow = async () => {
    if (!markNoShowTarget?.booking_ref) return;
    setMarkNoShowLoading(true);
    try {
      await api.patch(`/reservations/${markNoShowTarget.booking_ref}/attendance`, { attendance: 'no_show' });
      showToast('已標記為未到');
      setMarkNoShowTarget(null);
      refresh();
    } catch (err) {
      showToast(err.response?.data?.error || '標記未到失敗');
    } finally {
      setMarkNoShowLoading(false);
    }
  };

  // Revert no-show back to pending and open CheckInPanel
  const handleRevertNoShow = async (booking) => {
    if (!booking?.booking_ref) return;
    setRevertingNoShowRef(booking.booking_ref);
    try {
      await api.patch(`/reservations/${booking.booking_ref}/attendance`, { attendance: null });
      await refresh();
      setCheckInTarget({ ...booking, attendance: null });
    } catch (err) {
      showToast(err.response?.data?.error || '還原未到失敗');
    } finally {
      setRevertingNoShowRef(null);
    }
  };

  // Seat click handler from floor plan or table card
  const handleSeatClick = (seat) => {
    const seatInfo = seatStatesMap[seat.code];
    if (!seatInfo) return;

    if (seatInfo.booking) {
      setSeatActionTarget({
        seat,
        seatInfo,
        booking: seatInfo.booking
      });
    } else {
      setSeatActionTarget({
        seat,
        seatInfo,
        booking: null
      });
    }
  };

  // Arrival status helper using formatOverdueText
  const getArrivalStatus = (startAt) => {
    if (!startAt) return null;
    const nowMs = getServerNow().getTime();
    const startMs = new Date(startAt).getTime();
    const diffMins = Math.round((startMs - nowMs) / 60000);

    if (diffMins > 0) {
      return {
        label: `${diffMins} 分後到`,
        pillClass: 'bg-sg-paper text-sg-ink border border-sg-line'
      };
    } else {
      const lateMins = Math.abs(diffMins);
      const overdue = formatOverdueText(lateMins);
      if (!overdue) {
        return {
          label: '準時到',
          pillClass: 'bg-sg-paper text-sg-ink border border-sg-line'
        };
      }
      return {
        label: overdue.text,
        pillClass: overdue.severity === 'danger'
          ? 'bg-sg-danger-soft text-sg-danger font-bold'
          : 'bg-sg-honey-soft text-sg-honey font-bold'
      };
    }
  };

  return (
    <FloorOfflineContext.Provider value={offlineContextValue}>
    <div className="space-y-4 max-w-7xl mx-auto pb-12">
      {/* Fixed Offline Banner (Round 42 Item 3) */}
      {floorOffline && (
        <div
          data-testid="floor-offline-banner"
          className="sticky top-0 z-40 rounded-2xl bg-sg-danger text-white px-4 py-2.5 shadow-md text-[13px] font-bold flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>連線中斷，資料停在 {formatTimeHHmm(lastOkAt || getServerNow())}。恢復後會自動更新。</span>
        </div>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-4 right-4 z-50 bg-sg-ink text-white px-4 py-2.5 rounded-2xl shadow-lg text-[13px] font-bold flex items-center gap-2 animate-fade-in">
          <Sparkles className="w-4 h-4 text-sg-peach" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Date Switcher Bar */}
      <div className="flex items-center justify-between bg-white px-4 py-2.5 rounded-3xl border border-sg-line shadow-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="seating-date-toggle"
            onClick={() => {
              setShowDatePicker(prev => {
                const next = !prev;
                if (next) setCalendarMonth(parseYMD(selectedDate));
                else setIsMonthExpanded(false);
                return next;
              });
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-sg-paper/60 border border-sg-line hover:border-sg-brown text-[12px] font-bold text-sg-ink transition cursor-pointer"
          >
            <Calendar className="w-3.5 h-3.5 text-sg-brown" />
            <span className="font-num">{selectedDate}</span>
            <ChevronDown className={`w-3.5 h-3.5 text-sg-muted transition-transform ${showDatePicker ? 'rotate-180' : ''}`} />
          </button>
          {selectedDate !== todayStr && (
            <button
              type="button"
              data-testid="seating-back-today-btn"
              onClick={() => handleSelectSeatingDate(todayStr)}
              className="text-[11px] px-2.5 py-1 rounded-xl bg-sg-honey-soft text-sg-honey font-bold hover:underline cursor-pointer"
            >
              回到今天
            </button>
          )}
        </div>
      </div>

      {/* DatePicker Dropdown / Strip & MonthCalendar (與顧客預約頁相同之滑動／整月日曆元件) */}
      {showDatePicker && (
        <div data-testid="seating-date-picker-card" className="bg-white p-4 rounded-3xl border border-sg-line shadow-sm space-y-3 animate-fade-in">
          <MonthBar
            selectedDate={selectedDate}
            isExpanded={isMonthExpanded}
            onToggleExpand={() => setIsMonthExpanded(prev => !prev)}
            calendarMonth={calendarMonth}
            onChangeCalendarMonth={(val) => {
              setCalendarMonth(typeof val === 'string' ? parseYMD(`${val}-01`) : val);
            }}
          />
          {isMonthExpanded ? (
            <MonthCalendar
              selectedDate={selectedDate}
              currentMonth={calendarMonth}
              sessionsByDate={sessionsByDate}
              allowPast
              allowClosed
              onSelectDate={handleSelectSeatingDate}
            />
          ) : (
            <DateStrip
              dates={adminDateItems}
              selectedDate={selectedDate}
              allowClosed
              onSelectDate={handleSelectSeatingDate}
              onVisibleMonthChange={(dStr) => setCalendarMonth(parseYMD(dStr))}
            />
          )}
        </div>
      )}

      {/* Desktop Top Header & Summary */}
      <div className="hidden lg:flex items-center justify-between gap-2 bg-white px-3.5 py-2.5 rounded-2xl border border-sg-line shadow-xs">
        <div className="min-w-0">
          <div className="text-[12.5px] text-sg-muted truncate">
            全店使用中 <span className="font-bold text-sg-ink font-num">{inUsePax}</span> 位 · 待入座 <span className="font-bold text-sg-ink font-num">{pendingPax}</span> 位 · 空位 <span className="font-bold text-sg-ink font-num">{emptySeatCount}</span> 個
            {waitPax > 0 && <span className="ml-2 font-bold text-sg-brown font-num">· 等待區 {waitPax} 位</span>}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <SegmentedTabs
            tabs={[
              { id: 'list', label: '名單' },
              { id: 'floor', label: '平面圖' },
              { id: 'timeline', label: '時間軸' }
            ]}
            activeTab={activeTab}
            onChange={handleTabChange}
          />
          {floorData?.is_self_service_day && (
            <Button
              variant="secondary"
              size="sm"
              data-testid="seating-kiosk-btn"
              onClick={() => {
                setKioskQuickInitialBooking(null);
                setKioskQuickOpen(true);
              }}
            >
              <DoorOpen className="w-4 h-4 mr-1 text-sg-brown" />
              報到機
            </Button>
          )}
          {activeDisplayMsg ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={floorOffline}
              title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
              data-testid="seating-clear-display-msg-btn"
              onClick={handleClearDisplayMessage}
              className="border-sg-honey bg-sg-honey-soft text-sg-honey-ink"
            >
              <Monitor className="w-4 h-4 mr-1" />
              收回顯示屏訊息
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              disabled={floorOffline}
              title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
              data-testid="seating-push-display-msg-btn"
              onClick={() => {
                setDisplayMsgError('');
                setShowDisplayMsgModal(true);
              }}
            >
              <Monitor className="w-4 h-4 mr-1 text-sg-brown" />
              推到顯示屏
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            disabled={floorOffline}
            title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
            onClick={() => setShowForceAdd(true)}
          >
            <Plus className="w-4 h-4 mr-1 text-sg-brown" />
            現場加人
          </Button>
        </div>
      </div>

      {/* Desktop Filter Chips Bar */}
      <div className="hidden lg:flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { key: 'all', label: '全部' },
          { key: 'alert', label: `需要注意 ${alerts.length ? alerts.length : ''}` },
          { key: 'pending', label: `待入座 ${pendingBookings.length}` },
          { key: 'empty', label: `空位 ${emptySeatCount}` }
        ].map(chip => (
          <button
            key={chip.key}
            type="button"
            onClick={() => setFilterMode(chip.key)}
            className={`px-3 py-1.5 rounded-2xl text-[12px] font-bold whitespace-nowrap transition border ${
              filterMode === chip.key
                ? 'bg-sg-brown text-white border-sg-brown'
                : 'bg-white text-sg-ink border-sg-line hover:border-sg-muted'
            }`}
          >
            {chip.label}
          </button>
        ))}
        {activeTab === 'timeline' && (
          <span className="text-[11px] text-sg-muted whitespace-nowrap shrink-0 ml-1">時間軸不篩選</span>
        )}
      </div>

      {/* Mobile Sticky Header (Tabs + Filter Chips + MiniMap when on floor tab) */}
      <div
        ref={mobileStickyHeaderRef}
        className="lg:hidden sticky top-0 z-20 bg-sg-bg/95 backdrop-blur-md pt-2 pb-2 space-y-2 border-b border-sg-line/50 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedTabs
            tabs={[
              { id: 'list', label: '名單' },
              { id: 'floor', label: '平面圖' },
              { id: 'timeline', label: '時間軸' }
            ]}
            activeTab={activeTab}
            onChange={handleTabChange}
          />
          <div className="flex items-center gap-1.5 flex-wrap">
            {floorData?.is_self_service_day && (
              <Button
                variant="secondary"
                size="sm"
                data-testid="seating-mobile-kiosk-btn"
                onClick={() => {
                  setKioskQuickInitialBooking(null);
                  setKioskQuickOpen(true);
                }}
              >
                <DoorOpen className="w-4 h-4 mr-0.5 text-sg-brown" />
                報到機
              </Button>
            )}
            {activeDisplayMsg ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={floorOffline}
                title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                data-testid="seating-mobile-clear-display-msg-btn"
                onClick={handleClearDisplayMessage}
                className="border-sg-honey bg-sg-honey-soft text-sg-honey-ink"
              >
                <Monitor className="w-4 h-4 mr-0.5" />
                收回訊息
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                disabled={floorOffline}
                title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                data-testid="seating-mobile-push-display-msg-btn"
                onClick={() => {
                  setDisplayMsgError('');
                  setShowDisplayMsgModal(true);
                }}
              >
                <Monitor className="w-4 h-4 mr-0.5 text-sg-brown" />
                推到顯示屏
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              disabled={floorOffline}
              title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
              onClick={() => setShowForceAdd(true)}
            >
              <Plus className="w-4 h-4 mr-0.5 text-sg-brown" />
              加人
            </Button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {[
            { key: 'all', label: '全部' },
            { key: 'alert', label: `需要注意 ${alerts.length ? alerts.length : ''}` },
            { key: 'pending', label: `待入座 ${pendingBookings.length}` },
            { key: 'empty', label: `空位 ${emptySeatCount}` }
          ].map(chip => (
            <button
              key={chip.key}
              type="button"
              onClick={() => setFilterMode(chip.key)}
              className={`px-3 py-1 rounded-2xl text-[12px] font-bold whitespace-nowrap transition border ${
                filterMode === chip.key
                  ? 'bg-sg-brown text-white border-sg-brown'
                  : 'bg-white text-sg-ink border-sg-line'
              }`}
            >
              {chip.label}
            </button>
          ))}
          {activeTab === 'timeline' && (
            <span className="text-[11px] text-sg-muted whitespace-nowrap shrink-0 ml-1">時間軸不篩選</span>
          )}
        </div>

        {/* Mobile Expandable Alerts Drawer (Round 42 Item 2) */}
        {alerts.length > 0 && (
          <div className="rounded-2xl bg-sg-honey-soft/50 border border-sg-honey/40 overflow-hidden">
            <button
              type="button"
              data-testid="mobile-alerts-toggle"
              onClick={toggleMobileAlerts}
              className="w-full px-3 py-2 flex items-center justify-between text-left"
            >
              <span className="flex items-center gap-1.5 text-sg-honey-ink font-bold text-[12px]">
                <AlertTriangle className="w-3.5 h-3.5 text-sg-honey" />
                <span>需要注意 {alerts.length}</span>
              </span>
              <ChevronDown className={`w-4 h-4 text-sg-honey transition-transform ${isMobileAlertsOpen ? 'rotate-180' : ''}`} />
            </button>
            {isMobileAlertsOpen && (
              <div className="px-2.5 pb-2.5 max-h-[240px] overflow-y-auto" data-testid="mobile-alerts-list">
                <AlertList
                  alerts={alerts}
                  disabled={floorOffline}
                  disabledMessage={FLOOR_OFFLINE_MSG}
                  onSelectAlert={handleSelectAlert}
                  onMarkNoShow={handleMarkNoShow}
                  onMarkLeftAll={(ref) => handleTimerAction(ref, 'all', 'end')}
                />
              </div>
            )}
          </div>
        )}

        {activeTab === 'floor' && (
          <div className="pt-1">
            <MiniMap
              layout={layout}
              seatStates={seatStatesMap}
              activeTableId={activeMobileTableId}
              onTableClick={handleMiniMapTableClick}
              waitingPaxCount={waitPax}
              waitPax={waitPax}
            />
          </div>
        )}
      </div>

      {/* TAB 1: LIST VIEW (名單) */}
      {activeTab === 'list' && (
        <div className="space-y-4">
          {/* Mobile Board Usage Summary (Spec 3.4) */}
          {boardUsage.length > 0 && (
            <div className="lg:hidden bg-sg-paper/80 border border-sg-line px-3.5 py-2 rounded-2xl flex items-center justify-between text-[12px] gap-2">
              <span className="text-sg-muted font-bold whitespace-nowrap shrink-0">智能板租借</span>
              <span className="font-bold text-sg-ink text-right break-words min-w-0">
                {boardUsage.map(bu => `${displayBoardName(bu.name)} ${bu.in_use}/${bu.total}`).join(' · ')}
              </span>
            </div>
          )}

          {/* Search Box (Spec 3.4) */}
          <div className="relative">
            <Search className="absolute left-3.5 top-2.5 w-4 h-4 text-sg-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜尋姓名、電話、單號或備註..."
              className="w-full pl-9 pr-4 py-2 rounded-2xl border border-sg-line text-[13px] bg-white focus:outline-none focus:border-sg-brown shadow-2xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-2.5 text-sg-muted hover:text-sg-ink"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {filterMode === 'empty' ? (
            <div className="space-y-3" data-testid="list-empty-seats-view">
              <h2 className="text-[14px] font-bold text-sg-ink">
                <span>空位 {totalFilteredEmptySeats} 個</span>
              </h2>
              {emptySeatGroups.length === 0 ? (
                <div className="p-8 text-center bg-white rounded-3xl border border-sg-line text-[13px] text-sg-muted">
                  目前沒有空位
                </div>
              ) : (
                <div className="space-y-3">
                  {emptySeatGroups.map((grp) => (
                    <div key={grp.key} className="bg-white rounded-3xl border border-sg-line p-4 shadow-xs space-y-2.5">
                      <div className="text-[13px] font-bold text-sg-ink">
                        {grp.title} ({grp.seatCodes.length})
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {grp.seatCodes.map(code => (
                          <span
                            key={code}
                            className="px-2.5 py-1 rounded-xl bg-sg-paper/80 border border-sg-line text-[12px] font-bold text-sg-ink font-num"
                          >
                            {code}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
          <>
          {/* Section: 待入座 */}
          <div className="space-y-3">
            <h2 className="text-[14px] font-bold text-sg-ink flex items-center justify-between">
              <span>待入座 ({displayedPending.length})</span>
            </h2>

            {displayedPending.length === 0 ? (
              <div className="p-8 text-center bg-white rounded-3xl border border-sg-line text-[13px] text-sg-muted">
                {searchQuery ? '沒有符合搜尋條件的待入座顧客' : '目前沒有待入座的顧客'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {displayedPending.map((b, idx) => {
                  const arrival = getArrivalStatus(b.start_at);
                  const isFirst = idx === 0;
                  const timeRangeStr = bookingTimeRange(b.start_at, b.seat_hold_until || b.end_at);
                  const seatHoldSuffix = b.seat_hold_until
                    ? `（延伸佔位到 ${formatTimeHHmm(b.seat_hold_until)}）`
                    : '';
                  const seatsList = b.assigned_seats || [];
                  const isWaitOnly = seatsList.length > 0 && seatsList.every(s => s && s.startsWith('WAIT-'));
                  const seatText = seatsList.length > 0
                    ? (isWaitOnly ? '等待區' : seatsList.join('、'))
                    : '未排座';
                  const boardCount = (b.boards || []).length;
                  const boardText = boardCount > 0
                    ? ` · ${(b.boards || []).map(bd => (bd.segments?.[0]?.name ? displayBoardName(bd.segments[0].name) : '智能板')).join('、')} ×${boardCount}`
                    : '';

                  return (
                    <div
                      key={b.booking_ref}
                      data-booking-ref={b.booking_ref}
                      className="bg-white rounded-3xl border border-sg-line p-4 shadow-xs flex flex-col justify-between space-y-3"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-[15px] text-sg-ink">{b.name}</span>
                            <span className="text-[13px] text-sg-muted">· {b.pax} 位</span>
                            {b.is_self_service && (
                              <span className="text-[11px] px-1.5 py-0.5 rounded bg-sg-honey-soft text-sg-honey-ink font-bold">
                                半自助
                              </span>
                            )}
                            {isWaitOnly && (
                              <span className="text-[11px] px-1.5 py-0.5 rounded bg-sg-brown-soft text-sg-brown font-bold">
                                等待區
                              </span>
                            )}
                          </div>
                          {arrival && (
                            <span className={`text-[11px] px-2 py-0.5 rounded-lg ${arrival.pillClass}`}>
                              {arrival.label}
                            </span>
                          )}
                        </div>

                        <div className="text-[12px] text-sg-muted mt-1 leading-relaxed">
                          {timeRangeStr} · 預定 {seatText}{boardText}
                        </div>

                        {/* Notes preview (Spec 3.4) */}
                        {b.customer_note && (
                          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-sg-brown bg-sg-paper/80 px-2 py-1 rounded-xl truncate">
                            <MessageSquare className="w-3.5 h-3.5 flex-shrink-0" />
                            <span className="truncate">{b.customer_note}</span>
                          </div>
                        )}
                        {b.admin_note && (
                          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-amber-900 bg-amber-50 px-2 py-1 rounded-xl truncate">
                            <Lock className="w-3.5 h-3.5 flex-shrink-0" />
                            <span className="truncate">{b.admin_note}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-sg-line">
                        <Button
                          variant={isFirst ? 'primary' : 'secondary'}
                          size="sm"
                          disabled={floorOffline}
                          title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                          onClick={() => setCheckInTarget(b)}
                        >
                          報到並帶位
                        </Button>

                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => setCardMenuBookingRef(cardMenuBookingRef === b.booking_ref ? null : b.booking_ref)}
                            className="p-1.5 rounded-xl hover:bg-sg-paper text-sg-muted hover:text-sg-ink"
                            title="更多操作"
                            aria-label="更多操作"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>

                          {cardMenuBookingRef === b.booking_ref && (
                            <div className="absolute right-0 bottom-full mb-1 sm:bottom-auto sm:top-full sm:mt-1 w-36 bg-white border border-sg-line rounded-2xl shadow-lg z-30 py-1 text-[13px] animate-fade-in">
                              {(b.is_self_service || floorData?.is_self_service_day) && (
                                <button
                                  type="button"
                                  data-testid={`check-kiosk-status-btn-${b.booking_ref}`}
                                  onClick={() => {
                                    setCardMenuBookingRef(null);
                                    setKioskQuickInitialBooking(b);
                                    setKioskQuickOpen(true);
                                  }}
                                  className="w-full text-left px-3 py-1.5 hover:bg-sg-paper text-sg-brown font-bold"
                                >
                                  查報到狀態
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setCardMenuBookingRef(null);
                                  setDetailsBookingRef(b.booking_ref);
                                }}
                                className="w-full text-left px-3 py-1.5 hover:bg-sg-paper text-sg-ink font-medium"
                              >
                                訂單詳情
                              </button>
                              <button
                                type="button"
                                disabled={floorOffline}
                                title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                                onClick={() => {
                                  setCardMenuBookingRef(null);
                                  setLineMsgReservation(b);
                                }}
                                className="w-full text-left px-3 py-1.5 hover:bg-sg-paper text-sg-ink font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                傳 LINE 訊息
                              </button>
                              <button
                                type="button"
                                disabled={floorOffline}
                                title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                                onClick={() => {
                                  setCardMenuBookingRef(null);
                                  setExtendReservation(b);
                                }}
                                className="w-full text-left px-3 py-1.5 hover:bg-sg-paper text-sg-ink font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                加時
                              </button>
                              <button
                                type="button"
                                disabled={floorOffline}
                                title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                                onClick={() => {
                                  setCardMenuBookingRef(null);
                                  handleMarkNoShow(b.booking_ref);
                                }}
                                className="w-full text-left px-3 py-1.5 hover:bg-sg-paper text-sg-ink font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                標記未到
                              </button>
                              <button
                                type="button"
                                disabled={floorOffline}
                                title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                                onClick={() => {
                                  setCardMenuBookingRef(null);
                                  setCancelReservationTarget(b);
                                }}
                                className="w-full text-left px-3 py-1.5 hover:bg-sg-danger-soft text-sg-danger font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                取消預約
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {filterMode !== 'pending' && (
          <>
          {/* Section: 使用中 */}
          <div className="space-y-3">
            <h2 className="text-[14px] font-bold text-sg-ink flex items-center justify-between">
              <span>使用中 ({displayedCheckedIn.length})</span>
            </h2>

            {displayedCheckedIn.length === 0 ? (
              <div className="p-8 text-center bg-white rounded-3xl border border-sg-line text-[13px] text-sg-muted">
                {searchQuery ? '沒有符合搜尋條件的使用中顧客' : '目前沒有正在使用中的顧客'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {displayedCheckedIn.map((b) => {
                  const timerPill = groupTimerPill(b, getServerNow());
                  const seatsList = b.assigned_seats || [];
                  const isWaitOnly = seatsList.length > 0 && seatsList.every(s => s && s.startsWith('WAIT-'));
                  const seatText = seatsList.length > 0
                    ? (isWaitOnly ? '等待區' : seatsList.join('、'))
                    : '未帶位';
                  const timeRangeStr = bookingTimeRange(b.start_at, b.seat_hold_until || b.end_at);
                  const seatHoldSuffix = b.seat_hold_until
                    ? `（延伸佔位到 ${formatTimeHHmm(b.seat_hold_until)}）`
                    : '';

                  return (
                    <div
                      key={b.booking_ref}
                      data-booking-ref={b.booking_ref}
                      onClick={() => setTimerTarget(b)}
                      className="bg-white rounded-3xl border border-sg-line p-4 shadow-xs flex flex-col justify-between space-y-3 cursor-pointer hover:border-sg-brown transition"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-[15px] text-sg-ink">{b.name}</span>
                            <span className="text-[13px] text-sg-muted">· {b.pax} 位</span>
                            {b.is_self_service && (
                              <span className="text-[11px] px-1.5 py-0.5 rounded bg-sg-honey-soft text-sg-honey-ink font-bold">
                                半自助
                              </span>
                            )}
                            {b.unseated_count > 0 && (
                              <span className="text-[11px] px-1.5 py-0.5 rounded bg-sg-danger-soft text-sg-danger font-bold">
                                {b.unseated_count} 位未帶位
                              </span>
                            )}
                            {isWaitOnly && (
                              <span className="text-[11px] px-1.5 py-0.5 rounded bg-sg-brown-soft text-sg-brown font-bold">
                                等待區
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            {timerPill.label === '已結清' ? (
                              <StatusPill status="paid" />
                            ) : (
                              <>
                                <span className={`text-[11px] px-2 py-0.5 rounded-lg ${timerPill.pillClass}`}>
                                  {timerPill.label}
                                  {floorOffline && <span className="text-sg-muted font-normal">（離線）</span>}
                                </span>
                                <StatusPill status={b.billing?.status || 'unpaid'} />
                              </>
                            )}
                          </div>
                        </div>

                        {/* Reseat Hint Banner (Spec 1.3) */}
                        {reseatedHints[b.booking_ref] && (
                          <div
                            data-testid={`reseat-hint-banner-${b.booking_ref}`}
                            className="mt-2 p-2.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-[12px] flex items-center justify-between"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span className="font-bold">
                              座位已更新：{reseatedHints[b.booking_ref].from} → {reseatedHints[b.booking_ref].to}
                            </span>
                            <button
                              type="button"
                              data-testid={`dismiss-reseat-hint-${b.booking_ref}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDismissReseatHint(b.booking_ref);
                              }}
                              className="px-2.5 py-1 rounded-xl bg-white border border-amber-300 text-amber-900 text-[11px] font-bold hover:bg-amber-100 shadow-xs cursor-pointer"
                            >
                              知道了
                            </button>
                          </div>
                        )}

                        {/* Unseated Warning Banner (Spec 3.2) */}
                        {b.needs_seating && (
                          <div className="mt-2 p-2.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-[12px] flex items-center justify-between">
                            <span className="font-bold">這組還沒帶位，沒有計時紀錄</span>
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={floorOffline}
                              title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                              onClick={(e) => {
                                e.stopPropagation();
                                setCheckInTarget(b);
                              }}
                            >
                              帶位並開始計時
                            </Button>
                          </div>
                        )}

                        <div className="text-[12px] text-sg-muted mt-1 leading-relaxed">
                          座位 {seatText} · {timeRangeStr}{seatHoldSuffix}
                        </div>

                        {/* Notes preview (Spec 3.4) */}
                        {b.customer_note && (
                          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-sg-brown bg-sg-paper/80 px-2 py-1 rounded-xl truncate">
                            <MessageSquare className="w-3.5 h-3.5 flex-shrink-0" />
                            <span className="truncate">{b.customer_note}</span>
                          </div>
                        )}
                        {b.admin_note && (
                          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-amber-900 bg-amber-50 px-2 py-1 rounded-xl truncate">
                            <Lock className="w-3.5 h-3.5 flex-shrink-0" />
                            <span className="truncate">{b.admin_note}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-sg-line" onClick={(e) => e.stopPropagation()}>
                        <span className="text-[11px] text-sg-brown font-bold">
                          點擊查看計時明細
                        </span>

                        <div className="flex items-center gap-2">
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={floorOffline}
                            title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                            onClick={() => setCheckoutBookingRef(b.booking_ref)}
                          >
                            結帳
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section: 未到 (Accordion) */}
          <div className="border border-sg-line rounded-3xl bg-white overflow-hidden shadow-xs" data-testid="no-show-accordion">
            <button
              type="button"
              onClick={() => setIsNoShowExpanded(!isNoShowExpanded)}
              className="w-full px-5 py-3.5 flex items-center justify-between bg-sg-paper/40 hover:bg-sg-paper/60 text-left transition"
            >
              <span className="font-bold text-[14px] text-sg-ink">
                未到 {searchedNoShow.length} 組
              </span>
              <ChevronDown className={`w-4 h-4 text-sg-muted transition-transform ${isNoShowExpanded ? 'rotate-180' : ''}`} />
            </button>

            {isNoShowExpanded && (
              <div className="p-4 divide-y divide-sg-line">
                {searchedNoShow.length === 0 ? (
                  <div className="py-4 text-center text-sg-muted text-[13px]">尚無未到紀錄</div>
                ) : (
                  searchedNoShow.map((b) => (
                    <div key={b.booking_ref} data-booking-ref={b.booking_ref} className="py-2.5 flex items-center justify-between text-[13px] gap-2">
                      <div>
                        <span className="font-bold text-sg-ink mr-2">{b.name}</span>
                        <span className="text-sg-muted">{bookingTimeRange(b.start_at, b.end_at)} · {b.pax} 位</span>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        data-testid={`revert-no-show-btn-${b.booking_ref}`}
                        loading={revertingNoShowRef === b.booking_ref}
                        disabled={floorOffline || Boolean(revertingNoShowRef)}
                        title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                        onClick={() => handleRevertNoShow(b)}
                      >
                        改為報到
                      </Button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Section: 已離場 (Accordion) */}
          <div className="border border-sg-line rounded-3xl bg-white overflow-hidden shadow-xs">
            <button
              type="button"
              onClick={() => setIsCompletedExpanded(!isCompletedExpanded)}
              className="w-full px-5 py-3.5 flex items-center justify-between bg-sg-paper/40 hover:bg-sg-paper/60 text-left transition"
            >
              <span className="font-bold text-[14px] text-sg-ink">
                已離場 {searchedCompleted.length} 組
              </span>
              <ChevronDown className={`w-4 h-4 text-sg-muted transition-transform ${isCompletedExpanded ? 'rotate-180' : ''}`} />
            </button>

            {isCompletedExpanded && (
              <div className="p-4 divide-y divide-sg-line">
                {searchedCompleted.length === 0 ? (
                  <div className="py-4 text-center text-sg-muted text-[13px]">尚無已離場紀錄</div>
                ) : (
                  searchedCompleted.map((b) => {
                    const billingSt = b.billing?.status || 'unpaid';
                    const bDateStr = b.session_date || (b.start_at ? new Date(b.start_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' }) : null);
                    const todayTaipei = getServerNow().toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' });
                    const canUndoLeave = billingSt === 'unpaid' && (!bDateStr || bDateStr === todayTaipei);
                    return (
                      <div key={b.booking_ref} data-booking-ref={b.booking_ref} className="py-2.5 flex items-center justify-between text-[13px]">
                        <div>
                          <span className="font-bold text-sg-ink mr-2">{b.name}</span>
                          <span className="text-sg-muted">{bookingTimeRange(b.start_at, b.end_at)} · {b.pax} 位</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusPill status={billingSt} />
                          {canUndoLeave && (
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={floorOffline}
                              title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                              data-testid={`undo-leave-all-btn-${b.booking_ref}`}
                              onClick={() => setUndoLeaveTarget(b)}
                            >
                              取消全組離場
                            </Button>
                          )}
                          {billingSt !== 'paid' && (
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={floorOffline}
                              title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                              onClick={() => setCheckoutBookingRef(b.booking_ref)}
                            >
                              結帳
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
          </>
          )}
          </>
          )}
        </div>
      )}

      {/* TAB 2: FLOOR PLAN VIEW (平面圖) */}
      {activeTab === 'floor' && (
        <div className="space-y-4">
          {/* Slot Selector Chips (Spec 3.4) */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar -mx-1 px-1">
            <span className="text-[12px] font-bold text-sg-muted shrink-0 mr-1">時段：</span>
            {slotChips.map(slot => (
              <button
                key={slot}
                type="button"
                onClick={() => setSelectedSlot(slot)}
                className={`px-3 py-1 rounded-2xl text-[12px] font-bold whitespace-nowrap transition border ${
                  selectedSlot === slot
                    ? 'bg-sg-brown text-white border-sg-brown'
                    : 'bg-white text-sg-ink border-sg-line hover:border-sg-brown/50'
                }`}
              >
                {slot}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left: Floor canvas (Desktop / Tablet) */}
            <div className="hidden lg:block lg:col-span-8 bg-white p-4 rounded-3xl border border-sg-line shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-sg-line">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-bold text-sg-ink">全店座位平面圖</span>
                  {selectedSlot && selectedSlot !== '現在' && selectedSlot !== 'now' && (
                    <span className="text-[12px] font-normal text-sg-muted">顯示 {selectedSlot} 的座位</span>
                  )}
                </div>
                <div className="flex items-center gap-3 text-[11px] text-sg-muted flex-wrap">
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-sg-sage" />計時中</span>
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-sg-peach border border-sg-peach-ink/30" />已結清在座</span>
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-sg-honey" />快到時</span>
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-sg-danger" />超時</span>
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-white border border-sg-brown" />待入座</span>
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-white border border-sg-line" />空位</span>
                </div>
              </div>

              <div className="overflow-x-auto flex justify-center py-2">
                <FloorPlan
                  layout={layout}
                  seatStates={seatStatesMap}
                  onSeatClick={handleSeatClick}
                  fitContainer={true}
                  filterMode={filterMode}
                  alerts={alerts}
                  size="full"
                />
              </div>

              {/* Waiting Area Section (Desktop) */}
              <div id="waiting-area-section" className="bg-sg-paper/40 rounded-2xl border border-sg-line p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-[13px] text-sg-ink">
                    等待區 · {waitPax} 位 · 不佔座位
                  </div>
                  <span className="text-[11px] text-sg-muted">點選入座等待中的客人</span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                  {waitSlots.map((ws) => {
                    if (ws.occupied && ws.booking) {
                      const tm = ws.person?.timer || ws.person;
                      const isPaused = tm ? Boolean(tm.paused_at && !tm.timer_ended_at) : false;
                      const elapsedText = ws.person ? formatElapsedText(ws.person, getServerNow()) : '';
                      return (
                        <div
                          key={ws.code}
                          onClick={() => setCheckInTarget(ws.booking)}
                          className="p-2.5 rounded-xl border border-sg-brown bg-white cursor-pointer hover:border-sg-brown shadow-2xs transition text-left flex flex-col justify-between min-h-[64px]"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-sg-ink">{ws.label}</span>
                            <span className="text-[9px] px-1 py-0.5 rounded bg-sg-brown text-white font-bold">帶位</span>
                          </div>
                          <div>
                            <div className="text-[12px] font-bold text-sg-ink truncate">{ws.booking.name}</div>
                            <div className="text-[10px] text-sg-muted truncate">
                              {isPaused ? '已暫停' : elapsedText || '等待中'}
                            </div>
                          </div>
                        </div>
                      );
                    }
                    return (
                      <div
                        key={ws.code}
                        className="p-2.5 rounded-xl border border-dashed border-sg-line bg-gray-50/50 text-left flex flex-col justify-between min-h-[64px]"
                      >
                        <span className="text-[11px] font-medium text-sg-muted">{ws.label}</span>
                        <span className="text-[10px] text-sg-muted">空置</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Mobile Table Cards List */}
            <div className="lg:hidden space-y-5">
              {isSlotSelected && (
                <div className="px-1 text-[12px] font-normal text-sg-muted">
                  顯示 {selectedSlot} 的座位
                </div>
              )}
              {filteredZoneGroupedTables.length === 0 ? (
                <div className="p-8 text-center bg-white rounded-3xl border border-sg-line text-[13px] text-sg-muted">
                  沒有符合的桌子
                </div>
              ) : filteredZoneGroupedTables.map((group, groupIdx) => (
                <div
                  key={group.zone?.id || 'unzoned'}
                  className="bg-sg-paper/75 border border-sg-line rounded-3xl p-3.5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 px-0.5 text-[13px] font-bold text-sg-ink">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-full bg-sg-brown text-white text-[12px] font-bold flex items-center justify-center shrink-0 font-num">
                        {groupIdx + 1}
                      </span>
                      <span className="truncate">{group.zone?.name || group.zoneTitle}</span>
                      {group.zone?.note && (
                        <span className="text-[12px] text-sg-muted font-normal truncate">{group.zone.note}</span>
                      )}
                    </div>
                    <div className="text-[12px] text-sg-muted shrink-0">
                      使用中 <span className="font-bold text-sg-ink font-num">{group.inUseSeats}</span> / <span className="font-num">{group.totalSeats}</span> 位
                    </div>
                  </div>

                  <div className="space-y-3">
                    {group.tables.map((t) => {
                      const tableSeats = (layout.seats || []).filter(s => s.table_id === t.id);
                      return (
                        <TableCard
                          key={t.id}
                          table={t}
                          zoneName={group.zone?.name}
                          seats={tableSeats}
                          seatStates={seatStatesMap}
                          onSeatClick={handleSeatClick}
                          onTableTitleClick={(tbl) => setSelectedTableForPanel(tbl)}
                          className={flashingTableId === t.id ? 'sg-flash-peach' : ''}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}

              {/* Waiting Area Section (Mobile) */}
              <div id="waiting-area-section" className="bg-white rounded-3xl border border-sg-line p-4 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-[14px] text-sg-ink">
                    等待區 · {waitPax} 位 · 不佔座位
                  </div>
                  <span className="text-[12px] text-sg-muted">點選入座等待中的客人</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {waitSlots.map((ws) => {
                    if (ws.occupied && ws.booking) {
                      const tm = ws.person?.timer || ws.person;
                      const isPaused = tm ? Boolean(tm.paused_at && !tm.timer_ended_at) : false;
                      const elapsedText = ws.person ? formatElapsedText(ws.person, getServerNow()) : '';
                      return (
                        <div
                          key={ws.code}
                          onClick={() => setCheckInTarget(ws.booking)}
                          className="p-3 rounded-2xl border border-sg-brown bg-sg-paper/40 cursor-pointer hover:border-sg-brown transition text-left flex flex-col justify-between min-h-[72px]"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[12px] font-bold text-sg-ink">{ws.label}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-sg-brown text-white font-bold">帶位</span>
                          </div>
                          <div>
                            <div className="text-[13px] font-bold text-sg-ink truncate">{ws.booking.name}</div>
                            <div className="text-[11px] text-sg-muted truncate">
                              {isPaused ? '已暫停' : elapsedText || '等待中'}
                            </div>
                          </div>
                        </div>
                      );
                    }
                    return (
                      <div
                        key={ws.code}
                        className="p-3 rounded-2xl border border-dashed border-sg-line bg-gray-50/50 text-left flex flex-col justify-between min-h-[72px]"
                      >
                        <span className="text-[12px] font-medium text-sg-muted">{ws.label}</span>
                        <span className="text-[11px] text-sg-muted">空置</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div style={{ minHeight: 'calc(100vh - 280px)' }} />
            </div>

            {/* Right: Sidebar Overview (Desktop) */}
            <div className="hidden lg:block lg:col-span-4 space-y-4">
              {/* Alerts Card */}
              {alerts.length > 0 && (
                <div className="bg-sg-honey-soft/50 p-4 rounded-3xl border border-sg-honey/40 space-y-3">
                  <div className="flex items-center gap-2 text-sg-honey font-bold text-[14px]">
                    <AlertTriangle className="w-4 h-4" />
                    <span>需要注意 ({alerts.length})</span>
                  </div>
                  <AlertList
                    alerts={alerts}
                    disabled={floorOffline}
                    disabledMessage={FLOOR_OFFLINE_MSG}
                    onSelectAlert={handleSelectAlert}
                    onMarkNoShow={handleMarkNoShow}
                    onMarkLeftAll={(ref) => handleTimerAction(ref, 'all', 'end')}
                  />
                </div>
              )}

                  {/* Smart Board Usage */}
                  <div className="bg-white p-4 rounded-3xl border border-sg-line shadow-xs space-y-2">
                    <h3 className="text-[13px] font-bold text-sg-ink">智能板即時租借</h3>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      {boardUsage.map((bu) => (
                        <div key={bu.equipment_id} className="p-2 rounded-xl bg-sg-paper/40 border border-sg-line">
                          <span className="text-[11px] text-sg-muted block">{displayBoardName(bu.name)}</span>
                          <span className="font-bold text-[14px] text-sg-ink font-num">
                            {bu.in_use} / {bu.total}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Active / Checked-in Tables Quick List */}
                  <div
                    data-testid="seating-active-tables-list"
                    className="bg-white p-4 rounded-3xl border border-sg-line shadow-xs space-y-2.5"
                  >
                    <h3 className="text-[13px] font-bold text-sg-ink">進行中桌次快選 ({checkedInBookings.length})</h3>
                    {checkedInBookings.length === 0 ? (
                      <div className="text-[12px] text-sg-muted py-2 text-center">目前尚無進行中桌次</div>
                    ) : (
                      <div className="space-y-1.5 max-h-[240px] overflow-y-auto">
                        {checkedInBookings.map((b) => (
                          <button
                            key={b.booking_ref}
                            type="button"
                            onClick={() => setTimerTarget(b)}
                            className="w-full text-left p-2 rounded-xl bg-sg-paper/50 hover:bg-sg-brown-soft/40 border border-sg-line flex items-center justify-between gap-2 text-[12px] transition"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-sg-ink truncate">
                                {b.name} · {b.pax} 位
                              </div>
                              <div className="text-[11px] text-sg-muted font-mono truncate">
                                {(b.assigned_seats || []).join(', ') || '未指定座位'} · {bookingTimeRange(b.start_at, b.end_at)}
                              </div>
                            </div>
                            <span className="text-[11px] font-bold text-sg-brown shrink-0">計時／結帳 ›</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Pending Check-in Quick List */}
                  <div className="bg-white p-4 rounded-3xl border border-sg-line shadow-xs space-y-3">
                    <h3 className="text-[13px] font-bold text-sg-ink">待入座顧客 ({pendingBookings.length})</h3>
                    <div className="space-y-2 max-h-[300px] overflow-y-auto">
                      {pendingBookings.map((b) => (
                        <div key={b.booking_ref} className="p-2.5 rounded-2xl bg-sg-paper/40 border border-sg-line flex items-center justify-between text-[12px]">
                          <div>
                            <div className="font-bold text-sg-ink flex items-center gap-1.5">
                              <span>{b.name} · {b.pax} 位</span>
                              {b.unseated_count > 0 && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-sg-danger-soft text-sg-danger font-bold">
                                  {b.unseated_count} 位未帶位
                                </span>
                              )}
                            </div>
                            <div className="text-sg-muted text-[11px]">{bookingTimeRange(b.start_at, b.end_at)}</div>
                          </div>
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={floorOffline}
                            title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                            onClick={() => setCheckInTarget(b)}
                          >
                            帶位
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: TIMELINE VIEW (時間軸) */}
      {activeTab === 'timeline' && (
        <div className="space-y-3">
          <div className="text-[12px] text-sg-muted">
            點擊空白處可快速現場加人；點擊預約方塊可查看計時或帶位。
          </div>
          <TimelineGrid
            seats={layout.seats || []}
            bookings={bookings}
            sessions={sessions}
            onBookingClick={(b) => {
              if (b.attendance === 'checked_in') setTimerTarget(b);
              else setCheckInTarget(b);
            }}
            onEmptySlotClick={(seatCode, session) => {
              setForceAddInitialSessionId(session?.id);
              setShowForceAdd(true);
            }}
          />
        </div>
      )}

      {/* Shared CheckInPanel (Spec 3.2) */}
      <CheckInPanel
        isOpen={Boolean(checkInTarget)}
        onClose={() => setCheckInTarget(null)}
        target={checkInTarget}
        activeSeats={activeSeats}
        seatStatesMap={seatStatesMap}
        layout={floorData?.layout}
        showToast={showToast}
        onSuccess={(data, deferSeating) => {
          refresh();
          showToast(deferSeating ? '已報到，稍後再帶位' : '已入座，開始計時');
          const displacedList = data?.displaced_reservations || data?.displaced || [];
          if (displacedList.length > 0) {
            displacedList.forEach((d, idx) => {
              const newSeatStr = (d.new_seats || d.to || []).join('、');
              const timeStr = d.start_time || '16:00';
              setTimeout(() => {
                showToast(`${d.name} ${timeStr} 的預約已改排到 ${newSeatStr}`);
              }, 800 * (idx + 1));
            });
          }
        }}
      />

      {/* Timer Sheet (Spec 3.1, 3.2, 3.5) */}
      <ResponsivePanel
        isOpen={Boolean(timerTarget)}
        onClose={() => setTimerTarget(null)}
        title={`${timerTarget?.name} · ${timerTarget?.pax} 位`}
        footer={
          (() => {
            const activePersons = (timerTarget?.persons || []).filter(p => {
              if (p.status === 'removed') return false;
              const tm = p.timer || p;
              return Boolean(tm.timer_started_at && !tm.timer_ended_at);
            });
            const startablePersons = (timerTarget?.persons || []).filter(p => {
              if (p.status === 'removed') return false;
              const tm = p.timer || p;
              const isPaid = Boolean(
                p.paid ||
                timerTarget?.is_paid ||
                timerTarget?.billing?.status === 'paid' ||
                timerTarget?.billing?.status === 'waived'
              );
              return !tm.timer_started_at && !tm.timer_ended_at && !isPaid;
            });
            const isAnyRunning = activePersons.some(p => !(p.timer?.paused_at || p.paused_at));
            const isAllPaused = activePersons.length > 0 && activePersons.every(p => Boolean(p.timer?.paused_at || p.paused_at));
            const hasActive = activePersons.length > 0;
            const activePersonNos = activePersons.map(p => p.person_no);

            return (
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  {startablePersons.length > 0 && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={floorOffline}
                      title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                      data-testid="all-start-timer-btn"
                      onClick={() => {
                        handleTimerAction(
                          timerTarget.booking_ref,
                          startablePersons.map(p => p.person_no),
                          'start'
                        );
                      }}
                    >
                      全組開始計時
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={floorOffline || !hasActive}
                    title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                    onClick={() => {
                      handleTimerAction(
                        timerTarget.booking_ref,
                        activePersonNos,
                        isAllPaused ? 'resume' : 'pause',
                        isAllPaused ? null : '全組暫停'
                      );
                    }}
                  >
                    {isAllPaused ? '全組繼續' : '全組暫停'}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={floorOffline}
                    title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                    data-testid="all-leave-btn"
                    onClick={() => setShowAllLeaveConfirm(true)}
                  >
                    全組離場
                  </Button>
                </div>
                <Button
                  data-testid="timer-checkout-btn"
                  variant="primary"
                  size="md"
                  disabled={floorOffline}
                  title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                  onClick={() => {
                    const bRef = timerTarget.booking_ref;
                    setTimerTarget(null);
                    setCheckoutBookingRef(bRef);
                  }}
                >
                  結帳
                </Button>
              </div>
            );
          })()
        }
      >
        <div className="space-y-4 py-2">
          {/* Unseated Warning Banner (Spec 3.2) */}
          {timerTarget?.needs_seating && (
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-[12px] flex items-center justify-between">
              <div>
                <div className="font-bold">這組還沒帶位，沒有計時紀錄</div>
                <div className="text-[11px] text-amber-700">請先為顧客安排座位以開始計時</div>
              </div>
              <Button
                variant="primary"
                size="sm"
                disabled={floorOffline}
                title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                onClick={() => {
                  const b = timerTarget;
                  setTimerTarget(null);
                  setCheckInTarget(b);
                }}
              >
                帶位並開始計時
              </Button>
            </div>
          )}

          {/* Info KV with ExtendTime button */}
          <div className="p-3 rounded-2xl bg-sg-paper/40 border border-sg-line text-[12px] flex items-center justify-between">
            <div className="grid grid-cols-2 gap-2 flex-1">
              <div>
                <span className="text-sg-muted block">預約時段</span>
                <span className="font-bold text-sg-ink">
                  {bookingDurationText(timerTarget)}
                </span>
              </div>
              <div>
                <span className="text-sg-muted block">入座座位</span>
                <span className="font-bold text-sg-ink">
                  {timerTarget?.assigned_seats?.length > 0
                    ? (timerTarget.assigned_seats.every(s => s && s.startsWith('WAIT-')) ? '等待區' : timerTarget.assigned_seats.join('、'))
                    : '未分配'}
                </span>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={floorOffline}
              title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
              data-testid="extend-time-btn"
              onClick={() => setExtendReservation(timerTarget)}
              className="ml-2 whitespace-nowrap font-bold"
            >
              加時
            </Button>
          </div>

          {/* Notes preview in timer sheet */}
          {timerTarget?.customer_note && (
            <div className="p-2.5 rounded-xl bg-sg-paper text-sg-brown text-[12px] flex items-start gap-2">
              <MessageSquare className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block text-[11px]">顧客備註</span>
                <span>{timerTarget.customer_note}</span>
              </div>
            </div>
          )}
          {timerTarget?.admin_note && (
            <div className="p-2.5 rounded-xl bg-amber-50 text-amber-900 text-[12px] flex items-start gap-2">
              <Lock className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block text-[11px]">內部備註</span>
                <span>{timerTarget.admin_note}</span>
              </div>
            </div>
          )}

          {/* Per-person timer list with Timeline (Section 5.2.3) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-bold text-sg-ink">每位計時</span>
              <button
                type="button"
                disabled={floorOffline}
                title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                data-testid="add-person-btn"
                onClick={() => {
                  setShowAddPersonModalTarget(timerTarget);
                  setSelectedAddPersonSeat(null);
                }}
                className="text-[13px] font-bold text-sg-brown hover:underline cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                ＋ 加人
              </button>
            </div>

            {(timerTarget?.persons || []).filter(p => p.status !== 'removed').map((p) => {
              const tm = p.timer || p;
              const isPaidOrWaived = timerTarget?.billing?.status === 'paid' ||
                                     timerTarget?.billing?.status === 'waived' ||
                                     timerTarget?.is_paid ||
                                     Boolean(p.paid);
              const isPaused = Boolean(tm.paused_at && !tm.timer_ended_at);
              const isEnded = Boolean(tm.left_at || (tm.timer_ended_at && !isPaidOrWaived) || timerTarget?.attendance === 'completed');
              const hasStarted = Boolean(tm.timer_started_at);
              const elapsedMins = hasStarted ? personElapsedMinutes(p, getServerNow()) : 0;
              const seatLabel = p.seat_code
                ? (p.seat_code.startsWith('WAIT-') ? '等待區' : p.seat_code)
                : '未帶位';
              const isToday = (() => {
                if (!timerTarget?.start_at) return true;
                const tDate = new Date(timerTarget.start_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' });
                const nowDate = getServerNow().toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' });
                return tDate === nowDate;
              })();
              const canRestart = isToday && !isPaidOrWaived;

              // Timeline calculations
              const startMs = timerTarget?.start_at ? new Date(timerTarget.start_at).getTime() : Date.now();
              const effectiveEndIso = timerTarget?.billing_end_at || timerTarget?.end_at;
              const bookedEndMs = effectiveEndIso ? new Date(effectiveEndIso).getTime() : (startMs + 7200000);
              const nowMs = getServerNow().getTime();
              const isOvertime = nowMs > bookedEndMs;
              const timelineStartMs = startMs;
              const timelineEndMs = Math.max(bookedEndMs, nowMs);
              const totalDurationMs = Math.max(1, timelineEndMs - timelineStartMs);

              const timerStartedMs = tm.timer_started_at
                ? new Date(tm.timer_started_at).getTime()
                : (tm.billing_start_at ? new Date(tm.billing_start_at).getTime() : startMs);
              const timerEndedMs = tm.timer_ended_at ? new Date(tm.timer_ended_at).getTime() : nowMs;

              // Green played bar
              const playedLeftPercent = hasStarted ? Math.max(0, Math.min(100, ((timerStartedMs - timelineStartMs) / totalDurationMs) * 100)) : 0;
              const normalPlayEndMs = Math.min(bookedEndMs, timerEndedMs);
              const playedWidthPercent = hasStarted ? Math.max(0, Math.min(100 - playedLeftPercent, ((normalPlayEndMs - Math.max(timerStartedMs, timelineStartMs)) / totalDurationMs) * 100)) : 0;

              // Red overtime bar
              let overtimeLeftPercent = 0;
              let overtimeWidthPercent = 0;
              if (hasStarted && timerEndedMs > bookedEndMs) {
                overtimeLeftPercent = Math.max(0, Math.min(100, ((bookedEndMs - timelineStartMs) / totalDurationMs) * 100));
                overtimeWidthPercent = Math.max(0, Math.min(100 - overtimeLeftPercent, ((timerEndedMs - bookedEndMs) / totalDurationMs) * 100));
              }

              // "Now" red line indicator
              const nowLeftPercent = Math.max(0, Math.min(100, ((nowMs - timelineStartMs) / totalDurationMs) * 100));

              // Pauses
              const pauseSegments = [];
              if (Array.isArray(p.pauses) && p.pauses.length > 0) {
                for (const pa of p.pauses) {
                  const pStart = new Date(pa.started_at).getTime();
                  const pEnd = pa.ended_at ? new Date(pa.ended_at).getTime() : nowMs;
                  if (pEnd > timelineStartMs && pStart < timelineEndMs) {
                    const left = Math.max(0, Math.min(100, ((pStart - timelineStartMs) / totalDurationMs) * 100));
                    const width = Math.max(1, Math.min(100 - left, ((pEnd - pStart) / totalDurationMs) * 100));
                    pauseSegments.push({ left, width, reason: pa.reason });
                  }
                }
              } else if (tm.paused_at) {
                const pStart = new Date(tm.paused_at).getTime();
                const pEnd = nowMs;
                const left = Math.max(0, Math.min(100, ((pStart - timelineStartMs) / totalDurationMs) * 100));
                const width = Math.max(1, Math.min(100 - left, ((pEnd - pStart) / totalDurationMs) * 100));
                pauseSegments.push({ left, width, reason: tm.pause_reason });
              }

              // Paused minutes
              let pausedSecs = tm.paused_seconds || 0;
              if (tm.paused_at && !tm.timer_ended_at) {
                pausedSecs += Math.floor((nowMs - new Date(tm.paused_at).getTime()) / 1000);
              }
              const pausedMins = Math.round(pausedSecs / 60);

              // Smart boards for this person
              const personBoards = (timerTarget?.boards || []).filter(b => {
                if (b.person_no != null) return Number(b.person_no) === Number(p.person_no);
                if ((timerTarget?.persons || []).length === 1 && Number(p.person_no) === 1) return true;
                return false;
              });
              const activePersonBoards = personBoards.filter(b =>
                (b.segments || []).some(s => !s.end_at && s.ended_reason !== 'person_removed')
              );
              const hasBoard = activePersonBoards.length > 0;
              const primaryBoard = activePersonBoards[0] || null;

              const boardSubBars = [];
              for (const b of personBoards) {
                for (const seg of (b.segments || [])) {
                  const segStart = seg.start_at ? new Date(seg.start_at).getTime() : startMs;
                  const segEnd = seg.end_at ? new Date(seg.end_at).getTime() : (seg.planned_end_at ? new Date(seg.planned_end_at).getTime() : bookedEndMs);
                  const left = Math.max(0, Math.min(100, ((segStart - timelineStartMs) / totalDurationMs) * 100));
                  const width = Math.max(2, Math.min(100 - left, ((segEnd - segStart) / totalDurationMs) * 100));
                  const sName = (seg.name || '').includes('大板') ? '大板' : ((seg.name || '').includes('中板') ? '中板' : '小板');
                  const timeRangeStr = `${formatTimeHHmm(segStart)}–${formatTimeHHmm(segEnd)}`;
                  const afterPaySuffix = (b.added_after_payment && !seg.end_at) ? '（付款後加租）' : '';
                  const afterPayFullSuffix = (b.added_after_payment && !seg.end_at) ? '（付款後加租 · 歸還時計算）' : '';
                  boardSubBars.push({
                    left,
                    width,
                    label: `${sName} ${timeRangeStr}${afterPaySuffix}`,
                    fullText: `${seg.name} ${timeRangeStr}${afterPayFullSuffix}`
                  });
                }
              }

              // Billed hours (based on booked session hours, not walk-in SeatHold extension)
              const slotEndMs = timerTarget?.end_at ? new Date(timerTarget.end_at).getTime() : bookedEndMs;
              const bookedMins = Math.round((slotEndMs - startMs) / 60000);
              let billedHours = Math.max(1, Math.round(bookedMins / 60));
              if (elapsedMins > bookedMins + 10) {
                const overBlocks = Math.ceil((elapsedMins - bookedMins - 10) / 30);
                const totalH = (bookedMins / 60) + (overBlocks * 0.5);
                billedHours = totalH % 1 === 0 ? totalH.toFixed(0) : totalH.toFixed(1);
              }

              // Status pill
              const statusPill = isPaidOrWaived
                ? { label: '已付', cls: 'bg-sg-sage-soft text-sg-sage-ink' }
                : isEnded
                ? { label: '已離場', cls: 'bg-gray-100 text-gray-500' }
                : !hasStarted
                ? { label: '待計時', cls: 'bg-sg-paper text-sg-muted border border-sg-line' }
                : isPaused
                ? { label: '已暫停', cls: 'bg-amber-100 text-amber-800' }
                : { label: '計時中', cls: 'bg-sg-sage-soft text-sg-sage-ink font-bold' };

              return (
                <div
                  key={p.person_no}
                  className="p-3 sm:p-3.5 rounded-2xl border border-sg-line bg-white space-y-2.5"
                >
                  {/* First row: Person label & Status pill */}
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[14px] text-sg-ink">
                      第 {p.person_no} 位 · {seatLabel}
                    </span>
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${statusPill.cls}`}>
                      {statusPill.label}
                    </span>
                  </div>

                  {/* Second row: Horizontal Timeline Bar */}
                  <div className="space-y-1">
                    <div
                      data-testid={`person-timeline-bar-${p.person_no}`}
                      className="relative h-6 w-full rounded-xl bg-sg-paper border border-sg-line overflow-hidden"
                    >
                      {/* Played Green Bar */}
                      {playedWidthPercent > 0 && (
                        <div
                          className="absolute top-0 bottom-0 bg-sg-sage transition-all"
                          style={{ left: `${playedLeftPercent}%`, width: `${playedWidthPercent}%` }}
                        />
                      )}

                      {/* Pause diagonal stripes */}
                      {pauseSegments.map((pa, idx) => (
                        <div
                          key={idx}
                          data-testid={`pause-segment-${p.person_no}-${idx}`}
                          className="absolute top-0 bottom-0 z-[2]"
                          style={{
                            left: `${pa.left}%`,
                            width: `${pa.width}%`,
                            backgroundImage: 'repeating-linear-gradient(45deg, #9ca3af, #9ca3af 4px, #d1d5db 4px, #d1d5db 8px)'
                          }}
                          title={`暫停: ${pa.reason || '暫停'}`}
                        />
                      ))}

                      {/* Overtime Red Bar */}
                      {overtimeWidthPercent > 0 && (
                        <div
                          className="absolute top-0 bottom-0 bg-sg-danger z-[3] transition-all"
                          style={{ left: `${overtimeLeftPercent}%`, width: `${overtimeWidthPercent}%` }}
                        />
                      )}

                      {/* Now vertical line */}
                      {nowLeftPercent >= 0 && nowLeftPercent <= 100 && (
                        <div
                          className="absolute top-0 bottom-0 w-[2px] bg-sg-danger z-[10]"
                          style={{ left: `${nowLeftPercent}%` }}
                          title={`現在 ${formatTimeHHmm(nowMs)}`}
                        />
                      )}
                    </div>

                    {/* Smart board sub-bar */}
                    {boardSubBars.length > 0 && (
                      <div
                        data-testid={`board-subbars-${p.person_no}`}
                        className="relative h-5 w-full rounded-lg bg-sg-paper/40 border border-sg-line/60 overflow-hidden"
                      >
                        {boardSubBars.map((seg, idx) => (
                          <div
                            key={idx}
                            data-testid={`board-segment-${p.person_no}`}
                            className="absolute top-0 bottom-0 bg-sg-brown-soft text-sg-brown border border-sg-brown/30 rounded flex items-center px-1 text-[11px] font-bold truncate z-[4]"
                            style={{ left: `${seg.left}%`, width: `${seg.width}%` }}
                            title={seg.fullText}
                          >
                            <span className="truncate">{seg.label}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Time ticks: start, end, now if overtime */}
                    <div className="flex items-center justify-between text-[12px] text-sg-muted font-num px-0.5">
                      <span>{formatTimeHHmm(startMs)}</span>
                      {isOvertime && (
                        <span className="text-sg-danger font-bold">現在 {formatTimeHHmm(nowMs)}</span>
                      )}
                      <span>{formatTimeHHmm(bookedEndMs)}</span>
                    </div>
                  </div>

                  {/* Third row: Info & Action Buttons */}
                  <div className="flex items-center justify-between pt-1 border-t border-sg-line/40">
                    <div className="text-[12px] text-sg-muted">
                      {!hasStarted && !isEnded && !isPaidOrWaived ? (
                        <span className="font-bold text-sg-muted">待計時</span>
                      ) : (
                        <>
                          <span className="font-bold text-sg-ink">已計 {formatTimerHMM(elapsedMins)}</span>
                          <span className="mx-1">·</span>
                          <span>收費 {billedHours} 小時</span>
                          {pausedMins > 0 && (
                            <span className="text-sg-muted ml-1">（已扣暫停 {pausedMins} 分）</span>
                          )}
                        </>
                      )}
                      {floorOffline && <span className="text-sg-muted ml-1">（離線）</span>}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {!isEnded ? (
                        <>
                          {!hasStarted && !isPaidOrWaived ? (
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={floorOffline}
                              title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                              data-testid={`person-start-btn-${p.person_no}`}
                              onClick={() => handleTimerAction(timerTarget.booking_ref, [p.person_no], 'start')}
                            >
                              <Play className="w-3.5 h-3.5 mr-1" />
                              開始計時
                            </Button>
                          ) : hasStarted && !isPaidOrWaived && isPaused ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={floorOffline}
                              title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                              onClick={() => handleTimerAction(timerTarget.booking_ref, [p.person_no], 'resume')}
                            >
                              <Play className="w-3.5 h-3.5 mr-1" />
                              繼續
                            </Button>
                          ) : hasStarted && !isPaidOrWaived ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={floorOffline}
                              title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                              onClick={() => setPausePersonTarget(p)}
                            >
                              <Pause className="w-3.5 h-3.5 mr-1" />
                              暫停
                            </Button>
                          ) : null}

                          {/* ⋯ Menu */}
                          <div className="relative">
                            <button
                              type="button"
                              data-testid={`person-more-btn-${p.person_no}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setPersonMenuOpen(prev => prev === p.person_no ? null : p.person_no);
                              }}
                              className="p-1.5 rounded-xl border border-sg-line hover:bg-sg-paper text-sg-ink/70 cursor-pointer"
                              title="更多選項"
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </button>
                            {personMenuOpen === p.person_no && (
                              <div
                                className="absolute right-0 bottom-full mb-1 z-50 bg-white rounded-2xl shadow-xl border border-sg-line py-1 min-w-[130px] space-y-0.5"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  disabled={floorOffline}
                                  title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                                  data-testid={`person-move-seat-btn-${p.person_no}`}
                                  onClick={() => {
                                    const needsSeat = !p.seat_code || String(p.seat_code).startsWith('WAIT-');
                                    setPersonMenuOpen(null);
                                    setMoveSeatModalTarget({
                                      booking: timerTarget,
                                      fromSeat: p.seat_code || null,
                                      personNo: p.person_no,
                                      isSeatAssign: needsSeat
                                    });
                                  }}
                                  className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-ink hover:bg-sg-paper flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  <ArrowRightLeft className="w-3.5 h-3.5 text-sg-muted" />
                                  {(!p.seat_code || String(p.seat_code).startsWith('WAIT-')) ? '帶位' : '換位'}
                                </button>

                                {hasBoard ? (
                                  <button
                                    type="button"
                                    disabled={floorOffline}
                                    title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                                    data-testid={`person-swap-board-btn-${p.person_no}`}
                                    onClick={() => {
                                      setPersonMenuOpen(null);
                                      openSwapBoardModal({
                                        booking: timerTarget,
                                        board: primaryBoard,
                                        personNo: p.person_no,
                                        seatCode: p.seat_code
                                      });
                                    }}
                                    className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-ink hover:bg-sg-paper flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5 text-sg-muted" />
                                    換板
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={floorOffline}
                                    title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                                    data-testid={`person-add-board-btn-${p.person_no}`}
                                    onClick={() => {
                                      setPersonMenuOpen(null);
                                      openAddBoardModal(timerTarget, p.person_no, p);
                                    }}
                                    className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-ink hover:bg-sg-paper flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                  >
                                    <Plus className="w-3.5 h-3.5 text-sg-muted" />
                                    加租智能板
                                  </button>
                                )}

                                <button
                                  type="button"
                                  disabled={floorOffline}
                                  title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                                  data-testid={`person-leave-btn-${p.person_no}`}
                                  onClick={() => {
                                    setPersonMenuOpen(null);
                                    handleTimerAction(timerTarget.booking_ref, [p.person_no], 'end');
                                  }}
                                  className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-danger hover:bg-sg-danger-soft flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  <LogOut className="w-3.5 h-3.5" />
                                  離場
                                </button>
                              </div>
                            )}
                          </div>
                        </>
                      ) : (
                        canRestart && (
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={floorOffline}
                            title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                            data-testid={`person-restart-btn-${p.person_no}`}
                            onClick={() => handleTimerAction(timerTarget.booking_ref, [p.person_no], 'restart')}
                          >
                            <RotateCcw className="w-3.5 h-3.5 mr-1" />
                            取消離場
                          </Button>
                        )
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {(timerTarget?.persons || []).filter(p => p.status === 'removed').length > 0 && (
            <p data-testid="removed-persons-note" className="text-[12px] text-sg-muted">
              已移除 {(timerTarget?.persons || []).filter(p => p.status === 'removed').length} 位（這位不玩了）
            </p>
          )}

          <p className="text-[12px] text-sg-muted">
            暫停的時間不計費。結帳時每位的時數會自動帶入，店員可以再修改。
          </p>
        </div>
      </ResponsivePanel>

      {/* Confirm All Leave Modal (Spec 2.2 item 1) */}
      <ConfirmPanel
        isOpen={showAllLeaveConfirm}
        onClose={() => setShowAllLeaveConfirm(false)}
        onConfirm={async () => {
          if (timerTarget) {
            await handleTimerAction(timerTarget.booking_ref, 'all', 'end');
            setShowAllLeaveConfirm(false);
            setTimerTarget(null);
          }
        }}
        title="全組離場？"
        message="計時會停止，座位釋出。"
        confirmText="全組離場"
        cancelText="先不要"
      />

      {/* Pause Reason Sheet */}
      <ConfirmPanel
        isOpen={Boolean(pausePersonTarget)}
        onClose={() => setPausePersonTarget(null)}
        onConfirm={() => {
          if (timerTarget && pausePersonTarget) {
            handleTimerAction(timerTarget.booking_ref, [pausePersonTarget.person_no], 'pause', pauseReason);
          }
        }}
        title={`暫停第 ${pausePersonTarget?.person_no} 位計時`}
        message="請選擇暫停原因（暫停期間將不計入場費用）："
      >
        <ReasonChips
          presets={['外出用餐', '休息片刻', '等待朋友']}
          value={pauseReason}
          onChange={setPauseReason}
        />
      </ConfirmPanel>

      {/* Move Seat / Assign Seat Modal (Spec 3.1 f, 3.3.4, Round 39 Item 4) */}
      <ResponsivePanel
        isOpen={Boolean(moveSeatModalTarget)}
        onClose={() => setMoveSeatModalTarget(null)}
        title={moveSeatModalTarget?.isSeatAssign ? '為客人帶位' : '更換座位'}
        subtitle={`${moveSeatModalTarget?.booking?.name} · 第 ${moveSeatModalTarget?.personNo} 位 (${moveSeatModalTarget?.fromSeat ? `原座位 ${moveSeatModalTarget.fromSeat}` : '未帶位'})`}
      >
        <div className="space-y-4 py-2">
          {/* Waiting area shortcut */}
          {!String(moveSeatModalTarget?.fromSeat || '').startsWith('WAIT-') && (
            <div className="p-3 rounded-2xl bg-sg-paper/60 border border-sg-line flex items-center justify-between">
              <div>
                <span className="font-bold text-[13px] text-sg-ink block">移至等待區</span>
                <span className="text-[11px] text-sg-muted">不佔座位，暫放候位（指派至 {nextEmptyWaitSeat}）</span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (!moveSeatModalTarget) return;
                  if (moveSeatModalTarget.isSeatAssign) {
                    handleSeatPerson(
                      moveSeatModalTarget.booking.booking_ref,
                      moveSeatModalTarget.personNo,
                      nextEmptyWaitSeat
                    );
                  } else {
                    handleMoveSeat(
                      moveSeatModalTarget.booking.booking_ref,
                      moveSeatModalTarget.fromSeat,
                      nextEmptyWaitSeat,
                      'move'
                    );
                  }
                }}
              >
                移到等待區
              </Button>
            </div>
          )}

          <div>
            <span className="text-[13px] font-bold text-sg-ink block mb-2">選擇目標實體座位</span>
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
              {activeSeats.map(s => {
                const isCurrent = s.code === moveSeatModalTarget?.fromSeat;
                const occupant = seatStatesMap[s.code]?.booking;
                const isAssignMode = Boolean(moveSeatModalTarget?.isSeatAssign);
                const isOccupiedAny = isSeatOccupied(seatStatesMap[s.code]);
                const isOwnGroupSeat = (moveSeatModalTarget?.booking?.assigned_seats || []).includes(s.code);
                const isOccupiedOther = isOccupiedAny && occupant?.booking_ref !== moveSeatModalTarget?.booking?.booking_ref;
                const isDisabled = isCurrent || (isAssignMode && (isOccupiedAny || isOwnGroupSeat));

                return (
                  <button
                    key={s.code}
                    type="button"
                    data-testid={`move-seat-option-${s.code}`}
                    disabled={isDisabled}
                    onClick={() => {
                      if (!moveSeatModalTarget) return;
                      if (isAssignMode) {
                        handleSeatPerson(
                          moveSeatModalTarget.booking.booking_ref,
                          moveSeatModalTarget.personNo,
                          s.code
                        );
                      } else if (isOccupiedOther && occupant) {
                        setSwapConfirmTarget({
                          bookingRef: moveSeatModalTarget.booking.booking_ref,
                          fromSeat: moveSeatModalTarget.fromSeat,
                          toSeat: s.code,
                          occupantName: occupant.name
                        });
                      } else {
                        handleMoveSeat(
                          moveSeatModalTarget.booking.booking_ref,
                          moveSeatModalTarget.fromSeat,
                          s.code,
                          'move'
                        );
                      }
                    }}
                    className={`p-2.5 rounded-xl border text-center transition ${
                      isDisabled
                        ? 'bg-gray-100 text-gray-400 border-sg-line cursor-not-allowed opacity-60'
                        : isOccupiedOther
                        ? 'bg-amber-50/60 border-amber-300 text-amber-900 hover:bg-amber-100'
                        : 'bg-white text-sg-ink border-sg-line hover:border-sg-brown'
                    }`}
                  >
                    <span className="block text-[13px] font-bold font-num">{s.code}</span>
                    <span className="block text-[10px] opacity-80">
                      {isCurrent ? '原位' : isAssignMode && (isOccupiedAny || isOwnGroupSeat) ? '有人' : isOccupiedOther ? '對調' : '空位'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </ResponsivePanel>

      {/* Swap Confirmation Modal */}
      <ConfirmPanel
        isOpen={Boolean(swapConfirmTarget)}
        onClose={() => setSwapConfirmTarget(null)}
        onConfirm={() => {
          if (swapConfirmTarget) {
            handleMoveSeat(
              swapConfirmTarget.bookingRef,
              swapConfirmTarget.fromSeat,
              swapConfirmTarget.toSeat,
              'swap'
            );
          }
        }}
        title="確認對調座位"
        message={`目標座位 ${swapConfirmTarget?.toSeat} 目前由「${swapConfirmTarget?.occupantName}」使用中。確定要進行互換對調嗎？`}
      />

      {/* Seat Action Panel (Spec 3.1, 3.3.4, 6.6) */}
      <SeatActionPanel
        isOpen={Boolean(seatActionTarget)}
        onClose={() => setSeatActionTarget(null)}
        target={seatActionTarget}
        onCheckout={(bRef) => {
          setSeatActionTarget(null);
          setCheckoutBookingRef(bRef);
        }}
        onDetails={(bRef) => {
          setSeatActionTarget(null);
          setDetailsBookingRef(bRef);
        }}
        onTimerAction={(bRef, personNos, action) => {
          setSeatActionTarget(null);
          handleTimerAction(bRef, personNos, action);
        }}
        onMoveSeat={({ booking, fromSeat, personNo, isSeatAssign }) => {
          setSeatActionTarget(null);
          setMoveSeatModalTarget({
            booking,
            fromSeat,
            personNo,
            isSeatAssign: Boolean(isSeatAssign)
          });
        }}
        onMoveToWait={(booking, fromSeat) => {
          setSeatActionTarget(null);
          handleMoveSeat(booking.booking_ref, fromSeat, nextEmptyWaitSeat, 'move');
        }}
        onBoardPauseToggle={handleBoardPauseToggle}
        onBoardReturn={handleBoardReturn}
        onBoardSwap={({ booking, board, personNo, seatCode }) => {
          setSeatActionTarget(null);
          openSwapBoardModal({
            booking,
            board,
            personNo,
            seatCode
          });
        }}
        onAddBoard={(booking, personNo, person) => {
          setSeatActionTarget(null);
          openAddBoardModal(booking, personNo, person);
        }}
        onExtendTime={(booking) => {
          setSeatActionTarget(null);
          setExtendReservation(booking);
        }}
        onForceAdd={(seatCode) => {
          setSeatActionTarget(null);
          setShowForceAdd(true);
        }}
        onCheckIn={(booking) => {
          setSeatActionTarget(null);
          setCheckInTarget(booking);
        }}
        onLeave={(bRef, personNo) => {
          setSeatActionTarget(null);
          handleTimerAction(bRef, [personNo], 'end');
        }}
        onRemovePerson={handleRemovePerson}
        onSupplement={(bRef) => {
          setSeatActionTarget(null);
          setCheckoutBookingRef(bRef);
        }}
        onRefund={(bRef) => {
          setSeatActionTarget(null);
          setCheckoutBookingRef(bRef);
        }}
        serverNow={getServerNow()}
      />

      {/* Whole Table Management Panel (Round 22 Item 3) */}
      <TablePanel
        isOpen={Boolean(selectedTableForPanel)}
        onClose={() => setSelectedTableForPanel(null)}
        table={selectedTableForPanel}
        seats={(layout.seats || []).filter(s => s.table_id === selectedTableForPanel?.id)}
        seatStates={seatStatesMap}
        bookings={floorData?.bookings || []}
        onCheckout={(bRef) => {
          setSelectedTableForPanel(null);
          setCheckoutBookingRef(bRef);
        }}
        onDetails={(bRef) => {
          setSelectedTableForPanel(null);
          setDetailsBookingRef(bRef);
        }}
        onCheckIn={(b) => {
          setSelectedTableForPanel(null);
          setCheckInTarget(b);
        }}
        onExtendTime={(b) => {
          setSelectedTableForPanel(null);
          setExtendReservation(b);
        }}
        onMoveGroup={(b) => {
          setMoveGroupTarget(b);
        }}
        onTimerAction={(bRef, personNos, action) => {
          handleTimerAction(bRef, personNos, action);
        }}
        onOpenSeatAction={(seat, seatInfo, booking) => {
          setSelectedTableForPanel(null);
          setSeatActionTarget({ seat, seatInfo, booking });
        }}
        onMoveSeat={({ booking, fromSeat, personNo, isSeatAssign }) => {
          setSelectedTableForPanel(null);
          setMoveSeatModalTarget({ booking, fromSeat, personNo, isSeatAssign: Boolean(isSeatAssign) });
        }}
        onSwapBoard={({ booking, personNo, seatCode }) => {
          setSelectedTableForPanel(null);
          openSwapBoardModal({ booking, personNo, seatCode });
        }}
        onAddBoard={({ booking, personNo }) => {
          setSelectedTableForPanel(null);
          openAddBoardModal(booking, personNo);
        }}
        onRemovePerson={handleRemovePerson}
        onForceAdd={(initialSessionId, preselectedSeats) => {
          setSelectedTableForPanel(null);
          setForceAddInitialSessionId(initialSessionId);
          setForceAddPreselectedSeats(preselectedSeats || []);
          setShowForceAdd(true);
        }}
        refresh={refresh}
        serverNow={getServerNow()}
        showToast={showToast}
      />

      {/* Move Group Modal (Round 22 Item 4) */}
      <MoveGroupModal
        isOpen={Boolean(moveGroupTarget)}
        onClose={() => setMoveGroupTarget(null)}
        booking={moveGroupTarget}
        layout={layout}
        seatStates={seatStatesMap}
        onSuccess={() => {
          refresh();
        }}
        showToast={showToast}
      />

      {/* Board Swap Sheet */}
      <ConfirmPanel
        isOpen={Boolean(undoLeaveTarget)}
        onClose={() => { if (!undoLeaveLoading) setUndoLeaveTarget(null); }}
        title="取消全組離場"
        message="把這組放回計時中？離場這段時間會照算。"
        loading={undoLeaveLoading}
        onConfirm={async () => {
          if (!undoLeaveTarget) return;
          try {
            setUndoLeaveLoading(true);
            await api.post(`/floor/${undoLeaveTarget.booking_ref}/timer`, { action: 'undo_leave_all' });
            setUndoLeaveTarget(null);
            await refresh();
            showToast('已取消全組離場');
          } catch (err) {
            showToast(err.response?.data?.error || '取消全組離場失敗');
          } finally {
            setUndoLeaveLoading(false);
          }
        }}
      />
      {boardSwapTarget && (() => {
        const b = boardSwapTarget.booking;
        const activePersons = (b.persons || []).filter(p => p.status !== 'removed');
        const currentBoard = boardSwapTarget.board
          || (b.boards || []).find(bd => bd.person_no != null
            ? Number(bd.person_no) === Number(boardSwapTarget.personNo)
            : (activePersons.length <= 1));
        if (!currentBoard) return null;
        const lastSeg = currentBoard?.segments ? currentBoard.segments[currentBoard.segments.length - 1] : null;
        const currentEqId = lastSeg?.equipment_id;
        const currentEqName = lastSeg?.name || '智能板';

        const segStartMs = lastSeg?.start_at
          ? new Date(lastSeg.start_at).getTime()
          : (b.start_at ? new Date(b.start_at).getTime() : Date.now());
        const nowMs = getServerNow().getTime();
        const usedMins = Math.max(0, Math.floor((nowMs - segStartMs) / 60000));
        const usedText = `${Math.floor(usedMins / 60)} 小時 ${usedMins % 60} 分`;

        const swapGrace = floorData?.board_swap_grace_minutes ?? 10;
        const { options: boundaryOptions, suggested: suggestedBoundary } = swapBoundaryOptions(segStartMs, nowMs, { grace: swapGrace });
        const activeBoundary = selectedBoundary !== null ? selectedBoundary : suggestedBoundary;

        const handleConfirmSwap = async () => {
          if (!selectedSwapSize) return;
          try {
            setSwapSubmitting(true);
            setSwapError(null);
            const unitGroup = currentBoard?.unit_group;
            if (!unitGroup) throw new Error('找不到此板子代號');

            if (selectedSwapSize === 'return') {
              await api.post(`/floor/${b.booking_ref}/boards/${unitGroup}/return`, {
                at: new Date(activeBoundary).toISOString()
              });
              showToast('歸還智能板成功');
            } else {
              await api.post(`/floor/${b.booking_ref}/boards/${unitGroup}/swap`, {
                to_equipment_id: selectedSwapSize,
                boundary_at: new Date(activeBoundary).toISOString()
              });
              showToast('換板成功');
            }
            setBoardSwapTarget(null);
            refresh();
          } catch (err) {
            console.error('swap board error:', err);
            setSwapError(err.response?.data?.error || err.response?.data?.message || err.message || '換板失敗');
          } finally {
            setSwapSubmitting(false);
          }
        };

        return (
          <ResponsivePanel
            isOpen={Boolean(boardSwapTarget)}
            onClose={() => setBoardSwapTarget(null)}
            title="換板"
            subtitle={`${boardSwapTarget.seatCode || '未排座'} 第 ${boardSwapTarget.personNo} 位 · 目前 ${currentEqName}，${formatTimeHHmm(segStartMs)} 起已用 ${usedText}`}
            footer={
              <div className="flex items-center justify-between">
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => setBoardSwapTarget(null)}
                  disabled={swapSubmitting}
                >
                  取消
                </Button>
                <Button
                  variant={selectedSwapSize === 'return' ? 'danger' : 'primary'}
                  size="md"
                  onClick={handleConfirmSwap}
                  disabled={floorOffline || !selectedSwapSize || swapSubmitting}
                  title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                >
                  {swapSubmitting ? '處理中...' : (selectedSwapSize === 'return' ? '確認歸還' : '確認換板')}
                </Button>
              </div>
            }
          >
            <div className="space-y-4 py-2">
              {swapError && (
                <div className="p-3 bg-red-50 text-red-700 text-xs rounded-xl flex items-center gap-2 border border-red-200">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{swapError}</span>
                </div>
              )}

              <div>
                <span className="text-[13px] font-bold text-sg-ink block mb-2">換成</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {boardUsage.map(item => {
                    const isCurrent = item.equipment_id === currentEqId;
                    const stockLeft = Math.max(0, item.total - item.in_use);
                    const isOutOfStock = stockLeft <= 0;
                    const isSelected = selectedSwapSize === item.equipment_id;

                    return (
                      <button
                        key={item.equipment_id}
                        type="button"
                        disabled={isCurrent || isOutOfStock}
                        onClick={() => setSelectedSwapSize(item.equipment_id)}
                        className={`p-3 rounded-2xl border text-left transition relative ${
                          isSelected
                            ? 'border-sg-brown bg-sg-paper/60 ring-2 ring-sg-brown'
                            : isCurrent || isOutOfStock
                            ? 'border-sg-line bg-gray-50 opacity-50 cursor-not-allowed'
                            : 'border-sg-line bg-white hover:border-sg-brown/50'
                        }`}
                      >
                        <div className="font-bold text-[14px] text-sg-ink">
                          {item.name} {item.status_note ? `(${item.status_note})` : ''}
                          {isCurrent && <span className="ml-1 text-[11px] text-sg-muted font-normal">(目前尺寸)</span>}
                        </div>
                        <div className="text-[12px] text-sg-muted mt-0.5">
                          NT${item.hourly_rate || 120} / 小時 · {isOutOfStock ? '剩 0 台' : `剩 ${stockLeft} 台`}
                        </div>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setSelectedSwapSize('return')}
                    className={`p-3 rounded-2xl border text-left transition relative ${
                      selectedSwapSize === 'return'
                        ? 'border-sg-danger bg-red-50 ring-2 ring-sg-danger'
                        : 'border-sg-line bg-white hover:border-sg-danger/50'
                    }`}
                  >
                    <div className="font-bold text-[14px] text-sg-danger">
                      不用了，歸還
                    </div>
                    <div className="text-[12px] text-sg-muted mt-0.5">
                      提前結束租借，庫存將自歸還時間點釋出
                    </div>
                  </button>
                </div>
              </div>

              <div>
                <span className="text-[13px] font-bold text-sg-ink block mb-1">換板時間</span>
                <div className="flex items-center gap-2 mb-1.5">
                  {boundaryOptions.map(opt => {
                    const isSelected = activeBoundary === opt;
                    const isSuggested = opt === suggestedBoundary;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setSelectedBoundary(opt)}
                        className={`px-3 py-1.5 rounded-xl text-[13px] font-bold border transition ${
                          isSelected
                            ? 'bg-sg-brown text-white border-sg-brown'
                            : 'bg-white text-sg-ink border-sg-line hover:border-sg-brown/40'
                        }`}
                      >
                        {formatTimeHHmm(opt)}
                        {isSuggested && <span className="ml-1 text-[10px] opacity-80">(建議)</span>}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-sg-muted">
                  {selectedSwapSize === 'return'
                    ? `現在 ${formatTimeHHmm(nowMs)}，以半小時取整（超過 ${swapGrace} 分鐘才算下一個半小時）：於 ${formatTimeHHmm(activeBoundary)} 歸還結算。`
                    : `現在 ${formatTimeHHmm(nowMs)}，以半小時取整（超過 ${swapGrace} 分鐘才算下一個半小時）：${formatTimeHHmm(activeBoundary)} 前算${currentEqName}，之後算新尺寸。`}
                </p>
              </div>

              {selectedSwapSize && (
                <div
                  data-testid="board-swap-preview"
                  className="p-3.5 rounded-2xl bg-sg-paper/40 border border-sg-line text-[12px] space-y-1.5"
                >
                  {boardPreview.loading ? (
                    <div className="text-sg-muted font-medium">計算帳單預覽中...</div>
                  ) : boardPreview.error ? (
                    <div className="text-red-700 font-medium">{boardPreview.error}</div>
                  ) : boardPreview.data ? (
                    <>
                      <div className="flex items-center justify-between text-[13px]">
                        <span className="font-bold text-sg-ink">這台板子</span>
                        <span className="font-num text-[15px] font-bold text-sg-ink" data-testid="board-swap-preview-amounts">
                          NT${boardPreview.data.board_amount_before} → NT${boardPreview.data.board_amount_after}
                        </span>
                      </div>
                      {boardPreview.data.board?.discount > 0 && (
                        <div className="flex justify-between text-sg-green font-medium">
                          <span>合計 {boardPreview.data.board.H} 小時買送折抵</span>
                          <span>−NT${boardPreview.data.board.discount}</span>
                        </div>
                      )}
                      <div className="pt-2 border-t border-sg-line flex justify-between items-center text-[13px]">
                        <span className="font-bold text-sg-ink">這位客人應收合計</span>
                        <span className="font-num text-[16px] font-bold text-sg-ink">
                          NT${boardPreview.data.person_total_after}
                        </span>
                      </div>
                    </>
                  ) : null}
                </div>
              )}
            </div>
          </ResponsivePanel>
        );
      })()}

      {/* Checkout Workbench */}
      {checkoutBookingRef && (
        <CheckoutWorkbench
          isOpen={Boolean(checkoutBookingRef)}
          onClose={() => setCheckoutBookingRef(null)}
          bookingRef={checkoutBookingRef}
          onSyncError={(msg) => showToast(msg || '結帳修改沒有存到，請重新打開確認')}
          onPaymentSuccess={(data) => {
            const bRef = data?.booking_ref || checkoutBookingRef;
            const statusCode = data?.status?.code || data?.status?.status || (typeof data?.status === 'string' ? data.status : 'paid');
            if (bRef) {
              setFloorData?.(prev => {
                if (!prev?.bookings) return prev;
                return {
                  ...prev,
                  bookings: prev.bookings.map(b =>
                    b.booking_ref === bRef
                      ? { ...b, billing: { ...(b.billing || {}), status: statusCode } }
                      : b
                  )
                };
              });
            }
            refresh();
          }}
        />
      )}

      {/* Reservation Details Modal */}
      {detailsBookingRef && (
        <ReservationDetailsModal
          bookingRef={detailsBookingRef}
          onClose={() => setDetailsBookingRef(null)}
          onUpdate={() => refresh()}
        />
      )}

      {/* Force Add Modal (現場加人) */}
      {showForceAdd && (
        <ForceAddModal
          isOpen={showForceAdd}
          onClose={() => {
            setShowForceAdd(false);
            setForceAddPreselectedSeats([]);
          }}
          selectedSessionId={forceAddInitialSessionId}
          preselectedSeats={forceAddPreselectedSeats}
          initialPax={forceAddPreselectedSeats.length > 0 ? forceAddPreselectedSeats.length : null}
          sessions={sessions}
          selectedDate={selectedDate}
          now={getServerNow()}
          onSuccess={(createdBooking, isWait) => {
            setShowForceAdd(false);
            setForceAddPreselectedSeats([]);
            refresh();
            if (createdBooking && createdBooking.is_auto_checked_in !== false && selectedDate === todayStr) {
              setCheckInTarget(createdBooking);
            } else if (isWait) {
              showToast('已放入等待區');
            } else if (selectedDate !== todayStr || createdBooking?.is_auto_checked_in === false) {
              showToast('已建立預約（尚未報到）');
            } else {
              showToast('現場加人成功');
            }
          }}
        />
      )}

      {/* Cancel Reservation Confirmation */}
      <ConfirmPanel
        isOpen={Boolean(cancelReservationTarget)}
        onClose={() => setCancelReservationTarget(null)}
        onConfirm={handleCancelReservation}
        disabled={floorOffline}
        title="取消預約"
        message={`確定要取消「${cancelReservationTarget?.name || '客人'}」的預約（${cancelReservationTarget?.booking_ref}）嗎？`}
      />

      {/* Mark No-Show Confirmation (Round 42 Item 1) */}
      <ConfirmPanel
        isOpen={Boolean(markNoShowTarget)}
        onClose={() => setMarkNoShowTarget(null)}
        onConfirm={confirmMarkNoShow}
        disabled={floorOffline}
        title={`標記${markNoShowTarget?.name || '客人'}未到？`}
        message={`${
          markNoShowTarget?.start_at
            ? `${formatTimeHHmm(markNoShowTarget.start_at)} · `
            : (markNoShowTarget?.start_time ? `${String(markNoShowTarget.start_time).slice(0, 5)} · ` : '')
        }${markNoShowTarget?.pax || 0} 位。標記後可以在下方『未到』區塊改回來。`}
        confirmText="標記未到"
        cancelText="先不要"
        danger
        loading={markNoShowLoading}
      />

      {/* ExtendTime Modal */}
      {extendReservation && (
        <ExtendTimeModal
          isOpen={Boolean(extendReservation)}
          onClose={() => setExtendReservation(null)}
          reservation={extendReservation}
          onSuccess={() => {
            setExtendReservation(null);
            refresh();
            showToast('加時成功');
          }}
        />
      )}

      {/* Add Person Modal (Section 5.2.2) */}
      <ResponsivePanel
        isOpen={Boolean(showAddPersonModalTarget)}
        onClose={() => {
          setShowAddPersonModalTarget(null);
          setSelectedAddPersonSeat(null);
        }}
        title="現場加人"
        subtitle={`${showAddPersonModalTarget?.name} · 目前 ${showAddPersonModalTarget?.pax} 位`}
        footer={
          <div className="flex items-center justify-between">
            <Button
              variant="secondary"
              size="md"
              onClick={() => {
                setShowAddPersonModalTarget(null);
                setSelectedAddPersonSeat(null);
              }}
            >
              取消
            </Button>
            <Button
              variant="primary"
              size="md"
              data-testid="confirm-add-person-btn"
              disabled={floorOffline || !selectedAddPersonSeat || addPersonSubmitting}
              title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
              onClick={() => handleAddPersonSubmit(false)}
            >
              {addPersonSubmitting ? '處理中...' : '確認入座並計時'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4 py-2">
          <p className="text-[12px] text-sg-muted">
            請為新加入的顧客選擇入座空位（只能選空位）：
          </p>

          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
            {activeSeats.map(s => {
              const isOccupied = isSeatOccupied(seatStatesMap[s.code]);
              const isAssigned = (showAddPersonModalTarget?.assigned_seats || []).includes(s.code);
              const isUnavailable = isOccupied || isAssigned;
              const isSelected = selectedAddPersonSeat === s.code;

              return (
                <button
                  key={s.code}
                  type="button"
                  data-testid={`seat-select-${s.code}`}
                  disabled={isUnavailable}
                  onClick={() => setSelectedAddPersonSeat(s.code)}
                  className={`p-2.5 rounded-xl border text-center transition ${
                    isUnavailable
                      ? 'bg-gray-100 text-gray-400 border-sg-line cursor-not-allowed opacity-50'
                      : isSelected
                      ? 'bg-sg-selected border-sg-brown text-sg-brown ring-2 ring-sg-brown'
                      : 'bg-white text-sg-ink border-sg-line hover:border-sg-brown cursor-pointer'
                  }`}
                >
                  <span className="block text-[13px] font-bold font-num">{s.code}</span>
                  <span className="block text-[10px] opacity-80">
                    {isUnavailable ? '已佔用' : isSelected ? '已選取' : '空位'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </ResponsivePanel>

      {/* Over Capacity Confirm Modal */}
      <ConfirmPanel
        isOpen={Boolean(overCapacityTarget)}
        onClose={() => setOverCapacityTarget(null)}
        onConfirm={() => handleAddPersonSubmit(true)}
        title="人數已達上限"
        message="該時段預約人數已達上限，是否仍然加入？"
        confirmText="仍然加入"
      />

      {/* Add Board Modal (Section 5.2.4) */}
      {(() => {
        const modalBookingSlots = getBookingHourSlots(addBoardModalTarget?.booking);
        const selectedAddBoardEq = boardUsage.find(b => b.equipment_id === selectedAddBoardEqId);
        const isSelectedOutOfStock = !selectedAddBoardEq || (selectedAddBoardEq.total - selectedAddBoardEq.in_use) <= 0;
        const allBoardsOutOfStock = boardUsage.length > 0 && boardUsage.every(b => (b.total - b.in_use) <= 0);

        const addBoardHours = (() => {
          if (!addBoardFromTime || !addBoardToTime) return 0;
          const fParts = addBoardFromTime.split(':').map(Number);
          const tParts = addBoardToTime.split(':').map(Number);
          let diffMins = (tParts[0] * 60 + (tParts[1] || 0)) - (fParts[0] * 60 + (fParts[1] || 0));
          if (diffMins <= 0 && tParts[0] < fParts[0]) diffMins += 24 * 60;
          return Math.max(0, Math.ceil(diffMins / 60));
        })();
        const addBoardTotalPrice = addBoardHours * (selectedAddBoardEq?.hourly_rate || 0);

        return (
          <ResponsivePanel
            isOpen={Boolean(addBoardModalTarget)}
            onClose={() => setAddBoardModalTarget(null)}
            title="加租智能板"
            subtitle={`${addBoardModalTarget?.booking?.name || ''} · 第 ${addBoardModalTarget?.personNo} 位`}
            footer={
              <div className="flex items-center justify-between w-full">
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => setAddBoardModalTarget(null)}
                  disabled={addBoardSubmitting}
                >
                  取消
                </Button>
                <Button
                  variant="primary"
                  size="md"
                  data-testid="confirm-add-board-btn"
                  disabled={floorOffline || !selectedAddBoardEqId || isSelectedOutOfStock || allBoardsOutOfStock || addBoardSubmitting || addBoardHours <= 0}
                  title={floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                  onClick={handleAddBoardSubmit}
                >
                  {addBoardSubmitting ? '處理中...' : '確認加租'}
                </Button>
              </div>
            }
          >
            <div className="space-y-4 py-2">
              {Boolean(
                addBoardModalTarget?.booking?.is_paid
                || addBoardModalTarget?.booking?.billing?.status === 'paid'
                || addBoardModalTarget?.booking?.billing_status === 'paid'
                || addBoardModalTarget?.person?.paid
              ) && (
                <div
                  data-testid="add-board-after-payment-notice"
                  className="p-3 bg-amber-50 text-amber-900 text-xs font-bold rounded-xl border border-amber-200"
                >
                  第 {addBoardModalTarget?.personNo} 位已結帳，這台智能板的費用會在歸還時算出，列為待補收
                </div>
              )}

              {addBoardError && (
                <div className="p-3 bg-red-50 text-red-700 text-xs rounded-xl flex items-center gap-2 border border-red-200">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{addBoardError}</span>
                </div>
              )}

              {allBoardsOutOfStock && (
                <div className="p-3 bg-red-50 text-red-700 text-xs rounded-xl flex items-center gap-2 border border-red-200">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>目前所有尺寸智能板皆無庫存，無法加租</span>
                </div>
              )}

              <div>
                <span className="text-[13px] font-bold text-sg-ink block mb-2">選擇尺寸</span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {boardUsage.map(item => {
                    const stockLeft = Math.max(0, item.total - item.in_use);
                    const isOutOfStock = stockLeft <= 0;
                    const isSelected = selectedAddBoardEqId === item.equipment_id;

                    return (
                      <button
                        key={item.equipment_id}
                        type="button"
                        data-testid={`board-choice-${item.equipment_id}`}
                        disabled={isOutOfStock}
                        onClick={() => setSelectedAddBoardEqId(item.equipment_id)}
                        className={`p-3 rounded-2xl border text-left transition flex flex-col justify-between ${
                          isOutOfStock
                            ? 'bg-gray-100 border-sg-line opacity-50 cursor-not-allowed'
                            : isSelected
                            ? 'bg-sg-selected border-sg-brown shadow-xs'
                            : 'bg-white border-sg-line hover:border-sg-brown cursor-pointer'
                        }`}
                      >
                        <div>
                          <div className="font-bold text-[13px] text-sg-ink">{item.name}</div>
                          <div className="text-[11px] text-sg-muted mt-0.5">
                            NT${item.hourly_rate ?? 0} / 時
                          </div>
                        </div>
                        <div className="mt-2 text-[11px] font-bold">
                          {isOutOfStock ? (
                            <span className="text-sg-danger">已無庫存</span>
                          ) : (
                            <span className="text-sg-sage font-num">剩餘 {stockLeft} 台</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
                {boardUsage.length === 0 && (
                  <div className="p-3 bg-amber-50 text-amber-800 text-xs rounded-xl border border-amber-200">
                    暫無可用的智能板配置
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-[12px] font-bold text-sg-ink block mb-1">開始時間</label>
                  <div className="flex flex-wrap gap-1.5 mb-1.5" data-testid="add-board-from-chips">
                    {(modalBookingSlots.length > 1 ? modalBookingSlots.slice(0, -1) : (addBoardFromTime ? [addBoardFromTime] : [])).map(slot => (
                      <button
                        key={slot}
                        type="button"
                        data-testid={`from-chip-${slot}`}
                        onClick={() => {
                          setAddBoardFromTime(slot);
                          if (addBoardToTime <= slot) {
                            const later = modalBookingSlots.filter(s => s > slot);
                            setAddBoardToTime(later[later.length - 1] || later[0] || slot);
                          }
                        }}
                        className={`px-2.5 py-1 rounded-xl border text-[11px] font-num font-bold transition cursor-pointer ${
                          addBoardFromTime === slot
                            ? 'bg-sg-brown text-white border-sg-brown shadow-xs'
                            : 'bg-white border-sg-line text-sg-ink hover:border-sg-brown'
                        }`}
                      >
                        {slot}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    data-testid="add-board-from-time"
                    value={addBoardFromTime}
                    onChange={(e) => setAddBoardFromTime(e.target.value)}
                    placeholder="19:00"
                    className="w-full px-3 py-1.5 rounded-xl border border-sg-line font-num text-[13px] bg-sg-paper/30 focus:outline-none focus:border-sg-brown"
                  />
                </div>
                <div>
                  <label className="text-[12px] font-bold text-sg-ink block mb-1">結束時間</label>
                  <div className="flex flex-wrap gap-1.5 mb-1.5" data-testid="add-board-to-chips">
                    {(modalBookingSlots.length > 1 ? modalBookingSlots.filter(s => s > addBoardFromTime) : (addBoardToTime ? [addBoardToTime] : [])).map(slot => (
                      <button
                        key={slot}
                        type="button"
                        data-testid={`to-chip-${slot}`}
                        onClick={() => setAddBoardToTime(slot)}
                        className={`px-2.5 py-1 rounded-xl border text-[11px] font-num font-bold transition cursor-pointer ${
                          addBoardToTime === slot
                            ? 'bg-sg-brown text-white border-sg-brown shadow-xs'
                            : 'bg-white border-sg-line text-sg-ink hover:border-sg-brown'
                        }`}
                      >
                        {slot}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    data-testid="add-board-to-time"
                    value={addBoardToTime}
                    onChange={(e) => setAddBoardToTime(e.target.value)}
                    placeholder="21:00"
                    className="w-full px-3 py-1.5 rounded-xl border border-sg-line font-num text-[13px] bg-sg-paper/30 focus:outline-none focus:border-sg-brown"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-sg-paper border border-sg-line/60 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-bold text-sg-ink">預估費用</span>
                  <span className="text-[14px] font-bold text-sg-brown font-num">
                    {addBoardHours > 0 ? `${addBoardHours} 小時 · NT$${addBoardTotalPrice}` : '0 小時 · NT$0'}
                  </span>
                </div>
                {floorData?.equipment_discount?.enabled && (
                  <div className="text-[11px] text-sg-muted" data-testid="add-board-discount-hint">
                    結帳時會自動套用買 {floorData.equipment_discount.buy_hours} 送 {floorData.equipment_discount.free_hours} 優惠
                    {floorData.equipment_discount.tier2_enabled ? `（或買 ${floorData.equipment_discount.tier2_buy_hours} 送 ${floorData.equipment_discount.tier2_free_hours}）` : ''}
                  </div>
                )}
              </div>
            </div>
          </ResponsivePanel>
        );
      })()}

      {/* LINE message modal */}
      {lineMsgReservation && (
        <SendLineMessageModal
          isOpen={Boolean(lineMsgReservation)}
          onClose={() => setLineMsgReservation(null)}
          reservation={lineMsgReservation}
          onSuccess={() => {
            setLineMsgReservation(null);
            showToast('LINE 訊息發送成功');
          }}
        />
      )}

      {/* Store Display Message Push Modal (Round 29 Item 3) */}
      <ResponsivePanel
        isOpen={showDisplayMsgModal}
        onClose={() => setShowDisplayMsgModal(false)}
        title="推一則訊息到店內顯示屏"
        subtitle="顯示在畫面上方，最多 40 字（結帳畫面時不會蓋住）"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button variant="secondary" size="md" onClick={() => setShowDisplayMsgModal(false)}>
              取消
            </Button>
            <Button
              variant="primary"
              size="md"
              data-testid="display-msg-submit-btn"
              disabled={displayMsgSending}
              onClick={handlePushDisplayMessage}
            >
              {displayMsgSending ? '推送中...' : '推到顯示屏'}
            </Button>
          </div>
        }
      >
        <form onSubmit={handlePushDisplayMessage} className="space-y-3 py-2">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[12px] font-bold text-sg-ink">通知內容</label>
              <span className="text-[11px] font-num text-sg-muted">
                {displayMsgText.replace(/[\r\n]+/g, ' ').trim().length}/40
              </span>
            </div>
            <input
              type="text"
              data-testid="display-msg-input"
              maxLength={40}
              value={displayMsgText}
              onChange={(e) => setDisplayMsgText(e.target.value)}
              placeholder="例如：A3 桌的客人，請到櫃檯一下"
              className="w-full px-3 py-2 rounded-xl border border-sg-line text-[14px] focus:outline-none focus:border-sg-brown"
            />
          </div>
          {displayMsgError && (
            <div className="p-2.5 rounded-xl bg-sg-danger-soft text-sg-danger text-[12px] font-bold">
              {displayMsgError}
            </div>
          )}
        </form>
      </ResponsivePanel>

      {/* Kiosk Quick Tool Panel (Round 42 Item 5) */}
      <KioskQuickPanel
        isOpen={kioskQuickOpen}
        onClose={() => {
          setKioskQuickOpen(false);
          setKioskQuickInitialBooking(null);
        }}
        bookings={bookings}
        initialBooking={kioskQuickInitialBooking}
      />
    </div>
    </FloorOfflineContext.Provider>
  );
}
