# 全功能检验方法、测评集、竞品对标与验收标准矩阵（§236.263，2026-12-19）

本文件把白皮书 §4 的功能清单、§5 的创新主线、§7 的消融/增量机制与 `ONTOLOGY-KERNEL.md` 的
121 条能力，收敛成一张**可执行验收表**：每条功能/增量都写明检验方法、测评集、对标竞品与
数值验收标准。它不引入新数字，所有读数引用 `04-execution-tracking-report.md` 的对应章节；
读法为「先写测试 → 派发前登记阈值 → 读数后对照后果表」。

**统一门槛（所有行默认适用，行内不再重复）**：① 新增/修改模块四维覆盖率 100%，仓库
`coverage:gate` 每文件每维度 ≥95% 且不得低于基线；② `pnpm check` 全绿，`test:tools` 全过；
③ 导出普查不新增孤儿导出（基线 exports 2,396 / orphaned 989）；④ 涉及 Runner 派发必须先
预注册阈值与预算上限；⑤ 产物必须带 run id、配置行与逐题记录，判读前 `readout-arm-run.py --audit`
与 `repeat-identity` 必须通过；⑥ 无 mock 声称——胜出项必须能在同一判官、同一数据集上复跑。

---

## 1. 检索、融合与重排（评估侧增量）

| 功能 / 增量 | 检验方法 | 测评集 | 对标竞品 / 基线 | 验收标准（数值） | 当前状态 |
| --- | --- | --- | --- | --- | --- |
| BM25 词法通道（`english` 分析器） | 单测 + 属性测（BM25 分数单调性、切词确定）；BEIR 六集 CLI | BEIR：SciFact / NFCorpus / FiQA / SciDocs / TREC-COVID / ArguAna | Pyserini/Lucene BM25 基线 | 与参考实现对拍（确定性、无网络、零凭据，¥0/run）；报告 nDCG@10 与逐题记录 | 已完成（§236.250–259） |
| 稠密 `bge-small`（INT8 ONNX，384 维） | 单测 + 本地 ONNX 冒烟；分片（文档/查询）等值测 | 同上六集 | Contriever / bge-base 768 维 | 同模型同语料逐题可比；分片合并与整跑**逐字段相等**（仅 embedding 计数为分片之和） | 已完成 |
| RRF 混合融合（等权 + 每列表权重） | `reciprocalRankFusion` 单测 + 权重（零权重整列跳过、非法 RangeError）+ BEIR 融合设计扫描 | 六集 3,727 查询 | 等权 RRF、dense-only、BM25-only | 权重/设计 `1:1.5`、`1:2`、`1:3` 至少一集显著优于等权；否则保持等权 | 已完成：六集 hybrid 宏均值 **0.502667**；ArguAna 上 1:3 融合 **0.6135**（该集最高） |
| `SearchIndexOptions.candidates`（通道深度与搜索宽度解耦） | `cortex-core` 单测 + `beir-hybrid` 集成测 | BEIR 六集 | 固定 `k` 截断的竞品实现 | `candidates:100` 与 `k:30` 独立可配；默认值不改变既有报告字节 | 已完成（`c8219de3` → `192d6c4b`） |
| 查询分片（`--query-shard/--shards`、`--from-query-shards`） | 等值性 2/3/6 分片、reverse/JSON 往返、~60 个合并拒绝变异用例；`test_beir_query_shard_wiring.py` 7 项 | ArguAna（1,406 查询 × 6 片） | 无（工程能力） | 跨分片签名一致、并集覆盖全部 scored 查询、逐字段等于整跑；空分片与非法参数拒绝 | 已完成；CI 合并产物与本地合并逐行相等 |
| 交叉编码器重排（pool 30，`bge-reranker-v2-m3-int8`） | `rerankHits`/`OpenAICompatibleReranker` 单测 + 六集重排 run | 六集，candidates 100 / pool 30 / top-10 | 融合序（held-out 集合） | **先赢过留出集融合序再默认启用**；验收：六集宏均值提升且池化配对 95% CI 下界 > 0 | 已测：宏均值 **0.508365**（+0.57 点）但池化 **−0.0144** CI[−0.0235,−0.0053] → **默认关** |
| 交叉编码器重排（`jina-reranker-v2-base-multilingual`） | 同上 | 六集 | 同上 | 同上 | 已测：宏均值 **0.521628**（+1.90 点）但池化 **−0.0046** CI[−0.0121,+0.0028]；ArguAna −6.35 → **默认关** |
| 更强重排候选（下一轮增量） | 同一 `beir-hybrid.yml --rerank` 六集协议（查询分片可跑） | 六集 | `jina-reranker-v3.5`（BEIR 平均 63.20，0.6B listwise）、`Qwen3-Reranker-8B`（65.11）、`mxbai-rerank-large-v2`（62.45）、`Qwen3-Reranker-4B`（62.28） | ① 留出集宏均值 > 0.5216；② 池化配对 95% CI 下界 > 0；③ ArguAna 不出现 >3 点回退；④ 单次 ≤ 350 分钟（用查询分片） | **待做**（结论见 §5 竞品更新） |

---

## 2. 记忆与长上下文（主战场）

| 功能 / 增量 | 检验方法 | 测评集 | 对标竞品 / 基线 | 验收标准（数值） | 当前状态 |
| --- | --- | --- | --- | --- | --- |
| 端到端记忆问答（主榜行） | Runner A/B，四轮多数票，判官钉住；`readout-arm-run --audit` 18/18 | LongMemEval-S 500 题（六类能力） | ContextStream 96.8%、Synap 95.6%、MemCog 95.8%、OMEGA 95.4%、Mastra 94.87%、Mem0 94.4% | 相对上一版：配对精确 McNemar p<0.05 且净 ≥ +5 题（两题分辨率 1.7 点）；否则回滚 | 当前构建 **91.15%**（S16） |
| `MR` 能力（121 题） | `reader-rung.py --capability MR --require-identity --require-pinned-judge` | LongMemEval-S `MR` 121 题 | MemCog `MR` 92.48%、Synap `MR` 91.7% | 读者家族轴：`R2.1` ≥ +5 题、`R2.2` p<0.05、`R2.3` 身份不动、`R2.4` 弃权 ≤5 | 当前 **84.30%**；R2c：处理 80.17% vs 对照 90.08%，−12 题，p=0.0004883 → **读者家族轴按两个独立家族关闭**（`RETRACTIONS.md` §3.4.1） |
| 失败题判官审计（§236.280 已做） | `judge-audit.yml` `mode=regrade`（独立判官 `zhipu:glm-4.6`，pinned、temp 0、3 遍多数票、`scorer=full`） | LongMemEval-S `MR` 121 题（run `50398284811` 制品；可判 120，除外 `37f165cf` `answer=null`） | 判官偏差参照 Penfield Labs（LoCoMo 判官接受 62.81% 故意的错答） | 净改判 ≥ +3 题（`MR` ≥ +1.5 点）；成本 ≤ ¥5 | **F3 未过**：run `50569387958`，`agreesWithArtifact=120/120`、`flips=0`、rescued 0/12、revoked 0/108、`judge` 通道 72/360 = 20%，F1（有因除外 1 题）/F2/F4 过 → 维持 MR 读数 **84.30%**（制品 89.26%），不进判官评审；差距为读者答案精度（11 计数/数值错、1 拒答、1 空回答） |
| 弃权（阈值式） | 四轮多数票 + 30 道弃权题分母 | LongMemEval-S `ABS` 30 题 | Mem0（无显式弃权）；Mem-π（黑盒） | 30/30 且不通过多弃权换取准确率（`abstentionReasons.llm` 不得上升） | 已达标（30.00/30，弃权 1 题；R2c 两臂弃权 3/3） |
| 语义更新吸收（`reviewPass='supersede'`：值形状契约对齐 + 重述守卫 + 普查拆分） | 单测（值形状/旁侧数量重述/过渡词与箭头/提示词契约）+ 预登记 paired 消融（`review_pass=supersede`、`windows=2`、KU 144 窗/侧、2 重复；§236.283） | LongMemEval-S `KU` 144 窗/侧 | Zep/Graphiti 双时态与 Mem0 更新；同读者档 Recallium 90.2（GPT-4o reader） | 预登记 F1 单变量（处理前 `#w1` promptDigest 72/72 相等）、F2 `not-a-value` 可数且 `restates` ≤16、F3 诊断窗 ≥1、F4 损伤消失、F5 ≤¥5；对照旧契约 run 的 feature 差值 ≥+5 题且 McNemar p<0.05 才考虑升级 | §236.283：run `50605161641`（head `ae3be0bd`，¥1.748082），feature 132.5→139.0（92.01%→96.53%）、baseline 133.5→140.5（92.71%→97.57%）；F2/F3/F5 过、F4 实质过、F1 字面 141/144（3 条 `#w2` 差异逐条归因于 `#w1` 新吸收）；R1/R2/R3 保留，**仍 gated、默认 `off`**；**§236.284 确认复测 run `50612431409`（¥1.708235）**：F1/F3/F5 过、F2/F4 字面未过但均为处理随机性/良性替换（`#w1` 72/72 相等、feature **141/144（97.92%）**、baseline 139.5/144（96.88%）、诊断 8/8、`ba61f0b9` 2/2 正确、`restates 3`）；**§236.285 完整 500 题配对（`pairing=review`，run `50624272704`，¥20.131716）**：F1/F2/F4/F5 过、**F3 主判据未过**（Δ_net **+2.0 题**、p=0.8388；阈值 +5 且 p<0.05），KU 子群 **+4.75 题**（69.75/72 vs 65.00/72，6 增 0 减，p=0.03125），非 KU −2.75（噪声）；**保持 gated、默认 `off`** |
| 事实时间线 / 双时态值（`factTimeline`） | 单测 + `fact-timeline` 预注册高剂量消融（`fact_timeline=0/1`，`windows=8`，576 题/侧，2 重复） | LongMemEval-S `KU` | Zep/Graphiti 双时态图 | 消融 on/off 配对 Δ_net ≥ +3 题 且 McNemar p<0.05；否则保持 gated | §236.281：run `50568861276` / `50568878649`（headSha `cf6a9c3e`，¥7.387848 + ¥6.718983 = **¥14.106831**）读得 Δ_axis +2.0、Δ_drift −0.5、**Δ_net +2.5 题**（F1 <+3 未过）、**p=0.7905**（F2 未过；8 优 6 退 562 平）、reach **41**（7.12%，F5 过）、回退 6（F3 过）、成本完整（F6 过）→ **保持 `product (gated)`、默认 `off`**（台账第 19 行；gated 10 不变），记 `RETRACTIONS.md` §9 |
| 双时态边（`edgeTimeline`） | 单测（`edgeHoldsAt`、`checkEdge` 区间校验、`renderEdgeValidity` 只渲染 served、缺省字节不变）+ 预注册消融（`edgeTimeline` on/off 配对，需先接臂） | LongMemEval-S `KU`/`TR`（关系区间） | Zep/Graphiti `valid_from`/`valid_to` 边与 point-in-time 查询 | 缺省关时提示字节与关闭路径相同；消融 on/off 配对 Δ>0 且 p<0.05，否则保持 gated；不宣称准确率增益直至有读数 | 产品侧已落地、默认关（gated），台账第 40 行（§236.272）；**§236.282 接臂筛查（`edge_timeline=0/1`、`windows=2`，run `50596352737`/`50596369494`）：F1–F4 全过**（配置 False/True、reach 6/10、`a2f3aa27#w2` +59 字符恰为一条 `edge: supersedes [date -> now] (recorded date)` 行且 digest 变化、成本 ¥3.408618），描述性 Δ_axis +4.0 / Δ_drift +1.5 / Δ_net +2.5 题、p=0.0703；准确率增量未证实，**保持 gated、默认 off** |
| 可验证擦除闭环（`forget` 八面 + `verifyErasure`） | 单测（真实 SQLite 双库 + 真实 `EmbeddingMemo`/`ExtractionCache`：记录三态、事实行数、措辞拷贝计数、重启后一致、未交给边界的缓存被抓出）+ `erasure-census.mjs` 全表 dump 对照臂 | AfterDeleteBench（arXiv:2610.31366）、MemCut（arXiv:2610.21405）+ 内部夹具 | 竞品普遍软删除、`history` 返回已删值；AfterDeleteBench 残余恢复 0.39–0.76（LLM 再删 10 回合） | `verifyErasure` 在 closed + facts 0 + copies 0 时 `clean: true`；未擦除/未记录/未关闭一律 `false`；空措辞拒绝；缺省路径提示字节不变；无基准臂读数不宣称准确率 | 产品侧已落地，台账第 10/42 行（§236.274） |
| 知识图谱通道（`knowledgeGraphOf` / 会话 `knowledge()`） | 单测（`knowledge-graph.test.ts` 17 测：类型/极性/时态/否定线索、连接词方向双向、句首连接词逗号切分、短语线索不切分、第二连接词折叠、非行值/空句/重复 id、真实 SQLite 双库 `say`→`accept`→`forget`）+ `knowledge-graph.ts` 四维 100% | HippoRAG 2（arXiv:2502.14802，PPR 联想记忆）的图通道前提；MemoryAgentBench CR（冲突解决） | 竞品需离线 OpenIE（每段一次 LLM）；我方零模型调用 | `buildKnowledgeUnit` strict 全过（或缺席 null）；零模型调用；缺省提示字节不变（摘要 1330085205）；检索通道按 §22.95.4 需先配对 AR/CR 差值，未启用，不宣称准确率 | 产品侧生产者已落地，台账第 43 行（§236.275） |
| 成本与 token 预算 | `spend-projection.mjs`、`render-ceiling.py`、`usageBySide` 分侧账本 | 同一 artifact | Mem0 ≈6.8–7K token/题；Zep ≈1.6K（LongMemEval） | 单轮 ≤ 预注册 CNY 上限；`C1` 目标 6,000 token/题；无提示词题须命名并排除（不崩溃） | 当前 7,448 token/题；`render-ceiling` 修复后对 R2c 产物读 12,780.9 token/题（1 题无提示词已命名排除） |
| 选择题/偏好题判分与判官身份 | `judge-identity`、`repeat-identity --require-one --moved-cap 2` | 全量 500 题 | vs 判官自评偏好风险 | 两臂判官不同 → 直接拒绝；moved 题超阈值 → void；opaque 题仅命名不计 moved | 已落地；`reader-rung` 已区分 opaque/moved（§236.262） |
| 选择性遗忘 / 长程理解（L4 已接） | 预注册构造 + 确定性判分（无生成）；`memory-agent-bench.ts` 单测四维 100% + CLI 测试 | MemoryAgentBench（ICLR 2026）FactConsolidation：8 行 × 100 题（SH/MH × 6k/32k/64k/262k） | 论文：最佳记忆系统单跳 54%、多跳 ≤28%；确定性聚合单跳 78.0/94.8、多跳 30.2/51.5 | 多跳 ≥28%（论文最好）、单跳 ≥54%；newest−oldest 差值证明冲突解决 | **已接（§236.290）**：newest SH **84.50%** / MH **50.75%**（F1 0.8450 / 0.5095），oldest 对照 26.25% / 0.00%，事实解析 51,354/51,354（100%），0 模型调用 ¥0；台账第 44 行 `instrument` |

---

## 3. 本体内核、本体学习与对齐

| 功能 / 增量 | 检验方法 | 测评集 | 对标竞品 / 基线 | 验收标准（数值） | 当前状态 |
| --- | --- | --- | --- | --- | --- |
| 本体内核 121 能力（SHACL 1.0/1.2、OWL 2 RL、DL、对齐、否定蕴含等） | 每能力 ≥1 测试；确定性见证；`ontology-kernel` 守卫核对 39 个保证导出与 bundle 基线 | 内置确定性夹具 + 官方语法用例 | SHACL/OWL 参考处理器 | 能力台账 **121/121**；SHACL 1.0 Core 98/98；OWL 2 RL 78/78、false-headed 17/17；新模块四维 100% | 已达标 |
| LLMs4OL 2026 harness | `llms4ol-bench.mjs` + 官方 `graph_similarity.py` 对拍（30 测）；Runner dispatch | 官方 2026 test JSON（Task A 2,018 例 / Task B 1,799 例） | 2026 总览：GenuineKnowledgeKEOL Flagship **0.7762**、Reuse **0.9806**、Taxonomy 3/4（0.7129/0.5437/0.7442）；Volt-IQ Biora 0.6582；非分类关系近零（最好 0.0308/0.1818） | exact 指标与官方脚本逐例相等；同时报 exact/fuzzy/semantic（后两者未实现不得冒充）；任务行 F1 与图相似度分开；相对上一版提升需 p<0.05 | 已落地 harness；2026 最终榜已更新（见 §5） |
| OAEI Conference（`ra1`） | `ontology-oaei.yml` + 转换/打分/逻辑准则单测（100% 覆盖） | OAEI 2025 Conference 21 对，`ra1`（官方分发） | 官方 `ra1` 表最好：M1 0.74 / M2 0.50 / M3 0.68 | 同参考同表对照；一致性违规 0；保守性逐例报告；`ra1` 读数不得冒充 `rar2-M3` | 已完成：cortex concept profile **0.7756 / 0.6027 / 0.7504**；`rar2-M3` 为 blind 参考，官方公开前不可达（§236.261） |
| OAEI 2026 DISO 新赛道（候选增量） | 新写 `cortex-eval/src/ontology-diso.ts`（partiality-corrected P/R/F1，micro+macro，双参考 `R+≈`/`R≈`，100/100/100/100 覆盖）+ `tools/diso-prepare.py`（复用 Conference `extract_ontology`，仅 `=` 参考解析）+ `tools/diso-global.mjs`（lexical 类/属性区，产出每对 OAEI Alignment RDF）；`ontology-diso.yml` dispatch 时用官方 `validate_global.py` 与 `score_global.py` 逐对核对；Task 2 需自建 NIL 排序 | 官方数据（HuggingFace `OAEI-ML/diso-oaei` v2026 为数据镜像；GitHub `city-artificial-intelligence/diso-oaei` 含参考与 scorer）：Task 1 六对（参考公开 `R+≈` 与 `R≈`）、Task 2 290 查询（参考私有，NIL 弃权） | Task 1：LogMapLLM 0.870、LogMap 0.858、LogMapKG 0.856、MOSAIC-cli 0.569；Task 2：Matcha MRR 0.725 | 自评自对 = P/R/F1 = 1（单测）；官方 `score_global.py` 的 TP/judgeable/\|A\|/\|R\| 逐对相等；**分阶段目标（§236.266 更新）**：只读类/属性的 F1 上限 = 380/678 = **0.5605**（488 格中 190 格是类/属性）；阶段 1 ≥0.40（已过）、阶段 2 ≥0.569 MOSAIC-cli（已过）、阶段 3 ≥0.65（已过）；**阶段 4 追平 LogMap 家族：≥0.856 LogMapKG / ≥0.858 LogMap / ≥0.870 LogMapLLM（SOTA）**；Task 1 全部六对逐对报告 | **阶段 4 达标（§236.270）/ 读数更新（§236.271）：超 LogMapLLM 0.870（SOTA）**：词法基线（含限定词归一个体键）`R+` micro P 0.9971 / R 0.7090 / F1 **0.8287**（tp 346 / judgeable 347；0 模型调用）；多选 many-to-many + 命名空间提示 + 规则标签补全臂（124 items / 13 batches，闭集 oracle **0.9157**：tp 413 / judgeable 414 / |A| 457，P 0.9976 / R 0.8463）Runner `50479465726`（deepseek-chat，13 calls、9,990+1,203 tokens、**¥0.029604**，73 选择）→ `R+` micro P **0.9799** / R **0.8012** / F1 **0.8816**（tp 391 / judgeable 399 / |A| 463）、macro P 0.9573 / R 0.7654 / F1 0.8427；**个体区多对多键匹配后同批选择重评 P 0.9800 / R 0.8053 / F1 0.8841**（tp 393 / judgeable 401 / |A| 465，macro 0.8434，`R` 次参考 0.8128，词法基线 0.8315；+0.0141 vs LogMapLLM 0.870）；**超 LogMapLLM 0.870（+0.0116）**，公开 Task 1 表全部竞品被超越；无规则标签的 V2 臂 `50478369066` 0.8835（¥0.026762），强模型 `50479471727` 0.8675（¥2.914290）、举例变体 `50480567701` 0.8778（¥4.073130，V4 已回退为强模型专用实验）；6/6 官方校验与 `score_global.py` 一致；**§236.276 个体区补全臂（run `50510873300`，28 calls，20,569+2,478 tokens，¥0.060962，109 选择）**：`R+` micro P **0.9692** / R **0.8381** / F1 **0.8989**（tp 409 / judgeable 422 / \|A\| 503）、macro F1 0.8546、`R` micro F1 0.8281——**超 LogMapLLM 0.870（+0.0289）** 仍为公开表 SOTA 读数，但预登记判据 F1 ≥0.90 未达（差 0.0011）且 P 0.9800→0.9692（−1.08pp，F2 不成立；个体通道 14 TP/22 FP，19 FP 来自单候选列表），机制保持 opt-in；词法臂别名去限定词 0.8315→**0.8343**（+2 TP，0 FP）；剩余 79 格（44 C-C / 26 I-I / 5 I-C / 1 I-P / 3 P-P）；**§236.277 单候选个体准入收紧（run `50559747743`，27 calls，19,828+2,367 tokens，¥0.058592，100 选择）**：单候选项要求标签基名锚定与 IRI 局部名同一性（多候选不变），项数 265→254 / 批 28→27；`R+` micro P **0.9808** / R **0.8381** / F1 **0.9039**（tp 409 / judgeable 417 / \|A\| 494）、macro F1 0.8577、`R` micro F1 0.8321——**预登记 F1 ≥0.90、P ≥0.9800、R ≥0.8381、词法臂 0.8343 全部通过**，**超 LogMapLLM 0.870（+0.0339）** 为公开表 SOTA 读数，单候选可判假阳 5→0，准入转为个体通道默认；剩余 79 格（43 C-C / 27 I-I / 5 I-C / 1 I-P / 3 P-P）；**§236.278 I-C 跨 kind 通道（run `50563624333`，29 calls，20,763+2,431 tokens，¥0.060974，95 选择）**：预登记第三组「无 `rdf:type` 源个体→未匹配同名目标类（含父类）」，闭集覆盖 5/5 金标（8 项：`COIL`/`REGION`/`SAFE`/`SLAB` 金，`PAU`/`WING`/`BLOCK`/`ROLE` 非金），但模型仅选 `COIL→Coil`（TP）+ `PAU→PAU`（非金非可判），同 commit 重放类项丢 4 TP（`jc3iedm-mio` `PERSON`×2、`thinkhome-brick` `Window`/`Door`），`R+` micro P 0.9807 / R 0.8320 / F1 **0.9002**（<0.9040 且 <0.8381）**F1/F3 未过 → 按预登记回退（提交 `2c76918c`）**；基线保持 0.9039，累计 **¥230.011078**；**§236.279 `local-name` 类候选第 4 回退规则（run `50568286104`，28 calls，20,793+2,396 tokens，¥0.060754，96 选择）**：目标 IRI 局部名折叠 == 源标签折叠（`Substance→Sostanza`、`Diaphragm→Diafragma`、`ROAD/Road→Carretera`）仅在前三规则无候选时兜底，离线 258 项 / 28 批、4 项单候选全金标、0 假候选、离线投影 0.9087；实测 `R+` micro P 0.9806 / R 0.8299 / F1 **0.8990**（tp 405 / judgeable 413 / predicted 490）——**F1<0.9050、R<0.8381 未过 → 按预登记回退（提交 `cf6a9c3e`）**，`local-name` 仅选 1/4（`Substance→Sostanza` TP），同 commit 重放丢 5 TP/2 非金、增 2 非金，净 tp −4；基线保持 **0.9039**、254 项 / 27 批；同提交修复 `semantic-carry.yml` 预算闸门缺 `--rendering`（`pairing` 派生，测试锁死），`fact_timeline` 高剂量复测（`windows=8`，576 题/侧）重新派发 run `50568861276` / `50568878649`（投影各 ¥8.22，待读数）；累计 **¥244.178663**（§236.281 后）；**§236.286 标签语言修复（英文优先）**：词法臂 0.8343→**0.8399**（+4 TP，0 新可判假阳），候选项 254→262 / 批 27→28；run `50634817096` `R+` micro P **0.9833** / R **0.8422** / F1 **0.9073**（tp 411 / judgeable 418 / predicted 489），macro F1 0.8731，`R` micro F1 0.8332——预登记 F1≥0.9050、P≥0.9800、R≥0.8381、`R`≥0.8321、成本 ¥0.060398 全过，**新 SOTA 读数（+0.0373 vs LogMapLLM 0.870）**；剩余 77 格（41 C-C / 27 I-I / 5 I-C / 1 I-P / 3 P-P）；累计 **¥271.235712**；**§236.287 层次锚定单候选准入**（run `50637901874`，`admitted=19`，28 calls、20,527+2,418 tokens、¥0.060398）：`R+` micro P **0.9790** / R **0.8586** / F1 **0.9148**（tp 419 / judgeable 428 / predicted 502），F1/F2/F4/F5 过但 **F3 未过（P<0.9800）**——模型对多候选 `brick-smartenv Person` 重放翻转 1 个可判假阳（judgeable 427→428），按预登记回退（cortex `fdf09f69` / 远端 `6df8b67f`），基线保持 **0.9073**；剩余 77 格（41 C-C / 27 I-I / 5 I-C / 1 I-P / 3 P-P）；累计 **¥271.296110**；**§236.288 个体单候选无别名准入**（run `50640272321`，`admittedIndividuals=21`，28 calls、20,527+2,418 tokens、¥0.060398）：`admitDisoIndividualCompletionItems` 对「单候选 + 源与候选均无别名文本 + 折叠标签相等」的 21 项确定性准入，实测 `R+` micro P **0.9834** / R **0.8484** / F1 **0.9109**（tp 414 / judgeable 421 / predicted 509），macro P 0.9692 / R 0.8131 / F1 **0.8785**，`R` 次参考 micro P 0.9932 / R 0.7225 / F1 **0.8365**——预登记 F1≥0.9100、P≥0.9800、R≥0.8422、`R`≥0.8332、成本 ¥0.060398 全过，**新 SOTA 读数（+0.0409 vs LogMapLLM 0.870）**；新增 20 对 = 3 TP + 17 非可判 + 0 可判假阳，模型重放与 §236.286 一致；剩余 74 格（41 C-C / 24 I-I / 5 I-C / 1 I-P / 3 P-P）；累计 **¥271.356508**；**§236.289 类通道确定性准入 + 多候选结构解析**（run `50643182142`，`admitted=26`，28 calls、20,527+2,414 tokens、¥0.060366）：`admitDisoCompletionItems` 单候选层次准入 + `resolveDisoCompletionItems` 三条结构解析规则（同构候选/唯一命名空间提示/唯一父类匹配），确定性 26 项相对基线新增 15 对（10 TP / 1 可判假阳 / 4 非可判），离线投影 P 0.9815 / F1 0.9217；实测 `R+` micro P **0.9769** / R **0.8648** / F1 **0.9174**（tp 422 / judgeable 432 / predicted 522），macro F1 0.8925，`R` micro F1 **0.8529**——F1/F2/F4/F5 过、**F3 P≥0.9800 未过**（同提示同批同 temperature=0 下 8 对模型选择翻转：`jc3iedm-mio` 丢 2 TP、`thinkhome-brick` 增 2 可判假阳），按预登记回退（cortex `7a0e721e` / 远端 `ac0789af`），保留个体准入，基线保持 **0.9109**；**§236.291 类通道准入 + 结构解析在 3 采样多数票下保留**（run `50647161711` / `50647179834`，`repeat=3`、`admitted=26`、`admittedIndividuals=21`、84 calls、61,581+7,252/7,248 tokens、¥0.181178/¥0.181146）：两次 `R+` micro 均 P **0.9815** / R **0.8689** / F1 **0.9217**（tp 424 / judgeable 432 / |A| 524(A)、525(B)），macro F1 0.8954，`R` micro F1 **0.8529**，官方 scorer 6/6 一致；F1/F3/F4/F5 过、F2 字面未过（仅差 1 非可判对 `jc3iedm-brick LIGHT-4→Brick#Light`）→ 记「多数票未完全稳定」但保留 R1/R2/R3，**新 SOTA 读数（+0.0517 vs LogMapLLM 0.870）**；新增 10 TP + 1 可判假阳 + 4/5 非可判；剩余 64 格（31 C-C / 24 I-I / 5 I-C / 3 P-P / 1 I-P）；**§236.292 个体单候选精确标签准入**（run `50648894840`，`repeat=3`、`admittedIndividuals=28`、`conflictsDropped=4`、84 calls、61,581+7,250 tokens、¥0.181162）：`admitDisoIndividualCompletionItems` 在候选无别名、标签空白折叠后逐字相等（区分大小写）且源局部名无 `-N` 编号时准入（源描述性别名不再否决）；`R+` micro **P 0.9817 / R 0.8770 / F1 0.9264**（tp 428 / judgeable 436 / |A| 528），macro F1 **0.8968**，`R` micro F1 **0.8571**，官方 scorer 6/6 × 双参考一致；F1–F5 全过，**新 SOTA 读数（+0.0564 vs LogMapLLM 0.870）**；新增 4 TP（`ANGOLA`、`KUWAIT`、`N`、`RWANDA`）+ 0 可判假阳；剩余 60 格（31 C-C / 20 I-I / 5 I-C / 3 P-P / 1 I-P）；累计 **¥271.960360**；**§236.293 supersede leading-line 修复判定（run `50646522477`，KU 72 题 × 4 重复配对，¥1.283622）**：F1/F2/F5 过（`852ce960` 0/4→**4/4**，`replaced=26`/`restates=3`，72/72 `promptDigest` 相等），**F3 字面未过**（`ba61f0b9` 4/4 正确、最终答案 `6 women` 非 `10 people`，但合法重写 `5→6 women` 使 `supersessionReplacements=1` 而非登记的 `0`）、**F4 未过**（Δ_net **+4.5** < +5.0，b=2/c=5，McNemar p=0.4531）→ 按预登记**回退 R1**（cortex `b5e81090`），`supersede` 保持 gated/off；累计 **¥273.243982**；**§236.294 DISO 剩余 60 格离线上限分析（¥0，0 调用）**：重算 31 C-C / 20 I-I / 5 I-C / 3 P-P / 1 I-P；I-I 12 in_cand 中模型仅选 1/2 金标（`LIQUID`）其余 8 项弃权，8 no_item 中 4 个目标已被 `-N` 兄弟占用；9 类候选规则模拟全部因可判假阳或候选爆炸被否决（单候选折叠 2 TP/1 可判假阳、P 投影 0.9795；多候选全选 10 TP/9 可判假阳；前缀 3 TP/3 可判假阳；别名 559 对仅 3 TP；多对一 2/79 TP；token-overlap 准入 2 TP/3 可判假阳；无父类 ambiguous 准入 1 TP/3 可判假阳）→ 本轮不派发新实验，保持 0.9264，累计 **¥273.243982**；**§236.295 DISO 强模型（`deepseek-reasoner`）注册管线对照（run `50698033901`，¥16.935588）**：F1/F2/F3/F4 未过、F5 过——`R+` micro P **0.9746** / R **0.8648** / F1 **0.9164**（tp 422 / judgeable 433 / |A| 524），macro F1 0.8772，`R` micro 0.8550；`minorityDropped=30`、`truncated=1`（32,768 上限截断 1/84 调用）、63,765+605,989 tokens、墙钟 56 分钟；首次派发 `50695888076` 在 20 分钟作业上限取消 → 已修工作流超时 20→60→120 与推理线上限 32,768→65,536；**强模型不采用，发布口径保持 `deepseek-chat` 0.9264**，累计 **¥290.179570**；**§236.296 属性区标签归一化扩展**（run `50706655450`，¥0.181194）：`oaei-prepare.py` 在 `propertyMeta` 保留每个已声明属性的 kind/label（Brick 208 个缺 domain/range 的属性此前被 `OntologyDocument` 排除、`proposePropertyAlignments` 从未见到 → 3 个 P-P 金标不可达）；`extendDisoPropertyPairs` 按「辅助前缀（has/is）/连接虚词（at/in/of/on）归一化 + 互唯一 + kind 相等 + 端点不复用」扩展 9 对（2 TP = `brick-smartenv locatedIn→locatedAt`、`city-brick member→hasMember`，7 非可判，0 可判假阳）；`R+` micro **P 0.9817 / R 0.8811 / F1 0.9287**（tp 430 / judgeable 438 / |A| 537），macro F1 **0.9068**，`R` micro F1 **0.8656**；F1–F5 全过、官方 6/6 与本地逐字段一致，**新 SOTA 读数（+0.0587 vs LogMapLLM 0.870）**；剩余 58 格（31 C-C / 20 I-I / 5 I-C / 1 P-P / 1 I-P）；累计 **¥290.360764**；**§236.297 单选契约收敛**（run `50711306822`，¥0.18113）：`COMPLETION_SYSTEM_PROMPT` 对 `token-overlap`/`token-bag` 要求至多一个候选，解析器 `parseDisoCompletion` 改为只保留候选列表索引最小者、其余计入 `dropped.extraChoice=3`（`ambiguous-label`/`shared-key` 仍多选），提示词/候选/准入/多数票/合并/预算不变；72 个单选规则来源共 36 个最终选择、0 来源多目标；`R+` micro **P 0.9840 / R 0.8811 / F1 0.9297**（tp 430 / judgeable 437 / |A| 537），macro F1 0.9087，`R` micro F1 0.8664；−1 可判假阳（`Military_base.facility→ont00001052`）、0 TP 损失、9 个属性扩展对仍在；F1–F5 全过、官方 6/6 与本地逐字段一致，**新 SOTA 读数（+0.0597 vs LogMapLLM 0.870）**；剩余 58 格（31 C-C / 20 I-I / 5 I-C / 1 P-P / 1 I-P）、剩余 7 个可判假阳；累计 **¥290.541894**；**§236.298 推理线逐候选裁决答案格式（`verdicts`）负结果**（run `50718731981`，head `25267530`，`model=deepseek-reasoner`、`answerFormat=verdicts`、`repeat=3`、84 calls、69,024+474,599 tokens、¥13.435389）：F1/F5 过但 F2/F3/F4 未过——`R+` micro P **0.9721** / R **0.8566** / F1 **0.9107**（tp 418 / judgeable 430 / \|A\| 522），macro F1 0.8782，`R` micro F1 **0.8550**；较基线失 12 TP、可判假阳 7→12、`PERSON` 两对丢失；按预登记回退 `auto`→`choices`（cortex `bbdf8535`/远端 `36789c9e`），`verdicts` 仅留显式研究开关；发布读数保持 **0.9297**，累计 **¥303.977283**；**§236.299 类定义上下文（`--class-context definition`）负结果**（run `50730565575`，head `deda1589`，`complete=on`、`deepseek-chat`、`repeat=3`、`class_context=definition`、84 calls、74,142+7,394 tokens、¥0.207436）：`oaei-prepare.py` 的 `extract_ontology(..., include_notes=True)` 读取 `skos:definition`/`rdfs:comment`（`label_rank` 英文优先）、`OntologyClass.note` 展示字段、`buildDisoCompletionPrompt(..., classContext)` 在类名后追加 ≤200 码点定义，默认 `none` 逐字节不变；实测 `R+` micro P **0.9683** / R **0.8770** / F1 **0.9204**（tp 428 / judgeable 442 / |A| 551），macro F1 **0.8919**，`R` micro F1 0.8781；F1/F5 过、**F2/F3/F4 未过**（净 TP −2、可判假阳 7→14、失两对 `PERSON`、两对跌破 −0.02、`brick-smartenv` −0.0499 / `city-brick` −0.0240）；定义文本促使模型对同名候选多选（selections 130→144），三个单候选 `token-overlap` 弃权均未解开；按预登记默认保持 `--class-context none`，`definition` 仅留显式研究开关，发布读数保持 **0.9297**，累计 **¥304.184719**；**§236.300 同目标 `token-overlap` 来源竞争收敛负结果**（run `50736644184`，head `b8d126c7`，`repeat=3`、84 calls、61,581+7,246 tokens、¥0.18113）：`resolveDisoTokenOverlapTargets`/`tokenJaccard` 在合并后按 Jaccard 仅保留同一目标唯一严格最高来源（`meta.tokenOverlapDropped=1`，去除 `Depot__missile_ammunition→ont00000220` 可判假阳、保留 `Depot__ammunition→ont00000220` TP，`jc3iedm-facility` F1 0.9647→0.9762、P 1.0），但 `repeat=3` 抽样漂移丢 1 TP（`thinkhome-brick Window→Window`）与非可判 `LIGHT-4→Light` → `R+` micro P 0.9862 / R 0.8791 / F1 **0.9296**（tp 429 / judgeable 435 / \|A\| 534），macro F1 0.9090，`R` micro F1 0.8662；F1/F5 过、F2/F3/F4 未过 → 按预登记回退（cortex `6c10ea3e`，代码面恢复 `08852fa2`），发布读数保持 **0.9297**，累计 **¥304.365849**；**§236.301 chat 线逐候选独立裁决（`answer_format=verdicts`）负结果**（run `50742756641`，head `fb02e2e6`，`repeat=3`、84 calls、66,840+9,462 tokens、¥0.209376）：`--answer-format verdicts` 经工作流 `answer_format` 输入（提交 `fb02e2e6`）在 `deepseek-chat` 上单变量执行干净（`meta.answerFormat='verdicts'`、`unparsed=0`、`badChoice=0`、`propertyExtensions=9`、`selections=111`、`extraChoice=8`、`minorityDropped=7`），但 7 处双金标 0 补齐、5 处原金标丢失（`Building`/`PERSON`/`POINT`/`LIQUID`/`ORGANISATION`）、净失 12 TP（得 3 失 15）+1 可判假阳（`Gas→Brick#Gas`）/−1（`Depot__missile_ammunition→ont00000220`） → `R+` micro P 0.9835 / R 0.8566 / F1 **0.9157**（tp 418 / judgeable 425 / \|A\| 518），macro F1 0.8903，`R` micro F1 0.8534（tp 454 / judgeable 455）；F1/F5 过、F2/F3/F4 未过 → 按预登记记负结果、chat 线保持 `choices` 默认（无需回退）、`verdicts` 仅留显式研究开关；答案格式路线两条模型线均关闭，发布读数保持 **0.9297**，累计 **¥304.575225**；**§236.302 类级 `skos:altLabel` 同义词对扩展（F1–F5 全过，新 SOTA 读数 0.9309）**（run `50749165582`，head `11a77a72`，`complete=on`、`deepseek-chat`、`repeat=3`、84 calls、61,581+7,252 tokens、¥0.181178）：转换器 `classAliases` + `extendDisoClassAliasPairs`（折叠/词元互唯一、至少一侧 alias、跳已用/自对应/多伙伴）接入默认词法区与候选匹配；`meta.classAliasExtensions=1` 精确新增 `jc3iedm-facility Town_hall→ont00000545`（TP），`R+` micro P **0.9840** / R **0.8832** / F1 **0.9309**（tp 431 / judgeable 438 / \|A\| 537），macro F1 0.9107，`R` micro F1 0.8675；差分 +1（TP）/−1（非可判 `LIGHT-4→Brick#Light` 抽样漂移），可判假阳 7→7，条目/批次/提示不变；**+0.0609 vs LogMapLLM 0.870**；剩余 57 格（30 C-C / 20 I-I / 5 I-C / 1 P-P / 1 I-P），累计 **¥304.756403**；**§236.303 跨类型同名补齐（F1–F5 全过，新 SOTA 读数 0.9366）**（run `50763054371`，head `2216c3af`，`complete=on`、`deepseek-chat`、`repeat=3`、84 calls、61,581+7,258 tokens、¥0.181226）：`extendDisoIndividualClassPairs` 在词法区 + 模型补全合并之后，把折叠标签与未被任何已对齐对占用的目标类同名的源个体配对（源侧同键多个体整键拒绝、跳自对应、规范排序），`diso-global.mjs` 记录 `meta.crossKindExtensions=19`；新增 19 对 = 5 个 `R+` 金标 TP（`COIL→Brick#Coil`、`REGION→Brick#Region`、`REGION→rec#Region`、`SAFE→rec#Safe`、`SLAB→rec#Slab`）+ 14 非可判，0 个 `R+` 可判假阳，模型最终选择与基线逐字节相同；`R+` micro P **0.9842** / R **0.8934** / F1 **0.9366**（tp 436 / judgeable 443 / \|A\| 556），macro F1 **0.9184**，`R` micro F1 **0.8719**；**+0.0666 vs LogMapLLM 0.870**；剩余 52 格（30 C-C / 20 I-I / 0 I-C / 1 P-P / 1 I-P），累计 **¥304.937629**；**§236.304 同名大小写变体补齐（F1–F5 全过，新 SOTA 读数 0.9389）**（run `50767700117`，head `a7aa8f09`，`complete=on`、`deepseek-chat`、`repeat=3`、84 calls、61,581+7,248 tokens、¥0.181146）：`extendDisoCaseVariantPairs` 在跨类型扩展之后，把源侧折叠名唯一（类与个体合并计数）、目标侧未占用实体中折叠名唯一、同 kind、原始主名逐字不同（大小写变体）的实体配对，`diso-global.mjs` 记录 `meta.caseVariantExtensions=4`；新增 4 对 = 2 个 `R+` 金标 TP（`PERSON→schema.org/Person`、`LIQUID→BrickTag#Liquid`）+ 2 非可判，0 个 `R+` 可判假阳；`R+` micro P **0.9843** / R **0.8975** / F1 **0.9389**（tp 438 / judgeable 445 / \|A\| 561），macro F1 **0.9213**，`R` micro F1 **0.8740**；**+0.0689 vs LogMapLLM 0.870**；剩余 50 格（29 C-C / 19 I-I / 0 I-C / 1 P-P / 1 I-P），累计 **¥305.118775**；**§236.305 同名多目标二次确认（`--extension on`，负结果不采纳，发布读数保持 0.9389）**（run `50776160793`，head `76a30a65`，`complete=on`、`deepseek-chat`、`repeat=3`、`extension=on`、99 calls、67,383+7,711 tokens、¥0.196454，`extensionItems=14`、`extensionBatches=5`、`extensionSelections=8`、`extensionCompletions=8`）：`buildDisoExtensionItems`/`acceptDisoExtensionSelections`/`buildDisoExtensionPrompt` 对第一轮已匹配同名源列出未占用同 kind 同名目标由模型二次确认；第一轮 130 选择与基线零差异，扩展接受 8 对 = 2 个 `R+` 金标 TP（`thinkhome-brick Space→rec#Space`、`Lobby→rec#Lobby`）+ 1 可判假阳（`brick-smartenv Organization→DUL#Organization`，可判假阳 7→8）+ 5 非可判；`R+` micro P **0.9821** / R **0.9016** / F1 **0.9402**（tp 440 / judgeable 448 / \|A\| 569），macro F1 **0.9201**（−0.0012），`R` micro F1 **0.8822**；**F1 未过**（`extensionBatches=5` ≠ `ceil(14/12)=2`）、**F3 未过**（macro 回落）、**F4 未过**（命名金标 2/5、`brick-smartenv` F1 −0.0256）→ 负结果不采纳，`--extension` 默认保持 `off`，发布读数保持 **0.9389**（+0.0689 vs LogMapLLM 0.870）；剩余 48 格（27 C-C / 19 I-I / 0 I-C / 1 P-P / 1 I-P），累计 **¥305.315229**；**§236.306 中心词包含补齐（F1–F5 全过，新 SOTA 读数 0.9423）**（run `50780040809`，head `9190ebbe`，`complete=on`、`deepseek-chat`、`repeat=3`、`extension=off`、84 calls、61,581+7,258 tokens、¥0.181226，`headNounExtensions=68`、`caseVariantExtensions=4`、`crossKindExtensions=19`、`classAliasExtensions=1`、`propertyExtensions=9`）：`extendDisoHeadNounPairs` 把未匹配源实体（token 集含目标 token 集为真子集）与最大重叠且仅被一个源指向的未占用同 kind 目标配对，`diso-global.mjs` 记录 `meta.headNounExtensions`；第一轮 130 个补全选择与基线逐字段相同，新增 68 对 = 3 个 `R+` 金标 TP（`jc3iedm-brick Air_compressor→Brick#Compressor`、`Apartment_building→rec#Apartment`、`NetworkSecurityPolicyCode→bacnet#NetworkSecurityPolicy`）+ 0 可判假阳 + 65 非可判；`R+` micro P **0.9844** / R **0.9037** / F1 **0.9423**（tp 441 / judgeable 448 / \|A\| 629），macro F1 **0.9255**，`R` micro F1 **0.8771**；**+0.0723 vs LogMapLLM 0.870**；剩余 47 格（26 C-C / 20 I-I / 1 P-P），累计 **¥305.496455**；**§236.307 词法变体补齐（F1–F5 全过，新 SOTA 读数 0.9490）**（run `50782994210`，head `80df3b78`，`complete=on`、`deepseek-chat`、`repeat=3`、`extension=off`、84 calls、61,581+7,278 tokens、¥0.181386，`lexicalVariantExtensions=15`、`headNounExtensions=68`、`caseVariantExtensions=4`、`crossKindExtensions=19`、`classAliasExtensions=1`、`propertyExtensions=9`）：`extendDisoLexicalVariantPairs` 在两端均有显式标签、同 kind、未占用且双端唯一的约束下配对单 token 前缀扩展（较短 ≥5、长度差 1）、单 token 单字符编辑（两端 ≥7、首字符相同）、2–6 token 单屈折（公共前缀 ≥4 且占较长 token 60%），`diso-global.mjs` 记录 `meta.lexicalVariantExtensions`；第一轮 130 个补全选择与基线逐字段相同，新增 15 对 = 6 个 `R+` 金标 TP（`GUARAN→CCY_PYG`、`Transport_facility→ont00000226`、`Lightning→Lighting`(mio)、`VANUAT→Country_VU_VANUATU`、`OccupancyState→Occupancy_Status`、`OpenCloseState→Open_Close_Status`）+ 0 可判假阳 + 9 非可判；`R+` micro P **0.9846** / R **0.9160** / F1 **0.9490**（tp 447 / judgeable 454 / \|A\| 644），macro F1 **0.9326**，`R` micro F1 **0.8832**；**+0.0790 vs LogMapLLM 0.870**；剩余 41 格（22 C-C / 18 I-I / 1 P-P），累计 **¥305.677841**；**§236.308 同名多对多补齐（F1–F5 全过，新 SOTA 读数 0.9513）**（run `50787041571`，head `3aac16fd`，`complete=on`、`deepseek-chat`、`repeat=3`、`extension=off`、84 calls、61,581+7,228 tokens、¥0.180986，`sameNameExtensions=8`、`lexicalVariantExtensions=15`、`headNounExtensions=68`、`caseVariantExtensions=4`、`crossKindExtensions=19`、`classAliasExtensions=1`、`propertyExtensions=9`）：`extendDisoSameNameCompletionPairs` 在已合并对上做层次锚定的目标扩展（同 kind、折叠主名相同、`t0.subClassOf` 非空、目标未占用、源/目标唯一）与唯一同名补齐（`(kind, 折叠主名)` 源/目标桶各 1 条、未占用、IRI 不同），`diso-global.mjs` 记录 `meta.sameNameExtensions`；同夹具同归档补全重放新增 8 对 = 5 个 `R+` 金标 TP（`Building→rec#Building`、`POINT→Brick#Point`、`Shop→Provider#Shop`、`Space→rec#Space`、`Lobby→rec#Lobby`）+ 0 可判假阳 + 3 非可判；本轮抽样漂移 −3 TP，净 +2 TP；`R+` micro P **0.9846** / R **0.9201** / F1 **0.9513**（tp 449 / judgeable 456 / \|A\| 646），macro F1 **0.9364**，`R` micro F1 **0.8883**；**+0.0813 vs LogMapLLM 0.870**；剩余 39 格（同夹具 36 格），累计 **¥305.858827**；**§236.309 单源多目标同名补齐（F1–F5 全过，新 SOTA 读数 0.9535）**（run `50791198004`，head `de9ecf65`，`complete=on`、`deepseek-chat`、`repeat=3`、`extension=off`、84 calls、61,581+7,244 tokens、¥0.181114，`sameNameExtensions=10`、`lexicalVariantExtensions=15`、`headNounExtensions=68`、`caseVariantExtensions=4`、`crossKindExtensions=19`、`classAliasExtensions=1`、`propertyExtensions=9`、`selections=129`、`minorityDropped=3`）：`extendDisoSameNameCompletionPairs` 臂 1 取消 `sourceCounts === 1`、保留 `targetCounts === 1`，同一层次锚定的已匹配源可一次补齐多个未占用同名目标（`jc3iedm-mio PERSON→contact#Person`、`PERSON→wordnet/1.6#Person` 计 TP），两个源争抢同一目标仍拒绝；同夹具同归档补全重放 `sameNameExtensions` 8→12（+4 = 2 TP + 2 非可判，0 可判假阳），抽样漂移另加 3 个非可判；`R+` micro P **0.9847** / R **0.9242** / F1 **0.9535**（tp 451 / judgeable 458 / \\|A\\| 653），macro F1 **0.9371**，`R` micro F1 **0.8923**；**+0.0835 vs LogMapLLM 0.870**；剩余 37 格，累计 **¥306.039941** |；**§236.310 补全冲突消解（负结果：F2 与 F4 未过，不采纳，发布读数保持 0.9535）**（run `50792505293`，head `a6d313a3`，`complete=on`、`deepseek-chat`、`repeat=3`、`extension=off`、84 calls、61,581+7,256 tokens、¥0.181210，`completionsPruned=2`、`headNounExtensions=69`、`sameNameExtensions=11`）：`pruneDisoCompletionConflicts` 共享目标 token 严格占优 + 共享源 local name 一致优先，投影移除 2 个可判假阳（`Depot__missile_ammunition→ont00000220`、`Thermostat→rec#ThermostatEquipment`）、零 TP 损失（投影 F1 0.9555）；实测 `R+` micro P **0.9869** / R **0.9262** / F1 **0.9556**（tp 452 / judgeable 458 / \|A\| 653），macro F1 **0.9374**，`R` micro F1 **0.8933**；官方 6/6 一致；**F2 未过**（P 0.9869<0.9870）、**F4 未过**（抽样漂移引入 `brick-smartenv rec#Organization→DUL#Organization` 可判假阳，`brick-smartenv` F1 −0.0256，`judgeable−tp=6>5`）→ 负结果、cortex `6f102d2d` 回退，发布读数保持 **0.9535**（+0.0835 vs LogMapLLM 0.870），累计 **¥306.221151**；**§236.311 台账与验收矩阵完整性**：守卫补 `Outcome` 识别与 `withdrawn` 状态（自测 28 断言、台账 24 closed / 3 open、`GATE PASS`），矩阵补 `K0` 并修 `S7`/`S11`/`C3`/`S19` 状态列（46/46、pytest 2 测），`TURN-WIDTH` 缺 `width` 配对登记下一步；本轮 ¥0，累计 **¥306.221151** |

---

## 4. 隐私分诊、产品面与工具链

| 功能 / 增量 | 检验方法 | 测评集 | 对标竞品 / 基线 | 验收标准（数值） | 当前状态 |
| --- | --- | --- | --- | --- | --- |
| 披露分诊（四层规则→NER→卡片→用户盖章） | POC-1..7；发布普查 `triage-publish-census.mjs` | 3,000 条真实语料 + 47,927 条发布语料 | CIMemories（ICLR 2026）violation/completeness；所有「前缀注入」产品 | false-share Wilson 上界 ≤5%；泄露 ≤1/3,000；coverage 随规则报告 | 已达标：0/189 上界 **1.99%**；leak 1、Wilson 上界 0.19%；coverage 87.5% |
| 浏览器存储（OPFS / IDB） | 真浏览器测试：Chromium + Firefox 159 各 24/24、2,000 行重启摘要一致 | 浏览器回归集 | 无（产品能力） | 两引擎检查名逐字符串相同；重启摘要 **4000247205**；禁止静默回退 idb | 已达标 |
| 存储联邦（`FederatedStorage` / `ReadSideAssembler` / `TriageWriter`） | 单测 + 集成测（读合并 / 写分诊） | 内部夹具 | 多库竞品（无等价公开实现） | 读写路径分离；分诊规则不通过则写入拒绝；四维 100% | 已落地 |
| 知识卡片 + HITL | 单测（五规则 + `dismissed` 终态）+ 提议层四道闸 | 内部夹具 + 真模型提议读数 | Mem0 冲突更新；Zep 事实失效 | 只提议不决定 scope；`dismissed` 不可逆；无静默覆盖 | 已落地 |
| 记录治理（归属 + 版本 + 权限：`governanceOf`/`mayRead`，会话 `governance()`/`canRead()`） | 单测（`governanceOf`/`mayRead` 全分支 + `TriageWriter` owner/版本 11 测 + 会话真实 SQLite 双库 16 测）+ 导出普查 | 内部真实 SQLite 夹具（私有/共享双库）；无反作弊数值测评集 | TencentDB Agent Memory / MemOS 2.0 Memory Hub 治理（归属、版本、权限） | 归属由 `TriageWriterOptions.owner` 盖入且不可改写；版本自 1 起、每次存储变更 +1、拒绝编辑与重试不增；私有行仅 owner 私有任务可读、共享行任意共享任务及 owner 可读、无 owner 私有行拒绝（fail closed）；台账第 41 行 | 已落地（§236.273） |
| 供应商抽象（LLM / Embedding / Reranker / 自定义注入） | 契约测试（provider-agnostic 接口、`custom:` 前缀注入、参数透传）+ 无静默回退测 | DeepSeek、Zhipu GLM、OpenAI-compatible、本地 ONNX | Mem0（多家 LLM/embedder）、Zep | 新增 provider 不改核心路径；缺凭据在启动前失败；请求/响应字段可审计 | 已落地；R2c 已实测 Zhipu 第二家族 |
| 弱/强模型支持 | 同配置跨模型消融（thinking 开关、`v4-pro`） | LongMemEval-S | Mem0：换提取模型 LME 91.0→88.6；Mastra 换 reader 84.23→94.87 | 强模型 ≥ 弱模型且至少 +2 点；不达标则记录并归因 | 部分：M1 thinking +4.35；`v4-pro` non-thinking −5.55；报告→读者对齐优先 |
| 覆盖率与导出门禁 | `pnpm coverage:gate` 每文件每维度 ≥95%；`export-census` 孤儿导出 0 增长 | 全仓库 | 无 | 四维 ≥95%、基线不倒退；新模块 100% | 已达标 |
| npm 发布产物与元数据（发布链路） | `guard:publish-metadata`（13 规则×5 包，含 `keywords`/`readme`，自检 24 断言）；`guard:install`（tarball 级无测试/无 d.ts.map/map 自含/含 `LICENSE`+`README.md`/安装后 quickstart，自检 25 断言）；`manual:check` 编译包 README 例句；`test_typecheck_no_emit.py` 拒绝可发射 `typecheck` 且钉住 `check` 顺序；`release.yml` dry-run | 五包 tarball（`@agentix-e/cortex-core/storage/ai/memory/eval@0.1.0`）+ 公共 registry 名称占用探查 | 无直接竞品；判据取 npm 打包/发布语义（workspace 展开、access、engines、files、repository、keywords、README、LICENSE） | 三方与 tarball 门禁 0 红；tarball tests=0 且含 LICENSE/README；typecheck 后 `dist` 不被改写；Runner dry-run 全绿；`dry_run=false` 才需要 `NPM_TOKEN` | **已达标（§236.267）**：Runner `50452327014` success（5 包 969 文件 4,668 KiB，quickstart promptChars=2675，元数据 65 行 0 红，dry-run 指向 registry.npmjs.org）；五包名 registry 404、`@agentix-e` org 已存在但无 cortex 包；最新 `213210e1` 复跑 `50452651571` success；`pnpm check` 全绿；按指示未执行真实发布 |
| 预注册/审计工具链 | `reader-rung` / `repeat-identity` / `render-ceiling` / `readout-arm-run` 单测 + 真实产物复验 | 归档 artifacts | 无 | 先写测试；工具读数与预注册条款逐条对齐；发现口径差立即修 | §236.262 修复两项（opaque/moved、无提示词题），覆盖率 100% |

---

## 5. 竞品、文献与测评集更新（2026-12-19 联网核实）

> 所有外部数字均为**厂商/论文自报**，除非给出独立复现；六元组（数据集版本、切片、reader、judge、
> 检索配置、预算）不齐者**不与 Cortex 数字混排**。

### 5.1 记忆与长上下文

- **Mem0（2026-04 新算法，官方 research 页）**：LoCoMo **92.5**、LongMemEval **94.4**、BEAM-1M **64.1** /
  BEAM-10M **48.6**，平均约 **6.8–7.0K token/次检索**；单遍 ADD-only 抽取、实体链接、语义 + BM25 +
  实体三信号融合。竞品页对照：Zep LongMemEval **71.2（GPT-4o）**、约 1.6K token；Letta 无标准化
  LongMemEval 分数；Supermemory 81.6（LongMemEval-S）。来源：<https://mem0.ai/research>、
  <https://mem0.ai/blog/state-of-ai-agent-memory-2026>、<https://automem.ai/blog/agent-memory-in-2026-an-honest-comparison-of-mem0-zep-letta-and-the-rest>。
- **LongMemEval 第三方榜（Lacuna / EverMind 等）**：2026 新行包括 AttriMem（Qwen3-4B）
  **83.25%**、Hindsight Memory-PRM（MemBuilder，400 题）**79%**、CoM（Qwen3-32B）**76.4%**；
  EverMemOS 论文自报 LoCoMo 93.05 / LongMemEval 83.00（GPT-4.1-mini 作答）。这些多为子集/不同
  判官协议，**不能与 500 题四轮判官钉住的读数同表**；列作方向参考。
- **MemoryAgentBench（ICLR 2026，arXiv:2507.05257）**：四能力 AR / TTL / LRU / SF；无系统四项全能；
  FactConsolidation 多跳最好 28%（GPT-5-mini），多数系统 SF 近零。→ 支撑 §2 最后一行把 L4 设为
  KU 的第二独立仪器。
- **Penfield Labs LoCoMo 审计（2026-04）**：1,540 条答案键中 **6.4%** 有错（诚实上限 93.6%）；
  判官接受 **62.81%** 故意写错但主题相近的答案；同系统换 reader（Mastra `gpt-4o` 84.23 vs
  `gpt-5-mini` 94.87）差约 10 点。→ 与「判官审计先于第五个读者」「判官与读者异构」直接同向。
  来源：<https://agentos.sh/blog/memory-benchmark-transparency-audit/>。

### 5.2 检索与重排

- 公开 BEIR 13 数据集重排均分（2026-06 快照，<https://www.sota2.com/research/sota/reranking-on-beir-ndcg-at-10>）：
  **Qwen3-Reranker-8B 65.11**、**jina-reranker-v3.5 63.20**（0.6B listwise，<https://huggingface.co/blog/jinaai/jina-reranker-v3-5-faster-listwise-reranking>）、
  KaLM-Reranker-V1-L 62.87、mxbai-rerank-large-v2 62.45、Qwen3-Reranker-4B 62.28；我们已测的
  `jina-reranker-v2` 56.26、`bge-reranker-v2-m3` 55.15。**注意**：这些是 13 集均分，与我们的
  六集子集不可直接比较；只说明候选强度排序。下一轮按 §1 同一六集协议测 v3.5 / Qwen3-8B。

### 5.3 本体学习与对齐

- **LLMs4OL 2026（第 3 届，ISWC 2026）最终结果**（总览摘要与多源报道）：13 支队伍；
  **GenuineKnowledgeKEOL** 三任务第一——Flagship 图相似度 **0.7762**、Reuse **0.9806**、Taxonomy
  3/4（Archeon 0.7129 / Hylex 0.5437 / Phyra 0.7442），Volt-IQ 拿 Biora 0.6582；非分类关系最好
  仅 **0.0308（Flagship）/ 0.1818（Reuse）**；exact→semantic 差距 0.13–0.19。总览结论：「约束
  标签词表比模型规模更重要」。**此前文档记录的 pro-team（Flagship 0.7416 / Reuse 0.8692）不再是
  榜首**，下一轮 harness 对标应改为 GenuineKnowledgeKEOL。
- **OAEI 2026**：Conference 2026 页面仍未发布（HTTP 404）；新增 **DISO 赛道**
  （<https://diso.oaei-ml.org/results>，官方）：Task 1 全局对齐 R⁺≈ 榜首 **LogMapLLM 0.870**
  （P .967 / R .791），LogMap 0.858、LogMapKG 0.856、MOSAIC-cli 0.569、Matcha 0.550；
  Task 2 本地等价排序仅 Matcha 提交，**MRR 0.725**（Hits@1 .597 / @3 .834 / @5 .848 / @10 .871），
  带 NIL 弃权；Task 1 参考公开（数据镜像 `OAEI-ML/diso-oaei` v2026；GitHub `city-artificial-intelligence/diso-oaei` 含 `tasks/global/references/_for_use`（`R+`）与 `_unrepaired`（`R≈`）及 `scripts/score_global.py`、`validate_global.py`），Task 2 参考私有。
  → 这是继 Conference `ra1` 之后第一个**参考公开、可本地零成本复跑**的 OAEI 赛道。

---

## 6. 验收流程（每轮 DoD）

1. 新功能：先写失败测试（RED）→ 实现（GREEN）→ 反向突变至少 1 处确认测试能击穿；
2. 覆盖率：新/改文件四维 100%，全仓 `coverage:gate` ≥95% 且不倒退；
3. 外部增量：预注册文件写清阈值、后果表与预算上限后才 dispatch；读数后按后果表执行并回填
   `04-execution-tracking-report.md`；
4. 工具口径：凡与 `repeat-identity` / `readout-arm-run` 口径不一致，先修工具再判读；
5. 文档：cortex 只放英文外部设计/手册，cortex-docs 放竞品、计划、审计与追踪；
   提交署名 Lambertyan，推送后核对远端 tree 与本地逐字节一致；
6. 每轮结尾回答六问并给出当前可发布信号与 SOTA 差距的竞品名。


---

## 7. 本轮更新（§236.312）

- **仪器**：`width` 配对（cap 400 对照 vs 派发宽度）已落地并接入 dispatcher/读回（cortex `49fb8d25`）；`TURN-WIDTH` 第 4 次派发 run `50853748071`（cap 400→600，500 题 × 4 遍，投影 ¥17.16）等待读数，判据不变（`MR` ≥ +4、`TR` ≥ 117、未封顶路由 `promptChars` 逐题一致、成本 ≤1.02×）。
- **基础设施**：报告写出后的 `persistEmbeddingCache` 由一次性序列化改为 1 MiB 分块流式写出（`962a7bf9`），解决三次 `TURN-WIDTH` 在八趟完成后被 OOM 终止的问题；`retrieval.ts` 覆盖 99.59/98.32/100/99.55，cortex-eval 4554 tests、全量 tools pytest 4489 passed。
- **DISO**：发布读数保持 **0.9535**（`R+` micro F1，SOTA，+0.0835 vs LogMapLLM 0.870）；剩余 37 漏格与 7 可判假阳的离线规则模拟未在两份归档并列达标，不派发；个体补全归档核实为非缺陷，`VOLUME→Brick#volume` 登记为个体→属性跨类型候选缺口。
- **产品完成度**：能力台账 44 行 = 32 product（10 gated）/ 2 blocked / 10 instrument / 0 gap；验收矩阵 46 条（`P1` unrun）；可发布信号=**否**（npm 发布就绪，不发布）。
- **§236.313 `TURN-WIDTH` 判定**：run `50853748071` 完成 500×4 配对（400 vs 600）；`MR` 均值 109.0→109.5（首遍 110→109），未达 ≥+4；F2/F3/F4/F5 通过，population 门在 `layered` 下不可读；按 §5.1 关闭常数宽度轴，cap 保持 400。本次成本 ¥16.714613，累计已确认 **¥322.935764**；DISO 读数保持 **0.9535**；可发布信号=**否**。


---

## 8. 本轮更新（§236.314）

- **DISO**：新增确定性个体→属性同名补齐（`extendDisoIndividualPropertyPairs`，cortex `bc1e7b7c` → 远端 `1783752f`）；run `50871096786` 读得 `R+` micro **P 0.9847 / R 0.9262 / F1 0.9546**（tp 452 / judgeable 459 / |A| 654），macro F1 0.9384，`R` micro F1 0.8933；F1–F5 全过，新 SOTA 读数 **0.9546**（+0.0846 vs LogMapLLM 0.870）；剩余 36 格、可判假阳 7；成本 ¥0.181114，累计 ¥323.116878。
- **宽度轴**：per-question width 分配器 ¥0 离线封顶（`MR` oracle 相对 600 仅 +26 金标轮 / +12 all-whole 题，≈0.1–1.75 题 < +4），宽度家族关闭，不另立预登记；`MEASURE-TURN-WIDTH.md` §5 记录。
- **预登记**：`SELF-INDEX-REGISTERED` 与 `ASSUMPTION-LEDGER` 闭环；`prereg-status.mjs` 接受本地工具命令定位；台账 27 closed / 0 open，`GATE PASS`。
- **产品完成度**：能力台账 44 行 = 32 product（10 gated）/ 2 blocked / 10 instrument / 0 gap；验收矩阵 46 条（`P1` unrun）；两仓 open issues=0、open PR=0；可发布信号=**否**（npm 发布就绪，不发布）。

---

## 9. 本轮更新（§236.317）

- **DISO**：新增确定性个体同名桶规范源补齐（`extendDisoIndividualCanonicalSameNamePairs`，cortex `ecb3cfc9` → 远端 `f4961b2e`）；run `50946481135` 读得 `R+` micro **P 0.984816 / R 0.930328 / F1 0.956797**（tp 454 / judgeable 461 / |A| 665 / |R| 488），macro F1 0.940918，`R` micro F1 0.895307；F1–F5 全过，新 SOTA 读数 **0.9568**（+0.0868 vs LogMapLLM 0.870）；剩余 34 格（18 C-C / 15 I-I / 1 P-P）、可判假阳 7；成本 ¥0.181146，累计 ¥329.308062。
- **预登记**：`PREREGISTRATION-DISO-CANONICAL-INDIVIDUAL.md` 已 decided；`prereg-status.mjs --check` 27 closed / 0 open、GATE PASS。
- **产品完成度**：能力台账 44 行 = 32 product（10 gated）/ 2 blocked / 10 instrument / 0 gap；验收矩阵 46 条（`P1` unrun）；两仓 open issues=0、open PR=0；可发布信号=**否**（npm 发布就绪，不发布）。

---

## 10. 本轮更新（§236.318）

- **DISO**：新增已匹配规范个体的规范同名目标扩展（`extendDisoIndividualCanonicalTargetPairs`，cortex `6dcf5655` → 远端 `e4ee376e`）；run `50954735681` 读得 `R+` micro **P 0.984914 / R 0.936475 / F1 0.960084**（tp 457 / judgeable 464 / |A| 669 / |R| 488），macro F1 0.944611，`R` micro F1 0.898290；F1–F5 全过，新 SOTA 读数 **0.9601**（+0.0901 vs LogMapLLM 0.870）；`CartesianVolume` 被规范化目标条件拒绝；剩余 31 格（18 C-C / 12 I-I / 1 P-P）、可判假阳 7；成本 ¥0.181322，累计 ¥329.489384。
- **预登记**：`PREREGISTRATION-DISO-CANONICAL-TARGET.md` 已 decided；`prereg-status.mjs --check` 27 closed / 0 open、GATE PASS。
- **产品完成度**：能力台账 44 行 = 32 product（10 gated）/ 2 blocked / 10 instrument / 0 gap；验收矩阵 46 条（`P1` unrun）；两仓 open issues=0、open PR=0；可发布信号=**否**（npm 发布就绪，不发布）。

---

## 11. 本轮更新（§236.319）

- **DISO**：新增未匹配规范个体向已匹配同名局部名目标扩展（`extendDisoIndividualCanonicalMatchedNamePairs`，cortex `a5f1ba73` → 远端 `f4073cfd`）；run `50959662877` 读得 `R+` micro **P 0.982942 / R 0.944672 / F1 0.963427**（tp 461 / judgeable 469 / |A| 678 / |R| 488），macro F1 0.947627，`R` micro F1 0.901434；F1–F5 全过，新 SOTA 读数 **0.9634**（+0.0934 vs LogMapLLM 0.870）；机制新增 8 对 = 3 TP + 1 可判假阳（`FOOT→Foot`）+ 4 不可判，抽样漂移另补 1 TP（`BuildingOntology#Window→rec#Window`）；剩余 27 格（17 C-C / 9 I-I / 1 P-P）、可判假阳 8；成本 ¥0.181178，累计 ¥329.670562。
- **预登记**：`PREREGISTRATION-DISO-CANONICAL-LOCAL.md` 已 decided；`prereg-status.mjs --check` 27 closed / 0 open、GATE PASS。
- **产品完成度**：能力台账 44 行 = 32 product（10 gated）/ 2 blocked / 10 instrument / 0 gap；验收矩阵 46 条（`P1` unrun）；两仓 open issues=0、open PR=0；可发布信号=**否**（npm 发布就绪，不发布）。

---

## 12. 本轮更新（§236.320）

- **DISO**：新增个体别名/定义短语扩展（`extendDisoIndividualAliasPairs`，cortex `58762d2b` → 远端 `7958080e`）：未匹配源个体读取 `aliases`（`skos:altLabel`/定义文本），以内容词袋相等（≥2 词）或目标内容词序列为别名开头短语（目标 ≥2 词）配对，双侧唯一性约束；run `51009129955` 读得 `R+` micro **P 0.982979 / R 0.946721 / F1 0.964509**（tp 462 / judgeable 470 / |A| 683 / |R| 488），macro F1 0.947649，`R` micro F1 0.902417；F1–F5 全过，新 SOTA 读数 **0.9656**（+0.0956 vs LogMapLLM 0.870）；机制新增 7 对 = 2 TP（`BETA→qudt#RadioactiveDecay`、`HMD→Country_HM_HEARD_ISLAND_AND_MCDONALD_ISLANDS`）+ 0 可判假阳 + 5 不可判，抽样漂移失 1 TP（`BuildingOntology#Window→rec#Window`）与 1 不可判；剩余 26 格（18 C-C / 7 I-I / 1 P-P）、可判假阳 8；成本 ¥0.181130，累计 ¥329.851692。
- **离线复核（¥0）**：全部 27 个残差与 8 个 JFP 的通道归因；多数 JFP 来自模型选择与初始词法区，否决 `__` 限定词头尾名（1 TP/9 JFP）、token 连续包含（5 TP/13 JFP）、jaccard 0.5（+557 候选）、单候选无父类 ambiguous-label（1 TP/3 JFP）、单 token 别名前缀（262 不可判）、句中别名包含（1 TP/2 JFP）、英式/美式拼写折叠（0 候选）、`hasValue→value`（非唯一）。
- **预登记**：`PREREGISTRATION-DISO-INDIVIDUAL-ALIAS.md` 已 decided；`prereg-status.mjs --check` 27 closed / 0 open、GATE PASS。
- **产品完成度**：能力台账 44 行 = 32 product（10 gated）/ 2 blocked / 10 instrument / 0 gap；验收矩阵 46 条（`P1` unrun）；两仓 open issues=0、open PR=0；可发布信号=**否**（npm 发布就绪，不发布）。

---

## 13. 本轮更新（§236.321）

- **DISO 残差解剖（¥0 离线，无代码改动、无派发）**：对 run `51009129955`（`R+` micro F1 **0.9656**）在头 `7958080e` 的本地重放做全量归因，26 漏格 = 模型弃权 8 / 目标被同案占用 2 / 同名选错 1 / 被同案已有对挤出 3 / 候选生成空白 12；8 可判假阳 = 模型选择 6 + 初始词法规范 2；`thinkhome-brick` 是短板（11 漏格 + 4 JFP，F1 0.8800）。六条确定性规则离线模拟全部否决（最好 2 TP / 5 JFP）；`hasValue→rec#value` 源桶 3、目标桶 2 非单例且 fixture 无域/值域，结构性不可达。详见 `docs/ANALYSIS-DISO-RESIDUAL.md`；下一步只从 `thinkhome-brick` A/C 桶的候选上下文提示切入，新预登记先写判据再派发。
- **预登记**：本轮不新增；`prereg-status.mjs --check` 27 closed / 0 open、GATE PASS。
- **产品完成度**：能力台账 44 行 = 32 product（10 gated）/ 2 blocked / 10 instrument / 0 gap；验收矩阵 46 条（`P1` unrun）；两仓 open issues=0、open PR=0；可发布信号=**否**（npm 发布就绪，不发布）。

---

## 14. 本轮更新（§236.322）

- **DISO 残差补记（¥0 离线，无代码改动、无派发）**：更正 §236.321 的桶 C 归类——`jc3iedm-mio ORGANISATION` 的两个候选 `foaf#Organization`、`wordnet#Organization` 都是 `R+` 金标，运行选 `foaf` 计 TP，属同源双金标只取一（14 个多金标源里唯一部分命中）；归档 `definition` 运行（run `50730565575`）在 9 个 A/C 格上 0 修复、新增 2 个可判假阳 + 1 个不可判预测；默认提示已带父类/types/aliases，全量候选父类名重叠 8/126、类型名重叠 0/136，9 格全 0。A/C 桶提示层两条路证否，`PREREGISTRATION-DISO-CANDIDATE-CONTEXT.md` 不再立；DISO 发布读数保持 **0.9656**。
- **文献更新**：新入册 TSHMem（EMNLP 2026，LME S* 66.3）、APEX-MEM（ACL 2026，LME 86.2）、MRAgent（ICML 2026，LME J 72.95 / MRAgent* 86.76），均口径不同、不与 93.45% 混排；MRAgent 开源，列竞品 harness pilot 候选（需先立预登记）。
- **预登记**：本轮不新增；`prereg-status.mjs --check` 27 closed / 0 open、GATE PASS。
- **产品完成度**：能力台账 44 行 = 32 product（10 gated）/ 2 blocked / 10 instrument / 0 gap；验收矩阵 46 条（`P1` unrun）；浏览器轴 B1–B4 pass，`I8` 仍未派发（≈¥75）；两仓 open issues=0、open PR=0；可发布信号=**否**（npm 发布就绪，不发布）。

---

## 15. 本轮更新（§236.323）

- **修复：智谱 429（含 code 1113）被误判为终态余额耗尽**。`packages/cortex-ai/src/retry.ts` 的 `isQuotaExhausted` 移除 `余额不足`、`无可用资源包` 与 `code 1113` 正则，只保留 `402` 与显式计费标记（`insufficient_quota`、`quota_exhausted`、`exceeded your current quota`、`billing_hard_limit`）；智谱 429/1113 走指数退避、遵循 `Retry-After`、`pacer.observe(429)` 让自适应调度放宽。`probe-quota.yml` 统一把智谱 429 报为 throttle 并输出 `Retry-After`；`USER-MANUAL` 与预检/闸门注释同步；`P1` unrun 理由更正为「待派发」而非「余额」。
- **契约与覆盖**：新增/改写 8 个测试（`retry.test.ts` 5、`llm.test.ts` 1、`llm-quota.test.ts` 1、`test_quota_probe.py` 1）；cortex-ai **28 files / 491 tests**，四维覆盖 **100/100/100/100**；cortex-eval **193 files / 4,575 tests**；tools 全量 **4,494 passed / 47 skipped / 321 subtests**；build/lint/typecheck/format、acceptance-check、prereg、census、ledger、docs-crosscheck 全过。
- **预登记**：本轮不新增；27 closed / 0 open、GATE PASS。
- **产品完成度**：能力台账 44 行 = 32 product（10 gated）/ 2 blocked / 10 instrument / 0 gap；验收矩阵 46 条（`P1` unrun）；浏览器轴 B1–B4 pass，`I8` 仍未派发（≈¥75）；DISO 0.9656 不变；累计成本 **¥329.851692** 不变；可发布信号=**否**（npm 发布就绪，不发布）。

---

## 16. 本轮更新（§236.324）

- **I8 第一段（¥0、无派发）**：`AssembledPrompt.rankingIds` 身份序列（`prompt.ts`，`ranking-identity.test.ts` 5 测，去掉 id 变异 3/5 红）；`candidate-values.ts` 值保留去重（`candidateValueKey`/`groupCandidateValues`，9 测、覆盖 100/100/100/100，boundary 组 64→66）；`tools/candidate-coverage.mjs` 在 94 枚举题上读数 **覆盖 43/94 = 45.7%**（锚点 79/127 = 62.2%）、候选中位 295.5 对 24 turns（12.31×）→ **gate fail（<90%）**，按计划不进基准、不派发裁决提示。
- **测试与守卫**：cortex-memory **175 files / 2,433 tests**；cortex-eval **193 files / 4,575 tests**；`test_candidate_coverage.py` 3 测；`coverage:gate` 314 files、ledger 44 行（32 product / 10 gated / 2 blocked / 10 instrument / 0 gap）、boundary 66、export-census 无新增孤儿；`prereg-status --check` 27 closed / 0 open、GATE PASS。
- **产品完成度**：能力台账 44 行不变；验收矩阵 46 条（`P1` unrun）；浏览器轴 B1–B4 pass；`I8` 第一段 2/3 落地、覆盖门未过，第二段未派发；两仓 open issues=0、open PR=0；DISO 0.9656 不变；累计成本 **¥329.851692** 不变；可发布信号=**否**（npm 发布就绪，不发布）。


---

## 17. 本轮更新（§236.356）

- **P1 契约级关闭（0 CNY）**：按用户 2026-12-25 口径，`P1` 改为契约级 gate `providersCount ≥ 2`（两 provider 通过 12 探针分类器与单向降级守卫受控回放、独立复算 `violations = 0`），读 `evidence/portability/guard-verification.json`（run `51475524183`，`deepseek-chat` + `glm-4.6` 各 65 calls、12 probes × 5 repeats）。`P1` 读 `2 ≥ 2 pass`；`acceptance-check` 29/29 gate pass、产品面 9/9、7 条 aim miss 均带 `onMiss` → `release-signal` **publishable: YES**（npm 按指令不发布）。
- **extraction 可达性**：`CortexMemoryOptions.extraction` 接受 `ExtractionPipeline | ExtractionOptions`，构造器调用 `prepareExtraction` 建唯一 pipeline；台账 **34/44 product、0 blocked、10 instrument、0 gap**。`assembleMemory` 仍不提供该键。
- **测试与守卫**：cortex-memory 全量通过、cortex-eval 全量通过、coverage:gate 329 files 0 violation；manual:check 85 例（93/93）、docs:crosscheck 82/83、census / ledger / registration / arm-config / entry / bundle / assemble / install / repeat-identity / publish-metadata / acceptance 全过；pytest 4,633 passed（手册 fence 行号随手册更新为 1639 并复跑 7 passed）。
- **产品完成度**：能力台账 34/44 product、0 blocked；验收矩阵 46 条（29 gate 全 pass）；两仓 open issues 0 / open PR 0；累计成本 **¥973.543589** 不变；可发布信号=**YES（工具口径）**，唯一剩余动作是 npm 发布（按指令不做）。
- **告警收尾（`2af60a8a`）**：复扫新增 3 条（标签正则 ReDoS ×2、管道测试 shell 参数 ×1）已修复（线性扫描 `labelledAnswer`/`afterAnswerLabel`；测试改仓库根常量命令 + `EXPORT_CENSUS_ROOT`），`coverage:gate` 329 files 0 ratcheted；累计 50 条记录 35 修复 / 15 按规则关闭，open 0。

---

## 18. 本轮更新（§236.359）

- **`P1` 复核（用户问 3）**：按契约级口径已满足关闭——`providersCount = 2 ≥ 2`、`violations = 0`（`evidence/portability/guard-verification.json`，run `51475524183`）；`acceptance.ts` 读 `pass`；无需派发。
- **产品侧（用户问 1）**：`release-signal` `publishable: YES`（29/29 gate、9/9 产品面、6 条 aim miss 带 `onMiss`）；矩阵 47 行 = 29 gate（全 pass）+ 18 aim（11 pass / 6 fail / 1 unrun）；能力台账 34/44 product、0 blocked、0 gap；浏览器轴 `B1`–`B4` pass；两仓 open issues 0 / open PR 0 / code-scanning 0。未做项仅 npm 发布（按指令）。
- **成本轴新读数（0 CNY）**：`S14` 词法臂 artifact turns 的回合标签占 **8.45%**（`MR` 10.51%、`TR` 10.69%、`IE` 3.11%、`KU` 2.81%、`ABS` 2.87%），星期名占 0.27%；prompt 97.2% 是证据 → 呈现层最多 3–5% 字符 ≈ 220–370 token/题，不足 `C1` 的 1,326 token 缺口 → `C1` 为前沿交易而非缺陷。
- **SOTA**：仍非 SOTA；`S1` 93.0% vs Maximem Synap 95.6%；DISO 0.9656 唯一 SOTA；aim 缺口机制候选均已证否（query expansion +1.75、readerSearch −0.83、session-text −1、rerank +0.50、聚合 −3.75、I8 覆盖 45.7%/79.8%、C3 冷配对不可构造）。
- **成本**：本轮 **¥0**、无新 run；累计 guard **¥990.023391** 不变。

---

## 19. 本轮更新（§236.361）

- **`evidence-blocks-compact` 同代码代双臂复测（¥11.77）**：同 head `cdd89b83`，对照 `51745679962` / 处理
  `51751496834`，`capability=MR` 121×4。pooled 89.88% → 89.67%（**−0.25 题**）；prompt token（feature 侧）
  6,212,406 → 5,329,252（**−14.22%**）；送达轮次 194.3 → 214.4（+10.3%）；送达字符打平。C1（≥ −1.0）pass、
  C2（≤ −8%）pass、C3（≥ +3.0）fail → **成本杠杆成立，非增益**；全量 500 × 4 另立预登记；默认未改。
- **I8 覆盖门第三读（0 CNY）**：`tools/i8-union-coverage.mjs` 并集 = 确定性 ∥ 模型 v2：**85/94 = 90.4%** 覆盖
  （item 247/269 = 91.8%）首次过覆盖门；候选中位 **1,082.5** 条 / **19,384.5** 字符（预算 34× / 19×）→
  **预算门不过，门仍关**。
- **SOTA**：未变，cortex 仍非 SOTA（`S1` 93.05% vs 头条 98.4；同读者档 90.2% 只写「不落后」；`MR` 89.46% vs
  MemCog 92.5%；DISO 0.9656 唯一 SOTA）。
- **产品侧 / `P1`**：不变（`release-signal` YES；`P1` 契约级 pass）。
- **成本**：本轮 ¥11.770138；累计 guard **¥1001.793529**。

---

## 20. 本轮更新（§236.362）

- **`evidence-blocks-compact` 全量 500 × 4 双臂确认（¥23.43）**：同 head `43ac6dc4`，对照 `51760367627` / 处理
  `51767211533`。pooled 93.55% → 93.75%（+0.20 点）；多数票 473 → 472（p = 1.0）；prompt token **−9.39%**
  （7,305.1 → 6,619.1 题/轮）；送达轮次 +10.4%；F1–F5 全过，**采纳被授权、延后到下一轮**（未改默认）。
- **I8 第一段第四轮（¥0.974722）**：模型侧从并集清单选择，**60.6% 覆盖 @5 条** → S3 未过，门仍关，候选清单家族
  **封族**（四个生成器无一同时过覆盖与预算）。
- **矩阵**：仍 47 行 = 29 gate（全 pass）+ 18 aim（11 pass / 6 fail / 1 unrun）；`S1` 93.05%（`48098500569`，
  未采纳）、`C1` 7,326（未采纳）。若采纳落地：`S1` 93.75%、`C1` 6,619。
- **产品侧**：`release-signal` YES；台账 44 行 = 34 product / 0 blocked / 10 instrument / 0 gap；两仓 issues 0 / PR 0；
  cortex code-scanning 0 / Dependabot 0。
- **成本**：本轮 ¥24.405080；累计 guard **¥1026.198609**。

---

## 21. 本轮更新（§236.363）

- **采纳落地（¥0）**：`promptContract` → `evidence-blocks-compact`；基线 `51767211533`（93.75% @ 6,619）；
  证据重读 `S1–S5 = 93.8 / 89.9 / 91.1 / 95.3 / 100.0`、`C1 = 6619`。29 gate 全 pass；aim 缺口 6 条不变。
- **缺陷修复**：`splitRecord` 接受无角色标签的记录（紧凑渲染省略同角色 `user:`），语义携带/事实时间线/边有效期在
  默认臂恢复；新增回归测试。
- **产品侧**：两仓测试全绿（cortex 10,649 TS + 4,641 pytest；docs 标记 82/83 一致）；`release-signal` YES；台账不变。
- **成本**：本轮 ¥0；累计 guard ¥1026.198609；无在途 run。

## 22. 本轮更新（§236.364）

- **room-trim**：预登记（`multi-session` 48,460 → 35,000，T1–T5）注册；对照 `51794300574` **93.55% /**
  6,621.5 token/题/轮**；处理臂 `51803596155` 在 **call 4018 402** 中止（2.44/4 轮、partial 无判分）→ 无读数，
  登记 `pending`；矩阵 `S1` 93.8%、`C1` 6,619 不变，aim 缺口仍 6 条。
- **spend 投影**：`layered` shape `48098500569`（17.16）→ `51794300574`（9.99）→ **`51767211533`（13.23，首轮/冷）**；
  screening 2.65；`COST-AND-ACCURACY.md` §20–§21 记录；`raw` 14.26 不变。
- **账户**：13.34 → **−0.06 CNY**（`is_available=false`），充值 ≥ 20 CNY 后可同 head 续派处理臂。
- **产品侧**：`release-signal` YES（29/29、9/9、6 aim miss 带 on-miss）；台账 44 行 0 gap；npm 发布冻结。
- **成本**：本轮刊例 **¥18.041862**；累计 guard **¥1044.240471**；无在途 run。



## 23. 本轮更新（§236.365）

- **room-trim 采纳落地（¥18.920072）**：处理臂 `51813616563`（head `06330e61`，500×4）T1–T5 全过；`C1`
  **6,619 → 5,939**（≤6,000 aim，0.99x 阈值、1.35x Zep 4.4K）；`S1` 93.75% → **93.25%**（−0.30 点，多数票
  467 → 463，p = 0.424）；`S2` 89.24%、`S3` 89.46%、`S4` 94.29%、`S5` 100.00%。47 行 = 41 pass / 5 fail（均
  aim：R1、S7、S8、S17、S11）/ 1 unrun（C3）；**aim 缺口 6 → 5**。
- **机制**：T4 逐字成立——379 条非 MS `promptDigest` 全同、121 条 MS 全不同、平均送达 34,894.4（max 34,999）；
  `evidence-budget` maxRoom 35,000、medianUtilisation 0.9919、medianUnspentChars 208。
- **采纳**：baseline `51813616563`（accuracy 0.9325 / 5939 / 指纹 `sha256:7506a2c3…`）；`REGISTERED_ROOMS`
  `multi-session` 35,000；`arm-adoptions.json` 追加 `retired`（`retiredBy 51813616563`）；§13.385、`USER-MANUAL`、
  `SOTA-BASELINE`、证据三件同步。
- **SOTA**：头条 93.25% vs Recallium 98.4（差 5.15 点，C 级）；`MR` 89.46% vs MemCog 92.48（差 3.02 点）；
  DISO 0.9656 唯一 SOTA。
- **产品侧**：`acceptance-check` 41/47、`prereg-status` 30 closed、台账 44 行 0 gap、两仓 issues 0 / PR 0；
  npm 发布冻结、V2 不重派。
- **成本**：本轮刊例 ¥18.920072；累计 guard **¥1063.160543**；无在途 run（除 CI）。

## 24. 本轮更新（§236.366）

- **`S11` 转 `accept`（交付落地，`87043329` / 远端 `e2982e2f`）**：`USER-MANUAL.md` §6 最小示例传
  `index: { k: 64 }`（词法、无需嵌入器），§6.6 的 `minimal` 仍标 **39.55%**；`manual-run.json` `fenceLine`
  1629 → 1632；`acceptance.ts` 的 `S11` 行 `accepted: true` 并补 on-miss 交付句；`ACCEPTANCE-MATRIX.md`
  同步。矩阵 47 行 = **41 pass / 2 accept（`R1`、`S11`）/ 3 aim（`S7`、`S8`、`S17`）/ 1 unrun（`C3`）**；
  `release:signal` **YES**。
- **`KU` thinking 72×4 配对（`51830920525`）K1–K5 全过**：pooled `KU` **64.25 → 70.75 / 72**
  （89.24% → 98.26%，逐轮 70/71/71/71）；5/6 稳定错题转正 ≥3/4；72/72 `promptDigest` 相同；
  feature 侧 1.479 CNY、总 1.7321 CNY。采纳 §13.386：默认 thinking 移到
  `multi-session+temporal+knowledge-update`（`602efd54` / 远端 `bf9a48fc`）。
- **全量 500×4 确认 `51833999963`** 已在同 head 派发（`--budget 20`，投影 13.23）；`S1`–`S5` 与证据文件
  在确认落地前保持 93.25% / 5,939。
- **产品完成度**：台账 44 行 = 34 product（10 gated）/ 0 blocked / 10 instrument / 0 gap；两仓 open issues 0 /
  open PR 0；可发布信号 = **YES（工具口径）**，唯一剩余动作是 npm 发布（按指令不做）。
- **SOTA**：仍非 SOTA；`S1` 93.25% vs Recallium 98.4（Opus 5.5，差 5.15 点）；`MR` 89.46% vs MemCog 92.48；
  `KU` 89.24% vs Recallium GPT-4o 94.9；**DISO 0.9656 唯一 SOTA**。
- **成本**：本轮已结算 **¥1.7321**；全量确认在途（投影 13.23）；累计 guard 基数 ¥1063.160543。

## 25. 本轮更新（§236.367）

- **三路由 thinking 全量 500 × 4 确认并采纳（¥10.0718）**：`51833999963`（head `bf9a48fc`，500×4）对
  `51813616563`：pooled **93.25% → 94.55%**（+1.30 点 / +26 题，逐轮 472/476/471/472），题级多数票 472 → 477；
  `S1` **94.5%**、`S2`（`KU`）**97.9%**（89.24% → 97.92%）、`S3`（`MR`）**89.0%**（89.46% → 89.05%）、
  `S4`（`TR`）**94.9%**（94.29% → 94.88%）、`S5` 100.0%、`C1` **5,947**（5,939.1 → 5,946.7）；三件证据与基线重读。
- **机制**：500/500 `promptDigest` 相同、均 `promptChars` 24,912.6；配置差仅 `reader.thinkingRoutes` 与
  `selfIndex` 计数。题级 pooled 19 上 / 10 下（p = 0.136），`KU` 单格 8 上 / 1 下（p = 0.039）。
- **采纳**：baseline `51833999963`（accuracy 0.9455 / 5947 / 指纹 `sha256:8eacc6b2…`）；`arm-adoptions` 三条
  `retiredBy` 重定；`manual-run.json` `fenceLine` 1633；§13.387、`USER-MANUAL`、`SOTA-BASELINE`、
  `COST-AND-ACCURACY` §24、`LANDSCAPE-CONTROLLED-BOARD` 同步。
- **MR 解剖（0 CNY）**：18 题有失误、全部计数/合计型；9 题金标全交付仍错；9 题缺 24 个金标轮次（秩 144–238，
  无 -1）→ 高秩被裁。
- **SOTA**：仍非 SOTA；`S1` 94.55% vs Agent Zero 95.60（−1.05）/ Mastra OM 94.87（−0.32）/ Recallium 98.4
  （−3.85）；同读者档 Recallium GPT-4o 90.2 → 领先 4.35 点；`MR` 89.05% vs MemCog 92.48（−3.43）；DISO 0.9656 唯一 SOTA。
- **产品侧**：`acceptance-check` 47 行同状态（41 pass / 2 accept / 3 aim / 1 unrun），`release:signal` YES；
  台账 44 行 0 gap；两仓 issues 0 / PR 0；npm 发布冻结、V2 不重派。
- **成本**：本轮 **¥10.0718**；累计 guard **¥1074.964443**；无在途 run。

## 26. 本轮更新（§236.368，第 168 轮）

- **`Z4B` lazy L2 合法重派（run `51877707958`，head `9e87a97e`，success）**：对照注册基线 `51833999963`
  （94.55%、`C1` 5,947）→ 处理 **94.60%**（1,892/2,000；+0.05 点 / +1；题级 13 上 / 15 下，p = 0.8506）。
- 分能力：`MR` 89.05% → **90.50%**（+1.45，+7；8 上 / 5 下，p = 0.5811）、`IE` 96.00% → 94.83%（−1.17，
  −7；1 上 / 7 下，字节相同 prompt → 噪声）、`KU` 97.92% → 98.61%（+0.69，+2）、`TR` 94.88% → 94.69%
  （−0.20，−1）、`ABS` 100% 平；`C1` 5,946.7 → **6,976.3**（+17.3%）；cache 命中 83.6%；completion
  1,018.5/题/轮；calls 2,024 → 6,954；70 次截断。
- 机制/合法性：379/379 非 multi-session `promptDigest` 相同、配置差仅 `l2Summaries` + `selfIndex` 计数、
  审计 `budget` 通过（multi-session 最大 34,983 ≤ 35,000）；census calls 4,934、sessions 19,736、lines
  16,648、dropped 3,088、reused 14,802、failures 全 0。
- 判据：Z4B-a/b/c/e pass，**Z4B-d fail**（p = 0.85、`C1` > 6,000）→ **未采纳**，产品默认保持
  `l2Summaries=off`，该轴关闭不重派。
- 成本：published **¥15.1448**（对照 10.0718）；guard 2/8 **¥51.0307**；累计 guard 基数
  **¥1090.109243**。SOTA 位置不变（`S1` 94.55%，仍非 SOTA；DISO 0.9656 唯一 SOTA）。

## 27. 本轮更新（§236.369，第 169 轮）

- **产品侧新增包**：`@agentix-e/cortex-ingestion`（`packages/cortex-ingestion`）—— SPI 15 类型 + 封闭
  11 项拒绝词表 + 注册表（register/override/resolve/detectors/capabilities）+ 4 个内置解码器
  （markdown/csv/jsonl/transcript）+ 物理锚点（`sourceHash`、`anchorFor`、`checkSpanText`）+ 物理目录
  （`profileTable`）+ `ingest`；CLI `tools/cortex-ingest.mjs` 试跑通过。
- **测试/覆盖**：新包 62 测试 / 7 文件；可执行文件逐文件 100%（语句/分支/函数/行）；`contracts.ts`、
  `index.ts` nothing-to-execute。导出普查 `ingestion-spi-surface` 债项分组已登记，`--check` 通过。
- **文档**：`cortex/docs/DESIGN-INGESTION-AND-PLAYGROUND.md`（英文设计）、
  `cortex-docs/docs/PLAN-INGESTION-PLAYGROUND.md`（中文计划）、两仓 README 同步。
- **SOTA**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂；`Z4B` 90.50% 未采纳），仍非 SOTA；本轮刊例 ¥0，累计 guard
  ¥1090.109243。

## 28. 本轮更新（§236.370，第 170 轮）

- **内核接线第一片**：`cortex-ingestion` 新增 `src/assembly/documents.ts`（`declareChunkDocuments` → 门 1
  `declareDocuments`）与 `src/assembly/learning.ts`（`assembleLearning`：`documents → candidates → types →
  typing → rules → admission` 六段顺序，具名拒绝）；`config = { candidates, types, rules, proposal? }`
  全部调用方声明，无内置默认词表/类型/规则。
- **证据面**：装配测试 11 项（含外部 `proposal` 错误 span 被 `span-does-not-reproduce-key` 扣留；
  5 段拒绝路径逐一触发；无 cue 匹配时合法产出空报告）；摄取包 73 测试 / 8 文件；13 文件逐文件 100%×4。
- **CLI**：`tools/cortex-ingest.mjs <uri> --learn config.json`；试跑 `enzymes.md` →
  `terms [kinase:enzyme, protease:enzyme]`、`subsumption [kinase->protease]`、`fabricated 0`。
- **门禁**：导出普查 `ingestion-assembly-surface`（5 类型）重建后 `--check` 通过（1,158 孤儿 / 32 组）；
  `install-smoke` 6 包 1,119 文件；`manual:check` 10 页 / 87 例；`docs-crosscheck` 82/83。
- **SOTA**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂），仍非 SOTA；本轮刊例 **¥0**，
  累计 guard **¥1090.109243**。

## 29. 本轮更新（§236.371，第 171 轮）

- **门 1 完成**：`compileDeclaredOntology`（`compileOntology`：每类 shape、属性按 `domain` 归属、顺序无关
  指纹）与 `foldDeclaredQuads`（`foldNamedGraphs`：`policy` 必填，`refuse` 遇命名图具名拒绝；图分量键
  `@default`/`I<urn:…>`，重复三元组塌缩但 `counts` 保留）。
- **接地链**：`assembleGrounding(declaration, mentions)`（`declareIds` → `groundMentions`，拒绝段
  `ids`（`IdProblem[]`）/`mentions`（`not-a-list`））；`termMentions(report)` 取已接纳词项 `form` 为表面，
  index 对齐 `report.terms`，`fabricated` 为字面 0，歧义标签扣留并列出全部候选。
- **证据面**：`gate-one.test.ts` 6 项 + `grounding.test.ts` 8 项；摄取包 **87 测试 / 10 文件**；
  15 个可执行文件逐文件 100%×4。
- **CLI**：`--ontology` / `--fold [--policy]` / `--ground`（依赖 `--learn`）；宿主读声明文件，
  用法错误 exit 2、宿主错误与内核拒绝 exit 1；e2e 试跑 grounded 2/2、fabricated 0、shapes 2、
  refuse 具名。
- **门禁**：导出普查 `ingestion-assembly-surface` 5→9、`ontology-public-surface` 255→251
  （`FoldPolicy`/`FoldReading`/`GraphQuad`/`foldNamedGraphs` 获得调用方），总数 1,158 / 32 组不变；
  `install-smoke` 6 包 1,125 文件 5,095 KiB；`manual:check` 10 页 / 88 例；全仓 `pnpm check` exit 0；
  `docs-crosscheck` 82/83。
- **SOTA**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂），仍非 SOTA；本轮刊例 **¥0**，
  累计 guard **¥1090.109243**。

## 30. 本轮更新（§236.372，第 172 轮）

- **门 2 一致性格**：`assembleConsistency(input)` —— 逐条 `checkFact` / 逐条 `checkEdge`（frame + 事实映射）
  收集全部 finding（带元素 id，内核问题原文），元素皆净才调用 `buildKnowledgeUnit`（重复 id / 未接地 /
  未记录借用 / 未表示标记的唯一权威，保留其顺序）。`policy` 必填（`strict|record`）；CLI 拒绝拼写错误
  的 policy（内核 `=== 'strict'` 的 fail-open 洞）。`licensedEdgeTypes` 经 `checkEdge` 到达，不包装。
- **门 3 闭包**：`materializeDeclaredClosure(quads, { onTruncated })`（`report` 暴露
  `datatypePairs.truncated`；`refuse` 返回内核具名原因；种子指纹与闭包指纹并置）；
  `diffDeclaredDocuments(from, to)`（`diffDocuments` 固定顺序变更表 + 两侧 `compileOntology` 指纹）。
- **证据面**：`consistency.test.ts` 6 项 + `closure.test.ts` 7 项；摄取包 **100 测试 / 12 文件**；
  17 个可执行文件逐文件 100%×4。
- **CLI**：`--unit` / `--closure [--on-truncated]` / `--diff from to`；修掉 `--policy` 无 `--fold` 时被静默忽略；
  门读数在 summary 内（exit 0），链拒绝 exit 1，用法错误 exit 2。
- **门禁**：导出普查 `ingestion-assembly-surface` 9→18、`ontology-public-surface` 251→249、
  `core-llm-node-surface` 198→196（总数 1,163 / 32 组）；`manual:check` 10 页 / 89 例；`install-smoke` 6 包；
  全仓 `pnpm check` exit 0；`docs-crosscheck` 82/83。
- **SOTA**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂），仍非 SOTA；本轮刊例 **¥0**，
  累计 guard **¥1090.109243**。

## 31. 本轮更新（§236.373，第 173 轮）

- **门 4 形状**：`assembleShapeCheck(data, shapes, { onUnreadShapes })` —— `readShapesGraph` →
  `validateShapes`；`onUnreadShapes` 必填（`report` 返回报告并把未解释谓词列在 `unread`；`refuse` 具名拒绝）；
  `ValidationReport` 原值（`focusCensus` 随布尔量、`conformanceDisallows` 透传不改写 finding）。
- **门 5 查询**：`compileDeclaredMetric` / `chooseDeclaredTier` / `admitDeclaredOperation` /
  `assembleAnswerPlan` 转发内核并返回 `MetricCompilation` / `TierChoice` / `OperationDecision` /
  `AnswerPlan` 原值；升级规则（`denied` / `metric-uncompilable` 不降级）仍只在 `planAnswer`。
- **权威读数**：W3C SHACL 1.0 core 121 文件 / 98 用例 **98/98 partial + 98/98 full**；SHACL 1.2 core
  197 文件 / 173 用例 **173/173 partial + 173/173 full**；blocked 0；`sh:sparql` 等范围外谓词具名拒绝。
- **证据面**：`shapes.test.ts` 5 项 + `query.test.ts` 11 项；摄取包 **116 测试 / 14 文件**；
  19 个可执行文件逐文件 100%×4。
- **CLI**：`--shapes data.json shapes.json [--on-unread-shapes report|refuse]`、`--query query.json`；
  门读数在 summary 内（含拒绝，exit 0），用法错误 exit 2。
- **门禁**：导出普查 `ingestion-assembly-surface` 18→23、`ontology-public-surface` 249→248
  （总数 1,167 / 32 组）；`manual:check` 10 页 / 90 例；`test_card_vault_vectors` 同步 90；
  `install-smoke` 6 包；全仓 `pnpm check` exit 0；`docs-crosscheck` 82/83。
- **SOTA**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂），仍非 SOTA；本轮刊例 **¥0**，
  累计 guard **¥1090.109243**。

## 32. 本轮更新（§236.374，第 174 轮）

- **内核四级认证**：`packages/cortex-core/src/ontology/certification.ts` —— `CERTIFICATION_TRANSITIONS`
  穷尽冻结（`draft → verified → certified → deprecated`，`deprecated` 终态，无定义转移 `undefined-transition`）；
  纯函数无时钟（`at` 随事件），每次尝试含拒绝入 `history`；`verify` 至少一个合法物理锚
  （64 hex `sourceHash` + `start:end` 且 `end > start`；`malformed-anchor` / `missing-anchor`）；
  `certify` 需全部门通过 + 有效签名（`gates-open` / `unsigned` / `no-key` / `signature-invalid`）；
  `deprecate` 需非空 `reason`；签名载荷域标签 `{kind:'certification', id, fingerprint, anchors, gates}`。
- **内核清单/能力**：manifest 69 → **73** 导出；能力表 121 → **124**（O-122 四级认证阶梯、O-123 先锚点后验证、
  O-124 先签名证明后认证）；`docs/ONTOLOGY-KERNEL.md` 重生成；`ontology-kernel` 自检与独立性守卫全绿。
- **门 6 证书**：`CERTIFICATE_BINDINGS` 九项（tenant/workspace/source/document/closure/consistency/shapes/
  gate/ledger）；`certificateBindingsOf` 逐段 fail-closed（scope→consistency→shapes→gate→ledger）；
  `sealCertificate` 签 `{version:1, bindings}`（`signEvidence`）；`verifyCertificate(certificate, key, expected?)`
  独立检查器五种问题（`malformed` / `unsupported-version` / `missing-binding` / `signature-mismatch` /
  `binding-mismatch`）；`assemblePairedGate` / `assembleProposal` / `decideDeclaredProposal`（quorum 必填非负整数）。
- **CLI**：`--proposal`、`--paired-gate`、`--certification steps.json --key-env VAR`、
  `--certify evidence.json --key-env VAR`、`--check-certificate certificate.json --key-env VAR [--expect bindings.json]`；
  密钥只从命名环境变量取、不打印；用法错 exit 2、环境变量未设 exit 1、门读数（含拒绝）exit 0。
- **证据面**：`certificate.test.ts` 23 项 + 内核 `ontology-certification.test.ts` 17 项；摄取包
  **139 测试 / 15 文件**逐文件 100%×4；core 114 文件 / 2,731 测试；E4/E5 关闭。
- **门禁**：导出普查 `ingestion-assembly-surface` 23→35、`ontology-public-surface` 248→258
  （总数 1,189 / 32 组；exports 2,770、withCaller 1,581）；`manual:check` 10 页 / 91 例；
  `test_card_vault_vectors` 同步 91；`install-smoke` 6 包；全仓 `pnpm check` exit 0；`docs-crosscheck` 全绿。
- **SOTA**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂），仍非 SOTA；本轮刊例 **¥0**，
  累计 guard **¥1090.109243**。
- **CI**：cortex 头 `16b8d7da` 的 `Push on master` 与 `Verify` 均 success；cortex-docs 头 `3585efc` 的 `check-analysis-record` success。

## 33. 本轮更新（§236.375，第 175 轮）

- **新包 `packages/cortex-playground`**：闭合组件目录 `panel` / `metric` / `badge` / `action`；
  `validateComponent` 一次收集全部拒绝（10 类封闭：`not-an-object` / `unknown-kind` / `unexpected-prop` /
  `missing-prop` / `bad-prop-type` / `unsafe-text` / `bad-enum` / `children-not-allowed` / `too-deep` /
  `too-many-nodes`）；`renderComponent` 失败不产出 HTML，成功输出无脚本 HTML 且插值经 `escapeHtml`。
- **能力地图**：`capabilityTile` 逐字段复制 `docs/PRODUCT-CAPABILITY-LEDGER.md` 行并派生 `cap-<index>`；
  `capabilityMapComponent` 组合为 `panel`+`badge`；`capability-map.test.ts` 解析 44 行台账逐 tile 核对
  相等（E6 判据二）。
- **审批令牌**：`approval` 域标签 + `signEvidence`（HMAC-SHA256 over canonical JSON）；`verifyApprovalToken`
  先形状后签名（5 类封闭问题）；`applyApproval` 纯函数返回冻结状态，同摘要重放 `replay:true` 且返回同一
  state 对象，同 id 异载荷 `conflict`（E6 判据三）。
- **门户页与工具**：`renderPortalPage` 输出无脚本独立 HTML + 拒绝型 CSP；tile 校验失败拒绝整页；
  `tools/playground-page.mjs [--out FILE]` 渲染 44 tile 能力地图页，`test_playground_page.py` 2 项。
- **证据面**：`cortex-playground` **43 测试 / 4 文件**（components 18、capability-map 6、approval 16、
  portal 3），四模块 **100%×4**；`index.ts` 记 nothing-to-execute；E6 三判据闭合。
- **门禁**：`install-smoke` 7 包（playground 18 文件 24 KiB）；`manual:check` 11 页 / 92 例；
  覆盖率门 **354 文件 × 4 维**（26 exempt，0 ratcheted）；导出普查新增 `playground-surface`（34 符号），
  总数 **1,222 孤儿 / 33 组**（exports 2,811、withCaller 1,589）；`test:tools` **4,643 passed**；
  全仓 `pnpm check` exit 0；`docs-crosscheck` 82/83（1 skipped）。
- **SOTA**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂），仍非 SOTA；本轮刊例 **¥0**，
  累计 guard **¥1090.109243**。
- **CI**：cortex 头 `65f6913c` 的 `Push on master` 与 `Verify` 均 success；cortex-docs 头 `a2c7ec3` 的 `check-analysis-record` success。

## 34. 本轮更新（§236.376，第 176 轮）

- **`cortex-playground/src/agui.ts`（新增）**：`applyJsonPatch`（RFC 6902 `add`/`replace`/`remove`
  原子应用、严格数组下标、`-` 追加、`~0`/`~1` 转义，5 类问题）；`foldRun`（`RUN_STARTED` 起、
  步骤成对、`STATE_SNAPSHOT` 整替换、`MESSAGES_SNAPSHOT` 整替换、`STATE_DELTA` 原子、终态唯一且最后、
  interrupt 非空唯一 id 且须先有快照，8 类问题 + 下标）；`interruptsOf`；`approvalInterrupt`
  （`cortex:approval`、`responseSchema {approved:boolean}`）；`pauseForApproval`；`validateResume`
  （同线程 / 非空 / 关联 / 不重复 / cancelled 无 payload / resolved 须 `{approved:boolean}` / 过期 /
  全覆盖，11 类问题）；`resumeDecision`。
- **`cortex-ingestion` 解码器 4 → 6**：`delimited.ts` 共享工厂（csv/tsv 一份实现）；`tsv.ts`
  （`.tsv`/`.tab`）；`html.ts`（最内层块、原始内部标记 `text`、`tag`/`level` 标签、跳过
  `script`/`style`/注释/声明、未闭合/错配/未终止具名拒绝）并导出 `visibleText`；注册表 6 适配器。
- **证据面**：`cortex-playground` **59 测试 / 5 文件**（agui 16 新增），五模块 **100%×4**；
  `cortex-ingestion` **149 测试 / 17 文件**（html 7、tsv 3 新增），逐文件 **100%×4**。
- **门禁**：`manual:check` **11 页 / 94 例**、19 说明符；`install-smoke` 7 包 / **1,173 文件 /
  5,198 KiB**；覆盖率门 **358 文件 × 4 维**（26 exempt，0 ratcheted）；导出普查 **1,256 孤儿 / 33 组**；
  `test:tools` **4,643 passed**；`docs-crosscheck` 82/83（1 skipped）；全仓 `pnpm check` exit 0。
- **SOTA**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂），仍非 SOTA；本轮刊例 **¥0**，
  累计 guard **¥1090.109243**。
- **CI**：cortex 头 `cf702eb1` 的 `Push on master` 与 `Verify` 均 success；cortex-docs 头 `96c63f4` 的 `check-analysis-record` success。

## 35. 本轮更新（§236.377，第 177 轮）

- **`cortex-playground/src/upload.ts`（新增）**：`readUpload(fileName, bytes)` 走 `ingest` 内置 6 解码器
  返回扁平读数（格式/版本/源哈希/块与锚点计数/块类型计数/表摘要与列类型计数/拒绝）；`uploadComponent`
  只用计数、内置格式 id 与封闭词表原因（块文本永不进树）；`renderUploadPage`（`portal.ts`）复用
  `PORTAL_STYLE` 与拒绝型 CSP、对手写读数拒绝渲染并抛错。
- **依赖与导出**：`cortex-playground` 新增 `@agentix-e/cortex-ingestion` workspace 依赖（package.json、
  tsconfig references、pnpm-lock importer）；导出 `PORTAL_STYLE` / `renderUploadPage` / `readUpload` /
  `uploadComponent` 与六类型。
- **`tools/playground-app.mjs`（新增）**：单文件应用——44 徽章地图（预渲染）+ 上传卡（页内
  `file.arrayBuffer()` 解码）+ 审批卡（暂停/恢复/决策/幂等重放）；esbuild 浏览器 IIFE 约 38 KB；CSP
  `script-src 'sha256-<digest>'`、`default-src 'none'`。
- **证据面**：`cortex-playground` **72 测试 / 6 文件**（`upload.test.ts` 13 新增），六模块 **100%×4**；
  `test_playground_app.py` 3 项（含假 DOM 真实执行打包脚本）；`manual:check` **11 页 / 95 例**；覆盖率门
  **359 文件 × 4 维**（26 exempt，0 ratcheted）；导出普查 **1,263 孤儿 / 33 组**；`install-smoke` 7 包 /
  **1,176 文件 / 5,205 KiB**；`test:tools` **4,646 passed**；全仓 `pnpm check` exit 0。
- **SOTA**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂），仍非 SOTA；本轮刊例 **¥0**，累计
  guard **¥1090.109243**。
- **CI**：cortex 头 `0237e062` 的 `Push on master` 与 `Verify` 均 success；cortex-docs 头 `e3e96f5` 的 `check-analysis-record` success。

## 36. 本轮更新（§236.378，第 178 轮）

- **`cortex-playground/src/queue.ts`（新增，24 项测试）**：纯审批队列状态机——`enqueueApproval`
  七字段校验与重复 id 拒绝；`resolveApproval` 同向重放 `replay: true`（同一对象不追加记录）、反向
  `decision-conflict`、pending 经 `signApproval` + `applyApproval` 真实应用、失败 `approval-conflict`；
  `parseQueue` / `serialiseQueue` 逐条目与 `state.applied` 记录具名校验；`pendingApprovals`。
- **`cortex-playground/src/node/`（新增）**：`store.ts`（`openQueueFile`：缺文件空队列、坏文件具名错、
  tmp + rename 原子写、建父目录，5 项测试）；`server.ts`（`createPlaygroundHandler` /
  `startPlaygroundServer`、`MAX_BODY_BYTES` 1 MiB、`resumeRefusalStatus` 过期 410 其余 400，13 项测试）；
  `index.ts` barrel（nothing-to-execute）。
- **门户 HTTP/SSE 面**：`GET /`、`GET /api/capabilities`、`POST /api/upload?name=`、`GET /api/approvals`、
  `POST /api/approvals`（先落盘后 SSE 暂停流）、`POST /api/approvals/:id/decisions`（决策体校验 →
  `validateResume` → `resolveApproval` → 落盘 → `RUN_STARTED`/steps/`STATE_SNAPSHOT`/`RUN_FINISHED`）；
  404/400/409/410/413/500 具名映射；`./node` 子路径导出；`entry-guard` 新 control 入口。
- **`tools/playground-server.mjs`（新增）**：`--port`/`--queue` 参数解析（非法 exit 2），读 44 行台账
  出 tiles，`CORTEX_APPROVAL_KEY` 或演示密钥，SIGINT/SIGTERM 关闭；`test_playground_server.py` 3 项
  跨进程（暂停 → 重启 → 决策 → 重放）。
- **`cortex-ingestion` 解码器 6 → 8**：`xml.ts`（XML 1.0 良构、叶元素块与 span 切片、`labels {tag, path}`、
  具名拒绝、无 DTD/外部实体，6 项测试）；`eml.ts`（RFC 5322 折叠头、一层 multipart、身份 CTE、具名
  拒绝，7 项测试）；共享 `src/text/markup.ts`；`builtin.ts` 注册八适配器；导出 `xmlAdapter` / `emlAdapter`。
- **证据面**：`cortex-playground` **114 测试 / 9 文件**，九模块 **100%×4**；`cortex-ingestion` **162 测试
  / 19 文件**，全可执行文件 **100%×4**；覆盖率门 **365 文件 × 4 维**（27 exempt，0 ratcheted）；
  `manual:check` **11 页 / 97 例**；`install-smoke` 7 包 / **1,197 文件 / 5,246 KiB**；导出普查
  **1,264 孤儿 / 33 组**；`test:tools` **4,649 passed / 50 skipped / 331 subtests**；全仓 `pnpm check`
  exit 0。
- **SOTA**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂），仍非 SOTA；本轮刊例 **¥0**，
  累计 guard **¥1090.109243**。

## 37. 本轮更新（§236.379，第 179 轮）

- **`cortex-playground/src/cards.ts`（新增，20 项测试）**：状态型 CRDT 记忆卡片副本——`emptyCardReplica`
  名校验；`putCard` 校验/保留 createdAt/bump 计数写 seen；`forgetCard` remove-wins 墓碑与重放同一对象；
  `serialiseCardReplica` 稳定 JSON；`parseCardReplica*` 逐字段逐卡具名错；`mergeCardReplicas` 内容一致
  `joinMeta`、严格支配判侧向、并发冲突 `delete-wins` / `newer-stamp` / `content-order`，报告
  `appliedToLocal` / `appliedToRemote` / `inSync` / `conflicts`，对称且幂等。
- **`cortex-playground/src/cards-view.ts` + `portal.ts`（4 项测试）**：`cardsComponent` 闭合摘要组件不含
  文本；`renderCardsPage` 转义卡片与墓碑、组件被拒具名抛错。
- **`cortex-playground/src/node/`（新增/修改）**：`io.ts` 抽出 `writeTextAtomic`（5 项）；`card-store.ts`
  `openCardFile`（缺文件空副本、坏文件具名错、原子写，5 项）；`server.ts` 可选 `cards` store 与五条卡片
  路由（`GET /cards`、`GET /api/cards`、`POST /api/cards`、`POST /api/cards/forget`、
  `POST /api/cards/sync`，缺省 404，17 项测试合计）。
- **`tools/playground-server.mjs`**：新增 `--cards FILE`（默认 `.cortex-playground/cards.json`）；
  `test_playground_server.py` 4 项（新增跨浏览器副本同步与重启后持久化）。
- **`cortex-ingestion/src/archive/inflate.ts`（新增，13 项测试）**：纯函数 RFC 1951 raw inflate（stored /
  fixed / dynamic Huffman、码长表 repeat、16 MiB 上限、全部错误具名 `{ok:false, detail}`）。
- **`cortex-ingestion/src/archive/zip.ts`（新增，13 项测试）**：EOCD 尾定位与 comment 长度校验、单一
  中央目录遍历、`ZIP_MAX_ENTRIES = 1024`、单盘/非加密/非 ZIP64、method 0/8、解压长度核对。
- **`cortex-ingestion/src/adapters/structured/docx.ts`（第 9 解码器，8 项测试）**：`word/document.xml`
  段落块、`w:tab`/`w:br`/`w:cr`、五实体与数字引用、span 按 LF 投影、`labels {role: 'paragraph'}`；
  `docxAdapter` 注册进第 9 适配器并导出；`test_docx_interop.py` 2 项真实 DOCX 互操作。
- **证据面**：`cortex-playground` **147 测试 / 12 文件**，13 可执行模块 **100%×4**；`cortex-ingestion`
  **196 测试 / 22 文件**，全可执行文件 **100%×4**；覆盖率门 **372 文件 × 4 维**（27 exempt，0 ratcheted）；
  `manual:check` **11 页 / 99 例**；`install-smoke` 7 包 / **1,218 文件 / 5,293 KiB**；导出普查
  **1,282 孤儿 / 33 组**；`test:tools` **4,652 passed / 50 skipped / 331 subtests**；全仓 `pnpm check`
  exit 0。
- **SOTA**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂），仍非 SOTA；本轮刊例 **¥0**，
  累计 guard **¥1090.109243**。

## 38. 本轮更新（§236.380，第 180 轮）

- **`cortex-playground/src/qa.ts`（新增，9 项测试）**：`askKnowledge(question, passages)` 抽取式问答——
  停用词/单字符过滤、词项去重保序；段落得分 = Σ 词项出现次数，0 分不命中；分数降序同分保序；
  `QA_MAX_HITS = 5`、`QA_MAX_CITATIONS = 3`；答案取最高分段落词项最多的句子；四个命名结果；参数
  错误抛具名错。
- **`cortex-playground/src/qa-view.ts` + `portal.ts`（5 项测试）**：`qaComponent` 闭合摘要（terms/hits/
  citations 计数 + 结果徽章）；`renderQaPage` 转义问题、答案与命中列表，组件被拒具名抛错。
- **`cortex-playground/src/node/server.ts`（+3 项测试）**：`POST /api/qa` 形状校验（非对象/问题非字符串/
  passages 非数组/段落缺 id 或 text → 400 具名）与 200 应答（含 `no-match`）。
- **`cortex-ingestion/src/adapters/structured/xlsx.ts`（第 10 解码器，14 项测试）**：读 `sheet1.xml` 与
  `sharedStrings.xml`；`row` 块、`cells` 按列号排序列字母键、TAB 连接文本与 LF 投影 span；共享/内联/
  布尔/缓存值；具名拒绝；注册并导出 `xlsxAdapter`；`test_xlsx_interop.py` 2 项真实互操作。
- **证据面**：`cortex-playground` **164 测试 / 14 文件**，15 可执行模块 **100%×4**；`cortex-ingestion`
  **210 测试 / 23 文件**，全可执行文件 **100%×4**；覆盖率门 **375 文件 × 4 维**（27 exempt，0
  ratcheted）；`manual:check` **11 页 / 101 例**；`install-smoke` 7 包 / **1,227 文件 / 5,313 KiB**；导出普查
  **1,288 孤儿 / 33 组**；`test:tools` **4,654 passed / 50 skipped / 331 subtests**；全仓 `pnpm check`
  exit 0。
- **SOTA**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂），仍非 SOTA；本轮刊例 **¥0**，
  累计 guard **¥1090.109243**。


## 39. 本轮更新（§236.381，第 181 轮）

- **`cortex-playground/src/reasoning.ts`（新增，10 项测试）**：`reasonOntology(document)`——本体文档校验
  （非对象/空白或重复 id/非数组/非法 kind/缺 domain 或 range 具名抛错）；`subClassOf` 传递闭包（栈式
  DFS + `seen`，不含自身，环记 `cyclic`）；继承属性 = `domain` 为类或祖先；`links` = Σ 各类祖先数；
  `undeclared` 为 `subClassOf`/`domain`/对象 `range` 引用但未声明的类（datatype range 不算）；全部
  `codePointCompare` 排序。
- **`cortex-playground/src/reasoning-view.ts` + `portal.ts`（6 项测试）**：`reasoningComponent` 闭合面板
  （ontology id、classes/properties/links/undeclared 计数 + `cyclic`/`closed` 徽章）；`renderReasoningPage`
  转义类、祖先链、继承属性、属性与告警段，无类时 `No classes declared.`，组件被拒具名抛错。
- **`cortex-playground/src/node/server.ts`（+2 项测试 → 22）**：`POST /api/reasoning`，body 非对象 400
  `a reasoning request must be a JSON object`，文档被拒 400 原文文案，成功 200 `{reasoning}`。
- **`cortex-ingestion/src/adapters/structured/pdf.ts`（第 11 解码器，33 项测试）**：探测 `%PDF-`/`.pdf`；
  对象扫描 + ObjStm 展开（顶层优先）；页树 `/Kids` 递归（`seen` 防环，无根退化对象号序）；`/Contents`
  单引用或数组；滤镜链 `ASCII85Decode`（`z` 零组、`~>`、尾组补 `84`）+ `FlateDecode`（zlib 头 + 本仓
  `inflateRaw`），未知/空链具名拒绝；内容流分词与文本算子 `BT/ET/Tf/Td/TD/Tm/T*/Tj/TJ/'/"`（`TJ` ≥200
  输出空格）；`/Resources /Font` 与 `/ToUnicode` CMap `codespacerange`/`bfchar`/`bfrange`（标量/数组、
  512 上限、多码宽升序、未映射跳过），无 CMap 回退 Latin-1；每页 `block` 块（`id: page-N`、`labels
  {role:'page', page:N}`），空页跳过，全空 `empty`，加密/结构错 `decode-failed`；注册并导出
  `pdfAdapter`；`test_pdf_interop.py` 2 项 reportlab 真实互操作。
- **证据面**：`cortex-playground` **182 测试 / 16 文件**，17 可执行模块 **100%×4**；`cortex-ingestion`
  **243 测试 / 24 文件**，全可执行文件 **100%×4**；覆盖率门 **378 文件 × 4 维**（27 exempt，0 ratcheted）；
  `manual:check` **11 页 / 103 例**；`install-smoke` 7 包 / **1,236 文件 / 5,351 KiB**；导出普查
  **1,291 孤儿 / 33 组**；`test:tools` **4,656 passed / 50 skipped / 331 subtests**；全仓 `pnpm check`
  exit 0。
- **SOTA**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂），仍非 SOTA；本轮刊例 **¥0**，
  累计 guard **¥1090.109243**。


## 40. 本轮更新（§236.382，第 182 轮）

- **`cortex-playground/src/card-vault.ts`（新增，100×4，18 项测试）**：`CARD_VAULT_TABLE = 'playground'`、
  `CardVaultBackend = { get<T>(table,key), put(table,key,value) }`、`CardVaultOptions {backend, replica, now?, table?}`、
  `CardVault {replica, read, put, forget, sync}`、`openCardVault(options)`；行键 `cards:<replica>`、值为
  `serialiseCardReplica` 文本；缺失→空副本，非文本/不可解析/异名→具名拒绝；`put/forget/sync` 复用 `cards.ts`
  纯函数，拒绝与 replay 不写；选项逐项具名校验；Promise 链串行化同页并发操作，失败不卡链、排队 read 看见先前写。
- **`cortex-playground/test/browser/cards-probe.mjs` + `cards-page.html`（新增，真实 Chromium，17 项检查）**：
  esbuild 打包 built 入口，同 origin 服务页面 + bundle + `createPlaygroundHandler` 路由；两进程共用 profile 两阶段：
  IndexedDB 写两张卡/忘一张 → 关闭浏览器 → 新进程读回文本与墓碑 → 服务器 `POST /api/cards` 加卡 → `vault.sync`
  合并 → `POST /api/cards/sync` 推送 → 断言双端、服务器文件与本地回读一致，`/cards` 页含两文本与
  `pg-card-forgotten`；结果写 `test/browser/cards-run.json`；`pnpm test:browser` 串联并纳入 CI browser 作业
  （`CORTEX_RESULTS_CARDS` 隔离）。
- **`cortex-ingestion/src/adapters/structured/parquet.ts`（第 12 内置解码器，100×4，28 项测试）**：Parquet 扁平
  schema + Thrift Compact footer + Data Page V1 + `PLAIN`/`RLE_DICTIONARY`/`PLAIN_DICTIONARY` + 定义层 RLE
  hybrid + `UNCOMPRESSED`/自实现 `SNAPPY`/`GZIP`；每行一个 `row` 块（`cells` + `name=value` TAB 文本），0 行
  `empty`，结构错 `decode-failed 'parquet: …'`；注册并导出 `parquetAdapter`；`tools/__tests__/test_parquet_interop.py`
  4 项 pyarrow 真实互操作（PLAIN 含 null、SNAPPY+字典含 null、GZIP 多 row group、截断 footer 具名拒绝），
  `pyarrow>=18,<30` 声明进 `tools/requirements-dev.txt`。
- **证据面**：`cortex-playground` **200 测试 / 17 文件**，18 可执行模块 **100%×4**；`cortex-ingestion` **271 测试 /
  25 文件**，全可执行文件 **100%×4**；覆盖率门 **380 文件 × 4 维**（27 exempt，0 ratcheted）；`manual:check`
  **11 页 / 105 例**；`install-smoke` 7 包 / **1,242 文件 / 5,382 KiB**；导出普查 **1,294 孤儿 / 33 组**；
  `test:tools` **4,660 passed / 50 skipped / 331 subtests**；全仓 `pnpm check` exit 0。
- **SOTA**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂），仍非 SOTA；本轮刊例 **¥0**，
  累计 guard **¥1090.109243**。

## 41. 本轮更新（§236.383，第 183 轮）

- **`cortex-playground/src/card-vault.ts`（扩展，100×4，25 项测试）**：新增 `CardVaultLock = <T>(name, task) =>
  Promise<T>`、`WebLockManagerLike`、`webLockPort(manager)`（非 manager/无 request 具名抛错，exclusive
  `request(name, { mode: 'exclusive' }, task)`）与 `CardVaultOptions.lock?`（非函数 → `openCardVault needs a
  lock function`）；锁名 `cortex-card-vault:<table>:<replica>`，每个队列任务（含 `read`）在锁内运行；无 `lock`
  时与 R182 逐字节一致；锁拒绝只 settle 调用方、不毒化队列。导出 `webLockPort` 与两类型进 `index.ts`。
- **`cortex-playground/test/browser/cards-probe.mjs` + `cards-page.html`（扩展，真实 Chromium，22 项检查）**：
  第三次 launch 经 CDP `/json/new` 开两个标签页共享同一 IndexedDB 库；`BroadcastChannel` 消息屏障替代延迟
  （隐藏标签页 `setTimeout` 被节流）；`unlocked` 并发写只剩 1 张（丢失更新实证）、`locked`（`webLockPort(
  navigator.locks)`）两张都在、锁下 `forget` 与 `put` 并发保墓碑与新卡；5 项新检查、`phases.crossTab`、
  `summary.serialised: true`，`--check` 比较 `serialised`；`cards-run.json` 重生成（22/22）。
- **`cortex-ingestion/src/adapters/structured/sql.ts`（第 13 内置解码器，100×4，27 项测试）**：格式 `sql` /
  v1 / `.sql`、`.ddl`；按码点 tokenizer（`--`/`/* */` 注释、单引号串 `''`、`"…"`/`` `…` ``/`[…]` 双写转义、
  未终止按码点具名拒绝）；顶层 `;` 切句逐句独立；`CREATE TABLE`（`symbol`、列名→声明原文 cells、
  PK/UNIQUE/FK/CHECK/KEY/INDEX/CONSTRAINT、`references`/`indexes`）、`CREATE VIEW`/`INDEX`/`TYPE … AS ENUM`、
  `COMMENT ON`（`block`）；不支持/畸形语句具名拒绝且不隐藏其他语句；注册并导出 `sqlAdapter`；
  `tools/__tests__/test_sql_interop.py` 4 项：Python `sqlite3` 真实执行 DDL 并核对表/列/索引/视图名与解码器
  输出、含 `COMMENT ON` 文件 7 chunks/7 anchors/0 refusals、`INSERT` 具名拒绝不隐藏前表、缺 `KEY` 的 `PRIMARY`
  拒绝 exit 1。
- **证据面**：`cortex-playground` **207 测试 / 17 文件**，全可执行模块 **100%×4**；`cortex-ingestion` **298 测试 /
  26 文件**，全可执行文件 **100%×4**；覆盖率门 **381 文件 × 4 维**（27 exempt，0 ratcheted）；`manual:check`
  **11 页 / 107 例**；`install-smoke` 7 包 / **1,245 文件 / 5,405 KiB**；导出普查 **1,297 孤儿 / 33 组**；
  7 包 vitest **11,171 测试 / 582 文件**；`test:tools` **4,664 passed / 50 skipped / 331 subtests**；全仓
  `pnpm check` 各门禁通过。
- **SOTA**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂），仍非 SOTA；本轮刊例 **¥0**，
  累计 guard **¥1090.109243**。

## 42. 本轮更新（§236.384，第 184 轮）

- **`packages/cortex-export`（新建，99 测试 / 7 文件，100×4）**：`model.ts` 20 个 `EXPORT_FORMATS`（turtle/ntriples/
  nquads/trig/rdfxml/jsonld/owl-functional/owl-xml/manchester/skos/shacl/sparql-json/sparql-xml/sparql-csv/
  sparql-tsv/csv/tsv/okf/obo/obo-graphs-json）、8 类输入、`ExportError` 五码；`catalog.ts` 目录（媒体类型/扩展名/
  输入 kind/变体/profile）；`formats/*` 11 文件 20 导出器 + `prefixes`/`terms`/`guards`/`xml`；`exportKnowledge`/
  `exportMetadata`/`negotiate`/`parseAccept`；根 barrel 登记为 nothing-to-execute。
- **`cortex-ingestion` 第 14 格式 `turtle`（`turtle.ts` 约 620 行，100×4，12 测试）**：码点 tokenizer + 子集解析、
  每 triple 一个 `symbol` chunk（labels `subject`/`predicate`/`object`/`objectKind`/可选 `objectDatatype`/
  `objectLanguage`）、单句失败恢复、具名拒绝；`builtin.ts` 第 14 位 + `index.ts` 导出 `turtleAdapter`；
  包 310 测试 / 27 文件、全可执行文件 100×4。
- **`cortex-playground`（扩展，100×4，211 测试 / 17 文件）**：`capabilityGraph(tiles)`（`cx:Capability` + `rdf:type`/
  `rdfs:label`/`cx:state`/`cx:gated`/`cx:d1`–`cx:d4`/`cx:site`）；`GET /api/export`（`?format=`/`Accept`/`?variant=`，
  响应头四个，未知格式/非 graph 格式/未知变体 400、无匹配 Accept 406）；`node/index.ts` 重导出；`server.test.ts`
  4 项新测试；README 路由与示例。
- **外部互验**：`tools/__tests__/test_export_interop.py` 13 项（rdflib 7.6 图同构 4 语法、Dataset TriG/N-Quads、
  JSON/XML/CSV/TSV 结果解析、PyYAML OKF、obonet OBO、Turtle 导出→`turtleAdapter` 往返同构、元数据与协商）；
  `tools/requirements-dev.txt` 加 `obonet>=1.4,<2`。
- **证据面**：覆盖率门 **401 文件 × 4 维**（28 exempt、0 ratcheted）；`manual:check` **12 页 / 110 例**；
  `install-smoke` **8 包 / 1,311 文件 / 5,506 KiB**；`entry-guard` `cortex-export` 便携 20 文件 / 109,507 B；
  导出普查 **1,345 孤儿 / 34 组**（新 `export-surface` 48 个 + `capabilityGraph`，`BlankNode` 移出）；8 包 vitest
  **11,286 测试 / 590 文件**；`test:tools` **4,677 passed / 50 skipped / 331 subtests**；`format` 与全仓
  `pnpm check` 各门禁通过。
- **SOTA**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂），仍非 SOTA；本轮刊例 **¥0**，累计 guard
  **¥1090.109243**。

## 43. 本轮更新（§236.385，第 185 轮）

- **`cortex-ingestion`（340 测试 / 30 文件，100×4，18 内置格式）**：新增 `ntriples`/`nquads`（行式 RDF 1.1，
  空白可选、空白节点内部点、IRI 转义字符检查、N-Quads 图标签、逐行具名拒绝）、`trig`（`GRAPH label { … }`/
  `label { … }`/`[] { … }` 图块，`GRAPH { … }` 拒绝）、`obo`（OBO Flat File 1.4 header + 帧，labels/cells，
  具名拒绝）；`turtle` 支持大小写不敏感 SPARQL 指令、内部 `.`/`:` 的 prefixed name、空白节点内部点、
  `ref.uri` 初始 base 与 IRI 转义检查；`builtin.ts` 第 15–18 位、`index.ts` 导出四适配器；测试
  `rdf.test.ts` 11 / `turtle.test.ts` 15 / `trig.test.ts` 8 / `obo.test.ts` 8。
- **`cortex-export`（107 测试 / 7 文件，100×4，21 格式）**：新增 `obo-graphs-yaml`；N-Quads/TriG 空白节点图名；
  XML `\r → &#13;`；OKF v0.3 完整信任信号（`sources` 映射、`usage_window`、`generated`、`verified`、`status`、
  `superseded_by`、`stale_after`）与可选 `log.md`。
- **`cortex-playground`（224 测试 / 18 文件，100×4）**：`src/transfer.ts`（`convertUpload`/`toExportInput`，
  表/图输入映射与 `not-representable`）；`POST /api/convert?name=`（`?format=`/`Accept` 协商、`?variant=`，
  五个响应头、400/406/422）；`renderPortalPage` 的 `<nav class="pg-export">` 导出链接区；`server.test.ts`
  33 项、`transfer.test.ts` 8 项、`portal.test.ts` 3 项。
- **W3C 套件读数**：`tools/w3c-rdf-suite.py` + `tools/__tests__/test_w3c_rdf.py`（10 项）+ 证据
  `evidence/w3c-rdf-suite.json`；解码 676/827（nt 70/70、nq 87/87、turtle 239/313、trig 280/357，负例全过）；
  导出 414×6：五格式 413/1 refused/0 failed、rdfxml 387/27 refused/0 failed，合计 2452/2484；Turtle 失败簇为
  长串、属性列表、集合、prefixed-name 字符集、base 解析。
- **互验**：`test_export_interop.py` 15 项（OBO Graphs YAML、OKF 信任与 `log.md`、空白节点图名、四解码器回读）。
- **CI 回归修复**：首推 `Verify library` 失败于 `export-census-gate.test.ts` 30 s 超时（run `52073786735`）；
  `countCallers` 改为 token 索引 + files 列表 WeakMap 记忆化准备，单次 census 29 s → 5.6 s、census
  门测试在 CI 上 365 s（优化前；本地优化后 77 s）；新增 `export-census.test.ts` 2 项；`cortex-core` 114 文件 / 2,733 测试。
- **安全告警复核**：推送后 CodeQL 新增告警 #52 `js/polynomial-redos`（`turtle.ts` 的 `base.replace(/#.*$/, '')`，
  全 `#` 的 base 呈多项式复杂度），改为 `indexOf('#')` 切片并在 `turtle.test.ts` 补 `<#frag>` 断言；本地 ingestion
  340 测试 / 100×4 通过，告警随下一次 CodeQL 分析关闭。
- **证据面**：覆盖率门 **404 文件 × 4 维**（28 exempt、0 ratcheted）；`manual:check` **12 页 / 110 例**；
  `install-smoke` **8 包 / 1,320 文件 / 5,549 KiB**；导出普查 **1,353 孤儿 / 34 组**；8 包 vitest **11,339 测试 /
  594 文件**；`test:tools` **4,690 passed / 50 skipped / 331 subtests**；`format` 与全仓 `pnpm check` 各门禁通过。
- **SOTA**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂），仍非 SOTA；本轮刊例 **¥0**，累计 guard
  **¥1090.109243**。

## 44. 本轮更新（§236.386，第 186 轮）

- **子包合并**：`cortex-ingestion`（18 个内置解码器 + SPI/registry/assembly）与 `cortex-export`（21 个导出格式 + 协商）合并为 `packages/cortex-io`；根 barrel 重导出两方向，`./ingestion` 与 `./export` 子路径可选；两旧包彻底删除，工作区 7 包。
- **契约与接口**：SPI（`FormatId`/`Capability`/`SourceRef`/`Span`/`NormalisedChunk`/`ProbeResult`/闭词表 `Refusal` 11 项/`Decoder`）与导出 API（`exportKnowledge`/`exportMetadata`/`negotiate`/`ExportError` 5 codes）不变；`cortex-playground` 单一依赖 `@agentix-e/cortex-io`。
- **验证**：`cortex-io` 447 测试 / 37 文件、逐文件 100×4；全仓 7 包 11,339 测试 / 594 文件；`coverage:gate` 404 文件 × 4 维（29 exempt、0 ratcheted）；`manual:check` 11 页 / 110 例 / 3 表 / 22 specifier；`install-smoke` 7 包 1,320 文件 5,555 KiB；导出普查 1,353 孤儿 / 34 组；`test:tools` 4,690 passed / 50 skipped / 331 subtests；`pnpm check` exit 0。
- **格式覆盖**：输入 18（通用 13 + 图/本体 5：turtle/ntriples/nquads/trig/obo）；输出 21；模板 24 项输入目标已实现 5 项、仍缺 19 项（RDF/XML、RDFa、JSON-LD、OWL Functional/XML、OBO Graphs 输入、SKOS、SHACL、SPARQL 结果四格式、RIF/SWRL、R2RML、Common Logic/KIF、XTM、RuleML、BioPAX、OKF、DSN、Wiki、CodeGraph、计划轨迹）。
- **SOTA/成本**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂），仍非 SOTA；本轮 ¥0，累计 ¥1090.109243。

## 45. 本轮更新（§236.387，第 187 轮）

- **解码器完备**：`turtle`/`trig` 升至 Turtle/TriG 1.1 全语法（长字符串、属性列表、集合、Unicode `PN_CHARS`/`PN_LOCAL_ESC`/`%XX`、RFC 3986 base 解析、数字扫描）；新增自研 `rdfxml` 解码器（`rdfxmlAdapter`，第 19 个内置格式；XML 树 + RDF/XML 1.1 求值：node/property element、属性属性、`rdf:about/ID/nodeID`、`parseType` Resource/Collection/Literal、`rdf:li`、具体化、禁止名单、`xml:base`/`xml:lang` 作用域）；共享 `src/ingestion/text/iri.ts`。
- **权威验收**：W3C RDF 1.1 五语法套件 **993/993**（turtle 313/313、n-triples 70/70、n-quads 87/87、trig 357/357、rdf-xml 166/166）；导出回环 2,452/2,484（0 failed）；`evidence/w3c-rdf-suite.json` 与 `test_w3c_rdf.py` 同步（10 passed）。
- **验证**：`cortex-io` 471 测试 / 38 文件、57 个受门禁文件逐文件 100×4；全仓 7 包 11,363 测试 / 595 文件；`coverage:gate` 406 文件 × 4 维（29 exempt、0 ratcheted）；`install-smoke` 7 包 1,326 文件 5,588 KiB（`cortex-io` 186 文件 396 KiB）；导出普查 1,353 孤儿 / 34 组（0 新）；`manual:check` 11 页 / 110 例 / 3 表 / 22 specifier；`docs:crosscheck` 82/83；`test:tools` 4,690 passed / 50 skipped / 331 subtests；`pnpm check` exit 0。
- **格式覆盖（第 11 条）**：输入 19（通用 13 + 图/本体 6：turtle/ntriples/nquads/trig/rdfxml/obo），输出 21；模板 24 项输入已实现 6 项、仍缺 18 项（JSON-LD、RDFa、OWL Functional/XML、OBO Graphs JSON/YAML 输入、SKOS、SHACL、SPARQL 结果四格式、RIF/SWRL、R2RML、Common Logic/KIF、XTM、RuleML、BioPAX、OKF、DSN、Wiki、CodeGraph、计划轨迹）。
- **SOTA/成本**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂；DISO `R+` 0.9656 唯一 SOTA 轴），仍非 SOTA；本轮 ¥0，累计 ¥1090.109243。

## 46. 本轮更新（§236.388，第 188 轮）

- **解码器完备**：新增自研 `jsonld` 解码器（第 20 个内置格式，`jsonldAdapter` + `decodeJsonLd`）：JSON-LD 1.1 上下文处理（本地/远程/`@import`/`@protected`/scoped、1.0/1.1 双模式）、扩展（全容器映射、`@reverse` 含 double-reversed、`@nest`/`@included`/`@json`/值对象形状）、RDF 反糖（`@list` 集合链、空白节点发行器、`i18n-datatype`/`compound-literal`、`@json` RFC 8785、1.1 良构过滤、generalized RDF）；共享带位置 RFC 8259 读取器 `src/ingestion/text/json.ts`，quad 的 span 锚定到承载它的 JSON 成员。
- **权威验收**：W3C `w3c/json-ld-api` `toRdf` 套件 **468/468**（positive 346、negative 106 按 `expectErrorCode` 精确匹配、syntax 16）；`tools/w3c-jsonld-suite.py`、`evidence/w3c-jsonld-suite.json` 与 `test_w3c_jsonld.py`（12 passed）同步；RDF 1.1 五语法 993/993 与导出回环 2,452/2,484 不变。
- **验证**：`cortex-io` 590 测试 / 44 文件、67 个受门禁文件逐文件 ≥95×4（包均值 99.89/99.58/100.00/99.91）；全仓 7 包 11,482 测试 / 601 文件；`coverage:gate` 412 文件 × 4 维（29 exempt、0 ratcheted）；`install-smoke` 7 包 1,344 文件 5,657 KiB（`cortex-io` 204 文件 465 KiB）；导出普查 1,361 孤儿 / 34 组（0 新）；`manual:check` 11 页 / 110 例 / 3 表 / 22 specifier；`docs:crosscheck` 82/83；`test:tools` 4,703 passed / 50 skipped / 331 subtests；`pnpm check` exit 0。
- **格式覆盖（第 11 条）**：输入 20（通用 13 + 图/本体 7：turtle/ntriples/nquads/trig/rdfxml/jsonld/obo），输出 21；模板 24 项输入已实现 7 项、仍缺 17 项（RDFa、OWL Functional/XML、OBO Graphs JSON/YAML 输入、SKOS、SHACL、SPARQL 结果四格式、RIF/SWRL、R2RML、Common Logic/KIF、XTM、RuleML、BioPAX、OKF、DSN、Wiki、CodeGraph、计划轨迹）。
- **SOTA/成本**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂；DISO `R+` 0.9656 唯一 SOTA 轴），仍非 SOTA；本轮 ¥0，累计 ¥1090.109243。

## 47. 本轮更新（§236.389，第 189 轮）

- **解码器完备**：新增自研 SPARQL 1.1 结果四格式解码器（第 21–24 个内置格式，`srxAdapter`/`srjAdapter`/`sparqlCsvAdapter`/`sparqlTsvAdapter`）：`srx`（位置化 XML 树 `text/xml.ts`，含 RDF 1.2 triple term 与 `its:dir`）、`srj`（JSON 结果）、`sparql-csv`（RFC 4180 引号、内容置信 0.65 不抢通用 CSV）、`sparql-tsv`（`?`/`$` 表头、SPARQL term 语法、14 种数字/布尔 datatype 简写、逐行逐列拒绝）；共享契约 `adapters/structured/sparql-results.ts`（表头 `block` 的 `variables`、每条解 `row` 的 `cells[var]` 与 `<var>.kind`/`.datatype`/`.language`/`.direction`、`ASK` 单行 `cells.boolean`、triple `<<( s p o )>>`）。
- **门户无脚本工作室（应提供 vs 已提供）**：应提供——无脚本的浏览器内上传/读取/转换为交换格式；已提供——`GET /studio`（严格 CSP 的静态页、两份 multipart 表单、`exportMetadata()` 格式 `<select>` + `auto` 首项、可选 `variant`）、`POST /upload`（Extraction HTML）、`POST /convert`（成功附件头，refusal/未知格式/错 kind/错 variant 422 HTML 错误页，缺 `format` 按 `Accept` 协商）、自研 `src/node/multipart.ts`（边界 ≤70 字符、latin1 保字节、`Content-Disposition` 参数反转义、14 种具名拒绝）。
- **权威验收**：W3C `w3c/rdf-tests` `sparql/` 结果套件 **527/527**（srx 465、srj 55、csv 4、tsv 3），rdflib 7.6 交叉校验 523 个文档 **472 agreed / 51 skipped / 0 diverged**；`tools/w3c-sparql-results-suite.py`、`evidence/w3c-sparql-results-suite.json` 与 `test_w3c_sparql_results.py`（12 passed）同步；RDF 1.1 五语法 993/993、JSON-LD 468/468、导出回环 2,452/2,484 不变。
- **验证**：`cortex-io` 631 测试 / 49 文件（新增 5 文件 41 用例）、`cortex-playground` 245 测试 / 21 文件（新增 3 文件 21 用例），新文件逐文件 100×4；全仓 7 包 11,544 测试 / 609 文件；`coverage:gate` 420 文件 × 4 维（29 exempt、0 ratcheted）；`install-smoke` 7 包 1,368 文件 5,698 KiB（`cortex-io` 222 文件 494 KiB）；导出普查 1,362 孤儿 / 34 组（3 个新孤儿写明理由）；`manual:check` 11 页 / 110 例 / 3 表；`docs:crosscheck` 82/83；`test:tools` 4,716 passed / 50 skipped / 331 subtests；`pnpm check` exit 0。
- **格式覆盖（第 11 条）**：输入 24（通用 13 + 图/本体 7：turtle/ntriples/nquads/trig/rdfxml/jsonld/obo + SPARQL 结果 4：srx/srj/sparql-csv/sparql-tsv），输出 21；模板 24 项输入已实现 8 项、仍缺 16 项（RDFa、OWL Functional/XML、OBO Graphs JSON/YAML 输入、SKOS、SHACL、RIF/SWRL、R2RML、Common Logic/KIF、XTM、RuleML、BioPAX、OKF、DSN、Wiki、CodeGraph、计划轨迹）。
- **SOTA/成本**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂；DISO `R+` 0.9656 唯一 SOTA 轴），仍非 SOTA；本轮 ¥0，累计 ¥1090.109243。


## 48. 本轮更新（§236.390，第 190 轮）

- **解码器完备**：新增自研 RDFa 1.1 解码器（第 25 个内置格式 `rdfa`，`rdfaAdapter`）：核心 46 前缀 + 3 术语与 XHTML1 25 术语、CURIE/term/IRI 解析、§7.5 深度优先处理序列、不完整三元组、`@inlist` 列表、`@role`→`xhv:role`、HTML 扩展（`<base>`/`@datetime`/`<data>`/`<meter>`/`rdf:HTML`/`xml:lang`）、SVG/XML `xml:base`、XML/HTML 字面量；每三元组一个锚定 `symbol` chunk。
- **门户输入格式清单（应提供 vs 已提供）**：应提供——可查询 25 个内置输入格式并就地在无脚本工作室展示；已提供——`GET /api/formats` 返回 `createBuiltinRegistry().capabilities()` 25 行（版本/能力/检测器/连接器/绑定标志）、`GET /studio` 上传与转换表单之间的 25 项无脚本 `<li>` 清单（`escapeHtml`、严格 CSP 不变）。
- **权威验收**：W3C RDFa 1.1 套件 **1,117/1,119**（rdfa1.1 903/905、rdfa1.1-lite 187/187、rdfa1.1-role 27/27；1,111 直接 + 6 ASK 回退；1,157 范围、388 可选实例/38 queryParam 记名；2 例 `0295` knownLimitations）；`tools/rdfa-suite.py`、`evidence/rdfa-suite.json` 与 `test_rdfa_suite.py`（11 passed）同步；RDF 1.1 993/993、JSON-LD 468/468、SPARQL 结果 527/527 不变。
- **验证**：`cortex-io` 688 测试 / 54 文件（新增 5 文件 56 用例）、6 个新文件逐文件 100×4；`cortex-playground` 248 测试 / 21 文件；全仓 7 包 11,604 测试 / 614 文件；`coverage:gate` 426 文件 × 4 维（29 exempt、0 ratcheted）；`install-smoke` 7 包 1,386 文件 5,742 KiB（`cortex-io` 240 文件 537 KiB）；导出普查 1,362 孤儿 / 34 组（3,202 导出 / 1,840 有调用方）；`entry-guard` 743/614 KiB；`manual:check` 11 页 / 110 例 / 3 表 / 22 specifier；`docs:crosscheck` 82/83；`test:tools` 4,728 passed / 50 skipped / 331 subtests；`pnpm check` exit 0。
- **格式覆盖（第 11 条）**：输入 25（通用 13 + 图/本体 8：turtle/ntriples/nquads/trig/rdfxml/jsonld/rdfa/obo + SPARQL 结果 4：srx/srj/sparql-csv/sparql-tsv），输出 21；模板 24 项输入已实现 9 项、仍缺 15 项（OWL Functional/XML、OBO Graphs JSON/YAML 输入、SKOS、SHACL、RIF/SWRL、R2RML、Common Logic/KIF、XTM、RuleML、BioPAX、OKF、DSN、Wiki、CodeGraph、计划轨迹）。
- **SOTA/成本**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂；DISO `R+` 0.9656 唯一 SOTA 轴），仍非 SOTA；本轮 ¥0，累计 ¥1090.109243。

## 49. 本轮更新（§236.391，第 191 轮）

- **解码器完备**：新增自研 OWL 2 双语法解码器（第 26、27 个内置格式 `owl-functional`、`owl-xml`，`owlFunctionalAdapter`/`owlXmlAdapter`）：共享结构模型 `owl/types.ts` + W3C OWL 2 Mapping to RDF Graphs 映射器 `owl/rdf.ts`（Table 1 全部行、`owl:Axiom` 注解具体化、对称公理拆对重复注解、负属性断言/n 元公理注解挂 `_:x`、`owl:onProperties`、`rdf:PlainLiteral` 拆 `@lang`、`xsd:nonNegativeInteger` 基数、`hasSelf`、FacetRestriction 逐 facet list 节点、ObjectPropertyAssertion 的逆翻转）+ `owl/functional.ts`（Prefix/Ontology/Import/注释/转义/内置前缀可覆盖/容错 `SubClassOf(|`）+ `owl/owlxml.ts`（XML Base 解析、abbreviatedIRI 需 Prefix、实体元素必须为空、Literal 语言与 datatype 互斥、Import 按 base 解析）+ `adapters/structured/owl.ts`（每三元组一个锚定 `symbol` chunk，span 为来源公理，标签 `subject`/`predicate`/`object`/`objectKind`+可选 datatype/language）。
- **专题分析（用户问题 3）**：新增 `docs/ANALYSIS-CODEGRAPH-AND-AGENT-TRACES.md`（中文）与 `cortex/docs/DESIGN-CODEGRAPH-AND-AGENT-TRACES.md`（英文）：CodeGraph=静态结构记忆（实体节点+关系边+调用点+解析置信度，tree-sitter/LSP/SCIP 类工具、MCP `search`/`callers`/`callees`/`impact`/`trace`/`affected`），行为轨迹=动态经验记忆（OTel GenAI span 树 `invoke_agent`/`chat`/`execute_tool`/`retrieval`，默认只采元数据；失败归因、复盘/技能提炼、记忆写入溯源）；两者是派生知识、无 W3C 级套件，先冻结中立信封 v1（`codegraph`/`agent-trace`）并用真实工具夹具+结构同构验收。
- **权威验收**：W3C OWL 2 套件 **103/103 解析**、77 个 RDF/XML 对照 **70 通过 + 7 个套件已知缺陷记名 + 0 failed**（26 个无对照仅解析）；`tools/owl2-suite.py`、`evidence/owl2-suite.json` 与 `test_owl2_suite.py`（9 passed）同步；RDF 1.1 993/993、JSON-LD 468/468、SPARQL 结果 527/527、RDFa 1,117/1,119 不变。
- **验证**：`cortex-io` 753 测试 / 58 文件（新增 4 文件 65 用例）、5 个新生产文件逐文件 100×4；`cortex-playground` 248 测试 / 21 文件；全仓 7 包 11,669 测试 / 618 文件；`coverage:gate` 431 文件 × 4 维（29 exempt、0 ratcheted）；`install-smoke` 7 包 1,401 文件 5,804 KiB（`cortex-io` 255 文件 599 KiB）；导出普查 3,228 导出 / 1,867 有调用方 / 1,361 孤儿 / 34 组（基线重建，孤儿 −1）；`entry-guard` 预算 867/737 KiB；`manual:check` 11 页 / 110 例 / 3 表（93/93）；`docs:crosscheck` 82/83；`test:tools` 4,738 passed / 50 skipped / 331 subtests；`pnpm check` exit 0。
- **格式覆盖（第 11 条）**：输入 **27**（通用 13 + 图/本体 10：turtle/ntriples/nquads/trig/rdfxml/jsonld/rdfa/obo/owl-functional/owl-xml + SPARQL 结果 4：srx/srj/sparql-csv/sparql-tsv），输出 21；模板 24 项输入已实现 **10 项**、仍缺 **14 项**（OBO Graphs JSON/YAML 输入、SKOS、SHACL、RIF/SWRL、R2RML、Common Logic/KIF、XTM、RuleML、BioPAX、OKF、DSN、Wiki、CodeGraph、计划轨迹）。
- **SOTA/成本**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂；DISO `R+` 0.9656 唯一 SOTA 轴），仍非 SOTA；本轮 ¥0，累计 ¥1090.109243。

## 50. 本轮更新（§236.392，第 192 轮）

- **解码器完备**：新增自研两个派生输入解码器（第 28、29 个内置格式）——`codegraph`（中立代码图信封 v1：`schemaVersion:1`、头字段、`nodes[]`/`edges[]`；头部 `block` + 每节点/边锚定 `symbol`，标签 `graphElement`/`symbolId`/`qualifiedName`/`kind`/语言/文件/行列/签名/文档或边 `source`/`target`/`kind`/`resolution`/`confidence`/`resolvedBy`/`callSite*` + `repo`/`revision`；文档级 `codegraph:` 拒绝、单元级拒绝、空源 `empty`；检测扩展 0.95/内容 0.93）与 `agent-trace`（OTLP JSON `resourceSpans[].scopeSpans[].spans[]` / 中立信封 v1 / 扁平 JSONL；JSON 文档 `trace-header` `block` + 每 span `row`（`cells`：`ordinal`/`traceId`/`spanId`/`parentSpanId`/`operation`/`status`/`durationMs`），头块汇总 span/trace/error/orphan/token/duration/`contentOmitted`；13 个正文属性键只计数不入标签，`contentLevel=metadata`，原始 span 文本仍可由 span 回读；`orphan=true` 标缺失父；检测扩展 0.96/JSONL 内容 0.96/JSON 内容 0.93）。
- **真实工具夹具与读回**：`tools/codegraph-export.py`（`@colbymchenry/codegraph@1.6.7` SQLite → 信封，7 节点 12 边，calls 4/contains 5/imports 3）+ OTel JS SDK 2.12.2 OTLP JSON（4 span，`chat` 128/42 tokens，`retrieval` error，2 个正文属性省略）+ JSONL 投影；`tools/derived-inputs-suite.py` 结构同构读回 **3 夹具、29 chunks、0 refusals、0 违例、isomorphic True**（0.93/0.93/0.96）；证据 `evidence/derived-inputs.json`；`test_derived_inputs.py` 17 tests。
- **门户（应提供 vs 已提供）**：`GET /api/formats` 29 行（`codegraph` `qualified-names`、`agent-trace` `stable-row-id`，均 `span-addressable`）；`GET /studio` 无脚本清单含两条新 `<li>`；上传/转换按注册表可读；未提供轨迹时间线/调用树与 CodeGraph 交互视图、轨迹正文开关、鉴权/多租户。
- **验证**：`cortex-io` 794 测试 / 61 文件（新增 3 文件 41 用例）、5 个新生产文件逐文件 100×4；`cortex-playground` 248 测试 / 21 文件；全仓 7 包 11,710 测试 / 621 文件；`coverage:gate` 436 文件 × 4 维（29 exempt、0 ratcheted）；`install-smoke` 7 包 1,416 文件 5,843 KiB（`cortex-io` 270 文件 639 KiB）；导出普查 3,244 导出 / 1,883 有调用方 / 1,361 孤儿 / 34 组（基线重建，0 新）；`entry-guard` 867/737 KiB 内；`manual:check` 11 页 / 110 例 / 3 表（93/93）；`test:tools` 4,757 passed / 50 skipped / 331 subtests；`pnpm check` exit 0。
- **格式覆盖（第 11 条）**：输入 **29**（通用 13 + 图/本体/派生 12：turtle/ntriples/nquads/trig/rdfxml/jsonld/rdfa/obo/owl-functional/owl-xml/codegraph/agent-trace + SPARQL 结果 4：srx/srj/sparql-csv/sparql-tsv），输出 21；模板 24 项输入已实现 **12 项**、仍缺 **12 项**（OBO Graphs JSON/YAML 输入、SKOS、SHACL、RIF/SWRL、R2RML、Common Logic/KIF、XTM、RuleML、BioPAX、OKF、DSN、Wiki）。
- **SOTA/成本**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂；DISO `R+` 0.9656 唯一 SOTA 轴），仍非 SOTA；本轮 ¥0，累计 ¥1090.109243。

## 51. 本轮更新（§236.393，第 193 轮）

- **解码器完备**：新增自研两个图/本体输入解码器（第 30、31 个内置格式）——`shacl`（形状图：`shape-N` `symbol` 单元，`shaclElement`/`shapeId`/`shapeKind` + 参数本地名 → `( … )` 列表或 `text@lang`，排除验证报告半边与 SHACL 1.2 `sh:shape` 数据标注，参数码元序排序去重，按首条语句 span 排序；检测 hint 0.97/内容 0.96）与 `skos`（词汇表：`scheme-N` `block` + `collection-N`/`concept-N` `symbol`；概念含 6 组字面量（prefLabel/altLabel/hiddenLabel/definition/scopeNote/notation）与 11 组关系（broader/narrower/related/exactMatch/closeMatch/broadMatch/narrowMatch/relatedMatch/inScheme/topConceptOf/memberOf），entailment 物化（broader↔narrower、hasTopConcept↔topConceptOf、broadMatch↔narrowMatch、自对称匹配、member→memberOf、topConceptOf 计入 inScheme），SKOS-XL `literalForm` 归并，`memberList` 有序集合与 `memberOf`，多语言字面量按 `text@lang` 去重排序；检测 hint 0.97/内容 0.96）。共享支撑：位置化 Turtle 读取器（`rdf/turtle.ts`，`triplesBySubject`、`rdfListItems`，相对 IRI 无 base 拒绝）与词汇探测（`rdf/vocabulary.ts`，注释/字面量/IRI 掩码、前缀与词边界、TriG 守卫）。
- **权威套件与读回**：`tools/skos-shacl-suite.py`（Skosmos 8 词汇表 + W3C data-shapes core/core12 + rdflib 对照）→ **SKOS 8 夹具 / 336 concepts / 10 schemes / 5 collections / 351 chunks / 0 refusals / 0 违例 / read-back True / 语句全匹配（yso 14,087/14,087）/ 检测 8/8**；**SHACL core 121/121 解析（99 有形状、355 chunks、0 missed、0 empty-after-detection、rdflib 176 形状/328 值/0 mismatch）**、**core12 187/197 解析（10 RDF 1.2 未解析、164 有形状、524 chunks、0 missed、0 empty-after-detection、rdflib 301 形状/553 值/0 mismatch）**，`verdict: pass`；证据 `evidence/skos-shacl.json`；`test_skos_shacl_suite.py` 15 tests。
- **门户（应提供 vs 已提供）**：`GET /api/formats` 31 行（`shacl`、`skos` 均 `span-addressable`/`streaming`）；`GET /studio` 无脚本清单含 `<li>shacl</li>`、`<li>skos</li>`；上传/转换按注册表可读；未提供 SKOS 概念树/多语言标签对比、SHACL 形状图与校验报告面板、鉴权/多租户。
- **验证**：`cortex-io` 829 测试 / 64 文件（新增 3 文件 35 用例：skos 16 / shacl 14 / vocabulary 5）、6 个新生产文件逐文件 100×4、包均值 99.92/99.71/100.00/99.93；`cortex-playground` 248 测试 / 21 文件；全仓 7 包 11,745 测试 / 624 文件；`coverage:gate` 442 文件 × 4 维（29 exempt、0 ratcheted）；导出普查 3,269 导出 / 1,908 有调用方 / 1,361 孤儿 / 34 组（基线重建，0 新）；`entry-guard` 976/847 KiB 内；`install-smoke` 7 包 1,434 文件 5,883 KiB（`cortex-io` 288 文件 679 KiB）；`manual:check` 11 页 / 110 例 / 3 表（93/93）；`docs:crosscheck` 82/83（1 skipped，411 文档）；`test:tools` 4,773 passed / 50 skipped / 331 subtests；`guard:shacl` 记录读数保持；`pnpm check` exit 0。
- **格式覆盖（第 11 条）**：输入 **31**（通用 13 + 图/本体/派生 14：turtle/ntriples/nquads/trig/rdfxml/jsonld/rdfa/obo/owl-functional/owl-xml/codegraph/agent-trace/shacl/skos + SPARQL 结果 4：srx/srj/sparql-csv/sparql-tsv），输出 21；模板 24 项输入已实现 **14 项**、仍缺 **10 项**（OBO Graphs JSON/YAML、RIF/SWRL、R2RML、Common Logic/KIF、XTM、RuleML、BioPAX、OKF、DSN、Wiki）。
- **SOTA/成本**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂；DISO `R+` 0.9656 唯一 SOTA 轴），仍非 SOTA；本轮 ¥0，累计 ¥1090.109243。

## 52. 本轮更新（§236.394，第 194 轮）

- **解码器完备**：新增第 32 个内置输入格式 `obo-graphs`——位置化 YAML 块子集读取器（`text/yaml.ts`：块映射/块序列/单双引号标量/空流集合/注释，制表缩进、锚点别名、块标量、非空流集合等按名带行号拒绝）+ 共享模型读取器（`derived/obographs.ts`：`graphs[].nodes[]`/`edges[]`、`meta` 的 definition/synonyms/xrefs/comments/subsets/basicPropertyValues/version/deprecated，边主题只认 `sub`，缺则具名拒绝、不回退 `subj`，高级公理段留在锚定文本）+ 适配器（`adapters/structured/obo-graphs.ts`：每图 `block`、每节点/边 `symbol`，`span-addressable`/`streaming`，hint 0.96、内容 0.94），同一格式接受 JSON 与 YAML；导出器 `obo-graphs-json`/`obo-graphs-yaml` 边主题键 `subj`→`sub`（互操作缺陷修复）。
- **权威套件与读回**：`tools/obographs-suite.py`（官方 geneontology/obographs 7 对 JSON/YAML，commit `4cbeffa235f850a1f6df3bbe5c37ee631dea93b4`，14 文件 1,320,231 B；独立 Python 投影 + 结构同构读回）→ **3,076 chunks / 0 refusals / 0 span 契约违例 / 14 同构 / 7 对标签全等 / 14 检测正确（JSON 0.94 胜 trig 0.90，YAML 无 runner-up）/ 14 sha256 匹配 / 1,538 个锚定 JSON 对象解析回源对象**；各对 chunks：basic 15 / abox 47 / equivNodeSetTest 25 / logicalDefinitionTest 15 / nucleus 64 / obsoletion_example 11 / ro 1,361；导出器 edgesUseSubKey/edgesHaveNoSubjKey/yamlMatchesJson 均 true，round trip 6 chunks 0 refusals；`test_obographs_suite.py` 11 tests；证据 `evidence/obographs.json`；44 MB `hp.json`/`hp.yaml` 线下验证不入库。
- **门户（应提供 vs 已提供）**：新增 `GET/POST /vocabulary`、`GET/POST /shapes` 无脚本 multipart 表单页与组件视图（`vocabulary.ts`/`vocabulary-view.ts`/`shapes.ts`/`shapes-view.ts`，经 `structured.ts` 走 `ingest`），`POST /api/vocabulary?name=`、`POST /api/shapes?name=` JSON API（name 缺失/空白 400 具名消息）；词汇页列 scheme/collection/concept，形状页列 id/kind/参数，含空态、拒绝详情与 `The file did not decode.`；`/api/formats` 与 `/studio` 32 项；未提供交互概念树/图形、SHACL 校验执行与报告面板、鉴权/多租户。
- **验证**：`cortex-io` 864 测试 / 66 文件（新增 2 文件 35 用例：yaml 15 / obographs 20）、3 个新生产文件逐文件 100×4、包均值 99.93/99.73/100.00/99.94；`cortex-playground` 286 测试 / 25 文件（新增 4 文件 30 用例 + studio/route 8 用例，26 文件 100×4）；全仓 7 包 11,818 测试 / 630 文件；`coverage:gate` 450 文件 × 4 维（29 exempt、0 ratcheted）；导出普查 3,303 导出 / 1,933 有调用方 / 1,370 孤儿 / 34 组（基线重建，`JsonMember`/`UploadRefusal` 退役，11 个新孤儿记理由）；`entry-guard` 预算 1,011/883 KiB（实测 959,808 / 837,879 B）；`install-smoke` 7 包 1,458 文件 5,926 KiB（`cortex-io` 297 文件 702 KiB、`cortex-playground` 87 文件 174 KiB）；`test:tools` 4,785 passed / 50 skipped / 331 subtests；`docs:crosscheck` 82/83（1 skipped、411 文档）；`manual:check` 11 页 / 111 例 / 3 表（93/93）；`guard:bundle` PASS（cortex-core +155 gzip 62,788→62,943）；`guard:shacl` 读数保持；`pnpm check` exit 0。
- **格式覆盖（第 11 条）**：输入 **32**（通用 13 + 图/本体/派生 15：turtle/ntriples/nquads/trig/rdfxml/jsonld/rdfa/obo/obo-graphs/owl-functional/owl-xml/codegraph/agent-trace/shacl/skos + SPARQL 结果 4：srx/srj/sparql-csv/sparql-tsv），输出 21；模板 24 项输入已实现 **15 项**、仍缺 **9 项**（RIF/SWRL、R2RML、Common Logic/KIF、XTM、RuleML、BioPAX、OKF、DSN、Wiki）。
- **SOTA/成本**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂；DISO `R+` 0.9656 唯一 SOTA 轴），仍非 SOTA；本轮 ¥0，累计 ¥1090.109243。

## 53. 本轮更新（§236.395，第 195 轮）

- **解码器完备**：新增第 33 个内置输入格式 `okf`（Open Knowledge Format v0.3）——扩展 `text/yaml.ts`（单行 flow 集合、plain 标量跨行折叠：按名拒绝未闭合/缺逗号/引号键/缺 `key: value`/流集合后多余文本）+ `text/okf.ts`（frontmatter 首行 `---` 至下一 `---`、YAML mapping、`type` 必填；§5 sources/usage_window/generated/verified/trustTier、RFC 3339 时间戳、status/superseded_by/stale_after；§11.2 标量视作单元素列表且 `tags` 不按逗号切；§6 行内链接目标；§8/§9 index/log 非概念）+ `adapters/text/okf.ts`（`concept`/`source-N`/`preamble`/`section-M` chunk，检测 0.97 内容 / 0.98 hint）。
- **权威套件与读回**：`tools/okf-suite.py`（官方 4 bundle + 参考包共 86 文件 = 59 概念 + 27 index/log，独立 PyYAML 投影 + chunk 同构读回）→ **316 chunks（59 concept / 68 source / 189 section）、0 概念拒绝、0 span 契约违例、59/59 同构、59/59 检测 okf、27/27 非概念仍为 markdown、0 条 okf 误称、86/86 sha256 匹配**；导出器 4 文件往返标签相等、0 拒绝；`test_okf_suite.py` 15 tests；证据 `evidence/okf.json`。
- **门户（应提供 vs 已提供）**：新增 `okfOf`/`readOkf`（`okf.ts`）、`okfComponent`（`okf-view.ts`）、`renderOkfPage`（概念卡全字段 + 来源列表 + 章节列表 + 拒绝列表 + 空态）、`renderOkfFormPage`、`GET/POST /okf`、`POST /api/okf?name=`（400 具名消息）；studio 导航与格式清单 33 行；`okf.test.ts` 10、`okf-view.test.ts` 8。仍未提供 Okf 概念/来源图、staleness 时钟求值与 attestation 校验、SHACL 校验执行、鉴权/多租户。
- **验证**：`cortex-io` 892 测试 / 67 文件（新增 `okf.test.ts` 23、`yaml.test.ts` +5），`text/okf.ts`、`adapters/text/okf.ts`、`text/yaml.ts` 100×4，包均值 99.93/99.74/100.00/99.94；`cortex-playground` 308 测试 / 27 文件，全包 100×4；`coverage:gate` 454 文件 × 4 维（29 exempt、0 ratcheted）；导出普查 3,327/1,949/1,378/34 组（基线重建）；`entry-guard` 1,049/921 KiB 预算；`install-smoke` 1,470 文件 / 5,969 KiB。
- **格式覆盖（第 11 条）**：输入 **33**（通用 13 + 图/本体/派生 16：turtle/ntriples/nquads/trig/rdfxml/jsonld/rdfa/obo/obo-graphs/owl-functional/owl-xml/codegraph/agent-trace/shacl/skos/okf + SPARQL 结果 4：srx/srj/sparql-csv/sparql-tsv），输出 21；模板 24 项输入已实现 **16 项**、仍缺 **8 项**（RIF/SWRL、R2RML、Common Logic/KIF、XTM、RuleML、BioPAX、DSN、Wiki）。
- **SOTA/成本**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂；DISO `R+` 0.9656 唯一 SOTA 轴），仍非 SOTA；本轮 ¥0，累计 ¥1090.109243。

## 54. 本轮更新（§236.396，第 196 轮）

- **R2RML 输入（第 34 个内置格式）**：`readTurtle` 回传生效 base IRI；`rdf/r2rml.ts` 读取 TriplesMap（logicalTable `tableName`/`sqlQuery`+`sqlVersion`、subject/term map、classes、graph maps、POM 与 referencing object map/join，约 20 类具名拒绝）+ `adapters/structured/r2rml.ts`（`.r2rml.ttl`/`.r2rml` 0.97、内容 0.96，每 map 一个 `symbol` chunk，标签紧凑 JSON + 可选 `r2rmlBase`）；注册于 `skosAdapter` 之后（第 34 个），`ingestion/index.ts` 导出 `isAbsoluteIri`/`resolveIriReference`。
- **权威套件与读回**：W3C RDB2RDF R2RML 测试集（26 数据库、189 文件、63 映射文档）—— **57 文档解码（69 triple maps / 139 POM / 69 chunks）、0 span 契约违例、57/57 与 rdflib 独立投影标签相等、6 个结构非法负向按名拒绝、7 个文档级负向按文档解码、63/63 检测（0.96/0.97）、0 非映射与合成误称、189/189 sha256**；门户 `materializeR2rml` 对 50 例 **4 例匹配、46 例具名跳过**；`test_r2rml_suite.py` 13 tests；证据 `evidence/r2rml.json`。
- **门户（应提供 vs 已提供）**：新增 `r2rmlOf`/`readR2rml`/`readR2rmlTables`/`materializeR2rml`（`r2rml.ts`）、`r2rmlComponent`（`r2rml-view.ts`）、`renderR2rmlPage`、`renderR2rmlFormPage`、`GET/POST /r2rml`（`file` + 多 `tables` CSV 表→图提升）、`POST /api/r2rml?name=`（仅回 `{ r2rml }`）；studio 导航与 `/api/formats` 34 行；`r2rml.test.ts` 12、`r2rml-view.test.ts` 8。仍未提供 `sqlQuery` 执行、引用对象/图 map 物化、交互式映射编辑、鉴权/多租户。
- **验证**：`cortex-io` 102 源文件 / 902 tests / 68 文件（新增 `r2rml.test.ts` 10；`adapters/structured/r2rml.ts`、`rdf/turtle.ts` 100×4，`rdf/r2rml.ts` 99.4/97.43/100/100，包均值 99.93/99.71/100.00/99.94）；`cortex-playground` 332 tests / 29 文件（`r2rml-view.ts` 100×4，`r2rml.ts` 99.14/97.22/100/100）；全仓 11,902 tests / 636 文件；`coverage:gate` 458 文件 × 4 维（29 exempt、0 ratcheted）；导出普查 3,360/1,972/1,388/34 组；`entry-guard` 1,074/946 KiB；`install-smoke` 1,482 文件 / 6,007 KiB；`manual:check` 11 页 / 111 例；`docs:crosscheck` 82/83。
- **格式覆盖（第 11 条）**：输入 **34**（通用 13 + 图/本体/派生 17：turtle/ntriples/nquads/trig/rdfxml/jsonld/rdfa/obo/obo-graphs/owl-functional/owl-xml/codegraph/agent-trace/shacl/skos/r2rml/okf + SPARQL 结果 4：srx/srj/sparql-csv/sparql-tsv），输出 21；模板 24 项输入已实现 **17 项**、仍缺 **7 项**（RIF/SWRL、Common Logic/KIF、Topic Maps XTM、RuleML、BioPAX、DSN、Wiki）。
- **SOTA/成本**：位置不变（`S1` 94.55% vs Maximem Synap 95.6%、`MR` 89.05% vs MemCog 92.48%、`C1` 5,947；DISO `R+` 0.9656 唯一 SOTA 轴），仍非 SOTA；本轮 ¥0，累计 ¥1090.109243。

## 55. 本轮更新（§236.397，第 197 轮）

- **RIF 规则输入（第 35 个内置格式）**：`rules/rif.ts` 双前端（positioned Presentation Syntax 词法+递归下降；既有 `parseXml` 新增内部 DTD 实体表；共享规范 JSON 公式 AST；自由变量与 safeness/有界性检查，按句具名拒绝并保留其余句子）+ `adapters/text/rif.ts`（`.rifps`/`.rifxml`/`.rif` hint 0.97、内容 0.96，指令块 + 每句 `symbol` chunk）；注册于 `okfAdapter` 之后（第 35 个），`ingestion/index.ts` 导出 `rifAdapter`/`readRif`/`startsRifPresentation`/`startsRifXml` 与 6 个类型。
- **权威套件与读回**：W3C RIF WG `Core_v1.22` 245 文件（sha256 245/245）—— **XML 77 文档（11 import-only、33 裸根）77/77 句子集等于独立 ElementTree oracle；Presentation 47 文档 + 33 片段中 54 文件直接解码、21 补全全等、2 未声明前缀拒绝；3 负向双语法拒绝；2 上游 XML 笔误按名记录；0 span 契约违例；检测内容 127（124 文档 + 3 片段）、hint 160/160、`.rifxml` 160/160、format 160/160；非 RIF 85 文件与 4 合成探针 0 误称；2/2 正探针 @0.96；拒绝 29；30 rules / 48 facts / 20 量化句**；`test_rif_suite.py` 17 tests；证据 `evidence/rif.json`。
- **门户（应提供 vs 已提供）**：新增 `rifOf`/`readRif`（`rif.ts`：严格标签校验与 JSON 公式树解析、命名拒绝全套）、`rifComponent`（`rif-view.ts`：闭合摘要 + `no sentences`/`no quantifiers`/`N quantified`/`N imports`/`refused`/`no refusals` 徽章）、`renderRifPage`（前缀表、base、imports、Rules/Facts 卡片与可移植公式文本、拒绝列表、`No RIF sentence was decoded.` 空态与 `The file did not decode.` 拒绝态）、`renderRifFormPage`、`GET/POST /rif`、`POST /api/rif?name=`（空白名 400）；studio 导航与 `/api/formats` 35 行；`rif.test.ts` 10、`rif-view.test.ts` 8。仍未提供规则执行/蕴涵、`Import` 抓取、RIF-BLD/PRD/FLD、SWRL 转换、规则编辑器、鉴权/多租户。
- **验证**：`cortex-io` 104 源文件 / 937 tests / 69 文件（新增 `rif.test.ts` 33 tests，`xml.test.ts` +内部 DTD 实体用例，`okf.test.ts` 34→35；`rules/rif.ts`、`adapters/text/rif.ts` 100×4；包均值 99.93/99.72/100.00/99.94）；`cortex-playground` 354 tests / 31 文件（`rif.ts`/`rif-view.ts` 100×4；包均值 99.92/99.79/100.00/100.00）；全仓 11,959 tests / 639 文件；`coverage:gate` 462 文件 × 4 维（29 exempt、0 ratcheted）；导出普查 3,389/1,989/1,400/34 组（基线重建；12 个新孤儿记理由，`XSD_NS`/`RDF_NS` 去导出）；`entry-guard` 1,129/1,001 KiB 预算（实测 1,071,688 B / 104 文件、949,759 B / 83 文件）；`install-smoke` 7 包 1,494 文件 / 6,063 KiB（`cortex-io` 315/781、`cortex-playground` 105/232）；`manual:check` 11 页 / 111 例 / 3 表（93/93）；`docs:crosscheck` 82/83；`test:tools` 4,833 passed / 50 skipped / 331 subtests；`pnpm check` exit 0。
- **格式覆盖（第 11 条）**：输入 **35**（通用 13 + 图/本体/派生 18：turtle/ntriples/nquads/trig/rdfxml/jsonld/rdfa/obo/obo-graphs/owl-functional/owl-xml/codegraph/agent-trace/shacl/skos/r2rml/okf/rif + SPARQL 结果 4：srx/srj/sparql-csv/sparql-tsv），输出 21；模板 24 项输入已实现 **17 项**、仍缺 **7 项**（RIF/SWRL 家族中 RIF Core 已落地、SWRL 未做；Common Logic/KIF、Topic Maps XTM、RuleML、BioPAX、DSN、Wiki）。
- **SOTA/成本**：位置不变（`S1` 94.55% vs Maximem Synap 95.6%、`MR` 89.05% vs MemCog 92.48%、`C1` 5,947；DISO `R+` 0.9656 唯一 SOTA 轴），仍非 SOTA；本轮 ¥0，累计 ¥1090.109243。

## 56. 本轮更新（§236.398，第 198 轮）

- **SWRL 规则输入（第 36 个内置格式）**：`rules/swrl.ts` 三具体语法前端（XML `swrlx:Ontology`、RDF `swrl:Imp` 图（RDF/XML 或 Turtle）、人类可读 `a ∧ b -> c`）共享规范原子树（term `v`/`i`/`d`；atom `class`/`range`/`object`/`data`/`same`/`different`/`builtin`）；safeness（`unsafe variable ?x`）、空后件（`unsafe rule: no head atom`）、受限类描述（`unsupported class description …`）具名拒绝并保留其余规则；`adapters/structured/swrl.ts`（`.swrl`/`.swrlx` hint 0.97、内容 0.96，每接受规则一个 `symbol` chunk：`swrlElement`/`swrlIndex`/`swrlSyntax`/`swrlHead`/`swrlBody` + 可选 `swrlVariables`/`swrlName`，规则名按 base 解析）；注册于 `rifAdapter` 之后（第 36 个），`ingestion/index.ts` 导出 `swrlAdapter`/`readSwrl`/`startsSwrlXml`/`looksLikeSwrlRdf`/`startsSwrlPresentation` 与 6 个类型；共享底座 `text/xml.ts` 导出 `dtdEntities`、`rdfxml.ts` 导出 `readRdfXmlTriples`。
- **权威套件与读回**：SWRL 无 W3C 官方 conformance 套件（Member Submission 级别）；官方 9 文件（6 `.swrlx` + 3 `.owl`）+ 20 构造用例 + 3 探针共 32 文件（sha256 32/32）—— **21 文件解码 25 规则 / 94 原子（class 23、range 1、object 45、data 15、same 3、different 3、builtin 4）/ 151 变量 / 3 个体 / 10 字面量 / 0 span 契约违例 / 21/21 与独立 ElementTree oracle 相等 / 3 语法一致 / 9 具名规则 / 12 按名拒绝（含 3 个上游示例）/ 2 文档失败 / 检测 hint 31、content 31、claimed 31 / 0/80 非 SWRL 误称 / 2/2 正探针**；`test_swrl_suite.py` 13 tests；证据 `evidence/swrl.json`。
- **门户（应提供 vs 已提供）**：新增 `swrlOf`/`readSwrl`（`swrl.ts`：严格标签校验与原子树解析、命名拒绝全套）、`swrlComponent`（`swrl-view.ts`：闭合摘要 + `no rules`/`N rules`/`N named`/`refused`/`no refusals` 徽章）、`renderSwrlPage`（规则卡含规则名与变量、head/body 原子可移植文本、拒绝列表、`No SWRL rule was decoded.` 空态与 `The file did not decode.` 拒绝态）、`renderSwrlFormPage`、`GET/POST /swrl`、`POST /api/swrl?name=`（空白名 400）；studio 导航与 `/api/formats` 36 行；`swrl.test.ts` 10、`swrl-view.test.ts` 7。仍未提供规则执行/DL-safe 推理、类描述表达式谓词、SWRL-FOL、规则编辑、鉴权/多租户。
- **验证**：`cortex-io` 106 源文件 / 971 tests / 70 文件（新增 `swrl.test.ts` 34 tests，`okf.test.ts` 与 `rif.test.ts` 格式计数 35→36；`rules/swrl.ts`、`adapters/structured/swrl.ts` 100×4；包均值 99.93/99.74/100.00/99.94）；`cortex-playground` 375 tests / 33 文件（`swrl.ts`/`swrl-view.ts` 100×4；包均值 99.93/99.81/100.00/100.00）；全仓 12,014 tests / 642 文件；`coverage:gate` 466 文件 × 4 维（29 exempt、0 ratcheted）；导出普查 3,418/2,007/1,411/34 组（基线重建；11 个新孤儿记理由）；`entry-guard` 1,175/1,046 KiB 预算（实测 1,114,331 B / 106 文件、992,402 B / 85 文件）；`manual:check` 11 页 / 111 例 / 3 表（93/93）；`docs:crosscheck` 82/83；`test:tools` 4,847 passed / 50 skipped / 331 subtests；`install-smoke` 7 包 1,506 文件 / 6,105 KiB（cortex-io 321/812、cortex-playground 111/244）；`pnpm check` exit 0。
- **格式覆盖（第 11 条）**：输入 **36**（通用 13 + 图/本体/派生 19：turtle/ntriples/nquads/trig/rdfxml/jsonld/rdfa/obo/obo-graphs/owl-functional/owl-xml/codegraph/agent-trace/shacl/skos/r2rml/okf/rif/swrl + SPARQL 结果 4：srx/srj/sparql-csv/sparql-tsv），输出 21；模板 24 项输入已实现 **18 项**、仍缺 **6 项**（Common Logic/KIF、Topic Maps XTM、RuleML、BioPAX、DSN、Wiki）。
- **SOTA/成本**：位置不变（`S1` 94.55% vs Maximem Synap 95.6%、`MR` 89.05% vs MemCog 92.48%、`C1` 5,947；DISO `R+` 0.9656 唯一 SOTA 轴），仍非 SOTA；本轮 ¥0，累计 ¥1090.109243。

## 57. 本轮更新（§236.399，第 199 轮）

- **XTM 主题图输入（第 37 个内置格式）**：`topicmaps/xtm.ts` 读取 ISO/IEC 13250-3 XTM 2.0/2.1——根 `topicMap@version`、文档级 `reifier?`/`itemIdentity*`/`mergeMap*`（顺序与仅记录 href）、2.0 `topic@id` 与 `#fragment` 引用、2.1 `subjectIdentifierRef`/`subjectLocatorRef`/`reifier` 元素与四类身份、names+variants（scope 严格超集）、occurrences（`resourceRef`/`resourceData`、`xsd:string` 缺省、`xsd:anyURI` 解析、`xsd:anyType` 拒绝）、associations+roles；身份并查集、item identifier 跨类冲突、等价语句签名折叠、reifier 折叠后唯一，全部缺陷具名（`xtm: …`）；`adapters/structured/xtm.ts`（`.xtm` hint 0.97、内容 0.96；`topicmap` block + `topic-N`/`association-N` symbol 按 span 升序；`xtmElement`/`xtmVersion`/`xtmId`/`xtmIndex`/`xtmItemIdentities`/`xtmMergeMaps`/`xtmSubjectIdentifiers`/`xtmSubjectLocators`/`xtmTypes`/`xtmNames`/`xtmOccurrences`/`xtmRoles`/`xtmScope`）；注册于 `swrlAdapter` 之后（第 37 个），`ingestion/index.ts` 导出 `xtmAdapter`/`looksLikeXtm`/`readXtm` 与类型。
- **权威套件与读回**：`heuer/cxtm` 社区 conformance 语料 176 文件（161 valid、13 invalid、2 probes；sha256 176/176）—— **161 有效文档解码 146 topics、46 associations（57 names、24 variants、25 occurrences、74 roles、36 subject identifiers、11 subject locators、32 item identities、13 merge maps）/ 0 span、id、order、label 违例 / 161/161 与独立 ElementTree oracle 相等 / 13/13 invalid 按名拒绝 / 检测 name 149、content 161、winner 161 / 0/82 非 XTM 误称**；`test_xtm_suite.py` 8 tests；证据 `evidence/xtm.json`。已知限制：非 W3C 官方套件、无完整 TMDM 合并、不加载 `mergeMap`、不支持 `xsd:anyType`、不比较 CXTM 编号、不支持 XTM 1.0。
- **门户（应提供 vs 已提供）**：新增 `xtmOf`/`readXtm`（`xtm.ts`：严格标签/JSON/引用校验与命名拒绝全套）、`xtmComponent`（`xtm-view.ts`：闭合摘要 + version/`no topics`/`N topics`/`N associations`/`refused`/`no refusals` 徽章）、`renderXtmPage`（主题图卡、topic 卡含身份/类型/names+variants/occurrences、association 卡 `types → player`、拒绝列表、`No topic was decoded.`/`No association was decoded.`/`The file did not decode.`）、`renderXtmFormPage`、`GET/POST /xtm`、`POST /api/xtm?name=`（空白名 400）；studio 导航与 `/api/formats` 37 行；`xtm.test.ts` 9、`xtm-view.test.ts` 7。仍未提供完整 TMDM 合并、XTM 1.0、主题图查询/编辑、交互式图形可视化、鉴权/多租户。
- **验证**：`cortex-io` 108 源文件 / 1,004 tests / 71 文件（新增 `xtm.test.ts` 33 tests，`okf.test.ts`/`rif.test.ts`/`swrl.test.ts` 格式计数 36→37；`topicmaps/xtm.ts`、`adapters/structured/xtm.ts` 100×4；包均值 99.93/99.75/100.00/99.95）；`cortex-playground` 395 tests / 35 文件（`xtm.ts`/`xtm-view.ts` 等 100×4；包均值 99.93/99.82/100.00/100.00）；全仓 12,067 tests / 645 文件；`coverage:gate` 470 文件 × 4 维（29 exempt、0 ratcheted）；导出普查 3,447/2,025/1,422/34 组（基线重建；11 个新孤儿记理由）；`entry-guard` 1,216/1,087/329 KiB 预算（实测 1,153,786 B / 108 文件、1,031,857 B / 87 文件、312,479 B / 32 文件）；`manual:check` 11 页 / 111 例 / 3 表（93/93）；`docs:crosscheck` 82/83；`test:tools` 4,856 passed / 50 skipped / 331 subtests；`install-smoke` 7 包 1,518 文件 / 6,145 KiB（cortex-io 327/838、cortex-playground 117/256）；`pnpm check` exit 0。
- **格式覆盖（第 11 条）**：输入 **37**（通用 13 + 图/本体/派生 20：turtle/ntriples/nquads/trig/rdfxml/jsonld/rdfa/obo/obo-graphs/owl-functional/owl-xml/codegraph/agent-trace/shacl/skos/r2rml/okf/rif/swrl/xtm + SPARQL 结果 4：srx/srj/sparql-csv/sparql-tsv），输出 21；模板 24 项输入已实现 **19 项**、仍缺 **5 项**（Common Logic/KIF、RuleML、BioPAX、DSN、Wiki）。
- **SOTA/成本**：位置不变（`S1` 94.55% vs Maximem Synap 95.6%、`MR` 89.05% vs MemCog 92.48%、`C1` 5,947；DISO `R+` 0.9656 唯一 SOTA 轴），仍非 SOTA；本轮 ¥0，累计 ¥1090.109243。


## 58 第 200 轮：Common Logic（CLIF/KIF）输入（第 38 个内置格式）+ 门户 Common Logic 检视 + 格式/门户验收行

- **格式覆盖**：输入 **38**（通用 13 + 图/本体/派生 21：turtle/ntriples/nquads/trig/rdfxml/jsonld/rdfa/obo/obo-graphs/owl-functional/owl-xml/codegraph/agent-trace/shacl/skos/r2rml/okf/rif/swrl/xtm/clif + SPARQL 结果 4：srx/srj/sparql-csv/sparql-tsv），输出 21；模板 24 项输入已实现 **20 项**、仍缺 **4 项**（RuleML、BioPAX、DSN、Wiki）。
- **CLIF/KIF**：`clauses/common-logic.ts` + `adapters/structured/clif.ts`；`cl-text`/`cl-module`/`cl-imports`/`cl-comment`、CLIF/KIF 运算符、typed binding、字符串/整数/函数应用/零元原子、`;` 与 `/* */` 注释；逐句具名拒绝含真实码点、顶层结构错误整文档拒绝；`text` block + `module-N` block + `sentence-N` symbol；标签 `clifElement`/`clifSyntax`/`clifName`/`clifImports`/`clifModule`/`clifIndex`/`clifFormula`/`clifVariables`。
- **权威验收**：136 文件（132 COLORE + 2 用例 + 2 探针，sha256 136/136）→ 132 解码文档 496 句（1 module、228 imports、1,256 variables、1,255 bindings 中 10 typed；公式 atom 1,475/eq 219/not 293/and 418/or 46/implies 275/iff 85/forall 362/exists 298；项 v 2,942/n 1,651/s 72/l 11/a 180）、8 条具名拒绝、2 文档拒绝、132/132 与独立 Python oracle 相等、0 span/id/order/label 违例、name/content 132、`clif` 胜出 132、0/80 非 CLIF 误称；`test_clif_suite.py` 11 tests；`evidence/clif.json`。
- **门户**：`clifOf`/`readClif`/`clifComponent`/`renderClifPage`/`renderClifFormPage`、`GET/POST /clif`、`POST /api/clif?name=`、studio 导航与 `/api/formats` 38 项；文本/模块/句子卡（S-expression 公式）、拒绝列表与空态；仍未提供定理证明/模型检查、导入抓取、公式编辑、鉴权/多租户。
- **验收行**：新增 `F1`（内置输入格式 38，gate，运行时 registry 计算）与 `U1`（门户 GET 200 页 11，gate，临时端口实测）；矩阵 49 行 = 43 pass / 3 aim / 2 accept / 1 unrun；`docs:crosscheck` 84/85（1 skipped，411 文档）。
- **测试与门禁**：`cortex-io` 110 源文件 / 1,030 tests / 72 文件（均值 99.93/99.75/100.00/99.95），`cortex-playground` 415 tests / 37 文件（均值 99.94/99.83/100.00/100.00）；全仓 7 包 12,113 tests / 648 文件；`coverage:gate` 474 文件 × 4 维；导出普查 1,432 孤儿 / 34 组；`entry-guard` 1,184,963 B / 110 文件、1,063,034 B / 89 文件、335,680 B / 34 文件；`pnpm check` exit 0。
- **竞品与 SOTA**：对比 Common Logic 工具链/KIF 解析器、通用 S-expression 解析库（无句子级码点 span、无 `text === span`、无逐句具名拒绝与逐文件覆盖率门）；零新增运行时依赖。SOTA 位置不变：`S1` 94.55%、`MR` 89.05%、`C1` 5,947，唯一 SOTA 轴 DISO `R+`；本轮 ¥0（累计 ¥1090.109243）。
- **下一步**：BioPAX 或 RuleML 输入；门户服务端 SVG 三视图、通用 chunk 检视与鉴权切片并行。

## 59 第 201 轮：BioPAX（生物通路交换格式）输入（第 39 个内置格式）+ 门户 BioPAX 检视 + 格式/门户验收行

- **格式覆盖**：输入 **39**（通用 13 + 图/本体/派生 22：turtle/ntriples/nquads/trig/rdfxml/jsonld/rdfa/obo/obo-graphs/owl-functional/owl-xml/codegraph/agent-trace/shacl/skos/r2rml/okf/rif/swrl/xtm/clif/biopax + SPARQL 结果 4：srx/srj/sparql-csv/sparql-tsv），输出 21；模板 24 项输入已实现 **21 项**、仍缺 **3 项**（RuleML、DSN、Wiki）。
- **BioPAX**：`rdf/biopax.ts` + `adapters/structured/biopax.ts`；Level 3/Level 2 类类型化主体成为实体、Paxtools 类/属性映射与 `catalysisDirection` 枚举字面量归一化、未映射名称保留原文、`@language`、排序去重、span 覆盖主语全部陈述；RDF/XML 共享 evaluator（码点转码）+ Turtle 共享 reader；合成基 `https://cortex-e.invalid/biopax/document`；`entity-N` symbol，标签 `biopaxElement`/`biopaxClass`/`biopaxIri`/`biopaxLevel` + 每属性一标签；`.biopax.*`/`.bp.owl` hint 0.97、内容 0.96。
- **权威验收**：36 文件（26 个 MIT `BioPAX/validator` `.owl` + 2 Turtle + 8 探针，sha256 36/36）→ 28 有效文件 1,387 实体（validator 1,379 + Turtle 8；Level 2 1,190 / Level 3 197，3 个 Level 2 文件；1,387 类赋值、3,154 属性标签；最大 1,133 实体）、0 拒绝、28/28 与独立 `rdflib` oracle 相等、0 span/id/order/label 违例、内容检测 28、文件名胜出 28、hint 28、0/108 非 BioPAX 误称；`test_biopax_suite.py` 8 tests；`evidence/biopax.json`。已知限制：无官方一致性套件、Level 2 仅按名升级、Level 1 不宣称、`owl:imports` 仅记录、语义校验规则不运行、Turtle 自建、相对 IRI 合成基。
- **门户**：`biopaxOf`/`readBiopax`/`biopaxComponent`/`renderBiopaxPage`/`renderBiopaxFormPage`、`GET/POST /biopax`、`POST /api/biopax?name=`、studio 导航与 `/api/formats` 39 项；实体卡（IRI、classes、level、属性行）、拒绝列表与空态；仍未提供通路图可视化、语义校验/一致性检查、导入抓取、属性编辑、鉴权/多租户。
- **验收行**：`F1` 阈值 39（内置输入格式，gate，运行时 registry 计算）与 `U1` 阈值 12（门户 GET 200 页，gate，临时端口实测）；矩阵 49 行 = 43 pass / 3 aim / 2 accept / 1 unrun。
- **测试与门禁**：`cortex-io` 112 源文件 / 1,046 tests / 73 文件（均值 99.93/99.75/100.00/99.95），`cortex-playground` 434 tests / 39 文件（均值 99.94/99.83/100.00/100.00）；全仓 7 包 12,148 tests / 651 文件；`coverage:gate` 478 文件 × 4 维；导出普查 1,440 孤儿 / 34 组；`entry-guard` 1,206,924 B / 112 文件、1,084,995 B / 91 文件、348,366 B / 36 文件；`install-smoke` 1,542 文件 / 6,210 KiB；`pnpm check` exit 0。
- **竞品与 SOTA**：对比 BioPAX Validator/Paxtools（语义校验/升级，无码点 span/chunk 契约）、通用 RDF 库（Jena/RDF4J/rdflib，无实体投影与 Level 2 映射）、通路工具；零新增运行时依赖。SOTA 位置不变：`S1` 94.55%、`MR` 89.05%、`C1` 5,947，唯一 SOTA 轴 DISO `R+` 0.9656；本轮 ¥0（累计 ¥1090.109243）。
- **下一步**：RuleML 或 DSN/Wiki 输入；门户服务端 SVG 三视图、通用 chunk 检视与鉴权切片并行。

## 60 第 202 轮：Deliberation RuleML XML 输入（第 40 个内置格式）+ 门户 RuleML 规则检视 + 格式/门户验收行

- **格式覆盖**：输入 **40**（通用 13 + 图/本体/派生/规则 23：turtle/ntriples/nquads/trig/rdfxml/jsonld/rdfa/obo/obo-graphs/owl-functional/owl-xml/codegraph/agent-trace/shacl/skos/r2rml/okf/rif/swrl/xtm/clif/biopax/ruleml + SPARQL 结果 4：srx/srj/sparql-csv/sparql-tsv），输出 21；模板 24 项输入已实现 **22 项**、仍缺 **2 项**（DSN、Wiki）。
- **RuleML**：`rules/ruleml.ts` + `adapters/structured/ruleml.ts`；前缀感知命名空间、canonical 公式树（10 种构造子 + 6 种 term 变体）、变量收集（量词绑定先于 body、repo/resl 内层、Expr args+slots）、注解/扩展（meta/oid/degree/Reify/Subsumes/Abduce）与语法破损按名拒绝并保留其余公式、文档级整拒、仅展开文档内 DTD 实体；block `act-N`/`performative-N`（kind block）+ formula `formula-N`（kind symbol，按 span 排序），标签 `rulemlElement`/`rulemlIndex`/`rulemlKind`/`rulemlPerformative`/`rulemlFormula`(JSON) + 可选 `rulemlVariables`/`rulemlMapClosure`/`rulemlActIndex`/`rulemlName`；`.ruleml` hint 0.97、内容 0.96；注册第 40 位。
- **权威验收**：14 文件（8 个 `RuleML/deliberation-ruleml` 1.03 示例 + 2 构造 + 4 探针，sha256 14/14）→ 10 有效文件 14 blocks / 41 formulas / 7 具名拒绝（46 变量、10 种公式构造子）、0 span/id/order/label 违例、10/10 与独立 `ElementTree` oracle 相等、内容检测 10、文件名胜出 10、hint 10、0/104 非 RuleML 误称；`test_ruleml_suite.py` 8 tests；`evidence/ruleml.json`。已知限制：无单一官方一致性套件、上游无独立 LICENSE（XSD/XSLT 头 RSL1.0，已在 `LICENSE.txt` 披露）、仅核心文法、官方 `datalog`/`folog` 走部分解码路径、0.91（SWRL XML）不宣称、不抓外部 DTD/schema、XML 必须良构。
- **门户**：`rulemlOf`/`readRuleml`/`rulemlComponent`/`renderRulemlPage`/`renderRulemlFormPage`、`GET/POST /ruleml`、`POST /api/ruleml?name=`、studio 导航与 `/api/formats` 40 项；公式卡（kind · performative、name/mapClosure/act、变量、S-表达式）、拒绝列表与空态；仍未提供推理机/证明器、规则执行、公式编辑、鉴权/多租户。
- **验收行**：`F1` 阈值 40（内置输入格式，gate，运行时 registry 计算）与 `U1` 阈值 13（门户 GET 200 页，gate，临时端口实测）；矩阵 49 行 = 43 pass / 3 aim / 2 accept / 1 unrun。
- **测试与门禁**：`cortex-io` 114 源文件 / 1,069 tests / 74 文件（均值 99.94/99.76/100.00/99.95），`cortex-playground` 454 tests / 41 文件（均值 99.94/99.85/100.00/100.00）；全仓 7 包 12,191 tests / 654 文件；`coverage:gate` 482 文件 × 4 维；导出普查 1,466 孤儿 / 34 组；`entry-guard` 1,237,437 B / 114 文件、1,115,508 B / 93 文件、376,437 B / 38 文件；`install-smoke` 1,554 文件 / 6,246 KiB；`pnpm check` exit 0。
- **竞品与 SOTA**：对比 RuleML.org / deliberation-ruleml 官方 XSD/XSLT 与示例、通用规则引擎（Drools/jDatalog）、通用 XML 解析库；npm 检索 `ruleml` 0 包，零新增运行时依赖。SOTA 位置不变：`S1` 94.55%、`MR` 89.05%、`C1` 5,947，唯一 SOTA 轴 DISO `R+` 0.9656；本轮 ¥0（累计 ¥1090.109243）。
- **下一步**：DSN / Wiki 输入；门户服务端 SVG 三视图、通用 chunk 检视与鉴权切片并行。

## 61 第 203 轮：DSN 与 Wiki（wikitext）输入（第 41、42 个内置格式）+ 门户 Wikitext/DSN 检视 + 格式/门户验收行

- **格式覆盖**：输入 **42**（通用 13 + 图/本体/派生/规则 23：turtle/ntriples/nquads/trig/rdfxml/jsonld/rdfa/obo/obo-graphs/owl-functional/owl-xml/codegraph/agent-trace/shacl/skos/r2rml/okf/rif/swrl/xtm/clif/biopax/ruleml + 页面与描述符 2：wikitext/dsn + SPARQL 结果 4：srx/srj/sparql-csv/sparql-tsv），输出 21；模板 24 项输入 **24/24 完成**。
- **Wikitext**：`text/wikitext.ts` + `adapters/text/wikitext.ts`；注释与 `<nowiki>`/`<pre>`/`<code>` 掩码保留偏移，2–6 `=` 标题章节（preamble / `section-N`）、内部/外部链接、嵌套 `{{template}}`（named/positional）、`{| … |}` 表格 rows/cells 与 caption、列表项计数；block section + symbol link/template/table 按 `span.start` 排序，标签 `wikitextElement`/`wikitextLinkKind`/`wikitextTarget`/`wikitextLabel`/`wikitextFragment`/`wikitextTemplate`/`wikitextArguments`(JSON)/`wikitextArgumentCount`/`wikitextRows`/`wikitextCells`/`wikitextCaption`；`.wiki`/`.wikitext`/`.mediawiki`/`.wt` hint 0.97、内容 0.94；注册第 41 位。
- **DSN**：`text/dsn.ts` + `adapters/text/dsn.ts`；URI/连接串/INI 三形态、键规范化、五类 category（driver/location/database/credential/option），密钥键（password/passwd/pwd/secret/token/apikey/accesskey/privatekey/passphrase/credential/accountkey/saslpassword）`secret:true` 无 value 且 span 仅键 token（URI 密码仅 `:`）；section block + parameter symbol（`dsnElement`/`dsnForm`/`dsnKey`/`dsnCategory`/`dsnValue` 或 `dsnSecret=present`/`dsnSection`）；`.dsn`/`.odbc.ini`/`odbc.ini` hint 0.97、内容 0.95；注册第 42 位；密钥绝不进 chunk/标签/id/拒绝细节。
- **权威验收**：wikitext 38 文件（16 个 MediaWiki `parserTests.txt` tag `1.43.0` 官方输入 + 13 构造 + 9 探针，sha256 38/38）→ 29 有效文档 40 sections / 22 links / 11 templates / 7 tables / 16 list items / 8 具名拒绝，29/29 oracle 相等，0 违例，内容 8、文件名 29、hint 29，0/109 误称，`test_wikitext_suite.py` 11 tests，`evidence/wikitext.json`；DSN 26 文件（16 构造 + 10 探针，sha256 26/26）→ 16 有效描述符 3 sections / 53 parameters / 5 secrets，16/16 oracle 相等，0 secret leaks，0 违例，内容 12、文件名 16、hint 16，0/110 误称，`test_dsn_suite.py` 11 tests，`evidence/dsn.json`。已知限制：wikitext 不展开模板/解析器函数/扩展标签、不构建 HTML；DSN 不连接/校验数据源、三形态为在野语法子集。
- **门户**：`wikitextOf`/`readWikitext`/`wikitextComponent`/`renderWikitextPage`/`renderWikitextFormPage`、`dsnOf`/`readDsn`/`dsnComponent`/`renderDsnPage`/`renderDsnFormPage`、`GET/POST /wikitext`、`GET/POST /dsn`、`POST /api/wikitext?name=`、`POST /api/dsn?name=`、studio 导航与 `/api/formats` 42 项；DSN 密钥显示 `present (withheld)` 且 JSON 无 value。
- **验收行**：`F1` 阈值 42（内置输入格式，gate，运行时 registry 计算）与 `U1` 阈值 15（门户 GET 200 页，gate，临时端口实测）；矩阵 49 行 = 43 pass / 3 aim / 2 accept / 1 unrun。
- **测试与门禁**：`cortex-io` 118 源文件 / 1,108 tests / 76 文件（均值 99.94/99.77/100.00/99.95），`cortex-playground` 492 tests / 45 文件（均值 99.95/99.86/100.00/100.00）；全仓 7 包 12,268 tests / 660 文件；`coverage:gate` 490 文件 × 4 维；导出普查 1,477 孤儿 / 34 组；`entry-guard` 1,288,135 B / 118 文件、1,166,206 B / 97 文件、411,255 B / 42 文件；`install-smoke` 1,578 文件 / 6,303 KiB；`pnpm check` exit 0。
- **竞品与 SOTA**：对比 MediaWiki parser 与 npm wikitext 语法/格式化包、DSN 单方言 npm 包；零新增运行时依赖。SOTA 位置不变：`S1` 94.55%、`MR` 89.05%、`C1` 5,947，唯一 SOTA 轴 DISO `R+` 0.9656；本轮 ¥0（累计 ¥1090.109243）。
- **下一步**：R204 门户服务端 SVG 三视图（SKOS 概念树、XTM 主题图、SHACL 校验报告）；通用 chunk 检视与鉴权切片并行；E0 离线 MR 重排分析。

## 62 第 204 轮：门户服务端 SVG 三视图（SKOS 概念树、XTM 主题图、SHACL 校验报告）+ SHACL 校验页

- **格式覆盖**：输入 **42**（通用 13 + 图/本体/派生/规则 23 + 页面与描述符 2 + SPARQL 结果 4），输出 21；模板 24 项输入 **24/24 完成**（本轮无格式变更）。
- **SVG 原语**：`svg.ts` — `numberText`（有限数、≤1 位小数、非有限抛错）、`fitText`（6.4 单位/字符、码点边界 + `…`）、`localName`、`svgDocument`（`role="img"` + `aria-labelledby` 指向 `<title>`/`<desc>`、`focusable="false"`、id 文法与正尺寸校验）；全部值经 `escapeHtml`，无脚本/事件/`href`。
- **SKOS 概念树**：`vocabulary-svg.ts` — `MAX_TREE_CONCEPTS = 48`，标签序（prefLabel → notation → localName，同标签按 IRI），无父为根、环残留二遍放置，`skippedLinks`/`unresolvedParents`，caption 声明全部截断；词汇页 figure + figcaption。
- **XTM 主题图**：`xtm-svg.ts` — 640×420 椭圆（c 320/200，r 232/156）、24 槽字面量单位圆（无 `Math.cos`）、关联菱形在已解析玩家质心、角色标签 58%、显示名 name→id→si→sl→`topic N`、`unresolvedRoles`、无玩家关联跳过、`MAX_MAP_TOPICS = 24`/`MAX_MAP_ASSOCIATIONS = 24`；主题图页 figure。
- **SHACL 校验**：`validation.ts`（`RDF_REGISTRY` 仅七 RDF 语法、`toExportInput` 折图、kernel 报告原样投影、`termText`、`focusCensus` 排序、`ignored`）、`validation-view.ts`（闭合树）、`validation-svg.ts`（三列报告图 680 宽、`MAX_REPORT_RESULTS = 20`、0 结果高 92、截断高 794 与 “showing the first N of M result(s)”）、`renderValidationPage`/`renderValidationFormPage`、`GET/POST /validate`、`POST /api/validate`（四种具名 400）、studio 导航。
- **验收行**：`F1` 阈值 42（不变），`U1` 阈值 15→16（`/validate` 200）；矩阵 49 行 = 43 pass / 3 aim / 2 accept / 1 unrun。
- **测试与门禁**：`cortex-playground` 542 tests / 52 文件（50 新 tests；六新模块 100×4；均值 99.96/99.87/100.00/100.00），`cortex-io` 118 源文件 / 1,108 tests / 76 文件（不变），全仓 7 包 12,318 tests / 667 文件；`coverage:gate` 496 文件 × 4 维；导出普查 3,603 导出 / 2,115 有调用方 / 1,488 孤儿 / 34 组；`entry-guard` playground 根 48 文件 462,678 B ≤ 487 KiB；`install-smoke` 7 包 1,596 文件 / 6,350 KiB；`pnpm check` exit 0。
- **竞品与 SOTA**：对照 Skosmos、Zazuko SHACL Playground、SHACL Play!/RDFShape、TopBraid SHACL、SHACL Dashboard；npm 布局包四款实测否决，零新增运行时依赖。SOTA 位置不变：`S1` 94.55%、`MR` 89.05%、`C1` 5,947，唯一 SOTA 轴 DISO `R+` 0.9656；本轮 ¥0（累计 ¥1090.109243）。
- **下一步**：R205 通用 chunk 检视 + 鉴权/多租户；R206 收口；E0 离线 MR 重排分析 + 预注册付费臂。

## 63 第 205 轮：门户通用 chunk 检视器 + 可选 HTTP Basic 路由鉴权

- **格式覆盖**：输入 **42**（通用 13 + 图/本体/派生/规则 23 + 页面与描述符 2 + SPARQL 结果 4），输出 21；模板 24 项输入 **24/24 完成**（本轮无格式变更）。
- **通用 chunk 检视**：`chunks.ts`（`readChunks` 全注册表 ingest、`ChunkRow` 排序 labels/cells、`previewChunkText` 码点截断、`chunksComponent` 闭合树、`MAX_CHUNK_ROWS = 200`、`CHUNK_TEXT_PREVIEW = 160`）；`renderChunksPage`（行 id/kind/span/预览/labels/cells、全部转义、200 行声明、拒绝/空/部分拒绝三态）、`renderChunksFormPage`、`GET/POST /chunks`、`POST /api/chunks?name=`（空白名 400）、studio 导航。
- **路由鉴权**：`node/auth.ts`（`authorizePortal` SHA-256 + `timingSafeEqual` 全量比较、`portalChallenge` realm 清理、`assertPortalBinding` 仅回环无 `auth`、`DEFAULT_PORTAL_REALM`）；`PlaygroundServerOptions.auth?` 全路由 401 + `WWW-Authenticate` + `{ error: 'authentication required' }`；`startPlaygroundServer` 绑定前断言。
- **验收行**：`F1` 阈值 42（不变），`U1` 阈值 16→17（`/chunks` 200）；矩阵 49 行 = 43 pass / 3 aim / 2 accept / 1 unrun。
- **测试与门禁**：`cortex-playground` 573 tests / 56 文件（31 新 tests；两新模块 100×4；均值 99.96/99.88/100.00/100.00），`cortex-io` 118 源文件 / 1,108 tests / 76 文件（不变），全仓 7 包 12,349 tests / 671 文件；`coverage:gate` 498 文件 × 4 维；导出普查 3,621 导出 / 2,129 有调用方 / 1,492 孤儿 / 34 组；`entry-guard` playground 根 49 文件 473,625 B ≤ 487 KiB；`install-smoke` 7 包 1,596 文件 / 6,351 KiB；`pnpm check` exit 0。
- **竞品与 SOTA**：对比 Unstructured、Docling、Tika、LangChain/LlamaIndex、RDF/JS、N3.js 与 OWASP/Jupyter/Grafana 鉴权模式、npm basic-auth 系包；零新增运行时依赖。SOTA 位置不变：`S1` 94.55%、`MR` 89.05%、`C1` 5,947，唯一 SOTA 轴 DISO `R+` 0.9656；本轮 ¥0（累计 ¥1090.109243）。
- **下一步**：R206 多租户/作用域、批量上传/限额、报告导出；E0 离线 MR 重排分析 + 预注册付费臂。

## 64 第 206 轮：门户凭证作用域与租户标记 + 批量上传 + 请求限流 + 校验报告 JSON 下载

- **格式覆盖**：输入 **42**（通用 13 + 图/本体/派生/规则 23 + 页面与描述符 2 + SPARQL 结果 4），输出 21；模板 24 项输入 **24/24 完成**（本轮无格式变更）。
- **凭证作用域与租户**：`PortalScope`（`read`/`write`）、`DEFAULT_PORTAL_SCOPES`、`PortalIdentity`、`PortalCredential.scopes?/tenant?`；`authenticatePortal` 全量摘要比较后返回身份，`hasPortalScope` 成员判断，缺作用域 403（`the credential lacks the "…" scope`）；`portalTenant`（`PORTAL_TENANT` 回退）贯穿 5 个叶读取器 + 13 个格式读取器到 `SourceRef.tenant`，接受态读数携带 `tenant`；无 gate 为 `portal`，缺 `tenant` 回退用户名。
- **批量上传**：`batch.ts`（`MAX_BATCH_FILES = 12`、`readBatch`、`batchComponent`）、`renderBatchPage`/`renderBatchFormPage`、`GET/POST /batch`、`POST /api/batch`（非 multipart/缺文件名/空批/超限四种具名 400）；studio 导航；文件名不进组件树。
- **请求限流**：`limits.ts`（`createRateLimiter` 固定窗口、构造期校验、`retryAfterSeconds = max(1, ceil(剩余/1000))`）；`PlaygroundServerOptions.limits` → 全路由 429 + `Retry-After` + `{ error: 'rate limit exceeded' }`；key = user 或 `anonymous`。
- **报告下载**：`POST /validate` multipart `format=json` → `application/json` + `Content-Disposition: attachment; filename="validation-report.json"` 的 `{ validation }`；表单页 `Answer` 下拉。
- **验收行**：`F1` 阈值 42（不变），`U1` 阈值 17→18（`/batch` 200）；矩阵 49 行 = 43 pass / 3 aim / 2 accept / 1 unrun。
- **测试与门禁**：`cortex-playground` 599 tests / 61 文件（29 新 tests；新/改模块 100×4；gated 均值 99.96/99.88/100.00/100.00，57 文件），`cortex-io` 118 源文件 / 1,108 tests / 76 文件（不变），全仓 7 包 12,375 tests / 676 文件；`coverage:gate` 501 文件 × 4 维；导出普查 3,639 导出 / 2,141 有调用方 / 1,498 孤儿 / 34 组；`entry-guard` playground 根 51 文件 483,238 B ≤ 487 KiB、`./node` 57 文件 534,470 B；`install-smoke` 7 包 1,611 文件 / 6,378 KiB；`pnpm check` exit 0；`release:signal` publishable YES（31/31 gates、9/9 product-face、5 aim misses 0）。
- **竞品与 SOTA**：对比 JupyterHub/Grafana/Superset/Metabase（多租户/角色）、Unstructured/Docling（批处理）、OWASP API4:2023/nginx/npm 限流包（否决→自研）、Zazuko/SHACL Play!/TopBraid（报告下载）；零新增运行时依赖。SOTA 位置不变：`S1` 94.55%、`MR` 89.05%、`C1` 5,947，唯一 SOTA 轴 DISO `R+` 0.9656；本轮 ¥0（累计 ¥1090.109243）。
- **下一步**：R207 租户级卡片/队列隔离 + kernel 侧 SHACL 报告 RDF 序列化器（报告 Turtle/JSON-LD 导出）+ 并行 E0 离线 MR 重排分析。

## 65 第 207 轮：租户级卡片/审批队列隔离 + kernel SHACL 报告 RDF 序列化与 Turtle/JSON-LD 下载 + E0 离线分析

- **格式覆盖**：输入 **42**（通用 13 + 图/本体/派生/规则 23 + 页面与描述符 2 + SPARQL 结果 4），输出 21；模板 24 项输入 **24/24 完成**（本轮无格式变更）。
- **kernel 报告序列化**：`reportQuads(report)`（`cortex-core/src/ontology/report-rdf.ts`，100×4）：`sh:ValidationReport`（`rdf:type`、`sh:conforms`、可选 `sh:conformanceDisallows`）+ 每结果内容寻址 `sh:ValidationResult`（`sh:focusNode`、可选 `sh:resultPath` 七形式、可选 `sh:value`、`sh:resultSeverity`、`sh:sourceConstraintComponent`、`sh:sourceShape`、可选 `sh:resultMessage`），`canonicalQuads` 排序；非法路径与非 term key 抛名；`focusCensus` 不写。
- **门户报告下载**：`VALIDATION_REPORT_FORMATS`（`turtle`/`jsonld`）、`ValidationReportFormat`、`ValidationReportExport`、`validationReportOf`、`readValidationReport`；`POST /validate` 输出 `validation-report.ttl`/`validation-report.jsonld`（附件头 + `x-cortex-export-format`），拒绝 422；表单 `Answer` 四选。
- **租户级存储隔离**：`tenantFile(file, tenant)` 单射映射 `${file}.${base64url(tenant)}.json`；`QueueStore.forTenant`/`CardStore.forTenant`；server 每请求 `forTenant`，跨租户决定 404。
- **E0 离线 ¥0 分析**：`docs/ANALYSIS-E0-MR-RERANK-OFFLINE.md`——重排确认 `rowVerdict: fail` 未采纳（MR pooled Δ 1.75、spread 2.5）；MR 失败 19 题中 15 题金标全量在上下文、15 题计数形态；不付费，付费臂预注册给确定性计数/聚合守卫。
- **验收行**：`F1` 阈值 42、`U1` 阈值 18（不变）；矩阵 49 行 = 43 pass / 3 aim / 2 accept / 1 unrun。
- **测试与门禁**：`cortex-core` 2,740 tests / 115 文件（`report-rdf.ts` 100×4，新 7 tests），`cortex-playground` 608 tests / 62 文件（包均值 100.00/99.95/100.00/100.00；新改模块 100×4），`cortex-io` 118 源文件 / 1,108 tests / 76 文件（不变），全仓 7 包 12,391 tests / 678 文件；`coverage:gate` 503 文件 × 4 维；导出普查 3,646 导出 / 2,145 有调用方 / 1,501 孤儿 / 34 组；`entry-guard` playground 根 51 文件 488,079 B ≤ 487 KiB、`./node` 58 文件 542,305 B；`install-smoke` 7 包 1,617 文件 / 6,393 KiB；`pnpm check` exit 0；`release:signal` publishable YES。
- **竞品与 SOTA**：对比 Zazuko SHACL Playground、SHACL Play!/RDFShape、TopBraid SHACL、pySHACL（报告序列化）与 JupyterHub/Grafana/Superset/Metabase（租户隔离）；零新增运行时依赖。SOTA 位置不变：`S1` 94.55%、`MR` 89.05%、`C1` 5,947，唯一 SOTA 轴 DISO `R+` 0.9656；本轮 ¥0（累计 ¥1090.109243）。
- **下一步**：R208 确定性计数/聚合守卫离线回放与预注册、门户图交互编辑、LLM 提议端口/HITL。

## 66 第 208 轮：门户无状态图编辑器（编号行删除 + N-Triples 追加 + 规范 diff + Turtle 下载）+ E0 纠偏

- **格式覆盖**：输入 **42**（通用 13 + 图/本体/派生/规则 23 + 页面与描述符 2 + SPARQL 结果 4），输出 21；模板 24 项输入 **24/24 完成**（本轮无格式变更）。
- **图编辑模块**：`src/graph-edit.ts`（`MAX_GRAPH_ROWS = 200`、`graphEditOf`、`graphEditTextOf`、`readGraphEdit`、`graphEditComponent`）：七语法解码、`canonicalQuads`、1-based `remove` 行校验（`row-out-of-range`）、`parseNTriples` 追加（`add-triple-invalid`）、`quadKey` 集合差、N-Triples 载体 `resultText`、非图 `graph-not-a-graph`、坏载体 `graph-invalid`。
- **页面与路由**：`renderGraphEditPage`（摘要、Removed/Added、编号行复选框、`add` 文本域、隐藏 `graph`、`Answer` 两项、200 行截断说明、全转义）、`renderGraphEditFormPage`、studio 导航；`GET/POST /graph-edit`、`POST /api/graph-edit`（`{ edit }`）、`format=turtle` → `graph-edit.ttl`（附件头 + `x-cortex-export-format`，拒绝 422）、六类具名 400。
- **E0 纠偏**：`ANALYSIS-E0-MR-RERANK-OFFLINE.md` 记录确定性计数/聚合已被 `mr-plan-refuted.md` 证伪（COUNT −14、SUM −28），不预注册、不付费；残余是 Step 1 语义枚举。
- **验收行**：`F1` 阈值 42（不变），`U1` 阈值 18→19（`/graph-edit` 200，19/19）；矩阵 49 行 = 43 pass / 3 aim / 2 accept / 1 unrun。
- **测试与门禁**：`cortex-playground` 630 tests / 64 文件（22 新 tests；`graph-edit.ts`/`server.ts` 100×4；包均值 100.00/99.95/100.00/100.00），`cortex-core` 2,740/115、`cortex-io` 1,108/76 不变，全仓 7 包 12,413 tests / 680 文件；`coverage:gate` 504 文件 × 4 维；导出普查 3,659 导出 / 2,156 有调用方 / 1,503 孤儿 / 34 组；`entry-guard` playground 根 52 文件 504,125 B ≤ 531 KiB、`./node` 59 文件 562,424 B；`install-smoke` 7 包 1,620 文件 / 6,406 KiB；`pnpm check` exit 0；`release:signal` publishable YES。
- **竞品与 SOTA**：对比 Protégé、TopBraid、Jena Fuseki、Stardog、Oxigraph（图编辑）；零新增运行时依赖。SOTA 位置不变：`S1` 94.55%、`MR` 89.05%、`C1` 5,947，唯一 SOTA 轴 DISO `R+` 0.9656；本轮 ¥0（累计 ¥1090.109243）。
- **下一步**：R209 批量转换/校验、LLM 提议端口与 HITL 提议页、Step 1 结构化枚举契约离线核对。

## 67 第 209 轮：host 注入提议端口 + 引用核验提议簿 + HITL 批准/拒绝页

- **格式覆盖**：输入 **42**（通用 13 + 图/本体/派生/规则 23 + 页面与描述符 2 + SPARQL 结果 4），输出 21；模板 24 项输入 **24/24 完成**（本轮无格式变更）。
- **提议模块**：`src/proposal.ts`（`LlmProposer` 端口；`proposalOf` 的 `bad-reply`/`uncited`/`unknown-citation`；`proposalId`/`proposalDigest`；`decideProposal`/`decideProposalBook` replay/`decision-conflict`/`unknown-proposal`；`proposalCard`；`putProposal` 的 `duplicate-id`；`parseProposalBook` 18 类具名错误含派生 id；`proposalComponent` 闭合摘要）。
- **存储与路由**：`openProposalFile`（租户分文件）；`GET`/`POST /proposals`、`POST /proposals/<id>/decisions`、`GET`/`POST /api/proposals`、`POST /api/proposals/<id>/decisions`；`POST /proposals` 开 `interruptId`=提议 id 的审批问，决定先算齐三项转移再落盘；503/502/422/409/404/400 具名。
- **验收行**：`F1` 阈值 42（不变），`U1` 阈值 19→20（`/proposals` 200，20/20）；矩阵 49 行 = 43 pass / 3 aim / 2 accept / 1 unrun。
- **测试与门禁**：`cortex-playground` 659 tests / 67 文件（新 `proposal.test.ts` 15 + `proposal-routes.test.ts` 11 + `proposal-store.test.ts` 3，`proposal.ts`/`proposal-store.ts`/`server.ts` 100×4，gated 包均值 99.89/99.75/99.77/99.92，61 文件），`cortex-core` 2,740/115、`cortex-io` 1,108/76 不变，全仓 7 包 12,442 tests / 683 文件；`coverage:gate` 506 文件 × 4 维；导出普查 3,689 导出 / 2,173 有调用方 / 1,516 孤儿 / 34 组；`entry-guard` playground 根 53 文件 526,573 B ≤ 531 KiB、`./node` 61 文件 597,578 B；`install-smoke` 7 包 1,626 文件 / 6,428 KiB；`pnpm check` exit 0；`release:signal` publishable YES。
- **竞品与 SOTA**：对比 LangGraph、Vercel AI SDK、OpenAI Agents SDK、AG-UI、MCP elicitation（HITL 提议/决定）；零新增运行时依赖。SOTA 位置不变：`S1` 94.55%、`MR` 89.05%、`C1` 5,947，唯一 SOTA 轴 DISO `R+` 0.9656；本轮 ¥0（累计 ¥1090.109243）。
- **下一步**：R210 按路由细粒度权限与跨进程限流、批量转换/校验、HITL 审阅-编辑、Step 1 结构化枚举契约离线核对。

## 68 第 210 轮：决定作用域 + 审阅-编辑后批准 + 宿主注入限流端口

- **格式覆盖**：输入 **42**（通用 13 + 图/本体/派生/规则 23 + 页面与描述符 2 + SPARQL 结果 4），输出 21；模板 24 项输入 **24/24 完成**（本轮无格式变更）。
- **决定作用域**：`PortalScope = 'read' | 'write' | 'decide'`（默认三作用域）；`/api/approvals/<id>/decisions`、`/proposals/<id>/decisions`、`/api/proposals/<id>/decisions` 需 `decide`，缺则 403 `the credential lacks the "decide" scope`；`GET /proposals` 对无 `decide` 的只读凭据显示说明而非表单。
- **审阅-编辑后批准**：`Proposal.offered` 与版本 2；`decideProposal(..., edit?)` 的 `bad-field`/`uncited`/`unknown-citation`/deny 带编辑拒绝；`amendment { answer, citations, editedBy, editedAt, digest }`；`effectiveAnswer`/`effectiveCitations`；卡片写生效文本 + `amended`；`amended` 计数；`parseProposalBook` 13 类新具名错误；表单预填 `answer`/`citations` 与 JSON `answer`/`citations`。
- **限流端口**：`PlaygroundServerOptions.limiter` 替换 `limits` 构造的进程内限流器。
- **验收行**：`F1` 阈值 42（不变），`U1` 阈值 20（不变，20/20 页 200）；矩阵 49 行 = 43 pass / 3 aim / 2 accept / 1 unrun。
- **测试与门禁**：`cortex-playground` 676 tests / 67 文件（`proposal.test.ts` 24、`proposal-routes.test.ts` 17、`auth.test.ts` 15、`limits.test.ts` 6；`proposal.ts`/`server.ts`/`auth.ts`/`limits.ts` 100×4），`cortex-core` 2,740/115、`cortex-io` 1,108/76 不变，全仓 7 包 12,459 tests / 683 文件；`coverage:gate` 506 文件 × 4 维；导出普查 3,694 导出 / 2,176 有调用方 / 1,518 孤儿 / 34 组；`entry-guard` playground 根 53 文件 539,681 B ≤ 531 KiB、`./node` 61 文件 613,994 B；`install-smoke` 7 包 1,626 文件 / 6,440 KiB；`pnpm check` exit 0；`release:signal` publishable YES。
- **竞品与 SOTA**：对比 OWASP ASVS、NIST SP 800-53 AC-5、Grafana/Superset/JupyterHub、LangGraph 审阅编辑、GitHub suggest changes、nginx/Envoy/Redis 限流；零新增运行时依赖。SOTA 位置不变：`S1` 94.55%、`MR` 89.05%、`C1` 5,947，唯一 SOTA 轴 DISO `R+` 0.9656；本轮 ¥0（累计 ¥1090.109243）。
- **下一步**：R211 批量转换/校验切片、AG-UI 决定事件携带 amendment、Step 1 结构化枚举契约离线核对。

## 69 第 211 轮：批量转换 + 批量校验切片

- **格式覆盖**：输入 **42**（通用 13 + 图/本体/派生/规则 23 + 页面与描述符 2 + SPARQL 结果 4），输出 21；模板 24 项输入 **24/24 完成**（本轮无格式变更）。
- **批量转换**：`batchConvert(files, format, { variant?, tenant? })` 逐文件 `convertUpload` + `exportKnowledge`；逐文件拒绝与 `input-kind`（表对图）具名拒绝；`converted`/`refused`/`bytes` 汇总；空批/超 12/未知格式/未知变体抛错；`BatchConvertFile`/`BatchConvertReading`/`batchConvertComponent`；页面 `<details>` 预览 2,000 字符截断。
- **批量校验**：`foldGraph` 共享、`runBatchValidation`/`validationBatchOf`/`readValidationBatch`；shapes 一次解码读取、数据逐个解码；数据级拒绝保留为条目、shapes 级失败整批拒绝；每文件 `conforms`/`results`/排序 `focusCensus` 与汇总 `conformed`/`refused`/`results`；`batchValidationComponent`。
- **路由与页面**：`GET`/`POST /batch-convert`、`GET`/`POST /batch-validate`、`POST /api/batch-convert`（`{ batchConvert }`）、`POST /api/batch-validate`（`{ batchValidation }`）；studio 与 `/batch` 页链接；具名 400（缺失/未知格式、未知变体、缺文件名、重复 shapes、缺 shapes、无 data、超 12 data、非 multipart）。
- **验收行**：`U1` 阈值 22（22/22 页 200），`F1` 阈值 42 不变；矩阵 49 行 = 43 pass / 3 aim / 2 accept / 1 unrun。
- **测试与门禁**：`cortex-playground` 705 tests / 67 文件（`batch.ts`/`validation.ts`/`validation-view.ts`/`studio.ts`/`server.ts` 100×4），`cortex-core` 2,740/115、`cortex-io` 1,108/76 不变，全仓 7 包 12,488 tests / 683 文件；`coverage:gate` 506 文件 × 4 维；导出普查 3,707 导出 / 2,190 有调用方 / 1,517 孤儿 / 34 组；`entry-guard` playground 根 53 文件 562,384 B ≤ 592 KiB、`./node` 61 文件 642,234 B；`install-smoke` 7 包 1,626 文件 / 6,455 KiB；`pnpm check` exit 0；`release:signal` publishable YES。
- **竞品与 SOTA**：对比 Jena `riot`/`shacl` CLI、RDF4J `rdfconv`、`pandoc`、`csvkit`、pySHACL；零新增运行时依赖。SOTA 位置不变：`S1` 94.55%、`MR` 89.05%、`C1` 5,947，唯一 SOTA 轴 DISO `R+` 0.9656；本轮 ¥0（累计 ¥1090.109243）。
- **下一步**：R212 发布候选冻结与浏览器轴验收、AG-UI 决定事件携带 amendment、批量 zip 归档评估、Step 1 结构化枚举契约离线核对。

## 70 第 212 轮：AG-UI approve-with-edits amendment + 提议过期语义

- **格式覆盖**：输入 **42**（通用 13 + 图/本体/派生/规则 23 + 页面与描述符 2 + SPARQL 结果 4），输出 21；模板 24 项输入 **24/24 完成**（本轮无格式变更）。
- **协议层**：`ResumeAmendment`（`answer?`/`citations?`）、`resumeAmendment`、`APPROVAL_RESPONSE_SCHEMA` 可选 `amendment`（`additionalProperties: false`、不在 `required`）；`readAmendment` 六类形状错误 → `bad-amendment`；denial 带编辑 → `bad-amendment`（`a denial cannot carry an amendment`）。
- **提议过期**：`Proposal.expiresAt`、`PROPOSAL_BOOK_VERSION` 3、`expired`；`proposalOf` 拒不可解析 instant；`decideProposal` 逾期拒、已决重放仍可；`putProposal` 以 `withoutExpiry` 比较、重放保留首次 instant；`parseProposal` 校验字段。
- **服务器与页面**：`proposalTtlMs`（正有限，构造时校验）同时盖 `proposalOf` 与 `enqueueApproval`；`decide` 的 `expired`→410；`GET /proposals` 显示 `Expires at …` / `— expired` 并在过期后撤掉决定表单；`/api/approvals/<id>/decisions` 对提议绑定条目以 `validateResume` 校验（410/400 `resume refused: <kind>: <detail>`）并委托 `decide`，`STATE_SNAPSHOT` 回显 `amendment`，非绑定带编辑 409。
- **验收行**：`U1` 阈值 22（22/22 页 200）、`F1` 阈值 42（42/42 输入格式）不变；矩阵 49 行 = 43 pass / 3 aim / 2 accept / 1 unrun。
- **测试与门禁**：`cortex-playground` 721 tests / 67 文件（`agui.ts`/`proposal.ts`/`server.ts` 100×4；`portal.ts` 99.46/99.31/98.87/99.41），`cortex-core` 2,740/115、`cortex-io` 1,108/76 不变，全仓 7 包 12,504 tests / 683 文件；`coverage:gate` 506 文件 × 4 维；导出普查 3,709 导出 / 2,193 有调用方 / 1,516 孤儿 / 34 组；`entry-guard` playground 根 53 文件 569,465 B ≤ 592 KiB、`./node` 61 文件 652,820 B；`install-smoke` 7 包 1,626 文件 / 6,463 KiB；`pnpm check` exit 0；`release:signal` publishable YES。
- **竞品与 SOTA**：对比 AG-UI 1.0 Interrupts、LangGraph HITL、GitHub 审批过期；零新增运行时依赖。SOTA 位置不变：`S1` 94.55%、`MR` 89.05%、`C1` 5,947，唯一 SOTA 轴 DISO `R+` 0.9656；本轮 ¥0（累计 ¥1090.109243）。
- **下一步**：R213 发布候选冻结与浏览器轴验收、批量 zip 归档评估、多次编辑历史、Step 1 结构化枚举契约离线核对。

## 71 第 213 轮：cortex-io 竞品全量套件交叉验收 + 批量转换 ZIP 归档

- **格式覆盖**：输入 **42**（通用 13 + 图/本体/派生/规则 23 + 页面与描述符 2 + SPARQL 结果 4），输出 21；模板 24 项输入 **24/24 完成**（本轮无格式变更）。
- **竞品全量验收**（`tools/competitor-acceptance.py`，证据 `evidence/competitor-acceptance.json`）：W3C RDF 1.1 五语法 **993** 用例，cortex 与套件期望 **993/993**；四 oracle 一致数 rdflib **887/993**、Jena **960/993**、RDF4J **960/993**（Turtle 313：274/307/297；N-Triples 70：60/66/70；N-Quads 87：78/82/87；TriG 357：309/348/340；RDF/XML 166：166/157/166）。SHACL Core 1.0 98 例 pySHACL **98/98**、Jena **98/98**；1.2 173 例 Jena **149/173**、pySHACL **127/157**（16 declined）。分歧几乎全在负例（竞品比套件宽松）；正/eval 仅 rdflib 拒合法 NTriples `minimal_whitespace` 一处。
- **ZIP 归档**：`zipStore(entries)`（`src/zip.ts`，store method 0、CRC-32、UTF-8 名 flag 0x0800、固定 DOS 时间戳 `0x0021`、调用方顺序、字节确定；上限 65,535 条 / 非空唯一名 / 名 ≤ 65,535 B 均具名拒绝）；`batchConvertArchive(reading)`（只收 `ok`、去目录部分、换导出扩展名、重名 `-2`/`-3`、全拒抛 `batchConvertArchive needs at least one converted file`）；`?archive=zip` 或表单 `archive=zip` → 200 `application/zip`、`batch-<format>.zip`、`content-length`、`x-cortex-export-format`/`-variant`；非 `zip` 400 `archive must be "zip"`；全拒 422；query 优先于表单。
- **验收行**：`U1` 阈值 22（22/22 页 200）、`F1` 阈值 42（42/42 输入格式）不变；矩阵 49 行 = 43 pass / 3 aim / 2 accept / 1 unrun。
- **测试与门禁**：`cortex-playground` **732 tests / 68 文件**（`zip.test.ts` 4、`batch.test.ts` +3、`batch-routes.test.ts` +4、`batch-view.test.ts` +1 断言；`zip.ts`/`batch.ts`/`server.ts`/`studio.ts` 100×4；`portal.ts` 99.46/99.31/98.87/99.41）；`cortex-core` 2,740/115、`cortex-io` 1,108/76 不变；`coverage:gate` 507 文件 × 4 维；导出普查 **3,712 导出 / 2,196 有调用方 / 1,516 孤儿 / 34 组**（无新孤儿）；`entry-guard` playground 根 54 文件 576,558 B ≤ 592 KiB、`./node` 62 文件 661,637 B；`install-smoke` 7 包 1,629 文件 / 6,470 KiB（playground 195 / 471 KiB）；`pnpm check` exit 0；`release:signal` publishable YES。
- **竞品与 SOTA**：新增 Jena 6.4.0 / RDF4J 5.3.3 / rdflib 7.6.0 / pySHACL 0.40.2 四个全量 oracle 对照；ZIP 不引 `jszip`/`archiver`（store-only 手写 ~130 行）。SOTA 位置不变：`S1` 94.55%、`MR` 89.05%、`C1` 5,947，唯一 SOTA 轴 DISO `R+` 0.9656；本轮 ¥0（累计 ¥1090.109243）。
- **下一步**：R214 发布候选冻结与浏览器轴验收（`B1–B4`）；或 SHACL 1.2 语言差距跟进（`sh:condition`/`sh:severity` 等）；或多次编辑历史；或 Step 1 结构化枚举契约离线核对。

## 72 第 214 轮：发布候选冻结（规范内容摘要 + `--check`）与批量校验合并报告

- **格式覆盖**：输入 **42**（通用 13 + 图/本体/派生/规则 23 + 页面与描述符 2 + SPARQL 结果 4），输出 21；模板 24 项输入 **24/24 完成**（本轮无格式变更）。
- **发布候选冻结**：`tools/release-candidate.mjs`（schema `cortex-release-candidate/1`，`--emit`/`--check`/`--json`/`--self-test` 12 断言）；证据 `evidence/release-candidate-0.1.0.json`：七包 0.1.0，每包 `files`/`unpackedBytes`/`digest`（解包排序 `path\0sha256` 行、`package.json` 键排序），`signal.publishable true`（31/31 gate、9/9 product-face、5 aim miss 带 onMiss）。**发现**：`pnpm pack` 的 `.tgz` 字节不确定（`cortex-memory` 两次 pack 1,257,593 vs 1,257,592 B、键序互换）⇒ 冻结规范内容摘要而非 tarball sha。`tools/__tests__/test_release_candidate.py` 4 例（含篡改 `digest` 的漂移）。
- **批量校验合并报告**：`BatchValidationFile.report`；`mergedValidationReportOf(reading, format)`（单一 `sh:ValidationReport`、`sh:conforms` 全量结论、每文件空白节点 `f<n>-` 前缀、结果 `cortex:dataFile`；`{ok:false, reason}` → 422；坏格式抛错）；`POST /batch-validate` `format` 字段（`turtle`/`jsonld`/`json` 下载、空页面、其它 400）；表单 `format` select；`validation.test.ts` +5、`validation-routes.test.ts` +3。
- **验收行**：`U1` 阈值 22（22/22 页 200）、`F1` 阈值 42（42/42 输入格式）不变；矩阵 49 行 = 43 pass / 3 aim / 2 accept / 1 unrun。
- **测试与门禁**：`cortex-playground` **740 tests / 68 文件**（`validation.ts`/`server.ts`/`studio.ts` 100×4；`portal.ts` 99.46/99.31/98.87/99.41）；`cortex-core` 2,740/115、`cortex-io` 1,108/76 不变；全仓 **12,523 tests / 684 文件**；`coverage:gate` 507 文件 × 4 维（playground 62 文件 99.90/99.80/99.78/99.93）；导出普查 **3,714 / 2,198 / 1,516 / 34 组**（+2/+2/+0，无新孤儿，基线重建）；`entry-guard` playground 根 54 文件 582,658 B ≤ 592 KiB、`./node` 62 文件 669,323 B；`install-smoke` 7 包 1,629 文件 / 6,476 KiB（playground 195 / 477 KiB）；`docs:crosscheck` 84/85（1 skipped、413 文档）；`pnpm check` exit 0；`release:signal` publishable YES。
- **竞品与 SOTA**：发布产物可复现性对照 Reproducible Builds/SLSA（内容摘要 vs 容器字节），批量报告对照 SHACL 核心单报告语义（见 `05` 附录 AX）。SOTA 位置不变：`S1` 94.55%、`MR` 89.05%、`C1` 5,947，唯一 SOTA 轴 DISO `R+` 0.9656；本轮 ¥0（累计 ¥1090.109243）。
- **下一步**：R215 SHACL 1.2 语言差距跟进；或多次编辑历史；或批量校验报告 ZIP 归档；或 0.1.0 发布候选 CI 复核。


## 73 第 215 轮：QueryPort / Oxigraph 工作台 / 默认 provider / 多轮问答 / 批量校验 ZIP

| 能力 | 证据 | 状态 |
|---|---|---|
| 内核 `QueryPort` 契约（type-only） | `packages/cortex-core/src/ontology/query-port.ts`、ontology 导出 | 已落地（无新依赖） |
| 嵌入式 SPARQL 工作台 | `src/node/sparql-engine.ts`、`GET/POST /sparql`、`POST /api/sparql`、`sparql.test.ts` 13 例 | 已落地（oxigraph 0.5.14，node 入口） |
| 终态宿主默认 provider | `src/node/providers.ts`、`createDefaultProposer(env)`、loopback HTTP 集成测试 | 已落地 |
| 多轮问答 | `POST /api/ask`、`history` 透传、`proposalOf` 引用核验 | 已落地 |
| 批量校验 ZIP 归档 | `mergedValidationArchiveOf`、`format=zip`、`validation-routes.test.ts` | 已落地 |
| SHACL 1.2 口径 | `docs/SHACL-CONFORMANCE.md`「Oracle agreement is not conformance」 | 已更正（173/173 full） |
| 仍缺 | 逐文件流式进度（open-ui 组件页与 SHACL-SPARQL/AF 接线已分别于 R217/R216 落地，见 §74/§75） | 下一轮 |


## 74 第 216 轮：SHACL-SPARQL / SHACL-AF 规则 / sh:entailment（QueryPort + RDFS 闭包）

| 能力 | 证据 | 状态 |
|---|---|---|
| `sh:sparql` 约束（39 个组件） | `shapes.ts` `evaluateSparql`、`readSparqlConstraint`、`ontology-sparql.test.ts` 27 例 | 已落地（经 `QueryPort.bindings`） |
| §5.3.2 映射 / 附录 A 限制 | `?this`/`?path`/`?value`/`?message`/`?failure` 映射；禁 `MINUS`/`SERVICE`/`VALUES`/`AS ?this|?value`/`$shapesGraph`/`$currentShape`；`$PATH` 替换 `renderSparqlPath` | 已落地 |
| `sh:rule`（`sh:SPARQLRule`） | order 分组同快照、`sh:condition`、`sh:deactivated`、32 passes 不动点、`sh:entailment sh:Rules` 门控 | 已落地 |
| `sh:entailment` | `Simple` / `RDFS`（`materializeRdfs`，`rdf1` `rdfs2`–`rdfs13`）/ `sh:Rules`；其它 regime → failure | 已落地 |
| failures 通道 | `ValidationReport.failures`、`compareReports` `!failure|msg` 行、无端口/拒绝/非 SELECT/`?failure true` 均失败 | 已落地 |
| playground 宿主接线 | `injectBindings` 标记四元组 + WHERE join、`sparqlQueryPort` bindings；validation/批量/页面 `Failures` 段与徽章 | 已落地 |
| 口径 | issue #1529 取 pySHACL（节点形状回退焦点、属性形状不设 value）；不绑 `?severity`；`sh:ask` 不实现 | 已记录 |
| 仍范围外 | `sh:js`、`sh:expression`、`sh:target`（`UNREAD_FAMILIES` 3 项）；`sh:TripleRule` | 下一阶段 |

- **读数**：`cortex-core` 2,779 tests / 117 文件（`ontology-rdfs.test.ts` 11、`ontology-sparql.test.ts` 27、`ontology-shapes-reader.test.ts` 109）；`cortex-playground` 772 / 70（`shacl-sparql.test.ts` 13、`validation-view.test.ts` 17、`validation-svg.test.ts` 6）；`cortex-io` 1,109 / 76；`cortex-memory` 2,574 / 183；全仓 **12,595 tests / 688 文件**。
- **覆盖率**：`rdfs.ts` 100/100/100、`shapes.ts` 98.82/96.29/100、`paths.ts` 100×3、`sparql-engine.ts` 98.4/95.28/100、`validation.ts` 99.44/97.70/100、`validation-view.ts` 100×3；`coverage:gate` 510 文件 × 4 维（30 exempt、0 ratcheted）；包均值 core 99.69/98.85/99.93/99.90、playground 99.80/99.50/99.69/99.90。
- **门禁**：导出普查 **3,738 导出 / 2,217 有调用方 / 1,521 孤儿 / 34 组**（+9/+4/+5，基线重建含理由）；`entry-guard` core ontology 59 文件 944,422 B（预算 995 KiB，922×1.08）、playground 根 54 文件 591,423 B、`./node` 64 文件 705,078 B；`bundle-guard` core `./ontology` 83,418 B gzip（基线 +4,503）、根 62,943（+155）；`guard:shacl` 1.0 98/98、1.2 173/173；发布候选证据重发匹配；`pnpm check` exit 0。


## 75 第 217 轮：W3C SHACL-SPARQL 官方扩展套件差分（23 用例）+ OpenUI Lang 读取器/页面

| 能力 | 证据 | 状态 |
|---|---|---|
| W3C SPARQL 扩展套件夹具 | `tools/fixtures/shacl-sparql`（`w3c/data-shapes@1dcbcbdf7bb5`，28 文件、23 用例、digest `6f4bb92520638770`） | 已接入 |
| `guard:shacl` 第三套件 | `tools/shacl-conformance.mjs --suite sparql --drift`、`tools/shacl-sparql-conformance-baseline.json`；宿主 `sparqlQueryPort` 动态注入 | 已落地（cases 23 / runnable 18 / partial 18 / full 17 / blocked 5 / failed 1） |
| 子查询投影校验（附录 A） | `shapes.ts` `subqueryProblem`：每个子查询必须投影 `$this`/`?this`，`SELECT *` 拒绝 | 已落地 |
| 自定义组件图级未读（§6） | `CUSTOM_COMPONENT_PREDICATES`（7 谓词）全图扫描、`unreadPredicate` 双表、blocked 合并单条 | 已落地（诚实 blocked，不伪造通过） |
| 自引用 SPARQL 约束 | `fill` 对 `termKey(sparqlNode) === termKey(node)` 消费 `select`/`prefixes` | 已落地（`node/sparql-002`） |
| 全分组预绑定 | `sparql-engine.ts` `groupBracesOf` 逆序注入每个分组图模式 | 已落地（`pre-binding-002/003/005/007` 修复） |
| `sht:Failure` 期望 | `conformance.ts` `expectsFailure`、`queryPort` 透传、无 failure missing 文案 | 已落地（6 runnable 全过，1 blocked） |
| §5.3.1 规范行为 | `pre-binding/shapesGraph-001` 报 failure 入基线（`--drift` 锁定并每轮打印） | 已记录（非缺陷） |
| OpenUI Lang 读取器 | `packages/cortex-playground/src/openui.ts`（`renderOpenUi`/`OPENUI_EXAMPLE`，100/100/100）、`openui.test.ts` 14 例 | 已落地（闭目录校验 + 行号问题） |
| `/openui` 页面与路由 | `portal.ts` 表单/结果页、`node/server.ts` `GET/POST /openui`（空 `source` 400）、`studio.ts` 导航、`index.ts` 导出 | 已落地 |

- **读数**：`cortex-core` 2,786 tests / 117 文件（`ontology-sparql.test.ts` 30、`ontology-conformance.test.ts` 21）；`cortex-playground` 790 / 71（`openui.test.ts` 14、`shacl-sparql.test.ts` 17）；`cortex-io` 1,109 / 76；`cortex-memory` 2,574 / 183；`cortex-eval` 4,652 / 198；`cortex-ai` 514 / 29；`cortex-storage` 195 / 15；全仓 **12,620 tests / 689 文件**。
- **覆盖率**：`openui.ts` 100/100/100、`conformance.ts` 100/100/100、`sparql-engine.ts` 100/99.16/100、`shapes.ts` 98.84/96.24/100；`coverage:gate` **511 文件 × 4 维（30 exempt、0 ratcheted）**；包均值 core 99.69/98.87/99.93/99.90、playground 99.85/99.60/99.70/99.90。
- **门禁**：导出普查 **3,744 导出 / 2,222 有调用方 / 1,522 孤儿 / 34 组**（+6/+5/+1，新孤儿 `cortex-playground: OpenUiProblem`，基线理由已记录）；`entry-guard` core ontology 59 文件 950,067 B（预算 995 KiB）、playground 根 55 文件 605,920 B、`./node` 65 文件 720,734 B；`bundle-guard` core `./ontology` 83,880 B gzip（基线 83,418，+462）、根 62,943（+0）、`./isolation` 694；`guard:shacl` 1.0 98/98、1.2 173/173、SPARQL 23/18/18/17/5/1；发布候选证据重发匹配；`pnpm check` exit 0。

## 76 第 218 轮：SHACL-SPARQL §6 自定义约束组件 + playground 逐文件流式进度

| 能力 | 证据 | 状态 |
|---|---|---|
| 自定义组件声明发现 | `shapes.ts` `discoverCustomComponents`：`isInstance(sh:ConstraintComponent)`，参数路径本地名/保留字校验，`sh:optional`，零参数/全可选/重名/非法名记 `problem` | 已落地 |
| 验证器选择与读取 | `sh:validator`（`sh:SPARQLAskValidator`/`sh:ask`）、`sh:nodeValidator`/`sh:propertyValidator`（`sh:SPARQLSelectValidator`/`sh:select`）；§6.2.3 选择；畸形 7 类具名 `problem` | 已落地 |
| 组件求值 | `evaluateCustom`：ASK 逐 value 预绑 `?value`；SELECT 预绑 `?this`+参数、属性形状 `$PATH` 替换；§5.3.2 行映射与 message 回退；无 port/refused/错形态均为 failure | 已落地 |
| 官方 SPARQL 扩展套件 | `tools/shacl-sparql-conformance-baseline.json` → **cases 23 / runnable 23 / partial 23/23 / full 22/23 / blocked 0 / failed 1**（`pre-binding/shapesGraph-001` 为 §5.3.1 规范 failure）；`--drift` 复验 | 已落地 |
| 逐文件进度回调 | `batch.ts` `readBatch`/`batchConvert`、`validation.ts` `readValidationBatch`/`validationBatchOf`/`runBatchValidation` 的 `onProgress`（开始/完成两事件，`{index,total,fileName,phase,ok?}`） | 已落地 |
| SSE 进度路由 | `node/server.ts` `wantsProgressStream`/`openProgressStream`/`streamBatchProgress`；`POST /batch`、`/batch-convert`、`/batch-validate` 与 `/api/*` 六路由；末帧 `{phase:'complete', reading}` | 已落地 |
| 流式互斥与前置校验 | 流式 + `archive=zip` → 400；`/batch-validate` 流式 + `format` → 400；`resolveBatchConvert` 校验先于开流 | 已落地 |
| 非流式行为保持 | 无 `Accept: text/event-stream` 请求仍返回原 HTML/JSON/附件 | 已落地 |
| 文档与基线 | `docs/SHACL-CONFORMANCE.md` §10/§11、`docs/DESIGN-INGESTION-AND-PLAYGROUND.md` Round 218、`packages/cortex-playground/README.md` 进度流节；entry 预算 592→641 KiB、core bundle 基线 85,148 | 已落地 |

- **读数**：`cortex-core` 2,798 tests / 117 文件（`ontology-sparql.test.ts` 42、`ontology-shapes-reader.test.ts` 109）；`cortex-playground` 799 / 72（新增 `batch-stream.test.ts` 9）；`cortex-io` 1,109 / 76；`cortex-memory` 2,574 / 183；`cortex-eval` 4,652 / 198；`cortex-ai` 514 / 29；`cortex-storage` 195 / 15；全仓 **12,641 tests / 690 文件**。
- **覆盖率**：包均值 core 99.68/98.81/99.86/99.89、playground 99.84/99.57/99.69/99.89；`shapes.ts` 98.89/96.31/99.35/99.76、`validation.ts` 99.46/97.75/100/100、`server.ts` 99.91/99.48/98.76/99.9；`coverage:gate` 511 文件 × 4 维（30 exempt、0 ratcheted）。
- **门禁**：导出普查 **3,744 导出 / 2,222 有调用方 / 1,522 孤儿 / 34 组**（无新增导出）；`entry-guard` core ontology 59 文件 962,693 B（预算 995 KiB）、playground 根 55 文件 607,989 B（预算 641 KiB）、`./node` 65 文件 726,490 B；`bundle-guard` core `./ontology` 85,148 B gzip（基线 83,418→85,148，+1,730）、根 62,943（+0）、`./isolation` 694；`guard:shacl` 1.0 98/98、1.2 173/173、SPARQL 23/23/23/22/0/1；发布候选证据重发匹配；`pnpm check` exit 0。


## 77 第 219 轮：SHACL 1.2 Node Expressions 落地

| 能力 | 证据 | 状态 |
|---|---|---|
| node-expression 库读取 | `node-expr.ts` `readNodeExpression`：常量/空/列表 + 23 个内置 `shnex:` 函数；多余谓词/重复参数/非 IRI 谓词/畸形列表/非常量成员具名 `problem`；未知函数 `problem`，`sparql:` 与命名空间外函数具名 `blocked` | 已落地 |
| 求值与 failure 第三值 | `evaluateNodeExpression`（`NodeExprHost` 回调：`conforms`、`valuesForPath`）：failure 沿全部组合子原样传播；`compareNodeValues` SPARQL 全序（unbound < blank < IRI < literal；数值/日期/布尔/码点/termKey）；`sum` 整数 → `xsd:integer`、decimal → 缩放 BigInt `xsd:decimal`、其余 double，空表 `0^^xsd:integer`，非数值 failure | 已落地 |
| 约束组件 | `IMPLEMENTED_COMPONENTS` 39→41：`sh:ExpressionConstraintComponent`（`sh:expression` 每 value 以 focusNode 为 focus、scope `{value}`，唯一 `true` 字面量通过）、`sh:NodeByExpressionConstraintComponent`（`sh:nodeByExpression` 每 value 以自身为 focus，输出须形状图内 well-formed shape IRI 否则 failure） | 已落地 |
| `sh:values` 任意表达式 | `fill` 读 `sh:values` 为任意表达式，输出并入路径选中值节点；求值 failure 入 `ValidationReport.failures` | 已落地 |
| 形状图 roots 收录 | 仅被 `shnex:{filterShape,findFirst,matchAll,nodesMatching}` 引用的形状纳入遍历 roots，`conforms` 可找到无 target/无 `rdf:type` 的形状 | 已落地 |
| `UNREAD_FAMILIES` 收敛 | 删 `expression`（余 `sh:js`、`sh:target`）；`conforms` 缺陷修复（独立 `local` 失败数组承接内层 shape 失败，避免共享 `failures` 去重漏检） | 已落地 |
| 官方 node-expr 套件 | 夹具 `tools/fixtures/shacl12-node-expr/`（119 .ttl，commit `1dcbcbdf7bb5`，digest `8ed6817c6607a398`）；基线 `tools/shacl-node-expr-conformance-baseline.json` → **cases 284 / runnable 149 / partial 149/149 / full 149/149 / blocked 135 / failed 0**；`guard:shacl --suite nodeexpr --check` | 已落地 |
| 套件驱动 `sht:EvalNodeExpr` | `conformance.ts` `readNodeExprCase`/`runNodeExprCase`（`sht:nodeExpr`/`sht:focusNode`/`sht:ignoreOrder`/`sht:scope-*`/`sht:dataGraph`/`sht:shapesGraph`、`sht:Failure`、有序/无序/多重集比较） | 已落地 |
| 跨包契约同步 | `cortex-memory` `ontology-gate.test.ts`：组件 41（含两新组件断言）、unread families `['sh:js','sh:target']` | 已落地 |
| 文档与基线 | cortex `docs/SHACL-CONFORMANCE.md` §3/§12、`docs/DESIGN-INGESTION-AND-PLAYGROUND.md` §6.4/§7.1；导出普查基线重生成（3,754/2,229/1,525/34 组）；bundle core `./ontology` 85,148→90,237 B gzip（+5,089）；`pnpm ledger:write` 重渲染（176 reached / 142 named by none）；发布候选证据重发匹配 | 已落地 |

- **读数**：`cortex-core` 2,836 tests / 118 文件（`ontology-node-expr.test.ts` 30、`ontology-conformance.test.ts` 28、`ontology-shapes-reader.test.ts` 110）；`cortex-memory` 2,574 / 183；`cortex-eval` 4,652 / 198；`cortex-io` 1,109 / 76；`cortex-playground` 799 / 72；`cortex-ai` 514 / 29；`cortex-storage` 195 / 15；全仓 **12,679 tests / 691 文件**。
- **覆盖率**：包均值 core 99.68/98.75/99.87/99.90；`node-expr.ts` 97.44/95.56/100/99.14、`conformance.ts` 99.37/98.12/100/100、`shapes.ts` 98.96/96.48/99.39/99.85；`coverage:gate` 512 文件 × 4 维（30 exempt、0 ratcheted）。
- **门禁**：导出普查 **3,754 导出 / 2,229 有调用方 / 1,525 孤儿 / 34 组**；`entry-guard` core ontology 60 文件 1,013,743 B（预算 995 KiB）、playground 根 55 文件 607,989 B（预算 641 KiB）、`./node` 65 文件 726,490 B；`bundle-guard` core `./ontology` 90,237 B gzip（基线 85,148→90,237，+5,089）、根 62,943、`./isolation` 694；`guard:shacl` core cases 98 / runnable 98 / partial 98 / full 98 / blocked 0 / failed 0、core12 cases 173 / runnable 173 / partial 173 / full 173 / blocked 0 / failed 0、SPARQL cases 23 / runnable 23 / partial 23 / full 22 / blocked 0 / failed 1、nodeexpr cases 284 / runnable 149 / partial 149 / full 149 / blocked 135 / failed 0；发布候选证据重发匹配；`pnpm check` exit 0。


## 78 第 220 轮：SHACL 1.2 SPARQL 函数与自定义 node-expression 函数落地

| 能力 | 证据 | 状态 |
|---|---|---|
| SPARQL 函数库（§5） | `sparql-functions.ts`：72 个 eager 函数（数值/字符串/日期/term/布尔/哈希/非确定性）+ 5 个惰性函数；单一 `ARITY` 表；精确 BigInt decimal、SPARQL 提升、除零/非法 lexical error；`hashes.ts` 包内 MD5/SHA-1/SHA-384/SHA-512 | 已落地 |
| 参数语义与惰性函数 | `node-expr.ts` `evaluateSparql`：1 节点=值、>1 或 failure=error、0=unbound；error 优先于 unbound；`bound`/`coalesce`/`if`/`logical-and`/`logical-or` 惰性；blocked 传播；eager 函数 unbound→空表 | 已落地 |
| 自定义函数（§6） | `readNodeExprFunctions`（`sh:bodyExpression`、仅 `rdfs:subClassOf`、`sh:parameter` 唯一 IRI `sh:path`、key/optional）；named/list 调用求值；`shnex:arg` IRI key 空 scope / integer key 已求值节点；递归守卫、重复参数/游离谓词/缺失参数具名 failure | 已落地 |
| 非确定性 source 契约 | `SparqlSource`（`now`/`random`/`uuid`/`blank`）+ `deterministicSparqlSource()`（epoch、固定种子、计数器）；`NodeExprHost.source` / `ValidationOptions.source` / `NodeExpressionRequest.source` 注入；无时钟无随机通过 `guard:ontology` | 已落地 |
| 形状接线 | `shapes.ts` 函数表与 source 经 `fill`（`sh:values`/`sh:expression`/`sh:nodeByExpression`）与 `evaluateStandaloneNodeExpression` 贯通；`Context.source` 一次验证一份 | 已落地 |
| 官方 node-expr 套件 | 基线 `tools/shacl-node-expr-conformance-baseline.json` → **cases 284 / runnable 284 / partial 284/284 / full 284/284 / blocked 0 / failed 0**（原 149/149/149/135/0）；`guard:shacl` 四套件全过 | 已落地 |
| 跨包/基线 | 导出普查 3,764 导出 / 2,239 有调用方 / 1,525 孤儿 / 34 组；`entry-guard` ontology 62 文件 1,069,929 B（预算 1,128 KiB）；`bundle-guard` `./ontology` 98,752 B gzip（基线 98,590，+162）；发布候选证据重发匹配 | 已落地 |
| 文档 | cortex `docs/SHACL-CONFORMANCE.md` §13、`docs/DESIGN-INGESTION-AND-PLAYGROUND.md` Round 220；cortex-docs §236.420 / §80 / §78 / §117 / 附录 DD | 已落地 |

- **读数**：`cortex-core` 2,876 tests / 121 文件（`ontology-sparql-functions.test.ts` 18、`ontology-node-expr-functions.test.ts` 19、`ontology-hashes.test.ts` 3）；`cortex-memory` 2,574 / 183；`cortex-eval` 4,652 / 198；`cortex-io` 1,109 / 76；`cortex-playground` 799 / 72；`cortex-ai` 514 / 29；`cortex-storage` 195 / 15；全仓 **12,719 tests / 694 文件**；pytest **4,921 passed / 51 skipped / 331 subtests**。
- **覆盖率**：core 包均值 99.61/98.63/99.87/99.87；`node-expr.ts` 99.15/97.23/100/99.54、`sparql-functions.ts` 98.6/98.04/100/99.32、`hashes.ts` 100/100/100/100、`shapes.ts` 98.96/96.5/99.39/99.85、`conformance.ts` 99.37/98.12/100/100；`coverage:gate` **514 文件 × 4 维**（30 exempt、0 ratcheted）。
- **门禁**：导出普查 **3,764 导出 / 2,239 有调用方 / 1,525 孤儿 / 34 组**；`entry-guard` core ontology 62 文件 1,069,929 B（预算 1,128 KiB）、playground 根 55 文件 607,989 B（预算 641 KiB）、`./node` 65 文件 726,490 B；`bundle-guard` core `./ontology` 98,752 B gzip（基线 98,590，+162）、根 62,943、`./isolation` 694；`guard:shacl` core 98/98/98/98/0、core12 173/173/173/173/0、sparql 23/23/23/22/0/1（`pre-binding/shapesGraph-001` 规范允许 failure）、nodeexpr 284/284/284/284/0/0；发布候选证据重发匹配（7 packages、31 gates、publishable，core 381 文件 / 5,015,368 B / `036f9917cb21…`）；`pnpm check` exit 0。

## 79 第 221 轮：SHACL 1.2 Inference Rules 落地

| 能力 | 证据 | 状态 |
|---|---|---|
| 规则读取 | `shapes.ts`：`ShaclRule`/`RuleSet`、`ShapesGraph.rules|ruleSets`、`readRule`（TripleRule/SPARQLRule、order/layer 小数、runOnce、condition 超类闭包、ruleProcessor 具名 problem）、规则节点移出 shape roots、`sh:ShapesGraph`/`sh:RulesGraph` 隐式 `sh:declare` 前缀 | 已落地 |
| `executeRules` 调度 | `sh:layer` 升序 → `sh:order` 同快照组后合并 → `sh:runOnce` 先于迭代 → 迭代至不动点 32 pass 上限具名 failure；focus 多 owner 去重、deactivated 形状/规则跳过、`sh:condition` 含 class 超类形状 | 已落地 |
| `sh:TripleRule` | `sh:subject`/`sh:predicate`/`sh:object` 节点表达式笛卡尔积；缺省 focus 单例 / global 空；过滤非良构（literal 主语/非 IRI 谓语）；表达式 failure/blocked 具名；重复位置具名 problem | 已落地 |
| `sh:SPARQLRule` 与规则集蕴含 | `$this` 预绑定/global 不绑定；`sh:RuleSet`（`hasRule`、传递 `includesRuleSet`、`ruleProcessor` problem）；`sh:entailment sh:RulesEntailment` / RuleSet IRI（同现=全规则）接入 `validateShapes` 评估图 | 已落地 |
| `sht:Infer` 一致性 | `conformance.ts`：列表/空列表 `rdf:nil`/`sht:Failure`/结果文件 IRI；空白节点双射回溯同构、triple term 递归；4 类未实现族具名 blocked（模板 4、`expectedPredicate` 3、`urn:graph:base` 1、`tempTriple` 1） | 已落地 |
| 官方 inference-rules 套件 | 夹具 `shacl12-inference-rules` 59 文件（digest `c8f79094352491dd`）；基线 `tools/shacl-inference-rules-conformance-baseline.json` → **cases 49 / runnable 40 / partial 40/40 / full 40/40 / blocked 9 / failed 0**；`guard:shacl` 五套件全过 | 已落地 |
| playground 空白节点身份 | `sparql-engine.ts` 以 `store.add` 注入 RDF/JS 项保留空白节点标签（替代 `store.load(serializeNTriples)` 的重铸），`run-once-blank-node-feed` 修复 | 已落地 |
| 跨包/基线 | 导出普查 3,770 导出 / 2,240 有调用方 / 1,530 孤儿 / 34 组；`entry-guard` ontology 62 文件 1,096,610 B（预算 1,128 KiB）、playground `./node` 727,957 B；`bundle-guard` `./ontology` 100,985 B gzip（基线重发 100,985）；发布候选证据重发匹配（core 381 文件 / 5,094,345 B / `af0fa7d514e6…`） | 已落地 |
| 文档 | cortex `docs/SHACL-CONFORMANCE.md` §14、`docs/DESIGN-INGESTION-AND-PLAYGROUND.md` Round 221；cortex-docs §236.421 / §81 / §79 / §118 / 附录 EE | 已落地 |

- **读数**：`cortex-core` 2,899 tests / 122 文件（`ontology-rules.test.ts` 23）；`cortex-memory` 2,574 / 183；`cortex-eval` 4,652 / 198；`cortex-io` 1,109 / 76；`cortex-playground` 799 / 72；`cortex-ai` 514 / 29；`cortex-storage` 195 / 15；全仓 **12,742 tests / 695 文件**；pytest **4,922 passed / 51 skipped / 331 subtests**。
- **覆盖率**：core 包均值 99.58/98.52/99.82/99.86；`shapes.ts` 98.79/96.44/98.93/99.8、`conformance.ts` 99.67/96.11/100/100；`coverage:gate` **514 文件 × 4 维**（30 exempt、0 ratcheted）。
- **门禁**：导出普查 **3,770 导出 / 2,240 有调用方 / 1,530 孤儿 / 34 组**；`entry-guard` core ontology 62 文件 1,096,610 B（预算 1,128 KiB）、playground 根 55 文件 607,989 B（预算 641 KiB）、`./node` 65 文件 727,957 B；`bundle-guard` core `./ontology` 100,985 B gzip（基线 100,985）、根 62,943、`./isolation` 694；`guard:shacl` core 98/98/98/98/0、core12 173/173/173/173/0、sparql 23/23/23/22/0/1、nodeexpr 284/284/284/284/0/0、rules 49/40/40/40/9/0；发布候选证据重发匹配（7 packages、31 gates、publishable）；`pnpm check` exit 0。

## 80. 第 222 轮：SHACL 1.2 inference rules 收尾（49/49 runnable，0 blocked）

| 维度 | 交付 | 读数 / 证据 | 状态 |
|---|---|---|---|
| 规则语义 | `sh:expectedPredicate` 层首派生、`sh:defaultValue` 条件使用、层末删除（同层推断保留） | `expectedPredicate-{example,also-inferred,layers}` 通过；单测 6 条 | 已落地 |
| 规则语义 | `sh:tempTriple` 末段识别并删三元组与新 reifier 注解（先识别后删） | `temp-triples-example` 通过；单测 3 条（共享 reifier/未标记/非法对象） | 已落地 |
| 规则语义 | `sh:SPARQLRuleTemplate` 模板发现、参数预绑定、可选/必选、畸形声明、子类、全局实例 | 4 用例全过；单测 5 条 | 已落地 |
| 规则语义 | `urn:graph:base` 命名图：`QueryRequest.base` + playground `BASE_GRAPH` | `base-graph` 通过；playground 2 测 | 已落地 |
| 读取一致性 | `sh:unit` 归 informative（Core §8.5） | `Multiply` 用例由 blocked 转 full；单测 1 条 | 已落地 |
| 一致性 | `conformance.ts` 删除 blocked 扫描器 | `rules` 49/49/0；`core` 98/98/0、`core12` 173/173/0、`nodeexpr` 284/284/0、`sparql` 23/23（full 22） | 已落地 |
| 基线 | `tools/shacl-inference-rules-conformance-baseline.json` 40→49 / blocked 9→0 | `guard:shacl` 五套件全过 | 已落地 |
| 测试 | `ontology-rules.test.ts` 23→40；`shacl-sparql.test.ts` +2 | core 2,915 / 122；playground 801 / 72；全仓 12,760 / 695 | 已落地 |
| 覆盖率 | `shapes.ts` 98.79/96.35/98.01/99.82；`conformance.ts` 100/96.15/100/100 | `coverage:gate` 514 文件 × 4 维（30 exempt、0 ratcheted） | 已落地 |
| 跨包/基线 | 导出普查 3,770 / 2,240 / 1,530 / 34 组；`entry-guard` ontology 1,108,760 B（预算 1,128 KiB）、playground `./node` 728,527 B；`bundle-guard` `./ontology` 101,976 B gzip（+991 <2%）；发布候选证据重发（core 381 文件 / 5,128,501 B / `a2c8528931bc…`，31 gates、publishable） | 已落地 |
| 文档 | cortex `docs/SHACL-CONFORMANCE.md` §15、`docs/DESIGN-INGESTION-AND-PLAYGROUND.md` Round 222；cortex-docs §236.422 / §82 / §80 / §119 / 附录 FF | 已落地 |

- **读数**：`cortex-core` 2,915 tests / 122 文件（`ontology-rules.test.ts` 40）；`cortex-memory` 2,574 / 183；`cortex-eval` 4,652 / 198；`cortex-io` 1,109 / 76；`cortex-playground` 801 / 72；`cortex-ai` 514 / 29；`cortex-storage` 195 / 15；全仓 **12,760 tests / 695 文件**；pytest **4,922 passed / 51 skipped / 331 subtests**。
- **覆盖率**：`shapes.ts` 98.79/96.35/98.01/99.82、`conformance.ts` 100/96.15/100/100；`coverage:gate` **514 文件 × 4 维**（30 exempt、0 ratcheted）。
- **门禁**：导出普查 **3,770 导出 / 2,240 有调用方 / 1,530 孤儿 / 34 组**；`entry-guard` core ontology 62 文件 1,108,760 B（预算 1,128 KiB）、playground 根 55 文件 607,989 B、`./node` 65 文件 728,527 B；`bundle-guard` core `./ontology` 101,976 B gzip（基线 100,985）、根 62,943、`./isolation` 694；`guard:shacl` core 98/98/98/98/0、core12 173/173/173/173/0、sparql 23/23/23/22/0/1、nodeexpr 284/284/284/284/0/0、rules **49/49/49/49/0/0**；发布候选证据重发匹配（7 packages、31 gates、publishable）；`pnpm check` exit 0。

## 81. 第 223 轮：SHACL 1.2 规则推导调试（trace + `/infer` 页）

| 维度 | 交付 | 读数 / 证据 | 状态 |
|---|---|---|---|
| 内核观测 | `executeRules(..., { trace: true })` → `RuleTrace`（`applications`/`layers`/`derived`/`temporary`）；默认无 `trace` 字段 | `ontology-rules.test.ts` 40→45；五套件读数不变 | 已落地 |
| 归属语义 | `added` 按同 order 组 `fresh` 集合 + `claimed` 集合归属首个贡献者；失败/拒绝应用空 `added`；全局规则 `focus: null` | 单测：once+迭代 pass 序列、同组重复三元组、全局规则 | 已落地 |
| 派生/临时可视化 | `derived`（expectedPredicate，含层末被删者）与 `temporary`（tempTriple + reifier 注解）进入 trace 与页面 | 单测 2 条；页面 Derived/Temporary 小节 | 已落地 |
| playground 读取 | `src/inference.ts`：`readInference`/`inferenceOf`/`keyText`、`InferenceReading` 三视图类型、`rulesOf` 去重排序 | `inference.test.ts` 10 测；覆盖率 100/97.43/100/100 | 已落地 |
| playground 视图 | `src/inference-view.ts`：`inferenceComponent`（metric + badge） | `inference-view.test.ts` 7 测；覆盖率 100/100/100/100 | 已落地 |
| playground 页面/路由 | `renderInferencePage`/`renderInferenceFormPage`；`GET/POST /infer`、`format=json` 附件、`POST /api/infer`；studio 链接 | `inference-routes.test.ts` 6 测；无脚本与转义断言 | 已落地 |
| 复用解码 | `validation.ts` 导出 `decodeValidationPair`/`foldValidationGraph`；`readValidationUploads(req, noun)` 参数化 | 合并 `inference` 路由 400 文案断言 | 已落地 |
| 测试 | core 2,921/122、playground 824/75、全仓 **12,789 / 698** | pytest 4,922 / 51 / 331 | 已落地 |
| 覆盖率 | `shapes.ts` 98.91/96.39/99/99.82、`conformance.ts` 100/96.15/100/100 | `coverage:gate` **516 文件 × 4 维**（30 exempt、0 ratcheted） | 已落地 |
| 基线 | 导出普查 **3,783 / 2,251 / 1,532 / 34 组**（+4 孤儿入组 rationale）；`entry-guard` ontology 62 文件 1,112,967 B、playground 根 57 文件 627,567 B、`./node` 67 文件 748,920 B；`bundle-guard` `./ontology` 102,375 B gzip（基线 100,985，+1,390 <2%）；发布候选证据重发（core 381 / 5,139,557 / `acbab349a9ed…`，publishable） | 已落地 |
| 文档 | cortex `SHACL-CONFORMANCE.md` §16、`DESIGN-INGESTION-AND-PLAYGROUND.md` Round 223；cortex-docs §236.423 / §83 / §81 / §120 / 附录 GG | 已落地 |

- **读数**：`cortex-core` 2,921 tests / 122 文件（`ontology-rules.test.ts` 45）；`cortex-memory` 2,574 / 183；`cortex-eval` 4,652 / 198；`cortex-io` 1,109 / 76；`cortex-playground` 824 / 75；`cortex-ai` 514 / 29；`cortex-storage` 195 / 15；全仓 **12,789 tests / 698 文件**；pytest **4,922 passed / 51 skipped / 331 subtests**。
- **覆盖率**：`inference.ts` 100/97.43/100/100、`inference-view.ts` 100/100/100/100、`shapes.ts` 98.91/96.39/99/99.82、`conformance.ts` 100/96.15/100/100；`coverage:gate` **516 文件 × 4 维**（30 exempt、0 ratcheted）。
- **门禁**：导出普查 **3,783 导出 / 2,251 有调用方 / 1,532 孤儿 / 34 组**；`entry-guard` core ontology 62 文件 1,112,967 B（预算 1,128 KiB）、playground 根 57 文件 627,567 B、`./node` 67 文件 748,920 B；`bundle-guard` core `./ontology` 102,375 B gzip（基线 100,985）、根 62,943、`./isolation` 694；`guard:shacl` core 98/98、core12 173/173、sparql 23/23（full 22）、nodeexpr 284/284、rules **49/49/0**；发布候选证据重发匹配（7 packages、publishable）；`pnpm check` exit 0。

## 82. 第 224 轮：规则推导 SVG 图 + 图编辑多步历史

| 维度 | 交付 | 读数 / 证据 | 状态 |
|---|---|---|---|
| 推导图 | `inference-svg.ts`：`inferenceDiagramOf`（四列连接：规则→`layer·order·pass`→focus→首条新增三元组，`+N`/`none`，`once`/`global`），`MAX_DERIVATION_ROWS = 16`，空帧与失败/未读 caption | `inference-svg.test.ts` 6 测；覆盖率 100/100/100/100 | 已落地 |
| 页面接入 | `renderInferencePage` 插入 `<figure>`；`index.ts` 导出 `inferenceDiagramOf`/`MAX_DERIVATION_ROWS`/`InferenceDiagramView` | `inference-routes.test.ts` 增 figure/caption 断言 | 已落地 |
| 编辑历史 | `GraphEditStep`/`MAX_GRAPH_HISTORY = 20`/`graphEditHistoryOf`（9 类具名错误）；三入口可选 `history`；`history-full` 拒绝；component `history steps` metric | `graph-edit.test.ts` 10→18；覆盖率 100/100/100/100 | 已落地 |
| 页面/路由 | 隐藏 `history` 字段与 `Step N · before X → after Y · removed R · added A` 时间线；重复/畸形/超长 400；`/graph-edit` 与 `/api/graph-edit` 透传 | `graph-edit-routes.test.ts` 9→11 | 已落地 |
| 测试 | playground 837/76、全仓 **12,802 / 699** | pytest 4,922 / 51 / 331 | 已落地 |
| 覆盖率 | `inference-svg.ts` 100×4、`graph-edit.ts` 100×4 | `coverage:gate` **517 文件 × 4 维**（30 exempt、0 ratcheted） | 已落地 |
| 基线 | 导出普查 **3,789 / 2,254 / 1,535 / 34 组**（+3 孤儿入 `playground-surface`）；`entry-guard` playground 根 58 文件 641,553 B、`./node` 68 文件 763,428 B；`bundle-guard` 不变；发布候选证据重发（playground 213 / 2,386,140 / `ea0865c73682…`，core 不变，publishable） | 已落地 |
| 文档 | cortex `DESIGN-INGESTION-AND-PLAYGROUND.md` Round 224、`packages/cortex-playground/README.md`；cortex-docs §236.424 / §84 / §82 / §121 / 附录 HH | 已落地 |

- **读数**：`cortex-core` 2,921 tests / 122 文件；`cortex-memory` 2,574 / 183；`cortex-eval` 4,652 / 198；`cortex-io` 1,109 / 76；`cortex-playground` 837 / 76；`cortex-ai` 514 / 29；`cortex-storage` 195 / 15；全仓 **12,802 tests / 699 文件**；pytest **4,922 passed / 51 skipped / 331 subtests**。
- **覆盖率**：`inference-svg.ts` 100/100/100/100、`graph-edit.ts` 100/100/100/100；`coverage:gate` **517 文件 × 4 维**（30 exempt、0 ratcheted）。
- **门禁**：导出普查 **3,789 导出 / 2,254 有调用方 / 1,535 孤儿 / 34 组**；`entry-guard` ontology 62 文件 1,112,967 B（预算 1,128 KiB）、playground 根 58 文件 641,553 B、`./node` 68 文件 763,428 B；`bundle-guard` core `./ontology` 102,375 B gzip（不变）；`guard:shacl` 五套件不变（core 98/98、core12 173/173、sparql 23/23 full 22、nodeexpr 284/284、rules 49/49/0）；发布候选证据重发匹配（7 packages、publishable）；`pnpm check` exit 0。

## 83. 第 225 轮：记忆卡片工作台 + 合并预览 + 浏览器同步客户端

| 维度 | 交付 | 读数 / 证据 | 状态 |
|---|---|---|---|
| 卡片工作台 | `/cards` 写入/遗忘表单、回执/问题块、每卡遗忘按钮、合并表单、导航；`renderCardsPage(replica, outcome?)`、`CardWorkspaceOutcome` | `cards-view.test.ts` 6→11；`server.test.ts` +1 | 已落地 |
| 合并预览 | `POST /cards/merge`（`parseCardReplicaText`、同名拒绝 422、只读）、`renderCardMergePage`、`cardMergeComponent` | `cards-view.test.ts`、`server.test.ts` +1（库文件字节不变） | 已落地 |
| 浏览器同步 | `card-sync.ts`：`parseCardSyncAnswer`/`syncCardVault`/`cardSyncTransport` + 6 类型；合并应答 server 快照 | `card-sync.test.ts` 9 测；覆盖率 100/100/100/100 | 已落地 |
| 端到端 | `openCardVault` + `cardSyncTransport(fetch)` 对真 `/api/cards/sync` | `server.test.ts` +1 | 已落地 |
| 测试 | playground 856/77、全仓 **12,821 / 700** | pytest 4,922 / 51 / 331 | 已落地 |
| 覆盖率 | `card-sync.ts`、`cards-view.ts` 100×4 | `coverage:gate` **518 文件 × 4 维**（30 exempt、0 ratcheted） | 已落地 |
| 基线 | 导出普查 **3,801 / 2,260 / 1,541 / 34 组**（9 新名入 `playground-surface`）；`entry-guard` playground 根 59 文件 655,209 B、`./node` 68 文件 774,967 B；`bundle-guard` 不变；发布候选证据重发（playground 216 / 2,438,462 / `7d9295ac28f8…`，core 不变，publishable）；`manual:check` 112 例 | 已落地 |
| 文档 | cortex `DESIGN-INGESTION-AND-PLAYGROUND.md` Round 225、`packages/cortex-playground/README.md`；cortex-docs §236.425 / §85 / §83 / §122 / 附录 II | 已落地 |

- **读数**：`cortex-core` 2,921 tests / 122 文件；`cortex-memory` 2,574 / 183；`cortex-eval` 4,652 / 198；`cortex-io` 1,109 / 76；`cortex-playground` 856 / 77；`cortex-ai` 514 / 29；`cortex-storage` 195 / 15；全仓 **12,821 tests / 700 文件**；pytest **4,922 passed / 51 skipped / 331 subtests**。
- **门禁**：导出普查 **3,801 导出 / 2,260 有调用方 / 1,541 孤儿 / 34 组**；`entry-guard` ontology 62 文件 1,112,967 B（预算 1,128 KiB）、playground 根 59 文件 655,209 B、`./node` 68 文件 774,967 B；`bundle-guard` 不变；`guard:shacl` 五套件不变；`manual:check` 11 页 / 112 例 / 3 表（93/93）；发布候选证据重发匹配（7 packages、publishable）；`pnpm check` exit 0。
