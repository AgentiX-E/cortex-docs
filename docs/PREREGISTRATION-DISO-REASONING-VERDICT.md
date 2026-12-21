# 预登记：DISO Task 1 推理线逐候选独立裁决答案格式（`verdicts`）

> 状态：**decided（F1/F5 过；F2/F3/F4 未过 → 负结果：`auto` 回退为 `choices`，`verdicts` 仅留作显式研究开关；run `50718731981`，`R+` micro F1 0.9107）**。判据在派发之前写死。
> 处理臂：`ontology-diso.yml`（`complete=on`、`model=deepseek-reasoner`、`budget_cny=25`、`batch_size=12`、`repeat=3`；`--answer-format auto` 对 Pro/推理线解析为 `verdicts`）
> 对照：run `50711306822`（`deepseek-chat`、`verdicts` 未启用、`R+` micro P **0.9840** / R **0.8811** / F1 **0.9297**，tp 430 / judgeable 437 / |A| 537 / |R| 488；macro F1 0.9087；`R` micro F1 0.8664）
> 历史强模型对照：run `50698033901`（`deepseek-reasoner`、旧 `choices` 提示与 32,768 上限、无属性扩展/单选收敛；`R+` micro P 0.9746 / R 0.8648 / F1 **0.9164**，tp 422 / judgeable 433 / |A| 524；`truncated=1`）
> 关联：`packages/cortex-eval/src/ontology-diso-completion.ts`（`COMPLETION_VERDICT_SYSTEM_PROMPT`、`INDIVIDUAL_COMPLETION_VERDICT_SYSTEM_PROMPT`、`parseDisoCompletion` 的 `verdicts` 分支）与 `tools/diso-complete.mjs` 的 `--answer-format auto|choices|verdicts`

## 1. 问题

第 12 条契约要求同一条契约与管线同时支持弱模型与强模型，且完整使用强模型应取得更好成绩；当前 DISO Task 1 的发布读数是 `deepseek-chat` 的 **0.9297**，而强模型 `deepseek-reasoner` 在旧口径下实测 **0.9164**（低 0.0133），未兑现契约。

对 run `50698033901`（强模型）与 run `50711306822`（弱模型）的逐条目选择做同口径比较（`/tmp/diso-data/items.json` + 两份归档 `diso-completions.json`；两轮共享同一 `choices` 提示词与条目文本）：

| 规则 | 形态 | `deepseek-reasoner`（`50698033901`） | `deepseek-chat`（`50711306822`） |
| --- | --- | ---: | ---: |
| `ambiguous-label` | 全对 / 弃权 / 全错 / 部分 | 21 / 3 / 4 / 5 | 24 / 3 / 2 / 4 |
| `token-overlap` | 全对 / 弃权 / 全错 / 部分 | 17 / 4 / 1 / 1 | 19 / 3 / 0 / 1 |
| `token-bag` | 全对 | 4 | 4 |

强模型的主要差距在 `ambiguous-label` 多候选同名列表：全错 4 次（chat 2 次）、部分只选 1 个金标 5 次（chat 4 次），且两边共享的系统性错选（`thinkhome-brick Space/Lobby` 选候选 0 而金标是候选 1）说明只靠调措辞无法区分；强模型另有 1 次 32,768 截断丢批（`truncated=1`、`unparsed=1`，当前 65,536 上限已消除）。`choices` 答案只写最优字母，对其余候选根本不产生裁决，多候选同名列表因此被当成“多选一”。

## 2. 机制（单变量：答案格式改为逐候选独立布尔裁决）

`packages/cortex-eval/src/ontology-diso-completion.ts`：

- 新增 `DisoCompletionAnswerFormat = 'choices' | 'verdicts'`（不导出，避免新增 orphan export）；`buildDisoCompletionPrompt(pairId, items, format = 'choices')` 与 `buildDisoIndividualCompletionPrompt(pairId, items, format = 'choices')` 在 `verdicts` 时改用 `COMPLETION_VERDICT_SYSTEM_PROMPT` / `INDIVIDUAL_COMPLETION_VERDICT_SYSTEM_PROMPT`。
- 变体与 `choices` 提示的**条目文本、候选顺序、候选闭合性、规则说明逐字不变**；只把回答指令改为逐候选独立判定（"Judge every listed candidate independently … do not pick one best candidate … marking one true does not make another false"），答案形状改为 `{"matches":[{"item":1,"verdicts":[true,false]},…]}`（每个候选一个布尔，顺序 `a, b, …`）。这是 ontology-matching oracle 文献使用的二元判定形状（每候选一个独立问题），针对的是“多选一”导致的漏选/错选失败模式。
- `parseDisoCompletion` 新增 `verdicts` 分支：`null` 视为弃权；非数组、长度不等于该 item 候选数、非布尔元素计入 `dropped.badChoice`（长度不等的整条拒绝）；`true` 位置映射回候选 ID；`choices` 与 `verdicts` 同现时 `choices` 优先；`token-overlap` / `token-bag` 的单选契约与 `dropped.extraChoice` 在两种答案形状上同样执行。
- `tools/diso-complete.mjs` 新增 `--answer-format auto|choices|verdicts`（默认 `auto`）：`auto` 对 Pro/推理线（`llms4olDeepSeekRates === LLMS4OL_DEEPSEEK_PRO_RATES`，与 65,536 完成上限、推理传输时限共用同一模型线开关）解析为 `verdicts`，对 Flash 线保持 `choices`；`meta.answerFormat` 记录实际解析结果。提示词、候选生成、确定性准入、多数票（`repeat=3`）、合并与预算守卫不变。

**泛化约束**：答案格式与布尔解析只依赖条目候选列表的长度与顺序，不含任何 IRI、数据集名或参考对；对任意条目、任意模型供应商都可显式选择 `verdicts` 或 `choices`。

## 3. 可验证性质与离线分析（无法离线投影模型答案）

- 机制在运行时可证：`meta.answerFormat === 'verdicts'`；`dropped.badChoice === 0` 且 `unparsed === 0` 说明全部答案通过长度/类型校验（Verdict 解析在执行）。
- 断言级可证：单元测试覆盖 `verdicts` 解析（全 false 弃权、`null` 弃权、错长/非数组/非布尔拒绝、单选截断、`choices` 优先）与两种系统提示词；CLI 测试覆盖 `auto` 在 `deepseek-reasoner` 上选中 `verdicts`、显式 `--answer-format` 覆盖两条模型线。
- 无离线投影：`verdicts` 改变的是模型答案形状，新的选择只有派发后才有；历史强模型读数仅作为下限对照（旧口径 `0.9164` 含 1 次截断与 1 次 `choices` 多选假阳 `Military_base.facility`，本轮均已由前任改动消除）。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-reasoner'`、`answerFormat='verdicts'`、`maxCompletionTokens=65536`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`；`truncated=0`、`emptyContent=0`、`failedCalls=0`、`unparsed=0`、`budgetStopped=0`；`propertyExtensions=9`；`meta.dropped` 含 `extraChoice` | 写失败原因与 `meta`；未完成不宣称判定 |
| **F2** | 目标指标（主判据，兑现第 12 条） | `R+` micro **P ≥ 0.9800**、**R ≥ 0.8800**、**F1 ≥ 0.9300**（严格高于弱模型 0.9297） | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照；F2 未过即按判定行处理 |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ **0.8664**；`R+` macro F1 ≥ **0.9087** | 写实测读数与逐对变化 |
| **F4** | 无回归与机制可验证 | tp ≥ 430；`R+` judgeable − tp ≤ 8；`meta.answerFormat='verdicts'` 且 `dropped.badChoice=0`、`unparsed=0`、`truncated=0`（逐候选布尔解析真实生效）；9 个属性扩展对仍在预测中；`jc3iedm-mio` 的 `PERSON→contact#Person`、`PERSON→wordnet#Person` 保持；六对 `R+` F1 均不得比弱模型基线低 **0.02** 以上 | 写逐对差异与归因（模型抽样漂移或机制问题） |
| **F5** | 成本 | `spentCny ≤ ¥25` | 写实测 token 与成本；超支记 partial |
| **判定** | 全过 → `verdicts` 保留为推理线的模型线默认答案格式（`--answer-format auto` 保持 `auto→verdicts`），登记强模型 `R+` micro 读数并同步文档（第 12 条同管线强模型 > 弱模型成立）；F1/F5 过、机制性质成立但 F2/F3 未过 → 记负结果并**回退**模型线默认：`auto` 解析为 `choices`（恢复弱模型公开口径），`--answer-format verdicts` 仅留作显式研究开关；F1 或 F5 未过 → 记 partial，不改默认（`auto` 回退为 `choices`）；模型抽样漂移导致个别非相关对翻转时按实测记录并注明归因 | — | 只按预登记判定，不事后改阈值 |

## 5. 成本与规模

`complete=on`、`repeat=3`、28 批 → 84 次 `deepseek-reasoner` 调用。历史同规模 run `50698033901` 实测 63,765 prompt + 605,989 completion tokens、**¥16.935588**、墙钟 56 分钟；本轮 65,536 完成上限下预算守卫按 Pro 线 9/27 CNY/M 逐调用计价（每调最坏约 ¥1.77），预算上限 **¥25**、作业上限 120 分钟。正式派发命令：

```bash
gh workflow run ontology-diso.yml -f complete=on -f model=deepseek-reasoner -f repeat=3 -f batch_size=12 -f budget_cny=25
```

## 6. Result（run `50718731981`，2026-12-21 03:05:56→03:48:44 UTC）

**零、结论先行**：**负结果**。F1/F5 通过，机制（`--answer-format auto→verdicts` 与逐候选布尔解析）真实执行且无格式错误，但 F2/F3/F4 均未过：`R+` micro **P 0.9721 / R 0.8566 / F1 0.9107**（tp 418 / judgeable 430 / |A| 522 / |R| 488），低于弱模型基线 0.9297 与旧强模型 `choices` 读数 0.9164。按判定行：**`auto` 回退为 `choices`（恢复弱模型公开口径 0.9297），`--answer-format verdicts` 仅保留为显式研究开关**，不改变发布读数。head `25267530`（本地 `a7925555`），job `diso task 1 (no model, no credential)` `success`，墙钟约 43 分钟。

**一、判据逐条**：

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| **F1** | 完整性与单变量 | `success`；官方 `validate_global.py` 6/6、`score_global.py` 6/6 与本地逐字段相等；`complete=true`、`model='deepseek-reasoner'`、`answerFormat='verdicts'`、`maxCompletionTokens=65536`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`；`truncated=0`、`emptyContent=0`、`failedCalls=0`、`unparsed=0`、`budgetStopped=0`；`propertyExtensions=9`；`meta.dropped` 含 `extraChoice` | 官方校验 `OK` 6/6、评分 6/6 与本地逐字段一致；全部 `meta` 字段符合；`dropped` 六项全 0（含 `extraChoice=0`、`badChoice=0`）；`selections=115`、`conflictsDropped=3`、`minorityDropped=27` | **通过** |
| **F2** | 目标指标（主判据） | `R+` micro P ≥ 0.9800、R ≥ 0.8800、F1 ≥ 0.9300 | **P 0.9721 / R 0.8566 / F1 0.9107**（tp 418 / judgeable 430 / \|A\| 522） | **未过** |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ 0.8664；`R+` macro F1 ≥ 0.9087 | `R` micro **0.8550**（tp 457 / judgeable 460 / \|R\| 609）；`R+` macro **0.8782**（P 0.9461 / R 0.8278） | **未过** |
| **F4** | 无回归与机制可验证 | tp ≥ 430；`R+` judgeable−tp ≤ 8；`answerFormat='verdicts'`、`dropped.badChoice=0`、`unparsed=0`、`truncated=0`；9 个属性扩展对仍在；`PERSON→contact#Person`、`PERSON→wordnet#Person` 保持；六对 `R+` F1 均不低于基线 −0.02 | tp **418**（−12）；judgeable−tp **12**（+5 可判假阳）；机制字段全部成立；`propertyExtensions=9` 仍在；**两对 `PERSON` 均丢失**（`jc3iedm-mio PERSON→contact#Person`、`PERSON→wordnet#Person`）；三对跌破 −0.02：`brick-smartenv` −0.0841、`jc3iedm-brick` −0.0295、`thinkhome-brick` −0.0492 | **未过** |
| **F5** | 成本 | `spentCny ≤ ¥25` | **¥13.435389**（84 calls，69,024 prompt + 474,599 completion tokens） | **通过** |
| **判定** | — | 全过 → 保留 `verdicts` 为推理线默认；F1/F5 过但 F2/F3 未过 → 记负结果并回退 `auto` 为 `choices` | 按预登记执行**回退**；`verdicts` 仅留显式开关 | **负结果** |

**二、读数与基线对比**：

| 指标（`R+` 为主） | 基线 `50711306822`（chat, choices） | 本轮 `50718731981`（reasoner, verdicts） | Δ |
| --- | ---: | ---: | ---: |
| micro P / R / F1 | **0.9840 / 0.8811 / 0.9297** | 0.9721 / 0.8566 / 0.9107 | −0.0119 / −0.0245 / **−0.0190** |
| tp / judgeable / predicted | 430 / 437 / 537 | 418 / 430 / 522 | −12 / −7 / −15 |
| macro P / R / F1 | 0.9656 / 0.8663 / 0.9087 | 0.9461 / 0.8278 / 0.8782 | −0.0194 / −0.0385 / **−0.0305** |
| `R` micro P / R / F1 | 0.9957 / 0.7668 / 0.8664 | 0.9935 / 0.7504 / 0.8550 | −0.0022 / −0.0164 / **−0.0114** |
| 成本 CNY | ¥0.18113 | ¥13.435389 | +¥13.254259 |

逐对 `R+` F1（tp/judgeable/\|R\|，pred）：`brick-smartenv` 0.9730→0.8889（16/18/18，pred 32，−0.0841）；`city-brick` 0.8889（16/17/19，pred 27，持平）；`jc3iedm-brick` 0.8000→0.7705（47/47/75，pred 82，−0.0295）；`jc3iedm-facility` 0.9647→0.9524（40/41/43，pred 41，−0.0123）；`jc3iedm-mio` 0.9731→0.9653（250/251/267，pred 264，−0.0078）；`thinkhome-brick` 0.8525→0.8033（49/56/66，pred 76，−0.0492）。

**三、归因**：

- **机制按设计执行**：`meta.answerFormat='verdicts'`、`dropped.badChoice=0`、`unparsed=0`、`truncated=0`、`emptyContent=0`、`complete=true`，证明每个条目的布尔裁决数组都通过长度与类型校验，格式本身没有解析失败或截断。
- **行为侧变保守且更不稳定**：最终选择 130→115、predicted 537→522、tp 430→418、judgeable 437→430（可判假阳 7→12，+5：`brick-smartenv` +1、`jc3iedm-mio` +1、`thinkhome-brick` +3）；`minorityDropped` 1→27、`conflictsDropped` 5→3。与弱模型 `choices` 的补全选择逐项比较：丢失 13 个真阳、仅新增 1 个真阳（`jc3iedm-brick Building→rec#Building`），净 −12；丢失项包括 F4 要求保持的两对 `PERSON`、`Military_base.facility→ont00000483`、`METRE-2→metre` 等。逐候选独立裁决让推理线在多数同名候选上给出更多 `false`，而不是按预期更充分地选中多个同名对应体；`choices` 只写最优字母并非限制强模型的主因。
- **判定执行**：按预登记回退——`tools/diso-complete.mjs` 的 `auto` 在两条模型线均解析为 `choices`（cortex `bbdf8535` / 远端 `36789c9e`）；`verdicts` 提示词、解析分支、测试与 `--answer-format verdicts` 保留为显式研究开关。发布读数保持弱模型 **0.9297**；强模型在 DISO Task 1 上的差距（old choices 0.9164 / new verdicts 0.9107，均低于 0.9297）仍未闭合，需另找机制（候选生成或模型侧，而非答案形状）。

**四、交付与成本**：cortex `a7925555`（远端 `25267530`）机制 + `bbdf8535`（远端 `36789c9e`）回退——`packages/cortex-eval/src/ontology-diso-completion.ts`（`DisoCompletionAnswerFormat`、两个 verdict 系统提示词、`parseDisoCompletion` 的 `verdicts` 分支）、`tools/diso-complete.mjs`（`--answer-format auto|choices|verdicts`、`meta.answerFormat`）、2 个 vitest 文件新增 4 例、CLI 测试新增/更新 3 例、工作流注释。cortex-docs 本文件 + 追踪报告 §236.298 + 矩阵第 57 行与 `cortex/docs/ONTOLOGY-KERNEL.md` 的 P25 + 推进计划 + SOTA 注记 + `cortex/docs/ONTOLOGY-KERNEL.md`（读数 bullet、`--answer-format` 段、P25）。本轮成本 **¥13.435389**，累计 **¥303.977283**（84 calls，69,024 + 474,599 tokens）。

**五、六问回写（§236.298）**：① 完备性：能力台账 **44 行 = 32 product（10 gated）/ 2 blocked / 10 instrument / 0 gap** 不变；DISO Task 1 发布读数保持 **0.9297**（推理线默认回退 `choices`）。② 竞品：DISO 公开 Task 1 表不变（LogMapLLM 0.870 / LogMap 0.858 / LogMapKG 0.856 / MOSAIC-cli 0.569 / Matcha 0.550）；cortex **0.9297 仍居首（+0.0597）**。③ 新证据：逐候选独立布尔裁决在推理线上无收益且伤召回（0.9164→0.9107；tp 422/430→418；13 失 1 得；假阳 7→12），证伪“答案形状是强模型落后主因”的假设；强模型在 DISO 上仍低于弱模型，答案格式路线关闭。④ 成本：本轮 **¥13.435389**，累计 **¥303.977283**。⑤ 位置与差距：DISO Task 1 `R+` micro F1 **0.9297**（SOTA，+0.0597 vs LogMapLLM 0.870）；LME-S 93.45% vs Recallium 98.41%；MR 84.30%（制品 89.26%）vs MemCog 92.48%；L4 仪器 SH 84.50% / MH 50.75% vs 论文最佳 54% / ≤28%；整体可发布信号=**否**，npm 发布就绪（不发布）。⑥ 下一步：强模型差距不再在答案格式上找；剩余 58 格与 7 个可判假阳按原路径（模型侧或候选生成侧新机制、先预登记）；`supersede` 修复、六集重排候选、真实 npm 发布（由用户执行）待办。
