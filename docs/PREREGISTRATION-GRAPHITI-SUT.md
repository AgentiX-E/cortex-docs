# 预登记：Graphiti 作为被测系统（`sut=graphiti`）的 20 题同台 pilot —— withdraw（不派发，陈述性拒绝）

**Status:** withdrawn

## 0. 一句话

竞品 harness 队列第 6 位（`cortex/docs/PLAN-COMPETITOR-HARNESS.md` §7.3）：`getzep/graphiti`（Apache-2.0，PyPI
`graphiti-core 1.0.1`，`Requires-Python <4,>=3.11`）的「图遍历 + 边有效期窗口」是我们要对标成本 SOTA（**4,878 tokens/
正确回答**）的一行；本登记在派发前依据钉版源码（`graphiti_core-1.0.1-py3-none-any.whl`）的调用图做成本投影，结论为 **withdraw**：
在 pilot 预算上限 ¥15 内无法运行其真实摄取路径，因此按 §7.5 把这一 grade C 行转为**陈述性拒绝**，而不是一条没有出处的数字。

## 1. 退登记依据（为什么 withdraw）

| # | 事实（钉版源码 / 前序 artifact） | 后果 |
| ---: | --- | --- |
| 1 | `graphiti-core 1.0.1` 元数据 `Requires-Dist: neo4j>=5.26.0`；`graphiti_core/driver/` 仅 `neo4j`、`falkordb`、`neptune`、`relate` 四个后端，**无嵌入式存储** | 需要 Neo4j 或 FalkorDB 服务（GitHub runner 可用 service container，**不是**阻塞点） |
| 2 | `Graphiti.add_episode` 文档：`This method extracts information from the episode, creates nodes and edges`；`ingestion/phases.py` 调用 `extract_nodes` → `resolve_extracted_nodes` → `graphiti._extract_and_resolve_edges`（实体、节点消解、边抽取、边消解各至少 1 次模型调用），另有 `repair.llm_calls` 修复调用 | 每 episode **≥4 次 LLM 调用**，真实摄取路径是 `build: llm`，这正是 §7.4 要检验的「4,878 tokens/正确回答 是否以未计入的摄取成本购买」 |
| 3 | 1.0.1 的 `GLiNER2Client` 只把**实体抽取**换成本地 GLiNER2（205M–340M 参数），docstring 明言「所有其他操作（边/关系抽取、去重、摘要等）委托给必需的 `llm_client`」；`JevClient` 是托管端点 `api.typesafe.ai/v1/systemone` 且需 `JEV_API_KEY` | 没有无 LLM 的完整摄取路径；本地模型只省实体抽取这一步 |
| 4 | `Graphiti.add_triplet` 可绕过抽取直接写节点/边，但节点/边的内容与语义规则将由我方生成 | 测的会是我方构造的图，不是 Graphiti 的图构建机制，按 §7.4 属不公平复刻，不采用 |
| 5 | 同 harness 20 题 pilot（`longmemeval/s/20`，isolated 模式每题 `reset`+`ingest`）实测摄取量：**972 sessions、9,824 turns**（每题 48.6 sessions / 491.2 turns；取 `mem0`/`langmem`/`MemOS`/`Hindsight` 的 artifact `sessions=972, turns=9824`） | 决定 episode 总量：按 session 聚合为 972 episodes，按轮为 9,824 episodes |

**预算投影**（DeepSeek 刊例 ¥2/M prompt、¥8/M completion，2026-11-22；每次调用 3,000 prompt + 500 completion 为保守估）：

| 摄取粒度 | episodes | 模型调用（≥4/集） | prompt | completion | 合计 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 episode / session（最省） | 972 | ≥3,888 | 11.66M → ¥23.33 | 1.94M → ¥15.55 | **≈ ¥38.9** |
| 1 episode / turn（vendor message 口径） | 9,824 | ≥39,296 | 117.9M → ¥235.8 | 19.65M → ¥157.2 | **≈ ¥393.0** |

即便按每次 1,000 prompt + 200 completion 的下限，3,888 次调用也为 **≈ ¥14.0**，已与 ¥15 上限持平，且未计消解重试/修复调用、
嵌入（智谱 `embedding-3`）与共享 reader/判官（同 harness 实测刊例 ¥1.3527）。最省粒度也超上限；调用量级
3,888–39,296 次在默认并发下的墙钟同样远超 pilot 窗口。结论：**本轮预算内不可执行，withdraw**。

## 2. 若未来重开，判据照旧

| # | 判据 | 阈值 | 不成立时 |
| --- | --- | --- | --- |
| **H1** | 身份一致：题集指纹、题号集合、`k`、reader/判官提示摘要两臂相同且写在 artifact | 逐字成立 | 不是一对，不得引用 |
| **H2** | 冒烟门：`ingest.skipped` 为空且 `found > 0` 的题 ≥ 18/20 | ≥18 | 「本轮不可比」，不出分数 |
| **H3** | 配对检验：wins/losses/ties 与题目 id、精确 McNemar p | 随 artifact 打印 | 不写净差结论 |
| **H4** | 成本列：每题上下文 token、`build=llm` 的摄取期模型调用与 token（`sut-llm-stats.json` + `llmUsage` 快照） | 随 artifact 打印 | 不写成本结论 |
| **H6** | manifest：`name`、`build`、`version` 打印在分数旁 | 逐字成立 | 数字不可归属 |
| **H8** | 预算对等：若两臂每题上下文相差 > 2×，只可引用准确率或成本之一 | 报告比值 | 不做 cost-accuracy 联合声明 |
| **L1** | manifest 校验：`name=graphiti`、`build=llm`、`version=1.0.1`、graph 后端写在 `notes` | 冒烟步退出 0 | 视为驱动未就绪，不出分数 |
| **L2** | 摄取完整：`ingest.sessions=972`、`ingest.turns=9,824`、`skipped=[]` | 逐字成立 | 记缺口 |
| **L3** | 预算：本次派发总花费 ≤ 批准上限（**需先提高上限**，见 §3） | ≤ 上限 | 停止，不重派 |
| **L4** | `build=llm` 的调用可归属：`sut-llm-stats.json calls > 0`，且按 `sut_llm_proxy` 前缀单独记账 | 逐字成立 | 成本列不可引用 |

## 3. 重开条件（满足任一才另立预登记）

1. 上游在钉版中提供**完整无 LLM 摄取路径**（实体、边抽取与消解均由本地模型完成，或官方提供确定性的 triplet 构建器且
   文档声明为受支持配置），使 20 题投影 ≤ ¥15；或
2. 预算被明确批准提高到 **≥ ¥40**（session 粒度）并允许数十分钟墙钟（含 Neo4j/FalkorDB service container 启动）。

## 4. 成本

本登记未派发：**¥0**。累计支出不变（**¥457.467468**，见 §236.337）。

## 5. 结论（陈述性拒绝）

`graphiti` 这一行的状态由「需图数据库、未运行（grade C）」更新为**陈述性拒绝**：不是买不起一行代码，而是其真实路径
（LLM 抽取 + 消解 → 图遍历 + 有效期窗口）的 20 题摄取投影 ¥38.9–¥393 超出 pilot 上限 ¥15；按 §7.5，陈述性拒绝与 A 级行
一样是可引用的结论，只是它说的是「这次不测、为什么」，不是「它很差」。本文件不改变任何 SOTA 读数：DISO Task 1 `R+`
micro F1 **0.9656** 仍唯一 SOTA；LME-S 93.45% vs **Recallium 98.4%**；MR 84.30% vs **MemCog 92.48%**；可发布信号=否。
