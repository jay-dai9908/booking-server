import { Download } from 'lucide-react';
import Button from '../../customer/Button';
import type { AccountingEventDto } from '../../../api/accounting';
import { formatBookingRef } from '../../../utils/admin/floorSelectors';
import {
  EVENT_CATEGORY_CHIPS,
  EVENT_CATEGORY_LABEL_MAP,
  type EventTargetFilter
} from './accountingTypes';

export interface EventsTabProps {
  events: AccountingEventDto[];
  eventsCursor: string | number | null;
  eventsTotalCount: number;
  loadingEvents: boolean;
  loadingMoreEvents: boolean;
  eventCategoryFilter: string;
  setEventCategoryFilter: (cat: string) => void;
  eventTargetFilter: EventTargetFilter | null;
  setEventTargetFilter: (filter: EventTargetFilter | null) => void;
  onSelectEvent: (ev: AccountingEventDto) => void;
  onDownloadCsv: () => void;
  onLoadMore: (cursor: string | number) => void;
}

export default function EventsTab({
  events,
  eventsCursor,
  eventsTotalCount,
  loadingEvents,
  loadingMoreEvents,
  eventCategoryFilter,
  setEventCategoryFilter,
  eventTargetFilter,
  setEventTargetFilter,
  onSelectEvent,
  onDownloadCsv,
  onLoadMore
}: EventsTabProps) {
  return (
    <div className="space-y-4">
      {/* Category Chips & CSV Button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {EVENT_CATEGORY_CHIPS.map((c) => (
            <button
              key={c.key}
              type="button"
              data-testid={`event-category-chip-${c.key}`}
              onClick={() => setEventCategoryFilter(c.key)}
              className={`px-3 py-1 rounded-2xl text-[12px] font-bold border transition ${
                eventCategoryFilter === c.key
                  ? 'bg-sg-brown text-white border-sg-brown'
                  : 'bg-white text-sg-ink border-sg-line'
              }`}
            >
              {c.label}
            </button>
          ))}
          {eventTargetFilter && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-2xl text-[12px] font-bold bg-sg-amber-soft text-sg-brown border border-sg-brown/30">
              只看對象：{eventTargetFilter.type} / {eventTargetFilter.ref}
              <button
                type="button"
                onClick={() => setEventTargetFilter(null)}
                className="ml-1 text-sg-danger hover:underline"
                title="清除對象篩選"
              >
                ×
              </button>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[12px] text-sg-muted font-bold" data-testid="events-total-count">
            共 {eventsTotalCount} 筆
          </span>
          <Button
            variant="secondary"
            size="sm"
            data-testid="download-events-csv-btn"
            onClick={onDownloadCsv}
            className="whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 mr-1 text-sg-muted" />
            匯出 CSV
          </Button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-3xl border border-sg-line overflow-hidden shadow-xs">
        <table className="w-full text-left border-collapse text-[13px]">
          <thead>
            <tr className="bg-sg-paper/80 border-b border-sg-line text-[12px] text-sg-muted">
              <th className="py-2.5 px-3 font-semibold">時間</th>
              <th className="py-2.5 px-3 font-semibold">誰</th>
              <th className="py-2.5 px-3 font-semibold">訂單</th>
              <th className="py-2.5 px-3 font-semibold">做了什麼</th>
              <th className="py-2.5 px-3 font-semibold text-right">類別</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-sg-line">
            {loadingEvents ? (
              <tr>
                <td colSpan={5} className="py-12 text-center text-sg-muted">載入異動紀錄中...</td>
              </tr>
            ) : events.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-12 text-center text-sg-muted">尚無符合的異動紀錄</td>
              </tr>
            ) : (
              events.map((ev) => {
                const isSensitive =
                  ev.category === 'void' ||
                  ev.category === 'refund' ||
                  ev.category === 'amount' ||
                  ev.category === 'amount_change';
                const timeStr = new Date(ev.created_at).toLocaleTimeString('zh-TW', {
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: false,
                  timeZone: 'Asia/Taipei'
                });

                return (
                  <tr
                    key={ev.id}
                    data-testid={`event-row-${ev.id}`}
                    onClick={() => onSelectEvent(ev)}
                    className={`cursor-pointer transition ${
                      isSensitive ? 'bg-sg-honey-soft/30 hover:bg-sg-honey-soft/50' : 'hover:bg-sg-paper/30'
                    }`}
                  >
                    <td className="py-3 px-3 font-mono text-[12px] text-sg-muted">{timeStr}</td>
                    <td className="py-3 px-3 text-[12px]">
                      <span className="font-bold text-sg-ink block">{ev.staff_name || '門市人員'}</span>
                      <span className="text-[10px] text-sg-muted">{ev.device_label || '裝置'}</span>
                    </td>
                    <td className="py-3 px-3 font-mono text-[12px] text-sg-brown font-bold">
                      {ev.booking_ref ? formatBookingRef(ev.booking_ref) : (ev.target_ref || '-')}
                    </td>
                    <td className="py-3 px-3 text-[13px] text-sg-ink font-medium">
                      {ev.summary}
                      {ev.reason && (
                        <span className="text-[11px] text-sg-muted block">原因：{ev.reason}</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                        ev.category === 'void' ? 'bg-sg-danger-soft text-sg-danger' :
                        ev.category === 'refund' ? 'bg-sg-peach-soft text-sg-peach' :
                        'bg-sg-paper text-sg-muted'
                      }`}>
                        {EVENT_CATEGORY_LABEL_MAP[ev.category] || ev.category}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {eventsCursor && (
        <div className="flex justify-center pt-1">
          <Button
            variant="secondary"
            size="sm"
            data-testid="load-more-events-btn"
            loading={loadingMoreEvents}
            onClick={() => onLoadMore(eventsCursor)}
          >
            載入更多（目前已顯示 {events.length} / {eventsTotalCount} 筆）
          </Button>
        </div>
      )}

      <p className="text-[11px] text-sg-muted text-center">
        每一筆都記錄改之前和改之後的內容，不能刪除；作廢、退款、改金額一定要填原因。
      </p>
    </div>
  );
}
