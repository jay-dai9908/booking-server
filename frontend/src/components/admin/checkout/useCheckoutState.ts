import { useState, useEffect, useRef, useMemo } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { getBillingDetails, saveBillingDraft } from '../../../api/billing';
import { returnFloorBoard } from '../../../api/floor';
import {
  isDisplayCheckoutSyncEnabled,
  setDisplayCheckoutSyncEnabled,
  postDisplayCheckout,
  sendDisplayCheckoutCloseKeepalive
} from '../../../utils/display/checkoutSync';
import { analyzeDraftConflict, mergeDraftConflict } from '../../../utils/admin/draftConflict';
import { computeClientBillFromDraft, sendKeepaliveDraftPut } from './checkoutDraftHelpers';
import type {
  ActiveAfterPaymentBoard,
  BillDraft,
  CheckoutBillData,
  CheckoutDisplaySyncWatch,
  ComputedBill,
  DraftConflictModalState,
  PassTenderSelection,
  PaymentCompletePayload,
  PaymentRecord,
  SyncStatus
} from './checkoutTypes';
import {
  getCheckoutErrorMessage,
  getDefaultDraft,
  getErrorResponseData,
  getErrorStatus
} from './checkoutTypes';
import type { ComputedPersonBill } from '@shared/types/billing.js';

interface UseCheckoutStateOptions {
  isOpen: boolean;
  bookingRef: string;
  onClose: () => void;
  onSyncError?: (msg: string) => void;
  initialRefundPayment?: PaymentRecord | null;
  displayWatch: CheckoutDisplaySyncWatch;
}

export interface UseCheckoutStateResult {
  loading: boolean;
  loadError: string | null;
  billData: CheckoutBillData | null;
  setBillData: Dispatch<SetStateAction<CheckoutBillData | null>>;
  draftState: BillDraft | null;
  setDraftState: Dispatch<SetStateAction<BillDraft | null>>;
  isSavingDraft: boolean;
  draftConflictMsg: string | null;
  draftConflictModal: DraftConflictModalState | null;
  conflictResolving: boolean;
  syncStatus: SyncStatus;
  displaySyncEnabled: boolean;
  showSplitCollect: boolean;
  setShowSplitCollect: Dispatch<SetStateAction<boolean>>;
  pendingPassTenders: PassTenderSelection[];
  setPendingPassTenders: Dispatch<SetStateAction<PassTenderSelection[]>>;
  supplementPerson: ComputedPersonBill | null;
  setSupplementPerson: Dispatch<SetStateAction<ComputedPersonBill | null>>;
  overrideAmount: number;
  setOverrideAmount: Dispatch<SetStateAction<number>>;
  overrideReason: string;
  setOverrideReason: Dispatch<SetStateAction<string>>;
  toastMsg: string | null;
  setToastMsg: Dispatch<SetStateAction<string | null>>;
  showToast: (msg: string) => void;
  settleBoardTarget: ActiveAfterPaymentBoard | null;
  setSettleBoardTarget: Dispatch<SetStateAction<ActiveAfterPaymentBoard | null>>;
  settleBoardLoading: boolean;
  successPaymentData: PaymentCompletePayload | null;
  setSuccessPaymentData: Dispatch<SetStateAction<PaymentCompletePayload | null>>;
  isMountedRef: MutableRefObject<boolean>;
  currentRevRef: MutableRefObject<number>;
  lastSyncedDraftRef: MutableRefObject<BillDraft | null>;
  draftConflictRef: MutableRefObject<boolean>;
  pendingDraftRef: MutableRefObject<BillDraft | null>;
  isSavingRef: MutableRefObject<boolean>;
  displayPaidBookingRef: MutableRefObject<string | null>;
  clientBill: ComputedBill | null;
  loadBill: () => Promise<CheckoutBillData | null>;
  flushDraft: () => Promise<void>;
  updateDraft: (updater: Partial<BillDraft> | ((prev: BillDraft) => BillDraft)) => void;
  handleConflictUseTheirs: () => Promise<void>;
  handleConflictMergeMine: () => Promise<void>;
  handleClose: () => void;
  handleToggleDisplaySync: (checked: boolean) => void;
  handleSettleBoardNow: () => Promise<void>;
}

export function useCheckoutState({
  isOpen,
  bookingRef,
  onClose,
  onSyncError,
  initialRefundPayment = null,
  displayWatch
}: UseCheckoutStateOptions): UseCheckoutStateResult {
  const isMountedRef = useRef(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [billData, setBillData] = useState<CheckoutBillData | null>(null);
  const [draftState, setDraftState] = useState<BillDraft | null>(null);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [draftConflictMsg, setDraftConflictMsg] = useState<string | null>(null);
  const [draftConflictModal, setDraftConflictModal] = useState<DraftConflictModalState | null>(null);
  const [conflictResolving, setConflictResolving] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('synced');

  const [showSplitCollect, setShowSplitCollect] = useState(false);
  const hasAutoOpenedRefundRef = useRef(false);
  const [pendingPassTenders, setPendingPassTenders] = useState<PassTenderSelection[]>([]);
  const [supplementPerson, setSupplementPerson] = useState<ComputedPersonBill | null>(null);
  const [overrideAmount, setOverrideAmount] = useState(0);
  const [overrideReason, setOverrideReason] = useState('熟客優惠');
  const [displaySyncEnabled, setDisplaySyncEnabled] = useState(() => isDisplayCheckoutSyncEnabled());
  const displaySyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const displayPaidBookingRef = useRef<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [settleBoardTarget, setSettleBoardTarget] = useState<ActiveAfterPaymentBoard | null>(null);
  const [settleBoardLoading, setSettleBoardLoading] = useState(false);
  const [successPaymentData, setSuccessPaymentData] = useState<PaymentCompletePayload | null>(null);

  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasAutoOpenedSplitRef = useRef(false);
  const currentRevRef = useRef(0);
  const lastSyncedDraftRef = useRef<BillDraft | null>(null);
  const draftConflictRef = useRef(false);
  const pendingDraftRef = useRef<BillDraft | null>(null);
  const isSavingRef = useRef(false);
  const hasModifiedWhileSavingRef = useRef(false);
  const inFlightPromiseRef = useRef<Promise<void> | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  const notifySyncError = (msg = '結帳修改沒有存到，請重新打開確認') => {
    if (onSyncError) {
      try { onSyncError(msg); } catch {}
    }
    try {
      window.dispatchEvent(new CustomEvent('sg-sync-error', { detail: { message: msg } }));
    } catch {}
  };

  const loadBill = async (): Promise<CheckoutBillData | null> => {
    if (!bookingRef) return null;
    try {
      setLoading(true);
      setLoadError(null);
      const data = await getBillingDetails(bookingRef);
      const rev = data?.draft?.rev ?? 0;
      const loadedDraft: BillDraft = data.draft || getDefaultDraft(rev);
      currentRevRef.current = rev;
      lastSyncedDraftRef.current = JSON.parse(JSON.stringify(loadedDraft)) as BillDraft;
      draftConflictRef.current = false;
      setBillData(data);
      setDraftState(loadedDraft);
      setDraftConflictModal(null);
      setDraftConflictMsg(null);
      if (data.draft?.total_override) {
        setOverrideAmount(data.draft.total_override.amount);
        setOverrideReason(data.draft.total_override.reason || '熟客優惠');
      }
      if (!hasAutoOpenedSplitRef.current) {
        hasAutoOpenedSplitRef.current = true;
        const isPartial = data?.status?.code === 'partial' ||
          (typeof data?.status?.label === 'string' && data?.status?.label.startsWith('已結 '));
        if (isPartial) setShowSplitCollect(true);
      }
      return data;
    } catch (err) {
      console.error('[CheckoutWorkbench] Load error:', err);
      setLoadError(getCheckoutErrorMessage(err, '價格設定讀不到，暫時無法結帳，請重新整理'));
      return null;
    } finally {
      setLoading(false);
    }
  };

  const handleSettleBoardNow = async () => {
    if (!settleBoardTarget || !bookingRef) return;
    try {
      setSettleBoardLoading(true);
      await returnFloorBoard(bookingRef, settleBoardTarget.unit_group, {});
      setSettleBoardTarget(null);
      await loadBill();
      showToast('已結算智能板費用，已列為待補收');
    } catch (err) {
      showToast(getCheckoutErrorMessage(err, '結算智能板失敗'));
    } finally {
      setSettleBoardLoading(false);
    }
  };

  const flushDraft = async (): Promise<void> => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }
    if (isSavingRef.current) {
      hasModifiedWhileSavingRef.current = true;
      return inFlightPromiseRef.current ?? Promise.resolve();
    }
    if (!pendingDraftRef.current) return Promise.resolve();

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
        const resData = await saveBillingDraft(bookingRef, { base_rev: currentRev, draft: draftToSend });
        if (resData) {
          const nextRev = resData.rev ?? resData.draft?.rev ?? (currentRev + 1);
          const syncedDraft: BillDraft = resData.draft ? { ...resData.draft, rev: nextRev } : { ...draftToSend, rev: nextRev };
          currentRevRef.current = nextRev;
          lastSyncedDraftRef.current = JSON.parse(JSON.stringify(syncedDraft)) as BillDraft;
          if (isMountedRef.current) {
            setBillData((prev) => (prev ? { ...prev, bill: resData.bill || prev.bill, billInput: resData.billInput || prev.billInput, draft: syncedDraft } : prev));
            setDraftState((prev) => (prev ? { ...prev, rev: nextRev } : prev));
          }
        }
        if (hasModifiedWhileSavingRef.current || pendingDraftRef.current) {
          hasModifiedWhileSavingRef.current = false;
          isSavingRef.current = false;
          await flushDraft();
        } else {
          isSavingRef.current = false;
          if (isMountedRef.current) {
            setIsSavingDraft(false);
            setSyncStatus('synced');
          }
        }
      } catch (err) {
        console.error('[CheckoutWorkbench] Draft save error:', err);
        if (getErrorStatus(err) === 409) {
          const errData = getErrorResponseData(err);
          let serverDraft = errData.current_draft as (Partial<BillDraft> | Record<string, unknown>) | undefined;
          if (!serverDraft) {
            try { serverDraft = (await getBillingDetails(bookingRef))?.draft || {}; } catch {}
          }
          const baseDraft = lastSyncedDraftRef.current || {};
          const analysis = analyzeDraftConflict({ baseDraft, localDraft: draftToSend, serverDraft: serverDraft || {} });
          pendingDraftRef.current = null;
          hasModifiedWhileSavingRef.current = false;
          if (saveTimeoutRef.current) { clearTimeout(saveTimeoutRef.current); saveTimeoutRef.current = null; }
          isSavingRef.current = false;
          draftConflictRef.current = true;
          if (isMountedRef.current) {
            setIsSavingDraft(false);
            setSyncStatus('error');
            setDraftConflictMsg(null);
            setDraftConflictModal({
              updated_by: (typeof errData.updated_by === 'string' && errData.updated_by) || (typeof serverDraft?.updated_by === 'string' && serverDraft.updated_by) || '另一位店員',
              updated_at: (typeof errData.updated_at === 'string' ? errData.updated_at : null) || (typeof serverDraft?.updated_at === 'string' ? serverDraft.updated_at : null),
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
      const mergedDraft = mergeDraftConflict({ baseDraft, localDraft, serverDraft }) as BillDraft;
      const baseRev = typeof serverDraft?.rev === 'number' ? serverDraft.rev : 0;
      const resData = await saveBillingDraft(bookingRef, { base_rev: baseRev, draft: mergedDraft });
      const nextRev = resData?.rev ?? resData?.draft?.rev ?? (baseRev + 1);
      const syncedDraft: BillDraft = resData?.draft ? { ...resData.draft, rev: nextRev } : { ...mergedDraft, rev: nextRev };
      currentRevRef.current = nextRev;
      lastSyncedDraftRef.current = JSON.parse(JSON.stringify(syncedDraft)) as BillDraft;
      draftConflictRef.current = false;
      if (isMountedRef.current) {
        setBillData((prev) => (prev ? { ...prev, bill: resData?.bill || prev.bill, billInput: resData?.billInput || prev.billInput, draft: syncedDraft } : prev));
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
      if (getErrorStatus(err) === 409) {
        const errData = getErrorResponseData(err);
        const nextServerDraft = (errData.current_draft as Partial<BillDraft> | Record<string, unknown>) || draftConflictModal.serverDraft;
        const analysis = analyzeDraftConflict({ baseDraft: draftConflictModal.baseDraft, localDraft: draftConflictModal.localDraft, serverDraft: nextServerDraft || {} });
        if (isMountedRef.current) {
          setDraftConflictModal({
            ...draftConflictModal,
            updated_by: (typeof errData.updated_by === 'string' && errData.updated_by) || (typeof nextServerDraft?.updated_by === 'string' && nextServerDraft.updated_by) || '另一位店員',
            updated_at: (typeof errData.updated_at === 'string' ? errData.updated_at : null) || (typeof nextServerDraft?.updated_at === 'string' ? nextServerDraft.updated_at : null),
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
    if (displaySyncTimerRef.current) { clearTimeout(displaySyncTimerRef.current); displaySyncTimerRef.current = null; }
    if (bookingRef && displaySyncEnabled && displayPaidBookingRef.current !== bookingRef) {
      postDisplayCheckout({ booking_ref: bookingRef, phase: 'close' });
    }
    if (pendingDraftRef.current || saveTimeoutRef.current) {
      flushDraft().catch((err) => { console.error('[CheckoutWorkbench] Close flush error:', err); notifySyncError(); });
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
      if (displaySyncTimerRef.current) { clearTimeout(displaySyncTimerRef.current); displaySyncTimerRef.current = null; }
      if (isOpen && bookingRef && isDisplayCheckoutSyncEnabled() && displayPaidBookingRef.current !== bookingRef) {
        sendDisplayCheckoutCloseKeepalive(bookingRef);
      }
      if (pendingDraftRef.current || saveTimeoutRef.current) {
        flushDraft().catch((err) => { console.error('[CheckoutWorkbench] Cleanup flush error:', err); notifySyncError(); });
      }
    };
  }, [isOpen, bookingRef]);

  useEffect(() => {
    if (isOpen && !loading && billData && initialRefundPayment && !hasAutoOpenedRefundRef.current) {
      hasAutoOpenedRefundRef.current = true;
      setShowSplitCollect(true);
    }
  }, [isOpen, loading, billData, initialRefundPayment]);

  useEffect(() => {
    const handleVisibilityOrPageHide = (e: Event) => {
      if (e.type === 'visibilitychange' && document.visibilityState !== 'hidden') return;
      if (isOpen && bookingRef && displaySyncEnabled && displayPaidBookingRef.current !== bookingRef) {
        sendDisplayCheckoutCloseKeepalive(bookingRef);
      }
      if (pendingDraftRef.current || saveTimeoutRef.current) {
        if (saveTimeoutRef.current) { clearTimeout(saveTimeoutRef.current); saveTimeoutRef.current = null; }
        const draftToSend = pendingDraftRef.current;
        pendingDraftRef.current = null;
        if (!draftToSend) return;
        sendKeepaliveDraftPut(bookingRef, currentRevRef.current ?? billData?.draft?.rev ?? 0, draftToSend, () => notifySyncError());
      }
    };
    window.addEventListener('visibilitychange', handleVisibilityOrPageHide);
    window.addEventListener('pagehide', handleVisibilityOrPageHide);
    return () => {
      window.removeEventListener('visibilitychange', handleVisibilityOrPageHide);
      window.removeEventListener('pagehide', handleVisibilityOrPageHide);
    };
  }, [isOpen, bookingRef, billData, displaySyncEnabled]);

  const handleToggleDisplaySync = (checked: boolean) => {
    setDisplaySyncEnabled(checked);
    setDisplayCheckoutSyncEnabled(checked);
    if (displaySyncTimerRef.current) { clearTimeout(displaySyncTimerRef.current); displaySyncTimerRef.current = null; }
    if (!checked && bookingRef) postDisplayCheckout({ booking_ref: bookingRef, phase: 'close' });
  };

  const updateDraft = (updater: Partial<BillDraft> | ((prev: BillDraft) => BillDraft)) => {
    if (draftConflictModal || draftConflictRef.current) return;
    setDraftState((prev) => {
      const base = prev || getDefaultDraft(currentRevRef.current);
      const next = typeof updater === 'function' ? updater(base) : { ...base, ...updater };
      pendingDraftRef.current = next;
      setSyncStatus('unsynced');
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = setTimeout(() => { flushDraft(); }, 1000);
      return next;
    });
  };

  const clientBill = useMemo<ComputedBill | null>(
    () => computeClientBillFromDraft(billData, draftState),
    [billData, draftState]
  );

  const { showCollectModal, togetherMethodSelected, collectMethod, collectCashReceived } = displayWatch;
  useEffect(() => {
    if (!isOpen || !bookingRef || loading || !billData || !displaySyncEnabled || showSplitCollect || successPaymentData) {
      return undefined;
    }
    const personsList = clientBill?.persons || billData?.bill?.persons || [];
    const unpaidNos = personsList.filter((p) => !p.paid && !p.is_paid).map((p) => p.person_no);
    const activeMethod = (showCollectModal && togetherMethodSelected) ? collectMethod : null;
    const activeCash = (showCollectModal && togetherMethodSelected && collectMethod === 'cash' && collectCashReceived > 0) ? collectCashReceived : null;

    if (displaySyncTimerRef.current) clearTimeout(displaySyncTimerRef.current);
    displaySyncTimerRef.current = setTimeout(() => {
      displaySyncTimerRef.current = null;
      if (displayPaidBookingRef.current === bookingRef) return;
      postDisplayCheckout({ booking_ref: bookingRef, phase: activeMethod ? 'method' : 'open', person_nos: unpaidNos, method: activeMethod, cash_received: activeCash });
    }, activeMethod ? 300 : 100);
    return () => {
      if (displaySyncTimerRef.current) { clearTimeout(displaySyncTimerRef.current); displaySyncTimerRef.current = null; }
    };
  }, [isOpen, bookingRef, loading, billData, displaySyncEnabled, showSplitCollect, successPaymentData, showCollectModal, togetherMethodSelected, collectMethod, collectCashReceived, clientBill]);

  return {
    loading, loadError, billData, setBillData, draftState, setDraftState, isSavingDraft, draftConflictMsg, draftConflictModal, conflictResolving,
    syncStatus, displaySyncEnabled, showSplitCollect, setShowSplitCollect, pendingPassTenders, setPendingPassTenders, supplementPerson, setSupplementPerson,
    overrideAmount, setOverrideAmount, overrideReason, setOverrideReason, toastMsg, setToastMsg, showToast, settleBoardTarget, setSettleBoardTarget,
    settleBoardLoading, successPaymentData, setSuccessPaymentData, isMountedRef, currentRevRef, lastSyncedDraftRef, draftConflictRef, pendingDraftRef,
    isSavingRef, displayPaidBookingRef, clientBill, loadBill, flushDraft, updateDraft, handleConflictUseTheirs, handleConflictMergeMine, handleClose,
    handleToggleDisplaySync, handleSettleBoardNow
  };
}
