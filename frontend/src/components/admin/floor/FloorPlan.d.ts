import type { ComponentType } from 'react';
import type { FloorAlert, FloorSeat } from '@shared/types/floor.js';

export interface FloorPlanProps {
  layout?: Record<string, unknown> | null;
  seatStates?: Record<string, unknown>;
  selectedSeats?: string[];
  suggestedSeats?: string[];
  onSeatClick?: ((seat: FloorSeat) => void) | null;
  interactive?: boolean;
  scale?: number;
  fitContainer?: boolean;
  containerHeight?: number | null;
  disableOccupied?: boolean;
  className?: string;
  filterMode?: string;
  alerts?: FloorAlert[];
  size?: 'full' | 'mini';
}

declare const FloorPlan: ComponentType<FloorPlanProps>;
export default FloorPlan;
