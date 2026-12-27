import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendSrcDir = path.resolve(__dirname, '../src');

/**
 * Recursively collect all .js files under a directory, sorted lexicographically.
 * @param {string} dir
 * @param {string[]} [out]
 * @returns {string[]}
 */
function collectJsFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectJsFiles(fullPath, out);
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      out.push(fullPath);
    }
  }
  return out;
}

/**
 * Strip single-line and multi-line JS comments while preserving string and template literals.
 * @param {string} source
 * @returns {string}
 */
function stripJsComments(source) {
  let out = '';
  let i = 0;
  const n = source.length;
  let state = 'code'; // 'code' | 'single' | 'double' | 'template' | 'line_comment' | 'block_comment'

  while (i < n) {
    const ch = source[i];
    const next = i + 1 < n ? source[i + 1] : '';

    if (state === 'code') {
      if (ch === '/' && next === '/') {
        state = 'line_comment';
        i += 2;
        continue;
      }
      if (ch === '/' && next === '*') {
        state = 'block_comment';
        out += ' ';
        i += 2;
        continue;
      }
      if (ch === "'") {
        state = 'single';
        out += ch;
        i += 1;
        continue;
      }
      if (ch === '"') {
        state = 'double';
        out += ch;
        i += 1;
        continue;
      }
      if (ch === '`') {
        state = 'template';
        out += ch;
        i += 1;
        continue;
      }
      out += ch;
      i += 1;
      continue;
    }

    if (state === 'line_comment') {
      if (ch === '\n' || ch === '\r') {
        state = 'code';
        out += ch;
      }
      i += 1;
      continue;
    }

    if (state === 'block_comment') {
      if (ch === '*' && next === '/') {
        state = 'code';
        i += 2;
        continue;
      }
      if (ch === '\n') out += '\n';
      i += 1;
      continue;
    }

    // String or template literal states
    out += ch;
    if (ch === '\\' && i + 1 < n) {
      out += next;
      i += 2;
      continue;
    }
    if (
      (state === 'single' && ch === "'") ||
      (state === 'double' && ch === '"') ||
      (state === 'template' && ch === '`')
    ) {
      state = 'code';
    }
    i += 1;
  }

  return out;
}

const IMPORT_SIDE_EFFECT_RE = /(?:^|[;\r\n}])\s*import\s+['"](\.[^'"]+)['"]/g;
const IMPORT_FROM_RE =
  /(?:^|[;\r\n}])\s*import\s+(?:[A-Za-z_$][\w$]*|\*\s+as\s+[A-Za-z_$][\w$]*|\{[^}]*\}(?:\s*,\s*[A-Za-z_$][\w$]*)?|[A-Za-z_$][\w$]*\s*,\s*(?:\{[^}]*\}|\*\s+as\s+[A-Za-z_$][\w$]*))\s+from\s+['"](\.[^'"]+)['"]/g;
const EXPORT_FROM_RE =
  /(?:^|[;\r\n}])\s*export\s+(?:\*(?:\s+as\s+[A-Za-z_$][\w$]*)?|\{[^}]*\})\s+from\s+['"](\.[^'"]+)['"]/g;

/**
 * Extract relative ESM import/export specifiers from stripped source text.
 * @param {string} strippedCode
 * @returns {string[]}
 */
function extractRelativeSpecifiers(strippedCode) {
  const specs = new Set();
  for (const regex of [IMPORT_SIDE_EFFECT_RE, IMPORT_FROM_RE, EXPORT_FROM_RE]) {
    regex.lastIndex = 0;
    let match;
    while ((match = regex.exec(strippedCode)) !== null) {
      if (match[1]) specs.add(match[1]);
    }
  }
  return [...specs].sort();
}

/**
 * Resolve a relative specifier to a .js file inside backend/src.
 * @param {string} fromFile
 * @param {string} specifier
 * @returns {string | null}
 */
function resolveBackendSourceTarget(fromFile, specifier) {
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [base, `${base}.js`, path.join(base, 'index.js')];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile() && candidate.endsWith('.js')) {
      const rel = path.relative(backendSrcDir, candidate);
      if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
        return candidate;
      }
    }
  }
  return null;
}

/**
 * Run Tarjan's Strongly Connected Components algorithm on the directed graph.
 * @param {Map<string, string[]>} graph
 * @returns {string[][]} cyclic components
 */
function findCyclicSccs(graph) {
  let currentIndex = 0;
  const indices = new Map();
  const lowlink = new Map();
  const stack = [];
  const onStack = new Set();
  const cyclic = [];

  function strongConnect(v) {
    indices.set(v, currentIndex);
    lowlink.set(v, currentIndex);
    currentIndex += 1;
    stack.push(v);
    onStack.add(v);

    for (const w of graph.get(v) || []) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v), lowlink.get(w)));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v), indices.get(w)));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const component = [];
      while (true) {
        const w = stack.pop();
        onStack.delete(w);
        component.push(w);
        if (w === v) break;
      }
      const isSelfLoop = component.length === 1 && (graph.get(v) || []).includes(v);
      if (component.length > 1 || isSelfLoop) {
        cyclic.push(component.sort());
      }
    }
  }

  for (const v of graph.keys()) {
    if (!indices.has(v)) {
      strongConnect(v);
    }
  }
  return cyclic;
}

/**
 * Find one concrete shortest cycle path starting and ending at `start` within `sccSet`.
 * @param {Map<string, string[]>} graph
 * @param {string} start
 * @param {Set<string>} sccSet
 * @returns {string[]}
 */
function findSampleCyclePath(graph, start, sccSet) {
  const queue = [[start]];
  const visited = new Set();

  while (queue.length > 0) {
    const chain = queue.shift();
    const tail = chain[chain.length - 1];
    const neighbors = (graph.get(tail) || []).filter((n) => sccSet.has(n));
    for (const next of neighbors) {
      if (next === start) {
        return [...chain, start];
      }
      if (!visited.has(next)) {
        visited.add(next);
        queue.push([...chain, next]);
      }
    }
  }
  return [start, start];
}

function toRel(filePath) {
  return path.relative(backendSrcDir, filePath).replace(/\\/g, '/');
}

const files = collectJsFiles(backendSrcDir);
/** @type {Map<string, string[]>} */
const graph = new Map();
let edgeCount = 0;

for (const file of files) {
  const raw = fs.readFileSync(file, 'utf8');
  const stripped = stripJsComments(raw);
  const specifiers = extractRelativeSpecifiers(stripped);
  const targets = new Set();
  for (const spec of specifiers) {
    const resolved = resolveBackendSourceTarget(file, spec);
    if (resolved) targets.add(resolved);
  }
  const sortedTargets = [...targets].sort();
  graph.set(file, sortedTargets);
  edgeCount += sortedTargets.length;
}

const cyclicSccs = findCyclicSccs(graph);

if (cyclicSccs.length > 0) {
  console.error(`\n[check-circular-imports] FAILED: 偵測到 ${cyclicSccs.length} 個靜態循環依賴群組：`);
  cyclicSccs.forEach((comp, idx) => {
    const sccSet = new Set(comp);
    const sampleCycle = findSampleCyclePath(graph, comp[0], sccSet);
    console.error(`\n  #${idx + 1}（共 ${comp.length} 個模組）`);
    console.error(`    環路徑：${sampleCycle.map(toRel).join(' -> ')}`);
    if (comp.length > 2) {
      console.error(`    群組成員：${comp.map(toRel).join(', ')}`);
    }
  });
  console.error(`\n[check-circular-imports] 掃描檔數=${files.length}, 有向邊數=${edgeCount}, 循環群組=${cyclicSccs.length}`);
  process.exit(1);
}

console.log(`✔ check-circular-imports: 掃描檔數=${files.length}, 有向邊數=${edgeCount}, 循環依賴=0`);
