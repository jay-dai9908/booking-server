import React from 'react';
import { AlertTriangle, Check } from 'lucide-react';
import AdminLoginGuardCard from '../../components/admin/AdminLoginGuardCard';
import { useAdminPermissions } from '../../hooks/admin/useAdminPermissions';
import { SETTINGS_ANCHOR_ITEMS } from '../../components/admin/settings/settingsTypes';
import { useSettingsState } from '../../components/admin/settings/useSettingsState';
import { SecurityLockdownSection } from '../../components/admin/settings/SecurityLockdownSection';
import { StoreDisplaySection } from '../../components/admin/settings/StoreDisplaySection';
import { StoreInfoAndNotesSection } from '../../components/admin/settings/StoreInfoAndNotesSection';
import { PricingAndEquipmentSection } from '../../components/admin/settings/PricingAndEquipmentSection';
import { HoursAndLineSection } from '../../components/admin/settings/HoursAndLineSection';
import { CheckoutTimerSection } from '../../components/admin/settings/CheckoutTimerSection';
import { PrinterPairingSection } from '../../components/admin/settings/PrinterPairingSection';

export default function SettingsPage() {
  const { can } = useAdminPermissions();
  const canSettings = can('settings');
  const canSessions = can('sessions') || canSettings;
  const canEquipment = can('equipment') || canSettings;

  const s = useSettingsState();

  const scrollToSection = (sectionId) => {
    const el = document.getElementById(sectionId);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (s.loading) {
    return (
      <div className="p-8 flex items-center justify-center min-h-[60vh]">
        <div className="w-8 h-8 border-4 border-[#E8DEC8] border-t-[#8B5B43] rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6 animate-fade-in">
      {s.toastMsg && (
        <div
          data-testid="settings-toast"
          className={`fixed top-6 right-6 z-50 text-white px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2 text-sm font-bold ${
            s.toastType === 'error' ? 'bg-red-600' : 'bg-emerald-700'
          }`}
        >
          {s.toastType === 'error' ? <AlertTriangle className="w-4 h-4" /> : <Check className="w-4 h-4" />}
          <span>{s.toastMsg}</span>
        </div>
      )}

      <div
        data-testid="settings-anchor-nav"
        className="sticky top-0 z-20 bg-[#FAF7F2]/95 backdrop-blur border border-[#E8DEC8] rounded-2xl px-3.5 py-2.5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-2.5"
      >
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 lg:pb-0 flex-wrap">
          {SETTINGS_ANCHOR_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => scrollToSection(item.id)}
              className="px-2.5 py-1 rounded-lg text-xs font-bold text-[#6D5D52] bg-white border border-[#E8DEC8] hover:border-[#8B5B43] hover:text-[#3E332B] transition whitespace-nowrap shrink-0"
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-end gap-2.5 shrink-0">
          {s.dirtyCount > 0 && (
            <span
              data-testid="settings-dirty-badge"
              className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200 whitespace-nowrap"
            >
              尚有 {s.dirtyCount} 項未儲存
            </span>
          )}
          <button
            type="button"
            onClick={() => s.handleSaveAll()}
            disabled={s.saving}
            className="inline-flex items-center justify-center gap-2 bg-[#8B5B43] hover:bg-[#724a35] text-white px-5 py-2 rounded-xl font-bold text-xs sm:text-sm shadow-sm transition-all disabled:opacity-50 shrink-0"
          >
            {s.saving ? '儲存設定中...' : '儲存全部系統設定'}
          </button>
        </div>
      </div>

      {!canSettings && (
        <div
          data-testid="settings-readonly-banner"
          className="px-4 py-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm font-bold flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>目前僅有營業時段或智能板權限：系統全域設定欄位為唯讀（僅可修改對應分組）</span>
        </div>
      )}

      <AdminLoginGuardCard />

      <SecurityLockdownSection
        canSettings={canSettings}
        saving={s.saving}
        requireLineLoginEveryTime={s.requireLineLoginEveryTime}
        onChangeRequireLineLoginEveryTime={s.setRequireLineLoginEveryTime}
        enablePreviewPage={s.enablePreviewPage}
        onChangeEnablePreviewPage={s.setEnablePreviewPage}
        previewDisabledText={s.previewDisabledText}
        onChangePreviewDisabledText={s.setPreviewDisabledText}
        onQuickToggle={s.handleQuickToggle}
        onSaveAll={() => s.handleSaveAll()}
      />

      <StoreDisplaySection
        canSettings={canSettings}
        canSessions={canSessions}
        saving={s.saving}
        showAnnouncement={s.showAnnouncement}
        onChangeShowAnnouncement={s.setShowAnnouncement}
        announcementText={s.announcementText}
        onChangeAnnouncementText={s.setAnnouncementText}
        showPriceCards={s.showPriceCards}
        onChangeShowPriceCards={s.setShowPriceCards}
        priceNoticeText={s.priceNoticeText}
        onChangePriceNoticeText={s.setPriceNoticeText}
        showLineButton={s.showLineButton}
        onChangeShowLineButton={s.setShowLineButton}
        lineButtonUrl={s.lineButtonUrl}
        onChangeLineButtonUrl={s.setLineButtonUrl}
        guestLineHintText={s.guestLineHintText}
        onChangeGuestLineHintText={s.setGuestLineHintText}
        showShopButton={s.showShopButton}
        onChangeShowShopButton={s.setShowShopButton}
        onQuickToggle={s.handleQuickToggle}
        onSaveAll={() => s.handleSaveAll()}
      />

      <StoreInfoAndNotesSection
        canSettings={canSettings}
        saving={s.saving}
        fieldErrors={s.fieldErrors}
        storePhone={s.storePhone}
        onChangeStorePhone={s.setStorePhone}
        storeHoursText={s.storeHoursText}
        onChangeStoreHoursText={s.setStoreHoursText}
        storeAddress={s.storeAddress}
        onChangeStoreAddress={s.setStoreAddress}
        storeMapUrl={s.storeMapUrl}
        onChangeStoreMapUrl={s.setStoreMapUrl}
        cancelPolicyText={s.cancelPolicyText}
        onChangeCancelPolicyText={s.setCancelPolicyText}
        privacyNoticeText={s.privacyNoticeText}
        onChangePrivacyNoticeText={s.setPrivacyNoticeText}
        bookingNoteChips={s.bookingNoteChips}
        onChangeBookingNoteChips={s.setBookingNoteChips}
        onSaveAll={() => s.handleSaveAll()}
      />

      <PricingAndEquipmentSection
        canSessions={canSessions}
        canEquipment={canEquipment}
        saving={s.saving}
        fieldErrors={s.fieldErrors}
        weekdayHourly={s.weekdayHourly}
        onChangeWeekdayHourly={s.setWeekdayHourly}
        weekdayUnlimited={s.weekdayUnlimited}
        onChangeWeekdayUnlimited={s.setWeekdayUnlimited}
        weekendHourly={s.weekendHourly}
        onChangeWeekendHourly={s.setWeekendHourly}
        weekendUnlimited={s.weekendUnlimited}
        onChangeWeekendUnlimited={s.setWeekendUnlimited}
        selfWeekdayHourly={s.selfWeekdayHourly}
        onChangeSelfWeekdayHourly={s.setSelfWeekdayHourly}
        selfWeekdayUnlimited={s.selfWeekdayUnlimited}
        onChangeSelfWeekdayUnlimited={s.setSelfWeekdayUnlimited}
        selfWeekendHourly={s.selfWeekendHourly}
        onChangeSelfWeekendHourly={s.setSelfWeekendHourly}
        selfWeekendUnlimited={s.selfWeekendUnlimited}
        onChangeSelfWeekendUnlimited={s.setSelfWeekendUnlimited}
        allowEquipmentExceedPax={s.allowEquipmentExceedPax}
        showEquipmentLiveStock={s.showEquipmentLiveStock}
        equipmentDiscountEnabled={s.equipmentDiscountEnabled}
        equipmentDiscountBuyHours={s.equipmentDiscountBuyHours}
        equipmentDiscountFreeHours={s.equipmentDiscountFreeHours}
        equipmentDiscount2Enabled={s.equipmentDiscount2Enabled}
        equipmentDiscount2BuyHours={s.equipmentDiscount2BuyHours}
        equipmentDiscount2FreeHours={s.equipmentDiscount2FreeHours}
        equipmentDiscountStackable={s.equipmentDiscountStackable}
        onSaveAll={() => s.handleSaveAll()}
      />

      <HoursAndLineSection
        canSettings={canSettings}
        saving={s.saving}
        defaultSessionCapacity={s.defaultSessionCapacity}
        onChangeDefaultSessionCapacity={s.setDefaultSessionCapacity}
        layoutSeatCount={s.layoutSeatCount}
        maxActiveBookingsPerUser={s.maxActiveBookingsPerUser}
        onChangeMaxActiveBookingsPerUser={s.setMaxActiveBookingsPerUser}
        maxPaxPerBooking={s.maxPaxPerBooking}
        onChangeMaxPaxPerBooking={s.setMaxPaxPerBooking}
        businessHours={s.businessHours}
        onChangeBusinessHours={s.setBusinessHours}
        hasLineMessagingToken={s.hasLineMessagingToken}
        lineAutoNotifyBooking={s.lineAutoNotifyBooking}
        lineAutoNotifyCancel={s.lineAutoNotifyCancel}
        onSaveAll={() => s.handleSaveAll()}
      />

      <CheckoutTimerSection
        canSettings={canSettings}
        saving={s.saving}
        fieldErrors={s.fieldErrors}
        billingGraceMinutes={s.billingGraceMinutes}
        onChangeBillingGraceMinutes={s.setBillingGraceMinutes}
        billingBlockMinutes={s.billingBlockMinutes}
        onChangeBillingBlockMinutes={s.setBillingBlockMinutes}
        boardSwapGraceMinutes={s.boardSwapGraceMinutes}
        onChangeBoardSwapGraceMinutes={s.setBoardSwapGraceMinutes}
        earlyLeaveMode={s.earlyLeaveMode}
        onChangeEarlyLeaveMode={s.setEarlyLeaveMode}
        defaultSplitMode={s.defaultSplitMode}
        onChangeDefaultSplitMode={s.setDefaultSplitMode}
        cashFloatAmount={s.cashFloatAmount}
        onChangeCashFloatAmount={s.setCashFloatAmount}
        paymentMethods={s.paymentMethods}
        onChangePaymentMethods={s.setPaymentMethods}
        savedMethodKeys={s.savedMethodKeys}
        newPaymentMethodLabel={s.newPaymentMethodLabel}
        onChangeNewPaymentMethodLabel={s.setNewPaymentMethodLabel}
        paymentMethodError={s.paymentMethodError}
        onChangePaymentMethodError={s.setPaymentMethodError}
        onAddPaymentMethod={s.handleAddPaymentMethod}
        onSaveAll={() => s.handleSaveAll()}
      />

      <PrinterPairingSection
        canSettings={canSettings}
        saving={s.saving}
        fieldErrors={s.fieldErrors}
        printEnabled={s.printEnabled}
        autoPrintReceipt={s.autoPrintReceipt}
        onChangeAutoPrintReceipt={s.setAutoPrintReceipt}
        autoPrintSummary={s.autoPrintSummary}
        onChangeAutoPrintSummary={s.setAutoPrintSummary}
        receiptFooterText={s.receiptFooterText}
        onChangeReceiptFooterText={s.setReceiptFooterText}
        printStations={s.printStations}
        confirmDisablePrint={s.confirmDisablePrint}
        setConfirmDisablePrint={s.setConfirmDisablePrint}
        unpairingStation={s.unpairingStation}
        setUnpairingStation={s.setUnpairingStation}
        renamingStation={s.renamingStation}
        setRenamingStation={s.setRenamingStation}
        renameInput={s.renameInput}
        setRenameInput={s.setRenameInput}
        onTogglePrintEnabled={s.handleTogglePrintEnabled}
        onConfirmDisablePrintWithCancel={s.handleConfirmDisablePrintWithCancel}
        onRenameStation={s.handleRenameStation}
        onSaveRename={s.handleSaveRename}
        onToggleStationAccepting={s.handleToggleStationAccepting}
        onTestStationPrint={s.handleTestStationPrint}
        onConfirmUnpairStation={s.handleConfirmUnpairStation}
        onSaveAll={() => s.handleSaveAll()}
      />
    </div>
  );
}
