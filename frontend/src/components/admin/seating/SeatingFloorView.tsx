import { AlertTriangle } from 'lucide-react';
import Button from '../../customer/Button';
import FloorPlan from '../floor/FloorPlan';
import TableCard from '../floor/TableCard';
import AlertList from '../floor/AlertList';
import { displayBoardName } from '@shared/billing.js';
import { bookingTimeRange, formatElapsedText } from '../../../utils/admin/floorSelectors';
import { FLOOR_OFFLINE_MSG } from '../../../contexts/FloorOfflineContext';
import type {
  FloorAlert,
  FloorBoardUsage,
  FloorLayout,
  FloorLiveBooking,
  FloorSeat,
  FloorTable
} from '@shared/types/floor.js';
import type { SeatingFilterMode, WaitSlotItem, ZoneTableGroup } from './seatingTypes';

export interface SeatingFloorViewProps {
  slotChips: string[];
  selectedSlot: string;
  onSelectSlot: (slot: string) => void;
  isSlotSelected: boolean;
  layout: Partial<FloorLayout>;
  seatStatesMap: Record<string, unknown>;
  onSeatClick: (seat: FloorSeat) => void;
  filterMode: SeatingFilterMode;
  alerts: FloorAlert[];
  waitPax: number;
  waitSlots: WaitSlotItem[];
  onOpenCheckIn: (booking: FloorLiveBooking) => void;
  getServerNow: () => Date;
  filteredZoneGroupedTables: ZoneTableGroup[];
  onOpenTablePanel: (table: FloorTable) => void;
  flashingTableId: number | null;
  floorOffline: boolean;
  onSelectAlert: (al: FloorAlert) => void;
  onMarkNoShow: (bookingRef: string) => void;
  onMarkLeftAll: (bookingRef: string) => void;
  boardUsage: FloorBoardUsage[];
  checkedInBookings: FloorLiveBooking[];
  pendingBookings: FloorLiveBooking[];
  onOpenTimer: (booking: FloorLiveBooking) => void;
}

export function SeatingFloorView(props: SeatingFloorViewProps) {
  const renderWaitSlotCard = (ws: WaitSlotItem, isMobile: boolean) => {
    const padCls = isMobile ? 'p-3 rounded-2xl min-h-[72px]' : 'p-2.5 rounded-xl min-h-[64px]';
    if (ws.occupied && ws.booking) {
      const tm = ws.person?.timer || ws.person;
      const isPaused = tm ? Boolean(tm.paused_at && !tm.timer_ended_at) : false;
      const elapsedText = ws.person ? formatElapsedText(ws.person, props.getServerNow()) : '';
      return (
        <div
          key={ws.code}
          onClick={() => ws.booking && props.onOpenCheckIn(ws.booking)}
          className={`${padCls} border border-sg-brown ${isMobile ? 'bg-sg-paper/40' : 'bg-white shadow-2xs'} cursor-pointer hover:border-sg-brown transition text-left flex flex-col justify-between`}
        >
          <div className="flex items-center justify-between">
            <span className={`${isMobile ? 'text-[12px]' : 'text-[11px]'} font-bold text-sg-ink`}>{ws.label}</span>
            <span className={`${isMobile ? 'text-[10px] px-1.5' : 'text-[9px] px-1'} py-0.5 rounded bg-sg-brown text-white font-bold`}>帶位</span>
          </div>
          <div>
            <div className={`${isMobile ? 'text-[13px]' : 'text-[12px]'} font-bold text-sg-ink truncate`}>{ws.booking.name}</div>
            <div className={`${isMobile ? 'text-[11px]' : 'text-[10px]'} text-sg-muted truncate`}>
              {isPaused ? '已暫停' : elapsedText || '等待中'}
            </div>
          </div>
        </div>
      );
    }
    return (
      <div
        key={ws.code}
        className={`${padCls} border border-dashed border-sg-line bg-gray-50/50 text-left flex flex-col justify-between`}
      >
        <span className={`${isMobile ? 'text-[12px]' : 'text-[11px]'} font-medium text-sg-muted`}>{ws.label}</span>
        <span className={`${isMobile ? 'text-[11px]' : 'text-[10px]'} text-sg-muted`}>空置</span>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar -mx-1 px-1">
        <span className="text-[12px] font-bold text-sg-muted shrink-0 mr-1">時段：</span>
        {props.slotChips.map((slot) => (
          <button
            key={slot}
            type="button"
            onClick={() => props.onSelectSlot(slot)}
            className={`px-3 py-1 rounded-2xl text-[12px] font-bold whitespace-nowrap transition border ${
              props.selectedSlot === slot
                ? 'bg-sg-brown text-white border-sg-brown'
                : 'bg-white text-sg-ink border-sg-line hover:border-sg-brown/50'
            }`}
          >
            {slot}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="hidden lg:block lg:col-span-8 bg-white p-4 rounded-3xl border border-sg-line shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-sg-line">
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-bold text-sg-ink">全店座位平面圖</span>
              {props.isSlotSelected && (
                <span className="text-[12px] font-normal text-sg-muted">顯示 {props.selectedSlot} 的座位</span>
              )}
            </div>
            <div className="flex items-center gap-3 text-[11px] text-sg-muted flex-wrap">
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-sg-sage" />計時中</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-sg-peach border border-sg-peach-ink/30" />已結清在座</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-sg-honey" />快到時</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-sg-danger" />超時</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-white border border-sg-brown" />待入座</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-white border border-sg-line" />空位</span>
            </div>
          </div>

          <div className="overflow-x-auto flex justify-center py-2">
            <FloorPlan
              layout={props.layout}
              seatStates={props.seatStatesMap}
              onSeatClick={props.onSeatClick}
              fitContainer={true}
              filterMode={props.filterMode}
              alerts={props.alerts}
              size="full"
            />
          </div>

          <div id="waiting-area-section" className="bg-sg-paper/40 rounded-2xl border border-sg-line p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="font-bold text-[13px] text-sg-ink">等待區 · {props.waitPax} 位 · 不佔座位</div>
              <span className="text-[11px] text-sg-muted">點選入座等待中的客人</span>
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
              {props.waitSlots.map((ws) => renderWaitSlotCard(ws, false))}
            </div>
          </div>
        </div>

        <div className="lg:hidden space-y-5">
          {props.isSlotSelected && (
            <div className="px-1 text-[12px] font-normal text-sg-muted">顯示 {props.selectedSlot} 的座位</div>
          )}
          {props.filteredZoneGroupedTables.length === 0 ? (
            <div className="p-8 text-center bg-white rounded-3xl border border-sg-line text-[13px] text-sg-muted">沒有符合的桌子</div>
          ) : props.filteredZoneGroupedTables.map((group, groupIdx) => (
            <div key={group.zone?.id || 'unzoned'} className="bg-sg-paper/75 border border-sg-line rounded-3xl p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2 px-0.5 text-[13px] font-bold text-sg-ink">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded-full bg-sg-brown text-white text-[12px] font-bold flex items-center justify-center shrink-0 font-num">{groupIdx + 1}</span>
                  <span className="truncate">{group.zone?.name || group.zoneTitle}</span>
                  {group.zone?.note && <span className="text-[12px] text-sg-muted font-normal truncate">{group.zone.note}</span>}
                </div>
                <div className="text-[12px] text-sg-muted shrink-0">
                  使用中 <span className="font-bold text-sg-ink font-num">{group.inUseSeats}</span> / <span className="font-num">{group.totalSeats}</span> 位
                </div>
              </div>
              <div className="space-y-3">
                {group.tables.map((t) => {
                  const tableSeats = (props.layout.seats || []).filter((s) => s.table_id === t.id);
                  return (
                    <TableCard
                      key={t.id}
                      table={t}
                      zoneName={group.zone?.name}
                      seats={tableSeats}
                      seatStates={props.seatStatesMap}
                      onSeatClick={props.onSeatClick}
                      onTableTitleClick={(tbl) => props.onOpenTablePanel(tbl)}
                      className={props.flashingTableId === t.id ? 'sg-flash-peach' : ''}
                    />
                  );
                })}
              </div>
            </div>
          ))}

          <div id="waiting-area-section" className="bg-white rounded-3xl border border-sg-line p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <div className="font-bold text-[14px] text-sg-ink">等待區 · {props.waitPax} 位 · 不佔座位</div>
              <span className="text-[12px] text-sg-muted">點選入座等待中的客人</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {props.waitSlots.map((ws) => renderWaitSlotCard(ws, true))}
            </div>
          </div>

          <div style={{ minHeight: 'calc(100vh - 280px)' }} />
        </div>

        <div className="hidden lg:block lg:col-span-4 space-y-4">
          {props.alerts.length > 0 && (
            <div className="bg-sg-honey-soft/50 p-4 rounded-3xl border border-sg-honey/40 space-y-3">
              <div className="flex items-center gap-2 text-sg-honey font-bold text-[14px]">
                <AlertTriangle className="w-4 h-4" />
                <span>需要注意 ({props.alerts.length})</span>
              </div>
              <AlertList
                alerts={props.alerts}
                disabled={props.floorOffline}
                disabledMessage={FLOOR_OFFLINE_MSG}
                onSelectAlert={props.onSelectAlert}
                onMarkNoShow={props.onMarkNoShow}
                onMarkLeftAll={props.onMarkLeftAll}
              />
            </div>
          )}

          <div className="bg-white p-4 rounded-3xl border border-sg-line shadow-xs space-y-2">
            <h3 className="text-[13px] font-bold text-sg-ink">智能板即時租借</h3>
            <div className="grid grid-cols-3 gap-2 text-center">
              {props.boardUsage.map((bu) => (
                <div key={bu.equipment_id} className="p-2 rounded-xl bg-sg-paper/40 border border-sg-line">
                  <span className="text-[11px] text-sg-muted block">{displayBoardName(bu.name)}</span>
                  <span className="font-bold text-[14px] text-sg-ink font-num">{bu.in_use} / {bu.total}</span>
                </div>
              ))}
            </div>
          </div>

          <div data-testid="seating-active-tables-list" className="bg-white p-4 rounded-3xl border border-sg-line shadow-xs space-y-2.5">
            <h3 className="text-[13px] font-bold text-sg-ink">進行中桌次快選 ({props.checkedInBookings.length})</h3>
            {props.checkedInBookings.length === 0 ? (
              <div className="text-[12px] text-sg-muted py-2 text-center">目前尚無進行中桌次</div>
            ) : (
              <div className="space-y-1.5 max-h-[240px] overflow-y-auto">
                {props.checkedInBookings.map((b) => (
                  <button
                    key={b.booking_ref}
                    type="button"
                    onClick={() => props.onOpenTimer(b)}
                    className="w-full text-left p-2 rounded-xl bg-sg-paper/50 hover:bg-sg-brown-soft/40 border border-sg-line flex items-center justify-between gap-2 text-[12px] transition"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-sg-ink truncate">{b.name} · {b.pax} 位</div>
                      <div className="text-[11px] text-sg-muted font-mono truncate">
                        {(b.assigned_seats || []).join(', ') || '未指定座位'} · {bookingTimeRange(b.start_at, b.end_at)}
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-sg-brown shrink-0">計時／結帳 ›</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white p-4 rounded-3xl border border-sg-line shadow-xs space-y-3">
            <h3 className="text-[13px] font-bold text-sg-ink">待入座顧客 ({props.pendingBookings.length})</h3>
            <div className="space-y-2 max-h-[300px] overflow-y-auto">
              {props.pendingBookings.map((b) => (
                <div key={b.booking_ref} className="p-2.5 rounded-2xl bg-sg-paper/40 border border-sg-line flex items-center justify-between text-[12px]">
                  <div>
                    <div className="font-bold text-sg-ink flex items-center gap-1.5">
                      <span>{b.name} · {b.pax} 位</span>
                      {(b.unseated_count ?? 0) > 0 && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-sg-danger-soft text-sg-danger font-bold">{b.unseated_count} 位未帶位</span>
                      )}
                    </div>
                    <div className="text-sg-muted text-[11px]">{bookingTimeRange(b.start_at, b.end_at)}</div>
                  </div>
                  <Button variant="secondary" size="sm" disabled={props.floorOffline} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined} onClick={() => props.onOpenCheckIn(b)}>
                    帶位
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
