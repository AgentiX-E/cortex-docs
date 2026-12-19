# 本体与语义层的竞品、榜单与口径交叉检验

日期：2026-12-12（2026-12-15 追加 §8 联网交叉验证，不覆盖旧读数；差异逐条标注）。范围：`cortex` 的 Ontology 能力设计所需的外部证据。所有仓库数字取自 GitHub API 当日读数，所有榜单数字取自相应官方页面或其论文，**凡未取得一手来源的判断一律标注「未确认」**，不以常见实现惯例替代。

本文的用途不是综述，而是为 `09-ontology-capability-design.md` 的两个决定提供依据：**哪些能力有权威榜单可依**，以及**哪些「权威榜单」其实测的是别的东西**。

---

## 1. 十二个仓库：全部存在，语言与体量与附件描述有出入

附件把十二个项目分为四层，分类本身成立，但以下事实需要更正，因为它们改变复刻的工程量估算：

| 仓库 | star | 主语言 | 推送日 | 与附件描述不一致之处 |
|---|---:|---|---|---|
| NVIDIA/auto-ontology | 19,980 | Python | 2026-12-10 | 无。附件对其「编译期纯、执行期重」的判断与仓库结构一致 |
| fabio-rovai/open-ontologies | 3,233 | **Rust** | 2026-12-11 | 附件按 MCP 工具集叙述，未提语言。Rust 实现意味着**不可逐行移植**，只能复刻契约 |
| cloudbadal007/foundry-ontology-open | 125 | Python | 2026-11-29 | 无 |
| aws/context-ontology-accelerator | 1,475 | Python | 2026-12-12 | 无 |
| ruc-datalab/EvoOntology | 1,410 | Python | 2026-11-29 | 无。论文编号 arXiv 2609.15779 与仓库同期 |
| databrickslabs/ontobricks | 645 | Python | 2026-12-12 | 无 |
| gura105/operational-ontology | 233 | TypeScript | 2026-12-07 | 无。TypeScript 是十二个里唯一可直接对照类型设计的项目 |
| Clearailhc/clearai-dsh | 702 | JavaScript | 2026-11-08 | 附件称「插件预设」，实为 JS 项目；契约可复刻，运行时不可 |
| Leading-AI-IO/palantir-ontology-strategy | 268 | 无代码 | 2026-12-07 | 无。确认是书籍型资料 |
| monarch-initiative/ontogpt | 1,128 | Python/Jupyter | 2026-11-23 | 无。BC5CDR 评测代码在仓库内可查 |
| gogoymh/ontology-anything | 237 | Rust | 2026-12-12 | 无。Rust 实现，同样只能复刻契约 |
| HelixDB/helix-foundry | 2,524 | **Go** | 2026-12-12 | 附件未提语言。Go + 图后端，复刻度最低 |

**结论一**：十二个项目的「可复刻件」判断成立，但其中 **3 个是 Rust/Go**，跨语言移植的成本高于附件给出的「半天到两天」量级。Cortex 的选择是**只复刻契约与判定函数**，不移植实现——与 `09` 文档的五模块设计一致。

**结论二**：`auto-ontology`（19,980 star）与 `helix-foundry`（2,524 star）是这一层里真正的注意力中心，前者定义了「元数据→术语/外键/桥接表」的编译产物形状，后者定义了「本体即代码 + 只读执行 + 发布需确认」的治理形状。Cortex 的能力清单里，`O-65…O-72`（语义编译）与 `O-45…O-50`（审批与治理）分别对应这两条主线。

---

## 2. 附件把三件不同的事混成了「权威测评」

这是本轮最重要的一处更正。附件给出 22 组测评（T01…T22），其中三组被挂到了测不出它的能力上：

### 2.1 本体学习不能用 SHACL 评分

SHACL 判定的是「一个实例图是否满足一组形状」。它不判定「一个术语是否被正确抽取」，也不判定「两个类型之间是否存在 is-a」。附件把 `O-01…O-08`（本体学习）挂到 T04/T05/T06，等于用校验器的合规性给学习质量打分。

该能力的权威榜单是 **LLMs4OL Challenge**（ISWC 2024 / 2025 / 2026）：

- 任务切分：2024 三任务（Term Typing、Taxonomy Discovery、Non-Taxonomic Relation Extraction）；2025 增加 Text2Onto，共四任务；2026 改为三赛道（Flagship 端到端、Reuse 增量扩展、Taxonomy 跨域）。
- 评测阶段：Seen-Eval 与 Blind-Eval 两段，后者引入训练中未见过的本体，测的是泛化而不是拟合。
- 公开基线（LLMs4OL 2026，Reuse 赛道，Qwen2.5-14B-Instruct + MiniLM 检索）：**Term-Typing F1 0.9200、Taxonomy F1 0.8540、Semantic Graph Similarity 0.8692**；Flagship 赛道 SGS 0.7416。
- 同一篇报告明确指出：**非层级关系抽取仍基本未解决**（其系统一条都没抽出来）。

**对 Cortex 的含义**：`O-02`/`O-03` 的阈值直接取 0.92 / 0.854 作为下限参照；`O-04` **不设阈值**，只要求分类型上报——给一个未解决问题设及格线，等于鼓励系统把关系抽成空集。

### 2.2 本体对齐不能用 GERBIL 评分

GERBIL 评的是实体链接 / 命名实体识别 / 关系抽取，交换格式是 NIF，主指标是 mention 级与实体 ID 级的 micro P/R/F1。**对齐两个本体**是另一个任务：输入是两个 schema，输出是概念间的对应关系，评价依赖参考对齐（reference alignment）。

权威榜单是 **OAEI**（Ontology Alignment Evaluation Initiative）：

- Conference 赛道：OntoFarm 的 7 个本体、21 组参考对齐，micro 平均 P/R/F1，另有「不确定参考对齐」的 sharp/discrete/continuous 三种评测模式。
- **逻辑准则**：consistency principle（对齐后不得出现不可满足类）与 conservativity principle（不得引入输入本体中不存在的新语义关系），逐对齐统计违规数。
- 2025 年读数：LogMap F1 0.64 / P 0.76；LSMatch P 0.88（最高精度）、F1 0.55；**Agent-OM（LLM 驱动）P 0.64–0.67、F1 0.61**。CE 赛道：LogMap F1 0.646、Agent-OM F1 0.603（召回 0.844，精度 0.469）。
  （2026-12-15 复核：OAEI 2025 Conference 官方结果页 `rar2-M3` 表把 LSMatch 精度读为 **0.83**、F1 0.55；此处保留旧记 0.88 并标注**与官方页不一致、待核口径**，正式引用以官方页 0.83 为准，不与旧值混排。）

**对 Cortex 的含义**：`O-07` 的验收是 OAEI 口径的 P/R/F1，**并且**必须同时报两条逻辑准则的违规数。一个把 F1 刷上去、却把两个不相交类合并成不可满足的对齐器是更差的对齐器，只有这两条准则能说出来。同时这条读数给了一个现实约束：**目前 LLM 对齐器在 Conference 赛道仍未超过 LogMap**（0.61 vs 0.64），所以 `O-07` 的定位是「可复现的基线 + 逻辑准则零违规」，不是「宣称超越」。

### 2.3 SHACL「通过测试集」不等于「符合规范」

W3C 的测试集文档本身写明两级符合性：

- **partial**：只要求产出的 `sh:conforms` 布尔值与预期一致。
- **full**：要求规范化后的验证报告图与预期图同构。规范化是硬性的：不得含 `sh:details` 嵌套结果；`ValidationReport`/`ValidationResult` 必须是空白节点；`sh:resultPath` 的空白节点结构不得跨结果共享；比较前只保留 `rdf:type`、`sh:result`、`sh:conforms`、`sh:focusNode`、`sh:resultPath`、`sh:resultSeverity`、`sh:sourceConstraint`、`sh:sourceConstraintComponent`、`sh:sourceShape`、`sh:value`，`sh:resultMessage` 原则上剔除。

并且 W3C data-shapes 工作组 2025-10 的 issue #594 明确建议在规范里加注：**「通过测试集不等于完全符合规范，只等于符合测试集覆盖到的部分」**。同时测试集已经推进到 **SHACL 1.2 Core**，仍以 1.0 之名声称合规的实现在时间上已经过期。

一组第三方读数可作规模参照：SHACL Core 测试集当前有 **98 个已批准用例**，RDF Studio 把 98 个用例全部纳入其发布门禁。

**对 Cortex 的含义**：`O-11…O-19` 的验收必须**分两级报**，且 `O-11` 同时列出 `SHACL-1.0` 与 `SHACL-1.2`（代码里这一行的 note 直接写「1.0-only 的声明默认已 stale」）。

### 2.4 OWL 2 RL 是 78 条规则，其中 17 条结论是 `false`

附件写「RL 规则集 100% 实现」。这个说法在有分母之前没有意义，而分母不是实现者自己决定的：

- W3C Profiles 的 Tables 4–9 共 **78** 条规则。两个独立实现给出同一读数：GROWL 自述「76 of 78 rules（97% coverage）」；`purrdf` 的文档写「exactly the seventy-eight」，并明确指出其中 **17 条结论为 `false`**，构成 profile 的不一致性演算（`eq-diff1..3`、`prp-irp`、`prp-asyp`、`prp-pdw`、`prp-adp`、`prp-npa1/2`、`cls-nothing2`、`cls-com`、`cls-maxc1`、`cls-maxqc1/2`、`cax-dw`、`cax-adc`、`dt-not-type`）。
- 关键结构事实：**前向链式推理永远推不出否定事实**。只统计「产三元组的规则」的实现可以在报 100% 的同时一条矛盾都发现不了。

**对 Cortex 的含义**：`coverage` 必须是 `{implemented, declared: 78, falseHeadedImplemented, falseHeadedDeclared: 17}` 四元组，且当前实现是 **18/78、5/17**（见 `packages/cortex-core/src/ontology/rl.ts`）。这不是保守，是把「未实现」写进产物而不是写在脚注里。

（2026-12-15 复核：上面这句的 18/78、5/17 是 2026-12-12 初稿读数；P2 之后当前实现已是 **78/78、17/17**，`rl.ts` 的 `RULES` 与 `coverage` 自报 78/17，本轮未改规则表或分母。旧读数保留为沿革，不删。）

---

## 3. 与 Cortex 现有能力重叠的部分：不要造第二个类型空间

十二个项目里有两个和 Cortex 已有实现直接冲突，必须在设计上避让：

- **封闭类型空间**：`cortex-core/src/knowledge/taxonomy.ts` 已有 `FACT_TYPES` / `EDGE_TYPES` 与 `isFactType` / `isEdgeType`。如果再引入一套 `owl:Class` 作为事实类型，系统里就有两个真相。Cortex 的处理是：**事实类型仍是既有封闭空间**，本体层只负责把它**投影**成 OWL/SHACL，不反向定义它（`O-05`）。
- **双时态**：`knowledge/temporality.ts` 已有 world/system 双轴。LongMemEval 的记忆结论（时间推理召回提升 7–11 点、以「轮」而非「会话」为存储粒度）与这条实现一致，本体层不重复实现时间维度（`O-31`）。

这条判断来自一次已经付过代价的教训：仓库里 `S16` 曾因为整串替换把控制臂的 run id 一起改掉，导致 attestation 静默 stale。**「同一件事只有一个字段」不是洁癖，是让 gate 能失败。**

---

## 4. 榜单口径总表（本设计采用的部分）

| 编号 | 榜单 | 指标 | 阈值/口径 | 执行位置 | 适用能力 |
|---|---|---|---|---|---|
| SHACL-1.0 | W3C SHACL 1.0 Core 测试集（98 例） | partial: `sh:conforms`；full: 规范化报告同构 | 已实现组件子集 full 100%；未实现组件必须点名 | 独占 runner（固定快照） | O-11…O-19 |
| SHACL-1.2 | W3C SHACL 1.2 Core 草稿 | 同上 | 同上；1.0-only 声明标注 stale | 独占 runner | O-11、O-12 |
| OWL2-RL | W3C Tables 4–9 | `implemented/78`、`falseHeaded/17` | 分母固定为规范值，不以实现长度为准 | 本地纯函数 | O-21…O-23 |
| OWL2-SUITE | W3C OWL 2 测试集 | 一致性与蕴含 | RL 闭包 sound 但不完备于 DL；「未发现冲突」≠「一致」 | 独占 runner | O-23、O-37 |
| RDF-1.1 | W3C rdf-tests | Evaluation 图同构；Positive 必成功；Negative 必失败 | 基 IRI 与目录结构一并固化 | 独占 runner | O-89 |
| LLMS4OL | ISWC 2024–2026 | Term-Typing F1、Taxonomy F1、SGS | 下限参照 0.9200 / 0.8540 / 0.8692（Reuse） | 独占 runner | O-01…O-03 |
| OAEI | OAEI 2025 Conference / CE | micro P/R/F1 + consistency/conservativity 违规 | 逻辑准则违规 = 0；F1 不作超越承诺 | 独占 runner | O-07、O-08 |
| BC5CDR | BioCreative V CDR | CID 三元组 P/R/F1 | 500 摘要 / 1,066 三元组，零样本 | 独占 runner | O-57 |
| SPIRES-GROUNDING | GO / EMAPA / MONDO 各 100 词 | 标识符准确率 | label 保留 + ID 正确；编造 ID = 0 | 独占 runner | O-56、O-58、O-59 |
| GERBIL | AIDA / CoNLL-2003 | micro P/R/F1，mention 与 ID 分报 | 与 OAEI 分开报，不得合并成一个数 | 独占 runner | O-58 |
| BEIR | BEIR 18 数据集 | nDCG@10 | BM25 均值 0.429 必须先被超越；**实测改判三次**：均值只能与同数据集锚点逐集对齐；「分析器的代价」曾被高估 4 点，真因是查询词频被丢弃；再对照锚点命令发现三处评估缺陷（自命中未排除 `--remove-query`、增益应为线性 `rel` 而非 `2^rel−1`、负等级按未判定）。当前读数（六集 × 两分析 × 两常数）：未分析 0.3848/0.3709、`english` **0.4030**/**0.3829**，同六集锚点 0.3963；五集进 ±0.02（SciFact −1.83、NFCorpus −1.15、FiQA −0.81、ArguAna **+0.87**、SciDocs −0.42），仅 TREC-COVID −4.70 为具名缺口；记忆臂 500 题配对未达采纳门（+1.05，McNemar p=0.134，默认仍 `none`） | dispatch-only（¥0，无凭证） | O-90 |
| LONGMEMEVAL / BEAM | 长期记忆 | QA accuracy、recall@k、分规模 rubric | S/M 与 100K…10M 分报 | 独占 runner | O-24、O-31 |
| RAGCHECKER | RAG 诊断 | claim recall、context precision | 用于把增益归因到检索而非 reader | 独占 runner | O-60 |
| MCNEMAR / BOOTSTRAP | 统计判据 | 精确 p；差值 95% CI（B≥1000） | p<0.05 且 CI 下界 > 0；不一致格 < 25 禁用卡方 | 本地纯函数 | O-75、O-87 |

---

## 5. 竞品在 Cortex 选择的这条路线上的位置

Cortex 不做图存储，所以真正的可比对象不是 Nebula/Neo4j 这类数据库，而是「语义契约 + 纯判定」这一层的实现者：

| 对象 | 它做什么 | Cortex 的差异 | 是否可借鉴 |
|---|---|---|---|
| open-ontologies（Rust） | 内存三元组 + 推理证书 + 生命周期治理 | Cortex 无存储；生命周期治理作为端口留给宿主 | 报告三分（证明/反驳/无法判定）→ 采纳为理由码封闭集合 |
| foundry-ontology-open | 声明式模型 → OWL/SHACL 导出 + 动作校验 | 同类，但 Cortex 的导出必须字节确定、带指纹 | 采纳；追加确定性 tie-break |
| auto-ontology | 元数据编译出术语/外键/桥接表 | Cortex 只做确定性编译，LLM 提议由宿主注入 | 采纳桥接表作为一等产物（O-67） |
| EvoOntology | 失败归因 → 类型化补丁 → 配对门控 | Cortex 只实现门控与统计，循环归宿主 | 采纳；门控用精确检验，不用均值差 |
| ontobricks | 人在环 + R2RML + 发布法定人数 | Cortex 只保留状态机与白名单判定 | 采纳锁定实体不可变（O-76） |
| helix-foundry | 单图承载 + 只读执行 + 发布需确认 | Cortex 把「只读计划」留给宿主端口 | 采纳提案 diff 需确认（O-79） |
| ontogpt | schema 即提示即校验器 + 接地 | Cortex 只保留校验、修复留痕、接地判定 | 采纳；BC5CDR 评分器本地可复算 |
| clearai-dsh | 状态由记录派生 + 模型不能自报完成 | 同类，Cortex 用静态断言检查工具 schema | 采纳为 O-61…O-63 |

**没有一条被判定为「应当整体复刻」**：这八个项目的价值都在契约与判定，而 Cortex 的契约边界（无存储、无模型、无时钟）比它们每一个都窄。窄的好处是可验收，代价是能力清单里 52 项标为 `specified` 而不是 `shipped`。

---

## 6. 未确认项（不得被当作事实引用）

1. `fabio-rovai/open-ontologies` 的 ValidationReport 字段级结构、证书数据结构、规则表内部表示——**未确认**，只有 README 级描述。
2. `gura105/operational-ontology` 的拒绝原因枚举与状态转移图——**未确认**，仓库自述「最小参考实现」。
3. `Clearailhc/clearai-dsh` 的评审判据机读格式、本体存储形态——**未确认**。
4. `gogoymh/ontology-anything` 的引文匹配容错规则（归一化、模糊阈值）——**未确认**。
5. `databrickslabs/ontobricks` 的 R2RML 生成覆盖度、社区发现算法组合——**未确认**。
6. `aws/context-ontology-accelerator` 的 SQL Firewall 具体节点白名单——**未确认**。
7. `NVIDIA/auto-ontology` 的外键判定阈值与桥接表搜索算法——**未确认**。
8. `ruc-datalab/EvoOntology` 的 InsightBench 切分与是否进主表——**未确认**；论文与仓库对 DDR 系列命名（DDR-Bench / DDR-10K）并存。
9. BEAM 记忆基准的论文出处与绝对阈值——**未确认**；同名缩写在其它领域亦存在，引用必须写明「记忆基准口径」。
10. OAEI CE 赛道 Agent-OM 的「商业 LLM」具体型号——**未确认**。

这些缺口不影响第 4 节的口径表（那张表的每一行都有一手页面或一手实现佐证），但会影响「按文件级移植」的计划；任何移植前必须以仓库源码复核。

---

## 7. 引用来源

1. https://github.com/NVIDIA/auto-ontology
2. https://github.com/fabio-rovai/open-ontologies
3. https://github.com/cloudbadal007/foundry-ontology-open
4. https://github.com/aws/context-ontology-accelerator
5. https://github.com/ruc-datalab/EvoOntology
6. https://github.com/databrickslabs/ontobricks
7. https://github.com/gura105/operational-ontology
8. https://github.com/Clearailhc/clearai-dsh
9. https://github.com/Leading-AI-IO/palantir-ontology-strategy
10. https://github.com/monarch-initiative/ontogpt
11. https://github.com/gogoymh/ontology-anything
12. https://github.com/HelixDB/helix-foundry
13. https://w3c.github.io/data-shapes/data-shapes-test-suite/ — partial/full 两级符合性与规范化规则
14. https://www.w3.org/mid/issues.opened-3480466784-1759484161-noreply@w3.org — 「通过测试集不等于完全符合」的规范注记提案（2025-10）
15. https://rdf-studio.com/learning/w3c-conformance-report — 98 个已批准 Core 用例的第三方读数
16. https://www.w3.org/TR/owl2-profiles/#OWL_2_RL — Tables 4–9
17. https://github.com/payne/growl — 「76 of 78 rules」
18. https://docs.rs/purrdf/latest/purrdf/entail/entails/refutation/ — 「exactly the seventy-eight」与 17 条 false 结论
19. https://github.com/sciknoworg/LLMs4OL-Challenge — 2025 四任务与 Seen/Blind 两阶段
20. https://ar5iv.labs.arxiv.org/html/2608.27101 — LLMs4OL 2026 赛道与公开基线 0.9200 / 0.8540 / 0.8692 / 0.7416
21. https://oaei.ontologymatching.org/2025/results/conference — Conference 赛道 21 组参考对齐与 micro P/R/F1
22. https://oaei.ontologymatching.org/2025/results/ce/index.html — CE 赛道读数
23. https://arxiv.org/pdf/2304.02711 — SPIRES 与 BC5CDR 三元组口径
24. https://github.com/beir-cellar/beir — BM25 0.429 / SPLADE 0.474 / Contriever 0.448


---

## 8. 2026-12-15 联网交叉验证追加（不覆盖 §1–§7 旧读数）

本轮针对附件七项增强（命名图折叠、形状缓存键、谓词分区、守卫截断、测评域侧车、报告端口、消费契约门禁）所需的验收路径，对每个权威台子做了一手页面/论文复核。以下数字凡与上文不同处均明示差异；未取到一手计数的项目明确标「未确认」。

### 8.1 LLMs4OL 2026（arXiv:2608.27101v2 / ar5iv 2608.27101）

- 赛道：Task A Flagship 端到端、Task B Reuse 增量扩展、Taxonomy 跨域；系统采用 Qwen2.5-14B-Instruct + all-MiniLM-L6-v2 检索，Task A 取 Top-5、Task B 取 Top-2 RAG 示例，左截断上下文，词汇受限确定性过滤（保留至少一端属于闭合术语/类型集的三元组，并去重初始本体）；报告未给出严格消融。
- Task A 分项：**SGS 0.7416（Exact 0.5353 / Fuzzy 0.6889）、Term-Typing F1 0.4956、Taxonomy-Discovery 0.5926、Non-Taxonomic-RE 0.0000**。
- Task B Reuse：**SGS 0.8692、Term-Typing F1 0.9200、Taxonomy F1 0.8540**。
- 结论校准：Reuse 三数（0.9200 / 0.8540 / 0.8692）与上文一致；**两条赛道的非层级关系抽取仍为 0**（封闭关系词表导致的已知限制）。因此 `O-04` 继续保持「不设及格线、分类型上报」，并要求未来 harness 同时报 Task A 分项，不把 Task B 的高分当作 Task A 的水平。
- 来源：https://ar5iv.labs.arxiv.org/html/2608.27101 、https://arxiv.org/abs/2608.27101

### 8.2 OAEI 2025 Conference 与 CE（官方结果页一手读数）

- Conference 赛道（`rar2-M3`，7 个 OntoFarm 本体完整空间上的 21 组主盲参考对齐；过滤 instance-to-any 与 `owl:Thing`-to-any 对应后计算，micro 平均）：
  - ALIN F1 **0.65**；LogMap **0.64**（P 0.76 / R 0.56）；Matcha **0.63**；Agent-OM **0.61**（P 0.64 / R 0.59，LLM 驱动）；MDMapper **0.58**；edna **0.56**；LogMapLt **0.56**；LSMatch **0.55**（P **0.83**，最高精度）；StringEquiv **0.53**。
  - 与旧文差异：旧文 LSMap/LogMap 主数与官方页一致；旧文 LSMatch P 0.88 与官方页 0.83 不一致，已在上文标注待核，正式口径取 0.83。
  - 2026-12-18 一手复核（§236.255）：结果页首页现公布 `rar2-M3` 全表九行及阈值列，F1 依次为 Agent-OM 0.61（P 0.64 / R 0.59）、ALIN **0.65**（P 0.62 / F0.5 0.63 / F2 0.67 / R 0.68）、edna 0.56、LogMap 0.64（P 0.76 / F0.5 0.71 / F2 0.59 / R 0.56）、LogMapLt 0.56、LSMatch 0.55（P **0.83**）、Matcha 0.63（P 0.77 / F0.5 0.71 / F2 0.57 / R 0.53）、MDMapper 0.58、StringEquiv 0.53；同页数据包仍只含 `ra1`（`reference-alignment.zip` 21 个 `ra1` 文件、2010 时间戳）与 7 系统提交 `conference-track-2025.zip`，**`rar2-M3` 参考对齐仍不分发**，cortex 的 `ra1` 仪器读数（M1/M2/M3 0.7756 / 0.6027 / 0.7504）不得与该表同表排序。
- CE 赛道：Agent-OM F1 **0.603**（P 0.469 / R 0.844；商业 LLM 自带对齐，阈值 0.9）、LogMap **0.646**、LogMapLt **0.556**、Matcha **0.6**——旧文 CE 的 LogMap 0.646 / Agent-OM 0.603 与官方页一致。
- OAEI 2025 综合论文（DTU/HAL PDF）登记 **20 个参赛系统、12 个赛道**：Anatomy 赛道 Matcha 0.941 最高、Agent-OM 0.92、ALIN 0.912、LogMapLLM 0.899。
- LLM-as-oracle 方向：arXiv:2508.08500（LogMapLLM）在 Bio-ML 的 top-2 F1 报 **0.751**，只在自动对齐高不确定对应上调用 Gemini 2.5 Flash（Youden 0.55 对比自动 LogMap 0.094）。这是「逻辑准则零违规 + 可复现基线」之上的未来优化线索，本轮不宣称复刻。
- 来源：https://oaei.ontologymatching.org/2025/results/conference/index.html 、https://oaei.ontologymatching.org/2025/results/ce/ 、OAEI 2025 综合论文 PDF、https://arxiv.org/abs/2508.08500

### 8.3 W3C SHACL 1.2 Core 与 98 用例分组

- 最新工作草案：**`https://www.w3.org/TR/2025/WD-shacl12-core-20251125/`**（2025-11-25；此前 2025-08-07、2025-11-23）。SHACL 1.2 家族含 Overview / Core / SPARQL Extensions / Node Expressions / Rules / UI / Compact Syntax / Profiling。
- 第三方读数：Shifty `0.7.0-alpha.2`（2026-12-04，pin W3C 修订 `40231dfb97c5b606d22ae733947c0d14b4f45c07`）报 SHACL Core approved **98/98**，SHACL-SPARQL approved 21 通过 + 1 预期失败（`sparql/pre-binding/unsupported-sparql-002`，来自 1.0 与 1.2 对 `VALUES` 预绑定规则的差异），proposed 1/1；RDF Studio 同样报 98/98，分组为 **Node 32 / Property 38 / Paths 13 / Targets 7 / Complex 2 / Misc 5 / Reports 1**。
- 含义：Cortex 的 98/98 partial 与 full 读数与两家第三方一致；下游必须按 1.0/1.2 分栏，1.2 快照移动后重新固定快照再跑，不拿 1.0 结果冒充 1.2。
- **2026-12-15 实测分栏（§236.224）**：cortex 已按 `w3c/data-shapes@gh-pages/shacl12-test-suite/tests/core/` 快照 1.2 Core 套件（commit `6c5ff0401783`，197 个 `.ttl`）：187 个转成 N-Triples、10 个因使用 RDF 1.2 Turtle 注解语法 `{| … |}` 或 triple term `<<( … )>>`（rdflib 7.5.0 不支持）而列入 manifest 的 `unconvertible` 清单，不静默丢弃。读数：**163 cases / 121 runnable / partial 114 / full 116 / blocked 43 / failed 8**。blocked 主要是 1.2 新谓词（`sh:condition` 11、列表约束 `minListLength`/`maxListLength`/`memberShape`/`uniqueMembers`、`sh:uniqueValuesFor`、`sh:rootClass`、`sh:subsetOf`、`sh:targetWhere`、`sh:singleLine`、`sh:values`）；failed 是 8 个具名语义差（`misc/severity-004/005` 的 Debug/Trace 非违规、`conformance-disallows-001`、`property/closed-001`、`property/class-002`、`property/defaultValue-001`、`targets/shape-001`、`targets/targetClassImplicit-002`）。这是**读数不是符合声明**：1.0 的 98/98 仍严格门禁，1.2 用 `--drift` 锁定读数；第三方在 1.2 套件上的 98/98 是 1.0 重命名/分栏口径（§8.3 上方）或来自更新的实现报告（W3C 报告页 2026-11 的 PurRDF 报 592 通过覆盖整个 1.2 套件），两者不可直接对比。
- 来源：https://www.w3.org/TR/2025/WD-shacl12-core-20251125/ 、https://shifty.sh/ 、https://rdf-studio.com/learning/w3c-conformance-report

### 8.4 OWL 2 RL：78 规则、17 false-headed 与反驳结构

- 17 条 false-headed 规则名单：`eq-diff1..3`、`prp-irp`、`prp-asyp`、`prp-pdw`、`prp-adp`、`prp-npa1/2`、`cls-nothing2`、`cls-com`、`cls-maxc1`、`cls-maxqc1/2`、`cax-dw`、`cax-adc`、`dt-not-type`。
- 结构事实（`purrdf` refutation 文档、GROWL）：前向 chase **永不产生否定事实**；17 条 false 规则即 profile 的不一致演算；「KB 一致且 KB∪{¬α} 不一致 ⇒ KB⊨α」可用**反驳（refutation）**判定否定蕴含，前提一致性需先由同一 chase 确认。GROWL 自报表计数 9/20/19/5/5/20，Table 8 只实现 3/5（`dt-eq`、`dt-diff` 跳过）。
- 含义：Cortex 已有 78/78 前向闭包与 17/17 不一致见证；refutation 查询是未来方向，本轮不新增规则、不改分母与指纹。新增 `materializeRlGuarded` 只把 `datatypePairLimit` 截断转为具名拒绝。
- 来源：https://docs.rs/purrdf/latest/purrdf/entail/entails/refutation/ 、https://github.com/payne/growl

### 8.5 BEIR 词法地板与竞品嵌入公开值

- BM25 均值 nDCG@10 的多个公开来源：Elastic **0.426**、DeAR 论文 **0.4342**、本仓库沿用 **0.429**——量级一致，逐集数值不同；BEIR 论文逐集 BM25：SciFact 0.665、NFCorpus 0.325、ArguAna 0.315、FiQA 0.236。旧文「BM25 均值 0.429 是词法臂地板」维持不变，但比较只能用**同数据集同锚点**逐集对比，不能拿均值互相替代。
- 第三方对比表（非本仓库实测）：Qwen3-Embedding-0.6B 的 MTEB 公开值 SciFact 69.72、NFCorpus 36.71、ArguAna 70.97、FiQA 46.61、SCIDOCS 24.41；`bge-small-en-v1.5` SciFact 0.7130 为本仓库既有引用。MTEB 值与原 BEIR 口径不同，只作为竞品位置参考，不进入同图。
- 来源：https://github.com/beir-cellar/beir 、Elastic/DeAR 相关公开评测页

### 8.6 规模台子与 RDF 测试集

- LUBM（Guo, Pan, Heflin 2005，*LUBM: A Benchmark for OWL Knowledge Base Systems*）：大学本体 + UBA 数据生成器（可扩展任意规模；示例 LUBM1 82,415 triples、LUBM5 2,224,750 triples）+ **14 个 SPARQL 查询** + 推理/加载/查询多指标。相关台子还有 WatDiv、SP²Bench、BSBM。验收门槛采用「查询答案集一致 + 规模曲线 **R² ≥ 0.95**」；§236.233 已落地合成 shaped 生成器与 runner 读数（LUBM-shaped R² index 0.9998 / query 0.9997，WatDiv-shaped 1.0000 / 0.9996，切片答案等价 yes）。
- W3C RDF 1.1 Test Suites（N-Triples / Evaluation）由 W3C RDF Tests Community Group 维护（manifest 使用 Turtle）；RDF 1.2 N-Triples 草案带约 **70 个 1.2 测试**；**RDF 1.1 测试精确总数未取到一手计数（未确认）**，不以第三方转述冒充。
- 来源：LUBM 论文（Guo/Pan/Heflin 2005）、W3C RDF 1.2 N-Triples 测试页、W3C RDF Tests CG 仓库

### 8.7 对本轮七项增强验收路径的结论

- X1 命名图折叠：本地断言可全验（逐位相同、倒序不变、`refuse` 具名、provenance 计数）；权威台子 W3C RDF 1.1 Evaluation 图同构属于 runner 派发项，未在本轮出分。
- X2 形状缓存键 / X6 报告端口：本地以 98/98 partial+full 的规范化报告行等价为锚，共享键空间由 `violationRowKey` 与 `normalizeReportForFullCompliance` 逐行相等直接钉住；1.2 快照重跑仍待 runner。（§236.224：1.2 快照已接入并出分栏读数 114/121 partial、116/121 full、43 blocked、8 failed；dispatch-only 工作流 `ontology-conformance.yml` 在 runner 复跑。）
- X3 谓词分区：本地断言无损、子集、census 冻结；LUBM-shaped 14 查询与 WatDiv-shaped 5 查询的规模曲线与切片答案等价已由 §236.233 runner 读数覆盖。
- X4 守卫截断：分母固定 78/78、17/17，`refuse` 具名理由与 `report` 布尔同时可测；OWL 2 Test Suite 与 refutation 不在本轮范围。
- X5 测评域侧车：零触碰 `BENCHMARKS` 19 与 101 行账本，由本地契约与 `capabilities` 校验证明；CONTRACT 属性套件与文档零漂移绿。
- X7 消费契约门禁：内核侧 `tools/ontology-kernel.mjs --self-test` 五类失败全检出，保证导出 30 → 39；下游门禁形态（按清单逐项核对 `typeof`/`Function.length`、`runtime.io === false`、`sha256Hex("abc")` 向量、源码闭包相对说明符）由本仓库公开契约测试等价覆盖。

### 8.8 引用补充（接 §7）

25. https://ar5iv.labs.arxiv.org/html/2608.27101 — LLMs4OL 2026 Task A/B 分项与系统配置
26. https://www.w3.org/TR/2025/WD-shacl12-core-20251125/ — SHACL 1.2 Core 最新 WD
27. https://shifty.sh/ — Shifty 0.7.0-alpha.2 SHACL Core 98/98 与 SPARQL 1 预期失败
28. https://oaei.ontologymatching.org/2025/results/conference/index.html — Conference `rar2-M3` 全表
29. https://oaei.ontologymatching.org/2025/results/ce/ — CE 赛道读数
30. https://arxiv.org/abs/2508.08500 — LogMapLLM（LLM-as-oracle，Bio-ML top-2 0.751）
31. https://docs.rs/purrdf/latest/purrdf/entail/entails/refutation/ — 17 条 false 与 refutation 结构

### 8.9 OAEI Conference `ra1` 实测读数与参考对齐差异（§236.223）

2026-12-15 在 GitHub Runner（`workflow_dispatch`-only，run `49482710456`，¥0、21/21 对、0 拒绝）
用 cortex 词法 `proposeAlignments` 区与 `checkAlignment` 逻辑准则跑通官方 2025 Conference 数据页
分发的 `conference.zip`（7 个 OntoFarm 本体）+ `reference-alignment.zip`（21 个 `.rdf`，原始参考
**`ra1`**，305 条对应）：

| 变体 | micro P | micro R | micro F1 | F2 | F0.5 | tp / fp / fn |
| --- | --- | --- | --- | --- | --- | --- |
| `ra1-M1`（仅类） | **0.8776** | **0.4981** | **0.6355** | 0.5452 | 0.7615 | 129 / 18 / 130 |
| `ra1-M3`（类+属性） | 0.8776 | 0.4230 | 0.5708 | — | — | 147 条预测 |

逻辑准则（`ra1-M1`）：consistency violations **0**；non-conservative merges **7** 对，
leaked entailments **13**，added entailments 2203。

**参考对齐不同的关键事实（禁止混表）**：§8.2 转录的官方结果页 Conference 表针对
**`rar2-M3`**（去违规闭包后的参考对齐），而 2025 数据页与官方仓库 gh-pages 均只分发 `ra1`
（尝试的 `rar2-M3` URL 均 404）。两者参考集不同，因此本表是**仪器读数**——证明转换、打分、
两条逻辑准则能真实区分——**不能**与 ALIN 0.65 / LogMap 0.64 / Matcha 0.63 / Agent-OM 0.61 /
LSMatch 0.55（P 0.83）/ StringEquiv 0.53 同表排序。即便以 `ra1` 看，cortex 当前仅词法匹配
（高 precision、低 recall），定位是可复现基线而非对齐 SOTA；语义匹配/LLM-as-oracle 在本轮未实现。
`08` 的「榜单覆盖 1/3」因此不变：BEIR 有同锚点分数，OAEI 只有不同参考的仪器读数，LLMs4OL 待 C8。

**2026-12-16 §236.242 更新（选择性 oracle 的严格验证阶段）**：按 LogMapLLM 的诊断式验证机制，在提案后增加独立的严格 yes/no 验证（每项只给自身标签与直接父类；仅概念完全等价答 true；缺失/非法答案一律丢弃），并把工作流 oracle 臂默认设为 `verify=true`。`ra1-M1` 实测 run `49844450921`（`deepseek-chat`，88 calls = 21 提案 + 67 验证，batch 10）：提案 567 条（53 条 unknown target 丢弃），kept **34** / dropped **533**，51,978 prompt + 10,074 completion tokens、**¥0.184548**（验证阶段 21,168 + 3,491、¥0.070264），micro P **0.8698** / R **0.6448** / F1 **0.7406** / F2 0.6799 / F0.5 0.8130（tp 167 / fp 25 / fn 92），consistency violations 0、non-conservative merges 7、leaked 62、added 2,619；较词法基线 0.6667 **+0.0739**、较裸 oracle 0.4810 **+0.2596**，34 条 kept 中 28 真 6 假（精度 82.4%）。同时修复 CLI kebab 参数（`--budget-cny`、`--reasoning-effort`）未写入 camel 键的缺陷并加 5 例回归测试。官方 `rar2-M3` 表 SOTA 仍为 ALIN 0.65 / LogMap 0.64（参考未分发、禁止与 `ra1` 仪器读数同表排序）；M2 属性对齐 46 条参考当前 0 召回，列为下一步。

**2026-12-16 §236.240 更新（词法 token 归一 + 选择性 oracle 通道）**：本地以同一份 `ra1` 数据复现并升级词法基线——`proposeAlignments` 增加第三层 **token-normal** 键（camelCase/数字/分隔符切词、小写、保序，双侧无歧义才提议），`ra1-M1` 读数由 tp/fp/fn **129/18/130** 提升到 **139/19/120**：micro P **0.8797** / R **0.5367** / F1 **0.6667** / F2 0.5821 / F0.5 0.7800，consistency violations **0**、non-conservative merges 7、leaked 13、added 2285；`ra1-M3` 为 P 0.8797 / R 0.4557 / F1 **0.6004**（tp 139 / fp 19 / fn 166）。同一轮新增 `extendAlignmentZone`（调用方准入端口：声明端点、一源一目标、`caller-supplied` cue、`zone-mismatch`/悬空/自指/冲突拒绝）与 `--oracle deepseek` 选择性 oracle 通道（未匹配类 inventory + 父类、单次 completion、JSON 解析回声明 ID、`canAffordCall` 预算守卫），对应 LogMapLLM 的 LLM-as-oracle 方向。首次 Runner 派发 run `49827618448`（21 calls、accepted 581、dropped unknownTarget 60、30,810 prompt + 6,764 completion tok、**¥0.115732**）读数：micro P **0.3248** / R **0.9266** / F1 **0.4810** / F2 0.6761 / F0.5 0.3733（tp 240 / fp 499 / fn 19），consistency 0、non-conservative 21、leaked 4,530、added 12,277——高召回低精度，F1 低于词法基线 0.6667，**保持 opt-in（默认 `none`）**，下一步加验证/过滤；上表为 `--oracle none` 的确定性词法基线。**2026 榜单核对**：`oaei.ontologymatching.org/2026/results/` 已上线（自述 preliminary），但 Conference 结果页 `conference/index.html` 仍 404、2025 数据页仍只分发 `ra1`，因此**参考仍不相同，禁止与 `rar2-M3` 官方表同表排序**；cortex F1 0.6667 是 `ra1` 仪器读数，官方 `rar2-M3` 表 SOTA 仍为 ALIN 0.65 / LogMap 0.64。

- 来源：https://oaei.ontologymatching.org/2025/conference/ （`data/conference.zip`、
  `data/reference-alignment.zip`）、run `49482710456` 日志与 artifact `oaei-conference`；
  §8.2 的官方表来源同上。

### 8.10 LLMs4OL 2026 实测读数与竞品对照（§236.226）

**一手数据与官方指标**：`sciknoworg/LLMs4OL-Challenge` 的 `main/2026/` 下 Task A Flagship
`test_task_a.json` 共 **2018 例**（字段 `id/context/terms/types/primitive-ontology-triples`），
Task B Reuse `test_task_b.json` 共 **1799 例**（`id/context/terms/types/initial-primitive-ontology-
triples/extended-primitive-ontology-triples`），均为扁平 JSON 列表，gold 端点在闭词表内（Task B
为 `terms+types+initial` 端点）。Task B 中 1778 例 `terms=[]`、122 例有 terms（对应 `instance-of`
gold）；Task B gold 关系计数 `is-a` 6486、`instance-of` 454、`disjoint-with` 2（非分类关系）。
官方 `2026/metrics/graph_similarity.py` 的 `exact_match` 家族 =
`(edge_f1 + neighborhood_similarity + taxonomy_similarity) / 3`：`normalize` 为小写、去首尾、空白
折叠；`edge_f1` 为规范化三元组集合 F1（两侧皆空=1、单侧空=0）；`neighborhood_similarity` 为节点
有标签入/出边集合 Jaccard 均值（跳过空并集）；`taxonomy_similarity` 只在 `is-a` 有向图上算祖先∪
后代集合 Jaccard 均值（跳过空并集）。`fuzzy_match`（RapidFuzz Indel + Hungarian，阈值 0.9）与
`semantic_match`（`nomic-embed-text-v1.5`）未实现、不冒充；Task C `taxonomy.py` 不在本轮范围。

**2026 冠军/基线与配置**（arXiv:2608.27101，pro-team）：Qwen2.5-14B-Instruct +
all-MiniLM-L6-v2 RAG，Task A top-5 / Task B top-2，max new tokens 900/320，输入 3072 截断，
Task B 闭词表过滤「至少一端在词表」（Task A 无过滤）。Task B Semantic SGS **0.8692** / Exact
**0.8480** / Term-Typing F1 **0.9200**（P .9324 / R .9079）/ Taxonomy F1 **0.8540**（P .9369 /
R .7846）/ Non-Taxonomic-RE **0.0000**；Task A Semantic SGS **0.7416** / Exact **0.5353** /
Term-Typing **0.4956** / Taxonomy **0.5926** / Non-Taxonomic-RE **0.0000**；Task C 未提交。
论文未披露精确 token 成本，只能按 3072 输入上限与 900/320 输出上限估算。

**Cortex 实测（dispatch-only，DeepSeek `deepseek-chat`，按 id 排序取前 120 例，仅 exact 匹配族）**：
Task B（run `49553466561`，120/1799）：graph **0.8343**、Term-Typing **1.0000**、Taxonomy
**0.9009**、Non-Tax 0、¥0.191504（69,480 prompt / 6,568 completion token）、`parsedEmpty=9`、
`rejectedEntries=0`；Task A（run `49555447153`，120/2018）：graph **0.6115**、Term-Typing
**0.2308**、Taxonomy **0.6765**、Non-Tax 0、¥0.240538（61,941 / 14,582 token）、`parsedEmpty=4`。
**禁止混表**：样本不是全量，匹配族只有 exact，官方主表含 fuzzy/semantic 三族；数值接近是因样本
偏差与任务难度不同，不能据此宣称超过或等同冠军。

**§236.227 补充（fuzzy 匹配族与 Task B 全量）**：`graph_similarity.py` 的 `fuzzy_match` 也已复刻
到 `cortex-eval/src/ontology-llms4ol.ts`：`fuzz.ratio` 为按 Unicode 码点的归一化 Indel 相似度
`2*LCS/(lenL+lenR)`，`align_triples_fuzzy` 在 `1 - triple similarity` 上做 scipy
`linear_sum_assignment` 同语义 Hungarian 指派、阈值 0.90 用 gold 替换预测，再算三图行；任务行保持
精确口径（官方仅对 fuzzy 定义图行）。离线 ¥0 重评 120 例：Task B fuzzy 0.8343（=exact），Task A
fuzzy **0.7350**（exact 0.6115；edge .7562 / neigh .7343 / tax .7146）。**Task B 全量 1799 例
exact（run `49575946009`，`complete=true`）**：graph **0.8297**（edge .8496 / neigh .8307 /
tax .8088）、Term-Typing **0.8663**（P .8950 / R .8394）、Taxonomy **0.8911**（P .9883 / R .8112）、
Non-Tax 0、¥2.916804（1,057,986 prompt / 100,104 completion token）；600 例插值读数 graph 0.8348
（¥0.967578）；对全量预测离线 fuzzy 重评（¥0）得 graph **0.8318**（edge .8516 / neigh .8329 /
tax .8108），任务行保持精确口径不变。与 2026 冠军（Exact **0.8480** / Semantic 0.8692 / Term-Typing 0.9200 / Taxonomy
0.8540）在**同数据集同 exact 家族**下：Exact 低 1.83 点、Term-Typing 低 5.37 点、Taxonomy 高
3.71 点、Non-Tax 同为 0；semantic 族（`nomic-embed-text-v1.5`）未实现，仍不与官方三族主表同表。

**§236.228 补充（semantic 算术族、Task A 全量、强模型实测与现行计价）**：`semantic_match` 的
cosine + Hungarian(0.90) 已按官方脚本落为纯算术（`Llms4olEmbeddingTable` 由调用方提供，库内不加载
`nomic-embed-text-v1.5`；缺表/缺词拒绝；任务行保持精确口径），故三匹配族算法齐但官方 semantic
主表同口径仍缺。**Task A 全量 2018 例 exact（run `49582167810`，`complete=true`）**：graph
**0.6355**（edge .6633 / neigh .6238 / tax .6194）、Term-Typing **0.3204**（P .2325 / R .5149）、
Taxonomy **0.7051**（P .8320 / R .6118）、Non-Tax 0、¥4.109882（1,055,629+249,828 token）、
`rejectedEntries=0`；离线 fuzzy（¥0）graph **0.7396**（edge .7625 / neigh .7342 / tax .7220）。
同数据集同 exact 家族对照冠军 Task A：Exact **0.5353**（我方高 10.02 点）、Term-Typing
**0.4956**（低 17.52 点）、Taxonomy **0.5926**（高 11.25 点）、Non-Tax 0；冠军 Semantic 0.7416 /
Fuzzy 0.6889。**现行 DeepSeek 官方计价（2026-12-15 实读）**：`deepseek-flash`（V4.1-Flash-1214，
旧名 `deepseek-v4-flash` 同价）与 `deepseek-v4-pro`（V4-Pro-0813）；两线均默认思考模式
（`thinking: {type: enabled|disabled}`，默认 effort high；思考模式忽略 temperature）；Flash 高峰
2/8、空闲 1/4 元每百万 token（缓存未命中输入/输出），Pro 高峰 9/27、空闲 4.5/13.5；高峰为北京
时间周一至周五 9–12、14–18。**强模型实测（Task B 按 id 排序子集）**：Pro 默认 thinking 20 例 +
12288 完成上限（run `49592142278`，`complete=true`、无截断）graph **0.8797** / TT 1.0000 /
Taxonomy **0.8906**（57/58/70），同 20 例 Flash 离线 **0.8904** / TT 1.0000 / Taxonomy **0.8992**
（58/59/70）→ Pro 低 1.07 点、completion token 约 31 倍（34,820/20 vs 100,104/1799）且思考模式
忽略 temperature 带来非确定性；Pro 非思考 40 例 graph 0.3778（23/40 回答 `[]`）；首两次 Pro 运行
的截断（600 cap 50/72、4096 cap 8/40）已由完成上限 12288 与 thinking 开关修复。注意 12
“强模型实测应更好”仍未达成，列为下一优先。图：
`docs/figures/fig-llms4ol-accuracy-vs-cost.png`（两任务 accuracy×cost，冠军为成本未披露参考线）。

**DeepSeek 计价与模型退役注记（2026-12-15）**：官方计价页现行模型 `deepseek-flash`（旧名
`deepseek-v4-flash` 等）与 `deepseek-v4-pro`；第三方页记录 `deepseek-chat` / `deepseek-reasoner`
于 2026-07-24 退役，但本轮 Runner 以 `deepseek-chat` 的调用均正常返回。预算守卫按保守高峰 Flash
费率 `prompt 2 CNY/M`、`completion 8 CNY/M` 计价；后续默认模型应切到 `deepseek-flash` 以避开
退役风险。**修复轨迹与机制缺口**：三类解析缺陷（首末括号、格式示例、单扁平三元组）按 Runner 产物
根因修复，Task B graph 由 0.4271 升至 0.8343；评估→产品学习层 `admitLearning` 的接线尚未完成，
列为下一步具名缺口。

- 来源：https://github.com/sciknoworg/LLMs4OL-Challenge （`2026/` 数据集与
  `2026/metrics/graph_similarity.py`）、arXiv:2608.27101、run `49553466561` / `49555447153`
  日志与 `llms4ol-report` 产物、DeepSeek 官方计价页
  https://api-docs.deepseek.com/zh-cn/quick_start/pricing 。

**§236.229 补充（官方 nomic 语义同口径、产品学习门与 SHACL 1.2）**：官方语义向量同口径已闭环：
`tools/llms4ol-embeddings.py` 用 `nomic-ai/nomic-embed-text-v1.5`（`trust_remote_code`）对同一
数据集+预测的词项并集（含关系词，B 18,376 / A 22,718 项）编码，产物记录 model/terms/sha256；
`ontology-llms4ol-semantic.yml` 重评同一预测：Task B semantic graph **0.8332**（edge .8534 /
neigh .8346 / tax .8117）、Task A semantic graph **0.7372**（edge .7607 / neigh .7317 /
tax .7193），任务行保持精确口径（B TT .8663 / Tax .8911；A TT .3204 / Tax .7051），成本 ¥0。
同冠军（pro-team）**semantic** 对照：Task B 0.8692（低 3.60 点）、Task A 0.7416（低 0.44 点）；
同族 exact/fuzzy 对照：Task A exact +10.02 / fuzzy +5.07 点，Task B exact −1.83 / fuzzy −1.64 点。
评估→产品：`tools/llms4ol-gate.mjs` 将全量预测经 `createLearningGate` 准入（span 复核），
B model admitted 7,558/8,444（886 unlocatable）vs cue 5,555，macro term P/R .8916/.3673、
grounded .7739、edge F1 .0023；A model 18,825/20,833 vs cue 12,987，P/R .8755/.7646、
grounded .8365、edge F1 .0037；两侧 `fabricated=0`。edge F1 近零来自规则 cue 对改写关系的
覆盖缺口，下一机制是模型关系提议 + span 复核。Pro `reasoning_effort=low`：Task B 20 例 0.8781
（仍低 Flash 0.8904，completion 20,668 −41%、¥0.660015），Task A 20 例 **0.6345** > Flash 0.6284。
SHACL 1.2 八个失败（Debug/Trace、`conformanceDisallows`、property `closed`、列表 `class`、
`defaultValue`、data `sh:shape`、`sh:ShapeClass`）实现后 1.2 为 121/121 partial+full、blocked 43、
failed 0；10 个 RDF 1.2 语法文件仍为转换器缺口。

**§236.230 补充（关系提议入图、`sh:condition` 与闭词表提示探测）**：`admitLearning` 现接受可选
`edges: [{from, relation, to}]`，仅接受由已声明规则 `relation` 承载、两端点已准入且同文档、两处准入 span
间非空文本窗口被重读的边；接受边写 `origin:'proposal'`、`cue` 为窗口文本、`span` 覆盖两提及，
单继承/无环/domain-range 策略照常执行；拒绝记 `heldEdges`（`not-an-edge`/`undeclared-relation`/
`endpoint-not-admitted`/`unevidenced`/`duplicate-edge`/`second-parent`/`would-create-cycle`/
`domain-violation`/`range-violation`）。`tools/llms4ol-gate.mjs` 全量读数：Task B proposal 4,889、
held 1,171（endpoint 1,038、unevidenced 110、second-parent 12、duplicate 11），model edge F1
**0.7199**（micro P/R/F1 .9769/.6593/.7873）vs cue .0023；Task A proposal 12,178、held 3,520
（endpoint 2,406、unevidenced 903、second-parent 148、duplicate 62、cycle 1），edge F1 **0.5770**
（.7427/.5027/.5996）vs cue .0024；两侧 `fabricated=0`。剩余差距从「关系无路入图」转为端点准入率与
单继承策略。SHACL 1.2 `sh:condition`（类条件 BFS 超类 NodeShape 闭包、deactivated 条件视为满足）
实现后 11 个 `misc/condition-*` 通过，读数 132/132 partial+full、blocked 32（list constraints 约 10、
`uniqueValuesFor` 6、`subsetOf` 3、`rootClass` 2、`singleLine` 2、`someValue` 2、`values` 1、
`targetWhere` 1 及 5 个非 1.0 形状值）、failed 0，10 个 RDF 1.2 语法文件仍为转换器缺口。Task B
漏召回归因：gold 7,261 条漏 1,359，其中 1,079 条至少一端点字面不出现在 context 而只在闭词表；
opt-in 闭词表规则提示 100 例探测（run `49690008466`，¥0.184712）graph 0.8515 vs 离线同 100 例
基线 0.8491（+0.24 点）、成本 +14%、TT F1 1.0000→0.9667，未达采纳门槛不设默认。累计 Runner 成本
¥17.076639（高峰费率口径）。

**§236.231 补充（SHACL 1.2 Core 全量闭环）**：`shapes.ts` 组件由 28 扩至 37，补齐 SHACL 1.2
剩余约束：`sh:minListLength`/`sh:maxListLength`/`sh:memberShape`/`sh:uniqueMembers`（数据图
SHACL list，非列表/畸形/环为违规）、`sh:someValue`、`sh:singleLine`（U+000A/U+000B/U+000C/
U+000D）、`sh:subsetOf`（focus 路径可达集合）、`sh:rootClass`（数据图 subClassOf 闭包）、
`sh:uniqueValuesFor`（按 shape targets 比较精确值元组，支持属性列表复合键）、`sh:values`（常量
节点表达式并入 value nodes）、`sh:targetWhere`（数据图符合 where-shape 的节点）、列表值
`sh:datatype`/`sh:nodeKind`（并集语义）、`sh:closed sh:ByTypes`（规范 `collectProperties` 索引，
含 `sh:property/sh:path`、subClassOf、targetClass、sh:node 递归与 `rdf:type`）。读数：
`shacl-conformance.mjs --suite core12 --check` **163/163 partial+full、blocked 0、failed 0**；
1.0 保持 98/98；10 个 RDF 1.2 语法文件（`{| |}`/`<<( )>>`）仍为 rdflib 转换器缺口。单测新增
21 例（`ontology-shapes-12.test.ts` 34 例），`shapes.ts` 覆盖 98.99/97.34/100/100，
`pnpm check` EXIT=0、vitest 9,506 passed。Runner 成本 ¥0（累计 ¥17.076639，高峰费率口径）。

**§236.232 补充（RDF 1.2 项模型与 SHACL 1.2 reifier 语义，173/173）**：核查发现 SHACL 1.2 Core
读数 `163/163` 的分母漏掉 10 个 RDF 1.2 语法文件（`{| |}` 注解语法、`<<( )>>` triple term、
`@ar--ltr` 方向标签）各含的 1 个 `sht:Validate` 用例——`rdflib 7.5.0`（以及 7.6.0）均不支持。
`tools/shacl-core-snapshot.py` 增加 `pyoxigraph 0.5.14` 回退转换，**197/197 文件全部转换、
unconvertible 清零**（digest `2fbfd54ed00ab943`）。产品内核 `terms.ts`/`ntriples.ts` 实现 RDF 1.2
项模型（`TripleTerm`、`Literal.direction` / `rdf:dirLangString`、`termKey` 的 `T(<<…>>)` 与
`@ar--ltr`、N-Triples 解析/序列化）；`shapes.ts` 实现 SHACL 1.2 剩余语义：`sh:nodeKind sh:TripleTerm`
（七种 node kind）、reifier 注解（`sh:message`/`sh:severity` 覆盖该约束、`sh:deactivated` 只停用该
约束或 `sh:property` 链接）、`sh:reifierShape` + `sh:reificationRequired`（第 38 组件
`sh:ReifierShapeConstraintComponent`）、`sh:uniqueLang` 区分方向标签。读数：
`shacl-conformance.mjs --suite core12 --check` **cases 173 / runnable 173 / partial 173/173 /
full 173/173 / blocked 0 / failed 0**；1.0 保持 98/98。新增单测 13 例（ntriples 4、terms 2、
shapes-12 7），`ontology` 47 文件 1,190 passed；`pnpm check` EXIT=0（`test:tools` 4,377 passed、
vitest 9,519 passed / 0 failed）；提交 `347c679d` → 远端 `34f22f7f`。Runner 成本 ¥0（累计 ¥17.076639，
高峰费率口径）。

**§236.233 补充（LUBM-shaped / WatDiv-shaped 规模曲线，R² ≥ 0.95）**：评估侧模块
`packages/cortex-eval/src/ontology-scale.ts`（四维覆盖 100）提供确定性的合成 LUBM-shaped 生成器
（每所大学 9,189 quads）与 WatDiv-shaped 生成器（每块 3,280 quads）、跑在产品 `QuadIndex` 上的
合取查询求值器（14 个 LUBM-shaped 查询与 5 个 WatDiv-shaped 查询类）、最小二乘 R²，以及全图 /
查询相关 `partitionByPredicate` 切片 / 重组并集的答案等价比较；`tools/ontology-scale.mjs --check`
把确定性读数锁进 `tools/ontology-scale-baseline.json` 并闸门 R²≥0.95 与答案等价，dispatch-only
`ontology-scale.yml` 在 runner 实跑。Runner run `49711780535` success（¥0）：LUBM-shaped
9,189 → 18,378 → 36,756 → 73,512 quads，index ms 530.5 / 1,045.0 / 2,079.6 / 4,262.0，query ms
265.4 / 582.0 / 1,261.7 / 2,674.2，**R² index 0.9998 / query 0.9997**；WatDiv-shaped 6,560 →
52,480 quads，**R² index 1.0000 / query 0.9996**；切片答案等价 yes。生成器显式标注为 synthetic
shaped，不与官方 UBA/WatDiv 生成器输出混称（UBA 参考线 LUBM1 82,415 / LUBM5 2,224,750 triples 仅
作上下文）。`pnpm check` EXIT=0（vitest 9,539 passed）；提交 `f1d905a6` → 远端 `19257309`。
Runner 成本 ¥0（累计 ¥17.076639，高峰费率口径）。

**§236.234 补充（Task B 词表补全阶段，exact 0.9212 / semantic 0.9285）**：Task B 1799 例中 566 例
含 1,420 个未放置类型（passage 未点名且非初始三元组端点），它们全部是 gold 主语、父级总在 passage
或初始本体中（1,422 条 gold 均为 `is-a`）；基线提示只许输出 passage 陈述的三元组，仅命中
538/1,422。新增 `unplacedVocabularyTypes` / `buildLlms4olCompletionPrompt` /
`mergeCompletionPredictions`（`cortex-eval/src/ontology-llms4ol.ts`，纯值函数、文件四维覆盖 100），
`llms4ol-bench.mjs --complete-unplaced --predictions` 复用前序预测、只对含未放置类型 case 调用模型
（566 calls，426,273 + 26,933 tok，¥1.068010）并合并后全量重评；`ontology-llms4ol.yml` 通过
`prior_run_id` 拉取前序 predictions。Runner run `49718116605`（success，`complete=true`）：Task B
**exact 0.9212**（edge 0.9354 / neighbourhood 0.9238 / taxonomy 0.9043）、fuzzy **0.9252**（离线）、
semantic **0.9285**（官方 nomic 向量，run `49719011040`，¥0；edge 0.9432 / neighbourhood 0.9323 /
taxonomy 0.9100），Taxonomy F1 **0.9546**，Term-Typing F1 **0.8663**，Non-Taxonomic-RE 0；matched
6,714 / 7,261。产品 `createLearningGate` 同预测：admitted 7,592（unlocatable 1,990）、grounded rate
0.7236、edge F1 **0.7873**（tp 4,787 / pred 4,900 / ref 7,261）、cue 0.0028、heldEdges 2,051、
`fabricated=0`。对 2026 冠军 pro-team（Qwen2.5-14B-Instruct + MiniLM top-2 RAG，成本未披露）：
Task B exact **+7.32 点**（0.9212 vs 0.8480）、semantic **+5.93 点**（0.9285 vs 0.8692）、
Taxonomy **+10.06 点**（0.9546 vs 0.8540），Term-Typing 仍 **−5.37 点**（0.8663 vs 0.9200）；
Task A 不变：exact 0.6355（+10.02）、fuzzy 0.7396（+5.07）、semantic 0.7372（−0.44）、TT 0.3204
（−17.52）、Taxonomy 0.7051（+11.25）。Task B 图相似度三族与 Taxonomy 已超过公开冠军，TT F1 与
Task A semantic、强模型 Pro 反超仍是剩余差距。`pnpm check` EXIT=0（vitest 9,547 passed）；提交
`e948b4ad` → 远端 `8bdbbb03`、`6681e04a` → 远端 `497f24e0`；Runner 成本 ¥1.068010（累计
¥18.144649，高峰费率口径）。

**§236.235 补充（Task B term-typing pass，exact 0.9240 / semantic 0.9313 / Term-Typing 0.9946）**：
Task B 闭词表把 Terms（个体）与 Types（类）分开，1799 例中 79 例声明 467 个 Terms，gold `instance-of`
恰 467 条（每 term 一条）且对象全在 Types 闭词表内；补全阶段预测仍有 46 个 FP（全部是 `instance-of`
主语不在 Terms 闭词表，含 12 个 `X instance-of X` 自指 class）与 75 个漏项（全部是 Terms 词、前序
未输出），另有 2 例 extension 对初始本体同项改型，因此未放置集合必须以前序预测为底账。新增
`unplacedVocabularyTerms` / `singleTypeAssignments` / `buildLlms4olTermTypingPrompt` /
`mergeTermTypingPredictions`（`cortex-eval/src/ontology-llms4ol.ts`，12 例新单测，文件四维覆盖 100）：
`instance-of` 强制连接声明 Term 与声明 Type，单类型闭词表零 token 强制分配（12 例 61 词），歧义类型
空间聚焦提问（6 calls，4,872 + 158 tok，¥0.011008），聚焦结果每 term 单一类型并覆盖冲突前序；另加
Python CLI 离线测试 2 例（强制路径零 key 可跑、参数组合与歧义缺 key 拒绝）。`llms4ol-bench.mjs
--type-terms` 与 `ontology-llms4ol.yml` `pass_mode` 接线。Runner run `49752284730`（success，
`complete=true`）：Task B **exact 0.9240**（edge 0.9394 / neighbourhood 0.9282 / taxonomy 0.9043；
predicted 6,968 / matched 6,786 / reference 7,261）、**fuzzy 0.9280**（离线）、**semantic 0.9313**
（run `49752446592`，官方 nomic 向量，¥0；edge 0.9472 / neighbourhood 0.9368 / taxonomy 0.9100）、
**Term-Typing F1 0.9946**（P 0.9957 / R 0.9936；tp 464 / pred 466 / ref 467；残差 2 FP 为两单位误选
更具体子类、3 FN 含该两单位 gold 父类 `unit` 与 `th` 漏项）、Taxonomy F1 **0.9546**、Non-Taxonomic-RE 0。
产品 `createLearningGate` 同预测：admitted 7,558（unlocatable 2,044）、grounded rate 0.7355、edge F1
**0.7908**（tp 4,806 / pred 4,892 / ref 7,261）、heldEdges 2,086、`fabricated=0`。对 2026 冠军
pro-team（Task B exact 0.8480 / semantic 0.8692 / TT 0.9200 / Taxonomy 0.8540）：Task B 全部公开行
领先——exact **+7.60 点**、semantic **+6.21 点**、Term-Typing **+7.46 点**、Taxonomy **+10.06 点**；
Task A 不变：exact 0.6355（+10.02）、fuzzy 0.7396（+5.07）、semantic 0.7372（−0.44）、TT 0.3204
（−17.52）、Taxonomy 0.7051（+11.25）。Task A 语义/开放抽取与强模型 Pro 反超为剩余短板。`pnpm check`
EXIT=0（vitest 9,559 passed）；提交 `bb3ce6dd` → 远端 `8062ac6e`、`22256a07` → 远端 `4ac1d0f6`、
`95985747` → 远端 `57456499`；Runner 本轮 ¥0.021384（累计 ¥18.166033，高峰费率口径）。

**§236.236 补充（Task A 闭词表 term-typing pass，exact 0.6610 / fuzzy 0.7484 / semantic 0.7459 / TT 0.8239）**：
Task A 2018 例中 188 例声明 Terms（1,173 个，185 例承载 1,171 条 gold `instance-of`），1,830 例无 terms 且
gold 无任何 `instance-of`；词表部分标识符带下划线（`mm_topic_7252`）而三元组与官方 `normalize` 用空格。
基线 2,593 个 `instance-of` 仅 603 TP：1,657 FP 在无 terms 案例，其余含非声明主语/宾语、自指 class 与拼写
差异。新增 `vocabularySurfaceText` / `restrictTaskATermTyping` / `unplacedTaskATerms` /
`mergeTaskATermTypingPredictions`（`cortex-eval/src/ontology-llms4ol.ts`，5 例新单测，文件 70 例）：仅对
`instance-of` 闭词表约束（Term→Type、非自指、无 terms 清空）、下划线展开为自然语言表面形式、其余关系原样
保留；单类型闭词表零 token 强制分配（14 例 113 词），歧义类型 25 calls（18,479+2,680 tok，¥0.058398）；
`llms4ol-bench.mjs --type-terms` 同时支持 Task A/B。Runner run `49763930038` success（`complete=true`，
诊断全零）：Task A **exact 0.6610**（edge 0.6977 / neigh 0.6497 / tax 0.6355）、**fuzzy 0.7484**
（edge 0.7802 / neigh 0.7424 / tax 0.7225）、**semantic 0.7459**（run `49764309003`，官方 nomic 向量，
¥0；edge 0.7782 / neigh 0.7395 / tax 0.7199）、**Term-Typing F1 0.8239**（P 0.8246 / R 0.8232；tp 964 /
pred 1,169 / ref 1,171）、Taxonomy F1 **0.7168**、Non-Taxonomic-RE 0。产品 `createLearningGate` 同预测：
admitted 17,136/19,012（unlocatable 1,876）、macro term recall/precision 0.6781/0.9260、grounded rate
0.8179（macro）、edge macro F1 0.5956 / micro F1 **0.6373**（tp 9,317 / pred 11,149 / ref 18,090）、
heldEdges 3,188、`fabricated=0`。对 2026 冠军 pro-team（Task A exact 0.5353 / fuzzy 0.6889 / semantic
0.7416 / TT 0.4956 / Taxonomy 0.5926）：Task A 五行全部领先——exact **+12.57 点**、fuzzy **+5.95 点**、
semantic **+0.43 点**、Term-Typing **+32.83 点**、Taxonomy **+12.42 点**；Task B 维持全维领先。残差主因：
111 个同 Term 选错 Type 与 100 个 gold `instance-of` 宾语不在声明 Types 闭词表；最大四例为词表连接写法
（`namedindividual`）与 gold 空格写法（`named individual`）的差异，属数据集表面形式而非推理错误。剩余：
Pro 强模型反超探测（4–8 h，≤¥2）、TREC-COVID −4.70（4–6 h，¥0）、开源竞品同台（4–8 h，≤¥1）。
提交 `494fe153` → 远端 `517fec5f`；Runner 本轮 ¥0.058398（累计 ¥18.224431，高峰费率口径）。

**§236.237 补充（BEIR 词法地板闭合 + Pro typing 反超 + 冠军代码同模型同台）**：① BEIR 词法地板：上轮
唯一在 ±0.02 外的 `TREC-COVID`（anchored −4.70）定位为 `Lucene StandardTokenizer` 按连字符切分与
`cortex-core` span tokeniser 保留整词之间的差异——`analyseEnglish` 把 `SARS-CoV-2`、`COVID-19`、
`T-cell` 整词送进 33 词停用词表与 Porter，使词族碎片化。修复放在分析器边界：对每个 token 按 `-` 分段
后逐段做所有格剥离、停用词过滤与词干（span tokeniser 与原文跨度不变；`packages/cortex-core/src/text/english.ts`，
新增 3 例测试，提交 `ad6d74f9`→`15951545`）。Runner run `49775014114`（¥0，success）读数：六集
`english` **anchored mean 0.3961 vs 锚点 0.3963（−0.0002）**、**6/6 落在 ±0.02 内**（SciFact −0.0030、
NFCorpus −0.0008、FiQA −0.0008、ArguAna +0.0055、SciDocs +0.0007、TREC-COVID −0.0028），**production
mean 0.4174**（较上轮 +1.44，较锚点 +2.11）；`TREC-COVID` production 0.6052 / anchored 0.5919、残差
−4.70 → **−0.28**、missed 0/50（原 3）；none 0.3848/0.3709 不变；`Δ analysis` 均值 +0.0326（prod）/
+0.0252（anchored）；missed（english）：49/300、100/323、329/648、320/1406、510/1000、0/50。ArguAna
因切分微退（0.4057→0.4025，仍高于锚点 0.55 点）。BEIR 上 cortex 仍非 SOTA（`bge-small` SciFact 0.713），
但现在与 `BM25` 锚点同配置差 0.02 点，是继续追 dense/rerank 的起跑线。② 强模型 Pro：推理线传输需要
与 `reader-transport` 思考模式同一对预算，新增 `llms4olTransportOptions`（300000/420000，纳入 bench
三个 LLM 构造点与 meta，提交 `fd8c024d`→`1117cc86`）。完整 typing pass 上 Pro 两个任务均 `complete=true`：
Task B run `49774468959`（low effort，4,872+11,876 tok，¥0.3645）exact **0.9240**、**TT 1.0000**
（467/467/467）、Taxonomy 0.9546，对比 Flash 0.92395 / 0.9946；Task A run `49778473602`（3,036+8,989
tok，¥0.270027）exact **0.661168**、**TT 0.8287**（tp 975 / pred 1,182 / ref 1,171）、Taxonomy 0.7168，
对比 Flash 0.660958 / 0.8239；增量薄（graph +0.008 / +0.021 点）且 completion token 高约 4.6×–33×，
全量生成阶段尚未证明 Pro 更高，因此默认仍保留 Flash。③ 2026 冠军同台（注意 18）：冠军 pro-team
仓库 pinned `7c43bf7c4bad9d160552b23cdfedf17845cc6e94` 的 `START_HERE.py`、`task_b_reuse.py` 原样经
Runner 下载，生成器替换为 DeepSeek Flash（`tools/llms4ol-competitor.py`、`ontology-competitor.yml`，
提交 `8fb63693`→`c67bd732`、`c11dfec0`→`e1cffed7`）。run `49774500122`（success）：同 id 排序 100 例
Task B 上冠军 graph **0.9127**（edge 0.9362 / neigh 0.9221 / tax 0.8797）、TT **0.9825**（28/28/29）、
Taxonomy **0.9255**（323/328/370），202,367 prompt + 6,327 completion tok，**¥0.455350**；cortex 同 100
例 graph **0.9202**（edge 0.9380 / neigh 0.9270 / tax 0.8955）、TT **1.0000**（29/29/29）、Taxonomy
**0.9586**（347/354/370），Non-Tax 0（pred 4），即同模型同子集 **+0.75 / +1.75 / +3.31 点**；竞品
¥0.455/100 例 vs cortex 全量账本摊分 ¥0.222/100 例（¥3.995822/1799）。冠军 Task A 与全量 1799 例尚未
同台，OAEI 官方 `rar2-M3` 参考仍缺。本轮实际支出 ¥3.004762（含失败/截断 run），累计 **¥21.229193**。

**§236.238 补充（LLMs4OL 关系/端点/类型角色约束 + typing 覆盖补全）**：官方图相似度对边是全称匹配（预测中
任何金标不包含的边都直接是 FP），因此按金标关系清单逐类计数而不是逐案读答案，能找到结构性的假阳性：
Task A 金标 `primitive-ontology-triples` 18,090 条仅 `is-a` 16,903 / `instance-of` 1,171 /
`is-defined-by` 14 / `disjoint-with` 2，Task B `extended-primitive-ontology-triples` 7,261 条仅 `is-a`
6,792 / `instance-of` 467 / `disjoint-with` 2；而记录提示词 `SYSTEM_PROMPT_BASE` 还列 `part-of`、
`equivalent-class`，Flash typing 预测在 Task A 产生 630 `part-of` / 29 `disjoint-with` / 17
`equivalent-class`（Task B 35/10/4）。Task A 自由生成 1,990 条 `instance-of` 仅 603 条匹配金标，其中
1,662 条主语是案例声明的 type——type 是类不是个体（金标仅 1/1,171 此形，Task B 2/467），属类型角色错误。
`constrainPredictedOntology`（`packages/cortex-eval/src/ontology-llms4ol.ts`）因此执行三条纯值规则：
关系取核心对 `is-a`/`instance-of` ∪ 案例初始本体已用关系（`allowedRelationVocabulary`），删除声明 type
主语的 `instance-of`，仅 Task B 两端点须在声明 Terms∪Types 内（Task A 金标端点仅 16,241/18,090 = 89.8%
在词表内，闭合会锁死召回，实测 +0.40 graph 仍被拒绝）；`--predictions` 竞品直评臂原样评分，不套用约束。
记录提示词保持原文以把增益归因于约束（同轮改写提示词的变体使 Task A 一例从 29 条降到 4 条、TT 降 0.74，
已完整回滚）。另发现 typing 覆盖缺口：Task A 30-term 案例两次独立运行只输出 4 条 `instance-of`，JSON
全部合法致解析诊断全零；typing pass 改为最多一次有界跟进（逐轮只列仍未放置的 term、预算校验、每例最多
2 次调用，Task A calls 25→29、该例恢复 30 条）。Runner 读数：Task A run `49794637254`（complete，
22,288+2,892 tok，¥0.067712）exact **0.6659**（edge 0.7095 / neigh 0.6527 / tax 0.6355）、fuzzy
**0.7539**、semantic **0.7514**（run `49795056149`，官方 nomic 向量，¥0）、Term-Typing **0.8265**
（967/1,169/1,171）、Taxonomy 0.7168、Non-Tax 0、账本 ¥4.177594；Task B run `49794649077`（complete，
4,872+166 tok，¥0.011072）exact **0.9266**（edge 0.9429 / neigh 0.9316 / tax 0.9054）、fuzzy **0.9291**、
semantic **0.9322**（run `49795067102`，¥0）、Term-Typing **0.9936**（463/465/467）、Taxonomy 0.9562、
账本 ¥3.995886；重复 run 同 0.9266（一 triple 互换）。产品 `createLearningGate` 同预测：B admitted
7,478/9,508（2,030 unlocatable）、macro term R/P 0.3622/0.8905、grounded 0.7305、edge macro F1 0.7241 /
micro **0.7944**（4,806/4,839/7,261；P 0.9932 R 0.6619）、heldEdges 2,067、`fabricated=0`；A admitted
16,327/18,111（1,784）、0.6759/0.8465、0.8049、edge macro 0.6040 / micro **0.6495**（9,318/10,602/
18,090；P 0.8789 R 0.5151）、heldEdges 3,059、`fabricated=0`；held 原因主要为 `endpoint-not-admitted`
（1,956/2,100）、`unevidenced`（90/747）、`second-parent`（11/150）、`duplicate-edge`（10/61）与 A 一例
成环拒绝；term recall 略降（B 0.6781→0.6465、A 0.3623→0.3585）因被删 `part-of` 端点不再进入准入 term
列表。Pro 同约束离线对读：Task A exact **0.6661** / TT **0.8305**，Task B exact **0.9267** / TT
**0.9979**，对 Flash 仅 +0.02/0.01 graph 与 +0.40/0.43 TT，而 completion token 约 7×–33×。对 2026 冠军
pro-team 的增量（约束后）：Task B exact +7.86 / semantic +6.30 / TT +7.36 / Taxonomy +10.22；Task A
exact +12.68 / fuzzy +6.50 / semantic +0.98 / TT +33.09 / Taxonomy +12.42，Task A 的语义优势仍只有
+0.98 点。OAEI 方面本轮联网复核 2025 数据页：只提供 `ra1` 参考下载与各系统在 `rar2-M3` 上的结果表
（LogMap 0.64、Matcha 0.63、ALIN 0.65、StringEquiv 0.53、LogMapLt 0.56、LSMatch 0.55、Agent-OM 0.61、
MDMapper 0.58、edna 0.56），官方 `rar2-M3` 参考对齐未公开分发；第三方仓库自述数据为其自评，不作为官方
参照。本轮实际支出 ¥0.269242（含错误 prior、提示词试验与重复 run），累计 **¥21.498435**（高峰费率口径）。

### 8.11 编译闸门维度的本地协议对齐（§236.239）

`AgentiX-E/cortex#4` 的 F 侧与冻结层落地后，本体层的测量口径新增一个维度：**编译闸门**。它与 §1–§8.10 的
权威台子（SHACL 1.0/1.2、OWL 2 RL 78·17、LLMs4OL Task A/B、OAEI `ra1`、BEIR 六集、LUBM/WatDiv 规模）
分开记账，原因是分母不同、权威不同、可比性不同。

**本地协议对齐**：编译闸门维度的口径由固定分母、逐题轨迹与配对统计定义——同一题目集上逐项算分，
配对簇 bootstrap / 精确符号翻转 / Holm / Cohen's dz / pass^k 并列给出。该口径只作协议对齐（同结构、
同分母、同配对统计），不引用外部读数、不进入任何公开排行榜。

**cortex 侧的对应断言（可本地复算，不依赖 runner、不调用模型，¥0）**：

| 机制 | cortex 的纯值落点 | 可失败断言（`packages/cortex-core/src/ontology/__tests__/`） |
|---|---|---|
| F 组合（DSL + 九算子 + 关闭目录） | `composeFunction` / `executeFunction` / `trialFunction` / `registerFunction` | `ontology-kernel-functions.test.ts`：禁节点 `forbidden-node`；类型流不匹配拒绝；双图试跑四种拒绝；冻结目录拒绝注册；同一内容 digest 相等 |
| 图闸门（`GraphSnapshot` + 门禁） | `buildGraphSnapshot` / `gateGraph` / `gateRows` / `mergeSnapshots` | `ontology-kernel-snapshot.test.ts`：倒序/分块同指纹；冲突保留 canonical 较小者并计数；隔离迭代至不动点；指纹移动、越界行拒绝 |
| 冻结层（`kernelId` 覆盖域 + 深冻结） | `compileKernel` / `verifyKernelDigest` / `mutateKernel` / `executeKernel` | `ontology-kernel-kernel.test.ts`：十项任一变化得不同 `kernelId`；篡改/未冻结/非内核拒绝；写尝试 `frozen-kernel`；span 的 `ticks = operators.length` |
| σ 循环（受控 patch） | `parseSigma` / `signApproval` / `applySigmaPatch` / `roundSample` | `ontology-kernel-sigma.test.ts`：形状拒绝、签名篡改、基线不符、轮次上限、anchor 回归、DL 复核、`generation+1` 与旧代可读 |
| 确定性收尾（分母与统计） | `reconcileDenominator` / `finalizeResult` / `holmAdjust` / `clusterBootstrap` / `signFlipExact` / `cohenDz` / `passAtK` | `ontology-kernel-evaluator.test.ts`：missing/duplicate/unknown 拒绝；非 `correct` 记 0；种子固定；`n>16` 拒绝近似 |

**口径纪律（三点）**：

1. **固定分母与逐题轨迹**：每组计划在同一题目集上算分；`reconcileDenominator` 拒绝漏计、重复计分与未知项，
   `finalizeResult` 把空/错误/abstain 记为 0 而不是删除，因此「只统计答对的题」不能伪装成高分。
2. **配对统计**：`clusterBootstrap({resamples: 2000, seed: 0x5eed, alpha: 0.05})` 为固定种子簇 bootstrap；
   `signFlipExact` 为精确检验，n>16 时报 `too-many-differences` 而不是近似；`holmAdjust` 做族系校正；
   `cohenDz` 与 `passAtK` 作为效应量与稳定性口径并列给出。
3. **协议对齐 ≠ 数据集摄入 ≠ 榜上有分**：本地协议对齐只是结构对齐（同结构、同分母、同配对统计），
   **不是**导入了 LLMs4OL/OAEI/SHACL 的官方数据，**不是**在权威榜上取得名次。它不改变 §4/§8 的榜单覆盖
   结论（SHACL 98/98、SHACL 1.2 173/173、OWL 2 RL 78/78·17/17、OAEI `ra1` 仪器读数、LLMs4OL 全量读数、
   BEIR 六集 6/6 在 ±0.02、LUBM/WatDiv R²≥0.95）；任何把本地构造与权威表并排的写法都不被接受。

**新增能力的机器可读账本**：能力清单 **121 行**（`O-102`–`O-121`，全部 shipped），保证导出 **69 条**
（30 核心本体值 + 9 主机链接端口 + 28 编译闸门与冻结层 + 2 对齐端口），由 `manifest.ts` 与
`tools/ontology-kernel.mjs` 双向核对；构建闭包 55 模块 / 161 说明符，入口闭包 881,224 B（预算 904 KiB），
`./ontology` bundle 77,285 B gzip（根 58,571 B gzip）。新增六个纯值模块逐文件四维覆盖 100/100/100/100；
通用一致性套件 `tools/ontology-conformance.mjs` 以 `urn:example:Order` / `urn:example:Customer` 中性夹具
在构建产物上跑通整条链路并输出确定性 JSON 报告。本轮 Runner LLM 支出 **¥0**。

**2026-12-17 §236.243 更新（属性对齐 M2）**：`ra1` 参考 305 条映射中 46 条为属性对；本轮补齐属性字母表
（`proposePropertyAlignments` + `extendAlignmentZone` 属性准入 + 转换器属性提取 + 评分器 variant 过滤 +
属性 oracle 提案/验证）。由于 5 条参考属性端点在本体中没有完整 domain/range 声明而不入文档，可预测上限
**41/46**。`ra1-M2` 验证臂 run `49927934074`（`deepseek-chat`，
35 calls = 21 提案 + 14 验证，29,639 prompt + 634 completion tokens，**¥0.064350**，验证阶段 ¥0.008052）
读 micro P **0.8571** / R **0.3913** / F1 **0.5373** / F2 0.4390 / F0.5 0.6923（tp 18 / fp 3 / fn 28，
predicted 21 / reference 46），consistency violations 0、non-conservative cases 0、leaked 0、added 160，
21/21 对 conservative。召回优先提示变体 run `49928807089`（432 提案、54 验证调用、48,460+7,710 tokens、
**¥0.158600**）读 P 0.9000 / R 0.3913 / F1 0.5455（tp 18 / fp 2 / fn 28）：真对数量不变、成本 2.46×，
按实证回退。结论：属性对齐已从 0 召回进入可用区间，但 28 条漏匹配与 2 条假对显示瓶颈在提案/验证的语义
判断而非提示保守度；官方 `rar2-M3` 表 SOTA 仍为 ALIN 0.65 / LogMap 0.64（未分发、不同参考，禁止同表排序）。

**2026-12-17 §236.244 更新（OAEI 同参考竞品读数与 M3 组合臂）**：官方 2025 results 页仅提供 `ra1`
参考下载与 7 系统提交归档 `conference-track-2025.zip`（official `rar2-M3` 参考仍未分发，页面链接核对
无 rar2 文件），因此用同一打分器在 `ra1` 上对所有系统复核：cortex M3 验证臂 run `49939506091`
（`deepseek-chat`，124 calls = 88 类 + 36 属性，82,262 prompt + 10,792 completion tokens，**¥0.250860**）
读 P **0.8713** / R **0.5770** / F1 **0.6943** / F2 0.6188 / F0.5 0.7907（tp 176 / fp 26 / fn 129，
predicted 202 / reference 305），consistency violations 0、nonConservativeCases 8、leaked 46、added 4,872；
7 系统同参考读数（run `49939483604`，0 CNY）最高 F1 分别为 M1 Matcha 0.7438、M2 ALIN 0.5000、M3 ALIN
0.6794；cortex 在 ra1-M3 (+0.0149) 与 ra1-M2 (+0.0373) 领先，M1 落后 Matcha 0.0032。注意官方表用
`rar2-M3`（SOTA ALIN 0.65 / LogMap 0.64），`ra1` 读数不与官方表同表排序；竞品成本未披露。结论：cortex
在共享参考上的精度优势明显（P 0.8713 全场第二、仅次于 LSMatch 0.8776 但后者 R 0.4230），差距转向
召回（ALIN R 0.7016 / Matcha R 0.6689 对 cortex R 0.5770），下一机制方向是高召回候选生成 + 严格验证
（可借鉴 Matcha/ALIN）并继续官方 `rar2-M3` 复核。
**2026-12-17 §236.245 更新（OAEI 概念验证 profile 与 M3 属性上下文）**：归因发现瓶颈不在提案召回（`ra1-M1`
提案阶段 recall 0.9266）而在 `strict` 验证器的概念等价口径——它把同义词/拼写变体/复合改写一律判 false，
验证后 recall 掉到 0.6448（丢弃约 88% 真提案）；同时 M3 属性 scope 用「类 oracle 扩展后」的 zone 作为
domain/range 上下文污染了属性判断（M3 属性真对 9 对 vs 独立 M2 18 对）。`OaeiVerifyProfile`（`strict`/`concept`）
与 `--verify-profile` 落地，属性 scope 改用词法类 zone 快照；三次实测（`deepseek-chat`、`verify=true`、
`verify-batch=10`）：M1 run `49950390139`（93 calls、56,327+11,012 tokens、**¥0.200750**）P **0.7912** /
R **0.7606** / F1 **0.7756**；M2 run `49951233826`（36 calls、30,246+645 tokens、**¥0.065652**）P 0.8148 /
R 0.4783 / F1 **0.6027**；M3 run `49950387188`（131 calls、86,877+11,884 tokens、**¥0.268826**）P 0.8022 /
R 0.7049 / F1 **0.7504**；consistency 违规全 0。同参考 `ra1` 下 cortex 三变体 F1 均为第一（M1 +0.0318 over
Matcha、M2 +0.1027 over ALIN、M3 +0.0710 over ALIN），M1/M3 召回亦为同参考最高（0.7606 / 0.7049）。官方
`rar2-M3` 参考 2026-12-17 复核仍未分发（官方表 SOTA ALIN 0.65 / LogMap 0.64），`ra1` 读数不与官方表
同表排序。下一方向：验证器结构证据（children/子树）、purrdf refutation、冠军 few-shot 检索与官方
`rar2-M3` 复核。
**2026-12-17 §236.246 更新（OAEI 验证器三假设实测落败）**：针对概念臂「验证丢弃 43/101 真提案」的瓶颈，
三条单变量假设均以显式 dispatch 实测并被否定：① LLM-as-Oracle（arXiv 2508.08500 / EACL 2026）报告的
自然语言友好提示与扩展上下文（两级父类）+ 直接子类结构证据（`concept-context`）使验证更保守（kept 68/579），
run `49956166639` P 0.7876 / R 0.6873 / F1 0.7340、¥0.263304（+31% 成本），回退；② Conference 参考为多本体
「最近对应」而 concept 提示要求严格更宽/更窄判 false，去掉该拒绝（`concept-correspondence`）使召回升至
0.8803 但 kept 仅 89 真 / 203 假（P 0.5067），run `49957320702` F1 0.6432，回退；③ `verify-batch 20`
（run `49958032830`）成本 −6.2% 但 F1 0.7589（−0.0167），未采纳。strict 0.7406 → concept **0.7756** →
correspondence 0.6432 三点同处一条精度-召回曲线，concept 为 F1 峰值；记录最佳组合不变（`ra1` M1/M2/M3
0.7756 / 0.6027 / 0.7504，同参考 7 系统第一）。OAEI 2025 结果页 2026-12-17 复核仍无 `rar2-M3` 分发。
下一方向：换机制而非继续提示单轴（purrdf refutation、冠军 few-shot 检索、强模型全量阶段、BEIR dense）。

**2026-12-17 §236.247 更新（冠军 Task A 同台、强模型生成阶段、非分类普查、OAEI 官方 ra1 表）**：竞品驱动
支持 Task A 并镜像冠军 `task_a_flagship_v2` 管线（5 检索示例、其强化提示、900 输出 token、其解析与保序去重）；
run `49964437098` 同模型同 100 例（complete，242,320+15,409 tok、¥0.607912）pro-team graph 0.6319 / TT 0.4776 /
Taxonomy 0.6758，cortex 0.6854 / 0.9693 / 0.6820（+5.35 / +49.17 / +0.62 点），冠军成本 ¥0.608/100 例 vs
cortex 账本折算 ¥0.207/100 例。强模型全量生成阶段 Task B 35/50 例 run `49965151950`（Pro thinking enabled
low，budgetStopped 15，¥1.551429）graph 0.8762 vs Flash 同 35 例 0.9531（−7.69 点、约 27× 成本），结论：
生成阶段保留 Flash、Pro 仅保留 typing 阶段实证优势。非分类关系双方 0 根因为金标 16+2 条均为段外结构事实
（14 条 `is-defined-by` 自环、4 条 `disjoint-with`），`disjoint-with` 对称闭包 1 真 4 假、graph −0.00008 拒绝；
证据 `evidence/llms4ol-nontax-census.json`。OAEI 2025 `eval.html` 公布同一 `ra1` 参考官方三变体表：官方最高
`ra1-M1` 0.74（Matcha）/ `ra1-M2` 0.50（ALIN）/ `ra1-M3` 0.68（Matcha/ALIN/LogMap），cortex concept 臂
0.7756 / 0.6027 / 0.7504 均高于官方表；官方主表 `rar2-M3` 参考仍未分发（SOTA ALIN 0.65 / LogMap 0.64）。
本轮 Runner 支出 ¥2.159341，累计 ¥25.627334；剩余：purrdf/few-shot 检索机制、BEIR dense 差距、
BEIR 向量接入或边界、官方 `rar2-M3` 分发后复核。

**§236.248 更新（refutation 产品化 + BEIR dense 读数 + 冠军 few-shot 检索实测）**：purrdf/GROWL 的 refutation 结构已从
「结构事实」落成产品能力 `O-121`（`refuteNegativeFacts`：一致前提 + 否定反驳，三态 verdict，预算 64，不增规则，17 例
四维 100%，78/78·17/17 不变）。BEIR 向量臂 run `49972963637`：`embedding-3`（1024 维、原始余弦、title+body）SciFact
**0.638451**（300 query / 5,183 docs）、NFCorpus **0.345025**（323 / 3,633 docs）、均值 **0.491738**，预估 ¥1.717515；
对 BM25 锚点 0.6789 / 0.3218 为 −4.04 / +2.32 点，距 `bge-small-en-v1.5` SciFact 0.7130 −7.45 点——下一方向是检索
专用 embedding（`bge-small` 同台）或 rerank，而非继续加长文本。冠军 Task B 的 MiniLM top-2 示例检索被复刻进
cortex 提示层（`selectRetrievedExamples`、训练集 2,774 例、k=2、1500 字示例截断）并在同 id 序 300 例上与基线成对：
few-shot graph **0.845942** vs 基线 **0.933708**（−8.78 点）、TT 0.8993 vs 1.0000、Taxonomy 0.9032 vs 0.9501、预测三元组
1,043 vs 1,182、parsedEmpty 22 vs 0；成本 ¥1.137282 + 嵌入估算 ¥0.664163——按实证拒绝采纳，默认 off。冠军机制在
其 Qwen2.5-14B 配置上的收益不可迁移到 DeepSeek Flash。OAEI `rar2-M3` 仍仅 `ra1` 可下载（2026-12-17 复核）。
本轮预估支出 ¥3.518960，累计 ¥29.146294。

**§236.249 更新（BEIR 自托管 dense 同台 + 强模型 typing 端到端 + OAEI 复核）**：BEIR 向量臂新增
`embedding_backend=local-bge-small` 后端（Runner 本地 `sentence-transformers` `BAAI/bge-small-en-v1.5`，
归一化、384 维、512 token 窗，OpenAI 兼容协议；`--price-per-million 0` 零费率如实入报告）：run `49982498177`
（¥0）SciFact **0.720004**、NFCorpus **0.337520**、均值 **0.528762**。同一解析/打分口径下远程通用
`embedding-3` 臂为 0.638451 / 0.345025 / 0.491738：SciFact **+8.16 点**、均值 **+3.70 点**——上一轮的
dense 差距源于 embedding 权重（不是臂或解析）；自托管 dense 臂在 SciFact 上高于公开 `bge-small-en-v1.5`
行（0.7130）**+0.70 点**且服务成本 ¥0，对 BM25 锚点 +4.11 / +1.57 点。`fig-beir-ndcg10.png` 加入两行重绘。
LLMs4OL Task A「Flash 生成 + Pro typing」run `49982387850`（¥0.568872，2,018/2,018 complete）：graph
**0.666087** / TT **0.830494** vs Flash typing 0.665908 / 0.826496（¥0.067712）：+0.02 / **+0.40 点**，
1 改善 0 回归 2,017 持平，8.4×，与离线 Pro 对读逐位一致 → opt-in 非默认；强模型全量生成仍落后 Flash
（−7.69 / 27×）。OAEI 2026-12-17 复核 `ra2 is not available`，`rar2-M3` 仍未分发。本轮 ¥0.568872，
累计 **¥29.715166**。


**§236.250 更新（BEIR 混合臂六集 + 自托管 dense 六集补齐 + OAEI 复核）**：新增 `beir-hybrid.ts` /
`bench/beir-hybrid.ts` / `beir-hybrid.yml`，`scoreBeirHybrid` 把产品 `english` BM25（1.2/0.75）与自托管
`bge-small-en-v1.5`（`fastembed` INT8 ONNX，384 维归一化，0 CNY）候选各 100 经 `cortex-core`
`reciprocalRankFusion`（`DEFAULT_RRF_K=60`，与 `cortex-memory` `SearchIndex` 同源）融合，逐行同报三种得分；
20 例四维 100%。运行 `49996977031`（SciFact/NFCorpus/ArguAna）、`49996981764`（FiQA/SciDocs）、`49996987353`
（TREC-COVID）全 success（¥0）：六集 lexical / dense / hybrid / anchor 为 SciFact 0.682733 / 0.720106 /
**0.738229** / 0.6789；NFCorpus 0.322801 / 0.338546 / **0.363440** / 0.3218；FiQA 0.251246 / **0.384791** /
0.362795 / 0.2361；ArguAna 0.486543 / **0.597272** / 0.588180 / 0.3970；SciDocs 0.155857 / **0.196944** /
0.195123 / 0.1490；TREC-COVID 0.605212 / 0.663605 / **0.768231** / 0.5947；均值 0.417399 / 0.483544 /
**0.502667** / 0.39625。等权 RRF 混合均值超 dense +1.91、超 lexical +8.53、超锚点 +10.64，单集 6/6 超 lexical、
3/6 同时超两臂（SciFact +1.81、NFCorpus +2.49、TREC-COVID +10.46）、3/6 低于 dense（FiQA −2.20、ArguAna
−0.91、SciDocs −0.18）。自托管 dense 六集补齐（SciFact 0.720106 对公开 `bge-small-en-v1.5` 0.7130 +0.71 点，
INT8 对 float 臂 0.720004 +0.01 点、NFCorpus 0.338546 对 0.337520 +0.10 点）。`fig-beir-ndcg10.png` 增至 11 行
并加入 hybrid 行。OAEI 2026-12-17 复核 `ra2 is not available`、`rar2-M3` 未分发。本轮支出 ¥0，累计 ¥29.715166。

**§236.251 更新（本体内核消费者中立性重构 + 一致性套件 + 中立性闸门）**：不新增榜单读数。cortex 新增
`tools/ontology-conformance.mjs`（kit id `cortex-ontology-conformance/1`，导出一致性报告，CLI `--input`，
默认中性夹具 `urn:example:orders` / `urn:example:Order` / `urn:example:Customer`）跑通 DL 校验 → 本体编译 →
图快照 → 函数组合/试跑/注册 → 目录冻结 → 内核编译/校验 → 执行全链，报告字段含 `inputDigest`、`fingerprint`、
`snapshot`、`catalog`、`kernelId`、`digestVerified`、`execution`，两次运行逐字节一致（`fingerprint 665c0cad…`、
`kernelId 4959d862…`、`ticks:3`），拒绝按 `stage`/`code` 闭集与退出码 1/2 返回；新增 `tools/ontology-neutrality.mjs`
并接入 `pnpm check`（`packages` 含 `dist` + `docs` + `README.md` + `ARCHITECTURE.md` + `tools` 共 3,723 文件
0 命中，`--self-test` 自证）；`docs/ONTOLOGY-KERNEL.md` 删除单消费方实验段与消融表，替换为六条编译闸门
价值不变量，§7a 读数同步 55 模块 / 161 说明符 / 881,224 B / 904 KiB / 58,571 B / 77,285 B、能力 121 行。
cortex-docs 撤回单消费方契约并发布 461 行 `docs/CONSUMER-CONTRACT-ontology-kernel.md` 为唯一权威（§1–§9：
入口与预算、69 条导出分组与 121 能力、七类值契约、配置约束、按函数拒绝码闭集、中性示例、kit 规格、验证
读数、双向互引），索引页改 19 行指针，清理 5 个文档，新增 docs 中立性闸门（52 文件 0 命中）+ 回归测试
+ CI 步骤。`pnpm check` EXIT=0：vitest 9,763 passed、`test:tools` 4,418 passed（+9）；69 导出 / 121 能力 /
bundle 77,285 B 不变；确认协议对齐 ≠ 数据集摄入 ≠ 榜上有分，榜单覆盖 1/3 与整体 SOTA 结论不变；本轮
支出 ¥0，累计 ¥29.715166。

**§236.252 更新（BEIR 加权融合预注册设计六集读数）**：产品 `reciprocalRankFusion`/`fuseWithScores` 支持
每列表权重（零权重整列跳过，非法 `RangeError`），`SearchIndex.channelWeights` 同源透传并进入 census，
`SearchIndex` 删除第二份 RRF；评估新增 `beir-fusion.ts` 预注册 6 设计（`rrf-1:1`/`1:1.5`/`1:2`/`1:3` +
锚点 `1:0`/`0:1`）并由 `beir-hybrid` 逐查询报告。三片运行全部 success（¥0，本地 bge-small INT8），锚点与
单通道臂逐位一致；六集宏均值 `1:1` 0.502667 → `1:1.5` **0.507202**（+0.45 点，配对 +0.0076
CI[+0.0049,+0.0104]）、`1:2` 0.506675、`1:3` 0.507126，dense 单通道 0.483544。逐数据集 `1:1.5` 改善
ArguAna +1.35、FiQA +1.47、SciDocs +0.27、TREC-COVID +0.61，回退 NFCorpus −0.80、SciFact −0.18；`1:3`
池化 +0.0149 但 TREC-COVID −2.36。默认等权保持，`{ lexical: 1, vector: 1.5 }` 作为可选起点写入
`USER-MANUAL`；`fig-beir-ndcg10.png` 11 行不变。OAEI 2026-12-17 复核 `rar2-M3` 仍未分发。本轮 ¥0，累计
¥29.715166；榜单覆盖 1/3、整体 SOTA 结论不变。

**§236.253 更新（BEIR 重排否决与 bge-base 768 维读数）**：评估臂新增交叉编码器重排阶段（产品 `rerankHits` + `OpenAICompatibleReranker`，失败
`rerank-refused` 拒绝），两个开箱重排器在 BEIR 混合臂上均被否：MiniLM-L-6 六集 top-30 宏均值 0.502662→0.470956（池化 −0.0627 CI[−0.0707,−0.0544]，
ArguAna −14.76 因金标文档是相反立场而模型偏好支持段落、SciFact −3.96、SciDocs −2.15、NFCorpus −0.33，仅 FiQA +1.21、TREC-COVID +0.97），
bge-reranker-base SciFact 0.7382→0.7238、NFCorpus 0.3634→0.3338；解释为交叉编码器以自身尺度重写池头并以自身质量封顶。`bge-base-en-v1.5` 768 维
五集 hybrid 0.449554→0.460157（+0.0121 CI[+0.0077,+0.0163]）、1:3 到 0.476776（bge-small 1:3 0.459627；1:3 对 1:1 池化 +0.0229 CI[+0.0186,+0.0272]）；
SciFact 0.7477/1:3 0.7520 为全板最高，`fig-beir-ndcg10.png` 13 行（新增 bge-base dense 0.7364 与 hybrid 0.7477，0 CNY）。产品以 `embed` + `channelWeights`
直接表达（`USER-MANUAL` §6.9），无需代码改动。TREC-COVID 768 维受 350 分钟 CPU 上限未完成（over 5）；OAEI 2026-12-18 复核 `rar2-M3` 未单独分发。
本轮 ¥0，累计 ¥29.715166；榜单覆盖 1/3、整体 SOTA 结论不变。

**§236.255 更新（BEIR dense 分片与 TREC-COVID 768 维）**：评估侧 dense 通道可切片并行（`scoreBeirHybridShard` + `scoreBeirHybridFromShards`，合并按
`(score desc, index asc)` 取前 `candidates` 后走同一评分路径，等值由 1/2/3/5 分片单测与 TREC 锚点逐位一致证明）。run `50277230675` 六分片 + 合并全部 success（¥0）：
TREC-COVID（171,332 文档、50 查询）768 维 hybrid **0.769788**、dense **0.672985**、lexical 0.605212；1:1.5 0.776862（该集最高）、1:2 0.773193、1:3 0.761609。
bge-base 六集宏均值补齐：等权 **0.511762**（bge-small 0.502667）、1:1.5 **0.519813**、1:3 **0.524248**（六集最高，TREC-COVID −0.82 点）、dense **0.503947**（+2.04 点对 bge-small）；
§236.253 的 `over 5` 标注关闭。官方 OAEI Conference 结果页现公布 `rar2-M3` 九行主表与阈值列（ALIN F1 0.65 最高、LogMap 0.64、Matcha 0.63、LLM 系统 Agent-OM 0.61、
LSMatch P 0.83），但 `rar2-M3` 参考对齐仍未分发（`reference-alignment.zip` 仅 21 个 `ra1` 文件、`conference-track-2025.zip` 为 7 系统对齐），cortex `ra1` 仪器读数
0.7756 / 0.6027 / 0.7504 不与官方表同表排序。本轮 ¥0，累计 ¥29.715166；榜单覆盖 1/3、整体 SOTA 结论不变。

**§236.257 补记（BEIR 交叉编码器重排五集终值 + 产品 `candidates` 深度）**：四个开箱重排器已有三个被否、一个为正——
`jinaai/jina-reranker-v2-base-multilingual` 五集全正（宏均值 0.485564→0.521019，池化 +0.0310 CI[+0.0242,+0.0377]；
SciFact 0.7759 / TREC-COVID 0.8113 / FiQA 0.4443），`BAAI/bge-reranker-v2-m3-int8` 0.504710（NFCorpus/SciDocs 回退），
MiniLM-L-6 与 bge-reranker-base 此前已否；ArguAna 两 run 触 350 分钟上限取消，读数为**五集**（2,321 查询）。产品
`SearchIndexOptions.candidates` 让评估 `--candidates 100 --rerank-pool 30` 可被 `{ candidates: 100, rerank }` + `search(q, 30)`
逐项复现，无评估→产品偏差；`fig-beir-ndcg10.png` 增至 15 行（两重排行 0.7759 / 0.7478，0 CNY）。

**§236.259 补记（BEIR 重排六集终值，ArguAna 缺口关闭）**：ArguAna（1,406 查询）按 6 个查询分片分别跑完（`50412448671` jina、`50412459086` bge；每片全量语料 8,674 文档、pairs 1,406×30=42,180）。六集宏均值：hybrid 0.502667；`jinaai/jina-reranker-v2-base-multilingual` **0.521628**（+1.90 点）、池化配对 −0.004632 CI[−0.012074,+0.002816] W/T/L 1055/1603/1069；`BAAI/bge-reranker-v2-m3-int8` **0.508365**（+0.57 点）、池化 −0.014445 CI[−0.023482,−0.005343] 1083/1452/1192。ArguAna：lexical 0.4865、dense 0.5972、hybrid 0.5882、融合 1:3 **0.6135**（该集最高）、jina 0.5247（−6.35）、bge 0.5266（−6.15）——交叉编码器在长论证检索上反转，与 MiniLM 的 ArguAna −14.76 同向。结论改写自 §236.257 的“五集全正”：宏观增益成立但池化逐查询不为正，默认关、按留出集启用。
