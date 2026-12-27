import React from 'react';
import { Printer, Search, Check, MoreVertical } from 'lucide-react';
import SegmentedTabs from '../../components/admin/SegmentedTabs';
import Button from '../../components/customer/Button';
import { isPrintGloballyEnabled } from '../../utils/sunmiPrinter';
import { useAdminPermissions, MONEY_WRITE } from '../../hooks/admin/useAdminPermissions';
import { useAccountingPageState } from '../../components/admin/accounting/useAccountingPageState';
import OverviewTab from '../../components/admin/accounting/OverviewTab';
import PaymentsTab from '../../components/admin/accounting/PaymentsTab';
import EventsTab from '../../components/admin/accounting/EventsTab';
import PrintJobsTab from '../../components/admin/accounting/PrintJobsTab';
import ClosingTab from '../../components/admin/accounting/ClosingTab';
import UnpaidTab from '../../components/admin/accounting/UnpaidTab';
import ShopSummaryTab from '../../components/admin/accounting/ShopSummaryTab';
import AccountingModals from '../../components/admin/accounting/AccountingModals';

export default function AccountingPage() {
  const { can } = useAdminPermissions();
  const canMoneyWrite = can(MONEY_WRITE);
  const s = useAccountingPageState();

  return (
    <div className="space-y-4 max-w-7xl mx-auto pb-12">
      {/* Toast */}
      {s.toastMsg && (
        <div className="fixed top-4 right-4 z-50 bg-sg-ink text-white px-4 py-2.5 rounded-2xl shadow-lg text-[13px] font-bold animate-fade-in">
          {s.toastMsg}
        </div>
      )}

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-3xl border border-sg-line shadow-xs">
        <div className="hidden sm:flex items-center gap-2">
          <SegmentedTabs
            tabs={[
              { id: 'overview', label: '營收總覽' },
              { id: 'payments', label: '收款明細' },
              { id: 'events', label: '異動紀錄' },
              { id: 'print-jobs', label: '列印紀錄' },
              { id: 'closing', label: '日結' },
              { id: 'unpaid', label: `未結追蹤 ${s.summary?.unpaid?.count ? `(${s.summary.unpaid.count})` : ''}` },
              { id: 'shop', label: '商城收入' }
            ]}
            activeTab={s.activeTab}
            onChange={s.handleSelectTab}
          />

          {s.activeTab === 'closing' && isPrintGloballyEnabled() && (
            <Button variant="secondary" size="sm" onClick={s.handlePreviewClosingSlip}>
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
              { id: 'unpaid', label: `未結${s.summary?.unpaid?.count ? ` ${s.summary.unpaid.count}` : ''}` }
            ]}
            activeTab={['closing', 'events', 'unpaid'].includes(s.activeTab) ? s.activeTab : null}
            onChange={(tab) => {
              s.setActiveTab(tab);
              s.setMobileMenuOpen(false);
            }}
          />

          <div className="relative">
            <button
              type="button"
              onClick={() => s.setMobileMenuOpen(!s.mobileMenuOpen)}
              className={`p-2 rounded-2xl border transition ${
                ['overview', 'payments', 'print-jobs', 'shop'].includes(s.activeTab)
                  ? 'bg-sg-brown text-white border-sg-brown'
                  : 'bg-white text-sg-ink border-sg-line hover:border-sg-muted'
              }`}
              title="更多分頁"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {s.mobileMenuOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-36 bg-white border border-sg-line rounded-2xl shadow-lg z-30 py-1.5 text-[13px]">
                {[
                  { id: 'overview', label: '營收總覽' },
                  { id: 'payments', label: '收款明細' },
                  { id: 'shop', label: '商城收入' },
                  { id: 'print-jobs', label: '列印紀錄' }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      s.handleSelectTab(opt.id);
                      s.setMobileMenuOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 font-bold transition flex items-center justify-between ${
                      s.activeTab === opt.id ? 'bg-sg-paper text-sg-brown' : 'text-sg-ink hover:bg-sg-paper/60'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {s.activeTab === opt.id && <Check className="w-3.5 h-3.5 text-sg-brown" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Date & Search Filter Bar */}
      {['overview', 'payments', 'events', 'print-jobs', 'shop'].includes(s.activeTab) && (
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
                ].map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => s.handleDatePreset(chip.id)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition ${
                      s.datePreset === chip.id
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
                  value={s.dateFrom}
                  onChange={(e) => {
                    s.setDateFrom(e.target.value);
                    s.setDatePreset('custom');
                  }}
                  className="px-2 py-1 rounded-xl border border-sg-line text-[12px]"
                />
                <span className="text-sg-muted">至</span>
                <input
                  type="date"
                  value={s.dateTo}
                  onChange={(e) => {
                    s.setDateTo(e.target.value);
                    s.setDatePreset('custom');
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
                value={s.searchTerm}
                onChange={(e) => s.setSearchTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (s.activeTab === 'payments') s.fetchPayments();
                    else if (s.activeTab === 'events') s.fetchEvents();
                  }
                }}
                placeholder="搜尋單號、姓名、收款號"
                className="pl-8 pr-3 py-1 rounded-xl border border-sg-line text-[12px] w-full sm:w-48"
              />
            </div>
          </div>
        </div>
      )}

      {s.activeTab === 'overview' && (
        <OverviewTab
          summary={s.summary}
          dailyRevenue={s.dailyRevenue}
          visibleSummaryMethods={s.visibleSummaryMethods}
          dateFrom={s.dateFrom}
          dateTo={s.dateTo}
          formatPaymentMethod={s.formatPaymentMethod}
        />
      )}

      {s.activeTab === 'payments' && (
        <PaymentsTab
          summary={s.summary}
          visibleSummaryMethods={s.visibleSummaryMethods}
          paymentFilterOptions={s.paymentFilterOptions}
          paymentKindFilter={s.paymentKindFilter}
          setPaymentKindFilter={s.setPaymentKindFilter}
          paymentMethodFilter={s.paymentMethodFilter}
          setPaymentMethodFilter={s.setPaymentMethodFilter}
          payments={s.payments}
          paymentsCursor={s.paymentsCursor}
          paymentsTotalCount={s.paymentsTotalCount}
          loadingPayments={s.loadingPayments}
          loadingMorePayments={s.loadingMorePayments}
          canMoneyWrite={canMoneyWrite}
          formatPaymentMethod={s.formatPaymentMethod}
          onDownloadCsv={s.handleDownloadPaymentsCsv}
          onReprintPayment={s.handleReprintPayment}
          onRequestVoid={(p) => {
            s.setVoidPaymentTarget(p);
            s.setVoidReason('收錯付款方式');
          }}
          onRequestVoidLocked={(p) => s.setVoidLockedTarget(p)}
          onLoadMore={(cursor) => s.fetchPayments(cursor)}
        />
      )}

      {s.activeTab === 'events' && (
        <EventsTab
          events={s.events}
          eventsCursor={s.eventsCursor}
          eventsTotalCount={s.eventsTotalCount}
          loadingEvents={s.loadingEvents}
          loadingMoreEvents={s.loadingMoreEvents}
          eventCategoryFilter={s.eventCategoryFilter}
          setEventCategoryFilter={s.setEventCategoryFilter}
          eventTargetFilter={s.eventTargetFilter}
          setEventTargetFilter={s.setEventTargetFilter}
          onSelectEvent={s.setSelectedEventDetail}
          onDownloadCsv={s.handleDownloadEventsCsv}
          onLoadMore={(cursor) => s.fetchEvents(cursor)}
        />
      )}

      {s.activeTab === 'print-jobs' && (
        <PrintJobsTab
          printJobs={s.printJobs}
          loadingPrintJobs={s.loadingPrintJobs}
          onMarkPrinted={s.handleMarkPrinted}
          onRetryPrintJob={s.handleRetryPrintJob}
          showToast={s.showToast}
        />
      )}

      {s.activeTab === 'closing' && (
        <ClosingTab
          todayStr={s.todayStr}
          closingDate={s.closingDate}
          setClosingDate={s.setClosingDate}
          closingPreview={s.closingPreview}
          closingsList={s.closingsList}
          countedCash={s.countedCash}
          setCountedCash={s.setCountedCash}
          handedOverAmount={s.handedOverAmount}
          setHandedOverAmount={s.setHandedOverAmount}
          closingFloat={s.closingFloat}
          setClosingFloat={s.setClosingFloat}
          closingNote={s.closingNote}
          setClosingNote={s.setClosingNote}
          closingSubmitting={s.closingSubmitting}
          showQuickClosingConfirm={s.showQuickClosingConfirm}
          setShowQuickClosingConfirm={s.setShowQuickClosingConfirm}
          formatPaymentMethod={s.formatPaymentMethod}
          onSubmitClosing={s.handleSubmitClosing}
          onConfirmQuickClosing={s.executeSubmitClosing}
        />
      )}

      {s.activeTab === 'unpaid' && (
        <UnpaidTab
          unpaidList={s.unpaidList}
          unpaidNoShowCount={s.unpaidNoShowCount}
          loadingUnpaid={s.loadingUnpaid}
          onOpenCheckout={(ref) => s.setCheckoutBookingRef(ref)}
        />
      )}

      {s.activeTab === 'shop' && (
        <ShopSummaryTab
          shopSummary={s.shopSummary}
          loadingShop={s.loadingShop}
          dateFrom={s.dateFrom}
          dateTo={s.dateTo}
          formatPaymentMethod={s.formatPaymentMethod}
          onDownloadCsv={s.handleDownloadShopPaymentsCsv}
        />
      )}

      <AccountingModals
        voidPaymentTarget={s.voidPaymentTarget}
        setVoidPaymentTarget={s.setVoidPaymentTarget}
        voidReason={s.voidReason}
        setVoidReason={s.setVoidReason}
        voidLoading={s.voidLoading}
        onConfirmVoid={s.handleConfirmVoid}
        voidLockedTarget={s.voidLockedTarget}
        setVoidLockedTarget={s.setVoidLockedTarget}
        onStartRefundFromLocked={(target) => {
          if (target.booking_ref) {
            s.setCheckoutRefundPayment(target);
            s.setCheckoutBookingRef(target.booking_ref);
          }
        }}
        showClosingPreviewModal={s.showClosingPreviewModal}
        setShowClosingPreviewModal={s.setShowClosingPreviewModal}
        closingSlipHtml={s.closingSlipHtml}
        selectedEventDetail={s.selectedEventDetail}
        setSelectedEventDetail={s.setSelectedEventDetail}
        setEventTargetFilter={s.setEventTargetFilter}
        setActiveTab={s.setActiveTab}
        setSearchTerm={s.setSearchTerm}
        setDetailsBookingRef={s.setDetailsBookingRef}
        checkoutBookingRef={s.checkoutBookingRef}
        setCheckoutBookingRef={s.setCheckoutBookingRef}
        checkoutRefundPayment={s.checkoutRefundPayment}
        setCheckoutRefundPayment={s.setCheckoutRefundPayment}
        detailsBookingRef={s.detailsBookingRef}
        onRefreshActiveTab={() => {
          if (s.activeTab === 'payments') s.fetchPayments();
          else if (s.activeTab === 'unpaid') s.fetchUnpaid();
        }}
      />
    </div>
  );
}
