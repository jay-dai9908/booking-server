import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  getAccountingDaily,
  getAccountingEvents,
  getAccountingPayments,
  getAccountingPrintJobs,
  getAccountingShopSummary,
  getAccountingSummary,
  getUnpaidFollowUp,
  markPrintJobPrinted,
  reprintReceiptJob,
  retryPrintJob,
  voidAccountingPayment
} from '../../../api/accounting';
import type {
  AccountingEventDto,
  AccountingPaymentDto,
  AccountingSummaryDto,
  DailyRevenuePointDto,
  PrintJobDto,
  ShopSummaryDto,
  UnpaidReservationDto
} from '../../../api/accounting';
import { printJobOnThisDevice } from '../../../utils/sunmiPrinter';
import { methodLabel } from '@shared/paymentMethods.js';
import type {
  AccountingTabId,
  DatePreset,
  EventTargetFilter
} from './accountingTypes';
import { getApiErrorMessage } from './accountingTypes';
import { useAccountingClosingAndCsv } from './useAccountingClosingAndCsv';

const VALID_TABS: ReadonlyArray<AccountingTabId> = [
  'overview',
  'payments',
  'events',
  'print-jobs',
  'closing',
  'unpaid',
  'shop'
];

export function useAccountingPageState() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<AccountingTabId>(() => {
    if (searchParams.get('tab') === 'shop') return 'shop';
    if (typeof window !== 'undefined' && window.innerWidth < 640) {
      return 'closing';
    }
    return 'overview';
  });

  useEffect(() => {
    const qTab = searchParams.get('tab');
    if (qTab && (VALID_TABS as readonly string[]).includes(qTab)) {
      setActiveTab(qTab as AccountingTabId);
    }
  }, [searchParams]);

  const todayStr = useMemo(() => {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' });
  }, []);

  const [datePreset, setDatePreset] = useState<DatePreset>('today');
  const [dateFrom, setDateFrom] = useState<string>(todayStr);
  const [dateTo, setDateTo] = useState<string>(todayStr);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const searchTermRef = useRef<string>('');
  searchTermRef.current = searchTerm;
  const [selectedStaff] = useState<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const [payments, setPayments] = useState<AccountingPaymentDto[]>([]);
  const [paymentsCursor, setPaymentsCursor] = useState<string | number | null>(null);
  const [paymentsTotalCount, setPaymentsTotalCount] = useState<number>(0);
  const [loadingMorePayments, setLoadingMorePayments] = useState<boolean>(false);
  const [summary, setSummary] = useState<AccountingSummaryDto | null>(null);
  const [dailyRevenue, setDailyRevenue] = useState<DailyRevenuePointDto[]>([]);
  const [paymentKindFilter, setPaymentKindFilter] = useState<string>('all');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<string>('all');
  const [loadingPayments, setLoadingPayments] = useState<boolean>(false);

  const [events, setEvents] = useState<AccountingEventDto[]>([]);
  const [eventsCursor, setEventsCursor] = useState<string | number | null>(null);
  const [eventsTotalCount, setEventsTotalCount] = useState<number>(0);
  const [loadingMoreEvents, setLoadingMoreEvents] = useState<boolean>(false);
  const [eventCategoryFilter, setEventCategoryFilter] = useState<string>('all');
  const [eventTargetFilter, setEventTargetFilter] = useState<EventTargetFilter | null>(null);
  const [selectedEventDetail, setSelectedEventDetail] = useState<AccountingEventDto | null>(null);
  const [loadingEvents, setLoadingEvents] = useState<boolean>(false);

  const [printJobs, setPrintJobs] = useState<PrintJobDto[]>([]);
  const [printStatusFilter] = useState<string>('all');
  const [loadingPrintJobs, setLoadingPrintJobs] = useState<boolean>(false);

  const [unpaidList, setUnpaidList] = useState<UnpaidReservationDto[]>([]);
  const [unpaidNoShowCount, setUnpaidNoShowCount] = useState<number>(0);
  const [loadingUnpaid, setLoadingUnpaid] = useState<boolean>(false);

  const [shopSummary, setShopSummary] = useState<ShopSummaryDto | null>(null);
  const [loadingShop, setLoadingShop] = useState<boolean>(false);

  const [voidPaymentTarget, setVoidPaymentTarget] = useState<AccountingPaymentDto | null>(null);
  const [voidLockedTarget, setVoidLockedTarget] = useState<AccountingPaymentDto | null>(null);
  const [voidReason, setVoidReason] = useState<string>('收錯付款方式');
  const [voidLoading, setVoidLoading] = useState<boolean>(false);

  const [checkoutBookingRef, setCheckoutBookingRef] = useState<string | null>(null);
  const [checkoutRefundPayment, setCheckoutRefundPayment] = useState<AccountingPaymentDto | null>(null);
  const [detailsBookingRef, setDetailsBookingRef] = useState<string | null>(null);

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const showToast = useCallback((msg: string, _isError?: boolean) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  }, []);

  const closingAndCsv = useAccountingClosingAndCsv({
    todayStr,
    dateFrom,
    dateTo,
    paymentKindFilter,
    paymentMethodFilter,
    selectedStaff,
    searchTerm,
    eventCategoryFilter,
    eventTargetFilter,
    summaryMethods: summary?.methods,
    showToast
  });
  const { closingDate, fetchClosing } = closingAndCsv;

  const fetchPayments = useCallback(async (cursorArg: string | number | null = null) => {
    const isLoadMore = Boolean(cursorArg);
    try {
      if (isLoadMore) setLoadingMorePayments(true);
      else setLoadingPayments(true);

      const payParams = {
        date_from: dateFrom,
        date_to: dateTo,
        kind: paymentKindFilter !== 'all' ? paymentKindFilter : undefined,
        method: paymentMethodFilter !== 'all' ? paymentMethodFilter : undefined,
        staff: selectedStaff || undefined,
        q: searchTermRef.current || undefined,
        ...(isLoadMore && cursorArg !== null ? { cursor: cursorArg } : {})
      };

      if (isLoadMore) {
        const payData = await getAccountingPayments(payParams);
        const nextItems = payData?.payments || [];
        setPayments((prev) => [...prev, ...nextItems]);
        setPaymentsCursor(payData?.next_cursor ?? null);
        if (payData?.total_count != null) setPaymentsTotalCount(payData.total_count);
      } else {
        const [sumData, dailyData, payData] = await Promise.all([
          getAccountingSummary({ start_date: dateFrom, end_date: dateTo }),
          getAccountingDaily({ date_from: dateFrom, date_to: dateTo }),
          getAccountingPayments(payParams)
        ]);
        setSummary(sumData);
        setDailyRevenue(dailyData?.daily || []);
        setPayments(payData?.payments || []);
        setPaymentsCursor(payData?.next_cursor ?? null);
        setPaymentsTotalCount(payData?.total_count ?? (payData?.payments?.length || 0));
      }
    } catch (err) {
      console.error(err);
    } finally {
      if (isLoadMore) setLoadingMorePayments(false);
      else setLoadingPayments(false);
    }
  }, [dateFrom, dateTo, paymentKindFilter, paymentMethodFilter, selectedStaff]);

  const fetchEvents = useCallback(async (cursorArg: string | number | null = null) => {
    const isLoadMore = Boolean(cursorArg);
    try {
      if (isLoadMore) setLoadingMoreEvents(true);
      else setLoadingEvents(true);

      const data = await getAccountingEvents({
        date_from: dateFrom,
        date_to: dateTo,
        category: eventCategoryFilter !== 'all' ? eventCategoryFilter : undefined,
        target_type: eventTargetFilter?.type || undefined,
        target_ref: eventTargetFilter?.ref || undefined,
        staff: selectedStaff || undefined,
        q: searchTermRef.current || undefined,
        ...(isLoadMore && cursorArg !== null ? { cursor: cursorArg } : {})
      });
      const nextItems = data?.events || [];
      if (isLoadMore) {
        setEvents((prev) => [...prev, ...nextItems]);
      } else {
        setEvents(nextItems);
      }
      setEventsCursor(data?.next_cursor ?? null);
      setEventsTotalCount(data?.total_count ?? nextItems.length);
    } catch (err) {
      console.error(err);
    } finally {
      if (isLoadMore) setLoadingMoreEvents(false);
      else setLoadingEvents(false);
    }
  }, [dateFrom, dateTo, eventCategoryFilter, eventTargetFilter, selectedStaff]);

  const fetchPrintJobs = useCallback(async () => {
    try {
      setLoadingPrintJobs(true);
      const data = await getAccountingPrintJobs({
        date: dateFrom,
        status: printStatusFilter !== 'all' ? printStatusFilter : undefined
      });
      setPrintJobs(data?.print_jobs || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingPrintJobs(false);
    }
  }, [dateFrom, printStatusFilter]);

  const fetchUnpaid = useCallback(async () => {
    try {
      setLoadingUnpaid(true);
      const data = await getUnpaidFollowUp({ date_from: dateFrom, date_to: dateTo });
      setUnpaidList(data?.unpaid || data?.reservations || []);
      setUnpaidNoShowCount(data?.no_show_count ?? data?.summary?.no_show_count ?? 0);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingUnpaid(false);
    }
  }, [dateFrom, dateTo]);

  const fetchShopSummary = useCallback(async () => {
    try {
      setLoadingShop(true);
      const data = await getAccountingShopSummary({ date_from: dateFrom, date_to: dateTo });
      setShopSummary(data || null);
    } catch (err) {
      console.error(err);
      showToast(getApiErrorMessage(err, '無法載入商城收入統計'), true);
    } finally {
      setLoadingShop(false);
    }
  }, [dateFrom, dateTo, showToast]);

  useEffect(() => {
    if (activeTab === 'payments' || activeTab === 'overview') fetchPayments();
    else if (activeTab === 'events') fetchEvents();
    else if (activeTab === 'print-jobs') fetchPrintJobs();
    else if (activeTab === 'closing') fetchClosing();
    else if (activeTab === 'unpaid') fetchUnpaid();
    else if (activeTab === 'shop') fetchShopSummary();
  }, [activeTab, closingDate, fetchClosing, fetchEvents, fetchPayments, fetchPrintJobs, fetchShopSummary, fetchUnpaid]);

  const handleConfirmVoid = async () => {
    if (!voidPaymentTarget) return;
    try {
      setVoidLoading(true);
      await voidAccountingPayment(voidPaymentTarget.id, voidReason);
      setVoidPaymentTarget(null);
      fetchPayments();
      showToast(`已作廢收款 ${voidPaymentTarget.payment_no}`);
    } catch (err) {
      showToast(getApiErrorMessage(err, '作廢失敗'));
    } finally {
      setVoidLoading(false);
    }
  };

  const handleReprintPayment = async (pay: AccountingPaymentDto) => {
    try {
      const data = await reprintReceiptJob({
        type: 'receipt',
        payment_id: pay.id,
        booking_ref: pay.booking_ref,
        is_reprint: true
      });
      if (data?.job) {
        await printJobOnThisDevice(data.job);
      }
      showToast('補印收據已送出');
    } catch (err) {
      showToast(getApiErrorMessage(err, '補印失敗'));
    }
  };

  const handleMarkPrinted = async (job: PrintJobDto) => {
    try {
      await markPrintJobPrinted(job.id);
      showToast(`已手動標記 #${job.job_no || job.id} 為已印`);
      fetchPrintJobs();
      fetchEvents();
    } catch (err) {
      showToast(getApiErrorMessage(err, '標記已印失敗'), true);
    }
  };

  const handleRetryPrintJob = async (job: PrintJobDto) => {
    try {
      await retryPrintJob(job.id);
      showToast(`已重新排入 #${job.job_no || job.id}`);
      fetchPrintJobs();
    } catch (err) {
      showToast(getApiErrorMessage(err, '重印失敗'), true);
    }
  };

  const configuredMethods = useMemo(
    () => summary?.methods || closingAndCsv.closingPreview?.methods || [],
    [summary?.methods, closingAndCsv.closingPreview?.methods]
  );
  const visibleSummaryMethods = useMemo(
    () => (summary?.methods || []).filter((m) => m.enabled || (m.count || 0) > 0 || (m.amount || 0) !== 0 || (m.refund_count || 0) > 0),
    [summary?.methods]
  );
  const formatPaymentMethod = useCallback((m: string) => methodLabel(m, configuredMethods) || '其他', [configuredMethods]);

  const paymentFilterOptions = useMemo(
    () =>
      visibleSummaryMethods.length > 0
        ? visibleSummaryMethods.map((m) => ({ key: m.key, label: m.label || methodLabel(m.key, configuredMethods) }))
        : [
            { key: 'cash', label: '現金' },
            { key: 'linepay', label: 'LINE Pay' },
            { key: 'card', label: '刷卡' },
            { key: 'transfer', label: '銀行轉帳' }
          ],
    [visibleSummaryMethods, configuredMethods]
  );

  const handleDatePreset = (preset: DatePreset) => {
    setDatePreset(preset);
    const now = new Date();
    if (preset === 'today') {
      setDateFrom(todayStr);
      setDateTo(todayStr);
    } else if (preset === 'week') {
      const day = now.getDay() || 7;
      const mon = new Date(now);
      mon.setDate(now.getDate() - day + 1);
      const sun = new Date(now);
      sun.setDate(now.getDate() - day + 7);
      setDateFrom(mon.toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' }));
      setDateTo(sun.toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' }));
    } else if (preset === 'month') {
      const first = new Date(now.getFullYear(), now.getMonth(), 1);
      const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      setDateFrom(first.toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' }));
      setDateTo(last.toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' }));
    }
  };

  const handleSelectTab = (tab: AccountingTabId) => {
    setActiveTab(tab);
    if (tab === 'shop') {
      setSearchParams({ tab: 'shop' });
    } else if (searchParams.get('tab')) {
      setSearchParams({});
    }
  };

  return {
    activeTab, setActiveTab, handleSelectTab,
    todayStr, datePreset, dateFrom, setDateFrom, dateTo, setDateTo, setDatePreset, handleDatePreset,
    searchTerm, setSearchTerm, mobileMenuOpen, setMobileMenuOpen,
    summary, dailyRevenue, payments, paymentsCursor, paymentsTotalCount,
    loadingPayments, loadingMorePayments, paymentKindFilter, setPaymentKindFilter,
    paymentMethodFilter, setPaymentMethodFilter, visibleSummaryMethods, paymentFilterOptions,
    events, eventsCursor, eventsTotalCount, loadingEvents, loadingMoreEvents,
    eventCategoryFilter, setEventCategoryFilter, eventTargetFilter, setEventTargetFilter,
    selectedEventDetail, setSelectedEventDetail,
    printJobs, loadingPrintJobs,
    ...closingAndCsv,
    unpaidList, unpaidNoShowCount, loadingUnpaid,
    shopSummary, loadingShop,
    voidPaymentTarget, setVoidPaymentTarget, voidLockedTarget, setVoidLockedTarget,
    voidReason, setVoidReason, voidLoading,
    checkoutBookingRef, setCheckoutBookingRef, checkoutRefundPayment, setCheckoutRefundPayment,
    detailsBookingRef, setDetailsBookingRef,
    toastMsg, showToast, formatPaymentMethod,
    fetchPayments, fetchEvents, fetchUnpaid,
    handleConfirmVoid, handleReprintPayment, handleMarkPrinted, handleRetryPrintJob
  };
}
