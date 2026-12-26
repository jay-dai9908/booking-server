import type { FormEvent } from 'react';
import ResponsivePanel from '../ResponsivePanel';
import ConfirmPanel from '../ConfirmPanel';
import ReasonChips from '../ReasonChips';
import Button from '../../customer/Button';
import KioskQuickPanel from '../floor/KioskQuickPanel';
import CheckoutWorkbench from '../checkout/CheckoutWorkbench';
import ReservationDetailsModal from '../../ReservationDetailsModal';
import ForceAddModal from '../../ForceAddModal';
import ExtendTimeModal from '../../ExtendTimeModal';
import SendLineMessageModal from '../../SendLineMessageModal';
import { formatTimeHHmm } from '@shared/time.js';
import type { FloorBookingPerson, FloorLiveBooking, FloorLiveResponse, FloorSessionSlot } from '@shared/types/floor.js';
import type { SwapConfirmTargetState } from './seatingTypes';

export interface SeatingAuxModalsProps {
  floorOffline: boolean;
  todayStr: string;
  selectedDate: string;
  getServerNow: () => Date;
  sessions: FloorSessionSlot[];
  bookings: FloorLiveBooking[];
  refresh: () => Promise<void>;
  setFloorData: React.Dispatch<React.SetStateAction<FloorLiveResponse | null>>;
  showToast: (msg: string) => void;
  showAllLeaveConfirm: boolean;
  onCloseAllLeaveConfirm: () => void;
  timerTarget: FloorLiveBooking | null;
  onConfirmAllLeave: () => void;
  pausePersonTarget: FloorBookingPerson | null;
  onClosePausePerson: () => void;
  pauseReason: string;
  onChangePauseReason: (val: string) => void;
  onConfirmPausePerson: () => void;
  swapConfirmTarget: SwapConfirmTargetState | null;
  onCloseSwapConfirm: () => void;
  onConfirmSwapSeat: () => void;
  undoLeaveTarget: FloorLiveBooking | null;
  undoLeaveLoading: boolean;
  onCloseUndoLeave: () => void;
  onConfirmUndoLeave: () => void;
  checkoutBookingRef: string | null;
  onCloseCheckout: () => void;
  detailsBookingRef: string | null;
  onCloseDetails: () => void;
  showForceAdd: boolean;
  forceAddInitialSessionId: number | null;
  forceAddPreselectedSeats: string[];
  onCloseForceAdd: () => void;
  onForceAddSuccess: (createdBooking?: FloorLiveBooking | null, isWait?: boolean) => void;
  cancelReservationTarget: FloorLiveBooking | null;
  onCloseCancelReservation: () => void;
  onConfirmCancelReservation: () => void;
  markNoShowTarget: FloorLiveBooking | null;
  markNoShowLoading: boolean;
  onCloseMarkNoShow: () => void;
  onConfirmMarkNoShow: () => void;
  extendReservation: FloorLiveBooking | null;
  onCloseExtendTime: () => void;
  onExtendSuccess: () => void;
  lineMsgReservation: FloorLiveBooking | null;
  onCloseLineMsg: () => void;
  onLineMsgSuccess: () => void;
  showDisplayMsgModal: boolean;
  displayMsgText: string;
  displayMsgError: string;
  displayMsgSending: boolean;
  onCloseDisplayMsgModal: () => void;
  onChangeDisplayMsgText: (val: string) => void;
  onPushDisplayMessage: (e?: FormEvent) => void;
  kioskQuickOpen: boolean;
  kioskQuickInitialBooking: FloorLiveBooking | null;
  onCloseKioskQuick: () => void;
}

export function SeatingAuxModals(props: SeatingAuxModalsProps) {
  return (
    <>
      <ConfirmPanel
        isOpen={props.showAllLeaveConfirm}
        onClose={props.onCloseAllLeaveConfirm}
        onConfirm={props.onConfirmAllLeave}
        title="全組離場？"
        message="計時會停止，座位釋出。"
        confirmText="全組離場"
        cancelText="先不要"
      />

      <ConfirmPanel
        isOpen={Boolean(props.pausePersonTarget)}
        onClose={props.onClosePausePerson}
        onConfirm={props.onConfirmPausePerson}
        title={`暫停第 ${props.pausePersonTarget?.person_no} 位計時`}
        message="請選擇暫停原因（暫停期間將不計入場費用）："
      >
        <ReasonChips
          presets={['外出用餐', '休息片刻', '等待朋友']}
          value={props.pauseReason}
          onChange={props.onChangePauseReason}
        />
      </ConfirmPanel>

      <ConfirmPanel
        isOpen={Boolean(props.swapConfirmTarget)}
        onClose={props.onCloseSwapConfirm}
        onConfirm={props.onConfirmSwapSeat}
        title="確認對調座位"
        message={`目標座位 ${props.swapConfirmTarget?.toSeat} 目前由「${props.swapConfirmTarget?.occupantName}」使用中。確定要進行互換對調嗎？`}
      />

      <ConfirmPanel
        isOpen={Boolean(props.undoLeaveTarget)}
        onClose={() => { if (!props.undoLeaveLoading) props.onCloseUndoLeave(); }}
        title="取消全組離場"
        message="把這組放回計時中？離場這段時間會照算。"
        loading={props.undoLeaveLoading}
        onConfirm={props.onConfirmUndoLeave}
      />

      {props.checkoutBookingRef && (
        <CheckoutWorkbench
          isOpen={Boolean(props.checkoutBookingRef)}
          onClose={props.onCloseCheckout}
          bookingRef={props.checkoutBookingRef}
          onSyncError={(msg) => props.showToast(msg || '結帳修改沒有存到，請重新打開確認')}
          onPaymentSuccess={(data) => {
            const bRef = data?.booking_ref || props.checkoutBookingRef;
            const statusObj = data?.status as ({ code?: string; status?: string } | string | undefined);
            const statusCode = typeof statusObj === 'string'
              ? statusObj
              : (statusObj?.code || statusObj?.status || 'paid');
            if (bRef) {
              props.setFloorData((prev) => {
                if (!prev?.bookings) return prev;
                return {
                  ...prev,
                  bookings: prev.bookings.map((b) =>
                    b.booking_ref === bRef
                      ? { ...b, billing: { ...(b.billing || {}), status: statusCode } as FloorLiveBooking['billing'] }
                      : b
                  )
                };
              });
            }
            props.refresh();
          }}
        />
      )}

      {props.detailsBookingRef && (
        <ReservationDetailsModal
          bookingRef={props.detailsBookingRef}
          onClose={props.onCloseDetails}
          onUpdate={() => props.refresh()}
        />
      )}

      {props.showForceAdd && (
        <ForceAddModal
          isOpen={props.showForceAdd}
          onClose={props.onCloseForceAdd}
          selectedSessionId={props.forceAddInitialSessionId}
          preselectedSeats={props.forceAddPreselectedSeats}
          initialPax={props.forceAddPreselectedSeats.length > 0 ? props.forceAddPreselectedSeats.length : null}
          sessions={props.sessions}
          selectedDate={props.selectedDate}
          now={props.getServerNow()}
          onSuccess={props.onForceAddSuccess}
        />
      )}

      <ConfirmPanel
        isOpen={Boolean(props.cancelReservationTarget)}
        onClose={props.onCloseCancelReservation}
        onConfirm={props.onConfirmCancelReservation}
        disabled={props.floorOffline}
        title="取消預約"
        message={`確定要取消「${props.cancelReservationTarget?.name || '客人'}」的預約（${props.cancelReservationTarget?.booking_ref}）嗎？`}
      />

      <ConfirmPanel
        isOpen={Boolean(props.markNoShowTarget)}
        onClose={props.onCloseMarkNoShow}
        onConfirm={props.onConfirmMarkNoShow}
        disabled={props.floorOffline}
        title={`標記${props.markNoShowTarget?.name || '客人'}未到？`}
        message={`${
          props.markNoShowTarget?.start_at
            ? `${formatTimeHHmm(props.markNoShowTarget.start_at)} · `
            : (props.markNoShowTarget?.start_time ? `${String(props.markNoShowTarget.start_time).slice(0, 5)} · ` : '')
        }${props.markNoShowTarget?.pax || 0} 位。標記後可以在下方『未到』區塊改回來。`}
        confirmText="標記未到"
        cancelText="先不要"
        danger
        loading={props.markNoShowLoading}
      />

      {props.extendReservation && (
        <ExtendTimeModal
          isOpen={Boolean(props.extendReservation)}
          onClose={props.onCloseExtendTime}
          reservation={props.extendReservation}
          onSuccess={props.onExtendSuccess}
        />
      )}

      {props.lineMsgReservation && (
        <SendLineMessageModal
          isOpen={Boolean(props.lineMsgReservation)}
          onClose={props.onCloseLineMsg}
          reservation={props.lineMsgReservation}
          onSuccess={props.onLineMsgSuccess}
        />
      )}

      <ResponsivePanel
        isOpen={props.showDisplayMsgModal}
        onClose={props.onCloseDisplayMsgModal}
        title="推一則訊息到店內顯示屏"
        subtitle="顯示在畫面上方，最多 40 字（結帳畫面時不會蓋住）"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button variant="secondary" size="md" onClick={props.onCloseDisplayMsgModal}>取消</Button>
            <Button
              variant="primary"
              size="md"
              data-testid="display-msg-submit-btn"
              disabled={props.displayMsgSending}
              onClick={() => props.onPushDisplayMessage()}
            >
              {props.displayMsgSending ? '推送中...' : '推到顯示屏'}
            </Button>
          </div>
        }
      >
        <form onSubmit={props.onPushDisplayMessage} className="space-y-3 py-2">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[12px] font-bold text-sg-ink">通知內容</label>
              <span className="text-[11px] font-num text-sg-muted">
                {props.displayMsgText.replace(/[\r\n]+/g, ' ').trim().length}/40
              </span>
            </div>
            <input
              type="text"
              data-testid="display-msg-input"
              maxLength={40}
              value={props.displayMsgText}
              onChange={(e) => props.onChangeDisplayMsgText(e.target.value)}
              placeholder="例如：A3 桌的客人，請到櫃檯一下"
              className="w-full px-3 py-2 rounded-xl border border-sg-line text-[14px] focus:outline-none focus:border-sg-brown"
            />
          </div>
          {props.displayMsgError && (
            <div className="p-2.5 rounded-xl bg-sg-danger-soft text-sg-danger text-[12px] font-bold">
              {props.displayMsgError}
            </div>
          )}
        </form>
      </ResponsivePanel>

      <KioskQuickPanel
        isOpen={props.kioskQuickOpen}
        onClose={props.onCloseKioskQuick}
        bookings={props.bookings}
        initialBooking={props.kioskQuickInitialBooking}
      />
    </>
  );
}
