# 预登记：双时态时间轴的高剂量复测（`fact_timeline=0/1`，`windows=8`，`S18-R`）

> 状态：**decided**——两次派发完成（run `50568861276` / `50568878649`，headSha `cf6a9c3e`）；F1（Δ_net +2.5 < +3）与 F2（p=0.79）未过，按预登记保持 `product (gated)`、默认 `off`。
> 处理：`semantic-carry.yml`（`pairing=carry`、`fact_timeline=1`、`capability=KU`、`windows=8`、`ablation_runs=2`、`shards=16`、`workers=8`、`model=deepseek-chat`、`budget_cny=15`）
> 对照：同 commit 同配置但 `fact_timeline=0`（配对两次派发）
> 前测：`docs/PREREGISTRATION-FACT-TIMELINE.md`（run `44680588835` vs `44680735798`，`windows=2`，144 题/派发）：`Δ_net = −0.5 题`、p=1.00，但 `reach` 仅 8–9 个窗口（**剂量 6.25%**），§8.3 已登记“先把剂量做上去，否则同样的 4.10 CNY 只会再得到一次 p=1.0”。

## 1. 问题与这次为什么不同

台账第 19 行 `bitemporal timeline` 是 `product (gated)`：产品里 `factTimeline` 可达（`memory.ts → timeline.ts`，只在 `semanticCarry` 打开时渲染 `timeline: <value> [from -> now]`），但前测在 144 题/派的剂量下未检出净增量。前测的免责声明是**剂量**而非机制无效：`reviewPass=supersede` 的吸收只发生在 `knowledge-update` 路由，`reach` 窗口 8–9/144 = 6.25%；在这个份额上，即使每道可达题都修好也只能给出 +8–9 题，无法以 2 次重复分辨 +3。

本轮按要求做**高剂量复测**：保持同一机制与同一对照结构（`pairing=carry`；一侧 `semanticCarry=off`，一侧 `semanticCarry=on` + 日期渲染），把 `windows` 从 2 提到 **8**，使每题/每语料在 8 个窗口上被问，预期 `reach` 达到 4×（约 **32–36 个窗口**，23–25% 剂量），并把总量目标保持在预登记阈值可检验的范围。

## 2. 处理与对照（同一 commit 两次派发）

| | 对照（`fact_timeline=0`） | 处理（`fact_timeline=1`） |
| --- | --- | --- |
| baseline 侧 | `semanticCarry=off` | `semanticCarry=off` |
| feature 侧 | `semanticCarry=on`，不渲染日期区间 | `semanticCarry=on`，渲染日期区间 |
| 其余输入 | 完全相同（`pairing=carry` → `review_pass=supersede`，`ask=verbatim-acts`，`turn_rendering=head`，`capability=KU`，`windows=8`，`ablation_runs=2`，`shards=16`，`workers=8`，`budget_cny=15`） |

跨派发漂移用同一派发内的 baseline 侧分离：

```text
Δ_axis  = feature(tl=1) − feature(tl=0)      # 处理效应（含窗口构成变化）
Δ_drift = baseline(tl=1) − baseline(tl=0)    # 对照臂不含日期渲染，其差只能是漂移
Δ_net   = Δ_axis − Δ_drift                    # 校正后的净效应
```

## 3. 人群与规模

`CORTEX_CAPABILITY=KU`、`windows=8`、`limit=0`：72 个 KU 语料 × 8 窗口 = **576 题/侧/派发**，`ablation_runs=2`、`shards=16`、`workers=8`。每派发投影 **¥8.22**（`spend-projection.mjs`：input cached 15.06M / uncached 0.62M / output 1.32M；cache hit 96%，DeepSeek 2026-11-09 价），两次合计 **¥16.44**；每次预算上限 **¥15**（预计 8.22，留 82% 余量）。整体控制在 ≤¥30。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 净修复题数 `Δ_net = Δ_axis − Δ_drift`（merged 产物，题级配对） | **≥ +3** | 记录 Δ_axis / Δ_drift / Δ_net 与符号；机制留在 `product (gated)`、默认 `off`，理由记为“高剂量下未检出增量” |
| **F2** | 配对 McNemar `p`（merged 产物，题级配对，双侧） | **< 0.05** | 同 F1；若 `Δ_net ≥3` 且 `p ≥0.05` 写“点估计为正、不显著” |
| **F3** | 回退题数（处理对、对照错 → 反向） | **≤ 6** | 与旧 `F3` 同尺度；超过则机制默认 `off` 并写负结果 |
| **F4** | 漂移可分离性 `\|Δ_drift\|` | **≤ 12**（576 题的约 2.1pp，与前测 3/144 同比例） | 超过则判 **indeterminate**，不发布净效应，只发布两条原始读数 |
| **F5** | 剂量门（reach） | merged `reach` 匹配窗口 **≥ 24**；并记录 `deliveredChars` 中位数与四分位 | 若 reach <24，判 **underdosed（不判定机制）**，按预登记不升级、不改默认，并写清实测剂量 |
| **F6** | 运行完整性与成本 | 两次均 `complete`、merge 未拒绝、失败调用 0；每次 `spentCny` ≤ ¥15，总 ≤ ¥30 | 写失败原因；未完成读数不宣称达标 |
| **判定** | F1 ∧ F2 ∧ F3 ∧ F4 ∧ F5 ∧ F6 全过 → 第 19 行 `product (gated)` → `product`（gated 10→9），**默认仍 `off`**；任一不过 → 保持 `product (gated)`、默认 `off`，在台账/`RETRACTIONS.md` 记读数 | — | 不允许只按 F1 判定；默认不因通过改成 `on`（把默认翻开需另一次独立确认） |

## 5. 读数来源与复核

1. 只读 merged 产物（`merged-evidence.json` / 合并报告）与合并步骤的 `reach` 行；不读单 shard（单 shard 题数不等于人群，标准误会放大）。
2. 检查 `merged.parts[].bitstringsFrom` 不含单重复重建；若 merge 拒绝则不读任何数、先修 merge。
3. 记录两派发的 run id、headSha、tokens 与 `spentCny`；逐项算 Δ_axis / Δ_drift / Δ_net、b/c（改善/回退）、McNemar p、reach、`deliveredChars` 分位。
4. 同步更新 `04-execution-tracking-report.md`、功能矩阵、推进计划 §8.1/§8.2、`07-sota-v4-review-and-plan.md` 注记与成本累计；若通过再更新 `docs/PRODUCT-CAPABILITY-LEDGER.md` 第 19 行（gated 10→9）与台账记录。

## 6. 派发记录（追加）

- 2026-12-19：首次派发 `fact_timeline=0`（run `50568310813`）与 `fact_timeline=1`（run `50568333476`，headSha `ed92c3dd`）均在全部 16 个 shard 的 `Check the dispatch against the spend gate` 步骤失败，日志 `REFUSED: this baseline bills layered, raw and the projection names none`。原因：`semantic-carry.yml` 的闸门调用未向 `tools/spend-projection.mjs` 传 `--rendering`（scoped capability 计价必须命名渲染档：`carry` 配对 → `raw`）。两次运行**未计费、未产生读数**，不改变预登记判据；修复工作流并补测试后按同一配置重新派发，读数以重新派发的 merged 产物为准。

## 7. 结果（decided，run `50568861276` / `50568878649`，headSha `cf6a9c3e`；F1/F2 未过，机制保持 gated）

**判定先行**：两次派发均完成（`success`，merged 16 shard 无拒绝）。读数：**Δ_net = +2.5 题**（Δ_axis = +2.0，Δ_drift = −0.5）——方向为正但 **< +3 阈值**，配对 McNemar p = **0.7905**（≥ 0.05）；**F1、F2 未过**。按预登记处置：台账第 19 行保持 `product (gated)`、默认 `off`，gated 10→10 不变，在台账与 `RETRACTIONS.md` 记读数。

**一、派发与完整性（F6）**：`semantic-carry.yml`（`pairing=carry`、`review_pass=supersede`、`capability=KU`、`windows=8`、`ablation_runs=2`、`shards=16`、`workers=8`、`model=deepseek-chat`、`budget_cny=15`）。
- `fact_timeline=0`：run **`50568861276`**，576 题 / 2 重复，`llmUsage`：calls 4,745、prompt 23,672,926（cache hit 22,355,339）＋completion 93,869，`truncatedCalls=0`、`unpricedCalls=0` → 实际成本 **¥7.387848**。
- `fact_timeline=1`：run **`50568878649`**，calls 4,770、prompt 23,683,755（cache hit 22,739,665）＋completion 94,290，`truncatedCalls=0`、`unpricedCalls=0` → 实际成本 **¥6.718983**。
- 两次合计 **¥14.106831**（每次 ≤¥15，总 ≤¥30）；merge 全绿、缺失/未判计数 0。

**二、读数（merged 产物，题级配对；每题为 2 次重复的均值）**：

| 指标 | `fact_timeline=0` | `fact_timeline=1` | Δ |
| --- | ---: | ---: | ---: |
| feature 侧正确题数（576 题） | 537.0（93.229%） | 539.0（93.576%） | **+2.0** |
| baseline 侧正确题数（对照臂，无日期渲染） | 533.5（92.622%） | 533.0（92.535%） | **−0.5** |
| carry 效应（feature−baseline，同派发） | +3.5 题（9 优 4 退，p=0.2668） | +6.0 题（10 优 3 退，p=0.0923） | +2.5 |
| reach（`semanticCarry.matched`） | 41 / 576（7.12%） | 41 / 576（7.12%） | 0 |
| deliveredPromptChars 中位数 [Q1, Q3] | 23,000 [22,440, 23,498] | 23,002 [22,440, 23,498] | +2 |
| 成本 | ¥7.387848 | ¥6.718983 | 合计 ¥14.106831 |

```text
Δ_axis  = 539.0 − 537.0        = +2.0 题
Δ_drift = 533.0 − 533.5        = −0.5 题   （对照臂不含日期，只可能是漂移）
Δ_net   = Δ_axis − Δ_drift     = +2.5 题   （F1 阈值 ≥ +3 → 未过）
```

配对 McNemar（feature 侧 tl1 对 tl0，题级均值）：改善 8 题、回退 6 题、平 562 题，**p = 0.7905**；仅取首重复位串：b=5、c=1，p=0.2188。同派发内 tl1 的 carry 效应 10 优 3 退 p=0.0923。三种口径均不显著。

**三、判据逐条**：

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| F1 | Δ_net | ≥ +3 题 | **+2.5 题** | **未过** |
| F2 | 配对 McNemar p | < 0.05 | **0.7905**（首重复 0.2188） | **未过** |
| F3 | 回退题数 | ≤ 6 | **6**（8 优 6 退 562 平） | 通过（边界） |
| F4 | \|Δ_drift\| | ≤ 12 | **0.5** | 通过 |
| F5 | reach | ≥ 24 | **41**（两次同） | 通过 |
| F6 | 完整性与成本 | 两次 complete、≤¥15/次、总≤¥30 | complete、0 失败、¥7.39 + ¥6.72 = ¥14.11 | 通过 |
| 判定 | 全过 → `product (gated)`→`product`；任一不过 → 保持 gated、默认 off 并记读数 | — | F1、F2 未过 | **保持 `product (gated)`、默认 `off`** |

**四、解读**：① `windows` 由 2 提到 8 使 reach 由 8–9 升到 **41**（5×），但 reach 占人群比例仍约 **7.1%**（41/576）——窗口倍数放大的是同一份额，剂量门 F5 虽过（≥24），净效应仍只有 +2.5 题：方向与机制一致（tl1 的 carry 效应 +6.0 高于 tl0 的 +3.5；改善 8 对回退 6），但在 41 个可达窗口上无法与噪声分离。② 交付字符中位数几乎不动（+2），说明 24,000 上限下时间轴行只落在 41 个可达窗口内，未显著改变其余窗口的提示体积。③ 结论：机制已达标（可达、测试完备、无模型调用成本），但**准确率增量未被证实**；`factTimeline` 保持 `product (gated)`、默认 `off`，不再追加高剂量派发（再加窗口只按同比例放大 reach 与噪声）；后续若再攻，应改变**吸收命中率**（让更多窗口产生被 supersede 的事实），而非再加 `windows`。④ 成本：两次实际 **¥14.106831**，累计 **¥244.178664**。
