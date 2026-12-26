import { formatTimerHMM, formatBillingHours } from '@shared/time.js';
import type { BillingPricingSnapshot, BillDraft, ComputedPersonBill } from '@shared/types/billing.js';
import type { PersonHoursData } from './checkoutTypes';
import { isPersonUnlimitedMode } from './checkoutTypes';

const OVERTIME_OPTIONS = [0, 0.5, 1, 1.5, 2, 2.5];

export interface CheckoutHoursControlProps {
  person: ComputedPersonBill;
  draftState: BillDraft | null;
  pricing?: BillingPricingSnapshot;
  getPersonHoursData: (p: ComputedPersonBill) => PersonHoursData;
  onIntHoursChange: (personNo: number, delta: number) => void;
  onOvertimeChipClick: (personNo: number, chipVal: number) => void;
  onResetToAuto: (personNo: number) => void;
}

export function CheckoutHoursControl({
  person: p,
  draftState,
  pricing,
  getPersonHoursData,
  onIntHoursChange,
  onOvertimeChipClick,
  onResetToAuto
}: CheckoutHoursControlProps) {
  const isFrozen = p.is_frozen;
  const isUnl = isPersonUnlimitedMode(p, draftState);
  if (isUnl) {
    return (
      <div className="font-bold text-sg-ink text-[12px] sm:text-[13px]">
        不限時 NT${pricing?.unlimited ?? 750}
      </div>
    );
  }
  if (isFrozen) {
    return <span className="font-bold text-[12px] sm:text-[13px]">{formatBillingHours(p.entry?.hours || 0)}</span>;
  }

  const { bookedHours, intHours, overtimeChip, hasOverride, totalHours, actualMinutes, pausedMinutes } =
    getPersonHoursData(p);
  const entryAmount = p.entry?.amount ?? 0;

  return (
    <div className="space-y-1.5" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-2">
        <div className="inline-flex items-center gap-1 bg-sg-paper border border-sg-line rounded-lg p-0.5">
          <button
            type="button"
            data-testid={`stepper-minus-${p.person_no}`}
            onClick={() => onIntHoursChange(p.person_no, -1)}
            disabled={intHours <= 1}
            className="w-6 h-6 rounded bg-white hover:bg-sg-paper disabled:opacity-40 flex items-center justify-center font-bold text-sg-ink text-[12px] shadow-xs"
          >
            -
          </button>
          <span
            data-testid={`int-hours-${p.person_no}`}
            className="font-num font-bold text-[12px] sm:text-[13px] px-1 min-w-[20px] text-center"
          >
            {intHours} 小時
          </span>
          <button
            type="button"
            data-testid={`stepper-plus-${p.person_no}`}
            onClick={() => onIntHoursChange(p.person_no, 1)}
            disabled={intHours >= bookedHours + 6}
            className="w-6 h-6 rounded bg-white hover:bg-sg-paper disabled:opacity-40 flex items-center justify-center font-bold text-sg-ink text-[12px] shadow-xs"
          >
            +
          </button>
        </div>

        {hasOverride ? (
          <div className="flex items-center text-[11px]">
            <span className="text-sg-brown font-bold">手動</span>
            <button
              type="button"
              data-testid={`reset-auto-${p.person_no}`}
              onClick={() => onResetToAuto(p.person_no)}
              className="text-sg-brown underline ml-1 hover:opacity-80"
            >
              改回自動
            </button>
          </div>
        ) : (
          <span className="text-[11px] text-sg-muted">自動</span>
        )}
      </div>

      <div className="flex items-center flex-wrap gap-1">
        {OVERTIME_OPTIONS.map((opt) => {
          const isSelected = overtimeChip === opt;
          return (
            <button
              key={opt}
              type="button"
              data-testid={`ot-chip-${p.person_no}-${opt}`}
              onClick={() => onOvertimeChipClick(p.person_no, opt)}
              className={`px-1.5 py-0.5 rounded text-[11px] font-bold transition select-none ${
                isSelected
                  ? 'bg-sg-brown text-white'
                  : 'bg-sg-paper hover:bg-sg-line text-sg-ink border border-sg-line/60'
              }`}
            >
              +{opt}
            </button>
          );
        })}
      </div>

      <div data-testid={`hours-summary-${p.person_no}`} className="text-[11px] text-sg-muted font-medium">
        共 {totalHours} 小時 · NT${entryAmount}
      </div>
      {actualMinutes != null && (
        <div data-testid={`hours-timer-${p.person_no}`} className="text-[11px] text-sg-muted">
          計時 {formatTimerHMM(actualMinutes)}{pausedMinutes > 0 ? `（已扣暫停 ${pausedMinutes} 分）` : ''}
        </div>
      )}
    </div>
  );
}
