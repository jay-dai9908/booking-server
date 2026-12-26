import type { Context } from 'react';

export interface FloorOfflineContextValue {
  offline: boolean;
  reason: string;
}

export const FLOOR_OFFLINE_MSG: string;
export const FloorOfflineContext: Context<FloorOfflineContextValue>;
export function useFloorOffline(): FloorOfflineContextValue;
