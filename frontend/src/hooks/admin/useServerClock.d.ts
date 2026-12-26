export interface ServerClockResult {
  offsetMs: number;
  syncWithServerNow: (serverNowStr?: string | null) => void;
  getServerNow: () => Date;
}

export function useServerClock(initialServerNow?: string | null): ServerClockResult;
export default useServerClock;
