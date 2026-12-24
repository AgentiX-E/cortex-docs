const ROOT = process.env.CORTEX_ROOT ?? '/workspace/cortex';
const { contentTerms } = await import(ROOT + '/packages/cortex-memory/dist/relevance.js');
const seg = new Intl.Segmenter('zh', { granularity: 'word' });
const STOP = new Set("a an and are as at be been being but by did do does for from had has have he her him his i if in into is it its me my of on or our she so than that the their them then there these they this those to was we were what which while who whom will with would you your".split(' '));
// proposed hybrid: CJK runs through Intl.Segmenter, everything else through the existing ASCII rule
function hybridTerms(text) {
  const out = [];
  const cjk = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+/g;
  let last = 0; let m;
  const asciiPart = (s) => { for (const t of s.toLowerCase().match(/[a-z0-9]+/g) ?? []) if (t.length >= 2 && !STOP.has(t)) out.push(t); };
  while ((m = cjk.exec(text)) !== null) {
    asciiPart(text.slice(last, m.index));
    for (const s of seg.segment(m[0])) if (s.isWordLike) out.push(s.segment.toLowerCase());
    last = m.index + m[0].length;
  }
  asciiPart(text.slice(last));
  return out;
}
const corpus = [
  "I traveled to Japan in May and prefer TypeScript",
  "alice's bike studies are hard, aren't they?",
  "How many bikes do I own? I own 3 bikes since 2024-05-01.",
  "The multi-session test took 48,460 characters and 2,000 tokens.",
  "用户五月去日本旅行，偏好TypeScript",
  "Q3 report: 用户 said don't refactor the auth module (v2.1).",
];
let mismatches = 0;
for (const s of corpus) {
  const a = contentTerms(s), b = hybridTerms(s);
  const same = JSON.stringify(a) === JSON.stringify(b);
  if (!same) { mismatches++; console.log('MISMATCH', s, a, b); }
  else console.log('ok', s.slice(0,30), a.length);
}
console.log('mismatches', mismatches);
