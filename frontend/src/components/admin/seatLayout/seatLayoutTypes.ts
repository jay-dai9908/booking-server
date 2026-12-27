export type {
  KioskElementConfig,
  LayoutBackgroundRect,
  LayoutElement,
  LayoutRules,
  LayoutWeights,
  RectElementType,
  ResolvedRectElementBox,
  SeatLayoutData,
  SeatLayoutSeat,
  SeatLayoutTable,
  SeatLayoutZone,
  ZoneId
} from './layoutGeometry';
export type { AlignMode, PresetKind } from './layoutPresetsAndAlign';
export { DEFAULT_RULES, DEFAULT_WEIGHTS } from './layoutGeometry';
import type { SeatLayoutTable } from './layoutGeometry';

export type EditorTab = 'editor' | 'rules' | 'mobile_list';
export type EditorTool = 'select' | 'draw_wall' | 'draw_window' | 'draw_zone';

export interface SeatLayoutMessage {
  type: 'success' | 'error' | 'info';
  text: string;
  showSaveDraft?: boolean;
}

export interface MarqueeRect {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  shiftKey: boolean;
}

export type DragInfo =
  | {
      mode: 'move_selection';
      tableId?: number;
      seatCode?: string;
      hasMoved: boolean;
      startX: number;
      startY: number;
      initTables: Array<{ id: number; cx: number; cy: number }>;
      initSeats: Array<{ code: string; lx: number; ly: number }>;
    }
  | {
      mode: 'move_table';
      tableId: number;
      hasMoved?: boolean;
      startX: number;
      startY: number;
      initCx: number;
      initCy: number;
    }
  | {
      mode: 'rotate_table';
      tableId: number;
      hasMoved?: boolean;
      startX?: number;
      startY?: number;
      cx: number;
      cy: number;
    }
  | {
      mode: 'resize_table';
      handle: 'e' | 's';
      tableId: number;
      hasMoved?: boolean;
      startX: number;
      startY: number;
      initW: number;
      initH: number;
    }
  | {
      mode: 'move_seat';
      seatCode: string;
      table: SeatLayoutTable | null;
      hasMoved?: boolean;
      startX: number;
      startY: number;
      initLx: number;
      initLy: number;
    }
  | {
      mode: 'move_element';
      elementId: string;
      hasMoved?: boolean;
      startX: number;
      startY: number;
      initX: number;
      initY: number;
    };
