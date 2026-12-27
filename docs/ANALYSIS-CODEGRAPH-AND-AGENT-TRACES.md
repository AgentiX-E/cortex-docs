# 为什么 Cortex 要导入 CodeGraph 与 Agent 行为轨迹：含义、必要性、契约与边界

> 本文回答用户第 3 条问题「为什么需要支持导入 CodeGraph 和行为轨迹，以及它们代表的含义」，作为 `PLAN-INGESTION-PLAYGROUND.md` 第 49 节的展开分析，并同步为 `cortex` 仓库的英文设计文档 `docs/DESIGN-CODEGRAPH-AND-AGENT-TRACES.md`。文中实现状态以 R192 结束时的代码为准：两者已于 R192 作为第 28、29 个内置格式 `codegraph` 与 `agent-trace` 落地，模板 24 项输入格式已实现 12 项、仍缺 12 项。

## 1. 一句话回答

- **CodeGraph 导入的是「代码世界的静态结构记忆」**：把代码实体（文件、模块、类、函数、变量……）与实体关系（包含、导入、调用、继承、实现、引用……）从源码解析成**带源位置的图**。它让 Cortex 能回答「改了这个函数会影响谁」「谁调用了它」「从 A 怎么到达 B」这类需要多跳、精确闭包的关系问题，而不是只能靠文本相似度碰运气。
- **Agent 行为轨迹导入的是「智能体自己的动态经验记忆」**：一次运行从用户请求、规划、模型调用、工具调用、检索到最终结果的**带时间、因果、状态与费用的 span 树**，是「目标—动作—观察—结果—代价」的结构化情节。它让 Cortex 能回答「上次遇到类似问题是怎么做的」「哪一步失败了、为什么」「哪条工具用法有效」这类情节（episodic）与程序（procedural）记忆问题，并支撑复盘、评测归因与技能沉淀。
- 两者都不是普通的「文件语法格式」，而是**派生知识（derived knowledge）**：它们的价值不在字符文本，而在实体/关系/时序结构。所以导入它们不是「再多一个文本解码器」，而是把外部分析器/运行时可观测性的**结构事实**接入记忆层，并保留可核验的源位置与证据链。

## 2. 先厘清前提：Cortex 现有 29 个输入格式是什么

截至 R192，`cortex-io` 的 29 个内置输入格式绝大多数是**载体语法**——描述「信息如何写成字符」：

- 通用文档与数据：CSV/TSV/JSON/YAML/TOML/XML/INI/ENV/Markdown/HTML/日志/SQL DDL 等；
- 图与本体：`turtle`/`ntriples`/`nquads`/`trig`/`rdfxml`/`jsonld`/`rdfa`/`obo`/`owl-functional`/`owl-xml` + SPARQL 结果四格式（`srx`/`srj`/`sparql-csv`/`sparql-tsv`）；
- 派生输入：R192 新增 `codegraph`（中立代码图信封 v1）与 `agent-trace`（OTel GenAI OTLP JSON / 中立信封 v1 / 扁平 JSONL）。

这些格式解码后产出统一契约的 chunk（`block`/`row`/`symbol` 等），带 `span`、标签，满足 `text === span` 不变式与闭词表具名拒绝。它们回答的是「**文档里写了什么**」。

模板 24 项输入格式的最后两项——**CodeGraph** 与 **行为轨迹（计划轨迹/Agent 轨迹）**——不在 W3C 标准体系内，它们是**工具产物的交换形态**：一个是静态分析器输出的代码图，一个是运行时/评测框架输出的执行记录。它们回答的是「**代码怎么连**」与「**过程怎么走**」。R192 已按第 7 节契约将两者落地为 `codegraph`/`agent-trace` 解码器，验收采用第三方真实工具夹具 + 结构同构读回。

## 3. CodeGraph：它是什么、怎么产生、为什么值得作为知识源导入

### 3.1 含义（数据模型）

CodeGraph（代码知识图谱）的通用数据模型是一张**带位置的有向属性图**：

- **节点**是对代码实体的指称：文件、目录/模块、包、类/接口/枚举、函数/方法、变量/字段、类型别名，有的还含路由端点、测试用例等；每个节点至少带
  - 稳定身份：限定名（qualified name）+ 种类（kind）+ 所属仓库；
  - 位置：文件路径 + 起止行/列（或字符范围）；
  - 语言与（可选）签名、文档字符串；
  - 所在快照：仓库 + 修订（commit/内容哈希）。
- **边**是对代码关系的断言：`contains`/`defines`、`imports`、`calls`、`extends`/`implements`、`references`、`instantiates`、`returns`、`route-handles` 等；每条边通常带
  - 源节点与目标节点；
  - **调用点/引用点的源位置**（call site span）；
  - 解析方式与置信度：精确（类型系统/LSP 解析）还是启发式（名字匹配、跨语言桥接），这一点对可信度至关重要。

### 3.2 它怎么产生

主流 CodeGraph 工具的做法高度一致，区别在语言、存储与暴露方式：

1. **提取**：用 tree-sitter 等把源码解析为 AST，按语言查询提取节点（符号）与边（调用、导入、继承、实现、路由）；
2. **解析**：把引用绑定到定义（import 绑定、方法解析、框架路由模式、跨语言桥接）；
3. **存储**：本地 SQLite + FTS5（如 `Cleboost/codegraph-rs`、`colbymchenry/codegraph`）或图/文档数据库（如 `Jakedismo/codegraph-rust` 用 SurrealDB），也有持久化到 RocksDB 的 Rust 实现（`codegraph-ai/CodeGraph`，38 种语言、42 个 MCP 工具）；
4. **服务**：以 MCP 工具暴露给编码 Agent——`codegraph_search`、`codegraph_callers`、`codegraph_callees`、`codegraph_impact`、`codegraph_trace`/`explore`、`codegraph_affected`、`codegraph_status` 等，并靠文件监听自动增量同步。

它们的核心卖点不是「更快的 grep」，而是让 Agent **少做工具往返**：厂商公开口径常见「约 16% 成本、约 58% 工具调用、约 47% token 的节省」，本质都是**上下文获取成本**的下降。同类形态还有 SCIP、Language Server 索引、ctags、Sourcegraph 等——不是某一个产品的私有格式，而是一类**可查询代码结构图**。

### 3.3 为什么 Cortex 需要导入它（必要性）

1. **多跳关系问题不是向量检索能近似解决的**。「修改 `X` 会影响谁」是反向可达集，「从 A 到 B 的调用路径」是图上路径，「哪些测试受本次变更影响」是可达性过滤。把这些压成文本块再做 embedding/BM25，只能碰巧命中相似词，无法保证闭包正确。Cortex 的检索层有图/关系能力（实体、事实、本体内核），但没有「代码实体与关系」这类**最可机器验证的事实来源**。
2. **每条断言可核验、可回溯**。节点与边都带 `file:line`；回答可以引用到具体位置，人可以点开核对，`cortex-io` 的 `SourceRef`/span 契约让这种引用自然成立。这是「记忆」区别于「猜测」的关键。
3. **可增量、可失效**。稳定的限定名 + 种类 + 仓库让同一符号跨快照对齐；用「仓库+修订」当版本标签，新快照导入时按 Cortex 已有的 supersede/时序机制让旧边失效，而不是悄悄混用两份代码的事实——这正是记忆新鲜度（staleness）问题的代码版。
4. **与本体/事实层天然对接**。`cortex-core` 已有实体—关系—事实的模型（ontology kernel、`Fact` 的 valid time / system time）；代码符号与调用/继承关系是最无歧义的本体实例，可作为「实体记忆」的锚点，把文档里提到的符号、评审里发现的缺陷、Bug 报告里的函数名连接到同一个实体上。
5. **与评审/规则引擎闭环**。同生态的静态分析（CFG、污点、规则引擎、评审桥）产出的定位与证据本质也是图；导入第三方 CodeGraph 可避免重复解析，也可做交叉验证（两套解析器对同一调用边的分歧本身就是信号）。
6. **对编码 Agent 的上下文成本有直接收益**。把图持久化进记忆层后，「搜索—读文件—再搜索」的往返可被「查已导入的图」替代；且 CodeGraph 工具本身不保留「上次查过什么、哪条关系导致过哪次修改」，这部分**经验**必须由记忆层承接。

### 3.4 导入它意味着什么契约（中立信封，不绑定单一厂商）

导入首先不是「支持某产品的数据库」，而是定义一个**厂商中立的代码图信封（envelope）**，再由少量适配器把主流导出接到信封上：

- **信封字段**：`schemaVersion`、`generatedBy`（工具名+版本）、`language`、`repo`、`revision`、`generatedAt`、`nodes[]`、`edges[]`。
- **节点 → chunk**：每个节点产出一个 `symbol` 类 chunk，span 锚定到声明（源文件可用时）或文件级（只有图、没有源文件时）；标签：`qualifiedName`、`kind`、`language`、`file`、`startLine`/`endLine`（或行列）、可选 `signature`/`doc`，以及稳定 `symbolId`（供去重与跨快照对齐）。
- **边 → chunk**：每条边产出一个关系 chunk（或带 `edgeKind` 的 `symbol` chunk）；标签：`source`、`target`、`kind`、`resolution`（`exact`/`heuristic`）、可选 `confidence`、`callSite` 位置。
- **派生语义不在导入时物化**：`callers`/`impact`/`trace` 是图的遍历结果，按需计算并限制深度/节点数，避免传递闭包爆炸；如需缓存应可失效。
- **不复制正文**：若同一仓库的源码也作为文件导入，图节点只携带 `SourceRef` 回指源文件，不再复制整段函数体；图导入的价值是**符号与关系**。
- **新鲜度与失效**：带 `repo`+`revision` 标签；同仓库新快照导入时以 supersede 语义替换旧快照；被删除的符号/边标记失效而非无声消失，保证「查不到」与「不存在」可区分。
- **拒绝粒度**：未知 `schemaVersion`、缺节点/边数组、畸形 JSON、来源冲突等走 `decode-failed` 具名拒绝（可带 detail 前缀 `codegraph:`），不认识的**边种类**保留原始 `kind` 而不是静默丢弃——未知关系也是事实。
- **安全边界**：代码图可能暴露私有仓库结构（文件路径、符号名）。导入应是本地/可信源行为、不发起网络请求；路径保留仓库相对路径不改写。

## 4. Agent 行为轨迹：它是什么、代表什么、为什么值得作为知识源导入

### 4.1 含义（数据模型）

一次智能体运行的时序记录，通常是一棵 **span 树（或 DAG）**，每个 span 是一次可观测操作：

- 根 span：`invoke_agent`（`gen_ai.agent.name`/`gen_ai.agent.id`、`gen_ai.conversation.id` 等）；
- 子 span：
  - 模型调用 `chat`（`gen_ai.request.model`、`gen_ai.response.model`、`gen_ai.response.finish_reasons`、`gen_ai.usage.input_tokens`/`output_tokens`、温度等）；
  - 工具执行 `execute_tool`（`gen_ai.tool.name`、`gen_ai.tool.call.id`、`gen_ai.tool.call.arguments`、`gen_ai.tool.call.result`、`error.type`）；
  - 检索 `retrieval`（查询、命中条目、分数）、嵌入 `embeddings`；
  - 子智能体 `invoke_agent`、`create_agent`；
  - 规划、人工输入、记忆读写等应用自定义 span。
- 每个 span 带：`spanId`、`parentSpanId`、开始/结束时间、状态（成功/错误/异常）、属性（attributes）与事件（events，例如可选的提示/回复内容）。
- **标准锚点**：OpenTelemetry GenAI 语义约定把 `gen_ai.operation.name` 定义为 `chat`/`create_agent`/`embeddings`/`execute_tool`/`generate_content`/`invoke_agent`/`text_completion` 等，并定义 `gen_ai.conversation.id`、token 用量、工具参数/结果等属性。一个重要的默认值是：**OTel 默认不采集提示与回复内容**，只记录模型名、token 数、耗时等元数据；开启内容采集需要显式配置——这与我们对隐私的默认立场一致。
- 现实来源远不止 OTel：LangSmith、Langfuse、OpenAI Agents SDK traces、Claude Code 会话转录、SWE-agent 轨迹、以及 Cortex Playground 已经支持的 AG-UI 事件流（`packages/cortex-playground/src/agui.ts`）。所以导入需要**统一轨迹信封 + 多来源适配器**。

### 4.2 它代表什么：不是日志，而是「经验条目」

日志（log）是面向排错的文本记录；轨迹（trace/episode）是**面向学习的结构化情节**：目标是什么、做了哪些动作、观察到了什么、结果如何、花了多少 token 与时间。差别体现在三件只有轨迹能做的事：

1. **失败归因**：一次失败是模型选错、工具报错、检索没召回、还是重试/预算耗尽？答案在 span 的状态、`error.type`、`finish_reasons`、检索命中与 token 消耗里，而不在一段自由文本里。
2. **复盘与技能提炼**：成功轨迹可以压缩成程序性记忆（「这类问题先查 X 再改 Y」），失败轨迹可以沉淀成避免清单（「不要对空集合调用 Z」）。这是 episodic → procedural 记忆转化的原料。
3. **记忆写入的证据链**：一张记忆卡、一条事实或一次偏好学习，应当能追溯到「是哪次交互/哪个 span 产生的」。Cortex 已有 provenance/erasure 机制；轨迹就是这条链上的原始凭证，并且可按 trace 粒度删除。

此外，它对评测与学习闭环直接有用：消融、重排器调参、SOTA 归因都需要「每次运行怎么走的」作为读数的上下文；跨会话连续性也需要短时会话转录之外的长时定位器（何时、何任务、结果如何）。

### 4.3 导入它意味着什么契约

- **入口格式**：优先 OTLP JSON（`resourceSpans`/`scopeSpans`/`spans`）与扁平 span 数组/JSONL（LangSmith/Langfuse/自研导出），以及 AG-UI 事件流；由适配器归一为统一信封：`{ traceId, conversationId, agent, startedAt, outcome, spans[] }`。
- **chunk 映射**：trace 头 → 头部/块 chunk（`traceId`、`agent`、模型、起止时间、结局、token 合计、费用）；每个 span → 一个步骤行 chunk（有序序号、`parentSpanId`、`operation`、耗时、状态），关键字段作为 `cells`，语义字段作标签；工具调用参数/结果与消息内容作为**可选的**事件子块，严格受隐私策略控制。
- **位置锚定**：span 锚定到源 JSON 成员 / JSONL 行，满足 `text === span`。
- **身份与幂等**：`traceId:spanId` 是身份；内容摘要（digest）用于幂等重导入——同一轨迹重复导入不产生重复记忆。
- **隐私默认值**：默认只导入**元数据**（模型、token、工具名、耗时、状态、错误类别），不导入提示/回复正文（与 OTel 默认一致）；启用正文必须是显式开关，且在入库前做密钥/PII 清洗；证据/文档记录「内容级别」（`metadata`/`content`），支持按 trace/会话擦除。轨迹可能含 API key、用户隐私、未公开代码——这是导入前必须有边界的功能，而不是事后补丁。
- **嵌入策略**：不把原始大段 LLM 文本直接进向量索引；先对结构（工具名、错误类型、成本、时序）建结构索引，正文只做可选摘要后嵌入，避免把噪声与敏感内容扩散进索引。
- **拒绝粒度**：缺 `traceId`、时间倒挂、非对象 span 等畸形输入走 `decode-failed` 具名拒绝；父 span 缺失的孤立节点应显式标记（或作为根）而不是静默丢——轨迹完整性本身就是信息。

## 5. 为什么是「这两个」：它们共同补齐了什么

| 维度 | CodeGraph | Agent 行为轨迹 |
|---|---|---|
| 记忆类型 | 语义/结构记忆（静态世界模型） | 情节/程序记忆（动态经验模型） |
| 回答的问题 | 代码里有什么、彼此怎么连、改动会影响谁 | 过去怎么做的、哪一步错了、什么做法有效 |
| 结构 | 属性图（节点+边+位置+置信度） | span 树/DAG（时间+因果+状态+费用） |
| 权威性来源 | 第三方解析器（tree-sitter/LSP/SCIP），**无统一官方套件** | OTel GenAI 语义约定（仍是开发中约定），**无统一官方套件** |
| 失效方式 | 源码修订（revision）使快照过期 | 时间、隐私擦除、总结后压缩 |
| 证据链 | `file:line` 可点开核对 | `traceId:spanId` 可回放/审计 |

两者合起来才闭环：**结构图告诉智能体「世界是什么样」，轨迹告诉它「过去在这个世界里做过什么、结果如何」**。检索时，一类用于定位影响面与符号，一类用于复用经验与避免重蹈覆辙；两者还能互指——某条轨迹步骤引用了某个代码符号，某个符号的修改历史可反查相关轨迹。

与既有子包的衔接口径：

- `cortex-io`：两者各是一个输入格式（新增适配器），走同一 SPI（`SourceRef`/`Span`/`Capability`/闭词表 `Refusal`），输出同一 `NormalisedChunk` 契约；模板 24 项输入将从已实现 11 项推进到 13 项。
- `cortex-core`：代码节点/边可映射到实体与关系（如 `contains`/`calls`/`imports`），轨迹可映射到情节记忆与溯源（provenance）。
- `cortex-playground`：`/studio` 上传表单与 `GET /api/formats` 将随新格式自动扩展；无需脚本，保持严格 CSP。
- 评审/规则引擎：CodeGraph 是规则命中定位的输入，轨迹为规则提供「上次误报/正报」的反馈。

## 6. 为什么排在路线后段（诚实评估与排序理由）

1. **没有 W3C 级权威一致性套件**。OWL 2、RDF 1.1、JSON-LD、RDFa、SPARQL 结果都有官方测试集可作外部 oracle（本仓已用它们验收）；CodeGraph 与轨迹没有等价物，且字段因工具而异。我们必须先定义**中立信封**并选 2–3 个主流导出做适配，验收方式改为：用第三方工具/框架真实生成导出物作黄金夹具，做**结构同构读回**（与 OWL 用 OWL API 的 RDF/XML 对照同思路），并逐文件 100×4、无 mock。
2. **属于派生知识，依赖上游解析器与运行时**。它们不自带完整语义，必须先有工具生成图/轨迹；而文档与本体格式可直接从原始文本解析。
3. **隐私与安全面更大**。代码图可能含私有仓库结构，轨迹可能含密钥与用户数据；需要先建立「默认最小化、显式内容开关、可擦除」的边界——这比纯语法解码器需要更慎重的设计。
4. 因此排序是：先把有权威套件的语法面补齐（R191 已到 OWL 2 双语法，输入 27 格式），再落地这两个「结构/经验」输入（R192 已落地，输入 29 格式）；它们价值高但需要契约先行，故不赶工写死成某一厂商格式。

## 7. 落地方案与 R192 实施状态（契约先行）

1. **schema 规范**（已完成，R191）：`codegraph` 信封 v1 与 `agent-trace` 信封 v1（字段、必需/可选、枚举 kind、置信度、拒绝码前缀、span/位置契约），英文设计见 `cortex/docs/DESIGN-CODEGRAPH-AND-AGENT-TRACES.md`。
2. **CodeGraph 输入**（已完成，R192）：`src/ingestion/derived/codegraph.ts` + `adapters/structured/codegraph.ts` 读中立 JSON 信封 v1——头部 `block` + 每个节点/边一个锚定 `symbol` chunk（`text === slice`），标签含 `graphElement`/`symbolId`/`qualifiedName`/`kind`/位置/签名/文档或边端点/`resolution`/`confidence`/`resolvedBy`/`callSite*` 与 `repo`/`revision`；文档级缺陷 `codegraph:` 具名拒绝，坏节点/边逐单元拒绝，空源 `empty`。`tools/codegraph-export.py` 从真实 `@colbymchenry/codegraph@1.6.7` SQLite 索引导出信封（夹具即由此生成）；其余工具的导出适配（如 SCIP JSON）是可选的后续扩展，冻结信封即接缝。
3. **行为轨迹输入**（已完成，R192）：`src/ingestion/derived/trace.ts` + `adapters/structured/agent-trace.ts` 读 OTLP JSON（`resourceSpans[].scopeSpans[].spans[]`）、中立信封 v1 与扁平 JSONL——span 为 `row` chunk（`cells`: `ordinal`/`traceId`/`spanId`/`parentSpanId`/`operation`/`status`/`durationMs`），JSON 文档另有 `trace-header` `block` 汇总 span/错误/孤儿/时长/token 与 `contentOmitted`；父 span 缺失标 `orphan=true`；正文类属性（`gen_ai.input.messages`/`gen_ai.tool.call.arguments`/`input.value` 等）**绝不进入 labels/cells**，只计数；全部单元 `contentLevel=metadata` 且原文仍由 chunk span 锚定。**显式正文开关尚未提供**——元数据级是当前唯一且默认模式。
4. **门户**（已完成，R192）：`/api/formats` 与 `/studio` 清单直接读注册表，自动为 29 个格式（`codegraph` 能力 `span-addressable`/`qualified-names`，`agent-trace` 能力 `span-addressable`/`stable-row-id`）；上传/转换保持无脚本严格 CSP。
5. **验收**（已完成，R192）：`tools/derived-inputs-suite.py` 解码三个第三方夹具（`@colbymchenry/codegraph@1.6.7` 导出 + OpenTelemetry JS SDK `JsonTraceSerializer` 产出的 OTLP JSON + 其 JSONL 投影）并做结构同构读回：**3 夹具、29 chunks、0 refusals、0 span 契约违例、isomorphic**（OTLP 与 JSONL 的 span labels 完全一致，OTLP 夹具 2 个内容属性被省略并计数、时长 1.04 ms）；证据 `evidence/derived-inputs.json`，`tools/__tests__/test_derived_inputs.py` 17 tests 锁定；5 个新生产文件逐文件 100×4；两仓文档同步。

## 8. 风险与边界

- **泄漏/越权**：私有代码结构与轨迹正文可能敏感；默认只导元数据，导入为本地/可信源行为，无网络请求；擦除按 trace/快照粒度。
- **schema 漂移**：上游工具字段变化 → 信封带 `schemaVersion`，未知版本按具名拒绝；未知字段保留为可扩展属性而不丢弃。
- **图规模与物化成本**：不物化传递闭包；遍历带深度/节点上限，超限显式返回而不是静默截断。
- **记忆污染**：轨迹里的错误结论不能直接当事实写入；必须带 provenance、置信度与可撤销性。
- **与文件导入重复**：图节点回指源文件，不复制正文；同一仓库多快照按 revision supersede。
- **无官方 oracle 的验收风险**：以「真实第三方工具生成 + 结构同构」替代套件，并在证据文件中记名口径与样本来源，避免自测自证。
