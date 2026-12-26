import { Plus, Minus, Trash2 } from 'lucide-react';
import Button from '../../customer/Button';
import type { AddonPresetItem, BillAddonItem, BillDraft, ComputedPersonBill } from '@shared/types/billing.js';
import type { CheckoutBillData } from './checkoutTypes';

export interface CheckoutAddonsCardProps {
  persons: ComputedPersonBill[];
  billData: CheckoutBillData | null;
  draftState: BillDraft | null;
  addonTarget: 'order' | number;
  onChangeAddonTarget: (target: 'order' | number) => void;
  showCustomAddonInput: boolean;
  onToggleCustomAddonInput: () => void;
  customAddonName: string;
  onChangeCustomAddonName: (val: string) => void;
  customAddonPrice: number | string;
  onChangeCustomAddonPrice: (val: string) => void;
  customAddonQty: number | string;
  onChangeCustomAddonQty: (val: string) => void;
  addonQtyDrafts: Record<string, string>;
  onChangeAddonQtyDrafts: (updater: (prev: Record<string, string>) => Record<string, string>) => void;
  getPresetTargetQty: (presetName: string) => number;
  onAddPreset: (preset: Pick<AddonPresetItem, 'name' | 'price'> & { id?: number }, addQty?: number) => void;
  onAddCustomAddon: () => void;
  onUpdateAddonQty: (isOrder: boolean, pNo: number | null, addonKey: string, nextQty: number) => void;
  onRemoveAddon: (isOrder: boolean, pNo: number | null, addonKey: string) => void;
  onOpenAddonManager: () => void;
  onOpenSharedSplitPanel: (addonKey: string) => void;
}

interface AddonListRowProps {
  addon: BillAddonItem;
  addonKey: string;
  scopeTag: string;
  scopeLabel: string;
  isOrder: boolean;
  personNo: number | null;
  isFrozen: boolean;
  paidPersonTag: string | null;
  draftVal: string | undefined;
  onClearDraft: (key: string) => void;
  onSetDraft: (key: string, val: string) => void;
  onUpdateQty: (isOrder: boolean, pNo: number | null, addonKey: string, nextQty: number) => void;
  onRemove: (isOrder: boolean, pNo: number | null, addonKey: string) => void;
  onOpenSplit?: (key: string) => void;
}

function AddonListRow({
  addon: a, addonKey, scopeTag, scopeLabel, isOrder, personNo, isFrozen, paidPersonTag,
  draftVal, onClearDraft, onSetDraft, onUpdateQty, onRemove, onOpenSplit
}: AddonListRowProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-sg-paper/40 border border-sg-line text-[12px]">
      <div className="flex items-center gap-2 flex-wrap min-w-0">
        <span className="font-bold text-sg-ink">{a.name}</span>
        <span className={`px-1.5 py-0.5 rounded text-[10px] whitespace-nowrap ${
          isOrder ? 'bg-sg-paper border border-sg-line text-sg-muted' : 'bg-sg-brown-soft text-sg-brown font-bold'
        }`}>
          {scopeLabel}
        </span>
        {paidPersonTag && (
          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-bold whitespace-nowrap">
            {paidPersonTag}
          </span>
        )}
        <span className="font-num text-sg-muted whitespace-nowrap">
          NT${a.price} × {a.qty} = <strong className="text-sg-ink">NT${a.price * a.qty}</strong>
        </span>
      </div>
      <div className="flex items-center gap-1.5 ml-auto shrink-0">
        <div className="inline-flex items-center rounded-lg border border-sg-line bg-white overflow-hidden">
          <button
            type="button" disabled={isFrozen} data-testid={`addon-qty-minus-${scopeTag}-${a.name}`}
            onClick={() => onUpdateQty(isOrder, personNo, addonKey, (Number(a.qty) || 1) - 1)}
            className="w-7 h-7 flex items-center justify-center text-sg-ink hover:bg-sg-paper disabled:opacity-40 transition"
            aria-label={`減少 ${a.name} 數量`}
          >
            <Minus className="w-3 h-3" />
          </button>
          <input
            type="number" min={0} max={99} step={1} disabled={isFrozen}
            data-testid={`addon-qty-input-${scopeTag}-${a.name}`}
            value={draftVal !== undefined ? draftVal : String(a.qty)}
            onChange={(e) => {
              const raw = e.target.value;
              if (raw === '') { onSetDraft(addonKey, ''); return; }
              const num = parseInt(raw, 10);
              if (Number.isNaN(num)) return;
              onClearDraft(addonKey);
              onUpdateQty(isOrder, personNo, addonKey, num);
            }}
            onBlur={() => onClearDraft(addonKey)}
            aria-label={`${a.name} 數量`}
            className="w-10 h-7 text-center font-num font-bold text-[12px] border-x border-sg-line disabled:opacity-50 focus:outline-none focus:bg-sg-brown-soft/40 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
          <button
            type="button" disabled={isFrozen || (Number(a.qty) || 1) >= 99}
            data-testid={`addon-qty-plus-${scopeTag}-${a.name}`}
            onClick={() => onUpdateQty(isOrder, personNo, addonKey, (Number(a.qty) || 1) + 1)}
            className="w-7 h-7 flex items-center justify-center text-sg-ink hover:bg-sg-paper disabled:opacity-40 transition"
            aria-label={`增加 ${a.name} 數量`}
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>
        {isOrder && onOpenSplit && (
          <button
            type="button" data-testid="open-shared-split-panel-btn-workbench"
            onClick={() => onOpenSplit(addonKey)}
            className="px-2 py-1 rounded-lg text-[11px] font-bold text-sg-brown bg-sg-brown-soft hover:bg-sg-brown/20 transition cursor-pointer whitespace-nowrap"
          >
            改分攤
          </button>
        )}
        <button
          type="button" disabled={isFrozen}
          onClick={() => onRemove(isOrder, personNo, addonKey)}
          className="text-sg-danger hover:opacity-80 disabled:opacity-40 p-1"
          aria-label={`移除 ${a.name}`}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export function CheckoutAddonsCard({
  persons, billData, draftState, addonTarget, onChangeAddonTarget, showCustomAddonInput, onToggleCustomAddonInput,
  customAddonName, onChangeCustomAddonName, customAddonPrice, onChangeCustomAddonPrice, customAddonQty,
  onChangeCustomAddonQty, addonQtyDrafts, onChangeAddonQtyDrafts, getPresetTargetQty, onAddPreset,
  onAddCustomAddon, onUpdateAddonQty, onRemoveAddon, onOpenAddonManager, onOpenSharedSplitPanel
}: CheckoutAddonsCardProps) {
  const clearQtyDraft = (key: string) => {
    onChangeAddonQtyDrafts((prev) => {
      if (!(key in prev)) return prev;
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
  };
  const setQtyDraft = (key: string, val: string) => onChangeAddonQtyDrafts((prev) => ({ ...prev, [key]: val }));
  const firstPaidPerson = (billData?.bill?.persons || []).find((p) => p.paid || p.is_paid || p.is_frozen);
  const paidPersonTag = firstPaidPerson ? `第 ${firstPaidPerson.person_no} 位付款後才加` : '付款後才加';

  return (
    <div className="space-y-3 p-4 rounded-2xl border border-sg-line bg-white shadow-sm">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2.5">
          <h3 className="text-[14px] font-bold text-sg-ink">吊飾、周邊與代燙加購</h3>
          <button
            type="button" data-testid="manage-addon-items-link" onClick={onOpenAddonManager}
            className="text-[12px] font-bold text-sg-brown hover:text-sg-brown-dark hover:underline cursor-pointer"
          >
            管理品項
          </button>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[12px] text-sg-muted">加購對象：</span>
          <button
            type="button" onClick={() => onChangeAddonTarget('order')}
            className={`px-2.5 py-1 rounded-xl text-[12px] font-bold border transition ${
              addonTarget === 'order' ? 'bg-sg-brown text-white border-sg-brown' : 'bg-sg-paper text-sg-ink border-sg-line'
            }`}
          >
            整單共同
          </button>
          {persons.map((p) => (
            <button
              key={p.person_no} type="button" onClick={() => onChangeAddonTarget(p.person_no)}
              className={`px-2.5 py-1 rounded-xl text-[12px] font-bold border transition ${
                addonTarget === p.person_no ? 'bg-sg-brown text-white border-sg-brown' : 'bg-sg-paper text-sg-ink border-sg-line'
              }`}
            >
              第 {p.person_no} 位
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 pt-1">
        {(billData?.addon_presets || []).map((preset) => {
          const targetQty = getPresetTargetQty(preset.name);
          return (
            <button
              key={preset.id || preset.name} data-testid={`addon-preset-${preset.name}`} type="button"
              onClick={() => onAddPreset(preset)}
              className={`px-3 py-1.5 rounded-xl border text-[12px] font-bold text-sg-ink flex items-center gap-1.5 transition ${
                targetQty > 0 ? 'border-sg-brown bg-sg-brown-soft/70 hover:bg-sg-brown-soft' : 'border-sg-line bg-sg-paper/60 hover:bg-sg-brown-soft hover:border-sg-brown'
              }`}
            >
              <Plus className="w-3.5 h-3.5 text-sg-brown" />
              <span>{preset.name}</span>
              <span className="text-sg-muted font-num">NT${preset.price}</span>
              {targetQty > 0 && (
                <span data-testid={`addon-preset-qty-${preset.name}`} className="ml-0.5 px-1.5 py-0.5 rounded-full bg-sg-brown text-white text-[10px] font-black font-num leading-none">
                  ×{targetQty}
                </span>
              )}
            </button>
          );
        })}
        <button
          type="button" onClick={onToggleCustomAddonInput}
          className="px-3 py-1.5 rounded-xl border border-dashed border-sg-line hover:border-sg-brown text-[12px] font-bold text-sg-muted hover:text-sg-brown"
        >
          ＋ 自訂加購
        </button>
      </div>

      {showCustomAddonInput && (
        <div className="flex flex-wrap items-center gap-2 p-3 bg-sg-paper/50 rounded-xl border border-sg-line">
          <input
            type="text" data-testid="custom-addon-name-input" value={customAddonName}
            onChange={(e) => onChangeCustomAddonName(e.target.value)} placeholder="品名，例如：客製燙布貼"
            className="flex-1 min-w-[140px] px-3 py-1.5 rounded-xl border border-sg-line text-[13px] bg-white"
          />
          <input
            type="number" data-testid="custom-addon-price-input" min={0} value={customAddonPrice}
            onChange={(e) => onChangeCustomAddonPrice(e.target.value)} placeholder="單價"
            className="w-24 px-3 py-1.5 rounded-xl border border-sg-line text-[13px] bg-white font-num"
          />
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[12px] font-bold text-sg-muted">數量</span>
            <input
              type="number" data-testid="custom-addon-qty-input" min={1} max={99} step={1} value={customAddonQty}
              onChange={(e) => onChangeCustomAddonQty(e.target.value)}
              className="w-16 px-2 py-1.5 rounded-xl border border-sg-line text-[13px] text-center bg-white font-num font-bold"
            />
          </div>
          <Button variant="primary" size="sm" data-testid="custom-addon-add-btn" onClick={onAddCustomAddon}>加入</Button>
        </div>
      )}

      {((draftState?.order_addons?.length ?? 0) > 0 || persons.some((p) => (p.addons?.length ?? 0) > 0)) && (
        <div className="space-y-1.5 pt-2 border-t border-sg-line">
          <span className="text-[11px] font-bold text-sg-muted uppercase tracking-wider block">已加購項目清單</span>
          {(draftState?.order_addons || []).map((a, idx) => {
            const addonKey = a.key || `order-idx-${idx}`;
            return (
              <AddonListRow
                key={addonKey} addon={a} addonKey={addonKey} scopeTag="order" scopeLabel="整單共同"
                isOrder={true} personNo={null} isFrozen={false}
                paidPersonTag={a.added_after_payment ? paidPersonTag : null}
                draftVal={addonQtyDrafts[addonKey]} onClearDraft={clearQtyDraft} onSetDraft={setQtyDraft}
                onUpdateQty={onUpdateAddonQty} onRemove={onRemoveAddon} onOpenSplit={onOpenSharedSplitPanel}
              />
            );
          })}
          {persons.map((p) =>
            (p.addons || []).map((a, idx) => {
              const addonKey = a.key || `p${p.person_no}-idx-${idx}`;
              return (
                <AddonListRow
                  key={addonKey} addon={a} addonKey={addonKey} scopeTag={`p${p.person_no}`} scopeLabel={`第 ${p.person_no} 位`}
                  isOrder={false} personNo={p.person_no} isFrozen={Boolean(p.is_frozen)} paidPersonTag={null}
                  draftVal={addonQtyDrafts[addonKey]} onClearDraft={clearQtyDraft} onSetDraft={setQtyDraft}
                  onUpdateQty={onUpdateAddonQty} onRemove={onRemoveAddon}
                />
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
