import ResponsivePanel from '../ResponsivePanel';
import Button from '../../customer/Button';
import CheckInPanel from '../floor/CheckInPanel';
import SeatActionPanel from '../floor/SeatActionPanel';
import TablePanel from '../floor/TablePanel';
import MoveGroupModal from '../floor/MoveGroupModal';
import { SeatingTimerSheet } from './SeatingTimerSheet';
import { isSeatOccupied } from '../../../utils/admin/floorSelectors';
import type {
  FloorBoardUnit,
  FloorBookingPerson,
  FloorLayout,
  FloorLiveBooking,
  FloorSeat,
  FloorTable
} from '@shared/types/floor.js';
import type {
  MoveSeatModalTargetState,
  SeatActionTargetState,
  SwapConfirmTargetState
} from './seatingTypes';

export interface SeatingActionDrawerProps {
  checkInTarget: FloorLiveBooking | null;
  onCloseCheckIn: () => void;
  activeSeats: FloorSeat[];
  seatStatesMap: Record<string, Record<string, unknown> & { booking?: FloorLiveBooking | null }>;
  layout: Partial<FloorLayout>;
  floorDataLayout: FloorLayout | null;
  showToast: (msg: string) => void;
  refresh: () => Promise<void>;
  timerTarget: FloorLiveBooking | null;
  onCloseTimer: () => void;
  floorOffline: boolean;
  getServerNow: () => Date;
  personMenuOpen: number | null;
  onTogglePersonMenu: (personNo: number | null) => void;
  onTimerAction: (bookingRef: string, personNos: number[] | 'all', action: string, reason?: string | null) => void;
  onOpenAllLeaveConfirm: () => void;
  onOpenCheckout: (bookingRef: string) => void;
  onOpenCheckIn: (booking: FloorLiveBooking) => void;
  onOpenExtendTime: (booking: FloorLiveBooking) => void;
  onOpenAddPerson: (booking: FloorLiveBooking) => void;
  onOpenPausePerson: (person: FloorBookingPerson) => void;
  moveSeatModalTarget: MoveSeatModalTargetState | null;
  onSetMoveSeatModalTarget: (target: MoveSeatModalTargetState | null) => void;
  nextEmptyWaitSeat: string;
  onSeatPerson: (bookingRef: string, personNo: number, seatCode: string) => void;
  onMoveSeat: (bookingRef: string, fromSeat: string | null, toSeat: string, mode?: 'move' | 'swap') => void;
  onOpenSwapConfirm: (target: SwapConfirmTargetState) => void;
  seatActionTarget: SeatActionTargetState | null;
  onSetSeatActionTarget: (target: SeatActionTargetState | null) => void;
  onOpenDetails: (bookingRef: string) => void;
  onBoardPauseToggle: (bookingRef: string, unitGroup: string, isCurrentlyPaused: boolean) => void;
  onBoardReturn: (args: { booking: FloorLiveBooking; board: FloorBoardUnit; personNo: number; seatCode: string | null }) => void;
  onOpenSwapBoard: (args: { booking: FloorLiveBooking; board?: FloorBoardUnit | null; personNo: number; seatCode: string | null }) => void;
  onOpenAddBoard: (booking: FloorLiveBooking, personNo: number, person?: FloorBookingPerson | null) => void;
  onOpenForceAdd: (initialSessionId?: number | null, preselectedSeats?: string[]) => void;
  onRemovePerson: (bookingRef: string, personNo: number) => void;
  selectedTableForPanel: FloorTable | null;
  onSetSelectedTableForPanel: (table: FloorTable | null) => void;
  bookings: FloorLiveBooking[];
  onSetMoveGroupTarget: (booking: FloorLiveBooking | null) => void;
  moveGroupTarget: FloorLiveBooking | null;
}

export function SeatingActionDrawer(props: SeatingActionDrawerProps) {
  return (
    <>
      <CheckInPanel
        isOpen={Boolean(props.checkInTarget)}
        onClose={props.onCloseCheckIn}
        target={props.checkInTarget}
        activeSeats={props.activeSeats}
        seatStatesMap={props.seatStatesMap}
        layout={props.floorDataLayout}
        showToast={props.showToast}
        onSuccess={(data, deferSeating) => {
          props.refresh();
          props.showToast(deferSeating ? '已報到，稍後再帶位' : '已入座，開始計時');
          const displacedList = ((data?.displaced_reservations || data?.displaced || []) as Array<{
            new_seats?: string[];
            to?: string[];
            name?: string;
            start_time?: string;
          }>);
          if (displacedList.length > 0) {
            displacedList.forEach((d, idx) => {
              const newSeatStr = (d.new_seats || d.to || []).join('、');
              const timeStr = d.start_time || '16:00';
              setTimeout(() => {
                props.showToast(`${d.name} ${timeStr} 的預約已改排到 ${newSeatStr}`);
              }, 800 * (idx + 1));
            });
          }
        }}
      />

      <SeatingTimerSheet
        timerTarget={props.timerTarget}
        onClose={props.onCloseTimer}
        floorOffline={props.floorOffline}
        getServerNow={props.getServerNow}
        personMenuOpen={props.personMenuOpen}
        onTogglePersonMenu={props.onTogglePersonMenu}
        onTimerAction={props.onTimerAction}
        onOpenAllLeaveConfirm={props.onOpenAllLeaveConfirm}
        onOpenCheckout={props.onOpenCheckout}
        onSwitchToCheckIn={props.onOpenCheckIn}
        onOpenExtendTime={props.onOpenExtendTime}
        onOpenAddPerson={props.onOpenAddPerson}
        onOpenPausePerson={props.onOpenPausePerson}
        onOpenMoveSeatModal={props.onSetMoveSeatModalTarget}
        onOpenSwapBoard={props.onOpenSwapBoard}
        onOpenAddBoard={props.onOpenAddBoard}
      />

      <ResponsivePanel
        isOpen={Boolean(props.moveSeatModalTarget)}
        onClose={() => props.onSetMoveSeatModalTarget(null)}
        title={props.moveSeatModalTarget?.isSeatAssign ? '為客人帶位' : '更換座位'}
        subtitle={`${props.moveSeatModalTarget?.booking?.name} · 第 ${props.moveSeatModalTarget?.personNo} 位 (${props.moveSeatModalTarget?.fromSeat ? `原座位 ${props.moveSeatModalTarget.fromSeat}` : '未帶位'})`}
      >
        <div className="space-y-4 py-2">
          {!String(props.moveSeatModalTarget?.fromSeat || '').startsWith('WAIT-') && (
            <div className="p-3 rounded-2xl bg-sg-paper/60 border border-sg-line flex items-center justify-between">
              <div>
                <span className="font-bold text-[13px] text-sg-ink block">移至等待區</span>
                <span className="text-[11px] text-sg-muted">不佔座位，暫放候位（指派至 {props.nextEmptyWaitSeat}）</span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const target = props.moveSeatModalTarget;
                  if (!target) return;
                  if (target.isSeatAssign) {
                    props.onSeatPerson(target.booking.booking_ref, target.personNo, props.nextEmptyWaitSeat);
                  } else {
                    props.onMoveSeat(target.booking.booking_ref, target.fromSeat, props.nextEmptyWaitSeat, 'move');
                  }
                }}
              >
                移到等待區
              </Button>
            </div>
          )}

          <div>
            <span className="text-[13px] font-bold text-sg-ink block mb-2">選擇目標實體座位</span>
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
              {props.activeSeats.map((s) => {
                const isCurrent = s.code === props.moveSeatModalTarget?.fromSeat;
                const occupant = props.seatStatesMap[s.code]?.booking;
                const isAssignMode = Boolean(props.moveSeatModalTarget?.isSeatAssign);
                const isOccupiedAny = isSeatOccupied(props.seatStatesMap[s.code]);
                const isOwnGroupSeat = (props.moveSeatModalTarget?.booking?.assigned_seats || []).includes(s.code);
                const isOccupiedOther = isOccupiedAny && occupant?.booking_ref !== props.moveSeatModalTarget?.booking?.booking_ref;
                const isDisabled = isCurrent || (isAssignMode && (isOccupiedAny || isOwnGroupSeat));

                return (
                  <button
                    key={s.code}
                    type="button"
                    data-testid={`move-seat-option-${s.code}`}
                    disabled={isDisabled}
                    onClick={() => {
                      const target = props.moveSeatModalTarget;
                      if (!target) return;
                      if (isAssignMode) {
                        props.onSeatPerson(target.booking.booking_ref, target.personNo, s.code);
                      } else if (isOccupiedOther && occupant) {
                        props.onOpenSwapConfirm({
                          bookingRef: target.booking.booking_ref,
                          fromSeat: target.fromSeat,
                          toSeat: s.code,
                          occupantName: occupant.name
                        });
                      } else {
                        props.onMoveSeat(target.booking.booking_ref, target.fromSeat, s.code, 'move');
                      }
                    }}
                    className={`p-2.5 rounded-xl border text-center transition ${
                      isDisabled
                        ? 'bg-gray-100 text-gray-400 border-sg-line cursor-not-allowed opacity-60'
                        : isOccupiedOther
                          ? 'bg-amber-50/60 border-amber-300 text-amber-900 hover:bg-amber-100'
                          : 'bg-white text-sg-ink border-sg-line hover:border-sg-brown'
                    }`}
                  >
                    <span className="block text-[13px] font-bold font-num">{s.code}</span>
                    <span className="block text-[10px] opacity-80">
                      {isCurrent ? '原位' : isAssignMode && (isOccupiedAny || isOwnGroupSeat) ? '有人' : isOccupiedOther ? '對調' : '空位'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </ResponsivePanel>

      <SeatActionPanel
        isOpen={Boolean(props.seatActionTarget)}
        onClose={() => props.onSetSeatActionTarget(null)}
        target={props.seatActionTarget}
        onCheckout={(bRef) => { props.onSetSeatActionTarget(null); props.onOpenCheckout(bRef); }}
        onDetails={(bRef) => { props.onSetSeatActionTarget(null); props.onOpenDetails(bRef); }}
        onTimerAction={(bRef, personNos, action) => { props.onSetSeatActionTarget(null); props.onTimerAction(bRef, personNos, action); }}
        onMoveSeat={({ booking, fromSeat, personNo, isSeatAssign }) => {
          props.onSetSeatActionTarget(null);
          props.onSetMoveSeatModalTarget({ booking, fromSeat, personNo, isSeatAssign: Boolean(isSeatAssign) });
        }}
        onMoveToWait={(booking, fromSeat) => {
          props.onSetSeatActionTarget(null);
          props.onMoveSeat(booking.booking_ref, fromSeat, props.nextEmptyWaitSeat, 'move');
        }}
        onBoardPauseToggle={props.onBoardPauseToggle}
        onBoardReturn={props.onBoardReturn}
        onBoardSwap={({ booking, board, personNo, seatCode }) => {
          props.onSetSeatActionTarget(null);
          props.onOpenSwapBoard({ booking, board, personNo, seatCode });
        }}
        onAddBoard={(booking, personNo, person) => {
          props.onSetSeatActionTarget(null);
          props.onOpenAddBoard(booking, personNo, (person as FloorBookingPerson | undefined) || null);
        }}
        onExtendTime={(booking) => { props.onSetSeatActionTarget(null); props.onOpenExtendTime(booking); }}
        onForceAdd={() => { props.onSetSeatActionTarget(null); props.onOpenForceAdd(); }}
        onCheckIn={(booking) => { props.onSetSeatActionTarget(null); props.onOpenCheckIn(booking); }}
        onLeave={(bRef, personNo) => { props.onSetSeatActionTarget(null); props.onTimerAction(bRef, [personNo], 'end'); }}
        onRemovePerson={props.onRemovePerson}
        onSupplement={(bRef) => { props.onSetSeatActionTarget(null); props.onOpenCheckout(bRef); }}
        onRefund={(bRef) => { props.onSetSeatActionTarget(null); props.onOpenCheckout(bRef); }}
        serverNow={props.getServerNow()}
      />

      <TablePanel
        isOpen={Boolean(props.selectedTableForPanel)}
        onClose={() => props.onSetSelectedTableForPanel(null)}
        table={props.selectedTableForPanel}
        seats={(props.layout.seats || []).filter((s) => s.table_id === props.selectedTableForPanel?.id)}
        seatStates={props.seatStatesMap}
        bookings={props.bookings}
        onCheckout={(bRef) => { props.onSetSelectedTableForPanel(null); props.onOpenCheckout(bRef); }}
        onDetails={(bRef) => { props.onSetSelectedTableForPanel(null); props.onOpenDetails(bRef); }}
        onCheckIn={(b) => { props.onSetSelectedTableForPanel(null); props.onOpenCheckIn(b); }}
        onExtendTime={(b) => { props.onSetSelectedTableForPanel(null); props.onOpenExtendTime(b); }}
        onMoveGroup={(b) => props.onSetMoveGroupTarget(b)}
        onTimerAction={(bRef, personNos, action) => props.onTimerAction(bRef, personNos, action)}
        onOpenSeatAction={(seat, seatInfo, booking) => {
          props.onSetSelectedTableForPanel(null);
          props.onSetSeatActionTarget({ seat, seatInfo: (seatInfo || {}) as Record<string, unknown>, booking });
        }}
        onMoveSeat={({ booking, fromSeat, personNo, isSeatAssign }) => {
          props.onSetSelectedTableForPanel(null);
          props.onSetMoveSeatModalTarget({ booking, fromSeat, personNo, isSeatAssign: Boolean(isSeatAssign) });
        }}
        onSwapBoard={({ booking, personNo, seatCode }) => {
          props.onSetSelectedTableForPanel(null);
          props.onOpenSwapBoard({ booking, personNo, seatCode });
        }}
        onAddBoard={({ booking, personNo }) => {
          props.onSetSelectedTableForPanel(null);
          props.onOpenAddBoard(booking, personNo);
        }}
        onRemovePerson={props.onRemovePerson}
        onForceAdd={(initialSessionId, preselectedSeats) => {
          props.onSetSelectedTableForPanel(null);
          props.onOpenForceAdd(initialSessionId, preselectedSeats || []);
        }}
        refresh={props.refresh}
        serverNow={props.getServerNow()}
        showToast={props.showToast}
      />

      <MoveGroupModal
        isOpen={Boolean(props.moveGroupTarget)}
        onClose={() => props.onSetMoveGroupTarget(null)}
        booking={props.moveGroupTarget}
        layout={props.layout}
        seatStates={props.seatStatesMap}
        onSuccess={() => { props.refresh(); }}
        showToast={props.showToast}
      />
    </>
  );
}
