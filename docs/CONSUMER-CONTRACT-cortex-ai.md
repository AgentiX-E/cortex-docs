# cortex-ai 消费契约：把 `@agentix-e/cortex-ai` 当库加载（非本体半部）

本文回答下游消费者以库的方式使用 `@agentix-e/cortex-ai` 时需要知道的全部事实：从哪个入口导入、
哪些符号可以固定依赖、它们返回什么形状、哪些性质有测试钉住而非只能靠读源码发现，以及什么样的
改动算破坏契约。它回答的是**非本体**的一半（传输、重试、用量、缓存、向量索引、检索循环）；本体
子路径的契约见 [ONTOLOGY-KERNEL-CONSUMPTION-CONTRACT.md](ONTOLOGY-KERNEL-CONSUMPTION-CONTRACT.md)。

所有形状、数字与保证均以 2026-12-15 的源码、构建产物与 `pnpm check` 实测为准。正文与 issue
（`AgentiX-E/cortex#3` / `AgentiX-E/cortex-docs#2`）背景描述不一致的地方在第 10 节逐条订正，
不沿用转述。

## 1. 入口与固定符号

`packages/cortex-ai/package.json` 的 `exports` 发布四个入口，`files` 为 `["dist"]`（发布策略只
随 tarball 发布构建产物；`CONSUMERS.md` 与导出源码同仓，是读者与审阅面的契约说明，不随 tarball
发布——本轮曾在 `files` 加入它，被 `tools/__tests__/test_publish_metadata.py` 的
`package.files == ["dist"]` 门禁抓出并按根因回退，见 §11）。面向非本体消费者的只有 `.` 与 `./agent`。

### 1.1 `@agentix-e/cortex-ai`（根入口）

| 组 | 可固定符号 | 说明 |
| --- | --- | --- |
| 对话适配器 | `OpenAICompatibleLLM`、`buildChatBody`、`sanitizePrompt`、`parseJson`、`ProviderContentRefusal`、`LlmQuotaExhaustedError` | 供应商无关的 HTTP 适配器与具名拒绝类 |
| 补全读数 | `OpenAICompatibleLLM.completeReading`、类型 `CompletionReading` | 区分“真返回空串”与“content 缺失”，并给出 `finishReason`（§8） |
| 用量账本 | `createUsageTally`、`observeUsage`、`usageDelta`、`llmUsage`、类型 `UsageSnapshot`、`UsageTally`、`UsageCall` | 进程级聚合、可累加账本、逐调用条目与并发归因钩子（§5） |
| 重试阶梯 | `retryableFetchWithStats`、`parseRetryAfterMs`、`isRetryableStatus`、`isQuotaExhausted` | 返回响应 + 统计 + 可选拒绝/耗尽对象（§4） |
| 嵌入 | `OpenAIEmbedding`、`CachingEmbedding`、`EmbeddingQuotaExhaustedError` | 远程嵌入与去重缓存包装 |
| 重排 | `OpenAICompatibleReranker`、`LLMReranker` | 兼容端点重排与 listwise LLM 重排 |
| 节流 | `sharedRequestGate`、`sharedAdaptiveGate`、`adaptivePacerReading`、类型 `RequestPacer` | 进程共享的固定/自适应限速门 |

### 1.2 `@agentix-e/cortex-ai/agent`

检索循环的消费面。`retrieveStepwise` 与 `composeAgentPrompt` 是驱动一次检索应用的两个核心调用；
入口还导出具名错误 `StepwiseOptionsError`，以及 `indexRetrieval`（把任意索引适配成循环的三件工具）、
`runDomainTools`（域工具运行时）、`carriedIds`（从已渲染提示词读回交付集）、`probeMultiStep`
（派发前给调用定价的探针），类型面导出 `StepwiseOptions`、`AgentResult`、`AgentTrace`、
`AgentStep`、`StopReason`、`Decision`、`RenderedPrompt`、`Renderer`、`Retrieval`、`SearchHit`
与工具类型。**契约承诺是这些名字与其形状**，不是“入口只有两个导出”。

### 1.3 `./local` 与 `./web`

离线运行时入口。`./local` 可达可选 peer `@huggingface/transformers`；`./web` 只达
`globalThis.LanguageModel` 等平台全局。两者都**不可达**本包的 HTTP 客户端
（`src/retry.ts`、`src/llm/openai-compatible.ts`），由 `tools/entry-guard.mjs` 的文件级禁令与
`entry-surface.test.ts` 的负向断言钉住。

## 2. 闭包保证

- 根入口 `src/index.ts` 的源码闭包为 **13 个文件**（`entry-surface.test.ts` 断言精确数量），
  外部说明符**只有** `@agentix-e/cortex-core`，**不含任何 `node:` 内置模块**。
- 机理：`tools/entry-guard.mjs` 对 `src/index.ts` 以 `portable: true` 走闭包并禁止
  `node:`/`fs`/`path`/`os`/`crypto` 等裸名；`src/__tests__/entry-surface.test.ts` 在同一断言里
  钉住“13 文件 + 单一外部说明符 + 空禁用列表”，并带一个**失败夹具**：临时目录里的入口经相对
  import 间接引入 `node:fs`，`forbiddenIn(bare)` 必须报出 `['node:fs']`。
- **本轮由夹具抓到的真实缺陷**：`tools/entry-guard.mjs` 的 `IMPORT_RE` 原先只匹配带 `from` 或
  `import(`/`require(` 的写法，裸副作用导入 `import 'node:fs';` 不会进入 `bare`，守卫对这类
  引入是盲的。夹具先失败后修复正则（加入 `import\s+['"]`），`--self-test` 与全量 `guard:entry`
  通过。
- 由此产生的两条**破坏契约**（breaks when）：(a) 根闭包任意位置引入 `node:` 内置模块，包括经
  相对依赖的副作用 import；(b) 为根入口增加或删除模块使闭包文件数不再为 13——这是有意的
  变更，必须同步 `CONSUMERS.md` 与本页的数字及断言。
- 为什么 `node:async_hooks` 不能进 `cortex-ai`：根入口是可移植入口，浏览器构建不该为了只有
  Node 跑会问的“按请求归因”而无法加载。产品包给钩子（`observeUsage`/`createUsageTally`），
  仪器包给作用域（`cortex-eval` 的 `AsyncLocalStorage`），分工见
  `docs/02-technical-design.md` §22.25.1。

## 3. Wire body 与 thinking 翻译

`buildChatBody(model, prompt, opts, thinking?)` 返回：

```ts
{
  model: string,
  messages: [{ role: 'user', content: sanitizePrompt(prompt) }],
  // 以下按入参出现，不补默认值：
  temperature?: number,            // opts.temperature != null 时
  max_tokens?: number,             // opts.maxTokens != null 时
  response_format?: { type: 'json_object' }, // opts.schema != null 时
  thinking?: { type: 'enabled' | 'disabled' }, // thinking 传入时原样转发
}
```

- `sanitizePrompt` 在序列化前把字面反斜杠替换为 `/`、去掉 U+2028/U+2029、Unicode 格式字符
  与非换行/制表/回车的控制字符，避免宽松解析器把转义序列误判为非法 JSON。
- **订正**：`buildChatBody` **不会**在 `thinking.type === 'enabled'` 时丢弃 `temperature`——
  两者若同时传入都进入请求体（源码 384–391 行；`llm.test.ts` 分别断言了 `temperature`、
  `max_tokens`、`response_format`、`thinking` 与未传 `thinking` 时省略该键）。是否在 thinking
  模式下避免传 `temperature` 是调用方的决定，不是边界层的隐式改写。下游若按旧文假设去重，
  应以这里的实测形状为准。
- `completeStructured` 会把 schema 贴进提示词，并把 `opts.schema` 交给 `complete` 使
  `response_format: {type:'json_object'}` 真正发出（历史上曾出现“分支存在但从未发送”的缺陷，
  由读请求体的传输测试钉住）。

## 4. 重试阶梯的结果与 `pacer` 接缝

`retryableFetchWithStats(fetchFn, url, init, options)` 解析为 `RetryOutcome`：

| 字段 | 含义 |
| --- | --- |
| `response` | 最终响应：成功、不可重试，或重试被拒/耗尽后的最后一个响应 |
| `attempts` | 实际发出的请求数（含首次；被预算拒绝的重试不计数） |
| `retried` | 实际发生的重试数（可能小于 `attempts - 1`） |
| `rateLimited` | 回答 `429` 的尝试数（按尝试计，不按调用计） |
| `retryAfterHonoured` | 延迟取自响应 `Retry-After` 而非计算退避的重试数 |
| `refusal?` | 可重试状态**未被重试**时出现：`{reason, attempts, retried, retryAfterMs, remainingMs}` |
| `exhausted?` | 每次尝试都失败且无响应时出现：完整耗尽对象（尝试耗时、超时、截止时间） |

- `refusal.reason ∈ {attempts-exhausted, budget-exhausted, retry-after-beyond-budget, quota-exhausted}`。
- **`Retry-After` 的位置与语义**：结果没有顶层 `retryAfterMs`；服务器的要求在
  `refusal.retryAfterMs`（由 `parseRetryAfterMs` 解析，毫秒；无头或不可解析为 `null`），它是
  **服务器的要求**而不是实际睡过的退避（退避为 `baseDelayMs * 2 ** (attempt - 1)`，受
  `maxBackoffMs` 封顶）。若该等待会越过 `retryBudgetMs`，客户端**不睡也不重试**，但仍把
  `retryAfterMs` 连同 `reason: 'retry-after-beyond-budget'` 与 `remainingMs` 摊在 `refusal`
  上，不静默丢弃。`refusal` 只在“可重试且未重试”时出现，成功或不可重试响应上缺席。
- `parseRetryAfterMs` 接受 RFC 允许的秒数（整数或小数）与 HTTP-date，也接受 `null`/`undefined`
  返回 `null`；空串、`bogus` 等不可解析输入返回 `null`（与显式 `0` 不同：后者意味着立即重试）。
- **`pacer` 是两个接缝**：生产接缝是 `sharedRequestGate(intervalMs)`（按 interval 进程内共享
  的固定槽位表，`0` 表示不限速并返回 `undefined`）或 `sharedAdaptiveGate(floorMs, ceilingMs,
  decayAfter)`（依据 429 回答估计速率的自适应门）；测试接缝是实现结构类型 `RequestPacer`
  `{reserve(now?): number; observe?(status): void}` 的手写对象，用脚本化时钟返回等待毫秒数。
  `observe` 是可选方法：固定门没有要学习的东西，只有估计型调度才需要更新。
- `pacer` 的等待**不计入** `retryBudgetMs`，且 `pacer.reserve()` 在重试预算检查之前发生、对每次
  尝试都生效。

## 5. 用量账目

- `llmUsage()` 返回进程级 `UsageSnapshot`：`{calls, unpricedCalls, promptTokens,
  completionTokens, cacheHitPromptTokens, answerChars, truncatedCalls}`。注意字段名是
  `truncatedCalls`（不是 `truncated`）：提供方声明 `finish_reason: 'length'` 的响应数。
- `createUsageTally()` 返回独立账本 `UsageTally`：`snapshot()` 同形快照、`entries()` 返回逐调用
  条目数组（顺序即调用顺序，返回副本不可改账本）。`usageDelta(before, after)` 逐字段相减。
- `cacheHitPromptTokens` 是 `promptTokens` 的**子集**（缓存命中那部分），绝不是额外加项；若提供
  方给出大于 `promptTokens` 的命中数或非数值，解析器落为 `0`，宁可低估抵扣也不虚报。
  缺失 `usage` 块的响应对 `LlmUsage` 解析为 `undefined`，在账本里记 `unpricedCalls += 1` 且
  不累加 token——`0` 与“未知”不合并。
- **逐调用条目**：`observeUsage(next)` 安装进程级观察者并返回恢复函数；观察者签名为
  `(usage, truncated, call?) => void`，其中 `call` 是冻结的 `UsageCall`
  `{model, priced, promptTokens?, completionTokens?, truncated}`。`model` 是适配器配置的模型名；
  无可用 `usage` 块时 `priced: false` 且**不含** `promptTokens`/`completionTokens` 键（不是 0）。
  把 `call` 原样转发给 `tally.record(usage, truncated, call)` 即可得到与其 `snapshot()` 一致的
  `entries()`；`record(usage, truncated)` 两参调用仍合法，只是账本不保留逐调用条目。适配器在
  同一次记录里传入模型名，Cortex 评估侧的作用域观察者也已改为三参转发。
- **两个请求重叠时的消费者配方**（`cortex-ai` 有意不提供 `AsyncLocalStorage`）：在消费者自己的
  Node 进程里创建 `const scope = new AsyncLocalStorage<UsageTally>()`，进程启动时安装一次
  `observeUsage((usage, truncated, call) => { for (const t of scope.getStore() ?? []) t.record(usage, truncated, call) })`，
  每个请求在 `scope.run(tally, () => handle(request))` 里执行；返回的 `restore()` 只在关闭该观察者
  或测试收尾时调用。并发请求各自的 async 上下文互相隔离，调用在写入端归到 `call` 发生的上下文，
  不依赖前后两次快照相减（后者在四 worker 并发下曾把调用数放大 **3.43 倍**，见 §22.25.1）。
  `observeUsage` 是替换而非叠加：只能安装一个观察者，所以进程内只装一次、按上下文分流。
- 适配器在 `completeReading` 内记录（含 `answerChars = content.length` 与 `truncated =
  finishReason === 'length'`），这是所有供应商请求的唯一公共跃点；`complete` 委托给
  `completeReading`，不会双记。

## 6. 缓存与向量索引语义

- `CachingEmbedding` 包装任意 `EmbeddingModel`，按模型指纹（`identity()` 的
  provider/model/endpoint/dimensions，未声明时 `unknown/<dimension>`）与文本键缓存；命中返回
  **逐字节一致**的向量。`stats()` 返回 `EmbeddingCacheStats`：
  `{textsAsked, storeHits, batchRepeats, embedderCalls, saved, reuseRate, stored}`——
  `saved = textsAsked - embedderCalls`，`reuseRate = saved / textsAsked`（未提问时为 `null`），
  `batchRepeats` 是同一次调用内重复出现的文本数。`forget(texts)` 擦除并返回删除条数，
  `held(texts)` 返回当前仍持有的条数；两者不改变统计里的请求/调用计数。
- `BruteForceVectorIndex`（从 `@agentix-e/cortex-core` 导出并由根入口重导出共享算法）：
  `add(id, vector, meta?)`、`remove(id)`、`size()`、`search(query, k, filter?)`。
  - **过滤顺序**：`filter.tags` 是“元数据 `meta.tags` 必须包含全部给定标签”，在**打分与 top-k
    截断之前**逐条跳过不匹配项——先过滤、再算相似度与排序、最后 `slice(0, k)`。不是先取
    top-k 再过滤（那会让 `k` 条全部被滤空，历史上这一点被误读过一次）。
  - `score` 就等于导出的 `cosineSimilarity(query, vector)`（带符号，范围 `[-1, 1]`；接口注释里
    的 `[0, 1]` 不是强制裁剪）；零向量返回 `0`。索引保存向量副本，`add` 后修改入参不影响检索。

## 7. Agent 循环的 trace、边界与选项错误

`retrieveStepwise(question, options)` 返回：

```ts
{
  trace: {
    steps: AgentStep[],        // 第 0 步是 seed（不调用模型，promptChars: 0）
    stop: StopReason,
    calls: number,             // 模型调用数（seed 不计），≤ steps.length - 1
    queries: number,           // reader 发出的 search 次数
    promptChars: number,       // 各次调用提示词字符总数
    selected: number[],        // 证据被首次放到 reader 面前的顺序
    corpusTurns: number,
  },
  selected: number[],          // 与 trace.selected 同一数组
}
```

- `stop` 取值：`answered`、`step-limit`、`no-new-evidence`、`empty-query`、`unparsed`、
  `llm-error`、`corpus-exhausted`、`budget`。
- 两个硬边界（任一到界即停，读的再“贪心”也关不住账单）：`maxSteps` 限制模型调用数，
  `budgetChars` 限制累计提示词字符数；另有 `no-new-evidence`/`corpus-exhausted`/`empty-query`
  提前结束。
- `maxSteps: 0` 是**受支持的零调用对照**：只做 seed 检索、无提示词、`calls: 0`、
  `stop: 'step-limit'`、`selected` 等于 seed 命中顺序。
- `options` 的可选数值：`maxSteps`（非负整数，默认 2）、`k`（正整数，默认 16）、`digestChars`
  （200）、`digestTurns`（32）、`budgetChars`（40 000）、`decisionTokens`（512）。所有越界
  （含 `NaN`、小数、`0` 用于正整数字段）都抛具名 `StepwiseOptionsError`，不静默裁剪；错误带
  `name === 'StepwiseOptionsError'`、`option`（如 `maxSteps`、`k`）与 `value`，消息保持
  `StepwiseOptions.<option> must be <requirement>, got <value>.`。`decisionTokens` 不能按 1–2
  设：推理模型的思考 token 记在该上限里，过小会截断 JSON。

## 8. 拒绝与具名信号

| 名字 | 触发 | 调用方可做的 |
| --- | --- | --- |
| `ProviderContentRefusal`（`status`、`providerCode`） | 供应商以 400/422 + 审核标记（如 Zhipu `contentFilter`、`1301`）拒绝**提示词** | 判定该题，不重试（同题同过滤必然同答） |
| `LlmQuotaExhaustedError`（`status`、`detail`） | 账户余额/配额类拒绝（429 等） | 停止本轮后续调用，不重试 |
| `EmbeddingQuotaExhaustedError` | 嵌入端配额耗尽 | 同上 |
| `StepwiseOptionsError`（`option`、`value`） | `retrieveStepwise` 选项越界 | 修配置；与“模型调用失败保留证据继续”区分 |
| `ProfileError` | 本地/远程 profile 配置错误 | 修环境变量/参数 |
| `CompletionReading.contentPresent === false` | 供应商返回 `null`/缺 `choices`/非字符串 `content` | 按具名读数区分“真空串”与“缺失”，不必依赖 `unpricedCalls` |
| 账本 `unpricedCalls > 0` | 响应无可用 `usage` 块 | 报告 `PARTIAL: N of M calls reported no usage`，不读成免费运行 |

空补全**不抛错**：`complete()` 对缺失 content 仍返回 `''`（一次 `200 null` 只损失一题，不毁整次
派发），但宿主需要区分时调用 `completeReading(prompt, opts)` 取得
`{content, contentPresent, finishReason}`；`contentPresent: true` 且 `content: ''` 才是模型真答了
空串，`finishReason` 是字符串时原样返回提供方的停止原因（`length`、`content_filter`、`stop`…），
否则 `null`。

## 9. 证据索引

| 声明 | 固定它的测试 / 证据 |
| --- | --- |
| 根闭包 13 文件、仅 `@agentix-e/cortex-core`、无 `node:`；失败夹具能抓到内置模块 | `packages/cortex-ai/src/__tests__/entry-surface.test.ts`；`tools/entry-guard.mjs`（含 `--self-test`） |
| 四个入口与离线入口不携带 HTTP 客户端 | 同上（`forbidFiles` 与 `forbiddenFilesIn` 正/负向断言） |
| `buildChatBody` 字段与 thinking 转发 | `packages/cortex-ai/src/__tests__/llm.test.ts` |
| `complete()` 合法空答、`completeReading` 的 `contentPresent`/`finishReason` | `packages/cortex-ai/src/__tests__/openai-compatible-empty-body.test.ts` |
| 逐调用 `UsageCall` 经适配器到观察者、无 model 时缺省、账本 `entries()` 副本与聚合一致性 | `packages/cortex-ai/src/__tests__/usage-call-entry.test.ts` |
| `parseUsage` 缺失/非法/子集规则，进程账本与 `usageDelta` | `packages/cortex-ai/src/__tests__/usage.test.ts`、`usage-answer-chars.test.ts`、`usage-truncation.test.ts` |
| 重试拒绝四类、`retry-after-beyond-budget` 仍摊出 `retryAfterMs`、`parseRetryAfterMs` | `packages/cortex-ai/src/__tests__/retry.test.ts` |
| `pacer` 固定在测试中返回脚本化等待、不计入预算 | `packages/cortex-ai/src/__tests__/pacing.test.ts`、`retry.test.ts`、`embedding-pacing.test.ts` |
| `CachingEmbedding` 统计与逐字节命中 | `packages/cortex-core/src/__tests__/embedding-cache.test.ts`（算法在 core，`cortex-ai` 仅包装）与 `packages/cortex-ai/src/__tests__/embedding-pacing.test.ts` |
| 向量索引过滤先于 top-k 与 `cosineSimilarity` 一致 | `packages/cortex-core/src/__tests__/vector.test.ts` |
| `retrieveStepwise` 零调用对照、stop 规则、字符账、`StepwiseOptionsError` 字段 | `packages/cortex-ai/src/__tests__/agent/loop.test.ts`、`agent/stop.test.ts` |
| 并发归因在写入端（三参转发与 `AsyncLocalStorage` 作用域） | `packages/cortex-eval/src/__tests__/usage-by-side.test.ts`、`bench-memory-arm.test.ts` |

### 与 `nova-db-docs` 断言 `L1`–`L7` 的对应

| 断言 | 本仓对应测试 | 本轮后的变化 |
| --- | --- | --- |
| `L1` 闭包 13 文件、唯一说明符 `@agentix-e/cortex-core`、无 `node:` | `entry-surface.test.ts` 新增精确定长/单说明符断言 + 失败夹具 | 从“运行时可观察”变成 `pnpm test` 门禁 |
| `L2` 真实本地 HTTP 端点 + wire body 在 `thinking` 两态下一致 | `llm.test.ts`、`provider-content-refusal.test.ts` 与传输测试 | 契约页明确 `temperature` 不被 thinking 隐式删除 |
| `L3` 两个 `createUsageTally()` 独立、`snapshot()` 形状 | `usage.test.ts`、`usage-call-entry.test.ts` | 新增 `entries()` 与三参观察者；字段名为 `truncatedCalls` |
| `L4` 429 `retry-after: 0` 后 200 的 `{attempts:2, retried:1}`、`parseRetryAfterMs` | `retry.test.ts` | 结果表与 `refusal.retryAfterMs` 语义写入契约 |
| `L5` 5 文本 2 store hit / 3 embedder call / 命中逐字节一致 | `packages/cortex-core/src/__tests__/embedding-cache.test.ts` | 统计字段补上 `batchRepeats` 的说明 |
| `L6` 3 条索引、tag 过滤 2 条、`score` 与 `cosineSimilarity` 差 <1e-9 | `packages/cortex-core/src/__tests__/vector.test.ts` | 明确“过滤先于 top-k”的次序与有符号范围 |
| `L7` `maxSteps:0` 零调用 `stop:'step-limit'`、负数 `maxSteps` 抛错 | `agent/loop.test.ts` | 抛出具名 `StepwiseOptionsError`（带 `option`/`value`） |

## 10. 与 issue 原述不一致处的订正

1. **`buildChatBody` 不在 thinking 开启时删除 `temperature`**（§3）——两字段按入参各自出现。
2. **`createUsageTally().snapshot()` 的截断字段名是 `truncatedCalls`**，不是 `truncated`（§5）。
3. **`./agent` 入口当前导出不止两个运行期符号**（§1.2）——`retrieveStepwise` 与
   `composeAgentPrompt` 是两个核心调用；另有 §1.2 列出的辅助函数与 `StepwiseOptionsError`。
4. **`retryableFetchWithStats` 没有顶层 `retryAfterMs`**——它在 `refusal.retryAfterMs` 上，且只
   在可重试响应未被重试时出现（§4）。
5. **`CachingEmbedding` 的统计还包含 `batchRepeats`**（§6）。
6. **`entry-guard.mjs` 原先漏掉裸副作用 `import 'node:fs'`**——本轮由失败夹具抓到并修复正则，
   契约的闭包保证因此覆盖该写法（§2）。

## 11. 本轮门禁读数（2026-12-15，§236.225）

- `cortex-ai` 包测试：**28 文件 / 483 例全绿**；包覆盖率全文件四维 **100 / 100 / 100 / 100**
  （`usage.ts`、`llm/openai-compatible.ts`、`agent/loop.ts` 均 100）。
- 新增测试：`usage-call-entry.test.ts` 6 例、`openai-compatible-empty-body.test.ts` +4 例、
  `agent/loop.test.ts` +1 例、`entry-surface.test.ts` +2 例（含失败夹具）。
- 导出普查：新增 3 个 host-facing 类型（`CompletionReading`、`UsageCall`、
  `StepwiseOptionsError`）登记进 `core-llm-node-surface` 理由并以基线记录，**748 → 751** 已知
  孤儿、无新增未登记孤儿。
- 发布元数据：`publish-metadata --check` 5 包 × 11 规则 **0 红**；`test_publish_metadata.py`
  的 `files == ["dist"]` 断言先失败（`files` 曾加入 `CONSUMERS.md`），按根因回退为只发布 `dist`，
  没有放宽测试；契约文档留在包内同仓位置。
- 评估侧观察者改为三参转发（`cortex-eval/src/usage-by-side.ts`），`usage-by-side.test.ts` 14 例、
  `bench-memory-arm.test.ts` 228 例全绿。
