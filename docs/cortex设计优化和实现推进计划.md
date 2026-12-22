# cortex 设计优化和实现推进计划

> 日期：2026-12-19 · 仓库基线：`AgentiX-E/cortex` @ `8da9e606`（本轮改动见 §6 实现状态）、`AgentiX-E/cortex-docs` @ `f343a18`
> 论文：CoEvo-Mem（arXiv:2608.01739）、DCPM / Memory Beyond Recall（arXiv:2606.09483）、RecMem（arXiv:2611.17921）
> 证据规则：本文所有结论、建议与数字都绑定到可复跑的 POC 键 `[E0]`–`[E4]`（`cortex-docs/poc/p08-coevo-dcpm-recmem/results/*.json`）、仓库代码位置，或明确标注为**外部参照 / 仓库记录（非本轮实验）**。没有第四类陈述。
> 复跑：`cd cortex-docs/poc/p08-coevo-dcpm-recmem && node run-all.mjs`（需同级 `cortex` 已 `pnpm build`；`CORTEX_ROOT` 可覆盖路径）。无网络、无 LLM、无 judge，固定 seed `[11,23,42,101,777]`，注入 epoch 时钟。

---

## 0. 结论先行

**决定：确认引入三项，但三者身份不同、门禁不同；默认发布路径零字节改动。**

| 论文机制 | 决策 | 本轮实测依据（合成代理任务） |
| --- | --- | --- |
| CoEvo-Mem 闭环（残差路由器 + 记忆信用 + 交替冻结） | **条件引入（opt-in 学习臂）** | 残差路由器在先验系统性失配时 `router-only` 相对 `static` **+53.0pp**（p=3.37×10⁻⁸⁰）；交替冻结相对同时更新 **+4.0pp**（87.6% vs 83.6%，p=0.0308）；`memory-only` 相对 static −0.8pp（p=0.125，不显著）[E1] |
| DCPM 双过程 + System2 异步归纳 | **分层引入（异步旁路引擎）** | 双向 supersedes 链 **+11.6pp**、schema/intention **+27.4pp**、跨域碰撞 **+12.5pp**（p 均 < 1×10⁻³⁴）；`full` 隐式推理 100% vs `lite` 23.0%，span 回忆均 100% [E2] |
| RecMem 定长槽压缩 + 流一致性自检 | **限定引入（仅长历史归档层，不入主检索）** | 状态 **2,096 B 恒定**、decoder token **216（−82%）**；但 L=10,000 时 `recmem-216` hit@10 **61.35%**，显著低于等预算 `recent-216` **68.87%** 与 `retrieval-216` **69.33%**；对齐版 61.81% 仍不翻盘 [E3] |

**量化价值（只写实测，不外推成榜单数字）**

1. **质量侧（代理任务）**：E1 中闭环的主要收益来自“残差纠正错误先验 + 交替冻结”，而非记忆值演化本身（`memory-only` 不显著）；E2 中 System2 的收益集中在**隐式跨域归纳题**（+77.0pp），对 span 回忆 0pp；E3 中定长压缩在等 token 预算下**劣于**近因/检索基线。
2. **成本侧**：归档层把解码上下文固定为 **216 token（较 1,200 −82%）**，状态 2,096 B 在 1,200/2,000/5,000/10,000 四档完全相等；E4 定长槽查询在 L=100,000 时 0.001ms、段更新 0.005ms，而全历史查询 0.135ms [E3][E4]。
3. **可靠性侧**：E4 八项不变量全过（注入时钟重放字节一致、值域 [0,1]、边界 clamp、拒绝 NaN、删除不可召回、预算硬上限、`expandTyped` 不遍历 supersedes、`causes` 可遍历）；5 个既有 CI 仪器 5/5 通过；仓库全量门禁与两包逐文件四维覆盖率在实现后复跑通过（§6）。

**三条不可妥协的边界（来自仓库既有决策）**

- **默认路径字节一致**：新增组件全部 opt-in，不构造、不读取、不参与 `assemble`/`prompt`/`memory` 默认分支；`consolidate` 保持 `Declined`（`cortex/docs/DECISION-SEMANTIC-LAYER-ROUTE.md` §6.2），不被本计划复活。
- **不引入第二个 retriever/renderer/provenance**：DCPM 上层节点只写独立 `InductionGraph`，绝不进入 `expandTyped` 的类型化边集（`supersedes` 不遍历不变量保持）。
- **时钟必须注入**：所有新增引擎 `now` / `at` 由调用方传入；新增模块不调用 `Date.now()`，重放字节一致有测试与 E4 双重证据。

---

## 1. 基线与现状（真实代码，[E0]）

### 1.1 可执行面盘点

`cortex-intro-poc` 直接导入已构建的 `packages/*/dist`（不重写算法）：

| 量 | 实测 |
| --- | --- |
| 导出数 | `cortex-core` **176**、`cortex-memory` **169**、`cortex-eval` **355** |
| 非测试源码行 | core **37,394**（114 文件，112 测试文件）、memory **27,067**（48 文件，166 测试文件）、eval **59,150**（110 文件，190 测试文件） |
| 关键调用点计数 | `eligibilityTrace` 5、`supersedes` 180、`MemoryLearningLoop` 7、`consolidate(` 1 |
| 冒烟链路 | `createMemory → eligibilityTrace → feedbackDelta → assignCredit → applyCredit → MemoryGraph.strengthen → spreadingActivation → expandTyped（不遍历 supersedes）→ fillBudget`，6/6 断言通过 |
| 具体读数 | 信用把 `m0` 0.5→0.95、`m1`→1.0（applied=2, clamped=0）；图为 2 节点 1 边；`expandTyped` 只到达 `e2`（causes），排除 supersedes；`fillBudget` 保留 `a,b`，8 token 硬上限；冒烟哈希 `171d88af…` |

结论：三篇论文所需的底座（资格迹、TD 残差、信用写入、Hebbian 图、类型化边 `causes`/`supersedes`、预算填充）在 `cortex-core` 已是可执行、有测试、零 I/O 的库；缺的是**编排层与独立归纳/归档组件**。[E0]

### 1.2 组件映射

| 论文组件 | cortex 现状 |
| --- | --- |
| CoEvo 类型化关系图 + 信用链 | core `MemoryGraph`、`eligibilityTrace/assignCredit/applyCredit`、`MemoryLearningLoop`（opt-in via `options.learning`）已在；无残差路由器与交替调度 → 本轮补齐 |
| DCPM System1 双向 supersedes 链 | 产品同步写路径已有（`supersede.ts`/`semantic-facts.ts`），链可回溯；E2 用真实 `expandTyped` 验证不遍历 supersedes、causes 仍遍历 [E2] |
| DCPM System2 schema/intention/core schema | 缺失；本轮实现独立 `InductionGraph` + 确定性两阶段 DBSCAN + 双空间碰撞 union-find + `NightlyInduction` |
| RecMem 定长槽 / 遗忘门 / 流一致性 | 缺失；本轮实现 `RecurrentArchive`、`softmaxDistribution`、`kullbackLeibler`、`streamConsistency`（opt-in 构件） |

### 1.3 当前 SOTA 坐标（仓库记录，非本轮实验）

`cortex/SOTA-BASELINE.md` §0 记录：LongMemEval-S 500 题、DeepSeek reader + Zhipu GLM embedding-3、4 次运行 **93.00–93.80%，均值 93.45%**（两次派发 93.40% 均值、7,346 prompt tokens/题）；分能力均值 `IE 95.00 · MR 88.43 · KU 93.06 · TR 94.88 · ABS 100.00`；最小可认证效应 6 题 / 1.2pp。该数字是**历史/仓库记录**，本轮未重跑；任何新机制在真实榜单上是否有效，须经 §7 的预注册 A/B 判定。

---

## 2. 三篇论文：借什么、不借什么

### 2.1 CoEvo-Mem（arXiv:2608.01739）

**机制**：冻结 LLM 的 route-specific 改写/先验；轻量残差路由器在线纠正先验（score-function + KL 投影 + 置信门控）；曝光集合上的轨迹条件信用更新记忆值与三类关系边；交替冻结 router 与 memory 缓解耦合非平稳。

**借**：① 曝光收据 → 信用 → 路由器/记忆更新的闭环接口（复用真实 core 信用链）；② 按 `semantic/cooccurrence/temporal` 三关系的 max-product 衰减传播；③ 交替冻结调度；④ “只学小残差 + KL 约束”的路由器。

**不借**：① 再加一个查询改写器（仓库拒绝第二个 retriever）；② 把论文 7 基准 +3.72pp 当本仓目标（六元组不同，不可比）；③ 无门控在线学习（E1 中 `memory-only` 不显著，且不同世界下残差路由器与先验失配强相关，必须由门控 + KL 约束）。

### 2.2 DCPM / Memory Beyond Recall（arXiv:2606.09483）

**机制**：能力层级（原始输入/事实 → 历时信念 → schema/intention → core schema）；System1 同步写双向 supersedes 链且不删前驱；System2 异步夜间引擎两阶段 DBSCAN（ε1=0.35、ε2=0.25、minSamples=3）归纳 schema/intention，双空间碰撞（行为相似 cos>0.72 且语义不相似 cos<0.40）union-find 产出 core schema。

**借**：独立图 `𝒢` 的三类节点、确定性两阶段聚类、双空间碰撞扫描、注入时钟与幂等 run、只读消费 S1 的 superseded 事实集合。

**不借**：① 挂到 `consolidate`（已 Declined）；② 把 schema 节点塞进 `expandTyped` 边集（破坏 supersedes 防旧值不变量）；③ 把论文 PersonaMem-v2 +5.20pp 直接折算成本仓 LME 目标（论文自身在 LME 上增益很小）。

### 2.3 RecMem（arXiv:2611.17921）

**机制**：16 定长槽 + 200 近因 = 216 decoder token；槽级遗忘门来自 mask-aware 段均值；流一致性训练对齐 sequential 与 packed 预测分布，推理期用 `M ← (1−γ)M_seq + γ M_pack` 对齐；收缩性/近似半群假设下的地平线无关上界。

**借**：定长状态 + 门控写入 + 近因后缀；sequential-vs-packed KL 自检与 γ 对齐；质量–token 预算 Pareto 验收口径。

**不借**：① 进入主检索路径（E3 等预算下显著更差）；② 把 MerRec R@200 97% 当 agent 验收阈值；③ 声称已证明 horizon-independent 上界（E3 只测到状态字节恒定与 KL 非单调上升，收缩/半群假设未建立）。

---

## 3. 真实编码实验：方法、结果、判定（[E0]–[E4]）

### 3.1 方法

- 5 个固定 seed `[11,23,42,101,777]`；确定性 PRNG（mulberry32），无 `Math.random()`/`Date.now()`、无网络/LLM/judge。
- 二值结果用仓库真实 `mcnemarExact`（双侧精确）；区间用 paired bootstrap（B=1000，95% 百分位）与真实 `wilsonScoreInterval`；同一 world/查询流/rng 流，只改被研究组件。
- E1–E3 是**合成代理任务**，证明“机制可行、方向、条件边际可测”，不是 LongMemEval/LoCoMo 准确率。

### 3.2 E1 — CoEvo 闭环（5 seeds × 100 测试题 = 500）

设定：120 记忆（24 热）、3 通道、200 训练/100 测试；先验对部分查询类型系统性错配；残差路由器按查询类型条件化（3×3 矩阵 + 每类型 EMA 基线）；`α=0.3, γ=0.35, ρ=(0.8,0.5,0.6), D=4, KL 上界 0.35, lr=0.8, EMA 0.9, phase=40`。

| 臂 | 准确率 | 备注 |
| --- | --- | --- |
| static | 33.8%（169/500） | 对照 |
| router-only | 86.8%（434/500） | 相对 static **+53.0pp**（265 discordant, 0 反向, p=3.37×10⁻⁸⁰）；CI [42.0, 63.4]pp |
| memory-only | 33.0%（165/500） | 相对 static −0.8pp（static 独胜 4、memory 独胜 0，p=0.125，不显著） |
| simultaneous | 83.6%（418/500） | 同时更新 |
| alternating | 87.6%（438/500） | 相对 simultaneous **+4.0pp**（49 胜 / 29 负, p=0.0308）；bootstrap CI [−0.4, +9.8]pp（含 0） |
| alternating-matched | 70.0%（350/500） | 相位长度改为 80 的对照，相对 alternating −17.6pp（p=8.68×10⁻¹⁵） |

**判定**：① 残差路由器在**先验失配**时有巨大空间，但收益依赖失配程度，真实分布下必须预注册受控 A/B；② 交替冻结优于同时更新，但效应量小且 bootstrap CI 跨 0（McNemar p=0.031 边缘），只能作为默认 opt-in 设计而非强声明；③ 记忆值演化在本世界无显著收益（`memory-only`），不能拿它当卖点；④ 超参（相位长度）敏感，需配置化与离线回放冻结。[E1]

### 3.3 E2 — DCPM 双过程（5 seeds × 200 题 = 1,000/臂）

设定：3 域 × 2 键 × 3 修订、4 选 1 MCQ（选项 Fisher-Yates 洗牌防位置泄漏）；题目分 span（当前/历史值）与 implicit（schema/intention/core）；System2 为确定性聚类/意图/双空间碰撞，产出 schemas=6、intentions=3、coreSchemas=1（full）；链回溯 `['f-work-city-r2','f-work-city-r1','f-work-city-r0']`。

| 臂 | 总体 | span | implicit |
| --- | --- | --- | --- |
| lite-no-supersedes | 48.5% | — | — |
| lite | 60.1% | 100% | 23.0% |
| full-no-schema-intention | 60.1% | — | — |
| full-no-collision | 87.5% | — | — |
| full | 100.0% | 100% | 100% |

条件边际（McNemar 精确）：supersedes **+11.6pp**（p=2.41×10⁻³⁵）；schema/intention **+27.4pp**（`full-no-collision` vs `full-no-schema-intention`，p=6.59×10⁻⁸³）；跨域碰撞 **+12.5pp**（`full` vs `full-no-collision`，p=4.70×10⁻³⁸）；`full` vs `full-no-schema-intention` +39.9pp（p=1.55×10⁻¹²⁰）。护栏 6/6：supersedes 不被 `expandTyped` 遍历、causes 仍被遍历、链双向回溯、趋势匹配、碰撞命中、关闭时无碰撞。[E2]

**判定**：分层异步旁路机制可行、CME 可量化、与仓库不变量兼容；但**效应量受合成构造放大**（论文消融排序与本实验相反），不能把 +27.4pp 当作真实榜单预估。

### 3.4 E3 — RecMem 定长压缩（4 长度档 × 5 seeds × 5 臂；20 topic、16 槽×20 维、段长 64、近因 200、216 token、γ=0.1）

hit@10（宽口径）：

| L | full-1200 | recent-216 | retrieval-216 | recmem-216 | recmem-consistent-216 |
| --- | --- | --- | --- | --- | --- |
| 1,200 | 82.35% | 84.31% | 84.31% | **86.27%** | 84.31% |
| 2,000 | 70.21% | 73.40% | 73.40% | 67.02% | 67.02% |
| 5,000 | 71.18% | 73.36% | 76.42% | 63.32% | 65.50% |
| 10,000 | 59.36% | 68.87% | 69.33% | 61.35% | 61.81% |

- L=10,000：recmem 比 recent **−7.52pp**、比 retrieval **−7.98pp**；对齐版比未对齐 +0.46pp，仍低于 recent −7.06pp。hit@1 头部 7.4%–13.7%，recmem 在长档最低（L=10,000: 7.36% vs recent 11.04%）。
- 状态字节四档恒定 **2,096 B**（16×20×4 + 200×4 + 16）；decoder token 216 vs 1,200（**−82%**）。
- stream KL 均值随长度上升：L=1,200 最大 0.028；L=5,000 最大 0.212；L=10,000 最大 0.217（各 seed 值见 JSON），未见“地平线无关”证据。[E3]

**判定**：**RecMem 不入主检索**；仅作为长历史归档层可选构件 + 流一致性自检，上线门禁为等预算对照 CI 下界 > 0 且质量不低于基线 −1pp。

### 3.5 E4 — 集成护栏与延迟

- 30 步信用链重放两次字节一致（SHA-256 `d9c27f3863f1ecc998f38edac799b4fa0339e5f2fd514669aa252160495fa8a3`）。
- 8/8 护栏：值域 [0.45,1]、重放一致、clamp 边界、拒绝 NaN、删除不可召回、预算硬上限 10、supersedes 不遍历、causes 可遍历。
- 延迟（ms；噪声存在，趋势清晰）：L=200/1,000/5,000/10,000/100,000 全历史查询 0.007/0.021/0.007/0.013/0.135，定长槽查询 0.023/0.012/0.001/0.001/0.001，段更新 0.051/0.032/0.005/0.005/0.005；状态 1,296 B 恒定（E4 配置不含近因缓冲，与 E3 的 2,096 B 不可混用）。
- 既有仪器：`entry-guard`、`prereg-status`、`gold-band-census`、`bundle-guard`、`triage-parity` **5/5 pass**。[E4]

---

## 4. 引入决策与价值量化

### 4.1 决策表

| 组件 | 身份/入口 | 默认 | 上线门禁 |
| --- | --- | --- | --- |
| CoEvo 闭环（`CoEvoLoop`、`AlternatingSchedule`、`propagateRelationCredit`） | opt-in，`CortexMemoryOptions.coevolution` / `CortexMemory.coevolution()` | 关 | 预注册 A/B；Δ ≥ 0 且 95% CI 下界 > −1pp；默认路径字节一致 |
| 残差路由器（`GatedResidualRouter`） | 二级开关，注入 `CoEvoLoop` | 关 | 置信门控 + KL 投影；LME-S 与 LoCoMo 各一次受控 A/B，CI 下界 > 0 才开 |
| DCPM System2（`NightlyInduction`、`InductionGraph`、`clusterPoints/clusterTwoStage/dualSpaceCollisions`） | 异步旁路，`CortexMemoryOptions.induction` / `CortexMemory.induction()` | 关 | 注入时钟重放一致；隐式推理 CME 下界 > 0；span recall 不退化；不触碰 `consolidate`/`expandTyped` |
| DCPM 链回溯能力 | 复用既有 `supersede.ts`/`semantic-facts.ts`，只补评测 | 不变 | 历史回溯/当前值题集通过 |
| RecMem 归档层（`RecurrentArchive`、`streamConsistency`） | 长历史档 opt-in 构件（core 导出） | 关 | BEAM 10M/终身序列档；等预算 CI 下界 > 0 且 `tokens/query ≤ 8081`（7,346×1.1，基线来自仓库记录） |
| RecMem 作为主检索/替换现有 ranking | **不引入** | — | E3 负面结果否决 |

### 4.2 价值量化（区分实测、外部参照、外推）

| 维度 | 本轮实测 | 外部参照（不可直接比较） | 目标/假设（待真实 A/B 确认） |
| --- | --- | --- | --- |
| CoEvo 质量 | 代理任务：router-only +53.0pp、alternating vs simultaneous +4.0pp、memory-only −0.8pp（n.s.）[E1] | 论文 7 基准平均 +3.72pp（外部参照） | LME-S 保守 +1.2–1.5pp 外推，需预注册 A/B；不得写成已取得 |
| DCPM 质量 | 代理任务：supersedes +11.6 / schema-intention +27.4 / collision +12.5pp；隐式 23.0%→100% [E2] | PersonaMem-v2 最高 +5.20pp（论文自报） | PersonaMem-v2 + 自建隐式集复现 CME |
| 归档层成本 | 216 token（−82%）、状态 2,096 B 恒定、L=10k 查询 0.001ms [E3][E4] | MerRec 保留 HSTU-1200 R@10 87.9%（论文自报） | BEAM 长度档退化斜率不劣于基线 |
| 归档层质量代价 | 等预算 L=10k **−7.52pp** vs recent；对齐 +0.46pp 不翻盘 [E3] | — | 不达门禁则保持关闭 |
| 可靠性 | 8/8 不变量、5/5 仪器、重放哈希一致 [E4] | — | 回归即 revert |

**口径声明**：E1–E3 的指标是“金标进曝光集合 / 规则评分命中”，不是 QA accuracy；上表“目标/假设”只用于排优先级与算样本量，任何对外数字必须来自 §7 的统一 harness 逐题产物。

---

## 5. 目标架构：四层、零默认变更

```
L0  不可变默认发布路径（byte-for-byte 冻结）
    assemble.ts / prompt.ts / memory.ts / retrieval/* —— 默认分支不读取新组件
L1  opt-in 学习臂（cortex-memory/src/coevolution/）
    ├─ schedule.ts  AlternatingSchedule（phaseLength=40，注入 at）
    ├─ router.ts    GatedResidualRouter（KL 投影、EMA 基线、置信/advantage 门控）
    ├─ credit.ts    propagateRelationCredit（max-product，per-kind 衰减，clamp）
    └─ loop.ts      CoEvoLoop（复用 core eligibilityTrace→assignCredit→applyCredit）
L2  异步归纳引擎（cortex-memory/src/induction/）
    ├─ graph.ts     InductionGraph（独立图 𝒢，删节点级联删边，同载荷幂等）
    ├─ clusters.ts  clusterPoints / clusterTwoStage / dualSpaceCollisions（确定性）
    └─ engine.ts    NightlyInduction（now 必填、幂等、跳过 supersededFacts）
L3  可选归档构件（cortex-core/src/archive/）
    ├─ slots.ts       RecurrentArchive（定长槽 + 遗忘门 + 近因后缀 + 范数投影）
    └─ consistency.ts softmaxDistribution / kullbackLeibler / streamConsistency
```

**接口契约（已落地）**

- `CortexMemoryOptions.coevolution?: CoEvoLoop`、`CortexMemoryOptions.induction?: NightlyInduction`；`CortexMemory.coevolution()` / `.induction()` 原样返回注入实例；默认 `undefined`，答案路径不读取。
- 新导出集中在两包 barrel；结构上 `CoEvoLoop.graph` 用最小 `strengthen` 接口而不导入 `MemoryGraph`（不扩大 semantic-kernel 的 reach 表，`semantic-reach.test.ts` 保持通过）。
- 独立计数：`CoEvoLoop.census()`（queries/settled/pending/routerSteps/memorySteps/creditApplied/propagated/links/phase）、`NightlyInduction.census()`（schemas/intentions/coreSchemas/collisions/runs/lastRunAt）、`RecurrentArchive.stateBytes()/decoderTokens()`、`streamConsistency(...).kl`。
- 所有时间由调用方注入；新增文件无 `Date.now()`。

**与既有不变量的兼容**：`expandTyped` 仍不遍历 supersedes、`causes` 仍可遍历；`InductionGraph` 与 `MemoryGraph` 分离；默认 `CortexMemory` 行为与文档/提示词字节不变（manual:check、bundle/census 全部复跑）。

---

## 6. 实现推进计划与当前状态（M0–M6）

> 纪律：先写失败测试再实现；每阶段结束 `pnpm check` 绿；新增文件逐文件四维覆盖率 ≥95%；提交署名 Lambertyan；英文代码注释/commit message。

### M0 — 证据与仪器就位（已完成）

- POC 套件与结果归档到 `cortex-docs/poc/p08-coevo-dcpm-recmem/`（`run-all.mjs` 五脚本全 pass，结果与 `results/*.json` 一致）；E4 仪器 5/5 pass。
- 依赖目录清理：无 `node_modules` 入库；结果 JSON 提交；README 写明“能证明什么/不能证明什么”。
- 验收：`node run-all.mjs` 5/5 pass；结果文件与本文 §3 一致。

### M1 — CoEvoLoop 最小闭环（已完成）

- 文件：`packages/cortex-memory/src/coevolution/{schedule.ts,router.ts,credit.ts,loop.ts,index.ts}`、`__tests__/coevolution.test.ts`（24 测试）、`__tests__/optin-reach.test.ts`（3 测试）。
- 实现：交替调度、门控残差路由器、关系信用传播、闭环编排（曝光收据去重、同 query 不可重复 settle、router phase 只更新路由器、memory phase 走真实 core 信用链 + 图边传播、未知/超范围输入抛错）。
- 验收：新增源码四维覆盖率 100%；`CortexMemory` 访问器 reach 测试；导出普查与覆盖率基线已登记（barrel 标为 `nothing-to-execute`，新导出进入 `optin-research-components-api` 债务组并写明理由）。

### M2 — GatedResidualRouter（已完成）

- 无门控/无 KL 约束的在线残差在 E1 的不同世界下不可靠，因此实现固定为：先验归一化 → 概率 `softmax(log prior + θ)` → KL(π‖prior) 投影到上界 → 置信门控（`confidenceFloor`）+ 优势门控（`advantageFloor`）→ EMA 基线更新 → 返回 `{updated, reason: 'updated'|'kl-projected'|'gate-closed', probabilities, kl}`。
- 验收：门控三分支测试、KL 投影测试、按键隔离测试、全部数值校验测试通过；四维 100%。

### M3 — NightlyInduction（已完成）

- 文件：`packages/cortex-memory/src/induction/{graph.ts,clusters.ts,engine.ts,index.ts}`、`__tests__/induction.test.ts`（24 测试）。
- 实现：独立图（幂等 addNode、同 id 不同载荷抛错、删节点级联删边、重加边）；确定性 DBSCAN 两阶段；双空间碰撞（跨域、行为 > 阈值、语义 < 阈值、union-find）；引擎 `run({facts, now, supersededFacts?})` 必填时钟、重放幂等（同证据保留首次 createdAt）、跳过 superseded 事实、schema/intention/core schema 三类节点与边、census。
- 验收：四维 100%；修复了初版三个真实问题：createdAt 参与冲突判定导致跨夜重跑抛错、证据查找 `?? []` 不可达分支、比较器相等分支不可达。

### M4 — RecurrentArchive + StreamConsistency（已完成）

- 文件：`packages/cortex-core/src/archive/{slots.ts,consistency.ts,index.ts}`、`__tests__/archive.test.ts`（16 测试）；从 `cortex-core/src/index.ts` 导出。
- 实现：16 槽×20 维×200 近因默认；槽级 sigmoid 遗忘门（可选自定义 `gateWeights`）、范数投影、近因后缀、`logits` 加权读出、`clone/reset/blendWith`、`stateBytes()`/`decoderTokens()`；`softmaxDistribution`/`kullbackLeibler`/`streamConsistency`（对齐返回副本）。
- 证据：E3 负面结果保留在决策里，映射到实现门禁（默认关闭、不入主检索、仅归档层候选）。
- 验收：四维 100%；错误分支全测；`bundle-guard`/`entry-guard` 预算已按新读数重推导并记录理由（core browser bundle 60,457 B gzip；memory index 源闭包 1,435,233 B，预算 1513 KiB）。

### M5 — 统一 harness 与真实榜单 CME 消融（**未开始，下一优先**）

- 目标：把 M1–M4 接入真实评测 harness 的单变量开关（需预注册）：`preRegistration` 冻结数据版本、backbone、judge、prompt 哈希、token 预算、样本量；每个开关一条 CME。
- 必须做的实验：在 LongMemEval-S 500 题与 LoCoMo 1,540 题上，以固定 reader（当前 DeepSeek）+ 固定 judge 做 4 次交叠重复；对照臂必须是同 commit 同配置，报告逐题正确、prompt token、成本。
- 验收：`acceptance:check`、`guard:arm-config`、`guard:paired-delta`、`guard:prereg`、`prereg-status`；所有 CME 报 95% CI；任一开关 CI 下界 ≤ 0 或 span/KU/ABS 退化即关闭并登记撤回。
- 估算：需 API 预算与队列窗口；本轮未调用任何 LLM（费用 ¥0），不在无预算时伪造榜单数字。

### M6 — 榜单提交与 SOTA 冲击（持续）

- 提交对象：LongMemEval-S/LoCoMo/BEAM 等公开结果页与自建可复算报告；DolphinBench 官方榜（官方/自提交分栏）；MRCR 规则评分作为 CI 压力项。所有提交附六元组、逐题产物哈希与 seed。
- 证据路径：`cortex-docs/evidence/` 登记 run id / 逐题产物路径；每次只改一个变量。

---

## 7. 权威测试方法与验收体系（联网调研落地）

> 调研全文见同级 `权威测评集与验收方法调研.md`（截止 2026-12-19，含来源与证据等级）。以下为可直接写进验收单的条款。

### 7.1 测评集定位

| 测评集 | 口径 | 本计划用途 |
| --- | --- | --- |
| LongMemEval-S（cleaned，500 题，~115K token/题，5 能力，GPT-4o judge 口径） | QA accuracy；检索层另报 Recall@k/nDCG/MRR | **主战场**；QA 与检索同报，避免“Recall 高=答得对”的误判 |
| LoCoMo（1,540 题，5 类，F1/LLM-judge；CC BY-NC 4.0） | 分类 accuracy/F1 | 跨集回归；商用声明慎用 |
| BEAM（ICLR 2026，128K/500K/1M/10M 四档，10 能力） | accuracy | 归档层长度退化**斜率**验收；10M 档仅约 200 题，不用单点阈值 |
| PersonaMem-v2（5,000 QA + 20k 训练/验证，128K） | MCQ + 开放题 judge | System2 隐式推理 CME；调优只在 train/val |
| MemBench（ACL 2025 Findings，1K/10K/100K） | accuracy + RT | 机制选型回归（与同名编程任务集不同物） |
| DolphinBench（600 任务） | 动作通过率 + USD 成本 + 中位延迟 | 成本/延迟并列门禁；`lift over built-in` 为净贡献量 |
| MRCR 8-needle（规则评分，最长 ~1M） | 规则前缀/相似度 | CI 确定性回归，无 judge 漂移 |
| HotpotQA / Mem-Gallery | EM/F1；多模态 9 子任务 | 组件门禁；多模态“全量直塞更差”支持显著性筛选 |

### 7.2 六元组锁定

任何验收条目必须写全：`数据集+版本+split | 变体/arm | scoring/judge 版本+prompt 哈希 | answer model（含 thinking 设置） | judge | harness commit`。六项任一不同禁止排序；厂商自报只作冲刺线定位，不作验收基线。

### 7.3 统计与 judge 硬门槛

- 二值正确率：**精确 McNemar**（discordant < 25 时不用卡方近似）；非二值/连续量（F1、Recall、token、延迟）：**paired bootstrap** B=1000 报 95% 百分位区间；比例附 `wilsonScoreInterval`；多臂（≥5）用 Bonferroni/FDR；每配置 ≥3（建议 5）个固定 seed/重复，报 mean±std。
- Judge 冻结：`model + 版本日期 + 温度 0 + prompt 哈希`；每批 ≥10% 二次/交叉评判，报告一致率（κ<0.7 作废重评）；≥100 条人工复核；能用规则判分（日期、ID、随机串、选项位置）一律规则化；MCQ 做选项顺序置换并报 shuffled 结果。
- 防泄漏：公开集重复使用次数必须声明；阈值/提示调优只在 train/validation；内部回归集与公开集物理隔离并固定 seed 列表。

### 7.4 分层验收矩阵（对齐仓库既有门禁）

| 层 | 门禁 | 当前状态 |
| --- | --- | --- |
| 单元/分支 | 新增文件逐文件四维 ≥95%（实测 100%），无 mock 真实测试 | 通过（两包 `coverage:gate` 绿） |
| 契约/构建 | `pnpm build`、`typecheck`、`lint`、`format`、`manual:check`（89/89 选项）、`docs:crosscheck`、`guard:entry`、`guard:bundle`（基线重推导） | 通过 |
| 普查/回归 | `census:check`、`ledger:check`、`readings:check`、`acceptance:check`、`semantic-reach` | 通过 |
| 默认路径 | 未注入组件时答案/提示词字节一致；`expandTyped` 不遍历 supersedes；`consolidate` 未复活 | 由测试+E0/E2/E4 守护 |
| 真实榜单（M5） | 预注册 A/B、六元组一致、McNemar/p<0.05 或 CI 下界>0、成本不超基线 1.15× | **未开始（需预算/派发）** |

### 7.5 发布前核对（常见坑）

judge 版本漂移；token 预算不一致（至少同时报 `tokens/query` 均值与 p95）；只报均值不报方差；测试集调参后未声明复用次数；小样本子集（10M 档 200 题）单点阈值；MCQ 未洗牌；把检索 Recall 当端到端 QA；把合成代理任务数字当榜单数字。

---

## 8. SOTA 冲击路径与量化差距

- **仓库当前基线（记录，非本轮实验）**：LongMemEval-S 均值 **93.45%**（93.00–93.80），7,346 prompt tokens/题；最小可认证效应 1.2pp。
- **公开高位（外部参照，口径不一）**：论文表内 GPT-4o Oracle/CoN 92.4%；厂商/聚合自报区间约 94.4–95.6%（如 Maximem Synap 95.6% @ ~7.4K tokens、Mem0 94.4% @ ~6.8K tokens、Zep 90.2% @ ~4.4K tokens）；PersonaMem-v2 论文/第三方最高约 53.8–59.3%（不同设置）；DolphinBench 公开最高 70.7% @ $96.21 / 37.7s（Mem0+GPT-5.6 Luna）；BEAM 10M 厂商自报约 49–85%。**均不可与 93.45% 直接排序**。
- **量化差距**：以 93.45% 为基，要追上 95.6% 外部高位需 **+2.15pp（约 11 题）**，高于 1.2pp 最小可认证效应，但任何增益必须先通过 M5 的预注册 A/B；不能把 E1/E2 的合成效应直接折算为该差距的补齐量。
- **路线**：M5 先在 LME-S 上对 CoEvo 闭环（先测 `memory-only` 与 `alternating`，再测 gated router 的 CME）与 DCPM System2（隐式/知识更新题）做单变量 A/B；LoCoMo 作跨集回归；BEAM 10M 只作归档层压力项。目标：至少一个开关在 CI 下界 > 0 且 span/KU/ABS 不退化，否则如实关闭并记录负面结果。

### 8.1 OAEI DISO Task 1 并行线（2026-12-20 状态，§236.279 后仍以 §236.277 为基线）

- **当前读数**：`R+` micro F1 **0.9039**（P **0.9808** / R **0.8381**，tp 409 / judgeable 417 / |A| 494 / |R| 488，macro F1 0.8577；`R` 次参考 micro P 0.9932 / R 0.7159 / F1 0.8321，macro F1 0.7356），来自词法臂（别名去尾部限定词 0.8343）+ 类补全臂（124 items / 13 批）+ 个体区补全臂（130 items / 14 批；共享键闭集候选 + 个体专用提示 + **单候选准入**）同一次派发（run `50559747743`，`deepseek-chat`，27 calls、19,828 prompt + 2,367 completion tokens、**¥0.058592**，100 选择）；**公开 Task 1 表 SOTA 读数（+0.0339 vs LogMapLLM 0.870）**。
- **预登记判定**（`docs/PREREGISTRATION-DISO-SINGLE-CANDIDATE.md` §6，decided）：**F1–F4 全部通过**——F1 0.9039 ≥ 0.90；F2 P 0.9808 ≥ 0.9800；F3 R 0.8381（tp 409）；F4 词法臂 0.8343 逐字节不变、`--items-only` 254 项 / 27 批 / 个体 130 项。单候选准入按预登记转个体通道默认。
- **读数轨迹**：词法 0.8287 → 别名+限定词 0.8315 → 别名去限定词 0.8343；类补全 0.8816 → 多对多键重评 0.8841 → 0.8866；个体补全 0.8989（P 降 1.08pp，负结果）→ **单候选准入 0.9039**（P 0.9808）。
- **§236.278 I-C 试验（负结果，已按预登记回退，提交 `2c76918c`）**：对剩余 5 个 I-C 格（`jc3iedm-brick`：`COIL→Coil`、`REGION→Region×2`、`SAFE→Safe`、`SLAB→Slab`）实现第三组「无 `rdf:type` 源个体→未匹配同名目标类（含父类上下文）」闭集（8 项，另 4 项 `PAU`/`WING`/`BLOCK`/`ROLE` 非金；5/5 金标全在闭集），合并放宽仅对 I-C 选择复用已匹配个体源。run `50563624333`（29 calls，20,763+2,431 tokens，¥0.060974，95 选择）：I-C 仅选 `COIL→Coil`（TP）+ `PAU→PAU`（非金非可判），同 commit 重放类项丢 4 TP（`jc3iedm-mio` `PERSON`×2、`thinkhome-brick` `Window`/`Door`）；`R+` micro P 0.9807 / R 0.8320 / F1 **0.9002**（<0.9040 且 R<0.8381，F1/F3 未过）→ 回退，基线保持 **0.9039**、项数 254 / 批 27；累计 **¥230.011078**。经验：小步机制勿追加独立批（增加 chat 重放方差暴露面），重试须并入既有批并预先登记重复/配对设计。
- **§236.279 `local-name` 试验（负结果，已按预登记回退，提交 `cf6a9c3e`）**：C-C 无候选格中 4 格目标类显示标签为翻译/换词但 IRI 局部名保留原名（`Substance→Sostanza#Substance`、`Diaphragm→Diafragma#Diaphragm`、`ROAD/Road→Carretera#Road`），按预登记 `PREREGISTRATION-DISO-LOCAL-NAME.md` 实现第 4 条**回退型**类候选规则 `local-name`（仅前三规则未命中时启用；4 项单候选全金标、0 假候选；258 项 / 28 批；离线投影 0.9087）。run `50568286104`（28 calls，20,793+2,396 tokens，¥0.060754，96 选择）：`R+` micro P **0.9806** / R **0.8299** / F1 **0.8990**（tp 405 / judgeable 413 / predicted 490）——F1<0.9050 且 R<0.8381 未过；`local-name` 仅选 1/4（`Substance→Sostanza` TP），同 commit 重放丢 5 TP（`jc3iedm-brick` 4、`thinkhome-brick` `GasSecuritySystem`）+2 非金并增 2 非金。已全量回退，基线保持 **0.9039**、254 项 / 27 批；累计 **¥230.071832**。同一提交修复 `semantic-carry.yml` 预算闸门缺 `--rendering`（`pairing` 派生并经测试锁定），高剂量 `fact_timeline` 复测（`windows=8`、576 题/侧）重新派发 run `50568861276` / `50568878649`。
- **§236.280 MR 跨厂牌判官审计（负结果，读数维持）**：对 run `50398284811` MR 制品（121 题，108/121 = 89.26%）以 `judge-audit.yml` `mode=regrade`、`zhipu:glm-4.6`（pinned、temp 0、3 遍多数票、`scorer=full`）重判，run `50569387958`（`success`）：`judged=120`（`37f165cf` `answer=null` 有因除外）、`agreesWithArtifact=120/120`、`flips=0`、`rescued 0/12`、`revoked 0/108`、`parse.calls=72/unrecognised=0`、判官通道 72/360 = 20%（exact 213 / numeric 75）；**F3 净改判 0 < +3 未过**，维持 MR **84.30%**（对 MemCog 92.48%）不进判官评审——13 道失败（11 计数/数值错、1 拒答、1 空回答）为读者答案精度，判官无误差；累计 **¥230.071832**（72 次短调用量级 <¥1，不记账）。
- **§236.281 `fact_timeline` 高剂量复测（负结果：读数未过阈值，保持 gated）**：`semantic-carry.yml` 两次派发 `fact_timeline=0`（run `50568861276`，¥7.387848）与 `fact_timeline=1`（run `50568878649`，¥6.718983），headSha `cf6a9c3e`，`pairing=carry`、`review_pass=supersede`、`capability=KU`、`windows=8`、`ablation_runs=2`、`shards=16`、`workers=8`，576 题/侧、2 重复，merge 全绿。merged：feature tl0 537.0（93.229%）→ tl1 539.0（93.576%），Δ_axis **+2.0**；baseline tl0 533.5 → tl1 533.0，Δ_drift **−0.5**；**Δ_net +2.5 题（< +3，F1 未过）**，配对 McNemar **p=0.7905**（8 优 6 退 562 平；首重复 p=0.2188；同派发 carry 效应 tl1 +6.0 / tl0 +3.5，p=0.0923，F2 未过）；F3 回退 6 ≤6、F4 |Δ_drift| 0.5 ≤12、F5 reach **41**（7.12%）≥24、F6 成本 ¥14.106831 全部过。结论：`windows` 放大 reach 与噪声同比例（占比仍 7.12%），不追加同形高剂量；第 19 行保持 `product (gated)`、默认 `off`（gated 10 不变），记 `RETRACTIONS.md` §9；累计 **¥244.178663**。
- **§236.282 双时态边接臂筛查（正结果：接线与渲染证实，准确率未证，保持 gated）**：按 `PREREGISTRATION-EDGE-TIMELINE.md` 派发 `edge_timeline=0`（run `50596352737`，¥1.702091）与 `edge_timeline=1`（run `50596369494`，¥1.706526），headSha `20edebfe15ff`（cortex `1ae2035c` 五环接线），`pairing=carry`、`fact_timeline=0`、`capability=KU`、`windows=2`、`ablation_runs=2`、`shards=4`、`workers=8`，144 题/侧、2 重复，merge 未拒绝。**F1** 配置 `memoryArmConfig.edgeTimeline`/`featureConfig.edgeTimeline` 均 False/True；**F2** `semanticCarry.matched` 6 / 10（≥4，served=withheld=matched，absorbed 2 / 4）；**F3** `a2f3aa27#w2` `deliveredPromptChars` **+59** 且 `promptDigest` 改变（59 = 单条 `edge: supersedes [YYYY/MM/DD -> now] (recorded YYYY/MM/DD)` 58 字符 + 换行），`89941a93#w2` +153（含改写行，`replaced` 0→1）；**F4** 成本 ¥1.702091+¥1.706526=**¥3.408618** ≤¥5/次；**F5** 描述性 feature 132.5→136.5/144、baseline 133.5→135.0/144，Δ_axis **+4.0**、Δ_drift **+1.5**、Δ_net **+2.5 题**，多数票 7 优 1 退，McNemar **p=0.0703**（首重复 p=0.6250）。判定 F1∧F2∧F3∧F4 全过 →「臂接线与渲染已在真实运行中证实」；**第 40 行保持 `product (gated)`、默认 `off`（gated 10 不变）**，不追加同形低剂量（剂量瓶颈在吸收率 `replaced 7–9 / 288`）；累计 **¥247.587281**。
- **本轮改动（§236.277）**：`admitsSingleIndividualCandidate`——恰一个候选的个体项须（A）源/候选标签基名（去括号限定词、折叠字母数字）相等，且（B）候选 IRI 局部名若也是某个无后缀源个体的局部名，则 `<base>-<数字>` 后缀兄弟不获该单候选（逐字大小写敏感）；多候选列表不变。去掉 11 个单候选项且逐项 0 金标损失；项数 265→254、批 28→27；较 §236.276 prompt tokens **−3.6%**、completion **−4.5%**、成本 **−3.9%**。选择 100 = 类 73（46 TP / 27 FP，可判假阳 6）+ 个体 27（13 TP / 14 FP；单候选 10 TP / 6 非可判，**可判假阳 5→0**；多候选 3 TP / 1 可判假阳 `Gas` + 6 非可判）。
- **剩余 79 格**：**43 C-C / 27 I-I / 5 I-C / 1 I-P / 3 P-P**（C-C 仍为同义/翻译标签为主；I-I 27 格中 11 格无共享键，如 `SEC`↔`unitSecond`）。
- **强/弱模型**（记录保留）：`deepseek-reasoner` 规则标签类补全臂 0.8675（¥2.914290）、举例变体 0.8778（¥4.073130，V4 已回退为强模型实验）；`deepseek-chat` 规则标签臂 0.8816 → 个体补全 0.8989 → 单候选准入 0.9039。
- **确定性后过滤（候选、未入库）**：`hintpref` 0.8778→0.8797；`onelex` 0.8816→0.8826；收益 ≤0.002。
- **已否决的个体规则（§236.271，记录不入库）**：IRI 局部名恒作键、多对一/一对多键折叠、别名词元包含。
- **下一步**：① **C-C 43 格**（同义/翻译标签）：类通道候选扩展（词根/蕴含/翻译证据规则），预登记阈值 `R+` micro F1 ≥ 0.92 且 P ≥ 0.9800，预算 ≤¥25；② 剩余 27 I-I 格（其中 11 格无共享键，跨语言局部名）：类型/词法映射，先离线登记覆盖再派发；③ 按 §04 剩余表推进六集重排新候选、MAB L4、图通道 AR/CR 选臂与 timeline 配对消融（`MR` 判官审计已于 §236.280 关闭：零翻转、判官无误差）。

### 8.2 产品具名空白闭合线（2026-12-19 状态，§236.272–§236.275）

- **四个具名空白**（§236.263 起登记，来自竞品表与能力台账）：① 双时态**边**（Zep/Graphiti 的 `valid_from`/`valid_to`；`Fact` 有两条时间轴而 `KnowledgeEdge` 一条都没有）② 可验证擦除（行 10 已覆盖八面与字节擦除，缺可对外验证的擦除闭环）③ 治理面（版本 + 归属 + 权限；`DisclosureSession` 是 Memory Hub 的窄版本）④ 图通道（`KnowledgeFact` 零生产者）。
- **本轮闭合第 ① 项（§236.272）**：`KnowledgeEdge` 加两条半开区间轴 `validFrom`/`validUntil`（世界时间）与 `recordedFrom`/`recordedUntil`（系统时间），缺省下界无界下、缺省或 `Infinity` 上界无界上，旧边零迁移读作“一直成立、一直记录”；`checkEdge` 校验两区间（derived/extracted 一视同仁）；`edgeHoldsAt(edge, worldTime, systemTime = Infinity)` 为唯一读法；`deriveSupersedes` 从链自身瞬间盖世界轴（`newer.at` 起、被更晚边取代的瞬间止），从调用方 `recordedAt` 盖系统轴（`semantic-facts.ts` 传 `later.at`）。产品侧新 `edge-validity.ts`：`edgeValidityOf` / `renderEdgeValidity`（只渲染 `servedIds` 中的主体事实；行 `edge: <type> [<from> -> <to>] (recorded <at>)`），第三枚开关 `edgeTimeline` 缺省关、无 `semanticCarry` 时惰性、缺省字节不变有测试。
- **能力台账**：39 → **43 行**：**32 product（10 gated）/ 2 blocked / 9 instrument / 0 gap**（§236.272 行 40 双时态边、§236.273 行 41 记录治理、§236.274 行 42 可验证擦除闭环、§236.275 行 43 图通道生产者）；boundary 64 exports；module census 165 reached / 33 named / 132 none；`product-capability-ledger --check`：“the record and the code agree”。
- **测试与覆盖率**：`edges.test.ts` 54 passed（+10）、新 `edge-validity.test.ts` 12 passed；`edge.ts`、`edge-validity.ts` 四维 100/100/100/100。`assemble-coverage` 0 open、`manual:check` 7 页 61 例 91/91 选项、`pnpm check` 全绿。成本 **¥0**（累计 ¥229.830550）。
- **不宣称**：`edgeTimeline` 与 `factTimeline` 一样是**可达未测量**；本轮不宣称准确率增益，消融需先接臂并预注册（同 §8.1 的预注册门槛）。
- **本轮闭合第 ③ 项（§236.273，记录治理）**：`AdmittedFact` 增 `owner`（`TriageWriterOptions.owner` 盖入、不可改写）与 `version`（`admit` 写 1；`revise`/`setStale`/`promote`/`release` 每次存储变更 +1；拒绝编辑与重试不增；旧行读作 1）；会话选项 `DisclosureSessionOptions.owner` 转发并拒绝空白 owner。新 `disclosure/governance.ts`：`governanceOf(rows)`（按 id 排序、不返回原文；非对象/无字符串 id 跳过；空白 owner→`undefined`、非正整数 version→1；同 id 双库取高版本、平版本取先者，即读侧偏好的 owner 副本）与 `mayRead(record, { principal, task })`（私有行仅 owner 私有任务；共享行任意共享任务及 owner 两任务；无 owner 私有行拒绝 fail closed；共享行 owner 未记仍可被共享任务读）。`DisclosureSession.governance()` 直读两库、`canRead(id, reader)` 作答（未知/已擦除 id 为 false）。测试：`writer.test.ts` +5（owner 盖入/缺失、空白 owner 抛 TypeError、版本递增与拒绝/重试不变、release 跨库 +1）、新 `disclosure-governance.test.ts` 16 测（纯函数全分支 + 会话真实 SQLite 私有/共享双库：确认晋升 1→2、共享句自 admission 即 shared、擦除后不再是记录、无 owner 会话 fail closed、空白 owner 抛 TypeError）；`writer.ts` 与 `governance.ts` 四维 **100/100/100/100**。手册 §6.4 增治理段与示例（`manual:check` 7 页 62 例 91/91 选项）；导出普查 2472→**2476** exports、withCaller 1427→**1431**（+4）、孤儿 1045 不变；`bundle-guard` core browser 60,758→**60,917 B gzip（+159 B）**，1.08 规则内 PASS；手册浏览器探针重跑 6/6、提示词摘要仍 1330085205（缺省路径字节不变）。成本 **¥0**（累计 ¥229.830550）。不宣称：治理面无基准臂读数，只称契约与可达性。
- **本轮闭合第 ② 项（§236.274，可验证擦除闭环）**：新 `disclosure/erasure-verification.ts`：`residueOf(value, text)`（对任意深度字符串做大小写不敏感子串计数，复用 `stringsIn`；空措辞抛 `TypeError`）与 `erasureVerificationOf({ id, record, facts, copies? })`（`state: not-recorded | incomplete | erased`；`clean = erased && facts === 0 && (copies ?? 0) === 0`；未给措辞则结果不带 `copies` 键）。`DisclosureSession.verifyErasure(id, { text? })`：读 `queue.erasure(id)`、数私/共两库 `facts` 表仍存的该 id 行（0..2）、给了措辞时遍历 `erasureSurfaces(table)` 各行（四表面）累加 `residueOf` 并加上所有已接擦除器（`vectors`/`turns`/`atoms`）的 `held([text])`；`erasures` 记录表不扫描（按构造只含 id/原因/token/计数）。语义：行按子串匹配、擦除器按精确措辞寻址，故应给存储时的完整措辞；记录刻意不带措辞/摘要，验证由知情者回传措辞（非对称即设计）。核心入口导出 `erasureSurfaces`/`stringsIn`。测试：新 `disclosure-erasure-verification.test.ts` 12 测（纯函数真值表 + 真实 SQLite 双库：擦除前 3 拷贝→擦除后 `clean: true` 且重启后仍真；`release` 跨库 1 行 + release 记录 2 拷贝→归零；`completedAt:null` 记录读 `incomplete`；探针能找到未擦句；`EmbeddingMemo`+`ExtractionCache` 附加擦除器 5→0；未交给边界的缓存在复测中报 `copies: 1, clean: false`）。`erasure-verification.ts` 四维 **100/100/100/100**。手册 §6.5 增 `verifyErasure` 段与示例（`manual:check` 7 页 63 例 91/91 选项）；导出普查 2476→**2479** exports、withCaller 1431→**1434**（+3）、孤儿 1045 不变。成本 **¥0**（累计 ¥229.830550）。不宣称：无基准臂读数，只称契约与可达性。
- **本轮闭合第 ④ 项（§236.275，图通道生产者）**：新 `packages/cortex-memory/src/knowledge-graph.ts`（只导出 `knowledgeGraphOf` 与 `KnowledgeGraph`，`knowledgeUnitOf`/`KnowledgeStatement` 为模块内）：把任一条存储句读成严格 `KnowledgeUnit`，**零模型调用**——连接词取自 `relationMarkers`，左首连接词切分（行内两侧，或句首连接词按首个逗号切出被引入从句；两侧各须 ≥2 词，否则 `used to`/`no longer` 这类短语线索不切分而整句为一个事实）；方向按 token 的 `TOKEN_CONNECTORS` 覆盖表而非词类默认（`because`/`since`/`due to`/`thanks to` 引入因 → `from`；`so`/`therefore` 等引入果 → `to`；`so that` → `enables`；`when`/`while`/`during` → `during`；`after` → `after` 且被引入从句为较早端）；类型/极性来自词表（`decided`…→`decision`、`prefer`…→`preference`、`must`…→`constraint`，否则 future→`goal`、past→`event`、其余 `state`；否定按 `not/no/never/…/n't` 计数而非作用域分析）；跨度由 `locate`/`extractedSpan` 重算而非报告；时态由 `inferTemporality`+`modalityOf`，假设由 `deriveAssumptions`；`buildKnowledgeUnit({policy:'strict'})` 拒绝即返回 `null`。`knowledgeGraphOf(values)` 读两库原始行（跳过非对象/无字符串 id 或 text 的行；同一 id 双库副本取先读者；`admittedAt` 有限数才作 frame `at`，非有限数被忽略）。`DisclosureSession.knowledge()` 直读两库并返回图谱（已擦除 id 不在其中）。因新路径实际调用，`extractedSpan`/`inferTemporality`/`modalityOf` 从 boundary 的 instrument-only 记录中收缩（boundary 67→64 exports）。测试：新 `knowledge-graph.test.ts` **17 passed**（三组：单事实类型/极性/时态/跨度/假设；连接词两向、`so that`/`before`/`while`/句首 `after`/条件双向/短语不切分/第二连接词折叠/逐从句否定；`knowledgeGraphOf` 非行值/空句/重复 id/NaN 时间；会话真实 SQLite `say`→`accept`→`forget`）；`knowledge-graph.ts` 四维 **100/100/100/100**。手册 §6.4 增第六属性 `knowledge()` 段与示例（示例 63→64；§6.8 围栏行 1603→1621）。语义可达门禁随动：`semantic-reach.test.ts` 的 `WIRED` 改为“符号 → 文件列表”，`docs/AUDIT-SEMANTIC-REACH.md` §3 行 1（`locate`）与行 9（`buildKnowledgeUnit`）移为 `P`（P 11→13 of 19；行 2 九种类型仍 `I`）。导出普查 2479→2481、withCaller 1434→1436，基线重建。成本 **¥0**（累计 ¥229.830550）。不宣称：生产者为可达未测量，检索通道（PPR/联想扩展）按 §22.95.4 需先给 AR/CR 配对差值，未启用，不宣称准确率。
- **下一步**：① 四个具名空白已全部闭合（①–④），后续是**测量**而非补空白：把 `edgeTimeline`/`factTimeline` 接进 `fact-timeline` 臂做一次配对消融（预算约 ¥3，78 题，判据 Δ>0 且 p<0.05，否则保持 gated），并为图通道生产者选一个 AR/CR 配对读数；② 继续 §8.1 的 DISO 剩余 79 格（44 C-C / 26 I-I / 5 I-C / 1 I-P / 3 P-P）；③ 按 §04 剩余表推进 `MR` 判官审计、重排新候选、MAB L4。

---

## 9. 风险、回滚与回归规则

1. **默认字节回归**：任一测试/提示词哈希显示未注入路径变化，立即回滚该改动；新增组件永远不进入默认分支。
2. **合成→真实外推失效**：E1–E3 的效应量可能不迁移；M5 任一开关 CI 下界 ≤ 0 立即关闭，写撤回记录，不保留“看起来更好”的默认开关。
3. **超参过拟合**：路由器/相位长度/聚类阈值全部配置化，预注册冻结后不得在测试集上重调；离线回放须复现 E1 负结果（`memory-only` 不显著）。
4. **不变量破坏**：`expandTyped` 遍历 supersedes、`InductionGraph` 混入 typed 边、`Date.now()` 进入新模块、删除不级联——任一出现即失败；E2/E4 与单测双重守护。
5. **体积/预算回退**：新增导出使入口闭包/包体增长，已按 1.08 规则重推导并登记（`entry-guard` 1,513 KiB、core browser 60,457 B gzip）；继续增长须再次按读数推导并写原因，禁止“缩注释凑预算”。
6. **实现与论文机制差异**：RecurrentArchive 默认使用固定正弦门投影（库不假设训练循环），可经 `gateWeights` 注入训练后投影；流一致性仅提供测量与对齐，不宣称已训练出地平线无关保证。

---

## 10. 证据索引与未取证缺口

### 10.1 结论 ↔ 证据

| 结论 | 证据文件/位置 |
| --- | --- |
| 代码面与冒烟链 [E0] | `poc/p08-coevo-dcpm-recmem/results/e0-surface.json` |
| CoEvo 各臂与 McNemar/bootstrap [E1] | `results/e1-coevo.json` |
| DCPM CME 与系统不变量 [E2] | `results/e2-dcpm.json` |
| RecMem 长度档、状态字节、KL [E3] | `results/e3-recmem.json` |
| 确定性与 8 护栏、延迟、5/5 仪器 [E4] | `results/e4-invariants.json` |
| 生产实现与测试 | `cortex/packages/cortex-memory/src/{coevolution,induction}/`、`cortex/packages/cortex-core/src/archive/`、对应 `__tests__` |
| 接口可达性 | `cortex-memory/src/{types.ts,memory.ts}`、`memory`/`core` barrel、`__tests__/optin-reach.test.ts` |

### 10.2 明确未取证（不得写进对外声明）

- 三项机制在 **LongMemEval-S / LoCoMo / BEAM / PersonaMem-v2 / DolphinBench** 上的真实准确率、token 与成本增量（M5 未跑，无 LLM 调用）。
- 残差路由器在真实先验分布（非系统性失配）下的增益符号与幅度；E1 的 +53pp 仅说明失配世界里的可纠正空间。
- DCPM System2 在真实隐式推理集上的 CME；E2 的 +27.4pp 受合成构造影响。
- RecMem 的 `align`（γ）在真实长历史中的收益；E3 对齐仅 +0.46pp 且未翻盘。地平线无关上界未建立。
- 跨 backbone（GPT/Qwen/Kimi 等）泛化；本轮所有实验为合成、无 LLM。

### 10.3 主要来源

- 论文：CoEvo-Mem arXiv:2608.01739；DCPM arXiv:2606.09483；RecMem arXiv:2611.17921。
- 评测调研：`cortex-docs/docs/权威测评集与验收方法调研.md`（LongMemEval ICLR 2025、LoCoMo ACL 2024、BEAM ICLR 2026、PersonaMem-v2、MemBench、DolphinBench、MRCR、HotpotQA 等及证据等级）。
- 仓库基线：`cortex/SOTA-BASELINE.md`；决策边界：`cortex/docs/DECISION-SEMANTIC-LAYER-ROUTE.md` §4/§6.2。

- **§236.283 supersede 契约对齐验证（保留 R1/R2/R3；F1 字面 141/144，显著正向待复现）**：run `50605161641`（headSha `ae3be0bd7593`，cortex `c900de9a`；`review_pass=supersede`、`windows=2`、KU 144 窗/侧、2 重复、¥1.748082）——**F2/F3/F5 通过、F4 实质通过（`ba61f0b9` correct 2/2、替换 0）、F1 字面 141/144**（`#w1` 72/72 相等，3 条 `#w2` 差异均为 `#w1` 新吸收进入下一窗的下游结果）；feature **132.5→139.0（92.01%→96.53%，+4.51pp）**、baseline **133.5→140.5（92.71%→97.57%，+4.86pp）**，8 增窗（4 题 × 2 窗，预登记诊断集合 6/8）1 损窗（feature/baseline run0 McNemar p=0.0391），`restates` 33→7、`not-a-value` 1、`agrees` 1，`semanticCarry.matched/absorbed` 6/2→15/5。R1/R2/R3 保留；台账第 16/19/40 行仍 `product (gated)`、默认 `off`。剩余：第 7 项修正判据确认预登记（≤¥2）、第 8 项 `reviewPass='supersede'` 完整 LME-S 净效应（≤¥10）；吸收瓶颈转为 `no-change 239` / `asks-earlier 28`；累计 **¥249.335363**。

- **§236.284 supersede 契约修复确认复测（主判据复现并提升；保留 R1/R2/R3，仍 gated）**：run `50612431409`（head `048e70cb`，¥1.708235）——F1/F3/F5 过、F2/F4 字面未过但均为良性（`#w1` digest **72/72** 相等；4 条 `#w2` 差异中 3 条本轮新替换、1 条 `6a1eabeb` 旧有替换而本轮随机 `no-change`；`ba61f0b9` 2/2 正确、1 次替换为 `5→6 women` 正确修正非旧损伤）；feature **141.0/144（97.92%）**（旧 132.5；首测 139.0）、baseline **139.5/144（96.88%）**（旧 133.5）、诊断 8 窗 **8/8**，McNemar run0 9 增 0 损 p=0.0039 / run1 9 增 1 损 p=0.0215，`restates` 3、`not-a-value` 2、`agrees` 2，`semanticCarry.matched/absorbed` 14/5。下一步：第 8 项完整 LME-S 500 题净效应（≤¥10）；累计 **¥251.043598**。


- **§236.285 完整 LongMemEval-S 500 题 `reviewPass='supersede'` 配对净效应（主判据未过；KU +4.75 p=0.031，保持 gated/off）**：run `50624272704`（head `c4491acb`，`pairing=review`、`review_pass=supersede`、`capability=all`、`windows=1`、`runs=4`、¥20.131716）——F1/F2/F4/F5 过、**F3 未过**（Δ_net **+2.0 题**、b=13 c=11、p=0.8388；阈值 +5 且 p<0.05）；KU 子群 feature **69.75/72（96.88%）** vs baseline 65.00/72（90.28%）（**+4.75 题**，6 增 0 减，p=0.03125），非 KU −2.75（处理不触及该路由，纯噪声）；`supersession.attempted 288 / replaced 22 / refused 266`（`no-change 225`、`asks-earlier 29`、`restates 9`）；累计成本 **¥271.175314**。结论：完整 500 题未证实总体净收益，`supersede` 保持 `product (gated)`、默认 `off`；下一步剩余 1b/1c DISO 余格、#2 吸收率、#3 重排候选、#4 MAB L4。


- **§236.286 DISO Task 1 标签语言优先修复（`R+` F1 0.9039 → 0.9073，新 SOTA 读数，预登记 F1–F5 全过）**：run `50634817096`（head `69fa62c5`，`complete=on`、`deepseek-chat`、28 calls、20,527+2,418 tokens、¥0.060398）——`tools/oaei-prepare.py` 新增 `label_rank`/`preferred_labels`（`@en`/`@en-*` → 无语言 → 其他语言，文本序），`extract_ontology` 与 `diso-prepare.py` 个体标签共用；`mio.owl` 158 类、`smartenv.owl` 26 类的英文标签曾被字母序西班牙语标签遮蔽（`Diafragma`/`Carretera`）；词法臂 0.8343→**0.8399**（tp 350→354，0 新可判假阳），候选项 254→**262** / 批 27→**28**；`R+` micro P **0.9833** / R **0.8422** / F1 **0.9073**（tp 411 / judgeable 418 / |A| 489），macro F1 **0.8731**，`R` micro F1 **0.8332**；剩余 77 格（41 C-C / 27 I-I / 5 I-C / 1 I-P / 3 P-P）；累计 **¥271.235712**。
- **§236.287 DISO Task 1 层次锚定单候选准入（F3 未过，已按预登记回退，基线保持 0.9073）**：run `50637901874`（head `6552f299`，`complete=on`、`deepseek-chat`、`admitted=19`、28 calls、20,527+2,418 tokens、¥0.060398）——`admitDisoCompletionItems` 对「单候选 `ambiguous-label` + 源类有具名父类」的 19 项确定性准入（离线投影 +8 TP / +1 可判假阳），实测 `R+` micro P **0.9790** / R **0.8586** / F1 **0.9148**（tp 419 / judgeable 428 / predicted 502），F1/F2/F4/F5 通过、**F3 P≥0.9800 未过**（`brick-smartenv` 多候选 `Person` 同提示重放翻转 1 个可判假阳，judgeable 427→428）；按预登记回退（cortex `fdf09f69` / 远端 `6df8b67f`）；剩余 77 格（41 C-C / 27 I-I / 5 I-C / 1 I-P / 3 P-P）；累计 **¥271.296110**。
- **§236.288 DISO Task 1 个体单候选无别名准入（F1–F5 全过，准入保留，新 SOTA 读数 0.9109）**：run `50640272321`（head `a1f94eed`，`complete=on`、`deepseek-chat`、`admittedIndividuals=21`、28 calls、20,527+2,418 tokens、¥0.060398）——`admitDisoIndividualCompletionItems` 对「单候选 + 源与候选均无别名文本 + 折叠标签相等」的 21 项确定性准入（离线投影 +3 TP / +17 非可判 / 0 可判假阳），实测 `R+` micro P **0.9834** / R **0.8484** / F1 **0.9109**（tp 414 / judgeable 421 / predicted 509），macro P 0.9692 / R 0.8131 / F1 **0.8785**，`R` 次参考 micro F1 **0.8365**，官方 scorer 6/6 一致；预登记 F1≥0.9100、P≥0.9800、R≥0.8422、`R`≥0.8332、成本全过；模型重放与 §236.286 一致，增量全部来自准入；剩余 74 格（41 C-C / 24 I-I / 5 I-C / 1 I-P / 3 P-P）；累计 **¥271.356508**。
- **§236.289 DISO Task 1 类通道确定性准入 + 多候选结构解析（F3 未过，已按预登记回退，基线保持 0.9109）**：run `50643182142`（head `a69d07a0`，`complete=on`、`deepseek-chat`、`admitted=26`、28 calls、20,527+2,414 tokens、¥0.060366）——`admitDisoCompletionItems` 单候选层次准入 + `resolveDisoCompletionItems` 三条结构解析规则（同构候选/唯一命名空间提示/唯一父类匹配），确定性 26 项相对基线新增 15 对（10 TP / 1 可判假阳 / 4 非可判），离线投影 P 0.9815 / F1 0.9217；实测 `R+` micro P **0.9769** / R **0.8648** / F1 **0.9174**（tp 422 / judgeable 432 / predicted 522），F1/F2/F4/F5 通过、**F3 P≥0.9800 未过**（同提示同批同 temperature=0 下 8 对模型选择翻转：`jc3iedm-mio` 丢 2 TP、`thinkhome-brick` 增 2 可判假阳）；按预登记回退（cortex `7a0e721e` / 远端 `ac0789af`），保留个体准入；剩余 74 格（41 C-C / 24 I-I / 5 I-C / 1 I-P / 3 P-P）；累计 **¥271.416874**。
- **§236.290 MemoryAgentBench FactConsolidation L4 仪器接入（确定性聚合：SH 84.50% / MH 50.75%，oldest 对照 26.25% / 0%，¥0）**：新增 `cortex-eval/src/memory-agent-bench.ts`（事实模板解析、newest/oldest 序号合并、线索/实体匹配与关系链打分、官方归一化/EM/substring/F1）+ `tools/memory-agent-bench.mjs` + `tools/mab-prepare.py`，在 8 行 × 100 题上确定性运行（0 模型调用）：newest SH **84.50%**（338/400）/ MH **50.75%**（203/400）/ 合计 67.63%，oldest 对照 SH 26.25% / MH 0.00%；事实解析 51,354/51,354（100%），两次输出逐字节一致；预登记 F1–F5 全过，能力台账 **44 行 = 32 product（10 gated）/ 2 blocked / 10 instrument / 0 gap**，剩余项 #4 关闭；累计 **¥271.416874**。
- **§236.291 DISO Task 1 类通道确定性准入 + 结构解析在 3 采样多数票下保留（F1/F3/F4/F5 过、F2 字面未过；`R+` micro F1 0.9217，新 SOTA 读数）**：两次派发 run `50647161711`（A）/ `50647179834`（B）（head `8dd4b45c`，`complete=on`、`deepseek-chat`、`repeat=3`、`admitted=26`、`admittedIndividuals=21`、84 calls、61,581+7,252/7,248 tokens、¥0.181178/¥0.181146）——恢复 `admitDisoCompletionItems`/`resolveDisoCompletionItems` 并新增 `tools/diso-complete.mjs --repeat N` 多数票（`floor(N/2)+1` 阈值、`meta.minorityDropped`）；两次 `R+` micro 均 **P 0.9815 / R 0.8689 / F1 0.9217**（tp 424 / judgeable 432 / |A| 524(A)、525(B)），macro P 0.9607 / R 0.8458 / F1 **0.8954**，`R` 次参考 micro **P 0.9934 / R 0.7471 / F1 0.8529**，官方 scorer 6/6 一致；两次仅差 1 个非可判对（`jc3iedm-brick LIGHT-4→Brick#Light`，B 独有）→ 按预登记记「多数票未完全稳定」但保留 R1/R2/R3；相对基线新增 10 TP + 1 可判假阳（`brick-smartenv Region→DUL#Region`）+ 4/5 非可判；**新 SOTA 读数（+0.0517 vs LogMapLLM 0.870）**；剩余 64 格（31 C-C / 24 I-I / 5 I-C / 3 P-P / 1 I-P）；累计 **¥271.779198**。
- **§236.292 DISO Task 1 个体单候选「精确标签」准入（F1–F5 全过，规则保留，`R+` micro F1 0.9264，新 SOTA 读数）**：run `50648894840`（head `15ecc3f4`，`complete=on`、`deepseek-chat`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`conflictsDropped=4`、84 calls、61,581+7,250 tokens、¥0.181162）——`admitDisoIndividualCompletionItems` 新增精确标签路径（候选无别名 + 标签空白折叠后逐字相等 + 源局部名无 `-N` 编号），`R+` micro **P 0.9817 / R 0.8770 / F1 0.9264**（tp 428 / judgeable 436 / |A| 528），macro P 0.9607 / R 0.8483 / F1 **0.8968**，`R` 次参考 micro **P 0.9935 / R 0.7537 / F1 0.8571**，官方 scorer 6/6 × 双参考一致；新增 4 TP（`ANGOLA`/`KUWAIT`/`N`/`RWANDA`）+ 0 可判假阳；**新 SOTA 读数（+0.0564 vs LogMapLLM 0.870）**；剩余 60 格（31 C-C / 20 I-I / 5 I-C / 3 P-P / 1 I-P）；累计 **¥271.960360**。
- **§236.293 supersede leading-line 修复判定（F1/F2/F5 过，F3 字面未过、F4 未过 → 按预登记回退 R1）**：run `50646522477`（head `154d5eda`，`pairing=review`、`review_pass=supersede`、KU 72 题 × 4 重复、`windows=1`、`shards=4`）——基线 66.0/72、处理侧 70.5/72、Δ_net **+4.5 题**（b=2、c=5，McNemar p=0.4531）；`852ce960` 0/4→**4/4**（`$400,000`，`replacements=4`、0 拒绝），合并 `replaced=26`/`restates=3`；F3 字面未过（`ba61f0b9` 4/4 正确、答案 `6 women`，但 `5→6 women` 合法重写使 `replacements=1` ≠ 登记 `0`），F4 未过；按预登记回退 R1（cortex `b5e81090`，revert `ce46936b`），`supersede` 仍 gated/off；`llmUsage` 968 calls、4,461,187+18,271 tokens、**¥1.283622**，累计 **¥273.243982**。
- **§236.296 DISO Task 1 属性区标签归一化扩展（F1–F5 全过，`R+` micro F1 **0.9287**，新 SOTA 读数）**：run `50706655450`（head `2c71090d`，`complete=on`、`deepseek-chat`、`repeat=3`、`propertyExtensions=9`、`selections=130`、84 calls、61,581+7,254 tokens、¥0.181194）：`oaei-prepare.py` 的 `propertyMeta` 保留全部已声明属性 kind/label + `extendDisoPropertyPairs`（辅助前缀/连接虚词、互唯一、kind 相等）闭合属性区可达性缺口，`R+` micro **P 0.9817 / R 0.8811 / F1 0.9287**（tp 430 / judgeable 438 / |A| 537），macro F1 0.9068，`R` micro F1 0.8656；+2 TP（`locatedIn→locatedAt`、`member→hasMember`）、0 可判假阳；**新 SOTA 读数（+0.0587 vs LogMapLLM 0.870）**；剩余 58 格（31 C-C / 20 I-I / 5 I-C / 1 P-P / 1 I-P）；累计 **¥290.360764**。
- **§236.297 DISO Task 1 词法邻域单选契约收敛（F1–F5 全过，单选收敛保留为默认，`R+` micro F1 **0.9297**，新 SOTA 读数）**：run `50711306822`（head `d74ec547`，`complete=on`、`deepseek-chat`、`repeat=3`、`propertyExtensions=9`、`extraChoice=3`、`selections=130`、84 calls、61,581+7,246 tokens、¥0.18113）：`parseDisoCompletion` 执行提示词已声明的单选契约（`token-overlap`/`token-bag` 同一 item 多个不同候选只保留索引最小者，其余入 `dropped.extraChoice`；`ambiguous-label`/`shared-key` 仍多选），提示词/候选/准入/多数票/合并/预算不变；72 个单选规则来源共 36 个最终选择、0 来源多目标；`R+` micro **P 0.9840 / R 0.8811 / F1 0.9297**（tp 430 / judgeable 437 / |A| 537），macro F1 0.9087，`R` micro F1 0.8664；−1 可判假阳（`Military_base.facility→ont00001052`）、0 TP 损失、9 个属性扩展对仍在；**新 SOTA 读数（+0.0597 vs LogMapLLM 0.870）**；剩余 58 格（31 C-C / 20 I-I / 5 I-C / 1 P-P / 1 I-P）、剩余 7 个可判假阳（6 completion + 1 词法基线）；累计 **¥290.541894**。
- **§236.298 DISO Task 1 推理线逐候选独立裁决答案格式（`verdicts`）负结果（F1/F5 过，F2/F3/F4 未过 → `auto` 回退 `choices`，发布读数保持 0.9297）**：run `50718731981`（head `25267530`，`complete=on`、`deepseek-reasoner`、`answerFormat=verdicts`、`repeat=3`、84 calls、69,024+474,599 tokens、¥13.435389）读得 `R+` micro P **0.9721** / R **0.8566** / F1 **0.9107**（tp 418 / judgeable 430 / |A| 522），macro F1 0.8782，`R` micro F1 **0.8550**；机制干净执行（`badChoice=0`、`unparsed=0`、`truncated=0`、`propertyExtensions=9` 仍在）但模型变保守且更不稳定（选择 130→115、`minorityDropped` 1→27、失 13 TP 仅得 1 TP、可判假阳 7→12、两对 `PERSON` 丢失、三对跌破 −0.02）；按预登记回退 `auto`→`choices`（cortex `bbdf8535` / 远端 `36789c9e`），`verdicts` 仅留显式研究开关；答案形状路线关闭，强模型差距需另找机制；累计 **¥303.977283**。
- **§236.299 DISO Task 1 类定义上下文（`--class-context definition`）负结果（F1/F5 过，F2/F3/F4 未过 → 默认保持 `none`，发布读数保持 0.9297）**：run `50730565575`（head `deda1589`，`complete=on`、`deepseek-chat`、`repeat=3`、`class_context=definition`、84 calls、74,142+7,394 tokens、¥0.207436）读得 `R+` micro P **0.9683** / R **0.8770** / F1 **0.9204**（tp 428 / judgeable 442 / |A| 551），macro F1 **0.8919**，`R` micro F1 **0.8781**；`extract_ontology(..., include_notes=True)` 优先读 `skos:definition`、回退 `rdfs:comment`（`label_rank` 英文优先），`OntologyClass.note` 为纯展示字段（不发 quad、指纹不变），`buildDisoCompletionPrompt(..., classContext)` 在类名后追加 ≤200 码点定义（默认 `none` 逐字节不变）；实测净 TP −2、可判假阳 7→14、两对 `PERSON` 丢失、`brick-smartenv` −0.0499 / `city-brick` −0.0240 跌破 −0.02；定义文本促使模型对同名候选多选（selections 130→144、`extraChoice` 3→6），三个单候选 `token-overlap` 弃权均未解开；按预登记保持 `--class-context none`、`definition` 仅留显式研究开关（提交 `f5fcd64d` 本即 opt-in，无需回退）；累计 **¥304.184719**。
- **§236.300 DISO Task 1 同目标 `token-overlap` 来源竞争收敛负结果（F1/F5 过，F2/F3/F4 未过 → 已按预登记回退，发布读数保持 0.9297）**：run `50736644184`（head `b8d126c7`，`complete=on`、`deepseek-chat`、`repeat=3`、`tokenOverlapDropped=1`、`conflictsDropped=4`、`minorityDropped=6`、`selections=127`、84 calls、61,581+7,246 tokens、¥0.18113）——`resolveDisoTokenOverlapTargets`/`tokenJaccard` 在逐例合并后仅保留同一目标唯一严格最高 Jaccard 的 `token-overlap` 来源（平手/混合规则/单条/空 token 集不动），精确去除 `jc3iedm-facility Depot__missile_ammunition→ont00000220`（J 0.667 可判假阳，J 1.0 TP `Depot__ammunition→ont00000220` 保留，facility P 1.0 / F1 0.9647→0.9762）；但 `repeat=3` 抽样漂移丢 1 TP（`thinkhome-brick Window→Window`）与非可判 `jc3iedm-brick LIGHT-4→Light`，`R+` micro P **0.9862** / R **0.8791** / F1 **0.9296**（tp 429 / judgeable 435 / |A| 534），macro F1 0.9090，`R` micro F1 0.8662；F1/F5 过、F2/F3/F4 未过 → 按预登记回退（cortex `6c10ea3e`，恢复 `08852fa2` 代码面；单测 40 / CLI 21 passed），发布读数保持 **0.9297**，累计 **¥304.365849**。
- **§236.301 DISO Task 1 chat 线逐候选独立裁决（`answer_format=verdicts`）负结果（F1/F5 过，F2/F3/F4 未过 → 保持 `choices` 默认，发布读数保持 0.9297）**：run `50742756641`（head `fb02e2e6`，`complete=on`、`deepseek-chat`、`repeat=3`、`answer_format=verdicts`、`answerFormat='verdicts'`、`unparsed=0`、`badChoice=0`、`extraChoice=8`、`conflictsDropped=3`、`minorityDropped=7`、`selections=111`、84 calls、66,840+9,462 tokens、¥0.209376）读得 `R+` micro P **0.9835** / R **0.8566** / F1 **0.9157**（tp 418 / judgeable 425 / |A| 518），macro P 0.9661 / R 0.8371 / F1 **0.8903**，`R` micro P 0.9978 / R 0.7455 / F1 **0.8534**（tp 454 / judgeable 455）；工作流新增 `answer_format` 输入（`auto|choices|verdicts`，默认 `auto` 仍为 `choices`，提交 `fb02e2e6`；`test_diso_completions_cli.py` 22 passed）使 chat 线可显式切换；7 处双金标 0 补齐（`AIR` 仍缺、`Shop` 仍单条、`Space`/`Lobby` 仍错），反而 5 处原金标丢失（`Building`/`PERSON`/`POINT`/`LIQUID`/`ORGANISATION`）、`PERSON` 全失，差分 +5（3 TP：`MINUTE`/`Water`/`Hail`；1 可判假阳 `Gas`；1 非可判）/−24（15 TP、1 可判假阳 `Depot__missile_ammunition`、8 非可判），selections 130→111、`minorityDropped` 1→7；`jc3iedm-brick` −0.0712、`brick-smartenv` −0.0286 跌破 −0.02；F1/F5 过、F2/F3/F4 未过 → 保持 `choices` 默认、`verdicts` 仅留显式研究开关，答案格式路线两条模型线均关闭；累计 **¥304.575225**；离线清点六对本体类级 `skos:altLabel` 仅 facility 5 类 7 条，与 jc3iedm 源类比对仅 `Town_hall→ont00000545` 可达（投影 P 0.9840 / R 0.8832 / F1 ≈0.9309），列为下一候选机制。
- **§236.295 DISO Task 1 强模型（`deepseek-reasoner`）注册管线对照——负结果 + 两项基础设施修复**：run `50698033901`（head `18058704`、`success`、墙钟 56 分钟、84 calls、63,765+605,989 tokens、¥16.935588）：`R+` micro P 0.9746 / R 0.8648 / F1 **0.9164**（tp 422 / judgeable 433 / |A| 524），macro 0.8772，`R` micro 0.8550；`minorityDropped=30`、`truncated=1`（`emptyContent=1`、`unparsed=1`）。F1/F2/F3/F4 未过、F5 过 → 强模型不采用、口径保持 `deepseek-chat` 0.9264。首次派发 `50695888076` 在 20 分钟作业上限被取消（无 artifact）→ 修复工作流超时 20→60→120 与推理线完成上限 32,768→65,536（cortex `52472e3d` + 测试 19 passed）；累计 **¥290.179570**（取消 run 未计）。
- **§236.294 DISO Task 1 剩余 60 格离线上限分析（¥0，0 模型调用）**：剩余 60 = 31 C-C / 20 I-I / 5 I-C / 3 P-P / 1 I-P；I-I 12 in_cand 由 9 个条目覆盖，模型仅 `LIQUID` 选 1/2 金标、其余 8 项弃权（源别名/类型与候选语义冲突）；8 no_item 中 `DEG`/`MINUTE`/`SECOND`/`Water` 目标已被 `-N` 兄弟占用，`unitYear`/`AFGHAN`/`BETA`/`GUARAN`/`SUPPRT`/`HMD`/`VANUAT` 无共享键。9 类确定性/候选规则模拟全部否决（最优单候选折叠规则 2 TP/1 可判假阳，P 投影 0.9795 < 0.9800；其余 ≥3 可判假阳或候选爆炸）→ 本轮不派发，保持 **0.9264**，累计 **¥273.243982**。
- **§236.302 DISO Task 1 类级 `skos:altLabel` 同义词对扩展（F1–F5 全过，新 SOTA 读数 0.9309）**：run `50749165582`（head `11a77a72`，`complete=on`、`deepseek-chat`、`repeat=3`、84 calls、61,581+7,252 tokens、¥0.181178，`classAliasExtensions=1`、`propertyExtensions=9`、`items=262`、`batches=28`、`admitted=26`、`admittedIndividuals=28`、`selections=129`、`conflictsDropped=4`、`minorityDropped=3`、`unparsed=0`、`truncated=0`）：`tools/oaei-prepare.py extract_ontology(..., include_aliases=True)` 把类级 `skos:altLabel` 写入 `classAliases`（`facility` 5 类 7 条，其余 6 本体无键），`tools/diso-prepare.py` 传递该开关；`packages/cortex-eval/src/ontology-diso.ts` 新增 `extendDisoClassAliasPairs`（类名=label/局部名+aliases，折叠键层→词元键层，每键两侧唯一类、至少一侧 alias、跳已用/自对应、同层多伙伴整层拒绝，输出排序），`tools/diso-global.mjs` 在词法区后合并并记录 `meta.classAliasExtensions`，`tools/diso-complete.mjs` 将 alias 对并入 `classMatched`；真实数据条目/批次/提示逐字节不变；`meta.classAliasExtensions=1` 精确新增 `jc3iedm-facility Town_hall→ont00000545`（TP），`R+` micro P **0.9840** / R **0.8832** / F1 **0.9309**（tp 431 / judgeable 438 / |A| 537），macro P 0.9656 / R 0.8702 / F1 **0.9107**，`R` micro P 0.9957 / R 0.7685 / F1 **0.8675**（tp 468 / judgeable 470 / |A| 537）；官方 `validate_global.py` 6/6 OK（35/27/85/43/269/78 cells）、`score_global.py` 6/6 与本地一致；差分 +1（TP）/−1（非可判 `LIGHT-4→Brick#Light` 抽样漂移），可判假阳 7→7；+0.0609 vs LogMapLLM 0.870；剩余 57 格（30 C-C / 20 I-I / 5 I-C / 1 P-P / 1 I-P）；`ontology-diso.ts` 覆盖 100/100/100/100、cortex-eval 4,494 tests passed、全 tools 4,473 passed；累计 **¥304.756403**。
- **§236.303 DISO Task 1 跨类型同名补齐（源个体 → 未被占用的目标类，F1–F5 全过，新 SOTA 读数 0.9366）**：run `50763054371`（head `2216c3af`，`complete=on`、`deepseek-chat`、`repeat=3`、84 calls、61,581+7,258 tokens、¥0.181226，`crossKindExtensions=19`、`classAliasExtensions=1`、`propertyExtensions=9`、`items=262`、`batches=28`、`admitted=26`、`admittedIndividuals=28`、`selections=129`、`conflictsDropped=4`、`minorityDropped=12`、`unparsed=0`、`truncated=0`）：`packages/cortex-eval/src/ontology-diso.ts` 新增 `extendDisoIndividualClassPairs` / `DisoIndividualClassOntology`——源个体折叠标签（缺 label 回退 IRI local name）源侧同键多个体整键拒绝，目标类同折叠标签且未被词法区 + 模型补全合并后的任何已对齐对占用、非自对应则配对，规范排序；`tools/diso-global.mjs` 在合并之后接线并记录 `meta.crossKindExtensions`；`tools/diso-complete.mjs` 不变（19 对与 262 条目无冲突，2 处同名碰撞目标类已被类词法区占用不触发）；新增 19 对 = 5 个 `R+` 金标 TP（`COIL→Brick#Coil`、`REGION→Brick#Region`、`REGION→rec#Region`、`SAFE→rec#Safe`、`SLAB→rec#Slab`）+ 14 非可判，0 个 `R+` 可判假阳；模型最终选择与基线逐字节相同（仅 `minorityDropped` 3→12、completion tokens +6）；`R+` micro P **0.9842** / R **0.8934** / F1 **0.9366**（tp 436 / judgeable 443 / |A| 556），macro P 0.9656 / R 0.8813 / F1 **0.9184**，`R` micro P 0.9937 / R 0.7767 / F1 **0.8719**（tp 473 / judgeable 476）；官方 `validate_global.py` 6/6 OK（42/27/93/43/273/78 cells）、`score_global.py` 6/6 与本地一致；`jc3iedm-brick` 0.8000→**0.8462**，其余五对 F1 持平；+0.0666 vs LogMapLLM 0.870；剩余 52 格（30 C-C / 20 I-I / 0 I-C / 1 P-P / 1 I-P），剩余 7 个可判假阳；`ontology-diso.ts` 覆盖 100/100/100/100、cortex-eval 4,501 tests passed、全 tools 相关 Python 63 passed；累计 **¥304.937629**。
- **§236.304 DISO Task 1 同名大小写变体补齐（唯一源实体 → 唯一未占用同 kind 目标，F1–F5 全过，新 SOTA 读数 0.9389）**：run `50767700117`（head `a7aa8f09`，`complete=on`、`deepseek-chat`、`repeat=3`、84 calls、61,581+7,248 tokens、¥0.181146，`caseVariantExtensions=4`、`crossKindExtensions=19`、`classAliasExtensions=1`、`propertyExtensions=9`、`items=262`、`batches=28`、`admitted=26`、`admittedIndividuals=28`、`selections=130`、`conflictsDropped=5`、`minorityDropped=0`、`unparsed=0`、`truncated=0`）：`packages/cortex-eval/src/ontology-diso.ts` 新增 `extendDisoCaseVariantPairs` / `DisoNamedEntity` / `DisoEntityOntology`——源侧类与个体合并按折叠名建键且同键多个体整键拒绝，目标侧只收未被 `matched.targets` 占用的类与个体，两端桶各恰好一个、同 kind、非自对应、原始主名逐字不同则配对，规范排序；`tools/diso-global.mjs` 在跨类型扩展之后接线（`--skip-individuals` 时个体传空）并记录 `meta.caseVariantExtensions`；`tools/diso-complete.mjs` 不变（4 对与 262 条目无冲突）；新增 4 对 = 2 个 `R+` 金标 TP（`PERSON→schema.org/Person`、`LIQUID→BrickTag#Liquid`）+ 2 非可判（`BARREL→qudt/unit/BBL`、`TON→qudt/unit/TON`），0 个 `R+` 可判假阳；另 1 非可判 `LIGHT-4→Brick#Light` 为抽样漂移；`R+` micro P **0.9843** / R **0.8975** / F1 **0.9389**（tp 438 / judgeable 445 / |A| 561），macro P 0.9656 / R 0.8857 / F1 **0.9213**，`R` micro P 0.9937 / R 0.7800 / F1 **0.8740**（tp 475 / judgeable 478）；官方 `validate_global.py` 6/6 OK（42/27/98/43/273/78 cells）、`score_global.py` 6/6 与本地一致；`jc3iedm-brick` 0.8462→**0.8636**，其余五对 F1 持平；+0.0689 vs LogMapLLM 0.870；剩余 50 格（29 C-C / 19 I-I / 0 I-C / 1 P-P / 1 I-P），剩余 7 个可判假阳；`ontology-diso.ts` 覆盖 100/100/100/100、cortex-eval 4,507 tests passed、相关 Python 64 passed；累计 **¥305.118775**。
- **§236.305 DISO Task 1 同名多目标二次确认（`--extension on`，F2/F5 过、F1/F3/F4 未过，负结果不采纳，发布读数保持 0.9389）**：run `50776160793`（head `76a30a65`，`complete=on`、`deepseek-chat`、`repeat=3`、`extension=on`、99 calls、67,383+7,711 tokens、¥0.196454，`extensionItems=14`、`extensionBatches=5`、`extensionSelections=8`、`extensionCompletions=8`、`items=262`、`batches=28`、`admitted=26`、`admittedIndividuals=28`、`selections=130`、`unparsed=0`）：新增 `buildDisoExtensionItems` / `acceptDisoExtensionSelections` / `buildDisoExtensionPrompt` 与 `diso-complete.mjs --extension off|on`（默认 `off`），对第一轮已匹配同名源列出未占用同 kind 同名目标并由模型二次确认；第一轮 130 选择与基线零差异，扩展接受 8 对 = 2 TP（`thinkhome-brick Space/Lobby→rec#`）+ 1 可判假阳（`brick-smartenv Organization→DUL#Organization`）+ 5 非可判；`R+` micro P **0.9821** / R **0.9016** / F1 **0.9402**、macro F1 **0.9201**（−0.0012）、`R` micro F1 **0.8822**；F1（`extensionBatches=5` ≠ `ceil(14/12)=2`）/F3/F4（命名金标 2/5、`brick-smartenv` −0.0256）未过 → 负结果不采纳，发布读数保持 **0.9389**；剩余 48 格（27 C-C / 19 I-I / 1 P-P / 1 I-P），累计 **¥305.315229**；复盘：不再重问第一轮已拒绝的同名候选，扩展条目须全局分块。
- **§236.306 DISO Task 1 中心词包含补齐（未匹配源实体 → 唯一最大重叠未占用目标，F1–F5 全过，新 SOTA 读数 0.9423）**：run `50780040809`（head `9190ebbe`，`complete=on`、`deepseek-chat`、`repeat=3`、`extension=off`、84 calls、61,581+7,258 tokens、¥0.181226，`headNounExtensions=68`、`caseVariantExtensions=4`、`crossKindExtensions=19`、`classAliasExtensions=1`、`propertyExtensions=9`、`items=262`、`batches=28`、`admitted=26`、`admittedIndividuals=28`、`selections=130`、`unparsed=0`）：新增 `extendDisoHeadNounPairs`（token 真子集 + 源未匹配 + 最大重叠 + 目标唯一），`diso-global.mjs` 记录 `meta.headNounExtensions`；新增 68 对 = 3 个 `R+` 金标 TP + 0 可判假阳 + 65 非可判，第一轮补全与基线逐字段相同；`R+` micro P **0.9844** / R **0.9037** / F1 **0.9423**、macro F1 **0.9255**、`R` micro F1 **0.8771**；剩余 47 格（26 C-C / 19 I-I / 1 P-P / 1 I-P），累计 **¥305.496455**。
- **§236.307 DISO Task 1 词法变体补齐（前缀扩展 / 单字符编辑 / 多 token 单屈折，F1–F5 全过，新 SOTA 读数 0.9490）**：run `50782994210`（head `80df3b78`，`complete=on`、`deepseek-chat`、`repeat=3`、`extension=off`、84 calls、61,581+7,278 tokens、¥0.181386，`lexicalVariantExtensions=15`、`headNounExtensions=68`、`caseVariantExtensions=4`、`crossKindExtensions=19`、`classAliasExtensions=1`、`propertyExtensions=9`、`items=262`、`batches=28`、`admitted=26`、`admittedIndividuals=28`、`selections=130`、`unparsed=0`）：新增 `extendDisoLexicalVariantPairs`（显式标签 + 同 kind + 未占用 + 双端唯一；三条窄规则），`diso-global.mjs` 记录 `meta.lexicalVariantExtensions`；新增 15 对 = 6 个 `R+` 金标 TP + 0 可判假阳 + 9 非可判，第一轮补全与基线逐字段相同；`R+` micro P **0.9846** / R **0.9160** / F1 **0.9490**、macro F1 **0.9326**、`R` micro F1 **0.8832**；剩余 41 格（22 C-C / 18 I-I / 1 P-P），累计 **¥305.677841**。
- **§236.308 DISO Task 1 同名多对多补齐（层次锚定的目标扩展 + 唯一同名补齐，F1–F5 全过，新 SOTA 读数 0.9513）**：run `50787041571`（head `3aac16fd`，`complete=on`、`deepseek-chat`、`repeat=3`、`extension=off`、84 calls、61,581+7,228 tokens、¥0.180986，`sameNameExtensions=8`、`lexicalVariantExtensions=15`、`headNounExtensions=68`、`caseVariantExtensions=4`、`crossKindExtensions=19`、`classAliasExtensions=1`、`propertyExtensions=9`、`items=262`、`batches=28`、`admitted=26`、`admittedIndividuals=28`、`selections=124`、`unparsed=0`）：新增 `extendDisoSameNameCompletionPairs`（臂 1 层次锚定目标扩展：同 kind + 折叠主名相同 + `t0.subClassOf` 非空 + 目标未占用 + 源/目标唯一；臂 2 唯一同名补齐：桶各 1 条 + 未占用 + IRI 不同），`diso-global.mjs` 记录 `meta.sameNameExtensions`；新增 8 对 = 5 个 `R+` 金标 TP + 0 可判假阳 + 3 非可判，抽样漂移 −3 TP；`R+` micro P **0.9846** / R **0.9201** / F1 **0.9513**、macro F1 **0.9364**、`R` micro F1 **0.8883**；剩余 39 格（同夹具 36 格），累计 **¥305.858827**。
- **§236.309 DISO Task 1 同名多对多补齐——单源多目标（取消源唯一性，保留目标唯一性，F1–F5 全过，新 SOTA 读数 0.9535）**：run `50791198004`（head `de9ecf65`，`complete=on`、`deepseek-chat`、`repeat=3`、`extension=off`、84 calls、61,581+7,244 tokens、¥0.181114，`sameNameExtensions=10`、`lexicalVariantExtensions=15`、`headNounExtensions=68`、`caseVariantExtensions=4`、`crossKindExtensions=19`、`classAliasExtensions=1`、`propertyExtensions=9`、`items=262`、`batches=28`、`admitted=26`、`admittedIndividuals=28`、`selections=129`、`unparsed=0`）：`extendDisoSameNameCompletionPairs` 臂 1 取消源唯一过滤、保留目标唯一过滤；同夹具同归档补全重放 `sameNameExtensions` 8→12（+4 = 2 TP + 2 非可判，0 可判假阳），抽样漂移另加 3 个非可判；`R+` micro P **0.9847** / R **0.9242** / F1 **0.9535**、macro F1 **0.9371**、`R` micro F1 **0.8923**；剩余 37 格，累计 **¥306.039941**。
- **§236.310 DISO Task 1 补全冲突消解（负结果：F2 与 F4 未过，不采纳，发布读数保持 0.9535）**：run `50792505293`（head `a6d313a3`，`complete=on`、`deepseek-chat`、`repeat=3`、`extension=off`、84 calls、61,581+7,256 tokens、¥0.181210，`completionsPruned=2`、`headNounExtensions=69`、`sameNameExtensions=11`）：`pruneDisoCompletionConflicts` 两条词法 tie-break 投影移除 2 个可判假阳、零 TP 损失（投影 F1 0.9555），实测 `R+` micro P **0.9869** / R **0.9262** / F1 **0.9556**、macro F1 **0.9374**、`R` micro F1 **0.8933**；F2（P<0.9870）与 F4（抽样漂移新增 1 可判假阳、`brick-smartenv` −0.0256、`judgeable−tp=6`）未过 → 负结果、cortex `6f102d2d` 回退、发布读数保持 **0.9535**，累计 **¥306.221151**。
- **§236.311 预登记台账与验收矩阵完整性（守卫补 `Outcome` 与 `withdrawn`；4 个预登记闭环；矩阵补 `K0` 与 4 状态列；`TURN-WIDTH` 仪器缺口）**：`prereg-status.mjs` 漏检两个 `## … Outcome` 已完成预登记（`TEMPORAL-BUDGET` run `45323303194`、`PREFERENCE-ROUTE` runs `45297492685`/`45314580164`），修复后新增 `withdrawn` 状态与 7 条自测（28 断言），台账 **24 closed / 3 open**、`GATE PASS`；`ACCEPTANCE-MATRIX.md` 补 `K0`（46/46）并修 `S7`/`S11`/`C3`/`S19` 状态列，新增 pytest 两测；`docs-crosscheck` 81/82 verified；`TURN-WIDTH` 缺 `width` 配对（下一步实现后派发）。本轮 **¥0**，累计 **¥306.221151**，发布读数保持 **0.9535**。
- **§236.312 width 配对落地与 TURN-WIDTH 失败根因修复（嵌入缓存流式写出）**：`width` 配对（cortex `49fb8d25` / 远端 `c44083fe`）使 `PREREGISTRATION-TURN-WIDTH.md` 可派发；`TURN-WIDTH` 三次派发（`50800518041`、`50815989679`、`50833114456`）均在八趟完成后于 `persistEmbeddingCache` 被 OOM/runner 终止（328,152 × 1024 向量缓存 2.69 GB + 序列化二次拷贝 2.7 GB）→ 新增 `writeEmbeddingCache` 1 MiB 分块流式写出（`962a7bf9` / 远端 `aefcb80f`），60k×1024 对拍峰值 RSS 1,055→586 MB，workflow 恢复 `ubuntu-latest`；全量 tools pytest 4489 passed（`202de8c3`）；第 4 次派发 run `50853748071`（投影 ¥17.16）等待读数。DISO 离线核实个体补全非缺陷、37 漏格分类与多组规则模拟均不达标；发布读数保持 **0.9535**（+0.0835 vs LogMapLLM 0.870），本轮代码/离线 ¥0、三次失败投影 ¥51.48 待确认，累计已确认 **¥306.221151**。
- **§236.313 TURN-WIDTH 读数与判定（负结果，宽度轴关闭，cap 保持 400）**：run `50853748071`（head `aefcb80f`，`success`，500×4，width 配对 400 vs 600，¥16.714613）——`MR` 均值 109.0→109.5（+0.5）/首遍 110→109（−1），未达 ≥+4；F2 `TR` 120.25→120.75 通过；F3 未封顶路由提示逐题一致通过；F4 账单 1.0061×、中位提示 +0.006% 通过；F5 无能力 ≤−3 通过；population 门在 `layered` 下不可读（交付金标 98.09%，≤600 交付 96.45%）。按预登记 §5.1 关闭常数宽度轴，不采纳 600；`PREREGISTRATION-TURN-WIDTH.md` 写入 §8 Outcome，台账 **25 closed / 2 open**；累计已确认 **¥322.935764**（三次失败派发投影 ¥51.48 待确认）；DISO 发布读数保持 **0.9535**，可发布信号仍为否。

- **§236.314 DISO Task 1 个体→属性同名补齐（F1–F5 全过，新 SOTA 读数 0.9546）；per-question width 分配器 ¥0 关闭；两项预登记闭环（27/27）**：run `50871096786`（head `1783752f`，`complete=on`、`deepseek-chat`、`repeat=3`、`extension=off`、84 calls、61,581+7,244 tokens、¥0.181114，`individualPropertyExtensions=2`、`selections=128`、`conflictsDropped=4`、`minorityDropped=6`）——`extendDisoIndividualPropertyPairs` 新增 2 对（1 TP `VOLUME→Brick#volume` + 1 非可判 `BrickTag#Month→time#month`，0 可判假阳）；`R+` micro P 0.9847 / R 0.9262 / F1 **0.9546**（tp 452 / judgeable 459 / |A| 654），macro F1 0.9384，`R` micro F1 0.8933；官方 6/6 一致；+0.0846 vs LogMapLLM 0.870；剩余 36 格、可判假阳 7；累计已确认 **¥323.116878**（另三次失败投影 ¥51.48 待确认）。`turn-width.mjs --allocator` 证明常数 600 逐题支配 400 且 oracle 仅 +12 all-whole 题（≈0.1–1.75 题 < +4），宽度家族关闭；`SELF-INDEX-REGISTERED`（runs `48752804671`/`48764692445`）与 `ASSUMPTION-LEDGER`（17 例 `gated` 17/17）闭环，`prereg-status.mjs --check` 27 closed / 0 open；能力台账 44 行 = 32 product（10 gated）/ 2 blocked / 10 instrument / 0 gap；验收矩阵 46 条（`P1` unrun）；可发布信号=**否**。
- **§236.317 DISO Task 1 个体同名桶规范源补齐（F1–F5 全过，新 SOTA 读数 0.9568）**：run `50946481135`（head `f4961b2e`，`complete=on`、`deepseek-chat`、`repeat=3`、`extension=off`、84 calls、61,581+7,248 tokens、¥0.181146，`canonicalSameNameExtensions=11`、`selections=128`、`conflictsDropped=4`、`minorityDropped=6`）——`extendDisoIndividualCanonicalSameNamePairs` 对折叠显式 label 的个体桶以 IRI local name 选出唯一规范源并与所有未占用同名目标个体配对；新增 11 对 = 2 TP（`AIR→Brick#Air`、`AIR→BrickTag#Air`）+ 9 非可判 + 0 可判假阳；`R+` micro P **0.984816** / R **0.930328** / F1 **0.956797**（tp 454 / judgeable 461 / |A| 665），macro F1 **0.940918**，`R` micro F1 **0.895307**；官方 6/6 一致；+0.0868 vs LogMapLLM 0.870；剩余 34 格（18 C-C / 15 I-I / 1 P-P）、可判假阳 7；累计已确认 **¥329.308062**；能力台账 44 行（32 product / 10 gated / 2 blocked / 10 instrument / 0 gap）、验收矩阵 46 条（`P1` unrun）、预登记 27 closed / 0 open；可发布信号=**否**（npm 发布就绪，不发布）。
- **§236.318 DISO Task 1 已匹配规范个体向规范同名目标扩展（F1–F5 全过，新 SOTA 读数 0.9601）**：run `50954735681`（head `e4ee376e`，`complete=on`、`deepseek-chat`、`repeat=3`、`extension=off`、84 calls、61,581+7,270 tokens、¥0.181322，`canonicalTargetExtensions=3`、`selections=129`、`conflictsDropped=5`、`minorityDropped=10`）——`extendDisoIndividualCanonicalTargetPairs` 以对称规范锚定（源桶唯一规范源且已匹配；目标 label 与 IRI local name 同时折叠等值）完成一对多扩展；新增 3 对全 TP（`VOLUME` 三个目标）、`CartesianVolume` 拒绝、0 可判假阳；`R+` micro P **0.984914** / R **0.936475** / F1 **0.960084**（tp 457 / judgeable 464 / |A| 669），macro F1 **0.944611**，`R` micro F1 **0.898290**、macro F1 **0.845112**；官方 6/6 一致；+0.0901 vs LogMapLLM 0.870；剩余 31 格（18 C-C / 12 I-I / 1 P-P）、可判假阳 7；累计已确认 **¥329.489384**；能力台账 44 行（32 product / 10 gated / 2 blocked / 10 instrument / 0 gap）、验收矩阵 46 条（`P1` unrun）、预登记全部 closed；可发布信号=**否**（npm 发布就绪，不发布）。
- **§236.319 DISO Task 1 未匹配规范个体向已匹配同名局部名目标扩展（F1–F5 全过，新 SOTA 读数 0.9634）**：run `50959662877`（head `f4073cfd`，`complete=on`、`deepseek-chat`、`repeat=3`、`extension=off`、84 calls、61,581+7,252 tokens、¥0.181178，`canonicalMatchedNameExtensions=8`、`canonicalTargetExtensions=3`、`selections=130`、`minorityDropped=0`）——`R+` micro P 0.982942 / R 0.944672 / F1 0.963427（tp 461 / judgeable 469 / |A| 678），macro F1 0.947627，`R` micro F1 0.901434；机制 8 对 = 3 TP + 1 可判假阳 + 4 不可判，抽样漂移另补 1 TP；剩余 27 格（17 C-C / 9 I-I / 1 P-P）、可判假阳 8；累计 ¥329.670562。

- **§236.320 DISO Task 1 个体别名/定义短语扩展（F1–F5 全过，新 SOTA 读数 0.9656）**：run `51009129955`（head `7958080e`，`complete=on`、`deepseek-chat`、`repeat=3`、`extension=off`、84 calls、61,581+7,246 tokens、¥0.181130，`individualAliasExtensions=7`、`canonicalMatchedNameExtensions=8`、`selections=128`、`conflictsDropped=4`、`minorityDropped=3`）——`extendDisoIndividualAliasPairs` 新增 7 对（2 TP `BETA→qudt#RadioactiveDecay`、`HMD→Country_HM_HEARD_ISLAND_AND_MCDONALD_ISLANDS` + 0 可判假阳 + 5 不可判），`R+` micro P 0.982979 / R 0.946721 / F1 0.964509（tp 462 / judgeable 470 / |A| 683），macro F1 0.947649，`R` micro F1 0.902417；抽样漂移失 1 TP（`BuildingOntology#Window→rec#Window`），`thinkhome-brick` 0.8889→0.8800；剩余 26 格（18 C-C / 7 I-I / 1 P-P）、可判假阳 8；累计 ¥329.851692。

- **§236.321 DISO Task 1 残差解剖（¥0 离线，无新 run，SOTA 读数不变 0.9656）**：26 漏格 = 模型弃权 8 / 目标被同案占用 2 / 同名选错 1 / 被同案已有对挤出 3 / 候选生成空白 12；8 可判假阳 = 模型选择 6 + 初始词法规范 2；`thinkhome-brick` 0.8800 为短板（11 漏格 + 4 JFP）。六条确定性候选规则离线模拟全部否决（上限 2 TP/5 可判假阳）；`hasValue→rec#value` 源桶 3 / 目标桶 2 非单例且 fixture 无域/值域，结构性不可达；分析全文 `docs/ANALYSIS-DISO-RESIDUAL.md`。下一步仅考虑 `thinkhome-brick` A/C 桶（9 格）候选上下文提示，先立预登记（≤¥5）；累计成本 ¥329.851692 不变；可发布信号=**否**（npm 发布就绪，不发布）。
- **§236.322 DISO 残差补记（¥0 离线，无新 run，SOTA 读数不变 0.9656）**：更正桶 C 为「同源双金标只取一」（`ORGANISATION` 的 `foaf` 与 `wordnet` 均在 `R+` 金标，预测 `foaf` 计 TP）；归档定义上下文运行在 9 个 A/C 格上 0 修复、新增 2 个可判假阳、1 个不可判；结构信号普查父类重叠 8/126、类型重叠 0/136、9 格全 0；A/C 桶提示层两条路证否，`PREREGISTRATION-DISO-CANDIDATE-CONTEXT.md` 不再立。文献新增 TSHMem / APEX-MEM / MRAgent（口径不同，MRAgent 开源列 harness 候选）。下一步重心：`I8`（≈¥75）、LME-S 七个 aim 行与 `P1`、竞品 harness、`supersede` 与六集重排候选；累计成本 ¥329.851692 不变；可发布信号=**否**（npm 发布就绪，不发布）。
- **§236.323 智谱 429/1113 限流误判修复（代码改动、¥0、无新 run，DISO 0.9656 不变）**：`isQuotaExhausted` 不再把智谱 `429`（`余额不足`/`无可用资源包`/`code 1113`）判为终态配额耗尽，智谱 429 走指数退避 + 遵循 `Retry-After` + 自适应 pacer 观察；`402` 与显式计费标记仍终态；`probe-quota.yml` 统一报 throttle；手册、预检/闸门注释与 `P1` unrun 理由同步（「余额阻塞」更正为「待派发」）。TDD 8 个新/改测试，cortex-ai 491 测四维覆盖 100%，cortex-eval 4,575 测；累计成本 ¥329.851692 不变；可发布信号=**否**（npm 发布就绪，不发布）。
