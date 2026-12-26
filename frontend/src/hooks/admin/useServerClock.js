import { useState, useEffect, useRef, useCallback } from 'react';

export function useServerClock(initialServerNow = null) {
  // offsetMs = server_time - client_time
  const [offsetMs, setOffsetMs] = useState(0);
  const offsetMsRef = useRef(0);
  const syncedRef = useRef(false);

  const syncWithServerNow = useCallback((serverNowStr) => {
    if (!serverNowStr) return;
    const serverTime = new Date(serverNowStr).getTime();
    if (!Number.isFinite(serverTime)) return;
    const nextOffset = serverTime - Date.now();
    // 2000ms deadzone prevents polling jitter from flipping todayStr back and forth across midnight
    if (!syncedRef.current || Math.abs(nextOffset - offsetMsRef.current) >= 2000) {
      syncedRef.current = true;
      offsetMsRef.current = nextOffset;
      setOffsetMs(nextOffset);
    }
  }, []);

  useEffect(() => {
    if (initialServerNow) {
      syncWithServerNow(initialServerNow);
    }
  }, [initialServerNow, syncWithServerNow]);

  const getServerNow = useCallback(() => {
    return new Date(Date.now() + offsetMsRef.current);
  }, []);

  return {
    offsetMs,
    syncWithServerNow,
    getServerNow
  };
}

export default useServerClock;
