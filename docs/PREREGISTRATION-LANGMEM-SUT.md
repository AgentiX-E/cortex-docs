# 预登记：LangMem 作为被测系统（`sut=langmem`）的 20 题同台 pilot

**Status:** pending

## 0. 一句话

竞品 harness 队列第 3 位（`PLAN-COMPETITOR-HARNESS.md` §7.3）：`langchain-ai/langmem`（MIT，纯 Python，无服务）
的**长期记忆存储**通过它自己的 `create_search_memory_tool` 读取，固定我方 DeepSeek reader / DeepSeek 判官 /
智谱 `embedding-3`（1024 维），在 LongMemEval-S 的 20 题分层子集上与 `cortex-session` 同台；目的是把这条
`C` 级（只有 MRAgent 论文 `3.26M` token 引用）的竞品行变成一条我方 harness 实测的行，并检验有无值得复刻的机制。

## 1. 设计

| 项 | 取值 | 说明 |
| --- | --- | --- |
| 被测系统 | `langmem==0.0.30`（`pip` 精确版本）+ `langgraph` 随依赖解析 | `tools/competitor-sut/langmem_driver.py`；`manifest.name=langmem`、`build=embedding` |
| 臂的定义 | 长期记忆存储：每轮对话一条 memory item（内容原样，不抽取、不改写），检索 = `create_search_memory_tool(namespace=('longmemeval',), store=InMemoryStore(index={dims:1024, embed, fields:['content']}))` | 后台巩固器（`ReflectionExecutor`）是模型驱动，属于 `build: llm`，**不在本臂内**；manifest 明写 `extraction: none` |
| 嵌入空间 | 智谱 `embedding-3`，1024 维，`LANGMEM_EMBEDDER=openai-cached`（内容寻址缓存返回端点原向量，不改写）；请求显式携带 `dimensions=1024` | 与 `cortex` 注册臂同一向量空间 |
| reader | `deepseek-chat`，`con` 提示，`temperature=0` | harness 共享 reader |
| 判官 | `deepseek-chat`，LongMemEval 官方 per-type 提示，`temperature=0` | `judge.source=reader` |
| 数据集与样本 | LongMemEval-S cleaned（sha256 由 workflow 记录），`questions=20` round-robin 五能力，`limit=10` | 与 `letta` 100 题 race 同口径但更小 |
| 重复 | 单次（20 题 pilot） | 重复性由 H5 的后续 20 题重跑覆盖；本 pilot 只出 H2–H4/H6/H8 的读数 |
| 同台臂 | `read_arms=cortex-session,langmem`、`read_prompts=con` | `cortex-session` 为同 harness 我方臂 |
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
| **L1** | manifest 校验：`name=langmem`、`build=embedding`、`version` 非 `unknown`、`notes.dims=1024`、`notes.model=embedding-3` | workflow 冒烟步退出 0 | 视为驱动未就绪，不出分数 |
| **L2** | 摄取完整：`ingest.sessions == offered`、`ingest.turns` 等于非空 session 的轮数、无 refused item | 逐字成立 | 记缺口，按 refused 原因分析 |
| **L3** | 预算：本次派发总花费 ≤ ¥15（投影见 §4） | ≤15 | 停止，不重派 |

## 3. 可否证条款

一次派发；基础设施失败（workflow 步骤、安装、缓存写失败）可同输入重派一次并记录 run id。产物只取 workflow
artifact（`competitor-retrieval` 内的 `competitor-read.json`、`competitor-sut-langmem.txt`、`langmem-manifest.json`、
`sut-cost.txt`、`competitor-paired.txt`）。任何分数只作**harness 级**对照，不与 cortex 500 题主表混排。

## 4. 成本

- 嵌入：智谱 `embedding-3`（1024 维），20 题语料 ≈ 2.3M token（缓存让读取臂的重摄取命中），约 **¥1.2**。
- reader：`cortex-session` 20 题 × ~35k prompt token ≈ 0.7M prompt + 输出，约 **¥1.5**；`langmem` top-10 轮
  上下文很小，约 **¥0.3**。
- 合计投影 **≤ ¥5**，上限 **¥15**。

## 5. Result

（待派发后回填。）
