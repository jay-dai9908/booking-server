import { useState, useEffect, useRef } from 'react';
import type { FormEvent } from 'react';
import {
  addFloorBoardRental,
  addFloorPerson,
  clearDisplayMessage,
  controlFloorTimer,
  moveFloorSeat,
  pauseFloorBoard,
  previewFloorBoardChange,
  pushDisplayMessage,
  removeFloorPerson,
  resumeFloorBoard,
  returnFloorBoard,
  seatFloorPerson,
  swapFloorBoard
} from '../../../api/floor';
import { cancelAdminReservation, updateReservationAttendance } from '../../../api/reservations';
import { formatTimeHHmm, swapBoundaryOptions } from '@shared/time.js';
import type {
  FloorBoardUnit,
  FloorBoardUsage,
  FloorBookingPerson,
  FloorLiveBooking,
  FloorLiveResponse,
  TimerAction
} from '@shared/types/floor.js';
import type {
  ActiveDisplayMsgState,
  AddBoardModalTargetState,
  BoardPreviewState,
  BoardSwapTargetState,
  OverCapacityTargetState
} from './seatingTypes';
import { getApiErrorData, getApiErrorMessage, getApiErrorStatus, getBookingHourSlots } from './seatingTypes';

interface UseSeatingActionsArgs {
  floorData: FloorLiveResponse | null;
  bookings: FloorLiveBooking[];
  boardUsage: FloorBoardUsage[];
  refresh: () => Promise<void>;
  getServerNow: () => Date;
  showToast: (msg: string) => void;
  timerTarget: FloorLiveBooking | null;
  setSeatActionTarget: (v: null) => void;
  setMoveSeatModalTarget: (v: null) => void;
  setCheckInTarget: (b: FloorLiveBooking) => void;
}

export function useSeatingActions(args: UseSeatingActionsArgs) {
  const [activeDisplayMsg, setActiveDisplayMsg] = useState<ActiveDisplayMsgState | null>(null);
  const [showDisplayMsgModal, setShowDisplayMsgModal] = useState(false);
  const [displayMsgText, setDisplayMsgText] = useState('');
  const [displayMsgError, setDisplayMsgError] = useState('');
  const [displayMsgSending, setDisplayMsgSending] = useState(false);

  const [cancelReservationTarget, setCancelReservationTarget] = useState<FloorLiveBooking | null>(null);
  const [showAllLeaveConfirm, setShowAllLeaveConfirm] = useState(false);
  const [swapConfirmTarget, setSwapConfirmTarget] = useState<{ bookingRef: string; fromSeat: string | null; toSeat: string; occupantName: string } | null>(null);
  const [pausePersonTarget, setPausePersonTarget] = useState<FloorBookingPerson | null>(null);
  const [pauseReason, setPauseReason] = useState('外出用餐');
  const [markNoShowTarget, setMarkNoShowTarget] = useState<FloorLiveBooking | null>(null);
  const [markNoShowLoading, setMarkNoShowLoading] = useState(false);
  const [revertingNoShowRef, setRevertingNoShowRef] = useState<string | null>(null);
  const [undoLeaveTarget, setUndoLeaveTarget] = useState<FloorLiveBooking | null>(null);
  const [undoLeaveLoading, setUndoLeaveLoading] = useState(false);

  const [boardSwapTarget, setBoardSwapTarget] = useState<BoardSwapTargetState | null>(null);
  const [selectedSwapSize, setSelectedSwapSize] = useState<string | null>(null);
  const [selectedBoundary, setSelectedBoundary] = useState<number | null>(null);
  const [swapSubmitting, setSwapSubmitting] = useState(false);
  const [swapError, setSwapError] = useState<string | null>(null);
  const [boardPreview, setBoardPreview] = useState<BoardPreviewState>({ loading: false, data: null, error: null });
  const previewSeqRef = useRef(0);
  const getServerNowRef = useRef(args.getServerNow);
  getServerNowRef.current = args.getServerNow;
  const boardSwapGraceMinutes = args.floorData?.board_swap_grace_minutes ?? 10;

  const [showAddPersonModalTarget, setShowAddPersonModalTarget] = useState<FloorLiveBooking | null>(null);
  const [selectedAddPersonSeat, setSelectedAddPersonSeat] = useState<string | null>(null);
  const [addPersonSubmitting, setAddPersonSubmitting] = useState(false);
  const [overCapacityTarget, setOverCapacityTarget] = useState<OverCapacityTargetState | null>(null);

  const [addBoardModalTarget, setAddBoardModalTarget] = useState<AddBoardModalTargetState | null>(null);
  const [selectedAddBoardEqId, setSelectedAddBoardEqId] = useState('medium');
  const [addBoardFromTime, setAddBoardFromTime] = useState('');
  const [addBoardToTime, setAddBoardToTime] = useState('');
  const [addBoardSubmitting, setAddBoardSubmitting] = useState(false);
  const [addBoardError, setAddBoardError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeDisplayMsg?.expires_at) return undefined;
    const expMs = new Date(activeDisplayMsg.expires_at).getTime();
    if (!Number.isFinite(expMs)) return undefined;
    const delay = expMs - Date.now();
    if (delay <= 0) { setActiveDisplayMsg(null); return undefined; }
    const id = setTimeout(() => setActiveDisplayMsg(null), delay);
    return () => clearTimeout(id);
  }, [activeDisplayMsg]);

  useEffect(() => {
    if (!boardSwapTarget || !selectedSwapSize) {
      setBoardPreview({ loading: false, data: null, error: null });
      return undefined;
    }
    const b = boardSwapTarget.booking;
    const currentBoard = boardSwapTarget.board || (b.boards || []).find((bd) =>
      bd.person_no != null ? Number(bd.person_no) === Number(boardSwapTarget.personNo) : (b.persons || []).filter((p) => p.status !== 'removed').length <= 1
    );
    const unitGroup = currentBoard?.unit_group;
    if (!b?.booking_ref || !unitGroup) {
      setBoardPreview({ loading: false, data: null, error: null });
      return undefined;
    }
    const lastSeg = currentBoard.segments?.[currentBoard.segments.length - 1] || null;
    const segStartMs = lastSeg?.start_at ? new Date(lastSeg.start_at).getTime() : (b.start_at ? new Date(b.start_at).getTime() : Date.now());
    const { suggested } = swapBoundaryOptions(segStartMs, getServerNowRef.current().getTime(), { grace: boardSwapGraceMinutes });
    const atIso = new Date(selectedBoundary !== null ? selectedBoundary : suggested).toISOString();

    const seq = ++previewSeqRef.current;
    setBoardPreview((prev) => ({ ...prev, loading: true, error: null }));
    const timer = setTimeout(async () => {
      try {
        const resData = await previewFloorBoardChange(b.booking_ref, unitGroup, {
          action: selectedSwapSize === 'return' ? 'return' : 'swap',
          to_equipment_id: selectedSwapSize === 'return' ? undefined : selectedSwapSize,
          at: atIso
        });
        if (previewSeqRef.current !== seq) return;
        setBoardPreview({ loading: false, data: resData as BoardPreviewState['data'], error: null });
      } catch (err) {
        if (previewSeqRef.current !== seq) return;
        setBoardPreview({ loading: false, data: null, error: getApiErrorMessage(err, '預覽金額失敗') });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [boardSwapTarget, selectedSwapSize, selectedBoundary, boardSwapGraceMinutes]);

  const handlePushDisplayMessage = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = displayMsgText.replace(/[\r\n]+/g, ' ').trim();
    if (!cleaned) { setDisplayMsgError('請輸入要顯示的訊息'); return; }
    if (cleaned.length > 40) { setDisplayMsgError('訊息最多 40 個字'); return; }
    setDisplayMsgSending(true);
    setDisplayMsgError('');
    try {
      const resData = await pushDisplayMessage({ text: cleaned });
      setActiveDisplayMsg((resData?.message as ActiveDisplayMsgState | undefined) || { text: cleaned, expires_at: new Date(Date.now() + 3 * 60000).toISOString() });
      setShowDisplayMsgModal(false);
      setDisplayMsgText('');
      args.showToast('已推送訊息到店內顯示屏');
    } catch (err) {
      setDisplayMsgError(getApiErrorMessage(err, '推送訊息失敗'));
    } finally { setDisplayMsgSending(false); }
  };

  const handleClearDisplayMessage = async () => {
    try {
      await clearDisplayMessage();
      setActiveDisplayMsg(null);
      args.showToast('已收回顯示屏訊息');
    } catch (err) { args.showToast(getApiErrorMessage(err, '收回訊息失敗')); }
  };

  const handleCancelReservation = async () => {
    if (!cancelReservationTarget) return;
    try {
      await cancelAdminReservation(cancelReservationTarget.booking_ref, {});
      args.showToast('已取消預約');
      setCancelReservationTarget(null);
      args.refresh();
    } catch (err) { console.error('Failed to cancel reservation', err); args.showToast(getApiErrorMessage(err, '取消預約失敗')); }
  };

  const handleAddPersonSubmit = async (force = false) => {
    const target = showAddPersonModalTarget || (overCapacityTarget ? args.timerTarget : null);
    const seatCode = selectedAddPersonSeat || overCapacityTarget?.seatCode;
    if (!target) return;
    setAddPersonSubmitting(true);
    try {
      await addFloorPerson(target.booking_ref, { seat_code: seatCode, force });
      setShowAddPersonModalTarget(null); setSelectedAddPersonSeat(null); setOverCapacityTarget(null);
      await args.refresh();
      args.showToast('現場加人成功，已開始計時');
    } catch (err) {
      if (getApiErrorStatus(err) === 409 && getApiErrorData(err).code === 'OVER_CAPACITY') {
        setOverCapacityTarget({ bookingRef: target.booking_ref, seatCode: seatCode ?? null });
      } else { args.showToast(getApiErrorMessage(err, '加人失敗')); }
    } finally { setAddPersonSubmitting(false); }
  };

  const handleAddBoardSubmit = async () => {
    if (!selectedAddBoardEqId || !addBoardModalTarget) { setAddBoardError('請選擇智能板尺寸'); return; }
    setAddBoardSubmitting(true); setAddBoardError(null);
    try {
      await addFloorBoardRental(addBoardModalTarget.booking.booking_ref, {
        person_no: addBoardModalTarget.personNo, equipment_id: selectedAddBoardEqId, from_at: addBoardFromTime, to_at: addBoardToTime
      });
      setAddBoardModalTarget(null);
      await args.refresh();
      args.showToast('加租智能板成功');
    } catch (err) { setAddBoardError(getApiErrorMessage(err, '加租智能板失敗')); }
    finally { setAddBoardSubmitting(false); }
  };

  const openSwapBoardModal = ({ booking, board = null, personNo = 1, seatCode = null }: { booking: FloorLiveBooking; board?: FloorBoardUnit | null; personNo?: number; seatCode?: string | null }) => {
    if (!booking) return;
    const activePersons = (booking.persons || []).filter((p) => p.status !== 'removed');
    const isUnreturned = (bd: FloorBoardUnit) => (bd?.segments || []).some((s) => !s.end_at && s.ended_reason !== 'person_removed');
    const resolvedBoard = (board && isUnreturned(board)) ? board : (booking.boards || []).find((bd) =>
      (bd.person_no != null ? Number(bd.person_no) === Number(personNo) : activePersons.length <= 1) && isUnreturned(bd)
    ) || null;
    if (!resolvedBoard) { args.showToast(`第 ${personNo} 位沒有租智能板`); return; }
    const personObj = (booking.persons || []).find((p) => Number(p.person_no) === Number(personNo));
    setBoardSwapTarget({ booking, board: resolvedBoard, personNo, seatCode: seatCode || personObj?.seat_code || '未排座' });
    setSelectedSwapSize(null); setSelectedBoundary(null); setSwapError(null);
  };

  const openAddBoardModal = (booking: FloorLiveBooking, personNo = 1, person: FloorBookingPerson | null = null) => {
    if (!booking) return;
    const bookingSlots = getBookingHourSlots(booking);
    const serverNow = args.getServerNow();
    const serverNowMs = serverNow.getTime();
    const startMs = booking.start_at ? new Date(booking.start_at).getTime() : Date.now();
    const bookedEndMs = booking.end_at ? new Date(booking.end_at).getTime() : (startMs + 2 * 3600000);
    const startSlot = bookingSlots[0] || formatTimeHHmm(startMs);
    const endSlot = bookingSlots[bookingSlots.length - 1] || formatTimeHHmm(bookedEndMs);
    let defaultFrom = serverNowMs < startMs ? formatTimeHHmm(startMs) : formatTimeHHmm(serverNow);
    if (serverNowMs >= bookedEndMs && startSlot) defaultFrom = startSlot;
    let defaultTo = endSlot;
    if (defaultTo <= defaultFrom) {
      const laterSlots = bookingSlots.filter((s) => s > defaultFrom);
      defaultTo = laterSlots[laterSlots.length - 1] || laterSlots[0] || endSlot;
    }
    const firstAvailableEq = (args.boardUsage || []).find((b) => (b.total - b.in_use) > 0);
    setSelectedAddBoardEqId(firstAvailableEq ? firstAvailableEq.equipment_id : (args.boardUsage?.[0]?.equipment_id || ''));
    setAddBoardFromTime(defaultFrom); setAddBoardToTime(defaultTo); setAddBoardError(null);
    setAddBoardModalTarget({ booking, person: person || (booking.persons || []).find((p) => Number(p.person_no) === Number(personNo)) || null, personNo: Number(personNo) || 1 });
  };

  const handleTimerAction = async (bookingRef: string, personNos: number[] | 'all', action: string, reason: string | null = null) => {
    try {
      const resData = await controlFloorTimer(bookingRef, {
        action: action as TimerAction,
        person_nos: personNos === 'all' ? 'all' : (Array.isArray(personNos) ? personNos : [Number(personNos)]),
        reason: reason ?? undefined
      });
      await args.refresh();
      setPausePersonTarget(null);
      const warns = resData?.warnings as Array<{ message?: string } | string> | undefined;
      const firstWarn = warns?.[0];
      args.showToast(typeof firstWarn === 'object' && firstWarn?.message ? firstWarn.message : '計時更新成功');
    } catch (err) { args.showToast(getApiErrorMessage(err, '計時操作失敗')); }
  };

  const handleBoardPauseToggle = async (bookingRef: string, unitGroup: string, isCurrentlyPaused: boolean) => {
    try {
      if (isCurrentlyPaused) await resumeFloorBoard(bookingRef, unitGroup);
      else await pauseFloorBoard(bookingRef, unitGroup);
      await args.refresh();
      args.showToast(isCurrentlyPaused ? '已繼續使用智能板' : '智能板已單獨暫停');
    } catch (err) { args.showToast(getApiErrorMessage(err, '操作智能板失敗')); }
  };

  const handleBoardReturn = ({ booking, board, personNo, seatCode }: { booking: FloorLiveBooking; board: FloorBoardUnit; personNo: number; seatCode: string | null }) => {
    args.setSeatActionTarget(null);
    setBoardSwapTarget({ booking, board, personNo, seatCode });
    setSelectedSwapSize('return'); setSelectedBoundary(null); setSwapError(null);
  };

  const handleConfirmSwap = async (unitGroup: string, activeBoundary: number) => {
    if (!selectedSwapSize || !boardSwapTarget) return;
    try {
      setSwapSubmitting(true); setSwapError(null);
      const b = boardSwapTarget.booking;
      if (selectedSwapSize === 'return') {
        await returnFloorBoard(b.booking_ref, unitGroup, { at: new Date(activeBoundary).toISOString() });
        args.showToast('歸還智能板成功');
      } else {
        await swapFloorBoard(b.booking_ref, unitGroup, { to_equipment_id: selectedSwapSize, boundary_at: new Date(activeBoundary).toISOString() });
        args.showToast('換板成功');
      }
      setBoardSwapTarget(null);
      args.refresh();
    } catch (err) { console.error('swap board error:', err); setSwapError(getApiErrorMessage(err, '換板失敗')); }
    finally { setSwapSubmitting(false); }
  };

  const handleRemovePerson = async (bookingRef: string, personNo: number) => {
    try {
      const resData = await removeFloorPerson(bookingRef, personNo);
      await args.refresh();
      args.setSeatActionTarget(null);
      const warns = resData?.warnings as Array<{ message?: string } | string> | undefined;
      const firstWarn = warns?.[0];
      args.showToast(typeof firstWarn === 'object' && firstWarn?.message ? firstWarn.message : `已移除第 ${personNo} 位`);
    } catch (err) { args.showToast(getApiErrorMessage(err, '移除失敗')); }
  };

  const handleMoveSeat = async (bookingRef: string, fromSeat: string | null, toSeat: string, mode: 'move' | 'swap' = 'move') => {
    try {
      const resData = await moveFloorSeat(bookingRef, { from_seat: fromSeat || '', to_seat: toSeat, mode });
      args.refresh();
      args.setSeatActionTarget(null); args.setMoveSeatModalTarget(null); setSwapConfirmTarget(null);
      const warns = resData?.warnings as Array<{ message?: string } | string> | undefined;
      const firstWarn = warns?.[0];
      args.showToast(typeof firstWarn === 'object' && firstWarn?.message ? firstWarn.message : `已換至座位 ${toSeat}`);
    } catch (err) { args.showToast(getApiErrorMessage(err, '換座位失敗')); }
  };

  const handleSeatPerson = async (bookingRef: string, personNo: number, seatCode: string) => {
    try {
      const resData = await seatFloorPerson(bookingRef, personNo, { seat_code: seatCode, start_timer: true });
      args.refresh();
      args.setSeatActionTarget(null); args.setMoveSeatModalTarget(null);
      const warns = resData?.warnings as Array<{ message?: string } | string> | undefined;
      const firstWarn = warns?.[0];
      args.showToast(typeof firstWarn === 'object' && firstWarn?.message ? firstWarn.message : `已為第 ${personNo} 位帶位至 ${seatCode}`);
    } catch (err) { args.showToast(getApiErrorMessage(err, '帶位失敗')); }
  };

  const handleMarkNoShow = (targetOrRef: string | FloorLiveBooking) => {
    const target = typeof targetOrRef === 'string'
      ? args.bookings.find((b) => b.booking_ref === targetOrRef) || ({ booking_ref: targetOrRef } as FloorLiveBooking)
      : targetOrRef;
    if (target?.booking_ref) setMarkNoShowTarget(target);
  };

  const confirmMarkNoShow = async () => {
    if (!markNoShowTarget?.booking_ref) return;
    setMarkNoShowLoading(true);
    try {
      await updateReservationAttendance(markNoShowTarget.booking_ref, { attendance: 'no_show' });
      args.showToast('已標記為未到');
      setMarkNoShowTarget(null);
      args.refresh();
    } catch (err) { args.showToast(getApiErrorMessage(err, '標記未到失敗')); }
    finally { setMarkNoShowLoading(false); }
  };

  const handleRevertNoShow = async (booking: FloorLiveBooking) => {
    if (!booking?.booking_ref) return;
    setRevertingNoShowRef(booking.booking_ref);
    try {
      await updateReservationAttendance(booking.booking_ref, { attendance: null });
      await args.refresh();
      args.setCheckInTarget({ ...booking, attendance: null });
    } catch (err) { args.showToast(getApiErrorMessage(err, '還原未到失敗')); }
    finally { setRevertingNoShowRef(null); }
  };

  const handleUndoLeaveConfirm = async () => {
    if (!undoLeaveTarget) return;
    try {
      setUndoLeaveLoading(true);
      await controlFloorTimer(undoLeaveTarget.booking_ref, { action: 'undo_leave_all' });
      setUndoLeaveTarget(null);
      await args.refresh();
      args.showToast('已取消全組離場');
    } catch (err) { args.showToast(getApiErrorMessage(err, '取消全組離場失敗')); }
    finally { setUndoLeaveLoading(false); }
  };

  return {
    activeDisplayMsg, showDisplayMsgModal, setShowDisplayMsgModal, displayMsgText, setDisplayMsgText, displayMsgError, setDisplayMsgError, displayMsgSending,
    cancelReservationTarget, setCancelReservationTarget, showAllLeaveConfirm, setShowAllLeaveConfirm, swapConfirmTarget, setSwapConfirmTarget,
    pausePersonTarget, setPausePersonTarget, pauseReason, setPauseReason, markNoShowTarget, setMarkNoShowTarget, markNoShowLoading,
    revertingNoShowRef, undoLeaveTarget, setUndoLeaveTarget, undoLeaveLoading,
    boardSwapTarget, setBoardSwapTarget, selectedSwapSize, setSelectedSwapSize, selectedBoundary, setSelectedBoundary, swapSubmitting, swapError, boardPreview,
    showAddPersonModalTarget, setShowAddPersonModalTarget, selectedAddPersonSeat, setSelectedAddPersonSeat, addPersonSubmitting, overCapacityTarget, setOverCapacityTarget,
    addBoardModalTarget, setAddBoardModalTarget, selectedAddBoardEqId, setSelectedAddBoardEqId, addBoardFromTime, setAddBoardFromTime, addBoardToTime, setAddBoardToTime,
    addBoardSubmitting, addBoardError,
    handlePushDisplayMessage, handleClearDisplayMessage, handleCancelReservation, handleAddPersonSubmit, handleAddBoardSubmit,
    openSwapBoardModal, openAddBoardModal, handleTimerAction, handleBoardPauseToggle, handleBoardReturn, handleConfirmSwap,
    handleRemovePerson, handleMoveSeat, handleSeatPerson, handleMarkNoShow, confirmMarkNoShow, handleRevertNoShow, handleUndoLeaveConfirm
  };
}
