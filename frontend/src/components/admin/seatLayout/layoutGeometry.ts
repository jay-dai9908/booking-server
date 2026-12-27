export type ZoneId = number | string;

export interface LayoutWeights {
  zone: number;
  zone_fill_first: number;
  opposite: number;
  beside: number;
  second: number;
  last: number;
  split: number;
  [key: string]: number;
}

export interface LayoutRules {
  spread_tables: boolean;
  avoid_opposite: boolean;
  avoid_beside: boolean;
  zone_mode: string;
  weights: LayoutWeights;
  [key: string]: unknown;
}

export interface SeatLayoutZone {
  id: ZoneId;
  key?: string;
  layout_id?: number;
  name: string;
  note?: string | null;
  sort_order?: number;
  polygon?: number[][] | null;
}

export interface SeatLayoutTable {
  id: number;
  key?: string;
  layout_id?: number;
  zone_id: ZoneId;
  zone_key?: string;
  label: string;
  shape?: string;
  arrangement?: string;
  cx: number;
  cy: number;
  w: number;
  h: number;
  rotation?: number;
  sort_order?: number;
  seat_count?: number;
}

export interface SeatLayoutSeat {
  id?: number;
  code: string;
  origin_code?: string;
  table_id?: number | null;
  table_key?: string;
  zone_id: ZoneId;
  zone_key?: string;
  lx: number;
  ly: number;
  side_mode?: string;
  side?: string | null;
  tags?: string[];
  priority?: string;
  is_active?: boolean;
  adjacent_codes?: string[];
  opposite_codes?: string[];
  sort_order?: number;
}

export interface KioskElementConfig {
  entrance?: boolean;
  show?: string;
  icon?: string;
  color?: string;
  pattern?: string;
}

export interface LayoutElement {
  id: string;
  type: 'wall' | 'window' | 'door' | 'counter' | 'pillar' | 'fixture' | string;
  kind?: string;
  points?: number[][];
  thickness?: number;
  x?: number;
  y?: number;
  cx?: number;
  cy?: number;
  w?: number;
  h?: number;
  rotation?: number;
  label?: string;
  kiosk?: KioskElementConfig;
}

export type RectElementType = 'door' | 'counter' | 'pillar' | 'fixture';

export interface ResolvedRectElementBox {
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
}

export function isRectElement(type: string | null | undefined): type is RectElementType {
  return type === 'door' || type === 'counter' || type === 'pillar' || type === 'fixture';
}

export function resolveRectElementBox(
  el: Pick<LayoutElement, 'x' | 'y' | 'cx' | 'cy' | 'w' | 'h'>
): ResolvedRectElementBox {
  const w = Number(el.w || 0);
  const h = Number(el.h || 0);
  const x =
    el.x !== undefined && el.x !== null
      ? Number(el.x)
      : el.cx !== undefined && el.cx !== null
        ? Number(el.cx) - w / 2
        : 0;
  const y =
    el.y !== undefined && el.y !== null
      ? Number(el.y)
      : el.cy !== undefined && el.cy !== null
        ? Number(el.cy) - h / 2
        : 0;
  const cx = el.cx !== undefined && el.cx !== null ? Number(el.cx) : x + w / 2;
  const cy = el.cy !== undefined && el.cy !== null ? Number(el.cy) : y + h / 2;
  return { x, y, w, h, cx, cy };
}

export interface LayoutBackgroundRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SeatLayoutData {
  id?: number;
  name?: string;
  status?: string;
  effective_from?: string | null;
  canvas_w?: number;
  canvas_h?: number;
  grid_size?: number;
  kiosk_map_rotation?: number;
  background_image?: string | null;
  background_opacity?: number;
  background_rect?: LayoutBackgroundRect | null;
  background_locked?: boolean;
  elements_json?: LayoutElement[];
  elements?: LayoutElement[];
  rules_json?: Partial<LayoutRules> | null;
  zones?: SeatLayoutZone[];
  tables?: SeatLayoutTable[];
  seats?: SeatLayoutSeat[];
  [key: string]: unknown;
}

export const DEFAULT_WEIGHTS: LayoutWeights = {
  zone: 1,
  zone_fill_first: 50,
  opposite: 3,
  beside: 6,
  second: 20,
  last: 100,
  split: 4
};

export const DEFAULT_RULES: LayoutRules = {
  spread_tables: true,
  avoid_opposite: true,
  avoid_beside: true,
  zone_mode: 'empty_tables_first',
  weights: { ...DEFAULT_WEIGHTS }
};

export function normalizeLayoutRules(
  rawRules: Partial<LayoutRules> | null | undefined
): LayoutRules {
  if (!rawRules) {
    return {
      ...DEFAULT_RULES,
      weights: { ...DEFAULT_WEIGHTS }
    };
  }
  const zoneMode =
    rawRules.zone_mode === 'spread_across_zones' || !rawRules.zone_mode
      ? 'empty_tables_first'
      : rawRules.zone_mode;
  return {
    spread_tables: rawRules.spread_tables !== false,
    avoid_opposite: rawRules.avoid_opposite !== false,
    avoid_beside: rawRules.avoid_beside !== false,
    zone_mode: zoneMode,
    weights: {
      ...DEFAULT_WEIGHTS,
      ...(rawRules.weights || {})
    }
  };
}

export function snapValue(
  val: number,
  gridSnap: boolean,
  gridSize?: number | null,
  step = 10
): number {
  if (!gridSnap) return val;
  const gs = gridSize || step;
  return Math.round(val / gs) * gs;
}

export function computeRotatedPoint(lx: number, ly: number, deg: number): { x: number; y: number } {
  const rad = (deg * Math.PI) / 180;
  return {
    x: lx * Math.cos(rad) - ly * Math.sin(rad),
    y: lx * Math.sin(rad) + ly * Math.cos(rad)
  };
}

export function computeSeatWorldCoords(
  seat: Pick<SeatLayoutSeat, 'lx' | 'ly'>,
  table: Pick<SeatLayoutTable, 'cx' | 'cy' | 'rotation'> | null | undefined
): { cx: number; cy: number } {
  const lx = seat.lx || 0;
  const ly = seat.ly || 0;
  if (!table) {
    return { cx: lx, cy: ly };
  }
  const rot = computeRotatedPoint(lx, ly, table.rotation || 0);
  return {
    cx: (table.cx || 0) + rot.x,
    cy: (table.cy || 0) + rot.y
  };
}

export function computeRotateAngle(
  cx: number,
  cy: number,
  x: number,
  y: number,
  snap15 = false
): number {
  const rawAngle = Math.atan2(y - cy, x - cx) * (180 / Math.PI) + 90;
  let rot = Math.round(rawAngle) % 360;
  if (rot > 180) rot -= 360;
  if (rot < -180) rot += 360;
  if (snap15) {
    rot = Math.round(rot / 15) * 15;
  }
  return rot;
}

export function computeLayoutDraftSignature(
  layoutObj: SeatLayoutData | null | undefined,
  zonesOverride: SeatLayoutZone[] | null = null
): string {
  if (!layoutObj) return '';
  const zonesList =
    Array.isArray(zonesOverride) && zonesOverride.length > 0
      ? zonesOverride
      : layoutObj.zones || [];
  const canonicalZones = zonesList
    .map((z) => ({
      id: String(z.id ?? ''),
      name: (z.name || '').trim(),
      note: z.note || null,
      polygon: z.polygon || null
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const canonicalTables = (layoutObj.tables || [])
    .map((t) => ({
      id: String(t.id ?? ''),
      label: t.label || '',
      zone_id: String(t.zone_id ?? ''),
      shape: t.shape || 'rect',
      arrangement: t.arrangement || 'two_sides',
      cx: Number(t.cx) || 0,
      cy: Number(t.cy) || 0,
      w: Number(t.w) || 0,
      h: Number(t.h) || 0,
      rotation: Number(t.rotation) || 0
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const canonicalSeats = (layoutObj.seats || [])
    .map((s) => ({
      code: s.code || '',
      origin_code: s.origin_code || s.code || '',
      table_id: s.table_id != null ? String(s.table_id) : null,
      zone_id: String(s.zone_id ?? ''),
      lx: Number(s.lx) || 0,
      ly: Number(s.ly) || 0,
      side_mode: s.side_mode || 'auto',
      side: s.side || null,
      tags: [...(s.tags || [])].sort(),
      priority: s.priority || 'normal',
      is_active: s.is_active !== false,
      adjacent_codes: [...(s.adjacent_codes || [])].sort(),
      opposite_codes: [...(s.opposite_codes || [])].sort()
    }))
    .sort((a, b) => a.code.localeCompare(b.code));
  return JSON.stringify({
    canvas_w: Number(layoutObj.canvas_w) || 1000,
    canvas_h: Number(layoutObj.canvas_h) || 625,
    grid_size: Number(layoutObj.grid_size) || 10,
    kiosk_map_rotation: Number(layoutObj.kiosk_map_rotation) || 0,
    background_image: layoutObj.background_image || null,
    background_opacity: layoutObj.background_opacity ?? 40,
    background_rect: layoutObj.background_rect || null,
    elements_json: layoutObj.elements_json || [],
    zones: canonicalZones,
    tables: canonicalTables,
    seats: canonicalSeats
  });
}

export function getNextDefaultZoneName(zones: SeatLayoutZone[] = []): string {
  const existingNames = new Set(zones.map((z) => (z.name || '').trim()));
  let code = 65 + zones.length;
  if (code > 90) code = 65;
  for (let i = 0; i < 26; i++) {
    const letter = String.fromCharCode(65 + ((code - 65 + i) % 26));
    const candidate = `${letter} 區`;
    if (!existingNames.has(candidate)) return candidate;
  }
  return `區域 ${zones.length + 1}`;
}

export function resolveZoneSelectValue(
  rawVal: string | number,
  zones: SeatLayoutZone[] = []
): ZoneId {
  const matched = zones.find((z) => String(z.id) === String(rawVal));
  if (matched) return matched.id;
  return /^\d+$/.test(String(rawVal)) ? Number(rawVal) : String(rawVal);
}

export function linkBidirectionalSeats(seats: SeatLayoutSeat[]): void {
  const seatMap = new Map(seats.map((s) => [s.code, s]));
  for (const s of seats) {
    for (const adjCode of s.adjacent_codes || []) {
      const neighbor = seatMap.get(adjCode);
      if (neighbor) {
        if (!Array.isArray(neighbor.adjacent_codes)) neighbor.adjacent_codes = [];
        if (!neighbor.adjacent_codes.includes(s.code)) {
          neighbor.adjacent_codes.push(s.code);
        }
      }
    }
    for (const oppCode of s.opposite_codes || []) {
      const neighbor = seatMap.get(oppCode);
      if (neighbor) {
        if (!Array.isArray(neighbor.opposite_codes)) neighbor.opposite_codes = [];
        if (!neighbor.opposite_codes.includes(s.code)) {
          neighbor.opposite_codes.push(s.code);
        }
      }
    }
  }
}
