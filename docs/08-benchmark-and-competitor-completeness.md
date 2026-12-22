# 权威测评集与竞品台账：完备性核查（2026-12-06；数值于 2026-12-12 复核：cortex 93.40 → 93.05，台账 62 → 73 条）

> 对象：`AgentiX-E/cortex` 长期 / 智能体记忆层。
> 目的：回答每轮六问的第 1、2 问——**该领域的权威测评集与各自竞品排行榜是否已经完备**，并穷举标注每个测评集、竞品是否使用 LLM、技术栈、各项指标与成本（Token 消耗）。
> 纪律：每个数字带一手来源；**不同口径的数字不混排**（`(数据集, 变体, 答题模型, 判官, harness, 计分规则)` 六元组只要一维不同就不可比）；厂商自报与第三方/同台实测分开标注。本文件只登记可引用事实，不制造未测数字。

---

## 1. 结论先行

**测评集完备性：本轮从"未完备"升级为"核心全集已覆盖、边界集已登记"。** 上一轮（§236.110–112）六问第 1 问持续标注"MERIT / StaleBench / STALE / BEAM / DolphinBench / ProactiveMemBench 未入台账"。本轮联网核实后：

- BEAM 早已在 `evidence/longmemeval/memory-benchmark-sota-landscape.md` §4 覆盖；
- MERIT、STALE、DolphinBench、STATE-Bench、LongMemEval-V2、LifeBench、PersonaMem v2、MemBench、MemoryAgentBench 本轮补入（§3、§4）；
- ProactiveMemBench 未找到可核验的一手论文/榜单（见 §6 "已核查但未采信"），如实登记为"来源不足、暂不引用"，不编造数字。

**竞品完备性：核心竞品已覆盖。** `cortex/tools/competitor-ledger.json` 的 73 条条目覆盖 LongMemEval 55 / LoCoMo 17 / BEAM 1，含 Mem0、Zep、Mastra、Hindsight、Honcho、Supermemory、MemCog、ContextStream、agentmemory、Maximem Synap 等。本轮新增 DolphinBench 榜单（6 个记忆系统 × 3 档模型）作为**独立口径**登记（§4.1），不与 LongMemEval-S 混排。

**cortex 位置不变**：LongMemEval-S 的**注册配置**是 **93.05%（四遍均值 465.25/500，run `48098500569`）@ 7,326 token/题**，非 SOTA。`467/500 @ 7,346` 是同一臂两遍的旧读数（run `45760081761`），已被四遍口径替代；单遍引用从此不可用。

---

## 2. 权威测评集全集（核心领域：带记忆的问答 / 任务执行）

### 2.1 对话记忆问答基准（与 cortex 直接相关）

| 测评集 | 年份 / 会议 | 规模 | 评测能力 | 是否用 LLM（答题/判官） | 主流技术栈 | 一手来源 |
|---|---|---|---|---|---|---|
| **LongMemEval-S / M / L** | 2024 / ICLR 2025 | 500 QA；S≈115K tok/40 会话 | 单/多会话、时序、知识更新、拒答 | 答题 LLM + LLM judge | Python（原论文）；cortex 为 TypeScript | [arXiv:2310.20153](https://arxiv.org/abs/2310.20153) |
| **LoCoMo** | 2024 / ACL | 1,540 QA / ~35 会话，~16K tok/会话 | 单跳、多跳、时序、开放域、对抗 | 答题 LLM + LLM judge | Python | [arXiv:2406.08543](https://arxiv.org/abs/2406.08543) |
| **BEAM** | 2026 / ICLR 2026 | 100 对话 / 2,000 QA；128K·500K·1M·10M tok | 10 类：事实追踪、更新、矛盾消解、时序、指令/偏好、多跳、摘要、拒答 | 答题 LLM + 判分器 | Python | [mem0 榜单](https://mem0.ai/blog/ai-memory-benchmarks-in-2026)；[调研汇总](https://github.com/openJiuwen-ai/agent-memory/blob/mem2.0/docs/design/memory_benchmarks.md) |
| **MemoryAgentBench** | 2025 | 增量多轮；EventQA / FactConsolidation；100K+ tok | 准确检索、测试时学习、长程理解、冲突消解/选择性遗忘 | 答题 LLM + LLM judge | Python | [调研汇总](https://github.com/openJiuwen-ai/agent-memory/blob/mem2.0/docs/design/memory_benchmarks.md) |
| **PersonaMem v1 / v2** | 2025 / 2025 | v1: 180+ 会话；v2: 1,000 persona / 20K+ 偏好 / 5,000 QA / 128K tok | 用户画像记忆、偏好演化、个性化回复 | 15 个 SOTA LLM 自带榜 | Python | [GitHub bowen-upenn/PersonaMem](https://github.com/bowen-upenn/PersonaMem) |
| **MemBench** | 2025 / ACL Findings | 多场景×多层级，~100K tok | 事实性 + 反思性记忆；准确率/召回/容量/时间效率 | 混合 | Python | [调研汇总](https://github.com/openJiuwen-ai/agent-memory/blob/mem2.0/docs/design/memory_benchmarks.md) |
| **LongMemEval-V2** | 2026 | 451 题；100–498 会话；25M–115M tok | 静态状态回溯、动态状态追踪、工作流知识、环境陷阱、前提意识 | 答题 LLM + LLM judge | Python/Web Agent | [分析](https://cheesecat.net/blog/agent-memory-evaluation-benchmark-methodology-2026-zh-tw) |
| **LifeBench** | 2026 | 10 用户 / 2,003 QA / ~66M tok（全年多源数字痕迹） | 信息抽取、多源推理、时序演化、非陈述性记忆 | 答题 LLM + 多模态 judge | Python（多模态） | [调研汇总](https://blog.gitcode.com/875a3d1b98840abaf92e917478fbb597.html) |

### 2.2 任务执行 / 状态 / 成本基准（记忆是否改变动作）

| 测评集 | 年份 | 规模 | 评测能力 | 是否用 LLM | 技术栈 | 一手来源 |
|---|---|---|---|---|---|---|
| **MERIT** | 2026-09 | 23,440 episode / $42.57 | 工具型 agent 的记忆边际效用、泄漏检查、更新事实、受控损坏、全成本计量 | agent LLM（gpt-4.1-mini / GPT-4.1 / Claude Haiku 4.5）+ 记忆侧 gpt-4.1-mini；判官为检查代码（非 LLM） | Python | [arXiv:2609.05441](https://arxiv.org/abs/2609.05441)；[代码](https://github.com/smshweta/merit-bench) |
| **STALE** | 2026-05 | 400 场景 / 1,200 查询 / ≤150K tok | 隐式冲突：状态消解 SR、前提抵抗 PR、隐式策略适配 IPA | 前沿 LLM + 开源 LLM + 记忆框架；无独立 LLM 判官（精确匹配） | Python | [arXiv:2605.06527](https://arxiv.org/abs/2605.06527) |
| **DolphinBench** | 2026-09 | 600 任务 / 3 人设 / ~500K tok/人 | 记忆驱动的真实动作任务（邮件/日历/PR/文档） | agent LLM（GPT 5.6 Luna / MiniMax M3 / Claude Sonnet 5）+ LLM grader（gpt-5.6-sol） | Python（Apache-2.0） | [官方榜](https://dolphinbench.ai/leaderboard)；[past.dev 独立读数](https://past.dev/benchmarks/dolphinbench) |
| **STATE-Bench** | 2026 | 450 任务 / 3 域（客服/旅行/购物） | 端到端任务完成：pass@1、可靠性 pass^5、延迟、成本 | agent LLM + 端到端判分 | Python | [Mem0 榜单综述](https://mem0.ai/blog/ai-memory-benchmarks-in-2026) |

### 2.3 长上下文理解基准（相邻领域，与记忆层不可直接比较）

LongBench v2、InfiniteBench、BABILong、RULER、DialSim/LongDialQA——测的是单模型读一份长输入，不是跨会话记忆层。详见 `evidence/longmemeval/memory-benchmark-sota-landscape.md` §1B。

---

## 3. MERIT 与 STALE：与 cortex 设计直接相关的机制证据

这两个基准不改变 LongMemEval-S 的分数，但给出了 cortex 反馈链（feedback→credit→calibration，issue #1）的**独立一手证据**，因此登记其精确数字。

### 3.1 MERIT（arXiv:2609.05441，2026-09）

| 量 | 精确值 | 对 cortex 的含义 |
|---|---|---|
| 计分 episode / API 成本 | 23,440 / $42.57（pilot 9,940/$9.12 + full grid 13,500/$33.45） | 成本计量的权威口径 |
| 依赖任务记忆增益 | 0.00 → 0.55–1.00（C0 在九个 cell 全为 0.000） | 记忆在任务执行上确有效应 |
| 更新事实上 embedding 检索 | 0.30–0.95 跨模型；最大 seed gap 0.45（C2 D1-hard 逐 seed 0.45/0.90/0.75） | 检索质量与稳定性是核心瓶颈 |
| 检索到正确值后 agent 实际采纳 | **55**（正确值出现的 probe 数）中 **30** 次采纳，Ignore Rate 0.45 | **检索质量 ≠ 采纳**——与 cortex `adoptionOf` / `scoreProvenance` 的动机一致 |
| update-on-write 存储 | LLM 摘要 C3 0.80–1.00；结构化事实 C4 0.70–1.00；混合 C5 反而更差 | 写侧裁决优于读侧检索 |
| 成本效率 | 每域最优条件是 full replay 的边际效用/美元 **2.7–3.9×**（full replay 1,222–1,741 pts/$） | full replay 从不经济——支持 cortex 的检索+门控路线 |
| 比较的 agent 模型 | gpt-4.1-mini（3 seed）、GPT-4.1、Claude Haiku 4.5；诊断抽查 Claude Sonnet 5 / Opus 4.8 | 跨厂商，非同代自比 |
| 记忆实现 | C0 none / C1 full replay / C2 retrieval(text-embedding-3-small) / C3 LLM 摘要 / C4 LLM 抽取事实(update-on-write) / C5 混合 | 五类记忆条件对照 |

### 3.2 STALE（arXiv:2605.06527，2026-05）

| 量 | 精确值 | 对 cortex 的含义 |
|---|---|---|
| 规模 | 400 专家验证冲突场景 / 1,200 查询 / 上下文 ≤150K tok / 100+ 日常主题 | 隐式冲突的权威小基准 |
| 三维判据 | SR（识别旧信息过期）、PR（抵抗带过期前提的提问）、IPA（下游主动应用新状态） | 单纯召回测不到；PR 是 floor |
| 前沿模型上限 | Gemini-3.1-pro 整体 **55.2%**；带错误旧前提时 92%→30%；Qwen3.5-27B 76%→4% | 强模型也在前提抵抗上崩塌 |
| 记忆框架诊断（LightMem） | 新证据检索可见 77.5%（SR/PR）/ 67.8%（IPA）；但新旧共存时仅 **3.3%** 旧记忆被判需更新；有新证据仍失败 SR 56.1% / PR 99.0% / IPA 78.6% | **"检索到 ≠ 裁决为当前状态"**——current-state adjudication gap |
| CUPMEM 原型 | 写侧裁决；PR 在同属性冲突 78% / 传播型冲突 75% | 支持 cortex 的 supersede + 版本裁决路线；代价是依赖预定义属性分类 |

**证据一致性核查**：MERIT 的"55 次正确值出现、30 次采纳、Ignore 0.45"与 cortex 上一轮 `tools/adoption-census-fixture.json` 的 adoption 正交性发现同源；STALE 的"检索可见但裁决失败"与 cortex `scoreProvenance` 要求"divergent>0 才算 host-observed"的判断方向一致。两个独立一手来源共同支持"检索质量与采纳/裁决是不同变量"——这不是 cortex 的自我验证，而是外部佐证。

---

## 4. 竞品排行榜穷举（按测评集分表，不混排）

### 4.1 DolphinBench（准确率 × 美元成本，官方榜，commit 81cb6f8）

2026-09-06 检索于官方榜。三个 harness × 模型档位，成本含 agent + 记忆处理（不含判分），延迟为中位/任务。Markdown 表类型为开源自托管（OSS）/ 闭源云服务（Cloud）。

**档位 A：Hermes Agent + GPT 5.6 Luna**

| 记忆系统 | 类型 | 通过/600 | 准确率 | 成本 USD | 中位延迟 | 来源 |
|---|---|---|---:|---:|---:|---|
| Mem0 | Cloud | 424 | 70.7% | $96.21 | 37.7 s | 官方 |
| Hindsight | Cloud | 417 | 69.5% | $84.65 | 55.3 s | 官方 |
| Honcho | OSS | 411 | 68.5% | $142.85 | 44.7 s | 官方 |
| Hermes built-in | OSS | 394 | 65.7% | $61.48 | 44.4 s | 官方 |
| Supermemory | Cloud | 355 | 59.2% | $345.64 | 52.7 s | 官方 |
| past.dev（自报，未上榜） | Cloud | 490 | 81.7% | $196.72 | 51.6 s | 第三方自报 |

**档位 B：Hermes + MiniMax M3**（弱模型档，顺序不变）

| 记忆系统 | 类型 | 准确率 | 成本 USD |
|---|---|---|---:|
| Mem0 | Cloud | 47.8% | $148.02 |
| Honcho | OSS | 47.3% | $211.85 |
| Hindsight | Cloud | 41.0% | $158.33 |
| Hermes built-in | OSS | 26.5% | $107.03 |

**档位 C：Claude Code + Claude Sonnet 5**（Honcho 领先）

| 记忆系统 | 类型 | 准确率 | 成本 USD |
|---|---|---|---:|
| Honcho | OSS | 35.8% | $1,565.82 |
| Mem0 | Cloud | 32.3% | $1,830.57 |
| Built-in | OSS | 26.3% | $1,132.75 |

**可比性注记**：DolphinBench 的"准确率"是 600 个动作任务的通过率，成本是美元总额，**与 LongMemEval-S 的 500 题问答准确率和 token/题完全不可比**；不得把 70.7% 与 cortex 93.05% 放在同一张榜上排序。past.dev 的 81.7% 是自提交、未经官方验证（其托管校验因证据文件内存溢出仍在排队）。

### 4.2 LongMemEval-S（问答准确率，与 cortex 同口径）

完整榜见 `evidence/longmemeval/memory-benchmark-sota-landscape.md` §2 与 `cortex/tools/competitor-ledger.json`。要点：

| 分档 | 榜首 | 准确率 | 答题模型 | 成本 | 类型 |
|---|---|---|---|---|---|
| 全榜首 | ContextStream | 96.8% | 未披露 | — | Cloud |
| 高阅读器档 | agentmemory V4 | 96.2% | Claude Opus 4.6 | ~$0.170/题 | OSS(Py) |
| 高阅读器档 | Maximem Synap | 95.6% | 增强 | $0.10–0.54/题 | Cloud |
| GPT-4o 档 | Emergence | 86.0% | GPT-4o | — | Cloud |
| GPT-4o-mini 档 | MemCoT | 88.0% | GPT-4o-mini | — | — |
| cortex（本项目） | cortex-memory | 93.05% | DeepSeek | 7,326 tok/题 | OSS(TS) |

**量化差距（本轮口径）**：cortex 93.05%（四遍均值 465.25/500）距榜首 ContextStream 96.8% 差 **3.75 点 ≈ 19 题**，距 Maximem Synap 95.6% 差 **2.55 点 ≈ 13 题**。

**发布口径 vs 厂商稿口径**：Exabase M-1 96.40%（Gemini 3 Flash，厂商稿 grade C）、agentmemory V4 96.2%、MemCog 95.8% 系厂商自报；独立复现的前沿只有 86.5%（Redis）/ 85.8%（memoricai），cortex 在其上约 7 点。"是否 SOTA"必须同时给出两种口径。

### 4.2b 2026 年新出现的记忆系统（口径混杂，分列不混排）

本节登记 2026-12-06 联网核查发现、此前台账未收录的系统。**这些数字口径各异（厂商稿 / 子分 / dataset-adjusted / 不同答题模型），不与 §4.2 的 cortex 同口径榜混排，也不得据此宣称 cortex 的新 SOTA 差距。**

| 系统 | 测评集与口径 | 分数 | 答题模型 / 判官 | 来源性质 | 类型 |
|---|---|---|---|---|---|
| EverMemOS | LongMemEval overall（论文 Table 1–2） | 83.00% | GPT-4.1-mini / GPT-4o-mini+2 辅助判官 | 论文一手，但作者即厂商（self-published） | Cloud |
| EverMemOS | LoCoMo overall（同论文） | 93.05% | GPT-4.1-mini | 同上 | Cloud |
| MemoryBear（红熊 AI） | LongMemEval 总分 | 95% | 未披露 / 未披露 | 厂商稿（新闻发布），无一手论文 | Cloud |
| MemoryBear | LoCoMo 总分 | 91.54% | 未披露 | 厂商稿 | Cloud |
| p-0.io | LongMemEval-S overall | 88.0% | 单 GPU、无外部云 LLM | 厂商榜（self-reported） | OSS(单GPU) |
| p-0.io | LoCoMo（dataset-adjusted） | 92.6%（137/148） | 同上 | 厂商榜，标注为 dataset-adjusted | OSS(单GPU) |
| ByteRover | LongMemEval-S **KU 子分** | 98.7 | 未披露 | sota2.com 聚合（单一子分，非 overall） | — |
| DMF | LoCoMo overall | 77.53 | Average Judge Score | sota2.com 聚合 | — |
| Memobase v0.0.37 | LoCoMo | 75.8% | 未披露 | p-0.io 榜引用 | OSS |
| **Recallium**（2026-09-30） | LongMemEval-S overall | **98.4%**（492/500） | Claude Opus 5.5（agentic）/ GPT-4o 官方 judge（`gpt-4o-2024-08-06`，官方 per-type prompt，T=0） | **一手页面** `recallium.ai/benchmarks`（17 Oct 2026 核验）；同页 90.2（451/500，官方 GPT-4o reader，同一批页面）；盲读、单遍、3.8 条/题 | Cloud |
| **Renor**（2026-10-27） | LongMemEval-S overall | **98.4%**（492/500） | Claude Opus 5.5（xhigh）/ GPT-4o 官方 judge | **一手页面** `renor.cloud/research`，**自述 not held out**（默认在 500 题上选定；开发集外 400 题 394/400）、CI 96.9–99.2、deep search 8,722 token/题；评测脚本开源 | Cloud |
| **Renor**（lean） | LongMemEval-S overall | **94.4%**（472/500） | Claude Opus 5.5 / 同判官 | 同页：lean（top 20、1,300 token），**同页面 Haiku 5.5 83.9 vs Opus 5.5 94.4** | Cloud |
| Exabase M-1（2026-05） | LongMemEval-S overall | 96.43% | Gemini 3 Flash（reader+judge） | corespeed.io 聚合厂商稿，标注"95.4 with top 200" | Cloud |
| Synap / Maximem（2026-10） | LongMemEval-S overall | 95.64% | Gemini 3.8 Flash / GPT-4o 官方 judge | corespeed.io 聚合，标注"95.7 on 470 answerable" | Cloud |
| OMEGA（2026-02） | LongMemEval-S overall | 95.45% | GPT-4.1（reader+judge） | 厂商稿，type-average、466/500 正确 | Cloud |
| CoreSpeed / Lore（2026-08） | LongMemEval-S overall | 94.2%（93.8% 无标签） | Gemini 3.5 Flash（reader+judge；**判官不是 GPT-4o**） | **一手页面** `corespeed.io/bench/memory`；**开源引擎 github.com/corespeed-io/lore + 测试代码**，方法论最透明 | OSS(自托管) |
| MemoryOS（2026-05, sota2） | LongMemEval-S **单用户子分** | 97.14% | GPT-4o-mini | sota2.com 聚合，是 SSU 子分非 overall | — |

**CoreSpeed 方法论（本轮联网核查的核心增量，读者无关的机制与 cortex 直接可比）**：其开源页 `corespeed.io/bench/memory` 明确给出三条读者无关的实测杠杆——(1) **question-type label 选 instruction**：94.2% vs 统一 instruction 93.8%（+0.4pp）；(2) **整会话优于切块**：Top 10 sessions（28k tokens）94.2% vs extracted facts（2.8k）87.8% vs best chunks（13k）84.6%（+5.6~9.4pp）；(3) 全文+向量检索按 rank 融合，recall@10=0.99、0/500 泄漏。这三条是**已开源、可复刻**的机制，比前三名的闭源厂商稿更有核验价值。但 (1) 依赖数据集类型标签（产品侧用户不提供，§236.99 已证伪从文本推断路由）；(2)(3) 属检索/证据侧，§236.107 已判定"检索侧无读者无关 +2 点银弹"。故登记但不据此改写 SOTA 差距。

**为何单列**：MemoryBear 95% 若与 cortex 93.05% 同为 LongMemEval overall，表面高 1.95 点，但它是厂商稿、答题模型与判官均未披露，无法核验六元组是否同口径；ByteRover 98.7 是 **KU 子分**（知识更新单项），不是 overall，绝不能当成"LongMemEval-S 98.7%"；p-0.io 92.6% 是 dataset-adjusted 口径。三者都**不足以改写 §4.2 的 SOTA 差距结论**；Recallium 98.4%（一手页 492/500；旧文 98.41% 系汇总表两位小数转录）同理——它是 Claude Opus 5.5 agent reader + GPT-4o 官方 judge 的厂商自报，同页同时给出"90.2 with GPT-4o"，说明 reading 模型一换分数就掉 8 点，与 cortex 固定 DeepSeek 的口径不可直接相减。登记它们是为了台账完备（六问第 2 问），不是制造新排名。

### 4.3 LoCoMo（长程对话记忆）

ZeroMemory 96.1%（自报）、ByteRover 92.2% 或 96.1%（同一厂商两个数字）、Zep 94.7%（自报；第三方同口径 75.1%）、Mem0 92.5%（自报，7.0K tok/题）、Dakera 88.2%（自报，无 LLM rerank）。来源：[Mem0 榜单综述](https://mem0.ai/blog/ai-memory-benchmarks-in-2026)。

### 4.4 BEAM（百万–千万 token）

Mem0：BEAM-1M 64.1%（6,719 tok/题）、BEAM-10M 48.6%（6,914 tok/题），均为托管平台自报，开源 SDK 不可复现。

### 4.5 STALE / MERIT / STATE-Bench / LongMemEval-V2

- STALE：最强前沿 Gemini-3.1-pro 55.2%；见 §3.2。
- MERIT：任务执行成功率 0.55–1.00（依条件）；见 §3.1。
- STATE-Bench：Microsoft 端到端任务基准，四轴 pass@1 / pass^5 / 延迟 / 成本；本轮未取到逐系统分数表，登记为"榜单存在、分数待一手核实"。
- LongMemEval-V2：AgentRunbook-R 48.5% / AgentRunbook-C 72.5%（编码 Agent + 沙箱，高延迟）；来源见 §2.1。

---

## 5. 双维图（准确率 × 成本，多图区分排行榜）

用户第 3 问要求同一张图展示 cortex 与竞品在准确率与成本两维的位置并区分产品类型。由于成本口径不同（token/题 vs 美元总额），分两图呈现：

- **图 1（LongMemEval-S，token/题）**：`cortex-docs/evidence/longmemeval/position-2026-11-25b.png`；副本 `/workspace/charts/cortex-position-2026-12-05-deepseek.png`。左轴 prompt tokens/question（log）对准确率并区分 self-hosted TS / open-source Python / closed cloud；右轴完整榜单。
- **图 2（DolphinBench，美元成本）**：`cortex-docs/evidence/longmemeval/dolphinbench-position-2026-12-06.png`；副本 `/workspace/charts/dolphinbench-position-2026-12-06.png`。横轴美元成本（log）、纵轴 600 任务通过率，区分 OSS / Cloud；只画官方提交的配置，past.dev 自报单独标注。

两图不合并：把 70.7%（DolphinBench 动作任务）与 93.05%（LongMemEval-S 问答）放到同一纵轴，等于宣称两个不同问题有一个共同的正确率刻度。

---

## 6. 已核查但未采信 / 来源不足

- **ProactiveMemBench**：多次检索未找到可核验的一手论文或官方榜单；不编造数字，登记为"来源不足、暂不引用"。若后续出现一手来源再补。
- **Mem0 托管 92.5%/94.4%**：GitHub README 明确说明来自含专有优化的商业托管平台，开源 SDK 不可直接复现——引用时必须带此限定。
- **Zep LoCoMo 94.7%**：自报；ByteRover 同口径第三方测为 75.1%，差 19.6 点，登记为 harness 效应而非系统差异。

---

## 7. 对六问的回写

1. **权威测评集完备？** 核心全集已覆盖（§2）；ProactiveMemBench 来源不足如实登记。
2. **竞品台账？** `competitor-ledger.json` 73 条 + DolphinBench/STALE/MERIT/STATE-Bench 独立登记（§4）；§236.115 联网核查新增 EverMemOS / MemoryBear / p-0.io / ByteRover(KU 子分) / DMF / Memobase（§4.2b），口径混杂分列、不改写 SOTA 差距；本轮未产生 cortex 新测评数字。
3. **双维图？** 两图（§5），本轮无新 runner 数字。
4. **穷尽竞品价值？** 否——STALE 的写侧裁决（CUPMEM）、MERIT 的 update-on-write 已登记为候选机制，仍需写预注册判据再决定是否实验。
5. **非 SOTA 最优路径？** 见进度追踪 §236.113。
6. **自我审查？** 所有数字带一手来源；不同口径分表不混排；自报/第三方/同台分别标注；未把厂商稿当独立复现；未编造 ProactiveMemBench 数字。

**本轮成本 ¥0**：纯联网核实 + 文档，零 runner、零 LLM/Embedding 调用。

---

## 8. 本体与语义内核的权威测度补充（2026-12-15，§236.222 融合）

本文 §2–§4 是**记忆问答 / 任务执行**主线台账；本体层有自己独立的分母与榜单，不与记忆榜单混排。
这里补记本体线的权威测度、当前读数与竞品位置，避免「榜单完备性」只覆盖记忆一侧：

| 台子 | 权威口径 | Cortex 当前读数 | 竞品/公开参照 | 成本口径 |
|---|---|---|---|---|
| W3C SHACL 1.0/1.2 Core | partial（`sh:conforms`）+ full（规范化报告行等价）；1.0 approved cases 98，1.2 Core 套件 173 cases | 1.0 快照 `f8f2489a46b1` **98/98** partial+full、blocked 0；1.2 快照 `6c5ff0401783`（§236.232）：**197/197 源文件全部转换**（rdflib + `pyoxigraph` 回退，unconvertible 0，digest `2fbfd54ed00ab943`），**173 cases、runnable 173、partial 173/173、full 173/173、blocked 0、failed 0**（§236.229 实现 8 个 1.2 语义差；§236.230 实现 `sh:condition`；§236.231 实现列表约束 `minListLength`/`maxListLength`/`memberShape`/`uniqueMembers`、`sh:uniqueValuesFor`、`sh:rootClass`、`sh:subsetOf`、`sh:targetWhere`、`sh:singleLine`、`sh:values`、`sh:someValue`、列表值 `sh:datatype`/`sh:nodeKind`、`sh:closed sh:ByTypes`；§236.232 修正此前漏掉 10 个 RDF 1.2 文件 10 例的分母缺陷，并实现 `sh:nodeKind sh:TripleTerm`、reifier 注解覆盖/停用、`sh:reifierShape`/`sh:reificationRequired`（组件 38）、方向标签 `sh:uniqueLang` 与 RDF 1.2 项模型） | Shifty 0.7.0-alpha.2 **98/98**（SPARQL 21 通过 + 1 预期失败）；RDF Studio **98/98**（Node 32 / Property 38 / Paths 13 / Targets 7 / Complex 2 / Misc 5 / Reports 1） | ¥0（离线快照，dispatch-only workflow） |
| OWL 2 RL Tables 4–9 | `implemented/78`、`falseHeadedImplemented/17` | **78/78**、**17/17**，每条 false 带见证；`materializeRlGuarded` 可拒绝截断闭包 | GROWL 自报 76/78；purrdf 明确 17 条 false 与 refutation 结构；Table 8 仅实现 3/5 | ¥0（本地纯函数） |
| LLMs4OL 2024–2026 | Term-Typing / Taxonomy / SGS；Task A Flagship 与 Task B Reuse 分段；Seen/Blind 分报 | **官方三族同口径已闭环（§236.229）：Task B 全量 1799 例 exact 0.8297 / fuzzy 0.8318 / semantic 0.8332 / TT 0.8663 / Taxonomy 0.8911 / ¥2.916804；Task A 全量 2018 例 exact 0.6355 / fuzzy 0.7396 / semantic 0.7372 / TT 0.3204 / Taxonomy 0.7051 / ¥4.109882（run `49582167810`，`complete=true`；semantic 由官方 `nomic-embed-text-v1.5` 向量离线重评 ¥0，run `49604378566`/`49604385047`）**；评估→产品学习门已接线（§236.230 模型关系提议 + 窗口复核入图）：model admitted 7558/8444（B）、18825/20833（A），`fabricated=0`，**edge F1 B 0.7199 / A 0.5770（cue 臂 0.0023 / 0.0024）**，proposal 边 4,889 / 12,178、heldEdges 1,171 / 3,520（九类拒绝理由）；Pro low-effort 20 例 Task B 0.8781 < Flash 0.8904、Task A 0.6345 > Flash 0.6284（¥0.660015 / ¥1.606626）；闭词表提示变体 Task B 100 例探测 graph 0.8515 vs 离线基线 0.8491（+0.24 点）、成本 +14%、TT 1.0000→0.9667，未达采纳门槛保留 opt-in（run `49690008466`，¥0.184712）；**§236.234 Task B 词表补全阶段（run `49718116605`，`complete=true`，566 calls，426,273+26,933 tok，¥1.068010）**：Task B exact **0.9212**（edge 0.9354 / neigh 0.9238 / tax 0.9043）、fuzzy **0.9252**（离线）、semantic **0.9285**（run `49719011040`，¥0；edge 0.9432 / neigh 0.9323 / tax 0.9100），Taxonomy F1 **0.9546**、TT 0.8663、Non-Tax 0；产品学习门同预测 admitted 7,592、grounded rate 0.7236、edge F1 **0.7873**、heldEdges 2,051、`fabricated=0`；**§236.235 Task B term-typing pass（run `49752284730`，`complete=true`，18 例需补型 / 6 calls / 61 forced，4,872+158 tok，¥0.011008；fuzzy 离线；semantic run `49752446592` ¥0）**：Task B exact **0.9240**（edge 0.9394 / neigh 0.9282 / tax 0.9043）、fuzzy **0.9280**、semantic **0.9313**、Term-Typing F1 **0.9946**（tp 464 / pred 466 / ref 467）、Taxonomy F1 0.9546、Non-Tax 0；产品学习门 admitted 7,558、grounded rate 0.7355、edge F1 **0.7908**、heldEdges 2,086、`fabricated=0`；**§236.236 Task A 闭词表 term-typing pass（run `49763930038`，`complete=true`，39 例需补型 / 25 calls / 113 forced，18,479+2,680 tok，¥0.058398；fuzzy 离线；semantic run `49764309003` ¥0）**：Task A exact **0.6610**（edge 0.6977 / neigh 0.6497 / tax 0.6355）、fuzzy **0.7484**、semantic **0.7459**、Term-Typing F1 **0.8239**（tp 964 / pred 1,169 / ref 1,171）、Taxonomy F1 0.7168、Non-Tax 0；产品学习门 admitted 17,136/19,012、grounded rate 0.8179（macro）、edge micro F1 **0.6373**、heldEdges 3,188、`fabricated=0`；**§236.237 强模型 Pro term-typing + 冠军同模型同台**：Pro Task B run `49774468959`（complete，4,872+11,876 tok，¥0.3645）exact **0.9240** / TT **1.0000**（467/467）/ Taxonomy 0.9546，Task A run `49778473602`（complete，3,036+8,989 tok，¥0.270027）exact **0.661168** / TT **0.8287**（tp 975 / pred 1,182 / ref 1,171），两任务 typing 阶段均反超 Flash（B 0.92395 / 0.9946；A 0.660958 / 0.8239）；冠军 pro-team 代码 pinned `7c43bf7c…` 在同模型 DeepSeek Flash 下跑同 100 例（run `49774500122`，202,367+6,327 tok，¥0.455350）：graph **0.9127** / TT **0.9825** / Taxonomy **0.9255**，cortex 同 100 例 graph **0.9202** / TT **1.0000** / Taxonomy **0.9586**（+0.75 / +1.75 / +3.31）；**§236.238 关系/端点/类型角色约束 + typing 覆盖补全**：`constrainPredictedOntology`（关系闭词表 = `is-a`/`instance-of` ∪ 初始本体已用关系；声明 type 主语的 `instance-of` 删除；仅 Task B 端点闭词表；`--predictions` 直评不改写）接线 8 处预测写入，提示词保持原文（改写变体已回滚）；typing pass 最多一次有界跟进（Task A calls 25→29）。Runner：Task A run `49794637254`（complete，22,288+2,892 tok，¥0.067712）exact **0.6659**（edge 0.7095 / neigh 0.6527 / tax 0.6355）、fuzzy **0.7539**、semantic **0.7514**（run `49795056149`，¥0）、Term-Typing F1 **0.8265**（967/1,169/1,171）、Taxonomy 0.7168、Non-Tax 0、账本 ¥4.177594；Task B run `49794649077`（complete，4,872+166 tok，¥0.011072）exact **0.9266**（edge 0.9429 / neigh 0.9316 / tax 0.9054）、fuzzy **0.9291**、semantic **0.9322**（run `49795067102`，¥0）、Term-Typing F1 **0.9936**（463/465/467）、Taxonomy 0.9562、账本 ¥3.995886；Pro 同约束离线对读 A 0.6661 / TT 0.8305、B 0.9267 / TT 0.9979（对 Flash +0.02/0.01 graph、+0.40/0.43 TT，completion token 约 7×–33×）；产品学习门 B admitted 7,478/9,508、grounded 0.7305、edge micro F1 **0.7944**、`fabricated=0`；A admitted 16,327/18,111、grounded 0.8049、edge micro F1 **0.6495**、`fabricated=0`；对 pro-team B exact +7.86 / semantic +6.30 / TT +7.36 / Taxonomy +10.22、A exact +12.68 / fuzzy +6.50 / semantic +0.98 / TT +33.09 / Taxonomy +12.42 | 2026 Reuse：Semantic SGS 0.8692 / Exact 0.8480 / TT 0.9200 / Taxonomy 0.8540 / Non-Tax 0；Flagship Semantic 0.7416 / Exact 0.5353 / Fuzzy 0.6889 / TT 0.4956 / Taxonomy 0.5926 / Non-Tax 0（Qwen2.5-14B-Instruct + MiniLM RAG；同数据集同三族（§236.235 term-typing pass 后）：Task B exact **高 7.60 点**（0.9240 vs 0.8480）、semantic **高 6.21 点**（0.9313 vs 0.8692）、Term-Typing F1 **高 7.46 点**（0.9946 vs 0.9200）、Taxonomy 高 10.06 点（0.9546 vs 0.8540）；Task A（§236.236 term-typing pass 后）：exact **高 12.57 点**（0.6610 vs 0.5353）、fuzzy **高 5.95 点**（0.7484 vs 0.6889）、semantic **高 0.43 点**（0.7459 vs 0.7416）、Term-Typing F1 **高 32.83 点**（0.8239 vs 0.4956）、Taxonomy 高 12.42 点（0.7168 vs 0.5926）） | ¥21.498435 累计（§236.238 本轮实际支出 ¥0.269242：错误 prior/提示词试验/恢复/重复/最终 A+B runs 全部列账，semantic 重评 ¥0；§236.237 ¥3.004762：Pro typing ¥2.549412 含失败/截断 run、竞品同台 ¥0.455350、BEIR ¥0；§236.236 ¥0.058398；§236.235 ¥0.021384；§236.234 ¥1.068010；§236.230 ¥0.184712；§236.229 ¥2.27 Pro；semantic/fuzzy 重评 ¥0；均高峰费率口径） |
| OAEI 2025 Conference / CE | 21 组参考对齐 micro P/R/F1 + consistency/conservativity 违规数 | **已出 `ra1` 仪器读数（§236.223，run `49482710456`，¥0）**：21/21 对、0 拒绝；`ra1-M1` P **0.8776** / R **0.4981** / F1 **0.6355**（F2 0.5452 / F0.5 0.7615；tp 129 / fp 18 / fn 130），`ra1-M3` F1 **0.5708**；consistency violations **0**、non-conservative 7 对 / leaked 13。官方表基于 `rar2-M3` 且该参考未公开分发→**不与官方表同表比较**；CE 未接 | Conference（`rar2-M3` 官方表）：ALIN 0.65、LogMap 0.64（P .76/R .56）、Matcha 0.63、Agent-OM 0.61（P .64/R .59）、MDMapper 0.58、edna 0.56、LogMapLt 0.56、LSMatch 0.55（P .83）、StringEquiv 0.53；CE：LogMap 0.646、Agent-OM 0.603（P .469/R .844） | ¥0（无模型调用，dispatch-only） |
| BEIR 词法地板 | nDCG@10，同数据集同锚点 | **§236.237（run `49775014114`，¥0）**：六集 `english` **0.4174（prod）/0.3961（anchored）**，锚点同六集 0.3963（anchored −0.0002），**6/6 落在 ±0.02 内**（SciFact −0.0030、NFCorpus −0.0008、FiQA −0.0008、ArguAna +0.0055、SciDocs +0.0007、TREC-COVID −0.0028；TREC-COVID 0.6052/0.5919，残差 −4.70 → −0.28，missed 0/50）；none 0.3848/0.3709 不变；连字符切分在 `analyseEnglish` 分析器边界（§236.237，run 后 `docs/MEASURE-LEXICAL-FLOOR.md` §14） | BM25 均值来源 0.426–0.434（本文沿用 0.429）；逐集 BM25：SciFact 0.665 / NFCorpus 0.325 / ArguAna 0.315 / FiQA 0.236；`bge-small-en-v1.5` SciFact 0.7130；Qwen3-Embedding-0.6B MTEB 公开值 SciFact 69.72 / NFCorpus 36.71 / ArguAna 70.97 / FiQA 46.61 / SCIDOCS 24.41（非同台实测） | ¥0（dispatch-only 已出分） |
| 规模台子 LUBM / WatDiv / SP²Bench / BSBM | LUBM 14 查询、UBA 生成器（LUBM1 82,415 triples、LUBM5 2,224,750 triples）；规模曲线 R²≥0.95 | **§236.233 runner run `49711780535` success（¥0）**：合成 LUBM-shaped 9,189→73,512 quads **R² index 0.9998 / query 0.9997**（14 查询），WatDiv-shaped 6,560→52,480 quads **R² index 1.0000 / query 0.9996**（5 查询类）；全图 / 查询相关分区切片 / 重组并集答案等价 yes；生成器显式标注 synthetic shaped，不与官方 UBA 输出混称 | 未做同台竞品对比 | ¥0（runner，无模型调用） |

**竞品位置（本体线）**：这一线的可比对象不是图数据库（Nebula/Neo4j）而是语义契约 / 纯判定实现者
（open-ontologies、foundry-ontology-open、auto-ontology、EvoOntology、ontobricks、helix-foundry、
ontogpt、clearai-dsh 等，详见 `ANALYSIS-ONTOLOGY-BENCHMARK-LANDSCAPE.md` §1/§5）；Cortex 的差异是
无存储、无模型、无时钟的纯值内核 + 可自检 39 导出契约 + 逐项带分母能力账本。**本体线已出 OAEI
`ra1` 仪器读数（§236.223）但参考与官方表 `rar2-M3` 不同、不构成同表分数**，所以 `08` 主线的
「榜单覆盖 1/3」结论不变；本轮新增的是可复跑的评测夹具、逻辑准则实测（违规 0 / 非保守 7 对）
与转换/打分门禁读数，不是与官方表可比的榜单分数。**2026-12-16 新增（§236.237）**：2026 冠军 pro-team
的开源代码（pinned `7c43bf7c4bad9d160552b23cdfedf17845cc6e94`）第一次经 Runner 在同模型 DeepSeek Flash
下同台：同 100 例 Task B 子集上冠军流水线 graph 0.9127 / TT 0.9825 / Taxonomy 0.9255（¥0.455350，
202,367+6,327 tok），cortex 同 100 例 graph 0.9202 / TT 1.0000 / Taxonomy 0.9586（+0.75 / +1.75 /
+3.31），全量账本摊分 ¥0.222/100 例；冠军任务 A 与全量 1799 例尚未同台。**2026-12-16 新增（§236.238）**：官方图相似度全称匹配下，关系词表
泄露与类型角色错误可直接计数（Task A typing 预测含 630 `part-of` / 29 `disjoint-with` / 17 `equivalent-class`；
Task A 自由生成 1,662/1,990 条 `instance-of` 主语为声明 type），`constrainPredictedOntology` 把关系闭词表、
类型角色与 Task B 端点闭词表做成纯值约束；约束后 Task A exact 0.6659 / TT 0.8265、Task B exact 0.9266 /
TT 0.9936，仍全维领先 pro-team（A exact +12.68 / semantic +0.98；B exact +7.86 / semantic +6.30）；Pro
同约束离线读数 A 0.6661 / TT 0.8305、B 0.9267 / TT 0.9979，领先幅度仅 0.01–0.02 graph、0.40–0.43 TT
而 completion token 高 7×–33×。OAEI 2025 数据页联网复核再次确认仅公开 `ra1` 下载与各系统 `rar2-M3`
结果表，官方 `rar2-M3` 参考对齐仍未分发（第三方 `EbookDevelopers/open-ontologies` 仓库自述非官方参考，
不采用）。

**六问回写（本体线局部，§236.238 更新）**：① 权威测评集完整（SHACL 1.0/1.2、OWL 2 RL、LLMs4OL
Task A/B 三族与三任务行、OAEI `ra1`、BEIR 六集两分析两常数全部在锚点 ±0.02 内、LUBM/WatDiv 规模曲线）；
LLMs4OL Task A 约束后读数 exact 0.6659 / fuzzy 0.7539 / semantic 0.7514 / TT 0.8265 / Taxonomy 0.7168，
Task B 维持 exact 0.9266 / fuzzy 0.9291 / semantic 0.9322 / TT 0.9936 / Taxonomy 0.9562；BEIR anchored
0.3961 vs 锚点 0.3963，production English 0.4174，TREC-COVID 残差 −0.28；仍缺 OAEI 官方 `rar2-M3` 参考
（联网确认未分发）与冠军 Task A/全量 1799 例同台；② 冠军 pro-team（Task B exact 0.8480 / semantic 0.8692
/ TT 0.9200 / Taxonomy 0.8540；Task A semantic 0.7416 / exact 0.5353 / fuzzy 0.6889 / TT 0.4956 /
Taxonomy 0.5926；Qwen2.5-14B-Instruct + MiniLM top-2 示例 RAG，Python/HF，成本未披露）；§236.237 同模型
同 100 例实测：DeepSeek Flash 驱动冠军代码 graph 0.9127 / TT 0.9825 / Taxonomy 0.9255 / 202,367+6,327
tok / ¥0.455350，cortex 同 100 例 0.9202 / 1.0000 / 0.9586；DeepSeek Flash 2/8、Pro 9/27 元每百万 token；
③ `docs/figures/fig-llms4ol-accuracy-vs-cost.png` 已更新为约束后 Task A/B 读数（A 0.6659/0.7539/0.7514、
B 0.9266/0.9291/0.9322），`docs/figures/fig-beir-ndcg10.png` 维持 0.6827/0.6759，其余既有图链接不变；
④ 可借鉴价值未穷尽：LogMapLLM 选择性 oracle、purrdf refutation、冠军 few-shot 检索、非分类关系抽取
（双方 0）、冠军 Task A；⑤ LLMs4OL Task A/B 全部公开行已超过 pro-team（A：exact +12.68 / fuzzy +6.50 /
semantic +0.98 / TT +33.09 / Taxonomy +12.42；B：exact +7.86 / semantic +6.30 / TT +7.36 / Taxonomy
+10.22），Pro 同约束仍领先但幅度仅 0.01–0.02 graph、completion token 7×–33×；仍未全维度 SOTA：全量生成
阶段 Pro 尚未反超、OAEI 官方参考缺失、非分类关系抽取双方 0、BEIR 距 dense 系统（`bge-small` SciFact
0.713）有差距，剩余路径见 `03` 30–52 h / ≤¥7；⑥ 机制侧：约束是 `cortex-eval` 纯值函数并只作用于模型
输出（`--predictions` 直评面原样），同一预测经产品 `createLearningGate` 验收（B edge micro F1 0.7944 /
A 0.6495、`fabricated=0`），评估→产品学习门共用 span 复核入口，无评估/产品割裂。

**§236.239 补充（本体层编译闸门：F 侧与冻结层，不改变榜单覆盖结论）**：`AgentiX-E/cortex#4` 的 G-01…G-08
已落地——`ontology/kernel/` 六个纯值模块（`operators.ts`、`functions.ts`、`snapshot.ts`、`kernel.ts`、
`sigma.ts`、`evaluator.ts`）与 65 例测试，能力清单 **121/121 shipped**，保证导出 **69 条**（30 核心 + 9 主机
链接端口 + 28 编译闸门与冻结层 + 2 对齐端口），构建闭包 55 模块 / 161 说明符，入口闭包 881,224 B（预算
904 KiB），`./ontology` bundle 77,285 B gzip；`compileOntology.fingerprint` 不变。新增测量维度「编译闸门」以
本地协议对齐口径（固定分母、逐题轨迹、配对簇 bootstrap / 精确符号翻转 / Holm / dz / pass^k）记录于
`ANALYSIS-ONTOLOGY-BENCHMARK-LANDSCAPE.md` §8.11，并由仓库内可失败断言钉住。按口径纪律，**协议对齐 ≠ 数据集
摄入 ≠ 榜上有分**：本地的协议对齐不进入 SHACL / OWL 2 RL / LLMs4OL / OAEI / BEIR / LUBM 任何权威表，
§8 前述榜单覆盖结论（SHACL 1.0 98/98、1.2 173/173、OWL 2 RL 78/78·17/17、OAEI `ra1` 仪器读数、
LLMs4OL Task A/B 全量读数、BEIR 六集 6/6 在 ±0.02、LUBM/WatDiv R²≥0.95）保持不变；新增的是可验收的
F 侧与冻结层契约（`CONSUMER-CONTRACT-ontology-kernel.md`）与不依赖任何消费方 schema 的通用一致性套件
（中性示例 `urn:example:Order` / `urn:example:Customer` + 仓库内测试），不是新的公开榜名次。本轮 Runner LLM
支出 **¥0**；剩余路径不变（LLMs4OL 全量生成 Pro 对读、OAEI `rar2-M3`、
非分类关系抽取与冠军同台、竞品机制、BEIR dense：30–52 h / ≤¥7）。

**§236.240 补充（OAEI Conference 词法基线与选择性 oracle 通道，不改变榜单覆盖结论）**：`proposeAlignments`
新增第三层 token-normal 标签键（camelCase/数字/分隔符切词、小写、保序，双侧均无歧义才提议），本地复现
`ra1-M1` 读数由 tp/fp/fn 129/18/130 提升至 **139/19/120**：micro P 0.8797 / R 0.5367 / **F1 0.6667** /
F2 0.5821 / F0.5 0.7800，consistency violations 0、non-conservative 7、leaked 13、added 2285；`ra1-M3` F1
0.6004（tp 139 / fp 19 / fn 166）。新增 `extendAlignmentZone`（调用方准入：声明端点、一源一目标、`caller-supplied`
cue；能力 `O-119`，清单 **119/119 shipped**、保证导出 **68**）与 `cortex-eval/src/ontology-oaei-oracle.ts`
（未匹配类 inventory/提示词/JSON 解析回声明 ID）+ `tools/oaei-conference.mjs --oracle deepseek` 预算守卫通道
（LogMapLLM 选择性 oracle 方向）。首次 Runner 派发 run `49827618448`（21 calls、30,810+6,764 tok、**¥0.115732**）读 P 0.3248 / R 0.9266 / F1 0.4810（tp 240 / fp 499 / fn 19），consistency 0、non-conservative 21、leaked 4,530，高召回低精度、F1 低于词法基线，**保持 opt-in（默认 none）**并转入验证/过滤。2026 榜单核对：`oaei.ontologymatching.org/2026/results/`
已上线（preliminary），Conference 结果页仍 404，官方表参考仍为未分发的 `rar2-M3`，`ra1` 读数属仪器读数，
禁止同表排序；`08` 的「榜单覆盖 1/3」与权威台子结论不变，SOTA 参照仍为 ALIN 0.65 / LogMap 0.64（OAEI
Conference `rar2-M3` 表）、pro-team（LLMs4OL）、`bge-small-en-v1.5`（BEIR dense）。本轮 Runner LLM 支出 **¥0.115732**，
累计 **¥21.614167**。


**§236.241 补充（`checkDl` 数据属性 range 修复，不改变榜单覆盖结论）**：`AgentiX-E/cortex#5` /
`AgentiX-E/cortex-docs#4`：`projection.ts` 新增共享 `XSD_RANGES`，`checkDl` 按 `kind` 分支校验端点
（`object`→已声明类 `unknown-class`；`datatype`→`XSD_RANGES`，否则 **`unknown-datatype`**；非法 kind→
`bad-property`），一份 3 类 / 13 属性（10 datatype + 3 object）的合法 `OntologyDocument`（中性示例见 `CONSUMER-CONTRACT-ontology-kernel.md`）从 `unknown-class` 修复为 `{ok:true}` 并可冻结；
新增 3 例测试、`kernel.ts` 四维 100%；能力 119/119、导出 68、bundle 75,943 B gzip 不变；本轮 Runner 支出
¥0，累计 ¥21.614167；榜单覆盖与 SOTA 结论不变。

**§236.242 补充（OAEI 选择性 oracle 严格验证阶段，不改变榜单覆盖结论）**：按 LogMapLLM（EACL 2026）
诊断式验证实现 oracle 提案后的逐项严格 yes/no 验证（标签 + 直接父类上下文，仅显式 true 准入）：
`ra1-M1` 验证臂 run `49844450921`（88 calls = 21 提案 + 67 验证、kept 34 / dropped 533、51,978 prompt +
10,074 completion tokens、**¥0.184548**）读 P **0.8698** / R **0.6448** / F1 **0.7406** / F2 0.6799 /
F0.5 0.8130（tp 167 / fp 25 / fn 92），consistency 0、non-conservative 7、leaked 62、added 2,619；较词法
基线 0.6667 +0.0739，较裸 oracle 0.4810 +0.2596；工作流 `verify` 默认 true（oracle 臂）。同时修复 CLI
kebab 参数解析缺陷（`--budget-cny`/`--reasoning-effort` 此前未写入 camel 键）并新增 5 例回归测试；
export census 907 孤儿 / 23 组；bundle 76,145 B gzip（+1,041，1.39% 带内）。官方 `rar2-M3` 表 SOTA 仍为
ALIN 0.65 / LogMap 0.64（未分发、不同参考，禁止同表排序）；M2 属性对齐仍 0 召回（46 条参考）；本轮 Runner
支出 ¥0.184548，累计 ¥21.798715；榜单覆盖与 SOTA 结论不变。

**§236.243 补充（OAEI 属性对齐 M2 落地，不改变榜单覆盖结论）**：转换器 `tools/oaei-prepare.py` 提取
完整属性（kind/domain/range/label；缺 domain/range 的属性仅留在参考字母表，46 条参考中 5 条不可预测，
可预测上限 41/46）；`cortex-core/src/ontology/learning/alignment.ts` 新增 `proposePropertyAlignments`
（与类同一词法三层，按类对齐区做 kind/domain/range 佐证，跨本体 `zone-mismatch`），`extendAlignmentZone`
增 `kind-mismatch` 并支持属性对（`owl:equivalentProperty`/`rdfs:subPropertyOf`）；评分器按 variant 过滤
zone；`ontology-oaei-oracle.ts` 增属性 inventory/提案/严格验证/解析。Runner `ra1-M2` 验证臂 run
`49927934074`（35 calls、29,639+634 tokens、**¥0.064350**）读 P **0.8571** / R **0.3913** / F1 **0.5373** /
F2 0.4390 / F0.5 0.6923（tp 18 / fp 3 / fn 28，predicted 21 / reference 46），consistency 0、
non-conservative 0、leaked 0（召回由 0 起步）。召回优先提示变体 run `49928807089`（¥0.158600）tp 仍 18、
F1 0.5455、成本 2.46×，实证回退严格提示。产品侧能力 **120/120**（`O-120`）、保证导出 **69**、bundle
76,819 B gzip、export census 914 孤儿 / 23 组。官方 `rar2-M3` 表 SOTA 仍为 ALIN 0.65 / LogMap 0.64（未分发，
禁止同表排序）；本轮 Runner 支出 **¥0.222950**，累计 **¥22.021665**；榜单覆盖与 SOTA 结论不变。

**§236.244 补充（OAEI 同参考竞品读数 + M3 类+属性验证臂，不改变榜单覆盖结论）**：官方 2025 Conference
结果页公开 `conference-track-2025.zip`（7 系统 × 21 对提交文件）；新增 `scoreSubmission` /
`scoreSubmittedAlignment` / `selectSubmittedPairs`（cortex-eval 定向 100%）、`tools/oaei-prepare.py
--submissions`（大小写折叠精确优先、歧义拒绝、丢弃未声明 `#root`）、dispatch-only 竞品工具与工作流
（0 CNY）。同参考 `ra1` 读数（run `49939483604`）：cortex M3 验证臂 run `49939506091`（124 calls、
82,262+10,792 tokens、**¥0.250860**）读 P **0.8713** / R **0.5770** / F1 **0.6943** / F2 0.6188 /
F0.5 0.7907（tp 176 / fp 26 / fn 129，predicted 202 / reference 305），consistency 0、conservative 20/21；
7 系统 ra1 读数 M1 最高 Matcha 0.7438、M2 最高 ALIN 0.5000、M3 最高 ALIN 0.6794——cortex 在 M3 F1
(+0.0149) 与 M2 F1 (+0.0373) 领先，M1 落后 Matcha 0.0032。官方 `rar2-M3` 参考仍未分发（SOTA ALIN
0.65 / LogMap 0.64），上表为 `ra1` 仪器读数、禁止与官方表同表排序；本轮 Runner 支出 **¥0.250860**，
累计 **¥22.272525**；榜单覆盖与 SOTA 结论不变。
**§236.245 补充（OAEI 概念验证 profile + M3 属性上下文，三变体同参考第一）**：`OaeiVerifyProfile`
（`strict`/`concept`）与 `--verify-profile` 落地；根因定位为 strict 验证器丢弃约 88% 真提案（M1 提案
recall 0.9266 → 验证后 0.6448）与 M3 属性上下文被未验证类提案污染（M3 属性真对 9 对 vs 独立 M2 的 18 对）。
concept 臂实测（`deepseek-chat`、`verify=true`、`verify-batch=10`）：M1 run `49950390139`（93 calls、
56,327+11,012 tokens、**¥0.200750**）P **0.7912** / R **0.7606** / F1 **0.7756**（tp 197 / fp 52 / fn 62）；
M2 run `49951233826`（36 calls、30,246+645 tokens、**¥0.065652**）P **0.8148** / R **0.4783** / F1 **0.6027**
（tp 22 / fp 5 / fn 24）；M3 run `49950387188`（131 calls、86,877+11,884 tokens、**¥0.268826**）P **0.8022** /
R **0.7049** / F1 **0.7504**（tp 215 / fp 53 / fn 90）；consistency 违规 0、budgetStopped 0。同参考 `ra1`
下三变体 F1 均第一：M1 +0.0318 over Matcha、M2 +0.1027 over ALIN、M3 +0.0710 over ALIN；M1 R 0.7606 与
M3 R 0.7049 均超过 ALIN 成为同参考最高召回。官方 `rar2-M3` 参考仍未分发（2026-12-17 复核），官方表
SOTA 仍为 ALIN 0.65，`ra1` 读数不与官方表同表排序。本轮 Runner 支出 **¥0.535228**，累计 **¥22.807753**；
榜单覆盖（1/3 台子）与整体 SOTA 结论不变。

OAEI 同参考排名图：`docs/figures/fig-oaei-ra1-f1.png`（`docs/figures/plot-oaei.py` + `oaei.json`；
三变体 F1 排序，cortex 臂 calls/tokens/CNY 印在面板上；竞品未披露成本，不造伪成本轴）。
**§236.246 补充（OAEI 验证器三假设实测落败）**：`ra1-M1` 同参考三次 dispatch：`concept-context` run
`49956166639` F1 0.7340 / ¥0.263304、`concept-correspondence` run `49957320702` P 0.5067 / R 0.8803 /
F1 0.6432 / ¥0.208734（均已回退），`verify-batch 20` run `49958032830` F1 0.7589 / ¥0.188202（未采纳）。
概念臂（`49950390139` M1 0.7756、`49951233826` M2 0.6027、`49950387188` M3 0.7504）仍为记录最佳，同参考
7 系统排序第一不变；strict / concept / correspondence 三点位于同一精度-召回曲线，concept 为 F1 峰值。
2026-12-17 复核 OAEI 2025 结果页仍只提供 `conference-track-2025.zip` 与 `ra1`，官方 `rar2-M3` 参考未分发。
本轮 Runner 支出 ¥0.660240，累计 ¥23.467993；榜单覆盖与整体 SOTA 结论不变。

**§236.247 补充（冠军 Task A 同台 + 强模型生成阶段对读 + 非分类关系普查 + OAEI 官方 ra1 表锚点）**：
竞品驱动新增 `--task a|b`，镜像 2026 冠军 `main.py` 实际分发的 Task A 旗舰 v2 管线（5 条 MiniLM
few-shot 示例、其强化系统提示、`MAX_NEW_TOKENS=900`、其解析器与保序去重；其自身 run 明确不合并 regex
抽取器）；工作流新增 `task` 输入、按任务取 train/test、拉取 `task_a_flagship_v2.py` 并以 `--task` 打分；
新增 Task A 驱动单测（`test_llms4ol_competitor_cli.py` 4 例全过）。同模型同 100 例子集（run `49964437098`，
`complete=true`，100/100，242,320 + 15,409 tokens、**¥0.607912**）：pro-team Task A exact graph
**0.6319**（edge .6758 / neigh .6130 / tax .6069）、TT **0.4776**、Taxonomy **0.6758**；cortex 同 100 例
exact graph **0.6854**（edge .7249 / neigh .6806 / tax .6506）、TT **0.9693**、Taxonomy **0.6820**
（+5.35 / +49.17 / +0.62 点）；冠军成本 ¥0.608/100 例 vs cortex 全量账本折算 ¥0.207/100 例（¥4.177594/2,018，
约 2.9×）。强模型全量生成阶段（非仅 typing）成对读数：Task B id 序子集，`deepseek-v4-pro`、thinking
enabled、`reasoning_effort=low`（run `49965151950`，预算 ¥1.8）尝试 35/50 例后预算止步（`complete=false`，
`budgetStopped=15`，20,626 + 50,585 tokens、**¥1.551429**）：exact graph **0.8762**（edge .9000 / neigh .8786 /
tax .8500）、TT 1.0000、Taxonomy 0.9027；Flash 同 35 例 graph **0.9531**（edge .9690 / neigh .9615 / tax .9289）、
TT 1.0000、Taxonomy 0.9600——强模型生成阶段低 7.69 点且每例成本约 27×，与既有 20 例读数一致，记录最佳组合
继续用 Flash 做生成、Pro 仅在 typing pass 经证实。非分类关系根因普查（`evidence/llms4ol-nontax-census.json`）：
Task A 18,090 条金标中 16 条非分类（14 条 `is-defined-by` 自环跨 7 例、2 条 `disjoint-with`），Task B 7,261 条中
2 条 `disjoint-with`，均未在段落文本中言明；`disjoint-with` 对称闭包离线重评（Task B）新增 5 条边、1 真 4 假，
exact graph 0.92662→0.92654，按实证拒绝。OAEI 2025 `eval.html` 2026-12-17 复核公布同一 `ra1` 参考的官方
三变体表（`ra1-M1` 最高 0.74 Matcha、`ra1-M2` 最高 0.50 ALIN、`ra1-M3` 最高 0.68 Matcha/ALIN/LogMap），
cortex concept 臂 0.7756 / 0.6027 / 0.7504 三变体均高于官方表最高（本仓库重打分器对 7 系统与官方表差 ≤0.02；
官方主表 `rar2-M3` 参考仍未分发，SOTA ALIN 0.65 / LogMap 0.64）。本轮 Runner 支出 **¥2.159341**，累计
**¥25.627334**；榜单覆盖（1/3）与整体 SOTA 结论不变。

**§236.248 补充（refutation 通道 `O-121` + BEIR 向量臂 + 冠军 few-shot 检索受控实验）**：`cortex-core/src/ontology/refutation.ts`
新增 `negationOf`/`refuteNegativeFacts`（`O-121`，能力 **121/121 shipped**）：同一 78 规则 chase 上先确认前提一致（不一致全部
`undecided/inconsistent-premise`、永不出 `entailed`），再逐事实追加断言否定重跑，clash 为 `entailed` 带见证、无 clash 为
`not-established/consistent-extension`、预算 64 耗尽为 `undecided/budget`、非法事实不耗预算；78/78、17/17 与闭包指纹不变，
17 例定向测试四维 100/100/100/100，`./ontology` 77,285 B gzip（+466 / +0.61%，基线刷新），export census 935 孤儿 / 23 组。
BEIR 向量臂新建 `beir-dense.ts` + `bench/beir-dense.ts` + dispatch-only `beir-dense.yml`（18 例四维 100%），run `49972963637`
（`scifact,nfcorpus`、`budget_cny=2`、provenance `embedding-3/1024`）：SciFact nDCG@10 **0.638451**（300 query / 5,183 docs、
62 missed）、NFCorpus **0.345025**（323 / 3,633 / 82 missed）、两集均值 **0.491738**，预估 ¥1.717515；对同集 BM25 锚点
（0.6789 / 0.3218）分别为 −4.04 / +2.32 点，距 `bge-small-en-v1.5` SciFact 0.7130 差 7.45 点——词法地板 6/6 在 ±0.02 内
维持，向量臂记录为非 SOTA 边界。冠军 Task B few-shot 检索（`selectRetrievedExamples` + 提示 examples 块 + CLI
`--examples-from/--examples-k`，训练集 2,774 例 sha256 `6eb4213e…`）同 id 序 300 例受控实验 run `49974979395`
（`deepseek-chat` baseline exact，`complete=true`）：few-shot k=2 graph **0.845942**（edge .866249 / neigh .846653 /
tax .824924）、TT F1 0.8993、Taxonomy F1 0.9032、predicted 1,043、parsedEmpty 22，对比基线 **0.933708** / 1.0000 / 0.9501、
1,182、0：graph **−8.78 点**、TT −10.07、Taxonomy −4.69，54 例回归 / 14 例改善 / 232 持平；成本 ¥1.137282 +
嵌入估算 ¥0.664163。按实证**拒绝采纳**（workflow 默认 `few_shot: off`，无产品能力新增）。OAEI 2025 数据页 2026-12-17
复核仍只提供 `ra1`（"ra2 is not available"），官方 `rar2-M3` 未分发。本轮预估支出 ¥3.518960、累计 ¥29.146294；榜单
覆盖 1/3、整体 SOTA 结论不变。

**§236.249 补充（BEIR 自托管 `bge-small-en-v1.5` 同台臂 + Task A Pro typing 端到端 + OAEI 复核）**：
`beir-dense.ts` 新增 `pricing` 选项（缺省 `EMBEDDING3_PRICING`；非负有限校验）、bench 新增
`--price-per-million`、workflow 新增 `embedding_backend=zhipu|local-bge-small`（Runner 本地
`sentence-transformers` `BAAI/bge-small-en-v1.5`，384 维、归一化、512 token 窗，OpenAI 兼容
`/v1/embeddings`；`--price-per-million 0 --interval-ms 0`）；`beir-dense.test.ts` 20 例四维 100%。Run
`49982498177` success（¥0，provenance `openai-compatible / BAAI/bge-small-en-v1.5 / 384`，pricing 0 费率，
spending 0）：SciFact nDCG@10 **0.720004**（300 / 5,183 / 43 missed）、NFCorpus **0.337520**（323 / 3,633 / 97
missed）、均值 **0.528762**。对 embedding-3 臂（0.638451 / 0.345025 / 0.491738）：SciFact **+8.16 点**、
NFCorpus −0.75 点、均值 **+3.70 点**；对 BM25 锚点（0.6789 / 0.3218）：**+4.11 / +1.57 点**；对公开
`bge-small-en-v1.5` SciFact 行 0.7130：**+0.70 点**——确认上一轮 7.45 点差距源于 embedding 权重而非臂。
`fig-beir-ndcg10.png`（`beir.json` + `plot-beir.py`）新增两行后重绘。LLMs4OL Task A「Flash 生成 + Pro typing」
run `49982387850` success（`deepseek-v4-pro` thinking enabled effort low，prior `49794637254`，`pass_mode=type-terms`，
2,018/2,018 complete）：exact graph **0.666087** / TT F1 **0.830494**（tp 975 / 1,177 / 1,171）/ Taxonomy 0.7168；
5 残余例 / 6 calls；5,809 prompt + 19,133 completion = **¥0.568872**。对 Flash typing 基线（0.665908 /
0.826496，¥0.067712）：graph +0.02 点、TT **+0.40 点**，1 例改善 / 0 回归 / 2,017 持平，8.4×成本；与离线
Pro 对读 0.6661 / 0.8305 逐位一致；维持 Pro typing 为 opt-in（`prior_run_id`+`pass_mode=type-terms`+Pro
`model`），默认 Flash 全流程。OAEI 数据页 2026-12-17 复核仍只提供 `ra1`（"ra2 is not available"），
`rar2-M3` 未分发，主表锚点 ALIN 0.65 / LogMap 0.64 不变。本轮支出 ¥0.568872，累计 **¥29.715166**；榜单覆盖
1/3、整体 SOTA 结论不变。


**§236.250 补充（BEIR 混合检索六集读数 + 自托管 dense 补齐六集 + OAEI 复核）**：新增 `beir-hybrid.ts` +
`bench/beir-hybrid.ts` + dispatch-only `beir-hybrid.yml`（默认 `local-bge-small`，`fastembed` INT8 ONNX
`BAAI/bge-small-en-v1.5` 384 维归一化、0 CNY；融合直接调用 `cortex-core` `reciprocalRankFusion` 与
`DEFAULT_RRF_K=60`，与 `cortex-memory` `SearchIndex` 同源；`analyzer=english`、BM25 1.2/0.75、候选 100、
可注入参数）。`beir-hybrid.test.ts` 20 例四维 100%；export census 939 孤儿 / 23 组；能力 121/121、导出 69、
bundle 77,285 B 不变。运行 `49996977031`（SciFact/NFCorpus/ArguAna）、`49996981764`（FiQA/SciDocs）、
`49996987353`（TREC-COVID）全部 success（¥0，provenance `openai-compatible / BAAI/bge-small-en-v1.5 (INT8 ONNX
via fastembed) / 384`，pricing 0，spending 0）。六集（lexical / dense / hybrid / anchor）：SciFact 0.682733 /
0.720106 / **0.738229** / 0.6789；NFCorpus 0.322801 / 0.338546 / **0.363440** / 0.3218；FiQA 0.251246 /
**0.384791** / 0.362795 / 0.2361；ArguAna 0.486543 / **0.597272** / 0.588180 / 0.3970；SciDocs 0.155857 /
**0.196944** / 0.195123 / 0.1490；TREC-COVID 0.605212 / 0.663605 / **0.768231** / 0.5947；均值 0.417399 /
0.483544 / **0.502667** / 0.39625。hybrid 6/6 超 lexical、3/6 同时超两臂（SciFact +1.81、NFCorpus +2.49、
TREC-COVID +10.46）、3/6 低于 dense（FiQA −2.20、ArguAna −0.91、SciDocs −0.18）；dense 六集 0.483544 对锚点
全正、SciFact 对公开 `bge-small-en-v1.5` 0.7130 +0.71 点（INT8 vs float 对读 +0.01/+0.10 点）。等权 RRF 混合
均值赢两臂、单集边界被逐集量化，产品 `SearchIndex.channels` 可选单通道/默认混合。`fig-beir-ndcg10.png`
（`beir.json` 11 行 + `plot-beir.py` + README）加入 hybrid 行重绘。OAEI 2026-12-17 复核 `ra2 is not available`、
`rar2-M3` 未分发。本轮支出 ¥0，累计 ¥29.715166；榜单覆盖 1/3、整体 SOTA 结论不变。

**§236.251 补充（本体内核消费者中立性重构 + 一致性套件 + 中立性闸门）**：本轮不新增台子读数，关闭
`cortex#6` 与 `cortex-docs#5`。cortex 新增 `tools/ontology-conformance.mjs`（kit id
`cortex-ontology-conformance/1`，导出 `KIT_ID`/`runConformance`，CLI `--input`，默认中性夹具
`urn:example:orders` / `urn:example:Order` / `urn:example:Customer`）跑通 `checkDl` → `compileOntology` →
`buildGraphSnapshot` → 函数组合/试跑/注册 → 目录冻结/核对 → `compileKernel` → `verifyKernelDigest` →
`executeKernel` 全链，报告含 `inputDigest`/`fingerprint`/`dl`/`functions`/`snapshot`/`catalog`/`kernelId`/
`generation`/`digestVerified`/`execution`，两次运行逐字节一致（`665c0cad…` / `4959d862…` /
`rows=[{id:'Order/o-1',orderNumber:'A-1'}]` / `ticks:3`）；新增 `tools/ontology-neutrality.mjs` 接入
`pnpm check`（3,723 文件 0 命中，含构建产物 `dist`）；`docs/ONTOLOGY-KERNEL.md` 改为中性编译闸门价值
不变量并同步 55 模块 / 161 说明符 / 881,224 B / 904 KiB / 58,571 B / 77,285 B 与 121 行能力。cortex-docs
发布唯一权威 `docs/CONSUMER-CONTRACT-ontology-kernel.md`（461 行）并撤回旧单消费方契约，索引页改指针，
清理 5 个文档，新增 docs 中立性闸门（52 文件 0 命中）+ 回归测试 + CI 步骤。测试新增 9 例（套件 5、闸门 4），
`pnpm check` EXIT=0：vitest 9,763 passed、`test:tools` 4,418 passed；69 导出 / 121 能力 / bundle 77,285 B
不变；本轮支出 ¥0，累计 ¥29.715166；榜单覆盖 1/3、整体 SOTA 结论不变，剩余路径 14–24 h / ¥0。

**§236.252 补充（BEIR 加权融合预注册设计六集读数）**：新增 `beir-fusion.ts`（预注册 6 设计：`rrf-1:1`、
`1:1.5`、`1:2`、`1:3` 与单通道锚点 `1:0`/`0:1`）与 `beir-hybrid` `fusionDesigns` 逐查询报告；产品侧
`reciprocalRankFusion`/`fuseWithScores` 支持权重（零权重整列跳过）且 `SearchIndex.channelWeights` 同源透传，
`SearchIndex` 不再保留第二份 RRF。三片运行 `50063093171`/`50063100875`/`50063111744` 全部 success（本地
bge-small INT8，¥0）。锚点逐位复现单通道臂；六集宏均值：`1:1` 0.502667、`1:1.5` **0.507202**、`1:2`
0.506675、`1:3` 0.507126、`1:0` 0.417399、`0:1` 0.483544；配对 bootstrap（3,727 对，5,000 次，seed
20261217）：`1:1.5` +0.0076 CI[+0.0049,+0.0104]（650/2644/433）、`1:2` +0.0110 CI[+0.0077,+0.0144]、
`1:3` +0.0149 CI[+0.0106,+0.0190]、`1:0` −0.0784、`0:1` +0.0027 CI[−0.0040,+0.0095]。逐数据集：
ArguAna 0.588180/0.601647/0.608289/0.613470、FiQA 0.362795/0.377518/0.382683/0.390837、NFCorpus
0.363440/0.355478/0.355466/0.354286、SciDocs 0.195123/0.197843/0.198267/0.200757、SciFact
0.738229/0.736431/0.737917/0.738786、TREC-COVID 0.768231/0.774293/0.757425/0.744623。`1:1.5` 4/6 集改善、
2/6 小幅回退，作为可选起点写入 `USER-MANUAL`，默认等权保持；SciFact 加权无实质增益，`fig-beir-ndcg10.png`
11 行不变。OAEI 2026-12-17 复核 `ra2 is not available`、`rar2-M3` 未分发。本轮 ¥0，累计 ¥29.715166；
榜单覆盖 1/3、整体 SOTA 结论不变。

**§236.253 补充（BEIR 自托管重排否决 + bge-base 768 维五集读数）**：新增交叉编码器重排评估臂（`beir-hybrid` `rerank`、`rerank-refused` 拒绝码、
`--rerank`/`--rerank-pool`、工作流 `local-ms-marco-minilm`/`local-bge-reranker-base` 与 `local-bge-base`）。MiniLM-L-6 六集 top-30 重排宏均值
0.502662→0.470956（池化 −0.0627 CI[−0.0707,−0.0544]，W/T/L 794/1516/1417；ArguAna −14.76、SciFact −3.96、SciDocs −2.15、NFCorpus −0.33、
FiQA +1.21、TREC-COVID +0.97，该集 pool 100 时 −0.93）；bge-reranker-base SciFact 0.7382→0.7238、NFCorpus 0.3634→0.3338。两重排器被否，产品默认不启用。
bge-base 768 维五集：hybrid 0.449554→0.460157（+0.0121 CI[+0.0077,+0.0163]，W/T/L 886/2118/673），逐集 ArguAna +1.79、FiQA +1.07、NFCorpus +0.82、
SciDocs +0.68、SciFact +0.95；base dense 0.470139、1:1.5 0.468404、1:2 0.471724、1:3 0.476776（1:3 对 1:1 池化 +0.0229 CI[+0.0186,+0.0272]，
五集皆正）。TREC-COVID 768 维在 350 分钟 CPU 上限内未完成（run `50220059226`），宏均值标注 over 5。SciFact 图上新增 cortex dense bge-base 0.7364 与
hybrid bge-base 0.7477 两行（13 行，asOf 2026-12-18），全板最高读数 0.7477（1:3 0.7520），全部本地自托管 0 CNY。OAEI 2026-12-18 复核仍未单独分发
`rar2-M3`。本轮 ¥0，累计 ¥29.715166；榜单覆盖 1/3、整体 SOTA 结论不变（OAEI conference `rar2-M3` SOTA ALIN F1 0.65）。

**§236.259 补充（BEIR 交叉编码器重排六集闭合）**：ArguAna 按查询分片 6 片补齐（`50412448671`/`50412459086`，各 1,406 查询、42,180 对），六集宏均值 hybrid 0.502667；`jina-reranker-v2` 0.521628（+1.90 点，池化 −0.0046 CI[−0.0121,+0.0028]）、`bge-reranker-v2-m3-int8` 0.508365（+0.57 点，池化 −0.0144 CI[−0.0235,−0.0053]）；ArguAna 上 1:3 融合 0.6135 高于两重排（0.5247 / 0.5266）。重排宏增益但池化不为正，默认关、按留出集启用；`fig-beir-ndcg10.png` 15 行不变。本轮 ¥0，累计 ¥123.376330；榜单覆盖 1/3、整体 SOTA 结论不变（OAEI `rar2-M3` SOTA ALIN 0.65）。

**§236.263 更新（2026-12-19 权威测评集与竞品补齐核查）**：① 新增已核实项：OAEI 2026 **DISO** 赛道（官方，Task 1 参考公开 `R+≈`、LogMapLLM 0.870；Task 2 参考私有、Matcha MRR 0.725）；LLMs4OL 2026 最终结果（GenuineKnowledgeKEOL Flagship 0.7762 / Reuse 0.9806 / Taxonomy 3/4；非分类关系近零）；MemoryAgentBench（ICLR 2026）四能力（SF 多跳 ≤28%）；Penfield LoCoMo 审计（6.4% 答案错、判官接受 62.81% 错答）。② 仍不完备项：OAEI Conference 2026 未发布（404）、`rar2-M3` blind 不可达；DISO Task 2 无本地参考（仅能提交或自建 NIL 排序验证）；LLMs4OL 的 fuzzy/semantic 打分器未实现（仅 exact 已对拍，不冒充）；MemoryAgentBench 未接入（L4 计划）；BEIR 重排六集之外的 7 个数据集未跑（公开榜 13 集均分只作候选排序）。③ 详表：`docs/10-feature-verification-matrix.md`。


**§236.264 更新（DISO Task 1 适配器已接线）**：OAEI 2026 DISO Task 1 从"仅核实"变为"已接线可复跑"——`cortex-eval/src/ontology-diso.ts`（partiality-corrected 双参考 micro/macro，100/100/100/100）、`tools/diso-prepare.py`、`tools/diso-global.mjs`、`.github/workflows/ontology-diso.yml`；lexical 基线 `R+` micro F1 0.3345，6/6 对通过官方 `validate_global.py` 且官方 `score_global.py` 计数逐对相同。仍不完备项不变：DISO Task 2 参考私有、Conference 2026 未发布、`rar2-M3` blind；新增"DISO Task 1 模型补全臂未跑（目标 ≥0.65）"。


**§236.265 更新（DISO 个体覆盖缺口已补）**：审计发现 `R+` 488 格中 292 格（59.8%）两端都是个体，旧转换器只读类/属性，漏掉个体导致可召回上限 190/488、F1 上限 0.5605——§236.264 的 ≥0.65 目标在旧实现下算术不可达。本轮 `diso-prepare.py` 抽取 `owl:NamedIndividual` 与 `owl:oneOf` 成员（七本体共 11,058 个个体），`diso-global.mjs` 加单射 label/local-name 个体区（歧义键拒绝）与 `--skip-individuals` 消融；`R+` micro F1 0.3345→**0.4384**（+39 TP / +53 预测，P 1.0000），Runner `50445580432` 复跑一致、6/6 RDF 通过官方校验并与 `score_global.py` 计数一致。仍不完备：DISO Task 1 模型补全臂未跑（阶段 2 目标 ≥0.569、阶段 3 ≥0.65）；JC3IEDM-MIO 230 格国家级个体对无词法重叠，需语义/候选检索；DISO Task 2 参考私有；Conference 2026 未发布（404）；`rar2-M3` blind。


**§236.266 更新（DISO 达 0.8141，超过 MOSAIC/Matcha，距 LogMap 家族仍差 0.044–0.056）**：`diso-prepare.py` 将单个体的短单行 `rdfs:comment`（≤80 字符、异于 label）作为 `aliases`，`diso-global.mjs` 改为 label-or-local + aliases 建键并取"键双侧唯一 + 源/目标候选度均为 1"的互唯一边。真实译码：jc3iedm `#ABW` 的 `rdfs:comment "Aruba"` 对上 MIO `Country_..._ARUBA`，jc3iedm-mio F1 0.1712→0.9102；全局 `R+` micro F1 0.4384→**0.8141**（tp 335/488，P 1.0000，macro 0.6947），Runner `50447689855` 复现，6/6 官方校验且 `score_global.py` 计数一致，0 模型调用 / 0 CNY。剩余 153 格 = 89 C-C + 55 I-I + 3 P-P + 6 混合；下一臂为类对应候选检索 + 受限模型验证（目标 ≥0.858 LogMap、≥0.870 LogMapLLM）。仍不完备项：模型臂未跑、DISO Task 2 参考私有、Conference 2026 未发布、`rar2-M3` blind、MemoryAgentBench L4 未接入、BEIR 六集外 7 集未跑。
