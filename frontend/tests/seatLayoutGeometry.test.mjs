import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
  linkBidirectionalSeats,
  isRectElement,
  resolveRectElementBox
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

test('isRectElement and resolveRectElementBox decode floor-demo cx/cy shapes accurately', () => {
  const demo = JSON.parse(
    fs.readFileSync(new URL('./fixtures/floor-demo.json', import.meta.url), 'utf8')
  );
  const rectShapes = demo.shapes.filter((s) => s.kind !== 'wall' && s.kind !== 'window');
  assert.equal(rectShapes.length, 10);

  const elements = rectShapes.map((shape, idx) => {
    const xs = shape.pts.map((p) => p[0]);
    const ys = shape.pts.map((p) => p[1]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const w = maxX - minX;
    const h = maxY - minY;
    return {
      id: `${shape.kind}-${idx}`,
      type: shape.kind,
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
      w,
      h,
      label: shape.label,
      _expectedMinX: minX,
      _expectedMinY: minY
    };
  });

  for (const el of elements) {
    assert.equal(isRectElement(el.type), true, `Expected rect element: ${el.type}`);
    const box = resolveRectElementBox(el);
    assert.equal(box.x, el._expectedMinX, `${el.label} x mismatch`);
    assert.equal(box.y, el._expectedMinY, `${el.label} y mismatch`);
    assert.equal(box.w, el.w);
    assert.equal(box.h, el.h);
    assert.equal(box.cx, el.cx);
    assert.equal(box.cy, el.cy);
    assert.equal(box.x === 0 && box.y === 0, false, `${el.label} must not collapse to (0, 0)`);
  }

  const byTypeAndLabel = (type, label) =>
    resolveRectElementBox(elements.find((e) => e.type === type && e.label === label));
  assert.deepEqual(byTypeAndLabel('door', '入口'), { x: 330, y: 1153, w: 90, h: 14, cx: 375, cy: 1160 });
  assert.deepEqual(byTypeAndLabel('fixture', '櫃檯'), { x: 160, y: 960, w: 50, h: 200, cx: 185, cy: 1060 });
  assert.deepEqual(byTypeAndLabel('fixture', '燙豆區'), { x: 0, y: 1112, w: 160, h: 48, cx: 80, cy: 1136 });
  assert.deepEqual(byTypeAndLabel('fixture', '沙發'), { x: 535, y: 1087, w: 170, h: 68, cx: 620, cy: 1121 });

  assert.equal(isRectElement('wall'), false);
  assert.equal(isRectElement('window'), false);
  assert.equal(isRectElement(null), false);
});

test('resolveRectElementBox preserves legacy x/y elements and drag sync keeps cx/cy aligned', () => {
  const legacyZeroX = resolveRectElementBox({ x: 0, y: 120, w: 40, h: 80 });
  assert.deepEqual(legacyZeroX, { x: 0, y: 120, w: 40, h: 80, cx: 20, cy: 160 });

  const movedX = 220;
  const movedY = 340;
  const w = 160;
  const h = 48;
  const dragged = {
    x: movedX,
    y: movedY,
    cx: movedX + w / 2,
    cy: movedY + h / 2,
    w,
    h
  };
  assert.deepEqual(resolveRectElementBox(dragged), {
    x: 220,
    y: 340,
    w: 160,
    h: 48,
    cx: 300,
    cy: 364
  });
});
