# 预登记：DISO Task 1 类候选 `local-name` 规则（目标 IRI 局部名 == 源标签折叠名）

> 状态：**pending**——派发前登记；Result 节在 Runner 读数后追加并给出 F1–F5 逐条判定。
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
