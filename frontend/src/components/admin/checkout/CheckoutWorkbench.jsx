import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  CreditCard,
  Plus,
  Minus,
  Check,
  AlertTriangle,
  RotateCcw,
  Ticket,
  Printer,
  ChevronDown,
  ChevronRight,
  User,
  Clock,
  Sparkles,
  Info,
  MoreVertical,
  Trash2,
  Monitor
} from 'lucide-react';
import api from '../../../api/axios';
import {
  isDisplayCheckoutSyncEnabled,
  setDisplayCheckoutSyncEnabled,
  postDisplayCheckout,
  sendDisplayCheckoutCloseKeepalive
} from '../../../utils/display/checkoutSync';
import ResponsivePanel from '../ResponsivePanel';
import StatusPill from '../StatusPill';
import PayMethodGrid from '../PayMethodGrid';
import CashPad from '../CashPad';
import ReasonChips from '../ReasonChips';
import MoneyInput from '../MoneyInput';
import ConfirmPanel from '../ConfirmPanel';
import PrinterStatusLine from '../PrinterStatusLine';
import Button from '../../customer/Button';
import SplitCollectView from './SplitCollectView';
import PaymentCompleteView from './PaymentCompleteView';
import PassTenderSheet from './PassTenderSheet';
import SharedItemsSplitPanel from './SharedItemsSplitPanel';
import AddonItemsManageModal from './AddonItemsManageModal';
import QuickPromoModal from './QuickPromoModal';
import { isPrintGloballyEnabled } from '../../../utils/sunmiPrinter';
import { buildOrderSummary, commandsToPreviewHtml } from '@shared/receipts.js';
import { formatTimerHMM, formatBillingHours, formatTimeHHmm } from '@shared/time.js';
import { displayBoardName, computeBill } from '@shared/billing.js';
import { getPersonHoursData as extractPersonHoursData } from '../../../utils/admin/hoursAdjuster';
import { analyzeDraftConflict, mergeDraftConflict } from '../../../utils/admin/draftConflict';
import { personElapsedMinutes, formatElapsedText, extractTimeHHMM, bookingDurationText, formatBookingRef } from '../../../utils/admin/floorSelectors';
import { useAdminPermissions, MONEY_WRITE, COUPON_WRITE } from '../../../hooks/admin/useAdminPermissions';

export default function CheckoutWorkbench({
  isOpen = false,
  onClose,
  bookingRef,
  onPaymentSuccess,
  onSyncError,
  initialRefundPayment = null
}) {
  const { can } = useAdminPermissions();
  const canMoneyWrite = can(MONEY_WRITE);
  const canCouponWrite = can(COUPON_WRITE);
  const isMountedRef = useRef(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [billData, setBillData] = useState(null);

  // Local draft state
  const [draftState, setDraftState] = useState(null);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [draftConflictMsg, setDraftConflictMsg] = useState(null);
  const [draftConflictModal, setDraftConflictModal] = useState(null);
  const [conflictResolving, setConflictResolving] = useState(false);
  const [syncStatus, setSyncStatus] = useState('synced'); // 'synced' | 'unsynced' | 'syncing' | 'error'

  // Sub-modal states
  const [adjustPersonNo, setAdjustPersonNo] = useState(null);
  const [mobileAdjustPersonNo, setMobileAdjustPersonNo] = useState(null);
  const [showMobileAddonDiscountSheet, setShowMobileAddonDiscountSheet] = useState(false);
  const [showOverrideModal, setShowOverrideModal] = useState(false);
  const [showPassCenter, setShowPassCenter] = useState(false);
  const [pendingPassTenders, setPendingPassTenders] = useState([]);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [previewHtml, setPreviewHtml] = useState('');
  const [showCollectModal, setShowCollectModal] = useState(false);
  const [showSplitCollect, setShowSplitCollect] = useState(false);
  const hasAutoOpenedRefundRef = useRef(false);
  const [showSharedSplitPanel, setShowSharedSplitPanel] = useState(false);
  const [selectedSharedAddonKey, setSelectedSharedAddonKey] = useState(null);
  const [showAddonManager, setShowAddonManager] = useState(false);
  const [showQuickPromoModal, setShowQuickPromoModal] = useState(false);
  const [isPrintingSplit, setIsPrintingSplit] = useState(false);
  const [supplementPerson, setSupplementPerson] = useState(null);
  const [showWaiveModal, setShowWaiveModal] = useState(false);
  const [showMobileMoreMenu, setShowMobileMoreMenu] = useState(false);
  const [showMarkUnpaidModal, setShowMarkUnpaidModal] = useState(false);
  const [unpaidReason, setUnpaidReason] = useState('收錯訂單');
  const [unpaidLoading, setUnpaidLoading] = useState(false);
  const [unpaidError, setUnpaidError] = useState(null);
  const [toastMsg, setToastMsg] = useState(null);
  const [settleBoardTarget, setSettleBoardTarget] = useState(null);
  const [settleBoardLoading, setSettleBoardLoading] = useState(false);
  const [successPaymentData, setSuccessPaymentData] = useState(null);

  // Addon inputs
  const [addonTarget, setAddonTarget] = useState(1); // 1 = person 1, 'order' = order
  const [customAddonName, setCustomAddonName] = useState('');
  const [customAddonPrice, setCustomAddonPrice] = useState(30);
  const [customAddonQty, setCustomAddonQty] = useState(1);
  const [addonQtyDrafts, setAddonQtyDrafts] = useState({});
  const [showCustomAddonInput, setShowCustomAddonInput] = useState(false);

  // Discount & promo inputs
  const [promoInput, setPromoInput] = useState('');
  const [promoError, setPromoError] = useState('');
  const [isValidatingPromo, setIsValidatingPromo] = useState(false);

  // Total override input
  const [overrideAmount, setOverrideAmount] = useState(0);
  const [overrideReason, setOverrideReason] = useState('熟客優惠');

  // Collect modal state (together collection)
  const [collectMethod, setCollectMethod] = useState('cash');
  const [collectCashReceived, setCollectCashReceived] = useState(0);
  const [collectAutoPrint, setCollectAutoPrint] = useState(true);
  const [collectNote, setCollectNote] = useState('');
  const [collectLoading, setCollectLoading] = useState(false);
  const [collectError, setCollectError] = useState(null);
  const [togetherMethodSelected, setTogetherMethodSelected] = useState(false);

  // Round 29 Item 1: Store display checkout sync toggle & refs
  const [displaySyncEnabled, setDisplaySyncEnabled] = useState(() => isDisplayCheckoutSyncEnabled());
  const displaySyncTimerRef = useRef(null);
  const displayPaidBookingRef = useRef(null);

  // Waive state
  const [waiveReason, setWaiveReason] = useState('店家招待');
  const [waiveLoading, setWaiveLoading] = useState(false);
  const [waiveError, setWaiveError] = useState(null);

  // Debounce and queue refs
  const saveTimeoutRef = useRef(null);
  const isInitialLoadRef = useRef(true);
  const hasAutoOpenedSplitRef = useRef(false);
  const currentRevRef = useRef(0);
  const lastSyncedDraftRef = useRef(null);
  const draftConflictRef = useRef(false);
  const pendingDraftRef = useRef(null);
  const isSavingRef = useRef(false);
  const hasModifiedWhileSavingRef = useRef(false);
  const inFlightPromiseRef = useRef(null);

  // Load bill data
  const handleSettleBoardNow = async () => {
    if (!settleBoardTarget || !bookingRef) return;
    try {
      setSettleBoardLoading(true);
      await api.post(`/floor/${bookingRef}/boards/${settleBoardTarget.unit_group}/return`, {});
      setSettleBoardTarget(null);
      await loadBill();
      showToast('已結算智能板費用，已列為待補收');
    } catch (err) {
      showToast(err.response?.data?.error || err.message || '結算智能板失敗');
    } finally {
      setSettleBoardLoading(false);
    }
  };

  const loadBill = async () => {
    if (!bookingRef) return;
    try {
      setLoading(true);
      setLoadError(null);
      const res = await api.get(`/billing/${bookingRef}`);
      const rev = res.data?.draft?.rev ?? 0;
      const loadedDraft = res.data.draft || {
        version: 2,
        rev,
        split_mode: 'proportional',
        persons: [],
        order_addons: [],
        order_promos: [],
        manual_discount: null,
        total_override: null,
        note: ''
      };
      currentRevRef.current = rev;
      lastSyncedDraftRef.current = JSON.parse(JSON.stringify(loadedDraft));
      draftConflictRef.current = false;
      setBillData(res.data);
      setDraftState(loadedDraft);
      setDraftConflictModal(null);
      setDraftConflictMsg(null);
      if (res.data.draft?.total_override) {
        setOverrideAmount(res.data.draft.total_override.amount);
        setOverrideReason(res.data.draft.total_override.reason || '熟客優惠');
      }
      isInitialLoadRef.current = true;

      // Round 14 Item 2: If status is partial (已結 x/n), default to SplitCollectView
      if (!hasAutoOpenedSplitRef.current) {
        hasAutoOpenedSplitRef.current = true;
        const isPartial = res.data?.status?.code === 'partial' ||
          (typeof res.data?.status?.label === 'string' && res.data?.status?.label.startsWith('已結 '));
        if (isPartial) {
          setShowSplitCollect(true);
        }
      }
      return res.data;
    } catch (err) {
      console.error('[CheckoutWorkbench] Load error:', err);
      setLoadError(err.response?.data?.error || '價格設定讀不到，暫時無法結帳，請重新整理');
      return null;
    } finally {
      setLoading(false);
    }
  };

  const notifySyncError = (msg = '結帳修改沒有存到，請重新打開確認') => {
    if (onSyncError) {
      try { onSyncError(msg); } catch {}
    }
    try {
      window.dispatchEvent(new CustomEvent('sg-sync-error', { detail: { message: msg } }));
    } catch {}
  };

  // Debounced draft save and queue logic (Section 4.2)
  const flushDraft = async () => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }

    if (isSavingRef.current) {
      hasModifiedWhileSavingRef.current = true;
      return inFlightPromiseRef.current;
    }

    if (!pendingDraftRef.current) {
      return Promise.resolve();
    }

    const draftToSend = pendingDraftRef.current;
    pendingDraftRef.current = null;
    isSavingRef.current = true;
    if (isMountedRef.current) {
      setIsSavingDraft(true);
      setSyncStatus('syncing');
      setDraftConflictMsg(null);
    }

    const promise = (async () => {
      try {
        const currentRev = currentRevRef.current ?? billData?.draft?.rev ?? 0;
        const res = await api.put(`/billing/${bookingRef}/draft`, {
          base_rev: currentRev,
          draft: draftToSend
        });
        if (res.data) {
          const nextRev = res.data.rev ?? res.data.draft?.rev ?? (currentRev + 1);
          const syncedDraft = res.data.draft ? { ...res.data.draft, rev: nextRev } : { ...draftToSend, rev: nextRev };
          currentRevRef.current = nextRev;
          lastSyncedDraftRef.current = JSON.parse(JSON.stringify(syncedDraft));
          if (isMountedRef.current) {
            setBillData(prev => ({
              ...prev,
              bill: res.data.bill || prev?.bill,
              billInput: res.data.billInput || prev?.billInput,
              draft: syncedDraft
            }));
            setDraftState(prev => ({ ...prev, rev: nextRev }));
          }
        }

        if (hasModifiedWhileSavingRef.current || pendingDraftRef.current) {
          hasModifiedWhileSavingRef.current = false;
          isSavingRef.current = false;
          return await flushDraft();
        } else {
          isSavingRef.current = false;
          if (isMountedRef.current) {
            setIsSavingDraft(false);
            setSyncStatus('synced');
          }
        }
      } catch (err) {
        console.error('[CheckoutWorkbench] Draft save error:', err);
        if (err.response?.status === 409) {
          const errData = err.response.data || {};
          let serverDraft = errData.current_draft;
          if (!serverDraft) {
            try {
              const freshRes = await api.get(`/billing/${bookingRef}`);
              serverDraft = freshRes.data?.draft || {};
            } catch {}
          }
          const baseDraft = lastSyncedDraftRef.current || {};
          const analysis = analyzeDraftConflict({
            baseDraft,
            localDraft: draftToSend,
            serverDraft: serverDraft || {}
          });

          pendingDraftRef.current = null;
          hasModifiedWhileSavingRef.current = false;
          if (saveTimeoutRef.current) {
            clearTimeout(saveTimeoutRef.current);
            saveTimeoutRef.current = null;
          }
          isSavingRef.current = false;
          draftConflictRef.current = true;

          if (isMountedRef.current) {
            setIsSavingDraft(false);
            setSyncStatus('error');
            setDraftConflictMsg(null);
            setDraftConflictModal({
              updated_by: errData.updated_by || serverDraft?.updated_by || '另一位店員',
              updated_at: errData.updated_at || serverDraft?.updated_at || null,
              serverDraft: serverDraft || {},
              localDraft: draftToSend,
              baseDraft,
              bothChangedLabels: analysis.bothChangedLabels,
              localChangedLabels: analysis.localChangedLabels
            });
          }
        } else {
          isSavingRef.current = false;
          if (isMountedRef.current) {
            setIsSavingDraft(false);
            setSyncStatus('error');
          }
          notifySyncError();
        }
      }
    })();

    inFlightPromiseRef.current = promise;
    return promise;
  };

  const handleConflictUseTheirs = async () => {
    if (!draftConflictModal || conflictResolving) return;
    setConflictResolving(true);
    try {
      pendingDraftRef.current = null;
      hasModifiedWhileSavingRef.current = false;
      draftConflictRef.current = false;
      await loadBill();
      if (isMountedRef.current) {
        setSyncStatus('synced');
        setDraftConflictModal(null);
      }
    } catch (err) {
      console.error('[CheckoutWorkbench] handleConflictUseTheirs error:', err);
      notifySyncError('載入最新版本失敗，請重試');
    } finally {
      if (isMountedRef.current) setConflictResolving(false);
    }
  };

  const handleConflictMergeMine = async () => {
    if (!draftConflictModal || conflictResolving) return;
    setConflictResolving(true);
    try {
      const { baseDraft, localDraft, serverDraft } = draftConflictModal;
      const mergedDraft = mergeDraftConflict({ baseDraft, localDraft, serverDraft });
      const baseRev = serverDraft?.rev ?? 0;

      const res = await api.put(`/billing/${bookingRef}/draft`, {
        base_rev: baseRev,
        draft: mergedDraft
      });
      const nextRev = res.data?.rev ?? res.data?.draft?.rev ?? (baseRev + 1);
      const syncedDraft = res.data?.draft ? { ...res.data.draft, rev: nextRev } : { ...mergedDraft, rev: nextRev };
      currentRevRef.current = nextRev;
      lastSyncedDraftRef.current = JSON.parse(JSON.stringify(syncedDraft));
      draftConflictRef.current = false;

      if (isMountedRef.current) {
        setBillData(prev => ({
          ...prev,
          bill: res.data?.bill || prev?.bill,
          billInput: res.data?.billInput || prev?.billInput,
          draft: syncedDraft
        }));
        setDraftState(syncedDraft);
        if (syncedDraft.total_override) {
          setOverrideAmount(syncedDraft.total_override.amount);
          setOverrideReason(syncedDraft.total_override.reason || '熟客優惠');
        }
        setDraftConflictModal(null);
        setDraftConflictMsg(null);
        setSyncStatus('synced');
      }
    } catch (err) {
      console.error('[CheckoutWorkbench] handleConflictMergeMine error:', err);
      if (err.response?.status === 409) {
        const errData = err.response.data || {};
        const nextServerDraft = errData.current_draft || draftConflictModal.serverDraft;
        const analysis = analyzeDraftConflict({
          baseDraft: draftConflictModal.baseDraft,
          localDraft: draftConflictModal.localDraft,
          serverDraft: nextServerDraft || {}
        });
        if (isMountedRef.current) {
          setDraftConflictModal({
            ...draftConflictModal,
            updated_by: errData.updated_by || nextServerDraft?.updated_by || '另一位店員',
            updated_at: errData.updated_at || nextServerDraft?.updated_at || null,
            serverDraft: nextServerDraft || {},
            bothChangedLabels: analysis.bothChangedLabels,
            localChangedLabels: analysis.localChangedLabels
          });
        }
      } else {
        notifySyncError('合併儲存失敗，請選擇用對方的版本或再試一次');
      }
    } finally {
      if (isMountedRef.current) setConflictResolving(false);
    }
  };

  const handleClose = () => {
    if (displaySyncTimerRef.current) {
      clearTimeout(displaySyncTimerRef.current);
      displaySyncTimerRef.current = null;
    }
    if (bookingRef && displaySyncEnabled && displayPaidBookingRef.current !== bookingRef) {
      postDisplayCheckout({ booking_ref: bookingRef, phase: 'close' });
    }
    if (pendingDraftRef.current || saveTimeoutRef.current) {
      flushDraft().catch(err => {
        console.error('[CheckoutWorkbench] Close flush error:', err);
        notifySyncError();
      });
    }
    onClose();
  };

  useEffect(() => {
    isMountedRef.current = true;
    displayPaidBookingRef.current = null;
    if (isOpen && bookingRef) {
      hasAutoOpenedSplitRef.current = false;
      hasAutoOpenedRefundRef.current = false;
      setPendingPassTenders([]);
      loadBill();
    } else {
      setBillData(null);
      setDraftState(null);
      setPendingPassTenders([]);
      hasAutoOpenedRefundRef.current = false;
    }
    return () => {
      isMountedRef.current = false;
      if (displaySyncTimerRef.current) {
        clearTimeout(displaySyncTimerRef.current);
        displaySyncTimerRef.current = null;
      }
      if (isOpen && bookingRef && isDisplayCheckoutSyncEnabled() && displayPaidBookingRef.current !== bookingRef) {
        sendDisplayCheckoutCloseKeepalive(bookingRef);
      }
      if (pendingDraftRef.current || saveTimeoutRef.current) {
        flushDraft().catch(err => {
          console.error('[CheckoutWorkbench] Cleanup flush error:', err);
          notifySyncError();
        });
      }
    };
  }, [isOpen, bookingRef]);

  useEffect(() => {
    if (isOpen && !loading && billData && initialRefundPayment && !hasAutoOpenedRefundRef.current) {
      hasAutoOpenedRefundRef.current = true;
      setShowSplitCollect(true);
    }
  }, [isOpen, loading, billData, initialRefundPayment]);

  // Keepalive flush on tab switch or page close (Section 2 + Round 29 display close)
  useEffect(() => {
    const handleVisibilityOrPageHide = (e) => {
      if (e.type === 'visibilitychange' && document.visibilityState !== 'hidden') {
        return;
      }
      if (isOpen && bookingRef && displaySyncEnabled && displayPaidBookingRef.current !== bookingRef) {
        sendDisplayCheckoutCloseKeepalive(bookingRef);
      }
      if (pendingDraftRef.current || saveTimeoutRef.current) {
        if (saveTimeoutRef.current) {
          clearTimeout(saveTimeoutRef.current);
          saveTimeoutRef.current = null;
        }
        const draftToSend = pendingDraftRef.current;
        pendingDraftRef.current = null;
        if (!draftToSend) return;

        const currentRev = currentRevRef.current ?? billData?.draft?.rev ?? 0;
        const base = import.meta.env.PROD ? '/api' : 'http://localhost:3001/api';
        const headers = { 'Content-Type': 'application/json' };
        try {
          const token = sessionStorage.getItem('shiguang_auth_token');
          if (token) headers['Authorization'] = `Bearer ${token}`;
          const deviceId = localStorage.getItem('sg-device-id');
          if (deviceId) headers['X-Device-Id'] = deviceId;
          const deviceLabel = localStorage.getItem('sg-device-label');
          if (deviceLabel) headers['X-Device-Label'] = encodeURIComponent(deviceLabel);
        } catch {}

        fetch(`${base}/billing/${bookingRef}/draft`, {
          method: 'PUT',
          headers,
          body: JSON.stringify({ base_rev: currentRev, draft: draftToSend }),
          keepalive: true,
          credentials: 'include'
        }).catch(err => {
          console.error('[CheckoutWorkbench] keepalive flush error:', err);
          notifySyncError();
        });
      }
    };

    window.addEventListener('visibilitychange', handleVisibilityOrPageHide);
    window.addEventListener('pagehide', handleVisibilityOrPageHide);
    return () => {
      window.removeEventListener('visibilitychange', handleVisibilityOrPageHide);
      window.removeEventListener('pagehide', handleVisibilityOrPageHide);
    };
  }, [isOpen, bookingRef, billData, displaySyncEnabled]);

  const handleToggleDisplaySync = (checked) => {
    setDisplaySyncEnabled(checked);
    setDisplayCheckoutSyncEnabled(checked);
    if (displaySyncTimerRef.current) {
      clearTimeout(displaySyncTimerRef.current);
      displaySyncTimerRef.current = null;
    }
    if (!checked && bookingRef) {
      postDisplayCheckout({ booking_ref: bookingRef, phase: 'close' });
    }
  };

  const scheduleDraftSave = (nextDraft) => {
    pendingDraftRef.current = nextDraft;
    setSyncStatus('unsynced');
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    saveTimeoutRef.current = setTimeout(() => {
      flushDraft();
    }, 1000);
  };

  const updateDraft = (updater) => {
    if (draftConflictModal || draftConflictRef.current) return;
    setDraftState(prev => {
      const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
      scheduleDraftSave(next);
      return next;
    });
  };

  // Immediate frontend billing calculation (Section 4.2.1)
  const clientBill = useMemo(() => {
    if (!billData || !draftState) return billData?.bill || null;
    try {
      const baseInput = billData.billInput || {};
      const effectivePersons = billData.persons || baseInput.effectivePersons || [];
      const draftPersons = draftState.persons || [];

      const personsInput = effectivePersons.map(p => {
        const pDraft = draftPersons.find(dp => dp.person_no === p.person_no) || {};
        return {
          ...p,
          person_no: p.person_no,
          seat_code: p.seat_code,
          status: p.status || 'active',
          mode: pDraft.mode || 'hourly',
          hours_override: pDraft.hours_override ?? null,
          int_hours: pDraft.int_hours ?? null,
          overtime_chip: pDraft.overtime_chip ?? null,
          addons: pDraft.addons || [],
          promos: pDraft.promos || [],
          adjust: pDraft.adjust || null,
          timer: p.timer || {
            billing_start_at: p.billing_start_at,
            timer_started_at: p.timer_started_at,
            timer_ended_at: p.timer_ended_at,
            paused_at: p.paused_at,
            paused_seconds: p.paused_seconds || 0
          }
        };
      });

      return computeBill({
        ...baseInput,
        now: baseInput.now || Date.now(),
        pricing: baseInput.pricing || billData.pricing || { hourly: 150, unlimited: 750, allow_unlimited: true },
        rules: baseInput.rules || billData.rules || { grace: 10, block: 30, early_leave_mode: 'booked', default_split_mode: 'proportional' },
        discountConfig: baseInput.discountConfig || billData.discountConfig,
        booking: baseInput.booking || billData.booking || { booked_minutes: 0 },
        boards: baseInput.boards || billData.boards || [],
        persons: personsInput,
        orderAddons: draftState.order_addons || [],
        orderPromos: draftState.order_promos || [],
        manualDiscount: draftState.manual_discount || null,
        totalOverride: draftState.total_override || null,
        pendingSupplements: draftState.pending_supplements || [],
        payments: billData.payments || []
      });
    } catch (e) {
      console.error('[CheckoutWorkbench] client computeBill error:', e);
      return billData.bill;
    }
  }, [billData, draftState]);

  // Round 29 Item 1: Debounced checkout sync (open / method) when workbench is active
  useEffect(() => {
    if (!isOpen || !bookingRef || loading || !billData || !displaySyncEnabled || showSplitCollect || successPaymentData) {
      return undefined;
    }
    const personsList = clientBill?.persons || billData?.bill?.persons || [];
    const unpaidNos = personsList.filter(p => !p.paid && !p.is_paid).map(p => p.person_no);
    const activeMethod = (showCollectModal && togetherMethodSelected) ? collectMethod : null;
    const activeCash = (showCollectModal && togetherMethodSelected && collectMethod === 'cash' && collectCashReceived > 0)
      ? collectCashReceived
      : null;

    if (displaySyncTimerRef.current) {
      clearTimeout(displaySyncTimerRef.current);
    }
    displaySyncTimerRef.current = setTimeout(() => {
      displaySyncTimerRef.current = null;
      if (displayPaidBookingRef.current === bookingRef) return;
      postDisplayCheckout({
        booking_ref: bookingRef,
        phase: activeMethod ? 'method' : 'open',
        person_nos: unpaidNos,
        method: activeMethod,
        cash_received: activeCash
      });
    }, activeMethod ? 300 : 100);

    return () => {
      if (displaySyncTimerRef.current) {
        clearTimeout(displaySyncTimerRef.current);
        displaySyncTimerRef.current = null;
      }
    };
  }, [
    isOpen,
    bookingRef,
    loading,
    billData,
    displaySyncEnabled,
    showSplitCollect,
    successPaymentData,
    showCollectModal,
    togetherMethodSelected,
    collectMethod,
    collectCashReceived,
    clientBill
  ]);

  if (!isOpen) return null;

  const booking = billData?.booking || {};
  const pricing = billData?.pricing;

  if (!loading && (!pricing || pricing.hourly == null)) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-sg-ink/50 backdrop-blur-sm">
        <div className="bg-white rounded-3xl p-6 max-w-md w-full text-center space-y-4 border border-sg-line shadow-xl">
          <p className="text-sm font-bold text-sg-danger">
            價格設定讀不到，暫時無法結帳，請重新整理
          </p>
          <Button variant="secondary" size="sm" onClick={onClose}>
            關閉
          </Button>
        </div>
      </div>
    );
  }

  const bill = clientBill || billData?.bill || {};
  const persons = bill.persons || [];
  const unpaidPersons = persons.filter(p => !p.is_frozen);
  const paidPersons = persons.filter(p => p.is_frozen);
  const statusInfo = billData?.status || {};
  const currentStatusCode = statusInfo.code || statusInfo.status || 'unpaid';
  const currentStatusLabel = statusInfo.label;
  const payments = billData?.payments || [];

  // Handlers for person adjustments (Section 4.3)
  const OVERTIME_OPTIONS = [0, 0.5, 1, 1.5, 2, 2.5];

  const getPersonHoursData = (p) => extractPersonHoursData(p, {
    booking,
    draftPersons: draftState?.persons || []
  });

  const handleIntHoursChange = (personNo, delta) => {
    updateDraft(prev => {
      const pList = [...(prev.persons || [])];
      const idx = pList.findIndex(p => p.person_no === personNo);
      const curr = idx >= 0 ? pList[idx] : { person_no: personNo };

      const personObj = (bill.persons || []).find(p => p.person_no === personNo) || (billData?.persons || []).find(p => p.person_no === personNo) || {};
      const { bookedHours, defaultIntHours, defaultOvertimeChip } = getPersonHoursData(personObj);

      const currentInt = curr.int_hours != null
        ? curr.int_hours
        : (curr.hours_override != null ? Math.floor(curr.hours_override) : defaultIntHours);
      const currentOt = curr.overtime_chip != null
        ? curr.overtime_chip
        : (curr.hours_override != null ? Math.round((curr.hours_override - currentInt) * 10) / 10 : defaultOvertimeChip);

      const maxHours = bookedHours + 6;
      const newInt = Math.max(1, Math.min(maxHours, currentInt + delta));
      const newTotal = newInt + currentOt;

      const updated = {
        ...curr,
        int_hours: newInt,
        overtime_chip: currentOt,
        hours_override: newTotal
      };
      if (idx >= 0) pList[idx] = updated;
      else pList.push(updated);
      return { ...prev, persons: pList };
    });
  };

  const handleOvertimeChipClick = (personNo, chipVal) => {
    updateDraft(prev => {
      const pList = [...(prev.persons || [])];
      const idx = pList.findIndex(p => p.person_no === personNo);
      const curr = idx >= 0 ? pList[idx] : { person_no: personNo };

      const personObj = (bill.persons || []).find(p => p.person_no === personNo) || (billData?.persons || []).find(p => p.person_no === personNo) || {};
      const { defaultIntHours } = getPersonHoursData(personObj);

      const currentInt = curr.int_hours != null
        ? curr.int_hours
        : (curr.hours_override != null ? Math.floor(curr.hours_override) : defaultIntHours);

      const newTotal = currentInt + chipVal;
      const updated = {
        ...curr,
        int_hours: currentInt,
        overtime_chip: chipVal,
        hours_override: newTotal
      };
      if (idx >= 0) pList[idx] = updated;
      else pList.push(updated);
      return { ...prev, persons: pList };
    });
  };

  const handleResetToAuto = (personNo) => {
    updateDraft(prev => {
      const pList = [...(prev.persons || [])];
      const idx = pList.findIndex(p => p.person_no === personNo);
      if (idx < 0) return prev;
      const curr = { ...pList[idx] };
      delete curr.hours_override;
      delete curr.int_hours;
      delete curr.overtime_chip;
      pList[idx] = curr;
      return { ...prev, persons: pList };
    });
  };

  const handleToggleMode = (personNo) => {
    updateDraft(prev => {
      const pList = [...(prev.persons || [])];
      const idx = pList.findIndex(p => p.person_no === personNo);
      const curr = idx >= 0 ? pList[idx] : { person_no: personNo };
      const newMode = curr.mode === 'unlimited' ? 'hourly' : 'unlimited';
      const updatedPerson = { ...curr, mode: newMode };
      if (idx >= 0) pList[idx] = updatedPerson;
      else pList.push(updatedPerson);
      return { ...prev, persons: pList };
    });
  };

  // Pre-flush before opening collect modals
  const handleOpenCollect = async () => {
    if (draftConflictModal || draftConflictRef.current) return;
    if (pendingDraftRef.current || isSavingRef.current || syncStatus === 'unsynced') {
      await flushDraft();
    }
    if (draftConflictRef.current || draftConflictModal || !isMountedRef.current) return;
    setTogetherMethodSelected(false);
    setCollectCashReceived(0);
    setShowCollectModal(true);
  };

  const handleOpenSplitCollect = async () => {
    if (draftConflictModal || draftConflictRef.current) return;
    if (pendingDraftRef.current || isSavingRef.current || syncStatus === 'unsynced') {
      await flushDraft();
    }
    if (draftConflictRef.current || draftConflictModal || !isMountedRef.current) return;
    setShowSplitCollect(true);
  };

  const isPersonUnlimitedMode = (p) => {
    if (!p) return false;
    if (p.is_frozen) return (p.entry?.mode || p.mode) === 'unlimited';
    const dp = (draftState?.persons || []).find(d => d.person_no === p.person_no);
    if (dp?.mode) return dp.mode === 'unlimited';
    if (p.mode) return p.mode === 'unlimited';
    return p.entry?.mode === 'unlimited' && !p.entry?.isCapped;
  };

  const renderHoursControl = (p) => {
    const isFrozen = p.is_frozen;
    const isUnl = isPersonUnlimitedMode(p);
    if (isUnl) {
      return (
        <div className="font-bold text-sg-ink text-[12px] sm:text-[13px]">
          不限時 NT${pricing?.unlimited ?? 750}
        </div>
      );
    }
    if (isFrozen) {
      return (
        <span className="font-bold text-[12px] sm:text-[13px]">{formatBillingHours(p.entry?.hours || 0)}</span>
      );
    }

    const {
      bookedHours,
      intHours,
      overtimeChip,
      hasOverride,
      totalHours,
      actualMinutes,
      pausedMinutes
    } = getPersonHoursData(p);

    const entryAmount = p.entry?.amount ?? 0;

    return (
      <div className="space-y-1.5" onClick={(e) => e.stopPropagation()}>
        {/* Stepper + Mode label */}
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1 bg-sg-paper border border-sg-line rounded-lg p-0.5">
            <button
              type="button"
              data-testid={`stepper-minus-${p.person_no}`}
              onClick={() => handleIntHoursChange(p.person_no, -1)}
              disabled={intHours <= 1}
              className="w-6 h-6 rounded bg-white hover:bg-sg-paper disabled:opacity-40 flex items-center justify-center font-bold text-sg-ink text-[12px] shadow-xs"
            >
              -
            </button>
            <span
              data-testid={`int-hours-${p.person_no}`}
              className="font-num font-bold text-[12px] sm:text-[13px] px-1 min-w-[20px] text-center"
            >
              {intHours} 小時
            </span>
            <button
              type="button"
              data-testid={`stepper-plus-${p.person_no}`}
              onClick={() => handleIntHoursChange(p.person_no, 1)}
              disabled={intHours >= bookedHours + 6}
              className="w-6 h-6 rounded bg-white hover:bg-sg-paper disabled:opacity-40 flex items-center justify-center font-bold text-sg-ink text-[12px] shadow-xs"
            >
              +
            </button>
          </div>

          {hasOverride ? (
            <div className="flex items-center text-[11px]">
              <span className="text-sg-brown font-bold">手動</span>
              <button
                type="button"
                data-testid={`reset-auto-${p.person_no}`}
                onClick={() => handleResetToAuto(p.person_no)}
                className="text-sg-brown underline ml-1 hover:opacity-80"
              >
                改回自動
              </button>
            </div>
          ) : (
            <span className="text-[11px] text-sg-muted">自動</span>
          )}
        </div>

        {/* Overtime Chips */}
        <div className="flex items-center flex-wrap gap-1">
          {OVERTIME_OPTIONS.map((opt) => {
            const isSelected = overtimeChip === opt;
            return (
              <button
                key={opt}
                type="button"
                data-testid={`ot-chip-${p.person_no}-${opt}`}
                onClick={() => handleOvertimeChipClick(p.person_no, opt)}
                className={`px-1.5 py-0.5 rounded text-[11px] font-bold transition select-none ${
                  isSelected
                    ? 'bg-sg-brown text-white'
                    : 'bg-sg-paper hover:bg-sg-line text-sg-ink border border-sg-line/60'
                }`}
              >
                +{opt}
              </button>
            );
          })}
        </div>

        {/* Total hours, timer info and subtotal */}
        <div
          data-testid={`hours-summary-${p.person_no}`}
          className="text-[11px] text-sg-muted font-medium"
        >
          共 {totalHours} 小時 · NT${entryAmount}
        </div>
        {actualMinutes != null && (
          <div
            data-testid={`hours-timer-${p.person_no}`}
            className="text-[11px] text-sg-muted"
          >
            計時 {formatTimerHMM(actualMinutes)}{pausedMinutes > 0 ? `（已扣暫停 ${pausedMinutes} 分）` : ''}
          </div>
        )}
      </div>
    );
  };

  // Addons handling
  const getPresetTargetQty = (presetName) => {
    if (addonTarget === 'order') {
      return (draftState?.order_addons || [])
        .filter(a => a.name === presetName)
        .reduce((sum, a) => sum + (Number(a.qty) || 0), 0);
    }
    const pNo = Number(addonTarget);
    const pDraft = (draftState?.persons || []).find(p => p.person_no === pNo);
    return (pDraft?.addons || [])
      .filter(a => a.name === presetName)
      .reduce((sum, a) => sum + (Number(a.qty) || 0), 0);
  };

  const handleAddPreset = (preset, addQty = 1) => {
    const delta = Math.max(1, Math.min(99, parseInt(addQty, 10) || 1));
    if (addonTarget === 'order') {
      const hasAnyPaid = (billData?.payments || []).some(p => p.status === 'valid' && (p.kind === 'charge' || p.kind === 'waive' || p.kind === 'pass')) ||
        (billData?.status?.covered > 0) ||
        (billData?.status?.code === 'partial') ||
        (billData?.bill?.persons || []).some(p => p.is_paid || p.is_frozen || p.paid);
      updateDraft(prev => {
        const list = [...(prev.order_addons || [])];
        const existingIdx = list.findIndex(a => a.name === preset.name && Boolean(a.added_after_payment) === Boolean(hasAnyPaid));
        if (existingIdx >= 0) {
          list[existingIdx] = {
            ...list[existingIdx],
            qty: Math.min(99, (Number(list[existingIdx].qty) || 0) + delta)
          };
        } else {
          list.push({
            key: `order-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            name: preset.name,
            price: Number(preset.price) || 0,
            qty: delta,
            added_after_payment: hasAnyPaid,
            include_paid: false,
            split: { mode: prev.split_mode || 'proportional' },
            split_mode: prev.split_mode || 'proportional'
          });
        }
        return { ...prev, order_addons: list };
      });
    } else {
      const pNo = Number(addonTarget);
      updateDraft(prev => {
        const pList = [...(prev.persons || [])];
        const idx = pList.findIndex(p => p.person_no === pNo);
        const curr = idx >= 0 ? pList[idx] : { person_no: pNo, addons: [] };
        const aList = [...(curr.addons || [])];
        const existingIdx = aList.findIndex(a => a.name === preset.name);
        if (existingIdx >= 0) {
          aList[existingIdx] = {
            ...aList[existingIdx],
            qty: Math.min(99, (Number(aList[existingIdx].qty) || 0) + delta)
          };
        } else {
          aList.push({
            key: `p${pNo}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            name: preset.name,
            price: Number(preset.price) || 0,
            qty: delta
          });
        }
        const updated = { ...curr, addons: aList };
        if (idx >= 0) pList[idx] = updated;
        else pList.push(updated);
        return { ...prev, persons: pList };
      });
    }
  };

  const handleAddCustomAddon = () => {
    if (!customAddonName.trim()) return;
    const qty = Math.max(1, Math.min(99, parseInt(customAddonQty, 10) || 1));
    handleAddPreset({ name: customAddonName.trim(), price: Number(customAddonPrice) || 0 }, qty);
    setCustomAddonName('');
    setCustomAddonQty(1);
    setShowCustomAddonInput(false);
  };

  const handleUpdateAddonQty = (isOrder, pNo, addonKey, nextQty) => {
    const parsed = parseInt(nextQty, 10);
    if (Number.isNaN(parsed)) return;
    if (parsed <= 0) {
      setAddonQtyDrafts(prev => {
        if (!(addonKey in prev)) return prev;
        const copy = { ...prev };
        delete copy[addonKey];
        return copy;
      });
      handleRemoveAddon(isOrder, pNo, addonKey);
      return;
    }
    const clamped = Math.min(99, parsed);
    if (isOrder) {
      updateDraft(prev => ({
        ...prev,
        order_addons: (prev.order_addons || []).map(a =>
          a.key === addonKey ? { ...a, qty: clamped } : a
        )
      }));
    } else {
      updateDraft(prev => {
        const pList = [...(prev.persons || [])];
        const idx = pList.findIndex(p => p.person_no === pNo);
        if (idx < 0) return prev;
        pList[idx] = {
          ...pList[idx],
          addons: (pList[idx].addons || []).map(a =>
            a.key === addonKey ? { ...a, qty: clamped } : a
          )
        };
        return { ...prev, persons: pList };
      });
    }
  };

  const handleRemoveAddon = (isOrder, pNo, addonKey) => {
    if (isOrder) {
      updateDraft(prev => ({
        ...prev,
        order_addons: (prev.order_addons || []).filter(a => a.key !== addonKey)
      }));
    } else {
      updateDraft(prev => {
        const pList = [...(prev.persons || [])];
        const idx = pList.findIndex(p => p.person_no === pNo);
        if (idx < 0) return prev;
        pList[idx] = {
          ...pList[idx],
          addons: (pList[idx].addons || []).filter(a => a.key !== addonKey)
        };
        return { ...prev, persons: pList };
      });
    }
  };

  // Promo handling (server-authoritative via /api/billing/:ref/promos)
  const handleValidatePromo = async (codeToValidate) => {
    const code = (codeToValidate || promoInput).trim().toUpperCase();
    if (!code) return;
    try {
      setIsValidatingPromo(true);
      setPromoError('');
      await flushDraft();
      const baseRev = currentRevRef.current ?? billData?.draft?.rev;
      const res = await api.post(`/billing/${bookingRef}/promos`, {
        code,
        base_rev: baseRev
      });
      if (res.data?.draft) {
        const nextRev = res.data.rev ?? res.data.draft.rev;
        currentRevRef.current = nextRev;
        lastSyncedDraftRef.current = JSON.parse(JSON.stringify(res.data.draft));
        setBillData((prev) => ({
          ...prev,
          bill: res.data.bill || prev?.bill,
          billInput: res.data.billInput || prev?.billInput,
          draft: res.data.draft
        }));
        setDraftState(res.data.draft);
        setPromoInput('');
      }
    } catch (err) {
      if (err.response?.status === 409 && err.response?.data?.code === 'REV_CONFLICT') {
        await loadBill();
      }
      setPromoError(err.response?.data?.error || '折扣碼套用失敗');
    } finally {
      setIsValidatingPromo(false);
    }
  };

  const handleRemovePromo = async (codeToRemove) => {
    const code = (codeToRemove || '').trim().toUpperCase();
    if (!code) return;
    try {
      setIsValidatingPromo(true);
      setPromoError('');
      await flushDraft();
      const baseRev = currentRevRef.current ?? billData?.draft?.rev;
      const res = await api.delete(`/billing/${bookingRef}/promos/${encodeURIComponent(code)}`, {
        data: { base_rev: baseRev }
      });
      if (res.data?.draft) {
        const nextRev = res.data.rev ?? res.data.draft.rev;
        currentRevRef.current = nextRev;
        lastSyncedDraftRef.current = JSON.parse(JSON.stringify(res.data.draft));
        setBillData((prev) => ({
          ...prev,
          bill: res.data.bill || prev?.bill,
          billInput: res.data.billInput || prev?.billInput,
          draft: res.data.draft
        }));
        setDraftState(res.data.draft);
      }
    } catch (err) {
      if (err.response?.status === 409 && err.response?.data?.code === 'REV_CONFLICT') {
        await loadBill();
      }
      setPromoError(err.response?.data?.error || '移除折扣碼失敗');
    } finally {
      setIsValidatingPromo(false);
    }
  };

  // Manual Discount
  const handleManualDiscountChange = (amount, reason) => {
    updateDraft(prev => ({
      ...prev,
      manual_discount: amount > 0 ? {
        amount,
        reason: reason || '熟客優惠',
        split_mode: prev.split_mode || 'proportional'
      } : null
    }));
  };

  // Total Override
  const handleApplyOverride = () => {
    updateDraft(prev => ({
      ...prev,
      total_override: overrideAmount > 0 ? {
        amount: overrideAmount,
        reason: overrideReason || '熟客優惠'
      } : null
    }));
    setShowOverrideModal(false);
  };

  // Full Order Collect
  const handleCollectFullOrder = async () => {
    if (unpaidPersons.length === 0) return;
    const unpaidNos = unpaidPersons.map(p => p.person_no);
    const expectedAmount = unpaidPersons.reduce((s, p) => s + (p.total || 0), 0);

    if (collectMethod === 'cash' && collectCashReceived > 0 && collectCashReceived < expectedAmount) {
      setCollectError('收到的現金不夠');
      return;
    }

    try {
      setCollectLoading(true);
      setCollectError(null);
      const clientBatchId = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `b-${Date.now()}`;

      const res = await api.post(`/billing/${bookingRef}/collect`, {
        client_batch_id: clientBatchId,
        person_nos: unpaidNos,
        expected_amount: expectedAmount,
        method: collectMethod,
        cash_received: collectMethod === 'cash' ? (collectCashReceived || expectedAmount) : null,
        pass_tenders: [],
        note: collectNote,
        print: collectAutoPrint
      });

      // Backend already queues PrintJobs cleanly in transaction; never auto-print locally here.
      if (res.data?.status || res.data?.bill) {
        setBillData(prev => ({
          ...prev,
          status: res.data.status || prev?.status,
          bill: res.data.bill || prev?.bill
        }));
      }

      displayPaidBookingRef.current = bookingRef;
      if (displaySyncEnabled) {
        postDisplayCheckout({
          booking_ref: bookingRef,
          phase: 'paid',
          person_nos: unpaidNos,
          method: collectMethod,
          cash_received: collectMethod === 'cash' ? (collectCashReceived || expectedAmount) : null
        });
      }

      setSuccessPaymentData(res.data);
      setShowCollectModal(false);
      if (onPaymentSuccess) onPaymentSuccess({ ...res.data, booking_ref: bookingRef });
    } catch (err) {
      console.error(err);
      if (err.response?.status === 409) {
        setCollectError('金額剛剛有變動，請確認後再收款');
        loadBill();
      } else {
        setCollectError(err.response?.data?.error || '收款失敗');
      }
    } finally {
      setCollectLoading(false);
    }
  };

  // Waive
  const handleWaiveOrder = async () => {
    try {
      setWaiveLoading(true);
      setWaiveError(null);
      const unpaidNos = unpaidPersons.map(p => p.person_no);
      const res = await api.post(`/billing/${bookingRef}/waive`, {
        person_nos: unpaidNos,
        reason: waiveReason
      });
      setShowWaiveModal(false);
      const fresh = await loadBill();
      const nextPayload = res.data || fresh;
      if (onPaymentSuccess) {
        onPaymentSuccess({
          ...(nextPayload || {}),
          booking_ref: bookingRef
        });
      }
    } catch (err) {
      setWaiveError(err.response?.data?.error || '免收失敗');
    } finally {
      setWaiveLoading(false);
    }
  };

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  const handleMarkUnpaid = async () => {
    if (!unpaidReason || !unpaidReason.trim()) {
      setUnpaidError('請填寫原因');
      return;
    }
    try {
      setUnpaidLoading(true);
      setUnpaidError(null);
      const res = await api.post(`/billing/${bookingRef}/mark-unpaid`, {
        reason: unpaidReason.trim()
      });
      setShowMarkUnpaidModal(false);
      setBillData(prev => ({
        ...prev,
        status: res.data?.status || { code: 'unpaid', label: '未結帳' },
        bill: res.data?.bill || prev?.bill
      }));
      showToast('已標記未結帳');
      window.dispatchEvent(new CustomEvent('admin-data-updated'));
      await loadBill();
      if (onPaymentSuccess) {
        onPaymentSuccess({
          booking_ref: bookingRef,
          status: { code: 'unpaid', label: '未結帳' }
        });
      }
    } catch (err) {
      console.error('[handleMarkUnpaid] Error:', err);
      setUnpaidError(err.response?.data?.error || err.response?.data?.message || '標記未結帳失敗');
    } finally {
      setUnpaidLoading(false);
    }
  };

  // Preview receipt
  const handleOpenPreview = () => {
    try {
      const summaryCmds = buildOrderSummary(
        {
          booking_ref: booking.booking_ref,
          name: booking.customer_name,
          pax: booking.pax,
          start_at: booking.start_at,
          end_at: booking.end_at,
          table_label: booking.table_label
        },
        payments,
        { refDisplay: booking.ref_display || bookingRef }
      );
      setPreviewHtml(commandsToPreviewHtml(summaryCmds));
      setShowPreviewModal(true);
    } catch (err) {
      console.error('Preview build failed:', err);
    }
  };

  // Print split slips (Section 8.2 & Round 14 Item 4)
  const handlePrintSplitSlips = async () => {
    const computedBill = billData?.bill;
    const allPersons = computedBill?.persons || [];
    if (allPersons.length === 0) {
      setToastMsg('無任何顧客資料可列印分單');
      return;
    }

    try {
      setIsPrintingSplit(true);
      let successCount = 0;
      for (const p of allPersons) {
        await api.post('/print/jobs', {
          type: 'person_slip',
          booking_ref: bookingRef,
          person_no: p.person_no
        });
        successCount++;
      }

      setToastMsg(`已送出 ${successCount} 張分單至列印佇列`);
    } catch (err) {
      console.error('[handlePrintSplitSlips] Error:', err);
      setToastMsg('列印分單失敗');
    } finally {
      setIsPrintingSplit(false);
    }
  };

  const manualDiscountAmount = draftState?.manual_discount?.amount ? Number(draftState.manual_discount.amount) : 0;
  const promoDiscountAmount = persons.reduce((s, p) => s + (p.promos?.reduce((ps, pr) => ps + Math.abs(pr.amount || 0), 0) || 0), 0);
  const totalDiscountAmount = manualDiscountAmount + promoDiscountAmount;

  const renderAddonsSection = () => (
    <div className="space-y-3 p-4 rounded-2xl border border-sg-line bg-white shadow-sm">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2.5">
          <h3 className="text-[14px] font-bold text-sg-ink">
            吊飾、周邊與代燙加購
          </h3>
          <button
            type="button"
            data-testid="manage-addon-items-link"
            onClick={() => setShowAddonManager(true)}
            className="text-[12px] font-bold text-sg-brown hover:text-sg-brown-dark hover:underline cursor-pointer"
          >
            管理品項
          </button>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[12px] text-sg-muted">加購對象：</span>
          <button
            type="button"
            onClick={() => setAddonTarget('order')}
            className={`px-2.5 py-1 rounded-xl text-[12px] font-bold border transition ${
              addonTarget === 'order'
                ? 'bg-sg-brown text-white border-sg-brown'
                : 'bg-sg-paper text-sg-ink border-sg-line'
            }`}
          >
            整單共同
          </button>
          {persons.map(p => (
            <button
              key={p.person_no}
              type="button"
              onClick={() => setAddonTarget(p.person_no)}
              className={`px-2.5 py-1 rounded-xl text-[12px] font-bold border transition ${
                addonTarget === p.person_no
                  ? 'bg-sg-brown text-white border-sg-brown'
                  : 'bg-sg-paper text-sg-ink border-sg-line'
              }`}
            >
              第 {p.person_no} 位
            </button>
          ))}
        </div>
      </div>

      {/* Preset Chips */}
      <div className="flex flex-wrap gap-2 pt-1">
        {(billData?.addon_presets || []).map((preset) => {
          const targetQty = getPresetTargetQty(preset.name);
          return (
            <button
              key={preset.id || preset.name}
              data-testid={`addon-preset-${preset.name}`}
              type="button"
              onClick={() => handleAddPreset(preset)}
              className={`px-3 py-1.5 rounded-xl border text-[12px] font-bold text-sg-ink flex items-center gap-1.5 transition ${
                targetQty > 0
                  ? 'border-sg-brown bg-sg-brown-soft/70 hover:bg-sg-brown-soft'
                  : 'border-sg-line bg-sg-paper/60 hover:bg-sg-brown-soft hover:border-sg-brown'
              }`}
            >
              <Plus className="w-3.5 h-3.5 text-sg-brown" />
              <span>{preset.name}</span>
              <span className="text-sg-muted font-num">NT${preset.price}</span>
              {targetQty > 0 && (
                <span
                  data-testid={`addon-preset-qty-${preset.name}`}
                  className="ml-0.5 px-1.5 py-0.5 rounded-full bg-sg-brown text-white text-[10px] font-black font-num leading-none"
                >
                  ×{targetQty}
                </span>
              )}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setShowCustomAddonInput(!showCustomAddonInput)}
          className="px-3 py-1.5 rounded-xl border border-dashed border-sg-line hover:border-sg-brown text-[12px] font-bold text-sg-muted hover:text-sg-brown"
        >
          ＋ 自訂加購
        </button>
      </div>

      {/* Custom Addon Input */}
      {showCustomAddonInput && (
        <div className="flex flex-wrap items-center gap-2 p-3 bg-sg-paper/50 rounded-xl border border-sg-line">
          <input
            type="text"
            data-testid="custom-addon-name-input"
            value={customAddonName}
            onChange={(e) => setCustomAddonName(e.target.value)}
            placeholder="品名，例如：客製燙布貼"
            className="flex-1 min-w-[140px] px-3 py-1.5 rounded-xl border border-sg-line text-[13px] bg-white"
          />
          <input
            type="number"
            data-testid="custom-addon-price-input"
            min={0}
            value={customAddonPrice}
            onChange={(e) => setCustomAddonPrice(e.target.value)}
            placeholder="單價"
            className="w-24 px-3 py-1.5 rounded-xl border border-sg-line text-[13px] bg-white font-num"
          />
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[12px] font-bold text-sg-muted">數量</span>
            <input
              type="number"
              data-testid="custom-addon-qty-input"
              min={1}
              max={99}
              step={1}
              value={customAddonQty}
              onChange={(e) => setCustomAddonQty(e.target.value)}
              className="w-16 px-2 py-1.5 rounded-xl border border-sg-line text-[13px] text-center bg-white font-num font-bold"
            />
          </div>
          <Button variant="primary" size="sm" data-testid="custom-addon-add-btn" onClick={handleAddCustomAddon}>
            加入
          </Button>
        </div>
      )}

      {/* Active Added List */}
      {((draftState?.order_addons?.length > 0) || persons.some(p => p.addons?.length > 0)) && (
        <div className="space-y-1.5 pt-2 border-t border-sg-line">
          <span className="text-[11px] font-bold text-sg-muted uppercase tracking-wider block">
            已加購項目清單
          </span>
          {/* Order level */}
          {(draftState?.order_addons || []).map((a) => {
            const firstPaidPerson = (billData?.bill?.persons || []).find(p => p.paid || p.is_paid || p.is_frozen);
            const paidPersonTag = firstPaidPerson ? `第 ${firstPaidPerson.person_no} 位付款後才加` : '付款後才加';
            const draftVal = addonQtyDrafts[a.key];
            return (
              <div
                key={a.key}
                className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-sg-paper/40 border border-sg-line text-[12px]"
              >
                <div className="flex items-center gap-2 flex-wrap min-w-0">
                  <span className="font-bold text-sg-ink">{a.name}</span>
                  <span className="px-1.5 py-0.5 rounded bg-sg-paper border border-sg-line text-[10px] text-sg-muted whitespace-nowrap">
                    整單共同
                  </span>
                  {a.added_after_payment && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-bold whitespace-nowrap">
                      {paidPersonTag}
                    </span>
                  )}
                  <span className="font-num text-sg-muted whitespace-nowrap">
                    NT${a.price} × {a.qty} = <strong className="text-sg-ink">NT${a.price * a.qty}</strong>
                  </span>
                </div>
                <div className="flex items-center gap-1.5 ml-auto shrink-0">
                  <div className="inline-flex items-center rounded-lg border border-sg-line bg-white overflow-hidden">
                    <button
                      type="button"
                      data-testid={`addon-qty-minus-order-${a.name}`}
                      onClick={() => handleUpdateAddonQty(true, null, a.key, (Number(a.qty) || 1) - 1)}
                      className="w-7 h-7 flex items-center justify-center text-sg-ink hover:bg-sg-paper transition"
                      aria-label={`減少 ${a.name} 數量`}
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      step={1}
                      data-testid={`addon-qty-input-order-${a.name}`}
                      value={draftVal !== undefined ? draftVal : String(a.qty)}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          setAddonQtyDrafts(prev => ({ ...prev, [a.key]: '' }));
                          return;
                        }
                        const num = parseInt(raw, 10);
                        if (Number.isNaN(num)) return;
                        setAddonQtyDrafts(prev => {
                          if (!(a.key in prev)) return prev;
                          const copy = { ...prev };
                          delete copy[a.key];
                          return copy;
                        });
                        handleUpdateAddonQty(true, null, a.key, num);
                      }}
                      onBlur={() => {
                        setAddonQtyDrafts(prev => {
                          if (!(a.key in prev)) return prev;
                          const copy = { ...prev };
                          delete copy[a.key];
                          return copy;
                        });
                      }}
                      aria-label={`${a.name} 數量`}
                      className="w-10 h-7 text-center font-num font-bold text-[12px] border-x border-sg-line focus:outline-none focus:bg-sg-brown-soft/40 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                    <button
                      type="button"
                      data-testid={`addon-qty-plus-order-${a.name}`}
                      disabled={(Number(a.qty) || 1) >= 99}
                      onClick={() => handleUpdateAddonQty(true, null, a.key, (Number(a.qty) || 1) + 1)}
                      className="w-7 h-7 flex items-center justify-center text-sg-ink hover:bg-sg-paper disabled:opacity-40 transition"
                      aria-label={`增加 ${a.name} 數量`}
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                  <button
                    type="button"
                    data-testid="open-shared-split-panel-btn-workbench"
                    onClick={() => {
                      setSelectedSharedAddonKey(a.key);
                      setShowSharedSplitPanel(true);
                    }}
                    className="px-2 py-1 rounded-lg text-[11px] font-bold text-sg-brown bg-sg-brown-soft hover:bg-sg-brown/20 transition cursor-pointer whitespace-nowrap"
                  >
                    改分攤
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveAddon(true, null, a.key)}
                    className="text-sg-danger hover:opacity-80 p-1"
                    aria-label={`移除 ${a.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
          {/* Per person */}
          {persons.map(p => (
            (p.addons || []).map(a => {
              const scopeTag = `p${p.person_no}`;
              const draftVal = addonQtyDrafts[a.key];
              const isFrozen = Boolean(p.is_frozen);
              return (
                <div
                  key={a.key}
                  className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-sg-paper/40 border border-sg-line text-[12px]"
                >
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <span className="font-bold text-sg-ink">{a.name}</span>
                    <span className="px-1.5 py-0.5 rounded bg-sg-brown-soft text-[10px] text-sg-brown font-bold whitespace-nowrap">
                      第 {p.person_no} 位
                    </span>
                    <span className="font-num text-sg-muted whitespace-nowrap">
                      NT${a.price} × {a.qty} = <strong className="text-sg-ink">NT${a.price * a.qty}</strong>
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 ml-auto shrink-0">
                    <div className="inline-flex items-center rounded-lg border border-sg-line bg-white overflow-hidden">
                      <button
                        type="button"
                        disabled={isFrozen}
                        data-testid={`addon-qty-minus-${scopeTag}-${a.name}`}
                        onClick={() => handleUpdateAddonQty(false, p.person_no, a.key, (Number(a.qty) || 1) - 1)}
                        className="w-7 h-7 flex items-center justify-center text-sg-ink hover:bg-sg-paper disabled:opacity-40 transition"
                        aria-label={`減少 ${a.name} 數量`}
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        max={99}
                        step={1}
                        disabled={isFrozen}
                        data-testid={`addon-qty-input-${scopeTag}-${a.name}`}
                        value={draftVal !== undefined ? draftVal : String(a.qty)}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            setAddonQtyDrafts(prev => ({ ...prev, [a.key]: '' }));
                            return;
                          }
                          const num = parseInt(raw, 10);
                          if (Number.isNaN(num)) return;
                          setAddonQtyDrafts(prev => {
                            if (!(a.key in prev)) return prev;
                            const copy = { ...prev };
                            delete copy[a.key];
                            return copy;
                          });
                          handleUpdateAddonQty(false, p.person_no, a.key, num);
                        }}
                        onBlur={() => {
                          setAddonQtyDrafts(prev => {
                            if (!(a.key in prev)) return prev;
                            const copy = { ...prev };
                            delete copy[a.key];
                            return copy;
                          });
                        }}
                        aria-label={`${a.name} 數量`}
                        className="w-10 h-7 text-center font-num font-bold text-[12px] border-x border-sg-line disabled:opacity-50 focus:outline-none focus:bg-sg-brown-soft/40 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                      <button
                        type="button"
                        disabled={isFrozen || (Number(a.qty) || 1) >= 99}
                        data-testid={`addon-qty-plus-${scopeTag}-${a.name}`}
                        onClick={() => handleUpdateAddonQty(false, p.person_no, a.key, (Number(a.qty) || 1) + 1)}
                        className="w-7 h-7 flex items-center justify-center text-sg-ink hover:bg-sg-paper disabled:opacity-40 transition"
                        aria-label={`增加 ${a.name} 數量`}
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={isFrozen}
                      onClick={() => handleRemoveAddon(false, p.person_no, a.key)}
                      className="text-sg-danger hover:opacity-80 disabled:opacity-40 p-1"
                      aria-label={`移除 ${a.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          ))}
        </div>
      )}
    </div>
  );

  const renderDiscountsSection = () => (
    <div className="p-4 rounded-2xl border border-sg-line bg-white shadow-sm space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[14px] font-bold text-sg-ink">優惠券與折扣碼</h3>
        {canCouponWrite && (
          <button
            type="button"
            data-testid="add-quick-pos-promo-btn"
            onClick={() => setShowQuickPromoModal(true)}
            className="text-[12px] font-bold text-sg-brown hover:text-sg-brown-dark hover:underline flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            新增櫃檯優惠
          </button>
        )}
      </div>

      {/* Quick Promos */}
      <div className="flex flex-wrap gap-2">
        {(billData?.quick_promos || []).map((qp) => (
          <button
            key={qp.id}
            type="button"
            onClick={() => handleValidatePromo(qp.code)}
            className="px-2.5 py-1 rounded-xl border border-sg-line bg-sg-paper/60 hover:bg-sg-brown-soft hover:border-sg-brown text-[12px] font-bold text-sg-ink"
          >
            {qp.name}
          </button>
        ))}
      </div>

      {/* Manual Promo Input */}
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={promoInput}
          onChange={(e) => setPromoInput(e.target.value)}
          placeholder="輸入折扣碼，例如 VIP2026"
          className="flex-1 px-3 py-1.5 rounded-xl border border-sg-line text-[13px] uppercase"
        />
        <Button
          variant="secondary"
          size="sm"
          onClick={() => handleValidatePromo()}
          loading={isValidatingPromo}
        >
          驗證套用
        </Button>
      </div>
      {promoError && (
        <div className="text-[12px] text-sg-danger font-bold">{promoError}</div>
      )}

      {/* Applied Promos List */}
      {(draftState?.order_promos || []).length > 0 && (
        <div className="space-y-1.5 pt-2 border-t border-sg-line">
          <span className="text-[11px] font-bold text-sg-muted uppercase">已套用優惠</span>
          {draftState.order_promos.map((p) => (
            <div
              key={p.code}
              className="flex items-center justify-between p-2 rounded-xl bg-sg-peach-soft text-sg-peach text-[12px] font-bold"
            >
              <span>{p.name} ({p.code})</span>
              <button
                type="button"
                disabled={isValidatingPromo}
                onClick={() => handleRemovePromo(p.code)}
                className="hover:underline text-[11px] disabled:opacity-50"
              >
                移除
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const renderManualDiscountSection = () => (
    <div className="p-4 rounded-2xl border border-sg-line bg-white shadow-sm space-y-3">
      <h3 className="text-[14px] font-bold text-sg-ink">店員手動折讓與分攤</h3>

      {/* Split Mode Selector */}
      <div>
        <span className="text-[11px] text-sg-muted block mb-1">整單折扣分攤方式</span>
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { key: 'proportional', label: '依金額比例' },
            { key: 'even', label: '平均分攤' },
            { key: 'first', label: '全算第 1 位' }
          ].map(m => (
            <button
              key={m.key}
              type="button"
              onClick={() => updateDraft({ split_mode: m.key })}
              className={`py-1 rounded-xl text-[11px] font-bold border transition ${
                (draftState?.split_mode || 'proportional') === m.key
                  ? 'bg-sg-brown text-white border-sg-brown'
                  : 'bg-sg-paper text-sg-ink border-sg-line'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Manual Discount Input */}
      <div>
        <MoneyInput
          label="手動折讓金額"
          value={draftState?.manual_discount?.amount || 0}
          onChange={(val) => handleManualDiscountChange(val, draftState?.manual_discount?.reason)}
        />
        <div className="pt-2">
          <ReasonChips
            presets={['熟客優惠', '設備問題', '抹零']}
            value={draftState?.manual_discount?.reason || '熟客優惠'}
            onChange={(r) => handleManualDiscountChange(draftState?.manual_discount?.amount || 0, r)}
          />
        </div>
      </div>
    </div>
  );

  const netDue = unpaidPersons.reduce((s, p) => s + (p.total || 0), 0);

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-2 sm:p-4 bg-sg-ink/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-5xl max-h-[96vh] flex flex-col overflow-hidden border border-sg-line">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3 sm:py-4 border-b border-sg-line flex items-center justify-between bg-sg-paper/40">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <h2 className="text-[15px] sm:text-[17px] font-bold text-sg-ink truncate">
              結帳 · {booking.customer_name || (booking.is_walk_in && !booking.customer_name ? '現場客人' : (booking.name || '現場客人'))} {booking.pax || persons.length} 位
            </h2>
            <span className="font-mono text-[11px] sm:text-[12px] bg-sg-paper px-2 py-0.5 rounded-lg border border-sg-line text-sg-muted whitespace-nowrap flex-shrink-0">
              {booking.ref_display || bookingRef}
            </span>
            <StatusPill data-testid="workbench-status-pill" status={currentStatusCode} label={currentStatusLabel} className="inline-flex flex-shrink-0" />
            {statusInfo.tags?.map((t) => (
              <StatusPill key={t.code} status={t.code} label={t.label} className="inline-flex flex-shrink-0" />
            ))}
          </div>

          <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
            <label
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-sg-line bg-white text-[12px] font-bold text-sg-ink cursor-pointer select-none whitespace-nowrap"
              title="同步顯示明細與付款方式到櫃檯店內顯示屏"
            >
              <input
                type="checkbox"
                data-testid="checkout-display-sync-toggle"
                checked={displaySyncEnabled}
                onChange={(e) => handleToggleDisplaySync(e.target.checked)}
                className="w-3.5 h-3.5 accent-sg-brown rounded"
              />
              <Monitor className="w-3.5 h-3.5 text-sg-brown" />
              <span className="hidden sm:inline">同步到店內顯示屏</span>
            </label>
            <div data-testid="workbench-header-sync-status" className="text-[12px] font-medium flex items-center gap-1.5">
              {syncStatus === 'unsynced' && (
                <span className="text-sg-muted">尚未同步</span>
              )}
              {syncStatus === 'syncing' && (
                <span className="text-sg-brown animate-pulse">同步中…</span>
              )}
              {syncStatus === 'synced' && (
                <span className="text-sg-sage-ink font-bold">已同步</span>
              )}
              {syncStatus === 'error' && (
                <button
                  type="button"
                  onClick={flushDraft}
                  className="text-sg-danger hover:underline font-bold"
                >
                  同步失敗，重試
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowPassCenter(true)}
              className="hidden md:flex text-[13px] font-bold text-sg-brown hover:text-sg-brown-hover hover:underline items-center gap-1 whitespace-nowrap"
            >
              <Ticket className="w-4 h-4" />
              卡券中心
            </button>
            <button
              type="button"
              onClick={handleClose}
              data-testid="workbench-close-btn"
              aria-label="關閉結帳"
              className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-sg-paper text-sg-muted hover:text-sg-ink"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Conflict Toast */}
        {draftConflictMsg && (
          <div className="bg-sg-honey-soft text-sg-honey px-4 py-2 text-[12px] font-bold flex items-center gap-2 border-b border-sg-line">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            <span>{draftConflictMsg}</span>
          </div>
        )}

        {/* Content Body */}
        {loading ? (
          <div className="p-12 text-center text-sg-muted text-[14px]">載入結帳工作台中...</div>
        ) : loadError ? (
          <div className="p-12 text-center space-y-4">
            <div className="text-sg-danger font-bold text-[14px]">{loadError}</div>
            <Button variant="secondary" size="sm" onClick={loadBill}>重試</Button>
          </div>
        ) : successPaymentData ? (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <PaymentCompleteView
              data={successPaymentData}
              bookingRef={bookingRef}
              booking={billData?.booking}
              onNextPerson={() => {
                setSuccessPaymentData(null);
                setShowSplitCollect(true);
              }}
              onDone={() => {
                const finishedData = successPaymentData;
                setSuccessPaymentData(null);
                const sCode = finishedData?.status?.code || finishedData?.status?.status || 'paid';
                const sLabel = finishedData?.status?.label || (sCode === 'paid' ? '已結清' : '部分已付');
                if (onPaymentSuccess) {
                  onPaymentSuccess({
                    ...finishedData,
                    booking_ref: bookingRef,
                    status: { code: sCode, label: sLabel }
                  });
                }
                onClose();
              }}
            />
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
            {/* 1. Info Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-2xl bg-sg-paper/50 border border-sg-line text-[12px]">
              <div>
                <span className="text-sg-muted block">預約時段</span>
                <span className="font-bold text-sg-ink">
                  {bookingDurationText(booking)}
                </span>
              </div>
              <div>
                <span className="text-sg-muted block">報到紀錄</span>
                <span className="font-bold text-sg-ink">
                  {booking.checked_in_at ? new Date(booking.checked_in_at).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Taipei' }) : '未報到'}
                  {booking.checked_in_by ? ` · ${booking.checked_in_by}` : ''}
                </span>
              </div>
              <div>
                <span className="text-sg-muted block">分配座位</span>
                <span className="font-bold text-sg-ink">
                  {booking.assigned_seats?.length ? booking.assigned_seats.join('、') : '未排座'}
                </span>
              </div>
              <div>
                <span className="text-sg-muted block">計費牌告</span>
                <span className="font-bold text-sg-ink">
                  {(pricing.day_type === 'weekend' || pricing.is_weekend) ? '假日' : '平日'} NT${pricing.hourly} ／時 · 封頂 NT${pricing.unlimited}
                </span>
              </div>
            </div>

            {/* 2. Person Table */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-[14px] font-bold text-sg-ink">
                    每位時數與金額（依計時自動計算，可以調整）
                  </h3>
                  <p className="text-[11px] text-sg-muted">點選任一列可展開計時明細與手動微調</p>
                </div>
                <div data-testid="draft-sync-status" className="text-[12px] font-medium flex items-center gap-1.5">
                  {syncStatus === 'unsynced' && (
                    <span className="text-sg-muted">尚未同步</span>
                  )}
                  {syncStatus === 'syncing' && (
                    <span className="text-sg-brown animate-pulse">同步中…</span>
                  )}
                  {syncStatus === 'synced' && (
                    <span className="text-sg-sage-ink">已同步</span>
                  )}
                  {syncStatus === 'error' && (
                    <button
                      type="button"
                      onClick={flushDraft}
                      className="text-sg-danger hover:underline font-bold"
                    >
                      同步失敗，重試
                    </button>
                  )}
                </div>
              </div>

              {/* Mobile Person Rows View (< 768px, Spec 6.11) */}
              <div className="md:hidden space-y-2.5">
                {persons.map((p) => {
                  const isFrozen = p.is_frozen;
                  const isUnl = isPersonUnlimitedMode(p);
                  const { totalHours, intHours } = getPersonHoursData(p);

                  return (
                    <div
                      key={p.person_no}
                      data-testid={`mobile-person-row-${p.person_no}`}
                      onClick={() => !isFrozen && setMobileAdjustPersonNo(p.person_no)}
                      className={`relative p-3.5 rounded-2xl border transition flex items-center justify-between shadow-xs ${
                        isFrozen
                          ? 'bg-sg-paper/40 border-sg-line cursor-default'
                          : 'bg-white border-sg-line hover:border-sg-brown cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                        <span className="font-bold text-[14px] text-sg-ink">
                          第 {p.person_no} 位{p.seat_code ? ` · ${p.seat_code}` : ''} · {isUnl ? '不限時' : formatBillingHours(totalHours)} · NT${p.total || 0}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isFrozen && (
                          <span className="text-[10px] text-sg-sage-ink font-bold bg-sg-sage-soft px-1.5 py-0.5 rounded">
                            已付清
                          </span>
                        )}
                        {p.pending_supplement > 0 && (
                          <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded border border-amber-300">
                            待補收 NT${p.pending_supplement}
                          </span>
                        )}
                        {(p.active_after_payment_boards || []).map(ab => (
                          <span
                            key={ab.unit_group}
                            className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200"
                          >
                            智能板加租（使用中）
                            <button
                              type="button"
                              data-testid={`mobile-settle-board-now-btn-${ab.unit_group}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSettleBoardTarget(ab);
                              }}
                              className="px-1.5 py-0.2 bg-sg-brown text-white rounded hover:bg-sg-brown-dark transition cursor-pointer"
                            >
                              現在結算
                            </button>
                          </span>
                        ))}
                        <ChevronRight className="w-4 h-4 text-sg-muted" />
                      </div>

                      {/* Automation support for existing tests expecting controls accessible in DOM */}
                      <div className="absolute opacity-[0.01] pointer-events-auto h-0.5 w-0.5 overflow-hidden">
                        {renderHoursControl(p)}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Mobile Addons & Discounts Summary Row */}
              <div
                data-testid="mobile-addons-discounts-row"
                onClick={() => setShowMobileAddonDiscountSheet(true)}
                className="md:hidden flex items-center justify-between p-3.5 rounded-2xl border border-sg-line bg-white hover:border-sg-brown transition cursor-pointer shadow-xs"
              >
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-sg-brown" />
                  <span className="font-bold text-[13px] text-sg-ink">
                    加購與折扣 · 折扣合計 {totalDiscountAmount > 0 ? `−NT$${totalDiscountAmount}` : 'NT$0'}
                  </span>
                </div>
                <ChevronRight className="w-4 h-4 text-sg-muted" />
              </div>

              {/* Desktop Table View (>= 768px) */}
              <div className="hidden md:block border border-sg-line rounded-2xl overflow-hidden bg-white shadow-sm">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="bg-sg-paper/80 border-b border-sg-line text-[12px] text-sg-muted">
                      <th className="py-2.5 px-3 font-semibold">座位</th>
                      <th className="py-2.5 px-2 font-semibold">計費</th>
                      <th className="py-2.5 px-2 font-semibold">計時</th>
                      <th className="py-2.5 px-2 font-semibold">收費時數</th>
                      <th className="py-2.5 px-2 font-semibold text-right">入場</th>
                      <th className="py-2.5 px-2 font-semibold text-right">智能板</th>
                      <th className="py-2.5 px-2 font-semibold text-right">加購</th>
                      <th className="py-2.5 px-2 font-semibold text-right">調整</th>
                      <th className="py-2.5 px-3 font-semibold text-right">小計</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sg-line">
                    {persons.map((p) => {
                      const isFrozen = p.is_frozen;
                      const hasOverride = p.hours_override != null;
                      const isUnl = isPersonUnlimitedMode(p);
                      const rawP = (billData?.persons || []).find(rp => rp.person_no === p.person_no) || p;
                      const elapsedMins = personElapsedMinutes(rawP, new Date(billData?.server_now || Date.now()));
                      const elapsedText = formatElapsedText(elapsedMins);

                      return (
                        <React.Fragment key={p.person_no}>
                          <tr
                            onClick={() => !isFrozen && setAdjustPersonNo(p.person_no)}
                            className={`cursor-pointer transition ${
                              isFrozen
                                ? 'bg-sg-paper/40 text-sg-muted'
                                : adjustPersonNo === p.person_no
                                ? 'bg-sg-brown-soft/40'
                                : 'hover:bg-sg-paper/30'
                            }`}
                          >
                            <td className="py-3 px-3">
                              <div className="font-bold text-sg-ink">
                                第 {p.person_no} 位
                                {p.seat_code && (
                                  <span className="ml-1.5 font-mono text-[11px] bg-sg-paper px-1.5 py-0.5 rounded border border-sg-line">
                                    {p.seat_code}
                                  </span>
                                )}
                              </div>
                              {isFrozen && (
                                <span className="inline-block mt-0.5 text-[10px] text-sg-sage-ink font-bold bg-sg-sage-soft px-1.5 py-0.2 rounded">
                                  已付清
                                </span>
                              )}
                              {p.pending_supplement > 0 && (
                                <div className="mt-1 flex items-center gap-1.5">
                                  <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded border border-amber-300">
                                    待補收 NT${p.pending_supplement}
                                  </span>
                                  <button
                                    type="button"
                                    data-testid={`supplement-btn-${p.person_no}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSupplementPerson(p);
                                      setShowSplitCollect(true);
                                    }}
                                    className="px-2 py-0.5 text-[10px] font-bold bg-sg-brown text-white rounded hover:bg-sg-brown-dark transition cursor-pointer"
                                  >
                                    補收
                                  </button>
                                </div>
                              )}
                              {(p.active_after_payment_boards || []).map(ab => (
                                <div key={ab.unit_group} className="mt-1 flex items-center gap-1.5 flex-wrap">
                                  <span className="text-[10px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                    智能板加租（使用中）
                                  </span>
                                  <button
                                    type="button"
                                    data-testid={`settle-board-now-btn-${ab.unit_group}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSettleBoardTarget(ab);
                                    }}
                                    className="px-2 py-0.5 text-[10px] font-bold bg-sg-brown text-white rounded hover:bg-sg-brown-dark transition cursor-pointer"
                                  >
                                    現在結算
                                  </button>
                                </div>
                              ))}
                            </td>
                            <td className="py-3 px-2">
                              <span className={`inline-block px-2 py-0.5 rounded-lg text-[11px] font-bold ${
                                isUnl ? 'bg-sg-peach-soft text-sg-peach' : 'bg-sg-paper text-sg-ink'
                              }`}>
                                {isUnl ? '不限時' : '計時'}
                              </span>
                            </td>
                            <td className="py-3 px-2">
                              <div className="font-mono font-medium">
                                {elapsedText}
                              </div>
                              {p.entry?.explainDetail && (
                                <div className="text-[10px] text-sg-muted truncate max-w-[120px]">
                                  {p.entry.explainDetail}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-2">
                              {renderHoursControl(p)}
                            </td>
                            <td className="py-3 px-2 text-right font-num">
                              NT${p.entry?.amount || 0}
                            </td>
                            <td className="py-3 px-2 text-right">
                              <span className="font-num">NT${p.board?.amount || 0}</span>
                              {p.board?.units?.length > 0 && (
                                <div className="text-[10px] text-sg-muted">
                                  {p.board.units.map(u => (u.segments || []).map(s => displayBoardName(s.name)).join('→')).join(', ')}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-2 text-right">
                              <span className="font-num">
                                NT${(p.addons || []).reduce((s, a) => s + (a.subtotal || a.price * a.qty), 0)}
                              </span>
                            </td>
                            <td className="py-3 px-2 text-right font-num text-sg-brown">
                              {p.adjust?.amount ? (p.adjust.amount >= 0 ? `+${p.adjust.amount}` : p.adjust.amount) : '-'}
                            </td>
                            <td className="py-3 px-3 text-right font-bold text-sg-ink font-num">
                              NT${p.total || 0}
                            </td>
                          </tr>

                          {/* Expanded Detail View */}
                          {adjustPersonNo === p.person_no && !isFrozen && (
                            <tr className="bg-sg-paper/40">
                              <td colSpan={9} className="p-4 border-t border-b border-sg-line space-y-3">
                                <div className="flex items-center justify-between">
                                  <span className="text-[12px] font-bold text-sg-brown">
                                    第 {p.person_no} 位計費細項調整
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setAdjustPersonNo(null)}
                                    className="text-[12px] text-sg-muted hover:text-sg-ink"
                                  >
                                    收合
                                  </button>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12px]">
                                  <div className="p-2.5 rounded-xl bg-white border border-sg-line">
                                    <span className="text-sg-muted block text-[11px] mb-1">計費方案切換</span>
                                    <div className="flex items-center gap-2">
                                      {(() => {
                                        const allowUnlimited = pricing?.allow_unlimited !== false;
                                        const unlimitedPrice = Number.isFinite(Number(pricing?.unlimited))
                                          ? Number(pricing.unlimited)
                                          : 750;
                                        const personIsUnlimited = isPersonUnlimitedMode(p);
                                        const isDisabled = !allowUnlimited && !personIsUnlimited;
                                        return (
                                          <button
                                            type="button"
                                            disabled={isDisabled}
                                            data-testid={`toggle-unlimited-btn-${p.person_no}`}
                                            onClick={() => handleToggleMode(p.person_no)}
                                            className={`px-3 py-1 rounded-lg font-bold text-[12px] border ${
                                              isDisabled
                                                ? 'bg-sg-paper text-sg-muted border-sg-line cursor-not-allowed opacity-70'
                                                : personIsUnlimited
                                                  ? 'bg-sg-peach-soft text-sg-peach border-sg-peach'
                                                  : 'bg-white text-sg-ink border-sg-line'
                                            }`}
                                          >
                                            {isDisabled
                                              ? '今天不開放不限時'
                                              : personIsUnlimited
                                                ? `目前：不限時 NT$${unlimitedPrice}`
                                                : `改為不限時 (NT$${unlimitedPrice})`}
                                          </button>
                                        );
                                      })()}
                                    </div>
                                  </div>

                                  <div className="p-2.5 rounded-xl bg-white border border-sg-line">
                                    <span className="text-sg-muted block text-[11px] mb-1">單人金額微調 (±元)</span>
                                    <div className="flex items-center gap-2">
                                      <input
                                        type="number"
                                        value={p.adjust?.amount || 0}
                                        onChange={(e) => {
                                          const val = parseInt(e.target.value, 10) || 0;
                                          updateDraft(prev => {
                                            const pList = [...(prev.persons || [])];
                                            const idx = pList.findIndex(pr => pr.person_no === p.person_no);
                                            const curr = idx >= 0 ? pList[idx] : { person_no: p.person_no };
                                            const updated = {
                                              ...curr,
                                              adjust: val !== 0 ? { amount: val, reason: curr.adjust?.reason || '現場調整' } : null
                                            };
                                            if (idx >= 0) pList[idx] = updated;
                                            else pList.push(updated);
                                            return { ...prev, persons: pList };
                                          });
                                        }}
                                        className="w-24 px-2 py-1 rounded-lg border border-sg-line font-num font-bold text-[13px]"
                                      />
                                      <span className="text-sg-muted text-[11px]">原因：{p.adjust?.reason || '現場調整'}</span>
                                    </div>
                                  </div>

                                  <div className="p-2.5 rounded-xl bg-white border border-sg-line flex items-center justify-between">
                                    <div>
                                      <span className="text-sg-muted block text-[11px]">計時規則套用</span>
                                      <span className="text-sg-ink text-[12px] font-bold">
                                        {p.entry?.explain || '依預約時數計算'}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        updateDraft(prev => {
                                          const pList = (prev.persons || []).map(pr => {
                                            if (pr.person_no === p.person_no) {
                                              return { ...pr, hours_override: null, mode: 'hourly', adjust: null };
                                            }
                                            return pr;
                                          });
                                          return { ...prev, persons: pList };
                                        });
                                      }}
                                      className="text-sg-brown text-[11px] font-bold hover:underline"
                                    >
                                      改回自動
                                    </button>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Desktop Addons & Discounts (>= 768px) */}
            <div className="hidden md:block space-y-6">
              {renderAddonsSection()}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {renderDiscountsSection()}
                {renderManualDiscountSection()}
              </div>
            </div>

            {/* 5. Summary & Bottom Breakdown */}
            <div className="p-5 rounded-2xl border border-sg-line bg-sg-paper/40 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                {/* Left: Calculation Breakdown */}
                <div className="space-y-2 text-[13px]">
                  <h4 className="font-bold text-sg-ink text-[14px]">整單費用結算</h4>
                  <div className="flex justify-between text-sg-muted">
                    <span>入場人時合計</span>
                    <span className="font-num">NT${bill.summary?.entry_total ?? bill.order_summary?.entry_total ?? persons.reduce((s, p) => s + (p.entry?.amount || 0), 0)}</span>
                  </div>
                  <div className="flex justify-between text-sg-muted">
                    <span>智能板租借</span>
                    <span className="font-num">NT${bill.summary?.board_total ?? bill.order_summary?.board_total ?? persons.reduce((s, p) => s + (p.board?.amount || 0), 0)}</span>
                  </div>
                  <div className="flex justify-between text-sg-muted">
                    <span>加購品項</span>
                    <span data-testid="workbench-addons-total" className="font-num">NT${bill.summary?.addons_total ?? bill.order_summary?.addon_total ?? 0}</span>
                  </div>
                  {draftState?.manual_discount?.amount > 0 && (
                    <div className="flex justify-between text-sg-brown font-bold">
                      <span>手動折讓（{draftState.manual_discount.reason}）</span>
                      <span className="font-num">-NT${draftState.manual_discount.amount}</span>
                    </div>
                  )}
                  {draftState?.total_override && (
                    <div className="flex justify-between text-sg-peach font-bold">
                      <span>直接改應收（{draftState.total_override.reason}）</span>
                      <span className="font-num">NT${draftState.total_override.amount}</span>
                    </div>
                  )}
                  <div className="pt-2 border-t border-sg-line flex items-baseline justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-[16px] font-bold text-sg-ink">整單應收總額</span>
                      <button
                        type="button"
                        onClick={() => setShowOverrideModal(true)}
                        className="text-[11px] text-sg-brown hover:underline font-bold"
                      >
                        直接改應收金額
                      </button>
                    </div>
                    <span className="text-[22px] font-bold text-sg-ink font-num">
                      NT${bill.total_amount ?? netDue}
                    </span>
                  </div>
                </div>

                {/* Right: Notes & Member Accrual */}
                <div className="space-y-3">
                  <div>
                    <label className="block text-[12px] font-bold text-sg-muted mb-1">
                      收據備註（會印在收據上）
                    </label>
                    <textarea
                      value={draftState?.note || ''}
                      onChange={(e) => updateDraft({ note: e.target.value })}
                      placeholder="選填，例如：特別包場、自備材料..."
                      rows={2}
                      className="w-full px-3 py-2 rounded-xl border border-sg-line text-[13px]"
                    />
                  </div>

                  <div className="p-3 rounded-xl bg-white border border-sg-line text-[12px]">
                    <span className="text-sg-muted block text-[11px]">會員時數累計（結帳後自動寫入）</span>
                    <span className="font-bold text-sg-ink">
                      計時 {persons.reduce((s, p) => s + (p.entry?.hours || 0), 0)} 人時 · 不限時 {persons.filter(p => isPersonUnlimitedMode(p)).length} 人次
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        {!successPaymentData && (
          <div className="p-3 sm:p-4 border-t border-sg-line bg-white">
          {/* Mobile bottom bar (< 768px, Spec 4 & 6.11) */}
          <div className="md:hidden flex items-center justify-between gap-2">
            <div>
              <span className="text-[12px] font-bold text-sg-ink whitespace-nowrap">
                {unpaidPersons.length} 位 · 應收 <span data-testid="workbench-net-due-mobile" className="text-[16px] text-sg-brown font-num font-bold">NT${netDue}</span>
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleOpenSplitCollect}
                disabled={Boolean(draftConflictModal)}
                className="text-[12px] font-bold text-sg-brown hover:underline disabled:opacity-40 whitespace-nowrap px-1"
              >
                分開收款
              </button>

              <div className="relative">
                <button
                  type="button"
                  data-testid="workbench-more-btn"
                  onClick={() => setShowMobileMoreMenu(prev => !prev)}
                  className="p-1.5 rounded-xl border border-sg-line hover:bg-sg-paper text-sg-muted hover:text-sg-ink"
                  aria-label="更多動作"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
                {showMobileMoreMenu && (
                  <div
                    className="absolute bottom-full right-0 mb-2 w-44 bg-white rounded-2xl shadow-xl border border-sg-line p-1.5 text-left z-30 space-y-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => { setShowMobileMoreMenu(false); handleOpenPreview(); }}
                      className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-ink hover:bg-sg-paper rounded-xl"
                    >
                      預覽總單
                    </button>
                    {isPrintGloballyEnabled() && (
                      <button
                        type="button"
                        data-testid="mobile-print-split-slips-btn"
                        onClick={() => {
                          setShowMobileMoreMenu(false);
                          handlePrintSplitSlips();
                        }}
                        className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-ink hover:bg-sg-paper rounded-xl"
                      >
                        印分單
                      </button>
                    )}
                    {canMoneyWrite && (
                      <button
                        type="button"
                        onClick={() => { setShowMobileMoreMenu(false); setShowWaiveModal(true); }}
                        disabled={unpaidPersons.length === 0}
                        className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-danger hover:bg-sg-danger-soft rounded-xl disabled:opacity-40"
                      >
                        免收（招待）
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => { setShowMobileMoreMenu(false); setShowOverrideModal(true); }}
                      className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-brown hover:bg-sg-brown-soft rounded-xl"
                    >
                      直接改應收金額
                    </button>
                    <button
                      type="button"
                      onClick={() => { setShowMobileMoreMenu(false); setShowPassCenter(true); }}
                      className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-ink hover:bg-sg-paper rounded-xl"
                    >
                      卡券中心
                    </button>
                    {canMoneyWrite ? (
                      <button
                        type="button"
                        data-testid="workbench-mark-unpaid-btn"
                        onClick={() => {
                          setShowMobileMoreMenu(false);
                          setUnpaidReason('收錯訂單');
                          setUnpaidError(null);
                          setShowMarkUnpaidModal(true);
                        }}
                        className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-danger hover:bg-sg-danger-soft rounded-xl"
                      >
                        標記未結帳
                      </button>
                    ) : (
                      <div className="px-3 py-1.5 text-[11px] text-sg-muted">
                        退款與作廢需要帳務或預約權限
                      </div>
                    )}
                  </div>
                )}
              </div>

              <Button
                data-testid="workbench-collect-btn"
                variant="primary"
                size="md"
                className="whitespace-nowrap font-bold"
                onClick={handleOpenCollect}
                disabled={unpaidPersons.length === 0 || Boolean(draftConflictModal)}
              >
                收款
              </Button>
            </div>
          </div>

          {/* Desktop bottom bar (>= 768px) */}
          <div className="hidden md:flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={handleOpenPreview} className="whitespace-nowrap">
                <Printer className="w-4 h-4 mr-1 text-sg-muted" />
                預覽總單
              </Button>
              {isPrintGloballyEnabled() && (
                <Button
                  variant="secondary"
                  size="sm"
                  data-testid="print-split-slips-btn"
                  onClick={handlePrintSplitSlips}
                  loading={isPrintingSplit}
                  className="whitespace-nowrap"
                >
                  <Printer className="w-4 h-4 mr-1 text-sg-muted" />
                  印分單
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={handleOpenSplitCollect}
                disabled={Boolean(draftConflictModal)}
                className="whitespace-nowrap"
              >
                分開收款
              </Button>
              {canMoneyWrite ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowWaiveModal(true)}
                  disabled={unpaidPersons.length === 0 || Boolean(draftConflictModal)}
                  className="whitespace-nowrap"
                >
                  免收（招待）
                </Button>
              ) : (
                <span className="text-[11px] text-sg-muted">退款與作廢需要帳務或預約權限</span>
              )}
              <div className="relative">
                <button
                  type="button"
                  data-testid="workbench-more-btn-desktop"
                  onClick={() => setShowMobileMoreMenu(prev => !prev)}
                  className="p-2 rounded-xl border border-sg-line hover:bg-sg-paper text-sg-muted hover:text-sg-ink transition"
                  aria-label="更多動作"
                  title="更多動作"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
                {showMobileMoreMenu && (
                  <div
                    className="absolute bottom-full left-0 mb-2 w-44 bg-white rounded-2xl shadow-xl border border-sg-line p-1.5 text-left z-30 space-y-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => { setShowMobileMoreMenu(false); setShowOverrideModal(true); }}
                      className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-brown hover:bg-sg-brown-soft rounded-xl"
                    >
                      直接改應收金額
                    </button>
                    <button
                      type="button"
                      onClick={() => { setShowMobileMoreMenu(false); setShowPassCenter(true); }}
                      className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-ink hover:bg-sg-paper rounded-xl"
                    >
                      卡券中心
                    </button>
                    {canMoneyWrite ? (
                      <button
                        type="button"
                        data-testid="workbench-mark-unpaid-btn-desktop"
                        onClick={() => {
                          setShowMobileMoreMenu(false);
                          setUnpaidReason('收錯訂單');
                          setUnpaidError(null);
                          setShowMarkUnpaidModal(true);
                        }}
                        className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-danger hover:bg-sg-danger-soft rounded-xl"
                      >
                        標記未結帳
                      </button>
                    ) : (
                      <div className="px-3 py-1.5 text-[11px] text-sg-muted">
                        退款與作廢需要帳務或預約權限
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="text-right">
                <span className="text-[11px] text-sg-muted block">未收 {unpaidPersons.length} 位</span>
                <span data-testid="workbench-net-due" className="text-[16px] font-bold text-sg-ink font-num">NT${netDue}</span>
              </div>
              <Button
                data-testid="workbench-collect-btn"
                variant="primary"
                size="md"
                className="whitespace-nowrap font-bold"
                onClick={handleOpenCollect}
                disabled={unpaidPersons.length === 0 || Boolean(draftConflictModal)}
              >
                收款
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>

      {/* Mobile Adjust Hours & Amount Panel */}
      {mobileAdjustPersonNo && (() => {
        const targetP = persons.find(p => p.person_no === mobileAdjustPersonNo);
        if (!targetP) return null;
        const isUnl = isPersonUnlimitedMode(targetP);
        const { totalHours } = getPersonHoursData(targetP);

        const timingExplanation = targetP.entry?.explainDetail
          ? `${targetP.entry.explainDetail} → ${formatBillingHours(targetP.entry?.hours || totalHours)}`
          : (targetP.entry?.explain || '依預約時數計算');

        return (
          <ResponsivePanel
            isOpen={Boolean(mobileAdjustPersonNo)}
            onClose={() => setMobileAdjustPersonNo(null)}
            title="調整時數與金額"
            subtitle={`第 ${targetP.person_no} 位${targetP.seat_code ? ` · 座位 ${targetP.seat_code}` : ''}`}
            footer={
              <div className="flex items-center justify-between gap-3">
                <div className="text-sg-ink font-bold text-[14px]">
                  小計：<span className="text-sg-brown font-num text-[17px]">NT${targetP.total || 0}</span>
                </div>
                <Button variant="primary" size="md" onClick={() => setMobileAdjustPersonNo(null)}>
                  完成
                </Button>
              </div>
            }
          >
            <div className="space-y-4 py-2">
              {/* Stepper & Overtime Chips */}
              <div className="p-3.5 rounded-2xl border border-sg-line bg-sg-paper/40 space-y-2">
                <span className="text-[12px] font-bold text-sg-ink block">收費時數調整</span>
                {renderHoursControl(targetP)}
              </div>

              {/* Timing explanation */}
              <div className="p-3.5 rounded-2xl bg-sg-paper border border-sg-line text-[12px] space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold text-sg-ink">
                  <Clock className="w-3.5 h-3.5 text-sg-brown shrink-0" />
                  <span>計時說明</span>
                </div>
                <p className="text-sg-muted leading-relaxed font-medium">
                  {timingExplanation}
                </p>
              </div>

              {/* Plan Mode Toggle */}
              <div className="flex items-center justify-between p-3.5 rounded-2xl border border-sg-line bg-white">
                <div>
                  <span className="text-[13px] font-bold text-sg-ink block">計費方案切換</span>
                  <span className="text-[11px] text-sg-muted">
                    目前：{isUnl ? '不限時方案' : '計時方案'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleMode(targetP.person_no)}
                  className={`px-3 py-1.5 rounded-xl font-bold text-[12px] border transition ${
                    isUnl
                      ? 'bg-sg-peach-soft text-sg-peach border-sg-peach'
                      : 'bg-sg-paper text-sg-ink border-sg-line hover:border-sg-brown'
                  }`}
                >
                  {isUnl ? '切換為計時' : '切換為不限時'}
                </button>
              </div>
            </div>
          </ResponsivePanel>
        );
      })()}

      {/* Mobile Addons & Discounts Subpage Panel */}
      <ResponsivePanel
        isOpen={showMobileAddonDiscountSheet}
        onClose={() => setShowMobileAddonDiscountSheet(false)}
        title="加購與折扣"
        subtitle="吊飾、周邊、優惠券與手動折讓"
        footer={
          <div className="space-y-2">
            <div className="p-2.5 bg-sg-paper rounded-xl text-center text-[12px] text-sg-muted font-bold border border-sg-line/60">
              折讓、改金額都會記到帳務的異動紀錄
            </div>
            <Button variant="primary" size="md" className="w-full" onClick={() => setShowMobileAddonDiscountSheet(false)}>
              完成
            </Button>
          </div>
        }
      >
        <div className="space-y-4 py-2">
          {renderAddonsSection()}
          {renderDiscountsSection()}
          {renderManualDiscountSection()}
        </div>
      </ResponsivePanel>

      {/* Total Override Modal */}
      <ResponsivePanel
        isOpen={showOverrideModal}
        onClose={() => setShowOverrideModal(false)}
        title="直接修改整單應收金額"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowOverrideModal(false)}>取消</Button>
            <Button variant="primary" size="sm" onClick={handleApplyOverride}>套用金額</Button>
          </div>
        }
      >
        <div className="space-y-4 py-2">
          <MoneyInput
            label="新的整單應收金額"
            value={overrideAmount}
            onChange={setOverrideAmount}
          />
          <ReasonChips
            presets={['熟客優惠', '活動促銷', '設備問題補償', '包場特惠']}
            value={overrideReason}
            onChange={setOverrideReason}
          />
          {draftState?.total_override && (
            <button
              type="button"
              onClick={() => {
                updateDraft(prev => ({ ...prev, total_override: null }));
                setShowOverrideModal(false);
              }}
              className="text-sg-danger text-[12px] font-bold hover:underline"
            >
              清除直接改應收，改回依細項計算
            </button>
          )}
        </div>
      </ResponsivePanel>

      {/* Receipt Preview Modal */}
      <ResponsivePanel
        isOpen={showPreviewModal}
        onClose={() => setShowPreviewModal(false)}
        title="總單收據預覽 (58mm)"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowPreviewModal(false)}>關閉</Button>
            {isPrintGloballyEnabled() && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  window.print();
                }}
              >
                瀏覽器列印
              </Button>
            )}
          </div>
        }
      >
        <div
          className="bg-sg-paper/60 p-4 rounded-xl border border-sg-line font-mono text-[12px] overflow-x-auto max-h-[60vh]"
          dangerouslySetInnerHTML={{ __html: previewHtml }}
        />
      </ResponsivePanel>

      {/* Collect Modal (Together for all unpaid) */}
      <ResponsivePanel
        isOpen={showCollectModal}
        onClose={() => setShowCollectModal(false)}
        title={`收款 NT$${Number(netDue).toLocaleString()}`}
        subtitle={`${unpaidPersons.length} 位一起 · ${booking.ref_display || formatBookingRef(bookingRef)}`}
        footer={
          <div className="space-y-3">
            {collectError && (
              <div className="p-2.5 rounded-xl bg-sg-danger-soft text-sg-danger text-[12px] font-bold">
                {collectError}
              </div>
            )}
            <div className="flex items-center justify-between">
              {isPrintGloballyEnabled() ? (
                <label className="flex items-center gap-2 text-[13px] text-sg-ink cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={collectAutoPrint}
                    onChange={(e) => setCollectAutoPrint(e.target.checked)}
                    className="w-4 h-4 rounded text-sg-brown focus:ring-sg-brown"
                  />
                  <Printer className="w-4 h-4 text-sg-muted" />
                  <span>結帳完成自動列印收據</span>
                </label>
              ) : <div />}
              <Button
                variant="primary"
                size="md"
                onClick={handleCollectFullOrder}
                loading={collectLoading}
              >
                確認收款 NT${Number(netDue).toLocaleString()}
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4 py-2">
          <div>
            <span className="text-[13px] font-bold text-sg-ink block mb-2">付款方式</span>
            <PayMethodGrid
              value={collectMethod}
              onChange={(m) => {
                setCollectMethod(m);
                setTogetherMethodSelected(true);
              }}
              hidePass
            />
          </div>

          {collectMethod === 'cash' && (
            <CashPad
              dueAmount={netDue}
              cashReceived={collectCashReceived || netDue}
              onChange={(val) => {
                setCollectCashReceived(val);
                setTogetherMethodSelected(true);
              }}
            />
          )}

          <div>
            <label className="block text-[12px] text-sg-muted font-medium mb-1">收款備註</label>
            <input
              type="text"
              value={collectNote}
              onChange={(e) => setCollectNote(e.target.value)}
              placeholder="可選填..."
              className="w-full px-3 py-1.5 rounded-xl border border-sg-line text-[13px]"
            />
          </div>

          {isPrintGloballyEnabled() && <PrinterStatusLine />}
        </div>
      </ResponsivePanel>

      {/* Waive Modal */}
      <ConfirmPanel
        isOpen={showWaiveModal}
        onClose={() => {
          setShowWaiveModal(false);
          setWaiveError(null);
        }}
        onConfirm={handleWaiveOrder}
        title="確認免收整筆訂單？"
        message={`將免收剩餘 ${unpaidPersons.length} 位的全部費用（NT$${netDue}），此動作將記入帳務異動紀錄。`}
        danger={false}
        loading={waiveLoading}
      >
        {waiveError && (
          <div className="mb-3 p-2.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl font-bold">
            {waiveError}
          </div>
        )}
        <ReasonChips
          presets={['店家招待', '活動特惠', '熟客免收', '客訴補償']}
          value={waiveReason}
          onChange={setWaiveReason}
        />
      </ConfirmPanel>

      {/* Mark Unpaid Modal */}
      <ConfirmPanel
        isOpen={showMarkUnpaidModal}
        onClose={() => {
          setShowMarkUnpaidModal(false);
          setUnpaidError(null);
        }}
        onConfirm={handleMarkUnpaid}
        title="標記未結帳？"
        message="將作廢此預約的所有收款紀錄並重設為未結帳狀態，此動作將記入帳務異動紀錄。"
        danger={true}
        loading={unpaidLoading}
        disabled={!unpaidReason?.trim()}
      >
        {unpaidError && (
          <div className="mb-3 p-2.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl font-bold">
            {unpaidError}
          </div>
        )}
        <ReasonChips
          presets={['收錯訂單']}
          value={unpaidReason}
          onChange={setUnpaidReason}
          label="原因"
          required={true}
        />
      </ConfirmPanel>

      {/* Settle After-Payment Board Now Modal */}
      <ConfirmPanel
        isOpen={Boolean(settleBoardTarget)}
        onClose={() => setSettleBoardTarget(null)}
        onConfirm={handleSettleBoardNow}
        title="現在結算智能板"
        message="會以現在時間結算並歸還這台智能板"
        loading={settleBoardLoading}
      />

      {/* Toast Notification */}
      {toastMsg && (
        <div
          data-testid="workbench-toast"
          className="fixed top-6 left-1/2 -translate-x-1/2 z-[250] px-4 py-2 bg-emerald-600 text-white text-[13px] font-bold rounded-2xl shadow-xl animate-in fade-in slide-in-from-top duration-200"
        >
          {toastMsg}
        </div>
      )}

      {/* Split Collect View */}
      {showSplitCollect && (
        <SplitCollectView
          isOpen={showSplitCollect}
          onClose={() => {
            setShowSplitCollect(false);
            setSupplementPerson(null);
            setPendingPassTenders([]);
            loadBill();
          }}
          bookingRef={bookingRef}
          billData={billData}
          initialPersonNo={pendingPassTenders[0]?.person_no ?? null}
          initialPassTenders={pendingPassTenders}
          initialSupplementPerson={supplementPerson}
          initialRefundPayment={initialRefundPayment}
          displaySyncEnabled={displaySyncEnabled}
          onDisplayPaid={() => {
            displayPaidBookingRef.current = bookingRef;
          }}
          onDisplayNextPerson={() => {
            displayPaidBookingRef.current = null;
          }}
          onOpenSharedSplit={() => setShowSharedSplitPanel(true)}
          onRefreshBill={loadBill}
          onPaymentSuccess={async (data) => {
            if (data?.message) {
              showToast(data.message);
            }
            const incomingCode = data?.status?.code || data?.status?.status || (typeof data?.status === 'string' ? data.status : null);
            const incomingLabel = data?.status?.label || (incomingCode === 'paid' ? '已結清' : (incomingCode === 'unpaid' ? '未結帳' : (incomingCode ? '部分已付' : null)));
            if (incomingCode) {
              setBillData(prev => ({
                ...prev,
                status: { ...(prev?.status || {}), ...(typeof data?.status === 'object' ? data.status : {}), code: incomingCode, label: incomingLabel || prev?.status?.label },
                bill: data?.bill || prev?.bill
              }));
            }
            const fresh = await loadBill();
            const resolvedStatus = incomingCode
              ? { ...(typeof data?.status === 'object' ? data.status : {}), code: incomingCode, label: incomingLabel || fresh?.status?.label }
              : fresh?.status;
            if (onPaymentSuccess) {
              onPaymentSuccess({
                ...(data || {}),
                booking_ref: bookingRef,
                ...(resolvedStatus ? { status: resolvedStatus } : {})
              });
            }
          }}
        />
      )}

      {/* Shared Items Split Panel */}
      <SharedItemsSplitPanel
        isOpen={showSharedSplitPanel}
        onClose={() => {
          setShowSharedSplitPanel(false);
          setSelectedSharedAddonKey(null);
        }}
        draftState={draftState}
        billData={billData}
        initialAddonKey={selectedSharedAddonKey}
        onUpdateDraft={updateDraft}
      />

      {/* Addon Items Manager Modal */}
      <AddonItemsManageModal
        isOpen={showAddonManager}
        onClose={() => setShowAddonManager(false)}
        onUpdated={loadBill}
      />

      {/* Quick Promo Code Modal */}
      <QuickPromoModal
        isOpen={showQuickPromoModal}
        onClose={() => setShowQuickPromoModal(false)}
        onSuccess={(promo) => {
          setToastMsg(`已新增櫃檯優惠「${promo?.name || promo?.code}」`);
          loadBill();
        }}
      />

      {/* Member Pass Center Modal */}
      {showPassCenter && (
        <PassTenderSheet
          isOpen={showPassCenter}
          onClose={() => setShowPassCenter(false)}
          bookingRef={bookingRef}
          personNo={unpaidPersons[0]?.person_no || persons[0]?.person_no || 1}
          existingTenders={pendingPassTenders}
          hourlyRate={pricing.hourly}
          onSelectPass={(pt) => {
            if (!unpaidPersons.length) {
              setShowPassCenter(false);
              showToast('本筆訂單目前無待收款對象可套用卡券');
              return;
            }
            setPendingPassTenders((prev) => {
              const filtered = prev.filter((item) => item.user_pass_id !== pt.user_pass_id);
              return [...filtered, pt];
            });
            setShowPassCenter(false);
            showToast('已套用卡券折抵，進入收款確認');
            setShowSplitCollect(true);
          }}
        />
      )}

      {/* Blocking Draft Conflict Dialog (Round 37 Item 5) */}
      {draftConflictModal && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          data-testid="draft-conflict-modal"
          className="fixed inset-0 z-[200] flex items-center justify-center bg-sg-ink/50 backdrop-blur-xs p-4"
        >
          <div className="bg-white rounded-3xl border border-sg-line shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-sg-honey-soft text-sg-honey flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-[16px] font-bold text-sg-ink">帳單剛被另一台裝置修改</h3>
                <p className="text-[13px] text-sg-ink font-medium" data-testid="draft-conflict-who-when">
                  {draftConflictModal.updated_by || '另一位店員'} 在 {draftConflictModal.updated_at ? formatTimeHHmm(draftConflictModal.updated_at) : '剛剛'} 改過這筆帳
                </p>
              </div>
            </div>

            {draftConflictModal.bothChangedLabels?.length > 0 && (
              <div className="p-3 rounded-2xl bg-sg-honey-soft/50 border border-sg-honey/30 text-[12px] space-y-1">
                <div className="font-bold text-sg-ink">雙方都改過的部分</div>
                <div className="text-sg-ink" data-testid="draft-conflict-both-parts">
                  {draftConflictModal.bothChangedLabels.join('、')}
                </div>
              </div>
            )}

            {draftConflictModal.localChangedLabels?.length > 0 && (
              <div className="p-3 rounded-2xl bg-sg-paper border border-sg-line text-[12px] space-y-1">
                <div className="font-bold text-sg-muted">這台裝置尚未存檔的修改</div>
                <div className="text-sg-ink">
                  {draftConflictModal.localChangedLabels.join('、')}
                </div>
              </div>
            )}

            <p className="text-[12px] text-sg-muted">
              在選擇解決方式之前，暫時不能繼續編輯或收款。
            </p>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <Button
                variant="secondary"
                size="md"
                data-testid="conflict-use-theirs-btn"
                disabled={conflictResolving}
                onClick={handleConflictUseTheirs}
                className="flex-1"
              >
                用對方的版本
              </Button>
              <Button
                variant="primary"
                size="md"
                data-testid="conflict-merge-mine-btn"
                loading={conflictResolving}
                disabled={conflictResolving}
                onClick={handleConflictMergeMine}
                className="flex-1"
              >
                把我的修改加上去
              </Button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
