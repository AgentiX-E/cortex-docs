// Shared helpers for the executable evidence suite. Imports the REAL cortex dist
// artifacts (not a reimplementation) so every experiment runs against shipped code.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const POC_ROOT = join(HERE, '..');
export const RESULTS = join(POC_ROOT, 'results');

// The suite runs against the sibling `cortex` checkout's built packages. `CORTEX_ROOT`
// overrides the default layout (`<workspace>/cortex-docs/poc/p08.../src` -> `<workspace>/cortex`).
export const CORTEX_ROOT = (() => {
  if (process.env.CORTEX_ROOT) return process.env.CORTEX_ROOT;
  for (const candidate of [
    join(HERE, '..', '..', '..', '..', 'cortex'),
    join(HERE, '..', '..', '..', 'cortex'),
    join(HERE, '..', '..', '..'),
  ]) {
    if (existsSync(join(candidate, 'packages', 'cortex-core', 'dist', 'index.js'))) return candidate;
  }
  throw new Error('cortex-intro-poc: set CORTEX_ROOT to a built cortex checkout (pnpm build)');
})();

export const core = await import(join(CORTEX_ROOT, 'packages/cortex-core/dist/index.js'));
export const memory = await import(join(CORTEX_ROOT, 'packages/cortex-memory/dist/index.js'));
export const evalPkg = await import(join(CORTEX_ROOT, 'packages/cortex-eval/dist/index.js'));
export const paired = await import(join(CORTEX_ROOT, 'packages/cortex-eval/dist/paired-test.js'));
export const stats = await import(join(CORTEX_ROOT, 'packages/cortex-eval/dist/stats.js'));

export const SEEDS = [11, 23, 42, 101, 777];

/** Deterministic mulberry32 PRNG. No Math.random anywhere in the suite. */
export function rng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sampleCategorical(probs, u) {
  let acc = 0;
  for (let i = 0; i < probs.length; i += 1) {
    acc += probs[i];
    if (u < acc) return i;
  }
  return probs.length - 1;
}

export function argmax(values) {
  let best = 0;
  for (let i = 1; i < values.length; i += 1) if (values[i] > values[best]) best = i;
  return best;
}

export function softmax(logits, temperature = 1) {
  const max = Math.max(...logits);
  const exps = logits.map((l) => Math.exp((l - max) / temperature));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / sum);
}

export function dot(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i += 1) s += a[i] * b[i];
  return s;
}

export function norm(a) {
  return Math.sqrt(dot(a, a));
}

export function cosine(a, b) {
  const na = norm(a);
  const nb = norm(b);
  if (na === 0 || nb === 0) return 0;
  return dot(a, b) / (na * nb);
}

export function sha256(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return createHash('sha256').update(text).digest('hex');
}

export function saveJson(name, value) {
  mkdirSync(RESULTS, { recursive: true });
  const path = join(RESULTS, `${name}.json`);
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
  return path;
}

/** Paired bootstrap CI for the mean of per-item differences. B=1000 default. */
export function pairedBootstrapCI(diffs, { B = 1000, seed = 12345 } = {}) {
  const n = diffs.length;
  if (n === 0) return { mean: 0, lower: 0, upper: 0 };
  const mean = diffs.reduce((a, b) => a + b, 0) / n;
  const r = rng(seed);
  const means = new Array(B);
  for (let b = 0; b < B; b += 1) {
    let s = 0;
    for (let i = 0; i < n; i += 1) s += diffs[Math.floor(r() * n)];
    means[b] = s / n;
  }
  means.sort((x, y) => x - y);
  return {
    mean,
    lower: means[Math.floor(0.025 * B)],
    upper: means[Math.min(B - 1, Math.floor(0.975 * B))],
  };
}

/** Exact two-tailed McNemar over paired 0/1 outcomes (real cortex-eval function). */
export function pairedMcNemar(a, b) {
  let improved = 0;
  let regressed = 0;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] === 0 && b[i] === 1) improved += 1;
    else if (a[i] === 1 && b[i] === 0) regressed += 1;
  }
  return { improved, regressed, p: paired.mcnemarExact(improved, regressed) };
}

export function wilson(correct, total) {
  return stats.wilsonScoreInterval(correct, total);
}

export function readCounts() {
  return {
    seeds: SEEDS,
    node: process.version,
  };
}

export function fmtPct(x) {
  return `${(x * 100).toFixed(2)}%`;
}
