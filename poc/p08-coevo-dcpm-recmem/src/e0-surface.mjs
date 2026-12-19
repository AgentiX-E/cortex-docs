// E0 — surface census and smoke chain against the real built cortex packages.
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { core, memory, evalPkg, saveJson, sha256 } from './lib.mjs';

const REPO = join(import.meta.dirname, '..', '..', 'cortex');

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry === 'coverage') continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const pkgStats = {};
for (const pkg of ['cortex-core', 'cortex-memory', 'cortex-eval']) {
  const files = walk(join(REPO, 'packages', pkg, 'src')).filter((f) => f.endsWith('.ts'));
  const nonTest = files.filter((f) => !f.includes('__tests__'));
  const lines = nonTest.reduce((n, f) => n + readFileSync(f, 'utf8').split('\n').length, 0);
  pkgStats[pkg] = { files: nonTest.length, testFiles: files.length - nonTest.length, lines };
}

// Grep-style census over real source files (non-test).
function countOccurrences(needle) {
  let hits = 0;
  for (const pkg of ['cortex-core', 'cortex-memory', 'cortex-eval']) {
    for (const f of walk(join(REPO, 'packages', pkg, 'src'))) {
      if (!f.endsWith('.ts') || f.includes('__tests__')) continue;
      const text = readFileSync(f, 'utf8');
      hits += text.split(needle).length - 1;
    }
  }
  return hits;
}

// Smoke chain with the real functions. All times injected.
const store = new Map();
const m0 = core.createMemory({
  id: 'm0',
  content: 'the user lives in Lyon',
  value: 0.5,
  createdAt: 1700000000000,
  lastAccessedAt: 1700000000000,
});
const m1 = core.createMemory({
  id: 'm1',
  content: 'the user works remotely on Tuesdays',
  value: 0.5,
  createdAt: 1700000000001,
  lastAccessedAt: 1700000000001,
});
store.set(m0.id, m0);
store.set(m1.id, m1);

const trace = core.eligibilityTrace(
  [
    { memoryId: 'm0', at: 1700000001000, score: 0.5 },
    { memoryId: 'm1', at: 1700000002000, score: 0.5 },
  ],
  { lambda: 0.9, gamma: 1 },
);
const delta = core.feedbackDelta({ signal: 'helpful', score: 0.7, predictedScore: 0.5 });
const credit = core.assignCredit(trace, delta, { clamp: 1 });
const applied = core.applyCredit(store, credit);

const graph = new core.MemoryGraph({ learningRate: 0.2, decayFactor: 0.9 });
graph.strengthen('m0', 'm1', 'semantic', 1700000001000);
graph.strengthen('m1', 'm0', 'temporal', 1700000002000);
const activation = graph.spreadingActivation(['m0'], 2, 0.001);

// expandTyped compatibility: a supersedes edge must never be traversed.
const edges = [
  { id: 'causes:e1>e2', from: 'e1', to: 'e2', type: 'causes', origin: 'extracted' },
  { id: 'supersedes:e3>e1', from: 'e3', to: 'e1', type: 'supersedes', origin: 'derived' },
];
const reached = core.expandTyped(['e1'], edges, { depth: 2 });

// fillBudget hard cap over a tiny candidate list.
const filled = core.fillBudget(
  [
    { id: 'a', text: 'alpha', score: 0.9, tokens: 4 },
    { id: 'b', text: 'beta', score: 0.8, tokens: 4 },
    { id: 'c', text: 'gamma', score: 0.7, tokens: 4 },
  ],
  (item) => item.tokens,
  8,
);

const smoke = {
  exports: {
    core: Object.keys(core).length,
    memory: Object.keys(memory).length,
    eval: Object.keys(evalPkg).length,
  },
  pkgStats,
  callSites: {
    eligibilityTrace: countOccurrences('eligibilityTrace'),
    supersedes: countOccurrences('supersede'),
    MemoryLearningLoop: countOccurrences('MemoryLearningLoop'),
    consolidate: countOccurrences('consolidate('),
  },
  smoke: {
    valueAfterCredit: { m0: m0.value, m1: m1.value },
    applied,
    graphNodes: graph.nodeCount(),
    graphEdges: graph.edgeCount(),
    activationSize: activation.size,
    expandTypedReached: reached.map((r) => r.factId),
    expandTypedExcludedSupersedes: reached.every((r) => r.factId !== 'e3'),
    fillBudgetIds: filled.kept.map((i) => i.id),
    fillBudgetTokens: filled.spent,
    fillBudgetRespected: filled.spent <= 8,
    hash: sha256({ v: [m0.value, m1.value], ids: filled.kept.map((i) => i.id) }),
  },
  checks: {
    coreExportsAtLeast: Object.keys(core).length >= 176,
    memoryExportsAtLeast: Object.keys(memory).length >= 169,
    valueMovesUp: m0.value > 0.5 && m0.value <= 1,
    graphEdgesPresent: graph.edgeCount() >= 1,
    supersedesNeverTraversed: reached.every((r) => r.type !== 'supersedes'),
    budgetRespected: filled.spent <= 8,
  },
};

saveJson('e0-surface', smoke);
console.log(JSON.stringify(smoke, null, 2));
if (!Object.values(smoke.checks).every(Boolean)) process.exitCode = 1;
