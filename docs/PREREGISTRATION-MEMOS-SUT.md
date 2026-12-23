# 预登记：MemOS 作为被测系统（`sut=memos`）的 20 题同台 pilot

**Status:** pending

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

（待派发后回填。）
