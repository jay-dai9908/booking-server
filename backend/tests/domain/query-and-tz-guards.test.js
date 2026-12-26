import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../../..');

test('Domain (B-3 & B-5): uploadFirmwareHandler projects { id: true } and does not fetch binary bytes when pruning', () => {
  const src = fs.readFileSync(path.join(ROOT, 'backend/src/controllers/kioskController.js'), 'utf8');
  const match = src.match(/const allFirmwares = await prisma\.kioskFirmware\.findMany\(\{([\s\S]*?)\}\);/);
  assert.ok(match, 'Should find kioskFirmware.findMany prune query in uploadFirmwareHandler');
  assert.match(match[1], /select:\s*\{\s*id:\s*true\s*\}/, 'kioskFirmware prune query must select { id: true } to avoid loading binary bytes into RAM');
});

test('Domain (B-5): Taipei timezone formatting and overnight bookedMinutes hold under TZ=America/Los_Angeles', () => {
  const script = `
    import assert from 'node:assert/strict';
    import { extractTimeHHMM, bookedMinutes } from './frontend/src/utils/admin/floorSelectors.js';
    assert.equal(extractTimeHHMM('2026-12-26T23:30:00+08:00'), '23:30');
    assert.equal(bookedMinutes({ start_time: '23:00', end_time: '01:00' }), 120);
    assert.equal(bookedMinutes({ sessions: [{ start_time: '23:00', end_time: '00:00' }, { start_time: '00:00', end_time: '01:00' }] }), 120);
    console.log('TZ_GUARD_OK');
  `;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: ROOT,
    env: { ...process.env, TZ: 'America/Los_Angeles' },
    encoding: 'utf8'
  });
  assert.match(out, /TZ_GUARD_OK/);
});
