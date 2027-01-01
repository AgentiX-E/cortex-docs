# 预登记：注册臂 `S1` 在今日 master 上的复现确认（第 241 轮）

**Status:** decided — 派发前写于第 241 轮（2026-12-31），读数已回填于第 242 轮（2026-12-31）。单次确认派发，无臂变量，无采纳判据。

## 0. 一句话

已发布的 `S1` **94.55%**、`C1` **5,947**、`MR` **89.05%** 产生于 run `51833999963`（2026-12-25，
cortex `bf9a48fc`）；其后第 169–240 轮共 72 轮产品改动触及 `cortex-memory` / `cortex-core` /
`cortex-eval` 的装配、观测、巩固与接入面，但**没有任何一次运行在今日 master 上重新测量过注册臂**。
一个不能在出货树上复现的已发布点估计不是基线。本登记派发**一次**注册配置的确认 run（无任何臂变量、
无判官 pin、无偏离声明），只为回答两个问题：**（a）今日 master 的 500×4 读数是否仍在非劣界内
（≥ 93.55%）；（b）机制身份是否仍成立（`memoryArmConfig` 等于注册基线、声明偏离为空、审计通过）。**

## 1. 既有证据（都不是本轮结果）

| 事实 | 读数 | 出处 |
| --- | --- | --- |
| 注册基线 | 三路由 thinking（`multi-session+temporal+knowledge-update`）、`multi-session` 35,000 / 其余 24,000、`resolution=layered`、`relevanceSignal=self-index`、`relevanceTopK=256`、`promptContract=evidence-blocks-compact`、`ask=verbatim-acts`、`lexicalWeighting=flat`、`lexicalAnalysis=none`、`l2Summaries=off`、`judge.source=reader`：`S1` **94.55%**（1,891/2,000）、`KU` 97.92%、`MR` **89.05%**、`TR` 94.88%、`IE` 96.00%、`ABS` 100.00%、`C1` **5,947** | run `51833999963`（head `bf9a48fc`，2026-12-25）；`evidence/longmemeval/categories.json`、`cost.json`；§13.387 |
| 最近一次合法处理 run | `Z4B`（`l2Summaries=model`）`51877707958`：pooled 94.60%（+1），`MR` 90.50%，`C1` 6,976；**未采纳**，产品默认保持 `off` | `evidence/z4b-lazy-l2/run-51877707958.treatment-report.md` |
| 基线之后的仓库状态 | `51833999963` 之后 `cortex` 自 `bf9a48fc` 推进到 `e144da4b`（第 169–240 轮：ingestion、playground、观测、SHACL 1.2、巩固调度等） | `git log --oneline bf9a48fc..e144da4b` |
| 非劣界 | `Z4B-c` 用过的 **93.55%**（= 94.55% − 1.0 点） | `PREREGISTRATION-Z4B-LAZY-L2.md` §4 |
| 无在飞运行 | `benchmark-cortex-memory.yml` 最近三 run 均 completed（`51877707958` / `51833999963` / `51833246921`） | 本轮派发前查询 |

## 2. 本轮臂与配对（派发前写死）

| 项 | 本轮单 run（确认） |
| --- | --- |
| 工作流 | `benchmark-cortex-memory.yml`（`tools/dispatch-cortex-memory-ab.py --budget 25`） |
| 头 | 派发时 cortex master head（本轮 `e144da4b`）；派发脚本的 staleness 拒绝保证远端树 = 本地树 |
| 臂变量 | **无**：`CORTEX_MEMORY_L2_SUMMARIES` / `JUDGE` / `RESOLUTION` / `SUPERSEDED` / `READER_SEARCH` / `SESSION_CLOCK` / `REPLY_REPAIR` / `LEXICAL_*` / `INDEX_EMBEDDING` / `CONFLICTS` / `ORACLE` / `THRESHOLD` / `CONFIDENCE` 全部由派发器复位为注册值 |
| 声明偏离 | **空**（`CORTEX_DECLARED_DEPARTURES` 写为空） |
| 人群 | 500 题 × 4 轮（`limit=0`、`ablation_runs=4`、`capability=all`） |
| 读者 / 判官 | `deepseek-chat` / 判官跟随读者（`judge.source=reader`，不 pin） |
| 预算 | `--budget 25`（派发脚本投影须 ≤ 25；实际 published 预期 ≈ ¥10–13，与 `51833999963` 同量级） |

## 3. 判据（读数前冻结）

| # | 判据 | 门槛 | 未过后果 |
| --- | --- | --- | --- |
| C1-b 合法性 | run `conclusion=success`；产物审计 `budget` 通过；`declaredDepartures` 为空数组 | 成立 | 确认无效，不读数字 |
| C2-b 配置身份 | `memoryArmConfig` 展平后与 `tools/arm-config-baseline.json` 的注册臂一致（允许随动计数 `selfIndex.*` 一类） | 一致 | 确认无效，先查变量漂移 |
| C3-b 非劣 | pooled 准确率 **≥ 93.55%** | 成立 | **回归警报**：第 169–240 轮中有改动改变了已发布读数，下一轮按 §2 产物二分定位，不得继续当作"位置不变" |
| C4-b 读数回填 | 记录 pooled、分能力（`KU`/`MR`/`TR`/`IE`/`ABS`）、`C1`、published 账单；对 94.55% 的差按题级描述性报告（非采纳判据） | 完成 | — |

## 4. 不作为什么

- **不是实验、不是采纳判据**：不改产品默认，不因一次抽样高于 94.55% 就宣称新位置；
- **不是重派旧轴**：无臂变量，不触碰任何已关轴（`supersede`/`anchor-window`/`session-text`/
  `readerSearch`/`idf`/`room`/rerank/`L2`）；
- **只派发一次**：不因读数不如预期重跑；若 C3-b 未过，按 C1 代码回归处理而不是"再抽一次"。

## 5. 派发命令

```
python3 tools/dispatch-cortex-memory-ab.py --budget 25
```

（不设 `CORTEX_JUDGE_MODEL`、不设任何臂环境变量；由派发器把全部仓库变量复位为注册值并写空偏向声明。）

## 6. 结果（run `52992665808`，2026-12-31）

| 判据 | 结果 | 证据 |
| --- | --- | --- |
| C1-b 合法性 | **成立**：run `conclusion=success`（2026-12-31T19:03:00Z，3h21m），全部 22+ 步骤 success（含 `Audit the artifact against itself`、`Report what the provider said this run cost`、`Read the artifact against the registration`），`declaredDepartures` 为空数组，`admission.json` pacing 无 429（`refusals 0` / `served 17094`） | run `52992665808`；artifact `18353750673` / `18353052146` |
| C2-b 配置身份 | **一致**：`memoryArmConfig` 与 `tools/arm-config-baseline.json` 逐字段一致，唯一差异是预登记允许的 `judge.source: pinned → reader`（判官跟随读者）及随动计数 `selfIndex` census（embedCalls 9864→9908、memoHits 235558→233880、turns 742080） | `benchmark-cortex-memory-ablation-report.json` |
| C3-b 非劣 | **通过**：feature pooled **94.80%**（1,896/2,000）≥ 93.55%，较已发布 `S1` 94.55% **+0.25pp** | `benchmark-readout-summary.json` |
| C4-b 读数回填 | **完成**（见下） | 本节与 §236.441 / §139 |

**读数（feature 侧，500 题 × 4 轮，head `e144da4b`）**：

- pooled 逐轮 **476 / 473 / 472 / 475** = **95.20% / 94.60% / 94.40% / 95.00%**；4 轮均值 **94.80%**（1,896/2,000），min 94.40 / max 95.20 / median 94.80；95% Wilson CI **[92.96%, 96.75%]**。
- 首轮（`accuracyEstimator` first-repetition）分能力：`IE` 95.33%（143/150）、`MR` **90.91%**（110/121）、`KU` 98.61%（71/72）、`TR` 96.06%（122/127）、`ABS` 100%（30/30）。
- 4 轮均值分能力：`IE` 143.25/150、`MR` 108.75/121（**89.88%**）、`KU` 70.75/72（98.26%）、`TR` 121.25/127、`ABS` 30/30。
- `abstentionRate` 6.00%（llm 120/2000）；bare-decline retry 24 咨询 → 24 回答（100%）。
- 对照 `reference-pipeline` 均值 45.30%；delta **+49.50pp**；McNemar p = 2.057e-68（discordant 5 对 254）。
- `C1` = `usageBySide.feature.promptTokens` 11,896,176 ÷ 2,000 = **5,948.09 tokens/题/轮**（与发布 5,947 持平，−0.0%）；feature calls 2024、completionTokens 1,605,750、cacheHitPromptTokens 11,434,078。
- 全 run `llmUsage`：calls 5,791、promptTokens 15,019,685、completionTokens 1,691,341、cacheHitPromptTokens 13,832,676。

**成本（刊例 `(hit·0.2 + (prompt−hit)·2 + completion·3)/1e6`）**：feature 侧 ¥8.028262 + baseline 侧 ¥1.778438 + 判官 ¥0.407877 = 全 run **¥10.214576**（`--budget 25` 内，投影 ¥13.23）；累计 guard 1,090.109243 + 10.214576 = **¥1,100.323819**。
