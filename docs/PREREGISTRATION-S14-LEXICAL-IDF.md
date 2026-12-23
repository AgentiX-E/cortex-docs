# 预登记：`S14` 词法臂上的 `lexicalWeighting: idf`（§236.329）

**Status:** decided

> 本文件在**派发之前**写下人群、配置、判据、停止规则与预算。

## 0. 一句话

`S14` 当前读数 **85.75%**（run `43829744532`，`relevanceSignal=self-index` + `CORTEX_MEMORY_INDEX_EMBEDDING=none`，
500 题 × 4 轮），aim 是 **≥ 88.0%**。离线递送仪器（`lexical-recall`, run `44231332168`）上 `lexicalWeighting: idf`
把零召回从 21 题降到 11 题、金轮命中 +190；它随后在**注册臂（向量开）**上测过（run `44259394957`，−0.15 点，`p=0.8341`，不采纳），
但在**它本来要修的那条词法臂上从未测过**。本轮补的正是这一格：词法臂 + `idf`，一次 500×4 确认性派发。

## 1. 设计

| 字段 | 对照（归档读数） | 处理（本轮一次派发） |
| --- | --- | --- |
| `cortex_memory_relevance` | `self-index` | **相同** |
| `CORTEX_MEMORY_INDEX_EMBEDDING` | `none` | **相同**（词法臂） |
| `CORTEX_MEMORY_LEXICAL_WEIGHTING` | `flat`（注册默认） | **`idf`** |
| 其余臂字段 | 注册配置（`tools/arm-config-baseline.json`） | **相同** |
| 人群 | LongMemEval-S 500 题（`limit=0`） | **相同** |
| 重复 | 4（`ablation_runs=4`），temperature 0 | **相同** |
| 读者 / 判官 / 嵌入 | 注册 | **相同**（本臂零嵌入调用） |
| commit | run `43829744532`，head `1a1f520` | 派发时远端 `master` |

`declared departures` 由派发器自动写入：`indexEmbedding`、`lexicalWeighting`。

**关于对照的 commit 漂移（先声明）**：`43829744532` 之后代码有变更（房间表、呈现层等），所以跨 run 的配对只是**方向参考**；
**主判据是绝对准确率**（`S14` 那条行本身的口径），配对只作敏感性列，不做采纳门槛。

## 2. 判据

| # | 判据 | 阈值 | 未过后果 |
| --- | --- | --- | --- |
| **L1**（采纳） | 词法臂总体准确率 | **≥ 88.0%**（aim 达线） | `idf` 不进入任何默认；`S14` 保持 aim，词法臂轴写负结果并关闭 |
| **L2**（不伤害） | 各能力（`SS`/`MR`/`TR`/`KU`/`IE`/`ABS`）相对归档词法臂下降 | **≤ 2.0 点**（`ABS` 不得下降） | 即使 L1 过，也记为权衡而非采纳 |
| **L3**（机制） | artifact 的 `memoryArmConfig.indexEmbedding = none` 且 `lexicalWeighting = idf` | 逐字成立 | 配置未到达：读数作废（不算负结果） |
| **L4**（预算） | 实付 | **≤ 20 CNY**（投影 17.16） | 停派，记录 |

L1 过且 L2 过 → 记 `S14` 达线；默认值切换（`flat → idf`）须另立预登记并复核注册臂，**不在本轮自动改默认**。

## 3. 可否证条款

- 一次派发，不看部分产物，不因结果再派第二次「找好读数」。
- 基础设施失败（非读数）允许按同一输入重派一次并记录。
- 任一条未过即写负结果，不事后改判据。

## 4. 成本

`--budget 20`，投影 17.16 CNY（`tools/spend-projection.mjs` 按 `43829744532` 的词法臂费率）。记录实付到累计。

## 5. Result

**派发**：run `51216071431`（head `c3a51d90`，2026-12-23T01:12:57Z → 02:10:14Z，**57 分钟**，job success）。
**配置**：`memoryArmConfig` 与 `tool` 读数：`indexEmbedding=none`、`lexicalWeighting=idf`、`relevanceSignal=self-index`、
reader `deepseek-chat`、judge `deepseek-chat`（`source=reader`）；注册门：32 字段比对，30 相同，2 项已声明偏离
（`indexEmbedding: injected→none`、`lexicalWeighting: flat→idf`）。
**用量**：5,690 调用、17,666,815 prompt（缓存命中 11,832,841 = 66.98%）、1,708,028 completion；
`transportRetry`：5,810 请求、0 重试、0×429、0 超时；`unpricedCalls=0`、`truncatedCalls=0`。

| 判据 | 读数 | 阈值 | 结果 |
| --- | --- | --- | --- |
| **L1** 总体准确率（四轮掩码均值） | 1,785/2,000 = **89.25%**（逐轮 88.8 / 89.2 / 89.2 / 89.8） | ≥ 88.0% | **过** |
| **L2** 各能力相对归档词法臂（`43829744532`，85.75%） | 见下表，**`TR` −2.56 点** | 下降 ≤ 2.0 点；`ABS` 不降 | **未过** |
| **L3** 机制 | `indexEmbedding=none` 且 `lexicalWeighting=idf` | 逐字成立 | 过 |
| **L4** 实付 | **¥19.1586**（刊例价口径：cached 2.3666 + uncached 11.6679 + output 5.1241） | ≤ 20 CNY | 过 |

| 能力 | 题数 | 归档 `flat` | 本轮 `idf` | 差（点） | 判定 |
| --- | ---: | ---: | ---: | ---: | --- |
| IE | 150 | 81.33% | 90.67% | **+9.33** | 过 |
| KU | 72 | 81.94% | 84.72% | +2.78 | 过 |
| TR | 127 | 89.76% | 87.20% | **−2.56** | **未过（>2.0）** |
| MR | 121 | 84.30% | 89.67% | +5.37 | 过 |
| ABS | 30 | 100.00% | 100.00% | 0.00 | 过 |

**结论（按预登记）**：L1 过、**L2 未过** → `idf` 在词法臂上记为**权衡而非采纳**：总体 +3.50 点（IE/KU/MR 抬升，TR 被压低 2.56 点，
越过 2.0 点不伤害线）；**默认 `lexicalWeighting` 保持 `flat`**，`S14` 验收行保持 aim 85.75%，不在本轮改默认、不按同一预登记重派。
注：`benchmark-readout-summary.json` 的 `feature.accuracy=0.888` 是**第一轮**（`questions[].correct`），
验收口径的四轮重复掩码均值是 **89.25%**（`ablation.featureCorrectByRun`）；两值均 ≥ 88.0%，结论不受影响。
