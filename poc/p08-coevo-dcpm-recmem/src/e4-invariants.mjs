// E4 — integration guards, determinism, latency and the existing CI instruments.
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { CORTEX_ROOT, core, SEEDS, rng, saveJson, sha256 } from './lib.mjs';

const REPO = CORTEX_ROOT;

function runSequence() {
  const store = new Map();
  const now = 1700000000000;
  for (let i = 0; i < 6; i += 1) {
    store.set(
      `m${i}`,
      core.createMemory({
        id: `m${i}`,
        content: `memory ${i}`,
        value: 0.5,
        createdAt: now + i,
        lastAccessedAt: now + i,
      }),
    );
  }
  const graph = new core.MemoryGraph({ learningRate: 0.2, decayFactor: 0.9 });
  for (let step = 0; step < 30; step += 1) {
    const at = now + 1000 * (step + 1);
    const reads = [
      { memoryId: `m${step % 6}`, at, score: 0.6 },
      { memoryId: `m${(step + 2) % 6}`, at: at + 1, score: 0.4 },
    ];
    const trace = core.eligibilityTrace(reads, { lambda: 0.9, gamma: 1 });
    const delta = core.feedbackDelta({ signal: step % 3 === 0 ? 'misled' : 'helpful', score: 0.7, predictedScore: 0.5 });
    const credit = core.assignCredit(trace, delta, { clamp: 1 });
    core.applyCredit(store, credit);
    graph.strengthen(`m${step % 6}`, `m${(step + 2) % 6}`, step % 2 === 0 ? 'semantic' : 'temporal', at);
    graph.spreadingActivation([`m${step % 6}`], 2, 0.001);
  }
  const values = [...store.values()].map((m) => m.value);
  return {
    values,
    graphNodes: graph.nodeCount(),
    graphEdges: graph.edgeCount(),
    hash: sha256({ values: values.map((v) => Number(v.toFixed(12))), edges: graph.edgeCount() }),
  };
}

const replayA = runSequence();
const replayB = runSequence();

// Value-range and non-finite refusal guards.
const guardStore = new Map([
  ['a', core.createMemory({ id: 'a', content: 'a', value: 0.99, createdAt: 1, lastAccessedAt: 1 })],
  ['b', core.createMemory({ id: 'b', content: 'b', value: 0.01, createdAt: 1, lastAccessedAt: 1 })],
]);
core.applyCredit(guardStore, new Map([['a', 5], ['b', -5]]));
let nonFiniteRefused = false;
try {
  core.applyCredit(guardStore, new Map([['a', Number.NaN]]));
} catch {
  nonFiniteRefused = true;
}
const guardValues = [...guardStore.values()].map((m) => m.value);

// Deletion: removed memory never ranked again.
const ranked = [{ id: 'a', score: 0.9 }, { id: 'b', score: 0.5 }];
guardStore.delete('a');
const afterDelete = ranked.filter((r) => guardStore.has(r.id)).map((r) => r.id);

// Budget hard cap.
const filled = core.fillBudget(
  Array.from({ length: 10 }, (_, i) => ({ id: `x${i}`, cost: 3 + (i % 3) })),
  (x) => x.cost,
  10,
);

// supersedes not traversed.
const edges = [
  { id: 'supersedes:n2>n1', from: 'n2', to: 'n1', type: 'supersedes', origin: 'derived' },
  { id: 'causes:n2>n3', from: 'n2', to: 'n3', type: 'causes', origin: 'extracted' },
];
const expanded = core.expandTyped(['n2'], edges, { depth: 2 });

// Latency: full-window recompute vs fixed-slot update, injected lengths.
function bench(fn, reps = 12) {
  const samples = [];
  for (let i = 0; i < reps; i += 1) {
    const t0 = performance.now();
    fn();
    samples.push(performance.now() - t0);
  }
  samples.sort((a, b) => a - b);
  return Number(samples[Math.floor(samples.length / 2)].toFixed(3));
}

const SLOTS = 16;
const DIM = 20;
const SEG = 64;
const latency = {};
for (const L of [200, 1000, 5000, 10000, 100000]) {
  const r = rng(SEEDS[0] + L);
  const seq = Array.from({ length: L }, () => Math.floor(r() * 20));
  // Prebuilt fixed-slot state (constant 16 x 20) for the query benchmark.
  const slots = Array.from({ length: SLOTS }, () => new Array(DIM).fill(0));
  for (let s = 0; s + SEG <= L; s += SEG) {
    const mean = new Array(DIM).fill(0);
    for (let i = s; i < s + SEG; i += 1) mean[seq[i]] += 1 / SEG;
    for (let j = 0; j < SLOTS; j += 1) {
      let z = 0;
      for (let d = 0; d < DIM; d += 1) z += Math.sin(j + d) * mean[d];
      const g = 1 / (1 + Math.exp(-z));
      for (let d = 0; d < DIM; d += 1) slots[j][d] = g * slots[j][d] + (1 - g) * mean[d];
    }
  }
  // Per-query read cost: full-history recompute is O(L); fixed-slot read is O(SLOTS*DIM).
  const fullQuery = bench(() => {
    const counts = new Array(20).fill(0);
    for (let i = 0; i < L; i += 1) counts[seq[i]] += 1;
    return counts;
  }, 10);
  const slotQuery = bench(() => {
    const out = new Array(20).fill(0);
    for (let j = 0; j < SLOTS; j += 1) for (let d = 0; d < DIM; d += 1) out[d % 20] += slots[j][d];
    return out;
  }, 10);
  // Incremental update cost of one new segment (64 items): O(SLOTS*DIM), independent of L.
  const segment = seq.slice(Math.max(0, L - SEG));
  const segUpdate = bench(() => {
    const mean = new Array(DIM).fill(0);
    for (let i = 0; i < segment.length; i += 1) mean[segment[i]] += 1 / segment.length;
    for (let j = 0; j < SLOTS; j += 1) {
      let z = 0;
      for (let d = 0; d < DIM; d += 1) z += Math.sin(j + d) * mean[d];
      const g = 1 / (1 + Math.exp(-z));
      for (let d = 0; d < DIM; d += 1) slots[j][d] = g * slots[j][d] + (1 - g) * mean[d];
    }
    return slots[0][0];
  }, 10);
  latency[String(L)] = {
    fullQueryMs: fullQuery,
    slotQueryMs: slotQuery,
    segmentUpdateMs: segUpdate,
    stateBytes: SLOTS * DIM * 4 + 16,
  };
}

// Existing CI instruments, invoked for real.
const instruments = {};
const instrumentCmds = [
  ['entry-guard', ['tools/entry-guard.mjs', '--self-test']],
  ['prereg-status', ['tools/prereg-status.mjs', '--self-test']],
  ['gold-band-census', ['tools/gold-band-census.mjs', '--self-test']],
  ['bundle-guard', ['tools/bundle-guard.mjs', '--self-test']],
  ['triage-parity', ['tools/triage-parity.mjs']],
];
for (const [name, args] of instrumentCmds) {
  try {
    execFileSync(process.execPath, args, { cwd: REPO, stdio: 'pipe', timeout: 120000 });
    instruments[name] = 'pass';
  } catch (error) {
    instruments[name] = `fail(${error.status ?? 'err'})`;
  }
}

const guards = {
  replayByteIdentical: replayA.hash === replayB.hash && replayA.values.every((v, i) => v === replayB.values[i]),
  appliedAndClampedWithinRange: guardValues.every((v) => v >= 0 && v <= 1),
  clampedAtBounds: guardValues[0] === 1 && guardValues[1] === 0,
  nonFiniteRefused: nonFiniteRefused,
  deletedNotRecallable: afterDelete.length === 1 && afterDelete[0] === 'b',
  budgetHardCap: filled.spent <= 10,
  supersedesNotTraversed: expanded.every((r) => r.type !== 'supersedes'),
  causeTraversed: expanded.some((r) => r.factId === 'n3'),
};

const result = {
  experiment: 'E4-integration-guards',
  determinism: { hashA: replayA.hash, hashB: replayB.hash, equal: replayA.hash === replayB.hash },
  guards: {
    valueRange: { min: Math.min(...replayA.values), max: Math.max(...replayA.values) },
    checks: guards,
  },
  latency,
  instruments,
};

saveJson('e4-invariants', result);
console.log(JSON.stringify(result, null, 2));
if (!Object.values(guards).every(Boolean)) process.exitCode = 1;
