// E1 — CoEvo-Mem closed loop on the REAL cortex credit chain.
// World: 120 memories, 24 hot (8 per channel), 3 channels (dense/sparse/time).
// The route prior is systematically wrong on temporal queries (dense-biased).
// Arms: static, router-only, memory-only, simultaneous, alternating (phase 40),
// alternating-matched (phase 80). 5 seeds x (200 train + 100 held-out).
import {
  core,
  memory,
  SEEDS,
  rng,
  sampleCategorical,
  softmax,
  saveJson,
  pairedBootstrapCI,
  pairedMcNemar,
  sha256,
} from './lib.mjs';

const N = 120;
const HOT_PER_CHANNEL = 8;
const TOP_K = 5;
const CHANNELS = 3;
const ALPHA_Q = 0.3;
const GAMMA = 0.35;
const RHO = [0.8, 0.5, 0.6]; // dense / sparse / time relation decay
const PROP_DEPTH = 4;
const KL_BOUND = 0.35;
const ROUTER_LR = 0.8;
const EMA_MU = 0.9;

// Deterministic world. native channel = m % 3; hot sets are fixed ids 0..23.
const world = [];
for (let i = 0; i < N; i += 1) world.push({ id: `m${String(i).padStart(3, '0')}`, native: i % CHANNELS });
const hot = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((slot) =>
  [0, 1, 2].map((c) => world.find((m, i) => i % CHANNELS === c && Math.floor(i / CHANNELS) === slot)),
);
const hotIds = hot.map((m) => m.id);

const PRIORS = [
  [0.55, 0.30, 0.15], // dense query type
  [0.45, 0.20, 0.35], // sparse query type
  [0.65, 0.25, 0.10], // temporal query type (prior mismatched to dense)
];

function makeQueries(seed, count, offset) {
  const r = rng(seed * 7919 + offset);
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const gold = hotIds[Math.floor(r() * hotIds.length)];
    const type = Number(gold.slice(1)) % CHANNELS;
    out.push({ id: `${seed}-${offset}-${i}`, gold, type, u: r(), u2: r() });
  }
  return out;
}

function channelScores(goldId) {
  const isGold = (id) => id === goldId;
  return world.map((m) => {
    const s = [0.15, 0.15, 0.15];
    if (isGold(m.id)) s[m.native] = 1.0;
    else s[m.native] = 0.92;
    return s;
  });
}

function retrieve(goldId, weights, utilities) {
  const scores = channelScores(goldId);
  const ranked = world.map((m, idx) => {
    let s = 0;
    for (let c = 0; c < CHANNELS; c += 1) s += weights[c] * scores[idx][c];
    const q = utilities.get(m.id);
    return { id: m.id, score: s * (0.4 + 0.6 * q) + (m.id === goldId ? 1e-9 : 0) };
  });
  ranked.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
  return ranked.slice(0, TOP_K);
}

function makeEdge(a, b) {
  const [x, y] = a < b ? [a, b] : [b, a];
  return { key: `${x}|${y}`, a: x, b: y };
}

function buildGraphEdges(exposureIds) {
  const added = [];
  for (let i = 0; i + 1 < exposureIds.length; i += 1) {
    const e = makeEdge(exposureIds[i], exposureIds[i + 1]);
    const na = world.find((m) => m.id === e.a).native;
    const nb = world.find((m) => m.id === e.b).native;
    const kind = na === nb ? (na === 0 ? 'semantic' : na === 1 ? 'cooccurrence' : 'temporal') : 'cooccurrence';
    added.push({ ...e, kind });
  }
  return added;
}

function propagate(edgeMap, exposureDeltas, utilities, exposureSet) {
  const edges = [...edgeMap.values()];
  const adj = new Map();
  for (const e of edges) {
    if (!adj.has(e.a)) adj.set(e.a, []);
    if (!adj.has(e.b)) adj.set(e.b, []);
    adj.get(e.a).push([e.b, RHO[world.find((m) => m.id === e.a).native === 0 ? 0 : world.find((m) => m.id === e.a).native === 1 ? 1 : 2]]);
    adj.get(e.b).push([e.a, RHO[world.find((m) => m.id === e.b).native === 0 ? 0 : world.find((m) => m.id === e.b).native === 1 ? 1 : 2]]);
  }
  // Max-product path strength from each exposed node to every node up to PROP_DEPTH.
  const strength = new Map();
  for (const [src, delta] of exposureDeltas) {
    let frontier = new Map([[src, 1]]);
    const best = new Map([[src, 1]]);
    for (let d = 0; d < PROP_DEPTH; d += 1) {
      const next = new Map();
      for (const [node, val] of frontier) {
        for (const [nei, rho] of adj.get(node) ?? []) {
          const v = val * rho;
          if (v > (best.get(nei) ?? 0)) best.set(nei, v);
          if (v > (next.get(nei) ?? 0)) next.set(nei, v);
        }
      }
      frontier = next;
      if (frontier.size === 0) break;
    }
    for (const [node, c] of best) {
      if (exposureSet.has(node)) continue;
      if (!strength.has(node)) strength.set(node, { sum: 0, n: 0 });
      const rec = strength.get(node);
      rec.sum += c * delta;
      rec.n += 1;
    }
  }
  const credit = new Map();
  for (const [node, rec] of strength) credit.set(node, rec.sum / rec.n);
  return credit;
}

function runArm(arm, train, test, phaseLength = 40) {
  const store = new Map();
  for (const m of world) {
    store.set(
      m.id,
      core.createMemory({ id: m.id, content: `memory ${m.id}`, value: 0.5, createdAt: 1000, lastAccessedAt: 1000 }),
    );
  }
  const utilities = new Map(world.map((m) => [m.id, 0.5]));
  const graph = new core.MemoryGraph({ learningRate: 0.15, decayFactor: 0.95 });
  const edgeMap = new Map();
  // Residual logits conditioned on query features (route type): 3 types x 3 channels.
  let theta = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const baseline = [0.5, 0.5, 0.5];
  let now = 1000;
  let phase = 'router';
  let phaseCount = 0;
  let routerSteps = 0;
  let memorySteps = 0;
  let creditApplied = 0;
  let propagatedTotal = 0;
  let lastExposure = new Set();

  const routerUpdates = arm === 'router-only' || arm === 'simultaneous' || arm === 'alternating' || arm === 'alternating-matched';
  const memoryUpdates = arm === 'memory-only' || arm === 'simultaneous' || arm === 'alternating' || arm === 'alternating-matched';

  for (let step = 0; step < train.length; step += 1) {
    const q = train[step];
    now += 1000;
    if (arm === 'alternating' || arm === 'alternating-matched') {
      if (phaseCount >= phaseLength) {
        phase = phase === 'router' ? 'memory' : 'router';
        phaseCount = 0;
      }
      phaseCount += 1;
    } else {
      phase = arm === 'router-only' ? 'router' : arm === 'memory-only' ? 'memory' : 'both';
    }
    const prior = PRIORS[q.type];
    const thetaRow = theta[q.type];
    const logits = prior.map((p, c) => Math.log(p) + thetaRow[c]);
    const pi = softmax(logits);
    const sampledChannel = sampleCategorical(pi, q.u2);
    // Weight vector: 0.7 mass on the sampled route + 0.3 on the policy mean.
    const weights = pi.map((p, c) => 0.3 * p + (c === sampledChannel ? 0.7 : 0));
    // Exploration is disabled in memory phase and at eval (policy mean).
    const evalWeights = arm === 'memory-only' ? PRIORS[q.type] : pi;
    const exposureWeights = (arm === 'alternating' || arm === 'alternating-matched') && phase === 'memory' ? evalWeights : weights;
    const exposure = retrieve(q.gold, exposureWeights, utilities);
    const exposureIds = exposure.map((e) => e.id);
    const success = exposureIds.includes(q.gold) ? 1 : 0;
    lastExposure = new Set(exposureIds);

    const activeRouter = routerUpdates && (arm === 'router-only' || arm === 'simultaneous' || (arm === 'alternating' || arm === 'alternating-matched') && phase === 'router');
    const activeMemory = memoryUpdates && (arm === 'memory-only' || arm === 'simultaneous' || (arm === 'alternating' || arm === 'alternating-matched') && phase === 'memory');

    if (activeRouter) {
      const advantage = success - baseline[q.type];
      baseline[q.type] = EMA_MU * baseline[q.type] + (1 - EMA_MU) * success;
      const grad = logits.map((_, c) => (c === sampledChannel ? 1 : 0) - pi[c]);
      const candidate = thetaRow.map((t, c) => t + ROUTER_LR * advantage * grad[c]);
      // KL(softmax(log prior + theta) || prior) bounded: project onto the KL ball by scaling.
      const candLogits = prior.map((p, c) => Math.log(p) + candidate[c]);
      const candPi = softmax(candLogits);
      const kl = candPi.reduce((acc, p, c) => acc + (p > 0 ? p * Math.log(p / prior[c]) : 0), 0);
      const scale = kl > KL_BOUND ? Math.sqrt(KL_BOUND / kl) : 1;
      theta[q.type] = candidate.map((t) => t * scale);
      routerSteps += 1;
    }

    if (activeMemory) {
      const reads = exposure.map((e) => ({
        memoryId: e.id,
        at: now,
        score: e.id === q.gold ? 1 : 0.2,
      }));
      const trace = core.eligibilityTrace(reads, { lambda: 0.9, gamma: 1 });
      const qValues = exposureIds.map((id) => utilities.get(id));
      const qNew = qValues.reduce((a, b) => a + b, 0) / qValues.length;
      const deltas = new Map();
      for (const id of exposureIds) {
        const u = id === q.gold ? 1 : 0.2;
        const delta = success * u + GAMMA * qNew - utilities.get(id);
        deltas.set(id, delta);
      }
      const creditMap = new Map();
      for (const [id, delta] of deltas) {
        const single = new Map([[id, trace.get(id) ?? 0]]);
        const attributed = core.assignCredit(single, ALPHA_Q * delta, { clamp: 1 });
        creditMap.set(id, attributed.get(id));
      }
      // Store write through the real applyCredit contract.
      for (const [id, c] of creditMap) {
        const storeMap = new Map([[id, store.get(id)]]);
        core.applyCredit(storeMap, new Map([[id, c]]));
      }
      for (const [id] of creditMap) utilities.set(id, store.get(id).value);
      creditApplied += creditMap.size;

      // Typed relation edges on the real MemoryGraph + parallel edge kind ledger.
      const added = buildGraphEdges(exposureIds);
      for (const e of added) {
        graph.strengthen(e.a, e.b, e.kind, now);
        const prev = edgeMap.get(e.key);
        edgeMap.set(e.key, prev ?? e);
      }
      const propagated = propagate(edgeMap, deltas, utilities, new Set(exposureIds));
      for (const [node, c] of propagated) {
        const storeMap = new Map([[node, store.get(node)]]);
        core.applyCredit(storeMap, new Map([[node, ALPHA_Q * c]]));
        utilities.set(node, store.get(node).value);
        propagatedTotal += 1;
      }
      memorySteps += 1;
    }
  }

  // Held-out evaluation with frozen parameters; deterministic policy mean.
  let correct = 0;
  const outcomes = [];
  for (const q of test) {
    const weights = arm === 'router-only' || arm === 'simultaneous' || arm === 'alternating' || arm === 'alternating-matched' ? softmax(PRIORS[q.type].map((p, c) => Math.log(p) + theta[q.type][c])) : PRIORS[q.type];
    const exposure = retrieve(q.gold, weights, utilities);
    const hit = exposure.some((e) => e.id === q.gold) ? 1 : 0;
    outcomes.push(hit);
    correct += hit;
  }
  const values = [...utilities.values()];
  return {
    correct,
    total: test.length,
    accuracy: correct / test.length,
    outcomes,
    census: {
      routerSteps,
      memorySteps,
      creditApplied,
      propagatedTotal,
      graphEdges: graph.edgeCount(),
      valueMin: Math.min(...values),
      valueMax: Math.max(...values),
      valueMean: values.reduce((a, b) => a + b, 0) / values.length,
      theta: theta.map((row) => row.map((t) => Number(t.toFixed(4)))),
      stateHash: sha256({ theta, values: values.map((v) => Number(v.toFixed(6))) }),
    },
  };
}

const ARMS = ['static', 'router-only', 'memory-only', 'simultaneous', 'alternating', 'alternating-matched'];
const perArm = Object.fromEntries(ARMS.map((a) => [a, { outcomes: [], acc: [] }]));

for (const seed of SEEDS) {
  const train = makeQueries(seed, 200, 1);
  const test = makeQueries(seed, 100, 2);
  for (const arm of ARMS) {
    const r = runArm(arm, train, test, arm === 'alternating-matched' ? 80 : 40);
    perArm[arm].outcomes.push(...r.outcomes);
    perArm[arm].acc.push(r.accuracy);
  }
}

const summary = {};
for (const arm of ARMS) {
  const outcomes = perArm[arm].outcomes;
  const correct = outcomes.reduce((a, b) => a + b, 0);
  summary[arm] = {
    correct,
    total: outcomes.length,
    accuracy: Number((correct / outcomes.length).toFixed(4)),
    perSeed: perArm[arm].acc.map((x) => Number(x.toFixed(4))),
  };
}

function compare(a, b) {
  const mc = pairedMcNemar(perArm[a].outcomes, perArm[b].outcomes);
  return {
    a,
    b,
    delta: Number((summary[a].accuracy - summary[b].accuracy).toFixed(4)),
    improved: mc.improved,
    regressed: mc.regressed,
    p: Number(mc.p.toExponential(3)),
  };
}

const comparisons = [
  compare('alternating', 'simultaneous'),
  compare('alternating', 'router-only'),
  compare('memory-only', 'static'),
  compare('router-only', 'static'),
  compare('alternating', 'static'),
  compare('alternating-matched', 'alternating'),
];

// Paired bootstrap over per-seed accuracy differences.
const seedDiffs = {
  'alternating-minus-simultaneous': perArm['alternating'].acc.map((x, i) => x - perArm['simultaneous'].acc[i]),
  'memory-only-minus-static': perArm['memory-only'].acc.map((x, i) => x - perArm['static'].acc[i]),
  'router-only-minus-static': perArm['router-only'].acc.map((x, i) => x - perArm['static'].acc[i]),
};

// Integration guard: value range [0,1], no NaN (recomputed on a real run).
const guardRun = runArm('alternating', makeQueries(42, 50, 1), makeQueries(42, 10, 2), 40);
const guards = {
  valuesWithinUnitInterval: guardRun.census.valueMin >= 0 && guardRun.census.valueMax <= 1,
  noNaN: Number.isFinite(guardRun.census.valueMean) && guardRun.census.theta.flat().every(Number.isFinite),
  graphHasEdges: guardRun.census.graphEdges > 0,
  creditApplied: guardRun.census.creditApplied > 0,
  propagated: guardRun.census.propagatedTotal > 0,
  alternatingSwitchesPhases: guardRun.census.routerSteps > 0 && guardRun.census.memorySteps > 0,
};

const result = {
  experiment: 'E1-coevo-closed-loop',
  world: { memories: N, hot: hotIds.length, channels: CHANNELS, seeds: SEEDS, trainPerSeed: 200, testPerSeed: 100 },
  params: { ALPHA_Q, GAMMA, RHO, PROP_DEPTH, KL_BOUND, ROUTER_LR, EMA_MU, TOP_K, phaseLength: 40 },
  arms: summary,
  comparisons,
  bootstrap: Object.fromEntries(
    Object.entries(seedDiffs).map(([k, diffs]) => [k, pairedBootstrapCI(diffs, { B: 1000 })]),
  ),
  guards,
};

saveJson('e1-coevo', result);
console.log(JSON.stringify(result, null, 2));
if (!Object.values(guards).every(Boolean)) process.exitCode = 1;
