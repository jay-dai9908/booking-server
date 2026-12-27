import { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  cancelMyReservation,
  getMyPasses,
  getMyReservations,
  getMyShopOrders,
  logoutCustomer,
  reportShopOrderRemittance,
  updateReservationCustomerNote
} from '../../../api/history';
import type {
  HistoryPassDto,
  HistoryReservationDto,
  HistoryShopOrderDto
} from '../../../api/history';
import { useToast } from '../Toast';
import { useGlobalSettings } from '../../../hooks/customer/useGlobalSettings';
import { useCustomerProfile, invalidateAuthMeCache } from '../../../hooks/customer/useCustomerProfile';
import { useIsDesktop } from '../../../hooks/useMediaQuery';
import { safeHttpUrl } from '@shared/safeUrl.js';
import { copyTextReliable, buildCompanionGuideText } from '../../../utils/customer/clipboard';
import { buildDiscountConfig } from '../../../utils/customer/pricing';
import { resolveReservationWindow } from '../../../utils/customer/reservationStatus';
import {
  QUICK_TAGS,
  extractHistoryApiError,
  type ActiveBarcodeData,
  type CopyFallbackState
} from './historyFormatters';

export function useHistoryPageState() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const activeTab = searchParams.get('tab') || 'bookings';
  const detailRef = searchParams.get('ref') || null;

  const { settings: globalSettings } = useGlobalSettings();
  const discountConfig = useMemo(() => buildDiscountConfig(globalSettings || {}), [globalSettings]);
  const { user } = useCustomerProfile();
  const isDesktop = useIsDesktop();
  const shopEnabled =
    globalSettings?.shop_enabled !== false && globalSettings?.show_shop_button !== false;
  const safeOfficialLineUrl = safeHttpUrl(globalSettings?.official_line_url);

  const noteChips = useMemo(() => {
    const chips = (globalSettings as { booking_note_chips?: unknown } | null)?.booking_note_chips;
    if (Array.isArray(chips) && chips.length > 0) {
      return chips as string[];
    }
    return QUICK_TAGS;
  }, [globalSettings]);

  const [reservations, setReservations] = useState<HistoryReservationDto[]>([]);
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const serverNow = new Date(Date.now() + clockOffsetMs);
  const [loadingReservations, setLoadingReservations] = useState<boolean>(true);
  const [resSearch, setResSearch] = useState<string>('');
  const [pastLimit, setPastLimit] = useState<number>(10);
  const [desktopSelectedRef, setDesktopSelectedRef] = useState<string | null>(null);

  const [editingNote, setEditingNote] = useState<boolean>(false);
  const [noteDraft, setNoteDraft] = useState<string>('');
  const [savingNote, setSavingNote] = useState<boolean>(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState<boolean>(false);
  const [showPoolCancelConfirm, setShowPoolCancelConfirm] = useState<boolean>(false);
  const [cancelling, setCancelling] = useState<boolean>(false);
  const [editingPrepayLast5, setEditingPrepayLast5] = useState<Record<string, boolean>>({});
  const [expandedPassUsage, setExpandedPassUsage] = useState<Record<number, boolean>>({});
  const [showCancelPolicy, setShowCancelPolicy] = useState<boolean>(false);

  const [activeBarcodeData, setActiveBarcodeData] = useState<ActiveBarcodeData | null>(null);
  const [activeAddonRes, setActiveAddonRes] = useState<HistoryReservationDto | null>(null);
  const [copyFallbackState, setCopyFallbackState] = useState<CopyFallbackState | null>(null);

  const [orders, setOrders] = useState<HistoryShopOrderDto[]>([]);
  const [loadingOrders, setLoadingOrders] = useState<boolean>(false);
  const [remittanceInputs, setRemittanceInputs] = useState<Record<number, string>>({});
  const [editingRemittance, setEditingRemittance] = useState<Record<number, boolean>>({});
  const [reportingRemittance, setReportingRemittance] = useState<Record<number, boolean>>({});

  const [passes, setPasses] = useState<HistoryPassDto[]>([]);
  const [loadingPasses, setLoadingPasses] = useState<boolean>(false);

  const fetchReservations = useCallback(async ({ silent = false }: { silent?: boolean } = {}) => {
    try {
      if (!silent) setLoadingReservations(true);
      const data = await getMyReservations();
      const rawList: HistoryReservationDto[] = Array.isArray(data)
        ? data
        : data && typeof data === 'object'
        ? Object.values(data).flatMap((v) => (Array.isArray(v) ? v : v ? [v] : []))
        : [];
      const refItem = rawList.find((x) => x && x.server_now);
      if (refItem?.server_now) {
        const parsed = Date.parse(refItem.server_now);
        if (!Number.isNaN(parsed)) {
          setClockOffsetMs(parsed - Date.now());
        }
      }
      setReservations(rawList);
    } catch (err) {
      console.error('Failed to fetch reservations', err);
    } finally {
      if (!silent) setLoadingReservations(false);
    }
  }, []);

  const fetchOrders = useCallback(async ({ silent = false }: { silent?: boolean } = {}) => {
    try {
      if (!silent) setLoadingOrders(true);
      const data = await getMyShopOrders();
      setOrders(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to fetch orders', err);
    } finally {
      if (!silent) setLoadingOrders(false);
    }
  }, []);

  const fetchPasses = useCallback(async ({ silent = false }: { silent?: boolean } = {}) => {
    try {
      if (!silent) setLoadingPasses(true);
      const data = await getMyPasses();
      setPasses(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to fetch passes', err);
    } finally {
      if (!silent) setLoadingPasses(false);
    }
  }, []);

  useEffect(() => {
    fetchReservations();
  }, [fetchReservations]);

  useEffect(() => {
    if (activeTab === 'orders' && orders.length === 0) {
      fetchOrders();
    } else if (activeTab === 'passes' && passes.length === 0) {
      fetchPasses();
    }
  }, [activeTab, orders.length, passes.length, fetchOrders, fetchPasses]);

  useEffect(() => {
    const handleVisibility = () => {
      if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
      fetchReservations({ silent: true });
      if (activeTab === 'orders') {
        fetchOrders({ silent: true });
      } else if (activeTab === 'passes') {
        fetchPasses({ silent: true });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [activeTab, fetchReservations, fetchOrders, fetchPasses]);

  const handleTabChange = (tab: string) => {
    setSearchParams({ tab }, { replace: true });
  };

  const handleLogout = async () => {
    invalidateAuthMeCache();
    try {
      await logoutCustomer();
    } catch {
      // Ignore logout network failures
    }
    try {
      sessionStorage.clear();
      localStorage.removeItem('shiguang_auth_token');
    } catch {
      // Ignore storage access errors
    }
    window.location.href = '/';
  };

  const currentDetailRes = useMemo(() => {
    if (!detailRef) return null;
    return reservations.find((r) => r.booking_ref === detailRef) || null;
  }, [detailRef, reservations]);

  useEffect(() => {
    if (currentDetailRes) {
      setNoteDraft(currentDetailRes.customer_note || '');
      setEditingNote(false);
    }
  }, [currentDetailRes]);

  const { upcomingList, pastList } = useMemo(() => {
    const nowMs = Date.now() + clockOffsetMs;
    const up: HistoryReservationDto[] = [];
    const past: HistoryReservationDto[] = [];

    for (const r of reservations) {
      if (r.status === 'cancelled') {
        past.push(r);
        continue;
      }
      const { endDt } = resolveReservationWindow(r);
      if (nowMs < endDt.getTime()) {
        up.push(r);
      } else {
        past.push(r);
      }
    }

    up.sort((a, b) => {
      const aDate = String(a.session_date || a.session?.session_date || '').slice(0, 10);
      const bDate = String(b.session_date || b.session?.session_date || '').slice(0, 10);
      return `${aDate} ${a.start_time || ''}`.localeCompare(`${bDate} ${b.start_time || ''}`);
    });

    past.sort((a, b) => {
      const aDate = String(a.session_date || a.session?.session_date || '').slice(0, 10);
      const bDate = String(b.session_date || b.session?.session_date || '').slice(0, 10);
      return `${bDate} ${b.start_time || ''}`.localeCompare(`${aDate} ${a.start_time || ''}`);
    });

    return { upcomingList: up, pastList: past };
  }, [reservations, clockOffsetMs]);

  const filteredPastList = useMemo(() => {
    const q = resSearch.trim().toLowerCase();
    if (!q) return pastList;
    return pastList.filter((r) => {
      const refMatch = (r.booking_ref || '').toLowerCase().includes(q);
      const cleanDate = String(r.session_date || r.session?.session_date || '').slice(0, 10);
      const dateMatch = cleanDate.includes(q);
      return refMatch || dateMatch;
    });
  }, [pastList, resSearch]);

  const selectedDesktopRes = useMemo(() => {
    if (!reservations.length) return null;
    return (
      reservations.find((r) => r.booking_ref === desktopSelectedRef) ||
      upcomingList[0] ||
      pastList[0] ||
      null
    );
  }, [reservations, desktopSelectedRef, upcomingList, pastList]);

  const handleCopyCompanionGuide = async (r: HistoryReservationDto) => {
    if (!r) return;
    const guideText = buildCompanionGuideText(r, globalSettings ?? {});
    const res = await copyTextReliable(guideText);
    if (res.ok) {
      toast.show('已複製給同行友人的進場指南', { type: 'success' });
    } else {
      setCopyFallbackState({
        title: '同行友人進場指南',
        text: guideText,
        lineShareText: guideText
      });
    }
  };

  const canModifyAddon = useMemo(() => {
    if (!currentDetailRes) return false;
    if (currentDetailRes.status === 'cancelled') return false;
    if (currentDetailRes.is_self_service) return false;
    const nowMs = Date.now() + clockOffsetMs;
    const { endDt } = resolveReservationWindow(currentDetailRes);
    const twoHoursBeforeEnd = endDt.getTime() - 120 * 60 * 1000;
    return nowMs < twoHoursBeforeEnd;
  }, [currentDetailRes, clockOffsetMs]);

  const isDetailEnded = useMemo(() => {
    if (!currentDetailRes) return false;
    const nowMs = Date.now() + clockOffsetMs;
    const { endDt } = resolveReservationWindow(currentDetailRes);
    return nowMs >= endDt.getTime();
  }, [currentDetailRes, clockOffsetMs]);

  const canCancel = useMemo(() => {
    if (!currentDetailRes) return false;
    if (currentDetailRes.status === 'cancelled') return false;
    if (currentDetailRes.attendance === 'checked_in') return false;
    if (currentDetailRes.is_self_service && currentDetailRes.prepay) {
      const pSt = currentDetailRes.prepay.status;
      if (pSt === 'reported_pending_verify' || pSt === 'mismatch') return false;
      if (pSt === 'verified' && (currentDetailRes.prepay.amount_due ?? 0) > 0) return false;
      if (
        pSt === 'pay_at_store' &&
        (currentDetailRes.is_paid || Number(currentDetailRes.amount_received || 0) > 0)
      ) {
        return false;
      }
    } else if (currentDetailRes.is_paid) {
      return false;
    }
    const nowMs = Date.now() + clockOffsetMs;
    const { startDt } = resolveReservationWindow(currentDetailRes);
    return nowMs < startDt.getTime();
  }, [currentDetailRes, clockOffsetMs]);

  const handleSaveNote = async () => {
    if (!currentDetailRes) return;
    setSavingNote(true);
    try {
      await updateReservationCustomerNote(currentDetailRes.booking_ref, noteDraft.trim() || null);
      toast.show('已更新備註', { type: 'success' });
      setEditingNote(false);
      fetchReservations();
    } catch (err) {
      console.error('Failed to update note', err);
      toast.show('更新失敗，請稍後再試', { type: 'error' });
    } finally {
      setSavingNote(false);
    }
  };

  const handleCancelBooking = async ({ confirmNoTransfer = false }: { confirmNoTransfer?: boolean } = {}) => {
    if (!currentDetailRes) return;
    const needsPoolWarning =
      currentDetailRes.is_self_service &&
      currentDetailRes.prepay?.status === 'pending_payment' &&
      Boolean(currentDetailRes.prepay?.assigned_pool_account);

    if (needsPoolWarning && !confirmNoTransfer) {
      setShowCancelConfirm(false);
      setShowPoolCancelConfirm(true);
      return;
    }

    setCancelling(true);
    try {
      await cancelMyReservation(currentDetailRes.booking_ref, confirmNoTransfer);
      toast.show('已取消預約', { type: 'success' });
      setShowCancelConfirm(false);
      setShowPoolCancelConfirm(false);
      fetchReservations();
      navigate('/history?tab=bookings', { replace: true });
    } catch (err) {
      console.error('Failed to cancel reservation', err);
      toast.show(extractHistoryApiError(err, '取消失敗，請洽門市'), { type: 'error' });
    } finally {
      setCancelling(false);
    }
  };

  const handleReportRemittance = async (orderId: number) => {
    const code = (remittanceInputs[orderId] || '').trim();
    if (!/^\d{5}$/.test(code)) {
      toast.show('請輸入 5 位數字帳號末五碼', { type: 'error' });
      return;
    }
    setReportingRemittance((prev) => ({ ...prev, [orderId]: true }));
    try {
      await reportShopOrderRemittance(orderId, code);
      toast.show('已回報末五碼', { type: 'success' });
      setEditingRemittance((prev) => ({ ...prev, [orderId]: false }));
      fetchOrders();
    } catch (err) {
      console.error('Failed to report remittance', err);
      toast.show(extractHistoryApiError(err, '回報失敗，請稍後再試'), { type: 'error' });
    } finally {
      setReportingRemittance((prev) => ({ ...prev, [orderId]: false }));
    }
  };

  const handleCopyAccount = async (account: string | null | undefined) => {
    const unspaced = String(account || '').replace(/\s+/g, '');
    const res = await copyTextReliable(unspaced);
    if (res.ok) {
      toast.show('已複製帳號', { type: 'success' });
    } else {
      setCopyFallbackState({
        title: '複製匯款帳號',
        text: unspaced,
        lineShareText: ''
      });
    }
  };

  const typedUser = user as { name?: string; phone?: string } | null;
  const customerName = typedUser?.name
    ? typedUser.name.length > 8
      ? `${typedUser.name.slice(0, 8)}…`
      : typedUser.name
    : '';

  return {
    navigate,
    activeTab,
    detailRef,
    globalSettings,
    discountConfig,
    user: typedUser,
    customerName,
    isDesktop,
    shopEnabled,
    safeOfficialLineUrl,
    noteChips,
    reservations,
    serverNow,
    loadingReservations,
    resSearch,
    setResSearch,
    pastLimit,
    setPastLimit,
    setDesktopSelectedRef,
    editingNote,
    setEditingNote,
    noteDraft,
    setNoteDraft,
    savingNote,
    showCancelConfirm,
    setShowCancelConfirm,
    showPoolCancelConfirm,
    setShowPoolCancelConfirm,
    cancelling,
    editingPrepayLast5,
    setEditingPrepayLast5,
    expandedPassUsage,
    setExpandedPassUsage,
    showCancelPolicy,
    setShowCancelPolicy,
    activeBarcodeData,
    setActiveBarcodeData,
    activeAddonRes,
    setActiveAddonRes,
    copyFallbackState,
    setCopyFallbackState,
    orders,
    loadingOrders,
    remittanceInputs,
    setRemittanceInputs,
    editingRemittance,
    setEditingRemittance,
    reportingRemittance,
    passes,
    loadingPasses,
    fetchReservations,
    handleTabChange,
    handleLogout,
    currentDetailRes,
    upcomingList,
    pastList,
    filteredPastList,
    selectedDesktopRes,
    handleCopyCompanionGuide,
    canModifyAddon,
    isDetailEnded,
    canCancel,
    handleSaveNote,
    handleCancelBooking,
    handleReportRemittance,
    handleCopyAccount
  };
}
