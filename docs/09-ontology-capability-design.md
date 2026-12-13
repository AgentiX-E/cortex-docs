# Ontology 能力：设计、解耦契约与验收路径

版本：2026-12-12（对应 `cortex` 提交 `ontology` 层首次落地）。本文是内部设计文档；外部说明见 `cortex/docs/ONTOLOGY-KERNEL.md`，竞品与榜单口径见 `ANALYSIS-ONTOLOGY-BENCHMARK-LANDSCAPE.md`。

---

## 1. 结论先行

1. **本体是契约，不是库。** Cortex 不引入任何 Ontology DB（三元组库、图库、SPARQL 端点、推理服务），也不把它们做成「可选依赖」——因为「可选但缺失即降级」本身就是一种耦合，它让产品在客户机上悄悄变成另一个系统。
2. **解耦不是声明，是三条可执行检查。** 依赖闭包零 I/O（禁止 `node:`/网络/数据库驱动/环境变量/时钟/随机）；反向依赖为零（除一个产品面文件外，任何非本体路径不得 import 本体层）；无存储端到端可跑（编译→校验→评分→推理→投影，零适配器）。
3. **能力清单是数据，不是文档。** 90 项能力写在 `packages/cortex-core/src/ontology/capabilities.ts`，每项带「落点 / 测试 / 权威测评 / 二值验收阈值 / 是否已交付」。文档里的表由代码生成并在构建时比对，**文档多一行或代码多一行都红门**。
4. **当前交付 38 项，52 项已规格化未实现。** 少数会让人不舒服，但这是唯一诚实的记法：把未实现写成「规划中」的散文，比写成 `specified` 更容易被误读成已完成。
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

三条检查各自被 `--self-test` 变异证明**会失败**：注入 `node:fs`、注入时钟读、在 `cortex-core/src/index.ts` 追一条 `export * from './ontology/index.js'`、复制一份清单塞重复 id、把文档表删掉一行。**5 类共 6 个变异，全部被检出**——一个从没见过失败的 guard 和一个不会失败的 guard 无法区分。

> 这里有一条刻意的取舍：`cortex-memory/src/index.ts` 被允许 re-export 本体面。理由是「已发布的入口」与「内部调用」是两件事，前者是用户可以 `import` 的唯一路径。允许清单只有两个文件，且写在检查里而不是注释里。

---

## 4. 十七个模块与依赖边界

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
capabilities.ts  ← 101 项清单本身，作为可校验的数据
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

产品面在 `cortex-memory/src/ontology.ts` 之上包一层 `createOntologyGate(document | proposal)`，
把算法模块合成三个动作（validate / infer / export），并把审批、候选、演化补丁与受治理读一并再导出：
一条「候选 → 审批 → 激活 → 打补丁 → 受治理读」的路，用户一次 import 就走完；`capabilities` 是这一层对自己的账。
依赖无环这件事由 `tools/ontology-independence.mjs` 的 closure walk 断言，不由这段文字保证。

三个设计决定值得单独记：

1. **码点序，不是 UTF-16 序。** `Array.prototype.sort()` 比的是 code unit；两者在 BMP 之上不一致（`U+FF5E` 按 code unit 前于 `U+1F600`，按码点后于）。记忆里是散文，emoji 是常态，所以 `codePointCompare` 是层内唯一比较器。
2. **空白节点按内容寻址。** 计数器标签依赖插入顺序，两条投影路径会得到「同一张图、不同字节」。`blankFrom(...parts)` 从内容派生 8 位十六进制标签，截断风险写在注释里而不是藏着。
3. **输入顺序在门口丢弃。** `compileOntology` 与 `export*` 按 IRI 排序后遍历，`projectionsAgree` 直接断言「把文档倒过来，三份投影都不变」。

---

## 5. 全部 Ontology 相关能力（101 项）

按家族汇总（完整逐项表在 `cortex/docs/ONTOLOGY-KERNEL.md` 的 markers 区块内，由 `tools/ontology-independence.mjs --write` 生成）：

| 家族 | 项数 | 已交付 | 编号 | 这一族在验收上靠什么 |
|---|---:|---:|---|---|
| 本体学习 learning | 11 | **11** | O-01…O-10、O-90 | LLMs4OL 三任务 F1/SGS；封闭类型空间靠契约测试；候选区与断言图零交叉 |
| 本体推理 reasoning | 23 | **23** | O-11…O-24、O-91…O-99 | SHACL 1.0/1.2 两级符合性；OWL2-RL 覆盖算术；焦点计数反空过；多跳遍历受 domain/range 许可 |
| 统一语义内核 kernel | 10 | **10** | O-25…O-34 | 单一事件流、typed-at-write、双时态、索引与规范化；图投影丢弃重建签名相同 |
| 语义契约与投影 contract | 12 | 12 | O-35…O-44、O-89、O-100 | 往返确定性、指纹稳定、N-Triples 往返（RDF 1.1） |
| 审批 approval | 6 | **6** | O-45…O-50 | 状态机穷举、记录先行、撤回回切、法定人数与租约 |
| 合规 compliance | 5 | **5** | O-51…O-55 | 端口绑定校验、fail-closed、签名篡改拒绝、零探活 |
| 抽取后处理 extraction | 9 | **9** | O-56…O-64 | BC5CDR 三元组 P/R/F1；SPIRES 接地；引文可回指率 |
| 语义编译 compilation | 8 | **8** | O-65…O-72 | BIRD EX / Spider 2.0 SR；SQL AST 白名单零违规 |
| 进化治理 evolution | 8 | **8** | O-73…O-80 | 配对门控（McNemar + bootstrap）；锁定实体不可变；发布状态由日志重推 |
| 度量与验收 measurement | 9 | **9** | O-81…O-88、O-101 | 清单完整性与文档漂移、无存储验收、指纹、变异自检 |

合计 **101 项，已交付 101 项，已规格化 0 项**（§236.213 关掉最后四行）；其中条目声明里带 runner 级 benchmark 的仍是那批「要出分数得派发」的行，其余全部在本地纯函数即可判定。

缺口的形状曾经很不均匀：推理侧先到 22/23，学习侧长期停在 2/11，合规、抽取、编译、进化四族一度是 0。到 §236.213 为止十族全满，于是今天这句话可以改成：**本层既能消费本体，也能产生本体**——产生那一侧由 learning 的 11 行（语料、候选、类型、边、准入、候选区、对齐）撑起来，而审批与进化两族是它能安全落地的前置。

「已交付」的判据不是有代码，而是三条同时成立：有一个已发布的入口能到达（`cortex-core/ontology` 或 `cortex-memory` 的 gate）、有测试文件覆盖、有带阈值的验收条目。清单里每一行的 `surface` 字段就是那个入口。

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

1. **SHACL 分两级报，并且区分 1.0 与 1.2。** W3C 测试集文档明确 partial（只比 `sh:conforms`）与 full（规范化报告图同构）；工作组 2025-10 的注记提案进一步说「通过测试集 ≠ 完全符合规范」；测试集已推进到 SHACL 1.2 Core。因此 `O-11` 一行同时挂 `SHACL-1.0` 与 `SHACL-1.2`，且 1.2 的 note 直接写「1.0-only 的声明默认 stale」。
2. **OWL 2 RL 的分母是 78，不是实现长度。** Tables 4–9 共 78 条，其中 17 条结论为 `false`（不一致性演算）。当前实现 **78/78、17/17**，每条 false-headed 规则带一个见证。**前向链式推理推不出否定事实**，所以只统计产三元组规则的实现可以在报 100% 的同时发现不了一条矛盾——覆盖算术必须四元组。
3. **学习与对齐各归其位。** 学习 → LLMs4OL（Reuse 基线：Term-Typing F1 0.9200、Taxonomy F1 0.8540、SGS 0.8692；Flagship SGS 0.7416）；对齐 → OAEI（Conference 21 组参考对齐的 micro P/R/F1 **外加** consistency / conservativity 违规数）。这两条更正让「阈值」第一次真的能失败。

### 6.3 当前可复算的读数

`node tools/ontology-independence.mjs` 在 `cortex` 仓库根输出：

```
files: 11
observations: {"fingerprint":"4295219c…","shapes":2,"owlQuads":8,"shaclQuads":11,"rlDerived":8,"rlCoverage":"78/78"}
census: {"total":101,"shipped":56,"specified":45,"byFamily":{…},"byTier":{"offline":57,"runner":44},"benchmarked":48}
```

`--self-test` 输出：`6 mutations, all detected`。

读这一块要注意两件事：`files` 从 7 涨到 11 是模块变多，`byTier.runner` 从 33 涨到 44 是推理族补了九项 SHACL 组件；而 `rlDerived: 8` 是**这份观测夹具**上推出的三元组数，不是覆盖率——改夹具它就会变，`rlCoverage` 才是分母口径。

---

## 7. 缺口与推进计划

| 步骤 | 工作 | 依赖 | 验收门 | 预计耗时 | 预计成本 |
|---|---|---|---|---|---|
| **P0（首轮，已完成）** | 5 模块 + 90 项清单 + 4 项守卫检查 + 98 例测试 | — | 四维覆盖率 ≥95%/文件；6 变异全检出；文档表零漂移 | — | ¥0（无 LLM 调用） |
| **P1（已完成）** | W3C SHACL 1.0/1.2 Core 快照接入，partial 与 full 分栏 | P0 | **98/98** partial 与 full，快照 `f8f2489a46b1`，被阻断数一并打印 | — | ¥0 |
| **P2（已完成）** | RL 78 条全部落地，按表序，一条一测 | P0 | **78/78**、**17/17** 条 false-headed 各带见证，分母不变 | — | ¥0 |
| **P3（已完成）** | 审批链 `O-45`–`O-50` + `createOntologyGate(proposal)` | P0 | 未发布/已撤回的提案被拒；已发布的指纹与直接传文档相同 | — | ¥0 |
| **P3b（剩余）** | gate 以**可选**方式接入写路径，缺席时输出字节不变 | P3 | 非本体路径零 import；缺席态逐字节相等 | 1 轮 | ¥0 |
| **P3c（已完成）** | 演化即值：候选区、基线身份、块作用域、锁定不可变、草稿过期、确认、受治理读 + HMAC 证据（`O-09`/`O-10`/`O-51`–`O-55`/`O-74`/`O-76`/`O-77`/`O-79`） | P3 | 十条恒等式全绿；四个文件各自 100/100/100/100 | — | ¥0 |
| **P3d（已完成）** | 语义契约 `O-42`–`O-44` + 提案读取 `O-56`/`O-57`/`O-59` | P3 | 七条理由全可达；六类违规必带字段路径；七种修复全记账；三文件 100/100/100/100 | — | ¥0 |
| **P4** | LLMs4OL 评测夹具（Term Typing / Taxonomy / Blind 切分） | P1、DeepSeek 可用 | Reuse 赛道 F1 ≥ 0.9200 / 0.8540 | 2 轮 | ¥30–60/轮（每轮约 1 万术语 × 2 次调用，按 DeepSeek 现价估算） |
| **P5** | OAEI Conference 夹具（21 组 + 两条逻辑准则） | P4 | 逻辑准则违规 = 0；F1 不作超越承诺 | 1–2 轮 | ¥10–20/轮 |

P1–P3 可以并行（互不依赖 P0 之外的产物），P4 依赖 P1 的 runner 基础设施，P5 依赖 P4 的模型接线。**P4/P5 的成本下限由 token 计价决定，上限由「同一测试集反复调参」的次数决定**——因此这两步都必须保留留出集，并按 §6.1 的统计口径报差值，否则成本会变成没有尽头的调参预算。

---

## 8. 产品成熟度与可发布信号

| 维度 | 当前 | 判据 |
|---|---|---|
| 本体层可被用户使用 | **是** | `@agentix-e/cortex-core/ontology` 子路径 + `createOntologyGate`（文档或已发布提案）可用 |
| 本体层 API 稳定性 | **草案** | 尚无 `1.0` 语义承诺；子路径新增，未进入 semver 稳定面 |
| 无 DB 可用性 | **已证明** | 三条独立性检查 + 无存储端到端运行 |
| 验收完备度 | **已证明（推理侧）** | SHACL 1.0 Core **98/98** partial 与 full（快照 `f8f2489a46b1`）；OWL 2 RL **78/78**、**17/17** |
| 能力覆盖率 | **101/101 = 100%** | 清单里 `shipped` 计数 |
| 可发布 | **是（门槛已过）** | 触发条件：`shipped / total ≥ 80%` 且非本体路径保持零 import；当前 **101/101 = 100%**，`reverse = 0`、`closure = 0`、`specified = 0`。四行在 §236.213 关闭：learning 2（`O-07`/`O-08`，对齐候选区 + 两条逻辑准则）、kernel 1（`O-30` 投影重建）、reasoning 1（`O-24` 类型化多跳）；十族全满。注意这里说的「可发布」是**本体层**的门槛，不是产品整体：产品侧仍缺两个榜单分数与浏览器轴端到端验收（见 §236.213 第四、五节） |

**可发布信号**：当 P1、P2、P3 三门的产物同时绿，且 `census.shipped / census.total ≥ 0.8`、`reverse = 0`、`closure = 0` 时，本体层可以随下一个 minor 版本发布，并在 README 中声明「SHACL Core 子集 + OWL 2 RL 子集，附覆盖算术」——**声明里必须带分母**。

---

## 9. 与 SOTA 的关系

本体层不是 Cortex 冲击 SOTA 的主战场（主战场在 LongMemEval 的准确率与成本），但它决定了两件事：

1. **可审计性**：一条事实为什么被拒，现在是一个封闭理由码 + 一条结构化结果，而不是一句日志。
2. **可迁移性**：用户的模型能导出成 OWL/SHACL/JSON-LD，字节确定——这意味着他们不会被锁在 Cortex 里。

在这条线上，Cortex 的定位不是「比 ontobricks 更全」，而是「比任何一个竞品都更容易被验收」：十七个模块一条钉死的本地边、八种变异自证的检查、101 项能力逐项带阈值。**这不是 SOTA 宣称，这是 SOTA 的前提**——没有可验收的基线，任何「超越」都只能是叙事。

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
2. **OAEI 数据集未接入（P1）**——`O-07`/`O-08` 有可数判据（cross-over = 0、violations = 0、保守性
   报告），但没有 OAEI 榜单分数；那一半是 harness 工作。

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
