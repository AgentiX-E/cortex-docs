# 预登记：I8 第一段第三轮——模型侧候选生成 v2（粒度与整句）的项级覆盖门（§236.329）

**Status:** decided — run `51215315125` (head `c3a51d90`, `deepseek-chat` T=0, ¥1.72568); M1/M2/M4/M5 passed, M3 74/94 = 78.7% < 90% so the gate stays closed and the model-side candidate-list mechanism is closed

> 本文件在**任何抽取调用之前**写下人群、v2 提示、上限、判据与后果。只测「候选生成」这一环，
> 不测检索、不测读者、不派发任何 QA 臂。判据 M1–M5 与 v1（`PREREGISTRATION-I8-MODEL-CANDIDATES.md`）
> 逐字相同；改变只有两条规则句，均来自 v1 读数的**事后诊断**，在此声明为先验改动而不是读到新数据后的调参。

---

## 0. 一句话

v1（run `51201337385`，head `49ce82b2`）题级覆盖 **75/94 = 79.8%**，M3 < 90% 门未过。19 道未覆盖题
共 44 条漏项：**37 条无词面关系**，主因二：**标注粒度**（金标逐个体/逐课程名，候选答「8 edX courses」）
与**表述面**（金标带上下文如 `paid $20 to attend`，候选只给事件名词）。本轮只改规则块中的两条：
**一条要求按题的粒度逐项列，一条要求连同提到该项的整句片段一起抄**；模型、上限、解析、度量、预算均不变。

## 1. 与 v1 的差异（唯一两处）

| 规则句 | v1 | v2 |
| --- | --- | --- |
| 词数上限 | 1–10 词 | **1–15 词**（整句片段需要） |
| 粒度 | 只写「every distinct thing that could be counted」 | 新增：**One item per entry, at the grain of the question**；点名被计数的类别（courses、trips、purchases…）时**逐个体列，绝不写「8 courses」「a few trips」** |
| 表述面 | 只写「contiguous phrase, do not paraphrase」 | 新增：**Quote the whole phrase that mentions the item, including the words around it**（保留动词、金额、时长、日期；例 `paid $20 to attend`、`drove for five hours`，而不是孤立名词） |

其余与原预登记相同，不重述：94 枚举题（LongMemEval-S cleaned，`multi-session` 非 `_abs`，
`classifyQuestionShape === 'enumeration'`）、oracle 金标会话、`deepseek-chat` T=0、`maxTokens 1024`、
`CANDIDATE_CAP = 32`、`parseCandidates` 逐条拒绝与 `overCap` 计数、`model-candidate-coverage.mjs` 的
包含判定（金标词元序列是某候选词元序列的连续子序列）与压缩列。

## 2. 判据（未过即不得开闸，与 v1 相同）

| 判据 | 阈值 | 未过的后果 |
| --- | --- | --- |
| **M1** 解析与记录 | 94/94 记录，`parseOk` **≥ 95%** | 协议不可用；修提示另立预登记，不复用本次输出 |
| **M2** 上限遵守 | `overCap` 比例 **≤ 5%** | 上限约束不成立，不开闸（即使覆盖 ≥90%） |
| **M3** 题级覆盖 | **≥ 90%**（≥ 85/94） | 门保持关闭，写负结果 |
| **M4** 候选块预算 | 候选中位 **≤ 32** 且候选块字符中位 **≤ 1,000** | 同 M2，不开闸 |
| **M5** 完成与预算 | 94/94、`failedCalls == 0`、`budgetStopped == 0`、`spentCny ≤ 5` | 文件不作数 |

M1–M5 全过 → 门打开，**允许**为 I8 第二段（裁决提示）另立预登记，不自动派发。

## 3. 可否证条款

- **M3 未过** → 门保持关闭；**本轮之后不再在「模型侧候选清单」这一机制内改提示串**（v1、v2 两轮已覆盖粒度与表述面两类失配），
  下一个候选须是不同机制；不得用本轮数据事后调上限（32→更大）或调模型重测。
- **M2 或 M4 未过**（新增两条规则可能让候选变长/变多）→ 上限或房间约束不成立，门不打开；
  负结果与原因写回第 5 节。
- **M1 或 M5 未过** → 本轮不成立，写明哪条。

## 4. 成本

同 v1 的费率表（`llms4olDeepSeekRates`），`--budget-cny 5`；prompt 上界约 1.28M token、completion
上界 94 × 1,024，预计 **¥2–3**。覆盖率测量离线（¥0）。无产品代码改动。

## 5. Result

**Run `51215315125`**（cortex 远端 `c3a51d90`，`deepseek-chat`，T=0，`maxTokens 1024`，预算 ¥5）：
94 调用、837,420 prompt + 6,355 completion token、**¥1.72568**、`failedCalls 0`、`budgetStopped 0`、`parseFailures 0`、`overCap 0`、`complete true`。
产物 `cortex/tools/i8-model-candidates-v2.json`；读数 `cortex/tools/model-candidate-coverage-v2-reading.json`。

| 判据 | 读数 | 阈值 | 结果 |
| --- | --- | --- | --- |
| **M1** parse/记录 | 94/94 = **100.0%** | ≥ 95% 且 94 记录 | 过 |
| **M2** 上限遵守 | 0/94 = **0.0%** overCap | ≤ 5% | 过 |
| **M3** 题级覆盖 | **74/94 = 78.7%**（item 级 230/269 = 85.5%） | ≥ 90% | **未过** |
| **M4** 候选块预算 | 候选中位 **4**（字符中位 **188.5**） | ≤ 32 且 ≤ 1,000 | 过 |
| **M5** 完成与预算 | 94/94、failed 0、stopped 0、¥1.72568 ≤ ¥5 | 全部成立 | 过 |

**门（M1–M5 合取）：fail → 门保持关闭。按第 3 节，模型侧候选清单机制就此关闭，不再改提示串。**

与 v1 的逐题比较（事后，不改变判决）：修好 7 题（`720133ac`、`9ee3ecd6`、`a4996e51`、`aae3761f`、`f0e564bc`、`gpt4_2f91af09`、`gpt4_731e37d7`），
新增丢 8 题（`1c549ce4`、`2ce6a0f2`、`5025383b`、`6d550036`、`b3c15d39`、`e3038f8c`、`edced276`、`gpt4_15e38248`）；
item 级覆盖 225→230（+5）而题级 75→74（−1）。新增规则把候选写成了整句（如 `I've already taken some courses on Coursera`），
`67e0d0f2` 依旧没有逐门列课名（v2 仍答 4 条整句、漏 17 项），`8e91e7d9` 仍然漏 `10 females`/`4 males`。
即：两条规则按诊断修了，但工程量级没有改变——**金标粒度与读者自由表述之间的鸿沟不是提示词能闭合的**。

**下一步（按第 3 节）**：门保持关闭，I8 第二段（裁决提示，≈¥17）不派发；下一个候选必须是不同机制，
候选清单机制不再迭代。
