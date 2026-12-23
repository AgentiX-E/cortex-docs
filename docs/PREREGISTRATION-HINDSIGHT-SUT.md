# 预登记：Hindsight 作为被测系统（`sut=hindsight`）的 20 题同台 pilot

**Status:** decided

## 0. 一句话

竞品 harness 队列第 5 位（`cortex/docs/PLAN-COMPETITOR-HARNESS.md` §7.3）：`vectorize-io/hindsight`（MIT，PyPI
`hindsight-api-slim 1.4.1`，导入名 `hindsight_api`）的**逐字块记忆**（`retain_extraction_mode=chunks`，vendor 文档
明确为「没有抽取」：retain 路径在触碰任何 LLM 队列之前返回）通过它自己的 `POST /v1/default/banks/{bank}/memories/recall`
读取，固定我方 DeepSeek reader / DeepSeek 判官 / 智谱 `embedding-3`（1024 维），在 LongMemEval-S 的 20 题分层子集上与
`cortex-session` 同台；目的：把 Hindsight 这一行（vendor 自报 94.6% 是含 LLM 抽取/巩固/reflect 的完整栈，`build: llm`）
的**无模型调用检索臂**变成一条我方 harness 实测的对照，并检查其 recall 排序（semantic + BM25 + graph RRF + recency
boost）有没有值得复刻的机制。

## 1. 设计

| 项 | 取值 | 说明 |
| --- | --- | --- |
| 被测系统 | `hindsight-api-slim[embedded-db]==1.4.1`（PyPI 精确版本） | `tools/competitor-sut/hindsight_driver.py`；`manifest.name=hindsight`、`build=embedding` |
| 服务形态 | 驱动以子进程启动 `hindsight-api --host 127.0.0.1 --port <ephemeral>`；存储 = `HINDSIGHT_API_DATABASE_URL=pg0` 嵌入式 Postgres + pgvector（数据在 `$HOME` 下，进程唯一 bank id 防跨运行残留） | GitHub Actions runner 为非 root 用户（`initdb` 拒绝 root；本地 root 冒烟会明确报此错） |
| 臂的定义 | `retain_extraction_mode=chunks`：每轮一个 memory item（`content` 原文、`document_id=session id`、`timestamp` 由题目的 `at` 毫秒转 ISO），chunk 模式逐字落库；检索 = `recall(query, max_tokens=16384)` 取前 `limit` 条 | `HINDSIGHT_API_ENABLE_AUTO_CONSOLIDATION=false`、`HINDSIGHT_API_WORKER_ENABLED=false`、`HINDSIGHT_API_MCP_ENABLED=false`、`HINDSIGHT_API_RERANKER_PROVIDER=rrf`；LLM 客户端指向占位端点（本臂不调用） |
| vendor 排序 | recall 返回已排序结果，每条带 `scores.final`（semantic+BM25+graph RRF+recency 合成） | 协议 `score` 可选 → 填 `scores.final`；`mentioned_at` 转回 `at` 毫秒 |
| 嵌入空间 | 智谱 `embedding-3`，1024 维，`HINDSIGHT_EMBEDDER=openai-cached`（`embed_cache_proxy` 内容寻址缓存，返回端点原向量）；`openai` 为对照 | Hindsight `openai` embeddings provider 显式 `HINDSIGHT_API_EMBEDDINGS_OPENAI_DIMENSIONS=1024`；与 `cortex` 注册臂同一向量空间 |
| reader | `deepseek-chat`，`con` 提示，`temperature=0` | harness 共享 reader |
| 判官 | `deepseek-chat`，LongMemEval 官方 per-type 提示，`temperature=0` | `judge.source=reader` |
| 数据集与样本 | LongMemEval-S cleaned（sha256 由 workflow 记录），`questions=20` round-robin 五能力，`limit=10` | 与 `langmem`/`memos` 20 题 pilot 同口径 |
| 重复 | 单次（20 题 pilot） | 重复性可由后续 20 题重跑覆盖；本 pilot 出 H2–H4/H6/H8/L1–L4 读数 |
| 同台臂 | `read_arms=cortex-session,hindsight`、`read_prompts=con` | `cortex-session` 为同 harness 我方臂 |
| 变换变量 | 仅被测系统（驱动与存储实现） | reader/judge/提示/题集/top-k 全部相同（H1） |

## 2. 判据

沿用 `PLAN-COMPETITOR-HARNESS.md` §7.2 的 H 判据；本 pilot 新增 L 判据：

| # | 判据 | 阈值 | 不成立时 |
| --- | --- | --- | --- |
| **H1** | 身份一致：题集指纹、题号集合、`k`、reader/判官提示摘要两臂相同且写在 artifact | 逐字成立 | 不是一对，不得引用 |
| **H2** | 冒烟门：20 题中 `ingest.skipped` 为空且 `found > 0` 的题 ≥ 18/20 | ≥18 | 「本轮不可比」，不出分数 |
| **H3** | 配对检验：wins/losses/ties 与题目 id、精确 McNemar p | 随 artifact 打印 | 不写净差结论 |
| **H4** | 成本列：每题 prompt token（两臂同一记账）+ 各臂 `build` 类 + 摄取期模型调用数；`llmUsage` 快照给出共享 reader/判官实测量 | 随 artifact 打印 | 不写成本结论 |
| **H6** | manifest：`name`、`build`、`version` 打印在分数旁 | 逐字成立 | 数字不可归属 |
| **H8** | 预算对等：若两臂每题上下文相差 > 2×，只可引用准确率或成本之一 | 报告比值 | 不做 cost-accuracy 联合声明 |
| **L1** | manifest 校验：`name=hindsight`、`build=embedding`、`version` 非 `unknown`、`notes.dims=1024`、`notes.model=embedding-3`、`notes.extraction` 以 `chunks` 开头 | workflow 冒烟步退出 0 | 视为驱动未就绪，不出分数 |
| **L2** | 摄取完整：`ingest.sessions` 等于送入的非空 session 数、`ingest.turns` 等于非空轮数、`skipped=[]` | 逐字成立 | 记缺口，按 refused 原因分析 |
| **L3** | 预算：本次派发总花费 ≤ ¥15（投影见 §4） | ≤15 | 停止，不重派 |
| **L4** | 本臂无模型调用：`sut-llm-stats.json` `calls == 0` 且服务不启动 LLM 验证 | `calls == 0` | 本臂 `build` 类不成立，本轮读数不作 `build=embedding` 引用、停止分析 |

## 3. 可否证条款

一次派发；基础设施失败（workflow 步骤、安装、pg0 启动、缓存写失败）可同输入重派一次并记录 run id。产物只取
workflow artifact（`competitor-retrieval` 内的 `competitor-read.json`、`competitor-sut-hindsight.txt`、
`hindsight-manifest.json`、`sut-cost.txt`、`competitor-paired.txt`、`sut-llm-stats.json`）。任何分数只作 **harness 级**
对照，不与 cortex 500 题主表混排；`competitor-ledger.json` 的 500 题 QA 组不因本 pilot 增加条目。Hindsight 的 vendor
自报 94.6%（Gemini 3.1 Pro 等）来自含 LLM 抽取/巩固/reflect 的完整栈，与本 `chunks` 臂不是同一配置；本 pilot 不为其
vendor 数字背书，也不可由本臂外推。

## 4. 成本

- 嵌入：智谱 `embedding-3`（1024 维），20 题语料 ≈ 0.4–0.7M token（内容寻址缓存让读取臂的重摄取命中；Hindsight
  内部按 10 条一批发 `/embeddings`），约 **¥0.5–1.5**。
- reader：`cortex-session` 20 题 × ~35k prompt token ≈ 0.7M prompt + 输出，约 **¥1.5**；`hindsight` top-10 轮上下文
  （逐字 chunk，数 KB）约 **¥0.3**。
- 判官：40 次调用约 **¥0.3**。
- Hindsight 自身模型调用：**0**（`chunks` 模式；本地冒烟实测 stub LLM 端点 0 请求，`sut-llm-stats.json` 预期 `calls=0`）。
- 合计投影 **≤ ¥5**，上限 **¥15**。`llmUsage` 快照首次让共享 reader+判官的 token 可从 artifact 直接读出（不再只是投影）。

## 5. Result

**结论**：pilot 成功出数，`hindsight` **5/20 = 25.0%** vs `cortex-session` **14/20 = 70.0%**（同一 reader/判官/题集/k），
McNemar `+0/−9`、delta **−45.0 点**、精确 **p = 0.0039**（**显著回退**）；上下文 `hindsight` **4,488** tok/题 vs
`cortex-session` **33,556** tok/题（约 **7.48×**，触 **H8**，只能引用准确率或成本之一）。本轮读数只作 harness 级对照，
不入 500 题主表、不改任何 cortex 默认。

**派发**：run **`51268584080`**（head `ea77cf83`，06:43:14Z dispatch → 07:03:04Z completed success，约 19 分 50 秒）：步骤 19
安装 `hindsight-api-slim[embedded-db] 1.4.1` success、步骤 20 manifest 冒烟 success（`hindsight manifest ok: 1.4.1 embedding-3
1024`）、步骤 23 计量代理 success、步骤 28 摄取成功、步骤 30 reading success、步骤 35 cost success、步骤 37 上传 artifact。
**0 拒答、0 空结果**；摄取 **972/972 sessions、9,824 turns、0 refused**。

**读数与判据**：

| 判据 | 读数 | 阈值 | 结果 |
| --- | --- | --- | --- |
| **H1** 身份一致 | 同一 invocation 的配对表；题集/题号/k=10/reader/判官提示两臂相同 | 逐字成立 | 过 |
| **H2** 冒烟门 | `ingestSkipped=[]`、`0 empty result(s)`、`found>0` 20/20 | ≥18 | 过 |
| **H3** 配对检验 | `+0 / −9`、delta −45.0 点、McNemar p=0.0039（regressed） | artifact 打印 | 过（显著回退） |
| **H4** 成本列 | ~tok/q 4,488 vs 33,556；build 类 embedding vs none；摄取期模型调用 0；`llmUsage` 快照 70 calls / 675,571 prompt / 189 completion | 打印 | 过（本轮首次实测量） |
| **H6** manifest | `name=hindsight`、`build=embedding`、`version=1.4.1` | 逐字成立 | 过 |
| **H8** 预算对等 | 7.48×（>2×） | 报告比值 | **触发**（只引准确率或成本之一） |
| **L1** manifest 校验 | 冒烟步 exit 0；`notes.dims=1024`、`notes.model=embedding-3`、`notes.extraction=chunks…` | 逐字成立 | 过 |
| **L2** 摄取完整 | **972/972 sessions、9,824 turns、0 refused** | 逐字成立 | 过 |
| **L3** 预算 | 共享 reader+判官实测刊例 **¥1.3527**（并入累计）；嵌入量级 ~¥0.3–1.0 未计量 token | ≤¥15 | 过 |
| **L4** 本臂无模型调用 | `sut-llm-stats.json calls=0`；本地冒烟 stub LLM 0 请求；`SKIP_LLM_VERIFICATION=true` | `calls == 0` | 过 |

| 读数 | `hindsight` | `cortex-session` |
| --- | --- | --- |
| 准确率 | **5/20 = 25.0%** | **14/20 = 70.0%** |
| 分能力 | ABS 4/4 a3/4 · IE 3/4 a1/4 · KU 4/4 a1/4 · MR 4/4 a0/4 · TR 4/4 a0/4 | ABS 3/4 · IE 1/4 · KU 4/4 · MR 3/4 · TR 3/4 |
| recall@10 | **95.0%** | 85.0% |
| all-gold@10 | 0.0% | 80.0% |
| MRR | 0.677 | 0.792 |
| 上下文 | **4,488 tok/题**（mean chars 17,951.55） | **33,556 tok/题**（134,224.55） |

**成本口径**：`sut-llm-stats.json calls=0` 是**被测系统自身**调用计数（`chunks` 模式在触碰 LLM 队列前返回，
`HINDSIGHT_API_ENABLE_AUTO_CONSOLIDATION=false`、`WORKER_ENABLED=false`）；共享 reader+判官本轮首次由
`competitor-read.json` 的 `llmUsage` 快照给出：**70 calls / 675,571 prompt / 189 completion / cache-hit 585,468
（86.7%）/ unpriced 0**，按价位表（¥2/M prompt、¥8/M completion，不计 cache 命中，故**高估**）**¥1.3527**；
若按 cache 命中 ¥0.5/M 折算约 ¥0.4745。嵌入（智谱 `embedding-3` 1024 维、9,824 turns + 20 查询，经 `emb_cache_proxy`）
未计量 token，量级约 ¥0.3–1.0 待核，未并入累计（该计量缺口已在 §236.338 关闭：`embedCache.promptTokens`；本 artifact 早于该改动，不可回溯补齐，故本行嵌入成本保持「未计量」标注）。

**产物与缺陷修复**：`hindsight-manifest.json` 已随 artifact 上传并校验通过；`competitor-read.json` 顶层新增
`llmUsage`（`tools/competitor-harness.mjs` 对 `measureRetrieval` 前后 `llmUsage()` 取差，`sut-cost-report.mjs` 打印并计价，
旧 artifact 无快照时明确写 `not recorded` 而非 0）。开发期 TDD 修复两处真 bug：① `HINDSIGHT_API_SKIP_LLM_VERIFICATION`
按 `== "true"` 解析，写 `"1"` 时启动仍发 1 次 LLM 验证请求（改为 `true` 后 stub 计数 0）；② 嵌入式 Postgres 的
数据在 `$HOME` 下跨进程保留，固定 bank 名会把上一次运行的语料带进下一次首次检索（首次 reset 在服务存在前发生、
无法删除）→ bank id 改为携带 pid + 时间戳，并加 e2e 测试 `test_two_runs_do_not_see_each_others_store`。

**解读与可否证**：Hindsight 的 `chunks` 臂（逐字块 + embedded pgvector，recall 融合 semantic/BM25/graph RRF + recency）
给出本轮**最高证据召回**（recall@10 95.0%），但 top-10 只占每题 ~4,488 token（1/7.5 于 `cortex-session`），且每条命中
只是单轮 chunk（all-gold 0.0%、MRR 0.677），reader 看不到跨轮上下文 → 准确率 **−45.0 点、p=0.0039 显著回退**。其
vendor 自报 94.6%（Gemini 3.1 Pro）来自含 LLM 抽取/实体解析/巩固/reflect 的完整栈（`build: llm`），不在本臂内，也
不能由本臂外推；**无值得复刻的新机制进入产品默认**。该行也验证了 `PLAN-COMPETITOR-HARNESS.md` §7.4 的预期：reader
变弱/上下文受限时，记忆增益会收缩甚至为负；「高召回」不等于「可回答」。
