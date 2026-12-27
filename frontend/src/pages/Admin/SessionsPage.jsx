import React from 'react';
import PricePeriodsPanel from '../../components/admin/PricePeriodsPanel';
import { useAdminPermissions } from '../../hooks/admin/useAdminPermissions';
import { useSessionsPageState } from '../../components/admin/sessions/useSessionsPageState';
import { SessionCalendarGrid } from '../../components/admin/sessions/SessionCalendarGrid';
import { DailySessionsListPanel } from '../../components/admin/sessions/DailySessionsListPanel';
import { DailyPricingCards } from '../../components/admin/sessions/DailyPricingCards';
import { BatchOverridePanel } from '../../components/admin/sessions/BatchOverridePanel';
import { DailyDayTypePanel } from '../../components/admin/sessions/DailyDayTypePanel';
import {
  ClosureImpactModal,
  SessionsSettingsShortcutBanner,
  SharedKioskSettingsCard
} from '../../components/admin/sessions/ClosureImpactModal';

export default function SessionsPage() {
  const { can } = useAdminPermissions();
  const canSettings = can('settings');
  const s = useSessionsPageState();

  return (
    <div className="space-y-6 animate-fade-in">
      {s.toastMsg && (
        <div className="fixed top-4 right-4 z-50 bg-sg-ink text-white px-4 py-2.5 rounded-2xl shadow-lg text-[13px] font-bold animate-fade-in">
          {s.toastMsg}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
        <SessionCalendarGrid
          currentMonth={s.currentMonth}
          onChangeMonth={s.setCurrentMonth}
          calendarDays={s.calendarDays}
          selectedDates={s.selectedDates}
          listDate={s.listDate}
          monthSessionsMap={s.monthSessionsMap}
          monthDayInfoMap={s.monthDayInfoMap}
          businessHours={s.businessHours}
          startTime={s.startTime}
          onChangeStartTime={s.setStartTime}
          endTime={s.endTime}
          onChangeEndTime={s.setEndTime}
          maxCapacity={s.maxCapacity}
          onChangeMaxCapacity={s.setMaxCapacity}
          seatCount={s.seatCount}
          isSubmitting={s.isSubmitting}
          onSelectWeekdays={s.handleSelectWeekdays}
          onSelectMonToFri={s.handleSelectMonToFri}
          onSelectWeekends={s.handleSelectWeekends}
          onSelectUnscheduledDays={s.handleSelectUnscheduledDays}
          onSelectAllMonth={s.handleSelectAllMonth}
          onClearSelected={s.handleClearSelected}
          onDateCellClick={s.handleDateCellClick}
          onCreateSession={s.handleCreateSession}
        />

        <DailySessionsListPanel
          listDate={s.listDate}
          onChangeListDate={s.setListDate}
          sessions={s.sessions}
          isLoading={s.isLoading}
          allowUnlimited={s.allowUnlimited}
          onToggleUnlimited={s.handleToggleUnlimited}
          onDeleteSession={(id) => s.setDeleteSessionTargetId(id)}
          onDeleteAllForDate={() => {
            if (s.sessions.length > 0) s.setShowDeleteAllConfirm(true);
          }}
        />
      </div>

      <PricePeriodsPanel
        onToast={s.showToast}
        onPeriodsChanged={() => {
          s.fetchDailySetting(s.listDate);
          s.fetchMonthSessions(s.currentMonth);
        }}
      />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-8 mt-8">
        <DailyPricingCards
          listDate={s.listDate}
          globalWeekdayHourly={s.globalWeekdayHourly}
          globalWeekdayUnlimited={s.globalWeekdayUnlimited}
          globalWeekendHourly={s.globalWeekendHourly}
          globalWeekendUnlimited={s.globalWeekendUnlimited}
          globalSelfWeekdayHourly={s.globalSelfWeekdayHourly}
          globalSelfWeekdayUnlimited={s.globalSelfWeekdayUnlimited}
          globalSelfWeekendHourly={s.globalSelfWeekendHourly}
          globalSelfWeekendUnlimited={s.globalSelfWeekendUnlimited}
          selectedDayType={s.selectedDayType}
          selectedPriceType={s.selectedPriceType}
          isSelfService={s.isSelfService}
          allowUnlimited={s.allowUnlimited}
          resolvedDayPriceType={s.resolvedDayPriceType}
          activePricePeriod={s.activePricePeriod}
          dailyHourly={s.dailyHourly}
          onChangeDailyHourly={s.setDailyHourly}
          dailyUnlimited={s.dailyUnlimited}
          onChangeDailyUnlimited={s.setDailyUnlimited}
          onSubmitDailyPrice={s.handleUpdateDailyPrice}
        />

        <BatchOverridePanel
          batchMode={s.batchMode}
          onChangeBatchMode={s.setBatchMode}
          selectedDates={s.selectedDates}
          monthSessionsMap={s.monthSessionsMap}
          batchStartDate={s.batchStartDate}
          onChangeBatchStartDate={s.setBatchStartDate}
          batchEndDate={s.batchEndDate}
          onChangeBatchEndDate={s.setBatchEndDate}
          batchHourly={s.batchHourly}
          onChangeBatchHourly={s.setBatchHourly}
          batchClearHourly={s.batchClearHourly}
          onChangeBatchClearHourly={s.setBatchClearHourly}
          batchUnlimited={s.batchUnlimited}
          onChangeBatchUnlimited={s.setBatchUnlimited}
          batchClearUnlimited={s.batchClearUnlimited}
          onChangeBatchClearUnlimited={s.setBatchClearUnlimited}
          batchAllowUnlimited={s.batchAllowUnlimited}
          onChangeBatchAllowUnlimited={s.setBatchAllowUnlimited}
          batchDayType={s.batchDayType}
          onChangeBatchDayType={s.setBatchDayType}
          batchPriceType={s.batchPriceType}
          onChangeBatchPriceType={s.setBatchPriceType}
          batchClosedNote={s.batchClosedNote}
          onChangeBatchClosedNote={s.setBatchClosedNote}
          batchSelfAllowHourly={s.batchSelfAllowHourly}
          onChangeBatchSelfAllowHourly={s.setBatchSelfAllowHourly}
          batchSelfAllowEquipment={s.batchSelfAllowEquipment}
          onChangeBatchSelfAllowEquipment={s.setBatchSelfAllowEquipment}
          batchIronMode={s.batchIronMode}
          onChangeBatchIronMode={s.setBatchIronMode}
          batchIronDate={s.batchIronDate}
          onChangeBatchIronDate={s.setBatchIronDate}
          batchIronTime={s.batchIronTime}
          onChangeBatchIronTime={s.setBatchIronTime}
          anySelfEquipmentEnabled={s.anySelfEquipmentEnabled}
          isBatching={s.isBatching}
          onSubmitBatch={s.handleBatchUpdatePrices}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-8 mt-8">
        <DailyDayTypePanel
          listDate={s.listDate}
          selectedDayType={s.selectedDayType}
          onChangeSelectedDayType={s.setSelectedDayType}
          selectedPriceType={s.selectedPriceType}
          onChangeSelectedPriceType={s.setSelectedPriceType}
          closedNote={s.closedNote}
          onChangeClosedNote={s.setClosedNote}
          onChangeIsSelfService={s.setIsSelfService}
          selfAllowHourly={s.selfAllowHourly}
          onChangeSelfAllowHourly={s.setSelfAllowHourly}
          selfAllowEquipment={s.selfAllowEquipment}
          onChangeSelfAllowEquipment={s.setSelfAllowEquipment}
          anySelfEquipmentEnabled={s.anySelfEquipmentEnabled}
          ironMode={s.ironMode}
          onChangeIronMode={s.setIronMode}
          ironDate={s.ironDate}
          onChangeIronDate={s.setIronDate}
          ironTime={s.ironTime}
          onChangeIronTime={s.setIronTime}
          savingDailySelf={s.savingDailySelf}
          dailySelfError={s.dailySelfError}
          onClearDailySelfError={() => s.setDailySelfError('')}
          isLoading={s.isLoading}
          monthSessionsMap={s.monthSessionsMap}
          sessions={s.sessions}
          kioskSettings={s.kioskSettings}
          onSubmitDailyDayType={(e) => {
            e.preventDefault();
            void s.saveDailyDayTypeAndSelf(false);
          }}
          closureImpact={s.closure.closureImpact}
          closureLoading={s.closure.closureLoading}
          closureResult={s.closure.closureResult}
          selectedClosureRefs={s.closure.selectedClosureRefs}
          onChangeSelectedClosureRefs={s.closure.setSelectedClosureRefs}
          onOpenClosureCancelModal={() => s.closure.setShowClosureCancelModal(true)}
          onDownloadClosureCsv={s.closure.handleDownloadClosureCsv}
          onOpenClosureCheckout={s.closure.setClosureCheckoutRef}
          onSendSingleClosureNotice={s.closure.handleSingleClosureNotice}
        />

        <SharedKioskSettingsCard kioskSettings={s.kioskSettings} canSettings={canSettings} />
      </div>

      <SessionsSettingsShortcutBanner />

      <ClosureImpactModal
        listDate={s.listDate}
        closedNote={s.closedNote}
        deleteSessionTargetId={s.deleteSessionTargetId}
        onCloseDeleteSession={() => s.setDeleteSessionTargetId(null)}
        onConfirmDeleteSession={s.handleConfirmDeleteSession}
        showDeleteAllConfirm={s.showDeleteAllConfirm}
        onCloseDeleteAll={() => s.setShowDeleteAllConfirm(false)}
        onConfirmDeleteAll={s.handleConfirmDeleteAllForDate}
        affectConfirmState={s.affectConfirmState}
        onCloseAffectConfirm={() => s.setAffectConfirmState(null)}
        onConfirmAffect={async () => {
          const state = s.affectConfirmState;
          s.setAffectConfirmState(null);
          if (!state) return;
          if (state.mode === 'single') await s.saveDailyDayTypeAndSelf(true);
          else if (state.mode === 'batch' && state.payload) await s.executeBatchSubmit(state.payload, true);
        }}
        batchConfirmState={s.batchConfirmState}
        onCloseBatchConfirm={() => s.setBatchConfirmState(null)}
        onConfirmBatchSubmit={async () => {
          if (!s.batchConfirmState) return;
          const { payload } = s.batchConfirmState;
          s.setBatchConfirmState(null);
          await s.executeBatchSubmit(payload, false);
        }}
        showClosureCancelModal={s.closure.showClosureCancelModal}
        selectedClosureRefs={s.closure.selectedClosureRefs}
        closureNotifyLine={s.closure.closureNotifyLine}
        onChangeClosureNotifyLine={s.closure.setClosureNotifyLine}
        closureAnnouncement={s.closure.closureAnnouncement}
        onChangeClosureAnnouncement={s.closure.setClosureAnnouncement}
        closureImpact={s.closure.closureImpact}
        closureCancelling={s.closure.closureCancelling}
        onCloseClosureCancelModal={() => s.closure.setShowClosureCancelModal(false)}
        onConfirmBatchClosureCancel={s.closure.handleBatchClosureCancel}
        closureCheckoutRef={s.closure.closureCheckoutRef}
        onCloseClosureCheckout={() => {
          s.closure.setClosureCheckoutRef(null);
          s.closure.fetchClosureImpact(s.listDate);
        }}
        onClosurePaymentSuccess={() => {
          s.closure.fetchClosureImpact(s.listDate);
        }}
      />
    </div>
  );
}
