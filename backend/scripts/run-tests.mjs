import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendDir = path.resolve(__dirname, '..');
const testDir = path.join(backendDir, 'test');
const domainTestDir = path.join(backendDir, 'tests', 'domain');

const testFiles = fs
  .readdirSync(testDir)
  .filter((name) => name.endsWith('.test.js'))
  .sort()
  .map((name) => path.join('test', name));

const domainFiles = fs.existsSync(domainTestDir)
  ? fs
      .readdirSync(domainTestDir)
      .filter((name) => name.endsWith('.test.js'))
      .sort()
      .map((name) => path.join('tests', 'domain', name))
  : [];

const allTestFiles = [...testFiles, ...domainFiles];

if (allTestFiles.length === 0) {
  console.error('[run-tests] No *.test.js files found in', testDir);
  process.exit(1);
}

const child = spawn(
  process.execPath,
  ['--test', '--test-concurrency=1', ...allTestFiles],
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
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});
