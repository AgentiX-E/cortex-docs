# 预登记：DISO Task 1 层次锚定单候选准入（`R+` F1 ≥0.91 且 P ≥0.9800）

> 状态：**decided（F1/F2/F4/F5 通过，F3 未过：P 0.9790 < 0.9800；按预登记回退准入，基线保持 0.9073）**
> 处理臂：`ontology-diso.yml` `complete=on`、`model=deepseek-chat`、`budget_cny=5`、`batch_size=12`（与 §236.286 同一调用线）
> 当前对照（已读数，§236.286，run `50634817096`）：`R+` micro P **0.9833** / R **0.8422** / F1 **0.9073**（tp 411 / judgeable 418 / |A| 489 / |R| 488；macro F1 0.8731），`R` 次参考 micro F1 **0.8332**，成本 **¥0.060398**（28 calls）。公开表 SOTA 读数（+0.0373 vs LogMapLLM 0.870）。

## 1. 问题（来自 §236.286 剩余 41 个 C-C 格的离线审查）

§236.286 剩余 77 格中 41 个是 C-C：**23 格金标已在候选清单中而模型弃权**、17 格无候选、1 格候选不同。对 23 格逐格核对：

- **9 格**是单候选 `ambiguous-label` 项（金标即唯一候选，如 `Region`、`Workspace`、`ACTION`/`Action`、`Location`、`Maintenance`、`ROAD`/`Road`）；
- **3 格**是单候选 `token-overlap` 项（`Control zone`→`Access control zone`、`NetworkSecurityPolicyCode`→`NetworkSecurityPolicy`、`DeviceStatusProfile`→`DeviceStatus`）；
- **11 格**是多候选 `ambiguous-label` 项（同一标签对应 2 个目标类，金标是其中之一，如 `Building`、`Office`、`Point`、`Space`、`Lobby`、`Person`、`Shop`）。

离线确定性投影（把单候选项直接全部准入）显示：全部单候选 `ambiguous-label` 项（28 项）带来 **+9 TP / +4 可判假阳**（`P` 0.9833→0.9745，低于 0.98），4 个可判假阳是同一本体模块内同名重复类中参考未选中的那个（`Brick#Region`、`CityOWL CWA Workspace`、`thinkhome BuildingOntology#Campus`、`BuildingOntology#Door`）；全部单候选 `token-overlap` 项（53 项）只带来 +3 TP / +3 可判假阳（`P` 0.9764）。因此**不能盲目准入单候选**。

结构性观察：单候选 `ambiguous-label` 项中，源类**至少有一个具名父类**（是本体层次中的内部节点，而非顶层别名/占位类）的共 **19 项**；对这 19 项做确定性准入，离线投影为 **+8 TP / +1 可判假阳**（`Brick#Region`），其余 4 个新增预测为参考未覆盖的非可判项（2×`Collection`、`Document`、`Equipment`）。`token-overlap`/`token-bag` 单候选标签不同、不构成身份保证，多候选列表需要模型在候选间选择，二者仍交给模型。

## 2. 改动（一条通用结构规则，不写 per-pair / per-ontology 表）

| 位置 | 改动 | 作用 |
| --- | --- | --- |
| `packages/cortex-eval/src/ontology-diso-completion.ts` | 新增 `admitDisoCompletionItems(items)`：仅当 `rule==='ambiguous-label'`、`candidates.length===1` 且 `parents.length>0` 时确定性选出该候选；按 source/target IRI 排序 | 把「共享标签 + 层次锚点」的单候选项从模型提示中独立出来，模型不再需要为无选择余地的列表弃权 |
| `tools/diso-complete.mjs` | 每个 pair 先计算 `admitted` 并并入最终 `completions`；`--items-out` 增加 `admitted`；meta 增加 `admitted`；**模型提示与批次保持不变**（262 项 / 28 批 / 28 calls），只在其结果上叠加确定性准入，保证单变量与可复现 | 消除 19 项的模型随机弃权；新增预测与模型选择重复时按原 `conflictsDropped` 语义去重 |
| 测试 | `ontology-diso-completion.test.ts` 新增 3 个 `admitDisoCompletionItems` 测试（锚定单候选准入、顶层/多候选/token-overlap 不准入、排序与空输入）；`test_diso_completions_cli.py` 新增锚定 fixture 与 CLI 准入测试 | 固定规则边界、去重语义与 `admitted` 计数 |

## 3. 确定性本地核对（零模型调用，基于 §236.286 工件与本地重评）

| 项 | §236.286 | 本轮投影（`admitted` 叠加） | 说明 |
| --- | ---: | ---: | --- |
| `admitted` 项 | — | **19** | `brick-smartenv` 4、`city-brick` 2、`jc3iedm-brick` 6、`jc3iedm-mio` 4、`thinkhome-brick` 3、`jc3iedm-facility` 0 |
| 新增预测 | — | **13** | 19 项中 6 项模型已选中；13 = 8 TP + 1 可判假阳 + 4 非可判 |
| `R+` tp / judgeable / predicted | 411 / 418 / 489 | **419 / 427 / 502** | tp +8、judgeable +9、predicted +13 |
| `R+` micro P | 0.9833 | **0.9813** | 仍 ≥0.9800 |
| `R+` micro R | 0.8422 | **0.8586** | tp 419/488 |
| `R+` micro F1 | 0.9073 | **0.9158** | +0.0085 |
| `R+` macro P / R / F1 | 0.9692 / 0.8065 / 0.8731 | **0.9607 / 0.8346 / 0.8871** | macro F1 +0.0140 |
| `R` 次参考 micro P / R / F1 | 0.9932 / 0.7176 / 0.8332 | **0.9934 / 0.7389 / 0.8475** | +0.0143 |
| 逐对 `R+` F1 | 0.9412 / 0.8235 / 0.7069 / 0.9535 / 0.9611 / 0.8525 | **0.9444 / 0.8571 / 0.7500 / 0.9535 / 0.9651 / 0.8525** | brick-smartenv +0.0032、city-brick +0.0336、jc3iedm-brick +0.0431、jc3iedm-mio +0.0040 |
| 模型调用 / tokens / 成本 | 28 calls / 20,527+2,418 / ¥0.060398 | **不变（同提示同批次）** | 预期成本 ≈¥0.0604 |

上述投影已用本地 `node tools/diso-global.mjs --input cases-en.json --completions <union> --emit-rdf ...` 与官方 `scripts/score_global.py` 6/6 对拍一致（`rplus` micro `P=0.9813 R=0.8586 F1=0.9158`，`tp=419 judgeable=427 predicted=502`）。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | workflow `success`；工件 6/6 `validate_global.py` 与 `score_global.py` 一致；`complete=true`、`failedCalls=0`、`budgetStopped=0`；本地重评 `rplus`/`rapprox` 逐字段相等；`items=262`、`batches=28`、`calls=28`、`admitted=19`、提示与 §236.286 相同 | 记录失败环节；不宣称读数 |
| **F2** | `R+` micro F1（主判据） | **≥ 0.9100** | 写实际读数；若低于 §236.286 的 0.9073 判回退，若介于 0.9073–0.9100 记「未达阈值但刷新读数」并保留判断 |
| **F3** | `R+` micro P | **≥ 0.9800** | 写 P、judgeable 与新增/残留可判假阳；不得以 F1 更高掩盖 P 不达标 |
| **F4** | `R+` micro R 与 `R` 次参考 | R ≥ 0.8422（tp ≥ 411）；`R` micro F1 ≥ 0.8332 | 写 tp/R 与 `R` 读数；回退须注明 commit |
| **F5** | 成本 | ≤ ¥5（预期 ≈¥0.0604，28 calls） | 写 `spentCny`、tokens 与批数 |
| **判定** | F1 ∧ F2 ∧ F3 ∧ F4 全过 → 保留准入并把 ≥0.9100 记为新的 SOTA 读数；任一失败 → 回退本轮准入改动（记录理由与 commit） | 不允许只按 F1 判定 | 回退需注明 commit |

## 5. 读数与复核方式

1. 派发 `ontology-diso.yml`（`complete=on`，`model=deepseek-chat`，`budget_cny=5`，`batch_size=12`），记录 run id、headSha、tokens 与 `spentCny`。
2. 下载工件 `diso-task1`（`diso-report.json`、`diso-completions.json`）；用本地新构建 `node tools/diso-global.mjs --input cases-en.json --completions <artifact> --emit-rdf ...` 重评，核对 `R+`/`R` micro/macro、逐对计数与官方 `score_global.py` 口径；工件内 6/6 校验一致。
3. 逐项记录：`admitted` 与选择构成、剩余缺失格（C-C / I-I / I-C / I-P / P-P）、`R+` 可判假阳清单、`spentCny`；判定 F1–F5 并与 §236.286 逐项对比。
4. 同步更新 `04-execution-tracking-report.md`（§236.287）、功能矩阵 DISO 行、推进计划 §8.1、SOTA 状态注记、成本累计与能力台账（本轮为测量迭代，台账行数不变）。


## 6. 结果（decided，run `50637901874`，headSha `6552f299`）

**判定先行**：**F1/F2/F4/F5 通过，F3 未过**——`R+` micro F1 **0.9148**（≥0.9100）、R **0.8586**（≥0.8422）、`R` micro F1 **0.8475**（≥0.8332）、官方 scorer 6/6 一致、成本 **¥0.060398**（≤¥5），但 **P = 0.9790 < 0.9800**（419/428，judgeable 428，比离线投影多 1 个可判假阳）。按预登记第 4 节「任一失败 → 回退本轮准入改动」，已回退（cortex 提交 `fdf09f69`，推送为 `6df8b67f`），DISO Task 1 基线读数保持 **0.9073**（P 0.9833 / R 0.8422 / F1 0.9073），累计成本 **¥271.296110**。

**一、派发与用量**：`ontology-diso.yml` `complete=on`、`model=deepseek-chat`、`budget_cny=5`、`batch_size=12`；run `50637901874`（14:32:01Z–14:33:28Z，`success`，headSha `6552f299f6ca9d2c16e9277ac4318fc601023c00`）。工件 meta：`items=262`、**`admitted=19`**、`batches=28`、`calls=28`、**20,527 prompt + 2,418 completion tokens**、`selections=104`、`conflictsDropped=6`、`spentCny` **¥0.060398**、`complete=true`；`truncated`/`emptyContent`/`failedCalls`/`budgetStopped`/`unparsed`/`notAnObject`/`missingMatches` 与逐原因 `dropped` 全 0。提示、批次、token 数与 §236.286 完全相同（28 calls / 20,527 + 2,418）。

**二、官方口径读数**（工件 `diso-report.json` 与本地新构建 `diso-global.mjs --completions` 重评 `rplus`/`rapprox`/逐对全部相等；本地官方 `score_global.py` 6/6 一致）：

| 指标（`R+` 为主） | 本轮（准入叠加） | §236.286 | 离线投影（§3） | Δ vs §236.286 |
| --- | ---: | ---: | ---: | ---: |
| micro P | **0.9790** | 0.9833 | 0.9813 | **−0.0044（F3 未过）** |
| micro R | **0.8586** | 0.8422 | 0.8586 | **+0.0164（F4 过，tp 419）** |
| micro F1 | **0.9148** | 0.9073 | 0.9158 | **+0.0075（F2 过 ≥0.9100）** |
| tp / judgeable / predicted / \|R\| | **419 / 428 / 502 / 488** | 411 / 418 / 489 / 488 | 419 / 427 / 502 / 488 | tp +8、judgeable +10、predicted +13 |
| macro P / R / F1 | 0.9524 / 0.8346 / **0.8829** | 0.9692 / 0.8065 / 0.8731 | 0.9607 / 0.8346 / 0.8871 | F1 +0.0098 |
| `R` 次参考 micro P / R / F1 | 0.9934 / 0.7389 / **0.8475** | 0.9932 / 0.7176 / 0.8332 | 0.9934 / 0.7389 / 0.8475 | F1 +0.0143 |

逐对 `R+` F1：`brick-smartenv` **0.9189**（P 0.8947，17/18，judgeable 19，pred 29）、`city-brick` **0.8571**（P 0.9375，15/19，pred 26）、`jc3iedm-brick` **0.7500**（P 1.0，45/75，pred 63）、`jc3iedm-facility` 0.9535（41/43，pred 43）、`jc3iedm-mio` **0.9651**（P 1.0，249/267，pred 265）、`thinkhome-brick` 0.8525（P 0.9286，52/66，pred 76）。除 `brick-smartenv` 外与离线投影逐项相同。

**三、F3 未过的归因（处理贡献与模型重放波动分离）**：

- 准入规则贡献与离线投影完全一致：`admitted=19`，新增 13 对 = 8 TP + 1 可判假阳（`Brick#Region`）+ 4 非可判假阳（2×`Collection`、`Document`、`Equipment`），tp 411→419、predicted 489→502 与投影相同。
- 唯一偏差在 `brick-smartenv` 的多候选 `Person` 项：§236.286 模型选 `Person -> rec#Person`（非可判，目标不在参考覆盖内），本轮同一提示/同一批次重放选 `Person -> schema.org/Person`（目标在参考覆盖内 → **+1 可判假阳**）。该项不经过准入规则（多候选），提示与批次逐字节未变；因此 judgeable 427→428、P 0.9813→0.9790，**F3 以 0.0010 之差未过**。
- 教训：本轮把「模型重放波动」与「确定性准入」放在同一次 run 中检验，P 阈值只剩 0.0013 余量（≈1 个可判假阳），无法吸收模型对多候选列表的随机翻转；后续若再检验准入，须先让多候选决策稳定（例如给候选附带定义/注释上下文、或把模型选择固定为可复现输入），或把规则限制到零新增可判假阳的子集后再预登记。

**四、判据逐条**：

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| F1 | 完整性与单变量 | success、6/6 官方对拍一致、`complete=true`、失败与预算计数 0、本地重评逐字段相等、`items=262`、`batches=28`、`calls=28`、`admitted=19`、提示与 §236.286 相同 | 全部满足（`items=262`、`admitted=19`、`batches=28`、`calls=28`、20,527+2,418 tokens、本地重评与工件相等、官方 6/6 一致） | **通过** |
| F2 | `R+` micro F1 | ≥ 0.9100 | **0.9148** | **通过** |
| F3 | `R+` micro P | ≥ 0.9800 | **0.9790** | **未过** |
| F4 | `R+` micro R 与 `R` 次参考 | R ≥ 0.8422（tp ≥ 411）；`R` micro F1 ≥ 0.8332 | R **0.8586**（tp 419）；`R` micro F1 **0.8475** | **通过** |
| F5 | 成本 | ≤ ¥5 | **¥0.060398**（28 calls） | **通过** |
| 判定 | F1∧F2∧F3∧F4 → 保留；任一失败 → 回退 | — | F3 未过 | **回退（cortex `fdf09f69` / 远端 `6df8b67f`），基线保持 0.9073** |

**五、成本**：本轮 **¥0.060398**，累计 **¥271.296110**（¥271.235712 + ¥0.060398）。

**六、剩余格与下一步**：回退后剩余 `R+` 缺失仍为 **77 格**（41 C-C / 27 I-I / 5 I-C / 1 I-P / 3 P-P）。下一步并行推进：① 1b 重新设计——先解决多候选 `Person` 类重放翻转（候选定义/注释上下文或候选收敛）并在新预登记中把 P 余量做厚，或仅准入零新增可判假阳的子集；② 1c 剩余 27 I-I 的离线覆盖设计（19 项金标在候选、8 项无候选；盲目单候选准入 116 项会 +9 TP / +5 可判假阳，P 0.9722，不可直接用）；③ #2 吸收率路径、#4 MAB L4 仪器。
