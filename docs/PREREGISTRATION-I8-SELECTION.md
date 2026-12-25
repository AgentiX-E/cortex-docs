# 预登记：I8 第一段第四轮——模型侧从并集候选清单中选择（§236.362）

**Status:** pending

> 本文件在**任何选择调用之前**写下人群、输入、提示、判据与后果。只测「候选选择」这一环，
> 不测检索、不测读者、不派发任何 QA 臂。判据 S1–S5 与 v1/v2（`PREREGISTRATION-I8-MODEL-CANDIDATES*.md`）
> 逐字同形（同一个 32 上限、同一个包含判定、同一个预算）。

## 0. 一句话

并集读数（`cortex/docs/MEASURE-I8-UNION-GATE.md`）首次把覆盖门抬过 90%（**85/94 = 90.4%**，item 91.8%），
但候选中位 **1,082.5 条 / 19,384 chars** 是预算的 34× / 19× —— 并集不是选择规则。上一轮把它写成
「下一步要的是**会选择的生成器**」。本轮把「选择」交给读者：**在并集候选清单上，模型（deepseek-chat）
为每题挑 ≤32 条，看题级覆盖是否仍 ≥ 90%、预算是否落回 ≤32 条 / ≤1,000 字符。**

## 1. 既有读数（都不是本轮结果）

| 读数 | 值 | 出处 |
| --- | --- | --- |
| 确定性抽取 | 39/94 = 41.5%，中位 1,077 条 / 19,289 chars | `tools/item-coverage-reading.json` |
| 模型侧 v2 | 74/94 = 78.7%，中位 4 条 / 188.5 chars | run `51215315125` |
| 并集（确定性 ++ 模型 v2） | **85/94 = 90.4%**，item 247/269 = 91.8%，中位 1,082.5 条 / 19,384.5 chars | `tools/i8-union-coverage.json` |
| 门票 | 覆盖 ≥ 90% **且** 候选中位 ≤ 32 **且** 字符中位 ≤ 1,000 | `UNION_GATE` / `MODEL_GATE` |

## 2. 设计

| 字段 | 值 |
| --- | --- |
| 人群 | 94 枚举题（LongMemEval-S cleaned，`multi-session` 非 `_abs`，`classifyQuestionShape === 'enumeration'`） |
| 输入清单 | 并集按值去重（保序）：确定性 `itemCandidatesByQuestion` ++ 模型 v2 `items`；候选数 min 431 / median **1,082** / max 2,479 |
| 提示 | `buildSelectionPrompt`：题面 + 候选清单（`", "` 连接）+ `SELECTION_RULES`；模型**看不到**金标答案与金标项 |
| 模型 / 参数 | `deepseek-chat`，T=0，`maxTokens 1024`，上限 32（`CANDIDATE_CAP`，解析层强制并计 `overCap`） |
| 工具 / 工作流 | `tools/i8-model-candidates.mjs --mode select`（新增分支） / `i8-model-candidates.yml` 的 `mode=select` 输入 |
| 产物 | `i8-model-candidates.json`（run artifact）→ 入库 `cortex/tools/i8-select-candidates.json` |

## 3. 判据（未过即不得开闸）

| 判据 | 阈值 | 未过的后果 |
| --- | --- | --- |
| **S1** 解析与记录 | 94/94 记录，`parseOk` **≥ 95%** | 协议不可用 |
| **S2** 上限遵守 | `overCap` 比例 **≤ 5%** | 上限约束不成立 |
| **S3** 题级覆盖 | **≥ 90%**（≥ 85/94） | 门保持关闭，写负结果 |
| **S4** 候选块预算 | 候选中位 **≤ 32** 且候选块字符中位 **≤ 1,000** | 不开闸 |
| **S5** 完成与预算 | `complete`、`failedCalls == 0`、`budgetStopped == 0`、`spentCny ≤ 5` | 文件不作数 |

S1–S5 全过 → I8 第一段候选门打开，**允许**为 I8 第二段（裁决提示）另立预登记，不自动派发。

**可否证条款**：
- **S3 未过** → 候选清单这条路（确定性 / 模型 v2 / 并集 / 模型选择）判定为已穷尽，不再在同一族里改提示串；
  写负结果。
- **S3 过而 S4 未过** → 覆盖与预算仍不能同时成立，门保持关闭。
- **S1/S2 未过** → 本轮不成立，写明哪条。

## 4. 成本

DeepSeek 费率表（`llms4olDeepSeekRates`），`--budget-cny 5`。prompt 上界：94 × 约 19.4k 字符 ≈ 520k token
（≈ ¥1.04 不缓存价）；completion 上界 94 × 1,024。预计 **¥1–3**。覆盖率测量离线（¥0）。无产品代码改动。

## 5. 读数记录（派发后回填）

待派发。
