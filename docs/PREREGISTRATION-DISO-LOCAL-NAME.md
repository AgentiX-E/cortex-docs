# 预登记：DISO Task 1 类候选 `local-name` 规则（目标 IRI 局部名 == 源标签折叠名）

> 状态：**decided**——run `50568286104`（headSha `ed92c3dd`，cortex 现为 `825ad1d5` 同内容提交）；F1 与 F3 未过，已按预登记回退。
> 处理臂：`ontology-diso.yml` `complete=on`、`model=deepseek-chat`、`budget_cny=25`、`batch_size=12`（在 §236.277 的同一调用线上新增类候选第 4 规则）
> 当前对照（已读数，§236.277，run `50559747743`，headSha `4788afd3`）：`R+` micro P **0.9808** / R **0.8381** / F1 **0.9039**（tp 409 / judgeable 417 / |A| 494 / |R| 488；macro F1 0.8577），公开表 SOTA 读数（+0.0339 vs LogMapLLM 0.870）。

## 1. 问题（§236.277 剩余 79 格中的 C-C 无候选格）

§236.277 剩余 79 格 = 43 C-C / 27 I-I / 5 I-C / 1 I-P / 3 P-P。逐格对照候选清单：43 C-C 中 **21 格没有任何候选**（`noitem`）；其中 4 格是目标本体把**显示标签翻译/换词**、但 **IRI 局部名仍保留英文原名**，类通道只看 `label`，因此从未生成候选：

| 源类（label / 局部名） | 目标类（label，局部名） | 名称关系 | `R+` 金标 |
| --- | --- | --- | --- |
| `Substance`（`Substance`） | `Sostanza`（`Substance`） | 意语标签；局部名同 | 是 |
| `Diaphragm`（`Diaphragm`） | `Diafragma`（`Diaphragm`） | 意语标签；局部名同 | 是 |
| `ROAD`（`ROAD`） | `Carretera`（`Road`） | 西语标签；局部名同（大小写折叠） | 是 |
| `Road`（`Road`） | `Carretera`（`Road`） | 西语标签；局部名同 | 是 |

目标类均**未被类通道词法匹区匹配**；源类均未匹配。另有 17 格在候选列但模型弃权/选错（`ambiguous-label`/`token-overlap`），1 格候选未在该列，不属于本规则；其余 17 个 noitem 是纯同义/翻译/无局部名线索（如 `Human→Person`、`Association→Organization`、`Town_hall→ont00000545`），本规则不宣称覆盖。

## 2. 改动（一条通用候选规则，不写 per-pair 表）

`packages/cortex-eval/src/ontology-diso-completion.ts` 的 `buildDisoCompletionItems` 在既有三条规则后追加第 4 条 `local-name`（**只在前三条规则均未产生候选时**作为回退，因此既有候选清单与规则标签完全不变）：

| 条件 | 规则 | 作用 |
| --- | --- | --- |
| A 目标键 | 对每个未匹配目标类，`foldLabel(localName(id))` 折叠大小写/空白为键 | 目标局部名与显示标签解耦 |
| B 源键 | `foldLabel(labelOf(entry))`（源 label；缺 label 时回退源局部名） | 与 A 相等才进候选 |
| C 回退与优先级 | 仅在 `ambiguous-label` / `token-overlap` / `token-bag` 均未生成候选时启用；已有规则项不改 rule、不改候选 | 不触碰 254 项旧清单 |
| D 去重/排序/上限 | 排除同 id 自身；按 id 去重、码点排序；沿用 `maxCandidates`（默认 10） | 确定性；`local-name` 项 4 个均为单候选 |

提示词 `COMPLETION_SYSTEM_PROMPT` 增加一行说明 `local-name` 列表：候选局部名与源名相同但显示标签可能是翻译或同义词，须用命名空间提示与父类确认概念。

## 3. 确定性本地核对（零模型调用）

| 项 | §236.277 | 本轮 | 说明 |
| --- | ---: | ---: | --- |
| 类候选项 | 124 | **128**（+4） | 新增 `local-name` 4 项：`brick-smartenv` 1、`jc3iedm-mio` 3；其余 4 对 0 |
| 个体候选项 | 130 | **130** | 未改 |
| 总项 / 批数 | 254 / 27 | **258 / 28** | `brick-smartenv` 类项 12→13 跨过 12 项批界，新增 1 批；`jc3iedm-mio` 13→16 仍 2 批 |
| 新增 4 项的候选 | — | **4 个单候选，全部为金标，0 非金候选** | `Substance→#Substance(Sostanza)`、`Diaphragm→#Diaphragm(Diafragma)`、`ROAD→#Road(Carretera)`、`Road→#Road(Carretera)` |
| 旧 254 项 | — | 逐项不变（rule/candidates 同上轮） | 现有规则优先级不变；`local-name` 仅回退 |
| 词法臂（`complete=off`） | 0.8343 | **0.8343** | 未改词法提案，逐字节不变 |
| 离线投影（§236.277 的 100 选择 + 4 条 local-name 全中） | P 0.9808 / R 0.8381 / F1 0.9039 | **P 0.9810 / R 0.8463 / F1 0.9087**（tp 413 / judgeable 421 / predicted 498；macro F1 0.8644；`R` rapprox F1 0.8365） | 影子投影；新批（+1 批）与 `deepseek-chat` 重放方差可能带来波动，实际读数以本轮 run 为准 |

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | `R+` micro F1（六对合并，官方口径） | **≥ 0.9050**（严格高于 §236.277 的 0.9039；全中投影 0.9087） | 记录实际读数；若 >0.9039 写未达阈值但刷新读数，否则写「无提升」 |
| **F2** | `R+` micro P | **≥ 0.9800**（`local-name` 候选构造上全金，不得引入可判假阳） | 写 P 与 judgeable 计数、可判假阳清单；不得以 F1 更高掩盖 P 不达标 |
| **F3** | `R+` micro R | **≥ 0.8381**（tp ≥ 409，不丢既有真阳）；并记录 `local-name` 4 项被选中的 TP 数 k，**要求 k ≥ 1** | 写 tp/R 与 k；若 F1 达标但 k=0，只能记为批次方差、不得宣称 `local-name` 机制生效 |
| **F4** | 缺省词法臂与候选清单 | 词法臂逐字节 0.8343；`--items-only` 精确为 **258 项 / 28 批**（类 128 + 个体 130）；`local-name` 项恰为 4 个且每项 1 个候选、全为金标 | 说明确定性路径被改变 |
| **F5** | 运行完整性与成本 | `complete=true`、`failedCalls=0`、`budgetStopped=0`；`spentCny` ≤ **¥25**（预计 28 calls / ≤¥0.10） | 写 `budgetStopped>0` 或失败原因；未完成读数不宣称达标 |
| **判定** | F1 且 F2 且 F3 且 F4 且 F5 全过 → 保留 `local-name` 规则为类候选默认；任一失败 → 回退本轮 cortex 代码改动（候选规则、提示与测试）并在台账记负结果 | 不允许只按 F1 判定 | 回退需注明 commit |

## 5. 读数与复核方式

1. 派发 `ontology-diso.yml`（`complete=on`、`model=deepseek-chat`、`budget_cny=25`、`batch_size=12`），记录 run id、headSha、tokens、`spentCny` 与 28 批构成。
2. 下载工件 `diso-task1`（`diso-report.json`、`diso-completions.json`、`diso-completions.json.meta`）；用本地新构建 `node tools/diso-global.mjs --input cases.json --completions <artifact> --emit-rdf ...` 重评，核对 `R+`/`R` micro/macro、逐对计数与官方 `score_global.py` 口径；工件内 6/6 `validate_global.py` 一致。
3. 逐项记录：4 条 `local-name` 项是否被选（k）、新增选择与丢失选择、`added`/`dropped`、可判假阳；判定 F1–F5 并与 §236.277 逐项对比。
4. 同步更新 `04-execution-tracking-report.md`（§236.279）、`10-feature-verification-matrix.md` DISO 行、推进计划 §8.1、`07-sota-v4-review-and-plan.md` 状态注记、`cortex/docs/ONTOLOGY-KERNEL.md` 与成本累计。

## 6. 结果（decided，run `50568286104`，headSha `ed92c3dd`；未通过，已回退）

**判定先行**：**F1 与 F3 未过，已按预登记回退**——`R+` micro F1 **0.8990**（< 0.9050；较 §236.277 的 0.9039 **−0.0049**）、R **0.8299**（tp 405 < 409；< 0.8381）、P **0.9806**（≥ 0.9800 过）。`local-name` 4 项中仅 `brick-smartenv` 的 `Substance→Sostanza#Substance` 被选（k=1，TP）；`Diaphragm→Diafragma`、`ROAD→Carretera`、`Road→Carretera` 均空选。同一 commit 的既有类/个体批在重放中丢掉 5 条 TP（`jc3iedm-brick` 4 条：`Building`/`LOCATION`/`MISCELLANEOUS-EQUIPMENT-TYPE-Tank`/`Tank`；`thinkhome-brick` 1 条：`GasSecuritySystem`）与 2 条非金（`Depot__missile_ammunition` 可判假阳、`AirTemperature` 非可判），同时新增 2 条非金（`Agent→foaf Agent`、`Person→schema Person`，一条可判假阳），净 tp **−4**、judgeable **−4**、predicted **−4**。预登记不允许只按机制局部读数判定；本轮 cortex 代码改动（`local-name` 规则、提示行与测试）已回退（cortex 提交 `cf6a9c3e` 回退本地 `5f201f66`）。

**一、派发与用量**：`ontology-diso.yml` `complete=on`、`model=deepseek-chat`、`budget_cny=25`、`batch_size=12`，工件 meta：`items=258`、`batches=28`、**calls=28**、**20,793 prompt + 2,396 completion tokens**、select **96**、`spentCny` **¥0.060754**、`complete=true`；`truncated`/`emptyContent`/`failedCalls`/`budgetStopped`/`unparsed`/`notAnObject`/`missingMatches`/`conflictsDropped` 与逐原因 `dropped` 全 0。

**二、官方口径读数**（工件 `diso-report.json`；本地 `diso-global.mjs --completions` 对照复核一致）：

| 指标（`R+` 为主） | 本轮（含 local-name，run `50568286104`） | §236.277（run `50559747743`） | Δ |
| --- | ---: | ---: | ---: |
| micro P | **0.9806** | 0.9808 | −0.0001 |
| micro R | **0.8299** | 0.8381 | **−0.0082（tp 405 vs 409）** |
| micro F1 | **0.8990** | 0.9039 | **−0.0049** |
| tp / judgeable / predicted / \|R\| | 405 / 413 / 490 / 488 | 409 / 417 / 494 / 488 | tp −4，judgeable −4，predicted −4 |
| macro P / R / F1 | 0.9593 / 0.7815 / **0.8516** | 0.9662 / 0.7836 / 0.8577 | F1 −0.0061 |
| `R` 次参考 micro P / R / F1 | 0.9954 / 0.7126 / 0.8306 | 0.9932 / 0.7159 / 0.8321 | F1 −0.0015 |

逐对 `R+` F1：`brick-smartenv` **0.8824**（15/18，pred 26；+1 TP 来自 `Substance→Sostanza`）、`city-brick` 0.7879（13/19，不变）、`jc3iedm-brick` **0.6607**（37/75，pred 60；−4 TP）、`jc3iedm-facility` 0.9647（41/43，pred 42；非金 −1）、`jc3iedm-mio` **0.9591**（246/267，pred 262；P 1.0，不变）、`thinkhome-brick` **0.8548**（53/66，pred 77；−1 TP，−1 非金）。

**三、选择构成与归因（96 选择 = 类 + 个体；`local-name` 候选 4 项中选 1）**：

- 新增选择 3 条（相对 §236.277 的 100 条）：`brick-smartenv` `Substance→Sostanza#Substance`（**TP**，`local-name` 项）、`Agent→foaf Agent`（非金，可判假阳）、`Person→schema Person`（非金，非可判）。`Diaphragm`（`jc3iedm-mio`）与 `ROAD`/`Road` 两条 `Carretera` 未被选。
- 丢失选择 7 条：`jc3iedm-brick` 4 条全为 TP（`Building→Building`、`LOCATION→Location`、`MISCELLANEOUS-EQUIPMENT-TYPE-Tank→Tank`、`Tank→Tank`）、`jc3iedm-facility` 1 条（`Depot__missile_ammunition→ont00000220`，非金可判假阳）、`thinkhome-brick` 2 条（`GasSecuritySystem→Gas_System` TP、`AirTemperature→Air_Temperature_Sensor` 非金非可判）。
- 净变化逐项核对：tp +1−5 = **−4**（409→405）；judgeable +2−6 = **−4**（417→413）；predicted +3−7 = **−4**（494→490），与官方计数一致。丢失去向集中于 `jc3iedm-brick` 的 4 TP，其输入项、提示与批构成未变（新增项在 `brick-smartenv` 1 项与 `jc3iedm-mio` 3 项），属 `deepseek-chat` 重放方差 + 批次切分变化（28 批 vs 27 批）的联合效应。
- `local-name` 机制本身：4 个单候选全金标，模型只选 1 个（k=1，满足 F3 的 k≥1 子条件），但不足以抵消重放回归；4 条新增候选零假候选，验证了目标 IRI 局部名与显示标签解耦（意语 `Sostanza`/`Diafragma`、西语 `Carretera`）是真实的跨语言同义关系来源。

**四、判据逐条**：

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| F1 | `R+` micro F1 | ≥ 0.9050 | **0.8990** | **未过** |
| F2 | `R+` micro P | ≥ 0.9800 | **0.9806** | 通过 |
| F3 | `R+` micro R | ≥ 0.8381（tp ≥ 409）且 k ≥ 1 | **0.8299**（tp 405；k=1） | **未过** |
| F4 | 缺省词法臂 / 候选清单 | 0.8343；258/28（类 128 + 个体 130）；local-name 恰 4 项 | 0.8343；258/28；4 项单候选全金 | 通过 |
| F5 | 完整性与成本 | `complete=true`，全 0，≤¥25 | complete=true，全 0，¥0.060754 | 通过 |
| 判定 | 任一失败 → 回退并记负结果 | — | F1、F3 失败 | **回退（cortex 提交 `cf6a9c3e`，含闸门修复；见下）** |

**五、成本**：本轮 **¥0.060754**，累计 **¥230.071832**（预算 ≤25 未触顶）。回退后 DISO Task 1 保持 §236.277 的 `R+` micro F1 **0.9039** / P 0.9808 / R 0.8381，仍为公开表 SOTA 读数（+0.0339 vs LogMapLLM 0.870）；候选清单回到 254 项 / 27 批。

**六、教训与下一步**：① `local-name` 规则构造上零假候选（4/4 金标）、模型选择率 1/4，机制方向正确但当前剂量（+4 项）不足以在 chat 重放方差下显现；后续须与「把静态闭集并入既有批 + 重复/配对」一起设计，不再单独增批；② 依据「经验方差 > 机制增量」的教训，小收益候选须在同 commit 重复两次或与同 commit 对照配对；③ 本轮验证了 IRI 局部名与显示标签解耦是真实语料中的跨语言同义关系来源（`Sostanza`/`Diafragma`/`Carretera` 三对），为后续 I-I 局部名映射提供证据；④ 详见 §236.279 回写表。
