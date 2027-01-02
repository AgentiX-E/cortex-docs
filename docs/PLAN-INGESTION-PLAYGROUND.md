# Cortex 摄取与门户（cortex-ingestion / cortex-playground）设计与推进计划

> 状态：第 180 轮 —— `@agentix-e/cortex-ingestion` 已落地 SPI + **10 个内置解码器**（`csv` / `tsv` /
> `jsonl` / `markdown` / `transcript` / `html` / `xml` / `eml` / `docx` / `xlsx`）+ 锚点 + 物理目录 + `ingest` +
> 学习链 + 接地链 + **六道门全部装配（6/6）** + 证书九绑定 + 四级认证阶梯（第四级 `certified` 由证书封签驱动）+
> 纯函数 archive 层（RFC 1951 raw inflate + ZIP 读取）（210 测试 / 23 文件、逐文件 100% 覆盖率）；
> `cortex-playground` 落地 **抽取式知识问答**（`qa.ts` 词频检索 + 句子抽取 + 引用、`qa-view.ts` 闭合摘要、
> `renderQaPage`、`POST /api/qa`），仍含记忆卡片与双端存储同步（`cards.ts` 状态型 CRDT + 版本向量 + remove-wins
> 墓碑、卡片路由、`--cards` 参数）、持久审批队列、**HTTP/SSE 门户服务**（能力地图 / 上传读数 / 知识问答 / 审批
> 暂停与恢复路由，AG-UI SSE 帧）与 `tools/playground-server.mjs`（164 测试 / 14 文件、逐文件 100%×4，
> E6 + E7 传输门 + E8 记忆卡片门 + 新增并闭合 E9 知识问答门）。
> 英文设计稿：`cortex/docs/DESIGN-INGESTION-AND-PLAYGROUND.md`。

---

## 0. 结论

Cortex 的缺口从来不是判定算法（`cortex-core` 的纯函数已覆盖本体学习/编译、知识与记忆生命周期、
双时态、矛盾裁决、审批与证书），而是**判定算法不可达**：真实数据以 CSV/JSONL/Markdown/会话转录等形式
存在，中间缺少「解码 → 锚定 → 装配 → 门控」的执行主体。本轮把这一层以独立包落地，并把门户定为
**只读展示 + HITL 审批**，不承担任何判定。

| 决策 | 内容 | R169 状态 |
|---|---|---|
| 决策一 | `cortex-ingestion` 是执行主体：解码、锚定、装配、编排；判定函数一律来自 `cortex-core` | **已落地第一片** |
| 决策二 | 每个候选必须携带物理锚点（来源哈希 + span），否则不得进入 `verified` | 锚点与 span 不变量、四级认证状态机（R174）已落地 |
| 决策三 | ingestion 不做语义判定；LLM 只能以 `draft` 提议，不得作为门禁 | 契约已写进 SPI；LLM 提议路径未接 |
| 决策四 | `cortex-playground` 只做门户与人机交互，所有按钮落到只读服务或审批 API | 设计完成，未实现 |
| 决策五 | 复刻竞品的**宽**（执行主体覆盖面），超越在**深**（可重放证书、同预算配对统计门控、双时态与可擦除生命周期） | 深已由 core 持有；宽=本轮第一片 |

**立项条件（沿用）**：服务多源异构开放问题，或已出现重复 schema 探索、错误 join、口径不一致、
越界取数中的至少两项；单源稳定场景只需轻量语义清单。

---

## 1. 边界

| 层 | 负责 | 不负责 |
|---|---|---|
| `cortex-ingestion` | 字节→带 span 的规整块；锚点；列画像；装配；门 1–5 的装配件；编排 | 语义裁决、记账存储、prompt、网络 |
| `cortex-core/ontology` | 候选/类型/边/准入/接地/目录/模型/指标/防火墙/RL/SHACL/审批/证书 | 解码、I/O、时钟 |
| `cortex-core` 根 | 原子/单元/事实/边/假设/修订/矛盾/双时态/巩固/triage/credit | 任何与格式相关的东西 |
| `cortex-playground` | 上传、任务、证据化问答、推理视图、记忆时间线、卡片审批、能力地图 | 任何判定；任何非 scorer/证书 产生的数字 |

依赖单向：`playground → ingestion → core`，下层不得反向引用上层。

---

## 2. R169 已落地（`packages/cortex-ingestion`）

**SPI（`src/spi/contracts.ts`，15 个类型）**：`SourceRef` / `SourceHint` / `SourceBlob` /
`SourceConnector`、`FormatDetector`、`Decoder`、`DecodeContext`、`NormalisedChunk`、
`PhysicalAnchor`、`KernelBinding`、`KnowledgeCategory`、`Capability`、`AdapterCapabilityRow`、
`RegistryOutcome`、`TelemetrySink`、`IngestionPorts`。

**拒绝词表（封闭 11 项）**：`empty`、`no-detector`、`signature-mismatch`、`invalid-entry`、
`duplicate-format`、`ambiguous-format`、`unknown-format`、`decode-failed`、`duplicate-chunk-id`、
`span-text-mismatch`、`read-failed`。数据问题一律返回具名拒绝，不抛异常。

**注册表（`src/registry/`）**：`register`（重复键 → `duplicate-format`）、`override`（不存在 →
`unknown-format`）、`resolve(formatId, version?)`（多版本未指定 → `ambiguous-format` 不猜最新）、
`detectors()`、`capabilities()`（按 formatId→version 稳定排序）。宿主自定义适配器与内置适配器走同一条
校验与装配路径。

**四个内置解码器**：

| 格式 | 块单位 | cells | 拒绝 |
|---|---|---|---|
| `markdown` | 标题分节（首个标题前保留为 `preamble`） | — | 空白文档 |
| `csv` | 表头块 + 逐行 | 列名→值 | 未闭合引号；字段数与表头不符的行（不补齐） |
| `jsonl` | 逐对象行 | 标量；嵌套取 JSON 文本；null→空串 | 非法 JSON 行；非对象行（按行号） |
| `transcript` | 逐轮 | — | 非封闭角色词表的行 |

**锚点与不变量（`src/anchors/`）**：`sourceHash(bytes) = sha256Hex(hexOf(bytes))`（hex 单射，故为字节内容
摘要，不必给 core 的导出面新增符号）；`anchorFor` 生成 `{sourceHash, graph, file?, span:"start:end"}`；
`checkSpanText` 强制 `span.end - span.start === codePointLength(text)`，`ingest` 在边界处拒绝违反者。

**物理目录（`src/catalog/`）**：`profileTable` 给出列 kind（`empty`/`numeric`/`boolean`/`date`/`text`）、
空值数、去重数、有序统计（仅数值/日期/布尔）、Top-3；混类列保守回落 `text`，不做任何语义推断。

**编排（`src/ingest.ts`）**：`readSource`（唯一 I/O，异常→`read-failed`）→ 空字节拒绝 → 哈希 → 注入或内置
注册表 → 全检测器探测取最高置信（并列取先注册）→ 解析 → 解码 → 逐块查重与 span 校验 → 行块存在时建表
目录 → telemetry（`probe`/`decode`/`refusal`）→ `{ok:true,bundle}` 或 `{ok:false,refusals}`。
`ok:true` 允许携带块级拒绝（一行坏数据不否决整表）；`ok:false` 表示无块存活。

**CLI（`tools/cortex-ingest.mjs`）**：`node tools/cortex-ingest.mjs <uri> --tenant T --workspace W
[--format hint]`，工具是宿主（提供 `readSource`），包内 `src/` 不引入 `node:*`。

**门禁面**：62 个测试（7 个测试文件）；可执行文件逐文件 100% 语句/分支/函数/行；导出普查新增
`ingestion-spi-surface` 债项分组（15 个 SPI 类型；运行时导出全部有调用方：`ingest` ← CLI 工具、
解码器 ← `registry/builtin.ts`、锚点/目录 ← `ingest.ts`、`createRegistry` ← `registry/builtin.ts`）；
`tools/install-smoke.mjs` 的 `PACKAGES` 已加入 `cortex-ingestion`。

---

## 3. 尚未实现（按依赖顺序）

1. **LLM 提议器路径**：外部 draft 已经可以作为 `proposal` 进 `admitLearning` 同一道门（R170）；还缺
   「宿主用模型生成 draft → 绑定物理锚点 → 进同一门」的提议器适配。内核接线（`declareDocuments` /
   学习链 / 接地链 / 门 1–6）已在 R170–R174 全部落地。
2. **更多适配器**：PDF/Parquet/SQL DDL/DSN/Wiki/CodeGraph/计划轨迹（已内置 10 种：csv/tsv/
   jsonl/markdown/transcript/html/xml/eml/docx/xlsx，见 §19 / §23 / §25 / §27）。
3. **`cortex-playground` 其余面**：本体推理视图、浏览器端 OPFS/IndexedDB 持久绑定与 `cortex-memory`
   卡片关联、路由认证/租户、生成式（LLM 提议器）问答；HTTP/SSE 传输与持久审批队列已在 R178 落地，
   记忆卡片与双端存储协同（CRDT 合并、remove-wins 墓碑、HTTP 路由）已在 R179 落地，抽取式知识问答
   （词频排序 + 句子抽取 + 引用 + `POST /api/qa`）已在 R180 落地（见 §23 / §25 / §27）。

> R174 已完成：门 6 证书（`certificateBindingsOf` / `sealCertificate` / `verifyCertificate` /
> `assemblePairedGate` / `assembleProposal` / `decideDeclaredProposal`）与内核四级认证状态机
> （`draft → verified → certified → deprecated`，`ontology/certification.ts`）。六道门 6/6 装配完成。
> R175 已完成：`cortex-playground` 首片（闭合组件目录 + 能力地图 + 幂等审批 + 静态门户页），E6 三判据闭合。
> R176 已完成：`cortex-ingestion` 增 `tsv`（与 csv 共用 `createDelimitedAdapter`）与 `html`（最内层块、原始内部标记 + `visibleText`）；`cortex-playground` 增 AG-UI run 面（`foldRun` / `applyJsonPatch` / `approvalInterrupt` / `pauseForApproval` / `validateResume` / `resumeDecision`）。
> R177 已完成：`cortex-playground` 增上传读数面（`readUpload` / `uploadComponent` / `renderUploadPage`、依赖 `cortex-ingestion`）与单文件交互式应用 `tools/playground-app.mjs`（哈希钉死 CSP、页内解码上传、审批卡暂停/恢复/重放幂等）。
> R178 已完成：`cortex-playground` 增持久审批队列（`queue.ts`）与 `./node` 子路径（`store.ts` 原子落盘、`server.ts` HTTP/SSE 路由与 `startPlaygroundServer`），新增 `tools/playground-server.mjs`；`cortex-ingestion` 增 `xml` 与 `eml` 解码器及共享 `text/markup.ts`；E7 传输门闭合。
> R179 已完成：`cortex-playground` 增记忆卡片与双端存储协同（`cards.ts` 状态型 CRDT + 版本向量 + remove-wins 墓碑、`cards-view.ts` 摘要组件、`./node/card-store.ts` 原子卡片文件、`/cards` 与 `/api/cards*` 路由、`tools/playground-server.mjs --cards`），E8 记忆卡片门闭合；`cortex-ingestion` 增纯函数 archive 层（`archive/inflate.ts` RFC 1951 raw inflate、`archive/zip.ts` ZIP 读取）与 `docx` 解码器（第 9 内置格式）。
> R180 已完成：`cortex-playground` 增抽取式知识问答（`qa.ts` 停用词/词频排序/句子抽取/引用与命名结果、`qa-view.ts` 闭合摘要组件、`renderQaPage`、`POST /api/qa` 路由），E9 知识问答门闭合；`cortex-ingestion` 增 `xlsx` 解码器（第 10 内置格式，复用 zip + XML 扫描层）。

---

## 4. `cortex-playground` 设计（首片见 §17）

**定位**：面向人的统一工作台，四类职责 —— 提取门户（上传、任务、具名拒绝）、知识问答（逐句证据、
显式弃答、as-of）、本体推理（闭包、SHACL、层级、桥、四层 diff）、可视化与 HITL（概念图、时间线、
计划看板、卡片审批队列）。

**契约**：
- 界面每个数值与 scorer/证书输出逐字段相等，前端不做二次计算。
- 生成式界面限定在闭合组件目录内，服务端 `validateComponent` 校验，注入组件一律拒绝；CSP 与 iframe 权限锁定。
- 交互走 AG-UI 事件（流式、interrupts、shared state），载荷走 OpenUI Lang / A2UI 形状；MCP 暴露
  12 个只读工具；写操作走独立作用域：幂等键、两步确认、签名审批令牌。
- 本地优先：浏览器侧存私有行（OPFS/IndexedDB），共享行显式 promote；第二标签页要么拒绝
  （`BrowserStorageBusy`）要么显式降级。
- 把「拒绝剧场」做成卖点：用户能亲手制造错误（无锚点事实、越权操作、重复 id），必须看到具名拒绝
  而非静默降级。

**非目标**：门户不认证、不评分、不遮盖 `blocked`/`gap` 状态。

---

## 5. 明确不复刻

竞品产品外壳（四子系统、九类客户端适配器、部署编排）；`Skill` 治理实体；把 TrustGraph 本体 JSON 当
内部真值（内部仍是 RDF/SHACL/双时态，其格式只出现在交换边界）；通用 SQL/`list_tables` 工具面；把 LLM
相关性打分当门禁；三路 RAG 一次性全量（先摄取，检索按工作负载接）。

---

## 6. 验收门槛

| 门槛 | 判据 | 状态 |
|---|---|---|
| E1 SPI 一致性 | 内置与宿主适配器走同一路径；每种畸形输入有具名拒绝 | **R169 pass**（单测覆盖 11 个拒绝原因） |
| E2 锚点不变量 | 每块满足 span 长度=码点数；等字节同哈希、翻一位异哈希 | **R169 pass** |
| E3 边界 | `src/` 无时钟/套接字/`node:*`；`entry-guard` 绿 | **R169 pass** |
| E4 六道门 | 六门独立可跑，每条拒绝原因被故意破坏的门禁测试观测到 | **R174 pass**（门 1 R171；门 2/3 R172；门 4 SHACL 98/98 + 173/173 与门 5 R173；门 6 R174 `certificate.test.ts` 逐阶段破坏 scope/consistency/shapes/gate/ledger，W3C SHACL Core 读数不变） |
| E5 证书 | 变异证书被独立检查器拒绝；九项 scope 绑定核对 | **R174 pass**（`certificate.test.ts` 23 tests：改绑定、缺绑定、错 key、版本 2、非对象、期望值不符均具名拒绝；九绑定 `CERTIFICATE_BINDINGS` 逐项核对） |
| E6 门户 | 注入组件被拒；能力地图数值等于台账行；审批令牌重放幂等 | **R175 pass（首片）**（`components.test.ts` 断 `script`/`iframe`/`onclick` 注入被拒；`capability-map.test.ts` 读已提交 44 行台账逐字段核对 tile；`approval.test.ts` 同一令牌重放返回同一 state 对象；剩余门户面——上传/问答/推理/卡片/双端协同——尚未实现） |

---

## 7. 与 SOTA/竞品的关系

- 不改变 LongMemEval 读数：`S1` 94.55%（注册臂未变）、`C1` 5,947；`MR` 89.05%（注册臂；`Z4B` 的 90.50% 未采纳）；
  仍非 SOTA（Agent Zero 95.60、Mastra OM 94.87、Recallium 98.4；DISO 0.9656 为唯一 SOTA）。
- 摄取层的竞争面是「宽」：TencentDB 的 L0–L3 与 Wiki/CodeGraph 资产、TrustGraph 的六类抽取与七类检索；
  Cortex 的差异化仍是「深」：可重放证书、同预算配对门控、双时态与可擦除记忆生命周期。
- 下一步 SOTA 方向仍以实证为先：`MR` 残余差距（读者聚合 + 高秩被裁）离线定价后另立预登记，再按需派发。

---

## 8. 第 170 轮落地：装配层与学习链（内核接线第一片）

**范围**：附件计划 L2-A 的起点——把 `cortex-ingestion` 的摄取产物真正交给 `cortex-core/ontology` 的
学习链判定，产出可复现的 `draft` 候选；不新造判定规则，不设内置词汇默认值。

1. **门 1 文档声明**（`packages/cortex-ingestion/src/assembly/documents.ts`）：`declareChunkDocuments(chunks)`
   把每个 `NormalisedChunk` 按 `{ id, text }` 原样交给 `declareDocuments`，不裁剪、不规范化、不改名——
   `ingest` 记录的物理锚与 `admitLearning` 复核的 span 指向同一批字符；问题按内核的 `DocumentProblem[]`
   原样返回。补上 `KernelBinding` 的执行面（此前仅声明与存储）。
2. **学习链装配**（`src/assembly/learning.ts`）：`assembleLearning(bundle, config)` 按读序六段，
   首次拒绝即停并具名：
   `documents`（`declareDocuments`）→ `candidates`（`extractCandidates`）→ `types`（`declareTypeSpace`）→
   `typing`（`typeClaims`，仅键、由声明 cue 定类型）→ `rules`（`discoverEdges`）→ `admission`
   （`cueProposal` 零 token 臂或调用方 `proposal` → `admitLearning`）。
   `config = { candidates, types, rules, proposal? }` 全部是调用方声明：没有内置 stopword 表、类型空间或
   边规则；缺失即按内核问题拒绝，不做默认猜测。
3. **一处真实陷阱（由测试记录）**：stopword 表决定多词候选能否吞掉 cue 短语。若未声明 `of`、`kind`，
   `kind of protease` 会成为以 `ase` 结尾的 typed 多词键；meeting reader 取最长匹配，两个 mention 之间
   不再是 `is a kind of`，`kinase → protease` 边静默消失。内核两次读数都对，差别在声明——装配测试声明
   `['is', 'a', 'kind', 'of']` 并写明原因；设计稿 §6.1 同步。
4. **CLI**：`node tools/cortex-ingest.mjs <uri> --learn config.json`（`config.json` 为
   `{ candidates, types, rules, proposal? }`）。文件由宿主工具读（包内 `src/` 仍无 `node:*`）；试跑
   `enzymes.md` → `documents 1、candidates 2、typed 2、terms [kinase:enzyme, protease:enzyme]、
   subsumption [kinase->protease]、fabricated 0`；声明文件缺失或任一段拒绝 exit 1 并打印具名原因。
5. **验收面**：`packages/cortex-ingestion` 73 测试 / 8 文件（+11 装配测试）；13 个可执行文件逐文件
   100%（语句/分支/函数/行）；导出普查新增 `ingestion-assembly-surface`（5 个类型；运行时导出
   `assembleLearning` 由 CLI `--learn` 调用、`declareChunkDocuments` 由 `learning.ts` 调用）；
   `install-smoke` 6 包 1,119 文件；`manual:check` 10 页 / 87 例（README 新增装配示例）；
   `test_card_vault_vectors` 计数断言同步 87。
6. **未做（下一步）**：`compileOntology` / `foldNamedGraphs`（门 1 余项）、门 2–6、接地链
   （`declareIds` / `groundMentions`）、`cortex-playground` 骨架、LLM 提议器（外部草稿已可通过
   `proposal` 进入同一门）。

---

## 9. 第 171 轮落地：门 1 完成与接地链（`declareIds` / `groundMentions`）

**范围**：附件计划门 1 的余下两项内核调用，以及 SPIRES / 本体管理所需的接地链；仍只做装配与宿主，
不新造判定规则、不设默认策略。

1. **门 1 声明侧**（`packages/cortex-ingestion/src/assembly/ontology.ts`）：
   - `compileDeclaredOntology(document)` → `compileOntology`：每类一个 class shape，属性按 `domain`
     归属（`domain` 指向文档外类的属性不产出 shape），指纹对输入顺序不敏感、覆盖 OWL + SHACL 投影；
     不在装配层做第二份运行时校验，内核投影是模型的唯一权威。
   - `foldDeclaredQuads(quads, policy)` → `foldNamedGraphs`：`policy` 为**必填**参数（内核默认
     `default-graph`，装配层不重复该默认——避免宿主静默折叠命名图，正是 `refuse` 要暴露的失败）。
     图分量以规范 term key 报告（`@default`、`I<urn:…>`）；两图相同三元组塌缩为一条，`counts` 保留
     两图计数。
2. **接地链**（`src/assembly/grounding.ts`）：
   - `assembleGrounding(declaration, mentions)`：`declareIds` → `groundMentions`，首拒即停并具名：
     `ids` 携带内核 `IdProblem[]`（重复标识/空标签是坏词表，不是未知词），`mentions` 携带 `not-a-list`。
   - `termMentions(report)`：取已接纳词项的 `form`（语料实际拼写，不是折叠后的 `key`）作为mention 表面；
     报告 `index` 与 `report.terms` 下标一致，表面逐字节返回。`fabricated` 为内核字面 `0`；歧义标签
     扣留并列出全部候选标识，不猜测。
3. **CLI**：`node tools/cortex-ingest.mjs <uri> --ontology doc.json --fold quads.json [--policy P]
   --learn config.json --ground ids.json`。声明文件一律由宿主工具读取（`src/` 仍无 `node:*`）；
   `--ground` 依赖 `--learn`（只用已接纳词项作为证据）；`--policy` 白名单 `default-graph | refuse`；
   用法错误 exit 2，词表/接地拒绝或声明不可读 exit 1。试跑 `enzymes.md` + ids 三词表 →
   `terms [kinase:enzyme, protease:enzyme]`、`grounded [kinase->urn:enzyme:kinase,
   protease->urn:enzyme:protease]`、`fabricated 0`；`--ontology` → 2 classes / 2 properties / 2 shapes；
   `--fold` → `graphs ['@default','I<urn:inferred>']`；`--policy refuse` →
   `refused:true, reason "non-default named graph present"`。
4. **验收面**：`packages/cortex-ingestion` **87 测试 / 10 文件**（+6 `gate-one.test.ts`、+8 `grounding.test.ts`）；
   15 个可执行文件逐文件 **100%×4**；导出普查：`ingestion-assembly-surface` 5 → 9 类型，
   `ontology-public-surface` 255 → 251（`FoldPolicy`/`FoldReading`/`GraphQuad`/`foldNamedGraphs` 获得调用方），
   总数 1,158 孤儿 / 32 组不变；`manual:check` 10 页 / **88 例**（README 新增接地与门 1 声明示例）；
   `test_card_vault_vectors` 断言语义同步 88；`install-smoke` 6 包 1,125 文件 5,095 KiB；
   全仓 `pnpm check` exit 0；`docs-crosscheck` 82/83；`format` 通过。
5. **外部证据（接地读数）**：SPIRES（Caufield et al., 2024，arXiv:2304.02711）在同前提（闭合词表 +
   标识符精确率 + fabricated=0）下报告 GO 100 词 GPT-3.5-turbo **98/100**、GPT-4-turbo 97/100，
   直接提示仅 3/100；EMAPA 100/100、MONDO 97/100。AbstentionBench（Kirichenko et al., 2025，
   arXiv:2506.09038）表明现代 LLM 的弃答仍未被解决——支撑「扣留并具名原因」而非猜测的设计。
6. **未做（下一步）**：门 2（一致性：`checkFact`/`checkEdge`/`buildKnowledgeUnit`/`licensedEdgeTypes`）、
   门 3（闭包：`materializeRl`/`diffDocuments`/`fingerprintQuads`）、门 4 SHACL（`validateShapes`）、
   门 5 查询、门 6 证书与四级认证接线、`cortex-playground` 骨架、LLM 提议器。

---

## 10. 第 172 轮外部调研：门 2–4 的权威测评与前沿文献

**标准一致性套件（门 3 闭包、门 4 形状的权威度量）**

| 套件 | 规模与读数 | 来源 | 对 Cortex 的用法 |
|---|---|---|---|
| W3C OWL 2 测试集 | 归档 `all.rdf`（2009-11-18）489 例；W3C 结果汇总 355 approved + 19 extra-credit，其中 **RL 种类 70 approved / 0 extra-credit**（DL 266、EL 65、QL 45） | `w3.org/2007/OWL/wiki/Test_results`；归档解析见 kobayashi-marust `conformance/owl2/README.md` | 门 3 的 RL 闭包一致性读数（下一步把 RL 子集跑过 `materializeRlGuarded` 出正式读数；目前 78 规则 / 17 false-headed 已实现但未对 W3C 套件出数） |
| OWL 2 RL/RDF 规则语言一致性套件 | **>700 例**，专门检查 RL/RDF 规则语言与 RDF-based 语义推理器的有效结论 | Schneider & Mainzer (2009), OWLED'09 | RL 闭包的更大分母；作为 W3C 70 例之外的扩展读数 |
| W3C SHACL 测试集 | core **121 个 Validate 用例**；实现报告 TopBraid/RDFUnit 121/121（100%）、pySHACL 119/121（99%）、Corese 98/121（81%） | `w3c.github.io/data-shapes/data-shapes-test-suite` | 门 4 `validateShapes` 的验收基准（R173+）；对照当前实现报告的最高档 100% |

**LLM 生成知识的验证文献（门 2 的定位依据）**

- **Regino & Dos Reis (2025)**，GenAIK Workshop：用 LLM 做 RDF 三元组校验四类任务——类/属性对齐、
  URI 规范化、语义一致性、句法正确性；四个模型里 Llama-3-70B-Instruct 更强，但作者结论是领域泛化、
  语义漂移与「需人机协同（HITL）」仍是开放问题。→ 支撑：确定性内核门先判（可复现），LLM 只做 draft。
- **Kim et al. (2026, ACL)**，"LLMs as Knowledge Graph Refiners"：GraphJudge 式「LLM 判官 + 删除过滤」
  能提升精确率但损失覆盖率（refinement 优于 deletion-only）。→ 支撑：门 2 输出**具名拒绝**并保留可修
  路径（`facts`/`edges` 逐条 finding），不做整卡丢弃。
- **Kumar et al. (2025)**：LLM 生成知识图谱三视角验证——语义合理性（均值 0.79）、本体接地类型兼容
  （0.84）、结构重要性（ResourceRank 0.94）。→ 其中「本体接地类型兼容」正对应 Cortex 的封闭词表 +
  类型判定的确定性读数，语义合理性一栏留作未来可选的 LLM 建议层（不作门禁）。

**设计落点**：门 2 全部判定来自 `cortex-core` 纯函数（`checkFact` / `checkEdge` / `buildKnowledgeUnit`），
门 3 来自 `materializeRlGuarded` / `diffDocuments` / `fingerprintQuads`；门 2 报告每一条元素级 finding
（拒绝剧场），门 3 拒绝截断闭包（`onTruncated: 'refuse'`）。文献与套件均写入英文设计稿 §6.3。

---

## 11. 第 172 轮落地：门 2 一致性与门 3 闭包

**范围**：附件计划门 2 的四项内核调用（`checkFact` / `checkEdge` / `buildKnowledgeUnit` / `licensedEdgeTypes`）
与门 3 的三项（`materializeRl` / `diffDocuments` / `fingerprintQuads`）；只做装配，不新造判定规则、不设默认策略。

1. **门 2**（`packages/cortex-ingestion/src/assembly/consistency.ts`）：
   - `assembleConsistency(input)`：先逐条 `checkFact`、逐条 `checkEdge`（以 frame + 事实映射为上下文），把**每条**
     内核 finding 连同元素 id 一次性返回（`facts: FactFinding[]`、`edges: EdgeFinding[]`）；两者皆空时才调用
     `buildKnowledgeUnit`（它是重复 id、未接地、未记录借用、未表示标记的唯一权威），保留其自身顺序（重复 id →
     事实 → 边），不在装配层重排优先级。
   - `policy` 为**必填**（`strict` 拒绝失联标记、`record` 在 `unresolved` 记账）：不写读数不可比。**真实陷阱**：
     内核用 `policy === 'strict'` 判定，任何其他字符串都会滑入 `record`（fail-open）——JSON 声明里拼错
     `"stric"` 会静默放行；CLI 拒绝非 `strict`/`record` 的声明（exit 1）。
   - `licensedEdgeTypes` 不额外包装：`checkEdge` 自己读许可表，`unlicensed-type` 的 detail 已写明连接词与
     该类可许可的类型；包装等于第二份许可表。
   - CLI `--unit unit.json`：`{ frame, facts, edges, context?, policy }`；通过打印 `policy/facts/edges/unresolved`，
     拒绝打印 `refusal`（每条 finding）。
2. **门 3**（`src/assembly/closure.ts`）：
   - `materializeDeclaredClosure(quads, options)` → `materializeRlGuarded`；`onTruncated` 必填（`report` 保留
     闭包并暴露 `datatypePairs.truncated`，`refuse` 返回内核具名原因
     `datatypePairLimit reached before all pairs were compared`）；结果并置**种子指纹**（`fingerprintQuads(quads)`）
     与**闭包指纹**（`closure.fingerprint`），使「断言不同」与「蕴含不同」可分。
   - `diffDeclaredDocuments(from, to)` → `diffDocuments` 的固定顺序变更表 + 两侧编译指纹
     （经 `compileDeclaredOntology`，与编译模型同一地址）。
   - CLI `--closure quads.json [--on-truncated report|refuse]`、`--diff from.json to.json`。
3. **CLI 其他**：顺手修掉 `--policy` 仅在带 `--fold` 时才校验的旧漏洞（`--policy bogus` 被静默忽略）；
   现在无论有无 `--fold` 都拒绝（exit 2）。`--closure`/`--unit`/`--diff`/`--fold`/`--ontology` 这些门读数放在
   summary 里（读数即结果，exit 0，即使门拒绝）；`--learn`/`--ground` 链拒绝仍 exit 1；用法错误 exit 2。
4. **验收面**：`packages/cortex-ingestion` **100 测试 / 12 文件**（+6 `consistency.test.ts`、+7 `closure.test.ts`）；
   **17 个可执行文件逐文件 100%×4**；导出普查：`ingestion-assembly-surface` 9 → 18 类型，门 2/3 首次调用
   `materializeRlGuarded` / `MarkerPolicy` / `UnitProblem` / `RlGuardOptions` 使 `ontology-public-surface`
   251 → 249、`core-llm-node-surface` 198 → 196；总数 1,158 → **1,163 孤儿 / 32 组**（+9 新类型，−4 内核符号）；
   `manual:check` 10 页 / **89 例**（README 新增门 2/3 示例）；`test_card_vault_vectors` 断言同步 89；
   `install-smoke` 6 包；全仓 `pnpm check` exit 0。
5. **未做（下一步）**：门 4 SHACL（`validateShapes` + W3C SHACL core 套件读数）、门 5 查询、门 6 证书、
   四级认证与审批链接线、`cortex-playground` 骨架、LLM 提议器；SOTA 轴仍沿 R168 对 `MR` 残余做 0 CNY 离线
   定价后另立预登记按需派发。

---

## 12. 第 173 轮外部调研：门 4/5 的权威测评与前沿文献

1. **W3C SHACL 测试套件与实现报告**（<https://w3c.github.io/data-shapes/data-shapes-test-suite/>）：
   官方套件共 **121 个测试**（含 SHACL-SPARQL 扩展用例）。实现报告表：dotNetRDF **121/121 (100%)**、
   TopBraid **121/121 (100%)**、pySHACL **119/121 (99%)**、Netage 100/121 (83%)、Corese 98/121 (81%)、
   shaclex 98/121 (81%)、RDFUnit 82/121 (68%)。更正上一轮「core 121 个 Validate 用例」的措辞：121 是
   含 SPARQL 的总测试数；本仓已提交夹具中，SHACL 1.0 core 为 **121 文件 / 98 个 Validate 用例**，
   SHACL 1.2 core 为 **197 文件 / 173 个 Validate 用例**。第 173 轮时的实现范围是 SHACL Core
   （`sh:sparql` 等由 `UNREAD_FAMILIES` 具名拒绝，不计通过），读数：1.0 **98/98 partial + 98/98 full,
   blocked 0**；1.2 **173/173 partial + 173/173 full, blocked 0**。第 216 轮起 `sh:sparql`、
   `sh:rule` 与 `sh:entailment` 经 `QueryPort` 与 RDFS 闭包实现，`UNREAD_FAMILIES` 余
   `sh:js`/`sh:expression`/`sh:target` 三家族（见 §76）。
2. **ERA-SHACL-Benchmark**（Martínez-Sarmiento, Ruckhaus, Toledo, Doña, Corcho, *Semantic Web Journal*,
   2025）：44 个单测 + 275 个 shapes + 真实数据，按 correctness / completeness / comprehensiveness 评估
   内存 SHACL 引擎。它记录过「通过 W3C 合成套件、在真实数据上仍失败」的引擎：dotNetRDF 在 `sh:disjoint`
   与 SPARQL 约束失败、RDFUnit 在约束组件与 SPARQL 约束失败、Corese 的 SPARQL 约束全失败。
   → 门 4 下一增量：以真实数据形状对照补足「合成套件通过 ≠ 真实语料正确」的空白。
3. **企业 Text-to-SQL 的性能悬崖**：Spider 2.0（Lei et al., ICLR 2025, arXiv:2411.07763）632 个真实
   企业工作流问题；同一个 o1-preview agent 在 Spider 1.0 上 91.2%、BIRD 上 73.0%、Spider 2.0 上仅
   **21.3%**；BIRD（Li et al., NeurIPS 2023）12,751 对 question–SQL / 95 库，人工执行准确率基线
   **92.96%**；data.world 保险基准（Sequeda et al., 2023）中 GPT-4 零样本直写 SQL 为 **16%**，
   以知识图谱表示（本体 + 映射）后为 **54%**。
   → 支撑门 5 的阶梯：受治理指标（`compileMetric`，`modelCalls` 字面 0）→ 全词表解析的 structured
   读 → 仅剩未决词才进 agentic；受治理的定义把「口径猜测」挡在模型之外。

---

## 13. 第 173 轮落地：门 4 形状 + 门 5 查询

1. **门 4**（`src/assembly/shapes.ts`）：`assembleShapeCheck(data, shapes, options)` 先 `readShapesGraph`
   再 `validateShapes`。`onUnreadShapes` **必填**：`report` 返回内核 `ValidationReport` 并在 `unread` 旁
   列出未解释谓词，`refuse` 把非空 `unread` 变成具名拒绝（而非对「读了一部分」的 shapes 图给出
   `conforms`）。报告为内核原值：`focusCensus` 随布尔量同行（0 focus 的通过不是通过），
   `conformanceDisallows` 透传窄化语义（改变布尔、不改写 finding）。
2. **门 5**（`src/assembly/query.ts`）：`compileDeclaredMetric`、`chooseDeclaredTier`、
   `admitDeclaredOperation`、`assembleAnswerPlan` 分别转发 `compileMetric`、`chooseTier`、
   `admitOperation`、`planAnswer`，返回内核 `MetricCompilation` / `TierChoice` / `OperationDecision` /
   `AnswerPlan` 原值（不造第二套拒绝词）。三个单调用可独立测量；计划保留升级规则唯一实现——被拒
   （`denied`）或不可编译（`metric-uncompilable`）的 metric 就是拒绝，不降级到更便宜层换同权限取数。
3. **CLI**：`--shapes data.json shapes.json [--on-unread-shapes report|refuse]`（输出 `conforms`、结果数、
   `focusCensus`、`unread`）；`--query query.json`（声明 `catalog`/`vocabulary`/`metrics`/`policy`/`actor`/
   `question` 与可选 `operation`，输出逐指标编译读数、tier、admitted、plan）。均为门读数（含拒绝，exit 0）；
   用法错误（缺路径、未知读数）exit 2。
4. **验收面**：摄取包 **116 测试 / 14 文件**（+5 `shapes.test.ts`、+11 `query.test.ts`）；**19 个可执行文件
   逐文件 100%×4**；SHACL 读数 98/98 + 173/173（partial 与 full，blocked 0）；导出普查
   `ingestion-assembly-surface` 18 → **23**、`ontology-public-surface` 249 → **248**（`ValidationReport`
   获调用方），总数 1,163 → **1,167 孤儿 / 32 组**；`manual:check` 10 页 / **90 例**；
   `test_card_vault_vectors` 同步 90；`install-smoke` 6 包；全仓 `pnpm check` exit 0。
5. **未做（下一步）**：门 6 证书（`createProposal`/`signEvidence`/`admitPairedGate`/`verifyLedger`）、
   四级认证与审批链接线、`cortex-playground` 骨架与上传/读数门户、LLM 提议器、ERA-SHACL 真实数据基准
   对照；SOTA 轴仍沿 R168 对 `MR` 残余做 0 CNY 离线定价后另立预登记按需派发。

---

## 14. 第 174 轮外部调研：收据、透明度日志与知识图谱认证

1. **IETF SCITT**（Signed Statements of Authenticity and Transparency）：以 `COSE_Sign1` 收据（receipt）承载
   「某主体在某时刻见过某内容」的签名声明，附 Merkle 树包含证明，写入只追加透明度日志，是可离线核验、
   可组合的溯源原语。工业界可对照实现是 **Microsoft Azure Confidential Ledger** 的签名透明度账本
   （只追加、可核验包含证明、登记策略）。→ 本仓证书沿其语义：签名载荷经 `canonicalJson` 规范化、
   HMAC-SHA256 常量时间比对，绑定值取内容地址（`ledger.head`、`fingerprintQuads`、`sha256Hex(canonicalJson)`），
   但没有照搬外部透明日志服务——密钥由宿主持有，验签不依赖网络。
2. **RFC 9334 RATS**（Remote ATtestation ProcedureS）：attester / verifier / relying party 三角色，并把
   **证明证据**与**新鲜性（freshness）**显式分开：不检查新鲜性的 verifier 会接受重放。→ 这正是本仓
   `applyCertification` 的设计约束：内核纯函数无时钟，`at` 由事件携带，证书绑定 `ledger.head`；
   新鲜性不由时间戳假装，而由调用方在 `verifyCertificate(..., expected)` 里钉住期望绑定。RATS 提醒的
   重放风险已记入设计稿 §6.5，不宣称时间戳即新鲜性证明。
3. **SSKG Hub**（The Web Conference 2025）：用 LLM（Qwen-Max）从 GRI/SASB/TCFD 的 PDF 报告抽三元组，
   **provenance-first**（文档 ID + 页码 + 原句指纹，落 Neo4j），再经 Expert / Meta-Expert 多角色审核与
   最终 Certified 裁决。IFRS S2 案例：初抽 **73** 个三元组，专家审阅剔除 **32.88%**，留下 **49** 个进入
   Certified KG。→ 两条可迁移结论：① 溯源字段必须随每条事实一起存（本仓 `sourceHash` + `span` 与
   `document` 编译指纹）；② 认证环节必然要「拒绝一部分」——约三分之一的专家剔除率说明证书的价值
   不在抽得多，而在绑定可核验、拒绝有名字。本仓的确定性门拒绝（`gates-open` / `unsigned` /
   `malformed-anchor` 等）是这层审核的可重放版本。
4. **专利landscape（非权威基准）**：CN121981286A（智能体内容溯源 + ZK 推理证明）、CN122550202B
   （基于知识图谱的 WORM 防篡改）。仅记录产品方向，不作为效果证据。
5. **诚实边界**：证书一关没有公开权威测评集，本轮的可信度来自「九项绑定逐项变异 + 五阶段逐一破坏」的
   自洽测试（`certificate.test.ts` 23 tests），不是外部榜单；这一点不包装成 SOTA 读数。

---

## 15. 第 174 轮落地：门 6 证书与四级认证阶梯（六门 6/6）

1. **内核四级认证状态机**（`packages/cortex-core/src/ontology/certification.ts`，约 350 行）：冻结穷尽转移表
   `CERTIFICATION_TRANSITIONS`（`draft → verified → certified → deprecated`，`deprecated` 终态，
   无定义转移 → `undefined-transition`）；纯函数、无时钟（`at` 随事件），**每次尝试含拒绝都入 `history`**；
   `verify` 至少一个合法物理锚（64 位小写 hex `sourceHash` + `span` 形如 `start:end` 且 `end > start`，
   否则 `malformed-anchor` / `missing-anchor`）；`certify` 需至少一个命名门且全过 + 有效签名，缺项具名
   `gates-open` / `unsigned` / `no-key` / `signature-invalid`；`deprecate` 需非空 `reason`（`empty-reason`）；
   签名载荷带域标签 `{kind:'certification', id, fingerprint, anchors, gates}`，与审批令牌载荷不可互用。
   导出 `startCertification` / `applyCertification` / `attestCertification` / `certificationPayload`。
2. **内核清单与能力表**：`ONTOLOGY_KERNEL_MANIFEST.exports` 69 → **73**；`ONTOLOGY_CAPABILITIES` 121 → **124**
   （O-122 四级认证阶梯、O-123 先锚点后验证、O-124 先签名证明后认证）；`docs/ONTOLOGY-KERNEL.md` 能力表重生成，
   `tools/ontology-kernel.mjs` 的 `REQUIRED` 与 `--self-test`、`ontology-independence.mjs` 全绿；
   能力台账新增边界组 `ontology-certification-ladder-reached-by-the-release-cli`（三个转移函数的唯一调用方是
   CLI 门 6 读数），`docs/PRODUCT-CAPABILITY-LEDGER.md` 重生成。
3. **门 6 装配**（`packages/cortex-ingestion/src/assembly/certificate.ts`，约 430 行）：
   `CERTIFICATE_BINDINGS = ['tenant','workspace','source','document','closure','consistency','shapes','gate','ledger']`；
   `certificateBindingsOf` 按 `scope → consistency → shapes → gate → ledger` 逐段 fail-closed 并具名拒绝；
   通过后九项绑定分别取：`document`=门 1 编译指纹、`closure`=`fingerprintQuads(closureSeed)`、
   `consistency`/`shapes`/`gate`=`sha256Hex(canonicalJson(outcome))`、`ledger`=`ledger.head`；
   `sealCertificate` 对 `{version:1, bindings}` 用 `signEvidence` 密封；`verifyCertificate(certificate, key, expected?)`
   为独立检查器，问题封闭五种（`malformed` / `unsupported-version` / `missing-binding` /
   `signature-mismatch` / `binding-mismatch`）；并有 `assemblePairedGate`（`readPairs` → `admitPairedGate` 单出口）、
   `assembleProposal`（编译声明本体取指纹）与 `decideDeclaredProposal`（`policy.quorum` 必填且为非负整数，
   避免继承内核默认 0 的未守卫发布）。
4. **CLI 与密钥纪律**：新增 `--proposal`、`--paired-gate`、`--certification steps.json --key-env VAR`、
   `--certify evidence.json --key-env VAR`、`--check-certificate certificate.json --key-env VAR [--expect bindings.json]`；
   密钥只在用时从命名环境变量读取，永不打印/写入/回显；门 6 读数缺 `--key-env`、无读数却带 `--key-env`、
   `--expect` 脱离 `--check-certificate` 均 exit 2；环境变量未设 exit 1；门读数（含拒绝）exit 0。
5. **端到端读数**：proposal 推进至 `published`；paired gate `accepted p=0.00390625 delta=1`；certification
   回放 `verify → certify → deprecate` 得 `deprecated`；certify 输出 9 绑定与 `verified:true`；
   check 正常 true，期望不符报 `binding-mismatch`，篡改/错 key 报 `signature-mismatch`，坏 unit/shapes/gate
   分别报对应 stage；坏签名回放停在 `verified` 且拒绝 `signature-invalid`。
6. **验收面**：摄取包 **139 测试 / 15 文件**（+23 `certificate.test.ts`），逐文件 **100%×4**；内核
   `ontology-certification.test.ts` 17 tests、`certification.ts` 100%×4，core 全量 **114 文件 / 2,731 测试**；
   `manual:check` 10 页 / **91 例**（新增证书示例）；`test_card_vault_vectors` 同步 91；导出普查
   `ingestion-assembly-surface` 23 → **35**、`ontology-public-surface` 248 → **258**，总数 1,167 → **1,189 孤儿 / 32 组**
   （exports 2,733 → 2,770、withCaller 1,566 → 1,581）。
7. **未做（下一步）**：`cortex-playground` 首个可运行门户（上传 + 读数 + HITL 审批队列，对应 E6）、LLM 提议器、
   更多解码器（PDF/DOCX/XLSX/Parquet/SQL DDL/DSN/Wiki/CodeGraph/计划轨迹）、ERA-SHACL 真实数据对照。


---

## 16. 第 175 轮外部调研：AG-UI、A2UI、OpenUI Lang 与 MCP Apps

1. **AG-UI 1.0**（<https://ag-ui.com/concepts/events>、<https://docs.ag-ui.com/spec/1.0/events/state>）：
   事件驱动的 Agent↔用户协议。生命周期 `RUN_STARTED` → 可选 `STEP_STARTED`/`STEP_FINISHED` →
   `RUN_FINISHED` 或 `RUN_ERROR`；`RUN_FINISHED` 的 `outcome` 为判别联合：省略（旧生产者）、
   `{type:"success"}`、或 `{type:"interrupt", interrupts:[...]}`（非空数组表示暂停等人工输入），客户端以
   新 run 的 `RunAgentInput.resume` 数组逐项恢复。状态采用快照–增量：`STATE_SNAPSHOT` **整体替换**
   （消费者 MUST 用 snapshot 覆盖、不得合并），`STATE_DELTA` 为 **RFC 6902 JSON Patch**（原子应用），
   `MESSAGES_SNAPSHOT` 为完整消息集。安全说明原文要点：状态事件是「对应用状态的远程写入」，
   应用 MUST 在渲染/执行/授权前校验读出的值；生产者 SHOULD NOT 把密钥放进状态。
   → 本仓映射：`renderPortalPage` 的 CSP `default-src 'none'` 与 `validateComponent` 的闭合校验就是
   「读状态先校验」的服务端版本；`applyApproval` 的 `replay: true` 对应 `resume` 重投的幂等；AG-UI
   事件传输与 interrupt 封包留作下一片。
2. **A2UI v0.9.1**（<https://a2ui.org/>、<https://a2ui.zhcn.dev/guides/renderer-development>）：
   Google 发起、Apache 2.0 的声明式 Agent→UI 协议，把「安全地跨信任边界发送丰富 UI」定义为：JSONL 消息
   （`surfaceUpdate` / `dataModelUpdate` / `beginRendering` / `deleteSurface`，客户端到代理为
   `userAction`），组件以**扁平邻接表** `{id, component}` 数组传输、父引用用 `children.explicitList` /
   `child`、数据绑定用 `{"path":"/json/pointer"}` 与 `literal*`，渲染器只允许目录内组件、未知组件可
   上报 `error` 消息；`beginRendering` 显式信号避免半成品闪烁。→ 本仓的扁平 `TreeNode`（`kind`/
   `props`/`children`）与闭合目录同构，拒绝类型 `unknown-kind` / `unexpected-prop` / `bad-enum` 即 A2UI
   「catalog 外组件拒绝」的静态化版本。
3. **OpenUI Lang / thesysdev/openui**：行式赋值语言（`identifier = Expression`，`root = ...` 先行，
   位置参数按组件 Zod 契约顺序映射，允许前向引用，流式优先：流中未解析引用不是错误，流结束后判合法），
   组件目录同时生成系统提示词与 JSON schema；官方基准称比等效 JSON 省最多 **67%** token；未知组件 /
   缺参 / 多参以可纠正错误返回模型。→ 本仓对应：目录即提示词边界；`validateComponent` 一次收集全部
   拒绝（而非首个错误短路），等价于「一轮反馈修完」的 correctable 语义。
4. **MCP Apps（SEP-1865，Final）**：`ui://` 资源 + 工具描述 `_meta.ui.resourceUri`，宿主在权限受限的
   **沙箱 iframe** 中渲染，默认拒绝的 CSP，UI↔宿主经 `postMessage` 上的 JSON-RPC（`ui/initialize` 等）。
   → 本仓的静态页 `/portal` 与后续 iframe/嵌入面沿用「无脚本、默认拒绝 CSP、资源与数据分离」。
5. **诚实边界**：以上四者为协议/规范参照，不是门户 UI 的评测榜单；E6 的三条判据由本仓测试给出，
   本轮不宣称门户 UI 已达外部 SOTA。

---

## 17. 第 175 轮落地：`cortex-playground` 首片（E6 闭合）

1. **新包 `packages/cortex-playground`**（43 测试 / 4 文件，`src/` 四模块逐文件 **100%×4**，`index.ts`
   记为 nothing-to-execute）：依赖仅 `@agentix-e/cortex-core`（签名/规范 JSON 来自内核本体子路径）。
2. **闭合组件目录**（`src/components.ts`）：四种组件 `panel`（title + 子节点）、`metric`（label/value）、
   `badge`（text/tone ∈ product｜instrument｜blocked｜gap）、`action`（id/label/enabled）；所有 prop 必填。
   `validateComponent` 一次收集全部拒绝，封闭 10 类：`not-an-object` / `unknown-kind` / `unexpected-prop` /
   `missing-prop` / `bad-prop-type` / `unsafe-text`（值含 `<` `>`）/ `bad-enum` / `children-not-allowed` /
   `too-deep`（4 层）/ `too-many-nodes`（64 节点）；`renderComponent` 失败时不产出任何 HTML，成功时输出
   无脚本 HTML 且每次插值经 `escapeHtml`；`renderPortalPage` 生成独立 `<!doctype html>` 页面，
   CSP `default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'`，任一 tile
   过不了目录校验即抛错拒绝整页（不绕开拒绝继续打印）。
3. **能力地图即台账投影**（`src/capability-map.ts`）：`capabilityTile` 把
   `docs/PRODUCT-CAPABILITY-LEDGER.md` 一行复制为一个 tile（`id=cap-<index>`、label=capability、
   state/gated 取状态单元格、checks 取四列 ✓、site 取行尾）；`capabilityMapComponent` 组合为
   `panel`+`badge` 树；`capability-map.test.ts` 解析已提交的 **44 行** 台账并逐 tile 逐字段核对相等；
   未知状态单元格抛错。
4. **审批令牌幂等**（`src/approval.ts`）：`APPROVAL_KIND = "approval"` 域标签；`signApproval` 校验后以
   `signEvidence`（HMAC-SHA256 over `canonicalJson`）密封；`verifyApprovalToken` 先形状后签名，问题封闭
   5 类（`malformed` / `missing-field` / `bad-decision` / `bad-signature` / `conflict`）；
   `applyApproval(state, token, key)` 返回新冻结 state，同一载荷摘要重放返回 `replay:true` 与原 state
   对象引用，同 id 不同载荷拒绝 `conflict`；`EMPTY_APPROVAL_STATE` 冻结常驻。
5. **可运行门户页**：`tools/playground-page.mjs [--out FILE]` 读台账渲染能力地图静态页（44 个 badge）；
   `tools/__tests__/test_playground_page.py` 2 项（44 badge = 44 行、`--out` 写文件、缺参数 exit 2）。
6. **工具链接入**：`tools/install-smoke.mjs` 包清单加入 `cortex-playground`；`pnpm-lock.yaml` 增
   importer 块；`tools/coverage-per-file-baseline.json` 增 `index.ts` nothing-to-execute 豁免；
   导出普查新增 `playground-surface` 组（34 符号）并重建基线。
7. **验收面**：摄取包 139 测试 / 15 文件不变、core 114 文件 / 2,731 测试不变；`cortex-playground`
   **43 测试 / 4 文件**（components 18、capability-map 6、approval 16、portal 3），四模块 **100×4**；
   `manual:check` **11 页 / 92 例**（第 11 页为 playground README）、19 个已知说明符；
   `install-smoke` **7 包 / 1,161 文件 / 5,166 KiB**（playground 18 文件 24 KiB）；覆盖率门
   **354 文件 × 4 维**（26 exempt，0 ratcheted）；导出普查 **1,222 孤儿 / 33 组**
   （exports 2,811、withCaller 1,589、referencedLocally 1,019、unreferenced 203）；`test:tools`
   4,641 → **4,643 passed**；全仓 `pnpm check` exit 0。
8. **未做（下一步）**：AG-UI 事件传输与 interrupt 恢复、上传门户（接 `cortex-ingestion` 六门读数）、
   知识问答、本体推理视图、记忆卡片与双端存储协同、HITL 审批队列 UI；LLM 提议器；PDF 起步的解码器宽度；
   ERA-SHACL 真实数据对照。

---

## 18. 第 176 轮外部调研：AG-UI interrupt 契约与 Readability 正文提取

1. **AG-UI 1.0 interrupts**（docs.ag-ui.com/concepts/interrupts，本轮检索复核）：
   - `Interrupt = { id, reason, message?, toolCallId?, responseSchema?, expiresAt?, metadata?,
     subagentRunId? }`；`reason` 分类：`tool_call`（须带 `toolCallId`）、`input_required`（宜带
     `responseSchema`）、`confirmation`（自由是/否）、`<framework>:<name>`（自定义）、`core:*`
     （规范保留）。
   - `RUN_FINISHED.outcome` 为判别联合：省略（旧生产者，按成功读）/ `{type:"success"}` /
     `{type:"interrupt", interrupts:[...]}`（非空）；错误只走 `RUN_ERROR`，outcome 无 error 分支。
   - `resume` 条目：`{interruptId, status:"resolved"|"cancelled", payload?, metadata?}`；拒绝写在
     `payload` 里（`{approved:false}`），`cancelled` 不带 payload。
   - **八条契约规则**：① 同一 `threadId`；② `resume[].interruptId` 必须关联上一轮终态的某个
     interrupt id（`parentRunId` 与中断无关）；③ 单次 `resume` 必须覆盖全部未决 interrupt，不支持
     部分恢复；④ 有未决 interrupt 的线程，新输入必须带 `resume`，否则 `RUN_ERROR`；⑤ 同
     `(threadId, interruptId, status, payload)` 重放必须幂等；⑥ 声明 `responseSchema` 时校验 payload，
     不符发 `RUN_ERROR`；⑦ 超过 `expiresAt` 的 resume 发 `RUN_ERROR`；⑧ 缺失/非法一律 `RUN_ERROR`，
     不得静默失败。
   - **中断边界的状态**：发出带 interrupt 的 `RUN_FINISHED` 之前，必须经 `STATE_SNAPSHOT`（与
     `MESSAGES_SNAPSHOT`）发出恢复所需状态，使「重放式」与「检查点式」恢复可观察行为一致。
2. **Mozilla Readability / 正文提取**（github.com/mozilla/readability，Apache 2.0；readability-lxml
   与 trafilatura 的实践笔记）：
   - 算法核心是**打分选正文容器**：段落分 `1 + 逗号数 + min(长度/100, 3)`、祖先按标签与 class/id
     关键词加减、`article`/`main` 加权、乘 `(1 − 链接密度)`；清理 `nav`/`aside`/`footer`/`form`/
     `script`/`style`/隐藏元素；短于阈值不计分（中文按 2 倍字符计）。
   - 官方安全提示：Readability 输出**不做消毒**，对不可信输入须另配 DOMPurify 与 CSP；这意味着
     「正文提取」在领域里被承认为语义选择而非解码事实。
   - 已知坑：中文段落过不了 25 字门槛；隐藏元素只能在活 DOM 判断；短正文/多表格页最高分落进
     `<td>`；评论区可能被 class 关键词误删。
3. **边界与取舍**：Readability 属于「哪些块算正文」的**判断**，与 `cortex-ingestion`「解码器不判定
   语义、不清理值」的原则冲突，因此 **不在解码器内做正文提取**。`html` 解码器的职责止于：忠实切出
   最内层块、保留原始内部标记作为 `span` 可寻址证据、以 `tag`/`level` 标注标签；`visibleText` 是显式
   的第二层（去标签、解实体），正文选择留给门户或宿主策略（它能看到标签与文字密度，也能把规则写成
   可审计的一步）。`script`/`style` 跳过是因为其内容不是读者可见文本，不是内容打分。
4. **诚实边界**：以上为协议规范与开源实现参照，不是门户 UI 榜单；本轮新增能力由本仓测试度量
   （`agui.test.ts` 16 项、`html.test.ts` 7 项、`tsv.test.ts` 3 项），不宣称门户交互达外部 SOTA。

---

## 19. 第 176 轮落地：AG-UI run 面 + `tsv` / `html` 解码器

1. **`cortex-playground/src/agui.ts`**（新增，五模块中第 5 个可执行文件，100×4）：
   - `applyJsonPatch(document, operations)`：RFC 6902 `add`/`replace`/`remove` 原子应用（不修改输入，
     失败返回首个具名问题），严格数组下标（`-` 仅 `add` 追加）、`~0`/`~1` 指针转义、空指针替换整文档；
     问题封闭 5 类：`bad-op` / `bad-path` / `not-found` / `bad-index` / `out-of-range`。
   - `foldRun(events)`：起点必须 `RUN_STARTED`（非空 threadId/runId）；步骤成对且一次一个；
     `STATE_SNAPSHOT` 整体替换状态、`MESSAGES_SNAPSHOT` 整体替换消息（不合并）；`STATE_DELTA` 走
     `applyJsonPatch`；终态唯一且必须在最后，`RUN_FINISHED` 须与起点同名；interrupt 终态要求非空且
     id 唯一的 `interrupts`，并要求此前出现过 `STATE_SNAPSHOT`。问题封闭 8 类：`not-an-array` /
     `empty-run` / `bad-event` / `run-order` / `step-order` / `bad-patch` / `bad-interrupt` /
     `after-terminal`，附带事件下标。`interruptsOf(folded)` 取出未决中断（非暂停返回空冻结数组）。
   - `approvalInterrupt(prompt, {expiresAt?})`：`reason = "cortex:approval"`，`message` 含变更集前 12 位
     hex 与原因，`metadata.changeSetHash`，`responseSchema = {type:object, properties:{approved:boolean},
     required:[approved]}`；空 id / 空哈希抛错。`pauseForApproval({threadId, runId, state, prompt,
     expiresAt?})` 产出 `[RUN_STARTED, STATE_SNAPSHOT, RUN_FINISHED(interrupt)]`，可被 `foldRun` 原样接收。
   - `validateResume(input, paused, nowIso)`：按八条契约规则逐条校验（同线程、非空 resume、条目形状、
     id 关联、不重复、`cancelled` 无 payload、`resolved` 必须 `{approved: boolean}`、`expiresAt` 到点或
     无法解析即过期、全部未决中断须被覆盖），问题封闭 11 类（`not-an-input` / `not-paused` /
     `wrong-thread` / `missing-resume` / `bad-entry` / `unknown-interrupt` / `duplicate-interrupt` /
     `unexpected-payload` / `bad-payload` / `expired` / `uncovered-interrupt`）。
     `resumeDecision(entry)` 把 `approved` 映射为 `approve`/`deny`，`cancelled` 为 `undefined`；协议层
     不持有签名密钥，调用方再以 `signApproval` + `applyApproval` 落账。
   - 新增测试 `agui.test.ts` **16 项**（JSON Patch 4、run 折叠 4、审批中断 2、resume 校验 6）。
2. **`cortex-ingestion` 解码器宽度 4 → 6**：
   - `src/adapters/structured/delimited.ts`：`parseDelimitedLine(line, delimiter)`、`sniffDelimited(text,
     delimiter)` 与工厂 `createDelimitedAdapter({formatId, delimiter, extensions})`；`csv.ts` 改为一行
     声明，`tsv.ts` 新增（`.tsv`/`.tab`，制表符）；行规则、拒绝文案与 `csv` 完全一致，避免双实现漂移。
   - `src/adapters/text/html.ts`：最内层块元素（h1–h6、p、li、pre、blockquote、figcaption、dt、dd、td、
     th、caption、summary 与 div/section/article/main/header/footer/nav/aside）经逐字符标签扫描（尊重
     引号内 `>`）；块内无子块且 `trim` 非空才产出 chunk，`text` 为 span 命中的原始内部标记（保持
     「text 等于 span 切片」不变量），label 为 `{tag}`（标题加 `level`）；跳过注释/声明/处理指令与
     `script`/`style` 体；空输入、无块内容、未闭合/错配/未终止标签均以 `empty` 或 `decode-failed`（带
     标签名或码点位置）拒绝。`visibleText(markup)` 独立导出：去标签/注释、解命名与数字实体、越界/
     代理区/非有限数字实体原样保留、裸 `<` 保留。
   - `registry/builtin.ts` 六适配器；`src/index.ts` 导出 `tsvAdapter`、`htmlAdapter`、`visibleText`；
     `contracts.ts` 的格式注释同步。新增测试 `html.test.ts` 7 项、`tsv.test.ts` 3 项。
3. **文档**：`cortex` 英文设计稿头部状态、§4 六格式表、新增 §7.2（run 面）、§9/§10 更新；根 README 与两包
   README 增 AG-UI / 可见文本示例（可编译）；`cortex-docs` 本文件 §3/头部/§18/§19、`03`、`04 §236.376`、
   `07 §73`、`10 §34`。
4. **验证面**：`cortex-playground` **59 测试 / 5 文件**（agui 16、approval 16、capability-map 6、
   components 18、portal 3），五模块 **100×4**；`cortex-ingestion` **149 测试 / 17 文件**（新增 10 项），
   全部可执行文件 **100×4**；`manual:check` **11 页 / 94 例**、19 个已知说明符；`install-smoke` **7 包 /
   1,173 文件 / 5,198 KiB**；覆盖率门 **358 文件 × 4 维**（26 exempt，0 ratcheted）；导出普查
   **1,256 孤儿 / 33 组**；`test:tools` 4,643 passed / 50 skipped / 331 subtests。
5. **未做（下一步）**：AG-UI 传输（HTTP/SSE）、审批队列 UI、上传门户（接 `cortex-ingestion` 六门读数）、
   知识问答、本体推理视图、记忆卡片与双端协同；LLM 提议器；PDF 起步的解码器宽度（PDF/DOCX/XLSX/Parquet
   /SQL DDL/DSN/Wiki/CodeGraph/计划轨迹）；ERA-SHACL 真实数据对照。

---

## 20. 第 177 轮外部调研：CSP 哈希源与浏览器本地解码

1. **CSP 哈希源规则**（content-security-policy.com/hash、centralcsp.com 哈希与 nonce 文档）：
   - 摘要覆盖 `<script>` 与 `</script>` 之间的**精确 UTF-8 文本**（不含标签、不含尾随换行），**空白与换行
     都计入**，值用 **base64**（不是 hex）；算法 `sha256`/`sha384`/`sha512`，写作 `'sha256-…'` 带单引号。
   - 同一指令里出现哈希或 nonce 时 `'unsafe-inline'` 被忽略；`'unsafe-hashes'` 会放宽到内联事件处理器与
     `style=` 属性，属风险用法，不用。
   - **静态内联代码适合构建期哈希**（无需逐响应 nonce，静态托管与缓存页均有效），且必须对**最终压缩后
     的字节**计算——任何重排版都会使哈希失效。这正是本轮由构建工具在嵌入的同时吐出摘要的原因。
   - 外部脚本的哈希要与 `integrity`（SRI）配合才生效，与本页的内联场景不同。
2. **浏览器文件读取与本地优先**（MDN File API、File System Access API / OPFS、pprmnt 案例）：
   - `<input type="file">` 给出 `FileList`；`File.name`（仅文件名）、`size`、`type`；读取用
     `File.arrayBuffer()` / `text()` / `stream()`；OPFS 提供源私有的持久化句柄（可在 Worker 中同步访问），
     Chrome 另有 `showOpenFilePicker` 等扩展。
   - 本地解码的隐私论证（pprmnt：浏览器内转码、文件不出机器）：本页把这条论证做成结构约束——CSP 的
     `default-src 'none'` 不提供任何 `connect-src`/`form-action`，页面没有任何把文件送出去的通路。
   - 已知界限：File API 的 `type` 只是提示、不可信，格式判定仍走 `cortex-ingestion` 的检测器置信度
     （扩展名 `.95`、内容探测 `.6–.8`），与 Node 路径同一条 `ingest`。
3. **诚实边界**：以上是安全规范与平台 API 参照，不是门户 UI 榜单；本轮新增能力由本仓测试度量
   （`upload.test.ts` 13 项、`test_playground_app.py` 3 项，含在假 DOM 中真实执行打包后的脚本）。

---

## 21. 第 177 轮落地：上传读数面 + 单文件交互式门户应用

1. **`cortex-playground/src/upload.ts`**（新增第 6 个可执行模块，100×4，13 项测试）：
   - `readUpload(fileName, bytes)`：把字节交给 `cortex-ingestion` 的 `ingest`（内置注册表、`readSource`
     端口返回字节）。`ok` 结果为扁平读数：`formatId` / `formatVersion` / `sourceHash` / `chunks` /
     `anchors` / `kinds`（块类型计数，按 SPI 顺序）/ 可选 `table`（`rows`、`columns`、`columnKinds` 按目录
     顺序）/ `refusals`；失败结果为 `{ ok:false, fileName, refusals }`。空文件名或非 `Uint8Array` 抛错；
     数据层失败一律是读数，不是异常。
   - `uploadComponent(reading)`：闭合组件树（度量 `format`/`chunks`/`anchors`/`table rows`/`table columns`，
     徽章 `block ×1`、`numeric column ×2`、`refused: decode-failed`、`no refusals`）。**块文本永不进树**：
     只出现计数、内置格式 id 与封闭词表的拒绝原因，所以上传文件的内容无法变成标记。
   - `renderUploadPage(reading)`（在 `portal.ts`，复用同一 CSS `PORTAL_STYLE` 与同一拒绝型 CSP）：拒绝对
     手写读数渲染并抛错；文件名在标题与 `.pg-file` 中经 `escapeHtml`。
2. **`cortex-playground` 接入 `cortex-ingestion`**：`package.json` workspace 依赖、`tsconfig.json` references、
   `pnpm-lock.yaml` importer、`node_modules` 符号链接；`index.ts` 导出 `readUpload` / `uploadComponent` /
   `renderUploadPage` / `PORTAL_STYLE` 与六个类型。
3. **`tools/playground-app.mjs`**（新增）：`node tools/playground-app.mjs [--out FILE]` 产出单文件应用：
   - 能力地图由台账经 `capabilityTiles` + `renderComponent(capabilityMapComponent)` 服务端预渲染（44 徽章，
     无脚本也能读）；样式用 `PORTAL_STYLE` 再追加应用段。
   - 客户端脚本源 = 包的已编译模块经 esbuild 打浏览器 IIFE（minify、无 `node:` 说明符、约 38 KB、内联）；
     CSP = `default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-<base64 摘要>'; base-uri
     'none'; form-action 'none'`；工具拒绝含 `</script` 的包。
   - 上传卡：`input type=file` → `file.arrayBuffer()` → `readUpload` → `renderComponent(uploadComponent)`
     写入 `#upload-result`；审批卡：Approve/Deny 按钮跑 `pauseForApproval` → `foldRun` →
     `validateResume` → `resumeDecision` → `signApproval` → `applyApproval` 两次，显示
     `decision: approve|deny` 与 `replay: true`。页面明示演示密钥在页内，部署应在宿主签名。
4. **测试**：`tools/__tests__/test_playground_app.py` 3 项——校验 CSP 哈希等于脚本 base64(SHA-256)、44 徽章、
   无 `src=`/`href=`、脚本无 `node:`；用 `vm` + 假 DOM 真实执行打包脚本（上传 markdown 出 `Extraction` 面板；
   Approve/Deny 各出对应 decision 且 `replay: true`）；`--out` 缺值 exit 2。
5. **文档与门禁**：`cortex` 英文设计稿头部 / §7.3 / §9 / §10、根 README、playground README（+1 可编译示例）、
   导出普查基线重建 1,263 孤儿 / 33 组、`test_card_vault_vectors` 示例数 95；`cortex-docs` 本文件、`03`、
   `04 §236.377`、`07 §74`、`10 §35`。
6. **未做（下一步）**：AG-UI HTTP/SSE 传输与审批队列持久化；知识问答与本体推理视图；记忆卡片与双端存储
   协同（OPFS/IndexedDB 接 `cortex-memory`）；`cortex-playground` 的 PDF/DOCX/XLSX 解码器宽度；LLM 提议器；
   ERA-SHACL 真实数据对照。

---

## 22. 第 178 轮外部调研：AG-UI HTTP+SSE 绑定、持久 HITL 审批与摄取格式宽度

1. **AG-UI 1.0 HTTP + Server-Sent Events 绑定**（docs.ag-ui.com/spec/1.0/basic/transports/http-sse 与 draft transports）：
   - 请求：`POST` 到 agent 端点，body 为单个 `RunAgentInput` JSON（UTF-8，`Content-Type: application/json`），
     客户端带 `Accept: text/event-stream`。
   - 响应：`200` + `Content-Type: text/event-stream`；每个 SSE 事件的 `data` 载荷恰好是**一个**协议事件
     JSON 对象（绝不多个、绝不碎片）；多行 `data:` 按 SSE 规则拼接；生产者以 LF（`
`）分帧。
   - 消费者必须忽略 `event:` / `id:` / `retry:` 字段并容忍 `: keep-alive` 注释；一次 POST 一个请求；生产者
     可在最后一个 run 的终态事件后关闭响应体；响应可因回放线程历史携带多个 run。
   - 错误：run 开始前的拒绝（坏 JSON、校验失败、鉴权失败）是 HTTP 错误状态、无事件流；流打开后的失败走流内
     `RUN_ERROR`，消费者不得从 `200` 推断成功。
   - **无流恢复**：绑定不使用 SSE `Last-Event-ID`；断流即截断，重跑是新 run、新 `runId`，由消费者的输入携带
     其保留的状态。
2. **持久 HITL 审批模式**（LangGraph interrupts 与 durable execution 文档）：
   - `interrupt()` 在节点内挂起执行，检查点按 `thread_id` 保存图状态；恢复用同线程 `Command(resume=…)`；
     恢复时**节点从头重跑**（不是从 `interrupt()` 那一行继续），因此副作用必须幂等或包进可恢复任务。
   - 持久执行指南：工作流中断/故障后从检查点重放，非确定性与副作用包进任务并靠幂等键避免重复。
   - 映射到本仓：队列文件即检查点，`interruptId` 即线程指针，重复决策是 `replay` 而非第二条记录；
     「先落盘再发响应」保证崩溃后的重试是重放而非二次落账。
3. **摄取竞品格式宽度（第 2 / 11 条对比基线）**：
   - Unstructured Pipelines（docs.unstructured.io/platform/supported-file-types）：按扩展名 40+（abw/bmp/csv/
     dbf/dif/doc/docx/eml/epub/heic/html/md/msg/odt/org/pdf/png/ppt/pptx/rst/rtf/tif/xls/xlsx/xml 等；音视频
     另列于 SaaS Multimedia）。
   - Docling（docling.ai/formats、supported_formats.md）：PDF、DOCX/DOC、PPTX/PPT、XLSX/XLS、Markdown、
     HTML/XHTML、AsciiDoc、LaTeX、EPUB、CSV、图片、EML/MSG、WebVTT、iCalendar、音频/视频（ASR 扩展）、
     领域 XML（JATS/USPTO/XBRL）等。
   - Apache Tika 为 1,000+ 解析器级覆盖（媒体与文档全家桶）；本仓内置 8 种零依赖解码器 + SPI 注入；
     诚实结论：**宽度仍非 SOTA**；最快路径仍为 PDF 起步（§3 列表：PDF → DOCX → XLSX → Parquet → SQL DDL →
     DSN → Wiki → CodeGraph → 计划轨迹）。
4. **XML / EML 规范边界**：XML 1.0 良构性（单一根、匹配标签、注释 `<!-- -->`、CDATA `<![CDATA[ ]]>`、处理
   指令 `<? ?>`、`<!DOCTYPE>` 内部子集）——本轮只做**元素结构与标记终止**校验，不解析属性/实体/命名空间、
   不展开混合内容文本、不做 DTD/外部实体访问（同时避免 XXE）；RFC 5322 头部折叠（续行以空白开头）；
   RFC 2046 multipart boundary（preamble、`--boundary`、`--boundary--`、epilogue）；RFC 2045 CTE：仅身份
   编码（7bit/8bit/binary/缺省）解码，quoted-printable/base64 以具名拒绝声明，保持 `text = span 切片` 不变量。
5. **诚实边界**：以上为协议/规范与竞品文档参照，非榜单成绩；新增能力由本仓测试度量（本轮新增 55 项 vitest
   测试 + `queue.test.ts` / `store.test.ts` / `server.test.ts` / `xml.test.ts` / `eml.test.ts` 与 3 项 pytest）。

---

## 23. 第 178 轮落地：持久审批队列 + HTTP/SSE 门户服务 + `xml` / `eml` 解码器

1. **`cortex-playground/src/queue.ts`（新增，第 7 个可执行模块，100×4，24 项测试）**：
   - 冻结 `ApprovalQueue`（`version: 1`、`entries`、`state`）+ `emptyQueue` + `pendingApprovals`。
   - `enqueueApproval(queue, ask)`：校验必填非空字段、`changeSetHash` 64 位小写 hex、`expiresAt` 可解析为
     时刻、`interruptId` 唯一；追加冻结 pending 条目；问题 `missing-field` / `bad-field` /
     `duplicate-interrupt`。
   - `resolveApproval(queue, resolution, key)`：校验 → `signApproval` → `applyApproval` → 条目转 `resolved`
     并记 `decision` / `resolvedAt`；同决策重放返回 `replay: true` 且**同一 queue 对象**；反向决策
     `decision-conflict`；既有 applied 记录载荷不同 `approval-conflict`。
   - `parseQueue` / `serialiseQueue`：坏版本/坏条目/坏状态记录按索引具名抛错（不把损坏文件读成空队列）。
2. **`cortex-playground/src/node/`（`./node` 子路径，第 8–9 个可执行模块，100×4）**：
   - `store.ts`：`openQueueFile(path)` 缺文件读为空队列；写入走 `<file>.tmp` + `renameSync` 原子替换；创建
     父目录；5 项测试。
   - `server.ts`：`createPlaygroundHandler({tiles, approvalKey, store, now?})` 与
     `startPlaygroundServer(options)`（默认端口 0 / 127.0.0.1，返回 `{url, port, close}`）。路由：`GET /`
     （能力地图页）、`GET /api/capabilities`、`POST /api/upload?name=`（`readUpload` 读数）、
     `GET /api/approvals`、`POST /api/approvals`（入队 + 落盘 + `pauseForApproval` 三事件 SSE）、
     `POST /api/approvals/:id/decisions`（pending 先 `validateResume`，过期 410；`resolveApproval` 封签落账后
     发新 run SSE：`RUN_STARTED` / `STEP_STARTED` / `STEP_FINISHED` / `STATE_SNAPSHOT{decision,replay,applied}`
     / `RUN_FINISHED(success)`，`runId = <runId>-resume`；resolved 条目跳过过期门以保重放幂等，反向决策 409）。
     SSE 帧 `data: <json>

`、LF 分帧；请求体上限 `MAX_BODY_BYTES`（1 MiB → 413）；坏 JSON/字段 → 400 JSON
     无流；队列文件损坏 → 500；导出 `resumeRefusalStatus(kind)`（expired→410，其余→400）。13 项测试。
   - `index.ts` barrel；`package.json` 增 `./node` exports；根入口保持可移植（`tools/entry-guard.mjs` 新增
     `packages/cortex-playground` 计划：根 `src/index.ts` portable、`src/node/index.ts` 为 control 期望
     `node:http`）。
3. **`tools/playground-server.mjs`（新增）**：`node tools/playground-server.mjs [--port N] [--queue FILE]`：
   读台账 44 行 → `capabilityTiles`；默认队列 `.cortex-playground/queue.json`（`.gitignore` 已列）；签名密钥取
   `CORTEX_APPROVAL_KEY`（缺省为横幅明示的演示密钥）；打印 `playground listening on http://127.0.0.1:PORT`，
   处理 SIGINT/SIGTERM；参数错误 exit 2。`tools/__tests__/test_playground_server.py` 3 项：真实监听 socket
   上校验 44 tiles、SSE 事件、**进程重启后队列仍在并可决策/重放**、默认队列路径位于 cwd 下、坏参数 exit 2。
4. **`cortex-ingestion` 解码器 6 → 8（全部 100×4）**：
   - `src/text/markup.ts`：抽出 `codePointIndex` / `findTagEnd` 供 `html` 与 `xml` 共用（html.ts 改为导入）。
   - `src/adapters/structured/xml.ts`：`.xml` 扩展 0.95、`<?xml` 探测 0.85；叶子元素成 `block` 块（原始内部
     文本保持 span 不变量），标签 `{tag, path}`（如 `catalog/book/title`）；单一根、匹配闭合、终止注释/
     CDATA/PI/声明（含内部 DTD 子集引号处理）；根外文本/多根/未闭合/错配/未终止/非法标记均具名拒绝；
     CDATA 文本保留在块文本内（证据可重读）；不解析属性/实体/命名空间，不输出混合内容松散文本，不做外部实体。
   - `src/adapters/structured/eml.ts`：`.eml` 扩展 0.95、内容探测「≥2 个已知 RFC 5322 头」0.78；头部折叠与
     重复头合并（`, `）；`headers` 块（`role: headers`）+ 每个 `text/plain` / `text/html` 部分一块
     （`role: body` + `contentType`，multipart 加 `part`）；multipart 一层（引号/裸 boundary、preamble/epilogue
     忽略）；仅身份 CTE（7bit/8bit/binary/缺省），quoted-printable/base64、非文本部分、缺/错 boundary、坏头行
     均具名拒绝（带 part 序号与全局行号）；XML 6 项、EML 7 项。
5. **文档与门禁**：`cortex` 英文设计稿 §4 / §7.3 / §7.4 / §9（新增 E7）/ §10、根 README、两个包 README
   （+2 可编译示例）；`cortex-docs` 本文件、`03`、`04 §236.378`、`07 §75`、`10 §36`；`test_card_vault_vectors`
   示例数 97；覆盖率基线 exempt 增 `cortex-playground/src/node/index.ts`（barrel，nothing-to-execute）；导出普查
   基线重建 1,264 孤儿 / 33 组。
6. **未做（下一步）**：知识问答与本体推理视图；记忆卡片与双端存储协同（OPFS/IndexedDB 接 `cortex-memory`）；
   浏览器端队列持久化与双端同步；路由认证/租户隔离；PDF 起步的解码器宽度；LLM 提议器；ERA-SHACL 真实数据对照。

---

## 24. 第 179 轮外部调研：CRDT 双端同步、墓碑与 DOCX/OOXML 容器

1. **状态型 CRDT（state-based CRDT / CvRDT）**：Shapiro, Preguiça, Baquero, Zawirski《Conflict-Free
   Replicated Data Types》（SSS 2011；INRIA RR-7687）给出 join-semilattice 判据：副本状态两两合并**交换、
   结合、幂等**，无需协调即可收敛。本轮卡片副本合并直接以该判据设计：`mergeCardReplicas` 的每张卡以
   `canonicalContent` 判定可见内容是否一致，一致时 `joinMeta` 取逐 `replica` 最大计数（`seen` 的逐键 max = join）
   并保留较大 `(counter, replica)` 章，保证合并对称且重复合并幂等。
2. **版本向量（version vectors）**：Parker et al.《Detection of Mutual Inconsistency in Distributed Systems》
   （IEEE TSE 1983）；Baquero & Moura 的 *version vector* 概要（crdt.tech glossary）。本轮用
   `seen: Record<replica, counter>` 作因果历史：`dominates(a, b)` 要求所有条目 ≥ 且至少一项 >，严格支配才判
   一侧更新；完全相等再退到全序 `(counter, replica)` 字典序，相等再按 canonical JSON 字典序
   （`content-order`），使并发冲突有确定赢家、两侧合并结果字节一致。
3. **Remove-wins / tombstone**：集合 CRDT 的 remove-wins 语义（Shapiro 2011 §3；crdt.tech *OR-Set* /
   *tombstone*）。本轮遗忘即写入 `deleted: true, text: '', tags: []` 墓碑并保留 `createdAt`，bump 计数与
   `seen`；并发「编辑 vs 遗忘」冲突由墓碑胜（`delete-wins`），重复遗忘为幂等重放（返回同一对象）。
4. **Local-first 与同步引擎**：Kleppmann et al.《Local-first software: you own your data, in spite of the
   cloud》（Onward! 2019）与 *Automerge*（Kleppmann & Beresford, PaPoC 2018 / MOBIUKS 2018）确立「多副本 +
   最终收敛 + 可离线」的产品模型；本轮只做**两台副本**（浏览器 + 服务器）之间交换完整快照的最小同步原语：
   `POST /api/cards/sync` 一次请求完成双侧合并，响应带 `appliedToLocal` / `appliedToRemote` / `inSync` /
   `conflicts` 的确定性报告，两个方向以同一函数结算。
5. **RFC 1951 raw DEFLATE 与 ZIP 容器**：RFC 1951（zlib 压缩格式）定义 stored / fixed-Huffman /
   dynamic-Huffman 三类块、长度/距离码表与码长表；PKWARE APPNOTE（ZIP 格式）定义本地文件头 ↔ 中央目录 ↔
   EOCD 结构、压缩方法 0/8、单盘与非 ZIP64 限制。OOXML（ECMA-376 Part 4）把 DOCX 定义为 ZIP 包，正文在
   `word/document.xml`，段落 `w:p`、文本 `w:t`、制表 `w:tab`、换行 `w:br` / `w:cr`、XML 预定义五实体。
   本轮以纯函数实现 inflate 与 ZIP 读（不引 `node:zlib`、不依赖 Node，浏览器同构），仅读 `word/document.xml`，
   不解析样式/批注/页眉页脚/修订删除。
6. **竞品格式宽度（仍非 SOTA）**：Unstructured（40+ 扩展名，含 PDF/DOCX/XLSX/PPTX/EML/MSG/EPUB/图像),
   Docling（PDF/DOCX/PPTX/XLSX/HTML/Markdown/AsciiDoc + 版面/表格/公式识别），Apache Tika（1,000+ 媒体
   类型）。本轮内置 9 种（+`docx`），仍只是竞品宽度的零头；最快最低成本的宽度路径不变：**PDF → DOCX（已落）
   → XLSX → Parquet → SQL DDL → DSN → Wiki → CodeGraph → 计划轨迹**。
7. **诚实边界**：以上为协议/规范与竞品文档参照，非榜单成绩；CRDT 性质（交换/结合/幂等、remove-wins、
   冲突确定性）由本仓测试逐条度量，DOCX 互操作由 Python 标准库 `zipfile` 生成的真实包度量。

---

## 25. 第 179 轮落地：记忆卡片 + 双端同步（CRDT 合并、remove-wins 墓碑、卡片路由）+ `docx` 解码器

1. **`cortex-playground/src/cards.ts`（新增，纯模块，100×4，20 项测试）**：
   - 契约：`CARD_REPLICA_VERSION = 1`；`CardStamp {counter, replica}`、`CardSeen = Record<replica, counter>`、
     `MemoryCard {id, text, tags, createdAt, updatedAt, deleted, stamp, seen}`、`CardReplica {version, replica,
     cards}`；`emptyCardReplica(replica)` 拒不合 `^[A-Za-z0-9][A-Za-z0-9._:-]*$` 的副本名。
   - 写入：`putCard(replica, draft, at)` 校验 id/text/tags/at 与意外字段、重复 tag、空 tag，保留 `createdAt`，
     下一计数 = max(全部 stamp 与 seen) + 1，写入 `seen[replica.replica]`；`forgetCard(replica, id, at)` 写墓碑，
     未知 id `unknown-card`、无效参数 400 具名；重复遗忘返回同一 `replica` 对象的 `replay: true`。
   - 序列化：`serialiseCardReplica` 稳定 JSON（`seen` 键排序、末尾换行）；`parseCardReplica` /
     `parseCardReplicaText` 逐字段逐 `card N` 具名抛错（坏版本、坏 JSON、stamp 非正计数/意外字段、seen 非法键
     或 0、重复 id、墓碑仍带文本或标签、tags 形状等），读入按 id 排序。
   - 合并：`mergeCardReplicas(local, remote)` 拒绝同名副本；单侧卡计入 `appliedToLocal` / `appliedToRemote`；
     内容一致进 `inSync` 并用 `joinMeta` 合并 `seen`/`stamp`；`seen` 严格支配判侧向；否则冲突按
     `ConflictResolution = 'delete-wins' | 'newer-stamp' | 'content-order'` 结算（都删同样走全序），报告
     `{appliedToLocal, appliedToRemote, inSync, conflicts}`，两侧收敛结果字节一致、重复合并幂等。
2. **`cortex-playground/src/cards-view.ts` + `portal.ts`（新增/修改，100×4，4 项测试）**：`cardsComponent(replica)`
   返回闭合组件（`panel` + replica 名、总卡数、活跃数、已遗忘数；不含卡片文本）；`renderCardsPage(replica)`
   用 `renderComponent` 装配并把每张卡经 `escapeHtml` 转义成列表项（墓碑行标记 forgotten，空态文案），
   组件被目录拒绝时抛 `portal refused the card summary: ...`；页面 CSP 沿用 `default-src 'none'`。
3. **`cortex-playground/src/node/io.ts` + `card-store.ts`（新增/修改，100×4，各 5 项测试）**：抽出
   `writeTextAtomic(file, text)`（mkdir 父目录 → 写 `<file>.tmp` → rename），`openQueueFile` 与
   `openCardFile` 复用；`openCardFile(file, replica = 'portal')` 缺文件读为空副本、存在则解析（坏文件具名抛错）。
4. **`cortex-playground/src/node/server.ts` 路由（修改，100×4，17 项测试合计）**：`PlaygroundServerOptions`
   增可选 `cards?: CardStore`（缺省卡片路由 404，与前版本行为一致）：
   `GET /cards`（转义卡片页）、`GET /api/cards`（`{replica}`）、`POST /api/cards`（`putCard`，400 具名）、
   `POST /api/cards/forget`（未知 id 404、其余 400，成功 `{replica, card, replay}`）、
   `POST /api/cards/sync`（`parseCardReplica` → 拒同名副本 → `mergeCardReplicas` → 落盘 → `{server, client,
   report}`）。`tools/playground-server.mjs` 增 `--cards FILE`（默认 `.cortex-playground/cards.json`，启动行
   打印 cards 路径）。pytest `test_playground_server.py` 4 项（含跨进程重启后双端合并结果仍在）。
5. **`cortex-ingestion/src/archive/inflate.ts` + `zip.ts`（新增，100×4，各 13 项测试）**：
   - `inflateRaw(bytes)`：纯函数 RFC 1951（stored / fixed / dynamic Huffman、码长表 repeat、LSB-first 位读），
     `MAX_INFLATED_BYTES = 16 MiB` 防解压炸弹；BTYPE 3、截断、过订阅树、非法码、长度符号 >285、距离符号 >29、
     距离超输出起点、stored 补码失配、缺终止码均具名 `{ok: false, detail}`（不抛异常）。
   - `readZip(bytes)`：从尾部定位 EOCD 并校验 comment 长度恰至文件尾，单一遍历中央目录；`ZIP_MAX_ENTRIES = 1024`；
     仅单盘、非加密、非 ZIP64；`readZipEntry` 支持 method 0（stored）与 8（deflate，调 `inflateRaw` 并核对
     解压长度等于声明），其余方法具名拒绝。
6. **`cortex-ingestion/src/adapters/structured/docx.ts`（新增，第 9 个内置解码器，100×4，8 项测试）**：
   `FORMAT_ID = 'docx'`、版本 `1`、扩展 `.docx`；读 ZIP 中 `word/document.xml`；段落 `w:p` 成 `block` 块，
   `w:t` 文本拼接、`w:tab`→`\t`、`w:br`/`w:cr`→`\n`，XML 五实体与数字字符引用解码（越界/代理保留原文），
   输出 `id: p-N`、`span` 按 LF 连接投影、`labels: {role: 'paragraph'}`；忽略空段；无正文 `empty
   'docx source has no paragraph text'`；ZIP/XML 结构错误 `decode-failed 'docx: ...'`。`registry/builtin.ts`
   注册为第 9 适配器，`spi/contracts.ts` 注释更新，包入口导出 `docxAdapter`。
7. **文档与门禁**：`cortex` 英文设计稿头部 / §4 / §7.4 / §7.5（新增）/ §9 E8 / §10，根 README 与两包
   README（+2 可编译示例，`manual:check` 11 页 / 99 例）；`cortex-docs` 本文件、`03`、`04 §236.379`、
   `07 §76`、`10 §37`；导出普查基线重建 1,282 孤儿 / 33 组；pytest 新增 `test_docx_interop.py`（Python
   `zipfile.ZIP_DEFLATED` 真实 DOCX 互操作 2 项）。
8. **未做（下一步）**：知识问答与本体推理视图；浏览器端 OPFS/IndexedDB 持久绑定与 `cortex-memory` 卡片关联；
   路由认证/租户隔离；卡片冲突自动合并策略的 LLM 提议；PDF/XLSX/Parquet/SQL DDL/DSN/Wiki/CodeGraph 解码器；
   非身份 CTE 的 `eml`。


---

## 26. 第 180 轮外部调研：抽取式问答、BM25 词频排序与 SpreadsheetML（XLSX）

1. **抽取式问答与答案句子选择（TREC QA）**：TREC 问答赛道（TREC-8 至 TREC-13，Voorhees & Tice）把问答拆成
   「文档/段落检索 → 答案抽取」两段，答案是被引文段落的一个片段而非生成文本，评测以 MRR / 精确匹配衡量
   片段定位。本轮 `askKnowledge` 采用同一形状的最小实现：先以问题词项在段落中的出现频次排序（返回命中与
   得分），再在最高分段落内按句切分（句末 `.` `!` `?` 或换行）取包含词项次数最多的那句作为答案，答案必为
   引用段落的子串，且给出最多 3 个引用 id。优点：可核对、确定性、零模型调用；边界：不做同义/词形归并，
   不做跨段综合。
2. **词项打分（BM25 家族）**：Robertson & Zaragoza《The Probabilistic Relevance Framework: BM25 and Beyond》
   （FnTIR 2009）给出 tf 饱和与文档长度归一化；本轮在无全局语料统计（无平均长度、无 df）的最小形态下采用
   「词项在段落内出现次数求和」作为得分，命中只在 >0 时产生，按分数降序、同分保持段落顺序（与语言无关的
   全序）。停用词表封闭列出（36 个英文功能词），最短词项长度 2，问题词去重保首现顺序。
3. **OOXML SpreadsheetML（ECMA-376 Part 1）**：工作簿为 ZIP 包；`xl/worksheets/sheet1.xml` 的 `sheetData`
   内是 `row` 与 `c`（`r` 为 A1 引用、`t` 为类型：`s` 共享字符串、`inlineStr` 内联、`b` 布尔、`str` 公式串、
   `e` 错误），`xl/sharedStrings.xml` 的 `si` 内含一个或多个 `t`（富文本 run 拼接）；数值单元格保存缓存值
   `<v>`，公式 `<f>` 不在此求值。日期在 OOXML 中以序列号存储，需结合 `numFmt`/样式表解释——本轮明确
   不读样式表，保持原值。
4. **竞品格式宽度（仍非 SOTA）**：Unstructured（40+ 扩展名，含 XLSX/DOCX/PDF）、Docling（PDF/DOCX/PPTX/
   XLSX/HTML 等 + 版面/表格识别）、Apache Tika（1,000+ 媒体类型）。本轮内置 10 种（+`xlsx`），仍只是
   零头；最快最低成本路径更新为 **PDF → Parquet → SQL DDL → DSN → Wiki → CodeGraph → 计划轨迹**
   （XLSX 复用已有 zip + XML 扫描层，成本低于 PDF，先行落地；PDF 需新文档模型/字体编码）。
5. **诚实边界**：以上为规范/文献/竞品文档参照，非榜单成绩；问答与解码能力由本仓测试度量（本轮新增
   14 项 xlsx vitest、9 项 qa vitest、5 项 qa 视图 vitest、3 项服务路由 vitest 与 2 项 Python `zipfile`
   真实 XLSX 互操作 pytest）。

---

## 27. 第 180 轮落地：抽取式知识问答 + `xlsx` 解码器

1. **`cortex-playground/src/qa.ts`（新增，纯模块，100×4，9 项测试）**：
   - 契约：`Passage {id, text}`、`QaHit {id, score, matched}`、`QaOutcome = 'answered' | 'empty-question' |
     'no-terms' | 'no-passages' | 'no-match'`、`QaAnswer {question, terms, outcome, answer, citations, hits}`；
     常量 `QA_MIN_TERM_LENGTH = 2`、`QA_MAX_HITS = 5`、`QA_MAX_CITATIONS = 3`。
   - `askKnowledge(question, passages)`：小写字母数字切词 → 去停用词与单字符 → 去重保序为 `terms`；
     段落得分 = Σ 各词项出现次数；0 分不命中；按分数降序、同分保持段落顺序；截取前 5 个 hit，
     前 3 个 id 作 `citations`；答案取最高分段落按句切分后词项出现最多的句子（去首尾空白）；
     `empty-question` / `no-terms` / `no-passages` / `no-match` 为命名结果（`answer: null`）；
     参数非字符串/非数组/段落缺非空 id 或非字符串 text 抛具名错误。
2. **`cortex-playground/src/qa-view.ts` + `portal.ts`（新增/修改，100×4，5 项测试）**：`qaComponent` 闭合
   面板（terms / hits / citations 三个计数 + `answered`（product 调）或结果名（gap 调）徽章，不含问答文本）；
   `renderQaPage` 输出摘要面板、转义的问题、转义的答案（无匹配时 `No passage matched the question.`）与命中
   列表（转义 id、分数、命中词项）；组件被拒抛 `portal refused the question view: ...`。
3. **`cortex-playground/src/node/server.ts`（修改，+3 项测试）**：新增 `POST /api/qa`，请求体
   `{question, passages: [{id, text}]}` → `{answer}`；非对象、question 非字符串、passages 非数组、任一段落
   缺少非空 id 或字符串 text 均为 400 具名错误；未匹配仍 200（`outcome: 'no-match'`）。包入口导出
   `askKnowledge`、`QA_*` 常量、`qaComponent`、`renderQaPage` 与相关类型。
4. **`cortex-ingestion/src/adapters/structured/xlsx.ts`（新增，第 10 个内置解码器，100×4，14 项测试）**：
   读 `xl/worksheets/sheet1.xml` 与可选 `xl/sharedStrings.xml`；每非空行一个 `row` 块，`cells` 以列字母为键
   按列号排序（`AA` 在 `Z` 之后），`text` 为各值以 TAB 连接，整体投影为行以 LF 连接；共享字符串拼接
   `<t>` run、内联字符串读 `<is>`、`t="b"` 映射 `true/false`、其余读缓存 `<v>`；`labels {role: 'row',
   sheet: 'sheet1'}`；无单元格值 `empty`；缺工作表、坏 ZIP/条目、未闭合 row/c/v/is/t、共享字符串索引越界、
   非 A1 引用与缺 `r` 属性均 `decode-failed 'xlsx: ...'`；`registry/builtin.ts` 注册第 10 适配器，
   `spi/contracts.ts` 注释更新，包入口导出 `xlsxAdapter`；`test_xlsx_interop.py` 2 项用 Python `zipfile`
   真实 XLSX 验收。
5. **文档与门禁**：`cortex` 英文设计稿头部 / §4（xlsx 行与新段）/ 新增 §7.6（问答契约、边界、视图、路由、
   外部参照、未做）/ §9（E9 行并闭合）/ §10；根 README 与两包 README（+2 可编译示例，`manual:check`
   11 页 / 101 例）；`cortex-docs` 本文件、`03`、`04 §236.380`、`07 §77`、`10 §38`；导出普查基线重建
   1,288 孤儿 / 33 组（新增 6 个问答常量/类型/页面导出，记入 rationale）。
6. **未做（下一步）**：本体推理视图；浏览器端 OPFS/IndexedDB 持久绑定与 `cortex-memory` 卡片关联；
   路由认证/租户；LLM 提议器与生成式问答；PDF/Parquet/SQL DDL/DSN/Wiki/CodeGraph 解码器；`eml` 非身份
   CTE；问答的词形归并与跨段综合。

---

## 28. 第 181 轮外部调研：PDF 文本层（内容流算子、ToUnicode CMap）与本体推理视图（子类闭包、属性继承）

1. **PDF 文本抽取的权威模型（ISO 32000-1 / PDF 1.7 §9.4、§9.10）**：可抽取文本位于内容流的文本对象
   `BT … ET` 内，由文本算子绘制：`Tf` 用资源名选择字体与字号（`/Font` 字典的名称 → 字体对象）、
   `Td`/`TD`/`Tm`/`T*` 定位与换行、`Tj` 显示一个字符串、`TJ` 显示字符串/数字数组（数字为千分之一 em 的
   水平位移，负值右移；经验阈值把明显大于一个空格的位移视为词间空格）、`'` 与 `"` 先换行再显示字符串。
   字符串有两种写法：字面量串 `(…)`（反斜杠转义 `\n \r \t \b \f \( \) \\ \ddd` 与行续接）与十六进制串
   `<…>`（忽略空白、奇数半字节补 0）。内容流里的字符码不是 Unicode：简单字体按单字节编码（无 ToUnicode
   时以 Latin-1 近似），CID 字体按多字节字形号；`/ToUnicode` CMap（§9.10.3）的 `beginbfchar`（码 →
   UTF-16BE 目标串）、`beginbfrange`（码区间 → 递增标量或逐项数组）与 `begincodespacerange`（码宽）才是
   码到 Unicode 的桥。流数据可由 `/Filter /FlateDecode` 等压缩（zlib 包装的 RFC 1951 流）。
2. **竞品实现参照**：Mozilla pdf.js（`src/core/cmap.js` 解析内嵌 PostScript CMap 与二进制 CMap，
   `bidi.js` 处理双向文本，字体编码/ToUnicode 还原）；pdfminer.six / PyMuPDF / pypdf / pdfplumber 的实测
   对比（浅层文本流抽取在毫秒级完成；扫描件（纯位图包装）四家文本量均为 0；跨栏阅读顺序需要几何重排与
   版面模型）；社区实现在无嵌入 ToUnicode 时以「≥70% 可打印」启发式按 UTF-16BE / latin1 回退，并对
   bfrange 设上限防病态展开。本轮取最小完备子集：对象扫描（`N G obj … endobj`，含 `/Type /ObjStm`
   对象流）、FlateDecode（复用既有纯函数 `inflateRaw`）、内容流文本算子
   （`BT/ET/Tf/Td/TD/Tm/T*/Tj/TJ/'/"`）、字面量与十六进制串、ToUnicode 的 bfchar / bfrange（标量与数组）
   / codespacerange、页面树 `/Kids` 顺序（无根时退回对象号）；不做字体程序（CID 字形 → Unicode 的嵌入字体
   子集）、断词/连字、多栏几何重排、LZW/ASCII85 等其它过滤器与加密；文本层缺失（扫描件）按 `empty` 具名拒绝，
   加密文档按 `decode-failed` 具名拒绝。
3. **本体推理的权威语义（W3C RDFS 1.1 §3.4、OWL 2 RL）**：`rdfs:subClassOf` 的传递闭包给出每个类的全部
   祖先（容忍建模环：环上类互为祖先但不把自身列为自己的祖先，并上报环成员）；属性 `rdfs:domain` 为类或其
   祖先时该属性对类可用（属性继承；与 `cortex-core` `traverseTyped` 的许可跳转同一规则：domain 必须是类或
   祖先、对象属性 range 必须是本文档声明的类、datatype 属性不是跳转）；引用未声明类的边表示「模型在此开放」，
   应上报而非静默丢弃。竞品参照 Protégé / WebProtégé 的分类（Classification）视图：断言层级 vs 推理层级，
   环与未声明实体的告警面；本轮视图把闭包（每类祖先）、继承（每类可用属性）、告警（环与未声明引用）做成
   确定性纯函数并传入闭合组件树，不调用外部 reasoner。
4. **诚实边界**：以上为规范/文献/竞品源码参照，不是排行榜成绩；本轮新的 `pdf` 解码器与 `reasoning` 视图由
   本仓 vitest 与 Python 互操作测试度量（reportlab 生成真实 PDF，包含 FlateDecode 压缩、多点文本与
   ToUnicode CMap）。


---

## 29. 第 181 轮落地：`pdf` 解码器（第 11 内置格式）+ 本体推理视图（E10 闭合）

1. **`cortex-playground/src/reasoning.ts`（新增，纯模块，100×4，10 项测试）**：契约 `ReasoningClass
   {id, ancestors, inherited}`、`ReasoningProperty {id, kind, domain, range}`、`OntologyReasoning
   {id, classes, properties, undeclared, cyclic, links}`；`reasonOntology(document)` 校验（非对象、
   空白/重复 id、`classes`/`properties`/`subClassOf` 非数组、kind 非 `object`/`datatype`、缺 domain/range
   均具名抛错）；祖先用带 `seen` 的栈式 DFS 求 `subClassOf` 传递闭包（不含自身，环记入 `cyclic` 并容忍）；
   属性继承 = `domain` 为类或祖先；`links` = Σ 各类祖先数；`undeclared` 收集 `subClassOf`/`domain`/
   对象属性 `range` 引用但未声明的类（datatype range 不算）；全部按 `codePointCompare` 排序、与输入
   顺序无关。
2. **`cortex-playground/src/reasoning-view.ts` + `portal.ts`（新增/修改，100×4，6 项测试）**：
   `reasoningComponent` 闭合面板（ontology id、classes/properties/links/undeclared 计数 + `cyclic`(gap)
   或 `closed`(product) 徽章，不含类名）；`renderReasoningPage` 输出标题、面板、环/未声明告警段、
   转义的类（祖先链与继承属性）与属性（kind、domain → range）列表，无类时输出 `No classes declared.`；
   组件被拒抛 `portal refused the reasoning view: ...`。
3. **`cortex-playground/src/node/server.ts`（修改，+2 项测试 → 22）**：新增 `POST /api/reasoning`，
   body 非对象 → 400 `a reasoning request must be a JSON object`；`reasonOntology(body.document)` 抛错 →
   400（原文文案）；成功 200 `{reasoning}`。包入口导出 `reasonOntology`、`reasoningComponent`、
   `renderReasoningPage` 与三个类型。
4. **`cortex-ingestion/src/adapters/structured/pdf.ts`（新增，第 11 内置解码器，100×4，33 项测试）**：
   探测 `%PDF-`（0.9）与 `.pdf` hint/扩展（0.95）；对象扫描 `N G obj … endobj`（流载荷内不解析）、
   `/Type /ObjStm` 对象流展开（顶层优先，`/N` 头对检查）；页序 = 无 `/Parent` 的最小 `/Pages` 根沿
   `/Kids` 递归（`seen` 防环），无根退化为 `/Type /Page` 对象号序；`/Contents` 单引用或数组；滤镜链
   按序应用 `ASCII85Decode`（`z` 零组、`~>` 结束、尾组补 `84`、非法字符/字节具名拒绝）与
   `FlateDecode`（zlib 头校验后调用本仓 `inflateRaw`），未知滤镜与空链具名拒绝；内容流分词（字面量
   嵌套括号/转义/八进制/行续接、十六进制串空白与奇数补 0、名称/数字/数组/内联字典/注释跳过）与文本
   算子状态机（`BT/ET/Tf/Td/TD/Tm/T*/Tj/TJ/'/"`，`TJ` 数字 ≥200 千分之一 em 输出空格）；`/Resources
   /Font` 支持内联或间接引用，`/ToUnicode` CMap 解析 `begincodespacerange`/`beginbfchar`/
   `beginbfrange`（标量与数组目标、每 range 上限 512 展开、多码宽按长度升序、未映射码跳过），无 CMap
   回退 Latin-1；每页一个 `block` 块（`id: page-N`、`labels {role:'page', page:N}`，span 按 LF 投影），
   空页跳过，全无文本 `empty 'pdf has no extractable text'`，`/Encrypt` 与结构错误 `decode-failed
   'pdf: ...'`；注册进 `registry/builtin.ts`（第 11 适配器）并导出 `pdfAdapter`；`test_pdf_interop.py`
   2 项以 Python `reportlab` 生成真实 PDF（两页 `Alpha report page`/`Beta report page`，ASCII85 + Flate
   链与 ToUnicode CMap；纯矩形页 `empty`）。
5. **互操作暴露的缺陷**：reportlab 内容流为 `ASCII85Decode FlateDecode` 链，初版仅单滤镜失败 → 补齐
   ASCII85 解码器与有序滤镜链（重建 dist 后通过）；对象流夹具缺 `/Filter` 时被误按原文解析 → 测试
   夹具补显式滤镜；CMap 正则对非法 hex 字面量不匹配 → 放宽为 `<([^<>]*)>` 使非法字符落入具名错误；
   CI CodeQL 报 2 条 `js/polynomial-redos`（`OBJECT_HEAD` 全局正则回溯）→ 改为无正则的线性反向扫描器
   （`skipWhitespaceBack`/`skipDigitsBack`/`objectHeadBefore` + 词字符边界），新增 1 项 look-alike token
   测试（`pdf.test.ts` 32 → 33，ingestion 242 → 243）；CI Verify 在干净 runner 的 pytest 收集期报
   `ModuleNotFoundError: No module named 'reportlab'` → 将 `reportlab>=4,<6` 声明进
   `tools/requirements-dev.txt`（与 requests/PyYAML/rdflib 同类的显式依赖原则，不跳过测试）。
6. **文档与门禁**：`cortex` 英文设计稿头部（eleven slices / round 181）/ §4（`pdf` 行 + 段）/ 新增
   §7.7（推理契约、边界、视图、路由、参照、未做）/ §9 E10 行并闭合 / §10；根 README 与两包 README
   （+2 可编译示例，`manual:check` 11 页 / 103 例）；`cortex-docs` 本文件、`03`、`04 §236.381`、
   `07 §78`、`10 §39`；导出普查基线重建 1,291 孤儿 / 33 组（3 个新孤儿 `ReasoningClass`/
   `ReasoningProperty`/`renderReasoningPage` 记入 playground rationale）。
7. **未做（下一步）**：浏览器 OPFS/IndexedDB 持久绑定与 `cortex-memory` 卡片关联；服务鉴权/租户隔离；
   LLM 提议器与生成式问答；解码器余项 Parquet/SQL DDL/DSN/Wiki/CodeGraph/计划轨迹；PDF 字体程序、
   几何阅读序与更多滤镜；问答词形归并与跨段综合；OWL RL 规则引擎或外部推理器。


---

## 30. 第 182 轮外部调研：浏览器持久卡片仓库（E11）与 Parquet 解码器（第 12 格式）

1. **Parquet（Apache Parquet 文件格式规范，parquet-format `parquet.thrift`）**：
   - 布局：`PAR1` 4 字节文件头，任意多个 row group，末尾 footer（Thrift Compact Protocol 序列化的
     `FileMetaData`：1 `version`、2 `schema`、3 `num_rows`、4 `row_groups`…）后面紧跟 4 字节小端
     footer 长度与 4 字节 `PAR1` 尾标。`FileMetaData` 只增字段，读取器必须跳过未知字段（field id
     不在白名单时按 thrift type 走 `skip`），否则对任何新版 writer 都会失败。
   - 模式：`SchemaElement` 字段 1 `type`、2 `type_length`、3 `repetition_type`（REQUIRED=0、OPTIONAL=1、
     REPEATED=2）、4 `name`、5 `num_children`、6 `converted_type`（UTF8=0 等）。扁平表的根元素
     `num_children = 列数`，其后是叶子；OPTIONAL 列的最大定义层 `maxDef = 1`、最大重复层 `maxRep = 0`，
     REPEATED 才需要重复层数据（本轮不支持嵌套，遇到 group/repeated 具名拒绝）。
   - 页：`PageHeader`（1 `type`：DATA_PAGE=0、INDEX_PAGE=1、DICTIONARY_PAGE=2、DATA_PAGE_V2=3；
     2 `uncompressed_page_size`、3 `compressed_page_size`、5 `data_page_header`、7
     `dictionary_page_header`、8 `data_page_header_v2`）。`DataPageHeader`：1 `num_values`、2
     `encoding`、3 `definition_level_encoding`、4 `repetition_level_encoding`；`DictionaryPageHeader`：
     1 `num_values`、2 `encoding`。Data Page V1 的定义层/重复层与数据同处一个压缩块：解压后先读
     定义层（RLE/bit-packed hybrid，前面带 4 字节长度前缀），再读值数据。
   - 编码（Encodings 规范）：`PLAIN=0`（INT32 4B LE、INT64 8B LE、FLOAT 4B、DOUBLE 8B、BYTE_ARRAY
     4 字节 LE 长度 + 字节、FIXED_LEN_BYTE_ARRAY 定长、BOOLEAN LSB bit-packed）；`RLE=3`（BOOLEAN 与
     字典索引）；`RLE_DICTIONARY=8`（数据页首字节是 bit width，随后 hybrid 编码索引，**无 4 字节长度
     前缀**）；`PLAIN_DICTIONARY=2` 为旧名、页内语义同 `RLE_DICTIONARY`，字典页始终 `PLAIN`。
   - RLE/bit-packed hybrid：header 为 varint；`header & 1 == 0` 时 `runLen = header >>> 1`，后跟固定
     宽度 `ceil(bitWidth/8)` 字节的重复值；`header & 1 == 1` 时 `runLen = (header >>> 1) * 8`，后跟
     `runLen * bitWidth` 位（8 值一组、LSB 优先、组内小端）。
   - 压缩（`CompressionCodec`）：`UNCOMPRESSED=0`、`SNAPPY=1`、`GZIP=2`、`LZO=3`、`BROTLI=4`、`LZ4=5`、
     `ZSTD=6`、`LZ4_RAW=7`。本轮支持 `UNCOMPRESSED`、`SNAPPY`（Snappy 块格式：varint 解压长度 +
     标签流：`00` 字面量、`01/10/11` 拷贝 1/2/4 字节偏移）与 `GZIP`（10 字节头后 `inflateRaw`，
     校验 CRC/ISIZE 可选）；其余具名拒绝。
   - Thrift Compact Protocol：byte 0 为 delta header（高 4 位 field id 增量、低 4 位 type），15 表示
     随后 zigzag varint 的完整 field id；type：STOP=0、TRUE=1、FALSE=2、BYTE=3、I16=4、I32=5、I64=6、
     DOUBLE=7、BINARY=8、LIST=9、SET=10、MAP=11、STRUCT=12；整数 varint（i16/i32/i64 zigzag），
     binary 为 varint 长度 + 字节，list 头低 4 位元素类型、高 4 位长度（15 时另读 varint 长度）。
   - 竞品参照：Apache Arrow C++ 的 `parquet/reader.cc`（页与列读取器）、`parquet-format` 的 thrift
     定义、parquet.js（纯 JS 实现）、hyparquet（浏览器零依赖读取器）；权威测试资产为
     `apache/parquet-testing`（`data/` 参考文件与 `bad_data/` 畸形复现件，含畸形字典与 unknown logical type）。
   - 诚实边界：本轮只读扁平 schema 的 Data Page V1（无嵌套、无 V2 页、无 DELTA_*/BYTE_STREAM_SPLIT/ALP、
     无 ZSTD/LZ4/Brotli、无加密、无 bloom filter）；不声称跑过 parquet-testing 全套，互操作以
     `pyarrow` 写出的真实文件（无压缩 PLAIN、默认 SNAPPY + 字典、多 row group、空值）与自建
     单元测试为证。
2. **浏览器持久化（W3C Indexed Database API 3.0、WHATWG File System Standard 与 Web Locks）**：
   - IndexedDB 3.0 的要点：记录按 `StructuredSerializeForStorage` 存值，事务在事件循环让出时自动
     提交，所以「跨 await 的事务」不可实现（本仓 `IdbStorage.transaction()` 明确拒绝即源于此）；
     `indexedDB.open(name, version)` 的 `versionchange` 需要监听后关闭连接，否则升级会被阻塞。
   - OPFS 由 File System Standard 的 `navigator.storage.getDirectory()` 暴露，配合 Web Locks
     做跨标签页单写者声明——本仓 `cortex-storage` 的 `openBrowserStorage` 已实现 `opfs → idb`
     分层、写者声明与 `tier` 报告，playground 不应再写第二套持久层。
   - 配额与驱逐：`navigator.storage.estimate()` 给出用量/配额，`navigator.storage.persist()` 请求
     持久化；页面必须把「读回失败/空」与「存储未打开」区分成具名结果，并保证墓碑（delete-wins）
     随快照一起持久，避免本地被合并后复活已忘记的卡片。
   - 竞品参照：idb / Dexie.js（IndexedDB 的 Promise 封装；本仓已有 `IdbStorage` 直接走原生 API 与
     `Storage` 契约，不再引入第二层封装）、PouchDB 的复制模型（以整份快照 + 版本向量合并）、
     Automerge/Fireproof 的 local-first 实践（本地快照在 IndexedDB，重放/合并在读时完成）、Actual
     的「快照 + 增量」写入策略——本仓 `cards.ts` 已用 `seen` 版本向量与 `{counter, replica}` 戳给出
     可交换、幂等、delete-wins 的合并，持久层只负责「按 replica 读写整份快照」，不再自创日志格式。
   - 权威测试方法：WPT 的 `IndexedDB/` 套件是浏览器实现的一致性标准，本产品的验收不冒充 WPT 成绩，
     而以真实 Chromium（Playwright 缓存的 chromium）里的两阶段跨进程重启 + 与服务器
     `POST /api/cards/sync` 的双端收敛为证；这与 `cortex-storage` 现有浏览器探查同一套托管（cdp 启动器）。
3. **为什么这样切（E11）**：门户的卡片副本此前只在 Node 侧有文件存储（`openCardFile`），浏览器端
   没有可复用的持久绑定——「双端记忆存储协同」只有协议（`cards.ts`），缺浏览器端的锤子。
   新增 `card-vault.ts` 把 `cortex-core` 的 `Storage` 端口（`get/put/del`，`cortex-storage` 的
   OPFS/IndexedDB 两档都满足）绑定成 `CardVault`：读=快照解析（缺失→空副本，异名→具名拒绝）、
   写=先验证再落库、`put/forget/sync` 走既有纯函数、同一 vault 上的并发操作串行以免读改写丢更新。
   E11 门：`card-vault.test.ts` 钉语义、`cards-probe.mjs` 在真实 Chromium 中钉「重启后还在」与
   「与服务器同步收敛」。

---

## 31. 第 182 轮计划

1. **`cortex-playground/src/card-vault.ts`（新增，纯模块，无 `node:*`，100×4）**：
   `CARD_VAULT_TABLE = 'playground'`，行键 `cards:${replica}`；`CardVaultBackend`（结构上等于
   `Storage` 的 `get/put/del` 子集，可按 Promise 使用）；`openCardVault({ backend, replica, now?, table? })`
   返回 `CardVault`：`read()`、`put(input)`、`forget(id)`、`sync(remote)`、`drafts()`（可选，或直接
   读 `read`）。语义：
   - `read`：`backend.get(table, key)` 为 `undefined` → `emptyCardReplica(replica)`；否则
     `parseCardReplica` 并对里面的 `replica` 名与入参不符给具名错误；解析错误包一层
     `stored card replica ...: <原错误>`。
   - `put` / `forget`：先读当前副本，调 `putCard`/`forgetCard`（用注入或默认时钟），失败则**不写**
     并返回 `{ok:false, problems}`；成功则把新副本 `put` 回 backend。
   - `sync(remote)`：对 `remote` 先 `parseCardReplica`（异名/坏数据抛错，不污染本地），调
     `mergeCardReplicas(local, remote)`，把 `merged.local` 写回，返回 `{ local, remote, report }`。
   - 串行化：同一 vault 实例的异步操作排成链，避免并发读改写丢卡（测试 50 并发 `put` 全部落盘）。
   - 导出 `CardVault`/`CardVaultBackend`/`CardVaultOptions` 与 `openCardVault`。
2. **浏览器探查 `packages/cortex-playground/test/browser/cards-probe.mjs`（真实 Chromium）**：
   复用 `cortex-storage/test/browser/cdp.mjs` 的 `findChrome/launch/waitReady` 与本地 http 服务；
   用 esbuild 从**构建后的 dist** 打一个入口（`openCardVault`、`openIdbStorage`、`startPlaygroundServer`
   不需要进页面：服务器在 Node 侧起，页面只做 fetch）。两阶段：
   - 阶段一：打开 `idb` 档（`openIdbStorage`），`openCardVault` 写 2 张卡、忘 1 张，打印本地快照；
     关闭浏览器（进程退出，不是刷新）。
   - 阶段二：新进程同一 origin/profile 重开，读回本地副本（断言墓碑仍在、活跃卡文本还在）；起一个
     文件型 `startPlaygroundServer`（node/`startPlaygroundServer`），服务器侧 `POST /api/cards` 写
     一张新卡，页面 `POST /api/cards/sync` 提交本地副本 → 断言响应 `replica` 与本地回读一致且含
     两端的卡（双端收敛）；最后 `GET /api/cards` 复核服务器侧同一份副本。
   输出 JSON（`test/browser/cards-run.json`），退出码非 0 即失败；`package.json` 加
   `test:browser`，根 `package.json` 的 `test:browser` 串联 playground；CI `verify.yml` 的
   `pnpm test:browser` 随之覆盖（无需改工作流）。若 CI 环境无浏览器则与既有两个 browser suite
   同样的前置步骤（已有 `Install a browser`），失败即按根因修复、不跳过。
3. **`cortex-ingestion/src/adapters/structured/parquet.ts`（新增，第 12 个内置解码器，100×4）**：
   - 探测：末 8 字节为 `<u32 footerLen>PAR1` 且头 4 字节 `PAR1` → 0.9；`.parquet` hint/扩展 0.95；
     空 → empty；其余 mismatch。
   - 解析：读 footer（长度上限 64 MiB）→ Thrift Compact 通用读取器（`readVarint`/zigzag/字段头/`skip`
     未知字段）→ `FileMetaData`（schema/rowGroups）→ 扁平叶列（拒绝 group、repeated、INT96、非
     optional/required 之外组合）。`ColumnMetaData`（codec、num_values、data_page_offset、
     dictionary_page_offset、path_in_schema）。校验 `num_rows == 各 row group num_rows 之和` 与
     `行数 == 各列值数`（不一致具名拒绝）。
   - 页：从 `dictionary_page_offset ?? data_page_offset` 顺序读 `PageHeader` + 压缩块；支持
     `DICTIONARY_PAGE`（PLAIN）与 `DATA_PAGE` V1；`DATA_PAGE_V2` 与 `INDEX_PAGE` 跳过/拒绝策略：
     INDEX 跳过、V2 具名拒绝。定义层（`maxDef=1`）RLE hybrid 带 4 字节前缀；数据段按
     `PLAIN` / `RLE_DICTIONARY` / `PLAIN_DICTIONARY` 解码；`BOOLEAN` 支持 PLAIN（LSB bit-pack）与 RLE；
     其他编码具名拒绝。压缩：`UNCOMPRESSED`、`SNAPPY`（实现解压，含拷贝回溯 bounds 检查）；
     `GZIP`（解析 10 字节头后 `inflateRaw` 并校验 ISIZE）；其余具名拒绝。
   - 文本投影：每行一个 `row` 块（`id: row-N`、`labels {role:'row', row:'parquet'}`、`cells` 按列名
     键 + 文本按列序以 `name=value` 拼接？——决定：与 xlsx 的「值以 tab 连接」对齐？Parquet 无列字母，
     采用 `name=value` 以 tab 连接，`cells` 记录 `列名 → 文本`，空值写 `null`），span 按 LF 投影；
     全空行跳过；全文件无行 → `empty 'parquet has no rows'`；错误 → `decode-failed 'parquet: ...'`。
   - 注册：`registry/builtin.ts` 第 12 适配器、`index.ts` 导出 `parquetAdapter`、`spi/contracts.ts`
     FormatId 注释。
4. **互操作验收 `tools/__tests__/test_parquet_interop.py`（pytest，pyarrow 写真实文件）**：
   (a) 三列小表（int64、double、utf8）`compression='none'`、`use_dictionary=False` → PLAIN，
   断言行文本；(b) 默认压缩（SNAPPY）+ 字典 + 含 null 的 utf8 列；(c) `row_group_size=2` 多 row group
   顺序正确；(d) 畸形/截断 footer → `decode-failed`；`pyarrow>=18` 声明进
   `tools/requirements-dev.txt`。
5. **文档与门禁**：`cortex` 英文设计稿头部（twelve slices / round 182）/ §4 `parquet` 行 + 段 /
   新增 §7.8 卡片仓库（E11）/ §9 E11 行并闭合 / §10；两包 README + 根 README（+可编译示例，
   `manual:check` 例数同步）；`cortex-docs` 本文件 §30/§31、`03`、`04 §236.382`、`07 §79`、`10 §40`；
   导出普查基线重建（新导出 rationale）；`pnpm check` 全绿（含新增 `test:browser` 的 playground 项）。
6. **未做（下一步）**：服务鉴权/租户隔离与断流恢复；LLM 提议器与生成式问答；Parquet 余项
   （ZSTD/LZ4/Snappy-frame 之外的 codec、嵌套 schema、DELTA_* 编码、Data Page V2、INT96、
   parquet-testing 全套）；OPFS 档下的 playground 探查（本轮走 idb 档，tier 策略由 storage 测）；
   SQL DDL/DSN/Wiki/CodeGraph/计划轨迹解码器。

---

## 32. 第 182 轮落地记录

1. **`card-vault.ts` 实际形态**：按计划落成纯模块（不依赖 `node:*` 与 `cortex-storage` 包本身），
   但对外部契约做了两处收窄：
   - backend 端口只要求 `get<T>(table, key)` 与 `put(table, key, value)` 两个方法（计划里写的
     `del` 未用到——遗忘是一张 `delete-wins` 墓碑而不是删行，墓碑必须随快照一起持久，否则本地被
     合并后会把已遗忘的卡复活）；结构上 `cortex-storage` 的 `Storage` 仍直接满足。
   - 未导出 `drafts()`（没有消费方；页面直接用 `read()` 取快照）。`CardVault` 提供
     `replica / read / put / forget / sync`，默认表名 `CARD_VAULT_TABLE = 'playground'`，行键
     `cards:<replica>`；选项拒绝文案为
     `openCardVault needs a backend with get and put` /
     `openCardVault needs a non-blank table name` /
     `openCardVault needs a clock function`，replica 名复用 `emptyCardReplica` 的规则。
   - 行内容校验具名拒绝：非文本 `stored card replica is not text (got object|array|…)`、不可解析
     `stored card replica is unreadable: …`、异名
     `stored card replica is named "X", this vault is "Y"`；`sync` 的远端入参坏掉时抛
     `a card sync needs a card replica: …` 且不写本地。
   - 串行化用单条 Promise 链（`tail.then(task, task)`），失败只 settle 调用方、不卡链，排队 read
     看见先前 write；拒绝与 replay 都不调用 `backend.put`。
   - 测试 `card-vault.test.ts` 实为 **18 项**（原计划写 50 并发，落地为 20 并发 put 全落盘 +
     `failPutTimes:1` 后队列恢复 + 排队 read 看见先前 write），`card-vault.ts` 100×4。
2. **浏览器探查实际形态**：`test/browser/cards-probe.mjs` 用 esbuild 从构建产物打入口
   （`openCardVault` 来自 `dist/index.js`、`openBrowserStorage` 来自
   `cortex-storage/dist/browser/opfs.js`），在**同一个**本地 http 服务上同时服务 `/cards.html`、
   `/bundle/main.js` 与 `createPlaygroundHandler` 的 `/api/*`、`/cards` 路由；服务器侧用
   `openQueueFile` + `openCardFile(tmp/cards.json, 'server')`。两阶段各起一个 Chromium 进程、共用
   同一 profile：
   - 写阶段：`openBrowserStorage({ tiers: ['idb'], idbDatabaseName: 'cortex-playground-cards-probe' })`
     （计划里的 `openIdbStorage` 换成了 tiers 口径），`put` 两张卡、`forget` 一张，断言副本里
     1 active + 1 tombstone 且墓碑文本被清空。
   - 读阶段：新进程重开同一 profile，断言 tier 为 `idb`、墓碑与活跃卡文本仍在；经服务器
     `POST /api/cards` 加一张 `server-note`，`vault.sync` 合并本地与服务器副本（报告
     `appliedToLocal` 等字段），再 `POST /api/cards/sync` 推送收敛后的本地副本，断言响应里
     client/server 卡数组一致、本地回读与服务器返回一致、服务器文件与收敛结果一致、`/cards`
     页面含两张活跃卡文本与 `pg-card-forgotten` 墓碑标记。
   - 17 项命名检查全部通过（`tier idb`，esbuild 174 inputs 拼接后 bundle 约 58 KB），结果写
     `test/browser/cards-run.json`；`package.json` 新增 `test:browser`，根 `test:browser` 串联
     storage → memory → playground；`verify.yml` 的 browser 作业新增
     `CORTEX_RESULTS_CARDS: /tmp/fresh-cards-run.json`，避免 CI 覆盖已提交证据（计划写「无需改
     工作流」，实际为了结果隔离补了这一处环境变量）。
3. **`parquet.ts` 实际能力与偏差**：
   - 容器：`PAR1` 头 + 数据区 + Thrift Compact `FileMetaData` + `<u32 footerLen>PAR1`；footer 上限
     64 MiB；未知字段按 compact type 跳过（含 LIST/SET/STRUCT、long-form 字段头、bool list）；
     `readStruct`/`readList`/`skipValue` 共享同一边界检查。
   - 扁平 schema：支持 7 种物理类型（`BOOLEAN/INT32/INT64/FLOAT/DOUBLE/BYTE_ARRAY/FIXED_LEN`）；
     拒绝 group、REPEATED、无 repetition、INT96、未知类型、空列名、根子数不符、无列。列 chunk 拒绝
     外部文件、无 metadata、path 不符、物理类型在 schema 与 row group 间变化、`numValues` 与行数
     不符、起止偏移越界、页越过数据区。
   - 页与编码：支持 `DICTIONARY_PAGE`（仅 PLAIN，字典数值/字符串经 `decodePlain`）、`DATA_PAGE` V1、
     跳过 `INDEX_PAGE`、拒绝 `DATA_PAGE_V2`；`PLAIN` 全物理类型（`BOOLEAN` 为 LSB bit-pack）；
     `RLE_DICTIONARY` 与旧 `PLAIN_DICTIONARY`（首字节 bit-width，随后 hybrid 索引）；hybrid 支持
     RLE run 与 bit-packed group、按声明值数截断、忽略 padding。**未做** BOOLEAN 的 RLE 值编码
     （遇到按不支持编码具名拒绝，计划里提过 BOOLEAN RLE，实际仅 PLAIN 布尔）。
   - 可选列的定义层：4 字节 LE 长度 + hybrid(bitWidth=1)；`defEnc != RLE`、越界、空块均具名拒绝；
     展开时按层 0 输出 `null`。
   - 压缩：`UNCOMPRESSED`（长度核对）、自实现 `SNAPPY`（varint 长度 + literal/copy1/2/4，含前三类
     copy 的全套越界/offset=0/越前拒绝）、`GZIP`（魔数/CM/flags/extra/name/comment/hcrc 解析 +
     包内 `inflateRaw` + ISIZE 核对，`data.length < 18` 先拒绝）；其余 codec 具名拒绝。
   - 输出：每行一个 `row` chunk，`id: row-N`，`cells` 为列名→文本（`null` 字符串），`text` 为
     `name=value` 以 tab 拼接，`labels {role:'row'}`，span 按行以 LF 投影；0 行 → `empty
     'parquet has no rows'`；错误统一 `decode-failed 'parquet: …'`。
   - 测试 `parquet.test.ts` **28 项**（含手写 Thrift Compact writer、全部拒绝分支、未知字段跳跃的
     long-form 字段头、负 zigzag 行数、RLE/bit-pack padding、Snappy 1/2/4 字节 copy 回溯、gzip 全部
     可选头字段与 ISIZE 错误），`parquet.ts` 100×4；`registry/builtin.ts` 注册为第 12 个适配器，
     `index.ts` 导出 `parquetAdapter`，`spi/contracts.ts` 注释加 `parquet`。
   - 实现期修掉的测试/fixture 错误：定义层与字典索引 bit-pack 取数错位、字典页缺首字节
     bit-width、set 未知字段声明长度多 1 导致后续字段错位、gzip 小页固定列载荷语义（FIXED 长 1
     只读首字节，改用单字节 ASCII 载荷与 `x=A/x=B` 断言）。
4. **互操作验收落地**：`tools/__tests__/test_parquet_interop.py` 4 项：pyarrow 四列小表
   （`id int64 / score float64 / name string / flag bool`，含 null）`compression='none'`、
   `use_dictionary=False`（PLAIN）；`compression='snappy'` + `use_dictionary=['name']`（字典 + 压缩 +
   null）；`row_group_size=2` 五行 + `compression='gzip'`；去掉末尾 4 字节的截断文件 →
   `decode-failed 'parquet: missing the PAR1 header or footer magic'`。第一项按 CLI summary 核对
   `table` 为排序后的列名（CLI 的 `table` 字段是排序集合，不是 schema 序），文本断言通过直连
   `parquetAdapter.decoder` 的短 node 脚本打印 chunk 文本逐行核对。`pyarrow>=18,<30` 已声明进
   `tools/requirements-dev.txt`（本地 26.0.0 实跑 4 passed）；所有 `write_table` 显式
   `data_page_version='1.0'`（CI 安装的 pyarrow 默认写 Data Page V2 曾致 3 项互操作失败，锁定写端后
   跨版本稳定）。`verify.yml` 的 Node 作业在 `pnpm test:tools` 之前已有 pip 安装 dev requirements，
   无需额外步骤。`test/browser/cards-run.json` 登记进 `tools/committed-readings.json` 为 `recomputed`
   （job `browser`），`cards-probe.mjs` 增加 `--check --committed --fresh` 只读比较模式（比较检查
   名/顺序/结果与 `survivesRestart`/`converged`，不比临时 origin 端口与 bundle 字节数），verify.yml
   browser 作业新增比较步骤并把 `/tmp/fresh-cards-run.json` 纳入 artifact，`docs/COMMITTED-READINGS.md`
   重生成后 30 条（12 one-shot / 9 recomputed / 9 input）。
5. **门禁读数（第 182 轮落地后）**：`cortex-playground` 200 tests / 17 files（`card-vault.test.ts`
   18 新增；`server.test.ts` 两处依赖墙上时钟的审批测试改为注入 `2026-12-26T12:00:00Z` 时钟——
   原硬编码 `expiresAt: 2026-12-27T00:00:00Z` 在沙箱时钟跨过该时刻后把合法决定判成 410，属时间炸弹
   类测试缺陷，一并修掉）；`cortex-ingestion` 271 tests / 25 files（`parquet.test.ts` 28 新增）；
   两包新增文件 100×4；`manual:check` 11 pages / 105 examples；`census:check` 1,294 orphans / 33
   groups（新增 `CARD_VAULT_TABLE`、`CardVault`、`CardVaultBackend`、`CardVaultOptions`、
   `openCardVault` 记入 `playground-surface`，`CardWriteOutcome`/`MergeOutcome` 因被 card-vault 引用
   离开孤儿表）；`install-smoke` 7 packages / 1,242 files / 5,382 KiB（ingestion 105 files 206 KiB，
   playground 63 files 128 KiB）；`coverage:gate` 380 files / 27 exempt / 0 ratcheted；`pnpm check`
   全绿。
6. **仍未做**：跨标签页锁与跨设备传输（现仅单页队列 + HTTP sync + 本地 IndexedDB 持久）；服务
   鉴权/租户隔离与断流恢复；LLM 提议器与生成式问答；卡与 `cortex-memory` 记录关联；Parquet
   余项（ZSTD/LZ4/BROTLI 等 codec、嵌套 schema、REPEATED、DELTA_* 编码、Data Page V2、INT96、
   加密/统计信息、parquet-testing 坏样本全套、BOOLEAN RLE 值编码）；OPFS 档浏览器探查；SQL DDL /
   DSN / Wiki / CodeGraph / 计划轨迹解码器。

---

## 33. 第 183 轮外部调研：SQL DDL 解码器（第 13 格式）与跨标签页卡片仓库锁（E12）

1. **SQL DDL 解析（语法面与竞品实现）**：
   - **语法来源**：PostgreSQL `CREATE TABLE` 文档的完整产生式是
     `CREATE [ [ GLOBAL | LOCAL ] { TEMPORARY | TEMP } | UNLOGGED ] TABLE [ IF NOT EXISTS ] name ( [ { column_name data_type [ DEFAULT ... ] [ column_constraint ... ] | table_constraint | LIKE parent ... } [, ...] ] )`，
     列约束为 `NOT NULL / NULL / CHECK / DEFAULT / GENERATED / UNIQUE / PRIMARY KEY / REFERENCES / IDENTITY`，
     表约束为 `CHECK / UNIQUE / PRIMARY KEY / EXCLUDE / FOREIGN KEY`；MySQL 额外有内联 `KEY idx (col)`、`COMMENT '...'`、`AUTO_INCREMENT`、表尾 `ENGINE=...`；SQLite 的类型名是任意标识符序列（affinity 规则）。标准 SQL 标识符可用双引号（转义 `""`），MySQL 用反引号，SQL Server 用 `[...]`（转义 `]]`）；字符串单引号、`''` 转义；注释为 `--` 行注释与 `/* */` 块注释。
   - **sqlparser-rs（Apache DataFusion 使用的 Rust 解析器）**：`Lexer → Token → Parser → Statement`；`Statement::CreateTable { name, columns: Vec<ColumnDef>, constraints, ... }`，`ColumnDef { name, data_type, options: Vec<ColumnOptionDef> }`，`ColumnOption` 枚举覆盖 `NotNull / Null / Default / Unique / ForeignKey / Check / PrimaryKey / ...`；通过 `Dialect`（`GenericDialect` / `AnsiDialect` / `PostgreSqlDialect` / `MySqlDialect`…）控制引号与保留字。要点是**token 来源位置 + 声明项列表**：列定义与表约束是同一层的两种项，这正是分块的天然边界。
   - **sqlglot（tobymao，Python）**：`parse_one(sql, read=dialect)` 把 DDL 也解析成 expression 树，支持 transpile/optimizer；**JSQLParser（Java）/ Druid SQL parser** 的 `CreateTable` 持有 `TableElementList`，元素恰是 `ColumnDefinition` 与 `TableConstraint` 两类。三者共同验证了「一个 CREATE TABLE = 列定义列表 + 表约束列表」这一结构判断。
   - **自研 vs 引入 npm 的取舍**：候选有 `node-sql-parser`（多方言、依赖较重、AST 不可控且分支无法被本仓 100% 覆盖门度量）、`sql-parser-cst`（保留 CST）。本仓全部解码器均零运行时依赖、按 100% statements/branches/functions/lines 验收；DDL 作为知识提取只需要表名/列名/类型/约束/注释等结构，不需要表达式求值与转译。因此**自研 tokenizer + 递归下降子集**：token 带精确码点位置（保证 span 重读不变量），未知语句/不支持的 CREATE 形态**具名拒绝**（`decode-failed 'sql: ...'`）而不是猜测。诚实边界：不是 SQL 处理器——不读 `ALTER` / `INSERT` / `SELECT`（具名拒绝）、不读 `CREATE TABLE ... AS` / `LIKE`、不解析 CHECK 表达式内部、不展开 `GENERATED` 表达式。
   - **权威测试方法与资产**：SQLite 的 `sqlite3`（Python 标准库）可 `executescript` 真实执行 DDL 并用 `PRAGMA table_info` / `sqlite_master` 读回表与列，作为**生产者边界的互验**（与 `test_parquet_interop.py` 用 pyarrow 写真实文件同构）；参考是 PostgreSQL 文档、sqlparser-rs 的 `sqlparser_common.rs` 方言用例与 JSQLParser 的 `CreateTable` 测试。
2. **跨标签页写串行化（Web Locks API 与竞品实践）**：
   - **W3C Web Locks API**：`navigator.locks.request(name, options, callback)` 在获得锁后调用回调，回调返回的 Promise settle 时**自动释放**；同源内的其它标签页/worker/iframe 对同名锁排队；`mode` 可 `exclusive`（默认）或 `shared`；另有 `ifAvailable`（不等待，拿不到给 `null`）、`steal`、`signal`（AbortSignal 超时/中止）；`query()` 可观测 held/pending；持锁标签页关闭时锁自动释放。锁只作用于同源。本仓 `cortex-storage` 的 `writer-claim` 已用 `ifAvailable: true` 做「谁是 origin 写者」的**声明式选举**（不需要等待）；卡片仓库要解决的是「同一行读改写」的**阻塞式互斥**——对象不同：不是选主，而是把 `get → merge → put` 串成一个不可交错的临界区。
   - **竞品/实践结论**：Dexie.js 依赖 IndexedDB 事务（同事务内对象存储互斥），但跨 `get()`/`put()` 两次事务没有 CAS/版本戳，多标签页并发写会**静默丢更新**（社区结论：无隐式版本戳、无 CAS、`onversionchange` 只通知 schema 变更）；Dexie 4 的 liveQuery 通过跨 tab 通知解决**读新鲜度**，不解决**写互斥**；PouchDB 用整份文档的版本树与冲突记录做复制层；Automerge/Fireproof 用 CRDT 合并而非锁；MDN 文档示例本身用 `navigator.locks.request` 做跨 tab 的 leader election / 资源串行化。本仓 `cards.ts` 已具备可交换、幂等的合并（版本向量 + `{counter, replica}` 戳 + delete-wins），所以锁只需要保护「读 → 写」这一个临界区，而不需要改变合并协议——这使「同页 Promise 链 + 跨页 Web Lock」两层串行化语义正交。
   - **设计边界**：`CardVaultOptions.lock?: CardVaultLock`（`(name, task) => Promise<T>`），`webLockPort(manager)` 把 `navigator.locks` 适配为 `mode:'exclusive'` 的端口；锁名 `cortex-card-vault:<table>:<replica>`（不与 `cortex:writer:` 冲突）。无 `lock` 选项时行为与第 182 轮逐字节一致（向后兼容）；提供时整个读改写（含 `sync`）在锁内运行，抛出时锁自动释放、页面 Promise 链继续。精确约束：`webLockPort` 对 `manager.request` 的存在性具名校验；不提供超时/`steal`（不等待即放弃会重新引入丢更新，`steal` 会抢占正在写者）。
   - **权威测试与消融**：WPT `web-locks/` 套件是本 API 的浏览器一致性标准（acquire / mode-exclusive / held / query / signal 等约 384 个 subtest，稳定测试近全绿），本仓不冒充 WPT 成绩；验收用真实 Chromium **两个标签页**（同 profile 同 origin、共用一个 IndexedDB 库）的对照实验：**无锁**并发写 → 两者都读到旧快照导致其中一张卡丢失（丢失更新的实证），**有锁**并发写 → 两张卡都在；再加入锁下 `forget` 与 `put` 并发 → 墓碑与新卡并存。这是对 E11 的消融验证，也把“跨标签页锁未声明”的边界闭合为 E12。
3. **为什么这样切（R183）**：格式宽度继续走最便宜余项——SQL DDL（`.sql`/`.ddl`）；产品侧把 E11 遗留的跨标签页边界做成可度量的锁端口并用两标签页消融实验证明它有效，比再加一个页面更能提升「双端记忆存储协同」的成熟度。

---

## 34. 第 183 轮计划

1. **`cortex-playground/src/card-vault.ts`（扩展，保持 100×4）**：
   - 新增类型与导出：`CardVaultLock = <T>(name: string, task: () => Promise<T>) => Promise<T>`、
     `WebLockManagerLike = { request(name: string, options: { readonly mode: 'exclusive' }, callback: () => Promise<unknown>): Promise<unknown> }`、
     `webLockPort(manager: unknown): CardVaultLock`（校验 `request` 是函数，否则抛
     `webLockPort needs a lock manager with request`）；`CardVaultOptions.lock?: CardVaultLock`。
   - 选项校验：`lock` 提供但不是函数 → `openCardVault needs a lock function`。
   - 锁名 `cortex-card-vault:${table}:${replica}`；`queue` 的每个任务在 `lock` 内执行（先拿锁再执行，页面链与跨页锁两层串行；失败只 settle 调用方）；不传 `lock` 时完全沿用原行为。
   - 导出 `webLockPort` 进 `index.ts`（类型 `CardVaultLock`、`WebLockManagerLike` 同步导出）。
2. **`card-vault.test.ts`（新增约 8 项，覆盖新增分支）**：`webLockPort` 校验 manager（null/缺 request）、传 `mode:'exclusive'` 与锁名、原样返回任务结果、任务抛错透传；`openCardVault` 拒绝非函数 lock；带 lock 的 put/forget/sync 都在锁内并先读后写；锁释放后页面链继续；锁名随 table 变体；失败后下个任务仍拿到锁。
3. **真实 Chromium 双标签页消融探查（扩展 `test/browser/cards-probe.mjs` + `cards-page.html`）**：
   - 新增第三阶段 `crossTab`（第三次 launch，两个 CDP target 同 profile/origin）：两页都
     `openBrowserStorage({ tiers: ['idb'], idbDatabaseName: DB, onSecondTab: 'allow' })` 并各自打开
     `replica: 'tabs'` 的 vault。
   - **无锁对照**：两页用带延迟的 backend（`get`/`put` 各延迟若干毫秒）并发 `put('race-a')`/`put('race-b')`；
     两页都读完才写 → 最终副本恰剩 1 张卡（丢失更新实证）。
   - **有锁**：两页以 `webLockPort(navigator.locks)` 并发 `put('lock-a')`/`put('lock-b')` → 两张都在；
     再并发 `forget('lock-a')`（页 1）与 `put('lock-c')`（页 2）→ 墓碑 `lock-a` 与 `lock-c` 并存，活跃卡数正确。
   - 记录并断言第二页 `writer.acquired === false`（同库共享，非写者声明）、每页锁名为
     `cortex-card-vault:playground:tabs`；`summary.serialised` 写入报告；`--check` 比较新增
     `serialised` 标记；重新生成 `cards-run.json`。
4. **`cortex-ingestion/src/adapters/structured/sql.ts`（新增，第 13 个内置解码器，100×4）**：
   - 格式 `sql`，版本 `1`，扩展名 `.sql` / `.ddl`；探测：空 → `empty`；hint/扩展 → 0.95；跳过前导空白与注释后首个词为 `CREATE`（大小写不敏感）→ 0.85；否则 mismatch。
   - tokenizer：word（含 `_`/`$`/非 ASCII）、quoted identifier（`"…"`/`` `…` ``/`[…]`，双写转义）、单引号串（`''` 转义）、number、punct（`( ) , ; .`）与其它单字符；`--` 行注释、`/* */` 块注释；未终止的串/标识符/块注释 → `decode-failed 'sql: unterminated ... at code point N'`。
   - 语句切分：顶层 `;` 分割；每句 span 为首 token 起点到分号（含）或末 token 终点；`text` 为原文切片。
   - 支持语句：
     - `CREATE [OR REPLACE] [TEMP|TEMPORARY] TABLE [IF NOT EXISTS] [schema.]name ( … ) [表尾选项忽略]`：
       项分两类——列定义（列名 + 类型原文 + 约束扫描）与表约束（`[CONSTRAINT n] PRIMARY KEY (cols)` / `UNIQUE (cols)` / `FOREIGN KEY (cols) REFERENCES t (cols)` / `CHECK (…)` / MySQL `KEY|INDEX name (cols)`）。
       `kind:'symbol'`，`id: table-<label>`（重复名加序号），`labels {role:'table', name, columns, ...(schema/temporary/primaryKey/unique/references/indexes)}`，
       `cells` 为列名 → 列声明原文（trim 后的切片）。
     - `CREATE [OR REPLACE] [TEMP|TEMPORARY] VIEW [IF NOT EXISTS] [schema.]name [(cols)] AS <query>`：
       `role:'view'`，`cells {name, ...(columns), query}`。
     - `CREATE [UNIQUE] INDEX [CONCURRENTLY] [IF NOT EXISTS] name ON [schema.]table (cols) [WHERE …]`：
       `role:'index'`，`cells {name, table, columns, unique}`。
     - `CREATE TYPE [schema.]name AS ENUM ('a', …)`：`role:'enum'`，`cells {name, values}`。
     - `COMMENT ON TABLE|COLUMN|VIEW|INDEX <target> IS 'text'`：`kind:'block'`，`role:'comment'`，`cells {target, comment}`。
   - 拒绝（`decode-failed 'sql: …'`，逐句收集，不中断其它合法语句）：未知/不支持语句（`unsupported statement "INSERT" at code point N`）、`CREATE TABLE … AS`/`LIKE`、无列清单、无列、列无类型、重复列名、括号不平衡、`CREATE TABLE/VIEW/INDEX/TYPE` 缺名/缺子句、`COMMENT ... IS NULL` 等；空文件 / 只有分号 → `empty 'sql source has no statements'`。
5. **互操作验收 `tools/__tests__/test_sql_interop.py`**：用 Python 标准库 `sqlite3` 执行同一份 DDL（表、约束、索引、视图、注释），用 `sqlite_master` / `PRAGMA table_info` 核对表/列/索引/视图与解码器输出的 `cells` 表列集合一致；再对含非 DDL 语句的文件断言 `decode-failed` 具名拒绝与 exit 1。
6. **文档与门禁**：`cortex` 英文设计稿（头部 thirteen slices / round 183、§4 `sql` 行与段、§7.8 补跨标签页锁、§9 E12 行并闭合、§10 读数）、README 与两包 README（编译示例，`manual:check` 例数）、普查重建、`pnpm check` exit 0；`cortex-docs` 本文件 §33/§34 + 落地记录、`03`/`04`/`07`/`10`；`cards-run.json` 重生成并同步读数登记；CI 全绿、告警复核。
7. **未做（下一步）**：SQL DDL 余项（`ALTER TABLE`、`CREATE TABLE AS`、分区表、函数/触发器/过程、MySQL 全量语法、方言差异表）；跨设备传输/加密静态存储/服务鉴权；卡与 `cortex-memory` 记录关联；DSN/Wiki/CodeGraph/计划轨迹解码器；Parquet 嵌套/REPEATED/Data Page V2/INT96/更多 codec；LLM 提议器。

---

## 35. 第 183 轮落地记录

1. **`cortex-ingestion` 第 13 个内置解码器 `sql`（`src/adapters/structured/sql.ts`，约 830 行，100×4）**：
   - `sqlAdapter` 注册进 `builtin.ts`（第 13 位）、`index.ts` 导出、`spi/contracts.ts` 的格式注释补齐；格式 `sql` / 版本 `1` / 扩展名 `.sql`、`.ddl`；探测：空 → `emptyProbe`；hint 或扩展 → 0.95；tokenize 成功且首 token 为词 `CREATE`（大小写不敏感）→ 0.85；其余 mismatch。
   - tokenizer 按码点切分：空白、`--` 行注释、`/* */` 块注释（未闭合 → `unterminated block comment at code point N`）、word（`[A-Za-z_$]` 起，`[A-Za-z0-9_$]` 或 >0x7f 续）、number、punct `( ) , ; .`、单引号串（`''` 转义，未闭合 → `unterminated string literal at code point N`）、三种引用标识符 `"…"` / `` `…` `` / `[…]`（双写闭合字符转义，含 `]]`；未闭合 → `unterminated quoted identifier at code point N`）。
   - 语句按顶层 `;` 切分，`span` 为首 token 起点到分号（含）或末 token 终点，`text` 为原文切片；空 / 仅分号 / 仅注释 → `empty 'sql source has no statements'`。
   - `CREATE [OR REPLACE] [TEMP|TEMPORARY] TABLE [IF NOT EXISTS] [schema.]name ( … )` → `symbol`，`id: table-<qualified>`（重名 `-2`/`-3`），`labels { role:'table', name, columns, schema?, temporary?, primaryKey?, unique?, references?, indexes? }`，`cells` 列名→列声明原文；列类型取到首个约束关键字（`COLUMN_CONSTRAINT` 集合）；表约束 `PRIMARY KEY` / `UNIQUE [KEY|INDEX] [name]` / `FOREIGN KEY [name] … REFERENCES` / `CHECK (…)` / MySQL `KEY|INDEX [name]`；`REFERENCES` 记 `col -> t(cols)`，`KEY`/`INDEX` 记 `name(cols)` 或 `cols`；列级 `REFERENCES t`（可无列清单）也收集；表尾 `ENGINE=…` 忽略。
   - `CREATE VIEW … AS <query>`（`role:'view'`，可选列清单）、`CREATE [UNIQUE] INDEX [CONCURRENTLY] … ON table (cols) [WHERE]`（`role:'index'`，`cells {name, table, columns, unique}`）、`CREATE TYPE … AS ENUM (…)`（`role:'enum'`，`cells {name, values}`）、`COMMENT ON TABLE|COLUMN|VIEW|INDEX <target> IS '<text>'`（`kind:'block'`，`role:'comment'`，`labels.target` 如 `table:app.users`、`column:app.users.email`，`cells {target, comment}`，`''` 反转义）。
   - 具名拒绝（均 `decode-failed 'sql: …'`，逐句 try/catch，不隐藏同文件后续合法语句）：`unsupported statement "<HEAD>" at code point N`、`CREATE TABLE needs a name at code point …`、`CREATE TABLE "t" has no column list` / `declares no columns` / `has a column definition starting with "…"` / `column "x" in table "t" has no type` / `declares column "x" twice`、`uses AS|LIKE, which this decoder does not read`、`has PRIMARY without KEY` / `FOREIGN without KEY` / `has a foreign key without REFERENCES` / `has a CONSTRAINT with no name` / `has an unsupported constraint starting with "…"`、`readParenItems` 的 `needs a parenthesised list` / `has an empty item` / `has a trailing comma` / `has unbalanced parentheses`、VIEW 的 `has no AS clause` / `empty query`、INDEX 的 `has no ON clause` / `the table of index "ix" needs a name…` / `the column list of index "ix" needs a parenthesised list`、TYPE 的 `uses a form other than AS ENUM…` / `needs a parenthesised list` / `has an enum value that is not a string literal` / `has an empty enum`、COMMENT 的 `needs ON after COMMENT` / `COMMENT ON <X> is not read` / `COMMENT ON COLUMN "x" names no table` / `has no IS clause` / `has no comment string` / `IS NULL is not read` / `needs a string literal`、`CREATE OR expects REPLACE`、`CREATE UNIQUE is only read before INDEX`、`unsupported statement "CREATE <OBJ>"`、单独 `CREATE` → `unsupported statement "CREATE nothing"`。
2. **`cortex-playground` 跨标签页锁端口（`card-vault.ts` 约 230 行，100×4）**：
   - 新增导出 `CardVaultLock = <T>(name: string, task: () => Promise<T>) => Promise<T>`、`WebLockManagerLike`、`webLockPort(manager: unknown): CardVaultLock`（非 manager / 无 request → `webLockPort needs a lock manager with request`；内部 `locks.request(name, { mode: 'exclusive' }, task)`）；`CardVaultOptions.lock?: CardVaultLock`（提供但非函数 → `openCardVault needs a lock function`）。
   - 锁名 `cortex-card-vault:${table}:${replica}`；队列任务 `gated = () => (lock === undefined ? body() : lock(lockName, body))`，`run = tail.then(gated, gated)`；无 `lock` 时行为与 R182 逐字节一致；锁拒绝只 settle 调用方、不毒化队列；`read` 也走同一队列与锁。
   - `index.ts` 导出 `webLockPort` 与类型；头部导语加 "with an optional cross-tab lock"。
3. **真实 Chromium 双标签页消融（`cards-probe.mjs` + `cards-page.html`，22 项检查全过）**：
   - 偏差（如实记录）：① 首版用带 `setTimeout` 延迟的 backend 制造交错，但在同一 Chromium 的隐藏标签页里定时器被节流，两页实际完全串行（`locked` 出现 4 张），改为 `BroadcastChannel('cortex-cards-probe')` 消息屏障（`arrive`、`holding`/`requesting`），`waitFor` 5s 超时并拒绝（附 seen inbox）；② 快照读 op 不经屏障 backend（直接用 `opened.storage`）；③ 每页在 `put` 后还有一次锁内 `read`，因此 `lockNames.length === 4`（原计划按 2 估算）；④ 两页共享同库时第二页 `writer.acquired === false`（原计划断言两页 writer 一真一假，实现为 `(first.acquired===true) !== (second.acquired===true)`）。
   - 读数：`cards-run.json` `summary {checks:22, passed:22, failed:0, survivesRestart:true, converged:true, serialised:true}`；无锁并发后副本只剩 `race-a`（丢失 `race-b` 之一），有锁后 active 为 `['lock-a','lock-b','race-a']`，锁下 forget/put 并发后 active `['lock-b','lock-c','race-a']`、deleted `['lock-a']` 文本 `''`；两页 tier 均 `idb`；报告新增 `phases.crossTab`，`--check` 比较 `serialised`。
   - 第五项新检查名：`two tabs share the IndexedDB tier with one origin claim between them`、`two unlocked tabs lose one of two concurrent writes`、`the lock port names the vault row in both tabs and the unlocked path takes no lock`、`with the web lock both concurrent writes survive`、`a locked forget and a locked put keep both the tombstone and the new card`。
4. **测试与互验**：`cortex-ingestion` 298 tests / 26 files（`sql.test.ts` 27 新增，100×4）；`cortex-playground` 207 tests / 17 files（`card-vault.test.ts` 25，新增 7 项覆盖 `webLockPort` 拒绝/传参/透传、锁名随 table/replica 变化、有锁/无锁双仓库丢更新对照、锁拒绝后队列存活、锁内同步 read）；`tools/__tests__/test_sql_interop.py` 4 项通过（SQLite `executescript` + `sqlite_master` / `PRAGMA table_info` 与解码器输出比对；含 `COMMENT ON` 的 CLI 摄入 7 chunks / 7 anchors / 0 refusals；`INSERT` 被具名拒绝且不隐藏前表；缺 `KEY` 的 `PRIMARY` 拒绝 exit 1）。
5. **门禁读数（第 183 轮落地后）**：`manual:check` 11 pages / 107 examples（+2：sql 示例、带锁 vault 示例）；`census:check` 1,297 orphans / 33 groups（新增 `CardVaultLock`、`WebLockManagerLike`、`webLockPort` 记入 `playground-surface`，无移除）；`install-smoke` 7 packages / 1,245 files / 5,405 KiB（ingestion 108 files 226 KiB，playground 63 files 131 KiB）；`coverage:gate` 381 files / 27 exempt / 0 ratcheted；`docs:crosscheck` 82/83 标记（1 跳过）；`readings:check` 30 条；`ledger:check` 44 行 0 gap；`format` 全过；`pnpm check` 待 CI 确认。
6. **仍未做**：SQL DDL 余项（`ALTER` / `DROP` / `CREATE TABLE AS` / 分区表 / 函数触发器等 `CREATE` 形态 / `SELECT` / PL 体）；跨设备传输、静态加密、锁超时/`steal`/`query`、服务鉴权；卡与 `cortex-memory` 记录关联；DSN / Wiki / CodeGraph / 计划轨迹解码器；Parquet 嵌套/REPEATED/Data Page V2/INT96/更多 codec；LLM 提议器与生成式问答。

---

## 36. 第 184 轮外部调研：导出层（`cortex-export`）与本体格式的权威资源

1. **Open Knowledge Format（OKF，v0.3）**：Google Cloud 团队（Sam McVeety / Amir Hormati）2026-06-12 发布、Apache-2.0、2026-11-18 迁至 `open-knowledge-format/open-knowledge-format`；v0.3 收紧一致性规则、`sources`/`generated`/`verified`/`status`/`stale_after` 信任信号、`superseded_by`、bundle 级 `title`/`description`/`license` 与 `x-` 扩展键。规范本体就是「目录 + Markdown + YAML frontmatter」：每个非保留 `.md` 必有可解析 frontmatter 且 `type` 非空；`index.md`、`log.md` 为保留文件；链接用标准 Markdown link；无需 SDK（「能 cat 就能读」）。本仓实现：`okf` 导出器产出 `index.md` + 每概念一个 `.md`（frontmatter `type`/`title`/`description`/`tags`）+ 可选 `log.md`，不做自定义 YAML 解析器以外的第三方依赖。
2. **OBO Flat File 1.4 与 OBO Graphs（obographs）**：OBOF 1.4 为 BNF 规范并给出到 OWL 2 DL 的映射（IAO/OBOInOwl 词汇）；`[Term]`/`[Typedef]` 帧 + tag-value（`id`、`name`、`namespace`、`def`、`synonym`、`is_a`、`relationship`、`is_obsolete`），header 有 `format-version`/`data-version`/`ontology`。OBO Graphs 是 geneontology/obographs 的 JSON/YAML 图模型：`graphs[].nodes[]`（`id`/`lbl`/`type`/`meta`）、`edges[]`（`subj`/`pred`/`obj`，`is_a` 与关系名）、`meta.basicPropertyValues`；basic 级（99% 场景）与 expressive 级（OWL 公理）两层。本仓实现 `obo` 与 `obo-graphs-json`（基础级，节点/边/meta），诚实标注不覆盖 expressive 公理与 YAML 变体。
3. **W3C RDF 1.1 语法族与 JSON-LD 1.1**：Turtle 的字符串/数字/布尔简写、`a` 谓词、前缀与 QName 分区；N-Triples（`application/n-triples`）、N-Quads（`application/n-quads`，第 4 列为图名）、TriG（`application/trig`，`GRAPH <g> { … }` 与 `<g> { … }`）、RDF/XML（`application/rdf+xml`，striped `rdf:Description`/property element，QName 要求决定可序列化的谓词集合，非法 local name 具名拒绝）、JSON-LD 1.1（`application/ld+json`，expanded 形式 `@id`/`@type`/`@value`/`@language`/`@type`/`@graph`）。cortex-core 已有 `Term`/`Quad` 值模型、`canonicalQuads`、`serializeNTriples` 与 SHACL 快照转换，可直接作为导出层输入，不需要另造图模型或引入 npm 依赖。
4. **OWL 2 三种结构语法**：Functional Syntax（`Ontology(<iri> Declaration(Class(...)) SubClassOf(...) AnnotationAssertion(...) …)`，官方 structural specification 的语法）、OWL/XML（`http://www.w3.org/2002/07/owl#` 命名空间、与 Functional Syntax 一一对应的 XML 元素，允许完整 `IRI=` 属性）、Manchester Syntax（`Prefix:` 头 + `Class:`/`ObjectProperty:`/`Individual:` 帧，面向人读）。OWL 2 文档明确：RDF/XML 是唯一必需交换语法，其余为可选；本仓从 RDF 图抽取 OWL 子集（类/子类/等价/不相交、对象/数据/注解属性及特征、domain/range、个体类型、label/comment 注解、imports/versionInfo）再渲染三种语法，未建模的公理保持 RDF 图形式，不冒充完整 OWL 2 structural 映射。
5. **SPARQL 1.1 查询结果四格式（W3C Rec 2013-03-21）**：JSON（`application/sparql-results+json`，`head.vars` + `results.bindings` 或 `boolean`，项为 `uri`/`literal`+`xml:lang`/`datatype`/`bnode`）；XML（`http://www.w3.org/2005/sparql-results#` 的 `sparql`/`head`/`variable`/`results`/`result`/`binding`/`uri`/`literal`/`bnode`/`boolean`）；CSV（`text/csv`，表头不含 `?`、CRLF、RFC 4180 引号、术语按 SPARQL STR 退化、未绑定为空字段、有损）；TSV（`text/tab-separated-values`，表头含 `?`、Turtle 术语语法、禁用三引号长串、数值缩写、`\t`/`\n`/`\r` 转义）。四者语义不等价（CSV 有损）须在文档与测试中显式记录。
6. **竞品与第三方库对比**：`rdflib`（RDF/XML、N3、NT、N-Quads、Turtle、TriX、Trig、JSON-LD 序列化 + SPARQL 结果包装）、Apache Jena、RDF4J、n3.js、jsonld.js、Owlready2（owlready2 导出 NT/RDFXML?）、OWLAPI、funowl（Functional Syntax）、ROBOT（OBO↔OWL）、obographs、pyLODE。取舍：RDF 家族与 OWL 结构语法实现量可控（本仓只需写出、不需完整解析器），而引入 `n3`/`jsonld`/`rdflib` 的 JS 等价物会带来依赖与覆盖率门不可控；沿用 R169/R181/R183 的「零运行时依赖 + 纯函数值 → 文本」原则自研导出器，同时用 `rdflib`（已在 `tools/requirements-dev.txt`）与 `pyoxigraph` 作为外部验证器做真实往返互验（导出 → rdflib 解析 → 图同构比对）。
7. **内容协商与元数据**：RFC 9110 `Accept`（`type/subtype;q=`、`*/*`、`text/*`、`q=0` 排除）与 RFC 6906 `profile` 参数；媒体类型注册（`text/turtle`、`application/n-triples`、`application/n-quads`、`application/trig`、`application/rdf+xml`、`application/ld+json`、`text/owl-functional`、`application/owl+xml`、`text/owl-manchester`、`application/sparql-results+json`、`text/csv`、`text/tab-separated-values`、`text/markdown`、`text/obo`）。同媒体类型冲突用输入 kind 过滤（CSV 表格 vs SPARQL CSV）与 `profile` 匹配（SKOS/SHACL 的 Turtle）分离；变体用显式 `variant` 参数（Turtle/TriG 的 `compact`/`full`）。
8. **权威测试集**：W3C RDF 1.1 Turtle/N-Triples/N-Quads/TriG/RDF-XML test suites、JSON-LD 1.1 test suite、SPARQL 1.1 test suite、OWL 2 conformance（Functional/XML/Manchester 互换）、OBO Foundry 公开本体（如 GO/ECO 片段）、OKF 官方 samples。本轮以「自产规范向量 + rdflib/pyoxigraph 真实解析往返」为主证据，W3C 整套尚未接入，明确标注不冒充。

## 37. 第 184 轮计划：`cortex-export` 新包首版 + `cortex-ingestion` 的 `turtle` 解码器

1. **新包 `packages/cortex-export`**（`@agentix-e/cortex-export`，依赖 `@agentix-e/cortex-core` 的 `./ontology`，零新增运行时依赖）：
   - `src/model.ts`：`ExportFormat`（19 个：`turtle`、`ntriples`、`nquads`、`trig`、`rdfxml`、`jsonld`、`owl-functional`、`owl-xml`、`manchester`、`skos`、`shacl`、`sparql-json`、`sparql-xml`、`sparql-csv`、`sparql-tsv`、`csv`、`tsv`、`okf`、`obo`、`obo-graphs-json`——20 个）、输入判别联合（`graph`/`table`/`select`/`ask`/`skos`/`shacl`/`okf`/`obo`）、`ExportArtifact`、`ExportOptions`、`ExportError`。
   - `src/terms.ts`：复用 core 的 `Term`/`Quad`；`termKey`、`escapeLiteral`、`escapeIri`、数值/布尔简写、`compactIri`、`qname`、`generatePrefixes`。
   - `src/formats/*`：turtle（+trig 共用行渲染；`compact`/`full` 两变体）、ntriples/nquads、rdfxml、jsonld、owl（一个 OWL 模型抽取，三种结构语法渲染）、skos、shacl、sparql（四格式）、tabular（csv/tsv）、okf（`index.md` + concept `.md` + `log.md`）、obo/obo-graphs-json。
   - `src/negotiate.ts`：RFC 9110 `Accept` 解析（q 值/通配/`q=0`/`profile` 参数）与 `negotiate(accept, { kind })`；`exportMetadata()` 返回 20 条元数据（媒体类型、扩展名、输入 kind、变体）。
   - `src/export.ts`：`exportKnowledge(input, format, options?)` 统一入口（具名拒绝：未知格式、输入 kind 不匹配、未知变体、非法输入），`src/index.ts` 出桶。
2. **互验**：`tools/__tests__/test_export_interop.py`：用 rdflib 7.x 解析本包导出的 Turtle/TriG/N-Quads/N-Triples/RDF-XML/JSON-LD 并做图同构（`rdflib.compare.to_isomorphic`）比对；SPARQL 四格式用 rdflib 的结果解析器或结构断言；OBO/OBO-Graphs 用结构断言；`pyoxigraph` 可用于 RDF 1.2 对照（若有必要）。
3. **`cortex-ingestion` 第 14 内置格式 `turtle`**：按码点 tokenizer 的 Turtle 1.1 解析子集（`@prefix`/`@base`/`PREFIX`/`BASE`、IRIREF、PNAME_LN、字面量含数字/布尔/语言标签/`^^`、`a`、`;`、`,`、`.`、`[]` 匿名节点与空白节点标签、`()` 列表可选不做/具名拒绝），产出 `symbol`/`triple` chunk（主语→谓词→宾语，span 到码点），畸形具名拒绝；与导出器形成 round-trip 互验。**范围控制**：本轮先做 `turtle`；`ntriples`/`nquads`/`trig`/`rdfxml`/`jsonld` 等本体格式排入后续轮。
4. **`cortex-playground`**：本轮把 `cortex-export` 接进门户服务端的导出路由（`GET /api/export?format=…` 或 `Accept` 协商，基于已有内存知识/能力数据），或至少新增 `export` 视图（若服务端结构不允许则以 `playground` 的 portal 页面导出按钮实现）。待服务端代码核对后定。
5. **文档**：`cortex` 新增 `docs/DESIGN-EXPORT.md`（高层设计：契约、格式矩阵、协商、边界与外部参考），根 README 与 `packages/cortex-export/README.md`（含可编译示例），`packages/cortex-ingestion/README.md` 的 `turtle` 行与示例，`docs/USER-MANUAL.md` 若有导出相关段落补齐；`cortex-docs` 本 PLAN §36/§37/§38 落地记录、`03`/`04`/`07`/`10` 追加。
6. **未做清单**：OKF `sources`/`verified` 信任信号完整写入与校验器；OBO expressive 公理、OBO Graphs YAML 变体；OWL 2 完整结构映射（Restrictions、Union/Intersection、property chains 等）；RDF 1.2 语法（triple terms 在 Turtle/RDF-XML 的写法）；Turtle 列表/嵌套匿名节点语法；其余本体解码器（N-Triples/N-Quads/RDF-XML/JSON-LD/OWL/Manchester/SKOS/SHACL/SPARQL 结果/OKF/OBO/OBO Graphs）；W3C 官方测试套件全量接入；`cortex-playground` 的导出 UI。

---

## 38. 第 184 轮落地记录：`cortex-export` 新包（20 格式 + 内容协商）+ `turtle` 解码器（第 14 内置格式）+ 门户导出路由

1. **新包 `packages/cortex-export`（`@agentix-e/cortex-export` v0.1.0，依赖仅 `@agentix-e/cortex-core` 的 `./ontology`，零新增运行时依赖）**：
   - `src/model.ts`：`EXPORT_FORMATS`（20 个，按目录/tie-break 顺序：`turtle`、`ntriples`、`nquads`、`trig`、`rdfxml`、`jsonld`、`owl-functional`、`owl-xml`、`manchester`、`skos`、`shacl`、`sparql-json`、`sparql-xml`、`sparql-csv`、`sparql-tsv`、`csv`、`tsv`、`okf`、`obo`、`obo-graphs-json`）；`InputKind`（`graph`/`table`/`select`/`ask`/`skos`/`shacl`/`okf`/`obo`）；`GraphInput`（`quads`、可选 `graphs` 与 `prefixes`）、`TableInput`、`SelectInput`/`AskInput`、`SkosInput`、`ShaclInput`、`OkfInput`、`OboInput`；`ExportError` 五个封闭 code：`unsupported-format`、`unknown-variant`、`input-mismatch`、`invalid-input`、`unsupported-term`。
   - `src/catalog.ts`：20 行目录（媒体类型、扩展名、`inputKinds`、`variants`、`profile`、描述）；SKOS/SHACL 共用 `text/turtle` 以 RFC 6906 `profile` 区分（`http://www.w3.org/2004/02/skos/core#` / `http://www.w3.org/ns/shacl#`）；`turtle`、`trig` 两变体 `compact`/`full`，`jsonld` 为 `expanded`，其余 `standard`。
   - `src/prefixes.ts`/`terms.ts`/`guards.ts`/`xml.ts`：前缀映射与缩写、术语渲染（字面量/IRI 转义、数字与布尔简写、`codePointCompare` 规范排序）、输入 kind 守卫、XML 文本转义。
   - `src/formats/*`（11 文件）：Turtle（`compact` 用已用前缀、数字/布尔简写；`full` 全 IRI）、N-Triples、N-Quads、TriG（默认图 + 具名图块）、RDF/XML（striped 节点元素、NCName 谓词约束、生成前缀 `ns1`/`ns2` 复用）、JSON-LD 1.1 expanded（`@id`/`@type`/`@value`/`@language`/`@graph`）、OWL 三语法（共享一个 `OwlModel`：本体 IRI/imports/声明/subClassOf/equivalentClass/disjointWith/属性 subPropertyOf·domain·range·7 特征/注解/个体类型，IRI 全写）、SKOS、SHACL、SPARQL 四格式、CSV/TSV、OKF v0.3（`index.md` + `concepts/<slug>.md`）、OBO 1.4 与 OBO Graphs basic JSON。
   - `src/export.ts`：`EXPORTERS` 完整记录表 + `exportKnowledge(input, format, options?)` + `exportMetadata()`；`src/negotiate.ts`：`parseAccept`（缺 `/`/空侧丢弃、`q` 越界钳制、非法 `q`→0、引号剥离、`profile` 参数）与 `negotiate(accept, { kind?, variant? })`（kind 过滤 → profile 匹配（无 profile 的 range 只匹配无 profile 项，`*/*` 除外）→ q → 特异性（type 4/subtype 2/profile 1）→ 目录顺序 final tie-break；无匹配返回 `undefined`）。
   - `src/index.ts` 出桶；README（含可编译 `ts` 示例）；`docs/DESIGN-EXPORT.md`（契约、20 格式矩阵、协商、子集边界、外部证据、依赖取舍、门户集成、状态）。
   - 测试 7 文件 99 项（`terms`/`rdf`/`owl`/`vocab`/`results`/`documents`/`registry`），全可执行文件覆盖率 **100×4**；`src/index.ts` 按「nothing-to-execute」登记进 `tools/coverage-per-file-baseline.json`（豁免 27→28）。
2. **`cortex-ingestion` 第 14 内置格式 `turtle`（`packages/cortex-ingestion/src/adapters/structured/turtle.ts`，约 620 行，100×4）**：
   - 格式 `turtle` / 版本 `1` / 扩展名 `.ttl`、`.turtle`；探测：空→`emptyProbe`；hint/扩展→0.95；`looksLikeTurtle`（`@prefix`/`@base`/`PREFIX`/`BASE` 开头或 `<iri>`/`_:x` 起的三元组）→0.85；否则 mismatch。
   - 按码点 tokenizer：注释 `#` 到行尾；IRIREF（拒绝未闭合/非法字符，`\uXXXX`/`\UXXXXXXXX` 检查范围与代理区）；短字符串 `"…"`/`'…'`（长串 `"""`/`'''` 按码点拒绝、裸换行与未闭合拒绝）；`@prefix`/`@base`、语言标签、非法 `@` 词元；空白节点标签 `_:…`；`prefix:local` 与默认前缀 `:`（local 可含内部点，末尾点不属 local）；`PREFIX`/`BASE`/`a`/`true`/`false` 与未识别词；数字按 `xsd:integer`/`xsd:decimal`/`xsd:double` 分类；标点 `. ; , [ ] ( )` 与 `^^`。tokenizer 任一失败整源单条 `decode-failed 'turtle: …'` 拒绝。
   - 解析：`@prefix`/`PREFIX` 与 `@base`/`BASE`（`@` 形式强制 `.`），`resolveIri`（绝对 IRI 原样；相对 IRI 以最后一个 `/` 之前做简单前缀拼接；`#` 替换片段；`/abs` 与无 base 相对 IRI 具名拒绝），`a`→`rdf:type`，`;` 谓词列表（容忍空 `;` 与尾随 `;`）、`,` 对象列表，空白节点标签与空 `[]` 匿名节点（`_:anonN` 跳过已用标签），数字/布尔/带 `^^`/带语言标签的字面量。每条 triple 一个 `symbol` chunk：labels `{ subject, predicate, object, objectKind, objectDatatype?, objectLanguage? }`，`objectKind ∈ iri|blank|literal`；span 规则——首条 `subject..object`、`;` 后新谓词 `predicate..object`、`,` 后 `predicate..object`，`text = sliceCodePoints`。
   - 失败恢复：单句解析失败收集 `decode-failed 'turtle: …'` 并跳到终止 `.` 后继续；空源 `empty 'turtle source has no content'`；无 triple `empty 'turtle source has no triples'`。拒绝面还包括长串、`[ … ]` 属性列表、`( … )` 列表、字面量主语、未知前缀、指令格式错误等。
   - 注册进 `registry/builtin.ts`（第 14 位）、`src/index.ts` 导出 `turtleAdapter`、`spi/contracts.ts` 的 `FormatId` 注释补 `turtle`、`index.test.ts` 断言 barrel；新建 `turtle.test.ts` 12 项。`cortex-ingestion` **310 测试 / 27 文件**，全可执行文件 100×4。
3. **`cortex-playground` 导出路由与能力图（扩展，100×4，211 测试 / 17 文件）**：
   - 依赖新增 `@agentix-e/cortex-export: workspace:*`（`pnpm-lock.yaml` 更新）。
   - `src/node/server.ts`：`capabilityGraph(tiles)` 把每个能力 tile 投成 `cx:Capability`（`https://cortex.local/capability/<id>`）——`rdf:type`、`rdfs:label`、`cx:state`、`cx:gated`、`cx:d1`–`cx:d4`、`cx:site`（`cx` = `https://cortex.local/vocab#`，`rdfs` 命名空间 `http://www.w3.org/2000/01/rdf-schema#`）；`GET /api/export`：`?format=` 显式选格式、缺省用 `Accept ?? '*/*'` 对 `kind:'graph'` 协商；`?variant=` 校验；响应头 `content-type`、`content-disposition: inline; filename="…"`、`x-cortex-export-format`、`x-cortex-export-variant`；未知格式/非 graph 格式（如 `sparql-json`）/未知变体（400）与无匹配 `Accept`（406）均为具名 problem。
   - `src/node/index.ts` 重导出 `capabilityGraph`；`server.test.ts` 新增 4 项（默认协商、显式 format+variant+q 值、四类拒绝、原始 `node:http` 缺 Accept 头）。README 补路由与示例（`manual:check` 12 页 / 110 例）。
4. **互操作验收 `tools/__tests__/test_export_interop.py`（13 项）**：用 `node --input-type=module` 驱动构建后的 dist；rdflib 7.6 `Graph.parse` + `isomorphic` 核对 Turtle/N-Triples/RDF-XML/JSON-LD（7 triples 含 plain/typed/lang 字面量、空白节点与空白节点属性）；`Dataset.parse` 核对 TriG/N-Quads 默认图与 `g1`/`g2` 两具名图；rdflib 的 JSON/XML 结果解析器核对 SELECT 4 行×6 变量（含未绑定、datatype、lang）与 ASK false；TSV/CSV 用 `csv.reader` 断言 TSV 保留术语而 CSV 按规范有损；PyYAML 解析 OKF frontmatter（`okf_version:"0.3"`、bundle 元数据、每概念必填 `type`、index 链接）；obonet 1.4 `read_obo` 读含 `[Typedef]` 的 OBO；Turtle 导出经 `turtleAdapter` 回读并重建图与 rdflib 解析结果同构；`exportMetadata()` 20 行与 `negotiate` 断言。`tools/requirements-dev.txt` 追加 `obonet>=1.4,<2`。
5. **门禁与基线接入**：`tools/install-smoke.mjs` PACKAGES 加 `cortex-export`（8 包 / 1,311 文件 / 5,506 KiB；export 63 文件 81 KiB、ingestion 111 文件 242 KiB、playground 63 文件 135 KiB）；`tools/entry-guard.mjs` PLAN 新增 `packages/cortex-export` 便携根（`src/index.ts`：20 文件 / 109,507 B / 唯一 bare `@agentix-e/cortex-core/ontology`，无 `node:`）；`tools/rebuild-export-census-baseline.py` 新增 `export-surface` 组（`GROUP_ORDER` 尾部、RATIONALE 48 个名字说明、`category()` 前缀分支），`ingestion-spi-surface`/`playground-surface` 各追加 round 184 句；重建 `tools/export-census-baseline.json` → **1,345 孤儿 / 34 组**（+48 export、+1 `capabilityGraph`，`cortex-core: BlankNode` 因 export 导入而移出 1 个）；`tools/coverage-per-file-baseline.json` 增加 export barrel 豁免（28 exempt），**401 文件 × 4 维**；`tools/__tests__/test_card_vault_vectors.py` 断言改为 12 页 / 110 例；核心 `coverage-annotations.test.ts` 包清单九包；`pnpm format:fix` 后 `format` 通过。
6. **偏差与诚实边界**：
   - OKF 只产出 `index.md` + `concepts/<slug>.md`，未生成 `log.md`；frontmatter 仅写 `type`（必填）、`title`/`description`/`tags`/`sources`，未写 `verified`/`status` 等完整信任信号。
   - OBO：`[Typedef]` 的 obsolete 写 `is_obsolete: true`（OBO Graphs 节点记 `owl:deprecated`）；OBO 限定符、alt id、xref、项级 property values 不读取/不写出；OBO Graphs 仅 basic 级，不含 expressive 公理，也不输出 YAML。
   - SPARQL JSON/XML：语言标签字面量只写 `xml:lang` 不写 `datatype`；`xsd:string` 省略 `datatype`（与规范结果格式一致）。
   - Turtle 解码器：`@base` 为简单前缀替换而非完整 RFC 3986 解析（`@base <http://other.example/doc#part>` 后 `<x>` → `http://other.example/x`）；`<#frag>` 替换片段；长串、`[ … ]` 属性列表、集合 `( … )`、字面量主语按名拒绝；空白节点标签跨文档身份、语言标签规范化、数据类型合法性留给 `cortex-core`。
   - 门户 `capabilityGraph` 的 `rdfs` 前缀在实现中曾误写为 `rdfs:label` 完整 IRI，已修正为命名空间 `http://www.w3.org/2000/01/rdf-schema#`（Turtle 输出使用 `rdfs:label`）；`src/node/index.ts` 公开重导出 `capabilityGraph`。
   - `cortex-export` 未跑 W3C RDF 1.1/JSON-LD 1.1/SPARQL 1.1/OWL 2 官方测试套件，验收为 99 项单测 + 13 项外部解析器互验；JSON-LD 只写 expanded 形式；OWL 三语法不表达 Restrictions/Union/Intersection/property chain。
7. **仍未做**：`cortex-ingestion` 其余本体/知识格式解码器（N-Triples、N-Quads、TriG、RDF/XML、RDFa、JSON-LD、OWL Functional/XML、OBO Flat File 与 OBO Graphs、SKOS、SHACL、SPARQL 结果四格式、RIF/SWRL、R2RML、Common Logic/KIF、Topic Maps XTM、RuleML、BioPAX）、DSN、Wiki、CodeGraph、计划轨迹、OKF 解码器；`cortex-export` 的 W3C 套件、JSON-LD compacting、OWL 完整结构映射、OKF 信任信号、OBO expressive/YAML、RDF 1.2 triple-term；门户的导出视图/格式选择 UI 与文件下载；云端/远程数据源契约。

---

## 39. 第 185 轮外部调研：RDF 1.1 行式与图块语法、OBO Flat File 1.4、OKF v0.3 信任信号与 W3C rdf-tests 套件

1. **W3C RDF 1.1 语法族（N-Triples / N-Quads / TriG）**：
   - **N-Triples 1.1**（W3C Recommendation 2014-02-25，`application/n-triples`）：文档是三元组行序列，`ntriplesDoc ::= triple? (EOL triple)* EOL?`；注释以 `#` 到行尾；`triple ::= subject predicate object '.'`；subject 为 IRIREF 或 BLANK_NODE_LABEL，predicate 只能是 IRIREF，object 为 IRIREF / BLANK_NODE_LABEL / literal；literal 为 `STRING_LITERAL_QUOTE` 加可选 `@LANGTAG` 或 `^^IRIREF`；`ECHAR` 为 `\t \b \n \r \f \" \' \\`，`UCHAR` 为 `\uXXXX` / `\UXXXXXXXX`（IRI 与字面量均允许）；IRIREF 必须是绝对 IRI（没有 base 相对解析），禁止字符为控制字符、空格及 `<>"{}|^`\`。没有前缀、没有 `a`、没有数字/布尔简写——`true` 不是字面量。规范提供 70 项测试（41  positif / 29 negative）。
   - **N-Quads 1.1**（`application/n-quads`）：N-Triples 加第四项 graph label（IRIREF 或 BLANK_NODE_LABEL），位于 object 与 `.` 之间；空行与注释合法；同一空白节点标签在文档内同一指称。规范提供 87 项测试（53 positive / 34 negative）。
   - **TriG 1.1**（`application/trig`）：Turtle 的语法加上图块。`trigDoc ::= (directive | block)*`；`block ::= triplesOrGraph | wrappedGraph | triples2 | 'GRAPH' labelOrSubject wrappedGraph`；`wrappedGraph ::= '{' triplesBlock? '}'`；`labelOrSubject ::= iri | BlankNode`；无 label 的 `{ ... }` 与 `GRAPH { ... }` 落在默认图；图块内 `triplesBlock` 的最后一条三元组可省略终止 `.`。`GRAPH` 关键字不区分大小写（TriG 规范 §2.1，与 SPARQL 一致）。图块之间共享同一份前缀/基础指令与空白节点标签作用域；命名图标签不能是字面量。规范提供 357 项测试（143 eval / 99 positive / 115 negative）。
   - **实现参考（竞品/库）**：rdflib 7.6（`n3.py` 的 N-Triples/N-Quads 行解析器与 `trig.py` 的 TriG 图块解析器）、Apache Jena RIOT（`LangNTriples`/`LangNQuads`/`LangTriG` 的 tokenizer 与流式解析）、RDF4J Rio（`NTriplesParser`/`NQuadsParser`/`TriGParser`）、N3.js（纯 JS 流式 `Lexer` + `StreamParser`，覆盖 Turtle/TriG/N-Triples/N-Quads）、Oxigraph。共同结构：**行式语法（NT/NQ）每行独立、错误定位到行；TriG 复用 Turtle tokenizer 加 `{`/`}`/`GRAPH` 三个 token**。本仓 turtle 解码器已有按码点 tokenizer 与 `parseStatement`，因此 TriG 只需要在同一文件中加 `{`/`}`/`GRAPH` 与图块分支；N-Triples/N-Quads 用独立行扫描器（不共享 Turtle 的前缀表，因为空表 + 无简写语义不同，混用会把 `true` 误读为布尔）。
2. **OBO Flat File 1.4**（OBO Foundry `obo-syntax.html`，文件扩展名 `.obo`）：
   - 头部是 `tag: value` 行（`format-version: 1.2` 或 `1.4`、`data-version`、`ontology`、`default-namespace` 等）；随后是空行分隔的帧（stanza），以 `[Term]`、`[Typedef]`、`[Instance]` 开头；每个帧内是 `tag: value` 列表。`!` 开始注释直到行尾（引号内除外）；转义 `\"`、`\\` 等。
   - 关键 tag：`id`（必需）、`name`、`namespace`、`def "text" [xref1, xref2]`、`synonym "text" SCOPE [TYPE] [xref list]`（SCOPE 为 `EXACT`/`BROAD`/`NARROW`/`RELATED`）、`is_a: ID ! name`、`relationship: rel_type ID ! name`、`is_obsolete: true`、`alt_id`、`xref`、`subset`、`property_value`、`replaced_by`、`consider`。
   - 参考实现：obonet（Python，`read_obo` 用 networkx 建图，`obo_parser.py` 先按 stanza 正则拆分，再用 `parse_tag` 解析 tag/value；其 `is_obsolete` 映射为 `builtins:obsolete`）、Owlready2/ROBOT 的 OBO↔OWL 映射。本仓实现按「一帧 = 一个 `symbol` chunk」输出：`labels { role: 'term'|'typedef'|'instance', id, name?, namespace?, isA?（逗号连接）, relationships?（`type target` 逗号连接）, synonyms?（分号连接）, obsolete? }`，`cells` 保留除核心外每个 tag 的原始值（首个/合并），span 覆盖帧首 `[Term]` 到帧末非空行；未知 stanza 名、缺 `id`、重复 `id`、未闭合引号、无 `:` 的行均具名 `decode-failed 'obo: …'`。边界：不解释 `property_value` 语义、不做 OWL 映射、不读 `[Instance]` 的嵌套细节（按同名通用帧处理）。
3. **OBO Graphs YAML**：OBO Graphs（geneontology/obographs）规范文件明确 JSON/YAML 两种载体；YAML 是 JSON 超集。基本层 schema：`graphs[]` 的 `nodes[] { id, lbl, type: CLASS|PROPERTY|INDIVIDUAL, meta }`、`edges[] { subj, pred, obj }`、`meta { basicPropertyValues: [{pred, val}], definition, xrefs, synonyms, subsets, version, deprecated }`。本仓 R184 已写 JSON 基本层；本轮加 `obo-graphs-yaml`（同一值树经 block 风格 YAML 渲染：2 空格缩进、`- ` 列表、JSON 双引号字符串标量、数字/布尔原样、空集合 `[]`/`{}`，PyYAML 可 `safe_load` 回同一结构）。
4. **OKF v0.3 信任信号（§5/§8/§9）**：
   - `sources`：条目是 mapping，`resource` 必填（可跟随 URL 或 bundle 内路径或 scope descriptor），可选 `id`（用于 Markdown 脚注归因）、`title`、`author`、`usage_count`、`last_modified`；`usage_window: {from, to}` 是 `sources` 的兄弟键。R184 写出的 `sources: ["url"]` 字符串列表**不符合规范条目形状**，本轮改为映射并用 `resource` 键。
   - `generated: {by, at?}`（`by` 必填，actor 约定 `<producer>/<version>` 或 `<scheme>:<id>`）；`verified` 单项或列表，每个事件 `by` 与 `at` 必填；`status: draft|stable|deprecated`；`superseded_by`（path field，仅 deprecated 有意义）；`stale_after`（绝对时刻，RFC 3339 date-time 或 date-only）；概念级可选 `resource`（规范 URI）。
   - `log.md`：保留文件、**无 frontmatter**、按日期分组最新在前（`## YYYY-MM-DD`）、`* **Update**: …` 条目。`index.md` 根文件保留 `okf_version: "0.3"` 与 bundle 元数据。
   - 本轮把上述字段加入 `OkfConcept`/`OkfInput`（保持可选，向后兼容旧调用——字符串 `sources` 不再接受，测试与互验同步升级），并支持可选 `log` 数组生成 `log.md`。
5. **W3C rdf-tests 权威套件**（`github.com/w3c/rdf-tests`，双许可 W3C Test Suite License / W3C 3-clause BSD）：
   - 目录 `rdf/rdf11/` 下五个 manifests：`rdf-turtle` 313 项（145 `TestTurtleEval` / 74 PositiveSyntax / 94 NegativeSyntax）、`rdf-n-triples` 70（41/29）、`rdf-n-quads` 87（53/34）、`rdf-trig` 357（143/99/115）、`rdf-xml` 173（126/40）；每项在 `manifest.ttl` 以 `mf:entries` 列表列出，`mf:action` 指向输入文件、eval 的 `mf:result` 指向期望 `.nt`、`mf:assumedTestBase` 给出解析基准 IRI（RFC 3986 §5.1.3：每个文件的 base 是它的检索 IRI）。
   - 这是「业界权威测试集」的直接来源。本轮引入一个**读数脚本/测试**：下载/缓存该套件到临时目录（失败时 skip 并具名标注），用本仓的 ingestion 解码器跑 Turtle/N-Triples/N-Quads/TriG 的 positive/negative/eval 用例，并用 `cortex-export` 对五个套件的 eval 期望图做 round-trip（`rdflib` 读期望 `.nt` → 本仓导出 6 种 RDF 语法 → `rdflib` 再解析 → 图同构）。如实记录通过率，不宣称全量合规；把失败簇归入下一轮修复清单。
6. **竞品与产品参照（门户转换能力）**：Open WebUI / AnythingLLM / Dify 的知识库上传流程都是「上传文件 → 解析 → 切块/结构化 → 可问答/可导出」；本仓门户已有 `/api/upload`（摄入读数）与 `/api/export`（能力图导出），缺**上传到导出的端到端转换**。本轮在 `cortex-playground` 加 `src/transfer.ts`（`NormalisedChunk[] → ExportInput`：row chunks → `TableInput`；带 `subject/predicate/object/objectKind` 的 symbol chunks → `GraphInput`，保留 TriG 的 `graph` 标签为 `NamedGraph`）与 `POST /api/convert`（上传字节 → ingest → 转换 → export 协商/显式 format+variant，返回 `content-type`、`content-disposition` 与 `x-cortex-export-*` 头），并在门户首页列出能力图的导出链接，使门户成为「上传→知识→导出」闭环。

---

## 40. 第 185 轮计划：四个 RDF/OBO 解码器（18 内置格式）+ `obo-graphs-yaml` 与 OKF 信任信号 + 门户 `POST /api/convert` + W3C 套件读数

1. **`cortex-ingestion` 新格式（第 15–18 个，18 内置）**：
   - `src/adapters/structured/rdf.ts`：`ntriplesAdapter` 与 `nquadsAdapter`（共享码点行扫描器：IRIREF 含 `\u`/`\U`、空白节点标签、双引号字面量 + `@lang`/`^^IRIREF`、`#` 注释、行级恢复；N-Quads 可选 graph label；拒绝面：相对 IRI、单引号/长串、缺 `.`、非法字符、行内多余项、N-Triples 出现第 4 项、未闭合字面量、坏转义）。`symbol` chunk，labels `{ subject, predicate, object, objectKind, objectDatatype?, objectLanguage?, graph?, graphKind? }`，span 为该行首个 term 起到 `.`；id `triple-<n>`；逐行 `decode-failed 'ntriples: … at line N'` 不隐藏后续行；空文件 `empty`。
   - `src/adapters/structured/turtle.ts`（扩展）：`trigAdapter` 共用 tokenizer/解析器——tokenizer 增加 `{`/`}` 与大小写不敏感 `GRAPH`；`parseStatement` 增加「可省略末尾 `.`」模式；TriG 顶层解析指令、默认图 triple、`GRAPH? label? { … }` 图块（支持空块、嵌套空白节点标签与匿名节点、图块内单条语句省略点）；三元组 labels 增加 `graph`（具名图 IRI 或 `_:label`）与 `graphKind`；块级/语句级失败具名拒绝并恢复；探测：`.trig`/hint 0.95，内容含 `{` 且像 TriG 图块 0.90（高于 turtle 的 0.85）。
   - `src/adapters/structured/obo.ts`：OBO Flat File 1.4 解码器（帧 `[Term]`/`[Typedef]`/`[Instance]`、header、`!` 注释、引号内注释不截断、`\"`/`\\` 反转义、`id`/`name`/`namespace`/`def`/`synonym`/`is_a`/`relationship`/`is_obsolete` 解析；header 产出 `block` chunk `header`，每帧一个 `symbol` chunk 带 labels 与 cells；未知 stanza、缺/重复 id、未闭合引号、无冒号行、空 stanza 具名拒绝）。
   - 注册 `registry/builtin.ts`（第 15–18 位）、`src/index.ts` 导出四个 adapter、`spi/contracts.ts` 注释、两包 README。
2. **`cortex-export`**：
   - 第 21 格式 `obo-graphs-yaml`（`application/yaml`，扩展 `.yaml`，input `obo`，YAML block 渲染器 `yamlFromJson`，与 `obo-graphs-json` 共用同一值树）。
   - `OkfConcept`：`sources?: OkfSource[]`（`resource` 必填 + 可选 `id`/`title`/`author`/`usageCount`/`lastModified`）、`resource?`、`usageWindow?`、`generated?`、`verified?`、`status?`、`supersededBy?`、`staleAfter?`；`OkfInput.bundle.log?`；OKF 导出器输出这些字段并生成可选 `log.md`；校验：空 `resource`/`by`/`at`/非法 `status`/非法 `date`/非法时间戳/不安全 `supersededBy`/空 log 条目具名 `invalid-input`。
   - 测试：`documents.test.ts` 扩 OKF/YAML 用例；`rdf.test.ts`/`vocab.test.ts` 保持；`registry.test.ts` 更新 21 格式计数；互验 `test_export_interop.py` 升级（PyYAML 读 OKF 新字段、OBO Graphs YAML vs JSON 等值、rdflib 读新导出）。
3. **`cortex-playground`**：
   - `src/transfer.ts`：`toExportInput(chunks)`（全 row 且带 cells → `TableInput`；全 symbol 且带三元组 labels → `GraphInput`，含 `graph` 的分到 `NamedGraph`）；`convertUpload(fileName, bytes)`（ingest → `{ ok: true, input }` 或具名拒绝 `{ ok: false, refusals }` / `not-representable`）；导出进 `index.ts`/`node/index.ts`。
   - `src/node/server.ts`：`POST /api/convert`（`?name=` 必填、`?format=`/`?variant=` 或 `Accept` 协商；响应头 `content-type`/`content-disposition`/`x-cortex-export-format`/`x-cortex-export-variant`；400 缺名/坏格式/坏变体/kind 不符、406 协商失败、422 摄入拒绝或不可转换）；`renderPortalPage` 加能力图导出链接区（CSP 不变，链接为顶层导航）。
   - 测试：`transfer.test.ts`（新，覆盖全分支）+ `server.test.ts` 新增 convert 路由与协商/拒绝用例 + `portal.test.ts` 导出链接断言；README 路由与示例。
4. **W3C rdf-tests 读数（`tools/__tests__/test_w3c_rdf.py` 或等价）**：
   - 尝试定位/下载套件（环境变量 `W3C_RDF_TESTS` 或 `/tmp/rdf-tests-main` 或 tarball 下载；无网络则 `pytest.skip` 具名说明）。
   - 用 `cortex-ingestion` 的 `ntriples`/`nquads`/`turtle`/`trig` 解码器跑各自 suite 的 positive/negative/eval 用例（批处理 Node 脚本），把 eval 输出重建为图与期望 `.nt` 比对同构；用 `cortex-export` 对五个 suite 的 eval 期望图做 6 种 RDF 语法 round-trip（`rdflib` 独立解析）。
   - 结果以 JSON 读数写入 `cortex-docs/evidence/w3c-rdf-suite.json` 并在文档中汇报通过率与失败簇；断言仅作防回归下限（记录当时通过率，不冒充全量合规）。
5. **门禁、文档、提交**：
   - 更新 `tools/install-smoke.mjs` PACKAGES 不变、`entry-guard`（若导出符号变化）、`rebuild-export-census-baseline.py`（新导出符号 rationale）、`coverage-per-file-baseline.json`（若需豁免）、`manual-examples.mjs` 读数、`test_card_vault_vectors.py` 页/例计数（若变）。
   - `cortex` 英文文档：`README.md`、`packages/cortex-ingestion/README.md`、`packages/cortex-export/README.md`、`packages/cortex-playground/README.md`、`docs/DESIGN-EXPORT.md`、`docs/DESIGN-INGESTION-AND-PLAYGROUND.md`（`## 11. Status after round 185`）；`cortex-docs` 本文件 §41 落地记录、`03`/`04`/`07`/`10` 追加第 185 轮。
6. **未做（下一轮候选）**：其余本体解码器（RDF/XML、JSON-LD、RDFa、OWL Functional/XML、Manchester、SKOS、SHACL、SPARQL 结果四格式、RIF/SWRL、R2RML、Common Logic/KIF、XTM、RuleML、BioPAX）；OKF 解码器；DSN/Wiki/CodeGraph/计划轨迹；W3C 全量合规（含 Turtle 长串/集合/属性列表与 TriG 完整语法）；门户工作台 UI（带脚本的交互页）；OBO Graphs expressive 层；JSON-LD compacting。

---

## 41. 第 185 轮落地记录：四个 RDF/OBO 解码器（18 内置格式）+ `obo-graphs-yaml` 与 OKF 信任信号 + 门户 `POST /api/convert` + W3C 套件读数

1. **`cortex-ingestion` 新解码器（第 15–18 个，18 内置格式，340 测试 / 30 文件，100×4）**：
   - `src/adapters/structured/rdf.ts`：`ntriplesAdapter`/`nquadsAdapter` 共享码点行扫描器——IRIREF 含 `\u`/`\U` 转义且解码后字符检查（`<` `>` `"` `{` `}` `|` `^` `` ` `` 与 C0 控制字符），空白节点标签允许内部 `.`（尾随 `.` 作为语句终止符），项间空白可选（W3C `minimal_whitespace`），字面量 + `@lang`/`^^IRIREF`，`#` 注释；N-Quads 可选第四项图标签（`<iri>` 或 `_:label`），N-Triples 出现第四项具名拒绝；每行一个 `symbol` chunk（id `triple-N`，labels `subject`/`predicate`/`object`/`objectKind`/可选 `objectDatatype`/`objectLanguage`/`graph`/`graphKind`），坏行 `decode-failed 'ntriples|nquads: … at line N'` 不隐藏其他行，空文档 `empty`；`rdf.test.ts` 11 项。
   - `src/adapters/structured/turtle.ts`（扩展）：`trigAdapter` 共用 tokenizer/解析器——`GRAPH` 关键字大小写不敏感且必须带显式标签（`GRAPH { … }` 按规范负例拒绝），支持 `GRAPH label { … }`、`label { … }`、`[] { … }` 匿名图块与具名/空白节点图标签，块内末语句可省 `.`、尾随 `;` 合法，未闭合块在 `{` 码点具名拒绝；`turtle`/`trig` 的 SPARQL `PREFIX`/`BASE` 大小写不敏感、prefixed name 支持内部 `.`/`:`、空白节点标签支持内部 `.`、`-` 开头 local 按码点拒绝、IRI 转义解码字符检查、`ref.uri` 为绝对 IRI 时作为初始 base；三元组 labels 增加 `graph`/`graphKind`；`turtle.test.ts` 15 项、`trig.test.ts` 8 项。
   - `src/adapters/structured/obo.ts`：OBO Flat File 1.4 解码器——header 产出 `block` chunk `header`（labels `ontology?`/`formatVersion?`/`dataVersion?`），每个 `[Term]`/`[Typedef]`/`[Instance]` 帧一个 `symbol` chunk（id `<role>-<id>`，labels `role`/`id`/`name?`/`namespace?`/`definition?`/`synonyms?`/`isA?`/`relationships?`/`obsolete?`，`cells` 保留所有 tag 原文合并），`!` 注释（引号外）、`\"`/`\\` 反转义；未知 stanza、缺/重复 `id`、未闭合引号、非引号 `def`/`synonym`、无目标 `relationship`、无冒号行具名拒绝 `obo: … at line N`；`obo.test.ts` 8 项。
   - 注册 `registry/builtin.ts` 第 15–18 位、`index.ts` 导出 `ntriplesAdapter`/`nquadsAdapter`/`trigAdapter`/`oboAdapter`、`spi/contracts.ts` 注释同步；四适配器走同一 `createRegistry` 校验与碰撞规则。
2. **`cortex-export`（107 测试 / 7 文件，100×4，21 格式）**：
   - 第 21 格式 `obo-graphs-yaml`（`application/yaml`，`.yaml`，input `obo`，`standard`），`yamlFromJson` block 渲染器与 `obo-graphs-json` 共用同一值树。
   - 空白节点图名：`terms.ts` 新增 `graphLabelTerm`，N-Quads 写 `_:label`、TriG 写 `_:label { … }`（此前误写成 `<_:b1>`）；XML 转义新增 `\r → &#13;`（XML 1.0 §2.11 行尾规范化）。
   - OKF v0.3 完整信任信号：`sources` 改为 `{ resource, id?, title?, author?, usageCount?, lastModified? }[]` 映射列表，新增 `usage_window`、`generated`、`verified`、`status`、`superseded_by`、`stale_after`，以及可选的 `log` 数组生成 `log.md`（无 frontmatter，`## YYYY-MM-DD` 最新在前）；非法 status/时间戳/空 `by`/不安全 `supersededBy` 具名 `invalid-input`。
   - 测试：`rdf.test.ts` 加 `\r` 转义、空白图名 TriG/N-Quads 与非法标签；`documents.test.ts` 加 OKF 信任字段、`log.md`、OBO Graphs YAML；`registry.test.ts` 更新 21 格式。
3. **`cortex-playground`（224 测试 / 18 文件，100×4）**：
   - 新建 `src/transfer.ts`：`toExportInput(chunks)`（全 row 带 cells → `TableInput`；全 symbol 带 `subject`/`predicate`/`object` 标签 → `GraphInput`，空白节点与类型/语言字面量重建为核心 `Term`，`graph` 标签保留为具名图；其他形状 `not-representable`）、`convertUpload(fileName, bytes)`（ingest → `{ ok: true, formatId, kind, sourceHash, input }` 或 `{ ok: false, refusals }`；空名/非 `Uint8Array` 抛错）；`index.ts` 导出；`transfer.test.ts` 8 项。
   - `server.ts` 新增 `POST /api/convert?name=`：`?format=`/`Accept` 协商（缺 `Accept` 按 `*/*`）、`?variant=`，响应头 `content-type`/`content-disposition: inline; filename="converted.<ext>"`/`x-cortex-export-format`/`x-cortex-export-variant`/`x-cortex-export-source`；缺名/未知格式/输入 kind 不符/未知变体 400、摄入或 `not-representable` 拒绝 422、`Accept` 无匹配 406。
   - `portal.ts` 页面新增 `<nav class="pg-export">`（每个 graph 输入格式一条 `/api/export?format=…` 链接）；`server.test.ts` 33 项（新增缺失 `Accept` 的 convert 用例）、`portal.test.ts` 3 项。
4. **W3C RDF 1.1 套件读数（`cortex/tools/w3c-rdf-suite.py` + `tools/__tests__/test_w3c_rdf.py`，证据 `cortex-docs/evidence/w3c-rdf-suite.json`）**：
   - 定位/下载 `w3c/rdf-tests`（显式路径 → `W3C_RDF_TESTS` → `/tmp/rdf-tests-main` → fixtures → 缓存 → tarball 下载；无网络时 pytest `skip` 具名）；`read_manifest` 按 `Eval`/`PositiveSyntax`/`NegativeSyntax` 分类、id 用 URI fragment 去重、另存 `mf:name`；Node 驱动调用四个解码器与 `convertUpload`→`exportKnowledge` 六种 RDF 语法；rdflib 7.6 `isomorphic`/`Dataset` 比对（默认图、IRI 具名图按名、空白节点具名图 canonical 多重集）。
   - 解码读数：共 **676/827**——`rdf-n-triples` **70/70**（41 positive / 29 negative）、`rdf-n-quads` **87/87**（53/34）、`rdf-turtle` **239/313**（positive 58/74、negative 94/94、eval 87/145）、`rdf-trig` **280/357**（positive 74/99、negative 115/115、eval 91/143）。四个套件 negative 全部通过（turtle 94/94、trig 115/115、nt 29/29、nq 34/34）。
   - Turtle 主要失败簇：`only an empty [] blank node is supported`（属性列表，positive 6 / eval 10）、`long strings are not supported`（5/18）、`unexpected character "…"`（prefixed name 字符集/转义/百分号，5/11）、`collections are not supported`（0/10）、`expected a subject`（0/4）、`absolute-path IRI`（0/3）、`unexpected word`（0/1）、`graph-diff`（0/1）；TriG 另有匿名/属性列表与 `GRAPH` 关键字形态。
   - 导出 round-trip：414 个 eval 期望文件 × 6 语法——`turtle`/`ntriples`/`nquads`/`trig`/`jsonld` 各 **413 passed / 1 refused**（`rdf-xml:rdfms-rdf-names-use-test-001` 空图），**0 failed**；`rdfxml` **387 passed / 27 refused**（8 个 IRI 非 NCName、18 个 C0 控制字符、1 个空图），**0 failed**；合计 **2452/2484**。
5. **互操作验收**：`tools/__tests__/test_export_interop.py` 15 项（新增 OBO Graphs YAML 与 JSON 等值、`log.md` 与 OKF 信任字段、空白节点图名、四种解码器回读往返）。
6. **门禁与基线**：`install-smoke` **8 包 / 1,320 文件 / 5,549 KiB**（export 63 文件 89 KiB、ingestion 117 文件 267 KiB、playground 66 文件 142 KiB）；`coverage:gate` **404 文件 × 4 维**（28 exempt、0 ratcheted）；导出普查 **1,353 孤儿 / 34 组**（8 个新孤儿：`OkfGenerated`/`OkfStatus`/`OkfUsageWindow`/`OkfVerification`/`oboGraphsYaml`/`ConvertReading`/`ConvertRefusal`/`toExportInput`）；`manual:check` **12 页 / 110 例**；`docs:crosscheck` **82/83（1 skipped）**；`pnpm check` exit 0。
7. **偏差与诚实边界**：
   - W3C 套件是读数而非合规声明：Turtle/TriG 仍缺长字符串、`[ … ]` 属性列表、集合 `( … )`、完整 RFC 3986 base 解析与完整 prefixed-name 字符集；RDF/XML、RDFa、JSON-LD、OWL 等语法无权威套件读数。
   - `rdfxml` 导出拒绝 27 个期望图属于语法不可表示（非 NCName 的 IRI 不能写成 XML 元素名、C0 控制字符在 XML 1.0 不允许、空图无可写三元组）；这些是规范边界而非解码/编码缺陷。
   - 套件不随仓库分发，读数可在有网络时重跑；无套件时 pytest 跳过而不是冒充通过。
   - `cortex-playground` 的 convert 不做跨格式二次转换、不做表→图提升、不做批量与浏览器端转换。
8. **CI 回归修复（round 185 第 2 个提交）**：首次推送的 `Verify library` 失败于
   `packages/cortex-core/src/__tests__/export-census-gate.test.ts` 首个 census 子进程 30 s 超时（run
   `52073786735`）。根因：`countCallers` 对每个符号用全新整词正则扫全部文件（约 3,000 符号 × 500 文件），
   且 CLI 对 8 个包各重复一次 strip/import 闭包/索引准备；单次 census 本地 29 s、CI 越过 30 s。
   `cortex-core/src/export-census.ts` 改为按文件一次建 token→文件索引并按同一 files 列表身份 WeakMap
   记忆化准备（非 `[A-Za-z0-9_$]` 字符的符号名保留 pattern 回退），单次 census 29 s → 5.6 s、输出仅声明
   行号漂移、`census:check` 仍 1,353 孤儿 / 34 组；census 门测试文件 24 项在 CI 上耗时 365 s（优化前；优化后本地 77 s）；新增
   `export-census.test.ts` 2 项（重复测量复用准备、Unicode 名称回退）；`cortex-core` 114 文件 / 2,733
   测试；8 包 vitest 11,339 测试 / 594 文件；`install-smoke` 5,549 KiB（core 1,252 KiB）。
   - **安全告警复核**：推送后 CodeQL 新增告警 #52 `js/polynomial-redos`（`turtle.ts` 的
     `base.replace(/#.*$/, '')`，全 `#` 的 base 上呈多项式复杂度），改为 `indexOf('#')` 切片（线性时间、结果等价）并在
     `turtle.test.ts` 补 `<#frag>`（无 `#` 片段的 base）断言；本地 ingestion 340 测试 / 100×4、typecheck、lint、
     `docs:crosscheck` 通过，告警随下一次 CodeQL 分析关闭。
9. **仍未做**：Turtle/TriG 完整语法（长串、属性列表、集合、base 解析）；RDF/XML、RDFa、JSON-LD、OWL Functional/XML、SKOS、SHACL、SPARQL 结果、RIF/SWRL、R2RML、Common Logic/KIF、XTM、RuleML、BioPAX、OBO Graphs 输入解码器；OKF 解码器；DSN/Wiki/CodeGraph/计划轨迹；JSON-LD compacting、OWL 完整结构映射；门户带脚本的工作台 UI 与上传转换界面。

## 42. 第 186 轮落地记录：`cortex-ingestion` 与 `cortex-export` 合并为 `cortex-io`

1. **合并与布局**：新建 `packages/cortex-io`，`cortex-ingestion/src` 整体移入 `src/ingestion/`、`cortex-export/src` 整体移入 `src/export/`；根入口 `src/index.ts` 以 `export *` 重导出两个方向，并在 `package.json` 暴露 `@agentix-e/cortex-io`（根）、`@agentix-e/cortex-io/ingestion` 与 `@agentix-e/cortex-io/export` 三个入口。原 `packages/cortex-ingestion` 与 `packages/cortex-export` 已彻底删除（源代码、配置、README、coverage 与 tsbuildinfo 全部清除），仓库从 8 个工作区包变为 7 个。
2. **契约不变**：SPI（`FormatId`/`Capability`/`SourceRef`/`Span`/`NormalisedChunk`/`ProbeResult`/`Refusal` 闭词表 11 项/`Decoder`）与导出侧（`exportKnowledge`/`exportMetadata`/`negotiate`、`ExportError` 5 个 code、21 格式目录）的公开符号原样保留；调用方唯一变化是 import specifier 从两个包名改为 `@agentix-e/cortex-io`（或方向子路径）。
3. **下游与工具适配**：`cortex-playground` 的依赖从两个包收敛为一个 `@agentix-e/cortex-io`，`tsconfig.json` 引用同步；`tools/entry-guard.mjs` 守护三个入口且均为 portable（根入口闭包实测 462,066 B = 451 KiB → 预算 487 KiB；ingestion 入口 38 文件 340,116 B = 332 KiB → 预算 358 KiB，均按 1.08 余量规则记录；export 入口 20 文件 121,086 B 用默认 300 KiB）；`tools/install-smoke.mjs` 打包 7 个包；`tools/w3c-rdf-suite.py`、`tools/cortex-ingest.mjs` 与四个互操作/套件测试的导入路径改为 `packages/cortex-io/dist/index.js`；`tools/publish-metadata.mjs` 的包描述压到 200 字符以内（7 包 × 13 规则 = 91 条全绿）；`tools/rebuild-export-census-baseline.py` 的分组路径映射改为 `cortex-io/src/export/`、`cortex-io/src/ingestion/assembly/`、`cortex-io/src/ingestion/`。
4. **基线迁移**：`tools/coverage-per-file-baseline.json` 把原两包条目重键到 `cortex-io/src/export/*` 与 `cortex-io/src/ingestion/*`（`spi/contracts.ts` 仍为 `nothing-to-execute`），并新增根入口 `cortex-io/src/index.ts` 的 `nothing-to-execute` 豁免（仅两条 `export * from`）；`tools/export-census-baseline.json` 重新生成，仍是 **1,353 孤儿 / 34 组**（`ingestion-spi-surface`、`ingestion-assembly-surface`、`export-surface` 三组随路径迁移）。
5. **测试与证据面**：`cortex-io` **447 测试 / 37 文件**（ingestion 340 + export 107），逐文件覆盖率 **100/100/100/100**；全仓 **7 包 / 11,339 测试 / 594 文件**（总数不变，原两包测试文件合并计数 30+7=37）；`coverage:gate` **404 文件 × 4 维（29 exempt、0 ratcheted）**；`manual:check` **11 页 / 110 例 / 3 张契约表（93/93 选项被示例覆盖）/ 22 个 specifier**（两包 README 合并为一页，示例一个不少）；`install-smoke` **7 包 / 1,320 文件 / 5,555 KiB**（`cortex-io` 180 文件 364 KiB，较合并前两包合计 +6 KiB 来自合并后的 README/清单）；`docs:crosscheck` 82/83（1 skipped）；`test:tools` **4,690 passed / 50 skipped / 331 subtests**；全仓 `pnpm check` 通过。
6. **文档同步**：
   - `cortex` 新增 `docs/DESIGN-CORTEX-IO.md`（合并理由、目录布局、SPI 契约、18 入 / 21 出格式覆盖、自研 vs npm 决定、证据门禁）；`docs/DESIGN-INGESTION-AND-PLAYGROUND.md` 与 `docs/DESIGN-EXPORT.md` 顶部状态改为第 186 轮指向合并包与对应目录；根 `README.md` 包表两行合并为一行 `@agentix-e/cortex-io`；`packages/cortex-io/README.md` 合并两包手册为 703 行（两个方向各自的能力说明、24 段示例全部保留）；`packages/cortex-playground/README.md` 包名更新。
   - `cortex-docs` 本文件、`docs/03-execution-plan.md`、`docs/07-sota-v4-review-and-plan.md`、`docs/10-feature-verification-matrix.md`、`docs/04-execution-tracking-report.md` 同步本轮记录与读数。
7. **自研 vs npm 决定（复核后维持）**：`cortex-io` 运行时依赖仍只有 `@agentix-e/cortex-core`；不引入解析/序列化第三方 npm 包。理由：码点 span 锚定与 `text === span` 不变式、闭词表具名拒绝、逐文件 95% 四维覆盖率门、确定性离线测试，第三方解析器均不能同时满足；`rdflib` 7.6、`PyYAML`、`obonet` 与 W3C `rdf-tests` 仅作 `tools/` 侧的开发期 oracle，不进运行时。
8. **竞品与前沿（定性，本轮无新基准）**：Apache Jena / Eclipse RDF4J 的输入语法面仍更宽（RDF/XML、RDFa、SHACL/OWL 解析器），rdflib 本轮仅作为 W3C 套件比对 oracle；本包已实现的差异优势是取证语义（码点 span、物理锚点、具名拒绝、span/text 不变式），不以格式数量宣称 SOTA。本轮无 LLM 调用，SOTA 位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂；DISO 0.9656 唯一 SOTA 轴）。
9. **成本**：本轮刊例 **¥0**；累计 guard **¥1090.109243**。
10. **仍未做**：模板 24 项输入格式中仍缺 19 项（RDF/XML、RDFa、JSON-LD、OWL Functional/XML、OBO Graphs JSON/YAML 输入、SKOS、SHACL、SPARQL 结果四格式、RIF/SWRL、R2RML、Common Logic/KIF、XTM、RuleML、BioPAX、OKF、DSN、Wiki、CodeGraph、计划轨迹）；Turtle/TriG 长串、属性列表、集合、RFC 3986 base 解析与完整 prefixed-name 字符集；门户鉴权/多租户与带脚本工作台 UI；表→图提升与批量转换。

## 43. 第 187 轮落地记录：Turtle/TriG 语法完备与自研 RDF/XML 解码器（W3C RDF 1.1 套件 993/993）

1. **Turtle/TriG 语法完备（A1）**：`packages/cortex-io/src/ingestion/adapters/structured/turtle.ts` 重写词法与解析层，按 W3C Turtle 1.1 语法补齐：`"""…"""`/`'''…'''` 长字符串（首三个引号闭合、第四个引号留作非法字符）、`[ predicateObjectList ]` 属性列表（可作主语/宾语/独立语句）、`( … )` 集合（脱糖为 `rdf:first`/`rdf:rest`/`rdf:nil`，空集合为 `rdf:nil`）、完整 `PN_CHARS_BASE`/`PN_CHARS` 字符类与 `PN_LOCAL_ESC`/`%XX` 百分号转义、`INTEGER`/`DECIMAL`/`DOUBLE` 数字扫描（`1.e3`、`+3`、`.5e2`）；TriG 在 Graph 块内继承同一语法，拒绝 `GRAPH [ … ] { }`（仅空前缀 `[]` 可作图标签）。`w3c-rdf-suite` 读数由 827 中过关 676 提升为 **827/827**（`rdf-turtle` 313/313、`rdf-trig` 357/357）。
2. **共享 IRI 解析**：新建 `packages/cortex-io/src/ingestion/text/iri.ts`，将 RFC 3986 §5.2 引用解析抽为 `splitIri`/`removeDotSegments`/`mergePath`/`resolveAgainst`/`composeIri`，对外只导出 `isAbsoluteIri` 与 `resolveIriReference`（内部三个符号不导出以不新增导出普查孤儿）；Turtle/TriG/RDF-XML 共用同一套 base 解析。
3. **自研 RDF/XML 解码器（A2）**：新建 `packages/cortex-io/src/ingestion/adapters/structured/rdfxml.ts`（约 900 行）——自研 XML 树读取（注释、XML 声明、CDATA、处理指令、实体引用、命名空间与 `xml:base`/`xml:lang` 作用域）；RDF/XML 1.1 求值覆盖 node element（`rdf:Description` 或类型化类名）、属性属性、`rdf:about`/`rdf:ID`/`rdf:nodeID`、属性元素（`rdf:resource`/`rdf:nodeID`/`rdf:datatype`/嵌套 node/`rdf:parseType` Resource|Collection|Literal/`rdf:li` 编号/`rdf:ID` 具体化）、禁止名单（节点名/属性名/属性属性名）、`xml` 前缀或 `xml*` 未限定属性忽略；所有错误走闭词表 `decode-failed` 具名拒绝。以 `rdfxmlAdapter` 注册进 `registry/builtin.ts`（第 19 个内置格式）并从 `src/ingestion/index.ts` 导出。`rdf-xml` 套件 **166/166**（40 negative + 126 eval）。
4. **套件接线**：`tools/w3c-rdf-suite.py` 将 `rdf-xml` 纳入解码套件并注册 `rdfxmlAdapter`，eval 口径对 `empty` 拒绝与 positive 同口径（空图视为语法合法为空图）；完整读数：`rdf-turtle` 313/313、`rdf-n-triples` 70/70、`rdf-n-quads` 87/87、`rdf-trig` 357/357、`rdf-xml` 166/166，总计 **993/993**；导出回环 414×6 维持 **2,452/2,484，0 failed**；`cortex-docs/evidence/w3c-rdf-suite.json` 更新。`tools/__tests__/test_w3c_rdf.py` 同步到 993 口径（10 tests 通过）。
5. **过程中发现并修复的缺陷**：
   - 为拉满逐文件 100% 覆盖率曾删除标签解析中「尾随空白到标签结束」的 `if (cursor >= tagEnd) break;`；W3C 套件在重跑时立即暴露 37 个 eval 用例回归（`expected an attribute name`），恢复该分支并补充带尾随空白的开标签单测（`rdf:about = "…"` 与 `xmlnewthing="ignored" >`），覆盖率仍 100×4。该事件验证了 W3C 套件作为外部 oracle 的必要性。
   - ESLint `no-misleading-character-class` 拒绝在正则字符类中写组合字符区间（`\u0300-\u036F`）；把 NCName 判定改为范围表 + `isNCName` 扫描器，新增空 `rdf:ID=""` 拒绝断言，保持 100×4 且无 lint 豁免。
6. **测试与门禁**：`cortex-io` **471 测试 / 38 文件**（ingestion 364 / export 107），57 个受门禁源文件逐文件 **100/100/100/100**；全仓 **7 包 / 11,363 测试 / 595 文件**；`coverage:gate` **406 文件 × 4 维（29 exempt、0 ratcheted）**；导出普查 **3,092 导出 / 1,739 有调用方 / 1,353 孤儿 / 34 组**（无新孤儿，基线随行号与导出增减重建）；`install-smoke` **7 包 / 1,326 文件 / 5,588 KiB**（`cortex-io` 186 文件 396 KiB）；`manual:check` 11 页 / 110 例 / 3 表（93/93）/ 22 specifier；`docs:crosscheck` 82/83（1 skipped）；`test:tools` 4,690 passed / 50 skipped / 331 subtests；全仓 `pnpm check` exit 0。
7. **文档同步**：`cortex` 的 `README.md`（19 个输入格式）、`docs/DESIGN-CORTEX-IO.md`（状态、布局、19 入 21 出、证据门禁）、`docs/DESIGN-INGESTION-AND-PLAYGROUND.md`（§4 表、RDF 1.1 段落、§12 第 187 轮状态）、`packages/cortex-io/README.md`（内置格式表、Turtle/TriG/RDF-XML 说明、套件读数）全部为英文；`cortex-docs` 五处文档（本文件、`03-execution-plan.md`、`04-execution-tracking-report.md`、`07-sota-v4-review-and-plan.md`、`10-feature-verification-matrix.md`）同步。
8. **竞品比较与自研 vs npm（第 11 条）**：输入格式 19 个（通用 13 + 图/本体 6：`turtle`/`ntriples`/`nquads`/`trig`/`rdfxml`/`obo`），输出 21 个；对比 Apache Jena、Eclipse RDF4J、rdflib 的语法面，RDF/XML 输入曾是缺口，本轮补齐后 RDF 1.1 五语法全覆盖。仍选**自研**而非 npm：JS 生态 RDF/XML 解析器（如 `rdfxml-streaming-parser`、`rdf-parser-rdfxml`）返回流事件/RDFJS quads 且以 IRIs 作偏移不可逆，无法满足码点 span 锚定、`text === span` 不变式、闭词表具名拒绝与逐文件覆盖率门；引入会把运行时依赖从 1 个变 2 个以上并失去拒绝粒度。rdflib 7.6 与 W3C `rdf-tests` 继续只作开发期 oracle。
9. **SOTA/成本（第 8 条）**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂；唯一 SOTA 轴 DISO `R+` 0.9656），仍非 SOTA；本轮刊例 **¥0**，累计 guard **¥1090.109243**。
10. **仍未做**：模板 24 项输入格式已实现 6 项、仍缺 18 项（JSON-LD、RDFa、OWL Functional/XML、OBO Graphs JSON/YAML 输入、SKOS、SHACL、SPARQL 结果四格式、RIF/SWRL、R2RML、Common Logic/KIF、XTM、RuleML、BioPAX、OKF、DSN、Wiki、CodeGraph、计划轨迹）；门户鉴权/多租户、带脚本工作台 UI、表→图提升与批量转换；LLM 提议路径与生成式问答。

## 44. 第 188 轮落地记录：自研 JSON-LD 1.1 输入解码器（W3C json-ld-api toRdf 套件 468/468）

1. **JSON-LD 1.1 解码器（第 20 个内置格式）**：新建 `packages/cortex-io/src/ingestion/jsonld/`——`types.ts`（156 行，谓词、`JsonLdFailure`/`fail`、`addValue` 三选项语义）、`context.ts`（943 行，上下文处理：本地/远程/`@import`/`@protected`/属性与类型 scoped context、`@base`/`@vocab`/`@language`/`@direction`/`@version`/`@propagate`、1.0 与 1.1 双模式、空映射与同形 IRI 校验仅在 1.1 生效、context 缓存）、`expand.ts`（773 行，规范化扩展：全部容器映射 `@list`/`@set`/`@index`/`@id`/`@type`/`@graph`/`@language`/`@direction`/`@nest`、`@reverse` 含反向词项嵌在 `@reverse` 容器内的 double-reversed 特例、`@included`、`@json`、`@value`/`@type`/`@language`/`@index`/`@direction` 值对象形状）、`tordf.ts`（467 行，展开结果的 RDF 反糖：`@list` 集合链、空白节点发行器、`i18n-datatype` 与 `compound-literal` 两种 `@direction` 投影、`@json` 按 RFC 8785 规范化、1.1 良构 IRI / 语言标签 / 数据类型过滤、相对 IRI 丢弃、generalized RDF 开关），以及 `adapters/structured/jsonld.ts`（231 行，检测器与解码器、把每个 quad 投影为 `symbol` chunk）。
2. **共享带位置 JSON 读取**：新建 `src/ingestion/text/json.ts`（274 行）——RFC 8259 解析器保留每个成员的 UTF-16 起止位置；`expand` 以成员起点作 span 锚定，`text === sliceCodePoints(source, span)` 不变式成立；标签为 `subject`/`predicate`/`object`/`objectKind` 加可选 `objectDatatype`/`objectLanguage`/`graph`；空结果报 `empty`，畸形文档报 `decode-failed` 且 detail 前缀为 `jsonld: <code>: <message>`。`jsonldAdapter` 注册进 `registry/builtin.ts`（第 20 个内置格式，紧接 `rdfxml`），并从 `src/ingestion/index.ts` 导出 `jsonldAdapter`/`decodeJsonLd`（选项 `base`/`processingMode`/`documents`/`expandContext`/`rdfDirection`/`produceGeneralizedRdf`）。
3. **权威套件**：新建 `tools/w3c-jsonld-suite.py`（496 行），驱动 `w3c/json-ld-api` 的 `tests/toRdf-manifest.jsonld` 全部 **468** 用例——346 positive evaluation、106 negative evaluation、16 positive syntax；negative 用例按 `expectErrorCode` 精确匹配 `decode-failed` 的 `jsonld: <code>` 前缀；`produceGeneralizedRdf` 用例以自研 N-Quads 解析 + 空白节点全排列同构比较结果图。读数 **468/468**，证据写入 `cortex-docs/evidence/w3c-jsonld-suite.json`（含 `optionCounts`：`useJCS` 23、`base` 8、`processingMode` 8、`rdfDirection` 5、`normative` 5、`produceGeneralizedRdf` 2、`expandContext` 1）；新建 `tools/__tests__/test_w3c_jsonld.py`（12 tests，含 evidence 与现场读数一致性断言）。
4. **过程发现并修复的缺陷**：
   - 覆盖率驱动的分支删除移除了 `@reverse` 分支的 double-reversed 处理（规范 Expand §5.1.2.4：反向容器内的反向词项子项直接作为正向属性加回 `expandedParent`）→ 套件 `#te043`（"Using reverse properties inside a @reverse-container"）由过转败（467/468）→ 恢复处理并补单测 `moves a reverse-term property out of an @reverse container`，读数回到 468/468；证据文件重写。
   - 值对象字面量的 `datatype` 收窄为必有 `string`（`RDF_LANGSTRING` 常量删除，`labelsOf` 仅在无 `objectLanguage` 时写 `objectDatatype`）；`isWellFormedIri` 首行简化为绝对 IRI 判定。
   - 1.0/1.1 语义差异修正：同形 IRI 检查仅 1.1 执行；1.0 下前缀使用条件放宽；1.0 模式对 `@direction`/`@propagate`/`@import` 报 `invalid context entry`；`@list` 内嵌 `@list` 仅 1.0 拒绝；值对象 `@type` 为数组报 `invalid typed value`。
   - `processContext` 不再解包任意对象的 `@context`；远程上下文 `@context` 为数组时递归展开；仅在缺 `@context` 或非对象时报 `invalid remote context`；`expandDocument` 顶层单 `@graph` 对象归一为数组。
   - 覆盖率补齐：`addValue` 重复标量分支重写（消除不可达 else 与 `never` 类型错误）；`sameMapping` 改为字段数组 + `sameField` 比较（消除 12 个 `&&` 分支）；`ResolvedEntry` 类型修正远程上下文缓存；新增测试中 `label.predicate?.endsWith(...)` 收窄以过 strict typecheck；新文件统一 prettier。
5. **测试与门禁**：`cortex-io` **590 测试 / 44 文件**（ingestion 483 / export 107），67 个受门禁源文件逐文件 **≥95×4**（包均值 99.89/99.58/100.00/99.91；新增 `jsonld/types.ts`、`text/json.ts`、`adapters/structured/jsonld.ts` 为 100×4，`expand.ts` 100/99.04/100/100，`tordf.ts` 99.61/97.35/100/100，`context.ts` 98.43/97.68/100/98.54），本轮新增 6 个测试文件 119 用例（`json-text` 8、`jsonld-types` 6、`jsonld-context` 40、`jsonld-expand` 35、`jsonld-tordf` 16、`jsonld` 14）；全仓 **7 包 / 11,482 测试 / 601 文件**；`coverage:gate` **412 文件 × 4 维（29 exempt、0 ratcheted）**；导出普查 **3,142 导出 / 1,781 有调用方 / 1,361 孤儿 / 34 组**（无新孤儿，基线重建）；`install-smoke` **7 包 / 1,344 文件 / 5,657 KiB**（`cortex-io` 204 文件 465 KiB）；`entry-guard` 入口预算按 1.08 余量更新（`src/index.ts` 639 KiB、`src/ingestion/index.ts` 509 KiB）；`manual:check` 11 页 / 110 例 / 3 表（93/93）/ 22 specifier；`docs:crosscheck` 82/83（1 skipped）；`test:tools` 4,703 passed / 50 skipped / 331 subtests；`pnpm check` exit 0。
6. **文档同步**：`cortex` 的 `README.md`（20 个输入格式）、`docs/DESIGN-CORTEX-IO.md`（状态、布局、20 入 21 出、JSON-LD 段、证据门禁）、`docs/DESIGN-INGESTION-AND-PLAYGROUND.md`（§4 表 + JSON-LD 段、§12 第 188 轮状态）、`packages/cortex-io/README.md`（内置格式表、JSON-LD 说明、`decodeJsonLd` 选项、套件读数）全部为英文；`cortex-docs` 五处文档（本文件、`03-execution-plan.md`、`04-execution-tracking-report.md`、`07-sota-v4-review-and-plan.md`、`10-feature-verification-matrix.md`）与证据 `evidence/w3c-jsonld-suite.json` 同步。
7. **竞品比较与自研 vs npm（第 11 条）**：输入 20 格式（通用 13 + 图/本体 7：`turtle`/`ntriples`/`nquads`/`trig`/`rdfxml`/`jsonld`/`obo`），输出 21 格式。对比 jsonld.js（Digital Bazaar）、Apache Jena、Eclipse RDF4J、rdflib 7.6、pyld：它们各自以整图结果或 RDFJS quads 交付，无源位置、无闭词表拒绝码，且 `jsonld.js`/`pyld` 依赖远程上下文加载器与异步 API；本包自研实现保留每个 quad 的源成员 span 与 `text === span` 不变式、规范错误码作为 `decode-failed` detail 前缀、远程上下文经注入式 `documents` 端口（无网络调用），且不新增运行时依赖（仍仅 `@agentix-e/cortex-core`）。npm 侧 `rdflib` 与 W3C `json-ld-api` 测试文件只作开发期 oracle，不进运行时。
8. **SOTA/成本（第 8 条）**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂；DISO `R+` 0.9656 唯一 SOTA 轴），仍非 SOTA；本轮无 LLM 调用，刊例 **¥0**，累计 guard **¥1090.109243**。
9. **仍未做**：模板 24 项输入格式已实现 7 项、仍缺 17 项（RDFa、OWL Functional/XML、OBO Graphs JSON/YAML 输入、SKOS、SHACL、SPARQL 结果四格式、RIF/SWRL、R2RML、Common Logic/KIF、XTM、RuleML、BioPAX、OKF、DSN、Wiki、CodeGraph、计划轨迹）；门户鉴权/多租户、上传转换 UI 的交互完善、表→图提升与批量转换；LLM 提议路径与生成式问答。下一轮建议 OWL 2 Functional/XML 输入（OWL 2 测试集）或 RDFa 输入（W3C RDFa 测试集）二选一，门户侧并行推进上传转换 UI。

## 45. 第 189 轮计划：SPARQL 查询结果四格式输入 + 门户无脚本上传/转换表单

**研究结论（先于实现）**：
- 权威套件：`w3c/rdf-tests`（SPARQL 1.1 与 1.2 查询求值测试）仓库内含 **465 个 `.srx`（SPARQL Results XML）**、**55 个 `.srj`（SPARQL Results JSON）**、**4 个 `.csv`**、**3 个 `.tsv`** 结果文档；其中 20 个 SRX/SRJ 使用 RDF 1.2 草案的 triple term（`<<( s p o )>>`），10 个 SRJ 字面量带 `its:dir` 方向。规范依据：SPARQL 1.1 Query Results JSON Format、SPARQL Query Results XML Format、SPARQL Query Results CSV and TSV Formats，以及 RDF 1.2 Turtle 草案的 triple term 与方向语言标签语法。
- 竞品实现与差异：rdflib 7.6 的 `xmlresults`/`jsonresults`/`csvresults`/`tsvresults` 可解析 463/465 SRX、37/55 SRJ（triple term 不支持），且不暴露 `its:dir`、TSV 有词法规范化怪癖（`"1"` 丢弃 datatype、`1.0e6` 改写为 `1000000.0`）；Apache Jena 与 Oxigraph 同属整图/整表结果交付。本包自研目标：四种格式统一到同一 `row`+`cells`+类型标签契约，保留源成员/元素/行的码点 span，三元组项与方向原样保留，畸形文档按 `decode-failed` 具名拒绝；rdflib 作为开发期 oracle 做交叉校验。
- 格式缺口：模板 24 项输入已实现 7 项（RDF 1.1 五语法 + JSON-LD + OBO），本轮补齐「SPARQL Query Results（JSON/XML/CSV/TSV）」一项，四语法共 4 个内置格式，内置格式 20 → 24；模板达成 8/24。

**范围 A（`cortex-io`）**：
1. 抽出 `src/ingestion/text/xml.ts`（自研位置化 XML 树解析器，从 `rdfxml.ts` 提取共用，零行为变化）。
2. 新建 `src/ingestion/adapters/structured/sparql-results.ts` 共享结果模型：term（`uri`/`literal`/`bnode`/`triple`）、行块与表头块的统一构造、`decode-failed` 前缀约定。
3. 新建四个解码器：`srx`（XML 结果：`head`/`results`/`result`/`binding`/`uri`/`literal`/`bnode`/`triple`/`boolean`/`link`）、`srj`（JSON 结果：`head.vars`、`results.bindings`、`boolean`、`xml:lang`/`datatype`/`its:dir`、triple）、`sparql-csv`（逗号分隔、首行变量、引号规则、空单元格=未绑定）、`sparql-tsv`（制表符分隔、`?var` 表头、IRIREF/空白节点/带转义字面量与语言标签/`^^` 数据类型/数字与布尔简写、空单元格=未绑定）。
4. 统一 chunk 契约：表头 `block`（`labels.role=header`，span 为 `head` 或表头行）；每条解为 `row` chunk，`cells[var]` 为该 term 的朴素值（IRI 文本 / `_:label` / 字面量词法形式 / triple 的 `<<( … )>>` 规范文本），行标签携带 `${var}.kind` 与可选 `${var}.datatype`/`${var}.language`/`${var}.direction`；ASK 布尔结果为一个 `row` chunk（`cells.boolean` + `labels["boolean.kind"]=boolean`）。
5. 检测器：`.srx`/`.srj` 扩展 + 内容形状（置信度 0.9）；`sparql-csv`/`sparql-tsv` 仅 `formatHint` 或内容形状低置信（0.65，低于通用 csv/tsv 的 0.7，避免抢占通用表格式；显式 hint 命中断言为 0.95）。
6. 注册进 `registry/builtin.ts`（紧接 `jsonld`），从 `ingestion/index.ts` 导出四个 adapter。
7. 新建 `tools/w3c-sparql-results-suite.py`：枚举 `w3c/rdf-tests` 全部结果文档（527），用独立 Python 读取器计算期望表 + rdflib 交叉校验可解析子集，逐文件比对解码读数；新建 `tools/__tests__/test_w3c_sparql_results.py`；证据写入 `cortex-docs/evidence/w3c-sparql-results-suite.json`。

**范围 B（`cortex-playground`）**：
1. 新建 `src/studio.ts`（或并入 `portal.ts`）无脚本「上传与转换」工作室页：`GET /studio` 返回两份 HTML 表单（`enctype="multipart/form-data"`，`action="/upload"` 与 `action="/convert"`），页面 CSP 为 `default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'`——保持零脚本原则。
2. `src/node/multipart.ts`：自研 `multipart/form-data` 读取器（边界解析、`Content-Disposition` 的 `name`/`filename`、大小上限沿用 `MAX_BODY_BYTES`、畸形拒绝为 400）。
3. `POST /upload` 返回 `renderUploadPage` HTML；`POST /convert` 接受 `file`、可选 `format`/`variant` 字段并返回转换产物（附件响应头）或 422 HTML 错误页；GET 表单页可被浏览器直接驱动，无需 JS。
4. 测试：multipart 解析单测、studio 页 HTML 断言、真实 socket 的多部件上传与转换端到端。

**验收与门禁**：`cortex-io` 每文件 ≥95×4；新 `jsonld` 风格逐文件 100 优先；`pnpm check` 全绿；`coverage:gate`/`census:check`/`entry-guard` 预算按 1.08 重算；两仓英文/中文文档同步；Lambertyan 提交；CI 全绿。

**下一步（R190 起）**：OWL 2 Functional/XML 输入（OWL 2 套件）或 RDFa 输入（W3C RDFa 套件）；门户鉴权/多租户；R189 之外仍缺的模板输入（RDFa、OWL FS/XML、OBO Graphs JSON/YAML、SKOS、SHACL、RIF/SWRL、R2RML、Common Logic/KIF、XTM、RuleML、BioPAX、OKF、DSN、Wiki、CodeGraph、计划轨迹）。

## 46. 第 189 轮落地记录：SPARQL 查询结果四格式解码器（W3C rdf-tests 结果套件 527/527）+ 门户无脚本工作室（multipart 上传/转换）

1. **共享位置化 XML 读取器**：新建 `packages/cortex-io/src/ingestion/text/xml.ts`（`parseXml`/`isXmlText`，节点带码点位置、元素栈、注释/CDATA/PI/声明/实体、命名空间与 `xml:base`/`xml:lang` 作用域），从 `rdfxml.ts` 抽出后两者共用，RDF/XML 行为零变化；`srx` 借此把每个 binding 的 `span` 锚定到承载它的元素。
2. **共享结果契约**：新建 `packages/cortex-io/src/ingestion/adapters/structured/sparql-results.ts`——表头 `block` 标签 `variables` 为 JSON 变量数组；每条解一个 `row` chunk，`cells[var]` 为规范 term 文本（IRI 原文 / `_:bnode` / 字面量词法 / triple `<<( s p o )>>`），行标签 `<var>.kind`（`uri`/`bnode`/`literal`/`triple`）加可选 `.datatype`/`.language`/`.direction`；未绑定为空单元格无标签；`ASK` 为单行 `cells.boolean` + `labels["boolean.kind"]`。`termToken`/`cellOf` 保持模块私有（不新增导出孤儿）。
3. **四个解码器**：`srx.ts`（W3C XML 结果：`<sparql>` 命名空间根、`head`/`variable`/`link`、`result`/`binding`、`uri`/`bnode`/`literal`/嵌套 `triple`、`boolean`、`its:dir` 方向；畸形 XML 按栈顶元素具名拒绝）、`srj.ts`（JSON 结果：`head.vars`/`links`、`results.bindings`、`boolean`、`xml:lang`/`datatype`/`direction`、triple subject/predicate/object；结构错误如 `missing binding "x".value`、`binding "x".subject must be an object`）、`sparql-csv.ts`（首行变量名、RFC 4180 引号、逐行错宽/未闭合引号拒绝、空行跳过；扩展名不自动选它，内容置信 0.65 低于通用 `csv` 的 0.7）、`sparql-tsv.ts`（`?`/`$` 表头、SPARQL term 语法、转义、`--ltr/--rtl`、数字与布尔简写共 14 种 datatype 简写、逐行逐列拒绝 `sparql-tsv: line N column M: …`）。四个 adapter 以 `srxAdapter`/`srjAdapter`/`sparqlCsvAdapter`/`sparqlTsvAdapter` 注册在 `jsonld` 之后并导出自 ingestion barrel；`srx`/`srj` 扩展名置信 0.95、内容 0.9；`sparql-csv`/`sparql-tsv` 显式 hint 0.99。
4. **权威套件**：新建 `tools/w3c-sparql-results-suite.py`（独立 Python 期望表读取 + rdflib 交叉校验），读数 **527/527**（`srx` 465、`srj` 55、`sparql-csv` 4、`sparql-tsv` 3）；rdflib 7.6 交叉校验覆盖 523 个 srx/srj/tsv 文档：**472 agreed / 51 skipped（RDF 1.2 triple term）/ 0 diverged**；证据 `cortex-docs/evidence/w3c-sparql-results-suite.json`；`tools/__tests__/test_w3c_sparql_results.py` 12 tests（含 evidence 与现场读数一致性断言）。
5. **门户无脚本工作室**：新建 `packages/cortex-playground/src/studio.ts`（`STUDIO_CSP`、`renderStudioPage`、`renderStudioErrorPage`）与 `src/node/multipart.ts`（`parseMultipart`：边界 ≤70 字符、latin1 字节保真、`Content-Disposition` 引号参数反转义、14 种具名拒绝）。路由：`GET /studio` 页面（严格 CSP、上传与转换两份 `multipart/form-data` 表单、格式 `<select>` 由 `exportMetadata()` 生成 + `auto` 首项、可选 `variant` 文本域）；`POST /upload` → Extraction HTML；`POST /convert` → 成功返回附件头与正文，refusal/未知格式/错 kind/错 variant/不可接受 `Accept` 返回 **422** HTML 错误页（detail 转义 + 回链 `/studio`）；缺 `file` 字段、无 filename、双 file 字段、畸形 multipart 为 400 JSON；缺 `format` 字段按 `Accept` 协商、空串按 `*/*`、空 `variant` 取首个。
6. **过程发现并修复的缺陷**：
   - rdflib 交叉校验首版只 29/472 agreed：`result.vars` 的 `Variable` 对象作键而代码用 `str(variable)` 查 dict 恒 None → 改 `binding.get(variable)` → 453/472；余 19 分歧全为 rdflib 词法规范化怪癖（`xsd:float` 写 `1.3e0`、`dateTime` 的 `Z`→`+00:00`、`date` 去 `Z`、`boolean "1"`、`dayTimeDuration` `PT0S`/`P0D`）→ `_normalise_literal` 逐类归一 → 472/472、0 diverged。
   - `parse_tsv_term` 对空语言标签与非法方向不抛错 → 补 `ValueError`；rdflib 对非法 integer 词法向 stderr 打印 traceback → 调低 rdflib logger。
   - `sparql-tsv.ts` 的 `no header line` 分支在合并 `empty` 后不可达 → `parseDocument` 返回 `DecodedResults | undefined`，合并为 `empty` 拒绝（覆盖率 100×4）。
   - `sparql-results.ts` 的 `termToken`/`cellOf` 原为导出 → 改模块私有（消除孤儿），测试经 `rowFromTerms` 间接覆盖（重写后 100×4）。
   - 导出普查新增 3 个孤儿（`XmlText`、`STUDIO_CSP`、`StudioPageOptions`）入基线并写明理由；`entry-guard` 预算按 1.08 重算（`src/index.ts` 682 KiB、`src/ingestion/index.ts` 554 KiB）；`server.ts` 的 `req.headers` 联合类型与未用 `MultipartReading` 经显式类型标注修正。
7. **测试与门禁**：`cortex-io` **631 测试 / 49 文件**（ingestion 524 / export 107），新增 5 个测试文件 41 用例（`srx` 8、`srj` 8、`sparql-csv` 7、`sparql-tsv` 9、`sparql-results` 9）；`cortex-playground` **245 测试 / 21 文件**，新增 3 个测试文件 21 用例（`multipart` 9、`studio` 4、`studio-server` 8）；新文件 `srx`/`srj`/`sparql-csv`/`sparql-tsv`/`sparql-results`/`text/xml`/`studio`/`multipart`/`server` 均 100/100/100/100（statements/branches/functions/lines）；全仓 **7 包 / 11,544 测试 / 609 文件**；`coverage:gate` **420 文件 × 4 维（29 exempt、0 ratcheted）**；导出普查 **3,166 导出 / 1,804 有调用方 / 1,362 孤儿 / 34 组**；`install-smoke` **7 包 / 1,368 文件 / 5,698 KiB**（`cortex-io` 222 文件 494 KiB）；`manual:check` 11 页 / 110 例 / 3 表（93/93）；`docs:crosscheck` 82/83（1 skipped，409 文档）；`test:tools` 4,716 passed / 50 skipped / 331 subtests；`pnpm check` exit 0。
8. **文档同步**：`cortex` 的 `README.md`（24 个输入格式 + 工作室页）、`docs/DESIGN-CORTEX-IO.md`（状态、24 内建、SPARQL 结果段、证据门禁）、`docs/DESIGN-INGESTION-AND-PLAYGROUND.md`（§4 表 4 行 + Round 189 段、工作室页段与路由表、`## 12. Status after round 189`）、`packages/cortex-io/README.md`（内置格式表 4 行、说明段、527 套件读数）全部为英文；`cortex-docs` 五处文档（本文件、`03-execution-plan.md`、`04-execution-tracking-report.md`、`07-sota-v4-review-and-plan.md`、`10-feature-verification-matrix.md`）与证据 `evidence/w3c-sparql-results-suite.json` 同步。
9. **竞品比较与自研 vs npm（第 11 条）**：输入 24 格式（通用 13 + 图/本体 7 + SPARQL 结果 4），输出 21 格式。对比 rdflib 7.6（`xmlresults`/`jsonresults`/`csvresults`/`tsvresults` 四解析器：不支持 RDF 1.2 triple term 共 51 个文档、不暴露 `its:dir`、TSV 词法按值归一而非保留原词法）、Apache Jena、Oxigraph：它们以整表/整结果交付，无逐单元格源位置、无闭词表拒绝码；本包四格式统一同一 `row`+`cells`+类型标签契约，保留元素/行级码点 span 与 `text === span` 不变式、triple term 与方向原样保留、逐行逐列具名拒绝，零新增运行时依赖（仍仅 `@agentix-e/cortex-core`）；rdflib 与 W3C 测试文件只作开发期 oracle。
10. **SOTA/成本（第 8 条）**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂；DISO `R+` 0.9656 唯一 SOTA 轴），仍非 SOTA；本轮无 LLM 调用，刊例 **¥0**，累计 guard **¥1090.109243**。
11. **仍未做**：模板 24 项输入已实现 8 项、仍缺 16 项（RDFa、OWL Functional/XML、OBO Graphs JSON/YAML 输入、SKOS、SHACL、RIF/SWRL、R2RML、Common Logic/KIF、XTM、RuleML、BioPAX、OKF、DSN、Wiki、CodeGraph、计划轨迹）；门户鉴权/多租户、表→图提升与批量转换；LLM 提议路径与生成式问答。下一轮建议 OWL 2 Functional/XML 输入（OWL 2 测试集）或 RDFa 输入（W3C RDFa 测试集）二选一，门户侧并行推进鉴权/多租户。

## 47. 第 190 轮计划：自研 RDFa 1.1 解码器（W3C RDFa 测试套件，全宿主语言）+ 门户能力清单路由

**研究结论（先于实现）**：
- 权威套件：W3C RDFa 测试套件（`rdfa/rdfa-website` 源 + `rdfa/rdfa.github.io` 生成物）。源清单 `manifest.jsonld` 共 **250** 个唯一测试（239 正向 / 11 负向）；按版本/宿主语言生成后共 **1,545** 个实例（45 个目录，每目录 `manifest.ttl` 列出 `mf:action` 输入与 `mf:result` 期望图 `.ttl`，并附 ASK 用 `.sparql`，测试文档全部为良构 XML）。官方一致性协议 = 处理器输出图与期望 `.ttl` 同构（正向）或为空图（负向）。
- 本轮范围（RDFa 1.1）：`rdfa1.1/{html4,html5,html5-invalid,svg,xhtml1,xhtml5,xhtml5-invalid,xml}` **905** 实例 + `rdfa1.1-lite/*` **225** + `rdfa1.1-role/*` **27** = **1,157** 实例（覆盖 250 个唯一测试）。**声明不做（可选特性，符合规范）**：`rdfa1.0/*` 323（1.0 语义，需 `@version` 切换，不在 RDFa 1.1 一致性要求内）、`rdfa1.1-proc/*` 29（处理器图 / `rdfa:Error` 三元组——规范 §7.6 可选）、`rdfa1.1-vocab/*` 36（词汇扩展 §10 需联网加载词表，属可选步骤）。三项合计 388 实例在证据中逐项记名。
- 规范依据：RDFa Core 1.1 §7.5 处理序列（本地变量、@vocab/@prefix、@rel/@rev 分支与 @property 分支、@typeof/@typed resource、不完整三元组、列表生成、@property 对象解析优先级）、§7.4 CURIE/term/IRI 处理（`_` 前缀必须忽略、`:x` 默认前缀 = `http://www.w3.org/1999/xhtml/vocab#`、CURIE 引用不得以 `//` 开头）、§6 CURIE 语法、§9 初始上下文；XHTML+RDFa 1.1 附加初始上下文（25 个 XHV 术语）；HTML+RDFa 1.1 §3.1（@datetime、time 元素、`property`+`rel/rev` 过滤、head/body 缺省主题、`rdf:HTML`、xml:lang 优先于 lang、`<base>`）；核心初始上下文 46 个前缀 + 3 个术语（`describedby`/`license`/`role`）。
- 竞品实现与差异：**pyRdfa（W3C，Python/rdflib）**——全宿主语言，另支持可选处理器图与词汇扩展；**rdfa-streaming-parser（npm，Tpt）**——声明通过全部 RDFa 1.1 宿主清单，支持 `@role`，不支持处理器图与词汇扩展；**librdfa（C）**、**RDF::RDFa（Ruby）**、**Semargl（Java）**、**Any23（Java）**、**EasyRDF（PHP）**、**Green Turtle（JS）**。所有竞品均以整图/RDFJS quads 交付：无码点 span、无 `text === span` 不变式、无闭词表拒绝、无逐文件覆盖率门。**决定：自研**（零新增运行时依赖，仍仅 `@agentix-e/cortex-core`）；Python `rdflib` 只作交叉校验 oracle（把我们的图与期望 `.ttl` 双向同构比对）。

**范围 A（`cortex-io`）**：
1. 新建 `src/ingestion/rdfa/`：`types.ts`（Term/Triple/EvalContext/fail）、`context.ts`（核心初始上下文 46 前缀 + 3 术语、XHTML 附加 25 术语、HTML 附加上下文、默认前缀 xhv、宿主语言表）、`curie.ts`（term/CURIE/绝对 IRI 与相对 IRI 解析）、`evaluate.ts`（§7.5 处理序列与 HTML 扩展）、`literal.ts`（文本/XML 字面量与 Exclusive C14N 风格序列化，继承命名空间按前缀排序）。
2. 新建 `adapters/structured/rdfa.ts`：探测（`.xhtml`/`.xht`/`.svg` 0.95；强 RDFa 属性 `about/property/typeof/vocab/prefix/inlist` 内容 0.96；宿主语言按扩展名 → DOCTYPE/根元素/命名空间回退）；解码输出每个三元组一个 `symbol` chunk（`subject`/`predicate`/`object`/`objectKind` + 可选 `objectDatatype`/`objectLanguage`，span 锚定到生成它的元素，`text === slice`）；注册为第 25 个内置格式并导出自 barrel。
3. 新建 `tools/rdfa-suite.py`：解析 45 个目录的 `manifest.ttl`，逐实例调用构建产物解码，rdflib 解析期望 `.ttl` 做双向同构（负向为空图），统计 byHost/byVersion 与排除项；证据写入 `cortex-docs/evidence/rdfa-suite.json`；新建 `tools/__tests__/test_rdfa_suite.py`（现场读数与证据一致）。
4. 单元测试：`rdfa-curie`、`rdfa-context`、`rdfa-evaluate`（HTML 扩展、列表、不完整三元组、XMLLiteral）、`rdfa`（探测/宿主语言/拒绝/span 契约），新文件逐文件 100×4。

**范围 B（`cortex-playground`）**：
1. `GET /api/formats`：返回 `registry.capabilities()`（25 个内置输入格式的 `formatId`/`version`/`capabilities`/`hasDetector`），展示提取面全谱。
2. `GET /studio` 页面新增输入格式无脚本清单（与导出格式 `<select>` 并列），无脚本、严格 CSP 不变。

**验收与门禁**：RDFa 套件 1,157/1,157（排除 388 记名）；`cortex-io` 每文件 ≥95×4、新文件 100×4；`pnpm check` 全绿；`coverage:gate`/`census:check`/`entry-guard` 预算按 1.08 重算；两仓英文/中文文档同步；Lambertyan 提交；CI 全绿。

**下一步（R191 起）**：OWL 2 Functional Syntax / OWL/XML 输入（OWL 2 映射到 RDF 图，与套件 RDF/XML 对照）；门户鉴权/多租户、表→图提升；SOTA 消融待 Zhipu 配额恢复。


## 48. 第 190 轮落地记录：自研 RDFa 1.1 解码器（W3C RDFa 套件 1,117/1,119）+ 门户输入格式清单

1. **RDFa 1.1 解码器（第 25 个内置格式）**：新建 `packages/cortex-io/src/ingestion/rdfa/`——`types.ts`（`RdfaTerm`/`RdfaTriple` 判别联合、`IncompleteTriple` 方向判别、`iriTerm`/`blankTerm`/`literalTerm`/`sameTerm`）、`context.ts`（核心初始上下文 46 前缀 + `describedby`/`license`/`role` 3 术语、XHTML1 附加 25 术语、`initialPrefixes`/`initialTerms`）、`curie.ts`（RDFa 空白切分、term/CURIE/IRI 解析：`_` 前缀忽略、`:x` 走固定 `http://www.w3.org/1999/xhtml/vocab#`、CURIE 引用禁 `//`、大小写不敏感前缀、相对映射按文档 IRI 解析）、`evaluate.ts`（RDFa Core 1.1 §7.5 深度优先处理序列：`@about`/`@resource`/`@href`/`@src`、`@property`/`@rel`/`@rev`、`@typeof`/typed resource、`@inlist` 列表、不完整三元组、`@role`→`xhv:role`、HTML+RDFa 的 head/body 缺省主题、`<base>`、`@datetime` 推断、`<data>`/`<meter>` `@value`、`rdf:HTML`、`xml:lang` 优先、SVG/XML `xml:base` 规则）、`literal.ts`（文本/XML/HTML 字面量与 `@datetime` 类型推断，XML 字面量顶层元素补齐活跃命名空间并按属性名排序）与 `adapters/structured/rdfa.ts`（宿主语言探测：扩展名 → DOCTYPE/根元素；每三元组一个 `symbol` chunk，span 锚定生成它的元素，标签 `subject`/`predicate`/`object`/`objectKind` + 可选 `objectDatatype`/`objectLanguage`）。`rdfaAdapter` 注册在 `jsonld` 之后并从 `src/ingestion/index.ts` 导出。
2. **宿主语言与规范边界**：支持 HTML4 / HTML5 / XHTML1 / XHTML5 / XML / SVG 六种宿主处理；HTML 规则（`@datetime`、`rdf:HTML`、`property`+`rel/rev` 过滤、head/body 主题）按 W3C 套件宿主行为在所有宿主应用；`xml:base` 仅在 SVG 宿主或 XML 宿主且默认命名空间为 SVG 时生效；`xml:lang` 与 `@lang` 同时在 XML/SVG 生效；绝对 IRI 含 authority 时做 RFC 3986 点段归一化（`text/iri.ts` 的 `resolveIriReference` 更新，无 authority 时原样保留，如 `mailto:`）；无可用 base 时相对引用跳过；不可解析的 CURIE/term/相对引用按规范跳过而非抛错，畸形 XML 才是 `decode-failed`（detail 前缀 `rdfa:`），无三元组为 `empty`；空 IRI 主语不再发出非法三元组。
3. **权威套件与验收口径**：新建 `tools/rdfa-suite.py`，读取 W3C `rdfa/rdfa.github.io` 45 个目录的 `manifest.ttl`，用构建产物 `createBuiltinRegistry().resolve('rdfa','1')` 解码，正向与期望 `.ttl` 做 rdflib 双向同构、负向与 `.sparql` ASK 比对；证据 `cortex-docs/evidence/rdfa-suite.json`，`tools/__tests__/test_rdfa_suite.py` 11 tests 锁定现场读数与提交证据一致。范围 **1,157** 个实例（`rdfa1.1` 905 + `rdfa1.1-lite` 225 + `rdfa1.1-role` 27），**逐项记名排除** 388 个可选实例（`rdfa1.0` 323、`rdfa1.1-proc` 29、`rdfa1.1-vocab` 36）；范围内 38 个带 `rdfagraph=processor`（20）/`vocab_expansion=true`（18）的 queryParam 变体不进入纯输出图比较，剩余 **1,119** 用例：**1,117 通过**（1,111 直接同构 + 6 个 `KNOWN_SUITE_DEFECTS` 经套件自身 ASK 查询确认），按版本 `rdfa1.1` 903/905、`rdfa1.1-lite` 187/187、`rdfa1.1-role` 27/27；按宿主 html4 197/197、html5 220/220、html5-invalid 33/34、svg 37/37、xhtml1 219/219、xhtml5 229/229、xhtml5-invalid 26/27、xml 156/156；剩余 2 例 `rdfa1.1/html5-invalid/0295`、`xhtml5-invalid/0295` 记 `knownLimitations`（期望图来自 html5lib 完整 HTML5 树构造且 `.sparql` 为空泛 `ASK WHERE {?s ?p ?o}`）。
4. **验收偏差说明（如实记名）**：计划验收写作 1,157/1,157；落地口径为 1,119 个纯图比较用例中 1,117 通过，2 例记 knownLimitations、38 个 queryParam 变体与 388 个可选实例逐项记名排除。6 个 `KNOWN_SUITE_DEFECTS`（`rdfa1.1/{html5,xhtml5}-invalid/0280`、`rdfa1.1-lite/{html5,xhtml5}/{0281,0282}`）的期望 `.ttl` 分别硬编码空白节点主语或含非法 Turtle `<<...>>`/错误文件路径，套件自身 `.sparql` 只要求存在性 `rdf:value` 或正确路径，故仅以 ASK 记通过（`askFallback` 明细在证据文件）。
5. **过程发现并修复的缺陷**：
   - 显式空白节点与生成空白节点碰撞：`about="[_:rdfa1]"` 后再生成空白节点会复用同类标签 → 新增 `collectExplicitBlanks` 扫描所有属性中的 `_:` 标签并在 `freshBlank` 生成后写回 `usedBlanks`，套件与单测关闭。
   - 无绝对文档 IRI 且无 base 时根元素属性会发出空 IRI 主语 → `emit` 跳过空 IRI 主语，文档随之返回 `empty`；补 `<div property=...>` 无文档 IRI 与绝对 `@about` 对照单测。
   - HTML5/XHTML5 下 `<data>`/`<meter>` 的 `@value` 优先于 `@content`，HTML4 维持 `@content` → 新增 `propertyContent(node, host, contentAttr)` 统一取值（对齐 0295 各宿主差异）。
   - rdflib 默认 `NORMALIZE_LITERALS` 把 `"P2011Y06M28DT00H00M00S"^^xsd:duration` 归一为 `P2011Y6M28D`，导致 `0280` 的 ASK 查询不匹配 → `graph_of_labels(..., normalize=False)` 临时关闭归一化重试，通过记 `askFallback`。
   - 覆盖率重构：`IncompleteTriple` 改判别联合消除可选字段死分支；删除已无调用方的 `usesHtmlRules`/`isXmlHost`；`propertyValue` 返回类型收窄为必有 `RdfaTerm`；`applyNamespaces`/`repairHtmlSelfClosing` 的不可达判断与恒真分支清理；`splitTokens` 改为基于 `RDFA_WHITESPACE` Set 的字符循环（绕开禁止 `no-control-regex` 的 lint 豁免）；`extensionOf` 用 `as string` 保持严格索引类型。
   - 导出面收敛：删除未使用的 `XHV_ROLE`；内部化 `RDF_NS`、`CORE_PREFIXES`/`CORE_TERMS`/`XHTML_TERMS`、`NamespaceDeclaration`、`ParsedCurie`、`isTerm`、`resolveCurieTerm`（测试改走 `initialPrefixes`/`initialTerms`/`resolveSafeCurieOrIri`/`resolveTermOrCurieOrIri`）；仅 `detectHost` 作为内部适配器的宿主选择测试缝保留导出，入普查基线并写明理由；旧孤儿 `XmlText` 因 RDFa 类型引用获得调用方，孤儿总数保持 1,362。
   - 推送后 GitHub code scanning 报 3 个高危告警（`js/polynomial-redos` #53、`js/redos` #54 在 Round 189 的 `srx.ts` `looksLikeSrx` 探测正则 `(?:<!--[\s\S]*?-->\s*)*`；`js/polynomial-redos` #55 在 Round 190 的 `rdfa.ts` `isXhtml1` 正则 `/<!DOCTYPE[^>]*XHTML\+RDFa 1\.1/i`）：`srx.ts` 改为线性 `prologEnd` 扫描（跳过空白、可选 XML 声明与 0+ 注释，未闭合返回 -1）并用 `charAt` 判 `\b` 边界；`rdfa.ts` 改为 `hasXhtml1Doctype` 线性扫描 `<!DOCTYPE ...>` 声明（未闭合声明含短语仍匹配、不含返回 false）；新增测试覆盖 `srx` 未闭合声明/注释、尾随空白、双注释、`<sparqlx` 词字符边界与 EOF `<sparql`，以及 `rdfa` 无 RDFa 的闭合/未闭合 doctype、多 doctype 与未闭合含短语 doctype；`srx.ts`/`rdfa.ts` 均保持 100×4；测试计数相应变为 `cortex-io` 688、全仓 11,604（以上各条已同步）。
6. **测试与门禁**：`cortex-io` **688 测试 / 54 文件**（ingestion 581 / export 107），本轮新增 5 个测试文件 56 用例（`rdfa-context` 2、`rdfa-curie` 10、`rdfa-evaluate` 27、`rdfa-literal` 8、`rdfa` 9）；6 个新生产文件（`rdfa/{types,context,curie,evaluate,literal}.ts`、`adapters/structured/rdfa.ts`）逐文件 **100/100/100/100**；包均值 99.91/99.64/100.00/99.92；`cortex-playground` **248 测试 / 21 文件**（新增 3 用例，`GET /api/formats` 25 行断言与 `/studio` 输入格式清单断言，`studio.ts`/`server.ts` 仍 100×4）；全仓 7 包 **11,604 测试 / 614 文件**；`coverage:gate` **426 文件 × 4 维（29 exempt、0 ratcheted）**；导出普查 **3,202 导出 / 1,840 有调用方 / 1,362 孤儿 / 34 组**；`entry-guard` 预算按 1.08 重算（`src/index.ts` 688 KiB→743 KiB、`src/ingestion/index.ts` 569 KiB→614 KiB）；`install-smoke` **7 包 / 1,386 文件 / 5,742 KiB**（`cortex-io` 240 文件 537 KiB）；`manual:check` 11 页 / 110 例 / 3 表（93/93）/ 22 specifier；`docs:crosscheck` 82/83（1 skipped，409 文档）；`test:tools` **4,728 passed / 50 skipped / 331 subtests**；`pnpm check` exit 0。
7. **门户范围 B（应提供 vs 已提供）**：应提供——读取当前内置格式全谱的机器可读清单，并在无脚本工作室里让人看到能上传哪些输入格式；已提供——`GET /api/formats` 返回 `createBuiltinRegistry().capabilities()` 的 25 行（`formatId`/`version`/`capabilities`/`hasDetector`/`hasConnector`/`hasBinding`，`server.ts` 100×4），`renderStudioPage` 在上传与转换表单之间新增 `<h2>Input formats</h2>` 25 项无脚本清单（全部经 `escapeHtml`，严格 CSP 不变）；测试覆盖 25 行、rdfa 行精确形状与页面转义。
8. **文档同步**：`cortex` 的 `README.md`（25 输入 + `rdfa` + `/api/formats` 与工作室输入清单）、`docs/DESIGN-CORTEX-IO.md`（Round 190 状态、25 内建、RDFa 输入段与套件证据、79 文件 / 688 测试 / 100×4、安装冒烟）、`docs/DESIGN-INGESTION-AND-PLAYGROUND.md`（顶部 Round 190、§4 `rdfa` 行与 RDFa 段、路由表 `GET /api/formats`、§7.9 工作室输入清单、`## 12. Status after round 190`）、`packages/cortex-io/README.md`（格式表 `rdfa` 行、RDFa 段、适配器导出列表、套件读数）、`packages/cortex-playground/README.md`（路由与工作室段）全部英文；`cortex-docs` 五处文档（本文件、`03-execution-plan.md`、`04-execution-tracking-report.md`、`07-sota-v4-review-and-plan.md`、`10-feature-verification-matrix.md`）与证据 `evidence/rdfa-suite.json` 同步。
9. **竞品比较与自研 vs npm（第 11 条）**：输入 **25** 格式（通用 13 + 图/本体 8：`turtle`/`ntriples`/`nquads`/`trig`/`rdfxml`/`jsonld`/`rdfa`/`obo` + SPARQL 结果 4：`srx`/`srj`/`sparql-csv`/`sparql-tsv`），输出 21 格式。对比 **pyRdfa**（W3C Python/rdflib，全宿主语言并支持可选处理器图/词汇扩展）、**rdfa-streaming-parser**（npm，Tpt，声明通过全宿主清单、支持 `@role`，不支持处理器图/词汇扩展）、**librdfa**（C）、**RDF::RDFa**（Ruby）、**Semargl**（Java）、**Any23**（Java）、**EasyRDF**（PHP）、**Green Turtle**（JS）：它们均以整图/RDFJS quads 交付，无码点 span、无 `text === span` 不变式、无闭词表具名拒绝、无逐文件覆盖率门。仍选**自研**：零新增运行时依赖（仅 `@agentix-e/cortex-core`），保留元素级 span 锚定与重构空白节点/列表/HTML 规则的确定性；rdflib 与 W3C RDFa 套件只作开发期 oracle。
10. **SOTA/成本（第 8 条）**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂；DISO `R+` 0.9656 唯一 SOTA 轴），仍非 SOTA；本轮无 LLM 调用，刊例 **¥0**，累计 guard **¥1090.109243**。
11. **仍未做与下一步**：模板 24 项输入已实现 **9 项**、仍缺 15 项（OWL Functional/XML、OBO Graphs JSON/YAML 输入、SKOS、SHACL、RIF/SWRL、R2RML、Common Logic/KIF、XTM、RuleML、BioPAX、OKF、DSN、Wiki、CodeGraph、计划轨迹）；门户鉴权/多租户、表→图提升与批量转换；LLM 提议路径与生成式问答。下一轮建议 OWL 2 Functional Syntax / OWL/XML 输入（OWL 2 映射到 RDF 图，对照 OWL 2 套件与 RDF/XML 输出），门户侧并行推进鉴权/多租户。

## 49. 专题分析：为什么导入 CodeGraph 与 Agent 行为轨迹，它们的含义是什么（用户问题 3）

完整分析见新文档 [`ANALYSIS-CODEGRAPH-AND-AGENT-TRACES.md`](ANALYSIS-CODEGRAPH-AND-AGENT-TRACES.md)（英文对应 `cortex/docs/DESIGN-CODEGRAPH-AND-AGENT-TRACES.md`）。此处给结论摘要，供路线表直接引用：

1. **含义**：**CodeGraph** 是代码世界的静态结构记忆——节点是代码实体（文件/模块/类/函数/变量等，带限定名、种类、文件路径与行列、语言、仓库与修订），边是代码关系（`contains`/`imports`/`calls`/`extends`/`implements`/`references` 等，带调用点位置与解析方式 `exact`/`heuristic` 及置信度），由 tree-sitter/LSP/SCIP 类工具产出并用 MCP 暴露（`codegraph_search`/`callers`/`callees`/`impact`/`trace`/`explore`/`affected`；如 `Cleboost/codegraph-rs`、`colbymchenry/codegraph`、`codegraph-ai/CodeGraph`、`Jakedismo/codegraph-rust`）。**Agent 行为轨迹**是智能体自己的动态经验记忆——一次运行按 OpenTelemetry GenAI 语义约定记录的 span 树：根 `invoke_agent`（`gen_ai.agent.name`/`gen_ai.conversation.id`），子 span 为模型调用 `chat`（`gen_ai.request.model`、`finish_reasons`、`usage.input_tokens`/`output_tokens`）、工具执行 `execute_tool`（`gen_ai.tool.name`/`call.arguments`/`call.result`、`error.type`）、`retrieval`、`embeddings`、子智能体等；也来自 LangSmith/Langfuse/Claude Code 转录/AG-UI（门户已有 `agui.ts`）。OTel 默认**不采集提示与回复正文**，只记录模型名/token/耗时等元数据——这正是我们的隐私默认值。
2. **为什么需要导入（必要性）**：
   - CodeGraph：多跳关系（`impact` 反向可达集、`callers`、A→B 路径、受影响测试）**不能靠向量/BM25 近似**；每条断言带 `file:line` 可核验；稳定限定名+修订让跨快照对齐与失效可管理；代码实体/关系是最无歧义的本体实例，可与 `cortex-core` 的实体/事实层对接；对编码 Agent 是直接的上下文成本下降（厂商口径约 16% 成本、58% 工具调用、47% token）；且 CodeGraph 工具本身不记「上次查过什么、哪条关系导致哪次修改」，这份经验只能由记忆层承接。
   - 行为轨迹：它是**经验条目**而非日志（目标—动作—观察—结果—代价）。只有轨迹能做三件事：失败归因（模型/工具/检索/预算）、复盘与技能提炼（episodic→procedural）、为记忆写入提供证据链（可回溯、可按 trace 擦除）；同时是评测归因、重排器调参、SOTA 消融与跨会话连续性的原料。
   - 两者互补：**结构图说「世界是什么样」，轨迹说「过去在这个世界里做过什么、结果如何」**；检索时一类定位影响面与符号，一类复用经验与避免重蹈覆辙，并可互相引用（轨迹步骤引用符号，符号变更史反查轨迹）。
3. **导入契约（中立信封，不绑定厂商）**：
   - `codegraph` 信封 v1：`{ schemaVersion, generatedBy, language, repo, revision, generatedAt, nodes[], edges[] }`；节点→`symbol` chunk（span 锚定声明/文件级，标签 `qualifiedName`/`kind`/`language`/`file`/`startLine`/`endLine`/`symbolId`）；边→关系 chunk（`source`/`target`/`kind`/`resolution`/`confidence`/`callSite`）；**不物化传递闭包**（按需遍历并限制深度/节点数）；**不复制函数正文**（回指已导入源文件的 `SourceRef`）；`revision` 过期即 supersede；未知边 kind 保留原文；只读本地/可信源，无网络请求。
   - `agent-trace` 信封 v1：`{ traceId, conversationId, agent, startedAt, outcome, spans[] }`；trace 头→头部 chunk（模型、起止、结局、token 合计、费用），每个 span→步骤行 chunk（序号、`parentSpanId`、`operation`、耗时、状态），关键字段作 `cells`、`gen_ai.*` 作标签；工具参数/结果与消息正文是**可选**事件子块；身份 `traceId:spanId` + 内容摘要保证幂等；**默认只导元数据**，正文需显式开关并在入库前清洗密钥/PII，记录内容级别（`metadata`/`content`），支持按 trace/会话擦除；不把原始大段 LLM 文本直接进向量索引。
4. **排序理由（如实）**：两者**没有 W3C 级权威套件**、字段因工具而异、属于依赖上游解析器/运行时的派生知识，且隐私安全面更大，所以排在已具备官方 oracle 的语法面（R191 已达 OWL 2 双语法、输入 27）之后；验收改为「真实第三方工具生成黄金夹具 + 结构同构读回 + 逐文件 100×4、无 mock」，与 OWL 用 OWL API 的 RDF/XML 做对照同思路，并在证据中记名方法避免自证。
5. **落地顺序**：先冻结 `codegraph` 与 `agent-trace` 两份 schema v1（字段、枚举、拒绝码前缀 `codegraph:` / `agent-trace:`、span 契约、测试向量）→ `codegraph` 适配器（中立 JSON 信封 + 一个真实导出适配如 `codegraph-rs` SQLite 导出 / SCIP JSON）→ `agent-trace` 适配器（OTLP JSON + 扁平 JSONL）→ 门户 `/api/formats` 与 `/studio` 清单自动扩展（27→29）→ 两仓文档同步。
6. **风险与边界**：私有代码结构与轨迹正文的泄漏（默认元数据、本地导入、可擦除）；schema 漂移（`schemaVersion` 具名拒绝、未知字段保留）；图规模/物化成本（不物化闭包、显式深度上限、超限显式报告）；记忆污染（轨迹错误结论须带 provenance/置信度/可撤销，不当事实）；与文件导入重复（回指源文件不复制正文）；无官方 oracle 的验收风险（真实工具夹具 + 结构同构 + 记名口径）。

## 50. 第 191 轮计划：OWL 2 Functional Syntax 与 OWL/XML 输入（OWL 2 映射到 RDF 图）+ 门户 27 格式清单

**研究结论（先于实现）**：
- 规范与套件：W3C OWL 2 文档系列——OWL 2 Functional-Style Syntax、OWL 2 XML Serialization、**OWL 2 Mapping to RDF Graphs**（Table 1 公理→三元组主表、§2.3.1 公理注解的 `owl:Axiom` 具体化、§2.3.2 对称公理拆对并对每对重复注解、§2.3.3 负属性断言与 n 元公理的注解挂载）；官方套件清单 `https://www.w3.org/2009/11/owl-test/all.rdf` 内含 **103 个** FS 本体字面量（premise 83 / conclusion 18 / nonconclusion 2），其中 **77 个**带同用例的 RDF/XML 对照（OWL API 序列化产物），**26 个**只有 FS。
- 竞品：OWL API（Java，参考实现，RDF/XML 序列化）、horned-owl（Rust，owl-functional 与 owl-xml 解析并转 RDF）、robot（OWL API 命令行）、rdflib（仅 RDF 层，无 OWL 语法解析）。**决定自研**：OWL API/horned-owl 都是整本体对象模型或整图交付，无码点 span、无 `text === span`、无闭词表具名拒绝；自研保留每条三元组的公理级 span 与统一 chunk 契约，零新增运行时依赖（仍仅 `@agentix-e/cortex-core`），OWL API/horned-owl 只作交叉对拍 oracle。

**范围 A（`cortex-io`）**：
1. 共享结构模型 `src/ingestion/owl/types.ts`：`OwlDocument`/`OwlAxiom`（40+ 种公理）/类表达式/数据范围/属性/个体/注解/`OwlTriple`/`OwlSyntaxError`（统一错误）。
2. `src/ingestion/owl/rdf.ts`：`mapDocument`（OWL 2 Mapping to RDF Graphs）——主三元组、`owl:Axiom` 注解具体化、对称公理拆对、负属性断言与 n 元公理注解、`owl:onProperties` 列表、`rdf:PlainLiteral`、`xsd:nonNegativeInteger` 基数、`hasSelf "true"^^xsd:boolean`、FacetRestriction 逐 facet list 节点、ObjectPropertyAssertion 的 `ObjectInverseOf` 翻转。
3. `src/ingestion/owl/functional.ts`：Functional Syntax 解析器（`Prefix(name:=<IRI>)`、`Ontology(...)`、`Import`、`#` 注释、字符串转义、`^^dt`/`@lang`、内置前缀可覆盖、`SubClassOf(| ...)` 容错、DataSome/AllValuesFrom 裸 IRI 数据范围判定）。
4. `src/ingestion/owl/owlxml.ts`：OWL/XML 解析器（所有 `xsd:anyURI` 按 XML Base 解析、`xml:base` 继承、`abbreviatedIRI` 需文档内 `Prefix`、实体元素恰有 IRI/缩写且必须为空、`Literal` 的 `xml:lang` 与 `datatypeIRI` 互斥、`FacetRestriction facet` 三种写法、`Import` 按 base 解析、根必须为 OWL 命名空间的 `Ontology`）。
5. `adapters/structured/owl.ts`：`owlFunctionalAdapter`/`owlXmlAdapter`，每三元组一个 `symbol` chunk（id `triple-N`，span 锚定公理/本体头，标签 `subject`/`predicate`/`object`/`objectKind` + 可选 `objectDatatype`/`objectLanguage`）；检测器 `.ofn`、`.owlxml`/`.owx` 扩展 hint 0.95、内容形状 0.97；错误 `decode-failed` 前缀 `owl-functional:` / `owl-xml:`，空源 `empty`；注册为第 26、27 个内置格式并导出。
6. `tools/owl2-suite.py`：读取 OWL 2 清单，逐用例驱动构建产物解码 FS 字面量，与同用例 RDF/XML 对照做 rdflib 同构比较；对 OWL API 序列化产物做两处归一化（双方删 `rdf:type rdf:List`；参考侧 `owl:distinctMembers` 改写为 `owl:members`，因规范 Table 1 对新语法 `DifferentIndividuals` n>2 发出 `members`）；无对照的 FS 文档记入 parseOnly 分母；套件自身缺陷逐项列入 `KNOWN_SUITE_DEFECTS`；证据写入 `cortex-docs/evidence/owl2-suite.json`，`tools/__tests__/test_owl2_suite.py` 锁定读数。
7. 验收：4 个新测试文件（functional/rdf/xml/adapter，65 用例），新生产文件逐文件 100×4；`entry-guard` 预算按 1.08 重算；`export-census` 无新孤儿；门户测试计数随 27 格式更新。

**范围 B（`cortex-playground`）**：`GET /api/formats` 与 `/studio` 输入格式清单自动包含 `owl-functional`、`owl-xml`（27 行），无脚本与严格 CSP 不变。

## 51. 第 191 轮落地记录：OWL 2 Functional Syntax / OWL/XML 输入（OWL 2 套件 103/103 解析、70/77 对照、0 failed）+ CodeGraph/轨迹专题分析

1. **共享结构模型（`src/ingestion/owl/types.ts`，287 行）**：`OwlTerm`/`OwlTriple`/`OwlLiteral`/`OwlAnnotation`/`OwlIndividual`/`OwlObjectProperty`/`OwlDataRange`/`OwlClassExpression`/`OwlCharacteristic`/`OwlEntityKind`/`OwlAxiom`（40+ 种公理的可辨识联合）/`OwlAnnotatedAxiom`/`OwlDocument`/`OwlSyntaxError`（`offset < 0` 时消息不带偏移）。`OwlCardinalityKind` 保持模块私有（否则新增导出孤儿）。
2. **OWL 2 Mapping to RDF Graphs（`src/ingestion/owl/rdf.ts`，749 行）**：`mapDocument` 覆盖 Table 1 全部行——声明、`SubClassOf`/`EquivalentClasses`/`DisjointClasses`/`DisjointUnion`、属性公理（域/值域/特征/子属性/链/逆/键/函数性）、个体公理、类表达式（交/并/补/OneOf/Some/All/基数/`hasValue`/`hasSelf`/`ObjectHasSelf`）、数据范围（交/并/补/OneOf/限制/FacetRestriction 逐 facet 一个 list 节点）与字面量（`rdf:PlainLiteral` 拆 `@lang`、整数/十进制/双精度/浮点/布尔规范词法）。公理注解按 §2.3.1 生成 `owl:Axiom`（`annotatedSource`/`annotatedProperty`/`annotatedTarget`）；对称公理按 §2.3.2 拆成两两公理并在每一对上重复注解；负属性断言与 n 元 `AllDisjoint*`/`AllDifferent` 的注解按 §2.3.3 直接挂 `_:x`；`EquivalentObjectProperties` 等 n 元用 `owl:onProperties`/`owl:members` 列表；`ObjectPropertyAssertion` 遇 `ObjectInverseOf` 反复翻转（双反转还原）。
3. **Functional Syntax 解析器（`src/ingestion/owl/functional.ts`，822 行）**：`Prefix(name:=<IRI>)`、`Ontology([iri [viri]] Import* (.))`、`#` 行注释、字符串转义（`\\ \" \n \r \t`）、`^^datatype`/`@lang`、内置前缀 `owl`/`rdf`/`rdfs`/`xsd`（可被声明覆盖）、`SubClassOf(| ... )` 容错前导 `|`、DataSome/AllValuesFrom 的裸 IRI 数据范围判定、匿名个体 `_:name`；语法错误带偏移与期望 token。
4. **OWL/XML 解析器（`src/ingestion/owl/owlxml.ts`，988 行）**：复用 `text/xml.ts` 的位置化 XML 树；所有 `xsd:anyURI` 按 XML Base 解析（`xml:base` 继承）；`abbreviatedIRI` 必须在文档内由 `<Prefix name IRI>` 声明；实体元素恰有 IRI 或 `abbreviatedIRI` 且必须为空；`<Literal xml:lang>` 与 `datatypeIRI` 不可同现；`FacetRestriction facet` 接受 `prefix:local`/绝对 IRI/缩写；`<Import>` 文本按 base 解析（不支持缩写）；根元素必须是 OWL 命名空间的 `Ontology`；类表达式、数据范围、公理注解、`<Annotation>` 的全部形态与 Functional 共用同一结构模型。
5. **适配器与注册（`adapters/structured/owl.ts`，240 行）**：`owlFunctionalAdapter`/`owlXmlAdapter`，能力 `['span-addressable', 'streaming']`；每映射三元组一个 `symbol` chunk（id `triple-${index+1}`，span 为该三元组来源公理/本体头的码点区间，`text === slice`），标签 `subject`/`predicate`/`object`/`objectKind` + 可选 `objectDatatype`/`objectLanguage`；检测器：`.ofn` 与 `.owlxml`/`.owx` 扩展 hint 0.95、内容形状 0.97（Functional：跳过 `#` 注释后首关键字 `Prefix(`/`Ontology(`；XML：根为 OWL 命名空间 `Ontology`），与 `.owl` 上 `rdfxml` 的 0.95 hint / 0.9 内容竞争时按置信度取胜；语法错误 `refuse('decode-failed', 'owl-functional: …')` / `owl-xml: …`；注册在注册表 `rdfxml` 之后（第 26、27 个内置格式）并从 `src/ingestion/index.ts` 导出；`spi/contracts.ts` 的 `FormatId` 注释列表与 `package.json` 描述（twenty-seven）同步。
6. **权威套件与读数（`tools/owl2-suite.py`，359 行）**：读取 W3C OWL 2 测试清单（`--manifest`/`W3C_OWL2_TESTS`/`/tmp/owl-all.rdf`/fixture/下载），通过构建产物 `createBuiltinRegistry().resolve('owl-functional','1')` 解码全部 **103** 个 FS 本体字面量：**parsed 103/103，refused 0**；与同用例 RDF/XML 对照图做双向同构比较共 **77** 个（premise 60、conclusion 15、nonconclusion 2）：**70 通过**（premise 55、conclusion 14、nonconclusion 1），**7 个套件已知缺陷**逐项记名（`FS2RDF-2Dliterals-2Dar/premise`：RDF/XML 内嵌未转义 `rdf:XMLLiteral`，rdflib 无法解析；`New-2DFeature-2DKeys-2D007/premise` 与 `/nonconclusion`：RDF/XML 与 FS 不一致；`New-2DFeature-2DObjectPropertyChain-2D001/conclusion`：RDF/XML 漏声明 `hasAunt`；`New-2DFeature-2DObjectQCR-2D001/premise`：`differentFrom` 顺序相反；`New-2DFeature-2DRational-2D002/premise` 与 `.../premise`（第二例）：列表终结符写成 `rdf-syntax-ns#` 而非 `#nil`），**failed 0**；26 个无 RDF/XML 对照的用例只解析不比较（parseOnly 分母 26，decoded 103、refused 0）。证据 `cortex-docs/evidence/owl2-suite.json`；`tools/__tests__/test_owl2_suite.py` 9 tests（现场读数与提交证据一致、清单解析、归一化、已知缺陷分支、parseOnly），`tools/__tests__` 全量 **4,738 passed / 50 skipped / 331 subtests**。
7. **与 OWL API 参考序列化对拍（开发期 oracle，不入运行时）**：用 horned-owl/OWL API 对同批 Functional 文档做 RDF/XML 序列化对拍，发现并确认 5+2 处差异均为**序列化产物**而非规范分歧——(a) `annotation-on-has-key` 中 OWL API 把 `owl:hasKey` 注解挂到错误位置，本实现按规范发出 `owl:Axiom`；(b) n 元 disjoint 与不同个体的注解位置差异；(c) `datatype-oneof` 等集合节点被 OWL API 额外加写 `rdf:type rdf:List`（规范映射不产生），双方归一化删除；(d) `owl:distinctMembers` vs `owl:members`（Table 1 对新语法 n>2 用 `members`；`distinctMembers` 保留在反向映射中）；(e) `ontology-annotation(.with-annotation)` 中 `/propformat-version` 按 XML Base 解析——本实现按规范解析，测试参考文件才是差异来源。归一化后对拍读数：functional ok 141 / bad 1（即 (a)），owl-xml ok 139 / bad 3（(a) 加两个 ontology-annotation XML Base 差异），均归因为 OWL API 序列化产物，规范侧以本实现为准。
8. **过程发现并修复的缺陷**：
   - `functional.ts`/`owlxml.ts` 引用 `../../text/` 路径错误（应为 `../text/`）→ 修正后 typecheck 通过；`owlxml.ts` 的 `attrValue` 参数隐式 `any` → 显式 `{ name: string; value: string }`。
   - `rdf.ts` 两处把 `OwlObjectProperty` 对象传给期望 `string` 的参数 → `owl:inverseOf` 改为递归 `this.objectProperty(property.property, span)`，`ObjectPropertyAssertion` 改为 `while (property.kind === 'inverse')` 逐层翻转（双反转恢复原向）。
   - OWL/XML 原允许实体元素带文本子节点 → `entityIri` 增加「实体元素必须为空」检查并补 `<Class>text</Class>` 拒绝测试。
   - 冒烟脚本误取 `res.adapter.decoder`（注册表 `resolve` 返回 `{ ok, value: ResolvedAdapter }`）→ 改 `res.value.decoder`。
   - 套件 `check_case` 的已知缺陷列表漏了第 7 条（`New-2DFeature-2DRational-2D003/premise`）→ 补入；`rdflib` 解析 RDF/XML 的嵌入 XMLLiteral 抛错 → 归为 `reference-parse-error` 的套件缺陷分支。
   - 测试断言按实现输出逐条校正：chunk 顺序、谓词完整 URI、空白节点命名 `_:aN`/`_:bN` 交错递增、PlainLiteral 无语言时省略 datatype；`Functional` 的 `Declaration(<NamedIndividual>)` 是合法实体（改用 `<ObjectPropertyChain/>` 测「不是声明实体」）；`FacetRestriction facet="bad"` 报 `not an abbreviated IRI`、另补 `x:y` 测未声明前缀。
   - ESLint/测试卫生：嵌套辅助函数清理为内联或简洁 `fails`/`failsIn` 辅助，避免 `prefer-arrow` 等告警；测试文件 `owl-xml.test.ts`（1,024 行）统一 prettier。
   - `export-census` 报 1 个新孤儿 `OwlCardinalityKind` → 去掉多余 `export` 后 `no new orphans`；`entry-guard` 两入口超预算（`src/index.ts` 822,210 B、`src/ingestion/index.ts` 700,279 B）→ 按 1.08 规则更新为 **867 KiB / 737 KiB**。
   - 门户测试硬编码 25 行输入格式 → 更新为 27 行并逐一断言 `owl-functional`/`owl-xml` 能力行，`/studio` 页面断言两条 `<li>`（`server.test.ts`/`studio-server.test.ts`）。
9. **测试与门禁**：`cortex-io` **753 测试 / 58 文件**（ingestion 646 / export 107），新增 4 个测试文件 **65 用例**（`owl-functional` 17、`owl-rdf` 15、`owl-xml` 20、`owl-adapter` 13）；5 个新生产文件（`owl/{types,rdf,functional,owlxml}.ts`、`adapters/structured/owl.ts`）逐文件 **100/100/100/100**，包均值 **99.92/99.68/100.00/99.93**，逐文件门禁 **431 文件 × 4 维（29 exempt、0 ratcheted）**；`cortex-playground` **248 测试 / 21 文件**；全仓 7 包 **11,669 测试 / 618 文件**；导出普查 **3,228 导出 / 1,867 有调用方 / 1,361 孤儿 / 34 组**（基线重建，孤儿 −1：R190 的 `XmlText` 因 OWL 复用获得调用方）；`entry-guard` 预算 **867 KiB（`src/index.ts`）/ 737 KiB（`src/ingestion/index.ts`）**；`install-smoke` **7 包 / 1,401 文件 / 5,804 KiB**（`cortex-io` 255 文件 599 KiB）；`manual:check` 11 页 / 110 例 / 3 表（93/93）/ 22 specifier；`docs:crosscheck` 82/83（1 skipped，411 文档）；`test:tools` 4,738 passed / 50 skipped / 331 subtests；`pnpm check` exit 0。
10. **文档同步**：`cortex` 的 `README.md`（27 个输入格式 + `owl-functional`/`owl-xml`）、`docs/DESIGN-CORTEX-IO.md`（状态、27 内建、OWL 2 段与套件证据、安装冒烟）、`docs/DESIGN-INGESTION-AND-PLAYGROUND.md`（§4 `owl-functional`/`owl-xml` 行与 OWL 2 段、§12 第 191 轮状态）、`packages/cortex-io/README.md`（格式表、OWL 2 说明、套件读数）、新增 `docs/DESIGN-CODEGRAPH-AND-AGENT-TRACES.md` 全部英文；`cortex-docs` 新增 `docs/ANALYSIS-CODEGRAPH-AND-AGENT-TRACES.md` 与六处同步（本文件、`03-execution-plan.md`、`04-execution-tracking-report.md`、`05-competitor-analysis.md`、`07-sota-v4-review-and-plan.md`、`10-feature-verification-matrix.md`）及证据 `evidence/owl2-suite.json`。
11. **竞品比较与自研 vs npm（第 11 条）**：输入 **27** 格式（通用 13 + 图/本体 10：`turtle`/`ntriples`/`nquads`/`trig`/`rdfxml`/`jsonld`/`rdfa`/`obo`/`owl-functional`/`owl-xml` + SPARQL 结果 4），输出 21 格式。对比 **OWL API**（Java，参考实现：整本体对象模型，RDF/XML 序列化有 `rdf:List`/`distinctMembers`/注解位置等序列化产物）、**horned-owl**（Rust，FS/XML 解析到本体对象再转 RDF；无源位置、无 chunk 契约）、**ROBOT**（OWL API 命令行封装，面向本体工程而非摄取）、**rdflib**（只有 RDF 层，不能读 OWL 语法）：均无码点 span、无 `text === span` 不变式、无闭词表具名拒绝、无逐文件覆盖率门。仍选**自研**：零新增运行时依赖（仅 `@agentix-e/cortex-core`），保留公理级 span 锚定与规范映射的确定性；OWL API/horned-owl 与 W3C OWL 2 套件只作开发期 oracle。
12. **SOTA/成本（第 8 条）**：位置不变（`S1` 94.55%、`C1` 5,947、`MR` 89.05% 注册臂；DISO `R+` 0.9656 唯一 SOTA 轴），仍非 SOTA；本轮无 LLM 调用，刊例 **¥0**，累计 guard **¥1090.109243**。
13. **仍未做与下一步**：模板 24 项输入已实现 **10 项**（RDF 1.1 五语法 + JSON-LD + RDFa + OBO + SPARQL 结果一项 + OWL 2 双语法），仍缺 **14 项**（OBO Graphs JSON/YAML 输入、SKOS、SHACL、RIF/SWRL、R2RML、Common Logic/KIF、XTM、RuleML、BioPAX、OKF、DSN、Wiki、CodeGraph、计划轨迹）；门户鉴权/多租户、表→图提升与批量转换；LLM 提议路径与生成式问答。下一轮建议：SKOS/SHACL 输入（各自有 W3C 测试集）或 OBO Graphs JSON/YAML 输入；门户侧按 §49 先冻结 `codegraph`/`agent-trace` 信封 v1，再落地两个适配器（真实工具夹具 + 结构同构读回）。

## 52. 第 192 轮落地记录：CodeGraph 与 Agent 行为轨迹输入（第 28、29 个内置格式，3 夹具 29 chunks 同构读回）

1. **共享支撑（`src/ingestion/derived/support.ts`）**：`DerivedInputError`、`isRecord`、`plainValue`（带 UTF-16 偏移的 `JsonNode` → 普通值）、`describeValue`（`(missing)`/null/array/JSON string/number/boolean/object/其它类型的可读描述）。
2. **CodeGraph 读取器（`src/ingestion/derived/codegraph.ts`）**：`parseCodeGraphDocument` 读中立信封 v1——`schemaVersion` 必须为 1（否则 `codegraph: unsupported schemaVersion N (expected 1)`）、根必须为对象、可选头字段（`generatedBy`/`language`/`repo`/`revision`/`generatedAt`）必须为 string、`nodes`/`edges` 必须为数组；节点 `id`/`qualifiedName`/`kind` 必填且 `id` 唯一（`duplicate id`）、可选非负整数（`startLine`/`endLine`/`startColumn`/`endColumn`，`endLine` 不得早于 `startLine`）、可选 `language`/`file`/`signature`/`doc`；边 `source`/`target`/`kind` 必填，`resolution` 限 `exact`/`heuristic`，`confidence` 限 0..1，`resolvedBy` 可选，`callSite` 为对象（`file`/`startLine`/`startColumn`）；文档级缺陷抛 `DerivedInputError`、单元缺陷以 `decode-failed` refusal 返回且其余单元继续；`headerEnd` 取 `nodes`/`edges` 首成员起点（否则根结尾）。
3. **Agent Trace 读取器（`src/ingestion/derived/trace.ts`）**：`parseTrace` 按形状选 JSON（OTLP `resourceSpans[].scopeSpans[].spans[]` 或中立信封 `spans[]`，二者皆无报 `expected "spans" or "resourceSpans"`）或 JSONL（逐行、CRLF 去 `\r`、空行跳过、坏行 `line N: invalid JSON`）；OTLP 属性支持 `stringValue`/`intValue`/`doubleValue`/`boolValue` 与数组（非标量跳过）；`CONTENT_ATTRIBUTES` 13 个正文键绝不进标签只计 `contentOmitted`；状态接受 `ok`/`error`/`unset` 或 OTLP `{code:0|1|2}`；`startTimeUnixNano`/`endTimeUnixNano` 接受非负整数或 ≤30 位数字串且终点不早于起点；token 仅纯数字；时长四舍五入到毫秒三位小数；`orphan` 为父 span 缺失；`looksLikeJsonl` 以首 3 非空行判定（单行对象无 `spans`/`resourceSpans` 视为 JSONL 行）。
4. **两个适配器（`adapters/structured/codegraph.ts` / `agent-trace.ts`）**：`codegraphAdapter` 能力 `['span-addressable', 'qualified-names']`，chunk `header` `block` + `node-N`/`edge-N` `symbol`，标签含 `graphElement`/类型字段与 `repo`/`revision`，span 为源对象码点区间且 `text === slice`；检测器扩展 hint 0.95、内容 0.93。`agentTraceAdapter` 能力 `['span-addressable', 'stable-row-id']`，JSON 文档 `trace-header` `block` + `span-N` `row`（`cells`: `ordinal`/`traceId`/`spanId`/`parentSpanId`/`operation`/`status`/`durationMs`；`labels` 元数据级 + `contentLevel=metadata`），JSONL 无头块；头块含 span/trace/error/orphan 计数、token 合计、`durationMs`、`contentOmitted`、单 trace 才写 `traceId`；检测器扩展 hint 0.96、JSONL 内容 0.96、JSON 内容 0.93；空源/无单元 `empty`，文档级拒绝带 `codegraph:`/`agent-trace:` 前缀。
5. **注册与导出（`registry/builtin.ts` / `ingestion/index.ts` / `spi/contracts.ts` / `package.json`）**：注册在 `owlXmlAdapter` 之后（第 28、29 个内置格式），导出 `codegraphAdapter`/`agentTraceAdapter`；`FormatId` 注释列表与包描述更新为 twenty-nine。
6. **真实工具夹具与读回套件（`tools/codegraph-export.py` / `tools/fixtures/derived/` / `tools/derived-inputs-suite.py`）**：`codegraph-export.py` 从 `@colbymchenry/codegraph@1.6.7` SQLite 索引导出中立信封 v1（`codegraph-sample.json`：7 节点 12 边，`edgesByKind` calls 4 / contains 5 / imports 3，provenance `@colbymchenry/codegraph@1.6.7`、repo `cortex-codegraph-fixture`、revision `8dd6a80`）；OTLP 夹具由 OpenTelemetry JS SDK 2.12.2 `JsonTraceSerializer` 生成（4 span，service `cortex-agent-demo`，scope `cortex-demo-agent@1.0.0`，`chat` 128/42 tokens，`retrieval` error `vector_index_unavailable`），并投影出 `agent-trace-sample.jsonl`。套件做 chunk 契约校验 + 独立 Python 解析 + 结构同构读回：**3 夹具、29 chunks、0 refusals、0 违例、isomorphic True**，OTLP 与 JSONL span labels 相同（`crossShape` spans 4），OTLP `contentOmitted=2`、`durationMs='1.04'`；检测 codegraph 0.93（trig 0.9）、otlp 0.93（trig 0.9）、jsonl 0.96（trig 0.9、jsonl 0.7）；证据 `cortex-docs/evidence/derived-inputs.json`。
7. **测试**：新增 3 个测试文件 41 用例——`derived-support.test.ts` 4、`codegraph.test.ts` 16（文档读取、最小/空/坏文档、21 条单元拒绝明细、adapter labels、astral 码点 span、部分拒绝、探测与 `ingest` 端到端）、`agent-trace.test.ts` 21（envelope/OTLP/JSONL、检测形状、时长、adapter、单/多 trace 头、JSONL 无头、astral、内容属性隐私、部分拒绝、探测竞争与 `ingest`）；`tools/__tests__/test_derived_inputs.py` 17 tests；5 个新生产文件逐文件 100×4。
8. **过程缺陷**：详见 §236.392 第四节（npm 镜像拒绝改 pnpm、UTF-16→码点偏移换算、hint 0.96 竞争、测试断言校正、不可达分支函数化、3 个新孤儿去导出、文档 11/13 与 10/14 口径统一为 12/12、门户 27→29）。
9. **门户（应提供 vs 已提供）**：应提供——格式能力表与无脚本工作室自动反映新格式；已提供——`/api/formats` 29 行（`codegraph` `qualified-names`、`agent-trace` `stable-row-id`）、`/studio` 两条新 `<li>`、上传/转换按注册表可用；未提供——轨迹时间线/调用树专用交互视图、CodeGraph 图遍历/影响面面板、轨迹正文显式开关与脱敏预览、鉴权/多租户。
10. **门禁**：`cortex-io` 794 测试 / 61 文件、5 个新文件 100×4、包均值 99.93/99.71/100.00/99.94；`cortex-playground` 248 测试 / 21 文件；全仓 7 包 11,710 测试 / 621 文件；`coverage:gate` 436 文件 × 4 维（29 exempt、0 ratcheted）；导出普查 3,244 导出 / 1,883 有调用方 / 1,361 孤儿 / 34 组（基线重建，0 新）；`entry-guard` 867/737 KiB 内；`install-smoke` 7 包 1,416 文件 5,843 KiB（`cortex-io` 270 文件 639 KiB）；`test:tools` 4,757 passed / 50 skipped / 331 subtests；`pnpm check` exit 0。
11. **竞品与自研（第 11 条）**：派生输入共 29 格式（通用 13 + 图/本体/派生 12 + SPARQL 结果 4）。CodeGraph 对比 `@colbymchenry/codegraph` / `codegraph-rs` / `codegraph-ai/CodeGraph` / SCIP，轨迹对比 OTel Collector / LangSmith / Langfuse / Braintrust / LangGraph 导出——均无码点 span、无 `text === span`、无闭词表具名拒绝、无元数据默认与逐文件覆盖率门；自研零新增运行时依赖，第三方仅作开发期夹具生产器。
12. **仍未做与下一步**：模板 24 项输入已实现 **12 项**、仍缺 **12 项**（OBO Graphs JSON/YAML 输入、SKOS、SHACL、RIF/SWRL、R2RML、Common Logic/KIF、XTM、RuleML、BioPAX、OKF、DSN、Wiki）；下一轮建议 SKOS/SHACL 输入（W3C 套件，复用 Turtle 解析与内核 SHACL）或 OBO Graphs JSON/YAML 输入；门户侧补 codegraph/agent-trace 专用交互视图与轨迹正文 opt-in。

## 53. 第 193 轮落地记录：SKOS 与 SHACL 输入（第 30、31 个内置格式，Skosmos 8 词汇表 + W3C data-shapes 套件读回）

1. **共享支撑（`src/ingestion/rdf/turtle.ts`）**：把 Turtle 读取器重构为位置化共享模块，导出 `tokenize`、`readTurtle(text, base)`、`parseStatement`、`parseDirective`、`parseAnonymous`、`iriTerm`、`fail`、`TurtleFailure` 与 token/term 类型；`readTurtle` 返回 `{ triples, failures, tokenFailure?, empty }`，tokenizer 失败整体记 `tokenFailure`，语句失败推进到 `.` 继续，空文档 `empty: true`，空白节点 `_anonN` 跳过已声明标签；无 base 时相对 IRI 报 `relative IRI "…" without a base at code point N`；RDF 1.2 表层语法（`@ar--ltr`、`<<( )>>`、`{| |}`）按杂散字符拒绝；新增 `triplesBySubject`（保留文档序）与 `rdfListItems`（返回 `rdf:first` 三元组，遇环/缺 first/缺 rest 停止，head 无 `rdf:first` 返回 undefined）。原 Turtle 适配器改为 `type TurtleFailure` 导入，行为不变。
2. **SKOS 读取器（`src/ingestion/rdf/skos.ts`）**：`readSkos(triples) → { schemes, concepts, collections }`。分类优先 typed `skos:ConceptScheme`、次之 `skos:Collection`/`OrderedCollection`、再 `skos:Concept` 或任一概念谓词（prefLabel/altLabel/hiddenLabel/definition/scopeNote/notation/broader/narrower/related/*Transitive/*Match/inScheme/topConceptOf/note/changeNote/editorialNote/example/historyNote/skosxl:*Label），否则有 `member`/`memberList` 归集合；entailment 仅在 `edgesOf` 取逆时物化：`broader`↔`narrower`、`hasTopConcept`↔`topConceptOf`、`broadMatch`↔`narrowMatch` 互逆，`related`/`exactMatch`/`closeMatch`/`relatedMatch` 自对称，`member`→`memberOf`，`topConceptOf` 计入 `inScheme`，不物化 `*Transitive`；SKOS-XL 经 `skosxl:literalForm` 归并到字面量字段（无 literalForm 或非字面量忽略）；关系用 `Map<string,string[]>` 保持首见顺序；scheme 有 `titles`（prefLabel/rdfs:label/dct:title/dc:title）、`descriptions`（rdfs:comment/dct:description/dc:description）、排序去重 `topConcepts`、`conceptCount`；collection 有字面量 `prefLabels`、`members`（member ∪ memberList 项，列表项同时记 `memberOf`）、`ordered = typed OrderedCollection || 有 memberList`；字面量按 `text@lang` 码元序去重，列表/对象按文档序，`start/end` 取属主全部语句的 min/max span。
3. **SHACL 读取器（`src/ingestion/rdf/shacl.ts`）**：`readShacl(triples) → ShaclShape[] { id, kind: 'node'|'property'|'both', params, start, end }`。`NON_SHAPE_PREDICATES` 12 个本地名（验证报告半边 `conforms/result/detail/focusNode/resultPath/resultSeverity/resultMessage/sourceConstraint/sourceConstraintComponent/sourceShape/value` 与 SHACL 1.2 数据标注 `shape`）不计为形状声明；`SHAPE_TYPES` 三种形状类型；`formatObject`：字面量 → `text@lang`/`text`（datatype 不附加），空白节点且 `rdfListItems` 可读 → `( items.join(' ') )`，否则原文本（空白 `_:label`）；`rdf:type` 不入 params；params 与值按码元序排序去重；`node = explicitNode || (!explicitProperty && !hasPath)`，`kind = node && property ? 'both' : node ? 'node' : 'property'`；shapes 按首条语句 span 升序。
4. **词汇探测（`src/ingestion/rdf/vocabulary.ts`）**：`maskedTurtleText(text, maskIris)` 把 `#` 注释、`"…"`/`'…'`/`"""…"""`/`'''…'''` 字符串（含反斜杠转义）替换为空格（保留换行），`<…>` IRI 在 `maskIris=true` 时抹空内容；未闭合结构吞到末尾。`mentionsVocabularyTerm(text, ns, terms)` 先对可见文本查全 IRI，再取绑定到该命名空间的全部前缀（`@prefix` 与 `PREFIX`，含空前缀 `:`），最后在 IRI 掩码文本中按 `(?:^|[^A-Za-z0-9_:-])prefix:term(?![A-Za-z0-9_-])` 匹配（词边界 + 注释/字面量/IRI 不误命中）；`outsideTurtleProjection(text)` 在 tokenize 抛错或出现 `{` 时返回 true。`vocabularyPrefixes` 为模块私有（只被 `mentionsVocabularyTerm` 调用并由测试经公开探测间接覆盖）。
5. **两个适配器（`adapters/structured/skos.ts` / `shacl.ts`）**：`skosAdapter` 能力 `['span-addressable', 'streaming']`，扩展 `.skos.ttl`/`.skos`，检测器 `skos-detector` hint 0.97、内容 0.96；chunk `scheme-N`（`block`：`skosElement`/`schemeIri`/`title`/`description`/`topConcept`/`conceptCount`）、`collection-N`（`symbol`：`skosElement`/`collectionIri`/`prefLabel`/`member`/`ordered`）、`concept-N`（`symbol`：`conceptIri` + 6 个字面量键 `prefLabel/altLabel/hiddenLabel/definition/scopeNote/notation` 以 `, ` 连接 `text@lang`、11 个关系键 `broader/narrower/related/exactMatch/closeMatch/broadMatch/narrowMatch/relatedMatch/inScheme/topConceptOf/memberOf`、可选 `deprecated:'true'`），全部按 `start` 排序且 `text === sliceCodePoints`。`shaclAdapter` 能力 `['span-addressable', 'streaming']`，扩展 `.shacl.ttl`/`.shacl`，检测器 `shacl-detector` hint 0.97、内容 0.96；chunk `shape-N`（`symbol`：`shaclElement`/`shapeId`/`shapeKind` + 各参数本地名 → `values.join(', ')`）。两者空源/无三元组报 `empty '… source has no content'`/`… no triples`，无单位报 `… declares no concepts…`/`… declares no shapes`，语法失败逐条 `decode-failed` 并带 `skos: `/`shacl: ` 前缀。
6. **注册与导出（`registry/builtin.ts` / `ingestion/index.ts` / `spi/contracts.ts` / `package.json`）**：`shaclAdapter` 与 `skosAdapter` 注册在 `agentTraceAdapter` 之后（第 30、31 位），从 `ingestion/index.ts` 导出；`FormatId` 注释加入 `shacl`、`skos`；包描述改为 thirty-one。
7. **夹具与验收套件（`tools/fixtures/skos/`、`tools/fixtures/shacl-core/`、`tools/fixtures/shacl12-core/`、`tools/skos-shacl-suite.py`）**：SKOS 用 NatLibFi/Skosmos 的 8 个测试词汇表（commit `10e7cc492df23133c941444e422e5ea63f83b5c9`，MIT）与 manifest；SHACL 用 W3C `data-shapes` 的 core（121 ttl）与 1.2 core（197 ttl）及其 manifest statements。套件经 `dist` 的注册表解码，校验 chunk 契约并用 `rdflib`（`NORMALIZE_LITERALS=False`）做独立对照：**SKOS** 8/8 检测为 `skos`（0.96 胜 `turtle` 0.95）、336 concepts / 10 schemes / 5 collections / 351 chunks / 0 refusals / 0 违例 / 语句全匹配（`yso.ttl` 355,567 B，sha256 `a248095a…b146aa2`，14,087 条全匹配）、read-back True；**SHACL** core 121/121 解析（99 有形状、22 空、355 chunks、0 refusals、0 违例、0 missed、0 empty-after-detection，rdflib 176/176 形状、328 值、0 mismatch）；core12 187/197 解析（10 个 RDF 1.2 triple-term 文件 unparsed、164 有形状、23 空、524 chunks、0 refusals、0 违例、0 missed、0 empty-after-detection，rdflib 301/301 形状、553 值、0 mismatch）；`verdict: pass`，证据写入 `cortex-docs/evidence/skos-shacl.json`。
8. **测试**：新增 3 个测试文件 35 用例——`skos.test.ts` 16（探测竞争、注释/字面量/IRI 掩码、空前缀与 PREFIX、后缀/词边界、解码 labels 与拒绝明细、相对/绝对 base、capabilities、entailments 全映射、SKOS-XL、`memberList` 各断链、空集合、`deprecated`、`span`、注册表与 `ingest` 端到端）、`shacl.test.ts` 14（形状/参数/祖先排除、空白节点列表与 `rdf:type` 排除、Node/Property/Untyped/Both、报告与 `sh:shape` 排除、拒绝明细、编码顺序、`languageIn`/`in`/`and` 列表与环、span、注册竞争）、`vocabulary.test.ts` 5（前缀绑定、词边界、全 IRI、掩码、未闭合、TriG 守卫）；`tools/__tests__/test_skos_shacl_suite.py` 15 tests 锁定 helper 与现场读数；6 个新生产文件逐文件 100×4；`cortex-io` 829 测试 / 64 文件（ingestion 722 / export 107），包均值 99.92/99.71/100.00/99.93。
9. **过程缺陷**：套件字面量去重只按 `str(obj)` 致同词不同语言冲突 → 对象文本带 `@lang`/`^^datatype`；`sh:shape` 数据标注被当形状 → `NON_SHAPE_PREDICATES` 增 `shape`；`validation-reports/shared.ttl` 注释里的 `sh:path` 误命中导致空检测 → `vocabulary.ts` 重写加注释/字面量/IRI 掩码；rdflib 跳过空白节点对象 → SHACL 值对照放宽为期望集合 ⊆ 实际集合；`skos.ts`/`shacl.ts` 初版多处 `??`/比较分支不可达 → `compareText` 用 `Number(a>b)-Number(a<b)`、`spanOf` 用 ±Infinity、关系表改 `Map`、下标改 `as string`；相对 URI 夹具缺 base 时整条语句拒绝 → 断言改为 `decode-failed /relative IRI/`；shacl/skos 平手夹具缺 `@prefix ex:` 且用了 `sh:prefLabel` 致 skos 解码 unknown prefix → 改 `sh:name`；Bash 条件键名 `emptyAfterDetFiles` 与返回键不一致 → 统一 `emptyDetectionFiles`；导出普查报 8 个新孤儿（token 类型、`TurtleRead`、`ShaclKind`/`ShaclParam`/`SkosVocabulary`、`vocabularyPrefixes`）→ 7 个去 `export`，`vocabularyPrefixes` 改内部调用并经公开探测测试，0 新孤儿；`entry-guard` 预算按 1.08 规则重定 976/847 KiB（实测 925,965 / 804,034 B）。
10. **门户（应提供 vs 已提供）**：应提供——格式能力表、无脚本工作室、上传/转换自动反映新增格式；已提供——`GET /api/formats` 31 行（`shacl`、`skos` 均 `span-addressable`/`streaming`，有检测器无连接器/绑定）、`GET /studio` 无脚本清单含 `<li>shacl</li>`、`<li>skos</li>`、`/api/upload` 与 `/api/convert` 经注册表可读可转（SKOS 概念/集合/方案、SHACL 形状均为 `symbol` 可转表或图）；未提供——SKOS 概念树/多语言标签对比与本体层次浏览器、SHACL 形状可视化编辑器与校验结果面板、服务端鉴权/多租户。
11. **门禁**：`cortex-io` 829 测试 / 64 文件、6 个新文件 100×4、包均值 99.92/99.71/100.00/99.93；`cortex-playground` 248 测试 / 21 文件；全仓 7 包 11,745 测试 / 624 文件；`coverage:gate` 442 文件 × 4 维（29 exempt、0 ratcheted）；导出普查 3,269 导出 / 1,908 有调用方 / 1,361 孤儿 / 34 组（0 新）；`entry-guard` 预算 976/847 KiB（实测 925,965 / 804,034 B）；`install-smoke` 7 包 1,434 文件 5,883 KiB（`cortex-io` 288 文件 679 KiB）；`manual:check` 11 页 / 110 例 / 3 表（93/93）；`docs:crosscheck` 82/83（1 skipped、411 文档）；`test:tools` 4,773 passed / 50 skipped / 331 subtests；`guard:shacl` core/core12 记录读数保持；`pnpm check` exit 0。
12. **竞品与自研（第 11 条）**：输入 **31** 格式（通用 13 + 图/本体/派生 14：turtle/ntriples/nquads/trig/rdfxml/jsonld/rdfa/obo/owl-functional/owl-xml/codegraph/agent-trace/shacl/skos + SPARQL 结果 4），输出 21 格式。SKOS 对比 Skosmos（Java 发布/浏览平台）、qSKOS（质量检查）、Skosify（转换与校验）、ROBOT（OWL/OBO 工具链）、SKOS Play!、VocBench；SHACL 对比 pySHACL、ERA-SHACL、SHACL Playground、Jena SHACL、TopBraid EDG——均无源位置码点 span、无 `text === span` 不变式、无闭词表具名拒绝、无逐文件覆盖率门；本仓自研两种读取器，`rdflib` 仅作开发期 oracle，运行时依赖仍仅 `@agentix-e/cortex-core`。模板 24 项输入已实现 **14 项**、仍缺 **10 项**（OBO Graphs JSON/YAML、RIF/SWRL、R2RML、Common Logic/KIF、XTM、RuleML、BioPAX、OKF、DSN、Wiki）；下一轮建议 OBO Graphs JSON/YAML（与现有 OBO 导出对称）或 RIF/SWRL 输入，门户侧补 SKOS 概念树与 SHACL 形状可视化。

## 54. 第 194 轮计划（并行两条线：OBO Graphs 输入 + 门户 SKOS/SHACL 结构视图）

**研究结论（本轮动手前核验）**：以 geneontology/obographs 的官方 schema（`schema/subschemas/obographs-graph-schema.json`：`edges.items.properties` 为 `sub`/`pred`/`obj`/`meta`）、全部官方示例（`examples/{basic,abox,equivNodeSetTest,logicalDefinitionTest,nucleus,obsoletion_example,ro,hp}.json` 的边键均为 `sub`）与 44 MB 真品 `examples/hp.json` 为准，OBO Graphs 边的主题字段是 `sub`；本仓 `obo-graphs-json`/`obo-graphs-yaml` 导出器却写 `subj`（`export/formats/obo.ts`），真实 obographs 消费方会丢掉每条边的主题——本轮先修正导出器（互操作缺陷），再落地对偶的输入解码器。

1. **cortex-io：OBO Graphs 输入（第 32 个内置格式 `obo-graphs`）**——同一格式模型接受 JSON 与 YAML 两种序列化：新增位置化 YAML 块子集读取器 `ingestion/text/yaml.ts`（产出与 `parseJsonDocument` 同构的 `JsonNode`：`---` 文档头、块映射/块序列、双引号（含 `\` 换行延续与 `\ ` 转义）、单引号、普通标量、`[]`/`{}`、注释；制表符缩进/块标量/锚点别名/非空流式集合按名拒绝），共享读取器 `ingestion/derived/obographs.ts`（`graphs[].nodes[]`/`edges[]`、`meta` 的 definition/synonyms/xrefs/comments/subsets/basicPropertyValues/version/deprecated；`sub` 缺失即单元拒绝；节点/边/图对象带 UTF-16 位置），适配器 `ingestion/adapters/structured/obo-graphs.ts`（`graph-N` `block` + `node-N`/`edge-N` `symbol`，span 覆盖各自对象，`text === sliceCodePoints`）。
2. **导出器修正**：`obo-graphs-json` 与 `obo-graphs-yaml` 的边主题键 `subj` → `sub`（与官方 schema 与官方示例一致），同步 `documents.test.ts` 与 `tools/__tests__/test_export_interop.py`。
3. **夹具与验收**：官方 obographs 示例（JSON 与 YAML 成对）与 OBO PURL 真实发布文件；套件 `tools/obographs-suite.py` 用 PyYAML/json 独立投影比对每个图的节点数、边数、节点与边标签、图标签，并校验 chunk 契约与检测；证据写入 `cortex-docs/evidence/obographs.json`。
4. **cortex-playground：SKOS 词汇浏览 + SHACL 形状检视**（产品侧并行）——新增 `src/vocabulary.ts`（从 `ingest` 的 `skos` chunk 标签重建概念层次：属性 `broader`/`narrower` 的 IRI 以 `, ` 连接且 IRI 无空格故可安全切分；多语言标签原样展示）与 `src/shapes.ts`（从 `shacl` chunk 标签重建形状卡：kind 与参数字面量），各自带闭合组件视图、`render*Page` 门户页、`/vocabulary` 与 `/shapes` 无脚本表单路由及 `/api/vocabulary`、`/api/shapes` JSON 路由；studio 页新增两张表单入口。
5. **文档同步**：cortex（README、DESIGN-CORTEX-IO、DESIGN-INGESTION-AND-PLAYGROUND、DESIGN-EXPORT、cortex-io/cortex-playground README）与 cortex-docs（本文件 §54 结果、执行报告 §236.394、竞品附录 AD、SOTA §91、验证矩阵 §52）。

**第 194 轮结果**

1. **YAML 块子集读取器（`src/ingestion/text/yaml.ts`，346 行）**：`parseYamlBlock(text)` 产出与 `parseJsonDocument` 同构的 `JsonNode`（UTF-16 区间），语法错误抛 `YamlSyntaxError`（消息 `… at line N`）。接受范围恰为 Jackson YAML 对 OBO Graphs 的产出：可选 `---`、定列块映射、块序列（`- item`、单独 `-`、`- key: value` 且后续键与项同列）、单行标量（双引号含 YAML 1.2 转义表与 `\ ` 转义空格、转义换行延续；单引号 `''` 转义与折叠；普通标量；数字按 `^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$`）、空流集合 `[]`/`{}`、独立行或空白后的 `#` 注释。其余构造按名拒绝并带行号：制表缩进、锚点/别名（`&`/`*`）、块标量（`|`/`>`）、非空流集合、引号键、未知转义、未闭合引号、闭合引号后的文本、意外缩进——不猜测任何构造。
2. **OBO Graphs 读取器（`src/ingestion/derived/obographs.ts`，350 行）**：`readOboGraphs(tree) → { graphs, refusals }`；文档 `{ graphs: [ { id?, lbl?, meta?, nodes[], edges[], … } ] }`；节点 `id` + 可选 `lbl`/`type`（`CLASS`/`INDIVIDUAL`/`PROPERTY`）/`propertyType`（`ANNOTATION`/`OBJECT`/`DATA`）/`meta`；边 `sub`/`pred`/`obj` + 可选 `meta`；`meta` 投影 `version`、`deprecated`、`definition`、`synonyms`、`xrefs`、`comments`、`subsets`、`basicPropertyValues`；高级公理段（`logicalDefinitionAxioms`/`domainRangeAxioms`/`propertyChainAxioms`/`equivalentNodesSets`）留在锚定文本中不解释。边主题只认官方字段 `sub`，缺非空 `sub` 为具名单元拒绝、绝不回退读 `subj`；文档级缺陷抛 `DerivedInputError`（`obo-graphs:` 前缀），单元缺陷成 `decode-failed` 拒绝并带位置（`graph 1 node 3: …`），其余单元继续读；位置为 UTF-16 偏移，与 JSON/YAML 树同单位。
3. **适配器与注册（`src/ingestion/adapters/structured/obo-graphs.ts`，211 行）**：`oboGraphsAdapter`，`FORMAT_ID 'obo-graphs'`，能力 `['span-addressable', 'streaming']`，注册于 `oboAdapter` 之后（第 32 个内置格式）并自 `ingestion/index.ts` 导出。检测：扩展 `.obo.json`/`.obo.yaml`/`.obo.yml`/`.graphs.json`/`.graphs.yaml`/`.graphs.yml` hint 0.96；内容 0.94（JSON 对象同时含 `"graphs":` 与 `"nodes":`；或 YAML 顶层 `graphs:` 且序列项形如 `- id|nodes|edges:`）。每图一个 `graph-N` `block`（`oboGraphsElement=graph`、`nodeCount`、`edgeCount`、可选 `graphId`/`lbl` 与 meta 标签），每节点/边一个 `symbol`（`nodeId`/`lbl`/`nodeType`/`propertyType`；`sub`/`pred`/`obj`）；meta 标签：`version`、`deprecated:'true'`、`definition`、`synonyms` 以 ` ; `、`xrefs` 以 `, `、`comment` 以 ` ; `、`subset` 以 `, `、`basicPropertyValues` 以 `pred=val` 再 ` ; `；span 覆盖各自源对象，`text === sliceCodePoints`。
4. **导出器 `sub` 修复（`src/export/formats/obo.ts`）**：`obo-graphs-json` 与 `obo-graphs-yaml` 的边主题键由 `subj` 改为官方 `sub`（与 geneontology/obographs schema 及全部官方示例一致，真实 obographs 消费方不再丢每条边的主题），`documents.test.ts` 与 `tools/__tests__/test_export_interop.py` 同步断言。
5. **夹具与验收套件（`tools/fixtures/obographs/`、`tools/obographs-suite.py` → `evidence/obographs.json`）**：官方 geneontology/obographs 示例 commit `4cbeffa235f850a1f6df3bbe5c37ee631dea93b4`（BSD-3-Clause）的 7 对 JSON/YAML 共 14 文件、1,320,231 B（`hp.json`/`hp.yaml` 44 MB 线下验证不入库），`manifest.json` 记 sha256。套件经构建产物注册表解码全部夹具，校验 chunk 契约，以独立 Python（json/PyYAML）投影对照 labels 并做结构同构读回：**14 夹具 / 7 对全部 `pairsEqual` / 3,076 chunks / 0 refusals / 0 span 契约违例 / 14 同构 / 14 检测为 `obo-graphs`（JSON 0.94 胜 `trig` 0.90，YAML 无 runner-up）/ 14 sha256 匹配 / 1,538 个锚定 JSON 对象解析回源对象**；各对 chunks：`basic` 15、`abox` 47、`equivNodeSetTest` 25、`logicalDefinitionTest` 15、`nucleus` 64、`obsoletion_example` 11、`ro` 1,361；导出器检查：3 节点 2 边、`edgesUseSubKey=true`、`edgesHaveNoSubjKey=true`、`yamlMatchesJson=true`、round trip 6 chunks / 0 refusals / 标签一致、`roundtripUnitsMatchExpected=true`；`tools/__tests__/test_obographs_suite.py` 11 tests 锁定 helper 与读数（含 `subj` 遗留改动、`json.chunks` 漂移等变异矩阵）。
6. **门户：SKOS 词汇与 SHACL 形状检视（`cortex-playground`）**：
   - `src/structured.ts`：`readStructured(operation, fileName, bytes, workspace)` 经 `ingest`（tenant `portal`）解码，返回 `{ ok: true, formatId, chunks, refusals }` 或 `{ ok: false, refusals }`；参数错误 `${operation} needs a non-blank file name` / `${operation} needs the file bytes as a Uint8Array`。
   - `src/vocabulary.ts`：`vocabularyOf(chunks)` → `{ schemes, collections, concepts, otherChunks }`（按 IRI 码点序），`readVocabulary(fileName, bytes)` 走同名读取路径；拒绝消息统一 `vocabularyOf needs/received …`（缺 `skosElement` 计入 `otherChunks`；`conceptCount` 必须为非负整数；重复 IRI 与未知元素均具名拒绝）。
   - `src/shapes.ts`：`shapesOf(chunks)` → `{ shapes, otherChunks }`；`shapeId` 非空且唯一、`kind` 限 `node`/`property`/`both`、参数名取 labels 中除 `shaclElement`/`shapeId`/`shapeKind` 外所有键、值按 `', '` 切（空串为 `[]`），按 id 排序；`readShapes(fileName, bytes)` 同路径。
   - `src/vocabulary-view.ts` / `src/shapes-view.ts`：闭合组件树与徽章（format/schemes/collections/concepts/other chunks；format/shapes/node shapes/property shapes/deactivated/parameters/other chunks；`N deprecated concept(s)` / `no deprecated concepts`、`refused` / `refused: <reason>` / `no refusals`）。
   - `src/portal.ts`：`renderVocabularyPage` / `renderShapesPage`（先 `renderComponent`，失败抛 `portal refused the vocabulary/shapes view: …`）；词汇页 `pg-scheme`/`pg-collection`/`pg-concept` 列表、概念 6 个字面量字段 + 11 个关系键 + `pg-warning: deprecated`，形状页 `pg-shape` + `pg-kind` + `pg-param`；拒绝详情 `<ul class="pg-refusals">`；空态 `No SKOS scheme, collection or concept was found.` / `No SHACL shape was found.`；解码失败 `The file did not decode.`。
   - `src/studio.ts` / `src/node/server.ts`：工作室导航新增 `/vocabulary`、`/shapes`；`GET/POST /vocabulary` 与 `GET/POST /shapes` 无脚本 multipart 表单；`POST /api/vocabulary?name=` → `{ vocabulary }`、`POST /api/shapes?name=` → `{ shapes }`，name 缺失或空白 400（`vocabulary needs a non-blank name query parameter` / `shapes needs a non-blank name query parameter`）。
7. **测试与门禁**：`cortex-io` **864 测试 / 66 文件**（ingestion 757 / export 107），新增 `yaml.test.ts` 15、`obographs.test.ts` 20；3 个新生产文件逐文件 100×4，包均值 **99.93/99.73/100.00/99.94**（94 文件）；`cortex-playground` **286 测试 / 25 文件**（新增 `vocabulary` 8、`shapes` 7、`vocabulary-view` 8、`shapes-view` 7，`studio` +2、`studio-server` +6，共 +38；26 文件 100×4）；全仓 7 包 **11,818 测试 / 630 文件**；`test:tools` **4,785 passed / 50 skipped / 331 subtests**；`coverage:gate` **450 文件 × 4 维（29 exempt、0 ratcheted）**；导出普查 **3,303 导出 / 1,933 有调用方 / 1,370 孤儿 / 34 组**（基线重建；`JsonMember`、`UploadRefusal` 因新调用方退役，11 个新孤儿记录理由）；`entry-guard` 预算按 1.08 规则重定 **1,011 KiB（`src/index.ts`，实测 98 文件 959,808 B）/ 883 KiB（`src/ingestion/index.ts`，实测 77 文件 837,879 B）**；`install-smoke` 7 包 **1,458 文件 / 5,926 KiB**（`cortex-io` 297 文件 702 KiB、`cortex-playground` 87 文件 174 KiB）；`guard:bundle` PASS（cortex-core 浏览器 +155 gzip，62,788→62,943）；`guard:assemble` 44 fields / 38 forwarded / 6 explained；`guard:shacl` core/core12 读数保持；`manual:check` 11 页 / 111 例 / 3 表（93/93）；`docs:crosscheck` 82/83（1 skipped、411 文档）；`pnpm check` 整条复核结果见 §236.394 第七节。
8. **过程缺陷（详见 §236.394 第八节）**：导出器 `subj` 互操作缺陷；套件对 `ro.json` 中缺 `val` 注释项的投影校正；YAML 双引号行尾延续/空白行处理修正；测试 helper 类型（`chunk.labels` 可能为 undefined → `?.`/`??`）；视图测试联合类型展开改为 `Extract<…, { ok: true }>`，参数计数期望 4→5；`shapes-view.ts` deactivated 判定简化为 `values.includes('true')`；`vocabulary.ts` 拒绝 `Record` 泛型断言改写为显式字面量；`portal.ts` `shapeItem` 改为显式类型导入；11 个新孤儿与两个入口预算重定。

## 55. 第 195 轮计划（并行两条线：OKF v0.3 输入 + 门户 OKF 概念卡）

**研究结论（本轮动手前核验）**：

- **权威规格**：Open Knowledge Format v0.3（`open-knowledge-format/open-knowledge-format` 仓库 `SPEC.md`，commit `dfef2d1572aba0f9a1b7d305f6cf02836b62cce1`，Apache-2.0）。§4 概念文档：UTF-8 Markdown，首行恰好 `---`、下一个恰好 `---` 结束 frontmatter（YAML 1.2 core mapping），`type` 是唯一必填键，扩展键不得拒绝；§4.2 正文为 CommonMark（GFM 表格与 `[^label]` 脚注），约定标题 `# Schema`/`# Examples`/`# Computation`，逐条声明归因用脚注标签等于 `sources[].id`；§5 provenance/trust/lifecycle：`sources[]`（`resource` 必填、`id`/`title`/`author`/`usage_count`/`last_modified` 可选）、`usage_window{from,to}`、`generated{by,at}`、`verified`（可为单映射或列表，忽略缺 `by`/`at` 的事件）、信任层级按 §5.3 只用 current 事件计算（`unverified`/`machine-confirmed`/`human-reviewed`，`human:` 是唯一 human 方案）、`status`（缺省 `stable`，`draft`/`stable`/`deprecated`）、`superseded_by`、`stale_after`（缺/空/不可解析不得当 fresh）；§6 链接与路径字段（去掉 `#fragment` 后解析；`[[wikilinks]]` 不是链接）；§10 Attested Computation（`runtime`/`parameters`/`computation`/`executor{resource,receipt}`/`attester{resource}`；无 `runtime` 或 `attester` 不得声称 attested）；§11.2 consumer 规则（null/空串/空列表等同缺失；`tags`/`sources`/`verified`/`parameters` 单项标量视为单元素；`tags` 标量不得按逗号切；未知键、未知 `type`、缺失可选族不得拒绝）。
- **官方语料**：同一仓库 4 个官方示例 bundle（`acme_retail`、`crypto_bitcoin`、`ga4`、`stackoverflow`）共 **53 个概念文档** + 官方站点 `openknowledgeformat.com/downloads/okf-v0-3-reference-bundle.zip` 参考包（6 概念 + `index.md` + `log.md`，8 文件 4,471 B），合计 **59 个概念**；语料使用 flow 序列/映射（`tags: [a, b]`、`generated: { by: …, at: … }`、`usage_window: { from, to }`、`- { name, type, required }`、`receipt: [job_id, executed_sql, result]`）、跨行 plain 标量折叠（`description` 续行）、UTF-8 BOM、bare-mapping `verified`；无块标量/锚点/引号键。
- **参考实现**：Google 参考 agent（同仓库 `src/reference_agent/bundle/document.py` 257 行、`index.py`、`paths.py`，Apache-2.0）：`OKFDocument.parse`（BOM、`---` 分隔、YAML 1.2 时间戳保持字符串）、`normalize_verified`、`trust_tier`、`parse_timestamp`（RFC 3339 日期或带偏移日期时间，无偏移即非法）、`is_stale`。本仓以其 §5.3/§5.5 语义为基准，并在 Python 套件里独立重算作 oracle。
- **竞品**：GoogleCloudPlatform/knowledge-compiler（1,070★，agent memory/知识编译）、okf-memory/okf-agent-memory（912★）、okf-memory/registry（bundle 注册表）、gray-matter（npm frontmatter 解析）、python-frontmatter、okf.site/OKF validator（结构/覆盖/连接性评分）——均为 Markdown+frontmatter 读取或整包工具，**无码点 span、无 `text === span` 不变式、无闭词表具名拒绝、无逐文件覆盖率门、无把信任层级计算写进 chunk 标签的契约**。→ **自研**（扩展既有 `text/yaml.ts` 复用；运行时依赖仍仅 `@agentix-e/cortex-core`；PyYAML 仅开发期 oracle）。

**计划**（并行两条线）：

1. **YAML 读取器扩展（`cortex-io` `text/yaml.ts`）**：`parseInlineValue` 支持**单行**非空 flow 序列 `[…]` 与 flow 映射 `{k: v, …}`（可嵌套；plain 标量内 `:` 后非空白视为字符，如 `human:jsmith@acme`、时间戳；项内引号标量遵循双/单引号规则；尾随内容仅允许空白/注释）；块映射的 plain 标量支持**连续更深缩进续行**（按 YAML folding 以单空格连接；空行截断续行）。未闭合 flow、尾随文本、空条目均带行号具名拒绝。OBO Graphs 夹具语义不变。
2. **OKF 读取器（`text/okf.ts`）**：`readOkf(text)` 定位 frontmatter（首行 `trim()==='---'`、闭合行 `trim()==='---'`；BOM 由 `utf8Text` 的 UTF-8 解码去除）、`parseYamlBlock`、UTF-16→码点（`codePointIndex`）；拒绝具名：缺 frontmatter、未闭合、YAML 语法错误、根非 mapping、顶层重复键、缺/空 `type`（其余可选族/未知键/未知 type 一律不拒）。按 §11.2 投影 `type`/`title`/`description`/`resource`/`tags`（标量即单标签、不切逗号；列表按序以 `, ` 连接）/`status`/`supersededBy`/`staleAfter`/`generatedBy`/`generatedAt`/`verifiedBy`/`verifiedAt`/`trustTier`（§5.3 纯函数）/`runtime`/`parameters`（各条 `name`）/`computation`/`executorResource`/`executorReceipt`/`attesterResource`/`usageFrom`/`usageTo`；`sources` 逐项投影为符号块（缺非空 `resource` 的条目为逐项拒绝 `okf: source N needs a non-blank resource`）；正文按 heading 切节（与 `markdown` 适配器同规则），节内 `links` 为行内 `[text](target)` 去掉 `#fragment` 后的去重排序目标（排除 `![alt](src)` 图片；空目标不计）。
3. **OKF 适配器（`adapters/text/okf.ts`，第 33 个内置格式 `okf`）**：能力 `['span-addressable','streaming']`；扩展 `.okf.md`/`.okf` hint 0.98；内容检测（frontmatter 可解析为 mapping 且含非空字符串 `type`）0.97，胜过 `markdown` 对 `.md` 的 hint 0.95；`index.md`/`log.md`（无 `type`）与无 frontmatter 的 Markdown 不被声称。chunk：`concept`（`block`，frontmatter 块 span，`okfElement:'concept'` + 字段标签）、`source-N`（`symbol`，该条 YAML 节点 span，`okfElement:'source'` + `sourceIndex`/`sourceId`/`sourceResource`/`sourceTitle`/`sourceAuthor`/`sourceUsageCount`/`sourceLastModified`/`sourceUsageFrom`/`sourceUsageTo`）、`section-N`/`preamble`（`block`，`heading`/`level` 或 `region:'preamble'` + `links`）。注册于 `skosAdapter` 之后（第 33 位），`FormatId` 注释、`ingestion/index.ts` 导出、包描述三十三。
4. **夹具与套件**：`tools/fixtures/okf/`（官方 4 bundle 的 53 概念 + 参考包 6 概念 + `manifest.json`：仓库、commit、许可证、每文件 sha256）；`tools/okf-suite.py`：Python 以 `yaml.BaseLoader` + 参考实现语义独立投影概念/来源/章节/链接/信任层级，与 `dist` 解码结果逐标签比对，校验 chunk 契约（唯一 id、span 界内、`text === 码点切片`）、检测矩阵（内容 0.97 胜 `markdown`、`index.md`/`log.md` 非称、普通 md 非称）、导出→输入 round-trip（`exportKnowledge(…, 'okf')` 产出的每个概念文件经 `ingest` 回读，字段与标签相等）；读数写 `cortex-docs/evidence/okf.json`；`tools/__tests__/test_okf_suite.py` 钉住证据与变异矩阵。
5. **门户 OKF 概念卡（`cortex-playground`）**：`src/okf.ts`（`okfOf(chunks)` → `{ concept, sources, sections, otherChunks }`，`readOkf(fileName, bytes)`；拒绝消息 `okfOf needs …`/`okfOf received …`）；`src/okf-view.ts`（闭合组件树：format/type/trust tier/sources/sections/links/other chunks + 拒绝徽章）；`portal.ts` `renderOkfPage`（概念卡：type/title/description/tags/status/trustTier/generated/verified/staleAfter/supersededBy/resource；来源列表；章节与链接；拒绝列表；空态 `No OKF concept was decoded.`）；`studio.ts` `renderOkfFormPage` 与导航；`server.ts` `GET/POST /okf`、`POST /api/okf?name=`（400 `okf needs a non-blank name query parameter`）；`index.ts` 导出；测试 `okf.test.ts`、`okf-view.test.ts` + studio/studio-server/server 更新（33 行、检测 `okf`）。
6. **文档与门禁**：cortex（README、DESIGN-CORTEX-IO、DESIGN-INGESTION-AND-PLAYGROUND、cortex-io/cortex-playground README）与 cortex-docs（本节结果、执行报告 §236.395、竞品附录 AE、SOTA §92、验证矩阵 §53）；全套门禁与 CI。

**第 195 轮结果**

1. **YAML 读取器扩展（`src/ingestion/text/yaml.ts`，20,279 B）**：`parseFlow` 支持单行嵌套 flow 序列 `[…]` 与 flow 映射 `{…}`（引号项、尾逗号、空集合）；按名拒绝 `unterminated flow collection`、`expected "," or "]"`、`expected "," or "}"`、`quoted keys are not supported`、`expected "key: value"`、`missing mapping key`、`unexpected text after flow collection`。`foldPlain` 将连续更深缩进的 plain 标量以单空格折叠（空行跳过）；`parseSequenceItem` 对首字符 `[ { " '` 先走 `parseInlineValue`。`yaml.test.ts` 20 tests（新增 5）。
2. **OKF 读取器（`src/ingestion/text/okf.ts`，549 行，100×4）**：`readOkf(text) → OkfOutcome`——`readOkfBytes`、`hasOkfConceptHead`、`trustTierOf`（`unverified`/`machine-confirmed`/`human-reviewed`）、`linkTargetsOf`；frontmatter 首行 `---`、下一 `---` 闭合、`parseYamlBlock`、UTF-16→码点；文档级拒绝具名（无 frontmatter、未闭合、YAML 语法错、非 mapping、缺/空 `type`）；§11.2 标量视作单元素列表（`tags` 不按逗号切）、时间戳仅接受 RFC 3339 日期或带偏移日期时间（校验日期合法性与偏移 ≤23:59）、`sources[]` 逐项校验 `resource` 非空（缺则保留 ordinal 的单元拒绝）；正文按 `# … ######` 切分 `preamble`/`section-M` 并收集行内链接目标（去 `#fragment`、排除图片与引用式）。
3. **OKF 适配器与注册（`src/ingestion/adapters/text/okf.ts`，163 行，100×4）**：`okfAdapter`，`FORMAT_ID 'okf'`，扩展 `.okf.md`/`.okf`，注册在 `skosAdapter` 之后（第 33 个内置格式）；检测器 `.okf.md` hint 0.98、OKF 概念头 0.97（胜过 `markdown` 0.95）；chunk：`concept`（`block`，frontmatter span，标签 `okfElement`/`okfType`/`trustTier` + 可选字段）、`source-N`（`symbol`）、`preamble`/`section-M`（`block`）。`spi/contracts.ts` FormatId、`ingestion/index.ts` 导出、`package.json` 描述（thirty-three）、`registry/builtin.ts`、根 README 格式表同步。
4. **夹具与套件（`tools/fixtures/okf/`、`tools/okf-suite.py` → `cortex-docs/evidence/okf.json`）**：官方 4 bundle（`acme_retail`/`crypto_bitcoin`/`ga4`/`stackoverflow`）+ `okf-v0-3-reference` 共 **86 个 .md（59 概念 + 27 index/log）**，`manifest.json` 记 sha256（86/86 匹配）。套件：**316 chunks（59 concept / 68 source / 189 section）、0 concept refusals、0 span 契约违例、59/59 同构（独立 PyYAML 投影，仅 null resolver 以保证标量恒为字符串）、59/59 检测为 `okf`（内容 0.97 59、`.okf.md` 0.98 59）、27/27 非概念文件仍由 `markdown` 声称、0 条 okf 声称落在非概念/合成文本**；导出器 `exportKnowledge(...,'okf')` 4 文件（2 概念文档 + index + log）往返标签相等、0 拒绝、index 含 `okfVersion` 无 `type`、log 无 frontmatter、两者仍被 `markdown` 读取；`test_okf_suite.py` 15 tests 锁定全部 helper、25 个读数变异与提交证据一致性。
5. **门户 OKF 概念卡（`cortex-playground`）**：`src/okf.ts`（`okfOf`/`readOkf`，100×4）、`src/okf-view.ts`（`okfComponent`，100×4）、`portal.ts` `renderOkfPage`（概念卡全字段 + 来源列表 + 章节列表 + 拒绝列表 + 空态 `No OKF concept was decoded.`）、`studio.ts` `renderOkfFormPage` 与导航、`server.ts` `GET/POST /okf` 与 `POST /api/okf?name=`（400 `okf needs a non-blank name query parameter`）；`index.ts` 导出；`okf.test.ts` 10、`okf-view.test.ts` 8，`studio.test.ts` 9、`studio-server.test.ts` 17、`server.test.ts` 33 行与 `['shacl','skos','obo-graphs','okf']` 断言更新；`cortex-playground` **308 tests / 27 files，全包 100/100/100/100**。
6. **测试、门禁与文档**：`cortex-io` **892 tests / 67 files（785 ingestion / 107 export）**，包均值 99.93/99.74/100.00/99.94；`cortex-playground` 308 tests / 27 files；`coverage:gate` **454 文件 × 4 维（29 exempt、0 ratcheted）**；导出普查 **3,327 导出 / 1,949 有调用方 / 1,378 孤儿 / 34 组**（基线重建，新增孤儿记录理由，`YamlSyntaxError` 退役）；`entry-guard` 预算重定 **1,049 KiB / 921 KiB**（实测 996,519 B / 100 文件、874,590 B / 79 文件）；`install-smoke` 7 包 **1,470 文件 / 5,969 KiB**（cortex-io 303 文件 729 KiB、cortex-playground 93 文件 191 KiB）；文档同步 cortex（README、DESIGN-CORTEX-IO、DESIGN-INGESTION-AND-PLAYGROUND、两包 README）与 cortex-docs（本文件、执行报告 §236.395、竞品附录 AE、SOTA §92、验证矩阵 §53）。
7. **过程缺陷（详见 §236.395 第八节）**：套件初稿占位死代码、`sources_projection` 嵌套返回、`passed()` 漏检 index/log 检测器（已补）；测试失败路径的多处 KeyError 与合成探测断言（改为无 okf 命中 + `markdown-detector` 值）；`renderOkfPage` 对含 `<>` 的 type 触发组件目录 `UNSAFE_TEXT` 拒绝 → 视图树显示 `unprintable type`、卡片仍转义打印；CSS 类名断言被内联样式命中；`portal.ts` 分支覆盖 97.97 → 补 open 端 usage window、空链接 heading 与 preamble；`entry-guard` 匹配锚点失败；`rebuild-export-census-baseline.py` rationale 前缀冲突（改为把账本完整 rationale 写回脚本再重建）。

## 56. 第 196 轮计划（并行两条线：R2RML 输入（第 34 个内置格式）+ 门户 R2RML 映射检视与表→图提升）

**研究结论（动手前核验）**：

- **权威规格**：W3C *R2RML: RDB to RDF Mapping Language*（Recommendation 2012-09-27，`http://www.w3.org/ns/r2rml#`）。映射文档本身是一张 RDF 图（Turtle 语法）；`rr:TriplesMap` 由恰好一个 `rr:logicalTable`（`rr:tableName` 或 `rr:sqlQuery` + 可选 `rr:sqlVersion`）、一个 `rr:subjectMap`（TermMap，可带 `rr:class`）与零至多个 `rr:predicateObjectMap`（`rr:predicate`/`rr:predicateMap` × `rr:object`/`rr:objectMap`，可带 `rr:graph`/`rr:graphMap`）构成；TermMap 三选一 `rr:constant`/`rr:column`/`rr:template`，可带 `rr:termType`（`rr:IRI`/`rr:BlankNode`/`rr:Literal`）、`rr:language`、`rr:datatype`、`rr:inverseExpression`；对像可为 ReferencingObjectMap（`rr:parentTriplesMap` + `rr:joinCondition` 的 `rr:child`/`rr:parent`）。语义规则：TermMap 默认 termType（主语/谓词/图 IRI，宾语 column/template 为 Literal、常量为自身类型）；模板 `{列}` 在 IRI 位置按 RFC 3986 percent-encode 保留 unreserved；`rr:language` 与 `rr:datatype` 互斥；NULL 列使该行该规则不产出；主语无值则整行不产出。
- **官方语料（业界权威测试集）**：W3C RDB2RDF Working Group 的 R2RML and Direct Mapping Test Cases（`https://dvcs.w3.org/hg/rdb2rdf-tests/`，raw-file 可直取；文档 `https://www.w3.org/TR/rdb2rdf-test-cases/`）：26 个数据库目录 `D000`–`D025`，共 **189 个文件**：63 个 `r2rml*.ttl` 映射文档、26 个 `create.sql`、26 个 `manifest.ttl`、24 个 `directGraph.ttl`、50 个 `mapped*.nq`。63 个映射文档覆盖 `TriplesMap`/`logicalTable`/`subjectMap`/`predicateObjectMap`（各 76/148 次）、`template` 76、`column` 120、`tableName` 55、`sqlQuery` 21、`termType` 25（IRI/BlankNode/Literal）、`object` 20、`class` 13、`graph`/`graphMap` 11、`RefObjectMap` 5（含 joinCondition）、`language` 4、`inverseExpression` 3、`sqlVersion` 2、`predicateMap` 1、`datatype` 1。
- **竞品**：物化引擎 **Morph-KGC**（UPM，Semantic Web 2024，R2RML/RML/RML-FNML，Python，映射分区与自连接消除）、**RMLMapper**（Java）、**CARML**（Java）、**SDM-RDFizer**（Python）、**D2RQ**（Java，老牌）；虚拟查询 **Ontop**、Stardog、TopBraid。npm 无成熟 R2RML 引擎（`n3`/`rdf-ext` 只做 RDF 解析）；共同差距与本轮对齐点：我们复用自研 positioned Turtle 读取器（码点 span、`text === span` 不变式、闭词表具名拒绝），在 `cortex-io` 公开映射投影为 chunk，并在门户提供无脚本映射检视 + CSV 表→图提升（纯 TS、零新增运行时依赖）；`rdflib` 仅开发期 oracle。

**计划**（并行两条线）：

1. **R2RML 映射读取器（`cortex-io` `src/ingestion/rdf/r2rml.ts`）**：`readR2rml(triples)` 枚举 TriplesMap（有 `rr:logicalTable` 的主语，按 span 起始排序）；解析 LogicalTable（`tableName`/`sqlQuery`/`sqlVersion`）、SubjectMap（TermMap + `class` + graph maps）、PredicateObjectMap（predicates/objects/graphs，TermMap 或 RefObjectMap 及其 joins）、TermMap（`constant-iri`/`constant-literal`/`column`/`template` + 可选 `termType`/`language`/`datatype`/`inverseExpression`）。每个 TriplesMap 输出一个 `R2rmlTriplesMap`（id、表/查询、subject、classes、graphs、POMs、span）；嵌套结构以**固定键序的紧凑 JSON** 放入 chunk 标签（`logicalTable`/`subject`/`subjectGraphs`/`predicateObjectMaps`），scalar 标签保持纯文本；对缺失 logicalTable/subjectMap、无值 TermMap、未知 termType、未知常量等给出具名拒绝。
2. **R2RML 适配器（`adapters/structured/r2rml.ts`，第 34 个内置格式 `r2rml`）**：能力 `['span-addressable','streaming']`；扩展 `.r2rml.ttl`/`.r2rml` hint 0.97；内容检测（绑定 `http://www.w3.org/ns/r2rml#` 且在注释/字面量之外以语法写出 `TriplesMap`/`logicalTable`/`subjectMap`/`predicateObjectMap` 等词项，且不是 TriG 图块）0.96；每个 TriplesMap 一个 `symbol` chunk（`r2rmlElement=triplesMap`、`triplesMapId`、`logicalTable`、`subject`、`subjectClass`、`subjectGraphs`、`predicateObjectMaps`）；注册于 `shaclAdapter` 之后；`FormatId`、`ingestion/index.ts`、`package.json` 描述（thirty-four）、根 README 同步。
3. **夹具与套件**：`tools/fixtures/r2rml/`（整包 189 文件 + `manifest.json`：来源 `dvcs.w3.org/hg/rdb2rdf-tests/raw-file/default/`、抓取日期、每文件 bytes/sha256）；`tools/r2rml-suite.py`：PEP8 独立 Python 投影（`rdflib` 解析 Turtle，对 63 个映射文档逐 TriplesMap 生成同样的标签 JSON），经 node driver 调用构建后的 `r2rml` 解码器读回，逐 chunk 比对（id/kind/span 合法性/`text === span`/标签相等）；检测矩阵（63 映射文档内容 0.96 / `.r2rml.ttl` hint 0.97 / 保持 `turtle` 为 runner-up）；26 个 `manifest.ttl`、24 个 `directGraph.ttl` 不得被 `r2rml` 声称；合成探针（无 rr 词的 Turtle、仅注释提及 rr: 的文件）；sha256 186/186 或 189/189；**表→图提升读回**：对官方向量中“纯字符列 + `rr:tableName` + 无 `sqlQuery`/`termType:<BlankNode>`/graph/datatype”的用例（`D000`、`D001a`、`D004a` 三个），用 Python `sqlite3` 执行 `create.sql` 导出 CSV 表，调用 playground `r2rmlOf`+`materializeR2rml` 与官方 `mapped*.nq` 做集合比对；其余用例记录跳过原因分类（`sqlQuery`、`termType:BlankNode`、`graph`、`datatype`、非字符列）；读数写入 `cortex-docs/evidence/r2rml.json`；`tools/__tests__/test_r2rml_suite.py` 钉住 helper、读数变异与提交证据。
4. **门户 R2RML 映射检视与表→图提升（`cortex-playground`）**：`src/r2rml.ts`：`r2rmlOf(chunks)`（读 TriplesMap chunk 标签并 JSON.parse 为类型化视图，命名拒绝 `r2rmlOf needs/received …`）、`readR2rml(fileName, bytes)`（`readStructured(...,'r2rml')`）、`materializeR2rml(reading, tables)`（CSV 表列表 → 三元组：tableName 归一化去 SQL 双引号、`{列}` 模板展开并按 IRI 位置 percent-encode、column/constant/template、默认与显式 termType、`rr:class`、`rr:language`/`rr:datatype`、多 POM；`sqlQuery`、RefObjectMap、BlankNode termType 记录为 `skipped` 理由；graph 不入图，注明）；`src/r2rml-view.ts`：`r2rmlComponent(reading, lift?)` 闭合组件树（format/triples maps/POMs/ref objects/graphs/other chunks/triples/skipped 指标 + `refused`/`no refusals`/`no triples map`/`sql query`/`no tables` 徽章）；`portal.ts` `renderR2rmlPage`（每 map 卡片：id、logical table、subject、class、POM 谓词→宾语列表、join；提升区：三元组与跳过理由；拒绝列表；空态 `No R2RML triple map was decoded.`）、`renderR2rmlFormPage`（mapping `file` 必填 + `tables` 多 CSV 可选）；`studio.ts` 导航；`server.ts` `GET/POST /r2rml`、`POST /api/r2rml?name=`（返回 `{ r2rml, lifted? }`；name 空白 400 `r2rml needs a non-blank name query parameter`）；`readStudioForm` 支持 `tables` 多文件部件；`index.ts` 导出；测试 `r2rml.test.ts`、`r2rml-view.test.ts` 与 studio/studio-server/server 更新（34 格式、`r2rml` 检测）。
5. **文档与门禁**：cortex（README、DESIGN-CORTEX-IO、DESIGN-INGESTION-AND-PLAYGROUND、两包 README）与 cortex-docs（本节结果、执行报告 §236.396、竞品附录 AF、SOTA §93、验证矩阵 §54、`evidence/r2rml.json`）；`entry-guard` 预算、`export-census` 基线（新增孤儿按组记理由）、`install-smoke`、`coverage:gate`、`manual:check`、`docs:crosscheck` 与整条 `pnpm check`。


**结果（第 196 轮完成）**：

- **规格校正**：动手前抓取 W3C R2RML Recommendation 原文核对 §11.2 与 §4——column 值在 IRI 位置若已是合法绝对 IRI 原样返回（不 percent-encode），否则按**字符串拼接** `base + value`（§4 明确不使用 RFC 3986 §5.2 解析，以免丢失原值可重建性）；只有 template 在 IRI 位置对每个 `{列}` 做 RFC 3987 iunreserved 保留的 percent-encode。初版实现错误地对 column 值做 percent-encode 并用 RFC 3986 解析，按规范原文改正；无 base 的相对 IRI term map 不再错拼成无 scheme 的 `<…>`，而是以 `a relative IRI term map needs a base IRI` 跳过。
- **`cortex-io`（第 34 个内置格式 `r2rml`）**：`src/ingestion/rdf/turtle.ts` 的 `readTurtle` 结果新增 `base`（生效的 `@base`/`BASE` IRI，三处返回一致）；新增 `src/ingestion/rdf/r2rml.ts`（367 行：`readR2rml(triples, base?)` 枚举 TriplesMap，解析 logicalTable/subjectMap/POM/TermMap/ReferencingObjectMap/join，结构化拒绝约 20 类具名消息，保留同文件内的有效 map）与 `src/ingestion/adapters/structured/r2rml.ts`（100×4：detector `.r2rml.ttl`/`.r2rml` 0.97、内容 0.96；decoder 每 map 一个 `symbol` chunk，`r2rmlBase` 仅在 base 存在时写入）；注册于 `skosAdapter` 之后（第 34 个），`ingestion/index.ts` 导出 `isAbsoluteIri`/`resolveIriReference`。`cortex-io` 102 源文件 / 902 tests / 68 文件（新增 `r2rml.test.ts` 10 tests），包均值 99.93/99.71/100.00/99.94；`rdf/r2rml.ts` 99.4/97.43/100/100（3 处防御分支在拒绝前置后不可达）。
- **权威套件（`tools/fixtures/r2rml/` 189 文件 + `tools/r2rml-suite.py` → `cortex-docs/evidence/r2rml.json`，119,838 B）**：63 个映射文档中 57 个解码成功（69 triple maps / 139 predicate-object maps / 69 chunks / 0 span 契约违例）、6 个结构非法负向按名拒绝（refusals 7）、7 个文档级负向按文档解码；`rdflib` 独立投影 57/57 标签相等（`oracle_labels` 修复了 `graph.subjects(RDF_TYPE, …)` 需 `URIRef(RDF_TYPE)` 的隐藏 bug，使仅以 `a rr:TriplesMap` 声明且无 logicalTable 的 map 也能被枚举）；63/63 内容检测 0.96、`.r2rml.ttl` hint 0.97，runner-up 为 `turtle`；50 个非映射文件与 5 个合成探针 0 误称；189/189 sha256 匹配。**表→图提升读回**：50 个官方用例中 4 个（`D000`、`D001a`、`D004a`、`D020a`）与官方 `mapped*.nq` 逐三元组相等，46 个跳过（43 个非字符列数据库；3 个用例的 4 个 map 分别因 2 个 `sqlQuery`、1 个 graph map、1 个 blank-node 跳过）；`test_r2rml_suite.py` 13 tests 锁定 helper、`passed()` 变异、渲染、live 读数与提交证据。
- **`cortex-playground`**：`src/r2rml.ts`（`r2rmlOf`/`readR2rml`/`readR2rmlTables`/`materializeR2rml`，`r2rml-view.ts` 的 `r2rmlComponent`、`portal.ts` 的 `renderR2rmlPage`、`studio.ts` 的 `renderR2rmlFormPage` 与导航、`server.ts` 的 `GET/POST /r2rml`（多 `tables` CSV 上传 + 表→图提升）与 `POST /api/r2rml?name=`（仅回 `{ r2rml }`；表提升只走 multipart `POST /r2rml`，因原始字节 API 无表输入）），`index.ts` 导出；332 tests / 29 文件（新增 `r2rml.test.ts` 12、`r2rml-view.test.ts` 8，扩展 studio/studio-server/server），`r2rml-view.ts` 及其余文件 100×4，`r2rml.ts` 99.14/97.22/100/100（`graph maps`/`reference`/`base === undefined` 防御分支在前置阻断后不可达）。
- **门禁与读数**：全仓 11,902 tests / 636 文件；`coverage:gate` 458 文件 × 4 维（29 exempt、0 ratcheted）；导出普查 3,360 导出 / 1,972 有调用方 / 1,388 孤儿 / 34 组（新增 10 个孤儿按组记理由：`R2rmlMapping` + 门户 9 个）；`entry-guard` 预算 1,074/946 KiB（实测 1,018,980 B / 102 文件、897,051 B / 81 文件）；`install-smoke` 7 包 1,482 文件 / 6,007 KiB（io 309/744、playground 99/214）；`manual:check` 11 页 / 111 例；`docs:crosscheck` 82/83；`test:tools` 4,815 passed / 50 skipped / 331 subtests；整条 `pnpm check` exit 0。成本本轮 **¥0**（无 LLM 调用），累计 **¥1090.109243**。

## 57. 第 197 轮计划（并行两条线：RIF 规则输入（第 35 个内置格式，W3C RIF Core 测试库）+ 门户 RIF 规则检视页）

**研究结论（动手前核验）**：

- **权威规格**：W3C *RIF Core Dialect*（Recommendation 2013-02-05）与 *RIF-BLD* 的 Presentation Syntax（`Document( Prefix(...)* Group( sentence* ) )`、`Forall ?v* ( ... )`、`Exists ?v* ( ... )`、`head :- body`、`And(...)`/`Or(...)`、`External(...)`、原子 `op(args)`、框架 `t[k -> v ...]`、`=`、`Member` `t # s`、`List(...)`、常量（IRI、prefixed name、`_local`、带 `^^datatype`/`@lang` 的字面量、数字）与注释 `(* ... *)`）与 RIF/XML 序列化（同一抽象语法的 `<Document><payload><Group><sentence>…`，常量写成 `<Const type="&rif;iri|&xs;integer|…">`，`&rif;`/`&xs;`/`&rdf;` 由内部 DTD 实体声明）。PS 与 XML 的语义同一：XML 用完整 IRI，PS 用 `Prefix` 缩写并含 `Import(<location> [<profile>])` 指令。
- **安全性与有界性（§Safeness / Boundedness）**：内置函数/谓词的有效绑定模式为全 `b`，例外 `pred:iri-string` 为 `(b,u)`/`(u,b)`、`pred:list-contains` 为 `(b,u)`；`And` 内变量经正原子/框架、与已知项相等的等式、绑定模式的外部谓词成为 bound（最小不动点）；`Or` 内变量当且仅当在每个出现的析取支都 bound；`Exists` 沿内层；规则 `h :- b` 安全当且仅当 h 的所有变量在 b 中安全且 b 的所有变量在 b 中 bound；未量化的变量是自由变量（语法非法）。
- **官方语料（业界权威测试集）**：W3C RIF Working Group *RIF Test Case Repository*（`https://www.w3.org/2005/rules/test/repository/zips/Core_v1.22.zip`，103 KiB zip、解包 **245 文件**：46 个用例目录 = 3 PositiveSyntax + 3 NegativeSyntax + 29 PositiveEntailment + 5 NegativeEntailment + 6 ImportRejection，**80 个 `.rifps`**（Presentation Syntax）+ **80 个 `.rif`**（RIF/XML，其中 47 个 Document 根、33 个裸公式根：Atom/Frame/Equal/Exists/Member/And）+ 46 个用例元数据 `.xml`（含 purpose/description 与 CDATA PS）+ 19 `.rdf` + 18 `.ttl` + 1 `.owl` + VERSION.txt）。3 个负向语法用例：`Core_NonSafeness`、`Core_NonSafeness_2`、`No_free_variables`（须按名拒绝）；导入型用例的 `.rif`/`.rifps` 含 20 条 `Import(...)`；28 个 PS 文件是只带裸公式的结论/前提片段，使用未在本文档声明的 `ex:`/`xs:`/`rif:`/`rdf:`/`foaf:`/`ba:` 前缀（W3C harness 在前提的作用域内求值它们）。
- **竞品**：RIF 解析/推理实现 **RIF-RL / RIFCore 工具链**、**jRIF**、**RIFLem**、**Pychinko**、**Flora-2**、**XSB**、**Ontop/Stardog 的 R2RML/RML 规则**、**RuleML/Rule Responder**（与 RIF 互译）；**SWRL**（OWL 上的规则，Protégé 插件）。共同缺口：无面向知识提取的「句子级码点 span chunk」投影、无 `text === span` 不变式、无闭词表具名拒绝与逐文件覆盖率门；npm 无 RIF 解析器（`n3` 只做 RDF）。自研结论：PS 用手写 positioned 词法/语法分析器（复用码点工具），XML 复用既有 positioned XML 读取器并补内部 DTD 实体支持，PS 与 XML 共享同一规范 JSON 公式 AST（前缀解析后二者可逐句相等），零新增运行时依赖。
- **设计要点**：规范 JSON 公式 AST（term：`v`/`c`/`l`/`call`；formula：`atom`/`frame`/`eq`/`ext`/`and`/`or`/`implies`/`forall`/`exists`/`member`/`subclass`），PS `"x"@en` ↔ XML `type=&rdf;PlainLiteral` 文本 `x@en`、PS 数字 ↔ `xs:integer|decimal|double`、PS `_p` ↔ `type=&rif;local` 文本 `p`、PS `ex:p` ↔ `type=&rif;iri` 文本为解析后完整 IRI；每句一个 `symbol` chunk（`rifElement`/`rifIndex`/`rifQuantifier`/`rifVariables`/`rifHead`/`rifBody`/`rifFormula`），指令块一个 `symbol` chunk（`rifElement=directives`、`rifPrefixes`/`rifBase`/`rifImports`）；PS 未声明前缀按名拒绝，safeness/自由变量按名拒绝且保留其余句子。

**计划**（并行两条线）：

1. **RIF 读取器（`cortex-io` `src/ingestion/rules/rif.ts`）**：PS 词法器（码点偏移、注释、IRI `<...>`、prefixed name、`_local`、`?var`、字符串（`@lang`/`^^`）、数字、`(`/`)`/`[`/`]`/`->`/`:-`/`=`/`#` 与关键字）与递归下降语法（`Document`/`Prefix`/`Base`/`Import`/`Group`、`Forall`/`Exists`、蕴含、`And`/`Or`/`External`、原子、框架、`List`、`Member`），前缀解析（未声明 → 具名失败，`Base` 用既有 `resolveIriReference`）；XML 前端（复用 `parseXml`，新增可选 `entities` 参数支持内部 DTD 实体声明）；共享规范 JSON AST、自由变量检查、边界（bound）不动点与 safeness 检查（绑定模式表），返回 `RifRead`（syntax/prefixes/base/imports/sentences/failures/directiveSpan/failure/empty）。
2. **RIF 适配器（`adapters/text/rif.ts`，第 35 个内置格式 `rif`）**：能力 `['span-addressable','streaming']`；hint `.rifps`/`.rifxml`/`.rif` 0.97；内容检测 PS `Document(` 0.96、XML RIF 命名空间 + RIF 元素标签 0.96；每句一个 `symbol` chunk + 指令块；句子失败 `rif: …` 具名拒绝，语法失败 `decode-failed`；注册于 `okfAdapter` 之后（第 35 个），`ingestion/index.ts` 导出 `rifAdapter`，`package.json`/README/根 README 同步。
3. **夹具与套件（`tools/fixtures/rif/`、`tools/rif-suite.py` → `cortex-docs/evidence/rif.json`、`tools/__tests__/test_rif_suite.py`）**：整包 W3C Core_v1.22 解包（245 文件 + `manifest.json` 含 zip sha256/文件 sha256）；Python 用 `xml.etree.ElementTree` 独立实现 RIF/XML → 规范句子 JSON 投影作 oracle，经 node driver 调 `rif` 解码器读回比对；PS 与 XML 逐句对照（含 premise 作用域包裹的片段处理）；3 个负向语法用例按名拒绝的断言；检测矩阵（PS/XML 内容与 hint 置信度、非 RIF 文件不误称：`.rdf`/`.ttl`）；span 契约（`text === slice`）与 chunk/标签校验；读数写 `evidence/rif.json`。
4. **门户 RIF 规则检视（`cortex-playground`）**：`src/rif.ts`（`rifOf(chunks)` 严格校验并 JSON.parse 公式标签、`readRif(fileName, bytes)`）、`src/rif-view.ts`（`rifComponent` 闭合摘要与徽章）、`portal.ts`（`renderRifPage`：前缀表、导入列表、规则卡（量词/变量/头/体公式美化打印）、事实列表、拒绝列表、空态）、`studio.ts`（导航 + `renderRifFormPage`）、`server.ts`（`GET/POST /rif`、`POST /api/rif?name=`，空白名 400）、`index.ts` 导出；测试 `rif.test.ts`、`rif-view.test.ts` 与 studio/studio-server/server 更新（35 格式）。
5. **文档与门禁**：cortex（README、DESIGN-CORTEX-IO、DESIGN-INGESTION-AND-PLAYGROUND、两包 README）与 cortex-docs（本节结果、执行报告 §236.397、竞品附录 AG、SOTA §94、验证矩阵 §55、`evidence/rif.json`）；`entry-guard` 预算、`export-census` 基线、`install-smoke`、`coverage:gate`、`manual:check`、`docs:crosscheck` 与整条 `pnpm check`。


**结果（第 197 轮完成）**：

- **规格校正**：核验 W3C RIF Core Dialect（Recommendation 2013-02-05）与 RIF-BLD Presentation Syntax / RIF-DTB §2.2.2：隐式前缀 `xs`/`rdf`/`rif`/`func`/`pred` 在每份文档中恒可用，`Prefix` 可重复声明不冲突；Presentation Syntax 的词法与语法（`Document`/`Prefix`/`Base`/`Import`/`Group`、`Forall`/`Exists`、`:-`、`And`/`Or`/`External`、原子、框架 `t[k -> v]`、`=`、`#`、`List(...)`、`_local`、带 `@lang`/`^^dt` 的字面量、`(* ... *)` 注释）不能用通用解析器读取，按位置手写递归下降；RIF/XML 常量以 `<Const type="&rif;iri|&xs;integer|&rdf;PlainLiteral|…">` 表示，`&rif;`/`&xs;`/`&rdf;` 声明在文档内部 DTD（须让既有 `parseXml` 支持内部实体声明）；同一句的 PS 与 XML 投影共享规范 JSON AST（term `v/c/l/call`，formula `atom/ext/frame/eq/member/and/or/implies/forall/exists`）后必须逐句相等；safeness 与 boundedness 按 RIF-Core 绑定模式表（`pred:iri-string` `(b,u)/(u,b)`、`pred:list-contains` `(b,u)`，其余内置全 `b`；`And` 最小不动点、`Or` 全支 bound、`Exists` 向内层；规则头变量须在体中 bound，未量化变量是自由变量即语法非法）。
- **`cortex-io`（第 35 个内置格式 `rif`）**：新增 `src/ingestion/rules/rif.ts`（PS 码点词法器与递归下降 parser、`Base` 解析复用 `resolveIriReference`、XML 前端复用 `parseXml` 并支持内部 DTD 实体、共享公式 AST、自由变量与 safeness 检查、`RifRead` 返回 syntax/prefixes/base/imports/sentences/failures；`XSD_NS`/`RDF_NS` 保持模块私有，`RIF_NS` 导出给适配器）与 `src/ingestion/adapters/text/rif.ts`（`FORMAT_ID 'rif'`、`EXTENSIONS ['.rifps','.rifxml','.rif']` hint 0.97、内容检测 PS `Document(` / XML RIF 命名空间与元素 0.96；每句一个 `symbol` chunk + 一个指令块；标签 `rifElement`/`rifIndex`/`rifQuantifier`/`rifVariables`/`rifHead`/`rifBody`/`rifFormula`/`rifSyntax`/`rifPrefixes`/`rifBase`/`rifImports`；`rif: ` 具名拒绝，失败按句保留其余句子）。`cortex-io` 104 源文件 / 937 tests / 69 文件（新增 `rif.test.ts` 33 tests，`xml.test.ts` 追加内部 DTD 实体用例，`okf.test.ts` 格式计数 34→35），`rules/rif.ts` 与 `adapters/text/rif.ts` 100/100/100/100，包均值 99.93/99.72/100.00/99.94。
- **权威套件（`tools/fixtures/rif/` 245 文件 + `tools/rif-suite.py` → `cortex-docs/evidence/rif.json`，186,294 B）**：W3C RIF WG *RIF Test Case Repository* `Core_v1.22.zip`（46 用例目录；245 文件 sha256 245/245 匹配；80 `.rifps` / 80 `.rif` / 46 用例元数据 / 19 `.rdf` / 18 `.ttl` / 1 `.owl` / VERSION）。**RIF/XML**：77 文档解码（11 仅 Import、33 裸公式根），77/77 句子集与独立 Python `ElementTree` oracle 相等，3 个负向语法用例按名拒绝；**Presentation Syntax**：47 文档 + 33 裸片段中 54 文件直接解码，21 个裸片段按 W3C harness 语义嵌入同目录 premise 指令作用域（`Document(Group(...))`）后补全并与 oracle 全等，2 个无同级声明前缀的片段按 `undeclared prefix` 具名拒绝，3 个负向与 XML 同拒；2 个上游 XML 笔误文件（`Builtins_Time` 的十进制写成 `xs:integer`、`Builtins_String` 的双重转义）按名记录，其它错配 0；span 契约 0 违例，指令 65 项核对 0 错配；语料含 30 rules / 48 facts / 20 量化句（共 1,044 常量、81 变量、37 列表、132 调用、66 原子、167 外部公式、33 框架、97 等式、2 `#`、18 `And`）。检测矩阵：内容 127（124 文档 + 3 片段）、name hint 160/160、`.rifxml` 160/160、format hint 160/160、非 RIF 文件 85 个 0 误称、合成探针 0 误称；新增 2 个正向探针（带注释的 PS、裸 XML 公式根）2/2 以 0.96 命中、误配 0；拒绝总数 29。`test_rif_suite.py` 17 tests 锁定 helper、oracle、`passed()` 全键变异、渲染、live 读数与提交证据。
- **`cortex-playground`**：`src/rif.ts`（`rifOf` 严格校验指令块与句子标签并解析 JSON 公式树、`readRif` 经 `readStructured(...,'rif')`，命名拒绝全套；未知 `rifElement`/`rifSyntax`、混合 syntax、重复指令、非法 `rifIndex`、未知/畸形量词与变量、rule 带 `rifFormula` 或 fact 带 `rifHead`/`rifBody`、重复句索引、畸形 term/formula 树）、`src/rif-view.ts`（`rifComponent` 闭合摘要与徽章）、`portal.ts`（`renderRifPage` 前缀表、base、imports、Rules 卡片与 Facts 卡片（公式以可移植 RIF 文本打印：`<iri>`、`_local`、`List(...)`、`op(args)`、`External(...)`、框架 `o[k -> v]`、`= `、`#`、`And`/`Or`、`(h :- b)`、`Forall ?v (…)`/`Exists ?v (…)`）、拒绝列表、空态 `No RIF sentence was decoded.`）、`studio.ts`（导航 `/rif` 与 `renderRifFormPage`）、`server.ts`（`GET/POST /rif`、`POST /api/rif?name=`，空白名 400 `rif needs a non-blank name query parameter`）、`index.ts` 导出；354 tests / 31 文件（新增 `rif.test.ts` 10、`rif-view.test.ts` 8，扩展 `studio.test.ts`/`studio-server.test.ts`/`server.test.ts`），`rif.ts` 与 `rif-view.ts` 100×4，包均值 99.92/99.79/100.00/100.00。
- **门禁与读数**：全仓 7 包 11,959 tests / 639 文件（+57 tests、+3 files）；`coverage:gate` 462 文件 × 4 维（29 exempt、0 ratcheted）；导出普查 3,389 导出 / 1,989 有调用方 / 1,400 孤儿 / 34 组（基线重建；io 5 个 `RifTerm`/`RifFormula`/`RifPair`/`RifPrefix`/`RifImport` 与 playground 7 个 `RifQuantifier`/`RifSyntax`/`RifPairView`/`RifRuleView`/`RifFactView`/`RifProjection`/`rifOf` 按组记理由；`XSD_NS`/`RDF_NS` 改为模块私有不留孤儿）；`entry-guard` 预算 1,129 / 1,001 KiB（实测 1,071,688 B / 104 文件、949,759 B / 83 文件）；`install-smoke` 7 包 1,494 文件 / 6,063 KiB（io 315/781、playground 105/232）；`manual:check` 11 页 / 111 例 / 3 表（93/93）；`docs:crosscheck` 82/83（1 skipped，411 文档）；`test:tools` 4,833 passed / 50 skipped / 331 subtests；整条 `pnpm check` exit 0。成本本轮 **¥0**（无 LLM 调用），累计 **¥1090.109243**。

## 58. 第 198 轮计划（并行两条线：SWRL 规则输入（第 36 个内置格式，W3C SWRL 提交的三语法）+ 门户 SWRL 规则检视页）

**研究结论（动手前核验）**：

- **权威规格**：W3C Member Submission *SWRL: A Semantic Web Rule Language Combining OWL and RuleML*（2004-05-21，Horrocks / Patel-Schneider / Boley / Tabet / Grosof / Dean）。SWRL 是 OWL DL/Lite 与 RuleML Unary/Binary Datalog 的合体：规则 `antecedent ⇒ consequent`，两者是原子的合取；原子六类——`C(x)`（类描述）、`D(z)`（数据范围）、`P(x,y)`（对象属性）、`Q(x,z)`（数据属性）、`sameAs(x,y)` / `differentFrom(x,y)`、`builtIn(r,z1..zn)`；项为变量（`?x`）、个体 IRI 或数据字面量。变量全称量化于单条规则内；**安全条件**：只有前件中出现的变量才可出现在后件（safety；等价存在量词可由 OWL `someValuesFrom` 表达）。内建关系在 `swrlb:`（`http://www.w3.org/2003/11/swrlb#`）下，8.1–8.7 涵盖比较、数学、布尔、字符串、日期时间、URI、列表（`swrlb:add`、`swrlb:lessThan`、`swrlb:stringConcat`、`swrlb:listConcat` 等）。
- **三具体语法**：(1) *XML Concrete Syntax*（§5）——根 `swrlx:Ontology`（命名空间 `http://www.w3.org/2003/11/swrlx`），`ruleml:imp` 含 `ruleml:_rlab`（`ruleml:href` 规则名）、`owlx:Annotation`、`ruleml:_body`、`ruleml:_head`；体/头是原子元素 `swrlx:classAtom`（`owlx:Class owlx:name=` + `swrlx:iObject`）、`swrlx:datarangeAtom`（`owlx:Datatype owlx:name=` + `swrlx:dObject`）、`swrlx:individualPropertyAtom`（`swrlx:property` + 2 个 iObject）、`swrlx:datavaluedPropertyAtom`（`swrlx:property` + iObject + dObject）、`swrlx:sameIndividualAtom` / `swrlx:differentIndividualsAtom`（iObject*）、`swrlx:builtinAtom`（`swrlx:builtin` + dObject*）；iObject = `owlx:Individual owlx:name=` | `ruleml:var`，dObject = `owlx:DataValue`（`owlx:datatype`） | `ruleml:var`；文档级 `ruleml:var` 是变量声明。(2) *RDF Concrete Syntax*（§6，`http://www.w3.org/2003/11/swrl#` 下的 `swrl:Imp`、`swrl:body`/`swrl:head`（`swrl:AtomList` 即 RDF 列表，`rdf:first`/`rdf:rest`/`rdf:nil`，或 `rdf:parseType="Collection"`）、`swrl:ClassAtom`（`swrl:classPredicate`、`swrl:argument1`）、`swrl:IndividualPropertyAtom` / `swrl:DatavaluedPropertyAtom`（`swrl:propertyPredicate`、`swrl:argument1`/`argument2`）、`swrl:SameIndividualAtom` / `swrl:DifferentIndividualsAtom`（`swrl:argument1`/`argument2`）、`swrl:BuiltinAtom`（`swrl:builtin`、`swrl:arguments` 列表）、`swrl:Variable`）；官方三例的 DOCTYPE 把 `&ruleml;` 与 `&swrl;` 都指向 `http://www.w3.org/2003/11/swrl`，所以 `ruleml:Imp`、`ruleml:body`、`ruleml:head` 与 `swrl:` 同义，必须以命名空间 URI 而非前缀判定；变量以「对象节点 `rdf:type swrl:Variable`」识别。(3) *Human Readable Syntax*（§2.2）——`a1 ∧ … ⇒ c`（亦写 `->`/`→`），`?x` 变量，`sameAs`/`differentFrom`，内建 `swrlb:add(?z, ?x, 5)`；展示语法不区分对象/数据属性（Protégé 也不区分），本仓约定第二参数为字面量 ⇒ 数据属性、为变量或个体 ⇒ 对象属性（与 OWLAPI SWRLRenderer 一致），并在文档中声明这一限制；名称须写成 `<IRI>` 或 `swrlb:` 内建（裸名有歧义，按名拒绝）。
- **语义与实现注意**：规则 annotations 与规则 URI 无语义；空后件不合法（consequent 必须非空）；空前件规则仍合法（任何绑定满足前提）；类原子谓词可为 OWL 描述（`owl:Restriction`/`intersectionOf` 等），本仓 reader 接受命名类/命名 datatype，对描述表达式按名拒绝（`unsupported class description`），不静默改写；规则头里出现体中没有的变量即拒绝该规则（`unsafe variable ?x`），其余规则保留；RDF 中变量与个体同名 IRI 时以 `swrl:Variable` 声明为准；`swrl:sameAs`/不同者按规范为 n 元原子，读作 `args` 列表。
- **权威语料**：W3C SWRL 提交自带的 9 个官方文件（`https://www.w3.org/Submission/SWRL/example5.1-1..6.swrlx`、`example6.1-1..3.owl`，逐文件 sha256 登记）+ 规范 §4 的人类可读例（4.1-1..4）与本仓构造的三语法一致性语料（同一规则以 XML / RDF(Collection 与显式 `swrl:AtomList` 两种写法) / Turtle / 展示语法 表示、负向用例、不安全规则、受限描述）。SWRL 无 W3C 官方测试套件（Member Submission 级别，无 conformance 测试库）；如实记录这一点，并在 `evidence/swrl.json` 的 `knownLimits` 中列出。
- **竞品**：**Protégé SWRLTab / SWRLAPI**（Java，SWRL 展示语法解析 `SWRLRuleParser`、规则编辑与 Drools 推理）、**OWLAPI**（`SWRLRule`/`SWRLAtom` 抽象语法、`swrl.owl` RDF 序列化、`SWRLRenderer`）、**Pellet / HermiT**（DL-safe 规则推理，Motik–Sattler–Studer 2005）、**Stardog**（SWRL 规则，DL-safe 语义）、**SWRL-IQ**、**Jess**（SWRL→Jess 翻译，O'Connor）、**WebPIE / RDFox / VLog**（规则推理方向）。共性：围绕推理执行与编辑，整文档解析，不做句/规则级码点 span chunk、无 `text === span` 不变式、无逐规则具名拒绝与逐文件覆盖率门。npm 上无 SWRL 解析器（`n3`/`rdf-ext` 只做 RDF 图）；`rdfxml` 与 `turtle` 的三元组读取本仓已有，可复用图投影，零新增运行时依赖。
- **设计要点**：`rules/swrl.ts` 一个规范 AST（term：`v`/`i`/`d`；atom：`class`/`range`/`object`/`data`/`same`/`different`/`builtin`；rule：`head`/`body`/`name?`），三前端各建同一 AST；RDF 前端复用 `readRdfXmlTriples`（由 `rdfxml.ts` 的 `evaluate` 新导出）与 `readTurtle`、`rdfListItems`/`triplesBySubject`；XML 前端复用 `parseXml` 与 DTD 实体扫描（由 `rules/rif.ts` 抽出为 `text/xml.ts` 的 `dtdEntities`）；展示语法手写码点词法 + 递归下降（线性扫描，不用带回溯的正则）。适配器 `adapters/structured/swrl.ts`（第 36 个格式，hint `.swrl`/`.swrlx` 0.97；内容 0.96：SWRL XML 根、RDF/XML 或 Turtle 含 `swrl#Imp`、展示语法含 `⇒`/`->`/`→` 且含 `?` 变量）。

**计划**（并行两条线）：

1. **共享底座**：`rdfxml.ts` 导出 `readRdfXmlTriples(text, base?)`（返回与 Turtle 相同形状的三元组，位置字段保留）；`text/xml.ts` 新增导出 `dtdEntities(text)` 并从 `rules/rif.ts` 改为引入（行为不变）。
2. **SWRL 读取器（`cortex-io` `src/ingestion/rules/swrl.ts`）**：类型 `SwrlObject`/`SwrlPredicate`/`SwrlAtom`/`SwrlRule`/`SwrlRead`；`readSwrl(text, base?)` 自动判定语法并读回规则、变量、`name`、`failures`、`empty`、`span`；三前端（XML `swrlx:Ontology`；RDF 图（RDF/XML/Turtle）；展示语法）；自由变量/安全拒绝（`unsafe variable ?x`）、空后件拒绝、受限描述拒绝、畸形语法失败；按句保留其余规则。
3. **SWRL 适配器（`adapters/structured/swrl.ts`，第 36 个内置格式 `swrl`）**：`FORMAT_ID 'swrl'`、`EXTENSIONS ['.swrl','.swrlx']` hint 0.97、内容 0.96；每规则一个 `symbol` chunk（`id='rule-N'`，labels `swrlElement:'rule'`、`swrlIndex`、`swrlSyntax`、`swrlHead`/`swrlBody` JSON、`swrlName?`、`swrlVariables?` 命名列表）与一个文档块（`id='document'`，labels `swrlElement:'document'`、`swrlSyntax`、`swrlVariables` JSON、`swrlName?`）；`swrl: ` 具名拒绝且保留其余规则；注册于 `rifAdapter` 之后；`ingestion/index.ts` 导出 `swrlAdapter`/`readSwrl` 与类型。
4. **夹具与套件（`tools/fixtures/swrl/`、`tools/swrl-suite.py` → `cortex-docs/evidence/swrl.json`、`tools/__tests__/test_swrl_suite.py`）**：`w3c/` 9 官方文件 + `manifest.json`（逐文件 sha256/source）；`cases/` 三语法一致规则 6 条 + 负向/受限/不安全用例；suite 用独立 Python `ElementTree` oracle 对 XML 例与自建三语法例做句子集深比较，断言 RDF/XML 与 Turtle 同图、展示语法与 XML 一致、检测矩阵（`10/10` + 自建 `cases/` 全命中、非 SWRL 文件 0 误称）、`text === span` 与 span 升序；`test_swrl_suite.py` 固定 helper/oracle/`passed()` 全键变异/render。
5. **门户 SWRL 规则检视（`cortex-playground`）**：`src/swrl.ts`（`swrlOf(chunks)` 严格校验文档块与规则标签、`readSwrl`）、`src/swrl-view.ts`（`swrlComponent` 摘要面板）、`portal.ts`（`renderSwrlPage`：每规则卡显示 head/body 原子可移植文本，`same`/`different`/builtin 等）、`studio.ts`（导航 `/swrl` 与表单）、`server.ts`（`GET/POST /swrl`、`POST /api/swrl?name=` 空白名 400）、`index.ts` 导出与测试（`swrl.test.ts`/`swrl-view.test.ts` 及 studio/server 套件更新）。
6. **文档与门禁**：cortex（README、DESIGN-CORTEX-IO、DESIGN-INGESTION-AND-PLAYGROUND、两包 README）与 cortex-docs（本节结果、执行报告 §236.398、竞品附录 AH、SOTA §95、验证矩阵 §56、evidence）；导出普查基线、entry-guard 预算（1.08 规则）、`pnpm check` 全链、提交推送（Lambertyan）、Actions 轮询、issues/PR/security 复核、`release-signal`、最终中文汇报。

**结果（第 198 轮完成）**：

- **规格校正**：逐字核对 W3C Member Submission *SWRL: A Semantic Web Rule Language Combining OWL and RuleML*（2004-05-21）：三具体语法均为官方定义——XML 根 `swrlx:Ontology`（`http://www.w3.org/2003/11/swrlx`），`ruleml:imp` 含 `_rlab/@href`、`_body`、`_head`；RDF 用 `swrl:Imp`（`http://www.w3.org/2003/11/swrl#`）与 `swrl:body`/`swrl:head`（`rdf:parseType="Collection"` 或显式 `rdf:first`/`rdf:rest`/`rdf:nil`），六类原子与 `swrl:Variable`；官方 `example6.1-1..3.owl` 内部 DTD 把 `&ruleml;` 与 `&swrl;` 都指向无 `#` 的 `http://www.w3.org/2003/11/swrl`，必须以命名空间 URI 识别而非前缀；人类可读语法 `a1 ∧ … -> c`（`→`/`⇒`/`&`、`\uFEFF`、多规则连续），原子名只接受 `<IRI>` 或 `swrlb:` 内建（裸名按名拒绝），`sameAs`/`differentFrom` 必须带 `(`，不区分对象/数据属性（约定第二参数为字面量 ⇒ data 原子、否则 object 原子），变量须先在前件出现（`unsafe variable ?x`），空后件不合法（`unsafe rule: no head atom`）。**计划偏差**：计划中的文档级 `swrlElement:'document'` 块未落地——每文件只发射每条规则一个 chunk，读数的 `syntax` 从规则 chunk 的 `swrlSyntax` 推导；无规则文档（空白 → `empty` 拒绝、无法解析 → `decode-failed`、`Ontology` 无规则 → `empty` 拒绝）不再需要文档块。官方语料 9 文件（6 `.swrlx` + 3 `.owl`）中 3 个被具名拒绝并记入 `upstreamLimits`：`example5.1-4.swrlx` 的类描述是 `ObjectRestriction`、`example6.1-3.owl` 的 `swrl:ClassAtom` 带受限描述（均 `unsupported class description …`）、`example5.1-5.swrlx` 自身违反安全条件（`unsafe variable ?inches`）。SWRL 为 Member Submission 级别，**无 W3C 官方 conformance 测试套件**，如实记入 `knownLimits`。
- **`cortex-io`（第 36 个内置格式 `swrl`）**：共享底座——`src/ingestion/text/xml.ts` 导出 `dtdEntities(text)`（`rules/rif.ts` 改从该处引入），`src/ingestion/adapters/structured/rdfxml.ts` 导出 `readRdfXmlTriples(text, base?)` 并让 RDF/XML 解码器与 SWRL 读取器共用内部 DTD 实体扫描。新增 `src/ingestion/rules/swrl.ts`（~1040 行）：三前端（XML `swrlx:Ontology`；RDF 图经 `readRdfXmlTriples` 或 `readTurtle`；人类可读 positioned 词法 + 递归下降）产出同一规范原子树（term `v`/`i`/`d`；atom `class`/`range`/`object`/`data`/`same`/`different`/`builtin`；rule `ordinal`/`head`/`body`/`variables`/`name?`/`span`），逐规则校验 safeness 与空后件、拒绝受限类描述与非法项类型、按句保留其余规则，规则名（XML `_rlab/@href` 按 base 解析；RDF 非 blank `swrl:Imp` 节点 IRI）写入 `name`；错误消息均具名（`xml: …`/`rdf: …`/展示语法定位消息）；`readSwrl(text, base?)` 返回 `{ syntax, rules, failures, failure?, empty }`。新增 `src/ingestion/adapters/structured/swrl.ts`（`FORMAT_ID 'swrl'`、`EXTENSIONS ['.swrl','.swrlx']`、hint 0.97、内容 0.96；检测：XML 含 `swrlx` 命名空间与 `Ontology`、RDF 含 SWRL 命名空间与词边界 `Imp`、展示语法含箭头 `->`/`→`/`⇒` 且（`(?` 或 `swrlb:` 或 `<IRI>` 后（跳空白与 `->`）紧跟 `(`）并排除 `<?xml`/`<!DOCTYPE`/`<![CDATA[`/`xmlns`/`Document(`/`Prefix(`/`Forall ?`/`Exists ?`/`:-`）；每接受规则一个 `symbol` chunk（`id='rule-N'`，span 为规则源码点范围），标签 `swrlElement='rule'`、`swrlIndex`、`swrlSyntax`（`xml`/`rdf`/`presentation`）、`swrlHead`/`swrlBody`（规范原子数组的紧凑 JSON）、有变量时 `swrlVariables`（空格连接）、有规则名时 `swrlName`；`swrl: ` 具名拒绝且保留其余规则，文档失败 `decode-failed`，空白/无规则 `empty`。注册于 `rifAdapter` 之后（第 36 个，`registry/builtin.ts` 注释 thirty-six），`ingestion/index.ts` 导出 `swrlAdapter`/`readSwrl`/`startsSwrlXml`/`looksLikeSwrlRdf`/`startsSwrlPresentation` 与类型 `SwrlVar`/`SwrlInd`/`SwrlLit`/`SwrlObject`/`SwrlAtom`/`SwrlRule`/`SwrlRead`/`SwrlSyntax`（命名空间常量保持模块私有）。`cortex-io` 106 源文件 / **971 tests / 70 文件**（新增 `swrl.test.ts` 34 tests；`okf.test.ts` 与 `rif.test.ts` 格式计数 35→36），`rules/swrl.ts` 与 `adapters/structured/swrl.ts` **100/100/100/100**，包均值 **99.93/99.74/100.00/99.94**。
- **权威套件（`tools/fixtures/swrl/` 32 文件 + `tools/swrl-suite.py` → `cortex-docs/evidence/swrl.json`；`tools/__tests__/test_swrl_suite.py` 13 tests）**：`w3c/` 9 官方文件 + `cases/` 20 构造用例（三语法一致、RDF Collection 与显式 `AtomList` 两种写法、负向、受限描述、不安全规则）+ `probes/` 3 探针，manifest 逐文件 bytes/sha256（32/32 匹配）。读数：**21 文件解码 25 规则**（`refusals 12`、`document failures 2`），94 原子（class 23、range 1、object 45、data 15、same 3、different 3、builtin 4），151 变量、3 个体、10 字面量；`oracle equal 21/21`、`syntax groups 3/3`、`presentation expected 1/1`、`named rules 9/9`、`upstream limits 3`（0 mismatches）、`span/id/order/labels violations 全 0`；检测：`name hint 31`、`content 31`、`swrl wins 31`（0 mismatches）、`non-swrl claims 0 of 80`、`positive probes 2/2`。独立 Python `ElementTree` oracle 对 XML 示例与三语法用例做规范原子树深比较，并校验 RDF/XML 与 Turtle 同图、展示语法与 XML 一致、`text === span` 与 span 升序；`test_swrl_suite.py` 锁定 manifest、helper、XML/RDF oracle、`passed()` 全键变异、渲染与 live 读数。
- **`cortex-playground`**：`src/swrl.ts`（`swrlOf(chunks)` 严格校验规则标签并解析紧凑 JSON 原子树为类型化视图，命名拒绝畸形标签/未知 `swrlElement` 或 `swrlSyntax`/混合 syntax/非法或重复 `swrlIndex`/空 head/重复变量/项类型错配/参数数不足等；无标签 chunk 计 `otherChunks`；`readSwrl(fileName, bytes)` 经 `readStructured(...,'swrl')`，拒绝态 `{ok:false, refusals}`）、`src/swrl-view.ts`（`swrlComponent` 闭合摘要：format/syntax/rules/atoms/named/other chunks，徽章 syntax、`no rules`/`N rules`、`N named`、`refused`/`no refusals`）、`portal.ts`（`renderSwrlPage`：规则卡 `Rule N` + 规则名与变量、`head`/`body` 原子以 `∧` 连接的可移植文本——`<class>(?x)`、`<property>(?x, ?y)`、`sameAs(…)`、`differentFrom(…)`、`<builtin>(…)`，字面量 `"v"@lang`、JSON 字符串、裸数值/布尔、`"v"^^<d>`，全部转义；`No SWRL rule was decoded.` 空态与 `The file did not decode.` 拒绝态）、`studio.ts`（导航 `/swrl` 与 `renderSwrlFormPage`）、`server.ts`（`GET/POST /swrl` 与 `POST /api/swrl?name=`，空白名 400 `swrl needs a non-blank name query parameter`）、`index.ts` 导出；**375 tests / 33 文件**（新增 `swrl.test.ts` 10、`swrl-view.test.ts` 7，扩展 `studio.test.ts`/`studio-server.test.ts`/`server.test.ts` 格式计数 36），`swrl.ts` 与 `swrl-view.ts` 100×4，包均值 **99.93/99.81/100.00/100.00**。
- **门禁与读数**：全仓 7 包 **12,014 tests / 642 文件**（+55 tests、+3 文件）；`coverage:gate` **466 文件 × 4 维（29 exempt、0 ratcheted）**；导出普查 **3,418 导出 / 2,007 有调用方 / 1,411 孤儿 / 34 组**（基线重建；io 6 个 `SwrlVar`/`SwrlInd`/`SwrlLit`/`SwrlObject`/`SwrlAtom`/`SwrlRead` 与 playground 5 个 `SwrlSyntax`/`SwrlVarView`/`SwrlIndView`/`SwrlProjection`/`swrlOf` 按组记理由）；`entry-guard` 预算 **1,175 / 1,046 KiB**（实测 1,114,331 B / 106 文件、992,402 B / 85 文件）；`manual:check` 11 页 / 111 例 / 3 表（93/93）；`docs:crosscheck` 82/83（1 skipped，411 文档）；`install-smoke` 7 包 1,506 文件 / 6,105 KiB（cortex-io 321/812、cortex-playground 111/244）；`test:tools` 4,847 passed / 50 skipped / 331 subtests；整条 `pnpm check` exit 0。成本本轮 **¥0**（无 LLM 调用），累计 **¥1090.109243**。

## 59. 第 199 轮计划（并行两条线：Topic Maps XTM 输入（第 37 个内置格式，ISO/IEC 13250-3）+ 门户 XTM 主题图检视页）

**研究结论（动手前核验）**：

- **权威规格**：ISO/IEC 13250-3 Topic Maps — XML Syntax（XTM 2.0/2.1）。根 `topicMap` 在命名空间 `http://www.topicmaps.org/xtm/`，`version` 必填为 `2.0` 或 `2.1`；文档级子元素 `reifier?`、`itemIdentity*`、`mergeMap*`（须在 `topic`/`association` 之前）；`topic` 在 2.0 必带 XML ID 属性 `id`，主题引用 `topicRef@href` 须带 `#` 片段；2.1 新增 `subjectIdentifierRef`/`subjectLocatorRef`/`reifier` 元素，topic 身份四选一（`id`、`itemIdentity`、`subjectIdentifierRef`、`subjectLocatorRef`）。`name` 可带 `type`、`scope` 与 `variant`（variant 的 `scope` 必须严格超集于 name 的 scope）；`occurrence` 用 `resourceRef` 或 `resourceData`（`datatype` 缺省 `xsd:string`，`xsd:anyURI` 相对文档 IRI 解析，`xsd:anyType` 不支持），可带 `type`/`scope` 或 `reifier`；`association` 带可选 `type`/`scope`/`reifier` 与至少一个 `role`（`type` + 一个 `topicRef`）；构造（name/variant/occurrence/role/association/topicMap）可带 `reifier` 属性或 `reifier` 元素（2.1），两者不可并存。item identifier 跨类冲突拒绝、同类合并；等价语句按签名折叠；`reifier` 在折叠后必须唯一指向一个构念；`mergeMap` 仅记录 href 不抓取。
- **语料**：`heuer/cxtm`（社区 XTM 2.0/2.1 conformance 语料，非 W3C 官方套件），176 文件：161 valid（含 12 个无 `.xtm` 后缀的 `.sub` 子文档）+ 13 invalid + 2 探针（`xtm10.xml` XTM 1.0 文档、`plain.txt`）。XTM 1.0（`http://www.topicmaps.org/xtm/1.0/`）不在范围，归属 `xml`。
- **竞品**：**Ontopia**（Java 主题图引擎与 `ontopia-tmxml`/XTM 解析）、**TM4J**（Java TM 引擎，XTM 读取）、**maiana**（主题图导航应用）、**tiny-tm**（嵌入式主题图存储）、**Wandora**（主题图管理/提取工具）、**Topic Maps Lab**（研究工具链）、**Semagia**（Python 主题图库 `tm`/`mio`）、**cxtm**（相变/一致性套件）。共性：整文档解析为主题图引擎的内部对象模型，无 chunk 级码点 span、无 `text === span` 不变式、无逐构念具名拒绝与逐文件覆盖率门。npm 上无成熟 XTM 解析器；本仓复用 positioned XML 树，零新增运行时依赖。
- **设计要点**：`topicmaps/xtm.ts` 独立 reader（命名空间常量私有；`Node` 记 `text` 累加；`validate()` 并查集统一主题身份，item identifier 冲突带冠词消息，构造签名折叠，`reifier: Map<node, Set<sig>>` 判唯一，variant scope 严格超集）；`adapters/structured/xtm.ts`（第 37 个格式：`.xtm` hint 0.97，内容 0.96 以整值 XTM 命名空间 + `topicMap` 根；`topicmap` block + `topic-N`/`association-N` symbol 按 span 升序；`xtm: ` 前缀具名拒绝）。
- **门户**：`xtmOf`/`readXtm`/`xtmComponent`/`renderXtmPage`/`renderXtmFormPage`、`GET`/`POST /xtm`、`POST /api/xtm?name=`、studio 导航。

**计划**（并行两条线）：

1. **XTM 读取器（`cortex-io` `src/ingestion/topicmaps/xtm.ts`）**：`looksLikeXtm`、`readXtm(text, base?)`，文档/空/失败三态；类型 `XtmVersion`/`XtmRefKind`/`XtmRef`/`XtmVariant`/`XtmName`/`XtmOccurrence`/`XtmTopic`/`XtmRole`/`XtmAssociation`/`XtmDocument`；覆盖 XTM 2.0/2.1 全部构念、身份并集、item identifier 冲突、语句折叠、reifier 唯一、variant scope 严格超集；所有缺陷具名 `xtm: …` 消息。
2. **XTM 适配器（`src/ingestion/adapters/structured/xtm.ts`，第 37 个内置格式 `xtm`）**：`.xtm` hint 0.97、内容 0.96；`topicmap` block（根开标签 span）+ 每 topic/association 一个 `symbol`；标签 `xtmElement`/`xtmVersion`/`xtmId`/`xtmIndex`/`xtmItemIdentities`/`xtmMergeMaps`/`xtmSubjectIdentifiers`/`xtmSubjectLocators`/`xtmTypes`/`xtmNames`/`xtmOccurrences`/`xtmRoles`/`xtmScope`（空则省略）；注册于 `swrlAdapter` 之后；`ingestion/index.ts` 导出适配器、reader 与类型。
3. **夹具与套件（`tools/fixtures/xtm/` 176 文件、`tools/xtm-suite.py` → `cortex-docs/evidence/xtm.json`、`tools/__tests__/test_xtm_suite.py`）**：逐文件 sha256 manifest；独立 Python `ElementTree` oracle 投影文档并与 chunk 重建结果深比较；chunk 契约（span/id/order/label）违例检查；检测矩阵（hint/content/winner）与 82 个非 XTM 探针 0 误称；`passed()` 全键变异与 render。
4. **门户 XTM 检视（`cortex-playground`）**：`src/xtm.ts`（`xtmOf`/`readXtm`）、`src/xtm-view.ts`（`xtmComponent`）、`portal.ts`（`renderXtmPage`）、`studio.ts`（导航与表单）、`server.ts`（三路由与 400）、`index.ts` 导出、测试（`xtm.test.ts` 9、`xtm-view.test.ts` 7、studio/server 套件）。
5. **文档与门禁**：cortex 五份 + 两包 README；cortex-docs §59、§236.399、附录 AI、§96、§57、evidence；entry-guard 1.08 预算、导出普查基线、`pnpm check` 全链、提交推送（Lambertyan）、Actions 与告警复核、`release-signal`、最终汇报。

**结果（第 199 轮完成）**：

- **规格核验**：XTM 2.0 的 `id` 必填与 `#fragment` 引用、2.1 四类身份与 `subjectIdentifierRef`/`subjectLocatorRef`/`reifier` 元素、`variant` scope 严格超集、`resourceData` datatype 缺省/`xsd:anyURI` 解析/`xsd:anyType` 拒绝、item identifier 跨类冲突与同类合并、等价语句折叠、`reifier` 折叠后唯一、`mergeMap` 仅记 href 全部落地；XTM 1.0 声明归属 `xml`（该 decoder 对无叶子 XML 返回 `empty`）。
- **`cortex-io`（第 37 个内置格式 `xtm`）**：`src/ingestion/topicmaps/xtm.ts` + `adapters/structured/xtm.ts`（`FORMAT_ID 'xtm'`、`VERSION '1'`、`EXTENSIONS ['.xtm']`、`looksLikeXtm` 整值命名空间匹配 + `topicMap` 根；hint 0.97 / 内容 0.96），注册第 37 位；新增 `xtm.test.ts` 33 tests（`okf.test.ts`/`rif.test.ts`/`swrl.test.ts` 格式计数 36→37）；两模块 100×4；`cortex-io` 108 源文件 / **1,004 tests / 71 文件**，包均值 **99.93/99.75/100.00/99.95**。
- **权威套件**：`tools/fixtures/xtm/` 176 文件（161 valid / 13 invalid / 2 probes），176/176 sha256 匹配；**161 有效文档解码出 146 topics、46 associations（57 names、24 variants、25 occurrences、74 roles、36 subject identifiers、11 subject locators、32 item identities、13 merge maps）**，0 span/id/order/label 违例，161/161 与独立 ElementTree oracle 相等，13/13 invalid 按名拒绝，检测 name 149 / content 161 / winner 161，82 个非 XTM 探针 0 误称；8 个 `test_xtm_suite.py` tests。
- **门户**：`xtmOf`/`readXtm`/`xtmComponent`/`renderXtmPage`/`renderXtmFormPage` 与 `GET/POST /xtm`、`POST /api/xtm?name=`；主题图卡（文档 item identities/merge maps）、主题卡（id、身份、类型、name+variants、occurrences）、association 卡（types/scope/roles 为 `types → player`）、拒绝列表与空态；`cortex-playground` 395 tests / 35 文件（+20 tests、+2 文件），`xtm.ts`/`xtm-view.ts` 及改动模块 100×4，包均值 **99.93/99.82/100.00/100.00**。
- **门禁**：全仓 7 包 **12,067 tests / 645 文件**（+53 tests、+3 文件）；`coverage:gate` **470 文件 × 4 维（29 exempt、0 ratcheted）**；导出普查 **3,447 导出 / 2,025 有调用方 / 1,422 孤儿 / 34 组**；`entry-guard` 预算 **1,216 / 1,087 / 329 KiB**（实测 1,153,786 B / 108 文件、1,031,857 B / 87 文件、312,479 B / 32 文件）；`manual:check` 11 页 / 111 例 / 3 表（93/93）；`docs:crosscheck` 82/83（1 skipped，411 文档）；`test:tools` 4,856 passed / 50 skipped / 331 subtests；`install-smoke` 7 包 1,518 文件 / 6,145 KiB（cortex-io 327/838、cortex-playground 117/256）；整条 `pnpm check` exit 0。成本本轮 **¥0**，累计 **¥1090.109243**。


## 60. 第 200 轮计划（并行两条线：Common Logic (CLIF/KIF) 输入（第 38 个内置格式，ISO/IEC 24707）+ 门户 Common Logic 检视页与格式/门户验收行）

**研究结论（动手前核验）**：

- **权威规格**：ISO/IEC 24707 Common Logic（CLIF 与 KIF 两种具体语法）。顶层形式 `cl-text`（可选名称、正文）、`cl-module`（模块名、正文）、`cl-imports`（文档级与模块级，仅记录不抓取）、`cl-comment` 与裸句子；CLIF 公式运算符 `and`/`or`/`not`/`if`/`iff`/`forall`/`exists`/`=`，KIF 拼写 `=>`/`<=>`；变量 `?x`、量化器带类型绑定 `(x Class)`、名字原子、字符串（含 raw string）、整数、函数应用与零元原子；`;` 行注释与 `/* */` 块注释。ISO/IEC 24707 无公开官方 conformance 测试套件。
- **语料**：`gruninger/colore`（社区一阶本体库，CC-BY-SA-4.0，全树 3,118 个 `.clif`，HEAD `82f6b3fb`），取 132 个 `.clif` 为语料（128 有效、4 作者笔误部分拒绝共 8 条具名拒绝、2 括号不平衡整文档拒绝），另加 `cases/kif_rules.kif` 与 `cases/clif_module.clif` 两个构造夹具与 2 个探针（`probes/plain.txt`、`probes/lisp.txt`）。
- **竞品**：Common Logic / CLIF/KIF 的参考实现与工具链（如 `cl-tools`、COLORE/CommonLogic 社区工具、KIF 相关 Lisp 侧解析）、通用 S-expression/Lisp 解析器（`sexpdata` 等）：均以整文档 Lisp 形式或定理证明输入为目标，无句子级码点 span chunk、无 `text === span` 不变式、无逐句具名拒绝并保留其余句子的契约；npm 无成熟 Common Logic 解析器。零新增运行时依赖，Python 独立 S-expression/formula oracle 仅作开发期验收。
- **设计要点**：`ingestion/clauses/common-logic.ts` 位置化分词与递归下降，`ClifFailure.at` 保留真实码点；CLIF 标记优先于 KIF 判方言；单句失败拒绝并保留其余句子，顶层/`cl-text`/`cl-module` 结构错误整文档拒绝。`adapters/structured/clif.ts` 发射 `text` block、`module-N` block、每句一个 `sentence-N` symbol（按 span 排序），JSON `clifFormula` 类型化公式树；`.clif`/`.kif` hint 0.97、内容 0.96。
- **门户**：`clifOf`/`readClif`/`clifComponent`/`renderClifPage`/`renderClifFormPage`、`GET`/`POST /clif`、`POST /api/clif?name=`、studio 导航；公式以 S-expression 打印。
- **验收矩阵**：新增 `F1`（内置输入格式数，运行时从 registry 计算）与 `U1`（playground GET 门户页 200 数，临时端口实测），不得手填。

**计划**（并行两条线）：

1. **CLIF/KIF 读取器（`cortex-io` `src/ingestion/clauses/common-logic.ts`）**：`looksLikeClif`/`readClif(text, syntax?)`、三态读取结果、方言检测、公式/项/绑定类型、变量收集、`cl-text`/`cl-module`/`cl-imports`/`cl-comment` 解析、单句具名拒绝含码点、文档级 fatal；单测 `clif.test.ts` 26 tests，两文件 100×4。
2. **CLIF 适配器与注册（`adapters/structured/clif.ts`，第 38 个内置格式 `clif`）**：hint 0.97、内容 0.96；`text` block、`module-N` block、`sentence-N` symbol；标签 `clifElement`/`clifSyntax`/`clifName?`/`clifImports?`/`clifModule?`/`clifIndex`/`clifFormula`/`clifVariables?`；注册第 38 位；格式计数测试 37→38；导出与 SPI 契约更新。
3. **夹具与套件（`tools/fixtures/clif/` 136 文件、`tools/clif-suite.py` → `cortex-docs/evidence/clif.json`、`tools/__tests__/test_clif_suite.py` 11 tests）**：COLORE 132 文件 + 2 构造用例 + 2 探针；独立 Python S-expression/formula oracle；chunk 契约、检测矩阵（含 80 个非 CLIF 探针 0 误称）、sha256 136/136；披露无 ISO 官方套件与上游语料缺陷。
4. **门户 CLIF 检视（`cortex-playground`）**：`src/clif.ts`、`src/clif-view.ts`、`portal.ts`、`studio.ts`、`node/server.ts`、`index.ts` 导出与测试（`clif.test.ts` 8、`clif-view.test.ts` 8、studio/server 4）。
5. **格式/门户验收行**：`acceptance.ts` 增加 `formats`/`portal` 两种动态来源及 `F1`/`U1` 两行；`tools/portal-coverage.mjs` 与 `tools/surface-coverage.mjs` 接入 `acceptance-check.mjs` 与 `docs-crosscheck.mjs`；验收单测、`docs/ACCEPTANCE-MATRIX.md` 同步。
6. **文档与门禁**：cortex（README、DESIGN-CORTEX-IO、DESIGN-INGESTION-AND-PLAYGROUND、两包 README）与 cortex-docs（本节结果、执行报告 §236.400、竞品附录 AJ、SOTA §97、验证矩阵 §58、evidence）；导出普查基线、`pnpm check` 全链、提交推送（Lambertyan）、Actions 轮询、issues/PR/security 复核、`release-signal`、最终汇报。

**结果（第 200 轮完成）**：

- **规格与方言**：CLIF 运算符 `and`/`or`/`not`/`if`/`iff`/`forall`/`exists`/`=` 与 KIF `=>`/`<=>` 同一公式树；`?x` 变量、typed binding、字符串 raw string、整数、函数应用、零元原子、`;` 与 `/* */` 注释全部落地；检测先 CLIF 标记后 KIF 标记；每句失败含真实码点，结构性顶层错误整文档拒绝。
- **`cortex-io`（第 38 个内置格式 `clif`）**：`clauses/common-logic.ts` + `adapters/structured/clif.ts`，`clif.test.ts` 26 tests，两模块 100×4；格式计数 37→38；`cortex-io` 110 源文件 / 1,030 tests / 72 文件（包均值 99.93/99.75/100.00/99.95）。
- **权威套件**：`tools/fixtures/clif/` 136 文件（132 解码自 132 COLORE 子集 + 2 用例、2 invalid、2 探针），136/136 sha256；132 解码文档 **496 句**、8 条具名拒绝（4 个 partial 保留其余句）、2 文档拒绝、**132/132 与独立 Python oracle 相等**、6/6 拒绝文件匹配、0 span/id/order/label 违例、name/content 各 132、`clif` 胜出 132、0/80 非 CLIF 误称；tokens 见执行报告与 evidence。`test_clif_suite.py` 11 tests。
- **门户**：`clifOf`/`readClif`/`clifComponent`/`renderClifPage`/`renderClifFormPage`、`GET/POST /clif`、`POST /api/clif?name=`；`cortex-playground` 415 tests / 37 文件（包均值 99.94/99.83/100.00/100.00）；新两模块 100×4。
- **验收矩阵**：新增 `F1`（=38）与 `U1`（=11）两行；矩阵 49 行 = 43 pass / 3 aim / 2 accept / 1 unrun；`docs-crosscheck` 84/85（1 skipped，411 文档）。
- **门禁**：全仓 7 包 **12,113 tests / 648 文件**；`coverage:gate` 474 文件 × 4 维；导出普查 1,432 孤儿 / 34 组；`entry-guard` 1,184,963 B / 110 文件、1,063,034 B / 89 文件、335,680 B / 34 文件在既有预算内；`pnpm check` exit 0。

## 61. 第 201 轮计划（并行两条线：BioPAX 通路交换格式输入（第 39 个内置格式）+ 门户 BioPAX 检视页与格式/门户验收行）

**研究结论（动手前核验）**：

- **权威规格**：BioPAX（Biological Pathway Exchange）是以 OWL DL 建模、通常以 RDF/XML 序列化的生物通路交换格式；Level 3 命名空间 `http://www.biopax.org/release/biopax-level3.owl#`（68 个类、96 个属性），Level 2 命名空间 `http://www.biopax.org/release/biopax-level2.owl#`（小写类名与大写连字符属性名）。Level 2→Level 3 升级采用 Paxtools 公布的 `classesmap.properties` / `propsmap.properties` 映射（participant 类映射到 `PhysicalEntity`，仅 `catalysisDirection` 归一化 `PHYSIOL-LEFT-TO-RIGHT` / `IRREVERSIBLE-LEFT-TO-RIGHT` / `L-R` 等枚举字面量，未映射名称保留原文不猜测）。BioPAX 官方没有一致性/合规测试套件，需在已知限制中披露。
- **语料**：`BioPAX/validator`（MIT License，Copyright (c) 2018 BioPAX，commit `9c4dae68f320975b586f8bf1bb68223d4143f2dc`）仓库内的 `.owl` 示例去重后 26 个唯一文件（`biopax-validator/src/test/resources` 2 个 + `distr/src/main/etc/examples` 24 个，其中 2 个为 Level 2，其余 Level 3；含 `testSyntaxErrors.owl` 等规则违规样例，仍按文档解码），逐文件字节一致复制并记录 sha256；另建 2 个 Turtle 路径夹具（Level 3 `hello.ttl`、Level 2 `level2-pathway.ttl`）与 8 个非 BioPAX 探针（空注释、嵌入 JSON、Level 1、普通 OWL/RDF、仅前缀、仅字符串、TriG），共 **36 文件**。
- **竞品**：BioPAX Validator / Paxtools（Java，做语义校验、Level 升级与模型操作，不产出码点 span chunk、无 `text === span` 不变式）；通用 RDF 库（Jena、RDF4J、rdflib）只解析 RDF 三元组，不提供 BioPAX 实体级投影、Level 2 名称升级与逐文件覆盖率门；通路工具（Reactome/PathVisio 等）以通路可视化与语义校验为中心。npm 无成熟 BioPAX 解析器。零新增运行时依赖（`rdflib` 仅作 Python 开发期 oracle）。
- **设计要点**：`ingestion/rdf/biopax.ts` 纯投影：主体只有被 Level 2/3 BioPAX 类类型化才成为实体；class/property/value 排序去重，字面量保留 `text@lang`；RDF/XML 复用共享 evaluator 的 code-unit span 并转码点，Turtle 复用共享 reader；相对 IRI 对绝对源 URI 以其为 base，否则用固定合成基 `https://cortex-e.invalid/biopax/document`（确定性、与上传名无关）。`adapters/structured/biopax.ts`：每实体一个 `entity-N` symbol，span 覆盖该主语全部陈述；标签 `biopaxElement`/`biopaxClass`/`biopaxIri`/`biopaxLevel` + 每属性一标签（值逗号连接）；`.biopax.owl`/`.biopax.rdf`/`.biopax.ttl`/`.bp.owl` hint 0.97、内容 0.96（高于通用 RDF/XML 与 Turtle 的 hint，`.owl` 上的 BioPAX 不会被抢）。
- **门户**：`biopaxOf`/`readBiopax`/`biopaxComponent`/`renderBiopaxPage`/`renderBiopaxFormPage`、`GET`/`POST /biopax`、`POST /api/biopax?name=`、studio 导航；实体卡显示 IRI、classes、level 与属性行。

**计划**（并行两条线）：

1. **BioPAX 读取器（`cortex-io` `src/ingestion/rdf/biopax.ts`）**：`biopaxLevelOf`/`readBiopax`、Level 3 类清单与 Level 2 类/属性/枚举映射表、实体去重与 span 覆盖、排序与 `@language`；单测 `biopax.test.ts` 16 tests，两模块 100×4。
2. **BioPAX 适配器与注册（`adapters/structured/biopax.ts`，第 39 个内置格式 `biopax`）**：RDF/XML 路径（共享 evaluator + 码点转码）与 Turtle 路径、合成基、拒绝映射；detector `.biopax.*`/`.bp.owl` hint 0.97、内容 0.96；注册第 39 位；格式计数测试 38→39；导出与 SPI 契约更新。
3. **夹具与套件（`tools/fixtures/biopax/` 36 文件、`tools/biopax-suite.py` → `cortex-docs/evidence/biopax.json`、`tools/__tests__/test_biopax_suite.py` 8 tests）**：validator 26 个 `.owl`（逐文件 sha256 + MIT LICENSE）、2 个 Turtle 路径、8 个探针；独立 `rdflib` oracle；chunk 契约、检测矩阵（108 个非 BioPAX 探针 0 误称）、sha256 36/36；披露无官方套件与 Level 2 升级限制。
4. **门户 BioPAX 检视（`cortex-playground`）**：`src/biopax.ts`、`src/biopax-view.ts`、`portal.ts`、`studio.ts`、`node/server.ts`、`index.ts` 导出与测试（`biopax.test.ts` 8、`biopax-view.test.ts` 7、studio/server 4）。
5. **格式/门户验收行**：`acceptance.ts` 的 `F1` 阈值 38→39、`tools/portal-coverage.mjs` 增加 `/biopax` 使 `U1` 11→12；`docs/ACCEPTANCE-MATRIX.md` 同步读数与阈值。
6. **文档与门禁**：cortex（README、DESIGN-CORTEX-IO、DESIGN-INGESTION-AND-PLAYGROUND、两包 README）与 cortex-docs（本节结果、执行报告 §236.401、竞品附录 AK、SOTA §98、验证矩阵 §59、`evidence/biopax.json`）；导出普查基线、`pnpm check` 全链、提交推送（Lambertyan）、Actions 轮询、issues/PR/security 复核、`release-signal`、最终汇报。

**结果（第 201 轮完成）**：

- **规格与映射**：Level 3/Level 2 命名空间、Paxtools 类/属性映射、`catalysisDirection` 枚举字面量归一化、participant→`PhysicalEntity`、未映射名称原样保留全部落地；Level 1 不宣称；语义校验规则不运行、`owl:imports` 仅记录。
- **`cortex-io`（第 39 个内置格式 `biopax`）**：`rdf/biopax.ts` + `adapters/structured/biopax.ts`，`biopax.test.ts` 16 tests，两模块 100×4；格式计数 38→39；`cortex-io` 112 源文件 / 1,046 tests / 73 文件（包均值 99.93/99.75/100.00/99.95）。
- **权威套件**：`tools/fixtures/biopax/` 36 文件（26 validator `.owl` + 2 Turtle + 8 探针），36/36 sha256；28 个有效文件解码 **1,387 实体**（validator 1,379 + Turtle 8；Level 2 1,190 / Level 3 197，3 个 Level 2 文件；1,387 类赋值、3,154 属性标签；最大文件 1,133 实体）、0 拒绝、28/28 与独立 `rdflib` oracle 相等、0 span/id/order/label 违例、28/28 内容检测 / 28/28 文件名胜出 / 28/28 hint、0/108 非 BioPAX 误称；`test_biopax_suite.py` 8 tests；证据 `evidence/biopax.json`。
- **门户**：`biopaxOf`/`readBiopax`/`biopaxComponent`/`renderBiopaxPage`/`renderBiopaxFormPage`、`GET/POST /biopax`、`POST /api/biopax?name=`、studio 导航；`cortex-playground` 434 tests / 39 文件（包均值 99.94/99.83/100.00/100.00），新两模块 100×4。
- **验收矩阵**：`F1`=39、`U1`=12（均为运行时计算，非手填）；矩阵 49 行 = 43 pass / 3 aim / 2 accept / 1 unrun。
- **门禁**：全仓 7 包 12,148 tests / 651 文件；`coverage:gate` 478 文件 × 4 维（29 exempt、0 ratcheted）；导出普查 1,440 孤儿 / 34 组；`entry-guard` 1,206,924 B / 112 文件、1,084,995 B / 91 文件、348,366 B / 36 文件（playground 根预算按 1.08 规则重定为 367 KiB）；`install-smoke` 7 包 1,542 文件 / 6,210 KiB；`manual:check` 11 页 / 111 例 / 3 表；`docs:crosscheck` 84/85（1 skipped，411 文档）；整条 `pnpm check` exit 0；成本本轮 **¥0**，累计 **¥1090.109243**。

## 62. 第 202 轮计划（并行两条线：Deliberation RuleML XML 输入（第 40 个内置格式）+ 门户 RuleML 规则检视页与格式/门户验收行）

**研究结论（动手前核验）**：

- **权威规格**：Deliberation RuleML 1.0 家族（1.0/1.01/1.02/1.03）的 XML 语法，根元素 `<RuleML>` 位于 `http://ruleml.org/spec`，旧 0.91 命名空间 `http://www.ruleml.org/0.91/xsd`（SWRL XML 的 `ruleml:imp` 使用的即是该早年命名空间）不宣称。核心文法：`<act>` 包装与 `<Assert>`/`<Retract>`/`<Query>`/`<Rulebase>` 执行语；公式构造子 `<Atom>`（`<op>` 包裹或直接 `<Rel>`、位置 `arg`、`slot`）、`<Implies>`（`if`/`then` 边或位置两公式）、`<Equivalent>`（`torso` 边或直接多子）、`<And>`/`<Or>`、`<Forall>`/`<Exists>`（`declare` 包裹或裸 `<Var>` 绑定）、`<Neg>`/`<Naf>`（strong/weak）、`<Equal>`（`left`/`right` 边或位置两 term）、`<Expr>`；term：`<Var type>`、`<Ind iri>`、`<Data type/xsi:type>`、`<Skolem>`、`<repo>`/`<resl>`（包裹 `<Var>`）、`<Fun>`。核心之外的注解与扩展（`meta`、`oid`、`degree`、`Reify`、`Subsumes`、`Abduce`）按名拒绝，其余公式继续解码；同一公式的写法差异（`op` 边/直接 `Rel`、边/位置 `Implies`、边/位置 `Equal`、`declare`/裸变量绑定）必须投影为同一 canonical 树。RuleML 发布 XSD/RelaxNG 文法与示例，不发布单一官方一致性测试套件。
- **语料**：上游 `RuleML/deliberation-ruleml` 分支 `1.03`，commit `aba0edfff41f98231879cdc2a161fa6112ecaba0`（`git ls-remote` 取得；GitHub API 403，改用 `raw.githubusercontent.com` 取文件）；`exa/` 下 8 个示例逐字节复制（`exa/Datalog/own.ruleml`、`exa/Datalog/datalog.ruleml`、`exa/Datalog/exists.ruleml`、`exa/Hornlog/hornlogeq/functional.ruleml`、`exa/Folog/folog.ruleml`、`exa/NegationDatalog/nafdatalog/nafdatalog.ruleml`、`exa/DatalogPlus/evenodd.ruleml`、`exa/Datalog/swrl-built-ins.ruleml`）；upstream 仓库无独立 `LICENSE`/`LICENSE.txt`/`LICENSE.md`/`COPYING`（均 404），XSD/XSLT 文件头声明 "RuleML Specification License, Version 1.0 (RSL1.0)"，已在 `tools/fixtures/ruleml/LICENSE.txt` 披露；自建 `constructed/canonical.ruleml`（`r:` 前缀与混合前缀，19 chunks = 5 blocks + 14 formulas，覆盖 10 种公式构造子与全部 term 变体）与 `constructed/partial.ruleml`（3 chunks + 5 个具名拒绝：缺边 `<Implies>`、无变量 `<Forall>`、缺 `<Rel>` 的 `<op>`、`<meta>` 注解、外来命名空间 `<Ind>`）；4 个探针（0.91 命名空间、SWRL 片段、非 `<RuleML>` 根、纯文本）；合计 14 文件，逐文件 sha256。
- **竞品**：RuleML.org / `deliberation-ruleml` 仓库只发布 XSD/RelaxNG 文法、XSLT 转换与示例，不提供官方单一一致性套件；规则引擎（Drools、jDatalog 等）使用自有的规则文本/字节码格式，不读取 RuleML XML，也没有码点 span chunk 与 `text === span` 契约；npm registry 检索 `ruleml` 返回 0 个包，无成熟维护中的 RuleML 解析器。自研成本低于引入未维护依赖，零新增运行时依赖。
- **设计要点**：`ingestion/rules/ruleml.ts` 纯投影：前缀感知命名空间解析（默认/任意前缀/混合前缀同一结果）、`canonical` `RulemlFormula` 投影（区分 `atom`/`and`/`or`/`implies`/`equivalent`/`forall`/`exists`/`neg`/`naf`/`equal` 与 `v`/`i`/`d`/`k`/`r`/`e` 六种 term）、变量收集（量词绑定先于 body、`repo`/`resl` 内层与 `Expr` 的 args+slots）、块/公式/失败采集与 `looksLikeRuleml`；文档级失败（畸形 XML、错根、错命名空间）整拒，语法级失败逐公式按名拒绝并保留其余公式；`adapters/structured/ruleml.ts`：block chunk `act-N`/`performative-N`（kind `block`）+ formula chunk `formula-N`（kind `symbol`），按 `span.start` 排序；detector `.ruleml` hint 0.97、内容 0.96；注册为第 40 个内置格式 `ruleml`。
- **门户**：`rulemlOf`/`readRuleml`/`rulemlComponent`/`renderRulemlPage`/`renderRulemlFormPage`、`GET`/`POST /ruleml`、`POST /api/ruleml?name=`、studio 导航；摘要面板（format/blocks/formulas/variables/other chunks + performative 与计数/拒绝徽章）与每公式卡片（kind · performative、可选 name/mapClosure/act、variables、S-表达式公式），全字段转义，空态/拒绝态；`ruleml.ts` 与 `ruleml-view.ts` 两新模块 100×4。

**计划**（并行两条线）：

1. **RuleML 读取器（`cortex-io` `src/ingestion/rules/ruleml.ts`）**：前缀感知 XML 解析、canonical `RulemlFormula` 投影、变量收集、块/公式/失败采集与 `looksLikeRuleml`；单测 `ruleml.test.ts` 23 tests，两模块 100×4。
2. **RuleML 适配器与注册（`adapters/structured/ruleml.ts`，第 40 个内置格式 `ruleml`）**：block/formula chunk 与标签、span 排序、文档级/公式级拒绝映射；detector `.ruleml` hint 0.97、内容 0.96；注册第 40 位（`biopaxAdapter` 之后）；格式计数测试 39→40；导出与 SPI 契约更新。
3. **夹具与套件（`tools/fixtures/ruleml/` 14 文件、`tools/ruleml-suite.py` → `cortex-docs/evidence/ruleml.json`、`tools/__tests__/test_ruleml_suite.py` 8 tests）**：8 个上游示例（逐文件 sha256 + RSL1.0 披露）、2 个构造文档、4 个探针；独立 Python `xml.etree.ElementTree` canonical oracle；chunk 契约（span/id/kind/标签、block 独立计数 `act-N`/`performative-N`、`formula-<rulemlIndex>`）、检测矩阵（100+ 非 RuleML 样本 0 误称）；sha256 14/14；披露无官方一致性套件、无独立 LICENSE、仅核心文法、0.91 不宣称。
4. **门户 RuleML 检视（`cortex-playground`）**：`src/ruleml.ts`、`src/ruleml-view.ts`、`portal.ts`、`studio.ts`、`node/server.ts`、`index.ts` 导出与测试（`ruleml.test.ts` 9、`ruleml-view.test.ts` 7、studio/server 4；`server.test.ts` 格式计数 39→40）。
5. **格式/门户验收行**：`acceptance.ts` 的 `F1` 阈值 39→40、`tools/portal-coverage.mjs` 增加 `/ruleml` 使 `U1` 12→13；`docs/ACCEPTANCE-MATRIX.md` 同步读数与阈值。
6. **文档与门禁**：cortex（README、DESIGN-CORTEX-IO、DESIGN-INGESTION-AND-PLAYGROUND、两包 README）与 cortex-docs（本节结果、执行报告 §236.402、竞品附录 AL、SOTA §99、验证矩阵 §60、`evidence/ruleml.json`）；导出普查基线、`pnpm check` 全链、提交推送（Lambertyan）、Actions 轮询、issues/PR/security 复核、`release-signal`、最终汇报。

**结果（第 202 轮完成）**：

- **规格与映射**：Deliberation RuleML 1.0 核心公式与 term 文法、前缀感知命名空间、10 种公式构造子 canonical 投影、变量收集、注解/扩展与语法破损按名拒绝并保留其余公式、文档级整拒、0.91 不宣称全部落地；无外部 DTD/schema 抓取（仅展开文档内实体）。
- **`cortex-io`（第 40 个内置格式 `ruleml`）**：`rules/ruleml.ts` + `adapters/structured/ruleml.ts`，`ruleml.test.ts` 23 tests，两模块 100×4；`cortex-io` 114 源文件 / 1,069 tests / 74 文件（包均值 99.94/99.76/100.00/99.95）。
- **权威套件**：`tools/fixtures/ruleml/` 14 文件（8 上游示例 + 2 构造 + 4 探针），14/14 sha256；10 个有效文件解码 **14 blocks / 41 formulas**（46 变量、10 种公式构造子）与 **7 个具名拒绝**、0 span/id/order/label 违例、10/10 与独立 `ElementTree` oracle 相等、10/10 内容检测 / 10/10 文件名胜出 / 10/10 hint、0/104 非 RuleML 误称；`test_ruleml_suite.py` 8 tests；证据 `evidence/ruleml.json`。
- **门户**：`rulemlOf`/`readRuleml`/`rulemlComponent`/`renderRulemlPage`/`renderRulemlFormPage`、`GET/POST /ruleml`、`POST /api/ruleml?name=`、studio 导航；`cortex-playground` 454 tests / 41 文件（包均值 99.94/99.85/100.00/100.00），新两模块 100×4。
- **验收矩阵**：`F1`=40、`U1`=13（均为运行时计算，非手填）；矩阵 49 行 = 43 pass / 3 aim / 2 accept / 1 unrun。
- **门禁**：全仓 7 包 12,191 tests / 654 文件；`coverage:gate` 482 文件 × 4 维（29 exempt、0 ratcheted）；导出普查 3,535 导出 / 2,069 有调用方 / 1,466 孤儿 / 34 组；`entry-guard` 1,237,437 B / 114 文件、1,115,508 B / 93 文件（预算按 1.08 规则重定为 1176 KiB）、376,437 B / 38 文件（playground 根预算按 1.08 规则重定为 396 KiB）；`install-smoke` 7 包 1,554 文件 / 6,246 KiB；`manual:check` 11 页 / 111 例 / 3 表；`docs:crosscheck` 84/85（1 skipped，411 文档）；整条 `pnpm check` exit 0；成本本轮 **¥0**，累计 **¥1090.109243**。

## 63. 第 203 轮计划（并行两条线：DSN 与 Wiki 输入（第 41、42 个内置格式）+ 门户 Wikitext/DSN 检视页与格式/门户验收行）

**研究结论（动手前核验）**：

- **权威规格（Wiki）**：MediaWiki wikitext 的权威回归集是 `tests/parser/parserTests.txt`（tag `1.43.0`，tag object `af3f8f9f9f3641686412788fe088697c306e5bd1`，commit `8216997ffcc956a610635f07044fb9a3b5dda9d9`，sha256 `d2311ce35fe647eb63bfbe6a9613856e379acce453003cf47a1098a5fe9eed1f`，文件头声明 GPL，仓 `COPYING` 为 GPL-2.0-or-later）；覆盖标题/章节、`[[wikilink]]`、`[url label]`、裸 URL、`{{template|arg}}`、`{|…|}` 表格、列表项、注释与 `<nowiki>`/`<pre>`/`<code>` 掩码。本仓从该文件逐字节挑选 16 个结构性用例（`Simple list`、`Nested lists 1`、`Nested lists 8 (multiple nesting transitions)`、`Single-line or multiline-comments can follow headings`、`Section extraction test with bogus heading (section 1)`、`Section extraction test with comment after heading (section 1)`、`Edit comment with link and link text`、`Edit comment with subpage link (T16080)`、`Piped link with comment in link text`、`T17196: localised external link numbers`、`<nowiki> unordered list`、`Indent and comment before table row`、`Bail on table cell attribute parsing on wikilink`、`Empty LI and TR nodes should not be stripped from top-level content`、`Testing selser after addition of new row before first row (T125419)`、`Table wikitext syntax outside wiki-tables`），并在 `tools/fixtures/wikitext/LICENSE.txt` 披露 GPL 与来源。
- **权威规格（DSN）**：ODBC/连接字符串没有单一官方一致性套件。三种形态参照 Microsoft Learn 的 ODBC DSN 关键字与 Managing ODBC data sources 文档（`.dsn`/`odbc.ini` 的 `[section]`、`key=value`、`;`/`#` 注释）以及 PostgreSQL libpq 连接字符串文档（URI 与 `key=value` 连接串，`{braced}`/引号值可含分隔符）；在 `tools/fixtures/dsn/LICENSE.txt` 披露。
- **语料/夹具**：wikitext 38 文件（16 官方 `parserTests.txt` 输入 + 13 构造 + 9 探针），逐文件 sha256；DSN 26 文件（16 构造 + 10 探针），逐文件 sha256。两套均配独立 Python oracle（wikitext：独立扫描掩码/章节/模板/链接/表格；DSN：独立 URI/连接串/INI 解析与密钥识别）与 chunk 契约、检测矩阵、密钥泄漏审计。
- **竞品与 npm**：`wikitext@0.0.4`、`@lezer-grammars/wikitext@0.1.0`、`wikitext-fmt@0.11.1` 均为语法高亮/格式化/Lezer 语法，不产码点 span、统一 chunk 契约与按名拒绝；`pg-connection-string@2.14.1`、`mongodb-connection-string-url@8.0.0`、`@tediousjs/connection-string@1.1.3`、`@soluble/dsn-parser@1.9.2`、`dsn-parser@1.0.3` 各只覆盖单一方言（PostgreSQL URI、MongoDB URI、SQL Server/ODBC 串、通用 URI 或 INI），不跨三形态、无 span、无统一脱敏契约（本仓 DSN 以密钥绝不进 chunk 为一等约束）。两格式自研并复用仓内 `codepoints.ts` 与 `adapters/shared.ts`，零新增运行时依赖。
- **设计要点**：wikitext `text/wikitext.ts` 先掩码注释与 `<nowiki>`/`<pre>`/`<code>` 保留偏移，再按 `=` 标题切章节（preamble / `section-N`）、扫描 `[[…]]`、外部链接、嵌套 `{{…}}`（顶层 `|` 切参数，named/positional）、`{| … |}` 表格 rows/cells 与列表项计数，失败按名（`unclosed …`、`empty …`）；适配器 `adapters/text/wikitext.ts` 按 `span.start` 排序输出 block（section）与 symbol（link/template/table），`.wiki`/`.wikitext`/`.mediawiki`/`.wt` hint 0.97、内容 0.94。DSN `text/dsn.ts` 解析 URI/连接串/INI 三形态、键规范化（去空格/下划线/连字符后小写）与五类 `category`、密钥键模式识别，`secret` 参数无 value 且 span 仅键 token（URI 密码仅 `:`），适配器 `adapters/text/dsn.ts` 输出 section block 与 parameter symbol（`dsnSecret=present` 无值），任何 chunk/标签/id/拒绝细节不得包含密钥；`.dsn`/`.odbc.ini`/`odbc.ini` hint 0.97、内容 0.95；文档级失败（非描述符/不支持 scheme/无 host 与 path）整拒。

**计划**（并行两条线）：

1. **Wikitext 读取器（`cortex-io` `src/ingestion/text/wikitext.ts`）**：掩码、章节、链接、模板、表格、列表项计数与 `looksLikeWikitext`；单测 `wikitext.test.ts`。
2. **DSN 读取器（`cortex-io` `src/ingestion/text/dsn.ts`）**：三形态、五类 category、密钥脱敏、`looksLikeDsn`；单测 `dsn.test.ts`。
3. **适配器与注册（`adapters/text/{wikitext,dsn}.ts`，第 41、42 个内置格式 `wikitext`、`dsn`）**：chunk 契约与标签、排序、拒绝映射；格式计数测试 40→42；导出与 SPI 契约更新（`package.json` description）。
4. **夹具与套件**：`tools/fixtures/wikitext/`（38 文件 + `manifest.json` + `LICENSE.txt`）、`tools/wikitext-suite.py` → `cortex-docs/evidence/wikitext.json`、`tools/__tests__/test_wikitext_suite.py`；`tools/fixtures/dsn/`（26 文件 + `manifest.json` + `LICENSE.txt`）、`tools/dsn-suite.py` → `cortex-docs/evidence/dsn.json`、`tools/__tests__/test_dsn_suite.py`；独立 Python oracle、chunk 违例 0、密钥泄漏 0、检测矩阵 100+ 样本 0 误称。
5. **门户检视（`cortex-playground`）**：`src/wikitext.ts`、`src/wikitext-view.ts`、`src/dsn.ts`、`src/dsn-view.ts`，接线 `portal.ts`、`studio.ts`、`node/server.ts`（`GET/POST /wikitext`、`GET/POST /dsn`、`POST /api/wikitext?name=`、`POST /api/dsn?name=`、studio 导航）、`index.ts` 导出；4 个新测试文件 + studio/server/studio-server 扩展；`server.test.ts` 格式计数 42。
6. **格式/门户验收行**：`acceptance.ts` `F1` 40→42、`tools/portal-coverage.mjs` 加 `/wikitext`、`/dsn`（15 页）使 `U1` 13→15；`docs/ACCEPTANCE-MATRIX.md` 同步。
7. **文档与门禁**：cortex 五份文档 + cortex-docs 五份文档 + 证据；导出普查基线（`ingestion-spi-surface` 6 个、`playground-surface` 5 个新名字）、`entry-guard` 预算、`pnpm check` 全链、提交推送（Lambertyan）、Actions、issues/PR/security、`release-signal`、汇报。

**结果（第 203 轮完成）**：

- **规格与映射**：wikitext 掩码/章节/链接/模板/表格/列表项与失败顺序；DSN 三形态、五类 category、密钥永不进 chunk；模板 24/24 补齐（最后两格 DSN 与 Wiki）。
- **`cortex-io`（第 41、42 个内置格式 `wikitext`、`dsn`）**：118 源文件 / 1,108 tests / 76 文件（包均值 99.94/99.77/100.00/99.95），新四模块 100×4。
- **权威套件**：wikitext 38 文件（16 官方 + 13 构造 + 9 探针），38/38 sha256；29 有效文档 → **40 sections、22 links、11 templates、7 tables、16 list items、8 具名拒绝**，29/29 oracle equal，0 span/id/order/label 违例，内容 8、文件名 29、hint 29、0/109 误称，`test_wikitext_suite.py` 11 tests，`evidence/wikitext.json`。DSN 26 文件（16 构造 + 10 探针），26/26 sha256；16 有效描述符 → **3 sections、53 parameters、5 secrets**，16/16 oracle equal，0 secret leaks，0 违例，内容 12、文件名 16、hint 16、0/110 误称，`test_dsn_suite.py` 11 tests，`evidence/dsn.json`。
- **门户**：`wikitextOf`/`readWikitext`/`wikitextComponent`/`renderWikitextPage`/`renderWikitextFormPage`、`dsnOf`/`readDsn`/`dsnComponent`/`renderDsnPage`/`renderDsnFormPage`、6 条路由与 studio 导航；`cortex-playground` 492 tests / 45 文件（包均值 99.95/99.86/100.00/100.00），新四模块 100×4；DSN 密钥在 HTML 显示 `present (withheld)`、JSON 省略 value。
- **验收矩阵**：`F1`=42、`U1`=15；矩阵 49 行 = 43 pass / 3 aim / 2 accept / 1 unrun。
- **门禁**：全仓 7 包 12,268 tests / 660 文件；`coverage:gate` 490 文件 × 4 维；导出普查 3,577 导出 / 2,100 有调用方 / 1,477 孤儿 / 34 组；`entry-guard` 1,288,135 B / 118 文件（1,356 KiB）、1,166,206 B / 97 文件（1,176 KiB）、411,255 B / 42 文件（playground 根预算 433 KiB）；`install-smoke` 7 包 1,578 文件 / 6,303 KiB；`manual:check` 11 页 / 111 例 / 3 表（93/93）；`docs:crosscheck` 84/85（1 skipped，411 文档）；`test:tools` 4,910 passed / 50 skipped / 331 subtests；`release-signal` publishable YES（31/31 gates、9/9 product-face、5 aim misses 0）；整条 `pnpm check` exit 0；成本本轮 **¥0**，累计 **¥1090.109243**。

## 64. 第 204 轮计划（门户服务端 SVG 三视图：SKOS 概念树、XTM 主题图、SHACL 校验报告 + SHACL 校验页与门户验收行）

**研究结论（动手前核验）**：

- **无障碍规格**：W3C WAI「Images Tutorial — SVG」对 inline SVG 给出的模式是 `role="img"` + `aria-labelledby` 指向 `<title>`（图像名）与 `<desc>`（长描述），`focusable="false"` 避免旧版 IE 焦点；本仓每幅图以此框架 + 每个节点 group 自带 `<title>`（截断标签的完整文本）落地；共享原语 `svgDocument` 校验 id 文法 `/^[a-z][a-z0-9-]*$/` 与正尺寸。
- **竞品在先例**：**Skosmos**（VocBench/Skosmos 生态）以树形/层级浏览 SKOS 概念、**Zazuko SHACL Playground**、**SHACL Play!**（RDFShape）、**TopBraid SHACL** 的校验报告以表格/图形列出 focus node / constraint component / severity / source shape，**SHACL Dashboard（CEUR Vol-4085）**讨论报告可视化；它们多为客户端脚本或服务端模板 + 可下载报告。本仓的不同点：无脚本拒绝型 CSP 契约下**服务端生成静态 SVG**，同读数同字节（不用 `Math.cos`，24 槽字面量单位圆表），图在页面源码中可被读者与测试检查。
- **npm 布局包实测**：`dagre@0.8.5`（1.6 MB，ESM/CJS 双包）、`@dagrejs/dagre@3.1.5`（维护 fork，仍需打包）、`d3-hierarchy@3.1.3`（只给树坐标，不自带 SVG 与文本拟合）、`elkjs@0.12.2`（GWT 编译产物 + 可选 web worker，约 1.4 MB；布局坐标非跨引擎字节确定）；四者都无法给出「同读数同字节」保证，引入后仍需自写 SVG 输出与文本拟合，故**零新增运行时依赖**，自研 `svg.ts` 三视图约 1,100 行。
- **SHACL 语义来源**：验证语义不在门户重写——`cortex-core/ontology` 的 `readShapesGraph`/`validateShapes` 已在第 193 轮对 W3C SHACL core 与 SHACL 1.2 core 套件验收；门户只负责把两份上传经**仅含七个 RDF 语法适配器的注册表**解码、以 `toExportInput` 折回图，再把 kernel 报告原样投影（`conforms`、`results`、`focusCensus`、`ignored`）。为何不用 `shacl` 适配器：Turtle 形状图会被检测为 `shacl` 并投影为 shape chunks 而非三元组，校验需要的是 quads。
- **测试与验收**：新增 7 个测试文件覆盖原语、三幅图（含根判定、环、多父、跳过计数、上限截断、转义与字面量坐标）、校验读取（真实 Turtle 报告、N-Triples 第二语法、共享数据图、node shape、四种非图拒绝、分块解码拒绝）、视图树、报告 SVG 行与上限高度、路由（表单、multipart 违规/合规/拒绝、API JSON、四种 400）；`tools/portal-coverage.mjs` 加 `/validate` 使 `U1` 15→16。

**计划**：

1. **SVG 原语**（`cortex-playground/src/svg.ts`）：`numberText`（有限数、一位小数）、`fitText`（6.4 单位/字符、码点边界 + `…`）、`localName`、`svgDocument`（`role="img"` + `aria-labelledby` + `<title>`/`<desc>` + 尺寸与 id 校验）；`svg.test.ts`。
2. **SKOS 概念树**（`src/vocabulary-svg.ts`）：标签序（prefLabel → notation → localName，同标签按 IRI）、18/22 缩进行与肘形边、deprecated 类、先遍历无父概念再遍历环上残留（修正「标签早于父的子概念被误当根」缺陷）、`skippedLinks`/`unresolvedParents` 计数、`MAX_TREE_CONCEPTS = 48` 与 caption 全量声明；词汇页插入 `<figure>` + `<figcaption>`；`vocabulary-svg.test.ts`。
3. **XTM 主题图**（`src/xtm-svg.ts`）：椭圆（640×420，中心 320/200，半径 232/156）排布主题、关联菱形在已解析玩家质心、玩家边 + 58% 角色标签、24 槽字面量单位圆、显示名回退 name→id→si→sl→`topic N`、三种引用解析与 `unresolvedRoles`、无玩家关联跳过、`MAX_MAP_TOPICS = 24`/`MAX_MAP_ASSOCIATIONS = 24`；主题图页插入 figure；`xtm-svg.test.ts`。
4. **SHACL 校验读取**（`src/validation.ts`）：`RDF_REGISTRY`（turtle/trig/ntriples/nquads/rdfxml/jsonld/rdfa）、`termText`（IRI/blank/literal/`xsd:string`/triple term）、`validationOf`（`shapes-not-a-graph`/`data-not-a-graph`）、`readValidation`（拒绝前缀 `shapes: `/`data: ` 带文件名、空白名/非字节抛错）、`focusCensus` 按码点排序、`ignored` 保留；`validation.test.ts`。
5. **校验视图与报告 SVG**（`src/validation-view.ts`、`src/validation-svg.ts`）：`validationComponent` 闭合树（格式、计数、conforms/结果徽章、未读谓词徽章、拒绝徽章；源文本不进树）；`validationReportSvg` 三列（focus 150 / `component · severity` 268 / shape 154）、按严重度着色保留 kernel verdict、0 结果 92 高、`MAX_REPORT_RESULTS = 20` 截断高 794 与 “showing the first N of M result(s)” 行；`validation-view.test.ts`、`validation-svg.test.ts`。
6. **页面与路由**：`renderValidationPage`/`renderValidationFormPage`、`GET/POST /validate`（multipart `shapes` + `data`，四种具名 400）、`POST /api/validate`、studio 导航；`validation-routes.test.ts`；`index.ts` 导出。
7. **验收行与门禁**：`U1` 15→16（`/validate` 200），`F1` 保持 42；普查基线记入 12 个新孤儿；`entry-guard` 按 1.08 规则重定 playground 根预算；`pnpm check` 全链、提交推送、Actions 与告警复核、`release:signal`；成本 ¥0。

**结果（第 204 轮完成）**：

- **三幅服务端 SVG 图**：SKOS 概念树（词汇页）、XTM 主题图（主题图页）、SHACL 报告（新校验页），共享 `svg.ts` 四原语与 WAI 无障碍框架；无脚本、无事件处理、无 `href`；同一读数字节确定（无 `Math.cos`）。
- **SHACL 校验**：`validationOf`/`readValidation`/`validationComponent`/`validationReportSvg`、`renderValidationPage`/`renderValidationFormPage`、`GET/POST /validate`、`POST /api/validate`、studio 导航；未读谓词显式列出，拒绝按名并带文件名。
- **测试**：`cortex-playground` 542 tests / 52 文件（新 7 测试文件 + 两视图测试扩展，50 新 tests；六个新模块 100×4）；全仓 7 包 12,318 tests / 667 文件；`cortex-io` 不变（118 源文件 / 1,108 tests / 76 文件）。
- **验收矩阵**：`U1`=16（16/16 页 200），`F1`=42；矩阵 49 行 = 43 pass / 3 aim / 2 accept / 1 unrun。
- **门禁**：`coverage:gate` 496 文件 × 4 维；导出普查 3,603 导出 / 2,115 有调用方 / 1,488 孤儿 / 34 组；`entry-guard` playground 根 48 文件 462,678 B ≤ 487 KiB；`install-smoke` 7 包 1,596 文件 / 6,350 KiB；`manual:check` 11 页 / 111 例 / 3 表；`docs:crosscheck` 84/85（1 skipped，411 文档）；整条 `pnpm check` exit 0；成本本轮 **¥0**，累计 **¥1090.109243**。

## 65. 第 205 轮计划（门户通用 chunk 检视器 + 可选 HTTP Basic 路由鉴权 + 门户验收行）

**研究结论（动手前核验）**：

- **通用 chunk 检视的先例**：**Unstructured**（`unstructured` / `unstructured-js-client`）的 `partition` 输出带 `metadata.page_number`/`coordinates`/`element_id` 的元素，是最接近的竞品形态，但它是服务端 API + 元素模型（Title/NarrativeText/Table 等），不是码点 span + `text === span` 的统一 chunk 契约；**Docling**（IBM DoclingDocument）给出 `prov`/`bbox` 结构元素，聚焦 PDF/DOCX；**Apache Tika** 输出 XHTML/纯文本；**LangChain / LlamaIndex** 的 chunk 是应用级切分（`page_content` + metadata），与源文档位置解耦；RDF 侧 RDF/JS、N3.js 解析器给四元组而非逐块码点 span；`file-type`/`chardet` 只做检测。本仓 42 个内置格式共用一套 `NormalisedChunk { id, kind, span, text, cells?, labels? }` 契约，一页即可检视任意格式，这是竞品没有的统一面。
- **鉴权先例**：OWASP 对 HTTP Basic 的建议是仅经 TLS、恒定时间比较、`401` 带 `WWW-Authenticate`；Jupyter Server 用 token + 表单 XSRF；Grafana 支持 Basic Auth 与 auth proxy。无脚本门户的表单提交只能由浏览器自动附带凭据，HTTP Basic 是唯一无需脚本或查询串令牌的机制（查询串会进历史/代理日志/`Referer`）。npm `basic-auth@2.0.1`、`express-basic-auth@1.2.1`、`http-auth@4.2.0` 是 Express 中间件或仅解析头，不提供恒定时间比较与「非回环无鉴权拒绝绑定」规则，自研约 60 行（`node:crypto` 已在 `./node` 入口使用），零新增运行时依赖。
- **设计要点**：chunk 检视器只投影 `cortex-io` 已发出的 chunk（不重写任何解码器）；labels/cells 在读入时按 key 排序，`previewChunkText` 按码点截断（不拆代理对）；页面 200 行上限并声明截断；chunk 文本只经 `escapeHtml` 输出、不进组件树。鉴权：`auth?: PortalAuth` 为可选门，所有路由统一 401；`startPlaygroundServer` 对非 `127.0.0.1`/`::1`/`localhost` 且无 `auth` 的主机在监听前抛错。

**计划**：

1. **chunks 模块**（`cortex-playground/src/chunks.ts`）：`readChunks`（全注册表 ingest，`{ ok, formatId, formatVersion, sourceHash, anchors, chunks, refusals }`）、`previewChunkText`、`chunksComponent`、`MAX_CHUNK_ROWS = 200`、`CHUNK_TEXT_PREVIEW = 160`；`chunks.test.ts`。
2. **页面与路由**：`renderChunksPage`（摘要 + 每行 id/kind/span/预览/labels/cells + 截断与三态）、`renderChunksFormPage`、`GET/POST /chunks`、`POST /api/chunks?name=`、studio 导航 `/chunks`；`chunks-view.test.ts`、`chunks-routes.test.ts`；`index.ts` 导出。
3. **鉴权模块**（`src/node/auth.ts`）：`PortalCredential`/`PortalAuth`/`DEFAULT_PORTAL_REALM`、`authorizePortal`（Basic 解析、SHA-256 + `timingSafeEqual` 全量比较）、`portalChallenge`（realm 清理 + UTF-8）、`assertPortalBinding`；`server.ts` 选项 `auth?`、全部路由前置 401、`startPlaygroundServer` 绑定校验；`node/index.ts` 导出；`auth.test.ts`。
4. **验收行与门禁**：`tools/portal-coverage.mjs` 加 `/chunks`，`U1` 16→17；导出普查基线记 4 个新孤儿；`entry-guard` 校验；`docs:crosscheck`、`pnpm check` 全链。
5. **文档与同步**：cortex README / playground README / DESIGN-INGESTION-AND-PLAYGROUND（路由表 + §7.24/7.25 + §25）；cortex-docs 本节、执行报告 §236.405、竞品附录 AO、SOTA §102、验证矩阵 §63；提交推送、Actions 复核、告警复核、`release:signal`。

**结果（第 205 轮完成）**：

- **通用 chunk 检视器**：任何 42 内置格式一个页面看全部 chunk（id/kind/span/文本预览/labels/cells）；排序在读入层完成；`MAX_CHUNK_ROWS = 200` 截断声明；拒绝/空/部分拒绝三态；路由 `GET/POST /chunks`、`POST /api/chunks?name=`（空白名 400）；studio 导航。
- **可选 HTTP Basic 鉴权**：`auth?: PortalAuth` 时全部路由前置 401 + `WWW-Authenticate: Basic realm="…", charset="UTF-8"`；常数时间摘要比较、不区分未知用户与错密码；非回环主机无 `auth` 拒绝绑定；loopback 默认仍开放。
- **测试与门禁**：`cortex-playground` 573 tests / 56 文件（31 新 tests；新 `chunks.ts`、`node/auth.ts` 100×4；包均值 99.96/99.88/100.00/100.00，54 文件）；全仓 7 包 12,349 tests / 671 文件；`coverage:gate` 498 文件 × 4 维；导出普查 3,621 导出 / 2,129 有调用方 / 1,492 孤儿 / 34 组；`entry-guard` playground 根 49 文件 473,625 B ≤ 487 KiB、`./node` 54 文件 515,080 B；`install-smoke` 7 包 1,596 文件 / 6,351 KiB；验收 `U1`=17、`F1`=42，矩阵 49 行 43/3/2/1；`release:signal` publishable YES；成本本轮 **¥0**，累计 **¥1090.109243**。

## 66. 第 206 轮计划（凭证作用域与租户标记贯穿读取 + 批量上传 + 请求限流 + 校验报告 JSON 下载）

**研究结论（动手前核验）**：

- **多租户/作用域先例**：JupyterHub（每用户独立 server + token）、Grafana（org 级别租户隔离 + 角色 Basic Auth/代理）、Apache Superset、Metabase 都以「凭证 → 身份（user/tenant/roles）」贯穿请求；本仓无脚本门户只有 HTTP Basic 一种浏览器自带凭证，故把 `scopes`（`read` = GET/HEAD、`write` = 其他方法）与 `tenant` 两个可选字段挂到既有 `PortalCredential` 上，`authenticatePortal` 解析 `PortalIdentity`，缺作用域返回 403，租户经 `portalTenant` 贯穿全部 17 个读取器直到 `SourceRef.tenant`——而不是让两个凭据共享字面量 `portal`。缺 `tenant` 时回退到用户名（默认隔离），缺 `scopes`/空列表回退到 `['read','write']`（兼容旧凭据）。
- **批量上传先例**：Unstructured 的 batch/ingest 管线、Docling 的目录批处理都是脚本侧批量 API，而非脚本化门户的一页多文件表单；本仓 `MAX_BATCH_FILES = 12`、每文件复用 `readUpload` 原样读数（拒绝仍具名），不合并/不转换/不分页，文件名为源文本不进组件树。
- **限流先例**：OWASP API Security Top 10（API4:2023 Unrestricted Resource Consumption）建议按客户端限额并给 `Retry-After`；nginx `limit_req` 用漏桶，npm `express-rate-limit@7`、`rate-limiter-flexible`、`bottleneck` 依赖 Express/定时器/外部存储，均不适用于零依赖 `node:http` + 无脚本门户。自研 `src/node/limits.ts` 固定窗口（按凭据 user 或 `anonymous` 分桶，`now` 可注入、无定时器），构造时校验正整数请求与正有限窗口，超限 429 + `Retry-After`。
- **报告下载**：SHACL 规范未规定报告序列化语法；竞品（Zazuko SHACL Playground、SHACL Play!/RDFShape）提供可下载报告。本仓 kernel 报告的 `sh:sourceShape`/`sh:resultPath` 是内部 key（`I<…>`/渲染路径），忠实 Turtle 报告需要 kernel 侧 terms 序列化器，本轮不猜测 display 串；先提供 `format=json` 下载（与 `/api/validate` 同一读数 + `tenant`），把 RDF 报告序列化留作 kernel 侧后续项。

**计划**：

1. **身份与作用域**（`src/node/auth.ts`）：`PortalScope`、`DEFAULT_PORTAL_SCOPES`、`PortalIdentity`、`PortalCredential.scopes?/tenant?`、`identityOf`（trim、remit 回退用户名、空 scopes 回退默认）、`authenticatePortal`（全量比较后返回身份）、`authorizePortal` 委托、`hasPortalScope`；`node/index.ts` 导出；`auth.test.ts` 扩展。
2. **租户贯穿**（`src/tenant.ts` + 5 个叶读取器 + 13 个格式读取器）：`PORTAL_TENANT`/`portalTenant`；`readUpload`/`readChunks`/`convertUpload`/`readValidation`/`readStructured` 与 13 个格式读取器增加可选 `tenant` 透传；接受态读数携带 `tenant`；server 全部路由传 `tenant`；`tenant.test.ts`。
3. **批量上传**（`src/batch.ts`）：`MAX_BATCH_FILES = 12`、`readBatch`、`batchComponent`；`renderBatchPage`/`renderBatchFormPage`、`GET/POST /batch`、`POST /api/batch`、studio 导航；四种具名 400；`batch.test.ts`、`batch-view.test.ts`、`batch-routes.test.ts`。
4. **请求限流**（`src/node/limits.ts`）：`createRateLimiter` 固定窗口 + 构造校验 + `Retry-After` 秒取整；`PlaygroundServerOptions.limits?`、全路由 429 门、按身份 user/anonymous 分桶；`limits.test.ts`。
5. **校验报告下载**：`POST /validate` 读取 multipart `format` 字段，`json` 返回 `validation-report.json` 附件；表单页 `Answer` 下拉；`validation-routes.test.ts` 扩展。
6. **验收与门禁**：`tools/portal-coverage.mjs` 加 `/batch`，`U1` 17→18；普查基线记 6 个新孤儿；`pnpm check` 全链、`release:signal`、提交推送、Actions 与告警复核；成本 **¥0**。

**结果（第 206 轮完成）**：

- **凭证作用域与租户标记**：`authenticatePortal` 返回 `{ user, tenant, scopes }`，缺作用域 403（`the credential lacks the "write" scope` / `"read"`），`portalTenant` 把凭证租户贯穿 17 个读取器到 `SourceRef.tenant`，五类接受态读数携带 `tenant`；无 gate 时租户为 `portal`。
- **批量上传**：`GET/POST /batch`、`POST /api/batch`，`MAX_BATCH_FILES = 12`，四种具名 400 + 非 multipart 400；页面摘要 + 每文件行（转义文件名、格式徽章、chunks/anchors、表形状、拒绝列表）。
- **请求限流**：`PlaygroundServerOptions.limits?` 固定窗口，429 + `Retry-After` + `{ error: 'rate limit exceeded' }`；有 gate 按 user、无 gate 按 `anonymous`。
- **校验报告下载**：`format=json` 返回 `Content-Disposition: attachment; filename="validation-report.json"` 的 `{ validation }`；表单页 `Answer` 下拉。
- **测试与门禁**：`cortex-playground` **599 tests / 61 文件**（29 新 tests；`tenant.ts`/`batch.ts`/`limits.ts`/`auth.ts`/`server.ts` 等全部 100×4；gated 包均值 99.96/99.88/100.00/100.00，57 文件）；全仓 7 包 **12,375 tests / 676 文件**；`coverage:gate` **501 文件 × 4 维**；导出普查 3,639 导出 / 2,141 有调用方 / 1,498 孤儿 / 34 组；`entry-guard` playground 根 51 文件 483,238 B ≤ 487 KiB、`./node` 57 文件 534,470 B；`install-smoke` 7 包 1,611 文件 / 6,378 KiB；验收 `U1`=18、`F1`=42，矩阵 49 行 43/3/2/1；`release:signal` publishable YES；成本本轮 **¥0**，累计 **¥1090.109243**。

## 67. 第 207 轮计划（租户级卡片/审批队列隔离 + kernel 侧 SHACL 报告 RDF 序列化器 + E0 离线 ¥0 MR 重排分析）

**研究结论（动手前核验）**：

- **报告序列化先例**：W3C SHACL 规范定义 `sh:ValidationReport`/`sh:ValidationResult` 词表但不规定序列化语法；Zazuko SHACL Playground、SHACL Play!/RDFShape、TopBraid SHACL 的报告下载是各自序列化，pySHACL 的报告是 Python 对象。本仓 R206 已指出 kernel 报告的 `sh:sourceShape`/`sh:resultPath` 是内部 key（`I<…>`/渲染路径），忠实 Turtle 必须由 kernel 侧把 term key 与渲染路径还原为 RDF terms；因此新增 `reportQuads(report)` 作为 `projectReport` 的逆映射：内容寻址空白节点 + `canonicalQuads` 排序，`focusCensus` 不写（门户读数）。
- **租户隔离先例**：JupyterHub 每用户独立 server、Grafana org 级隔离、Superset 行级过滤、Metabase 用户组——都依赖服务端存储或 IdP。本仓审批队列与卡片是单进程 JSON 文件，最省的隔离是文件级：`tenantFile(file, tenant)` 把非 `portal` 租户映射到 `${file}.${base64url(tenant)}.json`（单射、无路径分隔符、不依赖宿主大小写折叠），`QueueStore`/`CardStore` 的 `forTenant(tenant)` 复用既有读写器。
- **E0 离线分析**：`rerank-stage.json` 确认段 `rowVerdict: fail`、`agreement.decision` 明确未采纳重排（MR 效应 0.5–3 落在 spread 2.5 内）；`mr-failure-mechanisms.json` 显示 19 题 MR 失败中 15 题金标轮次全量在上下文、15 题是计数形态（under 8 / over 6 / decline 4 / other 1）——瓶颈在读后聚合而非检索排序，故不付费跑更多重排重复，付费臂预注册留给确定性计数/聚合守卫。

**计划**：

1. **kernel `reportQuads`**（`cortex-core/src/ontology/report-rdf.ts`）：报告节点与结果节点内容寻址、`sh:conforms`/`sh:conformanceDisallows`/`sh:focusNode`/`sh:resultPath`（`tokenizePath`/`parsePathAt`/`pathQuads` 七形式）/`sh:value`/`sh:resultSeverity`/`sh:sourceConstraintComponent`/`sh:sourceShape`/`sh:resultMessage`、`canonicalQuads`；`ontology/index.ts` 导出；`ontology-report-rdf.test.ts`。
2. **门户报告下载**（`src/validation.ts`）：`VALIDATION_REPORT_FORMATS`/`ValidationReportFormat`/`ValidationReportExport`、`validationRun`/`decodePair`/`assertReportFormat`/`validationReportOf`/`readValidationReport`；`POST /validate` 支持 `format=turtle|jsonld`（附件头 + `x-cortex-export-format` + 422）；表单 `Answer` 下拉；`index.ts` 导出。
3. **租户级存储隔离**（`src/node/tenant-file.ts`）：`tenantFile`、`QueueStore.forTenant`/`CardStore.forTenant`、server 每请求 `forTenant`；`tenant-isolation.test.ts`。
4. **E0 离线 ¥0 分析**：`docs/ANALYSIS-E0-MR-RERANK-OFFLINE.md`（重排确认读数、MR 失败机制、不付费决策与预注册方向）。
5. **验收与门禁**：导出普查基线记 4 个新孤儿；`entry-guard`/`install-smoke`/`coverage:gate`/`pnpm check`/`release:signal`；文档同步；提交推送、Actions 与告警复核；成本 **¥0**。

**结果（第 207 轮完成）**：

- **kernel 报告序列化器**：`reportQuads(report)` 写 `sh:ValidationReport`（`rdf:type`、`sh:conforms`、可选 `sh:conformanceDisallows`）与每条结果一个内容寻址空白节点（`sh:focusNode`、可选 `sh:resultPath`（谓词/`inverse`/`zeroOrMore`/`oneOrMore`/`zeroOrOne`/`sequence`/`alternative` 七形式）、可选 `sh:value`、`sh:resultSeverity`、`sh:sourceConstraintComponent`、`sh:sourceShape`、可选 `sh:resultMessage`），`canonicalQuads` 排序；非法路径与非 term key 抛具名错误；`focusCensus` 不写。
- **报告下载**：`POST /validate` 的 `format=turtle`/`jsonld` 经 `reportQuads` + `exportKnowledge` 输出 `validation-report.ttl`/`validation-report.jsonld`（附件头 + `x-cortex-export-format`），拒绝 422；表单 `Answer` 下拉四选。
- **租户级存储隔离**：`tenantFile` + `forTenant`，卡片与审批队列按租户分文件，跨租户决定 404（`tenant-isolation.test.ts`）。
- **E0 离线分析**：重排确认 `rowVerdict: fail`（MR pooled Δ 1.75、spread 2.5，未采纳）；MR 失败 19 题中 15 题金标全量在上下文、15 题计数形态（under 8/over 6/decline 4/other 1）→ 不付费，付费臂预注册给确定性计数/聚合守卫（≤¥50、C1≤6,000、两次失败即停）。
- **测试与门禁**：`cortex-core` 2,740 tests / 115 文件（`report-rdf.ts` 100×4）；`cortex-playground` 608 tests / 62 文件（16 新 tests 含 core 7；包均值 100.00/99.95/100.00/100.00）；`cortex-io` 1,108 tests / 76 文件不变；全仓 7 包 12,391 tests / 678 文件；`coverage:gate` 503 文件 × 4 维；导出普查 3,646 导出 / 2,145 有调用方 / 1,501 孤儿 / 34 组；`entry-guard` playground 根 51 文件 488,079 B ≤ 487 KiB、`./node` 58 文件 542,305 B；`install-smoke` 7 包 1,617 文件 / 6,393 KiB；`release:signal` publishable YES；成本本轮 **¥0**，累计 **¥1090.109243**。

## 68. 第 208 轮计划（门户无状态图编辑器 + E0 方向复核与纠偏）

**研究结论（动手前核验）**：

- **图编辑先例**：本仓门户无脚本（拒绝型 CSP、无外部资源），因此编辑器不能依赖浏览器端状态。JupyterLab/Protégé/TopBraid 的图编辑器都依赖脚本与持久化会话；本仓沿用 R203–R207 的「表单携带数据」模式：把图以 N-Triples 放在隐藏字段 `graph` 里往返，页面给出编号行的复选框与 `add` 文本域，服务端只做纯函数变换（`canonicalQuads` 规范化、`parseNTriples` 解析新增、`quadKey` 集合差求 diff），任何一步都可离线重放、字节确定。
- **N-Triples 作为新增语法**：kernel 已导出 `parseNTriples`/`serializeNTriples`（规范排序、跳过空行与注释、`NTriplesError` 带行号），它也是 Turtle 的严格子集；把新增行限定为 N-Triples，避免 `@prefix` 跨请求状态与 Turtle 语法的歧义，坏行给出 `add-triple-invalid` 具名拒绝而不是静默空解析。
- **E0 方向复核（规则 9）**：`mr-plan-refuted.md` 已对「确定性计数/聚合守卫」做逐题模拟并证伪（COUNT −14、SUM −28）；上一轮 E0 分析把它列为候选是误读，本轮先在 `ANALYSIS-E0-MR-RERANK-OFFLINE.md` 更正，付费臂预算不投给被证伪方向。

**计划**：

1. **图编辑模块**（`src/graph-edit.ts`）：`MAX_GRAPH_ROWS = 200`、`graphEditOf`/`graphEditTextOf`/`readGraphEdit`、`graphEditComponent`、类型 `GraphEditUpload`/`GraphEditInput`/`GraphEdits`/`GraphEditTriple`/`GraphEditRow`/`GraphEditReading`；拒绝 `graph-not-a-graph`、`row-out-of-range`、`add-triple-invalid`、`graph-invalid`。
2. **页面与路由**：`renderGraphEditPage`（摘要、Removed/Added 列表、编号行复选框、`add` 文本域、隐藏 `graph` 载体、`format` 选择）、`renderGraphEditFormPage`、studio 导航；`GET/POST /graph-edit`、`POST /api/graph-edit`；`format=turtle` 附件 `graph-edit.ttl`（422 拒绝）；表单读取器六类具名 400。
3. **验收与门禁**：`tools/portal-coverage.mjs` 加 `/graph-edit`，`U1` 18→19；导出普查基线记 3 个新孤儿（`termText` 退役）；`entry-guard` 预算按 1.08 规则重定 531 KiB；`pnpm check`/`release:signal`；文档同步；提交推送、Actions 与告警复核；成本 **¥0**。

**结果（第 208 轮完成）**：

- **无状态图编辑器**：`readGraphEdit` 解码七种 RDF 语法上传 → `canonicalQuads` → 校验 1-based `remove` 行 → `parseNTriples` 解析 `add` → 输出 `{ tenant, fileName, formatId, before, after, unchanged, removed, added, rows, resultText }`；`graphEditTextOf` 处理页面回传的 N-Triples 载体；`graphEditComponent` 闭合摘要（不含三元组文本）。
- **页面与路由**：`renderGraphEditPage`（编号行复选框 + `add` + 隐藏 `graph` + `Answer` 四选两项）、`renderGraphEditFormPage`、studio 导航 `/graph-edit`；`GET/POST /graph-edit`、`POST /api/graph-edit`（`{ edit }`）；`format=turtle` → `graph-edit.ttl`（`text/turtle`、附件头、`x-cortex-export-format`），拒绝 422；六类具名 400。
- **E0 纠偏**：`ANALYSIS-E0-MR-RERANK-OFFLINE.md` 记录确定性计数/聚合已被 `mr-plan-refuted.md` 证伪（COUNT −14、SUM −28），不预注册、不付费；残余是 Step 1 语义枚举。
- **测试与门禁**：`cortex-playground` **630 tests / 64 文件**（新 `graph-edit.test.ts` 13 + `graph-edit-routes.test.ts` 9；`graph-edit.ts`/`server.ts` 100×4；包均值 100.00/99.95/100.00/100.00）；`cortex-core` 2,740 tests / 115 文件（不变）；`cortex-io` 1,108 tests / 76 文件（不变）；全仓 7 包 **12,413 tests / 680 文件**；`coverage:gate` **504 文件 × 4 维**；导出普查 3,659 导出 / 2,156 有调用方 / 1,503 孤儿 / 34 组（`termText` 退役）；`entry-guard` playground 根 52 文件 504,125 B ≤ 531 KiB、`./node` 59 文件 562,424 B；`install-smoke` 7 包 1,620 文件 / 6,406 KiB（playground 186 / 407 KiB）；`U1` 19/19 页 200、`F1` 42；`release:signal` publishable YES；成本本轮 **¥0**，累计 **¥1090.109243**。

## 69. 第 209 轮计划（host 注入 LLM 提议端口 + 引用核验提议簿 + 人工批准/拒绝页）

**研究结论（动手前核验）**：

- **HITL 先例**：**LangGraph** 的 `interrupt()` 在人审批节点暂停图，靠 checkpointer 持久化状态后再用 `Command(resume=…)` 恢复（四种模式：批准/拒绝、审阅编辑状态、审阅工具调用、收集输入）；**Vercel AI SDK** 用工具的 `needsApproval: true` 让调用进入 `approval-requested` 状态，前端 `addToolApprovalResponse({ id, approved })` 后服务端才执行；**AG-UI** 的 interrupt/resume 事件本仓 R204–R206 已实现并在 `POST /api/approvals` 使用。共性：**「提议」与「决定」分离成两个可持久化的值，决定幂等可重放**。本仓沿同一形状但不引 SDK：端口是一个纯函数类型 `LlmProposer`，由宿主注入 server options；提议是值（`Proposal`），决定是纯转移（`decideProposal`），队列用既有 `enqueueApproval`/`resolveApproval` 记录。
- **引用核验先例**：带引用的问答系统（Perplexity、Bing Chat 式）把「模型自报引用」当作可伪造输入；本仓把校验放在门户侧：`proposalOf` 只接受在「实际交给提议者的 passage id」集合内的引用（`unknown-citation` 拒绝），无引用拒绝为 `uncited`，空/非串答复拒绝为 `bad-reply`。
- **为什么不引 SDK**：本仓无 SDK 依赖、无 provider 锁定（读者层 DeepSeek 由宿主注入），端口是一行函数类型；引入 LangGraph/AI SDK 会绑定运行时与前端框架，与本仓「无脚本门户 + host-injectable 端口」相悖。零新增运行时依赖。

**计划**：

1. **提议模块**（`packages/cortex-playground/src/proposal.ts`）：`LlmProposer`/`ProposalRequest`/`ProposalReply` 端口类型；`proposalId`/`proposalDigest`；`proposalOf`（引用核验、去重、内容寻址 id）；`decideProposal`/`decideProposalBook`（replay / conflict）；`proposalCard`（批准后写入的记忆卡片）；`putProposal`；`serialiseProposalBook`/`parseProposalBook`（派生 id 校验）；`proposalComponent` 闭合摘要。
2. **存储**：`src/node/proposal-store.ts` 的 `openProposalFile`（租户分文件，复用 `tenantFile`/`writeTextAtomic`）。
3. **门户与路由**：`renderProposalsPage`；server options 加 `proposals`/`proposer`；`GET`/`POST /proposals`、`POST /proposals/<id>/decisions`、`GET`/`POST /api/proposals`、`POST /api/proposals/<id>/decisions`；studio 导航 `/proposals`；表单读取器全部具名 400；503（无 proposer）、422（上传/无命中/答复被拒）、502（proposer 抛错）、409（id 冲突、队列拒绝、卡片拒绝）、404（未知提议）。
4. **验收与门禁**：`tools/portal-coverage.mjs` 加 `/proposals` 并配置提议存储，`U1` 19→20；`docs/ACCEPTANCE-MATRIX.md` 同步；导出普查基线记 15 个新孤儿；`entry-guard`/`install-smoke`/`coverage:gate`/`pnpm check`/`release:signal`；文档同步；提交推送、Actions 与告警复核；成本 **¥0**。

**结果（第 209 轮完成）**：

- **提议模块**：`proposalOf` 三类具名拒绝（`bad-reply`/`uncited`/`unknown-citation`）；`proposalId` 由 question+answer 的 canonical JSON 摘要派生 16 hex；`decideProposal`/`decideProposalBook` 同向 replay、反向 `decision-conflict`；`proposalCard` 写 `Q: …\nA: …` + `proposal`/`cited:<id>` 标签；`parseProposalBook` 校验派生 id；`proposalComponent` 计数 + 每提议一徽章、不含文本。
- **路由与页面**：`POST /proposals` 上传→`readChunks`→位置 id passage→`askKnowledge` 排序→只把命中交给 proposer→`proposalOf`→`putProposal`→`enqueueApproval`（interruptId=提议 id、changeSetHash=`proposalDigest`）；决定先算齐三项转移再写（提议、队列、批准时的卡片）；`GET /proposals` 无 proposer 时显示说明、有则显示提问表单。
- **测试与门禁**：`cortex-playground` **659 tests / 67 文件**（新 `proposal.test.ts` 15 + `proposal-routes.test.ts` 11 + `proposal-store.test.ts` 3；`proposal.ts`/`proposal-store.ts`/`server.ts` 100×4）；全仓 7 包 **12,442 tests / 683 文件**；`U1`=20（20/20 页 200）、`F1`=42；矩阵 49 行 43/3/2/1；成本本轮 **¥0**，累计 **¥1090.109243**。

## 70. 第 210 轮计划（决定作用域 + 审阅-编辑后批准 + 宿主注入限流端口）

**研究结论（动手前核验）**：

- **审批权与上传权分离**：NIST SP 800-53 AC-5（Separation of Duties）与 OWASP ASVS 的授权条目把「审批/复核」视为独立于「提交/写入」的权限；Grafana、Superset、JupyterHub 的角色/权限模型同样把编辑与审批拆开。本仓 R206 的 `read`/`write` 二分让能上传的凭据自动能批准提议，违背分离职责；新增 `decide` 作用域，只覆盖三条决定路由（`POST /api/approvals/<id>/decisions`、`POST /proposals/<id>/decisions`、`POST /api/proposals/<id>/decisions`），不带 scopes 的凭据默认仍含全部三个。
- **审阅-编辑后批准**：LangGraph HITL 的「审阅编辑状态」模式、GitHub「suggest changes + approve」与文档评审的 track-changes 形状一致——编辑是决定的附件，须记录编辑者、时间与摘要并保留原文。本仓把编辑放进决定转移（原子），不引入「已编辑未决定」中间态；引用仍须落在 `offered` 证据集内（`proposalOf` 保存 `offered`，提议簿版本 1→2）；提议 id 与 `proposalDigest`（队列 `changeSetHash` 所签的「被问的变更集」）保持原值，编辑另记 `amendment.digest`；重放须重复同一生效内容，另行答复为 `decision-conflict`。
- **跨进程限流**：单进程固定窗口在多进程部署下各自计数；门户不内建共享后端，给 server options 增加宿主注入端口 `limiter: RateLimiter`（与 `LlmProposer` 同一注入原则），由宿主接 Redis / 共享存储；零依赖。
- **为什么不做批量转换/校验**：按规则 7 优先治理与 HITL 深度（发布前的权限闭环与规则 12 的审阅-编辑体验），批量切片需要独立的路由与页面族，推迟。

**计划**：

1. **作用域**（`src/node/auth.ts`）：`PortalScope` 增 `decide`；`DEFAULT_PORTAL_SCOPES` 为 `['read','write','decide']`；server 按路径判定路由所需作用域（决定路由需 `decide`，其余非 GET 需 `write`）。
2. **提议编辑**（`src/proposal.ts`）：`Proposal.offered`、`ProposalAmendment`、`ProposalEdit`、`amendmentDigest`、`effectiveAnswer`/`effectiveCitations`；`decideProposal(..., edit?)` 校验编辑形状（`bad-field`）、非空引用（`uncited`）、引用属 `offered`（`unknown-citation`）、拒绝带编辑的 deny（`bad-field`）；`proposalCard` 用生效文本并加 `amended` 标签；`proposalComponent` 加 `amended` 计数；`PROPOSAL_BOOK_VERSION` 1→2，`parseProposalBook` 校验 `offered` 与 `amendment`（仅 approved、摘要、重复引用、与原文相同拒绝）。
3. **页面与路由**（`src/portal.ts`、`src/node/server.ts`）：`renderProposalsPage(book, hasProposer, canDecide = true)` 按 `decide` 权限显示表单或说明；表单预填 `answer` 文本域与 `citations` 输入，读回后建 edit；JSON 端点读取 `answer`/`citations`；`decide` 把 `bad-field` 映 400、未知 404、其余 409。
4. **限流端口**：`PlaygroundServerOptions.limiter` 替换 `limits` 构造的进程内限流器。
5. **验收与门禁**：补测 `proposal.test.ts`/`proposal-routes.test.ts`/`auth.test.ts`/`limits.test.ts` 至新模块 100×4；`U1`=20、`F1`=42 不变；普查基线记 3 个新孤儿；`entry-guard`/`install-smoke`/`coverage:gate`/`pnpm check`/`release:signal`；两仓文档同步；Lambertyan 提交推送、Actions 与告警复核；成本 **¥0**。

**结果（第 210 轮完成）**：

- **作用域**：`decide` 落地，决定路由 403 具名 `the credential lacks the "decide" scope`；`GET /proposals` 仍只读，无 `decide` 时页面显示 `Recording a decision needs the "decide" scope.` 不渲染决定表单；`decide` 不蕴含 `write`。
- **审阅-编辑**：表单与 JSON 两路编辑、部分编辑（仅 answer 或仅 citations）、同内容编辑视为无编辑、重复编辑重放、另答冲突、解析器对 `offered`/`amendment` 的 13 类新具名错误；卡片写生效文本与 `amended` 标签，队列 `changeSetHash` 仍为原提议摘要。
- **测试与门禁**：`cortex-playground` **676 tests / 67 文件**（`proposal.test.ts` 15→24、`proposal-routes.test.ts` 11→17、`auth.test.ts` +1、`limits.test.ts` +1；`proposal.ts`/`server.ts`/`auth.ts`/`limits.ts` 100×4）；全仓 **12,459 tests / 683 文件**；`U1`=20、`F1`=42；矩阵 49 行 43/3/2/1；导出普查 3,694 导出 / 2,176 有调用方 / 1,518 孤儿 / 34 组；`entry-guard` playground 根 53 文件 539,681 B ≤ 531 KiB、`./node` 61 文件 613,994 B；`install-smoke` 7 包 1,626 文件 / 6,440 KiB（playground 192 / 441 KiB）；成本本轮 **¥0**，累计 **¥1090.109243**。

## 71. 第 211 轮计划（批量转换 + 批量校验：门户批量切片）

**研究结论（动手前核验）**：

- **批量转换**：Jena `riot --output`、RDF4J `rdfconv`、`pandoc`、`csvkit`、DataFire 这类 CLI/服务都把「一个目录 → 一个目标格式」当作一等操作；本仓 R206 的 `/batch` 只回答「哪些文件能解码」，`/convert` 一次只转一个文件，目录场景要在页面上重复提交 N 次。门户的正确形状是复用同一条 `convertUpload` + `exportKnowledge` 路径，逐文件给出产物或具名拒绝，并在一次请求内给出汇总与字节数；页面用 `<details>` 展示带截断说明的预览，JSON 路由返回全文。`batchConvert` 逐文件复用同一格式与变体（一次解析、一次校验），文件转成表而目标要图时给 `input-kind` 具名拒绝而不是猜测。
- **批量校验**：W3C SHACL 的常见工作流是「一套 shapes + 目录数据」，pySHACL、Jena `shacl` CLI 都支持多数据输入；本仓 `/validate` 只接受一对文件。`readValidationBatch` 把 shapes 图解码并读取一次，每个数据文件各自解码，`runBatchValidation` 复用与 `validationRun` 相同的 `foldGraph`（`shapes-not-a-graph` / `data-not-a-graph` 语义不变）；数据级失败保留为一条拒绝项而不是整批失败，shapes 级失败才整批失败。纯函数 `validationBatchOf` 让手造输入可测 fold 分支（与 `validationOf` 同一位置）。
- **为什么不做 zip 打包 / 合并报告**：zip 需引入归档依赖或手写归档器，违背门户零依赖原则；把多份 SHACL 报告合并为一张图需要定义命名图与空白节点重标号语义，易把「每文件独立结论」混成一张含糊报告。本轮页面给出逐文件产物（截断预览）与 JSON 全文，报告合并与归档留待后续轮次。
- **为什么不做 AG-UI resume amendment**：把 `answer`/`citations` 塞进 AG-UI 的 `resume` payload 既要扩 `APPROVAL_RESPONSE_SCHEMA` 又要与提议簿的 `amendment` 语义对齐，属于协议面改动，推迟到批量切片落地之后。

**计划**：

1. **批量转换**（`src/batch.ts`）：`batchConvert(files, format, { variant?, tenant? })` 复用 `convertUpload` + `exportKnowledge`，一次校验格式/变体（未知格式、未声明变体、空批、超 `MAX_BATCH_FILES` 抛错），逐文件返回 `BatchConvertFile`（产物文本/扩展名/媒体类型/变体/源与目标格式/字节数，或转换器拒绝）与 `input-kind` 拒绝；汇总 `converted`/`refused`/`bytes`；`batchConvertComponent` 闭合摘要（`file N: 源 → 目标` 徽章）。
2. **批量校验**（`src/validation.ts`、`src/validation-view.ts`）：抽出 `foldGraph` 供 `validationRun` 与批量复用；`runBatchValidation` + `validationBatchOf`（纯） + `readValidationBatch`（解码，shapes 一次、数据逐个，数据级拒绝保留、shapes 级拒绝整批失败）；`BatchValidationFile`/`BatchValidationReading` 汇总 `conformed`/`refused`/`results`、每文件排序 `focusCensus`；`batchValidationComponent`。
3. **页面与路由**（`src/portal.ts`、`src/studio.ts`、`src/node/server.ts`）：`renderBatchConvertPage`（`MAX_CONVERT_PREVIEW = 2000` 截断预览）/`renderBatchValidationPage`；`renderBatchConvertFormPage`（`format` 选择来自 `exportMetadata()`）/`renderBatchValidationFormPage`；studio 导航与 `/batch` 页均加链接；`readBatchConvertForm`/`readBatchValidationForm` 具名 400；路由 `GET`/`POST /batch-convert`、`GET`/`POST /batch-validate`、`POST /api/batch-convert`、`POST /api/batch-validate`。
4. **验收与门禁**：补测至新模块 100×4；`U1` 20→22（`/batch-convert`、`/batch-validate` 加入 `tools/portal-coverage.mjs`），`F1`=42 不变；普查基线记 1 个新孤儿（`validationBatchOf`）；`entry-guard` 按 1.08 规则重定 592 KiB；`install-smoke`/`coverage:gate`/`pnpm check`/`release:signal`；两仓文档同步；Lambertyan 提交推送、Actions 与告警复核；成本 **¥0**。

**结果（第 211 轮完成）**：

- **批量转换**：`batchConvert`/`batchConvertComponent` 落地，`converted`/`refused`/`bytes` 汇总、`input-kind` 拒绝、空批/超限/未知格式/未知变体抛错；页面每文件预览 2,000 字符截断并注明；JSON 路由返回全文。
- **批量校验**：`foldGraph` 共享、`runBatchValidation`/`validationBatchOf`/`readValidationBatch` 落地；shapes 一次解码读取，数据级拒绝保留为条目，shapes 级失败整批拒绝；每文件 `conforms`/`results`/排序 `focusCensus` 与汇总 `conformed`/`refused`/`results`。
- **测试与门禁**：`cortex-playground` **705 tests / 67 文件**（`batch.test.ts` +5、`batch-view.test.ts` +4、`batch-routes.test.ts` +4、`validation.test.ts` +6、`validation-view.test.ts` +5、`validation-routes.test.ts` +5；`batch.ts`/`validation.ts`/`validation-view.ts`/`studio.ts`/`server.ts` 100×4）；全仓 **12,488 tests / 683 文件**；`U1`=22（22/22 页 200）、`F1`=42；矩阵 49 行 43/3/2/1；导出普查 3,707 导出 / 2,190 有调用方 / 1,517 孤儿 / 34 组；`entry-guard` playground 根 53 文件 562,384 B ≤ 592 KiB、`./node` 61 文件 642,234 B；`install-smoke` 7 包 1,626 文件 / 6,455 KiB（playground 192 / 456 KiB）；成本本轮 **¥0**，累计 **¥1090.109243**。

## 72. 第 212 轮计划（AG-UI approve-with-edits amendment + 提议过期语义 + 审批决定路由委托）

**研究结论（动手前核验）**：

- **AG-UI 1.0 Interrupts 规范**：一次被中断的 run 以 `RUN_FINISHED { outcome: { type: "interrupt", interrupts: [...] } }` 结束，每个 interrupt 可带 `responseSchema` 约束后续 `resume.payload`；resume 条目为 `{ interruptId, status: "resolved" | "cancelled", payload? }`。规范把 `responseSchema` 当作 payload 校验器，**approve-with-edits 是官方模式之一**：「拒绝」表达在 payload 内容里（`approved: false`），编辑与批准同 payload 携带；同一 `(threadId, interruptId, status, payload)` 幂等、有未决 interrupt 时新输入必须带 resume、过期应产生 RunError 而不是静默。本仓 R210 已把 `APPROVAL_RESPONSE_SCHEMA` 定为 `{ approved: boolean }` 封闭对象，本轮在 `properties` 里加**可选** `amendment`（`answer`/`citations`，`additionalProperties: false`），不列入 `required`，旧客户端与旧流字节不变。
- **LangGraph HITL**：`interrupt()` + `Command(resume=...)` 的恢复值是 `{"type":"accept"}` / `{"type":"edit","args":{...}}` / `{"type":"response",...}`；`human_review` 动作 `continue` / `update` / `feedback` —— 「批准并修改内容」是恢复载荷的一部分，与本仓 `amendment` 契约同形。因此形状校验放在协议层（`agui.ts`），内容校验（`offered` 集合、`uncited`、拒绝不得带编辑）留在提议簿层（`proposal.ts`），两层不混。
- **过期语义**：审批队列的 ask 早就带可选 `expiresAt` 并由 `validateResume` 强制执行（过期 → RunError）；提议簿 R209/R210 没有过期概念，页面可以永远决定一条早已无效的提议。本仓把同一个 `expiresAt` 从 ask 传到 proposal（`Proposal.expiresAt`，ISO-8601），过期判定以提议簿的 `at` 为准（`decideProposal` 在重放分支之后、写 amendment 之前检查 `Date.parse(at) >= Date.parse(expiresAt)` → `expired`），使「已记录的决定」可重放、「未决的决定」逾期拒绝；宿主只给一个 `proposalTtlMs`，由服务器同时盖在提议和 ask 上，避免两处时间源漂移。
- **不做的事**：不做多次编辑历史（一次批准一个不可变 amendment，与 R210 的 `amendmentDigest` 不变）；不把过期做成逐提议请求参数（一个 TTL 足够本轮闭环）；不在协议层签名或发事件（既有边界）。

**计划**：

1. **协议层**（`src/agui.ts`）：`ResumeAmendment = { answer?: string; citations?: readonly string[] }`；`ResolvedResume` 的 resolved 分支增可选 `amendment`；`APPROVAL_RESPONSE_SCHEMA` 加可选 `amendment` 对象；`readAmendment` 做形状校验（非对象、未知字段、两字段皆缺、空 answer、非数组 citations、空 citation）并统一报 `bad-amendment`；`validateResume` 在 `approved !== true` 且带 `amendment` 时拒为 `bad-amendment`（`a denial cannot carry an amendment`）；导出 `resumeAmendment(entry)` 与 `ResumeAmendment` 类型。
2. **提议簿**（`src/proposal.ts`）：`Proposal.expiresAt?`、`PROPOSAL_BOOK_VERSION` 2→3、`ProposalProblemKind` 增 `expired`；`proposalOf(..., { expiresAt })` 拒不可解析的 instant；`decideProposal` 逾期拒 `expired`（在重放分支后）；`withoutExpiry` 用于 `putProposal` 的重放比较（只改过期时间的重问重放首次入册并保留首次 instant）；`parseProposal` 校验 `expiresAt` 为可解析 instant。
3. **页面与服务器**（`src/portal.ts`、`src/node/server.ts`）：`renderProposalsPage(book, hasProposer, canDecide, nowIso)` 与 `proposalItem` 显示 `Expires at …`，过期加 `— expired` 并把决定表单替换为说明；`PlaygroundServerOptions.proposalTtlMs`（正有限毫秒，构造时校验）给 `propose` 的 `proposalOf` 与 `enqueueApproval` 同盖 `expiresAt`；`decide` 的 `expired` 映射 410；`/api/approvals/<id>/decisions` 对提议绑定的条目（`threadId === "proposal:" + interruptId` 且配置了提议簿与卡片库）先以 `validateResume` 针对待决 ask 校验（`expired`→410，其余→400 `resume refused: <kind>: <detail>`），再以 `resumeAmendment` 取编辑并委托 `decide`，resumed 事件流的 `STATE_SNAPSHOT` 回显 `amendment`；非绑定的审批带 amendment → 409 `amendment refused: the approval is not bound to a proposal`，原 `resolveApproval` 路径字节不变。
4. **测试与门禁**：`agui.test.ts` 16→19、`proposal.test.ts` 23→29、`proposal-routes.test.ts` 17→24；`agui.ts`/`proposal.ts`/`server.ts` 100×4；普查基线 `playground-surface` rationale 追加 round 212 并同步 JSON 后重建（1 个新孤儿 `ResumeAmendment`）；`pnpm check` 全绿、`release:signal`、两仓文档同步、Lambertyan 提交推送、Actions 与告警复核；成本 **¥0**。

**结果（第 212 轮完成）**：

- **协议层**：`ResumeAmendment`/`resumeAmendment`/`readAmendment`/`bad-amendment` 落地，拒绝带编辑具名拒绝；`APPROVAL_RESPONSE_SCHEMA` 增可选 `amendment` 且不要求它。
- **提议簿**：`expiresAt`、`expired`、`PROPOSAL_BOOK_VERSION` 3、`withoutExpiry` 重放比较落地；已决定提议重放不受过期限制，逾期决定被拒。
- **页面与路由**：`proposalTtlMs` 同时盖在提议与 ask；页面显示过期并撤表单；`/api/approvals/<id>/decisions` 对提议绑定条目委托 `decide` 并回显 `amendment`，非绑定条目带编辑 409。
- **测试与门禁**：`cortex-playground` **721 tests / 67 文件**（`agui.test.ts` +3、`proposal.test.ts` +6、`proposal-routes.test.ts` +7；`agui.ts`/`proposal.ts`/`server.ts` 100×4；`portal.ts` 99.46/99.31/98.87/99.41）；全仓 **12,504 tests / 683 文件**；`coverage:gate` 506 文件 × 4 维（playground 61 文件 stat 99.90 / bran 99.80 / func 99.78 / line 99.92）；`U1`=22、`F1`=42、矩阵 49 行 43/3/2/1；导出普查 3,709 导出 / 2,193 有调用方 / 1,516 孤儿 / 34 组；`entry-guard` playground 根 53 文件 569,465 B ≤ 592 KiB、`./node` 61 文件 652,820 B；`install-smoke` 7 包 1,626 文件 / 6,463 KiB（playground 192 / 464 KiB）；`docs:crosscheck` 84/85（1 skipped、412 文档）；`pnpm check` exit 0；成本本轮 **¥0**，累计 **¥1090.109243**。

## 73. 第 213 轮计划（cortex-io 竞品全量套件交叉验收：Jena/RDF4J/rdflib/pySHACL + 批量转换 ZIP 归档）

**研究结论（动手前核验）**：

- **W3C RDF 1.1 测试套件**（`rdf-tests`，五语法 manifest）：Turtle 313、N-Triples 70、N-Quads 87、TriG 357、RDF/XML 166，共 **993 用例**，按 `mf:positiveEntailmentTest`（正例）、`mf:NegativeEntailmentTest`（负例）、`mf:PositiveEntailmentTest` 伴 eval 期望（eval 例按「可解码」口径判定）划分；用例与源文件路径由 manifest 的 `mf:action`/`mf:result` 给出。本仓 `tools/w3c-rdf-suite.py` 已用同一语料，因此缓存与定位逻辑复用。
- **SHACL 测试套件**（`data-shapes`）：Core 1.0 **98 例**、1.2 **173 例**；manifest 以 `shacl-test#dataGraph` / `shacl-test#shapesGraph` 指向数据图与形状图（不少用例自包含，`qualified-001` 等分离为 `-data.ttl`/`-shapes.ttl`）。1.2 语料使用 RDF 1.2 的 triple-term Turtle 语法（`{| … |}`），rdflib 无法解析，解析路径改用夹具 `nt/<id>.nt` 文本正则定位图 IRI。
- **四家竞品的行为特征（逐一实测）**：
  - **Apache Jena 6.4.0**（JDK 21，RIOT + `ShaclValidator`）：`ErrorHandlerFactory.errorHandlerStd` 下 Turtle 307/313、TriG 348/357、RDF/XML 157/166、N-Triples 66/70、N-Quads 82/87；负例偏宽松（接受 `turtle-syntax-bad-uri-escape-01..04`、`struct-08`、`struct-11`、RDF/XML `rdfms-*-error*` 等），严格误差处理器会把带 U+FFFD 的合法前缀用例与部分 RDF/XML eval 例误判为错，故统一取标准处理器；SHACL Core 1.0 98/98、1.2 149/173。
  - **Eclipse RDF4J 5.3.3**（Rio）：N-Triples 70/70、N-Quads 87/87、RDF/XML 166/166 与套件零分歧；Turtle 297/313、TriG 340/357 的负例偏宽松。
  - **rdflib 7.6.0**：最宽松（Turtle 274/313、TriG 309/357、N-Triples 60/70、N-Quads 78/87，RDF/XML 166/166），但对合法正例 N-Triples `minimal_whitespace`（`<http://example/p><http://example/o>.`）报 `Invalid line` —— 正/eval 桶唯一分歧。
  - **pySHACL 0.40.2**（`advanced=False`、`inference=None`）：Core 1.0 **98/98**；1.2 仅比较 157（16 例对 RDF 1.2 新特性拒绝表态，记 `declined`），其中 127 一致、30 分歧（`sh:condition`、`sh:severity`、`maxListLength`、`memberShape`、`rootClass`、`subsetOf`、`deactivated` 等）。
- **cortex 侧判定口径**：`cortex-io` 对正例/负例的判定取各语法的解码 refusal 列表；`all(r == 'empty')` 为接受，其余为拒绝；套件期望 = `kind != 'negative'`；**cortex 与套件自身期望 993/993 一致**。`declined`（oracle 未表态）不计入分歧。
- **ZIP 自研 vs npm**：`jszip`/`archiver`/`yazl` 是通用压缩库（deflate 实现与大量无关 API）；门户路线是零运行时依赖，且导出的文本本受请求体上限约束，store（method 0）归档器手写约 130 行即可被 `unzip`、Python `zipfile`、常见解压库读出；字节确定性（固定 DOS 时间戳 1980-01-01、UTF-8 标志位 0x0800、CRC-32 表、调用方顺序）可被测试直接钉住。故不引依赖，归档做成「下载而不是页面」。

**计划**：

1. **竞品验收工具**（`tools/competitor-acceptance.py`、`tools/competitor-oracle/{JenaOracle,RioOracle}.java`、`tools/__tests__/test_competitor_acceptance.py`）：四 oracle 可用性探测与版本读取；W3C 语料与 SHACL 夹具定位；RDF 五语法逐案判定 + 行协议批处理 JVM（`<id>\t<format>\t<path>\t<base>`，SHACL job 以 `base` 作 shapes 路径）；`agreement()` 统计 `compared/agree/disagree/declined/byKind/suiteCaseCount/suiteAgree/samples`；证据写 `cortex-docs/evidence/competitor-acceptance.json`；测试 5 例无环境 + 1 例 `CORTEX_COMPETITOR_LIVE=1` 实跑比对。
2. **产品切片（批量转换 ZIP 归档）**：`src/zip.ts` 的 `zipStore(entries)`（store-only、CRC-32、固定时间戳、UTF-8 名、具名上限）；`src/batch.ts` 的 `batchConvertArchive(reading)`（只收 `ok` 文件、去目录部分、换导出自带扩展名、重名 `-2`/`-3`、全拒抛错）；`index.ts` 导出；`server.ts` 的 `archive` 表单字段、`wantsArchive`（query 优先、非 `zip` 400）、`sendBatchArchive`（200 + `application/zip` + `batch-<format>.zip` + 格式/变体头、全拒 422）；`studio.ts` 表单复选框；`zip.test.ts`/`batch.test.ts`/`batch-routes.test.ts`/`batch-view.test.ts`。
3. **门禁与同步**：新文件 100×4 覆盖；导出普查无新孤儿；`entry-guard` 连续通过；`install-smoke`、`acceptance:check`、`docs:crosscheck`、`pnpm check` 全绿；两仓文档（cortex 三文件 + cortex-docs 五文件 + evidence README）；Lambertyan 署名英文提交、GitHub Git Data API 推送、Actions 与告警复核；成本 **¥0**。

**结果（第 213 轮完成）**：

- **竞品全量验收**：`tools/competitor-acceptance.py` + `tools/competitor-oracle/{JenaOracle,RioOracle}.java` + `tools/__tests__/test_competitor_acceptance.py` 落地；证据 `evidence/competitor-acceptance.json` 固化四 oracle 版本、993 例 RDF 与 98/173 例 SHACL 读数；cortex 与套件期望 **993/993 一致**；默认 5 passed 1 skipped、`CORTEX_COMPETITOR_LIVE=1` 6 passed。读数表与性格分析见 `05-competitor-analysis.md` 附录 AW 与本节研究结论。
- **批量 ZIP 归档**：`src/zip.ts`（`zipStore`、`ArchiveEntry`）、`src/batch.ts`（`batchConvertArchive`、`memberStem`）、`src/index.ts` 导出、`src/node/server.ts`（`archive` 字段、`wantsArchive`、`sendBatchArchive`、两条路由）、`src/studio.ts`（复选框）落地；`zip.test.ts` 4、`batch.test.ts` 9→12、`batch-routes.test.ts` 24→28、`batch-view.test.ts` 8（+1 断言）。
- **测试与门禁**：`cortex-playground` **732 tests / 68 文件**（`zip.ts`/`batch.ts`/`server.ts`/`studio.ts` 100×4；`portal.ts` 99.46/99.31/98.87/99.41）；全仓 **12,515 tests / 684 文件**；`coverage:gate` 507 文件 × 4 维（playground 62 文件）；`U1`=22、`F1`=42、矩阵 49 行 43/3/2/1；导出普查 **3,712 导出 / 2,196 有调用方 / 1,516 孤儿 / 34 组**（无新孤儿，基线仅 totals 与行号位移）；`entry-guard` playground 根 54 文件 576,558 B ≤ 592 KiB、`./node` 62 文件 661,637 B；`install-smoke` 7 包 1,629 文件 / 6,470 KiB（playground 195 / 471 KiB）；`docs:crosscheck` 84/85（1 skipped、412 文档）；`pnpm check` exit 0；成本本轮 **¥0**，累计 **¥1090.109243**。
- **遗留缺陷记录**：`ZipEntry` 与 `cortex-io` 同名导致 census 基线误判 → 改名 `ArchiveEntry`；`census` 基线 totals 未随导出数更新导致 `cortex-core` `export-census-gate` 2 例失败 → 重建。

## 74. 第 214 轮计划（发布候选冻结：规范内容摘要清单 + `--check` 门禁；批量校验合并报告）

**研究结论（动手前核验）**：

- **发布信号不等于产物**：`tools/release-signal.mjs` 的 `publishable: YES`（31/31 gate、9/9 product-face、5 aim miss 均带 onMiss）是**矩阵**的声明；两棵都可发布的树可以打出不同字节。`docs/RELEASE.md` 的四处命令（`pnpm build`、`guard:install`、`guard:publish-metadata`、`pnpm -r publish --dry-run`）中没有一个把「这一轮 YES 说的是哪些字节」写下来。
- **`pnpm pack` 不是字节确定的**（本轮实测）：`cortex-core` 两次 pack 得到同一 sha256 `42a3a734…`；但 `cortex-memory` 在未改树的情况下连续两次 pack 得到 1,257,593 B 与 1,257,592 B、同 207 个文件，差别只在重写后的 `package.json` 里 `@agentix-e/cortex-storage` 与 `@agentix-e/cortex-eval` 两个依赖键的先后顺序（`workspace:*` → `0.1.0` 的改写遍历顺序不稳定）。**结论**：不能冻结 tarball 的 sha256/byte 大小，必须冻结**规范内容摘要**：解包后按路径排序，逐文件 `path\0sha256(content)` 行再取 sha256，其中打包后的 `package.json` 先做键排序（数组保序，`exports` 条件表顺序有意义）。
- **发布候选冻结的定义**：冻结七个发布包（`cortex-core`/`storage`/`ai`/`eval`/`memory`/`io`/`playground`）的版本（0.1.0）、每包文件数、解包字节数、规范内容摘要与发布信号三子句；**不冻结** commit id（Git Data API 推送会重建提交）、`generated` 日期、`node` 版本（`--check` 忽略三者）；不包含 npm 发布本身。
- **批量校验现状**：`/batch-validate` 只渲染逐文件页面、`/api/batch-validate` 只回 `{batchValidation}`，`BatchValidationFile` 的 ok 分支只有视图投影，没有一份可直接交给下游 SHACL 消费者的合并报告；`docs/DESIGN-INGESTION-AND-PLAYGROUND.md` §7.35 的「What this is still not」明确写着 `do not merge the validated reports into one graph`。
- **合并报告的语义与陷阱**：一份 `sh:ValidationReport`，`sh:conforms` = 全部已校验文件均 conforms，`sh:result` 为所有结果并集，每条结果以 `cortex:dataFile`（`https://agentix-e.github.io/cortex/ns#dataFile`）标注来源文件。`reportQuads` 的空白节点标签是内容派生的：两个文件有相同违规会写出相同标签，直接合并会把两条结果塌成一条 —— 所以每文件按 `f0-`/`f1-` 前缀重标号（含三元组项内部），测试用两份完全相同的违规数据钉住「两条结果不回塌」。被拒文件不是已校验文件、不计入 conforms；shapes 被拒或没有任何已校验文件时不给空图，回 `{ ok:false, reason: 'shapes-refused' | 'no-validated-file' }`（路由 422）。

**计划**：

1. **发布候选冻结（`tools/release-candidate.mjs`）**：`SCHEMA = 'cortex-release-candidate/1'`、`PACKAGES` 七包序；`packFacts` 用 `pnpm pack` 打包后解包、按路径排序、逐文件 sha256（`package.json` 先 `canonicalJson` 键排序）得 `digest` + `files` + `unpackedBytes`；`buildCandidate` 汇总信号三子句；`compareCandidate` 比对 `schema/candidate/artifacts(version,files,unpackedBytes,digest)` 并要求 frozen 与当前信号均 publishable，忽略 `generated/node/packageManager`；CLI `--emit`/`--check`/`--json`/`--self-test`（12 条断言，含 `canonicalJson` 键序）。证据 `cortex-docs/evidence/release-candidate-0.1.0.json`，测试 `tools/__tests__/test_release_candidate.py`（4 例：自测、证据形状与 7 包清单、`--check` 接受、篡改 digest 的漂移检测）。
2. **批量校验合并报告（`src/validation.ts`）**：`BatchValidationFile` ok 分支增 `report: ValidationReport`（kernel 原始报告）；`mergedValidationReportOf(reading, format)`（`turtle`/`jsonld`，未知格式抛 `mergedValidationReportOf needs format turtle or jsonld`），每文件 `reportQuads` → 前缀重标号 → 合并到顶层 `sh:ValidationReport`，`sh:result` 重挂顶层并加 `cortex:dataFile`；`relabelTerm` 处理 `blank`/`triple`（三元组项递归）；`POST /batch-validate` 读 `format` 字段（`turtle`/`jsonld` 下载、`json` 下载 `{batchValidation}`、空渲染页面、其它 400 `format must be "json", "turtle" or "jsonld"`；422 `batch validation report refused: …`）；studio 表单加 `format` select；`src/index.ts` 导出 `mergedValidationReportOf` 与类型 `MergedValidationReportExport`（在 server 显式标注引用避免新孤儿）。
3. **门禁与同步**：`validation.ts`/`server.ts`/`studio.ts` 保持 100×4；导出普查 3,714 / 2,198 / 1,516（+2/+2/+0，基线重建 totals 与行号位移）；`entry-guard` 根 54 文件 582,658 B ≤ 592 KiB、`./node` 62 文件 669,323 B；`pnpm check` 全绿；`release:signal` 与候选清单同步；cortex 文档（`docs/RELEASE-CANDIDATE.md` 新建、`docs/README.md`、`docs/RELEASE.md`、`docs/DESIGN-INGESTION-AND-PLAYGROUND.md` §7.35/§7.39/§34、`packages/cortex-playground/README.md`、`README.md`）与 cortex-docs 六文件同步；Lambertyan 英文提交、Git Data API 推送、Actions 与告警复核；成本 **¥0**。


## 75. 第 215 轮计划（内核 QueryPort 契约 + playground 终态宿主接入 Oxigraph / DeepSeek / 多轮问答 / 批量校验 ZIP）

**研究结论**：
1. SHACL 1.2 Core 套件权威期望报告与 cortex 完全同判（173/173 full）；Jena 149/173、pySHACL 127/157 是 oracle 版本滞后而不是 cortex 缺口（`severity-004`、`uniqueValuesFor-001` 两例已核实）。因此本轮不把「1.2 缺口」当代码缺陷修，而是把口径纠正写进文档。
2. 查询执行必须在契约层落位：`cortex-core/ontology/query-port.ts` 定义同步 `QueryPort`（select/ask/construct + 具名 `syntax/unsupported/limit` 拒绝）；引擎绑定放在宿主侧，`cortex-playground` 作为终态宿主引入 `oxigraph@0.5.14`（单包、0 传递依赖、WASM，实测 Node 22 可加载查询），而不污染 core/io 与浏览器入口。
3. 终态宿主自带 provider：`cortex-ai` 已有 OpenAI 兼容客户端，playground 直接依赖它，`createDefaultProposer(env)` 从 `DEEPSEEK_API_KEY`/`DEEPSEEK_MODEL`/`DEEPSEEK_BASE_URL` 构建默认 proposer；新增 `POST /api/ask` 多轮问答（history 透传、引用核验复用 `proposalOf`）。
4. 批量校验补 ZIP 归档：复用 `zipStore`（store-only、字节确定），`format=zip` 产出 `batch-validation-report.zip`（ttl/jsonld/json 三成员）。

**步骤**：① core 端口 + ontology 导出；② playground `node/sparql-engine.ts`（QueryPort 绑定、`/sparql` 页面、`/api/sparql`）；③ `node/providers.ts` + `/api/ask` + 默认 proposer 接线；④ validation ZIP + 路由/表单/测试；⑤ 两仓文档、导出普查基线重建、发布候选证据重发、`pnpm check` 与 CI 复核。


## 76. 第 216 轮计划（SHACL-SPARQL 约束 / SHACL-AF 规则 / sh:entailment 经 QueryPort + RDFS 闭包）

**研究结论**：
1. SHACL 1.0 §5 把 `sh:sparql` 约束做成「查询 + §5.3.2 映射」：`?this` 预绑定，`?path`/`?value`/`?message`/`?failure` 可选绑定，`?this` 必须投影；附录 A 禁用 `MINUS`/`SERVICE`/`VALUES` 与对预绑定变量 `AS`，`$shapesGraph`/`$currentShape` 不支持须 failure。`$PATH` 只在属性形状谓词位置可替换。规范不规定 `?severity` 行绑定，`sh:ask` 属自定义组件而不实现；`sh:value` 未绑定时社区 issue #1529 四引擎四种答案，取 pySHACL 口径（节点形状回退焦点、属性形状不猜）。
2. SHACL-AF §8：`sh:rule`/`sh:SPARQLRule`/`sh:construct`/`sh:condition`/`sh:order`/`sh:deactivated`；规则只在 `sh:entailment sh:Rules` 下运行；同 order 互不可见；须到不动点。`sh:entailment` §1.5：值 IRI，不支持 regime MUST signal failure；支持的推断只进数据图不进 shapes graph。
3. 接入点是既有的 `QueryPort`（type-only 契约）与新增的 RDFS 闭包（纯函数、无引擎依赖），core 仍零运行时依赖；预绑定由宿主端口实现（Oxigraph `Store.query` 无初始解映射 → 标记四元组 + WHERE join）。
4. 不可执行的检查必须是 `ValidationReport.failures` 并强制 `conforms false`，与 `ignored`（未读谓词，不置 false）区分开。

**步骤**：① `query-port.ts` 加 `bindings` 与 `bindings` 拒绝码；② `paths.ts` `renderSparqlPath`、新建 `rdfs.ts`；③ `shapes.ts` 读/评估/规则/entailment/failures/`compareReports`；④ playground `injectBindings`/`sparqlQueryPort` 与 validation 全链路 `queryPort` + failures 透传 + 页面/批量/描述；⑤ 测试（core 新 2 文件、playground 新 1 文件与视图断言、io/memory 门禁同步）；⑥ 文档两仓、导出普查与 bundle/entry 基线、发布候选证据、`pnpm check`、CI 复核。

## 77. 第 217 轮计划（W3C SHACL-SPARQL 官方扩展套件差分 + OpenUI Lang 读取器/页面）

**研究结论**：
1. W3C `data-shapes`（`gh-pages`）的 `data-shapes-test-suite/tests/sparql/` 是 SHACL 1.0 的 SPARQL 扩展官方套件：23 个 `sht:Validate` 用例覆盖 `node/`、`property/`、`pre-binding/`（含 7 个 `mf:result sht:Failure` 期望）、`component/`（自定义约束组件 §6 的 `sh:validator`/`sh:nodeValidator`/`sh:propertyValidator`/`sh:optional`）；附录 A 要求子查询投影所有潜在预绑定变量，Pre-binding 的 Replace 定义是对每个分组图模式（BGP/Property Path/Graph）注入 join，而不是只注入首个 WHERE 组；§5.3.1 规定不支持 `$shapesGraph`/`$currentShape` 的处理器 MUST report failure。
2. §6 自定义约束组件在 core 中未实现（`sh:parameter`/`sh:validator`/`sh:nodeValidator`/`sh:propertyValidator`/`sh:ask`/`sh:optional`/`sh:labelTemplate`）；这些声明节点不一定在 shape 遍历范围内，必须在读完形状图后做图级未读扫描，使相关用例诚实归入 blocked 而非静默通过或伪造失败。
3. `sht:Failure` 是套件的期望失败通道（`mf:result sht:Failure`），应与 `sh:Validate` 的成功期望并列处理：无 failure 才算 missing，且不比较结果图。
4. OpenUI Lang（thesysdev/openui）以行式赋值 `id = Component(...)` 描述界面，流式可纠正、token 省；门户已有「闭目录 + 引用核验 + 行号问题」的组件渲染系统（`renderComponent`），新增读取端即可把用户/模型提交的 OpenUI Lang 程序安全映射到既有目录组件，不经脚本执行。

**步骤**：① 快照 SPARQL 扩展套件（28 文件、23 用例、digest 固定），`shacl-core-snapshot.py` `SUITES` 加 `sparql`；② `shacl-conformance.mjs` 加 `sparql` 套件（动态 import playground 的 `sparqlQueryPort`）与基线 `--drift`，`guard:shacl` 接线；③ core：`subqueryProblem`、`CUSTOM_COMPONENT_PREDICATES` 图级未读、自引用约束 consumed、`conformance.ts` `expectsFailure`/`queryPort` 透传/blocked 合并；④ playground：`groupBracesOf` 全分组预绑定注入，新建 `openui.ts` 读取器 + `portal.ts` 两页 + `/openui` 路由 + `studio` 导航；⑤ 测试（core 2 文件扩展、playground 新 `openui.test.ts` 14 例与 `shacl-sparql.test.ts` 扩展、工具套件快照测试、biopax 家族白名单、导出普查基线）；⑥ 两仓文档、发布候选证据重发、`pnpm check` 全绿、CI 与告警复核。

## 78. 第 218 轮计划（SHACL-SPARQL §6 自定义约束组件 + playground 逐文件流式进度）

**研究结论**：
1. SHACL-SPARQL §6 允许 shapes graph 声明自定义约束组件（`sh:ConstraintComponent` + `sh:parameter`/`sh:validator`/`sh:nodeValidator`/`sh:propertyValidator`/`sh:optional`）；§6.2.3 规定选择优先级（节点形状 `sh:nodeValidator` → `sh:validator`，属性形状 `sh:propertyValidator` → `sh:validator`，无适用验证器忽略）；§6.3 规定 ASK 逐 value 预绑 `?value`、SELECT 预绑 `?this` 与参数并按 §5.3.2 映射行。
2. W3C `data-shapes` SPARQL 扩展套件中 `component/validator-001`、`component/nodeValidator-001`、`component/optional-001`、`component/propertyValidator-select-001` 与 `pre-binding/unsupported-sparql-006` 五个用例依赖 §6，落地后官方读数可由 runnable 18 升至 23。
3. 批量文件在门户是一次性返回；竞品（Jena ProgressMonitor、RDF4J Rio 回调、rdflib 事件）均提供逐项进度，门户应在不引入脚本（`script-src 'none'`）前提下经 HTTP SSE 暴露逐文件进度，并保持普通表单/JSON 响应不变。
4. 流式与 ZIP 归档、合并报告导出是互斥的响应形态，需在开流前以具名 400 拒绝，且格式/变体校验也须在开流前完成。

**步骤**：① core：`discoverCustomComponents`/`readCustomValidator`/`parameterName`/`firstSortedTerm`，`fill` 组件适用性、`evaluateCustom`、`readComponent` 自定义 IRI、删除图级自定义未读扫描；② core 测试覆盖 §6 全分支（参数畸形、验证器畸形、ASK/SELECT 求值与失败、行映射回退）并更新 `readComponent` 契约测试；③ playground：`batch.ts`/`validation.ts` `onProgress` 事件，`server.ts` SSE 助手与六路由分流、互斥 400、`resolveBatchConvert` 前置校验；④ 新增 `batch-stream.test.ts`（事件序列、SSE 帧、互斥、非 SSE 不变）；⑤ 官方套件基线更新并 `--drift` 复验；⑥ 两仓文档、entry/bundle 基线按规重定、发布候选证据重发、`pnpm check` 全绿、CI 与告警复核。


## 79. 第 219 轮计划（SHACL 1.2 Node Expressions）

**研究结论**：
1. SHACL 1.2 规范 §12 以 `shnex:`（`http://www.w3.org/ns/shacl-node-expr#`）定义 node-expression 库：常量（IRI/字面量/`shnex:this`/`shnex:focusNode`/`shnex:value` 等）、列表、空白节点函数调用（23 个 `shnex:` 内置函数：`var`/`pathValues`/`exists`/`if`/`distinct`/`intersection`/`concat`/`remove`/`filterShape`/`limit`/`offset`/`orderBy`/`flatMap`/`findFirst`/`matchAll`/`count`/`min`/`max`/`sum`/`instancesOf`/`nodesMatching`/`conformsToShape`/`arg` 等），以及 §3.3 的第三种求值结果 failure（与「空表」「一个以上节点」并列）；嵌套 failure 原样传播，`count [ instancesOf 42 ]` 为 failure 而非 `0`；空白节点多余谓词、重复参数、非 IRI 谓词、非常量列表成员都是具名 `problem`。
2. 两个约束组件接入验证：`sh:ExpressionConstraintComponent`（`sh:expression` 对每个 value node 以 focusNode 为 focus、scope `{value}` 求值，唯一 `true` 字面量才算通过）与 `sh:NodeByExpressionConstraintComponent`（`sh:nodeByExpression` 对每个 value 以自身为 focus 求值，输出节点必须是形状图内 well-formed shape IRI，否则 failure）；`sh:values` 接受任意表达式并把输出并入路径选中值节点。
3. W3C `data-shapes` 官方套件新增 `shacl12-test-suite/tests/node-expr/`（119 个 .ttl，commit `1dcbcbdf7bb5`，digest `8ed6817c6607a398`），用例驱动 `sht:EvalNodeExpr`（`sht:nodeExpr`/`sht:focusNode`/`sht:ignoreOrder`/`sht:scope-<name>`/`sht:dataGraph`/`sht:shapesGraph`，结果 RDF 列表或 `sht:Failure`）。未实现的 `sparql:` 列表参数函数与自定义 `sh:bodyExpression` 函数须以具名 blocked 结果计入 blocked 而非 failed。
4. 比较语义须取 SPARQL 全序：undefined < blank < iri < literal，数值/日期/布尔/同 datatype 码点/其余 termKey；`sum` 全整数 → `xsd:integer`，含 decimal → 缩放 BigInt 输出 `xsd:decimal`，否则 double 浮点和，空表 `0^^xsd:integer`，非数值 failure。
5. 形状图遍历需把仅被 `shnex:filterShape`/`findFirst`/`matchAll`/`nodesMatching` 引用的形状纳入 roots，否则 `conforms` 找不到无 target、无 `rdf:type` 的形状。
6. 竞品对照：TopBraid EDG 支持 SHACL 1.2 node expressions，Jena 不支持 SHACL 1.2，pySHACL 1.0 为 Core + SPARQL 无 node-expr，RDF4J SHACL 仅 Core；本仓目标为官方套件 runnable 全通过（149/149），其余 135 例为 `sparql:`/自定义函数须诚实 blocked。

**步骤**：① core 新建 `node-expr.ts`：`SHNEX`、`NodeExpr`、`NodeExprOutcome`、`NodeExprHost`、`compareNodeValues`、`readNodeExpression`、`evaluateNodeExpression`（29 函数读取/求值、failure 传播、具名 blocked/problem）；② `shapes.ts` 接线：`IMPLEMENTED_COMPONENTS` 增至 41、`UNREAD_FAMILIES` 删除 `expression`、`sh:values` 读任意表达式、`expression`/`nodeByExpression` 约束入 `draft.constraints`、roots 收录 `shnex:{filterShape,findFirst,matchAll,nodesMatching}`、`nodeExprHost`（独立 `local` 失败数组承接内层 shape 失败）、`evaluateShape` 两个组件分支、`evaluateStandaloneNodeExpression`；③ `conformance.ts` 增 `readNodeExprCase`/`runNodeExprCase`（scope 绑定、ignoreOrder 多重集、`sht:Failure`、dataGraph/shapesGraph 回退）；④ 夹具与基线：`tools/shacl-core-snapshot.py` 增 `nodeexpr` 套件、`tools/fixtures/shacl12-node-expr/`（119 .ttl）、`tools/shacl-node-expr-conformance-baseline.json`、`tools/shacl-conformance.mjs` `SUITES.nodeexpr`、`guard:shacl` 加第四套件；⑤ 测试：新建 `ontology-node-expr.test.ts`（30）、扩充 `ontology-conformance.test.ts`（28）与 `ontology-shapes-reader.test.ts`（110）、更新 `tools/__tests__/test_shacl_snapshot_suites.py` 与 `test_biopax_suite.py`；⑥ 基线：重生成导出普查基线、`guard:bundle` core `./ontology` 基线（85,148 → 90,237 B gzip）、`pnpm ledger:write`、发布候选证据重发；⑦ 两仓文档（cortex `SHACL-CONFORMANCE` §12、`DESIGN-INGESTION-AND-PLAYGROUND` §6.4/§7.1；cortex-docs §236.419/§79/§77/§116/附录 CC）；⑧ `pnpm check` 全绿、密钥扫描、Lambertyan 署名提交推送、CI 与告警复核。


## 80. 第 220 轮计划（SHACL 1.2 SPARQL 函数与自定义 node-expression 函数）

**研究结论**：
1. SHACL 1.2 node expressions §5 把 `[ sparql:<name> ... ]` 定义为一元到多参数的 SPARQL 函数表（约 77 个：72 个 eager + `bound`/`coalesce`/`if`/`logical-and`/`logical-or` 5 个 unbound-tolerant）：每个参数先求值，1 节点为值、>1 节点或求值 failure 为 SPARQL error、0 节点为 unbound；error 优先于 unbound 且与参数顺序无关；eager 函数遇 unbound 输出空列表，唯一例外是 5 个惰性函数。`coalesce` 顺序跳过 error/unbound、遇首个 bound 停止、全无则 failure；`if` 只评估选中分支且条件须单布尔字面量；`logical-and` 的 false 与 `logical-or` 的 true 压过另一侧 error/unbound。
2. 数值语义取 SPARQL 提升：integer→decimal→double；decimal 用带 scale 的 BigInt 精确算子（`divide 84 2`=`42.0`、`round` 半数远离零、`ceil`/`floor` decimal 输出 `xsd:decimal`）；float/double 走 IEEE 双精度。日期组件、`timezone`（`xsd:dayTimeDuration`）/`tz`、语言方向三元组（`strlangdir`、`hasLangdir`、`langdir`）、`triple` term 构造与析取、`langMatches` 前缀与 `*`、`encode-for-uri` 额外编码、`regex`/`replace` flags 与非法正则 error、对相同 lang/direction 文本的比较，均为规范定义。
3. §6 自定义函数：`sh:NamedParameterExpressionFunction`（`sh:parameter` 的 `sh:path` 唯一、至少一个 `sh:keyParameter`，调用是键为参数路径的空白节点，`shnex:arg <iri>` 在空 scope 求值原始表达式）与 `sh:ListParameterExpressionFunction`（调用为单谓词空白节点，RDF 列表/`()`/单参省略，参数在调用者 scope 求值，>1 节点为 failure、0 节点且无 failure 返回空列表且不执行 body、body 输出最多 1 节点）；`shnex:arg <integer>` 在 list scope 返回已求值节点，IRI key 在 list scope 或 integer key 在 named scope 返回 `[]`；多个 `sh:bodyExpression`、重复参数、递归定义须具名 failure/忽略。
4. 非确定性函数（`now`/`rand`/`uuid`/`struuid`/`bnode`）无法在 ontology 层读时钟/随机（`tools/ontology-independence.mjs` 禁用 `new Date`/`Date.now`/`Math.random`）。正确架构是注入：`SparqlSource {now, random(), uuid(), blank()}`，默认 `deterministicSparqlSource()`（Unix epoch、固定种子序列、计数器空白节点）保证报告可复现，宿主可通过 `NodeExprHost.source` / `ValidationOptions.source` / `NodeExpressionRequest.source` 注入墙钟或熵源。
5. 官方 `shacl12-test-suite/tests/node-expr/`（119 文件，commit `1dcbcbdf7bb5`，digest `8ed6817c6607a398`）共 284 例，§5/§6 落地后 runnable 应由 149→284；非确定性函数的用例只断 datatype/类型（`now`→`xsd:dateTime`、`rand`→`xsd:double`、`uuid`→IRI、`struuid`→字面量、`bnode`→空白节点），确定性默认不损害通过。
6. 竞品对照：TopBraid EDG 为 SHACL 1.2 参考实现支持 node expressions；Apache Jena 无 SHACL 1.2；pySHACL 1.0 仅 Core + SPARQL 扩展（无 node-expr/自定义函数）；RDF4J 仅 Core。本仓目标为 node-expr 套件 284/284 runnable、0 failed。

**步骤**：① 新建 `packages/cortex-core/src/ontology/sparql-functions.ts`（72 个 eager 函数 + `LAZY_FUNCTIONS` + `SparqlSource`/`deterministicSparqlSource`/`applySparqlFunction(name,args,source)`/`isSparqlFunction`）与 `hashes.ts`（MD5/SHA-1/SHA-384/SHA-512，包内纯实现）；② `node-expr.ts`：`readNodeExprFunctions`、`NodeExpr` 三新成员（`sparql`/`namedCall`/`listCall`）、`evaluateSparql` 惰性五函数与 error/unbound/blocked 优先级、`shnex:arg` 双 scope、递归守卫、`NodeExprHost.source?`；③ `shapes.ts`：函数表经 `fill`/`sh:values`/`sh:expression`/`sh:nodeByExpression`/`evaluateStandaloneNodeExpression` 贯通；`Context.source` 每次验证一份，串联 `applyRules` 与 `nodeExprHost`；`ValidationOptions.source` 与 `NodeExpressionRequest.source` 注入；④ 测试：新建 `ontology-sparql-functions.test.ts`（18）、`ontology-node-expr-functions.test.ts`（19）、`ontology-hashes.test.ts`（3）；更新 `ontology-node-expr.test.ts`（blocked 用 `sparql:frobnicate`）与 `ontology-conformance.test.ts`；⑤ 基线：`tools/shacl-node-expr-conformance-baseline.json` → 284/284/284/0/0；重建导出普查（3,764/2,239/1,525/34 组）；`entry-guard` budget 995→1,128 KiB；`bundle-guard` `./ontology` 98,752 B gzip（基线 98,590，+162 在容差内）；`pnpm ledger:write`；重发 `evidence/release-candidate-0.1.0.json`（core 381 文件 / 5,015,368 B / `036f9917cb21…`）；⑥ 文档：cortex `docs/SHACL-CONFORMANCE.md` §13、`docs/DESIGN-INGESTION-AND-PLAYGROUND.md` Round 220 段；cortex-docs §236.420/§80/§78/§117/附录 DD；⑦ `pnpm check` 全绿（pytest 4,921 passed、core 121 文件 2,876 tests、全仓 12,719 / 694、`coverage:gate` 514 文件、`guard:ontology` 通过）；⑧ 密钥扫描、Lambertyan 署名两仓提交推送、GitHub Actions 全绿与告警清零复核。

## 81. 第 221 轮计划（SHACL 1.2 Inference Rules 与官方 inference-rules 套件）

**研究结论**：
1. SHACL 1.2 inference-rules 草案（W3C Working Draft 2026-12-18）定义：base graph 不可变、inference graph 累加、evaluation graph = base ∪ inference；规则为 `sh:SPARQLRule`（恰一 `sh:construct` literal，`$this` 对 shape rule 预绑定、global rule 不绑定，查询可带 `sh:prefixes` 与 `sh:ShapesGraph`/`sh:RulesGraph` 的隐式 `sh:declare`）与 `sh:TripleRule`（`sh:subject`/`sh:predicate`/`sh:object` 节点表达式笛卡尔积，缺省为 focus 单例 / global 空，跳过非良构组合）；`sh:rule` 主语须 IRI，focus 为所有未停用 owner 形状 target nodes 且满足规则全部 `sh:condition`（含 class 的 shape 超类形状），同规则多 owner 去重；`sh:layer`（默认 0，小数升序）→ `sh:order`（同 order 同快照、组后合并）→ `sh:runOnce`（层首一次再迭代至不动点）；`sh:RuleSet`（`sh:hasRule`、传递 `sh:includesRuleSet`、`sh:ruleProcessor` 无法处理须 failure）；`sh:entailment sh:RulesEntailment` 或 RuleSet IRI（同现=全规则），验证前执行。
2. 官方 `shacl12-test-suite/tests/inference-rules/`（59 文件含 `rdfs/` 14 文件，commit `1dcbcbdf7bb5`）共 49 例：`sht:Infer`（45 顶层中约 38 个）期望 `mf:result` 为三元组列表、空列表 `rdf:nil`、`sht:Failure` 或结果文件 IRI；`sht:Validate` 期望报告。用例覆盖 TripleRule cross-product/skip ill-formed/failure、layer/order/same-order、run-once、global、condition、deactivated shape/rule、prefixes、ruleProcessor、RuleSet entailment、SPARQLRuleTemplate、expectedPredicate、tempTriple、urn:graph:base。
3. 空白节点身份是规则迭代的关键：Oxigraph `store.load(ntriples)` 会按加载作用域重铸空白节点标签，规则推导返回的现有空白节点标签与快照不一致会导致不动点永不收敛；`store.add` 直接注入 RDF/JS 项保留标签。
4. 竞品对照：TopBraid EDG 为 1.2 参考实现；Jena/RDF4J 无 SHACL 1.2；pySHACL 0.40.2 支持 SHACL-AF `sh:SPARQLRule`，无 1.2 TripleRule/layer/order/runOnce/RuleSet/RulesEntailment。
5. 诚实口径：本次实现 40/49 runnable、9 blocked（4 `sh:SPARQLRuleTemplate`、3 `sh:expectedPredicate`、1 `urn:graph:base`、1 `sh:tempTriple`），不伪通过不伪失败。

**步骤**：① `shapes.ts`：`ShaclRule`/`RuleSet` 类型、`ShapesGraph.rules|ruleSets`、`ENT_RULES_ENTAILMENT`、`prefixDeclarations` 扩隐式 declare、`conditionIdsOf` 超类闭包、`readRule` 重写（TripleRule/SPARQLRule/ruleProcessor/order/layer/runOnce/condition）、规则节点移出 shape roots、`executeRules` 全量实现（层/序/同快照/runOnce/focus 去重/condition/TripleRule/SPARQLRule/32 pass 上限）、`validateShapes` 接 RulesEntailment 与 RuleSet；② `conformance.ts`：`InferCase`/`readInferCase`（列表/空/`sht:Failure`/结果文件）、`inferredMatches` 空白节点回溯同构 + triple term、`inferenceBlockedReason`、`runInferCase`、suite 读取/执行接线；③ `tools/shacl-core-snapshot.py` rules 套件 + 夹具 `shacl12-inference-rules`（59 文件，digest `c8f79094352491dd`）；`tools/shacl-conformance.mjs` rules 套件 + baseline；`guard:shacl` 五套件；`test_shacl_snapshot_suites.py` 更新；④ `playground/src/node/sparql-engine.ts` 改 `store.add` 保留空白节点标签；⑤ 测试：新建 `ontology-rules.test.ts`（23），对齐 `ontology-sparql.test.ts` 两条旧断言；⑥ 基线：导出普查重建（3,770/2,240/1,530/34 组，5 新类型入 `ontology-public-surface`）、`bundle-guard` core `./ontology` 100,985 B gzip；`pnpm ledger:write`；重发 `evidence/release-candidate-0.1.0.json`（core 381 文件 / 5,094,345 B / `af0fa7d514e6…`）；⑦ 文档：cortex `docs/SHACL-CONFORMANCE.md` §14、`docs/DESIGN-INGESTION-AND-PLAYGROUND.md` Round 221；cortex-docs §236.421/§81/§79/§118/附录 EE；⑧ `pnpm check` 全绿、密钥扫描、Lambertyan 署名两仓提交推送、CI 全绿与告警清零复核。

## 82. 第 222 轮：SHACL 1.2 inference rules 收尾（expectedPredicate / tempTriple / SPARQLRuleTemplate / urn:graph:base）

**目标**：把 R221 留下的 4 族 9 个 blocked 用例做到真实通过，使 SHACL 1.2 inference-rules 套件 49/49 runnable、0 blocked，规范轴零缺口。预算 ¥0，无新 npm 依赖，读者层 DeepSeek 不变。

**发现（规范 §3.8 / §7 / §11.1 / §12，W3C WD 2026-12-18）**：
1. `sh:expectedPredicate`：派生三元组在每层首轮迭代前用 evaluation 图计算一次，层末删除（同层规则也推断者保留）；派生值节点 = `sh:values` 输出，仅当图值与 `sh:values` 输出皆空才用 `sh:defaultValue`。
2. `sh:tempTriple`：推断结束统一识别（先全量识别后删），删除三元组与 reifier 注解；`sh:tempTriple false` 与非法 `rdf:reifies` 对象不动。
3. `sh:SPARQLRuleTemplate`：模板是类（`rdfs:subClassOf sh:Rule`），实例是规则；参数值按参数名预绑定；缺必选具名 failure，可选缺失保持未绑定；实现需把参数节点/模板类/实例移出 shape roots，并把模板实例纳入全局规则识别与 `rdfs:subClassOf` 传递闭包。
4. `urn:graph:base`：默认图=evaluation 图，命名图 `urn:graph:base`=基图；`QueryRequest` 增可选 `base`，playground 绑定载入命名图。
5. `sh:unit`：SHACL 1.2 Core §8.5 的非验证注解，归 informative（与 `sh:name`/`sh:description` 同类）。

**步骤**：① `query-port.ts`：`QueryRequest.base?` + 契约注释；② `shapes.ts`：`ShaclRule.expectedPredicates|bindings`、`discoverRuleTemplates`（模板/参数/规则类闭包）、`readRule` 模板实例分支与 expectedPredicate、roots 清理、全局规则含模板实例、`deriveExpected`、层末派生清理、`temporaryTriples` 与末段清理、`QueryRequest.base` 穿透、`unit` informative；③ `conformance.ts`：删除 `inferenceBlockedReason`；④ playground `sparql-engine.ts`：`BASE_GRAPH` 常量 + `addQuads(..., graph)`；⑤ 基线 `tools/shacl-inference-rules-conformance-baseline.json` 49/49/0；⑥ 测试：`ontology-rules.test.ts` 23→40（派生/层/默认/failure/临时三元组/模板参数与畸形声明/子类/全局实例/base/unit），`shacl-sparql.test.ts` +2（base 图）；⑦ 文档：cortex `docs/SHACL-CONFORMANCE.md` §15、`docs/DESIGN-INGESTION-AND-PLAYGROUND.md` Round 222；cortex-docs §236.422 / §82 / §80 / §119 / 附录 FF；⑧ 重发 `evidence/release-candidate-0.1.0.json`；⑨ `pnpm check` 全绿、Lambertyan 两仓提交推送、CI 全绿、告警清零。

**验收读数**：rules 49/49 runnable、full 49/49、0 blocked、0 failed；core 122 文件 2,915 tests；全仓 12,760 / 695；pytest 4,922 passed / 51 skipped；`shapes.ts` 98.79/96.35/98.01/99.82；`conformance.ts` 100/96.15/100/100；`coverage:gate` 514 文件（30 exempt、0 ratcheted）；`bundle-guard` core `./ontology` 101,976 B gzip（基线 100,985，+991 <2%）；`entry-guard` ontology 62 文件 1,108,760 B（预算 1,128 KiB）；导出普查不变；`pnpm check` exit 0。

**风险与决策**：`base` 字段为可选、向后兼容，不破坏任何既有端口实现；模板参数用预绑定变量而非文本替换，避免注入与字面量转义问题；`sh:unit` 归类依据 Core §8.5 文本，不放宽任何验证语义。下一轮候选：MR/S1 复刻消融（需预算）或 playground 规则推导调试视图/browser 轴（¥0）。

## 83. 第 223 轮：SHACL 1.2 规则推导调试（内核 trace + playground `/infer` 推导页）

**目标**：把 R222 后的「playground 仍未提供规则推导调试视图」补齐，且不引入新 npm 依赖、不改读者层（DeepSeek）、预算 ¥0。

**研究结论**：
1. 规则调试的用户问题是三件事：形状图声明了哪些规则（layer/order/runOnce/conditions/expected/problem）、执行推导出了什么（inferred / derived / temporary）、怎么推导出来的（每条规则在每个 focus、每个 pass 上首次新增了哪些三元组）。内核当前只返回 `{inferred, failures}`，无逐应用归属；需要可选的 `trace` 观测字段，且默认结果不携带以保持既有契约与零成本。
2. `added` 必须按「首个把该三元组加入推断图的应用」归属：同 order 组共享快照、组后合并，两个应用可能构造同一三元组，只有第一个进入 `addQuads` 的新增集合；同一次应用重复构造同一三元组也只计一次。
3. `sh:expectedPredicate` 派生的三元组与 `sh:tempTriple` 删除的三元组都要在 trace 里可见，否则读者会把「推导过但删除」误读为「没有推导」。
4. 上传解码必须复用校验页的 RDF 语法表（Turtle/TriG/N-Triples/N-Quads/RDF/XML/JSON-LD/RDFa）与折叠映射，避免 `shacl` 语义适配器把形状图读成 shape chunks，也避免第二份语法表漂移；非图上传按角色具名拒绝。
5. 页面保持无脚本静态 HTML（`default-src 'none'`），术语与规则 id 在组件树外经 `escapeHtml` 输出；`inferenceComponent` 只携带计数与徽章。
6. 竞品对照：TopBraid EDG 有规则推理但无逐应用 trace 的公开 Web 调试视图；pySHACL 仅 `sh:SPARQLRule` 文本调试；Jena/RDF4J 无 SHACL 1.2 规则。

**步骤**：① `shapes.ts`：`RuleTraceEntry`/`RuleTrace`、`RuleExecutionOptions.trace?`、`RuleExecution.trace?`；`runIteration` 记录 `pending` 并按 `fresh`/`claimed` 归属 `added`；`deriveExpected` 改回 `Quad[]`；`temporary` 删除前记录；早退空 trace；`ontology/index.ts` 导出两类型。② `validation.ts`：导出 `decodeValidationPair`/`foldValidationGraph`（原私有函数重命名，调用点全部更新）。③ 新建 `inference.ts`（`keyText`、`rulesOf`、`inferenceRun`、`inferenceOf`、`readInference`、三种视图类型 + reading）、`inference-view.ts`（`inferenceComponent`）。④ `portal.ts`：`renderInferencePage` + 3 个条目渲染函数 + 4 条 CSS 类；`studio.ts`：`renderInferenceFormPage` + studio 导航链接。⑤ `server.ts`：`readValidationUploads(req, noun)` 参数化；`GET/POST /infer`（HTML、`format=json` 附件）、`POST /api/infer`。⑥ `index.ts` 导出新 API 与类型。⑦ 测试：`ontology-rules.test.ts` 40→45、新建 `inference.test.ts`（10）、`inference-view.test.ts`（7）、`inference-routes.test.ts`（6）。⑧ 基线：导出普查 rationale 追加 `Update (round 223)` 并重建（4 新增孤儿入组）；`bundle-guard` core `./ontology` 102,375 B gzip（+1,390 <2% 容差，不重发）；重发 `evidence/release-candidate-0.1.0.json`（core 381 / 5,139,557 / `acbab349a9ed…`）。⑨ 文档：cortex `SHACL-CONFORMANCE.md` §16、`DESIGN-INGESTION-AND-PLAYGROUND.md` Round 223；cortex-docs §236.423 / §83 / §81 / §120 / 附录 GG。⑩ `pnpm check` 全绿、Lambertyan 两仓提交推送、CI 全绿、告警清零。

**验收读数**：core 2,921 / 122、playground 824 / 75、全仓 12,789 / 698；pytest 4,922 passed / 51 skipped / 331 subtests；`inference.ts` 100/97.43/100/100、`inference-view.ts` 100/100/100/100；`shapes.ts` 98.91/96.39/99/99.82；`coverage:gate` 516 文件 × 4 维（30 exempt、0 ratcheted）；导出普查 3,783 / 2,251 / 1,532 / 34 组；`entry-guard` ontology 62 文件 1,112,967 B、playground 根 57 文件 627,567 B、`./node` 67 文件 748,920 B；`bundle-guard` core `./ontology` 102,375 B gzip（基线 100,985）；`guard:shacl` 五套件不变；`pnpm check` exit 0。

**风险与决策**：trace 为可选字段而非必填，任何现有调用方零改动；`added` 归属用「同 order 组新增集合 + claimed 集合」实现，不改变执行顺序与快照语义；页面复用校验页的语法表与折叠，不引入新解析器；`keyText` 只做显示解包，不参与身份判定（身份仍是 termKey）；不引入 npm 依赖。下一轮候选：MR/S1 复刻消融（需预算）或 playground 规则推导 SVG 图 + 多次编辑历史（¥0）。

## 84. 第 224 轮计划（playground 规则推导 SVG 图 + 图编辑多步历史）

**研究结论**：
1. R223 的 `/infer` 页把 trace 拆成五组列表，读者要在规则表与应用表之间来回对照才能回答「哪条规则在哪个 focus 上加了什么」。竞品（TopBraid EDG、pySHACL、Jena、RDF4J）均无逐应用推导图；门户已有校验报告的服务器端 SVG 范式（`validation-svg.ts`：三列 + 连接线 + 行上限 + 诚实 caption + 转义），推导图应复用同一范式与同一组 `pg-svg-*` 样式，保持无脚本、确定性、可被测试审视。
2. 推导图四列：规则本地名 → `layer·order·pass`（`sh:runOnce` 显示 `once`）→ focus（全局显示 `global`）→ 首个新增三元组（多条 `+N`，无新增 `none`）；无应用时画空框；行上限 `MAX_DERIVATION_ROWS = 16`，图内与 caption 同时声明截断；caption 另载 inferred/derived/temporary 计数、失败与未读谓词。
3. 图编辑器当前是「一步 diff + 隐藏 `graph` 载体」的无状态模型，连续多次编辑会丢失先前每一步的变更（只剩最终图与最近 diff）。无脚本约束下正确做法是把历史也作为隐藏字段 `history` 随表单往返：`GraphEditStep` 记录 before/after 与 removed/added，只对发生变化的编辑追加步骤，序号按列表位置重算；`MAX_GRAPH_HISTORY = 20`，超限后的变更编辑具名拒绝 `history-full`，无变化编辑不追加也不算满。
4. 历史字段是外部输入，必须校验：空 → 空列表；非法 JSON、非列表、超 20 步、步骤非对象、sizes 非非负整数、变更列表非三元组对象均抛出带 `graph edit history` 前缀的具名错误，路由映射为 400；重复 `history` part 与重复 `file` part 同判 400。
5. 端口保持向后兼容：`graphEditOf`/`graphEditTextOf`/`readGraphEdit` 仅追加可选第四参 `history`，缺省空数组；`GraphEditReading` 增必填 `history`（纯读字段）；`graphEditComponent` 增 `history steps` metric（仍无三元组文本）。

**步骤**：① 新建 `inference-svg.ts`（`inferenceDiagramOf`、`MAX_DERIVATION_ROWS`、`InferenceDiagramView`），`portal.ts` 在 `/infer` 摘要后插入 `<figure>`，`index.ts` 导出；② `graph-edit.ts`：`GraphEditStep`/`MAX_GRAPH_HISTORY`、`graphEditHistoryOf`、`readingOf` 追加步骤与满额拒绝、三入口可选 `history` 参数、component metric；③ `portal.ts` 渲染 Edit history 时间线与隐藏 `history` 字段；④ `server.ts` 解析 `history` part、重复 400、透传两路由并同步注释；⑤ 测试：新建 `inference-svg.test.ts`（6），`graph-edit.test.ts` +3 组（解析/拒绝/追加与满额），`graph-edit-routes.test.ts` +2（隐藏字段与两步时间线、畸形/重复/超长 400），`inference-routes.test.ts` 断言 figure；⑥ 基线：导出普查 rationale 追加 `Update (round 224)` 并重建（3,789 / 2,254 / 1,535 / 34 组）；`entry-guard` playground 根 58 文件 641,553 B、`./node` 68 文件 763,428 B；`bundle-guard` 不变；重发 `evidence/release-candidate-0.1.0.json`（playground 213 文件 / 2,386,140 B / `ea0865c73682…`）；⑦ 文档：cortex `DESIGN-INGESTION-AND-PLAYGROUND.md` Round 224、`packages/cortex-playground/README.md`；cortex-docs §236.424 / §84 / §82 / §121 / 附录 HH；⑧ `pnpm check` 全绿、Lambertyan 两仓提交推送、CI 全绿、告警清零。

**验收读数**：playground 837 tests / 76 文件、全仓 12,802 / 699；pytest 4,922 passed / 51 skipped / 331 subtests；`inference-svg.ts` 与 `graph-edit.ts` 100/100/100/100；`coverage:gate` 517 文件 × 4 维（30 exempt、0 ratcheted）；导出普查 3,789 / 2,254 / 1,535 / 34 组；`pnpm check` exit 0；成本 ¥0（累计 ¥1090.109243）。

**风险与决策**：历史随表单往返而非服务端会话，保持无状态与无时钟；步骤序号由位置重算，避免伪造；`history-full` 以拒绝而非静默丢弃最旧步保证审计诚实；推导图上限与校验报告同构（16 行），caption 始终给出全量计数。

## 85. 第 225 轮计划（playground 记忆卡片工作台 + 合并预览 + 浏览器同步客户端）

**研究结论**：
1. R224 后门户的 `/cards` 仍是只读页：用户能看卡片但不能写入/遗忘，也没有双端合并的审计视图。竞品（Mem0 OpenMemory 管理台、Letta ADE、Zep 的 memory inspector、OpenMemory UI）都把「写/忘/看合并」放在管理面；本仓受无脚本约束，正确做法是把三个动作全部落成 multipart 表单，服务端重新渲染同一页并给出具名回执或具名拒绝，不引入会话状态。
2. 合并预览是双端协同的关键审计面：上传一份对端 replica JSON，读 `parseCardReplicaText` 校验，禁止与服务端同名 replica，用 `mergeCardReplicas` 计算并只读渲染四组 id、逐冲突的裁决（resolution、胜者 stamp、两侧原文/forgotten）与收敛后卡片；页面明确声明「未写入」。`cardMergeComponent` 只承载四个计数，文本在组件树外 `escapeHtml`。
3. 浏览器侧缺的是把 `openCardVault` 与 `POST /api/cards/sync` 接起来的编排：`syncCardVault(vault, transport)` 读本地 replica → 经 transport 发送 → `parseCardSyncAnswer` 校验应答（client 必须同名本 vault、server 必须异名、两侧必须是合法 replica，逐条具名错误）→ 把应答的 **server** 快照经 vault 的排队 `sync` 合并回去（不能用 client：client 与本 vault 同名，`mergeCardReplicas` 按设计拒绝同名合并；server 快照是对端快照，合并语义对称，且 vault 在锁内重合并所以在途本地编辑不会丢）。`cardSyncTransport(fetcher, url='/api/cards/sync')` 提供 fetch 形态的 JSON POST，非 2xx 以 `HTTP <status>: <error 或原文>` 具名抛错，2xx 非 JSON 具名列错。
4. 门户表单动作契约：`POST /cards`（`action` 必须 write/forget，否则 400；非 multipart 400；write 的 tags 以逗号/空白切分且重复由 `putCard` 具名拒绝；卡片问题 → 422 重渲染工作台页 + problems 列表）；`POST /cards/merge`（复用 `readStudioForm` + `requireUploadFile`；畸形 replica/同名 replica → 422 工作台页具名）；成功回执写 `<p class="pg-notice">`。
5. 工作室导航补 `/cards` 与 `/sparql` 链接，门户入口才完整。

**步骤**：① `cards-view.ts` 增 `cardMergeComponent`；② 新建 `card-sync.ts`（`parseCardSyncAnswer`/`syncCardVault`/`cardSyncTransport` + 6 类型）；③ `portal.ts`：`renderCardsPage(replica, outcome?)` 增写入/遗忘表单、回执/问题块、每卡遗忘按钮、合并表单与导航；新增 `renderCardMergePage`、`CardWorkspaceOutcome`、`cardListHtml`/`cardIdList`/`conflictHtml`/`cardOutcomeHtml`/`cardProblemList` 与 `pg-*` 样式；④ `server.ts`：`readCardForm`/`tagsOf`、`POST /cards` 与 `POST /cards/merge` 路由；⑤ `studio.ts` 导航；⑥ `index.ts` 导出；⑦ 测试：新建 `card-sync.test.ts`（9），`cards-view.test.ts` 6→11（表单/回执/问题/合并组件/合并页/空态/forgotten 胜者/拒绝渲染），`server.test.ts` +3（表单写入遗忘与各类 400/422、合并预览只读与拒绝、vault 经 HTTP transport 端到端同步）；⑧ 基线：导出普查 rationale 追加 `Update (round 225)` 并重建（3,801 / 2,260 / 1,541 / 34 组）；`entry-guard` playground 根 59 文件 655,209 B、`./node` 68 文件 774,967 B；`bundle-guard` 不变；重发发布候选证据（playground 216 / 2,438,462 B / `7d9295ac28f8…`）；⑨ 文档：cortex `DESIGN-INGESTION-AND-PLAYGROUND.md` Round 225、`packages/cortex-playground/README.md`（+2 可编译示例）；cortex-docs §236.425 / §85 / §83 / §122 / 附录 II；⑩ `pnpm check` 全绿、Lambertyan 两仓提交推送、CI 全绿、告警清零。

**验收读数**：playground 856 tests / 77 文件、全仓 12,821 / 700；pytest 4,922 passed / 51 skipped / 331 subtests；`card-sync.ts` 与 `cards-view.ts` 100/100/100/100；`coverage:gate` 518 文件 × 4 维（30 exempt、0 ratcheted）；导出普查 3,801 / 2,260 / 1,541 / 34 组；`manual:check` 11 页 / 112 例 / 3 表（93/93）；`pnpm check` exit 0；成本 ¥0（累计 ¥1090.109243）。

**风险与决策**：同步合并的是应答的 server 快照而非 client（同名合并按协议被拒，且必须在 vault 锁内重合并）；合并预览只读，真实写入仍走 `/api/cards/sync`；预览拒绝态的 detail 借用 `CardProblem.kind='bad-field'`，与 `putCard` 的具名措辞一致；表单 textarea 文本与其余字段同被 trim（与既有表单读取器一致），正文的 `<`/`&` 由页面转义保留。

## 86. 第 231 轮：playground 巩固工作台 `/consolidate` + `cortex-io` 全谱验收审计

**研究结论**：
1. 上轮把 core `consolidate()` 接到了宿主侧 `consolidateMemoryStore`，但门户仍无可视化入口：用户看不到「巩固前后每条记忆的 retrievability 如何变化、哪些被遗忘、哪些边被衰减」。竞品（Zep/Graphiti、Mem0、Letta ADE）的巩固逻辑都内嵌在服务端 worker，没有「上传快照即得前后读数」的无脚本审计台。本仓无脚本约束下的正确做法：快照 JSON 作为唯一输入，调用 core 同一个 `consolidate()` 一次，再从同一 store/graph 读回结果渲染静态页与服务器端 SVG。
2. 快照是外部输入，必须字段级具名校验并分阶段报错：结构（`now`/`memories`/可选 `accesses`/`forgettingThreshold`/`decay`）→ 记忆条目（`id`、`stability`>0、`difficulty`∈[1,10]、`lastAccessedAt` 必填；`value`/`confidence`/`sourceTrust`∈[0,1]、`type` 闭集、`tags` string[]、`reads` 非负整数，detail 带路径）→ accesses（引用必须存在于记忆集、`coactiveWith` 引用必须存在）；重复 id 具名拒绝。结构拒绝优先，一份快照不会把后一个问题藏在前面。
3. 读数要诚实：遗忘项 after 的 `stability`/`difficulty`/`retrievability`/`lastAccessed` 全为 `null`；边按 `coactiveWith` 去重（`\u0000` 键）、跳过自共现、权重取 decay 后的 `graph.edgeWeight()`；`decayedEdges` 直接用 core 返回计数。
4. SVG 图宽高钳制在 [0,1] 但打印值不钳制（>1 可见为数值超 1），遗忘项 after 空条 + `forgotten` + `pg-svg-verdict-bad`；行上限 `MAX_CONSOLIDATION_ROWS = 16`，caption 声明全量计数与截断；同读数同字节、全部源文本转义、无脚本。
5. `cortex-io` 全谱验收不能只看「有测试」：需要逐格式区分依据种类（官方套件 / 第三方语料 / 第三方夹具 / 竞品 oracle / 独立互操作 / 仅仓内测试），并公开 gap 清单。42 输入中 32 有外部依据（10 gap）、21 导出中 13 有外部依据（8 gap）。

**步骤**：① 新建 `consolidation.ts`（`consolidationOf`/`readConsolidation` + `ConsolidationReading`/行类型），`consolidation-view.ts`（`consolidationComponent`），`consolidation-svg.ts`（`consolidationDiagramOf`/`MAX_CONSOLIDATION_ROWS`/`ConsolidationDiagramView`）；② `portal.ts`：`renderConsolidatePage`、`numberOrDash`、记忆/边列表项与 `pg-*` 样式；`studio.ts`：`renderConsolidateFormPage` 与导航；`node/server.ts`：`GET/POST /consolidate`（`format=json` → `consolidate.json`）、`POST /api/consolidate?name=`；`index.ts` 导出；③ 测试：新建 `consolidation.test.ts`（16）、`consolidation-view.test.ts`（7）、`consolidation-svg.test.ts`（7）、`consolidation-routes.test.ts`（7）；④ 新建 `tools/io-spectrum-audit.py` 与 `tools/__tests__/test_io_spectrum_audit.py`（5），产出 `evidence/io-spectrum.json`；⑤ 基线：导出普查 rationale 追加 `Update (round 231)` 并重建（3,897 / 2,327 / 1,570 / 36 组）；`entry-guard` playground 根 64 文件 710,196 B、`./node` 73 文件 831,345 B；`guard:install` 8 包 1,716 文件 6,807 KiB；重发 `evidence/release-candidate-0.1.0.json`（playground 231 文件 / 2,609,432 B / `a2f5ec7c25d4…`）；⑥ 文档：cortex `packages/cortex-playground/README.md`（巩固工作台节 + 路由 + SVG 视图计数）；cortex-docs §236.431 / §86 / §128 / 附录 LO / `evidence/README.md`；⑦ `pnpm check` 全绿、Lambertyan 两仓提交推送、CI 全绿、告警清零。

**验收读数**：playground 909 tests / 82 文件、全仓 13,006 / 716；pytest 4,928 passed / 51 skipped / 331 subtests；`consolidation.ts`/`consolidation-view.ts`/`consolidation-svg.ts`/`studio.ts` 100/100/100/100；`coverage:gate` 533 文件 × 4 维（31 exempt、0 ratcheted）；导出普查 3,897 / 2,327 / 1,570 / 36 组；`manual:check` 12 页 / 114 例；`docs:crosscheck` 84/85（415 文档）；`pnpm check` exit 0；成本 ¥0（累计 ¥1,090.109243）。

**风险与决策**：校验分阶段并对每个字段给出路径，避免只报「invalid」；`forgettingThreshold` 的 `null` 表示内核默认而非 0（0 是有效阈值）；`decline` 不适用；图宽钳制不改打印值，避免读者把 >1 的读数误读为 1；`cortex-io` 审计的 kinds 定义写入证据，防止「外部依据」被宽泛解释。

## 87. 第 232 轮：`cortex-io` 全谱输入/导出外部验收（gap 清零）

**研究结论**：
1. 第 231 轮全谱审计留下 10 个输入 gap 与 8 个导出 gap，「有仓内测试」不等于「有外部独立依据」。最快补洞路径是复用现成独立实现作为读者/生产者：OWL API 5.5.0（OWL 三语法）、rdflib（SKOS 同构）、pySHACL（SHACL 正反例）、Python 标准库（csv/tsv/email/json/ElementTree）、python-markdown（HTML）、官方 OBO Graphs JSON Schema（Draft-4）、CommonMark 0.31.2 官方 652 例语料。
2. OWL API 5.5.0 的 `owlapi-distribution` 不内嵌依赖：需 37 jar（commons-rdf、javax.inject、slf4j、caffeine、hppcrt、xz、RDF4J **4.2.0**、guava、commons-io、jsonld-java、jackson、httpclient 等），RDF4J 5.3.3 与 OWL API 5.5.0 不兼容（`NoSuchFieldError: VERIFY_DATATYPE_VALUES`）；jar 不提交仓库，实时测试以 `OWLAPI_LIBS`（默认 `/tmp/owlapi-libs`）定位，CI 默认 run 7 常开测、`CORTEX_OWLAPI_LIVE=1` 才跑实时 2 测。
3. 导出验收必须先定独立期望：三 OWL 语法对同一参考本体必须给出同一份 21 公理摘要；SKOS 用 rdflib `isomorphic` 对 15 三元组期望图（注意 `skos:notation "A"` 解析为无 datatype 的 Literal，期望侧不能加 `xsd:string`）；SHACL 用 pySHACL 对合规/违规两图，断言 `resultPath` 集合；OBO Graphs 官方 schema 的 `$ref` 是 `urn:jsonschema:...`，必须用 `Draft4Validator`，2020-12 校验器会把 urn 当 URL 抓取。
4. 验收暴露出真实缺陷而非文档问题：Functional/OWL/XML 误把 OWL 2 关键字 `DataProperty` 写成 `DatatypeProperty`（OWL API 直接语法错误）；OWL/XML 的 AnnotationProperty domain 填充应为 `<IRI>` 而非 `<Class>`；Manchester 要求注解谓词先有 `AnnotationProperty:` 声明（可在使用前或后），三语法统一为「被使用但未声明」谓词输出声明；Markdown 需按 CommonMark 处理 ATX（0–3 缩进、闭合 `#`、空标题）、Setext、围栏内 `#` 忽略与反引号 info string 限制；TSV 不是 CSV：无引号，仅 `\t\n\r\\` 反斜杠转义、其余 `\x` 字面量，且要与导出器对称以支持往返。
5. Markdown 652 例中 7 例不一致（93,228,229,230,232,278,300）全部是块引用/列表项内标题（行式分段器未建模容器块），按「已知限制钉名 + 索引断言」记录，不假装通过。

**步骤**：① 新增 `tools/owlapi-oracle/OWLOracle.java`（`read`/`write` 两子命令、`FileDocumentSource` 显式格式）、`tools/export-oracle.py`（8 格式检查与 `--out/--check/--no-owl`）、`tools/__tests__/test_export_oracle.py`（9 测）；② 新增 `tools/fixtures/commonmark/spec.json` 与 `tools/fixtures/obographs-schema/obographs-schema.json` 及 manifest、`tools/__tests__/test_input_interop.py`（10 测）；③ 修 `packages/cortex-io/src/export/formats/owl.ts`（`PROPERTY_KEYWORD`、`undeclaredAnnotationPredicates`、domain/range 填充）；④ 修 `ingestion/adapters/text/markdown.ts`（ATX/Setext/围栏）与 `structured/{delimited,csv,tsv}.ts`（`quoting`、`unescapeTsvField`）；⑤ 更新三处已改测试（`owl.test.ts`、`adapters.test.ts`、`tsv.test.ts`）与 `test_io_spectrum_audit.py` 读数不变量；⑥ 更新 `tools/io-spectrum-audit.py` 依据表并重生成 `evidence/io-spectrum.json`（42/42、21/21、gap 空）、`tools/requirements-dev.txt` 增 `markdown`/`pyshacl`/`jsonschema`；⑦ 重发 `evidence/release-candidate-0.1.0.json`；⑧ 文档：cortex `packages/cortex-io/README.md`、`docs/DESIGN-INGESTION-AND-PLAYGROUND.md` §37；cortex-docs `docs/04` §236.432、`docs/07` §129、`docs/05` 附录 LP、§87、`evidence/README.md`；⑨ `pnpm check` 全绿、Lambertyan 两仓提交推送、CI 全绿、告警清零。

**验收读数**：tools pytest 4,945 passed / 54 skipped / 331 subtests；`cortex-io` 1,120 tests / 77 文件，全仓 13,009 / 716；`owl.ts`/`markdown.ts`/`delimited.ts` 100/100/100/100；`coverage:gate` 533 文件 × 4 维（31 exempt、0 ratcheted）；导出普查不变 3,897 / 2,327 / 1,570 / 36 组；`guard:install` 8 包 1,716 文件 6,814 KiB（io 360 文件 949 KiB）；`manual:check` 12 页 / 114 例；`docs:crosscheck` 84/85（415 文档）；发布候选 `matches`（8 包、31 门、publishable；io 360 / 4,049,607 B / `48d498dddd18…`）；`pnpm check` exit 0；成本 ¥0（累计 ¥1,090.109243）。

**风险与决策**：OWL API jar 不入库，实时测试 opt-in，提交的证据由常开测试锁定摘要与格式契约，避免 CI 依赖 JVM 下载；`unescapeTsvField` 保持模块内私有（不增导出、不增孤儿）；Markdown 7 例限制以索引断言固化，任何解析器改动导致集合变化都会显式失败；TSV 解析改动同时反向覆盖导出器往返，防止两端口径漂移。

## 88. 第 233 轮：Markdown 容器块模型 + playground 实时双端记忆卡片演示页

**研究结论**：
1. 第 232 轮 7 个 CommonMark 不一致例全部来自「行式分段器没有容器块模型」：块引用 `>` 与列表项标记会把其后内容重新定义一个缩进基准，且列表项内/块引用内的惰性续行、空项、有序列表起始编号与 Setext 下划线之间存在交互。补齐不能靠加正则，必须维护容器栈与 4 列 tab 制表位，按 CommonMark 的「继续容器 → 开新容器 → 叶子块」三阶段处理。
2. 浏览器端双端演示页的难点不是 UI，而是把「本地 IndexedDB 库 + 服务端卡片 API」放在**同一 origin** 且让脚本可被 CSP 严格固定：esbuild 0.28.2 把已构建的 `openCardVault`/`syncCardVault`/`cardSyncTransport`/`webLockPort` 与 `openBrowserStorage` 打成 IIFE 内联，CSP 用 `script-src 'sha256-…'`、`connect-src 'self'`、`default-src 'none'`；服务器只增加 `GET /live` 分支，其余复用 `createPlaygroundHandler`。
3. 验收必须用真实 Chromium 两次启动（同 profile 同 origin）而不是 jsdom：IndexedDB 持久化、`navigator.locks` 锁、`POST /api/cards/sync` 合并与忘记擦除只能在真实浏览器闭环；等待同步完成用 `window.__synced` 计数，避免本地 tombstone 已满足条件而同步尚未完成的竞态。
4. `SyncReport` 字段是 `appliedToLocal`/`appliedToRemote`/`conflicts`（无 `applied`），`MemoryCard` 用 `deleted` 而非 `forgotten`，服务端默认副本名 `'portal'`；页面/探针依真实类型编写而不是按猜测字段。
5. `tools/playground-server.mjs` 导入 `createPlaygroundHandler` 使该符号离开导出普查孤儿账本；基线 rationale 含历史追加句，应在基线 JSON 上追加 round 233 句并保持生成器文本为前缀，而不是改生成器（否则触发 `RATIONALE CONFLICT`）。

**步骤**：① 重写 `markdown.ts` 为容器块模型并补 3 测（`adapters.test.ts` 26 测、100/100/100/100）；② 新增 `tools/playground-live.mjs`、`tools/playground-server.mjs --live`、`packages/cortex-playground/test/browser/live-probe.mjs` 与证据 `live-run.json`；③ 新增 `tools/__tests__/test_playground_live.py` 3 测；④ 接入 `package.json test:browser`、`verify.yml`、README；⑤ 更新 `tools/export-census-baseline.json`（3,897 / 2,328 / 1,569，playground-surface 213）；⑥ 重发 `evidence/release-candidate-0.1.0.json`；⑦ `pnpm check` 全绿；⑧ 文档：cortex `docs/DESIGN-INGESTION-AND-PLAYGROUND.md` §38 与 §37 更正、两包 README；cortex-docs `docs/04` §236.433、`docs/07` §130、`docs/05` 附录 LQ、§88；⑨ Lambertyan 两仓提交推送、CI 全绿、告警 0。

**验收读数**：CommonMark 652/652（mismatch 空）；live 7/7（`persistsAcrossRestart: true`、`converged: true`，页面 151,097 B、脚本 143,919 B）；tools pytest 4,948 passed / 54 skipped / 331 subtests；cortex-io 1,123 / 77、全仓 13,012 / 716；`coverage:gate` 533 文件 × 4 维（31 exempt、0 ratcheted）；导出普查 3,897 / 2,328 / 1,569 / 36 组；`guard:entry` playground 64 文件 710,196 B、`./node` 73 文件 831,345 B；`guard:bundle` 0 增量；`guard:install` 8 包 1,716 文件 6,820 KiB（io 360 / 956 KiB）；`manual:check` 12 页 / 114 例；`docs:crosscheck` 84/85（415 文档）；发布候选 `matches`（8 包、31 门、publishable；io 360 / 4,076,654 B / `1c4ecc039bdd…`；playground 231 / 2,611,128 B / `c163816f4c2a…`）；`pnpm check` exit 0；成本 ¥0（累计 ¥1,090.109243）

**风险与决策**：容器模型保持输出契约不变（preamble/section-N 与 span 码点），只改分段；实时页脚本哈希随构建变化，探针与测试从工具输出解析并校验 CSP 一致；Chromium 探针在 CI 通过 `CORTEX_RESULTS_LIVE` 写 fresh 读数再与提交证据比对，防止覆盖；`createPlaygroundHandler` 离开账本后在基线 rationale 追加说明而非删除历史。

## 89. 第 234 轮：playground 实时双端页「Ask the memory」浏览器内问答（10 检查）

**研究结论**：
1. 产品侧缺口不在「有没有问答算法」而在「门户里能不能用」：`askKnowledge` 是已测试的确定性抽取式问答（停用词过滤、词频排序、top-3 引用），但第 233 轮实时页只展示卡片与同步；把 `askKnowledge` 打进同一份 CSP 固定的单文件脚本即可让「双端合并后的记忆可直接被提问并注明引用」成为浏览器内闭环，不需要新的包源码、不增加导出、不改 dist。
2. 墓碑语义必须在提问前强制：`askKnowledge` 本身不认墓碑，页面按 `card.deleted !== true` 过滤段落，才能保证「忘记的卡既不被读也不被引用」；探针用「忘记并同步后 `browser alpha` → `no-match`、`answer: null`、无引用」直接量到此性质。
3. 引用是 top-3 而非单一：同步后 `which server note?` 命中 `server-b`（score 2）与 `live-a`（score 1，仅命中 `note`），`citations` 为 `['server-b','live-a']`；检查应断言「首选引用是 `server-b`」而不是「引用恰为单元素」，否则会把正确行为判成失败。
4. 探针等待用确定性计数（`window.__asked` 递增）而不是文本轮询，避免「上一次答案文本还在 DOM 里」就把新问题误判为已完成。
5. 文档债也是产品债：设计文档 §7.4 的「no Q&A or ontology-reasoning view yet」已与代码不符（`POST /api/qa`、`qaComponent`/`renderQaPage`、`reasonOntology`/`reasoningComponent`/`renderReasoningPage` 均在），本轮更正为真实缺口（门户问答页面路由、推理组件路由）。

**步骤**：① `tools/playground-live.mjs` 导入 `askKnowledge`，新增 `#ask-form`/`#ask-question`/`#ask`/`#answer`/`#citations` 与 `ask()`（过滤墓碑、渲染答案/引用、写 `window.__lastAnswer`/`window.__asked`），更新头部注释与脚注；② `packages/cortex-playground/test/browser/live-probe.mjs` 新增 `ask()` 辅助与 3 项检查（共 10 项），`facts` 增三个答案；③ 重跑探针生成 `live-run.json`（10/10，`persistsAcrossRestart: true`、`converged: true`）；④ `tools/__tests__/test_playground_live.py` 增控件与标题断言；⑤ `packages/cortex-playground/README.md` 的 Live 段更新；⑥ `cortex` 仓 `docs/DESIGN-INGESTION-AND-PLAYGROUND.md` §7.4 更正 + §39；⑦ cortex-docs：`docs/04` §236.434、`docs/07` §131、`docs/05` 附录 LR、§89；⑧ `pnpm check` 全绿；⑨ Lambertyan 两仓提交推送、CI 全绿、告警 0。

**验收读数**：live 探针 **10/10**（页面 154,123 B、脚本 146,407 B、SHA-256 `dxnH3wgJuh/hzLo+g4l5JwICyHndeDuMqNoz+NR2mKI=`，`persistsAcrossRestart: true`、`converged: true`）；`test_playground_live.py` 3 测通过；`pnpm check` exit 0；tools pytest 4,948 passed / 54 skipped / 331 subtests；cortex-io 1,123 / 77、全仓 13,012 / 716；`coverage:gate` 533 文件 × 4 维（31 exempt、0 ratcheted）；导出普查 3,897 / 2,328 / 1,569 / 36 组；`guard:install` 8 包 1,716 文件 6,820 KiB；发布候选重发 `matches`（8 包 31 门 publishable；playground README 更新使包摘要变为 231 文件 / 2,611,500 B / `0b1d58873c5b6c8d…`，io 不变 360 / 4,076,654 B / `1c4ecc039bdd…`）；成本 ¥0（累计 ¥1,090.109243）。

**风险与决策**：不新增导出、不改包源码（dist 未变），因此导出普查与 entry/bundle 守卫不变；但 playground README 在包文件内，发布候选证据需重发（playground 摘要 `c163816f4c2a…` → `0b1d58873c5b6c8d…`，字节 2,611,128 → 2,611,500）；CSP 仍为单脚本 SHA-256，页面新增表单由 `preventDefault` 处理且 `form-action 'none'` 不变；引用语义为 top-3，检查断言首选引用而非唯一引用；`window.__asked` 为探针专用调试钩子，与第 233 轮的 `window.__synced` 同模式。

## 90. 第 235 轮：门户 `/qa` 与 `/reasoning` 页面路由 + 语料读取普查配对计时

**研究结论**：
1. 产品缺口是「算法有、API 有、页面没有」：`POST /api/qa`、`POST /api/reasoning`、`renderQaPage`、`renderReasoningPage`、`qaComponent`、`reasoningComponent` 早已存在并单测覆盖，门户却只有 JSON API 没有表单页。补齐只需复用 `readStudioForm` 同款 multipart 解析模式加四条路由与两个无脚本表单渲染函数，不改任何算法、不改输出契约。
2. 表单解析必须容忍浏览器空文件输入（`filename=""`）并把「无来源」当作合法结果（`no-passages`）而不是 400；确定性的行规则（`id: ` 命名、`pasted-N` 按非空行位置、文件行 `file-N`、粘贴先于文件）使同一输入的引用 id 可复算。
3. 竞品对照（联网检索 2026-12-31）：WebProtégé/Protégé 为 Java OWL 编辑器与推理器插件（需后端进程）；Stardog Voicebox 依赖 LLM 将自然语言翻译成 SPARQL 并调用图库（云/自托管）；GraphDB Workbench / YASGUI / Zazuko 笔记本为 SPARQL 控制台或 IDE 扩展。没有一家以「CSP 封闭、无脚本、同源单页表单」提供确定性抽取式问答（答案句 + 段落 id 引用）与声明式本体闭包推理（祖先链、继承属性、未声明引用、环警告）并可即测即得。
4. 全仓 pytest 的计时断言 `storedMs >= assembleMs` 失败不是负载问题而是**估计器顺序偏差**：原实现 `fastest(assemble)` 三轮后再 `fastest(stored)` 三轮，后测者继承更热的 JIT，min 反而更低（1860.5 vs 1902.61）。把两条路径放进同一重复内交替、奇偶轮次对调顺序，才是「同一机器状态取最小值」的正确估计器；比放宽断言或加重试更真实。

**步骤**：① `portal.ts` 新增 `renderQaFormPage`、`renderReasoningFormPage`；② `index.ts` 导出两者；③ `studio.ts` 导航加 `/qa`、`/reasoning`；④ `server.ts` 新增 `readQaForm`、`readReasoningForm` 与四条路由；⑤ 新增 `qa-reasoning-routes.test.ts` 7 测；⑥ `README.md` 两节补路由与行规则；⑦ `tools/corpus-read-census.mjs` 改配对计时；⑧ 重建并追加导出普查基线 rationale（3,899 / 2,332 / 1,567，分组 211）；⑨ 重发发布候选证据；⑩ `pnpm check` 全绿；⑪ 文档：cortex `docs/DESIGN-INGESTION-AND-PLAYGROUND.md` §7.4 更正 + §40；cortex-docs `docs/04` §236.435、`docs/07` §132、`docs/05` 附录 LS、§90；⑫ Lambertyan 两仓提交推送、CI 全绿、告警 0。

**验收读数**：路由测试 7 passed；`cortex-playground` 916 tests / 83 files、全仓 13,019 / 717；tools pytest 4,948 passed / 54 skipped / 331 subtests；`pnpm check` exit 0（17m31s）；`coverage:gate` 533 文件 × 4 维（31 exempt、0 ratcheted）；导出普查 3,899 / 2,332 / 1,567 / 36 组；`guard:entry` 64 文件 713,260 B 与 73 文件 839,074 B；`guard:bundle` 全 `+0`；`guard:install` 8 包 1,716 文件 6,825 KiB（playground 231 / 603 KiB、io 360 / 956 KiB）；`manual:check` 12 页 / 114 例 / 97/97 / 24 specifier；`docs:crosscheck` 84/85（415 文档）；`corpus:census` ratio 0.15x（read 297.45 / assemble 2000.93 / stored 2099.49 ms）；发布候选 `matches`（8 包 31 门 publishable；playground 231 / 2,634,178 B / `609dd63672e8…`；io 360 / 4,076,654 B / `1c4ecc039bdd…`）；成本 ¥0（累计 ¥1,090.109243）。

**风险与决策**：页面路由复用既有渲染与算法，不改 dist 之外的契约（dist 随源码更新，发布候选已重发）；`qa-reasoning-routes.test.ts` 用真实 socket 与真实 handler，不 mock；计时修复只改估计器不改断言，且仍测公开方法 `askStored()`；零成本 `expand-population-retrieval` 仍缺运行器/workflow 入口，未强行派发。

## 91. 第 236 轮：门户 `/qa` 打通「任意格式语料上传 → 解码分块 → 抽取式问答 + chunk 级引用」

**研究结论**：
1. 第 235 轮 `/qa` 只能吃粘贴行或纯文本文件，等于把 `cortex-io` 的 42 个解码器挡在问答之外——「全量知识提取的门户」缺的正是「提取结果能被立即提问」这一环。`readChunks` 已把任意上传解成统一 chunk 契约（id/kind/span/text/labels/cells），把每个非空 chunk 的 text 作为段落、id 为 `chunk:<chunk id>` 追加在粘贴与文件段落之后，就能复用既有 `askKnowledge`（确定性抽取、top-3 引用、平局保序），不用新增算法或导出。
2. 引用粒度必须落在解码单元上：Markdown 章节（`section-0`）、CSV 行（`row-2`）、Turtle 三元组（`triple-1`）都带自己的 id，问题答案引用到该 id 才能让用户回读源块；这也是与竞品（对话式 RAG 的 [n] 编号引用、按向量相似度排序）在语义上最大的区别。
3. 空 chunk 文本（某些行式解码器）必须跳过而不能变成空段落：`text.trim() === ''` 的 chunk 不进段落，导致「解码成功但无可答文本」时落到 `no-passages` 并给出自己的句子（No passage was offered…），而不是误导性的 no-match。
4. 答案页应展示解码读数本身：复用 `chunksComponent` 画出格式、块数、锚点、块种类徽标与拒绝，与 `/chunks` 巡检器同一口径，用户一眼能看出答案是建立在哪些解码块上；这也是「门户展示 Cortex 全部能力」的最小落点。
5. 竞品对照（2026-12-31 联网检索）：LlamaIndex/LangChain 文档问答模板与 pdf-qa-sys、docqa、doc-qa-portal 等开源 RAG 门户共同形态是「单一文本切分器 + 向量/BM25 检索 + LLM 生成 + [n] 编号引用」，依赖模型 key 与向量库，分块不感知数据源语法；Unstructured/Docling 只做布局感知抽取不做问答。本仓以解码器 chunk 为唯一分块来源、CSP 封闭无脚本、无模型调用，并以真实 socket 测试固定多格式行为。已识别欠缺：文档版本过滤、重叠块去重与重排（MMR/交叉编码器）、生成式答案句级 span 高亮——记入设计文档 §7.4，不假装已具备。

**步骤**：① `portal.ts` 的 `renderQaFormPage()` 增 `corpus` 文件域与规则说明，`renderQaPage(answer, corpus?)` 增语料面板（`chunksComponent`，拒绝时抛出）、`Citations:` 行、`no-passages` 单句；② `server.ts` 的 `readQaForm` 解析 `corpus`（空 filename 视为未选、重复 400），新增模块私有 `corpusPassages`（`readChunks` → 拒绝 400 `the corpus did not decode: …` / 非空 chunk → `chunk:<id>`），`POST /qa` 追加 chunk 段落并传入语料读数；③ `qa-reasoning-routes.test.ts` 增 4 测并更新表单断言，`qa-view.test.ts` 增 2 测；④ README 更新（Questions 与 Universal chunk inspector 两节）；⑤ 重发 `evidence/release-candidate-0.1.0.json` 并 `--check`；⑥ `pnpm check` 全绿；⑦ 文档：cortex `docs/DESIGN-INGESTION-AND-PLAYGROUND.md` §7.4 更正 + §41；cortex-docs `docs/04` §236.436、`docs/07` §133、`docs/05` 附录 LT、§91；⑧ Lambertyan 两仓提交推送、CI 全绿、告警 0。

**验收读数**：`qa-reasoning-routes.test.ts` 11 passed、`qa-view.test.ts` 7 passed；`cortex-playground` 922 tests / 83 files、全仓 13,025 / 717；tools pytest 4,948 passed / 54 skipped / 331 subtests；`pnpm check` exit 0；`coverage:gate` 533 文件 × 4 维（31 exempt、0 ratcheted）；导出普查 3,899 / 2,332 / 1,567 / 36 组；`guard:install` 8 包 1,716 文件 6,827 KiB（playground 231 / 606 KiB、io 360 / 956 KiB）；`manual:check` 12 页 / 114 例；`docs:crosscheck` 84/85；发布候选 `matches`（8 包 31 门 publishable；playground 231 / 2,644,704 B / `887f2e71702cc…`；io 360 / 4,076,654 B / `1c4ecc039bdd…`）；成本 ¥0（累计 ¥1,090.109243）。

**风险与决策**：不新增算法与导出，只做容器（`chunksComponent`）与段落来源扩展，因此导出普查不变；`chunk:` 前缀避免与 `pasted-N`/`file-N`/命名段落冲突，同时保留解码器 id 可回读；语料拒绝与重复字段一律 400 具名，空 chunk 不进段落以保持 `no-passages` 语义；答案仍是源文本子串，与「无模型调用、可复算」的既有承诺一致；文档版本过滤、重排与 span 高亮作为已识别缺口记录，不纳入本轮。

## 92. 第 237 轮：门户 `/reasoning` 打通「RDF/OWL 上传 → 统一三元组标签 → 声明子集映射 → 透明计数」

**研究结论**：
1. 第 235/236 轮的推理页只能提交声明式 JSON，与「全量知识提取门户」相悖：用户手里的 `.ttl`/`.owl`/`.ofn` 必须先手写 JSON 才能推理。`cortex-io` 已把 9 种 RDF/OWL 语法解成同一形状的 `symbol` chunk（labels 为解析后的 subject/predicate/object/objectKind），因此无需再写语法解析器——按标签取三元组即可把注册表支持的所有 RDF/OWL 语法纳入同一映射。
2. 映射只取 `reasonOntology` 真正计算的声明子集（类的 `rdf:type`、具名 `subClassOf`、对象/数据属性 `rdf:type`、具名 `domain`/`range`），其余三元组（标签、个体、匿名限制、等价类）一律计入 `ignored`；缺「恰好一个 domain 与一个 range」的属性无法写成 `ReasoningProperty`，省略并计入 `droppedProperties`——计数在页面展示，避免把不完整模型当完整模型。
3. 拒绝语义必须严格：注册表拒绝原样传播；解码返回部分 chunk 且带 refusal（Turtle 部分语法错误）整体拒绝，不做「部分图推理」；解码成功但无三元组标签（如 Markdown）为 `no-triples`；图里没有任何类声明为 `no-classes`；同一帖子同时给 JSON 与本体文件视为歧义 400，重复 `ontology` 字段 400，空 filename 视为未选。
4. 确定性：类、父类、属性排序后输出，同一组公理不同书写顺序得到同一文档；`owl:Ontology` 主语作文档 id，否则取文件名（去目录、去扩展名），便于结果复算与对比。
5. 竞品对照（2026-12-31 联网检索）：Protégé Desktop（OWL API + HermiT/Pellet/ELK）与 WebProtégé 支持 RDF/XML/Turtle/OWL/XML/OBO 上传并有完整 OWL 2 DL 分类/解释，但需桌面 JVM 或服务端/账号；GraphDB/Stardog 需图数据库服务；OWL API/owlready2 需脚本环境。Cortex 的诚实定位是「单页无脚本、无模型调用、42 解码器统一三元组契约 + 导入审计与逐项拒绝」，DL 推理深度仍非 SOTA（限制/等价类/属性链不推理，计入 ignored）——记入设计文档 §7.4，不假装具备。

**步骤**：① 新建 `ontology-source.ts`（`readOntologySource`、摘要类型；四类公理映射与拒绝；类型仅导出摘要以不新增孤儿）；② `portal.ts` 表单加 `ontology` 域与规则说明，`renderReasoningPage(reasoning, source?)` 增摘要面板（私有组件，目录拒绝时抛错）；③ `server.ts` 的 `readReasoningForm` 改判别联合并支持 `ontology`（歧义/重复 400），`POST /reasoning` 接入导入与 400 拒绝；④ 测试：新增 `ontology-source.test.ts` 8 测（模块覆盖 100%），`qa-reasoning-routes.test.ts` +3 测、`reasoning-view.test.ts` +2 测；⑤ README 更新推理章节；⑥ 重建导出普查基线并附注第 237 轮；⑦ `prettier → pnpm build → --emit 证据 → 全仓 pnpm check`；⑧ 文档：cortex `docs/DESIGN-INGESTION-AND-PLAYGROUND.md` §7.4 + §42；cortex-docs `04` §236.437、`07` §134、`05` 附录 LU、§92；⑨ Lambertyan 两仓提交推送、CI 全绿、告警 0。

**验收读数**：`ontology-source.test.ts` 8 passed（100% 四维覆盖）、`qa-reasoning-routes.test.ts` 14 passed、`reasoning-view.test.ts` 8 passed；`cortex-playground` 935 tests / 84 files；导出普查 3,901 / 2,334 / 1,567 / 36 组（`--check` 通过，门测试 24 测）；发布候选 `matches`（8 包 31 门 publishable；playground 234 文件 / 2,685,950 B / `3175297e6da2a…`；io 360 / 4,076,654 B / `1c4ecc039bdd…`）；全仓 `pnpm check` exit 0（17m20s；全仓 13,038 tests / 718 files；tools pytest 4,948 passed / 54 skipped / 331 subtests；`coverage:gate` 534 files × 4 维 / 31 exempt / 0 ratcheted；`guard:install` 8 包 1,719 文件 6,837 KiB，playground 234/616 KiB；`manual:check` 12 页 / 114 例 / 97/97；`docs:crosscheck` 84/85，415 文档）；成本 ¥0（累计 ¥1,090.109243）。

**风险与决策**：不新增语法解析器、不引入 npm 依赖，完全复用注册表解码器与标签契约；不做部分图解推理，宁可整体拒绝；`ignored`/`droppedProperties` 两项计数在页面公开，避免「静默丢公理」；DL 推理缺口明示为后续接入 `cortex-core/ontology` closure/shapes 或 OWL API 基准的路径；类型收窄为模块私有避免新增孤儿，仅两个有调用方符号进入普查。

**附带修复**：全仓门禁首跑失败于语料读数普查（`storedMs` 1845.21 < `assembleMs` 1986.82）。根因是挂钟时间把满仓并行测试的调度抢占计入分解恒等式；改为 `process.cpuUsage` 进程 CPU 时间后 read 347.4 / assemble 1854.9 / stored 2564.36 ms、ratio 0.19x，11 测通过；断言未放宽。

## 93. 第 238 轮：门户推理扩三条 OWL 公理（等价类组 / 子属性收紧 / 不相交矛盾）

**研究结论**：
1. 第 237 轮的声明式推理器只认 `subClassOf`/`domain`/`range`，等价类、属性层级与不相交都被计为 `ignored`；OWL 2 RL 规则表（W3C OWL 2 Profiles 表 4–9）中 `prp-spo1`（子属性可转用于超属性）与 `cls-com`（不相交类矛盾）是两条无需 tableau 即可实现的规则，与现有闭包视图相容——这是最小代价提升推理深度的一项。
2. `subPropertyOf` 的方向必须按语义写：使用子属性蕴含使用超属性，因此子属性**收紧**而非放宽 domain 许可（类继承属性当且仅当属性自身 domain 与所有已声明超属性 domain 都在类闭包内）；第一版写成「任一超属性命中即继承」与 OWL 语义相反，已改回并用四层链测试固定。
3. 等价类用并查集归组，组根取最小 code point 保证与语句顺序无关；环检测必须在**商图**上做——把 `A ≡ B` 判为环是错的，只有 `A subClassOf A` 或组间路径回到自身才是环。组内成员共享祖先、属性与不相交性。
4. 不相交只处理具名 `owl:disjointWith`（对称、去重、按 code point 排序），闭包（自身 + 等价组 + 祖先）两端同现即不可满足；`owl:AllDisjointClasses` 列表、类表达式、属性链（`prp-spo2`）仍计 `ignored`，不假装具备。
5. 导入映射对 `equivalentClass`/`disjointWith` 双向写入（文档每类一条记录），`subPropertyOf` 写子属性；仅被等价/不相交引用的类计入 `undeclared`。
6. 呈现：摘要七项 metrics（ontology/classes/properties/links/undeclared/equivalents/contradictions）+ 两徽标（`cyclic|closed`、`contradicted|consistent`），目录拒绝时抛错；矛盾逐行红字（`X is both A and B` / `X is disjoint with itself`），类显示 `≡` 等价与 `⊑` 超属性。
7. 竞品对照（2026-12-31 联网检索）：OWL API `Reasoner` 接口提供 `getEquivalentClasses`/`getInconsistentClasses`/`getSuperClasses`；HermiT（hypertableau）声明通过 OWL 2 直接语义一致性测试；pg_ripple 的 RL 套件 66 规则通过 62（93.9%，XFAIL 为 `prp-spo2`/`scm-sco`/`eq-diff1`/`dt-type2`）。Cortex 仍非 DL 推理器，定位为「可核对的声明式推理与检测」，缺口记入设计文档 §7.7。
8. 性能探针（未采纳）：`cortex-core/ontology` 的 `materializeRl` 在 n=20/60/120（99/299/599 quads）耗时 1.2s/11.5s/66.5s、导出 745/5805/22395 三元组、迭代 6/7/8——全闭包在中等本体上过慢且引入大量推导三元组，故不在请求路径接入 `materializeRl`，改做三条公理的增量实现。

**步骤**：① 重写 `reasoning.ts`（`equivalenceGroups` 并查集、`ancestorsOfGroup`、商图 `groupIsCyclic`、`superPropertiesOf`、`disjointPairs` 与 `contradictions`；`checkIdList` 统一拒绝消息）；② `ontology-source.ts` 增三条映射与 `undeclared` 扩展；③ `reasoning-view.ts` 七 metrics + 两徽标（`equivalencePairCount` 去重计数）；④ `portal.ts` 矛盾列表与 `≡`/`⊑` 渲染；⑤ `index.ts` 导出 `ReasoningContradiction`；⑥ 测试 5 个文件 +10 测（`reasoning.ts` 四维 100%）；⑦ README 与英文设计文档 §7.7/§7.4；⑧ 重建导出普查基线并附注第 238 轮；⑨ `prettier → pnpm build → --emit 证据 → 全仓 pnpm check`（首跑 `guard:entry` 预算超 27,283 B，按 1.08 规则重导为 782 KiB；第二次跑 `test_corpus_read_census.py` 分解对倒置 0.04%，加每次采样前完整 GC 与 5 次交替采样后第三次通过）；⑩ 文档：`04` §236.438、`07` §135、`05` 附录 LV、§93；⑪ Lambertyan 两仓提交推送、CI 全绿、告警 0。

**验收读数**：`reasoning.test.ts` 16、`reasoning-view.test.ts` 10、`ontology-source.test.ts` 9、`qa-reasoning-routes.test.ts` 15、`server.test.ts` 35 全过；`reasoning.ts` 四维覆盖 100%；`cortex-playground` 945 tests / 84 files，全仓 13,048 / 718；导出普查 3,902 / 2,336 / 1,566 / 36 组（`--check` 通过，无新孤儿）；发布候选 `matches`（8 包 31 门 publishable；playground 234 文件 / 2,730,925 B / `9078448a44fe8f…`；io 360 / 4,076,654 B / `1c4ecc039bdd…`）；`guard:entry` 65 文件 742,123 B → 预算 782 KiB；全仓 `pnpm check` 读数：`pnpm check` exit 0（13m28s；全仓 13,048 tests / 718 files；tools pytest 4,948 passed / 54 skipped / 331 subtests；`coverage:gate` 534 files × 4 维 / 31 exempt / 0 ratcheted；`guard:install` 8 包 1,719 文件 6,847 KiB，playground 234/626 KiB；`manual:check` 12 页 / 114 例 / 97/97；`corpus:census` read 323.38 / assemble 1926.15 / stored 2310.24 ms / ratio 0.17x；`docs:crosscheck` 84/85，415 文档）；成本 ¥0（累计 ¥1,090.109243）。

**风险与决策**：不接入 `materializeRl`（实测过慢、推导三元组膨胀）；不处理 `AllDisjointClasses`/属性链/类表达式，直接计 `ignored` 并在页面公开；等价类只做具名合并、不折叠概念表达式；`equivalentClass`/`disjointWith` 双向写入换取每类记录自洽；预算按 1.08 规则重导而非压注释或缩功能。

**附带修复（门禁）**：① `guard:entry` 便携根入口闭包 65 文件 **742,123 B（724.7 KiB）** 超出第 233 轮记录的 715 KiB → 按 1.08 余量规则重导为 **782 KiB**（800,768 B）并注明第 238 轮读数。② 第二次全仓 `pnpm check` 停在 `test_corpus_read_census.py`：`storedMs` **1800.91** < `assembleMs` **1801.62**（0.04% 倒置）——CPU 时间已排除宿主机争抢，但两条臂采样起点堆状态不同，GC CPU 归属不均；`corpus-read-census.mjs` 改为每次计时采样前完整 GC（`--expose_gc` 经 `vm.runInNewContext('gc')`，在计时窗口外），分解对采样 3→**5** 次交替，单臂仍 3 次最小值；断言未放宽，11 测 110 s 通过。

## 94. 第 239 轮：门户展开 `owl:AllDisjointClasses` 列表 + `/qa` 证据面板（答案句 span 高亮）

**研究结论**：
1. 第 238 轮把 `owl:AllDisjointClasses` 列表计为 `ignored` 是诚实的，但留下了与 W3C 映射不一致的缺口：W3C《OWL 2 Mapping to RDF Graphs》表 1 规定 **n > 2** 的 `DisjointClasses(CE1 … CEn)` 正是 `_:x rdf:type owl:AllDisjointClasses .` + `_:x owl:members T(SEQ …)`（列表到 `rdf:nil`），只有二元公理才直接写 `owl:disjointWith`；反向映射（§3.2.5 表 16）对 n ≥ 2 的 `owl:members` 列表都还原为 `DisjointClasses`。RDF/XML 与 Turtle 用户上传的多半是列表形态，只认逐对 `owl:disjointWith` 等于把最常用的 n 元写法静默丢掉。
2. 展开应放在**导入层**而不是推理器：`reasoning.ts` 的契约是每个类一条 `disjointWith` 列表，把列表走成两两对称条目后，既有的闭包矛盾检测、摘要 `contradictions` 计数与红字渲染全部复用，推理器一行不改、导出面不增（两个私有函数 `resolveList`/`isDisjointListTriple`）。
3. 记账必须精确：已解析列表的类型、`owl:members` 与每个列表节点的 `rdf:first`/`rdf:rest` 是「被读过」的三元组，不应再算 `ignored`；而悬空列表（缺 `first` 或 `rest`）、成环列表（`rdf:rest` 指回链上已有节点）、匿名类表达式成员、列表外三元组与 `owl:AllDisjointProperties` 列表都要继续算 `ignored`——否则「忽略计数」就不再是页面公开的诚实账本。解析失败时**一个三元组也不消费**。
4. 证据展示是「生成式答案与 span 高亮」缺口的可控一半：答案句按定义是首选段落文本的子串（`bestSentence` 取的就是段落里的句子），所以定位只需 `indexOf`，无需第二个排序或二次对齐；段落其余文本按前后两段各自 `escapeHtml`，标记只包转义后的句子本身。四种情形（无答案、未传段落、引用无命中段落、句不在段内）一律省略面板，页面不用猜测画框。
5. 面板由 `renderQaPage(answer, corpus?, passages?)` 的**可选第三参**开启，只有 `POST /qa` 把答题用的同一列表传入；`/api/qa` 仍只回 `{answer}`，不把段落文本塞进 API 响应。样式只用 `.pg-evidence*` 四类，CSP 不变、无脚本。
6. 竞品对照（联网检索 2026-12-31）：W3C 映射表 1/表 16 是列表语义的权威依据；OWL API 把列表解析为 n 元 `OWLDisjointClassesAxiom`（`getDisjointClasses`），HermiT/Pellet/ELK 做完整一致性与解释——Cortex 仍只做具名类两两展开的声明式检测；RAG 门户（LlamaIndex/Haystack 模板、Perplexity 类）的证据是检索片段 + 生成句 + 引用，高亮多靠前端匹配或语义对齐，答案非源文子串、不可逐字节复算；Cortex 的 Evidence 面板无模型调用、可复算，附录 LW 只记机制差异不记 SOTA 得分。

**步骤**：① `ontology-source.ts`：常量 `RDF_FIRST`/`RDF_REST`/`RDF_NIL`/`OWL_ALL_DISJOINT_CLASSES`/`OWL_MEMBERS`、`resolveList`/`isDisjointListTriple`、预扫 `firstOf`/`restOf`/`allDisjointNodes`、`owl:members` 列表展开成两两对称 `disjointWith`、主循环 `if (!supported && !isDisjointListTriple(...)) ignored += 1`，更新文件头文档注；② `portal.ts`：`renderQaPage` 增加可选 `passages`，私有 `evidencePanel`，样式 `.pg-evidence`/`.pg-evidence-id`/`.pg-evidence-text`/`.pg-evidence-mark`，import 类型 `Passage`；③ `server.ts`：`POST /qa` 传 `passages`；④ 测试：`ontology-source.test.ts` 增 2 测、`qa-view.test.ts` 增 1 测、`qa-reasoning-routes.test.ts` 加段落与语料两处面板断言；⑤ `README.md` 两节改写；⑥ 重建并同步 cortex 设计文档 §7.3/§7.7/§44；⑦ 重发发布候选证据（README 改动计入包字节）与全仓 `pnpm check`；⑧ cortex-docs 四份文档（04/07/05/PLAN）；⑨ 以 Lambertyan 提交推送两仓。

**验收读数**：`ontology-source.test.ts` 11 passed、`qa-view.test.ts` 8 passed、`qa-reasoning-routes.test.ts` 15 passed；`ontology-source.ts` 四维覆盖 100/100/100/100；`cortex-playground` **948 tests / 84 files**（+3），全仓 **13,051 / 718**；导出普查 **3,902 / 2,336 / 1,566 / 36 组** 不变；发布候选 `matches`（8 包 31 门 publishable；playground 234 文件 / **2,747,129 B** / `8fa73089461eaa…`；io 360 / 4,076,654 B / `1c4ecc039bdd…`）；全仓 `pnpm check` exit 0（13m22s；全仓 13,051 tests / 718 files；tools pytest 4,948 passed / 54 skipped / 331 subtests；`coverage:gate` 534 files × 4 维 / 31 exempt / 0 ratcheted，playground 75 files 99.79/99.44/99.65/99.87；`guard:install` 8 包 1,719 文件 6,851 KiB，playground 234/630 KiB；`manual:check` 12 页 / 114 例 / 97/97；`corpus:census` read 297.27 / assemble 1927.45 / stored 2177.85 ms / ratio 0.15x；`docs:crosscheck` 84/85，415 文档） 首跑 `pnpm check` 停在 `tools/__tests__/test_release_candidate.py::test_check_accepts_the_tree_the_candidate_was_frozen_from`（证据在 README 改动前发出：playground unpacked 2,746,240 → 2,747,129 B、digest `44752336…` → `8fa73089…`），重发证据后 `--check` 匹配并重跑全绿；不是放宽断言，是把「先改完包内文件再发证据」的顺序纠正。

**风险与决策**：不把列表解析塞进推理器（契约不变、检测口径不变）；只展开具名类成员，匿名成员、悬空/成环列表、`AllDisjointProperties` 继续计 `ignored` 并在页面公开；不把面板放进 `qaComponent`（组件树不携带用户文本的既有原则不变，文本仍在 `portal.ts` 外转义）；`/api/qa` 响应不扩；「生成式答案」仍留待单独评估（需模型调用与费用批准，读者层 DeepSeek 不变）。

## 95. 第 240 轮：门户 `/consolidate` 支持多步巩固调度（`steps`）与幸存曲线 SVG

**研究结论**：
1. 上轮列出的缺口「宿主侧巩固调度器 UI」：单批快照只能看「一批访问之后」，看不到「宿主在多天里多次调用 consolidate」的演化——这正是 host 侧调度（cron/worker 反复调用同一 store）的真实形态。竞品里 MemoryBank（Zhong et al., AAAI 2024）每次记忆更新都按艾宾浩斯指数衰减 `R = e^(-t/S)` 并更新强度 S；FSRS（open-spaced-repetition / Anki）按 DSR 三参数调度复习（FSRS-4.5/6 用幂律曲线，FSRS-6 拟合 decay）；Mem0 的 Memory Decay 是**检索时打分缩放**（0.3×–1.5×，不删除，每记忆保留最近 20 次访问）；Generative Agents（Park et al. 2023）的 recency 是 0.995/小时的排序衰减（不删除）。没有一家提供「上传多步调度 → 逐步可复算读数 + 幸存曲线」的审计台。
2. 语义必须与 kernel 一致：`consolidate(store, graph, accesses, {now})` 对同一 Map/Graph 反复调用即可演化——被遗忘的记忆从 Map 删除，故其后任何一步都不再存在；共激活边在后续步骤被 `graph.decay(now)` 衰减。读数不得另造模型：每步调用一次 kernel、随后从同一个 store/graph 回读。
3. **跳过访问必须公开**：kernel 对指向已删除记忆的访问是 `if (!mem) continue`，`stats.strengthened` 只计真正生效的访问；调度读数用 `skipped = accessCount − applied` 逐步与总计公开这一差额，避免「访问了但没生效」被静默吞掉。
4. 校验不复制：把快照臂的读取抽成私有 `parseJsonObject`/`readOptions`/`readMemories`/`priorStates`/`rowsOf`/`edgesOf`（`readAccess` 改收 `at` 路径字符串），两个读取器共用同一实现，拒绝原因与路径语义只有一处定义；调度只增加 `invalid-steps`/`invalid-step`/`invalid-step-time`/`non-monotonic-step-time`/`invalid-step-accesses` 五类结构拒绝，访问详情写明 `steps[i].accesses[j]`。
5. 时间非降序是调度有意义的必要条件（时间倒退会让 decay 与遗忘顺序自相矛盾），所以 `non-monotonic-step-time` 是具名拒绝；等时（两步同一 `now`）允许。时间戳仍全部来自输入，不读时钟，同一调度恒等复算。
6. 可视化用**幸存曲线**：每步一列，轨道高度 = 初始记忆数，保留条 + 当步遗忘的红色帽段（`-k` 标签），列下 `+Xd` 天偏移（相对首步，避开时区），`MAX_SCHEDULE_STEPS` = 24 截断并在 caption 说明；零记忆快照画空轨道（不做除零）；每列 `<title>` 带逐步计数供悬停与辅助技术。
7. 上传判定只看「JSON 对象是否带 `steps` 键」：畸形 `steps` 交给调度读取器具名拒绝，而不是被快照臂报 `invalid-now`；畸形 JSON 与非对象保持 `malformed-json`/`not-an-object`（文档名词按各臂写明 snapshot/schedule）。`format=json` 附件命名 `consolidate-schedule.json` 且包在 `{schedule}` 下，API 路由同形，避免把调度读数误当快照读数读取。

**步骤**：① `consolidation.ts`：重构共享助手（`parseJsonObject`/`readOptions`/`readMemories`/`priorStates`/`rowsOf`/`edgesOf`，`readAccess` 收 `at`）；新增 `ConsolidationScheduleStepRow`/`ConsolidationScheduleReading`/`consolidationScheduleOf`/`readConsolidationSchedule`/`isConsolidationSchedule`；② `consolidation-view.ts`：`consolidationScheduleComponent`；③ 新 `consolidation-schedule-svg.ts`：`consolidationScheduleDiagramOf`、`MAX_SCHEDULE_STEPS`、`ConsolidationScheduleDiagramView`；④ `portal.ts`：`renderConsolidateSchedulePage` + 私有 `consolidationStepItem`；⑤ `studio.ts`：表单页说明调度上传；⑥ `node/server.ts`：`POST /consolidate` 与 `POST /api/consolidate` 分派两臂；⑦ `index.ts` 导出；⑧ 测试 4 文件 +21 测（含新 SVG 测试文件）；⑨ README（顶部、路由段、巩固章节新增「Consolidation schedules」小节）与 cortex 设计文档 §45；⑩ 导出普查基线重建 + rationale（`playground-surface` 210→213，三新孤儿登记）；⑪ 构建 → 重发发布候选证据 → 全仓 `pnpm check`；⑫ cortex-docs 四份文档（04/07/05 附录 LX/PLAN）；⑬ 以 Lambertyan 提交推送两仓。

**验收读数**：`consolidation.test.ts` 23 passed、`consolidation-view.test.ts` 13 passed、`consolidation-schedule-svg.test.ts` 4 passed、`consolidation-routes.test.ts` 11 passed；`consolidation.ts`/`consolidation-view.ts`/`consolidation-schedule-svg.ts` 四维覆盖 100/100/100/100；`cortex-playground` **969 tests / 85 files**（+21 测 / +1 文件），全仓 **13,072 / 719**；导出普查 **3,912 / 2,343 / 1,569 / 36 组**（`--check` 通过，无基线外新孤儿）；发布候选 `matches`（8 包 31 门 publishable；playground 237 文件 / **2,821,665 B** / `04ab540912089a…`；io 360 / 4,076,654 B / `1c4ecc039bdd…`）；全仓 `pnpm check` **exit 0**（13m16s）；全仓 **13,072 tests / 719 files**（core 2,962/124、otel 13/1、storage 195/15、ai 529/30、io 1,123/77、playground 969/85、eval 4,652/198、memory 2,629/189）；tools pytest **4,948 passed / 54 skipped / 331 subtests**；`coverage:gate` **535 files × 4 维 / 31 exempt / 0 ratcheted**（playground 76 files 99.78/99.42/99.58/99.85）；`guard:entry` all entries hold；`guard:bundle` 各包 `+0`；`guard:install` 8 包 1,722 文件 **6,866 KiB**（playground 237/645 KiB、io 360/956 KiB）；`manual:check` 12 页 / 114 例 / 97/97 / 24 specifier；`corpus:census` read 347.37 / assemble 1946.04 / stored 2198.43 ms / ratio 0.18x；`docs:crosscheck` 84/85（1 skipped，415 文档）

**风险与决策**：不改 kernel（指数 `exp(-Δt/S)` 与 FSRS-6 幂律的差异记录在附录 LX，作为 kernel 对齐方向）；不做并行/条件调度，只做同一 store 上的顺序调用；跳过的访问用 `skipped` 公开不伪造复活；时间必须非降序且不读时钟；零记忆快照不除零；`isConsolidationSchedule` 只嗅探键存在性；组件树仍不携带用户文本（记忆 id 由 portal 转义）。

## 96. 第 241 轮：门户 `/qa` 文档版本过滤（`Passage.version` + `filterPassagesByVersion`）+ `S1` 复现确认（94.80%，已回填）

**研究结论**：
1. 上轮列出的缺口「文档版本过滤」在竞品中是通用能力：Zep/Graphiti 的实体边带 `valid_at`/`invalid_at`/`expired_at` 双时间戳，`SearchFilters` 可按 `created_at`/`valid_at`/`invalid_at`/`expired_at` 过滤做时间点查询；LlamaIndex 用 `metadata` 的 `preFilters`（`==` 等运算符）在检索前过滤 chunk，LlamaCloud beta 检索另有 `custom_filters`/`static_filters`。Cortex 的问答是**无向量、无模型调用的抽取式问答**，对应的最小语义是「段落可选版本标签 + 排序前精确过滤 + 未标版本永不匹配」，不引入语义版本范围比较（`v10`/`v2` 的字典序会误导）。
2. 过滤必须发生在 `askKnowledge` **上游且只做一次**：否则答案、引用清单与证据面板会读不同列表（`renderQaPage` 的证据面板按第一引用查段落）。`filterPassagesByVersion` 先 `checkPassages` 再拒绝空白版本，坏输入具名抛错；未标版本段落匹配 `undefined === wanted` 为 `false`，天然不引用版本未知的来源。
3. 门户表单语法保持粘贴/文件两种来源的最小扩展：粘贴行 `id@version: text`（组 1 id、组 2 可选版本、组 3 文本），段落文件行 `@version: text`（id 仍 `file-N` 以免破坏文件行编号），`corpus_version` 把所有 chunk 贴同一版本（语料级版本）。答案页新增 `pg-version` 行，零匹配时给出专属空态而不是通用 `no-passages`。
4. JSON API 兼容性：`/api/qa` 带 `version` 回 `{answer, filter}`、不带保持 `{answer}`（既有测试断言无 `filter` 键）；`/api/ask` 在 proposer 之前过滤，过滤掉的段落既不读取也不引用；两处共用 `versionFilterOf`/`jsonPassagesOf` 避免校验漂移，四类坏 body 具名 400。
5. SOTA 队列审计：`tools/queue-price.mjs` 六行中 `expand-population-retrieval`（0.00）缺运行器/workflow 派发入口且 431 held-out 人口不存在，`expand-population`（10.45）依赖该人口，`locomo`（7.28）与 `memcog-mr`（5.87）需预注册；唯一立即值得且可派发的是**注册臂 `S1` 复现确认**（无臂变量、空偏离、判官跟随读者、`--budget 25`、投影 ¥13.23），用一次 run 验证 72 轮产品改动后已发布 94.55% 是否仍在非劣界 ≥93.55%（`PREREGISTRATION-R241-CONFIRM.md`）。

**步骤**：① `qa.ts`：`Passage.version?`、`QaVersionFilter`、`filterPassagesByVersion`；② `portal.ts`：表单 `version`/`corpus_version` 与语法说明、`pg-version` 行、零匹配空态、`.pg-version` 样式；③ `node/server.ts`：`readQaForm` 版本解析、`corpusPassages` 版本标签、`/qa` 过滤、`jsonPassagesOf`/`versionFilterOf`、`/api/qa` 与 `/api/ask` 支持 `version`；④ `index.ts` 导出；⑤ 测试 5 文件 +8 测；⑥ README 与 cortex 设计文档 §46；⑦ 导出普查基线重建（totals 3,912→3,914）与发布候选证据重发（playground 2,839,285 B / `5460904698ea…`）；⑧ 全仓 `pnpm check`；⑨ 写出并派发 `PREREGISTRATION-R241-CONFIRM.md`（run `52992665808`）；⑩ cortex-docs 四份文档（04/07/05 附录 LY/PLAN）；⑪ 以 Lambertyan 提交推送两仓。

**验收读数**：`qa.test.ts` 12 passed、`qa-view.test.ts` 9 passed、`qa-reasoning-routes.test.ts` 17 passed、`server.test.ts` 37 passed、`sparql.test.ts` 13 passed；`qa.ts` 四维覆盖 100/100/100/100；`cortex-playground` **977 tests / 85 files**（+8 测），全仓 **13,080 / 719**；导出普查 **3,914 / 2,345 / 1,569 / 36 组**（`--check` 通过，无基线外新孤儿；`playground-surface` 213）；发布候选 `matches`（8 包 31 门 publishable；playground 237 文件 / **2,839,285 B** / `5460904698ea…`；io 360 / 4,076,654 B / `1c4ecc039bdd…`）；全仓 `pnpm check` **exit 0**（13m12s）；tools pytest **4,948 passed / 54 skipped / 331 subtests**；`coverage:gate` **535 files × 4 维 / 31 exempt / 0 ratcheted**（playground 76 files 99.77/99.42/99.58/99.84）；`guard:entry` all entries hold；`guard:bundle` 各包 `+0`；`guard:install` 8 包 1,722 文件 **6,871 KiB**（playground 237/649 KiB、io 360/956 KiB）；`manual:check` 12 页 / 114 例 / 97/97 / 24 specifier；`corpus:census` read 306.36 / assemble 1985.63 / stored 2196.13 ms / ratio 0.15x；`docs:crosscheck` 84/85（1 skipped，416 文档）。

**风险与决策**：版本过滤只做精确相等与未标永不匹配，不做版本范围语义；`/api/qa` 保持两形状向后兼容；`/api/ask` 过滤在 proposer 之前；`S1` 复现 run 只派发一次、无臂变量、空偏离，C3-b 未过即走回归二分而不是重抽；本轮产品侧 ¥0。**确认 run `52992665808` 回填（第 242 轮）**：C1-b 成立（success，全部 22+ 步骤 success，空偏离，`admission.json` 0×429 / served 17094）、C2-b 一致（`memoryArmConfig` 仅预登记允许的 `judge.source: pinned → reader` 与 `selfIndex` census 随动）、C3-b 通过（feature pooled **94.80%**，1,896/2,000；逐轮 476/473/472/475 = 95.20/94.60/94.40/95.00；95% Wilson CI [92.96%, 96.75%]）、C4-b 完成；首轮分能力 IE 95.33%（143/150）、MR **90.91%**（110/121）、KU 98.61%（71/72）、TR 96.06%（122/127）、ABS 100%（30/30）；4 轮均值 MR 89.88%、KU 98.26%；`C1` **5,948.09**（11,896,176/2,000，−0.0%）；全 run 实付 **¥10.214576**（feature 8.028262 + baseline 1.778438 + 判官 0.407877），累计 guard **¥1,100.323819**。单次确认不作为新采纳值，注册臂与已发布 `S1` 94.55% 不变。

## 97. 第 242 轮：门户推理补 OWL 类表达式（交/并/补）闭包、定义渲染与导入 + 第 241 轮确认 run 读数回填

**研究结论**：
1. OWL 类表达式在竞品与标准里是推理器的一等公民：W3C OWL 2 Mapping to RDF Graphs 把 `ObjectIntersectionOf`/`ObjectUnionOf`/`ObjectComplementOf` 映射到空白节点的 `owl:intersectionOf`/`owl:unionOf`（RDF 列表到 `rdf:nil`）与 `owl:complementOf`；OWL 2 Profiles 的 RL 规则表给出 `cls-int1`/`cls-int2`/`cls-uni`/`cls-com`。OWL API 有对应的 `OWLObjectIntersectionOf`/`OWLObjectUnionOf`/`OWLObjectComplementOf`，HermiT/Pellet/ELK 给完整 DL 判定，Protégé 用 Manchester 语法展示 `A and B`/`A or B`/`not A`；pg_ripple 的 66 条 RL 套件里类表达式规则通过，XFAIL 仍为 `prp-spo2`/`scm-sco`/`eq-diff1`/`dt-type2`。Cortex 的定位是确定性、无脚本、零模型调用的**声明式闭包 + 可核对定义**，因此实现 RL 中交/并的双向规则与补集经不相交的具名近似，不引入 tableau 或外部 OWL 库（自研约 180 行导入 + 闭包，低于引入 JS OWL 库或 OWL API 依赖的成本）。
2. 谓词级实现细节：`cls-int2` = 交⊑各操作数（边 expr→operand）、`cls-uni` = 各操作数⊑并（边 operand→expr）；`cls-int1` 在不动点迭代里「所有操作数可达的 X 加入交集的可达集」，并消去「所有操作数可达集合的交集加入并的可达集」。表达式与具名等价类之间的边双向，但表达式不入并查集等价组（避免与具名类混组导致 `equivalents` 污染），类定义从两侧收集（类 `equivalentClass` 列表中的表达式 id 与表达式 `equivalentClass` 中的类 id）。
3. 补集读法：`X ⊑ ¬A`（`X` 为具名类或闭包含 `¬A` 的具名类）⇒ `X` 与 `A` 不相交；将其加入 `disjointPairs` 后复用既有矛盾检测（闭包同时含两端即报 `class` 不可满足）。若操作数本身是表达式（如 `¬(A ⊔ B)`），不派生具名不相交对，只保留定义文本；这是有意的保守近似，避免把复杂表达式补集错误退化到具名类。
4. 导入侧确定性：表达式 id 采用结构式 `expr:kind(sorted operands)`（嵌套操作数用其自身 id），因此空白节点标签重命名或操作数顺序变化产生同一 id 与同一文档；等价/父类边写到表达式侧（`expression.equivalentClass` / `subClassOf`），`owl:disjointWith` 仍只接受具名两端（表达式/匿名目标留 `ignored`）；已解析表达式消费其类型/算子/列表三元组（`consumedExpressionTriples`），环/悬空列表与非表达式匿名操作数（限制）或字面量补集不消费。
5. 可核对性：`reasoningComponent` 增 `expressions` metric、`Imported ontology` 增 `expressions` 计数；`renderReasoningPage` 在类条目打印转义的定义文本（`pg-definition`）；`expressionCount` 进 `OntologyReasoning`，既有文档（无 `expressions`）读数只多 `expressionCount: 0`，其余形状不变。
6. 第 241 轮确认 run 回填：run `52992665808`（head `e144da4b`，无臂变量、空偏离、`--budget 25`）success；feature pooled 94.80%（1,896/2,000；逐轮 95.20/94.60/94.40/95.00；95% Wilson CI [92.96%, 96.75%]），首轮 MR 90.91%、KU 98.61%、IE 95.33%、TR 96.06%、ABS 100%，`C1` 5,948.09，判官 `source=reader`，0×429，空偏离；判据 C1-b–C4-b 全通过；单次确认不作为新采纳值。全 run 实付 ¥10.214576（feature 8.028262 + baseline 1.778438 + 判官 0.407877），累计 guard ¥1,100.323819。

**步骤**：① `reasoning.ts`：`expressions`/`definitions`/`expressionCount`、`checkExpression`、`renderExpression`、闭包与规则迭代、补集不相交、未声明与环判定调整；② `ontology-source.ts`：表达式预扫与递归求值、结构 id、边归属、消费三元组记账、`expressions` 摘要；③ `reasoning-view.ts`/`portal.ts`：`expressions` metric 与 `pg-definition`、导入摘要 `expressions`；④ 测试 4 文件 +16；⑤ README 与 cortex 设计文档 §47；⑥ 确认 run 读数回填 `PREREGISTRATION-R241-CONFIRM.md`/04/07/PLAN；⑦ cortex-docs 04/07/05 附录 LZ/PLAN；⑧ 导出普查 `--check` 与发布候选证据重发；⑨ 全仓 `pnpm check`；⑩ 以 Lambertyan 提交推送两仓。

**验收读数**：`reasoning.test.ts` 25 passed、`ontology-source.test.ts` 16 passed、`reasoning-view.test.ts` 11 passed、`qa-reasoning-routes.test.ts` 18 passed；`reasoning.ts` 100/100/100/100、`ontology-source.ts` 99.62/99.09/100/100；`cortex-playground` **993 tests / 85 files**（+16 测），全仓 **13,096 / 719**；导出普查 **3,914 / 2,345 / 1,569 / 36 组**（`--check` 通过，无基线重建）；发布候选 `matches`（8 包 31 门 publishable；playground 237 文件 / **2,903,394 B** / `62732b82f1698957…`；io 360 / 4,076,654 B / `1c4ecc039bdd…`）；全仓 `pnpm check` **exit 0**（13m06s）；tools pytest **4,948 passed / 54 skipped / 331 subtests**；`coverage:gate` **535 files × 4 维 / 31 exempt / 0 ratcheted**（playground 76 files 99.77/99.39/99.59/99.85）；`guard:entry` all entries hold；`guard:bundle` 各包 `+0`；`guard:install` 8 包 1,722 文件 **6,884 KiB**（playground 237/663 KiB、io 360/956 KiB）；`manual:check` 12 页 / 114 例 / 97/97 / 24 specifier；`corpus:census` read 300.59 / assemble 1955.36 / stored 2124.23 ms / ratio 0.15x；`docs:crosscheck` 84/85（1 skipped，416 文档）。

**风险与决策**：只做 RL 类规则子集与补集具名近似，不做限制/基数/个体/属性链/SWRL；`disjointWith` 指向表达式具名拒绝；未声明操作数入 `undeclared`；表达式不入具名等价组；id 结构式保证写法无关；既有文档形状只增 `expressionCount: 0`；确认 run 单次不采纳、不改注册臂。

## 98. 第 243 轮：门户推理页补类层次 SVG 图（闭包推 cover / 矛盾标红 / 定义提示 / 48 上限）

**研究结论**：
1. 门户的推理页此前只有文本清单（类、祖先链、等价、继承属性、定义、矛盾），而 `ancestors` 是**闭包**不是层级：读者要自己比较祖先列表才能看出谁直接挂在谁之下。竞品同类能力是层级可视化：Protégé 的 Class hierarchy（断言/推理两层，JVM 桌面）、WebProtégé 类树（编辑会话）、WebVOWL 的 VOWL 图（浏览器端脚本渲染、含 subclass 箭头与等价/不相交标注）、Skosmos 概念树（SKOS 专用）、GraphDB Workbench 类层级面板。Cortex 的既有约定是 7 张服务端渲染 SVG（validation、inference、vocabulary tree、consolidation、consolidation schedule、xtm map）——无脚本、确定性、可断言；本轮沿用该约定为新图 `reasoning-svg.ts`。
2. 布局用 **cover** 而非闭包：祖先 `p` 是 `c` 的直接父级 iff `p∈ancestors(c)` 且不存在其它已声明祖先 `q` 使 `p∈ancestors(q)`。这样深度=层级深度而不是祖先个数，兄弟按本地名（再按 id）排序；菱形只画一次（先遍历到的父级），多余父边计 `skippedLinks`；两轮放置处理无根环（首个类起树，闭合边计 skipped）；未声明祖先（无节点）计 `undeclaredAncestors` 不画；等价类不入树（不是父级关系，留文本清单）。
3. 标记诚实：矛盾类用 `pg-svg-node-contradicted` CSS（紧随 `pg-svg-node` 之后，同 `pg-svg-node-deprecated` 的覆盖法）；定义进节点 `<title>`；空读数返回 `undefined` 由页面省略 figure；上限 `MAX_HIERARCHY_CLASSES = 48`，caption/`<desc>` 明写省略与未画项；所有模型文本经 `escapeHtml`/`fitText`。
4. 导出面：`reasoningDiagramOf` 有调用方（`renderReasoningPage`），`ReasoningDiagramView` 与常量按既有 SVG 模块先例为孤儿——但常量不放进 barrel（测试直连模块），只登记 `ReasoningDiagramView` 一个类型孤儿 + 常量孤儿进基线并重建（`playground-surface` 213→215），rationale 追加 round 243 句。
5. 第 241 轮确认 run 与 SOTA 读数不变；本轮 ¥0，无付费派发（按「产品成熟度优先、SOTA 最后」；队列可买项均缺前置：`expand-population` 缺 431 held-out 人口、`memcog-mr` 需预注册的独立判据）。

**步骤**：① `reasoning-svg.ts`：cover 计算、两轮放置、绘制与 caption；② `portal.ts`：导入、CSS、`renderReasoningPage` 插图、`figureOf`；③ `index.ts` 导出**；④ `reasoning-svg.test.ts` 12 测、覆盖率 100×4；⑤ README 与 cortex 设计文档 §48；⑥ 导出普查基线重建、发布候选证据重发；⑦ cortex-docs 04 §236.443、07 §140、05 附录 MA、本 §98；⑧ 全仓 `pnpm check`；⑨ 以 Lambertyan 提交推送两仓。

**验收读数**：`reasoning-svg.test.ts` 12 passed；`reasoning-svg.ts` **100/100/100/100**；`cortex-playground` **1,005 tests / 86 files**，全仓 **13,108 / 720**；全仓 `pnpm check` **exit 0**（13m08s，第二跑）；tools pytest **4,948 / 54 skipped / 331 subtests**；`coverage:gate` **536 files × 4 维 / 31 exempt / 0 ratcheted**（playground 77 files stat 99.78 / bran 99.40 / func 99.59 / line 99.86）；`guard:entry` 全过；`guard:bundle` 各包 `+0`；`guard:install` 8 包 **1,725 文件 / 6,891 KiB**（playground 240/670 KiB、io 360/956 KiB）；`manual:check` 12 页 / 114 例 / 97/97 / 24 specifier；`corpus:census` read 301.01 / assemble 1918.99 / stored 2117.03 ms / ratio 0.16x；`docs:crosscheck` 84/85（1 skipped，416 文档）；导出普查 **3,917 / 2,346 / 1,571 / 36 组**；发布候选 `matches`（playground **240 文件 / 2,932,575 B / `417d26149d332f10…`**）。

**门禁备注**：全仓 `pnpm check` 首跑停在 `guard:entry`（便携根入口 67 文件 804,473 B / 785.6 KiB 超出第 238 轮 782 KiB），按 1.08 规则上调至 848 KiB 并写明算式，第二跑 exit 0。

**风险与决策**：cover 而非闭包（防重复父边）；多父只画一次并计数（caption 声明）；未声明祖先只计不画；等价不入树；常量不入 barrel；服务端 SVG 无交互折叠（与既有七图一致）；空白读数不画 figure。下一轮 ¥0 优先：属性链 `prp-spo2` 设计、`expand-population-retrieval` 派发入口、`sh:js` 沙箱设计评审。

## 99. 第 244 轮：门户推理页补个体（ABox）推理与属性链 `prp-spo2`（类型闭包 / 定义域值域 / 超属性 / 链闭包 / 个体矛盾）

**研究结论**：
1. 上一轮把「属性链 `prp-spo2`」与「个体推理」同时列为缺口，两者在语义上是同一件事：W3C OWL 2 Profiles §4.3 表 5 的 `prp-spo2` 是**断言级**规则（`T(?p, owl:propertyChainAxiom, ?x) ∧ LIST[?x, ?p1, …, ?pn] ∧ T(?u,?p1,?v1) ∧ … ∧ T(?v_{n−1},?pn,?z) ⇒ T(?u,?p,?z)`），没有个体就没有可推出的结论；RIF 的 OWL 2 RL 规则集 §4.3.2 把同一条写成 `_checkChain` 递归，GraphDB（OWLIM 4+）实现为三步 `prp_spo2_1/2/3`。因此本轮把两者作为一个特性：门户推理器接受 `individuals` 与属性 `chain`，在既有类闭包上跑一个**有声明的 RL 规则子集**：类型闭包（`cls-subclass`/等价/类表达式已入祖先闭包）、`prp-dom`（断言属性蕴含主体属于定义域）、`prp-rng`（蕴含客体属于值域）、`prp-spo1`（子属性蕴含每个超属性）、`prp-spo2`（链合成）。
2. 竞品对照（2026-12-31 检索）：Protégé 4 Views 的 Individual 视图分「Property assertions」（Object/Data property assertions 与两类否定断言）四栏，类描述与属性描述里**推断信息以淡黄色虚线框**显示，并有独立的 `Inferred class hierarchy` 与 `Inferred axioms` 视图；Object property description 的 Property chains 编辑语法是 `prop1 o prop2 [o …] -> prop3`（`if a prop1 b and b prop2 c then a prop3 c`）；「Individuals by class」「Members list」按类列个体。WebProtégé 同类。OWL API 的 `OWLReasoner.getTypes()`/`getObjectPropertyValues()` 给出推断结果。pg_ripple 公开 OWL 2 RL 套件 66 条通过 62（XFAIL：`prp-spo2`/`scm-sco`/`eq-diff1`/`dt-type2`）——本轮把 `prp-spo2` 从「XFAIL」变成可复算读数。
3. 设计取舍：① 不建 tableau、不引入 OWL 库，仍是**确定性声明式闭包**（规则与 witness 都可由读者手算复核）；② 只读**对象属性断言**（`xsd` 字面量断言不计入事实，留 `ignored`），因此 `prp-dom`/`prp-rng`/`prp-spo1`/`prp-spo2` 的结论闭合在具名个体图上；③ 类型取**蕴含闭包**（等价组、祖先、类表达式推导出的具名祖先），`types` 是断言∪推断的闭包，`inferredTypes` 是其中非断言的部分，页面把推断项单独标出（对齐 Protégé 的淡黄推断显示但不引入样式依赖）；④ 事实闭包按（属性, 客体）排序，链**保序**（`chain` 列表是合成次序，唯一不排序的字段，需在文档与测试里写明）；⑤ 个体矛盾只在具体个体上报告（`individualContradictions: {individual, disjoint}`），不复用类级 `contradictions`（类级是「不可满足类」，个体级是「该个体同属不相交两端」，语义不同，分开更可核对）；⑥ 与既有类规则一致：引用未声明类入 `undeclared`；`types` 里出现表达式 id、`chain` 指向未知/数据属性、`facts` 指向未知属性或未声明个体都**具名拒绝**；个体 id 不得与类 id 或属性 id 相同（拒绝而非静默合并）。
4. 导入（`ontology-source.ts`）：新增 `owl:propertyChainAxiom`（RDF 列表解析到 `rdf:nil`，成员必须是已存活的具名对象属性，链三元组与列表三元组计入已读）与个体断言：`rdf:type owl:NamedIndividual`、具名 `rdf:type <已声明类>`（主体非类/属性/表达式）、以及谓词为**已存活对象属性**、两端皆具名且非类/属性的三元组（两端都登记为个体）。**被丢弃的属性**（无单一 domain/range）上的断言不消费、仍计入 `ignored`；字面量客体断言同样留 `ignored`。既有 `ignored` 计数由「主循环内累加」改为「消费集扣除」，使后置的个体/链阶段能参与同一套精确扣减。
5. 视图：摘要面板加 `individuals` 指标，导入面板加 `individuals` 指标；属性行加 `chain` 渲染（`∘ p1 p2`）；类清单之后加个体小节（id、类型、推断类型、事实、推断事实），个体矛盾红字逐行；所有模型文本 `escapeHtml`；无个体时一小节也不输出（既有页面字节不变）。

**步骤**：① `reasoning.ts`：`ReasoningFact`/`ReasoningIndividual`/`ReasoningIndividualContradiction` 类型、`checkIndividual`、链与个体的文档校验、事实闭包与类型闭包、矛盾检测、输出排序；② `ontology-source.ts`：消耗集重构、`owl:propertyChainAxiom`、个体与断言映射、`OntologySourceSummary.individuals`；③ `portal.ts`/`reasoning-view.ts`：指标、链渲染、个体小节与矛盾行；④ `index.ts` 导出面；⑤ 四份测试文件增补 + 覆盖率（新分支全覆盖，`reasoning.ts` 四维 100）；⑥ README 与 cortex 设计文档 §49；⑦ 导出普查基线重建与 rationale 追加、发布候选证据重发；⑧ cortex-docs 04/07/05 附录与本 §99 读数回填；⑨ 全仓 `pnpm check`；⑩ 以 Lambertyan 提交、先 docs 后 cortex 推送并监控 CI 与告警。

**风险与决策**：只读对象属性断言（字面量断言不计，诚实计入 `ignored`）；不实现 `sameAs`/`differentFrom`/函数属性/基数/否定断言（下一轮候选，需先定 witness 形状）；链保序且不入 `superProperties` 语义（链不是子属性）；`prp-dom`/`prp-rng` 在属性无单一 domain/range 时该属性本就被丢弃，事实随之不读；同个体多断言去重排序；`chain` 自引用（`p ⊑ p∘p`）允许但闭包仍有限（个体×个体×属性有界）；与上一轮一致：读者层 DeepSeek 不变、不发布 npm 包、本轮 ¥0。

**验收读数（第 244 轮）**：`reasoning.test.ts` 25→**34**、`ontology-source.test.ts` 16→**20**、`reasoning-view.test.ts` 11→**15**、`qa-reasoning-routes.test.ts` 18→**19**；`reasoning.ts`/`ontology-source.ts`/`reasoning-view.ts` 包级覆盖 **100/100/100/100**；`cortex-playground` **1,023 tests / 86 files**，全仓 **13,126 / 720**；全仓 `pnpm check` **exit 0**（13m00s，第二跑）；`coverage:gate` **536 files × 4 维 / 31 exempt / 0 ratcheted**（playground 77 files stat 99.79 / bran 99.45 / func 99.60 / line 99.86）；tools pytest **4,948 / 54 skipped / 331 subtests**；`guard:entry` 全过（playground 便携入口 67 文件 / 829,258 B ≤ 848 KiB）；`guard:bundle` 各包 `+0`；`guard:install` 8 包 **1,725 文件 / 6,906 KiB**（playground 240/685 KiB、io 360/956 KiB）；`manual:check` 12 页 / 114 例 / 97/97 / 24 specifier；`corpus:census` read 296.69 / assemble 1898.15 / stored 2108.42 ms / ratio 0.16x；`docs:crosscheck` 84/85（1 skipped，416 文档）；导出普查 **3,920 / 2,349 / 1,571 / 36 组**（+3 导出全有调用方，`playground-surface` 215 不变，基线重建并追加 round 244 句）；发布候选 `matches`（playground **240 文件 / 3,006,371 B / `ff3d04a8f4ac0fbb…`**，io 360 / 4,076,654 B / `1c4ecc039bdd…`，core 396 / 5,231,451 B / `7bf4edf65cc5c4…`）。

**门禁备注（第 244 轮）**：① 全仓 `pnpm check` 首跑停在 `test:tools` 的 `test_release_candidate.py::test_check_accepts_the_tree_the_candidate_was_frozen_from`——发布候选证据是在 prettier 格式化与 `pnpm build` 之前发出的，与树不一致；按「prettier → build → `--emit`」重发后 4 测通过，二跑 exit 0。② 既有 Turtle 夹具 `ex:rex a ex:Dog` 由 `ignored` 变为具名个体（`ignored` 2→1），属本轮预期，测试已更新并同时断言新个体。


## 100. 第 245 轮：门户推理页补个体等式（`sameAs` 组 / `differentFrom` / `owl:AllDifferent` 与 `equalityClashes`），¥0

**研究结论**：
1. 第 244 轮把 ABox 的事实与类型闭包做完后，表 4 里剩下的就是**等式语义**：W3C《OWL 2 Profiles》§4.3 表 4 的九条 `eq-*` 规则是 `eq-ref`（自反）、`eq-sym`、`eq-trans`（`owl:sameAs` 是等价关系）、`eq-rep-s`/`eq-rep-p`/`eq-rep-o`（`sameAs` 在主语/谓词/宾语三个位置替换）、`eq-diff1`（同组又 `differentFrom` ⇒ `false`）、`eq-diff2`/`eq-diff3`（`AllDifferent` 成员里出现 `sameAs` 对 ⇒ `false`）。上一轮已把 `types`/`facts` 做成闭包，这一轮只需在**组**上做等价合并与差集，就能把「同一个人的两个名字共享类型与事实」与「声明互异的两人被声明为同一」变成可复算读数。
2. 映射依据：W3C《OWL 2 Mapping to RDF Graphs》表 16 的反向映射 `x owl:sameAs y → SameIndividual(x y)`、`x owl:differentFrom y → DifferentIndividuals(x y)` 对两端是否带 `rdf:type` **没有任何条件**（OWL 2 Structural Specification §5.8.1：IRI 可作个体名即使未被声明）；`SameIndividual(a₁…aₙ)`（n>2）拆为两两 `owl:sameAs`；`DifferentIndividuals(a₁…aₙ)`（n>2）译为 `_:x rdf:type owl:AllDifferent ; owl:members (a₁…aₙ)`（§2.3.3），且 W3C 已采纳 ISSUE-136 允许 `owl:members` 与旧的 `owl:distinctMembers` 同为 `AllDifferent` 的列表谓词（owl:members 与 distinctMembers 皆接受，正是因为两个标准文本与用户上传两种写法并存）。
3. 竞品行为（2026-12-31/2027-01-01 检索）：Protégé 4 的 Individuals 视图以 `Same Individual As` / `Different From` 编辑断言，`OWL:All Different` 是独立菜单动作，推断显示用淡黄虚线框与 `Inferred axioms` 视图（OWL API `getSameIndividuals`/`getDifferentIndividuals`）；HermiT/Pellet 判定不一致并给解释；OWLSharp #110 的教训是真实世界 `owl:sameAs` 常指向图外资源（如 DBpedia），若要求两端带类型就会丢公理——Cortex 的规则「`sameAs`/`differentFrom` 的具名非实体两端即登记为个体」正是对这条的正面回应；`eq-rep-p`（谓词位置替换）在 Cortex 文档形状里没有属性等式字段，明确不读并在设计文档声明。
4. 语义取舍：① `sameAs` 并查集根取最小 id（同既有类等价组），`differentFrom` 对称化；② 事实库建在**组根**上（超属性、属性链每组的根只跑一次），输出时把对象组的成员展开——`a p b` 且 `b sameAs c` 给 `a` 的事实 `p b`（断言）与 `p c`（推断）；③ `differentFrom` 跨组传播：`a sameAs b` 且 `a differentFrom c` 时 `b` 的 `differentFrom` 也含 `c`（`eq-rep-s`/`eq-rep-o` 的对称面），非冲突的差集按组对存、每个个体列出对方组全体成员；④ 冲突**报告不拒绝**：同组内 `differentFrom`（含 `x differentFrom x`）进 `equalityClashes: { individuals: [first, second] }`（按 stated 对排序），`equalityClashes` 恒存在（无冲突为空表），`sameAs`/`differentFrom` 字段仅在非空时出现——既有文档读数只多一个空表，页面无等式时字节不变；⑤ `sameAs` 自指是 `eq-ref` 的平凡情形（无操作），`differentFrom` 自指直接是冲突。
5. 渲染：个体行在 id 后加 `≡ …`（`pg-same-as`）与 `≠ …`（`pg-different-from`）；冲突两行句式（自差：`is different from itself`；同组两端：`are stated both the same and different`）放在 `pg-equality-clashes` 列表；摘要面板加 `clashes` 指标（在 `contradictions` 之后）、`contradicted` 徽标把等式冲突计入；全部文本 `escapeHtml`。
6. 导入：`owl:sameAs` / `owl:differentFrom` 两端具名非实体（非类/非属性/非表达式/非字面量）时双向写入文档并登记两端为个体；`owl:AllDifferent` 的 `owl:members` 或 `owl:distinctMembers` 列表须解析到 `rdf:nil`、≥2 个具名非实体成员，展开为两两 `differentFrom` 并登记成员；已解析列表的类型三元组、列表谓词与 `rdf:first`/`rdf:rest` 计为已读，类成员/单成员/悬空列表/未标类型节点上的列表留 `ignored`。`ontology-source.ts` 文件头补上「Individuals, property chains and equality」整节（上轮遗留的注释缺口一并补上）。
7. 本轮不改 `cortex-io`（42/42 输入、21/21 导出不变，gap 为空）；不引入 npm 包（自研约 160 行推理 + 约 90 行导入，低于任何 OWL 库桥接成本，且维持零依赖与单页无脚本约束）。

**步骤**：① `reasoning.ts`：`ReasoningEqualityClash` 类型、`ReasoningIndividual.sameAs?/differentFrom?`、`OntologyReasoning.equalityClashes`、`checkIndividualLinks` 与跨字段校验、个体并查集 `individualRoot`/`mergeIndividuals`、`groupMembers`/`groupRoots`、`statedDifferences`/`groupDifferences`/`equalityClashes`、事实库与类型闭包改在组根、`factsOf` 按对象组展开、`differentFromOf`、单词与文件头文档；② `ontology-source.ts`：四个常量（`OWL_SAME_AS`/`OWL_DIFFERENT_FROM`/`OWL_ALL_DIFFERENT`/`OWL_DISTINCT_MEMBERS`）、个体草稿加 `sameAs`/`differentFrom`、等式三元组遍历、`AllDifferent` 列表解析与消费、`ImportedIndividual` 序列化、文件头注释补链/个体/等式；③ `reasoning-view.ts`：`clashes` 指标与徽标；④ `portal.ts`：CSS、`individualItem` 的 `≡`/`≠`、`equalityClashItem`、页面列表顺序；⑤ `index.ts` 导出 `ReasoningEqualityClash`；⑥ 测试 4 文件 +10 测（`reasoning` 34→40、`ontology-source` 20→22、`reasoning-view` 15→16、`qa-reasoning-routes` 19→20），新分支全覆盖；⑦ `README.md` 三处（个体等式段、导入段、摘要/渲染段）；⑧ 导出普查基线重建（`playground-surface` rationale 追加 round 245 句，totals 3,921/2,350/1,571）；⑨ `prettier → pnpm build → release-candidate --emit → --check`；⑩ 全仓 `pnpm check`；⑪ cortex `docs/DESIGN-INGESTION-AND-PLAYGROUND.md` §50；⑫ cortex-docs 04 §236.445 / 07 §142 / 05 附录 MC / 本 §100；⑬ 以 Lambertyan 提交推送两仓并监控 CI 与告警。

**验收读数（第 245 轮）**：`reasoning.test.ts` 34→**40**、`ontology-source.test.ts` 20→**22**、`reasoning-view.test.ts` 15→**16**、`qa-reasoning-routes.test.ts` 19→**20**；`reasoning.ts`/`ontology-source.ts`/`reasoning-view.ts` 包级覆盖 **100/100/100/100**（`portal.ts` 保持既有 98.99/98.56/98.38/99.01 水平，新增分支覆盖、无新遗漏）；`cortex-playground` **1,033 tests / 86 files**（+10），全仓 **13,136 / 720**（core 2,962/124、otel 13/1、storage 195/15、ai 529/30、io 1,123/77、playground 1,033/86、eval 4,652/198、memory 2,629/189）；全仓 `pnpm check` **exit 0**（13m19s，首跑即过）；`coverage:gate` **536 files × 4 维 / 31 exempt / 0 ratcheted**（playground 77 files stat 99.80 / branch 99.46 / func 99.60 / line 99.86）；tools pytest **4,948 / 54 skipped / 331 subtests**；`guard:entry` 全过（playground 便携入口 67 文件 / 843,287 B ≤ 848 KiB）；`guard:bundle` 各包 `+0`；`guard:install` 8 包 **1,725 文件 / 6,914 KiB**（playground 240/693 KiB、io 360/956 KiB）；`manual:check` 12 页 / 114 例 / 97/97 / 24 specifier；`corpus:census` read 299.05 / assemble 1939.54 / stored 2164.67 ms / ratio 0.15x；`docs:crosscheck` 84/85（1 skipped，416 文档）；导出普查 **3,921 / 2,350 / 1,571 / 36 组**（`playground-surface` 215 不变，基线重建并追加 round 245 句）；发布候选 `matches`（8 包 31 门 publishable；playground **240 文件 / 3,049,087 B / `bf7c9063d6dfa1c6…`**；io 360 / 4,076,654 B / `1c4ecc039bdd92f2…`；core 396 / 5,231,451 B / `7bf4edf65cc5c488…`）。

**门禁备注（第 245 轮）**：① 本轮 `prettier → pnpm build → --emit → --check` 一次匹配，全仓 `pnpm check` 首跑 exit 0，无需重发；② 新增分支经两轮包级覆盖率补齐：首轮 `reasoning.ts` 99.84/99.39（缺「组根降序」「重复组差集」两分支）与 `portal.ts` 的 `?? []` 复用分支，补一条「组差集去重与根序」测试并把 `sameAsIds`/`differentFromIds` 提为局部变量后三文件 100×4；③ `guard:entry` 便携入口由 829,258 B 增至 843,287 B，仍在第 243 轮上调后的 848 KiB 预算内（余量约 25 KB），下轮若继续加推理代码需按 1.08 规则重导预算。

**风险与决策**：`eq-rep-p`（谓词替换）不读（文档无属性等式字段）；`sameAs` 只合并具名个体、不合并属性/类、不做 nominal `oneOf`；`differentFrom` 跨组传播按组对（非逐对笛卡尔爆炸）；`own asserted` 仍以个体自身断言为准（同组成员的事实对它是推断，符合 `inferredFacts` 的「本文档没有断言」语义）；冲突以 stated 对报告（可追溯到文档里的哪一对），不报告由组传播派生的每一对；`owl:AllDifferent` 只接受 ≥2 个具名非实体成员的已解析列表（单成员平凡真、类成员/悬空/成环留 `ignored`）；未声明资源经 `owl:sameAs` 即成个体（对齐结构规范 §5.8.1 与 OWLSharp #110 的真实世界写法）；本轮 ¥0，读者层 DeepSeek 不变，不发布 npm 包。


## 101. 第 246 轮：门户推理页补函数/逆函数属性与类键（`prp-fp` / `prp-ifp` / `prp-key` → `inferredEqualities`），¥0

**研究结论**：
1. 第 244–245 轮把 ABox 的类型/事实闭包与**声明式**等式做完后，表 4/表 5 里剩下的就是**由属性规则推出的等式**：W3C《OWL 2 Profiles》§4.3 表 5 的 `prp-fp`（`T(?p rdf:type owl:FunctionalProperty), T(?x ?p ?y1), T(?x ?p ?y2) → T(?y1 owl:sameAs ?y2)`）、`prp-ifp`（`T(?p rdf:type owl:InverseFunctionalProperty), T(?x1 ?p ?y), T(?x2 ?p ?y) → T(?x1 owl:sameAs ?x2)`）与 `prp-key`（`T(?c owl:hasKey ?u), LIST[?u, ?p1…?pn], T(?x rdf:type ?c), T(?x ?p1 ?z1)…T(?x ?pn ?zn), T(?y rdf:type ?c), T(?y ?p1 ?z1)…T(?y ?pn ?zn) → T(?x owl:sameAs ?y)`）。把三条规则接进既有 `sameAs` 组，就能让「同一个人的两个名字（函数属性同值）」「同一账户的两个持有者（逆函数属性同值）」「同一人的两条记录（键相同）」成为可复算的门户读数，而不只是展示已声明的 `sameAs`。
2. 语义细节核对（2027-01-01 检索）：`prp-key` 的语义是「每个键属性都存在共同取值」而非「全部取值一一对应」——Protege 邮件列表 2021-10 的经典案例（`HasKey(part (mated))` 下每个 backplane 有两条 `mated`，任一共同值即推出等价）与火山引擎技术文「hasKey 为多属性组合唯一标识」一致；因此实现为「对每个键属性取对象集合的笛卡尔组合，任一组合与另一成员相同即合并」，某键属性没有值时该成员不参与匹配（表 5 规则的前提 `T(?x ?pi ?zi)` 要求每个键属性都有值）。`owlrl`（`OWLRL.py`）的 `prp-fp`/`prp-ifp`/`prp-key` 实现与表 5 一致，其 `prp-ifp` 也带「x1≠x2 才存储」的优化；`owl:FunctionalProperty`/`owl:InverseFunctionalProperty` 在 RDF 里可以挂在数据属性上（`FunctionalDataProperty` 的 RDF 编码），但本门户文档不表示字面量事实，数据属性上的 `functional` 没有可参与推理的事实，因此**具名拒绝**（与 chain 仅对象属性同一风格），导入层把它留 `ignored`。
3. 迭代语义：推导出的等式会改变组，组改变会改变事实库（对象组展开）与类型闭包，从而可能触发另一条规则（例：`owns` 既 `functional` 又 `inverseFunctional`，`alice owns a1,a2`、`bob owns a2` → 第一轮 `prp-fp` 合并 `a1,a2`，第二轮在合并后的值上 `prp-ifp` 合并 `alice,bob`）。因此把「组表 → 事实库（超属性 + 链不动点）→ 类型闭包 → 三条规则」整体放进一个外层不动点循环，一轮没有合并即停；外层每轮最多减少一个组，必然终止。可追溯性：每条**实际改变分组**的合并记入 `inferredEqualities: { rule, via, individuals }`（`via` 为属性或类 id，`individuals` 为按码点排序的两端），输出按 rule → via → 对排序。
4. 冲突语义：`differentFrom` 的冲突判定必须在**最终组**上做——`alice owns a1,a2`（functional）且 `a1 differentFrom a2` 时，`a1`/`a2` 被规则合并后再看 stated 差集，两者同组 → 进 `equalityClashes`（`eq-diff1`），因此 `equalityClashes`/`groupDifferences` 的计算从循环前移到循环后。
5. 竞品对照：Protégé 4 的属性特征面板（Functional / Inverse Functional 复选框）与类键（`Has Key` 编辑，`owl:hasKey` 列表）由 OWL API 的 `OWLObjectHasKeyAxiom` 表示、HermiT/Pellet 推出 `sameAs` 并显示在推断视图中；owlrl 以 `RULE prp-fp`/`prp-ifp`/`prp-key` 三条规则物化（`OWLRL.py`）；Jena/RDF4J 只提供三元组层与规则 API，不内建这些推理。Cortex 的做法与表 5 逐条对应，且把「由哪条规则、哪个属性/类推出」作为可断言读数（`pg-inferred-equality` 行），是竞品 UI 给不出的**可追溯粒度**；差距仍是 DL 深度（`prp-adp`、`prp-inv1/2`、传递/对称/反对称、限制与基数、解释 trace）。
6. 本轮不改 `cortex-io`（42/42 输入、21/21 导出不变，gap 为空），不引入 npm 包（自研约 180 行推理 + 约 75 行导入，维持零依赖与单页无脚本约束），不发布 npm 包，读者层 DeepSeek 不变。

**步骤**：① `reasoning.ts`：`ReasoningClass.hasKey?`、`ReasoningProperty.functional?/inverseFunctional?`、`ReasoningInferredEquality`、`OntologyReasoning.inferredEqualities`、`checkFlag`、`hasKey` 校验与成员须已声明对象属性、外层不动点循环（组表/事实库/类型闭包/三条规则/`recordMerge`）、循环后算 `equalityClashes` 与组差集、文件头新增「Functional properties, inverse functional properties and keys」节并补拒绝清单与确定性说明；② `ontology-source.ts`：三个常量、`ImportedClass.hasKey?`、`ImportedProperty.functional?/inverseFunctional?`、特性三元组读取（对象存活属性才消费，数据属性/被丢弃属性留 `ignored`）、`owl:hasKey` 列表解析（唯一候选、非空、成员为存活对象属性）、文件头新增「Property characteristics and class keys」节；③ `reasoning-view.ts`：`equalities` 指标；④ `portal.ts`：CSS（`.pg-has-key`/`.pg-functional`/`.pg-inverse-functional`/`.pg-inferred-equalities`）、`inferredEqualityItem`、类行 `pg-has-key`、属性行两徽标、页面在个体后插入等值列表；⑤ `index.ts` 导出 `ReasoningInferredEquality`；⑥ 测试 4 文件 +14 测（`reasoning` 40→50、`ontology-source` 22→24、`reasoning-view` 16→17、`qa-reasoning-routes` 20→21），新分支全覆盖；⑦ `README.md` 三处（函数属性/键段、摘要渲染段、导入段）；⑧ 导出普查基线重建（`playground-surface` rationale 追加 round 246 句，totals 3,922/2,351/1,571）；⑨ `prettier → pnpm build → release-candidate --emit → --check`；⑩ 全仓 `pnpm check`；⑪ cortex `docs/DESIGN-INGESTION-AND-PLAYGROUND.md` §51；⑫ cortex-docs 04 §236.446 / 07 §143 / 05 附录 MD / 本 §101；⑬ 以 Lambertyan 提交推送两仓并监控 CI 与告警。

**验收读数（第 246 轮）**：`reasoning.test.ts` 40→**50**、`ontology-source.test.ts` 22→**24**、`reasoning-view.test.ts` 16→**17**、`qa-reasoning-routes.test.ts` 20→**21**；`reasoning.ts`/`ontology-source.ts`/`reasoning-view.ts` 包级覆盖 **100/100/100/100**（`portal.ts` 保持既有 99.00/98.58/98.40/99.02，无新遗漏）；`cortex-playground` **1,047 tests / 86 files**（+14），全仓 **13,150 / 720**（core 2,962/124、otel 13/1、storage 195/15、ai 529/30、io 1,123/77、playground 1,047/86、eval 4,652/198、memory 2,629/189）；全仓 `pnpm check` **exit 0**（13m02s，**二跑**：首跑因 ``prettier --write`` 改写了 `tools/export-census-baseline.json` 的缩进，令 `test_the_serialiser_reproduces_the_committed_ledger_byte_for_byte` 失败，重跑 `rebuild-export-census-baseline.py` 恢复 `indent=1` 规范格式后二跑全绿）；`coverage:gate` **536 files × 4 维 / 31 exempt / 0 ratcheted**（playground 77 files stat 99.80 / branch 99.46 / func 99.60 / line 99.86）；tools pytest **4,948 passed / 54 skipped / 331 subtests**；`guard:entry` 全过（playground 便携入口 67 文件 / **858,339 B** ≤ 848 KiB，余量约 10 KB）；`guard:bundle` 各包 `+0`；`guard:install` 8 包 **1,725 文件 / 6,922 KiB**（playground 240/701 KiB、io 360/956 KiB）；`manual:check` 12 页 / 114 例 / 97/97 / 24 specifier；`corpus:census` read 324.81 / assemble 1883.3 / stored 2131.1 ms / ratio 0.17x；`docs:crosscheck` 84/85（1 skipped，416 文档）；导出普查 **3,922 / 2,351 / 1,571 / 36 组**（`playground-surface` 215 不变，基线重建并追加 round 246 句）；发布候选 `matches`（8 包 31 门 publishable；playground **240 文件 / 3,094,020 B / `d939726b14245005…`**；io 360 / 4,076,654 B / `1c4ecc039bdd92f2…`；core 396 / 5,231,451 B / `7bf4edf65cc5c488…`）。

**门禁备注（第 246 轮）**：① 本轮 `prettier --write` 误覆盖导出普查基线（JSON 不在 `pnpm format` 的 `**/*.ts` 范围内，但 prettier 手工格式化会改成 `indent=2`），导致首跑 pytest 失败；修复是重跑 `rebuild-export-census-baseline.py`（它按 `indent=1` 写回并保留 rationale 追写句），随后二跑全绿——教训：**基线 JSON 只能由 `rebuild-export-census-baseline.py` 重写，不得进 prettier 文件列表**；② `guard:entry` 便携入口 843,287 B → **858,339 B**（+15 KB），预算 848 KiB（868,352 B）仅余约 10 KB，第 247 轮若继续加推理代码需按 1.08 规则重导预算；③ 新增导出 1 个且有调用方（孤儿 1,571 不变）；④ `reasoning.ts` 新增分支经两轮包级覆盖补齐：首轮 99.86/97.92（`recordMerge` 的「已合并」返回、`prp-fp`/`prp-ifp`/`prp-key` 三处 false 分支、排序比较器的 `via`/`individuals` 短路项），把对排序改为 `[left, right].sort(codePointCompare)` 去掉一个不可达三元分支，并补「两主体同值」「两主体同逆函数值」「同键双元组」「排序四键」四个测试后三文件 100×4。

**风险与决策**：`prp-key` 按「每个键属性存在共同值」实现（对齐表 5 与 Protege 实测）；键只在对象属性上读（文档无字面量事实），`hasKey` 成员非声明对象属性具名拒绝；`functional`/`inverseFunctional` 仅对象属性，数据属性上具名拒绝并在导入层留 `ignored`；`recordMerge` 只记**实际改变分组**的合并（同一对在多轮/多来源重复命中只记一次）；推导等式的来源 `via` 为属性 id 或类 id，规则名与 W3C 表 5 一致；推导冲突按最终组合并后判 `equalityClashes`；外层不动点必然终止（每轮至少减少一个组）；本轮 ¥0，读者层 DeepSeek 不变，不引入新依赖，不发布 npm 包。
本轮 ¥0，读者层 DeepSeek 不变，不引入新依赖，不发布 npm 包。

## 102. 第 247 轮：门户推理页补逆属性与不相交属性（`inverseOf` / `propertyDisjointWith` / `owl:AllDisjointProperties` → `prp-inv1`、`prp-inv2`、`prp-pdw`、`prp-adp`），并更正 SHACL 目标已实现的记录

**研究结论**（计划，先于执行写入）：
1. 第 246 轮后表 5 剩的是**逆属性**与**不相交属性**：W3C《OWL 2 Profiles》§4.3 表 5 `prp-inv1`（`T(?p1, owl:inverseOf, ?p2) ∧ T(?x, ?p1, ?y) → T(?y, ?p2, ?x)`）、`prp-inv2`（对称方向）、`prp-pdw`（`T(?p1, owl:propertyDisjointWith, ?p2) ∧ T(?x, ?p1, ?y) ∧ T(?x, ?p2, ?y) → false`）、`prp-adp`（`T(?x, rdf:type, owl:AllDisjointProperties) ∧ T(?x, owl:members, ?y) ∧ LIST[?y, ?p1…?pn] ∧ T(?u, ?pi, ?v) ∧ T(?u, ?pj, ?v) → false`，i<j）。`owl:AllDisjointProperties` 是 `sparql` 之外唯一还在 `ignored` 的 OWL 属性公理（导入文件头注释已点名），本轮补齐。
2. 语义：`owl:inverseOf` 与 `owl:propertyDisjointWith` 都是对称公理（OWL 2 Structural Spec §9.2.8、§9.2.7），文档模型在属性上各留 `inverseOf?: string[]` 与 `disjointWith?: string[]`，导入层把单边声明写成双边、把 `AllDisjointProperties` 成员按 `prp-adp` 展开为两两 `disjointWith`（与类侧 `AllDisjointClasses` 展开为 `owl:disjointWith` 同一做法）；推理器对这份文档再做对称闭包（手写 JSON 单边也生效）。
3. 事实闭包：内层不动点增加「逆属性」一步——对每个逆对 `(p, q)`，`(x, p, y)` 加 `(y, q, x)`；因逆对双向登记，`(x, q, y)` 也加 `(y, p, x)`（两条各推广一次即得）。逆属性产生的反向事实与超属性、链同在一个内层不动点里，因此反向事实继续触发 `prp-spo1`（超属性）、`prp-spo2`（链）、`prp-dom`/`prp-rng`（类型闭包），并进 `inferredFacts`；自逆 `p owl:inverseOf p` 天然成立。
4. 矛盾：`prp-pdw`/`prp-adp` 的前提是**同一有序对**被两个不相交属性断言（`(x,p,y)` 与 `(y,p,x)` 不矛盾）；在事实库（组根级）上找 `(subject, object)` 同时出现在 `p` 与 `q` 的边集中（`p = q` 即自不相交属性，任一事实即冲突），报告 `propertyClashes: { properties: [first, second], individuals: [subject, object] }`（属性对按码点排序、个体按 subject then object 保留方向），按 properties 三键再 individuals 两键排序；这是与类级 `contradictions`、个体级 `individualContradictions`、等式级 `equalityClashes` 并列的第四类矛盾，单独成表以便核对。
5. 视图：属性行加 `inverse <ids>`（`pg-inverse-of`）与 `disjoint <ids>`（`pg-disjoint-with`）；冲突行 `pg-property-clashes`/`pg-property-clash`（红字，两句式：自不相交 `is disjoint with itself` / 一般 `are related by both p and q, which are disjoint properties`）；摘要面板加 `property clashes` 指标、`contradicted` 徽标计入。所有模型文本 `escapeHtml`，无冲突不输出节点。
6. 更正上一轮终报：`cortex-core` 的 `sh:targetSubjectsOf` 与 `sh:targetObjectsOf` **已实现**（`shapes.ts` 的 `targetNodes` 已处理 `subjectsOf`/`objectsOf` 两种目标，`tools/fixtures/shacl12-core/targets` 用例在 `guard:shacl --suite core12` 的 173/173 full 中），`sh:target`（自定义目标）与 `sh:js` 仍是缺口；本轮不改 core。
7. 本轮不改 `cortex-io`（42/42 输入、21/21 导出不变，gap 为空）、不引入 npm 包、不发布 npm 包、读者层 DeepSeek 不变；`guard:entry` 便携入口预算按 1.08 规则重导（上轮余量约 10 KB，本轮推理代码继续增加字节）。

**步骤**：① `reasoning.ts`：`ReasoningProperty.inverseOf?/disjointWith?`、`ReasoningPropertyClash`、`OntologyReasoning.propertyClashes`、`checkProperty` 读两列表与校验（自身非对象属性或成员非已声明对象属性具名拒绝）、对称闭包、逆事实闭包、冲突检测与排序、文件头新增「Inverse properties and disjoint properties」节并更新拒绝/确定性说明；② `ontology-source.ts`：三个常量、`ImportedProperty.inverseOf?/disjointWith?`、`owl:inverseOf`/`owl:propertyDisjointWith` 双边读取、`owl:AllDisjointProperties` 列表展开与消费、`isDisjointListTriple` 泛化、文件头新增节并改「AllDisjointProperties 计入 ignored」旧句；③ `portal.ts`/`reasoning-view.ts`：CSS、属性行两 span、`propertyClashItem`、冲突列表、指标与徽标；④ `index.ts` 导出 `ReasoningPropertyClash`；⑤ 测试 4 文件增补 + 覆盖率 100×4；⑥ `README.md` 与 cortex 设计文档 §52；⑦ 导出普查基线重建（rationale 追加 round 247 句，不进 prettier）→ prettier → `pnpm build` → 发布候选 `--emit`/`--check`；⑧ 全仓 `pnpm check`；⑨ cortex-docs 04/07/05/本 §102 回填读数；⑩ 以 Lambertyan 提交推送两仓、监控 CI 与告警。

**验收读数（第 247 轮）**：`reasoning.test.ts` 50→**59**、`ontology-source.test.ts` 24→**26**、`reasoning-view.test.ts` 17→**18**、`qa-reasoning-routes.test.ts` 21→**22**；`reasoning.ts`/`ontology-source.ts`/`reasoning-view.ts` 包级覆盖 **100/100/100/100**（`portal.ts` 保持既有 99.00/98.58/98.40/99.02）；`cortex-playground` **1,060 tests / 86 files**（+13），全仓 **13,163 / 720**（core 2,962/124、otel 13/1、storage 195/15、ai 529/30、io 1,123/77、playground 1,060/86、eval 4,652/198、memory 2,629/189）；全仓 `pnpm check` **exit 0**（12m57s，**首跑即过**）；`coverage:gate` **536 files × 4 维 / 31 exempt / 0 ratcheted**（playground 77 files stat 99.79 / branch 99.45 / func 99.60 / line 99.85）；tools pytest **4,948 passed / 54 skipped / 331 subtests**；`guard:entry` 全过（playground 便携入口 67 文件 / **871,553 B** ≤ 919 KiB，预算按 1.08 规则由 848 KiB 重导至 919 KiB，算式 851.1 × 1.08 = 919.2 记入 `tools/entry-guard.mjs`）；`guard:bundle` 各包 `+0`；`guard:install` 8 包 **1,725 文件 / 6,929 KiB**（playground 240/708 KiB、io 360/956 KiB）；`manual:check` 12 页 / 114 例 / 97/97 / 24 specifier；`corpus:census` read 283.53 / assemble 1777.89 / stored 2026.27 ms / ratio 0.16x；`docs:crosscheck` 84/85（1 skipped，416 文档）；导出普查 **3,923 / 2,352 / 1,571 / 36 组**（`playground-surface` 215 不变，基线重建并追加 round 247 句）；发布候选 `matches`（8 包 31 门 publishable；playground **240 文件 / 3,134,046 B / `a1d59389949b4fb6…`**；io 360 / 4,076,654 B / `1c4ecc039bdd92f2…`；core 396 / 5,231,451 B / `7bf4edf65cc5c488…`）；全仓 `guard:shacl --suite core12` 复核 **173/173 full**（确认 `sh:targetSubjectsOf`/`targetObjectsOf` 已在套件内）。

**门禁备注（第 247 轮）**：① 便携入口自上轮 858,339 B 增至 871,553 B（+13,214 B），越过 848 KiB 预算 3,201 B，按 1.08 规则重导为 919 KiB（941,056 B）并补写 round 247 注释，`guard:entry` 与其 self-test 通过；② `prettier → pnpm build → --emit → --check` 一次匹配（且 `--check` 在预算重导后复核仍 `matches`）；③ 新增分支经包级覆盖首轮即补平：`reasoning.ts` 首轮 99.87/99.76 只缺「同主语不同客体不冲突」分支，补一例后三文件 100×4；④ 既有空读数期望补 `propertyClashes: []`、视图期望补 `property clashes` 指标（空文献字节不变）。

**风险与决策**：`inverseOf`/`disjointWith` 只对对象属性开放，数据属性上具名拒绝、导入层留 `ignored`；两公理对称（读取时双边，单边文档也生效，输出双边排序）；逆属性进入同一内层不动点（可继续触发超属性/链/域值类型，闭包有界）；冲突只按同一有序对（`(x,p,y)` 与 `(y,q,x)` 不冲突），`p disjointWith p` 允许并报每个断言；冲突在组根（`sameAs` 合并后）上检测、按 properties → subject → object 四键排序；`owl:AllDisjointProperties` 展开为两两 `disjointWith`（与类侧 `AllDisjointClasses` 同一做法），保留规则名 `prp-pdw`；`owl:AllDisjointProperties` 未解析/单成员/含非对象属性成员留 `ignored`；`sh:targetSubjectsOf`/`targetObjectsOf` 已在 core 实现并计入 SHACL 1.2 套件，上轮终报的「未提供」记录已更正，本轮不改 core；本轮 ¥0，读者层 DeepSeek 不变，不引入新依赖，不发布 npm 包。


## 103. 第 248 轮：门户推理页补对称/传递/反对称/非自反属性（`prp-symp` / `prp-trp` / `prp-asyp` / `prp-irp`）

**研究结论**（先于执行写入的计划）：
1. W3C《OWL 2 Profiles》§4.3 表 5 剩下的四条属性规则（本次联网逐条核对原文）：
   - `prp-trp`：`T(?p, rdf:type, owl:TransitiveProperty) ∧ T(?x, ?p, ?y) ∧ T(?y, ?p, ?z) → T(?x, ?p, ?z)`；
   - `prp-symp`：`T(?p, rdf:type, owl:SymmetricProperty) ∧ T(?x, ?p, ?y) → T(?y, ?p, ?x)`；
   - `prp-asyp`：`T(?p, rdf:type, owl:AsymmetricProperty) ∧ T(?x, ?p, ?y) ∧ T(?y, ?p, ?x) → false`；
   - `prp-irp`：`T(?p, rdf:type, owl:IrreflexiveProperty) ∧ T(?x, ?p, ?x) → false`。
   同表还确认 `prp-pdw`（第 247 轮已实现）。
2. 语义与模型：四条都是**对象属性**特性（文档无字面量值），数据属性上具名拒绝、导入留 `ignored`。前两条是推论规则：`symmetric: true` 把 `(x,p,y)` 反向 `(y,p,x)` 加入同一内层不动点；`transitive: true` 在该不动点内做 `(x,p,y) ∧ (y,p,z) → (x,p,z)`（快照遍历、个体有限故闭包有界），新事实继续触发 `prp-spo1`、`prp-spo2` 与域值类型。
3. 后两条是不一致规则：不拒绝文档，报告新增的 `propertyViolations: { property, rule: 'prp-asyp' | 'prp-irp', individuals: [first, second] }`。asymmetric 仅当双向断言同时存在时报告一次（自环算双向），对按码点排序（双向存在时方向无意义）；irreflexive 只报自环 `[x, x]`；同一属性同时标记两者且出现自环时按两条规则各报一次；在最终闭包后的 `sameAs` 组根上检测；排序 property → rule → individuals[0] → individuals[1]。
4. 视图：属性行新增 `pg-symmetric`、`pg-transitive`、`pg-asymmetric`、`pg-irreflexive` 徽标；新增 `pg-property-violations`/`pg-property-violation` 两句式（`… are related by p in both directions, which is asymmetric` / `… are related by p, which is irreflexive`）；摘要新增 `property violations` 指标（`property clashes` 之后）并计入 `contradicted` 徽标；全部 `escapeHtml`，无冲突不输出节点。
5. 导入层：`rdf:type owl:SymmetricProperty` / `owl:TransitiveProperty` / `owl:AsymmetricProperty` / `owl:IrreflexiveProperty` 读取为存活对象属性的对应标志并计入已读，数据属性或被丢弃属性留 `ignored`；六种特性统一为 `Characteristic` 表驱动读取。
6. 本轮不改 `cortex-io`（42/42 输入、21/21 导出不变）、不引入新依赖、不发布 npm 包、读者层 DeepSeek 不变、¥0；便携入口预算 919 KiB 无需重导（实测 882,022 B ≤ 941,056 B）。

**步骤**：① `reasoning.ts` 类型/校验/文档、对称与传递闭包、冲突检测与排序；② `ontology-source.ts` 四常量与特性表驱动；③ `portal.ts`/`reasoning-view.ts`/`index.ts`；④ 测试 4 文件 +12；⑤ 三文件覆盖 100×4；⑥ README 与英文设计文档 §53；⑦ 导出普查基线重建（rationale 追加 round 248 句，不进 prettier）；⑧ `prettier → pnpm build → --emit → --check`；⑨ 全仓 `pnpm check`；⑩ cortex-docs 04/07/05/本 §103 回填；⑪ 以 Lambertyan 提交推送两仓、监控 CI 与告警。

**验收读数（第 248 轮）**：`reasoning.test.ts` 59→**67**、`ontology-source.test.ts` 26→**28**、`reasoning-view.test.ts` 18→**19**、`qa-reasoning-routes.test.ts` 22→**23**；`reasoning.ts`/`ontology-source.ts`/`reasoning-view.ts` 包级覆盖 **100/100/100/100**；`cortex-playground` **1,072 tests / 86 files**（+12），全仓 **13,175 / 720**（core 2,962/124、otel 13/1、storage 195/15、ai 529/30、io 1,123/77、playground 1,072/86、eval 4,652/198、memory 2,629/189）；全仓 `pnpm check` **exit 0**（13m00s，**首跑即过**）；`coverage:gate` **536 files × 4 维 / 31 exempt / 0 ratcheted**（playground 77 files stat 99.81 / branch 99.48 / func 99.61 / line 99.87；包级汇总 99.80/99.48/99.60/99.86）；tools pytest **4,948 passed / 54 skipped / 331 subtests**（496.22s）；`guard:entry` 全过（playground 便携入口 67 文件 / **882,022 B** ≤ 919 KiB，无需重导）；`guard:bundle` 各包 `+0`；`guard:install` 8 包 **1,725 文件 / 6,934 KiB**（playground 240/713 KiB、io 360/956 KiB）；`manual:check` 12 页 / 114 例 / 97/97 / 24 specifier；`corpus:census` read 302.34 / assemble 1833.28 / stored 2051.03 ms / ratio 0.16x；`docs:crosscheck` 84/85（1 skipped，416 文档）；导出普查 **3,924 / 2,354 / 1,570 / 36 组**（`playground-surface` 215 不变，基线重建并追加 round 248 句）；发布候选 `matches`（8 包 31 门 publishable；playground **240 文件 / 3,164,266 B / `af03d119a342a646…`**；io 360 / 4,076,654 B / `1c4ecc039bdd92f2…`；core 396 / 5,231,451 B / `7bf4edf65cc5c488…`）。

**门禁备注（第 248 轮）**：① 便携入口自上轮 871,553 B 增至 882,022 B（+10,469 B），仍在 919 KiB 预算内，无需重导；② `prettier → pnpm build → --emit → --check` 一次匹配；③ 首轮包级覆盖 `reasoning.ts` 缺「asymmetric 排序第二键」分支、`ontology-source.ts` 缺「同一特性第二个属性」与「逆属性三元组非具名/非 IRI」分支，分别补一例后三文件 100×4；④ 既有空读数期望补 `propertyViolations: []`、视图期望补 `property violations` 指标（空文献字节不变）。

**风险与决策**：四条特性只对对象属性开放；asymmetric/irreflexive 只作冲突报告而不拒绝；asymmetric 对按码点排序（自反自环按对 `[x,x]`，且 `prp-asyp` 与 `prp-irp` 各自独立成条）；冲突在 `sameAs` 组根上检测、排序稳定；`owl:AsymmetricProperty`/`owl:IrreflexiveProperty` 属 OWL 2（非 OWL 1），导入仅读取这四个类型，不读 `owl:propertyDisjointWith` 以外新公理；不引入任何 OWL npm 库（自研约 95 行推理 + 约 20 行导入），维持零依赖/单页无脚本。竞品对照（`05` 附录 MF）：W3C 表 5 四条原文、OWL 2 四条特性公理、Protégé/HermiT 与 owlrl 物化/不一致报告。SOTA 位置不变（`S1` 94.55% vs Maximem Synap 95.6%、`MR` 89.05% vs MemCog 92.48%、`C1` 5,947 vs Zep 4,400 / Maximem 7,400、DISO `R+` 0.9656），累计确认成本 ¥1,100.323819。下一轮 ¥0 优先：限制/基数/否定断言（`owl:Restriction`、`owl:cardinality` 等）、`sh:target` 自定义目标与 `sh:js` 沙箱设计评审、`expand-population-retrieval` 派发入口；需预算：`memcog-mr` 5.87、`expand-population` 10.45、`locomo` 7.28。


## 104. 第 249 轮：门户推理页补等价属性与否定属性断言（`prp-eqp1/2`、`prp-npa1`），OWL 2 RL 表 5 现覆盖 18/20

**研究结论**（先于执行写入的计划）：
1. W3C《OWL 2 Profiles》§4.3 表 5 共 20 条属性规则（本轮联网逐条核对原文）：`prp-ap`、`prp-dom`、`prp-rng`、`prp-fp`、`prp-ifp`、`prp-irp`、`prp-symp`、`prp-asyp`、`prp-trp`、`prp-spo1`、`prp-spo2`、`prp-eqp1`、`prp-eqp2`、`prp-pdw`、`prp-adp`、`prp-inv1`、`prp-inv2`、`prp-key`、`prp-npa1`、`prp-npa2`。前 18 条中除 `prp-ap`（平凡自反规则）与本轮两条（`prp-eqp1/2`、`prp-npa1`）外均已实现；`prp-npa2` 前提是字面量三元组 `T(?i, ?p, ?lt)`，文档层不表示字面量事实，故不读（节点整体留 `ignored`）。实现本轮两条后表 5 覆盖 18/20，剩余 2 条一条平凡、一条需要字面量。
2. `prp-eqp1`：`T(?p1, owl:equivalentProperty, ?p2) ∧ T(?x, ?p1, ?y) → T(?x, ?p2, ?y)`；`prp-eqp2` 为反向。公理对称：文档只写一边也双边生效；等价属性上的事实复制进入同一内层不动点（继续触发 `prp-spo1`、`prp-spo2`、逆、对称、传递与域值类型），使等价事实像断言事实一样参与全部属性规则与否定断言检测。
3. `prp-npa1`：`T(?x, owl:sourceIndividual, ?i1) ∧ T(?x, owl:assertionProperty, ?p) ∧ T(?x, owl:targetIndividual, ?i2) ∧ T(?i1, ?p, ?i2) → false`。文档层新增 `negativeAssertions: [{ source, property, target }]`；在闭包后的 `sameAs` 组根上检查事实库，命中即向既有 `propertyViolations` 追加 `{ property, rule: 'prp-npa1', individuals: [source, target] }`（按否认方向，不去重方向）；同一否认重复声明或经组根合并产生同一三元组只报一次；事实不存在时不报（否定断言本身不是推论规则）。
4. 校验与拒绝：`equivalentProperty` 非数组/非非空字符串按既有 `checkIdList` 具名拒绝；数据属性上出现 `equivalentProperty` 具名拒绝；指向未声明/数据属性的成员沿用属性成员校验循环具名拒绝。`negativeAssertions` 非数组、条目缺非空 `source`/`property`/`target`、`property` 非已声明对象属性、`source`/`target` 非已声明个体均具名拒绝。
5. 导入层：`owl:equivalentProperty` 在两端均为存活对象属性时双边写入（数据属性/被丢弃/非属性端留 `ignored`）；`owl:NegativePropertyAssertion` 节点（要求 `rdf:type` 为该类，`owl:sourceIndividual`/`owl:assertionProperty`/`owl:targetIndividual` 均为具名非实体 IRI，属性为存活对象属性）写入 `negativeAssertions`、声明两端个体、四条结构三元组计已读；带 `owl:targetValue`、缺项、实体端、非对象/被丢弃属性、字面量端、重复节点均留 `ignored`，重复节点输出去重。
6. 视图：属性行新增 `pg-equivalent-property`（`equivalent …`，位于 inverse/disjoint 之后）；新增 `pg-negative-assertions`/`pg-negative-assertion` 行（`source property target is denied`），位于 `propertyViolations` 之后；`propertyViolationItem` 增 `prp-npa1` 句式（`… are related by p, which a negative property assertion denies`）；摘要面板在 `property violations` 后新增 `negative assertions` 指标，`contradicted` 徽标沿用 `propertyViolations` 非空条件；全部转义、无内容不输出节点。
7. 本轮不改 `cortex-io`（42/42 输入、21/21 导出不变）、不引入新依赖、不发布 npm 包、读者层 DeepSeek 不变、¥0；便携入口预算 919 KiB 无需重导（实测 895,040 B ≤ 941,056 B）。

**步骤**：① `reasoning.ts`：类型与拒绝、`symmetricLinks` 等价链接表、属性映射、内层不动点 `prp-eqp1/2` 复制、`prp-npa1` 冲突与去重、`negativeAssertions` 回显排序；② `ontology-source.ts`：常量与类型、等价属性双边读取、否定断言节点读取与 `ignored` 精确扣减；③ `reasoning-view.ts` 指标与徽标、`portal.ts` CSS/属性行/两类行/违例句式、`index.ts` 导出；④ 测试 4 文件 +12；⑤ 三文件覆盖 100×4；⑥ README 与英文设计文档 §54；⑦ 导出普查基线重建（rationale 追加 round 249 句，不进 prettier）；⑧ `prettier → pnpm build → --emit → --check`；⑨ 全仓 `pnpm check`；⑩ cortex-docs 04/07/05/本 §104 回填；⑪ 以 Lambertyan 提交推送两仓、监控 CI 与告警。

**验收读数（第 249 轮）**：`reasoning.test.ts` 67→**74**、`ontology-source.test.ts` 28→**31**、`reasoning-view.test.ts` 19→**20**、`qa-reasoning-routes.test.ts` 23→**24**；`reasoning.ts`/`ontology-source.ts`/`reasoning-view.ts` 包级覆盖 **100/100/100/100**（`portal.ts` 99.03/98.63/98.44/99.05）；`cortex-playground` **1,084 tests / 86 files**（+12），全仓 **13,187 / 720**（core 2,962/124、otel 13/1、storage 195/15、ai 529/30、io 1,123/77、playground 1,084/86、eval 4,652/198、memory 2,629/189）；全仓 `pnpm check` **exit 0**（13m13s，**首跑即过**）；`coverage:gate` **536 files × 4 维 / 31 exempt / 0 ratcheted**（playground 77 files stat 99.81 / branch 99.49 / func 99.61 / line 99.87）；tools pytest **4,948 passed / 54 skipped / 331 subtests**（488.42s）；`guard:entry` 全过（playground 便携入口 67 文件 / **895,040 B** ≤ 919 KiB，无需重导）；`guard:bundle` 全 PASS（storage/core 各基线 `+0`）；`guard:install` 8 包 **1,725 文件 / 6,941 KiB**（playground 240/720 KiB、io 360/956 KiB）；`manual:check` 12 页 / 114 例 / 97/97 / 24 specifier；`corpus:census` read 314.23 / assemble 2044.06 / stored 2165.24 ms / ratio 0.15x；`docs:crosscheck` 84/85（1 skipped，416 文档）；导出普查 **3,925 / 2,355 / 1,570 / 36 组**（`playground-surface` 215 不变，基线重建并追加 round 249 句）；发布候选 `matches`（8 包 31 门 publishable；playground **240 文件 / 3,203,178 B / `b9b1b78557db7c40…`**；io 360 / 4,076,654 B / `1c4ecc039bdd92f2…`；core 396 / 5,231,451 B / `7bf4edf65cc5c488…`）。

**门禁备注（第 249 轮）**：① 便携入口自上轮 882,022 B 增至 895,040 B（+13,018 B），仍在 919 KiB（941,056 B）预算内，无需重导；② `prettier → pnpm build → --emit → --check` 一次匹配；③ 包级覆盖首轮 `ontology-source.ts` 缺「否定断言属性为被丢弃对象属性」分支（line 1062），补 `_:dropped`（`ex:loose` 无 domain/range）一例后 `ignored` 19→23、三文件 100×4；④ 既有空读数期望补 `negativeAssertions: []`、视图期望补 `negative assertions` 指标（空文献字节不变）；⑤ prettier 对 `docs/DESIGN-INGESTION-AND-PLAYGROUND.md` 会重排既有段落（339 行），本轮按既有约定不把该 markdown 交给 prettier，只格式化 9 个 `.ts` 与 README，导出普查基线只由重建脚本重写。

**风险与决策**：等价属性只对对象属性开放（数据属性上具名拒绝，导入留 `ignored`）；等价链接对称、自等价 `p equivalentProperty p` 合法（与自逆一致）；`prp-npa1` 只报告不拒绝，方向保留（source→target），重复去重按三元组；否定断言只在闭包后的组根上检查，故等价/超属性/链/合并推出的断言同样触发；`prp-npa2` 与字面量否定断言不读（文档无字面量事实）；`prp-ap` 不实现（平凡规则，注解属性不上推理页）；本轮不引入任何 OWL npm 库（自研约 110 行推理 + 约 95 行导入），维持零依赖/单页无脚本。竞品对照（`05` 附录 MG）：W3C 表 5 全部 20 条规则与 `prp-eqp1/2`、`prp-npa1/2` 原文、OWL 2 Structural Specification 的 `EquivalentObjectProperties` 与 `NegativeObjectPropertyAssertion`、Protégé/HermiT 与 owlrl/Jena/RDF4J 对照表。SOTA 位置不变（`S1` 94.55% vs Maximem Synap 95.6%、`MR` 89.05% vs MemCog 92.48%、`C1` 5,947 vs Zep 4,400 / Maximem 7,400、DISO `R+` 0.9656），累计确认成本 ¥1,100.323819。下一轮 ¥0 优先：限制/基数（`owl:Restriction`：`hasValue`/`someValuesFrom`/`allValuesFrom`/`maxCardinality` 等，表 4/表 5 `cls-*` 规则）、`sh:target` 自定义目标与 `sh:js` 沙箱设计评审、`expand-population-retrieval` 派发入口；需预算：`memcog-mr` 5.87、`expand-population` 10.45、`locomo` 7.28。


## 105. 第 250 轮：门户推理页补属性限制（`owl:Restriction`：`hasValue`/`someValuesFrom`/`allValuesFrom`，表 6 `cls-hv1/2`、`cls-svf1/2`、`cls-avf`）

**研究结论**（先于执行写入的计划）：
1. W3C《OWL 2 Profiles》§4.3 表 6「The Semantics of Classes」逐条原文（本轮联网核对）：`cls-hv1`：`T(?x, owl:hasValue, ?y) ∧ T(?x, owl:onProperty, ?p) ∧ T(?u, rdf:type, ?x) → T(?u, ?p, ?y)`；`cls-hv2`：`T(?x, owl:hasValue, ?y) ∧ T(?x, owl:onProperty, ?p) ∧ T(?u, ?p, ?y) → T(?u, rdf:type, ?x)`；`cls-svf1`：`T(?x, owl:someValuesFrom, ?y) ∧ T(?x, owl:onProperty, ?p) ∧ T(?u, ?p, ?v) ∧ T(?v, rdf:type, ?y) → T(?u, rdf:type, ?x)`；`cls-svf2`：`T(?x, owl:someValuesFrom, owl:Thing) ∧ T(?x, owl:onProperty, ?p) ∧ T(?u, ?p, ?v) → T(?u, rdf:type, ?x)`；`cls-avf`：`T(?x, owl:allValuesFrom, ?y) ∧ T(?x, owl:onProperty, ?p) ∧ T(?u, rdf:type, ?x) ∧ T(?u, ?p, ?v) → T(?v, rdf:type, ?y)`。同表另有 `cls-maxc1`/`cls-maxc2`/`cls-maxqc1..4`（基数限制：`false` 与 `sameAs` 结论）与 `cls-oo`（`owl:oneOf` 枚举），它们需要在等式不动点里新增派生相等与矛盾类型，本轮不做、记入下一轮候选（`cls-hv1/2`、`cls-svf1/2`、`cls-avf` 是本轮范围）。
2. 文档层新增可选 `restrictions` 数组，每条 `{ id, kind: 'hasValue'|'someValuesFrom'|'allValuesFrom', onProperty, value?（hasValue 的个体 id）, onClass?（其余两种的类/表达式 id）, subClassOf?, equivalentClass? }`。`onProperty` 必须具名已声明对象属性；`hasValue.value` 必须具名已声明个体；`someValuesFrom`/`allValuesFrom.onClass` 为非空类项（命名类、表达式或限制 id 均可，开放模型保留未声明引用）；`id` 不得与类 id、表达式 id 重复；`subClassOf`/`equivalentClass` 沿用类列表校验；畸形或越界引用全部具名拒绝。限制项与表达式项一样作为「匿名类项」参与 `sup` 上闭包、`nodeOf`、`referenced`、定义渲染与 `disjointWith` 拒绝。
3. 语义落地：类型闭包从「命名类集合」升级为「类项集合」（命名类组根 ∪ 表达式 ∪ 限制），由 `closeTypes()` 在事实不动点后重算到稳定：先加入断言类型的 `sup` 可达项，再加 `prp-dom`/`prp-rng`，再做 `cls-hv2`（事实匹配→个体属限制）、`cls-svf1`（事实对象的类型闭包含填充类→主体属限制）、`cls-svf2`（`someValuesFrom owl:Thing` 对任意对象成立）、`cls-avf`（属限制者的事实对象获填充类类型）；`cls-hv1` 在事实闭包中由「属限制者」推出 `(u, p, a)` 事实，新事实再触发 `prp-spo1`/`prp-spo2`/逆/对称/传递/等价属性/域值类型与全部一致性检查（不相交、函数、键、否定断言、不对称/非自反）。类型项新增与事实新增构成内层不动点：事实闭包 → 类型闭包 → 若类型增长则再跑事实闭包，直到两者都不再增长；外层 `sameAs` 合并循环不变。
4. `owl:Thing` 作为隐式顶类：`someValuesFrom owl:Thing` 对任意本体成立（`cls-svf2`），`allValuesFrom owl:Thing` 不向个体添加任何类型（避免把顶类写进 `types` 读数）。
5. 导入层：空白节点含 `owl:onProperty` 与恰一个 `owl:hasValue`/`owl:someValuesFrom`/`owl:allValuesFrom` 时按限制处理，`id` 为结构式 `expr:hasValue(p, a)` / `expr:someValuesFrom(p, C)` / `expr:allValuesFrom(p, C)`；填充物可为命名类 IRI 或嵌套的表达式/限制空白节点；`hasValue` 仅接受具名 IRI 且不指向声明中的类/属性/表达式；`onProperty` 必须是「单 domain 单 range 的声明对象属性」（与文档存活属性规则一致，用同样的语法预扫描在表达式构建前判定）；结构三/四条三元组（`rdf:type owl:Restriction`、`owl:onProperty`、填充谓词）计已读，其余畸形节点留 `ignored`；`hasValue` 的个体在导入时声明为个体。
6. 视图：摘要面板在 `expressions` 之后新增 `restrictions` 指标；导入摘要面板在 `expressions` 之后新增 `restrictions` 指标；类定义文本渲染 `∃p.C`（`someValuesFrom`）、`∀p.C`（`allValuesFrom`）、`∃p.{a}`（`hasValue`），沿用既有 `pg-definition` 转义渲染；无内容不输出节点。
7. 本轮不改 `cortex-io`（42/42 输入、21/21 导出不变）、不引入新依赖、不发布 npm 包、读者层 DeepSeek 不变、¥0；便携入口预算 919 KiB 不变（若超则按 1.08 规则重导）。

**步骤**：① `reasoning.ts`：类型/校验/`anonymousIds`、`sup` 与 `referenced`/定义、`renderExpression` 支持限制、`closeTypes` 与 `cls-hv1/2`、返回 `restrictionCount`；② `ontology-source.ts`：常量/类型、语法预扫描、限制构建与嵌套、`ignored` 精确扣减、个体声明与 `restrictions` 输出、`restrictions` 计数；③ `reasoning-view.ts`/`portal.ts` 指标；④ 测试 4 文件；⑤ 覆盖 100×3；⑥ README 与英文设计文档 §55；⑦ 导出普查基线（rationale 追加 round 250 句）；⑧ `prettier → pnpm build → --emit → --check`；⑨ 全仓 `pnpm check`；⑩ cortex-docs 回填；⑪ 提交推送与 CI/告警。

**验收读数（第 250 轮）**：`reasoning.test.ts` 74→**78**、`ontology-source.test.ts` 31→**34**、`reasoning-view.test.ts` 20→**21**、`qa-reasoning-routes.test.ts` 24→**25**；`reasoning.ts`/`ontology-source.ts`/`reasoning-view.ts` 包级覆盖 **100/100/100/100**（`portal.ts` 99.03/98.63/98.44/99.05）；`cortex-playground` **1,093 tests / 86 files**（+9），全仓 **13,196 / 720**；`pnpm check` **exit 0**（13m36s，首跑即过）；`coverage:gate` 536 files × 4 维 / 31 exempt / 0 ratcheted（playground 77 files 99.81/99.50/99.61/99.87）；tools pytest 4,948 / 54 skipped / 331 subtests（499.28s）；`guard:entry` 全过（playground 便携入口 67 文件 / **914,893 B** ≤ 941,056 B，无需重导）；`guard:bundle` 每包 `+0`；`guard:install` 8 包 1,725 文件 / 6,952 KiB（playground 240/731 KiB）；`manual:check` 12 页 / 114 例 / 97/97 / 24 specifier；`corpus:census` 291.04 / 1924.14 / 2069.47 ms / 0.15x；`docs:crosscheck` 84/85（1 skipped，416 文档）；导出普查 3,925 / 2,355 / 1,570 / 36 组；发布候选一次匹配（playground **240 文件 / 3,264,405 B / `3606711277b2f5d8…`**）。

**门禁备注与风险决策**：① 便携入口由 895,040 B 增至 914,893 B（+19,853 B），仍低于 919 KiB（941,056 B）预算，未重导；② `reasoning.ts` 首轮单文件覆盖缺口（`cls-hv2` 独立路径、`restriction.equivalents` 含匿名项、`parents/equivalents` 的 `undeclared` 分支、`differentFrom` 去重、`allValuesFrom` 无事实成员继续分支）以新增测试补齐而非豁免；`ontology-source.ts` 以自环/字面量/共享节点夹具补齐 `buildTerm` 自缓存与 `rdf:type owl:Class` 分支；③ 类型闭包与事实闭包构成互推不动点（`rulesGrowth` 外层），保证 `cls-hv1` 派生事实进入全部既有检查；④ `owl:Thing` 为隐式顶类，不写入 `types` 读数；⑤ 不引入 OWL npm 库（本轮约 150 行推理 + 约 300 行导入），维持零依赖/单页无脚本；⑥ `cls-maxc1/2`、`cls-maxqc1..4`、`cls-oo` 不读并记入下一轮候选；⑦ 竞品对照见 `05` 附录 MH。

## 106. 第 251 轮：门户推理页补基数限制与枚举类（`cls-maxc1/2`、`cls-maxqc1..4`、`cls-oo`），OWL 2 RL 表 6 全覆盖

**研究结论**（先于执行写入的计划）：
1. W3C《OWL 2 Profiles》§4.3 表 6「The Semantics of Classes」剩余七条规则逐条原文（本轮联网核对）：`cls-maxc1`：`T(?x, owl:maxCardinality, "0"^^xsd:nonNegativeInteger) ∧ T(?x, owl:onProperty, ?p) ∧ T(?u, rdf:type, ?x) ∧ T(?u, ?p, ?y) → false`；`cls-maxc2`：同前提把 `"0"` 换 `"1"`，结论 `T(?y1, owl:sameAs, ?y2)`（前提含 `T(?u, ?p, ?y1)`、`T(?u, ?p, ?y2)`）；`cls-maxqc1`：`T(?x, owl:maxQualifiedCardinality, "0") ∧ T(?x, owl:onProperty, ?p) ∧ T(?x, owl:onClass, ?c) ∧ T(?u, rdf:type, ?x) ∧ T(?u, ?p, ?y) ∧ T(?y, rdf:type, ?c) → false`；`cls-maxqc2`：`owl:onClass` 为 `owl:Thing` 时去掉 `T(?y, rdf:type, ?c)`，结论 `false`；`cls-maxqc3`：`"1"` 且 `?c` 非顶类时前提含两值均属 `?c`，结论 `T(?y1, owl:sameAs, ?y2)`；`cls-maxqc4`：`"1"` 且 `owl:onClass owl:Thing` 时结论 `T(?y1, owl:sameAs, ?y2)`；`cls-oo`：`T(?c, owl:oneOf, ?x) ∧ LIST[?x, ?y1, ..., ?yn] → T(?y1, rdf:type, ?c) ... T(?yn, rdf:type, ?c)`（注意不是析取：枚举成员各自获类类型）。owlrl 的 `OWLRL.py` 以 `add_error` 实现 maxc1/maxqc1/maxqc2、以 `store_triple((y1, owl:sameAs, y2))` 实现 maxc2/maxqc3/maxqc4（把 maxqc1/2 合并、maxqc3/4 合并），并以同一条 `cls-oo` 展开列表；本轮覆盖后表 6 的 12 条类规则全部落地。
2. 文档层：`restrictions[].kind` 扩为 `hasValue | someValuesFrom | allValuesFrom | maxCardinality | maxQualifiedCardinality`；`maxCardinality` 带 `cardinality: 0 | 1`（无 `onClass`、无 `value`），`maxQualifiedCardinality` 带 `onClass`（类项，可为 `owl:Thing`）与 `cardinality: 0 | 1`；`cardinality` 非 0/1 或缺失、`maxQualifiedCardinality` 缺 `onClass` 均为具名拒绝。无 `onClass` 的 `maxCardinality` 内部等价于 `maxQualifiedCardinality` 的 `owl:Thing` 形式（`cls-maxc1`≡`cls-maxqc2`、`cls-maxc2`≡`cls-maxqc4`）。定义渲染 `≤0 p`、`≤1 p`、`≤1 p.C`。
3. 语义落地：`cls-maxc2`/`cls-maxqc3`/`cls-maxqc4` 是等式规则——在既有 `sameAs` 外层不动点（`growing`）内、`prp-fp`/`prp-ifp`/`prp-key` 之后执行，同样经 `recordMerge` 记入 `inferredEqualities`（`rule` 扩为 `cls-maxc2 | cls-maxqc3 | cls-maxqc4`，`via` 为限制 id）并触发下一轮事实/类型闭包；`cls-maxc1`/`cls-maxqc1`/`cls-maxqc2` 是不一致规则——在闭包完成后按最终事实库与类型项表检测，写入新读数 `cardinalityClashes: [{ restriction, rule, property, individual, value }]`（按 restriction → individual → value 排序），并入 `contradicted` 徽标。`cls-maxqc3` 的“属 `?c`”按类型项闭包判断（含子类、等价类与限制推导出的类型）。
4. 类枚举：`classes[].oneOf: string[]`（已声明个体 id，去重排序）；`cls-oo` 在类型闭包 `closeTypes` 中把每个成员加为该类类型，因此与不相交（个体矛盾）、属性域值、`someValuesFrom` 填充、`hasValue`/基数等式、否定断言等全部既有检查联动；类输出新增 `oneOf`（非空才出现），`definitions` 追加 `{a, b}` 文本。
5. 导入层：`owl:Restriction` 节点识别 `owl:maxCardinality`/`owl:maxQualifiedCardinality` 字面量 `0`/`1`（只接受这两个词法值），`maxCardinality` 不带 `owl:onClass`、`maxQualifiedCardinality` 恰一个 `owl:onClass`（命名类、嵌套表达式或限制）；结构式 id `expr:maxCardinality(p, 0)`、`expr:maxQualifiedCardinality(p, C, 1)`；结构三元组（`rdf:type`、`owl:onProperty`、`owl:maxCardinality`/`owl:maxQualifiedCardinality`、`owl:onClass`）计已读，畸形/字面量类/多值留 `ignored`。`owl:oneOf` 仅读具名类上的已解析 RDF 列表（成员为具名非实体，至少一个），声明成员为个体并写 `oneOf`，`owl:oneOf` 三元组与列表 `rdf:first`/`rdf:rest` 计已读；空白节点 `owl:oneOf`、含实体成员、未解析列表与多值 `owl:oneOf` 留 `ignored`。
6. 视图：推理摘要与导入面板不变指标位置；推理摘要新增 `cardinality clashes` 指标（`property violations` 之后、`negative assertions` 之前）并入 `contradicted` 徽标；新增 `pg-cardinality-clashes`/`pg-cardinality-clash` 行；`pg-inferred-equality` 行直接显示新规则名与限制 id；类行 `pg-definition` 显示 `≤1 p.C` 与 `{a, b}`。
7. 本轮不改 `cortex-io`（42/42 输入、21/21 导出不变）、不引入新依赖、不发布 npm 包、读者层 DeepSeek 不变、¥0；便携入口预算 919 KiB（941,056 B）不变（当前 914,893 B，若超则按 1.08 规则重导）。

**步骤**：① `reasoning.ts`：类型/校验/`renderExpression`、`oneOf`、`closeTypes` 的 `cls-oo`、外层循环的基数等式、闭包后的 `cardinalityClashes`、`inferredEqualities` 规则扩充；② `ontology-source.ts`：常量/类型、限制声明的基数与 `owl:onClass` 收集与构建、`owl:oneOf` 列表与个体声明、`ignored` 精确扣减、`restrictions`/`classes` 输出；③ `reasoning-view.ts`/`portal.ts` 指标与行；④ 测试 4 文件；⑤ 覆盖 100×3；⑥ README 与英文设计文档 §56；⑦ 导出普查基线（rationale 追加 round 251 句）；⑧ `prettier → pnpm build → --emit → --check`；⑨ 全仓 `pnpm check`；⑩ cortex-docs 回填（追踪 §236.451、SOTA §148、竞品附录 MI）；⑪ 提交推送与 CI/告警。

**验收读数与门禁（执行后回填）**：
- **落地**：① `reasoning.ts`：`ReasoningClass.oneOf`、`ReasoningRestriction` 五种 kind（基数两种带 `cardinality: 0 | 1`，`maxCardinality` 无 `onClass`、内部 `operand = owl:Thing`，`maxQualifiedCardinality` 须非空 `onClass`）、`ReasoningInferredEquality.rule` 扩为 `cls-maxc2 | cls-maxqc3 | cls-maxqc4`、新类型 `ReasoningCardinalityClash`（`rule: cls-maxc1 | cls-maxqc1 | cls-maxqc2`）与 `OntologyReasoning.cardinalityClashes`（恒存在，排序 restriction → individual → value，并入 `contradicted`）；`renderExpression` 渲染 `owl:Thing`、`≤0 p`、`≤1 p`、`≤1 p.C`，类定义追加 `{a, b}`；`closeTypes` 增 `cls-oo` 并跳过基数限制；外层 `rulesGrowth` 在 `prp-key` 后执行一基数等式（`recordMerge`，经既有 `sameAs` 群组与事实/类型重建）；闭包后按最终事实库与 `typeTerms` 生成零基数不一致。② `ontology-source.ts`：新常量 `OWL_MAX_CARDINALITY` / `OWL_MAX_QUALIFIED_CARDINALITY` / `OWL_ON_CLASS` / `OWL_ONE_OF`，限制节点收集 `cardinalities` 与 `onClasses`，`classOperand` 处理命名类/嵌套表达式/限制与 `owl:Thing`，`buildTerm` 分支按「恰一填充走旧逻辑，否则取唯一基数谓词并要求字面量 `0`/`1` 与合法 `onClass`」结构化 id `expr:maxCardinality(p, n)` / `expr:maxQualifiedCardinality(p, C, n)`；`consumedExpressionTriples` 纳入 `owl:onClass` 与两基数谓词；个体声明块前移到 `restrictions` 之后、`classes` 之前；`owl:oneOf` 仅读具名已声明类上的唯一已解析非空列表（成员须具名非实体），写 `oneOf`、声明成员为个体、列表节点计已读，畸形留 `ignored`；输出 `restrictions`/`classes.oneOf` 与精确 `ignored` 记账。③ `reasoning-view.ts`/`portal.ts`：`cardinality clashes` 指标插在 `property violations` 与 `negative assertions` 之间、`contradicted` 并入、`pg-cardinality-clashes`/`pg-cardinality-clash` 两种句式、`index.ts` 导出 `ReasoningCardinalityClash`。④ README 与英文设计文档 §56 同步，删除「Cardinality restrictions and `owl:oneOf` are not read」旧句，改为五种 kind、`cardinality`、`oneOf`、`cardinalityClashes`、新规则名与导入说明。
- **测试与覆盖**：`reasoning.test.ts` 78→**83**、`ontology-source.test.ts` 34→**36**、`reasoning-view.test.ts` 21→**22**、`qa-reasoning-routes.test.ts` 25→**26**（四文件 167 例全过）；`reasoning.ts` / `ontology-source.ts` / `reasoning-view.ts` 包级覆盖 **100/100/100/100**（`portal.ts` 99.03/98.63/98.44/99.05）；`cortex-playground` **1,102 tests / 86 files**（+9），全仓 **13,205 / 720**（core 2,962/124、otel 13/1、storage 195/15、ai 529/30、io 1,123/77、playground 1,102/86、eval 4,652/198、memory 2,629/189）。
- **门禁**：`prettier → pnpm build` 通过；导出普查 **3,926 导出 / 2,356 有调用方 / 1,570 孤儿 / 36 组**（`playground-surface` 仍 215，`ReasoningCardinalityClash` 被 `portal.ts` 消费有调用方），基线 rationale 追加 round 251 句并重建（不进 prettier），`--check` 通过；发布候选重发并一次匹配 `matches (8 package(s), 31 gate(s), publishable)`（playground **240 文件 / 3,318,354 B / `231dd5f76fe87eaf1f984574c637ca37538197aa1608db0730b4d91005a54175`**，io 360 / 4,076,654 B、core 396 / 5,231,451 B 不变）；全仓 `pnpm check` **exit 0**（13m11s，**首跑即过**）；`coverage:gate` 536 files × 4 维 / 31 exempt / 0 ratcheted（playground 77 files 99.82/99.52/99.61/99.87）；tools pytest **4,948 / 54 skipped / 331 subtests**（497.27s）；`guard:entry` 全过（playground 便携入口 67 文件 / **933,480 B** ≤ 941,056 B，无需重导）；`guard:bundle` 每包 `+0`；`guard:install` 8 包 **1,725 文件 / 6,962 KiB**；`guard:assemble` 46 字段 / 40 forwarded / 6 explained / 0 open；`guard:browser` 24 checks；`manual:check` 12 页 / 114 例 / 97/97 / 24 specifier；`corpus:census` 343.97 / 2003.57 / 2161.02 ms / **0.17x**；`docs:crosscheck` 84/85（1 skipped，416 文档）；`format` 通过。
- **风险与决策**：W3C 表 6 剩余七条本轮已联网逐条核对原文，owlrl 的 `OWLRL.py` 以三种 `add_error`（maxc1/maxqc1/maxqc2）、三种 `store_triple(sameAs)`（maxc2/maxqc3/maxqc4）与单条 `cls-oo` 展开实现；本轮覆盖后表 6 **12/12**；`maxCardinality` 与 `maxQualifiedCardinality(owl:Thing)` 语义等价（`cls-maxc1`≡`cls-maxqc2`、`cls-maxc2`≡`cls-maxqc4`），文档层保持两种 kind 以对齐 OWL 语法；`cls-maxqc3` 的填充归属按类型项闭包判断，`cls-oo` 的成员类型进入全部既有检查；不引入新依赖、`cortex-io` 未改（42/42 输入、21/21 导出不变）、未发布 npm 包、读者层 DeepSeek 不变、本轮 **¥0**（累计确认 **¥1,100.323819**）；SOTA 位置不变。

## 107. 第 252 轮：SHACL-AF 自定义目标（`sh:target`：`sh:SPARQLTarget` / `sh:SPARQLTargetType`），门户 `/validate` 直通

**研究结论（先于执行写入的计划）**：
1. W3C《SHACL Advanced Features》（2017-06-08 W3C Working Group Note）§3 Custom Targets：`sh:target` 的值是 shapes graph 中的 IRI 或空白节点，引擎按该节点的 `rdf:type` 决定目标计算方式；`sh:SPARQLTarget` 恰有一个 `sh:select`（合法 SPARQL 1.1 SELECT，单一结果变量 `this`），可有多个 `sh:prefixes`（IRI 或空白节点，按 SHACL-SPARQL 前缀声明机制展开），至多一个 `sh:ask`（仅用于反向判定，SELECT 本身必须直接返回 `?this` 绑定）；焦点节点集合即查询在 data graph 上返回的 `?this` 绑定。`sh:SPARQLTargetType` 以 `sh:parameter [ sh:path ex:country ]` 声明参数、以 `rdfs:subClassOf sh:TargetType` 或 `rdf:type sh:SPARQLTargetType` 声明可复用目标类型，参数值作为 pre-bound 变量注入 `sh:select`；参数值不得为空白节点、同一目标每个参数至多一值、缺失非可选参数时该目标被忽略（不产生焦点节点）、缺失可选参数则保持未绑定；支持 `sh:labelTemplate`。不支持的 `sh:target` 行为未定义，但规范要求 aware 处理器至少报告 warning。
2. 竞品实现：pySHACL 0.13.0/0.13.1 实现全部 SHACL-AF（`sh:SPARQLTarget`、`sh:SPARQLTargetType`，0.14 另实现 `sh:JSTarget`/`sh:JSTargetType`），其 `SPARQLQueryHelper` 统一参数 pre-binding，与 SHACL-SPARQL 约束组件共用参数解析；TopBraid 为 SHACL-AF 规范主导实现；W3C SHACL 1.0 测试套件（core/sparql）不含自定义目标用例，pySHACL 自行补测试；Jena/RDF4J 无内置 SHACL-AF 自定义目标（依赖外部规则/SPARQL）。
3. Cortex 现状：`cortex-core` 的 `shapes.ts` 已实现四种 Core 目标（`sh:targetNode`、`sh:targetClass`、`sh:targetSubjectsOf`、`sh:targetObjectsOf`）与 SHACL 1.2 `sh:targetWhere`，并已通过 W3C SHACL 1.0 Core 98/98、SPARQL 23/23（partial）、SHACL 1.2 Core 173/173；`UNREAD_FAMILIES` 将 `sh:js` 与 `sh:target` 报告为未读族；`QueryPort` 合约已支持 `bindings` pre-bound 与 SELECT 行，playground 的 `sparqlQueryPort`（Oxigraph）已注入绑定并通过 `/validate` 路由传入，故实现无需新依赖、无需新查询引擎。
4. 设计：`ShapeTarget` 增 `{ kind: 'sparql'; query; bindings?; problem? }`；`readShapesGraph` 解析 `sh:target`（只读 SPARQL 目标与 `SPARQLTargetType` 实例；字面量/未知类型进 `ignored` 具名警告），前置发现 `SPARQLTargetType` 声明（参数 `sh:parameter`/`sh:path`、`sh:select` 唯一字面量、`sh:prefixes` 折叠，畸形存 `problem`），目标类型参数节点不当作形状；实例参数按单个非空白值 pre-bind，缺非可选参数则该目标不产生焦点；`targetNodes` 在 `context.queryPort` 上执行查询，把每行 `?this` 并入焦点集合并按码点排序；无端口、queryPort 拒绝、返回非 SELECT、缺 `?this`、读时畸形均通过 `addFailure` 报 Failure（`conforms: false`），不静默通过。`UNREAD_FAMILIES` 收敛为仅 `sh:js`。
5. 测试与验收：`cortex-core` 的 `shapes` 测试覆盖 SPARQLTarget / SPARQLTargetType（成功选择、前缀展开、预绑定参数、可选/缺失参数、空白/重复参数、select 缺失/重复/非字面量、前缀错误、未知目标类型、字面量 target、无查询端口、拒绝、非 SELECT、行缺 `?this`）与读时 `ignored` 更新；`shapes.ts` 行/分支/函数/语句覆盖保持 100/100/100/100；`cortex-playground` 的 `shacl-sparql.test.ts` 增加真实 Oxigraph 端口 + `/validate` 路由的自定义目标端到端用例；W3C SHACL 五套快照基线（core 98/98、core12 173/173、sparql 23/23、nodeexpr、rules）不回归。本轮不改 `cortex-io`（42/42 输入、21/21 导出不变）、不引入新依赖、不发布 npm 包、读者层 DeepSeek 不变、¥0。

**步骤**：① `cortex-core/src/ontology/shapes.ts`：`ShapeTarget` 扩展、`discoverSparqlTargetTypes`、`sh:target` 读取与 `targetNodes` 查询执行、`UNREAD_FAMILIES` 收敛、根节点过滤；② `cortex-core` 测试（reader + validation）；③ `cortex-playground` 测试（真实 Oxigraph 端口、`/validate`）；④ 覆盖率复查 `shapes.ts` 100×4 与包级 536 门禁；⑤ 文档：`cortex/docs/ONTOLOGY-KERNEL.md`、`DESIGN-INGESTION-AND-PLAYGROUND.md` §57、`cortex-playground/README.md`；⑥ 导出普查基线（若新增导出）、`prettier → pnpm build → release-candidate --emit/--check`；⑦ 全仓 `pnpm check`；⑧ cortex-docs 回填（追踪 §236.452、SOTA §149、竞品附录 MJ）；⑨ Lambertyan 提交推送两仓＋CI/告警复核。

**验收读数与门禁（执行后回填）**：
- **落地**：① `cortex-core/src/ontology/shapes.ts`：`ShapeTarget` 增 `{ kind: 'sparql'; query: string; bindings?: Readonly<Record<string, Term>>; problem?: string }`；`UNREAD_FAMILIES` 由两项（`sh:js`、`sh:target`）收敛为仅 `['sh:js', 'JavaScript-based constraints are not implemented']`；新增模块私有 `TargetParameter`、`SparqlTargetType` 与 `readTargetQuery`（`sh:select` 恰一且为 literal，前缀经 `prefixDeclarations` 折叠为 `PREFIX` 行，`sparqlProblem` 拒绝 `MINUS`/`SERVICE`/`VALUES`/`AS ?this`/`$shapesGraph` 等）、`discoverSparqlTargetTypes`（从 `rdf:type sh:SPARQLTargetType` 发现，参数 `sh:path` 须 IRI 且局部名为合法变量名、重名/缺失/无效具名 problem，`sh:optional true` 读取，沿 `rdfs:subClassOf` 闭包继承声明）、`readCustomTarget`（literal/triple → ignored `value is not a node`；无 `rdf:type` → ignored `custom target has no rdf:type`；类型不支持 → ignored `custom target type … is not SPARQL-based`；多值/空白参数 → target problem；缺必填 → `skipped`；`bindings` 按码点排序，空则无字段）；`fill` 增 `targetTypes` 参数并读 `sh:target`；`readShapesGraph` 把目标节点与参数节点移出 shape roots（避免其 `sh:select`/`sh:path` 被读作属性形状）；`targetNodes` 增 `sparql` 分支：`problem` → failure、无 `context.queryPort` → `no query port is bound`、`port({ query, data, maxRows: SHACL_SPARQL_MAX_ROWS, bindings? })` 拒绝/非 SELECT/缺 `?this` 各自具名 failure，`?this` 绑定去重排序为焦点节点。无新导出名（`TargetParameter`/`SparqlTargetType` 模块私有），无新依赖。② `cortex-memory/src/ontology.ts` 的 `ontologySupport().unreadFamilies` 随 `UNREAD_FAMILIES` 只剩 `sh:js`，门测试断言同步为单一族。
- **测试与覆盖**：`packages/cortex-core/src/ontology/__tests__/ontology-sparql.test.ts` 42→**50**（新增 `describe('custom SPARQL targets (SHACL-AF §3)')` 8 例：前缀折叠 + 数据图焦点选择；子类目标类型参数预绑定 + 可选参数；无参数目标类型去重排序；缺必填参数跳过不报错；畸形/不支持目标声明具名 ignored；九类坏目标类型声明；重复与空白参数值 problem；缺端口/拒绝/非 SELECT/缺 `?this` 四类 failure）；`ontology-shapes-reader.test.ts`：`unimplemented` 表删 `target` 项、逐形状计数期望改 `sh:target (custom target has no rdf:type) on …`、`INTERPRETED` 锁表加 `target` 三条三元组；`cortex-playground/src/__tests__/shacl-sparql.test.ts` 19→**21**（新增 `describe('SHACL-AF custom targets over the playground query port')` 2 例：`sh:SPARQLTarget` 选出 `alice`/`carol`；`ByCountryTarget` 预绑 `ex:Germany` 选出 `alice`/`bob`）；`cortex-memory/src/__tests__/ontology-gate.test.ts` 未读族期望改 `['sh:js']`。`cortex-core` 全量 **124 文件 / 2,970 例**通过，`shapes.ts` 覆盖 **98.88 / 96.51 / 98.57 / 99.83**（语句/分支/函数/行）；`cortex-playground` 全量 **86 文件 / 1,104 例**。
- **门禁**：`prettier --write` 后 `pnpm build` 通过；五套 SHACL 基线 `--check` 全部持有：core **98/98**、core12 **173/173**、sparql **23/23（full 22）**、nodeexpr **284/284**、rules **49/49**，均 blocked 0；导出普查 **3,926 导出 / 2,356 有调用方 / 1,570 孤儿 / 36 组**（仅 `shapes.ts` 两处行号位移 16 行 diff），基线 rationale 追加 round 252 句，`--check` 通过；发布候选重发并 `--check` 一次匹配 `matches (8 package(s), 31 gate(s), publishable)`：`cortex-core` **396 文件 / 5,260,604 B / `947beb97311a500f…`**、`cortex-playground` **240 文件 / 3,318,490 B / `f116b9fc463a63d3…`**、`cortex-io` **360 文件 / 4,076,654 B / `1c4ecc039bdd92f2…`**（io 未改但随构建重发）；便携入口 `cortex-playground/src/index.ts` 仍 **933,480 B ≤ 941,056 B**（919 KiB 预算，未重导），`ontology` 闭包 62 文件 / 1,123,621 B；全仓 `pnpm check` **exit 0（14m10s，首跑即过）**：`coverage:gate` 536 文件 × 4 维、31 exempt、0 ratcheted（core 121 文件 99.60/98.52/99.77/99.87；playground 77 文件 99.82/99.52/99.61/99.87）；tools pytest 4,948 passed / 54 skipped / 331 subtests（533.15s）；`guard:entry` 全部持有；`guard:bundle` core `./ontology` 102,375→103,220 B gzip（+845，基线 `--write` 更新）、其余 +0；`guard:install` 8 包 / 1,725 文件 / 6,967 KiB；`guard:assemble` 46 字段 / 40 转发 / 6 说明 / 0 开放；`guard:browser` 24 检查一致；`manual:check` 12 页 / 114 例 / 97/97 选项 / 24 限定符；`corpus:census` 366.6 / 2275.21 / 2449.49 ms / 0.16x；`docs:crosscheck` 84/85（1 跳过、416 文档）；`format` 通过。。
- **风险与决策**：① 缺必填参数按 SHACL-AF 读作「目标被忽略」（无焦点、无 failure），可选参数缺省保持未绑定且不写入 `bindings`；② 非 SPARQL 目标（`sh:JSTarget`/`sh:JSTargetType`/未知类型）落 `ignored` 并具名类型，`sh:js` 仍是唯一未读族；③ 查询执行全部走既有 `QueryPort`（playground 为 Oxigraph `sparqlQueryPort` 预绑定标记三元组），不引入引擎依赖；④ 目标类型参数节点与目标值节点移出 roots，避免误读 `sh:path`；⑤ 本轮不改 `cortex-io`（42/42 输入、21/21 导出）、读者层 DeepSeek 不变、不发布 npm 包、成本 ¥0。

## 108. 第 253 轮：SHACL-AF 注解属性（`sh:resultAnnotation`：`sh:annotationProperty` / `sh:annotationVarName` / `sh:annotationValue`），结果节点、报告图与门户三层直通

**研究结论（先于执行写入的计划）**：
1. 规范原文（W3C《SHACL Advanced Features》2017-06-08 WG Note §4 Annotation Properties，检索日 2027-01-01）："This section extends the general mechanism from SHACL-SPARQL to produce validation reports as a result of the validation. Implementations that support this feature make it possible to inject so-called annotation properties into the validation result nodes created for each solution produced by the SELECT queries of a SPARQL-based constraint or constraint component. Any such annotation property needs to be declared via a value of `sh:resultAnnotation` at the subject of the `sh:select` or `sh:ask` triple." 语法规则：`sh:resultAnnotation` 的值是 IRI 或空白节点；每条注解 **恰一** `sh:annotationProperty`（IRI）；**至多一** `sh:annotationVarName`（`xsd:string` 字面量）；`sh:annotationValue` 是「Constant RDF terms that shall be used as default values」。映射规则：① 取 `sh:annotationVarName`；② 无值则取 `sh:annotationProperty` 值的 **local name**。取值规则："copies the binding for the given variable as a value for the property ... into the validation result that is being produced for the current solution. If the variable has no binding in the result set solution, then the values of `sh:annotationValue` is used, if present."（即 `sh:annotationValue` 是**默认值**而非 varName 的替代）。
2. SHACL 1.2 现状（W3C《SHACL 1.2 SPARQL-Related Features》`w3c.github.io/data-shapes/shacl12-sparql/`「Annotation Properties」节）：该特性对 SHACL-SPARQL 验证器是 **OPTIONAL**，支持者必须遵守本节规则；适用面明确写为「SPARQL-based constraint **or constraint component**」的 SELECT 结果；工作组词表里 `sh:ResultAnnotation` 是 `sh:resultAnnotation` 的值域与三个注解属性的定义域，且 `sh:resultAnnotation` 的定义域是 `sh:SPARQLSelectValidator`。第三方实现审查（starlayer issue #195，2026-11-02）列出三处常见偏差：把 `sh:annotationValue` 当替代而非默认、要求必须有 `sh:annotationVarName`（不取 local name）、只支持 `sh:sparql` 不支持约束组件——本轮设计逐条避开。
3. 竞品实现：pySHACL《FEATURES.md》把 Annotation Properties 三属性列为已实现（勾选），其 SHACL-AF 其余面（SPARQLTarget/TargetType、Functions、Node Expressions、Rules、`sh:entailment`）齐备；Jena/RDF4J 无内建 SHACL 注解属性；W3C SHACL 1.0 套件（core/sparql）无注解用例，因此这一步的验收只能靠自建用例 + 逐条规范核对，不冒充套件分数。
4. Cortex 现状（第 252 轮后）：`shapes.ts` 已实现 `sh:sparql` 约束的 `?this`/`?path`/`?value`/`?message` 映射、自定义组件 ASK/SELECT 校验器、SHACL-AF 自定义目标；`ValidationResult` 无注解字段，`reportQuads` 不写注解三元组，门户结果行只列七字段。
5. 设计取舍：① 注解随 `sh:sparql` 约束与自定义组件校验器（`sh:validator`/`sh:nodeValidator`/`sh:propertyValidator`）一起读，违反语法规则一律成为约束/校验器的具名 `problem`（`failures` 具名、`conforms false`），不静默丢弃；② 变量名解析按规范两步，允许保留名（`this`/`value`/`path` 等，注解读变量不受参数保留表约束）；③ ASK 校验器只有一次判定而无结果集，注解按该次查询预绑定的绑定表取值（规范把声明位置写为 `sh:select` **或** `sh:ask` 三元组主语，实现把唯一可用绑定当作 solution 读取并在文档写明）；④ `ValidationResult.annotations` 按属性名再按词项键排序去重，空则省略字段；⑤ `reportQuads` 把每条注写成结果空白节点上的三元组并把它折进空白节点内容寻址标签（两项只差注解的结果必须是两个节点），且无注解时不改标签派生（既有报告字节不变）；⑥ 套件比较投影（`compareReports`/`normalizeReportForFullCompliance`）不含注解——W3C 套件无此用例，保持既有 5 套分数不变；⑦ 门户 `ValidationResultView.annotations` 用 `termText` 文本化、摘要新增 `result annotations` 计数（>0 才出现）；⑧ `sh:sparql <this shape>` 自指形状要 `consumed.add('resultAnnotation')`，否则未读谓词普查会把它报成 `sh:resultAnnotation (...)` 阻塞。
6. 测试计划：`cortex-core` 新增（绑定变量 + 排序默认值；`#`/`/` 两种 local name；缺省与重复声明；八类畸形声明逐条具名 failure；自定义 SELECT 校验器读预绑参数；自定义 ASK 校验器；自指约束不落未读）；`ontology-report-rdf.test.ts` 三例（结果节点注解三元组、仅注解不同的两个结果节点不同、无注解不写）；`cortex-playground` 端到端两例（Oxigraph 端口上注解进 reading、导出报告图含注三元组）+ 视图两例（摘要计数、转义行）；门户 `termText` 文本化与 `result annotations` 指标。

**步骤**：① `cortex-core/src/ontology/shapes.ts`：`ResultAnnotation`/`ResultAnnotationValue`（模块私有）、`readResultAnnotations`、`SparqlConstraint`/`CustomValidator`/`ValidationResult` 增 `annotations?`、`annotationsOf` 与三处结果生成、自指约束 `consumed`；② `cortex-core/src/ontology/report-rdf.ts`：注解三元组与空白节点标签派生；③ `cortex-playground`：`validation.ts` 视图字段、`validation-view.ts` 摘要指标、`portal.ts` 结果行；④ 测试（core 3 文件 + playground 3 文件）；⑤ 英文文档（`SHACL-CONFORMANCE.md` §3/§18、`ONTOLOGY-KERNEL.md`、`DESIGN-INGESTION-AND-PLAYGROUND.md` §58、playground README）；⑥ 格式/构建/导出普查/发布候选/五套 SHACL 基线/全仓 `pnpm check`；⑦ cortex-docs 回填（本节、追踪 §236.453、SOTA §150、竞品附录 MK）；⑧ Lambertyan 提交推送两仓并监控 CI 与告警。

**验收读数与门禁（执行后回填）**：
- **落地**：① `cortex-core/src/ontology/shapes.ts`：模块私有 `ResultAnnotation`（`property`/`variable`/`values`）与 `ResultAnnotationValue`（`property`/`value`）、`ANNOTATION_VARIABLE`、`readResultAnnotations(index, node, label)`（逐条校验「恰一 IRI `sh:annotationProperty`、至多一 `sh:annotationVarName` 且为 `xsd:string` 字面量、变量名可解时先 `annotationVarName` 再取 `annotationProperty` local name（最后一个 `#` 或 `/` 之后）、`sh:annotationValue` 全部值按词项键排序存为默认值」；字面量/三元组值、缺/重复/非 IRI 属性、第二个 varName、非字符串或非法变量名、无可用 local name 各自具名 `problem`）、`annotationsOf(annotations, row)`（绑定优先、未绑定用全部 `sh:annotationValue`、按 `property\0termKey` 去重排序、空则 `undefined`）；`SparqlConstraint` 与 `CustomValidator` 增 `annotations?`、`ValidationResult` 增 `annotations?`；`readSparqlConstraint` 与 `readCustomValidator` 接入（`sparqlProblem(query) ?? read.problem`，其余早退分支仍以 select/prefix 问题优先）；`evaluateSparql` 与 `evaluateCustom` 的 SELECT 行、ASK 单一判定（绑定表 `{...shared, value}`）三处写入注解；自指 `sh:sparql <this shape>` 增 `consumed.add('resultAnnotation')`。② `cortex-core/src/ontology/report-rdf.ts`：注解折进结果空白节点标签派生（无注时不改既有标签），每条注解写成结果节点上的三元组。③ `cortex-playground/src/validation.ts`：`ValidationResultView.annotations?: readonly { property: string; value: string }[]`、`resultViewOf` 用 `termText` 文本化；`validation-view.ts` 摘要增 `result annotations` 指标（>0 才出现）；`portal.ts` 结果行增 `pg-result-annotation`。无新导出符号、无新依赖。
- **测试与覆盖**：`packages/cortex-core/src/ontology/__tests__/ontology-sparql.test.ts` 50→**57**（绑定变量 + 排序默认值；`#`/`/` 两种 local name；缺省与重复声明去重；八类畸形声明逐条具名 failure；自定义 SELECT 校验器读预绑参数与 local name 默认变量；自定义 ASK 校验器读预绑绑定与默认值；自指约束不落未读）；`ontology-report-rdf.test.ts` 7→**10**（结果节点注解三元组、仅注解不同的两个结果节点分属两节点、无注不写）；`cortex-playground/src/__tests__/shacl-sparql.test.ts` 21→**23**（Oxigraph 端口注解进 reading、导出报告图含注三元组）；`validation-view.test.ts` 17→**19**（摘要计数、转义结果行）。`cortex-core` 全量 **124 文件 / 2,980 例**通过（`shapes.ts` 覆盖 **98.86 / 96.61 / 98.61 / 99.83**，`report-rdf.ts` **100×4**，core 聚合 99.59/98.52/99.77/99.87）；`cortex-playground` 全量 **86 文件 / 1,108 例**；全仓 **13,215 → 13,229 例 / 720 文件**。
- **门禁**：`prettier --write` 后 `pnpm build` 通过；五套 SHACL 基线 `--check` 全部持有（core **98/98**、core12 **173/173**、sparql **23/23（full 22）**、nodeexpr **284/284**、rules **49/49**，全 blocked 0）；导出普查 **3,926 导出 / 2,356 有调用方 / 1,570 孤儿** 不变（无新导出符号、无新孤儿，基线 JSON 无需重建）；发布候选重发并 `--check` 一次匹配 `matches (8 package(s), 31 gate(s), publishable)`：`cortex-core` **396 文件 / 5,279,287 B / `b88cf7440c2f2590842d…`**、`cortex-playground` **240 文件 / 3,321,546 B / `4d874a373bb33e7f83b0…`**、`cortex-io` **360 文件 / 4,076,654 B / `1c4ecc039bdd92f2…`**（未改）；便携根入口 `cortex-playground/src/index.ts` **933,480 → 934,469 B ≤ 941,056 B**（919 KiB 预算不变）；core `./ontology` 浏览器包 **103,220 → 103,869 B gzip（+649）**，基线 `--write` 更新；全仓 `pnpm check` **exit 0（17m58s）**：`coverage:gate` 536 文件 × 4 维、31 exempt、0 ratcheted（core 121 文件 99.59/98.53/99.77/99.87；playground 77 文件 99.82/99.52/99.61/99.87）；tools pytest 4,948 passed / 54 skipped / 331 subtests（658.61s）；`guard:entry` 全部持有；`guard:bundle` 全 `+0`；`guard:install` 8 包 / 1,725 文件 / 6,971 KiB；`guard:assemble` 46 字段 / 40 转发 / 6 说明 / 0 开放；`guard:browser` 24 检查一致；`manual:check` 12 页 / 114 例 / 97/97 选项 / 24 限定符；`corpus:census` 474.99 / 2776.88 / 3087.57 ms / 0.17x；`docs:crosscheck` 84/85（1 跳过、416 文档）；`format` 通过；全仓 13,229 例 / 720 文件。。
- **风险与决策**：① 注解语法违规按「ill-formed」读作具名 `problem` → `failures` 且 `conforms false`，不静默丢弃；② `sh:annotationValue` 按规范是默认值而非 varName 替代，未绑定变量时全部值都写入；③ ASK 校验器只有一次判定，按其预绑定绑定表取值（规范把声明位置写为 `sh:select` 或 `sh:ask` 主语），文档写明；④ 套件比较投影不含注解（W3C 套件无此用例），五套分数不变；⑤ 无注结果不改空白节点标签派生，既有报告字节不变；⑥ 本轮不改 `cortex-io`（42/42 输入、21/21 导出）、不引入新依赖、不发布 npm 包、读者层 DeepSeek 不变、成本 ¥0。

## 109. 第 254 轮：SHACL-JS JavaScript 约束（`sh:js` / `sh:JSConstraintComponent`）经宿主注入的 `JsPort`，未读族表收敛为空

**研究结论（先于执行写入的计划，检索日 2027-01-01）**：
1. 规范原文（W3C《SHACL JavaScript Extensions》2017-06-08 Working Group Note，§5–§6，全文联网抓取核对）：命名空间仍是 `sh:`（`http://www.w3.org/ns/shacl#`），SHACL-JS 不另设命名空间。`sh:JSConstraintComponent` 的参数是 `sh:js`；「`sh:js` 在 shape 处的值称为 JavaScript-based constraints。每个 JavaScript 约束同时也是一个 JavaScript executable」，其 RDF 节点可选标 `a sh:JSConstraint`（示例注明该三元组 optional），必须满足 `sh:JSExecutable` 语法规则：**恰一** `sh:jsFunctionName`（`xsd:string` 字面量，规则 `jsFunctionName-count` / `jsFunctionName-datatype`）、**至少一** `sh:jsLibrary`（IRI 或空白节点，规则 `jsLibrary-minCount` / `jsLibrary-nodeKind` / `jsLibrary-class`）；`sh:JSLibrary` 的 `sh:jsLibraryURL` 为 `xsd:anyURI` 字面量（规则 `jsLibraryURL-datatype`，0 或多个），库可再经 `sh:jsLibrary` 依赖其它库。约束节点上可写 `sh:message`（示例写作 `sh:message "…"`）与 `sh:deactivated true`（为 true 时「不产生任何验证结果」）。
2. 验证过程（§6.2）：对每个焦点节点 `F` 与 `F` 的每个值节点 `V`，以参数映射 `{ "this": F, "value": V }` 执行 `sh:jsFunctionName` 指定的函数（JS 形参名为 `$` + 变量名，未匹配形参为 `undefined`）；函数执行抛异常时「报告 failure」。返回值映射（§6.3）：`String` → 结果带 `sh:resultMessage`（该字符串为 `xsd:string` 字面量）与 `sh:value`（值节点）；`Array` → 对每个成员套用 Object 规则；Object（非 String）→ `R.value` 为 RDF 项时写 `sh:value`、`R.message` 为 String 时写 `sh:resultMessage`（否则按核心规则取 shape 的 `sh:message`）、当 shape 是 **node shape** 且 `R.path` 为命名节点时写 `sh:resultPath`；`false` → 写 `sh:value`（值节点）并按核心规则取 message；其它（含 `true`）不产生结果。生成结果的 `sh:resultSeverity` 取自 shape 的 `sh:severity`（默认 `sh:Violation`），`sh:sourceConstraintComponent` 为 `sh:JSConstraintComponent`。
3. 执行环境（§5）：同一 JS 引擎内同一库不得执行多于一次，库之间存在**循环依赖必须报告 failure**，库 URL 默认经 HTTP GET 解析且实现可将 URL 重定向到本地文件或缓存副本。`$this`/`$value`/`$data`/`$shapes` 由引擎绑定；`TermFactory` 等运行时对象由实现提供。
4. 竞品实现：pySHACL 以嵌入式 JS 引擎（dukpy / pythonmonkey）执行 SHACL-JS，其测试套件带 JS 约束用例；TopBraid 为规范主导实现；Jena/RDF4J 无内建 SHACL-JS。W3C SHACL 1.0 套件（core/sparql）不含 `sh:js` 用例，因此本族验收只能靠自建用例 + 逐条规范核对，不冒充套件分数。
5. Cortex 现状（第 253 轮后）：`shapes.ts` 已实现全部 Core 组件、SHACL-SPARQL、自定义 SPARQL 校验器、SHACL-AF 自定义目标（`sh:target`）与注解属性（`sh:resultAnnotation`）；`UNREAD_FAMILIES` 仅剩 `['js', 'JavaScript-based constraints are not implemented']`；架构上 `cortex-core` 是纯值层（浏览器/Node 同构），不内嵌 SPARQL 引擎而是由宿主经 `QueryPort` 注入。
6. 设计取舍：① **沿用 `QueryPort` 模式**——`cortex-core` 不内嵌任何 JavaScript 运行时（浏览器 CSP 禁止凭空编译脚本、Node 上 `new Function` 亦非零依赖可接受面），新增 `js-port.ts` 定义宿主注入的 `JsPort` 契约（请求 `{ functionName, libraries, bindings }` → `JsOutcome`）；浏览器/Node 宿主各自绑定自己的求值器（含库缓存、HTTP GET 或本地重定向），core 只做 SHACL 层语义：读声明、按 focus × value 调用、把返回值映射成 `ValidationResult`、把拒绝与异常写进 `failures`。② **库闭包与循环由 core 解析**——`sh:jsLibrary` 值按依赖优先（post-order）展开，URL 逐库收集并按首次出现去重；同一库节点自指/环依赖 → 具名 `problem`（「循环依赖必须报告 failure」是规范硬要求，且这是纯图结构，属于 core 的职责）。③ **`jsLibraryURL` 同时接受 `xsd:anyURI` 与 `xsd:string`**——规范语法规则写 `xsd:anyURI`，但其 §6.1 自己的示例写作普通字面量 `"http://example.org/js/germanLabel.js"`；只收 anyURI 会把规范示例判成 ill-formed。其余数据类型的字面量是具名 `problem`。④ **畸形声明具名 `problem` → 验证时 `failures` + `conforms false`**（与 `sh:sparql` 同路径），`sh:js` 的字面量值进 `ignored`（`sh:js (value is not a node)`）；`sh:JSConstraint` 节点不要求 `rdf:type`（示例明注 optional）。⑤ **返回值模型是闭集**：`boolean | string | object{message?, value?, path?} | array | other`——端口负责把 JS 对象里的 RDF 项转成 core `Term`（宿主侧的 SHACL-JS `TermFactory` 适配），core 只按 §6.3 四类规则落结果；`other` 一律不产生结果。⑥ **异常/拒绝分类**：端口拒绝码 `library | function | exception | unsupported`，任一拒绝都是具名 failure 并继续下一个值节点；无端口绑定 → `no JavaScript port is bound` failure（与 `sh:sparql` 对称）。⑦ **`UNREAD_FAMILIES` 收敛为空表**：`sh:js` 是最后一个未读族；任何其它未解释的 `sh:` 谓词仍按形状逐条报 `sh:<p> (not interpreted) on <shape>`，`cortex-memory` 的 `ontologySupport().unreadFamilies` 变空数组，`createShapesGate` 的 `ignored` 行为不变。⑧ `sh:JSRule` / `sh:JSTarget` / `sh:JSFunction` / `sh:JSValidator` 本轮不实现并在文档写明：`sh:JSTarget` 仍走既有 `sh:target` 非 SPARQL 目标路径具名忽略，`sh:JSRule` 仍走既有无支持规则类型 problem；`sh:js` 形状不再阻塞套件比较（五套基线读数不变）。
7. 测试计划：新增 `ontology-js.test.ts`（真实 JS 求值端口——测试内以 `new Function` 执行库源码，非 mock）：`false`/`true` 映射、字符串消息、Object（message/value/path，node shape 路径覆盖）、数组、属性形状逐值调用、无端口/拒绝/异常三类 failure、畸形声明逐条 problem（缺/多/非字符串 functionName、空 functionName、缺 library、library 字面量、URL 非字面量/错误 datatype、库循环、库嵌套顺序与去重）、`sh:deactivated`、`sh:js` 字面量进 `ignored`、构造带 `sh:JSConstraintComponent` 的结果组件名；更新 `ontology-shapes-reader.test.ts`（`unimplemented` 表移除 `js`、per-shape census 用例、`INTERPRETED` 锁表加 `js`）、`ontology-conformance.test.ts`（blocked 计数用例改用两个真正未读谓词）、`cortex-memory` `ontology-gate.test.ts`（families 为空 + fallback 行格式）；`cortex-playground` 的 `validation.test.ts` 更新 `sh:js [ a sh:JSConstraint ] .` 用例（现在是具名 problem/failure 而非 ignored）；`shacl-sparql.test.ts` 可加一例 `/validate` 无端口 → named failure。

**步骤**：① `cortex-core/src/ontology/js-port.ts`：`JsRequest` / `JsResult` / `JsOutcome` / `JsRefusalCode` / `JsPort` 契约与英文文档头；② `shapes.ts`：`IMPLEMENTED_COMPONENTS` 加 `sh:JSConstraintComponent`、`ConstraintCore` 加 `js` 支、模块私有 `JsConstraint`、`readJsConstraint`（含库闭包/环检测）、`COMPONENT_PARAMETER` 加 `js`、`fill` 读 `sh:js`、`evaluateJs` 与分派、`Context`/`ValidationOptions`/`buildContext` 增 `jsPort`、`UNREAD_FAMILIES` 置空；③ `index.ts` 导出 `JsPort` 系列类型（`js-port.js`）；④ 测试（core 3 文件改 + 新 1 文件、memory 1 文件、playground 2 文件）；⑤ 英文文档（`SHACL-CONFORMANCE.md` §3/§19、`ONTOLOGY-KERNEL.md`、`DESIGN-INGESTION-AND-PLAYGROUND.md` §59、playground README）；⑥ `prettier → pnpm build → 导出普查 → 发布候选 → 五套 SHACL 基线 → 全仓 pnpm check`；⑦ cortex-docs 回填（本节、追踪 §236.454、SOTA §151、竞品附录 ML）与提交推送 + CI/告警。

**验收读数与门禁（执行后回填）**：
- **落地**：① `cortex-core/src/ontology/js-port.ts`（新建，纯类型声明）：导出 `JsRequest`（`functionName`、`libraries` 按执行顺序、`bindings` 无 `$` 前缀）、闭集 `JsResult`（`boolean`/`string`/`object{message?,value?,path?}`/`array`/`other`）、`JsOutcome`（成功值或拒绝 `library|function|exception|unsupported`）与 `JsPort` 契约；模块私有 `JsRefusalCode`。② `cortex-core/src/ontology/shapes.ts`：`IMPLEMENTED_COMPONENTS` 41→42 加 `sh:JSConstraintComponent`；`ConstraintCore` 加 `js` 支；模块私有 `JsConstraint`；`readJsConstraint`（`sh:deactivated` → 跳过、`sh:message`、恰一非空 `xsd:string` `sh:jsFunctionName`、至少一 `sh:jsLibrary`、深度优先展平库闭包并去重、`visiting` 环检测、`sh:jsLibraryURL` 接受 `xsd:anyURI`/`xsd:string`、缺/多/非字符串/空白函数名与无库/库字面量/URL 非字面量/错误 datatype/环各具名 `problem`）；`COMPONENT_PARAMETER` 加 `'js'`；`fill` 读 `sh:js`（字面量/三元组值 → `ignored` 行 `sh:js (value is not a node)`）；`evaluateJs` 对每个 focus × value 调 `port({ functionName, libraries, bindings: { this, value } })`，按 §6.3 映射（`false` → value + default message；字符串 → 消息；对象 → message/value/path 且 path 仅 node shape 且为命名节点；数组递归展平；其它含 `true` 不产生结果），缺端口/拒绝/畸形声明为具名 `failures`；`Context`/`ValidationOptions`/`buildContext` 增 `jsPort`（`executeRules` 两处与 `evaluateStandaloneNodeExpression` 传 `undefined`）；`UNREAD_FAMILIES` 置空 `new Map()`。③ `cortex-core/src/ontology/index.ts` 导出 `JsOutcome`/`JsPort`/`JsRequest`/`JsResult`。④ 测试更新：`ontology-js.test.ts`（新，12 例，真实 `new Function` 求值端口）、`ontology-shapes-reader.test.ts`（删除 `unimplemented` 表与循环，改为两条新用例 + `INTERPRETED` 锁表加 `js`）、`ontology-conformance.test.ts`（blocked 用例改用 `sh:js "not a node"` + `sh:target`，未实现组件 fixture 改 `sh:FutureConstraintComponent`）、`cortex-memory/src/__tests__/ontology-gate.test.ts`（未读族 `[]`、组件数 42、fallback 行格式用例改用 `sh:futureComponent`）、`cortex-playground/src/__tests__/validation.test.ts`（`SHAPES_TTL` 附加谓词改 `sh:futureComponent`，新增两例：畸形 `sh:js` 具名 failure、无端口 failure）。⑤ 文档/基线：`SHACL-CONFORMANCE.md` §3 表与 §19、`ONTOLOGY-KERNEL.md` 能力表与组件句、`DESIGN-INGESTION-AND-PLAYGROUND.md` §59、`cortex-playground/README.md`；`tools/export-census-baseline.json` 重建（+`JsRequest`/`JsOutcome` 两个孤儿类型，rationale 追加 round 254）；`tools/coverage-per-file-baseline.json` 增 `js-port.ts` `nothing-to-execute` 豁免（31→32）；`tools/bundle-guard-core-baseline.json` 与 `tools/bundle-guard.mjs` 注释更新（`./ontology` 103,869→104,507 B，+638）；`docs/PRODUCT-CAPABILITY-LEDGER.md` 由 `pnpm ledger:write` 重新渲染（模块普查 183→184 reached、149→150 named by none）。
- **测试与覆盖**：`cortex-core` 全量 **125 文件 / 2,994 例**通过（2,980→+14：`ontology-js.test.ts` 12 例 + reader 新增 2 例；`shapes.ts` 覆盖 **98.91 / 96.55 / 98.65 / 99.84**，未覆盖行 1145、1268、2683；core 聚合 121 文件 99.59 / 98.50 / 99.77 / 99.87）；`cortex-playground` 全量 **86 文件 / 1,110 例**（`validation.test.ts` 25→27）；全仓 **13,229 → 13,245 例 / 720 → 721 文件**（otel 13/1、storage 195/15、ai 529/30、io 1,123/77、eval 4,652/198、memory 2,629/189）。`coverage:gate` **536 文件 × 4 维 / 32 exempt / 0 ratcheted**。
- **门禁**：`pnpm build` 通过；五套 SHACL 基线 `--check` 全部持有（core **98/98**、core12 **173/173**、sparql **23/23 full 22**、nodeexpr **284/284**、rules **49/49**，全 blocked 0）；导出普查 **3,930 导出 / 2,358 有调用方 / 1,570 孤儿 / 36 组**（`ontology-public-surface` 组 rationale 加 round 254 句）；发布候选重发并 `--check` 一次匹配 `matches (8 package(s), 31 gate(s), publishable)`：`cortex-core` **399 文件 / 5,314,400 B / `1f2991cb…`**（上轮 396 / 5,279,287 B）、`cortex-playground` **240 文件 / 3,321,769 B / `eb82ee8a…`**（上轮 3,321,546 B）、`cortex-io` **360 文件 / 4,076,654 B / `1c4ecc03…`** 未变；`guard:entry` 全部持有（core `./ontology` 闭包 62→63 文件 / 1,123,621→1,143,569 B；playground 便携根入口 67 文件 / **934,469 B ≤ 941,056 B**，未重导）；`guard:bundle` 每包 **+0**（core `./ontology` 104,507 B 基线已 `--write`）；`guard:install` 8 包 / **1,728 文件 / 6,980 KiB**；`guard:assemble` 46 字段 / 40 转发 / 6 说明 / 0 开放；`guard:browser` 24 检查一致；`manual:check` 12 页 / 114 例 / 97/97 选项 / 24 限定符；`corpus:census` 402.14 / 2720.96 / 3039.43 ms / **0.15x**；`docs:crosscheck` 84/85（1 跳过、416 文档）；`format` 通过；tools pytest **4,948 passed / 54 skipped / 331 subtests**（646.06s）。全仓 `pnpm check` **exit 0**（首跑 13m17s 在 `ledger:check` 因新可达模块 `js-port.ts` 使能力账本文档过期而停 → `pnpm ledger:write` 重渲染后为「the record and the code agree」→ 续跑剩余门禁 4m33s 全部通过）。
- **风险与决策**：① 沿用 `QueryPort` 的宿主注入模式，`cortex-core` 不含 JS 运行时，浏览器 CSP 与 Node 零依赖两处同时成立；② `sh:jsLibraryURL` 同时接受 `xsd:anyURI` 与 `xsd:string`（规范语法规则 vs §6.1 示例冲突取后者兼容）；③ 库闭包依赖优先 + 首次出现去重 + 环为具名 `problem`（规范硬要求「循环依赖必须报告 failure」）；④ 异常/拒绝逐值继续（一个值节点失败不吞掉同形状其它值）；⑤ `path` 字段只在 node shape 且为命名节点时覆盖，property shape 保留自身 `path`；⑥ `sh:JSTarget`/`sh:JSTargetType`/`sh:JSRule`/`sh:JSFunction`/`sh:JSValidator` 本轮不实现，保持既有具名忽略/无支持规则路径；⑦ 本轮不改 `cortex-io`（42/42 输入、21/21 导出）、不引入新依赖、不发布 npm 包、读者层 DeepSeek 不变、¥0。

## 110. 第 255 轮：SHACL-JS 自定义目标（`sh:JSTarget` / `sh:JSTargetType`）经 `JsPort` 的 `target` 用途执行，`JsRequest` 增 `$data` 上下文与 `nodes` 结果

**研究结论（先于执行写入的计划，检索日 2027-01-01）**：
1. 规范原文（W3C《SHACL JavaScript Extensions》2017-06-08 Working Group Note §10，联网逐字抓取核对）：§10.1「Custom targets that are SHACL instances of `sh:JSTarget` are called JavaScript-based targets. JavaScript-based targets have the same syntax rules as JavaScript executables (e.g., requires a `sh:jsFunctionName`). The function must return a JavaScript Array where each member is an RDF term Object.」TEXTUAL DEFINITION：「Let `T` be a JavaScript-based target. The target nodes of `T` are the nodes in the Array returned by its execution against the data graph.」§10.2：「Very similar to SPARQL-based target types, there is a class `sh:JSTargetType` declared as `rdfs:subClassOf sh:TargetType` for JavaScript-based target types. ... The function must return a JavaScript Array where each member is an RDF term Object.」TEXTUAL DEFINITION：「Let `T` be a JavaScript-based target of target type `Y`. The target nodes of `T` are the nodes in the Array returned by the execution of `Y` against the data graph. Similar to JavaScript-based constraint components, for the execution of the JavaScript function, all parameter values of `T` are mapped to the JavaScript arguments by the local name of the parameter property (for example, `ex:country` is passed into the function as values of `$country`).」附录 A 语法规则 `JSTarget` / `JSTargetType` 与 `jsFunctionName-count`/`-datatype`、`jsLibrary-minCount`/`-nodeKind`/`-class`、`jsLibraryURL-datatype` 对可执行体继续适用；§10 未规定参数缺失时的行为。
2. 竞品源码核对（本机 `pyshacl 0.40.2` 的 `pyshacl/extras/js/target.py` / `js_executable.py` / `shape.py` / `target.py`）：pySHACL 的 `JSTarget` 以 `JSExecutable` 读 `sh:jsFunctionName`/`sh:jsLibrary`，`find_targets` 以空参数映射 `execute(data_graph, {}, mode='target')` 并把结果过滤为 `URIRef`；`JSTargetType` 自身即 `JSExecutable`（`js_exe = JSExecutable(sg, tt_node)`），参数声明沿用 target type 的参数节点（`sh:parameter`/`sh:path`/`sh:optional`），实例参数按 `p.localname` 组成 `param_kv` 传入 `execute(data_graph, params_kv, mode='target')`；缺必填参数抛 `ShapeLoadError`、多值取首个并告警；目标识别为 `rdf:type sh:JSTarget` **或** 存在 `sh:jsFunctionName`；`JSTargetType` 声明需在 `rdfs:subClassOf sh:TargetType` 集合内且 `rdf:type sh:JSTargetType`。Cortex 的差异取舍：保持与既有 `sh:SPARQLTarget`/`sh:SPARQLTargetType` 读取对称（`rdf:type` 识别、子类经 `rdfs:subClassOf` 继承、多值参数与空白参数按问题处理、缺必填参数按 SHACL-AF §3.2「目标被忽略」处理为 `skipped`），不按「有函数名即目标」的宽松规则判断（那会把 malformed 目标静默当成有效目标），目标节点不静默过滤类型（`nodes` 结果一律进焦点集合，由 SHACL 校验语义决定）。
3. Cortex 现状（第 254 轮后）：`shapes.ts` 的 `readCustomTarget` 只识别 `sh:SPARQLTarget` 与 `sh:SPARQLTargetType` 声明，`sh:JSTarget` 走 `ignored`（`custom target type ... is not SPARQL-based`）；`JsRequest` 只有 `{ functionName, libraries, bindings }`，无 `$data` 图上下文，结果闭集无节点数组变体，因此 JSTarget 函数无法按规范「对数据图执行」并返回节点数组。
4. 设计取舍：① **`JsRequest` 增 `purpose` 与 `data`**：`purpose: 'constraint' | 'target'` 区分 §6 约束结果树与 §10 节点数组两种调用；`data: readonly Quad[]` 即规范 §6.1/§10 的 `$data` 数据图（目标函数必须能遍历数据图才能计算节点），约束调用同样携带，使 `sh:js` 的 `$data.find(...)` 示例可运行；② **`JsResult` 增 `{ kind: 'nodes'; nodes: readonly Term[] }`**：只对 `target` 用途有意义；约束调用收到 `nodes` 时按具名 failure `sh:js on <shape> returned a node list for a constraint call` 拒绝，不静默当作 `other`；目标调用收到非 `nodes` 结果时按 `sh:target on <shape> returned a <kind> JavaScript result rather than a node list` 报 failure；③ **可执行体读取复用**：把 `readJsConstraint` 的函数名/库闭包/环检测抽成模块私有 `readJsExecutable(index, node, subject, label)`，约束消息逐字不变（subject `sh:js`、label `the JavaScript constraint`），目标节点 label `the JavaScript target`/subject `sh:JSTarget`，目标类型 label `the JavaScript target type <iri>`/subject `sh:JSTargetType`；④ **目标类型发现复用参数读取**：抽 `readTargetParameters` 供 `sh:SPARQLTargetType` 与 `sh:JSTargetType` 共用，声明节点 `rdf:type sh:JSTargetType`（IRI 主体）、参数 `sh:parameter`/`sh:path`/`sh:optional`，子类经 `rdfs:subClassOf` 继承，参数节点进 `parameterNodes` 不出现在形状列表；⑤ **目标实例绑定**：与 SPARQL 目标类型共用「按参数收集值 → `bindings` 按码点排序 → 缺必填 `skipped`」路径；JS 目标类型允许参数值为空白节点（JS RDF 项可承载），SPARQL 目标维持既有拒绝；多值参数为具名 problem；⑥ **失败路径全部具名**：无 `jsPort` → `sh:target on <shape> was not evaluated: no JavaScript port is bound`；端口拒绝 → `sh:target on <shape> was refused (<code>): <detail>`；读时畸形 → `sh:target on <shape>: <problem>`；⑦ `UNREAD_FAMILIES` 仍为空表、`IMPLEMENTED_COMPONENTS` 仍 42（自定义目标不是组件）；`sh:JSTarget`/`sh:JSTargetType` 不再是 `ignored` 行，未支持目标类型消息改为 `is not SPARQL-based or JavaScript-based`；⑧ 本轮不实现 `sh:JSRule`/`sh:JSFunction`/`sh:JSValidator`，文档写明；不引入新依赖、`cortex-io` 未改、不发布 npm 包、读者层 DeepSeek 不变、¥0。
5. 测试计划：`ontology-js.test.ts` 扩展真实 `new Function` 端口以支持 `purpose`/`data`：`sh:JSTarget` 返回节点数组成为焦点（含断言 `purpose:'target'`、`bindings:{}`、`data` 长度）；`sh:JSTargetType` 参数按局部名绑定（断言 `bindings.country`）与多参数排序；`rdfs:subClassOf` 继承目标类型；缺必填参数 `skipped`（无焦点无 failure）；可选参数缺省不写入 bindings；空白参数值对 JS 合法；多值参数 problem；畸形目标/目标类型声明（无 `jsFunctionName`、重复、非字符串、无库、库环）逐条 failure；无端口 failure；端口拒绝（缺库源）failure；端口返回非 nodes（布尔/other）failure；`sh:JSConstraint` 调用收到 `nodes` failure；`sh:js` 正常请求携带 `purpose:'constraint'` 与 `data`。更新 `ontology-shapes-reader.test.ts` 的 `not SPARQL-based` 期望与 `INTERPRETED` 锁表；`cortex-playground/src/__tests__/validation.test.ts` 增 `sh:JSTarget` 无端口具名 failure 一例。

**步骤**：① `cortex-core/src/ontology/js-port.ts`：`JsRequest` 增 `purpose`/`data`、`JsResult` 增 `nodes` 与文档；② `cortex-core/src/ontology/shapes.ts`：`readJsExecutable` 抽取、`readJsConstraint` 复用、`TargetParameter` 读取复用、`discoverTargetTypes`（SPARQL + JS）、`ShapeTarget` 增 `js` 支、`readCustomTarget` 读 `sh:JSTarget`/`sh:JSTargetType`、`targetNodes` 的 `js` 分支、`evaluateJs` 请求增字段与 `nodes` 拒绝、未支持目标类型消息更新；③ 测试（core 2 文件 + playground 1 文件）；④ 英文文档（`SHACL-CONFORMANCE.md` §3/§20、`ONTOLOGY-KERNEL.md`、`DESIGN-INGESTION-AND-PLAYGROUND.md` §60、playground README）；⑤ `prettier → pnpm build → 导出普查 → 发布候选 → 五套 SHACL 基线 → 全仓 pnpm check`；⑥ cortex-docs 回填（本节、追踪 §236.455、SOTA §152、竞品附录 MM）与提交推送 + CI/告警。

**验收读数与门禁（执行后回填）**：
- **落地**：`packages/cortex-core/src/ontology/js-port.ts`（`JsRequest` 增 `purpose`/`data`、`JsResult` 增 `nodes`、头注释扩至 §10）；`packages/cortex-core/src/ontology/shapes.ts`（`ShapeTarget` 增 `js` 支、`TargetType` 联合、`readTargetParameters` 抽取、`discoverTargetTypes` 收 `sh:JSTargetType` + `rdfs:subClassOf` 继承、`readJsExecutable` 抽取、`readJsConstraint` 复用、`readCustomTarget` 读 `sh:JSTarget`/`sh:JSTargetType`、`targetNodes` 的 `js` 分支、`evaluateJs` 增 `purpose:'constraint'`/`data` 与 `nodes` 拒绝、未支持目标类型消息 `is not SPARQL-based or JavaScript-based`）；`js-port.ts` +38/−21 行、`shapes.ts` +256/−91 行。
- **测试**：`ontology-js.test.ts` 12 → **21** 例（9 例 §10：`sh:JSTarget` 返回节点成为焦点并断言 `purpose:'target'`/`bindings:{}`/`data` 为数据图；`sh:JSTargetType` 参数按局部名绑定；`rdfs:subClassOf` 继承；缺必填参数 `skipped`；缺可选参数不写入且空白节点参数值可用；重复参数具名 failure；畸形 `sh:JSTarget`/`sh:JSTargetType` 三条具名 failure；无端口/拒绝/布尔结果 failure；约束调用收到 `nodes` 的具名 failure）；`ontology-shapes-reader.test.ts` 112 → **114**（`INTERPRETED` 锁表加 `target (JavaScript)` 条目；JS 目标类型参数节点不进形状列表且无普查行的用例）；`ontology-sparql.test.ts` 57（未支持目标类型消息断言更新）；`cortex-playground/src/__tests__/validation.test.ts` 27 → **28**（`sh:JSTarget` 无端口 → `ignored: []`、`failures: ['sh:target on I<http://example.org/S> was not evaluated: no JavaScript port is bound']`、`conforms: false`）。
- **读数**：`cortex-core` **125 文件 / 3,005 例**（2,994 → +11；`shapes.ts` 覆盖 **98.93 / 96.68 / 98.23 / 99.84**；core 聚合 121 文件 99.60/98.51/99.72/99.87）；`cortex-playground` **86 文件 / 1,111 例**（+1；聚合 99.82/99.52/99.61/99.87）；全仓 **13,245 → 13,257 例 / 721 文件**。
- **门禁**：五套 SHACL 基线全持有（core 98/98、core12 173/173、sparql 23/23 full 22、nodeexpr 284/284、rules 49/49，全 blocked 0）；导出普查 **3,930 / 2,358 / 1,572 / 36 组** 不变（无新增导出，`--check` 通过）；`coverage:gate` **536 文件 × 4 维 / 32 exempt / 0 ratcheted**；能力账本 184 reached / 150 named by none 不变；`guard:ontology` / `guard:ontology-kernel`（73 保证导出 / 61 模块 / 179 相对限定符）/ `guard:neutrality`（6,609 文件 0 命中）全过；`guard:entry` 持有（core `./ontology` 闭包 63 文件 / 1,143,569 → 1,150,782 B；playground 便携根入口 67 文件 / 934,469 B ≤ 941,056 B）；`guard:bundle` 每包 `+0`，core `./ontology` 基线 104,507 → **104,780 B gzip（+273，+0.26%）** 并追加头注释「The fifth move」；发布候选重发并 `--check` 一次匹配 `matches (8 package(s), 31 gate(s), publishable)`：`cortex-core` **399 文件 / 5,332,533 B / `11c649d9…`**、`cortex-playground` **240 文件 / 3,321,947 B / `7875a0f0…`**、`cortex-io` **360 文件 / 4,076,654 B / `1c4ecc03…`**（未变）；`guard:install` 8 包 / 1,728 文件 / 6,984 KiB；`guard:assemble` 46 字段 / 40 转发 / 6 说明 / 0 开放；`guard:browser` 24 检查一致；`manual:check` 12 页 / 114 例 / 97/97 选项 / 24 限定符；`corpus:census` 454.39 / 2,907.44 / 3,255.06 ms / 0.16x；`docs:crosscheck` 84/85（1 跳过、416 文档）；`format` 通过；全仓 `pnpm check` **首跑 exit 0（17m52s）**：tools pytest 4,948 passed / 54 skipped / 331 subtests（651.90s）。成本 ¥0、无新依赖、`cortex-io` 未改（42/42 输入、21/21 导出）、未发布 npm 包、读者层 DeepSeek 不变。

## 111. 第 256 轮：SHACL-JS JavaScript 规则（`sh:JSRule`，§9）经 `JsPort` 的 `rule` 用途执行，`JsResult` 增三元组列表

**研究结论（先于执行写入的计划，检索日 2027-01-01）**：
1. 规范原文（W3C《SHACL JavaScript Extensions》2017-06-08 Working Group Note §9，联网逐字抓取核对）：规则类型表列 `sh:JSRule`，关键属性 `sh:jsFunctionName`，其它属性 `sh:jsLibrary`；§9.1 非规范示例 `function computeArea($this) { ... return [ [$this, areaProperty, area] ]; }`，形状侧写 `sh:rule [ a sh:JSRule ; # This triple is optional` + `sh:jsFunctionName "computeArea"` + `sh:jsLibrary [ sh:jsLibraryURL "…"^^xsd:anyURI ]`，推断出 `ex:ExampleRectangle ex:area 56`。§9.2 规范性文字：「Prior to execution, ensure that all JavaScript libraries for the rule (specified via `sh:jsLibrary`) have been executed. For each focus node, execute the JavaScript function specified as the value of `sh:jsFunctionName` at the rule in the shapes graph, using the focus node as the first (and only) argument into the function. If the result `R` of the function call is an Array then for each member `O` of this Array apply the instructions below.」成员规则：① `O` 为数组 → 以 `O[0]`/`O[1]`/`O[2]` 为 s/p/o 推断新三元组；② `O` 为另一对象 → 以 `O.subject`/`O.predicate`/`O.object` 推断新三元组；总结句「each member of the Array returned by the JavaScript function must either be another Array with three members (for subject, predicate and object), of a JavaScript Object with three fields `subject`, `predicate` and `object`」。§9 本身**没有**任何异常/非数组结果的规范性条文（§6/§7 才有 exception → failure 与 ValidationResult 映射）；附录 A 的可执行体语法规则（`jsFunctionName-count`/`-datatype`、`jsLibrary-minCount`/`-nodeKind`/`-class`、`jsLibraryURL-datatype`）对规则同样适用，§5 的库执行与环依赖 failure 同样适用。
2. 竞品源码核对（本机 `pyshacl 0.40.2` 的 `pyshacl/extras/js/rules.py` 与 `rules/__init__.py`）：`JSRule.apply` 对每个可适用焦点节点以 `args_map = {"this": a}` 调 `js_exe.execute(data_graph, args_map, mode="construct")`，只接受 `list`/`tuple` 结果并取每项前三位 `s, p, o = tr = t[:3]`，循环迭代直到某轮无新三元组（`JS_RULE_ITERATE_LIMIT = 100`），非数组/非列表结果静默跳过；规则路由 `shacl_graph.subjects(RDF_type, SH_JSRule)`，且与 `TripleRule` 或 `SPARQLRule` 同时出现时报错「A SHACL Rule cannot be both a TripleRule and a JSRule.」/「… both a SPARQLRule and a JSRule.」
3. Cortex 现状（第 255 轮后）：`shapes.ts` 的规则引擎已按 SHACL 1.2 inference rules §3/§5 执行 `sh:SPARQLRule`/`sh:TripleRule`（分层、`sh:order`、`sh:runOnce`、`sh:condition`、`sh:ruleProcessor`、规则集与模板、`sh:expectedPredicate`、trace），`executeRule` 对 `kind === 'triple'` 求值节点表达式、对其它为 SPARQL；`readRule` 对非 `SPARQLRule`/`TripleRule`（含 `sh:JSRule`）给 `the rule has no supported rule type (…)`；`JsRequest` 现只有 `purpose: 'constraint' | 'target'`、`bindings` 与 `data`，`JsResult` 闭集为 `boolean|string|object|array|other|nodes`，没有三元组列表结果。
4. 设计取舍：① **`purpose` 扩为 `'constraint' | 'target' | 'rule'`，`JsResult` 增闭集 `{ kind: 'triples'; triples: readonly (readonly [Term, Term, Term])[] }`**：宿主负责把 JS 侧 §9 的两种成员形式（三项数组 / `{subject,predicate,object}` 对象）归一成三元组元组；core 保持纯值层，不内嵌 JS 运行时。② **规则读取**：`ShaclRule` 的 `kind` 扩为 `'sparql' | 'triple' | 'js'`，增可选 `functionName`/`libraries`（只在 `js` 支出现）；`readRule` 在模板之后、`SPARQLRule` 之前读 `rdf:type sh:JSRule`，复用 `readJsExecutable(index, node, 'sh:JSRule', 'the JavaScript rule')`，所以缺/多/非字符串/空 `sh:jsFunctionName`、无 `sh:jsLibrary`、库字面量/URL 非 anyURI/环依赖的消息与其他可执行体同构，只换主语与标签；`sh:JSRule` 加入「不进形状列表」的根删除集合与「全局规则」扫描类型集合（全局规则未挂在任何形状的 `sh:rule` 上）。③ **多规则类型冲突**：同一规则节点同时是 `sh:JSRule` 与 `sh:SPARQLRule` 或 `sh:TripleRule` → 具名 `problem` `the rule has more than one rule type`（对应 pySHACL 的两条报错，避免按类型顺序静默挑一个）；不带 `JSRule` 的既有组合行为不变。④ **调用语义**：按 §9.2 对每个焦点节点调用一次，`bindings: { this: focus }`（§5 的 `$` 前缀映射，焦点节点是「第一个且唯一」参数）；`data` 传当前 `sh:order` 组的求值图快照（与同一 `order` 的 SPARQL 规则所见一致）；全局 JS 规则（SHACL 1.2 扩展、无焦点节点）执行一次且 `bindings: {}`（与既有「全局规则 `$this` 未绑定」一致）。⑤ **失败策略**：`§9` 未规定异常处理，但引擎的既有纪律是「失败必须具名且不产出」——无 `jsPort` → `sh:rule on <shape> was not executed: no JavaScript port is bound`；端口拒绝 → `sh:rule on <shape> was refused (<code>): <detail>`；结果非 `triples`（含被宿主映射成 `boolean`/`other`/`nodes` 的非数组返回）→ `sh:rule on <shape> returned a <kind> JavaScript result rather than a triple list`（比 pySHACL 静默跳过更严格，避免写错的规则静默不产出）；某成员不是合法 RDF 三元组（主语非 IRI/空白节点，或谓语非 IRI）→ 具名 `sh:rule on <shape> returned a triple whose subject is not an IRI or blank node` / `… whose predicate is not an IRI`，且**该次规则应用整体不产出任何三元组**（与 SPARQL 规则被拒绝时不产出对称）。⑥ **调度与不动点**：JS 规则完全走既有分层/`sh:order`/`sh:runOnce`/`sh:condition`/`MAX_RULE_PASSES` 机制，`addQuads` 去重使返回同一三元组的规则自然收敛；`trace` 的 `kind` 扩为 `'sparql' | 'triple' | 'js'`。⑦ **`sh:entailment sh:Rules` 与门户推理页**：`validateShapes` 把 `options.jsPort` 透传给 `executeRules`，所以校验路径的规则蕴涵可以执行 JS 规则；`conformance.ts` 与 playground `inference.ts` 不传端口，JS 规则在门户推理页得到具名「no JavaScript port is bound」failure（门户仍不绑定 `JsPort`），`InferenceRuleView.kind` 扩为 `'sparql' | 'triple' | 'js'`、门户页原样显示 `js`。⑧ **仍未实现**：`sh:JSValidator`（§7）与 `sh:JSFunction`（§8），文档写明；本轮不引入新依赖、`cortex-io` 未改、不发布 npm 包、读者层 DeepSeek 不变、¥0。
5. 测试计划：`ontology-js.test.ts` 的 `scriptedPort` 增加 `rule` 模式（数组成员归一为三元组元组，任一成员不可用则映射为 `other`），新增 `describe('JavaScript rules (SHACL-JS §9)')` 约 10 例：返回三元组数组并断言请求 `{ purpose: 'rule', functionName, libraries, bindings: { this: focus }, data: snapshot }` 与推断结果、trace `kind: 'js'`；空数组无推断无 failure；对象形式（宿主归一）等价；全局规则一次且 `bindings: {}`；畸形声明（缺函数名、缺库）具名 failure；`sh:JSRule` 与 `sh:TripleRule` 并存的冲突 problem；无端口、端口拒绝、非三元组列表结果具名 failure；非法主语/谓语三元组具名 failure 且整次应用不产出。`ontology-shapes-reader.test.ts` 增 1 例：`sh:JSRule` 规则节点不进形状列表、不加 `ignored`、`shape.rules[0]?.kind === 'js'`。`cortex-playground/src/__tests__/inference.test.ts` 增 1 例：带 `sh:JSRule` 的图形推理页面读出 `kind: 'js'` 与具名 no-port failure。

**步骤**：① `cortex-core/src/ontology/js-port.ts`：`purpose` 加 `'rule'`、`JsResult` 加 `triples` 与头注释；② `cortex-core/src/ontology/shapes.ts`：`ShaclRule` 加 `js` 支与字段、`readRule` 读 `sh:JSRule` + 类型冲突、根删除/全局规则集合加入 `JSRule`、`RuleTraceEntry.kind` 扩 `'js'`、`RuleExecutionOptions.jsPort`、`executeRule` 的 `js` 分支、`validateShapes` 透传 `jsPort`；③ 测试（core 2 文件 + playground 2 文件：`inference.ts` 类型与 `inference.test.ts` 用例）；④ 英文文档（`SHACL-CONFORMANCE.md` §3/§21、`ONTOLOGY-KERNEL.md`、`DESIGN-INGESTION-AND-PLAYGROUND.md` §61、playground README）；⑤ `prettier → pnpm build → 导出普查 → 发布候选 → 五套 SHACL 基线 → 全仓 pnpm check`；⑥ cortex-docs 回填（本节、追踪 §236.456、SOTA §153、竞品附录 NN）与提交推送 + CI/告警。

**验收读数与门禁（执行后回填）**：
- **落地**：`packages/cortex-core/src/ontology/js-port.ts`（`purpose` 加 `'rule'`、`JsResult` 增 `{ kind: 'triples'; triples: readonly (readonly [Term, Term, Term])[] }`、头注释扩至 §9 与三种用途互斥）；`packages/cortex-core/src/ontology/shapes.ts`（`ShaclRule` 增 `js` 支与 `functionName`/`libraries`、`readRule` 读 `rdf:type sh:JSRule` 并复用 `readJsExecutable(index, node, 'sh:JSRule', 'the JavaScript rule')`、`sh:JSRule` + `sh:SPARQLRule`/`sh:TripleRule` 冲突具名 problem `the rule has more than one rule type`、`sh:JSRule` 加入根删除与全局规则扫描集合、`RuleTraceEntry.kind` 扩 `'js'`、`RuleExecutionOptions.jsPort`、`executeRule` 的 `js` 分支（每焦点 `bindings: { this: focus }`、`data` 为 order 组快照、全局规则 `bindings: {}`、非法主语/谓语整次应用不产出）、`evaluateJs` 约束调用收到三元组列表具名 failure、`validateShapes` 向 `executeRules` 透传 `jsPort`）；`packages/cortex-playground/src/inference.ts`（`InferenceRuleView.kind` 扩 `'js'`）；`shapes.ts` +81/−4 行、`js-port.ts` +23/−10 行。
- **测试**：`ontology-js.test.ts` 21 → **31**（10 例 §9：返回三元组并断言 `purpose:'rule'`/`bindings:{this}`/`data` 与推断结果、trace `kind:'js'`；对象成员形式；空数组；全局规则 `bindings:{}`；缺函数名/缺库两条畸形；规则类型冲突；无端口、拒绝、布尔结果、`nodes` 结果；非法主语/非法谓语整次不产出；`sh:entailment sh:Rules` 下带端口通过、无端口具名 failure；约束调用收到三元组列表）；`ontology-shapes-reader.test.ts` 114 → **115**（`sh:JSRule` 读出规则、不入形状列表、`ignored: []`）；`cortex-playground/src/__tests__/inference.test.ts` 10 → **11**（`kind: 'js'` 与 no-port failure）。
- **读数**：`cortex-core` **125 文件 / 3,016 例**（3,005 → +11；`shapes.ts` 覆盖 **98.94 / 96.73 / 98.23 / 99.84**；core 聚合 121 文件 99.60/98.52/99.72/99.87）；`cortex-playground` **86 文件 / 1,112 例**（+1；聚合 77 文件 99.82/99.52/99.61/99.87）；全仓 **13,269 例 / 721 文件**。
- **门禁**：五套 SHACL 基线全持有（core 98/98、core12 173/173、sparql 23/23 full 22、nodeexpr 284/284、rules 49/49，全 blocked 0）；导出普查 **3,930 / 2,358 / 1,572 / 36 组** 不变（无新增导出，`--check` 通过）；`coverage:gate` **536 文件 × 4 维 / 32 exempt / 0 ratcheted**；能力账本 184 reached / 150 named by none 不变；`guard:ontology` / `guard:ontology-kernel`（73 保证导出 / 61 模块 / 179 相对限定符）/ `guard:neutrality`（6,609 文件 0 命中）全过；`guard:entry` 持有（core `./ontology` 闭包 63 文件 / 1,150,782 → 1,155,064 B；playground 便携根入口 67 文件 / 934,476 B ≤ 941,056 B）；`guard:bundle` 每包 `+0`，core `./ontology` 基线 104,780 → **105,021 B gzip（+241，+0.23%）** 并追加头注释「The sixth move」；发布候选重发并一次 `--check` 匹配 `matches (8 package(s), 31 gate(s), publishable)`：`cortex-core` **399 文件 / 5,344,355 B / `560efbd4…`**（上轮 399 / 5,332,533 B）、`cortex-playground` **240 文件 / 3,322,259 B / `530136ad…`**（上轮 3,321,947 B）、`cortex-io` **360 文件 / 4,076,654 B / `1c4ecc03…`** 未变；`guard:install` 8 包 / 1,728 文件 / 6,986 KiB；`guard:assemble` 46 字段 / 40 转发 / 6 说明 / 0 开放；`guard:browser` 24 检查一致；`manual:check` 12 页 / 114 例 / 97/97 选项 / 24 限定符；`corpus:census` 373.92 / 2,165.98 / 2,404.82 ms / 0.17x；`docs:crosscheck` 84/85（1 跳过、416 文档）；`format` 通过；全仓 `pnpm check` **首跑 exit 0（13m47s）**：tools pytest 4,948 passed / 54 skipped / 331 subtests（523.78s）。本轮 ¥0、无新依赖、`cortex-io` 未改（42/42 输入、21/21 导出）、未发布 npm 包、读者层 DeepSeek 不变。

**风险与决策**：① `§9` 未规定非数组返回与异常处理：Cortex 选择「非 `triples` 结果为具名 failure、非法三元组位置使该次应用整体不产出」，比 pySHACL 静默跳过严格，方向与第 254/255 轮「声明了却跑不了不能静默通过」一致；② 全局 JS 规则（SHACL 1.2 扩展）以 `bindings: {}` 执行一次，与既有「全局规则 `$this` 未绑定」一致；③ 规则类型冲突显式报 problem（对应 pySHACL 的 `ReportableRuntimeError`），不带 `JSRule` 的既有组合行为不变；④ `sh:JSRule` 的推断三元组走既有 `addQuads` 去重与 `MAX_RULE_PASSES` 上限，无新迭代预算；⑤ `sh:JSFunction`/`sh:JSValidator`（§7–§8）未实现并保留具名问题；⑥ 门户推理页不绑定 `JsPort`，JS 规则得到具名 no-port failure（页面保持无脚本）；⑦ 套件比较投影不受影响（五套无 `sh:JSRule` 用例），不冒充套件分数。

## 112. 第 257 轮：SHACL-JS 自定义约束组件（`sh:JSValidator`，§7）经 `JsPort` 的 `constraint` 用途执行

**研究结论（先于执行写入的计划，检索日 2027-01-01）**：
1. 规范原文（W3C《SHACL JavaScript Extensions》2017-06-08 Working Group Note §7，联网逐字抓取核对）：§7.1 示例定义组件 `ex:MaxLengthConstraintComponent a sh:ConstraintComponent ; sh:parameter [ sh:path sh:maxLength ; sh:datatype xsd:integer ] ; sh:validator ex:hasMaxLength`，校验器 `ex:hasMaxLength a sh:JSValidator ; sh:message "Value has more than {$maxLength} characters" ; sh:jsLibrary [ sh:jsLibraryURL "…"^^xsd:anyURI ] ; sh:jsFunctionName "hasMaxLength"`，函数 `function hasMaxLength($value, $maxLength) { ... return $value.lex.length <= $maxLength.lex; ... }`（返回 true 表示无违规；函数说明 `$value`/`$maxLength` 是 RDF 节点对象，词法值经 `.lex`/`.uri` 读）。§7.2：与 SHACL-SPARQL 的 `sh:SPARQLSelectValidator`/`sh:SPARQLAskValidator` 对应，SHACL-JS 用 `sh:JSValidator`（`sh:JSExecutable` 子类，故 §5 可执行体语法——恰一 `sh:jsFunctionName`、`sh:jsLibrary` 闭包扁平化、同一库不重复执行、环依赖报 failure——全部适用）；「同一约束组件可以同时作为 SPARQL 与 JavaScript 约束组件的声明，只要两种校验器都已声明」。§7.3 规范性文字：「Let ?E be the JavaScript executable selected for the constraint component ?C based on the rules outlined in section 6.2.3 of [shacl]. If the shape is a property shape and the shapes graph contains a triple ?C sh:propertyValidator ?E then let path be the value of sh:path at the shape in the shapes graph, and execute ?E for each focus node F using a mapping { "this" : F, "path" : path }. (The validator's JavaScript function can access the path structure in the shapes graph $shapes, assuming the function declares $path as one of its parameters.) Otherwise, for each focus node F and each value node V, execute ?E using a mapping { "this" : F, "value" : V }. Construct validation results for each result returned by these function calls. Report a failure if the execution of the JavaScript function results in an exception.」§6.3 结果映射（字符串/数组/对象/布尔 false）经 §7.3 末句对校验器结果同样适用；§5 参数匹配规则为「`"$"` + 变量名」。§6.2.3 的槽位选择即既有实现：节点形状取 `sh:nodeValidator` 否则 `sh:validator`；属性形状取 `sh:propertyValidator` 否则 `sh:validator`。
2. 竞品源码核对（本机 `pyshacl 0.40.2`）：`pyshacl/extras/js/constraint_component.py` 的 `JSConstraintComponent.make_validator_for_shape` 在属性形状且声明了 `sh:propertyValidator` 时选 `JSConstraintComponentPathValidator`（对每个焦点节点调一次，args = 组件参数 + `{"this": F, "path": shape.path()}`），其余选 `JSConstraintComponentValidator`（对每个值节点一次，args = 参数 + `{"this": F, "value": V}`，并在属性形状上额外塞入 `path`）；`BoundShapeJSValidatorComponent.bind_params` 拒绝参数名 `this`/`shapesGraph`/`currentShape`/`path`/`PATH`/`value`（Cortex `RESERVED_PARAMETER_NAMES` 同集合）；`make_messages` 以 `{$name}` 逐参替换消息模板；结果按 `bool`/`str`/`dict`（`value` 缺省取当前值节点、`path` 仅非属性形状、`message` 追加）/`list` 映射；`constraints/constraint_component.py` 的 `CustomConstraintComponentFactory` 按校验器 `rdf:type`（`sh:SPARQLAskValidator`/`sh:SPARQLSelectValidator`/`sh:JSValidator`）或谓词（`sh:ask`/`sh:select`/`sh:jsFunctionName`）选择组件类别，混用两类校验器时抛 `ConstraintLoadError`（实现限制，规范 §7.2 明文允许同一组件两种校验器并存）。
3. Cortex 现状（第 256 轮后）：`shapes.ts` 的 `discoverCustomComponents` 读 `sh:validator`/`sh:nodeValidator`/`sh:propertyValidator` 时一律 `readCustomValidator(index, term, form)` 且要求 `sh:SPARQLAskValidator`/`sh:SPARQLSelectValidator`；`CustomValidator` 只有 `{ form: 'ask' | 'select'; query; message?; annotations?; problem? }`；`evaluateCustom` 只走 `QueryPort`；`fill` 的组件循环已按 §6.2.3 选 `chosen = nodeValidator ?? validator`（节点形状）或 `propertyValidator ?? validator`（属性形状），但未记录「选中的是 `sh:propertyValidator`」这一事实；`Shape` 只保留解析后的 `PropertyPath`，不保留 `sh:path` 原始词项（`fill` 作用域内的 `pathTerm` 有）；`JsPort` 的 `purpose: 'constraint'` 已由第 254–256 轮定型，结果为 §6.3 闭集树 `boolean|string|object|array|nodes|triples|other`；`evaluateJs` 的 §6.3 映射逻辑内联在函数体中。
4. 设计取舍：① **校验器按声明类路由，保留既有 SPARQL 分支**：`readCustomValidator` 在字面量检查之后，先判既有 SPARQL 期望类（节点同时标两类时 SPARQL 优先，既有行为与消息一字不变），否则判 `isInstance(term, sh:JSValidator)` → 读为 JS 校验器，复用 `readJsExecutable(index, term, 'sh:JSValidator', 'the JavaScript validator')`（畸形消息与 `sh:js`/`sh:JSTarget`/`sh:JSRule` 同构），另读可选 `sh:message` 作模板；两者都不是才落既有 `the validator is not a SPARQL ASK/SELECT validator`。同一组件不同槽位可分别放 SPARQL 与 JS 校验器（§7.2 明文），不跟随 pySHACL 抛错。
  ② **执行模式由绑定处决定并记在约束上**：属性形状选中 `sh:propertyValidator` 时，约束记 `customPath` = 该形状 `sh:path` 的原始词项（值节点模式不记）；`customPath` 存在即 §7.3 路径模式，否则值节点模式。不改公开 `Shape` 结构，原始词项取自 `fill` 已有局部量 `pathTerm`（`customPath = chosen === component.propertyValidator ? pathTerm : undefined`）。
  ③ **`JsRequest` 不变**：仍 `purpose: 'constraint'`；绑定为组件参数（局部名 → 词项，沿用 `customBindings`）+ `this`，值节点模式逐值节点加 `value`，路径模式每焦点一次加 `path`（不含 `value`，§7.3 原文如此）。
  ④ **共享 §6.3 结果映射**：把 `evaluateJs` 内联的叶结果解释提为私有 `mapJsResult(result, shape, options)`（`jsLeaves` 递归展开数组；`nodes`/`triples` 具名 failure；boolean false 与字符串落在调用值节点；对象 `value` 只取自身、`path` 仅节点形状且 IRI 时覆盖；`message` 对象优先；布尔 true 与 `other` 无结果），`evaluateJs` 与 `evaluateCustomJs` 共用，杜绝两份实现漂移。`sourceConstraintComponent` 为组件 IRI。
  ⑤ **消息**：结果自带 `message` 优先；否则 validator `sh:message` 经既有 `formatMessage` 按本次调用绑定填 `{$name}`/`{?name}`（§7.1 模板写法、pySHACL `make_messages` 同位）；再否则形状 `sh:message`。
  ⑥ **失败语义**（沿用「声明了却跑不了不静默通过」）：无端口 `sh:custom constraint <组件> on <形状> was not evaluated: no JavaScript port is bound`；拒绝 `… was refused (<code>): <detail>`；结果类错 `… returned a node list|triple list for a constraint call`；畸形校验器沿用 `sh:custom constraint <组件> on <形状>: <problem>`。
  ⑦ **路径模式结果**：§7.3 路径模式无值节点，结果默认不带 `sh:value`（对象显式 `value` 才有），`sh:resultPath` 仍为形状路径（与 SPARQL SELECT 属性形状未绑定 `?value` 的既有行为一致）；不跟随 pySHACL 在路径模式把焦点当值节点、在值模式额外塞 `path` 的偏离。
  ⑧ **范围**：`sh:JSValidator` 节点不进形状列表、不增 `ignored`（无形状根谓词）；`$shapes` 与复杂路径结构仍不在端口（端口只带数据图，函数拿到的 `$path` 是 `sh:path` 原词项，简单谓词路径即 IRI 词项，可直接用于 `$data.find`）；`sh:JSFunction`（§8）未实现并保留具名问题。
5. 测试计划：`ontology-js.test.ts` 的 `scriptedPort` 按 §5 改为「以函数形参名匹配 `$name` 绑定」（既有无参 / `$this,$value` / `$country,$label` 用例语义不变，新增任意形参顺序）；新增 `describe('JavaScript constraint components (SHACL-JS §7)')` 约 10 例：节点形状 `sh:validator` 带参数（false → 组件 IRI 结果 + 模板消息 + 精确请求 + 校验器节点不是形状、`ignored` 空）；属性形状值模式逐值节点调用与字符串消息；属性形状 `sh:propertyValidator` 路径模式每焦点一次、绑定 `{this, path, 参数}` 无 `value`、结果无 `sh:value`；槽位选择（节点形状优先 `sh:nodeValidator`、属性形状优先 `sh:propertyValidator`）；对象/数组结果（`value`/`message`/`path` 覆盖与属性形状忽略 `path`）；消息回退（校验器无消息用形状 `sh:message`、对象 `message` 优先模板）；畸形校验器（缺函数名、缺库）；无端口、拒绝、`nodes` 与 `triples` 结果类错；同一组件 `sh:validator` JS + `sh:propertyValidator` SPARQL 并存（节点形状走 JS、属性形状走 SPARQL 且不调 JS 端口）。

**步骤**：① `cortex-core/src/ontology/js-port.ts`：头注释补 §7 自定义组件共用 `constraint` 用途（类型不变）；② `cortex-core/src/ontology/shapes.ts`：`CustomValidator` 联合（`js` 支含 `functionName`/`libraries`/`message?`/`problem?`）、`readJsValidator`、`readCustomValidator` 的 JS 分支、`CustomConstraintComponent` 增 `customPath?: Term`、`fill` 记录 `customPath`、`mapJsResult`、`evaluateJs` 重构为调用共享映射、`evaluateCustomJs`、`evaluateCustom` 的 JS 分支；③ 测试 `ontology-js.test.ts`（`scriptedPort` 改名绑定 + 新 describe 约 10 例）；④ 英文文档（`SHACL-CONFORMANCE.md` §3 表与说明 + 新增 §22、`ONTOLOGY-KERNEL.md`、`DESIGN-INGESTION-AND-PLAYGROUND.md` §62、playground README 校验来源组件说明）；⑤ `prettier → pnpm build → 五套 SHACL 基线 → 导出普查 → 发布候选 → guard:entry/guard:bundle 与基线 → 全仓 pnpm check`；⑥ cortex-docs 回填（本节验收读数、追踪 §236.457、SOTA §154、竞品附录 OO）与提交推送 + CI/告警。

**验收读数与门禁（执行后回填）**：
- **落地**：`packages/cortex-core/src/ontology/shapes.ts`（`CustomValidator` 改判别联合，`js` 支含 `functionName`/`libraries`/`message?`/`problem?`；`readJsValidator` 复用 `readJsExecutable(index, term, 'sh:JSValidator', 'the JavaScript validator')` 并读可选 `sh:message`；`readCustomValidator` 在 SPARQL 期望类不满足时判 `sh:JSValidator` 再读 JS，否则保留既有 `the validator is not a SPARQL ASK/SELECT validator`；`CustomConstraintComponent` 约束增 `customPath?: Term`；`fill` 组件循环算 `customPath = chosen === component.propertyValidator ? pathTerm : undefined`；`mapJsResult` 提取共享 §6.3 叶结果映射（`evaluateJs` 重构为调用它，行为逐字不变）；`evaluateCustomJs`（值模式逐值节点 `{...shared, value}`、路径模式每焦点 `{...shared, path: customPath}`、消息经 `formatMessage` 按调用绑定填模板、路径模式结果默认无 `sh:value`）；`evaluateCustom` 在 problem 检查后按 `validator.form === 'js'` 分派；`shapes.ts` +225/−43 行）。`packages/cortex-core/src/ontology/js-port.ts`（头注释、`purpose` 与 `bindings` 文档补 §7 用法，类型不变，+20/−14 行）。测试 `packages/cortex-core/src/ontology/__tests__/ontology-js.test.ts`（`scriptedPort` 按 §5 以函数形参名匹配 `$name` 绑定；+292/−2 行）。文档 `docs/SHACL-CONFORMANCE.md`（§3 表增「JavaScript constraint components」行、§3 与 §20 说明更新、新增 §22，+70/−4）、`docs/ONTOLOGY-KERNEL.md`（+7/−4）、`docs/DESIGN-INGESTION-AND-PLAYGROUND.md` §62、`packages/cortex-playground/README.md`（+3/−1）；`tools/entry-guard.mjs`（预算 1,128 → 1,226 KiB 与注释）、`tools/bundle-guard.mjs`（第七段注释）与 `tools/bundle-guard-core-baseline.json`（`./ontology` 105,021 → 105,377）。
- **测试**：`ontology-js.test.ts` 31 → **40**（9 例 §7：节点形状 `sh:validator` 带 `ex:maxLength` 参数与 `{$maxLength}` 模板消息，断言精确请求与结果、`ignored: []`、校验器节点不入形状列表；属性形状 `sh:validator` 值模式逐值节点调用与字符串消息；属性形状 `sh:propertyValidator` 路径模式每焦点一次、绑定 `{this, maxLength, path}` 无 `value`、结果无 `sh:value`；`sh:nodeValidator` 返回对象+数组（对象 `path` 覆盖、数组第二项字符串）；形状消息回退与对象 `message` 覆盖模板；缺 `sh:jsFunctionName`/缺 `sh:jsLibrary` 两条畸形；无端口与拒绝；`nodes` 与 `triples` 结果类错；同一组件 `sh:validator` JS + `sh:propertyValidator` SPARQL 并存且各走各端口）；`ontology-shapes-reader.test.ts` 115 不变；playground 测试 1,112 不变。
- **读数**：`cortex-core` **125 文件 / 3,025 例**（3,016 → +9；`shapes.ts` 覆盖 **98.96 / 96.79 / 98.28 / 99.85**；core 聚合 121 文件 99.59/98.52/99.71/99.87）；`cortex-playground` **86 文件 / 1,112 例** 不变（聚合 77 文件 99.82/99.52/99.61/99.87）；全仓 **13,278 例 / 721 文件**。
- **门禁**：五套 SHACL 基线全持有（core 98/98、core12 173/173、sparql 23/23 full 22、nodeexpr 284/284、rules 49/49，blocked 0）；导出普查 **3,930 / 2,358 / 1,572 / 36 组** 不变（无新增导出）；`coverage:gate` **536 文件 × 4 维 / 32 exempt / 0 ratcheted**；能力账本 184 reached / 150 named by none 不变；`guard:ontology` / `guard:ontology-kernel`（73 保证导出 / 61 模块 / 179 相对限定符）/ `guard:neutrality`（6,609 文件 0 命中）全过；`guard:entry` 持有并重导预算（core `./ontology` 闭包 63 文件 / 1,155,064 → **1,163,208 B**，1,136 KiB × 1.08 = 1,226.9 → 记 1,226 KiB；playground 便携根 67 文件 / 934,476 B ≤ 941,056 B）；`guard:bundle` 各包 `+0`，core `./ontology` 基线 105,021 → **105,377 B gzip（+356，+0.34%）**；发布候选重发并一次 `--check` 匹配 `matches (8 package(s), 31 gate(s), publishable)`：`cortex-core` **399 文件 / 5,363,994 B / `36aee5ac56d472f608d7795ee6acfdded8dbdf19ec2e2764583cea5d362121f5`**（上轮 5,344,355 B）、`cortex-playground` **240 / 3,322,446 B / `e4a5f9a9b2024e72f15549f6363cdfb3e3f8210c4f2532e6a877c2d8eb10815e`**（README 入包）、`cortex-io` **360 / 4,076,654 B / `1c4ecc039bdd92f2760fe393be3e9c66f664149374f79c4869a30e34a4ec97e1`** 未变；`guard:install` 8 包 / 1,728 文件 / 6,990 KiB；`guard:assemble` 46/40/6/0；`guard:browser` 24；`manual:check` 12/114/97/97/24；`corpus:census` 299.13 / 1,995.62 / 2,115.96 ms / 0.15x；`docs:crosscheck` 84/85（416 文档）；`pnpm check` 首跑 exit 0（13m18s）；pytest 4,948 passed / 54 skipped / 331 subtests（500.43s）。

**风险与决策**：① §7 未规定的边界（非 JS 结果类、异常、消息模板）取与第 254–256 轮一致的严格策略：错误结果类与端口问题为具名 failure，畸形声明沿既有 `sh:custom constraint … : <problem>` 形式，不静默通过；② 节点同时标 `sh:JSValidator` 与 SPARQL 校验器类时 SPARQL 优先（保持既有读法与消息，不重路由既有图形）；③ 路径模式 `path` 绑定为形状 `sh:path` 原词项（简单谓词路径即 IRI 词项，可直接用于 `$data.find`；复杂路径为空白节点词项，端口只带数据图、不带 `$shapes`，文档如实写明），且路径模式不跟随 pySHACL 把焦点节点当值节点、值模式额外塞 `path` 的偏离；④ 结果映射收敛到单一 `mapJsResult`，`sh:js` 既有行为逐字不变（第 254 轮用例全数通过）；⑤ `sh:JSFunction`（§8）仍未实现并保留具名问题；⑥ 门户绑定无 `JsPort`，得到具名 no-port failure（页面保持无脚本）；⑦ `guard:entry` 的 `./ontology` 预算按既有 1.08 规则对第 254–257 轮闭包读数重导（1,128 → 1,226 KiB），注释写明来源；⑧ `scriptedPort` 由位置传参改为按 §5 形参名匹配（既有 31 例语义不变，新用例可任意形参顺序）。

## 113. 第 258 轮：SHACL-JS 函数（`sh:JSFunction`，§8）声明读取、§8.2 结果转换与 `JsPort` 的 `function` 用途

**研究结论（先于执行写入的计划，检索日 2027-01-01）**：
1. 规范原文（W3C《SHACL JavaScript Extensions》2017-06-08 Working Group Note §8，联网逐字抓取核对）：§8.1 示例 `function square($number) { return $number.lex * $number.lex; }`，声明 `ex:square a sh:JSFunction ; sh:parameter [ sh:path ex:number ; sh:datatype xsd:integer ] ; sh:returnType xsd:integer ; sh:jsLibrary [ sh:jsLibraryURL "http://example.org/js/square.js"^^xsd:anyURI ] ; sh:jsFunctionName "square" .`，用途示例 `BIND (ex:square(4) AS ?s)`。§8.2 规范性文字：「Each SHACL instance of sh:JSFunction in a shapes graph, that is an IRI, declares one function. The IRI identifies the function, for example, in SPARQL queries. The function parameters are declared using sh:parameter in the same way as the parameters of constraint components are declared. The optional property sh:returnType can be used to specify the type of results produced by the function. Finally, sh:JSFunction is a subclass of sh:JSExecutable, and the syntax rules of JavaScript executables apply to functions, too. In particular, each JavaScript-based function has one value of sh:jsFunctionName.」结果转换规则逐条：「If R is a String: return an xsd:string literal with the string as its lexical form；If R is an Object representing an RDF node: return R；If R is a Number and the function declares a sh:returnType T and the Number can be converted to a well-formed literal with datatype T: return a literal with datatype T and the given value as its lexical form；If R is a Number that can be converted to a well-formed literal with datatype xsd:decimal: return an xsd:decimal literal with the given value as its lexical form；If R is a Boolean: return an xsd:boolean literal with the given value as its lexical form；Otherwise: return no result.」末句：「During the execution of a JavaScript function, the variable $data can be used to access the current query graph, while the variable $shapes is undefined.」至此 SHACL-JS 的五个机制（§6 `sh:js`、§7 `sh:JSValidator`、§8 `sh:JSFunction`、§9 `sh:JSRule`、§10 `sh:JSTarget`/`sh:JSTargetType`）全部落地。
2. SHACL-AF（W3C《SHACL Advanced Features》§5.2、§5.3，联网逐字抓取）：§8.2 只写「按约束组件同样方式声明参数」与可选 `sh:returnType`，函数调用约定在 SHACL-AF §5.2/§5.3：参数有序（`ex:exampleFunction(?param1, ?param2)` 位置对应）——「If any of the parameters have a value for sh:order then all of them are ordered in ascending order by the parameters' numeric values of sh:order, using 0 as default value if unspecified. If none of the parameters have a value for sh:order then all of them are ordered in ascending order of the local names of their declared sh:path values.」；`sh:optional true` 表示非必需，「If a function gets invoked without all its mandatory parameters then it returns no result node」；`sh:returnType` 至多一个、值为 IRI，「in some execution languages such as JavaScript, the declared sh:returnType may inform a processor how to cast a native value into an RDF term」（正是 §8.2 第 3 条）。
3. 竞品源码核对（本机 `pyshacl 0.40.2`）：`pyshacl/extras/js/function.py` 的 `JSFunction` 继承 `SHACLFunction`，`execute` 按 `get_params_in_order()` 以参数局部名为键组装 `args_map`，必需参数为 None 抛 `ReportableRuntimeError`；`apply` 以函数 IRI 把回调注册进 SPARQL 引擎（Oxigraph custom function）。`shacl_function.py` 的 `get_params_in_order` 要求全部参数都有 `sh:order` 才按 order 排序、否则按 `localname`（规范是「任一有 order 即全部按 order、缺省 0」，pySHACL 偏严）。`extras/js/js_executable.py` 的 `mode="function"` 用 `SHACLJSContext(data_graph, shapes_graph=None)`（即 `$shapes` 未定义）、返回 `ctx.build_results_as_shacl_function(res, return_type)`；`context.py` 该函数：JS term 对象 → Python 节点；rdflib 节点直接返回；有 `return_type` 且为 int/float → `Literal(str(res), datatype=return_type, normalize=False)`（不校验词法是否合式）；float/Decimal → `xsd:decimal`；bool → `xsd:boolean`；其余原语 → `Literal(res, datatype=return_type)`；否则 None（无结果）。Cortex 取舍：按规范「能转换为合式字面量」判定，不合式不强行给出非法字面量。
4. Cortex 现状（第 257 轮后）：`shapes.ts` 完全不读 `sh:JSFunction`——实测 §8.1 示例，其空白 `sh:parameter` 节点因 `sh:path` 命中形状根扫描，被误读成属性形状 `B_:p1`（带 `sh:DatatypeConstraintComponent`，`shapes.length 1`、`ignored []`）；`JsPort` 的 `purpose` 为 `constraint|target|rule`，`JsResult` 闭集为 `boolean|string|object|array|nodes|triples|other`（没有 `term`/`number` 两支，无法表达 §8.2 的「R 是 RDF 节点对象」与「R 是 Number」）；`shapes.ts` 已有 `INTEGER_DATATYPES`/`NUMERIC_DATATYPES`/`DATATYPE_LEXICAL`/`DATATYPE_BOUNDS`/`wellFormed` 可判定「合式字面量」；cortex-core 不内嵌 SPARQL 引擎（查询经 `QueryPort` 交宿主），也没有函数注册表——SHACL-AF 的 `sh:SPARQLFunction` 同样未实现——所以宿主侧 SPARQL 引擎的函数注册由宿主完成，内核只负责「读出声明 + 按 §8.2 语义调用并转换」。
5. 设计取舍：
   ① **端口扩 `function` 用途与两种结果叶**：`JsRequest.purpose` 增 `'function'`（绑定为函数参数，局部名 → 词项，无 `$this`/`$value`）；`JsResult` 增 `{ kind: 'term'; term: Term }`（宿主把一个 RDF 节点对象交回词项）与 `{ kind: 'number'; value: number }`（宿主把 JavaScript Number 交回数值）。既有 `string`/`boolean` 与新增两支正好对应 §8.2 前五条；其余（`object`/`array`/`nodes`/`triples`/`other`）按「Otherwise: return no result」落到无结果。
   ② **跨用途值具名拒绝**：`term`/`number` 落到约束调用时补具名 failure（`returned a node for a constraint call` / `returned a number for a constraint call`），与既有 `nodes`/`triples` 拒绝对称；目标与规则分支本就按 `kind` 具名拒绝，无需改动。
   ③ **声明读取**：`readShapesGraph` 增 `jsFunctions?: readonly JsFunction[]`（无声明时缺省，与 `rules`/`ruleSets` 一致），按 IRI 码点排序；`sh:JSFunction` 的 SHACL 实例判据走既有 `classClosure`（`rdf:type` 子类闭包）；空白节点实例按 §8.2「that is an IRI」不声明函数，并在 `ignored` 记一条 `sh:JSFunction (a blank node declares no function)`；参数节点收进参数集合，从形状根删除（修掉上面实测的误读成属性形状）。
   ④ **参数读取与排序**：每个 `sh:parameter` 一个声明节点（IRI 或空白节点），恰一 IRI `sh:path`（局部名经既有 `parameterName` 校验为合法变量名）、可选 `sh:optional true`、可选数值 `sh:order`；重名、缺路径、非 IRI 路径、非数值 `sh:order` 均为首条具名 `problem`；排序按 SHACL-AF §5.2：任一参数有 `sh:order` → 按数值升序（缺省 0，同值按名字码点序，规范未定平局，文档写明），否则按 `sh:path` 局部名码点升序。
   ⑤ **`sh:returnType`**：至多一个 IRI，重复或非 IRI 为具名 `problem`；可执行体半部复用 `readJsExecutable(index, node, 'sh:JSFunction', 'the JavaScript function <iri>')`，故恰一非空 `xsd:string` 函数名、`sh:jsLibrary` 闭包扁平化去重、环依赖拒绝与 `sh:js`/`sh:JSTarget`/`sh:JSValidator`/`sh:JSRule` 完全同构，畸形函数保留在表内带 `problem`（不静默丢弃）。
   ⑥ **调用契约**：导出 `callJsFunction(functions, id, args, { jsPort?, data })` 返回闭集 `{ ok: true; kind: 'term'; term } | { ok: true; kind: 'none' } | { ok: false; detail }`：未声明函数、声明带 `problem`、无端口、端口拒绝、参数多于声明个数均为具名 failure（`was not called: ...` / `was refused (<code>): ...`）；参数少于必需个数按 SHACL-AF §5.2 返回无结果（`none`），不当作 failure；`$shapes` 不传（§8.2 明文未定义），`$data` 传调用方给出的数据图。
   ⑦ **§8.2 结果转换**：`string` → `xsd:string` 字面量；`term` → 原样返回；`boolean` → `"true"|"false"^^xsd:boolean`；`number` → 先试 `sh:returnType` 再试 `xsd:decimal`：仅对 XSD 数值族（整数族、`decimal`、`float`、`double`）尝试，词法取 JavaScript 数值的十进制拼写（`String(value)`；非有限值按 XSD 拼作 `INF`/`-INF`/`NaN`），再经 `wellFormed` 校验（整数族含上下界）合式才产出，否则落到下一条规则；两条都不可转换则无结果。非数值 `sh:returnType` 不参与数字转换（退回 `xsd:decimal`），未知自定义数据类型的词法空间内核无从判断，文档写明。`object`/`array`/`nodes`/`triples`/`other` → 无结果。
   ⑧ **范围与消费面**：本轮不改 `QueryPort`/`sparql-engine.ts`（Oxigraph 绑定无法注册 JS 回调），与 `sh:SPARQLFunction` 一样，函数注册入宿主 SPARQL 引擎由宿主用本调用契约完成；门户保持无脚本、不绑定 `JsPort`，不虚报「门户能跑 JS 函数」；`cortex-io` 未改（42/42 输入、21/21 导出）。
6. 测试计划：`ontology-js.test.ts` 的 `scriptedPort` 增 `function` 用途转换（真实 `new Function` 执行 §8.1 的 `square`；JS 原语 string/number/boolean、RDF 节点对象 → `term`、其余 → `other`）；新增 `describe('JavaScript functions (SHACL-JS §8)')` 约 12 例：读出 §8.1 声明（参数、`returnType`、库、函数名；参数节点不再是形状、`ignored` 空）；参数排序两规则（无 `order` 按名、任一 `order` 按数值默认 0）；畸形声明（缺函数名、缺库、重复 `sh:returnType`、非 IRI `sh:returnType`、重名参数、非数值 `sh:order`）；调用成功并断言精确请求 `{ purpose:'function', functionName:'square', libraries, bindings:{ number: 4 }, data }` 与 `number → xsd:integer` 结果；`number` 回退 `xsd:decimal`、越界退十进制、非数值 `returnType` 退十进制、`Infinity` 经 `returnType xsd:double` 得 `INF`、不可转换数（如 `1e21` 无 double 声明）无结果；`string`/`term`/`boolean` 规则；`object`/`array`/`nodes`/`triples`/`other` 无结果；缺必需参数无结果、缺可选参数端口只见给定绑定、参数过多具名失败；未声明函数、带 `problem` 的函数、无端口、拒绝四类失败；空白节点 `sh:JSFunction` 不入表且记 `ignored`；约束调用收到 `term`/`number` 两条具名失败（与既有 `nodes`/`triples` 对称）。

**步骤**：① `cortex-core/src/ontology/js-port.ts`：`purpose` 增 `'function'`，`JsResult` 增 `term`/`number` 两支并更新头注释与「What comes back」段；② `cortex-core/src/ontology/shapes.ts`：`JsFunction`/`JsFunctionParameter` 类型、`readJsFunctions`（声明、参数、排序、`returnType`、`readJsExecutable`、参数节点集合）、`readShapesGraph` 接 `jsFunctions` 与根删除、`ShapesGraph` 增 `jsFunctions?`、`callJsFunction` 与私有 `jsFunctionTerm`/`numberLiteral`、`mapJsResult` 补 `term`/`number` 具名拒绝；③ `cortex-core/src/ontology/index.ts` 导出 `callJsFunction` 与四个类型；④ 测试 `ontology-js.test.ts`（`scriptedPort` 扩 function 用途 + 新 describe 约 12 例）；⑤ 英文文档（`SHACL-CONFORMANCE.md` §3 表与说明 + 新增 §23、`ONTOLOGY-KERNEL.md`、`DESIGN-INGESTION-AND-PLAYGROUND.md` §63、playground README 校验段）；⑥ `prettier → pnpm build → 五套 SHACL 基线 → 守卫/账本/普查/覆盖 → guard:entry/guard:bundle 与基线 → 发布候选重发与核对 → 全仓 pnpm check`；⑦ cortex-docs 回填（本节验收读数与风险决策、追踪 §236.458、SOTA §155、竞品附录 PP）与两仓提交推送 + CI/告警。

**验收读数与门禁（执行后回填）**：
- **落地**：`packages/cortex-core/src/ontology/js-port.ts`（头注释扩为五机制、`purpose` 增 `'function'`、`bindings` 记函数参数按局部名绑定、`JsResult` 增 `term`/`number` 两支并写明只对函数调用有意义；+36/−22 行）。`packages/cortex-core/src/ontology/shapes.ts`（import 增 `literal`/`type Literal`；`JsFunctionParameter`/`JsFunction` 类型；`ShapesGraph.jsFunctions?`；`readJsFunctions`（`classClosure` 判实例、空白节点计数并收其参数节点、IRI 进 declarations 按码点排序）与 `readJsFunction`（`readJsExecutable` + `sh:parameter` 读取与 SHACL-AF §5.2 排序 + `sh:returnType`，畸形为 `problem` 并留在表内）；`readShapesGraph` 接 `jsFunctions`、参数节点根剔除、空白节点写 `ignored`；`numberLiteral`/`jsFunctionTerm`/`callJsFunction` 与 `JsFunctionOutcome`/`JsFunctionCallOptions`；`mapJsResult` 补 `term`/`number` 两条跨用途具名拒绝；+335/−2 行）。`packages/cortex-core/src/ontology/index.ts` 导出 `callJsFunction` 与四个类型（+5）。测试 `packages/cortex-core/src/ontology/__tests__/ontology-js.test.ts`（`scriptedPort` 扩 `function` 用途；新增 `JavaScript functions (SHACL-JS §8)` 13 例；+413）。文档 `docs/SHACL-CONFORMANCE.md`（§3 表增「JavaScript functions」行、§3/§20/§22 三处改已实现、新增 §23；+107/−8）、`docs/ONTOLOGY-KERNEL.md`（+7/−3）、`docs/DESIGN-INGESTION-AND-PLAYGROUND.md` §63；`tools/entry-guard.mjs`（预算 1,226 → 1,243 KiB 与注释）、`tools/bundle-guard.mjs`（第八段注释）与 `tools/bundle-guard-core-baseline.json`（`./ontology` 105,377 → 106,364）；`tools/export-census-baseline.json` 由 `rebuild-export-census-baseline.py` 重建（3,930/2,358/1,572 → 3,935/2,358/1,577，36 组）。
- **测试**：`ontology-js.test.ts` 40 → **53**（13 例 §8：① §8.1 声明读取与精确 `jsFunctions` 对象、`shapes: []`、`ignored: []`；② 参数按局部名排序与 `sh:order` 含缺省 0、并列按名破平；③ 两声明按 IRI 顺序且两参数列表都不入形状；④ 真实 `new Function` 执行 `square($number)` 断言 `"16"^^xsd:integer` 与精确请求 `{ purpose:'function', functionName:'square', libraries, bindings:{ number }, data }`；⑤ `4.5`/无返回类型/`xsd:string`/`ex:Widget`/`300` 进 `xsd:byte` 退 `xsd:decimal`；⑥ `INF`/`NaN` 仅 `xsd:double` 接受、无返回类型得 `none`；⑦ String/Boolean/RDF 节点对象转换；⑧ 数组/非节点对象/`null` 得 `none`；⑨ 缺必需参数 `none` 且 `calls: []`、`bindings` 仅含已给参数、三实参报 `was called with 3 arguments but declares 2`；⑩ 未声明/无端口/拒绝；⑪ 十类畸形声明经 `problem` 具名且调用得 `was not called: …`；⑫ 空白节点实例不入 `jsFunctions`、`ignored` 记一条、参数节点不入形状；⑬ 约束调用收到 `term`/`number` 两条具名拒绝）；`ontology-shapes-reader.test.ts` 115 不变；playground 测试 1,112 不变。
- **读数**：`cortex-core` **125 文件 / 3,038 例**（3,025 → +13；`shapes.ts` 覆盖 **99.01 / 96.80 / 98.37 / 99.85**；core 聚合 121 文件 99.60/98.50/99.71/99.87）；`cortex-playground` **86 文件 / 1,112 例** 不变（聚合 77 文件 99.82/99.52/99.61/99.87）；全仓 **13,291 例 / 721 文件**。
- **门禁**：五套 SHACL 基线全持有（core 98/98、core12 173/173、sparql 23/23 full 22、nodeexpr 284/284、rules 49/49，blocked 0）；导出普查 **3,935 / 2,358 / 1,577 / 36 组**（+5 导出，`export-census --check` 输出 `no new orphans beyond the recorded baseline`）；`coverage:gate` **536 文件 × 4 维 / 32 exempt / 0 ratcheted**；能力账本 184 reached / 150 named by none 不变；`guard:ontology` / `guard:ontology-kernel`（73 保证导出 / 61 模块 / 179 相对限定符）/ `guard:neutrality`（6,609 文件 0 命中）全过；`guard:entry` 持有并重导预算（core `./ontology` 闭包 63 文件 / 1,163,208 → **1,179,293 B**，1,151 KiB × 1.08 = 1,243.1 → 记 1,243 KiB；playground 便携根 67 文件 / 934,476 B ≤ 941,056 B）；`guard:bundle` 各包 `+0`，core `./ontology` 基线 105,377 → **106,364 B gzip（+987，+0.94%）**；发布候选重发并一次 `--check` 匹配 `matches (8 package(s), 31 gate(s), publishable)`：`cortex-core` **399 文件 / 5,407,307 B / `0209e5a7997d403f95ce5e9fefa6c6ce4e3b0b65ab0897ee0b92fc4cd475842b`**（上轮 5,363,994 B）、`cortex-playground` **240 / 3,322,446 B / `e4a5f9a9b2024e72f15549f6363cdfb3e3f8210c4f2532e6a877c2d8eb10815e`** 未变、`cortex-io` **360 / 4,076,654 B / `1c4ecc039bdd92f2760fe393be3e9c66f664149374f79c4869a30e34a4ec97e1`** 未变；`guard:install` 8 包 / 1,728 文件 / 6,999 KiB；`guard:assemble` 46/40/6/0；`guard:browser` 24；`manual:check` 12/114/97/97/24；`corpus:census` 289.18 / 1,788.82 / 2,125.35 ms / 0.16x；`docs:crosscheck` 84/85（416 文档）；`pnpm check` 首跑 exit 0（13m10s）；pytest 4,948 passed / 54 skipped / 331 subtests（496.25s）。

**风险与决策**：① §8.2 只给结果转换表、不给异常/拒绝条文，采用与第 254–257 轮一致的严格策略：无端口、拒绝、声明畸形、参数过多皆具名失败，不静默通过；② 缺少必需参数按 SHACL-AF §5.2 为「无结果」而非失败（与 SPARQL 函数 unbound 语义一致）；③ 数字转换只认 XSD 数值族并做 `wellFormed` 校验，不复刻 pySHACL 不校验词法的 `Literal(str(res), datatype=return_type)` 偏离（如 `returnType xsd:integer` + JS `4.5` 在 pySHACL 得到非法字面量，Cortex 回退 `xsd:decimal`）；④ 函数注册进宿主 SPARQL 引擎由宿主完成，内核不新增引擎依赖、`QueryPort` 不变；⑤ `JsResult` 新增两支只改 `term`/`number` 的用途归属，既有 `sh:js`/`sh:JSTarget`/`sh:JSRule`/`sh:JSValidator` 行为逐字不变（第 254–257 轮用例全数通过）；⑥ 参数节点此前会被误读为属性形状，本轮顺带修正并加用例锁定；⑦ 门户不绑定 `JsPort`、不展示函数求值（页面保持无脚本），`sh:JSFunction` 的消费点在宿主。

## 114. 第 259 轮：SHACL-AF SPARQL 函数（`sh:SPARQLFunction`，§5.4）声明读取、`$name` 预绑定调用与 `callSparqlFunction`

**研究结论（先于执行写入的计划，检索日 2027-01-01）**：
1. 规范原文（W3C《SHACL Advanced Features》2017-06-08 Working Group Note，联网逐字抓取核对）：§5.1 示例 `ex:multiply a sh:SPARQLFunction ; sh:parameter [ sh:path ex:op1 ; sh:datatype xsd:integer ] ; sh:parameter [ sh:path ex:op2 … ] ; sh:returnType xsd:integer ; sh:select "SELECT ($op1 * $op2 AS ?result) WHERE {}"`；§5.2 参数有序（任一参数有 `sh:order` 则全部按数值升序、缺省 0；否则按 `sh:path` 局部名升序），`sh:optional true` 非必需，「If a function gets invoked without all its mandatory parameters then it returns no result node (an error in SPARQL, producing unbound in a BIND statement)」；§5.3「A function has at most one value for `sh:returnType`. The values of `sh:returnType` are IRIs.」且「The return type may serve for documentation purposes only」；§5.4「SHACL instances of `sh:SPARQLFunction` that are IRIs in a shapes graph are called SPARQL-based functions」「exactly one value for either `sh:ask` or `sh:select`」「strings that can be parsed into SPARQL queries of type ASK … or SELECT … using the SHACL-SPARQL prefix declaration mechanism」「SELECT queries return exactly one result variable and do not use the `SELECT *` syntax」，求值时实参预绑定到参数局部名变量（`ex:op1` → `$op1`），ASK 返回布尔、SELECT 返回「the binding of the (single) result variable of the first solution in the result set」，结果变量未绑定「then the function generates a SPARQL error」。
2. 竞品源码核对（本机 `pyshacl 0.40.2`）：`pyshacl/extras/js/function.py` 的 `JSFunction` 继承 `SHACLFunction`（`shacl_function.py`），后者读 `sh:parameter`/`sh:returnType`/`sh:select`（ASK 由 query 文本判定），`get_params_in_order` 偏严（要求全部参数带 `sh:order` 才按 order 排），必需参数缺失抛 `ReportableRuntimeError`；`apply` 把函数 IRI 注册进 SPARQL 引擎。Jena 以 `sh:SPARQLFunction` 注册为 SPARQL 函数供查询调用；此时无内嵌引擎的 Cortex 内核**不能**在自身 SPARQL 查询里调用它（宿主引擎负责）。
3. Cortex 现状（第 258 轮后）：完全未读 `sh:SPARQLFunction`（全仓 grep 0 命中），`ShapesGraph` 无对应字段，`QueryPort` 已有 `bindings` 预绑定字段（`sh:sparql` 的 `$this` 即用它），`prefixDeclarations(index, node)` 与 `sparqlProblem(query)` 已是既有共享路径；`sh:JSFunction`（第 258 轮）的 `sh:parameter` 排序与 `sh:returnType` 读取逻辑已存在但为 JS 专用。
4. 设计取舍：
   ① **与 `sh:JSFunction` 同构的声明读取**：IRI 的 `sh:SPARQLFunction` 实例经 `classClosure` 读入 `ShapesGraph.sparqlFunctions`（按 IRI 排序，无声明缺省）；空白节点实例不声明函数并记 `ignored`（`sh:SPARQLFunction (a blank node declares no function)`）；参数节点从形状根剔除；两函数类别共享 `discoverFunctionDeclarations(index, classIri)`、`readFunctionParameters(index, node, label)`、`readFunctionReturnType(index, node, label)`（JS 侧消息逐字不变，既有 53 例全数通过）。
   ② **查询读取**：`sh:ask` 与 `sh:select` 合计恰一，否则具名 `problem`（`has no sh:ask or sh:select` / `has more than one sh:ask or sh:select`）；值须为字面量；经 `prefixDeclarations` 拼 `PREFIX` 行，经 `sparqlProblem` 过同一禁令闸门；另按 §5.4 拒 `SELECT *`（含 `DISTINCT`/`REDUCED`，正则作用于 `scrubSparql(query)`）。
   ③ **`sh:returnType` 仅为文档**：§5.3 明文对 SPARQL 函数「may serve for documentation purposes only」，故读取并保存但**不**对结果做类型转换（与 JS §8.2 规则 3 的转换相对照）。
   ④ **调用契约**：导出 `callSparqlFunction(functions, id, args, { queryPort, data })` 返回闭集 `{ ok: true; kind: 'term'; term } | { ok: true; kind: 'none' } | { ok: false; detail }`；实参按声明顺序位置对应、以形参局部名进 `QueryRequest.bindings`；缺必需参数为 `none` 且不调用端口（§5.2）；实参过多、未声明、声明带 `problem`、无端口、拒绝、答复形态不符皆为具名 failure。
   ⑤ **结果**：ASK 返回 `"true"|"false"^^xsd:boolean` 字面量；SELECT 取 `variables[0]` 在 `rows[0]` 的绑定；`variables.length !== 1` 为具名 failure（读取期拒 `SELECT *`，调用期拒多/零结果变量），结果变量未绑定/空结果集为具名 failure（§5.4 明言是 SPARQL error 而非无结果）。
   ⑥ **范围**：不改 `QueryPort`；SHACL-AF §6.4 函数表达式仍只调内置函数库（与 `sh:JSFunction` 同为限制，文档写明）；门户不绑定端口、不求值函数；`cortex-io` 未改（42/42 输入、21/21 导出）。
5. 测试计划：新增 `ontology-sparql-declarations.test.ts`（`scriptedQueryPort` 记录请求并返回固定答复），覆盖 §5.1 声明读取与参数节点不入形状、参数按名/按 `sh:order` 排序、前缀行拼接、两声明 IRI 序、ASK 布尔与精确请求、SELECT 首解、缺必需参数 `none` 不调用、可选参数只绑已给、过多实参、未声明/无端口/拒绝、十一类畸形声明（含 `SELECT *`、`DISTINCT *`、前缀声明畸形）、错类答复/两结果变量/未绑定结果/空结果、空白节点实例入 `ignored`。

**步骤**：① `cortex-core/src/ontology/shapes.ts`：`SparqlFunction` 类型、`ShapesGraph.sparqlFunctions?`、`discoverFunctionDeclarations`/`readFunctionParameters`/`readFunctionReturnType` 重构、`readSparqlFunctions`/`readSparqlFunction`、`readShapesGraph` 接线与根删除、`callSparqlFunction` 与 `SparqlFunctionOutcome`/`SparqlFunctionCallOptions`；② `ontology/index.ts` 导出五名；③ 测试 `ontology-sparql-declarations.test.ts`；④ 导出普查基线重建；⑤ 英文文档（`SHACL-CONFORMANCE.md` §3 表与新增 §24、`ONTOLOGY-KERNEL.md`、`DESIGN-INGESTION-AND-PLAYGROUND.md` §64）；⑥ 守卫链与全仓 `pnpm check`；⑦ cortex-docs 回填（本节验收读数、追踪 §236.459、SOTA §156、竞品附录 QQ）与两仓提交推送 + CI/告警。

**验收读数与门禁（执行后回填）**：
- **落地**：`packages/cortex-core/src/ontology/shapes.ts`（`SparqlFunction` 类型、`ShapesGraph.sparqlFunctions?`；共享 `discoverFunctionDeclarations`/`readFunctionParameters`/`readFunctionReturnType`（JS 侧消息与排序逐字不变）；`readSparqlFunctions`/`readSparqlFunction`（恰一 `sh:ask`/`sh:select`、字面量、`prefixDeclarations` 前缀行、`sparqlProblem` 闸门、`SELECT *` 拒绝、参数排序、`sh:returnType`）；`readShapesGraph` 接 `sparqlFunctions`、参数根剔除、空白节点 `ignored`；`callSparqlFunction` 与 `SparqlFunctionOutcome`/`SparqlFunctionCallOptions`；+332/−47 行）。`packages/cortex-core/src/ontology/index.ts`（导出 5 名，+4）。测试 `packages/cortex-core/src/ontology/__tests__/ontology-sparql-declarations.test.ts`（新文件 11 例）。文档 `docs/SHACL-CONFORMANCE.md`（§3 表增「SPARQL functions」行、新增 §24，+74）、`docs/ONTOLOGY-KERNEL.md`（+7/−3）、`docs/DESIGN-INGESTION-AND-PLAYGROUND.md` §64；`tools/entry-guard.mjs`（预算 1,243 → 1,256 KiB 与注释）、`tools/bundle-guard.mjs`（第九段注释）与 `tools/bundle-guard-core-baseline.json`（`./ontology` 106,364 → 107,067）；`tools/export-census-baseline.json` 重建并追加说明（3,935/2,358/1,577 → 3,939/2,358/1,581，36 组）。
- **测试**：`ontology-sparql-declarations.test.ts` **11 例**（① §5.1 声明读取与精确 `sparqlFunctions` 对象、`shapes: []`、`ignored: []`；② 参数按局部名与按 `sh:order`（缺省 0、并列按名破平）排序；③ `sh:prefixes` 前缀行拼到查询前；④ 两声明按 IRI 顺序且两参数列表都不入形状；⑤ ASK 函数返回 `"true"^^xsd:boolean` 与精确请求 `{ query, data, bindings: { op1 } }`（含 false）；⑥ SELECT 函数取首个解、第二行忽略；⑦ 缺必需参数 `none` 且不调用、可选参数只绑已给、三实参报 `was called with 3 arguments but declares 2`；⑧ 未声明/无端口/拒绝；⑨ 十一类畸形声明（无查询、ask+select、两个 select、非字面量、`SELECT *`、`SELECT DISTINCT *`、`MINUS`、两个 returnType、非 IRI returnType、重名参数、前缀声明畸形）与带 `problem` 的函数不被调用；⑩ 错类答复（ask 得 select、select 得 ask）、两结果变量、未绑定结果变量与空结果集；⑪ 空白节点实例不入表、`ignored` 记一条、参数节点不入形状）；`ontology-js.test.ts` 53、`ontology-shapes-reader.test.ts` 115、playground 1,112 均不变。
- **读数**：`cortex-core` **126 文件 / 3,049 例**（3,038 → +11；`shapes.ts` 覆盖 **99.04 / 96.90 / 98.44 / 99.86**，四维全部高于上轮 99.01/96.80/98.37/99.85；core 聚合 99.60/98.51/99.72/99.87）；`cortex-playground` **86 文件 / 1,112 例** 不变（聚合 77 文件 99.82/99.52/99.61/99.87）；全仓 **13,302 例 / 722 文件**。
- **门禁**：五套 SHACL 基线全持有（core 98/98、core12 173/173、sparql 23/23 full 22、nodeexpr 284/284、rules 49/49，blocked 0）；导出普查 **3,939 / 2,358 / 1,581 / 36 组**（+4 导出，`--check` 输出 `no new orphans beyond the recorded baseline`）；`coverage:gate` **536 文件 × 4 维 / 32 exempt / 0 ratcheted**；能力账本 184 reached / 150 named by none 不变；`guard:ontology` / `guard:ontology-kernel`（73 保证导出 / 61 模块 / 179 相对限定符）/ `guard:neutrality`（6,610 文件 0 命中）全过；`guard:entry` 持有并重导预算（core `./ontology` 闭包 63 文件 / 1,179,293 → **1,191,011 B**，1,163 KiB × 1.08 = 1,256.0 → 记 1,256 KiB；playground 便携根 67 文件 / 934,476 B ≤ 941,056 B）；`guard:bundle` 各包 `+0`，core `./ontology` 基线 106,364 → **107,067 B gzip（+703，+0.66%）**；发布候选重发并一次 `--check` 匹配 `matches (8 package(s), 31 gate(s), publishable)`：`cortex-core` **399 文件 / 5,438,150 B / `5916b66cf7d650e6659952f8100b978bb9b24501b5017a111273043b1d60dcc6`**（上轮 5,407,307 B）、`cortex-playground` **240 / 3,322,446 B / `e4a5f9a9b2024e72f15549f6363cdfb3e3f8210c4f2532e6a877c2d8eb10815e`** 未变、`cortex-io` **360 / 4,076,654 B / `1c4ecc039bdd92f2760fe393be3e9c66f664149374f79c4869a30e34a4ec97e1`** 未变；`guard:install` 8 包 / 1,728 文件 / 7,004 KiB；`guard:assemble` 46/40/6/0；`guard:browser` 24；`manual:check` 12/114/97/97/24；`corpus:census` 302.28 / 2,016.33 / 2,182.16 ms / 0.15x；`docs:crosscheck` 84/85（416 文档）；`pnpm check` 首跑 exit 0（13m36s）；pytest 4,948 passed / 54 skipped / 331 subtests（508.79s）。

**风险与决策**：① §5.4 的「SELECT 恰一结果变量」在读取期只做 `SELECT *` 文本拒绝，结果变量个数在调用期以引擎返回的 `variables` 判定（不自行解析投影表达式，避免脆弱的正则解析）；② 结果变量未绑定为具名 failure 而非 `none`，依据 §5.4「the function generates a SPARQL error」，与 §5.2 的缺必需参数「returns no result node」区别对待；③ `sh:returnType` 只记录不转换，依据 §5.3；④ 函数注册入宿主引擎由宿主完成（`callSparqlFunction` 是宿主可用的调用契约），内核不新增引擎依赖、`QueryPort` 不变；⑤ 重构共享函数声明读取时 JS 侧消息与排序语义逐字不变，第 258 轮 53 例全数通过；⑥ 空白节点 `sh:SPARQLFunction` 不入表但参数节点仍从形状根剔除，`ignored` 记一条不静默；⑦ 门户不绑定端口、不展示函数求值；§6.4 函数表达式不支持调用声明的 SHACL 函数，作为限制写明。

## 115. 第 260 轮：SHACL-AF §6.4 函数表达式（节点表达式调用声明的 `sh:SPARQLFunction` / `sh:JSFunction`）

**研究结论（先于执行写入的计划，检索日 2027-01-01）**：
1. 规范原文（W3C《SHACL Advanced Features》2017-06-08 Working Group Note，联网逐字抓取核对）：§6 表列七类节点表达式（Focus Node `sh:this` / Constant Term / Function Expression「Blank node with a list-valued triple」/ Path / Filter Shape / Intersection / Union）；§6.4 规则原文「A function expression is a blank node that does not fulfill any of the syntax rules of the other node expression types and which is the subject of exactly one triple T where the object is a well-formed SHACL list, and each member of that list is a well-formed node expression」；求值原文「Eval($expr, $this) produces the set of nodes returned by evaluating the SHACL function specified as predicate of the triple T mentioned above. The arguments of the function call(s) are based on the results of the node expressions listed in the object list of T so that the first list member is used for the first argument, etc. This is done for all combinations of nodes produced by the node expression. If one of the node expressions produces the empty set and the corresponding function parameter is non-optional, then the result is the empty set.」示例 `[ ex:concat ( [ sh:path ex:firstName ] [ sh:path ex:lastName ] ) ]`（对应 SPARQL `BIND (ex:concat(?a, ?b) AS ?result)`）。§5.2：「If a function gets invoked without all its mandatory parameters then it returns no result node (an error in SPARQL, producing unbound in a BIND statement)」。
2. 竞品源码核对（本机 `pyshacl 0.40.2`，`pyshacl/helper/expression_helper.py::nodes_from_node_expression`）：
   - pySHACL 实现的是 **SHACL-AF 1.0 的 `sh:` 旧拼写**（`sh:this`、`sh:union`、`sh:intersection`、`sh:path`、`sh:filterShape`/`sh:nodes`），`sh:expression` 约束（`constraints/advanced/__init__.py`）即走该函数；它没有 SHACL 1.2 的 `shnex:` 库。
   - 函数表达式识别：跳过 `sh:message` 与字面量宾语，剩余谓词-宾语对里宾语含 `rdf:first` 的即函数调用；多于一个时 `warn` 并取集合迭代首项（顺序不确定）；找不到 `sg.get_shacl_function(fnexpr)` 时抛 `ReportableRuntimeError("The SHACLFunction {} was not defined in this SHACL Shapes file.")`。
   - 实参：多于形参抛 `Too many arguments given for {}`；少于形参的检查（`all_empty = itertools.accumulate(...)` 恒真）在需要可选尾参时仍把短列表交给 `SPARQLFunction.execute`，而 `execute` 要求 `len(args) == len(params)`，抛 `Got incorrect number of arguments for SHACLFunction {}`（尾随可选参数在节点表达式里实际不可缺省）。
   - 空集实参：该位置参数非可选时 `warn` 并返回 `[]`（空结果，合 §6.4）；可选时把该位置换成 `[None]`。组合用 `itertools.product(*args_sets)` 对每一种组合调 `function(data_graph, *permus)`，结果 `responses.add(result)` 去重；SELECT 无解时 rdflib 路径返回 `[]`（不可哈希，`set.add` 会抛 `TypeError`）。
   - `SPARQLFunction.apply` 把函数注册进引擎（Oxigraph/RDFLib），与第 259 轮记录的注册路径一致；选项参数按 `get_params_in_order` 排序（偏严）。
3. Cortex 现状（第 259 轮后）：`node-expr.ts` 只实现了 SHACL 1.2 `shnex:` 库、`sparql:` 内置函数库与自定义 `sh:bodyExpression` 函数（§6）；声明的 `sh:SPARQLFunction`/`sh:JSFunction` 只被读入 `ShapesGraph.sparqlFunctions`/`jsFunctions` 并有 `callSparqlFunction`/`callJsFunction` 直接调用契约，**节点表达式里的函数调用仍是 `blocked`（`the node expression function <iri> is not implemented`）**——第 259 轮文档已把这一点写成限制。`NodeExprHost` 只有 `index`/`conforms`/`valuesForPath`/`source`，没有调用声明函数的通道；`Context` 不带函数声明表。
4. 设计取舍：
   ① **语法按 §6.4 严格读**：单谓词空白节点，谓词是形状图中已声明的 SHACL 函数 IRI（`jsFunctions` ∪ `sparqlFunctions` 的 `id`），宾语必须是**良构 SHACL 列表**（`rdf:nil` 即零参，列表成员是良构节点表达式）；不接受 SHACL 1.2 的单实参简写（§6.4 明文要求 list-valued triple），宾语不是良构列表时报 `the arguments of the function call <iri> are not a well-formed SHACL list`。未声明的谓词保持既有 `blocked`（`the node expression function <iri> is not implemented`），不静默接受。
   ② **新 AST 种类** `{ kind: 'shaclFunction', functionIri, args }`；读取与 `NodeExprHost` 都新增能力：`readNodeExpression(index, term, functions, shaclFunctions?)` 第 4 形参是声明函数 IRI 集合（缺省空集，既有调用逐字兼容）；`NodeExprHost.callFunction?(functionIri, args)` 的 `args` 是 `readonly (Term | undefined)[]`，**位置对齐**：第 i 位 `undefined` 表示第 i 个实参表达式产出零节点（对应参数非可选即按 §5.2 无结果，可选即省略该位），避免「可选参数打洞后位置左移」。
   ③ **组合与去重**：各实参结果集做笛卡尔积（零节点时为 `[undefined]` 占位），每种组合调一次 `host.callFunction`，结果按首次出现顺序以 `termKey` 去重（集合语义，与 `distinct`/`instancesOf` 一致的排序无关读法）；任一实参求值失败/阻断原样上传（不调函数）；`callFunction` 返回失败时整个表达式为失败（具名）。
   ④ **`callFunction` 的宿主实现（`shapes.ts`）**：在 `Context.sparqlFunctions`/`jsFunctions` 里按 `id` 查找；两者同时命中报歧义 failure（`the function <iri> is declared both as a SPARQL function and as a JavaScript function`）；都不命中报 `the SHACL function <iri> is not declared in the shapes graph`；分别交给既有 `callSparqlFunction`/`callJsFunction`，`term` → `ok([term])`、`none` → `ok([])`、failure → 具名 failure（未声明/带 `problem`/实参过多/无端口/拒绝/答复形态不符等相关消息逐字沿用）。内核仍零 SPARQL 引擎、零 JS 运行时依赖，函数体仍由宿主注入的 `QueryPort`/`JsPort` 执行。
   ⑤ **调用契约扩展（向后兼容）**：`callSparqlFunction`/`callJsFunction` 的 `args` 改为 `readonly (Term | undefined)[]`（旧 `Term[]` 实参天然可赋），并把「缺必需参数」检查由 `args.length < mandatory` 改成**按位置**判定（`!parameter.optional && args[index] === undefined`）：这同时修掉「可选参数在必需参数之前时，`args.length` 足数却漏绑必需参数」的旧漏洞；`bindings` 只收已给实参（按形参局部名），既有 53 + 11 例断言逐字不变。
   ⑥ **三个接线点**：`validateShapes`、`executeRules`（两层上下文都接 `shapes.sparqlFunctions`/`shapes.jsFunctions`，并把 `options.jsPort` 真正传进 `runIteration`/`deriveExpected` 的上下文——此前那里传 `undefined`，函数表达式里的 JS 函数无法在规则/`sh:values` 覆盖中工作）、`evaluateStandaloneNodeExpression`（`NodeExpressionRequest` 增可选 `jsPort?: JsPort`，与 `queryPort` 对称；读取表达式时传入 `readShapesGraph` 得到的声明函数集合）。
   ⑦ **范围**：只做 §6.4；SHACL-AF 1.0 §6 的旧拼写节点表达式（`sh:this`/`sh:path`/`sh:filterShape`+`sh:nodes`/`sh:intersection`/`sh:union`）仍不读（与 SHACL 1.2 `shnex:` 库的命名空间冲突、`sh:nodes` 多焦点与 `shnex:pathValues` 单焦点语义不同、`sh:this` 与 1.2 IRI 常量语义冲突，需单独设计评审），作为下轮候选；门户不绑定端口、仍不求值函数；`cortex-io` 未改（42/42 输入、21/21 导出）。
5. 测试计划：新增 `ontology-function-expressions.test.ts`（`scriptedQueryPort` 按 `bindings` 计算 `$op1*$op2` 并记录请求；`scriptedJsPort` 记录 `purpose:'function'` 请求并按绑定返回 Number），覆盖 §6.4 读取与 `sh:values`/`sh:expression` 校验集成（`validateShapes` 走 `sh:values` 派生值触发 `sh:minInclusive` 违例与合规两例、`sh:ask` 函数的 `sh:expression` 两例）、`evaluateStandaloneNodeExpression` 端到端（带 `shnex:pathValues` 实参、零参 `( )`、字面量实参、JS 函数经 `jsPort`）、非列表宾语 `problem`、未声明谓词仍 `blocked`、声明带 `problem`、无端口（SPARQL 与 JS 各一）、双声明歧义、笛卡尔积组合与去重、空实参 × 必需（`none` 且不调端口）/ 可选（打洞保留位置）、实参求值失败与阻断上传、实参过多、`callSparqlFunction`/`callJsFunction` 稀疏实参与可选在前的按位置补测，以及 `executeRules` 里 `sh:TripleRule` 的节点表达式调用函数（`executeRules` 接线与 `jsPort` 传递）。

**步骤**：① `node-expr.ts`（`shaclFunction` AST、读取器第 4 形参、求值分支、`NodeExprHost.callFunction`）；② `shapes.ts`（`Context` 两表、`callFunctionExpression`、`nodeExprHost` 接线、`readShapesGraph`/`fill`/`readRule` 传声明集合、`buildContext` 四处调用、`NodeExpressionRequest.jsPort`、`callSparqlFunction`/`callJsFunction` 稀疏实参与按位置缺参、`callFunctionExpression` 共享）；③ `ontology/index.ts` 若需导出（预计不增名）；④ 测试 `ontology-function-expressions.test.ts`；⑤ 英文文档（`SHACL-CONFORMANCE.md` §3 表与新增 §25、`ONTOLOGY-KERNEL.md`、`DESIGN-INGESTION-AND-PLAYGROUND.md` §65）；⑥ 守卫链与全仓 `pnpm check`；⑦ cortex-docs 回填（本节验收读数、追踪 §236.460、SOTA §157、竞品附录 RR）与两仓提交推送 + CI/告警。

**风险与决策（执行后回填，2027-01-01）**：
- **验收读数**：`cortex-core` **127 文件 / 3,069 例**（3,049 → +20；新测试文件 `ontology-function-expressions.test.ts` 756 行 20 例全过）；`shapes.ts` 覆盖 **99.05/96.95/98.47/99.86**、`node-expr.ts` **99.19/97.29/100/99.56**；新增分支（`shaclFunction` 读取分支、求值器、`declaredFunctionIds`、`callFunctionExpression`、按位置缺参）全命中；core 聚合 99.60/98.52/99.72/99.87。五套 SHACL 读数保持（core 98/98、core12 173/173、sparql 23/23 full 22、nodeexpr 284/284、rules 49/49，blocked 0）。`pnpm check` exit 0。
- **门禁**：`coverage:gate` 536×4 / 32 / 0；导出普查 **3,939/2,358/1,581/36 组**且 `--check` 无新增孤儿——仅 `callSparqlFunction` 与 `callJsFunction` 由 `unreferenced` → `referenced-locally`（1,355→1,357、226→224，orphaned 1,581 不变），基线重建并追加第 260 轮说明；`guard:entry` 持有并按 1.08 规则重导（core `./ontology` 63 文件 1,200,344 B，预算 1,256 → 1,265 KiB）；`guard:bundle` core `./ontology` gzip **107,067 → 107,549 B（+482，+0.45%）**、头注释「The tenth move: SHACL-AF function expressions, round 260」，其余子包 +0；`guard:install` 8 包 / 1,728 文件 / 7,010 KiB；`guard:assemble` 46/40/6/0；`guard:browser` 24；`manual:check` 12/114/97/97/24；`corpus:census` 290.42/1,871.53/2,100.95 ms / 0.16x；`docs:crosscheck` 84/85（416 文档）；`ledger:check` 44 行 / 0 gap（184 reached / 150 named by none）；`guard:neutrality` 6,611 文件 0 命中；`guard:ontology-kernel` 73/61/179；发布候选重发并一次匹配（core 399 文件 / 5,462,161 B / `039bdd9bcc75…`，上轮 5,438,150 B；playground 240 / 3,322,446 B 未变；io 360 / 4,076,654 B 未变）。
- **风险与决策**：① 语法宽度——SHACL 1.2 的单实参简写（`[ ex:f 4 ]`）按 §6.4 明文「list-valued triple」拒绝而非容错；若未来兼容 1.2，在 reader 另开分支，不动现有 AST。② 空集位置占位 `undefined` 是唯一能表达「可选实参在中间且该实参无节点」而不左移的方式；旧 `Term[]` 实参天然可赋，旧 113 例逐字不变。③ `executeRules` 两处此前把 `jsPort` 传成 `undefined`（既有缺陷，规则里的 JS 函数此前不可达），本轮同属函数表达式接线面，一并修复并测试覆盖（`sh:TripleRule` 经 `jsPort` 调函数，每 fixpoint 轮一次）。④ 未声明谓词沿用既有 `blocked`（非 failure），保持 node-expr 前向兼容，且已由既有测试锁定。⑤ pySHACL 对照新发现：其尾随可选参数实际不可缺省、双声明（同一 IRI 既 `sh:SPARQLFunction` 又 `sh:JSFunction`）无对应检查；Cortex 按位置缺参 + 具名歧义，两者均已测试。⑥ 逐实参照笛卡尔积组合、结果按 `termKey` 首次出现去重（集合语义；pySHACL 用 `set.add`，rdflib SELECT 无解返回不可哈希 `[]` 会抛 `TypeError`）。⑦ 范围：SHACL-AF 1.0 旧拼写节点表达式（`sh:this`/`sh:path`/`sh:filterShape`+`sh:nodes`/`sh:intersection`/`sh:union`）仍不读，作为下轮候选（命名空间/语义冲突需单独评审）；门户不绑定端口、`cortex-io` 未改（42/42 输入、21/21 导出）。

## 116. 第 261 轮：SHACL-AF 1.0 旧拼写节点表达式（`sh:this` / `sh:path`+`sh:nodes` / `sh:filterShape`+`sh:nodes` / `sh:intersection` / `sh:union`）与自引用读取防护

**研究结论（先于执行写入的计划，检索日 2027-01-02）**：
1. 规范原文（W3C《SHACL Advanced Features》2017-06-08 Working Group Note §6，联网逐字抓取核对）：§6 表列七类节点表达式——Focus Node `sh:this`、Constant Term（除 `sh:this` 外任何 IRI 或 literal）、Function（list-valued triple）、Path（`sh:path`）、Filter Shape（`sh:filterShape`+`sh:nodes`）、Intersection（`sh:intersection`）、Union（`sh:union`）。逐节原文：
   - §6.1「For the focus node expression `sh:this`, Eval(sh:this, $this) produces the set { $this }」；§6.2「any literal or IRI other than sh:this」→ `{ $expr }`（**`sh:this` 被明确排除在常量之外**）。
   - §6.3「A filter shape expression is a blank node with exactly one value for `sh:filterShape` (which is a well-formed shape) and exactly one value for `sh:nodes` (which is a well-formed node expression)」；保留 `N` 的节点中符合 `S` 者。
   - §6.5「A path expression is a blank node with exactly one value of the property `sh:path` (which are well-formed property paths) and at most one value for `sh:nodes` (which is a well-formed node expression)」；求值「the set of values of all nodes produced by `N` for the property path `P`」，`N` 缺省为 focus node expression（**多起点**）；示例 `[ sh:path ex:firstName ]`、`[ sh:nodes ex:children ; sh:path rdfs:label ]`。
   - §6.6/§6.7：`sh:intersection` / `sh:union` 恰一个值且为**至少两个成员**的良构列表（成员为节点表达式）；求值分别为全集交集与「in any of the result sets」的**并集（集合）**。
   - §6 总则还规定 node expression 不能递归地把自身作为其嵌套 node expression。
2. 本机 pySHACL 0.40.2 实证（`pyshacl/helper/expression_helper.py::nodes_from_node_expression`，`advanced=True, inplace=True` 实跑同构 shapes/data）：
   - `sh:this` → 焦点节点（`sh:subject sh:this` 的 TripleRule 推出 `ex:alice ex:name "hung"`）；`sh:path` 从焦点取（得 `"Alice"`）；`sh:union` 得 `["A.","Alice"]`；`sh:this` 作 union 成员得焦点 IRI。
   - **`sh:path` 上的 `sh:nodes` 被忽略**：`alice ex:children [ ex:label "L1" ], [ ex:label "L2" ]` 下 `[ sh:path ex:label ; sh:nodes [ sh:path ex:children ] ]` 实跑得 `[]`（`path_nodes` 分支只以 `focus_node` 起步）。
   - **`sh:filterShape` 在 0.40.2 直接崩溃**：`AttributeError: 'RdfLibDataGraph' object has no attribute 'sparql_mode'`（源码该段标 `# pragma: no cover`，注释自认「There's no tests for this whole filterShapes feature!」）。
   - 边界：`sh:union`/`sh:intersection` 单成员列表均被接受（得 `"Alice"`，规范要求 ≥2）；`sh:path "x"` 抛 `ShapeLoadError: Values of a property path cannot be a Literal.`；`sh:union ex:p`（非列表）静默 `[]`；同节点同时 `sh:intersection`+`sh:union` 抛 `ReportableRuntimeError`。
3. SHACL 1.2 Node Expressions 草案只用 `shnex:` 库（4.1.2 焦点节点是 `shnex:var "focusNode"`，`shnex:pathValues` 记路径，`shnex:concat` 记连接），不定义 1.0 旧拼写；Cortex 第 260 轮已实现全部 1.2 形态与 §6.4 函数表达式，**节点表达式唯一缺口即 1.0 旧拼写**（且这是 pySHACL/TopBraid 实际使用的写法）。
4. 自审发现的既有缺陷（实测）：`readExpression` 对嵌套空白节点无环检测——shape 图 `_:e shnex:limit 1 ; shnex:nodes _:e` 使 `readNodeExpression` 抛 `RangeError: Maximum call stack size exceeded`，违反「失败是值」契约。
5. 设计取舍：
   ① **旧拼写只在表达式位置、且未被 1.2 关键词认领时读**；`sh:` 与 `shnex:` 命名空间天然分离，同节点混用两套关键词时 1.2 分支先判并把 `sh:*` 报为多余谓词。
   ② 严格度与 1.2 一致：`allow` 拒多余与重复谓词（`a <kind> expression states <pred>`）；`sh:intersection`/`sh:union` 按 §6.6/§6.7 要求良构列表且 ≥2 成员；具名错误措辞：`sh:union is not a well-formed SHACL list`、`a union expression needs at least two members`、`a path expression states <pred>`、`sh:path is not a well-formed SHACL property path`、`a filter shape expression needs sh:filterShape and sh:nodes`、`sh:filterShape is not a shape`。
   ③ 映射到既有 AST（**零新 AST 种类、零签名变化**）：`sh:this` → `{ kind: 'var', name: 'focusNode' }`（与 `shnex:var "focusNode"` 同一节点，无焦点时沿用既有失败）；`[ sh:path P ]` → `pathValues`（含 `pathIri` 与宿主 `sh:values` 覆盖，与 1.2 同读法）；`[ sh:path P ; sh:nodes N ]` → `distinct(flatMap(pathValues(P), N))`（§6.5「all nodes produced by N」可多起点，而 1.2 `shnex:focusNode` 只允许单节点，故用 flatMap 逐起点求值后按集合去重；pySHACL 忽略 `sh:nodes`）；`sh:filterShape`+`sh:nodes` → `filterShape`（复用 `readShapeReference`）；`sh:intersection` → `intersection`；`sh:union` → `distinct(concat(…))`（§6.7 是集合；1.2 `shnex:concat` 保序不去重）。
   ④ 递归防护：`ReadContext` 增 `visiting: Set<string>`（当前读取路径上的空白节点 termKey），进入空白节点前检查、`try/finally` 出栈；命中报 `the node expression <termKey> is recursive`（problem 而非栈溢出）；并列兄弟复用同一子表达式（DAG）因出栈后重入不受影响。
   ⑤ 不新增导出名；`ShapesGraph`/`Context`/`readNodeExpression` 签名不变（纯 reader 改动）；门户不绑端口、`cortex-io` 未改（42/42 输入、21/21 导出）。
6. 测试计划：新文件 `ontology-node-expr-legacy.test.ts`（约 20 例）——`sh:this` 焦点/常量分界（含无焦点失败）、legacy path（IRI/序列/逆路径）、`sh:nodes` 多起点去重、filterShape 过滤、intersection/union（去重、`sh:this` 成员）、具名 problem 全谱（单成员、非列表、坏 path、多余谓词、缺 `sh:nodes`、字面量 shape、intersection+union 同节点）、递归防护三例（1.2 自引用、legacy 两节点环、兄弟复用不误报）、`validateShapes` 的 `sh:expression` 集成、`executeRules` 的 `sh:TripleRule`（§6.4 原文示例 `[ ex:concat ( [ sh:path ex:firstName ] [ sh:path ex:lastName ] ) ]` 经 `QueryPort`）、`readShapesGraph` 不把旧拼写当形状。

**步骤**：① `node-expr.ts`（`readExpression` 拆 wrapper/`readBlankExpression`、`visiting` 环检测、`sh:this`、四组 legacy 分支）② 新测试文件 `ontology-node-expr-legacy.test.ts` ③ 英文文档（`SHACL-CONFORMANCE.md` 新增 §26 并更新 §25 限制句、`ONTOLOGY-KERNEL.md`、`DESIGN-INGESTION-AND-PLAYGROUND.md` §66）④ 导出普查与守卫链 + 全仓 `pnpm check` ⑤ cortex-docs 回填（本节验收、追踪 §236.461、SOTA §158、竞品附录 SS）⑥ 两仓 Lambertyan 提交推送 + CI/告警。

**风险与决策（执行后回填，2027-01-02）**：
- **验收读数**：`cortex-core` **128 文件 / 3,080 例**（3,069 → +11；新测试文件 `ontology-node-expr-legacy.test.ts` 11 例全过）；`node-expr.ts` 覆盖 **99.23/97.42/100/99.58**（上轮 99.19/97.29/100/99.56）、`shapes.ts` 保持 99.05/96.95/98.47/99.86、core 聚合 **99.60/98.53/99.72/99.87**；新增分支（`sh:this` 两臂、`visiting` 命中/未命中、filterShape/path/intersection/union 四组 legacy 分支的每条 problem 与正常路径）全命中。五套 SHACL 基线全持有（core 98/98、core12 173/173、sparql 23/23 full 22、nodeexpr 284/284、rules 49/49，blocked 0）。`pnpm check` exit 0。
- **门禁**：`coverage:gate` 536×4 / 32 / 0；导出普查 **3,939/2,358/1,581/36 组**（本轮不增删导出，实现在 `node-expr.ts` 内部，`export-census --check` 直接通过、无需重建基线）；`guard:entry` 持有并按 1.08 规则重导（core `./ontology` 63 文件 1,200,344 → 1,204,719 B = 1176 KiB，预算 1,265 → **1,270 KiB**）；`guard:bundle` core `./ontology` gzip **107,549 → 107,837 B（+288，+0.27%）**、头注释「The eleventh move: SHACL-AF 1.0 legacy node expressions, round 261」，其余子包 +0；`guard:install` 8 包 / 1,728 文件 / 7,010 KiB；`guard:assemble` 46/40/6/0；`guard:browser` 24；`manual:check` 12/114/97/97/24；`corpus:census` 290.42/1,871.53/2,100.95 ms / 0.16x；`docs:crosscheck` 84/85（416 文档）；`ledger:check` 44 行 / 0 gap（184 reached / 150 named by none）；`guard:neutrality` 6,611 文件 0 命中；发布候选重发并匹配（core 399 文件 / 399 文件 / 5,474,195 B / `a9cbba0ac03d…`；playground 240 / 3,322,446 B 未变；io 360 / 4,076,654 B 未变）。
- **风险与决策**：① **零新 AST 种类**——七类旧拼写全部映射到既有 `NodeExpr`（`sh:this` → `var "focusNode"`、`sh:path` → `pathValues`、`sh:path`+`sh:nodes` → `distinct(flatMap(pathValues, N))`、`sh:filterShape` → `filterShape`、`sh:intersection` → `intersection`、`sh:union` → `distinct(concat)`），`readNodeExpression` 签名与全部调用点不变，既有 1.2 读数逐字不变。② `sh:this` 作为 IRI 表达式在 §6.2 被规范明文排除在常量之外，现读为焦点节点；这取代了旧行为（把 `sh:this` 当常量 IRI 返回自身）——实测 `shacl12-inference-rules` 夹具 `ruleProcessor-unknown-at-ruleset.ttl` 含 `sh:subject sh:this`，改后五套读数仍逐字不变。③ `sh:nodes` 多起点语义用 `flatMap` + `distinct` 表达，因为 1.2 `shnex:focusNode` 只接受单节点（既有具名失败已锁定）；对照 pySHACL 0.40.2 实测其**忽略** `sh:path` 上的 `sh:nodes`（实跑得 `[]`），Cortex 按 §6.5 原文「all nodes produced by N」读到两个起点并集且去重。④ pySHACL 其余偏差：`sh:filterShape` 分支在 0.40.2 直接抛 `AttributeError: 'RdfLibDataGraph' object has no attribute 'sparql_mode'`（源码 `# pragma: no cover`）；`sh:union`/`sh:intersection` 单成员列表被接受（规范要求 ≥2，Cortex 报 `a union expression needs at least two members` / `an intersection expression needs at least two members`）；`sh:path "x"` 抛 `ShapeLoadError`（Cortex 报 `sh:path is not a well-formed SHACL property path`）；`sh:union ex:p` 静默 `[]`（Cortex 报 `sh:union is not a well-formed SHACL list`）。⑤ 旧拼写严格度与 1.2 一致（`allow` 拒多余/重复谓词），同一节点混用两套关键词时 1.2 分支先判并报 `sh:*` 为多余谓词；不加宽松回退。⑥ 自审发现并修复既有缺陷：`readExpression` 无环检测，`_:e shnex:limit 1 ; shnex:nodes _:e` 实测抛 `RangeError: Maximum call stack size exceeded`（违反「失败是值」），现 `ReadContext.visiting` 沿读取路径记空白节点，重入报 `the node expression <termKey> is recursive`（problem 而非异常）；并列兄弟复用同一子表达式（DAG）因出栈后重入不误报，已测。⑦ 旧拼写 `sh:path` 表达式空白节点同时被形状读取器当作「隐式属性形状」（任何带 `sh:path` 的空白节点）——实测其 `constraints: []`、`targets: []`，不产生约束或目标，已测并在 `SHACL-CONFORMANCE.md` §26 记录；`sh:expression` 的 `validateShapes` 集成仍按预期只报 false 与缺失两例违例。⑧ 门户不绑端口、`cortex-io` 未改（42/42 输入、21/21 导出）。

## 117. 第 262 轮：`cortex-playground` 宿主侧 `JsPort` 绑定与 Node `vm` 参考运行时（SHACL-JS API §3/§4/§5）

**研究结论（先于执行写入的计划，检索日 2027-01-02）**：
1. 规范原文（W3C《SHACL JavaScript Extensions》2017-06-08 Working Group Note，联网核对 §3《JavaScript API for RDF》、§4/§5 变量与参数映射）：
   - §3 定义不可变的 RDF 术语对象：`NamedNode`（只读 `uri`，方法 `isURI()`/`isBlankNode()`/`isLiteral()`/`.equals(other)`）、`BlankNode`（只读 `id`，同四方法）、`Literal`（只读 `lex`、`language`（无标签为空串）、`datatype`（`NamedNode`，带语言标签者为 `rdf:langString`），同四方法）、`Triple`（只读 `subject`/`predicate`/`object` 与 `equals`）；`TermFactory.namedNode(uri)`、`TermFactory.blankNode(id?)`、`TermFactory.literal(lex, languageOrDatatype)`（第二参数为非空串语言标签或 `NamedNode` 数据类型，缺省 `xsd:string`）；`Graph.find(s?, p?, o?)` 返回同步 Iterator（`next()` 返回 `Triple` 或耗尽时 `null`，`close()` 之后 `next()` 抛异常）。
   - §4：验证过程向函数提供 `$data`（data graph 的 `Graph` 对象）与 `$shapes`（shapes graph 的 `Graph`；对 JavaScript-based functions 明文为 `undefined`）；约束调用提供 `{ this, value }`；§7.3 的 `sh:propertyValidator` 提供 `{ this, path }`；§9.2 规则以焦点节点为唯一参数；§10.2 目标类型参数按 local name 绑定 `$<localName>`。
   - §5：函数形参名 `$name` 与映射键 `name` 对应，映射里没有的形参收到 `undefined`。
   - §3.4：处理器还必须提供全局 `SHACL.nodeConformsToShape(node, shape)`（返回布尔）。
2. 竞品源码核对（本机 `pyshacl 0.40.2`，`pyshacl/extras/js/context.py`、`loader.py`、`js_executable.py`）：
   - pySHACL 用 `pyduktape2`（Duktape JS 引擎，Python 侧经 `JSProxy`/`_make_uriref` 等桥接）实现完整 SHACL-JS 宿主：JS 侧垫片提供 `NamedNode`（`uri`）、`BlankNode`（`id`）、`Literal`（`lex`/`language`/`datatype`）、`TermFactory`、`Graph.find` 与 `Iterator`（`next`/`close`），`$data` 由 `GraphNativeWrapper` 支撑；`sh:jsLibraryURL` 为 `http(s)` 时用 `urllib` 拉取、否则按本地文件路径打开（`loader.py` 的 `get_js_from_web`/`get_js_from_file`）。
   - 无执行超时（全目录 grep `timeout`/`interrupt` 0 命中）、无沙箱资源限制；`SHACL.nodeConformsToShape` 未提供（grep 0 命中）；`$shapes` 在函数里未按 §4 置 `undefined`（仅在无 shapes graph 时 `undefined`）。
   - **实证（本机 `pyduktape2` 未安装）**：`validate(..., advanced=True, js=True)` 对一份带 `sh:js` 约束的 shapes（`checkAge` 要求 `age >= 18`，数据 `alice age 15`、`bob age 30`）返回 **`Conforms: True`**，仅在 stderr 打一行 `Extra "js" is not satisfied because requirement pyduktape2 is not installed`——**声明了却未运行的检查读成了合规**，正是 Cortex「a check that was declared and could not run never reads as conformance」要禁止的形态。
   - 另一处对照：`validate.js` 里定义 `countPersons()` 用 `$data.find(null, TermFactory.namedNode(...), null)` 与 `TermFactory` 的用法是事实上的竞品契约，Cortex 的 Node 宿主垫片必须提供同名 API 才可互换脚本。
3. Cortex 现状（第 261 轮后）：`cortex-core/src/ontology/js-port.ts` 定义了 `JsPort` 契约（`JsRequest.purpose` 五用途、`JsResult` 闭集、`JsRefusalCode` 四码）与 `callJsFunction`/`callSparqlFunction` 调用契约；`shapes.ts` 五类 JS 执行体（`sh:js`、`sh:JSValidator`、`sh:JSRule`、`sh:JSTarget`/`sh:JSTargetType`、`sh:JSFunction`）与 §6.4 函数表达式全部经 `options.jsPort` 执行；**仓库里唯一的完整 `JsPort` 是核心单元测试里的 `scriptedPort`（用 `new Function`，无沙箱、无 `$data`、无 `Graph`）**。门户 `cortex-playground` 的 Node 服务器已把内嵌 Oxigraph 适配为 `sparqlQueryPort` 并接进 `/validate`、`/infer` 等全部读取路径，但**没有任何 `JsPort` 绑定**：`/validate` 遇到 `sh:js`/`sh:JSTarget`/`sh:JSValidator`、`/infer` 遇到 `sh:JSRule` 都给出 `… was not evaluated: no JavaScript port is bound`（第 254–261 轮记录）。
4. 设计取舍：
   ① **在门户的 Node 边提供参考运行时** `cortex-playground/src/node/js-port.ts`：`createNodeJsPort({ libraries, timeoutMs? })` 返回标准 `JsPort`。`libraries` 是**宿主登记表**（URL → 脚本文本）；请求里的 `sh:jsLibraryURL` 不在表中即返回 `{ ok: false, code: 'library', detail: 'no script is registered for <url>' }`，**不联网、不读文件系统**（与 pySHACL 的 `urllib`/本地文件相反；门户服务器拿到的是用户上传的 shapes，若按 URL 抓取即 SSRF 与本地文件读取面）。
   ② **沙箱** `node:vm`：每次调用新建 `vm.createContext`，上下文只有 ECMAScript 内建对象（无 `process`/`require`/`console`/`fetch`）与 `TermFactory`/`NamedNode`/`BlankNode`/`Literal`/`Triple`/`Graph`/`$data`/`$shapes`/`SHACL` 垫片；库脚本按请求的 `libraries` 顺序逐个 `vm.Script.runInContext(context, { timeout })`，函数调用也在上下文内经 `vm.runInContext('__invoke()', ctx, { timeout })` 执行，`timeoutMs`（缺省 1000ms）同时约束加载与调用，超时是 `{ ok: false, code: 'exception', detail: 'the script timed out after <n> ms' }`；每次调用相互隔离（上下文不复用），脚本无法在调用之间留状态。
   ③ **术语对象照 §3**：`NamedNode { uri }`、`BlankNode { id }`、`Literal { lex, language, datatype }`、`Triple { subject, predicate, object }`，均有 `isURI()`/`isBlankNode()`/`isLiteral()`/`equals(other)`（按核心 `Term` 结构相等，不按对象身份）；`TermFactory.namedNode/blankNode/literal` 照 §3.3（`literal` 第二参数为非空串语言标签或 `NamedNode`，缺省 `xsd:string`）；领域对象由宿主侧工厂构造并以 `Symbol` 私有键回指核心 `Term`，JS 侧只看到规范字段。三元组项（RDF 1.2 `TripleTerm`）在 SHACL-JS §3 中没有术语对象表示：作为绑定值传入时具名拒绝 `{ ok: false, code: 'unsupported', detail: 'a triple term has no SHACL-JS term object' }`（不编造字段）。
   ④ **`Graph.find` 与 `$data`/`$shapes`**：`Graph` 构造于 `request.data`（`$data`）；`find(s, p, o)` 的三个参数可为 `undefined`/任意术语对象（非术语对象参数按不匹配处理并返回空迭代器），返回同步迭代器（`next()` 逐个给出 `Triple`，耗尽后 `null`；`close()` 之后 `next()` 抛异常——垫片在上下文里抛 `Error('the iterator is closed')`，由宿主捕获为 `exception`）；`$shapes` 恒为 `undefined`（§4 `JsRequest` 不带 shapes graph，JavaScript-based functions 的 §8.2 明文 `undefined`）。
   ⑤ **`SHACL.nodeConformsToShape` 未提供**：门控契约的 `JsPort` 请求只带 data graph 与绑定，不带 shapes graph 与递归验证回调；垫片保留 `SHACL` 对象，其 `nodeConformsToShape` 抛 `Error('SHACL.nodeConformsToShape is not available through this port')` → 宿主转为 `exception` 拒绝（具名、不假装 `false`/`true`）。
   ⑥ **形参与返回值**：形参名从 `fn.toString()` 的形参表解析（与核心测试 `scriptedPort` 同一读法），`$name` 取 `request.bindings[name]`，无绑定给 `undefined`；函数名须是 JS 标识符（否则 `code: 'function'`），上下文中同名值不是函数也是 `code: 'function'`。返回值转换照核心参考端口与用途：`constraint` → boolean/string/对象（`message` 字符串、`value`/`path` 为术语对象）/数组（逐项递归）/其他 → `other`；`target` 与 `rule` 的数组按 §10/§9.2 规范化为 `nodes`/`triples`（成员不是术语对象或三元组形状即 `other`）；`function` → number/术语对象/string/boolean/其他 → `other`。任何抛出的错误（含超时、`SHACL.nodeConformsToShape`、迭代器已关闭）→ `{ ok: false, code: 'exception', detail }`。
   ⑦ **门户接线**：`startPlaygroundServer` 的 `PlaygroundServerOptions` 增 `jsPort?: JsPort`（宿主注入，缺省不绑定——保持「无端口时具名失败、页面无脚本」的既有默认）；`validation.ts` 的 `validationRun` 及全部转发 `queryPort` 的导出函数（`validationOf`、`decodeValidationPair`、`readValidation`、`validationReportOf`、`readValidationReport`、`validationBatchOf`、`readValidationBatch`、`mergedValidationReportOf`、`mergedValidationArchiveOf`）在 `queryPort?` 之后增 `jsPort?: JsPort` 并透传 `validateShapes`；`inference.ts` 的 `inferenceRun`/`readInference`/`inferenceOf` 同样增 `jsPort?` 并透传 `executeRules`；`server.ts` 在全部调用点把 `options.jsPort` 透传。缺省未传时行为与第 261 轮逐字一致。
   ⑧ **范围**：不改 `cortex-core`（`JsPort` 契约与核心语义第 254–261 轮已定稿）、不改 `cortex-io`（42/42 输入、21/21 导出）、不引入任何 npm 依赖（`node:vm` 为 Node 内建，且只在 `./node` 入口，不触 portable 根）、门户页面保持无脚本、不发布 npm 包、读者层 DeepSeek 不变、本轮 ¥0。
5. 测试计划：新增 `packages/cortex-playground/src/__tests__/node-js-port.test.ts`（真实 `vm` 执行，不用桩），覆盖：§3 术语对象字段与四个判定/相等方法（含跨对象相等、`Literal` 语言标签与数据类型、`literal(lex)` 缺省 `xsd:string`）、`TermFactory` 三种构造、`Graph.find` 全参数/部分参数/空结果/`close` 后 `next` 抛、`$data` 与 `$shapes === undefined`、§5 形参绑定与未绑定 `undefined`、§4.2 约束 `$this`/`$value`、§7.3 `$this`/`$path`、§9.2 规则 `$this`、§10.2 目标 `$country` 参数、§8.2 函数 number/term/string/boolean、`constraint` 的 false/true/字符串/对象（message/value/path）/数组/其他、`target` 的节点数组与非数组、`rule` 的数组三元组与对象三元组与坏成员、四种拒绝码（未登记库、坏标识符、未定义函数、抛出/关闭迭代器/`nodeConformsToShape`）、超时（`timeoutMs: 1` + 死循环 → `exception` 且 detail 含超时）、沙箱无 `process`/`require`、三元组项绑定 → `unsupported`、每次调用上下文隔离（第一次定义全局变量第二次不可见）；另在 `validation-routes.test.ts`/`inference-routes.test.ts` 增门户端到端用例：绑定 `jsPort` 后 `sh:js` 违例与 `sh:JSRule` 推出的三元组出现在 `/api/validate`、`/infer` 读数里，未绑定时同输入仍给出 `no JavaScript port is bound`；`validation.test.ts`/`inference.test.ts` 侧验证 `jsPort` 透传两分支。

**步骤**：① 写本节计划到 cortex-docs（先于执行）；② `packages/cortex-playground/src/node/js-port.ts`（`createNodeJsPort` 与 `NodeJsPortOptions`）；③ `validation.ts`/`inference.ts` 增 `jsPort?` 并透传，`node/server.ts` 选项与调用点接线，`node/index.ts` 导出；④ 新测试文件与门户路由测试；⑤ 英文文档（`docs/DESIGN-INGESTION-AND-PLAYGROUND.md` 新增状态节、`docs/SHACL-CONFORMANCE.md` §19 补宿主运行时段、`docs/ONTOLOGY-KERNEL.md`、playground README）；⑥ 导出普查基线、`guard:entry`/`guard:bundle`/发布候选与全仓 `pnpm check`；⑦ cortex-docs 回填（本节验收读数、追踪 §236.462、SOTA §159、竞品附录 TT）与两仓 Lambertyan 提交推送 + CI/告警。

**风险与决策（执行后回填，2027-01-02）**：
- **验收读数**：`packages/cortex-playground/src/node/js-port.ts` 落地（465 行，导出 `DEFAULT_JS_TIMEOUT_MS` / `NodeJsPortOptions` / `createNodeJsPort`；`node:vm` 只在此文件）；`validation.ts` 六个导出与批处理 runner 增 `jsPort?`（`readValidationBatch` 的 `onProgress` 由第 5 位移到第 6 位，两处调用点同步）；`inference.ts` 三个函数增 `jsPort?`；`server.ts` `PlaygroundServerOptions.jsPort?: JsPort` 并接通 13 处 handler 调用点；`node/index.ts` 导出三名。新测试文件 `node-js-port.test.ts` 776 行 **21 例**全过（§3 API 五组、五用途结果树、拒绝与沙箱边界、注入端口后的门户读数、绑定端口后的真实服务器 `/api/validate`）；`batch-stream.test.ts` 两处调用补 `jsPort` 占位。`cortex-playground` **87 文件 / 1,133 例**（1,112 → +21）。覆盖率：`js-port.ts` **98.85 / 97.95 / 97.36 / 100**、`validation.ts` **99.46 / 97.89 / 100 / 100**、`inference.ts` **100 / 97.56 / 100 / 100**、`server.ts` **99.63 / 98.81 / 98.92 / 99.84**、包聚合 **99.79 / 99.48 / 99.55 / 99.87**。
- **门禁**：`guard:entry` portable 根 **67 文件 / 934,945 B**（≤ 941,056 B；control 入口 `src/node/index.ts` 77 文件 1,087,232 B，`node:vm` 只在其闭包内）；`guard:bundle` 各子路径 **+0**；导出普查 **3,942 / 2,360 / 1,582 / 36 组**（playground-surface 218 声明点；新增 3 个记录在案的孤儿 `DEFAULT_JS_TIMEOUT_MS`/`NodeJsPortOptions`/`createNodeJsPort`，`cortex-core: JsOutcome/JsRequest` 不再为孤儿），`export-census --check` 输出 `no new orphans beyond the recorded baseline`；`coverage:gate` **537 文件 × 4 维 / 32 豁免 / 0 ratchet**（+1 为 `js-port.ts`）；五套 SHACL 读数不变（core 98/98、core12 173/173、sparql 23/23 full 22、nodeexpr 284/284、rules 49/49，blocked 0）；`guard:install` 8 包 **1,731 文件 / 7,028 KiB**；`guard:neutrality` 6,617 文件 / 0 命中；全仓 vitest **13,354 例 / 725 文件**；pytest **4,948 通过 / 54 跳过 / 331 子用例**；`pnpm check` **exit 0（17m35s）**；`manual:check` **12 页 / 115 例 / 97/97 选项 / 24 specifier**（README 新增 1 个 JsPort 示例，`test_card_vault_vectors.py` 的示例计数断言同步为 115 并注第 262 轮）；发布候选 8 包 31 门 **publishable**：`cortex-playground` 240 → **243 文件**、3,322,446 → **3,382,325 B**、digest `e4a5f9a9b202…` → `e231d69777ed…`，其余七包不变（core 399 / 5,474,195 B / `a9cbba0ac03d…`，io 360 / 4,076,654 B / `1c4ecc039bdd…`）。
- **风险与决策**：① 计划中 `Graph.find` 非术语参数原写「按不匹配返回空迭代器」，实现改为**抛具名错误** `Graph.find needs a term object or null as <role>`（§3.2 只定义术语对象或 null，静默空结果会把错用读成「无匹配」）；② 只提供 `TermFactory`/`$data`/`$shapes`/`SHACL` 四个全局（§3 的 `NamedNode` 等是对象接口，不是构造器；脚本用 `TermFactory` 构造，与 pySHACL `validate.js` 的实际用法一致）；③ `SHACL.nodeConformsToShape` 按计划保留并抛错（`JsPort` 无 shapes graph 与递归回调，静默 `false` 是错误答案）；④ `rdf:dirLangString` 无 §3 字段，`language` 拼作 `ar--ltr` 保留方向；⑤ **门禁教训**：仓库 `format` 只查 `**/*.ts`，对 markdown 跑 prettier 会重排全部既有表格并改强调写法（本轮首次 `pnpm check` 因此触发本体能力表比对失败，已 `git checkout` + 只重放新增文本、由 `ontology-independence.mjs --write` 重建表格恢复）；⑥ README 示例须含 `tiles`/`approvalKey`/`store` 才能通过 `manual:check` 的严格类型编译；⑦ `readValidationBatch` 的 `onProgress` 位置由第 5 变第 6 是为保持 `(shapes, data, tenant?, queryPort?, jsPort?, onProgress?)` 中 `jsPort` 紧跟 `queryPort` 的一致读法，属未发布 API 的形参调整，调用点已同步。

## 118. 第 263 轮：`$shapes`（§3.3.2）与 `SHACL.nodeConformsToShape`（§3.4）在验证期落地

**研究结论（检索日 2027-01-02，W3C《SHACL JavaScript Extensions》2017-06-08 Note 原文 + 本机 pySHACL 0.40.2 对照）**：
1. **第 262 轮 §27 的误读更正**：第 262 轮写「`$shapes` 为 `undefined`，§4 要求 JavaScript-based function 如此」。实抓规范：§4 只讲 RDF 词表；规定 `$shapes` 为 `undefined` 的是 **§8.2** 末句（「During the execution of a JavaScript function … the variable `$shapes` is undefined」），且只针对 JavaScript-based function；**§3.3.2** 规定「During a validation process, the variable `$shapes` points at the JavaScript Graph Object representing the SHACL shapes graph」。所以约束/目标/规则调用应绑 `$shapes` 为形状图，只有 `function` 调用是 `undefined`。
2. **§3.4 原文**：「SHACL-JS processors must provide a JavaScript function with the following signature: `SHACL.nodeConformsToShape(node, shape)`」——`node`/`shape` 均为 RDF term Object，返回「`true` if and only if `node` conforms to the `shape`, and `false` otherwise」；用途写明 `sh:NotConstraintComponent` 等组件需要「spawn off a new SHACL validation process」。第 262 轮仅抛 `… is not available through this port`，属规范缺口。
3. **Cortex 现状（第 262 轮后）**：`JsRequest` 只有 `purpose`/`functionName`/`libraries`/`bindings`/`data`；`ShapesGraph` 值不带源四元组；`validateShapes(data, shapes, options)` 与 `executeRules(data, shapes, options)` 无形状四元组入口；`conformance.ts` 驱动也无 `shapesQuads` 传递。
4. **pySHACL 0.40.2（`pyshacl/extras/js/`）**：有 `$shapes` 传递（验证期），但 **对 JS function 也未按 §8.2 置 `undefined`**；**全目录 grep `nodeConformsToShape` 0 命中**——§3.4 未实现。
5. **设计取舍**：
   ① `JsRequest` 增两个**可选**字段：`shapes?: readonly Quad[]`（§3.3.2 形状图四元组，仅在调用方把形状四元组交给内核时出现于 `constraint`/`target`/`rule` 调用；`function` 调用永不带，§8.2）与 `conformsToShape?: (node: Term, shape: Term) => boolean`（§3.4 回调，验证期所有调用都带：约束、`sh:JSValidator`、目标、规则、节点表达式里的 `sh:JSFunction`；独立 `callJsFunction` 默认不带，`JsFunctionCallOptions` 增可选 `conformsToShape` 供显式传入）。
   ② **形状四元组入口**：`ValidationOptions` 与 `RuleExecutionOptions` 增 `shapesQuads?: readonly Quad[]`（`ShapesGraph` 值只有编译后的形状 AST，没有源三元组，故由读图的一侧交给同一次调用）；`evaluateStandaloneNodeExpression` 直接把 `request.shapes` 传入 `buildContext`。未传时请求无 `shapes` 字段、宿主不绑 `$shapes`，但 §3.4 仍可用（上下文持有形状 AST）。
   ③ **回调实现** `conformanceOf(context)`：形状术语取 `termKey` 查 `context.shapes`；缺失则抛 `SHACL.nodeConformsToShape: <termKey> is not a shape in this shapes graph`（「不是形状」≠「不合规」，返回 `false` 会虚构违例）；否则 `conformsTo(context, shapeId, node, 0)`（嵌套验证共享同一形状图/数据图，无结果即 `true`）。
   ④ **重入防护**：`Context` 增 `conformance: { depth: number }`（每次验证一个对象，`nodeExprHost` 的 `{ ...context }` 共享引用）；`MAX_CONFORMS_TO_SHAPE_DEPTH = 32`，超限抛 `SHACL.nodeConformsToShape was nested more than 32 deep`，运行时把它转为 `exception` 具名 failure，绝不栈溢出。嵌套验证记录的 failure 经共享 `failures` 数组进入外层报告（「没跑成的检查」在布尔答案之后仍可见）。
   ⑤ **运行时**（`node/js-port.ts`）：`$shapes` = 验证期且 `request.shapes` 存在时为 `graphOf(request.shapes)`，`purpose: 'function'` 或未给形状四元组时为 `undefined`；`SHACL` 改为每请求构造：`nodeConformsToShape` 无回调时抛原句，有回调时校验两参均为 §3 术语对象（`needs a term object as its node` / `as its shape`）后调用内核回调。宿主仍不求值形状。
   ⑥ **门户接线**：`validation.ts`（单次与批量两处 `validateShapes`）与 `inference.ts`（`executeRules`）传 `shapesQuads`，上传的形状图即脚本读到的 `$shapes` 与嵌套验证的域；`conformance.ts` 套件驱动也传 `shapesQuads`（行为中性）。
   ⑦ **范围**：零新导出、零新依赖、不改 `cortex-io`（42/42 输入、21/21 导出）、浏览器页面仍不绑端口。
6. **测试计划**：核心新文件 `ontology-js-shapes-binding.test.ts`（9 例，真 JS）；门户新文件 `node-js-port-shapes.test.ts`（7 例，真 `vm` + 上传 Turtle 的门户读数）；更新既有 3 处整请求断言记录 `conformsToShape`。

**步骤**：① `js-port.ts`（契约字段与文档）② `shapes.ts`（Context/buildContext、`conformanceOf`、五处请求构造、两处选项类型）③ `conformance.ts` 传 `shapesQuads` ④ 运行时 `$shapes`/`SHACL` ⑤ 门户 `validation.ts`/`inference.ts` 传 `shapesQuads` ⑥ 两个新测试文件 + 三处断言更新 ⑦ 英文文档（`SHACL-CONFORMANCE.md` §28、`DESIGN-INGESTION-AND-PLAYGROUND.md` §68、`ONTOLOGY-KERNEL.md`、playground README）⑧ 发布候选与全仓 `pnpm check` ⑨ cortex-docs 回填（本 §118、追踪 §236.463、SOTA §160、竞品附录 TT 补记）。

**风险与决策（执行后回填，2027-01-02）**：
- **验收读数**：`cortex-core` 新增 `ontology-js-shapes-binding.test.ts` **9 例**（`$shapes` 仅在 `shapesQuads` 传入时绑定、未绑定时脚本读出 `(exception)` 具名拒绝；`sh:JSFunction` 的 `$shapes` 为 `undefined` 且独立 `callJsFunction` 无回调；嵌套 `nodeConformsToShape` 逐焦点节点作答（alice 合规、bob 产出精确 `sh:JSConstraintComponent` 结果）；未知形状抛出原文；嵌套验证的 `sh:sparql` 失败并入外层报告；32 层链在第 33 次端口调用时抛 `was nested more than 32 deep`；目标 / `sh:JSValidator` / `sh:JSRule` 请求均带 `shapes` 与 `conformsToShape`），`cortex-core` **129 文件 / 3,089 例**（3,080 → +9），`shapes.ts` 覆盖 **99.05 / 96.93 / 98.48 / 99.86**、`conformance.ts` **100 / 96.15 / 100 / 100**；`cortex-playground` 新增 `node-js-port-shapes.test.ts` **7 例**（沙箱直测三例：`$shapes` 对约束绑定/对函数 `undefined`、无回调原句、两参数拒绝；门户读数四例：嵌套逐人结果、全合规图、递归链 `… refused (exception): Error: SHACL.nodeConformsToShape was nested more than 32 deep`、`sh:JSRule` 读 `$shapes`），**88 文件 / 1,140 例**（1,133 → +7），`js-port.ts` **98.9 / 98.08 / 97.43 / 100**、`validation.ts` **99.46 / 97.89 / 100 / 100**、`inference.ts` **100 / 97.56 / 100 / 100**、包聚合 **99.79 / 99.48 / 99.55 / 99.87**；既有 3 处整请求断言增 `conformsToShape: expect.any(Function)`。
- **门禁**：`coverage:gate` 537×4 / 32 / 0；导出普查 **3,942 / 2,360 / 1,582 / 36 组**不变（零新导出名，`export-census --check` 直接通过、无需重建基线）；五套 SHACL 读数不变（core 98/98、core12 173/173、sparql 23/23 full 22、nodeexpr 284/284、rules 49/49，blocked 0）；`guard:entry` playground portable **67 文件 / 935,058 B**（≤ 941,056 B）、control **77 文件 / 1,089,072 B**、core `./ontology` **63 文件 / 1,211,263 B**（预算 1,270 KiB）；`guard:bundle` core `./ontology` **108,081 B** gzip（+244，允许额内）、其余子路径 +0；`guard:install` 8 包 **1,731 文件 / 7,032 KiB**；`guard:neutrality` **6,619 文件 / 0 命中**；`manual:check` **12 页 / 115 例 / 97/97 / 24**；`docs:crosscheck` 84/85 over 416；全仓 vitest **13,370 例 / 727 文件**、pytest **4,948 通过 / 54 跳过 / 331 子用例**、`pnpm check` **exit 0（17m48s）**；发布候选 8 包 31 门 **publishable**：`cortex-core` 399 文件 / 5,474,195 → **5,488,817 B**（`a9cbba0ac03d…` → `00f8fe025092…`）、`cortex-playground` 243 文件 / 3,382,325 → **3,387,614 B**（`e231d69777ed…` → `43c3e50466d2…`）、其余六包不变（`cortex-io` 360 / 4,076,654 B / `1c4ecc039bdd…`）。
- **风险与决策**：① `ShapesGraph` 值不携带源四元组，选 `options.shapesQuads` 显式传递而非改 `ShapesGraph` 结构（避免 23 处手写 `ShapesGraph` 字面量及缓存指纹语义受扰）；未传时 `$shapes` 不绑——文档写明「宿主不得凭空造空图」。② 回调对未知形状抛错而非 `false`（虚构违例）；对超深嵌套抛错而非返回 `true/false`（静默错误答案）。③ 重入计数挂在上下文对象上、由 `buildContext` 每次验证新建，`nodeExprHost` 的浅拷贝共享同一对象；`executeRules` 每个 order 组各建上下文，故跨组不共享计数（组内嵌套仍受界）。④ `shapes.ts` 分支覆盖 96.95 → 96.93（微降）：`Context.shapesQuads` 条件分支与 `conformsToShape` 合并分支新增少量未命中边；仍 ≥ 96.9，未触 ratchet。⑤ `SHACL.nodeConformsToShape` 的可选回调语义：`callJsFunction` 独立调用默认不带，与其他「无端口具名拒绝」一致，不静默 `false`。

## 119. 第 264 轮：门户 CLI 默认绑定 Node `JsPort` 参考运行时与 `--js-library` 宿主登记

**研究结论（先于执行写入的计划，检索日 2027-01-02）**：
1. **规范侧**：W3C《SHACL JavaScript Extensions》§3.2 只规定 `sh:jsLibraryURL` 是取出脚本的 `xsd:anyURI` 字面量，**不规定处理器如何获得脚本**——获取方式是宿主决定的事。第 262–263 轮把规范面（§3 术语/Graph、§3.3.2 `$shapes`、§3.4 `SHACL.nodeConformsToShape`、§4/§5 绑定、§8.2 函数期 `$shapes` 为 `undefined`）在核心与 Node 参考运行时落地，并把脚本来源定成**宿主登记表**：`NodeJsPortOptions.libraries`（URL → 脚本文本），未登记 URL 得 `{ ok: false, code: 'library', detail: 'no script is registered for <url>' }`。
2. **竞品对照（本机 pySHACL 0.40.2）**：`pyshacl/extras/js/loader.py` 对 `sh:jsLibraryURL` 为 `http(s)` 时用 `urllib` 拉取、否则按本地文件路径 `open()` 读取；没有登记表、没有超时、没有沙箱。门户是面向用户上传形状的服务，按 URL 抓取等于给出 SSRF 与任意本地文件读取面；因此门户**拒绝**远程拉取与路径解析，只从操作者显式的命令行登记（`--js-library <url>=<path>`）装载。
3. **产品现状（第 263 轮后）**：`createNodeJsPort` 已从 `@agentix-e/cortex-playground/node` 导出，`startPlaygroundServer({ jsPort })` 与 `validation*`/`inference*` 的 `jsPort?` 透传齐备（门户单测 28 例、真实服务器 1 例），但 **`tools/playground-server.mjs` 从未绑定任何 `jsPort`**：用 CLI 启动的产品门户对上传的 `sh:js` 约束 / `sh:JSTarget` / `sh:JSRule` / `sh:JSValidator` 一律回 `… was not evaluated: no JavaScript port is bound`——门户作为产品的 SHACL-JS 面开箱不可用，第 262–263 轮的运行时只是库里的代码，没有接到产品入口上。
4. 设计取舍：
   ① **默认绑定**：CLI 启动即 `createNodeJsPort({ libraries })`（`timeoutMs` 缺省 1000 ms），不设关闭开关——门户产品应能跑自己读得懂的机制；宿主想换沙箱走 `startPlaygroundServer` 自己的代码，与本轮不改包源码一致。`libraries` 初值为空表（`Object.create(null)`）：没有登记库时，任何 `sh:jsLibraryURL` 都得到具名 `library` 拒绝，绝不静默通过。
   ② **`--js-library <url>=<path>` 可重复**：`<url>` 原样作键（与 `sh:jsLibraryURL` 字面值逐字符匹配，不做 URL 规范化），`<path>` 相对 cwd 解析、按 UTF-8 读文本；按**第一个 `=`** 切分，`<url>` 不含 `=`。
   ③ **具名拒绝**：缺 `=`、空 URL、空路径、重复 URL（`--js-library <url> is registered twice`）、读文件失败（含 `ENOENT` 原文）→ stderr 一行原因 + usage，exit 2（与既有坏参数一致）；不静默忽略。
   ④ **两条路径都有读数**：登记表是白名单——登记了却未被 shapes 引用的 URL 无害；shapes 引用未登记 URL 得核心措辞 `sh:js on I<…> was refused (library): no script is registered for <url>`。登记并引用时，`/api/validate` 回 `conforms false`、无 `failures`、`results` 含精确 `sh:JSConstraintComponent` 结果与 `sh:message` 文本。
   ⑤ **横幅**：`playground listening on …` 一行增 `js port: reference runtime (<N> library script(s))`，让操作者知道门户真的会跑脚本；`--live` 分支的 `startWithLivePage` 也传同一个 `jsPort`（与普通分支行为一致）。
   ⑥ **README 与文档**：`packages/cortex-playground/README.md` 的 CLI 段补 `--js-library` 与默认运行时；`docs/DESIGN-INGESTION-AND-PLAYGROUND.md` 新增 §69；`docs/SHACL-CONFORMANCE.md` §27 段补「门户 CLI 默认绑定」一句。README 不新增 `ts` 代码块（避免扰动 `manual:check` 的示例计数）。
   ⑦ **范围**：不改 `cortex-core`、不改 `cortex-io`、不改 `cortex-playground/src`（只改 `tools/playground-server.mjs` 及其 pytest），门户包 dist 不变、发布候选不变；不引入依赖、不发布 npm 包、读者层 DeepSeek 不变、本轮 ¥0。
5. **测试计划**（`tools/__tests__/test_playground_server.py` 新增 2 例 + 扩 1 例）：
   - ① 真 CLI + `--js-library`：登记 `https://example.test/validate.js=<tmp>/validate.js` 后 `POST /api/validate`（multipart 上传 shapes/data）→ `validation.conforms false`、无 `failures`、`results` 精确含 `sh:JSConstraintComponent` 与 `message 'age must be at least 18'`；同 shapes 未登记该库的服务器 → `failures == ['sh:js on I<https://example.test/AgeShape> was refused (library): no script is registered for https://example.test/validate.js']`、`results == []`；两处横幅分别含 `js port: reference runtime (1 library script)` 与 `(0 library scripts)`。
   - ② 坏参数：`--js-library` 缺 `=`、空 URL、空路径、重复 URL、缺文件 → 各 exit 2 且 stderr 有具名原因；`--js-library` 缺值走既有用法错误。
   - ③ 既有 `test_bad_arguments_exit_2_with_usage` 增加 `['--js-library']` 到参数表。

**步骤**：① 写本节计划（先于执行）② `tools/playground-server.mjs`（`parseArgs` 增 `--js-library`、登记表校验与读文件、`createNodeJsPort`、横幅、`startWithLivePage` 透传）③ pytest 两例 + 既有一例扩参 ④ README CLI 段、`DESIGN-INGESTION-AND-PLAYGROUND.md` §69、`SHACL-CONFORMANCE.md` 补句 ⑤ `pnpm build` + `pnpm check` ⑥ cortex-docs 回填（本节验收、追踪、SOTA、竞品附录）与两仓 Lambertyan 提交推送 + CI/告警。

**风险与决策（执行后回填，2027-01-02）**：
- **验收读数**：`tools/playground-server.mjs` 启动即 `createNodeJsPort({ libraries })`；`parseArgs` 增 `--js-library URL=PATH`（可重复，按第一个 `=` 切分），`readJsLibraries` 逐条校验（`--js-library needs URL=PATH, got <entry>`、`--js-library <url> is registered twice`、`--js-library <url>: <ENOENT 原文>`）→ 具名原因 + usage、exit 2；`libraries` 用 `Object.create(null)`（`toString` 等原型键不会被当作已登记）；`startPlaygroundServer` 与 `startWithLivePage` 两条分支都传同一个 `jsPort`；横幅增 `js port: reference runtime (<N> library script(s))`（1 个时单数）。
- **测试**：`tools/__tests__/test_playground_server.py` 新增 2 例（真 CLI + 真 socket）：① 带 `--js-library https://example.test/validate.js=<tmp>/validate.js` 时 `POST /api/validate` 回 `conforms false`、无 `failures`、`results == [{focus: 'https://example.test/alice', path: 'https://example.test/age', value: '"15"^^http://www.w3.org/2001/XMLSchema#integer', component: 'sh:JSConstraintComponent', severity: 'Violation', sourceShape: 'I<https://example.test/AgeShape>', message: 'age must be at least 18'}]`，横幅 `js port: reference runtime (1 library script)`；未登记该库时 `failures == ['sh:js on I<https://example.test/AgeShape> was refused (library): no script is registered for https://example.test/validate.js']`、`results == []`，横幅 `(0 library scripts)`；② 六种坏参数（`--js-library` 缺值走通用 usage、缺 `=`、空 URL、空路径、缺文件、重复 URL）各 exit 2 且 stderr 含具名原因；既有 `test_bad_arguments_exit_2_with_usage` 增 `['--js-library']` 与 `['--js-library', '--nope']`。pytest **4,950 passed / 54 skipped / 331 subtests**（4,948 → +2，首跑因发布候选漂移 1 failed 已重发候选后通过）。零 TS 源改动：`cortex-core` **129 文件 / 3,089 例**、`cortex-playground` **88 / 1,140**、全仓 vitest **13,370 例 / 727 文件**逐字不变。
- **门禁与基线**：`tools/playground-server.mjs` 现引用 `createNodeJsPort`，导出普查的 `cortex-playground: createNodeJsPort` 离开孤儿台账（**3,942 导出 / 2,361 有调用方 / 1,581 孤儿**（1,357 仅本文件 + 224 无引用），`playground-surface` 组 218 → 217 声明点，分组说明追加第 264 轮一句），`tools/export-census-baseline.json` 重建；`coverage:gate` **537 文件 × 4 维 / 32 豁免 / 0 ratchet**；`guard:entry` playground portable 67 文件 **935,058 B**（≤941,056 B）、core `./ontology` 63 文件 1,211,263 B 均不变；`guard:bundle` 各子路径不变（core `./ontology` 108,081 B gzip，基线 107,837 +244 允许额内）；`guard:install` 8 包 **1,731 文件 / 7,034 KiB**（7,032 → +2，README 增长）；`guard:neutrality` **6,619 文件 / 0 命中**；`guard:shacl` 五套不变；`manual:check` **12 页 / 115 例 / 97/97 / 24**；`docs:crosscheck` **84/85 over 416**；`readings:check` 31 条（10 重算 / 12 一次性 / 9 输入）；`census:check` 通过；`pnpm check` 的 pytest 段 4950 passed、其余段逐项 exit 0（vitest 全绿、coverage/census/format 全过；首跑曾因候选未重发在 `test_release_candidate` 失败，重发后通过）。发布候选重发并匹配：8 包 31 门 publishable，`cortex-playground` 243 文件 / 3,387,614 → **3,388,810 B**（`43c3e50466d2…` → `54e3556369bb…`，README 文本增长），其余七包逐字不变（core 399 / 5,488,817 B / `00f8fe025092…`，io 360 / 4,076,654 B / `1c4ecc039bdd…`）。
- **风险与决策**：① 只改 `tools/` 与其 pytest，不动任何包源码（门户 `dist` 与八个 tarball 的代码逐字不变）；② 默认绑定无开关——门户产品入口应能跑自己读得懂的机制，宿主仍可用 `startPlaygroundServer({ jsPort: 自定义 })` 替换沙箱；③ 库表用 `Object.create(null)`，并把重复登记当作坏参数拒绝（后者覆盖前者会静默改变所选脚本）；④ 库路径相对 cwd 解析（与 `--queue`/`--cards` 一致）、启动时一次读入（请求期不读文件系统）；⑤ 不改 README 的 `ts` 代码块，`manual:check` 的示例计数保持 115；⑥ 不联网抓取、不解析上传里的路径（与 pySHACL `urllib`/`open()` 相反，见 `05` 附录 TT 补记）。

## 120. 第 265 轮：`/live` 浏览器端上传→提取→卡片闭环，`prp-npa2` 字面量否定断言，反身属性复核

**研究结论（先于执行写入的计划，检索日 2027-01-02）**：
1. **`/live` 浏览器端上传→提取→卡片（浏览器轴优先）**：第 233–234 轮与第 262–264 轮把 `/live` 做成双端记忆卡片页（IndexedDB 保险库 + `/api/cards/sync` 收敛 + 浏览器端 `askKnowledge` 抽取式问答），但页面只能**手写**卡片（id/text/tags 表单），上传与提取只在**服务器静态门户**的 `/chunks`、`/qa`、`/ask` 等页面；浏览器端没有「文件→解码→卡片」路径——产品的最短闭环（把一份知识文件拖进页面、在浏览器就地提取成记忆卡片、就地提问、按需同步到服务器）缺最后一环。
   - 解码器可用性核验：`cortex-io` 的 `ingest`（42 种内建输入）无任何 `node:*` 依赖，`readChunks(fileName, bytes)`（`cortex-playground/src/chunks.ts`）已把任意格式解码为统一 `ChunkRow`（id/kind/span/text/labels/cells），且第 264 轮 live 页的 esbuild 浏览器打包已经打包 `cortex-playground` 编译产物；把 `readChunks` 加进页面脚本即可在浏览器内解码，页面 CSP 维持 `default-src 'none'; connect-src 'self'`，文件字节不离开浏览器。
   - 映射规则（产品决策）：
     ① **确定性卡片 id**：`chunk-<sourceHash 前 8 位>-<chunk 在读数中的序号（1 起）>`，落在卡片 id 闭词表 `[A-Za-z0-9][A-Za-z0-9._:-]*`；同一文件重复导入得到同一批 id（幂等替换而非重复堆积），不同文件内容不同 hash 不同。
     ② **卡片文本**：`chunk.text.trim()`（源文本，抽掉首尾空白）；空白 text 的 chunk 跳过并计数（卡片协议要求 non-blank text）。
     ③ **标签**：`['extracted', formatId, chunk.kind]`（按序去重，标签非空白且不重复）；`kind` 为闭词表 `block|turn|row|symbol`。
     ④ **上限**：一次导入最多 200 张卡片（`MAX_CHUNK_CARDS = 200`，与 `MAX_CHUNK_ROWS` 同量级），超出部分**明示**而非静默：状态行报告 `imported N of M chunks`；映射函数返回 `{ cards, total, blank, limited }`。
     ⑤ **映射放在包内**（`cortex-playground/src/chunks.ts` 新增 `chunkCards(reading, limit?)`），页面只做胶水（`File.arrayBuffer()` → `readChunks` → `chunkCards` → `vault.put` 逐张），延续「页面不自己做决定」的原则，并可在 vitest 中离线验证。
     ⑥ **未解码/被拒绝**：`reading.ok === false` 时状态行打印 `refused: <reasons>`，不写任何卡片；逐 chunk 拒绝照常计入 reading.refusals，状态行同时报告。
     ⑦ **页面 DOM**：`<form id="import-form">` + `<input id="import-file" type="file" required>` + `<button id="import" type="submit">Import file</button>` + `<p id="import-status">`；导入完成后卡片进入列表、可被 Ask 引用、可 Sync 到服务器（服务端 `POST /api/cards/sync` 的合并协议不变）。
   - 测试计划：vitest `chunks.test.ts` 增 `chunkCards` 用例（确定性 id/tags/trim、空白跳过、上限与 `limited`、拒绝读数零卡片、空 `chunks` 读数零卡片、limit ≤0）；`tools/__tests__/test_playground_live.py` 页面断言增导入表单 DOM 与导入文案；`packages/cortex-playground/test/browser/live-probe.mjs` 在真实 Chromium 中经 CDP `DOM.setFileInputFiles` 选中一份临时 Turtle/Markdown 文件，断言：导入前服务器无卡片、导入后浏览器保险库出现确定性卡片（id/text/tags 精确）、服务器仍无（未 Sync）、Ask 能回答并引用该卡片、Sync 后服务器与浏览器逐字一致；重跑并提交 `test/browser/live-run.json`（check 数增加，`--check` 与 CI 比较通过）；浏览器探针的 `checks` 保持顺序稳定。
   - 竞品对照（浏览器侧）：N3.js 2.13.12 / rdflib.js 2.4.2 仅解析 RDF 系语法（Turtle/N-Triples/TriG/N-Quads/RDF/XML/JSON-LD 子集）且需宿主自行做存储与问答；Cortex 在单页内用同一套 `cortex-io` 42 格式解码器 + 卡片保险库 + 抽取式问答 + 双端同步，零新 npm 依赖。
2. **`prp-npa2` 字面量否定属性断言（OWL 2 RL 表 5 最后一条可执行规则）**：
   - 规范原文（W3C《OWL 2 Profiles》§4.3 表 5）：`prp-npa1`: `T(?x, owl:sourceIndividual, ?i1) ∧ T(?x, owl:assertionProperty, ?p) ∧ T(?x, owl:targetIndividual, ?i2) ∧ T(?i1, ?p, ?i2) → false`；`prp-npa2`: `T(?x, owl:sourceIndividual, ?i) ∧ T(?x, owl:assertionProperty, ?p) ∧ T(?x, owl:targetValue, ?lt) ∧ T(?i, ?p, ?lt) → false`（`?lt` 为字面量项）。
   - 竞品实现对照：owlrl（RDFLib/OWL-RL `OWLRL.py`，本轮抓取源码核对）在 `t == OWL.sourceIndividual` 分支里同时遍历 `owl:targetIndividual` 与 `owl:targetValue`，命中 `(i1, p1, i2) in self.graph` 即 `add_error("Negative (datatype) property assertion violated …")`；Protégé/HermiT/Pellet 以 DL 语义判 `NegativeDataPropertyAssertion`；Jena/RDF4J 只在三元组/规则层。Cortex 第 242–243 轮已做对象型否定断言（`prp-npa1`），字面量型此前整体留 `ignored`——本轮补齐到 **表 5 19/20 可执行规则**（`prp-ap` 为平凡规则）。
   - 数据模型设计：
     ① 文档层 `individuals[].literalFacts?: [{ property, value, datatype?, language? }]`（`value` 为字符串，允许空串；`datatype`/`language` 可选非空白、不可同时出现）；`negativeLiteralAssertions?: [{ source, property, value, datatype?, language? }]`；两者 `property` 必须为已声明**数据属性**，`source` 必须为已声明个体。拒绝报文沿用 `reasonOntology needs …` 具名措辞。
     ② 字面量项身份按 RDF 1.1 项相等：词法 + 数据类别（缺省 `xsd:string`，带 `language` 时 `rdf:langString`，语言标记小写比较）+ 语言标记；输出用规范串 `"lex"` / `"lex"@lang` / `"lex"^^<datatype>`（`"`/`\`/换行/回车/制表按 N-Triples 转义）。
     ③ 推理闭包：字面量事实按 `sameAs` 组根聚合，随 `prp-spo1` 沿 `subPropertyOf`（数据属性）传递；`prp-dom` 把数据属性 domain 类型推给主体（`prp-rng` 因字面量不是个体而不产生类型，写入文档）；不参与对象属性的链/逆/对称/传递/函数性规则；同一组每次迭代重建，随派生等式增长并进入类型闭包（故可触发不相交/基数等既有检查）。
     ④ 检测：在最终闭包上，对每条 `negativeLiteralAssertions` 取 `source` 的 `sameAs` 组根，若组内任一成员的字面量事实（含 `subPropertyOf` 传递后的）在 `(property, 规范字面量)` 上命中 → 输出 `literalViolations: [{ source: 组根, property, literal }]`，去重排序；不命中不报告。输出另增 `negativeLiteralAssertions: [{ source, property, literal }]`（声明去重排序后的读数）。
     ⑤ 个体读数增可选 `literalFacts` 与其推导成员 `inferredLiteralFacts`（恒等/传递/合并所得），空时缺省（不扰动既有断言）。
     ⑥ 视图：摘要增 `literal facts`、`literal violations` 指标，`contradicted` 徽标纳入 `literalViolations`；个体行增 `pg-literal-facts` / `pg-inferred-literal-facts`；新增 `pg-literal-violation` 行与 `pg-negative-literal-assertions` 行，全部 `escapeHtml`。
     ⑦ 导入层：字面量三元组（`objectKind === 'literal'`）当且仅当谓词为存活数据属性、主体为具名非实体资源时成为 `literalFacts` 并计已读（其余留 `ignored`）；`owl:NegativePropertyAssertion` 节点带 `owl:targetValue`（字面量）且无 `owl:targetIndividual`、属性为存活数据属性、源为具名非实体资源时成为 `negativeLiteralAssertions`、声明源个体并计四条结构三元组已读；同时带两种 target、属性类别不匹配、字面量预期处的非字面量、实体端等留 `ignored`。
   - 测试计划：vitest `reasoning.test.ts` 增 `prp-npa2` 用例（直接命中、经 `sameAs` 合并命中、经 `subPropertyOf` 命中、缺省字符串与类型化字面量区分、语言标记大小写等价、不命中不报告、`prp-dom` 引发的冲突/类型、重复去重排序、每一条拒绝报文）：`ontology-source.test.ts` 增导入用例（`literalFacts` 读入并消费三元组、非数据属性/未声明/实体主体留 `ignored`、npa2 节点读入与 `ignored` 分支）；`reasoning-view.test.ts` 与 `portal` 渲染断言；既有 `prp-npa1`/ignored 计数若变动逐条核对。
3. **反身属性复核（`owl:ReflexiveProperty`）**：W3C《OWL 2 Profiles》（2009 草稿 §4.2.5 原文）：「OWL 2 RL axioms about property expressions are as in the structural specification …, the only differences being that … the use of reflexive properties is disallowed.」`ObjectPropertyAxiom` 列表只含 `InverseFunctionalObjectProperty`、`IrreflexiveObjectProperty`、`SymmetricObjectProperty`、`AsymmetricObjectProperty`、`TransitiveObjectProperty` 等，**没有** `ReflexiveObjectProperty`；表 5 也无对应规则。核验结论：文档层不新增 `reflexive` 标志（无规则可执行、且属 RL 之外构件），导入层把 `rdf:type owl:ReflexiveProperty` 留在 `ignored`（不静默读成特性、不污染 `droppedProperties`）；本轮增测试锁定「`owl:ReflexiveProperty` 留在 `ignored`、该属性其余语义照常工作」与导入计数，并在 README/设计文档写明依据（不再作为未提供能力，而是 RL 轮廓外构件）。
4. **范围与风险**：不改 `cortex-core`、不改 `cortex-io`（42/21 覆盖不变）、零新依赖、零付费（本轮 ¥0）、读者层 DeepSeek 不变、不发布 npm 包；`cortex-playground` 源码变 → 重跑 `pnpm build`、覆盖率门（新代码每文件四维 ≥95%）、导出普查基线重建（新导出需在基线登记或接入调用方）、发布候选重发并同步读数；markdown 只追加不改写表格。

**步骤**：① 写本节计划（先于执行）② 并行实现 A：`chunks.ts` `chunkCards` + vitest；B：`reasoning.ts` 字面量事实与 `prp-npa2`、`ontology-source.ts` 导入、`portal.ts`/`reasoning-view.ts` 视图、`ontology-source.ts` 反身属性复核测试 ③ 视图/页面渲染测试与既有断言复核 ④ `/live` 页面 `tools/playground-live.mjs` 导入表单 + `test_playground_live.py` + `live-probe.mjs` 扩展与 `live-run.json` 重跑 ⑤ 英文文档（`packages/cortex-playground/README.md`、`docs/DESIGN-INGESTION-AND-PLAYGROUND.md` §70、`docs/ONTOLOGY-KERNEL.md`? 不涉及 core，写 playground 文档即可）⑥ `pnpm build` + 覆盖率/导出普查/发布候选 + `pnpm check` ⑦ cortex-docs 回填（本节验收、追踪、SOTA、竞品附录）与两仓 Lambertyan 提交推送 + CI/告警。

**风险与决策（执行后回填，2027-01-02）**：
- **验收读数（A：`/live` 浏览器闭环）**：`tools/playground-live.mjs` 新增 `<form id="import-form">`（`#import-file`、`#import`、`#import-status`）；脚本 `File.arrayBuffer()` → `readChunks(fileName, bytes)` → `chunkCards(reading)` → 逐张 `vault.put({ id, text, tags })`，状态行 `imported N of M chunks`（附 `, K blank skipped` / `, R refused` / `, limited to L cards`），拒绝读数打印 `refused: <reasons>` 且零写入；`chunkCards` 在 `chunks.ts` 包内（id `chunk-<sourceHash 前 8 位字母数字>-<1 起序号>`、`text.trim()`、标签 `['extracted', formatId, kind]`、`MAX_CHUNK_CARDS = 200`、`blank`/`limited`），对应 vitest `chunks.test.ts` 4 例；CSP 不变（`default-src 'none'; connect-src 'self'`、脚本 SHA-256 钉住），内联脚本 146,407 → **432,398 B**（引入 42 格式解码器闭包；页面 442,078 B），文件字节不出浏览器；`tools/__tests__/test_playground_live.py` 3 例通过（断言 4 个新 DOM id 与 `Import file` 文案）。
- **验收读数（B：`prp-npa2`）**：`reasoning.ts` 支持 `individuals[].literalFacts` 与 `negativeLiteralAssertions`，RDF 1.1 项相等（词法 + 数据类别缺省 `xsd:string`/带语言 `rdf:langString` + 小写语言标记），规范串 `"lex"` / `"lex"@lang` / `"lex"^^<datatype>` 按 N-Triples 转义；闭包按 `sameAs` 组根聚合 + 数据属性 `subPropertyOf` + `prp-dom` 类型主体（`prp-rng` 不产类型，不参与对象链/逆/对称/传递/特性）；命中输出 `literalViolations: [{ source: 组根, property, literal }]`（去重排序），声明回声 `negativeLiteralAssertions`（保留声明源、按 source→property→literal 排序），个体读数增 `literalFacts` 与 `inferredLiteralFacts`；所有拒绝沿用 `reasonOntology needs …` 具名措辞（14 条报文在 `reasoning.test.ts` 逐一断言）。`ontology-source.ts` 导入：存活数据属性 + 具名非实体主体的字面量三元组入 `literalFacts` 并计已读；`owl:NegativePropertyAssertion` 的 `owl:targetIndividual`（对象）与 `owl:targetValue`（字面量）互斥分流、四条结构三元组计已读、声明源个体，错配/双 target/缺件/实体端留 `ignored`。`reasoning-view.ts` 增 `literal facts`（个体行字面量条目总数）、`literal violations`、`negative literal assertions` 指标与 `contradicted` 纳入；`portal.ts` 增 `pg-literal-facts`/`pg-inferred-literal-facts`/`pg-literal-violation`/`pg-negative-literal-assertion` 渲染与转义。
- **验收读数（C：反身属性）**：`owl:ReflexiveProperty` 留在 `ignored`（即使属性已声明为对象属性）、文档不增 `reflexive` 字段、序列化不含 `reflexive`，由 `ontology-source.test.ts` 用例锁定；依据写入 README 与设计文档（W3C Profiles §4.2.5 禁用、Table 5 无规则）。
- **测试**：`chunks.test.ts` 12 例（4 新）、`reasoning.test.ts` 86 例（3 新）、`ontology-source.test.ts` 41 例（5 新，既有「maps a property chain list…」因 `ex:name "Alice"` 现读为字面量事实 `ignored 1→0` 更新）、`reasoning-view.test.ts` 23 例（1 新，含 `literal facts` 指标）；`cortex-playground` **88 文件 / 1,153 例**（1,140 → +13）、`cortex-core` **129 / 3,089**、全仓 vitest **13,383 例 / 727 文件**；覆盖率：`reasoning.ts` 100/100/100/100，`playground` 每文件四维 ≥95；`coverage:gate` **537 文件 × 4 维 / 32 豁免 / 0 ratchet**。浏览器探针 `live-probe.mjs` 经 CDP `DOM.setFileInputFiles` 选入临时 Turtle，14/14 checks（原 10 → +4：确定性卡片与状态行、服务器未变、导入卡被 Ask 引用、Sync 后两端口径一致），`live-run.json` 提交 `built.scriptBytes` 432,398、`persistsAcrossRestart: true`、`converged: true`，`--check` 通过。pytest **4,950 passed / 54 skipped / 331 subtests** 不变。
- **门禁与基线**：`tools/entry-guard.mjs` 的 playground portable 入口从 935,058 增至 **964,095 B**（67 文件，941.5 KiB；按 1.08 余量 941.5 × 1.08 = 1016.8 KiB 将预算 919 → **1016 KiB** 并补第 265 轮说明）；`guard:entry` core `./ontology` 63 文件 1,211,263 B；`guard:bundle` core `./ontology` 108,081 B gzip（基线 107,837，+244 允许额内）、observability 2,973 B +0；`guard:install` 8 包 1,731 文件 / **7,050 KiB**（7,034 → +16，README 增长）；`guard:neutrality` 6,619 文件 / 0 命中；`guard:shacl` 五套读数不变（core12 284、rules 49 等）；`manual:check` 12 页 / 115 例 / 97/97 / 24；`docs:crosscheck` 84/85 over 416；导出普查 **3,948 导出 / 2,364 有调用方 / 1,584 孤儿**（1,359 仅本文件 + 225 无引用），`playground-surface` 217 → **220** 声明点（`chunkCards`/`MAX_CHUNK_CARDS`/`ChunkCardDrafts` 入组，分组说明追加第 265 轮一句），基线重建且 `census:check` 通过；`readings:check` 31 条（10/12/9）；`ledger:check`、`registration:check`、`token:check`、`acceptance:check` 全过；`pnpm check` 各段 exit 0。发布候选重发并匹配：8 包 31 门 publishable，`cortex-playground` 243 文件 / 3,388,810 → **3,472,234 B**（`54e3556369bb…` → `d15754a7c1b2…`，README 与 dist 增长），其余七包逐字不变（core 399 / 5,488,817 B / `00f8fe025092…`、io 360 / 4,076,654 B / `1c4ecc039bdd…`）。
- **风险与决策**：① 映射规则全放在 `chunks.ts`（`chunkCards`），页面仅胶水——与「页面不做决定」原则一致，可在 vitest 离线验证；② 上限 200 与空白跳过都**明示**而非静默（`limited`/`blank` 进状态行与返回对象）；③ 引入 42 格式解码器令 `/live` 脚本从 146 KB 增至 432 KB（gzip 后仍小），换来任意内建格式离线提取、零新 npm 依赖、字节不出浏览器；④ 字面量闭环只在数据属性侧——`prp-npa2` 与 `prp-spo1`/`prp-dom` 联动，不进入对象属性链/逆/对称/传递/特性，`prp-rng` 不产类型；⑤ 声明回声 `negativeLiteralAssertions` 保留**声明的**源 id（读数忠实于输入），`literalViolations` 报告 `sameAs` 组根（可定位冲突组）——两者语义分工在测试中固定；⑥ `literal facts` 指标按个体行条目总数计数（含 `sameAs` 组内每个个体的展开行），与页面打印一致；⑦ `owl:ReflexiveProperty` 属 OWL 2 RL 轮廓外构件，不新增标志、留 `ignored`，避免「未实现口径」；⑧ 不发布 npm 包、不改 `cortex-core`/`cortex-io`（42/21 不变）、零新依赖、本轮 ¥0。

## 121. 第 266 轮：issue #9 落地——主动式记忆层与会话连续性（C1–C9）

**为什么此前一直没开始（自我审查结论）**：issue #9（`[P1] Proactive memory profile and session continuity for Cortex`，2027-01-01 开）自带完整的任务包 C1–C9 与规格文档（`proposals/proactive-agent-memory-layer/Cortex主动式Agent记忆层设计优化和实现推进计划.md`，659 行），但第 233–265 轮把预算全部投入了产品成熟度轴（门户、`/live`、OWL 2 RL Table 5、SHACL-JS），把 issue 当作「文档已给、后置」的事项一直顺延，没有建立「issue 即任务清单」的派发纪律。这是流程缺陷，不是能力缺口：规格的每条签名、错误码、表名与验收都在文档里，本轮直接按 C1–C9 全量实施，并把 issue #9 关闭。

**边界（不越界、不改默认路径）**：`cortex-core/src/{proactive,session}/` 零 I/O（无 `node:*`、无 `process.env`、无 `Date.now`/`Date`/`Math.random`）；不新增检索器（复用 `admitTurns`/`selectSessionBudget`/`selectTurnsWithinBudget`/`search`）；默认路径零改动（不传 `proactive`/`session` 时不建表、不读写）；不调用模型；不解析锁文件或引用包管理器；零新 npm 依赖；不发布 npm 包；本轮 ¥0。

**任务包（按规格 §4.1–§4.9 逐条）**
- **C1 类型**：`cortex-core/src/proactive/types.ts`（`ProactiveIntentionStatus`/`ProactiveSilenceReason` 闭集、`OpenLoop`/`ProactiveObservation`/`SpokenEntry`/`ProactiveDecision`、5 个 schema 字符串（3 个带 provider 前缀的 `proactive.*` 串 + `cortex.session.summary/1` + `cortex.skill.provenance/1`）、六张表名常量）与 `cortex-core/src/session/types.ts`（`SessionSummary`/`SessionScope`/`SessionWindow`/`SkillProvenance` 含可选 `environmentKey`、`SessionScopeError`、`isEnvironmentKey`）。
- **C2 纯算法**：`lifecycle.ts`（`transition`/`transitionOutcome`、`initialState`、`isTerminal`、`LIFECYCLE_EVENTS`；非法转移保持原状态并给出原因）、`decision.ts`（`decideProactive` 按 `switch-off → no-open-loop → expired → not-due → already-spoken → low-overlap → low-confidence → speak` 顺序判定）。
- **C3 门控与摘要/范围**：`gate.ts`（`resolveProactiveSwitch` 四层优先级与十种环境拼写、非法抛 `ProactiveConfigError`；`proactiveOverlap`/`scoreOverlap`）、`session/session-summary.ts`（`summarizeSession` 抽取式确定性、digest 可由轮次复算、≤ `summaryChars`、超长截断保留首尾与承诺句）、`session/session-scope.ts`（`scopeFilter`/`scopeDegrade`，`cross-session` 缺 `owner`/`deviceId` 降级并标注）。
- **C4 存储适配**：`cortex-memory/src/proactive/{open-loop-store,observation-log,spoken-ledger}.ts` 与 `src/session/session-registry.ts`；`ProactiveStoreError`/`SessionStoreError`；`ensureTables` 显式建表（写 schema 标记），未建表时读写抛封闭错误；去重、幂等、按 digest 合并、按 owner/updatedAt 排序。
- **C5 记忆视图**：`proactive-memory.ts`（`consult`/`speak`/`resolve`/`addOpenLoop`/`census`，回显抑制、write-behind、关闭态零读写、`speak` 提升经 `admitTurns`）、`session-provider.ts`（与 `CortexSessionProvider` 同形入口）。
- **C6 会话连续性**：`session-window.ts`（`ingest` ordinal 严格递增与冲突拒绝、窗口压缩写摘要、`context` 预算、`beforeTurn`）、`cross-session.ts`（`recall` 三种 scope + 降级、`carryOver`）。
- **C7 技能 provenance 与面板**：`skill-provenance.ts`（`rememberArtifact` 的 `environmentKey` 形态校验 `/^[0-9a-f]{64}$/` 与两态、`recordSkillOutcome`、`skillTraces`、`artifacts({ skillId?, environmentKey? })`）、`cortex-playground/src/session-view.ts`（只读会话/主动式视图，缺数据降级，不引入决策逻辑）；`docs/` 英文两节（`docs/DESIGN-PROACTIVE-MEMORY.md` 新增）。
- **C8 评估臂**：`cortex-eval/src/proactive/{arms,verdict,stats,run}.ts`（off/on 两臂、六类判定、精确 McNemar/Wilson/Cohen κ、确定性结果）、`src/session/arms.ts` 与 `adapters/{locomo,longmemeval,membench,memorybench,memoryagentbench,beam}.ts`（只做格式转换与指标，答题由注入的 `answerer` 端口提供）。
- **C9 注册**：`cortex-eval/src/e2e-registry.json`（`cortex.e2e.registry/1`）+ `tools/audit-e2e-registry.mjs` + 单测覆盖矩阵。

**测试与门禁**：vitest 新文件每文件四维 ≥95%（`coverage:gate` 不得新增豁免）；导出普查基线重建并追加分组说明；`guard:entry`/`guard:bundle`/`guard:install` 读数变化按规则重算并记录；`docs:crosscheck`/`ledger:check`/`tasks` 按提示更新；发布候选不重发（不发布 npm 包；源码变化会更新候选 JSON，按 `release-candidate --emit` 重发并同步读数）；两仓 Lambertyan 提交推送、CI 全绿、#9 关闭且无新告警。

**风险与决策**：① `cortex-memory` 既有分层摘要类型 `SessionSummary`（`layers.ts`）与 core 新增 `SessionSummary` 同名——memory 包根保留既有导出，新类型只在 core 与 memory 内部以别名使用，避免破坏既有公共 API；② 写入观测与决策的顺序按规格 write-behind（先写当前观测、读时排除同摘要、决策后再提升）；③ `skill.provenance` 同表以 `outcome:` 前缀键存结果，不加表；④ `cortex-core` 仅追加导出，默认路径不变。

**执行后回填（2027-01-02）**

- **验收读数（C1–C3 core）**：`cortex-core/src/proactive/{types,digest,lifecycle,gate,decision}.ts` 与 `src/session/{types,session-summary,session-scope}.ts` 全部落盘（8 个新源文件），包根 `src/index.ts` 以内联导出语句追加（4 个嵌套 barrel 文件因 0/0 不可豁免而折叠回包根）。闭集与 5 个 schema 串、6 张表名、`ProactiveConfigError`/`SessionScopeError`、四层开关与十种拼写、`decideProactive` 八级级联、`summarizeSession` 摘要（digest 可复算、≤`summaryChars`、超长保留首尾与承诺句）、`scopeFilter`/`scopeDegrade` 均与 §121 计划逐条一致；`proactive-boundary.test.ts` 扫描新模块源码拒绝 `node:*`/`process.env`/`Date.now`/`Math.random`；`normalizeSessionId` 归一化 sessionId（trim 后拒绝空白、邮箱形态与凭据形态，接入 session/proactive 存储边界与视图入口，测试覆盖各拒绝族）。实现期修正：删除不可达分支（`normalizeWords` 后无空串、`promises` 已去重故 `middle.includes` 不可达、`opening` 恒非空），`firstId`/`scored[0]`/`overlapping[0]` 改用已建立非空的断言而非 `?.`/`??`，测试补足中间承诺句装填、承诺句重复首尾句、超预算承诺句跳过、乱序时间戳、重复词跨 target 等分支。
- **验收读数（C4–C6 memory）**：`cortex-memory/src/proactive/{errors,table,open-loop-store,observation-log,spoken-ledger,proactive-store,proactive-memory,session-provider}.ts` 与 `src/session/{errors,session-registry,turns,session-window,cross-session,skill-provenance}.ts` 共 14 个新源文件，包根内联导出。open-loop 按 `(sessionId, digest)` 去重、targets 保序并集、`dueAt` 取较早（两值皆缺则不写键、仅旧值有则保留）、终态重开；observation 按 digest 去重与窗口裁剪（窗口内保留边界行）；spoken 键为 `(sessionId, intentionId, observationDigest)`；proactive-memory 关闭态零读写、`speak` 走 `admitTurns`、回显抑制；session-window ordinal 严格递增与具名冲突、超 `recentTurns` 压缩写摘要、`context` 走 `selectTurnsWithinBudget`、`beforeTurn`；cross-session 三 scope 与缺 `owner`/`deviceId` 降级；skill-provenance `environmentKey` 64 位小写 hex 校验与按 skill/环境过滤、outcome 行不被 `artifacts` 返回。
- **验收读数（C7 playground 与文档）**：`cortex-playground/src/session-view.ts` 只读面板四组件（`sessionListComponent`/`sessionSummaryComponent`/`proactiveStateComponent`/`sessionViewComponent`），闭合状态计数、`safeId`/`safeDigest`、`degraded` 徽标、evidence 指标（turns/sessions/top score）；`docs/DESIGN-PROACTIVE-MEMORY.md` 新增（英文，含 `dueAt` 作为开放契约问题的记录与未跑公开基准声明）；四包 README 各增一段英文（core/memory/playground/eval），不新增 `ts` 代码块（`manual:check` 115 例不变）。
- **验收读数（C8 eval）**：`cortex-eval/src/proactive/{verdict,stats,arms,run}.ts`、`src/session/arms.ts`、`src/adapters/{common,locomo,longmemeval,membench,memorybench,memoryagentbench,beam}.ts`；六类判定、精确 McNemar/Wilson/Cohen κ、off/on 两臂与三会话臂、`parseProactiveDataset` 具名错误（17 条逐条断言）、`runProactiveEvaluation` 报表（arm 汇总 + per-case + 两次 pairing）、确定性序列化（2 空格 + 结尾换行）、六个适配器只做格式转换与指标、答题由注入的 `answerer` 端口提供。
- **验收读数（C9 注册）**：`cortex-eval/src/e2e-registry.json`（`cortex.e2e.registry/1`，22 条：L0 8 / L1 2 / L2 6 / L3 1 / L4 2 / L5 3）+ `tools/audit-e2e-registry.mjs`（schema、唯一 id、每层至少一条、命令形如 `pnpm --filter @agentix-e/<pkg> exec vitest run <file>` 且包目录与测试文件存在；12 类非法注册表各有具名消息与 exit 1）。
- **测试**：新增 20 个测试文件（core 8 / memory 8 / eval 3 / playground 1）；`cortex-core` **137 文件 / 3,164 例**、`cortex-memory` **197 / 2,724**、`cortex-eval` **201 / 4,711**、`cortex-playground` **89 / 1,166**；新源文件四维均 100%（`coverage:gate` **572 文件 × 4 维 / 32 豁免 / 0 ratchet**，嵌套 barrel 折叠而未新增豁免）。
- **门禁与基线**：导出普查新增 `proactive-continuity-api` 分组并重建基线 **4,145 导出 / 2,446 有调用方 / 1,699 孤儿（1,445 本文件 + 254 无引用）/ 37 组**；`bundle-guard` 重建 core 基线（根 barrel 62,943 → **66,245 B** gzip，+3,302 / +5.25%；`./ontology` 107,837 → 108,081，+244），并在 `tools/bundle-guard.mjs` 记录第十二次移动的理由；`entry-guard` memory 入口预算 1,643 → **1,786 KiB**（83 文件 / 1,695,520 B）、playground 68 文件 / 971,300 B（≤1,016 KiB）、core `./ontology` 63 文件 / 1,211,263 B；`install-smoke` 8 包 **1,836 文件 / 7,176 KiB**；`manual:check` 12 页 / 115 例 / 97/97 / 24；`docs:crosscheck` 84/85 over 417；发布候选重发并匹配：**core 423 文件 / 5,600,399 B / `363a448a4c57…`**、**eval 390 / 8,007,100 / `f01115a15fe9…`**、**memory 258 / 4,390,454 / `1987af2497de…`**、**playground 246 / 3,495,149 / `0217979a839e…`**，otel/storage/ai/io 逐字不变。
- **风险与决策**：① 不发布 npm 包、不调用模型、零新依赖、本轮 ¥0；② 公开基准（LoCoMo/LongMemEval/MemBench/MemoryBench/MemoryAgentBench/BEAM）只完成适配器与夹具测试，未联网下载数据跑分（诚实边界）；③ `dueAt` 语义按 issue 原文（`now >= dueAt` 判 `expired`）并在设计文档记为开放契约问题；④ 记忆包既有 `SessionSummary`（layers）与新 core 类型同名，包根保留旧导出，新类型仅在 core 与 memory 内部使用；⑤ 四个嵌套 `index.ts` 折叠进包根而非申请豁免（新文件不得入 exempt）；⑥ issue #9 的三个 provider 边界 schema 串带消费方前缀，与 `guard:neutrality` 词典冲突——在 `tools/ontology-neutrality.mjs` 对三个精确契约串做片段拼装遮蔽（裸词仍命中，自测双断言），并在 `04` 附带说明记录；⑦ 能力账本声明：`DEFAULT_OVERLAP_THRESHOLD`/`transition` 入 `proactive-continuity-contract-exports` 边界组，`CortexSessionProvider` 因新 provider 引用离开 `competitor-bridge` 组，`pnpm ledger:write` 重生成账本。

## 122. 第 267 轮：`dueAt` 裁决（方案 A）+ RDF/XML 冒号 QName 修复 + 门户主动式回放页

**研究结论（先于实现）**
- **主动式助手的「何时开口」是当前热点且缺统一基准**：Meta 等 2026 的 **ProPerMem** 基准（egocentric video + 约 618K token 的一年期个人记忆 + 人工校验触发窗口）把「该说时只说一次、其余时间保持静默」作为协议计分，指出主要失败在时机而非内容；《**The Price of Scale in Proactive Memory Recall**》（2026）把「存储越大越容易误触发」证明为多重检验问题（阈值需随 N 调整）。本轮据此把「阈值调参」作为门户一等交互：把 `decideProactive` 的八级级联按步骤回放、逐级显示消除原因与 `byReason` 计数，使阈值与重叠门控的效果可在一个无脚本页面里被直接观察，而不是只读最终结果。
- **门户交互对照**：Jena `riot --output`、pySHACL CLI、RDFShape/SHACL Playground、TopBraid 等要么只给「输入→输出」批处理结果，要么把判定藏在服务端；没有把主动式契约的「开关→无开环→过期→未到点→已说→低重叠→低置信→开口」级联按步骤展开并给出每一级消除原因的面板。Cortex 以 `GET /proactive` 表单 + `POST /proactive` 结果页补齐，零脚本、零存储、零模型。
- **RDF/XML 对照**：W3C RDF 1.1 XML Syntax §Identifiers 规定 QName 展开为命名空间 + local name；Jena `SplitIRI` 对 XML 名字的分割在最后 `#` / `/` / `:` 处（urn 等不透明 IRI 靠冒号）。本仓原实现只试 `#` / `/`，导致 `urn:ex:p` 类谓词被具名拒绝（W3C 套件 8 例）。按 Jena 规则改为从后向前寻找「后缀为 XML NCName」的最后一个分隔符。
- **`dueAt` 开放契约问题的裁决（方案 A）**：用户裁决方案 A——**`dueAt` 仅作 TTL（过期作废）戳，提醒时点由宿主调度**，零契约变更；宿主若写 `dueAt` 必须自行 `transition(loop,'expire',now)` 落库（`consult` 纯判定不写状态，`carryOver` 只按 open/armed 继承），提醒场景则不写 `dueAt` 并由宿主在到点时调用 `consult`。

**执行后回填（2027-01-02）**
- **验收读数（`dueAt` 方案 A）**：`cortex/docs/DESIGN-PROACTIVE-MEMORY.md` Boundaries 段改写为裁决记录（`dueAt` 仍是 TTL 戳：`now >= dueAt` 判 `expired`、未来 `dueAt` 判 `not-due`、带 `dueAt` 的开环永不被提升；提醒由宿主调度；宿主用 TTL 时必须自行 expire 并说明 `consult` 不写状态、`carryOver` 只继承 open/armed；本轮无公开字段/状态/schema 串变化）；`cortex/docs/DESIGN-INGESTION-AND-PLAYGROUND.md` §72 同步记录。
- **验收读数（`cortex-io` RDF/XML 冒号 QName）**：`packages/cortex-io/src/export/formats/rdfxml.ts` 的 `qname` 改为从后向前扫描 `#` / `/` / `:`，取第一个后缀为 NCName 的分隔符作为命名空间边界（`urn:ex:p` → 命名空间 `urn:ex:` + local `p`，生成前缀 `ns1`）；无合法分割（空格、首位数字、尾随分隔符如 `urn:ex:`）仍具名拒绝；测试改「`urn:thing` 被拒」为「`http://example.org/1name` 与 `urn:ex:` 被拒 + `urn:ex:p` 精确输出」；W3C RDF 1.1 套件重跑：解码 **993/993**，导出往返 **2,452 → 2,460/2,484**（RDF/XML **387 → 395/414**，拒绝 27→19：18 例 XML 1.0 C0 控制字符字面量 + 1 例空图被门户按上传拒绝），0 失败；`cortex-docs/evidence/w3c-rdf-suite.json` 重写；`tools/__tests__/test_w3c_rdf.py` 断言更新（`>= 395`、`refused == 19`）；`packages/cortex-io/README.md` 与 `docs/DESIGN-CORTEX-IO.md` 同步。
- **验收读数（门户主动式回放）**：新增 `packages/cortex-playground/src/proactive-replay.ts`（`replayProactive`：按脚本逐步调 `decideProactive`，`speak` 时写 spoken 账本条目并对胜出意图应用 `speak` 转移，后续步骤见到与真实存储一致的账本与状态；`switch` 恒开、循环不带 `dueAt`，故 `switch-off`/`expired`/`not-due`/`already-spoken` 不可达但计数仍展示）；`portal.ts` 新增 `renderProactiveReplayFormPage` 与 `renderProactiveReplayPage`（逐步骤行：状态/原因/意图/分数/digest 前 8 位 + 七因计数）；`node/server.ts` 新增 `GET/POST /proactive` 与具名 400（空开环列表、空观测列表、阈值超出 [0,1]、session id 被 `normalizeSessionId` 拒绝）；`studio.ts` 导航加入链接；`index.ts` 导出 `replayProactive` 与两渲染器。
- **测试**：新增 `proactive-replay.test.ts`（4 例）与 `proactive-replay-routes.test.ts`（5 例）；`cortex-playground` **91 文件 / 1,175 例**（+2 / +9）；`proactive-replay.ts` 四维 100%；`cortex-io` 77 文件 / 1,123 例（断言更新，不增文件）；全仓其余包不变。
- **门禁与基线**：导出普查重建 **4,151 导出 / 2,451 有调用方 / 1,700 孤儿（1,446 本文件 + 254 无引用）/ 37 组**（+6 导出，其中 `ProactiveReplayInput` 记入 `proactive-continuity-api` 并写入第 267 轮说明）；能力账本 `transition` 因门户调用离开 `proactive-continuity-contract-exports` 边界组（边界 69 → 68），`pnpm ledger:write` 重生成；`entry-guard` 全持有；`bundle-guard` 各包 +0；`install-smoke` **8 包 / 1,839 文件 / 7,186 KiB**（playground 249 文件 / 790 KiB）；发布候选重发并匹配：**`cortex-io` 360 文件 / 4,079,022 B / `40d046142f70…`**、**`cortex-playground` 249 文件 / 3,527,829 B / `d4e85a741a51…`**，其余六包逐字不变；`pnpm check` 全绿（见 04 §236.467）。
- **风险与决策**：① 不发布 npm 包、不调用模型、零新依赖、本轮 ¥0；② `already-spoken`/`expired` 等在回放中不可达属有意设计（回放不带时钟且开口即转移），页面仍显示七因计数以免隐藏零值；③ 空图上传仍按 `empty` 拒绝（既有契约），W3C 剩余 19 例 RDF/XML 拒绝中 18 例为 XML 1.0 不可承载的 C0 控制字符，属标准边界而非实现缺口；④ W3C 证据与候选 JSON 同目录变更须先推送 cortex-docs 再推 cortex，避免 Verify 竞态。

## 123. 第 268 轮：SPARQL 查询结果语料四竞品对照 + 门户会话与主动式面板 `/sessions`

**研究结论（先于实现）**

- **W3C SPARQL 查询结果语料是 `cortex-io` 尚未被四竞品对照覆盖的第三块外部依据**。`w3c/rdf-tests` 的 `sparql/` 目录自带 **527 份结果文档**（`srx` 465、`srj` 55、`csv` 4、`tsv` 3），全部是正例（套件把结果文档本身作为期望产物），其中 20 份带 RDF 1.2 triple term 或 `its:dir` 定向语言标签。`cortex-io` 已有 `sparql-srx`/`sparql-srj`/`sparql-csv`/`sparql-tsv` 四个解码器（21 个导出格式中的 4 个），此前只有「能解码」的自证，没有与 Jena/RDF4J/rdflib 的逐份对照读数。本轮把 `tools/competitor-acceptance.py` 扩成四段（`rdf`、`sparqlResults`、`shacl`），每个 oracle 用自己的原生结果解析器逐份判「接受 / 拒绝」：Jena 6.4.0 `ResultSetMgr.read(InputStream, ResultSetLang)`（`RS_XML/RS_JSON/RS_CSV/RS_TSV`）带 `readBoolean` 回退；RDF4J 5.3.3 `QueryResultIO.getParserFormatForFileName` + `createTupleParser`/`createBooleanParser`（`RioResultsOracle.java`）；rdflib 7.6.0 `rdflib.query.Result.parse(handle, format=...)`（`srx→xml`、`srj→json`），SELECT 结果消费到末尾。
- **竞品读数（已写入 `cortex-docs/evidence/competitor-acceptance.json`）**：**cortex 527/527 全接受**（srx 465、srj 55、csv 4、tsv 3）；**Jena 527/527**（含全部 20 份 RDF 1.2 文档）；**RDF4J 523/527**（拒绝 4 份 `sparql12` srj 中的 `its:dir`：`eval-triple-terms/…` 之外的 `triple-on-str-literals.srj`、`lang-basedir/concat.srj`、`lang-basedir/langdir-literal.srj`、`lang-basedir/strlangdir.srj`，报 `Unexpected field name: its:dir`）；**rdflib 507/527**（srx 463、srj 37；拒绝 18 份 JSON + 2 份 XML 的 triple term，报 `unknown binding type <Element {…sparql-results#}triple>`）。这组读数给 `cortex-io` 的 SPARQL 结果解码器提供了「与最完整实现同档」的外部依据，也说明 RDF 1.2 结果是当前竞品分歧点。
- **证据可复现性缺陷的根因**：rdflib 异常文本内嵌 lxml 元素地址 `at 0x…`，每次运行都变，`test_live_competitor_run` 因两处 sample detail 的地址不同而失败。修法是 `describe_error(error)` 归一化（正则去掉 ` at 0x[0-9a-fA-F]+` 再截断 200），判据与计数不变，证据逐字可复现；并在提交证据的测试里断言 sample detail 不含 ` at 0x`。
- **门户缺「会话与主动式面板」**：`cortex-playground/src/session-view.ts` 的四只读组件（`sessionListComponent` / `sessionSummaryComponent` / `proactiveStateComponent` / `sessionViewComponent`，13 例单测）已存在却未接任何路由；竞品门户（qOntology 的会话/抽取任务列表、ontosphere 的图谱+状态面板、Utopia 的双时态+review queue、Letta ADE 的 agent 状态面板）都把「已决定的会话/记忆状态」作为只读面板呈现。Cortex 用 `GET/POST /sessions` 补齐：**表单提交 turns 与可选的 open loops、回忆证据，用 `summarizeSession` 现场重算摘要（可复算摘要），用 `sessionViewComponent` 渲染闭合组件树**，把「文本不进树、hex digest 截断前 8 位、缺省即 gap 徽标」的既有契约在浏览器里直接展示；零存储、零模型、零脚本。

**设计（先于实现）**

- **纯逻辑模块 `cortex-playground/src/session-panel.ts`**：`parseSessionLines` → `parseLoops` → `parseEvidence` → `buildSessionPanel`（输入：`sessionId`、turns 文本、loops 文本、evidence 文本、degraded 标志；输出 `SessionPanel { sessionId, turns, loops, evidence, summary, degraded }`）。每行格式与具名错误：
  - turns：每非空行 `role | text`（第一根 `|` 前是角色、后是文本，任一侧空白即 refuse `turn line N needs "role | text"`）；ordinal 从 0 递增，`at` 取 ordinal；空白输入 refuse `the session panel needs at least one turn line`；
  - loops：可选，每非空行 `status | text`（`status` 必须是 `PROACTIVE_INTENTION_STATUSES` 之一，否则 refuse `loop line N has unknown status "x"`；无 `|` 或缺文本 refuse `loop line N needs "status | text"`）；id `loop-N`、`targets: []`、`createdAt: 0`、`digest: proseDigest(text)`；
  - evidence：可选，每非空行 `sessionId | ordinal | score`（三段；ordinal 非负整数、score 有限数，否则各自具名 refuse）；
  - session id：`normalizeSessionId` 校验，错误由路由包成 `session id refused: …`。
- **渲染器（`portal.ts`）**：`renderSessionsFormPage()`（`<form method="post" action="/sessions" enctype="multipart/form-data">`，字段 `session`、`turns`、`loops`、`evidence`、勾选 `degraded`；带预填示例与 8 列说明）与 `renderSessionsPage(panel)`（`renderComponent(sessionListComponent([summary]))` + `renderComponent(sessionViewComponent(input))` 两个面板 + 「Recomputed summary」段显示转义后的摘要文本、完整 hex digest、字符数与 1,200 预算 + 只读声明 + 返回 `/sessions` 与 `/studio` 的链接）。
- **路由（`node/server.ts`）**：`GET /sessions` → 表单页；`POST /sessions` → `readStudioForm` → `sessionPanelOf(form.fields)`（解析错误 → `HttpProblem(400, message)`）→ 结果页；`studio.ts` 导航加 `Sessions` 链接；`index.ts` 导出 `buildSessionPanel` 与两渲染器。
- **测试（TDD）**：新增 `session-panel.test.ts`（解析、具名拒绝、摘要可复算、六种状态计数、degraded、evidence 汇总）与 `sessions-routes.test.ts`（真 socket：表单页与 studio 链接、正常 POST 渲染摘要与 digest、六种 400 具名拒绝）。目标 `session-panel.ts` 四维 100%、`portal.ts` 新分支被路由测试全覆盖。
- **门禁**：`pnpm build`、`pnpm check`、导出普查重建（新增导出登记到 `session-panel` 分组）、能力账本、发布候选重发（`cortex-io` 与 `cortex-playground` 变更，其余六包不变）；不发布 npm 包、不调用模型、零新依赖、本轮 ¥0。
- **下一步候选**：RDF 1.2 表面语法（turtle/trig 的 triple terms、reifiers、direction）与 `w3c/rdf-tests/rdf/rdf12` 套件对照；门户 `/sessions` 的会话列表跨会话视图（多 session 摘要列表已由 `sessionListComponent` 支持，页面当前只呈现一份）。

**执行后回填（2027-01-02）**
- **验收读数（SPARQL 查询结果语料四竞品对照）**：`tools/competitor-acceptance.py` 新增 `sparqlResults` 段（`collect_result_files` 扫 `sparql/` 下四后缀，`run_node` 段用 `createBuiltinRegistry().resolve(formatId,'1').decoder.decode`，三 oracle 走 Jena `ResultSetMgr.read`/`readBoolean`、RDF4J `QueryResultIO`（新 `tools/competitor-oracle/RioResultsOracle.java`，tuple 与 boolean 两条错误合并抛出）、rdflib `query.Result.parse`）；读数 **cortex 527/527**（srx 465、srj 55、csv 4、tsv 3）、**Jena 6.4.0 527/527**、**RDF4J 5.3.3 523/527**（4 份 `sparql12` srj 含 `its:dir`：`triple-on-str-literals.srj`、`lang-basedir/concat.srj`、`lang-basedir/langdir-literal.srj`、`lang-basedir/strlangdir.srj`，报 `Unexpected field name: its:dir`）、**rdflib 7.6.0 507/527**（18 JSON + 2 XML triple term 被拒，`unknown binding type <Element {…sparql-results#}triple>`）；证据 `cortex-docs/evidence/competitor-acceptance.json` 已重写（`generated 2027-01-02`）。
- **证据可复现性修复**：新增 `describe_error(error)`（`re.sub(r' at 0x[0-9a-fA-F]+','',str(error))[:200]`），`rdflib_accepts` 与 `rdflib_accepts_result` 均改用它；`test_competitor_acceptance.py` 新增 `test_describe_error_strips_object_addresses` 与会话样本地址断言，并更新 `test_committed_sparql_results_reading`（三 oracle available、527 总计、Jena 527、RDF4J srj 51 / rdflib srj 37 / rdflib srx 463）、`test_collect_result_files_and_rdflib_oracle`、live 对比；`CORTEX_COMPETITOR_LIVE=1 JAVA_HOME=/tmp/jdk21 pytest tools/__tests__/test_competitor_acceptance.py` → **9 passed**；`tools` pytest 全量 **4,953 passed / 54 skipped / 331 subtests**。
- **验收读数（门户 `/sessions`）**：新增 `packages/cortex-playground/src/session-panel.ts`（`readSessionPanel`：turns `role | text`、loops `status | text`、evidence `session id | ordinal | score`，1 基行号具名拒绝，返回 `{ok, panel}` / `{ok:false, reason}`；`summarizeSession` 现场重算摘要与 64 位 hex digest，openLoopIds 取 `loop-N`）；`portal.ts` 新增 `renderSessionsFormPage` 与 `renderSessionsPage`（`renderComponent(sessionListComponent([summary]))` + `renderComponent(sessionViewComponent(...))` + 重算摘要文本（`escapeHtml`）与完整 digest，预算 1,200 字符）；`node/server.ts` 新增 `sessionPanelOf` 与 `GET/POST /sessions`（各处拒绝均 400 具名）；`studio.ts` 导航加 `Sessions`；`index.ts` 导出 `readSessionPanel`、三类型（`SessionPanel`/`SessionPanelInput`/`SessionPanelResult`）与两渲染器。
- **测试**：新增 `session-panel.test.ts` 6 例、`sessions-routes.test.ts` 4 例；`cortex-playground` **93 文件 / 1,185 例**（+2 文件 / +10 例）；`cortex-io` 77 / 1,123 不变；全仓 **13,644 例 / 751 文件**；`session-panel.ts` 四维 100%；`coverage:gate` **574 文件 × 4 维 / 32 exempt / 0 ratcheted**（playground 81 文件 stat 99.74 / branch 99.25 / func 99.43 / line 99.84）。
- **门禁与基线**：导出普查重建 **4,157 导出 / 2,459 有调用方 / 1,698 孤儿（1,446 本地 + 252 无引用）/ 37 组**（`sessionListComponent`、`sessionViewComponent`、`SessionEvidenceView`、`SummaryTurn` 四个名字离开账本，`SessionPanelInput`/`SessionPanelResult` 记入 `proactive-continuity-api` 并写入第 268 轮说明；`tools/rebuild-export-census-baseline.py` 的 `category()` 增加 `cortex-playground/src/session-panel.ts`）；能力账本不变（44 行 / 34 product / 10 gated / 0 blocked / 10 instrument / 0 gap；边界 68 导出）；`install-smoke` **8 包 / 1,842 文件 / 7,193 KiB**（playground 252 文件 / 797 KiB、io 360 / 957 KiB）；`portal-coverage` 加入 `/sparql`、`/proactive`、`/sessions` → **25/25**（`U1` 读数 22 → 25，阈值 ≥ 22，`docs/ACCEPTANCE-MATRIX.md` marker 同步）；发布候选重发并匹配：**`cortex-playground` 252 文件 / 3,561,902 B / `295c9a884768…`**、`cortex-io` 360 / 4,079,519 / `8a72c601f48c…`（README 文本变更）、其余六包逐字不变；`manual:check` 12 页 / 115 例 / 97/97 / 24；`readings:check` 31 条；`docs:crosscheck` 84/85（1 skipped）；`pnpm check` 见 04 §236.468。
- **风险与决策**：① 不发布 npm 包、不调用模型、零新依赖、本轮 ¥0；② 会话面板只重算与展示，不写存储、不引入决策逻辑，`sessionListComponent`/`sessionViewComponent` 的「文本不入树」契约保持不变，摘要文本只在树外 `escapeHtml` 输出；③ rdflib 结果解析的警告（`Failed to convert Literal lexical form`）不影响「接受/拒绝」判定；④ 三份文件同轮修改两仓时先推 cortex-docs 再推 cortex，避免 Verify 竞态。


## 124. 第 269 轮：`cortex-io` RDF 1.2 表面语法 + W3C `rdf12` 238/238 与四竞品语法验收 180/180

**研究结论（先于实现）**

- **RDF 1.2 表面语法是 `cortex-io` 与规范最新版本之间的最后一块语法缺口**。W3C RDF 1.2 Turtle/ TriG / N-Triples / N-Quads 草案（2026-12-18 快照）在 1.1 之上加入：triple terms `<<( s p o )>>`（只在对象位，嵌套允许）、reified triples `<< s p o ~ r >>`（在 Turtle/TriG 中作为语句主语或对象，可带 `~ reifier`）、annotation blocks `{| predicateObjectList |}`（紧跟对象或 `~ reifier`，可多块，`~ i1 ~ i2` 链式指定 reifier）、方向语言标签 `@lang--ltr` / `@lang--rtl`（`rdf:dirLangString`）、以及 `VERSION "1.2"` / `@version "1.2" .` 声明。语义上 `<< s p o >>` 与其注解都展开为 reifier 的 `rdf:reifies <<( s p o )>>` 三元组；没有写 reifier 时分配新空白节点。
- **验收语料**：`w3c/rdf-tests` 的 `rdf/rdf12` 下有四个语法套件 + `rdf-xml` + `c14n`。四语法套件共 **238 例**（`rdf-turtle` 109 = 正例 41 / 负例 36 / eval 32，`rdf-trig` 64 = 24 / 14 / 26，`rdf-n-triples` 34 = 正例 8 / 负例 26，`rdf-n-quads` 31 = 正例 7 / 负例 24）；`c14n`（两个清单各 42 例）与 `rdf-xml`（29 eval + 2 negative）本轮记入 `skipped`，不评分。其中正负语法例共 **180** 例用于语法接受度对照，eval 例用 `.nt`/`.nq` 期望结果做图/数据集同构比较。
- **oracle 缺口**：期望结果文件本身使用 RDF 1.2 写法（`<<( … )>>`、`@lang--ltr`、`^^rdf:dirLangString`），`rdflib` 7.6 无法解析，不能像 RDF 1.1 套件那样交给 rdflib 判同构；因此 `tools/w3c-rdf12-suite.py` 自带 N-Triples/N-Quads 1.2 结果读取器（`ResultReader`）与支持 triple term 内空白节点、空白图名的空白节点同构搜索（颜色精化 + 按可互换度排序回溯 + 已映射 quad 一致性剪枝）。
- **竞品现状（联网核对）**：Apache Jena 自 5.4.0（2025-04-27）起提供实验性 RDF 1.2（triple terms、`rdf:reifies`、初始文本方向；发布说明注明 version 指令尚未实现、writer 无 reified/annotation 美化输出），本次 oracle 为 6.4.0；Eclipse RDF4J 到 6.0.0（2026-07-02 发布、要求 Java 25）才加入 RDF 1.2 解析/写出与 triple term 模型 API，本次 oracle 是 5.3.3；rdflib 7.6.0 尚无 triple term/方向支持。因此本轮读数只代表这些固定版本，**不代表 RDF4J 6.0.0**；Jena 6.4.0 在 180 例中已到 166/180，差距全在负例（5 个畸形方向标签 `langdir-bad-3/4/5` 和一个畸形 IRI 在不同语法中的重复）。
- **标签契约**：chunk 标签新增 `objectKind: "triple"` + `objectTriple`（JSON：`{subject, predicate, object}`，每项 `{kind, text, datatype?, language?, direction?, triple?}`，`object` 为规范拼写 `<<( <s> <p> "o" )>>`）与 `objectDirection: "ltr" | "rtl"`（配合 `objectDatatype` `rdf:dirLangString`）；消费方 `cortex-playground/src/transfer.ts` 同步支持并把它们还原成 core `Term`（`TripleTerm`、带 `direction` 的 `Literal`）。

**设计（先于实现）**

- **共享模块 `packages/cortex-io/src/ingestion/rdf/term-label.ts`**：`formatTermText`（IRI/blank/literal/triple 的规范拼写，字面量带语言、方向或 datatype）、`readLanguageTag`（空标签、`--` 后非 `ltr`/`rtl`、子标签空或 >8 字符、首子标签非字母、尾随垃圾均拒）、`tripleLabelJson`；`termLabelOf`/`tripleLabelOf` 模块私有；导出类型 `RdfTermLabel`、`RdfTripleLabel`。
- **Turtle/TriG 解析器 `src/ingestion/rdf/turtle.ts`**：tokenizer 增加 `<<`、`<<(`、`>>`、`)>>`、`~`、`{|`、`|}` 标点、带 `direction` 的 lang token、`@version`/`VERSION` 关键字，拒绝未配对代理项；parser 增加 `parseTripleTerm`、`parseReifiedTriple`（嵌套 allowed、`~ reifier` 可选、extra 携带 `rdf:reifies`）、`parseReifier`、`parseAnnotations`（空块拒绝、块挂在前一对象或 `~` 后的 reifier 上、多块与 `~ i1 ~ i2` 链）、`parseAtomicTerm`（`[]` 匿名空白节点可用于 triple term 内，带属性列表不允许）；语句级支持 `<< … >>` 作主语（可单独成句）；`^^` 拒绝 `rdf:langString`/`rdf:dirLangString`；`@version` 大小写敏感、`VERSION` 不敏感且只接受单行字符串。TriG 复用同一套解析。
- **N-Triples/N-Quads 解析器 `src/ingestion/adapters/structured/rdf.ts`**：`<<( … )>>` 仅允许对象位（嵌套允许），`<< … >>` 重述三元组、`{| … |}` 注解明确拒绝并报专门消息；`VERSION "1.2"` 独立行（区分大小写、必须单行双引号字符串），坏 VERSION 行只拒该行、后续语句仍产出；语言标签与方向校验共用 `readLanguageTag`；`labelsOf` 输出 `objectDirection`/`objectTriple`。
- **权威读数工具**：新增 `tools/w3c-rdf12-suite.py`（约 600 行：`locate_suite`、`read_manifest_entries`、`suite_manifests`（仅纳入 `syntax/`/`eval/`，`c14n` 记 skipped）、`ResultReader`、`parse_result_file`、`quads_of_labels`、`collect_bnodes`、`_refine`、`quads_isomorphic`、`read_decoding`、`build_reading`、`render`、`--write`/`--json`）；新增 `tools/__tests__/test_w3c_rdf12.py` 9 例；证据 `cortex-docs/evidence/w3c-rdf12-suite.json`。
- **竞品对照**：`tools/competitor-acceptance.py` 新增 `rdf12` 段（`read_rdf12_syntax` 读 `mf:include` 的 `syntax/manifest.ttl`；`run_rdf12` 复算 180 例；`summarise` 输出 `rdf12/<suite>` 行）；`test_competitor_acceptance.py` 增 2 例（提交读数、manifest 读取）；证据 `cortex-docs/evidence/competitor-acceptance.json` 重写（旧段逐字不变，只加 `rdf12`）。
- **消费方**：`cortex-playground/src/transfer.ts` 的 `termFromLabelRecord`/`tripleTermFrom` 还原嵌套 triple term 与方向字面量，坏 JSON/非 IRI 谓词/坏方向/无语言方向一律 `not-representable`；`tests/transfer.test.ts` 增 3 例（含 Turtle 1.2 端到端上传）。
- **测试（TDD）**：`turtle12.test.ts` 23 例、`rdf12.test.ts` 9 例；覆盖标签工具、triple term、reified、注解、方向、VERSION、TriG 1.2、1.1 无回归与每类负例。
- **门禁**：导出普查重建（2 个新类型孤儿登记 `ingestion-spi-surface` 并写 rationale）；`entry-guard` io ingestion 预算按 1.08 规则重算；`skos-shacl.json` 因 10 个 RDF 1.2 SHACL 文件首次可解析而更新；发布候选重发；`pnpm check` 全绿；不调用模型、零新依赖、不发布 npm、本轮 ¥0。

**执行后回填（2027-01-02）**
- **验收读数（W3C RDF 1.2 套件）**：`tools/w3c-rdf12-suite.py` **238/238** — `rdf-turtle` 109/109（正 41、负 36、eval 32）、`rdf-trig` 64/64（24、14、26）、`rdf-n-triples` 34/34（8、26）、`rdf-n-quads` 31/31（7、24）；`c14n` 与 `rdf-xml` 记 skipped；证据 `evidence/w3c-rdf12-suite.json`；`test_w3c_rdf12.py` 9 例全过。
- **验收读数（RDF 1.2 语法接受度四竞品）**：`cortex-io` **180/180**（77 + 38 + 34 + 31），Jena 6.4.0 **166/180**（74 + 35 + 30 + 27），RDF4J 5.3.3 **102/180**（38 + 20 + 23 + 21），rdflib 7.6.0 **80/180**（26 + 11 + 23 + 20）；Jena 的 14 个分歧全是它更宽松的负例（`nt-ttl12-langdir-bad-3/4/5`、`trig12-base-bad-3/4/5`、`ntriples12-bad-iri-1` + `langdir-bad-3/4/5`、`nquads12-bad-iri-1` + `langdir-bad-3/4/5`）。
- **过程缺陷**：rdf12 清单主体是 `trs:manifest` 而非 `<>`（改按 `rdf:type mf:Manifest` 取主体）；`ResultReader` 空白标签扫描曾把 `.` 当终止符截断标签（改允许 `_.-`）；`quads_isomorphic` 首版在同构搜索上指数爆炸（`rt-09` 16 quads/8 bnodes）→ 重写单调颜色精化、按可互换度排序回溯并加一致性剪枝，0.4s 内完成；`turtle12-annotation-07` 因重复断言同一三元组而在集合语义下误判 → `quads_isomorphic` 先按集合去重（RDF 图/数据集是集合）；`<<[] :p [] >>` 的对象 `[]` 未被对象分支接受 → triple term/reified 对象分支接受匿名空白节点；`passed` 计数按去重 id 汇总少算 2 例（trig 有同名 case）→ 改为按三个桶的 `passed` 求和；`turtle12.test.ts` 五处期望消息/计数修正；`termLabelOf`/`tripleLabelOf`/`ParsedTripleTerm` 去导出，仅 `RdfTermLabel`/`RdfTripleLabel` 入基线。
- **附带收益**：SHACL 1.2 核心夹具中 10 个使用 RDF 1.2 triple term 的文件此前 `unparsed`，本轮全部解析：`197/197`、174 个含 shapes、552 chunks、174 detected、0 violations；rdflib 7.6 无法读这 10 个文件（`skipped` 0→10），其余 301 shapes / 553 values 仍 0 mismatch；证据 `evidence/skos-shacl.json` 重写，`test_skos_shacl_suite.py` 同步。
- **门禁**：`cortex-io` **79 文件 / 1,155 例**（+2 / +32）；`cortex-playground` **93 / 1,188**（+3）；全仓 **13,679 例 / 753 文件**；`tools` pytest **4,965 passed / 54 skipped / 331 subtests**；`coverage:gate` **575 文件 × 4 维 / 32 exempt / 0 ratcheted**（io 99.84/99.55/100.00/99.90，playground 81 文件 99.70/99.17/99.43/99.83）；导出普查 **4,162 导出 / 2,462 有调用方 / 1,700 孤儿（1,448 本地 + 252 无引用）/ 37 组**（新增 `RdfTermLabel`、`RdfTripleLabel` 登入 `ingestion-spi-surface` 并写第 269 轮 rationale）；`entry-guard` io ingestion 闭包 1,208,624 B（1,180.3 KiB）→ 预算按 1.08 规则 1,174→**1,274 KiB**；`install-smoke` **8 包 / 1,845 文件 / 7,209 KiB**（io 363 / 972 KiB、playground 252 / 799 KiB）；发布候选重发并匹配（8 包 / 31 门 / publishable；io 363 文件 / 4,149,616 B / `1dc48d4c6483…`、playground 252 / 3,571,129 / `bac82678e024…`，其余六包逐字不变）；`docs:crosscheck` 84/85（1 skipped，417 文档）；`manual:check` 12 页 / 115 例 / 3 表（97/97）/ 24 specifier；`pnpm check` 全绿；本轮 ¥0，累计确认 ¥1,100.323819。
- **风险与决策**：① 不发布 npm 包、不调用模型、零新依赖；② RDF 1.2 只入解码侧，导出侧 `flatTerm` 仍按 RDF 1.1 拒绝 triple term 与方向字面量（写出来会丢语义，拒绝比静默降级诚实），作为下轮候选；③ `c14n` 与 `rdf-xml` 1.2 不在本轮范围，已在读数中记名 skipped；④ RDF4J 6.0.0（Java 25）晚于我们的 oracle 版本，读竞品数字时必须带版本。
- **下一步候选**：① RDF 1.2 导出（Turtle/TriG/N-Triples/N-Quads 写 `VERSION "1.2"`、triple term、`rdf:reifies`、注解、方向标签）与对应 W3C 导出读数；② `rdf-xml` 1.2 套件与 `c14n`；③ 门户 RDF 1.2 标签展示/转换；④ 预注册后派发 `memcog-mr` ¥5.87 或 `locomo` ¥7.28。

## 125. 第 270 轮：`cortex-io` RDF 1.2 导出（四语法）+ `rdf-xml` 1.2 解码与 XML 字面量规范化 + W3C `rdf12` 269/269、导出往返 348/348

**研究结论（先于实现）**

- **RDF 1.2 导出是小包与规范最新版本之间的最后一块写出缺口**。第 269 轮只让解码侧接受 RDF 1.2 表面语法，四个 RDF 写出器仍通过 `flatTerm` 拒绝 triple term 与方向字面量（宁可拒绝也不静默降级）。W3C RDF 1.2 Turtle/TriG/N-Triples/N-Quads 草案（2026-12-18 快照）规定：仅当文档使用 1.2 特性时才需要版本声明（Turtle/TriG 的 `@version "1.2" .` 或 N-Triples/N-Quads 的 `VERSION "1.2"` 行），triple term 写作 `<<( s p o )>>`（可嵌套，主语须 IRI 或空白节点），方向语言标签写作 `"v"@lang--ltr` 且 datatype 为 `rdf:dirLangString`；1.1 图不得因为写出器升级而改变一个字节。按「最小版本声明」实现：含 triple term → `1.2`，仅含方向字面量 → `1.2-basic`，否则完全走 1.1 路径。
- **RDF 1.2 XML 语法（W3C rdf12-xml）的读入面**：`rdf:version`（`1.1`/`1.2`/`1.2-basic`，作用域继承，其他值具名拒绝）、ITS `its:dir`（`ltr`/`rtl`/空）与 `its:version` 仅在 1.2 公告下被消费而不成为属性、方向作用于 xml:lang 存在的字面量（无语言时方向忽略，因未标记字面量是 `xsd:string`；有语言无方向仍 `rdf:langString`）、`rdf:annotation`（IRI 再化器）与 `rdf:annotationNodeID`（空白再化器）在断言三元组旁额外发 `reifier rdf:reifies <<( s p o )>>`（与 `rdf:ID` 的四条 `rdf:Statement` 再化独立并存，两个注解属性同时出现拒绝）、`rdf:parseType="Triple"` 仅在一个 1.2 公告下生效（无公告按套件 tt-01 期望整体忽略；必须恰好一个节点元素子元素且内部恰好一条三元组；与 `rdf:ID`/注解组合或带文本拒绝）。
- **套件与 oracle 缺口**：`rdf/rdf12/rdf-xml` 顶层清单只 `mf:include` 一个 `eval/manifest.ttl`（无 `syntax/`），共 31 例 = 29 `TestXMLEval` + 2 `TestXMLNegativeSyntax`（tt-07/tt-08：零条或两条三元组）。全 `rdf12` 五套件解码共 **269 例**（turtle 109、trig 64、n-triples 34、n-quads 31、rdf-xml 31）；带期望结果的 eval 共 **87 例**（turtle 32 + trig 26 + rdf-xml 29），其中含 triple term 80、仅方向 4、纯 1.1 3。期望结果本身是 RDF 1.2 N-Triples/N-Quads，rdflib 7.6 无法读取，仍用工具自带结果读取器 + 支持 triple term 内空白节点与空白图名的同构比较。
- **XML 字面量词法形**：RDF 1.1/1.2 Concepts 规定 `rdf:parseType="Literal"` 的词汇形式是内容的 Exclusive XML Canonicalization（无注释）。`rdfxml.ts` 原先取源码切片（`<br />`），而套件期望 `<br></br>`（空元素展开）。RDF 1.1 套件之所以此前通过，是因为其对照交给 rdflib，rdflib 在比较 XMLLiteral 时内部做了规范化（实测 `<br />` 与 `<br></br>` 在 rdflib 下相等），掩盖了实现缺口；RDF 1.2 工具按词法精确比较，`rdf12-xml-an-13`/`an-14` 因此暴露该缺陷。按规范实现残差自足的独占规范化：空元素展开、仅对「可见使用」的命名空间（元素名前缀、属性前缀、无前缀元素用默认命名空间）在最近的已渲染值不同时声明、属性按命名空间 IRI 再 local name 排序、无前缀属性恒在空命名空间（默认命名空间不作用于属性）、`xml:` 前缀隐式不声明、文本转义 `& < >` 并规范化 CR/CRLF 为 LF、属性值转义 `& < "` 及 `\t \n \r` 为字符引用、深层继承就地复制渲染映射、未绑定前缀具名拒绝。
- **竞品/实现行为核对**：Jena 6.4.0 `riot` 在 `rdf-xml` 上实测拒绝「`parseType="Triple"` 下直接写属性元素」的形式（`rdf:resource not allowed as attribute here`），套件 29 个 eval 都写 `<rdf:Description>` 子节点，故本轮要求「恰好一个节点元素子元素」既过全量套件也与 Jena 行为一致；规范文字允许直接写 property element（合成空白主语）的形态记为已知边界。RDF/XML 1.2 的 `rdf:version`/ITS/注解/`parseType="Triple"` 未被纳入 `tools/competitor-acceptance.py` 的语法接受度段（该段只读四个 `syntax/` 清单的 180 例，`rdf-xml` 无 `syntax/` 清单），留给下一轮若要做图级对照再扩展。

**设计（先于实现）**

- **导出共享词项 `src/export/terms.ts`**：新增 `Rdf12Version = '1.2' | '1.2-basic'`、`rdf12VersionOf(quads)`（遍历 s/p/o 递归 triple，triple 优先于方向）、`checkSubjectTerm(term, exporter)`（triple 作主语 → `unsupported-term` 具名拒绝）；`TermRender.rdf12` 标志下 `turtleTerm`/`ntTerm` 渲染 triple term（主语须 IRI/blank，嵌套递归）、方向字面量（要求 language 且 datatype `rdf:dirLangString`，否则 `unsupported-term`）；`flatTerm` 路径保持 1.1-only 拒绝。
- **四个写出器**：`turtle.ts` / `trig.ts` 的文档头 `documentHeader(quads, options)`：`@version "…" .`（有 1.2 词项时）在最前、随后 compact 的 `@prefix` 行、空行后正文；`trig` 汇总默认图 + 命名图 quads 决定版本并对图名与每个主语检查；`ntriples.ts` 首行 `VERSION "…"`（含 nquads 命名图汇总）；`catalog.ts` 四个格式的 description 说明 RDF 1.2 表面；`export/index.ts` 头注释同步。JSON-LD、RDF/XML、OWL、SKOS、SHACL、SPARQL 结果保持 1.1-only。
- **RDF/XML 1.2 解码 `src/ingestion/adapters/structured/rdfxml.ts`**：`Scope` 增 `version`/`direction`；`scopeOf` 扫描 `rdf:version`（校验三值）与 `its:dir`（仅在 1.2 下校验/继承，空值清除方向）；`classifyAttrs` 在 `bound === RDF_NS` 时跳过 `version`、在 ITS 命名空间下 1.2 时跳过 `dir`/`version`；`literalTerm(value, language, direction?)` 生成方向字面量；`tripleTermOf(s,p,o)` 用 `formatTermText` 生成规范拼写与 `RdfTripleLabel`；`emitReifies` 发 `rdf:reifies`；`processProperty` 读取 `annotation`/`annotationNodeID` 并接到 `link` 回调（断言 + 可选 `rdf:ID` 再化 + 可选 `rdf:reifies`）；`parseType === 'Triple'` 分支保存/恢复 `env.triples`，让唯一子节点元素在隔离列表里求值并要求恰好一条；`labelsOf` 输出 `objectDirection`/`objectTriple`。
- **XML 字面量规范化**：以 `xmlLiteralLexical(node, scope.ns)` 替换 `rawInner`；辅助 `canonicalContent`、`namespacesOf`、`canonicalName`（无前缀属性命名空间为空）、`canonicalElement`、`codePointOrder`、`escapeCanonicalText`、`escapeCanonicalAttr`；`Env.text`/`evaluate` 的 `text` 参数随之删除。
- **权威读数工具 `tools/w3c-rdf12-suite.py`**：`SUITES` 加 `('rdf-xml', 'rdfxml')`；`eval_cases` 收集五套件的全部 eval；`read_export` 对每个 eval 用 `cortex-playground` 的 `convertUpload` 走生产上传边界，再用四个 RDF 1.2 写出器产出文本并回读解码、同构比较（triple 语法比默认图、数据集语法含命名图；空期望图且上传按 `empty` 拒绝判通过 `'empty'`；失败与拒绝单独计数）；`_feature_flags` 统计 triple/方向/纯 1.1；`build_reading`/`render` 输出 export 段与总计。
- **测试（TDD）**：`terms.test.ts` +3 例（最小版本选择、方向与 triple 渲染、拒绝路径）；`rdf.test.ts` +7 例（Turtle/TriG/N-Triples/N-Quads 1.2、`1.2-basic`、1.1 逐字节无 `@version`、triple 主语四语法拒绝、RDF/XML 与 JSON-LD 仍拒）；`rdfxml.test.ts` +13 例（版本继承与 ITS、`1.2-basic`/`1.1`、属性元素上的版本、未知版本与坏 `its:dir`、annotation/annotationNodeID、与 `rdf:ID` 并存与冲突、`parseType="Triple"` 成功/忽略/七种拒绝、XML 字面量空元素与独占命名空间/默认命名空间清除/属性前缀/保留 `xml:`、属性排序与转义、文本转义与换行、未绑定前缀）；`test_w3c_rdf12.py` 更新为 10 例（含 `_feature_flags` 与 export 断言）。
- **门禁**：prettier、`pnpm check`、`coverage:gate`、`census:check`、`guard:entry`、`guard:bundle`、`guard:install`、`manual:check`、`docs:crosscheck`、`release-candidate --emit/--check`、`tools` pytest 全量；不发布 npm、不调用模型、零新依赖、本轮 ¥0。

**执行后回填（2027-01-02）**
- **验收读数（W3C RDF 1.2 套件）**：解码 **269/269** —— rdf-turtle 109/109（正 41、负 36、eval 32）、rdf-trig 64/64（24、14、26）、rdf-n-triples 34/34（8、26）、rdf-n-quads 31/31（7、24）、rdf-xml **31/31**（负 2、eval 29）；`c14n` 仍记 skipped。导出往返 **348/348**（87 eval × 4 语法：turtle/trig/ntriples/nquads 各 87/87、每语法 `refused 1` 为空的 `rdf12-xml-tt-01` 期望图）；特征计数 tripleTerms **80**、directions **4**、plain **3**。证据 `cortex-docs/evidence/w3c-rdf12-suite.json` 重写；`test_w3c_rdf12.py` **10 passed**。
- **回归读数**：W3C RDF 1.1 套件重跑解码 **993/993**、导出往返 **2,460/2,484**（0 failed；19 个 RDF/XML 拒绝与 1 个空图不变），确认 XML 字面量规范化与导出改动未引入 1.1 回归。
- **过程缺陷与修复**：① `rdf12-xml-an-13`/`an-14` 暴露 XMLLiteral 词法形缺口（源码切片 `<br />` vs 规范独占规范化 `<br></br>`，RDF 1.1 套件因 rdflib 内部规范化被掩盖）→ 实现 `xmlLiteralLexical` 并复跑 1.1 套件 993/993 确认无回归；② 规范工具首版把 refused 的导出用例跳过导致 348 分母少算 → 显式记录 `refused_cases`/`refused_reasons` 并逐格式汇总；③ 非数据集语法只写默认图，期望若含空白图名导致 19 例 `graph-diff` → 按 RDF 1.1 工具同一规则对非数据集格式过滤默认图四元组；④ 空结果 `.nt` 0 字节被 `convertUpload` 按 `empty` 拒绝 → 空期望图 + `refused: empty:` 记通过并保留 refused 计数；⑤ 单元测试抓到真实 bug：独占规范化首版把无前缀属性按默认命名空间解析（导致 `aa:c` 排在 `plain` 前），修正为无前缀属性恒属空命名空间；⑥ `rdfxml.test.ts` 首个 XML 字面量期望漏写默认命名空间声明（`c` 本身用默认命名空间）与 `xmlns:q` 位置（`q:d` 上）已按规范输出更正；⑦ `rdfxml.ts` 重构 `scopeOf` 把 `hasDirection` 布尔改为 `ownDirection !== undefined`，去掉不可达的 `?? ''` 分支与死代码；⑧ 新增 1.2 解码路径最初没有单测导致 `rdfxml.ts` 覆盖降至 83.71%，补齐 13 例后回到 **100/100/100/100**。
- **附带修复**：`cortex-playground` 的 `validation.test.ts` 原断言「合并 SHACL 报告遇 triple term 的 Turtle 导出抛错」，因 Turtle 写出器现在合法输出 RDF 1.2，改为断言 `@version "1.2" .` 与 `<<( … _:f0-inner )>>`（空白节点前缀保留在 triple term 内），测试数不变。
- **测试**：`cortex-io` **79 文件 / 1,179 例**（较第 269 轮 +24：导出 RDF 1.2 词项与四语法 11 例 + `rdfxml.ts` RDF 1.2/XML 字面量 13 例）；`cortex-playground` **93 / 1,188**（断言更新不增例）；全仓 **13,703 例 / 753 文件**；`tools` pytest **4,966 passed / 54 skipped / 331 subtests**；`coverage:gate` **575 文件 × 4 维 / 32 exempt / 0 ratcheted**（io 99.84/99.56/100.00/99.90；`rdfxml.ts` 100/100/100/100；playground 99.70/99.17/99.43/99.83）。
- **门禁与基线**：导出普查 **4,165 导出 / 2,468 有调用方 / 1,697 孤儿（1,445 本地 + 252 无引用）/ 37 组**，`census:check` 无新孤儿（新导出 `rdf12VersionOf`/`checkSubjectTerm`/`Rdf12Version` 均被调用；重建基线：totals 4,162→4,165、孤儿 1,700→1,697，`RdfTermLabel`/`RdfTripleLabel`/`TripleTerm` 离开名单）；`guard:entry` io ingestion 闭包 1,220,500 B（≤1,274 KiB）全持有；`guard:bundle` 各包 +0；`install-smoke` **8 包 / 1,845 文件 / 7,222 KiB**（io 363 文件 / 985 KiB、playground 252 / 799 KiB）；发布候选重发并匹配：`release-candidate --check` 输出 `matches (8 package(s), 31 gate(s), publishable)`，**`cortex-io` 363 文件 / 4,205,109 B / `80c3336af590…`**、`cortex-playground` 252 / 3,571,129 / `bac82678e024…`，其余六包逐字不变；`manual:check` 12 页 / 115 例 / 3 表（97/97）/ 24 specifier；`readings:check` 31 条；`docs:crosscheck` 84/85（1 skipped，417 文档）。
- **风险与决策**：① 不发布 npm 包、不调用模型、零新依赖、本轮 ¥0；② 1.1 图输出逐字节不变由测试与 1.1 套件共同锁定；方向字面量缺语言、datatype 非 `rdf:dirLangString`、triple term 作主语在四语法均具名 `unsupported-term`；③ `rdf:parseType="Triple"` 要求恰好一个节点元素子元素（套件唯一形态且 Jena 6.4.0 同样拒绝直接属性元素形态），规范允许的直接 property element 形态记为已知边界；④ `c14n` 清单仍不在范围；`rdf-xml` 1.2 未进 `competitor-acceptance.py` 语法段（该段按四个 `syntax/` 清单，rdf-xml 无 syntax 清单），避免把「解析接受」冒充图级正确；⑤ XML 字面量规范化改为独占 C14N 后，`c14n` 清单仍是独立课题（它考的是另一组注入白化/转义规则），未顺带声称覆盖。
- **下一步候选**：① `c14n` 套件（RDF 1.1/1.2 规范化清单）与 `rdf-semantics` 目录；② `rdf-xml` 1.2 的竞品图级对照（Jena/RDF4J/rdflib 对 29 eval 的图差异，需解析竞品结果而非仅接受/拒绝）；③ 门户 RDF 1.2 展示（triple term/方向语言标签的卡片与导出选择）；④ 预注册后派发 `memcog-mr` ¥5.87 或 `locomo` ¥7.28 冲 SOTA 缺口。

## 126. 第 271 轮：Canonical N-Triples/N-Quads（W3C `c14n` 清单 82 例）+ 门户 RDF 1.2 工作台（`/rdf12`）

**研究结论（先于实现）**

- **`c14n` 清单考的是「规范化 N-Triples/N-Quads 文本」，不是空白节点重标注**。`rdf/rdf12/rdf-n-triples/c14n/manifest.ttl` 与 `rdf-n-quads/c14n/manifest.ttl` 各 41 条 `TestNTriplesPositiveC14N` / `TestNQuadsPositiveC14N`（`literal_needing_uchar_escaping-02` 的期望文件与 `-01` 共用，共 40 个 `-c14n` 期望文件），输入为合法 N-Triples/N-Quads（含注释、多余空白、大小写语言标签、`\u`/`\U` 转义、`xsd:string` 显式类型、三重项与嵌套三重项、方向语言标签），期望是 W3C RDF 1.2 N-Triples/N-Quads §3「Canonical form」逐字节结果：每条语句一行、仅允许 subject/predicate/object/graphLabel/`<<(` 之后各一个 U+0020、禁止 `VERSION` 指令、`xsd:string` 字面量省略 `^^`、`HEX` 只用大写、`LANG_DIR` 字母全小写（含 `--ltr`/`--rtl` 方向）、字面量内 `BS/HT/LF/FF/CR/"/\` 用短转义（`\b \t \n \f \r \" \\`），`U+0000–U+0007`、`VT`、`U+000E–U+001F`、`DEL` 与不符合 XML 1.1 `Char` 的码点用 `\uXXXX`（`u` 小写、HEX 大写），其余码点一律原生 Unicode；行尾单个 LF 且文件以 LF 结尾。规范不规定语句顺序，套件唯一的多行用例（`literal_with_numeric_escape4/8`）期望保留输入行序，故「规范化」写出器按输入顺序写行、不排序（区别于现有标准 N-Triples/N-Quads 写出器的 `canonicalQuads` 排序去重）。
- **实现路径**：在导出层以现有 `variant` 机制提供，不给 `EXPORT_FORMATS` 加新格式（规范明确规范化形不是新媒体类型，只是同一语法的受限排版）：`ntriples`/`nquads` 的 `variants` 变为 `['standard', 'canonical']`，`exportKnowledge(input, 'ntriples', { variant: 'canonical' })` 即输出 Canonical N-Triples，服务端 `/api/export?variant=canonical`、批次转换表单的 `variant` 字段与协商自动可用。`terms.ts` 新增 `canonicalTerm`（IRIREF 禁用字符转 `\u`、字面量规范转义、`xsd:string` 省略、语言与方向小写、三重项 `<<( s p o )>>` 递归、主语检查与方向字面量检查复用 `checkSubjectTerm`/具名拒绝）。
- **套件工具扩展**：`tools/w3c-rdf12-suite.py` 增加 c14n 段：`read_manifest_entries` 识别 `Test*PositiveC14N`（`kind='c14n'`），`c14n_cases()` 读两个 `c14n/manifest.ttl` 的 41 例，node 驱动用生产上传路径 `convertUpload` 解出图输入后以 `{ variant: 'canonical' }` 导出，与期望文件逐字节比较；解码段的 `skipped` 不再把 `c14n` 记为跳过。
- **门户 RDF 1.2 工作台（`/rdf12`）**：产品侧缺一个能直观看到「RDF 1.2 词项 + 版本声明 + 四语法/规范化导出」的页面。设计为单页无脚本表单：上传任一 RDF 文件（走生产 `convertUpload` 边界）后展示读取到的 triple term 列表（`<<( s p o )>>` 拼写）、方向语言字面量列表（`"v"@lang--dir`）、所需最小版本（`1.2` / `1.2-basic` / `1.1`）、三种导出视图（四语法标准写出 + Canonical N-Triples + Canonical N-Quads，标注版本声明行），所有源文本一律 `escapeHtml` 后输出，组件树只放计数与封闭枚举（沿用 `validation-view` 的「树不放源文本」约定）。

**设计（先于实现）**

- `packages/cortex-io/src/export/terms.ts`：新增 `escapeCanonicalLiteral`、`canonicalIriRef`、`canonicalTerm`；方向字面量在规范化形下语言与方向小写；`xsd:string` 省略与标准 N-Triples 一致。
- `packages/cortex-io/src/export/formats/ntriples.ts`：新增 `canonicalNTriplesDocument` / `canonicalNQuadsDocument`（按输入顺序、单空格、` .\n` 结尾，空图空文档）；两个 exporter 读取 `options.variant === 'canonical'` 分派，文件名/entry 不变。
- `packages/cortex-io/src/export/catalog.ts`：`ntriples`/`nquads` 的 `variants` 加 `canonical`，description 说明规范化形（无 `VERSION`、小写标签、省略 `xsd:string`）。
- `packages/cortex-playground/src/rdf12.ts` + `rdf12-view.ts`：`rdf12ReadingOf(fileName, bytes, tenant?)`（拒绝分支携带 refusals；成功分支携带格式、语句数、版本、triple term/方向字面量列表、标准与规范化导出文本）；组件树只放计数/枚举徽标；`portal.ts` 增 `renderRdf12FormPage`/`renderRdf12Page`，`node/server.ts` 增 `GET/POST /rdf12`，`studio.ts` 导航加链接，`index.ts`/`node/index.ts` 导出。
- 测试（TDD）：`cortex-io` 导出单测覆盖规范化转义全表（ECHAR 七字符、控制码与 `U+FFFE/U+FFFF` 的 `\uXXXX`、C1 码点原生、非字符与天体字符原生、IRIREF 禁用字符）、`xsd:string` 省略、语言/方向小写、三重项及嵌套、行序保持、空图、主语拒绝、`nquads` 图名；`cortex-playground` 单测覆盖 reading/view/表单/页面与拒绝；`tools/__tests__/test_w3c_rdf12.py` 更新覆盖 c14n 段读数；W3C 套件读数与证据文件重写；文档同步 `cortex`（`DESIGN-CORTEX-IO.md`、`DESIGN-INGESTION-AND-PLAYGROUND.md`、两个 README）与 `cortex-docs`（本文件、`04`、`05`、`07`、`evidence/`）。
- 门禁与边界：不发布 npm、不调用模型、零新依赖、本轮 ¥0；规范不规定行序，规范形写出器按输入顺序输出（文档明示）；RDF 1.2 之外的 `rdf-semantics` 仍不在范围。

**执行后回填（2027-01-02）**

- **验收读数（W3C `c14n` 清单）**：`w3c-rdf-tests` 的 `rdf/rdf12` 两套 `c14n` 清单 **82/82** —— `rdf-n-triples` **41/41**、`rdf-n-quads` **41/41**（`literal_needing_uchar_escaping-02` 的期望文件与 `-01` 共用 `-01-c14n.*`，共 40 个期望文件）；每例经 `convertUpload`（生产上传边界）解码后由 `exportKnowledge(input, 'ntriples'|'nquads', { variant: 'canonical' })` 写出并与期望规范化文档**逐字节**比较，`c14n` 不再记 skipped。解码保持 **269/269**、导出往返 **348/348**，`tools/w3c-rdf12-suite.py` 输出 `canonical N-Triples/N-Quads (82/82)` 及两套件行；证据 `cortex-docs/evidence/w3c-rdf12-suite.json` 重写（含 `c14n` 段与 `totals.c14n`）；`tools/__tests__/test_w3c_rdf12.py` **11 passed**（+1：`test_c14n_cases_read_the_positive_c14n_entries`；解码断言改为 `skipped == []` 并校验 `c14n` 82/82；已提交证据断言含 `c14n`）。
- **回归读数**：W3C RDF 1.1 套件重跑解码 **993/993**、导出往返 **2,460/2,484** 不变；`standard` 变体不动（排序去重、`VERSION` 行、`xsd:string` 显式 datatype），纯 1.1 图逐字节不变。
- **过程缺陷与修复**：① `c14n` 首跑 **78/82**：`extra_whitespace-03/04`（rdf-n-triples 与 rdf-n-quads 各 2 例）解码失败——N-Triples/N-Quads 允许字面量闭合引号与 `@lang` 或 `^^` 之间出现横向空白（`"Alice" @en`、`"2"  ^^  <…>`）；`rdf.ts` 的 `readLiteral` 以 `skipSpace` 读取后缀并把 `@`/`^^` 的错误位置改用 `suffix`，修复后 82/82；② 旧断言 `"o" ^^ <http://x/d>`（nq 断言 `unexpected character "^"`）因 `^^` 合法改为 `"o" ^ <http://x/d>`（单 `^` 仍拒）；③ 导出普查首查得 8 个新孤儿（`canonicalIriRef`/`canonicalNQuadsDocument`/`canonicalNTriplesDocument`/`escapeCanonicalLiteral`、`RDF12_EXPORT_IDS`、`Rdf12Accepted`/`Rdf12Export`/`Rdf12Refused`）→ 四个 io 拼写/写出 helper 收为模块私有、`RDF12_EXPORT_IDS` 改为内部清单由 `exportsOf` 驱动、`Rdf12Accepted`/`Rdf12Refused` 由 `rdf12-view.ts` 引用、`Rdf12Export` 由 `portal.ts` 的 `rdf12ExportSection` 引用、`Rdf12ExportId` 由门户标签表引用，随后普查 0 新孤儿；④ `pnpm check` 首跑 lint 两处：`studio.ts` 导航字符串拼接漏 `+`（`no-unused-expressions`）与 `RDF12_EXPORT_IDS` 仅作类型使用时的 `no-unused-vars`（第③项改为运行时驱动后消除）；⑤ playground 测试首跑 2 处期望修正：Turtle 导出未传前缀故 triple term 为全 IRI（无 `ex:` 前缀）；页面 HTML 不含字面 `root`（断言删除）。复跑 16/16 通过；⑥ `terms.test.ts` 原直接测 `escapeCanonicalLiteral`/`canonicalIriRef`，随两 helper 收为模块私有改为经 `canonicalTerm` 断言同样的转义全表（21 例不变）。
- **附带修复**：`readLiteral` 的后缀空白容忍同时覆盖 `@lang` 与 `^^` 两条分支；错误消息码点定位改用 `suffix` 落在实际令牌上。
- **测试**：`cortex-io` **79 文件 / 1,191 例**（较第 270 轮 +12：`terms.test.ts` +5、导出 `rdf.test.ts` +6、`ingestion/__tests__/rdf.test.ts` +1）；`cortex-playground` **96 / 1,204**（+3 文件 / +16：`rdf12.test.ts` 6、`rdf12-view.test.ts` 6、`rdf12-routes.test.ts` 4）；全仓 **13,731 例 / 756 文件**；`tools` pytest **4,967 passed / 54 skipped / 331 subtests**；`coverage:gate` **577 文件 × 4 维 / 32 exempt / 0 ratcheted**（io 99.85/99.56/100.00/99.90，playground 99.70/99.18/99.44/99.83；`terms.ts`/`ntriples.ts`/`rdf12.ts`/`rdf12-view.ts` 均 **100/100/100/100**）。
- **门禁与基线**：导出普查 **4,175 导出 / 2,478 有调用方 / 1,697 孤儿（1,445 本地 + 252 无引用）/ 37 组**，无新孤儿（totals 4,165→4,175、withCaller 2,468→2,478；重建基线更新 locations 行号并追加 Round 271 note），`census:check` 通过；发布候选重发并 `matches (8 package(s), 31 gate(s), publishable)`（`cortex-io` 363 文件 / 4,225,905 B / `b185460253ff…`，`cortex-playground` 258 文件 / 3,607,254 B / `974038aebb29…`，其余六包逐字节不变）；`guard:entry` / `guard:bundle` / `guard:install` / `manual:check` / `docs:crosscheck` / `readings:check` / `ledger:check` / `format` 与全量 `pnpm check` 全绿（逐项读数见 `04` §236.471）。
- **风险与决策**：① 不发布 npm、不调用模型、零新依赖、本轮 ¥0；② `canonical` 是既有 `ntriples`/`nquads` 的第二 variant 而非新格式（不加 `EXPORT_FORMATS`、不新增媒体类型；服务端 `/api/export?variant=canonical` 与批次转换表单沿用既有 `variant` 字段即可达）；③ 规范不规定语句顺序：`canonical` 按调用方语句顺序输出、不排序不去重（套件唯一多行用例 `literal_with_numeric_escape4/8` 期望保留输入行序），`standard` 仍排序去重；④ `canonical` 与 `standard` 的差异仅限拼写（无 `VERSION`、`xsd:string` 省略、语言/方向小写、ECHAR/UCHAR 转义、单空格），不改变图语义；⑤ 门户 `/rdf12` 无脚本、`form-action 'self'`，源文本（词项拼写与导出文档）不进组件树，由页面 `escapeHtml` 输出。
- **下一步候选**：① `rdf-semantics` 目录（范围外，待评估）；② `rdf-xml` 1.2 竞品图级对照（Jena/RDF4J/rdflib 对 29 eval 的图差异）；③ 预注册后派发 `memcog-mr` ¥5.87 或 `locomo` ¥7.28 冲 SOTA；④ 门户 RDF 1.2 工作台可加 standard vs canonical 差异视图；⑤ 浏览器轴与产品成熟度收尾项。

## 127. 第 272 轮：RDF 1.2 竞品图级对照工具化（`rdf12-competitors.py`）+ 门户 `/rdf12` 标准/规范差异面板

**研究结论（先于实现）**

- 上一轮把 Jena 6.4.0（64/82）与 rdflib 7.6.0（44/82）的 `c14n` 读数写进 05 附录 AAA，但那是「本轮一次性脚本」得出的数字：不在仓库、不可复跑、无证据 JSON、无测试。按「读数必须可复验」的要求，本轮把这组竞品读数工具化为 `tools/rdf12-competitors.py`（+ `tools/competitor-oracle/Rdf12Oracle.java`），产出 `cortex-docs/evidence/rdf12-competitors.json` 并加 pytest。
- **图级对照**：`competitor-acceptance.py` 的 RDF 1.2 段只判「接受/拒绝」（语法）；`w3c-rdf12-suite.py` 判 cortex 图与期望图同构。竞品侧缺的是**同一把尺子**：对 W3C `rdf/rdf12/rdf-xml/eval` 的 29 个 eval（31 个输入含 2 个 negative syntax），用竞品解析器把输入读成图、写出 N-Triples，再与期望 `.nt` 做含 triple term 的 blank-node 同构比较。实测：Jena 6.4.0 解析 29/31（2 个 negative 拒绝，符合期望）、**27/29** 与期望图同构，差异 2 例（`rdf12-xml-dir-02` Jena 输出 `"bar"@en--ltr` 而期望 `"bar"@en`；`rdf12-xml-tt-01` 期望空图而 Jena 写出一条 triple）；rdflib 7.6.0 解析 23/29、**2/29** 同构。对照 `cortex-io` 同批 31/31（29/29 同构，第 270 轮），差距首次从「接受/拒绝」量化到「图同构」。
- **c14n 复现**：同一工具复算上轮数字——Jena 82 例全部可读、逐字节 **64/82**（rdf-n-triples 31/41、rdf-n-quads 33/41）；rdflib 解析 66/82（nt 32/41、nq 34/41）、逐字节 **44/82**（nt 20/41、nq 24/41；nq 精确 0/41、容忍末尾换行为 24/41）。读数以证据 JSON 落盘，文档引用不再是一次性测量。
- **产品侧**：`/rdf12` 页已给出六份导出，但看不出 standard 与 canonical 两种拼写的差异从哪来。设计「标准/规范差异面板」：对 N-Triples 与 N-Quads 两个成对导出，按**行多重集**比较（standard 排序去重、带 `VERSION` 行并展开 `xsd:string`；canonical 保留调用方行序、省略 `xsd:string`、小写标签与方向），给出两边行数、共有行数、仅在 standard / 仅在 canonical 的行数与样例行（确定性排序、封顶）。全部在 `rdf12.ts` 的纯函数里算，组件树只带闭集计数，页面 `escapeHtml` 打印样例行。

**设计（先于实现）**

- `tools/competitor-oracle/Rdf12Oracle.java`：批量作业（stdin 每行 `<id>\t<mode>\t<format>\t<path>\t<base>`，stdout `<id>\tok\t<base64 字节>` / `<id>\terror\t<detail>`）。`canonical`：以 `Lang.NTRIPLES`/`Lang.NQUADS` 读入再以同语法写出；`graph`：以 `Lang.RDFXML` 读入写出 `Lang.NTRIPLES`。Base64 保留精确字节（换行在单行协议里无法直接传）。Jena 侧的错误处理器与 `JenaOracle.java` 一致（`ErrorHandlerFactory.errorHandlerStd`）。
- `tools/rdf12-competitors.py`：`importlib` 加载 `tools/w3c-rdf12-suite.py` 复用 `locate_suite`/`suite_manifests`/`read_manifest_entries`/`c14n_cases`/`parse_result_file`/`quads_isomorphic`；oracle 探测（JDK/JENA_HOME/rdflib）沿用 `competitor-acceptance.py` 的约定（`JAVA_HOME`、`JENA_HOME`、`/tmp/apache-jena-*`）。`c14n` 逐字节比较（另记 nq 的「末尾换行规范化」读数，明示两者不是同一判据）；`rdfxml12` 写出 N-Triples 文本后用同一 reader 与同构器与期望比较。输出 JSON：`{generated, sources, oracles, c14n: {cases, suites, totals}, rdfxml12: {cases, oracles}}`；`--write` 写证据，`--print`（或默认）渲染文本；`--suite` 指语料目录。
- `packages/cortex-playground/src/rdf12.ts`：新增 `Rdf12LineDiff` 类型 `{ format, standardLines, canonicalLines, sharedLines, onlyStandard: {count, sample}, onlyCanonical: {count, sample} }` 与 `rdf12DiffOf`（export 供 portal 展示）；`RDF12_DIFF_SAMPLE = 5`；`Rdf12Accepted` 增 `diffs`（`ntriples`、`nquads` 两条）。行切分按 `text === '' ? [] : text.split('\n')`（写出器以 `\n` 结尾，最后一段为空串）；多重集用 `Map<string, number>`，差值取两边计数之差后按 `key` 升序、取前 5。
- `rdf12-view.ts`：加两个计数指标（`standard-only lines`、`canonical-only lines`，为两条 diff 的合计总和）？为避免过度抽象写为按格式两条指标：`differences ntriples` 值 `onlyStandard/onlyCanonical` 计数形如 `3 / 1`（闭集数字）。`portal.ts`：新增 `rdf12DiffSection` 输出两张 `<table class="pg-diff">`（行数/共有/仅标准/仅规范）与两个样例行表（`<code>escapeHtml`），页面上置于 Exports 之前。
- 测试（TDD）：`tools/__tests__/test_rdf12_competitors.py`（helper 函数：行多重集/封顶、字节比较、oracle 缺失记录；committed evidence 形状与读数；live 运行 `CORTEX_COMPETITOR_LIVE=1` 门控）；`rdf12.test.ts` 增差异断言（有差异图的计数与样例、整行为标准的 `VERSION` 与 `xsd:string` 差异、无差异时 only 均 0、`sample` 封顶，N-Quads 默认图/命名图的差异）；`rdf12-view.test.ts`、`rdf12-routes.test.ts` 增页面断言（差异段、转义、空差异）。
- 边界：不发布 npm 包、不调用模型、零新依赖、本轮 ¥0；RDF4J 5.3.3 不读 RDF 1.2 词项（第 269 轮语法接受 102/180），不纳入本轮 c14n/图级 oracle，工具在 `oracles` 中按名记录缺席；不改 `cortex-core`、不改 `cortex-io` 任何行为；`standard` 与 `canonical` 的差异只来自拼写与排序（不改变图语义）。

**执行后回填（2027-01-02）**

- **验收读数（RDF 1.2 竞品对照）**：新工具 `python3 tools/rdf12-competitors.py --suite /tmp/cortex-w3c-rdf-tests` 输出（oracle：rdflib 7.6.0、Jena 6.4.0，RDF4J 5.3.3 按名记为不可用）：
  - `c14n`（82 例）：Jena 解析 82/82、逐字节 **64/82**（rdf-n-triples 31/41、rdf-n-quads 33/41；normalised 64）；rdflib 解析 66/82、逐字节 **20**、normalised **44**（rdf-n-triples 20/41、rdf-n-quads 24/41）。
  - `rdfxml12`（29 eval）：Jena 解析 29/29、图同构 **27/29**（差异 `rdf12-xml-dir-02` 输出 `"bar"@en--ltr` vs 期望 `"bar"@en`；`rdf12-xml-tt-01` 期望空图 vs 输出 1 条 triple）、2/2 negative 拒绝；rdflib 解析 23/29、图同构 **2/29**、0/2 negative 拒绝。
  - 证据 `cortex-docs/evidence/rdf12-competitors.json` 写盘；`tools/__tests__/test_rdf12_competitors.py` **7 passed**（6 离线 + 1 个 `CORTEX_COMPETITOR_LIVE=1` 实跑，逐项对齐证据）。
- **回归读数**：本轮不改 `cortex-io` 任何源码：W3C `rdf12` 解码 269/269、导出往返 348/348、`c14n` **82/82**、RDF 1.1 993/993 与 2,460/2,484 均不变；`cortex-core` / `cortex-io` / 其余六包 tarball 不变。
- **过程缺陷与修复**：① PATH 上默认 Java 为 JDK 20，Jena 的 `riotcmd.riot --version` 报 LinkageError → `find_java()` 改为按 `java_major >= 21` 选择（先 `JAVA_HOME`、再 `/tmp/jdk*/bin/java`、再 `which java`）；② `tsc` 报 TS7053：模板字符串 `canonical-${format}` 被推断为 `string`，给 `canonicalId` 显式联合标注 `'canonical-ntriples' | 'canonical-nquads'`；③ 差异断言首跑两处期望修正——实际 standard N-Triples 写出器对普通字面量不写 `xsd:string`（两侧同拼写），故用「重复行（canonical 保留、standard 去重）+ `VERSION` 行」与「7 个大写语言标签（canonical 小写、standard 原样）」构造差异；`sharedLines` 3→2、标准/规范行数 4→3 修正；④ `lineCountsOf` 初版 `if (text === '') return` 分支在 v8 下不可达（零三元组上传被 `empty` 拒绝），改为 `split('\n').slice(0, -1)` 无分支写法，`rdf12.ts` 回到 100/100/100/100；⑤ 全量 `pnpm check` 首跑 `test_release_candidate.py` 失败：`--emit` 后又改了两个 README（tarball 含 README，字节 4,225,905→4,226,352、3,623,234→3,623,793）→ 重新 `--emit` 并 `--check` 匹配后重跑全量。
- **附带修复**：`rdf12.ts` 新增 `Rdf12LineDiff` 类型与 `lineCountsOf`/`lineDiffOf`（模块私有）、`exportsOf` 增 `texts` 账本与 `diffs` 返回；`rdf12-view.ts` 两个 `differences <format>` 指标；`portal.ts` 的 `rdf12DiffSection`/`rdf12DiffSamples` 表格与样例列表（`escapeHtml`）；`index.ts` 追加 `Rdf12LineDiff` 类型导出。
- **测试**：`cortex-playground` **96 文件 / 1,209 例**（较第 271 轮 +5：`rdf12.test.ts` 9、`rdf12-view.test.ts` 8、`rdf12-routes.test.ts` 4）；`cortex-io` **79 / 1,191** 不变；全仓 **13,736 例 / 756 文件**；`tools` pytest **4,973 passed / 55 skipped / 331 subtests**（+6 passed / +1 skipped，新增 `test_rdf12_competitors.py` 7 例）；`coverage:gate` **577 文件 × 4 维 / 32 exempt / 0 ratcheted**（577 文件 × 4 维 / 32 exempt / 0 ratcheted；io 99.85/99.56/100.00/99.90，playground 99.71/99.18/99.44/99.83；`rdf12.ts`、`rdf12-view.ts` 100/100/100/100）。
- **门禁与基线**：导出普查 **4,176 导出 / 2,479 有调用方 / 1,697 孤儿（1,445 + 252）/ 37 组**，无新孤儿（totals 4,175/2,478→4,176/2,479：新增 `Rdf12LineDiff` 有门户调用方；基线 note 追加 Round 272 并重建，`export-census-gate.test.ts` 24/24）；发布候选重发并 `matches (8 package(s), 31 gate(s), publishable)`（`cortex-io` 363 文件 / 4,226,352 B / `a5e5c02ca2c5…`，`cortex-playground` 258 文件 / 3,623,793 B / `756ea5dd88f2…`，其余六包逐字节不变）；全量 `pnpm check` exit 0（13 分 19 秒）：`guard:entry` io ingestion 闭包 1,220,859 B、playground portable 1,011,849 B、`guard:bundle` 基线无漂移、`install-smoke` 8 包 / 1,851 文件 / 7,240 KiB、`manual:check` 12 页 / 115 例 / 3 契约表（97/97）、`docs:crosscheck` 84/85（1 skipped，417 文档）、`format` 全过。
- **风险与决策**：① 不发布 npm、不调用模型、零新依赖、本轮 ¥0；② 工具只测固定 oracle 版本（Jena 6.4.0 / rdflib 7.6.0）并如实记录不可用 oracle；Jena 的 27/29 与 64/82、rdflib 的 2/29 与 44/82 都是「同一基线文件、同一期望」的三方读数，不作跨版本承诺；③ 差异计算在 `rdf12.ts` 用纯函数基于同一批导出文本完成，视图只读计数；样例封顶 5 行并保留全量 `count`；④ `standard` 与 `canonical` 的差异只是拼写与行序/去重（不改图语义），页面显式列出标准独有与非标准独有行。
- **下一步候选**：① W3C `rdf-semantics` 目录仍评估为范围外（蕴含判定非解码/写出读数），保留 skipped 记录；② 门户差异面板加下载/并排高亮；③ 预注册派发 `memcog-mr` ¥5.87 / `locomo` ¥7.28 / `expand-population` ¥10.45（前置仍缺）；④ 浏览器轴下一格与产品发布收尾。
