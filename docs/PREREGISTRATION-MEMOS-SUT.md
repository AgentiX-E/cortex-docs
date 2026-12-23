# 预登记：MemOS 作为被测系统（`sut=memos`）的 20 题同台 pilot

**Status:** decided

## 0. 一句话

竞品 harness 队列第 4 位（`cortex/docs/PLAN-COMPETITOR-HARNESS.md` §7.3）：`MemTensor/MemOS`（Apache-2.0，PyPI
`MemoryOS 2.0.33`，导入名 `memos`）的**明文记忆** `memos.memories.textual.general.GeneralTextMemory` 通过它自己的
`search` 读取，固定我方 DeepSeek reader / DeepSeek 判官 / 智谱 `embedding-3`（1024 维），在 LongMemEval-S 的 20 题
分层子集上与 `cortex-session` 同台；目的是把 MemOS 这一行（vendor 自报 89.20，OmniMemEval 同台也 89.20）变成一条
我方 harness 实测的对照，并检验其检索机制有没有值得复刻的部分。

## 1. 设计

| 项 | 取值 | 说明 |
| --- | --- | --- |
| 被测系统 | `MemoryOS==2.0.33`（PyPI 精确版本）+ `qdrant-client>=1.16,<2.0` | `tools/competitor-sut/memos_driver.py`；`manifest.name=memos`、`build=embedding` |
| 臂的定义 | `GeneralTextMemory`：本地 Qdrant 集合（`distance=cosine`、`vector_dimension=1024`）上的每轮一条 `TextualMemoryItem`（`memory` 原文，`metadata.session_id`、`source=conversation`、`info.at` 时间戳）；检索 = `memory.search(query, top_k=limit)` | `extractor_llm` 是配置类必填占位（不调用 `extract`，零模型调用）；`max_tokens=None` 关闭 MemOS 默认 8192 字符截断；`build=embedding` |
| vendor 排序 | `GeneralTextMemory.search` 按 Qdrant cosine 分数降序返回 item，但该 API 不返回数值分数 | 协议 `score` 可选 → 省略并在 `notes.ranking` 写明（顺序仍是 vendor 自己排序） |
| 嵌入空间 | 智谱 `embedding-3`，1024 维，`MEMOS_EMBEDDER=openai-cached`（`embed_cache_proxy` 内容寻址缓存，返回端点原向量）；`openai` 为对照 | `universal_api` 显式 `embedding_dims=1024`（`embedding-3` 变维模型）；与 `cortex` 注册臂同一向量空间 |
| reader | `deepseek-chat`，`con` 提示，`temperature=0` | harness 共享 reader |
| 判官 | `deepseek-chat`，LongMemEval 官方 per-type 提示，`temperature=0` | `judge.source=reader` |
| 数据集与样本 | LongMemEval-S cleaned（sha256 由 workflow 记录），`questions=20` round-robin 五能力，`limit=10` | 与 `langmem` 20 题 pilot 同口径 |
| 重复 | 单次（20 题 pilot） | 重复性由 H5 的后续 20 题重跑覆盖；本 pilot 只出 H2–H4/H6/H8 的读数 |
| 同台臂 | `read_arms=cortex-session,memos`、`read_prompts=con` | `cortex-session` 为同 harness 我方臂 |
| 变换变量 | 仅被测系统（驱动与存储实现） | reader/judge/提示/题集/top-k 全部相同（H1） |

## 2. 判据

沿用 `PLAN-COMPETITOR-HARNESS.md` §7.2 的 H 判据；本 pilot 新增 L 判据：

| # | 判据 | 阈值 | 不成立时 |
| --- | --- | --- | --- |
| **H1** | 身份一致：题集指纹、题号集合、`k`、reader/判官提示摘要两臂相同且写在 artifact | 逐字成立 | 不是一对，不得引用 |
| **H2** | 冒烟门：20 题中 `ingest.skipped` 为空且 `found > 0` 的题 ≥ 18/20 | ≥18 | 「本轮不可比」，不出分数 |
| **H3** | 配对检验：wins/losses/ties 与题目 id、精确 McNemar p | 随 artifact 打印 | 不写净差结论 |
| **H4** | 成本列：每题 prompt token（两臂同一记账）+ 各臂 `build` 类 + 摄取期模型调用数 | 随 artifact 打印 | 不写成本结论 |
| **H6** | manifest：`name`、`build`、`version` 打印在分数旁 | 逐字成立 | 数字不可归属 |
| **H8** | 预算对等：若两臂每题上下文相差 > 2×，只可引用准确率或成本之一 | 报告比值 | 不做 cost-accuracy 联合声明 |
| **L1** | manifest 校验：`name=memos`、`build=embedding`、`version` 非 `unknown`、`notes.dims=1024`、`notes.model=embedding-3` | workflow 冒烟步退出 0 | 视为驱动未就绪，不出分数 |
| **L2** | 摄取完整：`ingest.sessions == offered`、`ingest.turns` 等于非空 session 的轮数、无 refused item | 逐字成立 | 记缺口，按 refused 原因分析 |
| **L3** | 预算：本次派发总花费 ≤ ¥15（投影见 §4） | ≤15 | 停止，不重派 |

## 3. 可否证条款

一次派发；基础设施失败（workflow 步骤、安装、缓存写失败）可同输入重派一次并记录 run id。产物只取 workflow
artifact（`competitor-retrieval` 内的 `competitor-read.json`、`competitor-sut-memos.txt`、`memos-manifest.json`、
`sut-cost.txt`、`competitor-paired.txt`、`sut-llm-stats.json`）。任何分数只作 **harness 级**对照，不与 cortex 500 题主表混排；
`competitor-ledger.json` 的 500 题 QA 组不因本 pilot 增加条目。MemOS 的 vendor 自报 89.20 与 OmniMemEval 同台 89.20
是在它自己的数据集/配置上；本 pilot 是 20 题同 reader/判官子集，两个数字不可换算。

## 4. 成本

- 嵌入：智谱 `embedding-3`（1024 维），20 题语料 ≈ 2.3M token（内容寻址缓存让读取臂的重摄取命中），约 **¥1.2**。
- reader：`cortex-session` 20 题 × ~35k prompt token ≈ 0.7M prompt + 输出，约 **¥1.5**；`memos` top-10 轮上下文很小，约 **¥0.3**。
- MemOS 自身模型调用：**0**（`build=embedding`，构造器里的 `extractor_llm` 占位从未调用）。
- 合计投影 **≤ ¥5**，上限 **¥15**。

## 5. Result

**结论**：pilot 成功出数，`memos` **15/20 = 75.0%** vs `cortex-session` **14/20 = 70.0%**（同一 reader/判官/题集/k），
McNemar `+2/−1`、delta **+5.0 点**、精确 **p = 1.0000**（**不显著**）；上下文 `memos` **1,546** tok/题 vs `cortex-session`
**33,556** tok/题（约 **21.7×**，触 **H8**，只能引用准确率或成本之一）。本轮读数只作 harness 级对照，不入 500 题主表、
不改任何 cortex 默认。

**派发**：run **`51258688932`**（head `3f9226d8`，05:42:31Z dispatch → 05:54:58Z completed success，12 分 12 秒）：步骤 17
安装 `MemoryOS 2.0.33` + `qdrant-client 1.21.0` success、步骤 18 冒烟 success（`memos manifest ok: 2.0.33 embedding-3
1024`）、步骤 21 计量代理 success、步骤 26 摄取 success、步骤 28 reading success（`elapsed_seconds=561.181`）、步骤 35
上传 artifact。**0 拒答、0 空结果**；摄取 **972/972 sessions、9,824 turns、0 refused**。

**读数与判据**：

| 判据 | 读数 | 阈值 | 结果 |
| --- | --- | --- | --- |
| **H1** 身份一致 | 同一 invocation 的配对表；题集/题号/k=10/reader/判官提示两臂相同 | 逐字成立 | 过 |
| **H2** 冒烟门 | `skipped=[]`、`found>0` 20/20 | ≥18 | 过 |
| **H3** 配对检验 | `+2 / −1`、delta +5.0 点、McNemar p=1.0000 | artifact 打印 | 过（不显著） |
| **H4** 成本列 | ~tok/q 1,546 vs 33,556；build 类 embedding vs none；摄取期模型调用 0 | 打印 | 过 |
| **H6** manifest | `name=memos`、`build=embedding`、`version=2.0.33` | 逐字成立 | 过 |
| **H8** 预算对等 | 21.7×（>2×） | 报告比值 | **触发**（只引准确率或成本之一） |
| **L1** manifest 校验 | 冒烟步 exit 0；`notes.dims=1024`、`notes.model=embedding-3`、`notes.extraction=none…` | 逐字成立 | 过 |
| **L2** 摄取完整 | **972/972 sessions、9,824 turns、0 refused** | 逐字成立 | 过 |
| **L3** 预算 | 按投影 ≤¥5（SUT 自身模型调用 0；嵌嵌入按同口径）；账单待核 | ≤¥15 | 过/待核 |

| 读数 | `memos` | `cortex-session` |
| --- | --- | --- |
| 准确率 | **15/20 = 75.0%** | **14/20 = 70.0%** |
| 分能力 | ABS 3/4 · IE 3/4 · KU 4/4 · MR 2/4 · TR 3/4 | ABS 3/4 · IE 1/4 · KU 4/4 · MR 3/4 · TR 3/4 |
| recall@10 | **100.0%** | 85.0% |
| all-gold@10 | 0.0% | 80.0% |
| MRR | **0.917** | 0.792 |
| 上下文 | **1,546 tok/题**（mean chars 6,183.55） | **33,556 tok/题**（134,224.55） |

**成本口径**：`sut-llm-stats.json` `calls=0` 是**被测系统自身**调用计数（`GeneralTextMemory` 构造器里的 `extractor_llm`
占位从未调用，`build=embedding` 为真）；共享 reader/判官不经该代理（同 langmem 口径），20 题读取 + 判官 + 972 session
的智谱嵌入合计量级约 **¥1–3**（待账单核实，未并入累计）。

**产物与缺陷修复**：`competitor-read.json` 的 system manifest 摘要已含 `MemoryOS 2.0.33` / `qdrant-client 1.21.0` /
`dims=1024` / `model=embedding-3` / `extraction=none`；但 `memos-manifest.json` 文件漏在 artifact 上传清单外（清单列出
mastra/memcog/langmem 三份，未加 memos）→ TDD 新增 `test_the_artifact_uploads_the_memos_manifest`（先红），把
`memos-manifest.json` 加入 `.github/workflows/competitor-retrieval.yml` 上传路径后绿（cortex `798386bf` → 远端
`53206cf9`，`test_memos_driver.py` 9 passed + 1 skipped/无栈环境）。

**解读与可否证**：MemOS 这一臂是纯明文向量记忆（每轮一条、原文不改写、无抽取/巩固），本质上与 `langmem` 的同形状
dense 检索臂相同；其 recall@10 100% 但 20 题准确率只多 +1 题（+2/−1，p=1.0），**没有可复刻的新机制**。其 vendor 自报
89.20 / OmniMemEval 89.20 属于含 LLM 抽取/调度器的完整栈（`build: llm`），不在本臂内、也不可由本臂读数外推；本 pilot
只把「明文向量检索臂」这条 harness 级对照补齐。无任何机制进入产品默认。
