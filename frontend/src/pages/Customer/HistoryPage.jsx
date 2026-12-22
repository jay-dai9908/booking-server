import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Calendar,
  Grid,
  QrCode,
  Search,
  ExternalLink,
  LogOut,
  Pencil,
  Clock,
  Copy,
  MessageCircle,
  ChevronDown,
  ChevronUp,
  Share2,
} from 'lucide-react';
import CustomerLayout from '../../components/customer/CustomerLayout';
import AppBar from '../../components/customer/AppBar';
import BottomTabBar from '../../components/customer/BottomTabBar';
import Button from '../../components/customer/Button';
import Pill from '../../components/customer/Pill';
import { Card, KV, Divider } from '../../components/customer/Card';
import { SoftBox, ErrorBanner } from '../../components/customer/Banners';
import StepIndicator from '../../components/customer/StepIndicator';
import EmptyState from '../../components/customer/EmptyState';
import { BeadLoader } from '../../components/customer/Bead';
import BarcodeSheet from '../../components/customer/sheets/BarcodeSheet';
import CopyFallbackSheet from '../../components/customer/sheets/CopyFallbackSheet';
import EquipmentAddonSheet from '../../components/customer/sheets/EquipmentAddonSheet';
import ConfirmSheet from '../../components/customer/sheets/ConfirmSheet';
import PrepayTransferCard from '../../components/customer/PrepayTransferCard';
import EntryPassCard from '../../components/customer/EntryPassCard';
import StoreContactCard from '../../components/customer/StoreContactCard';
import CancelPolicyNote from '../../components/customer/CancelPolicyNote';
import BottomSheet from '../../components/customer/BottomSheet';
import { useToast } from '../../components/customer/Toast';
import { useGlobalSettings } from '../../hooks/customer/useGlobalSettings';
import { useCustomerProfile, invalidateAuthMeCache } from '../../hooks/customer/useCustomerProfile';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import api from '../../api/axios';
import { safeHttpUrl } from '@shared/safeUrl.js';
import {
  copyTextReliable,
  buildLineShareUrl,
  buildCompanionGuideText,
} from '../../utils/customer/clipboard';
import {
  formatDateShort,
  formatDateTime,
  weekdayChar,
  formatMoney,
  formatBookingRef,
  formatPhone,
  formatYMD,
  toDateObj,
} from '../../utils/customer/format';
import { shortBoardName, buildDiscountConfig } from '../../utils/customer/pricing';
import { boardDiscountNote } from '../../utils/customer/discountText';
import { taipeiToday } from '../../utils/customer/taipeiTime';
import { reservationStatusPill, resolveReservationWindow } from '../../utils/customer/reservationStatus';

import { ORDER_PROGRESS_STEPS, getOrderStatusInfo, resolveNonCancellableNotice } from '../../utils/customer/orderStatus';

const QUICK_TAGS = ['第一次玩', '有小孩同行', '生日慶祝', '希望坐一起'];

function isTodayReservation(res, now = new Date()) {
  if (!res) return false;
  const rawDate = res.session_date || res.session?.session_date;
  if (!rawDate) return false;
  return formatYMD(rawDate) === taipeiToday(now);
}

function isSelfEntryCleared(r) {
  if (!r) return false;
  return (
    r.prepay?.status === 'verified' ||
    r.prepay?.status === 'pay_at_store' ||
    r.billing?.status === 'paid' ||
    r.billing?.status === 'waived' ||
    r.billing_status === 'paid' ||
    r.billing_status === 'waived'
  );
}

function formatBoardDetails(e, resStartTime, discountConfig = null) {
  let startT = '';
  let endT = '';
  let hours = e.rental_hours || 0;
  if (Array.isArray(e.covered_sessions) && e.covered_sessions.length > 0) {
    const firstCovered = e.covered_sessions[0];
    const lastCovered = e.covered_sessions[e.covered_sessions.length - 1];
    startT = firstCovered.includes('-') ? firstCovered.split('-')[0] : firstCovered;
    endT = lastCovered.includes('-') ? lastCovered.split('-')[1] : lastCovered;
    hours = e.covered_sessions.length;
  } else if ((e.start_time || resStartTime) && e.rental_hours) {
    const baseStart = e.start_time || resStartTime;
    const [sh, sm] = baseStart.split(':').map(Number);
    startT = baseStart;
    const eh = sh + (e.rental_hours || 0);
    endT = `${String(eh).padStart(2, '0')}:${String(sm || 0).padStart(2, '0')}`;
  }
  let timeStr = '';
  if (startT && endT) {
    timeStr = `${startT} 到 ${endT} · ${hours} 小時`;
  } else if (hours) {
    timeStr = `${hours} 小時`;
  }
  const discountNote = discountConfig ? (boardDiscountNote(hours, discountConfig) || '') : '';
  return { timeStr, hours, discountNote };
}

function formatBoardTimeRange(e, resStartTime) {
  return formatBoardDetails(e, resStartTime).timeStr;
}

export default function HistoryPage() {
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
    if (Array.isArray(globalSettings?.booking_note_chips) && globalSettings.booking_note_chips.length > 0) {
      return globalSettings.booking_note_chips;
    }
    return QUICK_TAGS;
  }, [globalSettings]);

  // Reservations state
  const [reservations, setReservations] = useState([]);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const serverNow = new Date(Date.now() + clockOffsetMs);
  const [loadingReservations, setLoadingReservations] = useState(true);
  const [resSearch, setResSearch] = useState('');
  const [pastLimit, setPastLimit] = useState(10);
  const [desktopSelectedRef, setDesktopSelectedRef] = useState(null);

  // Detail view state
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [showPoolCancelConfirm, setShowPoolCancelConfirm] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [editingPrepayLast5, setEditingPrepayLast5] = useState({});
  const [expandedPassUsage, setExpandedPassUsage] = useState({});
  const [showCancelPolicy, setShowCancelPolicy] = useState(false);

  // Sheet states
  const [activeBarcodeData, setActiveBarcodeData] = useState(null);
  const [activeAddonRes, setActiveAddonRes] = useState(null);
  const [copyFallbackState, setCopyFallbackState] = useState(null);

  // Orders state
  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [remittanceInputs, setRemittanceInputs] = useState({});
  const [editingRemittance, setEditingRemittance] = useState({});
  const [reportingRemittance, setReportingRemittance] = useState({});

  // Passes state
  const [passes, setPasses] = useState([]);
  const [loadingPasses, setLoadingPasses] = useState(false);

  const fetchReservations = async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoadingReservations(true);
      const res = await api.get('/reservations/my');
      const list = Object.values(res.data || {});
      const refItem = list.find((x) => x && x.server_now);
      if (refItem?.server_now) {
        const parsed = Date.parse(refItem.server_now);
        if (!Number.isNaN(parsed)) {
          setClockOffsetMs(parsed - Date.now());
        }
      }
      setReservations(list);
    } catch (err) {
      console.error('Failed to fetch reservations', err);
    } finally {
      if (!silent) setLoadingReservations(false);
    }
  };

  const fetchOrders = async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoadingOrders(true);
      const res = await api.get('/shop/my-orders');
      setOrders(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('Failed to fetch orders', err);
    } finally {
      if (!silent) setLoadingOrders(false);
    }
  };

  const fetchPasses = async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoadingPasses(true);
      const res = await api.get('/passes/my');
      setPasses(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('Failed to fetch passes', err);
    } finally {
      if (!silent) setLoadingPasses(false);
    }
  };

  useEffect(() => {
    fetchReservations();
  }, []);

  useEffect(() => {
    if (activeTab === 'orders' && orders.length === 0) {
      fetchOrders();
    } else if (activeTab === 'passes' && passes.length === 0) {
      fetchPasses();
    }
  }, [activeTab]);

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
  }, [activeTab]);

  // Tab switch
  const handleTabChange = (tab) => {
    setSearchParams({ tab }, { replace: true });
  };

  // Logout handler
  const handleLogout = async () => {
    invalidateAuthMeCache();
    try {
      await api.post('/auth/logout');
    } catch (e) {}
    try {
      sessionStorage.clear();
      localStorage.removeItem('shiguang_auth_token');
    } catch (e) {}
    window.location.href = '/';
  };

  // Find detail reservation if ?ref= is present
  const currentDetailRes = useMemo(() => {
    if (!detailRef) return null;
    return reservations.find((r) => r.booking_ref === detailRef) || null;
  }, [detailRef, reservations]);

  // When detail reservation opens, initialize note draft
  useEffect(() => {
    if (currentDetailRes) {
      setNoteDraft(currentDetailRes.customer_note || '');
      setEditingNote(false);
    }
  }, [currentDetailRes]);

  // Filter reservations into upcoming and past
  const { upcomingList, pastList } = useMemo(() => {
    const nowMs = Date.now() + clockOffsetMs;
    const up = [];
    const past = [];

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

    // Sort upcoming by start date/time ascending
    up.sort((a, b) => {
      const aDate = String(a.session_date || a.session?.session_date || '').slice(0, 10);
      const bDate = String(b.session_date || b.session?.session_date || '').slice(0, 10);
      const aTime = `${aDate} ${a.start_time || ''}`;
      const bTime = `${bDate} ${b.start_time || ''}`;
      return aTime.localeCompare(bTime);
    });

    // Sort past by start date/time descending
    past.sort((a, b) => {
      const aDate = String(a.session_date || a.session?.session_date || '').slice(0, 10);
      const bDate = String(b.session_date || b.session?.session_date || '').slice(0, 10);
      const aTime = `${aDate} ${a.start_time || ''}`;
      const bTime = `${bDate} ${b.start_time || ''}`;
      return bTime.localeCompare(aTime);
    });

    return { upcomingList: up, pastList: past };
  }, [reservations, clockOffsetMs]);

  // Filter past list by search query if > 10 items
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

  const handleCopyCompanionGuide = async (r) => {
    if (!r) return;
    const guideText = buildCompanionGuideText(r, globalSettings);
    const res = await copyTextReliable(guideText);
    if (res.ok) {
      toast.show('已複製給同行友人的進場指南', { type: 'success' });
    } else {
      setCopyFallbackState({
        title: '同行友人進場指南',
        text: guideText,
        lineShareText: guideText,
      });
    }
  };

  // Check if detail reservation can be modified for smart boards
  const canModifyAddon = useMemo(() => {
    if (!currentDetailRes) return false;
    if (currentDetailRes.status === 'cancelled') return false;
    if (currentDetailRes.is_self_service) return false;
    const nowMs = Date.now() + clockOffsetMs;
    const { endDt } = resolveReservationWindow(currentDetailRes);
    const twoHoursBeforeEnd = endDt.getTime() - 120 * 60 * 1000;
    return nowMs < twoHoursBeforeEnd;
  }, [currentDetailRes, clockOffsetMs]);

  // Check if reservation is ended
  const isDetailEnded = useMemo(() => {
    if (!currentDetailRes) return false;
    const nowMs = Date.now() + clockOffsetMs;
    const { endDt } = resolveReservationWindow(currentDetailRes);
    return nowMs >= endDt.getTime();
  }, [currentDetailRes, clockOffsetMs]);

  // Check cancellation eligibility
  const canCancel = useMemo(() => {
    if (!currentDetailRes) return false;
    if (currentDetailRes.status === 'cancelled') return false;
    if (currentDetailRes.attendance === 'checked_in') return false;
    if (currentDetailRes.is_self_service && currentDetailRes.prepay) {
      const pSt = currentDetailRes.prepay.status;
      if (pSt === 'reported_pending_verify' || pSt === 'mismatch') return false;
      if (pSt === 'verified' && (currentDetailRes.prepay.amount_due ?? 0) > 0) return false;
      if (pSt === 'pay_at_store' && (currentDetailRes.is_paid || Number(currentDetailRes.amount_received || 0) > 0)) {
        return false;
      }
    } else if (currentDetailRes.is_paid) {
      return false;
    }
    const nowMs = Date.now() + clockOffsetMs;
    const { startDt } = resolveReservationWindow(currentDetailRes);
    return nowMs < startDt.getTime();
  }, [currentDetailRes, clockOffsetMs]);

  // Save Note in Detail View
  const handleSaveNote = async () => {
    if (!currentDetailRes) return;
    setSavingNote(true);
    try {
      await api.patch(`/reservations/${currentDetailRes.booking_ref}/notes`, {
        customer_note: noteDraft.trim() || null,
      });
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

  // Cancel Reservation
  const handleCancelBooking = async ({ confirmNoTransfer = false } = {}) => {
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
      await api.delete(`/reservations/${currentDetailRes.booking_ref}`, {
        data: confirmNoTransfer ? { confirm_no_transfer: true } : undefined,
      });
      toast.show('已取消預約', { type: 'success' });
      setShowCancelConfirm(false);
      setShowPoolCancelConfirm(false);
      fetchReservations();
      navigate('/history?tab=bookings', { replace: true });
    } catch (err) {
      console.error('Failed to cancel reservation', err);
      const msg = err.response?.data?.message || err.response?.data?.error || '取消失敗，請洽門市';
      toast.show(msg, { type: 'error' });
    } finally {
      setCancelling(false);
    }
  };

  // Submit Remittance
  const handleReportRemittance = async (orderId) => {
    const code = (remittanceInputs[orderId] || '').trim();
    if (!/^\d{5}$/.test(code)) {
      toast.show('請輸入 5 位數字帳號末五碼', { type: 'error' });
      return;
    }
    setReportingRemittance((prev) => ({ ...prev, [orderId]: true }));
    try {
      await api.patch(`/shop/orders/${orderId}/remittance`, { remittance_last5: code });
      toast.show('已回報末五碼', { type: 'success' });
      setEditingRemittance((prev) => ({ ...prev, [orderId]: false }));
      fetchOrders();
    } catch (err) {
      console.error('Failed to report remittance', err);
      toast.show(err.response?.data?.error || '回報失敗，請稍後再試', { type: 'error' });
    } finally {
      setReportingRemittance((prev) => ({ ...prev, [orderId]: false }));
    }
  };

  // Copy account number
  const handleCopyAccount = async (account) => {
    const unspaced = String(account || '').replace(/\s+/g, '');
    const res = await copyTextReliable(unspaced);
    if (res.ok) {
      toast.show('已複製帳號', { type: 'success' });
    } else {
      setCopyFallbackState({
        title: '複製匯款帳號',
        text: unspaced,
        lineShareText: '',
      });
    }
  };

  // Customer display name
  const customerName = user?.name ? (user.name.length > 8 ? `${user.name.slice(0, 8)}…` : user.name) : '';

  // -------------------------------------------------------------
  // RENDER: DETAIL VIEW (?ref=...)
  // -------------------------------------------------------------
  if (detailRef && currentDetailRes) {
    const r = currentDetailRes;
    const pill = reservationStatusPill(r, serverNow);
    const cleanDateStr = formatYMD(r.session_date || r.session?.session_date);
    const dateParts = cleanDateStr ? cleanDateStr.split('-') : [];
    const monthDay = dateParts.length === 3 ? `${dateParts[1]}/${dateParts[2]}` : cleanDateStr;
    const weekday = cleanDateStr ? `週${weekdayChar(cleanDateStr)}` : '';
    const timeRange = `${r.start_time} 到 ${r.end_time}${r.is_unlimited ? '（不限時）' : ''}`;
    const amountLabel = r.is_paid ? '金額（已付款）' : '預估金額';
    const isSelfPrepay = Boolean(r.is_self_service && r.prepay);
    const prepayTotal = Number(r.prepay?.total_amount ?? r.total_amount ?? 0);
    const prepayDue = Number(r.prepay?.amount_due ?? r.total_amount ?? 0);
    const prepayPassDiscount = Math.max(0, prepayTotal - prepayDue);
    const isNormalLate = !r.is_self_service && r.status !== 'cancelled' && pill.text === '已過開始時間';
    const contactInfo = `${r.customer_name || user?.name || ''} · ${formatPhone(r.customer_phone || user?.phone || '')}`;

    // Equipment lines
    const boards = r.equipments || [];
    const hasBoards = boards.some((e) => e.equipment_id !== 'bring_own');

    const cancelSummary = `${cleanDateStr ? formatDateShort(cleanDateStr) : ''} ${r.start_time} 到 ${r.end_time} · ${r.pax} 位`;

    return (
      <CustomerLayout
        desktopWidth="wide"
        header={
          <AppBar
            variant="backTwoLine"
            subtitle="預約詳情"
            showDesktopNav
            shopEnabled={shopEnabled}
            onBack={() => navigate('/history?tab=bookings')}
          />
        }
      >
        <div className="grid gap-3 pb-8 mx-auto w-full max-w-[680px]">
          {/* 1. Info Card */}
          <Card gap={8}>
            <div className="flex justify-between items-center">
              <Pill variant={pill.variant}>{pill.text}</Pill>
              <span className="font-num sg-small">{formatBookingRef(r.booking_ref)}</span>
            </div>

            <div className="flex items-baseline my-1">
              <span className="font-num font-extrabold text-[26px] leading-[1.2] text-sg-ink mr-2">
                {monthDay}
              </span>
              <span className="font-body text-[15px] font-bold text-sg-ink">
                {weekday}
              </span>
            </div>

            <KV label="時段" value={<b>{timeRange}</b>} />
            <KV label="人數" value={<b>{r.pax} 位</b>} />
            <KV
              label="智能板"
              value={
                !hasBoards ? (
                  '尚未加租'
                ) : (
                  <div className="text-right">
                    {boards
                      .filter((e) => e.equipment_id !== 'bring_own')
                      .map((e, idx) => {
                        const name = shortBoardName(e.equipment_name_snapshot || e.name || '智能板');
                        const { timeStr, discountNote } = formatBoardDetails(e, r.start_time || r.session?.start_time, discountConfig);
                        return (
                          <div key={idx}>
                            {name} ×{e.quantity || 1}（{timeStr}）{discountNote ? <span className="text-xs text-sg-muted ml-1">（{discountNote}）</span> : null}
                          </div>
                        );
                      })}
                  </div>
                )
              }
            />
            {isSelfPrepay ? (
              <>
                <KV label="預約總額" value={<span className="font-num">{formatMoney(prepayTotal)}</span>} />
                <KV
                  label="計次卡折抵"
                  value={
                    <span className={`font-num ${prepayPassDiscount > 0 ? 'text-sg-sage-ink font-bold' : 'text-sg-muted'}`}>
                      {prepayPassDiscount > 0
                        ? `-${formatMoney(prepayPassDiscount)}${r.prepay?.pass_persons ? `（${r.prepay.pass_persons} 位）` : ''}`
                        : formatMoney(0)}
                    </span>
                  }
                />
                <KV
                  label={
                    r.prepay.status === 'verified'
                      ? '已匯款'
                      : r.prepay.status === 'pay_at_store'
                      ? '現場應付現金'
                      : '需匯款'
                  }
                  value={<b className="font-num">{formatMoney(prepayDue)}</b>}
                />
              </>
            ) : (
              <KV label={amountLabel} value={<b className="font-num">{formatMoney(r.total_amount)}</b>} />
            )}
            <KV label="聯絡人" value={contactInfo} />
          </Card>

          {isNormalLate && (
            <StoreContactCard
              title="已經到店了？請告訴櫃檯人員"
              message="來不及到請傳 LINE 告訴我們"
              globalSettings={globalSettings}
            />
          )}

          {/* 1b. Self-service prepay state */}
          {r.is_self_service && r.status !== 'cancelled' && r.prepay && (
            <>
              {isTodayReservation(r, serverNow) &&
                (r.prepay.status === 'reported_pending_verify' || r.prepay.status === 'mismatch') && (
                  <StoreContactCard
                    urgent
                    title="今天還沒完成對帳，報到機不會開門"
                    message="請先用 LINE 或電話聯絡我們"
                    globalSettings={globalSettings}
                  />
                )}
              {r.prepay.status === 'pending_payment' && (
                <PrepayTransferCard reservation={r} onReported={fetchReservations} />
              )}
              {r.prepay.status === 'reported_pending_verify' && (
                editingPrepayLast5[r.booking_ref] ? (
                  <PrepayTransferCard
                    mode="edit"
                    reservation={r}
                    onReported={async () => {
                      setEditingPrepayLast5((prev) => ({ ...prev, [r.booking_ref]: false }));
                      await fetchReservations();
                    }}
                    onCancelEdit={() => setEditingPrepayLast5((prev) => ({ ...prev, [r.booking_ref]: false }))}
                  />
                ) : (
                  <Card data-testid="history-prepay-reported" className="bg-sg-honey-soft border border-sg-honey" gap={6}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[15px] font-bold text-sg-ink">已回報，等店員對帳</div>
                      <Button
                        variant="text"
                        size="sm"
                        data-testid={`edit-prepay-last5-${r.booking_ref}`}
                        onClick={() => setEditingPrepayLast5((prev) => ({ ...prev, [r.booking_ref]: true }))}
                        className="text-sg-brown font-bold shrink-0"
                      >
                        修改末五碼
                      </Button>
                    </div>
                    <div className="text-[13.5px] text-sg-ink">
                      帳號末五碼：<span className="font-num font-bold">{r.prepay.remittance_last5 || '—'}</span>
                    </div>
                    <div className="text-[12.5px] text-sg-muted">
                      對帳完成後會變成「已確認」，也會用 LINE 通知你。
                    </div>
                  </Card>
                )
              )}
              {r.prepay.status === 'mismatch' && (
                <div className="grid gap-2" data-testid="history-prepay-mismatch">
                  <PrepayTransferCard mode="edit" reservation={r} onReported={fetchReservations} />
                  {!isTodayReservation(r, serverNow) && (
                    <StoreContactCard
                      title="匯款金額和預約金額不同"
                      message="請用 LINE 或電話聯絡我們確認"
                      globalSettings={globalSettings}
                    />
                  )}
                </div>
              )}
              {r.prepay.status === 'pay_at_store' && (
                <div className="grid gap-2">
                  <Card data-testid="history-prepay-pay-at-store" className="bg-sky-50 border border-sky-200" gap={6}>
                    <div className="text-[15px] font-bold text-sky-900">
                      當天現場現金結帳 · 現場應付現金 {formatMoney(prepayDue)}
                    </div>
                    <div className="text-[14px] font-bold text-sg-ink">
                      當天 {r.self_info?.open_at || ''} 起可進場（免預先匯款）
                    </div>
                    <div className="text-[12.5px] text-sg-muted">
                      {isTodayReservation(r, serverNow)
                        ? '請使用下方進場 QR 或在報到機輸入手機號碼進場，現場由門市人員協助現金結帳。'
                        : `預約 ${r.start_time} 開始，最早可提前 ${r.self_info?.early_minutes ?? 30} 分鐘。進場 QR 到時候會出現在這裡，入店後現場現金結帳。`}
                    </div>
                  </Card>
                  {isTodayReservation(r, serverNow) && (
                    <EntryPassCard
                      bookingRef={r.booking_ref}
                      reservation={r}
                      customerPhone={user?.phone || r.customer_phone}
                      globalSettings={globalSettings}
                      onCheckInSuccess={fetchReservations}
                      onRefreshParent={() => fetchReservations({ silent: true })}
                      onCopyCompanionGuide={handleCopyCompanionGuide}
                    />
                  )}
                </div>
              )}
              {r.prepay.status === 'verified' && (
                isTodayReservation(r, serverNow) ? (
                  <EntryPassCard
                    bookingRef={r.booking_ref}
                    reservation={r}
                    customerPhone={user?.phone || r.customer_phone}
                    globalSettings={globalSettings}
                    onCheckInSuccess={fetchReservations}
                    onRefreshParent={() => fetchReservations({ silent: true })}
                    onCopyCompanionGuide={handleCopyCompanionGuide}
                  />
                ) : (
                  <Card data-testid="history-prepay-verified" className="bg-sg-sage-soft border border-sg-sage/50" gap={6}>
                    <div className="text-[15px] font-bold text-sg-sage-ink">付款已確認</div>
                    <div className="text-[14px] font-bold text-sg-ink">
                      當天 {r.self_info?.open_at || ''} 起可進場
                    </div>
                    <div className="text-[12.5px] text-sg-muted">
                      預約 {r.start_time} 開始，最早可提前 {r.self_info?.early_minutes ?? 30} 分鐘。進場 QR 到時候會出現在這裡。
                    </div>
                  </Card>
                )
              )}
            </>
          )}
          {r.is_self_service && r.status !== 'cancelled' && !r.prepay && isSelfEntryCleared(r) && (
            isTodayReservation(r, serverNow) ? (
              <EntryPassCard
                bookingRef={r.booking_ref}
                reservation={r}
                customerPhone={user?.phone || r.customer_phone}
                globalSettings={globalSettings}
                onCheckInSuccess={fetchReservations}
                onRefreshParent={() => fetchReservations({ silent: true })}
                onCopyCompanionGuide={handleCopyCompanionGuide}
              />
            ) : (
              <Card data-testid="history-prepay-verified" className="bg-sg-sage-soft border border-sg-sage/50" gap={6}>
                <div className="text-[15px] font-bold text-sg-sage-ink">付款已確認</div>
                <div className="text-[14px] font-bold text-sg-ink">
                  當天 {r.self_info?.open_at || ''} 起可進場
                </div>
                <div className="text-[12.5px] text-sg-muted">
                  預約 {r.start_time} 開始，最早可提前 {r.self_info?.early_minutes ?? 30} 分鐘。進場 QR 到時候會出現在這裡。
                </div>
              </Card>
            )
          )}

          {/* 2. Note Card */}
          <Card gap={6}>
            <div className="flex justify-between items-center">
              <div className="text-[14px] font-bold">備註</div>
              {!editingNote && (
                <Button
                  variant="text"
                  size="sm"
                  icon={<Pencil className="w-[15px] h-[15px]" />}
                  onClick={() => setEditingNote(true)}
                  className="text-sg-brown"
                >
                  編輯
                </Button>
              )}
            </div>

            {editingNote ? (
              <div className="grid gap-2">
                <div className="flex flex-wrap gap-[6px]">
                  {noteChips.map((tag) => {
                    const isTagActive = (noteDraft || '').includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => {
                          let current = (noteDraft || '').trim();
                          if (current.includes(tag)) {
                            const regex = new RegExp(`(^|，|\\s*)${tag}(，|\\s*|$)`, 'g');
                            current = current.replace(regex, '，').replace(/^，|，$/g, '').replace(/，{2,}/g, '，').trim();
                          } else {
                            current = current ? `${current}，${tag}` : tag;
                          }
                          setNoteDraft(current);
                        }}
                        className={`min-h-[32px] px-[10px] py-[3px] rounded-full text-[12px] font-bold transition select-none ${
                          isTagActive
                            ? 'bg-sg-brown-soft text-sg-brown'
                            : 'bg-sg-full-soft text-sg-muted hover:text-sg-ink'
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>

                <textarea
                  rows={2}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="也可以直接打字寫其他需求"
                  maxLength={120}
                  className="w-full rounded-[10px] border-[1.5px] border-sg-line bg-sg-paper px-[10px] py-2 text-[16px] text-sg-ink placeholder:text-sg-full focus:border-sg-brown focus:outline-none resize-none"
                />

                <div className="flex gap-2 justify-end mt-1">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={savingNote}
                    onClick={() => setEditingNote(false)}
                  >
                    取消
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    loading={savingNote}
                    disabled={savingNote}
                    onClick={handleSaveNote}
                  >
                    儲存
                  </Button>
                </div>
              </div>
            ) : (
              <div className="text-[13px] text-sg-muted">
                {r.customer_note || '沒有備註'}
              </div>
            )}
          </Card>

          {/* 3. Companion Guide & Addon Smart Board Button */}
          {r.status !== 'cancelled' && (
            <div className="grid gap-2">
              <Button
                variant="secondary"
                size="sm"
                data-testid="copy-companion-guide-btn"
                icon={<Copy className="w-4 h-4" />}
                onClick={() => handleCopyCompanionGuide(r)}
                className="w-full"
              >
                複製給同行友人的進場指南
              </Button>
              <a
                href={buildLineShareUrl(buildCompanionGuideText(r, globalSettings))}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="companion-line-share-btn"
                className="w-full min-h-[42px] rounded-[12px] bg-[#085E2B] hover:bg-[#054921] text-white text-[13.5px] font-bold px-3 py-2 inline-flex items-center justify-center gap-1.5 no-underline"
              >
                <Share2 className="w-4 h-4 shrink-0" />
                <span>用 LINE 傳給同行友人</span>
              </a>
            </div>
          )}

          {canModifyAddon && (
            <Button
              variant="secondary"
              size="sm"
              icon={<Grid className="w-4 h-4" />}
              onClick={() => setActiveAddonRes(r)}
              className="w-full"
            >
              {hasBoards ? '修改智能板' : '加租智能板'}
            </Button>
          )}
          {!isDetailEnded && !canModifyAddon && !r.is_self_service && (
            <div className="sg-small text-center">
              距離結束不到 2 小時，智能板請洽現場
            </div>
          )}

          {/* 4. Cancellation Area */}
          <div className="grid gap-[2px] text-center mt-2">
            {canCancel && (
              <>
                <Button
                  variant="dangerText"
                  onClick={() => setShowCancelConfirm(true)}
                  className="justify-self-center"
                >
                  取消這筆預約
                </Button>
                <div className="sg-small">
                  開始前都可以線上取消；已付款請洽門市
                </div>
              </>
            )}
            {(() => {
              const nonCancelMsg = resolveNonCancellableNotice(r, { canCancel, isDetailEnded });
              return nonCancelMsg ? <div className="sg-small">{nonCancelMsg}</div> : null;
            })()}
            <button
              type="button"
              data-testid="open-cancel-policy-btn"
              onClick={() => setShowCancelPolicy(true)}
              className="text-[12.5px] font-bold text-sg-brown underline justify-self-center mt-1 py-1"
            >
              看取消與退款規則
            </button>
          </div>
        </div>

        {/* Cancellation Policy Sheet */}
        <BottomSheet
          isOpen={showCancelPolicy}
          onClose={() => setShowCancelPolicy(false)}
          title="取消與退款規則"
        >
          <div className="grid gap-3 pb-2">
            <CancelPolicyNote globalSettings={globalSettings} showHeading={false} />
            <StoreContactCard
              title="需要協助退改嗎？"
              message="隨時可用 LINE 或電話聯絡我們"
              globalSettings={globalSettings}
            />
          </div>
        </BottomSheet>

        {/* Cancellation Confirm Sheet */}
        <ConfirmSheet
          isOpen={showCancelConfirm}
          onClose={() => setShowCancelConfirm(false)}
          onConfirm={() => handleCancelBooking()}
          loading={cancelling}
          title="確定取消這筆預約？"
          summary={cancelSummary}
          description={
            r.is_self_service && r.prepay?.status === 'pending_payment'
              ? '如果已經匯款，請先回報末五碼，不要取消；取消後匯款會對不到預約。'
              : '取消後名額會釋出，需要的話請重新預約。'
          }
          confirmText="確定取消"
          cancelText="先不要"
          confirmVariant="danger"
        />

        {/* Second Cancel Confirm Sheet when pending_payment has an assigned pool account */}
        <ConfirmSheet
          isOpen={showPoolCancelConfirm}
          onClose={() => setShowPoolCancelConfirm(false)}
          onConfirm={() => handleCancelBooking({ confirmNoTransfer: true })}
          loading={cancelling}
          title="確定還沒有匯款？"
          summary={cancelSummary}
          description={`這筆有專屬匯款帳號（末五碼 ${String(r.prepay?.assigned_pool_account || '').slice(-5)}）。取消後帳號會收回，之後匯進來的錢無法自動對帳。確定還沒有匯款？`}
          confirmText="我確定還沒匯款"
          cancelText="先不要"
          confirmVariant="danger"
        />

        {/* Equipment Addon Sheet */}
        <EquipmentAddonSheet
          isOpen={!!activeAddonRes}
          onClose={() => setActiveAddonRes(null)}
          reservation={activeAddonRes}
          onSuccess={fetchReservations}
        />

        {/* Copy Fallback Sheet */}
        <CopyFallbackSheet
          isOpen={!!copyFallbackState}
          onClose={() => setCopyFallbackState(null)}
          title={copyFallbackState?.title}
          text={copyFallbackState?.text || ''}
          lineShareText={copyFallbackState?.lineShareText || ''}
        />
      </CustomerLayout>
    );
  }

  // -------------------------------------------------------------
  // RENDER: MEMBER CENTER LIST VIEWS
  // -------------------------------------------------------------
  return (
    <CustomerLayout
      desktopWidth="wide"
      header={
        <AppBar
          variant="brandTwoLine"
          subtitle="我的會員"
          showDesktopNav
          shopEnabled={shopEnabled}
          right={customerName && <span className="sg-small truncate max-w-[8em]">{customerName}</span>}
        />
      }
      bottom={
        !isDesktop ? (
          <BottomTabBar shopEnabled={shopEnabled} />
        ) : null
      }
    >
      <div className="grid gap-3 pb-8">
        {/* 1. Segment Switch */}
        <div
          role="tablist"
          className="grid grid-cols-3 gap-[3px] rounded-[14px] bg-sg-brown-soft p-[3px] select-none lg:max-w-[420px]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'bookings'}
            onClick={() => handleTabChange('bookings')}
            className={`min-h-[40px] rounded-[11px] text-[13px] font-bold transition ${
              activeTab === 'bookings'
                ? 'bg-sg-paper text-sg-ink shadow-[0_1px_3px_rgba(62,51,43,0.10)]'
                : 'text-sg-muted hover:text-sg-ink'
            }`}
          >
            手作預約
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'orders'}
            onClick={() => handleTabChange('orders')}
            className={`min-h-[40px] rounded-[11px] text-[13px] font-bold transition ${
              activeTab === 'orders'
                ? 'bg-sg-paper text-sg-ink shadow-[0_1px_3px_rgba(62,51,43,0.10)]'
                : 'text-sg-muted hover:text-sg-ink'
            }`}
          >
            商品預購
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'passes'}
            onClick={() => handleTabChange('passes')}
            className={`min-h-[40px] rounded-[11px] text-[13px] font-bold transition ${
              activeTab === 'passes'
                ? 'bg-sg-paper text-sg-ink shadow-[0_1px_3px_rgba(62,51,43,0.10)]'
                : 'text-sg-muted hover:text-sg-ink'
            }`}
          >
            卡券
          </button>
        </div>

        {/* -------------------------------------------------------- */}
        {/* TAB 1: BOOKINGS */}
        {/* -------------------------------------------------------- */}
        {activeTab === 'bookings' && (
          <div className="grid gap-3">
            {loadingReservations ? (
              <div className="py-12 flex justify-center">
                <BeadLoader />
              </div>
            ) : reservations.length === 0 ? (
              <EmptyState
                title="還沒有預約"
                description="選一個時段，來拼一段屬於你的時光"
                actionLabel="去預約"
                onAction={() => navigate('/booking')}
              />
            ) : isDesktop ? (
              <div className="grid grid-cols-12 gap-6 items-start">
                {/* Desktop Left List */}
                <div className="col-span-5 flex flex-col gap-2.5 min-w-0">
                  {upcomingList.map((r) => {
                    const pill = reservationStatusPill(r, serverNow);
                    const cleanResDate = formatYMD(r.session_date || r.session?.session_date);
                    const resParts = cleanResDate ? cleanResDate.split('-') : [];
                    const monthDay = resParts.length === 3 ? `${resParts[1]}/${resParts[2]}` : cleanResDate;
                    const weekday = cleanResDate ? `週${weekdayChar(cleanResDate)}` : '';
                    const timeDesc = `${r.start_time} 到 ${r.end_time} · ${r.pax} 位 · ${formatMoney(r.total_amount)}`;
                    const isSelected = selectedDesktopRes?.booking_ref === r.booking_ref;

                    return (
                      <Card
                        key={r.booking_ref}
                        gap={8}
                        className={`cursor-pointer transition select-none ${
                          isSelected ? 'border-sg-brown bg-sg-selected ring-1 ring-sg-brown/30' : 'hover:border-sg-brown'
                        }`}
                        onClick={() => setDesktopSelectedRef(r.booking_ref)}
                      >
                        <div className="flex justify-between items-center">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <Pill variant={pill.variant}>{pill.text}</Pill>
                            {r.is_self_service && (
                              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-sg-honey-soft text-sg-honey-ink border border-sg-honey">
                                半自助
                              </span>
                            )}
                          </div>
                          <span className="font-num sg-small">{formatBookingRef(r.booking_ref)}</span>
                        </div>
                        <div>
                          <div className="flex items-baseline">
                            <span className="font-num font-extrabold text-[22px] leading-[1.2] text-sg-ink mr-2">
                              {monthDay}
                            </span>
                            <span className="font-body text-[14px] font-bold text-sg-ink">
                              {weekday}
                            </span>
                          </div>
                          <div className="text-[13px] text-sg-muted mt-0.5">{timeDesc}</div>
                        </div>
                      </Card>
                    );
                  })}

                  {pastList.length > 0 && (
                    <div className="grid gap-2 mt-2">
                      <div className="sg-small px-1">過去的預約</div>
                      {reservations.length > 10 && (
                        <div className="flex items-center gap-2 rounded-[12px] border border-sg-line bg-sg-paper px-3 py-2">
                          <Search className="w-4 h-4 text-sg-muted shrink-0" />
                          <input
                            type="text"
                            value={resSearch}
                            onChange={(e) => setResSearch(e.target.value)}
                            placeholder="搜尋日期或預約編號"
                            className="w-full bg-transparent text-[14px] text-sg-ink placeholder:text-sg-full focus:outline-none"
                          />
                        </div>
                      )}
                      {filteredPastList.slice(0, pastLimit).map((r) => {
                        const pill = reservationStatusPill(r, serverNow);
                        const cleanPastDate = formatYMD(r.session_date || r.session?.session_date);
                        const dateShort = formatDateShort(cleanPastDate);
                        const isSelected = selectedDesktopRes?.booking_ref === r.booking_ref;
                        return (
                          <Card
                            key={r.booking_ref}
                            gap={4}
                            className={`opacity-[.88] cursor-pointer transition ${
                              isSelected ? 'border-sg-brown bg-sg-selected opacity-100' : 'hover:border-sg-brown'
                            }`}
                            onClick={() => setDesktopSelectedRef(r.booking_ref)}
                          >
                            <div className="flex justify-between items-center">
                              <span className="font-num font-bold text-[14px] text-sg-ink">{dateShort}</span>
                              <Pill variant={pill.variant}>{pill.text}</Pill>
                            </div>
                            <div className="sg-small">{r.start_time} 到 {r.end_time} · {r.pax} 位</div>
                          </Card>
                        );
                      })}
                      {filteredPastList.length > pastLimit && (
                        <Button
                          variant="text"
                          size="sm"
                          onClick={() => setPastLimit((prev) => prev + 10)}
                          className="justify-self-center text-sg-brown font-bold"
                        >
                          看更多
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                {/* Desktop Right Sticky Detail Pane */}
                {selectedDesktopRes && (() => {
                  const r = selectedDesktopRes;
                  const pill = reservationStatusPill(r, serverNow);
                  const cleanResDate = formatYMD(r.session_date || r.session?.session_date);
                  const resParts = cleanResDate ? cleanResDate.split('-') : [];
                  const monthDay = resParts.length === 3 ? `${resParts[1]}/${resParts[2]}` : cleanResDate;
                  const weekday = cleanResDate ? `週${weekdayChar(cleanResDate)}` : '';
                  const dateShort = formatDateShort(cleanResDate);
                  const boards = r.equipments || [];
                  const hasBoards = boards.some((e) => e.equipment_id !== 'bring_own');
                  const { endDt } = resolveReservationWindow(r);
                  const canAddon = !r.is_self_service && r.status !== 'cancelled' && serverNow.getTime() < endDt.getTime() - 120 * 60 * 1000;
                  const isEndedRes = r.status === 'cancelled' || serverNow.getTime() >= endDt.getTime();

                  return (
                    <div className="col-span-7 sticky top-24 min-w-0">
                      <Card gap={12}>
                        <div className="flex justify-between items-center">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <Pill variant={pill.variant}>{pill.text}</Pill>
                            {r.is_self_service && (
                              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-sg-honey-soft text-sg-honey-ink border border-sg-honey">
                                半自助
                              </span>
                            )}
                          </div>
                          <span className="font-num sg-small">{formatBookingRef(r.booking_ref)}</span>
                        </div>

                        <div className="flex items-baseline">
                          <span className="font-num font-extrabold text-[28px] leading-[1.2] text-sg-ink mr-2">
                            {monthDay}
                          </span>
                          <span className="font-body text-[15px] font-bold text-sg-ink">
                            {weekday}
                          </span>
                        </div>

                        <div className="grid gap-1.5 text-[14px]">
                          <KV label="時段" value={<b>{r.start_time} 到 {r.end_time}{r.is_unlimited ? '（不限時）' : ''}</b>} />
                          <KV label="人數" value={<b>{r.pax} 位</b>} />
                          <KV label={r.is_paid ? '金額（已付款）' : '預估金額'} value={<b className="font-num">{formatMoney(r.total_amount)}</b>} />
                        </div>

                        {!isEndedRes && canAddon && (
                          <div className="flex items-center gap-2 rounded-[12px] bg-sg-bg p-[10px]">
                            <Grid className="w-[18px] h-[18px] text-sg-muted shrink-0" />
                            <div className="text-[13px] flex-1 text-sg-ink">
                              {!hasBoards
                                ? '尚未加租智能板'
                                : boards
                                    .filter((e) => e.equipment_id !== 'bring_own')
                                    .map((e) => {
                                      const name = shortBoardName(e.equipment_name_snapshot || e.name || '智能板');
                                      const { timeStr } = formatBoardDetails(e, r.start_time || r.session?.start_time, discountConfig);
                                      return `${name} ×${e.quantity || 1} · ${timeStr}`;
                                    })
                                    .join('、')}
                            </div>
                            <Button
                              variant="text"
                              size="sm"
                              onClick={() => setActiveAddonRes(r)}
                              className="text-sg-brown font-bold"
                            >
                              {hasBoards ? '修改' : '加租'}
                            </Button>
                          </div>
                        )}

                        {r.status !== 'cancelled' && (
                          isTodayReservation(r, serverNow) && r.is_self_service ? (
                            <div className="grid gap-2">
                              {(r.prepay?.status === 'reported_pending_verify' || r.prepay?.status === 'mismatch') && (
                                <StoreContactCard
                                  urgent
                                  title="今天還沒完成對帳，報到機不會開門"
                                  message="請先用 LINE 或電話聯絡我們"
                                  globalSettings={globalSettings}
                                />
                              )}
                              {r.prepay?.status === 'pending_payment' && (
                                <PrepayTransferCard reservation={r} onReported={fetchReservations} />
                              )}
                              {r.prepay?.status === 'reported_pending_verify' && (
                                editingPrepayLast5[r.booking_ref] ? (
                                  <PrepayTransferCard
                                    mode="edit"
                                    reservation={r}
                                    onReported={async () => {
                                      setEditingPrepayLast5((prev) => ({ ...prev, [r.booking_ref]: false }));
                                      await fetchReservations();
                                    }}
                                    onCancelEdit={() => setEditingPrepayLast5((prev) => ({ ...prev, [r.booking_ref]: false }))}
                                  />
                                ) : (
                                  <div
                                    data-testid={`list-prepay-reported-${r.booking_ref}`}
                                    className="rounded-[12px] border border-sg-honey bg-sg-honey-soft px-3 py-2.5 text-[13px] text-sg-ink grid gap-1"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="font-bold">已回報，等店員對帳</div>
                                      <button
                                        type="button"
                                        data-testid={`edit-prepay-last5-${r.booking_ref}`}
                                        onClick={() => setEditingPrepayLast5((prev) => ({ ...prev, [r.booking_ref]: true }))}
                                        className="text-[12px] font-bold text-sg-brown underline shrink-0"
                                      >
                                        修改末五碼
                                      </button>
                                    </div>
                                    <div className="text-[12px] text-sg-muted">
                                      帳號末五碼 <span className="font-num font-bold text-sg-ink">{r.prepay.remittance_last5}</span> · 對帳沒完成前，報到機不會開門
                                    </div>
                                  </div>
                                )
                              )}
                              {r.prepay?.status === 'mismatch' && (
                                <div data-testid={`list-prepay-mismatch-${r.booking_ref}`} className="grid gap-2">
                                  <PrepayTransferCard mode="edit" reservation={r} onReported={fetchReservations} />
                                </div>
                              )}
                              {r.prepay?.status === 'pay_at_store' && (
                                <div
                                  data-testid={`list-prepay-pay-at-store-${r.booking_ref}`}
                                  className="rounded-[12px] border border-sky-200 bg-sky-50 px-3 py-2 text-[13px] text-sky-900 font-bold"
                                >
                                  當天現場現金結帳 · 現場應付現金 {formatMoney(r.prepay.amount_due ?? r.total_amount ?? 0)}
                                </div>
                              )}
                              {isSelfEntryCleared(r) && (
                                <EntryPassCard
                                  bookingRef={r.booking_ref}
                                  reservation={r}
                                  customerPhone={user?.phone || r.customer_phone}
                                  globalSettings={globalSettings}
                                  onCheckInSuccess={fetchReservations}
                                  onRefreshParent={() => fetchReservations({ silent: true })}
                                  onCopyCompanionGuide={handleCopyCompanionGuide}
                                />
                              )}
                            </div>
                          ) : (
                            <div className="grid gap-2">
                              {r.is_self_service && r.prepay && (
                                <>
                                  {r.prepay.status === 'pending_payment' && (
                                    <PrepayTransferCard reservation={r} onReported={fetchReservations} />
                                  )}
                                  {r.prepay.status === 'reported_pending_verify' && (
                                    editingPrepayLast5[r.booking_ref] ? (
                                      <PrepayTransferCard
                                        mode="edit"
                                        reservation={r}
                                        onReported={async () => {
                                          setEditingPrepayLast5((prev) => ({ ...prev, [r.booking_ref]: false }));
                                          await fetchReservations();
                                        }}
                                        onCancelEdit={() => setEditingPrepayLast5((prev) => ({ ...prev, [r.booking_ref]: false }))}
                                      />
                                    ) : (
                                      <div
                                        data-testid={`list-prepay-reported-${r.booking_ref}`}
                                        className="rounded-[12px] border border-sg-honey bg-sg-honey-soft px-3 py-2.5 text-[13px] text-sg-ink grid gap-1"
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <div className="font-bold">已回報，等店員對帳</div>
                                          <button
                                            type="button"
                                            data-testid={`edit-prepay-last5-${r.booking_ref}`}
                                            onClick={() => setEditingPrepayLast5((prev) => ({ ...prev, [r.booking_ref]: true }))}
                                            className="text-[12px] font-bold text-sg-brown underline shrink-0"
                                          >
                                            修改末五碼
                                          </button>
                                        </div>
                                        <div className="text-[12px] text-sg-muted">
                                          帳號末五碼 <span className="font-num font-bold text-sg-ink">{r.prepay.remittance_last5}</span> · 對帳沒完成前，報到機不會開門
                                        </div>
                                      </div>
                                    )
                                  )}
                                  {r.prepay.status === 'mismatch' && (
                                    <div data-testid={`list-prepay-mismatch-${r.booking_ref}`} className="grid gap-2">
                                      <PrepayTransferCard mode="edit" reservation={r} onReported={fetchReservations} />
                                    </div>
                                  )}
                                  {r.prepay.status === 'pay_at_store' && (
                                    <div
                                      data-testid={`list-prepay-pay-at-store-${r.booking_ref}`}
                                      className="rounded-[12px] border border-sky-200 bg-sky-50 px-3 py-2.5 text-[13px] text-sg-ink grid gap-0.5"
                                    >
                                      <div className="font-bold text-sky-900">
                                        當天現場現金結帳 · 現場應付現金 {formatMoney(r.prepay.amount_due ?? r.total_amount ?? 0)}
                                      </div>
                                      <div className="text-[12px] text-sg-muted">
                                        免匯款 · 當天 {r.self_info?.open_at || ''} 起可憑進場 QR 或手機號碼報到，現場現金結帳
                                      </div>
                                    </div>
                                  )}
                                  {r.prepay.status === 'verified' && (
                                    <div
                                      data-testid={`list-prepay-verified-${r.booking_ref}`}
                                      className="rounded-[12px] border border-sg-sage/50 bg-sg-sage-soft px-3 py-2.5 text-[13px] text-sg-ink grid gap-0.5"
                                    >
                                      <div className="font-bold text-sg-sage-ink">付款已確認 · 當天 {r.self_info?.open_at || ''} 起可進場</div>
                                      <div className="text-[12px] text-sg-muted">
                                        預約 {r.start_time} 開始，最早可提前 {r.self_info?.early_minutes ?? 30} 分鐘。進場 QR 到時候會出現在這裡。
                                      </div>
                                    </div>
                                  )}
                                </>
                              )}
                              {!isEndedRes && !r.is_self_service && (
                                <Button
                                  variant="primary"
                                  size="sm"
                                  icon={<QrCode className="w-4 h-4" />}
                                  onClick={() =>
                                    setActiveBarcodeData({
                                      ref: r.booking_ref,
                                      summary: `${dateShort} ${r.start_time} 到 ${r.end_time} · ${r.pax} 位`,
                                    })
                                  }
                                  className="w-full"
                                >
                                  出示到店 QR
                                </Button>
                              )}
                            </div>
                          )
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-sg-line">
                          {r.status !== 'cancelled' && (
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                variant="secondary"
                                size="sm"
                                data-testid="copy-companion-guide-btn"
                                icon={<Copy className="w-4 h-4" />}
                                onClick={() => handleCopyCompanionGuide(r)}
                              >
                                複製給同行友人的進場指南
                              </Button>
                              <a
                                href={buildLineShareUrl(buildCompanionGuideText(r, globalSettings))}
                                target="_blank"
                                rel="noopener noreferrer"
                                data-testid="companion-line-share-btn"
                                className="min-h-[38px] rounded-[12px] bg-[#085E2B] hover:bg-[#054921] text-white text-[13px] font-bold px-3.5 py-1.5 inline-flex items-center justify-center gap-1.5 no-underline"
                              >
                                <Share2 className="w-4 h-4 shrink-0" />
                                <span>用 LINE 傳給同行友人</span>
                              </a>
                            </div>
                          )}
                          <Button
                            variant="text"
                            size="sm"
                            onClick={() => navigate(`/history?tab=bookings&ref=${r.booking_ref}`)}
                            className="text-sg-brown font-bold ml-auto"
                          >
                            完整詳情與取消 ›
                          </Button>
                        </div>
                      </Card>
                    </div>
                  );
                })()}
              </div>
            ) : (
              <>
                {/* Upcoming bookings */}
                {upcomingList.map((r, idx) => {
                  const pill = reservationStatusPill(r, serverNow);
                  const cleanResDate = formatYMD(r.session_date || r.session?.session_date);
                  const resParts = cleanResDate ? cleanResDate.split('-') : [];
                  const monthDay = resParts.length === 3 ? `${resParts[1]}/${resParts[2]}` : cleanResDate;
                  const weekday = cleanResDate ? `週${weekdayChar(cleanResDate)}` : '';
                  const dateShort = formatDateShort(cleanResDate);
                  const timeDesc = `${r.start_time} 到 ${r.end_time} · ${r.pax} 位 · ${formatMoney(r.total_amount)}`;
                  const boards = r.equipments || [];
                  const hasBoards = boards.some((e) => e.equipment_id !== 'bring_own');

                  // Check if can add/modify smart board
                  const { endDt } = resolveReservationWindow(r);
                  const canAddon = !r.is_self_service && serverNow.getTime() < endDt.getTime() - 120 * 60 * 1000;

                  const isNearest = idx === 0;

                  return (
                    <Card
                      key={r.booking_ref}
                      gap={10}
                      className="cursor-pointer active:scale-[0.99] transition hover:border-sg-brown select-none"
                      onClick={() => navigate(`/history?tab=bookings&ref=${r.booking_ref}`)}
                    >
                      {/* Top row */}
                      <div className="flex justify-between items-center">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Pill variant={pill.variant}>{pill.text}</Pill>
                          {r.is_self_service && (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-sg-honey-soft text-sg-honey-ink border border-sg-honey">
                              半自助
                            </span>
                          )}
                        </div>
                        <span className="font-num sg-small">{formatBookingRef(r.booking_ref)}</span>
                      </div>

                      {/* Date & Time */}
                      <div className="text-left group">
                        <div className="flex items-baseline">
                          <span className="font-num font-extrabold text-[26px] leading-[1.2] text-sg-ink mr-2 group-hover:text-sg-brown transition">
                            {monthDay}
                          </span>
                          <span className="font-body text-[15px] font-bold text-sg-ink">
                            {weekday}
                          </span>
                        </div>
                        <div className="text-[14px] text-sg-muted mt-[2px]">
                          {timeDesc}
                        </div>
                      </div>

                      {/* Smart board row */}
                      {canAddon && (
                        <div
                          className="flex items-center gap-2 rounded-[12px] bg-sg-bg p-[10px]"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Grid className="w-[18px] h-[18px] text-sg-muted shrink-0" />
                          <div className="text-[13px] flex-1 text-sg-ink">
                            {!hasBoards ? (
                              '尚未加租智能板'
                            ) : (() => {
                              const filteredBoards = boards.filter((e) => e.equipment_id !== 'bring_own');
                              const totalCount = filteredBoards.reduce((sum, e) => sum + (e.quantity || 1), 0);
                              if (totalCount >= 3) {
                                return <span>智能板 {totalCount} 台</span>;
                              }
                              return (
                                <span>
                                  {filteredBoards
                                    .map((e) => {
                                      const name = shortBoardName(e.equipment_name_snapshot || e.name || '智能板');
                                      const { timeStr, discountNote } = formatBoardDetails(e, r.start_time || r.session?.start_time, discountConfig);
                                      return `${name} ×${e.quantity || 1} · ${timeStr}${discountNote ? `（${discountNote}）` : ''}`;
                                    })
                                    .join('、')}
                                </span>
                              );
                            })()}
                          </div>
                          <Button
                            variant="text"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveAddonRes(r);
                            }}
                            className="text-sg-brown font-bold"
                          >
                            {hasBoards ? '修改' : '加租'}
                          </Button>
                        </div>
                      )}

                      {/* Self-service for today: EntryPassCard */}
                      {r.is_self_service && isTodayReservation(r, serverNow) && r.status !== 'cancelled' ? (
                        <div className="grid gap-2" onClick={(e) => e.stopPropagation()}>
                          {(r.prepay?.status === 'reported_pending_verify' || r.prepay?.status === 'mismatch') && (
                            <StoreContactCard
                              urgent
                              title="今天還沒完成對帳，報到機不會開門"
                              message="請先用 LINE 或電話聯絡我們"
                              globalSettings={globalSettings}
                            />
                          )}
                          {r.prepay?.status === 'pending_payment' && (
                            <PrepayTransferCard reservation={r} onReported={fetchReservations} />
                          )}
                          {r.prepay?.status === 'reported_pending_verify' && (
                            editingPrepayLast5[r.booking_ref] ? (
                              <PrepayTransferCard
                                mode="edit"
                                reservation={r}
                                onReported={async () => {
                                  setEditingPrepayLast5((prev) => ({ ...prev, [r.booking_ref]: false }));
                                  await fetchReservations();
                                }}
                                onCancelEdit={() => setEditingPrepayLast5((prev) => ({ ...prev, [r.booking_ref]: false }))}
                              />
                            ) : (
                              <div
                                data-testid={`list-prepay-reported-${r.booking_ref}`}
                                className="rounded-[12px] border border-sg-honey bg-sg-honey-soft px-3 py-2.5 text-[13px] text-sg-ink grid gap-1"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="font-bold">已回報，等店員對帳</div>
                                  <button
                                    type="button"
                                    data-testid={`edit-prepay-last5-${r.booking_ref}`}
                                    onClick={() => setEditingPrepayLast5((prev) => ({ ...prev, [r.booking_ref]: true }))}
                                    className="text-[12px] font-bold text-sg-brown underline shrink-0"
                                  >
                                    修改末五碼
                                  </button>
                                </div>
                                <div className="text-[12px] text-sg-muted">
                                  帳號末五碼 <span className="font-num font-bold text-sg-ink">{r.prepay.remittance_last5}</span> · 對帳沒完成前，報到機不會開門
                                </div>
                              </div>
                            )
                          )}
                          {r.prepay?.status === 'mismatch' && (
                            <div
                              data-testid={`list-prepay-mismatch-${r.booking_ref}`}
                              className="grid gap-2"
                            >
                              <PrepayTransferCard mode="edit" reservation={r} onReported={fetchReservations} />
                            </div>
                          )}
                          {r.prepay?.status === 'pay_at_store' && (
                            <div
                              data-testid={`list-prepay-pay-at-store-${r.booking_ref}`}
                              className="rounded-[12px] border border-sky-200 bg-sky-50 px-3 py-2 text-[13px] text-sky-900 font-bold"
                            >
                              當天現場現金結帳 · 現場應付現金 {formatMoney(r.prepay.amount_due ?? r.total_amount ?? 0)}
                            </div>
                          )}
                          {isSelfEntryCleared(r) && (
                            <EntryPassCard
                              bookingRef={r.booking_ref}
                              reservation={r}
                              customerPhone={user?.phone || r.customer_phone}
                              globalSettings={globalSettings}
                              onCheckInSuccess={fetchReservations}
                              onRefreshParent={() => fetchReservations({ silent: true })}
                              onCopyCompanionGuide={handleCopyCompanionGuide}
                            />
                          )}
                        </div>
                      ) : (
                        <>
                          {/* Self-service prepay state for non-today (P4a / P4b / P4c / verified) */}
                          {r.is_self_service && r.prepay && (
                            <div className="grid gap-2" onClick={(e) => e.stopPropagation()}>
                              {r.prepay.status === 'pending_payment' && (
                                <PrepayTransferCard reservation={r} onReported={fetchReservations} />
                              )}
                              {r.prepay.status === 'reported_pending_verify' && (
                                editingPrepayLast5[r.booking_ref] ? (
                                  <PrepayTransferCard
                                    mode="edit"
                                    reservation={r}
                                    onReported={async () => {
                                      setEditingPrepayLast5((prev) => ({ ...prev, [r.booking_ref]: false }));
                                      await fetchReservations();
                                    }}
                                    onCancelEdit={() => setEditingPrepayLast5((prev) => ({ ...prev, [r.booking_ref]: false }))}
                                  />
                                ) : (
                                  <div
                                    data-testid={`list-prepay-reported-${r.booking_ref}`}
                                    className="rounded-[12px] border border-sg-honey bg-sg-honey-soft px-3 py-2.5 text-[13px] text-sg-ink grid gap-1"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="font-bold">已回報，等店員對帳</div>
                                      <button
                                        type="button"
                                        data-testid={`edit-prepay-last5-${r.booking_ref}`}
                                        onClick={() => setEditingPrepayLast5((prev) => ({ ...prev, [r.booking_ref]: true }))}
                                        className="text-[12px] font-bold text-sg-brown underline shrink-0"
                                      >
                                        修改末五碼
                                      </button>
                                    </div>
                                    <div className="text-[12px] text-sg-muted">
                                      帳號末五碼 <span className="font-num font-bold text-sg-ink">{r.prepay.remittance_last5}</span> · 對帳沒完成前，報到機不會開門
                                    </div>
                                  </div>
                                )
                              )}
                              {r.prepay.status === 'mismatch' && (
                                <div
                                  data-testid={`list-prepay-mismatch-${r.booking_ref}`}
                                  className="grid gap-2"
                                >
                                  <PrepayTransferCard mode="edit" reservation={r} onReported={fetchReservations} />
                                  <StoreContactCard
                                    title="匯款金額和預約金額不同"
                                    message="請用 LINE 或電話聯絡我們確認"
                                    globalSettings={globalSettings}
                                  />
                                </div>
                              )}
                              {r.prepay.status === 'pay_at_store' && (
                                <div
                                  data-testid={`list-prepay-pay-at-store-${r.booking_ref}`}
                                  className="rounded-[12px] border border-sky-200 bg-sky-50 px-3 py-2.5 text-[13px] text-sg-ink grid gap-0.5"
                                >
                                  <div className="font-bold text-sky-900">
                                    當天現場現金結帳 · 現場應付現金 {formatMoney(r.prepay.amount_due ?? r.total_amount ?? 0)}
                                  </div>
                                  <div className="text-[12px] text-sg-muted">
                                    免匯款 · 當天 {r.self_info?.open_at || ''} 起可憑進場 QR 或手機號碼報到，現場現金結帳
                                  </div>
                                </div>
                              )}
                              {r.prepay.status === 'verified' && (
                                <div
                                  data-testid={`list-prepay-verified-${r.booking_ref}`}
                                  className="rounded-[12px] border border-sg-sage/50 bg-sg-sage-soft px-3 py-2.5 text-[13px] text-sg-ink grid gap-0.5"
                                >
                                  <div className="font-bold text-sg-sage-ink">付款已確認 · 當天 {r.self_info?.open_at || ''} 起可進場</div>
                                  <div className="text-[12px] text-sg-muted">
                                    預約 {r.start_time} 開始，最早可提前 {r.self_info?.early_minutes ?? 30} 分鐘。進場 QR 到時候會出現在這裡。
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Barcode button (normal day) or dynamic QR reminder (self-service non-today) */}
                          {r.is_self_service ? (
                            <div className="text-[12px] text-sg-muted pt-0.5">
                              當天這裡會出現動態進場 QR，截圖無效
                            </div>
                          ) : (
                            <Button
                              variant={isNearest ? 'primary' : 'secondary'}
                              size="sm"
                              icon={<QrCode className="w-4 h-4" />}
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveBarcodeData({
                                  ref: r.booking_ref,
                                  summary: `${dateShort} ${r.start_time} 到 ${r.end_time} · ${r.pax} 位`,
                                });
                              }}
                              className="w-full mt-1"
                            >
                              出示到店 QR
                            </Button>
                          )}
                        </>
                      )}

                      {/* Link to details and cancel */}
                      <div className="flex justify-end pt-0.5">
                        <span className="text-[13px] font-bold text-sg-brown hover:underline inline-flex items-center">
                          詳情與取消 ›
                        </span>
                      </div>
                    </Card>
                  );
                })}

                {/* Past Bookings */}
                {pastList.length > 0 && (
                  <div className="grid gap-2 mt-4">
                    <div className="sg-small px-1">過去的預約</div>

                    {reservations.length > 10 && (
                      <div className="flex items-center gap-2 rounded-[12px] border border-sg-line bg-sg-paper px-3 py-2">
                        <Search className="w-4 h-4 text-sg-muted shrink-0" />
                        <input
                          type="text"
                          value={resSearch}
                          onChange={(e) => setResSearch(e.target.value)}
                          placeholder="搜尋日期或預約編號"
                          className="w-full bg-transparent text-[14px] text-sg-ink placeholder:text-sg-full focus:outline-none"
                        />
                      </div>
                    )}

                    {filteredPastList.slice(0, pastLimit).map((r) => {
                      const pill = reservationStatusPill(r, serverNow);
                      const cleanPastDate = formatYMD(r.session_date || r.session?.session_date);
                      const dateShort = formatDateShort(cleanPastDate);
                      const timeDesc = `${r.start_time} 到 ${r.end_time} · ${r.pax} 位`;

                      return (
                        <Card
                          key={r.booking_ref}
                          gap={4}
                          className="opacity-[.85] cursor-pointer hover:border-sg-brown transition"
                          onClick={() => navigate(`/history?tab=bookings&ref=${r.booking_ref}`)}
                        >
                          <div className="flex justify-between items-center">
                            <span className="font-num font-bold text-[14px] text-sg-ink">
                              {dateShort}
                            </span>
                            <Pill variant={pill.variant}>{pill.text}</Pill>
                          </div>
                          <div className="sg-small">{timeDesc}</div>
                        </Card>
                      );
                    })}

                    {filteredPastList.length > pastLimit && (
                      <Button
                        variant="text"
                        size="sm"
                        onClick={() => setPastLimit((prev) => prev + 10)}
                        className="justify-self-center text-sg-brown font-bold"
                      >
                        看更多
                      </Button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* -------------------------------------------------------- */}
        {/* TAB 2: ORDERS */}
        {/* -------------------------------------------------------- */}
        {activeTab === 'orders' && (
          <div className="grid gap-3">
            {loadingOrders ? (
              <div className="py-12 flex justify-center">
                <BeadLoader />
              </div>
            ) : orders.length === 0 ? (
              <EmptyState
                title="還沒有預購"
                actionLabel="去逛商城"
                onAction={() => navigate('/shop')}
              />
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
              {orders.map((o) => {
                const statusInfo = getOrderStatusInfo(o);
                const firstItem = (o.items && o.items[0]) || {};
                const firstItemName = firstItem.product_name_snapshot || firstItem.product_name;
                const otherCount = (o.items?.length || 1) - 1;
                const itemSummary = firstItemName
                  ? `${firstItemName}${otherCount > 0 ? ` 等 ${otherCount + 1} 項` : ''}`
                  : '預購商品';
                const totalAmount = o.total_amount || 0;
                const depositRequired = o.deposit_required || 0;
                const paidAmount = o.paid_amount || 0;
                const depositRemain = Math.max(0, depositRequired - paidAmount);

                const paymentInfo = o.payment_info || {
                  needs_payment: o.payment_method_code !== 'onsite',
                  method_type: null,
                  bank_label: '',
                  account: o.assigned_pool_account || o.selected_bank_info || null,
                  payment_url: o.assigned_pool_url || null,
                  instructions: null,
                  require_last5: o.payment_method_code !== 'onsite',
                  account_missing: false,
                };
                const isCancelledOrder = o.order_status === 'cancelled';
                const isVerifiedUnpaidOrder = !isCancelledOrder && o.payment_status === 'verified_unpaid';
                const isVerifiedOrder =
                  !isCancelledOrder &&
                  (o.payment_status === 'deposit_verified' ||
                    o.payment_status === 'fully_paid');
                const isPendingPayment =
                  !isCancelledOrder &&
                  (o.payment_status === 'pending_payment' ||
                    o.payment_status === 'reported_pending_verify');
                const isTransfer = Boolean(paymentInfo.needs_payment);
                const safeOrderPaymentUrl = safeHttpUrl(paymentInfo.payment_url);
                const safeOrderLineUrl = safeOfficialLineUrl || safeHttpUrl(globalSettings?.line_button_url);

                const deadlineStr = o.payment_deadline ? formatDateTime(o.payment_deadline, 'MM/dd HH:mm') : '';

                const hasReportedLast5 = !!o.remittance_last5;
                const isEditingLast5 = editingRemittance[o.id];

                return (
                  <Card key={o.id} gap={10}>
                    {/* 1. Header */}
                    <div className="flex justify-between items-center">
                      <span className="font-num sg-small">{o.order_ref || o.order_number || o.id}</span>
                      <Pill variant={statusInfo.pill.variant}>{statusInfo.pill.text}</Pill>
                    </div>

                    {/* 2. Product name & summary */}
                    <div>
                      <div className="text-[15px] font-bold text-sg-ink">
                        {itemSummary}
                      </div>
                      <div className="sg-small mt-0.5">
                        ×{o.items?.reduce((a, b) => a + (b.quantity || 1), 0) || 1} · 總額 {formatMoney(totalAmount)} · 訂金 {formatMoney(depositRequired)}
                        {(o.delivery_method === 'shipping' || o.shipping_method === 'DELIVERY') && ' · 宅配'}
                      </div>
                    </div>

                    {/* 3. StepIndicator */}
                    <StepIndicator
                      steps={ORDER_PROGRESS_STEPS}
                      currentStep={statusInfo.step}
                      className="my-1"
                    />

                    {/* 4. Payment Box */}
                    {isCancelledOrder && (
                      <div className="rounded-[12px] bg-sg-bg px-3 py-2 text-[12px] font-bold text-sg-muted">
                        已取消
                      </div>
                    )}
                    {isVerifiedUnpaidOrder && (
                      <div
                        data-testid={`shop-order-unpaid-notice-${o.id}`}
                        className="rounded-[12px] bg-rose-50 border border-rose-200 px-3 py-2.5 space-y-2"
                      >
                        <div className="text-[12px] font-bold text-rose-800">
                          店家查無匯款，請聯繫店家
                        </div>
                        {safeOfficialLineUrl && (
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<MessageCircle className="w-4 h-4" />}
                            onClick={() => window.open(safeOfficialLineUrl, '_blank', 'noopener,noreferrer')}
                            className="w-full"
                          >
                            聯繫店家 LINE
                          </Button>
                        )}
                      </div>
                    )}
                    {isVerifiedOrder && isTransfer && (
                      <div className="rounded-[12px] bg-sg-bg px-3 py-2 text-[12px] font-bold text-sg-sage-ink">
                        已核對{o.remittance_last5 ? `（匯款末五碼 ${o.remittance_last5}）` : ''}
                      </div>
                    )}
                    {isPendingPayment && !isTransfer && (
                      <div className="rounded-[12px] bg-sg-bg px-3 py-[10px] text-[13px] font-bold text-sg-ink">
                        到店付款，不用先匯款
                      </div>
                    )}
                    {isPendingPayment && isTransfer && (
                      <div className="grid gap-[6px] rounded-[12px] bg-sg-bg px-3 py-[10px]">
                        <div className="text-[13px] font-bold text-sg-ink">
                          {deadlineStr ? `請在 ${deadlineStr} 前完成付款 ${formatMoney(depositRemain)}` : `請盡快完成付款 ${formatMoney(depositRemain)}`}
                        </div>

                        {paymentInfo.account_missing ? (
                          <div className="rounded-[10px] bg-sg-danger-soft border border-sg-danger/30 px-3 py-2 text-[12px] font-bold text-sg-danger grid gap-2">
                            <div>這筆訂單還沒有收款帳號，請先不要匯款，傳 LINE 給我們</div>
                            {safeOrderLineUrl && (
                              <Button
                                variant="secondary"
                                size="sm"
                                icon={<MessageCircle className="w-4 h-4" />}
                                onClick={() => window.open(safeOrderLineUrl, '_blank', 'noopener,noreferrer')}
                                className="w-full"
                              >
                                傳 LINE 給我們
                              </Button>
                            )}
                          </div>
                        ) : (
                          <>
                            {paymentInfo.account && (
                              <div className="grid gap-1">
                                <div className="flex justify-between items-center gap-2">
                                  <div className="min-w-0">
                                    {paymentInfo.bank_label && (
                                      <div className="sg-small">{paymentInfo.bank_label}</div>
                                    )}
                                    <div className="font-num text-[14px] font-bold text-sg-ink tracking-wide break-all">
                                      {paymentInfo.account}
                                    </div>
                                  </div>
                                  <Button
                                    variant="text"
                                    size="sm"
                                    icon={<Copy className="w-4 h-4" />}
                                    onClick={() => handleCopyAccount(paymentInfo.account)}
                                    className="text-sg-brown font-bold shrink-0"
                                  >
                                    複製
                                  </Button>
                                </div>
                                {safeOrderPaymentUrl && (
                                  <a
                                    href={safeOrderPaymentUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[12px] font-bold text-sg-brown underline"
                                  >
                                    開啟付款連結 →
                                  </a>
                                )}
                              </div>
                            )}
                            {paymentInfo.instructions && (
                              <div className="text-[12.5px] text-sg-ink whitespace-pre-line">
                                {paymentInfo.instructions}
                              </div>
                            )}
                          </>
                        )}

                        {/* Last 5 digits row */}
                        {!paymentInfo.account_missing && paymentInfo.require_last5 && (
                          hasReportedLast5 && !isEditingLast5 ? (
                            <div className="flex items-center justify-between text-[12px] text-sg-sage-ink font-bold pt-1">
                              <span>已回報末五碼 {o.remittance_last5}，等待店家確認</span>
                              <Button
                                variant="text"
                                size="sm"
                                onClick={() => setEditingRemittance((prev) => ({ ...prev, [o.id]: true }))}
                                className="text-[12px] text-sg-muted"
                              >
                                修改
                              </Button>
                            </div>
                          ) : (
                            <div className="flex gap-[6px] pt-1">
                              <input
                                type="text"
                                inputMode="numeric"
                                maxLength={5}
                                value={remittanceInputs[o.id] || ''}
                                onChange={(e) =>
                                  setRemittanceInputs((prev) => ({
                                    ...prev,
                                    [o.id]: e.target.value.replace(/\D/g, '').slice(0, 5),
                                  }))
                                }
                                placeholder="匯款帳號末五碼"
                                className="flex-1 min-w-0 rounded-[10px] border-[1.5px] border-sg-line bg-sg-paper px-3 py-[6px] text-[16px] text-sg-ink placeholder:text-sg-full focus:border-sg-brown focus:outline-none"
                              />
                              <Button
                                variant="secondary"
                                size="sm"
                                loading={reportingRemittance[o.id]}
                                onClick={() => handleReportRemittance(o.id)}
                                className="min-h-[44px] px-4"
                              >
                                回報
                              </Button>
                            </div>
                          )
                        )}

                        {/* LINE verify button */}
                        {!paymentInfo.account_missing && safeOrderLineUrl && (
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<MessageCircle className="w-4 h-4" />}
                            onClick={() => window.open(safeOrderLineUrl, '_blank', 'noopener,noreferrer')}
                            className="w-full mt-1"
                          >
                            傳 LINE 給我們對帳
                          </Button>
                        )}
                      </div>
                    )}

                    {/* 5. Estimated Arrival */}
                    {!isCancelledOrder && o.estimated_arrival && (
                      <div className="flex items-center gap-[6px] sg-small">
                        <Clock className="w-[15px] h-[15px] text-sg-muted shrink-0" />
                        <span>{o.estimated_arrival}</span>
                      </div>
                    )}

                    {/* 6. Wish notes */}
                    {o.wish_note && (
                      <div className="sg-small">
                        許願款式：{o.wish_note}
                      </div>
                    )}
                    {o.wish_reply && (
                      <SoftBox>
                        店家回覆：{o.wish_reply}
                      </SoftBox>
                    )}
                  </Card>
                );
              })}
              </div>
            )}
          </div>
        )}

        {/* -------------------------------------------------------- */}
        {/* TAB 3: PASSES */}
        {/* -------------------------------------------------------- */}
        {activeTab === 'passes' && (
          <div className="grid gap-3">
            {loadingPasses ? (
              <div className="py-12 flex justify-center">
                <BeadLoader />
              </div>
            ) : passes.length === 0 ? (
              <>
                <EmptyState
                  title="還沒有卡券"
                  description="購買套裝或參加活動送的卡券會出現在這裡"
                />
                <StoreContactCard
                  title="怎麼購買卡券"
                  message="計次卡與套裝卡券採門市購買或官方 LINE 開通，歡迎到店詢問或傳 LINE 聯絡我們"
                  globalSettings={globalSettings}
                />
              </>
            ) : (
              <>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
                {passes.map((p) => {
                  const displayStatus =
                    p.display_status ||
                    (p.status === 'REVOKED'
                      ? 'revoked'
                      : p.payment_status === 'pending_payment'
                      ? 'unpaid'
                      : p.status === 'EXPIRED'
                      ? 'expired'
                      : p.status === 'EXHAUSTED'
                      ? 'used_up'
                      : 'usable');
                  const isUsable = displayStatus === 'usable';
                  const isPunchCard = p.pass_type === 'PUNCH_CARD';
                  const totalQuota = p.total_quota || 0;
                  const remainingQuota = p.remaining_quota || 0;

                  // Status pill calculation (Round 50 Item 4)
                  let pillVariant = 'full';
                  let pillText = '已用完';
                  if (displayStatus === 'usable') {
                    if (p.expires_at) {
                      const expDt = new Date(p.expires_at);
                      const diffDays = Math.ceil((expDt.getTime() - serverNow.getTime()) / (1000 * 60 * 60 * 24));
                      if (diffDays <= 14 && diffDays >= 0) {
                        pillVariant = 'low';
                        pillText = `剩 ${diffDays} 天`;
                      } else {
                        pillVariant = 'ok';
                        pillText = '可使用';
                      }
                    } else {
                      pillVariant = 'ok';
                      pillText = '可使用';
                    }
                  } else if (displayStatus === 'unpaid') {
                    pillVariant = 'low';
                    pillText = '待付款';
                  } else if (displayStatus === 'expired') {
                    pillText = '已過期';
                  } else if (displayStatus === 'revoked') {
                    pillText = '已停用';
                  }

                  // Details string joined by ·
                  const details = [];
                  if (!p.expires_at) {
                    details.push('無使用期限');
                  } else if (p.pass_type === 'MONTHLY_PASS' || p.pass_type === 'TIME_PASS') {
                    details.push(`${formatDateTime(p.created_at, 'yyyy/MM/dd')} 到 ${formatDateTime(p.expires_at, 'yyyy/MM/dd')}`);
                  } else {
                    details.push(`有效至 ${formatDateTime(p.expires_at, 'yyyy/MM/dd')}`);
                  }

                  if (p.order_product_name) {
                    const prefix = /^[0-9A-Za-z]/.test(p.order_product_name) ? '購買 ' : '購買';
                    details.push(`${prefix}${p.order_product_name}贈送`);
                  } else if (p.order_ref) {
                    details.push('購買商品贈送');
                  }

                  if (p.day_restriction === 'WEEKDAY_ONLY') details.push('僅限平日');
                  if (p.day_restriction === 'WEEKEND_ONLY') details.push('僅限假日');
                  if (p.pass_type === 'DISCOUNT_VOUCHER') details.push('結帳時出示條碼使用');

                  const detailsText = details.join(' · ');
                  const usageList = Array.isArray(p.usage) ? p.usage : [];
                  const isUsageExpanded = Boolean(expandedPassUsage[p.id]);

                  return (
                    <Card key={p.id} gap={8} data-testid={`pass-card-${p.id}`} className={!isUsable ? 'gap-1 opacity-75' : ''}>
                      {/* Top row */}
                      <div className="flex justify-between items-center">
                        <b className="text-[15px] text-sg-ink">{p.plan_name_snapshot || p.name || '卡券'}</b>
                        <Pill variant={pillVariant}>{pillText}</Pill>
                      </div>

                      {/* Punch card beads row */}
                      {isPunchCard && totalQuota <= 20 && totalQuota > 0 && (
                        <div className="flex items-center gap-[6px] my-1 flex-wrap">
                          {Array.from({ length: totalQuota }).map((_, i) => (
                            <span
                              key={i}
                              className={`sg-bead ${i < remainingQuota ? '' : 'sg-bead-empty'}`}
                              style={{
                                '--sg-bead-size': '18px',
                                '--sg-bead-bw': '5px',
                                '--sg-bead-color': i < remainingQuota ? '#8B5B43' : '#E6DDD2',
                              }}
                            />
                          ))}
                          <span className="sg-small ml-[6px]">
                            剩 <b className="font-num text-[15px] text-sg-ink">{remainingQuota}</b> / {totalQuota} 次
                          </span>
                        </div>
                      )}

                      {/* Punch card text fallback */}
                      {isPunchCard && totalQuota > 20 && (
                        <div className="sg-small">
                          剩 <b className="font-num text-[15px] text-sg-ink">{remainingQuota}</b> / {totalQuota} 次
                        </div>
                      )}

                      {/* Details line */}
                      <div className="sg-small">{detailsText}</div>

                      {/* Usable barcode button */}
                      {isUsable && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            setActiveBarcodeData({
                              ref: p.pass_code,
                              isPass: true,
                              passCode: p.pass_code,
                              passName: p.plan_name_snapshot || '卡券',
                            })
                          }
                          className="w-full mt-1"
                        >
                          <QrCode className="w-4 h-4 mr-1" />
                          出示卡券條碼
                        </Button>
                      )}

                      {/* Expandable usage logs */}
                      {usageList.length > 0 && (
                        <div className="pt-1 border-t border-sg-line/60">
                          <button
                            type="button"
                            data-testid={`pass-usage-toggle-${p.id}`}
                            onClick={() =>
                              setExpandedPassUsage((prev) => ({
                                ...prev,
                                [p.id]: !prev[p.id],
                              }))
                            }
                            className="w-full flex items-center justify-between text-[12.5px] font-bold text-sg-brown py-1"
                          >
                            <span>使用紀錄（{usageList.length}）</span>
                            {isUsageExpanded ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </button>
                          {isUsageExpanded && (
                            <div data-testid={`pass-usage-list-${p.id}`} className="grid gap-1.5 pt-1 text-[12px]">
                              {usageList.map((u, idx) => (
                                <div key={idx} className="flex items-center justify-between gap-2 text-sg-ink">
                                  <span>
                                    <span className={u.type === 'restore' ? 'font-bold text-sg-sage-ink' : 'font-bold'}>
                                      {u.type === 'restore' ? `退回 ${u.units} 次` : `扣 ${u.units} 次`}
                                    </span>
                                    {u.booking_ref ? ` · ${formatBookingRef(u.booking_ref)}` : ''}
                                  </span>
                                  <span className="font-num text-sg-muted shrink-0">
                                    {u.at ? formatDateTime(u.at, 'MM/dd HH:mm') : (u.use_date || '')}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </Card>
                  );
                })}
                </div>
                <StoreContactCard
                  title="怎麼購買卡券"
                  message="計次卡與套裝卡券採門市購買或官方 LINE 開通，歡迎到店詢問或傳 LINE 聯絡我們"
                  globalSettings={globalSettings}
                />
              </>
            )}
          </div>
        )}

        {/* 6. Page bottom buttons (all 3 tabs) */}
        <div className="flex items-center justify-center gap-1 sg-small text-sg-muted mt-4">
          {globalSettings?.show_line_button !== false && safeOfficialLineUrl && (
            <>
              <a
                href={safeOfficialLineUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sg-brown font-bold hover:underline inline-flex items-center gap-1"
              >
                加入官方 LINE
                <ExternalLink className="w-[14px] h-[14px]" />
              </a>
              <span>·</span>
            </>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="text-sg-brown font-bold hover:underline inline-flex items-center gap-1"
          >
            登出
            <LogOut className="w-[14px] h-[14px]" />
          </button>
        </div>
      </div>

      {/* Barcode Sheet */}
      <BarcodeSheet
        isOpen={!!activeBarcodeData}
        onClose={() => setActiveBarcodeData(null)}
        bookingRef={activeBarcodeData?.ref}
        summaryText={activeBarcodeData?.summary}
        isPass={activeBarcodeData?.isPass}
        passCode={activeBarcodeData?.passCode}
        passName={activeBarcodeData?.passName}
      />

      {/* Equipment Addon Sheet */}
      <EquipmentAddonSheet
        isOpen={!!activeAddonRes}
        onClose={() => setActiveAddonRes(null)}
        reservation={activeAddonRes}
        onSuccess={fetchReservations}
      />

      {/* Copy Fallback Sheet */}
      <CopyFallbackSheet
        isOpen={!!copyFallbackState}
        onClose={() => setCopyFallbackState(null)}
        title={copyFallbackState?.title}
        text={copyFallbackState?.text || ''}
        lineShareText={copyFallbackState?.lineShareText || ''}
      />
    </CustomerLayout>
  );
}
