export interface DisplayCheckoutPayload {
  booking_ref: string;
  phase: 'open' | 'method' | 'paid' | 'close';
  person_nos?: number[] | null;
  method?: string | null;
  cash_received?: number | null;
}

export function isDisplayCheckoutSyncEnabled(): boolean;
export function setDisplayCheckoutSyncEnabled(enabled: boolean): void;
export function postDisplayCheckout(payload: DisplayCheckoutPayload): Promise<void>;
export function sendDisplayCheckoutCloseKeepalive(bookingRef: string): void;
