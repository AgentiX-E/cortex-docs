# TencentDB-Agent-Memory 借鉴计划：补契约、接产品面、不引 Skills

> 状态：**T0（分词契约）、T1（隔离契约）、T3（资产发现）已实现并通过门禁（2026-12-24）；T2 部分实现（记录契约 + 抽取式 L2 + 隔离作用域 + 摘要存储面 + 稳定前缀分区原语，均 0 CNY）**；T4 仍为计划。立项 2026-12-24。
> 依据：外部研究报告《Cortex 复刻与超越 TencentDB-Agent-Memory》（附件，2026-12-24）+ `Tencent/TencentDB-Agent-Memory`
> 源码（HEAD `8dd01fe`）+ `AgentiX-E/cortex` 远端 `57d907be` + 本仓离线复验实验（**0 次模型调用、0 CNY**）。
> 复验脚本与读数：`evidence/tokenizer/`（`README.md` 与 `results.json`）。
> 纪律：与 `03` 同一套——**没有指标的功能不立项；没有消融的机制不算贡献；没有预注册的实验不算证据**。

---

## 0. 结论先行

1. **该复刻的是契约层，不是产品外壳**：多语分词写/查对齐、稳定/动态 prompt 分区与缓存计价、
   召回预算/超时/结构化错误、三维租户隔离 + ACL、知识资产按需工具发现、生成溯源。
   **不复刻 Skills 实体**（版本、资源目录、权限、迁移、导出、治理 UI）；只把"域边界 + 拒绝即数据"
   当纯函数契约——它在 `cortex-ai/src/agent/domain-tools.ts` 里已经存在。
2. **分词是前置依赖，不是锦上添花**。本仓复验确认：`contentTerms('用户五月去日本旅行，偏好TypeScript')`
   只得 `['typescript']`；120 条纯中文语料上 `SearchIndex` 词法通道 **R@1 = 0.0083（1/120）**，
   `planEvidenceRoom` 对 120 个中文问题 **120/120 `unsignalled`**——自适应预算机制在中文上完全不可达。
3. **对报告的一处设计修正**：不必把原生 `jieba` 设为硬依赖。纯 JS 的 `Intl.Segmenter('zh', {granularity:'word'})`
   在本仓合成集上与 jieba 读数相同（中文 R@1 1.000、双语 R@1/R@10/MRR 1.000），且在 4 条纯英文串上
   与现状 `[a-z0-9]+` 分词逐 token 等价（4/4）。代价是 ICU 版本差异会改变切词——**必须**把 tokenizer
   身份与版本写进 artifact，并保留一个确定性码点回退（见 §3.2）。这保住了 `cortex-core` 的零 I/O 与
   浏览器可用承诺（对照：`02` §5.6.1 的已知限制行"非拉丁文字整段丢弃 → 多语言分词另立注册"）。
4. **报告的"反超"是方向性证据，不是结论**：其留出集 n=72，校准臂 vs 复刻臂 McNemar `p = 0.25`、
   最优工作点 `p = 0.5`（报告自己已如实写明）。按本仓标准，它只能叫**待预注册的前沿假设**；
   要宣称超越，须按 `acceptance.ts` 的口径做 500 题 × 4 次配对实验。
5. **优先级遵守"产品成熟度 → 发布 → SOTA 最后"**：T0（分词契约）、T1（隔离/ACL 纯契约）为 **0 CNY**
   的纯产品面工作，先做；T2（L0–L3 分层）与 T3（资产工具）先写预登记、估清 LLM 抽取成本再动钱；
   任何付费派发仍须先报预估与硬上限。
6. **本轮不做**：不发布 npm；不派发新跑批；不修改 `acceptance.ts` 读数；不新增"未测量即声明"的判据。
   已查两仓 issues/PR 与 Dependabot/code-scanning：**open issues 0、open PR 0、alerts 0**。

---

## 1. 本仓独立复验（不照抄报告数字）

### 1.1 方法

- 语料由 `evidence/tokenizer/exp_tokenizer.py` 确定性生成（seed `20261224`），无 LLM、无网络。
- 被测函数是 `cortex-memory/dist` 的**真实实现**：`contentTerms` / `lexicalRelevance`（权重 0.85 覆盖 + 0.15 相邻序）、
  `planEvidenceRoom`、`SearchIndex`（词法通道）。原型臂另用同算法镜像与 `Intl.Segmenter`，明确标注为"未落仓原型"。
- 对照 tokenizer 三臂：cortex 现状 `[a-z0-9]+`、Python `jieba.cut_for_search`、`Intl.Segmenter`。

### 1.2 读数（`evidence/tokenizer/results.json`）

| 实验 | 现状 | 切词后（jieba / Segmenter） | 读法 |
| --- | --- | --- | --- |
| `contentTerms('用户五月去日本旅行，偏好TypeScript')` | `['typescript']` | 7 个词（用户/五月/日本/旅行/偏好/typescript…） | 中文内容词为一个都没有 |
| 120 题纯中文 R@1 / R@10 / MRR | 0.0083 / 0.0833 / 0.0447 | 1.000 / 1.000 / 1.000 | 天花板型语料；机制校准 |
| 120 题零信号查询数 | 120 / 120 | 0 | 全部中文查询无信号 |
| 156 题双语 R@1 / R@10 / MRR | 0.6154 / 0.6154 / 0.6185 | 1.000 / 1.000 / 1.000 | 现状中文 0/60；英文 96/96 不动 |
| `SearchIndex` 中文 R@1 / 零信号 | 0.0083 / 120 | — | census `terms=110`（全是数字），中文 0 个 |
| `planEvidenceRoom` 中文 120 题（6 候选） | `unsignalled` 120 | 镜像 `identity` 120 | 真实函数完全失活 |
| `planEvidenceRoom` 中文 120 题（8 候选，金+7 干扰） | `unsignalled` 120 | 镜像 `capped` 100 / `identity` 20 | 切词后规划器开始动作 |
| `planEvidenceRoom` 双语 156 题（现状） | `capped` 96（英文）+ `unsignalled` 60（中文） | — | 失活集合恰好等于中文 60 题 |
| 英文等价探针（4 串含 `alice's`、数字、连字符） | 基准 | 混合切词器 4/4 逐 token 相等 | 英文既有读数不受影响的前提 |

### 1.3 与报告的差异与共同边界

- **数字量级**：报告用 520 轮长对话与模板语料（交付率 0.250→0.927、计费 7556→212 token），
  本仓复验只测"分词 → 召回/规划可达"，不重跑 L0–L3 与隔离实验；两组数不可混引。
- **设计修正**：报告主张"复刻 jieba + 三后端统一 tokens"；本仓采用"Tokenizer 接口 + ICU 词级切分 +
  确定性回退"，把原生依赖降级为可选增强，理由是 `cortex-core` 承诺浏览器可用且零原生依赖。
- **共同的诚实边界**：都是合成语料、无 LLM 抽取；报告自己的 E2 未计 L1/L2/L3 抽取的 LLM 成本与延迟，
  其"−97.2% token"不能读成端到端成本（报告 §7.4 已声明）。

---

## 2. 与仓库现状的逐项对照

| 报告主张 | 本仓现状（已复核） | 处置 |
| --- | --- | --- |
| 中文/多语分词契约 | `relevance.ts` 只切 `[a-z0-9]+`；`02` §5.6.1 已登记"多语言分词另立注册" | **T0，前置，0 CNY** |
| 稳定/动态 prompt 分区 + 缓存 | 无稳定块/动态块的分区参数；`rooms.ts` 房表按路由固定；缓存命中率靠"同提示词重复" | T2 设计与预登记后再动 |
| 召回预算/超时/结构化错误 | `planEvidenceRoom` 有字符预算；无 `Promise.race` 超时契约与 `RecallError` 同形错误 | T2 契约，先纯函数 |
| 三维隔离（user/agent/session）+ ACL | `cortex-storage` 无 tenant 字段、无下推过滤；`02` §2.1 `Storage` 契约不带 scope | **T1，纯契约，0 CNY** |
| `runDomainTools` 与拒绝即数据 | 已存在（`cortex-ai/src/agent/domain-tools.ts`，`runDomainTools`）；无 Wiki/CodeGraph 资产层与发现接口 | T3：只接资产发现，不建 Skill |
| Skills 实体 | 无 Skill 概念（`grep` 只命中无关词） | **明确不引入** |
| `scoreThreshold=0.3` 常数 | Cortex 不用该常数；有 `fitAbstentionCalibrator` + `decideRetrievalCalibrated`（`cortex-core/src/value/calibration.ts`） | 承接"可调工作点"，不抄常数 |
| 固定字符房 | `REGISTERED_ROOMS`：24,000 ×5、`multi-session` 48,460；`planEvidenceRoom` 已实现问题级规划 | 不回到 route 固定值 |
| RRF k=60 | `SearchIndex` 与仪器同为 `DEFAULT_RRF_K=60`；报告称 200 例实现等价 | 不复刻，保持单一实现 |
| 可擦除性/双时态/本体/TD(λ) | Cortex 已具备（多数库/未接线）；对方没有 | **保留为反超弹药** |
| 生成溯源/可观测/配额 | `cortex-eval` artifact/census 强，产品侧埋点契约弱 | T4 契约 |

与验收矩阵（`acceptance.ts`）相关的当前读数：`S11`（无排序裸装）**39.6%** vs 88%、`S14`（纯词法索引）
**85.8%** vs 88%、`C1` **7,326** vs ≤6,000、`S15` **91.6%**（24,000 房间）、`C3` **`unrun`**（冷缓存配对不可构造）。
这些行的 `onMiss` 与 `dataset` 都不因本计划改写；新机制若有效，走新预登记与新读数。

---

## 3. 分阶段计划 T0–T4

### 3.1 T0 — Tokenizer 契约（前置，0 CNY）

**目标**：让"问题词元"不再随文字系统消失，同时保证英文既有读数一字不变。

- 新增纯函数契约（建议落 `cortex-core` 的 `text/` 或 `tokenize/` 组，零 I/O）：
  `Tokenizer { id, version, terms(text), tokens(text) }`，`tokens` 返回带字符位置（给 `excerpt.ts` 窗口与
  `contentTokens` 偏移）的结果；`id` 形如 `cjk-icu:<icuVersion>` / `cjk-bigram:v1` / `latin-regex:v1`。
- **默认行为**：ASCII/Latin 段仍走既有 `[a-z0-9]+`（含停用词与长度规则），CJK 段走词级切分；
  这是**附加**而非替换，故所有英文 artifact 的 token 序列不变（`english_parity.mjs` 4/4 的门要扩成仓内单测与语料门）。
- **确定性**：`Intl.Segmenter` 依赖 ICU 版本 → artifact 必记 `tokenizerId` 与 `degraded` 状态；
  无 `Intl.Segmenter` 运行时退到确定性大二元组（或字符 unigram）并记 `degraded: true`，绝不静默。
- **接线点**（全部经同一契约，禁止第二套切词）：`relevance.ts` 的 `contentTerms/contentTokens`、
  `excerpt.ts` 偏移窗口、`retrieval/search-index.ts` 的 postings 与 `idf` 权重、`width.ts` 的规划器。
- **验收门（先写测再实现）**：
  1. 中文天花板 R@1 ≥ 0.99（合成集复现 1.000）；零信号中文查询 = 0；
  2. 英文对照：语料/夹具上 token 序列逐项相等，`promptDigest` 不变；
  3. `planEvidenceRoom` 中文 `unsignalled` 从 120/120 降到 < 5%；
  4. 降级路径可测且显式（`Intl.Segmenter` 被隐藏时 `degraded: true`、不静默劣化）；
  5. 覆盖率四维 ≥ 95%（按仓规），无 `v8 ignore`、无 mock。

**边界**：T0 只改 tokenizer 与它的消费者，不改 prompt、不改 reader、不派发。

### 3.2 T1 — 三维隔离与 ACL 契约（纯函数 + 存储下推，0 CNY）

- `cortex-core` 新增纯类型与纯函数：`IsolationContext {teamId?, userId, agentId, sessionId, taskId?}`、
  `IsolationFilter`、`assertIsolation`（空字段拒绝）、`rowMatchesIsolation`（读后二次校验）、
  `buildIsolationWhere`（SQL 下推）。
- `cortex-storage` 在 SQLite/PG 适配器把 filter 下推；向量/内存后端着 `rowMatchesIsolation` 安全网。
- 验收门（属性测试）：泄漏率 0（跨 tenant 不可见）、非法范围召回 0、合法范围召回不降、无 tenant 的旧数据显式
  `legacy` 标记而非静默放行；`Storage` 既有调用兼容（新增字段可选，默认关闭）。
- 预登记：`PREREGISTRATION-TENANCY-ISOLATION.md`（若后续上真实语料读数）。在未读之前不写入 `acceptance.ts`。

### 3.3 T2 — L0–L3 分层与 prompt 分区（先设计 + 预登记，后付费）

- **复用而非另起**：L0 = 现有 turns/corpus；L1 原子 = 现有 `extraction`/巩固管线的产物；L2 场景 = session 级摘要；
  L3 persona = 长期画像。不得再造一套 corpus 抽象。
- **prompt 分区**：稳定块（persona/nav/guide）与动态块（L1）分开注入；缓存读价作为**显式参数**
  （报告 E5：读价 0.05→1.0 时计费 199.5→385.7 token，收益依赖 provider 定价，不能硬编码）。
- **预算/超时/错误**：召回超时用可测的 deadline（与 `SpendCap`/现有 deadline fetch 同风格），返回
  `RecallError` 同形状的结构化错误；不阻塞会话。
- **裁决不抄常数**：拒答/截断阈值接 `fitAbstentionCalibrator` / `decideRetrievalCalibrated`，
  宽度接 `planEvidenceRoom`；不得写死 `scoreThreshold = 0.3`。
- **成本与延迟**：L1/L2/L3 需要 LLM 抽取——报告未计此成本。任何派发前必须给出调用数、token 上界、
  CNY 上限与缓存命中假设；无预算不派发。
- **验收门**：证据交付率、平均计费 token、缓存命中、P99 与结构化错误率；口径与 `S*`/`C*` 行一致，
  先离线读数、再预注册配对派发（500×4 或按功效计算的最小样本）。

### 3.4 T3 — 知识资产按需发现（不建 Skills）

- 以 `runDomainTools` 为运行时：发布域 → `resolve` 二次校验 → 参数 schema → 拒绝作为 observation 回喂。
- 新增的只是**资产发现契约**（哪些域/文档/图谱可用、如何按需列目录与调用），不引入版本化资源实体、
  权限表、迁移与导出 UI。缓存复用交给 `rooms.ts` / `width.ts`，不建 SkillManifest。
- 验收门：未发布域 100% 拦截且 0 模型调用；域内越界 100% 作为 observation；任务侧 token 与调用次数上界。

### 3.5 T4 — 横切：可擦除性、溯源、可观测、配额

- **擦除先于分层**：任何新增 L1/L2/L3 派生副本与资产索引，必须登记进同一 `DisclosureSession` 协议
  （8 个表面含 embedding cache/transcript）；否则会把现有零残留能力倒退。
- 生成溯源：记录 prompt id/版本/哈希与 tokenizer id，不存正文快照；OTel/配额先做契约与最小埋点。
- 浏览器轴：T0 的 `Intl.Segmenter`/回退与 T1 的纯函数必须先通过 entry-guard / browser guards。

---

## 4. 预注册与验收矩阵的接入方式

1. **新判据先写在预登记里，再进 `acceptance.ts`**：建议编号 `Z1`（多语词法可达，离线）、`Z2`（英文不变性）、
   `Z3`（隔离零泄漏）、`Z4`（分层交付与成本）、`Z5`（资产按需 token）。在取得读数前不写成 `pass/fail`。
2. **现有行不动**：`S11` / `S14` / `C1` / `C3` 的读数与 `onMiss` 保持；T0 若被证明改变 `S14` 词法臂，
   走新预登记重测（旧行只增不改写口径）。
3. **付费门槛**：按 `03` §8 的预注册纪律；任何 dispatch 前报"预估 CNY、硬上限、分片预算份额"；
   触及上限中止，不自动重派（P1 的 429 教训 `§236.335`）。
4. **报告 E7 的"+4.17pp"** 不进矩阵：其 `p=0.25`，按本仓规则只是假设，注释写进对应预登记即可。

---

## 5. 不做清单（明确拒绝）

| 项 | 为什么不做 |
| --- | --- |
| Skills 资产实体（版本/资源/权限/迁移/导出/治理 UI） | 报告 E4 因子分解：正确性全部来自"边界 + refusal-as-data"（p=4.9e-4），实体仅再省 51.7 token；且引入 I/O 与状态，破坏 `cortex-core` 零 I/O/浏览器承诺 |
| 服务化外壳（Proxy/Panel/9 类适配器/MongoDB 后端）塞进核心库 | 属独立包形态；核心库只留契约 |
| 照抄 `scoreThreshold=0.3` | 常数应被校准器与问题级预算取代 |
| 照抄 route 级固定字符房 | 与 `width.ts` 的问题级规划方向相反 |
| 以"报告已测"为依据改默认值 | 合成语料不等于 LongMemEval；须本仓预注册与配对读数 |

---

## 6. 风险与停止规则

| 风险 | 缓解 |
| --- | --- |
| ICU 版本导致切词漂移、破坏字节级可复现 | artifact 记 `tokenizerId/version`；默认要有确定性回退；跨引擎差分 census |
| 中文切词改变英文/既有 artifact 的 token 数 | ASCII 段保持 `[a-z0-9]+`；英文等价门 + `promptDigest` 不变作为硬门 |
| CJK 一元/二元词元膨胀 postings 与内存 | 词长/停用词门；只在 CJK 段启用；基准上测 `terms` 计数与耗时 |
| 分层抽取的 LLM 成本被低估 | 先离线/小样本估上界；无预算不派发；SpendCap 复用 |
| 新判据变装饰 | 每条新判据带 `onMiss` 与 `kind`；未读不写 pass |
| 方向性读数被当结论 | 对照报告 E7 的 `p=0.25`，按本仓噪声底与功效门槛执行 |

---

## 7. 本计划与既有文档的接线

- `02-technical-design.md` §5.6.1 已知限制表：把"多语言分词另立注册"改为指向本文 T0。
- `02-technical-design.md` §13 已知债务：新增"无多语分词/无租户契约"两项与严重度。
- `03-execution-plan.md`：追加本轮更新记录（顺序、门槛、成本）。
- `07-sota-v4-review-and-plan.md`：追加 T 系列与对 `S11`/`S14` 的差异化解释。
- `04-execution-tracking-report.md`：追加 §236.346 记录六问。
- `evidence/tokenizer/`：复验脚本与读数；`evidence/README.md` 增一行索引。

---

## 8. 本轮（计划轮）没有做的事

- 没有改 `cortex` 任何一行代码；没有派发任何付费调用；没有改 `acceptance.ts` 读数；没有改既有 artifact。
- 没有宣称任何 SOTA；本计划里的合成语料数字只用于证明"机制是否可达"，对外读数仍以 `acceptance-check`
  与 500×4 预注册实验为准。

---

## 8. 实施记录（2026-12-24，0 CNY）

### 8.1 T0 — Tokenizer 契约（已实现）

- **代码**：`cortex/packages/cortex-core/src/text/tokenizer.ts`（`createTokenizer` + `Tokenizer`/`TokenizerToken`），
  经 `cortex-core` 根导出；`cortex/packages/cortex-memory/src/relevance.ts` 的 `contentTokens` 改为唯一消费者，
  `contentTerms`、`search-index.ts`、`excerpt.ts`、`width.ts`、`resolution.ts` 全部经同一契约读取。
- **规则**：Latin 段保持 `[a-z0-9]+` 旧规则（无 `u` 标志，逐 token 与旧实现相等）；CJK 段（BMP 三块 + 扩展
  `U+20000–2FA1F`）走 `Intl.Segmenter('zh', { granularity: 'word' })` 词级切分；无 `Intl.Segmenter` 或构造抛错时
  退到确定性码点 bigram（单字符保持 unigram），并置 `degraded: true`、`id: 'cjk-bigram'`、`version: 'v1'`；
  ICU 路径 `id: 'cjk-icu'`、`version: 'icu-<8 hex>'`（固定探针切分结果的 FNV-1a 指纹）。
- **停用词**：Latin 仍用原 `STOPWORDS` + `length>=2`；CJK 新增小字面表 `CJK_STOPWORDS`（的/了/在/是/我/你/他/她/它/们/
  这/那/吗/呢/吧/啊/呀/哦/嗯/和/与/及/或/而/但/把/被/让/给/从/向/对/于/为/以/之/其/所/者/就/也/都/不/没/有/去/来/到/
  得/着/过/个 + 合并形式 是在/我的/你的/他的/她的/它的/我们/你们/他们/她们/它们/咱们）；CJK 单字不在表内即保留
  （`猫` 是词，`s` 不是）；CJK 不做英文词干化。
- **复验（真实 `cortex-memory/dist`，同语料同种子，`evidence/tokenizer/after_t0.json`）**：
  `contentTerms('用户五月去日本旅行，偏好TypeScript')` 由 `['typescript']` → `['用户','五月','日本','旅行','偏好','typescript']`；
  中文词法 R@1 0.0083→**1.000**、零信号 120→**0**；中文 `SearchIndex` R@1 0.0083→**1.000**、census terms 110→**167**；
  双语 156 题词法 R@1 0.6154→**1.000**、MRR 0.6185→**1.000**；`planEvidenceRoom`（8 候选）`unsignalled` 120→**`capped` 120**；
  英文 4 串委托等价 + 语料逐 token 相等。
- **测试**：`cortex-core/src/__tests__/text-tokenizer.test.ts` 13；`cortex-memory/src/__tests__/relevance-cjk.test.ts` 9；
  `cortex-core` 覆盖率报告 `text/tokenizer.ts` 59/59 stmts、19/19 branches；`cortex-memory/src/relevance.ts` 49/49、29/29。
- **文档**：`cortex/docs/DESIGN-TOKENIZER-CONTRACT.md`、`cortex/docs/USER-MANUAL.md` §6.10.1。

### 8.2 T1 — 隔离/ACL 契约（已实现）

- **代码**：`cortex/packages/cortex-core/src/protocol/isolation.ts`（`IsolationContext`/`IsolationFilter`/`IsolationError`/
  `assertIsolation`/`assertIsolationFilter`/`rowMatchesIsolation`/`buildIsolationWhere`）；`PutOptions.scope`、
  `QueryPredicate.isolation` + `includeLegacy`（可选，默认关闭，旧调用不变）。
- **后端**：`MemoryStorage`（行内 scope + `rowMatchesIsolation`）、`SqlStorage`（`kv` 五列 `scope_team/user/agent/session/task`、
  `KV_PUT` 10 参数、`buildIsolationWhere` 下推 + `selectPage` 二次校验；打开旧库时 `PRAGMA table_info` + `ALTER TABLE`
  补列，旧行读作 legacy）、`PgStorage`（五列 + `scopeOfRow`/`rowMatchesIsolation`，`ensurePgSchema` 用
  `ADD COLUMN IF NOT EXISTS`）、`IdbStorage`（记录五列 + `selectPage`）。`IsolationError` 由
  `cortex-storage/src/storage/errors.ts` 同处再导出。
- **验收**：`cortex-core/src/__tests__/isolation.test.ts` 17（含 fast-check 属性测试）；`cortex-storage/src/__tests__/isolation-parity.test.ts`
  7（四后端：匹配/仅本范围、legacy 默认隐藏与 `includeLegacy`、与 tags/prefix 组合、重写改 scope、非法 scope/filter 拒绝、
  事务内写入、旧表迁移读作 legacy）；`sql.test.ts` 新增 12 条。四后端 194 tests 全过；storage 10 文件四维 **100%**。
- **文档**：`cortex/docs/DESIGN-TENANCY-ISOLATION.md`、`cortex/docs/USER-MANUAL.md` §5.4。

### 8.3 门禁与范围

- `cortex-core` 111 文件四维 ≥95（99.68/98.98/99.93/99.91）；`cortex-storage` 10 文件 100/100/100/100；
  `cortex-memory` 59 文件四维 ≥95（99.81/99.56/99.89/99.86）；`export-census --check` 无新 orphan（基线 totals 2577→2589）；
  `cortex` 侧文档均为英文外部设计/手册。
- **未做**：T2（分层/分区/超时/预登记）、T3（资产发现）、T4（擦除贯穿/可观测）；非 CJK 非拉丁文字分词；
  `acceptance.ts` 既有行与读数未改；本轮 **0 CNY**（V2 `51498913341` 仍在途，未结算）。

## 9. 实施记录（2026-12-24，T2 设计落盘，0 CNY）

### 9.1 T2 — 分层上下文与 prompt 分区（仅设计）

- **外部设计**：`cortex/docs/DESIGN-LAYERED-MEMORY.md`（英文）。L0 = 现有 `AdmittedTurn`；L1 = 现有抽取
  `Atom`（`ExtractionPipeline`，按措辞 + prompt 版本记忆）；L2 = 会话摘要（唯一新记录，注入 `summarize`，
  按 `(sessionId, promptVersion)` 记忆）；L3 = 从已声明 kind 的 L1 原子确定性 fold 的 profile。L2/L3 只存
  来源 turn id，不存原文副本；构造时无 provenance 一律拒绝。
- **prompt 分区**：只有 opt-in 分区臂把稳定块（persona / 场景导航 / instructions）放到动态块（证据/atoms +
  问题）之前；缺省 `buildPrompt` 字节不变（legacy 门）。稳定块 digest 与整 prompt digest 同报。
- **缓存计价**：命中/未命中/输出三段费率全部取调用方 `SpendRates`（`cacheHitCnyPerMillion` /
  `cacheMissCnyPerMillion` / `outputCnyPerMillion`），不写死命中率；`SpendCap` 已有两档 prompt 费率。
- **超时与错误**：`LayerDeadline` 接 `AbortSignal.timeout`（与 `retry.ts` 每尝试 deadline 同形）；
  超时/预算/供应商/拒绝返回结构化 `LayerError { kind, layer, retryable, detail }`，不向会话抛出。
- **擦除与隔离**：每个派生记录登记 `DisclosureSession` 表面并携带 `IsolationContext`；`forget()` 后
  `held()` 必须为 0；不满足三性质不得接入 prompt。
- **不做**：不建第二 corpus/store；不默认重排 legacy prompt；不写死 `0.3` 阈值（接 `fitAbstentionCalibrator` /
  `decideRetrievalCalibrated`）与房间（接 `planEvidenceRoom`）；L3 不引入合成模型。

### 9.2 成本上界（本仓数据集实测，非 API 读数）

- 对本地 LongMemEval-S 数据集统计：500 题共 **23,867** 个会话实例（**19,195** 个不同 session id）、
  **246,750** 轮、**244.6M** 字符；单会话均 10,251 字符、单轮均 991 字符。
- 若对每个会话生成 L2 摘要：约 2,560 prompt token/会话 + 200 completion token，按 V2 费率
  （4/16 CNY/M）约 **0.0146 CNY/会话**，全量约 **350 CNY**，且首次无缓存命中。这一笔在任何问题被读之前
  就要付，超过 P1 整次预算；因此在"只摘要检索触及的会话"或"明确按该规模批准预算"二者测清之前，
  **不派发 T2**。该算术来自本地数据文件与 4 字符/token 近似，不是 API 计数。
- 预登记（`Z4`）待预算方案确定后写入；`Z5` 随 T3 一并。

### 9.3 打包与浏览器路径修复（T1 的实测缺陷）

- `cortex-storage` 的浏览器页以原生 ESM 加载 `dist/browser/*.js`；T1 后该图经 `cortex-core` 根 barrel 触达
  `math/ot.ts` → `ml-matrix`，页面 `window.__ready` 永不置真，浏览器套件与 Firefox 套件均报
  `the page never became ready`（空 body）。
- 修复：新增依赖为零的 `@agentix-e/cortex-core/isolation` 子路径（esbuild 浏览器产物 694 B gzip），
  storage 的隔离导入改走该子路径；`page.html` 增 import map，测试静态服务挂载 `/core/` 到 core `dist/`。
- 同时修复：`manual-run.json` 的 `fenceLine` 1623→1635（新增手册节导致行号平移，示例正文与 sha256 未变）；
  bundle 守卫基线按能力新增重录（`./sqlite` 7,115→7,954、`./opfs` 5,027→5,968、`./pg` 1,196→1,947、
  `./idb` 1,349→1,953、`./memory` 999→1,457、core 根 60,457→62,021 与新子路径 694，理由写入
  `tools/bundle-guard.mjs` 头注）；`pnpm ledger:write` 重渲染模块普查（166→168 reached，132→134 unnamed）。
- 本地复验：storage 15 文件 195 tests 全过；浏览器探针 Chromium 24/24、bundle 探针 4/4；
  `test_bundle_guard.py` + `test_manual_browser_probe.py` 15 passed；`bundle-guard` 两包 PASS；
  `export-census --check` 无新 orphan；`Verify` run `51531132438`（head `2fdf0d30`）四 job 全绿。

### 9.4 V2 `51498913341` 终态（与本计划的预算纪律相关）

V2 因分片上限（份额表来自 run `51354405144`）在 shard 3/5/6/7 的 run=3 被 `SpendCapExceededError` 中止，
4 片成功合计 201.907181 CNY、全局余量 18.092819 CNY 不可跨片使用；合并拒绝、compare 跳过，无可采纳读数，
P1 不改（详见 `04` §236.349 与 `evidence/longmemeval/provider-portability-v2.json`）。它再次印证本计划 §6 的
规则：任何分片预算必须先于派发定好且对 reasoning 输出方差留足余量；T2 的 ~350 CNY L2 上界与任何后续 P1
重派都必须单独报批。

### 9.5 T3 已实现（2026-12-24，0 CNY）

- **代码**：`cortex/packages/cortex-ai/src/agent/asset-directory.ts` 新增 `planAssetDirectory(surface, { chars })`，
  返回冻结的 `{ text, entries, omittedDomains, omittedTools }`：按域名字典序渲染
  `domain: description [tools: a, b]`（空描述渲染为 `domain [tools: …]`）；首条放不下的行按剩余预算裁剪工具列表并以
  `…` 标注，未打印工具计入 `omittedTools`、无行域计入 `omittedDomains`（`entries` 保留该域完整工具表）；
  `surface.list` 拒绝的域只计入 `omittedDomains`；`chars` 必须为非负整数。
- **接线**：`ToolRunOptions` 新增可选 `directoryChars` 与 `surface.domains?`，`runDomainTools` 在
  头部与 `TASK:` 之间打印 `PUBLISHED DOMAINS:` 块，并计入 `promptChars` / `budgetChars`；缺省不加任何字节
  （默认 prompt 字节不变）；`directoryChars` 无 `surface.domains` 或非正整数即拒绝；未知域仍 0 调用。
- **导出**：`@agentix-e/cortex-ai/agent` 导出 `planAssetDirectory` 与 `AssetDirectory` /
  `AssetDirectoryOptions` / `AssetDirectorySurface`；`export-census --check` 无新 orphan。
- **文档**：`cortex/docs/DESIGN-ASSET-DISCOVERY.md` 改为实现态（合同、裁剪与计数、门禁、未决项）；
  `USER-MANUAL.md` §6.14.3 增可编译示例（`manual:check` 81 例）；README 索引与能力台账同步
  （模块普查 168→169 reached / 134→135 unnamed）。
- **验证**：`asset-directory.test.ts` 12、`domain-tools.test.ts` 22、cortex-ai 509 tests 全过；
  `asset-directory.ts` 覆盖率 100/100/100/100；`manual:check`、`docs:crosscheck`（82/83）、
  `prereg-status`（28 closed）通过。仍**无付费读数**，`Z5` 未派发。

### 9.6 L2 成本口径（回答"用什么模型、为何 ~350 CNY"）

L2 不绑定模型：它由宿主注入的 `summarize` 产生。§9.2 的 **350 CNY** 采用 V2 编排的供应商 Zhipu
`glm-4.6`（4 CNY/M miss prompt、16 CNY/M completion；C3 的 `deepseek-chat` 为 2/3）：23,867 会话实例 ×
（≈2,860 prompt token × 4 + 200 completion × 16）/1e6 = **349.4 CNY**；按不同 session id（19,195）为 281.0。
贵在三点：全量在任一问题之前付费、会话互不相同无缓存命中、200 token 输出按 16 CNY/M 计。更省的形状（均未测、未派发）：
仅摘要检索触达的会话 `500·k·0.01464 ≈ 7.3·k` CNY（k=3 ≈ 22、k=5 ≈ 37，去重再降约 20%）；全量换 DeepSeek 费率 ≈ 150.8；
确定性抽取或本地模型 0 API 成本。已在 `cortex/docs/DESIGN-LAYERED-MEMORY.md` §7.2 记录。

### 9.7 V2 不重派、L2 用 DeepSeek 的计价与抽取式 L2 实现（2026-12-24，0 CNY）

- **账与授权**：P2 预算（A 包 V2 预期 ¥188/上限 ¥220、B ¥18/¥40、C ¥36/¥80、总上限 ¥340）经用户 10:56
  回复「可以，就按这个预算方案开始做」批准。A 实付 **¥201.907181**（≤220，超预期 ¥13.9；4/8 片因分片
  上限失败、全局余量 ¥18.09 不可转移、merge 拒绝）；B（C3 冷缓存）¥10.651；C 未派发；合计 P2 ¥212.558，
  累计 **¥867.813085**。**决定：V2 不重派，P1 冻结不再花钱**；重派须单独点名、先报硬上限。
- **L2 换 DeepSeek**：L2 由宿主注入 `summarize`，不绑模型。`deepseek-chat` 0.2/2/3 CNY/M：全量 23,867 会话
  ¥150.84、去重 19,195 为 ¥121.31、lazy `500·k·0.00632 = 3.16·k`（k=3 ¥9.5、k=5 ¥15.8）、确定性抽取/本地 ¥0。
  单条成本 90% 在输入（0.00572 vs 0.00060），缩输出无用，缩输入或减少会话才省；全量 ingest 形状继续拒绝。
- **本轮实现（¥0）**：`cortex/packages/cortex-memory/src/layers.ts` —— `DerivedRecord`/`SessionSummary`/
  `LayerError`/`LayerFailure` 契约、`extractiveSessionSummary`（无模型、确定性、按声明字符上限截断、provenance
  恰为打印的 turns）、`createLazySessionSummaries`（`(sessionId, promptVersion)` memo、并发单飞、失败不缓存、
  校验 key/版本/provenance/文本、`erase(sessionId)`）；`layers.test.ts` 24 tests，新文件 100/100/100/100。
- **未做**：prompt 分区、擦除表面与 isolation、模型 producer（按设计 §6，不能展示擦除与隔离的层不接入 prompt）；
  T4 未动；`Z4` 预登记待 lazy 触达 `k` 实测后写；¥2 小样需另批。

### 9.8 T2 第二段：隔离作用域、存储面与稳定前缀分区原语（2026-12-24，0 CNY）

- **隔离**：`DerivedRecord` / `SessionSummary` 增加 `isolation: IsolationContext`；`extractiveSessionSummary` 用
  `assertIsolation` 校验并冻结；`createLazySessionSummaries` 在 memo 查询前校验作用域，memo 键包含作用域
  （两个租户共享 sessionId 不会共享摘要），返回记录逐字段比对作用域不由生产者伪造；非法作用域以 `LayerFailure
  {kind:'refused', layer:'l2'}` 拒绝。
- **擦除存储面**：新增 `cortex/packages/cortex-memory/src/layer-store.ts` 的 `createLayeredSummaryStore`：`put`
  校验作用域与记录字段并冻结副本；`get`/`list` 经 `rowMatchesIsolation` 过滤（与四后端同一谓词）；实现
  `TextEraser`，`held`/`forget` 按摘要正文、provenance id 与会话 key 匹配，`eraseSession` 跨作用域删除。
- **分区原语**：新增 `cortex/packages/cortex-memory/src/layer-prompt.ts`：`partitionPrompt(stable, dynamic)` 与
  `partitionedBuildPrompt(question, turns, contract, options, stable)`，固定分隔线 `PARTITION_SEPARATOR`，报告
  `stableDigest`（仅稳定块）与 `promptDigest`（整条），在声明房间内先扣稳定块与分隔线再调原 `buildPrompt`。
  **legacy `buildPrompt` 未改**，直接调用字节不变（§4.1 实现注）。路由指令块仍在动态尾部，搬入稳定块需另立增量
  改 `fitToBudget` 优先级并配 prompt-digest 门。
- **测试与门禁**：`layers.test.ts` 27 + `layer-prompt.test.ts` 7 + `layer-store.test.ts` 7 = 41 tests，三文件覆盖
  100/100/100/100；cortex-memory 180 files / 2,504 tests 全过；`manual:check` 82 例；`export-census --check`
  无新孤儿（基线 exports 2613、orphans 1130，新导出并入 `layered-memory-api` 组）；`ledger:check` 一致。
- **未做（T2 余项）**：把摘要存储面登记为 `DisclosureSession` 的正式擦除表面（`ErasureRecord` 增计数、普查与
  提示文案），把路由指令搬入稳定块，L3 profile，模型 producer（需另批预算）。T4 未动。`Z4` 预登记待 lazy 触达 `k`
  实测后再写。


### 9.9 T2 余项收口、T4 契约、非 CJK 非拉丁分词、lazy `k` 实测与 50 会话 DeepSeek 样本（2026-12-24）

- **T2 余项（0 CNY）**：`DerivedRecord` 增 `promptDigest`（FNV-1a，仅哈希生产者 prompt/规则，绝不存正文
  快照），lazy 校验缺 digest 以 `LayerFailure{kind:'refused'}` 拒绝；新增 `extractiveProfiles`（L3，仅声明
  kind、按声明顺序折叠、`sourceTurnIds` 有序去重、记录 `sourceAtomIds`、无模型调用）；新增
  `createLayeredProfileStore`，与 `createLayeredSummaryStore` 一同作为 `TextEraser` 表面挂载进
  `DisclosureSession` 与 `CardQueue`，`ErasureRecord.removed` 增 `summaries`/`profiles` 计数，同意前告警
  显示两个计数。`routeInstructions` 导出唯一指令字节，`buildPrompt` 增 `omitRouteInstructions`，
  `fitToBudget` 增 `printInstruction`（仍先为指令预留字符）；`partitionedBuildPrompt` 第 6 参数
  `relocateInstructions` 把指令放入稳定前缀。**修得一个真实缺陷**：省略指令时 fast path 曾只比较动态体
  与 `maxChars`，未按契约预留指令字符，会让短体绕过预算；现已统一为 `prompt.length + reserved <= maxChars`，
  补 2 个预算路径测试。
- **T4（0 CNY）**：新增 `layer-trace.ts`（`createLayerTrace`：`admit({layer,producer,chars,costCny})` 在调用前
  检查 `maxCalls/maxChars/maxCostCny`，超限返回结构化 `LayerError{kind:'budget',retryable:false}`；`complete`
  记录无正文事件 layer/producer/outcome/durationMs/chars/retryable），`createLazySessionSummaries` 可接
  trace，成功/超时/供应商错误/拒绝/预算均有对应 outcome；11 个擦除表面（原 9 + `summaries` + `profiles`）
  在 `DisclosureSession` 的 `verifyErasure` 中统一复查。外部设计：`DESIGN-ERASURE-PROVENANCE.md`；手册新增
  §6.14.5（手册示例 82→83）。
- **非 CJK 非拉丁分词（0 CNY）**：`tokenizer.ts` 在 CJK 之外以 `[\p{L}\p{M}\p{N}]+` 找词；空格分隔文字
  （西里尔/希腊/阿拉伯/希伯来/天城文/谚文等）整词小写保留；无空格文字（假名、泰/老/高棉/缅甸文）复用
  segmenter 或码点 bigram；ASCII 子串仍交旧 `[a-z0-9]+` 规则，英文逐 token 不变；fallback version
  `v1→v2`，探针加入西里尔/泰/片假名；`id` 仍 `cjk-icu`/`cjk-bigram`。`text-tokenizer.test.ts` 18 tests。
- **lazy 触达 `k` 实测（0 CNY）**：`tools/measure-lazy-reach.mjs` 跑全 500 题 lexical `SearchIndex` `k=64`；
  touched 平均 **23.15**（p50 24、p90 28、max 36），24k 房间/400 字符截断可交付 average **23.03**；
  去重 session id 10,316 / 10,268。按 guard 2/8（单会话 0.00732 CNY）：per-question **84.744**、去重
  **75.513 CNY**；按公布 2/3：**73.167 / 65.197 CNY**。lazy 真实约 ¥65–85，不是 k=3–5 的 ¥9–16；
  原始读数 `evidence/lazy-reach/lazy-reach-500.json`，预登记 `PREREGISTRATION-Z4-LAZY-L2.md`。
- **50 会话保真度样本（唯一付费，硬上限 ¥2）**：run `51579486180` success（head `4d7cf6c3`），50/50 完成；
  84,944 prompt + 10,779 completion token；guard 计账 **¥0.25612**、公布费率折算 **¥0.202225**，均远低于
  上限，未触顶未重派。确定性指标：模型 term recall **0.2336** vs 抽取式 **0.1450**，number recall
  **0.4136** vs **0.1900**，逐会话胜/负：term 38/12、number 37/4；Z4-S-a..e 全部通过。观察：23/50
  `finishReason=length`，且实际单次 completion token 最高 547，超过请求的 `max_tokens=240`（本轮总账仍远
  低于上限，但后续任何硬上限不能把 240 当严格上界）。这是 producer 保真度样本，不是 LongMemEval 精度读数；
  **产品默认仍用零成本抽取式**，未做端到端 lazy L2 派发。
- **门禁**：四文件 62 tests 100/100/100/100；cortex-memory 181 files/2,527 tests；core 113/2,713；
  ai 29/509；eval 198/4,639；storage 15/195；`coverage:gate` 327 files 0 violation；`manual:check` 83 例
  （91/91）；`docs:crosscheck` 82/83；普查 exports 2,628 / orphans 1,138，`census:check` 无新 orphan；
  `ledger:check` 一致；pytest 向量 11 passed；cortex 远端提交 `4d7cf6c3`、`d836ae5f`、`2ac99dca`、`bdc6e7a0`；
  最终 Verify `51582908541` 四 job 全绿。


### 9.10 L2 模型生产者与取消语义（2026-12-24，0 CNY）

- `cortex-memory/src/layer-model.ts`：`createModelSessionSummarizer({ llm, model, chars, ... })` 输出冻结
  `SessionSummary { producer: 'model' }`。transcript 上限 `turnChars` 1,500 / `transcriptChars` 12,000，
  空白折叠，截断轮次带省略号；prompt 与手册 §6.14.6 示例一致；`sourceTurnIds` 仅含实际打印的轮次；
  `promptDigest = FNV-1a(promptVersion:systemPrompt)`；默认 `promptVersion = llm-summary-v1:<model>`
  以避免跨模型共享 lazy memo 条目。拒绝按 `LayerFailure.kind`：refused（空 session/空回复）、
  budget（`SpendCapExceededError`）、provider、timeout（预中止或迟到回复）。仍为 opt-in，产品默认抽取式，
  端到端 lazy 派发仍须另批上限（实测 guard 按题 84.744 / 去重 75.513，建议 ¥90）。
- 取消语义：`CompleteOptions.signal` 进入 core 接口；OpenAI 兼容适配器经 retry 器把 signal 交给
  `fetch`，重试阶梯对调用方中止立即终态（attempts=1、retried=0、记录 exhaustion），每次尝试的 deadline
  仍可重试；local 与 platform 适配器预中止不调用模型、回复后丢弃迟到答案。
- 门禁：`layer-model.test.ts` 13 tests 100/100/100/100；cortex-ai 四改动文件 100%；memory 182/2,540；
  ai 29/514；manual 84（91/91）；docs:crosscheck 82/83；census 2,632/1,140；ledger 44/boundary 67；
  pytest 11；entry-guard 预算 1,513→1,643 KiB（读数 1,523 KiB ×1.08，注释留痕）。提交 cortex `40d635c8`。

### 9.11 端到端 lazy L2 场景导航接线与 Z4 派发（2026-12-24）

- **代码（cortex `b688515b`）**：新增 `packages/cortex-memory/src/layer-navigation.ts`：
  `createSceneNavigation` 把「已交付证据（`AssembledPrompt.carried`）触达的 session」转为 `SCENE NAVIGATION:`
  块，每会话一行 `Session N: <摘要>`（`N=session.index+1`，与渲染器一致），块上限 6000 字符、单行 160
  字符、并发 4；块上限从 multi-session 路由房间扣除（证据按路由房间减 `blockChars` 上限与分隔符组装，
  整 prompt 仍受 `maxPromptChars` 约束；空块时按原房间重装，与控制 prompt 字节一致；`l2Summaries` 缺席
  字节不变），失败按 `LayerFailure.kind` 计数不入异常。首轮处理 run 暴露 `budget` 审计失败（`deliveredPromptChars`
  超 `maxPromptChars`），据此补房间扣减与 `describe(maxChars)` 夹取。`createL2SceneNavigation({ producer: 'extractive'|'model', ... })`
  组合 producer、`createLazySessionSummaries`（内容摘要 memo，跨题/跨重复复用）、`createLayerTrace` 配额与
  导航块；`model` 需要注入 `llm` 与 `model`，默认按 0.00732 CNY/call 预留并受 `maxCalls/maxCostCny` 约束。
  接入 `CortexMemoryOptions.l2Summaries`、`AssembleOptions.l2Summaries`（公开组装入口转发）、
  `bench-memory-arm`（`CORTEX_MEMORY_L2_SUMMARIES=off|extractive|model`，严格拒绝未知值）、`report`
  （`memoryArmConfig.l2Summaries`）、`bench/run-ablation.ts`（进程内构造一次共享 memo；写
  `benchmark-l2-census.json`；按 Z4-E-b 显式 `maxCalls=13000 / maxCostCny=90`）、workflow 仓库变量
  `CORTEX_MEMORY_L2_SUMMARIES` 与派发脚本（无条件写入、`l2Summaries` 作为注册条件/偏离声明）。
- **Z4 派发结果（2026-12-24，详见预注册 §6.1）**：对照 `51604695468` success（feature 94.2%/471，
  off，公布 10.252206 CNY / guard 47.791468）；处理 `51613965703` **failure**（审计 budget：121 题超
  房间，multi-session 54461/48460；feature 94.6%/473，census calls 5,599、guard 预留 40.984680）。
  合计公布含缓存 29.819483 CNY（未触 fetch cap）；guard 2/8 口径 105.474384 > 90 → **Z4 = fail**，
  不重派。修复提交 `47ee50a0`（blockChars 计入房间、describe(maxChars) 夹取、空块回退）。
- **测试与门禁**：`layer-navigation.test.ts` 17 tests（`layer-navigation.ts` 100/100/100/100）；
  `assemble-forwarding.test.ts` 增公开入口转发行为；`bench-memory-arm.test.ts` 232 tests；`layers.test.ts`
  37 tests；`manual:check` 85 例（93/93）、新增手册 §6.14.7；`docs:crosscheck` 82/83；`census` 基线并入
  layered-memory 组（1,141 orphans）；`ledger` 44 行 boundary 66；`coverage:gate` 329 files 0 violation；
  `entry-guard`/`bundle`/`install`/`assemble` 全通过；pytest tools 4,634 passed（本地全量）。
- **派发声明（见预注册 §3.1）**：全 500 题 × 4 passes；同树 `l2Summaries=off` 对照 run + `l2Summaries=model`
  处理 run 配对；预估 ~77 CNY，**硬上限总计 ≤ 90 CNY**（对照 ≤20 + 处理 ≤70），fetch 级
  `CORTEX_SPEND_CAP_CNY` 与层配额双重守护；`P1` 保持冻结、`V2` 不重派。结果待派发后回填 §6。


### 9.12 P1 契约级关闭与 extraction 可达性（2026-12-25，0 CNY）

- **P1 口径（用户指令）**：`P1` 改为契约级 gate `providersCount ≥ 2`，读 `evidence/portability/guard-verification.json`（run `51475524183`：`deepseek-chat` + `glm-4.6`，各 65 calls、12 probes × 5 repeats、受控回放、`violations = 0`）；历史 500 题读数只作佐证。`acceptance-check` 29/29 gate pass、产品面 9/9、7 aim miss 均带 `onMiss` → `release-signal` **publishable: YES**；npm 按指令不发布。
- **extraction 可达性**：`CortexMemoryOptions.extraction` 接受 `ExtractionOptions`，构造器调用 `prepareExtraction`；台账 **34/44 product、0 blocked、10 instrument、0 gap**；`assembleMemory` 仍不提供该键。
- **告警**：47 条 CodeQL open alerts 中 32 条修复（26 JS ReDoS + 1 Py ReDoS + 4 其它源码/测试问题）、15 条按规则关闭（11 条 clear-text-logging 误报、2 条 IRI 常量误报、2 条测试夹具）；`coverage:gate` 329 files 0 violation。
- **位置**：cortex `c7aa44e4`、`99cfd765`、`2af60a8a`；复扫新增的 3 条告警（2 条标签正则 ReDoS、1 条管道测试 shell 参数）已修复，累计 50 条记录 35 修复 / 15 按规则关闭、open 0；`P1` 冻结解除（按契约 gate 关闭），`V2` 仍不重派；累计 guard **¥973.543589** 不变。
