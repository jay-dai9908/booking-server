import { formatTimeHHmm } from '@shared/time.js';
import type {
  FloorAlert,
  FloorBoardUnit,
  FloorBookingPerson,
  FloorLayout,
  FloorLiveBooking,
  FloorSeat,
  FloorTable,
  FloorZone
} from '@shared/types/floor.js';

export type SeatingTabId = 'list' | 'floor' | 'timeline';
export type SeatingFilterMode = 'all' | 'alert' | 'pending' | 'empty';

export interface WaitSlotItem {
  code: string;
  label: string;
  occupied: boolean;
  booking?: FloorLiveBooking;
  person?: FloorBookingPerson;
  personNo?: number;
}

export interface ZoneTableGroup {
  zone: FloorZone | null;
  zoneTitle: string;
  totalSeats: number;
  inUseSeats: number;
  tables: FloorTable[];
}

export interface SeatActionTargetState {
  seat: FloorSeat;
  seatInfo: Record<string, unknown>;
  booking: FloorLiveBooking | null;
}

export interface MoveSeatModalTargetState {
  booking: FloorLiveBooking;
  fromSeat: string | null;
  personNo: number;
  isSeatAssign?: boolean;
}

export interface SwapConfirmTargetState {
  bookingRef: string;
  fromSeat: string | null;
  toSeat: string;
  occupantName: string;
}

export interface BoardSwapTargetState {
  booking: FloorLiveBooking;
  board: FloorBoardUnit | null;
  personNo: number;
  seatCode: string | null;
}

export interface BoardPreviewState {
  loading: boolean;
  data: {
    board_amount_before?: number;
    board_amount_after?: number;
    person_total_after?: number;
    board?: { H?: number; discount?: number };
  } | null;
  error: string | null;
}

export interface AddBoardModalTargetState {
  booking: FloorLiveBooking;
  person: FloorBookingPerson | null;
  personNo: number;
}

export interface OverCapacityTargetState {
  bookingRef: string;
  seatCode: string | null;
}

export interface ReseatHintRecord {
  from?: string;
  to?: string;
}

export interface ActiveDisplayMsgState {
  text: string;
  expires_at?: string;
}

export function getBookingHourSlots(booking: FloorLiveBooking | null | undefined): string[] {
  if (!booking?.start_at || !booking?.end_at) return [];
  const sStr = formatTimeHHmm(booking.start_at);
  const eStr = formatTimeHHmm(booking.end_at);
  if (!sStr || !eStr) return [];
  const sHour = parseInt(sStr.split(':')[0], 10);
  let eHour = parseInt(eStr.split(':')[0], 10);
  const eMin = parseInt(eStr.split(':')[1] || '0', 10);
  if (eMin > 0) eHour += 1;
  if (eHour < sHour) eHour += 24;

  const slots: string[] = [];
  for (let h = sHour; h <= eHour; h++) {
    const displayH = (h % 24).toString().padStart(2, '0');
    slots.push(`${displayH}:00`);
  }
  return slots;
}

export function getApiErrorStatus(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null && 'response' in err) {
    const resp = (err as { response?: { status?: number } }).response;
    return typeof resp?.status === 'number' ? resp.status : undefined;
  }
  return undefined;
}

export function getApiErrorData(err: unknown): Record<string, unknown> {
  if (typeof err === 'object' && err !== null && 'response' in err) {
    const resp = (err as { response?: { data?: unknown } }).response;
    if (typeof resp?.data === 'object' && resp.data !== null) {
      return resp.data as Record<string, unknown>;
    }
  }
  return {};
}

export function getApiErrorMessage(err: unknown, fallback: string): string {
  const data = getApiErrorData(err);
  if (typeof data.error === 'string' && data.error) return data.error;
  if (typeof data.message === 'string' && data.message) return data.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export type { FloorAlert, FloorBookingPerson, FloorLayout, FloorLiveBooking, FloorSeat, FloorTable };
