import type { ComponentType } from 'react';
import type { FloorSeat, FloorTable } from '@shared/types/floor.js';

export interface TableCardProps {
  table: FloorTable;
  zoneName?: string;
  seats?: FloorSeat[];
  seatStates?: Record<string, unknown>;
  onSeatClick?: (seat: FloorSeat) => void;
  onTableTitleClick?: (table: FloorTable) => void;
  className?: string;
}

declare const TableCard: ComponentType<TableCardProps>;
export default TableCard;
