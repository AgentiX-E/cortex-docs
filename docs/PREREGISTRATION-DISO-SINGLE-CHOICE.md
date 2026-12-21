# 预登记：DISO Task 1 词法邻域列表单选收敛（`token-overlap` / `token-bag` 至多一个）

> 状态：**decided（F1–F5 全过，单选收敛保留为默认；DISO Task 1 `R+` micro F1 刷新为 0.9297，run `50711306822`，累计 ¥290.541894）**。判据在派发之前写死。
> 处理臂：`ontology-diso.yml`（`complete=on`、`model=deepseek-chat`、`budget_cny=5`、`batch_size=12`、`repeat=3`）
> 对照：run `50706655450`（`deepseek-chat`、`propertyExtensions=9`、`R+` micro P **0.9817** / R **0.8811** / F1 **0.9287**，tp 430 / judgeable 438 / |A| 537 / |R| 488；macro F1 0.9068；`R` micro F1 0.8656）
> 关联：`packages/cortex-eval/src/ontology-diso-completion.ts` 的 `COMPLETION_SYSTEM_PROMPT` 与 `parseDisoCompletion`

## 1. 问题

`COMPLETION_SYSTEM_PROMPT` 对模型承诺了两类不同的列表语义：

- `ambiguous-label`：多个同名候选可以同时选中（参考对齐本身多对多）；
- `token-overlap` / `token-bag`：提示词原文是 "A token-overlap or token-bag list holds lexical neighbours: choose at most one candidate, the one whose words carry the source concept"。

解析器 `parseDisoCompletion` 却对所有规则一视同仁，允许同一 item 返回多个字母（注释写的是 "A class may match several listed candidates"）。在 run `50706655450` 的归档选择里，这条提示词/解析器不一致**实际发生过一次**：`jc3iedm-facility` 的 `Military_base.facility`（`token-overlap`，两个候选）被模型同时选中 `ont00000483`（`Military Base`，金标）与 `ont00001052`（`Military Facility`，可判假阳）。候选列表已按 token Jaccard 降序、再按 IRI 码点排序；两者并列 `2/3` 时 `ont00000483` 排在最前。这一个可判假阳是当前 8 个可判假阳之一，直接压低 micro P。

## 2. 机制（单变量：解析器执行提示词已声明的单选契约）

`packages/cortex-eval/src/ontology-diso-completion.ts`：

- `DisoCompletionItemShape` 增加可选 `rule` 字段；`parseDisoCompletion` 读取 `item.rule`。
- 当 `rule` 是 `token-overlap` 或 `token-bag` 且同一 item 的choices 解析出多个不同候选时，**保留候选列表中索引最小的那个**（候选列表已按分数排序，因此这是得分最高的选择），其余有效选项计入新的 `dropped.extraChoice`；`DisoCompletionDropped` 增加该字段并在 `emptyDisoCompletionDropped()` 归零。
- `ambiguous-label`（类）与 `shared-key`（个体）仍允许一次选多个，行为不变；提示词、候选生成、确定性准入、多数票、合并逻辑与预算守卫逐字节不变。

**为什么不是改提示词**：提示词已经写了 "choose at most one"；缺陷在解析器没有执行它。改提示词会引入第二个变量；本轮只让解析器执行已声明的规则。

**泛化约束**：规则只读候选列表自身的排序与 `rule` 标签，不含任何 IRI、数据集名或参考对；对任意 `token-overlap` / `token-bag` item 都适用。

## 3. 离线投影（用 run `50706655450` 的归档选择重放）

把 `jc3iedm-facility` 的 `Military_base.facility → ont00001052` 从 130 个选择中除去（保留排序在前的 `→ ont00000483`；`extraChoice=1`），经 `tools/diso-global.mjs` 重评：

| 指标 | 基线 `50706655450` | 投影（单选收敛） | Δ |
| --- | ---: | ---: | ---: |
| tp / judgeable / 预测 | 430 / 438 / 537 | 430 / 437 / 536 | 0 / −1 / −1 |
| `R+` micro P / R / F1 | 0.9817 / 0.8811 / 0.9287 | **0.9840 / 0.8811 / 0.9297** | +0.0023 / 0 / **+0.0010** |
| `R+` macro P / R / F1 | 0.9618 / 0.8663 / 0.9068 | 0.9656 / 0.8663 / 0.9087 | +0.0019 F1 |
| `R` micro P / R / F1 | 0.9936 / 0.7668 / 0.8656 | 0.9957 / 0.7668 / 0.8664 | +0.0008 F1 |

逐对：`jc3iedm-facility` `R+` F1 0.9535 → **0.9647**（41/42/43，pred 42）；其余五对不变。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`；`truncated=0`、`emptyContent=0`、`budgetStopped=0`；`propertyExtensions=9`；报告 `meta.dropped.extraChoice` 有定义 | 写失败原因与 `meta`；未完成不宣称判定 |
| **F2** | 目标指标（主判据） | `R+` micro **P ≥ 0.9820**、**F1 ≥ 0.9290**、**R ≥ 0.8780** | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照；F2 未过即按判定行处理 |
| **F3** | 次参考与宏平均 | `R` micro F1 ≥ **0.8650**；`R+` macro F1 ≥ **0.9070** | 写实测读数与逐对变化 |
| **F4** | 无回归与机制可验证 | tp ≥ 428；`R+` judgeable − tp ≤ 8；**机制性质**：同一 `token-overlap`/`token-bag` 来源最多只有一个被接受的补全对（从重复运行的选择中逐项检查）；9 个属性扩展对仍在预测中；`jc3iedm-mio` 的 `PERSON→contact#Person`、`PERSON→wordnet#Person` 保持；六对 `R+` F1 均不得比基线低 **0.02** 以上 | 写逐对差异与归因（模型抽样漂移或解析器收敛） |
| **F5** | 成本 | `spentCny ≤ ¥5` | 写实测 token 与成本；超支记 partial |
| **判定** | 全过 → 单选收敛保留为默认，登记 `R+` micro F1 新读数并同步文档；F1/F5 过、机制性质成立但 F2/F3 未过 → 记负结果并按预登记**回退**解析器改动（恢复 0.9287 基线）；F1 或 F5 未过 → 记 partial，不改默认；模型抽样漂移导致个别非相关对翻转时按实测记录并注明归因 | — | 只按预登记判定，不事后改阈值 |

## 5. 成本与规模

`complete=on`、`repeat=3`、28 批 → 84 次 `deepseek-chat` 调用，按 §236.292 实测约 61,581 + 7,250 tokens ≈ **¥0.18**；预算上限 **¥5**（守卫按 2/8 CNY/M 逐调用计价）。墙钟约 3–6 分钟。正式派发命令：

```bash
gh workflow run ontology-diso.yml -f complete=on -f model=deepseek-chat -f repeat=3 -f batch_size=12 -f budget_cny=5
```

## 6. 结果（已判定：F1–F5 全过，单选收敛保留为默认，`R+` micro F1 **0.9297**）

**判定先行**：run **`50711306822`**（head `d74ec547`、`success`、2026-12-21 02:01:21→02:03:56 UTC）**F1–F5 全部通过**——官方 `validate_global.py` 6/6 OK（78/35/27/269/86/42 equivalence cells）、`score_global.py` 6/6 × 双参考与本地重评逐字段相等；`R+` micro **P 0.9840 / R 0.8811 / F1 0.9297**（≥0.9820 / ≥0.8780 / ≥0.9290；tp 430 / judgeable 437 / |A| 537 / |R| 488），macro P 0.9656 / R 0.8663 / F1 **0.9087**，`R` 次参考 micro P 0.9957 / R 0.7668 / F1 **0.8664**（tp 467 / judgeable 469 / |A| 537 / |R| 609）；`propertyExtensions=9`、`extraChoice=3`、`selections=130`、`conflictsDropped=5`、`minorityDropped=1`、84 calls、61,581 + 7,246 tokens、**¥0.18113**。单选收敛保留为默认，DISO Task 1 新 SOTA 读数 **0.9297（+0.0597 vs LogMapLLM 0.870）**；累计成本 **¥290.541894**。

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| F1 | 完整性与单变量 | `success`；官方 6/6 与本地逐字段相等；`complete=true`、`model='deepseek-chat'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`budgetStopped=0`、`propertyExtensions=9`；`meta.dropped.extraChoice` 有定义 | run `50711306822` `success`；官方 `validate_global.py` 六个 `OK`、`score_global.py` 六对 P/R/F1/TP/judgeable/\|A\|/\|R\| 与本地重评逐字段相同；`complete=true`、262/28/84/3、26/28、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`propertyExtensions=9`、`dropped.extraChoice=3`、`selections=130`、`conflictsDropped=5`、`minorityDropped=1` | **通过** |
| F2 | 目标指标（主判据） | `R+` micro P ≥0.9820、F1 ≥0.9290、R ≥0.8780 | **P 0.9840 / R 0.8811 / F1 0.9297**（tp 430 / judgeable 437 / \|A\| 537） | **通过** |
| F3 | 次参考与宏平均 | `R` micro F1 ≥0.8650；`R+` macro F1 ≥0.9070 | **`R` 0.8664**（tp 467 / judgeable 469 / \|R\| 609，P 0.9957 / R 0.7668）；**macro P 0.9656 / R 0.8663 / F1 0.9087** | **通过** |
| F4 | 无回归与机制可验证 | tp ≥428；`R+` judgeable − tp ≤8；同一 `token-overlap`/`token-bag` 来源至多一个被接受的补全对（逐项检查）；9 个属性扩展对仍在；`PERSON` 两对保持；六对 F1 不低于基线 −0.02 | tp **430**；judgeable − tp = **7**（≤8）；72 个单选规则来源（61 `token-overlap` + 11 `token-bag`）共 36 个最终选择，**0 个来源有第二个目标**；9 个扩展对全部在最终预测中（`brick-smartenv` 6：`hasLocation→hasLocation`、`hasMember→hasMember`、`isAssociatedWith→associatedWith`、`isMemberOf→isMemberOf`、`locatedIn→locatedAt`、`volume→hasVolume`；`city-brick` 1：`member→hasMember`；`thinkhome-brick` 2：`IPAddress→IPAddress`、`location→hasLocation`）；`jc3iedm-mio` `PERSON→contact#Person`、`PERSON→wordnet#Person` 保持；六对 `R+` F1 为 0.9730 / 0.8889 / 0.8000 / **0.9647** / 0.9731 / 0.8525（全部持平或上升） | **通过** |
| F5 | 成本 | `spentCny ≤ ¥5` | 84 calls、61,581 prompt + 7,246 completion tokens、**¥0.18113** | **通过** |
| 判定 | 全过 → 单选收敛保留并登记新 SOTA 读数 | — | 全过 | **保留，读数 0.9297** |

**读数与基线对比**：

| 指标（`R+` 为主） | 基线 `50706655450` | 本轮 `50711306822` | Δ |
| --- | ---: | ---: | ---: |
| micro P / R / F1 | 0.9817 / 0.8811 / 0.9287 | **0.9840 / 0.8811 / 0.9297** | +0.0023 / 0 / **+0.0010** |
| tp / judgeable / predicted | 430 / 438 / 537 | **430 / 437 / 537** | 0 / −1 / 0 |
| macro P / R / F1 | 0.9618 / 0.8663 / 0.9068 | **0.9656 / 0.8663 / 0.9087** | +0.0019 F1 |
| `R` micro P / R / F1 | 0.9936 / 0.7668 / 0.8656 | **0.9957 / 0.7668 / 0.8664** | +0.0008 F1 |
| 成本 CNY | ¥0.181194 | **¥0.18113** | −¥0.000064 |

逐对 `R+` F1：`jc3iedm-facility` 0.9535→**0.9647**（P 0.9762 / R 0.9535，41/42/43，pred 42）；其余五对不变（`brick-smartenv` 0.9730、`city-brick` 0.8889、`jc3iedm-brick` 0.8000、`jc3iedm-mio` 0.9731、`thinkhome-brick` 0.8525）。相对基线唯一变化：删去 `jc3iedm-facility Military_base.facility→ont00001052`（可判假阳，磁盘上单选收敛的直接效果）＋新增 `jc3iedm-brick LIGHT-4→Brick#Light`（非可判，模型抽样漂移），predicted 仍为 537。

**归因**：基线 8 个可判假阳中有 1 个来自提示词/解析器契约不一致——`Military_base.facility`（`token-overlap`，候选 `ont00000483` 金标排第 0、`ont00001052` 可判假阳排第 1）被模型同时选中两个；解析器执行已声明的单选契约后只保留索引最小的 `ont00000483`，`extraChoice=3` 证实机制在真实 run 中生效。离线投影（删去该对）的读数（430 / 437 / 536，P 0.9840 / F1 0.9297）与实测判定指标逐字段一致，差异仅为一个非可判多选对 `LIGHT-4`（抽样漂移）。剩余 7 个可判假阳：6 个 completion（`brick-smartenv Region→DUL#Region`、`jc3iedm-facility Depot__missile_ammunition→ont00000220`、`thinkhome-brick Space/Lobby/Thermostat/Window`）＋1 个基线词法个体（`city-brick unitYear→YR`）。

**成本**：本轮 **¥0.18113**，累计 **¥290.541894**（84 calls，61,581 + 7,246 tokens）。DISO Task 1 剩余 **58 格**（31 C-C / 20 I-I / 5 I-C / 1 P-P / 1 I-P）不变——单选收敛只移除假阳，不新增 TP。

**交付**：cortex `98d5d9e9`（远端 `d74ec547`）——`packages/cortex-eval/src/ontology-diso-completion.ts` 的 `parseDisoCompletion` 执行已声明的单选契约（`token-overlap`/`token-bag` 同一 item 多个不同候选只保留索引最小者，其余计入 `dropped.extraChoice`；`ambiguous-label`/`shared-key` 仍可多选）＋ `ontology-diso-completion.test.ts` 新增 2 例与计数断言；`ontology-diso-completion.test.ts` 34 tests passed、cortex-eval 全量测试通过、lint/typecheck 通过、DISO Python 测试 34 passed。cortex-docs 本文件（`7c3287e` 远端 `f1c7fb20`）+ 追踪报告 §236.297 + 矩阵第 57 行与 P24 + 推进计划 + SOTA 注记 + `cortex/docs/ONTOLOGY-KERNEL.md`（读数 bullet、单选契约段、P24）。

**六问回写（§236.297）**：① 完备性：能力台账 **44 行 = 32 product（10 gated）/ 2 blocked / 10 instrument / 0 gap** 不变；DISO Task 1 读数 0.9287 → **0.9297**。② 竞品：DISO 公开 Task 1 表不变（LogMapLLM 0.870 / LogMap 0.858 / LogMapKG 0.856 / MOSAIC-cli 0.569 / Matcha 0.550）；cortex **0.9297 仍居首（+0.0597）**。③ 新证据：提示词已声明 `token-overlap`/`token-bag` 至多一个候选，解析器却允许多选，实测造成 1 个可判假阳；解析器执行声明契约后 P +0.0023 / F1 +0.0010、0 TP 损失、`extraChoice=3` 证实生效。剩余 58 格（31 C-C / 20 I-I / 5 I-C / 1 P-P / 1 I-P）与剩余 7 个可判假阳（6 completion + 1 词法基线）。④ 成本：本轮 **¥0.18113**，累计 **¥290.541894**。⑤ 位置与差距：DISO Task 1 `R+` micro F1 **0.9297**（SOTA，+0.0597 vs LogMapLLM 0.870）；LME-S 93.45% vs Recallium 98.41%；MR 84.30%（制品 89.26%）vs MemCog 92.48%；L4 仪器 SH 84.50% / MH 50.75% vs 论文最佳 54% / ≤28%；整体可发布信号=**否**，npm 发布就绪（不发布）。⑥ 下一步：剩余 58 格需模型侧/候选生成侧新机制（另立预登记，≤¥25）；推理线提示自适应另立预登记（目标强模型 > 弱模型 0.9297）；剩余 7 个可判假阳为精度提升候选（先预登记，不得丢 TP）。
