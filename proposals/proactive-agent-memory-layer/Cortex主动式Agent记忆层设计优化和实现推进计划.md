# Cortex 主动式 Agent 记忆层设计优化与实现推进计划

> **基线**：`AgentiX-E/cortex` `master` @ `4d799d1`（2027-01-01 22:40 +0800）。8 个发布包：`cortex-ai`、`cortex-core`、`cortex-eval`、`cortex-io`、`cortex-memory`、`cortex-otel`、`cortex-playground`、`cortex-storage`；`packages/*/src` 下 1,297 个 `.ts` 源码文件；相对 `1027046` 的 3 个提交（15 文件 +2,217 行）全部为 SHACL-JS 推理（`cortex-core/src/ontology/js-port.ts`、`shapes.ts`、`index.ts` 经注入端口读取 JS 规则 / 约束组件 / 自定义目标 / 函数，配套 playground `inference.ts` 与三份 `docs/`），与本文的记忆层与会话能力无交集。本文以源码、导出与目录为准；cortex 全量 `pnpm check` 含 40 余个 guard 与构建步骤（根 `package.json` 共 74 个 scripts），实现会话须在自己的 PR 上以 `pnpm check` 与 `pnpm coverage:gate` 为准。
> **文档性质**：设计与实施规格。cortex 侧（记忆层）在本基线中没有任何主动式代码（`grep -rn "proactive" packages/*/src docs cortex-docs` 无命中）。本文提出的模块、类型、状态机、会话连续性与评估臂全部**待实现**，由其他实现会话按本文落点实现并提交；本文不为任何未合入远端的代码标注完成状态。
> **证据规则**：① 基线源码、导出与目录事实（§1，附路径与导出名）；② 公开论文、官方文档与竞品仓库（§2，附 arXiv 号 / 仓库名）；③ 基线门禁脚本的规则（`package.json` 的 `guard:*` 与 `tools/*.mjs`）；④ 明确标注为“目标契约 / 验收门槛”的设计规定。不存在第五类陈述。
> **开关原则**：本文全部新增能力由独立开关控制且默认关闭；不传 `proactive` / `session` 选项时，`CortexMemory` 与既有导出的行为、返回结构与错误码逐项不变。

---

## 0. 结论先行

**决定**：cortex 侧只加**两类 opt-in 能力**——(A) 主动式记忆剖面（开环意图 + 观测 + 已说账本 + 生命周期 + 检索过滤），作为 cortex 的第一等数据；(B) 会话连续性剖面（同一 session 多轮、跨 session 记忆）。感知、决策、执行、模型选择、技能产线与产品入口全部留在 operon；cortex 不实现感知、不调用模型、不依赖 operon。

### 0.1 分工边界（实现会话不得越界）

| 能力 | 归属 | 说明 |
| --- | --- | --- |
| 感知信封、视觉与多模态端口、权重与下载器、双端 fork 的运行时决策、主动式开关的运行时判定、技能管线（R2S / S2S / SkillOpt）、模型选择与发布、HTTP / 二进制入口 | operon（见《Operon 主动式 Agent 记忆层设计优化与实现推进计划》） | cortex 不引用、不复制、不重新实现 |
| 包管理（12 适配器、锁文件解析、策略归一化、SBOM）、环境仓库与执行期环境绑定 | operon（同上，Operon 文档 §3.15、§3.16、§4.13–§4.15） | cortex 不解析锁文件、不引用任何包管理器 / 环境管理器、不读环境目录；技能 provenance 只携带不透明字符串 `environmentKey` |
| 开环意图与观测的存储、生命周期、检索过滤、已说账本、写入门、会话索引与跨会话摘要 | cortex（本文） | 纯算法 + 存储适配，无网络、无模型 |
| 记忆对外契约 | 沿用 operon 侧 `operon.memory.provider` 与 cortex 侧 `SessionAwareMemorySystem` | 两侧通过 provider 适配器桥接，互不依赖 |

### 0.2 需求到机制与落点的映射

| 需求 | 采纳的机制 | 基线现状 | 本文落点 |
| --- | --- | --- | --- |
| 主动发言的记忆驱动（何时开口、说什么） | 开环账本 + 观测日志 + 回显抑制 + 生命周期 + 已说账本 + 写入门 | 无（G1–G5） | §3.1–§3.4、§4.2–§4.5 |
| 同一 session 多次对话 | 沿用并显式化既有 `(sessionId, ordinal)` 轮次身份；会话窗口 + 前序轮次摘要；`beforeTurn` 回显抑制 | 基线 `corpus.ts` 已有 `turnId(sessionId, ordinal)`（`${sessionId}/${六位补零 ordinal}`）与 `CorpusSessionRow`；无摘要、无窗口策略、无活跃会话视图 | §3.6、§4.6 |
| 跨 session 记忆 | 会话注册表 + 会话摘要 + 跨会话检索（受 `owner` / `deviceId` 约束）+ 未决承诺结转（跨会话开环） | 基线有 `owner` / `deviceId` 语义但无会话注册与摘要；开环尚不存在 | §3.6、§4.6 |
| 记忆侧的技能管理面（R2S / S2S / SkillOpt 产物与轨迹） | 技能产物作为带 provenance 的记忆节点；技能使用结果按会话回写；轨迹供验证门控优化读取；provenance 可选携带 `environmentKey`（不透明） | 无技能 provenance 与会话关联（G7），无环境绑定字段（G12） | §3.7、§4.7 |
| 权威测评与验收 | 同一 harness 下的 LoCoMo / LongMemEval / MemBench / MemoryBench / MemoryAgentBench / BEAM 适配臂 + 主动式判定臂 + 配对统计 | `cortex-eval` 有臂与数据集框架，无 proactive / session 臂 | §6.2–§6.4、§4.8 |

### 0.3 硬约束

1. **默认路径零改动**：不传 `proactive` / `session` 选项时 `CortexMemory` 的构造、`remember`、`retrieve`、`answer`、`search`、`consolidateMemoryStore`、`admitTurns` 的行为、返回结构与错误码不变。
2. **zero I/O 边界**：`cortex-core` 是零 I/O 包（Node + 浏览器通用，只允许纯算法与类型）；状态机、门控、决策、重叠判定、会话摘要纯算法放 `cortex-core`；任何 fs、时钟、随机、存储句柄不得出现在该目录。
3. **注入时间**：生命周期、冷却、到期、会话时间全部由调用方传入的 `now` 驱动；模块内不调用 `Date.now()` / `new Date()` / `Math.random()`。
4. **记忆契约不变**：不改 `SessionAwareMemorySystem` 既有成员；新增能力以独立导出与新表提供，schema 变更遵循仓库既有 `additive-within-major` 策略。
5. **不替 operon 做决定**：cortex 只回答“这个开环该不该被提醒、证据是什么、跨会话该带什么上下文”，不决定“要不要发言”；发言策略在 operon。
6. **不新增检索器**：主动式与会话视图复用既有 `SearchIndex` / `retrieve` / `selectSessionBudget` / `selectTurnsWithinBudget`，只加过滤与预算重分配。

### 0.4 模块与依赖分层（目标）

| 层 | 位置 | 内容 | 依赖 |
| --- | --- | --- | --- |
| 纯契约与算法 | `packages/cortex-core/src/proactive/` 与 `packages/cortex-core/src/session/` | `types.ts`、`lifecycle.ts`、`gate.ts`、`decision.ts`、`session-summary.ts`、`session-scope.ts`、`index.ts` | 零 I/O；只导入 `cortex-core` 内部纯模块 |
| 存储适配 | `packages/cortex-memory/src/proactive/` 与 `packages/cortex-memory/src/session/` | `observation-log.ts`、`open-loop-store.ts`、`spoken-ledger.ts`、`proactive-memory.ts`、`session-provider.ts`、`session-registry.ts`、`session-window.ts`、`cross-session.ts`、`skill-provenance.ts` | `cortex-core`（含 `FederatedStorage` 接口） |
| 评估 | `packages/cortex-eval/src/proactive/` 与 `packages/cortex-eval/src/session/` | 开 / 关臂、四类判定、配对统计；LoCoMo / LongMemEval / MemBench / MemoryBench / MemoryAgentBench / BEAM 适配臂 | `cortex-core`、`cortex-memory` |
| 面板 | `packages/cortex-playground/src/` | 会话选择与摘要视图、主动式状态视图（只读展示，不含决策逻辑） | `cortex-core` 类型 |
| 文档与门禁 | `docs/`、`tools/` | 设计文档、契约记录、census 与覆盖率记录 | 无 |

### 0.5 量化价值的口径（指标 → 权威方法 → 门槛）

本文不写未经公开复现的“实测数字”。量化价值统一表述为“指标定义 + 权威协议来源 + 验收门槛 + 判定方式”；门槛值见 §6.4，实现会话按 §6.2 的脚本在公开数据取数后回填结果。

| 价值维度 | 指标 | 权威方法来源 |
| --- | --- | --- |
| 主动提醒时机与内容 | 严格准确率（内容 + 时机联合）、Interrupt F1 / Silent F1 / Turn Macro-F1、PQS、fires/clip、误触发率、配对显著性 | MemoProBench（arXiv:2610.22671）、Pro²Bench 与 PWR 协议（arXiv:2606.04970）、多方可插话基准（全历史 57.8% vs 在线 19.0%） |
| 同会话多轮 | 多轮后的问题命中、指代消解、增量更新（知识更新与弃答） | LongMemEval 五类能力、MemoryAgentBench 增量多轮 |
| 跨会话 | 跨会话检索命中、时间推理、事实更新覆盖旧值 | LoCoMo（arXiv:2402.17753）、LongMemEval（arXiv:2410.10813，ICLR 2025）、BEAM、MemoryArena |
| 记忆质量 | 检索 top-1 / top-k / MRR、准入率、去重率、回显抑制 | 自建 72 决策点标注集（正 / 已解决 / 语义近邻负三类均衡）+ 既有 `admissionCensus` |
| 技能记忆 | 带 provenance 的技能产物检索命中；使用结果反馈后的技能分变化 | MemoryBench 的程序性记忆口径、SkillOpt（arXiv:2605.23904）的 held-out 门控 |

---

## 1. cortex 基线（`master@4d799d1`，源码核对）

### 1.1 包与职责

| 包 | 依赖要点 | 职责与关键目录 |
| --- | --- | --- |
| `cortex-core` | 纯算法与类型（零 I/O，Node + 浏览器通用） | `archive`、`cache`、`consolidation`、`context`、`contradiction`、`credit`、`domain`、`extraction`、`federation`、`feedback`、`graph`、`interfaces`、`knowledge`、`math`、`observability`、`ontology`、`protocol`、`retrieval`、`text`、`triage`、`value`、`vector` |
| `cortex-memory` | `cortex-core` | 会话感知的记忆系统：`CortexMemory implements SessionAwareMemorySystem`、`memory.ts`（`retrieve` / `search` / `answer` / `remember`）、`sessionize.ts`（`admitSessions`、`selectSessionBudget`、`selectTurnsWithinBudget`）、`consolidation.ts`（`consolidateMemoryStore`）、`observe.ts`（`createMemoryObserver`、`MEMORY_SIGNALS`）、`admission.ts`（`admitTurns`、`AdmissionOptions`、`AdmissionCensusBuilder`、`clockAwareValueFunction`）、`provider.ts`（`CortexSessionProvider`）、`corpus.ts`、`sessionize.ts`、`turn-clock.ts`、`envelope.ts`、`disclosure/`、`aggregation/`、`induction/`、`coevolution/` 等 |
| `cortex-eval` | `cortex-ai`、`cortex-core`、`undici` | 评估框架与数据集（`datasets/`）、臂对照（`bench-memory-arm.ts`、`arm-pairing.ts`、`arm-verdict.ts`、`competitor.ts`、`competitor-reader.ts`）、统计与成本（`benchmark.ts`、`efficiency-frontier.ts`、`cost-per-capability.ts`）、检索评估（`beir*.ts`） |
| `cortex-playground` | — | 可交互面板：`agui`、`approval`、`batch`、`cards*`、`consolidation*`、`inference*`、`observability*`、`okf*`、`biopax*`、`clif*`、`capability-map`、`graph-edit`、`dsn*` |
| `cortex-ai` / `cortex-io` / `cortex-storage` / `cortex-otel` | — | 模型调用、IO、存储（含浏览器存储）、遥测 |

### 1.2 基线已有能力（与本文设计直接相关）

| 能力 | 位置与导出 | 说明 |
| --- | --- | --- |
| 记忆系统协议 | `cortex-core/src/protocol/memory-system.ts`：`SessionAwareMemorySystem` | 会话感知记忆的对外形状 |
| 写入门与准入统计 | `cortex-memory/src/admission.ts`：`admitTurns`、`AdmissionOptions`、`AdmissionCensusBuilder`、`clockAwareValueFunction`、`admissionOptionsFrom` | 观测与轮次是否进入长期记忆的既有价值函数与阈值 |
| 会话化与预算 | `cortex-memory/src/sessionize.ts`：`admitSessions`、`selectSessionBudget`、`selectTurnsWithinBudget` | 跨会话选择与轮次预算；主动式与会话连续性直接复用 |
| 轮次身份 | `cortex-memory/src/corpus.ts`：`turnId(sessionId, ordinal)` → `${sessionId}/${六位补零 ordinal}`、`CorpusSessionRow`（每 session 一行索引）、`(sessionId, ordinal)` 索引 | **同 session 多轮的轮次身份与复合主键在基线已存在**；本文只在其上加窗口、摘要与跨会话视图 |
| 合并 | `cortex-memory/src/consolidation.ts`：`consolidateMemoryStore` | 长期记忆合并；跨会话摘要不得改写其行为 |
| 观测与信号 | `cortex-memory/src/observe.ts`：`createMemoryObserver`、`MemoryObserver`、`MEMORY_SIGNALS` | 既有的可观测信号通道 |
| 检索与回答 | `cortex-memory/src/memory.ts`：`CortexMemory.retrieve` / `search` / `answer` / `remember`，census（`admissionCensus`、`lastDeclinedReason`、`lastRetrievedContext`） | 检索计数与近期上下文可直接用于会话摘要与回显抑制断言 |
| 联邦存储 | `cortex-core/src/federation/federated-storage.ts`：`FederatedStorage`；`read-side.ts` | 双端（home / local）存储规则；主动式与会话新表沿用其规则 |
| provider 适配 | `cortex-memory/src/provider.ts`：`CortexSessionProvider` | 把会话检索暴露为 provider 形状；会话连续性与主动式视图需保持同形 |
| 时间与分层 | `cortex-memory/src/turn-clock.ts`、`layer-model.ts`、`layer-store.ts`、`layer-trace.ts`、`layers.ts`、`layer-navigation.ts`、`layer-prompt.ts` | 轮次时间与分层记忆已有设施；跨会话摘要应落在既有分层之上，不新造层模型 |
| 面板 | `cortex-playground/src/`：`consolidation`、`inference`、`okf`、`cards`、`observability` 等视图 | 已有面板协议；会话与主动式视图作为新增只读面板接入 |
| 门禁 | 根 `package.json`：`coverage:gate`（`tools/coverage-per-file.mjs`）、`guard:bundle`、`guard:entry`、`guard:install`、`guard:ontology`、`guard:shacl`、`docs:crosscheck`、`format`、`ledger:check`、`census:check` 等 40 余个 guard | 每个 PR 必须全绿 |

### 1.3 缺口（本文要补）

| 编号 | 缺失 | 归属章节 |
| --- | --- | --- |
| G1 | 无开环账本、无观测日志（无主动式表与存储适配） | §3.1–§3.3、§4.4–§4.5 |
| G2 | 无生命周期状态机、无门控、无决策函数、无已说账本、无回显抑制 | §3.2–§3.4、§4.2–§4.3、§4.5 |
| G3 | 无主动式会话视图与 provider 适配 | §3.5、§4.5 |
| G4 | 无主动式开关（`CORTEX_PROACTIVE`）与配置解析 | §3.4 |
| G5 | 无 `cortex-core` 主动式类型与 `docs/` 对应描述 | §3.1、§4.1 |
| G6 | 无主动式与会话连续性的评估臂 | §6.2、§4.8 |
| G7 | 无技能产物的 provenance 与会话关联（R2S / S2S / SkillOpt 写入记忆时无 `sessionId` 与产物标识） | §3.7、§4.7 |
| G8 | 无会话注册表、无会话摘要、无跨会话检索策略（基线只有 `(sessionId, ordinal)` 轮次身份与 `selectSessionBudget`） | §3.6、§4.6 |
| G9 | 无跨会话的未决承诺结转（开环跨会话存活） | §3.6、§4.5–§4.6 |
| G10 | 无会话与主动式面板（`cortex-playground` 无会话选择与摘要视图） | §4.6–§4.7 |
| G11 | 无 E2E 注册矩阵与跨包（operon ↔ cortex）场景脚本 | §6.3、§4.9 |
| G12 | 技能 provenance 无环境绑定字段（无 `environmentKey` 透传） | §3.7、§4.7 |

**核对方式**：上述“无”的判断基于基线 `4d799d1` 的源码检索（`grep -rn "proactive" packages/*/src docs` 0 命中；`grep -rn "skill.provenance\|SkillProvenance" packages/*/src` 0 命中；`cortex-memory/src/` 无 `proactive` 与 `session/` 目录；`cortex-playground/src/` 无会话摘要视图）。本会话未在该基线重跑 `pnpm check`（需要完整构建、40 余个 guard 与浏览器依赖），因此本文**不**给出 cortex 的测试或覆盖率数字。

---

## 2. 论文与竞品：cortex 视角

### 2.1 MemoProAgent / MemoProBench（arXiv:2610.22671）

- 借：开环意图必须带状态与到期；触发窗口与“内容 + 时机”联合评分；图组织记忆＋“值得打断才放行”的门控；抑制过早与重复触发；无训练 harness 与 RL 两档结果的分层报告方式。
- 不借：把记忆与 agent 耦合在同一进程；用 RL 更新权重；把记忆做成单模型端到端（cortex 只提供确定性检索与过滤）。

### 2.2 PWR / Pro²Bench（arXiv:2606.04970）与多方可插话基准

- 借：计划状态显式化（Plan → Watch → Recover）与决策点级指标（Interrupt F1、Silent F1、Turn Macro-F1、PQS）。cortex 侧对应“开环意图带计划步与当前步”，使“该不该提醒”可被确定性判定。
- 借：负样本（应沉默）与正样本同权；早触发要有惩罚（避免“说了对的但说得太早”被算作成功）。
- 不借：为主动式单独训练判定模型。

### 2.3 SkillOpt（arXiv:2605.23904）与 MemoryBench 的程序性记忆口径

- 借：技能作为可演化外部状态，演化必须有 held-out 验证门控；技能使用轨迹是记忆的一部分。
- cortex 侧落点：技能产物写入记忆时带 provenance（产物 id、类型、引用的 `sessionId`）；技能使用结果按会话记录，供 operon 侧的验证门控优化读取（§3.7）。

### 2.4 竞品记忆系统的架构借鉴

- **Mem0**：写入前抽取 + 去重，混合检索 → 借“写入前去重”，不借其托管服务。
- **Zep / Graphiti**：时序知识图谱与事实有效期 → 借“事实带时间区间”，观测与承诺需可过期、可被新事实覆盖。
- **MemOS / EverOS**：记忆分层与预算 → 借“分区与预算”，不借其运行时依赖。
- **A-MEM**：写入时建链 → 借“写入时建立关联”，但只在 cortex 内做，不在浏览器侧做。

### 2.5 记忆基准（供 §6.2 协议使用）

| 基准 | 测什么 | 在本文的用途 |
| --- | --- | --- |
| LoCoMo | 长程对话 QA / 摘要 / 多模态 | 回归门禁：会话与主动式开启不得让 LoCoMo 退化 |
| LongMemEval | 500 题、五类能力（信息抽取 / 多会话推理 / 时间推理 / 知识更新 / 弃答） | 跨会话与同会话连续性的主基准 |
| MemBench | 事实性 / 反思性记忆，参与 / 观察场景，效果 / 效率 / 容量 | 区分“用户说的事实”与“系统看见的观测” |
| MemoryBench | 从显式与隐式反馈学程序性记忆 | 技能记忆与使用反馈闭环 |
| MemoryAgentBench | 增量多轮交互中的记忆更新 | 同会话多轮 |
| BEAM / MemoryArena | 百万级 token 长程；相互依赖的多会话任务 | 长程与行动耦合压力测试 |

这些基准的公开分数使用不同答题与判定模型，**不能直接横比**；验收必须在同一 harness、同一答题与判定模型下复跑，并保存结果文件与运行配置。

### 2.6 不借清单

- 不在 cortex 内调用模型判定“是否发言”，不引入模型 SDK。
- 不用检索分数替代生命周期状态机；不新建第二套检索引擎。
- 不在 cortex 内实现感知、视觉、权重下载、技能产线或模型选择。
- 不因为“排行榜”而改动评测口径；不做跨 harness 的分数比较。
---

## 3. 目标设计

> 本节是目标规格；命名、schema 字符串、表名与默认值是实现时唯一的权威定义。cortex 侧不新增任何模型调用、网络请求或检索器。

### 3.1 数据模型（`cortex-core/src/proactive/types.ts` 与 `cortex-core/src/session/types.ts`，纯类型）

| 类型 | 字段 | 说明 |
| --- | --- | --- |
| `OpenLoop` | `id: string`、`sessionId: string`、`text: string`、`targets: string[]`、`status: ProactiveIntentionStatus`、`createdAt: number`、`dueAt?: number`、`resolvedAt?: number`、`digest: string`、`owner?: string` | 开环意图（承诺 / 待办 / 待确认事实）；`digest` 为规范化内容摘要；`owner` 用于跨会话检索边界 |
| `ProactiveIntentionStatus` | `'open' \| 'armed' \| 'spoken' \| 'dismissed' \| 'resolved' \| 'expired' \| 'superseded'` | 闭集 |
| `ProactiveObservation` | `id: string`、`sessionId: string`、`text: string`、`digest: string`、`at: number`、`source?: string`、`kind?: 'ui' \| 'speech' \| 'event'` | 观测；`digest` 用于去重与回显抑制 |
| `SpokenEntry` | `sessionId: string`、`intentionId: string`、`observationDigest: string`、`at: number` | 已说账本条目 |
| `ProactiveDecision` | `schema: 'operon.proactive.decision/1'`、`intentionId`、`observationDigest`、`status: 'speak' \| 'silent'`、`reason: ProactiveSilenceReason \| 'speak'`、`score` | 决策输出；字段与 operon 侧 `ProactiveConsultResult` 对齐 |
| `ProactiveSilenceReason` | `'switch-off' \| 'no-open-loop' \| 'expired' \| 'not-due' \| 'already-spoken' \| 'low-overlap' \| 'low-confidence'` | 闭集；判定顺序固定 |
| `SessionSummary` | `sessionId`、`owner`、`turns`、`lastOrdinal`、`startedAt`、`updatedAt`、`digest`、`text`（≤ 1,200 字符）、`openLoopIds: string[]`、`skillIds: string[]` | 会话摘要；纯算法生成（抽取式），不调用模型 |
| `SessionScope` | `'session' \| 'cross-session' \| 'all'` | 检索范围；`cross-session` 受 `owner` + `deviceId` 约束 |
| `SessionWindow` | `sessionId`、`recentOrdinals: number[]`、`earlierSummary?: SessionSummary` | 同会话多轮的窗口结构 |
| `SkillProvenance` | `artifactId`、`kind: 'resource2skill' \| 'skill2skills' \| 'skillopt'`、`sessionIds: string[]`、`skillId?: string`、`digest` | 技能产物写入记忆时的来源标识 |

所有时间字段是注入的毫秒数；`digest` 由纯函数（规范化 JSON 的 SHA-256 口径，与基线既有摘要工具一致）产生，不接受外部传入的任意摘要。

### 3.2 生命周期状态机（`cortex-core/src/proactive/lifecycle.ts`）

```
open ──┬─(score ≥ threshold 且未说过 且未到阻塞期)──▶ armed ──(speak)──▶ spoken
       ├─(now ≥ dueAt 且仍 open)──────────────────────────────────▶ expired
       ├─(显式 dismiss)───────────────────────────────────────────▶ dismissed
       ├─(显式 resolve 或证据已满足)──────────────────────────────▶ resolved
       └─(被新意图取代)───────────────────────────────────────────▶ superseded
```

- `transition(state, event, now) → state` 为纯函数；`event` 闭集：`observe`、`arm`、`speak`、`dismiss`、`resolve`、`expire`、`supersede`。
- 非法转移返回原状态并给出原因（不抛错）；`spoken` 之后只能被 `resolve` / `expire`；`expired` / `superseded` 为终态。
- 同 `sessionId` 下相同 `digest` 的意图只保留一条（合并 `targets` 与 `dueAt` 取较早值）。

### 3.3 检索与回显抑制

- **write-behind**：`consult()` 的读取发生在当前观测写入之前；写入分两步——先入观测日志，判定后再提升。
- **回显抑制**：读取时按 `observationDigest` 过滤；与当前观测同摘要的条目不得进入 evidence。`SessionScope` 读取时同时按 `beforeTurn` 过滤，当前轮写入不得出现在本轮证据里。
- **准入**：观测默认不进长期记忆；只有 `spoken` 或 `resolved` 的观测与意图经既有 `admitTurns`（沿用其价值函数与阈值）后进入记忆；准入结果进入 census。
- **合并与预算**：跨会话与多轮读取沿用 `selectSessionBudget` / `selectTurnsWithinBudget`，不新建排序；会话摘要作为预算内的候选段参与，不绕过预算。

### 3.4 门控与已说账本

- `resolveProactiveSwitch(input, env)`：编程布尔值 > `{ enabled }` 配置 > 环境变量 `CORTEX_PROACTIVE` > 默认关闭；环境值解析沿用仓库既有布尔规则（`1/true/yes/on` 与 `0/false/no/off`，大小写不敏感），其他值抛 `ProactiveConfigError`。
- 开关关闭：`consult()` 不读存储、不写账本、返回 `{ status: 'silent', reason: 'switch-off' }`，`census` 不增加检索计数。
- 重叠判定：`proactiveOverlap(observationText, intentionText)`——去停用词后的目标词覆盖率达到阈值（默认 0.4）才允许继续；`scoreOverlap` 返回 [0,1] 分数。
- 已说账本：键 `sessionId:intentionId:observationDigest`；命中即 `already-spoken`；关闭再开启账本保留；`speak` 只能由决策为 `speak` 时调用。

### 3.5 双端记忆（复用 `FederatedStorage`）

- 新增表（表名常量导出）：`proactive.open_loop`、`proactive.observation`、`proactive.spoken`、`session.registry`、`session.summary`、`skill.provenance`。
- 写路径：开环、账本、会话注册表与摘要写 home；观测写 local（仅本端可见），被采纳后才提升为 home 会话条目；技能 provenance 随产物节点写 home。
- 读路径：`FederatedStorage` 既有读写规则不变；`ProactiveMemory` 与 `CrossSessionView` 不直接跨端读表，读取经注入的 `SessionAwareMemorySystem` 检索接口。
- 迁移：不修改既有表；新表由存储适配层按需创建（`ensureTables` 显式调用，失败抛封闭错误）；关闭开关时不创建新表。
- 双端一致性：`sessionId` 是全局可比较键，`owner` 是跨会话隔离键；同 `sessionId` 在不同端只允许本地观测差异，摘要与账本以 home 为准。

### 3.6 会话连续性（同一 session 多轮 + 跨 session）

**同会话多轮**（`packages/cortex-memory/src/session/session-window.ts`）：

- 轮次身份沿用基线 `turnId(sessionId, ordinal)`；`ordinal` 在同一 `sessionId` 内严格递增，写入相同 `ordinal` 视为冲突并返回封闭错误。
- `createSessionWindow({ memory, store, now, recentTurns = 8, summaryChars = 1200 })`：
  - `ingest({ sessionId, ordinal, role, text, at })`：写轮次；当窗口内超出 `recentTurns` 时，把较早轮次压缩为抽取式摘要（首尾轮 + 关键词句 + 未决承诺），摘要以 `SessionSummary` 写入 `session.summary`，不调用模型。
  - `context({ sessionId, query, budget })`：返回“最近 `recentTurns` 轮 + 早期摘要 + 未决开环”的预算内上下文；预算由 `selectTurnsWithinBudget` 计算。
  - `beforeTurn(sessionId)`：返回当前最大 `ordinal`，供回显抑制。
- 多轮语义约束：同一 `sessionId` 的轮次不可跨端乱序覆盖；摘要的 `digest` 变化必须可由轮次集合重算（可复现）。

**跨会话记忆**（`packages/cortex-memory/src/session/{session-registry,cross-session}.ts`）：

- `createSessionRegistry({ store, now })`：`touch({ sessionId, owner, at })`、`list({ owner, limit })`、`summary({ sessionId })`、`setSummary(summary)`；同一 `owner` 下会话按 `updatedAt` 倒序。
- `createCrossSessionView({ memory, registry, now, maxSessions = 4 })`：
  - `recall({ owner, deviceId, query, scope })`：`scope = 'session'` 时只用 `sessionId` 过滤；`'cross-session'` 时先按 `owner` + `deviceId` 取最近 `maxSessions` 个会话的摘要做粗筛（复用既有检索的打分口径，不新建索引），再在命中会话内用 `selectSessionBudget` 选轮次；`'all'` 为并集。
  - `carryOver({ owner, now })`：返回该 `owner` 下仍未决的开环（跨会话存活）与其证据引用，用于“上一次会话承诺的事，这次会话继续提醒”。
  - 隔离：`scope = 'cross-session'` 必须同时匹配 `owner` 与 `deviceId`；缺任一即退化为 `'session'`。
- **时效与更新**：跨会话事实沿用 Zep 的时间语义——`OpenLoop` 有 `dueAt`；被新事实覆盖时走 `supersede`；`consolidateMemoryStore` 不被修改，摘要不写回长期记忆表，而存于独立 `session.summary` 表。

### 3.7 记忆侧技能管理面（R2S / S2S / SkillOpt）

- **技能产物入记忆**：`rememberArtifact({ artifactId, kind, skillId?, sessionIds, text, digest })` 写入一条带 `SkillProvenance` 的记忆节点；不改变既有写入路径的字段，只是在既有 `remember` 上附带 provenance 元数据（由 operon 侧经 provider `propose` 传入）。
- **使用结果回写**：`recordSkillOutcome({ skillId, sessionId, outcome: 'ok' | 'failed' | 'partial', at })` 记录到 `skill.provenance` 关联表，供 operon 的 `recordOutcome`、健康信号与 held-out 验证门控优化读取。
- **轨迹读取**：`skillTraces({ skillId, since })` 返回按会话聚类的使用轨迹（会话 id、轮次范围、结果），供 SkillOpt 口径的验证门控优化使用；cortex 不做编辑决策。
- **环境绑定透传**：`SkillProvenance` 增加可选 `environmentKey?: string`（64 位小写十六进制，由 operon 的环境仓库计算）。`rememberArtifact` 原样存储并在检索结果中原样返回，写入时只校验形态（`/^[0-9a-f]{64}$/`），非法走既有 `SessionStoreError`；缺省时节点与序列化形状与基线定义一致。cortex 不读取环境目录、不验证环境完整性、不解析任何锁文件；同一 `skillId` 的多条 provenance 可按 `environmentKey` 过滤。
- **边界**：技能校验、修复、扩展、导入、审批以及依赖安装与环境物化全部在 operon；cortex 只存节点、关联、环境 key 字符串与轨迹，且不解析技能文档语法。

### 3.8 包布局与依赖分层

| 文件 | 包 | 导出要点 | 依赖 |
| --- | --- | --- | --- |
| `src/proactive/types.ts` | `cortex-core` | §3.1 类型、表名常量、schema 字符串 | 无 I/O |
| `src/proactive/lifecycle.ts` | `cortex-core` | `transition`、`initialState`、`LIFECYCLE_EVENTS`、`isTerminal` | types |
| `src/proactive/gate.ts` | `cortex-core` | `resolveProactiveSwitch`（纯函数，环境字符串由调用方传入）、`proactiveOverlap`、`scoreOverlap` | types |
| `src/proactive/decision.ts` | `cortex-core` | `decideProactive(input, now)` | lifecycle、gate |
| `src/session/types.ts` | `cortex-core` | `SessionSummary`、`SessionScope`、`SessionWindow`、`SkillProvenance`（含可选 `environmentKey?: string`）、`SessionScopeError` | 无 I/O |
| `src/session/session-summary.ts` | `cortex-core` | `summarizeSession(turns, options)`（抽取式、确定性、可复算 digest） | types |
| `src/session/session-scope.ts` | `cortex-core` | `scopeFilter(scope, owner, deviceId)`、`scopeDegrade(scope, owner, deviceId)` | types |
| `src/proactive/observation-log.ts` | `cortex-memory` | `createObservationLog({ store, now, windowMs })` | `FederatedStorage` 接口 |
| `src/proactive/open-loop-store.ts` | `cortex-memory` | `createOpenLoopStore({ store, now })` | 同上 |
| `src/proactive/spoken-ledger.ts` | `cortex-memory` | `createSpokenLedger({ store })` | 同上 |
| `src/proactive/proactive-memory.ts` | `cortex-memory` | `createProactiveMemory({ memory, store, switch?, now, threshold?, overlapThreshold? })`：`consult` / `speak` / `resolve` / `addOpenLoop` / `census` | 以上 + 既有 `admitTurns` |
| `src/proactive/session-provider.ts` | `cortex-memory` | `createProactiveSessionProvider(...)`：与 `CortexSessionProvider` 同形的检索入口 | 既有 `provider.ts` |
| `src/session/session-registry.ts` | `cortex-memory` | `createSessionRegistry({ store, now })` | `FederatedStorage` 接口 |
| `src/session/session-window.ts` | `cortex-memory` | `createSessionWindow({ memory, store, now, recentTurns?, summaryChars? })` | `summarizeSession`、`selectTurnsWithinBudget` |
| `src/session/cross-session.ts` | `cortex-memory` | `createCrossSessionView({ memory, registry, now, maxSessions? })`：`recall` / `carryOver` | `scopeFilter`、`selectSessionBudget` |
| `src/session/skill-provenance.ts` | `cortex-memory` | `rememberArtifact`（`environmentKey` 透传与形态校验）、`recordSkillOutcome`、`skillTraces` | `SessionAwareMemorySystem` |
| `src/proactive/*.ts`、`src/session/*.ts` | `cortex-eval` | 评估臂、判定与统计、基准适配 | `cortex-core`、`cortex-memory` |

依赖方向：`cortex-eval` → `cortex-core` + `cortex-memory`；`cortex-memory` → `cortex-core`；`cortex-core` 无新依赖。禁止 `cortex-core` 导入 `cortex-memory` 或 `cortex-eval`。

### 3.9 与 operon 的契约映射

| operon 侧 | cortex 侧（本文） | 关系 |
| --- | --- | --- |
| `operon.memory.provider` 的 `recall` / `propose` | `CortexMemory` / `createCortexMemoryBackend`；`CortexSessionProvider` | 契约不变；会话信息经 `context` 中的 `sessionId` / `turn` / `scope` 传递 |
| 主动式 `consult({ observation, ticket })` | `ProactiveMemory.consult({ sessionId, observation })` | operon 负责 ticket 与权威；cortex 负责存储、过滤与判定 |
| `ProactiveConsultResult`（operon） | `ProactiveDecision`（cortex） | 字段对齐：`status` / `reason` / `observationDigest` / `intentionId` |
| `operon.session.turn/1` | `SessionWindow.ingest` + `session.registry` | 同一份会话轮次事实，两侧各自校验，字段表一致 |
| 已说账本 | `spoken-ledger` | 唯一写入点在 cortex；operon 只读结果 |
| 技能产物（R2S / S2S / SkillOpt） | `skill.provenance` 与正常会话 evidence | 模型选择与管线全在 operon；cortex 只存节点与轨迹 |
| `operon.env.manifest/1` 与 `EnvironmentResolver` 产出的 `key` | `SkillProvenance.environmentKey`（可选不透明字符串） | operon 计算 key、物化环境并把 key 绑定到执行请求；cortex 只存储与返回该字符串，不解释、不校验完整性、不读环境目录 |

### 3.10 与模型选择、技能产线、检索器的边界

- 动态模型选择（`operon.model.select/1`）与 Resource2Skill / Skill2Skills 管线不进入 cortex；cortex 不读模型名、不做选择。
- R2S / S2S 的产物通过既有 `remember` / provider `propose` 写入，遵循既有写入门与合并；主动式与会话连续性只读取它们，不改写。
- cortex 不新增检索器：主动式视图与会话视图复用既有 `SearchIndex` / `retrieve` / `selectSessionBudget` / `selectTurnsWithinBudget`。

### 3.11 关键签名（实现时以此为唯一接口定义）

```ts
// packages/cortex-core/src/proactive/types.ts
export type ProactiveIntentionStatus = 'open' | 'armed' | 'spoken' | 'dismissed' | 'resolved' | 'expired' | 'superseded';
export type ProactiveSilenceReason =
  | 'switch-off' | 'no-open-loop' | 'expired' | 'not-due'
  | 'already-spoken' | 'low-overlap' | 'low-confidence';
export interface OpenLoop {
  readonly id: string; readonly sessionId: string; readonly text: string;
  readonly targets: readonly string[]; status: ProactiveIntentionStatus;
  readonly createdAt: number; readonly dueAt?: number; resolvedAt?: number;
  readonly digest: string; readonly owner?: string;
}
export interface ProactiveObservation {
  readonly id: string; readonly sessionId: string; readonly text: string;
  readonly digest: string; readonly at: number; readonly source?: string;
  readonly kind?: 'ui' | 'speech' | 'event';
}
export interface ProactiveDecision {
  readonly schema: 'operon.proactive.decision/1';
  readonly intentionId: string | null; readonly observationDigest: string;
  readonly status: 'speak' | 'silent';
  readonly reason: ProactiveSilenceReason | 'speak'; readonly score: number;
}

// packages/cortex-core/src/proactive/lifecycle.ts
export function transition(state: OpenLoop, event: LifecycleEvent, now: number): OpenLoop;
export function isTerminal(status: ProactiveIntentionStatus): boolean;

// packages/cortex-core/src/proactive/gate.ts
export function resolveProactiveSwitch(input: ProactiveSwitchInput | undefined, env: Record<string, string | undefined>): ProactiveSwitch;
export function proactiveOverlap(observationText: string, intentionText: string): boolean;
export function scoreOverlap(observationText: string, targets: readonly string[]): number;

// packages/cortex-core/src/proactive/decision.ts
export function decideProactive(input: {
  switch: ProactiveSwitch; openLoops: readonly OpenLoop[]; observations: readonly ProactiveObservation[];
  spoken: readonly SpokenEntry[]; threshold: number; overlapThreshold: number; now: number;
}): ProactiveDecision;

// packages/cortex-core/src/session/session-summary.ts
export function summarizeSession(turns: readonly { ordinal: number; role: string; text: string; at: number }[], options?: { summaryChars?: number }): SessionSummary;

// packages/cortex-memory/src/proactive/proactive-memory.ts
export interface ProactiveMemory {
  consult(input: { sessionId: string; observation: ProactiveObservation }): Promise<ProactiveDecision>;
  speak(input: { sessionId: string; intentionId: string; observationDigest: string }): Promise<void>;
  resolve(input: { sessionId: string; intentionId: string }): Promise<void>;
  addOpenLoop(input: { sessionId: string; text: string; targets?: readonly string[]; dueAt?: number; owner?: string }): Promise<OpenLoop>;
  census(): ProactiveMemoryCensus;
}
export function createProactiveMemory(options: {
  memory: SessionAwareMemorySystem; store: ProactiveStore; switch?: ProactiveSwitchInput;
  now: () => number; threshold?: number; overlapThreshold?: number;
}): ProactiveMemory;

// packages/cortex-memory/src/session/session-window.ts
export interface SessionWindow {
  ingest(input: { sessionId: string; ordinal: number; role: 'user' | 'assistant' | 'tool' | 'system'; text: string; at: number }): Promise<void>;
  context(input: { sessionId: string; query: string; budget: number }): Promise<{ turns: unknown[]; summary?: SessionSummary; openLoops: readonly OpenLoop[] }>;
  beforeTurn(sessionId: string): Promise<number>;
}
export function createSessionWindow(options: { memory: SessionAwareMemorySystem; store: SessionStore; now: () => number; recentTurns?: number; summaryChars?: number }): SessionWindow;

// packages/cortex-memory/src/session/cross-session.ts
export interface CrossSessionView {
  recall(input: { owner: string; deviceId: string; sessionId?: string; query: string; scope: 'session' | 'cross-session' | 'all' }): Promise<{ evidence: unknown[]; sessions: string[]; degraded: boolean }>;
  carryOver(input: { owner: string }): Promise<readonly OpenLoop[]>;
}
```

约束：`cortex-core` 侧函数全部同步纯函数；`cortex-memory` 侧方法异步、只经注入的 `store` 与 `memory` 读写；`ProactiveStore` 由 `open-loop-store.ts`、`observation-log.ts`、`spoken-ledger.ts` 三个工厂组合，方法名与 §4.4 一一对应；`SessionStore` 由 `session-registry.ts`、`session-window.ts` 组合。`SkillProvenance` 字段固定为 `{ artifactId, kind, skillId?, sessionIds, digest, environmentKey? }`，`environmentKey` 缺省时序列化结果与不含该字段的基线定义逐字节一致。

### 3.12 契约与错误码总表

| 类别 | 名称 | 归属包 |
| --- | --- | --- |
| schema 字符串 | `operon.proactive.decision/1`、`operon.proactive.open-loop/1`、`operon.proactive.observation/1`、`cortex.session.summary/1`、`cortex.skill.provenance/1`（含可选 `environmentKey`，缺省不写键） | `cortex-core` |
| 表名常量 | `proactive.open_loop`、`proactive.observation`、`proactive.spoken`、`session.registry`、`session.summary`、`skill.provenance` | `cortex-core` |
| 配置错误 | `ProactiveConfigError`（开关解析非法值）、`SessionScopeError`（`scope` 缺 `owner` / `deviceId` 时的降级与拒绝口径） | `cortex-core` |
| 存储错误 | `ProactiveStoreError`、`SessionStoreError`（表缺失、冲突 ordinal、写入失败） | `cortex-memory` |
| 环境变量 | `CORTEX_PROACTIVE`、`CORTEX_SESSION`（会话连续性开关，默认关闭） | 由调用方传入 `env`，cortex-core 不读进程环境；**无任何环境仓库相关变量**（`OPERON_ENV_ROOT` 等全在 operon 侧） |

---

## 4. 实现设计（落点）

### 4.0 通用准入规则

1. **零 I/O 边界**：`packages/cortex-core/src/proactive/**` 与 `packages/cortex-core/src/session/**` 不得出现 `node:*`、`fs`、`process.env`、`Date.now`、`Math.random`；`cortex-core` 浏览器可用性由 `guard:bundle` 与既有测试约束。
2. **既有导出不变**：只做追加导出；`packages/cortex-memory/src/index.ts` 的既有导出行不动。
3. **测试口径**：各包 `vitest run --coverage`，根 `pnpm coverage:gate` 逐文件门禁；新文件必须达到仓库既定阈值（`tools/coverage-per-file.mjs`），不得在配置里排除新文件。
4. **文档同步**：`docs:crosscheck` 要求文档与代码一致；新模块需在 `docs/` 有对应契约条目，并按 `pnpm ledger:check`、`pnpm census:check` 的提示更新 `ledger` / `census`。
5. **格式化与静态检查**：`prettier --check '**/*.ts'`、`eslint`、`typecheck` 全绿。
6. **不新增依赖**：`cortex-core` 保持零新依赖；不引入向量库、模型 SDK、定时器库。
7. **不解析锁文件、不引用包管理器**：`packages/*/src`（测试夹具除外）不出现 `package-lock`、`pnpm-lock`、`yarn.lock`、`bun.lock`、`requirements.txt`、`pyproject.toml`、`poetry.lock`、`Pipfile`、`pdm.lock`、`conda-lock`、`environment.yml`、`pipx`、`micromamba`、`conda` 等字面量与导入；环境只以不透明字符串 `environmentKey` 进入 provenance。

### 4.1 C1：`cortex-core/src/proactive/types.ts` 与 `cortex-core/src/session/types.ts`

- 内容：§3.1 全部类型、表名常量、schema 字符串、闭集枚举。
- 测试：`proactive-types.test.ts`、`session-types.test.ts`——schema 唯一、闭集穷举、字段必填性。
- 完成定义：无运行时逻辑、无 I/O；导出进各自 `index.ts` 与包根 `index.ts`。

### 4.2 C2：`lifecycle.ts` 与 `decision.ts`

- `transition`：§3.2 全部分支；非法转移保持原状态并给出原因；`spoken` 之后只能 `resolve` / `expire`。
- `decideProactive`：按顺序判定 `switch-off` → `no-open-loop` → `expired` → `not-due` → `already-spoken` → `low-overlap` → `low-confidence` → `speak`；返回 §3.1 的 `ProactiveDecision`。
- 测试：`proactive-lifecycle.test.ts`（转移矩阵、幂等、非法转移、终态）、`proactive-decision.test.ts`（七类原因的判定顺序、边界阈值、重放字节一致）。
- 完成定义：纯函数；同一输入两次调用 `deepEqual`；不读取时间。

### 4.3 C3：`gate.ts` 与 `session/session-summary.ts`、`session/session-scope.ts`

- `resolveProactiveSwitch`：四层优先级，十种环境拼写，非法值抛 `ProactiveConfigError`；与 operon 侧 `resolveProactiveSwitch` 语义一致（两侧各自实现，不共享代码）。
- `proactiveOverlap` / `scoreOverlap`：去停用词后目标词覆盖；纯确定性。
- `summarizeSession`：抽取式、确定性、可复算 digest；空轮次返回空摘要；超长截断保留首尾轮与未决承诺句。
- `scopeFilter` / `scopeDegrade`：`cross-session` 缺 `owner` 或 `deviceId` 时降级为 `session` 并标注 `degraded: true`。
- 测试：`proactive-gate.test.ts`（四层优先级、十种环境值、非法值、重叠边界：空文本 / 全停用词 / 大小写 / 标点）、`session-summary.test.ts`（确定性、截断、复算 digest）、`session-scope.test.ts`（三种 scope、降级）。
- 完成定义：所有函数纯函数；无 `Date.now`。

### 4.4 C4：`cortex-memory/src/proactive/` 与 `session/` 的存储适配

- `open-loop-store.ts`：`createOpenLoopStore({ store, now })`，方法 `add`、`list({ sessionId, owner?, status? })`、`update(state)`、`resolve(id)`、`supersede(id, byId)`；同 `sessionId` + `digest` 去重。
- `observation-log.ts`：`createObservationLog({ store, now, windowMs })`，方法 `append(observation)`（按 `digest` 去重）、`since(ts)`、`purge(before)`。
- `spoken-ledger.ts`：`createSpokenLedger({ store })`，`has(key)`、`mark(entry)`、`list(sessionId)`；键 `sessionId:intentionId:observationDigest`。
- `session-registry.ts`：`createSessionRegistry({ store, now })`，`touch`、`list({ owner, limit })`、`summary({ sessionId })`、`setSummary(summary)`；同 `sessionId` 幂等。
- 测试：`proactive-open-loop-store.test.ts`、`proactive-observation-log.test.ts`、`proactive-spoken-ledger.test.ts`、`session-registry.test.ts`（去重、窗口、幂等、并发两次 mark 只留一条、跨 session 隔离、按 `owner` 排序）。
- 完成定义：只通过注入的存储句柄读写；不直接访问文件系统；表不存在时给出封闭错误；开关关闭不建表。

### 4.5 C5：`proactive-memory.ts` 与 `session-provider.ts`

- `createProactiveMemory`：
  - `consult({ sessionId, observation })`：写观测（去重）→ 读取（排除当前 `observationDigest`）→ `decideProactive` → 返回 `ProactiveDecision`；`speak` 时写账本并把观测提升为候选（经 `admitTurns`）。
  - `speak` / `resolve` / `addOpenLoop` / `census` 见签名。
- `createProactiveSessionProvider`：与 `CortexSessionProvider` 同形的检索入口；内部复用既有 `retrieve` 与预算选择；不新增排序。
- 测试：`proactive-memory.test.ts`（回显抑制：当前观测不进结果；write-behind 顺序；账本与开关交互；关闭态零读写；census 计数；跨会话 `carryOver` 返回未决开环）、`proactive-session-provider.test.ts`（与既有 provider 同形、预算与排序一致）。
- 完成定义：既有 `CortexMemory` 无需修改即可被注入；不传 `proactive` 时既有测试逐项通过。

### 4.6 C6：`session-window.ts` 与 `cross-session.ts`

- `createSessionWindow`：`ingest` 校验 `ordinal` 单调、越界轮次压缩为摘要并写 `session.summary`；`context` 返回预算内上下文；`beforeTurn` 返回当前最大 `ordinal`。
- `createCrossSessionView`：`recall` 按 `scope` 过滤（`session` / `cross-session` / `all`），先用会话摘要粗筛再在会话内用 `selectSessionBudget` 选轮次；`carryOver` 返回该 `owner` 下未决开环。
- 测试：`session-window.test.ts`（ordinal 单调与冲突拒绝、窗口压缩触发条件、摘要写表、`context` 预算与排序沿用既有、`beforeTurn`）、`cross-session.test.ts`（三种 scope、只命中同 `owner` + `deviceId`、缺字段降级并标注、`carryOver` 跨会话、摘要粗筛不绕过预算）。
- 完成定义：`selectSessionBudget` / `selectTurnsWithinBudget` 是唯一预算与排序来源（测试断言调用路径或输出与直接调用一致）；不修改 `CortexMemory` 内部状态。

### 4.7 C7：`skill-provenance.ts`、playground 会话视图与文档

- `skill-provenance.ts`：`rememberArtifact`（附 `SkillProvenance` 写记忆节点；`environmentKey` 可选，提供时按 `/^[0-9a-f]{64}$/` 校验，非法抛 `SessionStoreError`）、`recordSkillOutcome`（按 `sessionId` 记录结果）、`skillTraces`（按技能与时间返回轨迹）；不改动既有 `remember` 的字段。
- `cortex-playground`：新增会话视图数据源（`session-summary-view` / `proactive-state-view` 之类的纯展示模块），只消费 `session.summary` 与 `ProactiveDecision` 的类型，不做决策；面板协议只新增可选字段。
- `docs/` 增加主动式与会话连续性两节；`tools/export-census.mjs`、`tools/product-capability-ledger.mjs` 如需登记新导出，按 `--check` 提示更新 JSON。
- 测试：`skill-provenance.test.ts`（provenance 完整、按会话聚合、隔离、`environmentKey` 缺省与提供两态、非法形态拒绝、检索结果原样返回、按 `environmentKey` 过滤）、`cortex-playground/src/__tests__/session-view.test.ts`（只读展示、字段缺失降级、面板协议兼容）。
- 完成定义：`docs:crosscheck`、`ledger:check`、`census:check` 全绿；playground 不引入决策逻辑；`cortex-memory` 无锁文件解析与包管理器调用（源码扫描断言，见 §4.0 第 7 条）。

### 4.8 C8：`cortex-eval` 评估臂与基准适配

- `proactive/arms.ts`（`off` / `on` 两臂，`on` 可配阈值与重叠阈值）、`verdict.ts`（perfect / hit / over-trigger / early / late / missed 六类判定）、`stats.ts`（精确 McNemar、Wilson 区间、Cohen κ）、`run.ts`（读数据集、跑臂、输出结果文件）。
- `session/arms.ts`：`session-off` / `session-on` / `cross-session-on` 三臂；基准适配器 `adapters/{locomo,longmemeval,membench,memorybench,memoryagentbench,beam}.ts`（只做格式转换与指标计算，不内置任何模型调用；答题与判定由宿主注入的 `answerer` 端口提供）。
- 测试：`proactive-arms.test.ts`、`session-arms.test.ts`（判定穷举、统计函数对已知输入的手算值、臂可复跑、适配器解析固定夹具）。
- 完成定义：结果 JSON 含每个决策点 / 每个问题的判定、臂级百分数、配对检验 p 值与 κ；不含密钥；同一输入两次运行除时间戳外逐字节一致。

### 4.9 C9：E2E 注册与跨包场景

- 注册表：`packages/cortex-eval/src/e2e-registry.json`（schema `cortex.e2e.registry/1`），字段 `{ id, feature, layer, command, asserts }`；由 `tools/audit-e2e-registry.mjs` 校验覆盖与可运行性。
- 跨包场景（在 operon 侧 `examples/host/test/proactive-host-e2e.test.ts` 与 `benchmarks/session-memory/` 中执行，cortex 提供 fixture 与断言）：两轮同 session（第二轮能看到第一轮写入、看不到当前轮）；跨 session（第二个会话会话可召回第一个会话的未决开环与摘要）；技能 provenance（R2S 产物写入后按会话可检索）。
- 测试：`e2e-registry.test.ts`（注册项非空、命令可执行、覆盖矩阵完整）。
- 完成定义：§6.3 每一项注册项都有对应脚本；跨包场景的命令写进注册表。

### 4.10 依赖顺序

```
C1 types ─┬─ C2 lifecycle + decision ─┐
          ├─ C3 gate + session-summary + session-scope ─┤
          └─ C4 stores（proactive / session）────────────┼─ C5 proactive-memory + provider
                                                          ├─ C6 session-window + cross-session
                                                          └─ C7 skill-provenance + playground + docs
C8 eval arms（依赖 C5/C6 的公开导出）─ C9 E2E 注册与跨包场景
```

C2、C3、C4 可并行；C5、C6 可并行（均依赖 C2/C3/C4）；C7 与 C5/C6 部分并行（provenance 只依赖 C4）；C8 依赖 C5/C6 导出稳定；C9 随各包增量更新。

---

## 5. 使用方式（实现完成后）

### 5.1 作为独立库

```ts
import { createProactiveMemory, createSessionWindow, createCrossSessionView } from '@agentix-e/cortex-memory';

const proactive = createProactiveMemory({
  memory,            // 既有 CortexMemory（SessionAwareMemorySystem）
  store,             // 注入的存储句柄（FederatedStorage 兼容）
  now: () => clock,  // 注入时钟
  threshold: 1,
  overlapThreshold: 0.4,
});
await proactive.addOpenLoop({ sessionId: 's1', text: '用户要在周五前提交报销单', targets: ['报销单', '周五'], owner: 'user-a' });
const decision = await proactive.consult({ sessionId: 's1', observation: { id: 'o1', text: '页面显示提交报销入口', at: clock } });
// decision.status === 'speak' | 'silent'，decision.reason 为闭集之一

const window = createSessionWindow({ memory, store, now: () => clock, recentTurns: 8 });
await window.ingest({ sessionId: 's1', ordinal: 0, role: 'user', text: '帮我看下报销流程', at: clock });
const ctx = await window.context({ sessionId: 's1', query: '报销单', budget: 900 });

const cross = createCrossSessionView({ memory, registry, now: () => clock });
const { evidence, degraded } = await cross.recall({ owner: 'user-a', deviceId: 'd1', query: '报销单', scope: 'cross-session' });
const pending = await cross.carryOver({ owner: 'user-a' });
```

### 5.2 开关与配置（默认关闭）

| 配置 | 值 | 行为 |
| --- | --- | --- |
| 未传且未设环境变量 | — | 关闭；`consult` 返回 `silent / switch-off`，零读写；会话窗口不创建摘要表 |
| 编程参数 | `true` / `false` | 最高优先级 |
| 选项对象 | `{ enabled: boolean }` | 次优先级 |
| 环境变量 | `CORTEX_PROACTIVE=1/true/yes/on` 或 `0/false/no/off`；`CORTEX_SESSION` 同规则 | 第三优先级；非法值抛 `ProactiveConfigError` |

### 5.3 与 operon 的接线（由 operon 侧实现，cortex 不引入 operon）

```ts
// operon 节点宿主侧：把 cortex 主动式与会话视图接到既有记忆宿主背面
const backend = createCortexMemoryBackend({ cortex });
const host = createNodeMemoryHost({ storage, backend });
// 主动式决策：operon 以 ticket 与权威语义包装 cortex 的 consult 结果
// 会话连续性：operon 的 session ledger 把 sessionId / turn 放进 MemoryRecallRequest.context
```

### 5.4 运维可观测

- `census()` 可导出为计数；`byReason` 的键为闭集。
- 会话摘要与主动式判定都只依赖注入输入；同输入重放逐字节一致（测试断言）。
- playground 的会话与主动式视图为只读展示，读取失败时降级为“无数据”，不影响既有面板。

---

## 6. 测试与验收

### 6.1 单元 / 契约测试矩阵（vitest，`packages/*/src/__tests__/`）

| 文件 | 用例数参考 | 断言要点 |
| --- | --- | --- |
| `proactive-types.test.ts` | ≥ 4 | 闭集穷举、常量唯一、schema 字符串 |
| `session-types.test.ts` | ≥ 4 | 类型与常量、scope 闭集、摘要字段约束 |
| `proactive-lifecycle.test.ts` | ≥ 10 | 转移矩阵、非法转移、幂等、到期、终态 |
| `proactive-gate.test.ts` | ≥ 10 | 四层优先级、十种环境拼写、非法值、重叠边界 |
| `proactive-decision.test.ts` | ≥ 10 | 七类原因顺序、阈值边界、重放一致 |
| `proactive-store.test.ts` | ≥ 15 | 去重、窗口、幂等、并发 mark、会话隔离、表缺失错误 |
| `session-registry.test.ts` | ≥ 8 | 幂等、按 owner 排序、摘要写读、跨 session 隔离 |
| `session-summary.test.ts` | ≥ 8 | 确定性、截断、digest 可复算、空轮次 |
| `session-scope.test.ts` | ≥ 6 | 三种 scope、缺字段降级与标注 |
| `proactive-memory.test.ts` | ≥ 12 | 回显抑制、write-behind、开关零读写、账本保留、census、carryOver |
| `session-window.test.ts` | ≥ 10 | ordinal 单调与冲突、窗口压缩、context 预算、beforeTurn |
| `cross-session.test.ts` | ≥ 10 | 三种 scope、owner + deviceId 约束、摘要粗筛不绕过预算、降级 |
| `skill-provenance.test.ts` | ≥ 8 | provenance 完整、按会话聚合、轨迹时间过滤、`environmentKey` 两态与非法形态、原样返回、按 key 过滤、无环境目录读取 |
| `proactive-session-provider.test.ts` | ≥ 5 | 与既有 provider 同形、预算排序一致 |
| `proactive-arms.test.ts`、`session-arms.test.ts` | ≥ 16 | 判定穷举、统计手算值、适配器固定夹具、结果确定性 |
| `e2e-registry.test.ts` | ≥ 4 | 注册项非空、命令可执行、覆盖矩阵完整 |
| `session-view.test.ts`（playground） | ≥ 4 | 只读展示、降级、协议兼容 |

### 6.2 权威评估协议（实现完成后按此跑；结果文件入仓，不进本文）

| 协议 | 数据 / 环境 | 指标 | 门槛 |
| --- | --- | --- | --- |
| 开 / 关对照（主动式） | 72 个决策点标注集（正 / 已解决 / 语义近邻负三类各 24），`off` / `on` 两臂，同 harness | 严格准确率、over-trigger、early、fires/clip、McNemar 精确检验、判定一致性 κ | `off` 为零调用零发言；`on` 严格准确率显著高于 `off`（p < 0.001）、over-trigger ≤ 5%、κ ≥ 0.8 |
| 决策点指标 | 同数据集，按 PWR 口径 | Interrupt F1、Silent F1、Turn Macro-F1、PQS | 负样本 Silent F1 ≥ 0.8；Macro-F1 不低于同表基线 |
| 回显抑制 | 同 72 决策点，抑制开 / 关两臂 | gold top-1、当前观测占 top-1 比例 | 抑制后当前观测占 top-1 为 0；gold top-1 提升 |
| 去重与准入 | 重复观测流（同 `digest` 多次） | 唯一观测数、去重率、准入数 | 去重率 ≥ 80%；准入沿用既有 `admitTurns` 阈值，不调参迁就结果 |
| 同会话多轮 | MemoryAgentBench 增量多轮 + LongMemEval 的信息抽取 / 知识更新两类 | 准确率、证据召回 | 开启会话窗口后两项均提升且不退化 |
| 跨会话 | LongMemEval 多会话推理 / 时间推理 / 弃答三类；LoCoMo 多会话子集；BEAM 长程子集 | 准确率、evidence recall | 开启跨会话后三类均提升；LoCoMo 差值落在同配置重复运行波动内 |
| 程序性记忆（技能） | 技能使用轨迹回放（带结果标注） | 检索命中、结果一致性 | provenance 检索命中 ≥ 90%；轨迹可按会话复现 |
| 技能记忆与环境绑定一致性 | 同一技能两条产物（`environmentKey` 一有一无）、按 key 过滤的检索请求 | provenance 字段完整率、按 `environmentKey` 过滤命中、缺省兼容 | 带 key 的节点检索时原样返回；缺省节点与基线逐字段一致；按 key 过滤只命中对应环境；cortex 无锁解析与包管理器调用（源码扫描） |
| 面板与会话展示 | playground 会话视图 | 协议兼容、降级行为 | 既有面板字段不变；缺数据降级 |

**SOTA 申报协议（目标，不是既成结论）**：任何对外比较都必须（1）在公开数据集与公开 harness 上跑；（2）固定答题与判定模型并记录版本；（3）保存配置、种子、逐题结果与聚合脚本；（4）先在同一 harness 上复跑被比较系统，再做对照。公开数字因答题 / 判定模型与检索设置不同不可横比，因此本文不声称任何“领先”或“SOTA”；只有在同口径结果文件与复现脚本齐备后，才允许在提交说明中给出对照表。

### 6.3 E2E 注册矩阵（分层，`e2e-registry.json` 逐项登记）

| 层 | 入口 | 覆盖场景 |
| --- | --- | --- |
| L0 契约 | `cortex-core` 单测 | 类型、闭集、schema、纯函数判定 |
| L1 存储 | `cortex-memory` 单测（注入内存 `FederatedStorage`） | 六张新表的增删改查、去重、幂等、隔离、并发 |
| L2 记忆视图 | `cortex-memory` 单测 | `consult`、`context`、`recall`、`carryOver`、`skillTraces` 与既有 `CortexMemory` 共存 |
| L3 面板 | `cortex-playground` 单测 | 会话与主动式只读视图、降级、协议兼容 |
| L4 评估 | `cortex-eval` 单测 + 脚本 | 臂对照、判定、统计、基准适配器夹具 |
| L5 跨包 | operon 侧 `examples/host` 与 `benchmarks/session-memory`（cortex 提供 fixture 与断言） | 两轮同会话、跨会话携带、技能 provenance 检索、带 `environmentKey` 的 provenance 经 operon 环境仓库 key 往返相等 |

### 6.4 验收判定（DoD）

1. C1–C9 全部合入 `master`；`pnpm check`、`pnpm coverage:gate` 全绿；无新增排除项。
2. 默认路径：不传 `proactive` / `session` 时既有测试逐项通过，且测试断言存储调用 0 次、无新表写入。
3. 零 I/O 边界：`cortex-core/src/{proactive,session}` 无 `node:*`、无 `process.env`、无 `Date.now`、无 `Math.random`（源码扫描断言）。
4. 失败闭集：所有拒绝原因与错误码在测试中穷举；无未登记原因。
5. 安全：结果文件与测试夹具 0 个密钥字面量；`sessionId` 归一化拒绝邮箱与密钥形态字符串。
6. 诚实边界：未跑的数据集、未验证的宿主路径、需外网或需模型凭据的协议在交付说明中逐条写明“未验证”。
7. 缺口回执：§1.3 的 G1–G12 每条都能对应到已合入的代码位置与测试名。

### 6.5 目标值（设计门槛，不含任何未经复现的实测）

| 指标 | 基线（实现前） | 验收门槛 |
| --- | --- | --- |
| 关闭态记忆调用 | — | 0 次 |
| 开启态严格准确率 | 无主动式（0） | 显著高于关闭态（p < 0.001） |
| 负样本误触发率 | — | ≤ 5% |
| 当前观测占检索 top-1 | 先写后召回时可能为 1 | 0 |
| 观测去重率 | 无观测日志 | ≥ 80% |
| 同会话多轮准确率 | 无窗口与摘要 | 提升且不退化既有能力 |
| 跨会话题准确率 | 无跨会话视图 | 提升且 LoCoMo 不退化 |

---

## 7. 外部 npm 依赖

**结论：不新增依赖。** `cortex-core` 保持既有依赖集合；`cortex-memory` 只依赖 `cortex-core`；主动式、会话连续性与评估算法全部为纯 TypeScript。不引入向量库、模型 SDK、定时器库或网络客户端（评估适配器只做格式转换，网络与模型由宿主的 `answerer` 端口提供）。

| 类别 | 结论 | 理由 |
| --- | --- | --- |
| 向量 / 图数据库客户端 | 不引入 | 复用 `FederatedStorage` 与既有索引；新表是普通键值记录 |
| 模型 SDK | 不引入 | cortex 不判定“是否发言”，不做摘要生成模型调用 |
| 统计库（McNemar / κ） | 不引入 | 精确检验、Wilson 区间与 Cohen κ 用纯 TypeScript 实现并有手算值测试 |
| 基准数据集加载器 | 不引入 | 适配器把公开数据集转为本地 JSON 夹具，由脚本下载，不进运行时依赖 |
| 包管理 / 环境管理（锁解析、conda、pipx、容器客户端） | 不引入 | cortex 不解析锁文件、不调用任何包管理器与容器引擎；环境只以不透明字符串 `environmentKey` 进入 provenance，包管理、环境仓库与执行期绑定全在 operon 侧（Operon 文档 §3.15、§3.16） |

---

## 8. 并行推进最优路径

| 里程碑 | 任务包 | 并行 | 完成定义 |
| --- | --- | --- | --- |
| N1 类型与纯算法 | C1、C2、C3 | 先合 C1，其余并行 | 纯函数测试全绿；零 I/O 边界检查通过 |
| N2 存储适配 | C4 | 与 C2 / C3 并行 | 六张表读写、去重、幂等、隔离测试通过 |
| N3 记忆视图 | C5、C6 | 并行（均依赖 C2/C3/C4） | 回显抑制、开关零读写、账本、census、窗口、跨会话、carryOver 测试通过 |
| N4 技能记忆与面板 | C7 | 部分依赖 C4 | provenance、轨迹、playground 只读视图与文档门禁通过 |
| N5 评估臂 | C8 | 依赖 C5 / C6 | 判定穷举、统计手算、适配器夹具、结果确定性通过 |
| N6 注册与跨包 | C9 | 依赖 N3–N5 | 注册矩阵完整；跨包场景脚本可复跑 |

**步骤（单会话顺序执行）**：

1. 检出 `cortex@4d799d1`，`pnpm install && pnpm build`，记录该基线 `pnpm check` 结果作为起点；核对 `grep -rn "proactive" packages/*/src docs` 与 `grep -rn "skill.provenance\|SkillProvenance" packages/*/src` 均为 0 命中。
2. 读 §1.2 列出的基线文件（`admission.ts`、`sessionize.ts`、`corpus.ts`、`memory.ts`、`provider.ts`、`federated-storage.ts`），确认复用点与命名。
3. C1 → C2 + C3 → C4 → C5 + C6 → C7 → C8 → C9，每个包独立 PR，附对应测试。
4. 每合入一个包就同步 `docs/`、`ledger`、`census` 与 `e2e-registry.json`。
5. 用 §6.2 协议跑开 / 关对照、会话与跨会话对照，保存结果文件；在交付说明写明数据集、模型、harness 与未跑项。
6. `pnpm check` 与 `pnpm coverage:gate` 全绿后提交。

---

## 9. 风险与不变量

**风险**

1. **与 operon 侧语义漂移**：operon 的 `ProactiveConsultResult` 与 cortex 的 `ProactiveDecision` 是两份实现，字段必须逐项对齐（§3.9）。缓解：两侧测试各断言同一字段表，并在跨包 E2E 中断言一次真实往返。
2. **时间注入遗漏**：任何 `Date.now()` 都会让重放不一致。缓解：`cortex-core/src/{proactive,session}` 与 `cortex-memory/src/{proactive,session}` 加源码扫描断言测试。
3. **表名与既有存储冲突**：新表必须带 `proactive.` / `session.` / `skill.` 前缀；`ensureTables` 只在对应开关开启时调用。
4. **会话摘要漂移**：摘要必须可由轮次集合复算（digest 校验），不得依赖不可复现的模型输出。
5. **跨会话越权**：`scope = 'cross-session'` 必须校验 `owner` 与 `deviceId` 双键；缺一即降级并标注 `degraded`。
6. **评估集偏差**：自建 72 决策点与 30 场景样本量有限，结论只作方向；不得当作普适指标外推，基准结论必须以公开数据集同 harness 结果为准。
7. **文档与门禁联动**：`docs:crosscheck`、`ledger:check`、`census:check` 会因新导出变化而红；按脚本提示更新，不得跳过或改检查规则。
8. **环境 key 被当作可解释字段**：若 cortex 依内容解析版本或路径，会把记忆层与包管理耦合。缓解：类型为不透明字符串，cortex 只校验十六进制形态并原样返回；完整性由 operon 的 `verify` 负责；跨包 E2E 只断言往返相等。

**不变量**

1. 未开启主动式与会话连续性时，存储零写入、检索零变化。
2. `cortex-core` 零 I/O、零环境变量、零 Node 内置模块、零时间 / 随机调用。
3. 已说账本唯一写入点在 cortex；operon 不持有可伪造副本。
4. 检索仍用既有 `SearchIndex`、`retrieve`、`selectSessionBudget`、`selectTurnsWithinBudget`；不新增排序器。
5. 观测默认不入长期记忆；只有 `spoken` 或 `resolved` 的观测经 `admitTurns` 准入。
6. 所有状态转移幂等；所有输出只依赖注入输入；同一输入重放逐字节一致。
7. 会话摘要只由轮次计算，可由轮次集合复算；跨会话检索只在同 `owner` + `deviceId` 内发生。
8. 不引入第二套记忆、不调用模型、不为主动式或会话连续性新增依赖。
9. cortex 不解析锁文件、不引用任何包管理器或环境管理器、不读环境目录；环境信息只以不透明 `environmentKey` 字符串进入 provenance，缺省时检索结果与序列化形状与基线逐字段一致。
