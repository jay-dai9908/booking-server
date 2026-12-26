import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../..');
const baselinePath = path.join(__dirname, 'file-size-baseline.json');

const MAX_LINES = 500;
const SKIP_DIRS = new Set(['node_modules', 'dist']);
const TARGET_EXT_REGEX = /\.(js|jsx|ts|tsx)$/i;

const SCAN_ROOTS = [
  path.join(rootDir, 'backend', 'src'),
  path.join(rootDir, 'frontend', 'src'),
  path.join(rootDir, 'shared')
];

function toRepoPosixPath(filePath) {
  return path.relative(rootDir, filePath).replace(/\\/g, '/');
}

function countLines(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  return content.replace(/\r\n/g, '\n').split('\n').length;
}

function isExcludedPath(fullPath) {
  const rel = toRepoPosixPath(fullPath);
  return rel === 'shared/__tests__' || rel.startsWith('shared/__tests__/');
}

function collectSourceFiles(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (isExcludedPath(fullPath)) continue;
    if (entry.isDirectory()) {
      collectSourceFiles(fullPath, files);
    } else if (entry.isFile() && TARGET_EXT_REGEX.test(entry.name)) {
      files.push(fullPath);
    }
  }
  return files;
}

let baseline;
try {
  const raw = fs.readFileSync(baselinePath, 'utf8');
  baseline = JSON.parse(raw);
  if (!baseline || typeof baseline !== 'object' || Array.isArray(baseline)) {
    throw new Error('file-size-baseline.json must be a JSON object');
  }
} catch (err) {
  console.error(`[check-file-size] Failed to read baseline: ${err.message}`);
  process.exit(1);
}

const files = [];
for (const scanRoot of SCAN_ROOTS) {
  collectSourceFiles(scanRoot, files);
}

const scannedMap = new Map();
for (const file of files) {
  const rel = toRepoPosixPath(file);
  scannedMap.set(rel, countLines(file));
}

const violations = [];
const tips = [];

for (const [rel, lines] of [...scannedMap.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  const hasBaseline = Object.prototype.hasOwnProperty.call(baseline, rel);
  if (hasBaseline) {
    const limit = Number(baseline[rel]);
    if (!Number.isFinite(limit) || limit <= 0) {
      violations.push({ rel, lines, limit: MAX_LINES, kind: 'invalid-baseline' });
    } else if (lines > limit) {
      violations.push({ rel, lines, limit, kind: 'baseline-exceeded' });
    } else if (lines <= MAX_LINES) {
      tips.push(`建議移出白名單（已縮減至 <= ${MAX_LINES} 行）：${rel} (${lines}/${limit})`);
    }
  } else if (lines > MAX_LINES) {
    violations.push({ rel, lines, limit: MAX_LINES, kind: 'over-max-lines' });
  }
}

for (const rel of Object.keys(baseline).sort()) {
  if (!scannedMap.has(rel)) {
    tips.push(`建議移出白名單（檔案已不存在或不在掃描範圍）：${rel}`);
  }
}

if (tips.length > 0) {
  for (const tip of tips) {
    console.log(`[check-file-size] TIP: ${tip}`);
  }
}

const baselineCount = Object.keys(baseline).length;

if (violations.length > 0) {
  console.error(`\n[check-file-size] FAILED: ${violations.length} file(s) violated the ${MAX_LINES}-line ratchet gate:`);
  for (const v of violations) {
    console.error(`  - ${v.rel}: ${v.lines} lines (limit: ${v.limit}, +${v.lines - v.limit}) [${v.kind}]`);
  }
  console.error(`[check-file-size] 掃描檔數=${scannedMap.size}, 白名單數=${baselineCount}, 違規數=${violations.length}`);
  process.exit(1);
}

console.log(`✔ check-file-size: 掃描檔數=${scannedMap.size}, 白名單數=${baselineCount}, 違規數=0`);
