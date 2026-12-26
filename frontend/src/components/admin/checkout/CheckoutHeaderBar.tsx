import { X, AlertTriangle, Ticket, Monitor } from 'lucide-react';
import StatusPill from '../StatusPill';
import { bookingDurationText } from '../../../utils/admin/floorSelectors';
import type { BillingPricingSnapshot, BillingStatusInfo } from '@shared/types/billing.js';
import type { CheckoutBookingView, SyncStatus } from './checkoutTypes';

export interface CheckoutHeaderBarProps {
  booking: CheckoutBookingView;
  bookingRef: string;
  personsCount: number;
  currentStatusCode: string;
  currentStatusLabel?: string;
  statusInfo: Partial<BillingStatusInfo>;
  displaySyncEnabled: boolean;
  onToggleDisplaySync: (checked: boolean) => void;
  syncStatus: SyncStatus;
  onFlushDraft: () => void;
  onOpenPassCenter: () => void;
  onClose: () => void;
  draftConflictMsg: string | null;
}

export function CheckoutHeaderBar({
  booking,
  bookingRef,
  personsCount,
  currentStatusCode,
  currentStatusLabel,
  statusInfo,
  displaySyncEnabled,
  onToggleDisplaySync,
  syncStatus,
  onFlushDraft,
  onOpenPassCenter,
  onClose,
  draftConflictMsg
}: CheckoutHeaderBarProps) {
  return (
    <>
      <div className="px-4 sm:px-5 py-3 sm:py-4 border-b border-sg-line flex items-center justify-between bg-sg-paper/40">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <h2 className="text-[15px] sm:text-[17px] font-bold text-sg-ink truncate">
            結帳 · {booking.customer_name || (booking.is_walk_in && !booking.customer_name ? '現場客人' : (booking.name || '現場客人'))} {booking.pax || personsCount} 位
          </h2>
          <span className="font-mono text-[11px] sm:text-[12px] bg-sg-paper px-2 py-0.5 rounded-lg border border-sg-line text-sg-muted whitespace-nowrap flex-shrink-0">
            {booking.ref_display || bookingRef}
          </span>
          <StatusPill data-testid="workbench-status-pill" status={currentStatusCode} label={currentStatusLabel} className="inline-flex flex-shrink-0" />
          {statusInfo.tags?.map((t) => (
            <StatusPill key={t.code} status={t.code} label={t.label} className="inline-flex flex-shrink-0" />
          ))}
        </div>

        <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
          <label
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-sg-line bg-white text-[12px] font-bold text-sg-ink cursor-pointer select-none whitespace-nowrap"
            title="同步顯示明細與付款方式到櫃檯店內顯示屏"
          >
            <input
              type="checkbox"
              data-testid="checkout-display-sync-toggle"
              checked={displaySyncEnabled}
              onChange={(e) => onToggleDisplaySync(e.target.checked)}
              className="w-3.5 h-3.5 accent-sg-brown rounded"
            />
            <Monitor className="w-3.5 h-3.5 text-sg-brown" />
            <span className="hidden sm:inline">同步到店內顯示屏</span>
          </label>
          <div data-testid="workbench-header-sync-status" className="text-[12px] font-medium flex items-center gap-1.5">
            {syncStatus === 'unsynced' && <span className="text-sg-muted">尚未同步</span>}
            {syncStatus === 'syncing' && <span className="text-sg-brown animate-pulse">同步中…</span>}
            {syncStatus === 'synced' && <span className="text-sg-sage-ink font-bold">已同步</span>}
            {syncStatus === 'error' && (
              <button
                type="button"
                onClick={onFlushDraft}
                className="text-sg-danger hover:underline font-bold"
              >
                同步失敗，重試
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenPassCenter}
            className="hidden md:flex text-[13px] font-bold text-sg-brown hover:text-sg-brown-hover hover:underline items-center gap-1 whitespace-nowrap"
          >
            <Ticket className="w-4 h-4" />
            卡券中心
          </button>
          <button
            type="button"
            onClick={onClose}
            data-testid="workbench-close-btn"
            aria-label="關閉結帳"
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-sg-paper text-sg-muted hover:text-sg-ink"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {draftConflictMsg && (
        <div className="bg-sg-honey-soft text-sg-honey px-4 py-2 text-[12px] font-bold flex items-center gap-2 border-b border-sg-line">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          <span>{draftConflictMsg}</span>
        </div>
      )}
    </>
  );
}

export function CheckoutInfoBar({
  booking,
  pricing
}: {
  booking: CheckoutBookingView;
  pricing: BillingPricingSnapshot;
}) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-2xl bg-sg-paper/50 border border-sg-line text-[12px]">
      <div>
        <span className="text-sg-muted block">預約時段</span>
        <span className="font-bold text-sg-ink">{bookingDurationText(booking)}</span>
      </div>
      <div>
        <span className="text-sg-muted block">報到紀錄</span>
        <span className="font-bold text-sg-ink">
          {booking.checked_in_at
            ? new Date(booking.checked_in_at).toLocaleTimeString('zh-TW', {
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
                timeZone: 'Asia/Taipei'
              })
            : '未報到'}
          {booking.checked_in_by ? ` · ${booking.checked_in_by}` : ''}
        </span>
      </div>
      <div>
        <span className="text-sg-muted block">分配座位</span>
        <span className="font-bold text-sg-ink">
          {booking.assigned_seats?.length ? booking.assigned_seats.join('、') : '未排座'}
        </span>
      </div>
      <div>
        <span className="text-sg-muted block">計費牌告</span>
        <span className="font-bold text-sg-ink">
          {(pricing.day_type === 'weekend' || pricing.is_weekend) ? '假日' : '平日'} NT${pricing.hourly} ／時 · 封頂 NT${pricing.unlimited}
        </span>
      </div>
    </div>
  );
}
