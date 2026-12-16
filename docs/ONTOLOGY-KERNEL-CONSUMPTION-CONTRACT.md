# 本体内核消费契约：把 `@agentix-e/cortex-core/ontology` 当库加载

本文回答下游消费者（NovaDB 的第三投影：query / grounding / reasoning）加载 Cortex 本体内核时
需要知道的全部事实：从哪个入口导入、哪些符号有保证、它们返回什么、哪些性质无需检查即可依赖，
以及本仓库用哪道门禁在交付前把这些事实钉住。所有数字均来自本仓库构建产物与门禁脚本的实测，
不来自下游转述。

## 1. 入口与运行时安全

```ts
import { ONTOLOGY_KERNEL_MANIFEST, compileOntology } from '@agentix-e/cortex-core/ontology';
```

- **入口**：`packages/cortex-core/package.json` 的 `exports["./ontology"]` 指向
  `./dist/ontology/index.js`，类型声明为 `./dist/ontology/index.d.ts`；`import`、`browser`、
  `worker`、`node`、`default` 五个条件指向同一个构建文件；包声明 `sideEffects: false`，
  `engines.node` 为 `>=22.0.0`。
- **构建闭包**：从 `dist/ontology/index.js` 出发可达 **48 个模块、131 条 import/export 说明符**，
  全部是相对说明符且留在 `dist/` 内——没有 `node:` 内置模块、没有裸包名、没有绝对路径。源码闭包
  为 **48 个文件、707,298 B（691 KiB）**，`tools/entry-guard.mjs` 按同一 1.08 规则把便携性预算
  重定为 **746 KiB**（691 × 1.08；旧读数 43 文件 / 666 KiB / 719 KiB 保留在 `cortex/docs/ONTOLOGY-KERNEL.md`
  的预算注释历史与 `09-ontology-capability-design.md` §11 沿革表）。
- **运行时结论**：内核可在浏览器、无 I/O 的 worker 与 Node 中不加改动地加载；它没有 I/O、
  时钟、随机源或网络（`tools/ontology-independence.mjs` 检查源码构造与跨层边，8 个自检变异全
  被捕获）。
- **三道内部门禁**（不再依赖下游断言）：
  1. `tools/entry-guard.mjs`：源码闭包便携性（`packages/cortex-core/src/ontology/index.ts`）；
  2. `tools/bundle-guard.mjs --package packages/cortex-core --baseline tools/bundle-guard-core-baseline.json`：
     esbuild 0.28.2 以 `platform: browser` 打包两个子路径，基线为根入口 **58,554 B gzip**（未变）、
     `./ontology` **59,993 B gzip**（主机消费端口落地后 `--write` 更新基线，旧值 58,835 已记录）；
  3. `tools/ontology-kernel.mjs`（`--self-test`）：检查包元数据、清单、构建闭包与 SHA-256 向量，
     并证明缺符号、错 arity、缺运行时条件、`node:` 导入、裸包导入五类缺陷都会失败。

## 2. 保证导出与清单

`ONTOLOGY_KERNEL_MANIFEST` 由同一子路径导出（`packages/cortex-core/src/ontology/manifest.ts`，
构建后 `dist/ontology/manifest.js`）。它给出：

- `subpath`: `@agentix-e/cortex-core/ontology`
- `entry`: `./dist/ontology/index.js`
- `types`: `./dist/ontology/index.d.ts`
- `runtime`: `{ browser: true, worker: true, node: ">=22.0.0", io: false }`
- `exports`: **39 条** `{ name, kind: "function", arity }`，`arity` 即 JavaScript `Function.length`

39 个保证符号（名字与 arity 由清单与门禁逐项核对）：

| 符号 | arity | 符号 | arity | 符号 | arity |
| --- | --- | --- | --- | --- | --- |
| `compileOntology` | 1 | `matchTerm` | 2 | `extractCandidates` | 2 |
| `exportOWL` | 1 | `enumerateBridges` | 2 | `normaliseSurface` | 1 |
| `exportSHACL` | 1 | `compileMetric` | 3 | `tokenise` | 1 |
| `validateShapes` | 2 | `planAnswer` | 5 | `canonicalJson` | 1 |
| `materializeRl` | 1 | `admitOperation` | 4 | `sha256Hex` | 1 |
| `declareIds` | 1 | `createProposal` | 1 | `iri` | 1 |
| `groundMentions` | 2 | `decide` | 2 | `literal` | 1 |
| `declareCatalog` | 1 | `applyPatch` | 2 | `canonicalQuads` | 1 |
| `verifyCatalog` | 1 | `diffDocuments` | 2 | `fingerprintQuads` | 1 |
| `compileModel` | 2 | `traverseTyped` | 2 | `foldNamedGraphs` | 1 |
| `declareDocuments` | 1 | `shapesCacheKey` | 1 | `readShapesGraphCached` | 2 |
| `partitionByPredicate` | 2 | `materializeRlGuarded` | 2 | `declareBenchmarkDomain` | 1 |
| `projectReport` | 1 | `liftReport` | 2 | `violationRowKey` | 1 |

此外子路径导出三个随端口携带的具名常量：`DEFAULT_GRAPH_KEY`（默认图 provenance 标签
`@default`，不可能与 `termKey` 冲突）、`NAMED_GRAPH_REFUSAL_REASON`
（`non-default named graph present`）、`RL_TRUNCATION_REFUSAL_REASON`
（`datatypePairLimit reached before all pairs were compared`）。它们不是函数，不进入清单的
`{kind: "function"}` 行，但属于公开子路径的稳定名字。

**对下游清单的两处订正（以当前代码与构建产物实测为准）：**

1. **`sha256Hex` 现在由子路径直接导出**。此前只能从 `dist/cache/sha256.js` 取；本轮把它加入
   `ontology/index.ts` 的导出，并把 `sha256Hex("abc")` 的 SHA-256 向量
   （`ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad`）写进门禁与契约测试。
   下游不再需要解析构建内部路径。
2. **`CortexRefusal` 不是 Cortex 的导出**。它是下游加载器（NovaDB `src/cortex.mjs`）自己的
   `Error` 子类；Cortex 内核的拒绝路径返回带标签的联合值（如 `{ ok: false, reason, detail }`），
   不是抛错类。初稿的保证符号因此是 30 个而不是 31 个；本轮主机消费端口加入 9 个函数后为 39 个。
3. **主机消费端口（本轮新增，§236.222）只在子路径上提供纯值组合**：
   - `foldNamedGraphs(quads, policy)`：输入可带可选 `g`（缺席/null 为默认图）；`default-graph`
     合并为 `canonicalQuads` 三元组并返回冻结的 `provenance{policy,graphs,counts,fingerprint}`，
     `refuse` 在出现非默认图时返回 `{refused:true, reason, graphs}`；倒序输入结果不变。
   - `shapesCacheKey(triples) = fingerprintQuads(triples)`；`readShapesGraphCached(cache, triples)`
     只在 miss 时调用唯一编译器 `readShapesGraph`，缓存 Map 由调用方持有，命中返回 `{graph, fingerprint, hit:true}`。
   - `partitionByPredicate(quads, predicateSet)`：返回冻结 `{relevant, irrelevant, census}`；
     切片按 quadKey 排序且保持多重集无损，`census` 只统计 relevant 切片；**它是脏集界定，
     不是全量闭包的等价替代**，全量闭包仍是对账 oracle。
   - `materializeRlGuarded(quads, options)`：`report` 返回现有 `RlClosure` 并保留
     `datatypePairs.truncated`；`refuse` 在截断时返回具名拒绝；78/78、17/17 与指纹不变。
   - `declareBenchmarkDomain(entries)`：返回排序冻结的 `{rows, domains, byTier:{runner,offline}}`；
     不读取或改写 `BENCHMARKS`（19 个 ID）与 `ONTOLOGY_CAPABILITIES`（101 行），重复 id 保留可见
     由调用方检测。
   - `projectReport(report)`：返回 `{conforms, violations, focusCount, scannedCount,
     accountsNotEquated: true}`；每条 violation 的 `violationRowKey` 与
     `normalizeReportForFullCompliance(report).rows` 逐字一致；`focusCount` 为 `focusCensus`
     求和，`scannedCount` 为被扫描形状数，二者与宿主符号计数不等同。
   - `liftReport(hostReport, shapesGraph)`：返回 `{conforms, resultCount, focusKeys, shapeKeys,
     unknownShapes}`；`shapeKeys` 只含 `ShapesGraph`（含嵌套属性形状）声明的 key，其余进入
     `unknownShapes` 供调用方显式拒绝。

## 3. 返回形状

| 调用 | 返回 |
| --- | --- |
| `enumerateBridges` / `compileMetric` / `planAnswer`（metric 层） | `Artefact { body, provenance }`，不是 `{ value, ... }` |
| `materializeRl` | `{ quads, derived, inconsistencies, iterations, reachedFixpoint, fingerprint, coverage, datatypePairs }`（8 个键；比下游记录多出 `datatypePairs`） |
| `validateShapes` | `{ conforms, results, focusCensus }` |
| `foldNamedGraphs` | `{refused:false, triples, provenance}` 或 `{refused:true, reason, graphs}` |
| `readShapesGraphCached` | `{ graph, fingerprint, hit }`；只写调用方传入的 `Map` |
| `partitionByPredicate` | `{ relevant, irrelevant, census }`（全部冻结） |
| `materializeRlGuarded` | 与 `materializeRl` 同形，或 `{ refused: true, reason }` |
| `declareBenchmarkDomain` | `{ rows, domains, byTier: { runner, offline } }` |
| `projectReport` / `liftReport` | 见上节双口径字段；`accountsNotEquated` 是字面量 `true` |
| `groundMentions` | `{ grounded, held, fabricated, total }`，`fabricated` 是字面量类型 `0` |
| `compileModel`（成功） | `{ ok: true, model }`，`model.terms[].attribute` 对非列词项为 `""` 而非缺省 |

## 4. 拒绝条件（可写入消费者断言）

- **`exportOWL` 的 `label` 是可选字段**：类没有 `label` 时不抛错，只是不输出 `rdfs:label` 三元
  组；有 `label` 时输出 `rdfs:label` 字面量。下游旧记录所说"缺 `label` 会令
  `normaliseSurface(undefined)` 抛错"与当前实现不符——`normaliseSurface` 只对非字符串输入
  （含 `undefined`/`null`）抛错。
- **`compileModel`**：两个词项解析到同一列/同一表行时拒绝 `duplicate-target`；`entity` 或
  `relation` 词项携带 `attribute` 时拒绝 `attribute-forbidden`。
- **`traverseTyped`**：`hopCap` 必须是非负整数；`0` 合法（深度 0），负数、非整数、`NaN`、
  `Infinity` 返回 `bad-hop-cap`。
- **`groundMentions`**：两个标识符共享同一 label 时保留为 `ambiguous-label` 而不按顺序猜；
  `proposed` 标识符只有在其 label/alias 与 surface 相符时被接受（`via: "proposed"`），否则是
  `label-mismatch` 或 `unknown-identifier`；`fabricated` 恒为 `0`。
- **`decide`**：封闭转移表——`conclude` 将 `in-review` 推到 `approved`；`withdraw` 离开
  `published` 并恢复前一活动文档；`rejected` 对任何动作都是终态（`terminal-rejection`）；
  同一 actor 重复 `approve` 被拒为 `duplicate-approval`；低于 quorum 的 `publish` 被拒为
  `quorum-not-met`。

## 5. 覆盖计数（声明而非演示）

- **OWL 2 RL**：78/78 已实现，其中 17/17 为 false-headed witness；`materializeRl([]).coverage`
  逐字等于 `{ implemented: 78, declared: 78, falseHeadedImplemented: 17, falseHeadedDeclared: 17 }`。
- **SHACL 1.0 Core**：固定快照上 98/98（快照与判分方式见 `docs/ONTOLOGY-KERNEL.md` §5）。
- **契约测试**：`packages/cortex-core/src/ontology/__tests__/ontology-kernel-contract.test.ts`
  共 13 例，仅通过公开子路径 `../index.js` 导入，覆盖清单（现为 39）与返回形状、拒绝条件与审批
  转移表；`manifest.ts` 四维覆盖率 100/100/100/100。
- **主机端口测试**：本轮新增 6 个测试文件（`ontology-named-graphs` / `ontology-shape-cache` /
  `ontology-partition` / `ontology-rl-guard` / `ontology-domain-sidecar` / `ontology-report-ports`），
  覆盖折叠逐位/倒序/拒绝、缓存 miss-hit/重排/编辑、分区无损/子集/冻结、守卫 report/refuse 与
  分母固定、侧车确定性/不触碰 19+101、报告双口径与 `unknownShapes`；新模块逐文件
  100/100/100/100。

## 6. 验证命令

```bash
node tools/ontology-kernel.mjs
node tools/ontology-kernel.mjs --self-test
node tools/entry-guard.mjs --package packages/cortex-core
node tools/bundle-guard.mjs --package packages/cortex-core --baseline tools/bundle-guard-core-baseline.json
pnpm --filter @agentix-e/cortex-core exec vitest run src/ontology/__tests__/ontology-kernel-contract.test.ts
```

## 7. 关联 issue

- `AgentiX-E/cortex#2`：子路径导出、清单、契约测试与包元数据（本仓库侧实现）。
- `AgentiX-E/cortex-docs#1`：消费契约文档（本文）。

## 8. 与第二消费契约的互引（§236.239 追加；正文 §1–§7 保持原文）

本文只服务第一消费方（NovaDB 的第三投影）。以 OaK 编译闸门（OCK）方式消费同一子路径的第二消费方（Operon），其契约见 `docs/CONSUMER-CONTRACT-Operon.md`。

- 入口、`ONTOLOGY_KERNEL_MANIFEST` 的 `runtime` 条件与 `exports` 结构不变；**保证导出由 39 增至 67**（新增 28 个编译闸门符号：函数 DSL/目录、`GraphSnapshot`、`compileKernel`/`executeKernel`、`σ` 受控 patch、评分算术）。
- 构建闭包由 48 模块 / 131 说明符增至 **54 模块 / 157 说明符**；源码闭包 857,321 B（837 KiB，预算 904 KiB）；bundle `./ontology` 基线 **75,104 B gzip**（根入口 58,571 B）。
- 能力清单由 101 行增至 **118 行**（`O-102`–`O-118`）。本文 §1–§7 中的 39 / 48 / 131 / 707,298 B / 746 KiB / 59,993 B / 101 等数字是 §236.222 时点的快照，按 issue `AgentiX-E/cortex-docs#3` 的要求逐字保留，不改写为兼容性重述；当前读数以 `cortex/docs/ONTOLOGY-KERNEL.md`、`docs/09-ontology-capability-design.md` 与本文 §8 为准。
