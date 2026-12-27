// @ts-check
import prisma from '../../prismaClient.js';
import { resolveLayoutGeometry } from '../../../../shared/allocator/geometry.js';
import { dateOnly } from '../../../../shared/time.js';

/**
 * @typedef {import('@prisma/client').PrismaClient | import('@prisma/client').Prisma.TransactionClient} DbClient
 * @typedef {import('@prisma/client').SeatHold} SeatHoldRecord
 * @typedef {import('../../../../shared/allocator/geometry.js').AllocatorSeat} AllocatorSeat
 * @typedef {import('../../../../shared/allocator/geometry.js').AllocatorLayout} AllocatorLayout
 * @typedef {ReturnType<typeof resolveLayoutGeometry> & {
 *   id?: number,
 *   name?: string,
 *   status?: string,
 *   canvas_w?: number,
 *   canvas_h?: number,
 *   capacity?: number,
 *   is_legacy?: boolean,
 *   rules_json?: JsonRecord
 * }} ResolvedAllocatorLayout
 * @typedef {Record<string, unknown>} JsonRecord
 */

/**
 * Normalize a seat side value from DB string into AllocatorSeat side literal.
 * @param {string | null | undefined} side
 * @returns {'L' | 'R' | null}
 */
function normalizeSeatSide(side) {
  if (side === 'L') return 'L';
  if (side === 'R') return 'R';
  return null;
}

/**
 * Narrow an unknown JSON value into a plain key-value record.
 * @param {unknown} val
 * @returns {JsonRecord}
 */
function asRulesRecord(val) {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return /** @type {JsonRecord} */ (val);
  }
  return {};
}

/**
 * Return the built-in fallback seat layout when no published layout applies to the target date.
 * @returns {ResolvedAllocatorLayout}
 */
export function getLegacyFallbackLayout() {
  const zones = [
    { id: 1, name: 'A 區', note: '長桌區', sort_order: 0 },
    { id: 2, name: 'B 區', note: '四人桌區', sort_order: 1 }
  ];
  const tables = [
    { id: 101, zone_id: 1, label: 'A1', shape: 'long', arrangement: 'one_side', cx: 250, cy: 220, w: 60, h: 260, rotation: 0, sort_order: 0 },
    { id: 102, zone_id: 1, label: 'A2', shape: 'long', arrangement: 'one_side', cx: 250, cy: 460, w: 60, h: 260, rotation: 0, sort_order: 1 },
    { id: 201, zone_id: 2, label: 'B1', shape: 'rect', arrangement: 'two_sides', cx: 720, cy: 220, w: 70, h: 140, rotation: 0, sort_order: 0 },
    { id: 202, zone_id: 2, label: 'B2', shape: 'rect', arrangement: 'two_sides', cx: 720, cy: 460, w: 70, h: 140, rotation: 0, sort_order: 1 }
  ];
  /** @type {AllocatorSeat[]} */
  const seats = [
    { id: 1, table_id: 101, zone_id: 1, code: 'A1-1', lx: -40, ly: -90, side: 'L', side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 0 },
    { id: 2, table_id: 101, zone_id: 1, code: 'A1-2', lx: -40, ly: -30, side: 'L', side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 1 },
    { id: 3, table_id: 101, zone_id: 1, code: 'A1-3', lx: -40, ly: 30, side: 'L', side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 2 },
    { id: 4, table_id: 101, zone_id: 1, code: 'A1-4', lx: -40, ly: 90, side: 'L', side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 3 },
    { id: 5, table_id: 102, zone_id: 1, code: 'A2-1', lx: -40, ly: -90, side: 'L', side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 0 },
    { id: 6, table_id: 102, zone_id: 1, code: 'A2-2', lx: -40, ly: -30, side: 'L', side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 1 },
    { id: 7, table_id: 102, zone_id: 1, code: 'A2-3', lx: -40, ly: 30, side: 'L', side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 2 },
    { id: 8, table_id: 102, zone_id: 1, code: 'A2-4', lx: -40, ly: 90, side: 'L', side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 3 },
    { id: 9, table_id: 201, zone_id: 2, code: 'B1-1', lx: -45, ly: -35, side: 'L', side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 0 },
    { id: 10, table_id: 201, zone_id: 2, code: 'B1-2', lx: -45, ly: 35, side: 'L', side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 1 },
    { id: 11, table_id: 201, zone_id: 2, code: 'B1-3', lx: 45, ly: -35, side: 'R', side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 0 },
    { id: 12, table_id: 201, zone_id: 2, code: 'B1-4', lx: 45, ly: 35, side: 'R', side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 1 },
    { id: 13, table_id: 202, zone_id: 2, code: 'B2-1', lx: -45, ly: -35, side: 'L', side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 0 },
    { id: 14, table_id: 202, zone_id: 2, code: 'B2-2', lx: -45, ly: 35, side: 'L', side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 1 },
    { id: 15, table_id: 202, zone_id: 2, code: 'B2-3', lx: 45, ly: -35, side: 'R', side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 0 },
    { id: 16, table_id: 202, zone_id: 2, code: 'B2-4', lx: 45, ly: 35, side: 'R', side_mode: 'auto', priority: 'normal', is_active: true, sort_order: 1 }
  ];

  const rulesJson = {
    spread_tables: true,
    avoid_opposite: true,
    avoid_beside: true,
    zone_mode: 'empty_tables_first'
  };

  /** @type {AllocatorLayout} */
  const layout = {
    id: 0,
    name: '傳統寫死格局',
    status: 'published',
    canvas_w: 1000,
    canvas_h: 625,
    capacity: 16,
    is_legacy: true,
    zones,
    tables,
    seats,
    rules_json: rulesJson
  };
  return {
    ...resolveLayoutGeometry(layout),
    id: 0,
    name: '傳統寫死格局',
    status: 'published',
    canvas_w: 1000,
    canvas_h: 625,
    capacity: 16,
    is_legacy: true,
    rules_json: rulesJson
  };
}

/**
 * 取得特定日期生效的版面
 * @param {DbClient} [client]
 * @param {string | Date} [date]
 * @returns {Promise<ResolvedAllocatorLayout>}
 */
export async function getActiveLayoutForDate(client = prisma, date = new Date()) {
  const targetDate = dateOnly(date);

  const layout = await client.seatLayout.findFirst({
    where: {
      status: 'published',
      effective_from: { lte: targetDate }
    },
    orderBy: [
      { effective_from: 'desc' },
      { id: 'desc' }
    ],
    include: {
      zones: { orderBy: { sort_order: 'asc' } },
      tables: { orderBy: { sort_order: 'asc' } },
      seats: { orderBy: { sort_order: 'asc' } }
    }
  });

  if (!layout) {
    return getLegacyFallbackLayout();
  }

  /** @type {AllocatorLayout} */
  const typedLayout = {
    ...layout,
    seats: layout.seats.map((s) => ({
      ...s,
      side: normalizeSeatSide(s.side)
    }))
  };

  return {
    ...resolveLayoutGeometry(typedLayout),
    capacity: layout.capacity,
    rules_json: asRulesRecord(layout.rules_json)
  };
}

/**
 * 載入排位器的 Context（4.7.8）
 * @param {DbClient} [client]
 * @param {string | Date} [sessionDate]
 * @returns {Promise<{ layout: ResolvedAllocatorLayout, rules: JsonRecord, enabled: boolean }>}
 */
export async function loadAllocatorContext(client = prisma, sessionDate = new Date()) {
  const globalSetting = await client.globalSetting.findFirst();
  const enabled = Boolean(globalSetting?.seat_layout_enabled);

  const activeLayout = await getActiveLayoutForDate(client, sessionDate);
  const rules = asRulesRecord(activeLayout?.rules_json);

  return {
    layout: activeLayout,
    rules,
    enabled
  };
}

/**
 * Load active SeatHold rows for the given session IDs.
 * @param {DbClient} [client]
 * @param {Array<number | string>} [sessionIds]
 * @param {{ excludeBookingRef?: string | null }} [opts]
 * @returns {Promise<SeatHoldRecord[]>}
 */
export async function loadActiveSeatHolds(
  client = prisma,
  sessionIds = [],
  { excludeBookingRef = null } = {}
) {
  const numIds = [...new Set((sessionIds || []).map(Number))].filter(Number.isInteger);
  if (!numIds.length) return [];
  /** @type {import('@prisma/client').Prisma.SeatHoldWhereInput} */
  const where = {
    session_id: { in: numIds },
    status: 'active'
  };
  if (excludeBookingRef) {
    where.booking_ref = { not: excludeBookingRef };
  }
  return client.seatHold.findMany({ where });
}

/**
 * Convert SeatHold rows into synthetic pinned reservation blocks for allocator runs.
 * @param {SeatHoldRecord[]} [holds]
 * @returns {Array<{
 *   booking_ref: string,
 *   original_booking_ref: string,
 *   session_id: number,
 *   pax: number,
 *   assigned_seats: string[],
 *   status: 'confirmed',
 *   attendance: 'checked_in',
 *   is_seat_locked: true,
 *   seat_source: 'staff',
 *   is_pinned: true,
 *   is_seat_hold: true,
 *   hold_until: Date
 * }>}
 */
export function seatHoldsToPinnedReservations(holds = []) {
  return (holds || []).map((h) => ({
    booking_ref: `__HOLD_${h.booking_ref}__`,
    original_booking_ref: h.booking_ref,
    session_id: h.session_id,
    pax: h.pax,
    assigned_seats: Array.isArray(h.seat_codes) ? [...h.seat_codes] : [],
    status: 'confirmed',
    attendance: 'checked_in',
    is_seat_locked: true,
    seat_source: 'staff',
    is_pinned: true,
    is_seat_hold: true,
    hold_until: h.hold_until
  }));
}
