// Post-T0 verification on the same deterministic corpus as exp_tokenizer.py.
// Uses the real built cortex-memory functions, not a mirror.
import fs from 'node:fs';

const ROOT = process.env.CORTEX_ROOT ?? '/workspace/cortex';
const DATA = process.env.CORPUS ?? '/tmp/tokexp/data.json';

const { contentTerms, lexicalRelevance } = await import(`${ROOT}/packages/cortex-memory/dist/relevance.js`);
const { SearchIndex } = await import(`${ROOT}/packages/cortex-memory/dist/retrieval/search-index.js`);
const { planEvidenceRoom } = await import(`${ROOT}/packages/cortex-memory/dist/width.js`);
const { createTokenizer } = await import(`${ROOT}/packages/cortex-core/dist/text/tokenizer.js`);

const data = JSON.parse(fs.readFileSync(DATA, 'utf8'));

function rankMetrics(queries, docs, gold) {
  let r1 = 0;
  let r10 = 0;
  let mrr = 0;
  let zero = 0;
  for (let i = 0; i < queries.length; i += 1) {
    const q = queries[i];
    const scores = docs.map((d) => lexicalRelevance(q, d));
    if (scores.every((s) => s === 0)) zero += 1;
    const order = scores.map((s, j) => [s, j]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    const rank = order.findIndex((entry) => entry[1] === gold[i]) + 1;
    r1 += rank === 1 ? 1 : 0;
    r10 += rank <= 10 ? 1 : 0;
    mrr += 1 / rank;
  }
  return { r1: r1 / queries.length, r10: r10 / queries.length, mrr: mrr / queries.length, zeroSignal: zero };
}

async function indexMetrics(queries, docs, gold) {
  const index = new SearchIndex({ k: 10 });
  index.add(docs);
  let r1 = 0;
  let r10 = 0;
  let mrr = 0;
  let zero = 0;
  for (let i = 0; i < queries.length; i += 1) {
    const score = await index.lookup(queries[i], 10);
    const scores = docs.map((d) => score(queries[i], d));
    if (scores.every((s) => s === 0)) zero += 1;
    const order = scores.map((s, j) => [s, j]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    const rank = order.findIndex((entry) => entry[1] === gold[i]) + 1;
    r1 += rank === 1 ? 1 : 0;
    r10 += rank <= 10 ? 1 : 0;
    mrr += 1 / rank;
  }
  return { r1: r1 / queries.length, r10: r10 / queries.length, mrr: mrr / queries.length, zeroSignal: zero, censusTerms: index.census().terms };
}

const goldA = data.docsA.map((_, i) => i);
const goldB = data.docsB.map((_, i) => i);

const out = {
  tokenizer: {
    id: createTokenizer().id,
    degraded: createTokenizer().degraded,
    sample: contentTerms('用户五月去日本旅行，偏好TypeScript'),
  },
  chinese: {
    lexical: rankMetrics(data.queriesA, data.docsA, goldA),
    index: await indexMetrics(data.queriesA, data.docsA, goldA),
  },
  bilingual: {
    lexical: rankMetrics(data.queriesB, data.docsB, goldB),
    index: await indexMetrics(data.queriesB, data.docsB, goldB),
  },
};

// planEvidenceRoom over 8 candidates (gold + 7 distractors), same shape as plan_reach_multi.mjs
const opts = { coverage: 0.9, floorChars: 100, renderMargin: 1.15 };
const reasons = {};
for (let i = 0; i < data.queriesA.length; i += 1) {
  const turns = [data.docsA[i]];
  for (let k = 1; k < 8; k += 1) turns.push(data.docsA[(i + k * 17) % data.docsA.length]);
  const r = planEvidenceRoom(data.queriesA[i], turns, opts);
  reasons[r.reason] = (reasons[r.reason] || 0) + 1;
}
out.planEvidenceRoom = reasons;

process.stdout.write(JSON.stringify(out, null, 1));
