import type {
  LayoutElement,
  SeatLayoutData,
  SeatLayoutSeat,
  SeatLayoutTable,
  ZoneId
} from './layoutGeometry';

export type PresetKind = '4p' | 'long' | 'round' | 'single' | 'standalone';

export function buildPresetTableAndSeats(
  type: PresetKind,
  layout: SeatLayoutData,
  currentZoneId: ZoneId | null,
  nowMs: number = Date.now()
): {
  newTable: SeatLayoutTable | null;
  newSeats: SeatLayoutSeat[];
  standaloneSeat: SeatLayoutSeat | null;
} {
  const zoneId: ZoneId = currentZoneId || layout.zones?.[0]?.id || 1;
  if (type === 'standalone') {
    const existingCodes = (layout.seats || []).map((s) => s.code);
    let sNum = 1;
    while (existingCodes.includes(`S-${sNum}`)) {
      sNum++;
    }
    const sCode = `S-${sNum}`;
    const standaloneCount = (layout.seats || []).filter((s) => s.table_id == null).length;
    const standaloneSeat: SeatLayoutSeat = {
      id: nowMs,
      code: sCode,
      table_id: null,
      zone_id: zoneId,
      lx: 200 + (standaloneCount % 6) * 60,
      ly: 200 + Math.floor(standaloneCount / 6) * 60,
      side_mode: 'auto',
      priority: 'normal',
      is_active: true,
      adjacent_codes: [],
      opposite_codes: [],
      sort_order: layout.seats?.length || 0,
      origin_code: sCode
    };
    return { newTable: null, newSeats: [], standaloneSeat };
  }

  const existingTableLabels = (layout.tables || []).map((t) => t.label);
  const existingSeatCodes = (layout.seats || []).map((s) => s.code);
  let nextNum = 1;
  while (
    existingTableLabels.includes(String(nextNum)) ||
    existingTableLabels.includes(`桌 ${nextNum}`) ||
    existingSeatCodes.some((c) => c.startsWith(`${nextNum}-`))
  ) {
    nextNum++;
  }
  const tableLabel = `桌 ${nextNum}`;
  const tableKey = `table_${nowMs}`;
  const tblCount = layout.tables?.length || 0;
  const cx = 160 + (tblCount % 4) * 160;
  const cy = 180 + Math.floor(tblCount / 4) * 180;

  let newTable: SeatLayoutTable | null = null;
  let newSeats: SeatLayoutSeat[] = [];

  if (type === '4p') {
    newTable = {
      id: nowMs,
      key: tableKey,
      zone_id: zoneId,
      label: tableLabel,
      shape: 'rect',
      arrangement: 'two_sides',
      cx,
      cy,
      w: 70,
      h: 140,
      rotation: 0,
      sort_order: tblCount
    };
    newSeats = [
      { code: `${nextNum}-1`, table_id: newTable.id, table_key: tableKey, zone_id: zoneId, lx: -45, ly: -35, side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 0 },
      { code: `${nextNum}-2`, table_id: newTable.id, table_key: tableKey, zone_id: zoneId, lx: -45, ly: 35, side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 1 },
      { code: `${nextNum}-3`, table_id: newTable.id, table_key: tableKey, zone_id: zoneId, lx: 45, ly: -35, side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 2 },
      { code: `${nextNum}-4`, table_id: newTable.id, table_key: tableKey, zone_id: zoneId, lx: 45, ly: 35, side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 3 }
    ];
  } else if (type === 'long') {
    newTable = {
      id: nowMs,
      key: tableKey,
      zone_id: zoneId,
      label: tableLabel,
      shape: 'long',
      arrangement: 'one_side',
      cx,
      cy,
      w: 60,
      h: 260,
      rotation: 0,
      sort_order: tblCount
    };
    newSeats = [
      { code: `${nextNum}-1`, table_id: newTable.id, table_key: tableKey, zone_id: zoneId, lx: -40, ly: -90, side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 0 },
      { code: `${nextNum}-2`, table_id: newTable.id, table_key: tableKey, zone_id: zoneId, lx: -40, ly: -30, side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 1 },
      { code: `${nextNum}-3`, table_id: newTable.id, table_key: tableKey, zone_id: zoneId, lx: -40, ly: 30, side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 2 },
      { code: `${nextNum}-4`, table_id: newTable.id, table_key: tableKey, zone_id: zoneId, lx: -40, ly: 90, side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 3 }
    ];
  } else if (type === 'round') {
    newTable = {
      id: nowMs,
      key: tableKey,
      zone_id: zoneId,
      label: tableLabel,
      shape: 'round',
      arrangement: 'two_sides',
      cx,
      cy,
      w: 120,
      h: 120,
      rotation: 0,
      sort_order: tblCount
    };
    const r = 45;
    newSeats = [
      { code: `${nextNum}-1`, table_id: newTable.id, table_key: tableKey, zone_id: zoneId, lx: -r, ly: 0, side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 0 },
      { code: `${nextNum}-2`, table_id: newTable.id, table_key: tableKey, zone_id: zoneId, lx: 0, ly: -r, side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 1 },
      { code: `${nextNum}-3`, table_id: newTable.id, table_key: tableKey, zone_id: zoneId, lx: r, ly: 0, side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 2 },
      { code: `${nextNum}-4`, table_id: newTable.id, table_key: tableKey, zone_id: zoneId, lx: 0, ly: r, side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 3 }
    ];
  } else if (type === 'single') {
    newTable = {
      id: nowMs,
      key: tableKey,
      zone_id: zoneId,
      label: tableLabel,
      shape: 'rect',
      arrangement: 'one_side',
      cx,
      cy,
      w: 50,
      h: 50,
      rotation: 0,
      sort_order: tblCount
    };
    newSeats = [
      { code: `${nextNum}-1`, table_id: newTable.id, table_key: tableKey, zone_id: zoneId, lx: 0, ly: 0, side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 0 }
    ];
  }

  return { newTable, newSeats, standaloneSeat: null };
}

export function buildEnvElement(
  type: 'door' | 'counter' | 'pillar',
  nowMs: number = Date.now()
): LayoutElement | null {
  const id = `${type}_${nowMs}`;
  if (type === 'door') {
    return { id, type: 'door', x: 50, y: 150, cx: 57, cy: 180, w: 14, h: 60, rotation: 0, label: '大門' };
  }
  if (type === 'counter') {
    return { id, type: 'counter', x: 120, y: 60, cx: 190, cy: 87.5, w: 140, h: 55, rotation: 0, label: '服務櫃檯' };
  }
  if (type === 'pillar') {
    return { id, type: 'pillar', x: 280, y: 180, cx: 300, cy: 200, w: 40, h: 40, rotation: 0, label: '柱子' };
  }
  return null;
}

export function buildWallOrWindowElement(
  tool: 'draw_wall' | 'draw_window',
  points: number[][],
  nowMs: number = Date.now()
): LayoutElement {
  const elemType = tool === 'draw_window' ? 'window' : 'wall';
  return {
    id: `${elemType}_${nowMs}`,
    type: elemType,
    points,
    thickness: elemType === 'wall' ? 4 : 3
  };
}

export type AlignMode =
  | 'left'
  | 'center_h'
  | 'right'
  | 'top'
  | 'center_v'
  | 'bottom'
  | 'dist_h'
  | 'dist_v';

export function computeAlignedObjects(
  tables: SeatLayoutTable[],
  seats: SeatLayoutSeat[],
  selectedTableIds: number[],
  selectedSeatCodes: string[],
  type: AlignMode
): { tables: SeatLayoutTable[]; seats: SeatLayoutSeat[]; changed: boolean } {
  const selectedObjects: Array<
    | { type: 'table'; id: number; cx: number; cy: number; w: number; h: number }
    | { type: 'seat'; id: string; cx: number; cy: number; w: number; h: number }
  > = [
    ...tables
      .filter((t) => selectedTableIds.includes(t.id))
      .map((t) => ({ type: 'table' as const, id: t.id, cx: t.cx, cy: t.cy, w: t.w, h: t.h })),
    ...seats
      .filter((s) => s.table_id == null && selectedSeatCodes.includes(s.code))
      .map((s) => ({ type: 'seat' as const, id: s.code, cx: s.lx, cy: s.ly, w: 36, h: 28 }))
  ];

  if (selectedObjects.length < 2) {
    return { tables, seats, changed: false };
  }

  let updatedTables = [...tables];
  let updatedSeats = [...seats];

  const applyCenter = (
    objId: number | string,
    objType: 'table' | 'seat',
    newCx: number | undefined,
    newCy: number | undefined
  ) => {
    if (objType === 'table') {
      updatedTables = updatedTables.map((t) =>
        t.id === objId
          ? {
              ...t,
              cx: newCx !== undefined ? newCx : t.cx,
              cy: newCy !== undefined ? newCy : t.cy
            }
          : t
      );
    } else {
      updatedSeats = updatedSeats.map((s) =>
        s.code === objId
          ? {
              ...s,
              lx: newCx !== undefined ? newCx : s.lx,
              ly: newCy !== undefined ? newCy : s.ly
            }
          : s
      );
    }
  };

  if (type === 'left') {
    const minCx = Math.min(...selectedObjects.map((o) => o.cx));
    selectedObjects.forEach((o) => applyCenter(o.id, o.type, minCx, undefined));
  } else if (type === 'center_h') {
    const avgCx = Math.round(selectedObjects.reduce((sum, o) => sum + o.cx, 0) / selectedObjects.length);
    selectedObjects.forEach((o) => applyCenter(o.id, o.type, avgCx, undefined));
  } else if (type === 'right') {
    const maxCx = Math.max(...selectedObjects.map((o) => o.cx));
    selectedObjects.forEach((o) => applyCenter(o.id, o.type, maxCx, undefined));
  } else if (type === 'top') {
    const minCy = Math.min(...selectedObjects.map((o) => o.cy));
    selectedObjects.forEach((o) => applyCenter(o.id, o.type, undefined, minCy));
  } else if (type === 'center_v') {
    const avgCy = Math.round(selectedObjects.reduce((sum, o) => sum + o.cy, 0) / selectedObjects.length);
    selectedObjects.forEach((o) => applyCenter(o.id, o.type, undefined, avgCy));
  } else if (type === 'bottom') {
    const maxCy = Math.max(...selectedObjects.map((o) => o.cy));
    selectedObjects.forEach((o) => applyCenter(o.id, o.type, undefined, maxCy));
  } else if (type === 'dist_h' && selectedObjects.length >= 3) {
    const sorted = [...selectedObjects].sort((a, b) => a.cx - b.cx);
    const minCx = sorted[0].cx;
    const maxCx = sorted[sorted.length - 1].cx;
    const step = (maxCx - minCx) / (sorted.length - 1);
    sorted.forEach((o, i) => applyCenter(o.id, o.type, Math.round(minCx + step * i), undefined));
  } else if (type === 'dist_v' && selectedObjects.length >= 3) {
    const sorted = [...selectedObjects].sort((a, b) => a.cy - b.cy);
    const minCy = sorted[0].cy;
    const maxCy = sorted[sorted.length - 1].cy;
    const step = (maxCy - minCy) / (sorted.length - 1);
    sorted.forEach((o, i) => applyCenter(o.id, o.type, undefined, Math.round(minCy + step * i)));
  }

  return { tables: updatedTables, seats: updatedSeats, changed: true };
}
