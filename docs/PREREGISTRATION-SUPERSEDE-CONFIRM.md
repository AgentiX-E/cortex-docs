# 预登记：supersede 契约修复的确认复测（修正单变量判据、同人群同配置）

> 状态：**pending**——本文件在派发之前写定；读数写入 §6 后状态改为 `decided`。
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

## 5. 结果（待派发）

待派发。
