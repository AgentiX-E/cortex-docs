# 预登记：`evidence-blocks-compact` 的全量 500 × 4 采纳复核（§236.362）

**Status:** pending

> 本文件在**派发之前**写下人群、配置、判据、停止规则与预算。只测一个变量：
> `cortex_memory_prompt_contract` 从注册值 `evidence-blocks-unsourced` 变为 `evidence-blocks-compact`，
> 其余臂字段逐字相同、同一 commit、全量 LongMemEval-S 500 题 × 4 轮。本文件是
> `PREREGISTRATION-COMPACT-RENDERING-RETEST.md` §4 承诺的「采纳另立的预登记」；它决定该合约是否成为
> 注册默认值，并决定被它移动的 5 份证据文件怎么重读。

## 0. 一句话

第 161 轮在当代 `MR`（89.88% 水位，121 × 4）上复测了 `evidence-blocks-compact`：正确题 **−0.25 题**（噪声内）、
prompt token **−14.22%** —— 成本杠杆成立（`C1`、`C2` pass，`C3` 未过）。但那只是 121 题的 `MR` 一条路由；
全量 500 × 4 的节省要小得多（其余五条路由的标签字符份额只有 2.8–3.1%），且采纳要把注册臂整体换到新合约。
本轮问全量：**在 500 × 4 上，这份合约是否仍无损、省多少、五条能力门是否全过？**

## 1. 既有读数（都不是本轮结果）

| 事实 | 读数 | 出处 |
| --- | --- | --- |
| `MR` 同代码代双臂（121 × 4） | pooled 89.88% → 89.67%（**−0.25 题**）；prompt token **−14.22%**；送达轮次 194.3 → 214.4（+10.3%） | 对照 `51745679962` / 处理 `51751496834`，`evidence/longmemeval/compact-rendering-retest.json` |
| 注册臂全量 | **93.05%** @ **7,326.2** prompt token/题/轮 | run `48098500569`（head `779b207c`），`evidence/longmemeval/{categories,cost}.json` |
| 标签字符份额（送达块） | `MR` 10.51%、`TR` 10.69%、`IE` 3.11%、`KU` 2.81%、`ABS` 2.87%；加权（500 题）≈ **6.8%** 字符 | `cortex/docs/AUDIT-EVIDENCE-DENSITY.md`、`token-basis.json` |
| 全量节省预测 | 按 `MR` 的 字符→token 放大（14.22 / 11.47 = 1.24×）外推 ≈ **−8%**（≈ 6,740 token/题）；§17.3 的保守估计是 6,900–7,030 | `cortex/docs/COST-AND-ACCURACY.md` §17.3 |

## 2. 设计

| 字段 | 对照 | 处理 |
| --- | --- | --- |
| `cortex_memory_prompt_contract` | **`evidence-blocks-unsourced`**（注册值） | **`evidence-blocks-compact`** |
| 其余臂字段 | `tools/arm-config-baseline.json` 逐字（`ask=verbatim-acts`、`relevance=self-index`、`rerank=none`、`thinking=multi-session+temporal`、房间表 48,460/24,000×5…） | 逐字相同 |
| 人群 | LongMemEval-S **500 题** × **4 轮**（`capability=all`、`limit=0`、`ablation_runs=4`） | 同 |
| commit / head | 派发时远端 `master` | **同一 commit**（`--pair-with` 强制） |
| 读者 / 判官 | `deepseek-chat` / `deepseek-chat`（同注册臂，temperature 0） | 同 |

`declared departures`：处理臂自动写入 `promptContract`；对照臂零偏离（注册配置的复现）。
两臂顺序派发（`--pair-with` 要求对照 run 已完成），每臂约 65–75 分钟。

## 3. 判据

读法：题级多数票（500 题，4 轮多数）与逐轮 pooled 都报；成本读 `promptTokens`（feature 侧）除题数除轮数。

| # | 判据 | 阈值 | 判定 |
| --- | --- | --- | --- |
| **F1**（非劣） | 处理臂整体准确率 − 对照臂整体准确率（多数票，500 题） | **≥ −1.0 个百分点**（至多丢 5 题） | 过：无损；不过：否决，保留注册值 |
| **F2**（成本） | 处理臂 `promptTokens/题/轮` ÷ 对照臂同量 | **≤ 0.95**（至少省 5%） | 与 F1 双过才采纳 |
| **F3**（机制） | 两臂同 head、500 题 × 4 轮、artifact `promptContract` 正是两个值、两臂 `promptDigest` 不同、处理臂送达轮次均值高于对照 | 逐字成立 | 任一不成立：读数作废（不算负结果） |
| **F4**（预算） | 每臂实付 | **≤ 20 CNY**（两臂合计 ≤ 40 CNY） | 触顶即停 |
| **F5**（能力门） | 处理臂五条能力门：`S1` ≥ 91.0、`S2` ≥ 85.0、`S3` ≥ 85.0、`S4` ≥ 94.0、`S5` ≥ 80.0 | 全过 | 任一门不过：否决 |

**采纳规则（F1–F5 全过才执行）**：

1. `tools/arm-config-baseline.json` 的 `dispatch.cortex_memory_prompt_contract` 改为 `evidence-blocks-compact`，
   `commit`/`runId`/指纹重读为处理臂（对照臂保留为配对控制）。
2. 被 `48098500569` 锁定的 5 份证据（`categories.json`、`cost.json`、`evidence-budget.json`、
   `extraction-ie.json`、`provider-portability.json`）改指新阅读臂并重读，`acceptance-check` 不得有 gate 转红。
3. `S1` 的读数换成处理臂的整体准确率；`C1` 的读数换成处理臂的 token/题/轮。

**否证条款**：F1 或 F5 未过 → 不采纳，`evidence-blocks-compact` 全量否决，不再复测；F1/F5 过而 F2 未过 →
不改默认，记为「全量成本杠杆不成立」；两臂各一次派发，不看部分产物，不因结果再派第三次。

## 4. 成本与派发

- 对照臂：`python3 tools/dispatch-cortex-memory-ab.py --budget 20`（默认值即注册配置）。
- 处理臂：`python3 tools/dispatch-cortex-memory-ab.py --set cortex_memory_prompt_contract=evidence-blocks-compact --budget 20 --pair-with <对照 run id>`。
- 预估每臂 **¥14–19**（注册臂全量实付 ¥17.97，含双侧与判官）；两臂硬上限 **¥40**。
- 离线复核 0 CNY（`tools/arm-reading-ledger.py`、`tools/scoped-spend.mjs`）。

## 5. Result

待派发。
