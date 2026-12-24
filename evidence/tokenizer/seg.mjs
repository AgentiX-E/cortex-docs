// Compute Intl.Segmenter word tokens for every string in stdin JSON array.
import fs from 'node:fs';
const inputs = JSON.parse(fs.readFileSync(0, 'utf8'));
const segZh = new Intl.Segmenter('zh', { granularity: 'word' });
const segEn = new Intl.Segmenter('en', { granularity: 'word' });
const out = {};
for (const s of new Set(inputs)) {
  const seg = /[\u3400-\u9fff]/.test(s) ? segZh : segEn;
  out[s] = [...seg.segment(s)].filter((x) => x.isWordLike).map((x) => x.segment.toLowerCase());
}
process.stdout.write(JSON.stringify(out));
