# 预登记：DISO Task 1 个体单候选无别名准入（`R+` F1 ≥0.9100 且 P ≥0.9800）

> 状态：**decided（F1–F5 全部通过：`R+` micro F1 0.9073 → 0.9109，P 0.9834，R 0.8484；准入保留）**
> 处理臂：`ontology-diso.yml` `complete=on`、`model=deepseek-chat`、`budget_cny=5`、`batch_size=12`（与 §236.286 同一调用线）
> 当前对照（已读数，§236.286，run `50634817096`）：`R+` micro P **0.9833** / R **0.8422** / F1 **0.9073**（tp 411 / judgeable 418 / |A| 489 / |R| 488；macro P 0.9692 / R 0.8065 / F1 0.8731），`R` 次参考 micro P 0.9932 / R 0.7176 / F1 **0.8332**，成本 **¥0.060398**（28 calls）。公开表 SOTA 读数（+0.0373 vs LogMapLLM 0.870）。

## 1. 问题（来自 §236.286 剩余 27 个 I-I 格的离线审查）

§236.286 剩余 77 格中 27 个是 I-I（19 个金标已在候选清单中而模型弃权/未选，8 个无候选）。盲目准入全部单候选个体项（116 项）会带来 +9 TP / +5 可判假阳（`P` 0.9833 → 0.9722），不可直接用：同名的 JC3IEDM 码与 Brick 标签/单位常常一对多，单候选标签本身不构成身份证据。

对 116 项逐项按「源与候选都无短别名文本，且标签折叠后相等」筛选，得到 **21 项**（`jc3iedm-brick` 20 项：`ACTIVE`、`ACTIVE-1`、`LIGHT-0`、`LIGHT-5`、`LOW`、`MEDIUM-1`、`MIXED-5`、`NO-*` 14 项；`jc3iedm-mio` 1 项：`FOOT-1→Foot`）。离线投影显示这 21 项新增 20 对（`jc3iedm-mio` 的 `FOOT-1→Foot` 与基线模型选择重合，被去重），其中 **3 TP**（`ACTIVE`、`ACTIVE-1`、`LOW`）+ **17 非可判**，**0 新增可判假阳**；其余带别名文本或标签不等的单候选项仍交给模型，多候选列表保持原样。

## 2. 改动（一条通用结构规则，不写 per-pair / per-ontology 表）

| 位置 | 改动 | 作用 |
| --- | --- | --- |
| `packages/cortex-eval/src/ontology-diso-completion.ts` | 新增 `admitDisoIndividualCompletionItems(items)`：仅当 `candidates.length===1`、源与候选的 `aliases` 都为空、且 `normalizeName(item.label)===normalizeName(candidate.label)` 时确定性选出该候选；按 source/target IRI 排序 | 把「共享标签 + 无竞争别名证据」的单候选项从模型选择中独立出来；带别名的同名簇成员（如 `LOW-1`）与多候选列表仍由模型判断 |
| `tools/diso-complete.mjs` | 每个 pair 先计算 `admittedIndividuals` 并并入最终 `completions`；`--items-out` 增加 `admittedIndividuals`；meta 增加 `admittedIndividuals`；**模型提示、候选清单与批次保持不变**（262 项 / 28 批 / 28 calls），只在其结果上叠加确定性准入 | 单变量检验：与 §236.286 同提示同批次，消除 21 项的模型随机弃权；与模型选择重复时按原 `conflictsDropped` 语义去重 |
| 测试 | `ontology-diso-individuals.test.ts` 新增 4 个 `admitDisoIndividualCompletionItems` 测试（折叠标签无别名准入、多候选/标签不等/空候选拒绝、按 source/target 排序与确定性、空输入）；`test_diso_completions_cli.py` 新增准入 fixture 与 CLI 准入/去重测试 | 固定规则边界、排序、去重语义与 `admittedIndividuals` 计数 |

## 3. 确定性本地核对（零模型调用，基于 §236.286 工件与本地重评）

| 项 | §236.286 | 本轮投影（`admittedIndividuals` 叠加） | 说明 |
| --- | ---: | ---: | --- |
| `admittedIndividuals` 项 | — | **21** | `jc3iedm-brick` 20、`jc3iedm-mio` 1，其余 4 对 0 |
| 候选清单 / 批次 / 提示 | 262 / 28 / 28 calls | **不变** | 仅叠加确定性准入，不删改模型输入 |
| 新增预测 | — | **20** | 21 项中 1 项（`FOOT-1→Foot`）与基线模型选择重合被去重；20 = 3 TP + 17 非可判 |
| `R+` tp / judgeable / predicted | 411 / 418 / 489 | **414 / 421 / 509** | tp +3、judgeable +3、predicted +20 |
| `R+` micro P | 0.9833 | **0.9834** | 仍 ≥0.9800 |
| `R+` micro R | 0.8422 | **0.8484** | tp 414/488 |
| `R+` micro F1 | 0.9073 | **0.9109** | +0.0036 |
| `R+` macro P / R / F1 | 0.9692 / 0.8065 / 0.8731 | **0.9692 / 0.8131 / 0.8785** | macro F1 +0.0054 |
| `R` 次参考 micro P / R / F1 | 0.9932 / 0.7176 / 0.8332 | **0.9932 / 0.7225 / 0.8365** | +0.0033 |
| 逐对 `R+` F1 | 0.9412 / 0.8235 / 0.7069 / 0.9535 / 0.9611 / 0.8525 | **0.9412 / 0.8235 / 0.7395 / 0.9535 / 0.9611 / 0.8525** | 仅 `jc3iedm-brick` +0.0326 |
| 模型调用 / tokens / 成本 | 28 calls / 20,527+2,418 / ¥0.060398 | **不变（同提示同批次）** | 预期成本 ≈¥0.0604 |

上述投影已用本地 `node tools/diso-global.mjs --input cases-en.json --completions <union> --emit-rdf ...` 与官方 `scripts/score_global.py` 6/6 对拍一致（`rplus` micro `P=0.9834 R=0.8484 F1=0.9109`，`tp=414 judgeable=421 predicted=509`；`rapprox` micro `P=0.9932 R=0.7225 F1=0.8365`）。

**风险注记**：提示与批次和 §236.286 完全相同，但模型对多候选列表的重放仍可能翻转个别可判项（§236.287 已观测到 1 个 `Person` 翻转）；本轮 P 投影余量 0.0034（约 1.4 个可判假阳），单次重放翻转 1 个可判项仍在阈值内，连续翻转 2 个则 F3 可能失败，届时按预登记回退。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | workflow `success`；工件 6/6 `validate_global.py` 与 `score_global.py` 一致；`complete=true`、`failedCalls=0`、`budgetStopped=0`；本地重评 `rplus`/`rapprox` 逐字段相等；`items=262`、`batches=28`、`calls=28`、`admittedIndividuals=21`、提示与 §236.286 相同 | 记录失败环节；不宣称读数 |
| **F2** | `R+` micro F1（主判据） | **≥ 0.9100** | 写实际读数；若低于 §236.286 的 0.9073 判回退，若介于 0.9073–0.9100 记「未达阈值但刷新读数」并保留判断 |
| **F3** | `R+` micro P | **≥ 0.9800** | 写 P、judgeable 与新增/残留可判假阳；不得以 F1 更高掩盖 P 不达标 |
| **F4** | `R+` micro R 与 `R` 次参考 | R ≥ 0.8422（tp ≥ 411）；`R` micro F1 ≥ 0.8332 | 写 tp/R 与 `R` 读数；回退须注明 commit |
| **F5** | 成本 | ≤ ¥5（预期 ≈¥0.0604，28 calls） | 写 `spentCny`、tokens 与批数 |
| **判定** | F1 ∧ F2 ∧ F3 ∧ F4 全过 → 保留准入并把 ≥0.9100 记为新的 SOTA 读数；任一失败 → 回退本轮准入改动（记录理由与 commit） | 不允许只按 F1 判定 | 回退需注明 commit |

## 5. 读数与复核方式

1. 派发 `ontology-diso.yml`（`complete=on`，`model=deepseek-chat`，`budget_cny=5`，`batch_size=12`），记录 run id、headSha、tokens 与 `spentCny`。
2. 下载工件 `diso-task1`（`diso-report.json`、`diso-completions.json`）；用本地新构建 `node tools/diso-global.mjs --input cases-en.json --completions <artifact> --emit-rdf ...` 重评，核对 `R+`/`R` micro/macro、逐对计数与官方 `score_global.py` 口径；工件内 6/6 校验一致。
3. 逐项记录：`admittedIndividuals` 与选择构成、剩余缺失格（C-C / I-I / I-C / I-P / P-P）、`R+` 可判假阳清单、`spentCny`；判定 F1–F5 并与 §236.286 逐项对比。
4. 同步更新 `04-execution-tracking-report.md`（§236.288）、功能矩阵 DISO 行、推进计划 §8.1、SOTA 状态注记、成本累计与能力台账（本轮为测量迭代，台账行数不变）。

## 6. 结果（decided，run `50640272321`，headSha `a1f94eed`）

**判定先行**：**F1–F5 全部通过**——`R+` micro F1 **0.9109**（≥0.9100）、P **0.9834**（≥0.9800）、R **0.8484**（≥0.8422，tp 414）、`R` 次参考 micro F1 **0.8365**（≥0.8332）、官方 scorer 6/6 一致、成本 **¥0.060398**（≤¥5）。准入保留为个体通道默认行为，DISO Task 1 公开表 SOTA 读数更新为 **0.9109**（**+0.0409 vs LogMapLLM 0.870**），累计成本 **¥271.356508**。

**一、派发与用量**：`ontology-diso.yml` `complete=on`、`model=deepseek-chat`、`budget_cny=5`、`batch_size=12`；run `50640272321`（14:54:41Z–14:56:26Z，`success`，headSha `a1f94eedd24ee2988b706ceb8695fa2b3ab5eaa4`）。工件 meta：`items=262`、**`admittedIndividuals=21`**、`batches=28`、`calls=28`、**20,527 prompt + 2,418 completion tokens**、`selections=111`、`conflictsDropped=1`、`spentCny` **¥0.060398**、`complete=true`；`truncated`/`emptyContent`/`failedCalls`/`budgetStopped`/`unparsed`/`notAnObject`/`missingMatches` 与逐原因 `dropped` 全 0。提示、批次、token 数与 §236.286 完全相同（28 calls / 20,527 + 2,418）。

**二、官方口径读数**（工件 `diso-report.json` 与本地新构建 `diso-global.mjs --completions` 重评 `rplus`/`rapprox`/逐对全部相等；本地官方 `score_global.py` 6/6 一致）：

| 指标（`R+` 为主） | 本轮（准入叠加） | §236.286 | 离线投影（§3） | Δ vs §236.286 |
| --- | ---: | ---: | ---: | ---: |
| micro P | **0.9834** | 0.9833 | 0.9834 | +0.0001 |
| micro R | **0.8484** | 0.8422 | 0.8484 | **+0.0062（F4 过，tp 414）** |
| micro F1 | **0.9109** | 0.9073 | 0.9109 | **+0.0036（F2 过 ≥0.9100）** |
| tp / judgeable / predicted / \|R\| | **414 / 421 / 509 / 488** | 411 / 418 / 489 / 488 | 414 / 421 / 509 / 488 | tp +3、judgeable +3、predicted +20 |
| macro P / R / F1 | 0.9692 / 0.8131 / **0.8785** | 0.9692 / 0.8065 / 0.8731 | 0.9692 / 0.8131 / 0.8785 | F1 +0.0054 |
| `R` 次参考 micro P / R / F1 | 0.9932 / 0.7225 / **0.8365** | 0.9932 / 0.7176 / 0.8332 | 0.9932 / 0.7225 / 0.8365 | F1 +0.0033 |

逐对 `R+` F1：`brick-smartenv` **0.9412**（P 1.0，16/18，judgeable 16，pred 25）、`city-brick` **0.8235**（P 0.9333，14/19，pred 24）、`jc3iedm-brick` **0.7395**（P 1.0，44/75，pred 79）、`jc3iedm-facility` 0.9535（P 0.9535，41/43，pred 43）、`jc3iedm-mio` **0.9611**（P 1.0，247/267，pred 263）、`thinkhome-brick` 0.8525（P 0.9286，52/66，pred 75）。除 `jc3iedm-brick` 外与 §236.286 逐项相同。

**三、归因（单变量干净）**：

- 21 项准入全部保留：`jc3iedm-brick` 20 项（`ACTIVE`、`ACTIVE-1`、`LOW` 为 3 TP；`LIGHT-0`、`LIGHT-5`、`MEDIUM-1`、`MIXED-5`、`NO-*` 14 项为非可判）与 `jc3iedm-mio` 1 项（`FOOT-1→Foot`，TP）。其中 `FOOT-1→Foot` 与模型选择重合，按 `conflictsDropped=1` 去重；模型净选择 90 + 准入 21 = 111，新增 20 对 = **3 TP + 17 非可判 + 0 可判假阳**。
- 模型重放与 §236.286 逐对完全一致（5 对选择集合完全相同；`jc3iedm-mio` 仅少掉与准入重合的 `FOOT-1→Foot`），提示/批次/28 calls/20,527+2,418 tokens 不变，因此本轮全部增量可归因于确定性准入本身。
- 本轮 `R+` 可判假阳仍为 7 个（与 §236.286 相同）；剩余缺失格 **74**（41 C-C / 24 I-I / 5 I-C / 1 I-P / 3 P-P）。

**四、判据逐条**：

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| F1 | 完整性与单变量 | success、6/6 官方对拍一致、`complete=true`、失败与预算计数 0、本地重评逐字段相等、`items=262`、`batches=28`、`calls=28`、`admittedIndividuals=21`、提示与 §236.286 相同 | 全部满足（`items=262`、`admittedIndividuals=21`、`batches=28`、`calls=28`、20,527+2,418 tokens、本地重评与工件相等、官方 6/6 一致） | **通过** |
| F2 | `R+` micro F1 | ≥ 0.9100 | **0.9109** | **通过** |
| F3 | `R+` micro P | ≥ 0.9800 | **0.9834** | **通过** |
| F4 | `R+` micro R 与 `R` 次参考 | R ≥ 0.8422（tp ≥ 411）；`R` micro F1 ≥ 0.8332 | R **0.8484**（tp 414）；`R` micro F1 **0.8365** | **通过** |
| F5 | 成本 | ≤ ¥5 | **¥0.060398**（28 calls） | **通过** |
| 判定 | F1∧F2∧F3∧F4 全过 → 保留；任一失败 → 回退 | — | 全过 | **保留（cortex `33656fff` / 远端 `a1f94eed`），SOTA 读数 0.9109** |

**五、成本**：本轮 **¥0.060398**，累计 **¥271.356508**（¥271.296110 + ¥0.060398）。

**六、剩余格与下一步**：剩余 `R+` 缺失 **74 格**（41 C-C / 24 I-I / 5 I-C / 1 I-P / 3 P-P）。下一步并行推进：① 1b C-C 剩余 41 格（23 金标在候选中未选 + 17 无候选 + 1 候选不同）——先稳定多候选决策（候选定义/注释上下文或收敛）或仅准入零新增可判假阳子集；② 1c 剩余 24 I-I（16 金标在候选中、8 无候选；本规则已吸收无别名同标签单候选，剩余多为带别名同名簇/跨语言/无候选）；③ #2 吸收率路径、#4 MAB L4 仪器。
