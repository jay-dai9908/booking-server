import type { Dispatch, SetStateAction } from 'react';
import type { HistoryReservationDto } from '../../../api/history';
import Button from '../Button';
import { Card } from '../Card';
import PrepayTransferCard from '../PrepayTransferCard';
import EntryPassCard from '../EntryPassCard';
import StoreContactCard from '../StoreContactCard';
import { formatMoney } from '../../../utils/customer/format';
import { isSelfEntryCleared } from './historyFormatters';

export interface SelfServiceBookingStatusProps {
  variant: 'detail' | 'list';
  reservation: HistoryReservationDto;
  isToday: boolean;
  customerPhone?: string | null;
  globalSettings?: Record<string, unknown> | null;
  editingPrepayLast5: Record<string, boolean>;
  setEditingPrepayLast5: Dispatch<SetStateAction<Record<string, boolean>>>;
  onRefresh: () => void | Promise<void>;
  onRefreshSilent: () => void | Promise<void>;
  onCopyCompanionGuide: (r: HistoryReservationDto) => void | Promise<void>;
}

export default function SelfServiceBookingStatus({
  variant,
  reservation: r,
  isToday,
  customerPhone,
  globalSettings,
  editingPrepayLast5,
  setEditingPrepayLast5,
  onRefresh,
  onRefreshSilent,
  onCopyCompanionGuide
}: SelfServiceBookingStatusProps) {
  const prepay = r.prepay;
  const ref = r.booking_ref;
  const prepayDue = Number(prepay?.amount_due ?? r.total_amount ?? 0);

  const renderEntryPassCard = () => (
    <EntryPassCard
      bookingRef={ref}
      reservation={r}
      customerPhone={customerPhone}
      globalSettings={globalSettings}
      onCheckInSuccess={onRefresh}
      onRefreshParent={onRefreshSilent}
      onCopyCompanionGuide={onCopyCompanionGuide}
    />
  );

  if (variant === 'detail') {
    return (
      <>
        {r.is_self_service && r.status !== 'cancelled' && prepay && (
          <>
            {isToday &&
              (prepay.status === 'reported_pending_verify' || prepay.status === 'mismatch') && (
                <StoreContactCard
                  urgent
                  title="今天還沒完成對帳，報到機不會開門"
                  message="請先用 LINE 或電話聯絡我們"
                  globalSettings={globalSettings}
                />
              )}
            {prepay.status === 'pending_payment' && (
              <PrepayTransferCard reservation={r} onReported={onRefresh} />
            )}
            {prepay.status === 'reported_pending_verify' && (
              editingPrepayLast5[ref] ? (
                <PrepayTransferCard
                  mode="edit"
                  reservation={r}
                  onReported={async () => {
                    setEditingPrepayLast5((prev) => ({ ...prev, [ref]: false }));
                    await onRefresh();
                  }}
                  onCancelEdit={() => setEditingPrepayLast5((prev) => ({ ...prev, [ref]: false }))}
                />
              ) : (
                <Card data-testid="history-prepay-reported" className="bg-sg-honey-soft border border-sg-honey" gap={6}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[15px] font-bold text-sg-ink">已回報，等店員對帳</div>
                    <Button
                      variant="text"
                      size="sm"
                      data-testid={`edit-prepay-last5-${ref}`}
                      onClick={() => setEditingPrepayLast5((prev) => ({ ...prev, [ref]: true }))}
                      className="text-sg-brown font-bold shrink-0"
                    >
                      修改末五碼
                    </Button>
                  </div>
                  <div className="text-[13.5px] text-sg-ink">
                    帳號末五碼：<span className="font-num font-bold">{prepay.remittance_last5 || '—'}</span>
                  </div>
                  <div className="text-[12.5px] text-sg-muted">
                    對帳完成後會變成「已確認」，也會用 LINE 通知你。
                  </div>
                </Card>
              )
            )}
            {prepay.status === 'mismatch' && (
              <div className="grid gap-2" data-testid="history-prepay-mismatch">
                <PrepayTransferCard mode="edit" reservation={r} onReported={onRefresh} />
                {!isToday && (
                  <StoreContactCard
                    title="匯款金額和預約金額不同"
                    message="請用 LINE 或電話聯絡我們確認"
                    globalSettings={globalSettings}
                  />
                )}
              </div>
            )}
            {prepay.status === 'pay_at_store' && (
              <div className="grid gap-2">
                <Card data-testid="history-prepay-pay-at-store" className="bg-sky-50 border border-sky-200" gap={6}>
                  <div className="text-[15px] font-bold text-sky-900">
                    當天現場現金結帳 · 現場應付現金 {formatMoney(prepayDue)}
                  </div>
                  <div className="text-[14px] font-bold text-sg-ink">
                    當天 {r.self_info?.open_at || ''} 起可進場（免預先匯款）
                  </div>
                  <div className="text-[12.5px] text-sg-muted">
                    {isToday
                      ? '請使用下方進場 QR 或在報到機輸入手機號碼進場，現場由門市人員協助現金結帳。'
                      : `預約 ${r.start_time} 開始，最早可提前 ${r.self_info?.early_minutes ?? 30} 分鐘。進場 QR 到時候會出現在這裡，入店後現場現金結帳。`}
                  </div>
                </Card>
                {isToday && renderEntryPassCard()}
              </div>
            )}
            {prepay.status === 'verified' && (
              isToday ? renderEntryPassCard() : (
                <Card data-testid="history-prepay-verified" className="bg-sg-sage-soft border border-sg-sage/50" gap={6}>
                  <div className="text-[15px] font-bold text-sg-sage-ink">付款已確認</div>
                  <div className="text-[14px] font-bold text-sg-ink">
                    當天 {r.self_info?.open_at || ''} 起可進場
                  </div>
                  <div className="text-[12.5px] text-sg-muted">
                    預約 {r.start_time} 開始，最早可提前 {r.self_info?.early_minutes ?? 30} 分鐘。進場 QR 到時候會出現在這裡。
                  </div>
                </Card>
              )
            )}
          </>
        )}
        {r.is_self_service && r.status !== 'cancelled' && !prepay && isSelfEntryCleared(r) && (
          isToday ? renderEntryPassCard() : (
            <Card data-testid="history-prepay-verified" className="bg-sg-sage-soft border border-sg-sage/50" gap={6}>
              <div className="text-[15px] font-bold text-sg-sage-ink">付款已確認</div>
              <div className="text-[14px] font-bold text-sg-ink">
                當天 {r.self_info?.open_at || ''} 起可進場
              </div>
              <div className="text-[12.5px] text-sg-muted">
                預約 {r.start_time} 開始，最早可提前 {r.self_info?.early_minutes ?? 30} 分鐘。進場 QR 到時候會出現在這裡。
              </div>
            </Card>
          )
        )}
      </>
    );
  }

  // variant === 'list' (mobile upcoming card and desktop right sticky pane)
  return (
    <div className="grid gap-2">
      {isToday && (prepay?.status === 'reported_pending_verify' || prepay?.status === 'mismatch') && (
        <StoreContactCard
          urgent
          title="今天還沒完成對帳，報到機不會開門"
          message="請先用 LINE 或電話聯絡我們"
          globalSettings={globalSettings}
        />
      )}
      {prepay?.status === 'pending_payment' && (
        <PrepayTransferCard reservation={r} onReported={onRefresh} />
      )}
      {prepay?.status === 'reported_pending_verify' && (
        editingPrepayLast5[ref] ? (
          <PrepayTransferCard
            mode="edit"
            reservation={r}
            onReported={async () => {
              setEditingPrepayLast5((prev) => ({ ...prev, [ref]: false }));
              await onRefresh();
            }}
            onCancelEdit={() => setEditingPrepayLast5((prev) => ({ ...prev, [ref]: false }))}
          />
        ) : (
          <div
            data-testid={`list-prepay-reported-${ref}`}
            className="rounded-[12px] border border-sg-honey bg-sg-honey-soft px-3 py-2.5 text-[13px] text-sg-ink grid gap-1"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold">已回報，等店員對帳</div>
              <button
                type="button"
                data-testid={`edit-prepay-last5-${ref}`}
                onClick={() => setEditingPrepayLast5((prev) => ({ ...prev, [ref]: true }))}
                className="text-[12px] font-bold text-sg-brown underline shrink-0"
              >
                修改末五碼
              </button>
            </div>
            <div className="text-[12px] text-sg-muted">
              帳號末五碼 <span className="font-num font-bold text-sg-ink">{prepay.remittance_last5}</span> · 對帳沒完成前，報到機不會開門
            </div>
          </div>
        )
      )}
      {prepay?.status === 'mismatch' && (
        <div data-testid={`list-prepay-mismatch-${ref}`} className="grid gap-2">
          <PrepayTransferCard mode="edit" reservation={r} onReported={onRefresh} />
          {!isToday && (
            <StoreContactCard
              title="匯款金額和預約金額不同"
              message="請用 LINE 或電話聯絡我們確認"
              globalSettings={globalSettings}
            />
          )}
        </div>
      )}
      {prepay?.status === 'pay_at_store' && (
        isToday ? (
          <div
            data-testid={`list-prepay-pay-at-store-${ref}`}
            className="rounded-[12px] border border-sky-200 bg-sky-50 px-3 py-2 text-[13px] text-sky-900 font-bold"
          >
            當天現場現金結帳 · 現場應付現金 {formatMoney(prepayDue)}
          </div>
        ) : (
          <div
            data-testid={`list-prepay-pay-at-store-${ref}`}
            className="rounded-[12px] border border-sky-200 bg-sky-50 px-3 py-2.5 text-[13px] text-sg-ink grid gap-0.5"
          >
            <div className="font-bold text-sky-900">
              當天現場現金結帳 · 現場應付現金 {formatMoney(prepayDue)}
            </div>
            <div className="text-[12px] text-sg-muted">
              免匯款 · 當天 {r.self_info?.open_at || ''} 起可憑進場 QR 或手機號碼報到，現場現金結帳
            </div>
          </div>
        )
      )}
      {!isToday && prepay?.status === 'verified' && (
        <div
          data-testid={`list-prepay-verified-${ref}`}
          className="rounded-[12px] border border-sg-sage/50 bg-sg-sage-soft px-3 py-2.5 text-[13px] text-sg-ink grid gap-0.5"
        >
          <div className="font-bold text-sg-sage-ink">付款已確認 · 當天 {r.self_info?.open_at || ''} 起可進場</div>
          <div className="text-[12px] text-sg-muted">
            預約 {r.start_time} 開始，最早可提前 {r.self_info?.early_minutes ?? 30} 分鐘。進場 QR 到時候會出現在這裡。
          </div>
        </div>
      )}
      {isToday && isSelfEntryCleared(r) && renderEntryPassCard()}
    </div>
  );
}
