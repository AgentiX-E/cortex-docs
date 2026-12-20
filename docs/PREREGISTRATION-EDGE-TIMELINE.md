# 预登记：双时态边有效性的可达性与渲染筛查（`edge_timeline=0/1`，`windows=2`，台账第 40 行）

> 状态：**decided**（2026-12-20）——本文件在两次派发之前写定；读数见 §6（F1∧F2∧F3∧F4 全过，记为「臂接线与渲染已在真实运行中证实」；台账第 40 行保持 `product (gated)`、默认 `off`）。
> 处理：`semantic-carry.yml`（`pairing=carry`、`edge_timeline=1`、`fact_timeline=0`、`capability=KU`、`windows=2`、`ablation_runs=2`、`shards=4`、`workers=8`、`model=deepseek-chat`、`budget_cny=5`）
> 对照：同 commit 同配置但 `edge_timeline=0`（配对两次派发）
> 关联：`docs/PREREGISTRATION-FACT-TIMELINE.md` / `docs/PREREGISTRATION-FACT-TIMELINE-DOSE.md`（同一吸收通道的值区间）；台账第 40 行 `bitemporal edge validity`；接线提交：cortex `1ae2035c`（`feat(memory): wire the edge timeline through the arm's five links`）。

## 1. 问题与这次为什么是筛查而不是准确率判定

台账第 40 行（`bitemporal edge validity`）是 `product (gated)`：产品里 `edgeTimeline` 可达
（`memory.ts → edge-validity.ts`，只在 `semanticCarry` 打开时渲染
`edge: <type> [from -> to] (recorded <at>)`，且只渲染主体事实被 `servedIds` 提供的边；`checkEdge`
校验世界/系统两轴，`deriveSupersedes` 从事实自身 `at` 与记录的 `recordedAt` 给边盖章，零模型调用）。
但它此前**没有任何测量臂能打开它**——`bench-memory-arm.ts` 没有选项、`bench/run-ablation.ts` 没有
散布、`semantic-carry.yml` 没有输入、`dispatch-semantic-carry.py` 没有条目。本轮把五环补上，并用本预登记
做**首次可达性与渲染证据筛查**。

为什么筛查不是准确率判定：同通道的 `factTimeline` 高剂量复测（`windows=8`、576 题/侧）实测
`reach = 41`（7.12%），净效应 +2.5 题、p=0.79，未过阈值。边区间只在同一批可达窗口里渲染，
且 `edgeTimeline` 的渲染依赖 ≤ `factTimeline` 的窗口集合；在 `windows=2`、144 题/侧下可达窗口预计
8–9 个（6.25%），即使每道可达题都被修好也只能给出 ≤9 题，无法分辨 +3 阈值。因此本轮的承诺是：
**验证新接线的开关真实到达产品、边区间真实进入交付提示、且成本可控**；准确率读数只作描述性记录，
**不据此升级或降级台账第 40 行**。

## 2. 处理与对照（同一 commit 两次派发）

| | 对照（`edge_timeline=0`） | 处理（`edge_timeline=1`） |
| --- | --- | --- |
| baseline 侧 | `semanticCarry=off` | `semanticCarry=off` |
| feature 侧 | `semanticCarry=on`，不渲染边区间 | `semanticCarry=on`，渲染边区间 |
| 其余输入 | 完全相同（`pairing=carry` → `review_pass=supersede`，`ask=verbatim-acts`，`turn_rendering=head`，`fact_timeline=0`，`capability=KU`，`windows=2`，`ablation_runs=2`，`shards=4`，`workers=8`，`budget_cny=5`，`model=deepseek-chat`，`thinking=multi-session+temporal`） |

跨派发漂移用同一派发内的 baseline 侧分离（与值区间前测同一形式）：

```text
Δ_axis  = feature(edge=1) − feature(edge=0)
Δ_drift = baseline(edge=1) − baseline(edge=0)
Δ_net   = Δ_axis − Δ_drift
```

## 3. 人群与规模

`CORTEX_CAPABILITY=KU`、`windows=2`、`limit=0`：72 个 KU 语料 × 2 窗口 = **144 题/侧/派发**，
`ablation_runs=2`、`shards=4`、`workers=8`。每派发投影 **¥2.05** 量级（与值区间前测同人群同配置，
仅多出 `edge_timeline` 这一输入；`spend-projection.mjs` 以闸门实际输出为准），两次合计约 **¥4.10**；
每次预算上限 **¥5**，整体 ≤¥10。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性 | 两次均 `complete`、merge 未拒绝、失败分片 0、144 题/侧；`memoryArmConfig.edgeTimeline` 分别为 `false`/`true`，`featureConfig.edgeTimeline` 分别为 `false`/`true` | 写失败原因与配置实证；未完成读数不作机制结论 |
| **F2** | 可达性 | 两次 merged `semanticCarry.matched` 均 **≥ 4**；记录两次数值与 `served`/`withheld`/`absorbed` | 写实测 reach；若 reach=0，判 **unreached**，按预登记不改台账、不改默认，先诊断接线或吸收 |
| **F3** | 渲染证据 | `edge=1` 相对 `edge=0`：同一 `questionId` 的 `deliveredPromptChars` 至少 1 题增加 **≥ 40 字符**（单条 `edge:` 行量级），且该题 `promptDigest` 不同；记录增加题数、Δ 中位数与四分位 | 写「开关存在但未见交付文本变化」；若 F3 失败而 F2 通过，按渲染接线缺陷诊断修复（不当作机制结论），修复后另立预登记复测 |
| **F4** | 成本 | 每次 `spentCny` ≤ **¥5**，合计 ≤ **¥10** | 写实际成本与超支原因；超支不宣称通过 |
| **F5** | 准确率（描述性） | 计算并记录 Δ_axis / Δ_drift / Δ_net、改善/回退题数、配对 McNemar `p`；**不设升级阈值、不据此改台账状态** | 若读数与方向异常（如回退 > 6 题）记录并在 `RETRACTIONS.md` 留痕 |
| **判定** | F1 ∧ F2 ∧ F3 ∧ F4 全过 → 记为「臂接线与渲染已在真实运行中证实」，台账第 40 行保持 `product (gated)`、默认 `off`，准确率判定留待有功效的剂量设计；任一不过 → 按对应项处理，台账不变（gated 10 不变） | — | 本筛查不允许把描述性准确率读数写成机制结论 |

## 5. 读数来源与复核

1. 只读两次派发的 merged 产物（`merged-evidence.json`）；不读单 shard。
2. 记录 run id、headSha、`llmUsage`、`spentCny`、`memoryArmConfig`/`featureConfig` 中的 `edgeTimeline`、`semanticCarry`、`supersession` 计数。
3. 按 `questionId` 配对 `edge=1` 与 `edge=0`：`deliveredPromptChars` 差、`promptDigest` 是否变化、正确题数差 b/c 与 McNemar 精确 `p`。
4. 回写 `04-execution-tracking-report.md`、`10-feature-verification-matrix.md`、推进计划、`07-sota-v4-review-and-plan.md` 与成本累计；本预登记 §6 记录判定与读数。

## 6. 结果（decided，2026-12-20）

**零、结论先行**：两次派发均完成、merge 未拒绝、4/4 分片成功、144 题/侧（headSha `20edebfe15ff`，cortex 提交 `1ae2035c`）：
run **`50596352737`**（`edge_timeline=0`）与 run **`50596369494`**（`edge_timeline=1`）。
按判据 **F1 ∧ F2 ∧ F3 ∧ F4 全过** → 记为「**臂接线与渲染已在真实运行中证实**」；台账第 40 行保持
`product (gated)`、默认 `off`（gated 10 不变），准确率增量留待有功效的剂量设计（不据此升级/降级）。
实际成本 **¥1.702091 + ¥1.706526 = ¥3.408618**（¥3.4086176，累计 **¥247.587281**）。

**一、判据与实测**：

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| F1 | 完整性 | 两次 complete、merge 未拒绝、0 失败分片、144 题/侧；`memoryArmConfig.edgeTimeline` 与 `featureConfig.edgeTimeline` 分别 false/true | 两次 `status=success`、merge `success`、shards 4/4 parts 4/4、`questionCount=144`（runs=2）；`memoryArmConfig.edgeTimeline` **False/True**、`featureConfig.edgeTimeline` **False/True**、`semanticCarry` 均 True、`factTimeline` 均 False | **通过** |
| F2 | 可达性 | 两次 `semanticCarry.matched` ≥ 4 | edge0 `matched=6 / served=6 / withheld=6 / absorbed=2`；edge1 `matched=10 / served=10 / withheld=10 / absorbed=4` | **通过** |
| F3 | 渲染证据 | 同 `questionId` 至少 1 题 `deliveredPromptChars` +≥40 且 `promptDigest` 不同 | 2 题：`a2f3aa27#w2` **+59**（digest `edec27c187affee0`→`9a1cd17678464bd9`，两侧 `replaced=1`、改写与证据相同，**59 = 单条 `edge: supersedes [YYYY/MM/DD -> now] (recorded YYYY/MM/DD)` 行 58 字符 + 换行**）；`89941a93#w2` **+153**（digest 变化；`replaced` 0→1，含改写行非纯边行）。另有 1 题 `6a1eabeb#w2` −82 字符（digest 变化；两侧 `replaced=1`、改写相同，但 edge1 的 `promptVariants=2` 说明其两次重复本身产出两个不同提示而 edge0 为 1，故 −82 是重复间变体差，不归因于边行） | **通过** |
| F4 | 成本 | 每次 ≤¥5、合计 ≤¥10 | edge0 **¥1.702091**、edge1 **¥1.706526**（合计 **¥3.408618**；llmUsage calls 1251/1259，prompt 5,930,519/5,931,764，hit 5,684,066/5,682,912，completion 24,124/24,080；0 重试、0 限流、0 截断） | **通过** |
| F5 | 准确率（描述性） | 记录 Δ_axis / Δ_drift / Δ_net、b/c、McNemar p；不设阈值 | feature 侧 edge0 132.5/144（0.920139）→ edge1 136.5/144（0.947917），**Δ_axis +4.0 题（+2.78pp）**；baseline 侧 133.5/144（0.927083）→ 135.0/144（0.937500），**Δ_drift +1.5 题（+1.04pp）**；**Δ_net +2.5 题（+1.74pp）**；题级多数票 edge1 vs edge0 改善 **7** / 回退 **1** / 平 136，McNemar **p=0.0703**（首重复 3 优 1 退，p=0.6250）；同派发 carry 效应 edge0 −1.0 题（1 优 3 退，p=0.6250）、edge1 +1.5 题（4 优 2 退，p=0.6875）；回退 1 ≤6 无异常，不触发 `RETRACTIONS.md` | 描述性 |

| 指标 | edge=0（run `50596352737`） | edge=1（run `50596369494`） | Δ |
| --- | ---: | ---: | ---: |
| feature 正确题数 / 144（2 重复均值） | 132.5（92.014%） | 136.5（94.792%） | +4.0 |
| baseline 正确题数 / 144（2 重复均值） | 133.5（92.708%） | 135.0（93.750%） | +1.5 |
| `semanticCarry.matched` | 6（4.17%） | 10（6.94%） | +4 |
| `supersession.replaced / attempted` | 9 / 288 | 7 / 288 | −2 |
| deliveredPromptChars 中位数 [min,max] | 22,996 [14,423, 23,983] | 22,996 [14,423, 23,983] | 仅 3 题非零（−82 / +59 / +153），中位数不变 |
| llmUsage（calls / prompt / hit / completion） | 1,251 / 5,930,519 / 5,684,066 / 24,124 | 1,259 / 5,931,764 / 5,682,912 / 24,080 | — |
| 实际成本（hit ¥0.2/M、miss ¥2/M、output ¥3/M） | ¥1.702091 | ¥1.706526 | 合计 **¥3.408618** |

**二、解读**：① 五环接线（选项→解析→配置投影→`run-ablation` 散布与预检→workflow 输入/env）在真实运行中把
`edgeTimeline` 以 False/True 送到 `memoryArmConfig` 与 `featureConfig`，merge 未拒绝。② 处理臂 reach 10 题
（6.94%）高于对照臂 6 题，`absorbed` 2→4；F3 的 `a2f3aa27#w2` +59 字符与单条 `edge:` 行长度逐字符吻合，
是边区间真实进入交付提示的直接证据；另一题 +153 混入改写行，−82 题在重复内提示变体中变化，均不影响 F3 阈值。
③ 描述性准确率 Δ_net +2.5 题、p=0.0703：方向为正但不显著，且 144 题/侧、reach ≤10 的功效不足以判定机制；
按预登记不作机制结论、不改台账第 40 行（保持 `product (gated)`、默认 `off`），也不据此追加同形低剂量派发
（同 `fact_timeline` 结论：剂量瓶颈在吸收率 `replaced 7–9 / 288` 而非开关可达性）。④ 成本 ¥3.408618，
远低于上限 ¥10。

**三、复核步骤（已执行）**：`gh run download 50596352737 -n semantic-carry-merged` 与 `50596369494`
到独立目录；按 `questionId` 配对 144 题，从 `ablation.baselineCorrectByRun` / `featureCorrectByRun` 取
两次重复向量计算均值与 McNemar；字符差由 `deliveredPromptChars` 逐题相减、digest 比对 `promptDigest`。
