# 预登记：DISO Task 1 强模型（`deepseek-reasoner`）在注册管线上的对照读数

> 状态：**待派发**。判据在派发之前写死。
> 处理臂：`ontology-diso.yml`（`complete=on`、`model=deepseek-reasoner`、`budget_cny=25`、`batch_size=12`、`repeat=3`）
> 对照：基线 run `50648894840`（`model=deepseek-chat`、`R+` micro P **0.9817** / R **0.8770** / F1 **0.9264**，tp 428 / judgeable 436 / |A| 528 / |R| 488；`R` micro F1 0.8571，macro F1 0.8968）
> 关联：第 12 条契约要求（管线同时支持弱模型与强模型，且实测强模型应取得更好的成绩）；§236.294 剩余 60 格离线上限分析

## 1. 问题

注册管线的弱模型（`deepseek-chat`，非 reasoning）已在 DISO Task 1 六对 262 个候选闭集上读到 `R+` micro F1 **0.9264**。同一套闭集提示、解析与确定性准入在 §236.270 换代时曾测过一次强模型（`deepseek-reasoner`）：V3 规则标签提示下 chat 0.8816 vs reasoner 0.8675，V4 举例提示下 reasoner 0.8778 仍低于 chat 0.8816；当时结论是「强模型没有更好，发布口径用 chat」。此后管线经历了多选 many-to-many 解释、命名空间提示、拼写折叠、类通道确定性准入 + 多候选结构解析（R1/R2/R3）、`repeat=3` 多数票与个体单候选精确标签准入（`admitted=26`、`admittedIndividuals=28`）。

这些改动改变了模型回答被采用的路径：确定性准入不依赖模型，模型只负责剩余 ~130 个选择，且多数票压掉同提示重放翻转。因此**强模型在当前管线上是否还更差**是一个未测的问题，也是第 12 条契约要求必须实测回答的问题。

## 2. 单变量与对照

| | 对照（已归档） | 处理（本次派发） |
| --- | --- | --- |
| run | `50648894840` | 待派发后回填 |
| `model` | `deepseek-chat` | **`deepseek-reasoner`**（唯一改动） |
| `complete` / `budget_cny` / `batch_size` / `repeat` | `on` / `5` / `12` / `3` | `on` / `25` / `12` / `3` |
| 提示词、解析器、确定性准入、合并与官方 scorer | — | 逐字节相同（`ontology-diso-completion.ts`、`tools/diso-complete.mjs`、`tools/diso-global.mjs` 不变） |

`tools/diso-complete.mjs` 已有模型线自适应：推理线使用 `LLMS4OL_DEEPSEEK_PRO_RATES`（9/27 CNY/M）做逐调用预算守卫、完成上限 32,768 token（`finish_reason: length` 截断在 12,288 时丢过 5/12 批，提高后 0 截断）、推理传输时限。本次不改任何代码，只换 `model` 输入。

## 3. 人群、规模与预算

DISO-OAEI 2026 Task 1 六对，262 个类/个体候选项、28 批；`repeat=3` → 84 次调用。按 §236.270 实测推理线 13 批（每批 ~10 项）消耗 78,585–147,024 completion tokens 外推，本轮预计 **¥15–22**；预算上限 **¥25**（守卫在每次调用前按 32,768 完成上限与 9/27 单价定价，超限即 `budgetStopped` 停止）。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`meta.complete=true`、`model='deepseek-reasoner'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`；`truncated=0`、`emptyContent=0`、`budgetStopped=0` | 写失败原因与 `meta`；未完成不宣称判定 |
| **F2** | 目标指标（主判据） | `R+` micro **P ≥ 0.9800**、**F1 ≥ 0.9300**、**R ≥ 0.8800**（即强模型在 F1 上严格优于 chat 基线 0.9264 至少 0.0036） | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照；F2 未过即记「强模型未超过弱模型」 |
| **F3** | 次参考与宏平均 | `R` 次参考 micro F1 ≥ **0.8571**；`R+` macro F1 ≥ **0.8968** | 写实测读数与逐对变化 |
| **F4** | 无重放损伤 | `tp ≥ 428`；`jc3iedm-mio` 的 `PERSON→contact#Person`、`PERSON→wordnet#Person` 均保持选中；六对 `R+` F1 均不得比基线低 **0.02** 以上（`brick-smartenv` 0.9444、`city-brick` 0.8571、`jc3iedm-brick` 0.8000、`jc3iedm-facility` 0.9535、`jc3iedm-mio` 0.9731、`thinkhome-brick` 0.8525）；不新增可判假阳至超过 F2 的 P 闸门 | 写逐对差异与新增/丢失对；失分对归因到模型选择还是确定性准入冲突 |
| **F5** | 成本 | `spentCny ≤ ¥25` | 写实测 token 与成本；超支记 partial |
| **判定** | F1 ∧ F2 ∧ F3 ∧ F4 ∧ F5 全过 → 强模型读数登记为 DISO Task 1 新 SOTA 读数，并把推理线作为补全臂的**发布口径**（workflow 默认 `model` 改 `deepseek-reasoner`、文档同步）；F2 未过其余过 → 记「强模型在当前注册管线仍不优于弱模型（第 12 条差距实证）」，**不**改发布口径，下一步按 LogMapLLM 2026 论文的「few-shot 集体锚点演示」与「互相 subsumption」提示对推理线做提示自适应并另立预登记；F1 或 F5 未过 → 记 partial，不改默认 | — | 只按预登记判定，不事后改阈值 |

## 5. 为什么不是先改提示

§236.270 的 V4 举例提示对推理线 +12 TP（0.8675→0.8778）但对 chat 造成过度联想（0.8816→0.8601），已回退。本轮先用**同一提示**测模型变量，避免「模型 + 提示」双变量；若强模型仍不赢，下一轮才按文献（LogMapLLM 2026：演示对保守 oracle 恢复敏感度、互相 subsumption 对宽松 oracle 提升特异度）给推理线做模型线自适应提示。

## 6. 结果（待派发）
