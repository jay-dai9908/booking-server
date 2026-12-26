import React, { useEffect, useRef, useState } from 'react';
import { MoreVertical } from 'lucide-react';
import { quoteBillingPasses } from '../../../api/billing';
import { postDisplayCheckout } from '../../../utils/display/checkoutSync';
import ResponsivePanel from '../ResponsivePanel';
import StatusPill from '../StatusPill';
import PayMethodGrid from '../PayMethodGrid';
import CashPad from '../CashPad';
import PrinterStatusLine from '../PrinterStatusLine';
import Button from '../../customer/Button';
import PassTenderSheet from './PassTenderSheet';
import PaymentCompleteView from './PaymentCompleteView';
import { isPrintGloballyEnabled } from '../../../utils/sunmiPrinter';
import { useAdminPermissions, MONEY_WRITE } from '../../../hooks/admin/useAdminPermissions';
import { SplitPersonRow } from './SplitPersonRow';
import { SplitVoidModal } from './SplitVoidModal';
import { SplitSupplementModal } from './SplitSupplementModal';
import { SplitRefundModal } from './SplitRefundModal';
import { useSplitCollectActions } from './useSplitCollectActions';
import { getCheckoutErrorMessage } from './checkoutTypes';

export default function SplitCollectView({
  isOpen = false, onClose, bookingRef, billData, onPaymentSuccess,
  initialPersonNo = null, initialPassTenders = [], onOpenSharedSplit = null,
  initialSupplementPerson = null, initialRefundPayment = null, displaySyncEnabled = true,
  onDisplayPaid = null, onDisplayNextPerson = null, onRefreshBill = null
}) {
  const { can } = useAdminPermissions();
  const canMoneyWrite = can(MONEY_WRITE);
  const bill = billData?.bill || {};
  const persons = bill.persons || [];
  const pricing = billData?.pricing || {};

  const [selectedPersonNos, setSelectedPersonNos] = useState(() =>
    (initialPersonNo != null ? [initialPersonNo] : persons.filter((p) => !p.paid && !p.is_paid && !p.is_frozen).map((p) => p.person_no))
  );
  const [method, setMethod] = useState('cash');
  const [cashReceived, setCashReceived] = useState(0);
  const [hasSelectedMethod, setHasSelectedMethod] = useState(false);
  const splitDisplayTimerRef = useRef(null);
  const splitPaidRef = useRef(false);
  const [passTenders, setPassTenders] = useState(() => (Array.isArray(initialPassTenders) ? initialPassTenders : []));
  const initialPassKey = JSON.stringify(Array.isArray(initialPassTenders) ? initialPassTenders : []);

  useEffect(() => {
    if (isOpen && Array.isArray(initialPassTenders) && initialPassTenders.length > 0) {
      setPassTenders(initialPassTenders);
      setSelectedPersonNos((prev) => {
        const merged = new Set(prev);
        for (const pt of initialPassTenders) if (pt?.person_no != null) merged.add(pt.person_no);
        return Array.from(merged);
      });
    }
  }, [isOpen, initialPassKey]);

  const [passQuote, setPassQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const quoteTimerRef = useRef(null);
  const [note, setNote] = useState('');
  const [autoPrint, setAutoPrint] = useState(true);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showMarkUnpaidModal, setShowMarkUnpaidModal] = useState(false);
  const [unpaidReason, setUnpaidReason] = useState('收錯訂單');
  const [settleBoardTarget, setSettleBoardTarget] = useState(null);
  const [successPaymentData, setSuccessPaymentData] = useState(null);
  const [passSheetPersonNo, setPassSheetPersonNo] = useState(null);
  const [supplementTarget, setSupplementTarget] = useState(initialSupplementPerson || null);
  const [refundTarget, setRefundTarget] = useState(null);
  const [voidTargetPayment, setVoidTargetPayment] = useState(null);
  const [voidLockedTarget, setVoidLockedTarget] = useState(null);
  const [showWaiveModal, setShowWaiveModal] = useState(false);
  const hasAutoOpenedRefundRef = useRef(false);
  const [supplementCashReceived, setSupplementCashReceived] = useState(0);
  const [supplementMethod, setSupplementMethod] = useState('cash');
  const [supplementType, setSupplementType] = useState(() => (initialSupplementPerson?.pending_supplement > 0 ? 'pending' : 'addon'));
  const [extraHours, setExtraHours] = useState(0.5);
  const addonPresets = (billData?.addon_presets && billData.addon_presets.length > 0)
    ? billData.addon_presets
    : [{ id: 'keychain', name: '鑰匙圈', price: 60 }, { id: 'drink', name: '飲料', price: 40 }, { id: 'socks', name: '防滑襪', price: 50 }];
  const [selectedAddons, setSelectedAddons] = useState(() => ({ [addonPresets[0]?.name || '鑰匙圈']: 1 }));
  const [supplementAddonDrafts, setSupplementAddonDrafts] = useState({});
  const [refundMethod, setRefundMethod] = useState('cash');
  const [selectedPassPaymentId, setSelectedPassPaymentId] = useState(null);
  const [selectedCashPaymentId, setSelectedCashPaymentId] = useState(null);
  const [actionReason, setActionReason] = useState('');
  const [actionAmount, setActionAmount] = useState(() => (initialSupplementPerson?.pending_supplement > 0 ? initialSupplementPerson.pending_supplement : 60));
  const [actionItemLabel, setActionItemLabel] = useState(() => (initialSupplementPerson?.pending_supplement > 0 ? '整單共同項目補收' : '加時 0.5 小時'));

  const selectedPersons = persons.filter((p) => selectedPersonNos.includes(p.person_no));
  const rawDueAmount = selectedPersons.reduce((sum, p) => sum + (p.total || 0), 0);
  const activePassTenders = passTenders.filter((pt) => selectedPersonNos.includes(pt.person_no));
  const activePassKey = JSON.stringify(activePassTenders);
  const selectedNosKey = selectedPersonNos.join(',');
  const netCashDue = passQuote ? (passQuote.net_due ?? rawDueAmount) : rawDueAmount;

  const actions = useSplitCollectActions({
    bookingRef, billData, selectedPersonNos, rawDueAmount, netCashDue, method, cashReceived,
    activePassTenders, note, autoPrint, displaySyncEnabled, onDisplayPaid, onPaymentSuccess,
    onRefreshBill, onClose, setSuccessPaymentData, splitPaidRef
  });

  useEffect(() => {
    if (!isOpen || !bookingRef || successPaymentData || selectedPersonNos.length === 0) {
      setPassQuote(null); setQuoteLoading(false); return undefined;
    }
    if (quoteTimerRef.current) clearTimeout(quoteTimerRef.current);
    setQuoteLoading(true);
    let cancelled = false;
    quoteTimerRef.current = setTimeout(async () => {
      quoteTimerRef.current = null;
      try {
        const resData = await quoteBillingPasses(bookingRef, { person_nos: selectedPersonNos, pass_tenders: activePassTenders });
        if (!cancelled) setPassQuote(resData || null);
      } catch (err) {
        if (!cancelled) { console.error('[SplitCollectView pass-quote] Error:', err); actions.setErrorMessage(getCheckoutErrorMessage(err, '卡券試算失敗')); }
      } finally { if (!cancelled) setQuoteLoading(false); }
    }, 300);
    return () => { cancelled = true; if (quoteTimerRef.current) { clearTimeout(quoteTimerRef.current); quoteTimerRef.current = null; } };
  }, [isOpen, bookingRef, selectedNosKey, activePassKey, successPaymentData, rawDueAmount]);

  useEffect(() => {
    if (!isOpen || !bookingRef || !displaySyncEnabled || successPaymentData || splitPaidRef.current) return undefined;
    if (splitDisplayTimerRef.current) clearTimeout(splitDisplayTimerRef.current);
    splitDisplayTimerRef.current = setTimeout(() => {
      splitDisplayTimerRef.current = null;
      if (splitPaidRef.current) return;
      const activeMethod = hasSelectedMethod ? (method === 'pass' ? 'cash' : method) : null;
      const activeCash = (hasSelectedMethod && method === 'cash' && cashReceived > 0) ? cashReceived : null;
      postDisplayCheckout({ booking_ref: bookingRef, phase: activeMethod ? 'method' : 'open', person_nos: selectedPersonNos, method: activeMethod, cash_received: activeCash });
    }, 300);
    return () => { if (splitDisplayTimerRef.current) { clearTimeout(splitDisplayTimerRef.current); splitDisplayTimerRef.current = null; } };
  }, [isOpen, bookingRef, displaySyncEnabled, selectedPersonNos, method, cashReceived, hasSelectedMethod, successPaymentData]);

  const handleOpenRefund = (p) => {
    actions.resetRefundBatchId();
    setRefundTarget(p);
    const passOpts = Array.isArray(p.pass_refundable) ? p.pass_refundable : [];
    const firstRefundablePass = passOpts.find((pr) => pr.remaining_units > 0) || passOpts[0] || null;
    setSelectedPassPaymentId(firstRefundablePass?.payment_id || null);
    const pPayments = (billData?.payments || []).filter((pay) => pay.status === 'valid' && (pay.person_nos || []).includes(p.person_no));
    const cashCharges = pPayments.filter((pay) => (pay.kind === 'charge' || pay.kind === 'supplement') && pay.method !== 'pass');
    const nonPassOrig = [...cashCharges].reverse()[0];
    setSelectedCashPaymentId(nonPassOrig?.id || null);
    const origMethod = (nonPassOrig || [...pPayments].reverse().find((pay) => pay.kind === 'charge' || pay.kind === 'supplement') || pPayments[0])?.method || 'cash';
    setRefundMethod(origMethod === 'line_pay' ? 'linepay' : origMethod);
    setActionAmount(p.max_refundable ?? 0);
    setActionReason('');
  };

  const openRefundForPayment = (pay) => {
    if (!pay || persons.length === 0) return;
    const pNos = Array.isArray(pay.person_nos) ? pay.person_nos : [];
    const targetPerson = persons.find((p) => pNos.includes(p.person_no)) ||
      persons.find((p) => (p.max_refundable || 0) > 0 || p.pass_refundable?.some((pr) => pr.remaining_units > 0)) || persons[0];
    if (!targetPerson) return;
    handleOpenRefund(targetPerson);
    if (pay.method === 'pass') { setRefundMethod('pass'); setSelectedPassPaymentId(pay.id); }
    else if (pay.kind === 'charge' || pay.kind === 'supplement') setSelectedCashPaymentId(pay.id);
  };

  useEffect(() => {
    if (!isOpen || !initialRefundPayment) { hasAutoOpenedRefundRef.current = false; return; }
    if (persons.length > 0 && !hasAutoOpenedRefundRef.current) { hasAutoOpenedRefundRef.current = true; openRefundForPayment(initialRefundPayment); }
  }, [isOpen, initialRefundPayment, persons.length]);

  const supplementOptions = [
    ...(supplementTarget?.pending_supplement > 0 ? [{ key: 'pending', label: `待補收 NT$${supplementTarget.pending_supplement}` }] : []),
    { key: 'addon', label: '加購' }, { key: 'hours', label: '加時' }, { key: 'unlimited_diff', label: '改成不限時的差額' }, { key: 'other', label: '其他' }
  ];
  const targetPay = (billData?.payments || []).filter((pay) => pay.status === 'valid' && (pay.person_nos || []).includes(supplementTarget?.person_no)).find((pay) => pay.kind === 'charge' || pay.kind === 'waive');
  const targetPersonInPay = (targetPay?.breakdown_json?.persons || []).find((p) => Number(p.person_no) === supplementTarget?.person_no);
  const personPaidEntry = targetPersonInPay?.entry?.amount ?? supplementTarget?.entry?.amount ?? 600;
  const unlimitedPrice = pricing.unlimited || 750;
  const diffAmount = Math.max(0, unlimitedPrice - personPaidEntry);
  const hourlyRate = pricing.hourly || 150;
  const hoursAmount = Math.round(extraHours * hourlyRate);
  const addonTotal = addonPresets.reduce((sum, a) => sum + (selectedAddons[a.name] || 0) * (a.price || 0), 0);
  const currentSupplementAmount = supplementType === 'pending' ? (supplementTarget?.pending_supplement || 0)
    : supplementType === 'addon' ? addonTotal : supplementType === 'hours' ? hoursAmount
    : supplementType === 'unlimited_diff' ? diffAmount : actionAmount;
  const activeAddons = addonPresets.filter((a) => (selectedAddons[a.name] || 0) > 0);
  const supplementDetailDesc = supplementType === 'pending' ? `待補收 NT$${currentSupplementAmount}`
    : supplementType === 'addon' ? (activeAddons.length > 0 ? activeAddons.map((a) => `${a.name} ×${selectedAddons[a.name]} NT$${selectedAddons[a.name] * a.price}`).join('、') : '加購品項 NT$0')
    : supplementType === 'hours' ? `時數 +${extraHours} 小時 NT$${hoursAmount}` : supplementType === 'unlimited_diff' ? `升級不限時差額 NT$${diffAmount}` : `${actionItemLabel || '其他'} NT$${actionAmount}`;

  const supplementPersonPaid = (() => {
    if (!supplementTarget) return 0;
    const pPays = (billData?.payments || []).filter((pay) => pay.status === 'valid' && (pay.person_nos || []).includes(supplementTarget.person_no));
    if (pPays.length === 0) return supplementTarget.total || 0;
    return Math.max(0, pPays.filter((p) => p.kind === 'charge' || p.kind === 'supplement').reduce((s, p) => s + p.amount, 0) - pPays.filter((p) => p.kind === 'refund').reduce((s, p) => s + p.amount, 0));
  })();

  const refundTargetMaxRefundable = refundTarget?.max_refundable ?? 0;
  const cashChargePaymentsForTarget = refundTarget
    ? (billData?.payments || []).filter((pay) => pay.status === 'valid' && (pay.kind === 'charge' || pay.kind === 'supplement') && pay.method !== 'pass' && (pay.person_nos || []).includes(refundTarget.person_no))
    : [];
  const passRefundableList = Array.isArray(refundTarget?.pass_refundable) ? refundTarget.pass_refundable : [];
  const selectedPassRefundItem = passRefundableList.find((pr) => pr.payment_id === selectedPassPaymentId) || passRefundableList.find((pr) => pr.remaining_units > 0) || null;
  const selectedPassRefundAmount = selectedPassRefundItem && selectedPassRefundItem.remaining_units > 0
    ? Math.round((selectedPassRefundItem.value * selectedPassRefundItem.remaining_units) / selectedPassRefundItem.units) : 0;
  const refundMethodOptions = [
    { code: 'cash', label: '現金退回' }, { code: 'linepay', label: 'LINE Pay 退回' },
    { code: 'transfer', label: '銀行轉帳退回' }, { code: 'other', label: '其他' },
    ...(passRefundableList.length > 0 ? [{ code: 'pass', label: '卡券退回' }] : [])
  ];

  return (
    <>
      <ResponsivePanel
        isOpen={isOpen} onClose={onClose}
        title={<div><button type="button" data-testid="back-to-workbench-btn" onClick={onClose} className="text-[12px] font-normal text-sg-brown hover:text-sg-brown-dark hover:underline flex items-center gap-0.5 mb-1 cursor-pointer">‹ 回結帳工作台</button><span>{successPaymentData ? '收款完成' : '分開收款與帳務作業'}</span></div>}
        subtitle={`預約單號 ${billData?.booking?.ref_display || bookingRef}`}
        headerRight={<div className="flex items-center gap-1.5"><StatusPill data-testid="split-status-pill" status={billData?.status?.code || 'unpaid'} label={billData?.status?.label} />{billData?.status?.tags?.map((t) => <StatusPill key={t.code} status={t.code} label={t.label} />)}</div>}
        footer={successPaymentData ? null : (
          <div className="space-y-2.5">
            {actions.errorMessage && <div className="p-2.5 rounded-xl bg-sg-danger-soft text-sg-danger text-[12px] font-bold">{actions.errorMessage}</div>}
            {isPrintGloballyEnabled() && (
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-[13px] text-sg-ink cursor-pointer select-none">
                  <input type="checkbox" checked={autoPrint} onChange={(e) => setAutoPrint(e.target.checked)} className="w-4 h-4 rounded text-sg-brown focus:ring-sg-brown cursor-pointer" />
                  <span>收款後列印收據</span>
                </label>
                <PrinterStatusLine printer={billData?.printer || { online: true, state: 'ok', label: '在線 · 正常' }} />
              </div>
            )}
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-sg-line/50">
              {canMoneyWrite ? (
                <div className="relative">
                  <button type="button" data-testid="split-more-btn" onClick={() => setShowMoreMenu(!showMoreMenu)} className="p-2 rounded-xl border border-sg-line bg-white hover:bg-sg-paper text-sg-muted hover:text-sg-ink transition" title="更多帳務操作"><MoreVertical className="w-4 h-4" /></button>
                  {showMoreMenu && (
                    <div className="absolute left-0 bottom-full mb-1 w-36 bg-white border border-sg-line rounded-2xl shadow-lg z-30 py-1 text-[13px] animate-fade-in">
                      <button type="button" disabled={selectedPersonNos.length === 0} onClick={() => { setShowMoreMenu(false); setActionReason(''); setShowWaiveModal(true); }} className="w-full text-left px-3 py-1.5 hover:bg-sg-paper text-sg-ink font-medium disabled:opacity-40">免收此對象</button>
                      <button type="button" data-testid="split-mark-unpaid-btn" onClick={() => { setShowMoreMenu(false); setUnpaidReason('收錯訂單'); setShowMarkUnpaidModal(true); }} className="w-full text-left px-3 py-1.5 hover:bg-sg-paper text-sg-danger font-medium">標記未結帳</button>
                    </div>
                  )}
                </div>
              ) : <span className="text-[11px] text-sg-muted">退款與作廢需要帳務或預約權限</span>}
              <Button variant="primary" size="md" onClick={actions.handleCollect} loading={actions.loading} disabled={selectedPersonNos.length === 0 || (activePassTenders.length > 0 && quoteLoading)} className="whitespace-nowrap">
                確認收款 NT${netCashDue}
              </Button>
            </div>
          </div>
        )}
      >
        {successPaymentData ? (
          <PaymentCompleteView
            data={successPaymentData} bookingRef={bookingRef} booking={billData?.booking}
            onNextPerson={(nextPNo) => { splitPaidRef.current = false; setHasSelectedMethod(false); setCashReceived(0); if (onDisplayNextPerson) onDisplayNextPerson(); setSuccessPaymentData(null); setSelectedPersonNos([nextPNo]); }}
            onDone={() => { if (onPaymentSuccess) onPaymentSuccess(successPaymentData); onClose(); }}
          />
        ) : (
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-bold text-sg-ink">選擇本次結帳對象</span>
                <button type="button" data-testid="select-all-unpaid-btn" onClick={() => setSelectedPersonNos(persons.filter((p) => !p.paid && !p.is_paid && !p.is_frozen).map((p) => p.person_no))} className="text-[12px] font-bold text-sg-brown hover:text-sg-brown-dark hover:underline cursor-pointer">全選未付</button>
              </div>
              <button type="button" data-testid="open-shared-split-panel-btn" onClick={() => { if (onOpenSharedSplit) onOpenSharedSplit(); }} className="w-full p-2.5 rounded-2xl border border-sg-line bg-white hover:bg-sg-paper/60 transition flex items-center justify-between text-left group">
                <div className="flex items-center gap-2"><span className="text-[13px] font-bold text-sg-ink">整單共用項目 · 改分攤</span>{bill.order_addons?.length > 0 && <span className="text-[11px] text-sg-muted font-medium">({bill.order_addons.length} 項)</span>}</div>
                <span className="text-[13px] text-sg-muted group-hover:text-sg-ink transition font-bold">›</span>
              </button>
              <div className="space-y-2">
                {persons.map((p) => (
                  <SplitPersonRow
                    key={p.person_no} person={p} isSelected={selectedPersonNos.includes(p.person_no)} canMoneyWrite={canMoneyWrite}
                    onTogglePerson={(pNo) => setSelectedPersonNos((prev) => (prev.includes(pNo) ? prev.filter((n) => n !== pNo) : [...prev, pNo]))}
                    onOpenSupplement={(person) => { actions.resetSupplementBatchId(); setSupplementCashReceived(0); setSupplementTarget(person); setSupplementMethod('cash'); setSupplementType((person.pending_supplement ?? 0) > 0 ? 'pending' : 'addon'); setActionAmount(person.pending_supplement || 60); }}
                    onOpenRefund={handleOpenRefund} onOpenSettleBoard={setSettleBoardTarget}
                  />
                ))}
              </div>
            </div>

            {selectedPersonNos.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-sg-line">
                <span className="text-[13px] font-bold text-sg-ink block">選擇收款方式</span>
                <PayMethodGrid value={method} onChange={(m) => { if (m === 'pass') { if (selectedPersonNos.length === 0) { actions.setErrorMessage('請先選擇一位顧客再折抵卡券'); return; } setPassSheetPersonNo(selectedPersonNos[0]); return; } setMethod(m); setHasSelectedMethod(true); }} />
                {activePassTenders.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-sg-brown-soft/60 border border-sg-brown/30 space-y-1.5" data-testid="applied-pass-tenders">
                    <div className="flex items-center justify-between text-[12px] font-bold text-sg-brown"><span>已套用卡券折抵</span><span>{quoteLoading ? '試算中...' : `-NT$${passQuote?.total_discount ?? 0}`}</span></div>
                    {activePassTenders.map((pt) => {
                      const quoted = (passQuote?.tenders || []).find((q) => q.user_pass_id === pt.user_pass_id);
                      return (
                        <div key={pt.user_pass_id} className="flex items-center justify-between text-[12px] text-sg-ink">
                          <span>第 {pt.person_no} 位 · {quoted?.plan_name || `卡券 #${pt.user_pass_id}`}{quoted ? `（折抵 NT$${quoted.value}）` : ''}</span>
                          <button type="button" onClick={() => { setPassTenders((prev) => prev.filter((item) => item.user_pass_id !== pt.user_pass_id)); setCashReceived(0); }} className="text-sg-danger hover:underline font-bold">移除</button>
                        </div>
                      );
                    })}
                  </div>
                )}
                {method === 'cash' && <CashPad dueAmount={netCashDue} cashReceived={cashReceived || netCashDue} onChange={(val) => { setCashReceived(val); setHasSelectedMethod(true); }} />}
                <div>
                  <label className="block text-[12px] text-sg-muted font-medium mb-1">收款備註</label>
                  <input type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder="可選填..." className="w-full px-3 py-1.5 rounded-xl border border-sg-line text-[13px]" />
                </div>
              </div>
            )}

            {billData?.payments?.length > 0 && (
              <div className="pt-3 border-t border-sg-line space-y-2">
                <span className="text-[12px] font-bold text-sg-muted uppercase tracking-wider block">歷史收款紀錄</span>
                <div className="space-y-1.5">
                  {billData.payments.map((pay) => (
                    <div key={pay.id} className="p-2.5 rounded-xl border border-sg-line bg-sg-paper/40 flex items-center justify-between text-[12px]">
                      <div><span className="font-bold text-sg-ink mr-2">{pay.payment_no}</span><span className="text-sg-muted">{pay.method} NT${pay.amount}</span>{pay.status === 'voided' && <span className="ml-2 text-sg-danger font-bold">(已作廢)</span>}</div>
                      {pay.status === 'valid' && (canMoneyWrite ? (
                        <button type="button" data-testid={`split-void-btn-${pay.id}`} onClick={() => { if (pay.can_void === false) { setVoidLockedTarget(pay); return; } setVoidTargetPayment(pay); setActionReason('收錯方式'); }} className={pay.can_void === false ? 'px-2 py-0.5 rounded-lg border border-sg-line bg-sg-paper text-sg-muted text-[11px] font-medium' : 'text-sg-danger hover:underline font-bold'}>作廢</button>
                      ) : <span className="text-[11px] text-sg-muted">退款與作廢需要帳務或預約權限</span>)}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </ResponsivePanel>

      {passSheetPersonNo && (
        <PassTenderSheet isOpen={Boolean(passSheetPersonNo)} onClose={() => setPassSheetPersonNo(null)} bookingRef={bookingRef} personNo={passSheetPersonNo} existingTenders={activePassTenders}
          onSelectPass={(pt) => { setPassTenders((prev) => [...prev.filter((item) => item.user_pass_id !== pt.user_pass_id), pt]); setCashReceived(0); setPassSheetPersonNo(null); }}
        />
      )}
      <SplitVoidModal
        showWaiveModal={showWaiveModal} onCloseWaiveModal={() => setShowWaiveModal(false)} selectedPersonNos={selectedPersonNos} netCashDue={netCashDue}
        actionReason={actionReason} onChangeActionReason={setActionReason} loading={actions.loading}
        onWaive={() => actions.handleWaive(actionReason, () => setShowWaiveModal(false))}
        voidTargetPayment={voidTargetPayment} onCloseVoidModal={() => setVoidTargetPayment(null)}
        onVoidPayment={() => actions.handleVoidPayment(voidTargetPayment, actionReason, () => setVoidTargetPayment(null))}
        voidLockedTarget={voidLockedTarget} onCloseVoidLocked={() => setVoidLockedTarget(null)}
        onSwitchVoidLockedToRefund={(t) => { setVoidLockedTarget(null); openRefundForPayment(t); }}
        showMarkUnpaidModal={showMarkUnpaidModal} onCloseMarkUnpaid={() => setShowMarkUnpaidModal(false)}
        unpaidReason={unpaidReason} onChangeUnpaidReason={setUnpaidReason} unpaidLoading={actions.unpaidLoading}
        onMarkUnpaid={() => actions.handleMarkUnpaid(unpaidReason, () => setShowMarkUnpaidModal(false))}
        settleBoardTarget={settleBoardTarget} onCloseSettleBoard={() => setSettleBoardTarget(null)}
        settleBoardLoading={actions.settleBoardLoading}
        onSettleBoardNow={() => actions.handleSettleBoardNow(settleBoardTarget, () => setSettleBoardTarget(null))}
        toastMsg={actions.toastMsg}
      />
      <SplitSupplementModal
        supplementTarget={supplementTarget} onCloseSupplement={() => setSupplementTarget(null)}
        onConfirmSupplement={() => actions.handleSupplement({ supplementTarget, supplementType, selectedAddons, addonPresets, extraHours, actionItemLabel, actionAmount, supplementMethod, supplementCashReceived, currentSupplementAmount, onDone: () => { setSupplementCashReceived(0); setSupplementTarget(null); } })}
        loading={actions.loading} currentSupplementAmount={currentSupplementAmount} supplementMethod={supplementMethod} onChangeSupplementMethod={setSupplementMethod}
        supplementOptions={supplementOptions} supplementType={supplementType} onSelectSupplementType={(key) => { setSupplementType(key); setSupplementCashReceived(0); }}
        addonPresets={addonPresets} selectedAddons={selectedAddons} onChangeSelectedAddons={setSelectedAddons} supplementAddonDrafts={supplementAddonDrafts} onChangeSupplementAddonDrafts={setSupplementAddonDrafts}
        extraHours={extraHours} onChangeExtraHours={setExtraHours} hourlyRate={hourlyRate} hoursAmount={hoursAmount} unlimitedPrice={unlimitedPrice} personPaidEntry={personPaidEntry} diffAmount={diffAmount}
        actionItemLabel={actionItemLabel} onChangeActionItemLabel={setActionItemLabel} actionAmount={actionAmount} onChangeActionAmount={setActionAmount}
        supplementCashReceived={supplementCashReceived} onChangeSupplementCashReceived={setSupplementCashReceived} supplementPersonPaid={supplementPersonPaid} supplementDetailDesc={supplementDetailDesc} combinedPersonTotal={supplementPersonPaid + currentSupplementAmount}
      />
      <SplitRefundModal
        refundTarget={refundTarget} onCloseRefund={() => setRefundTarget(null)}
        onConfirmRefund={() => actions.handleRefund({ refundTarget, actionReason, refundMethod, selectedPassRefundItem, selectedPassRefundAmount, actionAmount, selectedCashPaymentId, onDone: () => setRefundTarget(null) })}
        loading={actions.loading} refundMethod={refundMethod}
        onSelectRefundMethod={(code) => { setRefundMethod(code); if (code === 'pass') { const f = passRefundableList.find((pr) => pr.remaining_units > 0) || passRefundableList[0]; if (f) setSelectedPassPaymentId(f.payment_id); } }}
        refundMethodOptions={refundMethodOptions} passRefundableList={passRefundableList} selectedPassRefundItem={selectedPassRefundItem}
        selectedPassRefundAmount={selectedPassRefundAmount} onSelectPassPaymentId={setSelectedPassPaymentId} cashChargePaymentsForTarget={cashChargePaymentsForTarget}
        selectedCashPaymentId={selectedCashPaymentId} onSelectCashPaymentId={setSelectedCashPaymentId} refundTargetMaxRefundable={refundTargetMaxRefundable}
        actionAmount={actionAmount} onChangeActionAmount={setActionAmount} actionReason={actionReason} onChangeActionReason={setActionReason}
      />
    </>
  );
}
