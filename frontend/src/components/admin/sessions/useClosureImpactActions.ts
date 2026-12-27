import { useCallback, useState } from 'react';
import {
  batchCancelClosureBookings,
  downloadClosureImpactCsv,
  getClosureImpact,
  sendSingleClosureNotice,
  type ClosureCancelResult,
  type ClosureImpactResponse
} from '../../../api/sessions';
import { DEFAULT_CLOSURE_ANNOUNCEMENT, getSessionsApiError } from './sessionsTypes';

interface UseClosureImpactActionsArgs {
  listDate: string;
  showToast: (msg: string) => void;
  refreshSessions: (date?: string) => Promise<void>;
}

export function useClosureImpactActions({
  listDate,
  showToast,
  refreshSessions
}: UseClosureImpactActionsArgs) {
  const [closureImpact, setClosureImpact] = useState<ClosureImpactResponse | null>(null);
  const [closureLoading, setClosureLoading] = useState(false);
  const [selectedClosureRefs, setSelectedClosureRefs] = useState<string[]>([]);
  const [showClosureCancelModal, setShowClosureCancelModal] = useState(false);
  const [closureNotifyLine, setClosureNotifyLine] = useState(true);
  const [closureAnnouncement, setClosureAnnouncement] = useState(DEFAULT_CLOSURE_ANNOUNCEMENT);
  const [closureCancelling, setClosureCancelling] = useState(false);
  const [closureResult, setClosureResult] = useState<ClosureCancelResult | null>(null);
  const [closureCheckoutRef, setClosureCheckoutRef] = useState<string | null>(null);

  const fetchClosureImpact = useCallback(
    async (date = listDate) => {
      setClosureLoading(true);
      try {
        const data = await getClosureImpact(date);
        setClosureImpact(data);
        const directList = data?.groups?.direct_cancel || [];
        setSelectedClosureRefs(directList.map((item) => item.booking_ref));
      } catch (err) {
        console.error('Error fetching closure impact:', err);
        setClosureImpact(null);
      } finally {
        setClosureLoading(false);
      }
    },
    [listDate]
  );

  const clearClosureView = useCallback(() => {
    setClosureResult(null);
    setClosureImpact(null);
  }, []);

  const resetClosureResult = useCallback(() => {
    setClosureResult(null);
  }, []);

  const handleBatchClosureCancel = async () => {
    if (selectedClosureRefs.length === 0) return;
    setClosureCancelling(true);
    try {
      const data = await batchCancelClosureBookings(listDate, {
        booking_refs: selectedClosureRefs,
        notify_line: closureNotifyLine,
        message: closureAnnouncement
      });
      setClosureResult(data);
      setShowClosureCancelModal(false);
      showToast(`已處理 ${data?.cancelled?.length || 0} 筆取消`);
      await fetchClosureImpact(listDate);
      await refreshSessions(listDate);
    } catch (err) {
      showToast(getSessionsApiError(err, '批次取消失敗'));
    } finally {
      setClosureCancelling(false);
    }
  };

  const handleDownloadClosureCsv = async () => {
    try {
      const blobData = await downloadClosureImpactCsv(listDate);
      const url = window.URL.createObjectURL(new Blob([blobData], { type: 'text/csv;charset=utf-8;' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `closure-impact-${listDate}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      showToast(getSessionsApiError(err, '下載清單失敗'));
    }
  };

  const handleSingleClosureNotice = async (bookingRef: string) => {
    try {
      await sendSingleClosureNotice(listDate, {
        booking_ref: bookingRef,
        message: closureAnnouncement
      });
      showToast('已補發公休公告');
    } catch (err) {
      showToast(getSessionsApiError(err, '補發公告失敗'));
    }
  };

  return {
    closureImpact,
    closureLoading,
    selectedClosureRefs,
    setSelectedClosureRefs,
    showClosureCancelModal,
    setShowClosureCancelModal,
    closureNotifyLine,
    setClosureNotifyLine,
    closureAnnouncement,
    setClosureAnnouncement,
    closureCancelling,
    closureResult,
    closureCheckoutRef,
    setClosureCheckoutRef,
    fetchClosureImpact,
    clearClosureView,
    resetClosureResult,
    handleBatchClosureCancel,
    handleDownloadClosureCsv,
    handleSingleClosureNotice
  };
}
