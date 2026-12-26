import React, { useState } from 'react';
import { addBillingPromo, collectBillingPayment, markBillingUnpaid, queuePrintJob, removeBillingPromo, waiveBillingPayment } from '../../../api/billing';
import { postDisplayCheckout } from '../../../utils/display/checkoutSync';
import Button from '../../customer/Button';
import SplitCollectView from './SplitCollectView';
import PaymentCompleteView from './PaymentCompleteView';
import SharedItemsSplitPanel from './SharedItemsSplitPanel';
import AddonItemsManageModal from './AddonItemsManageModal';
import QuickPromoModal from './QuickPromoModal';
import { buildOrderSummary, commandsToPreviewHtml } from '@shared/receipts.js';
import { getPersonHoursData as extractPersonHoursData } from '../../../utils/admin/hoursAdjuster';
import { useAdminPermissions, MONEY_WRITE, COUPON_WRITE } from '../../../hooks/admin/useAdminPermissions';
import { useCheckoutState } from './useCheckoutState';
import { CheckoutHeaderBar, CheckoutInfoBar } from './CheckoutHeaderBar';
import { CheckoutHoursControl } from './CheckoutHoursControl';
import { CheckoutPersonsSection } from './CheckoutPersonsSection';
import { CheckoutAddonsCard } from './CheckoutItemsSection';
import { CheckoutDiscountsCard, CheckoutManualDiscountCard, CheckoutSummarySection } from './CheckoutDiscountsSummary';
import { CheckoutFooterBar } from './CheckoutFooterBar';
import { CheckoutPassDrawer } from './CheckoutPassDrawer';
import { CheckoutPaymentModals } from './CheckoutPaymentModals';
import { applyIntHoursDelta, applyOvertimeChipValue, applyPresetAddonToDraft } from './checkoutDraftHelpers';
import { genBatchUuid, getCheckoutErrorMessage, getErrorResponseData, getErrorStatus } from './checkoutTypes';

export default function CheckoutWorkbench({ isOpen = false, onClose, bookingRef, onPaymentSuccess, onSyncError, initialRefundPayment = null }) {
  const { can } = useAdminPermissions();
  const canMoneyWrite = can(MONEY_WRITE);
  const canCouponWrite = can(COUPON_WRITE);
  const [adjustPersonNo, setAdjustPersonNo] = useState(null);
  const [mobileAdjustPersonNo, setMobileAdjustPersonNo] = useState(null);
  const [showMobileAddonDiscountSheet, setShowMobileAddonDiscountSheet] = useState(false);
  const [showOverrideModal, setShowOverrideModal] = useState(false);
  const [showPassCenter, setShowPassCenter] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [previewHtml, setPreviewHtml] = useState('');
  const [showCollectModal, setShowCollectModal] = useState(false);
  const [showSharedSplitPanel, setShowSharedSplitPanel] = useState(false);
  const [selectedSharedAddonKey, setSelectedSharedAddonKey] = useState(null);
  const [showAddonManager, setShowAddonManager] = useState(false);
  const [showQuickPromoModal, setShowQuickPromoModal] = useState(false);
  const [isPrintingSplit, setIsPrintingSplit] = useState(false);
  const [showWaiveModal, setShowWaiveModal] = useState(false);
  const [showMobileMoreMenu, setShowMobileMoreMenu] = useState(false);
  const [showMarkUnpaidModal, setShowMarkUnpaidModal] = useState(false);
  const [unpaidReason, setUnpaidReason] = useState('收錯訂單');
  const [unpaidLoading, setUnpaidLoading] = useState(false);
  const [unpaidError, setUnpaidError] = useState(null);
  const [addonTarget, setAddonTarget] = useState(1);
  const [customAddonName, setCustomAddonName] = useState('');
  const [customAddonPrice, setCustomAddonPrice] = useState(30);
  const [customAddonQty, setCustomAddonQty] = useState(1);
  const [addonQtyDrafts, setAddonQtyDrafts] = useState({});
  const [showCustomAddonInput, setShowCustomAddonInput] = useState(false);
  const [promoInput, setPromoInput] = useState('');
  const [promoError, setPromoError] = useState('');
  const [isValidatingPromo, setIsValidatingPromo] = useState(false);
  const [collectMethod, setCollectMethod] = useState('cash');
  const [collectCashReceived, setCollectCashReceived] = useState(0);
  const [collectAutoPrint, setCollectAutoPrint] = useState(true);
  const [collectNote, setCollectNote] = useState('');
  const [collectLoading, setCollectLoading] = useState(false);
  const [collectError, setCollectError] = useState(null);
  const [togetherMethodSelected, setTogetherMethodSelected] = useState(false);
  const [waiveReason, setWaiveReason] = useState('店家招待');
  const [waiveLoading, setWaiveLoading] = useState(false);
  const [waiveError, setWaiveError] = useState(null);

  const st = useCheckoutState({
    isOpen, bookingRef, onClose, onSyncError, initialRefundPayment,
    displayWatch: { showCollectModal, togetherMethodSelected, collectMethod, collectCashReceived }
  });
  if (!isOpen) return null;

  const booking = st.billData?.booking || {};
  const pricing = st.billData?.pricing;
  if (!st.loading && (!pricing || pricing.hourly == null)) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-sg-ink/50 backdrop-blur-sm">
        <div className="bg-white rounded-3xl p-6 max-w-md w-full text-center space-y-4 border border-sg-line shadow-xl">
          <p className="text-sm font-bold text-sg-danger">價格設定讀不到，暫時無法結帳，請重新整理</p>
          <Button variant="secondary" size="sm" onClick={onClose}>關閉</Button>
        </div>
      </div>
    );
  }

  const bill = st.clientBill || st.billData?.bill || {};
  const persons = bill.persons || [];
  const unpaidPersons = persons.filter((p) => !p.is_frozen);
  const statusInfo = st.billData?.status || {};
  const currentStatusCode = statusInfo.code || statusInfo.status || 'unpaid';
  const payments = st.billData?.payments || [];
  const getPersonHoursData = (p) => extractPersonHoursData(p, { booking, draftPersons: st.draftState?.persons || [] });

  const handleIntHoursChange = (personNo, delta) => {
    const personObj = persons.find((p) => p.person_no === personNo) || (st.billData?.persons || []).find((p) => p.person_no === personNo) || {};
    st.updateDraft((prev) => applyIntHoursDelta(prev, personNo, delta, getPersonHoursData(personObj)));
  };
  const handleOvertimeChipClick = (personNo, chipVal) => {
    const personObj = persons.find((p) => p.person_no === personNo) || (st.billData?.persons || []).find((p) => p.person_no === personNo) || {};
    st.updateDraft((prev) => applyOvertimeChipValue(prev, personNo, chipVal, getPersonHoursData(personObj).defaultIntHours));
  };
  const handleResetToAuto = (personNo) => {
    st.updateDraft((prev) => {
      const pList = [...(prev.persons || [])];
      const idx = pList.findIndex((p) => p.person_no === personNo);
      if (idx < 0) return prev;
      const curr = { ...pList[idx] };
      delete curr.hours_override; delete curr.int_hours; delete curr.overtime_chip;
      pList[idx] = curr;
      return { ...prev, persons: pList };
    });
  };
  const handleToggleMode = (personNo) => {
    st.updateDraft((prev) => {
      const pList = [...(prev.persons || [])];
      const idx = pList.findIndex((p) => p.person_no === personNo);
      const curr = idx >= 0 ? pList[idx] : { person_no: personNo };
      const updated = { ...curr, mode: curr.mode === 'unlimited' ? 'hourly' : 'unlimited' };
      if (idx >= 0) pList[idx] = updated; else pList.push(updated);
      return { ...prev, persons: pList };
    });
  };

  const preFlushBeforeAction = async () => {
    if (st.draftConflictModal || st.draftConflictRef.current) return false;
    if (st.pendingDraftRef.current || st.isSavingRef.current || st.syncStatus === 'unsynced') await st.flushDraft();
    return !(st.draftConflictRef.current || st.draftConflictModal || !st.isMountedRef.current);
  };
  const handleOpenCollect = async () => {
    if (!(await preFlushBeforeAction())) return;
    setTogetherMethodSelected(false); setCollectCashReceived(0); setShowCollectModal(true);
  };
  const handleOpenSplitCollect = async () => {
    if (await preFlushBeforeAction()) st.setShowSplitCollect(true);
  };

  const getPresetTargetQty = (presetName) => {
    if (addonTarget === 'order') return (st.draftState?.order_addons || []).filter((a) => a.name === presetName).reduce((s, a) => s + (Number(a.qty) || 0), 0);
    const pDraft = (st.draftState?.persons || []).find((p) => p.person_no === Number(addonTarget));
    return (pDraft?.addons || []).filter((a) => a.name === presetName).reduce((s, a) => s + (Number(a.qty) || 0), 0);
  };
  const handleAddPreset = (preset, addQty = 1) => {
    const delta = Math.max(1, Math.min(99, parseInt(addQty, 10) || 1));
    const hasAnyPaid = (st.billData?.payments || []).some((p) => p.status === 'valid' && (p.kind === 'charge' || p.kind === 'waive' || p.kind === 'pass')) ||
      (st.billData?.status?.covered > 0) || (st.billData?.status?.code === 'partial') || (st.billData?.bill?.persons || []).some((p) => p.is_paid || p.is_frozen || p.paid);
    st.updateDraft((prev) => applyPresetAddonToDraft(prev, addonTarget, preset, delta, hasAnyPaid));
  };
  const handleAddCustomAddon = () => {
    if (!customAddonName.trim()) return;
    handleAddPreset({ name: customAddonName.trim(), price: Number(customAddonPrice) || 0 }, Math.max(1, Math.min(99, parseInt(customAddonQty, 10) || 1)));
    setCustomAddonName(''); setCustomAddonQty(1); setShowCustomAddonInput(false);
  };
  const handleRemoveAddon = (isOrder, pNo, addonKey) => {
    if (isOrder) st.updateDraft((prev) => ({ ...prev, order_addons: (prev.order_addons || []).filter((a) => a.key !== addonKey) }));
    else st.updateDraft((prev) => ({
      ...prev,
      persons: (prev.persons || []).map((p) => (p.person_no === pNo ? { ...p, addons: (p.addons || []).filter((a) => a.key !== addonKey) } : p))
    }));
  };
  const handleUpdateAddonQty = (isOrder, pNo, addonKey, nextQty) => {
    const parsed = parseInt(nextQty, 10);
    if (Number.isNaN(parsed)) return;
    if (parsed <= 0) {
      setAddonQtyDrafts((prev) => { if (!(addonKey in prev)) return prev; const c = { ...prev }; delete c[addonKey]; return c; });
      handleRemoveAddon(isOrder, pNo, addonKey);
      return;
    }
    const clamped = Math.min(99, parsed);
    if (isOrder) st.updateDraft((prev) => ({ ...prev, order_addons: (prev.order_addons || []).map((a) => (a.key === addonKey ? { ...a, qty: clamped } : a)) }));
    else st.updateDraft((prev) => ({
      ...prev,
      persons: (prev.persons || []).map((p) => (p.person_no === pNo ? { ...p, addons: (p.addons || []).map((a) => (a.key === addonKey ? { ...a, qty: clamped } : a)) } : p))
    }));
  };

  const applyPromoResponse = (resData) => {
    if (!resData?.draft) return;
    st.currentRevRef.current = resData.rev ?? resData.draft.rev;
    st.lastSyncedDraftRef.current = JSON.parse(JSON.stringify(resData.draft));
    st.setBillData((prev) => ({ ...prev, bill: resData.bill || prev?.bill, billInput: resData.billInput || prev?.billInput, draft: resData.draft }));
    st.setDraftState(resData.draft);
  };
  const handleValidatePromo = async (codeToValidate) => {
    const code = (codeToValidate || promoInput).trim().toUpperCase();
    if (!code) return;
    try {
      setIsValidatingPromo(true); setPromoError(''); await st.flushDraft();
      applyPromoResponse(await addBillingPromo(bookingRef, { code, base_rev: st.currentRevRef.current ?? st.billData?.draft?.rev }));
      setPromoInput('');
    } catch (err) {
      if (getErrorStatus(err) === 409 && getErrorResponseData(err).code === 'REV_CONFLICT') await st.loadBill();
      setPromoError(getCheckoutErrorMessage(err, '折扣碼套用失敗'));
    } finally { setIsValidatingPromo(false); }
  };
  const handleRemovePromo = async (codeToRemove) => {
    const code = (codeToRemove || '').trim().toUpperCase();
    if (!code) return;
    try {
      setIsValidatingPromo(true); setPromoError(''); await st.flushDraft();
      applyPromoResponse(await removeBillingPromo(bookingRef, code, st.currentRevRef.current ?? st.billData?.draft?.rev));
    } catch (err) {
      if (getErrorStatus(err) === 409 && getErrorResponseData(err).code === 'REV_CONFLICT') await st.loadBill();
      setPromoError(getCheckoutErrorMessage(err, '移除折扣碼失敗'));
    } finally { setIsValidatingPromo(false); }
  };

  const handleManualDiscountChange = (amount, reason) => {
    st.updateDraft((prev) => ({ ...prev, manual_discount: amount > 0 ? { amount, reason: reason || '熟客優惠', split_mode: prev.split_mode || 'proportional' } : null }));
  };
  const handleApplyOverride = () => {
    st.updateDraft((prev) => ({ ...prev, total_override: st.overrideAmount > 0 ? { amount: st.overrideAmount, reason: st.overrideReason || '熟客優惠' } : null }));
    setShowOverrideModal(false);
  };

  const handleCollectFullOrder = async () => {
    if (unpaidPersons.length === 0) return;
    const unpaidNos = unpaidPersons.map((p) => p.person_no);
    const expectedAmount = unpaidPersons.reduce((s, p) => s + (p.total || 0), 0);
    if (collectMethod === 'cash' && collectCashReceived > 0 && collectCashReceived < expectedAmount) { setCollectError('收到的現金不夠'); return; }
    try {
      setCollectLoading(true); setCollectError(null);
      const resData = await collectBillingPayment(bookingRef, {
        client_batch_id: genBatchUuid('b'), person_nos: unpaidNos, expected_amount: expectedAmount, method: collectMethod,
        cash_received: collectMethod === 'cash' ? (collectCashReceived || expectedAmount) : null, pass_tenders: [], note: collectNote, print: collectAutoPrint
      });
      if (resData?.status || resData?.bill) st.setBillData((prev) => ({ ...prev, status: resData.status || prev?.status, bill: resData.bill || prev?.bill }));
      st.displayPaidBookingRef.current = bookingRef;
      if (st.displaySyncEnabled) postDisplayCheckout({ booking_ref: bookingRef, phase: 'paid', person_nos: unpaidNos, method: collectMethod, cash_received: collectMethod === 'cash' ? (collectCashReceived || expectedAmount) : null });
      st.setSuccessPaymentData(resData); setShowCollectModal(false);
      if (onPaymentSuccess) onPaymentSuccess({ ...resData, booking_ref: bookingRef });
    } catch (err) {
      console.error(err);
      if (getErrorStatus(err) === 409) { setCollectError('金額剛剛有變動，請確認後再收款'); st.loadBill(); }
      else setCollectError(getCheckoutErrorMessage(err, '收款失敗'));
    } finally { setCollectLoading(false); }
  };

  const handleWaiveOrder = async () => {
    try {
      setWaiveLoading(true); setWaiveError(null);
      const resData = await waiveBillingPayment(bookingRef, { person_nos: unpaidPersons.map((p) => p.person_no), reason: waiveReason });
      setShowWaiveModal(false);
      const fresh = await st.loadBill();
      if (onPaymentSuccess) onPaymentSuccess({ ...(resData || fresh || {}), booking_ref: bookingRef });
    } catch (err) { setWaiveError(getCheckoutErrorMessage(err, '免收失敗')); }
    finally { setWaiveLoading(false); }
  };

  const handleMarkUnpaid = async () => {
    if (!unpaidReason || !unpaidReason.trim()) { setUnpaidError('請填寫原因'); return; }
    try {
      setUnpaidLoading(true); setUnpaidError(null);
      const resData = await markBillingUnpaid(bookingRef, { reason: unpaidReason.trim() });
      setShowMarkUnpaidModal(false);
      st.setBillData((prev) => ({ ...prev, status: resData?.status || { code: 'unpaid', label: '未結帳' }, bill: resData?.bill || prev?.bill }));
      st.showToast('已標記未結帳'); window.dispatchEvent(new CustomEvent('admin-data-updated')); await st.loadBill();
      if (onPaymentSuccess) onPaymentSuccess({ booking_ref: bookingRef, status: { code: 'unpaid', label: '未結帳' } });
    } catch (err) { console.error('[handleMarkUnpaid] Error:', err); setUnpaidError(getCheckoutErrorMessage(err, '標記未結帳失敗')); }
    finally { setUnpaidLoading(false); }
  };

  const handleOpenPreview = () => {
    try {
      setPreviewHtml(commandsToPreviewHtml(buildOrderSummary({ booking_ref: booking.booking_ref, name: booking.customer_name, pax: booking.pax, start_at: booking.start_at, end_at: booking.end_at, table_label: booking.table_label }, payments, { refDisplay: booking.ref_display || bookingRef })));
      setShowPreviewModal(true);
    } catch (err) { console.error('Preview build failed:', err); }
  };
  const handlePrintSplitSlips = async () => {
    const allPersons = st.billData?.bill?.persons || [];
    if (allPersons.length === 0) { st.setToastMsg('無任何顧客資料可列印分單'); return; }
    try {
      setIsPrintingSplit(true);
      for (const p of allPersons) await queuePrintJob({ type: 'person_slip', booking_ref: bookingRef, person_no: p.person_no });
      st.setToastMsg(`已送出 ${allPersons.length} 張分單至列印佇列`);
    } catch (err) { console.error('[handlePrintSplitSlips] Error:', err); st.setToastMsg('列印分單失敗'); }
    finally { setIsPrintingSplit(false); }
  };

  const manualDiscountAmount = st.draftState?.manual_discount?.amount ? Number(st.draftState.manual_discount.amount) : 0;
  const totalDiscountAmount = manualDiscountAmount + persons.reduce((s, p) => s + (p.promos?.reduce((ps, pr) => ps + Math.abs(pr.amount || 0), 0) || 0), 0);
  const netDue = unpaidPersons.reduce((s, p) => s + (p.total || 0), 0);

  const renderAddonsCard = () => (
    <CheckoutAddonsCard
      persons={persons} billData={st.billData} draftState={st.draftState} addonTarget={addonTarget} onChangeAddonTarget={setAddonTarget}
      showCustomAddonInput={showCustomAddonInput} onToggleCustomAddonInput={() => setShowCustomAddonInput(!showCustomAddonInput)}
      customAddonName={customAddonName} onChangeCustomAddonName={setCustomAddonName} customAddonPrice={customAddonPrice}
      onChangeCustomAddonPrice={setCustomAddonPrice} customAddonQty={customAddonQty} onChangeCustomAddonQty={setCustomAddonQty}
      addonQtyDrafts={addonQtyDrafts} onChangeAddonQtyDrafts={setAddonQtyDrafts} getPresetTargetQty={getPresetTargetQty}
      onAddPreset={handleAddPreset} onAddCustomAddon={handleAddCustomAddon} onUpdateAddonQty={handleUpdateAddonQty}
      onRemoveAddon={handleRemoveAddon} onOpenAddonManager={() => setShowAddonManager(true)}
      onOpenSharedSplitPanel={(addonKey) => { setSelectedSharedAddonKey(addonKey); setShowSharedSplitPanel(true); }}
    />
  );

  const renderDiscountsCards = () => (
    <>
      <CheckoutDiscountsCard
        canCouponWrite={canCouponWrite} billData={st.billData} draftState={st.draftState} promoInput={promoInput} promoError={promoError}
        isValidatingPromo={isValidatingPromo} onChangePromoInput={setPromoInput} onValidatePromo={handleValidatePromo}
        onRemovePromo={handleRemovePromo} onOpenQuickPromoModal={() => setShowQuickPromoModal(true)}
      />
      <CheckoutManualDiscountCard
        draftState={st.draftState} onChangeSplitMode={(mode) => st.updateDraft({ split_mode: mode })}
        onManualDiscountChange={handleManualDiscountChange}
      />
    </>
  );

  const renderAddonsAndDiscounts = () => (
    <>
      {renderAddonsCard()}
      {renderDiscountsCards()}
    </>
  );

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-2 sm:p-4 bg-sg-ink/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-5xl max-h-[96vh] flex flex-col overflow-hidden border border-sg-line">
        <CheckoutHeaderBar
          booking={booking} bookingRef={bookingRef} personsCount={persons.length} currentStatusCode={currentStatusCode}
          currentStatusLabel={statusInfo.label} statusInfo={statusInfo} displaySyncEnabled={st.displaySyncEnabled}
          onToggleDisplaySync={st.handleToggleDisplaySync} syncStatus={st.syncStatus} onFlushDraft={st.flushDraft}
          onOpenPassCenter={() => setShowPassCenter(true)} onClose={st.handleClose} draftConflictMsg={st.draftConflictMsg}
        />
        {st.loading ? (
          <div className="p-12 text-center text-sg-muted text-[14px]">載入結帳工作台中...</div>
        ) : st.loadError ? (
          <div className="p-12 text-center space-y-4">
            <div className="text-sg-danger font-bold text-[14px]">{st.loadError}</div>
            <Button variant="secondary" size="sm" onClick={st.loadBill}>重試</Button>
          </div>
        ) : st.successPaymentData ? (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <PaymentCompleteView
              data={st.successPaymentData} bookingRef={bookingRef} booking={st.billData?.booking}
              onNextPerson={() => { st.setSuccessPaymentData(null); st.setShowSplitCollect(true); }}
              onDone={() => {
                const fin = st.successPaymentData; st.setSuccessPaymentData(null);
                const sCode = fin?.status?.code || fin?.status?.status || 'paid';
                const sLabel = fin?.status?.label || (sCode === 'paid' ? '已結清' : '部分已付');
                if (onPaymentSuccess) onPaymentSuccess({ ...fin, booking_ref: bookingRef, status: { code: sCode, label: sLabel } });
                onClose();
              }}
            />
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
            <CheckoutInfoBar booking={booking} pricing={pricing} />
            <CheckoutPersonsSection
              persons={persons} billData={st.billData} draftState={st.draftState} pricing={pricing} syncStatus={st.syncStatus}
              adjustPersonNo={adjustPersonNo} totalDiscountAmount={totalDiscountAmount} getPersonHoursData={getPersonHoursData}
              onFlushDraft={st.flushDraft} onSelectMobileAdjust={setMobileAdjustPersonNo} onSelectDesktopAdjust={setAdjustPersonNo}
              onOpenMobileAddonDiscountSheet={() => setShowMobileAddonDiscountSheet(true)} onSettleBoard={st.setSettleBoardTarget}
              onOpenSupplementForPerson={(p) => { st.setSupplementPerson(p); st.setShowSplitCollect(true); }}
              onIntHoursChange={handleIntHoursChange} onOvertimeChipClick={handleOvertimeChipClick}
              onResetToAuto={handleResetToAuto} onToggleMode={handleToggleMode} onUpdateDraft={st.updateDraft}
            />
            <div className="hidden md:block space-y-6">
              {renderAddonsCard()}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {renderDiscountsCards()}
              </div>
            </div>
            <CheckoutSummarySection
              bill={bill} persons={persons} draftState={st.draftState} netDue={netDue}
              onOpenOverrideModal={() => setShowOverrideModal(true)} onChangeNote={(note) => st.updateDraft({ note })}
            />
          </div>
        )}
        {!st.successPaymentData && (
          <CheckoutFooterBar
            unpaidCount={unpaidPersons.length} netDue={netDue} hasConflict={Boolean(st.draftConflictModal)} canMoneyWrite={canMoneyWrite}
            isPrintingSplit={isPrintingSplit} showMobileMoreMenu={showMobileMoreMenu}
            onToggleMoreMenu={() => setShowMobileMoreMenu((p) => !p)} onCloseMoreMenu={() => setShowMobileMoreMenu(false)}
            onOpenCollect={handleOpenCollect} onOpenSplitCollect={handleOpenSplitCollect} onOpenPreview={handleOpenPreview}
            onPrintSplitSlips={handlePrintSplitSlips} onOpenWaiveModal={() => setShowWaiveModal(true)}
            onOpenOverrideModal={() => setShowOverrideModal(true)} onOpenPassCenter={() => setShowPassCenter(true)}
            onOpenMarkUnpaidModal={() => { setUnpaidReason('收錯訂單'); setUnpaidError(null); setShowMarkUnpaidModal(true); }}
          />
        )}
      </div>

      <CheckoutPaymentModals
        bookingRef={bookingRef} booking={booking} persons={persons} unpaidPersons={unpaidPersons} draftState={st.draftState} netDue={netDue}
        mobileAdjustPersonNo={mobileAdjustPersonNo} onCloseMobileAdjust={() => setMobileAdjustPersonNo(null)}
        getPersonHoursData={getPersonHoursData}
        renderHoursControl={(targetP) => (
          <CheckoutHoursControl
            person={targetP} draftState={st.draftState} pricing={pricing} getPersonHoursData={getPersonHoursData}
            onIntHoursChange={handleIntHoursChange} onOvertimeChipClick={handleOvertimeChipClick} onResetToAuto={handleResetToAuto}
          />
        )}
        onToggleMode={handleToggleMode} showMobileAddonDiscountSheet={showMobileAddonDiscountSheet}
        onCloseMobileAddonDiscountSheet={() => setShowMobileAddonDiscountSheet(false)} renderMobileAddonDiscountBody={renderAddonsAndDiscounts}
        showOverrideModal={showOverrideModal} onCloseOverrideModal={() => setShowOverrideModal(false)}
        overrideAmount={st.overrideAmount} onChangeOverrideAmount={st.setOverrideAmount}
        overrideReason={st.overrideReason} onChangeOverrideReason={st.setOverrideReason}
        onApplyOverride={handleApplyOverride}
        onClearOverride={() => { st.updateDraft((prev) => ({ ...prev, total_override: null })); setShowOverrideModal(false); }}
        showPreviewModal={showPreviewModal} onClosePreviewModal={() => setShowPreviewModal(false)} previewHtml={previewHtml}
        showCollectModal={showCollectModal} onCloseCollectModal={() => setShowCollectModal(false)}
        collectMethod={collectMethod} onSelectCollectMethod={(m) => { setCollectMethod(m); setTogetherMethodSelected(true); }}
        collectCashReceived={collectCashReceived} onChangeCollectCashReceived={(val) => { setCollectCashReceived(val); setTogetherMethodSelected(true); }}
        collectAutoPrint={collectAutoPrint} onChangeCollectAutoPrint={setCollectAutoPrint} collectNote={collectNote}
        onChangeCollectNote={setCollectNote} collectLoading={collectLoading} collectError={collectError} onCollectFullOrder={handleCollectFullOrder}
        showWaiveModal={showWaiveModal} onCloseWaiveModal={() => { setShowWaiveModal(false); setWaiveError(null); }}
        waiveReason={waiveReason} onChangeWaiveReason={setWaiveReason} waiveLoading={waiveLoading} waiveError={waiveError} onWaiveOrder={handleWaiveOrder}
        showMarkUnpaidModal={showMarkUnpaidModal} onCloseMarkUnpaidModal={() => { setShowMarkUnpaidModal(false); setUnpaidError(null); }}
        unpaidReason={unpaidReason} onChangeUnpaidReason={setUnpaidReason} unpaidLoading={unpaidLoading} unpaidError={unpaidError} onMarkUnpaid={handleMarkUnpaid}
        settleBoardTarget={st.settleBoardTarget} onCloseSettleBoard={() => st.setSettleBoardTarget(null)}
        settleBoardLoading={st.settleBoardLoading} onSettleBoardNow={st.handleSettleBoardNow} toastMsg={st.toastMsg}
        draftConflictModal={st.draftConflictModal} conflictResolving={st.conflictResolving}
        onConflictUseTheirs={st.handleConflictUseTheirs} onConflictMergeMine={st.handleConflictMergeMine}
      />

      {st.showSplitCollect && (
        <SplitCollectView
          isOpen={st.showSplitCollect}
          onClose={() => { st.setShowSplitCollect(false); st.setSupplementPerson(null); st.setPendingPassTenders([]); st.loadBill(); }}
          bookingRef={bookingRef} billData={st.billData} initialPersonNo={st.pendingPassTenders[0]?.person_no ?? null}
          initialPassTenders={st.pendingPassTenders} initialSupplementPerson={st.supplementPerson} initialRefundPayment={initialRefundPayment}
          displaySyncEnabled={st.displaySyncEnabled}
          onDisplayPaid={() => { st.displayPaidBookingRef.current = bookingRef; }}
          onDisplayNextPerson={() => { st.displayPaidBookingRef.current = null; }}
          onOpenSharedSplit={() => setShowSharedSplitPanel(true)} onRefreshBill={st.loadBill}
          onPaymentSuccess={async (data) => {
            if (data?.message) st.showToast(data.message);
            const incomingCode = data?.status?.code || data?.status?.status || (typeof data?.status === 'string' ? data.status : null);
            const incomingLabel = data?.status?.label || (incomingCode === 'paid' ? '已結清' : (incomingCode === 'unpaid' ? '未結帳' : (incomingCode ? '部分已付' : null)));
            if (incomingCode) {
              st.setBillData((prev) => ({
                ...prev,
                status: { ...(prev?.status || {}), ...(typeof data?.status === 'object' ? data.status : {}), code: incomingCode, label: incomingLabel || prev?.status?.label },
                bill: data?.bill || prev?.bill
              }));
            }
            const fresh = await st.loadBill();
            const resolvedStatus = incomingCode ? { ...(typeof data?.status === 'object' ? data.status : {}), code: incomingCode, label: incomingLabel || fresh?.status?.label } : fresh?.status;
            if (onPaymentSuccess) onPaymentSuccess({ ...(data || {}), booking_ref: bookingRef, ...(resolvedStatus ? { status: resolvedStatus } : {}) });
          }}
        />
      )}

      <SharedItemsSplitPanel
        isOpen={showSharedSplitPanel} onClose={() => { setShowSharedSplitPanel(false); setSelectedSharedAddonKey(null); }}
        draftState={st.draftState} billData={st.billData} initialAddonKey={selectedSharedAddonKey} onUpdateDraft={st.updateDraft}
      />
      <AddonItemsManageModal isOpen={showAddonManager} onClose={() => setShowAddonManager(false)} onUpdated={st.loadBill} />
      <QuickPromoModal isOpen={showQuickPromoModal} onClose={() => setShowQuickPromoModal(false)} onSuccess={(promo) => { st.setToastMsg(`已新增櫃檯優惠「${promo?.name || promo?.code}」`); st.loadBill(); }} />
      <CheckoutPassDrawer
        isOpen={showPassCenter} onClose={() => setShowPassCenter(false)} bookingRef={bookingRef} persons={persons} unpaidPersons={unpaidPersons}
        pendingPassTenders={st.pendingPassTenders} onSetPendingPassTenders={st.setPendingPassTenders} onShowToast={st.showToast}
        onOpenSplitCollect={() => st.setShowSplitCollect(true)}
      />
    </div>
  );
}
