import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WEIGHTS,
  normalizeLayoutRules,
  snapValue,
  computeRotatedPoint,
  computeSeatWorldCoords,
  computeRotateAngle,
  computeLayoutDraftSignature,
  getNextDefaultZoneName,
  resolveZoneSelectValue,
  linkBidirectionalSeats
} from '../src/components/admin/seatLayout/layoutGeometry.ts';
import {
  buildPresetTableAndSeats,
  buildEnvElement,
  buildWallOrWindowElement,
  computeAlignedObjects
} from '../src/components/admin/seatLayout/layoutPresetsAndAlign.ts';
import {
  buildSingleTableCopy,
  buildCopiedSelection
} from '../src/components/admin/seatLayout/layoutCopyAndMarquee.ts';

test('snapValue snaps when gridSnap is true and respects gridSize override', () => {
  assert.equal(snapValue(144, true, 10), 140);
  assert.equal(snapValue(146, true, 10), 150);
  assert.equal(snapValue(144, true, 25), 150);
  assert.equal(snapValue(144, false, 10), 144);
});

test('computeRotatedPoint and computeSeatWorldCoords handle 90deg table rotation accurately', () => {
  const rot = computeRotatedPoint(45, -35, 90);
  assert.equal(Math.round(rot.x), 35);
  assert.equal(Math.round(rot.y), 45);

  const world = computeSeatWorldCoords(
    { lx: 45, ly: 0 },
    { cx: 200, cy: 300, rotation: 90 }
  );
  assert.equal(Math.round(world.cx), 200);
  assert.equal(Math.round(world.cy), 345);

  const standalone = computeSeatWorldCoords({ lx: 120, ly: 80 }, null);
  assert.deepEqual(standalone, { cx: 120, cy: 80 });
});

test('computeRotateAngle computes bounded angles and 15deg snap', () => {
  assert.equal(computeRotateAngle(100, 100, 200, 100, false), 90);
  assert.equal(computeRotateAngle(100, 100, 100, 200, false), 180);
  assert.equal(computeRotateAngle(100, 100, 150, 90, true) % 15, 0);
});

test('normalizeLayoutRules maps legacy spread_across_zones and preserves default weights', () => {
  const normalized = normalizeLayoutRules({
    zone_mode: 'spread_across_zones',
    avoid_opposite: false,
    weights: { ...DEFAULT_WEIGHTS, beside: 12 }
  });
  assert.equal(normalized.zone_mode, 'empty_tables_first');
  assert.equal(normalized.avoid_opposite, false);
  assert.equal(normalized.spread_tables, true);
  assert.equal(normalized.weights.beside, 12);
  assert.equal(normalized.weights.last, DEFAULT_WEIGHTS.last);
});

test('buildPresetTableAndSeats, buildWallOrWindowElement, and buildEnvElement create non-colliding entities', () => {
  const baseLayout = {
    zones: [{ id: 10, name: 'A 區' }],
    tables: [{ id: 1, label: '桌 1', zone_id: 10, cx: 160, cy: 180, w: 70, h: 140 }],
    seats: [{ code: '1-1', table_id: 1, zone_id: 10, lx: 0, ly: 0 }]
  };
  const preset4p = buildPresetTableAndSeats('4p', baseLayout, 10, 5000);
  assert.equal(preset4p.newTable?.label, '桌 2');
  assert.equal(preset4p.newSeats.length, 4);
  assert.deepEqual(preset4p.newSeats.map((s) => s.code), ['2-1', '2-2', '2-3', '2-4']);

  const standalone = buildPresetTableAndSeats('standalone', baseLayout, 10, 6000);
  assert.equal(standalone.standaloneSeat?.code, 'S-1');
  assert.equal(standalone.standaloneSeat?.table_id, null);

  const wall = buildWallOrWindowElement('draw_wall', [[10, 20], [110, 20]], 7000);
  assert.equal(wall.id, 'wall_7000');
  assert.equal(wall.thickness, 4);

  const door = buildEnvElement('door', 8000);
  assert.equal(door?.label, '大門');
});

test('computeAlignedObjects aligns centers and distributes 3+ objects evenly', () => {
  const tables = [
    { id: 1, label: '1', zone_id: 1, cx: 100, cy: 100, w: 60, h: 60 },
    { id: 2, label: '2', zone_id: 1, cx: 160, cy: 180, w: 60, h: 60 },
    { id: 3, label: '3', zone_id: 1, cx: 280, cy: 240, w: 60, h: 60 }
  ];
  const left = computeAlignedObjects(tables, [], [1, 2, 3], [], 'left');
  assert.equal(left.changed, true);
  assert.deepEqual(left.tables.map((t) => t.cx), [100, 100, 100]);

  const distH = computeAlignedObjects(tables, [], [1, 2, 3], [], 'dist_h');
  assert.deepEqual(distH.tables.map((t) => t.cx), [100, 190, 280]);
});

test('computeLayoutDraftSignature is deterministic across entity orderings', () => {
  const sigA = computeLayoutDraftSignature({
    zones: [{ id: 2, name: 'B 區' }, { id: 1, name: 'A 區' }],
    tables: [{ id: 20, label: '桌 2', zone_id: 2, cx: 200, cy: 200, w: 70, h: 140 }],
    seats: [{ code: '2-1', zone_id: 2, lx: 0, ly: 0, adjacent_codes: ['2-2', '1-1'] }]
  });
  const sigB = computeLayoutDraftSignature({
    zones: [{ id: 1, name: 'A 區' }, { id: 2, name: 'B 區' }],
    tables: [{ id: 20, label: '桌 2', zone_id: 2, cx: 200, cy: 200, w: 70, h: 140 }],
    seats: [{ code: '2-1', zone_id: 2, lx: 0, ly: 0, adjacent_codes: ['1-1', '2-2'] }]
  });
  assert.equal(sigA, sigB);
});

test('zone helpers, batch copy, and bidirectional seat linking preserve invariants', () => {
  assert.equal(getNextDefaultZoneName([{ id: 1, name: 'A 區' }]), 'B 區');
  assert.equal(resolveZoneSelectValue('12', [{ id: 12, name: 'A 區' }]), 12);
  assert.equal(resolveZoneSelectValue('tmp-1', [{ id: 'tmp-1', name: 'B 區' }]), 'tmp-1');

  const copyOne = buildSingleTableCopy(
    [{ id: 1, label: '桌 1', zone_id: 1, cx: 100, cy: 100, w: 70, h: 140 }],
    [{ code: '1-1', table_id: 1, zone_id: 1, lx: -30, ly: 0 }],
    1,
    9000
  );
  assert.equal(copyOne?.newLabel, '桌 2');
  assert.equal(copyOne?.newSeats[0].code, '2-1');

  const batch = buildCopiedSelection(
    [{ id: 1, label: '桌 1', zone_id: 1, cx: 100, cy: 100, w: 70, h: 140 }],
    [
      { code: '1-1', table_id: 1, zone_id: 1, lx: -30, ly: 0 },
      { code: 'S-1', table_id: null, zone_id: 1, lx: 300, ly: 300 }
    ],
    [1],
    ['S-1']
  );
  assert.equal(batch.newTables[0].label, '桌 2');
  assert.equal(batch.newStandaloneSeats[0].code, 'S-2');

  const seats = [
    { code: '1-1', zone_id: 1, lx: 0, ly: 0, adjacent_codes: ['1-2'], opposite_codes: [] },
    { code: '1-2', zone_id: 1, lx: 50, ly: 0, adjacent_codes: [], opposite_codes: [] }
  ];
  linkBidirectionalSeats(seats);
  assert.deepEqual(seats[1].adjacent_codes, ['1-1']);
});
