import json, re, random, subprocess, jieba
from collections import Counter

random.seed(20261224)
jieba.setLogLevel(60)

# --- Cortex's exact tokenizer (relevance.ts, analysis='none') ---
ENG_STOP = set("a an and are as at be been being but by did do does for from had has have he her him his i if in into is it its me my of on or our she so than that the their them then there these they this those to was we were what which while who whom will with would you your".split())

def cortex_terms(text):
    toks = re.findall(r'[a-z0-9]+', text.lower())
    return [t for t in toks if len(t) >= 2 and t not in ENG_STOP]

def jieba_terms(text):
    ZH_STOP = set("的了在是我有和就不人都一一个上也得到说要去你会着没有看好自己这他她它们那吗吧呢啊呀哦嗯".split())
    toks = [t.strip() for t in jieba.cut_for_search(text, HMM=True)]
    toks = [t for t in toks if t and re.search(r'[A-Za-z0-9\u3400-\u9fff]', t)]
    return [t.lower() for t in toks if t not in ZH_STOP and len(t) >= 2 or (t and '\u4e00' <= t[0] <= '\u9fff' and t not in ZH_STOP)]

def seg_terms(text, seg_map):
    toks = seg_map[text]
    ZH_STOP = set("的了在是我有和就不人都一一个上也得到说要去你会着没有看好自己这他她它们那吗吧呢啊呀哦嗯".split())
    out = []
    for t in toks:
        if t in ZH_STOP: continue
        if re.fullmatch(r'[a-z0-9]+', t) and (len(t) < 2 or t in ENG_STOP): continue
        out.append(t)
    return out

def lexical_score(q_terms, d_terms, cover_w=0.85):
    if not q_terms: return 0.0
    wanted = list(dict.fromkeys(q_terms))
    seen = set(d_terms)
    coverage = sum(1 for t in wanted if t in seen) / len(wanted)
    seq = d_terms
    adjacent = set(f"{seq[i]} {seq[i+1]}" for i in range(len(seq)-1))
    pairs = len(wanted)-1
    if pairs <= 0:
        order = coverage
    else:
        hit = sum(1 for i in range(pairs) if f"{wanted[i]} {wanted[i+1]}" in adjacent)
        order = hit / pairs
    return cover_w*coverage + (1-cover_w)*order

def evaluate(queries, docs, gold, tok_fn, results):
    rec = {'r1':0,'r10':0,'mrr':0.0,'zero_signal':0}
    n = len(queries)
    for q, gold in zip(queries, gold):
        qt = tok_fn(q)
        if not qt: rec['zero_signal'] += 1
        scored = [(lexical_score(qt, tok_fn(d)), i) for i, d in enumerate(docs)]
        # descending by score, ties by arrival (stable sort preserving index)
        order = sorted(range(len(scored)), key=lambda k: (-scored[k][0], k))
        rank = order.index(gold)+1
        rec['r1'] += (rank==1); rec['r10'] += (rank<=10); rec['mrr'] += 1.0/rank
    return {k: (v/n if k!='zero_signal' else v) for k,v in rec.items()}

# --- Dataset A: 120 Chinese facts, unique key phrases, no Latin ---
places = list("京都大阪奈良札幌福冈长崎金泽神户广岛仙台")
times = ["三月","四月","五月","六月","七月","八月","九月","十月","十一月","十二月"]
acts = ["参加音乐节","报名摄影课","探访古寺","学习茶道","徒步山径","品尝拉面","修理相机","整理相册","准备考试","拜访朋友","预订旅馆","租借单车"]
prefs = ["偏好安静路线","喜欢清晨出发","习惯提前规划","愿意步行往返","偏爱当地小吃","坚持写旅行日记"]
topic = []
for i in range(120):
    p = places[i % len(places)]; t = times[(i//len(places)) % len(times)]; a = acts[(i//(len(places)*len(times))) % len(acts)]
    u = prefs[(i*7) % len(prefs)]
    topic.append(f"{t}{a}{p}{u}{'甲' if i<60 else '乙'}")
docsA = [f"记录：用户曾在{x}，这条经历只属于第{i}条档案。" for i,x in enumerate(topic)]
queriesA = [f"用户何时{x}？" for x in topic]
goldA = list(range(120))

# --- Dataset B: 96 English control facts + 60 Chinese facts mixed into 156 docs ---
words = ["zorblax","quantum","harvest","lantern","meadow","cobalt","ember","glacier","harbor","beacon","velvet","thunder","saffron","willow","canyon","sparrow","granite","orchard"]
words2 = ["protocol","report","garden","voyage","notebook","festival","helmet","compass","bakery","bridge","engine","ticket"]
words3 = ["north","south","east","west","upper","lower"]
docsB = []; queriesB = []; goldB = []
for i in range(96):
    w1 = words[i % len(words)]; w2 = words2[(i*5) % len(words2)]; w3 = words3[(i // 36) % len(words3)]
    sql = 1000+i*13+i%7
    phrase = f"the {w3} {w1} {w2} code {sql}"
    docsB.append(f"Archive note {i}: the record states {phrase} for this account.")
    queriesB.append(f"which {w3} {w1} {w2} code is recorded?")
    goldB.append(i)
for i in range(60):
    x = topic[i*2]
    docsB.append(f"记录：用户曾在{x}，只属于第{i}条中文档案。")
    queriesB.append(f"用户何时{x}？")
    goldB.append(96+i)

samples_pre = ["用户五月去日本旅行，偏好TypeScript", "alice's bike studies", "Archive note 3: the zorblax protocol code 1042"]
all_texts = set(docsA+queriesA+docsB+queriesB+samples_pre)
seg_map = json.loads(subprocess.run(["node","/tmp/tokexp/seg.mjs"], input=json.dumps(list(all_texts)), capture_output=True, text=True, check=True).stdout)

out = {}
for name, tok in [("cortex", cortex_terms), ("jieba", jieba_terms), ("segmenter", lambda t: seg_terms(t, seg_map))]:
    out["A_"+name] = evaluate(queriesA, docsA, goldA, tok, out)
    out["B_"+name] = evaluate(queriesB, docsB, goldB, tok, out)

# tokenization samples
samples = ["用户五月去日本旅行，偏好TypeScript", "alice's bike studies", "Archive note 3: the zorblax protocol code 1042"]
out["samples"] = {s: {"cortex": cortex_terms(s), "jieba": jieba_terms(s), "segmenter": seg_terms(s, seg_map)} for s in samples}

# save strings for the JS plan-reachability experiment
json.dump({"queriesA":queriesA,"docsA":docsA,"docsB":docsB,"queriesB":queriesB}, open("/tmp/tokexp/data.json","w"))
print(json.dumps(out, ensure_ascii=False, indent=1))
json.dump(out, open("/tmp/tokexp/results_py.json","w"), ensure_ascii=False, indent=1)
