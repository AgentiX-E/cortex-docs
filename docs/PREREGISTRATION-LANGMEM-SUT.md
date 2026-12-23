# 预登记：LangMem 作为被测系统（`sut=langmem`）的 20 题同台 pilot

**Status:** decided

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

**结论**：pilot 成功出数，`langmem` **15/20 = 75.0%** vs `cortex-session` **13/20 = 65.0%**（同一 reader/判官/题集/k），
McNemar `+3/−1`、delta **+10.0 点**、精确 **p = 0.6250**（**不显著**）；上下文 `langmem` **1,546** tok/题 vs
`cortex-session` **33,556** tok/题（约 **21.7×**，触 **H8**，只能引用准确率或成本之一）。本轮读数只作 harness 级
对照，不入 500 题主表、不改任何 cortex 默认。

- 派发：首跑 `51234442667`（head `2f7cf590`；步骤 15 安装后 `import langmem` 死于 `ModuleNotFoundError: No module named 'orjson'`，
  ¥0）→ 修 workflow 安装行 `pip install "langmem==0.0.30" "orjson>=3.10"`（提交 `2f7cf590`）后同输入重派
  **`51235140455`**（head `2f7cf590`，03:10:56Z queued → success；步骤 15 安装、16 manifest 冒烟、19 计量代理、
  20 下载语料、23 sample、26 `Read and grade (2.8k budget)` 均 success；SUT 臂读臂步骤按设计 skipped，读臂重新摄取）。
- artifact `competitor-retrieval`（id 17622192580）文件：`competitor-read.json/.txt`、`competitor-paired.txt`、
  `competitor-sut-langmem.txt`、`langmem-manifest.json`、`sut-cost.txt`、`sut-llm-stats.json`、`competitor-sample.*`。
- 设计逐项到达：`langmem==0.0.30` + `langgraph 1.3.6`；`manifest {name: langmem, build: embedding, version: 0.0.30}`；
  `notes`：`dims=1024`、`model=embedding-3`、`base_url=https://open.bigmodel.cn/api/paas/v4`、`mode=openai-cached`、
  `namespace=['longmemeval']`、`extraction="none: one memory item per turn, content unchanged"`；`configuration: k=10,
  mode=isolated, reader=deepseek-chat (chain-of-note/con, temp=0), judge=deepseek-chat (official per-type templates, temp=0)`。
- 读数表（20 题，k=10，isolated）：

| 臂 | build | recall@10 | all-gold@10 | MRR | 准确率 | 能力（正确/读题） | ~tok/题 | 自身模型调用 |
| --- | --- | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| `lexical-reference` | none | 85.0% | 75.0% | 0.787 | — | — | 34,629 | — |
| `cortex-session` | none | 85.0% | 80.0% | 0.792 | **65.0% (13/20)** | ABS 4/4 a3/4、IE 1/4 a1/4、KU 4/4 a4/4、MR 4/4 a3/4、TR 4/4 a2/4 | 33,556 | — |
| **`langmem`** | embedding | **100.0%** | 0.0% | **0.917** | **75.0% (15/20)** | ABS 4/4 a3/4、IE 4/4 a3/4、KU 4/4 a4/4、MR 4/4 a2/4、TR 4/4 a3/4 | **1,546** | **0** |
| `cortex/whole-8t` | none | 0.0% | 0.0% | 0.000 | — | — | 3,003 | — |
| `cortex/trim-8t` | none | 75.0% | 0.0% | 0.750 | — | — | 2,712 | — |
| `cortex/trim-2.8k` | none | 85.0% | 0.0% | 0.800 | — | — | 2,799 | — |
| `null-floor` | none | 0.0% | 0.0% | 0.000 | — | — | 0 | — |

- 配对检验（`competitor-paired.txt`）：`cortex-session->langmem n 20, +3, −1, delta 10.0%, p 0.6250, not significant`
  （alpha 0.05）。逐题翻转 4 题：`08f4fc43`（TR，langmem 胜）、`06878be2`（IE，langmem 胜）、`07b6f563`（IE，langmem 胜）、
  `0100672e`（MR，cortex 胜）。
- 摄取：`972 of 972 session(s) stored, 0 refused`（9,824 turns，每轮一条 item）；`0 refusal(s), 0 empty result(s) of 20 question(s)`。

**判据对照**：

| 判据 | 读数 | 结果 |
| --- | --- | --- |
| **H1** 身份一致 | 同一次 invocation 的配对表：题集/题号/k/reader/判官提示摘要同一（表头 `configuration` 一行逐字打印两臂共用） | 过 |
| **H2** 冒烟门 | `ingestSkipped=[]`；`found>0` 20/20（≥18） | 过 |
| **H3** 配对检验 | `+3/−1`，McNemar p=0.6250，artifact 打印题目 id | 过（不显著，不写净差结论） |
| **H4** 成本列 | 两臂同一记账：`~tok/q` 1,546 vs 33,556；`build` 类 langmem=embedding、cortex-session=none；摄取期模型调用 langmem=0 | 过（只可引用成本，不可与准确率联合声明，见 H8） |
| **H6** manifest | `name=langmem`、`build=embedding`、`version=0.0.30` 印在分数旁 | 过 |
| **H8** 预算对等 | 1,546 vs 33,556 ≈ **21.7×**（>2×） | 触发 → 只引准确率或成本之一，不做 cost-accuracy 联合声明 |
| **L1** manifest 校验 | 冒烟步骤 exit 0：name/build/version/dims=1024/model=embedding-3 全对 | 过 |
| **L2** 摄取完整 | 972/972 sessions、9,824 turns、0 refused、`ingestSkipped=[]` | 过 |
| **L3** 预算 | 无 SUT 内部 LLM 调用；嵌入走智谱 `embedding-3` 内容寻址缓存（读臂前 smoke 的 `embedCache` 为 0 calls，读臂内摄取 972 session 的嵌入计费不在本次 artifact 的 `sut-cost.txt` 里，见下「成本口径」） | 见成本口径 |

**成本口径（重要，防止误读）**：`sut-llm-stats.json` 为 `{calls:0, failures:0, prompt_tokens:0, completion_tokens:0,
elapsed_seconds:537.912}`（`/stats` 全量）。这是**计量代理只会计数被它计量的系统自身调用**：`langmem` 的
`build=embedding` 不调用聊天模型，所以自身调用为 0；共享 reader/判官的 20 次读题 + 20 次判分走 `createLlmFromEnv`
（其 base 取 `CORTEX_READER_BASE_URL`/`DEEPSEEK_BASE_URL`，本 workflow 未设置这两个变量，故默认 `https://api.deepseek.com/v1`），
不在 `/stats` 内——`read: 20` 与 `usage.calls: 0` 并不矛盾，前者是共享 reader 的读题数，后者是被测系统**自身**调用数。
因此不能由 `calls: 0` 推出「本次零成本」；按同口径估算的付费量级为：共享 reader 20 题（上下文 33,556 与 1,546 tok/题）+ 判官 20 次 + 智谱嵌入 972 session 语料，量级约 **¥1–3**（见 §4 投影 ≤¥5）。
