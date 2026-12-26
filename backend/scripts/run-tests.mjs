import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendDir = path.resolve(__dirname, '..');
const testDir = path.join(backendDir, 'test');
const domainTestDir = path.join(backendDir, 'tests', 'domain');
const legacyRoundsDir = path.join(backendDir, 'tests', 'legacy-rounds');

const isAll = process.argv.includes('--all');
const mode = isAll ? 'all' : 'fast';

function listTests(dir, relPrefix, exclude = new Set()) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.test.js') && !exclude.has(name))
    .sort()
    .map((name) => path.join(relPrefix, name));
}

const domainFiles = listTests(domainTestDir, path.join('tests', 'domain'));
const tailFile = path.join('test', 'zz_cleanup.test.js');

const selectedFiles = isAll
  ? [
      ...domainFiles,
      ...listTests(testDir, 'test', new Set(['zz_cleanup.test.js'])),
      ...listTests(legacyRoundsDir, path.join('tests', 'legacy-rounds')),
      tailFile
    ]
  : [
      ...domainFiles,
      path.join('test', 'imports.test.js'),
      path.join('tests', 'legacy-rounds', 'round46_item5_schema_parity.test.js'),
      path.join('test', 'bill.test.js'),
      path.join('test', 'floor_contract.test.js'),
      path.join('test', 'display_merge_security.test.js'),
      tailFile
    ];

if (selectedFiles.length === 0) {
  console.error('[run-tests] No *.test.js files selected for mode:', mode);
  process.exit(1);
}

const missingFiles = selectedFiles.filter((rel) => !fs.existsSync(path.join(backendDir, rel)));
if (missingFiles.length > 0) {
  console.error('[run-tests] Missing test files:', missingFiles);
  process.exit(1);
}

const startedAt = Date.now();
const child = spawn(
  process.execPath,
  ['--test', '--test-concurrency=1', ...selectedFiles],
  {
    cwd: backendDir,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      TZ: process.env.TZ || 'Asia/Taipei'
    },
    stdio: 'inherit'
  }
);

child.on('exit', (code, signal) => {
  const elapsed = ((Date.now() - startedAt) / 1000).toFixed(2);
  console.log(`[run-tests] mode=${mode} files=${selectedFiles.length} elapsed=${elapsed}s`);
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});
