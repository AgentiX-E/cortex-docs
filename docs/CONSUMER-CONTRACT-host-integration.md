# 宿主集成契约：快照、作用域、可观测性、适配器与错误分类

本文是面向外部宿主的**集成契约**中文说明，对应 issue
[#8](https://github.com/AgentiX-E/cortex-docs/issues/8)：宿主把 Cortex 当作通用记忆层时，需要精确知道
如何做确定性快照、租户/命名空间如何隔离、可观测性钩子有哪些、存储/嵌入适配器边界在哪里、错误码怎么
分支，以及端到端示例。所有事实以 `AgentiX-E/cortex` 的源码、构建产物与测试为准。

英文已发布面：[`AgentiX-E/cortex/docs/HOST-INTEGRATION-CONTRACT.md`](https://github.com/AgentiX-E/cortex/blob/master/docs/HOST-INTEGRATION-CONTRACT.md)，
已纳入 `pnpm manual:check`（9 页、78 个示例全部编译通过；15 个可解析说明符）。

## 1. 确定性快照契约（新增产品能力）

`@agentix-e/cortex-memory` 新增快照 API（`CORPUS_SNAPSHOT_SCHEMA = 1`）：

| 字段 | 含义 |
| --- | --- |
| `schema` | `1`；未知版本拒绝读取，不猜测 |
| `turnCount` | 总轮数 |
| `sessions[].sessionId` / `seq` | 会话 id；到达顺序，快照内从 0 连续编号 |
| `sessions[].turns[].ordinal` / `text` | 会话内位置（严格递增）与原文 |
| `digest` | `snapshotBodyJson(snapshot)` UTF-8 字节的 SHA-256 十六进制 |

- **排除墙钟**：`at`（写入时刻）不在快照内；同一转录在不同时刻/副本产出同一摘要。
- **规范字节**：`snapshotBodyJson` 固定字段顺序（`schema, turnCount, sessions`；会话 `sessionId, seq, turns`；
  轮次 `ordinal, text`），无空白；测试逐字节钉住。
- **排序**：按语料自身的 `(会话到达, ordinal)` 顺序，不依赖 `Storage.query` 的未承诺行序；被擦除会话留下的
  `seq` 间隙在快照中重新从 0 编号（历史不是状态）。
- **API**：`corpus.snapshot()`、`corpus.verifySnapshot(snap)`（返回 `{ok, expected, actual, firstDifference}`，
  差异定位如 `sessions[0].turns[1].text`）、`corpus.restore(snap)`（幂等；同位置不同文本以 `rewrite` 拒绝）、
  独立函数 `snapshotCorpus` / `verifyCorpusSnapshot` / `restoreCorpusSnapshot` / `snapshotBodyJson` /
  `snapshotDigest` / `assertCorpusSnapshot`。
- **保证**：所有存储后端（SQLite/PG/OPFS/IndexedDB/`MemoryStorage`）同转录同字节；空语料恢复后 `verify`
  返回 `ok:true`。

## 2. 作用域模型

- `QaScope = { visibility: 'private'|'shared', tenant?, task?, subject?, purpose?, context? }`；`tenant` 若
  给出必须非空；缺失/非法 scope 在任何行读取前即以 `out-of-scope` 拒绝（零模型调用、零证据）。
- `applyScope(candidates, scope, { policy, visibilityOf })` 在**排序前**执行：行可见性缺省 `private`；
  `policy.read(row, scope)` 返回 `allow|deny|out-of-scope`；`shared` 作用域下 `private` 行永不进入，
  若 policy 对其返回 `allow` 则抛 `ScopeError`（`code:'scope-violation'`）；全部被拒返回 `policy-denied`
  （或存在 `out-of-scope` 行时 `out-of-scope`）。
- 读/答/检索：`answerEnvelope` / `retrieve` 接受 `scope`、`policy`、`visibilityOf`，拒绝原因出现在
  `envelope.reason` / `reading.refusal` / `lastDeclineReason()`。
- 写：由宿主选表；`FederatedStorage` 按表前缀路由（`shared/` → 共享库；`private/` 或无前缀 → 私有库，
  **默认私有**）；`DisclosureSession` 的三分规则给存储事实盖上 `visibility`。
- 删除：`Corpus.forget(texts)` 按原文擦除并清理空会话索引；`DisclosureSession.forget(id,{acknowledge,reason})`
  跨声明面擦除并写不带原文的 `ErasureRecord`；`verifyErasure(id,{text})` 复核。

## 3. 可观测性

产品只产出**读数**（无后台定时器、无自带导出器）：`answerEnvelope` 的 `status/reason/route/promptDigest/asOf`、
`retrieval {candidates, admitted, delivered}`、`citationCensus`/`citationVerdicts`、可选 `usage`；
`retrieve` 的 `census`/`refusal`/`detail`；`lastDeclineReason()` 的六种 +
`null`；`DisclosureSession.releases()`（越界提升审计）、`erasures()`/`erasure(id)`（删除日志，不含原文）、
`verifyErasure`、`governance()`/`canRead()`；`Corpus` 的只追加账本（`append` 报 `{appended, duplicates}`，
`rewrite` 拒绝，`snapshot()` 给出确定性摘要）。宿主按这些记录折叠计数与拒绝原因；产品不另设第二套
「什么被拒绝」的定义，因此不提供计数聚合器。

### 3.1 可选结构化遥测（R227–R234）

默认契约不变（只产出读数、缺省字节不变）。宿主可选择注入 `CortexTelemetry`：`CortexMemoryOptions.telemetry`
与 `retrieval`/`answerEnvelope` 的 `telemetry`（每次调用维度）、`IngestionPorts.observer`。契约位于
`@agentix-e/cortex-core/observability`，零运行时依赖；`@agentix-e/cortex-otel` 为独立可选适配包（optional peer
`@opentelemetry/api`），把同一组记录映射到宿主的 tracer/meter/logger。

- 信号名/单位/十个封闭校验面由目录模块钉死；宿主维度经 `TelemetryScope.attributes` 传入并由内核清洗
  （拒绝 `cortex.`/`gen_ai.`/`error.`/`otel.` 保留前缀、仅标量、单信号 ≤64 键）；遥测不携带提示、证据或回答文本。
- 父子 trace 上下文显式传递（`TelemetryScope.parent`），不使用 `AsyncLocalStorage`，不读取环境时钟。
- 所有 sink 调用 fail-open：导出器抛错不改变回答、envelope 或拒绝结果。
- `CompleteOptions.onUsage` 逐调用交付 token 用量，不替换既有 `observeUsage` 管道。
- `ContextAugmenter`（`CortexMemoryOptions.contextAugmenters`）是通用外部经验/规则块的端口：预算由提示剩余空间
  计算，超预算拒绝不截断，异常/超时/digest 不符均隔离且回答照常继续；成功块只以元数据记入
  `AnswerEnvelope.augmentations` 并纳入 `promptDigest`，永不进入证据或引用编号。

## 4. 适配器边界

`@agentix-e/cortex-core` 的四个端口即全部扩展面：`Storage`（`put/get/del/query/transaction/close`）、
`EmbeddingModel`（`embed/dimension/identity?`）、`LLM`（`complete/completeStructured`）、
`VectorIndex`（`add/search/remove/size`）。

- **参考内存实现**：新增 `@agentix-e/cortex-storage/memory` 的 `MemoryStorage({ now? })`：JSON 值隔离、
  按表惰性过期、标签 AND 过滤后分页、真实事务回滚、事务串行化、与 SQL 后端一致的
  `StorageClosedError`/`TransactionOpenError`；不持久，重启场景用 `./sqlite` 或 `./pg`。
- **替换规则**：值按 JSON 过界（不得回传可被外部修改的活引用）；过期惰性按表；事务原子且异常恢复原状态，
  事务外写入被拒；`query` 先标签过滤再 `offset/limit`；非空索引的嵌入模型必须 `identity()`（`EmbeddingSpace`
  拒绝 `unstated/unidentifiable/mismatch/width/count`）。

## 5. 稳定错误分类

| 名称/值 | 判别字段 | 触发 | 恢复 |
| --- | --- | --- | --- |
| `ScopeError` | `code:'scope-violation'` | policy 允许私有行进共享作用域 | 修 policy/可见性，不重试 |
| `out-of-scope`（拒绝值） | — | scope 缺失/非法或全部被 policy 判出界 | 提供合法 `QaScope`；未调用模型 |
| `policy-denied`（拒绝值） | — | policy 拒绝了全部候选 | 放宽 policy 或接受弃权 |
| `CorpusError` | `code:'input'` | 轮次输入或快照形状非法 | 修正输入 |
| `CorpusError` | `code:'rewrite'` | 同位置不同文本（冲突） | 追加新 ordinal，绝不覆盖 |
| `CorpusError` | `code:'schema'` | 未知行/快照 schema、缺索引行、排序损坏 | 修复或迁移，不猜测 |
| `CorpusError` | `code:'digest'` | 快照摘要与正文不符 | 视为损坏输入（新增码） |
| `StorageClosedError` | 类 | `close()` 后任何操作 | 重开会话 |
| `TransactionOpenError` | 类 | 事务外写入/嵌套事务 | 用事务句柄，先等前一个事务 |
| `StorageUnavailableError` | 类 | 引擎无法执行（设备或配额） | 检查空间/配额，原样重试无用 |
| `BrowserStorageUnavailable` | `refused[]` | 无可用浏览器存储层 | 查看逐层原因 |
| `BrowserStorageBusy` | `pool`,`mechanism` | 另一标签页持有单写者声明 | 关闭另一标签页或允许第二库 |
| `EmbeddingSpaceError` | `reason` | 向量空间不匹配/宽度/数量 | 持久化并传入 `identity`，或重建索引 |
| `FederationError` | 类 | 联邦操作无法按请求执行 | 修表作用域或请求 |
| `TriageError` | 类 | 披露写入被拒（确认词/原因/未知 id） | 修请求；未知 id 属找不到（not-found） |
| `EmbeddingQuotaExhaustedError` / `LlmQuotaExhaustedError` | `status`,`detail` | 供应商 429 配额/限流 | 退避重试；429 是限流不是余额耗尽 |

**找不到（not-found）是返回值而非异常**：`Storage.get`、`Corpus.turn`、`DisclosureSession.erasure` 对不存在
的键/id 返回 `undefined`。

## 6. 端到端示例

英文契约 §6 提供两个经 `manual:check` 编译的示例：多租户隔离（`FederatedStorage` 双库 + `applyScope` +
`policy` + `visibilityOf`，私有行计入 `denied` 且不会被共享作用域放行）与快照/恢复校验（两个不同时钟的
副本对同一转录得到同一 `digest`，`verifySnapshot` 返回 `ok:true`）。

## 7. 验收与测试

- `packages/cortex-memory/src/__tests__/snapshot.test.ts`：**16 测**（schema、字节布局、digest、空语料、
  四种校验错误、六类差异定位、恢复幂等/冲突）。
- `packages/cortex-storage/src/__tests__/memory.test.ts`：**10 测**（JSON 隔离、惰性过期、标签+分页、
  事务提交/回滚/串行、事务外写入与嵌套拒绝、关闭后拒绝）；`entry-surface.test.ts` 增 `./memory` 子路径断言。
- 覆盖率：`memory.ts` 100/100/100/100；`corpus.ts` 的快照段由 16 测覆盖（整包覆盖率门 ≥95% 每维，见追踪报告）。
- 守卫：`export-census --check` 新导出登记进 `host-integration-api` 组（基线重建器与 `RATIONALE` 同步）；
  `product-capability-ledger --check` 44 行不变；`manual:check` 9 页 78 示例；`entry-guard`、`publish-metadata`、
  `install-smoke` 均过。
