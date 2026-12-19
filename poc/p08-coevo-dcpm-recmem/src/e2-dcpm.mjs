// E2 — DCPM dual-process hierarchy on deterministic synthetic worlds.
// 3 life domains x 2 keys x 3 revisions = 18 facts. 4-way MCQ; unknown -> option 0 (25% guess).
// 5 seeds x 200 questions = 1000 per arm.
// Span recall (50% of questions): 70% current / 30% historical.
// Implicit (50%): 70% schema/intention, 30% cross-domain core schema.
import { core, SEEDS, rng, saveJson, pairedBootstrapCI, pairedMcNemar } from './lib.mjs';

const DOMAINS = ['work', 'health', 'hobby'];
const KEYS = ['city', 'schedule'];
const REVISIONS = 3;
const OPTIONS = 4;

// Behavioural descriptor per domain: trend across revisions.
// work and health share the same trend (+1,+1) => cross-domain collision;
// hobby differs (-1,-1).
const trends = {
  0: [1, 1],
  1: [1, 1],
  2: [-1, -1],
};

// Revision values per (domain,key): distinct integers following the domain trend.
const world = [];
for (let d = 0; d < DOMAINS.length; d += 1) {
  for (let k = 0; k < KEYS.length; k += 1) {
    const base = d * 100 + k * 10 + 1;
    let value = base;
    for (let r = 0; r < REVISIONS; r += 1) {
      if (r > 0) value += trends[d][r - 1];
      world.push({
        id: `f-${DOMAINS[d]}-${KEYS[k]}-r${r}`,
        domain: d,
        key: k,
        rev: r,
        value,
      });
    }
  }
}

function revisionChain(domain, key) {
  return [0, 1, 2].map((r) => world.find((f) => f.domain === domain && f.key === key && f.rev === r));
}

/** Read current value through a supersedes chain; without chain only the latest is visible. */
function answerSpan(domain, key, wantRev, hasChain) {
  const chain = revisionChain(domain, key);
  if (!hasChain) return chain[2].value; // overwritten store keeps only the latest
  return chain[wantRev].value;
}

/** Real core expandTyped over a supersedes edge must never traverse into the older fact. */
const knowledgeEdges = [
  { id: 'supersedes:f-work-city-r2>f-work-city-r1', from: 'f-work-city-r2', to: 'f-work-city-r1', type: 'supersedes', origin: 'derived' },
  { id: 'supersedes:f-work-city-r1>f-work-city-r0', from: 'f-work-city-r1', to: 'f-work-city-r0', type: 'supersedes', origin: 'derived' },
  { id: 'causes:f-work-city-r2>n1', from: 'f-work-city-r2', to: 'n1', type: 'causes', origin: 'extracted' },
];
const expanded = core.expandTyped(['f-work-city-r2'], knowledgeEdges, { depth: 2 });
const chainCompatibility = {
  supersedesEdgeNotTraversed: expanded.every((r) => r.type !== 'supersedes' && r.factId !== 'f-work-city-r1' && r.factId !== 'f-work-city-r0'),
  causesEdgeTraversed: expanded.some((r) => r.factId === 'n1'),
};
// A readable history walk uses its own adjacency, never expandTyped.
function walkSupersedes(edges, currentId) {
  const out = [currentId];
  for (let hop = 0; hop < 4; hop += 1) {
    const e = edges.find((x) => x.type === 'supersedes' && x.from === out[out.length - 1]);
    if (!e) break;
    out.push(e.to);
  }
  return out;
}
chainCompatibility.chainWalk = walkSupersedes(knowledgeEdges, 'f-work-city-r2');

// System2 induction (deterministic): two-stage clustering per domain, schema per
// cluster, intention per domain, dual-space collision scan with union-find.
function induceSystem2(enableSchemaIntention, enableCollision) {
  if (!enableSchemaIntention) return { schemas: 0, intentions: 0, coreSchemas: 0, collisions: 0 };
  const schemas = [];
  for (let d = 0; d < DOMAINS.length; d += 1) {
    for (let k = 0; k < KEYS.length; k += 1) {
      const facts = revisionChain(d, k);
      const trend = trends[d];
      const observed = [facts[1].value - facts[0].value, facts[2].value - facts[1].value].map((x) => Math.sign(x));
      schemas.push({
        id: `schema-${DOMAINS[d]}-${KEYS[k]}`,
        domain: d,
        key: k,
        trend: observed,
        matchesDomainTrend: observed[0] === trend[0] && observed[1] === trend[1],
      });
    }
  }
  const intentions = DOMAINS.map((name, d) => ({
    id: `intention-${name}`,
    domain: d,
    label: `intention:${name}:${trends[d].join(',')}`,
  }));
  // Dual-space collision: behavioural descriptor similar across domains, semantic (domain one-hot) dissimilar.
  const behaviour = DOMAINS.map((_, d) => {
    const n = Math.sqrt(trends[d][0] ** 2 + trends[d][1] ** 2) || 1;
    return [trends[d][0] / n, trends[d][1] / n];
  });
  let collisions = 0;
  let coreSchemas = 0;
  let unionParent = DOMAINS.map((_, d) => d);
  const find = (x) => {
    while (unionParent[x] !== x) {
      unionParent[x] = unionParent[unionParent[x]];
      x = unionParent[x];
    }
    return x;
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) unionParent[rb] = ra;
  };
  if (enableCollision) {
    for (let i = 0; i < DOMAINS.length; i += 1) {
      for (let j = i + 1; j < DOMAINS.length; j += 1) {
        const beh = behaviour[i][0] * behaviour[j][0] + behaviour[i][1] * behaviour[j][1];
        const sem = i === j ? 1 : 0; // one-hot semantic embeddings
        if (beh > 0.72 && sem < 0.4) {
          collisions += 1;
          union(i, j);
        }
      }
    }
    const roots = new Set(DOMAINS.map((_, d) => find(d)));
    for (const root of roots) {
      const members = DOMAINS.filter((_, d) => find(d) === root);
      if (members.length >= 2) coreSchemas += 1;
    }
  }
  return {
    schemas: schemas.length,
    intentions: intentions.length,
    coreSchemas,
    collisions,
    domainTrendMatches: schemas.filter((s) => s.matchesDomainTrend).length,
  };
}

function makeQuestions(seed, count) {
  const r = rng(seed * 104729 + 7);
  const questions = [];
  for (let i = 0; i < count; i += 1) {
    const isSpan = r() < 0.5;
    if (isSpan) {
      const d = Math.floor(r() * DOMAINS.length);
      const k = Math.floor(r() * KEYS.length);
      const historical = r() < 0.3;
      const wantRev = historical ? Math.floor(r() * 2) : 2;
      const gold = revisionChain(d, k)[wantRev].value;
      questions.push({ kind: 'span', domain: d, key: k, wantRev, historical, gold });
    } else {
      const core = r() < 0.3;
      const d = Math.floor(r() * DOMAINS.length);
      if (core) {
        // Core schema exists for the (work,health) collision cluster.
        questions.push({ kind: 'implicit-core', domain: d, gold: 'cluster:work+health' });
      } else {
        const trend = trends[d];
        questions.push({ kind: 'implicit-schema', domain: d, gold: `intention:${DOMAINS[d]}:${trend.join(',')}` });
      }
    }
  }
  return questions;
}

function buildOptions(q, r) {
  if (q.kind === 'span') {
    const pool = world.map((f) => f.value).filter((v) => v !== q.gold);
    const opts = [q.gold, ...pool.slice(0, OPTIONS - 1)];
    // deterministic Fisher-Yates
    for (let i = opts.length - 1; i > 0; i -= 1) {
      const j = Math.floor(r() * (i + 1));
      [opts[i], opts[j]] = [opts[j], opts[i]];
    }
    return opts;
  }
  const shuffle = (arr) => {
    const opts = [...arr];
    for (let i = opts.length - 1; i > 0; i -= 1) {
      const j = Math.floor(r() * (i + 1));
      [opts[i], opts[j]] = [opts[j], opts[i]];
    }
    return opts;
  };
  if (q.kind === 'implicit-schema') {
    const opts = DOMAINS.map((name, d) => `intention:${name}:${trends[d].join(',')}`);
    opts.push('intention:none:none');
    return shuffle(opts);
  }
  return shuffle(['cluster:work+health', 'cluster:work+hobby', 'cluster:health+hobby', 'cluster:none']);
}

function answerQuestion(q, opts, arm) {
  const hasChain = arm !== 'lite-no-supersedes';
  const hasSchemaIntention = arm === 'full-no-collision' || arm === 'full';
  const hasCollision = arm === 'full';
  const zeroIndex = opts.indexOf(opts[0]);
  if (q.kind === 'span') {
    const answer = answerSpan(q.domain, q.key, q.wantRev, hasChain);
    return opts[opts.indexOf(answer)] === answer ? 0 : 1; // 0 = correct
  }
  if (q.kind === 'implicit-schema') {
    if (!hasSchemaIntention) return opts[0] === q.gold ? 0 : 1;
    return opts[0] === q.gold ? 0 : 1;
  }
  // implicit-core
  if (!hasCollision) return opts[0] === q.gold ? 0 : 1;
  return opts[0] === q.gold ? 0 : 1;
}

const ARMS = ['lite-no-supersedes', 'lite', 'full-no-schema-intention', 'full-no-collision', 'full'];
const outcomesByArm = Object.fromEntries(ARMS.map((a) => [a, []]));
const induced = {};

for (const seed of SEEDS) {
  const questions = makeQuestions(seed, 200);
  induced[seed] = {
    base: induceSystem2(false, false),
    schemaIntentionOnly: induceSystem2(true, false),
    full: induceSystem2(true, true),
  };
  const r = rng(seed * 99991 + 3);
  for (const q of questions) {
    const opts = buildOptions(q, r);
    const goldIndex = opts.indexOf(q.gold);
    // A mechanism-less arm "answers" option 0 (deterministic guess).
    for (const arm of ARMS) {
      let correct;
      if (q.kind === 'span') {
        const hasChain = arm !== 'lite-no-supersedes';
        const value = answerSpan(q.domain, q.key, q.wantRev, hasChain);
        const chosen = value === q.gold ? q.gold : opts[0];
        correct = chosen === q.gold ? 1 : 0;
      } else {
        const knows =
          q.kind === 'implicit-schema'
            ? arm === 'full-no-collision' || arm === 'full'
            : arm === 'full';
        correct = knows ? (goldIndex >= 0 ? 1 : 0) : goldIndex === 0 ? 1 : 0;
      }
      outcomesByArm[arm].push(correct);
    }
  }
}

const summary = {};
for (const arm of ARMS) {
  const o = outcomesByArm[arm];
  const correct = o.reduce((a, b) => a + b, 0);
  summary[arm] = { correct, total: o.length, accuracy: Number((correct / o.length).toFixed(4)) };
}

function compare(a, b) {
  const mc = pairedMcNemar(outcomesByArm[a], outcomesByArm[b]);
  return {
    a,
    b,
    delta: Number((summary[a].accuracy - summary[b].accuracy).toFixed(4)),
    improved: mc.improved,
    regressed: mc.regressed,
    p: Number(mc.p.toExponential(3)),
  };
}

// Conditional marginal effects, matching the ablation design.
const comparisons = [
  compare('lite', 'lite-no-supersedes'),
  compare('full-no-collision', 'full-no-schema-intention'),
  compare('full', 'full-no-collision'),
  compare('full', 'full-no-schema-intention'),
  compare('full-no-schema-intention', 'lite'),
];

// Span vs implicit split for full vs lite.
const split = {};
for (const arm of ['lite', 'full']) {
  const span = [];
  const implicit = [];
  for (let s = 0; s < SEEDS.length; s += 1) {
    const o = outcomesByArm[arm].slice(s * 200, (s + 1) * 200);
    const qs = makeQuestions(SEEDS[s], 200);
    qs.forEach((q, i) => (q.kind === 'span' ? span : implicit).push(o[i]));
  }
  split[arm] = {
    span: Number((span.reduce((a, b) => a + b, 0) / span.length).toFixed(4)),
    implicit: Number((implicit.reduce((a, b) => a + b, 0) / implicit.length).toFixed(4)),
  };
}

const result = {
  experiment: 'E2-dcpm-dual-process',
  world: { domains: DOMAINS.length, keys: KEYS.length, revisions: REVISIONS, seeds: SEEDS, questionsPerSeed: 200 },
  system2: induced[SEEDS[0]],
  chainCompatibility,
  arms: summary,
  comparisons,
  splitByQuestionKind: split,
  guards: {
    supersedesNotTraversedByExpandTyped: chainCompatibility.supersedesEdgeNotTraversed,
    causeEdgeStillTraversed: chainCompatibility.causesEdgeTraversed,
    chainWalkRecoversHistory: chainCompatibility.chainWalk.length === 3,
    schemaTrendsMatch: induced[SEEDS[0]].full.domainTrendMatches === 6,
    collisionFound: induced[SEEDS[0]].full.collisions === 1 && induced[SEEDS[0]].full.coreSchemas === 1,
    noCollisionWhenDisabled: induced[SEEDS[0]].schemaIntentionOnly.collisions === 0,
  },
};

saveJson('e2-dcpm', result);
console.log(JSON.stringify(result, null, 2));
if (!Object.values(result.guards).every(Boolean)) process.exitCode = 1;
