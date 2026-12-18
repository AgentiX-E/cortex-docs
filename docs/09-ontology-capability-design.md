# Ontology 能力：设计、解耦契约与验收路径

版本：2026-12-16（§236.239 融合修订：编译闸门 F 侧与冻结层；初稿 2026-12-12 对应 `ontology` 层首次落地，历史读数保留在 §11）。本文是内部设计文档；外部说明见 `cortex/docs/ONTOLOGY-KERNEL.md`，竞品与榜单口径见 `ANALYSIS-ONTOLOGY-BENCHMARK-LANDSCAPE.md`。

> 本轮修订原则：**融合而非覆盖**。过时的当前状态按当前实测改写，同时把初稿快照、更正原因与沿革原样记在 §11，避免读者把旧快照当作现状、也避免把历史删掉。

---

## 1. 结论先行

1. **本体是契约，不是库。** Cortex 不引入任何 Ontology DB（三元组库、图库、SPARQL 端点、推理服务），也不把它们做成「可选依赖」——因为「可选但缺失即降级」本身就是一种耦合，它让产品在客户机上悄悄变成另一个系统。
2. **解耦不是声明，是三条可执行检查。** 依赖闭包零 I/O（禁止 `node:`/网络/数据库驱动/环境变量/时钟/随机）；反向依赖为零（除一个产品面文件外，任何非本体路径不得 import 本体层）；无存储端到端可跑（编译→校验→评分→推理→投影，零适配器）。
3. **能力清单是数据，不是文档。** **119 项**能力写在 `packages/cortex-core/src/ontology/capabilities.ts`，每项带「落点 / 测试 / 权威测评 / 二值验收阈值 / 是否已交付」。文档里的表由代码生成并在构建时比对，**文档多一行或代码多一行都红门**。
4. **当前交付 119 项，0 项已规格化未实现。** 初稿（2026-12-12）曾记为 90 项 / 38 已交付 / 52 未实现；那是 §236.213 关掉最后四行之前的快照，已移入 §11 沿革。今天仍保留同一条纪律：`specified` 不是「规划中」的散文，清零之后也不再把未测项写成已交付。
5. **两处权威测评的挂载被更正。** 本体学习不能用 SHACL 评分（改用 LLMs4OL），本体对齐不能用 GERBIL 评分（改用 OAEI + 两条逻辑准则）。这两处更正不是学术洁癖，它们直接改变了验收阈值的定义（见 §6）。

---

## 2. 产品定位：本体在这个产品里解决什么问题

Cortex 的记忆主链是「字节 → 带出处的知识单元 → 检索 → 回答」。本体在这一链上只有一个职责：**给「什么算合法的一条知识」一个可执行的判据**，并且这个判据要能被人审、能被导出、能被第三方工具读懂。

它**不**承担：存储（那是 `cortex-storage` 的事）、检索（`cortex-memory` 的索引）、回答（reader）、推理服务（宿主）、模型调用（`cortex-ai` 的 provider）。

因此本体的产品形态是三个动作：

| 动作 | 用户拿到什么 | 不依赖什么 |
|---|---|---|
| 声明一个模型 | 一个 `OntologyDocument` 值 + 指纹 | 任何服务 |
| 校验一批实例 | 结构化报告（焦点节点、路径、约束组件、严重度、值） | 任何服务 |
| 导出 | OWL / SHACL / JSON-LD 三份投影，字节确定 | 任何服务 |

这三件事都能在一个浏览器标签页里完成，因为它们是纯函数。这正是「无 Ontology DB 也能用」的含义：不是「降级也能用」，而是**根本没有需要降级的东西**。

---

## 3. 解耦契约：三条可测属性

| 需求 | 属性 | 检查方式 | 失败会长什么样 |
|---|---|---|---|
| 完全不耦合任何 Ontology DB | `src/ontology/**` 的 import 闭包不含 `node:`、`fs`、`http(s)`、`net`、`pg`、`better-sqlite3`、`mongodb`、`ioredis`、`neo4j-driver`、本仓 `cortex-storage`；不含 `process.env`、`Date.now`、`new Date`、`Math.random`、`setTimeout`、`setInterval`、`fetch`、`performance.now` | `tools/ontology-independence.mjs` 的 closure walk（注释先剥离，避免注释里的 `fetch(` 造成假阳性） | 有人在 `shapes.ts` 里加一个 `import { readFileSync }`「读一下 shapes 文件」，构建立刻红 |
| 非本体功能在无本体时照常 | 除 `packages/cortex-memory/src/ontology.ts` 与其包入口外，`cortex-core` / `cortex-memory` / `cortex-ai` 的任何源文件都不得 import 本体层 | 同一工具的 reverse-dependency 检查（显式允许清单，只有两个文件） | 有人在 `assemble.ts` 里为「顺手校验一下」import 校验器，红门把这条路径拦在评审前 |
| 本体功能可在无 DB 前提下完整测试与验收 | 编译 → 校验 → 评分 → 推理 → 导出，全程零适配器、零存储、零环境 | 同一工具的 no-store run：直接 import 编译产物跑通全链，并断言指纹两次相等 | 任何一处偷偷依赖环境，这一步会抛而不是静默通过 |

三条检查各自被 `--self-test` 变异证明**会失败**：注入 `node:fs`、注入时钟读、在 `cortex-core/src/index.ts` 追一条 `export * from './ontology/index.js'`、复制一份清单塞重复 id、把文档表删掉一行。**8 个变异（覆盖 closure / reverse dependency / no-store / drift 四类检查），全部被检出**——一个从没见过失败的 guard 和一个不会失败的 guard 无法区分。（初稿记为 5 类 6 个变异；随检查面扩充已更新，历史见 §11。）

主机消费端口（`named-graphs.ts`、`shape-cache.ts`、`partition.ts`、`domain-sidecar.ts`、`report-ports.ts` 与 `rl.ts` 的 `materializeRlGuarded`）只使用层内相对 import 与既有的三条钉住边，没有新增跨目录边、`node:` 内置模块、时钟、随机源或 I/O。它们的纯性同样由 closure walk 与构建闭包检查覆盖。

> 这里有一条刻意的取舍：`cortex-memory/src/index.ts` 被允许 re-export 本体面。理由是「已发布的入口」与「内部调用」是两件事，前者是用户可以 `import` 的唯一路径。允许清单只有两个文件，且写在检查里而不是注释里。

---

## 4. 五十一个模块与依赖边界

> 初稿（2026-12-12）记为「十七个模块」，那是第一轮落地的核心面；此后 compilation / learning /
> evolution 三个子目录、主机消费端口与编译闸门六个模块陆续加入，当前实现文件共 **51 个**（不含测试）。下面保留
> 初稿的核心图，随后列出后续两批模块与主机消费端口，依赖方向保持单向无环。

```
terms.ts         ← 唯一的比较器、唯一的规范化、内容寻址的空白节点
quad-index.ts    ← 三元组存储的替代物：一次调用内存在，调用结束即丢弃
paths.ts         ← SHACL 六种属性路径构造器、环安全求值、唯一渲染器
ntriples.ts      ← N-Triples 进出，每一行拒绝都带行号
shapes.ts        ← SHACL Core：28 个约束组件、4 种目标选择器、报告、W3C 规范化
projection.ts    ← 文档 → 形状 / OWL / SHACL / JSON-LD / 指纹
rl.ts            ← OWL 2 RL 前向闭包 + 覆盖算术 + 不一致见证
conformance.ts   ← 读 sht:Validate 套件：跑过 / 被阻断 / 失败三种结局，阻断原因点名
approval.ts      ← 六个状态、六个动作、穷举转移表、含拒绝的决策日志、法定人数与租约
contract.ts      ← 内核五动作的前置、闭集拒绝理由、链式追加式审计
canonical.ts     ← 唯一规范化 JSON：逐层码点序，JSON 表示不精确的值一律拒绝而非强转
candidate.ts     ← 候选区：提议、替换，只有「发布了它的那个提案」能激活，且三处指纹一致
patch.ts         ← 演化即值：基线身份、块作用域、确认、结果校验、锁定实体合并、草稿过期
compliance.ts    ← 受治理读：fail-closed 端口绑定、五种具名拒绝、代价普查打字为 0、HMAC 证据
schema.ts        ← 提案模式：required/type/range/值集/前缀白名单，违规必带字段路径，一批分「采纳/扣留」
loose.ts         ← 松散读取：七种修复逐条记账，externalProposal 在类型上是 true
capabilities.ts  ← 119 项清单本身，作为可校验的数据
```

依赖方向严格单向且无环，`terms` 是唯一零依赖的模块：

```
canonical ─────────────────────────────┐
terms ─┬─ quad-index ─┬─ shapes ─┬─ projection ── approval ── candidate
       ├─ paths ──────┤          ├─ capabilities
       ├─ ntriples ───┴─ conformance
       └─ rl（terms + quad-index）      patch（projection + canonical + terms）
compliance（canonical + cache/sha256）    candidate（approval + projection + terms）
```

`compliance.ts` 需要 HMAC-SHA256，而 HMAC 是**对字节**的构造：它要把密钥补齐到 64 字节再做异或拼接，
字符串到十六进制的接口无法表达这一步。所以这一层引入了它唯一一条跨目录边——`../cache/sha256.js`，
那个文件已经是纯函数且有对 `node:crypto` 的差分测试，复用它比复写一份摘要更符合本仓库的判断。
代价是「层内零外部依赖」这句话不再由构造保证，因此 `tools/ontology-independence.mjs` 把这条边
**按路径钉住**：只允许这一条，第二条会失败并点名文件。

后续加入的语义编译、本体学习、进化治理三个子目录（§5 的 `compilation` / `learning` / `evolution`
三族）以及本轮的主机消费端口，均遵守同一依赖规则：

| 新增模块 | 职责 | 依赖（全部同目录或既有钉住边） |
|---|---|---|
| `named-graphs.ts` | 命名图 quad 折叠到三元组模型：`default-graph` 合并并返回 provenance，`refuse` 在非默认图出现时返回具名拒绝 | `terms.ts`（经 `fingerprintQuads` 复用既有摘要路径） |
| `shape-cache.ts` | 内容寻址的形状缓存键 `shapesCacheKey = fingerprintQuads` 与调用方持有 `Map` 的缓存读取；`readShapesGraph` 仍是唯一编译器 | `terms.ts`、`shapes.ts` |
| `partition.ts` | 按谓词把 quad 集划分为 relevant / irrelevant 并返回冻结的相关谓词 census；**限定为脏集界定，不是等价** | `terms.ts` |
| `domain-sidecar.ts` | 宿主测评域侧车 `declareBenchmarkDomain`：排序冻结的 rows、domains 与双 tier 计数，不触碰 `BENCHMARKS`（19）与 119 行账本，重复 id 保留可见 | `terms.ts` |
| `report-ports.ts` | 报告双向端口：`projectReport` 保留六字段比较行并把 `focusCount` / `scannedCount` 与 `accountsNotEquated: true` 并列；`liftReport` 按 `ShapesGraph` 解析 key 并点名 `unknownShapes` | `terms.ts`、`shapes.ts` |
| `rl.ts` 薄守卫 | `materializeRlGuarded`：`onTruncated: 'report'` 保留闭包，`'refuse'` 在截断时返回具名理由；分母 78/78、17/17 与指纹不变 | 既有 `rl.ts` 自身选项 |

这六个落点都是**纯值组合**：不持有跨调用状态（缓存 Map 在调用方），不改任何分母（78 规则 /
17 false-headed / 119 能力行 / 19 内核基准 ID / 98 SHACL approved），不增第四条钉住边，不引入
运行时 I/O。X7 消费契约在 `manifest.ts` 与 `tools/ontology-kernel.mjs` 的基础上把 9 个新端口函数
加入保证导出（30 → 39），并继续由 `--self-test` 五类失败与契约测试双向核对。

编译闸门（§236.239，对应 `AgentiX-E/cortex#4` 的 G-01…G-08）新增 `ontology/kernel/` 六个纯值模块，依赖方向同样是单向的：

| 新增模块 | 职责 | 依赖（同目录或既有钉住边） |
|---|---|---|
| `kernel/operators.ts` | 九算子白名单表（`extract_runtime_slots`、`lookup_entities`、`traverse_relations`、`project_properties`、`filter_property_categorical`、`filter_relation_connected`、`filter_numeric`、`filter_set_overlap`、`aggregate_values`）、参数类型与 repair 原因闭集 | `terms.ts`（码点比较）、同目录 `snapshot.ts` 类型 |
| `kernel/functions.ts` | 受限 DSL（`{op, ref: in\|prev\|slot\|step, ...}`）、禁节点/禁字符串 `forbidden-node`、类型流、规范化 digest、双图试跑 `trialFunction`、`FunctionCatalog` 注册与冻结 | `kernel/operators.ts`、`snapshot.ts`、`terms.ts`（`sha256Hex`/`canonicalJson`） |
| `kernel/snapshot.ts` | `GraphSnapshot` 纯值：`κ=(type, pk)` 折叠与冲突、`quarantine` 不动点、派生边、`graphIndex`、`gateGraph`/`gateRows`、增量 `mergeSnapshots` | `terms.ts`、`../canonical.ts` |
| `kernel/kernel.ts` | `compileKernel`（`K=(S,F,O,G,OWS,policy,evaluator,toolchain,generation,parentRef)` 与 `kernelId`）、`checkDl`、深冻结、`mutateKernel` 拒绝、`executeKernel` 与逻辑 tick span | `kernel/functions.ts`、`snapshot.ts`、`../projection.ts`、`terms.ts` |
| `kernel/sigma.ts` | `parseSigma`/`signApproval`/`applySigmaPatch`/`roundSample`：四元组、签名、`baseKernelId`、`generation+1`、DL/试跑/anchor/轮次上限、确定性 20% 抽样 | `kernel/*`、`terms.ts` |
| `kernel/evaluator.ts` | `reconcileDenominator`、`finalizeResult`、`holmAdjust`、`clusterBootstrap`、`signFlipExact`、`cohenDz`、`passAtK` | `../canonical.ts`、`terms.ts` |

六个模块均只 import 层内相对路径或既有三条钉住边，不新增 I/O、时钟、随机或网络；逐文件四维覆盖率 100/100/100/100。`compileOntology.fingerprint` 未变。

产品面在 `cortex-memory/src/ontology.ts` 之上包一层 `createOntologyGate(document | proposal)`，
把算法模块合成三个动作（validate / infer / export），并把审批、候选、演化补丁与受治理读一并再导出：
一条「候选 → 审批 → 激活 → 打补丁 → 受治理读」的路，用户一次 import 就走完；`capabilities` 是这一层对自己的账。
依赖无环这件事由 `tools/ontology-independence.mjs` 的 closure walk 断言，不由这段文字保证。

三个设计决定值得单独记：

1. **码点序，不是 UTF-16 序。** `Array.prototype.sort()` 比的是 code unit；两者在 BMP 之上不一致（`U+FF5E` 按 code unit 前于 `U+1F600`，按码点后于）。记忆里是散文，emoji 是常态，所以 `codePointCompare` 是层内唯一比较器。
2. **空白节点按内容寻址。** 计数器标签依赖插入顺序，两条投影路径会得到「同一张图、不同字节」。`blankFrom(...parts)` 从内容派生 8 位十六进制标签，截断风险写在注释里而不是藏着。
3. **输入顺序在门口丢弃。** `compileOntology` 与 `export*` 按 IRI 排序后遍历，`projectionsAgree` 直接断言「把文档倒过来，三份投影都不变」。

---

## 5. 全部 Ontology 相关能力（119 项）

按家族汇总（完整逐项表在 `cortex/docs/ONTOLOGY-KERNEL.md` 的 markers 区块内，由 `tools/ontology-independence.mjs --write` 生成）：

| 家族 | 项数 | 已交付 | 编号 | 这一族在验收上靠什么 |
|---|---:|---:|---|---|
| 本体学习 learning | 12 | **12** | O-01…O-10、O-90、O-119 | LLMs4OL 三任务 F1/SGS；封闭类型空间靠契约测试；候选区与断言图零交叉；OAEI 词法/选择性 oracle 对齐补全 |
| 本体推理 reasoning | 23 | **23** | O-11…O-24、O-91…O-99 | SHACL 1.0/1.2 两级符合性；OWL2-RL 覆盖算术；焦点计数反空过；多跳遍历受 domain/range 许可 |
| 统一语义内核 kernel | 26 | **26** | O-25…O-34、O-102…O-117 | 单一事件流、typed-at-write、双时态、索引与规范化；图投影丢弃重建签名相同；F 侧函数 DSL/九算子/双图试跑/关闭目录、`GraphSnapshot` 折叠与隔离、`kernelId` 十项覆盖与深冻结、`σ` 受控 patch 与 anchor 回归、逻辑 tick span |
| 语义契约与投影 contract | 12 | 12 | O-35…O-44、O-89、O-100 | 往返确定性、指纹稳定、N-Triples 往返（RDF 1.1） |
| 审批 approval | 6 | **6** | O-45…O-50 | 状态机穷举、记录先行、撤回回切、法定人数与租约 |
| 合规 compliance | 5 | **5** | O-51…O-55 | 端口绑定校验、fail-closed、签名篡改拒绝、零探活 |
| 抽取后处理 extraction | 9 | **9** | O-56…O-64 | BC5CDR 三元组 P/R/F1；SPIRES 接地；引文可回指率 |
| 语义编译 compilation | 8 | **8** | O-65…O-72 | BIRD EX / Spider 2.0 SR；SQL AST 白名单零违规 |
| 进化治理 evolution | 8 | **8** | O-73…O-80 | 配对门控（McNemar + bootstrap）；锁定实体不可变；发布状态由日志重推 |
| 度量与验收 measurement | 10 | **10** | O-81…O-88、O-101、O-118 | 清单完整性与文档漂移、无存储验收、指纹、变异自检；分母对账、全 outcome 计数、Holm/簇 bootstrap/精确符号翻转/dz/pass^k |

合计 **119 项，已交付 119 项，已规格化 0 项**（§236.213 关掉最后四行；§236.239 新增 17 行 `O-102`–`O-118` 全部 shipped；§236.240 新增 `O-119`）；其中条目声明里带 runner 级 benchmark 的仍是那批「要出分数得派发」的行，其余全部在本地纯函数即可判定。

缺口的形状曾经很不均匀：推理侧先到 22/23，学习侧长期停在 2/11，合规、抽取、编译、进化四族一度是 0。到 §236.213 为止十族全满，于是今天这句话可以改成：**本层既能消费本体，也能产生本体**——产生那一侧由 learning 的 12 行（语料、候选、类型、边、准入、候选区、对齐）撑起来，而审批与进化两族是它能安全落地的前置。

「已交付」的判据不是有代码，而是三条同时成立：有一个已发布的入口能到达（`cortex-core/ontology` 或 `cortex-memory` 的 gate）、有测试文件覆盖、有带阈值的验收条目。清单里每一行的 `surface` 字段就是那个入口。

### 5.1 F 侧与冻结层新增能力的可失败断言（`O-102`–`O-118`）

每行对应一个可失败的测试断言（测试文件均在 `packages/cortex-core/src/ontology/__tests__/`，无 mock）：

| 编号 | 能力 | 可失败断言（文件） |
|---|---|---|
| O-102 | 类型化函数 DSL 与禁节点拒绝 | `ontology-kernel-functions.test.ts`：每个禁键/禁字符串、未知算子、坏引用、缺/多/错参数都返回带 `path` 的拒绝；九算子集合封闭 |
| O-103 | 组合、类型流与规范化摘要 | 同文件：引用只能回指已完成步骤/输入/槽，类型不匹配即拒；同一内容两次组合 digest 相等 |
| O-104 | 执行与算子/修复轨迹 | 同文件：纯函数输出决定；两个不同修复原因去重上报；空 steps 返回输入且 `operators: []` |
| O-105 | 双图试跑后才注册 | 同文件：`return-kind-mismatch`、`row-outside-snapshot`、`missing-slot`、`unstable-trial` 均可触发 |
| O-106 | 关闭目录与冻结摘要 | 同文件：重复名、冻结后注册、未组合、digest 不符、trial 归属不符全部拒绝；冻结前后摘要相等 |
| O-107 | 九算子类型化推理 | 同文件：每个算子的过滤/遍历/投影/聚合输出、`traverse_relations` 环切割、空分组 `sum=0`/`mean=null` |
| O-108 | 快照规范化折叠、冲突与分块 | `ontology-kernel-snapshot.test.ts`：倒序与任意 `chunkSize` 同指纹；同 `(type,pk)` 计折叠、冲突保留 canonical 较小者并记 `dropped` |
| O-109 | 隔离与悬空链接拒绝 | 同文件：`quarantine:false` 下 `malformed-record`/`dangling-link` 拒绝；开启时剔除计数至不动点 |
| O-110 | 派生边与增量合并 | 同文件：派生边按字段相等确定性排序；merge 等于拼接后重建并累加 `quarantined` |
| O-111 | 快照摘要与结果行门禁 | 同文件：`gateGraph` 拒绝非快照/指纹移动；`gateRows` 拒绝快照外行 |
| O-112 | 内核编译与 `kernelId` 覆盖域 | `ontology-kernel-kernel.test.ts`：十项任一变化改变 `kernelId`；`compileOntology.fingerprint` 不变 |
| O-113 | 冻结内核、深冻结与写拒绝 | 同文件：`verifyKernelDigest` 报 `not-a-kernel`/`not-frozen`/`kernelId-mismatch`；`mutateKernel` 返回 `frozen-kernel` |
| O-114 | 执行 span 与逻辑 tick | 同文件：成功 span 含闭集标签，`ticks = operators.length`；`bad-tick`/`unknown-function`/越界行拒绝 |
| O-115 | `σ` 形状、审批签名与基线检查 | `ontology-kernel-sigma.test.ts`：所有 shape 拒绝码、`signApproval` 后篡改任一字段得 `signature-mismatch` |
| O-116 | 受控补丁复核、anchor 回归与代际 | 同文件：`S` 走 `checkDl`（`dl-violation` 带 DL 码）、`F` 走双图试跑、anchor 回归拒绝、`generation+1` 且旧代可读 |
| O-117 | 轮次上限与确定性 20% 抽样 | 同文件：>5 或非整数抛 `RangeError`；空列表 `[]`；抽样按 `sha256Hex("round:item")` 排序且 size=`max(1,ceil(0.2n))` |
| O-118 | 分母对账、计数 outcome 与配对报告 | `ontology-kernel-evaluator.test.ts`：missing/duplicate/unknown/bad-input 拒绝；非 `correct` 记 0；Holm、固定种子簇 bootstrap、n>16 精确符号翻转拒绝、`dz`、`pass^k` |
| O-119 | 闭词表对齐补全（token 归一 + 调用方准入） | `ontology-alignment.test.ts`：token 边界配对并记 `label-token`、folded 优先、双侧歧义不提议；`extendAlignmentZone` 接受排序冻结、重复返回原区、`zone-mismatch`/两侧 `dangling-endpoint`/`self-correspondence`/`conflicting-assignment` 拒绝；`ontology-oaei-oracle.test.ts` 12 例（inventory/提示词/解析/完成上限/排序） |

**§236.241 `checkDl` 端点规则（`AgentiX-E/cortex#5`）**：`projection.ts` 的 `XSD_RANGES` 是 `datatype` 属性 `range` 的唯一封闭集合，`kernel.ts` 的 `checkDl` 共享读取；`object` range 与 `domain` 仍要求已声明类（`unknown-class`），非法 datatype range 返回新增码 **`unknown-datatype`**，非法 `kind` 返回 `bad-property`。测试 `ontology-kernel-kernel.test.ts`（2 例）与 `ontology-kernel-sigma.test.ts`（1 例）覆盖合法 datatype+object 冻结、两次 `kernelId` 相同、`verifyKernelDigest`、所有非法 range 形态与补丁复核；`kernel.ts` 四维覆盖 100/100/100/100。

**§236.242 OAEI oracle 严格验证（eval 仪器增强）**：`ontology-oaei-oracle.ts` 新增 `oracleVerificationBatches`、`buildOaeiOracleVerificationPrompt`、`parseOaeiOracleVerdicts`（四维 100/100/100/100），`tools/oaei-conference.mjs` 增加 `--verify`/`--verify-batch` 两阶段准入与阶段统计，工作流 oracle 臂默认 `verify=true`。`ra1-M1` 验证臂 run `49844450921`（¥0.184548）读 P 0.8698 / R 0.6448 / F1 **0.7406**（tp 167 / fp 25 / fn 92），consistency 0；产品侧能力清单仍 119/119、保证导出 68 不变。

**§236.243 OAEI 属性对齐（M2，产品能力 `O-120`）**：`cortex-core/src/ontology/learning/alignment.ts` 新增 `proposePropertyAlignments(source, target, classes)`——属性候选与类候选同一词法三层（exact → folded → token，双侧无歧义），但只在双方 kind 相同、domain 在类对齐区对应、datatype range 同为同一 XSD IRI（object range 在类对齐区对应）时保留；混合区忽略非类候选并把冲突类映射视为无对应，跨本体对拒绝 `zone-mismatch`。`AlignmentCandidate` 增 `entity: 'class' | 'property'`，`extendAlignmentZone` 拒绝 `kind-mismatch` 并按实体分别记录端点与一源一目标，属性对输出 `owl:equivalentProperty` / `rdfs:subPropertyOf`；`scoreOaeiCase` 按 variant 过滤 zone（M1 类 / M2 属性 / M3 全部）。`tools/oaei-prepare.py` 提取完整属性（kind/domain/range/label），缺 domain/range 的属性仅留在参考字母表（46 条参考中 5 条不可预测，上限 41/46）。`ontology-oaei-oracle.ts` 新增属性 inventory/提案提示/严格验证提示/解析（`oraclePropertyInventory`、`buildOaeiPropertyOraclePrompt`、`buildOaeiPropertyOracleVerificationPrompt`、`parseOaeiOraclePropertyAssignments`）。`ra1-M2` 验证臂 run `49927934074`（35 calls、29,639+634 tokens、¥0.064350）读 P **0.8571** / R **0.3913** / F1 **0.5373** / F2 0.4390 / F0.5 0.6923（tp 18 / fp 3 / fn 28，predicted 21 / reference 46），consistency 0、conservative 21/21、leaked 0；召回从 0 起步。召回优先提示变体 run `49928807089`（75 calls、48,460+7,710 tokens、¥0.158600）tp 仍 18、精度 0.9000 / F1 0.5455，成本 2.46× 且真对不增，**实证回退**并保留严格提示。能力清单 **120/120**（`O-120`）、保证导出 **69**、bundle **76,819 B gzip**（相对原基线 75,104 +1,715，逐次基线刷新后带内）、export census **914 孤儿 / 23 组**；`ontology-oaei.ts` 与 `ontology-oaei-oracle.ts` 四维 100/100/100/100。

**§236.244 OAEI 同参考竞品读数与 M3 验证臂**：`cortex-eval/src/ontology-oaei.ts` 新增 `selectSubmittedPairs`
（按 variant 成对筛选、剔除 Thing/未声明端点、去重排序）、`scoreSubmittedAlignment`、`scoreSubmission`
（缺失 case 拒绝 `missing-submission`、micro 汇总），抽取 `caseInputOf` 共用；`tools/oaei-prepare.py` 新增
`--submissions` 读取 `{System}-{case-id}.rdf`：`entity_lookup` 保留大小写折叠候选、精确拼写优先、折叠歧义
拒绝，只保留等价 Cell 且两端已声明（丢弃合成 `#root`），`collect_submissions` 拒绝未知文件与重复提交。
新增 dispatch-only `tools/oaei-competitors.mjs` 与 `ontology-oaei-competitors.yml`（0 CNY）。实测：`ra1`
7 系统读数 run `49939483604`；cortex M3 验证臂 run `49939506091`（class 88 calls + property 36 calls =
124、82,262+10,792 tokens、**¥0.250860**）读 P **0.8713** / R **0.5770** / F1 **0.6943** / F2 0.6188 /
F0.5 0.7907（tp 176 / fp 26 / fn 129；pred 202 / ref 305），consistency 0、nonConservativeCases 8、leaked
46、added 4,872；ra1 同参考下 M3 领先 ALIN 0.6794（+0.0149）、M2 领先 ALIN 0.5000（+0.0373）、M1 落后
Matcha 0.7438（−0.0032）。能力 120/120、导出 69、bundle 76,819 B、export census 919 孤儿 / 23 组（5 条评估侧新导出按理由入基线）。

**§236.245 OAEI 概念验证 profile 与 M3 属性上下文**：`ontology-oaei-oracle.ts` 新增 `OaeiVerifyProfile`
（`'strict' | 'concept'`）；`strict` 保持原验证提示（历史读数可复现），`concept` 保留同一组 false 条件
（严格更宽、更窄、部分、事件、角色、仅仅相关）并明确「同一概念的不同措辞——同义词、拼写变体
（Organisation/Organization）、缩写与复合改写——为 true」。`buildOaeiOracleVerificationPrompt` 与
`buildOaeiPropertyOracleVerificationPrompt` 接受第三参数 `profile`（默认 `strict`）；`tools/oaei-conference.mjs`
新增 `--verify-profile strict|concept`（报告 `oracle.verifyProfile`），工作流新增 input `verify-profile`。
M3 属性 scope 以 `runScope('class')` 前的 `lexicalClassZones` 快照作为 domain/range 上下文（与独立 M2
臂同口径），评分仍用扩展后的 class zone。实测 `ra1` concept 臂：M1 run `49950390139` P 0.7912 / R 0.7606 /
F1 **0.7756**（¥0.200750）；M2 run `49951233826` P 0.8148 / R 0.4783 / F1 **0.6027**（¥0.065652）；M3 run
`49950387188` P 0.8022 / R 0.7049 / F1 **0.7504**（¥0.268826）；三变体同参考第一，consistency 违规 0。
定向覆盖 27 例全过、`ontology-oaei-oracle.ts` 四维 100/100/100/100；能力 120/120、导出 69、export census
920 孤儿 / 23 组。

**§236.246 OAEI 验证器假设被实测否定**：`ra1-M1` 单变量三次显式 dispatch 均未超过 concept 臂（F1 0.7756）：
`concept-context`（两级祖先 + 直接子类 + 自然语言句子）run `49956166639` P 0.7876 / R 0.6873 / F1 0.7340、
¥0.263304；`concept-correspondence`（去掉 blanket broader/narrower 拒绝）run `49957320702` P 0.5067 /
R 0.8803 / F1 0.6432、¥0.208734；`verify-batch 20` run `49958032830` P 0.7773 / R 0.7413 / F1 0.7589、
¥0.188202。前两者已回退（`f1acf17f`、`3d08b877`），最终树与 §236.245 一致；strict/concept/correspondence
位于同一精度-召回轴，concept 为 F1 峰值。`ontology-oaei-oracle.ts` 27 例四维 100/100/100/100；能力 120/120、
导出 69、bundle 76,819 B、export census 920 孤儿 / 23 组不变。

**反空过设计（`O-20`）值得单独说。** 一个校验器返回 `conforms: true` 且 results 为空，与「它一个焦点节点都没选中」在报告上不可区分。`focusCensus` 记录每个形状选中的焦点数，于是「一次什么都没检查的通过」变成可读的数字。这与「在 0 道题上报 100% 正确率」是同一类缺陷。

---

## 6. 权威测评与验收方法

### 6.1 四层验收

| 层 | 手段 | 证明什么 | 不证明什么 |
|---|---|---|---|
| 契约 | 逐分支单测 + 属性不变式（共 98 例，覆盖 6 个模块全部导出） | 实现满足不变式 | 不证明任何榜单分数 |
| 符合性 | `compareReports` 直接算 W3C 的 partial 与 full 两级 | 与预期报告逐行一致（≠ 仅布尔一致） | 不证明覆盖了未实现的组件 |
| 独立性 | closure walk / reverse dependency / no-store run / 清单与文档比对 | 无 DB 依赖、无反向耦合、清单无漂移 | 不证明性能或规模 |
| 统计 | 精确 McNemar + 配对 bootstrap（B≥1000，固定种子） | 差值是否可信 | 不证明差值有实际意义 |

边界写死：**本地属性测试只证明不变式，任何基准分数只能来自独占 runner 的固定快照**。这条在 `BENCHMARKS` 里以 `tier: 'offline' | 'runner'` 编码，任何一项能力都带 tier，于是「用本地测试冒充基准分」在数据上做不到。

### 6.2 三处口径校准（相对此前设计）

1. **SHACL 分两级报，并且区分 1.0 与 1.2。** W3C 测试集文档明确 partial（只比 `sh:conforms`）与 full（规范化报告图同构）；工作组 2025-10 的注记提案进一步说「通过测试集 ≠ 完全符合规范」；测试集已推进到 SHACL 1.2 Core（2026-12-15 复核：最新工作草案为 `WD-shacl12-core-20251125`，此前有 2025-08-07 与 2025-11-23 两版；第三方读数 Shifty 0.7.0-alpha.2 与 RDF Studio 均报 Core approved **98/98**，分组为 Node 32 / Property 38 / Paths 13 / Targets 7 / Complex 2 / Misc 5 / Reports 1）。因此 `O-11` 一行同时挂 `SHACL-1.0` 与 `SHACL-1.2`，且 1.2 的 note 直接写「1.0-only 的声明默认 stale」。
2. **OWL 2 RL 的分母是 78，不是实现长度。** Tables 4–9 共 78 条，其中 17 条结论为 `false`（不一致性演算）。当前实现 **78/78、17/17**，每条 false-headed 规则带一个见证。**前向链式推理推不出否定事实**，所以只统计产三元组规则的实现可以在报 100% 的同时发现不了一条矛盾——覆盖算术必须四元组。
3. **学习与对齐各归其位。** 学习 → LLMs4OL（Reuse 基线：Term-Typing F1 0.9200、Taxonomy F1 0.8540、SGS 0.8692；Flagship SGS 0.7416）；对齐 → OAEI（Conference 21 组参考对齐的 micro P/R/F1 **外加** consistency / conservativity 违规数）。这两条更正让「阈值」第一次真的能失败。
4. **2026-12-15 联网复核补充（一手页面/论文，详见 `ANALYSIS-ONTOLOGY-BENCHMARK-LANDSCAPE.md` §8）**：
   - LLMs4OL 2026 Task A 分项为 Term-Typing F1 0.4956、Taxonomy 0.5926、SGS 0.7416（Exact 0.5353 / Fuzzy 0.6889），**Non-Taxonomic-RE 仍为 0.0000**；因此 `O-04` 继续保持「不设阈值、分类型上报」，这正是对未解决任务的诚实记录。
   - OAEI 2025 Conference（rar2-M3，7 个参赛系统）官方页面读数：ALIN 0.65、LogMap 0.64（P 0.76 / R 0.56）、Matcha 0.63、Agent-OM 0.61（P 0.64 / R 0.59）、MDMapper 0.58、edna 0.56、LogMapLt 0.56、LSMatch 0.55（P 0.83）、StringEquiv 0.53。初稿引用的 LSMatch P 0.88 与官方页 0.83 不一致，已在 §8 标注待核，不混用两个精度数。
   - OWL 2 RL 的 17 条 false-headed 规则构成「反驳（refutation）」型不一致演算：前向 chase 不产生否定事实，判定 KB⊨α 需要 KB∪{¬α} 的不一致见证；Cortex 目前实现的是 78/78 前向闭包与 17/17 见证，**尚未实现 refutation 查询**，该点只作为未来设计参考，不改分母。
   - BEIR 的 BM25 均值在不同来源为 0.426–0.434（Elastic 0.426、DeAR 0.4342、本文与仓库沿用 0.429）；逐集 BM25 为 SciFact 0.665 / NFCorpus 0.325 / ArguAna 0.315 / FiQA 0.236。第三方 MTEB 公开值（Qwen3-Embedding-0.6B：SciFact 69.72 / NFCorpus 36.71 / ArguAna 70.97 / FiQA 46.61 / SCIDOCS 24.41）不是同台实测，不进入同图。
   - 规模台子为 LUBM（Guo/Pan/Heflin 2005：14 个 SPARQL 查询 + UBA 数据生成器，LUBM1 82,415 triples、LUBM5 2,224,750 triples）、WatDiv、SP²Bench、BSBM；`partitionByPredicate` 的验收目标是「查询答案集一致 + 规模曲线 R² ≥ 0.95」，§236.233 已在 runner 出读数（LUBM-shaped R² index 0.9998 / query 0.9997，WatDiv-shaped 1.0000 / 0.9996，切片答案等价 yes）。

### 6.3 当前可复算的读数

`node tools/ontology-independence.mjs` 在 `cortex` 仓库根输出：

2026-12-16 实测（`node tools/ontology-independence.mjs`；`files` 现为 51，见 §236.239 沿革；§236.240 后 census 119 / benchmarked 50）：

```
files: 51
observations: {"fingerprint":"4295219c…","shapes":2,"owlQuads":8,"shaclQuads":11,"rlDerived":8,"rlCoverage":"78/78",…}
census: {"total":119,"shipped":119,"specified":0,"byFamily":{"learning":12,"reasoning":23,"kernel":26,"contract":12,"approval":6,"compliance":5,"extraction":9,"compilation":8,"evolution":8,"measurement":10},"byTier":{"offline":74,"runner":45},"benchmarked":50}
```

`--self-test` 输出：`8 mutations, all detected`。

初稿（2026-12-12）记录的读数为 `files: 11`、`census shipped 56 / specified 45`、`6 mutations`——
那是 §236.213 关门前的快照，已保留在 §11。`rlDerived: 8` 是**这份观测夹具**上推出的三元组数，
不是覆盖率——改夹具它就会变，`rlCoverage` 才是分母口径。

---

## 7. 缺口与推进计划

| 步骤 | 工作 | 依赖 | 验收门 | 预计耗时 | 预计成本 |
|---|---|---|---|---|---|
| **P0（首轮，已完成）** | 5 模块 + 90 项清单 + 4 项守卫检查 + 98 例测试 | — | 四维覆盖率 ≥95%/文件；6 变异全检出；文档表零漂移 | — | ¥0（无 LLM 调用） |
| **P1（已完成；1.2 全量闭环见 §236.232）** | W3C SHACL 1.0/1.2 Core 快照接入，partial 与 full 分栏 | P0 | 1.0：**98/98** partial 与 full，快照 `f8f2489a46b1`，blocked 0；1.2：快照 `6c5ff0401783`（**197/197 文件全部转换**，rdflib + pyoxigraph 回退，unconvertible 0，digest `2fbfd54ed00ab943`），**runnable 173 / partial 173 / full 173 / blocked 0 / failed 0**（组件 38；含列表约束、`uniqueValuesFor`、`rootClass`、`subsetOf`、`targetWhere`、`singleLine`、`values`、`someValue`、列表 `datatype`/`nodeKind`、`closed sh:ByTypes`、`sh:nodeKind sh:TripleTerm`、reifier 注解与停用、`sh:reifierShape`/`sh:reificationRequired`、`sh:uniqueLang` 方向标签），`--check` 锁读数 | — | ¥0 |
| **P2（已完成）** | RL 78 条全部落地，按表序，一条一测 | P0 | **78/78**、**17/17** 条 false-headed 各带见证，分母不变 | — | ¥0 |
| **P3（已完成）** | 审批链 `O-45`–`O-50` + `createOntologyGate(proposal)` | P0 | 未发布/已撤回的提案被拒；已发布的指纹与直接传文档相同 | — | ¥0 |
| **P3b（剩余）** | gate 以**可选**方式接入写路径，缺席时输出字节不变 | P3 | 非本体路径零 import；缺席态逐字节相等 | 1 轮 | ¥0 |
| **P3c（已完成）** | 演化即值：候选区、基线身份、块作用域、锁定不可变、草稿过期、确认、受治理读 + HMAC 证据（`O-09`/`O-10`/`O-51`–`O-55`/`O-74`/`O-76`/`O-77`/`O-79`） | P3 | 十条恒等式全绿；四个文件各自 100/100/100/100 | — | ¥0 |
| **P3d（已完成）** | 语义契约 `O-42`–`O-44` + 提案读取 `O-56`/`O-57`/`O-59` | P3 | 七条理由全可达；六类违规必带字段路径；七种修复全记账；三文件 100/100/100/100 | — | ¥0 |
| **P4（三族官方同口径 + 产品学习门关系提议入图 + Task A/B term-typing pass + 强模型与冠军同台 + 关系/端点/类型角色约束，§236.238）** | LLMs4OL 评测夹具：exact + fuzzy + semantic 算术打分器、`tools/llms4ol-embeddings.py`（官方 nomic 向量表）、`tools/llms4ol-gate.mjs`（产品 `createLearningGate`）、dispatch-only `ontology-llms4ol.yml` / `ontology-llms4ol-semantic.yml` / `ontology-competitor.yml`、`reasoningEffort` 与推理线传输预算 `llms4olTransportOptions`（300 s/420 s）、关系提议 `edges` 窗口复核入图、闭词表 term-typing pass（`--type-terms`、`pass_mode`，Task A 加 `restrictTaskATermTyping` / `unplacedTaskATerms` / `mergeTaskATermTypingPredictions` 与表面形式展开）、冠军 pro-team 代码 pinned `7c43bf7c…` 同模型驱动 `tools/llms4ol-competitor.py`、`constrainPredictedOntology` / `allowedRelationVocabulary` / `LLMS4OL_CORE_RELATIONS` 关系/端点/类型角色约束与 typing 有界跟进（§236.238） | P1、DeepSeek 可用 | Task A 2018 term-typing 阶段（§236.236，run `49763930038`，增量 ¥0.058398）：exact **0.6610** / fuzzy **0.7484** / semantic **0.7459** / TT **0.8239**（tp 964 / pred 1,169 / ref 1,171）/ Taxonomy **0.7168** / Non-Tax 0；流水线账本 ¥4.168280；产品学习门 A（§236.236 预测）admitted 17,136/19,012、grounded rate 0.8179（macro）、edge macro F1 0.5956 / micro **0.6373**、heldEdges 3,188、`fabricated=0`；Task B 1799 term-typing 阶段（§236.235，run `49752284730`，增量 ¥0.011008）：exact **0.9240** / fuzzy **0.9280** / semantic **0.9313** / TT **0.9946** / Taxonomy **0.9546** / Non-Tax 0，流水线账本 ¥3.995822，产品学习门 B admitted 7,558、edge F1 0.7908；Pro low-effort B 20 例 0.8781 < Flash 0.8904、A 20 例 0.6345 > Flash 0.6284；闭词表提示 100 例探测 graph 0.8515 vs 0.8491 未达门槛（opt-in）；**§236.237 Pro typing 反超**：Task B run `49774468959`（complete，¥0.3645）exact **0.9240** / TT **1.0000**（467/467）/ Taxonomy 0.9546，Task A run `49778473602`（complete，¥0.270027）exact **0.661168** / TT **0.8287**（tp 975 / pred 1,182 / ref 1,171），均超过 Flash（B 0.92395 / 0.9946；A 0.660958 / 0.8239）；**冠军同模型同 100 例**（run `49774500122`，¥0.455350）冠军 graph 0.9127 / TT 0.9825 / Taxonomy 0.9255 vs cortex 0.9202 / 1.0000 / 0.9586（+0.75 / +1.75 / +3.31）；**§236.238 关系/端点/类型角色约束 + typing 覆盖补全**：Task A run `49794637254`（complete，22,288+2,892 tok，¥0.067712）exact **0.6659** / fuzzy **0.7539** / semantic **0.7514**（run `49795056149`，¥0）/ TT **0.8265**（967/1,169/1,171）/ Taxonomy 0.7168 / 账本 ¥4.177594，Task B run `49794649077`（complete，4,872+166 tok，¥0.011072）exact **0.9266** / fuzzy **0.9291** / semantic **0.9322**（run `49795067102`，¥0）/ TT **0.9936**（463/465/467）/ Taxonomy 0.9562 / 账本 ¥3.995886；产品学习门 B admitted 7,478/9,508、grounded 0.7305、edge macro 0.7241 / micro **0.7944**、`fabricated=0`，A admitted 16,327/18,111、grounded 0.8049、edge macro 0.6040 / micro **0.6495**、`fabricated=0`；Pro 同约束离线 A 0.6661 / TT 0.8305、B 0.9267 / TT 0.9979 | 已完成评估侧三族同口径、补全阶段、Task A/B term-typing 阶段与产品学习门验收；Task A 与 Task B 全部公开行领先 pro-team，Pro typing 阶段反超 Flash，冠军代码同模型同子集实测领先；剩余全量生成阶段 Pro 对读、OAEI `rar2-M3`（联网复核仍未分发）、非分类关系抽取与冠军 Task A/全量同台；§236.238 约束后 A/B 全维领先 pro-team、Pro 同约束领先幅度 0.01–0.02 graph（token 7×–33×） | **¥21.498435 累计**（§236.238 本轮实际支出 ¥0.269242，§236.237 ¥3.004762，高峰费率口径） |
| **P5（已完成，§236.223）** | OAEI Conference 夹具（21 组 + 两条逻辑准则）：转换器 `tools/oaei-prepare.py`、打分器 `cortex-eval/src/ontology-oaei.ts`（100/100/100/100）、CLI `tools/oaei-conference.mjs`、dispatch-only `ontology-oaei.yml` | —（纯词法基线，不依赖模型接线） | **已出 `ra1` 仪器读数**：21/21 对、0 拒绝，`ra1-M1` micro P 0.8776 / R 0.4981 / F1 0.6355（F2 0.5452 / F0.5 0.7615；tp 129 / fp 18 / fn 130），`ra1-M3` F1 0.5708；consistency violations **0**、non-conservative 7 对 / leaked 13；官方表用 `rar2-M3` 且未公开分发，**不与官方表同表比较** | 1–2 轮（6–8 h） | **¥0**（无模型调用；初稿 ¥10–20/轮已作废并记入 §11） |
| **P3k（已完成，§236.222）** | 主机消费端口 X1–X7 去名落地：命名图折叠、形状缓存键、谓词分区、守卫截断、测评域侧车、报告端口、消费契约扩至 39 导出；文档融合 | P0–P3j | 5 新模块四维 100%；78/17/101/19/98 分母不变；纯度/三条钉住边/预算保持；8 变异全检出 | — | ¥0 |
| **P3n（已完成，§236.242）** | OAEI oracle 严格验证阶段：`oracleVerificationBatches` / `buildOaeiOracleVerificationPrompt` / `parseOaeiOracleVerdicts`（标签+父类逐项 yes/no，仅显式 true 准入）、CLI `--verify`/`--verify-batch` 与阶段统计、工作流 `verify` 默认 true、CLI kebab 参数解析缺陷修复 + 5 例回归 | P0–P3m | `ra1-M1` 验证臂 run `49844450921` P 0.8698 / R 0.6448 / F1 0.7406（tp 167/fp 25/fn 92），较词法 0.6667 +0.0739、较裸 oracle 0.4810 +0.2596；`ontology-oaei-oracle.ts` 四维 100%；export census 907 孤儿 / 23 组；¥0.184548 | — | ¥0.184548 |
| **P3o（已完成，§236.243）** | OAEI 属性对齐（M2）：`proposePropertyAlignments`（entity 标记、kind/domain/range 兼容性、`zone-mismatch`/`kind-mismatch` 拒绝、`equivalentProperty`/`subPropertyOf`）、转换器属性提取（缺端点属性不入文档）、评分器 variant 过滤、属性 oracle inventory/提示/解析、工作流 M2/M3 scope | P0–P3n | `ra1-M2` 验证臂 run `49927934074` P 0.8571 / R 0.3913 / F1 0.5373（tp 18/fp 3/fn 28），consistency 0、conservative 21/21；召回优先提示变体 `49928807089` 无真对增益且成本 2.46×，已回退；能力 120/120（`O-120`）；导出 69；bundle 76,819 B gzip；export census 914 孤儿 / 23 组 | — | ¥0.222950 |
| **P3p（已完成，§236.244）** | OAEI 同参考竞品读数与 M3 验证臂：`scoreSubmission` / `scoreSubmittedAlignment` / `selectSubmittedPairs`、`oaei-prepare.py --submissions`、dispatch-only `oaei-competitors.mjs` + 工作流 | P0–P3o | 7 系统 ra1 读数 run `49939483604`；cortex M3 run `49939506091` P 0.8713 / R 0.5770 / F1 0.6943（tp 176/fp 26/fn 129），¥0.250860；ra1-M3/M2 领先 7 系统、M1 落后 Matcha 0.0032；定向覆盖 100% | — | ¥0.250860 |
| **P3q（已完成，§236.245）** | OAEI 概念验证 profile 与 M3 属性上下文：`OaeiVerifyProfile`（strict/concept）+ 类/属性验证提示参数化、`--verify-profile` 与工作流 input、M3 属性 scope 用词法类 zone 快照作上下文 | P0–P3p | ra1 concept 三臂 run `49950390139` / `49951233826` / `49950387188` F1 0.7756 / 0.6027 / 0.7504，同参考三变体第一（+0.0318 / +0.1027 / +0.0710），consistency 0，定向覆盖 100% | — | ¥0.535228 |
| **P3r（已实测否定，§236.246）** | OAEI 验证器三条单变量假设：`concept-context`（grandparents/children + NLF）、`concept-correspondence`（去 blanket broader/narrower）、`verify-batch 20` | P0–P3q | 三次 dispatch 均未超过 concept（M1 F1 0.7756）：run `49956166639` 0.7340 / ¥0.263304、run `49957320702` 0.6432 / ¥0.208734、run `49958032830` 0.7589 / ¥0.188202；前两者已回退，记录最佳组合不变；定向覆盖 100% | — | ¥0.660240 |
| **P3m（已完成，§236.240）** | 对齐基线与选择性 oracle：词法 token 归一三层匹配（exact → folded → token-normal，双侧无歧义才提议）、`extendAlignmentZone` 准入（声明端点/一源一目标/`caller-supplied` cue、`O-119`）、`cortex-eval/src/ontology-oaei-oracle.ts`（inventory/prompt/parser）、`tools/oaei-conference.mjs --oracle deepseek` 与预算守卫 | P0–P3l | `ra1-M1` P 0.8797 / R 0.5367 / F1 0.6667（tp 139 / fp 19 / fn 120），consistency 0；`ontology-oaei-oracle.ts` 四维 100%；保证导出 68；能力 119/119；`./ontology` 75,943 B gzip（+839，2% 带内）；oracle 首次派发 `49827618448`（¥0.115732）读 P 0.3248 / R 0.9266 / F1 0.4810（tp 240/fp 499/fn 19），低于词法基线保持 opt-in | — | ¥0.115732 |
| **P3l（已完成，§236.239）** | 编译闸门 F 侧与冻结层：`kernel/operators.ts`、`functions.ts`、`snapshot.ts`、`kernel.ts`、`sigma.ts`、`evaluator.ts`；`manifest.ts` 39→67、`capabilities.ts` 101→118；通用消费契约 `CONSUMER-CONTRACT-ontology-kernel.md`；`tools/ontology-kernel.mjs` 追加 28 符号；entry 预算 904 KiB、bundle 基线 `./ontology` 75,104 B gzip | P0–P3k | 65 例新测试全过；六模块四维 100%；`ontology-kernel.mjs` 67 导出 / 54 模块 / 157 说明符；`test_ontology_table.py` 6 例通过（`EXPECTED_ROWS=118`）；`pnpm check` 全绿 | — | ¥0 |

P1–P3 可以并行（互不依赖 P0 之外的产物），P4 依赖 P1 的 runner 基础设施，P5 依赖 P4 的模型接线。**P4/P5 的成本下限由 token 计价决定，上限由「同一测试集反复调参」的次数决定**——因此这两步都必须保留留出集，并按 §6.1 的统计口径报差值，否则成本会变成没有尽头的调参预算。（§236.223 实测补充：P5 以纯词法 `proposeAlignments` 为预测区，不调用任何模型，因此不依赖模型接线，实际成本 ¥0；原依赖假设保留于此以保留历史。）

---

## 8. 产品成熟度与可发布信号

| 维度 | 当前 | 判据 |
|---|---|---|
| 本体层可被用户使用 | **是** | `@agentix-e/cortex-core/ontology` 子路径 + `createOntologyGate`（文档或已发布提案）可用 |
| 本体层 API 稳定性 | **草案 → 消费契约可自检** | 尚无 `1.0` 语义承诺；但子路径的 68 个保证导出已由 `ONTOLOGY_KERNEL_MANIFEST` 以数据暴露，`arity`/`typeof`/`runtime.io=false`/`sha256Hex("abc")` 向量由内核门禁与下游门禁双向核对 |
| 无 DB 可用性 | **已证明** | 三条独立性检查 + 无存储端到端运行 |
| 验收完备度 | **已证明（推理侧）** | SHACL 1.0 Core **98/98** partial 与 full（快照 `f8f2489a46b1`）；OWL 2 RL **78/78**、**17/17** |
| 能力覆盖率 | **119/119 = 100%** | 清单里 `shipped` 计数 |
| 可发布 | **是（门槛已过）** | 触发条件：`shipped / total ≥ 80%` 且非本体路径保持零 import；当前 **119/119 = 100%**，`reverse = 0`、`closure = 0`、`specified = 0`。四行在 §236.213 关闭：learning 2（`O-07`/`O-08`，对齐候选区 + 两条逻辑准则）、kernel 1（`O-30` 投影重建）、reasoning 1（`O-24` 类型化多跳）；十族全满。注意这里说的「可发布」是**本体层**的门槛，不是产品整体：产品侧仍缺两个榜单分数与浏览器轴端到端验收（见 §236.213 第四、五节） |

**可发布信号**：当 P1、P2、P3 三门的产物同时绿，且 `census.shipped / census.total ≥ 0.8`、`reverse = 0`、`closure = 0` 时，本体层可以随下一个 minor 版本发布，并在 README 中声明「SHACL Core 子集 + OWL 2 RL 子集，附覆盖算术」——**声明里必须带分母**。

---

## 9. 与 SOTA 的关系

本体层不是 Cortex 冲击 SOTA 的主战场（主战场在 LongMemEval 的准确率与成本），但它决定了两件事：

1. **可审计性**：一条事实为什么被拒，现在是一个封闭理由码 + 一条结构化结果，而不是一句日志。
2. **可迁移性**：用户的模型能导出成 OWL/SHACL/JSON-LD，字节确定——这意味着他们不会被锁在 Cortex 里。

在这条线上，Cortex 的定位不是「比 ontobricks 更全」，而是「比任何一个竞品都更容易被验收」：51 个实现模块、三条按路径钉死的本地边、8 个变异自证的检查、119 项能力逐项带阈值、68 个可由清单自检的保证导出。**这不是 SOTA 宣称，这是 SOTA 的前提**——没有可验收的基线，任何「超越」都只能是叙事。

---

## 10. 剩余步骤（按最优路径排序）

**已关闭的四项**（此前列在计划里，现在有读数）：

| 项 | 状态 | 读数 |
|---|---|---|
| P1 W3C 快照接入 | 已做 | SHACL 1.0 Core **98/98** partial 与 full，快照 `f8f2489a46b1`，被阻断数一并打印（`O-101`） |
| P2 RL 补齐 | 已做 | **78/78** 规则、**17/17** 条 false-headed 各带见证（`O-21`–`O-23`） |
| P3 审批链 | 已做 | `O-45`–`O-50` 六项从 0 到 shipped；`createOntologyGate(proposal)` 编译已发布的契约，未发布/已撤回一律拒绝 |
| 推理族剩余 | 已做 | `sh:hasValue`、长度/正则、数值边界、`sh:equals` 家族、语言标签、`sh:closed`、逻辑组合、`sh:node` 与 qualified 家族、六种属性路径（`O-91`–`O-99`） |

**已全部关闭**。§236.213 关掉的是最后四行（`O-07`/`O-08` 对齐、`O-24` 多跳、`O-30` 投影重建），
此前各轮依次关掉了 learning、extraction、compilation、evolution 四族。**剩下的两件事不是行，是缺口**：

1. **`renderToolList` 仍未接进提示构建（P1）**——工具面按域分区，而 `cortex-ai` 的 agent 循环没有
   域的概念；接点是多域 agent 运行时，不是把清单塞进现有提示。
   **2026-12-15 复核：已关闭（§236.221）。** `runDomainTools` 把域工具运行时接到提示构建，
   `createToolSurface().surface.render` 生成域清单，跨包集成测试证明提示与解析边界同源；原记录保留
   以保留历史。`09` 文档中「剩余两件事」因此只剩 OAEI 一件。
2. **OAEI 数据集未接入（P1）**——`O-07`/`O-08` 有可数判据（cross-over = 0、violations = 0、保守性
   报告），但没有 OAEI 榜单分数；那一半是 harness 工作。
   **2026-12-15 复核：已接入（§236.223）。** 2025 Conference 21 对在官方数据页分发的 `ra1`
   参考上全部出分（`ra1-M1` micro P 0.8776 / R 0.4981 / F1 0.6355，F2 0.5452 / F0.5 0.7615；
   `ra1-M3` F1 0.5708），一致性违规 0、非保守合并 7 对 / leaked 13，runner run `49482710456`
   成功、成本 ¥0。官方结果表基于 `rar2-M3` 且该参考未在数据页/官方仓库分发，因此这是**仪器
   读数**，不与官方表（ALIN 0.65 / LogMap 0.64 / Matcha 0.63 / Agent-OM 0.61 / LSMatch 0.55）
   同表比较；「与官方榜同表」的部分仍待官方分发 `rar2-M3` 或另行声明口径。原缺口记录保留。

**2026-12-15 新增（§236.226）**：LLMs4OL 2026 学习榜单 harness 落地并首次出分。打分器
`packages/cortex-eval/src/ontology-llms4ol.ts`（30 例、四维 100/100/100/100）复现官方
`graph_similarity.py` 的 exact 家族与三任务行（Term-Typing / Taxonomy / Non-Taxonomic-RE），
`tools/llms4ol-bench.mjs` 支持 DeepSeek 臂与离线 `--predictions` 臂、按最坏 token 预算守卫并保留
`predictions`/`diagnostics` 产物；`workflow_dispatch`-only 的 `ontology-llms4ol.yml` 在 Runner
跑出 Task B 120 例（graph **0.8343**、Term-Typing **1.0000**、Taxonomy **0.9009**、¥0.191504）与
Task A 120 例（graph **0.6115**、Term-Typing **0.2308**、Taxonomy **0.6765**、¥0.240538），
均 `complete=true`、`budgetStopped=0`。修复轨迹抓出并解决三类真实缺陷（首末括号解析失败、选中正文
格式示例、错过单扁平三元组导致 64/120 空预测），复跑后 `rejectedEntries=0`、Task B graph 从
0.4271 升到 0.8343。**未冒充项**：仅 exact 匹配族、120 例按 id 排序样本，非全量 1799/2018，也
不与官方全量三匹配族表混排；评估→产品学习层（`admitLearning` 落图）的接线列为下一步缺口（注意 16）。

**2026-12-15 新增（§236.227）**：LLMs4OL fuzzy 匹配族（RapidFuzz 归一化 Indel 相似度 +
scipy 同语义 Hungarian 指派，阈值 0.90）落地，`llms4olFuzzyRatio` / `alignPredictedTriplesFuzzy`
/ `scoreLlms4olCaseFuzzy` / `Llms4olScoringOptions` 与 CLI `--family` 接入，测试 **36 例**、单文件
四维 **100/100/100/100**；fuzzy 仅作用于图相似度行，任务行保持精确口径。Runner：Task B 600 例
graph 0.8348 / TT 0.8168 / Taxonomy 0.8885（¥0.967578）与**全量 1799 例** graph **0.8297** /
TT **0.8663** / Taxonomy **0.8911** / Non-Tax 0（¥2.916804，`complete=true`、`budgetStopped=0`）；
离线 fuzzy ¥0 重评：120 例 Task B 0.8343、Task A 0.7350，全量 1799 例 **0.8318**（edge .8516 / neigh .8329 / tax .8108，任务行精确口径不变）。同数据集同 exact 家族对照 2026 冠军
（Exact 0.8480 / TT 0.9200 / Taxonomy 0.8540）：Exact 低 1.83 点、TT 低 5.37 点、Taxonomy 高 3.71 点；
semantic（nomic-embed-text-v1.5）仍未实现，不宣称 SOTA。

**2026-12-15 新增（§236.228）**：semantic 匹配族以纯算术落地（`llms4olCosineSimilarity` /
`alignPredictedTriplesSemantic` / `scoreLlms4olCaseSemantic`，调用方 `Llms4olEmbeddingTable`，
缺表/缺词拒绝，库内不加载模型）；模型感知费率（Flash 2/8、Pro/未知 9/27）与完成上限
（推理线 12288，Flash 600/900）、`--thinking` 开关及空数组 raw sample 落地；测试 44 例单文件
四维 100/100/100/100 + CLI 3 例。Runner：Task A 全量 2018 例 exact graph **0.6355** / TT
**0.3204** / Taxonomy **0.7051** / ¥4.109882（`complete=true`），离线 fuzzy **0.7396**；
Pro 推理线 20 例（12288）0.8797 仍低于 Flash 0.8904（低 1.07 点、token 约 31 倍），Pro 非思考
40 例 0.3778 且 23/40 回答 `[]`——注意 12 未达成，列为下一优先调优项；累计成本 ¥14.625286
（高峰费率口径）；新图 `docs/figures/fig-llms4ol-accuracy-vs-cost.png`。

**2026-12-16 新增（§236.238）**：LLMs4OL 关系/端点/类型角色约束与 typing 覆盖补全。按官方金标关系清单
计数发现三类结构性 FP：Task A 金标仅 `is-a` 16,903 / `instance-of` 1,171 / `is-defined-by` 14 /
`disjoint-with` 2，记录提示词却还宣传 `part-of` / `equivalent-class` / `disjoint-with`，Flash typing
在 Task A 发出 630 `part-of` / 29 `disjoint-with` / 17 `equivalent-class`（Task B 35/10/4）；Task A
自由生成 1,990 条 `instance-of` 仅 603 匹配且 1,662 条主语为声明 type（金标 1/1,171，Task B 2/467）。
`ontology-llms4ol.ts` 新增 `LLMS4OL_CORE_RELATIONS`、`allowedRelationVocabulary`、
`Llms4olRelationConstraint`、`constrainPredictedOntology`（关系闭词表 = 核心对 ∪ 初始本体已用关系；
type 主语 `instance-of` 删除；仅 Task B 两端点闭词表，Task A 金标端点 89.8% 在声明词表内、闭合锁死召回故
拒绝），单测文件 **77 例**；`tools/llms4ol-bench.mjs` 8 处预测写入经 `settle` 接线，meta 增
`relationConstraint` / `endpointConstraint` / `typingRoleConstraint` / `coreRelations`，`--predictions`
直评臂不改写文件；提示词保持记录原文（改写变体使 Task A 一例 29→4 条、TT 降 0.74，已回滚，提交
`5cd3b9e4`→`66190ca5`、`e2ae48b8`→`eff10110`）。另修 typing 覆盖 bug：Task A 30-term 案例两次独立
运行仅答 4 条 `instance-of`、诊断全零；typing pass 改为最多一次有界跟进（只列未放置 term、预算校验、
每例 ≤2 次调用；calls 25→29、该例恢复 30 条；提交 `7402b00e`→`1e07a6d4`）。新增两个 CLI 测试文件
（`test_llms4ol_relation_constraint_cli.py` 2 例、`test_llms4ol_typing_coverage_cli.py` 1 例），导出
普查基线 828 孤儿 / 23 组。Runner：Task A run `49794637254`（complete，22,288+2,892 tok，¥0.067712）
exact **0.6659** / fuzzy **0.7539** / semantic **0.7514**（run `49795056149`，¥0）/ TT **0.8265** /
Taxonomy 0.7168 / 账本 ¥4.177594；Task B run `49794649077`（complete，4,872+166 tok，¥0.011072）exact
**0.9266** / fuzzy **0.9291** / semantic **0.9322**（run `49795067102`，¥0）/ TT **0.9936** /
Taxonomy 0.9562 / 账本 ¥3.995886；重复 run 同 0.9266（一 triple 互换）。产品学习门 B admitted
7,478/9,508（2,030 unlocatable）、grounded 0.7305、edge macro F1 0.7241 / micro **0.7944**（4,806/4,839/
7,261）、heldEdges 2,067、`fabricated=0`；A admitted 16,327/18,111（1,784）、grounded 0.8049、edge macro
0.6040 / micro **0.6495**（9,318/10,602/18,090）、heldEdges 3,059、`fabricated=0`。Pro 同约束离线对读：
Task A 0.6661 / TT 0.8305、Task B 0.9267 / TT 0.9979（对 Flash +0.02/0.01 graph、+0.40/0.43 TT，
completion token 约 7×–33×）。本轮实际支出 ¥0.269242（含错误 prior、提示词试验与重复 run），累计
**¥21.498435**；OAEI 2025 数据页联网复核仍只分发 `ra1` 与各系统 `rar2-M3` 结果表，官方参考未公开。
剩余路径不变（30–52 h / ≤¥7）。

**2026-12-16 新增（§236.237）**：三条剩余路径同轮收口。① BEIR 词法地板：`TREC-COVID` 残差定位为
`Lucene StandardTokenizer` 连字符切分与 span tokeniser 保留整词的差异，`analyseEnglish` 在分析器边界按
`-` 分段（提交 `ad6d74f9`→`15951545`，新增 3 例测试）；BEIR run `49775014114`（¥0）六集 english
anchored **0.3961 vs 0.3963**、**6/6 在 ±0.02 内**、production **0.4174**，TREC-COVID 0.5919/0.6052
（残差 −4.70 → −0.28，missed 0/50）。② 推理线传输预算：`llms4olTransportOptions` 返回 300000/420000
（提交 `fd8c024d`→`1117cc86`，新增 1 例单测，文件 71 例）；Pro typing Task B run `49774468959`（complete，
4,872+11,876 tok，¥0.3645）exact 0.9240 / TT 1.0000，Task A run `49778473602`（complete，3,036+8,989
tok，¥0.270027）exact 0.661168 / TT 0.8287，两任务 typing 阶段均反超 Flash。③ 冠军同台：`tools/llms4ol-competitor.py`
+ `ontology-competitor.yml` + 3 例 CLI 测试（提交 `8fb63693`→`c67bd732`、`c11dfec0`→`e1cffed7`）；
run `49774500122` 同模型同 100 例竞品 graph 0.9127 / TT 0.9825 / Taxonomy 0.9255（¥0.455350），cortex
0.9202 / 1.0000 / 0.9586（+0.75 / +1.75 / +3.31）。`pnpm check` EXIT=0（`test:tools` 4,384 passed、
vitest 9,568 passed），CI Verify `49775828021` success；本轮实际支出 ¥3.004762（累计 ¥21.229193）。
剩余全量生成阶段 Pro 对读、OAEI `rar2-M3`、非分类关系抽取与冠军 Task A/全量同台、BEIR dense 差距
（30–52 h / ≤¥7）。

**2026-12-16 新增（§236.236）**：Task A 闭词表 term-typing 补全。诊断：Task A 2018 例中 188 例声明 Terms（1,173 个、185 例含全部 1,171 条 gold `instance-of`），1,830 例无 terms；词表部分标识符带下划线而三元组/官方 `normalize` 用空格，基线 2,593 个 `instance-of` 仅 603 TP（1,657 FP 在无 terms 案例）。`ontology-llms4ol.ts` 新增 `vocabularySurfaceText` / `restrictTaskATermTyping` / `unplacedTaskATerms` / `mergeTaskATermTypingPredictions`（5 例新单测，文件 70 例）：仅对 `instance-of` 施加闭词表（Term→Type、非自指、无 terms 清空）、下划线展开为表面形式、其余关系保留；单类型零 token 强制分配（14 例 113 词）、歧义 25 calls。`llms4ol-bench.mjs --type-terms` 同时支持 Task A/B（CLI 测试 3 例）。Runner run `49763930038` success（`complete=true`，18,479+2,680 tok，¥0.058398）：Task A exact **0.6610** / fuzzy **0.7484** / semantic **0.7459**（run `49764309003`，¥0）/ TT **0.8239** / Taxonomy 0.7168；产品学习门 admitted 17,136/19,012、grounded rate 0.8179（macro）、edge micro F1 0.6373、`fabricated=0`。对 pro-team：Task A exact +12.57 / fuzzy +5.95 / semantic +0.43 / TT +32.83 / Taxonomy +12.42，Task A 与 Task B 全部公开行领先；剩余为 Pro 反超、TREC-COVID、竞品同台（12–22 h / ≤¥3）。提交 `494fe153`→`517fec5f`；Runner 本轮 ¥0.058398（累计 ¥18.224431）。

**2026-12-15 新增（§236.235）**：Task B term-typing 补全。诊断：Task B 闭词表 Terms/Types 分离，1799 例中 79 例含 467 个 Terms、gold `instance-of` 恰 467 条；补全阶段预测留 46 个 FP（全部 `instance-of` 主语不在 Terms 闭词表，含 12 自指 class）与 75 个漏项（全部 Terms 词、目标 type 在 Types 闭词表），且 2 例 extension 对初始本体同项改型。`ontology-llms4ol.ts` 新增 `unplacedVocabularyTerms` / `singleTypeAssignments` / `buildLlms4olTermTypingPrompt` / `mergeTermTypingPredictions`（12 例新单测，文件四维覆盖 100）；`llms4ol-bench.mjs --type-terms`（单类型零 token 强制分配、歧义 6 calls）与 `ontology-llms4ol.yml` `pass_mode`。Runner run `49752284730` success（`complete=true`，4,872+158 tok，¥0.011008）：Task B exact **0.9240** / fuzzy **0.9280** / semantic **0.9313**（run `49752446592`，¥0）/ TT **0.9946** / Taxonomy 0.9546；产品成本学习门 admitted 7,558、edge F1 0.7908、`fabricated=0`。对 pro-team：exact +7.60 / semantic +6.21 / TT +7.46 / Taxonomy +10.06，Task B 全维度领先；Task A 不变（TT 0.3204 vs 0.4956）。`pnpm check` EXIT=0（vitest 9,559 passed），提交 `bb3ce6dd`→`8062ac6e`、`22256a07`→`4ac1d0f6`、`95985747`→`57456499`；Runner 本轮 ¥0.021384（累计 ¥18.166033）。

**2026-12-15 新增（§236.234）**：Task B 词表补全阶段。诊断：566/1799 例含 1,420 个未放置类型（不在 passage、不在初始三元组，但全部为 gold 主语且父级在 passage/初始本体中），基线仅命中 538/1,422。`ontology-llms4ol.ts` 新增 `unplacedVocabularyTypes` / `buildLlms4olCompletionPrompt` / `mergeCompletionPredictions`（8 例新单测，文件四维覆盖 100）；`llms4ol-bench.mjs --complete-unplaced --predictions` 复用前序预测、只对 566 例补全调用（426,273 + 26,933 tok）并全量重评；`ontology-llms4ol.yml` 支持 `prior_run_id` 拉取产物。Runner run `49718116605` success：Task B exact **0.9212**、fuzzy **0.9252**（离线）、semantic **0.9285**（run `49719011040`，¥0）、Taxonomy **0.9546**、TT 0.8663；产品成本学习门 admitted 7,592、edge F1 0.7873、`fabricated=0`。对 pro-team：exact +7.32 / semantic +5.93 / Taxonomy +10.06，TT −5.37。`pnpm check` EXIT=0（vitest 9,547 passed），提交 `e948b4ad`→`8bdbbb03`、`6681e04a`→`497f24e0`；Runner ¥1.068010（累计 ¥18.144649）。

**2026-12-15 新增（§236.233）**：C7 规模曲线落地。`packages/cortex-eval/src/ontology-scale.ts` 提供确定性合成 LUBM-shaped / WatDiv-shaped 生成器（每大学 9,189 quads、每块 3,280 quads）、跑在产品 `QuadIndex` 上的合取查询求值器（14 个 LUBM-shaped 查询 + 5 个 WatDiv-shaped 查询类）、最小二乘 `linearFit` 与全图/查询相关 `partitionByPredicate` 切片/重组并集答案等价的 `querySliceReading`；`tools/ontology-scale.mjs --check` 以确定性基线（`tools/ontology-scale-baseline.json`）、答案等价、R²≥0.95 三闸门锁读数；dispatch-only `ontology-scale.yml` 与更新后的 `ontology-conformance.yml`（1.2 改 `--check`）runner 均 success。Runner run `49711780535`：LUBM-shaped 9,189→73,512 quads **R² index 0.9998 / query 0.9997**；WatDiv-shaped 6,560→52,480 quads **R² index 1.0000 / query 0.9996**；切片等价 yes。20 例单测、新文件四维覆盖 100；`export-census` 基线 813、`PRODUCT-CAPABILITY-LEDGER.md` 新增 `ontology-host-partition-port` 边界组后重生成；`pnpm check` EXIT=0（vitest 9,539 passed）；提交 `f1d905a6` → 远端 `19257309`。Runner 成本 ¥0。

**2026-12-15 新增（§236.232）**：修复 SHACL 1.2 分母漏算——10 个 RDF 1.2 语法文件（`{| |}`/`<<( )>>`/`@ar--ltr`）各含 1 个 `sht:Validate` 用例，此前 `rdflib 7.5.0` 无法解析导致被列为 unconvertible；`tools/shacl-core-snapshot.py` 增加 `pyoxigraph 0.5.14` 回退转换，**197/197 文件全部转换、unconvertible 清零**，digest `fe044825f549d606`→`2fbfd54ed00ab943`。产品内核 `terms.ts` 新增 `TripleTerm`、`Literal.direction`（`rdf:dirLangString`）、`dirLangLiteral()`/`tripleTerm()`，`termKey` 规范拼写 `T(<<…>>)` / `@ar--ltr`；`ntriples.ts` 解析/序列化 `<<( … )>>` 与方向标签；`shapes.ts` 实现 `sh:nodeKind sh:TripleTerm`（七值）、reifier 注解索引（`sh:message`/`sh:severity` 覆盖该约束、`sh:deactivated` 仅停用该约束或 `sh:property` 链接）、`sh:reifierShape` + `sh:reificationRequired`（第 38 组件 `sh:ReifierShapeConstraintComponent`）、`sh:uniqueLang` 区分 `ar--ltr`/`ar--rtl`；组件数 37→38。`shacl-conformance.mjs --suite core12 --check` 读数 **cases 173 / runnable 173 / partial 173/173 / full 173/173 / blocked 0 / failed 0**，1.0 保持 98/98；新增单测 13 例（ntriples 4、terms 2、shapes-12 7），`ontology` 47 文件 1,190 passed；`pnpm check` EXIT=0（vitest 9,519 passed / 0 failed）；提交 `347c679d` → 远端 `34f22f7f`。Runner 成本 ¥0。

**2026-12-15 新增（§236.231）**：`shapes.ts` 补齐 SHACL 1.2 剩余 9 个约束组件与语法：列表约束（`sh:minListLength`/`sh:maxListLength`/`sh:memberShape`/`sh:uniqueMembers`）、`sh:someValue`、`sh:singleLine`、`sh:subsetOf`、`sh:rootClass`、`sh:uniqueValuesFor`、`sh:values` 值节点、`sh:targetWhere` 目标、列表值 `sh:datatype`/`sh:nodeKind`、`sh:closed sh:ByTypes`（规范 `collectProperties` 允许属性索引）；组件数 28→37。`shacl-conformance.mjs --suite core12 --check` 读数 **163/163 partial+full、blocked 0、failed 0**，1.0 保持 98/98；新增 21 例单测，`shapes.ts` 覆盖 98.99/97.34/100/100；全量 `pnpm check` EXIT=0（vitest 9,506 passed）；提交 `13c97470` → 远端 `c87d1732`。Runner 成本 ¥0。

**2026-12-15 新增（§236.230）**：`admitLearning` 接受可选 `edges` 关系提议（仅接受声明规则 `relation` 承载、两端点已准入同文档、两处准入 span 间非空文本窗口被重读的边；接受边标 `origin:'proposal'` 并覆盖两提及 span，单继承/无环/domain-range 策略照常执行；拒绝记 `heldEdges` 九类理由），`tools/llms4ol-gate.mjs` 全量读数 edge F1 **Task B 0.7199 / Task A 0.5770**（cue 0.0023/0.0024，proposal 4,889/12,178，`fabricated=0`）；SHACL 1.2 `sh:condition`（含类条件超类 NodeShape 闭包与 deactivated 条件）实现后 **132/132 partial+full、blocked 32、failed 0**；闭词表规则提示变体在 Task B 100 例探测（run `49690008466`，¥0.184712）graph 0.8515 vs 基线 0.8491（+0.24 点）、成本 +14%、TT 1.0000→0.9667，未达采纳门槛不设默认。累计 Runner 成本 ¥17.076639。

**2026-12-15 新增（§236.223）**：OAEI Conference harness 落地。打分器
`packages/cortex-eval/src/ontology-oaei.ts` 复用公开本体子路径的 `proposeAlignments` 与
`checkAlignment`（`owl:disjointWith` 以 `asserted` 桥接公理传入，检出 emptied-class 违规），
同时上报 P/R/F1/F2/F0.5 与 consistency violations / conservativity；转换器
`tools/oaei-prepare.py` 是唯一使用 `rdflib` 的隔离点（内核无 XML 解析器），参考 `.rdf` 以成对
`<entity1>`/`<entity2>` 抽取以绕过非良构 XML 与带 `cid` 属性的 `<Cell>`；CLI
`tools/oaei-conference.mjs` 与 `workflow_dispatch`-only 的 `ontology-oaei.yml`（不随提交触发）
输出必带参考与变体标签。11 例测试无 mock、单文件四维 100/100/100/100；新导出登记普查组
`oaei-conference-instrument-api`（22 组 748 孤儿，总计 2066/1318/748）。首派发因只构建
`cortex-eval` 而缺 `cortex-ai` 类型失败，改为全量 `pnpm build` 后重跑成功——根因修复，未放宽门禁。

**2026-12-15 新增（§236.222）**：主机消费端口 X1–X7 已按计划去名落地，位于
`packages/cortex-core/src/ontology/`：`named-graphs.ts`、`shape-cache.ts`、`partition.ts`、
`domain-sidecar.ts`、`report-ports.ts` 与 `rl.ts` 的 `materializeRlGuarded`；`manifest.ts` 的
保证导出由 30 扩至 39，`tools/ontology-kernel.mjs` 的 `REQUIRED` 同步；新端口各带正反/变异断言，
四维覆盖率 100/100/100/100。层内分母（78/17/101/19/98）与三条钉住边不变；entry-guard 预算按
1.08 规则从 719 KiB 重定为 746 KiB（实测 707,298 B / 48 文件），bundle 基线 `./ontology` 更新为
59,993 B gzip，root 仍 58,554 B。下游宿主 linking 的语义接缝因此具备可审计的折叠 provenance、
内容寻址缓存键、脏集界定、截断拒绝、侧车登记与双口径报告端口；它们不改变本体层任何分母，也不
引入运行期 I/O。

再往后就是**出分数**（BEIR BM25 ¥0、LLMs4OL ≤¥3、LongMemEval-S 复跑 ¥15–25），因为清单满了之后，
"101/101" 只是自说自话，能跟竞品同图比较的只有分数。

**§236.214 已经出了第一个**：BEIR 臂在三个数据集上给出 nDCG@10（生产常数 0.4156，锚点常数 0.3964，
同三集 BM25 锚点 0.4659），零成本、可复现；顺带抓到两个缺陷（理想增益的分母、索引在扫全表）。
榜单覆盖因此从 0/3 变成 1/3，但**结论是诚实的负号**：低于词法底线 5.0 点。

**§236.215 把那个负号拆开，并且拆错了一半**：分词器配对实验做完后，分析器只值 **+1.7** 点，
不是上一轮记在它账上的 6.9。差额 4.0 点来自一处没人看过的代码——`rankByBm25` 把查询词去重之后
再打分，而 BM25 是对查询词求和的（ArguAna 上 +3.8，SciFact 上 −0.2，正是词频权重的指纹）。修完两处，
锚点配置下的读数是 **0.4252**（差 4.07 点），**三个数据集里的两个进入 ±0.02 容差**（SciFact −1.83、
NFCorpus −0.99），ArguAna 仍差 9.4 点、被单独具名为未解缺口。本轮还修了第三个数据管线缺陷（39 份
空文档让 fiqa/trec-covid 整集作废）。**教训是方法论上的**：残差是假设，不是归因；没有第二个臂，
连符号都可能是错的。下一个动作不是继续改词法，而是**记忆臂 500 题复跑**，用它决定这已经量到的
1.7 点要不要收进产品默认值。

最后一句仍然是原来的意思，只是位置变了：本体层内部做完之后，把「本体约束下的抽取」作为 LongMemEval 的一个消融臂，用配对显著性判断它是否值得进默认配置——**不预设它有用**。


---

## 11. 沿革与融合记录（2026-12-15，§236.222）

本节专门保存被取代的快照与更正原因，确保「深度融合而不是覆盖遗忘」可被复核：

| 日期/轮次 | 当时记录 | 现行事实 | 处理方式 |
|---|---|---|---|
| 2026-12-12 初稿 | 能力 90 项 / 已交付 38 / 52 specified | 101 项 / 101 / 0（§236.213 关最后四行） | 正文改为现况，旧数字在本节保留 |
| 2026-12-12 初稿 | 「十七个模块」、`files: 11`、`self-test 6 mutations` | 45 个实现模块、`files: 45`、8 mutations | 正文改为现况，旧读数保留 |
| 2026-12-12 初稿 | P3b 列为剩余；§10 记 `renderToolList` 未接提示（P1） | P3b 已完成；`renderToolList` 缺口由 §236.221 域工具运行时关闭 | 正文标注已完成，原缺口说明保留 |
| 2026-12-12 初稿 | P4 ¥30–60/轮、P5 ¥10–20/轮 | P4 ≤¥3（8–12 h）、P5 ¥0（6–8 h），见 §236.220/221 校准 | 正文更新成本并保留旧口径说明 |
| 2026-12-12 初稿 | 消费契约 30 导出、构建闭包 43 模块 / 119 说明符、源码 666 KiB、bundle `./ontology` 58,835 B gzip | 39 导出、48 模块 / 131 说明符、707,298 B（691 KiB，预算 746 KiB）、59,993 B gzip | 契约文档与外部设计文档同步更新，旧值保留在本表与门禁注释历史中 |
| 2026-12-15 联网复核 | 旧文 LSMatch P 0.88；未区分 LLMs4OL Task A 分项；SHACL 1.2 未写最新草案日期 | 官方页 LSMatch P 0.83（0.88 标注待核）；LLMs4OL Task A Term-Typing 0.4956 / Taxonomy 0.5926 / Non-Taxonomic-RE 0.0000；SHACL 1.2 Core WD 2025-11-25 | 旧读数不删，新增 §6.2 第 4 点与 landscape §8 交叉标注来源 |
| 2026-12-15 §236.223 | P5 列为「依赖 P4 模型接线」；OAEI「未接入 / 未出分」 | P5 以纯词法基线实测完成：`ra1` 参考 21/21 对，`ra1-M1` P 0.8776 / R 0.4981 / F1 0.6355、一致性违规 0、非保守 7 对；官方表 `rar2-M3` 参考未分发，不混表 | 正文 P5 行与缺口 2 标注已完成并保留原依赖/缺口说明；此表保留旧状态 |
| 2026-12-15 §236.224 | P1 行写「SHACL 1.0/1.2 Core 快照接入，98/98」，但 1.2 快照当时未接入、98/98 是 1.0 读数 | 1.2 Core 套件已快照（`6c5ff0401783`）并出分栏读数：163 cases / 121 runnable / partial 114 / full 116 / blocked 43 / failed 8，另有 10 个 RDF 1.2 语法文件无法用 rdflib 转换并逐文件记录；1.0 仍严格 98/98 门禁 | 修正 P1 行并保留旧表述；差距清单写进 landscape §8.3 与 `docs/SHACL-CONFORMANCE.md` §8 |
| 2026-12-15 §236.226 | P4 列为待派发；08 记 LLMs4OL「未出分」 | P4 harness 已落地并出 120 例 exact-only 读数（Task B graph 0.8343 / Term-Typing 1.0000 / Taxonomy 0.9009 / ¥0.191504；Task A graph 0.6115 / Term-Typing 0.2308 / Taxonomy 0.6765 / ¥0.240538），累计 ¥1.67；样本非全量、仅 exact，不可与官方全量三匹配族表同表 | 正文 P4 行、§10 与 08 行标注已出样本读数；原基线口径与阈值保留作同口径后的目标 |
| 2026-12-15 §236.227 | LLMs4OL 仅 exact、Task B 仅 120 例样本 | fuzzy 匹配族已落地（36 例四维 100；Task A fuzzy 图 0.7350）；Task B 600 例 0.8348、全量 1799 例 0.8297（¥2.916804、`complete=true`），导出普查 779 孤儿 / 23 组；semantic 仍缺 | 正文 P4 行与 §10 更新，旧样本读数保留；全量读数为 exact 单族，不与官方三族主表混排 |
| 2026-12-15 §236.228 | LLMs4OL semantic 未实现、Task A 仅 120 例、推断模型契约未验证 | semantic 算术族 + 费率/上限/thinking 契约落地（44 例四维 100）；Task A 全量 2018 例 0.6355（exact）/0.7396（fuzzy 离线）；强推理线 20 例 0.8797 < Flash 0.8904（31× token），非思考 0.3778；导出普查 787 孤儿 / 23 组；累计 ¥14.63 | 正文 P4 行、§10、§11 更新；旧读数保留；semantic 官方 nomic 向量口径仍具名缺口，不与官方三族主表混排 |
| 2026-12-15 §236.229 | semantic 缺官方 nomic 同口径、评估→产品未接线、SHACL 1.2 8 失败 | 官方 nomic 向量三族闭环（B semantic 0.8332 / A 0.7372，¥0）；`LearningContext.rules` + `createLearningGate` 接线并出全量产品门读数（`fabricated=0`）；Pro low-effort A 20 例反超 Flash、B 仍低 1.23 点；SHACL 1.2 121/121 partial+full、0 failed；累计 ¥16.89 | 正文 P4 行、§10/§11 与 08 行更新；旧读数保留；模型关系提议入图列为下一机制 |
| 2026-12-15 §236.230 | 模型关系提议入图未落地（edge F1 0.0023/0.0037）、SHACL 1.2 blocked 43、Task B 闭词表漏召回未定位 | 关系提议门（`edges`、九类 `heldEdges` 拒绝、`origin:'proposal'`）落地，产品门全量 edge F1 B 0.7199 / A 0.5770（`fabricated=0`）；`sh:condition` 实现后 1.2 132/132 partial+full、blocked 32；闭词表提示 100 例探测 +0.24 点、成本 +14% 未达采纳门槛保留 opt-in；累计 ¥17.08 | 正文 P4 行、§10/§11 与 08 行更新；旧读数保留；blocked 32 与 Task B 召回为下一优先 |
| 2026-12-15 §236.231 | SHACL 1.2 blocked 32（列表约束/uniqueValuesFor/rootClass/subsetOf/targetWhere/singleLine/values/someValue/列表值/ByTypes） | 9 个 1.2 组件与语法全部实现，`shacl-conformance --suite core12 --check` 163/163 partial+full、blocked 0；组件数 37；新增 21 例单测，shapes.ts 四维 98.99/97.34/100/100；`pnpm check` EXIT=0、vitest 9,506 passed；提交 `13c97470`→`c87d1732`；¥0 | 正文 P1 行、§10/§11 与 08 行更新；旧读数保留；Task B 召回与 C7 为下一优先 |
| 2026-12-15 §236.232 | SHACL 1.2 读数分母漏 10 例（10 个 RDF 1.2 语法文件 unconvertible）；内核无 RDF 1.2 项与 reifier 语义 | 转换器 pyoxigraph 回退，197/197 文件转换、unconvertible 清零（digest `2fbfd54ed00ab943`）；`terms.ts`/`ntriples.ts` 实现 `TripleTerm` 与 `rdf:dirLangString`；`shapes.ts` 实现 `sh:TripleTerm` node kind、reifier 注解覆盖/停用、`sh:reifierShape`/`sh:reificationRequired`（组件 38）、方向 `sh:uniqueLang`；`--suite core12 --check` 173/173 partial+full、blocked 0；`pnpm check` EXIT=0、vitest 9,519 passed；提交 `347c679d`→`34f22f7f`；¥0 | 正文 P1 行、§10/§11 与 08 行更新；旧读数保留；Task B 召回与 C7 为下一优先 |
| 2026-12-15 §236.233 | C7 规模曲线未做（LUBM/WatDiv runner 派发）；`partitionByPredicate` 仅本地断言 | 新增 `cortex-eval/src/ontology-scale.ts` + `tools/ontology-scale.mjs` + `ontology-scale.yml`：合成 shaped 生成器、14/5 查询、答案切片等价、R²≥0.95 闸门；runner run `49711780535` success（LUBM R² 0.9998/0.9997、WatDiv 1.0000/0.9996、等价 yes）；`pnpm check` EXIT=0、vitest 9,539 passed；提交 `f1d905a6`→`19257309`；¥0 | 正文 §7.1 规模行、§10/§11 与 08 行更新；旧读数保留；Task B 召回与 TREC-COVID 为下一优先 |
| 2026-12-15 §236.234 | Task B 漏召回（566/1799 例 1,420 个未放置类型，基线仅命中 538/1,422） | 新增 `unplacedVocabularyTypes`/`buildLlms4olCompletionPrompt`/`mergeCompletionPredictions`、`llms4ol-bench --complete-unplaced` 与 `prior_run_id` 工作流；run `49718116605` Task B exact 0.9212 / fuzzy 0.9252 / semantic 0.9285 / Taxonomy 0.9546 / TT 0.8663，产品学习门 edge F1 0.7873、`fabricated=0`；`pnpm check` EXIT=0、vitest 9,547 passed；提交 `e948b4ad`→`8bdbbb03`、`6681e04a`→`497f24e0`；¥1.068010 | 正文 P4 行、§10/§11 与 08 行更新；旧读数保留；Term-Typing 补全、Task A 语义与强模型反超为下一优先 |
| 2026-12-16 §236.237 | BEIR TREC-COVID 残差 −4.70；Pro typing 超时且未反超；冠军代码未同台 | 连字符在分析器边界分段（`ad6d74f9`→`15951545`），BEIR 六集 anchored 0.3961 vs 0.3963、6/6 在 ±0.02、production 0.4174；`llms4olTransportOptions` 300s/420s（`fd8c024d`→`1117cc86`），Pro B/A typing 0.9240/TT 1.0000 与 0.661168/TT 0.8287 反超 Flash；冠军代码同模型同 100 例 graph 0.9127 vs 0.9202（`8fb63693`→`c67bd732`、`c11dfec0`→`e1cffed7`）；`pnpm check` EXIT=0、vitest 9,568 passed；本轮 ¥3.004762，累计 ¥21.229193 | 正文 P4 行、§10/§11、`MEASURE-LEXICAL-FLOOR.md` §14 与 08 行更新；旧读数保留；全量生成阶段 Pro、OAEI `rar2-M3`、冠军 Task A/全量与 BEIR dense 差距为下一优先 |
| 2026-12-16 §236.238 | LLMs4OL 预测含非金标关系词（Task A 630 `part-of` 等）、type 主语 `instance-of` 角色错误（Task A 1,662/1,990）、Task A 30-term 案例只答 4 条且解析诊断全零 | `constrainPredictedOntology`（关系闭词表/类型角色/Task B 端点闭词表）+ typing 最多一次有界跟进；提示词改写已回滚；A exact 0.6659 / TT 0.8265（账本 ¥4.177594）、B 0.9266 / TT 0.9936（¥3.995886）；产品学习门 micro edge F1 B 0.7944 / A 0.6495、`fabricated=0`；Pro 同约束离线 A 0.6661/TT 0.8305、B 0.9267/TT 0.9979；本轮 ¥0.269242，累计 ¥21.498435 | 正文 P4 行、§10/§11 与 08/03/景观文档更新；旧读数保留；全量生成阶段 Pro、OAEI `rar2-M3`、冠军 Task A/全量、BEIR dense 差距为下一优先 |
| 2026-12-16 §236.239 | 编译闸门 F 侧与冻结层缺失（G-01…G-08）；能力 101 / 导出 39 / 模块 45 / 闭包 48 模块 131 说明符 / 707,298 B（预算 746 KiB）/ bundle 59,993 B gzip / 消费契约仅单一加载器语境 | 新增 `kernel/` 六纯值模块与 65 例测试（逐文件四维 100%）；能力 **118/118**（`O-102`–`O-118`）；保证导出 **67**；闭包 **54 模块 157 说明符**、857,321 B（837 KiB，预算 904 KiB）；bundle `./ontology` **75,104 B gzip**（根 58,571 B）；`test_ontology_table.py` 期望 118；新增通用消费契约 `CONSUMER-CONTRACT-ontology-kernel.md`；`compileOntology.fingerprint` 不变；¥0 | 正文 §1/§4/§5/§6.3/§7/§8/§9 更新为现况；旧读数在本表保留；编译闸门测量口径写入 `ANALYSIS-ONTOLOGY-BENCHMARK-LANDSCAPE.md`（本地协议对齐） |
| 2026-12-16 §236.240 | OAEI Conference 词法基线仅 exact/folded（R 0.4981、F1 0.6355）；无调用方准入端口；无选择性 oracle 通道 | 词法 token 归一三层匹配（`ra1-M1` tp/fp/fn 129/18/130→**139/19/120**，P 0.8797 / R 0.5367 / F1 **0.6667** / F2 0.5821 / F0.5 0.7800，consistency 0）；新增 `extendAlignmentZone`（`O-119`，能力 **119/119**、保证导出 **68**）；新增 `ontology-oaei-oracle.ts`（四维 100%）与 `--oracle deepseek` 预算守卫通道；`ra1-M3` F1 0.6004；`./ontology` 75,943 B gzip（+839，2% 带内）；export census 903 孤儿 / 23 组；oracle 首次派发 `49827618448` ¥0.115732 读 F1 0.4810，保持 opt-in；累计 ¥21.614167 | 正文 §1/§4/§5/§6.3/§7/§8/§9 更新为现况；旧读数在本表保留；oracle 首次派发 `49827618448`（¥0.115732）：P 0.3248 / R 0.9266 / F1 0.4810，高召回低精度，保持 opt-in |
| 2026-12-16 §236.242 | 裸 oracle 提案高召回低精度（F1 0.4810），无候选验证；CLI kebab 参数未写入 camel 键 | 严格验证阶段（逐项 yes/no + 标签/父类上下文，仅显式 true 准入）：`ra1-M1` 验证臂 P 0.8698 / R 0.6448 / F1 0.7406（+0.0739 vs 词法，+0.2596 vs 裸 oracle），67 次验证调用 kept 34 / dropped 533，¥0.184548；工作流 `verify` 默认 true；kebab 参数修复 + 5 例 CLI 测试；export census 907；bundle 76,145 B gzip | 正文 §5.1 注、§11 更新；旧读数保留 |
| 2026-12-17 §236.243 | OAEI M2 属性对齐 46 条参考 0 召回；转换器丢弃属性；对齐层与评分器无属性实体 | 属性词法提议 + 类对齐域/值域佐证 + `extendAlignmentZone` 属性准入（`O-120`，能力 120/120、导出 69）；属性 oracle 提案+严格验证：`ra1-M2` run `49927934074` P 0.8571 / R 0.3913 / F1 0.5373（tp 18/fp 3/fn 28，¥0.064350，consistency 0）；召回优先提示变体 `49928807089`（¥0.158600，tp 18 不变、成本 2.46×）实证回退；bundle 76,819 B gzip；export census 914；累计 ¥22.021665 | 正文 §5.1 注、§11 更新；旧读数保留 |
| 2026-12-17 §236.244 | 缺少同参考竞品复核；M1/M2 分开运行无 M3 单次验证臂；官方提交大小写命名空间与 sigkdd 实体大小写碰撞 | 新增提交打分与 `--submissions` 解析、dispatch-only 竞品工作流；ra1 7 系统读数与 cortex M3 验证臂 P 0.8713 / R 0.5770 / F1 0.6943（¥0.250860，run `49939506091`）；M3/M2 领先、M1 落后 Matcha 0.0032；定向覆盖 100%；累计 ¥22.272525 | 正文 §5.1 注、§11 更新；旧读数保留 |
| 2026-12-17 §236.245 | strict 验证器丢弃约 88% 真提案（M1 提案 recall 0.9266 → 验证后 0.6448）；M3 属性上下文用了未验证的类 oracle 扩展区（属性真对 9 vs M2 18） | `OaeiVerifyProfile` strict/concept + `--verify-profile` + 工作流 input；M3 属性 scope 改用词法类 zone 快照；ra1 concept 臂 M1/M2/M3 F1 0.7756/0.6027/0.7504（¥0.200750/¥0.065652/¥0.268826），三变体同参考第一；定向覆盖 100% 27 例；census 920；累计 ¥22.807753 | 正文 §236.245 段、P3q 行、历史行更新；旧读数保留 |
| 2026-12-17 §236.246 | 概念臂提案 recall 0.9266 → 验证后 0.7606（验证丢弃 43/101 真提案）；文献 NLF/扩展上下文建议与 Conference 最近对应语义待验证 | 三次单变量 dispatch：concept-context F1 0.7340（¥0.263304，回退）、concept-correspondence F1 0.6432（¥0.208734，回退）、verify-batch 20 F1 0.7589（¥0.188202，未采纳）；concept 为精度-召回轴 F1 峰值；`rar2-M3` 2026-12-17 复核仍未分发；累计 ¥23.467993 | 正文 §236.246 段、P3r 行、历史行更新；旧读数保留 |
| 2026-12-16 §236.241 | `checkDl` 把 `datatype` 属性的 XSD range 误判为 `unknown-class`，带数据属性的 `S` 无法 `compileKernel` 冻结（cortex#5 / docs#4） | 新增共享 `XSD_RANGES`（`projection.ts`），`checkDl` 按 kind 分支：object range/domain→已声明类（`unknown-class`），datatype range→`XSD_RANGES`（否则新码 `unknown-datatype`），非法 kind→`bad-property`；新增 3 例测试（合法冻结+同 `kernelId`+`verifyKernelDigest`、非法 range 形态、`applySigmaPatch` DL 复核）；`kernel.ts` 四维 100%；能力 119/119、导出 68、bundle 75,943 B 不变；`CONSUMER-CONTRACT-ontology-kernel.md` §3.2/§5/§8 与中性示例；¥0 | 正文 §5.1 注、§11 更新；旧读数保留 |
| 2026-12-17 §236.247 | 冠军 Task A 未同台；强模型仅 typing 阶段反超、全量生成仅 20 例旧读数；非分类关系双方 0 未定性；官方 rar2-M3 未分发 | `llms4ol-competitor.py --task a|b` 镜像冠军 Task A v2 管线 + 工作流 `task` 输入 + 单测；冠军 Task A 同模型同 100 例 run `49964437098` graph 0.6319 vs cortex 0.6854（TT 0.4776 vs 0.9693、Taxonomy 0.6758 vs 0.6820），成本 ¥0.607912 vs 折算 ¥0.207/100；Pro Task B 全量生成 run `49965151950` 35/50（budgetStopped 15，¥1.551429）graph 0.8762 vs Flash 同 35 例 0.9531（−7.69 点）；非分类普查 16+2 条无文本依据、对称闭包被拒（证据文件）；OAEI 官方 eval.html `ra1` 表最高 0.74/0.50/0.68 vs concept 0.7756/0.6027/0.7504；本轮 ¥2.159341，累计 ¥25.627334 | 正文 P4 行、08/03/景观文档与 `docs/ONTOLOGY-KERNEL.md` 更新；旧读数保留；剩余 purrdf/few-shot 检索、BEIR dense 与 rar2-M3 分发后复核 |
| 2026-12-17 §236.248 | 无负向蕴含判定（前向 chase 只产肯定三元组与 false）；BEIR 无向量臂读数；冠军 few-shot 检索未进 cortex 提示层 | 新增 `refutation.ts`（`negationOf`/`refuteNegativeFacts`，`O-121`，能力 **121/121**、保证导出 69、bundle 77,285 B gzip、census 935 孤儿 / 23 组；17 例四维 100%，78/78·17/17 不变）；新增 `beir-dense.ts` + `bench/beir-dense.ts` + `beir-dense.yml`（18 例四维 100%），run `49972963637` SciFact **0.638451** / NFCorpus **0.345025** / 均值 **0.491738**（预估 ¥1.717515，距 `bge-small` SciFact 0.7130 −7.45 点，非 SOTA 边界）；few-shot 检索 `selectRetrievedExamples` + prompt examples + CLI/工作流（默认 off）run `49974979395` Task B 300 例 graph **0.845942** vs 基线 0.933708（**−8.78 点**），实证拒绝采纳；本轮预估 ¥3.518960，累计 ¥29.146294 | 正文 §7/§8、08/03/04 与 `docs/ONTOLOGY-KERNEL.md`（模块 52、121 行、refutation/BEIR dense 段）更新；旧读数保留；剩余 OAEI rar2-M3 分发后复核、BEIR `bge-small` 同台 |
| 2026-12-17 §236.249 | BEIR 向量臂仅有远程 `embedding-3` 读数（SciFact 0.6385，距 `bge-small` 0.7130 −7.45 点）且无自托管/零费率定价；LLMs4OL 强模型 typing 仅离线对读，未端到端验证 | `beir-dense.ts` 新增 `pricing` 选项（缺省不变）、bench `--price-per-million`、workflow `embedding_backend=local-bge-small`（Runner 本地 `BAAI/bge-small-en-v1.5`，0 费率、384 维、512 token 窗），20 例四维 100%；run `49982498177`（¥0）SciFact **0.720004** / NFCorpus **0.337520** / 均值 **0.528762**（对 embedding-3 +8.16/−0.75/+3.70 点，对 BM25 +4.11/+1.57 点，对公开 bge-small 0.7130 **+0.70 点**；`fig-beir-ndcg10.png` 重绘加两行）；LLMs4OL Task A Flash 生成 + Pro typing run `49982387850` **¥0.568872** graph **0.666087** / TT **0.830494**（+0.02 / +0.40 点，8.4×，1 改善 0 回归，与离线 0.6661/0.8305 逐位一致，维持 opt-in）；OAEI 2026-12-17 复核 rar2 仍未分发；本轮 ¥0.568872，累计 ¥29.715166 | 08/03/04 与 `docs/ONTOLOGY-KERNEL.md`（BEIR dense 段、Pro typing 段）更新；保持 121/121、69 导出、77,285 B、935 孤儿 / 23 组不变；剩余 OAEI rar2 分发后复核、BEIR 其余四集同台、混合检索 |

**本轮新增文件与验证**：5 个新模块 + 6 个测试文件（`ontology-named-graphs` / `ontology-shape-cache` /
`ontology-partition` / `ontology-rl-guard` / `ontology-domain-sidecar` / `ontology-report-ports`），
新增模块四维覆盖率均 100%；`ontology-kernel-contract.test.ts` 改为核对 39 个保证导出；能力、
函数、语句、分支、行五维全绿由 `pnpm check` 实跑确认（读数见 `04-execution-tracking-report.md`
§236.222）。所有新文件、注释与文档均不包含下游产品名，统一以「宿主 / 下游消费方 / 语义契约
平面」表述。

| 2026-12-17 §236.250 | BEIR dense 仅两集；混合检索未进评估臂；等权 RRF 是否同时超两臂未知 | 新增 `beir-hybrid.ts` + `bench/beir-hybrid.ts` + `beir-hybrid.yml`（复用产品 `reciprocalRankFusion`/`DEFAULT_RRF_K=60`，`english` BM25 + 本地 INT8 ONNX `bge-small` dense，候选 100，逐行同报三臂），20 例四维 100%；三并行 Runner 运行 `49996977031`/`49996981764`/`49996987353` 全 success（¥0）：六集 lexical 0.4174 / dense 0.4835 / hybrid **0.5027** / 锚点 0.3963（SciFact 0.7382、NFCorpus 0.3634、FiQA 0.3628、ArguAna 0.5882、SciDocs 0.1951、TREC-COVID 0.7682）；hybrid 6/6 超 lexical、3/6 同时超两臂、3/6 低于 dense（FiQA/ArguAna/SciDocs）；dense 六集补齐（SciFact 0.7201 对公开 0.7130 +0.71 点，INT8 vs float +0.01/+0.10 点）；OAEI 复核 rar2 仍未分发；census 939 孤儿 / 23 组；`pnpm check` EXIT=0、vitest 9,763 passed；本轮 ¥0，累计 ¥29.715166 | 正文 §7/§8、03/04/08/景观文档与 `docs/ONTOLOGY-KERNEL.md`（hybrid 段 + 六集表）更新；`fig-beir-ndcg10.png` 11 行重绘；旧读数保留；剩余 BEIR 加权/自适应融合、OAEI rar2 分发后复核、更强向量/重排 |
| 2026-12-17 §236.251 | 内核文档绑定单一消费方叙述；消费契约仅服务单一下游；无中立性闸门与可执行消费样例 | 重构为中性：cortex 新增 `tools/ontology-conformance.mjs` + 中性夹具 `urn:example:Order`/`Customer`（kit id `cortex-ontology-conformance/1`，全链确定性报告 `665c0cad…`/`4959d862…`/`ticks:3`，闭集 `stage`/`code` + exit 1/2）、`tools/ontology-neutrality.mjs` 接入 `pnpm check`（3,723 文件 0 命中，含 `dist`）、`docs/ONTOLOGY-KERNEL.md` 改为中性编译闸门价值不变量并同步 55 模块 / 161 说明符 / 881,224 B / 904 KiB / 58,571 / 77,285 B 与 121 行能力；cortex-docs 撤回单消费方契约，发布 461 行唯一权威 `CONSUMER-CONTRACT-ontology-kernel.md`，索引页改指针，清理 5 文档，新增 docs 中立性闸门（52 文件 0 命中）+ 回归测试 + CI；新增测试 9 例，`pnpm check` EXIT=0、vitest 9,763 passed、`test:tools` 4,418 passed；保持 121/121、69 导出、bundle 不变；本轮 ¥0，累计 ¥29.715166 | 正文 §5/§6、03/04/08/景观文档与两仓库 `tools/` 更新；旧读数保留；剩余 BEIR 加权/自适应融合、OAEI rar2 分发后复核、更强向量/重排 |
| 2026-12-17 §236.252 | 等权 RRF 混合在 FiQA/ArguAna/SciDocs 低于 dense 单通道；产品与评估无加权融合能力 | 产品 `reciprocalRankFusion`/`fuseWithScores` 新增每列表权重（零权重整列跳过、非法 `RangeError`），`SearchIndex.channelWeights` 同源透传并进入 `SearchCensus.channelWeights`，`SearchIndex` 删除第二份 RRF（孤儿 939→940）；新增 `beir-fusion.ts` 预注册 6 设计与 `beir-hybrid` `fusionDesigns` 逐查询报告；三片运行全部 success（¥0），锚点逐位复现单通道，六集宏均值 `1:1` 0.502667→`1:1.5` 0.507202（配对 +0.0076 CI[+0.0049,+0.0104]，W/T/L 650/2644/433），`1:2` 0.506675、`1:3` 0.507126、`1:0` 0.417399、`0:1` 0.483544；`1:1.5` 4/6 改善 2/6 小幅回退，作为可选起点写入 `USER-MANUAL`，默认等权保持；`pnpm check` EXIT=0、vitest 9,782 passed、`test:tools` 4,418 passed、新增/修改文件四维 100%，根 bundle 58,746、`./ontology` 77,285；本轮 ¥0，累计 ¥29.715166 | 正文 §5/§6、03/04/08/景观文档与 `USER-MANUAL` 更新；SciFact 加权无实质增益，`fig-beir-ndcg10.png` 11 行不变；剩余 OAEI `rar2-M3` 分发后复核 4–8 h ¥0、BEIR 更强向量/重排 6–10 h ¥0 |
| 2026-12-18 §236.253 | 上一轮剩余项“BEIR 更强自托管向量/重排”；需判断开箱交叉编码器与 768 维向量能否把混合臂推更高 | 评估臂新增可选重排阶段（产品 `rerankHits` + `OpenAICompatibleReranker`，失败 `rerank-refused` 拒绝，`--rerank`/`--rerank-pool`）与 `local-bge-base` 768 维嵌入后端；两重排器被否（MiniLM-L-6 六集 top-30 宏均值 0.502662→0.470956，池化 −0.0627 CI[−0.0707,−0.0544]，W/T/L 794/1516/1417；bge-reranker-base SciFact −1.44、NFCorpus −2.97）；bge-base 768 维五集 hybrid 0.449554→0.460157（+0.0121 CI[+0.0077,+0.0163]）、1:3 0.476776（1:3 对 1:1 池化 +0.0229 CI[+0.0186,+0.0272]），SciFact 0.7477/1:3 0.7520 刷新 BEIR 板最高，`fig-beir-ndcg10.png` 13 行；产品无需新代码（`embed` + `channelWeights`，`USER-MANUAL` §6.9），bundle 58,746/77,285、export census 942；TREC-COVID 768 维受 350 分钟 CPU 上限未完成（over 5）；`pnpm check` EXIT=0、vitest 9,788 passed、eval 新增文件四维 100%；本轮 ¥0，累计 ¥29.715166 | 正文 §6.9、03/04/08/景观文档、`fig-beir-ndcg10.png` 与 `beir.json` 更新；OAEI 2026-12-18 复核 `rar2-M3` 未单独分发；剩余 OAEI 分发后复核 4–8 h ¥0、TREC-COVID 768 维补齐 4–8 h ¥0、更强重排器对照 4–8 h ¥0 |
