# Cortex 可观测性、管线回调与 microglia 宿主集成：设计、契约与推进计划

**轮次**：R226（设计冻结；无代码改动、无付费调用，¥0）
**日期**：2026-12-30
**作者**：Lambertyan
**配套英文外部设计稿**：`AgentiX-E/cortex/docs/DESIGN-OBSERVABILITY-AND-HOST-PORTS.md`
**研究快照（只读）**：`AgentiX-E/cortex` @ `a0a9cd9c`（R225 后）、`AgentiX-E/cortex-docs` @ `ef528aa`、`AgentiX-E/microglia` @ `edf3438`（R486）、`AgentiX-E/microglia-docs` @ `467cf86`（R485）

> **Abstract (EN).** This document answers three questions with a single, zero-dependency contract
> layer: (1) Cortex should emit OpenTelemetry-aligned spans, metrics and logs, including LLM calls
> and validation failures, with host-supplied dimensions, but it should not own an exporter or a
> hard `@opentelemetry/api` dependency; (2) Cortex should expose typed observation callbacks at
> named pipeline stages, while keeping decision-bearing extension points as explicit ports rather
> than a generic middleware chain; (3) Cortex and microglia can be integrated on the host side
> through a structural contract (telemetry sink + a bounded `ContextAugmenter` port) with zero
> imports between the two repositories, reusing microglia's existing structural `CortexStorage`
> contract and `CortexJournal`. The plan after this design round needs nine engineering rounds
> (R227–R235), 10.5 serial working days (7.0–8.0 days when parallelized under the stated merge
> rules), CNY 0 engineering cost, and at most CNY 40.86 of optional paid evaluation, of which the
> only currently registered spend is microglia's CNY 5.32 (ceiling CNY 5.86).

---

## 0. 结论先行

### 0.1 三个问题的直接回答

| 问题 | 结论 | 形态（一句话） |
| --- | --- | --- |
| 1. Cortex 是否应提供标准 OTEL metrics/traces/logs（含 LLM 调用与校验失败）？Metrics 是否应支持宿主自定义 tags/dimensions？ | **应该提供观测信号，但不应把 OTEL SDK/exporter 塞进内核；自定义 dimensions 应作为一等契约。** | `@agentix-e/cortex-core/observability` 定义零依赖、OTEL 对齐的 span/metric/log 结构契约；`@agentix-e/cortex-otel` 作为第 8 个可选包（optional peer `@opentelemetry/api`）负责映射；宿主通过 `resource` / 默认 `attributes` / 每次调用 `telemetry.attributes` 注入 dimensions，指标侧另有 allowlist 控制基数。 |
| 2. Cortex 是否应在处理管线节点提供 callback API 接入点？ | **应该，但只提供「只读、同步、失败隔离」的阶段观测回调；不提供可改写管线状态的万能 before/after middleware。** | 一个契约、三类信号；**阶段即命名 span**，宿主只需实现 `CortexTelemetrySink` 或 `createCortexTelemetry({ onSpan, onMetric, onLog })`；判定干预继续走既有的显式端口（`valueFunction`、`policy`、`gate`、`reranker`、`QueryPort` 等）。 |
| 3. Cortex 是否应通过通用抽象契约层 / 回调接入点在宿主侧集成 microglia 且完全不耦合？ | **可以且应该，但方向是非对称的：microglia 已通过结构契约把 cortex 当存储/记忆层；cortex 侧只需新增通用 `ContextAugmenter` 端口 + 观测回调，由宿主桥接 microglia，cortex 不 import、不命名、不依赖 microglia。** | 宿主：`mg.recall()` → `ContextAugmenter` 返回有界、带 digest 的规则块 → cortex 预算内装配；宿主在 `answerEnvelope` 后用自己的内容调用 `run.outcome/rate/edit/...`；correlation 用宿主注入的维度（如 `app.task.id`）与 trace id。 |

### 0.2 十条冻结决策

| # | 决策 | 理由（详细见 §8） |
| --- | --- | --- |
| D1 | 核心零依赖，OTEL 通过结构契约 + 独立可选包映射 | 保持 `cortex-core` 可移植、浏览器/边缘可用；避免 `@opentelemetry/api` 进入 core 根闭包并触碰 entry-guard / bundle-guard |
| D2 | 一个契约、三类信号（span / metric / log）；阶段回调就是 span | 不制造第二套「什么被拒绝」的定义；所有信号从既有 readings 派生 |
| D3 | 不做通用 middleware；干预走显式端口 | 保持确定性、可重放、审计可读；防止 `beforeStage/afterStage` 变成隐藏耦合 |
| D4 | dimensions 分三层（resource / instance default / per-call），保留前缀与标量限制，metric 侧 allowlist | 支持按 tenant/workspace/feature arm 过滤聚合，同时防止指标基数爆炸 |
| D5 | 显式传递 trace context，不用 `AsyncLocalStorage` | 便携包禁止 `node:` builtin；并发调用不能共享实例可变状态 |
| D6 | 默认不携带任何内容（prompt/answer/memory text），只带长度、计数、digest、封闭原因码 | 记忆产品的内容即隐私；校验失败只需要「哪个校验面 + 哪个原因」 |
| D7 | 遥测 fail-open：sink 抛错/拒绝不改变产品结果 | 观测不得打断答案；用可选 `onError` 让宿主发现 sink 故障 |
| D8 | 逐调用 usage 走 `CompleteOptions.onUsage`，不扩展进程级单订阅 observer | 现有 `observeUsage` 是「替换式单管道」，并发下拆账易错；保留它给既有评测路径兼容 |
| D9 | microglia 集成不做成 cortex/microglia 互相依赖，也暂不发布桥接包 | 复用 microglia 既有结构 `CortexStorage` 契约与 `CortexJournal`；桥接代码只在宿主；抽取第三方包的判据见 §5.6 |
| D10 | 观测本身不宣称 SOTA 提升；microglia 注入的 SOTA 假设必须走预注册付费确认 | 现有 +3.0pp 是 microglia notes harness（77.2→80.2），不是 cortex 正式 `S1` 94.55% 口径；家族校正后 p=0.107，需一次 ¥5.32（ceiling ¥5.86）确认 |

### 0.3 成本与时间总览

| 项 | 数值 |
| --- | --- |
| 本设计轮（R226） | **¥0**，累计维持 **¥1090.109243**；未发布任何 npm 包 |
| 工程实现（R227–R235） | **¥0**（全部离线、无模型调用；TDD + `pnpm check` 全门禁） |
| 串行总工期 | **10.5 个工作日**（含每轮测试/文档/CI 收尾） |
| 并行化墙钟工期 | **7.0 个工作日**（同仓多 worktree 并行 + 串行合并；加 0.5–1.0 天合并/证据冲突处理约 **7.5–8.0 天**） |
| 已注册的付费步骤（microglia 仓，可立即并行） | R485/R486 预注册的 LongMemEval 对照：预期 **¥5.3237**，ceiling **¥5.8561**，≤ 0.5 天墙钟 + CI |
| 可选付费步骤（依赖 R234 桥接完成） | cortex + microglia augmenter 的 500×4 两臂宿主级配对评估：估算 **¥20–30**，ceiling **¥35**，需再次明确批准 |
| 全部可预见上限 | **¥40.86**（5.86 + 35）；累计上限 **¥1130.97** |

---

## 1. 现状审计

### 1.1 cortex 现有可观测面（按源码读）

| 能力 | 现状 | 证据（路径） | 缺口 |
| --- | --- | --- | --- |
| 回答/检索读数 | 已有 `answerEnvelope` 的 `status/reason/route/promptDigest/asOf/retrieval/citationCensus/citationVerdicts/usage`；`retrieve` 的 `census/refusal`；`lastDeclineReason()` 六种 + null | `packages/cortex-memory/src/envelope.ts`、`memory.ts` | 只有调用结束后的快照；无跨阶段 span、无逐调用关联、无宿主维度 |
| LLM 用量 | `OpenAICompatibleLLM` 解析 `usage` 并记入进程级聚合；`createUsageTally` / `usageDelta`；`observeUsage` 是**替换式单管道**（`let observer`，再装覆盖前一个） | `packages/cortex-ai/src/usage.ts`（`observeUsage` L367）、`llm/openai-compatible.ts` | 无 per-call 回调；多消费者（宿主 + OTEL + 评测）不能并存；无模型/租户维度；通用 `LLM` 端口拿不到 usage |
| 重试统计 | `retryableFetchWithStats`、`retryStats()` 进程级快照 | `packages/cortex-ai/src/retry.ts` | 无逐调用 span/事件、无维度、无配额耗尽分类指标 |
| 摄取遥测 | `cortex-io` 已有 `TelemetrySink.record({ kind: 'probe'\|'decode'\|'refusal', formatId?, chunks?, refusals?, detail? })`，经 `IngestionPorts.telemetry?` 注入 | `packages/cortex-io/src/ingestion/spi/contracts.ts`、`ingest.ts` | 只有事件回调、无 span/耗时/指标；与其余包无统一契约；detail 是自由字符串 |
| 校验/拒绝 | 错误与拒绝均为封闭词表：io 11 种 `RefusalReason`、scope `out-of-scope`/`policy-denied`、SHACL/ontology gate readings、`ReplyKind`/`RepairPlan`、citation verdict、`EmbeddingSpaceError.reason`、quota 错误类 | `cortex-io/.../contracts.ts`、`cortex-memory/src/ontology.ts`、`reply-repair.ts`、`cortex-ai/src/*/quota-error.ts` | **没有统一的「校验失败计数」出口**；宿主只能各自读 `last*` 或解析错误串 |
| OTEL | 运行时代码零 `@opentelemetry/*` 依赖；`HOST-INTEGRATION-CONTRACT.md` §3 明确「只产出读数、无后台定时器、无 exporter、无计数聚合器」 | 各 `package.json`、`docs/HOST-INTEGRATION-CONTRACT.md` | 宿主需要自己从散落读数折叠，无法按 tenant/feature 维度关联 LLM、校验、检索 |
| 管线扩展 | 已有显式端口：`Storage`/`LLM`/`EmbeddingModel`/`VectorIndex`/`QueryPort`/`Decoder`/`SourceConnector`；记忆侧有 `valueFunction`、`confidenceFor`、`policy`、`gate`、`SearchIndex`/`reranker` | `cortex-core/src/interfaces/`、`cortex-memory/src/types.ts` | 纯观测没有统一回调；纯函数内核不应塞 observer（会破坏纯度/可重放） |

**结论**：缺的不是「再写一个 logger」，而是三件事：**统一信号契约**、**在编排层（而非纯内核）的逐阶段埋点**、**宿主维度的合并与基数治理**。既有读数全部保留，新信号只从同一读数派生，因此不会出现第二套「什么算失败」。

### 1.2 microglia 研究审计（只读克隆，未做任何改动）

**仓库形态（`edf3438` / R486）**：3 个发布单元——`@agentix-e/microglia@1.0.0`（SDK，`dependencies: {}`，14 个显式子路径 `./protocol` `./evaluator` `./capture` `./apply` `./distill` `./memory` `./memory/node` `./transport` `./browser` `./eval` `./sql` `./store` `./control-plane` 等）、`@agentix-e/microglia-server@1.0.0`（hono）、`@agentix-e/microglia-ui@1.0.0`。质量读数（`microglia-docs/PROGRESS.md` R485）：**635 文件 / 12,084 passed / 3 skipped**，四维覆盖率 99.91/99.67/99.96/99.91。

**能力清单（源码与 TECH-DESIGN 对齐）**：

| 能力 | 入口/实现 | 对 cortex 的相关性 |
| --- | --- | --- |
| 带结果采集（capture） | `openMicroglia`、`openTask`、`begin`、`run.complete/outcome/rate/edit/clarify/abstain`、`task.complete` | 宿主已有答案/编辑/失败结果；可作为 cortex 答案后的反馈源 |
| 蒸馏（distill） | 规则解释器 + LLM 解释器、`mg.distill()`，`KnowledgeItem` 带 scope/trust/evidence/validUntil | 把宿主纠正变成带条件/证据/有效期的规则 |
| 注入包（apply） | `buildPack`，**23 个宿主注入运行时门**（`apply/pack.ts` 的 `ccGate`…`egGate` 等 23 字段）、预算、条件先于陈述、`rendered` | 可经通用 `ContextAugmenter` 以有界文本注入 cortex prompt |
| 宿主钩子面 | `TECH-DESIGN.md` §5.6 事件→信任表、§5.9 最小通用契约（`openTask/recall/task.begin/run.*/task.complete/distill/close`） | 桥接只依赖这个**小稳定面**，不碰内部 |
| 控制面/协议/呈现 | `./control-plane` 纯函数事件、`./transport` 有序 at-least-once 事件、`./server`+`./ui` AG-UI 16 事件 | 宿主可观测/评审面；与 cortex 观测契约互补而非重叠 |
| Cortex 已有接缝 | `memory/cortex-contract.ts` 的结构化 `CortexStorage`/`CortexMemoryValue`/`CortexFact`、`memory/cortex-journal.ts` 的 `CortexJournal`（以 cortex `memories` 表 + `value >= 0.5` 准入读回）、`scripts/cortex-conformance.mjs`、`.github/workflows/cortex.yml` | **已证明零运行时耦合可行**：SDK 生产源码对 cortex 运行时导入为 0；CI 克隆 cortex 构建后逐字段对账并在真 `SqliteStorage` 上跑 journal |

**需要纠正的一处陈旧记录**：`microglia-docs/TECH-DESIGN.md` §8.3 的 gap 表（2026-12-13 读取）写 Cortex 无 feedback 类型、无 credit assignment、无 calibration。当前 cortex（`a0a9cd9c`）已导出 `cortex-core/src/feedback/ingest.ts`（`FeedbackEvent`、`admitFeedback`、`fitFeedbackCalibrator`）、`credit/eligibility.ts`（`eligibilityTrace`、`feedbackDelta`、`applyCredit`、`fitAttributedCalibrator`）与 `value/calibration.ts`。因此集成论证**不能**再以「cortex 没有反馈/信用/校准」为前提；剩下的是**产品面差异**（采集 UI/宿主钩子面、23 门、飞轮编排、控制面/AG-UI），而不是内核能力空白。

**现有定量证据（读自 microglia-docs，非 cortex 正式榜）**：
- `eval/results/history/cortex-gain-r428.json`：board 是「LongMemEval-S notes harness（cortex storage + retrieval，transcript withheld，judge=true）」，base 77.20% 不是 cortex 的 `S1` 94.55%；microglia 读包（delivery 层）在相同 reader/fixture/budget 下把 500 题从 77.20% 提到 80.20%（r391→r395，21 胜 6 负，p=0.005925，95% CI [1.00, 4.25]pp）。
- `PROGRESS.md` R485 对该族 6 臂 15 对做可交换零假设置换（4,000 次，seed 485）：家族最大 |net| 的置换 **p=0.10725**，Bonferroni 0.0889，`familySurvives=false`；因此它只算「机制存在的线索」，不是可发布声明。R485/R486 预注册了同 harness 两臂重抽确认：**¥5.3237 预期，ceiling ¥5.8561**（1,997 calls，ceiling 2,197），观测效应处功效 0.823，决策规则「双侧精确 McNemar p<0.05 且 Δ>0」。

### 1.3 标准与竞品对照

| 对象 | 提供什么 | 不提供什么 | 对 cortex 的启示 |
| --- | --- | --- | --- |
| OpenTelemetry + GenAI semconv | 通用 trace/span/metric/log 模型、W3C traceparent、`gen_ai.*` 约定、独立 SDK/exporter | 不知道 cortex 的拒绝词表/门判定 | 信号格式对齐 OTEL，语义属性用 `cortex.*` 承载决策读数；exporter 交给宿主 |
| Langfuse / LangSmith | LLM trace、评分、标注、成本看板 | 无记忆写入价值门、无校验失败封闭词表、无 SHACL/本体门 | 把「决策级读数」作为差异：abstention 原因、校验面/原因、检索 census、citation verdict |
| microglia control-plane / AG-UI | 数据飞轮状态机、事件流、评审 UI | 不承担认知记忆内核与本体/统计仪器 | 二者互补：cortex 发观测信号，microglia 消费宿主内容与结果；不在 cortex 复刻 23 门 |
| cortex 现有 `TelemetrySink`（io） | 三类摄取事件 + 宿主注入 | 无 span/metric/维度/关联 | 保留兼容，统一契约后由适配器桥接，不出现两套定义 |

### 1.4 必须守住的仓库约束

- 依赖政策：`cortex-core` 目前仅 `ml-matrix`；`cortex-ai` 根入口禁 `node:` 与 `@huggingface/transformers`；`cortex-memory`、`cortex-ai`、`cortex-storage` 受 `tools/entry-guard.mjs` 闭包预算约束；`bundle-guard` 单子路径超 2% 必须重新论证而非默认放行。
- 覆盖率门：`coverage:gate` 逐文件四维（lines/branches/functions/statements），新模块必须 100/100/100/100；全仓门 ≥95% 每维。
- 导出普查 / 发布候选证据 / `manual:check` / `docs:crosscheck` / `guard:publish-metadata` 均会在每次新增导出、示例或包时变化，必须显式更新并记录理由。
- 绝不发布 npm 包；PAT/API key 不入库；提交署名 Lambertyan；cortex 只放英文外部文档与英文代码注释，cortex-docs 放中文设计与全部文档。

---

## 2. 契约设计总览

### 2.1 一张图

```mermaid
flowchart LR
  subgraph HOST["宿主应用（拥有内容、租户、请求上下文）"]
    REQ["请求 / 答案 / 编辑 / 失败结果"]
    APP["宿主维度：tenant.id, app.task.id, app.arm..."]
    BRIDGE["宿主桥接（可选）：microglia adapter"]
  end

  subgraph CORTEX["Cortex（零 microglia 依赖）"]
    OBS["@agentix-e/cortex-core/observability<br/>CortexTelemetry / CortexSpan / 目录 / 维度规则"]
    MEM["cortex-memory<br/>retrieve / answer / remember / disclosure / ContextAugmenter"]
    AI["cortex-ai<br/>observeLLM / observeEmbedding / observeRerank"]
    IO["cortex-io<br/>ingest spans + legacy TelemetrySink 适配"]
    PG["cortex-playground<br/>内存缓冲 sink + 无脚本观测页"]
  end

  subgraph SINKS["宿主可选的接收端"]
    OTEL["@agentix-e/cortex-otel<br/>→ @opentelemetry/api（optional peer）"]
    MICRO["@agentix-e/microglia<br/>openTask / recall / run.* / distill"]
    CUSTOM["宿主自定义 sink / onSpan,onMetric,onLog"]
  end

  REQ --> MEM
  REQ --> BRIDGE
  APP --> OBS
  MEM --> OBS
  AI --> OBS
  IO --> OBS
  PG --> OBS
  OBS --> OTEL
  OBS --> CUSTOM
  BRIDGE --> MICRO
  MEM -. "ContextAugmenter（宿主注入）" .-> BRIDGE
```

### 2.2 分层与依赖方向

```text
@agentix-e/cortex-core/observability   （零运行时依赖、纯类型 + 小工具）
        ▲                ▲                 ▲                 ▲
        │                │                 │                 │
 cortex-memory      cortex-ai          cortex-io        cortex-playground
        │                │                 │                 │
        └────────────────┴────────┬────────┴─────────────────┘
                                  ▼
                       @agentix-e/cortex-otel   （第 8 个包；optional peer @opentelemetry/api）
                                  │
                                  ▼
                       @opentelemetry/api → 宿主的 SDK / exporter

宿主桥接（不在两仓内）：同时引用 @agentix-e/cortex-* 与 @agentix-e/microglia，二者互不 import。
```

- `cortex-core` 根入口**不**新增导出，`observability` 作为新子路径 `./observability` 单独发布，避免根包体积与 `./isolation` / `./ontology` 的闭包守卫受影响。
- `cortex-memory` 的闭包会新增 `observability` 与埋点代码，`entry-guard` 预算按实测值重新推导（§6.6），不静默放宽。
- `cortex-otel` 只依赖 `@agentix-e/cortex-core`（type-only）并声明 optional peer `@opentelemetry/api`；不含任何 Node 内建，浏览器/边缘可用。

---

## 3. 问题 1：OTEL 观测契约与宿主 dimensions

### 3.1 为什么是「结构契约 + 可选适配器」

| 方案 | 优点 | 代价 | 裁决 |
| --- | --- | --- | --- |
| A. `cortex-core` 硬依赖 `@opentelemetry/api` | 直接调用 API | 把外部 SDK 语义与版本带进零依赖内核；不符合「四个端口即全部扩展面」；增加浏览器闭包风险 | 拒绝 |
| B. 仅输出 JSON 日志/stdout | 简单 | 无跨进程 context、无 metric 语义、宿主仍需二次解析；不是标准 | 拒绝 |
| C. 自有零依赖结构契约 + 独立 OTEL 适配包 | 内核保持可移植；OTEL 映射可独立测试/升级；不强迫非 OTEL 宿主装依赖 | 需要维护 ~300 行契约与目录；新增一个可选包 | **采纳** |

### 3.2 核心 API（`@agentix-e/cortex-core/observability`）

```ts
/** 标量维度值：只允许 string | number(finite) | boolean，禁止嵌套与数组（基数治理）。 */
export type TelemetryValue = string | number | boolean;
export type CortexAttributes = Readonly<Record<string, TelemetryValue>>;

export type TraceContext = {
  readonly traceId: string;   // 32 hex，W3C traceparent 兼容
  readonly spanId: string;    // 16 hex
  readonly traceFlags?: number;
  readonly traceState?: string;
};

export type SpanKind = 'internal' | 'server' | 'client' | 'producer' | 'consumer';

export type SpanInfo = {
  readonly name: string;
  readonly kind?: SpanKind;
  readonly parent?: TraceContext;
  readonly attributes?: CortexAttributes;
};

export interface CortexSpan {
  readonly context: TraceContext;
  setAttribute(key: string, value: TelemetryValue): void;
  addEvent(name: string, attributes?: CortexAttributes): void;
  setStatus(status: 'ok' | 'error', reason?: string): void;
  end(): void;
}

export type MetricInstrument = 'counter' | 'histogram' | 'gauge';
export type MetricRecord = {
  readonly name: string;
  readonly instrument: MetricInstrument;
  readonly value: number;
  readonly unit: string;
  readonly attributes: CortexAttributes;
};

export type LogSeverity = 'info' | 'warn' | 'error';
export type LogRecord = {
  readonly severity: LogSeverity;
  readonly body: string;
  readonly attributes: CortexAttributes;
};

export interface CortexTelemetry {
  startSpan(info: SpanInfo): CortexSpan;
  recordMetric(record: MetricRecord): void;
  recordLog(record: LogRecord): void;
}

/** 低层 sink：接收「已完成」的 span 与 metric/log 记录；回调 API 也由此派生。 */
export interface CortexTelemetrySink {
  readonly span?: (span: SpanRecord) => void;
  readonly metric?: (record: MetricRecord) => void;
  readonly log?: (record: LogRecord) => void;
}

export type SpanRecord = {
  readonly name: string;
  readonly kind: SpanKind;
  readonly context: TraceContext;
  readonly parentSpanId?: string;
  readonly startAt: number;   // epoch ms，由注入 clock 产生
  readonly endAt: number;
  readonly status: 'ok' | 'error' | 'unset';
  readonly statusReason?: string;
  readonly attributes: CortexAttributes;
  readonly events: readonly { readonly name: string; readonly at: number; readonly attributes: CortexAttributes }[];
};

export const NOOP_TELEMETRY: CortexTelemetry;

export type CortexTelemetryOptions = {
  readonly sink: CortexTelemetrySink;
  /** 常量维度（service.name / deployment.environment / tenant.id 等），每个信号都带。 */
  readonly resource?: CortexAttributes;
  /** 实例默认维度，每个信号都带。 */
  readonly attributes?: CortexAttributes;
  /** 指标侧宿主维度 allowlist；缺省为全部宿主维度（不推荐高基数键）。 */
  readonly metricKeys?: readonly string[];
  /** 构造期必须注入 clock；默认 () => Date.now()，测试注入假时钟。 */
  readonly clock?: () => number;
  /** sink 抛错时的诊断回调（不得再次抛错）；缺省吞掉，保证 fail-open。 */
  readonly onError?: (error: unknown, signal: 'span' | 'metric' | 'log') => void;
};

export function createCortexTelemetry(options: CortexTelemetryOptions): CortexTelemetry;

/** 每次调用的关联与维度覆盖；显式传递，不依赖 AsyncLocalStorage。 */
export type TelemetryScope = {
  readonly parent?: TraceContext;
  readonly attributes?: CortexAttributes;
};
```

**语义要点**：

1. **一次性完整 span**：`startSpan(...).end()` 后向 sink 交付一个 `SpanRecord`（含 `startAt/endAt/status/attributes/events`）。OTEL 适配器可直接用 `tracer.startSpan(name, { startTime, attributes })` + `end(endTime)` 重建，避免流式半开 span 的生命周期管理。
2. **显式父子**：父上下文由调用方持有并作为 `parent` 传入；**不使用 `AsyncLocalStorage`**，因为 `cortex-memory`/`cortex-ai` 必须可移植，且同一 `CortexMemory` 实例可能并发处理多个租户请求，实例字段不是安全上下文。
3. **fail-open**：`createCortexTelemetry` 对每个 `sink` 回调 try/catch；`startSpan` 内部捕获构造失败并返回共享 noop span；`recordMetric`/`recordLog` 不再抛。`cortex-otel` 同理包裹 SDK 调用。产品结果与遥测是否存在/是否抛错无关（§6.4 有专门测试）。
4. **时间来自注入 clock**： instrumentation 不读 `Date.now()`；`createCortexTelemetry` 的 `clock` 默认 `Date.now`，测试注入定步长时钟；`CortexMemoryOptions.now` 是固定 epoch，不用于计时。
5. **无采样**：采样由宿主的 OTEL SDK / sink 决定；cortex 始终发出（消息/指标不因 trace 采样而丢失）。

### 3.3 目录：spans / metrics / logs

单一真源在 `cortex-core/src/observability/catalog.ts` 导出冻结常量 `CORTEX_SPANS` / `CORTEX_METRICS` / `CORTEX_RESERVED_PREFIXES`，测试钉住名称、单位与 instrument 类型。

**Spans（P0/P1）**：

| Span 名 | 包 | 关键属性（`cortex.*` / `gen_ai.*`） | 说明 |
| --- | --- | --- | --- |
| `cortex.memory.retrieve` | memory | `route`, `candidate.count`, `admitted.count`, `delivered.count`, `refusal` | 检索根 span；子 span 见下 |
| `cortex.memory.retrieve.filter` | memory | `candidates.in`, `candidates.out`, `policy`, `scope` | 准入/可见性过滤 |
| `cortex.memory.retrieve.rerank` | memory | `rerank.enabled`, `rerank.kind`, `candidates.in`, `candidates.out` | 重排（词法/嵌入/LLM） |
| `cortex.memory.answer` | memory | `route`, `status`(answered/abstained/declined), `reason`, `prompt.chars`, `prompt.digest`, `citation.count`, `reply.kind` | 回答根 span；内部嵌套 retrieve |
| `cortex.memory.prompt.build` | memory | `route`, `prompt.chars`, `evidence.count`, `stable.chars`, `augment.providers` | 提示装配 |
| `cortex.memory.remember` | memory | `turns`, `admitted`, `rejected`, `duplicates` | 写入/追加 |
| `cortex.memory.write.gate` | memory | `decision`(admitted/rejected), `value`, `threshold` | 价值门 |
| `cortex.memory.admit` | memory | `turns`, `admitted`, `rejected`, `reason` | `admitTurns` |
| `cortex.memory.consolidate` | memory | `items.in`, `items.out`, `removed`, `merged` | 巩固/学习循环 |
| `cortex.memory.disclosure` | memory | `action`(forget/erase/verify), `found`, `clean` | 披露/擦除 |
| `cortex.context.augment` | memory | `provider`, `outcome`(ok/empty/refused/error/timeout), `chars`, `digest` | `ContextAugmenter` 端口 |
| `cortex.shacl.validate` | memory / core-ontology | `shapes`, `data`, `violations`, `conforms` | SHACL 验证重活 |
| `cortex.llm.complete` | ai | `gen_ai.system`, `gen_ai.request.model`, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`, `gen_ai.usage.cache_read_input_tokens`, `cortex.usage.truncated`, `cortex.outcome` | LLM 文本调用 |
| `cortex.llm.complete_structured` | ai | 同上 + `cortex.schema.json`（schema 名称/摘要，不含内容） | 结构化调用 |
| `cortex.embedding.embed` | ai | `gen_ai.request.model`, `cortex.embedding.count`, `cortex.embedding.dimensions`, `cortex.cache.hit` | 嵌入调用 |
| `cortex.rerank.score` | ai | `cortex.rerank.kind`, `cortex.rerank.candidates` | 重排调用 |
| `cortex.ingest.source` | io | `format.id`, `bytes`, `source.kind` | 单源摄取根 span |
| `cortex.ingest.probe` / `decode` / `anchor` / `profile` | io | `format.id`, `chunks`, `refusals` | 摄取子阶段 |
| `cortex.telemetry.explain`（仅测试/文档） | — | — | 不导出为产品 span |

**Metrics（P0/P1；unit 为 UCUM/OTEL 风格）**：

| Metric 名 | Instrument / unit | 标签（除宿主维度） | 用途 |
| --- | --- | --- | --- |
| `cortex.llm.calls` | counter `{call}` | `gen_ai.request.model`, `cortex.operation`(complete/complete_structured), `cortex.outcome`(ok/error/refused/aborted) | 调用计数与失败率 |
| `cortex.llm.tokens` | counter `{token}` | `gen_ai.request.model`, `cortex.token_type`(input/output/cache_read), `cortex.operation` | 成本归因（C1） |
| `cortex.llm.duration` | histogram `ms` | 同上 | 延迟 |
| `cortex.llm.retries` | counter `{attempt}` | `cortex.retry.reason`(status/network/timeout/quota/unknown), `cortex.retry.status` | 重试开销与 429 |
| `cortex.embedding.calls` | counter `{call}` | `gen_ai.request.model`, `cortex.outcome` | 嵌入调用 |
| `cortex.validation.failures` | counter `{failure}` | `cortex.validation.surface`, `cortex.validation.reason` | **校验失败次数（核心诉求）** |
| `cortex.retrieval.items` | histogram `{item}` | `cortex.retrieval.phase`(candidate/admitted/delivered), `cortex.route` | 检索漏斗 |
| `cortex.retrieval.duration` | histogram `ms` | `cortex.route` | 检索延迟 |
| `cortex.abstentions` | counter `{abstention}` | `cortex.abstention.reason`(6 种封闭值) | 弃答归因 |
| `cortex.memory.writes` | counter `{item}` | `cortex.write.decision`(admitted/rejected), `cortex.write.reason` | 写入门 |
| `cortex.citations` | counter `{citation}` | `cortex.citation.verdict`(ok/unresolved/moved/declined) | 引用验证 |
| `cortex.context.augment.calls` | counter `{call}` | `cortex.augment.provider`, `cortex.augment.outcome` | 规则注入健康度 |
| `cortex.context.augment.chars` | histogram `{char}` | `cortex.augment.provider` | 注入成本 |
| `cortex.ingestion.refusals` | counter `{refusal}` | `format.id`, `cortex.refusal.reason`（io 11 种封闭值） | 摄取拒绝 |
| `cortex.ingestion.chunks` | counter `{chunk}` | `format.id` | 摄取产出 |

**校验面（`cortex.validation.surface`，封闭）与原因来源**：

| surface | 产生点 | `reason` 取值来源 |
| --- | --- | --- |
| `shacl` | `validateShapes` / SHACL 套件 | `ValidationReport` 的 violation 计数 + 具名失败面（不逐条打日志） |
| `shapes` | `createShapesGate` | gate reading 的拒绝原因 |
| `ontology` | `createOntologyGate` / 一致性装配 | reading 的 refusal/problem 码 |
| `compilation` | `createCompilationGate` | gate reading 的 reason |
| `extraction` | `createExtractionGate` / 结构化 JSON 解析 | 解析/校验的封闭码（如 `not-json`、`schema`） |
| `learning` | `createLearningGate` | gate reading 的 reason |
| `certificate` | `verifyCertificate` / 证书装配 | 具名 certificate problem |
| `reply` | `classifyReply` / `planReplyRepair` | `ReplyKind`（如 `empty`、`no-answer` 等既有封闭值） |
| `citation` | citation 验证 | `CitationVerdict` 的失败值 |
| `scope` | scope/policy 校验 | `out-of-scope` / `policy-denied` |

> 原则：**surface 只决定「哪个面」，reason 沿用该面既有的封闭词表**；不为遥测另造同义词。若某面当前只有自由文本，计划中先补封闭码再加遥测（R229/R230 的验收项之一），不允许把自由字符串塞进指标标签。

**Logs（P0）**：

| 事件 | severity | body（固定短句，不含内容） | attributes |
| --- | --- | --- | --- |
| 校验失败 | `warn` / `error` | `validation failed: <surface>` | surface、reason、route/operation、宿主维度 |
| scope 拒绝 | `warn` | `scope refused: <reason>` | reason、route |
| 弃答 | `info` | `answer abstained: <reason>` | reason、route |
| 配额耗尽 | `error` | `quota exhausted: <provider-kind>` | `cortex.quota.kind`(embedding/llm)、status |
| 重试耗尽 | `warn` | `retry exhausted` | attempts、lastStatus |
| 引用被拒 | `warn` | `citation declined` | citation.count、verdict 统计 |
| augmenter 拒绝/异常/超时 | `warn` | `context augmentation <outcome>` | provider、outcome |

### 3.4 宿主 dimensions / tags 契约

**三层来源 + 一个投影**：

| 层 | 何时给 | 作用域 | 示例 | 覆盖规则 |
| --- | --- | --- | --- | --- |
| `resource` | 构造 `createCortexTelemetry` | 所有信号（span/metric/log） | `service.name`, `deployment.environment`, `tenant.id` | 最低层，可被同名 instance/per-call 覆盖（仅非保留键） |
| `attributes`（实例默认） | 构造 | 所有信号 | `app.name`, `app.version`, `cortex.memory.name`（若允许） | 覆盖 resource |
| `TelemetryScope.attributes`（每次调用） | `retrieve/answerEnvelope/remember/ingest/...` 的 options | 该次调用及其所有子 span/metric/log | `app.request.id`, `app.task.id`, `app.workspace.id`, `app.experiment.arm` | 覆盖实例默认 |
| 内建属性 | instrumentation 内部 | 单个 span/metric/log | `cortex.validation.surface`, `gen_ai.request.model` | **最高优先级**；宿主同前缀键在清洗阶段被丢弃 |

**规则（必须全部由纯函数实现并测试）**：

1. **保留前缀**：`cortex.`、`gen_ai.`、`error.`、`otel.`。宿主传入的 `resource`/`attributes`/`TelemetryScope.attributes` 中这些前缀的键被丢弃（构造期报 `CortexTelemetryConfigError` 也可，但 per-call 只能清洗不抛）。
2. **标量**：值必须是 `string | finite number | boolean`；`NaN`/`Infinity`、对象、数组、`null`/`undefined` 丢弃。
3. **键与值上限**：键匹配 `^[a-zA-Z][a-zA-Z0-9_.-]{0,127}$`；字符串值长度 ≤ 256（超限丢弃，不截断，避免假值）；每个属性包从宿主侧最多 64 个键。
4. **构造期严格 vs 调用期宽松**：`createCortexTelemetry` 对 `resource`/`attributes`/`metricKeys` 做校验，非法即抛 `CortexTelemetryConfigError`（`name` 固定，`reason` 具名：`reserved-key`、`non-scalar`、`bad-key`、`too-long`、`too-many`）；每次调用的 `TelemetryScope.attributes` 走 `sanitizeHostAttributes`，非法项**静默丢弃**（观测不得打断请求），并在单元测试钉住丢弃集合。
5. **指标 allowlist**：若给 `metricKeys`，metric 记录只保留 `resource`/`attributes`/per-call 中键名在 allowlist 内（或等于内建 metric 标签）的宿主维度；span/log 不受限。未给时默认全量带，文档明确警告高基数键（request id）应只进 span/log。
6. **禁止内容**：cortex 不对宿主维度做 PII 检测；文档要求宿主传哈希后的用户 id（如 `app.user.id_hash`）。cortex 自己永不把 prompt/answer/证据/记忆文本放入任何信号。
7. **合并顺序**：resource → instance attributes → per-call attributes → 内建（后者覆盖前者；保留前缀的宿主键已在前三步被滤掉）。

**示例**：

```ts
import { createCortexTelemetry } from '@agentix-e/cortex-core/observability';

const telemetry = createCortexTelemetry({
  sink: {
    span: (s) => {
      // 例如转发到自建审计或 OTLP 适配器
      console.log(s.name, s.context.traceId, s.attributes);
    },
    metric: (m) => void m,
    log: (l) => void l,
  },
  resource: { 'service.name': 'memory-api', 'deployment.environment': 'prod' },
  attributes: { 'tenant.id': 'acme', 'app.version': '1.4.0' },
  metricKeys: ['tenant.id', 'app.version', 'app.experiment.arm'], // app.request.id 只进 span/log
});

// 每次调用覆盖维度并显式传父上下文
const reading = await memory.retrieve(question, {
  telemetry: {
    parent: incomingTraceContext,
    attributes: { 'app.request.id': requestId, 'app.experiment.arm': arm },
  },
});
```

### 3.5 OTEL 映射（`@agentix-e/cortex-otel`）

| Cortex 信号 | OTEL 映射 | 备注 |
| --- | --- | --- |
| `CortexSpan` | `tracer.startSpan(name, { kind, startTime: new Date(startAt), attributes, links? })` → `setStatus` / `addEvent` / `end(new Date(endAt))` | 父上下文以 `context.setSpan(ctx, trace.setSpanContext(...))` 注入；`traceId/spanId` 直接来自 W3C context；采样尊重宿主 sampler |
| `MetricRecord` | `meter.createCounter/createHistogram/createGauge`（按目录缓存在 adapter 内）→ `add(value, attributes)` | 同名同 instrument 复用；unit 透传；不内置聚合/导出 |
| `LogRecord` | `logger.emit({ severityText, body, attributes })`（若宿主提供 logger）或退化到 `log` span event | 若 `@opentelemetry/api` 版本无 logs API，走 `onLog` 回调降级；adapter 明确声明能力矩阵 |
| resource | `Resource` 属性合并进 attributes（或由宿主 Resource 统一提供） | adapter 不覆盖宿主已有 Resource；同名键保留宿主 Resource 值并记录到 adapter 诊断 |
| 维度 | span/metric/log attributes 原样透传（已清洗） | `gen_ai.*` 遵守 GenAI semconv 子集；`cortex.*` 为自有命名空间 |
| 错误 | span `setStatus('error', reason)` + `error.type` 属性（错误类名/封闭 code），**不带 message** | 防止错误消息夹带内容 |

**adapter API 草案**：

```ts
import { createOtelTelemetry } from '@agentix-e/cortex-otel';
// 不传入 SDK 类型，依赖 optional peer 的全局/显式 provider：
const telemetry = createOtelTelemetry({
  tracer: trace.getTracer('cortex'), // 或显式传入 tracer/meter/logger
  meter: metrics.getMeter('cortex'),
  logger: logs.getLogger?.('cortex'),
  resource: { 'service.name': 'memory-api' },
});
```

**为什么不是把 OTEL 依赖放进 `cortex-ai` 的某个子路径**：`cortex-ai` 是模型适配器包，观测是横切契约；单独包能独立版本与独立 peer 版本范围，并让 `@agentix-e/cortex-core` 的「零 I/O/零依赖」主张保持诚实。代价是发布单元 7→8：R232 必须同步 `release-candidate` 证据、`publish-metadata`、`census` 与 README 包表。

### 3.6 与现有契约的兼容

- `HOST-INTEGRATION-CONTRACT.md` §3 写「产品只产出读数、不提供计数聚合器」。本设计**不改变默认行为**：不传 `telemetry` 时仍是纯读数、零定时器、零 exporter；新增的是**可选的信号出口**，且所有信号由既有读数派生，不新增第二套拒绝定义。R227 会在该文档 §3 追加一段说明（英文），R235 在 `docs:crosscheck` 中对齐。
- `cortex-io` 的 `TelemetrySink` 保留为兼容类型；`IngestionPorts.telemetry` 仍可用，新增 `IngestionPorts.observer?: CortexTelemetry`。内部把 legacy 3 类事件映射为 span/metric（`probe`→`cortex.ingest.probe`、`decode`→`cortex.ingest.decode` + `cortex.ingestion.chunks/refusals`、`refusal`→`cortex.ingestion.refusals` + log）；不新增第二套摄取状态机。
- `cortex-ai` 的 `observeUsage` 保留原语义（替换式单管道，供 `cortex-eval` 的 per-side 拆账使用）；新增 `CompleteOptions.onUsage?: (usage: CompletionUsage) => void`（core 定义结构类型 `CompletionUsage { promptTokens; completionTokens; cacheHitPromptTokens?; }`，`cortex-ai` 的 `LlmUsage` 结构兼容）。`OpenAICompatibleLLM` 在调用 `recordUsage` 的同时调用 `opts.onUsage`；`observeLLM` 装饰器用它做**逐调用**usage 归因，不依赖全局 observer，也不覆盖宿主的 observer。

---

## 4. 问题 2：处理管线节点的 callback API

### 4.1 两类扩展面必须分开

| 类别 | 目的 | 契约 | 是否允许改判定/状态 | 现有例子 |
| --- | --- | --- | --- | --- |
| **观测回调（本轮新增）** | 把管线节点的开始/结束/失败/读数交给宿主 | `CortexTelemetry`（span/metric/log）；阶段即命名 span；`CortexTelemetrySink`/`createCortexTelemetry` 可只订阅 | **否**：只读、不可变、同步、失败隔离 | `cortex-io` 既有 `TelemetrySink`（升级接入） |
| **决策端口（既有，不扩张）** | 让宿主替换某个纯判定或数据源 | 显式函数/对象端口，类型化入参与返回值，可单测重放 | 是，但只在该端口的语义边界内 | `valueFunction`、`confidenceFor`、`policy`、`GateOptions`、`QueryPort`、`Decoder`、`SourceConnector`、`reranker`、`LLM`/`EmbeddingModel` |

**明确拒绝**：`beforeStage/afterStage` 形式的通用 middleware、可从回调里修改内部状态/替换读数、异步阻塞式回调、错误被吞后继续假装成功的「可变钩子」。理由：会破坏已有「纯内核 + 显式端口 + 可重放读数」的契约，让同一输入产生不可复现的答案，并且难以审计。

### 4.2 回调形态

```ts
import { createCortexTelemetry } from '@agentix-e/cortex-core/observability';

// 宿主只写回调，不实现类；三个回调都可缺省。
const telemetry = createCortexTelemetry({
  sink: {
    span: (span) => {
      if (span.name === 'cortex.memory.answer') metrics.answers.add(1, span.attributes);
    },
    metric: (m) => hostMeter.add(m.name, m.value, m.attributes),
    log: (l) => hostLogger.emit(l),
  },
  resource: { 'tenant.id': 'acme' },
});
```

- **调用时机**：每个命名节点在进入时 `startSpan`（带父上下文与合并后的维度），正常/拒绝/异常退出时在一次 `finally` 中 `setStatus` + `end`；耗时由 telemetry 实现计算。
- **同步**：回调必须立即返回（`void`）；异步批处理/导出由宿主的 sink 内部排队（与 OTEL SDK 的 SpanProcessor 一致）。cortex 不 `await` 任何遥测回调，避免遥测延迟进入答案关键路径。
- **多订阅**：一个 `CortexTelemetry` 对应一个 sink；需要多目的地时宿主在 sink 内 fan-out，或调用 `createCortexTelemetry` 的 handler 组合（`fanoutSink([...])` 作为辅助工具，失败隔离逐 sink）。**不**提供全局 `setTelemetry`；遥测属于实例/调用，避免进程级全局状态与并发串味。
- **失败隔离**：sink 抛错被捕获并交给可选 `onError`；产品结果不变；`onError` 自身抛错也被捕获。
- **不可变**：传给 sink 的 `attributes`/`events` 是冻结副本（`Object.freeze`），宿主修改不会回写内部；sink 拿不到内部对象引用。
- **零开销**：未配置 `telemetry` 时 `CortexTelemetry` 使用模块级 `NOOP_TELEMETRY`，`startSpan` 返回共享 noop（无分配、无字符串拼接、无时钟读取）；测试断言「无 telemetry 与有 telemetry 的答案/提示/digest 逐字节相同」且「未配置时无新增对象分配路径」（通过路径对比/基准断言）。

### 4.3 节点清单（P0 与 P1）

| 包 | 节点（span） | 触发位置 | 关键读数（来自既有 reading，不新增定义） | 同时发出 |
| --- | --- | --- | --- | --- |
| memory | `cortex.memory.retrieve` | `CortexMemory.retrieve` / `answerEnvelope` 内部检索 | `route`、`census.candidates/admitted/delivered`、`refusal`、`detail` | `cortex.retrieval.items`、`cortex.retrieval.duration` |
| memory | `cortex.memory.retrieve.filter` / `.rerank` | 候选过滤、重排段 | 过滤前后计数、rerank 类型 | 同上（子阶段） |
| memory | `cortex.memory.answer` | `answerEnvelope` / `answer` / 各 route 方法 | `status`、`reason`、`route`、`promptDigest`、`citationCensus`、`retrieval`、`usage` | `cortex.abstentions`、`cortex.citations` |
| memory | `cortex.memory.prompt.build` | 提示装配（含 stable block / augmenter） | `prompt.chars`、`evidence.count`、`stable.chars`、`augment.providers` | — |
| memory | `cortex.memory.remember` / `.admit` | `remember`、`admitTurns`/`admitSessions` | `appended`/`duplicates`、`admitted`/`rejected` | `cortex.memory.writes` |
| memory | `cortex.memory.write.gate` | `decideWrite` 调用点 | `decision`、`value`、`threshold` | `cortex.memory.writes` |
| memory | `cortex.memory.consolidate` | 学习/巩固循环 | 输入/输出/移除计数 | —（P3） |
| memory | `cortex.memory.disclosure` | `DisclosureSession` 的 forget/erase/verify | `action`、`found`、`clean` | — |
| memory | `cortex.context.augment` | `ContextAugmenter.augment` | `provider`、`outcome`、`chars`、`digest` | `cortex.context.augment.calls/chars` |
| memory | `cortex.shacl.validate` | SHACL 验证入口 | `conforms`、`violations` | 失败时 `cortex.validation.failures` + log |
| ai | `cortex.llm.complete` / `.complete_structured` | `observeLLM` 包装的调用 | `gen_ai.*`、usage、outcome | `cortex.llm.calls/tokens/duration` |
| ai | `cortex.embedding.embed` | `observeEmbedding` | 条数、维度、缓存命中、outcome | `cortex.embedding.calls` |
| ai | `cortex.rerank.score` | `observeRerank` | 类型、候选数、outcome | —（P2） |
| ai | （重试事件） | `retryableFetch` 统计 | attempts、reason、status、等待 | `cortex.llm.retries` + log |
| io | `cortex.ingest.source` 及 `probe/decode/anchor/profile` | `ingest()` | `format.id`、`chunks`、`refusals` | `cortex.ingestion.*` + legacy sink 适配 |
| memory | 校验面失败（无独立 span 时） | 各 gate/parse/verify 调用点 | `surface`、`reason` | `cortex.validation.failures` + log |

**不埋点的位置**：`cortex-core` 纯函数内部（`decideWrite`、`decideRetrieval`、`validateShapes` 纯计算等）——由调用它们的编排层记录；`cortex-storage` 默认不埋（P3 可选装饰器 `observeStorage`，高基数且由宿主自己的 DB/驱动观测覆盖更合适）。

### 4.4 验收：回调不会改变产品

| 测试 | 断言 |
| --- | --- |
| 无 telemetry vs 有 telemetry | 相同输入、相同时钟/索引下，`answerEnvelope`、`RetrievalReading`、`promptDigest`、`lastDeclinedReason` 等输出**逐字段/逐字节相等** |
| 抛错 sink | sink 的 span/metric/log 回调每次抛错，产品仍返回正确答案/原拒绝；`onError` 被调用且收到具名 signal 类型 |
| 并发隔离 | 同一 `CortexMemory` 实例并发两次不同 `TelemetryScope.attributes` 的 `answerEnvelope`，每个 span/metric/log 的维度只属于其调用，无交叉 |
| 零内容 | 所有生成的 span/metric/log 序列化字符串中不包含 prompt、答案、证据文本、记忆原文（用明显哨兵文本断言） |
| 维度清洗 | 保留前缀、非标量、超长、超量全部按契约丢弃；构造期非法配置抛具名 `CortexTelemetryConfigError` |
| 基数 | `metricKeys` 生效：request id 只出现在 span/log，不出现在 metric attributes |

---

## 5. 问题 3：microglia 的零耦合宿主集成

### 5.1 能力与边界的准确判断

| 方向 | 内容 | 是否已有 | 结论 |
| --- | --- | --- | --- |
| microglia → cortex（microglia 把 cortex 当存储/记忆层） | `CortexStorage` 结构契约、`CortexMemoryValue`/`CortexFact` 投影、`CortexJournal`、conformance CI | **已有**（microglia 仓） | 保留，不做新耦合；cortex 仅承诺 `Storage`/`MemoryValue`/`Fact` 结构稳定并在版本说明中标注 |
| cortex → microglia（cortex 把观测/结果交给 microglia 消费） | cortex 发 span/metric/log；宿主拿自己的内容调用 microglia 的 `run.edit/rate/outcome/...` | 无 | **通过观测契约 + 宿主桥接实现**；cortex 不认识 microglia |
| microglia → cortex（microglia 的规则包注入 cortex 提示） | 宿主 `mg.recall()` 得到 `rendered`，经 cortex 通用 `ContextAugmenter` 端口进入提示 | 无 | **新增通用端口**；不依赖 microglia 类型，不把规则伪装成证据 |

### 5.2 现有接缝的复用

microglia 的 `CortexJournal` 已经证明「一个系统以结构契约使用另一个系统的存储」可行：`memories` 表行由 `toCortexMemory` 写入，`load()` 只在 `value >= 0.5` 时提供知识项，`cortex.yml` 克隆并构建 cortex，用 `scripts/cortex-conformance.mjs` 逐字段比对 `createMemory` 输出并在真 `SqliteStorage` 上运行 journal。cortex 侧**无需**为这个方向改任何代码；R234 的跨系统一致性仍由 microglia 仓库的 `cortex` workflow 负责（cortex 只提供契约文档与测试 fixture，不复制 microglia 代码）。

### 5.3 新增通用端口：`ContextAugmenter`（`cortex-memory`）

**设计目标**：让任意「外部经验/规则/上下文提供者」在不进入记忆记录、不伪造引用、不突破预算的前提下，向一次回答的提示注入一段有界、可审计的文本。microglia 的 `KnowledgePack.rendered` 是第一个消费者，但契约里**不出现 microglia 任何名字/类型**。

```ts
export type AugmentRequest = {
  readonly question: string;
  readonly route: TurnCapRoute;
  readonly scope?: QaScope;
  /** 可用预算（字符），由 cortex 根据本次提示剩余空间算好；不得超用。 */
  readonly budgetChars: number;
  /** 关联与维度（与观测共用；不含证据文本）。 */
  readonly telemetry?: TelemetryScope;
  /** 取消信号（超时/请求取消）。 */
  readonly signal?: AbortSignal;
};

export type Augmentation = {
  /** 稳定提供者 id，如 'microglia'；只允许小写标识符，用于维度与审计。 */
  readonly provider: string;
  readonly text: string;
  /** text 的摘要（FNV-1a 或 SHA-256 hex），由 cortex 校验与记录；不参与引用编号。 */
  readonly digest: string;
  readonly placement: 'stable'; // 首期仅 stable 前缀块，明确不进入证据区
  readonly version?: string;
};

export interface ContextAugmenter {
  readonly id: string;
  /** 可选超时；未声明则完全由宿主控制。 */
  readonly timeoutMs?: number;
  augment(request: AugmentRequest): Promise<Augmentation | undefined> | Augmentation | undefined;
}
```

**语义与不变量**：

1. **只在配置时调用**：`CortexMemoryOptions.contextAugmenters?: readonly ContextAugmenter[]` 缺省空；为空时提示与 digest 逐字节不变（与 R225 前一致），这是零回归的硬断言。
2. **预算**：cortex 在检索/组装后计算 `budgetChars`（由该次提示的剩余字符空间决定，不是常数硬编码）；augmenter 返回 `text.length > budgetChars` → 拒绝（`augment-over-budget`），**不截断**（截断规则会悄悄改变语义）；拒绝后继续无增强回答并记 metric/log。
3. **出错隔离**：抛错、返回非法形状、digest 不匹配、超时 → 记 `outcome=error/refused/timeout`，继续回答，不把错误暴露成产品异常（除非宿主选择让 augmenter 必需；首期不提供必需模式）。
4. **不进入证据/引用**：增强块在提示中以 stable 前缀（独立分隔符）出现，位于证据之前；`AnswerEnvelope` 新增可选 `augmentations: readonly { provider, digest, chars, version? }[]` 记录**元数据**（不含正文）；citation 编号只覆盖语料证据，增强文本不可被引用为证据。这样 microglia 规则不会污染可信度/引用审计。
5. **不改变准入/排序**：augmenter 在检索/准入/重排之后调用，不能增删候选、不能改 `admitted/delivered` 计数；它只能决定是否向提示附加一个有界块。
6. **顺序与确定性**：按 `contextAugmenters` 数组顺序串行调用；每个 provider 的 `augment` 必须确定性（或由宿主接受其非确定性）；`digest` 由 cortex 对 `text` 重新计算并校验，记录在 envelope 与 span。
7. **隐私**：`AugmentRequest` 只给 `question`、`route`、`scope`、预算与关联信息，**不给** cortex 的证据/记忆文本；microglia 侧本来也只需要 `{task, text: question, scope}`。宿主若需要额外上下文自行在宿主侧提供。
8. **超时**：若 augmenter 声明 `timeoutMs`，cortex 用 `AbortSignal.timeout`? 注意便携性：`AbortSignal.timeout` 在 Node 18+/现代浏览器可用但可能不在旧边缘；实现用 `setTimeout` + `AbortController`（`setTimeout` 是全局，不是 `node:` builtin），测试用 vitest fake timers；超时后 `signal.aborted = true`，晚到的 resolve 被忽略。

**与预算/提示装配的关系**：复用既有「stable 前缀 + 动态主体」思路（`layer-prompt.ts` 的 `partitionedBuildPrompt` 已证明 stable 前缀可行），但在 `CortexMemory` 主路径上以 `PromptOptions` 的新可选字段 `stableBlock` 实现，缺省不改变任何既有字节；`promptDigest` 自然覆盖增强文本，保证可复现/可审计。

### 5.4 宿主侧桥接（参考流程，代码在宿主，不在两仓）

```ts
// 仅示意：宿主同时使用 @agentix-e/cortex-memory 与 @agentix-e/microglia；两包互不 import。
import { openMicroglia } from '@agentix-e/microglia';
import { CortexMemory } from '@agentix-e/cortex-memory';

const mg = await openMicroglia({ app: 'tickets', namespace: tenantId, store: mgStore });
const taskType = 'ticket.classify';

const augmenter = {
  id: 'microglia',
  timeoutMs: 250,
  async augment(req) {
    const pack = await mg.recall({ task: taskType, text: req.question, scope: req.scope });
    if (!pack.rendered) return undefined;
    return { provider: 'microglia', text: pack.rendered, digest: digestOf(pack.rendered), placement: 'stable' as const };
  },
};

const memory = new CortexMemory({
  /* ...llm/storage/gate... */
  contextAugmenters: [augmenter],
  telemetry: hostTelemetry, // 同一个观测契约
});

// 一次请求：correlation 用宿主维度带进 cortex 的 span
const trace = { /* 宿主 W3C 上下文或新根 */ };
const task = mg.openTask({ taskId: requestId, taskType });
const envelope = await memory.answerEnvelope(question, {
  telemetry: { parent: trace, attributes: { 'app.request.id': requestId, 'app.task.type': taskType } },
});
const run = task.begin({ attempt: 1, input: { question }, pack: lastPack });
await run.complete({ answer: envelope.answer });
if (!envelope.ok) await run.outcome(false, envelope.reason); // 失败结果成为微胶质反馈
// 用户编辑/评分时：
await run.edit(editedAnswer);
await run.rate('down', ['too_narrow']);
await task.complete({ status: 'accepted' });
await mg.distill(); // 周期性、幂等
```

**关键边界**：
- 内容（question/answer/edit）只经宿主；cortex 的遥测不带内容，microglia 的 `run.edit` 需要的 `after` 由宿主从自己的请求上下文提供。
- correlation 用宿主维度（例 `app.request.id`）和 OTEL trace id；不要求 cortex 知道 microglia 的 `taskId` 语义。
- 何时 `recall`：遵循 microglia `TECH-DESIGN` §5.9 的时序证据（非终局失败后、修复轮前；空 `rendered` 保持 prompt 字节不变），不在首次回答前盲目注入；cortex 的 `ContextAugmenter` 在提示装配前调用，正好对齐。
- `mg.distill()` 的触发由宿主调度（cron/任务结束），不在 cortex 请求路径内做后台定时器。

### 5.5 为什么这是「完全不耦合」

- cortex 任何包/类型/文档的公共 API 不出现 `microglia` 名称；`ContextAugmenter` 是通用接口，任何提供者（规则库、工单知识、租户 SOP）都可实现。
- microglia 生产源码对 cortex 的运行时导入保持 0；cortex 生产源码对 microglia 的导入保持 0；桥接只在宿主应用。
- 两仓的唯一连接是**结构契约一致性**：microglia 的 `cortex-conformance.mjs`（已有）+ 本设计的观测契约（`CortexTelemetry` 是普通结构接口，microglia 若要消费只需按结构实现，不需要依赖 cortex）。
- **暂不发布 `cortex-microglia-bridge` 包**：当前只有一种宿主接法，发布桥接包会把两个仓库的版本节奏重新绑在一起，并让「谁是契约所有者」变模糊。抽取条件（满足任一且经复核）：① ≥2 个独立宿主重复实现 >200 行桥接；② 需要跨仓发布兼容矩阵；③ 宿主桥接成为安全/合规审计对象。届时也应是独立仓库/包，peer 依赖两边，而不是任一核心包的依赖。

### 5.6 定量价值与 SOTA 关系（诚实口径）

- 现有唯一宿主级读数 `cortex-gain-r428.json`：**LongMemEval-S notes harness（transcript withheld，base 77.20%）** 上，microglia 读包（delivery 层）相对 cortex 存储+检索基线 +3.0pp（77.2→80.2，21 胜 6 负，p=0.0059，95% CI [1.00, 4.25]pp）。它**不是** cortex 正式 `S1` 94.55% 口径（后者公开 prompt、官方 judge、500×4；R428 是不同 harness、不同 base、单次运行）。
- R485 对该指标族做可交换置换校正：家族最大 |net| 的 p=0.10725，`familySurvives=false`，因此该读数不能单独作为 SOTA 声明；R485/R486 已预注册同 harness 两臂重抽确认（¥5.3237，ceiling ¥5.8561，1,997 calls / ceiling 2,197，观测效应处功效 0.823）。
- **因此本计划的 SOTA 表述**：R227–R235 是**基础设施与测量能力**，不直接改变 `S1` 94.55% / `MR` 89.05% / `C1` 5,947 这三个数；它们让 C1 成本/校验失败/延迟可归因，并为「microglia 经验门是否提升 MR/S1」提供可复现的宿主级实验通路。任何准确率提升必须由预注册、配对、同 harness 的付费运行证明；没有证据前不写进产品声明。

---

## 6. 详细实现方案

### 6.1 子包与文件布局

```text
packages/cortex-core/src/observability/
  contract.ts        # 类型：TelemetryValue, CortexAttributes, TraceContext, SpanInfo,
                     #       CortexSpan, CortexTelemetry, SpanRecord, MetricRecord, LogRecord,
                     #       CortexTelemetrySink, TelemetryScope, NOOP_TELEMETRY
  catalog.ts         # CORTEX_SPANS / CORTEX_METRICS / CORTEX_RESERVED_PREFIXES / 上限常量
  dimensions.ts      # sanitizeHostAttributes, mergeAttributes, validateConfigAttributes
  telemetry.ts       # createCortexTelemetry（clock/handler/fail-open/冻结副本/onError）
  index.ts           # 唯一 barrel；package.json exports["./observability"]
packages/cortex-core/src/interfaces/llm.ts
                     # CompleteOptions.onUsage?: (usage: CompletionUsage) => void
                     # export type CompletionUsage = { promptTokens; completionTokens; cacheHitPromptTokens?; answerChars? }
packages/cortex-ai/src/observe.ts
                     # observeLLM / observeEmbedding / observeRerank（品牌防重复包裹、逐调用 span/metric/usage）
packages/cortex-ai/src/llm/openai-compatible.ts
                     # 调用 opts.onUsage（在 recordUsage 同点，不改变响应解析）
packages/cortex-ai/src/retry.ts
                     # 可选 onRetry 回调/统计注入（保留 retryStats 全局兼容）
packages/cortex-io/src/ingestion/observe.ts
                     # legacy TelemetrySink ↔ CortexTelemetry 适配；事件→span/metric 映射
packages/cortex-io/src/ingestion/ingest.ts + spi/contracts.ts
                     # IngestionPorts.observer?: CortexTelemetry；保留 telemetry?: TelemetrySink
packages/cortex-memory/src/observe.ts
                     # 校验失败/弃答/检索/写入的统一发射器（surface/reason 映射表）
packages/cortex-memory/src/augment.ts
                     # ContextAugmenter / AugmentRequest / Augmentation + 预算/超时/校验
packages/cortex-memory/src/memory.ts / envelope.ts / types.ts / prompt.ts
                     # CortexMemoryOptions.telemetry?, contextAugmenters?;
                     # RetrievalOptions/AnswerEnvelopeOptions.telemetry?: TelemetryScope;
                     # AnswerEnvelope.augmentations?; PromptOptions.stableBlock?（缺省不变）
packages/cortex-otel/
  package.json       # @agentix-e/cortex-otel 0.1.0; peerDependenciesMeta.@opentelemetry/api optional
  tsconfig.json
  src/index.ts       # createOtelTelemetry（tracer/meter/logger 映射、Noop 降级、错误隔离）
  src/*.test.ts      # 真 @opentelemetry/api + @opentelemetry/sdk-* 内存 exporter 的 contract tests
packages/cortex-playground/src/
  telemetry-buffer.ts  # 有界内存 sink（span/metric/log 环形缓冲；只存已清洗维度）
  telemetry-view.ts    # 无脚本表格视图 + 维度过滤/聚合计数
  portal.ts/server.ts  # GET /observability（按 query 过滤维度）、导航、样式
```

**依赖分层**：

- `cortex-core/observability`：0 运行时依赖（只用自身类型与纯函数）。
- `cortex-ai`、`cortex-memory`、`cortex-io`：仅依赖 `@agentix-e/cortex-core`（已有），新增 `observability` 子路径导入；不新增第三方依赖。
- `cortex-otel`：`dependencies: {}`，`peerDependencies: { "@opentelemetry/api": "^1.9.0" }`，`peerDependenciesMeta: { "@opentelemetry/api": { "optional": true } }`；只 import `@opentelemetry/api` 类型与 `trace`/`metrics`/`logs` API；不引入 exporter。
- `cortex-playground`：只引入 core observability（已有依赖 `cortex-core`），自建有界缓冲；不新增包。
- 任何包不得 import microglia（并在 `tools/export-census`/CI 的依赖方向测试中可加一条断言）。

### 6.2 公共 API 变更清单（向后兼容）

| 位置 | 新增 | 兼容性 |
| --- | --- | --- |
| `@agentix-e/cortex-core/observability` | 全部新类型/函数/常量 | 新子路径；根入口不变 |
| `@agentix-e/cortex-core` `LLM` | `CompleteOptions.onUsage?`、`CompletionUsage` | 可选字段，现有实现忽略即可；`exactOptionalPropertyTypes` 下注意 `?:` |
| `cortex-ai` | `observeLLM`、`observeEmbedding`、`observeRerank` | 新增导出；`LlmUsage` 结构满足 `CompletionUsage` |
| `cortex-io` | `IngestionPorts.observer?`、`observe.ts` | `telemetry?` 保留；事件语义不增不减 |
| `cortex-memory` `CortexMemoryOptions` | `telemetry?`、`contextAugmenters?` | 缺省无操作/空数组；既有行为与字节不变 |
| `cortex-memory` `RetrievalOptions` / `AnswerEnvelopeOptions` | `telemetry?: TelemetryScope` | 可选；传入只影响观测，不影响结果 |
| `cortex-memory` `AnswerEnvelope` | `augmentations?: readonly AugmentationReading[]` | 空时**不出现字段**（避免改变既有对象形状/digest 测试）；只有配置并成功注入时携带 |
| `cortex-memory` `PromptOptions` | `stableBlock?: string` | 缺省不改变 `buildPrompt` 字节 |
| `cortex-playground` | `/observability` 路由与导出 | 新页面；无脚本策略不变 |
| `@agentix-e/cortex-otel` | 新包 | 第 8 个发布单元；所有发布证据同步 |

### 6.3 P0–P3 任务表

| 优先级 | 任务 | 轮次 | 包/文件 | 验收（DoD） | 成本 |
| --- | --- | --- | --- | --- | --- |
| P0 | 观测契约、目录、维度清洗、handler 适配器、包导出 | R227 | core `observability/*`、`package.json`、`index` 导出 | 新模块 100/100/100/100；≥25 测（契约/清洗/冻结/fail-open/clock/noop）；export census/bundle/entry 更新；`pnpm check` exit 0 | ¥0 |
| P0 | `cortex-ai` 逐调用观测 + `onUsage` + 品牌防重复 | R228 | `interfaces/llm.ts`、`cortex-ai/src/observe.ts`、adapter、retry | 真 OpenAI-compatible 请求路径测试（注入 fetch）；usage 并发拆账不串；无内容泄漏；覆盖率达标 | ¥0 |
| P0 | memory 读路径埋点 + 校验失败统一出口 | R229 | memory `observe.ts`、`memory.ts`、`envelope.ts`、`types.ts` | 读/答 span、abstention/validation metric+log；无 telemetry 字节等同；sink 抛错/并发隔离测试 | ¥0 |
| P0 | memory 写/审批/巩固/披露埋点与校验面补齐 | R230 | memory 写路径、`ontology.ts` 调用点、`disclosure`、`learning` | 全部写入/门/擦除 span+metric；所有 surface/reason 均为封闭值；覆盖率达标 | ¥0 |
| P1 | `cortex-io` 统一观测（legacy 适配） | R231 | io `observe.ts`、`ingest.ts`、`contracts.ts` | 旧 `TelemetrySink` 测试不改仍过；新 observer 得 span/metric；11 种拒绝入 metric | ¥0 |
| P1 | `@agentix-e/cortex-otel` 可选包 | R232 | 新 package + 测试 + manifest + 证据 | 真 `@opentelemetry/api` + SDK 内存 exporter 测试 span/metric/log 映射/父子/维度/降级；包体/入口守卫；发布证据 8 包 | ¥0 |
| P1 | playground 观测页 + 缓冲 sink | R233 | playground `telemetry-buffer.ts`、`telemetry-view.ts`、portal/server | 无脚本页展示 span/metric/log、按维度过滤/聚合；转义/上限/空态测试；`manual:check` 更新 | ¥0 |
| P2 | `ContextAugmenter` 端口 + 宿主桥接契约 | R234 | memory `augment.ts`、`prompt.ts`、`memory.ts`、文档 | 空缺省字节不变；预算拒绝/超时/抛错隔离/digest 校验/不进入引用；envelope 元数据；审计测试 | ¥0 |
| P3 | 发布候选、全门禁、文档同步、手册示例 | R235 | 两仓文档/证据 | `pnpm check` EXIT=0；coverage gate；release candidate 重发匹配；两仓 CI 全绿、告警清零 | ¥0 |

### 6.4 测试与门禁策略（TDD）

1. **先写失败测试**：每轮先落测试（契约/行为/负例），再实现；新模块必须 100/100/100/100，旧模块不降。
2. **不用 mock 替代产品路径**：sink 用真实 `createCortexTelemetry` 与内存 handler；OTEL 用真 `@opentelemetry/api` + SDK 的 in-memory exporter；LLM 用真 `OpenAICompatibleLLM` + 注入 `fetch`（仓库已有模式）；playground 走真 HTTP 路由。
3. **字节不变性**：每轮加「无 telemetry/无 augmenter」对照测试，比较 `promptDigest`、envelope JSON、`last*` readings 与既有夹具；任何变化视为破坏性变更，必须解释并同步升级证据。
4. **门禁链**：`pnpm check`（含 build/lint/typecheck/test/guard:shacl/guard:ontology/guard:entry/guard:bundle/coverage:gate/census:check/manual:check/docs:crosscheck/format）、导出普查基线、发布候选证据、`pnpm test:browser`（如涉及可移植路径）。
5. **预算处理**：新增代码若触发 `entry-guard`/`bundle-guard` 阈值，先测干净构建（清 `dist`）的读数，再按既有「实测 × 系数」重新推导并把理由写进对应工具注释/文档；不允许静默放宽或改 guard 逻辑绕过。
6. **提交纪律**：每轮英文 commit message、署名 `Lambertyan <lambertyan@users.noreply.github.com>`、时区 +0800、不带末尾换行；PAT 只在 remote，不入库；两仓同步文档并各自推送，CI 全绿后清告警。

### 6.5 迁移与兼容清单

- 现有 `cortex-io` 的 `TelemetrySink` 调用方零改动；新增 `observer` 是并集，不是替换。
- 现有 `CortexMemoryOptions` 不传新字段时所有路径与输出不变（包括 `Object.keys(envelope)`；新增 `augmentations` 仅在非空时出现）。
- `observeUsage` 不变；`cortex-eval` 的 `usage-by-side` 不改；`cortex-ai` 新装饰器与全局 observer 可共存（装饰器用 `onUsage`，不安装全局 observer）。
- 新增 `@agentix-e/cortex-otel` 后，`README`、发布候选证据（7→8 packages）、publish metadata、导出普查、安装冒烟测试都要更新；由于**不发布**，只更新本地证据与文档，不触发 registry 操作。

### 6.6 守卫/证据影响预估

| 项 | 预估变化 | 处理 |
| --- | --- | --- |
| 导出数 | 新增 observability 约 25–35 个符号、ai 3 个函数、memory 1 个端口 + 若干类型、otel 1 个函数 + 类型 | R227–R234 每轮追加基线 rationale 并重建；R235 复核总数 |
| `entry-guard` | cortex-memory 闭包增加（新增 `observe.ts`/`augment.ts`）；cortex-ai 根入口增加 `observe.ts` | 清 `dist` 实测后按规则重推预算，注释写理由 |
| `bundle-guard` | core 根/`./ontology` 不变（新子路径）；`cortex-ai` 根若新增导出按实测更新 | 新子路径纳入 bundle-guard 计划；超 2% 重推基线 |
| 发布候选证据 | 7→8 packages；cortex-core/memory/ai/io/playground 的 dist 文件数与字节变化；`cortex-otel` 新条目 | R235 干净构建后重发并核对 digest |
| `manual:check` | 新子路径可编译示例（telemetry、augmenter、otel adapter） | 更新 README/手册示例并钉住计数（现有断言会钉示例总数） |
| `docs:crosscheck` | cortex 英文设计稿与 cortex-docs 中文文档互链 | R235 跑通 |

---

## 7. 最快最低成本 SOTA 推进计划

### 7.1 甘特图（并行化墙钟，单位：工作日）

```mermaid
gantt
    title Cortex 观测/回调/microglia 集成推进（R226 设计已冻结；按并行墙钟）
    dateFormat X
    axisFormat %s
    section 地基
    R226 设计冻结（已完成）        :done, r226, 0, 0.5
    R227 观测契约 + 目录 + 维度    :r227, 0.5, 1.5
    section Track A 记忆与 AI
    R228 cortex-ai 观测 + onUsage  :r228, 1.5, 2.5
    R229 memory 读路径 + 校验失败   :r229, 2.5, 4.0
    R230 memory 写/披露/学习        :r230, 4.0, 5.5
    R234 ContextAugmenter + 桥接契约:r234, 5.5, 7.0
    section Track B 摄取/门户
    R231 cortex-io 统一观测         :r231, 1.5, 2.5
    R233 playground 观测页          :r233, 4.0, 5.0
    section Track C OTEL
    R232 cortex-otel 可选包         :r232, 1.5, 3.0
    section 收尾与 SOTA
    R235 发布候选/门禁/文档同步     :r235, 7.0, 7.5
    P-S1 microglia 预注册确认(¥5.86):ps1, 0.5, 1.5
    P-S2 宿主级配对评估(可选,≤¥35)  :ps2, 7.5, 9.0
```

> 说明：单 Agent 单分支顺序执行时把 Track A/B/C 串起来，墙钟即 **10.5 天**；多 worktree 并行时，`tools/export-census-baseline.json`、`evidence/release-candidate-0.1.0.json`、锁文件与 `04-execution-tracking-report.md` 是串行化点，合并需一个 integrator，预计再加 **0.5–1.0 天**，合计 **7.5–8.0 天**。上图的 7.5 天是「R227 后并行、无合并冲突」的理想下界；计划对外按 8 天口径承诺。

### 7.2 每轮定义、依赖、工期、成本

| 轮次 | 目标（可验收） | 依赖 | 可并行 | 工期（人日） | 成本 |
| --- | --- | --- | --- | --- | --- |
| R226（本轮） | 本设计与英文外部稿、microglia 只读审计、计划冻结；无代码 | — | — | 0.5 | ¥0 |
| R227 | `cortex-core/observability` 契约 + 目录 + 维度清洗 + `createCortexTelemetry` + 子路径导出；测试 100%×4；守卫/普查更新 | R226 | 可与文档并行 | 1.0 | ¥0 |
| R228 | `CompleteOptions.onUsage` + `cortex-ai` `observeLLM/Embedding/Rerank` + per-call usage + retry 指标 | R227 | 与 R231、R232 并行 | 1.0 | ¥0 |
| R229 | `CortexMemory` 读/答路径 telemetry + 统一校验失败出口（metric+log）+ 无 telemetry 字节等同 | R228 | 与 R231、R232 并行 | 1.5 | ¥0 |
| R230 | 写/准入/巩固/披露埋点 + 全部校验面封闭 reason + `remember`/`disclosure` options | R229 | 与 R233 并行（若 R233 不依赖写路径） | 1.5 | ¥0 |
| R231 | `cortex-io` 统一观测 + legacy `TelemetrySink` 适配 + 11 拒绝原因指标 | R227 | 与 R228、R232 并行 | 1.0 | ¥0 |
| R232 | `@agentix-e/cortex-otel` 新包 + 真 OTEL API/SDK 内存 exporter 测试 + 8 包证据 | R227 | 与 R228–R231 并行 | 1.5 | ¥0 |
| R233 | playground 内存缓冲 sink + 无脚本 `/observability` 页（维度过滤/聚合） | R229（如需真 memory 读数） | 与 R230 并行 | 1.0 | ¥0 |
| R234 | `ContextAugmenter` 端口（预算/超时/隔离/digest/非引用）+ 宿主桥接契约文档 | R229/R230 | 与 R235 不可并行 | 1.5 | ¥0 |
| R235 | 全门禁、发布候选重发、手册示例、两仓文档同步与 CI/告警清零 | 全部 | — | 0.5 | ¥0 |
| **工程合计** | | | 并行下界 7.0 天；含合并 7.5–8.0 天 | **10.5（串行）** | **¥0** |
| P-S1（microglia 仓） | R485/R486 预注册 LongMemEval 对照 `r391 vs r395` 两臂重抽确认；按「双侧 exact McNemar p<0.05 且 Δ>0」判定 | 无（跨仓，只读引用） | 可立即并行 | ≤0.5 天 + CI | **¥5.3237 预期 / ¥5.8561 ceiling** |
| P-S2（可选，需再次批准） | cortex + microglia augmenter 宿主级 500×4 两臂配对评估（同 harness、同 judge、预注册） | R234 + 桥接宿主样例 | 不可与 R227–R235 并行（依赖 R234） | 1.5 天（含派发/复核） | 估算 **¥20–30 / ceiling ¥35** |

**关键路径**：R227 → R228 → R229 → R230 → R234 → R235（7.5 天理想并行 / 10.5 天串行）。R231/R232/R233 均在关键路径外，可吸收并行。

### 7.3 哪些可以并行、哪些必须串行

**可并行（文件互不重叠且仅共享基线文件）**：
1. **R228（cortex-ai） / R231（cortex-io） / R232（cortex-otel 新包）**：R227 之后三条线；各自包独立，只有导出普查/发布证据在合并时更新。
2. **R230（memory 写路径） / R233（playground 观测页）**：R229 之后；playground 只读消费契约与缓冲 sink。
3. **P-S1（microglia LongMemEval 确认）**：跨仓、无代码依赖，从今天起即可并行，结果不阻塞 R227–R233。
4. **文档英文稿/中文稿翻译与手册示例**：编码后即可起草，与测试并行，但提交需随代码轮次。

**必须串行（共享状态/证据/契约）**：
1. R227 必须先于所有埋点 —— 契约与目录唯一真源，避免各包发明名字。
2. R228 必须先于 R229 —— 读路径的 LLM 调用 span/usage 依赖 `observeLLM`。
3. R229 必须先于 R230 —— 校验失败发射器与公共 options 类型在 R229 冻结。
4. R234 必须在 R230 后 —— 需要稳定的 prompt 装配/校验发射器与 `AnswerEnvelope` 扩展点；且其文档依赖最终实测字节。
5. R235 必须在最后 —— 发布证据/导出普查需干净构建后的最终树。
6. **基线/证据合并**：`tools/export-census-baseline.json`、`evidence/release-candidate-0.1.0.json`、`pnpm-lock.yaml`、`04-execution-tracking-report.md` 是单写者文件；并行分支必须按轮次顺序 rebase 后由 integrator 重跑对应脚本，不能两边同时写。

### 7.4 成本明细与依据（CNY）

| 项 | 金额（CNY） | 依据/决策规则 |
| --- | --- | --- |
| R226–R235 工程 | **0** | 全部本地离线；无 LLM/embedding API 调用；测试用假时钟/注入 fetch |
| P-S1 LongMemEval 确认 | **5.3237 预期 / 5.8561 ceiling** | `microglia-docs/PROGRESS.md` R485：1,997 calls，ceiling 2,197，两臂重抽；`poc-longmemeval-preflight-r485.json`；决策规则预先固定 |
| P-S2 宿主级配对（可选） | **20–30 估算 / 35 ceiling** | 参考 cortex 归档 500×4 单臂约 ¥10.07–15.14（`DESIGN-LAYERED-MEMORY.md` 引用）与 microglia 500 题单臂 ¥2.46–2.86（notes harness）；取较宽口径并留 10% 裕度；**只有在 P-S1 或机制证据支持且用户批准后派发** |
| 本设计轮 | **0** | 只读研究 + 文档 |
| 累计（若全部发生） | **1090.109243 + 0 + 5.8561 + 35 = 1130.965343** | 当前累计仍为 **¥1090.109243**；未发布任何 npm 包 |

**成本纪律**：P-S1 属于 microglia 仓既定预注册流程，不改变 cortex 账本口径时单列；若在 cortex 账本合并统计，则上限 ¥1130.97。任何追加派发必须先写明假设、样本量、功效与 ceiling，并再次获得批准；不允许把「顺手跑一下」伪装成工程验证。

### 7.5 最快路径与停止条件

- **最短交付路径**：R227 → R228 → R229 → R230 → R234 → R235（7.5–8 天并行，10.5 天串行），交付「标准 OTEL 契约 + 可选适配包 + 管线回调 + microglia 通用注入端口」。
- **提前停止/裁剪条件**（不降低质量，只缩范围）：
  1. 若 R232 的 `@agentix-e/cortex-otel` 触发发布证据/守卫成本过高，可先交付契约 + 文档内参考适配器（R235 记录），OTEL 包顺延；但 P0 信号契约与埋点不可裁。
  2. 若 R233 playground 页面在 R235 前阻塞关键路径，可移到后续轮次（非核心）；契约与 memory/ai/io 埋点不可裁。
  3. 若 P-S1 未确认（p≥0.05 或 Δ≤0），则不做 P-S2，microglia 集成停在「通用端口 + 宿主桥接契约」，不宣称准确率增益；把预算留给 MR/S1 机制消融。
- **质量红线**：任何轮次不得 `skip_tests`、`continue-on-error`、`|| true`；不得用 mock 替代真实路径；不得降低覆盖率门；不得在无证据时改写 SOTA 数字。

---

## 8. 风险、决策记录与开放问题

### 8.1 方案取舍（ADR 摘要）

| ID | 议题 | 备选 | 选择 | 关键 trade-off |
| --- | --- | --- | --- | --- |
| A1 | OTEL 依赖位置 | core 硬依赖 / 仅 JSON / 结构契约+可选包 | 结构契约 + `@agentix-e/cortex-otel` | 多一个包与映射测试，换内核可移植与独立升级 |
| A2 | 契约入口 | 放 core 根 / 新子路径 | 新子路径 `./observability` | 子路径需独立导出/守卫登记，换根闭包与 `./isolation` 不变 |
| A3 | 回调形态 | before/after middleware / 命名 span 回调 | 命名 span 回调（`CortexTelemetry`） | 不能拦截改写，但可保证确定性与可重放 |
| A4 | 上下文传播 | `AsyncLocalStorage` / 显式 scope | 显式 `TelemetryScope` + span handle | 调用方需传 parent/attributes，但浏览器/边缘可用且并发安全 |
| A5 | 指标聚合 | cortex 内置聚合 / 宿主与 OTEL SDK | 宿主/SDK 聚合 | cortex 不重复定义拒绝语义；宿主需配 allowlist |
| A6 | LLM usage | 扩展全局 `observeUsage` 为多订阅 / `CompleteOptions.onUsage` | per-call `onUsage`（保留全局 observer） | 需要改 core `CompleteOptions`（可选字段），换并发正确性与不覆盖宿主 observer |
| A7 | 维度模型 | 单一扁平属性 / 三层 + allowlist | 三层 + reserved + metric allowlist | 配置略复杂，换多维过滤与基数安全 |
| A8 | microglia 集成 | 双向依赖 / 结构契约+宿主桥接 / 发布桥接包 | 结构契约 + 宿主桥接，暂不发布桥接包 | 宿主多写~50 行胶水，换两仓独立发版与零耦合 |
| A9 | 规则注入形态 | 写进 cortex 记忆记录 / 仅提示上下文 / 独立证据 | `ContextAugmenter` stable 块，不进证据/引用 | 规则不可被引用，但不会污染可信度与擦除语义 |
| A10 | 时间 | `Date.now()` 内联 / 注入 clock | telemetry 注入 clock | 测试确定性；调用方少配一个参数（默认 Date.now） |

### 8.2 风险登记

| 风险 | 可能性/影响 | 缓解 | 归属轮次 |
| --- | --- | --- | --- |
| 埋点改变提示/答案字节 | 中/高 | 无 telemetry/无 augmenter 对照测试；每轮比较 digest；任何差异阻断合并 | R228–R234 |
| 守卫预算失控 | 中/中 | 清 dist 干净构建实测；按既有系数重推并写明；新子路径隔离根闭包 | R227/R229/R232/R235 |
| 遥测成为延迟关键路径 | 低/中 | 同步回调契约；宿主异步导出；noop 快路径；基准/测试验证 | R227/R229 |
| 指标基数爆炸 | 中/中 | 标量限制、metricKeys allowlist、文档示例；request id 只进 span/log | R227/R230 |
| 隐私内容泄漏 | 低/高 | 契约层无内容字段；发射器只接受封闭 reason/计数；哨兵文本测试；log body 固定短句 | R229/R230/R234 |
| 并发维度串味 | 中/高 | 显式 `TelemetryScope`，禁止实例可变上下文；并发测试 | R229 |
| OTEL API 版本/日志 API 差异 | 中/中 | adapter 能力矩阵；logger 缺失降级到 span event/onLog；optional peer | R232 |
| 新增第 8 包导致证据/发布元数据漂移 | 高/中 | R232 专项更新 + R235 干净构建重发；所有核对清单逐项打勾 | R232/R235 |
| microglia 契约漂移/版本差 | 中/中 | microglia 已有 `cortex` workflow 对账；cortex 侧仅结构接口；文档记录快照 sha 与复核命令 | R234/R235 |
| `ContextAugmenter` 污染引用/证据 | 中/高 | 增强块独立于证据区；citation 只索引语料；envelope 只记元数据；测试断言 | R234 |
| 并行分支合并冲突/证据竞态 | 高/中 | 单写者基线文件；按轮次 rebase；integrator 统一重跑脚本/重发证据 | 全程 |
| P-S1 结果不支持增益 | 中/中 | 预先声明停止条件；不宣称增益；退回 MR/S1 机制消融 | P-S1 |

### 8.3 开放问题（需在对应轮次前定稿）

1. **`@agentix-e/cortex-otel` 是否长期独立发版**，还是未来并入 `@agentix-e/cortex-tools` 一类工具包？当前按独立包设计，R232 后若无第二个用户可在 R235 复核，不提前抽象。
2. **指标名稳定性承诺**：`cortex.*` 指标名视为公开契约（semver minor 只增不改），需要写进 `CONSUMER-CONTRACT`；R227 决定是否在 `package.json` 增加 `cortexObservability: 1` 类似标记（倾向不加，用文档 + 测试钉住）。
3. **`ContextAugmenter` 是否需要 `placement: 'context'`（证据后）**：首期只提供 `stable` 前缀；若微胶质规则在实测中对位置敏感（prefix cache vs attention），在 R234 后以数据决定是否加第二种 placement，不预埋。
4. **宿主维度是否支持资源检测/自动采集**（如自动读取 `OTEL_RESOURCE_ATTRIBUTES`）：倾向由 `cortex-otel` 在 adapter 侧提供可选 helper，不让 core 读取环境变量。
5. **是否在 `cortex-eval` 中提供配对实验的维度注入 helper**：P3，可在未来评测轮补充；本轮不改 `cortex-eval`，保持其「不依赖产品包」的既有方向。

---

## 9. 每轮验收清单（DoD）

**R227**：`@agentix-e/cortex-core/observability` 可导入；新模块 100/100/100/100；契约/清洗/冻结/fail-open/clock/noop 测试全过；`package.json` 子路径导出与 `entry-guard`/`bundle-guard`/导出普查更新；`pnpm check` EXIT=0。

**R228**：`observeLLM/Embedding/Rerank` 在真 adapter 路径上产生 span/metric；并发两次调用 usage/维度不串；`onUsage` 逐调用回调生效且不覆盖全局 observer；核心输出不变；覆盖率达标；`pnpm check` EXIT=0。

**R229**：`answerEnvelope`/`retrieve` 产生嵌套 span 与 `cortex.retrieval.*`/`cortex.abstentions`/`cortex.validation.failures`；校验失败 reason 全部来自封闭词表；无 telemetry 输出逐字段等同；sink 抛错/并发隔离/无内容测试通过；`pnpm check` EXIT=0。

**R230**：写/准入/巩固/披露路径埋点齐全；ontology/shapes/compilation/extraction/learning/certificate/reply/citation/scope 十个 surface 均有具名 reason 与测试；`pnpm check` EXIT=0。

**R231**：旧 `TelemetrySink` 测试零改动通过；新 `observer` 输出 span/metric/log；11 种 io 拒绝原因入指标；`pnpm check` EXIT=0。

**R232**：`@agentix-e/cortex-otel` 包构建/导出/入口守卫通过；真 `@opentelemetry/api` + SDK 内存 exporter 测试父子关系/属性/指标类型/日志/降级；发布候选证据含 8 包；`pnpm check` EXIT=0。

**R233**：`/observability` 无脚本页可用 query 按维度过滤/聚合 span/metric/log；转义/上限/空态/拒绝测试；导航与文档更新；`manual:check` 更新；`pnpm check` EXIT=0。

**R234**：`ContextAugmenter` 在缺省时字节不变；预算拒绝/超时/异常/坏 digest 各自具名且不打断回答；增强块不进入 citation/evidence；envelope 记元数据；桥接契约文档（中英）与宿主示例；`pnpm check` EXIT=0。

**R235**：干净构建后重发发布候选证据并匹配；导出普查/覆盖率/手动示例/文档交叉核验/格式全过；两仓提交推送、CI 全绿、issues/PR/告警清零；记录本轮成本与下一轮候选。

---

## 10. 证据与参考索引

| 来源 | 路径/位置 | 用途 |
| --- | --- | --- |
| cortex 宿主契约 | `cortex/docs/HOST-INTEGRATION-CONTRACT.md` §3（§3.1） | 现有「只产出读数、不提供聚合器」的基线；本设计保持默认不变 |
| cortex 中文宿主契约 | `cortex-docs/docs/CONSUMER-CONTRACT-host-integration.md` §3 | 同上中文对应 |
| cortex 用量/重试 | `cortex/packages/cortex-ai/src/usage.ts`（`observeUsage`）、`retry.ts`（`retryStats`） | 现状审计；per-call usage 设计依据 |
| cortex io 遥测 | `cortex/packages/cortex-io/src/ingestion/spi/contracts.ts`、`ingest.ts` | legacy `TelemetrySink` 与 ingest 节点 |
| cortex 反馈/信用/校准 | `cortex-core/src/feedback/ingest.ts`、`credit/eligibility.ts`、`value/calibration.ts` | 纠正 microglia 陈旧 gap 表 |
| cortex 分层提示 | `cortex-memory/src/layer-prompt.ts`、`prompt.ts`（`PromptOptions`） | stable 前缀/预算复用依据 |
| microglia 白皮书 | `microglia-docs/PRODUCT-WHITEPAPER.md` §1–§3、§5–§7 | 定位、子包结构、Cortex 协同清单 |
| microglia 技术设计 | `microglia-docs/TECH-DESIGN.md` §5.6/§5.9/§8 | 宿主钩子面、通用集成、Cortex 投影契约（§8.3 gap 表已陈旧） |
| microglia 进度 | `microglia-docs/PROGRESS.md` R485/R486；`microglia/eval/results/poc-longmemeval-preflight-r485.json` | 家族校正 p=0.107、预注册确认成本 ¥5.3237 / ceiling ¥5.8561 |
| microglia 现有接缝 | `microglia/packages/microglia/src/memory/cortex-contract.ts`、`cortex-journal.ts`、`scripts/cortex-conformance.mjs`、`.github/workflows/cortex.yml` | 零耦合结构契约与 CI 对账先例 |
| microglia cortex 增益 | `microglia/eval/results/history/cortex-gain-r428.json` | notes harness 77.20→80.20、+3.0pp、p=0.0059（非 cortex `S1` 口径） |
| cortex 当前基线 | R225 记录：全仓 12,821 tests / 700 文件；`pnpm check` EXIT=0；release candidate publishable YES；累计 ¥1090.109243 | 计划起点与成本累计 |
| SOTA 现状 | 本仓 `07-sota-v4-review-and-plan.md`、`cortex/SOTA-BASELINE.md`、`ANALYSIS-*` | `S1` 94.55%、`MR` 89.05%、`C1` 5,947、DISO `R+` 0.9656 |

---

## 11. 实施进展（R227–R234，第 227 轮）

本轮按 §6 的并行组落地了契约与大部分埋点，全部 **¥0**、**未发布任何 npm 包**：

| 轮次 | 状态 | 落地内容 |
| --- | --- | --- |
| R227 | 完成 | `packages/cortex-core/src/observability/`：`contract.ts`、`catalog.ts`（21 span / 15 metric / 10 校验面 / 保留前缀 / 上限）、`dimensions.ts`、`telemetry.ts`、`index.ts`；`package.json` 新 `./observability` 子路径；`bundle-guard` 纳入并写入基线（2,973 B gzip）；41 测、四维 100/100/100/100 |
| R228 | 完成 | `CompleteOptions.onUsage` + `CompletionUsage`；`cortex-ai/src/observe.ts`（`observeLLM`/`observeEmbedding`/`observeRerank`，WeakSet 防重复、outcome 封闭、quota 日志、无内容、fail-open）；`OpenAICompatibleLLM` 在 `recordUsage` 同点调用 `onUsage`（`priced:false` 标注无 usage 块）；15 测、`observe.ts` 100/100/100/100；`entry-surface` 闭包 13→14 并同步 `CONSUMERS.md` |
| R229 | 完成（读路径） | `cortex-memory/src/observe.ts`（`createMemoryObserver`/`MEMORY_SIGNALS`）；`retrieve` 发 `cortex.memory.retrieve` span + funnel + scope 校验失败；`answerEnvelope` 外层 `cortex.memory.answer` span 与 envelope 级 abstention/validation/citation 信号（scope 拒绝只由 `retrieve` 计一次，不重复）；`observe.ts` 与 `memory.ts` 四维 100/100/100/100 |
| R230 | 部分 | 读路径统一校验出口（scope/reply/citation）与 `types.ts`/`envelope.ts` 类型扩展已落；**写/审批/巩固/披露 (remember/consolidate/disclosure) 的 span 埋点尚未接线**，留待下一轮 |
| R231 | 完成 | `IngestionPorts.observer?: CortexTelemetry`（legacy `telemetry` 保留并集）；`ingestion/observe.ts` 按封闭 reason 聚合 `cortex.ingestion.refusals`；`ingest.ts` 根/子 span（probe/decode/anchor/profile）与 `cortex.ingestion.chunks`；8 新测、`ingest.ts`/`observe.ts` 100/100/100/100 |
| R232 | 完成 | 新包 `@agentix-e/cortex-otel`（第 8 个发布单元，`optional peer @opentelemetry/api`），`createOtelTelemetry` 映射 tracer/meter/logger、缓存 instrument、显式父上下文、维度清洗+`metricKeys` 投影、`onLog` 分支、全调用 fail-open；12 测使用真 OTel SDK + 内存 exporter；`index.ts` 100/100/100/100；README、发布元数据 8×13、install-smoke 与 release-candidate 包清单同步 |
| R233 | 未开始 | playground `/observability` 页与有界内存 sink 尚未实现（按 §7 停止规则可延后，不阻塞关键路径） |
| R234 | 完成（代码/测试） | `cortex-memory/src/augment.ts`：`ContextAugmenter`/`AugmentRequest`/`Augmentation`/`augmentContext`；按提示剩余空间计算预算、超预算拒绝不截断、digest 重算、超时 `setTimeout`+`AbortController`、抛错/畸形隔离、按 `\n\n` 拼接、`outcome` 封闭；`CortexMemory` 在 `#consult` 前一次性缓存并前置 stable 块、`lastPromptText`/`promptDigest` 覆盖、仅非空时写 `AnswerEnvelope.augmentations`；`augment.ts` 100/100/100/100 |

**与设计的偏差（如实登记）**：

1. **预算来源**：设计写「由提示剩余空间决定」；实现以 `#promptCharsFor(route) ?? DEFAULT_MAX_PROMPT_CHARS`（与各 prompt builder 同一默认 48,000）减去已装配提示（含引用指令）长度作为 `budgetChars`，并以 `Math.max(0, …)` 截到非负。没有新增硬编码常数，但默认与 prompt builder 共享同一常量。
2. **stable 块注入点**：设计要求 `PromptOptions.stableBlock` 贯穿各 builder；实现选择在 `#consult` 单入口前置并同步更新 `#lastPromptText`，从而 `promptDigest` 覆盖增强文本；未配置 augmenter 时 `#withAugmentation` 是字节恒等，未改任何 builder。
3. **单实例按题状态**：`#augmentation`/`#questionScope`/`#questionTelemetry` 与类既有的 `#lastPromptText` 等一样是实例级按题状态；并发共享同一实例的请求会互相覆盖（这个问题在既有字段上已存在），未引入 `AsyncLocalStorage`。
4. **R229 包级完成度**：`retrieve`/`answerEnvelope` 信号完整；写路径、consolidation/learning/disclosure 的 span 与 `cortex.memory.writes` 未接，设计 §3.3 目录中这些名字仍未被发射，属 R230 未完成部分。
5. **R232 测试环境**：`@opentelemetry/api@1.10.0` 高于 SDK 期望的 `<1.10.0`，安装期有 peer 警告但 exporter 测试全过；未引入任何 exporter 依赖到发布包。

**门禁读数（本轮）**：全仓 **12,924 tests / 708 files**（core 2,962/124、ai 529/30、io 4,652/198、memory 2,601/186、eval 1,117/77、playground 856/77、storage 195/15、otel 12/1）；`coverage:gate` **527 文件 × 4 维、31 exempt、0 ratcheted**；导出普查 **3,865 / 2,299 有调用方 / 1,566 孤儿 / 35 组**（新增 `observability-and-hooks-api` 组 rationale）；`entry-guard` 全部通过（memory 68 文件 1,615,506 B、ai 14 文件 190,442 B、io 119 文件 1,294,231 B）；`bundle-guard` core `./observability` 2,973 B、`./ontology` 基线更新为 102,375 B；`manual:check` **12 页 / 114 例 / 95/95 选项有示例**；`publish-metadata` **8 包 × 13 规则 104 读 0 红**；`install-smoke` **8 包 / 1,698 文件 / 6,752 KiB**；`release-candidate --check` **matches（8 包、31 门、publishable）**；`pnpm lint`、`pnpm typecheck`、`pnpm format` 通过。

**剩余步骤**：R230 写路径埋点（0.5–1 天）→ R233 playground `/observability`（1 天，可并行）→ R235 干净构建重发证据与两仓 CI/告警（0.5 天）；P-S1 microglia 预注册确认（¥5.3237 / ceiling ¥5.8561，需在 microglia 仓执行）。工程成本仍 **¥0**，累计 **¥1090.109243**。

---

## 12. 实施进展（R230 写路径与 R233 playground，第 228 轮）

| 轮次 | 状态 | 落地内容 |
| --- | --- | --- |
| R230 | 写路径完成 | `remember` 发 `cortex.memory.remember` span（`cortex.write.turns/appended/duplicates`、`cortex.outcome`、`error.type`）并记 `cortex.memory.writes` counter（`cortex.write.kind = appended|duplicate`，单位 `{item}`）；`DisclosureSession` 增可选 `telemetry`，`say`/`accept`/`release`/`forget` 在 `cortex.memory.disclosure` span 下运行（`cortex.disclosure.operation`、`cortex.outcome`、`error.type`，不含正文/id/token）；`assembleMemory` 转发 `telemetry` 与 `contextAugmenters` 并覆盖 full profile 边界；`errorTypeOf` 统一非 Error 抛值的封闭 `unknown` 归名。`memory.ts`/`observe.ts`/`disclosure/session.ts` 100/100/100/100。 |
| R233 | 完成 | 新 `cortex-playground/src/observability.ts`：`createObservabilityBuffer` 有界（默认 256/信号，正整数校验）环形缓冲、`snapshot()`/`clear()`、丢弃计数；`filterSnapshot`（signal/name/key/value/status，含 scope 宿主维度）与 `aggregateMetrics`（按名或按维度分组 count/sum/min/max，localeCompare 排序）。`observability-view.ts`：无脚本 `/observability` 页（摘要、GET 过滤表单、聚合表、指标/span/日志表、全量转义、CSP 同 studio）与 `/api/observability` JSON；`/studio` 导航加入口；无注入 buffer 时路由回退为空缓冲。16 测，两新文件 100/100/100/100。 |

**仍未接线（如实登记）**：目录中的 `cortex.memory.admit`、`cortex.memory.write.gate`、
`cortex.memory.consolidate`、`cortex.memory.prompt.build` 四个名字仍未被发射（admit 是
`sessionize.ts` 的纯内核步骤，写入路径的 gate 判定在 `#admit` 内部，consolidation/induction 是
独立的夜间引擎，尚未逐 span 埋点）；`cortex.memory.retrieve.filter`/`rerank` 子 span 同样未发。

**同时修复**：`@opentelemetry/sdk-*` dev 依赖升至 2.12.2（sdk-logs 0.223.3），锁定
`@opentelemetry/core@2.12.2`，解除 Dependabot 中危告警（patched 2.8.0）；OTel 2.x 将 OK 状态的
message 丢弃，适配器改为 `OK` 不带 message（符合规范），ERROR 仍带 reason；测试适配
`parentSpanContext` 与 `SimpleLogRecordProcessor({ exporter })`。`guard:assemble` 因新增
`telemetry`/`contextAugmenters` 两字段失败，已转发并加组合层断言；`ledger:check` 重生成；
`entry-guard` playground 根闭包预算 641→715 KiB（实测 678,166 B，61 文件）；导出普查新增
`observability-and-hooks-api` 组的 playground 来源说明。

**门禁读数（第 228 轮）**：cortex-memory 67 文件 / playground 71 文件 / otel 1 文件覆盖率全绿；
`coverage:gate` **529 文件 × 4 维 / 31 exempt / 0 ratcheted**；导出普查 **3,865 导出 / 1,567 孤儿 /
35 组**（`no new orphans beyond the recorded baseline`）；`entry-guard` 全部通过（playground 根
61 文件 678,166 B / node 70 文件 798,488 B）；`assemble-coverage` 46 字段 40 转发 6 解释 0 open；`manual:check` 12 页 / 114 例 / 97/97 选项（新增 AssembleOptions 两行并修复表内空行）。
累计成本不变 **¥1090.109243**，无 npm 发布。

---

## 13. 实施进展（R230 残余 span 清零，第 229 轮）

本轮补齐 R230 登记的全部 6 个残余 memory 信号（设计 §3.3 目录中仅剩 `cortex.shacl.validate` 尚未发射，登记至后续轮次），工程 **¥0**，并同步启动跨仓付费步骤 P-S1（microglia R486 预注册确认）。

| 信号 | 状态 | 落地方式与属性 |
| --- | --- | --- |
| `cortex.memory.retrieve.filter` | 已接线 | `#retrieveScoped` 内以 `applyScope` 为边界，父 span 为 `cortex.memory.retrieve`；属性 `cortex.candidates.in/out`、`cortex.visibility.scope`(`provided/absent`)、`cortex.visibility.policy`(`none/port`)、`cortex.outcome`(`ok`/scope 拒绝词/`error`)、`error.type`；范围拒绝为 error+refusal，`ScopeError` 抛错分支 `filter-failed` 并重抛 |
| `cortex.memory.retrieve.rerank` | 已接线 | 覆盖词法重排（评分+排序+`k` 截断）；属性 `cortex.rerank.enabled=true`、`cortex.rerank.kind=lexical`、`cortex.candidates.in/out`；仅当过滤成功时发射 |
| `cortex.memory.prompt.build` | 已接线 | 位于 `#consult` 单入口（覆盖 citation 指令与 stable 增强块）；属性 `cortex.route`、`cortex.prompt.chars`（最终发给 reader 的字节长度）、`cortex.evidence.count`（已交付证据条数）、`cortex.stable.chars`（stable 块字符数，无增强为 0）、`cortex.augment.providers`（贡献增强的 provider 数）；span 在调用 reader 前结束，不包含模型耗时 |
| `cortex.memory.admit` | 已接线 | `#admitObserved` 覆盖平铺路线、分组路线与 `answerSessions` 三处准入；属性 `cortex.turns`、`cortex.admitted`、`cortex.rejected`、`cortex.reason`（`ok`/`empty`/`write-gate`），失败带 `cortex.outcome=error` 与 `error.type=admit-failed` |
| `cortex.memory.write.gate` | 已接线 | `AdmissionOptions.onDecision` 逐候选回调（内核保持纯函数，回调可选）；仅当 observer 非 no-op 时发射，父 span 为对应 `cortex.memory.admit`；属性 `cortex.decision`(`admitted/rejected`)、`cortex.value`、`cortex.threshold` |
| `cortex.memory.consolidate` | 已接线 | `NightlyInductionOptions.telemetry`（可选，缺省 no-op 零分配）；包住 `run()`，属性 `cortex.items.in`、`cortex.items.out`（剔除 retired 后的活跃事实）、`cortex.removed`（superseded 跳过数）、`cortex.merged`（聚入共享 schema 的合并数 = 成员数 − 簇数）、`cortex.outcome`、`error.type` |

**观察器扩展**：`MemoryObserver.span` 增加可选第 4 参 `parent?: TraceContext`（显式父上下文，仍不使用 AsyncLocalStorage）；`MemoryObserver.enabled` 暴露是否挂载真实 telemetry，使逐决策 span 在无宿主 telemetry 的默认路径上零分配；`MEMORY_SIGNALS` 新增 6 个信号名常量。

**与设计/上轮的差异（如实登记）**：

1. `retrieve.filter` / `retrieve.rerank` 作为公开 `retrieve()` 检索路径的 `retrieve` 子 span；回答路径中 `#relevanceFor` 的索引排序（嵌入/交叉编码器）不在 `retrieve` 调用栈内，未新造父 span，保持设计"子阶段"的边界。
2. `prompt.build` 记的是最终 reader 提示（含 citation 指令与 stable 块），因此每个 reader 咨询各一条（重试/第二视角/审计各一条），对应设计"提示装配（含 stable block / augmenter）"。
3. `write.gate` 为逐候选 span（设计列了单数 `decision/value/threshold`）；`admit` 为每次准入一条汇总 span，平铺与分组路径均已覆盖。
4. `cortex-core` 的 `consolidate()`（FSRS 巩固）仍无生产调用方（已知缺口，非本轮范围）；本轮 `cortex.memory.consolidate` 落在生产装配的夜间归纳引擎 `NightlyInduction.run()`。
5. `NightlyInductionOptions.telemetry` 为新增可选字段；`assembleMemory` 不构造 `NightlyInduction`，宿主自行传入（与 `induction` 选项一致）。

**测试与门禁**：新增 `stage-telemetry.test.ts` 13 测与 `observe.test.ts` 1 测（共 14 测）；cortex-memory **187 文件 / 2,620 tests** 全绿，包覆盖率统计 99.79 / 99.60 / 99.90 / 99.88，`coverage:gate --package cortex-memory` ok（67 文件、31 exempt、0 ratcheted），`memory.ts`/`observe.ts`/`admission.ts`/`induction/engine.ts` 均为 100/100/100/100。`manual:check` 12 页 / 114 例 / 97/97；`ledger:check`、`guard:entry`、`guard:assemble`、`census:check` 通过。手册 §6.1.4/§6.1.5 补 `NightlyInductionOptions.telemetry` 与内存信号清单说明。

**P-S1 跨仓预注册确认（已由并发行完成）**：microglia `99e3c6b`（2026-12-31 08:36 CST）提交 R486 结果——两臂新抽 500 题，baseline `cortex-notes-window-stem-time` 394/500（78.8%）vs treatment `cortex-notes-window-stem-time-polarity` 393/500（78.6%），Δ −0.2pp，12 gains / 13 losses，exact McNemar p = 1，95% CI [−2.00, +1.65]pp；drift +1.6 / −1.6pp 在 ±2.5 内，1997 calls，¥4.6815 ≤ ¥6.4 ceiling，replay ok → 按预注册规则 **retire**（极性读取的 +3.0pp 不复现，不再购买第三次运行）。因此 R428 的 microglia 增益声明退役，不执行 P-S2；microglia 集成停在「通用端口 + 宿主桥接契约」，不宣称准确率增益。本轮会话因本地未先同步 microglia 新提交而重复派发了两条 `memory-lanes`（01:10–01:30 UTC，已取消）；R486 官方结果与 ¥4.6815 计入已确认成本，重复派发的不可观测部分支出上限 ¥7.4（两支 LLM 各 ¥3.2 + embedding 各 ¥0.5），待对账。

---

## 14. 实施进展（`cortex.shacl.validate` 接线与 core `consolidate` 产品接缝，第 230 轮／§236.430）

本轮工程 **¥0**，补齐设计 §3.3 目录里最后一个未发射 span，并把两份审计登记的「`consolidate()` 零生产调用」缺口落到产品侧接缝。

| 项 | 状态 | 落地方式与属性 |
| --- | --- | --- |
| `cortex.shacl.validate` | 已接线 | `cortex-memory/src/ontology.ts` 的 `observeValidation` 包住 `createOntologyGate(...).validate()` 与 `createShapesGate(...).validate()`，每次验证一条 span：`cortex.shapes`（读取的 shape 数）、`cortex.data`（被检 quad 数）、`cortex.violations`（report 结果条数）、`cortex.conforms`。一致/不一致都记 `ok`（验证本身成功）；不一致额外记 `cortex.validation.failures` counter（`surface=shacl`、`reason=non-conformant`）与 warn log；内核抛错走 `cortex.outcome=error`、`error.type`、`status=error(shacl-validate-failed)` + `reason=validate-failed` 后重抛 |
| `MemoryValidationSurface` | 扩面 | 增 `'shacl'`（`cortex.validation.failures` 目录早已列出该 surface，此前 `observe.ts` 的闭集未包含它） |
| `consolidateMemoryStore` | 新增产品接缝 | `cortex-memory/src/consolidation.ts`，导出类型 `MemoryConsolidationOptions`（`now`/`forgettingThreshold?`/`decay?`/`telemetry?`）。一次调用 = core `consolidate()` 的 FSRS 更新 + 共激活强化 + 阈值遗忘 + 边衰减，属性 `cortex.items.in/out`（调用前后 store 大小，取调用方仍持有的 Map，避免与结果不一致）、`cortex.accesses`、`cortex.strengthened`、`cortex.forgotten`、`cortex.edges.decayed`、`cortex.outcome`；缺省 telemetry 零 span 分配 |

**设计对齐与如实登记**：

1. 目录（设计 §3.3）列出的全部 span 名称至此**已全部有发射点**：memory 侧 `retrieve`/`filter`/`rerank`/`answer`/`prompt.build`/`remember`/`write.gate`/`admit`/`consolidate`/`disclosure`、`context.augment`、`shacl.validate`，ai 侧与 io 侧既有。
2. `cortex.shacl.validate` 的目录 package 标注为 `cortex-memory`；落地在该包的产品面 `ontology.ts`（`cortex-core/ontology` 保持纯函数、不感知 span，符合 §4.3「不埋点位置」）。`shapes` 取实际读到的 shape 数，`data` 取传入 quad 数（代理/恶意输入导致内核抛错时仍可记）。
3. `consolidateMemoryStore` **不在答案路径上**：`CortexMemory` 存的是 turns/sessions 而非 `Map<string, MemoryValue>`，强行接入等于发明第二个 store；因此按 `AUDIT-CONSOLIDATION-CLOCK.md` §8 的命名做成宿主可调用的接缝，仓内无调度器、增益未消融（不宣称护城河）。`cortex-core` 中 `consolidate`/`ConsolidationStats`/`AccessRecord` 由孤儿转为有调用方（`withCaller`）。
4. 语义触达审计同步：`docs/AUDIT-SEMANTIC-REACH.md` §3 第 13 行由 `I` 改 `P`（P 13→14/19），`semantic-reach.test.ts` 允许清单加入 `consolidate`/`MemoryGraph`（`consolidation.ts`）并要求 `consolidate(` 有调用点。
5. 导出普查：新增分组 `memory-consolidation-api`（2 项），`ontology-public-surface` 增 `OntologyGateOptions`/`ShapesGateOptions` 两个选项类型；基线重建后 3,886 导出 / 1,567 孤儿（不增不减），`census:check` 无新增孤儿。

**测试与门禁**：新增 `shacl-telemetry.test.ts`（5 测）与 `consolidation.test.ts`（4 测）；`cortex-memory` **189 文件 / 2,629 tests** 全绿，覆盖率闸门 68 文件 × 4 维 / 31 exempt / 0 ratcheted（新增 `consolidation.ts` 计入门禁）；`manual:check` 12 页 / 114 例 / 97/97、`docs:crosscheck` 84/85、`guard:assemble` 46 字段 40 转发 6 解释 0 open、`guard:entry`/`guard:ci`/`census:check`/`ledger:check` 通过。手册 §6.1.4 增 `consolidateMemoryStore` 说明。
