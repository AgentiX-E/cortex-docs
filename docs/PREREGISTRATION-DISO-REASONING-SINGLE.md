# 预登记：DISO Task 1 推理线单样本读数（`repeat=1`，当前注册管线）

> 状态：**decided（负结果：F1/F5 过，F2/F3/F4 未过；推理线单样本 0.9388 < 弱模型 0.9546，发布口径不变；run `50933210902`，累计 ¥329.126916）**
> 处理臂：`ontology-diso.yml`（`complete=on`、`model=deepseek-reasoner`、`repeat=1`、`budget_cny=15`、`batch_size=12`、`answer_format=auto`→`choices`、`class_context=none`、`extension=off`）
> 对照：run `50871096786`（`deepseek-chat`、`repeat=3`、`R+` micro P **0.9847** / R **0.9262** / F1 **0.9546**，tp 452 / judgeable 459 / |A| 654 / |R| 488；`R` micro F1 0.8933；macro F1 0.9384）
> 关联：§236.316 的两份推理线归档在当前管线上回放（`choices` 0.9474 / `verdicts` 0.9374）；DeepSeek「思考模式」文档（`api-docs.deepseek.com/guides/thinking_mode`）；第 12 条契约（管线同时支持弱模型与强模型且实测强模型更好）

## 1. 问题

第 12 条契约要求同一条契约与管线同时支持弱模型（非 reasoning）与强模型（reasoning），且完整使用强模型应取得更好的成绩。DISO Task 1 上的推理线已有两次负结果（`PREREGISTRATION-DISO-STRONG-MODEL.md`：`choices`/`repeat=3` 0.9164；`PREREGISTRATION-DISO-REASONING-VERDICT.md`：`verdicts`/`repeat=3` 0.9107），当时对照是旧管线（0.9264 / 0.9297）。

本轮先做了一次 **¥0 回放**：把两份推理线归档（`diso-completions.json`，只含多数票后的选择）送进**当前**管线（`node tools/diso-global.mjs --input … --completions …`，含全部确定性扩展、个体→属性通道与准入），得到：

| 臂（当前管线上回放） | R+ micro P | R | F1 | tp / judgeable / \|A\| | macro F1 | R 次参考 F1 |
| --- | ---: | ---: | ---: | --- | ---: | ---: |
| `deepseek-chat` `repeat=3`（发布，`50871096786`） | **0.9847** | **0.9262** | **0.9546** | 452 / 459 / 654 | 0.9384 | 0.8933 |
| `deepseek-reasoner` `choices` `repeat=3`（`50698033901` 归档） | 0.9740 | 0.9221 | 0.9474 | 450 / 462 / 650 | 0.9230 | 0.8899 |
| `deepseek-reasoner` `verdicts` `repeat=3`（`50718731981` 归档） | 0.9714 | 0.9057 | 0.9374 | 442 / 455 / 637 | 0.9109 | 0.8816 |

即：**把确定性扩展补齐之后，推理线的两份归档仍低于弱模型的 0.9546**（−0.0072 / −0.0172）；按规则类（只看模型选择）chat 73 TP / 6 可判假阳，推理线 `choices` 68 TP / 10 可判假阳，`verdicts` 62 TP / 11 可判假阳——四类（`ambiguous-label` / `token-overlap` / `token-bag` / `individual`）全部更低，不是某一类规则拉低。

**机器可读的原因**（DeepSeek 官方文档，2026-12-22 读取）：「思考模式不支持 `temperature`、`presence_penalty`、`frequency_penalty` 参数。请注意，为了兼容已有软件，设置参数不会报错，但也不会生效。」`tools/diso-complete.mjs` 的 `ask()` 每次调用都发 `temperature: 0`：在 `deepseek-chat` 上它生效，三次重放几乎一致（`minorityDropped` 1–6）；在推理线上它被忽略，三次重放是**三次随机采样**，`minorityDropped` 30（`choices`）/ 27（`verdicts`）——30 个候选对只有 1/3 采样选中，被多数票当作弃权丢掉。多数票对不可固定采样温度的模型线不是「三次确定性重读」，而是「对三个样本投票后丢弃少数票」。

**假设**：推理线在 `repeat=1` 下（管线默认值，也是每一份 chat 归档的默认读法）没有可被丢弃的少数票，全部选择都被使用；如果它的精度与召回来自推理而不是来自多数票，那么它应至少追平 0.9546。若仍低于 0.9546，该腿关闭，第 12 条在 DISO Task 1 上的缺口归因到**模型线/任务**而非采样规则，需要新信号（定义上下文、候选生成）另立预登记。

## 2. 单变量与对照

| | 发布对照（归档） | 处理（本次派发） |
| --- | --- | --- |
| run | `50871096786` | 本次 dispatch |
| `model` | `deepseek-chat` | **`deepseek-reasoner`** |
| `repeat` | 3 | **1** |
| `answer_format` | `choices` | `choices`（`auto`） |
| `class_context` / `extension` | `none` / `off` | `none` / `off` |
| `batch_size` / `budget_cny` | 12 / — | 12 / 15 |
| 提示词、解析器、确定性准入、扩展通道、合并与官方 scorer | — | 同一 commit 的同一代码，逐字节不变 |

诚实声明：相对发布对照同时改了 `model` 与 `repeat` 两个字段。这不是「模型单变量」实验（那是两次已闭环的负结果），而是**「推理线在单样本读法下的绝对读数」**：判据直接对发布读数 0.9546，不借用模型单变量的归因。

## 3. 预算与规模

DISO-OAEI 2026 Task 1 六对、262 个类/个体候选项、28 批；`repeat=1` → **28 次调用**。按前两次推理线实测（84 次调用 63,765 prompt + 605,989 completion，¥16.94；推理线读法固定 `LLMS4OL_DEEPSEEK_PRO_RATES` 9/27 CNY/M、完成上限 65,536），28 次预计 ≈ **¥5.7**；`budget_cny=15` 守卫在每次调用前按 65,536 完成上限定价，超限即 `budgetStopped`。墙钟按 84 次 56 分钟折算约 19 分钟，作业上限 120 分钟。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`meta.complete=true`、`model='deepseek-reasoner'`、`repeat=1`、`answerFormat='choices'`、`items=262`、`batches=28`、`calls=28`、`admitted=26`、`admittedIndividuals=28`；`truncated=0`、`emptyContent=0`、`failedCalls=0`、`unparsed=0`、`budgetStopped=0`、`minorityDropped=0` | 写失败原因与 `meta`；未完成不宣称判定 |
| **F2** | 目标指标（主判据，第 12 条） | `R+` micro **P ≥ 0.9800**、**R ≥ 0.9250**、**F1 > 0.9546**（严格高于弱模型发布读数；相等于 0.9546 按未过处理） | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照；F2 未过即记「推理线单样本也未超过弱模型」 |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ **0.8933**；`R+` macro F1 ≥ **0.9384** | 写实测读数与逐对变化 |
| **F4** | 无回归与机制可验证 | `tp ≥ 452`；`judgeable − tp ≤ 7`；六对 `R+` F1 均不得比弱模型基线低 **0.02** 以上（`brick-smartenv` 0.9730、`city-brick` 0.8889、`jc3iedm-brick` 0.9209、`jc3iedm-facility` 0.9885、`jc3iedm-mio` 0.9790、`thinkhome-brick` 0.8800）；`jc3iedm-mio` 的 `PERSON→contact#Person`、`PERSON→wordnet#Person` 保持选中；`meta.repeat=1` 且 `minorityDropped=0`（单样本没有可丢弃的少数票） | 写逐对差异与新增/丢失对；归因到采样噪声还是机制 |
| **F5** | 成本 | `spentCny ≤ ¥15`（预计 ≈ ¥5.7） | 写实测 token 与成本；超支记 partial |
| **判定** | F1∧F2∧F3∧F4∧F5 全过 → 推理线单样本读数登记为 DISO Task 1 新发布读数（`deepseek-reasoner` + `repeat=1` 写进发布口径与 workflow 默认，文档同步；第 12 条在 DISO Task 1 上由该臂兑现）；F1/F5 过、F2 未过 → 记「推理线单样本仍未超过弱模型」，**不改发布口径**，推理线在 DISO Task 1 的差距归因到模型线/任务，候选机制转为定义上下文或候选生成（另立预登记）；F1 或 F5 未过 → 记 partial，不改默认 | — | 只按预登记判定，不事后改阈值 |

## 5. 为什么不是继续调多数票

`repeat=3` 的多数票在弱模型上几乎是免费的（三次一致），在推理线上是**有损**的（丢掉 30 个只有 1/3 支持的选择）。把它调成 5 或 7 只会更贵且仍然丢少数票；把阈值调成 1 等价于单样本的并集但会引入三倍的 FP 面。`repeat=1` 是最简单、最便宜、也是所有 chat 归档已经使用过的读法，它把「采样不可固定」这件事从多数票里拿出来，让读数直接回答「推理线一次完整通过能拿到什么」。

## 6. Outcome（已判定：F1/F5 过，F2/F3/F4 未过 → 负结果，发布口径不变）

**判定先行**：**推理线单样本臂未超过弱模型发布读数**。run `50933210902`（head `ea2cc396`，`success`，`deepseek-reasoner`、`repeat=1`、`answer_format=auto`→`choices`、`class_context=none`、`extension=off`、28 calls）读得 `R+` micro **P 0.9674 / R 0.9119 / F1 0.9388**（tp 445 / judgeable 460 / |A| 649 / |R| 488），低于 `deepseek-chat` 的 0.9546（−0.0158）。按预登记：**F2 未过 → 记「推理线单样本也未超过弱模型」，不改发布口径**；推理线在 DISO Task 1 上的差距（`choices` 回放 0.9474、`verdicts` 回放 0.9374、单样本 0.9388）归因到**模型线/任务**而非采样规则；候选机制转为定义上下文或候选生成，需另立预登记。累计成本 **¥329.126916**。

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| F1 | 完整性与单变量 | `success`；官方 6/6 与本地逐字段相等；`model='deepseek-reasoner'`、`repeat=1`、`answerFormat='choices'`、`items=262`、`batches=28`、`calls=28`、`admitted=26`、`admittedIndividuals=28`；`truncated=0`、`emptyContent=0`、`failedCalls=0`、`unparsed=0`、`budgetStopped=0`、`minorityDropped=0` | `success`；`validate_global.py` 6/6 OK（649 cells）、`score_global.py` 6/6 与本地逐字段相等；`meta` 全部符合；`conflictsDropped=6`、`selections=126`、`dropped` 六项全 0 | **通过** |
| F2 | 目标指标（主判据） | `R+` micro P ≥ 0.9800、R ≥ 0.9250、F1 > 0.9546 | **P 0.9674 / R 0.9119 / F1 0.9388**（tp 445 / judgeable 460 / \|A\| 649） | **未过** |
| F3 | 次参考与宏平均不回落 | `R` micro F1 ≥ 0.8933；`R+` macro F1 ≥ 0.9384 | `R` micro **0.8861**（P 0.9859 / R 0.8046，tp 490 / judgeable 497）；macro **0.9126**（P 0.9369 / R 0.8932） | **未过** |
| F4 | 无回归与机制可验证 | tp ≥ 452；judgeable − tp ≤ 7；六对 F1 不低 0.02 以上；PERSON 两对保持；`minorityDropped=0` | tp **445**；judgeable − tp **15**；`thinkhome-brick` 0.8372（−0.0428）、`brick-smartenv` 0.8947（−0.0783）、`jc3iedm-mio` 0.9732（−0.0058）、`jc3iedm-facility` 0.9767（−0.0118）、`jc3iedm-brick` 0.9051（−0.0158）、`city-brick` 0.8889（0）；PERSON 三对（contact/foaf/wordnet）在预测中；`minorityDropped=0` | **未过** |
| F5 | 成本 | `spentCny ≤ ¥15` | **¥6.010038**（28 calls、21,255 prompt + 215,509 completion） | **通过** |
| 判定 | — | F1/F5 过、F2 未过 → 记负结果、不改默认 | — | **负结果，口径不变** |

**一、四条臂的同管线对照（均为 `R+` micro，`|R|`=488）**：

| 臂 | model / repeat | P | R | F1 | tp / judgeable / \|A\| | macro F1 | R 次参考 F1 | 来源 |
| --- | --- | ---: | ---: | ---: | --- | ---: | ---: | --- |
| 发布 | `deepseek-chat` / 3 | **0.9847** | **0.9262** | **0.9546** | 452 / 459 / 654 | 0.9384 | 0.8933 | `50871096786` |
| 推理线 `choices` 回放 | `deepseek-reasoner` / 3 | 0.9740 | 0.9221 | 0.9474 | 450 / 462 / 650 | 0.9230 | 0.8899 | `50698033901` 归档 |
| 推理线 `verdicts` 回放 | `deepseek-reasoner` / 3 | 0.9714 | 0.9057 | 0.9374 | 442 / 455 / 637 | 0.9109 | 0.8816 | `50718731981` 归档 |
| **本臂** | `deepseek-reasoner` / 1 | 0.9674 | 0.9119 | **0.9388** | 445 / 460 / 649 | 0.9126 | 0.8861 | `50933210902` |

**二、逐对 `R+` F1（本臂 vs 发布）**：`brick-smartenv` 0.8947 vs 0.9730（−0.0783）；`city-brick` 0.8889（0）；`jc3iedm-brick` 0.9051 vs 0.9209（−0.0158）；`jc3iedm-facility` 0.9767 vs 0.9885（−0.0118）；`jc3iedm-mio` 0.9732 vs 0.9790（−0.0058）；`thinkhome-brick` 0.8372 vs 0.8800（−0.0428）。

**三、归因（0.9388 的构成）**：单样本没有可丢弃的少数票（`minorityDropped=0`），15 个可判假阳（发布为 7）——`brick-smartenv` 3（`Region`、`Sensor`、`Organization`）、`city-brick` 1（`unitYear→YR`）、`jc3iedm-facility` 1（`Military_base.facility→ont00001052`）、`jc3iedm-mio` 1（`LIGHT→Lighting`）、`thinkhome-brick` 9（`Point`、`Campus`、`Door`、`Space`、`Gas`、`Heat`、`Lobby`、`OccupancySensor`、`Window`）。这与 `choices`/`verdicts` 两次 `repeat=3` 负结果的失败形态一致：推理线在同名多候选列表上**过度选择**（把多个同名候选一起选上），多数票只压掉其中最不稳的一部分（`repeat=3` 回放 12 个可判假阳、单样本 15 个），仍多于弱模型的 7 个；同时它在 `token-overlap` / `individual` 上也少 1–2 个 TP。**结论：推理线不弱在采样（单样本无丢票仍更低），而弱在任务上的精度—召回取舍**；`temperature` 被忽略的事实解释了 `repeat=3` 的 `minorityDropped=30`（三次随机采样而非三次重读），但不构成翻盘的杠杆。

**四、DeepSeek 思考模式文档（2026-12-22 读取，`api-docs.deepseek.com/guides/thinking_mode`）**：「思考模式不支持 `temperature`、`presence_penalty`、`frequency_penalty` 参数。请注意，为了兼容已有软件，设置参数不会报错，但也不会生效。」`tools/diso-complete.mjs` 的 `ask()` 每次调用发 `temperature: 0`：在 `deepseek-chat` 上生效（`minorityDropped` 1–6），在推理线上被忽略（`minorityDropped` 30 / 27）。本条已写入该文件 `--repeat` 的注释（英文）。

**五、上限（¥0，同一候选清单）**：只选当前闭集候选里的金标对（oracle 上界）得 `R+` micro P 0.9853 / R 0.9611 / F1 **0.9730**（tp 469 / judgeable 476 / |A| 623）；把所有列出候选全选得 F1 0.9387（tp 467 / judgeable 507 / |A| 823）——低于发布读数。即候选清单内的剩余头部 17 个 TP 有提升空间，但任何模型都必须同时不引入那 7 个确定性可判假阳。

**六、成本**：本轮运行 **¥6.010038**（28 calls，21,255 prompt + 215,509 completion，无截断），累计 **¥329.126916**。

**七、剩余方向（未派发）**：① 定义上下文（`--class-context definition`）在推理线上的首测（chat 线 0.9204 负）——需要新预登记；② 候选生成（同名多候选的结构信号）；③ 候选清单内那 17 个 TP 的离线归因（哪些规则类给出、哪些是候选生成丢失）。
