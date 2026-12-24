const ROOT = process.env.CORTEX_ROOT ?? '/workspace/cortex';
const { planEvidenceRoom } = await import(ROOT + '/packages/cortex-memory/dist/width.js');
const { lexicalRelevance } = await import(ROOT + '/packages/cortex-memory/dist/relevance.js');
const seg = new Intl.Segmenter('zh', { granularity: 'word' });
const ZH_STOP = new Set([...'的了在是我有和就不人都一一个上也得到说要去你会着没有看好自己这他她它们那吗吧呢啊呀哦嗯']);
function terms(text){const o=[];for(const s of seg.segment(text)){if(!s.isWordLike)continue;const t=s.segment.toLowerCase();if(ZH_STOP.has(t))continue;o.push(t);}return o;}
function score(q,d){const qa=terms(q);if(!qa.length)return 0;const wanted=[...new Set(qa)];const seen=new Set(terms(d));const cov=wanted.filter(t=>seen.has(t)).length/wanted.length;const seq=terms(d);const adj=new Set();for(let i=0;i+1<seq.length;i++)adj.add(seq[i]+' '+seq[i+1]);const pairs=wanted.length-1;const order=pairs===0?cov:[...Array(pairs).keys()].filter(i=>adj.has(wanted[i]+' '+wanted[i+1])).length/pairs;return 0.85*cov+0.15*order;}
function proto(q,turns,opts){if(!turns.length)return{reason:'empty'};if(opts.coverage>=1)return{reason:'identity'};const s=turns.map(t=>score(q,t));const total=s.reduce((a,b)=>a+b,0);if(total===0)return{reason:'unsignalled'};const r=s.map((x,i)=>({x,i})).sort((a,b)=>b.x-a.x||a.i-b.i);let cov=0,chars=0;const target=opts.coverage*total;for(const e of r){cov+=e.x;chars+=turns[e.i].length;if(cov>=target)break;}const funded=Math.max(opts.floorChars,Math.ceil(chars*opts.renderMargin));const whole=Math.ceil(turns.reduce((a,_,i)=>a+turns[i].length,0)*opts.renderMargin);return funded>=whole?{reason:'identity'}:{reason:'capped',funded,whole};}
const opts={coverage:0.9,floorChars:100,renderMargin:1.15};
const places=[...'京都大阪奈良札幌福冈长崎金泽神户广岛仙台'];
const acts=['参加音乐节','报名摄影课','探访古寺','学习茶道','徒步山径','品尝拉面','修理相机','整理相册','准备考试','拜访朋友','预订旅馆','租借单车'];
const prefs=['偏好安静路线','喜欢清晨出发','习惯提前规划','愿意步行往返','偏爱当地小吃','坚持写旅行日记'];
const real={},pro={};let sample=null;
for(let i=0;i<120;i++){
 const p=places[i%places.length],a=acts[(i*3)%acts.length],u=prefs[(i*5)%prefs.length];
 const q=`用户${a}${p}时有什么${u}？`;
 const top=`用户曾在${p}${a}，确实${u}。`;
 const turns=[top];
 for(let k=1;k<8;k++) turns.push(`用户在同一次外出时提到${places[(i+k)%places.length]}，但没有说明偏好。`);
 const r=planEvidenceRoom(q,turns,opts); const pr=proto(q,turns,opts);
 real[r.reason]=(real[r.reason]||0)+1; pro[pr.reason]=(pro[pr.reason]||0)+1;
 if(i===0) sample={q, real:r, proto:pr, realScores:turns.map(t=>lexicalRelevance(q,t)), protoScores:turns.map(t=>score(q,t))};
}
console.log(JSON.stringify({real, pro, sample},null,1));
