import {
  X,
  MoreVertical,
  ChevronDown,
  Search,
  MessageSquare,
  Lock
} from 'lucide-react';
import StatusPill from '../StatusPill';
import Button from '../../customer/Button';
import { formatTimeHHmm } from '@shared/time.js';
import { displayBoardName } from '@shared/billing.js';
import {
  bookingTimeRange,
  groupTimerPill,
  formatOverdueText
} from '../../../utils/admin/floorSelectors';
import { FLOOR_OFFLINE_MSG } from '../../../contexts/FloorOfflineContext';
import type { FloorBoardUsage, FloorLiveBooking } from '@shared/types/floor.js';
import type { ReseatHintRecord, SeatingFilterMode } from './seatingTypes';

export interface SeatingListViewProps {
  boardUsage: FloorBoardUsage[];
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  filterMode: SeatingFilterMode;
  totalFilteredEmptySeats: number;
  emptySeatGroups: Array<{ key: string | number; title: string; seatCodes: string[] }>;
  displayedPending: FloorLiveBooking[];
  displayedCheckedIn: FloorLiveBooking[];
  searchedNoShow: FloorLiveBooking[];
  searchedCompleted: FloorLiveBooking[];
  floorOffline: boolean;
  isSelfServiceDay: boolean;
  getServerNow: () => Date;
  cardMenuBookingRef: string | null;
  onToggleCardMenu: (bookingRef: string | null) => void;
  onOpenCheckIn: (booking: FloorLiveBooking) => void;
  onOpenKioskForBooking: (booking: FloorLiveBooking) => void;
  onOpenDetails: (bookingRef: string) => void;
  onOpenLineMsg: (booking: FloorLiveBooking) => void;
  onOpenExtendTime: (booking: FloorLiveBooking) => void;
  onMarkNoShow: (bookingRef: string) => void;
  onOpenCancelReservation: (booking: FloorLiveBooking) => void;
  onOpenTimer: (booking: FloorLiveBooking) => void;
  onOpenCheckout: (bookingRef: string) => void;
  reseatedHints: Record<string, ReseatHintRecord>;
  onDismissReseatHint: (bookingRef: string) => void;
  isNoShowExpanded: boolean;
  onToggleNoShowExpanded: () => void;
  revertingNoShowRef: string | null;
  onRevertNoShow: (booking: FloorLiveBooking) => void;
  isCompletedExpanded: boolean;
  onToggleCompletedExpanded: () => void;
  onOpenUndoLeave: (booking: FloorLiveBooking) => void;
}

export function SeatingListView(props: SeatingListViewProps) {
  const getArrivalStatus = (startAt: string | undefined) => {
    if (!startAt) return null;
    const nowMs = props.getServerNow().getTime();
    const startMs = new Date(startAt).getTime();
    const diffMins = Math.round((startMs - nowMs) / 60000);
    if (diffMins > 0) {
      return { label: `${diffMins} 分後到`, pillClass: 'bg-sg-paper text-sg-ink border border-sg-line' };
    }
    const overdue = formatOverdueText(Math.abs(diffMins));
    if (!overdue) return { label: '準時到', pillClass: 'bg-sg-paper text-sg-ink border border-sg-line' };
    return {
      label: overdue.text,
      pillClass: overdue.severity === 'danger' ? 'bg-sg-danger-soft text-sg-danger font-bold' : 'bg-sg-honey-soft text-sg-honey font-bold'
    };
  };

  return (
    <div className="space-y-4">
      {props.boardUsage.length > 0 && (
        <div className="lg:hidden bg-sg-paper/80 border border-sg-line px-3.5 py-2 rounded-2xl flex items-center justify-between text-[12px] gap-2">
          <span className="text-sg-muted font-bold whitespace-nowrap shrink-0">智能板租借</span>
          <span className="font-bold text-sg-ink text-right break-words min-w-0">
            {props.boardUsage.map((bu) => `${displayBoardName(bu.name)} ${bu.in_use}/${bu.total}`).join(' · ')}
          </span>
        </div>
      )}

      <div className="relative">
        <Search className="absolute left-3.5 top-2.5 w-4 h-4 text-sg-muted" />
        <input
          type="text"
          value={props.searchQuery}
          onChange={(e) => props.onChangeSearchQuery(e.target.value)}
          placeholder="搜尋姓名、電話、單號或備註..."
          className="w-full pl-9 pr-4 py-2 rounded-2xl border border-sg-line text-[13px] bg-white focus:outline-none focus:border-sg-brown shadow-2xs"
        />
        {props.searchQuery && (
          <button
            type="button"
            onClick={() => props.onChangeSearchQuery('')}
            className="absolute right-3 top-2.5 text-sg-muted hover:text-sg-ink"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {props.filterMode === 'empty' ? (
        <div className="space-y-3" data-testid="list-empty-seats-view">
          <h2 className="text-[14px] font-bold text-sg-ink"><span>空位 {props.totalFilteredEmptySeats} 個</span></h2>
          {props.emptySeatGroups.length === 0 ? (
            <div className="p-8 text-center bg-white rounded-3xl border border-sg-line text-[13px] text-sg-muted">目前沒有空位</div>
          ) : (
            <div className="space-y-3">
              {props.emptySeatGroups.map((grp) => (
                <div key={grp.key} className="bg-white rounded-3xl border border-sg-line p-4 shadow-xs space-y-2.5">
                  <div className="text-[13px] font-bold text-sg-ink">{grp.title} ({grp.seatCodes.length})</div>
                  <div className="flex flex-wrap gap-2">
                    {grp.seatCodes.map((code) => (
                      <span key={code} className="px-2.5 py-1 rounded-xl bg-sg-paper/80 border border-sg-line text-[12px] font-bold text-sg-ink font-num">{code}</span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="space-y-3">
            <h2 className="text-[14px] font-bold text-sg-ink flex items-center justify-between">
              <span>待入座 ({props.displayedPending.length})</span>
            </h2>
            {props.displayedPending.length === 0 ? (
              <div className="p-8 text-center bg-white rounded-3xl border border-sg-line text-[13px] text-sg-muted">
                {props.searchQuery ? '沒有符合搜尋條件的待入座顧客' : '目前沒有待入座的顧客'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {props.displayedPending.map((b, idx) => {
                  const arrival = getArrivalStatus(b.start_at);
                  const timeRangeStr = bookingTimeRange(b.start_at, b.seat_hold_until || b.end_at);
                  const seatsList = b.assigned_seats || [];
                  const isWaitOnly = seatsList.length > 0 && seatsList.every((s) => s && s.startsWith('WAIT-'));
                  const seatText = seatsList.length > 0 ? (isWaitOnly ? '等待區' : seatsList.join('、')) : '未排座';
                  const boardCount = (b.boards || []).length;
                  const boardText = boardCount > 0
                    ? ` · ${(b.boards || []).map((bd) => (bd.segments?.[0]?.name ? displayBoardName(bd.segments[0].name) : '智能板')).join('、')} ×${boardCount}`
                    : '';

                  return (
                    <div key={b.booking_ref} data-booking-ref={b.booking_ref} className="bg-white rounded-3xl border border-sg-line p-4 shadow-xs flex flex-col justify-between space-y-3">
                      <div>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-[15px] text-sg-ink">{b.name}</span>
                            <span className="text-[13px] text-sg-muted">· {b.pax} 位</span>
                            {b.is_self_service && <span className="text-[11px] px-1.5 py-0.5 rounded bg-sg-honey-soft text-sg-honey-ink font-bold">半自助</span>}
                            {isWaitOnly && <span className="text-[11px] px-1.5 py-0.5 rounded bg-sg-brown-soft text-sg-brown font-bold">等待區</span>}
                          </div>
                          {arrival && <span className={`text-[11px] px-2 py-0.5 rounded-lg ${arrival.pillClass}`}>{arrival.label}</span>}
                        </div>
                        <div className="text-[12px] text-sg-muted mt-1 leading-relaxed">{timeRangeStr} · 預定 {seatText}{boardText}</div>
                        {b.customer_note && (
                          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-sg-brown bg-sg-paper/80 px-2 py-1 rounded-xl truncate">
                            <MessageSquare className="w-3.5 h-3.5 flex-shrink-0" /><span className="truncate">{b.customer_note}</span>
                          </div>
                        )}
                        {b.admin_note && (
                          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-amber-900 bg-amber-50 px-2 py-1 rounded-xl truncate">
                            <Lock className="w-3.5 h-3.5 flex-shrink-0" /><span className="truncate">{b.admin_note}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-sg-line">
                        <Button
                          variant={idx === 0 ? 'primary' : 'secondary'} size="sm" disabled={props.floorOffline}
                          title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined} onClick={() => props.onOpenCheckIn(b)}
                        >
                          報到並帶位
                        </Button>
                        <div className="relative">
                          <button
                            type="button" onClick={() => props.onToggleCardMenu(props.cardMenuBookingRef === b.booking_ref ? null : b.booking_ref)}
                            className="p-1.5 rounded-xl hover:bg-sg-paper text-sg-muted hover:text-sg-ink" title="更多操作" aria-label="更多操作"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>
                          {props.cardMenuBookingRef === b.booking_ref && (
                            <div className="absolute right-0 bottom-full mb-1 sm:bottom-auto sm:top-full sm:mt-1 w-36 bg-white border border-sg-line rounded-2xl shadow-lg z-30 py-1 text-[13px] animate-fade-in">
                              {(b.is_self_service || props.isSelfServiceDay) && (
                                <button type="button" data-testid={`check-kiosk-status-btn-${b.booking_ref}`}
                                  onClick={() => { props.onToggleCardMenu(null); props.onOpenKioskForBooking(b); }}
                                  className="w-full text-left px-3 py-1.5 hover:bg-sg-paper text-sg-brown font-bold">查報到狀態</button>
                              )}
                              <button type="button" onClick={() => { props.onToggleCardMenu(null); props.onOpenDetails(b.booking_ref); }} className="w-full text-left px-3 py-1.5 hover:bg-sg-paper text-sg-ink font-medium">訂單詳情</button>
                              <button type="button" disabled={props.floorOffline} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined} onClick={() => { props.onToggleCardMenu(null); props.onOpenLineMsg(b); }} className="w-full text-left px-3 py-1.5 hover:bg-sg-paper text-sg-ink font-medium disabled:opacity-50 disabled:cursor-not-allowed">傳 LINE 訊息</button>
                              <button type="button" disabled={props.floorOffline} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined} onClick={() => { props.onToggleCardMenu(null); props.onOpenExtendTime(b); }} className="w-full text-left px-3 py-1.5 hover:bg-sg-paper text-sg-ink font-medium disabled:opacity-50 disabled:cursor-not-allowed">加時</button>
                              <button type="button" disabled={props.floorOffline} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined} onClick={() => { props.onToggleCardMenu(null); props.onMarkNoShow(b.booking_ref); }} className="w-full text-left px-3 py-1.5 hover:bg-sg-paper text-sg-ink font-medium disabled:opacity-50 disabled:cursor-not-allowed">標記未到</button>
                              <button type="button" disabled={props.floorOffline} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined} onClick={() => { props.onToggleCardMenu(null); props.onOpenCancelReservation(b); }} className="w-full text-left px-3 py-1.5 hover:bg-sg-danger-soft text-sg-danger font-medium disabled:opacity-50 disabled:cursor-not-allowed">取消預約</button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {props.filterMode !== 'pending' && (
            <>
              <div className="space-y-3">
                <h2 className="text-[14px] font-bold text-sg-ink flex items-center justify-between">
                  <span>使用中 ({props.displayedCheckedIn.length})</span>
                </h2>
                {props.displayedCheckedIn.length === 0 ? (
                  <div className="p-8 text-center bg-white rounded-3xl border border-sg-line text-[13px] text-sg-muted">
                    {props.searchQuery ? '沒有符合搜尋條件的使用中顧客' : '目前沒有正在使用中的顧客'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {props.displayedCheckedIn.map((b) => {
                      const timerPill = groupTimerPill(b, props.getServerNow());
                      const seatsList = b.assigned_seats || [];
                      const isWaitOnly = seatsList.length > 0 && seatsList.every((s) => s && s.startsWith('WAIT-'));
                      const seatText = seatsList.length > 0 ? (isWaitOnly ? '等待區' : seatsList.join('、')) : '未帶位';
                      const timeRangeStr = bookingTimeRange(b.start_at, b.seat_hold_until || b.end_at);
                      const seatHoldSuffix = b.seat_hold_until ? `（延伸佔位到 ${formatTimeHHmm(b.seat_hold_until)}）` : '';

                      return (
                        <div key={b.booking_ref} data-booking-ref={b.booking_ref} onClick={() => props.onOpenTimer(b)}
                          className="bg-white rounded-3xl border border-sg-line p-4 shadow-xs flex flex-col justify-between space-y-3 cursor-pointer hover:border-sg-brown transition">
                          <div>
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-[15px] text-sg-ink">{b.name}</span>
                                <span className="text-[13px] text-sg-muted">· {b.pax} 位</span>
                                {b.is_self_service && <span className="text-[11px] px-1.5 py-0.5 rounded bg-sg-honey-soft text-sg-honey-ink font-bold">半自助</span>}
                                {(b.unseated_count ?? 0) > 0 && <span className="text-[11px] px-1.5 py-0.5 rounded bg-sg-danger-soft text-sg-danger font-bold">{b.unseated_count} 位未帶位</span>}
                                {isWaitOnly && <span className="text-[11px] px-1.5 py-0.5 rounded bg-sg-brown-soft text-sg-brown font-bold">等待區</span>}
                              </div>
                              <div className="flex items-center gap-1.5">
                                {timerPill.label === '已結清' ? <StatusPill status="paid" /> : (
                                  <>
                                    <span className={`text-[11px] px-2 py-0.5 rounded-lg ${timerPill.pillClass}`}>
                                      {timerPill.label}{props.floorOffline && <span className="text-sg-muted font-normal">（離線）</span>}
                                    </span>
                                    <StatusPill status={b.billing?.status || 'unpaid'} />
                                  </>
                                )}
                              </div>
                            </div>

                            {props.reseatedHints[b.booking_ref] && (
                              <div data-testid={`reseat-hint-banner-${b.booking_ref}`} className="mt-2 p-2.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-[12px] flex items-center justify-between" onClick={(e) => e.stopPropagation()}>
                                <span className="font-bold">座位已更新：{props.reseatedHints[b.booking_ref].from} → {props.reseatedHints[b.booking_ref].to}</span>
                                <button type="button" data-testid={`dismiss-reseat-hint-${b.booking_ref}`} onClick={(e) => { e.stopPropagation(); props.onDismissReseatHint(b.booking_ref); }} className="px-2.5 py-1 rounded-xl bg-white border border-amber-300 text-amber-900 text-[11px] font-bold hover:bg-amber-100 shadow-xs cursor-pointer">知道了</button>
                              </div>
                            )}

                            {b.needs_seating && (
                              <div className="mt-2 p-2.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-[12px] flex items-center justify-between">
                                <span className="font-bold">這組還沒帶位，沒有計時紀錄</span>
                                <Button variant="primary" size="sm" disabled={props.floorOffline} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined} onClick={(e) => { e.stopPropagation(); props.onOpenCheckIn(b); }}>帶位並開始計時</Button>
                              </div>
                            )}

                            <div className="text-[12px] text-sg-muted mt-1 leading-relaxed">座位 {seatText} · {timeRangeStr}{seatHoldSuffix}</div>
                            {b.customer_note && <div className="mt-2 flex items-center gap-1.5 text-[11px] text-sg-brown bg-sg-paper/80 px-2 py-1 rounded-xl truncate"><MessageSquare className="w-3.5 h-3.5 flex-shrink-0" /><span className="truncate">{b.customer_note}</span></div>}
                            {b.admin_note && <div className="mt-1 flex items-center gap-1.5 text-[11px] text-amber-900 bg-amber-50 px-2 py-1 rounded-xl truncate"><Lock className="w-3.5 h-3.5 flex-shrink-0" /><span className="truncate">{b.admin_note}</span></div>}
                          </div>

                          <div className="flex items-center justify-between pt-2 border-t border-sg-line" onClick={(e) => e.stopPropagation()}>
                            <span className="text-[11px] text-sg-brown font-bold">點擊查看計時明細</span>
                            <Button variant="primary" size="sm" disabled={props.floorOffline} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined} onClick={() => props.onOpenCheckout(b.booking_ref)}>結帳</Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="border border-sg-line rounded-3xl bg-white overflow-hidden shadow-xs" data-testid="no-show-accordion">
                <button type="button" onClick={props.onToggleNoShowExpanded} className="w-full px-5 py-3.5 flex items-center justify-between bg-sg-paper/40 hover:bg-sg-paper/60 text-left transition">
                  <span className="font-bold text-[14px] text-sg-ink">未到 {props.searchedNoShow.length} 組</span>
                  <ChevronDown className={`w-4 h-4 text-sg-muted transition-transform ${props.isNoShowExpanded ? 'rotate-180' : ''}`} />
                </button>
                {props.isNoShowExpanded && (
                  <div className="p-4 divide-y divide-sg-line">
                    {props.searchedNoShow.length === 0 ? <div className="py-4 text-center text-sg-muted text-[13px]">尚無未到紀錄</div> : props.searchedNoShow.map((b) => (
                      <div key={b.booking_ref} data-booking-ref={b.booking_ref} className="py-2.5 flex items-center justify-between text-[13px] gap-2">
                        <div><span className="font-bold text-sg-ink mr-2">{b.name}</span><span className="text-sg-muted">{bookingTimeRange(b.start_at, b.end_at)} · {b.pax} 位</span></div>
                        <Button variant="secondary" size="sm" data-testid={`revert-no-show-btn-${b.booking_ref}`} loading={props.revertingNoShowRef === b.booking_ref} disabled={props.floorOffline || Boolean(props.revertingNoShowRef)} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined} onClick={() => props.onRevertNoShow(b)}>改為報到</Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border border-sg-line rounded-3xl bg-white overflow-hidden shadow-xs">
                <button type="button" onClick={props.onToggleCompletedExpanded} className="w-full px-5 py-3.5 flex items-center justify-between bg-sg-paper/40 hover:bg-sg-paper/60 text-left transition">
                  <span className="font-bold text-[14px] text-sg-ink">已離場 {props.searchedCompleted.length} 組</span>
                  <ChevronDown className={`w-4 h-4 text-sg-muted transition-transform ${props.isCompletedExpanded ? 'rotate-180' : ''}`} />
                </button>
                {props.isCompletedExpanded && (
                  <div className="p-4 divide-y divide-sg-line">
                    {props.searchedCompleted.length === 0 ? <div className="py-4 text-center text-sg-muted text-[13px]">尚無已離場紀錄</div> : props.searchedCompleted.map((b) => {
                      const billingSt = b.billing?.status || 'unpaid';
                      const bDateStr = b.session_date || (b.start_at ? new Date(b.start_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' }) : null);
                      const todayTaipei = props.getServerNow().toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' });
                      const canUndoLeave = billingSt === 'unpaid' && (!bDateStr || bDateStr === todayTaipei);
                      return (
                        <div key={b.booking_ref} data-booking-ref={b.booking_ref} className="py-2.5 flex items-center justify-between text-[13px]">
                          <div><span className="font-bold text-sg-ink mr-2">{b.name}</span><span className="text-sg-muted">{bookingTimeRange(b.start_at, b.end_at)} · {b.pax} 位</span></div>
                          <div className="flex items-center gap-2">
                            <StatusPill status={billingSt} />
                            {canUndoLeave && <Button variant="secondary" size="sm" disabled={props.floorOffline} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined} data-testid={`undo-leave-all-btn-${b.booking_ref}`} onClick={() => props.onOpenUndoLeave(b)}>取消全組離場</Button>}
                            {billingSt !== 'paid' && <Button variant="secondary" size="sm" disabled={props.floorOffline} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined} onClick={() => props.onOpenCheckout(b.booking_ref)}>結帳</Button>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
