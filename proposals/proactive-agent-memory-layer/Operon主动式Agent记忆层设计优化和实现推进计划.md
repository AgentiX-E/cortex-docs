# Operon 主动式 Agent 记忆层设计优化与实现推进计划

> **基线**：本文以远程仓库最新提交为唯一基准，并已实际检出核对：`AgentiX-E/operon` `master` @ `efb16a3`（`packages/*/src` 共 307 个 TypeScript 源文件、8 个包；`npm run build` 退出 0；完整 `node --test` 共 5,490 项 —— 本机复跑 5,486 通过 / 3 跳过 / 1 失败，失败项是 `packages/runtime/test/workflow/ows-run-container.test.ts` 对真实 Docker Hub 的镜像拉取（`net/http: TLS handshake timeout`），属外网不可达，同一提交在 `AgentiX-E/operon-docs` 第 326 轮 CI 记录为 5,487 通过 / 0 失败 / 3 跳过；`*/test/*.test.{ts,mjs}` 320 个测试文件）；`AgentiX-E/cortex` `master` @ `4d799d1`（详见《Cortex 主动式 Agent 记忆层设计优化与实现推进计划》）；文档仓 `AgentiX-E/operon-docs` `main` @ `7cf194d`、`AgentiX-E/cortex-docs` `master` @ `80d9657`。
> **文档性质**：设计与实施规格。本文提出的全部能力在远程基线中**均不存在**（§1.3 逐项列出缺口 G1–G21），由其他实现会话按本文 §3–§4 的落点、契约、测试与验收门槛写入代码并提交。本文不为任何未合入远端的代码标注完成状态。
> **证据规则**：文中每种陈述只来自四类来源——① 远程基线文件、导出与已跑测试（§1，附路径与导出名）；② 公开论文、官方文档、竞品仓库与文档仓记录（§2，附 arXiv 号 / 仓库 / 页面）；③ 基线门禁脚本的规则（`scripts/*.mjs`）；④ 明确标注为“目标契约 / 验收门槛”的设计规定。不存在第五类陈述。
> **开关原则**：本文全部新增能力默认关闭；不传新选项、不设新环境变量时，基线的行为、返回字段与错误码逐项不变。

---

## 0. 结论先行

**决定**：把“持续看见（浏览器感知）+ 双端主动决策（本地预过滤、服务端权威）+ 可插拔多模态/蒸馏/改写/选型端口 + 技能前置产线 + 模型获取与发布 + 会话连续性”做成 operon 的 **opt-in 组合层**，挂在基线已有的 `createBrowserAgentRuntime`、`operon.memory.provider`、`SkillWiki` / 九阶段导入 / 四道 gates / 四类 `skill-workflow` profile / `apiskill`、`createNodeServer` / `operon-node --serve` 之上。

### 0.1 五项需求到机制与落点的映射

| 需求 | 采纳的机制 | 远程基线现状 | 本文落点 |
| --- | --- | --- | --- |
| R1 用视觉 LM / 多模态通用模型补齐 Resource2Skill 全管线（含 API2Skill） | 资源类型闭集（article / repository / video / artifact / api）+ 证据抽取 + `operon.skill.distill/1` 端口（确定性 / OpenAI 兼容多模态 / 宿主自定义）+ 五道确定性门（可执行性失败降级为 reference 型）+ 包物化 + 基线九阶段导入；API 资源复用 `apiskill` | 有 `ingestApiSkill`、`candidateFromResource`、九阶段导入、四道 gates；无资源连接器、无视觉/蒸馏端口、无五门与包格式（G3、G6） | §3.5、§3.8、§4.4、§4.7 |
| R2 Skill2Skills 不止上传转换审批：还要校验、代码优化重写、按自然语言扩展 | `validate` / `fix` / `optimize`（文档 + 代码块 + `scripts/**`）/ `extend`（自然语言计划 → 确定性应用）/ `import`（九阶段）+ 可选模型改写端口 + 可选的验证门控轨迹优化（SkillOpt 口径） | 有九阶段导入、review / gates / lift；无文档 lint、无确定性修复、无自然语言扩展、无改写端口（G7） | §3.9、§4.8 |
| R3 联网挖掘可在 onnx-web / onnx-node 运行的 VLM，参考 timesfm-ts 做可扩展下载器、以 GitHub Release 资产发布权重，并评估引入 LLM 动态模型选择 | 模型清单（descriptor）+ 流式下载器（多源、字节与 SHA-256 校验、缓存、代理、解压）+ 同源代理路由 + `operon-node models` 子命令 + `workflow_dispatch` 发布工作流；模型选择 = 确定性启发式默认 + 可插拔 advisor（LLM 只在可行集内重排，失败必回退） | 无 descriptor、无下载器、无发布工作流、无选择器（G4、G8、G9） | §3.6、§3.10、§3.11、§4.5、§4.9 |
| R4 同一 session 多次对话与跨 session 记忆贯通 agent 执行面与技能管理面（含 playground、runtime、R2S / S2S / SkillOpt） | 会话连续性契约 `operon.session.turn/1`：`sessionId` + `ordinal` + 摘要贯穿 `memory` 请求的 `context`、agent 执行面、技能管线 provenance 与 playground 面板；记忆侧持久化由 cortex 承担 | `MemoryRecallRequest` 只有 `owner` / `deviceId` / `context`（无 `sessionId`）；`agent/history.ts` 只有 `BehaviorLog`；技能管线无会话关联 | §3.3、§3.13、§4.10；cortex 侧见配套文档 |
| R5 新功能全部注册 E2E 覆盖、真实接线、权威测评验收 | 分层 E2E 注册矩阵（契约 → 引擎 → 组装 → HTTP → 二进制 → 浏览器 → 跨包）+ 权威基准协议 + 公开可复跑脚本 | 无 proactive / skills / vision / model 路由与基准目录（G12、G14） | §6.2、§4.12、§6.3 |
| R6 技能依赖与执行环境：支持哪些包管理器、每个技能独立可复现环境、执行前绑定正确环境 | 包管理器适配器（声明闭集 + 锁文件强制 + 只装不执行 + SBOM）+ 内容寻址不可变环境仓库（key 由 skillDigest / 锁摘要 / 平台 / 运行时 / 策略决定）+ 运行请求 `environment` 绑定 + provider 能力声明 + OWS 环境 allowlist | 仅 `pip` / `npm` / `uv` 三源，依赖装进技能目录，`uv run` 在解析期执行技能脚本，npm 未传 `--ignore-scripts`；包平面产物未被沙箱消费，请求无环境字段，内置 provider 无 Python / 无文件系统（G16–G21） | §3.15、§3.16、§4.13–§4.15 |

### 0.2 对“微软 Resource2Skill 说法”的逐条核对

核对依据：论文 `RESOURCE2SKILL: Distilling Executable Agent Skills from Human-Created Multimodal Resources`（arXiv:2606.29538，v4 于 2026-07-17，11 位作者，第一作者 Yijia Fan）、代码 `github.com/microsoft/Resource2Skill`（MIT）、项目页 `microsoft.github.io/Resource2Skill`、数据集 `huggingface.co/datasets/microsoft/RESOURCE2SKILL`、微软研究院文章（2026）。该工作属微软 AgentOpt 系列（与 SkillLens、SkillOpt 同属一条线）。

| # | 原说法 | 核对结果 | 依据与对设计的影响 |
| --- | --- | --- | --- |
| 1 | “连接器从 YouTube / GitHub / Article / StaticArtifact 采集” | **方向正确，命名需修正**。论文的四类资源是教程视频、代码仓库、文章、参考作品（reference artifacts）；“YouTube / GitHub / StaticArtifact”是来源示例而非四个连接器名 | 设计中把资源类型做成闭集 `article \| repository \| video \| artifact \| api`；`api` 是本仓为 API2Skill 增加的第五类 |
| 2 | “抽出关键帧、代码区、参数签名、段落和渲染样例” | **基本正确**。论文从视频抽关键帧与操作时序、从仓库抽可执行代码模式、从文章抽概念与适用条件、从参考作品抽视觉标准；每条技能是多模态条目（分层路径、结构化文本、视觉示例、代码、元数据、provenance） | 证据抽取按资源类型分派；`video` 只保留采样帧与时间戳，不存原始视频；`api` 额外抽操作列表与参数签名 |
| 3 | “交给视觉 LM 蒸馏成 wiki schema” | **正确**。论文用法是“具备视觉能力的大模型”把证据蒸馏成结构化技能，写入分层多模态 Skill Wiki；“wiki schema”即“文本 + 视觉 + 代码 + 元数据 + provenance 的条目结构” | 蒸馏是与模型无关的端口（`operon.skill.distill/1`）：确定性 provider 零模型；OpenAI 兼容 provider 接收 `image_url`；宿主可注册任意实现 |
| 4 | “再过五道确定性门：完整性、可追溯性、去重、模态一致性、可执行性” | **正确，但有一处关键细节**。可执行性检查失败**不丢弃**技能，而是把它标为参考型（reference）内容，避免被默认为可验证工具；论文正文明确区分“已验证可执行技能”与“参考技能” | 五门按 `completeness → provenance → deduplication → modality-consistency → structural-executability` 顺序；第五门失败把 `kind` 降级为 `reference` 并打标，前四门失败才拒绝；落地时与基线 `evaluateGates` / `allowedOps` 对接，参考型不得携带可执行操作 |
| 5 | “七域一共 4893 个技能” | **正确**。微软研究院文章写明七个软件创作域（PowerPoint、CAD、Web、Excel、Blender、UE5、Reaper）共 **4,893 条活跃技能条目**，含已验证可执行技能与参考技能；开源仓库当前提供五个域示例（Web、PPT、Excel、Blender、Reaper），论文评测含七个域 | 我们的评测语料可直接使用公开数据集 `microsoft/RESOURCE2SKILL`；领域树与域内分类体系由宿主注入，不写死在核心 |
| 6 | “operon 的九阶段闸门、OaK 本体编译和 evidence 复核可以直接接上后面这段，真正缺的只是一个前置产线” | **大方向成立，但“只缺前置产线”低估了三处工作** | 见下表 |

“只缺前置产线”之外的三处缺口：

| 缺口 | 基线事实 | 必须补的内容 |
| --- | --- | --- |
| 多模态包格式 | 基线技能文档以 Markdown 文本 + `extras` 文件为形态；`skills/ingest.ts` 与 `assembly/skill-import.ts` 不定义“分层领域路径 / 视觉示例 / 参考型技能标记” | 包格式扩展：`SKILL.md` + `meta.json`（含 `domainPath`、`kind: 'executable' \| 'reference'`、`verification`）+ `references/` + `assets/visual.md` + `scripts/` + `api/operations.json`；作为 `extras` 交给基线导入，不改基线九阶段顺序 |
| 视觉与蒸馏端口 | 基线 `skills/oak.ts` 提供 `oakSkill` / `runOakSkillStep`（把 OaK 内核挂成技能），`agent` 侧无任何图像标注契约 | 新增 `operon.vision.text/1`（含能力闭集与 provider 注册表）与 `operon.skill.distill/1`；两者都是端口，模型由宿主注入 |
| 选择与执行面 | 基线 `createSkillDispatcher` 是文本检索；`apiskill` 已有 `arazzo` 运行时、`toolcall`、`hitl-*` 等执行设施，但没有“多模态选择视图”与参考型技能的降级执行说明 | 教材型/参考型技能只提供 `read` 步骤与引用，可执行型可带 `act`（API 技能走既有 `apiskill` 执行路径）；选择器支持把视觉与代码视图纳入评分（可由 `operon.model.select/1` 选用 rerank 模型） |

### 0.3 六条硬约束（实现会话必须满足）

1. **默认路径零字节改动**：不传新选项、不设新环境变量时，`createBrowserAgentRuntime`、`createMemoryRuntime`、`createNodeServer`、`createSkillImport`、`createSkillWorkflow`、`ingestApiSkill`、`SkillWiki` 与 `evaluateGates` 的行为、返回字段与错误码不变；新能力全部新文件或显式可选字段。
2. **服务端权威**：浏览器只做本地预过滤与呈现；主动式状态（journal、ticket、已说账本、生命周期）只在节点侧；浏览器不持有可伪造的权威写路径。
3. **时钟与随机注入**：新模块不调用 `Date.now()` / `Math.random()`；时间来自注入的 `now`，重放字节一致（`audit-wiring`、`check-language`、`fuzz-surfaces` 同样作用于新代码）。
4. **契约先行、端口可插拔**：视觉、蒸馏、改写、模型选择、代码语法复验、环境解析、沙箱能力声明七类端口只定义契约与归一化（`packages/specs` 零导入、零环境变量、零 I/O）；Florence-2、Qwen2.5-VL、GPT-4o 等只是内置或示例适配器，宿主可注入任意实现。
5. **失败闭集**：任何模型缺失、超时、抛错、畸形输出都落到封闭错误码或降级状态，产出可预测且不污染 wiki、记忆与既有观测。
6. **模型与密钥边界**：模型名只出现在 descriptor、环境变量或宿主选项里，不写进 `specs` 常量；密钥只从环境或宿主注入的解析函数读取，错误消息脱敏，日志与结果文件零密钥。

### 0.4 模块与依赖分层（目标）

| 层 | 包 / 位置 | 内容 | 依赖方向 |
| --- | --- | --- | --- |
| 契约 | `packages/specs/src/index.ts`（追加段） | 感知信封、主动式请求/决策、`operon.vision.text/1`、`operon.skill.distill/1`、`operon.skill.rewrite/1`、`operon.model.select/1`、`operon.model.descriptor/1`、`operon.session.turn/1`、`operon.package.plan/1`、`operon.pipx/1`、`operon.env.manifest/1` 及归一化 / 检测 / 锁解析函数 | 零依赖、零导入 |
| 引擎 | `packages/runtime/src/agent/{proactive,session}.ts`、`skills/{visual,proactive,skill2skills,model-selector}.ts`、`skills/resource/*`、`skills/oak.ts`（复用） | 开关与控制器、会话账本、视觉资源、管理面 steward、R2S 前置段、S2S 文档与代码工具、选择器 | 只依赖 `specs`；`agent` 与 `./browser` 入口保持浏览器安全（无 `node:*`） |
| 浏览器 | `packages/browser/src/{vision,vision-provider,model-downloader,perception}.ts`、`agent.ts`（增量选项） | 视觉适配器与注册表、下载器、运行时 `proactive` / `vision` / `session` 选项 | 只依赖 `operon-runtime` 与 `specs` |
| 组装 | `packages/node/src/assembly/{resource2skill,skill2skills,distill-provider,vision-provider,model-advisor,code-check}.ts`、`skills-plane.ts` | 端口适配器与引擎装配 | 依赖 `specs` + `runtime` + 既有 `skill-import.ts` / `apiskill` |
| 入口 | `packages/node/src/{http.ts,serve.ts,errors.ts,model-proxy.ts}`、`bin/operon-node` | 路由、job op、`--serve`、`models` 子命令 | 只依赖本包 |
| 发布 | `models/*.descriptor.json`、`scripts/publish-model-release.mjs`、`.github/workflows/model-release.yml` | 权重清单、发布脚本、人工触发工作流 | 无源码依赖 |
| 包管理 | `packages/specs/src/index.ts`（声明、检测、策略、锁解析摘要）、`packages/node/src/assembly/{package-adapters,package-plane}.ts`、`packages/node/src/env-store.ts` | 12 个适配器、严格策略、SBOM、内容寻址环境仓库 | `specs` 零导入；`node` 的适配器只被包平面与环境仓库调用 |
| 执行环境 | `packages/runtime/src/sandbox/{request,env,registry,gateway,container-provider}.ts`、`packages/runtime/src/workflow/ows-process.ts` | 请求第 12 字段 `environment`、resolver、provider 能力声明、容器参考实现、OWS 环境 allowlist | 只依赖 `specs` 与既有 `dockerode`；不引入新依赖 |

### 0.5 量化价值的口径（指标 → 权威方法 → 门槛）

本文不写任何未经公开复现的“实测数字”。量化价值的表述方式统一为：**指标定义 + 权威协议来源 + 验收门槛 + 判定方式**；门槛值在 §6.3 给出，实现会话按 §6 的脚本在公开数据上取数后回填结果，不使用回放桩替代真实运行。

| 价值维度 | 指标 | 权威方法来源 |
| --- | --- | --- |
| 感知压缩 | 事件召回、字节压缩比、token 估算、p50/p95 延迟 | 自建控制测试页（8 类事件、18 ticks，固化在 `benchmarks/browser-tasks` 相邻目录） |
| 主动发言 | 严格准确率（内容 + 时机联合）、Interrupt F1 / Silent F1 / Turn Macro-F1、PQS、fires/clip、误触发率、配对显著性 | MemoProBench（arXiv:2610.22671）、Pro²Bench 与 PWR 协议（arXiv:2606.04970）、多方可插话基准（finds best-turn 57.8% → 19.0%） |
| 记忆 | LoCoMo 的 QA F1 / evidence recall、LongMemEval 五类能力准确率、MemBench 知识性/反思性指标、MemoryBench 程序性记忆、MemoryAgentBench 增量式多轮、BEAM 长程 | LoCoMo（arXiv:2402.17753）、LongMemEval（arXiv:2410.10813，ICLR 2025）、MemBench、MemoryBench、MemoryAgentBench、BEAM |
| 技能产线 | 五门通过率、可执行率、检索 hit@1 / MRR、下游任务分（有/无技能对照） | Resource2Skill（arXiv:2606.29538）：7 域、每域 80 匹配任务、+11.9pp 均值、26/28 单元胜出 |
| 技能优化 | held-out 验证分提升、编辑被接受率、回归率 | SkillOpt（arXiv:2605.23904，NeurIPS 2026）：轨迹驱动编辑 + 验证门控 + `best_skill.md` |
| 模型选择 | 选对率、约束违规数、重放一致率、advisor 回退标注、成本与延迟代理值 | 自建 30 场景套件（覆盖 `vision` / `distill` / `rewrite` 三类请求），对照固定策略 |
| 依赖隔离与复现 | 两版本并发正确率、串版本数、篡改拒绝率、环境只读写入失败率、同锁 key 命中率、不同锁 key 变化率、离线可运行率、冷 / 热启动耗时、磁盘去重率 | 自建双版本并发矩阵（50 轮交错）+ `scripts/packaging-repro.mjs` 四象限口径 + 每文件覆盖率门禁 |
| 包管理器覆盖 | 各管理器离线安装成功率、SBOM 与锁一致率、脚本 / sdist 拒绝率、锁缺失 / 冲突 / 漂移拒绝率 | 自建本地夹具矩阵（每个 T0 / T1 管理器一组离线本地包）+ 锁解析纯函数测试 |

### 0.6 包管理器与技能环境：结论

**现状**：`packages/node/src/assembly/package-plane.ts` 只识别三类声明（`scripts/requirements.txt` → `pip --target`，`scripts/package.json` → `npm install`，PEP 723 → `uv run`），依赖装进技能目录（`<skill>/.operon/packages/python`、`scripts/node_modules`）；`uv run` 在解析期就执行技能脚本，npm 未传 `--ignore-scripts`，pip 未限制 sdist；安装产物 `mounts` 只被写进返回值，从未进入 `SandboxRunRequest`；沙箱请求是 11 字段闭集，没有环境字段，内置 provider 一个没有 Python、一个没有文件系统；OWS 宿主 shell / script 直接展开 `...process.env`。因此“每技能独立环境 + 执行前切换”在基线里没有落地路径（G16–G21）。

**应该支持哪些包管理器**——判据是：能从技能文件确定性识别声明与锁；有冻结语义的安装计划；能产出带内容摘要的 SBOM；默认不执行安装 / 构建脚本、默认只装二进制 / wheel；解析与执行分离；凭据不进 argv / 环境 / 沙箱；离线可验证。任一不满足的不内建：

| 层级 | 管理器 | 结论 |
| --- | --- | --- |
| T0 必须（已有，收紧） | `npm`、`pip`、`uv` | 保留三源并修正：锁文件强制；`--ignore-scripts` 默认；默认只装 wheel；去掉 `--target` 与 `--no-build-isolation`；`uv` 不再 `run`，改为“解析声明 → 装进环境 → 由环境解释器执行” |
| T1 应该增加 | `pnpm`、`yarn`（v1 与 berry）、`bun`；`poetry`、`uv` 项目（`pyproject.toml` + `uv.lock`）、`pipenv`、`pdm`；**`pipx`**；**`conda`、`mamba`** | 都有锁或冻结语义与成熟 CLI，按适配器接入同一环境仓库；`conda` 与 `mamba` 属同一 conda 声明族，差别只在执行后端（默认探测顺序 `micromamba` → `mamba` → `conda`）；`pipx` 承载“每应用一个 venv”的 Python CLI 工具 |
| T2 不内建 | `cargo`、`go modules`、`bundler`、`composer`、`nuget`、`maven` / `gradle`、`nix`、系统包管理器（`apt` / `apk` / `brew` / `winget`） | solver 与工具链过重、平台矩阵大；走 OWS 容器任务（固定镜像 digest）或宿主注入自定义适配器 |

**每个技能独立环境：应当做，但不是技能目录内的 `.venv`，也不是在执行前切 `process.env`**。落点是宿主侧的**内容寻址不可变环境仓库**：`key = sha256(skillDigest, 声明与锁摘要, 平台 os/arch, 运行时主版本, 策略摘要)`，位于 `<OPERON_ENV_ROOT>/<key>/`，构建后置只读、原子改名；同 key 跨技能共享字节，不同锁必然不同 key。“切换”等于“绑定”：运行请求新增闭集字段 `environment: { key }`，provider 通过注入的解析器拿到只读环境，在子进程内部组合 `PATH` / `HOME` / `TMPDIR`，并发 run 互不干扰；不修改任何进程级全局状态；provider 不声明 `env-binding` 能力即具名拒绝。运行期只读、每 run 独立 scratch、缺环境不隐式安装（§3.15、§3.16）。

---

## 1. 远程基线（已检出并核对，`operon@efb16a3` / `cortex@4d799d1`）

### 1.1 包与规模（`packages/*/src` 源文件行数）

| 包 | 源文件行数 | 角色 |
| --- | --- | --- |
| `packages/specs` | 4,803 | 共享契约、类型、常量、纯归一化；零依赖、不读环境变量 |
| `packages/runtime` | 63,153 | 六个内部引擎：`oak` / `agent` / `skills` / `workflow` / `sandbox` / `gateway`，加 `compose` 组合根 `createOperonRuntime`；`./browser` 入口仅 `oak` 核心与 `agent`（无 Node 内置模块） |
| `packages/browser` | 3,195 | 浏览器侧运行时 `createBrowserAgentRuntime`、记忆 provider/remote、`operon.browser.provider/1` 页面控制（CDP / WebDriver）、`operon-browser` bin |
| `packages/node` | 7,207 | 单机宿主：`createAssembly`、`createNodeStorage`、`createNodeServer`、`createNodeMemoryHost`、`createNodeAgentDelegate`、`serve.ts`、`operon-node` bin |
| `packages/cluster` | 3,697 | 控制面边缘：路由表、问题文档、五键信封、幂等窗口、SSE 恢复、delegate 路由 |
| `packages/federation` | 2,536 | 跨 DC：home/mirror、不可变引用、epoch 栅栏、delegate |
| `packages/playground` | 6,530 | 浏览器客户端：AG-UI、SSE、面板编排（`panels.ts`）、提问面板（`ask.ts` 的 `buildAskPanel` / `validateAskAnswer`）、observability / review / render / views |
| `packages/otel` | 1,238 | OTLP/HTTP JSON 导出与 `operon.telemetry/1` 桥 |

合计 307 个 `packages/*/src` 源文件；320 个测试文件。

### 1.2 基线已有能力（与本文设计直接相关者）

| 能力 | 基线位置与导出 | 说明 |
| --- | --- | --- |
| 技能库与检索 | `packages/runtime/src/skills/wiki.ts`：`SkillWiki`、`AliasLedger`、`buildIndex`、`search`、`tokenize` | 内容寻址节点、别名、摘要；检索为 BM25 口径 |
| 技能门控 | `packages/runtime/src/skills/gates.ts`：`evaluateGates`、`allowedOps`、`FORBIDDEN_OPS`、`FETCH_OPS`、`PRODUCE_OPS` | 门控顺序固定，拒绝码闭集 |
| 技能导入 | `packages/runtime/src/skills/ingest.ts`、`packages/node/src/assembly/skill-import.ts`：`createSkillImport`、九阶段（`ingest / declare / manifest / normalize / gates / review / project / index / evidence`） | 含 `manifest`、`review`、`lift` 证据、审批非作者校验 |
| 技能工作流 | `packages/node/src/assembly/skill-workflow.ts`：`createSkillWorkflow`、`SKILL_WORKFLOW_PROFILES = ['resource2skill','skill2skills','skillopt','skilllens']`、`SKILL_WORKFLOW_PROFILE_SPECS`、`PrSubmitResult`、`SkillPrProposal` | 统一 PR 主干；已有 `skillopt` 与 `skilllens` 两个 profile |
| OaK 与技能 | `packages/runtime/src/oak/*`（`ontology.ts`、`graph.ts`、`schema.ts`、`evaluator.ts`、`kernel.ts`、`router.ts`、`server.ts`）；`packages/runtime/src/skills/oak.ts`：`oakSkill`、`runOakSkillStep`、`assertSkillOakPort`、`SKILL_OAK_ERRORS` | 本体与图可直接给 R2S 的“分层领域路径”与“类别约束”提供承载；实现时以既有 `oakSkill` 为唯一挂载方式 |
| API 技能 | `packages/runtime/src/skills/apiskill/`（`ingest.ts` 的 `ingestApiSkill` → `ApiCatalog`、`arazzo.ts` / `arazzo-runtime.ts`、`validate.ts`、`auth.ts`、`access-mapping.ts`、`rate-limit.ts`、`hitl-*.ts`、`toolcall.ts`、`planner.ts` 等 40 余个模块） | API2Skill 的后半段已存在；缺的是把 OpenAPI 作为“资源”接入前置产线并走同一套五门与导入 |
| 记忆契约 | `packages/specs`：`operon.memory.provider`、`MemorySchemaVersions`、`additive-within-major` 策略；`packages/runtime/src/agent/memory.ts`：`MemoryRecallRequest`（`contract` / `schema` / `scope` / `query` / `limit` / `ticket` / `owner` / `deviceId` / `context`）、`MemoryProposeRequest`、`MemoryProvider` | 请求形状里**没有** `sessionId`；会话连续性只能经 `context` 或新增可选字段承载（按 `additive-within-major`） |
| 记忆运行时与宿主 | `packages/runtime/src/agent/memory.ts`：`createMemoryRuntime`；`packages/node/src/memory.ts`：`createNodeMemoryHost`、`NodeMemoryHost`、`NodeMemoryBackend`；`packages/node/src/memory-cortex.ts`：`createCortexMemoryBackend` | 与宿主存储解耦；cortex 作为 backend 已有适配点 |
| 浏览器运行时与记忆 | `packages/browser/src/agent.ts`：`createBrowserAgentRuntime`（`run` / `recall` / `propose`）；`memory.ts`、`memory-cortex.ts` | 本地步骤 commit、`tool` / `run` 经 gateway 委托、回执重基 |
| 页面控制 | `packages/browser/src/page-control.ts` 等：`operon.browser.provider/1`、`operon.browser.snapshot/1`、`operon.browser.screenshot/1` | 已有截图与快照能力；无视觉模型与感知信封 |
| 节点 HTTP 与 `--serve` | `packages/node/src/http.ts`：`NODE_HTTP_ROUTES` 6 条（`GET /node/position`、`POST /node/append`、`POST /node/agent/delegate`、`POST /node/memory/{recall,propose,tickets}`）；`serve.ts`：`parseServeArgs`、`loadServeConfig`、`resolveServeOptions`、`startServe`；环境变量 `OPERON_SERVE_*` | 无 `skills` / `vision` / `model` / `session` 路由 |
| 二进制 | `packages/node/bin/operon-node`：job 模式 4 个 op（`capabilities`、`assemble`、`append`、`position`）+ `--serve` | 参数错退出 2、具名拒绝退出 1、成功退出 0 |
| 包平面（当前态） | `packages/node/src/assembly/package-plane.ts`：`createPackagePlane`、`parsePep723`、`parsePipReport`、`parseNpmListing`；`packages/node/src/errors.ts`：`E_NODE_PACKAGE_PLANE_INVALID`、`E_NODE_PACKAGE_RESOLVE` | 三类声明：`pip`（`--target <skill>/.operon/packages/python`）、`npm`（`npm install` + `npm ls --offline`）、`uv`（`uv run --no-project`）；`detect` 只认 `scripts/` 下 `requirements.txt`、`package.json` 与 `*.py` 的 PEP 723 块；`mount()` 只返回 `[{ source: scriptsDir, mode: 'read-only-overlay' }]` 与 `sbomDigest` |
| 外部技能导入 | `packages/node/src/assembly/external-skill-import.ts`：`createExternalSkillImport`、`EXTERNAL_SKILL_IMPORT_STAGES`（12 段：九阶段 + `install` + `ontology` + `memory`） | `install` 段在审批通过后调用 `plane.detect` / `resolve` / `mount`，结果放在 `packages: { sources, sbom, sbomDigest, mounts }`；`packages.mounts` 无任何下游消费者 |
| 沙箱请求与 provider | `packages/specs/src/index.ts` 的 `SandboxRunRequest` 与 `packages/runtime/src/sandbox/request.ts` 的 `RUN_REQUEST_FIELDS`（11 字段闭集）；`just-bash-provider.ts`（默认能力 `['shell','fs']`，环境在构造期固定，无 Python）、`monty-provider.ts`（默认能力 `['python','python-runtime']`，拒绝任何 mounts、无文件系统）、`registry.ts`、`gateway.ts`、`ports.ts`（`materialize` 未注入时报 `E_SANDBOX_MATERIALIZER_UNWIRED`） | 请求里没有 `environment`、`env`、`cwd`；`just-bash` 的 `mounts` 按字符串挂载点处理，与包平面产物的 `{ source, mode }` 对象形状不兼容；`createSandboxGateway` 只按 provider id 选择，无能力声明 |
| OWS 进程执行 | `packages/runtime/src/workflow/ows-process.ts`：`createOwsProcessRuntime`（`shell` / `script` / `container`） | shell 与 script 走 `spawnProcess`，环境是 `{ ...process.env, ...options.env }`，继承宿主全部变量；`container` 经 `dockerode` 懒加载并支持 `volumes` 绑定 |
| 契约与审计门禁 | `scripts/check-imports.mjs`（包边界、引擎互斥、导出面、浏览器安全图）、`audit-wiring.mjs`、`audit-capabilities.mjs`、`audit-contracts.mjs`、`fuzz-surfaces.mjs`、`check-language.mjs`、`check-packages.mjs`、`check-install.mjs`、`check-runner-config.mjs`、`coverage.mjs`（每文件四维 ≥ 95%） | `npm run check` 串起全部 |
| 宿主与基准 | `examples/host`：`createRuntimeHost`、`createResourceIngestHost`、`createSkillLearnHost`、`createSkillImproveHost`、`createBuildSurfaceHost`、`createAuditSurfaceHost`；`benchmarks/`：`apibank`、`bfcl`、`bfcl-web-search`、`browser-tasks`、`competitor-suites`、`evidence`、`judge-paired`、`memory-qa`、`restbench`、`tau2` | `memory-qa` 已含 LoCoMo 类问答；无 proactive、无 R2S、无 vision |

### 1.3 缺口（本文要补的全部内容）

| 编号 | 基线缺失 | 归属章节 |
| --- | --- | --- |
| G1 | 无感知信封（行级文本 / 控件 diff、dHash 关键帧、变化触发、空观测抑制、压缩度量） | §3.1、§4.2 |
| G2 | 无主动式开关/控制器、无双端 fork 组合、无 write-behind、无已说账本与权威字段 | §3.2–§3.4、§4.2–§4.3 |
| G3 | 无 `operon.vision.text/1` 契约、无 provider 注册表、无 Florence-2 / OpenAI 兼容 / 宿主自定义适配器 | §3.5、§4.4 |
| G4 | 无权重 descriptor、无下载器与同源代理、无 `models` 子命令、无发布脚本 | §3.6、§4.5 |
| G5 | 无 Skills 管理面主动式（建议 / 蒸馏 / 健康） | §3.7、§4.6 |
| G6 | 无 Resource2Skill 前置段：无多类资源连接器与证据抽取、无蒸馏端口、无五门、无多模态包格式 | §3.8、§4.7 |
| G7 | 无 Skill2Skills 文档与代码工具：无 lint、无确定性修复、无自然语言扩展、无改写端口、无验证门控轨迹优化 | §3.9、§4.8 |
| G8 | 无动态模型选择契约、选择器、advisor 适配器 | §3.10、§4.9 |
| G9 | 无模型发布工作流与发布脚本 | §3.11、§4.5 |
| G10 | 无 skills plane 组装根；`NODE_HTTP_ROUTES` 仅 6 条；`operon-node` 仅 4 个 job op；`--serve` 只挂 position/append/delegate/memory | §3.12、§4.11 |
| G11 | `createBrowserAgentRuntime` 无 `proactive` / `vision` / `perceive` / `consult` | §4.2–§4.4 |
| G12 | 无感知 / 主动式 / R2S 的权威评估脚本与基准臂 | §6.2、§6.3、§4.12 |
| G13 | 无会话连续性：`MemoryRecallRequest` 无 `sessionId`、`runtime` 无会话账本、技能管线无会话 provenance、playground 无会话视图 | §3.3、§3.13、§4.10 |
| G14 | 无 E2E 注册矩阵与跨层场景脚本 | §6.2、§4.12 |
| G15 | 无“宿主自定义模型”文档与示例（现有宿主示例不含 vision / distill / rewrite 注入） | §5.5、§4.12 |
| G16 | 包管理器只有 `pip` / `npm` / `uv` 三源；`pnpm-lock.yaml` / `yarn.lock` / `bun.lock` 被误判为 npm，其余（`pyproject.toml`+`uv.lock`、`poetry.lock`、`Pipfile.lock`、`pdm.lock`、`pipx`、`conda` / `mamba`、`environment.yml`）被静默无视 | §3.15、§4.13 |
| G17 | 解析期会执行技能代码（`uv run`）；npm 安装不传 `--ignore-scripts`（行为随宿主 npm 版本漂移）；pip 允许 sdist 且带 `--no-build-isolation`；无锁文件强制、无哈希要求、无锁漂移校验 | §3.15、§4.13 |
| G18 | 依赖装进技能目录（`scripts/node_modules`、`<skill>/.operon/packages/python`），无内容寻址环境仓库、无只读、无 atomic 物化、无 manifest 校验、无 GC、无共享去重 | §3.16、§4.14 |
| G19 | 包平面产物未被沙箱消费：`mounts` 形状不兼容且无消费者；`SandboxRunRequest` 无环境字段；`just-bash` 无 Python、`monty` 无文件系统；`materialize` 端口未接线 | §3.16、§4.14–§4.15 |
| G20 | OWS 宿主 shell / script 继承全部 `process.env`；`container` 的 `volumes` 无只读约束校验 | §3.16、§4.15 |
| G21 | provider 无能力声明（`describe`），网关无法按“环境绑定 / rootfs / Python 运行时”筛选；无容器参考 provider；无包管理 / 环境的 HTTP 路由与二进制 op | §3.16、§4.14–§4.15 |

### 1.4 基线门禁核对（对 `efb16a3` 实跑）

| 命令 | 结果 |
| --- | --- |
| `npm run build`（`tsc -b`） | 退出 0 |
| 完整测试（`packages/*/test/*.test.{mjs,ts}`、`packages/runtime/test/*/*.test.ts`、`examples/host/test/*.test.ts`、9 个 `benchmarks/*/test/*.test.ts`） | 5,490 项；本机 5,486 通过 / 3 跳过 / 1 失败（容器用例对 Docker Hub 拉取超时，`net/http: TLS handshake timeout`，重跑同一用例仍因外网不可达失败）；`AgentiX-E/operon-docs` 第 326 轮 CI 记录同一提交为 5,487 通过 / 0 失败 / 3 跳过、覆盖率 418 源文件四维 ≥ 95% |
| `scripts/coverage.mjs` | 阈值：每文件字节 / 分支 / 函数 / 行四维 ≥ 95%，无 mock、无排除；新模块逐文件达标 |

---

## 2. 外部研究：论文、竞品与基准（借什么、不借什么）

### 2.1 Resource2Skill（arXiv:2606.29538，微软）

- **可借**：四类资源的证据抽取分工；多模态技能条目结构（分层路径 + 文本 + 视觉 + 代码 + 元数据 + provenance）；五道确定性门；可执行性失败降级为参考型；分层 Wiki 优于扁平库（论文消融）；技能库收益在约 200 条后趋平（提示要做选择而非堆量）；在线补取只针对“离线库覆盖不到的能力”，作为受控补丁而非默认检索路径。
- **不借**：把蒸馏绑死在某一家云端视觉模型；把执行后端做成它那套 MCP 域服务器（operon 用 `SkillWiki` + `apiskill` + 宿主技能执行面）；把领域树写死（由宿主注入领域树，核心只认 `domainPath` 字符串数组）。
- **对齐注意**：论文报告的是“技能对下游任务分”的效应（+11.9pp 均值、26/28 单元胜出、7 域每域 80 匹配任务、四个模型后端），因此 operon 的 R2S 验收不能只报“导入成功率”，必须同时报“有无技能的对照任务分”。

### 2.2 SkillOpt（arXiv:2605.23904，NeurIPS 2026）与 SkillLens

- **可借**：把技能文档当作可训练外部状态：`rollout → reflect → aggregate → select → update → evaluate`；有界文本编辑（add / delete / replace）；**held-out 验证门控**（只有验证分严格提升才接受）；被拒编辑缓冲；慢速元更新；最终产物是 300–2,000 token 的 `best_skill.md`，部署时零额外模型调用。
- **不借**：训练循环所需的完整评估环境依赖（operon 只提供可选的“轨迹驱动优化”端口，由宿主给回放集与评分器）；不把自动优化结果直接写进 wiki（必须经 review 与审批）。

### 2.3 主动式助手：MemoProAgent / MemoProBench（arXiv:2610.22671）与相邻工作

- **MemoProBench**：自我中心视频 + 跨年个人记忆（平均约 61.8 万 token，干扰密集）+ 人工核验的触发窗口；内容与时机联合评分。关键观察：给神谕证据时强模型可达 96%，让模型自己选时机掉到 38%，再把神谕证据换成检索掉到 15%；说明“内容召回”与“时机判断”缺一不可。MemoProAgent 无训练下严格准确率 37.5%（27B 级开源模型）/ 38%（闭源模型），RL 后 42.4%。
- **可借**：触发窗口 + 内容/时机联合的评分口径；图组织记忆 + “值得打断才放行”的门控；抑制过早与重复触发。
- **不借**：用 RL 改权重（operon 不做训练）；单模型端到端判定（operon 用确定性门控 + 可选模型增强）。

### 2.4 主动过程辅助与多方可插话

- **PWR / Pro²Bench（arXiv:2606.04970）**：给出可复用的决策点级指标——Interrupt F1、Silent F1、Turn Macro-F1、PQS（按相关性 / 具体性 / 可执行性 / 简洁性 1–5 打分并归一）；核心思想是把“计划状态”显式化并随观察更新（Plan → Watch → Recover）。
- **多方可插话基准**：给全历史时最佳插话点准确率 57.8%，在线决策降到 19.0%；模型倾向过早介入。**启示**：在线时机判断必须有“等待”成本与早触发惩罚，不能只奖励“说了对的”。
- **Deepnote Agent Initiative Benchmark**：模拟公司 Slack 环境中考察“是否介入、说什么、何时沉默”，显示多数模型倾向不必要地介入。**启示**：负样本（应沉默）必须与正样本同权进入验收。

### 2.5 记忆基准（供 §6.3 协议使用）

| 基准 | 测什么 | 对 operon / cortex 的用途 |
| --- | --- | --- |
| LoCoMo（arXiv:2402.17753） | 长程对话（最多 35 个 session）的 QA、事件摘要 | 回归门禁：主动式开启不得让 memory-qa 退化（基线已接 `benchmarks/memory-qa`） |
| LongMemEval（arXiv:2410.10813，ICLR 2025） | 500 题、五类长期记忆能力：信息抽取、多会话推理、时间推理、知识更新、弃答 | 跨 session 记忆验收主基准 |
| MemBench | 事实性 / 反思性记忆，参与 / 观察两类场景，效果 / 效率 / 容量三维 | 区分“看见的观测”与“用户说的事实”两类记忆 |
| MemoryBench | 从显式与隐式用户反馈学程序性记忆 | 技能管线的“技能使用结果 → 改进”闭环验收 |
| MemoryAgentBench | 增量多轮交互中的记忆更新 | 同 session 多轮连续性验收 |
| BEAM / MemoryArena | 百万级 token 长程对话；相互依赖的多会话任务 | 长程与行动耦合的上限压力测试 |
| DolphinBench | 多年对话历史驱动的工具动作 | 长任务里“记忆决定动作”的端到端验证 |

注意：这些基准的公布分数使用不同答题模型、判定模型与检索设置，**不能直接横比**。验收必须在同一 harness、同一答题模型与判定模型下复跑（§6.3 的“同口径”要求）。

### 2.6 竞品记忆系统（架构借鉴与边界）

- **Mem0**：结构化抽取 + 向量与图混合检索；启示是“写入前抽取与去重”。
- **Zep / Graphiti**：时序知识图谱（边上带有效时间）；启示是“事实有时间有效区间”，cortex 的观测与承诺需带时间语义。
- **MemOS / EverOS**：把记忆当操作系统（分层、可装载）；启示是“记忆分区与预算”，不借其托管服务依赖。
- **A-MEM**：笔记链接与动态索引；启示是“写入时建立关联”，但 operon 侧只在 cortex 内做，不在浏览器侧做。

### 2.7 浏览器与 GUI 基准

`benchmarks/browser-tasks` 已有浏览器任务目录；感知层验收采用“固定控制页 + 8 类事件 + 18 ticks”的确定性夹具，与 GUI 基准的截图成本结构对齐；视觉只在 DOM 盲区启用，不做逐帧全量上报。

### 2.8 不借清单（明确拒绝）

- 不把原始 HTML、原始视频帧、原始截图字节默认持久化进记忆。
- 不在浏览器侧维护第二套权威记忆（与基线“服务端权威”冲突）。
- 不让模型直接改工作流状态或技能库（基线原则：模型提议、确定性代码裁决）。
- 不引入运行时 CDN 直连权重下载（浏览器直连 GitHub Release 受 CORS 与单文件体积限制，默认走同源代理 + 校验）。
- 不引入需要训练循环的重型框架；不引入把模型名写进契约常量的封装。

---
## 3. 目标设计：机制与契约

> 本节全部内容是**目标规格**。基线中除 §1.2 列出的对接点外都不存在；命名、schema 字符串与默认值是实现时唯一的权威定义，实现会话不得自行改名（`scripts/audit-contracts.mjs` 与 §6 的测试会逐条断言）。

### 3.1 感知信封（契约 `operon.perception/1`）

**输入**：浏览器侧每个 tick 的一次快照（`visibleText`、行列表、可交互控件列表、原始 HTML 字节数、节点数）+ 截图字节 + dHash。

**输出**：`PerceptionEnvelope`（`packages/specs` 纯类型 + `normalizePerceptionEnvelope`）：

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `schema` | `'operon.perception/1'` | 常量 |
| `tick` | 非负整数 | 递增，由调用方给 |
| `url` / `title` | string | 去凭据、截断到 512 字符 |
| `visibility` | `'full' \| 'partial' \| 'hidden'` | 仅 `full` 允许进入门控放行 |
| `text` | 顶层可见文本（≤ 4,096 字符） | 超出截断并标记 `truncated: true` |
| `changes` | `{ text: { added[], removed[], updated[] }, controls: [{ ref, name, value?, disabled? }] }` | 单条变更文本截断 900 字符 |
| `keyframe` | `{ digest: <dHash 64 位十六进制>, bytes, changed: boolean } \| null` | 只存摘要与字节数，不存图像 |
| `signals` | `{ domChanged, frameChanged, nodeCount, htmlBytes }` | 统计口径 |
| `digest` | 规范化序列化后的 SHA-256 | 记忆写入与去重键 |

**算法（确定性、无模型）**：

1. 每 tick 抓取快照；比较上一 tick 的行集合得到 `added` / `removed` / `updated`；比较控件值 / 禁用态得到 `controls` 差异。
2. 截图计算 9×8 dHash；与上一关键帧汉明距离 ≥ 6（`FRAME_THRESHOLD`）记为关键帧变化。
3. 无文本变更、无控件变更且无关键帧变化 → **不发射**（空观测抑制）；有变化才发射。
4. 发射前按 `digest` 去重：同一 `digest` 在窗口内只写一次记忆。

**不变量**：原始 HTML、原始图像字节不入记忆；`visibility != 'full'` 时信封只能用于展示，不得触发发言（§3.4）。

### 3.2 双端主动式 Loop

**形态**：浏览器本地分支（`local-prefilter`）与节点权威分支（`remote-recall`）在同一个 `fork` 里并行；复用基线 `createBrowserAgentRuntime.run`、`agent.delegate` 与回执重基语义，增量只是**主动式路由与权威字段**。

| 环节 | 规则 |
| --- | --- |
| 本地分支 | 只看本地近端记忆与当前观测；产出候选预过滤结果；不写权威状态 |
| 远端分支 | 经 `agent.delegate` 带 `memory` 查询；权威 decision 由节点给出；携带 `authority`（单调递增） |
| 过期拒绝 | 回执 `authority` 小于当前值 → 既有 `E_AGENT_HOST_AUTHORITY_STALE`，丢弃本地结果并重基 |
| 远端拒绝 | 节点明确拒绝 → 既有 `E_REMOTE_DENIED`，只保留本地分支输出 |
| 重放缓存 | 以 `opId` 为键缓存委托结果，重跑不重复委托 |
| ticket | 每次决策前 `issueTicket`（单次兑换）；缺失时仅本地降级，不报错 |

**结果对象**（`ProactiveConsultResult`，`status` 闭集）：

`{ status: 'disabled' | 'already-spoken' | 'low-confidence' | 'gate-declined' | 'speak', envelopeDigest, loopDigest?, recalled: { local, remote, total }, message?: string }`

### 3.3 记忆对接（cortex 为记忆层）与会话连续性

- **写入**：观测信封按 `digest` 去重后 `propose`；`propose` 结果（`admitted` / `duplicate` / `rejected`）计入 census 用于对账。
- **读取**：`recall` 走 `operon.memory.provider`（远端 + 可选本地）；**write-behind**：先召回、后写当前观测，避免当前观测占满 top-1。
- **会话连续性**（R4）：`MemoryRecallRequest` 与 `MemoryProposeRequest` 现无 `sessionId` 字段，按基线 `additive-within-major` 策略在 `context` 内约定结构化键（不改顶层 schema）：

```ts
// context 内的会话键（specs 导出 normalizeSessionContext）
interface SessionContext {
  sessionId: string;            // 会话标识；由运行时生成或宿主传入
  turn?: number;                // 该会话内序号；写入时必填，读取时可选
  scope?: 'session' | 'cross-session' | 'all'; // 读取范围，默认 'all'
  beforeTurn?: number;          // 只读该序号之前的轮次（避免当前轮自回显）
}
```

- **作用域语义**：`scope: 'session'` 只在同 `sessionId` 内检索；`'cross-session'` 在同 `owner` + `deviceId` 下跨会话检索（由 cortex 的会话视图实现，见配套文档）；`'all'` 为两者并集，默认值保持基线行为等价（无 `sessionId` 时等同基线）。
- **写入顺序**：同一轮先 `recall`（带 `beforeTurn`）→ 生成回复 → `propose`（带 `turn`）；下一步的 `recall` 才能看见本轮写入（write-behind 语义）。
- **披露**：只经 `enrichRequest` 注入；禁止调用方自行拼 `memory` 字段（基线已拒绝）。
- 记忆层内部结构（开环账本、写入门、生命周期、跨会话摘要）由 cortex 文档规定，operon 侧不复制。

### 3.4 决策与输出协议

门控顺序（除显式 opt-in 的模型门控外全部确定性）：

1. 开关关闭 → `disabled`（不调用 `memory.recall`，不调用 gate）。
2. 已说账本命中（`sessionId` + `envelopeDigest` + `loopDigest`）→ `already-spoken`。
3. `visibility !== 'full'` 或置信度 < `minConfidence`（默认 0.8）→ `low-confidence`。
4. 词法预过滤（默认启用）：消息必须包含 `open loop:` 且目标词覆盖率 ≥ 0.4，否则 `gate-declined`。
5. 可选模型门控（宿主注入 `gate`，返回 `SPEAK` / `SILENT`）→ `gate-declined` 或 `speak`。
6. `speak` 后写入已说账本；`setEnabled(false)` 后账本保留，重开不重复同一句。

**可观测口径**：`fires/clip`、五态计数（`speak / gate-declined / low-confidence / already-spoken / disabled`）；`over-trigger`（负样本发言）、`early`（未到期前发言）、`late`、`missed` 由 §6.3 的评估脚本按决策点判定。

### 3.5 多模态视觉文本通道与可插拔 provider 契约（`operon.vision.text/1`）

**目标**：把“看图说话”抽象成与模型无关的端口，使 Florence-2（本地 ONNX）、Qwen2.5-VL（本地或自托管）、GPT-4o 级（云端 OpenAI 兼容）以及宿主自定义视觉模型都通过同一契约接入；蒸馏与改写共用同一套 provider 基础设施。

**契约**（`packages/specs` 新增段，零导入零 I/O）：

- provider：`{ id: string, contract?: 'operon.vision.text/1', modelId?: string, kind?: 'local' | 'remote' | 'custom', capabilities?: VisionCapability[], load?(): Promise<unknown>, annotate(input: VisionInput, request?: VisionRequest): Promise<VisionAnnotation> }`
- `VisionCapability` 闭集：`'caption' | 'ocr' | 'labels' | 'regions' | 'grounding'`；未声明时默认只请求 `['caption']`。
- `VisionInput`：`{ kind: 'image', source: { path?: string, url?: string, bytes?: Uint8Array }, mediaType?: string } | { kind: 'frames', frames: VisionInput[], timestamps?: number[] }`（帧序列用于视频关键帧）。
- `VisionRequest`：`{ tasks: VisionCapability[], maxTokens?: number, locale?: string }`。
- 标注：`{ schema: 'operon.vision.annotation/1', providerId, capabilities, caption?, ocr?: [{ text, box? }], labels?: string[], regions?: [{ label, box }], grounding?: [{ label, box }], confidence? }`；`normalizeVisionAnnotation` 拒绝非法输出（`invalid-annotation:<path>`）。
- 状态与原因闭集：`disabled`（`switch-off`）、`absent`（`no-loader` / `load-failed:<msg>` / `no-provider`）、`ready`、`degraded`（`task-failed:<msg>` / `invalid-annotation:<path>`）。

**三类内置适配器（都只依赖注入的推理入口，核心包不导入推理框架）**：

| 适配器 | 位置 | 能力 | 推理入口 |
| --- | --- | --- | --- |
| `createFlorence2VisionProvider` | `packages/browser/src/vision-provider.ts`（也可被 node 侧复用为纯包装） | `caption` / `ocr` / `labels` / `regions` / `grounding`（按任务 token） | 宿主注入 `runner`（浏览器 `onnxruntime-web`；服务端 `onnxruntime-node`） |
| `createOpenAICompatibleVisionProvider` | `packages/node/src/assembly/vision-provider.ts` | 以上全部，取决于模型与提示 | `baseUrl` + `apiKey` + `model` 的 chat completions，图像以 `image_url` data URL 传入，要求模型返回 JSON 标注 |
| 宿主自定义 | 宿主任意位置 | 任意子集 | 实现 `annotate` 即可；经 `createVisionProviderRegistry` 注册 |

**注册表与解析**（`createVisionProviderRegistry(providers, options?)`）：

- `register(provider)`：`id` 重复即拒绝（`E_VISION_PROVIDER_DUPLICATE`）；`annotate` 缺失即拒绝（`E_VISION_PROVIDER_SHAPE`）。
- `resolve(request)`：按 `providerId` 精确取；否则按所需能力取可行集，交给 `operon.model.select/1`（`kind: 'vision'`）排序取首个；无可行集 → `absent`（`no-provider`）。
- 失败闭集：`load` 失败 / 超时（默认 30,000 ms）→ `absent`（`load-failed:<msg>`）；`annotate` 抛错或超时 → `degraded`（`task-failed:<msg>`）；返回不符合 schema → `degraded`（`invalid-annotation:<path>`）。**任何失败都返回原观测不变**。

**本地候选模型矩阵（公开 ONNX 产物，供 descriptor 选用）**：

| 模型 | 规模 | ONNX 来源与形态 | 许可 | 浏览器（onnxruntime-web） | 服务端 CPU（onnxruntime-node） | 适用 |
| --- | --- | --- | --- | --- | --- | --- |
| Florence-2-base-ft | 0.23B | `onnx-community/Florence-2-base-ft`，四子模型（`vision_encoder` / `encoder_model` / `decoder_model_merged` / `embed_tokens`），有 q4 / q4f16 / int8 / fp16 变体；官方演示以 fp16 约 460 MB 在 WebGPU 运行 | MIT | 需 WebGPU（shader-f16）；WASM 回退慢但可用 | 可（q4 体积最小） | 任务 token 切换 caption / OCR / 检测 / 区域描述 / grounding，接口与契约能力一一对应 |
| Qwen2.5-VL-3B-Instruct（ONNX） | 3B | `onnx-community/Qwen2.5-VL-3B-Instruct-ONNX`，q4f16 约 2.9 GB，动态分辨率 | Apache-2.0 | 需 WebGPU 且显存足够（非默认） | 可（慢，需大内存） | 密集文字、表格、图表、文档问答 |
| LFM2.5-VL-3B（ONNX） | 3B | `LiquidAI/LFM2.5-VL-3B-ONNX`，官方多档量化（q4 约 2.9 GB，fp16 约 6.8 GB），128K 上下文 | LFM Open License v1.0（商用有条件） | WebGPU | 可 | 长输出、多语种 |
| Moondream2 级（<2B） | <2B | 社区 ONNX 导出 | 视模型卡 | 可 | 可 | 极轻量单图描述 |
| 云端多模态（GPT-4o 级） | — | 无需本地权重；OpenAI 兼容 chat completions | 服务条款 | 不经浏览器（密钥在节点） | 经节点代理 | 高难推理、文档结构化、长指令 |

**选型结论**：默认本地方案取 **Florence-2-base-ft 的 q4 变体**（MIT、体积最小、任务 token 与五项能力天然对齐、浏览器与服务端同一份权重）；需要高精度 OCR / 文档 / 表格时由 `operon.model.select/1` 选到 Qwen2.5-VL-3B（服务端 CPU 或 GPU），或经 OpenAI 兼容 provider 选到云端多模态模型。模型清单与哈希写入 descriptor（§3.6），不在代码里写死。

**下游消费**：`packages/runtime/src/skills/visual.ts` 的 `visualResourceFromFrames(frames, options)` 把帧标注转成 `visual` 类型 `Resource`，接入基线 `candidateFromResource` → 四道 gates → `SkillWiki` → `createSkillDispatcher`。

### 3.6 权重托管、下载器与发布（对齐 timesfm-ts 的运行时下载模式）

参考 `AgentiX-E/timesfm-ts` 的做法（流式下载、代理、SHA-256 校验、平台缓存目录、跨平台解压、`ProxyAuthError / DownloadError / ChecksumMismatchError` 错误层级、`setup` 子命令、GitHub Release 优先并回退 Hugging Face、Node 用 `onnxruntime-node`、浏览器用 `onnxruntime-web` 的 WebGPU / WASM 自动回退），在 operon 落地为同构但独立实现：

- **descriptor**（入仓，不含权重）：`models/<modelId>.descriptor.json`，schema `operon.model.descriptor/1`：
  `{ modelId, family, license, source: { repo, revision }, files: [{ path, sha256, bytes }], archive: { name, sha256, bytes }, release: { repo, tag, immutableTag }, runtime: { browser?: { preferred: ['webgpu','wasm'], dtype }, node?: { executionProviders: ['cpu'] } }, capabilities: VisionCapability[], tokenizer?: { path, sha256 } }`
- **下载器**（`packages/browser/src/model-downloader.ts`，Node 与浏览器同构接口）：`createModelDownloader({ descriptor, sources, cache?, concurrency = 4, retries = 2, timeoutMs = 120000, proxy?, onProgress? })`
  - `sources` 有序：同源代理（默认）→ GitHub Release 资产 → Hugging Face（兜底）；任一源成功即停。
  - 流式写入（reader → 写流 / Cache Storage），不整包进内存；逐文件校验字节数与 SHA-256，任一失败即整批失败并清缓存；`ensure()` 二次调用命中缓存 0 请求。
  - 解压做路径穿越防护（拒绝绝对路径与 `..`）；错误类闭集 `ModelProxyAuthError`（407）、`ModelDownloadError`、`ModelChecksumError`、`ModelExtractError`。
- **同源代理**（`packages/node/src/model-proxy.ts` + 路由 `GET /node/models/<sha256>`）：流式代理，缓存头 `Cache-Control: public, max-age=31536000, immutable`，支持 `304`；上游令牌只在节点侧；按 `sha256` 白名单，不代理任意 URL。
- **加载器**：`createModelLoader({ downloader, modelFactory })` 只把校验过的文件交给宿主工厂；不加载模型本身。浏览器侧 `modelFactory` 用注入的 `onnxruntime-web` session，Node 侧用注入的 `onnxruntime-node` session。
- **解压**：发布资产为单个 zip；下载器用 `DecompressionStream('deflate-raw')` 解析 zip 中央目录逐条目解压（浏览器与 Node 通用、零依赖），Node 侧允许以系统 `unzip` / `7z` / PowerShell `Expand-Archive` 作为回退（与 timesfm-ts 的做法一致，不引入 npm 解压库）；解压前校验条目路径不含绝对路径与 `..`，解压后逐文件再校验 SHA-256。
- **权重从哪来（导出路径）**：优先使用社区已发布的 ONNX 产物（如上表）；没有现成 ONNX 的模型由发布者在离线环境用 `optimum-cli export onnx --model <repo> --task image-text-to-text` 导出，再用 `onnxruntime.quantization` 做动态量化（该工具链只在发布端使用，不进入 operon 依赖）；量化对密集小字 OCR 有精度损失（社区 Florence-2 INT8 卡已注明），因此 descriptor 必须同时列出 fp16 与量化两档并允许宿主按任务选择。
- **CLI 子命令**：`operon-node models list | verify | setup [--model <id>] [--cache-dir <dir>] [--proxy-url <url>] [--proxy-username <u>] [--proxy-password-file <path>]`。`verify` 只做校验不下载（用于 CI）；`setup` 下载 + 校验 + 解压到缓存目录。代理密码只从环境变量或文件读，不接受命令行明文回显。

### 3.7 Skills 管理面主动式（`OPERON_PROACTIVE_SKILLS`，默认关闭）

- `resolveProactiveSkillsSwitch` 与 `resolveProactiveSwitch` 同构；关闭态不调用注入的 `search`，不读轨迹，不计算健康信号。
- `createProactiveSkillSteward({ switch?, dispatcher?, wiki?, now?, minScore = 1, minConfidence = 0.5, cooldownMs = 60000, minNewTraces = 3, minSamples = 20, deprecateFailureRate = 0.5 })`，方法：`status` / `setEnabled` / `consider` / `reviewTraces` / `reviewHealth` / `recordOutcome` / `census`。
- 三个入口分别复用基线：`dispatcher.retrieve`（建议）、`dueDistill` + `induceSkill`（蒸馏提案）、`refineSignal`（健康）。
- 输出：建议走 `consider` 的分数阈值与冷却；蒸馏走 `propose`（只提案，不自动改写技能库）；健康给 `ok` / `propose-refine` / `propose-deprecate` 三态。
- 会话关联：`recordOutcome` 记录 `sessionId` 与 `turn`，供技能 provenance 与 SkillOpt 轨迹使用（§3.13）。

### 3.8 Resource2Skill 全管线（前置段 + API2Skill）

**资源类型闭集**：`article` / `repository` / `video` / `artifact` / `api`。

**阶段**（前置 4 段 + 基线 9 段 = 13 段；实现时必须按 `SKILL_IMPORT_STAGES` 计算总数，不得硬编码）：

| 段 | 名称 | 职责 |
| --- | --- | --- |
| 1 | `evidence` | 确定性抽取（无模型、无网络、无时钟）：按资源类型分派——`article` 抽标题层级、段落、代码块；`repository` 抽文件清单、入口、可执行片段、依赖；`video` 抽采样帧与时间戳（cap 帧数，不存原视频）；`artifact` 抽视觉样例与对照说明；`api` 抽 OpenAPI 操作、参数签名、认证与示例 |
| 2 | `distill` | `SkillDistillProvider = { id, contract?: 'operon.skill.distill/1', modelId?, capabilities?: ('text' \| 'image')[], distill(request): Promise<SkillDistillCandidate> }`；内置 `createDeterministicDistillProvider`（零模型）与 `createOpenAICompatibleDistillProvider`（`image_url` 多模态载荷）；输出经 `normalizeSkillDistillCandidate` |
| 3 | `accept` | 五道确定性门，顺序固定：`completeness` → `provenance` → `deduplication` → `modality-consistency` → `structural-executability` |
| 4 | `package` | 物化多模态 wiki 目录：`SKILL.md`、`meta.json`（`domainPath`、`kind`、`verification`、`provenance`）、`references/overview.md`、`source/manifest.json`，按内容存在 `scripts/`、`assets/visual.md`、`api/operations.json` |
| 5–13 | 基线九阶段 | `ingest → declare → manifest → normalize → gates → review → project → index → evidence` |

**五门语义（与 Resource2Skill 对齐并适配基线）**：

| 门 | 通过条件 | 失败 |
| --- | --- | --- |
| `completeness` | 技能名、描述、适用条件、步骤、至少一个来源证据；`api` 还需至少一个操作 | 拒绝 `E_ACCEPT_COMPLETENESS` |
| `provenance` | 每条步骤与代码块可回溯到 `source/manifest.json` 中的资源片段（段落号 / 文件路径 / 时间戳 / 操作 id），缺一条即失败 | 拒绝 `E_ACCEPT_PROVENANCE` |
| `deduplication` | 与 `SkillWiki` 既有条目按规范化正文 + 标题 + 操作集合的摘要不重复；重复返回已有引用 | 拒绝 `E_ACCEPT_DEDUPLICATION` |
| `modality-consistency` | 声明 `visual` 的条目必须有视觉标注或帧证据；未声明不得出现视觉附件；`api` 条目必须有过 schema 校验的操作 | 拒绝 `E_ACCEPT_MODALITY` |
| `structural-executability` | 代码块 / `scripts/**` 可解析、依赖声明完整、无禁用模式（`eval`、`child_process`、`curl \| sh`、`rm -rf`、凭证形状）；`api` 条目操作可被 `apiskill` 的校验器接受 | **不拒绝**：`kind` 降级为 `reference`、`verification` 标为 `unverified-code`，清除可执行操作（`allowedOps` 只留 `read`） |

**API2Skill 的接入方式**：`api` 资源的 `evidence` 段直接调用基线 `ingestApiSkill` 产出 `ApiCatalog`（不重复解析 OpenAPI）；`package` 段把 `ApiCatalog` 的操作投影为 `api/operations.json` 并作为 `extras` 交给基线导入，执行走既有 `apiskill` 的 `arazzo-runtime` / `toolcall` / `hitl-*`。因此 API2Skill 不需要新的执行层，只需要前置段把它纳入同一套五门与 provenance。

**蒸馏 provider 规则**：请求含 `{ resourceKind, evidence, domainTree, constraints: { maxChars, maxSteps }, images?: VisionAnnotationRef[] }`；输出必须是候选技能 JSON（`normalizeSkillDistillCandidate` 校验）；模型失败/超时/畸形输出 → `E_SKILL_DISTILL_PROVIDER` 或 `E_SKILL_DISTILL_CANDIDATE`；**模型输出永远先归一化再受确定性门判定**。

**在线补取**：离线 wiki 覆盖不足时，允许对单个新资源跑同一前置段并进入 `review`（不自动 `approve`）；由宿主显式批准后才进 wiki。默认关闭在线补取。

**错误码闭集**：`E_RESOURCE_SOURCE`、`E_RESOURCE2SKILL_TIMEOUT`、`E_SKILL_DISTILL_PROVIDER`、`E_SKILL_DISTILL_CANDIDATE`、`E_ACCEPT_COMPLETENESS`、`E_ACCEPT_PROVENANCE`、`E_ACCEPT_DEDUPLICATION`、`E_ACCEPT_MODALITY`、`E_ACCEPT_EXECUTABILITY`（仅用于显式要求可执行却又不允许降级的调用）、`E_SKILL_REVIEW_REQUIRED`、`E_SKILL_NO_LIFT`（后两个沿用基线）。

### 3.9 Skill2Skills 文档与代码工具（`operon.skill.rewrite/1`）

**操作闭集**：`SKILL2SKILLS_OPERATIONS = ['validate', 'fix', 'optimize', 'extend', 'import']`；其中 `optimize` 与 `extend` 可选走模型改写（`SKILL_REWRITE_OPERATIONS`）。

| 操作 | 输入 | 输出与行为 |
| --- | --- | --- |
| `validate` | `{ text, files? }` | `{ ok, errors, warnings, diagnostics: [{ code, severity, path? }], metrics: { chars, words, steps, codeBlocks, sections, descriptionChars } }`。检查：frontmatter 合法性、正文结构、编号步骤、代码围栏、JS/JSON 语法、危险模式、相对链接存在性、脚本文件清单与依赖声明。诊断码闭集 19 个 `E_SKILL_DOC_*`，干净文档零误报 |
| `fix` | `{ text, files? }` | 仅做确定性修复：`trim-description`、`dedupe-step`、`renumber-steps`、`whitespace`、围栏闭合、脚本块缩进；幂等、逐字节确定；不调用模型 |
| `optimize` | `{ text, files?, rewriter?, instruction? }` | 先 `fix`；若注入 `rewriter`（`SkillRewriteProvider`）则把“文档 + 诊断 + 可选指令”交模型重写，输出必须保持技能名并通过确定性复验（校验 + 代码语法 + 危险模式）；否则返回 `fix` 结果 |
| `extend` | `{ text, files?, instruction, rewriter? }` | `planSkillExtension(instruction)` 产出计划（意图闭集 `step / section / capability / code / tag / generic`），`applySkillExtension` 确定性落盘；要求新增代码能力时生成 `scripts/` 文件并走代码复验；重复执行幂等 |
| `import` | `{ text, files?, extras?, approve?, lift?, author? }` | 先 `validate`；通过后物化到系统临时目录（前缀 `operon-s2s-`）调用基线 `createSkillImport` 走九阶段；结束后清理临时目录；拒绝码沿用基线 |

**代码级校验（端口化，避免核心依赖解析器）**：

- `CodeCheckPort = { check(source: string, language: 'js' | 'json'): CodeCheckResult }`。
- 默认装配：Node 侧用 `node:vm` 的 `Script` 做**只编译不执行**的语法检查（JSON 用 `JSON.parse`）；
- 浏览器 / 纯核心不引入 `node:*`：`runtime` 侧只做确定性词法检查（围栏配对、括号配平、危险模式、声明清单），语法级复验由 `node` 侧端口完成。`validateSkillDocument` 接受注入端口，未注入时只做词法级检查并在 `diagnostics` 中标注 `syntax: 'unchecked'`。

**可选：验证门控的轨迹优化（SkillOpt 口径）**：

- `optimizeSkillFromTraces({ text, traces, evaluator, heldOut, budget })`：`traces` 为带分数的执行轨迹（来自 §3.7 的 `recordOutcome` 与 §3.13 的会话账本）；`evaluator` 为宿主的评分端口（held-out 集）；每轮只产出**有界编辑**（add / delete / replace，单轮最大编辑数与字符预算可配），只有 held-out 分严格提升才接受，被拒编辑进入缓冲避免重复提案。
- 该操作**不写 wiki**：产物是候选文档，交回 `validate` → `import` 的审批路径；默认关闭，需宿主显式启用并注入评估器。

### 3.10 动态模型选择（`operon.model.select/1`）

- 请求 `{ kind: 'vision' | 'distill' | 'rewrite', candidates: ModelCandidate[], features?, constraints? }`；候选 `{ id, modelId, available, costTier, qualityTier, latencyMs, capabilities[], remote }`；约束 `{ offline?, maxLatencyMs?, minQualityTier?, maxCostTier?, requiredCapabilities?, needOcr?, needCaption?, maxCandidates = 32 }`。
- 计划 `{ schema: 'operon.model.select/1', kind, chosenId, fallbackIds, confidence, reason, source: 'heuristic' | 'llm', advisorId?, fallback? }`。
- 选择链（`createModelSelector({ advisor?, advisorTimeoutMs = 2000, cacheSize = 16 })`）：硬过滤（不可用、离线约束下的 `remote`、缺失必需能力、超延迟预算、低于质量下限）→ 确定性评分 → 可选 advisor → 可行集校验 → 失败回退启发式 → 请求散列缓存。
- 失败闭集：`E_MODEL_SELECT_REQUEST`（`empty-candidates` / `duplicate-id` / `too-many-candidates` / `no-eligible-candidate`）；advisor 回退标注 `advisor-invalid-plan` / `advisor-error` / `advisor-timeout`。
- advisor 适配器：`createOpenAICompatibleModelAdvisor({ id, baseUrl, apiKey, model, timeoutMs, fetchImpl? })`，`temperature: 0`，限制输出 token，错误消息脱敏；宿主可直接注入 `ModelAdvisor`。
- 绑定：`selectModelBinding(selector, slot)` 把选择结果绑到具体引擎；`createResource2SkillImport` 与 `createSkill2Skills` 支持 `modelSelector` 与 `distillModels` / `visionModels` / `rewriteModels`，把 `selection` 记入结果，未配置时行为与基线逐字段一致。

**参照 timesfm-ts 的分层**：`AgentiX-E/timesfm-ts` 的多模型编排把路由分成四层——确定性离线启发式（默认）、可训练轻量路由、受限工具型 agentic advisor、与 provider 无关且带严格校验与回退的 LLM advisor。operon 采用其中的第 1 层与第 4 层（默认启发式 + 可选 LLM advisor + 严格校验 + 回退），不引入第 2 层的训练面与第 3 层的工具循环，因为 operon 的候选集由宿主显式给出、决策本身不需要多步工具调用。

**是否引入 LLM 启发式选择器：结论与理由**

| 方案 | 支持点 | 反对点 | 决定 |
| --- | --- | --- | --- |
| 纯确定性启发式（默认） | 零网络、可重放、微秒级、可审计 | 对未见候选组合与多目标权衡不敏感 | **保留为默认与最终权威** |
| LLM advisor（opt-in） | 能处理未见组合、按自然语言特征权衡成本/质量/延迟；与 timesfm-ts 的“provider-agnostic LLM advisor + 严格校验 + 回退”模式一致 | 非确定、有延迟与成本、端点可能截断输出（`finish: 'length'`）或返回不可行计划 | **引入为可选层**：只在硬过滤后的可行集内选择，输出必须通过校验；任何异常回退启发式并标注原因 |
| 学习型路由（可训练的轻量模型） | 无网络、可离线更新 | 需要训练数据与评估集，超出本仓定位 | **不引入**（timesfm-ts 有 learned router；operon 不重复其训练面） |

### 3.11 模型发布工作流

- `scripts/publish-model-release.mjs`：读 descriptor → 逐文件校验字节数与 SHA-256（或校验已构建压缩包）→ 输出/执行 `gh release` 命令；`--dry-run` 只打印不执行。
- `.github/workflows/model-release.yml`：`workflow_dispatch`，输入 `model` / `force` / `dry_run`；job：`check`（descriptor schema、许可、`check-runner-config`）→ `fetch`（从 `source.repo` 按 `revision` 取文件，校验后打包为 `<modelId>-<revision 前 12 位>.zip` 并产出 `manifest.json`）→ `test`（在 runner 上加载校验集做确定性冒烟，逐字节对比固定输出或数值容差）→ `release`（不可变 tag 只创建不覆盖；滚动 tag 才 `--clobber`）→ `smoke`（`gh release view` 核对资产数量与字节数，再走 `models verify` 校验下载回的资产）。
- 权限与密钥：只用 `github.token`；文件内零密钥字面量；如需 Hugging Face 令牌，经仓库 secret 注入且不作为命令行参数打印。
- **诚实边界**：工作流未在 GitHub 实际触发前，交付说明只能写“YAML 通过 `check-runner-config` 与脚本干跑校验”，不得声称已发布权重。

### 3.12 技能平面与产品入口（`operon-node`）

- 组装根 `packages/node/src/skills-plane.ts`：
  - `createNodeSkillsPlane(options)`：选项校验（`wiki` 必须实现 `retrieve` 或 `put/get`；`modelSelector` 必须有 `select`；`visionProvider` 必须有 `annotate`；显式传入的 `visionProviders` 逐个校验）。
  - `createNodeSkillsPlaneFromEnv(env, deps?)`：读环境变量，半配置即拒。
  - 面方法：`importResource` / `validateSkill` / `optimizeSkill` / `extendSkill` / `importSkillDocument` / `searchWiki` / `annotateVision` / `selectModel`。
  - 默认常量：`NODE_SKILLS_PLANE_DEFAULTS = { platform: 'operon-node', category: 'general', author: 'operon-node', wikiTopK: 5, wikiTopKMax: 50, advisorTimeoutMs: 30000, advisorCacheSize: 16, remoteTimeoutMs: 120000, remoteMaxTokens: 16000, visionMaxTokens: 512, advisorMaxTokens: 300 }`。
- 环境变量（`NODE_SKILLS_ENV`）：`OPERON_MODEL_BASE_URL`、`OPERON_MODEL_API_KEY`、`OPERON_MODEL`、`OPERON_SKILLS_DISTILL_MODEL`、`OPERON_SKILLS_REWRITE_MODEL`、`OPERON_SKILLS_VISION_MODEL`、`OPERON_SKILLS_ADVISOR_MODEL`、`OPERON_MODEL_TIMEOUT_MS`、`OPERON_MODEL_MAX_TOKENS`、`OPERON_SKILLS_OFFLINE`。
  - 规则：只设 `BASE_URL` 或只设 `API_KEY` → `E_NODE_CONFIG`（`OPERON_MODEL_BASE_URL and OPERON_MODEL_API_KEY must be set together`）；配置远端但缺 `OPERON_MODEL` → `E_NODE_CONFIG`（`OPERON_MODEL is required when remote models are configured`）；`OPERON_SKILLS_OFFLINE` 为真时不注入 advisor（selector 收到空配置），distill/rewriter 保留确定性实现；全程不访问网络。
- HTTP 路由（`NODE_SKILLS_PATHS`，追加到 `NODE_HTTP_ROUTES`，6 条 → 目标 14 条；会话路由另计）：

| 方法 路径 | 行为 |
| --- | --- |
| `POST /node/skills/resources:import` | 资源导入（article / repository / video / artifact / api） |
| `POST /node/skills/validate` | 文档校验 |
| `POST /node/skills/optimize` | 确定性修复 + 可选改写 |
| `POST /node/skills/extend` | 自然语言扩展 |
| `POST /node/skills/documents:import` | 文档导入（九阶段） |
| `GET /node/skills/wiki?q=&topK=` | wiki 检索（`topK` 1..50，非数字 400） |
| `POST /node/vision/annotate` | 视觉标注 |
| `POST /node/models/select` | 模型选择 |

- 错误码（`NODE_ERRORS` 追加）：`E_NODE_SKILLS_UNWIRED`（501，`no skills plane is wired`）、`E_NODE_SKILLS_INPUT`（400）、`E_NODE_SKILLS_FAILED`（502，消息 `"${code}: ${message}"`）。405 / 404 沿用基线。
- 二进制 `operon-node`：新增 job op `skills-import` / `skills-validate` / `skills-optimize` / `skills-extend` / `skills-import-document` / `skills-search` / `vision-annotate` / `model-select`，以及 `models list|verify|setup` 子命令；成功 `{ ok: true, result }` 退出 0，具名拒绝 `{ ok: false, code, message }` 退出 1，参数非法退出 2。
- `--serve`：`serve()` 调 `createNodeSkillsPlaneFromEnv(process.env)` 并传入 `createNodeServer({ ..., skills })`；`createNodeServer` 增加可选 `skills` 字段并做形状校验（否则 `E_NODE_CONFIG`）；`GET /node/models/<sha256>` 挂到同一服务器（§3.6）。

### 3.13 会话与跨会话记忆表面（runtime、playground、技能管理面）

**契约** `operon.session.turn/1`（`packages/specs`）：

```
{ schema: 'operon.session.turn/1',
  sessionId: string, ordinal: number, role: 'user' | 'assistant' | 'tool' | 'system',
  text: string, at: number, digest: string,
  origin?: 'browser' | 'node' | 'host',
  skillRef?: { skillId: string, op: 'read' | 'act' },
  meta?: { agentId?: string, model?: string } }
```

**运行时账本**（`packages/runtime/src/agent/session.ts`）：`createSessionLedger({ now, maxTurnsPerSession = 512, writeBehind = true })`

- `append(turn)`：分配 `ordinal`（同 `sessionId` 严格递增，从 0 开始或从宿主给定起点续号）、计算 `digest`、写入内存环形账本；`writeBehind` 时先不落记忆。
- `flush()`：把未落记忆的轮次按序经 `propose` 写入，`context` 带 `{ sessionId, turn: ordinal }`。
- `recall({ sessionId, query, scope })`：`context` 带 `{ sessionId, scope, beforeTurn }`；`beforeTurn` 默认取当前最大 `ordinal`，确保当前轮观测不回显。
- `summary({ sessionId })`：返回会话摘要（轮数、最近 `digest`、未完成动作），供 playground 与跨会话切换显示。

**接入点**：

| 表面 | 接入方式 |
| --- | --- |
| `createBrowserAgentRuntime` | 新选项 `session?: { id?: string, ledger?: SessionLedger, recallScope?: 'session' \| 'cross-session' \| 'all' }`；未传时行为与基线逐字段一致 |
| `createNodeMemoryHost` / `createNodeServer` | 新增路由 `POST /node/session/{turn,recall,summary}`（会话路由，不在 skills 计数内），返回 `turn` 结果或摘要；错误码 `E_NODE_SESSION_INPUT` / `E_NODE_SESSION_FAILED` |
| `packages/playground` | 面板编排层（`panels.ts`）与提问面板（`ask.ts`）增加会话选择：每次请求带 `sessionId`；新增“会话摘要”视图读取 `summary`；不改变既有面板协议字段，只新增可选字段 |
| 技能管理面（R2S / S2S / SkillOpt） | `provenance.sessionIds` 记录产出技能时引用的会话；`recordOutcome` 带 `sessionId`；SkillOpt 轨迹取自会话账本与技能结果 |
| cortex 侧 | 会话存储、跨会话检索与摘要由配套 cortex 文档定义；operon 只经 `operon.memory.provider` 读写 |

**语义约束**：`sessionId` 是可公开的标识，不得包含密钥或个人信息；`scope: 'cross-session'` 只能在同 `owner` + `deviceId` 下跨会话；切换 `sessionId` 不改变既有记忆数据，只改变检索范围。

### 3.14 契约与错误码总表（实现时逐条断言）

| 类别 | 名称 | 归属包 |
| --- | --- | --- |
| 契约字符串 | `operon.perception/1`、`operon.proactive.request/1`、`operon.proactive.decision/1`、`operon.vision.text/1`、`operon.vision.annotation/1`、`operon.skill.distill/1`、`operon.skill.rewrite/1`、`operon.model.select/1`、`operon.model.descriptor/1`、`operon.resource2skill.wiki/1`、`operon.session.turn/1`、`operon.package.plan/1`、`operon.pipx/1`、`operon.env.manifest/1` | `specs` |
| 模型侧错误码 | `E_RESOURCE_*`、`E_SKILL_DISTILL_*`、`E_SKILL_DOC_*`、`E_SKILL_REWRITE_*`、`E_ACCEPT_*`、`E_MODEL_SELECT_*`、`E_VISION_PROVIDER_*`、`E_SKILL_REWRITER` | `specs` |
| 包管理错误码 | `E_NODE_PACKAGE_PLANE_INVALID`、`E_NODE_PACKAGE_RESOLVE`、`E_NODE_PACKAGE_LOCK_MISSING`、`E_NODE_PACKAGE_LOCK_CONFLICT`、`E_NODE_PACKAGE_LOCK_DRIFT`、`E_NODE_PACKAGE_UNPINNED`、`E_NODE_PACKAGE_PNP_UNSUPPORTED`、`E_NODE_PACKAGE_CHANNEL_DENIED`、`E_NODE_PACKAGE_CONDA_PIP_SECTION`、`E_NODE_PACKAGE_MULTIPLE_PYTHON_ENVS`、`E_NODE_PACKAGE_EDITABLE_DENIED`、`E_NODE_PACKAGE_MANAGER_MISSING` | `node` |
| 环境仓库错误码 | `E_NODE_ENV_TAMPERED`、`E_NODE_ENV_MISSING`、`E_NODE_ENV_BUSY`、`E_NODE_ENV_SIZE`、`E_NODE_ENV_LAYOUT` | `node` |
| 节点侧错误码 | `E_NODE_SKILLS_UNWIRED`、`E_NODE_SKILLS_INPUT`、`E_NODE_SKILLS_FAILED`、`E_NODE_SESSION_INPUT`、`E_NODE_SESSION_FAILED` | `node` |
| 浏览器侧错误码 | `E_BROWSER_VISION_*`、`E_BROWSER_MODEL_*`（开关 / 配置 / 加载超时 / 下载校验 / 解压闭集） | `browser` |
| 运行时错误码 | `E_PROACTIVE_*`、`E_SESSION_*`、`E_SANDBOX_ENV_UNSUPPORTED`、`E_SANDBOX_ENV_MISSING`、`E_SANDBOX_ENV_MISMATCH`、`E_SANDBOX_ENV_EXEC_OUTSIDE`、`E_SANDBOX_ENGINE_UNAVAILABLE` | `runtime` |

### 3.15 包管理器适配器、策略与 SBOM（契约 `operon.package.plan/1`）

**目标**：把“技能声明的依赖 → 宿主侧确定性安装 → 只读环境 → SBOM”做成一套闭集适配器；解析与执行分离，安装永不在沙箱里发生，任何未锁定、未固定或策略禁止的形态都具名拒绝。

**声明闭集**（`PACKAGE_SOURCES`，由 `packages/specs` 纯函数 `detectPackageDeclarations(files)` 识别；只看技能目录的 `scripts/` 一级文件，其余位置忽略）：

| 生态 | 声明（`scripts/` 下） | 适配器 | 默认严格策略下的锁定要求 |
| --- | --- | --- | --- |
| node | `package-lock.json` + `package.json` | `npm` | 必须有锁 |
| node | `pnpm-lock.yaml` + `package.json` | `pnpm` | 必须有锁；拒绝 PnP（`.pnp.cjs` 或 `nodeLinker: pnp` → `E_NODE_PACKAGE_PNP_UNSUPPORTED`） |
| node | `yarn.lock` + `package.json`（存在 `.yarnrc.yml` 判 berry，否则 v1） | `yarn` | 必须有锁 |
| node | `bun.lock` 或 `bun.lockb` + `package.json` | `bun` | 必须有锁 |
| python | `requirements.txt` | `pip` | 锁即该文件；`requireHashes: 'always'` 时每行须带 `--hash=sha256:` |
| python | `pyproject.toml` + `uv.lock` | `uv` | 必须有 `uv.lock`，`--frozen` |
| python | `pyproject.toml`（含 `[tool.poetry]`）+ `poetry.lock` | `poetry` | 必须有 `poetry.lock`，`--no-root` |
| python | `Pipfile.lock` + `Pipfile` | `pipenv` | 必须有锁，`--deploy` |
| python | `pdm.lock` + `pyproject.toml` | `pdm` | 必须有锁 |
| python | `*.py` 内 PEP 723 块 | `uv` | 依赖必须精确固定（`name==version`），否则 `E_NODE_PACKAGE_UNPINNED` |
| python | `pipx.json`（schema `operon.pipx/1`） | `pipx` | 每个 app 必须有 `name` 与精确 `version` |
| conda | `conda-lock.yml` 或 `environment.lock`（`conda list --explicit` 形态） | `conda` / `mamba` | 必须有锁；单独出现 `environment.yml` 即拒绝 |

补充规则：

- **锁优先级与冲突**：同一生态出现多个锁文件（如 `pnpm-lock.yaml` 与 `package-lock.json` 并存）→ `E_NODE_PACKAGE_LOCK_CONFLICT`；只有 `package.json` / `pyproject.toml` 而无锁 → `E_NODE_PACKAGE_LOCK_MISSING`（不回退在线解析）。
- **Python 环境唯一**：同一技能最多一个 venv 型 Python 源（`pip` / `uv` 项目 / `poetry` / `pipenv` / `pdm` 互斥）→ 否则 `E_NODE_PACKAGE_MULTIPLE_PYTHON_ENVS`；`pipx` 独立于 venv 源可并存；conda 源存在时允许把 `requirements.txt` 装进 conda 前缀的解释器（`<prefix>/bin/python -m pip`，同一严格开关），但锁内出现 `pip:` 子段 → `E_NODE_PACKAGE_CONDA_PIP_SECTION`（必须拆成独立 `requirements.txt`）。
- **拒绝项**：严格策略下 `file:` / git / URL 依赖拒绝（`E_NODE_PACKAGE_EDITABLE_DENIED`，仅 `allowGitDependencies: true` 放行且限 https + 固定 commit）；`--editable` 一律拒绝；`workspace:` 只在单技能目录内解析，跨目录引用拒绝。

**策略（`PackagePolicy`，`normalizePackagePolicy` 归一化；任何放宽都进入策略摘要并改变环境 key）**：

```ts
interface PackagePolicy {
  mode: 'strict' | 'compat';                 // 默认 strict；compat 只保留旧三源命令，供迁移期显式选择，不参与新环境 key
  offline: boolean;                          // 默认 false
  requireLock: boolean;                      // 默认 true
  allowScripts: boolean;                     // 默认 false（npm/pnpm/yarn/bun 一律 --ignore-scripts / YARN_ENABLE_SCRIPTS=false）
  allowSdist: boolean;                       // 默认 false（pip 默认 --only-binary=:all:）
  requireHashes: 'always' | 'when-locked' | 'never'; // 默认 'when-locked'
  allowGitDependencies: boolean;             // 默认 false
  conda: { backend: 'auto' | 'micromamba' | 'mamba' | 'conda'; channels: readonly string[] }; // 默认 auto，channels 默认 ['conda-forge']
  node: { allowPnp: boolean };               // 默认 false
  wheelhouse: string | null;                 // 离线本地轮子 / 包目录
  timeoutMs: number;                         // 单步超时，默认 600_000
}
```

**执行矩阵**（全部 argv 数组，不经过 shell；cwd 只在环境仓库 staging 内，技能目录零写入；`[--offline]` 由 `policy.offline` 决定）：

| 适配器 | 默认命令（严格策略） |
| --- | --- |
| `npm` | `npm ci --ignore-scripts --no-audit --no-fund [--offline]` |
| `pnpm` | `pnpm install --frozen-lockfile --ignore-scripts --config.node-linker=hoisted --store-dir <env>/node/.pnpm-store [--offline]` |
| `yarn`（berry） | `yarn install --immutable`，子进程环境 `YARN_ENABLE_SCRIPTS=false`、`YARN_ENABLE_GLOBAL_CACHE=false`、`YARN_CACHE_FOLDER=<env>/node/.yarn-cache` |
| `yarn`（v1） | `yarn install --frozen-lockfile --ignore-scripts --modules-folder <env>/node/node_modules --cache-folder <env>/node/.yarn-cache`；认证只经宿主私有 `HOME` 下的 `.npmrc`（`always-auth=true`） |
| `bun` | `bun install --frozen-lockfile --ignore-scripts --no-progress`，`BUN_INSTALL_CACHE_DIR=<env>/node/.bun-cache` |
| `pip` | `<venv>/bin/python -m pip install --disable-pip-version-check --no-input --only-binary=:all: [--require-hashes] [--no-index --find-links <wheelhouse>] --report <tmp>/pip-report.json -r requirements.txt`；不传 `--target`、不传 `--no-build-isolation` |
| `uv`（项目） | `uv sync --frozen --no-install-project`，`UV_PROJECT_ENVIRONMENT=<env>/python/venv`、`UV_CACHE_DIR=<env>/.cache/uv` |
| `uv`（PEP 723） | 解析行内元数据后 `uv pip install --python <venv>/bin/python --only-binary=:all: -r <tmp>/requirements.txt`；**禁止 `uv run`** |
| `poetry` | `poetry install --no-root --no-interaction --only main`，`POETRY_VIRTUALENVS_PATH=<env>/python/venvs`、`POETRY_VIRTUALENVS_IN_PROJECT=false` |
| `pipenv` | `pipenv sync`（冻结语义开关随宿主版本对拍，`WORKON_HOME=<env>/python/pipenv-venvs`、`PIPENV_NOSPIN=1`；集成测试断言实际 venv 落在 `<env>/python/` 且技能目录零新增文件） |
| `pdm` | `pdm sync --prod --no-self`（同上：集成测试断言 venv 落在环境仓库内） |
| `pipx` | 每个 app 一条：`pipx install "<name>==<version>" --pip-args="--only-binary=:all: --no-input --disable-pip-version-check"`，`PIPX_HOME=<env>/pipx/home`、`PIPX_BIN_DIR=<env>/pipx/bin`、`PIPX_MAN_DIR=<env>/pipx/man` |
| `conda` / `mamba` | `micromamba create --prefix <env>/conda --file <lock> --no-rc --no-env`（后端为 `mamba`：`mamba create --prefix … --file … -y`；`conda`：`conda create --prefix … --file … --no-default-packages -y [--offline]`） |

**pipx**：语义是“每应用一个独立 venv + 入口 shim”，与“每技能一个环境”正交。一个技能可声明多个 app，每个 app 的 venv 落在 `<env>/pipx/home/venvs/<app>`，入口 shim 落在 `<env>/pipx/bin` 并作为环境 `PATH` 的一段。pipx 没有锁文件，确定性来自声明里的精确版本：`scripts/pipx.json` 的 schema 为 `{ "schema": "operon.pipx/1", "apps": [{ "name": "ruff", "version": "0.6.9" }] }`，缺版本、范围（`^` / `~` / `*`）、URL / VCS、`--editable`、`--suffix` 全部拒绝（`E_NODE_PACKAGE_UNPINNED` / `E_NODE_PACKAGE_EDITABLE_DENIED`）；安装后对每个 app venv 执行 `<app venv>/bin/python -m pip freeze` 收集 SBOM，额外传递依赖照实入 SBOM，但声明的 app 必须逐一安装成功，缺一即整批失败并清理 staging。离线时经 `--pip-args="--no-index --find-links <wheelhouse>"`。

**conda / mamba**：conda 环境不是 venv，而是自带解释器与二进制的前缀（`<env>/conda/{bin,lib,conda-meta}`），因此有五条硬规则：(a) 只接受带完整 URL 与摘要的锁——`environment.lock`（每行 `url#md5`，可由 `conda-lock render --kind explicit` 生成）或 `conda-lock.yml`（多平台统一锁，取当前平台条目并校验 `platform` 字段）；单独 `environment.yml` 拒绝，避免运行时求解漂移。(b) 通道白名单：锁内每个 URL 的主机与通道必须命中 `policy.conda.channels`（默认只有 `conda-forge`，即 `https://conda.anaconda.org/conda-forge/`），`defaults` / `repo.anaconda.com` 未显式列出即 `E_NODE_PACKAGE_CHANNEL_DENIED`（许可与可复现性双重原因）。(c) 执行后端：`mamba` 与 `conda` 是同一声明族的两个 CLI，`micromamba` 是单文件静态二进制、无 base 环境、求解快，作为默认后端；探测顺序 `micromamba` → `mamba` → `conda`，都不存在 → `E_NODE_PACKAGE_MANAGER_MISSING`；后端名与版本写入 manifest 并进入环境 key。(d) SBOM 的唯一权威是 `<env>/conda/conda-meta/*.json`（`name`、`version`、`build`、`channel`、`url`、`sha256` / `md5`）；安装集合必须与锁逐项相等，多装、少装、版本或 build 不同都是 `E_NODE_PACKAGE_LOCK_DRIFT`。(e) 运行期不需要 `conda activate`：`PATH` 前置 `<env>/conda/bin`，必要时设 `CONDA_PREFIX=<env>/conda`，始终设 `PYTHONNOUSERSITE=1`。体积（通常 100 MB 级）由环境仓库内容寻址与从宿主包缓存硬链接承担，不写进技能目录。

**锁漂移校验与 SBOM**：安装结束后每个适配器都做“安装结果与锁一致”的校验（node：读 `node_modules` 顶层包的 `name@version` 集合与锁解析集合比对；python：`<env python> -m pip freeze --all` 与锁集合比对；conda：`conda-meta` 与锁集合比对），不一致即 `E_NODE_PACKAGE_LOCK_DRIFT` 并删除 staging。SBOM 条目统一为 `{ ecosystem, name, version, source: 'lock' | 'pip-report' | 'pip-freeze' | 'conda-meta', digest: string | null }`，`sbomDigest = sha256(canonical(排序后的 SBOM))`，写入环境 manifest 并随导入结果返回。

**凭据**：registry 配置为 `{ id, ecosystem, url, credentialRef: { file: string } }`；安装子进程只拿 0600 配置文件的**路径**（`npm_config_userconfig`、`PIP_CONFIG_FILE` 等），argv 无明文，输出脱敏（沿用基线 supply-chain 与 git 工具的脱敏规则），配置文件不在环境仓库与技能目录内、不进沙箱挂载。该机制与 `AgentiX-E/operon-docs` 的 `OPERON-TECHNICAL-PLAN.md` §8.15 方向一致，但 §8.15 所述的 `PK_*` 实现与 `packages/sandbox/src/packages` 目录在当前基线**不存在**（源码检索 `PK_` 零命中），实现时必须按本节重新落地，不得当作既有能力引用。

**错误码**（§3.14 已汇总）：除既有两个 `E_NODE_PACKAGE_*` 外新增十个（`LOCK_MISSING` / `LOCK_CONFLICT` / `LOCK_DRIFT` / `UNPINNED` / `PNP_UNSUPPORTED` / `CHANNEL_DENIED` / `CONDA_PIP_SECTION` / `MULTIPLE_PYTHON_ENVS` / `EDITABLE_DENIED` / `MANAGER_MISSING`）。

---

### 3.16 内容寻址环境仓库与执行期环境绑定（契约 `operon.env.manifest/1`）

**为什么不是技能目录内 `.venv`、也不是执行前切 `process.env`**：技能目录内的环境会在升级、重试后留下陈旧状态，技能写自己的环境就破坏摘要可验证性，也无法在不同技能间去重；进程级环境改写会在并发会话间互相污染、异常路径残留，并把宿主凭据带给下一个请求。目标形态是宿主侧不可变仓库 + 请求边界绑定：

```
key = sha256(canonicalJson({
  skillDigest,                                     // 技能目录内容摘要（基线 manifestDigest）
  declarations: [{ source, manifestDigest, lockDigest }],  // 排序后
  policyDigest,                                    // 归一化策略摘要（含 allowScripts/allowSdist/channels/…）
  platform: { os, arch },                          // process.platform / process.arch
  runtimes: { python: '3.11', node: '22' },        // 参与生态的运行时主次版本
  adapterVersions: { npm: '…', pip: '…', micromamba: '…', … } // 物化时记录
}))
```

```
<OPERON_ENV_ROOT>/<key>/            # 构建完成后只读（chmod -R a-w）
  manifest.json                     # schema operon.env.manifest/1
  node/node_modules/  node/.bin/    # 任一 node 管理器存在时
  python/venv/                      # 任一 venv 型 Python 源存在时
  pipx/home/venvs/<app>/  pipx/bin/ pipx/man/
  conda/bin/  conda/lib/  conda/conda-meta/
  bin/                              # 宿主生成的 shim：python、node 与各管理器暴露的可执行入口
```

- `layout` 闭集：`'node_modules' | 'venv' | 'conda' | 'pipx' | 'mixed'`，由实际存在的子环境组合计算；组合非法（例如同时存在 venv 与第二个 venv 源）→ `E_NODE_ENV_LAYOUT`。
- `manifest.json` 字段：`schema`、`key`、`skillDigest`、`declarations`、`policyDigest`、`platform`、`runtimes`、`adapterVersions`、`layout`、`subEnvs: [{ ecosystem, path, manager, version }]`、`files: [{ path, sha256, bytes }]`（相对路径，拒绝绝对路径与 `..`）、`sbom`、`sbomDigest`、`createdAt`（注入时钟）。
- 生命周期：
  1. **compute**：`detect → plan → key`，纯计算，无落盘、无子进程。
  2. **cache hit**：`<key>/manifest.json` 存在且 `verify()` 通过 → 直接返回，0 次 spawn、0 次网络。
  3. **materialize**：在 `<OPERON_ENV_ROOT>/.tmp/<key>-<pid>` 构建；全部 step 成功后写 manifest、逐文件摘要、置只读、`rename` 原子切换；失败删除 staging 并返回具名错误；同 key 并发用 `<key>.lock`（`O_EXCL`）串行，等不到锁 → `E_NODE_ENV_BUSY`。
  4. **verify**：重读 manifest，逐文件摘要与大小、多余文件、只读位检查；不一致 → `E_NODE_ENV_TAMPERED`（`verify` 返回 `{ ok, key, failures }` 供 HTTP / CLI 直接输出判定）。
  5. **gc**：`gc({ keep, graceMs })` 删除未被 `keep` / 当前技能引用且 `createdAt` 早于宽限期的 key；删除前恢复写权限；被活跃 run 引用时跳过。

**运行期环境绑定**（`SandboxRunRequest` 由 11 字段闭集扩为 **12 字段**，只新增可选 `environment?: { key: string }`）：

- `environment` 内部只有 `key` 一个字段（键名闭集；`key` 为 64 位小写十六进制）；未知字段 → 既有 `E_SANDBOX_REQUEST_INVALID`。**不提供**请求级 `env` / `cwd` 自由字段：环境变量与工作目录不由请求构造方任意指定。
- `EnvironmentResolver` 端口（`packages/runtime/src/sandbox/env.ts`）：`resolve(key) → { root, layout, manifestDigest, skillDigest, pathEntries, vars } | null`，由宿主实现（node 侧 `createEnvironmentResolver(store)`）。
- `SandboxProvider` 增加可选 `describe?(): { providerId, capabilities, filesystem: 'memory' | 'overlay' | 'rootfs', envBinding: boolean, network: boolean }`。带 `environment` 的请求只允许交给 `envBinding === true` 且 `filesystem === 'rootfs'` 的 provider，否则 `E_SANDBOX_ENV_UNSUPPORTED`（不得悄悄退回宿主环境）；无 `describe` 的 provider 视为不支持。`just-bash`（内存 / overlay、无 Python）与 `monty`（无文件系统、拒绝任何 mounts）对带 `environment` 的请求一律 `E_SANDBOX_ENV_UNSUPPORTED`。
- provider 执行规则：查 resolver，`null` → `E_SANDBOX_ENV_MISSING`；请求带 `skillDigest` 且与 manifest 不符 → `E_SANDBOX_ENV_MISMATCH`；`<root>` 只读挂载；`PATH` 只由 `pathEntries`（`<root>/node/node_modules/.bin` → `<root>/bin` → `<root>/pipx/bin` → `<root>/python/venv/bin` → `<root>/conda/bin` 中实际存在者）加 provider 固定系统目录组成；`HOME` / `TMPDIR` 指向每 run 新建的 scratch（结束删除）；`LANG` / `TZ` 取 allowlist；`PYTHONNOUSERSITE=1`、`PYTHONDONTWRITEBYTECODE=1`；按 layout 只设置 `VIRTUAL_ENV` 与 `CONDA_PREFIX` 之一。**可执行边界**：`command[0]` 解析后必须落在环境内目录或 provider 固定系统目录（如 `/usr/bin/sh`），否则 `E_SANDBOX_ENV_EXEC_OUTSIDE`。
- 并发：每个 run 自带 `key`，provider 无共享可变状态；host 端禁止任何 `process.env` 改写、`process.chdir`、`PATH` 拼接（源码扫描断言）。

**参考 provider**（`packages/runtime/src/sandbox/container-provider.ts`，`createContainerSandboxProvider`）：复用 `runtime` 既有依赖 `dockerode`（懒加载，与 `workflow/ows-process.ts` 同一模式，不新增依赖）。选项 `{ engine?, images: { default, python?: {'3.11' | '3.12' | …: string}, node?: {'22' | …: string} }, envResolver, network?: 'none', pullPolicy?: 'never' | 'ifNotPresent' | 'always', memoryBytes?, pidsLimit? }`。容器创建：`ReadonlyRootfs: true`、`CapDrop: ['ALL']`、`SecurityOpt: ['no-new-privileges']`、`NetworkDisabled`（`network === 'none'` 默认）、`Binds: ['<root>:/operon/env:ro', '<scratch>:/work:rw']`、`WorkingDir: '/work'`；结束后无条件删容器与 scratch；引擎不可用或拉取失败 → `E_SANDBOX_ENGINE_UNAVAILABLE`。**venv 型环境要求镜像提供匹配主次版本的 Python 解释器**（venv 的 `bin/python` 是指向基础解释器的符号链接），`images.python[<major.minor>]` 必填并与 manifest 的 `runtimes.python` 对齐，不一致 → `E_SANDBOX_ENV_MISMATCH`；conda 前缀自带解释器，可用 `images.default`。

**OWS 进程环境收敛**：`packages/runtime/src/workflow/ows-process.ts` 的 `spawnProcess` 当前使用 `{ ...process.env, ...options.env }`，把宿主全部环境变量交给 shell / script（含任何密钥）。改为 `createOwsProcessRuntime({ envPolicy })`：默认 `{ inherit: 'allowlist', allow: ['PATH', 'LANG', 'TZ'] }`，不继承其余宿主变量；每次 shell / script 调用创建临时 `HOME` / `TMPDIR` 并在结束后删除；`container` 路径只传 workflow 显式声明的 `environment`，`volumes` 增加只读标记校验（`<hostPath>:<containerPath>:ro` 或显式对象形式），禁止宿主敏感目录读写绑定；缺 `python3` / `node` 时返回具名 runtime 错误，不回退。

---
## 4. 实现设计（面向实现会话的落点映射）

### 4.0 通用准入规则（每个任务包都必须满足）

1. **包边界**：`specs` 零导入、零 `process.env`；`runtime` 引擎之间不得互导（`agent` 不得导入 `skills`，`skills` 不得导入 `workflow` 等，见 `scripts/check-imports.mjs` 的 `ENGINES` 规则）；`browser/src` 只能导入 `@agentix-e/operon-runtime/browser` 与 `specs`，不得导入 `node:*`；`runtime/src/agent` 与 `runtime/src/browser.ts` 的模块图必须浏览器安全。
2. **入口可达性**：`audit-capabilities.mjs` 要求 `packages/*/src` 每个模块都能从发布入口（bin、示例宿主、脚本）的导入路径到达；只被测试导入的模块会失败。
3. **已接导出**：导出的函数 / 箭头常量必须有模块外的调用点（测试、barrel 不计）；新导出必须被 `packages/node/src/index.ts` 等入口或宿主真实消费。
4. **覆盖率**：`coverage.mjs` 每文件字节 / 分支 / 函数 / 行四维 ≥ 95%，无 mock、无排除；新文件按此标准写测试。
5. **语言与注入**：`check-language.mjs`（未登记进程 / 网络 / 时间 API）、`audit-wiring.mjs`、`audit-contracts.mjs`、`fuzz-surfaces.mjs` 全部通过。
6. **回归门槛**：交付时 `npm run check` 全绿；测试总数只增不减（基线 5,490 项）；不得靠 `skip`、`|| true`、`continue-on-error`、删除断言换绿。
7. **包平面收紧是显式破坏性变更**：`createPackagePlane` 必须注入环境仓库，旧 `--target` 与 `uv run` 路径删除（`mode: 'compat'` 是唯一保留旧命令的显式开关）；必须同步更新依赖旧行为的调用点与测试（`packages/node/src/assembly/external-skill-import.ts`、`packages/node/test/assembly-package-git.test.ts`、`packages/node/test/assembly-external-skill-import.test.ts`、`examples/host/test/user-stories-extended-e2e.test.ts` 的包平面故事、`scripts/packaging-repro.mjs`），并在提交说明列出。未声明依赖的技能不受影响（零 spawn、零文件写入）。
8. **执行环境只在请求边界绑定**：不得在任何模块改写 `process.env` / `process.chdir`；provider 的环境只能来自注入 resolver 与固定 allowlist；新增 provider 必须声明 `describe()`。

### 4.1 任务包 T1：契约层（`packages/specs/src/index.ts` 追加段）

- 内容：§3.1、§3.3、§3.4、§3.5、§3.8–§3.13 的全部 schema 常量、类型与纯归一化函数（`normalizePerceptionEnvelope`、`normalizeVisionAnnotation`、`normalizeSkillDistillCandidate`、`normalizeSkillExtensionPlan`、`normalizeModelSelectionRequest`、`normalizeModelSelectionPlan`、`normalizeModelDescriptor`、`normalizeSessionTurn`、`normalizeSessionContext`、`normalizeSkillDocumentDiagnostics`）。
- 修改点：文件尾部新增分段注释块，不触碰既有导出行；如 `scripts/contract-baseline.json` 需要登记新契约，按脚本提示只登记真实存在的新契约。
- 测试：`packages/specs/test/` 新增 `perception.test.ts`、`vision-text.test.ts`、`skill-distill.test.ts`、`skill-rewrite.test.ts`、`model-select.test.ts`、`model-descriptor.test.ts`、`session-turn.test.ts`；断言每个归一化函数对合法 / 缺字段 / 错类型 / 超长 / 重复 id / 超上限的闭集拒绝。
- 完成定义：`packages/specs` 不出现任何 `import`；归一化函数对非法输入返回闭集错误而非抛错（文档明确要求抛错的请求构造除外）。

### 4.2 任务包 T2：感知与主动式引擎（`packages/runtime/src/agent/{proactive,session}.ts` + `packages/browser`）

- 新增 `packages/runtime/src/agent/proactive.ts`：`resolveProactiveSwitch`、`createProactiveController`（`status` / `setEnabled` / `consult` / `markSpoken` / `census`）、`ProactiveError`、`E_PROACTIVE_*`；从 `agent/index.ts`、`runtime/index.ts` 与 `./browser` 入口导出。
- 新增 `packages/runtime/src/agent/session.ts`：`createSessionLedger`（§3.13）、`E_SESSION_*`。
- 修改 `packages/browser/src/agent.ts`：`BrowserAgentRuntimeOptions` 增加可选 `proactive?: boolean | { enabled?: boolean, minConfidence?: number, gate?: ... }`、`session?: { id?: string, ledger?: SessionLedger, recallScope?: 'session' \| 'cross-session' \| 'all' }`；运行时增加 `consult(input)` 与只读 `proactive` 属性；未传且未设 `OPERON_PROACTIVE` 时 `runtime.proactive === null` 且 `consult` 返回 `null`。**不得改变** `run` / `recall` / `propose` 的既有字段与错误码。
- 新增 `packages/browser/src/perception.ts`：`captureSnapshot`、`diffSnapshots`、`dhash`、`buildEnvelope`；只依赖注入的 DOM 访问器与画布接口，不导入 `node:*`、不导入视觉模型。
- 测试：`packages/runtime/test/agent/proactive.test.ts`（开关矩阵、五态、账本、关闭零调用、重放一致）；`packages/runtime/test/agent/session.test.ts`（ordinal 单调、write-behind 顺序、beforeTurn 回显抑制、跨 scope 过滤、摘要）；`packages/browser/test/perception.test.ts`（diff、dHash 阈值、空观测抑制、去重）；`packages/browser/test/agent-proactive.test.ts`（`proactive` 默认 `null`、`consult` 行为、开关隔离、会话选项默认关闭）。
- 完成定义：关闭态 `memory.recall` 调用 0 次；未传 `session` 时 `MemoryRecallRequest.context` 与基线逐字节相同。

### 4.3 任务包 T3：双端权威与节点主动式（`packages/node`）

- 新增 `packages/node/src/proactive.ts`：`createNodeProactiveAuthority({ storage, memoryHost, now })`——`authority` 单调计数、过期拒绝（`E_AGENT_HOST_AUTHORITY_STALE`）、远端拒绝（`E_REMOTE_DENIED`）、`opId` 重放缓存；`decide(request)` 返回 §3.2 的 `ProactiveConsultResult`。
- 修改 `packages/node/src/http.ts`：`NODE_HTTP_ROUTES` 追加 2 条（`POST /node/proactive/consult`、`POST /node/proactive/spoken`），与既有 6 条保持相同错误映射风格（405 / 400 / 502）；`createNodeServer` 增加可选 `proactive` 字段与形状校验。
- 修改 `packages/node/src/errors.ts`：追加 `E_NODE_PROACTIVE_UNWIRED`（501）、`E_NODE_PROACTIVE_INPUT`（400）、`E_NODE_PROACTIVE_FAILED`（502）。
- 测试：`packages/node/test/proactive-authority.test.ts`（CAS、过期、重放、并发恰一胜）；`packages/node/test/http.test.ts` 的路由表深比较同步更新（最终 6 + 2 主动式 + 3 会话 + 8 skills + 3 env = 22 条）。
- 完成定义：`fork` 结果含 `local-prefilter` 与 `remote-recall` 两个分支；同一 `opId` 重跑委托调用 1 次。

### 4.4 任务包 T4：视觉通道与 provider 注册表（`packages/browser` + `packages/runtime/src/skills/visual.ts`）

- 新增 `packages/browser/src/vision.ts`（`resolveVisionSwitch`、`createBrowserVision`、`VisionError`）、`packages/browser/src/vision-provider.ts`（`createFlorence2VisionProvider`、`createVisionProviderRegistry`、`normalizeVisionAnnotation` 的调用侧包装）；`agent.ts` 增加可选 `vision` 与 `perceive({ observation, image })`；`index.ts` 追加导出。
- 新增 `packages/node/src/assembly/vision-provider.ts`：`createOpenAICompatibleVisionProvider`（`baseUrl` / `apiKey` 解析函数 / `model` / `timeoutMs` / `fetchImpl?` / `maxTokens`）、错误脱敏、严格 JSON 解析 → `normalizeVisionAnnotation`；`createNodeVisionRegistry(providers, options)` 供宿主注册自定义 provider。
- 新增 `packages/runtime/src/skills/visual.ts`：`VISUAL_RESOURCE_KIND`、`frameText`、`visualText`、`visualResourceFromFrames(frames, options)`（内容去重、跳过空帧、空输入 `E_INGEST_EMPTY`、非数组 `E_INGEST_TEXT`、摘要为 `hash({ kind, source, chunks })`、每帧 `read` 步骤与可选 `act` 步骤）。
- 测试：`packages/browser/test/vision.test.ts`（开关解析、四种降级观测不变、关闭态 loader 0 次）；`packages/browser/test/vision-provider.test.ts`（契约矩阵、注册表重复与畸形拒绝、请求映射、runner 注入、帧序列）；`packages/node/test/assembly-vision-provider.test.ts`（鉴权头、`image_url` 载荷构造、超时、错误脱敏、畸形 JSON 拒绝、多任务合成）；`packages/runtime/test/skills/visual.test.ts`（资源构造、去重、空输入拒绝、gates 4/4 与 dispatch top-1）。
- 完成定义：`packages/browser/package.json` 依赖不新增；`grep -c "onnxruntime\|@huggingface/transformers" packages/*/src` 为 0；关闭态 provider 调用 0 次。

### 4.5 任务包 T5：权重 descriptor、下载器、同源代理、CLI 与发布（`models/`、`packages/browser`、`packages/node`、`scripts/`、`.github/workflows/`）

- 新增 `models/*.descriptor.json`：至少两条——`florence-2-base-ft`（`source.repo = onnx-community/Florence-2-base-ft`，`revision` 固定为提交 SHA；`files` 含 tokenizer / processor 配置与四个 ONNX 组件；`runtime.browser.preferred = ['webgpu','wasm']`、`runtime.node.executionProviders = ['cpu']`）与 `qwen2.5-vl-3b`（可选，用于高精度 OCR 档）。哈希与字节数由实现会话对公开文件实际下载后填写，不得手写猜测值。
- 新增 `packages/browser/src/model-downloader.ts`：`createModelDownloader`、`createModelLoader`、错误类四件套、流式写入、校验、安全解压、缓存命中 0 请求；`vision.ts` 接受 `downloader` 与 `modelFactory`。
- 新增 `packages/node/src/model-proxy.ts` 并在 `http.ts` 挂 `GET /node/models/<sha256>`（不可变缓存头、304、令牌只在服务端、按 descriptor 的 sha 白名单）。
- 修改 `packages/node/bin/operon-node`：新增 `models` 子命令（`list` / `verify` / `setup`），参数错退出 2、校验失败退出 1。
- 新增 `scripts/publish-model-release.mjs` 与 `.github/workflows/model-release.yml`（§3.11）。
- 测试：`packages/browser/test/model-downloader.test.ts`（首源失败回退、字节与 SHA 校验失败拒绝、缓存命中 0 请求、并发与取消、解压路径穿越拒绝）；`packages/node/test/model-proxy.test.ts`（路由、缓存头、304、令牌不落响应、白名单外 404）；`packages/node/test/models-cli.test.ts`（`list` / `verify` 退出码与输出形状）。
- 完成定义：任何未经字节数与 SHA-256 校验的文件不得进入缓存或 `modelFactory`；`scripts/check-runner-config.mjs` 通过；工作流内 0 个密钥字面量。

### 4.6 任务包 T6：Skills 管理面主动式（`packages/runtime/src/skills/proactive.ts`）

- 新增 `PROACTIVE_SKILLS_ENV_NAME = 'OPERON_PROACTIVE_SKILLS'`、`ProactiveSkillError`、`resolveProactiveSkillsSwitch`、`createProactiveSkillSteward`（§3.7 全部方法与默认值）。
- 修改 `packages/runtime/src/skills/index.ts` 追加导出；`packages/runtime/src/compose/` 若已有技能装配入口，只新增可选注入点。
- 测试：`packages/runtime/test/skills/proactive-skills.test.ts`（开关矩阵、关闭零检索、`consider` 阈值与冷却、`reviewTraces` 重复模式、`reviewHealth` 三态、`recordOutcome` 带会话、`census`）。
- 完成定义：关闭态 `search` 调用 0 次、不读轨迹；开启态所有输出可重放（注入 `now`）。

### 4.7 任务包 T7：Resource2Skill 前置段与 API2Skill（`packages/runtime/src/skills/resource/*` + `packages/node/src/assembly`）

- 新增 `packages/runtime/src/skills/resource/`：`evidence.ts`（`extractResourceEvidence` 五类资源、`sampleKeyframes`）、`acceptance.ts`（五门，顺序固定，第五门降级语义）、`package.ts`（多模态 wiki 目录物化与 `extras` 映射）、`distill.ts`（`createResource2Skill` 四阶段 + `createDeterministicDistillProvider` + `createSkillDistillRegistry`）；`skills/index.ts` 追加导出。
- 新增 `packages/node/src/assembly/resource2skill.ts`：`createResource2SkillImport`——把四阶段与基线 `createSkillImport` 串成 13 段；选项含 `wiki`、`provider` / `providerId` + `registry`、`visionProvider`、`modelSelector`、`distillModels` / `visionModels`、`approve` / `lift` / `author`、`onlineAcquire?`。
- 新增 `packages/node/src/assembly/distill-provider.ts`（`createOpenAICompatibleDistillProvider`：`image_url` 多模态、`apiKey` 解析函数、超时、`fetchImpl`、错误脱敏）。
- API 资源分支：`evidence.ts` 的 `api` 分支调用 `ingestApiSkill`（不改其行为）；`package.ts` 输出 `api/operations.json`；测试断言同一份 OpenAPI 经 `api` 资源与直接 `ingestApiSkill` 得到一致的 `ApiCatalog` 操作集合。
- 测试：`packages/runtime/test/skills/resource/`（evidence 五类与无效输入、acceptance 五门顺序与拒绝码、可执行性失败降级为 reference、package 结构、distill 确定性 / 回放 / 超时 / 畸形输出）；`packages/node/test/assembly-resource2skill.test.ts`（13 段全过、去重、拒绝探针、审批与 lift、选择器开关、临时目录清理、`api` 资源与直接 ingest 一致）；`packages/node/test/assembly-distill-provider.test.ts`（鉴权头、多模态载荷、错误脱敏、截断输出拒绝）。
- 完成定义：使用公开 `microsoft/RESOURCE2SKILL` 语料中的条目做夹具（入仓的少量固定样例），全部前置段可离线复跑；真实模型路径另设验收脚本（§6.3）。

### 4.8 任务包 T8：Skill2Skills 文档与代码工具（`packages/runtime/src/skills/skill2skills.ts` + `packages/node/src/assembly/{skill2skills,code-check}.ts`）

- 新增 `packages/runtime/src/skills/skill2skills.ts`：`validateSkillDocument`、`fixSkillDocumentSync`、`optimizeSkillDocumentSync`、`planSkillExtension`、`applySkillExtension`、`optimizeSkillDocument`、`extendSkillDocument`、`optimizeSkillFromTraces`、`createDeterministicSkillRewriter`、`createOpenAICompatibleSkillRewriter`、`Skill2SkillsError`、诊断码表、`SKILL2SKILLS_OPERATIONS`、`SKILL_REWRITE_OPERATIONS`。
- 新增 `packages/node/src/assembly/code-check.ts`：`createVmCodeCheck()`（`node:vm` 只编译不执行）实现 `CodeCheckPort`；测试断言 `check` 对语法错误返回 `syntax: 'invalid'` 且**不执行**任何代码（用带副作用的源码验证无副作用）。
- 新增 `packages/node/src/assembly/skill2skills.ts`：`createSkill2Skills({ wiki, rewriter?, codeCheck?, author, modelSelector?, rewriteModels? })`，方法 `validate` / `fix` / `optimize` / `extend` / `importDocument`；`optimizeFromTraces` 需显式注入 `evaluator` 与 `heldOut`。
- 测试：`packages/runtime/test/skills/skill2skills.test.ts`（缺陷矩阵 × 干净文档零误报、幂等、中英指令意图 / 抽取 / 应用、改写器契约与拒绝、轨迹优化只接受严格提升且不写 wiki）；`packages/node/test/assembly-skill2skills.test.ts`（导入九阶段、extras 物化、路径穿越 / 绝对路径 / 未审批 / 自审批 / 空文本拒绝、临时目录 0 残留、选择器接线、`codeCheck` 注入）。
- 完成定义：`fix` 对已合规文档为恒等变换且幂等；`codeCheck` 未注入时 `validate` 标注 `syntax: 'unchecked'`；任何写入都经基线九阶段导入（不得旁路审批）。

### 4.9 任务包 T9：动态模型选择（`packages/runtime/src/skills/model-selector.ts` + `packages/node/src/assembly/model-advisor.ts`）

- 新增 `packages/runtime/src/skills/model-selector.ts`：`createModelSelector`、`selectModelHeuristically`、`selectModelBinding`、`resourceSelectionFeatures`、`MODEL_CANDIDATE_MODES`、`ModelAdvisor` 接口。
- 新增 `packages/node/src/assembly/model-advisor.ts`：`createOpenAICompatibleModelAdvisor`（`temperature: 0`、`maxTokens` 可配、`finish: 'length'` 视作无效计划并回退、错误脱敏）。
- 测试：`packages/runtime/test/skills/model-selector.test.ts`（30 场景、重放一致、硬过滤、缓存、三类回退）；`packages/node/test/assembly-model-advisor.test.ts`（回放网关往返、超时、截断输出、错误脱敏、温度 0）；`packages/node/test/assembly-model-selection.test.ts`（装配接线与默认路径逐字段一致）。
- 完成定义：无 advisor 时零网络；affects `selection` 字段只在配置后出现。

### 4.10 任务包 T10：会话与跨会话记忆表面（`packages/runtime`、`packages/node`、`packages/playground`）

- 修改 `packages/runtime/src/agent/memory.ts`：`createMemoryRuntime` 支持从 `context` 读取 `SessionContext`（`normalizeSessionContext`），转发 `beforeTurn` / `scope` 给 provider；不改变 `MemoryRecallRequest` 顶层字段。
- 修改 `packages/node/src/http.ts`：追加 `POST /node/session/turn`、`POST /node/session/recall`、`GET /node/session/summary?sessionId=`；错误码 `E_NODE_SESSION_INPUT`（400）、`E_NODE_SESSION_FAILED`（502）。
- 修改 `packages/playground/src/panels.ts`、`ask.ts`：请求可选带 `sessionId`，新增会话摘要面板数据源（只读）；不改变既有面板字段与渲染协议。
- 修改 `packages/browser/src/agent.ts`：把 `recall` / `propose` 经 `SessionLedger` 加上 `sessionId` 与 `turn`（§3.13）。
- 测试：`packages/runtime/test/agent/session-memory.test.ts`（`context` 透传、`scope` 过滤、`beforeTurn` 让当前轮不进入检索结果）；`packages/node/test/session-http.test.ts`（三路由、错误映射、未知 `sessionId` 的行为）；`packages/playground/test/session-panel.test.ts`（面板协议兼容、可选字段、摘要渲染）；`packages/browser/test/agent-session.test.ts`（同一 session 两轮：第二轮 recall 能看到第一轮写入且看不到当前轮；跨 session 隔离与 `cross-session` 可见）。
- 完成定义：不传 `session` 时所有既有测试逐字段通过；两轮对话的记忆先后关系用断言固定（先 `recall` 后 `propose`）。

### 4.11 任务包 T11：技能平面与产品入口（`packages/node/src/skills-plane.ts`、`http.ts`、`serve.ts`、`bin/operon-node`、`errors.ts`、`index.ts`、`scripts/check-imports.mjs`）

- 新增 `packages/node/src/skills-plane.ts`（§3.12 的常量、`createNodeSkillsPlane`、`createNodeSkillsPlaneFromEnv`、输入归一化、失败包装）。
- 修改 `packages/node/src/http.ts`：`NODE_SKILLS_PATHS` 11 条、`NODE_HTTP_ROUTES` 22 条（6 基线 + 2 主动式 + 3 会话 + 11 skills / env）、`handleSkills` 与失败映射、`readSkillsBody` 上限沿用 `maxBodyBytes`、`NodeServerOptions.skills`；解析路径用 `req.url!.split('?')[0] ?? ''`。
- 修改 `packages/node/src/errors.ts` 追加错误码；`packages/node/src/index.ts` 追加导出 `NODE_SKILLS_PATHS`、`NODE_SKILLS_PLANE_DEFAULTS`、`NODE_SKILLS_ENV`、`createNodeSkillsPlane`、`createNodeSkillsPlaneFromEnv` 及类型；`scripts/check-imports.mjs` 的 node 导出面登记同步追加。
- 修改 `packages/node/bin/operon-node`：新增 8 个 job op（env 三个 op 见 T14）、`models` 子命令与 `--serve` 的 skills 装配；`SKILLS_OPS` 常量必须在顶层 `await run(job)` 之前定义（避免 TDZ）。
- 测试：`packages/node/test/skills-plane.test.ts`（选项校验与默认值、资源导入 + wiki 检索 + 拒绝、validate / optimize / extend / 文档导入、`annotateVision` 与 `selectModel`、selection 绑定、fromEnv 本地与半配置拒绝、fromEnv 远端 + offline 回退）；`packages/node/test/skills-http.test.ts`（未接线 501、405 / 404、坏 body 400、批量路由行为、vision / model 闭集拒绝、二进制 job 模式、`--serve` 提供平面与半配置拒绝）；既有 `packages/node/test/http.test.ts` 与 `examples/host/test/user-stories-host-servers-e2e.test.ts` 的路由表深比较更新为 19 条（T14 追加 3 条 env 路由后为 22 条）。
- 完成定义：未注入 `skills` 的服务器对所有 skills 路由返回 501 `E_NODE_SKILLS_UNWIRED`；`--serve` 缺半套模型配置时退出 2 并给出 §3.12 的消息。

### 4.12 任务包 T12：E2E 注册与权威评估脚本（`benchmarks/`、`examples/host`、`scripts/verify-*.mjs`）

- 注册表文件：`benchmarks/E2E-REGISTRY.json`（schema `operon.e2e.registry/1`），每条 `{ id, feature, layer, entry, command, datasets, asserts, gates }`；由 `scripts/audit-e2e-registry.mjs` 校验“§6.2 的每项能力至少有一条 E2E”“每个脚本存在且 `--list` 可运行”“断言字段非空”。
- 新增脚本目录（与 `benchmarks/` 同级口径）：`benchmarks/proactive/`（MemoProBench 风格窗口判定 + PWR 决策点指标）、`benchmarks/resource2skill/`（五门与下游对照）、`benchmarks/skill2skills/`（lint 缺陷矩阵与 held-out 门控优化）、`benchmarks/session-memory/`（LoCoMo / LongMemEval / MemoryAgentBench 适配器）、`benchmarks/model-release/`（descriptor 校验与干跑）。
- 宿主示例：`examples/host/src` 增加 `createVisionHost`、`createSkillsPlaneHost`、`createSessionHost`（演示注入自定义 VLM / distill / rewriter / advisor 与脚本化两轮会话），并有对应 E2E 测试 `examples/host/test/proactive-host-e2e.test.ts`。
- 完成定义：`npm run check` 包含 E2E 注册审计；每个新增协议脚本在没有外部凭据时输出 `skipped: needs-network` 而非伪造通过（并在退出码上区分“跳过”与“通过”）。

### 4.13 任务包 T13：包管理器适配器与严格策略（`packages/specs/src/index.ts` 追加段 + `packages/node/src/assembly/{package-adapters,package-plane}.ts`）

- 修改 `packages/specs/src/index.ts`：追加 §3.15 的 `PACKAGE_SOURCES`、`PackageDeclaration`、`PackagePolicy`、`PackagePlan`、`detectPackageDeclarations(files)`、`normalizePackagePolicy(input)`、`parsePackageLock(adapter, text)`（解析 `package-lock` v2/v3、`pnpm-lock` v6/v9、`yarn.lock` v1 与 berry、`bun.lock`、`requirements.txt`（含 `--hash`）、`poetry.lock`、`Pipfile.lock`、`pdm.lock`、`conda-lock.yml` v1、显式 `.lock`，返回排序后的 `{ name, version, digest? }[]` 与闭集失败原因）。函数只接收字符串与文件清单，零 `node:*`；`parsePep723` 的纯解析部分从 node 迁入 specs，node 侧保留同名 re-export（导出面不变）。
- 新增 `packages/node/src/assembly/package-adapters.ts`：§3.15 的 12 个适配器（`npm` / `pnpm` / `yarn` / `bun` / `pip` / `uv` / `poetry` / `pipenv` / `pdm` / `pipx` / `conda` / `mamba`）、`PACKAGE_ADAPTERS`、`createPackageAdapters(overrides?)`；命令只按 `PackagePolicy` 构造 argv 数组；`sbomFromEnvironment(adapter, envRoot)`（`pip-report` / `pip freeze` / `conda-meta` / 锁解析）与 `verifyLockSet(adapter, lockSet, envRoot)`。
- 修改 `packages/node/src/assembly/package-plane.ts`：`createPackagePlane({ environment, policy, adapters, runner? })`；`environment` 缺省时构造期抛 `E_NODE_PACKAGE_PLANE_INVALID`（"package plane needs an environment store"）；`detect` 改用 specs 检测器（`sources` 值域扩展为 `PACKAGE_SOURCES`）；`resolve` 调 `environment.materialize` 并返回 `{ ok, code, key?, layout?, sbom, sbomDigest, steps, problems, digest }`；`mount(resolution)` 返回 `{ mounts: [{ source: envRoot, mode: 'read-only' }], packageManager: 'host', environment: { key, layout }, sbomDigest, sbom }`；删除 `--target` 写回与 `uv run` 路径（`mode: 'compat'` 才保留旧命令，测试断言 compat 不参与新环境 key）。
- 修改 `packages/node/src/errors.ts`：追加 §3.15 的十个错误码。
- 测试：`packages/specs/test/package-detect.test.ts`（≥ 14：每个源的正例、锁优先级、锁冲突、缺锁、PnP 拒绝、多 Python 环境拒绝、PEP 723 固定 / 未固定、`pipx.json` 六种非法、conda 通道 / URL / 哈希、`parsePackageLock` 各锁格式与坏格式、策略归一化默认值与非法值）；`packages/node/test/assembly-package-adapters.test.ts`（≥ 16：每个适配器的 argv 矩阵（严格 / `allowScripts` / `allowSdist` / `offline` / `requireHashes` 三档）、凭据只以文件路径注入且 argv 无秘密、管理器缺失 → `E_NODE_PACKAGE_MANAGER_MISSING`、SBOM 各来源解析、锁漂移、超时与 spawn 失败映射）；`packages/node/test/assembly-package-git.test.ts` 更新（真实离线安装改走环境仓库；补 postinstall 不执行、sdist 拒绝、篡改锁拒绝、SBOM 与锁一致、技能目录零新增文件断言）；`scripts/packaging-repro.mjs` 改为“环境仓库四象限”（同锁同机命中、同锁新目录命中、不同锁不同 key、离线 cache-miss fail-closed），结果文件入仓。
- conda / mamba 集成臂：CI 安装固定 URL 与 SHA-256 的 `micromamba` 静态二进制，用仓内固化的最小离线通道夹具（`.tar.bz2` 包 + 显式锁）验证 `create` 与 `conda-meta` SBOM；`micromamba` 不可用时该用例以明确原因跳过并在交付说明写明，禁止用桩替代断言。
- 完成定义：`packages/specs/src` 不出现 `import`；严格策略下任何未锁定声明都具名拒绝；安装后技能目录字节不变（快照断言）；新文件四维覆盖率 ≥ 95%。

### 4.14 任务包 T14：环境仓库、导入器接入与产品入口（`packages/node/src/env-store.ts`、`assembly/external-skill-import.ts`、`skills-plane.ts`、`http.ts`、`bin/operon-node`）

- 新增 `packages/node/src/env-store.ts`：§3.16 的 `createEnvironmentStore(options)`（`root`、`adapters`、`policy`、`now`、`runner?`、`platform?`、`maxBytes?`）、`computeEnvironmentKey(input)`、`createEnvironmentResolver(store)`（实现 runtime 的 `EnvironmentResolver`）、`verifyEnvironment(store, key)`、`gcEnvironments(store, options)`、`listEnvironments(store)`；原子 staging + `rename`、`<key>.lock` 串行、只读位、manifest `files` 清单、`E_NODE_ENV_*` 映射；`root` 必须是绝对路径且不在 `os.tmpdir()` 下（否则 `E_NODE_PACKAGE_PLANE_INVALID`）。
- 修改 `packages/node/src/assembly/external-skill-import.ts`：选项增加 `environment`；`install` 阶段改调 `environment.materialize({ skillDir, skillDigest })`；结果 `packages` 形状改为 `{ sources, sbom, sbomDigest, environment: { key, layout } | null }`（移除 `mounts`）；审批前 materialize 0 次（既有“拒绝的 review 不触碰 install”测试追加断言）。
- 修改 `packages/node/src/skills-plane.ts`：`createNodeSkillsPlane` 增加 `environment` 选项与 `materializeEnvironment` / `verifyEnvironment` / `gcEnvironments` 三个面方法；`createNodeSkillsPlaneFromEnv` 读取 `OPERON_ENV_ROOT`、`OPERON_SKILLS_ROOT`、`OPERON_PKG_*`（§5.1），env 调用缺 `OPERON_ENV_ROOT` → `E_NODE_CONFIG`（"OPERON_ENV_ROOT is required for environment operations"）；`NODE_SKILLS_PATHS` 追加 `envMaterialize: '/node/skills/environments:materialize'`、`envVerify: '/node/skills/environments:verify'`、`envGc: '/node/skills/environments:gc'`（skills 路径 8 → 11，`NODE_HTTP_ROUTES` 19 → 22）；`handleSkills` 增加三条 POST：materialize 的 `skillDir` 必须在 `skillsRoot` 内（realpath 前缀校验，越界 400 `E_NODE_SKILLS_INPUT` "skillDir is outside skillsRoot"）；verify 返回 200 `{ ok, key, failures }`；gc 返回报告；`NODE_SKILLS_ENV` / `NODE_SKILLS_PLANE_DEFAULTS` 增加相应键。
- 修改 `packages/node/bin/operon-node`：新增 job op `skills-env-materialize`、`skills-env-verify`、`skills-env-gc`（job op 12 → 15）；`--serve` 透传 `skills` 与 `environment`。
- 修改 `packages/node/src/index.ts` 与 `scripts/check-imports.mjs` 登记新导出（`createEnvironmentStore`、`createEnvironmentResolver`、`computeEnvironmentKey`、`PACKAGE_ADAPTERS` 及类型）。
- 测试：`packages/node/test/env-store.test.ts`（≥ 14：key 稳定性与六项输入任一变化的敏感性、命中 0 spawn、staging 失败零残留、并发同 key 恰一构建、只读位、manifest 篡改与多余文件 → `E_NODE_ENV_TAMPERED`、布局非法 → `E_NODE_ENV_LAYOUT`、体积上限 → `E_NODE_ENV_SIZE`、gc 保留 / 宽限 / 恢复写权限、resolver 只返回 allowlist 字段）；`packages/node/test/skills-env-http.test.ts`（≥ 6：三路由成功与错误映射、`skillDir` 越界 400、verify 判定 200、未注入 501、二进制三个 op、半配置退出 2）；`packages/node/test/skills-http.test.ts`、`http.test.ts`、`examples/host/test/user-stories-host-servers-e2e.test.ts` 的路由表深比较更新为 22 条；`assembly-external-skill-import.test.ts` 的 `packages` 形状断言更新。
- 完成定义：无声明依赖的技能导入不创建环境目录、spawn 0 次、结果只多 `environment: null`；同技能重复导入命中缓存 0 spawn；违规输入全部具名拒绝。

### 4.15 任务包 T15：沙箱环境绑定、provider 能力声明与 OWS 环境收敛（`packages/runtime/src/sandbox/*`、`workflow/ows-process.ts`、`agent/execute.ts`）

- 修改 `packages/specs/src/index.ts` 的 `SandboxRunRequest` 与 `packages/runtime/src/sandbox/request.ts` 的 `RUN_REQUEST_FIELDS`：追加第 12 字段 `environment?: { key: string }`；校验内部键名闭集与 64 位小写十六进制，否则 `E_SANDBOX_REQUEST_INVALID`。
- 新增 `packages/runtime/src/sandbox/env.ts`：`EnvironmentResolver`、`EnvBinding`、`resolveEnvBinding(request, resolver)`、`buildEnvVars(binding, scratch)`、`assertExecutableInside(binding, argv0)`；从 `sandbox/index.ts` 与 runtime 入口导出。
- 修改 `packages/runtime/src/sandbox/registry.ts`、`gateway.ts`：`SandboxProvider.describe?`、`ProviderRegistry.describe?`；`createSandboxGateway` 在委托前按 `describe` 校验 `environment` 需要 `envBinding && filesystem === 'rootfs'`，否则 `E_SANDBOX_ENV_UNSUPPORTED`；无 `describe` 视为不支持。
- 新增 `packages/runtime/src/sandbox/container-provider.ts`：`createContainerSandboxProvider`（§3.16）；`dockerode` 保持懒加载，`scripts/check-imports.mjs` 放行 runtime 既有依赖的动态导入；实现只读 env 挂载、scratch、只读 rootfs、cap drop、网络关闭、容器清理、退出码与字节输出映射、`E_SANDBOX_ENGINE_UNAVAILABLE`。
- 修改 `packages/runtime/src/agent/execute.ts`：`sandboxRequest` 在 effect 带 `environmentKey` 时填入 `environment: { key }`（新增可选 effect 字段；未提供时请求与基线逐字段相同）。
- 修改 `packages/runtime/src/workflow/ows-process.ts`：`createOwsProcessRuntime({ envPolicy })` 的 allowlist、每调用临时 `HOME` / `TMPDIR`、`volumes` 只读校验。
- 修改 `packages/runtime/src/sandbox/errors.ts` 追加六个错误码；`packages/runtime/src/sandbox/index.ts` 追加导出。
- 测试：`packages/runtime/test/sandbox/request-env.test.ts`（≥ 5：12 字段闭集、非法 key、子字段与顶层未知字段、缺省无 `environment`）；`packages/runtime/test/sandbox/env-binding.test.ts`（≥ 8：resolver 缺失 / 畸形、缺环境、`skillDigest` 不符、PATH 顺序、scratch 隔离、exec 越界拒绝、layout 变量互斥、无 `describe` 视为不支持）；`packages/runtime/test/sandbox/container-provider.test.ts`（≥ 8：注入假引擎断言只读挂载、只读 rootfs、cap drop、网络关闭、env 只含 allowlist、清理、退出码与字节、引擎错误映射；真实 Docker 用例沿用 `ows-run-container.test.ts` 形态并固定本地镜像摘要、`pullPolicy: 'never'`，拉取失败属环境原因，不得软化断言）；`packages/runtime/test/workflow/ows-env.test.ts`（≥ 4：宿主密钥变量不出现在子进程 env、`HOME` / `TMPDIR` 为临时目录且结束后删除、`volumes` 只读校验、allowlist 自定义）；既有 sandbox 测试按 12 字段请求逐一核对（不得删除既有断言）。
- 完成定义：不带 `environment` 的请求走原路径；带 `environment` 的请求在 `just-bash` / `monty` 上必为 `E_SANDBOX_ENV_UNSUPPORTED`；env 路径上零 `process.env` 写操作（源码扫描断言）。

### 4.16 文件与依赖顺序

```
T1 specs（无依赖）
 ├─ T2 runtime/agent/proactive + runtime/agent/session + browser 感知 + agent 选项
 │    └─ T3 node/proactive 权威 + 2 条路由
 ├─ T4 vision 契约实现（browser/vision, vision-provider；node/assembly/vision-provider）+ runtime/skills/visual
 │    └─ T5 权重 descriptor + 下载器 + model-proxy + CLI + 发布工作流
 ├─ T6 skills 管理面主动式（依赖 T2 开关模式）
 ├─ T7 R2S 前置段 + API2Skill（依赖 T1 契约、T4 视觉、T9 选择器可选）
 ├─ T8 S2S 文档与代码工具（依赖 T1 契约、基线 createSkillImport）
 ├─ T9 model-selector + advisor（依赖 T1）
 ├─ T13 包声明 / 锁解析 / 策略（specs 段）+ node 适配器与包平面重构（依赖 T1；可与 T2–T12 并行）
 │    ├─ T14 环境仓库 + 导入器接入 + skills-plane 3 路由 / 3 job op（依赖 T13、T11 路由表协调）
 │    └─ T15 请求 12 字段 + resolver + provider describe + container provider + OWS allowlist（依赖 T1 与 §3.16 布局；与 T14 可并行）
 ├─ T10 会话与跨会话表面（依赖 T2 ledger、T3 路由风格、T11 路由表协调）
 └─ T11 skills plane + 11 路由（8 + 3 env）+ 11 job op（8 + 3 env）+ `--serve`（依赖 T4、T7、T8、T9、T14）
      └─ T12 E2E 注册与协议脚本（依赖以上全部，可增量合入）
```

并行规则：T1 完成后，T2 / T4 / T6 / T8 / T9 / T13 / T15 / T10 可并行；T7 与 T9 可并行；T5 在 T4 后；T14 在 T13 后；T11 必须等 T4、T7、T8、T9、T10、T14 的导出稳定，且与 T14 共享路由表（最终 22 条）；T12 每合入一个任务包就追加对应注册项。每个包合并前必须 `npm run check` 全绿。

---

## 5. 使用方式（目标接口，实现完成后按下述方式调用）

### 5.1 环境变量

| 变量 | 作用 | 约束 |
| --- | --- | --- |
| `OPERON_MODEL_BASE_URL` | OpenAI 兼容 chat completions 根地址 | 与 `OPERON_MODEL_API_KEY` 必须成对，否则 `E_NODE_CONFIG` |
| `OPERON_MODEL_API_KEY` | 鉴权密钥 | 只从环境读取；不落盘、不进日志与结果 |
| `OPERON_MODEL` | 默认模型名 | 配置了远端就必须给出 |
| `OPERON_SKILLS_DISTILL_MODEL` / `OPERON_SKILLS_REWRITE_MODEL` / `OPERON_SKILLS_VISION_MODEL` / `OPERON_SKILLS_ADVISOR_MODEL` | 角色模型覆盖 | 未设时回退 `OPERON_MODEL` |
| `OPERON_MODEL_TIMEOUT_MS` / `OPERON_MODEL_MAX_TOKENS` | 超时与输出上限 | 非法数值按配置错误处理 |
| `OPERON_SKILLS_OFFLINE` | 离线开关 | 为真时不注入 advisor、不发起网络，distill / rewriter 保持确定性实现 |
| `OPERON_PROACTIVE` / `OPERON_PROACTIVE_SKILLS` / `OPERON_VISION` | 主动式、管理面、视觉开关 | `1/true/yes/on` 与 `0/false/no/off`，大小写不敏感；默认关闭 |
| `OPERON_ENV_ROOT` | 环境仓库根目录（内容寻址 `<key>/` 子目录所在） | 必须为绝对路径且不在 `os.tmpdir()` 下；缺省时仅环境相关方法与三条 env 路由报 `E_NODE_CONFIG`（"OPERON_ENV_ROOT is required for environment operations"），其余能力不受影响 |
| `OPERON_SKILLS_ROOT` | 技能目录根（`skillDir` 的 realpath 前缀校验基准） | 绝对路径；materialize 的 `skillDir` 越界即 400 `E_NODE_SKILLS_INPUT`（"skillDir is outside skillsRoot"） |
| `OPERON_PKG_POLICY` | 包策略模式 `strict` / `compat` | 默认 `strict`；`compat` 只保留旧命令（pip `--target`、`uv run`）且不参与新环境 key |
| `OPERON_PKG_OFFLINE` | 包安装离线开关 | 为真时各管理器追加离线参数；cache / wheelhouse 未命中即失败，不发起网络 |
| `OPERON_PKG_WHEELHOUSE` | 离线包目录（wheel / sdist 仓库） | 绝对路径；pip、pipx、uv 的离线来源（`--no-index --find-links`） |
| `OPERON_PKG_CONDA_CHANNELS` | conda 通道白名单（逗号分隔） | 默认 `conda-forge`；锁内出现未列出通道即 `E_NODE_PACKAGE_CHANNEL_DENIED` |
| `OPERON_PKG_CONDA_BACKEND` | conda 后端 `auto` / `micromamba` / `mamba` / `conda` | 默认 `auto`，探测顺序 `micromamba → mamba → conda`；全缺即 `E_NODE_PACKAGE_MANAGER_MISSING` |
| `OPERON_PKG_TIMEOUT_MS` | 单步安装超时 | 默认 600000；非法数值按配置错误 |

### 5.2 HTTP 路由（`/node/*`，共 22 条）

```bash
# 1) 导入资源（article / repository / video / artifact / api）
curl -s -X POST "$BASE/node/skills/resources:import" -H 'content-type: application/json' \
  -d '{"resource":{"kind":"api","platform":"openapi","spec":{ ... }},"name":"petstore-skill","approve":true,"lift":{"holdout":true,"query":"petstore"}}'

# 2) 校验 / 修复 / 优化 / 扩展
curl -s -X POST "$BASE/node/skills/validate"  -d '{"text":"---\nname: demo\n---\n..."}'
curl -s -X POST "$BASE/node/skills/optimize"  -d '{"text":"...","instruction":"tighten steps"}'
curl -s -X POST "$BASE/node/skills/extend"    -d '{"text":"...","instruction":"add a step that verifies the response","files":{"scripts/check.js":"..."}}'

# 3) 文档导入（九阶段）与 wiki 检索
curl -s -X POST "$BASE/node/skills/documents:import" -d '{"text":"...","extras":{"references/guide.md":"..."},"approve":true,"lift":{"holdout":true,"query":"..."}}'
curl -s "$BASE/node/skills/wiki?q=petstore&topK=5"

# 4) 视觉标注与模型选择
curl -s -X POST "$BASE/node/vision/annotate" -d '{"image":{"path":"/abs/shot.png"},"tasks":["caption","ocr"]}'
curl -s -X POST "$BASE/node/models/select"   -d '{"select":{"kind":"vision","candidates":[...]}}'

# 5) 会话
curl -s -X POST "$BASE/node/session/turn"    -d '{"sessionId":"s1","role":"user","text":"..."}'
curl -s -X POST "$BASE/node/session/recall"  -d '{"sessionId":"s1","query":"...","scope":"session"}'
curl -s "$BASE/node/session/summary?sessionId=s1"

# 6) 技能环境（宿主侧内容寻址仓库；materialize 返回 environment key，运行期经 SandboxRunRequest.environment 绑定）
curl -s -X POST "$BASE/node/skills/environments:materialize" -d '{"skillDir":"/abs/skills/petstore-skill"}'
curl -s -X POST "$BASE/node/skills/environments:verify"      -d '{"key":"<64 位小写十六进制>"}'
curl -s -X POST "$BASE/node/skills/environments:gc"          -d '{"keep":["<key>"],"graceMs":86400000}'
```

错误映射固定：请求体非法 → 400 `E_NODE_SKILLS_INPUT` / `E_NODE_SESSION_INPUT`；未注入平面 → 501 `E_NODE_SKILLS_UNWIRED`；方法不允许 → 405；未知路由 → 404；引擎失败 → 502 `E_NODE_SKILLS_FAILED` / `E_NODE_SESSION_FAILED`（消息 `"${code}: ${message}"`）。环境三路由：`skillDir` 越界或坏 body → 400 `E_NODE_SKILLS_INPUT`；缺 `OPERON_ENV_ROOT` → 501 `E_NODE_CONFIG`；`verify` 判定不符返回 200 `{ ok: false, key, failures }`；并发构建争用超时或 materialize 具名失败 → 502 `E_NODE_SKILLS_FAILED`（消息带 `E_NODE_ENV_BUSY` / `E_NODE_ENV_SIZE` / `E_NODE_PACKAGE_*` 原因）。

### 5.3 二进制 `operon-node`

```bash
# job 模式：stdin 一个 JSON，stdout 一个 JSON 行
echo '{"op":"skills-search","q":"petstore","topK":5}' | node packages/node/bin/operon-node
echo '{"op":"model-select","select":{"kind":"distill","candidates":[...]}}' | node packages/node/bin/operon-node

# 模型管理（不下载 / 只校验 / 下载并校验）
node packages/node/bin/operon-node models list
node packages/node/bin/operon-node models verify --model florence-2-base-ft
node packages/node/bin/operon-node models setup  --model florence-2-base-ft --cache-dir ./.models

# 常驻服务（从环境装配 skills plane 与模型代理）
OPERON_MODEL_BASE_URL=... OPERON_MODEL_API_KEY=... OPERON_MODEL=... node packages/node/bin/operon-node --serve --port 8787
```

```bash
# 技能环境 job 模式（与 HTTP 三路由一一对应）
echo '{"op":"skills-env-materialize","skillDir":"/abs/skills/petstore-skill"}' | node packages/node/bin/operon-node
echo '{"op":"skills-env-verify","key":"<64 位小写十六进制>"}' | node packages/node/bin/operon-node
echo '{"op":"skills-env-gc","keep":["<key>"],"graceMs":86400000}' | node packages/node/bin/operon-node
```

job op 闭集（共 15 个）：基线 4 个 + 新增 11 个——`skills-import`、`skills-validate`、`skills-optimize`、`skills-extend`、`skills-import-document`、`skills-search`、`vision-annotate`、`model-select`、`skills-env-materialize`、`skills-env-verify`、`skills-env-gc`。

### 5.4 库 API（宿主直接嵌入）

```ts
import { createNodeSkillsPlaneFromEnv, createNodeSkillsPlane, createNodeServer, createNodeStorage } from '@agentix-e/operon-node';

const skills = createNodeSkillsPlaneFromEnv(process.env);
const server = createNodeServer({ storage: createNodeStorage({}), skills });
```

```ts
// 宿主要自定义视觉模型：实现 annotate 即可，其余交给注册表
const custom = {
  id: 'acme-vlm', contract: 'operon.vision.text/1', kind: 'custom',
  capabilities: ['caption', 'ocr'],
  annotate: async (input, request) => ({ schema: 'operon.vision.annotation/1', providerId: 'acme-vlm', capabilities: request.tasks, caption: '...' }),
};
const skills2 = createNodeSkillsPlane({ wiki, visionProvider: custom });
```

### 5.5 宿主自定义扩展点（七类端口）

| 端口 | 接口要点 | 宿主注入方式 |
| --- | --- | --- |
| 视觉 `VisionTextProvider` | `id`、`capabilities`、`annotate(input, request)`，可选 `load()` | `createNodeSkillsPlane({ visionProvider })` 或 `visionProviders: [...]` + 注册表 |
| 蒸馏 `SkillDistillProvider` | `distill({ resourceKind, evidence, images? })` 返回候选技能 JSON | `createResource2SkillImport({ provider })` 或 `providerId` + `registry` |
| 改写 `SkillRewriteProvider` | `rewrite({ text, files, diagnostics, instruction })` 返回文档 | `createSkill2Skills({ rewriter })` |
| 选择 `ModelAdvisor` | `advise({ kind, candidates, constraints })` 返回 `{ chosenId, reason }` | `createModelSelector({ advisor })` |
| 代码复验 `CodeCheckPort` | `check(source, language)` 返回语法结果 | `createSkill2Skills({ codeCheck })`；node 侧内置 `node:vm` 实现 |
| 环境解析 `EnvironmentResolver` | `resolve(key)` 返回 `{ root, layout, manifestDigest, skillDigest, pathEntries, vars } \| null` | `createEnvironmentResolver(store)`（node 侧），传给 `createContainerSandboxProvider({ envResolver })`；请求只带 `environment.key`，不携带 env / cwd |
| 沙箱 provider 能力声明 `SandboxProvider.describe` | `{ providerId, capabilities, filesystem: 'memory' \| 'overlay' \| 'rootfs', envBinding, network }` | 注册进 `createSandboxGateway`（`registry.ts`）；带 `environment` 的请求只交给 `envBinding && filesystem === 'rootfs'` 的 provider，无 `describe` 视为不支持 |

### 5.6 离线与降级语义（必须逐条测试）

- 平面离线（`OPERON_SKILLS_OFFLINE=1`）：`annotateVision` 无视觉 provider 时返回 `vision: null` 与 `fallback`；`selectModel` 走启发式；不发起任何 fetch。
- 开关关闭：`runtime.proactive === null`、`consult` 返回 `null`、`memory.recall` 0 次；`runtime.vision === null`、`perceive` 返回 `null`。
- 视觉缺失：`loader` 缺失 / 抛错 / 超时 → `state: 'absent'`，观测原样返回。
- 模型下载失败：校验失败即整批失败并清缓存；代理 407 抛 `ModelProxyAuthError`；解压遇穿越路径拒绝。
- `--serve` 半配置：退出 2，stdout 一行 `{ ok:false, code:'E_NODE_CONFIG', message }`。
- 环境缺失：`OPERON_ENV_ROOT` 未配置 → 环境方法与三条 env 路由报 `E_NODE_CONFIG`；`createPackagePlane` 未注入 `environment` → 构造期 `E_NODE_PACKAGE_PLANE_INVALID`（"package plane needs an environment store"）。
- 环境不可用：`resolver.resolve(key)` 返回 `null` → `E_SANDBOX_ENV_MISSING`；请求附带的 `skillDigest` 与 manifest 不符 → `E_SANDBOX_ENV_MISMATCH`；带 `environment` 的请求落到 `just-bash` / `monty` 或无 `describe` 的 provider → `E_SANDBOX_ENV_UNSUPPORTED`，不得回退宿主执行。
- 环境损坏：`verify` 发现摘要、大小、多余文件或只读位不符 → `E_NODE_ENV_TAMPERED`；`<key>.lock` 争用超时 → `E_NODE_ENV_BUSY`；体积超 `maxBytes` → `E_NODE_ENV_SIZE`；布局组合非法 → `E_NODE_ENV_LAYOUT`。
- 管理器缺失：12 适配器所需管理器不在宿主（含 conda 路径上 `micromamba` / `mamba` / `conda` 全缺）→ `E_NODE_PACKAGE_MANAGER_MISSING`；不自动联网下载管理器。
- 容器引擎不可用：`dockerode` 不可达或镜像拉取失败 → `E_SANDBOX_ENGINE_UNAVAILABLE`，环境请求具名失败，不回退宿主进程。

---

## 6. 测试与验收（实现完成才算完成）

### 6.1 单元 / 契约测试矩阵（`node --test`，与基线风格一致）

| 文件 | 用例数参考 | 必须断言的行为 |
| --- | --- | --- |
| `packages/specs/test/perception.test.ts` | ≥ 8 | 信封归一化、可见性闭集、截断标记、摘要稳定 |
| `packages/specs/test/vision-text.test.ts` | ≥ 10 | 能力闭集、请求映射、标注归一化、非法输出路径 |
| `packages/specs/test/skill-distill.test.ts` | ≥ 8 | 候选归一化、provenance、模态一致、缺字段拒绝 |
| `packages/specs/test/skill-rewrite.test.ts` | ≥ 8 | 改写计划 / 结果归一化、诊断码闭集、改名拒绝 |
| `packages/specs/test/model-select.test.ts` | ≥ 9 | 请求校验（空候选 / 重复 id / 超 32 个）、计划校验、回退字段 |
| `packages/specs/test/model-descriptor.test.ts` | ≥ 6 | descriptor 必填字段、文件哈希格式、版本标签合法性 |
| `packages/specs/test/session-turn.test.ts` | ≥ 6 | 轮次归一化、ordinal 非负、digest 稳定、敏感字段拒绝 |
| `packages/runtime/test/agent/proactive.test.ts` | ≥ 7 | 开关矩阵、五态、账本、关闭零调用、重放一致 |
| `packages/runtime/test/agent/session.test.ts` | ≥ 8 | ordinal 单调、write-behind、`beforeTurn`、scope 过滤、摘要 |
| `packages/runtime/test/skills/proactive-skills.test.ts` | ≥ 7 | 开关、关闭零检索、阈值与冷却、三态、census |
| `packages/runtime/test/skills/visual.test.ts` | ≥ 4 | `visualResourceFromFrames` 去重、空输入拒绝、gates 4/4 |
| `packages/runtime/test/skills/resource/*.test.ts` | ≥ 19 | evidence 五类、五门顺序与拒绝码、可执行性降级、package 结构、distill 确定性 / 超时 / 畸形 |
| `packages/runtime/test/skills/skill2skills.test.ts` | ≥ 12 | 缺陷矩阵、干净文档零误报、幂等、中英指令、改写器拒绝、轨迹优化只接受严格提升 |
| `packages/runtime/test/skills/model-selector.test.ts` | ≥ 11 | 30 场景、硬过滤、缓存、三类回退 |
| `packages/browser/test/perception.test.ts` | ≥ 8 | diff、dHash 阈值、空观测抑制、去重 |
| `packages/browser/test/agent-proactive.test.ts` | ≥ 3 | `proactive` 选项、`consult` 行为、开关隔离 |
| `packages/browser/test/agent-session.test.ts` | ≥ 4 | 同会话两轮先后关系、跨会话隔离与 `cross-session` 可见 |
| `packages/browser/test/vision.test.ts` | ≥ 6 | 开关解析、四种降级观测不变、关闭零加载 |
| `packages/browser/test/vision-provider.test.ts` | ≥ 8 | 契约矩阵、注册表、请求映射、downloader 接线 |
| `packages/browser/test/model-downloader.test.ts` | ≥ 9 | 首源回退、字节 / SHA 拒绝、缓存命中 0 请求、并发、取消、穿越路径 |
| `packages/node/test/model-proxy.test.ts` | ≥ 4 | 路由、缓存头、304、令牌不外泄、白名单外 404 |
| `packages/node/test/assembly-vision-provider.test.ts` | ≥ 7 | 鉴权头、`image_url` 载荷、超时、脱敏、畸形 JSON、多任务 |
| `packages/node/test/assembly-distill-provider.test.ts` | ≥ 6 | 鉴权头、多模态载荷、截断输出拒绝、脱敏 |
| `packages/node/test/assembly-resource2skill.test.ts` | ≥ 12 | 13 段全过、去重、拒绝探针、审批 / lift、选择器、`api` 资源一致 |
| `packages/node/test/assembly-skill2skills.test.ts` | ≥ 6 | 导入九阶段、extras、路径拒绝、自审批拒绝、临时目录清理 |
| `packages/node/test/assembly-model-advisor.test.ts` | ≥ 6 | 网关往返、超时回退、截断输出、错误脱敏、温度 0 |
| `packages/node/test/assembly-model-selection.test.ts` | ≥ 6 | 装配接线、默认路径逐字段一致 |
| `packages/node/test/proactive-authority.test.ts` | ≥ 6 | CAS、过期、重放、并发恰一胜 |
| `packages/node/test/session-http.test.ts` | ≥ 6 | 三路由、错误映射、请求体上限 |
| `packages/node/test/skills-plane.test.ts` | ≥ 7 | 选项校验、面方法、fromEnv 校验、offline 回退 |
| `packages/node/test/skills-http.test.ts` | ≥ 6 | 未接线 501、405 / 404、坏 body 400、vision / model 闭集、job 模式、`--serve` |
| `packages/node/test/models-cli.test.ts` | ≥ 4 | `list` / `verify` 退出码与输出形状 |
| `packages/specs/test/package-detect.test.ts` | ≥ 14 | 12 个源的正例、锁优先级与冲突、缺锁、PnP 拒绝、多 Python 环境拒绝、PEP 723 固定 / 未固定、`pipx.json` 六种非法、conda 通道 / URL / 哈希、`parsePackageLock` 各锁格式与坏格式、策略归一化默认值与非法值 |
| `packages/node/test/assembly-package-adapters.test.ts` | ≥ 16 | 12 适配器 argv 矩阵（严格 / `allowScripts` / `allowSdist` / `offline` / `requireHashes` 三档）、凭据只以文件路径注入且 argv 无秘密、管理器缺失、SBOM 各来源解析、锁漂移、超时与 spawn 失败映射 |
| `packages/node/test/assembly-package-git.test.ts`（更新） | 不低于既有用例数 | 真实离线安装改走环境仓库；postinstall 不执行、sdist 拒绝、篡改锁拒绝、SBOM 与锁一致、技能目录零新增文件 |
| `packages/node/test/env-store.test.ts` | ≥ 14 | key 稳定性与六项输入敏感性、命中 0 spawn、staging 失败零残留、并发同 key 恰一构建、只读位、篡改与多余文件 → `E_NODE_ENV_TAMPERED`、布局非法 → `E_NODE_ENV_LAYOUT`、体积上限 → `E_NODE_ENV_SIZE`、gc 保留 / 宽限 / 恢复写权限、resolver 只返回 allowlist 字段 |
| `packages/node/test/skills-env-http.test.ts` | ≥ 6 | 三路由成功与错误映射、`skillDir` 越界 400、verify 判定 200、未注入 501、二进制三个 op、半配置退出 2 |
| `packages/runtime/test/sandbox/request-env.test.ts` | ≥ 5 | 12 字段闭集、非法 key、子字段与顶层未知字段、缺省无 `environment` |
| `packages/runtime/test/sandbox/env-binding.test.ts` | ≥ 8 | resolver 缺失 / 畸形、缺环境、`skillDigest` 不符、PATH 顺序、scratch 隔离、exec 越界拒绝、layout 变量互斥、无 `describe` 视为不支持 |
| `packages/runtime/test/sandbox/container-provider.test.ts` | ≥ 8 | 只读挂载、只读 rootfs、cap drop、网络关闭、env 只含 allowlist、清理、退出码与字节、引擎错误映射；真实引擎用例固定本地镜像摘要与 `pullPolicy: 'never'` |
| `packages/runtime/test/workflow/ows-env.test.ts` | ≥ 4 | 宿主密钥变量不出现在子进程 env、`HOME` / `TMPDIR` 临时且结束删除、`volumes` 只读校验、allowlist 自定义 |
| `packages/playground/test/session-panel.test.ts` | ≥ 4 | 面板协议兼容、可选字段、摘要渲染 |
| `packages/node/test/http.test.ts`、`examples/host/test/user-stories-host-servers-e2e.test.ts` | 更新深比较 | 路由表 22 条 |

另需：`scripts/fuzz-surfaces.mjs` 覆盖新增输入面（请求体、候选列表、provider 输出、descriptor）；`scripts/audit-contracts.mjs` 登记新契约；`scripts/audit-capabilities.mjs` 无新增未接导出；`scripts/audit-e2e-registry.mjs` 校验注册表。

### 6.2 E2E 注册矩阵（分层，全部落注册表并由 CI 跑）

| 层 | 入口 | 覆盖场景 | 注册项示例 |
| --- | --- | --- | --- |
| L0 契约 | `specs` 单测 | 13 个契约字符串（含包计划与环境 manifest）的合法 / 非法归一化、包锁解析与策略归一化 | `spec.*` |
| L1 引擎 | `runtime` / `browser` 单测 | 感知、决策、会话账本、视觉资源、R2S 四阶段、S2S 五操作、选择器、环境 key 计算与 resolver、provider `describe` 能力判定 | `engine.*` |
| L2 组装 | `node/assembly` 单测 | 13 段导入、九阶段导入、选择器接线、provider 注入、包平面 12 适配器、环境仓库 staging / 只读 / 篡改 / gc、外部技能导入 12 阶段 `install` 段、技能目录零写入 | `assembly.*` |
| L3 路由 | `createNodeServer` 真启动（loopback 随机端口） | 22 条路由的成功 / 400 / 405 / 404 / 501 / 502、`/node/models/<sha>` 304 与缓存头、三条 env 路由的 200 / 400 / 501 / 502 | `http.*` |
| L4 二进制 | 子进程 `operon-node` | 15 个 job op（4 基线 + 11 新增）、`models verify/setup`、`--serve` 半配置退出 2、SIGTERM 有界退出 | `bin.*` |
| L5 浏览器 | `playwright-core` + 本地控制页（不依赖外网） | 感知 18 ticks、视觉关闭 / 缺失 / 超时三种降级、两轮会话的写作与召回 | `browser.*` |
| L6 跨包与会话 | `examples/host/test/proactive-host-e2e.test.ts`；operon ↔ cortex 记忆后端 | 两轮同 session、跨 session 检索、技能 provenance 带 `sessionId`、技能导入物化环境后带 `environment` 的请求在容器 provider 上执行（`dockerode` 与本地镜像不可用时在交付说明写明未验证） | `host.*` |
| L7 模型与协议 | `benchmarks/*` 脚本 | 下载校验与回退、发布干跑、主动式判定、记忆基准适配、环境仓库四象限与依赖隔离协议 | `bench.*` |

### 6.3 权威评估协议（实现完成后按此跑；结果文件入仓，不进文档）

| 协议 | 数据 / 环境 | 指标 | 通过门槛 |
| --- | --- | --- | --- |
| 感知压缩 | 固定控制页 18 ticks（8 类事件） | 事件召回、字节压缩比、token 估算、延迟 p50 / p95 | 召回 14/14；压缩 ≥ 10×；p95 ≤ 250 ms |
| 主动式（开 / 关） | MemoProBench 风格的窗口标注集（正 / 已解决 / 语义近邻负样本三类均衡）+ 同 harness 的在线模式 | 严格准确率（内容 + 时机）、over-trigger、early、fires/clip、配对精确检验 | 关闭态 `memory.recall` 0 次且严格准确率 0；开启态严格准确率显著高于关闭态（p < 0.001）且至少达到公开无训练 harness 的同口径水平（MemoProAgent 无训练 37.5% / 38%，RL 42.4% 作为参照上限）；FTR ≤ 5% |
| 决策点指标 | PWR 口径：Interrupt F1、Silent F1、Turn Macro-F1、PQS | 四指标 + 负样本沉默正确率 | 负样本 Silent F1 ≥ 0.8；Macro-F1 不低于同表基线 |
| 同会话 / 跨会话记忆 | LoCoMo 子集、LongMemEval 五类各 ≥ 20 题、MemoryAgentBench 增量多轮 | QA F1 / 准确率、evidence recall、上下文预算内命中 | 开启会话连续性后跨会话题准确率提升且不退化 LoCoMo（差值落在同配置重复运行波动内） |
| R2S 五门与下游 | 公开 `microsoft/RESOURCE2SKILL` 抽样（每类资源 ≥ 10 条）+ 自建 15 条拒绝探针 | 五门通过率、拒绝闭集、去重命中、确定性字节一致、下游任务分（无技能 vs 有技能，同模型同 harness） | 拒绝探针 15/15 闭集；同输入三次运行逐字节一致；下游任务分提升方向与论文一致（+11.9pp 为论文参照，不要求复现其绝对值）且统计显著 |
| API2Skill | 公开 OpenAPI 规范（Petstore 等） | 操作集合一致、参数签名完整、五门通过 | 与直接 `ingestApiSkill` 的操作集合逐项相等；参数签名无遗漏 |
| S2S | 公开教程类技能文档抽样 + 注入缺陷矩阵 + 中英指令集 | 检出率、误报率、幂等、意图分类、导入与检索 hit@1 | 注入缺陷检出 100%、干净文档零误报、幂等 100%、hit@1 ≥ 95% |
| SkillOpt 轨迹优化 | 带评分器的小型 held-out（离线回放） | held-out 分提升、回归率、编辑接受率 | 只接受严格提升（代码断言）；候选文档零回归 |
| 模型选择 | 30 场景 + 固定策略对照 + 故障注入（超时 / 截断 / 不可行计划） | 选对率、违规数、重放一致、回退标注 | 30/30 正确；0 约束违规；回退后仍 30/30 |
| 模型下载与发布 | loopback 镜像 + 真实 Release 资产（需外网） | 字节与 SHA 一致、缓存命中 0 请求、回退成功、干跑退出 0 | 校验 100%；缓存命中 0 请求；403 / 407 回退成功；工作流 YAML 过配置门禁（未实际运行则如实标注） |
| 依赖隔离与复现 | 同一库两个版本的两个技能（离线夹具）、50 轮并发交错执行、篡改 / 只读写入探针 | 版本串扰次数、同锁重导入 spawn 次数、冷 / 热物化耗时、同机共享 key 的磁盘占用、篡改与只读写入拒绝率 | 串扰 0 次；同锁重导入 0 次 spawn、0 次网络；篡改 100% 报 `E_NODE_ENV_TAMPERED`；对只读环境写入 100% 失败；同锁同机多技能共享一份环境目录 |
| 包管理器覆盖 | 12 适配器各一组离线固定夹具（conda 臂用固定 SHA-256 的 `micromamba` 与仓内最小通道夹具） | 离线安装成功率、SBOM 与锁一致率、脚本 / sdist 拒绝率、缺锁 / 冲突 / 漂移拒绝率 | 12/12 成功；SBOM 与锁逐项一致 100%；`allowScripts: false` 下 postinstall 0 次执行；`allowSdist: false` 下 sdist 0 安装；缺锁 / 冲突 / 漂移 100% 具名拒绝 |

所有对外可比的数字必须在同一 harness、同一答题 / 判定模型下取得；“与论文一致”只作为方向性参照，不宣称复现其绝对值。

### 6.4 验收判定（DoD，全部满足才算完成）

1. §4.1–§4.15 的任务包全部合入远程 `master`；`npm run check` 全绿；`npm run coverage` 每文件四维 ≥ 95%。
2. §6.1 每张测试文件存在且用例数不低于参考值；§6.2 注册表每项有可执行命令且 CI 真实运行；§6.3 每个协议有脚本与结果文件。
3. 默认路径回归：不传新选项时基线 5,490 项测试全部通过，且至少一条测试断言“未配置时行为逐字段等于基线”。
4. 失败闭集：所有拒绝路径有测试，错误码与 §3.14 完全一致（不得新增未登记错误码）。
5. 安全：仓库、测试夹具、脚本、结果文件中 0 个密钥字面量（扫描三类凭据前缀形态）；`specs` 不读环境变量。
6. 诚实边界：未在 GitHub 实际运行的工作流、未验证的宿主路径、需外网才能跑的协议，在交付说明中逐条写明“未验证”。
7. 缺口回执：§1.3 的 G1–G21 每条都能对应到已合入的代码位置与测试名。

### 6.5 目标值（设计门槛，不含任何未经复现的实测）

| 指标 | 基线（实现前） | 验收门槛 |
| --- | --- | --- |
| 观测字节压缩 | 无感知层 | ≥ 10× |
| 事件召回 | — | 100% |
| 开关关闭时的记忆调用 | — | 0 次 |
| 主动式严格准确率 | 无主动式（0） | 显著高于关闭态；同 harness 下达到公开无训练 harness 水平 |
| 负样本误触发率 | — | ≤ 5% |
| 视觉盲区 OCR 命中 | 无视觉通道 | canvas 页 marker ≥ 3/4 |
| R2S 拒绝探针 | — | 15/15 闭集 |
| R2S 五门一致性 | — | 三次运行逐字节一致 |
| S2S 缺陷检出 | 无文档工具 | 100% 且零误报 |
| 模型选择 | 无选择器 | 30/30 且 0 违规 |
| 跨会话记忆 | 无会话连续性 | 跨会话题准确率提升且 LoCoMo 不退化 |
| 依赖隔离与复现 | 依赖装在技能目录（`--target` / `uv run`）或宿主共享环境 | 同 key 重导入 0 次 spawn；跨技能版本串扰 0 次；环境只读写入 100% 拒绝；技能目录安装后字节不变 |
| 包管理器覆盖 | npm、pip、uv（PEP 723）三源 | 12 适配器（npm、pnpm、yarn v1 / berry、bun、pip、uv 项目、poetry、pipenv、pdm、pipx、conda / mamba）离线安装成功；严格策略下未锁定、缺锁、冲突、漂移、PnP、editable、通道外来源 100% 具名拒绝 |

---

## 7. 外部 npm 依赖

### 7.1 运行时（产品依赖）

**结论：不新增任何运行时依赖。** 新增能力全部用 Node 与浏览器内置（`node:crypto` 的 SHA-256、`node:fs`、`node:stream`、`node:vm`、`globalThis.fetch`、`AbortController`、`Cache Storage`）。`packages/browser` 运行时依赖保持 `@agentix-e/operon-runtime` 与 `@agentix-e/operon-specs` 两项，且 `packages/*/src` 不得出现 `onnxruntime`、`@huggingface/transformers` 的导入。

包管理与执行环境同样不新增运行时依赖：锁解析、策略归一化与环境 key 计算在 `specs` 用纯 TypeScript 实现；环境仓库只用 `node:fs` / `node:crypto` 与既有受控进程封装；容器 provider 复用 `packages/runtime` 既有的 `dockerode 5.0.1`（懒加载，与 `workflow/ows-process.ts` 同一模式），不引入额外 Docker 客户端或容器编排 SDK。

### 7.2 适配器（可选，宿主注入，不进核心依赖）

| 依赖 | 用途 | 选它的理由 / 被否决的选项 |
| --- | --- | --- |
| `onnxruntime-node` | 在 CPU 服务器上跑本地 VLM（Florence-2 / Qwen2.5-VL 的 ONNX） | 官方 ONNX Runtime 的 Node 绑定，执行提供器可换（CPU / CUDA / DirectML）；否决 `@tensorflow/tfjs-node`（不跑 ONNX、VLM 支持弱）与 `llama.cpp` 绑定（GGUF 而非 ONNX，无法服务浏览器同一份权重） |
| `onnxruntime-web` | 浏览器内 WASM / WebGPU 推理 | 与 `onnxruntime-node` 同一算子与模型；可用 `webgpu` 优先、`wasm` 兜底；否决直接用 WebGPU 自写 kernel（工作量与算子覆盖不可行） |
| `@huggingface/transformers` | 仅作可选的 tokenizer / processor 封装（Florence-2 的 task token 与后处理、Qwen2.5-VL 的 processor） | 它内置 ONNX 推理与后处理，省去自写 BPE 与任务后处理；但会把 ~1MB+ 的 JS 与全部 pipeline 带进来，因此只允许出现在示例宿主或单列的可选包，禁止进入 `packages/*/src`。否决在核心自写 tokenizer（维护成本高、易与官方后处理漂移） |
| `playwright-core` | 感知 E2E 的 Chromium 驱动 | 只在测试与 `benchmarks/` 使用，不进发布包 |
| `micromamba` / `mamba` / `conda` | 宿主侧 conda 前缀物化（`create --prefix`） | **外部二进制，不进 npm 依赖**：`micromamba` 为单文件静态二进制，支持 `--no-rc --no-env`，CI 可按固定 URL 与 SHA-256 安装；宿主已装 `mamba` / `conda` 时按探测顺序回退；否决 npm 里的 conda 包装（平台二进制与版本不可控）与手写 conda 包解压（渠道与依赖求解不可复现） |

### 7.3 明确不引入

- 任何在运行时从 CDN 拉权重的依赖；任何自带推理服务器的封装；任何把模型名写进 `specs` 的库。
- 向量数据库 / 图数据库客户端（记忆由 cortex 与宿主存储承担）。
- 训练框架与 RL 库（SkillOpt 式优化只做文本编辑与验证门控，不做权重训练）。
- npm / pip 的依赖求解与包树库（如 `@npmcli/arborist`、`pip-tools`）：锁解析只读取已存在的锁文件，不重新求解依赖图，也不执行包管理器 JS API。
- conda 的 JS 包装或内嵌发行：只通过宿主外部二进制调用，不在 npm 依赖中携带 conda 运行时。

---

## 8. 并行推进最优路径（质量零错误）

**合并顺序与门禁**：每个任务包独立 PR；合并前本地与 CI 都必须通过 `npm run check` + `npm run coverage`；禁止 `skip`、`|| true`、`continue-on-error`、删除既有断言换绿；回归即 revert，不找理由。

| 里程碑 | 任务包 | 可并行 | 完成定义 | 测试增量参考 |
| --- | --- | --- | --- | --- |
| M1 契约 | T1 | 与任何包并行（先合） | 7 个 specs 测试文件通过，`packages/specs` 零导入 | +55 |
| M2 感知 / 主动式 / 会话账本 | T2 | 与 T4、T6、T8、T9 并行 | 开关默认关闭零调用；会话先后关系断言通过 | +30 |
| M3 双端权威 | T3 | 依赖 T2 | 2 条路由、CAS / 重放 / 并发测试通过 | +12 |
| M4 视觉与权重 | T4 → T5 | 顺序 | 降级不变性、契约矩阵、下载校验、代理与 CLI 测试通过 | +50 |
| M5 技能产线 | T6、T7、T8、T9 | 四者可并行（均只依赖 T1，T7 可选依赖 T4/T9） | 13 段导入、15 条拒绝探针、五操作工具、30 场景选择器全绿 | +85 |
| M6 会话与产品入口 | T10 → T11 | T10 依赖 T2；T11 依赖 T4、T7、T8、T9、T10 | 3 条会话路由、8 条 skills 路由、8 个新增 job op（T11 合入时 12 个）、`models` 子命令、`--serve` 全绿；路由表 19 条（T14 追加 3 条 env 路由后 22 条） | +45 |
| M7 注册与评估 | T12 | 随各里程碑增量合入 | E2E 注册审计通过；各协议脚本可复跑；工作流 YAML 过配置门禁 | +15 |
| M8 包管理与执行环境 | T13 → T14 + T15 | T14 依赖 T13 且与 T11 共享路由表；T15 依赖 T1 与 §3.16 布局（与 T14 可并行） | 12 适配器 argv 矩阵、锁解析、环境 key / 只读 / 篡改 / gc、12 字段请求、provider `describe` 校验、容器 provider、OWS allowlist 全绿；路由表 22 条、job op 15 个 | +75 |

**步骤（单会话可顺序执行的线性化路径）**：

1. 检出 `operon@efb16a3`，`npm ci`，`npm run build && npm run check` 确认 5,490 项全绿作为起点。
2. 读 §1.2 与 `docs/architecture.md`，确认边界：`specs` 仅追加、`agent` 保持浏览器安全、`skills` 不导入 `workflow`。
3. T1 契约与归一化 + 测试（13 个契约字符串，含包计划 `operon.package.plan/1` 与环境 manifest `operon.env.manifest/1`）。
4. T2 感知、主动式开关、会话账本 + 浏览器 `perceive` / `consult` / `session` 选项 + 测试。
5. T4 视觉契约与三类适配器（本地注入、OpenAI 兼容、宿主自定义）+ `visualResourceFromFrames` + 测试。
6. T5 descriptor、流式下载器、同源代理、`models` 子命令、发布脚本与工作流 + 测试。
7. T9 选择器与 advisor + T6 管理面 steward + T8 文档与代码工具（互不依赖，可交替）+ 测试。
8. T7 R2S 前置段与 API 资源分支（阶段数 = 4 + 基线 9）+ 测试。
9. T3 双端权威与 2 条路由 + 测试。
10. T10 会话与跨会话表面（runtime / node / playground / browser）+ 测试。
11. T11 skills plane、8 条 skills 路由、8 个新增 job op、`--serve`、`check-imports` 导出面登记 + 测试；同步既有路由表深比较（此时 19 条，T14 后 22 条）。
12. T13 包声明检测、锁解析、策略归一化与 12 适配器 + 测试；按 §4.0 第 7 条清单同步更新依赖旧 `--target` / `uv run` 的调用点。
13. T14 环境仓库（staging / 只读 / 篡改 / gc）、导入器接入、三条 env 路由与三个 env job op + 测试；T15 请求第 12 字段、`EnvironmentResolver`、provider `describe`、容器 provider、OWS allowlist + 测试；路由表最终 22 条、job op 15 个。
14. conda 集成臂：按固定 URL 与 SHA-256 安装 `micromamba`，用仓内离线通道夹具验证 `create` 与 `conda-meta` SBOM；不可用时在交付说明写明原因。
15. T12 把所有能力登记进 `benchmarks/E2E-REGISTRY.json`，补 `examples/host` 三个宿主示例与 E2E 测试。
16. 跑 §6.3 全部协议（需外网与权重的单独标注环境前提），结果文件入仓。
17. `npm run check && npm run coverage` 全绿后提交；提交说明写明每项 G1–G21 的落点、哪些协议需要外网、工作流是否实际运行。

---

## 9. 风险与不变量

**风险（附来源，均有公开依据或基线机制支撑）**

1. **真实端点输出不稳定**：同一请求在 OpenAI 兼容端点上可能因输出上限被截断（`finish: 'length'`）或返回非 JSON。缓解：advisor / 蒸馏 / 改写都必须有输出上限参数；截断视作无效结果并标注回退（advisor）或闭集拒绝（蒸馏 / 改写）；不得当异常崩溃。
2. **改写输出不合法**：模型可能改名、删步骤、改动代码语义。缓解：模型输出必须过确定性复验（技能名一致、诊断码不增、代码语法通过、危险模式零命中），失败给 `E_SKILL_REWRITE_*` 闭集码。
3. **模型加载与推理耗时**：浏览器内 WASM 下小模型单次推理可达每秒级到数十秒；Florence-2 在 WebGPU 才实用。缓解：视觉必须异步、可超时（默认 30,000 ms）、可降级；浏览器默认不启用需大显存的模型；WebGPU 不可用时回落服务端或关闭。
4. **外部模型与资产的可获得性**：ONNX 仓库的量化变体可能只有部分文件；GitHub Release 无 CORS 头、单文件体积受限；Hugging Face 可能限流。缓解：descriptor 固定 revision 与逐文件哈希；默认走同源代理；`setup` 支持镜像与代理；`verify` 不联网只校验本地文件。
5. **基准不可横比**：记忆与主动式基准的分数高度依赖答题模型、判定模型与提示。缓解：所有对外数字标注 harness 与模型；只做同 harness 对照；不引用不可复现的绝对值。
6. **SOTA 诉求与诚实性**：排行榜位次取决于同榜其他系统与提交时间。缓解：文档只写“同口径复现 + 提交即可比较”的协议与门槛；任何“优于某系统”的陈述必须有同 harness 结果文件支撑，否则不写。
7. **跨包导出面**：`audit-capabilities.mjs` 要求每个导出都有模块外调用点，`check-imports.mjs` 要求导出面登记；漏登记会让门禁红。缓解：每个任务包提交时同步导出面与调用点。
8. **测试基础设施抖动**：外网依赖（镜像、容器拉取）会偶发失败。缓解：CI 保持重试与预热；不得因此删除断言或改断言阈值。
9. **会话标识与隐私**：`sessionId` 与 `owner` 可能被用作用户标识。缓解：拒绝把邮箱 / 密钥形态写入 `sessionId`（归一化校验）；跨会话检索限定在同 `owner` + `deviceId`。
10. **包平面收紧是破坏性变更**：删除 `--target` 写回与 `uv run` 会使依赖旧命令的测试与脚本失败。缓解：按 §4.0 第 7 条清单同步更新调用点；`mode: 'compat'` 只保留旧命令且不参与新环境 key；未声明依赖的技能零影响；提交说明逐条列出更新点。
11. **conda 体积、渠道与许可**：conda 前缀可达数百 MB，`defaults` 与第三方渠道的许可条件不同。缓解：通道白名单默认仅 `conda-forge`，未列出即 `E_NODE_PACKAGE_CHANNEL_DENIED`；`maxBytes` 上限 `E_NODE_ENV_SIZE`；key 可达性使同锁同机共享一份；CI 只用固定摘要的最小通道夹具。
12. **venv 依赖镜像 Python 主次版本**：venv 的 `bin/python` 指向基础解释器，镜像版本不匹配会在运行期失败。缓解：venv 型环境要求 `images.python[<major.minor>]` 与 manifest 的 `runtimes.python` 一致，否则 `E_SANDBOX_ENV_MISMATCH`；conda 前缀自带解释器可用 `images.default`。
13. **宿主工具链行为差异**：`pipenv` / `pdm` / `poetry` / `pnpm` 的宿主版本会改变锁解析、目录布局与默认策略。缓解：`adapterVersions` 进入 manifest 与 key，不同版本不共享环境；测试矩阵固定管理器版本；`pipenv` 用例断言环境落在仓库内。
14. **`uv run` 旧路径的解析期执行**：`uv run` 会在解析依赖时执行技能脚本并可能联网。缓解：删除该路径，PEP 723 与 `uv.lock` 一律先物化到环境仓库再做只读绑定，执行只发生在沙箱内；未精确固定按 `E_NODE_PACKAGE_UNPINNED` 拒绝。
15. **容器引擎不可用**：`dockerode` 不可达、镜像缺失或拉取失败。缓解：`E_SANDBOX_ENGINE_UNAVAILABLE` 具名失败且不回退宿主执行；测试用固定本地镜像与 `pullPolicy: 'never'`，拉取失败属环境原因并如实记录。

**不变量（实现后必须成立）**

1. 默认路径零改动：未配置时所有既有测试逐字段通过。
2. 开关关闭即惰性：不调用记忆、不调用 gate、不加载模型、不发起网络。
3. 服务端权威：浏览器不做权威写；`authority` 单调递增；过期即既有 `E_AGENT_HOST_AUTHORITY_STALE`。
4. 时钟与随机只从注入获取；同一输入重放逐字节一致。
5. `specs` 零导入、零环境变量；`browser` 不导入 `node:*` 与服务器运行时根；核心不导入推理框架。
6. 任何写入技能库的动作都经基线九阶段导入（含审批、非自审批、四道 gates、lift 证据），不得旁路。
7. 任何模型输出都先归一化再受确定性门判定；拒绝不写 wiki、不写记忆。
8. 任一模型失败、超时、畸形输出只产生闭集错误码或降级状态，观测原样返回。
9. 任何未经字节数与 SHA-256 校验的权重不得进入缓存或模型工厂。
10. 模型选择只在可行集内；advisor 失败必回退启发式并如实标注。
11. 密钥只从环境或宿主解析函数读取，错误消息脱敏，结果与日志无密钥。
12. 工作流未实际运行前不得声称已发布权重。
13. 会话记忆：同一轮先召回后写入；`beforeTurn` 保证当前轮不回显；跨会话检索限于同 `owner` + `deviceId`。
14. 安装只在宿主侧（包平面与环境仓库），沙箱内不安装、技能目录零写入；未声明依赖的技能零 spawn、零环境目录。
15. 环境目录构建完成即只读；任何写入尝试失败；校验发现摘要 / 大小 / 多余文件 / 只读位不符即 `E_NODE_ENV_TAMPERED`。
16. 无进程级环境改写：不写 `process.env`、不 `process.chdir`、不拼接宿主 `PATH`；环境变量只来自 resolver 产物与固定 allowlist。
17. 带 `environment` 的请求只能落到 `describe()` 声明 `envBinding && filesystem === 'rootfs'` 的 provider，否则 `E_SANDBOX_ENV_UNSUPPORTED`；无 `describe` 视为不支持。
18. 容器 provider：只读环境挂载、只读 rootfs、`CapDrop: ['ALL']`、`no-new-privileges`、默认无网络、每 run 独立 scratch 且结束删除。
19. 环境 key 由技能摘要、声明清单摘要、策略摘要、平台、运行时主次版本与适配器版本共同决定；任一变化即不同 key，同 key 命中 0 次 spawn、0 次网络。
