import type { Dispatch, PointerEvent as ReactPointerEvent, SetStateAction } from 'react';
import { KIOSK_PALETTE } from '../../../assets/kiosk-icons/index';
import { isRectElement, resolveRectElementBox } from './layoutGeometry';
import type { DragInfo, LayoutElement, SeatLayoutData } from './seatLayoutTypes';

export interface SeatCanvasLayersProps {
  layout: SeatLayoutData;
  canvasW: number;
  canvasH: number;
  gridSnap: boolean;
  selectedElementId: string | null;
  setSelectedElementId: Dispatch<SetStateAction<string | null>>;
  setSelectedTableId: Dispatch<SetStateAction<number | null>>;
  setSelectedSeatCode: Dispatch<SetStateAction<string | null>>;
  getCanvasCoords: (e: { clientX: number; clientY: number }) => { x: number; y: number };
  setDragInfo: Dispatch<SetStateAction<DragInfo | null>>;
  drawingPoints: number[][];
  cursorPos: { x: number; y: number } | null;
}

export default function SeatCanvasLayers({
  layout,
  canvasW,
  canvasH,
  gridSnap,
  selectedElementId,
  setSelectedElementId,
  setSelectedTableId,
  setSelectedSeatCode,
  getCanvasCoords,
  setDragInfo,
  drawingPoints,
  cursorPos
}: SeatCanvasLayersProps) {
  const selectElementOnly = (elId: string) => {
    setSelectedElementId(elId);
    setSelectedTableId(null);
    setSelectedSeatCode(null);
  };

  return (
    <>
      <defs>
        {gridSnap && (
          <pattern
            id="grid-pattern"
            width={layout.grid_size || 10}
            height={layout.grid_size || 10}
            patternUnits="userSpaceOnUse"
          >
            <circle cx="1" cy="1" r="1" fill="#C8BEB2" opacity="0.4" />
          </pattern>
        )}
      </defs>

      <rect id="canvas-bg" width={canvasW} height={canvasH} fill="#FAF7F2" />
      {gridSnap && <rect width={canvasW} height={canvasH} fill="url(#grid-pattern)" pointerEvents="none" />}

      {layout.background_image && (
        <image
          href={layout.background_image}
          x={layout.background_rect?.x || 0}
          y={layout.background_rect?.y || 0}
          width={layout.background_rect?.w || canvasW}
          height={layout.background_rect?.h || canvasH}
          opacity={(layout.background_opacity ?? 40) / 100}
          preserveAspectRatio="none"
          pointerEvents="none"
        />
      )}

      {(layout.zones || []).map((zone) => {
        if (!zone.polygon || zone.polygon.length < 3) return null;
        const pts = zone.polygon.map((p) => p.join(',')).join(' ');
        return (
          <g key={String(zone.id)}>
            <polygon
              points={pts}
              fill="#DDCDBF"
              fillOpacity="0.25"
              stroke="#A78B71"
              strokeWidth="1.5"
              strokeDasharray="4,4"
              pointerEvents="none"
            />
            <text
              x={zone.polygon[0][0] + 8}
              y={zone.polygon[0][1] + 16}
              fill="#796E65"
              fontSize="13"
              fontWeight="bold"
            >
              {zone.name}
            </text>
          </g>
        );
      })}

      {(layout.elements_json || []).map((el: LayoutElement) => {
        const isSelected = el.id === selectedElementId;
        if (el.type === 'wall' && el.points && el.points.length > 1) {
          return (
            <polyline
              key={el.id}
              points={el.points.map((p) => p.join(',')).join(' ')}
              stroke={isSelected ? '#F87171' : '#796E65'}
              strokeWidth={el.thickness || 4}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
              cursor="pointer"
              onClick={(e) => {
                e.stopPropagation();
                selectElementOnly(el.id);
              }}
            />
          );
        }
        if (el.type === 'window' && el.points && el.points.length > 1) {
          return (
            <polyline
              key={el.id}
              points={el.points.map((p) => p.join(',')).join(' ')}
              stroke={isSelected ? '#F87171' : '#78B5C5'}
              strokeWidth={el.thickness || 3}
              strokeDasharray="6,3"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
              cursor="pointer"
              onClick={(e) => {
                e.stopPropagation();
                selectElementOnly(el.id);
              }}
            />
          );
        }
        if (isRectElement(el.type)) {
          const { x: elX, y: elY, w: elW, h: elH, cx: elCx, cy: elCy } = resolveRectElementBox(el);
          const isPillar = el.type === 'pillar';
          const isDoor = el.type === 'door';
          const pal = el.kiosk?.color ? KIOSK_PALETTE[el.kiosk.color] : null;
          const fill = isPillar ? '#796E65' : isDoor ? '#FBF6EE' : (pal?.bg || '#E5DDD0');
          const defaultStroke = isPillar ? '#5C554E' : isDoor ? '#A78B71' : '#C8BEB2';
          const textColor = isPillar ? '#FAF7F2' : isDoor ? '#7A4F3A' : (pal?.text || '#5C554E');
          const labelText = typeof el.label === 'string' ? el.label.trim() : '';
          return (
            <g
              key={el.id}
              transform={el.rotation ? `rotate(${el.rotation} ${elCx} ${elCy})` : undefined}
              cursor="move"
              onPointerDown={(e: ReactPointerEvent<SVGGElement>) => {
                e.stopPropagation();
                selectElementOnly(el.id);
                const coords = getCanvasCoords(e);
                setDragInfo({
                  mode: 'move_element',
                  elementId: el.id,
                  startX: coords.x,
                  startY: coords.y,
                  initX: elX,
                  initY: elY
                });
              }}
            >
              <rect
                x={elX}
                y={elY}
                width={elW}
                height={elH}
                fill={fill}
                stroke={isSelected ? '#D97706' : defaultStroke}
                strokeWidth={isSelected ? 2.5 : 1.5}
                strokeDasharray={isDoor && !isSelected ? '4,2' : undefined}
                rx={isDoor ? 2 : 4}
              />
              {labelText && (
                <text
                  x={elCx}
                  y={elCy}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize="11"
                  fontWeight="bold"
                  fill={textColor}
                  pointerEvents="none"
                >
                  {labelText}
                </text>
              )}
            </g>
          );
        }
        return null;
      })}

      {drawingPoints.length > 0 && (
        <g pointerEvents="none">
          <polyline
            points={drawingPoints.map((p) => p.join(',')).join(' ')}
            stroke="#B45309"
            strokeWidth="3"
            strokeDasharray="4,4"
            fill="none"
          />
          {cursorPos && (
            <line
              x1={drawingPoints[drawingPoints.length - 1][0]}
              y1={drawingPoints[drawingPoints.length - 1][1]}
              x2={cursorPos.x}
              y2={cursorPos.y}
              stroke="#B45309"
              strokeWidth="2"
              strokeDasharray="3,3"
            />
          )}
        </g>
      )}
    </>
  );
}
