import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, '..');
const testsDir = path.join(frontendDir, 'tests');
const legacyRoundsDir = path.join(testsDir, 'legacy-rounds');

const isList = process.argv.includes('--list');
const EXCLUDED_FILES = new Set(['captureRound7.js', 'captureRound8.js']);

function listSpecs(dir, relPrefix) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.spec.js') && !EXCLUDED_FILES.has(name))
    .sort()
    .map((name) => path.posix.join(relPrefix, name));
}

const rawCoreSpecs = listSpecs(testsDir, 'tests');
const coreSpecs = [
  ...rawCoreSpecs.filter((f) => f === 'tests/admin-smoke.spec.js'),
  ...rawCoreSpecs.filter((f) => f !== 'tests/admin-smoke.spec.js')
];
const legacySpecs = listSpecs(legacyRoundsDir, 'tests/legacy-rounds');
const allSpecs = [...coreSpecs, ...legacySpecs];

if (allSpecs.length === 0) {
  console.error('[run-e2e-all] No *.spec.js files found.');
  process.exit(1);
}

const missing = allSpecs.filter((rel) => !fs.existsSync(path.join(frontendDir, rel)));
if (missing.length > 0) {
  console.error('[run-e2e-all] Missing spec files:', missing);
  process.exit(1);
}

if (isList) {
  for (const spec of allSpecs) {
    console.log(spec);
  }
  console.log(`[run-e2e-all] total=${allSpecs.length} (core=${coreSpecs.length}, legacy-rounds=${legacySpecs.length})`);
  process.exit(0);
}

const startedAt = Date.now();
let passed = 0;

for (let i = 0; i < allSpecs.length; i++) {
  const spec = allSpecs[i];
  console.log(`\n[run-e2e-all] (${i + 1}/${allSpecs.length}) Running ${spec}`);
  const result = spawnSync(process.execPath, [spec], {
    cwd: frontendDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      TZ: process.env.TZ || 'Asia/Taipei'
    }
  });

  if (result.status !== 0) {
    const elapsed = ((Date.now() - startedAt) / 1000).toFixed(2);
    console.error(`[run-e2e-all] FAILED at ${spec} (exit=${result.status ?? 1}) passed=${passed}/${allSpecs.length} elapsed=${elapsed}s`);
    process.exit(result.status ?? 1);
  }
  passed++;
}

const elapsed = ((Date.now() - startedAt) / 1000).toFixed(2);
console.log(`\n[run-e2e-all] passed=${passed}/${allSpecs.length} elapsed=${elapsed}s`);
