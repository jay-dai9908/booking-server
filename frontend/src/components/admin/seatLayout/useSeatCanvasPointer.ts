import {
  useState,
  useRef,
  useCallback,
  type Dispatch,
  type PointerEvent as ReactPointerEvent,
  type SetStateAction
} from 'react';
import { computeRotateAngle, snapValue } from './layoutGeometry';
import { buildWallOrWindowElement } from './layoutPresetsAndAlign';
import type {
  DragInfo,
  EditorTool,
  MarqueeRect,
  SeatLayoutData,
  SeatLayoutMessage
} from './seatLayoutTypes';

interface UseSeatCanvasPointerParams {
  layout: SeatLayoutData | null;
  setLayout: Dispatch<SetStateAction<SeatLayoutData | null>>;
  gridSnap: boolean;
  activeTool: EditorTool;
  setActiveTool: Dispatch<SetStateAction<EditorTool>>;
  selectedTableIds: number[];
  selectedSeatCodes: string[];
  setSelectedTableId: Dispatch<SetStateAction<number | null>>;
  setSelectedSeatCode: Dispatch<SetStateAction<string | null>>;
  setSelectedElementId: Dispatch<SetStateAction<string | null>>;
  setSelectedTableIds: Dispatch<SetStateAction<number[]>>;
  setSelectedSeatCodes: Dispatch<SetStateAction<string[]>>;
  commitLayoutChange: (newLayout?: SeatLayoutData) => void;
  setMessage: Dispatch<SetStateAction<SeatLayoutMessage | null>>;
}

export function useSeatCanvasPointer({
  layout,
  setLayout,
  gridSnap,
  activeTool,
  setActiveTool,
  selectedTableIds,
  selectedSeatCodes,
  setSelectedTableId,
  setSelectedSeatCode,
  setSelectedElementId,
  setSelectedTableIds,
  setSelectedSeatCodes,
  commitLayoutChange,
  setMessage
}: UseSeatCanvasPointerParams) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [drawingPoints, setDrawingPoints] = useState<number[][]>([]);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const [dragInfo, setDragInfo] = useState<DragInfo | null>(null);
  const [marquee, setMarquee] = useState<MarqueeRect | null>(null);

  const getCanvasCoords = useCallback((e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const transformed = pt.matrixTransform(ctm.inverse());
    return {
      x: Math.round(transformed.x),
      y: Math.round(transformed.y)
    };
  }, []);

  const snap = useCallback(
    (val: number, step = 10) => snapValue(val, gridSnap, layout?.grid_size, step),
    [gridSnap, layout?.grid_size]
  );

  const handlePointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!layout) return;
    const { x, y } = getCanvasCoords(e);

    if (activeTool === 'draw_wall' || activeTool === 'draw_window') {
      const snappedX = snap(x);
      const snappedY = snap(y);
      setDrawingPoints((prev) => [...prev, [snappedX, snappedY]]);
      return;
    }

    const target = e.target instanceof Element ? e.target : null;
    const isInteractive =
      target?.closest('[data-testid^="table-node-"]') ||
      target?.closest('[data-testid^="seat-node-"]') ||
      target?.closest('polyline') ||
      target?.closest('g[cursor="move"]') ||
      target?.closest('g[cursor="grab"]');

    if (!isInteractive) {
      if (!e.shiftKey) {
        setSelectedTableId(null);
        setSelectedSeatCode(null);
        setSelectedElementId(null);
        setSelectedTableIds([]);
        setSelectedSeatCodes([]);
      }
      setMarquee({ startX: x, startY: y, currentX: x, currentY: y, shiftKey: e.shiftKey });
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const { x, y } = getCanvasCoords(e);
    setCursorPos({ x, y });

    if (marquee) {
      setMarquee((prev) => (prev ? { ...prev, currentX: x, currentY: y } : null));
      return;
    }

    if (!dragInfo) return;

    if (
      dragInfo.startX !== undefined &&
      dragInfo.startY !== undefined &&
      (Math.abs(x - dragInfo.startX) > 3 || Math.abs(y - dragInfo.startY) > 3)
    ) {
      dragInfo.hasMoved = true;
    } else if (dragInfo.mode === 'rotate_table') {
      dragInfo.hasMoved = true;
    }

    if (dragInfo.mode === 'move_selection') {
      const dx = x - dragInfo.startX;
      const dy = y - dragInfo.startY;
      setLayout((prev) => {
        if (!prev) return prev;
        const updatedTables = (prev.tables || []).map((t) => {
          const init = dragInfo.initTables.find((it) => it.id === t.id);
          return init ? { ...t, cx: snap(init.cx + dx), cy: snap(init.cy + dy) } : t;
        });
        const updatedSeats = (prev.seats || []).map((s) => {
          const init = dragInfo.initSeats.find((is) => is.code === s.code);
          return init ? { ...s, lx: snap(init.lx + dx), ly: snap(init.ly + dy) } : s;
        });
        return { ...prev, tables: updatedTables, seats: updatedSeats };
      });
    } else if (dragInfo.mode === 'move_table') {
      const newCx = snap(dragInfo.initCx + (x - dragInfo.startX));
      const newCy = snap(dragInfo.initCy + (y - dragInfo.startY));
      setLayout((prev) =>
        prev
          ? { ...prev, tables: (prev.tables || []).map((t) => (t.id === dragInfo.tableId ? { ...t, cx: newCx, cy: newCy } : t)) }
          : prev
      );
    } else if (dragInfo.mode === 'rotate_table') {
      const rot = computeRotateAngle(dragInfo.cx, dragInfo.cy, x, y, e.shiftKey);
      setLayout((prev) =>
        prev
          ? { ...prev, tables: (prev.tables || []).map((t) => (t.id === dragInfo.tableId ? { ...t, rotation: rot } : t)) }
          : prev
      );
    } else if (dragInfo.mode === 'resize_table') {
      const dx = x - dragInfo.startX;
      const dy = y - dragInfo.startY;
      const newW = Math.max(30, snap(dragInfo.initW + (dragInfo.handle.includes('e') ? dx : 0)));
      const newH = Math.max(30, snap(dragInfo.initH + (dragInfo.handle.includes('s') ? dy : 0)));
      setLayout((prev) =>
        prev
          ? { ...prev, tables: (prev.tables || []).map((t) => (t.id === dragInfo.tableId ? { ...t, w: newW, h: newH } : t)) }
          : prev
      );
    } else if (dragInfo.mode === 'move_seat') {
      const { table, seatCode } = dragInfo;
      if (!table) {
        const newLx = snap(dragInfo.initLx + (x - dragInfo.startX));
        const newLy = snap(dragInfo.initLy + (y - dragInfo.startY));
        setLayout((prev) =>
          prev
            ? { ...prev, seats: (prev.seats || []).map((s) => (s.code === seatCode ? { ...s, lx: newLx, ly: newLy } : s)) }
            : prev
        );
      } else {
        const dx = x - table.cx;
        const dy = y - table.cy;
        const rad = (-(table.rotation || 0) * Math.PI) / 180;
        const unrotLx = dx * Math.cos(rad) - dy * Math.sin(rad);
        const unrotLy = dx * Math.sin(rad) + dy * Math.cos(rad);
        const newLx = snap(Math.round(unrotLx), 5);
        const newLy = snap(Math.round(unrotLy), 5);
        setLayout((prev) =>
          prev
            ? { ...prev, seats: (prev.seats || []).map((s) => (s.code === seatCode ? { ...s, lx: newLx, ly: newLy } : s)) }
            : prev
        );
      }
    } else if (dragInfo.mode === 'move_element') {
      const newX = snap(dragInfo.initX + (x - dragInfo.startX));
      const newY = snap(dragInfo.initY + (y - dragInfo.startY));
      setLayout((prev) =>
        prev
          ? {
              ...prev,
              elements_json: (prev.elements_json || []).map((el) =>
                el.id === dragInfo.elementId
                  ? {
                      ...el,
                      x: newX,
                      y: newY,
                      cx: newX + (Number(el.w) || 0) / 2,
                      cy: newY + (Number(el.h) || 0) / 2
                    }
                  : el
              )
            }
          : prev
      );
    }
  };

  const handlePointerUp = () => {
    if (marquee) {
      const minX = Math.min(marquee.startX, marquee.currentX);
      const maxX = Math.max(marquee.startX, marquee.currentX);
      const minY = Math.min(marquee.startY, marquee.currentY);
      const maxY = Math.max(marquee.startY, marquee.currentY);

      if (Math.abs(maxX - minX) > 10 || Math.abs(maxY - minY) > 10) {
        const boxedTableIds = (layout?.tables || [])
          .filter((t) => t.cx >= minX && t.cx <= maxX && t.cy >= minY && t.cy <= maxY)
          .map((t) => t.id);
        const boxedSeatCodes = (layout?.seats || [])
          .filter((s) => s.table_id == null && s.lx >= minX && s.lx <= maxX && s.ly >= minY && s.ly <= maxY)
          .map((s) => s.code);

        const newTableIds = marquee.shiftKey
          ? Array.from(new Set([...selectedTableIds, ...boxedTableIds]))
          : boxedTableIds;
        const newSeatCodes = marquee.shiftKey
          ? Array.from(new Set([...selectedSeatCodes, ...boxedSeatCodes]))
          : boxedSeatCodes;

        setSelectedTableIds(newTableIds);
        setSelectedSeatCodes(newSeatCodes);

        if (newTableIds.length === 1 && newSeatCodes.length === 0) {
          setSelectedTableId(newTableIds[0]);
          setSelectedSeatCode(null);
        } else if (newSeatCodes.length === 1 && newTableIds.length === 0) {
          setSelectedSeatCode(newSeatCodes[0]);
          setSelectedTableId(null);
        } else {
          setSelectedTableId(null);
          setSelectedSeatCode(null);
        }
      }
      setMarquee(null);
    }

    if (dragInfo) {
      if (dragInfo.mode === 'move_selection' && !dragInfo.hasMoved) {
        if (dragInfo.tableId) {
          setSelectedTableId(dragInfo.tableId);
          setSelectedTableIds([dragInfo.tableId]);
          setSelectedSeatCode(null);
          setSelectedSeatCodes([]);
        } else if (dragInfo.seatCode) {
          setSelectedSeatCode(dragInfo.seatCode);
          setSelectedSeatCodes([dragInfo.seatCode]);
          setSelectedTableId(null);
          setSelectedTableIds([]);
        }
      } else if (dragInfo.hasMoved) {
        commitLayoutChange();
      }
      setDragInfo(null);
    }
  };

  const handleFinishDrawing = () => {
    if (!layout || drawingPoints.length < 2) {
      setDrawingPoints([]);
      setActiveTool('select');
      return;
    }
    const drawMode = activeTool === 'draw_window' ? 'draw_window' : 'draw_wall';
    const newElement = buildWallOrWindowElement(drawMode, drawingPoints);
    commitLayoutChange({
      ...layout,
      elements_json: [...(layout.elements_json || []), newElement]
    });
    setDrawingPoints([]);
    setActiveTool('select');
    setMessage({ type: 'success', text: drawMode === 'draw_wall' ? '牆面已建立' : '窗戶已建立' });
  };

  return {
    svgRef,
    drawingPoints,
    setDrawingPoints,
    cursorPos,
    dragInfo,
    setDragInfo,
    marquee,
    getCanvasCoords,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handleFinishDrawing
  };
}
