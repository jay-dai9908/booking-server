import { useState, useCallback } from 'react';
import {
  downloadEventsCsv,
  downloadPaymentsCsv,
  downloadShopPaymentsCsv,
  getClosingPreview,
  getClosingsList,
  submitShiftClosing
} from '../../../api/accounting';
import type {
  AccountingMethodStat,
  ClosingPreviewDto,
  ClosingRecordDto
} from '../../../api/accounting';
import { buildClosingSlip, commandsToPreviewHtml } from '@shared/receipts.js';
import type { EventTargetFilter } from './accountingTypes';
import { getApiErrorMessage } from './accountingTypes';

function triggerBlobDownload(blobData: Blob, filename: string): void {
  const blob = blobData instanceof Blob ? blobData : new Blob([blobData], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function extractHttpStatus(err: unknown): number | undefined {
  if (err && typeof err === 'object' && 'response' in err && err.response && typeof err.response === 'object') {
    const resp = err.response;
    if ('status' in resp && typeof resp.status === 'number') return resp.status;
  }
  return undefined;
}

export interface UseAccountingClosingAndCsvParams {
  todayStr: string;
  dateFrom: string;
  dateTo: string;
  paymentKindFilter: string;
  paymentMethodFilter: string;
  selectedStaff: string;
  searchTerm: string;
  eventCategoryFilter: string;
  eventTargetFilter: EventTargetFilter | null;
  summaryMethods?: AccountingMethodStat[];
  showToast: (msg: string, isError?: boolean) => void;
}

export function useAccountingClosingAndCsv(params: UseAccountingClosingAndCsvParams) {
  const {
    todayStr,
    dateFrom,
    dateTo,
    paymentKindFilter,
    paymentMethodFilter,
    selectedStaff,
    searchTerm,
    eventCategoryFilter,
    eventTargetFilter,
    summaryMethods,
    showToast
  } = params;

  const [closingDate, setClosingDate] = useState<string>(todayStr);
  const [closingPreview, setClosingPreview] = useState<ClosingPreviewDto | null>(null);
  const [closingsList, setClosingsList] = useState<ClosingRecordDto[]>([]);
  const [countedCash, setCountedCash] = useState<string>('');
  const [handedOverAmount, setHandedOverAmount] = useState<string>('');
  const [closingFloat, setClosingFloat] = useState<number>(2000);
  const [closingNote, setClosingNote] = useState<string>('');
  const [closingSubmitting, setClosingSubmitting] = useState<boolean>(false);
  const [showQuickClosingConfirm, setShowQuickClosingConfirm] = useState<boolean>(false);
  const [showClosingPreviewModal, setShowClosingPreviewModal] = useState<boolean>(false);
  const [closingSlipHtml, setClosingSlipHtml] = useState<string>('');

  const fetchClosing = useCallback(async () => {
    try {
      const [prevData, listData] = await Promise.all([
        getClosingPreview(closingDate),
        getClosingsList(closingDate)
      ]);
      setClosingPreview(prevData);
      setClosingFloat(prevData?.float_amount ?? 2000);
      setClosingsList(listData?.closings || []);
    } catch (err) {
      console.error(err);
      showToast(getApiErrorMessage(err, '無法載入日結資料'), true);
    }
  }, [closingDate, showToast]);

  const executeSubmitClosing = async () => {
    const hasCounted = countedCash !== '' && countedCash !== null && !isNaN(Number(countedCash));
    const hasHanded = handedOverAmount !== '' && handedOverAmount !== null && !isNaN(Number(handedOverAmount));
    if (!hasCounted || !hasHanded) return;
    if (Number(handedOverAmount) > Number(countedCash)) {
      showToast('交出去的金額不能超過實點現金', true);
      return;
    }
    const diff = closingPreview ? Number(countedCash) - closingPreview.expected_cash : 0;
    if (diff !== 0 && (!closingNote || !closingNote.trim())) {
      showToast('有差額，請先填寫備註', true);
      return;
    }
    try {
      setClosingSubmitting(true);
      await submitShiftClosing({
        date: closingDate,
        float_amount: closingFloat,
        counted_cash: Number(countedCash),
        handed_over_amount: Number(handedOverAmount),
        note: closingNote,
        print: true
      });
      setShowQuickClosingConfirm(false);
      setCountedCash('');
      setHandedOverAmount('');
      setClosingNote('');
      fetchClosing();
      showToast('完成交班！');
    } catch (err) {
      showToast(getApiErrorMessage(err, '交班失敗'), true);
    } finally {
      setClosingSubmitting(false);
    }
  };

  const handleSubmitClosing = async () => {
    const hasCounted = countedCash !== '' && countedCash !== null && !isNaN(Number(countedCash));
    const hasHanded = handedOverAmount !== '' && handedOverAmount !== null && !isNaN(Number(handedOverAmount));
    if (!hasCounted || !hasHanded) return;
    if (closingPreview?.last_closed_at) {
      const elapsedMs = Date.now() - new Date(closingPreview.last_closed_at).getTime();
      if (elapsedMs >= 0 && elapsedMs < 10 * 60 * 1000) {
        setShowQuickClosingConfirm(true);
        return;
      }
    }
    await executeSubmitClosing();
  };

  const handlePreviewClosingSlip = () => {
    if (!closingPreview) return;
    try {
      const diff = (Number(countedCash) || 0) - (closingPreview.expected_cash || 0);
      const handedNum = handedOverAmount !== '' && handedOverAmount !== null ? Number(handedOverAmount) : null;
      const leftNum = handedNum != null && countedCash !== '' ? Number(countedCash) - handedNum : null;
      const cmds = buildClosingSlip(
        {
          business_date: closingDate,
          period_start_at: closingPreview.period_start_at,
          period_end_at: closingPreview.period_end_at,
          float_amount: closingFloat,
          expected_cash: closingPreview.expected_cash,
          counted_cash: countedCash,
          handed_over_amount: handedNum,
          left_in_drawer: leftNum,
          difference: diff,
          totals_json: closingPreview
        },
        { paymentMethods: closingPreview.methods || summaryMethods || [] }
      );
      setClosingSlipHtml(commandsToPreviewHtml(cmds));
      setShowClosingPreviewModal(true);
    } catch (err) {
      console.error(err);
    }
  };

  const handleDownloadPaymentsCsv = async () => {
    try {
      const blob = await downloadPaymentsCsv({
        date_from: dateFrom,
        date_to: dateTo,
        kind: paymentKindFilter !== 'all' ? paymentKindFilter : undefined,
        method: paymentMethodFilter !== 'all' ? paymentMethodFilter : undefined,
        staff: selectedStaff || undefined,
        q: searchTerm || undefined
      });
      triggerBlobDownload(blob, `收款明細_${dateFrom}_${dateTo}.csv`);
      showToast('已匯出收款明細 CSV');
    } catch (err) {
      console.error(err);
      showToast(extractHttpStatus(err) === 413 ? '超過 20,000 筆上限，請縮小日期範圍' : '匯出收款明細 CSV 失敗');
    }
  };

  const handleDownloadShopPaymentsCsv = async () => {
    try {
      const blob = await downloadShopPaymentsCsv({ date_from: dateFrom, date_to: dateTo });
      triggerBlobDownload(blob, `商城收款明細_${dateFrom}_${dateTo}.csv`);
    } catch (err) {
      console.error(err);
      showToast(extractHttpStatus(err) === 413 ? '超過 20,000 筆上限，請縮小日期範圍' : '匯出商城收款 CSV 失敗');
    }
  };

  const handleDownloadEventsCsv = async () => {
    try {
      const blob = await downloadEventsCsv({
        date_from: dateFrom,
        date_to: dateTo,
        category: eventCategoryFilter !== 'all' ? eventCategoryFilter : undefined,
        target_type: eventTargetFilter?.type || undefined,
        target_ref: eventTargetFilter?.ref || undefined,
        staff: selectedStaff || undefined,
        q: searchTerm || undefined
      });
      triggerBlobDownload(blob, `異動紀錄_${dateFrom}_${dateTo}.csv`);
      showToast('已匯出異動紀錄 CSV');
    } catch (err) {
      console.error(err);
      showToast(extractHttpStatus(err) === 413 ? '超過 20,000 筆上限，請縮小日期範圍' : '匯出異動紀錄 CSV 失敗');
    }
  };

  return {
    closingDate, setClosingDate,
    closingPreview, closingsList,
    countedCash, setCountedCash,
    handedOverAmount, setHandedOverAmount,
    closingFloat, setClosingFloat,
    closingNote, setClosingNote,
    closingSubmitting,
    showQuickClosingConfirm, setShowQuickClosingConfirm,
    showClosingPreviewModal, setShowClosingPreviewModal,
    closingSlipHtml,
    fetchClosing,
    executeSubmitClosing,
    handleSubmitClosing,
    handlePreviewClosingSlip,
    handleDownloadPaymentsCsv,
    handleDownloadShopPaymentsCsv,
    handleDownloadEventsCsv
  };
}
