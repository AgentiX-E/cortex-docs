# 预登记：I8 第一段第二轮——模型侧候选生成的项级覆盖门（§236.328）

**Status:** decided — dispatched as run `51201337385` (head `49ce82b2`, workflow `i8-model-candidates.yml`, `deepseek-chat`, temperature 0, budget ¥5, spent ¥1.68566); M1/M2/M4/M5 passed, M3 coverage 79.8% < 90% so the gate stays closed and I8 stage two was not registered or dispatched

> 本文件在**任何抽取调用之前**写下人群、候选生成器提示、上限、判据与后果。它只测「候选生成」这一环：
> 输入是金标会话（与上一轮同口径），因此不测检索、不测读者、不派发任何 QA 臂。若五条判据全过，门打开，
> 但 I8 第二段（裁决提示，≈¥17）需另立预登记且不自动派发；若任一未过，门保持关闭并记录负结果。

---

## 0. 一句话

前两个候选生成器都是**词法**的：值型抽取器 45.7%，项级确定性抽取器 41.5%，事后把切段放宽到整小句也只有
88.3% 且压缩消失（26.1 候选/turn）。本轮把候选生成换成**模型侧抽取**：`deepseek-chat` 读问题与金标会话，
产出一个**有上限**（≤32 条）的逐字候选清单，再问同一个问题——这份清单是否覆盖项名金标的全部已落地项。

## 1. 背景与上一轮读数

| 事实 | 读数 |
| --- | --- |
| 人群 | LongMemEval-S cleaned，`multi-session` 非 `_abs` 121 题经产品 `classifyQuestionShape` 切出的 **94 枚举题** |
| 项名金标（本轮沿用，不重标） | `cortex/tools/i8-item-gold.json`（run `51094769414`，`deepseek-chat` T=0，¥1.683136）：94 题、283 item、**269 条已落地**；F1–F4 全过（parse 100% / count 一致 92.6% / 逐轮落地 95.1% / 完成） |
| 确定性项级抽取器（§236.326） | 题级覆盖 **39/94 = 41.5%**、item 级 **152/269 = 56.5%**、候选中位 **1,077** 对 24 turns（**44.88×**）→ gate fail |
| 事后诊断（不是新的门尝试） | 117 条漏项中 100 条含闭类词（被切段，如 `pair of boots`、`projects I led`）；整小句候选（≤200 词）也只到 **83/94 = 88.3%** 且候选升到 26.1 个/turn——确定性抽取在「覆盖 ≥90% 且可压缩」上不可达 |
| 计划条款（`07-sota-v4-review-and-plan.md` §I8 验收②） | 候选覆盖 **≥ 90%**（离线）才允许为 I8 第二段立预登记；`§236.326` 第 7 节规定下一个候选必须换候选生成方式（例如模型侧抽取）并另立预登记 |

## 2. 人群（与上一轮相同，不重定义）

`question_type === 'multi-session'`、`question_id` 不以 `_abs` 结尾、且 `classifyQuestionShape(question) === 'enumeration'`
的全部题目（当前数据上 = 94 题），按数据集原顺序；不抽样、不过滤。**证据范围与上一轮相同**：只给
`answer_session_ids` 指向的金标会话（`[session k | date]` 块 + `role: content` 逐轮文本），是 oracle 证据口径——
本轮测的是**候选生成**，不是检索。

## 3. 候选生成器（模型侧，先固定后测量）

- **模型**：`deepseek-chat`（非 reasoning），`temperature: 0`，`maxTokens: 1024`，每道题一次调用。
- **输入（每题）**：问题原文 + 金标会话逐轮文本 + 下面的规则块。**不给金标答案**，也**不读**
  `tools/i8-item-gold.json`（金标只在本轮抽取**之后**由 `tools/model-candidate-coverage.mjs` 用于判分）。
- **输出（严格 JSON）**：`{"items": ["...", ...]}`，含义固定为「问题要求读者枚举的候选条目」：
  - count → 每一个可能被计数的**不同**条目；
  - sum → 每一个可能被相加的条目；
  - argmax（最大/最多/最佳）→ 每一个竞争候选；
  - 其余 → 问题所问的对象。
  规则明确要求「宁可多列不确定是否该计入的候选，由后续判定决定；不要列无关内容」，且每条是**从消息中逐字复制的连续短语**（1–10 词、不加括号注释、不改写）。
- **上限**：**每道题最多 32 条**（`CANDIDATE_CAP`）。规则里写明；解析器同时硬性执行：多于 32 条时保留前 32 条并置 `overCap: true`（不静默截断、不判为解析失败，让违约可计数）。金标已落地项最多的那题有 20 条，32 留有余量。
- **失败处理**：传输/服务错误按客户端既有 429/5xx 指数退避重试；重试后仍失败记 `failedCalls` 并在结果中可见；JSON 不可解析或 `items` 不是字符串数组记 `parseOk: false`，该题候选视为空集参与判分（不能覆盖任何项）。

## 4. 判据（未过即不得开闸）

| 判据 | 阈值 | 未过的后果 |
| --- | --- | --- |
| **M1** 解析与记录 | 94/94 题有记录，且 `parseOk` 比例 **≥ 95%**（≥ 90/94） | 抽取协议在该模型上不可用；修提示后另立预登记，不复用本次输出 |
| **M2** 上限遵守 | `overCap` 比例 **≤ 5%**（≤ 4/94） | 「≤32 条」的约束没有约束住模型，M4 的压缩不成立；本轮不开闸 |
| **M3** 题级覆盖 | **≥ 90%**（≥ 85/94） | 门保持关闭；按第 7 节写负结果 |
| **M4** 候选块预算 | 候选中位数 **≤ 32** 且候选块字符中位数（条目以 `", "` 连接）**≤ 1,000** | 同 M2：候选清单放不进裁决提示的房间 |
| **M5** 完成与预算 | 94/94、`failedCalls == 0`、`budgetStopped == 0`、`spentCny ≤ 5` | 文件不完整，本轮不作数（可重跑，预算另计） |

M1–M5 全过 → 门打开，进入第 7 节的后果条款（**只**意味着可以另立 I8 第二段预登记，不自动派发）。

## 5. 度量（与上一轮同一套函数）

`tools/model-candidate-coverage.mjs` 调用 `tools/item-coverage.mjs` 的 `scoreCoverage`——**同一份**包含判定与中位数算术：

1. **包含**：金标 item 的规范化词元序列（小写、按非字母数字切分、保留 `$`/`%`）作为某个候选规范化词元序列的**连续子序列**出现，即算被覆盖。
2. **题级覆盖**：该题全部**已落地**金标 item 都被覆盖，且已落地 item 数 > 0（与上一轮一致；无已落地项的题不算覆盖）。
3. **报数（必须同时报）**：`coverage`、`itemCoverage`、`medianCandidates`、`medianCandidateChars`、`medianTurns`、
   `compression`（候选中位 ÷ 金标会话轮次中位）。覆盖率单独看会被「返回一切」骗过，压缩单独看会被「什么都不返回」骗过。

## 6. 成本与范围

| 项 | 数额 |
| --- | ---: |
| 预先估算 | 94 题证据合计 3,765,892 字符；`estimateTokenUpperBound = ceil(chars/3)` → prompt 上界 ≈ 1.28M token × 2 CNY/M ≈ ¥2.56；completion 上界 94 × 1,024 × 8 CNY/M ≈ ¥0.77；合计上界 ≈ **¥3.33** |
| 预算守卫 | `--budget-cny 5`，每次调用前以 `canAffordCall` 计价；预计实际支出 **¥2–3** |
| 覆盖率测量（离线） | ¥0（`node tools/model-candidate-coverage.mjs`） |
| 产品代码改动 | 无（仪器侧新增一个抽取工具、一个覆盖工具与一个 dispatch-only 工作流） |
| 新准确率读数 | 无（不派发任何 QA 臂） |
| 产品侧单价含义（记录，不承诺） | 同费率下，一次窗口（24k–48k 字符）的模型侧抽取 ≈ **¥0.016–0.032/题**；这是 I8 第二段裁决提示若要接线时必须计入的单价 |

**派发**：`cortex` 仓库 `.github/workflows/i8-model-candidates.yml`（dispatch-only），产物经 artifact 取回后以
`tools/model-candidate-coverage-reading.json` 提交入库，读数随结果写回本文件第 8 节。

## 7. 可否证条款

- M1 或 M5 未过 → **本轮不成立**（协议或完成度问题），写明是哪条，不宣布门打开或关闭；修复后另立预登记。
- M2 或 M4 未过 → 上限/预算约束不成立：即使覆盖 ≥90% 也**不开闸**，因为候选清单放不进裁决提示的房间。
- M3 未过（覆盖 < 90%）→ **门保持关闭**：I8 第二段不派发；**不得**用本轮数据事后调提示词、调上限（32→更大）或调模型重测——那是在同一份金标上调参，等于没有门。下一个候选必须是不同的机制，且其动机须与本次读数无关。
- M1–M5 全过 → 门打开，**但 I8 第二段（裁决提示，≈¥17）仍需另立预登记**（F1–F5、预算与判据与 §I8 一致）；在它被写下并派发之前不花那 ¥17。

## 8. Result

**Run `51201337385`**（cortex 远端 `49ce82b2`，工作流 `.github/workflows/i8-model-candidates.yml`，`deepseek-chat`，temperature 0，
`maxTokens 1024`，预算 ¥5）：94 调用、826,798 prompt + 4,008 completion token、**¥1.68566**、`failedCalls 0`、`budgetStopped 0`、
`parseFailures 0`、`overCap 0`、`complete true`。产物 `cortex/tools/i8-model-candidates.json`（`runId 51201337385`，94 题、440 条候选）；
读数 `cortex/tools/model-candidate-coverage-reading.json`。

| 判据 | 读数 | 阈值 | 结果 |
| --- | --- | --- | --- |
| **M1** parse/记录 | 94/94 = **100.0%** | ≥ 95% 且 94 记录 | 过 |
| **M2** 上限遵守 | 0/94 = **0.0%** overCap | ≤ 5% | 过 |
| **M3** 题级覆盖 | **75/94 = 79.8%**（item 级 225/269 = 83.6%） | ≥ 90% | **未过** |
| **M4** 候选块预算 | 候选中位 **4**（字符中位 **122.5**） | ≤ 32 且 ≤ 1,000 | 过 |
| **M5** 完成与预算 | 94/94、failed 0、stopped 0、¥1.68566 ≤ ¥5 | 全部成立 | 过 |

压缩：候选中位 4 对金标会话中位 24 turns（**0.17×/轮**）。**门（M1–M5 合取）：fail → 门保持关闭，I8 第二段（裁决提示，≈¥17）不派发、不立新预登记。**

**派发前修掉的一处工作流 BUG**：第一次派发 run `51200872958` 在「下载语料」步骤失败、**¥0**（未进入抽取）。原因：`sha256sum --check`
在仓库根目录读相对路径 `longmemeval_s_cleaned.json`，而文件下载在 `data/` 目录下；run `51094769414` 的 `expected_sha` 输入为空，这一检查分支
从未被执行，所以缺陷一直在两个 I8 工作流里。修复：校验放进 `(cd "${{ github.workspace }}/data" && …)`（`i8-item-gold.yml` 与
`i8-model-candidates.yml` 同修，commit `830ea242`→远端 `49ce82b2`），并由 `test_both_i8_workflows_check_the_expected_sha_where_the_file_was_written`
钉住。

**事后诊断（不是新的门尝试，不改变判决）**：19 道未覆盖题、44 条漏项（`count` 6 / `sum` 8 / `other` 5；10/19 题只漏 1 条）。
按漏项形状分：6 条是「候选是金标短语的更短核心」（如候选 `5-piece Pearl Export` 对金标 `5-piece Pearl Export drum set`）、
1 条词元 Jaccard ≥ 0.5（候选 `new silver necklace with a small pendant` 对金标 `silver necklace with pendant`）、**37 条无词面关系**。
两类主因：

1. **标注粒度**：`67e0d0f2` 一题 20 条金标 item 是逐门课程名，抽取器答 `8 edX courses` / `12 courses on Coursera`（该题 1 题漏 19 条）——
   金标把「被计数的每一个」写成个体名，候选写成「N 门课」。
2. **表述面**：金标 item 常带上下文修饰或数量（`drove for five hours`、`paid $20 to attend`、`$250 through sponsors`），抽取器给出的
   是事件名或更短短语（`five hours to get there`、workshop 名称）。

**按第 7 节**：M3 未过 → 门保持关闭；**不**用本轮数据事后改提示词、改上限（32→更大）或改模型重测。候选生成的失败点已从「词法」
（41.5%）移到「表述/粒度与金标逐字包含的失配」（79.8%），但 90% 的硬门未过，I8 第二段继续不派发。下一个候选必须是不同的机制，
且其动机须与本读数无关。
