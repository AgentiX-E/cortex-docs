# 消费契约：证据绑定的问答面、引用契约与评估协议

本文是 Cortex 记忆层“问答面”的消费方契约：一个宿主或独立评估器调用 `@agentix-e/cortex-memory`
与 `@agentix-e/cortex-eval` 时，可以固定依赖哪些形状、哪些拒绝语义、哪些路由与闸门行为，以及
如何把一次回答放进可复核的评估协议。所有形状与行为以 `AgentiX-E/cortex#7` 的实现与测试为准，
关键断言在各节末尾给出对应测试文件或测试用例；本文不使用任何消费方的专有名称、schema 或错误码。

问答面是**加法面**：既有的 `answer(...)` / `answerSessions(...)` 等返回 `string | null` 的方法
语义逐字节不变；`answerEnvelope` / `retrieve` 在其上把原本已经产生但被丢弃的事实（路由、检索
普查、引用验证、提示词摘要、用量）放回一个可审计的记录里。

## 1. 答案契约（AnswerEnvelope）

`CortexMemory.answerEnvelope(question, options)` 返回 `AnswerEnvelope`，它也由
`CortexMemory.retrieve(question, options)` 的只读契约支撑。字段如下：

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `status` | `'answered' \| 'abstained' \| 'declined'` | 三态；`answered` 包括空串答案，空串仍是答案 |
| `reason` | 六值闭集，见下 | 仅 `abstained` / `declined` 出现 |
| `answer` | `string?` | 仅 `answered` 出现；已剥去行内引用标记 |
| `citations` | `readonly Citation[]` | 总是数组；`citationsEnabled` 区分“未启用”与“启用了但没引用” |
| `citationsEnabled` | `boolean` | 是否给提示词追加了引用指令 |
| `citationVerdicts` | `readonly CitationVerdict[]` | 与 `citations` 下标一一对齐的验证判决 |
| `citationCensus` | `EnvelopeCitationCensus` | 聚合判决：`ok:true` 或 `{ok:false, refusal, index, detail}` |
| `corpusFingerprint` | `string?` | 声明语料的指纹（启用引用且语料可声明时出现） |
| `evidence` | `readonly EnvelopeEvidence[]` | 解析后的证据：`{id, sessionId, ordinal, text, score, asOf}` |
| `route` | `AnswerRoute` | 共享派发表的输出，见 §5 |
| `promptDigest` | `string \| null` | 实际送入读者的提示词的 FNV-1a 64-bit 十六进制摘要；无读者调用为 `null` |
| `retrieval` | `{candidates, admitted, delivered}` | 检索普查：作用域前候选、准入、交付数 |
| `usage` | `{promptTokens?, completionTokens?}?` | 调用方计量回调或读者 `lastUsage()` 提供 |
| `asOf` | `number` | 答案事实所依据的时点；缺省为实例注入的 `now`，可由选项覆盖 |
| `detail` | `string?` | 类型化 decline 的自然语言说明（不参与机器判断） |

`reason` 是闭集，每一项对应一句 `ANSWER_REFUSAL_MEANING`：

| reason | 何时出现 | 是否调用读者 |
| --- | --- | --- |
| `no-evidence` | 语料为空，或准入后无可交付证据 | 否（`retrievalGateRoutes` 闸门关闭或空语料短路） |
| `below-threshold` | 机器弃答闸门将最优准入证据判在阈值以下 | 否 |
| `out-of-scope` | 未提供合法 scope，或 scope 排除了这些行 | 否 |
| `policy-denied` | 宿主策略端口对全部可读行拒绝 | 否 |
| `no-answer` | 读者被询问但未给出可展示答案（模型弃答，或引用策略拒绝） | 是 |
| `provider-error` | 读者抛错；错误消息进入 `detail` | 是 |

与旧接口的兼容关系：

- `null` 弃答在信封中是 `abstained`（`reason: 'no-answer'`），不是 `declined`；`''` 是 `answered`
  且 `answer === ''`；`declined` 表示产品在没有可展示答案时拒绝，且前五种 decline（除
  `provider-error`）不消耗模型调用。
- 旧方法（`answer` / `answerSessions` / `answerTemporal` / `answerAbstention` / `answerAssistant` /
  `answerPreference` / `answerKnowledgeUpdate`）返回类型与已发布读数不变；`lastDeclineReason()`
  在信封之外也可读最近一次 decline 的 reason，无 decline 为 `null`。
- 启用引用（`citations: true`）而引用策略为 `'report'` 时，未解析的引用留在信封中并带判决；
  `citationPolicy: 'decline'` 时整条回答变为 `declined` / `reason: 'no-answer'`，`detail` 说明
  引用验证失败，但 `citations`、`citationVerdicts`、`citationCensus` 仍保留以便审计。

可运行中性示例（与 `cortex` 手册 §6.17 的编译示例同形）：

```ts
import type { CortexMemory, QaScope } from '@agentix-e/cortex-memory';

declare const memory: CortexMemory;
const scope: QaScope = { visibility: 'private' };

const envelope = await memory.answerEnvelope('Where did I move?', {
  scope,
  capability: 'MR',
  citationPolicy: 'report',
});

switch (envelope.status) {
  case 'answered':
    console.log(envelope.answer, envelope.citations.length, envelope.promptDigest);
    break;
  case 'abstained':
    console.log('model declined', envelope.reason);
    break;
  case 'declined':
    console.log('product refused', envelope.reason, envelope.detail);
    break;
}
```

对应测试：`packages/cortex-memory/src/__tests__/q-a-surface.test.ts`（三态、六 reason、空串答案、
`asOf`、`promptDigest`、`usage`、路由与闸门）与 `envelope.test.ts`。

## 2. 引用契约

引用沿用 `@agentix-e/cortex-core/ontology` 的同一套词汇：`declareCorpus`、`verifyCitation`、
`verifyCitations`、`Citation = {span, quote, offset?}`、`CiteRefusal` 与 `CITE_MEANING`。答案路径
把行内标记 `[[quote]]` 或 `[[#N|quote]]` 解析为 `InlineCitation`（`#N` 为交付证据列表的第 N 项，
从 1 起；`[[|quote]]` 视为未指明 span），逐条在**本次交付的 evidence** 声明的语料上验证。

语义规则：

1. **引文包含**：`quote` 必须是所声明 span 文本的连续子串，按原样逐码元匹配；空或纯空白引文拒绝。
2. **位置偏移**：`offset` 是 `quote` 在 span 文本中的起始偏移（0 基、UTF-16 码元、与 JavaScript
   字符串一致）。未给 `offset` 且引文在 span 中只出现一次时验证通过；出现多次时拒绝为
   `ambiguous-quote`，除非 `offset` 精确命中某一出现位置。引文包含重叠出现（如 `aaa` 中 `aa` 在
   0 与 1）。
3. **解析优先**：带 span 或 `#N` 的引用解析到具体 span 后校验；不带 span 的引用在全部声明 span 中
   查找唯一持有者，零个为 `quote-absent`，多个为 `ambiguous-quote`，唯一则记录该 span 与偏移。
4. **语料指纹绑定**：`declareCorpus` 产生 `corpus.fingerprint`；调用方可用
   `expectedCorpusFingerprint` 绑定先前记录的语料。不匹配时每条引用都拒绝为 `corpus-moved`，
   不重编号、不隐藏，`census.index = null`。
5. **不静默删除**：未通过验证的引用仍以它写下的 `{span, quote}` 留在 `envelope.citations` 中
   （无 span 时为 `''`），判决在 `citationVerdicts[i]`，聚合在 `citationCensus`。读者启用了引用
   但没写任何引用时，`citations` 为空且 `citationCensus.ok === true`、`checked: 0`。

六种引用拒绝（`CiteRefusal`）的精确行为：

| refusal | 触发条件 | 判定结果 |
| --- | --- | --- |
| `not-a-citation` | 形状不合法（缺 span/quote 或类型不对），或答案路径声明的语料本身无效（重复 span id 等） | 拒绝该条；语料无效时全部引用与聚合均为 `not-a-citation`，`corpusFingerprint` 为空串 |
| `unknown-span` | 指定 span 不在声明语料中（含 `#N` 越界后保留为字面 span） | 拒绝该条，`citation.span` 保留原名 |
| `empty-quote` | `quote.trim() === ''` | 拒绝该条；空引文可被任意 span 满足 |
| `quote-absent` | 引文不在指定 span 中；或未指定 span 且在全部 span 中都不出现 | 拒绝该条；未指定 span 时 `citation.span === ''` |
| `ambiguous-quote` | 引文在一个 span 中出现多次且未给 `offset`；或未指定 span 且多个 span 持有 | 拒绝该条；多个持有者时 `citation.span === ''` |
| `offset-mismatch` | 引文存在但给定 `offset` 不是任何出现位置的起点 | 拒绝该条，`detail` 列出真实起点 |

信封另有第七种聚合级拒绝 `corpus-moved`（`EnvelopeCitationRefusal = CiteRefusal | 'corpus-moved'`），
它不是 `cite` 验证器的新增拒绝码，而是语料指纹不匹配时的信封级判决。

回归测试：`packages/cortex-eval/src/__tests__/citation-verifier-regression.test.ts` 覆盖合法引文、
空引文、未知 span、缺失引文、歧义引文、偏移不匹配与 `not-a-citation`；信封级测试在
`packages/cortex-memory/src/__tests__/envelope.test.ts` 与 `q-a-surface.test.ts`。

## 3. 外部读者的检索契约

`CortexMemory.retrieve(question, options)` 是只读检索契约；它与答案路径共享同一套输入、同一排序与
同一普查：

- 输入：`{question, scope?, policy?, visibilityOf?, k?, capability?, questionType?}`。`k` 必须是正
  整数；否则在读取语料前抛错（防止“深度 0 的检索报告成功但什么都没找到”）。缺省 `k` 返回全部
  准入项。
- 输出：`RetrievalReading`，成功为 `{ok:true, route, items, census}`；作用域拒绝为
  `{ok:false, refusal: 'out-of-scope' | 'policy-denied', detail, route, items: [], census}`。
  `items` 是按 `score` 降序稳定排序的 `EnvelopeEvidence[]`，含 `id`（span id，等于语料轮次
  `sessionId/paddedOrdinal`）、`sessionId`、`ordinal`、`text`、`score`、`asOf`。
- 确定性：相同语料、相同输入与相同实例的时间注入返回逐字段相等的结果；查询至少执行：读语料 →
  作用域/策略过滤（排序前）→ 相关度排序 → 截断 `k`。
- 不变量：`answerEnvelope` 内部先调用 `this.retrieve`，把返回的 `items` 原样作为证据与提示词输入；
  因此同一问题、同一 scope/policy 下，外部读者看到的前 k 条与答案路径使用的证据完全一致，差异只能
  来自读者模型本身，不能来自两套检索。

UI / 审计用例（中性）：

```ts
import type { CortexMemory, PolicyPort, QaScope } from '@agentix-e/cortex-memory';

declare const memory: CortexMemory;
const scope: QaScope = { visibility: 'shared', tenant: 't1', purpose: 'support-review' };
const policy: PolicyPort = {
  read: (row, readScope) =>
    readScope.tenant === 't1' && row.visibility === 'shared' ? 'allow' : 'deny',
};

// UI 面板只需要证据：不调用模型，也不产生账单。
const panel = await memory.retrieve('What changed in the billing plan?', { scope, policy, k: 5 });
if (panel.ok) {
  for (const item of panel.items) console.log(item.id, item.score, item.asOf, item.text);
} else {
  console.log('refused before reading any row:', panel.refusal, panel.detail);
}
```

对应测试：`packages/cortex-memory/src/__tests__/q-a-surface.test.ts` 的 `retrieve` 分组（排序、`k`
拒绝、确定性、作用域/策略拒绝、共享范围仅读共享行、私有行泄漏为硬错误）与
`packages/cortex-memory/src/__tests__/scope.test.ts`。

## 4. 作用域与策略输入

作用域描述符是中性、与宿主无关的 `QaScope`：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `visibility` | `'private' \| 'shared'` | 必需；读者可见性，缺省/非法 fail-closed |
| `tenant` | `string?` | 租户标识；若给出必须非空 |
| `task` | `RowVisibility?` | 任务级可见性，与读者可见性分开时由宿主解释 |
| `subject` | `Record<string, string[]>?` | 主体声明/属性，Cortex 不解释 |
| `purpose` | `string?` | 读取目的，Cortex 不解释 |
| `context` | `string?` | 宿主策略可读的调用上下文，Cortex 不解释 |

宿主谓词端口是 `PolicyPort`（`read(row, scope) => 'allow' | 'deny' | 'out-of-scope'`）与
`VisibilityOf`（`(row) => 'private' | 'shared'`）：

- **排序前评估**：`applyScope(candidates, scope, {policy, visibilityOf})` 在相关度排序之前逐行运行；
  `visibilityOf` 缺省时每行视为 `private`。
- **fail-closed**：未提供 scope 或 scope 不合法 → `out-of-scope`，零模型调用；`shared` 作用域只读
  `visibilityOf` 标为 `shared` 的行；所有行被策略拒绝时，若存在 `out-of-scope` 行则报
  `out-of-scope`，否则报 `policy-denied`；零模型调用。
- **私有行泄漏是硬错误**：在 `shared` 作用域中若策略返回 `allow` 但行可见性为 `private` 且提供了
  策略端口，`applyScope` 抛 `ScopeError`（`code: 'scope-violation'`），而不是把它放进共享提示词。
  没有策略端口时，该行被计数为 `denied` 并跳过。
- **Cortex 不内置策略引擎**：只携带中性描述符、逐行调用宿主端口并做可见性/拒绝的机械组合；租户
  语义、主体解析、目的约束由宿主实现。
- **两条边界不同**：披露边界（`DisclosureSession` 的 `evidence()` / `check()` / `cards()`）管理
  写入侧的卡片生命周期、发布与擦除；问答作用域（`answerEnvelope` / `retrieve` 的 `scope` + `policy` +
  `visibilityOf`）管理读取侧的准入与过滤。前者回答“哪些句子被允许跨边界发布”，后者回答“本次读取
  可见哪些行”；二者都不替代对方的保证。

对应测试：`scope.test.ts` 与 `q-a-surface.test.ts`。

## 5. 路由与弃答契约

能力→答案方法的派发只有**一份事实源**：`@agentix-e/cortex-core` 的 `ANSWER_DISPATCH`（有序列
表）与 `answerRouteFor({capability, questionType})`。产品适配器 `products/cortex-memory` 的
`product-provider.ts` 与评估侧 `packages/cortex-eval/src/benchmark.ts` 都消费该函数；对等测试
`packages/cortex-eval/src/__tests__/capability-route-parity.test.ts` 穷举 `IE/MR/KU/TR/ABS` × 五类
questionType 并断言两侧调用同一个方法。此前两处各写一条 `if/else` 链，先后顺序（`ABS` 高于
`single-session-assistant`，`MR/TR` 高于 questionType，preference 最后）一旦改动就会让评估臂与
产品臂分叉；现在顺序是数据，改动会让对等测试变红。

| 路由 | 触发条件（按序首个命中） | 读者契约 | 机器弃答闸门 | 空语料 | 最大读者调用（默认配置） |
| --- | --- | --- | --- | --- | --- |
| `multi-session` | capability `MR` | 会话感知提示词，按会话组织证据 | 仅当 `retrievalGateRoutes` 包含该路由 | 0 调用，`declined/no-evidence` | 1（同一路由重试/审计选项可增加） |
| `temporal` | capability `TR` | 时间感知提示词，可带 `questionDate` | 同上 | 0 调用，`declined/no-evidence` | 1 |
| `abstention` | capability `ABS` | 弃答专用提示词 | **默认包含**（`retrievalGateRoutes` 缺省为 `['abstention']`） | 0 调用，`declined/no-evidence` | 1 |
| `assistant` | questionType `single-session-assistant` | 助手轮次提示词 | 仅当该路由被列入 `retrievalGateRoutes` | 0 调用，`declined/no-evidence` | 1 |
| `knowledge-update` | questionType `knowledge-update` | 知识更新提示词，处理被替代值 | 同上 | 0 调用，`declined/no-evidence` | 1 |
| `preference` | questionType `single-session-preference` | 偏好提示词 | 同上（`TURN_CAP_ROUTES` 不含 preference，机器闸门按其自身路由判定） | 0 调用，`declined/no-evidence` | 1 |
| `flat` | 以上都不匹配 | 平坦单会话提示词 | 仅当该路由被列入 `retrievalGateRoutes` | 0 调用，`declined/no-evidence` | 1 |

说明：

- “闸门”指 `retrievalGateRoutes?: readonly TurnCapRoute[]`：缺省 `['abstention']` 保持历史
  “只对 abstention 路由做机器证据阈值判断”；空数组表示所有弃答都由模型决定；某路由在闸门内且准入
  证据未过阈值时，`0` 次读者调用并得到 `declined / below-threshold`；闸门在路由内但证据通过阈值
  时，至多 1 次读者调用；任一配置的默认最大读者调用均为 1（开启 `replyRepair` / `reviewPass` /
  `selfConsistency` 会按各自选项增加，属于命名配置而非默认）。
- 空语料（或无准入证据）短路为 `declined / no-evidence`，0 次读者调用；该行为每路由都有测试。
- 七条路由的读者方法仍导出给直接调用者；`preference` 与六个 `TURN_CAP_ROUTES` 的区别是历史原因，
  两者都经 `answerRouteFor` 派发。

**`multiStep` 标志（评估臂）**：`cortex-eval` 的 `CortexMemoryArmOptions` 增加可选
`multiStep?: 0 | 1`，环境变量 `CORTEX_MEMORY_MULTI_STEP` 只接受 `'0'`、`'1'` 或未设置（其他值在
解析时抛错）；值投影进 artifact 的 `memoryArmConfig.multiStep`。缺省不出现该字段，默认读数不变。

- `0` 是**逐字节对等的对照**：`withMultiStep(base, {multiStep: 0, ...})` 对所有调用委派给已注册臂，
  答案、提示词、访问器与直接调用 base 完全一致，不调用读者决策循环。
- `1` 是**仅 `multi-session` 路由的一步干预**：只在该路由的 `answerSessions`（且 sessions 非空）上把
  `retrieveStepwise(question, {maxSteps: 1, ...})` 的选中集通过注册渲染器合成最终提示词；其他路由
  原样委派，干预不能触及未被命名的地方。
- 读数与裁决：`summarizeMultiStepTraces` 汇总 `{questions, queries, stepsWithNewTurns, newTurns,
  calls, promptChars}`；`assertMultiStepInstrumented` 要求 `queries > 0` 且至少一步
  `newTurns > 0`，否则抛 `multi-step instrumentation failed`（`instrumentation-failed`，是作废跑而
  非负结论）；`evaluateMultiStepArm` 用配对精确 McNemar 与提示词 token 成本比，按预注册条
  `MULTI_STEP_BAR = {minDeltaQuestions: 3, alpha: 0.05, maxCostRatio: 1.3}` 给出
  `adopted | negative | instrumentation-failed`，任一条件不满足即 `negative`（未通过不得采用）。

对应测试：`capability-route-parity.test.ts`、`multi-step-arm.test.ts`、
`packages/cortex-memory/src/__tests__/q-a-surface.test.ts`（闸门与空语料）。

## 6. full profile 的操作说明：擦除 token 与 `forget()`

`ERASURE_TOKEN`（值 `'erase-permanently'`）从 `@agentix-e/cortex-core` 导出，并在
`@agentix-e/cortex-memory` 包根重新导出；消费者无需硬编码字符串或深入内部子路径。

```ts
import { assembleMemory, ERASURE_TOKEN } from '@agentix-e/cortex-memory';
import { SqliteStorage } from '@agentix-e/cortex-storage/sqlite';
import type { LLM } from '@agentix-e/cortex-core';

declare const llm: LLM;
const installation = assembleMemory({
  llm,
  now: Date.UTC(2026, 0, 1),
  storage: new SqliteStorage({ filename: './private.db' }),
  shared: new SqliteStorage({ filename: './shared.db' }),
  profile: 'full',
});
const session = installation.disclosure;
if (session !== undefined) {
  const { record } = await session.forget('card-id', {
    acknowledge: ERASURE_TOKEN,
    reason: 'user-request',
  });
  console.log(record.removed); // { facts, cards, releases, vectors, turns }
}
```

`forget(id, {acknowledge, reason})` 的 `acknowledge` 必须是 `ERASURE_TOKEN`，否则拒绝并打印将销毁
什么；`reason` 是 `'user-request' | 'retention-policy' | 'correction'` 闭集（避免把自由文本写进
墓碑）。

**删除与保留**：

| 表面 | `forget()` 行为 |
| --- | --- |
| 私有/共享证据与导出 | 不再可见；卡片变墓碑 |
| 卡片自身 | 墓碑保留时间线与 id，内容清空；不能再 `accept`/`edit`/`dismiss`/`refresh`/`attach` |
| id | 永久失效；再次以同 id 写入会抛错 |
| 向量缓存 | `record.removed.vectors` 计数实际删除的条目；其他句子的向量保留 |
| 语料轮次 | `record.removed.turns` 计数删除的轮次；依赖 `deps.turns` 与 `Corpus` 实现的同一 `TextEraser` 契约 |
| 审计日志 | 每次擦除记录一条：原因、时间、各表面移除数量，不含原句 |

**对答案路径与向量缓存的影响**：擦除后，`retrieve` / `answerEnvelope` 及旧 `answer*` 方法读取到的
语料不再包含被擦除轮次，已建立索引的实例按同一 `Corpus` 读取最新轮次；检索不会返回已删文本。向量
缓存通过同一 key 函数（`<fingerprint>\0sha256(text)`）删除，不会因缓存命中让已擦除文本继续参与
排序。擦除不回溯已经发给模型的提示词或供应商请求日志，也不清除宿主持有的副本；这属于部署边界，
契约只承诺本进程拥有的存储表面。相关测试：
`packages/cortex-memory/src/__tests__/disclosure-erasure.test.ts` 与 `assemble.test.ts`。

## 7. 评估协议

本节定义确定性评估工具、报告规则与统计口径；任何 SOTA 或采纳主张必须满足本节的**声明规则**与
**基线协议**。

### 7.1 数据集范围

| 评测集 | 用途与口径 |
| --- | --- |
| LongMemEval-S | 500 题 × 4 遍，同一读者、同一固定判官、同一预算档；逐能力（IE/MR/KU/TR/ABS）报 n 与分辨率 |
| MemoryAgentBench | 准确检索、测试时学习、长程理解、选择性遗忘/冲突消解四个能力组分别报告 |
| BEAM | 长程记忆与事实一致性，按官方切分 |
| STATE-Bench | `pass^5`、UX 指标、每任务成本 |
| HotPotQA | supporting-fact 级 recall/precision 及联合答案准确率 |
| ALCE / AIS / RAGTruth / LitQA2 | 引用与归因：ALCE 句级引用 recall/precision、AIS 式 “According to P, s” 归因、RAGTruth 幻觉/groundedness 标注、LitQA2 引用 F1（含约束解码与提示两种设定） |
| BEIR | 检索：Recall@k、MRR、nDCG@10；多数据集宏均值与逐集配对 |
| LoCoMo | 仅在显式标注其审计局限（ auditor 口径与可复核性缺口）时报告，不作单独 SOTA 依据 |

### 7.2 指标

准确率类：EM、token F1、abstention-aware accuracy（正确弃答计对、该答未答计错）、false-abstain
rate（可答题被弃答比例）、`pass^k`（多次独立通过的联合概率）。引用与归因类：citation recall、
citation precision、sentence coverage、AIS 式 attribution、groundedness/hallucination AUROC 与
unsupported-claim 计数。成本与延迟：prompt tokens/问、completion tokens/问、tokens/正确回答、
端到端延迟、每任务成本。

引用质量工具是确定性的、无模型的：`scoreCitationQuality(envelope, {supportThreshold?,
sentenceCitations?})` 在 `declareCorpus`/`verifyCitation` 之上给出句级支持度、`citationPrecision`、
`citationRecall`、`supportedSentences`、`supportedCitations`、`aisAttribution`、`unsupportedClaims`、
`uncitedClaims`；词面支持度按内容词匹配比例计算（默认阈值 0.5，可配 `(0, 1]`）。双判官审计
`dualJudgeAudit(first, second, bar?)` 以 `JUDGE_AUDIT_BAR = {minAgreement: 0.9, minKappa: 0.6}` 为
门槛，返回 `{n, agreed, agreement, kappa, disagreements, passed, reasons}`；判官必须与读者分离并
固定版本，低于门槛的读数不得引用，误接受率按抽样审计单独报告。

### 7.3 统计口径

- 同一批问题上的两臂比较用**配对精确 McNemar**（两侧不一致题的二项精确检验；`mcnemarPValue(b, c)`
  以不对称改进/回退方向计 p），不用独立比例检验。
- 多假设比较用 **Holm** 校正控制 family-wise error；报告原始 p 与校正后结论。
- 区间估计用**配对 bootstrap 95% CI**（同问题对重采样）与 **Cohen's dz**；单比例用 **Wilson 区间**。
- 判官审计：判官与读者分离、版本固定并与读者身份一起写入 artifact；审计样本按预先声明的抽样率；
  误接受率超过门槛或一致率/kappa 未过 `JUDGE_AUDIT_BAR` 的读数标记为不可引用。

### 7.4 声明规则

1. 单数据集声明必须写明单一数据集、同一读者（供应商/型号/参数）、同一固定判官、同一预算档；
   跨数据集只能报宏均值并逐集列出。
2. 每条主张带 `[product]` 或 `[product+instrument]` 后缀：前者只含产品默认路径可复现的能力，后者
   依赖评估侧仪器或非产品默认配置，二者不可混写在同一行。
3. 逐能力表必须带每格 `n` 与分辨率（最小可认证效应，通常由同臂多次重复的离散度决定），不得只
   报总体均值。
4. 厂商自报数字没有复现条件与独立证据时只能标为 vendor claim（grade C 及以下），不能作为 SOTA
   证据；与独立复现数字分开列示。
5. 任何机制采用前必须有预注册主假设与负裁决规则；未达条即关闭该方向或保持关闭。

### 7.5 基线协议

- **0-step parity**：在报告任何新机制前，先证明对照/0 步配置与已注册臂在逐题答案与提示词上字节
  对等；否则差值不可归因。
- **负裁决规则**：预注册的条（最小提升题数、精确 McNemar `p < alpha`、成本上限、无能力下降）任一
  不满足即判 negative，默认保持关闭，不改写条后再读同一份数据。
- **成本上限**：任何 SOTA 主张须满足 `<= 6,000` prompt tokens/问；超过该上限的读数只能作为
  准确率上界/成本前沿的另一端报告，不能同时主张 SOTA。
- **预注册**：每个机制先写主假设、条、成本上限与停止规则，再派发付费运行；仪器失败
  （如 `trace.queries === 0`）判为作废跑而非负结论或正结论。

## 8. 基线与差距重述（`[product]` vs `[product+instrument]`）

| 读数 | 口径 | 条件 | 现状 |
| --- | --- | --- | --- |
| **93.40% @ 7,346 prompt tokens/问** | `[product]` | LongMemEval-S 500×2 遍，`45760081761`，`resolution: layered`，注册读者与判官、相同预算档；逐能力均值 IE 95.00 · MR 88.43 · KU 93.06 · TR 94.88 · ABS 100 | 已发布产品臂 |
| 93.05% @ 7,326 | `[product]` | 同一注册配置，`48098500569`，四遍，`layered`（第二组四遍 92.95%） | 注册臂复现 |
| 91.25% / 91.05%（9,201 token） | `[product]` | 旧渲染（`'raw'`）与 2026-12-12 前发货口径，`43140878641` / 早前运行 | 历史基线，已被 93.40% 替代，不再作为当前发货读数 |
| **Maximem Synap 95.6% @ 7,400** | 竞品独立/厂商报告（按台账 grade） | LongMemEval-S，同口径 | 与 cortex 差 **−2.2 点（≈11 题）**，成本几乎相同（7,346 对 7,400） |
| Exabase M-1 96.40% | vendor claim，grade C | Gemini 3 Flash 厂商稿 | 榜首差 3.0 点，仅作 vendor 行 |
| 独立复现前沿 86.5% / 85.8% | 第三方复现（Redis / memoricai） | 公开可复核条件 | cortex 在其上约 7 点 |

**结论**：以已复现与可复核口径，cortex 当前**不是 SOTA**——对 Maximem Synap 差 2.2 点且成本近似
相同；对榜首 vendor 数差 3.0 点；并且 7,346 token/问超过 6,000 成本上限，因此即使准确率追平也不能
在现行声明规则下同时主张“低成本的 SOTA”。已发布读数属于 `[product]`；引用质量评分、多步探针与
消融仪器读数属于 `[product+instrument]`，不得混入 `[product]` 行。

**尚未进入产品默认的机制**（以 #7 编号验收项对应）：

| 机制 | 状态 | #7 验收项 |
| --- | --- | --- |
| 结构化答案信封与六种弃答 reason | 已进入产品公共 API（非默认改变旧方法） | 验收 1、5 |
| 引用验证（`citations: true` 时启用，默认关） | 产品可选开关，默认逐字节不变 | 验收 2 |
| 只读检索契约与作用域/策略端口 | 已进入产品公共 API | 验收 3、6、7 |
| 多步检索（`multiStep`） | 评估臂可选标志（默认关），产品默认未启用 | 验收 8 |
| 引用质量评估工具（ALCE 风格 recall/precision、AIS 归因、双判官审计） | 评估侧工具，非产品默认 | 验收 9 |
| 成本上限（≤6,000 prompt tokens/问） | 当前读数 7,346 未达标 | 路径 R0–R3 |

路线优先级与验收映射（与 `07-sota-v4-review-and-plan.md` 的 R0–R3 一致）：

| 优先级 | 内容 | #7 验收项 | 目标 |
| --- | --- | --- | --- |
| **R0** | 口径、判官审计、声明规则、0-step 对等与负裁决 | 验收 1–4、8–10（契约/对等/中立） | 保证每个数字可归属、可复核 |
| **R1** | 产品化问答面：信封、引用、作用域策略、擦除 token、单一路由源 | 验收 1–7 | 宿主可直接消费证据与拒绝原因 |
| **R2** | 机制增益：多步检索、引用质量闭环、成本压缩到 ≤6,000 token/问 | 验收 8、9 | 从 93.40% @7,346 向 Synap 95.6% 收窄并压成本 |
| **R3** | 结构化引用与多步默认化的产品化（仅当 R2 达到预注册条） | 验收 8 后的默认化路径 | 不破坏旧读数、不写死配置 |

## 9. 中性一致性示例与测试向量

以下向量不依赖任何消费方数据，可直接复制进测试：

```ts
import {
  declareCorpus,
  verifyCitation,
  type CiteRefusal,
} from '@agentix-e/cortex-core/ontology';

const corpus = declareCorpus([
  { id: 's1', text: 'The user moved to Berlin in March and adopted a dog named Biscuit.' },
  { id: 's2', text: 'The invoice was paid twice; the invoice was paid twice.' },
]);
if (corpus.ok) {
  const ok = verifyCitation(corpus.corpus, {
    span: 's1',
    quote: 'moved to Berlin in March',
  });
  console.log(ok); // { ok: true, span: 's1', offset: 9, occurrences: 1 }

  const refusals: CiteRefusal[] = [
    'not-a-citation',
    'unknown-span',
    'empty-quote',
    'quote-absent',
    'ambiguous-quote',
    'offset-mismatch',
  ];
  const ambiguous = verifyCitation(corpus.corpus, { span: 's2', quote: 'paid twice' });
  console.log(ambiguous); // { ok: false, refusal: 'ambiguous-quote', detail: ... }
  const pinned = verifyCitation(corpus.corpus, { span: 's2', quote: 'paid twice', offset: 21 });
  console.log(pinned.ok, refusals.length); // ambiguous 可用 offset 精确钉住
}
```

作用域拒绝向量（`applyScope`）：非法/缺失 scope → `{ok:false, refusal:'out-of-scope'}`；
`shared` scope 遇 `private` 行且有 `PolicyPort` → 抛 `ScopeError`（`scope-violation`）；无策略端口时
该行被拒并计入 `denied`；全部行被拒时依据是否存在 `out-of-scope` 行给出 `out-of-scope` 或
`policy-denied`。答案信封向量：未启用引用时 `citationsEnabled: false`、`citations: []`；启用引用但
读者未写标记时 `citationsEnabled: true`、`citations: []`、`citationCensus: {ok:true, checked:0,
resolved:0}`；`expectedCorpusFingerprint` 不匹配时所有判决为 `corpus-moved` 且 `citations` 保留
原文。

对应测试文件（产品侧）：`cortex-core/src/__tests__/ontology/ontology-session.test.ts`、
`cortex-memory/src/__tests__/scope.test.ts`、`envelope.test.ts`、`q-a-surface.test.ts`；
评估侧：`citation-quality.test.ts`、`citation-verifier-regression.test.ts`。

## 10. 中立性与门禁

本文与所有产品文档遵守消费方中立：`tools/neutrality-check.mjs` 以闭集词表扫描 `docs/**` 与
`README.md`，命中数为 0 才允许合并。撰写/修订本页后运行：

```bash
node tools/neutrality-check.mjs
node tools/neutrality-check.test.mjs
tools/check-analysis-record.sh
```

文档中不出现任何消费方专有名称、宿主 schema、宿主断言名或宿主错误码；中性示例统一使用
`@agentix-e/cortex-*` 公共导出与占位数据。
