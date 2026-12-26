import { Lock } from 'lucide-react';
import type { ActiveAfterPaymentBoard, ComputedPersonBill } from '@shared/types/billing.js';

export interface SplitPersonRowProps {
  person: ComputedPersonBill;
  isSelected: boolean;
  canMoneyWrite: boolean;
  onTogglePerson: (personNo: number) => void;
  onOpenSupplement: (person: ComputedPersonBill) => void;
  onOpenRefund: (person: ComputedPersonBill) => void;
  onOpenSettleBoard: (board: ActiveAfterPaymentBoard) => void;
}

export function SplitPersonRow({
  person: p,
  isSelected,
  canMoneyWrite,
  onTogglePerson,
  onOpenSupplement,
  onOpenRefund,
  onOpenSettleBoard
}: SplitPersonRowProps) {
  const isPaid = Boolean(p.paid || p.is_paid || p.is_frozen);
  const hoursVal = p.entry?.hours ?? p.hours ?? 2;

  if (isPaid) {
    return (
      <div className="p-3 rounded-2xl bg-sg-paper/60 border border-sg-line space-y-1.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Lock className="w-4 h-4 text-sg-muted flex-shrink-0" />
            <div>
              <div className="text-[13px] font-bold text-sg-ink">
                第 {p.person_no} 位 ({p.seat_code || '未帶位'})
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] text-sg-sage-ink font-bold">已結清 NT${p.total}</span>
                {(p.pending_supplement ?? 0) > 0 && (
                  <span
                    data-testid={`pending-supplement-badge-${p.person_no}`}
                    className="text-[10px] font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded border border-amber-300"
                  >
                    待補收 NT${p.pending_supplement}
                  </span>
                )}
                {(p.active_after_payment_boards || []).map((ab) => (
                  <span
                    key={ab.unit_group}
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200"
                  >
                    智能板加租（使用中）
                    <button
                      type="button"
                      data-testid={`split-settle-board-now-btn-${ab.unit_group}`}
                      onClick={() => onOpenSettleBoard(ab)}
                      className="px-1.5 py-0.2 bg-sg-brown text-white rounded hover:bg-sg-brown-dark transition cursor-pointer"
                    >
                      現在結算
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="split-person-supplement-btn"
              onClick={() => onOpenSupplement(p)}
              className="px-2.5 py-1 rounded-xl text-[12px] font-bold border border-sg-line bg-white hover:bg-sg-paper"
            >
              補收
            </button>
            {canMoneyWrite ? (
              <button
                type="button"
                data-testid="split-person-refund-btn"
                onClick={() => onOpenRefund(p)}
                className="px-2.5 py-1 rounded-xl text-[12px] font-bold border border-sg-line bg-white hover:bg-sg-paper text-sg-danger"
              >
                退款
              </button>
            ) : (
              <span className="text-[11px] text-sg-muted">退款與作廢需要帳務或預約權限</span>
            )}
          </div>
        </div>
        <div className="text-[11px] text-sg-muted pl-6">
          第 {p.person_no} 位已付，不能直接改時數。要調整請按「補收」
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid={`split-person-card-${p.person_no}`}
      onClick={() => onTogglePerson(p.person_no)}
      className={`p-3 rounded-2xl border flex items-center justify-between cursor-pointer transition select-none ${
        isSelected ? 'bg-sg-brown-soft border-sg-brown' : 'bg-white border-sg-line hover:border-sg-muted'
      }`}
    >
      <div className="flex items-center gap-3">
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => {}}
          className="w-4 h-4 rounded text-sg-brown focus:ring-sg-brown pointer-events-none"
        />
        <div>
          <div className="text-[13px] font-bold text-sg-ink">
            第 {p.person_no} 位 ({p.seat_code || '未帶位'})
          </div>
          <div className="text-[12px] text-sg-muted">
            時數 {hoursVal} 小時 · 應付 NT${p.total || 0}
          </div>
        </div>
      </div>
    </div>
  );
}
