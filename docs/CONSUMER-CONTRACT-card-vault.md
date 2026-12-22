# 卡库消费契约：在 `@agentix-e/cortex-core` 上构建可移植的卡片库（card vault）

本文是面向外部宿主的**卡库消费契约**：一个浏览器侧或本地的宿主用 `TriageWriter`、`CardQueue`、
`FederatedStorage`、`compileOntology` 与存储后端子路径构建卡片库时，可以固定依赖哪些形状、哪些状态
转移、哪些拒绝语义，以及哪些性质由测试和一致性向量钉住。本文不使用任何产品专有概念；所有事实以
`AgentiX-E/cortex` 的源码、构建产物与测试为准。

两个配套物：

- **英文已发布面**：[`AgentiX-E/cortex/docs/CARD-VAULT-CONTRACT.md`](https://github.com/AgentiX-E/cortex/blob/master/docs/CARD-VAULT-CONTRACT.md)，
  属于 `pnpm manual:check` 编译的发布面（8 页、73 个示例、91/91 选项），本页与它逐节对应；
- **可执行一致性向量**：[`AgentiX-E/cortex/docs/card-vault-vectors.json`](https://github.com/AgentiX-E/cortex/blob/master/docs/card-vault-vectors.json)
  与运行器 `cortex/tools/card-vault-vectors.mjs`（12 个向量、5 个必选类别 + `lifecycle`），由
  `cortex/tools/__tests__/test_card_vault_vectors.py`（11 测）在每次推送时执行。

## 1. 包面与支持的导入说明符

每个包的 `exports` 映射是封闭的；没有列出的路径不是公开导入，不依赖 `dist/` 内文件。

| 说明符 | 内容 | 备注 |
| --- | --- | --- |
| `@agentix-e/cortex-core` | 根 API：`TriageWriter`、`CardQueue`、`FederatedStorage`、`scopeOf`、`RULES`/`RULE_TABLE`、`Storage`/`LLM`/`EmbeddingModel` 契约 | 零 I/O，Node + 浏览器；**不导出**存储后端 |
| `@agentix-e/cortex-core/ontology` | `compileOntology`、`exportOWL`、`exportSHACL`、`toJSONLD`、`checkDl`、`compileKernel` 等 | 独立子路径，不碰本体则不必链接四元组模型 |
| `@agentix-e/cortex-storage` | 根导出为空（`export {}`） | 后端是一种选择；根入口不链接任何引擎 |
| `@agentix-e/cortex-storage/sqlite` | `SqliteStorage`（Node） | 可选 peer `better-sqlite3` |
| `@agentix-e/cortex-storage/pg` | `PgStorage`、`ensurePgSchema`（Node） | 可选 peer `pg` |
| `@agentix-e/cortex-storage/opfs`、`./opfs/worker` | `openOpfsStorage`、`openBrowserStorage`（浏览器 OPFS，Worker 支撑） | 浏览器 |
| `@agentix-e/cortex-storage/idb` | `IdbStorage`、`openIdbStorage`（浏览器 IndexedDB） | 浏览器 |
| `@agentix-e/cortex-memory` | `DisclosureSession`（`TriageWriter` + `CardQueue` 的薄壳）、`CortexMemory` | 对卡库可选；契约在 core 的低层类上 |
| `@agentix-e/cortex-ai`（`./agent`、`./local`、`./web`）、`@agentix-e/cortex-eval` | 模型供应商与评估工具 | 卡库不需要 |

**最小装配**：两个**独立**的存储实例（不是同库两张表）——`FederatedStorage` 在调用后端前会剥掉
`private/`、`shared/` 前缀，单后端会把边界的两个半边写进同一张 `facts` 表：

```ts
import { CardQueue, FederatedStorage, TriageWriter, scopeOf } from '@agentix-e/cortex-core';
import { SqliteStorage } from '@agentix-e/cortex-storage/sqlite';

const federation = new FederatedStorage({
  private: new SqliteStorage({ filename: './private.db' }),
  shared: new SqliteStorage({ filename: './shared.db' }),
});
const writer = new TriageWriter(federation, { owner: 'ana@example.com' });
const queue = new CardQueue(federation, writer);
// scopeOf('shared/facts') === 'shared'；scopeOf('cards') === 'private'
```

## 2. 生命周期（规范性）

`CardQueue` 只有六个状态：`proposed`、`accepted`、`edited`、`stale`、`dismissed`、`forgotten`。
一张卡与它的事实行、共享行共用一个 `id`。完整形状与文本见英文页 §3；规范性转移如下。

| 起点 | 操作 | 条件 / 效果 | 终点 | 拒绝 |
| --- | --- | --- | --- | --- |
| — | `open(admission)` | `admission.stored === true`、`triage.scope === 'defer'`、文本至少含一个 claim | `proposed` | 否则返回 `null`（不抛） |
| 已存在 | `open(admission)` 同 id | 幂等：返回已有行（墓碑也返回） | 不变 | — |
| `proposed` | `attach(id, proposal)` | proposal 非空，每个原子都在 `card.text` 有据；替换旧 proposal | `proposed` | `TriageError` |
| `proposed` | `accept(id)` | `text === sourceText` 或 §4 的复核写入 | `accepted`（事实升入 `shared`） | 复核拒绝时返回带 `refused` 的卡，状态仍 `proposed` |
| `accepted`/`edited` | `accept(id)` | 幂等，返回原卡 | 不变 | — |
| `proposed` | `edit(id, text)` | 非空字符串；`revise()` 写入新句 | `edited`（事实升入 `shared`） | 复核拒绝返回带 `refused` 的卡；空串 `TypeError`；其他状态 `TriageError` |
| `proposed` | `dismiss(id)` | — | `dismissed` | 其他状态 `TriageError` |
| `accepted`/`edited` | `expire()` 且 `now >= decayAt` | 事实行置 `stale: true` | `stale` | 无 `decayAt` 或未到期则跳过 |
| `accepted`/`edited` | `edit`/`dismiss`/`attach`/`refresh` | 不合法 | 不变 | `TriageError` |
| `stale` | `refresh(id)` | 清除 stale、刷新区间 | `accepted` | `TriageError` |
| `stale` | `accept`/`edit`/`dismiss`/`attach` | 不合法 | 不变 | `TriageError` |
| `dismissed` | `dismiss(id)` | 幂等，返回原卡 | 不变 | — |
| `dismissed` | `accept`/`edit`/`attach`/`refresh` | 终态 | 不变 | `TriageError` |
| `forgotten` | `get`/`list`/`toJSON`/`toMarkdown` | 返回墓碑 | `forgotten` | — |
| `forgotten` | `attach`/`accept`/`edit`/`dismiss`/`refresh` | 终态 | 不变 | `TriageError` |
| 任意 | `forget(id, { acknowledge, reason })` | token 与 reason 正确且确有存储 | `forgotten` | `TriageError`（§5） |

**仅 `proposed` 可做的操作**：`attach`、`edit`、`dismiss`；`accept` 只在 `proposed` 上带状态变化，
在 `accepted`/`edited` 上是幂等读；`refresh` 只在 `stale` 上合法。`open` 只对 `defer` 且含 claim 的
已存储准入开卡；规则已定案的准入已被 `TriageWriter` 写入目标存储，没有待答问题，`open` 返回 `null`。
`list()` 按 `createdAt` 升序、以 `id` 稳定打破同毫秒并列；`dismissed`/`forgotten` 都留在导出里
（导出即审计面）。卡上的 `text` 是抽出的 claims（空格连接），`sourceText` 永远是原始整句。

## 3. 凭证截留与宿主的脱敏义务

`TriageWriter.admit` 返回判别联合，不是布尔：

| 分支 | 形状 | 含义 |
| --- | --- | --- |
| stored | `AdmittedFact & { stored: true }` | 行已写入 `private/<table>` 或 `shared/<table>` |
| withheld | `AdmittedFact & { stored: false; withheld: { rule, policy } }` | 规则声明 `retention: 'never'`；**两边都不写** |

只有 `credential` 规则带 `retention: 'never'`，其策略句为
`credentials are never stored, not even as a card`。命中时 `admit` 在任何存储调用前返回
`stored: false`、`withheld.rule === 'credential'`；`CardQueue.open` 返回 `null`。返回对象在内存里仍带
调用方自己的 `text`（那是输入回显），**宿主不得把原句持久化到任何地方**：会话转写、日志、遥测、
分析事件、重试队列、应用缓存都不行。Cortex 从未拿到一份可擦除的副本，因此擦不掉宿主的副本。
`proposal` 同样不会携带凭证原子（`withheld` 只记规则 id 与策略，不记文本）。

## 4. 编辑、发布复核与拒绝编辑

`edit(id, text)` 仅限 `proposed`；新文本当作**新句子**经 `TriageWriter.revise` 重新过规则表：

- **写入**（新句为 `shared` 或仍 `defer`）：私有行被重写且 `version` +1，随后 `promote` 到 `shared`
  并删除私有行；卡变 `edited`，`text` 为新句，`decidedAt`/`decayAt` 刷新，`sourceText` 保持原句。
- **拒绝**（`retention: 'never'` 或重分类为 `private`）：`revise` 不写任何行；卡保留原 `text` 与
  `state`，只加上 `refused: { rule, policy, at }` 并更新 `updatedAt`，返回该卡。被拒绝的字符串在任何
  存储里都不存在。
- `accept(id)` 在 `card.text !== card.sourceText`（卡里装的是抽出的 claims 而非整轮）时同样先复核，
  拒绝时同样写 `refused` 且状态保持 `proposed`。

`refused` 记录最近一次拒绝尝试，不会被后续成功操作清除（读 `refused.at` 判断先后）。空白或非字符串
`edit` 抛 `TypeError` 且不改任何状态。

## 5. 擦除、墓碑与仍然可查的审计面

`forget(id, { acknowledge, reason })` 是卡库唯一的擦除入口，永久不可逆。

- `reason` 是闭集 `user-request | retention-policy | correction`（`ERASURE_REASONS`），否则先抛 `TriageError`。
- `acknowledge` 必须是字面量 `ERASURE_TOKEN = 'erase-permanently'`；错误 token 抛出带销毁清单的
  `TriageError`（同 `erasureWarning`），不写任何东西。
- 该 id 既无事实行、卡行、也无 release 记录时抛 `TriageError`（不为空 id 造删除记录）。
- `queue.erasure(id)` / `queue.erasures()` 可读 `ErasureRecord`；`completedAt === null` 表示擦除启动
  未完成，可重试补齐；记录永不删除，既是审计行也是该 id 的封禁凭据。

**执行顺序（为崩溃情形所定）**：开记录（`completedAt: null`、`removed` 全零）→ 删两个存储里的事实行
→ 脱敏 `ReleaseRecord`（文本与摘要清除，规则/策略/时间戳保留，`redactedAt`）→ 写墓碑覆盖卡行 →
依次调用可选擦除器 `vectors`/`turns`/`atoms` 并计数 → 关闭记录（写 `completedAt` 与计数）。中途崩溃
留下可重试的未完成记录；每一步幂等。

**墓碑保留/清除**：`id`、`state: 'forgotten'`、`reason`（按 reason 选择的固定句）、`rule`、
`createdAt`、`updatedAt`、已有 `decidedAt` 保留；`text`（清为 `''`）、`sourceText`、`proposal`
（含原子文本）、`origin`（周边轮次）、`refused`、`decayAt` 清除。墓碑不再说卡「关于什么」
（`rule === null` 即 defer 的全部残留），这是关闭重建通道的代价。

**擦除之后**：`attach`/`accept`/`edit`/`dismiss`/`refresh` 全部 `TriageError`；显式复用该 id 的
`admit` 抛出「was erased … its id is burned」；同 id 再次 `forget`（首次已完成）原样返回首份记录与墓碑；
`get`/`list`/`toJSON`/`toMarkdown` 仍返回墓碑并计数。`removed` 含 `facts`、`cards`、`releases`、
`vectors`、`turns`、`atoms`（`releases` 计「脱敏」而非删除）。

**Cortex 不会替宿主擦除的东西——你自己的投影**：卡库里不存任何本体；`compileOntology(document)`
只是对**你传入的**文档做投影，`CardQueue`/`TriageWriter` 从不建图。宿主若从卡片/事实文本派生本体、
RDF 图或知识视图，那也是一份副本，`forget` 看不见它：在 `forget` 返回时重建或丢弃该投影。
（`cortex-memory` 的 `DisclosureSession.knowledge()` 每次从活存储重算，不缓存，所以已擦除行自动消失。）

## 6. 本体：输入形状、校验与投影

```ts
type OntologyDocument = {
  readonly id: string;
  readonly classes: readonly OntologyClass[];     // id 必填；label/note/subClassOf 可选
  readonly properties: readonly OntologyProperty[];
};
type OntologyProperty = {
  readonly id: string;                            // 必填
  readonly kind: 'datatype' | 'object';           // 必填
  readonly domain: string;                        // 必须是已声明类 IRI
  readonly range: string;                         // datatype：XSD_RANGES 内的绝对 XSD IRI；object：已声明类 IRI
  readonly label?: string;
  readonly required?: boolean;                    // sh:minCount 1
  readonly maxCount?: number;                     // sh:maxCount
};
```

`compileOntology(document)` 返回 `{ document, shapes, fingerprint }`：`document` 是排序后的副本（类、
属性按 IRI 排序，`subClassOf` 排序），`shapes` 每个类一个 node shape、该类每个属性一个 property
shape，`fingerprint` 是 OWL+SHACL 规范四元组的 SHA-256。**`compileOntology` 信任输入、不做校验**；
畸形文档仍可能编译出四元组（如 datatype 属性缺 `range`），因此外部文档必须先过 `checkDl(document)`
并要求 `{ ok: true }`。`checkDl` 的闭集拒绝码：

| 码 | 触发 |
| --- | --- |
| `bad-document` | 不是带 `classes`/`properties` 数组的普通对象 |
| `bad-class` | 类不是普通对象或 `id` 非非空字符串 |
| `duplicate-class` | 两个类共享 `id` |
| `unknown-class` | `subClassOf`、属性 `domain` 或 object 属性 `range` 指向未声明类 |
| `bad-property` | 属性不是普通对象或 `kind` 不是 `datatype`/`object` |
| `unknown-datatype` | datatype 属性的 `range` 不在 `XSD_RANGES` |
| `cycle` | `subClassOf` 成环 |

`compileKernel` 复用同一 `checkDl` 并报 `{ ok:false, code:'dl-violation', path }`。**投影函数收文档、
不收包装**：`exportOWL(compiled.document)`、`exportSHACL(compiled.document)`；传 `CompiledOntology`
包装会抛 `TypeError: document.classes is not iterable`。`toJSONLD` 同样输出排序后的类列表。

## 7. 时间旅行：宿主事件日志（建议 schema，不是 Cortex 存储）

Cortex 只存**卡快照**（`createdAt`/`updatedAt`/`decidedAt`），每次操作覆盖上一张；编辑会覆盖旧
`text`，擦除后只剩墓碑。需要时间旅行的宿主必须自己维护 append-only 事件日志；下述 schema 与 §2
的转移一一对应，Cortex 既不写也不校验它。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `cardId` | `string` | `KnowledgeCard.id` |
| `seq` | `number` | 每卡从 `0` 递增 |
| `at` | `number` | 操作时队列时钟（返回卡的 `updatedAt`），不要另取墙钟 |
| `type` | 闭集 | `open`、`attach`、`accept`、`accept-refused`、`edit`、`edit-refused`、`dismiss`、`expire`、`refresh`、`forget` |
| `state` | `CardState` | 事件后的卡状态 |
| `promotedTo` | `'accepted' \| 'edited' \| null` | 本事件把事实移到 `shared` 时的发布状态 |
| `reason` | `string \| null` | `open` 时为卡的 `reason`；`forget` 时为擦除 reason；其余 `null` |
| `digest` | 可选 `string` | 本记录（不含 `digest`）的小写十六进制 SHA-256 |

**确定性排序**：每个返回卡的调用追加一条（含返回 `refused` 的拒绝），`at` 取卡的 `updatedAt`；
视图按 `(at, cardId, seq)` 排序，同输入两次导出顺序一致。**摘要处方**：把六个非 digest 字段按固定
键序 `cardId, seq, at, type, state, promotedTo, reason` 序列化为无空白 JSON、UTF-8，取
`crypto.subtle.digest('SHA-256', …)` 的小写十六进制——与 `digestOf`/`ReleaseRecord.digest` 同原语；
链式日志可在哈希前加入 `prevDigest`（首条 64 个 `0`）。推荐字段不含卡片文本，所以日志不会变成擦除
之后仍可读的副本；若宿主自行加了 `text`，必须在 `forget` 同一操作里删除对应事件。

## 8. 联邦存储与自定义后端

`new FederatedStorage({ private, shared })` 按表前缀路由：`shared/<name>` → 共享存储的 `<name>`；
`private/<name>` 与无前缀 `<name>` → 私有存储的 `<name>`。`scopeOf(table)` 只对 `shared/` 返回
`'shared'`，其余（含无前缀）返回 `'private'`。另有 `storeFor(table)`、`queryAcross(table, predicate)`
（对同名表查两个存储，给每行标 `{ origin, key?, value }`，`key` 取 `value.id` 当其为字符串）、
`transaction(fn)`（永远抛 `FederationError`）、`transactionIn(scope, fn)`（单存储事务，若表前缀路由
到另一侧则在写前抛 `FederationError`）与 `close()`。

**自定义后端契约（`Storage`）**：六个方法——`put(table, key, value, opts?)`（按 key 覆盖；`ttlMs`/
`tags` 可选）、`get`（缺失返回 `undefined`）、`del`（删缺失 key 不报错）、`query(table, predicate?)`
（`tags` 为 AND 匹配、`keyPrefix` 按码点前缀、`offset`/`limit` 切片；**返回顺序不在契约内**，卡库
导出时自己排序）、`transaction(fn)`（单存储原子；tx 提供 `put`/`get`/`del`）、`close()`。

**KV/CAS 预期**：契约是键值存储，**没有 compare-and-set / 条件写 / 锁**。`CardQueue` 与
`TriageWriter` 都是无锁的读改写（`get` 后 `put`），因此一个卡库假定**同一时刻单写者**（或每 id
串行）；`AdmittedFact.version` 是行修订计数，不是乐观并发令牌，没有方法在写前校验它。需要并发写者
的宿主必须自行串行化，或在后端外自建 CAS 包住整个操作。`FederatedStorage` 也不提供跨存储原子写，
`transaction()` 明确拒绝而非假装。

## 9. 保留边界：decay 与宿主历史

`CardQueue` 接受 `decayMs`（默认 `180*24*60*60*1000` ms，六个月）和可注入时钟 `now`。成功
`accept`/`edit` 给卡盖 `decayAt = now + decayMs`。`expire()` 在 `now >= decayAt` 时把 `accepted`/
`edited` 卡转为 `stale`，事实行写 `stale: true`/`staleAt`；读侧对显式 `stale: true` 的行不再作答。
无 `decayAt` 的旧行不动；`proposed`/`dismissed`/`forgotten` 不动。`refresh(id)` 只接受 `stale`，恢复
`accepted` 并清除事实 stale 标志。

decay 是复核提醒，不删任何卡片、事实行或 release 记录；宿主自己的事件日志与转写完全不在这个时钟
之内，`expire()`/`refresh()` 永不触及。唯一会擦除措辞的是 `forget`（token 与 reason 见 §5），且它
仍留下墓碑卡与无内容的 `ErasureRecord` 可查。因此**清理宿主历史是宿主的显式操作**，Cortex 没有
删除宿主自有记录的 API。

## 10. 失败与拒绝一览

Cortex 不给拒绝分配数字错误码：拒绝要么是**类型化异常**（类名是稳定标识，消息是给人看的散文），
要么是返回值里的 `stored: false` / `refused` / `checkDl { ok:false, code }`。

| 类别 | 触发 | 是否改状态 |
| --- | --- | --- |
| `TypeError` | `admit`/`revise`/`edit` 空或非字符串；`TriageWriter` 空白 `owner` | 否 |
| `TriageError` | `admit` 显式 id 已有擦除记录（burned）；`revise` 无私有行；`setStale` 两边都无行；`promote` 两边都无行（或共享已写后删私有失败——重试 `promote` 收敛）；`release` 行缺失/defer/无规则策略/错 token/无 `crypto.subtle`；卡不存在；`forgotten` 上的任何变更；`attach` 非 `proposed`/空 proposal/未落地原子；`accept` 于 `dismissed`/`stale`；`edit` 于 `dismissed`/非 `proposed`；`dismiss` 于非 `proposed`；`refresh` 于非 `stale`；`forget` 错 reason/错 token/无存储 | 否（`promote` 的删私有失败是例外：共享已写） |
| `FederationError` | `FederatedStorage.transaction()`；`transactionIn` 未知 scope 或表路由到另一侧 | 否（被拒调用不写新行） |
| `RuleTableError` | `assertRuleTable` 遇非分区/重复 id/有状态正则 | 否（编程错误） |
| `stored: false` + `withheld` | `admit` 命中 `retention: 'never'`（`credential`） | 不写行 |
| 返回卡的 `refused` | `edit` 或 `accept` 复核拒绝新句 | 卡行写 `updatedAt`/`refused`；`text`/`state` 不变 |
| `checkDl` `{ ok:false, code }` | 畸形本体文档（§6） | 否（纯函数） |
| `{ ok:false, failure: { reason, detail } }` | 提议器无法产出 proposal（`provider-error`/`malformed`/`empty`/`all-withheld`） | 卡不变 |

## 11. 一致性向量

[`cortex/docs/card-vault-vectors.json`](https://github.com/AgentiX-E/cortex/blob/master/docs/card-vault-vectors.json)
含 12 个向量（类别：`admission` 2、`refusal` 3、`edit` 1、`forget` 2、`ontology` 3、`lifecycle` 1），
每步 `{ op, args, expect }`；期望是**子集匹配**（对象递归、数组等长逐元素；`error.messageIncludes`
断言消息子串）。每向量在全新内存库与固定时钟上执行。必选类别：`admission`、`refusal`、`edit`、
`forget`、`ontology`。支持的操作：`admit`、`open`、`edit`、`accept`、`dismiss`、`expire`、`refresh`、
`forget`、`advance`、`ontology`、`exportOntology`、`checkDl`。

```bash
node tools/card-vault-vectors.mjs
# card-vault vectors ok -- 12 vector(s), 5 required categories, 0 failed
```

测试 `tools/__tests__/test_card_vault_vectors.py`（11 测）证明：真向量全过且覆盖全部必选类别；
改错一个期望会以「向量名 + 步号 + 路径」失败；未知 op、缺 `expect`、空 steps、重复名、丢掉一个类别、
文件不可读都报错而非空过；契约页覆盖全部请求域、含 3 类可执行示例并被 `manual:check` 默认编译
（8 页 / 73 例 / 91/91）。

## 12. 版本与兼容

- **0.x**：在 0.1.x 内，§1 的子路径与本页记录的字段/类名稳定；破坏性改动升 minor 并在本页记录迁移。
- **封闭 exports**：只有 §1 的说明符公开；`@agentix-e/cortex-storage` 根保持为空；`cortex-core`
  不重导出存储或 AI 包；不依赖 `dist/` 下未导出路径。
- **加字段**：返回记录（`KnowledgeCard`、`AdmittedFact`、`Admission`、`ErasureRecord`、
  `ReleaseRecord`、`CompiledOntology`、`Shape`、`Quad`）可在补丁版增加可选字段；消费者忽略未知字段，
  不要手造记录喂给 Cortex。
- **闭集增长**：`CardState`、`ErasureReason`、`TriageScope` 只做加法；未知值走安全默认（不发布），
  不要断言不会出现；`checkDl` 码闭集，新码为加法。
- **默认值**：不改变「什么都没指定」的配置行为；改默认视为新配置（USER-MANUAL §13）。
- **弃用**：文档化名称至少在本页标记一个 minor 后才移除。

## 13. 证据（代码 / 测试 / 门禁）

| 断言 | 代码 | 测试 |
| --- | --- | --- |
| 规则 id/策略/`retention: 'never'`/失败闭合顺序 | `cortex-core/src/triage/rules.ts` | `triage-rules.test.ts` |
| 准入两臂、revise、stale、promote、release 拒绝次序 | `triage/writer.ts`、`triage/release.ts` | `writer.test.ts`、`release.test.ts` |
| 卡状态、转移、排序、导出 | `triage/card.ts` | `card.test.ts`、`claims.test.ts` |
| 擦除顺序、墓碑字段、burned id、计数 | `triage/card.ts`、`triage/erasure.ts` | `erasure.test.ts` |
| 前缀路由、`scopeOf`、`queryAcross`、事务拒绝 | `federation/federated-storage.ts` | `federation.test.ts` |
| 本体编译、导出、`checkDl` 码、投影一致 | `ontology/projection.ts`、`ontology/kernel/kernel.ts` | `ontology-projection.test.ts`、`ontology-kernel-kernel.test.ts` |
| 英文页示例编译 | `cortex/docs/CARD-VAULT-CONTRACT.md` | `pnpm manual:check`（8 页 / 73 例） |
| 向量等于实测行为 | `cortex/docs/card-vault-vectors.json` | `tools/card-vault-vectors.mjs`、`tools/__tests__/test_card_vault_vectors.py`（11 测） |

关闭的 issue：`AgentiX-E/cortex-docs#7`（本契约的 P0–P2 12 项请求）。
