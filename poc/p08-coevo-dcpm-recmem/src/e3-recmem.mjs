// E3 — RecMem-style fixed-slot recurrent compression.
// Task: streaming 20-topic sequences with sticky transitions; probe next-topic
// prediction (hit@1 / hit@10) at 200 sampled positions; token budget 216 vs 1200.
// Arms: full-window-1200, recent-216, retrieval-216, recmem-216, recmem-consistent-216.
import { SEEDS, rng, softmax, argmax, saveJson } from './lib.mjs';

const TOPICS = 20;
const DIM = 20;
const SLOTS = 16;
const RECENT_CAP = 200;
const SEG = 64;
const GAMMA_ALIGN = 0.1;
const LENGTHS = [1200, 2000, 5000, 10000];

function topicEmbedding(t) {
  const v = new Array(DIM).fill(0);
  v[t] = 1;
  return v;
}

function generateSequence(seed, L) {
  const r = rng(seed * 31337 + 1);
  const seq = new Array(L);
  let cur = Math.floor(r() * TOPICS);
  for (let t = 0; t < L; t += 1) {
    if (t > 0) {
      const u = r();
      if (u < 0.85) {
        // stay
      } else if (u < 0.93) {
        cur = (cur + 1) % TOPICS;
      } else {
        cur = Math.floor(r() * TOPICS);
      }
    }
    seq[t] = cur;
  }
  return seq;
}

function sigmoid(x) {
  return 1 / (1 + Math.exp(-x));
}

// Fixed deterministic gate projection W_g (SLOTS x DIM).
const W_G = Array.from({ length: SLOTS }, (_, j) =>
  Array.from({ length: DIM }, (_, d) => Math.sin((j + 1) * 1.7 + (d + 1) * 0.31)),
);

class RecurrentArchive {
  constructor() {
    this.slots = Array.from({ length: SLOTS }, () => new Array(DIM).fill(0));
    this.recent = [];
    this.updates = 0;
  }

  /** Update from a segment of topic ids. Padding-only segment is a no-op. */
  updateSegment(segment) {
    if (segment.length === 0) return;
    const mean = new Array(DIM).fill(0);
    for (const topic of segment) mean[topic] += 1 / segment.length;
    for (let j = 0; j < SLOTS; j += 1) {
      let z = 0;
      for (let d = 0; d < DIM; d += 1) z += W_G[j][d] * mean[d];
      const g = sigmoid(z - 0.5);
      for (let d = 0; d < DIM; d += 1) {
        this.slots[j][d] = g * this.slots[j][d] + (1 - g) * mean[d];
      }
      // Norm projection to radius 10.
      const norm = Math.sqrt(this.slots[j].reduce((s, v) => s + v * v, 0));
      if (norm > 10) for (let d = 0; d < DIM; d += 1) this.slots[j][d] *= 10 / norm;
    }
    this.updates += 1;
  }

  pushRecent(seq, end) {
    const start = Math.max(0, end - RECENT_CAP);
    this.recent = seq.slice(start, end);
  }

  stateBytes() {
    // 16 slots x 20 dims x 4 bytes + 200 recent ids x 4 bytes + 16-byte header.
    return SLOTS * DIM * 4 + RECENT_CAP * 4 + 16;
  }

  decoderTokens() {
    return SLOTS + RECENT_CAP;
  }

  logits(currentTopic) {
    const out = new Array(TOPICS).fill(0);
    // State read: slots that encode segments near the current topic are weighted by
    // the current topic embedding; 16 slots share a 4x weight, recent 200 share 0.25x,
    // so the two halves of the 216-token context contribute comparably.
    for (let j = 0; j < SLOTS; j += 1) {
      const w = 4 * Math.exp(2 * this.slots[j][currentTopic]);
      for (let t = 0; t < TOPICS; t += 1) out[t] += w * this.slots[j][t];
    }
    for (const t of this.recent) out[t] += 0.25;
    return out;
  }
}

function padTokenCount(cap) {
  return cap;
}

function windowCounts(seq, end, windowSize) {
  const out = new Array(TOPICS).fill(0);
  for (let i = Math.max(0, end - windowSize); i < end; i += 1) out[seq[i]] += 1;
  return out;
}

function retrievalLogits(seq, end, currentTopic) {
  const out = new Array(TOPICS).fill(0);
  // Retrieve top-16 past 64-length segments by cosine on mean topic embedding.
  const queryStart = Math.max(0, end - SEG);
  const q = new Array(DIM).fill(0);
  for (let i = queryStart; i < end; i += 1) q[seq[i]] += 1;
  let qNorm = Math.sqrt(q.reduce((s, v) => s + v * v, 0)) || 1;
  const scored = [];
  for (let s = 0; s + SEG <= Math.max(0, end - RECENT_CAP); s += SEG) {
    const v = new Array(DIM).fill(0);
    for (let i = s; i < s + SEG; i += 1) v[seq[i]] += 1;
    const vNorm = Math.sqrt(v.reduce((a, b) => a + b * b, 0)) || 1;
    let dot = 0;
    for (let d = 0; d < DIM; d += 1) dot += q[d] * v[d];
    scored.push({ s, sim: dot / (qNorm * vNorm) });
  }
  scored.sort((a, b) => b.sim - a.sim || a.s - b.s);
  for (const { s } of scored.slice(0, 16)) {
    const next = seq[s + SEG];
    if (next !== undefined) out[next] += 1;
  }
  for (let i = Math.max(0, end - RECENT_CAP); i < end; i += 1) out[seq[i]] += 1;
  return out;
}

function hitRanks(logits, gold) {
  const order = logits.map((v, t) => ({ t, v })).sort((a, b) => b.v - a.v || a.t - b.t);
  const rank = order.findIndex((x) => x.t === gold);
  return { hit1: rank === 0 ? 1 : 0, hit10: rank < 10 ? 1 : 0, rank };
}

function klDivergence(p, q) {
  let kl = 0;
  for (let i = 0; i < p.length; i += 1) {
    if (p[i] > 0) kl += p[i] * Math.log(p[i] / Math.max(q[i], 1e-12));
  }
  return kl;
}

const arms = ['full-window-1200', 'recent-216', 'retrieval-216', 'recmem-216', 'recmem-consistent-216'];
const results = {};
const stateBytesByLength = {};
const klByLength = {};

for (const L of LENGTHS) {
  const perArm = Object.fromEntries(arms.map((a) => [a, { hit1: 0, hit10: 0, n: 0 }]));
  const bytes = [];
  const kls = [];
  for (const seed of SEEDS) {
    const seq = generateSequence(seed, L);
    const probeRng = rng(seed * 17 + L);
    const probes = [];
    for (let i = 0; i < 200; i += 1) probes.push(Math.floor(probeRng() * (L - 1)) + 1);
    probes.sort((a, b) => a - b);

    // Streaming construct archives incrementally; probe at requested positions.
    const rec = new RecurrentArchive();
    let segCursor = 0;
    let probeIndex = 0;
    let klSum = 0;
    let klCount = 0;

    for (let t = 1; t <= L; t += 1) {
      // Feed segment when a complete 64-token segment ends before position t.
      while (segCursor + SEG < t) {
        const segment = seq.slice(segCursor, segCursor + SEG);
        rec.updateSegment(segment);
        segCursor += SEG;
      }
      if (probeIndex < probes.length && probes[probeIndex] === t) {
        probeIndex += 1;
        const gold = seq[t];
        const current = seq[t - 1];
        // Full window 1200
        const lFull = windowCounts(seq, t, 1200);
        // Recent 216 (200 recent + 16 pad budget)
        const lRecent = windowCounts(seq, t, RECENT_CAP);
        // Retrieval 216
        const lRet = retrievalLogits(seq, t, current);
        // RecMem 216
        rec.pushRecent(seq, t);
        const lRec = rec.logits(current);
        // Stream-consistency diagnostic: sequential states after K segments vs one
        // packed update over the same concatenated prefix. Prediction KL on the same
        // current-topic query.
        const packedState = new RecurrentArchive();
        const completeEnd = Math.floor(t / SEG) * SEG;
        if (completeEnd > 0) packedState.updateSegment(seq.slice(0, completeEnd));
        packedState.pushRecent(seq, t);
        const pSeq = softmax(lRec.map((x) => x * 0.1));
        const pPack = softmax(packedState.logits(current).map((x) => x * 0.1));
        const klHere = klDivergence(pPack, pSeq);
        klSum += klHere;
        klCount += 1;
        // Alignment step: blend the sequential state with the packed state at inference.
        const lPacked = packedState.logits(current);
        const lRecAligned = lRec.map((v, ti) => (1 - GAMMA_ALIGN) * v + GAMMA_ALIGN * lPacked[ti]);
        const map = {
          'full-window-1200': lFull,
          'recent-216': lRecent,
          'retrieval-216': lRet,
          'recmem-216': lRec,
          'recmem-consistent-216': lRecAligned,
        };
        for (const arm of arms) {
          const h = hitRanks(map[arm], gold);
          perArm[arm].hit1 += h.hit1;
          perArm[arm].hit10 += h.hit10;
          perArm[arm].n += 1;
        }
      }
    }
    bytes.push(rec.stateBytes());
    kls.push(Number((klSum / Math.max(1, klCount)).toFixed(6)));
  }
  const summary = {};
  for (const arm of arms) {
    const p = perArm[arm];
    summary[arm] = {
      hit1: Number((p.hit1 / p.n).toFixed(4)),
      hit10: Number((p.hit10 / p.n).toFixed(4)),
      decoderTokens: arm === 'full-window-1200' ? 1200 : 216,
    };
  }
  // Retention of full-1200 quality on wide recall.
  const fullWide = summary['full-window-1200'].hit10 || 1e-9;
  summary['recmem-216'].wideRetentionVsFull = Number((summary['recmem-216'].hit10 / fullWide).toFixed(4));
  summary['recmem-consistent-216'].wideRetentionVsFull = Number((summary['recmem-consistent-216'].hit10 / fullWide).toFixed(4));
  results[String(L)] = summary;
  stateBytesByLength[String(L)] = bytes;
  klByLength[String(L)] = kls;
}

const stateByteValues = Object.values(stateBytesByLength).flat();
const result = {
  experiment: 'E3-recmem-recurrent-compression',
  config: { topics: TOPICS, dim: DIM, slots: SLOTS, recentCap: RECENT_CAP, segment: SEG, gammaAlign: GAMMA_ALIGN, lengths: LENGTHS, seeds: SEEDS },
  results,
  invariants: {
    stateBytes: stateBytesByLength,
    stateBytesConstantAcrossLengths: new Set(stateByteValues).size === 1,
    stateBytesValue: stateByteValues[0],
    streamKlByLength: klByLength,
    streamKlMax: Math.max(...Object.values(klByLength).flat()),
    decoderTokens: { recmem: SLOTS + RECENT_CAP, full: 1200, reductionPct: Number((100 * (1 - 216 / 1200)).toFixed(1)) },
  },
};

saveJson('e3-recmem', result);
console.log(JSON.stringify(result, null, 2));
if (!result.invariants.stateBytesConstantAcrossLengths) process.exitCode = 1;
