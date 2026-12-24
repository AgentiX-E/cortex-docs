import fs from 'node:fs';
const ROOT = process.env.CORTEX_ROOT ?? '/workspace/cortex';
const { planEvidenceRoom } = await import(ROOT + '/packages/cortex-memory/dist/width.js');
const { lexicalRelevance, contentTerms } = await import(ROOT + '/packages/cortex-memory/dist/relevance.js');

const data = JSON.parse(fs.readFileSync('/tmp/tokexp/data.json', 'utf8'));
const seg = new Intl.Segmenter('zh', { granularity: 'word' });
const ZH_STOP = new Set([...'的了在是我有和就不人都一一个上也得到说要去你会着没有看好自己这他她它们那吗吧呢啊呀哦嗯']);
const EN_STOP = new Set("a an and are as at be been being but by did do does for from had has have he her him his i if in into is it its me my of on or our she so than that the their them then there these they this those to was we were what which while who whom will with would you your".split(' '));

function terms(text) {
  const out = [];
  for (const s of seg.segment(text)) {
    if (!s.isWordLike) continue;
    const t = s.segment.toLowerCase();
    if (ZH_STOP.has(t) || EN_STOP.has(t)) continue;
    if (/^[a-z0-9]+$/.test(t) && t.length < 2) continue;
    out.push(t);
  }
  return out;
}
function score(q, d) {
  const qa = terms(q); if (qa.length === 0) return 0;
  const wanted = [...new Set(qa)];
  const seen = new Set(terms(d));
  const cov = wanted.filter(t => seen.has(t)).length / wanted.length;
  const seq = terms(d);
  const adj = new Set(); for (let i=0;i+1<seq.length;i++) adj.add(seq[i]+' '+seq[i+1]);
  const pairs = wanted.length-1;
  const order = pairs === 0 ? cov : [...Array(pairs).keys()].filter(i=>adj.has(wanted[i]+' '+wanted[i+1])).length/pairs;
  return 0.85*cov + 0.15*order;
}
// prototype mirror of planEvidenceRoom, tokenizer swapped
function planPrototype(q, turns, opts) {
  if (turns.length === 0) return { reason: 'empty' };
  if (opts.coverage >= 1) return { reason: 'identity' };
  const scores = turns.map(t => score(q, t));
  const total = scores.reduce((a,b)=>a+b,0);
  if (total === 0) return { reason: 'unsignalled' };
  const ranked = scores.map((s,i)=>({s,i})).sort((a,b)=> b.s-a.s || a.i-b.i);
  const target = opts.coverage*total; let covered=0, kept=0, chars=0;
  for (const e of ranked) { covered+=e.s; chars+=turns[e.i].length; kept++; if (covered>=target) break; }
  const funded = Math.max(opts.floorChars, Math.ceil(chars*opts.renderMargin));
  const whole = Math.ceil(turns.reduce((a,_,i)=>a+turns[i].length,0)*opts.renderMargin);
  if (funded >= whole) return { reason: 'identity' };
  return { reason: 'capped', funded, whole, kept };
}

const opts = { coverage: 0.9, floorChars: 100, renderMargin: 1.15 };
const census = { real: {}, proto: {}, sample: null };
for (let i=0;i<data.queriesA.length;i++) {
  const q = data.queriesA[i];
  const cand = [data.docsA[i]];
  for (let k=1;k<6;k++) cand.push(data.docsA[(i + k*17) % data.docsA.length]);
  const r = planEvidenceRoom(q, cand, opts);
  const p = planPrototype(q, cand, opts);
  census.real[r.reason] = (census.real[r.reason] || 0) + 1;
  census.proto[p.reason] = (census.proto[p.reason] || 0) + 1;
  if (i === 0) census.sample = { q, real: r, proto: p, realScores: cand.map(d=>lexicalRelevance(q,d)), protoScores: cand.map(d=>score(q,d)) };
}
// English control: 60 mixed queries from B
const r2 = {};
for (let i=0;i<data.queriesB.length;i++) {
  const q = data.queriesB[i];
  const cand = [data.docsB[i]];
  for (let k=1;k<6;k++) cand.push(data.docsB[(i + k*17) % data.docsB.length]);
  const r = planEvidenceRoom(q, cand, opts);
  r2[r.reason] = (r2[r.reason] || 0) + 1;
}
census.realMixed = r2;
census.contentTermsZh = contentTerms(data.queriesA[0]);
console.log(JSON.stringify(census, null, 1));
fs.writeFileSync('/tmp/tokexp/plan_results.json', JSON.stringify(census, null, 1));
