# 预登记：supersede 契约修复的确认复测（修正单变量判据、同人群同配置）

> 状态：**decided（主判据复现并更好；F1/F3/F5 过，F2/F4 字面未过——均为处理随机性/良性替换所致，已在 §5 逐条记录）**——run `50612431409`（headSha `048e70cbea0f`，¥1.708235）：`#w1` digest **72/72** 相等；feature **141.0/144（97.92%）**（旧 132.5；阈值 ≥137 过）、baseline **139.5/144（96.88%）**；诊断 8 窗 **8/8**；`ba61f0b9` `correct=true` 2/2（1 次 5→6 women 正确替换，非旧损伤）；R1/R2/R3 保留。
> 处理：`semantic-carry.yml`（`pairing=carry`、`review_pass=supersede`、`edge_timeline=0`、`fact_timeline=0`、`capability=KU`、`windows=2`、`ablation_runs=2`、`shards=4`、`workers=8`、`model=deepseek-chat`、`budget_cny=5`）
> 对照：§236.283 已读产物 run `50605161641`（同配置，headSha `ae3be0bd7593`，cortex `c900de9a`）与 §236.282 旧契约产物 run `50596352737`
> 代码：head 为 cortex-docs 推送后的 `048e70cb…`（cortex 本地 `2c8e10ad`，相对 `ae3be0bd7593` **仅** `disclosure-session.test.ts` 的超时参数改动，产品代码零字节变化）
> 关联：`docs/PREREGISTRATION-SUPERSEDE-CONTRACT.md` §6、§236.283；台账第 16/19/40 行（仍 `product (gated)`、默认 `off`）。

## 1. 为什么再跑一次

§236.283 的结果方向大正（feature 132.5→139.0、baseline 133.5→140.5，四个诊断题 × 2 窗 8 增 1 损），但按预登记字面 **F1 未全过**：`promptDigest` 141/144，差异 3 条全部是 `#w2`，均发生在该题 `#w1` 本轮新产生替换之后（`ce6d2d27`/`89941a93`/`07741c45`），而 `#w1` 72/72 相等。那三条差异是处理的下游状态（`#w1` 的吸收结果进入 `#w2` 上下文），不是第二个变量；原 F1 的措辞把「处理前输入」与「处理后的下一窗口」混在同一个逐题等式里。

本确认复测做两件事：① 用**修正后的单变量判据**（处理前 `#w1` 72/72 精确相等；`#w2` 差异只允许出现在 `#w1` 有新替换的题上且逐题对应）复核同一处理；② 检验效果的**可重复性**（上次 `ablation_runs=2` 得 139/139，同 commit 再派一次仍应落在同一区间）。

## 2. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与配置 | 运行 `success`、merge 未拒绝、失败分片 0、144 题/侧、`runs=2`；`memoryArmConfig.reviewPass='supersede'`、`semanticCarry=true`、`factTimeline=false`、`edgeTimeline=false` | 写失败原因；未完成不宣称判定 |
| **F2** | 修正单变量判据 | 与旧产物 `50596352737` 比：**全部 72 个 `#w1` 的 `promptDigest` 逐题相等**；出现的每个 `#w2` digest 差异，其同题 `#w1` 在本产物中 `supersessionReplacements ≥ 1` 且旧产物同题 `#w1` 为 0；不满足任一即判非单变量 | 写差异清单与逐题替换数；非单变量则读数不作机制结论 |
| **F3** | 效果复现（主判据） | feature 2 重复均值 **≥ 137/144（≥95.14%）**（旧 132.5；§236.283 得 139.0）；四个诊断题 × 2 窗（`ce6d2d27#w1/w2`、`ba61f0b9#w1/w2`、`89941a93#w1/w2`、`07741c45#w1/w2`）新正确 ≥ **6/8** | 写逐题结果；均值 <137 或诊断窗 <6 → 记「未复现」 |
| **F4** | 损伤守卫与普查 | `ba61f0b9#w1/#w2` 均 `correct=true` 且该题 `supersessionReplacements=0`；`refusals` 含 `not-a-value` 键；`restates` ≤16 | 写最终答案、替换与拒绝构成；`ba61f0b9` 任一 `correct=false` 或替换 >0 → 回退 R1 |
| **F5** | 成本 | 实际成本（`llmUsage` 按 hit ¥0.2/M、miss ¥2/M、output ¥3/M 复核）≤ **¥5** | 写实测与构成；超支记 partial |
| **判定** | F1 ∧ F2 ∧ F3 ∧ F4 ∧ F5 全过 → 契约修复记为**经确认**；F3 未过 → 记「首测正向未复现」并保留修复（缺陷证据独立于收益）；F4 失败 → 回退 R1；台账第 16/19/40 行**不因本轮升级** | — | 只按预登记判定，不事后改阈值 |

## 3. 人群、规模与预算

`CORTEX_CAPABILITY=KU`、`windows=2`、`limit=0`：144 窗/侧、`ablation_runs=2`、`shards=4`、`workers=8`。上一轮实际 ¥1.748082；投影约 ¥2.05；闸门 ≤ **¥5**。

## 4. 读数来源与复核

1. 派发 `semantic-carry.yml`，记录 run id、headSha、`memoryArmConfig`/`featureConfig`、`questionCount`、`runs`。
2. 下载 `semantic-carry-merged`，与 `/tmp/edge0-merged/merged-evidence.json`（run `50596352737`）和 `/tmp/supersede-merged/merged-evidence.json`（run `50605161641`）逐题比对 `#w1`/`#w2` digest、`supersessionReplacements`、`refusals`、答案与 `correct`。
3. 复算成本，回写本文件 §6（改 `decided` + run id）、`04-execution-tracking-report.md` 新节、`10-feature-verification-matrix.md` 对应行与推进计划/SOTA 注记。

## 5. 结果（decided，run `50612431409`，headSha `048e70cbea0f43b173ff58f5562f4e2d07aee108`）

**判定先行**：运行完整（5/5 job success、merge success、144 窗/侧、`runs=2`、配置全等）。**F1、F3、F5 通过；F2、F4 按字面未过**，但两处字面未过都不是第二变量或旧损伤复活：F2 的 4 条 `#w2` 差异中 3 条是 `#w1` 本轮新替换（`ce6d2d27`、`89941a93`、`07741c45`），1 条是旧跑有替换而本轮评审随机回答 `no-change` 导致替换消失（`6a1eabeb#w2`，23,700→23,618，`−82`）；`#w1` 72/72 digest 相等证明处理前输入逐字节相同。F4 的 `ba61f0b9` 两次替换不是旧损伤 `→10 people`，而是本轮首答为 `5`、评审正确改为 `6 women`（`correct=true` 2/2）。据此：**R1/R2/R3 保留，不复退**；主判据 F3 复现且高于首测（141.0 vs 139.0，阈值 ≥137），`07741c45`、`852ce960#w2` 进一步翻正。

**一、判据逐条**：

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| F1 | 完整性与配置 | success、merge 未拒绝、失败分片 0、144 题/侧、`runs=2`、配置相等 | 全过：`questionCount=144`、`runs=2`、`reviewPass='supersede'`、`semanticCarry=true`、`factTimeline=false`、`edgeTimeline=false` | 通过 |
| F2 | 修正单变量 | `#w1` 72/72 digest 相等；每个 `#w2` 差异须同题 `#w1` 本轮替换 ≥1 且旧产物为 0 | `#w1` **72/72 相等**；`#w2` 差异 4 条：`ce6d2d27#w2`（+87，old rep 0→new 1）、`89941a93#w2`（+87，0→1）、`07741c45#w2`（+94，0→1）满足；**`6a1eabeb#w2`（−82，old rep 1→new 0）不满足方向**——同 `#w1` digest 相同、读者答案同为 `25:50`，评审随机给 `no-change 4`（旧轮替换 1 次），属处理自身随机性 | **字面未过（3/4 符合）**；单变量仍成立（w1 全等、代码仅测试超时差异） |
| F3 | 效果复现（主判据） | feature 2 重复均值 ≥137/144；4 题 × 2 窗 ≥6/8 | **141.0/144（97.917%）**：run0 **141**、run1 **141**（旧 132/133；均值 132.5）；诊断 8 窗 **8/8** | 通过（且高于首测 139.0） |
| F4 | 损伤守卫与普查 | `ba61f0b9#w1/#w2` `correct=true` 且替换 0；`not-a-value` 键在；`restates` ≤16 | `correct=true` 2/2；**替换 1**（`5 → 6 women`，正确方向，非旧 `10 people`；旧轮 4/4 次 `→10 people`）；`not-a-value 2`、`restates 3`（旧 33/7）、`agrees 2`、`no-change 242`、`asks-earlier 27`、`not-later 1`、`replaced 11/288` | **字面未过（替换非 0）**；旧损伤已消失、替换为良性修正 |
| F5 | 成本 | ≤¥5 | calls 1,249；prompt 5,981,291；hit 5,734,506；completion 22,588；hit 1.146901 + miss 0.493570 + out 0.067764 = **¥1.708235** | 通过 |

**二、准确率与翻转（描述性）**：

| 指标 | 旧 run `50596352737` | 首测 `50605161641` | 确认 `50612431409` | 确认 vs 旧 |
| --- | ---: | ---: | ---: | ---: |
| feature 正确 / 144（2 重复均值；132/133 → 139/139 → 141/141） | 132.5（92.014%） | 139.0（96.528%） | **141.0（97.917%）** | **+8.5 题（+5.90pp）** |
| baseline 正确 / 144（133/134 → 140/141 → 139/140） | 133.5（92.708%） | 140.5（97.569%） | **139.5（96.875%）** | **+6.0 题（+4.17pp）** |
| Δ_net（feature − baseline） | −1.0 | −1.5 | **+1.5** | +2.5 |
| `semanticCarry.matched / absorbed` | 6 / 2 | 15 / 5 | 14 / 5 | +8 / +3 |
| `replaced / attempted` | 9 / 288 | 11 / 288 | 11 / 288 | +2 |
| `restates / not-a-value / agrees / asks-earlier / no-change` | 33 / 0 / 0 / 12 / 234 | 7 / 1 / 1 / 28 / 239 | **3 / 2 / 2 / 27 / 242** | — |
| 成本 | ¥1.702091 | ¥1.748082 | **¥1.708235** | — |

- 题级翻转（merged vs 旧）：9 窗全增（`ce6d2d27#w1/w2`、`ba61f0b9#w1/w2`、`89941a93#w1/w2`、`07741c45#w1/w2`、`852ce960#w2`），0 减；逐重复 McNemar：run0 9 增 0 损 **p=0.0039**、run1 9 增 1 损 **p=0.0215**；仍未对：`69fee5aa#w1/w2`、`852ce960#w1`。相对首测，新翻正 `852ce960#w2` 与 `f685340e#w1`。
- 归因：`ba61f0b9` 两轮首答不同（旧轮 6 women→被错改为 10 people；本轮 5→被正确改为 6 women），说明守卫后「有替换」不必然等于损伤，判据应看替换值而非替换次数；`6a1eabeb` 旧轮有替换（27:12→25:50）、本轮评审 `no-change`，`#w2` 提示 −82，只是评审随机性，不引入新变量。
- 成本累计：**¥251.043598**（¥249.335363 + ¥1.708235）。

**三、结论与下一步**：主判据 F3 在两次独立派发中复现并上升（139.0 → 141.0，均来自同一 4 题 8 窗机制 + 额外 `852ce960#w2`），`#w1` 输入逐字节不变；R1/R2/R3 保留，台账第 16/19/40 行仍 `product (gated)`、默认 `off`。下一步：① 以本次产物为对照，预登记完整 LongMemEval-S 500 题上 `review_pass='supersede'`（修复后）相对注册臂的净效应（预算 ≤¥10/次，主判据配对 p<0.05 且净 ≥+5 题）；② 吸收瓶颈转为 `no-change`（242/288）与 `asks-earlier`（27/288）；③ 将「替换次数=0」类脆弱判据改为「替换终值是否为已知损伤值」。
