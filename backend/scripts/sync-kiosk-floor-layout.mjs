import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { buildFloorMap } from '../../shared/floorMap.js';
import { dateOnly, toTaipeiDateString } from '../../shared/time.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });

const { default: prisma } = await import('../src/prismaClient.js');
const { default: displayBus } = await import('../src/services/display/displayBus.js');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_FLOOR_DEMO_PATH = path.resolve(
  __dirname,
  '../../frontend/tests/fixtures/floor-demo.json'
);

// Whitelist approved fixture labels; non-whitelisted labels (e.g. deprecated terms) are cleared
const ALLOWED_FIXTURE_LABELS = new Set([
  '櫃檯',
  '燙豆區',
  '拼豆牆',
  '置物櫃',
  '展示島',
  '沙發'
]);

// Compatible mapping from floor-demo.json table labels to legacy SeatLayout tables/seat prefixes
export const COMPAT_TABLE_MAPPING = [
  { demoLabel: 'A1', legacySeatPrefix: '6', legacyLabelMatches: ['桌6', '6'] },
  { demoLabel: 'A2', legacySeatPrefix: '7', legacyLabelMatches: ['桌7', '7'] },
  { demoLabel: 'A3', legacySeatPrefix: '8', legacyLabelMatches: ['桌8', '8'] },
  { demoLabel: 'A4', legacySeatPrefix: '9', legacyLabelMatches: ['桌9', '9'] },
  { demoLabel: 'B1', legacySeatPrefix: '1', legacyLabelMatches: ['桌1', '1'] },
  { demoLabel: 'B2', legacySeatPrefix: '2', legacyLabelMatches: ['桌2', '2'] },
  { demoLabel: 'B3', legacySeatPrefix: '3', legacyLabelMatches: ['桌3', '3'] },
  { demoLabel: 'B4', legacySeatPrefix: '4', legacyLabelMatches: ['桌4', '4'] },
  { demoLabel: 'B5', legacySeatPrefix: '5', legacyLabelMatches: ['桌5', '5'] },
  { demoLabel: 'C1', legacySeatPrefix: 'A1', legacyLabelMatches: ['A1', '長桌'] }
];

function computeRectFromPts(pts = []) {
  const xs = pts.map((p) => Number(p[0]) || 0);
  const ys = pts.map((p) => Number(p[1]) || 0);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return {
    minX,
    maxX,
    minY,
    maxY,
    w: maxX - minX,
    h: maxY - minY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2
  };
}

function normalizeLabel(label) {
  return String(label || '').replace(/\s+/g, '').trim();
}

function seatNumberSuffix(code) {
  const m = String(code || '').match(/-(\d+)$/);
  return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER;
}

/**
 * Convert floor-demo.json shapes into SeatLayout elements_json entries.
 */
export function convertDemoShapesToElements(shapes = []) {
  let hasEntranceDoor = false;
  return shapes.map((shape, idx) => {
    const kind = String(shape?.kind || '').trim();
    const pts = Array.isArray(shape?.pts) ? shape.pts : [];

    if (kind === 'wall' || kind === 'window') {
      return {
        id: `${kind}-${idx + 1}`,
        type: kind,
        points: pts.map((p) => [Math.round(Number(p[0]) || 0), Math.round(Number(p[1]) || 0)])
      };
    }

    const rect = computeRectFromPts(pts);
    if (kind === 'door') {
      const isEntrance = !hasEntranceDoor;
      if (isEntrance) hasEntranceDoor = true;
      return {
        id: `door-${idx + 1}`,
        type: 'door',
        cx: rect.cx,
        cy: rect.cy,
        w: rect.w,
        h: rect.h,
        rotation: 0,
        label: '入口',
        kiosk: isEntrance ? { entrance: true } : {}
      };
    }

    if (kind === 'pillar') {
      return {
        id: `pillar-${idx + 1}`,
        type: 'pillar',
        cx: rect.cx,
        cy: rect.cy,
        w: rect.w,
        h: rect.h,
        rotation: 0,
        label: shape.label || '柱',
        kiosk: {
          show: 'shape',
          color: shape.color || 'grey',
          pattern: 'none',
          icon: ''
        }
      };
    }

    const rawLabel = String(shape?.label || '').trim();
    const isApproved = ALLOWED_FIXTURE_LABELS.has(rawLabel);
    const cleanLabel = isApproved ? rawLabel : '';
    return {
      id: `fixture-${idx + 1}`,
      type: 'fixture',
      cx: rect.cx,
      cy: rect.cy,
      w: rect.w,
      h: rect.h,
      rotation: 0,
      label: cleanLabel,
      kiosk: isApproved
        ? {
            show: shape.show || 'shape',
            color: shape.color || 'grey',
            pattern: shape.pattern || 'none',
            icon: shape.icon || ''
          }
        : {
            show: 'shape',
            color: shape.color || 'grey',
            pattern: 'none',
            icon: ''
          }
    };
  });
}

function findLegacyTableMatch(mapping, existingTables, seatsByTableId) {
  // 1. Prefer matching by existing seat code prefix (e.g. '6-1' -> '6', 'A1-1' -> 'A1')
  for (const tbl of existingTables) {
    const tblSeats = seatsByTableId.get(tbl.id) || [];
    if (
      tblSeats.some((s) => {
        const prefix = String(s.code || '').split('-')[0];
        return prefix === mapping.legacySeatPrefix;
      })
    ) {
      return tbl;
    }
  }
  // 2. Fallback to normalized label matching (ignoring spaces)
  for (const tbl of existingTables) {
    const norm = normalizeLabel(tbl.label);
    if (mapping.legacyLabelMatches.includes(norm)) {
      return tbl;
    }
  }
  return null;
}

/**
 * Build target SeatLayout specification + verify via buildFloorMap.
 */
export function buildSyncedLayoutSpec({
  demoJson,
  existingLayout = null,
  useDemoCodes = false,
  layoutName = '門市實景平面圖 (報到機同步)'
}) {
  if (!demoJson || !Array.isArray(demoJson.tables) || !Array.isArray(demoJson.seats)) {
    throw new Error('無效的 floor-demo.json 結構');
  }

  const canvasW = Number(demoJson.w) || 720;
  const canvasH = Number(demoJson.h) || 1167;
  const elements = convertDemoShapesToElements(demoJson.shapes || []);

  const demoTableByLabel = new Map();
  demoJson.tables.forEach((t, idx) => {
    demoTableByLabel.set(t.label, { ...t, index: idx, rect: computeRectFromPts(t.pts || []) });
  });

  const demoSeatsByTableIndex = new Map();
  for (const s of demoJson.seats) {
    if (!demoSeatsByTableIndex.has(s.table)) demoSeatsByTableIndex.set(s.table, []);
    demoSeatsByTableIndex.get(s.table).push(s);
  }
  for (const list of demoSeatsByTableIndex.values()) {
    list.sort((a, b) => seatNumberSuffix(a.code) - seatNumberSuffix(b.code));
  }

  let zones = [];
  let tables = [];
  let seats = [];
  let rulesJson = {};
  let seatTileW = 60;
  let seatTileH = 46;
  let gridSize = 10;
  const tableMappings = [];

  if (useDemoCodes) {
    zones = [
      { key: 'zone_a', name: 'A 區', note: '靠窗四人桌', sort_order: 0, polygon: null },
      { key: 'zone_b', name: 'B 區', note: '中間四人桌', sort_order: 1, polygon: null },
      { key: 'zone_c', name: 'C 區', note: '靠牆長桌', sort_order: 2, polygon: null }
    ];

    tables = demoJson.tables.map((t, idx) => {
      const rect = computeRectFromPts(t.pts || []);
      const prefix = String(t.label || '')[0];
      const zoneKey = prefix === 'A' ? 'zone_a' : prefix === 'B' ? 'zone_b' : 'zone_c';
      const isLong = t.label === 'C1';
      return {
        key: `table_${idx}`,
        id: idx + 1,
        zone_key: zoneKey,
        label: t.label,
        shape: isLong ? 'long' : 'rect',
        arrangement: isLong ? 'one_side' : 'two_sides',
        cx: rect.cx,
        cy: rect.cy,
        w: rect.w,
        h: rect.h,
        rotation: 0,
        sort_order: idx
      };
    });

    seats = demoJson.seats.map((s, idx) => {
      const tbl = tables[s.table];
      return {
        code: s.code,
        table_key: tbl.key,
        table_id: tbl.id,
        zone_key: tbl.zone_key,
        lx: Math.round((Number(s.x) - tbl.cx) * 100) / 100,
        ly: Math.round((Number(s.y) - tbl.cy) * 100) / 100,
        side_mode: 'auto',
        side: null,
        tags: [],
        priority: 'normal',
        is_active: true,
        adjacent_codes: [],
        opposite_codes: [],
        sort_order: idx,
        origin_code: s.code
      };
    });
  } else {
    if (!existingLayout) {
      throw new Error('找不到現行 status = "published" 的 SeatLayout，無法以相容模式保留既有座位代號');
    }

    rulesJson = existingLayout.rules_json || {};
    seatTileW = Number(existingLayout.seat_tile_w) || 60;
    seatTileH = Number(existingLayout.seat_tile_h) || 46;
    gridSize = Number(existingLayout.grid_size) || 10;

    const existingZones = [...(existingLayout.zones || [])].sort(
      (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id - b.id
    );
    if (existingZones.length === 0) {
      throw new Error('現行 SeatLayout 沒有任何 SeatZone');
    }
    const zoneKeyById = new Map();
    zones = existingZones.map((z, idx) => {
      const key = `zone_${z.id}`;
      zoneKeyById.set(z.id, key);
      return {
        key,
        name: z.name,
        note: z.note || null,
        sort_order: Number(z.sort_order) || idx,
        polygon: z.polygon || null
      };
    });

    const existingTables = [...(existingLayout.tables || [])].sort(
      (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id - b.id
    );
    const existingSeats = [...(existingLayout.seats || [])];
    const seatsByTableId = new Map();
    for (const s of existingSeats) {
      if (!seatsByTableId.has(s.table_id)) seatsByTableId.set(s.table_id, []);
      seatsByTableId.get(s.table_id).push(s);
    }

    const usedLegacyTableIds = new Set();
    const mappedLegacySeatIds = new Set();

    tables = COMPAT_TABLE_MAPPING.map((mapping, idx) => {
      const demoTbl = demoTableByLabel.get(mapping.demoLabel);
      if (!demoTbl) {
        throw new Error(`floor-demo.json 缺少目標桌子 ${mapping.demoLabel}`);
      }
      const demoSeats = demoSeatsByTableIndex.get(demoTbl.index) || [];
      if (demoSeats.length !== 4) {
        throw new Error(`floor-demo.json 桌子 ${mapping.demoLabel} 預期 4 席，實際為 ${demoSeats.length}`);
      }

      const legacyTbl = findLegacyTableMatch(mapping, existingTables, seatsByTableId);
      if (!legacyTbl || usedLegacyTableIds.has(legacyTbl.id)) {
        throw new Error(`現行版面找不到或重複配對桌位前綴 ${mapping.legacySeatPrefix}（對應 ${mapping.demoLabel}）`);
      }
      usedLegacyTableIds.add(legacyTbl.id);

      const legacyTblSeats = [...(seatsByTableId.get(legacyTbl.id) || [])].sort(
        (a, b) =>
          seatNumberSuffix(a.code) - seatNumberSuffix(b.code) ||
          (a.sort_order ?? 0) - (b.sort_order ?? 0) ||
          String(a.code).localeCompare(String(b.code))
      );
      if (legacyTblSeats.length !== demoSeats.length) {
        throw new Error(
          `既有桌子「${legacyTbl.label}」座位數 (${legacyTblSeats.length}) 與 ${mapping.demoLabel} (${demoSeats.length}) 不符`
        );
      }

      const zoneKey = zoneKeyById.get(legacyTbl.zone_id) || zones[0].key;
      const tempTableId = idx + 1;
      const tableKey = `table_${legacyTbl.id}`;
      const isLong = mapping.demoLabel === 'C1';

      tableMappings.push({
        demo_label: mapping.demoLabel,
        legacy_label: legacyTbl.label,
        seats: legacyTblSeats.map((s) => s.code)
      });

      legacyTblSeats.forEach((legacySeat, sIdx) => {
        mappedLegacySeatIds.add(legacySeat.id);
        const demoSeat = demoSeats[sIdx];
        seats.push({
          code: legacySeat.code,
          table_key: tableKey,
          table_id: tempTableId,
          zone_key: zoneKey,
          lx: Math.round((Number(demoSeat.x) - demoTbl.rect.cx) * 100) / 100,
          ly: Math.round((Number(demoSeat.y) - demoTbl.rect.cy) * 100) / 100,
          side_mode: 'auto',
          side: null,
          tags: Array.isArray(legacySeat.tags) ? legacySeat.tags : [],
          priority: legacySeat.priority || 'normal',
          is_active: legacySeat.is_active !== false,
          adjacent_codes: Array.isArray(legacySeat.adjacent_codes) ? legacySeat.adjacent_codes : [],
          opposite_codes: Array.isArray(legacySeat.opposite_codes) ? legacySeat.opposite_codes : [],
          sort_order: Number(legacySeat.sort_order) ?? sIdx,
          origin_code: legacySeat.code
        });
      });

      return {
        key: tableKey,
        id: tempTableId,
        zone_key: zoneKey,
        label: legacyTbl.label,
        shape: isLong ? 'long' : legacyTbl.shape || 'rect',
        arrangement: isLong ? 'one_side' : legacyTbl.arrangement || 'two_sides',
        cx: demoTbl.rect.cx,
        cy: demoTbl.rect.cy,
        w: demoTbl.rect.w,
        h: demoTbl.rect.h,
        rotation: 0,
        sort_order: Number(legacyTbl.sort_order) ?? idx
      };
    });

    if (mappedLegacySeatIds.size !== existingSeats.length) {
      throw new Error(
        `相容映射僅涵蓋 ${mappedLegacySeatIds.size} / ${existingSeats.length} 個既有座位，為免遺漏既有預約座位已中止`
      );
    }
  }

  // Verify via shared buildFloorMap()
  const layoutDraftForVerify = {
    id: existingLayout?.id || 'draft',
    name: layoutName,
    canvas_w: canvasW,
    canvas_h: canvasH,
    kiosk_map_rotation: 0,
    elements_json: elements,
    tables,
    seats
  };
  const floorMap = buildFloorMap(layoutDraftForVerify);

  const seatCodes = seats.map((s) => s.code);
  const uniqueCodes = new Set(seatCodes);
  if (uniqueCodes.size !== seatCodes.length) {
    throw new Error('座位代號發生重複');
  }
  if (seats.length !== 40) {
    throw new Error(`預期總座位數為 40，實際為 ${seats.length}`);
  }
  if (floorMap.seats.some((s) => s.table < 0)) {
    throw new Error('buildFloorMap 驗算發現未關聯到桌子的孤兒座位');
  }
  if (floorMap.w !== canvasW || floorMap.h !== canvasH) {
    throw new Error(`buildFloorMap 畫布尺寸異常：預期 ${canvasW}x${canvasH}，實際 ${floorMap.w}x${floorMap.h}`);
  }
  if (!Array.isArray(floorMap.door) || floorMap.door[0] !== demoJson.door[0] || floorMap.door[1] !== demoJson.door[1]) {
    throw new Error(`buildFloorMap 入口門座標異常：預期 ${JSON.stringify(demoJson.door)}，實際 ${JSON.stringify(floorMap.door)}`);
  }

  const capacity = seats.filter((s) => s.is_active !== false && s.priority !== 'manual_only').length;

  return {
    layout: {
      name: layoutName,
      canvas_w: canvasW,
      canvas_h: canvasH,
      seat_tile_w: seatTileW,
      seat_tile_h: seatTileH,
      grid_size: gridSize,
      kiosk_map_rotation: 0,
      elements_json: elements,
      rules_json: rulesJson,
      capacity
    },
    zones,
    tables,
    seats,
    floorMap,
    tableMappings
  };
}

/**
 * Execute floor layout sync against DB (--dry-run | --draft | --publish).
 */
export async function runSyncKioskFloorLayout({
  mode = 'draft',
  useDemoCodes = false,
  fixturePath = DEFAULT_FLOOR_DEMO_PATH,
  client = prisma,
  now = new Date()
} = {}) {
  const validModes = new Set(['dry-run', 'draft', 'publish']);
  if (!validModes.has(mode)) {
    throw new Error(`不支援的模式：${mode}（僅支援 dry-run / draft / publish）`);
  }

  const rawJson = await fs.readFile(fixturePath, 'utf8');
  const demoJson = JSON.parse(rawJson);

  const existingPublished = await client.seatLayout.findFirst({
    where: { status: 'published' },
    orderBy: [{ effective_from: 'desc' }, { id: 'desc' }],
    include: {
      zones: { orderBy: { sort_order: 'asc' } },
      tables: { orderBy: { sort_order: 'asc' } },
      seats: { orderBy: { sort_order: 'asc' } }
    }
  });

  const spec = buildSyncedLayoutSpec({
    demoJson,
    existingLayout: existingPublished,
    useDemoCodes
  });

  const summary = {
    mode,
    use_demo_codes: useDemoCodes,
    source_layout_id: existingPublished?.id || null,
    canvas: { w: spec.layout.canvas_w, h: spec.layout.canvas_h, rotation: spec.layout.kiosk_map_rotation },
    counts: {
      shapes: spec.floorMap.shapes.length,
      zones: spec.zones.length,
      tables: spec.tables.length,
      seats: spec.seats.length,
      active_bookable_capacity: spec.layout.capacity
    },
    door: spec.floorMap.door,
    table_mappings: spec.tableMappings
  };

  if (mode === 'dry-run') {
    return { ...summary, floor_map: spec.floorMap, created_layout_id: null };
  }

  const todayStr = toTaipeiDateString(now);
  const effDate = dateOnly(todayStr);
  const actorName = 'sync-kiosk-floor-layout';

  const persisted = await client.$transaction(async (tx) => {
    if (mode === 'publish') {
      // Abort if any active future/today locked or checked-in booking holds a seat missing in new layout
      const activeNewCodes = new Set(
        spec.seats.filter((s) => s.is_active !== false).map((s) => s.code)
      );
      const lockedBookings = await tx.reservation.findMany({
        where: {
          status: { not: 'cancelled' },
          session: { session_date: { gte: effDate } },
          OR: [{ attendance: null }, { attendance: { notIn: ['completed', 'no_show'] } }],
          AND: [
            {
              OR: [
                { is_seat_locked: true },
                { seat_source: 'staff' },
                { attendance: 'checked_in' }
              ]
            }
          ]
        },
        select: { booking_ref: true, assigned_seats: true }
      });

      const missingDetails = [];
      for (const resv of lockedBookings) {
        for (const sc of resv.assigned_seats || []) {
          if (sc && !String(sc).startsWith('WAIT-') && !activeNewCodes.has(sc)) {
            missingDetails.push({ booking_ref: resv.booking_ref, missing_seat: sc });
          }
        }
      }
      if (missingDetails.length > 0) {
        const err = new Error(
          `發布中止：新版面缺少既有已鎖定預約座位 ${missingDetails.map((d) => `${d.booking_ref}:${d.missing_seat}`).join(', ')}`
        );
        err.code = 'MISSING_LOCKED_SEATS';
        err.missingDetails = missingDetails;
        throw err;
      }

      await tx.seatLayout.updateMany({
        where: { status: 'published', effective_from: effDate },
        data: { status: 'archived' }
      });
    }

    const createdLayout = await tx.seatLayout.create({
      data: {
        ...spec.layout,
        status: mode === 'publish' ? 'published' : 'draft',
        effective_from: mode === 'publish' ? effDate : null,
        created_by_name: actorName,
        published_by_name: mode === 'publish' ? actorName : null,
        published_at: mode === 'publish' ? now : null
      }
    });

    const zoneIdByKey = new Map();
    for (const z of spec.zones) {
      const createdZone = await tx.seatZone.create({
        data: {
          layout_id: createdLayout.id,
          name: z.name,
          note: z.note,
          sort_order: z.sort_order,
          polygon: z.polygon
        }
      });
      zoneIdByKey.set(z.key, createdZone.id);
    }

    const tableIdByKey = new Map();
    for (const t of spec.tables) {
      const zoneId = zoneIdByKey.get(t.zone_key);
      const createdTable = await tx.seatTable.create({
        data: {
          layout_id: createdLayout.id,
          zone_id: zoneId,
          label: t.label,
          shape: t.shape,
          arrangement: t.arrangement,
          cx: t.cx,
          cy: t.cy,
          w: t.w,
          h: t.h,
          rotation: t.rotation,
          sort_order: t.sort_order
        }
      });
      tableIdByKey.set(t.key, createdTable.id);
    }

    for (const s of spec.seats) {
      const zoneId = zoneIdByKey.get(s.zone_key);
      const tableId = tableIdByKey.get(s.table_key) || null;
      await tx.seat.create({
        data: {
          layout_id: createdLayout.id,
          table_id: tableId,
          zone_id: zoneId,
          code: s.code,
          lx: s.lx,
          ly: s.ly,
          side_mode: s.side_mode,
          side: s.side,
          tags: s.tags,
          priority: s.priority,
          is_active: s.is_active,
          adjacent_codes: s.adjacent_codes,
          opposite_codes: s.opposite_codes,
          sort_order: s.sort_order,
          origin_code: s.origin_code
        }
      });
    }

    if (mode === 'publish') {
      await tx.globalSetting.upsert({
        where: { id: 1 },
        update: { seat_layout_enabled: true },
        create: { id: 1, seat_layout_enabled: true }
      });
    }

    return createdLayout;
  });

  if (mode === 'publish') {
    displayBus.floorChanged();
  }

  return {
    ...summary,
    floor_map: spec.floorMap,
    created_layout_id: persisted.id,
    status: persisted.status
  };
}

function parseCliArgs(argv = []) {
  let mode = 'draft';
  let useDemoCodes = false;
  let fixturePath = DEFAULT_FLOOR_DEMO_PATH;

  for (const arg of argv) {
    if (arg === '--dry-run') mode = 'dry-run';
    else if (arg === '--draft') mode = 'draft';
    else if (arg === '--publish') mode = 'publish';
    else if (arg === '--use-demo-codes') useDemoCodes = true;
    else if (arg.startsWith('--fixture=')) {
      fixturePath = path.resolve(arg.slice('--fixture='.length));
    }
  }
  return { mode, useDemoCodes, fixturePath };
}

const isCliEntry = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isCliEntry) {
  const opts = parseCliArgs(process.argv.slice(2));
  runSyncKioskFloorLayout(opts)
    .then((res) => {
      const printable = {
        mode: res.mode,
        use_demo_codes: res.use_demo_codes,
        source_layout_id: res.source_layout_id,
        created_layout_id: res.created_layout_id,
        status: res.status || res.mode,
        canvas: res.canvas,
        counts: res.counts,
        door: res.door,
        table_mappings: res.table_mappings
      };
      console.log('[sync-kiosk-floor-layout] 同步驗算成功：');
      console.log(JSON.stringify(printable, null, 2));
    })
    .catch((err) => {
      console.error('[sync-kiosk-floor-layout] 執行失敗：', err.message);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect().catch(() => {});
    });
}
