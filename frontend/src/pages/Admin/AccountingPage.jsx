import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  DollarSign,
  FileText,
  AlertTriangle,
  Printer,
  RotateCcw,
  Clock,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Search,
  Calendar,
  Filter,
  Eye,
  Check,
  ChevronRight,
  ChevronDown,
  MoreVertical,
  Download,
  BarChart2,
  TrendingUp
} from 'lucide-react';
import api from '../../api/axios';
import SegmentedTabs from '../../components/admin/SegmentedTabs';
import StatusPill from '../../components/admin/StatusPill';
import ResponsivePanel from '../../components/admin/ResponsivePanel';
import ReasonChips from '../../components/admin/ReasonChips';
import MoneyInput from '../../components/admin/MoneyInput';
import ConfirmPanel from '../../components/admin/ConfirmPanel';
import Button from '../../components/customer/Button';
import CheckoutWorkbench from '../../components/admin/checkout/CheckoutWorkbench';
import ReservationDetailsModal from '../../components/ReservationDetailsModal';
import { printJobOnThisDevice, isPrintGloballyEnabled } from '../../utils/sunmiPrinter';
import { buildClosingSlip, commandsToPreviewHtml } from '@shared/receipts.js';
import { methodLabel } from '@shared/paymentMethods.js';
import { toTaipeiDateString } from '@shared/time.js';
import { formatBookingRef } from '../../utils/admin/floorSelectors';
import { formatMoney, formatMinus } from '../../utils/format';
import { useAdminPermissions, MONEY_WRITE } from '../../hooks/admin/useAdminPermissions';

function flattenObject(obj, prefix = '') {
  if (obj === null || obj === undefined) return {};
  if (typeof obj !== 'object') {
    return { [prefix]: obj };
  }
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(result, flattenObject(value, fullKey));
    } else if (Array.isArray(value)) {
      if (value.length === 0) {
        result[fullKey] = '[]';
      } else if (value.every(v => typeof v !== 'object')) {
        result[fullKey] = JSON.stringify(value);
      } else {
        value.forEach((item, idx) => {
          Object.assign(result, flattenObject(item, `${fullKey}[${idx}]`));
        });
      }
    } else {
      result[fullKey] = value;
    }
  }
  return result;
}

function DailyRevenueBarChart({ data = [], maxVal = 1000, emptyText = '此期間無數據' }) {
  if (!data || data.length === 0) {
    return (
      <div className="py-12 text-center text-sg-muted text-[13px]">
        {emptyText}
      </div>
    );
  }
  const safeMax = maxVal > 0 ? maxVal : 1000;
  return (
    <div className="w-full overflow-x-auto py-2 no-scrollbar">
      <div className="min-w-[480px]">
        <svg viewBox="0 0 600 210" className="w-full h-52">
          <line x1="40" y1="20" x2="580" y2="20" stroke="#E5E7EB" strokeDasharray="3 3" />
          <line x1="40" y1="85" x2="580" y2="85" stroke="#E5E7EB" strokeDasharray="3 3" />
          <line x1="40" y1="150" x2="580" y2="150" stroke="#D1D5DB" />

          <text x="35" y="24" textAnchor="end" fontSize="10" fill="#9CA3AF">
            {formatMoney(safeMax)}
          </text>
          <text x="35" y="89" textAnchor="end" fontSize="10" fill="#9CA3AF">
            {formatMoney(Math.round(safeMax / 2))}
          </text>
          <text x="35" y="154" textAnchor="end" fontSize="10" fill="#9CA3AF">
            0
          </text>

          {data.map((d, idx) => {
            const totalBars = data.length;
            const availW = 520;
            const barSlotW = availW / totalBars;
            const barW = Math.max(12, Math.min(36, barSlotW * 0.65));
            const x = 50 + idx * barSlotW + (barSlotW - barW) / 2;
            const val = d.revenue ?? d.net ?? 0;
            const barH = safeMax > 0 ? Math.round((Math.max(0, val) / safeMax) * 125) : 0;
            const y = 150 - barH;

            return (
              <g key={d.date} className="group">
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={Math.max(3, barH)}
                  rx="4"
                  className="fill-sg-brown hover:fill-sg-brown-hover transition-colors"
                />
                {val > 0 && (
                  <text
                    x={x + barW / 2}
                    y={y - 5}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="bold"
                    fill="#4A3728"
                  >
                    {val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val}
                  </text>
                )}
                <text
                  x={x + barW / 2}
                  y="170"
                  textAnchor="middle"
                  fontSize="10"
                  fill="#6B7280"
                >
                  {d.date.slice(5)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export default function AccountingPage() {
  const { can } = useAdminPermissions();
  const canMoneyWrite = can(MONEY_WRITE);
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState(() => {
    if (searchParams.get('tab') === 'shop') return 'shop';
    if (typeof window !== 'undefined' && window.innerWidth < 640) {
      return 'closing';
    }
    return 'overview';
  });

  useEffect(() => {
    const qTab = searchParams.get('tab');
    if (qTab && ['overview', 'payments', 'events', 'print-jobs', 'closing', 'unpaid', 'shop'].includes(qTab)) {
      setActiveTab(qTab);
    }
  }, [searchParams]);

  // Today string in Asia/Taipei
  const todayStr = useMemo(() => {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' });
  }, []);

  // Shared state
  const [datePreset, setDatePreset] = useState('today');
  const [dateFrom, setDateFrom] = useState(todayStr);
  const [dateTo, setDateTo] = useState(todayStr);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStaff, setSelectedStaff] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Tab 1: Payments list state
  const [payments, setPayments] = useState([]);
  const [paymentsCursor, setPaymentsCursor] = useState(null);
  const [paymentsTotalCount, setPaymentsTotalCount] = useState(0);
  const [loadingMorePayments, setLoadingMorePayments] = useState(false);
  const [summary, setSummary] = useState(null);
  const [dailyRevenue, setDailyRevenue] = useState([]);
  const [paymentKindFilter, setPaymentKindFilter] = useState('all');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState('all');
  const [loadingPayments, setLoadingPayments] = useState(false);

  // Tab 2: Audit events state
  const [events, setEvents] = useState([]);
  const [eventsCursor, setEventsCursor] = useState(null);
  const [eventsTotalCount, setEventsTotalCount] = useState(0);
  const [loadingMoreEvents, setLoadingMoreEvents] = useState(false);
  const [eventCategoryFilter, setEventCategoryFilter] = useState('all');
  const [eventTargetFilter, setEventTargetFilter] = useState(null);
  const [selectedEventDetail, setSelectedEventDetail] = useState(null);
  const [loadingEvents, setLoadingEvents] = useState(false);

  // Tab 3: Print jobs state
  const [printJobs, setPrintJobs] = useState([]);
  const [printStatusFilter, setPrintStatusFilter] = useState('all');
  const [loadingPrintJobs, setLoadingPrintJobs] = useState(false);

  // Tab 4: Closing state
  const [closingDate, setClosingDate] = useState(todayStr);
  const [closingPreview, setClosingPreview] = useState(null);
  const [closingsList, setClosingsList] = useState([]);
  const [countedCash, setCountedCash] = useState('');
  const [handedOverAmount, setHandedOverAmount] = useState('');
  const [closingFloat, setClosingFloat] = useState(2000);
  const [closingNote, setClosingNote] = useState('');
  const [closingSubmitting, setClosingSubmitting] = useState(false);
  const [showQuickClosingConfirm, setShowQuickClosingConfirm] = useState(false);
  const [showClosingPreviewModal, setShowClosingPreviewModal] = useState(false);
  const [closingSlipHtml, setClosingSlipHtml] = useState('');

  // Tab 5: Unpaid follow-up state
  const [unpaidList, setUnpaidList] = useState([]);
  const [unpaidNoShowCount, setUnpaidNoShowCount] = useState(0);
  const [loadingUnpaid, setLoadingUnpaid] = useState(false);

  // Tab 6: Shop revenue state (Round 44 Item 5)
  const [shopSummary, setShopSummary] = useState(null);
  const [loadingShop, setLoadingShop] = useState(false);

  // Void payment modal state
  const [voidPaymentTarget, setVoidPaymentTarget] = useState(null);
  const [voidLockedTarget, setVoidLockedTarget] = useState(null);
  const [voidReason, setVoidReason] = useState('收錯付款方式');
  const [voidLoading, setVoidLoading] = useState(false);

  // Modals
  const [checkoutBookingRef, setCheckoutBookingRef] = useState(null);
  const [checkoutRefundPayment, setCheckoutRefundPayment] = useState(null);
  const [detailsBookingRef, setDetailsBookingRef] = useState(null);

  // Toast
  const [toastMsg, setToastMsg] = useState(null);
  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  // Fetch Payments, Summary & Daily Trend
  const fetchPayments = async (cursorArg = null) => {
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
        q: searchTerm || undefined,
        ...(isLoadMore ? { cursor: cursorArg } : {})
      };

      if (isLoadMore) {
        const payRes = await api.get('/accounting/payments', { params: payParams });
        const nextItems = payRes.data?.payments || [];
        setPayments(prev => [...prev, ...nextItems]);
        setPaymentsCursor(payRes.data?.next_cursor ?? null);
        if (payRes.data?.total_count != null) setPaymentsTotalCount(payRes.data.total_count);
      } else {
        const [sumRes, dailyRes, payRes] = await Promise.all([
          api.get('/accounting/summary', { params: { start_date: dateFrom, end_date: dateTo } }),
          api.get('/accounting/daily', { params: { date_from: dateFrom, date_to: dateTo } }),
          api.get('/accounting/payments', { params: payParams })
        ]);
        setSummary(sumRes.data);
        setDailyRevenue(dailyRes.data?.daily || []);
        setPayments(payRes.data?.payments || []);
        setPaymentsCursor(payRes.data?.next_cursor ?? null);
        setPaymentsTotalCount(payRes.data?.total_count ?? (payRes.data?.payments?.length || 0));
      }
    } catch (err) {
      console.error(err);
    } finally {
      if (isLoadMore) setLoadingMorePayments(false);
      else setLoadingPayments(false);
    }
  };

  // Fetch Events
  const fetchEvents = async (cursorArg = null) => {
    const isLoadMore = Boolean(cursorArg);
    try {
      if (isLoadMore) setLoadingMoreEvents(true);
      else setLoadingEvents(true);

      const res = await api.get('/accounting/events', {
        params: {
          date_from: dateFrom,
          date_to: dateTo,
          category: eventCategoryFilter !== 'all' ? eventCategoryFilter : undefined,
          target_type: eventTargetFilter?.type || undefined,
          target_ref: eventTargetFilter?.ref || undefined,
          staff: selectedStaff || undefined,
          q: searchTerm || undefined,
          ...(isLoadMore ? { cursor: cursorArg } : {})
        }
      });
      const nextItems = res.data?.events || [];
      if (isLoadMore) {
        setEvents(prev => [...prev, ...nextItems]);
      } else {
        setEvents(nextItems);
      }
      setEventsCursor(res.data?.next_cursor ?? null);
      setEventsTotalCount(res.data?.total_count ?? nextItems.length);
    } catch (err) {
      console.error(err);
    } finally {
      if (isLoadMore) setLoadingMoreEvents(false);
      else setLoadingEvents(false);
    }
  };

  // Fetch Print Jobs
  const fetchPrintJobs = async () => {
    try {
      setLoadingPrintJobs(true);
      const res = await api.get('/accounting/print-jobs', {
        params: {
          date: dateFrom,
          status: printStatusFilter !== 'all' ? printStatusFilter : undefined
        }
      });
      setPrintJobs(res.data?.print_jobs || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingPrintJobs(false);
    }
  };

  // Fetch Closing Preview & History
  const fetchClosing = async () => {
    try {
      const [prevRes, listRes] = await Promise.all([
        api.get('/accounting/closing/preview', { params: { date: closingDate } }),
        api.get('/accounting/closings', { params: { date: closingDate } })
      ]);
      setClosingPreview(prevRes.data);
      setClosingFloat(prevRes.data?.float_amount ?? 2000);
      setClosingsList(listRes.data?.closings || []);
    } catch (err) {
      console.error(err);
      showToast(err.response?.data?.error || '無法載入日結資料', true);
    }
  };

  // Fetch Unpaid
  const fetchUnpaid = async () => {
    try {
      setLoadingUnpaid(true);
      const res = await api.get('/accounting/unpaid', {
        params: { date_from: dateFrom, date_to: dateTo }
      });
      setUnpaidList(res.data?.unpaid || res.data?.reservations || []);
      setUnpaidNoShowCount(res.data?.no_show_count ?? res.data?.summary?.no_show_count ?? 0);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingUnpaid(false);
    }
  };

  // Fetch Shop Revenue Summary (Round 44 Item 5)
  const fetchShopSummary = async () => {
    try {
      setLoadingShop(true);
      const res = await api.get('/accounting/shop-summary', {
        params: { date_from: dateFrom, date_to: dateTo }
      });
      setShopSummary(res.data || null);
    } catch (err) {
      console.error(err);
      showToast(err.response?.data?.error || '無法載入商城收入統計', true);
    } finally {
      setLoadingShop(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'payments' || activeTab === 'overview') fetchPayments();
    else if (activeTab === 'events') fetchEvents();
    else if (activeTab === 'print-jobs') fetchPrintJobs();
    else if (activeTab === 'closing') fetchClosing();
    else if (activeTab === 'unpaid') fetchUnpaid();
    else if (activeTab === 'shop') fetchShopSummary();
  }, [activeTab, dateFrom, dateTo, closingDate, paymentKindFilter, paymentMethodFilter, eventCategoryFilter, eventTargetFilter, printStatusFilter, selectedStaff]);

  // Void payment
  const handleConfirmVoid = async () => {
    if (!voidPaymentTarget) return;
    try {
      setVoidLoading(true);
      await api.post(`/billing/payments/${voidPaymentTarget.id}/void`, {
        reason: voidReason
      });
      setVoidPaymentTarget(null);
      fetchPayments();
      showToast(`已作廢收款 ${voidPaymentTarget.payment_no}`);
    } catch (err) {
      showToast(err.response?.data?.error || '作廢失敗');
    } finally {
      setVoidLoading(false);
    }
  };

  // Reprint payment
  const handleReprintPayment = async (pay) => {
    try {
      const res = await api.post('/print/jobs', {
        type: 'receipt',
        payment_id: pay.id,
        booking_ref: pay.booking_ref,
        is_reprint: true
      });
      if (res.data?.job) {
        await printJobOnThisDevice(res.data.job);
      }
      showToast('補印收據已送出');
    } catch (err) {
      showToast(err.response?.data?.error || '補印失敗');
    }
  };

  const handleMarkPrinted = async (job) => {
    try {
      await api.post(`/print/jobs/${job.id}/mark-printed`);
      showToast(`已手動標記 #${job.job_no || job.id} 為已印`);
      fetchPrintJobs();
      fetchEvents();
    } catch (err) {
      showToast(err.response?.data?.error || err.response?.data?.message || '標記已印失敗', true);
    }
  };

  const handleRetryPrintJob = async (job) => {
    try {
      await api.post(`/print/jobs/${job.id}/retry`);
      showToast(`已重新排入 #${job.job_no || job.id}`);
      fetchPrintJobs();
    } catch (err) {
      showToast(err.response?.data?.error || err.response?.data?.message || '重印失敗', true);
    }
  };

  const formatTaipeiHHMM = (isoOrDate) => {
    if (!isoOrDate) return '00:00';
    return new Date(isoOrDate).toLocaleTimeString('en-GB', {
      timeZone: 'Asia/Taipei',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
  };

  // Submit shift closing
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
      await api.post('/accounting/closing', {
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
      showToast(err.response?.data?.error || '交班失敗', true);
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

  // Preview closing slip
  const handlePreviewClosingSlip = () => {
    if (!closingPreview) return;
    try {
      const diff = (countedCash || 0) - (closingPreview.expected_cash || 0);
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
        { paymentMethods: closingPreview.methods || summary?.methods || [] }
      );
      setClosingSlipHtml(commandsToPreviewHtml(cmds));
      setShowClosingPreviewModal(true);
    } catch (err) {
      console.error(err);
    }
  };

  // Format payment method label dynamically from summary/closing methods
  const configuredMethods = useMemo(() => {
    return summary?.methods || closingPreview?.methods || [];
  }, [summary?.methods, closingPreview?.methods]);

  const visibleSummaryMethods = useMemo(() => {
    return (summary?.methods || []).filter(
      (m) => m.enabled || m.count > 0 || m.amount !== 0 || m.refund_count > 0
    );
  }, [summary?.methods]);

  const formatPaymentMethod = (m) => methodLabel(m, configuredMethods) || '其他';

  const paymentFilterOptions = useMemo(() => {
    return visibleSummaryMethods.length > 0
      ? visibleSummaryMethods.map((m) => ({ key: m.key, label: m.label || methodLabel(m.key, configuredMethods) }))
      : [
          { key: 'cash', label: '現金' },
          { key: 'linepay', label: 'LINE Pay' },
          { key: 'card', label: '刷卡' },
          { key: 'transfer', label: '銀行轉帳' }
        ];
  }, [visibleSummaryMethods, configuredMethods]);

  // Quick date chips handlers
  const handleDatePreset = (preset) => {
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

  // CSV download handlers (Round 44 Item 1: generated by backend without 50-row cap)
  const triggerBlobDownload = (blobData, filename) => {
    const blob = blobData instanceof Blob ? blobData : new Blob([blobData], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPaymentsCsv = async () => {
    try {
      const res = await api.get('/accounting/payments.csv', {
        params: {
          date_from: dateFrom,
          date_to: dateTo,
          kind: paymentKindFilter !== 'all' ? paymentKindFilter : undefined,
          method: paymentMethodFilter !== 'all' ? paymentMethodFilter : undefined,
          staff: selectedStaff || undefined,
          q: searchTerm || undefined
        },
        responseType: 'blob'
      });
      triggerBlobDownload(res.data, `收款明細_${dateFrom}_${dateTo}.csv`);
      showToast('已匯出收款明細 CSV');
    } catch (err) {
      console.error(err);
      showToast(err.response?.status === 413 ? '超過 20,000 筆上限，請縮小日期範圍' : '匯出收款明細 CSV 失敗');
    }
  };

  const handleDownloadShopPaymentsCsv = async () => {
    try {
      const res = await api.get('/accounting/shop-payments.csv', {
        params: { date_from: dateFrom, date_to: dateTo },
        responseType: 'blob'
      });
      triggerBlobDownload(res.data, `商城收款明細_${dateFrom}_${dateTo}.csv`);
    } catch (err) {
      console.error(err);
      showToast(err.response?.status === 413 ? '超過 20,000 筆上限，請縮小日期範圍' : '匯出商城收款 CSV 失敗');
    }
  };

  const handleDownloadEventsCsv = async () => {
    try {
      const res = await api.get('/accounting/events.csv', {
        params: {
          date_from: dateFrom,
          date_to: dateTo,
          category: eventCategoryFilter !== 'all' ? eventCategoryFilter : undefined,
          target_type: eventTargetFilter?.type || undefined,
          target_ref: eventTargetFilter?.ref || undefined,
          staff: selectedStaff || undefined,
          q: searchTerm || undefined
        },
        responseType: 'blob'
      });
      triggerBlobDownload(res.data, `異動紀錄_${dateFrom}_${dateTo}.csv`);
      showToast('已匯出異動紀錄 CSV');
    } catch (err) {
      console.error(err);
      showToast(err.response?.status === 413 ? '超過 20,000 筆上限，請縮小日期範圍' : '匯出異動紀錄 CSV 失敗');
    }
  };

  // Overview metrics (Round 44 Item 1: sourced strictly from backend summary & daily)
  const paidOrdersCount = summary?.paid_booking_count ?? 0;
  const avgTicket = summary?.avg_ticket ?? 0;

  const dailyRevenueData = useMemo(() => {
    return (dailyRevenue || []).map((d) => ({
      ...d,
      revenue: d.net ?? d.revenue ?? 0
    }));
  }, [dailyRevenue]);

  const maxDailyRev = useMemo(() => {
    const maxVal = Math.max(0, ...dailyRevenueData.map(d => d.revenue));
    return maxVal > 0 ? maxVal : 1000;
  }, [dailyRevenueData]);

  const shopDailyData = useMemo(() => {
    return (shopSummary?.daily || []).map((d) => ({
      ...d,
      revenue: d.net ?? d.income ?? 0
    }));
  }, [shopSummary?.daily]);

  const maxShopDaily = useMemo(() => {
    const maxVal = Math.max(0, ...shopDailyData.map((d) => d.revenue));
    return maxVal > 0 ? maxVal : 1000;
  }, [shopDailyData]);

  const visibleShopMethods = useMemo(() => {
    return (shopSummary?.methods || []).filter(
      (m) => m.enabled || m.count > 0 || m.amount !== 0 || m.refund_count > 0
    );
  }, [shopSummary?.methods]);

  const handleSelectTab = (tab) => {
    setActiveTab(tab);
    if (tab === 'shop') {
      setSearchParams({ tab: 'shop' });
    } else if (searchParams.get('tab')) {
      setSearchParams({});
    }
  };

  return (
    <div className="space-y-4 max-w-7xl mx-auto pb-12">
      {/* Toast */}
      {toastMsg && (
        <div className="fixed top-4 right-4 z-50 bg-sg-ink text-white px-4 py-2.5 rounded-2xl shadow-lg text-[13px] font-bold animate-fade-in">
          {toastMsg}
        </div>
      )}

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-3xl border border-sg-line shadow-xs">
        {/* Desktop Tabs (sm and above) */}
        <div className="hidden sm:flex items-center gap-2">
          <SegmentedTabs
            tabs={[
              { id: 'overview', label: '營收總覽' },
              { id: 'payments', label: '收款明細' },
              { id: 'events', label: '異動紀錄' },
              { id: 'print-jobs', label: '列印紀錄' },
              { id: 'closing', label: '日結' },
              { id: 'unpaid', label: `未結追蹤 ${summary?.unpaid?.count ? `(${summary.unpaid.count})` : ''}` },
              { id: 'shop', label: '商城收入' }
            ]}
            activeTab={activeTab}
            onChange={handleSelectTab}
          />

          {activeTab === 'closing' && isPrintGloballyEnabled() && (
            <Button variant="secondary" size="sm" onClick={handlePreviewClosingSlip}>
              <Printer className="w-4 h-4 mr-1 text-sg-muted" />
              列印日結單
            </Button>
          )}
        </div>

        {/* Mobile Tabs (below sm) */}
        <div className="flex sm:hidden items-center justify-between gap-1 w-full">
          <SegmentedTabs
            tabs={[
              { id: 'closing', label: '日結' },
              { id: 'events', label: '異動' },
              { id: 'unpaid', label: `未結${summary?.unpaid?.count ? ` ${summary.unpaid.count}` : ''}` }
            ]}
            activeTab={['closing', 'events', 'unpaid'].includes(activeTab) ? activeTab : null}
            onChange={(tab) => {
              setActiveTab(tab);
              setMobileMenuOpen(false);
            }}
          />

          {/* More menu for 'overview', 'payments' and 'print-jobs' */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className={`p-2 rounded-2xl border transition ${
                ['overview', 'payments', 'print-jobs', 'shop'].includes(activeTab)
                  ? 'bg-sg-brown text-white border-sg-brown'
                  : 'bg-white text-sg-ink border-sg-line hover:border-sg-muted'
              }`}
              title="更多分頁"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {mobileMenuOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-36 bg-white border border-sg-line rounded-2xl shadow-lg z-30 py-1.5 text-[13px]">
                <button
                  type="button"
                  onClick={() => {
                    handleSelectTab('overview');
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 font-bold transition flex items-center justify-between ${
                    activeTab === 'overview' ? 'bg-sg-paper text-sg-brown' : 'text-sg-ink hover:bg-sg-paper/60'
                  }`}
                >
                  <span>營收總覽</span>
                  {activeTab === 'overview' && <Check className="w-3.5 h-3.5 text-sg-brown" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleSelectTab('payments');
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 font-bold transition flex items-center justify-between ${
                    activeTab === 'payments' ? 'bg-sg-paper text-sg-brown' : 'text-sg-ink hover:bg-sg-paper/60'
                  }`}
                >
                  <span>收款明細</span>
                  {activeTab === 'payments' && <Check className="w-3.5 h-3.5 text-sg-brown" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleSelectTab('shop');
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 font-bold transition flex items-center justify-between ${
                    activeTab === 'shop' ? 'bg-sg-paper text-sg-brown' : 'text-sg-ink hover:bg-sg-paper/60'
                  }`}
                >
                  <span>商城收入</span>
                  {activeTab === 'shop' && <Check className="w-3.5 h-3.5 text-sg-brown" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleSelectTab('print-jobs');
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 font-bold transition flex items-center justify-between ${
                    activeTab === 'print-jobs' ? 'bg-sg-paper text-sg-brown' : 'text-sg-ink hover:bg-sg-paper/60'
                  }`}
                >
                  <span>列印紀錄</span>
                  {activeTab === 'print-jobs' && <Check className="w-3.5 h-3.5 text-sg-brown" />}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Date & Search Filter Bar (Spec 5.2 Quick date chips) */}
      {['overview', 'payments', 'events', 'print-jobs', 'shop'].includes(activeTab) && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-sg-line text-[12px]">
          <div className="space-y-1.5 w-full sm:w-auto">
            <span className="text-sg-muted text-[11px] font-bold block">日期區間</span>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                {[
                  { id: 'today', label: '今天' },
                  { id: 'week', label: '本週' },
                  { id: 'month', label: '本月' },
                  { id: 'custom', label: '自訂' }
                ].map(chip => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => handleDatePreset(chip.id)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition ${
                      datePreset === chip.id
                        ? 'bg-sg-brown text-white border-sg-brown'
                        : 'bg-white text-sg-ink border-sg-line hover:border-sg-brown/50'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1">
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => {
                    setDateFrom(e.target.value);
                    setDatePreset('custom');
                  }}
                  className="px-2 py-1 rounded-xl border border-sg-line text-[12px]"
                />
                <span className="text-sg-muted">至</span>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => {
                    setDateTo(e.target.value);
                    setDatePreset('custom');
                  }}
                  className="px-2 py-1 rounded-xl border border-sg-line text-[12px]"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <div className="relative w-full sm:w-auto">
              <Search className="w-3.5 h-3.5 text-sg-muted absolute left-2.5 top-2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (activeTab === 'payments') fetchPayments();
                    else if (activeTab === 'events') fetchEvents();
                  }
                }}
                placeholder="搜尋單號、姓名、收款號"
                className="pl-8 pr-3 py-1 rounded-xl border border-sg-line text-[12px] w-full sm:w-48"
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 0: REVENUE OVERVIEW (營收總覽 - Spec 5.2) */}
      {activeTab === 'overview' && (
        <div className="space-y-4 animate-fade-in">
          {/* Top 3 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-4 rounded-3xl bg-white border border-sg-line shadow-xs space-y-1">
              <span className="text-sg-muted text-[12px] font-medium block">期間實收淨額</span>
              <div className="text-[24px] font-bold text-sg-ink font-num">
                {formatMoney(summary?.net_revenue ?? 0)}
              </div>
              <span className="text-[11px] text-sg-sage-ink block font-medium">
                已扣除退款 {formatMoney(summary?.total_refunds || 0)}
              </span>
            </div>

            <div className="p-4 rounded-3xl bg-white border border-sg-line shadow-xs space-y-1">
              <span className="text-sg-muted text-[12px] font-medium block">預期收益（已預約未結帳）</span>
              <div className="text-[24px] font-bold text-sg-brown font-num">
                {formatMoney(summary?.unpaid?.amount ?? 0)}
              </div>
              <span className="text-[11px] text-sg-muted block">
                共 {summary?.unpaid?.count || 0} 組預約未結帳
                {(summary?.unpaid?.no_show_count || 0) > 0 && `（另 ${summary.unpaid.no_show_count} 組未到未列入）`}
              </span>
            </div>

            <div className="p-4 rounded-3xl bg-white border border-sg-line shadow-xs space-y-1">
              <span className="text-sg-muted text-[12px] font-medium block">平均客單價 (客組)</span>
              <div className="text-[24px] font-bold text-sg-ink font-num">
                {formatMoney(avgTicket)}
              </div>
              <span className="text-[11px] text-sg-muted block">
                共 {paidOrdersCount} 組已結帳
              </span>
            </div>
          </div>

          {/* Daily Revenue Bar Chart (SVG) */}
          <div className="p-4 rounded-3xl bg-white border border-sg-line shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart2 className="w-4 h-4 text-sg-brown" />
                <h3 className="text-[14px] font-bold text-sg-ink">每日營收趨勢</h3>
              </div>
              <span className="text-[12px] text-sg-muted font-medium">
                {dateFrom} 至 {dateTo}
              </span>
            </div>

            <DailyRevenueBarChart
              data={dailyRevenueData}
              maxVal={maxDailyRev}
              emptyText="此期間無營收數據"
            />
          </div>

          {/* Payment Method Breakdown Cards (dynamic configured methods + separate pass deduction) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {visibleSummaryMethods.map((m) => (
              <div key={m.key} className="p-3.5 rounded-2xl bg-white border border-sg-line shadow-2xs">
                <span className="text-sg-muted text-[11px] block">
                  {m.label || formatPaymentMethod(m.key)}（{m.count || 0} 筆）
                </span>
                <span className="text-[18px] font-bold text-sg-ink font-num">
                  {formatMoney(m.amount || 0)}
                </span>
                {(m.refund_count || 0) > 0 && (
                  <span className="text-[11px] text-sg-danger block mt-0.5 font-num">
                    退款 {m.refund_count} 筆（{formatMinus(m.refund_amount || 0)}）
                  </span>
                )}
              </div>
            ))}
            <div className="p-3.5 rounded-2xl bg-white border border-sg-line shadow-2xs">
              <span className="text-sg-muted text-[11px] block">卡券折抵額（不計入營收）</span>
              <span className="text-[18px] font-bold text-sg-brown font-num">
                {formatMoney(summary?.pass_value || 0)}
              </span>
              {(summary?.pass_refunds?.count || 0) > 0 && (
                <span className="text-[11px] text-sg-muted block mt-0.5">
                  卡券退回 {summary.pass_refunds.count} 筆（不計入營收）
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: PAYMENTS LIST (收款明細) */}
      {activeTab === 'payments' && (
        <div className="space-y-4">
          {/* Summary Cards */}
          {summary && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="p-3.5 rounded-2xl bg-white border border-sg-line">
                <span className="text-sg-muted text-[11px] block">實收淨額</span>
                <span className="text-[18px] font-bold text-sg-ink font-num">
                  {formatMoney(summary.net_revenue)}
                </span>
              </div>
              {visibleSummaryMethods.map((m) => (
                <div key={m.key} className="p-3.5 rounded-2xl bg-white border border-sg-line">
                  <span className="text-sg-muted text-[11px] block">{m.label || formatPaymentMethod(m.key)}</span>
                  <span className="text-[18px] font-bold text-sg-ink font-num">
                    {formatMoney(m.amount || 0)}
                  </span>
                </div>
              ))}
              <div className="p-3.5 rounded-2xl bg-white border border-sg-line">
                <span className="text-sg-muted text-[11px] block">退款合計</span>
                <span className="text-[18px] font-bold text-sg-danger font-num">
                  {formatMinus(summary.total_refunds || 0)}
                </span>
              </div>
              <div className="p-3.5 rounded-2xl bg-white border border-sg-line">
                <span className="text-sg-muted text-[11px] block">卡券折抵額</span>
                <span className="text-[18px] font-bold text-sg-brown font-num">
                  {formatMoney(summary.pass_value || 0)}
                </span>
                {(summary.pass_refunds?.count || 0) > 0 && (
                  <span className="text-[11px] text-sg-muted block mt-0.5">
                    卡券退回 {summary.pass_refunds.count} 筆（不計入營收）
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12px] text-sg-muted">種類：</span>
              {['all', 'charge', 'supplement', 'refund', 'waive'].map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setPaymentKindFilter(k)}
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border ${
                    paymentKindFilter === k
                      ? 'bg-sg-brown text-white border-sg-brown'
                      : 'bg-white text-sg-ink border-sg-line'
                  }`}
                >
                  {k === 'all' ? '全部種類' : k === 'charge' ? '收款' : k === 'supplement' ? '補收' : k === 'refund' ? '退款' : '免收'}
                </button>
              ))}

              <span className="text-[12px] text-sg-muted ml-3">方式：</span>
              {[
                { key: 'all', label: '全部方式' },
                ...paymentFilterOptions,
                { key: 'pass', label: '卡券折抵' }
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setPaymentMethodFilter(opt.key)}
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border ${
                    paymentMethodFilter === opt.key
                      ? 'bg-sg-brown text-white border-sg-brown'
                      : 'bg-white text-sg-ink border-sg-line'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[12px] text-sg-muted font-bold" data-testid="payments-total-count">
                共 {paymentsTotalCount} 筆
              </span>
              <Button
                variant="secondary"
                size="sm"
                data-testid="download-payments-csv-btn"
                onClick={handleDownloadPaymentsCsv}
                className="whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 mr-1 text-sg-muted" />
                匯出 CSV
              </Button>
            </div>
          </div>

          {/* Desktop Table (>= 768px) */}
          <div className="hidden md:block bg-white rounded-3xl border border-sg-line overflow-hidden shadow-xs">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-sg-paper/80 border-b border-sg-line text-[12px] text-sg-muted">
                  <th className="py-2.5 px-3 font-semibold">時間</th>
                  <th className="py-2.5 px-3 font-semibold">收款編號</th>
                  <th className="py-2.5 px-3 font-semibold">預約單號</th>
                  <th className="py-2.5 px-2 font-semibold">顧客</th>
                  <th className="py-2.5 px-2 font-semibold">種類</th>
                  <th className="py-2.5 px-2 font-semibold">方式</th>
                  <th className="py-2.5 px-3 font-semibold text-right">金額</th>
                  <th className="py-2.5 px-3 font-semibold">經手店員</th>
                  <th className="py-2.5 px-3 font-semibold text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sg-line">
                {loadingPayments ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-sg-muted">載入明細中...</td>
                  </tr>
                ) : payments.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-sg-muted">尚無符合條件的收款紀錄</td>
                  </tr>
                ) : (
                  payments.map((p) => {
                    const isVoided = p.status === 'voided';
                    const timeStr = new Date(p.created_at).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Taipei' });

                    return (
                      <tr
                        key={p.id}
                        className={`transition ${isVoided ? 'bg-sg-paper/50 opacity-60 line-through' : 'hover:bg-sg-paper/30'}`}
                      >
                        <td className="py-3 px-3 font-mono text-[12px] text-sg-muted">{timeStr}</td>
                        <td className="py-3 px-3 font-mono font-bold text-sg-ink text-[12px]">{p.payment_no}</td>
                        <td className="py-3 px-3 font-mono text-[12px] text-sg-brown font-bold">
                          {p.source && p.source !== 'booking' ? (p.source_ref || p.booking_ref) : formatBookingRef(p.booking_ref)}
                        </td>
                        <td className="py-3 px-2 font-bold text-sg-ink">
                          {p.target_label || p.user_name || p.breakdown_json?.customer_name || '現場顧客'}
                          {p.session_date && (
                            <span className="block text-[10px] font-normal text-sg-muted">{p.session_date}</span>
                          )}
                        </td>
                        <td className="py-3 px-2">
                          <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                            p.kind === 'refund' ? 'bg-sg-danger-soft text-sg-danger' :
                            p.kind === 'supplement' ? 'bg-sg-honey-soft text-sg-honey' :
                            p.kind === 'waive' ? 'bg-sg-paper text-sg-muted' :
                            'bg-sg-sage-soft text-sg-sage-ink'
                          }`}>
                            {p.kind === 'refund' ? '退款' : p.kind === 'supplement' ? '補收' : p.kind === 'waive' ? '免收' : '收款'}
                          </span>
                        </td>
                        <td className="py-3 px-2 text-[12px] text-sg-ink">
                          {formatPaymentMethod(p.method)}
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-sg-ink font-num">
                          {p.kind === 'refund' ? formatMinus(p.amount) : formatMoney(p.amount)}
                        </td>
                        <td className="py-3 px-3 text-[12px]">
                          <span className="font-bold text-sg-ink">{p.staff_name || '門市人員'}</span>
                          {p.device_label && (
                            <span className="block text-[10px] text-sg-muted">{p.device_label}</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right space-x-2">
                          {isPrintGloballyEnabled() && (
                            <button
                              type="button"
                              onClick={() => handleReprintPayment(p)}
                              className="text-sg-brown font-bold text-[12px] hover:underline"
                            >
                              補印
                            </button>
                          )}
                          {!isVoided && (
                            canMoneyWrite ? (
                              <button
                                type="button"
                                data-testid={`accounting-void-btn-${p.id}`}
                                onClick={() => {
                                  if (p.can_void === false) {
                                    setVoidLockedTarget(p);
                                    return;
                                  }
                                  setVoidPaymentTarget(p);
                                  setVoidReason('收錯付款方式');
                                }}
                                className={p.can_void === false
                                  ? 'px-2 py-0.5 rounded-lg border border-sg-line bg-sg-paper text-sg-muted font-medium text-[12px]'
                                  : 'text-sg-danger font-bold text-[12px] hover:underline'}
                              >
                                作廢
                              </button>
                            ) : (
                              <span className="text-[11px] text-sg-muted">退款與作廢需要帳務或預約權限</span>
                            )
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List (< 768px, Spec 5.3) */}
          <div className="md:hidden space-y-2.5" data-testid="mobile-payments-list">
            {loadingPayments ? (
              <div className="bg-white p-6 rounded-3xl border border-sg-line text-center text-sg-muted text-[13px]">
                載入明細中...
              </div>
            ) : payments.length === 0 ? (
              <div className="bg-white p-6 rounded-3xl border border-sg-line text-center text-sg-muted text-[13px]">
                尚無符合條件的收款紀錄
              </div>
            ) : (
              payments.map((p) => {
                const isVoided = p.status === 'voided';
                const timeStr = new Date(p.created_at).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Taipei' });
                return (
                  <div
                    key={p.id}
                    className={`bg-white p-3.5 rounded-2xl border border-sg-line shadow-xs space-y-2 ${
                      isVoided ? 'opacity-60 bg-sg-paper/50' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-[13px] text-sg-ink">{p.payment_no}</span>
                        <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                          p.kind === 'refund' ? 'bg-sg-danger-soft text-sg-danger' :
                          p.kind === 'supplement' ? 'bg-sg-honey-soft text-sg-honey' :
                          p.kind === 'waive' ? 'bg-sg-paper text-sg-muted' :
                          'bg-sg-sage-soft text-sg-sage-ink'
                        }`}>
                          {p.kind === 'refund' ? '退款' : p.kind === 'supplement' ? '補收' : p.kind === 'waive' ? '免收' : '收款'}
                        </span>
                        {isVoided && (
                          <span className="px-1.5 py-0.5 rounded bg-sg-paper text-sg-danger text-[10px] font-bold">
                            已作廢
                          </span>
                        )}
                      </div>
                      <span className={`font-num font-bold text-[15px] ${
                        p.kind === 'refund' ? 'text-sg-danger' : 'text-sg-ink'
                      }`}>
                        {p.kind === 'refund' ? formatMinus(p.amount) : formatMoney(p.amount)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[12px] text-sg-muted">
                      <div>
                        <span className="font-bold text-sg-ink mr-2">{p.target_label || p.breakdown_json?.customer_name || '現場顧客'}</span>
                        <span className="font-mono text-sg-brown">
                          {p.source && p.source !== 'booking' ? (p.source_ref || p.booking_ref) : formatBookingRef(p.booking_ref)}
                        </span>
                      </div>
                      <span>{formatPaymentMethod(p.method)}</span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-sg-muted pt-1 border-t border-sg-line/50">
                      <div>
                        <span>{timeStr}</span>
                        <span className="mx-1.5">·</span>
                        <span>{p.staff_name || '門市人員'}</span>
                        {p.device_label && <span> ({p.device_label})</span>}
                      </div>
                      <div className="flex items-center gap-2">
                        {isPrintGloballyEnabled() && (
                          <button
                            type="button"
                            onClick={() => handleReprintPayment(p)}
                            className="text-sg-brown font-bold text-[12px] hover:underline"
                          >
                            補印
                          </button>
                        )}
                        {!isVoided && (
                          canMoneyWrite ? (
                            <button
                              type="button"
                              onClick={() => {
                                setVoidPaymentTarget(p);
                                setVoidReason('收錯付款方式');
                              }}
                              className="text-sg-danger font-bold text-[12px] hover:underline"
                            >
                              作廢
                            </button>
                          ) : (
                            <span className="text-[11px] text-sg-muted">退款與作廢需要帳務或預約權限</span>
                          )
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {paymentsCursor && (
            <div className="flex justify-center pt-1">
              <Button
                variant="secondary"
                size="sm"
                data-testid="load-more-payments-btn"
                loading={loadingMorePayments}
                onClick={() => fetchPayments(paymentsCursor)}
              >
                載入更多（目前已顯示 {payments.length} / {paymentsTotalCount} 筆）
              </Button>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: AUDIT EVENTS (異動紀錄) */}
      {activeTab === 'events' && (
        <div className="space-y-4">
          {/* Category Chips & CSV Button */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: 'all', label: '全部' },
                { key: 'payment', label: '收款' },
                { key: 'void', label: '作廢' },
                { key: 'refund', label: '退款' },
                { key: 'amount', label: '改金額' },
                { key: 'print', label: '列印' },
                { key: 'setting', label: '設定' },
                { key: 'promo', label: '優惠碼' },
                { key: 'pass', label: '卡券' },
                { key: 'shop', label: '商城' },
                { key: 'member', label: '會員' },
                { key: 'line', label: 'LINE 訊息' },
                { key: 'session', label: '時段' },
                { key: 'prepay', label: '半自助對帳' },
                { key: 'more', label: '更多 (狀態/交班)' }
              ].map((c) => (
                <button
                  key={c.key}
                  type="button"
                  data-testid={`event-category-chip-${c.key}`}
                  onClick={() => setEventCategoryFilter(c.key)}
                  className={`px-3 py-1 rounded-2xl text-[12px] font-bold border transition ${
                    eventCategoryFilter === c.key
                      ? 'bg-sg-brown text-white border-sg-brown'
                      : 'bg-white text-sg-ink border-sg-line'
                  }`}
                >
                  {c.label}
                </button>
              ))}
              {eventTargetFilter && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-2xl text-[12px] font-bold bg-sg-amber-soft text-sg-brown border border-sg-brown/30">
                  只看對象：{eventTargetFilter.type} / {eventTargetFilter.ref}
                  <button
                    type="button"
                    onClick={() => setEventTargetFilter(null)}
                    className="ml-1 text-sg-danger hover:underline"
                    title="清除對象篩選"
                  >
                    ×
                  </button>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[12px] text-sg-muted font-bold" data-testid="events-total-count">
                共 {eventsTotalCount} 筆
              </span>
              <Button
                variant="secondary"
                size="sm"
                data-testid="download-events-csv-btn"
                onClick={handleDownloadEventsCsv}
                className="whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 mr-1 text-sg-muted" />
                匯出 CSV
              </Button>
            </div>
          </div>

          {/* Table */}
          <div className="bg-white rounded-3xl border border-sg-line overflow-hidden shadow-xs">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-sg-paper/80 border-b border-sg-line text-[12px] text-sg-muted">
                  <th className="py-2.5 px-3 font-semibold">時間</th>
                  <th className="py-2.5 px-3 font-semibold">誰</th>
                  <th className="py-2.5 px-3 font-semibold">訂單</th>
                  <th className="py-2.5 px-3 font-semibold">做了什麼</th>
                  <th className="py-2.5 px-3 font-semibold text-right">類別</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sg-line">
                {loadingEvents ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-sg-muted">載入異動紀錄中...</td>
                  </tr>
                ) : events.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-sg-muted">尚無符合的異動紀錄</td>
                  </tr>
                ) : (
                  events.map((ev) => {
                    const isSensitive = ev.category === 'void' || ev.category === 'refund' || ev.category === 'amount' || ev.category === 'amount_change';
                    const timeStr = new Date(ev.created_at).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Taipei' });
                    const categoryLabelMap = {
                      payment: '收款',
                      charge: '收款',
                      void: '作廢',
                      refund: '退款',
                      amount: '改金額',
                      amount_change: '改金額',
                      print: '列印',
                      setting: '設定',
                      promo: '優惠碼',
                      pass: '卡券',
                      shop: '商城',
                      member: '會員',
                      line: 'LINE 訊息',
                      session: '時段',
                      prepay: '半自助對帳',
                      seating: '現場',
                      status: '狀態',
                      closing: '交班',
                      security: '安全'
                    };

                    return (
                      <tr
                        key={ev.id}
                        data-testid={`event-row-${ev.id}`}
                        onClick={() => setSelectedEventDetail(ev)}
                        className={`cursor-pointer transition ${
                          isSensitive ? 'bg-sg-honey-soft/30 hover:bg-sg-honey-soft/50' : 'hover:bg-sg-paper/30'
                        }`}
                      >
                        <td className="py-3 px-3 font-mono text-[12px] text-sg-muted">{timeStr}</td>
                        <td className="py-3 px-3 text-[12px]">
                          <span className="font-bold text-sg-ink block">{ev.staff_name || '門市人員'}</span>
                          <span className="text-[10px] text-sg-muted">{ev.device_label || '裝置'}</span>
                        </td>
                        <td className="py-3 px-3 font-mono text-[12px] text-sg-brown font-bold">
                          {ev.booking_ref ? formatBookingRef(ev.booking_ref) : (ev.target_ref || '-')}
                        </td>
                        <td className="py-3 px-3 text-[13px] text-sg-ink font-medium">
                          {ev.summary}
                          {ev.reason && (
                            <span className="text-[11px] text-sg-muted block">原因：{ev.reason}</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                            ev.category === 'void' ? 'bg-sg-danger-soft text-sg-danger' :
                            ev.category === 'refund' ? 'bg-sg-peach-soft text-sg-peach' :
                            'bg-sg-paper text-sg-muted'
                          }`}>
                            {categoryLabelMap[ev.category] || ev.category}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {eventsCursor && (
            <div className="flex justify-center pt-1">
              <Button
                variant="secondary"
                size="sm"
                data-testid="load-more-events-btn"
                loading={loadingMoreEvents}
                onClick={() => fetchEvents(eventsCursor)}
              >
                載入更多（目前已顯示 {events.length} / {eventsTotalCount} 筆）
              </Button>
            </div>
          )}

          <p className="text-[11px] text-sg-muted text-center">
            每一筆都記錄改之前和改之後的內容，不能刪除；作廢、退款、改金額一定要填原因。
          </p>
        </div>
      )}

      {/* TAB 3: PRINT JOBS (列印紀錄) */}
      {activeTab === 'print-jobs' && (
        <div className="space-y-4">
          <div className="bg-white rounded-3xl border border-sg-line overflow-hidden shadow-xs">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-sg-paper/80 border-b border-sg-line text-[12px] text-sg-muted">
                  <th className="py-2.5 px-3 font-semibold">編號</th>
                  <th className="py-2.5 px-3 font-semibold">標題</th>
                  <th className="py-2.5 px-3 font-semibold">來源裝置</th>
                  <th className="py-2.5 px-3 font-semibold">狀態</th>
                  <th className="py-2.5 px-3 font-semibold">送出時間</th>
                  <th className="py-2.5 px-3 font-semibold text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sg-line">
                {loadingPrintJobs ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-sg-muted">載入列印紀錄中...</td>
                  </tr>
                ) : printJobs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-sg-muted">尚無列印工作紀錄</td>
                  </tr>
                ) : (
                  printJobs.map((job) => {
                    const timeStr = new Date(job.created_at).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Taipei' });

                    const isExpiredClaimed = job.status === 'claimed' && (
                      job.lease_until ? new Date() > new Date(job.lease_until) :
                      (job.claimed_at ? (new Date().getTime() - new Date(job.claimed_at).getTime() > 60000) : true)
                    );

                    return (
                      <tr key={job.id} className="hover:bg-sg-paper/30 transition">
                        <td className="py-3 px-3 font-mono font-bold text-sg-ink text-[12px]">#{job.job_no || job.id}</td>
                        <td className="py-3 px-3 font-bold text-sg-ink text-[13px]">{job.title || job.type}</td>
                        <td className="py-3 px-3 text-[12px] text-sg-muted">{job.requested_device || job.source_device || '門市端'}</td>
                        <td className="py-3 px-3">
                          {isExpiredClaimed ? (
                            <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                              沒有回報
                            </span>
                          ) : (
                            <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                              job.status === 'printed' || job.status === 'succeeded' ? 'bg-sg-sage-soft text-sg-sage-ink' :
                              job.status === 'failed' ? 'bg-sg-danger-soft text-sg-danger' :
                              job.status === 'claimed' ? 'bg-sg-honey-soft text-sg-honey' :
                              job.status === 'cancelled' ? 'bg-sg-paper text-sg-muted' :
                              'bg-sg-paper text-sg-muted'
                            }`}>
                              {(job.status === 'printed' || job.status === 'succeeded')
                                ? (String(job.printed_by || '').startsWith('local') ? '已印出（本機）' : '已印出') :
                               job.status === 'failed' ? '失敗' :
                               job.status === 'claimed' ? '列印中' :
                               job.status === 'cancelled' ? '已取消' : '排隊中'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono text-[12px] text-sg-muted">{timeStr}</td>
                        <td className="py-3 px-3 text-right">
                          {isPrintGloballyEnabled() ? (
                            isExpiredClaimed ? (
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleMarkPrinted(job)}
                                  className="text-sg-brown font-bold text-[12px] hover:underline"
                                >
                                  標記已印
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRetryPrintJob(job)}
                                  className="text-sg-muted font-bold text-[12px] hover:underline"
                                >
                                  重印
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={async () => {
                                  await printJobOnThisDevice(job);
                                  showToast('已觸發本機列印');
                                }}
                                className="text-sg-brown font-bold text-[12px] hover:underline"
                              >
                                本機印
                              </button>
                            )
                          ) : (
                            <span className="text-xs text-sg-muted">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-sg-muted px-1">
            ＊未收金額為依預約人數、時數與系統費率估算之應收餘額（已扣除已收訂金與套用卡券）；實際金額以結帳工作台實算為準。
          </p>
        </div>
      )}

      {/* TAB 4: CLOSING (日結) */}
      {activeTab === 'closing' && (
        !closingPreview ? (
          <div className="bg-white p-12 rounded-3xl border border-sg-line text-center text-sg-muted text-[14px]">
            載入日結資訊中...
          </div>
        ) : (
        <div className="space-y-6">
          <div className="bg-white px-5 py-3.5 rounded-3xl border border-sg-line shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="closing-date-input" className="text-[13px] font-bold text-sg-ink">
                交班營業日
              </label>
              <input
                id="closing-date-input"
                data-testid="closing-date-input"
                type="date"
                value={closingDate}
                max={todayStr}
                onChange={(e) => {
                  const val = e.target.value || todayStr;
                  setClosingDate(val > todayStr ? todayStr : val);
                }}
                className="px-3 py-1.5 rounded-xl border border-sg-line text-[13px] font-num font-bold text-sg-ink"
              />
              <span
                data-testid="closing-period-label"
                className="px-2.5 py-1 rounded-xl bg-sg-paper border border-sg-line text-[12px] font-bold text-sg-brown font-num"
              >
                本班區間 {formatTaipeiHHMM(closingPreview.period_start_at)}～{closingPreview.is_today ? '現在' : formatTaipeiHHMM(closingPreview.period_end_at)}
              </span>
            </div>
            <span className="text-[12px] text-sg-muted">與上方報表篩選分開，預設今天（不可交未來日期）</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Left: Financial summary */}
            <div className="bg-white p-5 rounded-3xl border border-sg-line shadow-xs space-y-4">
              <div>
                <span className="text-sg-muted text-[12px] block">今日實收淨額</span>
                <span className="text-[28px] font-bold text-sg-ink font-num">
                  {formatMoney(closingPreview.net_revenue)}
                </span>
              </div>

              <div className="divide-y divide-sg-line text-[13px] pt-2">
                <div className="py-2 flex justify-between text-sg-muted">
                  <span>商城現金（不計入營收）</span>
                  <span className="font-num">{formatMoney(closingPreview.shop_cash_income ?? closingPreview.shop?.cash_income ?? 0)}</span>
                </div>
                {(closingPreview.shop_cash_refund > 0 || closingPreview.shop?.cash_refund > 0) && (
                  <div className="py-2 flex justify-between text-sg-danger">
                    <span>商城現金退（不計入營收）</span>
                    <span className="font-num">{formatMinus(closingPreview.shop_cash_refund ?? closingPreview.shop?.cash_refund ?? 0)}</span>
                  </div>
                )}
                {(closingPreview.shop?.non_cash_amount || 0) !== 0 && (
                  <div className="py-2 flex justify-between text-sg-muted">
                    <span>商城轉帳等（不計入營收、不在抽屜）</span>
                    <span className="font-num">{formatMoney(closingPreview.shop?.non_cash_amount || 0)}</span>
                  </div>
                )}
                {Array.isArray(closingPreview.methods) && closingPreview.methods.length > 0 ? (
                  <>
                    {closingPreview.methods
                      .filter((m) => m.enabled || m.count > 0 || m.amount !== 0 || m.refund_count > 0)
                      .map((m) => (
                        <div key={m.key} className="py-2 flex justify-between">
                          <span className="text-sg-ink">
                            {m.label || formatPaymentMethod(m.key)}（{m.count || 0} 筆）
                          </span>
                          <span className="font-num font-bold">{formatMoney(m.amount || 0)}</span>
                        </div>
                      ))}
                    {closingPreview.methods
                      .filter((m) => (m.refund_amount || 0) > 0 || (m.refund_count || 0) > 0)
                      .map((m) => (
                        <div key={`refund-${m.key}`} className="py-2 flex justify-between text-sg-danger">
                          <span>
                            {m.label || formatPaymentMethod(m.key)} 退款（{m.refund_count || 0} 筆）
                          </span>
                          <span className="font-num font-bold">{formatMinus(m.refund_amount || 0)}</span>
                        </div>
                      ))}
                  </>
                ) : (
                  <>
                    {Object.entries(closingPreview.by_method || {}).map(([k, v]) => (
                      <div key={k} className="py-2 flex justify-between">
                        <span className="text-sg-ink">{formatPaymentMethod(k)}（{v?.count || 0} 筆）</span>
                        <span className="font-num font-bold">{formatMoney(v?.amount || 0)}</span>
                      </div>
                    ))}
                    {Object.entries(closingPreview.refunds || {})
                      .filter(([, v]) => (v?.amount || 0) > 0 || (v?.count || 0) > 0)
                      .map(([k, v]) => (
                        <div key={`refund-${k}`} className="py-2 flex justify-between text-sg-danger">
                          <span>{formatPaymentMethod(k)} 退款（{v?.count || 0} 筆）</span>
                          <span className="font-num font-bold">{formatMinus(v?.amount || 0)}</span>
                        </div>
                      ))}
                  </>
                )}
                <div className="py-2 flex justify-between text-sg-muted">
                  <span>卡券折抵（{closingPreview.passes?.count || 0} 筆，不計入）</span>
                  <span className="font-num">{formatMoney(closingPreview.passes?.amount || 0)}</span>
                </div>
                <div className="py-2 flex justify-between text-sg-muted">
                  <span>卡券退回 {closingPreview.pass_refunds?.count || 0} 筆（不計入營收）</span>
                  <span className="font-num">{formatMoney(closingPreview.pass_refunds?.amount || 0)}</span>
                </div>
                <div className="py-2 flex justify-between text-sg-muted">
                  <span>作廢（{closingPreview.voids?.count || 0} 筆，不計入）</span>
                  <span className="font-num">{formatMoney(closingPreview.voids?.amount || 0)}</span>
                </div>
                <div className="py-2 flex justify-between text-sg-honey font-bold">
                  <span>
                    未結（{closingPreview.unpaid?.count || 0} 筆，截至交班當下
                    {(closingPreview.unpaid?.no_show_count || 0) > 0 ? `；另 ${closingPreview.unpaid.no_show_count} 筆未到未列入` : ''}）
                  </span>
                  <span className="font-num">{formatMoney(closingPreview.unpaid?.amount || 0)}</span>
                </div>
              </div>
            </div>

            {/* Right: Cash Float & Count verification */}
            <div className="bg-white p-5 rounded-3xl border border-sg-line shadow-xs space-y-4">
              <h3 className="text-[16px] font-bold text-sg-ink">交班點錢</h3>

              <div className="space-y-3">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="text-sg-muted">
                    本班起始零用金{' '}
                    <span className="text-[11px] font-bold text-sg-brown">
                      （{closingPreview.float_source === 'previous_shift' ? '上一班留下' : '系統設定'}）
                    </span>
                  </span>
                  <div className="flex items-center gap-1 font-num font-bold">
                    <span>NT$</span>
                    <input
                      type="number"
                      data-testid="closing-float-input"
                      value={closingFloat}
                      readOnly={closingPreview.float_source === 'previous_shift'}
                      disabled={closingPreview.float_source === 'previous_shift'}
                      onChange={(e) => setClosingFloat(parseInt(e.target.value, 10) || 0)}
                      className={`w-24 px-2 py-1 rounded-xl border border-sg-line text-right ${
                        closingPreview.float_source === 'previous_shift' ? 'bg-sg-paper text-sg-muted cursor-not-allowed' : ''
                      }`}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-[14px]">
                  <span className="text-sg-ink font-bold">現金應有總額</span>
                  <span className="text-[18px] font-bold text-sg-ink font-num">
                    {formatMoney(closingPreview.expected_cash)}
                  </span>
                </div>

                <div className="pt-2 border-t border-sg-line space-y-3">
                  <div data-testid="closing-counted-wrap">
                    <MoneyInput
                      label="實點現金總額"
                      value={countedCash}
                      onChange={setCountedCash}
                      allowEmpty={true}
                      placeholder="請輸入清點金額"
                    />
                  </div>
                  <div data-testid="closing-handed-wrap">
                    <MoneyInput
                      label="交出去的金額（收進保險箱／交給店主）"
                      value={handedOverAmount}
                      onChange={setHandedOverAmount}
                      allowEmpty={true}
                      placeholder="必填，例如本次交出 300"
                    />
                    {countedCash !== '' && handedOverAmount !== '' && !isNaN(Number(countedCash)) && !isNaN(Number(handedOverAmount)) && (
                      Number(handedOverAmount) > Number(countedCash) ? (
                        <div className="text-[12px] text-sg-danger font-bold mt-1">
                          交出去的金額不能超過實點現金
                        </div>
                      ) : (
                        <div className="text-[12px] text-sg-ink font-bold mt-1 flex justify-between px-1">
                          <span className="text-sg-muted font-medium">留在抽屜（下一班零用金）</span>
                          <span className="font-num text-sg-sage-ink">
                            {formatMoney(Number(countedCash) - Number(handedOverAmount))}
                          </span>
                        </div>
                      )
                    )}
                  </div>
                </div>

                {/* Diff Result */}
                {(() => {
                  if (countedCash === '' || countedCash === null || isNaN(Number(countedCash))) {
                    return null;
                  }
                  const diff = Number(countedCash) - closingPreview.expected_cash;
                  if (diff === 0) {
                    return (
                      <div className="p-3 rounded-2xl bg-sg-sage-soft text-sg-sage-ink font-bold text-[13px] text-center">
                        相符，沒有差額
                      </div>
                    );
                  } else if (diff < 0) {
                    return (
                      <div className="p-3 rounded-2xl bg-sg-danger-soft text-sg-danger font-bold text-[13px] text-center">
                        短少 {formatMoney(Math.abs(diff))}
                      </div>
                    );
                  } else {
                    return (
                      <div className="p-3 rounded-2xl bg-sg-honey-soft text-sg-honey font-bold text-[13px] text-center">
                        多出 {formatMoney(diff)}
                      </div>
                    );
                  }
                })()}

                <div>
                  <label className="block text-[12px] text-sg-muted font-medium mb-1">交班備註</label>
                  <input
                    type="text"
                    value={closingNote}
                    onChange={(e) => setClosingNote(e.target.value)}
                    placeholder="若有差額請填寫原因..."
                    className="w-full px-3 py-2 rounded-xl border border-sg-line text-[13px]"
                  />
                </div>

                {(() => {
                  const hasCounted = countedCash !== '' && countedCash !== null && !isNaN(Number(countedCash));
                  const diff = hasCounted && closingPreview ? Number(countedCash) - closingPreview.expected_cash : 0;
                  const hasDiff = hasCounted && diff !== 0;
                  const isNoteEmpty = !closingNote || !closingNote.trim();
                  if (hasDiff && isNoteEmpty) {
                    return (
                      <div className="text-[12px] text-sg-danger text-center font-medium">
                        有差額，請先填寫備註
                      </div>
                    );
                  }
                  return null;
                })()}

                <Button
                  variant="primary"
                  size="md"
                  data-testid="submit-closing-btn"
                  onClick={handleSubmitClosing}
                  loading={closingSubmitting}
                  disabled={(() => {
                    const hasCounted = countedCash !== '' && countedCash !== null && !isNaN(Number(countedCash));
                    const hasHanded = handedOverAmount !== '' && handedOverAmount !== null && !isNaN(Number(handedOverAmount));
                    if (!hasCounted || !hasHanded) return true;
                    if (Number(handedOverAmount) < 0 || Number(handedOverAmount) > Number(countedCash)) return true;
                    const diff = closingPreview ? Number(countedCash) - closingPreview.expected_cash : 0;
                    const isNoteEmpty = !closingNote || !closingNote.trim();
                    return diff !== 0 && isNoteEmpty;
                  })()}
                  className="w-full"
                >
                  完成交班
                </Button>
              </div>
            </div>
          </div>

          {/* Previous Closings History */}
          {closingsList.length > 0 && (
            <div data-testid="closing-history-list" className="bg-white p-4 rounded-3xl border border-sg-line shadow-xs space-y-2">
              <span className="text-[13px] font-bold text-sg-ink block">交班紀錄</span>
              <div className="space-y-1.5">
                {closingsList.map((c) => {
                  const pStart = c.period_start_at || c.totals_json?.period?.start_at;
                  const pEnd = c.period_end_at || c.totals_json?.period?.end_at || c.created_at;
                  const intervalLabel = pStart
                    ? `${formatTaipeiHHMM(pStart)}～${formatTaipeiHHMM(pEnd)}`
                    : formatTaipeiHHMM(pEnd);
                  return (
                    <div
                      key={c.id}
                      data-testid={`closing-history-item-${c.id}`}
                      className="p-2.5 rounded-2xl bg-sg-paper/40 border border-sg-line flex flex-wrap items-center justify-between gap-2 text-[12px]"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sg-ink font-num">{intervalLabel}</span>
                        <span className="text-sg-muted">{c.staff_name}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 font-num">
                        <span className="text-sg-muted">應有 {formatMoney(c.expected_cash)}</span>
                        <span className="text-sg-ink font-bold">實點 {formatMoney(c.counted_cash)}</span>
                        {c.handed_over_amount != null && (
                          <span className="text-sg-muted">交出 {formatMoney(c.handed_over_amount)}／留 {formatMoney(c.left_in_drawer ?? (c.counted_cash - c.handed_over_amount))}</span>
                        )}
                        <span className={`font-bold ${c.difference === 0 ? 'text-sg-sage-ink' : 'text-sg-danger'}`}>
                          差額 {c.difference < 0 ? formatMinus(Math.abs(c.difference)) : formatMoney(c.difference)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <ConfirmPanel
            isOpen={showQuickClosingConfirm}
            onClose={() => setShowQuickClosingConfirm(false)}
            onConfirm={executeSubmitClosing}
            title="確認再次交班"
            message="10 分鐘內已交過班，確定再交一次？"
            confirmText="確定交班"
            cancelText="取消"
            loading={closingSubmitting}
          />
        </div>
        )
      )}

      {/* TAB 5: UNPAID FOLLOW-UP (未結追蹤) */}
      {activeTab === 'unpaid' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-sg-muted">
            <span>下列預約訂單尚未完成全額結帳（已扣除卡券折抵價值），點選「結帳」可立即開啟結帳工作台。</span>
            {unpaidNoShowCount > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-sg-paper border border-sg-line text-sg-ink font-medium">
                另有 {unpaidNoShowCount} 組未到預約未列入未結清
              </span>
            )}
          </div>

          <div className="bg-white rounded-3xl border border-sg-line overflow-hidden shadow-xs">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-sg-paper/80 border-b border-sg-line text-[12px] text-sg-muted">
                  <th className="py-2.5 px-3 font-semibold">日期</th>
                  <th className="py-2.5 px-3 font-semibold">單號</th>
                  <th className="py-2.5 px-3 font-semibold">顧客</th>
                  <th className="py-2.5 px-2 font-semibold">人數</th>
                  <th className="py-2.5 px-2 font-semibold">狀態</th>
                  <th className="py-2.5 px-3 font-semibold text-right">卡券折抵</th>
                  <th className="py-2.5 px-3 font-semibold text-right">未收金額</th>
                  <th className="py-2.5 px-3 font-semibold text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sg-line">
                {loadingUnpaid ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-sg-muted">載入未結追蹤中...</td>
                  </tr>
                ) : unpaidList.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-sg-muted">太棒了！目前沒有未結款項。</td>
                  </tr>
                ) : (
                  unpaidList.map((r) => {
                    const passVal = r.pass_value || 0;
                    const due = r.unpaid_amount ?? Math.max(0, (r.amount_due || 0) - (r.amount_received || 0) - passVal);

                    return (
                      <tr key={r.booking_ref} className="hover:bg-sg-paper/30 transition">
                        <td className="py-3 px-3 text-sg-muted text-[12px]">
                          {r.session_date ? new Date(r.session_date).toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric', timeZone: 'Asia/Taipei' }) : '-'}
                        </td>
                        <td className="py-3 px-3 font-mono font-bold text-sg-brown text-[12px]">
                          {String(r.booking_ref || '').startsWith('WALKIN-') ? (
                            <span className="inline-flex items-center gap-1.5 font-sans">
                              <span className="px-1.5 py-0.5 rounded bg-sg-brown-soft text-sg-brown text-[11px] font-bold">
                                現場散客
                              </span>
                              <span className="font-mono text-sg-muted">{formatBookingRef(r.booking_ref)}</span>
                            </span>
                          ) : (
                            r.ref_display || formatBookingRef(r.booking_ref)
                          )}
                        </td>
                        <td className="py-3 px-3 font-bold text-sg-ink">
                          {r.name || r.user?.name || '現場貴賓'}
                        </td>
                        <td className="py-3 px-2 text-sg-muted font-num">{r.pax} 位</td>
                        <td className="py-3 px-2">
                          <StatusPill status={r.billing_status || 'unpaid'} />
                        </td>
                        <td className="py-3 px-3 text-right font-num text-sg-muted">
                          {passVal > 0 ? formatMoney(passVal) : '-'}
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-sg-danger font-num">
                          {formatMoney(due)}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <Button
                            variant="primary"
                            size="sm"
                            data-testid={`checkout-btn-${r.booking_ref}`}
                            onClick={() => setCheckoutBookingRef(r.booking_ref)}
                          >
                            結帳
                          </Button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-sg-muted px-1">
            ＊未收金額為依預約人數、時數與系統費率估算之應收餘額（已扣除已收訂金與套用卡券）；實際金額以結帳工作台實算為準。
          </p>
        </div>
      )}

      {/* TAB 6: SHOP REVENUE (商城收入) */}
      {activeTab === 'shop' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-sg-paper border border-sg-line px-4 py-2.5 rounded-2xl text-[12px] text-sg-ink font-medium">
            <span>商城收入不算進上面的營收，交班時商城現金另外一行。</span>
            <Button variant="secondary" size="sm" onClick={handleDownloadShopPaymentsCsv}>
              <Download className="w-3.5 h-3.5 mr-1" />
              下載商城明細 CSV
            </Button>
          </div>

          {loadingShop && !shopSummary ? (
            <div className="py-12 text-center text-sg-muted text-[13px]">載入商城收入中...</div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-3xl bg-white border border-sg-line shadow-xs space-y-1">
                  <span className="text-sg-muted text-[12px] font-medium block">商城收入</span>
                  <div className="text-[24px] font-bold text-sg-ink font-num">
                    {formatMoney(shopSummary?.income || 0)}
                  </div>
                  <span className="text-[11px] text-sg-muted block">
                    共 {shopSummary?.charge_count || 0} 筆有效收款
                  </span>
                </div>

                <div className="p-4 rounded-3xl bg-white border border-sg-line shadow-xs space-y-1">
                  <span className="text-sg-muted text-[12px] font-medium block">商城退款</span>
                  <div className="text-[24px] font-bold text-sg-danger font-num">
                    {formatMoney(shopSummary?.refunds || 0)}
                  </div>
                  <span className="text-[11px] text-sg-muted block">
                    共 {shopSummary?.refund_count || 0} 筆退款
                  </span>
                </div>

                <div className="p-4 rounded-3xl bg-white border border-sg-line shadow-xs space-y-1">
                  <span className="text-sg-muted text-[12px] font-medium block">商城淨額</span>
                  <div className="text-[24px] font-bold text-sg-sage-ink font-num">
                    {formatMoney(shopSummary?.net || 0)}
                  </div>
                  <span className="text-[11px] text-sg-muted block">
                    共 {shopSummary?.order_count || 0} 筆有收款訂單
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {visibleShopMethods.map((m) => (
                  <div key={m.key} className="p-3.5 rounded-2xl bg-white border border-sg-line shadow-2xs">
                    <span className="text-sg-muted text-[11px] block">
                      {m.label || formatPaymentMethod(m.key)}（{m.count || 0} 筆）
                    </span>
                    <span className="text-[18px] font-bold text-sg-ink font-num">
                      {formatMoney(m.amount || 0)}
                    </span>
                    {(m.refund_count || 0) > 0 && (
                      <span className="text-[11px] text-sg-danger block mt-0.5 font-num">
                        退款 {m.refund_count} 筆（{formatMinus(m.refund_amount || 0)}）
                      </span>
                    )}
                  </div>
                ))}
              </div>

              <div className="bg-white p-5 rounded-3xl border border-sg-line shadow-xs">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-[15px] font-bold text-sg-ink flex items-center gap-2">
                    <BarChart2 className="w-4 h-4 text-sg-brown" />
                    每日商城收入統計
                  </h3>
                  <span className="text-[11px] text-sg-muted">
                    {dateFrom} 至 {dateTo}
                  </span>
                </div>
                <DailyRevenueBarChart
                  data={shopDailyData}
                  maxVal={maxShopDaily}
                  emptyText="此期間無商城收款數據"
                />
              </div>
            </>
          )}
        </div>
      )}

      {/* Void Payment Modal */}
      <ConfirmPanel
        isOpen={Boolean(voidPaymentTarget)}
        onClose={() => setVoidPaymentTarget(null)}
        onConfirm={handleConfirmVoid}
        title="作廢這筆收款？"
        message={`確定要作廢 ${voidPaymentTarget?.payment_no}（${formatMoney(voidPaymentTarget?.amount)}）？作廢會記到帳務異動紀錄，資料不會刪除。`}
        danger={true}
        loading={voidLoading}
      >
        <ReasonChips
          presets={['收錯付款方式', '收錯金額', '客人改用其他方式']}
          value={voidReason}
          onChange={setVoidReason}
        />
      </ConfirmPanel>

      {/* Void Locked Modal (Cross-day or post-shift) */}
      <ConfirmPanel
        isOpen={Boolean(voidLockedTarget)}
        onClose={() => setVoidLockedTarget(null)}
        onConfirm={() => {
          const target = voidLockedTarget;
          setVoidLockedTarget(null);
          if (target?.booking_ref) {
            setCheckoutRefundPayment(target);
            setCheckoutBookingRef(target.booking_ref);
          }
        }}
        title="無法作廢此筆收款"
        message="已跨日或已交班，請用退款"
        confirmText="改用退款"
        cancelText="關閉"
      />

      {/* Closing Slip Preview Modal */}
      <ResponsivePanel
        isOpen={showClosingPreviewModal}
        onClose={() => setShowClosingPreviewModal(false)}
        title="日結單預覽 (58mm)"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowClosingPreviewModal(false)}>關閉</Button>
            {isPrintGloballyEnabled() && (
              <Button variant="primary" size="sm" onClick={() => window.print()}>列印</Button>
            )}
          </div>
        }
      >
        <div
          className="bg-sg-paper/60 p-4 rounded-xl border border-sg-line font-mono text-[12px] overflow-x-auto max-h-[60vh]"
          dangerouslySetInnerHTML={{ __html: closingSlipHtml }}
        />
      </ResponsivePanel>

      {/* Event Detail Modal (Round 15 Item 2) */}
      <ResponsivePanel
        isOpen={Boolean(selectedEventDetail)}
        onClose={() => setSelectedEventDetail(null)}
        title="異動詳細紀錄"
        subtitle={`事件 #${selectedEventDetail?.id} · ${selectedEventDetail?.created_at ? new Date(selectedEventDetail.created_at).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' }) : ''}`}
      >
        {selectedEventDetail && (() => {
          const flatBefore = flattenObject(selectedEventDetail.before_json);
          const flatAfter = flattenObject(selectedEventDetail.after_json);
          const allKeys = Array.from(new Set([...Object.keys(flatBefore), ...Object.keys(flatAfter)])).sort();

          return (
            <div className="space-y-4 py-2 text-[13px]">
              {/* 上方：時間、誰（店員和裝置）、訂單（可以點，打開訂單詳情）、summary */}
              <div className="p-3.5 rounded-2xl bg-sg-paper/40 border border-sg-line space-y-2">
                <div className="flex items-center justify-between text-xs text-sg-muted">
                  <span>{new Date(selectedEventDetail.created_at).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}</span>
                  <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                    selectedEventDetail.category === 'void' ? 'bg-sg-danger-soft text-sg-danger' :
                    selectedEventDetail.category === 'refund' ? 'bg-sg-peach-soft text-sg-peach' :
                    'bg-sg-paper text-sg-muted'
                  }`}>
                    {selectedEventDetail.category}
                  </span>
                </div>

                <div className="text-[14px] font-bold text-sg-ink">
                  {selectedEventDetail.summary}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[12px] pt-1 border-t border-sg-line/60">
                  <div>
                    <span className="text-sg-muted">操作人員：</span>
                    <span className="font-bold text-sg-ink">{selectedEventDetail.staff_name || '門市人員'}</span>
                    <span className="text-sg-muted text-[11px] ml-1">({selectedEventDetail.device_label || '裝置'})</span>
                  </div>
                  <div>
                    <span className="text-sg-muted">訂單：</span>
                    {selectedEventDetail.booking_ref ? (
                      <button
                        type="button"
                        onClick={() => {
                          setDetailsBookingRef(selectedEventDetail.booking_ref);
                        }}
                        className="font-mono text-sg-brown font-bold hover:underline cursor-pointer inline-flex items-center gap-1"
                        title="點擊查看訂單詳情"
                      >
                        {formatBookingRef(selectedEventDetail.booking_ref)}
                        <span className="text-[10px] bg-sg-brown-soft text-sg-brown px-1.5 py-0.2 rounded font-normal">查看</span>
                      </button>
                    ) : (
                      <span className="text-sg-muted">無</span>
                    )}
                  </div>
                </div>

                {/* 原因與相關連結 */}
                {(selectedEventDetail.reason || selectedEventDetail.payment_id || selectedEventDetail.print_job_id || (selectedEventDetail.target_type && selectedEventDetail.target_ref)) && (
                  <div className="pt-2 border-t border-sg-line/60 text-[12px] space-y-1">
                    {selectedEventDetail.reason && (
                      <div>
                        <span className="text-sg-muted">原因：</span>
                        <span className="font-bold text-sg-danger">{selectedEventDetail.reason}</span>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {selectedEventDetail.target_type && selectedEventDetail.target_ref && (
                        <button
                          type="button"
                          data-testid="filter-same-target-btn"
                          onClick={() => {
                            setEventTargetFilter({
                              type: selectedEventDetail.target_type,
                              ref: selectedEventDetail.target_ref
                            });
                            setSelectedEventDetail(null);
                          }}
                          className="text-xs text-sg-brown bg-sg-brown-soft px-2 py-0.5 rounded font-bold hover:bg-sg-line transition"
                        >
                          只看這個對象 ({selectedEventDetail.target_ref})
                        </button>
                      )}
                      {selectedEventDetail.payment_id && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('payments');
                            setSearchTerm(String(selectedEventDetail.payment_id));
                            setSelectedEventDetail(null);
                          }}
                          className="text-xs text-sg-brown bg-sg-brown-soft px-2 py-0.5 rounded font-bold hover:bg-sg-line transition"
                        >
                          相關收款紀錄 #{selectedEventDetail.payment_id} &rarr;
                        </button>
                      )}
                      {selectedEventDetail.print_job_id && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('print-jobs');
                            setSelectedEventDetail(null);
                          }}
                          className="text-xs text-sg-muted bg-sg-paper px-2 py-0.5 rounded font-bold hover:bg-sg-line transition"
                        >
                          相關列印單 #{selectedEventDetail.print_job_id} &rarr;
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* 「改前／改後」：把 before_json、after_json 攤平成 KV，左右對照，有變的欄位加底色 */}
              <div>
                <span className="font-bold text-sg-ink block mb-1.5 text-xs">改前 / 改後對照</span>
                {allKeys.length === 0 ? (
                  <div className="p-4 rounded-2xl bg-sg-paper/40 border border-sg-line text-center text-sg-muted text-xs">
                    此紀錄無快照內容
                  </div>
                ) : (
                  <div className="border border-sg-line rounded-2xl overflow-hidden bg-white max-h-72 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-sg-paper text-sg-muted border-b border-sg-line text-[11px]">
                          <th className="py-2 px-3 font-semibold w-1/3">欄位</th>
                          <th className="py-2 px-3 font-semibold w-1/3">改前</th>
                          <th className="py-2 px-3 font-semibold w-1/3">改後</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-sg-line">
                        {allKeys.map((key) => {
                          const valBefore = flatBefore[key];
                          const valAfter = flatAfter[key];
                          const isChanged = JSON.stringify(valBefore) !== JSON.stringify(valAfter);
                          const strBefore = valBefore === undefined ? '—' : (typeof valBefore === 'object' ? JSON.stringify(valBefore) : String(valBefore));
                          const strAfter = valAfter === undefined ? '—' : (typeof valAfter === 'object' ? JSON.stringify(valAfter) : String(valAfter));

                          return (
                            <tr
                              key={key}
                              className={isChanged ? 'bg-amber-100/60 font-medium' : 'hover:bg-sg-paper/20'}
                            >
                              <td className="py-2 px-3 font-mono text-[11px] text-sg-ink break-all">{key}</td>
                              <td className="py-2 px-3 text-sg-muted break-all">{strBefore}</td>
                              <td className={`py-2 px-3 break-all ${isChanged ? 'text-amber-900 font-bold' : 'text-sg-ink'}`}>{strAfter}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* 底部說明（逐字） */}
              <p className="text-[11px] text-sg-muted text-center pt-2 border-t border-sg-line/50">
                每一筆都記錄改之前和改之後的內容，不能刪除；作廢、退款、改金額一定要填原因。
              </p>
            </div>
          );
        })()}
      </ResponsivePanel>

      {/* Checkout Workbench Modal */}
      {checkoutBookingRef && (
        <CheckoutWorkbench
          isOpen={Boolean(checkoutBookingRef)}
          onClose={() => {
            setCheckoutBookingRef(null);
            setCheckoutRefundPayment(null);
          }}
          bookingRef={checkoutBookingRef}
          initialRefundPayment={checkoutRefundPayment}
          onPaymentSuccess={() => {
            if (activeTab === 'payments') fetchPayments();
            else if (activeTab === 'unpaid') fetchUnpaid();
          }}
        />
      )}

      {/* Reservation Details Modal */}
      {detailsBookingRef && (
        <ReservationDetailsModal
          bookingRef={detailsBookingRef}
          onClose={() => setDetailsBookingRef(null)}
          onUpdate={() => {
            if (activeTab === 'payments') fetchPayments();
            else if (activeTab === 'unpaid') fetchUnpaid();
          }}
        />
      )}
    </div>

  );
}
