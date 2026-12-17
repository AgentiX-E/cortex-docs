# 本体内核消费契约：把 `@agentix-e/cortex-core/ontology` 当库加载

本文是 `@agentix-e/cortex-core/ontology` 的**唯一权威消费契约**，面向任何把本体当作可编译、可冻结、
可重测纯值内核加载的消费者。入口、保证导出、不变量、拒绝码、配置项与可运行示例都在这里；所有数字
均来自本仓库构建产物与门禁脚本在 `AgentiX-E/cortex` 主分支上的实测，不来自下游转述。历史索引页
`docs/ONTOLOGY-KERNEL-CONSUMPTION-CONTRACT.md` 已收敛为指向本文的指针。

内核是八项值加两项版本字段的冻结元组：

```
K = (S, F, O, G, OWS, policy, evaluator, toolchain, generation, parentRef)
```

其中 `S` 是 `OntologyDocument`、`F` 是冻结的函数目录、`G` 是 `GraphSnapshot`、`OWS` 是操作写集
（`{questions: string[]}`），`policy` / `evaluator` / `toolchain` 是调用方声明的策略、评测器与工具链，
`generation` 与 `parentRef` 给出版本身份。`kernelId` 是上述十项规范化 JSON 的 SHA-256。

## 1. 入口、构建闭包与预算

```ts
import {
  ONTOLOGY_KERNEL_MANIFEST,
  compileOntology,
  checkDl,
  compileKernel,
  verifyKernelDigest,
  executeKernel,
} from '@agentix-e/cortex-core/ontology';
```

- **入口**：`packages/cortex-core/package.json` 的 `exports["./ontology"]` 指向
  `./dist/ontology/index.js`，类型声明为 `./dist/ontology/index.d.ts`；`import`、`browser`、`worker`、
  `node`、`default` 五个条件指向同一构建文件；包声明 `sideEffects: false`，`engines.node` 为
  `>=22.0.0`。
- **构建闭包**：从 `dist/ontology/index.js` 出发可达 **55 个模块、161 条 import/export 说明符**，
  全部是相对说明符且留在 `dist/` 内——没有 `node:` 内置模块、没有裸包名、没有绝对路径。源码闭包
  **55 个文件、881,224 B（861 KiB）**；`tools/entry-guard.mjs` 预算 **904 KiB**（按 1.08 余量规则
  对当前读数设定）。
- **bundle 基线**：`tools/bundle-guard-core-baseline.json`（esbuild 0.28.2，`platform: browser`）
  为根入口 **58,746 B gzip**、`./ontology` **77,285 B gzip**；复跑必须逐字节重现基线。
- **运行时结论**：内核可在浏览器、无 I/O 的 worker 与 Node 中不加改动地加载；它没有 I/O、时钟、
  随机源或网络。`tools/ontology-independence.mjs` 检查源码闭包、反向依赖、无存储运行与库存一致性，
  `--self-test` 注入 8 个变异并逐一捕获；`tools/ontology-neutrality.mjs` 接入 `pnpm check`，扫描
  `packages/**`、`docs/**`、`README.md`、`ARCHITECTURE.md`、`tools/**`，任一消费者专属词命中即失败。
- **消费者一致性套件**：`tools/ontology-conformance.mjs`（§7）对构建产物运行整条链路并输出确定性
  JSON 报告；中性夹具 `tools/ontology-conformance.fixture.json` 使用 `urn:example:Order` 与
  `urn:example:Customer`。

## 2. 保证导出与清单

`ONTOLOGY_KERNEL_MANIFEST` 由同一子路径导出（源码 `packages/cortex-core/src/ontology/manifest.ts`，
构建后 `dist/ontology/manifest.js`），给出：

- `subpath`: `@agentix-e/cortex-core/ontology`
- `entry`: `./dist/ontology/index.js`
- `types`: `./dist/ontology/index.d.ts`
- `runtime`: `{ browser: true, worker: true, node: ">=22.0.0", io: false }`
- `exports`: **69 条** `{ name, kind: "function", arity }`，`arity` 即 JavaScript `Function.length`

69 条保证导出分四组：

| 组 | 条数 | 符号 |
|---|---|---|
| 核心本体值 | 30 | `compileOntology`、`exportOWL`、`exportSHACL`、`validateShapes`、`materializeRl`、`declareIds`、`groundMentions`、`declareCatalog`、`verifyCatalog`、`compileModel`、`matchTerm`、`enumerateBridges`、`compileMetric`、`planAnswer`、`admitOperation`、`createProposal`、`decide`、`applyPatch`、`diffDocuments`、`traverseTyped`、`declareDocuments`、`extractCandidates`、`normaliseSurface`、`tokenise`、`canonicalJson`、`sha256Hex`、`iri`、`literal`、`canonicalQuads`、`fingerprintQuads` |
| 主机链接端口 | 9 | `foldNamedGraphs`(1)、`shapesCacheKey`(1)、`readShapesGraphCached`(2)、`partitionByPredicate`(2)、`materializeRlGuarded`(2)、`declareBenchmarkDomain`(1)、`projectReport`(1)、`liftReport`(2)、`violationRowKey`(1) |
| 编译闸门与冻结层 | 28 | `checkDsl`(1)、`composeFunction`(1)、`executeFunction`(2)、`trialFunction`(2)、`createFunctionCatalog`(0)、`registerFunction`(3)、`freezeFunctionCatalog`(1)、`verifyFunctionCatalog`(1)、`buildGraphSnapshot`(2)、`graphIndex`(1)、`gateGraph`(1)、`gateRows`(2)、`mergeSnapshots`(3)、`compileKernel`(1)、`verifyKernelDigest`(1)、`mutateKernel`(2)、`executeKernel`(2)、`parseSigma`(1)、`signApproval`(2)、`applySigmaPatch`(3)、`roundSample`(2)、`reconcileDenominator`(2)、`finalizeResult`(1)、`holmAdjust`(1)、`clusterBootstrap`(2)、`signFlipExact`(1)、`cohenDz`(1)、`passAtK`(2) |
| 对齐端口 | 2 | `extendAlignmentZone`(4)、`proposePropertyAlignments`(3) |

括号内为 `arity`。子路径另导出三个具名常量 `DEFAULT_GRAPH_KEY`、`NAMED_GRAPH_REFUSAL_REASON`、
`RL_TRUNCATION_REFUSAL_REASON`（非函数，不进入清单行）。`checkDl` 由同一子路径导出，是 `compileKernel`
的确定性 DL 复核入口，在 69 条清单行之外由本文 §3.2 覆盖；`sha256Hex` 在子路径上直接可用，消费者无需
解析 `dist/` 内部路径。

能力清单为 **121 行**（`O-101`–`O-121`，全部 shipped），`validateCapabilities()` 必须为空，且
`cortex/docs/ONTOLOGY-KERNEL.md` §6 的能力表由 `tools/ontology-independence.mjs --write` 生成并与代码
逐格一致。`tools/ontology-kernel.mjs` 逐条核对 69 条清单（`typeof === "function"` 与 `Function.length`）、
包元数据、构建闭包与 `sha256Hex("abc")` 向量，`--self-test` 证明缺符号、错 arity、缺运行时条件、
`node:` 导入、裸包导入五类缺陷都会失败。

## 3. 值的契约与不变量

### 3.1 S：编译、投影与指纹

`compileOntology(document)` 是唯一构造器：输入 `{ id, classes, properties }`，类与属性按 IRI 码点排序，
`subClassOf` 数组排序，输出 `{ document, shapes, fingerprint }`。`fingerprint` 覆盖
`exportOWL(document)` 与 `exportSHACL(document)` 两组四元组的规范化指纹（`fingerprintQuads`），输入顺序
不影响结果；`compileOntology.fingerprint` **只覆盖 `S`**，与 `compileKernel` 的 `kernelId` 回答不同问题。
`exportOWL` / `exportSHACL` / `validateShapes` 都是已编译文档的函数；`exportOWL` 的 `label` 是可选字段
（缺省不输出 `rdfs:label`），`normaliseSurface` 对非字符串输入抛错。

### 3.2 `checkDl`：确定性 DL 复核

`checkDl(document)` 对 `S` 做确定性复核，端点规则按属性 `kind` 分支；`XSD_RANGES` 只在
`packages/cortex-core/src/ontology/projection.ts` 声明一次，`checkDl` 直接从同一模块读取：

- `domain` 必须是已声明的类（否则 `unknown-class`）；
- `kind === "object"` 的 `range` 必须是已声明的类（否则 `unknown-class`）；
- `kind === "datatype"` 的 `range` 必须属于 `XSD_RANGES`（封闭的绝对 XSD 1.1 数据类型 IRI 集合；
  非字符串、空串、相对 IRI、非 XSD 或未知 XSD 类型一律 **`unknown-datatype`**）；
- 类 `id` 非空且唯一（`bad-class`、`duplicate-class`），`subClassOf` 必须指向已声明类
  （`unknown-class`），子类关系无环（`cycle`）；
- 非对象或缺少 `classes` / `properties` 数组的文档返回 `bad-document`，非法属性返回 `bad-property`。

**一致性不变量**：对端点合法、无环的 `OntologyDocument`，`checkDl` 返回 `{ ok: true }`；同一 `S` 两次
`compileKernel` 给出相同 `kernelId` 且 `verifyKernelDigest` 返回 `{ ok: true }`。测试见
`packages/cortex-core/src/ontology/__tests__/ontology-kernel-kernel.test.ts` 与 `ontology-kernel-sigma.test.ts`。

### 3.3 F：函数 DSL、试跑与目录

- **算子闭集**：`OPERATOR_TABLE` 固定九个算子：`extract_runtime_slots`、`lookup_entities`、
  `traverse_relations`、`project_properties`、`filter_property_categorical`、
  `filter_relation_connected`、`filter_numeric`、`filter_set_overlap`、`aggregate_values`；参数类型
  `text | number | text-list | enum`，repair 原因闭集 `missing-slot | unknown-entity`。
- **受限 DSL**：一步是 `{ op, ref: "in" | "prev" | "slot" | "step", name?, step?, args }`；`ref` 只可回指
  输入、上一步、声明的 `slot` 或更早的 `step`，类型流必须与算子签名一致。禁节点与禁字符串
  （`eval`、`Function`、`require`、`process`、`constructor`、`prototype`、`__proto__`、`$` 前缀）在任意
  键或字符串值上出现一律 `forbidden-node`。
- **组合**：`composeFunction(spec)` 校验 `{ name, accepts, returns, params, steps }`（`accepts[0]` 必须是
  `rows`，长度等于 `params.length + 1`，参数名唯一且 kind 合法），stamp
  `digest = sha256Hex(canonicalJson({ name, accepts, returns, params, steps }))`，返回 `{ ok: true, spec }`
  或 `{ ok: false, code, path }`。
- **试跑**：`trialFunction(spec, { sample, full, input?, slots? })` 先在 `sample` 图执行一次，再在 `full`
  图执行两次；要求声明返回 kind 等于实际 kind、样例结果行都在样例图内、两次 full 结果摘要相同，返回
  `{ ok: true, spec, sampleDigest, fullDigest, stable }`。
- **注册与冻结**：`registerFunction(catalog, spec, trial)` 只接受已组合且 digest 未变、名称未重复、trial
  属于同一 spec 且 `stable: true` 的注册；`freezeFunctionCatalog(catalog)` 关闭目录，
  `digest = sha256Hex(canonicalJson(sorted [{name, digest}]))`；`verifyFunctionCatalog` 拒绝未冻结
  （`not-frozen`）或内容被改（`catalog-digest-mismatch`）的目录。

### 3.4 G：图快照、门禁与合并

记录 `{ type, pk, fields?, links? }`，`type` 与 `pk` 匹配 `/^[A-Za-z0-9_.-]+$/`，身份为
`${type}/${pk}`，链接为 `{ relation, target }`。`buildGraphSnapshot(records, options)` 的选项：

| 选项 | 默认 | 语义 |
|---|---|---|
| `chunkSize` | `64` | 正整数；排序后的记录按此切块，切块边界不进入指纹 |
| `quarantine` | `false` | `false`：畸形记录或悬空链接拒绝（`malformed-record`、`dangling-link`）；`true`：剔除并计数，悬空链接迭代至不动点 |
| `derive` | `[{ field: "city", relation: "same-location" }]` | 同字段字符串值对产生派生边 |

折叠规则：同身份记录计数进 `folds`，保留 canonical JSON 较小的一条，其余进入 `conflicts`（含 `kept` 与
排序后的 `dropped`）。指纹为
`sha256Hex(canonicalJson({ records, folds: sorted entries, derived }))`，对输入顺序与分块大小不变。
`gateGraph(snapshot)` 拒绝非快照（`not-a-snapshot`）、指纹移动（`snapshot-digest-mismatch`）与悬空链接
（`dangling-link`）；`gateRows(rows, snapshot)` 拒绝非行表（`not-rows`）与指向快照外实体的行
（`row-outside-snapshot`）；`mergeSnapshots(previous, records, options)` 等于对拼接记录重建并累加隔离计数。

### 3.5 内核身份、冻结与执行 span

`compileKernel({ S, F, O, G, OWS, policy, evaluator, toolchain, generation?, parentRef? })`：

- `checkDl(S)` 必须通过，否则 `dl-violation`（`path` 为 DL 码）；`verifyFunctionCatalog(F)` 必须通过，
  否则 `function-catalog-invalid`；`gateGraph(G)` 必须通过，否则 `bad-graph`；`evaluator` 必须有非空
  `id` 与 `digest`；`generation` 为非负整数（默认 `0`）；`parentRef` 为 `null` 或非空字符串（默认 `null`）。
- `kernelId = sha256Hex(canonicalJson({ S, F, O, G: G.fingerprint, OWS, policy, evaluator, toolchain,
  generation, parentRef }))`，十项任一变化即另一个内核。结果深冻结。
- `verifyKernelDigest(kernel)` 拒绝 `not-a-kernel`、`not-frozen`、`kernelId-mismatch`。
- `mutateKernel(kernel, attempt)` 恒返回冻结值 `{ refused: true, code: "frozen-kernel", kernelId,
  attempt: typeof attempt }`，不提供写路径。
- `executeKernel(kernel, { function, input?, slots?, tick })` 先复核 `tick`（非负整数，否则 `bad-tick`）
  与内核摘要，再查冻结目录（`unknown-function`）、执行函数并过 `gateRows`；返回
  `{ ok, code, value, span }`，`span` 为
  `{ kernelId, generation, refused, code, rows, operators, repairs, tick, ticks }`。
  `tick` 是请求给定的逻辑刻，`ticks = operators.length`（逻辑时长）；**没有墙钟字段**。

### 3.6 `σ`：受控 patch 与代际

`σ = (u, a, δ, ρ)`：`u ∈ { S, F, Q }`，`a ∈ { add, tighten, relax, rename, inject }`，
`δ = { op, unit, target, value? }` 且 `δ.op === a`、`δ.unit === u`，`ρ ∈ [0, 1]`，`baseKernelId` 必填。

- `parseSigma(input)` 校验形状并返回 `{ ok: true, sigma }` 或拒绝码 + `path`。
- `signApproval(sigmaInput, signer)` 签名内容为
  `sha256Hex(canonicalJson({ domain: "cortex.sigma.approval", baseKernelId, u, a, delta, rho, signer }))`，
  返回 `{ ok: true, sigma }`（含 `approval: { signer, signature }`）。
- `applySigmaPatch(kernel, sigmaInput, { round, sample, full, anchors })` 按顺序检查：形状、`unsigned`、
  `signature-mismatch`、`base-mismatch`、`bad-round`、`round-cap`（只允许 `1..5`）；单元补丁——
  `S` 走 `checkDl` 复核（`dl-violation` + 子码），`F` 的 `add` 走 `composeFunction` →
  `trialFunction` → `registerFunction` → `freezeFunctionCatalog`，`rename` 重建目录摘要，`Q` 只支持
  `add` / `inject` / `rename`；随后编译 `generation + 1` 且 `parentRef = previous.kernelId`；最后回放
  `anchors`（`{ id, function, input?, slots?, expected }[]`）：旧内核上等于 `expected` 的锚点在新内核上
  也必须相等，否则 `anchor-regressed`（`path` 为锚点 id）。成功返回 `{ ok: true, kernel, previous }`，
  旧代保持可读。
- `roundSample(items, round)` 返回 `max(1, ceil(0.2 × n))` 个按 `sha256Hex("${round}:${item}")` 排序的
  项；空列表返回 `[]`；`round` 非整数或超出 `1..5` 抛 `RangeError`。

### 3.7 评分算术

- `reconcileDenominator(plan, corpus)`：计划必须与语料逐项一一对应，拒绝 `missing-score`、
  `duplicate-score`、`unknown-item`、`bad-input`，返回 `{ ok: true, count }`。
- `finalizeResult(outcome)`：outcome 标签闭集为 `correct | incorrect | empty-plan | error | abstain`；
  每条都被计数，只有 `correct` 记 `1`，其余记 `0`（不删除）；返回
  `{ ok: true, record: { id, score, counted: true, result } }`。
- `holmAdjust(pValues)`：Holm 逐步下降校正，按输入顺序返回，拒绝非法 p 值（`bad-p-value`）。
- `clusterBootstrap(clusterDeltas, options?)`：默认 `{ resamples: 2000, seed: 0x5eed, alpha: 0.05 }`，
  固定种子簇百分位区间，返回 `{ ok: true, delta, lower, upper, resamples }`；拒绝 `bad-input`、
  `empty-clusters`、`bad-options`。
- `signFlipExact(differences)`：精确双侧符号翻转检验；非零差超过 16 返回 `too-many-differences` 而不近似；
  返回 `{ ok: true, pValue, n }`。
- `cohenDz(differences)`：配对差 Cohen's dz；少于两个样本或零方差返回 `0`，非有限数返回 `0`。
- `passAtK(trials, k)`：每个任务前 `k` 次试验全通过的比例；拒绝 `bad-k`、`bad-input`、`too-few-trials`。

## 4. 配置输入与约束

| 配置项 | 取值 | 对应机制 |
|---|---|---|
| 快照选项 | `chunkSize` 正整数（默认 64）；`quarantine: false \| true`（默认 false）；`derive` 规则集 | `buildGraphSnapshot` / `mergeSnapshots` |
| 评测器 | `{ id, digest }`，均非空字符串 | `compileKernel` 的 `evaluator`；缺省或非记录为 `bad-evaluator` |
| 代际 | `generation` 非负整数（默认 0）；`parentRef` 非空字符串或 `null`（默认 `null`） | `compileKernel`；`applySigmaPatch` 自动 `generation + 1`、`parentRef = previous.kernelId` |
| 策略、工具链、附加对象 | 可规范化为 JSON 的值 | `policy` / `toolchain` / `O` 原样进入 `kernelId` |
| 锚点集 | `{ id, function, input?, slots?, expected }[]` | `applySigmaPatch` 的 `anchors` |
| 轮次与探索权重 | `round` 整数 `1..5`；`rho` 有限数 `[0, 1]` | `applySigmaPatch` 的 `round-cap` / `parseSigma` 的 `rho-out-of-range` |
| 请求逻辑刻 | 非负整数 `tick` | `executeKernel` 的 `bad-tick` 与 span 的 `tick` / `ticks` |

**纯值约束**：上述所有函数是值的纯函数——不读文件或网络、不读时钟、不取随机数（bootstrap 用固定种子，
`roundSample` 用 `sha256Hex("round:item")` 排序），不修改入参；拒绝路径返回带标签的联合值，不抛错
（例外仅有输入类型违规时明确声明的 `normaliseSurface` 与 `roundSample` 的 `RangeError`）。

## 5. 拒绝码闭集

调用方只按 `code` 分支，不解析 `path` 之外的自然语言。完整码表：

| 函数 | 拒绝码 |
|---|---|
| `checkDl` | `bad-document`、`bad-class`、`duplicate-class`、`unknown-class`、`bad-property`、`unknown-datatype`、`cycle` |
| `composeFunction` / `checkDsl` | `not-a-step-list`、`forbidden-node`、`bad-step`、`unknown-operator`、`bad-ref`、`bad-args`、`missing-arg`、`bad-arg`、`extra-arg`、`not-a-spec`、`bad-name`、`bad-accepts`、`bad-param`、`bad-returns`、`prev-without-step`、`unknown-slot`、`type-mismatch` |
| `executeFunction` | 上述组合/DSL 码 + `digest-mismatch`、`missing-slot`、`bad-slot`、`bad-input` |
| `trialFunction` | 上述码 + `return-kind-mismatch`、`row-outside-snapshot` |
| `registerFunction` | `not-a-catalog`、`catalog-frozen`、`not-composed`、上面组合码、`digest-mismatch`、`duplicate-name`、`trial-mismatch`、`unstable-trial` |
| `freezeFunctionCatalog` / `verifyFunctionCatalog` | `not-a-catalog`；`not-frozen`、`catalog-digest-mismatch` |
| `buildGraphSnapshot` / `mergeSnapshots` | `not-a-record-list`、`bad-chunk-size`、`malformed-record`、`dangling-link`；`not-a-snapshot` |
| `gateGraph` | `not-a-snapshot`、`snapshot-digest-mismatch`、`dangling-link` |
| `gateRows` | `not-rows`、`row-outside-snapshot` |
| `compileKernel` | `bad-parts`、`dl-violation`（`path` = DL 码）、`function-catalog-invalid`（`path` = 目录码）、`bad-graph`（`path` = 图码）、`bad-evaluator`、`bad-generation`、`bad-parent` |
| `verifyKernelDigest` | `not-a-kernel`、`not-frozen`、`kernelId-mismatch` |
| `mutateKernel` | 恒 `frozen-kernel`（返回 `{ refused: true, code, kernelId, attempt }`） |
| `executeKernel` | `bad-tick`、内核摘要/冻结码、`unknown-function`、函数执行码、`row-outside-snapshot` |
| `parseSigma` | `not-a-sigma`、`unknown-unit`、`unknown-action`、`missing-delta`、`delta-op-mismatch`、`delta-unit-mismatch`、`bad-target`、`rho-out-of-range`、`missing-base`、`bad-approval` |
| `signApproval` | `bad-signer` + `parseSigma` 码 |
| `applySigmaPatch` | `parseSigma` 码、`unsigned`、`signature-mismatch`、`base-mismatch`、`bad-round`、`round-cap`、`unsupported-op`、`unknown-target`、`duplicate-target`、`bad-value`、`unknown-edge`、`invalid-function`、`trial-failed`、`catalog-frozen`、`duplicate-name`、`trial-mismatch`、`unstable-trial`、`dl-violation`、`anchor-regressed`、`compileKernel` 码 |
| `roundSample` | 非整数或超出 `1..5` 抛 `RangeError`（空列表返回 `[]`） |
| `reconcileDenominator` | `bad-input`、`duplicate-score`、`unknown-item`、`missing-score` |
| `finalizeResult` | `bad-outcome`、`unknown-outcome` |
| `holmAdjust` | `bad-p-value` |
| `clusterBootstrap` | `bad-input`、`empty-clusters`、`bad-options` |
| `signFlipExact` | `bad-input`、`too-many-differences` |
| `cohenDz` | 无拒绝码（非有限输入返回 `0`） |
| `passAtK` | `bad-k`、`bad-input`、`too-few-trials` |

## 6. 中性可运行示例

示例只使用 `urn:example:Order` 与 `urn:example:Customer`，一份带两个 `datatype` 属性与一个 `object`
属性的本体，两份快照记录，一个三步函数；它与 `tools/ontology-conformance.fixture.json` 是同一输入，
运行结果应逐字段等于一致性套件报告。

```ts
import type { OntologyDocument } from '@agentix-e/cortex-core/ontology';
import {
  checkDl,
  compileOntology,
  buildGraphSnapshot,
  createFunctionCatalog,
  composeFunction,
  trialFunction,
  registerFunction,
  freezeFunctionCatalog,
  compileKernel,
  verifyKernelDigest,
  executeKernel,
} from '@agentix-e/cortex-core/ontology';

const document: OntologyDocument = {
  id: 'urn:example:orders',
  classes: [
    { id: 'urn:example:Order', label: 'Order' },
    { id: 'urn:example:Customer', label: 'Customer' },
  ],
  properties: [
    {
      id: 'urn:example:orderNumber',
      kind: 'datatype',
      domain: 'urn:example:Order',
      range: 'http://www.w3.org/2001/XMLSchema#string',
      required: true,
    },
    {
      id: 'urn:example:total',
      kind: 'datatype',
      domain: 'urn:example:Order',
      range: 'http://www.w3.org/2001/XMLSchema#decimal',
    },
    {
      id: 'urn:example:placedBy',
      kind: 'object',
      domain: 'urn:example:Order',
      range: 'urn:example:Customer',
    },
  ],
};

const records = [
  { type: 'Customer', pk: 'c-1', fields: { name: 'Ada' }, links: [] },
  {
    type: 'Order',
    pk: 'o-1',
    fields: { orderNumber: 'A-1', total: 10.5 },
    links: [{ relation: 'placedBy', target: 'Customer/c-1' }],
  },
  {
    type: 'Order',
    pk: 'o-2',
    fields: { orderNumber: 'A-2', total: 4 },
    links: [{ relation: 'placedBy', target: 'Customer/c-2' }],
  },
  { type: 'Customer', pk: 'c-2', fields: { name: 'Grace' }, links: [] },
];

const sampleRecords = [records[0], records[1]];

// 1. DL 复核与 S 投影
checkDl(document); // { ok: true }
const compiled = compileOntology(document); // { document, shapes, fingerprint }

// 2. 双图快照
const options = { chunkSize: 64, quarantine: true };
const full = buildGraphSnapshot(records, options);
const sample = buildGraphSnapshot(sampleRecords, options);
if (!full.ok || !sample.ok) throw new Error('snapshot refused');

// 3. 函数组合、双图试跑、注册与冻结
const composed = composeFunction({
  name: 'orders_placed_by',
  accepts: ['rows'],
  returns: 'rows',
  params: [],
  steps: [
    {
      op: 'filter_relation_connected',
      ref: 'in',
      args: { relation: 'placedBy', anchor: 'Customer/c-1' },
    },
    { op: 'lookup_entities', ref: 'prev', args: { field: 'id' } },
    { op: 'project_properties', ref: 'prev', args: { fields: ['id', 'orderNumber'] } },
  ],
});
if (!composed.ok) throw new Error(composed.code);
const trial = trialFunction(composed.spec, {
  sample: sample.snapshot,
  full: full.snapshot,
  input: [{ id: 'Order/o-1' }],
  slots: {},
});
if (!trial.ok) throw new Error(trial.code);
const registered = registerFunction(createFunctionCatalog(), composed.spec, trial);
if (!registered.ok) throw new Error(registered.code);
const frozen = freezeFunctionCatalog(registered.catalog);
if (!frozen.ok) throw new Error(frozen.code);

// 4. 内核冻结与摘要复核
const compiledKernel = compileKernel({
  S: compiled.document,
  F: frozen.catalog,
  O: { label: 'example' },
  G: full.snapshot,
  OWS: { questions: ['urn:example:question:placed-by'] },
  policy: { decision: 'closed' },
  evaluator: { id: 'urn:example:evaluator', digest: 'urn:example:evaluator:digest' },
  toolchain: { node: '>=22.0.0', runtime: 'pure' },
});
if (!compiledKernel.ok) throw new Error(compiledKernel.code);
verifyKernelDigest(compiledKernel.kernel); // { ok: true }

// 5. 纯值执行与逻辑 tick
const out = executeKernel(compiledKernel.kernel, {
  function: 'orders_placed_by',
  input: [{ id: 'Order/o-1' }],
  slots: {},
  tick: 1,
});
// out.ok === true
// out.value === [{ id: 'Order/o-1', orderNumber: 'A-1' }]
// out.span = { kernelId, generation: 0, refused: false, code: null, rows: 1,
//              operators: ['filter_relation_connected', 'lookup_entities', 'project_properties'],
//              repairs: [], tick: 1, ticks: 3 }
```

## 7. 消费方一致性套件（conformance kit）

`AgentiX-E/cortex` 提供可执行套件 `tools/ontology-conformance.mjs`：输入一份 JSON，对**构建产物**
`packages/cortex-core/dist/ontology/index.js` 运行
`checkDl → compileOntology → buildGraphSnapshot → composeFunction / trialFunction / registerFunction /
freezeFunctionCatalog → compileKernel → verifyKernelDigest → executeKernel`，输出一份确定性 JSON 报告。
消费者在自己的仓库里执行它，不需要把消费者专属 schema 提交到 cortex。

**输入形状（版本 1）**：

| 字段 | 必填 | 语义 |
|---|---|---|
| `document` | 是 | `OntologyDocument`：`{ id, classes[], properties[] }` |
| `functions` | 是 | 非空 `FunctionSpecInput[]` |
| `records` | 是 | 快照记录数组 |
| `policy` | 是 | 对象，进入 `kernelId` |
| `evaluator` | 是 | `{ id, digest }`，非空字符串 |
| `toolchain` | 是 | 对象，进入 `kernelId` |
| `ticks` | 否 | 非负整数，请求的逻辑刻（默认 `0`） |
| `sampleRecords` | 否 | 试跑图记录（默认同 `records`） |
| `input` / `slots` | 否 | 试跑与执行的行输入 / 槽位（默认 `[]` / `{}`） |
| `questions` | 否 | 操作写集问题列表（默认 `[]`） |
| `object` | 否 | 内核的 `O` 部分（默认 `{}`） |
| `call` | 否 | 报告执行的函数名（默认第一个函数） |

**报告字段**：`kit`（`cortex-ontology-conformance/1`）、`ok`、`inputDigest`、`fingerprint`
（`compileOntology`）、`dl`、`functions[]`（`name` / `digest` / `stable`）、`snapshot`
（`fingerprint` / `records` / `quarantined`）、`catalog`（`digest` / `entries`）、`kernelId`、
`generation`、`digestVerified`、`execution`（`ok` / `code` / `rows` / `span`）。拒绝时报告带
`stage` 与 `code`，进程退出码为 `1`；用法、解析或输入包络错误退出码为 `2`。

**运行方式**：

```bash
node tools/ontology-conformance.mjs                          # 中性夹具
node tools/ontology-conformance.mjs --input <input.json>     # 消费者输入
```

中性夹具为 `tools/ontology-conformance.fixture.json`（`urn:example:Order` / `urn:example:Customer`）。
套件在 `pnpm test:tools` 的 CI 测试中运行：`tools/__tests__/test_ontology_conformance.py` 断言报告
字段、两次运行逐字节相同、非法 datatype range 在 `checkDl` 阶段被拒（`unknown-datatype`）。

**版本规则**：`kit` id 为 `cortex-ontology-conformance/<n>`。兼容变更是新增导出、新增可选输入字段或
新增报告字段，`kernelId` 的十项覆盖域与摘要域不变；任何改变 `kernelId` 覆盖域、摘要域、输入必填项或
退出码语义的变更都要提升 `<n>` 并同步本文。

## 8. 验证命令

```bash
node tools/ontology-kernel.mjs                      # 69 guaranteed export(s), 55 built module(s), 161 relative specifier(s)
node tools/ontology-kernel.mjs --self-test
node tools/ontology-independence.mjs --self-test
node tools/ontology-neutrality.mjs --self-test
node tools/ontology-neutrality.mjs                  # 0 hits
node tools/ontology-conformance.mjs                 # 中性夹具，退出码 0
node tools/entry-guard.mjs                          # 55 file(s), 881224 bytes, budget 904 KiB
node tools/bundle-guard.mjs --package packages/cortex-core --baseline tools/bundle-guard-core-baseline.json
python3 -m pytest tools/__tests__/test_ontology_table.py tools/__tests__/test_ontology_conformance.py tools/__tests__/test_ontology_neutrality.py -q
pnpm --filter @agentix-e/cortex-core exec vitest run src/ontology/__tests__/ontology-kernel-contract.test.ts
pnpm --filter @agentix-e/cortex-core exec vitest run src/ontology/__tests__/ontology-kernel-kernel.test.ts src/ontology/__tests__/ontology-kernel-sigma.test.ts
```

六个纯值模块（`ontology/kernel/operators.ts`、`functions.ts`、`snapshot.ts`、`kernel.ts`、`sigma.ts`、
`evaluator.ts`）逐文件四维覆盖率 100/100/100/100；`ontology-kernel-contract.test.ts` 只经公开子路径导入并
核对 69 条保证导出。`@agentix-e/cortex-core/ontology` 的子路径导出共 283 个运行时符号（含清单未逐条列出的
辅助函数，如 `checkDl`、`OPERATOR_TABLE`、`OP_KINDS`），清单保证的 69 条是兼容性承诺的最小集合。

## 9. 关联 issue 与互引

- 代码侧 issue：`AgentiX-E/cortex#6`（消费方中立性、通用契约与一致性套件）。
- 文档侧 issue：`AgentiX-E/cortex-docs#5`（本文替换已撤回的单消费方契约并清理其余文档）。
- 历史索引页：`docs/ONTOLOGY-KERNEL-CONSUMPTION-CONTRACT.md`（收敛为指向本文的指针）。
- 外部设计文档：`AgentiX-E/cortex` 的 `docs/ONTOLOGY-KERNEL.md` §2、§4、§5、§7a（同一组读数与
  可失败断言的英文说明）。
- 能力设计：`docs/09-ontology-capability-design.md`（121 项能力、模块依赖与沿革）。
- 测评口径：`docs/ANALYSIS-ONTOLOGY-BENCHMARK-LANDSCAPE.md` §8.11（编译闸门的本地协议对齐与口径纪律）。
