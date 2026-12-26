import React from 'react';
import { ChevronRight, Sparkles } from 'lucide-react';
import { formatBillingHours } from '@shared/time.js';
import { displayBoardName } from '@shared/billing.js';
import { personElapsedMinutes, formatElapsedText } from '../../../utils/admin/floorSelectors';
import { CheckoutHoursControl } from './CheckoutHoursControl';
import type {
  ActiveAfterPaymentBoard,
  BillingPricingSnapshot,
  BillDraft,
  ComputedBoardSegment,
  ComputedPersonBill
} from '@shared/types/billing.js';
import type { CheckoutBillData, PersonHoursData, SyncStatus } from './checkoutTypes';
import { isPersonUnlimitedMode } from './checkoutTypes';

export interface CheckoutPersonsSectionProps {
  persons: ComputedPersonBill[];
  billData: CheckoutBillData | null;
  draftState: BillDraft | null;
  pricing?: BillingPricingSnapshot;
  syncStatus: SyncStatus;
  adjustPersonNo: number | null;
  totalDiscountAmount: number;
  getPersonHoursData: (p: ComputedPersonBill) => PersonHoursData;
  onFlushDraft: () => void;
  onSelectMobileAdjust: (personNo: number) => void;
  onSelectDesktopAdjust: (personNo: number | null) => void;
  onOpenMobileAddonDiscountSheet: () => void;
  onSettleBoard: (board: ActiveAfterPaymentBoard) => void;
  onOpenSupplementForPerson: (person: ComputedPersonBill) => void;
  onIntHoursChange: (personNo: number, delta: number) => void;
  onOvertimeChipClick: (personNo: number, chipVal: number) => void;
  onResetToAuto: (personNo: number) => void;
  onToggleMode: (personNo: number) => void;
  onUpdateDraft: (updater: Partial<BillDraft> | ((prev: BillDraft) => BillDraft)) => void;
}

export function CheckoutPersonsSection({
  persons, billData, draftState, pricing, syncStatus, adjustPersonNo, totalDiscountAmount,
  getPersonHoursData, onFlushDraft, onSelectMobileAdjust, onSelectDesktopAdjust,
  onOpenMobileAddonDiscountSheet, onSettleBoard, onOpenSupplementForPerson,
  onIntHoursChange, onOvertimeChipClick, onResetToAuto, onToggleMode, onUpdateDraft
}: CheckoutPersonsSectionProps) {
  const renderControls = (p: ComputedPersonBill) => (
    <CheckoutHoursControl
      person={p} draftState={draftState} pricing={pricing} getPersonHoursData={getPersonHoursData}
      onIntHoursChange={onIntHoursChange} onOvertimeChipClick={onOvertimeChipClick} onResetToAuto={onResetToAuto}
    />
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-[14px] font-bold text-sg-ink">每位時數與金額（依計時自動計算，可以調整）</h3>
          <p className="text-[11px] text-sg-muted">點選任一列可展開計時明細與手動微調</p>
        </div>
        <div data-testid="draft-sync-status" className="text-[12px] font-medium flex items-center gap-1.5">
          {syncStatus === 'unsynced' && <span className="text-sg-muted">尚未同步</span>}
          {syncStatus === 'syncing' && <span className="text-sg-brown animate-pulse">同步中…</span>}
          {syncStatus === 'synced' && <span className="text-sg-sage-ink">已同步</span>}
          {syncStatus === 'error' && (
            <button type="button" onClick={onFlushDraft} className="text-sg-danger hover:underline font-bold">同步失敗，重試</button>
          )}
        </div>
      </div>

      <div className="md:hidden space-y-2.5">
        {persons.map((p) => {
          const isFrozen = p.is_frozen;
          const isUnl = isPersonUnlimitedMode(p, draftState);
          const { totalHours } = getPersonHoursData(p);
          return (
            <div
              key={p.person_no}
              data-testid={`mobile-person-row-${p.person_no}`}
              onClick={() => !isFrozen && onSelectMobileAdjust(p.person_no)}
              className={`relative p-3.5 rounded-2xl border transition flex items-center justify-between shadow-xs ${
                isFrozen ? 'bg-sg-paper/40 border-sg-line cursor-default' : 'bg-white border-sg-line hover:border-sg-brown cursor-pointer'
              }`}
            >
              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                <span className="font-bold text-[14px] text-sg-ink">
                  第 {p.person_no} 位{p.seat_code ? ` · ${p.seat_code}` : ''} · {isUnl ? '不限時' : formatBillingHours(totalHours)} · NT${p.total || 0}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {isFrozen && <span className="text-[10px] text-sg-sage-ink font-bold bg-sg-sage-soft px-1.5 py-0.5 rounded">已付清</span>}
                {(p.pending_supplement ?? 0) > 0 && (
                  <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded border border-amber-300">
                    待補收 NT${p.pending_supplement}
                  </span>
                )}
                {(p.active_after_payment_boards || []).map((ab) => (
                  <span key={ab.unit_group} className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                    智能板加租（使用中）
                    <button
                      type="button" data-testid={`mobile-settle-board-now-btn-${ab.unit_group}`}
                      onClick={(e) => { e.stopPropagation(); onSettleBoard(ab); }}
                      className="px-1.5 py-0.2 bg-sg-brown text-white rounded hover:bg-sg-brown-dark transition cursor-pointer"
                    >
                      現在結算
                    </button>
                  </span>
                ))}
                <ChevronRight className="w-4 h-4 text-sg-muted" />
              </div>
              <div className="absolute opacity-[0.01] pointer-events-auto h-0.5 w-0.5 overflow-hidden">{renderControls(p)}</div>
            </div>
          );
        })}
      </div>

      <div
        data-testid="mobile-addons-discounts-row" onClick={onOpenMobileAddonDiscountSheet}
        className="md:hidden flex items-center justify-between p-3.5 rounded-2xl border border-sg-line bg-white hover:border-sg-brown transition cursor-pointer shadow-xs"
      >
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-sg-brown" />
          <span className="font-bold text-[13px] text-sg-ink">
            加購與折扣 · 折扣合計 {totalDiscountAmount > 0 ? `−NT$${totalDiscountAmount}` : 'NT$0'}
          </span>
        </div>
        <ChevronRight className="w-4 h-4 text-sg-muted" />
      </div>

      <div className="hidden md:block border border-sg-line rounded-2xl overflow-hidden bg-white shadow-sm">
        <table className="w-full text-left border-collapse text-[13px]">
          <thead>
            <tr className="bg-sg-paper/80 border-b border-sg-line text-[12px] text-sg-muted">
              <th className="py-2.5 px-3 font-semibold">座位</th>
              <th className="py-2.5 px-2 font-semibold">計費</th>
              <th className="py-2.5 px-2 font-semibold">計時</th>
              <th className="py-2.5 px-2 font-semibold">收費時數</th>
              <th className="py-2.5 px-2 font-semibold text-right">入場</th>
              <th className="py-2.5 px-2 font-semibold text-right">智能板</th>
              <th className="py-2.5 px-2 font-semibold text-right">加購</th>
              <th className="py-2.5 px-2 font-semibold text-right">調整</th>
              <th className="py-2.5 px-3 font-semibold text-right">小計</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-sg-line">
            {persons.map((p) => {
              const isFrozen = p.is_frozen;
              const isUnl = isPersonUnlimitedMode(p, draftState);
              const rawP = (billData?.persons || []).find((rp) => rp.person_no === p.person_no) || p;
              const elapsedText = formatElapsedText(personElapsedMinutes(rawP, new Date(billData?.server_now || Date.now())));
              const boardUnits = p.board?.units || [];
              return (
                <React.Fragment key={p.person_no}>
                  <tr
                    onClick={() => !isFrozen && onSelectDesktopAdjust(p.person_no)}
                    className={`cursor-pointer transition ${
                      isFrozen ? 'bg-sg-paper/40 text-sg-muted' : adjustPersonNo === p.person_no ? 'bg-sg-brown-soft/40' : 'hover:bg-sg-paper/30'
                    }`}
                  >
                    <td className="py-3 px-3">
                      <div className="font-bold text-sg-ink">
                        第 {p.person_no} 位
                        {p.seat_code && <span className="ml-1.5 font-mono text-[11px] bg-sg-paper px-1.5 py-0.5 rounded border border-sg-line">{p.seat_code}</span>}
                      </div>
                      {isFrozen && <span className="inline-block mt-0.5 text-[10px] text-sg-sage-ink font-bold bg-sg-sage-soft px-1.5 py-0.2 rounded">已付清</span>}
                      {(p.pending_supplement ?? 0) > 0 && (
                        <div className="mt-1 flex items-center gap-1.5">
                          <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded border border-amber-300">待補收 NT${p.pending_supplement}</span>
                          <button
                            type="button" data-testid={`supplement-btn-${p.person_no}`}
                            onClick={(e) => { e.stopPropagation(); onOpenSupplementForPerson(p); }}
                            className="px-2 py-0.5 text-[10px] font-bold bg-sg-brown text-white rounded hover:bg-sg-brown-dark transition cursor-pointer"
                          >
                            補收
                          </button>
                        </div>
                      )}
                      {(p.active_after_payment_boards || []).map((ab) => (
                        <div key={ab.unit_group} className="mt-1 flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">智能板加租（使用中）</span>
                          <button
                            type="button" data-testid={`settle-board-now-btn-${ab.unit_group}`}
                            onClick={(e) => { e.stopPropagation(); onSettleBoard(ab); }}
                            className="px-2 py-0.5 text-[10px] font-bold bg-sg-brown text-white rounded hover:bg-sg-brown-dark transition cursor-pointer"
                          >
                            現在結算
                          </button>
                        </div>
                      ))}
                    </td>
                    <td className="py-3 px-2">
                      <span className={`inline-block px-2 py-0.5 rounded-lg text-[11px] font-bold ${isUnl ? 'bg-sg-peach-soft text-sg-peach' : 'bg-sg-paper text-sg-ink'}`}>
                        {isUnl ? '不限時' : '計時'}
                      </span>
                    </td>
                    <td className="py-3 px-2">
                      <div className="font-mono font-medium">{elapsedText}</div>
                      {p.entry?.explainDetail && <div className="text-[10px] text-sg-muted truncate max-w-[120px]">{p.entry.explainDetail}</div>}
                    </td>
                    <td className="py-3 px-2">{renderControls(p)}</td>
                    <td className="py-3 px-2 text-right font-num">NT${p.entry?.amount || 0}</td>
                    <td className="py-3 px-2 text-right">
                      <span className="font-num">NT${p.board?.amount || 0}</span>
                      {boardUnits.length > 0 && (
                        <div className="text-[10px] text-sg-muted">
                          {boardUnits.map((u) => (u.segments || []).map((s: ComputedBoardSegment) => displayBoardName(s.name || '')).join('→')).join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-2 text-right">
                      <span className="font-num">NT${(p.addons || []).reduce((s, a) => s + (a.subtotal || a.price * a.qty), 0)}</span>
                    </td>
                    <td className="py-3 px-2 text-right font-num text-sg-brown">
                      {p.adjust?.amount ? (p.adjust.amount >= 0 ? `+${p.adjust.amount}` : p.adjust.amount) : '-'}
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-sg-ink font-num">NT${p.total || 0}</td>
                  </tr>

                  {adjustPersonNo === p.person_no && !isFrozen && (
                    <tr className="bg-sg-paper/40">
                      <td colSpan={9} className="p-4 border-t border-b border-sg-line space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[12px] font-bold text-sg-brown">第 {p.person_no} 位計費細項調整</span>
                          <button type="button" onClick={() => onSelectDesktopAdjust(null)} className="text-[12px] text-sg-muted hover:text-sg-ink">收合</button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12px]">
                          <div className="p-2.5 rounded-xl bg-white border border-sg-line">
                            <span className="text-sg-muted block text-[11px] mb-1">計費方案切換</span>
                            {(() => {
                              const allowUnlimited = pricing?.allow_unlimited !== false;
                              const unlimitedPrice = Number.isFinite(Number(pricing?.unlimited)) ? Number(pricing?.unlimited) : 750;
                              const personIsUnlimited = isPersonUnlimitedMode(p, draftState);
                              const isDisabled = !allowUnlimited && !personIsUnlimited;
                              return (
                                <button
                                  type="button" disabled={isDisabled} data-testid={`toggle-unlimited-btn-${p.person_no}`}
                                  onClick={() => onToggleMode(p.person_no)}
                                  className={`px-3 py-1 rounded-lg font-bold text-[12px] border ${
                                    isDisabled ? 'bg-sg-paper text-sg-muted border-sg-line cursor-not-allowed opacity-70'
                                      : personIsUnlimited ? 'bg-sg-peach-soft text-sg-peach border-sg-peach' : 'bg-white text-sg-ink border-sg-line'
                                  }`}
                                >
                                  {isDisabled ? '今天不開放不限時' : personIsUnlimited ? `目前：不限時 NT$${unlimitedPrice}` : `改為不限時 (NT$${unlimitedPrice})`}
                                </button>
                              );
                            })()}
                          </div>
                          <div className="p-2.5 rounded-xl bg-white border border-sg-line">
                            <span className="text-sg-muted block text-[11px] mb-1">單人金額微調 (±元)</span>
                            <div className="flex items-center gap-2">
                              <input
                                type="number" value={p.adjust?.amount || 0}
                                onChange={(e) => {
                                  const val = parseInt(e.target.value, 10) || 0;
                                  onUpdateDraft((prev) => {
                                    const pList = [...(prev.persons || [])];
                                    const idx = pList.findIndex((pr) => pr.person_no === p.person_no);
                                    const curr = idx >= 0 ? pList[idx] : { person_no: p.person_no };
                                    const updated = { ...curr, adjust: val !== 0 ? { amount: val, reason: curr.adjust?.reason || '現場調整' } : null };
                                    if (idx >= 0) pList[idx] = updated; else pList.push(updated);
                                    return { ...prev, persons: pList };
                                  });
                                }}
                                className="w-24 px-2 py-1 rounded-lg border border-sg-line font-num font-bold text-[13px]"
                              />
                              <span className="text-sg-muted text-[11px]">原因：{p.adjust?.reason || '現場調整'}</span>
                            </div>
                          </div>
                          <div className="p-2.5 rounded-xl bg-white border border-sg-line flex items-center justify-between">
                            <div>
                              <span className="text-sg-muted block text-[11px]">計時規則套用</span>
                              <span className="text-sg-ink text-[12px] font-bold">{p.entry?.explain || '依預約時數計算'}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => onUpdateDraft((prev) => ({
                                ...prev,
                                persons: (prev.persons || []).map((pr) => pr.person_no === p.person_no ? { ...pr, hours_override: null, mode: 'hourly' as const, adjust: null } : pr)
                              }))}
                              className="text-sg-brown text-[11px] font-bold hover:underline"
                            >
                              改回自動
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
