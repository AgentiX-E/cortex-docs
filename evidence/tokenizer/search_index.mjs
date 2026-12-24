import fs from 'node:fs';
const ROOT = process.env.CORTEX_ROOT ?? '/workspace/cortex';
const { SearchIndex } = await import(ROOT + '/packages/cortex-memory/dist/retrieval/search-index.js');
const data = JSON.parse(fs.readFileSync('/tmp/tokexp/data.json', 'utf8'));
const idx = new SearchIndex({ k: 10 });
idx.add(data.docsA);
const score = await idx.lookup(data.queriesA[0], 10);
console.log('lookup sample:', score(data.docsA[0]), score(data.docsA[1]));
let r1=0, r10=0, mrr=0, zero=0;
for (let i=0;i<data.queriesA.length;i++) {
  const fn = await idx.lookup(data.queriesA[i], 10);
  const scored = data.docsA.map((d, j) => [fn(data.queriesA[i], d), j]);
  if (scored.every(s => s[0] === 0)) zero++;
  const order = scored.map((s,j)=>[s[0],j]).sort((a,b)=> b[0]-a[0] || a[1]-b[1]).map(s=>s[1]);
  const rank = order.indexOf(i)+1;
  r1 += rank===1; r10 += rank<=10; mrr += 1/rank;
}
console.log(JSON.stringify({ r1: r1/120, r10: r10/120, mrr: mrr/120, zeroSignal: zero }));
console.log('census', JSON.stringify(idx.census()));
