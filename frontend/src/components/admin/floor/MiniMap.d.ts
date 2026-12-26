import type { ComponentType } from 'react';
import type { FloorTable } from '@shared/types/floor.js';

export interface MiniMapProps {
  layout?: Record<string, unknown> | null;
  seatStates?: Record<string, unknown>;
  activeTableId?: number | null;
  onTableClick?: (table: FloorTable) => void;
  waitingPaxCount?: number;
  waitPax?: number;
  mapHeight?: number;
}

declare const MiniMap: ComponentType<MiniMapProps>;
export default MiniMap;
