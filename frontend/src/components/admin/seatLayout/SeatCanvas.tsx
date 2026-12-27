import type { Dispatch, MutableRefObject, PointerEvent as ReactPointerEvent, SetStateAction } from 'react';
import { computeSeatWorldCoords } from './layoutGeometry';
import type { DragInfo, MarqueeRect, SeatLayoutData } from './seatLayoutTypes';
import SeatCanvasLayers from './SeatCanvasLayers';

export interface SeatCanvasProps {
  svgRef: MutableRefObject<SVGSVGElement | null>;
  layout: SeatLayoutData;
  canvasW: number;
  canvasH: number;
  gridSnap: boolean;
  selectedTableId: number | null;
  setSelectedTableId: Dispatch<SetStateAction<number | null>>;
  selectedSeatCode: string | null;
  setSelectedSeatCode: Dispatch<SetStateAction<string | null>>;
  selectedElementId: string | null;
  setSelectedElementId: Dispatch<SetStateAction<string | null>>;
  selectedTableIds: number[];
  setSelectedTableIds: Dispatch<SetStateAction<number[]>>;
  selectedSeatCodes: string[];
  setSelectedSeatCodes: Dispatch<SetStateAction<string[]>>;
  drawingPoints: number[][];
  cursorPos: { x: number; y: number } | null;
  marquee: MarqueeRect | null;
  getCanvasCoords: (e: { clientX: number; clientY: number }) => { x: number; y: number };
  setDragInfo: Dispatch<SetStateAction<DragInfo | null>>;
  onPointerDown: (e: ReactPointerEvent<SVGSVGElement>) => void;
  onPointerMove: (e: ReactPointerEvent<SVGSVGElement>) => void;
  onPointerUp: () => void;
}

export default function SeatCanvas({
  svgRef,
  layout,
  canvasW,
  canvasH,
  gridSnap,
  selectedTableId,
  setSelectedTableId,
  selectedSeatCode,
  setSelectedSeatCode,
  selectedElementId,
  setSelectedElementId,
  selectedTableIds,
  setSelectedTableIds,
  selectedSeatCodes,
  setSelectedSeatCodes,
  drawingPoints,
  cursorPos,
  marquee,
  getCanvasCoords,
  setDragInfo,
  onPointerDown,
  onPointerMove,
  onPointerUp
}: SeatCanvasProps) {
  return (
    <div className="lg:col-span-8 bg-white rounded-3xl border border-sg-line p-3 shadow-xs overflow-hidden flex flex-col items-center">
      <div className="w-full flex justify-between items-center gap-2 px-2 pb-2 text-[11px] text-sg-muted border-b border-sg-line">
        <span>點選桌子以旋轉或調整尺寸 · 拖曳座位可移出桌邊</span>
        <span className="shrink-0 whitespace-nowrap">{canvasW} × {canvasH} cm</span>
      </div>

      <div className="w-full overflow-auto flex justify-center py-2" style={{ maxHeight: '72vh' }}>
        <svg
          ref={svgRef}
          data-testid="seat-layout-svg"
          viewBox={`0 0 ${canvasW} ${canvasH}`}
          className="bg-[#FAF7F2] border border-sg-line rounded-2xl shadow-inner select-none cursor-crosshair"
          style={{
            width: '100%',
            maxWidth: canvasW,
            height: 'auto',
            aspectRatio: `${canvasW} / ${canvasH}`
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
        >
          <SeatCanvasLayers
            layout={layout}
            canvasW={canvasW}
            canvasH={canvasH}
            gridSnap={gridSnap}
            selectedElementId={selectedElementId}
            setSelectedElementId={setSelectedElementId}
            setSelectedTableId={setSelectedTableId}
            setSelectedSeatCode={setSelectedSeatCode}
            getCanvasCoords={getCanvasCoords}
            setDragInfo={setDragInfo}
            drawingPoints={drawingPoints}
            cursorPos={cursorPos}
          />

          {(layout.tables || []).map((t) => {
            const isSelected = selectedTableId === t.id || selectedTableIds.includes(t.id);
            const isRound = t.shape === 'round';

            return (
              <g
                key={t.id}
                data-testid={`table-node-${t.label}`}
                data-cx={t.cx}
                data-cy={t.cy}
                transform={`rotate(${t.rotation || 0} ${t.cx} ${t.cy})`}
                cursor="move"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  const coords = getCanvasCoords(e);
                  if (e.shiftKey) {
                    setSelectedTableIds((prev) => {
                      const next = prev.includes(t.id) ? prev.filter((id) => id !== t.id) : [...prev, t.id];
                      if (next.length === 1 && selectedSeatCodes.length === 0) {
                        setSelectedTableId(next[0]);
                      } else {
                        setSelectedTableId(null);
                      }
                      return next;
                    });
                  } else if (selectedTableIds.includes(t.id) && selectedTableIds.length + selectedSeatCodes.length >= 2) {
                    const initTables = (layout.tables || [])
                      .filter((tbl) => selectedTableIds.includes(tbl.id))
                      .map((tbl) => ({ id: tbl.id, cx: tbl.cx, cy: tbl.cy }));
                    const initSeats = (layout.seats || [])
                      .filter((st) => selectedSeatCodes.includes(st.code))
                      .map((st) => ({ code: st.code, lx: st.lx, ly: st.ly }));
                    setDragInfo({
                      mode: 'move_selection',
                      tableId: t.id,
                      hasMoved: false,
                      startX: coords.x,
                      startY: coords.y,
                      initTables,
                      initSeats
                    });
                    return;
                  } else {
                    setSelectedTableId(t.id);
                    setSelectedTableIds([t.id]);
                    setSelectedSeatCode(null);
                    setSelectedSeatCodes([]);
                    setSelectedElementId(null);
                  }
                  setDragInfo({
                    mode: 'move_table',
                    tableId: t.id,
                    startX: coords.x,
                    startY: coords.y,
                    initCx: t.cx,
                    initCy: t.cy
                  });
                }}
              >
                {isSelected && (
                  <rect
                    x={t.cx - t.w / 2 - 6}
                    y={t.cy - t.h / 2 - 6}
                    width={t.w + 12}
                    height={t.h + 12}
                    rx={isRound ? (t.w + 12) / 2 : 14}
                    fill="none"
                    stroke="#B45309"
                    strokeWidth="2"
                    strokeDasharray="4,4"
                    pointerEvents="none"
                  />
                )}

                {isRound ? (
                  <circle
                    cx={t.cx}
                    cy={t.cy}
                    r={t.w / 2}
                    fill="#EADDCF"
                    stroke={isSelected ? '#78350F' : '#C8BEB2'}
                    strokeWidth={isSelected ? 3 : 1.5}
                  />
                ) : (
                  <rect
                    x={t.cx - t.w / 2}
                    y={t.cy - t.h / 2}
                    width={t.w}
                    height={t.h}
                    rx="10"
                    fill="#EADDCF"
                    stroke={isSelected ? '#78350F' : '#C8BEB2'}
                    strokeWidth={isSelected ? 3 : 1.5}
                  />
                )}

                <text
                  x={t.cx}
                  y={t.cy + 4}
                  textAnchor="middle"
                  fontSize="13"
                  fontWeight="bold"
                  fill="#5C554E"
                  pointerEvents="none"
                >
                  {t.label}
                </text>

                {selectedTableId === t.id && (
                  <g>
                    <line
                      x1={t.cx}
                      y1={t.cy - t.h / 2}
                      x2={t.cx}
                      y2={t.cy - t.h / 2 - 25}
                      stroke="#78350F"
                      strokeWidth="2"
                      strokeDasharray="2,2"
                    />
                    <circle
                      data-testid="table-rotate-handle"
                      cx={t.cx}
                      cy={t.cy - t.h / 2 - 25}
                      r="7"
                      fill="#B45309"
                      stroke="#FFF"
                      strokeWidth="2"
                      cursor="grab"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setDragInfo({
                          mode: 'rotate_table',
                          tableId: t.id,
                          cx: t.cx,
                          cy: t.cy
                        });
                      }}
                    />

                    {!isRound && (
                      <>
                        <rect
                          x={t.cx + t.w / 2 - 4}
                          y={t.cy - 6}
                          width="8"
                          height="12"
                          rx="2"
                          fill="#FFF"
                          stroke="#78350F"
                          strokeWidth="1.5"
                          cursor="ew-resize"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            const coords = getCanvasCoords(e);
                            setDragInfo({
                              mode: 'resize_table',
                              handle: 'e',
                              tableId: t.id,
                              startX: coords.x,
                              startY: coords.y,
                              initW: t.w,
                              initH: t.h
                            });
                          }}
                        />
                        <rect
                          x={t.cx - 6}
                          y={t.cy + t.h / 2 - 4}
                          width="12"
                          height="8"
                          rx="2"
                          fill="#FFF"
                          stroke="#78350F"
                          strokeWidth="1.5"
                          cursor="ns-resize"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            const coords = getCanvasCoords(e);
                            setDragInfo({
                              mode: 'resize_table',
                              handle: 's',
                              tableId: t.id,
                              startX: coords.x,
                              startY: coords.y,
                              initW: t.w,
                              initH: t.h
                            });
                          }}
                        />
                      </>
                    )}
                  </g>
                )}
              </g>
            );
          })}

          {(layout.seats || []).map((seat) => {
            const table = (layout.tables || []).find((t) => t.id === seat.table_id) || null;
            const { cx, cy } = computeSeatWorldCoords(seat, table);
            const isSelected = selectedSeatCode === seat.code || selectedSeatCodes.includes(seat.code);
            const isInactive = seat.is_active === false;

            return (
              <g
                key={seat.code}
                data-testid={`seat-node-${seat.code}`}
                data-cx={cx}
                data-cy={cy}
                transform={`rotate(${table?.rotation || 0} ${cx} ${cy})`}
                cursor="grab"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedSeatCode(seat.code);
                  setSelectedSeatCodes([seat.code]);
                  setSelectedTableId(seat.table_id || null);
                  setSelectedTableIds([]);
                  setSelectedElementId(null);
                }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  const coords = getCanvasCoords(e);
                  if (e.shiftKey) {
                    setSelectedSeatCodes((prev) => {
                      const next = prev.includes(seat.code) ? prev.filter((c) => c !== seat.code) : [...prev, seat.code];
                      if (next.length === 1 && selectedTableIds.length === 0) {
                        setSelectedSeatCode(next[0]);
                      } else {
                        setSelectedSeatCode(null);
                      }
                      return next;
                    });
                  } else if (selectedSeatCodes.includes(seat.code) && selectedTableIds.length + selectedSeatCodes.length >= 2) {
                    const initTables = (layout.tables || [])
                      .filter((tbl) => selectedTableIds.includes(tbl.id))
                      .map((tbl) => ({ id: tbl.id, cx: tbl.cx, cy: tbl.cy }));
                    const initSeats = (layout.seats || [])
                      .filter((st) => selectedSeatCodes.includes(st.code))
                      .map((st) => ({ code: st.code, lx: st.lx, ly: st.ly }));
                    setDragInfo({
                      mode: 'move_selection',
                      seatCode: seat.code,
                      hasMoved: false,
                      startX: coords.x,
                      startY: coords.y,
                      initTables,
                      initSeats
                    });
                    return;
                  } else {
                    setSelectedSeatCode(seat.code);
                    setSelectedSeatCodes([seat.code]);
                    setSelectedTableId(seat.table_id || null);
                    setSelectedTableIds([]);
                    setSelectedElementId(null);
                  }

                  setDragInfo({
                    mode: 'move_seat',
                    seatCode: seat.code,
                    table,
                    startX: coords.x,
                    startY: coords.y,
                    initLx: seat.lx,
                    initLy: seat.ly
                  });
                }}
              >
                {isSelected && (
                  <rect
                    x={cx - 22}
                    y={cy - 18}
                    width="44"
                    height="36"
                    rx="12"
                    fill="none"
                    stroke="#B45309"
                    strokeWidth="2"
                    strokeDasharray="4,4"
                    pointerEvents="none"
                  />
                )}
                <rect
                  x={cx - 18}
                  y={cy - 14}
                  width="36"
                  height="28"
                  rx="8"
                  fill={isInactive ? '#E5E7EB' : isSelected ? '#FDE68A' : '#FFF'}
                  stroke={isSelected ? '#B45309' : '#C8BEB2'}
                  strokeWidth={isSelected ? 2.5 : 1.5}
                  filter="drop-shadow(0px 1px 2px rgba(0,0,0,0.06))"
                />
                <text
                  x={cx}
                  y={cy + 4}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="bold"
                  fill={isInactive ? '#9CA3AF' : '#1F2937'}
                  pointerEvents="none"
                >
                  {seat.code}
                </text>
              </g>
            );
          })}

          {marquee && (
            <rect
              x={Math.min(marquee.startX, marquee.currentX)}
              y={Math.min(marquee.startY, marquee.currentY)}
              width={Math.abs(marquee.currentX - marquee.startX)}
              height={Math.abs(marquee.currentY - marquee.startY)}
              fill="#B45309"
              fillOpacity="0.15"
              stroke="#B45309"
              strokeWidth="1.5"
              strokeDasharray="4,4"
              pointerEvents="none"
            />
          )}
        </svg>
      </div>
    </div>
  );
}
