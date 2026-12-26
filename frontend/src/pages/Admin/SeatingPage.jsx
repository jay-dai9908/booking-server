import React, { useState, useEffect, useRef, useMemo } from 'react';
import { parseYMD } from '../../utils/customer/pricing';
import TimelineGrid from '../../components/admin/floor/TimelineGrid';
import { FloorOfflineContext, FLOOR_OFFLINE_MSG } from '../../contexts/FloorOfflineContext';
import { useSeatingLive } from '../../components/admin/seating/useSeatingLive';
import { useSeatingActions } from '../../components/admin/seating/useSeatingActions';
import { computeDerivedSeatingData } from '../../components/admin/seating/seatingSelectorsHelper';
import { SeatingToolbar } from '../../components/admin/seating/SeatingToolbar';
import { SeatingListView } from '../../components/admin/seating/SeatingListView';
import { SeatingFloorView } from '../../components/admin/seating/SeatingFloorView';
import { SeatingActionDrawer } from '../../components/admin/seating/SeatingActionDrawer';
import { SeatingBoardModals } from '../../components/admin/seating/SeatingBoardModals';
import { SeatingAuxModals } from '../../components/admin/seating/SeatingAuxModals';

export default function SeatingPage() {
  const [activeTab, setActiveTab] = useState(() => {
    const saved = localStorage.getItem('shiguang_seating_tab');
    if (saved) return saved;
    return typeof window !== 'undefined' && window.innerWidth >= 768 ? 'floor' : 'list';
  });
  const handleTabChange = (tab) => {
    setActiveTab(tab);
    localStorage.setItem('shiguang_seating_tab', tab);
  };

  const live = useSeatingLive();
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [isMonthExpanded, setIsMonthExpanded] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState('現在');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState('all');

  const [checkoutBookingRef, setCheckoutBookingRef] = useState(null);
  const [detailsBookingRef, setDetailsBookingRef] = useState(null);
  const [showForceAdd, setShowForceAdd] = useState(false);
  const [forceAddInitialSessionId, setForceAddInitialSessionId] = useState(null);
  const [forceAddPreselectedSeats, setForceAddPreselectedSeats] = useState([]);
  const [extendReservation, setExtendReservation] = useState(null);
  const [lineMsgReservation, setLineMsgReservation] = useState(null);
  const [cardMenuBookingRef, setCardMenuBookingRef] = useState(null);
  const [kioskQuickOpen, setKioskQuickOpen] = useState(false);
  const [kioskQuickInitialBooking, setKioskQuickInitialBooking] = useState(null);

  const [checkInTarget, setCheckInTarget] = useState(null);
  const [timerTarget, setTimerTarget] = useState(null);
  const [personMenuOpen, setPersonMenuOpen] = useState(null);
  const [seatActionTarget, setSeatActionTarget] = useState(null);
  const [moveSeatModalTarget, setMoveSeatModalTarget] = useState(null);
  const [selectedTableForPanel, setSelectedTableForPanel] = useState(null);
  const [moveGroupTarget, setMoveGroupTarget] = useState(null);
  const [activeMobileTableId, setActiveMobileTableId] = useState(null);
  const [flashingTableId, setFlashingTableId] = useState(null);
  const mobileStickyHeaderRef = useRef(null);

  const [reseatedHints, setReseatedHints] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem('sg_reseated_c_hints') || '{}'); }
    catch { return {}; }
  });
  const [isCompletedExpanded, setIsCompletedExpanded] = useState(false);
  const [isNoShowExpanded, setIsNoShowExpanded] = useState(false);
  const [isMobileAlertsOpen, setIsMobileAlertsOpen] = useState(() => {
    try { return localStorage.getItem('shiguang_seating_mobile_alerts') === 'true'; }
    catch { return false; }
  });

  const layout = live.floorData?.layout || {};
  const bookings = live.floorData?.bookings || [];
  const backendAlerts = live.floorData?.alerts || [];
  const boardUsage = live.floorData?.board_usage || [];
  const sessions = live.floorData?.sessions || [];

  const actions = useSeatingActions({
    floorData: live.floorData,
    bookings,
    boardUsage,
    refresh: live.refresh,
    getServerNow: live.getServerNow,
    showToast: live.showToast,
    timerTarget,
    setSeatActionTarget,
    setMoveSeatModalTarget,
    setCheckInTarget
  });

  useEffect(() => {
    if (timerTarget && live.floorData?.bookings) {
      const updated = live.floorData.bookings.find((b) => b.booking_ref === timerTarget.booking_ref);
      if (updated) setTimerTarget(updated);
    }
  }, [live.floorData]);

  useEffect(() => {
    if (seatActionTarget?.booking && live.floorData?.bookings) {
      const updated = live.floorData.bookings.find((b) => b.booking_ref === seatActionTarget.booking.booking_ref);
      if (updated) setSeatActionTarget((prev) => (prev ? { ...prev, booking: updated } : null));
    }
  }, [live.floorData]);

  useEffect(() => {
    if (selectedTableForPanel && layout?.tables) {
      const updated = layout.tables.find((t) => t.id === selectedTableForPanel.id);
      if (updated) setSelectedTableForPanel(updated);
    }
  }, [layout, selectedTableForPanel]);

  useEffect(() => {
    if (activeTab !== 'floor') return undefined;
    const handleScroll = () => {
      if (window.innerWidth >= 1024) return;
      const tables = layout.tables || [];
      const stickyOffset = mobileStickyHeaderRef.current ? mobileStickyHeaderRef.current.offsetHeight + 16 : 180;
      for (const t of tables) {
        const el = document.getElementById(`table-card-${t.id}`);
        if (el && el.getBoundingClientRect().bottom > stickyOffset) {
          setActiveMobileTableId(t.id);
          break;
        }
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [activeTab, layout.tables]);

  const derived = useMemo(() => computeDerivedSeatingData({
    layout,
    bookings,
    backendAlerts,
    sessions,
    selectedDate: live.selectedDate,
    selectedSlot,
    searchQuery,
    filterMode,
    now: live.getServerNow()
  }), [layout, bookings, backendAlerts, sessions, live.selectedDate, selectedSlot, searchQuery, filterMode, live.getServerNow]);

  const handleSelectSeatingDate = (newDate) => {
    live.setSelectedDate(newDate);
    live.setCalendarMonth(parseYMD(newDate));
    setSelectedSlot('現在');
    setSeatActionTarget(null);
    setSelectedTableForPanel(null);
    setIsMonthExpanded(false);
    setShowDatePicker(false);
  };

  const handleMiniMapTableClick = (table) => {
    setActiveMobileTableId(table.id);
    const el = document.getElementById(`table-card-${table.id}`);
    if (el) {
      const rect = el.getBoundingClientRect();
      const offset = mobileStickyHeaderRef.current ? mobileStickyHeaderRef.current.offsetHeight + 8 : 160;
      window.scrollTo({ top: window.pageYOffset + rect.top - offset, behavior: 'smooth' });
      setFlashingTableId(table.id);
      setTimeout(() => { setFlashingTableId((curr) => (curr === table.id ? null : curr)); }, 1200);
    }
  };

  const handleSeatClick = (seat) => {
    const seatInfo = derived.seatStatesMap[seat.code];
    if (!seatInfo) return;
    setSeatActionTarget({ seat, seatInfo, booking: seatInfo.booking || null });
  };

  const handleSelectAlert = (al) => {
    if (!al) return;
    if (al.type === 'seat_conflict' && al.seat_code) {
      const seatObj = (layout.seats || []).find((s) => s.code === al.seat_code);
      if (seatObj) { handleSeatClick(seatObj); return; }
    }
    const b = bookings.find((bk) => bk.booking_ref === al.booking_ref);
    if (b) {
      if (b.attendance === 'checked_in') setTimerTarget(b);
      else setCheckInTarget(b);
    }
  };

  const handleDismissReseatHint = (bRef) => {
    setReseatedHints((prev) => {
      const next = { ...prev };
      delete next[bRef];
      try { sessionStorage.setItem('sg_reseated_c_hints', JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const toggleMobileAlerts = () => {
    setIsMobileAlertsOpen((prev) => {
      const next = !prev;
      try { localStorage.setItem('shiguang_seating_mobile_alerts', String(next)); } catch {}
      return next;
    });
  };

  return (
    <FloorOfflineContext.Provider value={live.offlineContextValue}>
      <div className="space-y-4 max-w-7xl mx-auto pb-12">
        <SeatingToolbar
          floorOffline={live.floorOffline}
          lastOkAt={live.lastOkAt}
          getServerNow={live.getServerNow}
          toastMessage={live.toastMessage}
          selectedDate={live.selectedDate}
          todayStr={live.todayStr}
          showDatePicker={showDatePicker}
          onToggleDatePicker={() => {
            setShowDatePicker((prev) => {
              const next = !prev;
              if (next) live.setCalendarMonth(parseYMD(live.selectedDate));
              else setIsMonthExpanded(false);
              return next;
            });
          }}
          isMonthExpanded={isMonthExpanded}
          onToggleMonthExpanded={() => setIsMonthExpanded((prev) => !prev)}
          calendarMonth={live.calendarMonth}
          onChangeCalendarMonth={live.setCalendarMonth}
          sessionsByDate={live.sessionsByDate}
          adminDateItems={live.adminDateItems}
          onSelectSeatingDate={handleSelectSeatingDate}
          inUsePax={derived.inUsePax}
          pendingPax={derived.pendingPax}
          emptySeatCount={derived.emptySeatCount}
          waitPax={derived.waitPax}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          isSelfServiceDay={Boolean(live.floorData?.is_self_service_day)}
          onOpenKioskQuick={() => { setKioskQuickInitialBooking(null); setKioskQuickOpen(true); }}
          activeDisplayMsg={actions.activeDisplayMsg}
          onClearDisplayMessage={actions.handleClearDisplayMessage}
          onOpenPushDisplayMsg={() => { actions.setDisplayMsgError(''); actions.setShowDisplayMsgModal(true); }}
          onOpenForceAdd={() => setShowForceAdd(true)}
          alerts={derived.alerts}
          pendingCount={derived.pendingBookings.length}
          filterMode={filterMode}
          onChangeFilterMode={setFilterMode}
          mobileStickyHeaderRef={mobileStickyHeaderRef}
          isMobileAlertsOpen={isMobileAlertsOpen}
          onToggleMobileAlerts={toggleMobileAlerts}
          onSelectAlert={handleSelectAlert}
          onMarkNoShow={actions.handleMarkNoShow}
          onMarkLeftAll={(ref) => actions.handleTimerAction(ref, 'all', 'end')}
          layout={layout}
          seatStatesMap={derived.seatStatesMap}
          activeMobileTableId={activeMobileTableId}
          onMiniMapTableClick={handleMiniMapTableClick}
        />

        {activeTab === 'list' && (
          <SeatingListView
            boardUsage={boardUsage}
            searchQuery={searchQuery}
            onChangeSearchQuery={setSearchQuery}
            filterMode={filterMode}
            totalFilteredEmptySeats={derived.totalFilteredEmptySeats}
            emptySeatGroups={derived.emptySeatGroups}
            displayedPending={derived.displayedPending}
            displayedCheckedIn={derived.displayedCheckedIn}
            searchedNoShow={derived.searchedNoShow}
            searchedCompleted={derived.searchedCompleted}
            floorOffline={live.floorOffline}
            isSelfServiceDay={Boolean(live.floorData?.is_self_service_day)}
            getServerNow={live.getServerNow}
            cardMenuBookingRef={cardMenuBookingRef}
            onToggleCardMenu={setCardMenuBookingRef}
            onOpenCheckIn={setCheckInTarget}
            onOpenKioskForBooking={(b) => { setKioskQuickInitialBooking(b); setKioskQuickOpen(true); }}
            onOpenDetails={setDetailsBookingRef}
            onOpenLineMsg={setLineMsgReservation}
            onOpenExtendTime={setExtendReservation}
            onMarkNoShow={actions.handleMarkNoShow}
            onOpenCancelReservation={actions.setCancelReservationTarget}
            onOpenTimer={setTimerTarget}
            onOpenCheckout={setCheckoutBookingRef}
            reseatedHints={reseatedHints}
            onDismissReseatHint={handleDismissReseatHint}
            isNoShowExpanded={isNoShowExpanded}
            onToggleNoShowExpanded={() => setIsNoShowExpanded(!isNoShowExpanded)}
            revertingNoShowRef={actions.revertingNoShowRef}
            onRevertNoShow={actions.handleRevertNoShow}
            isCompletedExpanded={isCompletedExpanded}
            onToggleCompletedExpanded={() => setIsCompletedExpanded(!isCompletedExpanded)}
            onOpenUndoLeave={actions.setUndoLeaveTarget}
          />
        )}

        {activeTab === 'floor' && (
          <SeatingFloorView
            slotChips={derived.slotChips}
            selectedSlot={selectedSlot}
            onSelectSlot={setSelectedSlot}
            isSlotSelected={derived.isSlotSelected}
            layout={layout}
            seatStatesMap={derived.seatStatesMap}
            onSeatClick={handleSeatClick}
            filterMode={filterMode}
            alerts={derived.alerts}
            waitPax={derived.waitPax}
            waitSlots={derived.waitSlots}
            onOpenCheckIn={setCheckInTarget}
            getServerNow={live.getServerNow}
            filteredZoneGroupedTables={derived.filteredZoneGroupedTables}
            onOpenTablePanel={setSelectedTableForPanel}
            flashingTableId={flashingTableId}
            floorOffline={live.floorOffline}
            onSelectAlert={handleSelectAlert}
            onMarkNoShow={actions.handleMarkNoShow}
            onMarkLeftAll={(ref) => actions.handleTimerAction(ref, 'all', 'end')}
            boardUsage={boardUsage}
            checkedInBookings={derived.checkedInBookings}
            pendingBookings={derived.pendingBookings}
            onOpenTimer={setTimerTarget}
          />
        )}

        {activeTab === 'timeline' && (
          <div className="space-y-3">
            <div className="text-[12px] text-sg-muted">點擊空白處可快速現場加人；點擊預約方塊可查看計時或帶位。</div>
            <TimelineGrid
              seats={layout.seats || []}
              bookings={bookings}
              sessions={sessions}
              onBookingClick={(b) => { if (b.attendance === 'checked_in') setTimerTarget(b); else setCheckInTarget(b); }}
              onEmptySlotClick={(_seatCode, session) => { setForceAddInitialSessionId(session?.id); setShowForceAdd(true); }}
            />
          </div>
        )}

        <SeatingActionDrawer
          checkInTarget={checkInTarget}
          onCloseCheckIn={() => setCheckInTarget(null)}
          activeSeats={derived.activeSeats}
          seatStatesMap={derived.seatStatesMap}
          layout={layout}
          floorDataLayout={live.floorData?.layout || null}
          showToast={live.showToast}
          refresh={live.refresh}
          timerTarget={timerTarget}
          onCloseTimer={() => setTimerTarget(null)}
          floorOffline={live.floorOffline}
          getServerNow={live.getServerNow}
          personMenuOpen={personMenuOpen}
          onTogglePersonMenu={setPersonMenuOpen}
          onTimerAction={actions.handleTimerAction}
          onOpenAllLeaveConfirm={() => actions.setShowAllLeaveConfirm(true)}
          onOpenCheckout={setCheckoutBookingRef}
          onOpenCheckIn={setCheckInTarget}
          onOpenExtendTime={setExtendReservation}
          onOpenAddPerson={(b) => { actions.setShowAddPersonModalTarget(b); actions.setSelectedAddPersonSeat(null); }}
          onOpenPausePerson={actions.setPausePersonTarget}
          moveSeatModalTarget={moveSeatModalTarget}
          onSetMoveSeatModalTarget={setMoveSeatModalTarget}
          nextEmptyWaitSeat={derived.nextEmptyWaitSeat}
          onSeatPerson={actions.handleSeatPerson}
          onMoveSeat={actions.handleMoveSeat}
          onOpenSwapConfirm={actions.setSwapConfirmTarget}
          seatActionTarget={seatActionTarget}
          onSetSeatActionTarget={setSeatActionTarget}
          onOpenDetails={setDetailsBookingRef}
          onBoardPauseToggle={actions.handleBoardPauseToggle}
          onBoardReturn={actions.handleBoardReturn}
          onOpenSwapBoard={actions.openSwapBoardModal}
          onOpenAddBoard={actions.openAddBoardModal}
          onOpenForceAdd={(initialSessionId, preselectedSeats) => {
            setForceAddInitialSessionId(initialSessionId ?? null);
            setForceAddPreselectedSeats(preselectedSeats || []);
            setShowForceAdd(true);
          }}
          onRemovePerson={actions.handleRemovePerson}
          selectedTableForPanel={selectedTableForPanel}
          onSetSelectedTableForPanel={setSelectedTableForPanel}
          bookings={bookings}
          onSetMoveGroupTarget={setMoveGroupTarget}
          moveGroupTarget={moveGroupTarget}
        />

        <SeatingBoardModals
          floorOffline={live.floorOffline} floorData={live.floorData} getServerNow={live.getServerNow}
          boardUsage={boardUsage} activeSeats={derived.activeSeats} seatStatesMap={derived.seatStatesMap}
          boardSwapTarget={actions.boardSwapTarget} onCloseBoardSwap={() => actions.setBoardSwapTarget(null)}
          selectedSwapSize={actions.selectedSwapSize} onSelectSwapSize={actions.setSelectedSwapSize}
          selectedBoundary={actions.selectedBoundary} onSelectBoundary={actions.setSelectedBoundary}
          swapSubmitting={actions.swapSubmitting} swapError={actions.swapError} boardPreview={actions.boardPreview}
          onConfirmSwap={actions.handleConfirmSwap} showAddPersonModalTarget={actions.showAddPersonModalTarget}
          onCloseAddPersonModal={() => { actions.setShowAddPersonModalTarget(null); actions.setSelectedAddPersonSeat(null); }}
          selectedAddPersonSeat={actions.selectedAddPersonSeat} onSelectAddPersonSeat={actions.setSelectedAddPersonSeat}
          addPersonSubmitting={actions.addPersonSubmitting} onAddPersonSubmit={actions.handleAddPersonSubmit}
          overCapacityTarget={actions.overCapacityTarget} onCloseOverCapacity={() => actions.setOverCapacityTarget(null)}
          addBoardModalTarget={actions.addBoardModalTarget} onCloseAddBoardModal={() => actions.setAddBoardModalTarget(null)}
          selectedAddBoardEqId={actions.selectedAddBoardEqId} onSelectAddBoardEqId={actions.setSelectedAddBoardEqId}
          addBoardFromTime={actions.addBoardFromTime} onChangeAddBoardFromTime={actions.setAddBoardFromTime}
          addBoardToTime={actions.addBoardToTime} onChangeAddBoardToTime={actions.setAddBoardToTime}
          addBoardSubmitting={actions.addBoardSubmitting} addBoardError={actions.addBoardError} onAddBoardSubmit={actions.handleAddBoardSubmit}
        />

        <SeatingAuxModals
          floorOffline={live.floorOffline} todayStr={live.todayStr} selectedDate={live.selectedDate}
          getServerNow={live.getServerNow} sessions={sessions} bookings={bookings} refresh={live.refresh}
          setFloorData={live.setFloorData} showToast={live.showToast} showAllLeaveConfirm={actions.showAllLeaveConfirm}
          onCloseAllLeaveConfirm={() => actions.setShowAllLeaveConfirm(false)} timerTarget={timerTarget}
          onConfirmAllLeave={async () => { if (timerTarget) { await actions.handleTimerAction(timerTarget.booking_ref, 'all', 'end'); actions.setShowAllLeaveConfirm(false); setTimerTarget(null); } }}
          pausePersonTarget={actions.pausePersonTarget} onClosePausePerson={() => actions.setPausePersonTarget(null)}
          pauseReason={actions.pauseReason} onChangePauseReason={actions.setPauseReason}
          onConfirmPausePerson={() => { if (timerTarget && actions.pausePersonTarget) actions.handleTimerAction(timerTarget.booking_ref, [actions.pausePersonTarget.person_no], 'pause', actions.pauseReason); }}
          swapConfirmTarget={actions.swapConfirmTarget} onCloseSwapConfirm={() => actions.setSwapConfirmTarget(null)}
          onConfirmSwapSeat={() => { if (actions.swapConfirmTarget) actions.handleMoveSeat(actions.swapConfirmTarget.bookingRef, actions.swapConfirmTarget.fromSeat, actions.swapConfirmTarget.toSeat, 'swap'); }}
          undoLeaveTarget={actions.undoLeaveTarget} undoLeaveLoading={actions.undoLeaveLoading}
          onCloseUndoLeave={() => actions.setUndoLeaveTarget(null)} onConfirmUndoLeave={actions.handleUndoLeaveConfirm}
          checkoutBookingRef={checkoutBookingRef} onCloseCheckout={() => setCheckoutBookingRef(null)}
          detailsBookingRef={detailsBookingRef} onCloseDetails={() => setDetailsBookingRef(null)}
          showForceAdd={showForceAdd} forceAddInitialSessionId={forceAddInitialSessionId} forceAddPreselectedSeats={forceAddPreselectedSeats}
          onCloseForceAdd={() => { setShowForceAdd(false); setForceAddPreselectedSeats([]); }}
          onForceAddSuccess={(createdBooking, isWait) => {
            setShowForceAdd(false); setForceAddPreselectedSeats([]); live.refresh();
            if (createdBooking && createdBooking.is_auto_checked_in !== false && live.selectedDate === live.todayStr) setCheckInTarget(createdBooking);
            else if (isWait) live.showToast('已放入等待區');
            else if (live.selectedDate !== live.todayStr || createdBooking?.is_auto_checked_in === false) live.showToast('已建立預約（尚未報到）');
            else live.showToast('現場加人成功');
          }}
          cancelReservationTarget={actions.cancelReservationTarget} onCloseCancelReservation={() => actions.setCancelReservationTarget(null)}
          onConfirmCancelReservation={actions.handleCancelReservation} markNoShowTarget={actions.markNoShowTarget}
          markNoShowLoading={actions.markNoShowLoading} onCloseMarkNoShow={() => actions.setMarkNoShowTarget(null)}
          onConfirmMarkNoShow={actions.confirmMarkNoShow} extendReservation={extendReservation}
          onCloseExtendTime={() => setExtendReservation(null)}
          onExtendSuccess={() => { setExtendReservation(null); live.refresh(); live.showToast('加時成功'); }}
          lineMsgReservation={lineMsgReservation} onCloseLineMsg={() => setLineMsgReservation(null)}
          onLineMsgSuccess={() => { setLineMsgReservation(null); live.showToast('LINE 訊息發送成功'); }}
          showDisplayMsgModal={actions.showDisplayMsgModal} displayMsgText={actions.displayMsgText}
          displayMsgError={actions.displayMsgError} displayMsgSending={actions.displayMsgSending}
          onCloseDisplayMsgModal={() => actions.setShowDisplayMsgModal(false)} onChangeDisplayMsgText={actions.setDisplayMsgText}
          onPushDisplayMessage={actions.handlePushDisplayMessage} kioskQuickOpen={kioskQuickOpen}
          kioskQuickInitialBooking={kioskQuickInitialBooking} onCloseKioskQuick={() => { setKioskQuickOpen(false); setKioskQuickInitialBooking(null); }}
        />
      </div>
    </FloorOfflineContext.Provider>
  );
}
