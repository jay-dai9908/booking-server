import {
  Play,
  Pause,
  RotateCcw,
  Plus,
  ArrowRightLeft,
  MessageSquare,
  Lock,
  MoreHorizontal,
  LogOut
} from 'lucide-react';
import ResponsivePanel from '../ResponsivePanel';
import Button from '../../customer/Button';
import { formatTimerHMM, formatTimeHHmm } from '@shared/time.js';
import { bookingDurationText, personElapsedMinutes } from '../../../utils/admin/floorSelectors';
import { FLOOR_OFFLINE_MSG } from '../../../contexts/FloorOfflineContext';
import type { FloorBoardUnit, FloorBookingPerson, FloorLiveBooking } from '@shared/types/floor.js';
import type { MoveSeatModalTargetState } from './seatingTypes';

export interface SeatingTimerSheetProps {
  timerTarget: FloorLiveBooking | null;
  onClose: () => void;
  floorOffline: boolean;
  getServerNow: () => Date;
  personMenuOpen: number | null;
  onTogglePersonMenu: (personNo: number | null) => void;
  onTimerAction: (bookingRef: string, personNos: number[] | 'all', action: string, reason?: string | null) => void;
  onOpenAllLeaveConfirm: () => void;
  onOpenCheckout: (bookingRef: string) => void;
  onSwitchToCheckIn: (booking: FloorLiveBooking) => void;
  onOpenExtendTime: (booking: FloorLiveBooking) => void;
  onOpenAddPerson: (booking: FloorLiveBooking) => void;
  onOpenPausePerson: (person: FloorBookingPerson) => void;
  onOpenMoveSeatModal: (target: MoveSeatModalTargetState) => void;
  onOpenSwapBoard: (args: { booking: FloorLiveBooking; board: FloorBoardUnit | null; personNo: number; seatCode: string | null }) => void;
  onOpenAddBoard: (booking: FloorLiveBooking, personNo: number, person: FloorBookingPerson) => void;
}

export function SeatingTimerSheet(props: SeatingTimerSheetProps) {
  const target = props.timerTarget;

  const renderFooter = () => {
    if (!target) return null;
    const activePersons = (target.persons || []).filter((p) => {
      if (p.status === 'removed') return false;
      const tm = p.timer || p;
      return Boolean(tm.timer_started_at && !tm.timer_ended_at);
    });
    const startablePersons = (target.persons || []).filter((p) => {
      if (p.status === 'removed') return false;
      const tm = p.timer || p;
      const isPaid = Boolean(p.paid || target.is_paid || target.billing?.status === 'paid' || target.billing?.status === 'waived');
      return !tm.timer_started_at && !tm.timer_ended_at && !isPaid;
    });
    const isAllPaused = activePersons.length > 0 && activePersons.every((p) => Boolean(p.timer?.paused_at || p.paused_at));
    const hasActive = activePersons.length > 0;
    const activePersonNos = activePersons.map((p) => p.person_no);

    return (
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          {startablePersons.length > 0 && (
            <Button
              variant="secondary" size="sm" disabled={props.floorOffline} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined}
              data-testid="all-start-timer-btn" onClick={() => props.onTimerAction(target.booking_ref, startablePersons.map((p) => p.person_no), 'start')}
            >
              全組開始計時
            </Button>
          )}
          <Button
            variant="secondary" size="sm" disabled={props.floorOffline || !hasActive} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined}
            onClick={() => props.onTimerAction(target.booking_ref, activePersonNos, isAllPaused ? 'resume' : 'pause', isAllPaused ? null : '全組暫停')}
          >
            {isAllPaused ? '全組繼續' : '全組暫停'}
          </Button>
          <Button
            variant="secondary" size="sm" disabled={props.floorOffline} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined}
            data-testid="all-leave-btn" onClick={props.onOpenAllLeaveConfirm}
          >
            全組離場
          </Button>
        </div>
        <Button
          data-testid="timer-checkout-btn" variant="primary" size="md" disabled={props.floorOffline}
          title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined}
          onClick={() => { const bRef = target.booking_ref; props.onClose(); props.onOpenCheckout(bRef); }}
        >
          結帳
        </Button>
      </div>
    );
  };

  return (
    <ResponsivePanel
      isOpen={Boolean(target)}
      onClose={props.onClose}
      title={`${target?.name} · ${target?.pax} 位`}
      footer={renderFooter()}
    >
      <div className="space-y-4 py-2">
        {target?.needs_seating && (
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-[12px] flex items-center justify-between">
            <div>
              <div className="font-bold">這組還沒帶位，沒有計時紀錄</div>
              <div className="text-[11px] text-amber-700">請先為顧客安排座位以開始計時</div>
            </div>
            <Button
              variant="primary" size="sm" disabled={props.floorOffline} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined}
              onClick={() => { const b = target; props.onClose(); props.onSwitchToCheckIn(b); }}
            >
              帶位並開始計時
            </Button>
          </div>
        )}

        <div className="p-3 rounded-2xl bg-sg-paper/40 border border-sg-line text-[12px] flex items-center justify-between">
          <div className="grid grid-cols-2 gap-2 flex-1">
            <div>
              <span className="text-sg-muted block">預約時段</span>
              <span className="font-bold text-sg-ink">{bookingDurationText(target)}</span>
            </div>
            <div>
              <span className="text-sg-muted block">入座座位</span>
              <span className="font-bold text-sg-ink">
                {(target?.assigned_seats?.length ?? 0) > 0
                  ? (target?.assigned_seats.every((s) => s && s.startsWith('WAIT-')) ? '等待區' : target?.assigned_seats.join('、'))
                  : '未分配'}
              </span>
            </div>
          </div>
          <Button
            variant="secondary" size="sm" disabled={props.floorOffline} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined}
            data-testid="extend-time-btn" onClick={() => target && props.onOpenExtendTime(target)} className="ml-2 whitespace-nowrap font-bold"
          >
            加時
          </Button>
        </div>

        {target?.customer_note && (
          <div className="p-2.5 rounded-xl bg-sg-paper text-sg-brown text-[12px] flex items-start gap-2">
            <MessageSquare className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <div><span className="font-bold block text-[11px]">顧客備註</span><span>{target.customer_note}</span></div>
          </div>
        )}
        {target?.admin_note && (
          <div className="p-2.5 rounded-xl bg-amber-50 text-amber-900 text-[12px] flex items-start gap-2">
            <Lock className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <div><span className="font-bold block text-[11px]">內部備註</span><span>{target.admin_note}</span></div>
          </div>
        )}

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-bold text-sg-ink">每位計時</span>
            <button
              type="button" disabled={props.floorOffline} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined}
              data-testid="add-person-btn" onClick={() => target && props.onOpenAddPerson(target)}
              className="text-[13px] font-bold text-sg-brown hover:underline cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              ＋ 加人
            </button>
          </div>

          {(target?.persons || []).filter((p) => p.status !== 'removed').map((p) => {
            const tm = p.timer || p;
            const isPaidOrWaived = target?.billing?.status === 'paid' || target?.billing?.status === 'waived' || target?.is_paid || Boolean(p.paid);
            const isPaused = Boolean(tm.paused_at && !tm.timer_ended_at);
            const isEnded = Boolean(tm.left_at || (tm.timer_ended_at && !isPaidOrWaived) || target?.attendance === 'completed');
            const hasStarted = Boolean(tm.timer_started_at);
            const elapsedMins = hasStarted ? personElapsedMinutes(p, props.getServerNow()) : 0;
            const seatLabel = p.seat_code ? (p.seat_code.startsWith('WAIT-') ? '等待區' : p.seat_code) : '未帶位';
            const isToday = !target?.start_at || (
              new Date(target.start_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' }) ===
              props.getServerNow().toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' })
            );
            const canRestart = isToday && !isPaidOrWaived;

            const startMs = target?.start_at ? new Date(target.start_at).getTime() : Date.now();
            const effectiveEndIso = target?.billing_end_at || target?.end_at;
            const bookedEndMs = effectiveEndIso ? new Date(effectiveEndIso).getTime() : (startMs + 7200000);
            const nowMs = props.getServerNow().getTime();
            const isOvertime = nowMs > bookedEndMs;
            const totalDurationMs = Math.max(1, Math.max(bookedEndMs, nowMs) - startMs);
            const timerStartedMs = tm.timer_started_at ? new Date(tm.timer_started_at).getTime() : (tm.billing_start_at ? new Date(tm.billing_start_at).getTime() : startMs);
            const timerEndedMs = tm.timer_ended_at ? new Date(tm.timer_ended_at).getTime() : nowMs;
            const playedLeftPercent = hasStarted ? Math.max(0, Math.min(100, ((timerStartedMs - startMs) / totalDurationMs) * 100)) : 0;
            const normalPlayEndMs = Math.min(bookedEndMs, timerEndedMs);
            const playedWidthPercent = hasStarted ? Math.max(0, Math.min(100 - playedLeftPercent, ((normalPlayEndMs - Math.max(timerStartedMs, startMs)) / totalDurationMs) * 100)) : 0;
            const overtimeLeftPercent = (hasStarted && timerEndedMs > bookedEndMs) ? Math.max(0, Math.min(100, ((bookedEndMs - startMs) / totalDurationMs) * 100)) : 0;
            const overtimeWidthPercent = (hasStarted && timerEndedMs > bookedEndMs) ? Math.max(0, Math.min(100 - overtimeLeftPercent, ((timerEndedMs - bookedEndMs) / totalDurationMs) * 100)) : 0;
            const nowLeftPercent = Math.max(0, Math.min(100, ((nowMs - startMs) / totalDurationMs) * 100));

            const pauseSegments: Array<{ left: number; width: number; reason?: string | null }> = [];
            if (Array.isArray(p.pauses) && p.pauses.length > 0) {
              for (const pa of p.pauses) {
                const pStart = new Date(pa.started_at).getTime();
                const pEnd = pa.ended_at ? new Date(pa.ended_at).getTime() : nowMs;
                if (pEnd > startMs && pStart < Math.max(bookedEndMs, nowMs)) {
                  const left = Math.max(0, Math.min(100, ((pStart - startMs) / totalDurationMs) * 100));
                  pauseSegments.push({ left, width: Math.max(1, Math.min(100 - left, ((pEnd - pStart) / totalDurationMs) * 100)), reason: pa.reason });
                }
              }
            } else if (tm.paused_at) {
              const pStart = new Date(tm.paused_at).getTime();
              const left = Math.max(0, Math.min(100, ((pStart - startMs) / totalDurationMs) * 100));
              pauseSegments.push({ left, width: Math.max(1, Math.min(100 - left, ((nowMs - pStart) / totalDurationMs) * 100)), reason: tm.pause_reason });
            }

            let pausedSecs = tm.paused_seconds || 0;
            if (tm.paused_at && !tm.timer_ended_at) pausedSecs += Math.floor((nowMs - new Date(tm.paused_at).getTime()) / 1000);
            const pausedMins = Math.round(pausedSecs / 60);

            const personBoards = (target?.boards || []).filter((b) => {
              if (b.person_no != null) return Number(b.person_no) === Number(p.person_no);
              return (target?.persons || []).length === 1 && Number(p.person_no) === 1;
            });
            const activePersonBoards = personBoards.filter((b) => (b.segments || []).some((s) => !s.end_at && s.ended_reason !== 'person_removed'));
            const primaryBoard = activePersonBoards[0] || null;
            const boardSubBars = personBoards.flatMap((b) => (b.segments || []).map((seg) => {
              const segStart = seg.start_at ? new Date(seg.start_at).getTime() : startMs;
              const segEnd = seg.end_at ? new Date(seg.end_at).getTime() : (seg.planned_end_at ? new Date(seg.planned_end_at).getTime() : bookedEndMs);
              const left = Math.max(0, Math.min(100, ((segStart - startMs) / totalDurationMs) * 100));
              const width = Math.max(2, Math.min(100 - left, ((segEnd - segStart) / totalDurationMs) * 100));
              const sName = (seg.name || '').includes('大板') ? '大板' : ((seg.name || '').includes('中板') ? '中板' : '小板');
              const trStr = `${formatTimeHHmm(segStart)}–${formatTimeHHmm(segEnd)}`;
              const ap = (b.added_after_payment && !seg.end_at) ? '（付款後加租）' : '';
              const apFull = (b.added_after_payment && !seg.end_at) ? '（付款後加租 · 歸還時計算）' : '';
              return { left, width, label: `${sName} ${trStr}${ap}`, fullText: `${seg.name} ${trStr}${apFull}` };
            }));

            const slotEndMs = target?.end_at ? new Date(target.end_at).getTime() : bookedEndMs;
            const bookedMins = Math.round((slotEndMs - startMs) / 60000);
            let billedHours: string | number = Math.max(1, Math.round(bookedMins / 60));
            if (elapsedMins > bookedMins + 10) {
              const totalH = (bookedMins / 60) + (Math.ceil((elapsedMins - bookedMins - 10) / 30) * 0.5);
              billedHours = totalH % 1 === 0 ? totalH.toFixed(0) : totalH.toFixed(1);
            }
            const statusPill = isPaidOrWaived ? { label: '已付', cls: 'bg-sg-sage-soft text-sg-sage-ink' }
              : isEnded ? { label: '已離場', cls: 'bg-gray-100 text-gray-500' }
              : !hasStarted ? { label: '待計時', cls: 'bg-sg-paper text-sg-muted border border-sg-line' }
              : isPaused ? { label: '已暫停', cls: 'bg-amber-100 text-amber-800' }
              : { label: '計時中', cls: 'bg-sg-sage-soft text-sg-sage-ink font-bold' };

            return (
              <div key={p.person_no} className="p-3 sm:p-3.5 rounded-2xl border border-sg-line bg-white space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[14px] text-sg-ink">第 {p.person_no} 位 · {seatLabel}</span>
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${statusPill.cls}`}>{statusPill.label}</span>
                </div>

                <div className="space-y-1">
                  <div data-testid={`person-timeline-bar-${p.person_no}`} className="relative h-6 w-full rounded-xl bg-sg-paper border border-sg-line overflow-hidden">
                    {playedWidthPercent > 0 && <div className="absolute top-0 bottom-0 bg-sg-sage transition-all" style={{ left: `${playedLeftPercent}%`, width: `${playedWidthPercent}%` }} />}
                    {pauseSegments.map((pa, idx) => (
                      <div key={idx} data-testid={`pause-segment-${p.person_no}-${idx}`} className="absolute top-0 bottom-0 z-[2]"
                        style={{ left: `${pa.left}%`, width: `${pa.width}%`, backgroundImage: 'repeating-linear-gradient(45deg, #9ca3af, #9ca3af 4px, #d1d5db 4px, #d1d5db 8px)' }}
                        title={`暫停: ${pa.reason || '暫停'}`} />
                    ))}
                    {overtimeWidthPercent > 0 && <div className="absolute top-0 bottom-0 bg-sg-danger z-[3] transition-all" style={{ left: `${overtimeLeftPercent}%`, width: `${overtimeWidthPercent}%` }} />}
                    {nowLeftPercent >= 0 && nowLeftPercent <= 100 && <div className="absolute top-0 bottom-0 w-[2px] bg-sg-danger z-[10]" style={{ left: `${nowLeftPercent}%` }} title={`現在 ${formatTimeHHmm(nowMs)}`} />}
                  </div>
                  {boardSubBars.length > 0 && (
                    <div data-testid={`board-subbars-${p.person_no}`} className="relative h-5 w-full rounded-lg bg-sg-paper/40 border border-sg-line/60 overflow-hidden">
                      {boardSubBars.map((seg, idx) => (
                        <div key={idx} data-testid={`board-segment-${p.person_no}`} className="absolute top-0 bottom-0 bg-sg-brown-soft text-sg-brown border border-sg-brown/30 rounded flex items-center px-1 text-[11px] font-bold truncate z-[4]"
                          style={{ left: `${seg.left}%`, width: `${seg.width}%` }} title={seg.fullText}><span className="truncate">{seg.label}</span></div>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[12px] text-sg-muted font-num px-0.5">
                    <span>{formatTimeHHmm(startMs)}</span>
                    {isOvertime && <span className="text-sg-danger font-bold">現在 {formatTimeHHmm(nowMs)}</span>}
                    <span>{formatTimeHHmm(bookedEndMs)}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-sg-line/40">
                  <div className="text-[12px] text-sg-muted">
                    {!hasStarted && !isEnded && !isPaidOrWaived ? <span className="font-bold text-sg-muted">待計時</span> : (
                      <><span className="font-bold text-sg-ink">已計 {formatTimerHMM(elapsedMins)}</span><span className="mx-1">·</span><span>收費 {billedHours} 小時</span>{pausedMins > 0 && <span className="text-sg-muted ml-1">（已扣暫停 {pausedMins} 分）</span>}</>
                    )}
                    {props.floorOffline && <span className="text-sg-muted ml-1">（離線）</span>}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!isEnded ? (
                      <>
                        {!hasStarted && !isPaidOrWaived ? (
                          <Button variant="primary" size="sm" disabled={props.floorOffline} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined} data-testid={`person-start-btn-${p.person_no}`} onClick={() => target && props.onTimerAction(target.booking_ref, [p.person_no], 'start')}><Play className="w-3.5 h-3.5 mr-1" />開始計時</Button>
                        ) : hasStarted && !isPaidOrWaived && isPaused ? (
                          <Button variant="secondary" size="sm" disabled={props.floorOffline} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined} onClick={() => target && props.onTimerAction(target.booking_ref, [p.person_no], 'resume')}><Play className="w-3.5 h-3.5 mr-1" />繼續</Button>
                        ) : hasStarted && !isPaidOrWaived ? (
                          <Button variant="secondary" size="sm" disabled={props.floorOffline} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined} onClick={() => props.onOpenPausePerson(p)}><Pause className="w-3.5 h-3.5 mr-1" />暫停</Button>
                        ) : null}

                        <div className="relative">
                          <button type="button" data-testid={`person-more-btn-${p.person_no}`} onClick={(e) => { e.stopPropagation(); props.onTogglePersonMenu(props.personMenuOpen === p.person_no ? null : p.person_no); }} className="p-1.5 rounded-xl border border-sg-line hover:bg-sg-paper text-sg-ink/70 cursor-pointer" title="更多選項"><MoreHorizontal className="w-4 h-4" /></button>
                          {props.personMenuOpen === p.person_no && target && (
                            <div className="absolute right-0 bottom-full mb-1 z-50 bg-white rounded-2xl shadow-xl border border-sg-line py-1 min-w-[130px] space-y-0.5" onClick={(e) => e.stopPropagation()}>
                              <button type="button" disabled={props.floorOffline} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined} data-testid={`person-move-seat-btn-${p.person_no}`}
                                onClick={() => { props.onTogglePersonMenu(null); props.onOpenMoveSeatModal({ booking: target, fromSeat: p.seat_code || null, personNo: p.person_no, isSeatAssign: !p.seat_code || String(p.seat_code).startsWith('WAIT-') }); }}
                                className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-ink hover:bg-sg-paper flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
                                <ArrowRightLeft className="w-3.5 h-3.5 text-sg-muted" />{(!p.seat_code || String(p.seat_code).startsWith('WAIT-')) ? '帶位' : '換位'}
                              </button>
                              {activePersonBoards.length > 0 ? (
                                <button type="button" disabled={props.floorOffline} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined} data-testid={`person-swap-board-btn-${p.person_no}`}
                                  onClick={() => { props.onTogglePersonMenu(null); props.onOpenSwapBoard({ booking: target, board: primaryBoard, personNo: p.person_no, seatCode: p.seat_code }); }}
                                  className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-ink hover:bg-sg-paper flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
                                  <RotateCcw className="w-3.5 h-3.5 text-sg-muted" />換板
                                </button>
                              ) : (
                                <button type="button" disabled={props.floorOffline} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined} data-testid={`person-add-board-btn-${p.person_no}`}
                                  onClick={() => { props.onTogglePersonMenu(null); props.onOpenAddBoard(target, p.person_no, p); }}
                                  className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-ink hover:bg-sg-paper flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
                                  <Plus className="w-3.5 h-3.5 text-sg-muted" />加租智能板
                                </button>
                              )}
                              <button type="button" disabled={props.floorOffline} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined} data-testid={`person-leave-btn-${p.person_no}`}
                                onClick={() => { props.onTogglePersonMenu(null); props.onTimerAction(target.booking_ref, [p.person_no], 'end'); }}
                                className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-danger hover:bg-sg-danger-soft flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
                                <LogOut className="w-3.5 h-3.5" />離場
                              </button>
                            </div>
                          )}
                        </div>
                      </>
                    ) : canRestart ? (
                      <Button variant="secondary" size="sm" disabled={props.floorOffline} title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined} data-testid={`person-restart-btn-${p.person_no}`} onClick={() => target && props.onTimerAction(target.booking_ref, [p.person_no], 'restart')}>
                        <RotateCcw className="w-3.5 h-3.5 mr-1" />取消離場
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {(target?.persons || []).filter((p) => p.status === 'removed').length > 0 && (
          <p data-testid="removed-persons-note" className="text-[12px] text-sg-muted">
            已移除 {(target?.persons || []).filter((p) => p.status === 'removed').length} 位（這位不玩了）
          </p>
        )}
        <p className="text-[12px] text-sg-muted">暫停的時間不計費。結帳時每位的時數會自動帶入，店員可以再修改。</p>
      </div>
    </ResponsivePanel>
  );
}
