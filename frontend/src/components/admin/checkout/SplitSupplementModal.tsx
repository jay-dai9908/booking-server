import React from 'react';
import ResponsivePanel from '../ResponsivePanel';
import PayMethodGrid from '../PayMethodGrid';
import CashPad from '../CashPad';
import MoneyInput from '../MoneyInput';
import Button from '../../customer/Button';
import type { ComputedPersonBill } from '@shared/types/billing.js';

export interface SupplementOptionItem {
  key: string;
  label: string;
}

export interface SupplementAddonPreset {
  id?: number | string;
  name: string;
  price: number;
}

export interface SplitSupplementModalProps {
  supplementTarget: ComputedPersonBill | null;
  onCloseSupplement: () => void;
  onConfirmSupplement: () => void;
  loading: boolean;
  currentSupplementAmount: number;
  supplementMethod: string;
  onChangeSupplementMethod: (m: string) => void;
  supplementOptions: SupplementOptionItem[];
  supplementType: string;
  onSelectSupplementType: (key: string) => void;
  addonPresets: SupplementAddonPreset[];
  selectedAddons: Record<string, number>;
  onChangeSelectedAddons: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  supplementAddonDrafts: Record<string, string>;
  onChangeSupplementAddonDrafts: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  extraHours: number;
  onChangeExtraHours: React.Dispatch<React.SetStateAction<number>>;
  hourlyRate: number;
  hoursAmount: number;
  unlimitedPrice: number;
  personPaidEntry: number;
  diffAmount: number;
  actionItemLabel: string;
  onChangeActionItemLabel: (val: string) => void;
  actionAmount: number;
  onChangeActionAmount: (val: number) => void;
  supplementCashReceived: number;
  onChangeSupplementCashReceived: (val: number) => void;
  supplementPersonPaid: number;
  supplementDetailDesc: string;
  combinedPersonTotal: number;
}

export function SplitSupplementModal({
  supplementTarget,
  onCloseSupplement,
  onConfirmSupplement,
  loading,
  currentSupplementAmount,
  supplementMethod,
  onChangeSupplementMethod,
  supplementOptions,
  supplementType,
  onSelectSupplementType,
  addonPresets,
  selectedAddons,
  onChangeSelectedAddons,
  supplementAddonDrafts,
  onChangeSupplementAddonDrafts,
  extraHours,
  onChangeExtraHours,
  hourlyRate,
  hoursAmount,
  unlimitedPrice,
  personPaidEntry,
  diffAmount,
  actionItemLabel,
  onChangeActionItemLabel,
  actionAmount,
  onChangeActionAmount,
  supplementCashReceived,
  onChangeSupplementCashReceived,
  supplementPersonPaid,
  supplementDetailDesc,
  combinedPersonTotal
}: SplitSupplementModalProps) {
  if (!supplementTarget) return null;

  const clearAddonDraft = (name: string) => {
    onChangeSupplementAddonDrafts((prev) => {
      if (!(name in prev)) return prev;
      const copy = { ...prev };
      delete copy[name];
      return copy;
    });
  };

  return (
    <ResponsivePanel
      isOpen={Boolean(supplementTarget)}
      onClose={onCloseSupplement}
      title={`補收：第 ${supplementTarget.person_no} 位`}
      subtitle="現場臨時加購或逾時加時"
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onCloseSupplement}>
            取消
          </Button>
          <Button
            variant="primary"
            size="sm"
            data-testid="confirm-supplement-btn"
            onClick={onConfirmSupplement}
            loading={loading}
          >
            補收 NT${currentSupplementAmount}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 py-2">
        <div>
          <label className="block text-[12px] font-bold text-sg-ink mb-1.5">付款方式</label>
          <PayMethodGrid value={supplementMethod} onChange={onChangeSupplementMethod} hidePass={true} />
        </div>

        <div className="space-y-1.5">
          <label className="block text-[12px] font-bold text-sg-ink">補收什麼</label>
          <div className="flex flex-wrap gap-1.5">
            {supplementOptions.map((opt) => (
              <button
                key={opt.key}
                type="button"
                data-testid={`supplement-chip-${opt.key}`}
                onClick={() => onSelectSupplementType(opt.key)}
                className={`px-3 py-1.5 rounded-xl text-[12px] font-bold border transition active:scale-[0.98] ${
                  supplementType === opt.key
                    ? 'bg-sg-brown text-white border-sg-brown shadow-sm'
                    : 'bg-white text-sg-ink border-sg-line hover:border-sg-muted hover:bg-sg-paper'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {supplementType === 'pending' && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[13px] text-amber-900 font-bold flex items-center justify-between">
            <span>結清待補收項目</span>
            <span className="font-num text-[15px]">NT${supplementTarget.pending_supplement}</span>
          </div>
        )}

        {supplementType === 'addon' && (
          <div className="space-y-2">
            <label className="block text-[12px] font-bold text-sg-ink">選擇加購品項與數量</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {addonPresets.map((preset) => {
                const qty = selectedAddons[preset.name] || 0;
                const isSelected = qty > 0;
                const draftVal = supplementAddonDrafts[preset.name];
                return (
                  <div
                    key={preset.id || preset.name}
                    data-testid={`addon-item-${preset.name}`}
                    className={`p-2.5 rounded-xl border flex items-center justify-between transition ${
                      isSelected ? 'bg-sg-brown-soft border-sg-brown' : 'bg-white border-sg-line hover:border-sg-muted'
                    }`}
                  >
                    <div
                      className="flex-1 min-w-0 cursor-pointer select-none"
                      onClick={() => {
                        clearAddonDraft(preset.name);
                        onChangeSelectedAddons((prev) => ({
                          ...prev,
                          [preset.name]: Math.min(99, (prev[preset.name] || 0) + 1)
                        }));
                      }}
                    >
                      <div className="text-[13px] font-bold text-sg-ink truncate">{preset.name}</div>
                      <div className="text-[12px] text-sg-muted font-num">NT${preset.price}</div>
                    </div>
                    {isSelected ? (
                      <div className="flex items-center gap-1 ml-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            clearAddonDraft(preset.name);
                            onChangeSelectedAddons((prev) => {
                              const currentQty = prev[preset.name] || 0;
                              if (currentQty <= 1) {
                                const copy = { ...prev };
                                delete copy[preset.name];
                                return copy;
                              }
                              return { ...prev, [preset.name]: currentQty - 1 };
                            });
                          }}
                          className="w-6 h-6 rounded-lg bg-white border border-sg-line flex items-center justify-center font-bold text-sg-ink hover:bg-sg-paper text-[12px]"
                          aria-label={`減少 ${preset.name} 數量`}
                        >
                          −
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={99}
                          step={1}
                          data-testid={`supplement-addon-qty-input-${preset.name}`}
                          value={draftVal !== undefined ? draftVal : String(qty)}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === '') {
                              onChangeSupplementAddonDrafts((prev) => ({ ...prev, [preset.name]: '' }));
                              return;
                            }
                            const val = parseInt(raw, 10);
                            if (Number.isNaN(val)) return;
                            clearAddonDraft(preset.name);
                            onChangeSelectedAddons((prev) => {
                              if (val <= 0) {
                                const copy = { ...prev };
                                delete copy[preset.name];
                                return copy;
                              }
                              return { ...prev, [preset.name]: Math.min(99, val) };
                            });
                          }}
                          onBlur={() => clearAddonDraft(preset.name)}
                          aria-label={`${preset.name} 數量`}
                          className="w-9 h-6 rounded-lg bg-white border border-sg-line text-center font-bold text-[12px] font-num focus:outline-none focus:border-sg-brown [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                        <button
                          type="button"
                          disabled={qty >= 99}
                          onClick={() => {
                            clearAddonDraft(preset.name);
                            onChangeSelectedAddons((prev) => ({
                              ...prev,
                              [preset.name]: Math.min(99, (prev[preset.name] || 0) + 1)
                            }));
                          }}
                          className="w-6 h-6 rounded-lg bg-white border border-sg-line flex items-center justify-center font-bold text-sg-ink hover:bg-sg-paper disabled:opacity-40 text-[12px]"
                          aria-label={`增加 ${preset.name} 數量`}
                        >
                          +
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onChangeSelectedAddons((prev) => ({ ...prev, [preset.name]: 1 }))}
                        className="px-2 py-1 rounded-lg border border-sg-line bg-white hover:bg-sg-paper text-[11px] font-bold text-sg-ink shrink-0"
                      >
                        +1
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {supplementType === 'hours' && (
          <div className="space-y-2">
            <label className="block text-[12px] font-bold text-sg-ink">加時時數（每 0.5 小時）</label>
            <div className="flex items-center justify-between p-3 bg-white border border-sg-line rounded-xl">
              <div className="flex items-center border border-sg-line rounded-xl bg-sg-paper/40 overflow-hidden">
                <button
                  type="button"
                  data-testid="hours-decrement-btn"
                  onClick={() => onChangeExtraHours((prev) => Math.max(0.5, prev - 0.5))}
                  className="w-10 h-10 flex items-center justify-center font-bold text-sg-ink hover:bg-sg-paper active:scale-95 transition"
                >
                  −
                </button>
                <span className="w-20 text-center font-bold text-[14px] text-sg-ink font-num">+{extraHours} 小時</span>
                <button
                  type="button"
                  data-testid="hours-increment-btn"
                  onClick={() => onChangeExtraHours((prev) => prev + 0.5)}
                  className="w-10 h-10 flex items-center justify-center font-bold text-sg-ink hover:bg-sg-paper active:scale-95 transition"
                >
                  +
                </button>
              </div>
              <div className="text-right">
                <span className="text-[11px] text-sg-muted block">單價 NT${hourlyRate}/h</span>
                <span className="text-[17px] font-bold text-sg-ink font-num">NT${hoursAmount}</span>
              </div>
            </div>
          </div>
        )}

        {supplementType === 'unlimited_diff' && (
          <div className="space-y-2">
            <label className="block text-[12px] font-bold text-sg-ink">改成不限時差額計算</label>
            <div className="p-3.5 bg-white border border-sg-line rounded-xl text-[13px] font-bold text-sg-ink text-center">
              不限時 NT${unlimitedPrice} − 已付入場 NT${personPaidEntry} = NT${diffAmount}
            </div>
          </div>
        )}

        {supplementType === 'other' && (
          <div className="space-y-3">
            <div>
              <label className="block text-[12px] font-bold text-sg-ink mb-1">補收項目說明</label>
              <input
                type="text"
                value={actionItemLabel}
                onChange={(e) => onChangeActionItemLabel(e.target.value)}
                placeholder="請輸入項目名稱..."
                className="w-full px-3 py-2 rounded-xl border border-sg-line text-[13px]"
              />
            </div>
            <MoneyInput label="補收金額" value={actionAmount} onChange={onChangeActionAmount} />
          </div>
        )}

        {supplementMethod === 'cash' && (
          <div data-testid="supplement-cashpad">
            <CashPad
              dueAmount={currentSupplementAmount}
              cashReceived={supplementCashReceived || currentSupplementAmount}
              onChange={onChangeSupplementCashReceived}
            />
          </div>
        )}

        <div className="p-3 bg-sg-paper/60 border border-sg-line rounded-xl space-y-1.5 text-[13px]">
          <div className="flex justify-between text-sg-muted"><span>已付 NT${supplementPersonPaid}</span></div>
          <div className="flex justify-between text-sg-ink font-medium"><span>補收 {supplementDetailDesc}</span></div>
          <div className="pt-1.5 border-t border-sg-line flex justify-between font-bold text-sg-ink">
            <span>第 {supplementTarget.person_no} 位合計 NT${combinedPersonTotal}</span>
          </div>
        </div>
      </div>
    </ResponsivePanel>
  );
}
