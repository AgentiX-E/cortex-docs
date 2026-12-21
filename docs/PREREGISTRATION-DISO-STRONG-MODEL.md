# 预登记：DISO Task 1 强模型（`deepseek-reasoner`）在注册管线上的对照读数

> 状态：**decided（强模型未通过：F1/F2/F3/F4 未过、F5 通过；不采用，发布口径保持 `deepseek-chat` 0.9264；累计 ¥290.179570）**。判据在派发之前写死。
> 处理臂：`ontology-diso.yml`（`complete=on`、`model=deepseek-reasoner`、`budget_cny=25`、`batch_size=12`、`repeat=3`）
> 对照：基线 run `50648894840`（`model=deepseek-chat`、`R+` micro P **0.9817** / R **0.8770** / F1 **0.9264**，tp 428 / judgeable 436 / |A| 528 / |R| 488；`R` micro F1 0.8571，macro F1 0.8968）
> 关联：第 12 条契约要求（管线同时支持弱模型与强模型，且实测强模型应取得更好的成绩）；§236.294 剩余 60 格离线上限分析

## 1. 问题

注册管线的弱模型（`deepseek-chat`，非 reasoning）已在 DISO Task 1 六对 262 个候选闭集上读到 `R+` micro F1 **0.9264**。同一套闭集提示、解析与确定性准入在 §236.270 换代时曾测过一次强模型（`deepseek-reasoner`）：V3 规则标签提示下 chat 0.8816 vs reasoner 0.8675，V4 举例提示下 reasoner 0.8778 仍低于 chat 0.8816；当时结论是「强模型没有更好，发布口径用 chat」。此后管线经历了多选 many-to-many 解释、命名空间提示、拼写折叠、类通道确定性准入 + 多候选结构解析（R1/R2/R3）、`repeat=3` 多数票与个体单候选精确标签准入（`admitted=26`、`admittedIndividuals=28`）。

这些改动改变了模型回答被采用的路径：确定性准入不依赖模型，模型只负责剩余 ~130 个选择，且多数票压掉同提示重放翻转。因此**强模型在当前管线上是否还更差**是一个未测的问题，也是第 12 条契约要求必须实测回答的问题。

## 2. 单变量与对照

| | 对照（已归档） | 处理（本次派发） |
| --- | --- | --- |
| run | `50648894840` | `50695888076`（取消）→ `50698033901`（success） |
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

## 6. 结果（已判定：强模型不采用，口径保持 0.9264）

**判定先行**：**强模型未通过预登记——F1 字面未过（1 个调用被 32,768 完成上限截断）、F2 未过（`R+` micro F1 0.9164 < 0.9300，P 0.9746 < 0.9800，R 0.8648 < 0.8800）、F3 未过（`R` micro F1 0.8550 < 0.8571，macro F1 0.8772 < 0.8968）、F4 未过（tp 422 < 428，`brick-smartenv` 0.8571、`thinkhome-brick` 0.8293 低于基线 0.02 以上）；F5 通过（¥16.935588 ≤ ¥25）。** 按预登记记「强模型在当前注册管线仍不优于弱模型（第 12 条差距实证）」，**不改发布口径**（补全臂仍以 `deepseek-chat` 读数 **0.9264** 为 SOTA），累计成本 **¥290.179570**。

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| F1 | 完整性与单变量 | `success`；官方 6/6 与本地逐字段相等；`complete=true`、`model='deepseek-reasoner'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`；`truncated=0`、`emptyContent=0`、`budgetStopped=0` | run `50698033901`（head `18058704`）`success`，官方 `validate_global.py`/`score_global.py` 步骤通过；`complete=true`、262/28/84/3、26、28、`budgetStopped=0`；但 **`truncated=1`、`emptyContent=1`、`unparsed=1`**（1 个批次的推理在 32,768 上限被截断后无 JSON 内容） | **未过（字面）** |
| F2 | 目标指标（主判据） | `R+` micro P ≥0.9800、F1 ≥0.9300、R ≥0.8800 | **P 0.9746 / R 0.8648 / F1 0.9164**（tp 422 / judgeable 433 / \|A\| 524 / \|R\| 488） | **未过** |
| F3 | 次参考与宏平均 | `R` micro F1 ≥0.8571；`R+` macro F1 ≥0.8968 | **0.8550**（tp 457 / judgeable 460）；**0.8772**（macro P 0.9477 / R 0.8221） | **未过** |
| F4 | 无重放损伤 | tp ≥428；`PERSON` 两对保持；六对 F1 不低于基线 −0.02；可判假阳不越过 P 闸门 | tp **422**；`jc3iedm-mio` 的 `PERSON→contact#Person`、`PERSON→wordnet#Person` 仍在；`brick-smartenv` 0.8571（−0.0873）、`thinkhome-brick` 0.8293（−0.0232）低于地板；新增可判假阳 `brick-smartenv Organization`、`jc3iedm-mio LIGHT→Lighting`、`thinkhome-brick Point`；丢失可判 TP `brick-smartenv Sensor/Organization`、`jc3iedm-facility Military_base.facility`、`jc3iedm-mio METRE-2/PERSON`、`thinkhome-brick GasSecuritySystem` | **未过** |
| F5 | 成本 | `spentCny ≤ ¥25` | 84 calls、63,765 prompt + 605,989 completion tokens、**¥16.935588**（Pro 9/27 单价；约为弱模型的 93 倍） | 通过 |
| 判定 | 全过 → 改发布口径为强模型；F2 未过其余过 → 记「强模型仍不优于弱模型」并转提示自适应；F1/F5 未过 → 记 partial | — | F1/F2/F3/F4 均未过 | **强模型不采用，口径不变** |

**一、读数与基线对比**：

| 指标（`R+` 为主） | 基线 `50648894840`（`deepseek-chat`） | 本轮 `50698033901`（`deepseek-reasoner`） | Δ |
| --- | ---: | ---: | ---: |
| micro P | 0.9817 | 0.9746 | −0.0071 |
| micro R | 0.8770 | 0.8648 | −0.0122 |
| micro F1 | **0.9264** | **0.9164** | −0.0100 |
| tp / judgeable / predicted | 428 / 436 / 528 | **422 / 433 / 524** | −6 / −3 / −4 |
| macro P / R / F1 | 0.9607 / 0.8483 / 0.8968 | 0.9477 / 0.8221 / 0.8772 | F1 −0.0196 |
| `R` micro P / R / F1 | 0.9935 / 0.7537 / 0.8571 | 0.9935 / 0.7504 / 0.8550 | F1 −0.0021 |
| selections / minorityDropped / conflictsDropped | 130 / 1 / 4 | 126 / **30** / 5 | 多数票丢弃 30 对 |
| prompt + completion tokens | 61,581 + 7,250 | 63,765 + 605,989 | completion ×83.6 |
| 成本 CNY | ¥0.181162 | **¥16.935588** | ×93.5 |
| 墙钟 | ~3 分钟 | **56 分钟**（00:00:54→00:57:06） | — |

**二、逐对 `R+` F1（强模型 vs 基线）**：

| 对 | 基线 F1（tp/judgeable/\|R\|，pred） | 强模型 F1 | Δ |
| --- | --- | ---: | ---: |
| `brick-smartenv` | 0.9444（17/18/18，pred 29） | 0.8571（15/17/18，pred 27） | −0.0873 |
| `city-brick` | 0.8571（15/16/19，pred 26） | 0.8571（15/16/19，pred 27） | 0 |
| `jc3iedm-brick` | 0.8000（50/50/75，pred 85） | 0.8000（50/50/75，pred 85） | 0 |
| `jc3iedm-facility` | 0.9535（41/43/43，pred 43） | 0.9524（40/41/43，pred 41） | −0.0011 |
| `jc3iedm-mio` | 0.9731（253/253/267，pred 269） | 0.9672（251/252/267，pred 265） | −0.0059 |
| `thinkhome-brick` | 0.8525（52/56/66，pred 76） | 0.8293（51/57/66，pred 79） | −0.0232 |

**三、归因（为什么强模型更差）**：

1. **三次采样不稳定**：同提示同批 `repeat=3` 下 `minorityDropped=30`（弱模型为 1），即 30 个候选对没有拿到 2/3 多数；模型选择在采样间漂移，`repeat=3` 多数票反而把有效选择从 130 压到 126，丢失 `Sensor`、`Organization`、`Military_base.facility`、`METRE-2`、`PERSON`、`GasSecuritySystem` 6 个可判 TP。
2. **过度选择引入可判假阳**：新选 `brick-smartenv Organization`、`jc3iedm-mio LIGHT→Lighting`、`thinkhome-brick Point`、`Campus`、`Door` 等，其中 5 个可判假阳使 P 从 0.9817 跌到 0.9746（跌破 0.98 闸门）。
3. **32,768 完成上限仍会截断**：1/84 个调用 `finish_reason: length` 后 `content` 为空（`truncated=1`、`emptyContent=1`、`unparsed=1`），该批次损失一次投票。V3.2 reasoner 上限 64K，本轮已把推理线完成上限提高到 **65,536** 并补测试。
4. **工作流超时**：首次派发 run `50695888076`（head `18058704` 前身 `52472e3d`→远端 `18058704`）在 20 分钟作业上限被 `cancelled`（step 9 进行中、无产物；取消 run 无账单可读，按 56 分钟全程成本的时间比例估算约 ¥4–7，不计入累计）；随后把 `timeout-minutes` 提到 60 并补测试，第二次 run 用了 56 分钟才完成，现已再提到 **120** 留余量。
5. **结论**：这是第 12 条要求（强模型应更好）在 DISO Task 1 上的第二次实证否定（第一次见 §236.270：V3 0.8675 vs 0.8816，V4 0.8778 仍低于 chat）。闭集候选选择 + 多数票的任务上，`deepseek-reasoner` 的保守/漂移与 84 次推理开销都不划算；按预登记下一步方向是 **推理线提示自适应**（LogMapLLM 2026 的 few-shot 集体锚点演示恢复保守 oracle 的敏感度、互相 subsumption 提升特异度）并另立预登记，在此之前发布口径保持 `deepseek-chat` 0.9264。

**四、交付与成本**：cortex 提交（本轮第二笔）`52472e3d`（远端 `18058704`）：`ontology-diso.yml` `timeout-minutes: 20 → 60`、`test_diso_completions_cli.py` 新增超时测试（19 passed）；其后修复提交：`diso-complete.mjs` 推理线完成上限 `32,768 → 65,536`、`ontology-diso.yml` `timeout-minutes: 60 → 120`、测试同步断言（19 passed）。cortex-docs 本文件 + 追踪报告 §236.295 + 矩阵/推进计划/SOTA 注记 + `cortex/docs/ONTOLOGY-KERNEL.md` P22。本轮已读账单 **¥16.935588**，累计 **¥290.179570**（另有取消 run `50695888076` 无账单，未计入）。
