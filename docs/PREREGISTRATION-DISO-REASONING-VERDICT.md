# 预登记：DISO Task 1 推理线逐候选独立裁决答案格式（`verdicts`）

> 状态：**pending（已提交，待派发 run）**。判据在派发之前写死。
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
