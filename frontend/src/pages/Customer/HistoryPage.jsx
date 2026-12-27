import { ExternalLink, LogOut } from 'lucide-react';
import CustomerLayout from '../../components/customer/CustomerLayout';
import AppBar from '../../components/customer/AppBar';
import BottomTabBar from '../../components/customer/BottomTabBar';
import ReservationDetailView from '../../components/customer/history/ReservationDetailView';
import ReservationHistoryCard from '../../components/customer/history/ReservationHistoryCard';
import ShopOrderHistoryList from '../../components/customer/history/ShopOrderHistoryList';
import PassHistoryList from '../../components/customer/history/PassHistoryList';
import SelfEntryPassModal from '../../components/customer/history/SelfEntryPassModal';
import { useHistoryPageState } from '../../components/customer/history/useHistoryPageState';

export default function HistoryPage() {
  const s = useHistoryPageState();

  if (s.detailRef && s.currentDetailRes) {
    return (
      <ReservationDetailView
        reservation={s.currentDetailRes}
        serverNow={s.serverNow}
        shopEnabled={s.shopEnabled}
        globalSettings={s.globalSettings}
        discountConfig={s.discountConfig}
        user={s.user}
        navigate={s.navigate}
        noteChips={s.noteChips}
        editingNote={s.editingNote}
        setEditingNote={s.setEditingNote}
        noteDraft={s.noteDraft}
        setNoteDraft={s.setNoteDraft}
        savingNote={s.savingNote}
        onSaveNote={s.handleSaveNote}
        canModifyAddon={s.canModifyAddon}
        isDetailEnded={s.isDetailEnded}
        canCancel={s.canCancel}
        showCancelPolicy={s.showCancelPolicy}
        setShowCancelPolicy={s.setShowCancelPolicy}
        showCancelConfirm={s.showCancelConfirm}
        setShowCancelConfirm={s.setShowCancelConfirm}
        showPoolCancelConfirm={s.showPoolCancelConfirm}
        setShowPoolCancelConfirm={s.setShowPoolCancelConfirm}
        cancelling={s.cancelling}
        onCancelBooking={s.handleCancelBooking}
        editingPrepayLast5={s.editingPrepayLast5}
        setEditingPrepayLast5={s.setEditingPrepayLast5}
        onCopyCompanionGuide={s.handleCopyCompanionGuide}
        activeBarcodeData={s.activeBarcodeData}
        setActiveBarcodeData={s.setActiveBarcodeData}
        activeAddonRes={s.activeAddonRes}
        setActiveAddonRes={s.setActiveAddonRes}
        copyFallbackState={s.copyFallbackState}
        setCopyFallbackState={s.setCopyFallbackState}
        onRefresh={s.fetchReservations}
        onRefreshSilent={() => s.fetchReservations({ silent: true })}
      />
    );
  }

  return (
    <CustomerLayout
      desktopWidth="wide"
      header={
        <AppBar
          variant="brandTwoLine"
          subtitle="我的會員"
          showDesktopNav
          shopEnabled={s.shopEnabled}
          right={s.customerName && <span className="sg-small truncate max-w-[8em]">{s.customerName}</span>}
        />
      }
      bottom={!s.isDesktop ? <BottomTabBar shopEnabled={s.shopEnabled} /> : null}
    >
      <div className="grid gap-3 pb-8">
        <div
          role="tablist"
          className="grid grid-cols-3 gap-[3px] rounded-[14px] bg-sg-brown-soft p-[3px] select-none lg:max-w-[420px]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={s.activeTab === 'bookings'}
            onClick={() => s.handleTabChange('bookings')}
            className={`min-h-[40px] rounded-[11px] text-[13px] font-bold transition ${
              s.activeTab === 'bookings'
                ? 'bg-sg-paper text-sg-ink shadow-[0_1px_3px_rgba(62,51,43,0.10)]'
                : 'text-sg-muted hover:text-sg-ink'
            }`}
          >
            手作預約
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={s.activeTab === 'orders'}
            onClick={() => s.handleTabChange('orders')}
            className={`min-h-[40px] rounded-[11px] text-[13px] font-bold transition ${
              s.activeTab === 'orders'
                ? 'bg-sg-paper text-sg-ink shadow-[0_1px_3px_rgba(62,51,43,0.10)]'
                : 'text-sg-muted hover:text-sg-ink'
            }`}
          >
            商品預購
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={s.activeTab === 'passes'}
            onClick={() => s.handleTabChange('passes')}
            className={`min-h-[40px] rounded-[11px] text-[13px] font-bold transition ${
              s.activeTab === 'passes'
                ? 'bg-sg-paper text-sg-ink shadow-[0_1px_3px_rgba(62,51,43,0.10)]'
                : 'text-sg-muted hover:text-sg-ink'
            }`}
          >
            卡券
          </button>
        </div>

        {s.activeTab === 'bookings' && (
          <ReservationHistoryCard
            loadingReservations={s.loadingReservations}
            reservations={s.reservations}
            isDesktop={s.isDesktop}
            upcomingList={s.upcomingList}
            pastList={s.pastList}
            filteredPastList={s.filteredPastList}
            pastLimit={s.pastLimit}
            setPastLimit={s.setPastLimit}
            resSearch={s.resSearch}
            setResSearch={s.setResSearch}
            selectedDesktopRes={s.selectedDesktopRes}
            setDesktopSelectedRef={s.setDesktopSelectedRef}
            serverNow={s.serverNow}
            discountConfig={s.discountConfig}
            globalSettings={s.globalSettings}
            user={s.user}
            editingPrepayLast5={s.editingPrepayLast5}
            setEditingPrepayLast5={s.setEditingPrepayLast5}
            onRefresh={s.fetchReservations}
            onRefreshSilent={() => s.fetchReservations({ silent: true })}
            onCopyCompanionGuide={s.handleCopyCompanionGuide}
            setActiveAddonRes={s.setActiveAddonRes}
            setActiveBarcodeData={s.setActiveBarcodeData}
            navigate={s.navigate}
          />
        )}

        {s.activeTab === 'orders' && (
          <ShopOrderHistoryList
            loadingOrders={s.loadingOrders}
            orders={s.orders}
            globalSettings={s.globalSettings}
            safeOfficialLineUrl={s.safeOfficialLineUrl}
            remittanceInputs={s.remittanceInputs}
            setRemittanceInputs={s.setRemittanceInputs}
            editingRemittance={s.editingRemittance}
            setEditingRemittance={s.setEditingRemittance}
            reportingRemittance={s.reportingRemittance}
            onReportRemittance={s.handleReportRemittance}
            onCopyAccount={s.handleCopyAccount}
            navigate={s.navigate}
          />
        )}

        {s.activeTab === 'passes' && (
          <PassHistoryList
            loadingPasses={s.loadingPasses}
            passes={s.passes}
            serverNow={s.serverNow}
            globalSettings={s.globalSettings}
            expandedPassUsage={s.expandedPassUsage}
            setExpandedPassUsage={s.setExpandedPassUsage}
            setActiveBarcodeData={s.setActiveBarcodeData}
          />
        )}

        <div className="flex items-center justify-center gap-1 sg-small text-sg-muted mt-4">
          {s.globalSettings?.show_line_button !== false && s.safeOfficialLineUrl && (
            <>
              <a
                href={s.safeOfficialLineUrl}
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
            onClick={s.handleLogout}
            className="text-sg-brown font-bold hover:underline inline-flex items-center gap-1"
          >
            登出
            <LogOut className="w-[14px] h-[14px]" />
          </button>
        </div>
      </div>

      <SelfEntryPassModal
        activeBarcodeData={s.activeBarcodeData}
        onCloseBarcode={() => s.setActiveBarcodeData(null)}
        activeAddonRes={s.activeAddonRes}
        onCloseAddon={() => s.setActiveAddonRes(null)}
        copyFallbackState={s.copyFallbackState}
        onCloseCopyFallback={() => s.setCopyFallbackState(null)}
        onAddonSuccess={s.fetchReservations}
      />
    </CustomerLayout>
  );
}
