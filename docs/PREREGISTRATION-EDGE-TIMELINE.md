# 预登记：双时态边有效性的可达性与渲染筛查（`edge_timeline=0/1`，`windows=2`，台账第 40 行）

> 状态：**pending**——本文件在两次派发之前写定；读数写入 §6 后状态改为 `decided`。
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

## 6. 结果（待派发）
