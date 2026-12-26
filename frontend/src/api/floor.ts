import api from './axios';
import type {
  FloorAddBoardRequest,
  FloorAddPersonRequest,
  FloorBoardPreviewRequest,
  FloorCheckInRequest,
  FloorKioskBookingStatusResponse,
  FloorKioskRecentResponse,
  FloorLiveResponse,
  FloorMoveGroupRequest,
  FloorMoveSeatRequest,
  FloorMutationResponse,
  FloorReassignBoardRequest,
  FloorReturnBoardRequest,
  FloorSeatPersonRequest,
  FloorSwapBoardRequest,
  FloorTimerRequest
} from '@shared/types/floor.js';

export async function getFloorLive(params?: {
  date?: string;
  now?: string;
}): Promise<FloorLiveResponse> {
  const res = await api.get<FloorLiveResponse>('/floor/live', params ? { params } : undefined);
  return res.data;
}

export async function getFloorKioskRecent(params?: {
  now?: string;
}): Promise<FloorKioskRecentResponse> {
  const res = await api.get<FloorKioskRecentResponse>(
    '/floor/kiosk/recent',
    params ? { params } : undefined
  );
  return res.data;
}

export async function getFloorKioskBookingStatus(
  bookingRef: string,
  params?: { now?: string }
): Promise<FloorKioskBookingStatusResponse> {
  const res = await api.get<FloorKioskBookingStatusResponse>(
    `/floor/kiosk/booking/${encodeURIComponent(bookingRef)}`,
    params ? { params } : undefined
  );
  return res.data;
}

export async function checkInFloorBooking(
  bookingRef: string,
  payload: FloorCheckInRequest
): Promise<FloorMutationResponse> {
  const res = await api.post<FloorMutationResponse>(
    `/floor/${encodeURIComponent(bookingRef)}/check-in`,
    payload
  );
  return res.data;
}

export async function moveFloorSeat(
  bookingRef: string,
  payload: FloorMoveSeatRequest
): Promise<FloorMutationResponse> {
  const res = await api.post<FloorMutationResponse>(
    `/floor/${encodeURIComponent(bookingRef)}/move-seat`,
    payload
  );
  return res.data;
}

export async function seatFloorPerson(
  bookingRef: string,
  personNo: number,
  payload: FloorSeatPersonRequest
): Promise<FloorMutationResponse> {
  const res = await api.post<FloorMutationResponse>(
    `/floor/${encodeURIComponent(bookingRef)}/persons/${encodeURIComponent(String(personNo))}/seat`,
    payload
  );
  return res.data;
}

export async function moveFloorGroup(
  bookingRef: string,
  payload: FloorMoveGroupRequest
): Promise<FloorMutationResponse> {
  const res = await api.post<FloorMutationResponse>(
    `/floor/${encodeURIComponent(bookingRef)}/move-group`,
    payload
  );
  return res.data;
}

export async function controlFloorTimer(
  bookingRef: string,
  payload: FloorTimerRequest
): Promise<FloorMutationResponse> {
  const res = await api.post<FloorMutationResponse>(
    `/floor/${encodeURIComponent(bookingRef)}/timer`,
    payload
  );
  return res.data;
}

export async function addFloorPerson(
  bookingRef: string,
  payload?: FloorAddPersonRequest
): Promise<FloorMutationResponse> {
  const res = await api.post<FloorMutationResponse>(
    `/floor/${encodeURIComponent(bookingRef)}/persons`,
    payload || {}
  );
  return res.data;
}

export async function removeFloorPerson(
  bookingRef: string,
  personNo: number
): Promise<FloorMutationResponse> {
  const res = await api.delete<FloorMutationResponse>(
    `/floor/${encodeURIComponent(bookingRef)}/persons/${encodeURIComponent(String(personNo))}`
  );
  return res.data;
}

export async function addFloorBoardRental(
  bookingRef: string,
  payload: FloorAddBoardRequest
): Promise<FloorMutationResponse> {
  const res = await api.post<FloorMutationResponse>(
    `/floor/${encodeURIComponent(bookingRef)}/boards`,
    payload
  );
  return res.data;
}

export async function previewFloorBoardChange(
  bookingRef: string,
  unitGroup: string,
  payload: FloorBoardPreviewRequest
): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>(
    `/floor/${encodeURIComponent(bookingRef)}/boards/${encodeURIComponent(unitGroup)}/preview`,
    payload
  );
  return res.data;
}

export async function swapFloorBoard(
  bookingRef: string,
  unitGroup: string,
  payload: FloorSwapBoardRequest
): Promise<FloorMutationResponse> {
  const res = await api.post<FloorMutationResponse>(
    `/floor/${encodeURIComponent(bookingRef)}/boards/${encodeURIComponent(unitGroup)}/swap`,
    payload
  );
  return res.data;
}

export async function returnFloorBoard(
  bookingRef: string,
  unitGroup: string,
  payload?: FloorReturnBoardRequest
): Promise<FloorMutationResponse> {
  const res = await api.post<FloorMutationResponse>(
    `/floor/${encodeURIComponent(bookingRef)}/boards/${encodeURIComponent(unitGroup)}/return`,
    payload || {}
  );
  return res.data;
}

export async function pauseFloorBoard(
  bookingRef: string,
  unitGroup: string
): Promise<FloorMutationResponse> {
  const res = await api.post<FloorMutationResponse>(
    `/floor/${encodeURIComponent(bookingRef)}/boards/${encodeURIComponent(unitGroup)}/pause`,
    {}
  );
  return res.data;
}

export async function resumeFloorBoard(
  bookingRef: string,
  unitGroup: string
): Promise<FloorMutationResponse> {
  const res = await api.post<FloorMutationResponse>(
    `/floor/${encodeURIComponent(bookingRef)}/boards/${encodeURIComponent(unitGroup)}/resume`,
    {}
  );
  return res.data;
}

export async function reassignFloorBoard(
  bookingRef: string,
  unitGroup: string,
  payload: FloorReassignBoardRequest
): Promise<FloorMutationResponse> {
  const res = await api.patch<FloorMutationResponse>(
    `/floor/${encodeURIComponent(bookingRef)}/boards/${encodeURIComponent(unitGroup)}`,
    payload
  );
  return res.data;
}
