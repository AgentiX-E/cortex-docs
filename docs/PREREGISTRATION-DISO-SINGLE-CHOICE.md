# 预登记：DISO Task 1 词法邻域列表单选收敛（`token-overlap` / `token-bag` 至多一个）

> 状态：**pending（已提交，待派发 run）**。判据在派发之前写死。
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
