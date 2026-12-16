# 第二消费契约：Operon 加载 `@agentix-e/cortex-core/ontology`

本文是 `@agentix-e/cortex-core/ontology` 的第二消费契约，服务以 **OaK 编译闸门（OCK）** 方式消费本体内核的宿主（Operon）。第一消费契约（NovaDB 的第三投影）见 `docs/ONTOLOGY-KERNEL-CONSUMPTION-CONTRACT.md`，该文件逐字保留、不做兼容性改写；两份契约共享同一个入口、同一个清单与同一组门禁，只在「谁是消费方」与「消费方要钉住哪些字段」上不同。

所有数字均来自本仓库构建产物与门禁脚本的实测（2026-12-16，§236.239 / §236.241，`AgentiX-E/cortex#4`、`#5`），不来自下游转述。

## 1. 定位与一条原则

Operon 把本体当作**可编译、可冻结、可重测的内核**：

```
K = (S, F, O, G, OWS, policy, evaluator, toolchain, generation, parentRef)
```

其中 `S` 是 `OntologyDocument`、`F` 是冻结的函数目录、`G` 是 `GraphSnapshot`、`OWS` 是操作写集（可提问的问题集）、`policy` / `evaluator` / `toolchain` 是宿主声明的策略、评测器与工具链，`generation` 与 `parentRef` 给出版本身份。`kernelId` 是上述十项的规范化 JSON 的 SHA-256：

```ts
import {
  compileKernel,
  verifyKernelDigest,
  executeKernel,
  buildGraphSnapshot,
  createFunctionCatalog,
  trialFunction,
  registerFunction,
  freezeFunctionCatalog,
  parseSigma,
  signApproval,
  applySigmaPatch,
  roundSample,
} from '@agentix-e/cortex-core/ontology';
```

**一条原则：一个概念一个名字。** `S` 侧直接复用既有纯值 API（`compileOntology`、`exportOWL`、`exportSHACL`、`validateShapes`、`materializeRl`、`createProposal`/`decide`），F 侧与冻结层由本轮落地的六个纯值模块提供，不在 Operon 侧另造第二套类型空间。同一份代码、同一份清单、同一条门禁。

## 2. 调用面

### 2.1 S 侧（既有，不变）

`compileOntology`（指纹只覆盖 `S`、与旧版逐字节相同）、`exportOWL` / `exportSHACL` / `toJSONLD`、`validateShapes`、`materializeRl`（78/78、17/17）、`createProposal` / `decide`（六状态六动作）、`applyPatch` / `diffDocuments`。`compileOntology.fingerprint` 保持原语义；内核身份由 `compileKernel` 的 `kernelId` 覆盖全部十项。

### 2.2 F 侧与冻结层（本轮新增，28 个保证导出）

| 组 | 符号 | 作用 |
|---|---|---|
| 算子与 DSL | `OPERATOR_TABLE`、`checkDsl`、`composeFunction`、`executeFunction` | 九算子闭集（`extract_runtime_slots`、`lookup_entities`、`traverse_relations`、`project_properties`、`filter_property_categorical`、`filter_relation_connected`、`filter_numeric`、`filter_set_overlap`、`aggregate_values`）；受限步进 DSL；禁节点/禁字符串一律 `forbidden-node` |
| 目录与试跑 | `trialFunction`、`createFunctionCatalog`、`registerFunction`、`freezeFunctionCatalog`、`verifyFunctionCatalog` | 双图试跑（先 sample 后 full，两次 full 摘要相同）后才可注册；目录关闭后拒绝注册；目录摘要 = 排序后的 `(name, digest)` 列表摘要 |
| 图快照 | `buildGraphSnapshot`、`graphIndex`、`gateGraph`、`gateRows`、`mergeSnapshots` | 规范化折叠 `κ=(type, pk)`、冲突保留 canonical 较小者并计数、`quarantine` 迭代至不动点、派生边、倒序/任意分块同指纹、增量合并等于拼接后重建 |
| 内核 | `compileKernel`、`verifyKernelDigest`、`mutateKernel`、`executeKernel`、`checkDl` | 深冻结值、`kernelId` 覆盖十项、DL 复核（`S` 变更；`domain`/`object` range 必须是已声明类，`datatype` range 必须属于共享 `XSD_RANGES`）、写尝试返回 `frozen-kernel`、每次执行产出一条 span（逻辑 `tick`/`ticks`，无墙钟） |
| 受控 patch | `parseSigma`、`signApproval`、`applySigmaPatch`、`roundSample` | `σ=(u,a,δ,ρ)` 四元组；签名覆盖 domain/`baseKernelId`/`u`/`a`/`delta`/`rho`/`signer`；`generation+1` 且 `parentRef` 指向旧 `kernelId`；轮次上限 5、每轮 20% 抽样按 `sha256Hex("round:item")` 排序 |
| 评分算术 | `reconcileDenominator`、`finalizeResult`、`holmAdjust`、`clusterBootstrap`、`signFlipExact`、`cohenDz`、`passAtK` | 分母对账、全 outcome 计数（非 `correct` 一律 0）、Holm、固定种子簇 bootstrap、精确符号翻转（`n>16` 返回 `too-many-differences`）、`dz`、`pass^k` |

清单与门禁同步：`packages/cortex-core/src/ontology/manifest.ts` 的保证导出为 **69 条**（30 原始 + 9 主机端口 + 28 编译闸门 + `extendAlignmentZone` + §236.243 新增 `proposePropertyAlignments`），`tools/ontology-kernel.mjs` 的 `REQUIRED` 逐条核对；构建闭包 **54 个模块、157 条相对说明符**；入口预算是 **904 KiB**（实测 857,321 B = 837 KiB，54 文件）；`./ontology` 打包基线 **76,819 B gzip**（根入口 58,571 B）。`cortex/docs/ONTOLOGY-KERNEL.md` §7a 为同一组读数的外部设计说明。

### 2.2.1 `checkDl` 的端点规则与一致性不变量（§236.241 / issue #5）

`checkDl(document)` 对 `S` 做确定性复核，端点规则按属性 `kind` 分支（源码：`packages/cortex-core/src/ontology/kernel/kernel.ts`；共享常量：`packages/cortex-core/src/ontology/projection.ts` 的 `XSD_RANGES`）：

- **`domain` 始终必须是已声明类**（否则 `unknown-class`）；
- **`kind === 'object'` 的 `range` 必须是已声明类**（否则 `unknown-class`，保持原语义）；
- **`kind === 'datatype'` 的 `range` 必须属于 `XSD_RANGES`**——一个封闭的绝对 XSD 1.1 数据类型 IRI 集合（`xsd:string`、`integer`、`decimal`、`boolean`、`dateTime`、`date`、`time`、`float`、`double`、`byte`/`short`/`int`/`long` 等整数族、`gYear`/`duration` 等）；非字符串、空串、相对 IRI、非 XSD 类型、未知 XSD 类型一律 **`unknown-datatype`**，不再与 `unknown-class` 混用；
- `kind` 不是 `object`/`datatype` 的属性返回 `bad-property`。

`XSD_RANGES` 只在 `projection.ts` 声明一次，`checkDl` 直接从同一模块读取，禁止两处各写一份导致漂移。本修复不改变 `kernelId` 的十项覆盖域，不改变 `compileOntology.fingerprint` 语义，不改变 `S` 的公开值形态，仍为纯值闭包（无 I/O、时钟、随机、网络）。

**一致性不变量（回归断言）**：对一份端点完整、数据类型合法且无环的 `OntologyDocument`（`compileOntology` 接受并投影成功），`checkDl` 必须返回 `{ok: true}`；同一 `S` 两次 `compileKernel` 必须给出相同 `kernelId` 且 `verifyKernelDigest` 为 `{ok: true}`。测试位于 `ontology-kernel-kernel.test.ts`（`accepts datatype properties with a supported XSD range beside object properties`）与 `ontology-kernel-sigma.test.ts`（`rejects a datatype property whose range is not a supported XSD datatype`）。

**Operon 投影见证（真实消费方）**：以 Operon 的 `OAK_SCHEMA`（3 个类、13 个属性：10 个 `datatype` + 3 个 `object`）投影出的 `OntologyDocument` 为例：`compileOntology(doc).fingerprint` 可成功计算（OWL 45 quads / SHACL 56 quads，`validateShapes` `conforms: true`，`materializeRl` 78/78）；修复前 `checkDl(doc)` 返回 `{ok:false, code:'unknown-class'}`（仅 `datatype` 属性触发，过滤为仅对象属性的文档则 `{ok:true}`），修复后 `checkDl(doc)` 返回 **`{ok:true}`** 且 `compileKernel` 可冻结。可复算片段：

```ts
import { checkDl, compileKernel, compileOntology } from '@agentix-e/cortex-core/ontology';

const doc = {
  id: 'urn:oak:schema',
  classes: [{ id: 'urn:oak:Goal' }, { id: 'urn:oak:Task' }, { id: 'urn:oak:Metric' }],
  properties: [
    { id: 'urn:oak:title', kind: 'datatype', domain: 'urn:oak:Goal', range: 'http://www.w3.org/2001/XMLSchema#string' },
    { id: 'urn:oak:weight', kind: 'datatype', domain: 'urn:oak:Goal', range: 'http://www.w3.org/2001/XMLSchema#integer' },
    { id: 'urn:oak:dependsOn', kind: 'object', domain: 'urn:oak:Task', range: 'urn:oak:Goal' },
  ],
} as const;
compileOntology(doc).fingerprint; // string
checkDl(doc);                      // { ok: true }
checkDl({ ...doc, properties: [{ id: 'urn:oak:bad', kind: 'datatype', domain: 'urn:oak:Goal', range: 'urn:oak:Goal' }] });
// { ok: false, code: 'unknown-datatype' }
```

消费方证据键：`operon-docs` 的 `operon-lab/evidence/oak.json` → `oak.cortex.kernelSnapshot.dlProjectedSchema`（修复前 `{ok:false, code:'unknown-class'}` → 修复后 `{ok:true}`）与 `dlClassOnlySchema`（始终 `{ok:true}`）；对应断言 `OAK_cortex_kernel_exports_match_the_operator_table_and_snapshot_gate`（`operon-lab/suites/oak.mjs`）。

## 3. 冻结摘要的覆盖域（字段闭集）

`kernelId = sha256Hex(canonicalJson({ S, F, O, G: G.fingerprint, OWS, policy, evaluator, toolchain, generation, parentRef }))`

| 字段 | 类型 | 是否进 `kernelId` | 说明 |
|---|---|---|---|
| `S` | `OntologyDocument` | 是（整体） | `compileOntology.fingerprint` 仍只覆盖它 |
| `F` | `FunctionCatalog` | 是（整体） | 目录摘要已含排序 `(name, digest)` |
| `O` | 任意可规范化记录 | 是 | 宿主声明的本体外参数（原样进摘要） |
| `G_fingerprint` | `string` | 是（只取指纹） | 快照的 `records`/`folds`/`derived` 已折叠进指纹 |
| `OWS` | `{questions: string[]}` | 是 | 可提问的问题集 |
| `policy` | 记录 | 是 | 宿主策略 |
| `evaluator` | `{id, digest}` | 是 | 固定 id + 配置摘要 |
| `toolchain` | 记录 | 是 | 工具链声明 |
| `generation` | 整数 ≥ 0 | 是 | 每次 `applySigmaPatch` 加 1 |
| `parentRef` | `string \| null` | 是 | 无父代时为 `null`，否则为旧 `kernelId` |

**任何一项变化就是另一个内核。** 因此「这次运行到底是哪一版」可由值本身判定，不需要外部登记表；`verifyKernelDigest(kernel)` 在 `not-a-kernel`、`not-frozen`、`kernelId-mismatch` 三种情形下拒绝。

## 4. 失败码到消费方语义的映射（闭集）

所有拒绝都是带标签的联合值，不抛错；码是闭集，消费方只能按码分支，不得解析 `path` 之外的自然语言。

| 拒绝码 | 来自 | 消费方语义 |
|---|---|---|
| `forbidden-node` | `checkDsl` / `composeFunction` | 函数含禁节点或禁字符串（`eval`、`Function`、`require`、`process`、`constructor`、`prototype`、`__proto__`、`$*`），拒绝进入目录 |
| `not-a-spec` / `bad-name` / `bad-accepts` / `bad-param` / `bad-returns` | `composeFunction` | 函数声明形状不合法，构建期拒绝 |
| `bad-ref` / `unknown-slot` / `type-mismatch` | `composeFunction` | 步骤引用只可回指已完成步骤、输入或 `slot`；类型流不成立即拒 |
| `return-kind-mismatch` / `row-outside-snapshot` / `missing-slot` / `bad-input` / `unstable-trial` | `executeFunction` / `trialFunction` | 试跑未通过：声明返回类型与实际不符、结果行越出样例图、槽缺失、输入非法或两次 full 摘要不同 |
| `duplicate-name` / `catalog-frozen` / `not-composed` / `digest-mismatch` / `trial-mismatch` / `not-a-catalog` | `registerFunction` | 目录拒绝注册；`not-composed` 表示未走 `composeFunction`，`digest-mismatch` 表示内容被改 |
| `malformed-record` / `dangling-link` | `buildGraphSnapshot`（`quarantine:false`） | 输入含畸形记录或悬空链接，快照拒绝生成；打开 `quarantine` 时改为剔除并计数 |
| `not-a-snapshot` / `snapshot-mismatch` | `gateGraph` | 图不是快照或指纹移动，拒绝作为内核 `G` |
| `rows-outside-snapshot` | `gateRows` | 结果行指向快照外实体，拒绝返回 |
| `bad-parts` / `dl-violation` / `function-catalog-invalid` / `bad-graph` / `bad-evaluator` / `bad-generation` / `bad-parent` | `compileKernel` | 内核编译拒绝；`path` 透传子码（如 DL 检查码、目录校验码） |
| `dl-violation`（带 `path`=DL 码：`bad-document`、`bad-class`、`duplicate-class`、`unknown-class`、`unknown-datatype`、`bad-property`、`cycle`） | `checkDl` / `applySigmaPatch` | `S` 变更破坏类唯一性、父类存在性、属性端点（类端点缺失=`unknown-class`，数据端点非法=`unknown-datatype`）或子类无环 |
| `kernelId-mismatch` / `not-frozen` / `not-a-kernel` | `verifyKernelDigest` / `executeKernel` | 内核被篡改、未冻结或不是内核值 |
| `frozen-kernel` | `mutateKernel` | 写尝试被具名拒绝，返回 `{refused:true, code:"frozen-kernel", kernelId, attempt}` |
| `bad-tick` / `unknown-function` | `executeKernel` | `tick` 非非负整数或请求的函数不在冻结目录 |
| `not-a-sigma` / `unknown-unit` / `unknown-action` / `missing-delta` / `delta-op-mismatch` / `delta-unit-mismatch` / `bad-target` / `rho-out-of-range` / `missing-base` / `bad-approval` | `parseSigma` | `σ` 形状不合法；`delta.op===a`、`delta.unit===u`、`ρ∈[0,1]`、`baseKernelId` 必填 |
| `unsigned` / `signature-mismatch` / `bad-signer` | `applySigmaPatch` / `signApproval` | 未签名或签名与规范化内容不符（含 signer 被换） |
| `base-mismatch` / `bad-round` / `round-cap` | `applySigmaPatch` | patch 不是写给当前内核、轮次非整数或超过 1..5 上限 |
| `unsupported-op` / `unknown-target` / `duplicate-target` / `bad-value` / `unknown-edge` / `invalid-function` / `trial-failed` | `applySigmaPatch` | 单元补丁不可应用：`S`/`F`/`Q` 各自的允许动作与目标存在性；F 的 add 必须过 compose+trial 后注册 |
| `anchor-regressed` | `applySigmaPatch` | anchor 集里某个已正确期望值在新内核上发生变化，整轮丢弃 |
| `missing-score` / `duplicate-score` / `unknown-item` | `reconcileDenominator` | 计划与语料的分母对不上，拒绝出分 |
| `too-many-differences` | `signFlipExact` | n>16，拒绝近似，要求改用精确可算的样本或换检验 |

## 5. `σ` 的定位：编译候选代的输入，不是行为历史的优化字段

`σ=(u,a,δ,ρ)` 只做一件事：**编译出下一代的候选内核**（`generation+1`，`parentRef=previous.kernelId`，旧代仍可读）。它必须经过同一组闸门：`u='S'` 走 `checkDl`；`u='F'` 走 `composeFunction` → `trialFunction`（双图试跑）→ 注册并冻结；`u='Q'` 只支持 `add`/`inject`/`rename`；之后统一做 anchor 回归检查。`ρ` 是抽样比例约束下的权重字段，`roundSample` 按轮次给出确定性 20% 样本，没有任何随机源。

**`σ` 不得进入行为历史的优化字段。** Operon 的行为历史是 append-only 记录，其允许字段之外一律拒绝（字段闭集），其中七个字段被具名拒绝并返回 `E_AGENT_OPTIMIZATION_FORBIDDEN`、链头不变：`reflection`、`optimization`、`skillGeneration`、`trainingSignal`、`promptUpdate`、`reward`、`gradient`。cortex 侧的对应约束是：

- `parseSigma` / `applySigmaPatch` 只接受 `u∈{S,F,Q}`、`a∈{add,tighten,relax,rename,inject}` 与 `δ` 的受限字段（`op`、`unit`、`target`、`value?`），未知键不进入 `kernelId` 的规范化输入；
- `applySigmaPatch` 的拒绝值是闭集（§4），消费方不得把 `σ` 的字段投影进自己的行为历史 schema；
- 行为历史本身由 cortex 的 `contract.ts` 账本（`append` / `verifyLedger`，preimage 链式 SHA-256，`O-44`）提供值级审计；**与宿主另一份 `auditChain` 实现逐字节同构的声明不在本仓库断言**——本仓库可验证的范围是 `append` 后既有前缀逐字节不变与 `verifyLedger` 的可复算；跨实现相等须由宿主侧把同一 `GENESIS` 与字段序喂入两边后核对哈希，本契约不替代那次核对。

## 6. cortex 与宿主的边界

| 属于 cortex | 属于宿主（Operon） |
|---|---|
| `S` 的编译、投影、校验、RL 闭包、审批状态机 | 持有哪些本体、谁来审批、租约与法定人数 |
| `F` 的 DSL、九算子、类型流、摘要、试跑、目录冻结 | 写哪些函数、给哪些算子配哪些槽、何时发起试跑 |
| `G` 的规范化快照、折叠、冲突、隔离、派生边、门禁 | 数据从哪来（DB/日志/导入）、分块与增量合并的调度 |
| `kernelId` 与十项覆盖域、深冻结、不可变 | `O` / `policy` / `evaluator` / `toolchain` 的实际内容与摘要来源 |
| `σ` 的形状、签名校验、单元补丁校验、anchor 回归、轮次上限与抽样 | Judge 的轮次推进、候选代的人工/自动接受策略、行为历史的落盘 |
| 评分算术（分母对账、计数 outcome、统计量） | 题目计划、语料、模型调用与预算 |
| 审计账本的追加与验证 | 账本的持久化、导出与服务化 |

cortex 层不引入 Ontology DB、时钟、随机源、网络或模型调用（`tools/ontology-independence.mjs` 的闭包检查 + 8 个自检变异）；LLM 产出的补丁只能作为 `σ` 的输入，不得直接写生产图或在线改定义。

## 7. 面向宿主的配置项

宿主侧配置项与 cortex 值的对应关系：

| 配置项 | 取值 | 对应 cortex 机制 |
|---|---|---|
| 内核是否冻结 | `true`（唯一受理值） | `compileKernel` 深冻结；`mutateKernel` 恒为 `frozen-kernel`；`verifyKernelDigest` 校验 `not-frozen` |
| 图闸门开关 | `quarantine: false \| true`；`chunkSize` 正整数；`derive` 规则集 | `buildGraphSnapshot(records, {quarantine, chunkSize, derive})`；`quarantine:false` 下畸形/悬空拒绝，`true` 下剔除并计数至不动点；`gateGraph`/`gateRows` 另行拒绝移动的摘要与越界行 |
| 修复策略 | 算子返回的 `repairs` 只读记录；不提供自动改写 | `OPERATOR_TABLE` 的 repair 原因闭集（`missing-slot`、`unknown-entity`），`executeFunction` 去重上报；宿主决定是否重试或拒绝该结果 |
| Judge 轮次与抽样比例 | 轮次 1..5；每轮 20% | `roundSample(items, round)` 返回 `max(1, ceil(0.2 n))` 个按 `sha256Hex("round:item")` 排序的项；超出 5 轮或非整数抛 `RangeError`；`applySigmaPatch` 的 `round-cap` 拒绝 |
| evaluator 固定摘要 | `{id, digest}`，非空 | `KernelEvaluator` 必须随内核编译；`bad-evaluator` 拒绝缺省或非记录 |
| 审计链写出方 | 宿主；cortex 提供值与验证 | `contract.ts` 的 `append`/`verifyLedger`（`O-44`）；跨实现同构由宿主核对（§5） |
| anchor 集 | `{id, function, input?, slots?, expected}[]` | `SigmaContext.anchors`；`applySigmaPatch` 在旧内核上成立、在新内核上必须相等，否则 `anchor-regressed` |

## 8. 控制面 / 数据面 API 与调用示例

### 8.1 数据面（只读）

数据面不产生任何新代、不写任何值；只读内核、快照、目录与评分：

- `executeKernel(kernel, { function, input?, slots?, tick })` → `{ok, code, value, span}`，其中 `span = {kernelId, generation, refused, code, rows, operators, repairs, tick, ticks}`；标签全部取自闭集，`ticks = operators.length`。
- `graphIndex(snapshot)` → `{byId, idsByType, out, inbound}`（一次性冻结视图）。
- `gateGraph(snapshot)` / `gateRows(snapshot, rows)` → `{ok:true}` 或 `{ok:false, code}`。
- `verifyKernelDigest(kernel)` / `verifyFunctionCatalog(catalog)` → 校验值未被篡改。
- `finalizeResult` / `holmAdjust` / `clusterBootstrap` / `signFlipExact` / `cohenDz` / `passAtK`：纯算术，不触碰内核。

```ts
const out = executeKernel(kernel, { function: 'employees_named', slots: { city: 'Paris' }, tick: 0 });
if (!out.ok) throw new Error(out.code ?? 'refused');
out.span; // { kernelId, generation, refused, code, rows, operators, repairs, tick, ticks }
```

### 8.2 控制面（只产出候选代并要求签名）

控制面只做「编译候选代」，绝不原地改写内核：

```ts
const graph = buildGraphSnapshot(records, { quarantine: true, chunkSize: 64 });
if (!graph.ok) throw new Error(graph.code);

const parsed = parseSigma({ u: 'F', a: 'add', delta: { op: 'add', unit: 'F', target: 'employees_named', value: spec }, rho: 0.2, baseKernelId: kernel.kernelId });
if (!parsed.ok) throw new Error(parsed.code);
const signed = signApproval(parsed.sigma, 'reviewer-1');
if (!signed.ok) throw new Error(signed.code);

const next = applySigmaPatch(kernel, signed.sigma, { round: 1, sample: sampleGraph, full: graph, anchors });
if (!next.ok) throw new Error(next.code);
next.kernel.generation; // previous.generation + 1
next.previous.kernelId; // next.kernel.parentRef
```

要点：

- 每个 `σ` 必须带 `baseKernelId` 与 `approval`；签名 = `sha256Hex(canonicalJson({domain:'cortex.sigma.approval', baseKernelId, u, a, delta, rho, signer}))`。
- 一次 `applySigmaPatch` 至多前进一代；旧代通过返回值 `previous` 保持可读。
- 失败时内核不变，拒绝码是闭集的；调用方不得重试到改变语义——`anchor-regressed` 表示本轮必须丢弃。
- 控制面的输入可以来自 LLM/Judge，但只能经 `σ` 与同一组闸门进入，不能直写 `S`/`F`/`G`。

## 9. 验收命令（本仓库实跑）

```bash
node tools/ontology-kernel.mjs            # 69 guaranteed export(s), 54 built module(s), 157 relative specifier(s)
node tools/ontology-kernel.mjs --self-test
node tools/entry-guard.mjs                # 54 file(s), 857321 bytes, budget 904 KiB
node tools/bundle-guard.mjs --package packages/cortex-core --baseline tools/bundle-guard-core-baseline.json
node tools/ontology-independence.mjs --self-test
python3 -m pytest tools/__tests__/test_ontology_table.py -q
pnpm --filter @agentix-e/cortex-core exec vitest run src/ontology/__tests__/ontology-kernel-contract.test.ts
pnpm --filter @agentix-e/cortex-core exec vitest run src/ontology/__tests__/ontology-kernel-kernel.test.ts src/ontology/__tests__/ontology-kernel-sigma.test.ts
# 消费方交叉见证：operon-docs/operon-lab/suites/oak.mjs 的 OAK_cortex_kernel_exports_match_the_operator_table_and_snapshot_gate
# 与 operon-lab/evidence/oak.json 的 oak.cortex.kernelSnapshot.dlProjectedSchema / dlClassOnlySchema
```

新增六个纯值模块（`ontology/kernel/operators.ts`、`functions.ts`、`snapshot.ts`、`kernel.ts`、`sigma.ts`、`evaluator.ts`）逐文件四维覆盖率 100/100/100/100；对应 65 例测试（`ontology-kernel-functions`、`-snapshot`、`-kernel`、`-sigma`、`-evaluator`），另 `ontology-kernel-contract.test.ts` 仅经公开子路径导入并核对 69 条保证导出。能力清单 120 项全部 shipped（`O-102`–`O-118` 为 kernel/measurement 族；§236.240 新增 `O-119` learning 族对齐补全；§236.243 新增 `O-120` 属性对齐），`docs/ONTOLOGY-KERNEL.md` §6 的能力表由 `tools/ontology-independence.mjs --write` 生成并与代码逐格比对。

## 10. 互引

- 代码侧 issue：`AgentiX-E/cortex#4`（G-01…G-08 的实现落点与验收）、`AgentiX-E/cortex#5`（`checkDl` datatype range 与 `unknown-datatype`，§236.241）。
- 文档侧 issue：`AgentiX-E/cortex-docs#3`（本文与能力清单/测评口径/API 文档）、`AgentiX-E/cortex-docs#4`（本文 §2.2.1 端点规则与 Operon 投影见证）。
- 第一消费契约（NovaDB）：`docs/ONTOLOGY-KERNEL-CONSUMPTION-CONTRACT.md`（该文件保留 39 导出时的读数，文末互引本文并注明当前为 69）。
- 外部设计文档：`cortex/docs/ONTOLOGY-KERNEL.md` §2、§3、§5、§7a（同一组读数的英文说明）。
- 消费方文档：`AgentiX-E/operon-docs` 的 `OPERON-TECHNICAL-PLAN.md` §51 与 `OPERON-WHITEPAPER.md` §18（issue #3 指定的互引位置；以消费方仓库当前内容为准）。
- 测评口径：`docs/ANALYSIS-ONTOLOGY-BENCHMARK-LANDSCAPE.md` 的「编译闸门」本地等价构造（八任务族 × 种子、固定分母、配对统计；REFERENCE_ONLY）。
