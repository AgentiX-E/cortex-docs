# 预登记：supersede 重述守卫按「答案首行断言」判定（KU 72 题 × 4 重复，配对 `pairing=review`）

> 状态：**pending**
> 处理臂：`semantic-carry.yml`（`pairing=review`、`review_pass=supersede`、`capability=KU`、`windows=1`、`limit=0`、`ablation_runs=4`、`shards=4`、`workers=8`、`thinking=multi-session+temporal`、`model=deepseek-chat`、`budget_cny=5`）
> 对照：同一 job 内控制侧 `reviewPass='bare'`（注册主臂默认），处理侧 `reviewPass='supersede'`（含本轮 R1 修复）；两侧同渲染 `layered`
> 代码：`cortex` `packages/cortex-memory/src/supersede.ts` 的 `substitutedValue` + 新增 `leadingLine`；`supersede.test.ts` 新增 3 条测试
> 关联：`docs/PREREGISTRATION-SUPERSEDE-FULL.md`（§236.285 完整 500 题读数）、§236.290 剩余步骤表第 3 项（#2 吸收率路径）；台账第 16/19/40 行（`product (gated)`、默认 `off`）

## 1. 问题（来自 run `50624272704` 产物的逐题归因）

完整 500 题 × 4 重复的 `pairing=review` 产物里，KU 子群 72 题中 4 重复均值 69.75/72（96.88%），去重后仅 **3 道错题**。逐题归因：

| 题 | gold | 首答 | 4 重复拒绝构成 | 归因 |
| --- | --- | --- | --- | --- |
| `852ce960` | `$400,000` | `$350,000`（第二段 Note 提到 `$400,000` 但明确否定它） | `restates 4` | **裁决器缺陷**：`rawOutput` 4/4 给出 `CHANGED: yes` / `LATER: $400,000` / `WHEN: 2023/11/30`，证据 record 13 逐字存在；但 `substitutedValue` 的 `known` 取自**整个答案文本**，Note 段对 `$400,000` 的提及使合法后值被判为复述 |
| `69fee5aa` | `38` | `37` | `no-change 4` | 不是吸收器缺陷：语料只有 `37` 与「刚加入一枚 1915-S Barber quarter」两条，金标 38 需要 37+1 的算术推断，没有任何后值重述句 |
| `f685340e` | 之前每周 / 现在隔周 | 把「隔周」同时当成 previously | `no-change 3` + `asks-earlier 1` | 复合 previously/now 问题：首答把后值误当先前值；方向守卫按设计拒绝单值替换 |

因此本轮只修 `852ce960` 这一类**可判定缺陷**：答案的断言值在首行，后段只是解释/警示性提及。

## 2. 改动（R1）

| 位置 | 改动 |
| --- | --- |
| `packages/cortex-memory/src/supersede.ts` `leadingLine` + `substitutedValue` | `known`（判断跨度数字是否「答案已携带」）改为取**首个非空行**的数字集合；整答案的数字集合 `carried` 保留给旁侧数量守卫：仅当跨度含**多个**数字且首个数字出现在整答案中、又未点名过渡词/箭头时才返回 `restates`。单一数字的跨度若只出现在后段（如 `852ce960` 的 Note），不再被当作复述，按后值替换。 |
| `packages/cortex-memory/src/__tests__/supersede.test.ts` | 新增 3 条：① 首行断言 `$350,000`、后段提及 `$400,000` 的答案对 `$400,000` 跨度返回 `replace`（`852ce960` 形状）；② 多行答案首行已有 `6` 时 `6 women out of 10 people` 仍 `restates`（`ba61f0b9` 守卫保留）；③ 首行已含 `5-2` 时 `5-2` 跨度仍 `restates` |

不改变提示词（首遍 `promptDigest` 应与控制侧逐题相等），不改变默认值（`supersede` 仍 `gated/off`）。离线核对：`supersede.test.ts` 62 tests 全过；`supersede.ts` 覆盖 99.35/99.18/100/100（新增分支全覆盖，446 行为原有不可达分支）；`cortex-memory` lint/typecheck 通过。

## 3. 人群、规模与预算

`CORTEX_CAPABILITY=KU`、`windows=1`、`limit=0`：72 题/侧；`ablation_runs=4`、`shards=4`、`workers=8`；`model=deepseek-chat`、`thinking=multi-session+temporal`（注册读者）。投影：`node tools/spend-projection.mjs --report tools/spend-baseline.json --limit 72 --runs 4 --windows 1 --thinking multi-session+temporal --rendering layered` = **¥2.47**（未计 supersede 二次咨询，按 §236.285 的 +17% 估计约 ¥2.9）；闸门 ≤ **¥5**。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 运行 `success`、merge 未拒绝、失败分片 0、**72 题/侧**、`runs=4`；`featureConfig.reviewPair=true` 且其余 `*Pair` 标志均为 `false`；`memoryArmConfig.reviewPass='supersede'`、`resolution='layered'`；控制侧为同 job `bare`；两侧首遍 `promptDigest` 72/72 相等 | 写失败原因；未完成不宣称判定 |
| **F2** | 目标修复 | `852ce960` 处理侧 **≥3/4** 重复 `correct=true`（旧 0/4）；该题 `supersessionRefusals.restates` **≤1**（旧 4）且 `supersessionReplacements` **≥3**（旧 0）；合并产物 `supersession.replaced` **≥24**（旧 22）且 `restates` **≤6**（旧 9） | 写逐重复答案、该题拒绝构成与普查；未过则回退 R1 |
| **F3** | 无损伤 | KU 处理侧 4 重复均值 **≥70.5/72**（旧 69.75）；无任何一题 `baseline_correct_runs − feature_correct_runs ≥ 2`；`ba61f0b9` 处理侧 **4/4** `correct=true` 且最终答案不以 `10 people` 为替换值（`supersessionReplacements=0`） | 写逐题翻转与普查；出现损伤则回退 R1 |
| **F4** | 净效应复现 | 处理侧 − 控制侧 `Δ_net ≥ +5.0 题`（旧 +4.75），且精确 McNemar **p < 0.05**（描述性同时记录 `b`/`c`） | 写 Δ_net、b/c、p；未过记「效应未在 0.05 水平复现」，不改写阈值 |
| **F5** | 成本 | 实际成本（`llmUsage` 按 hit ¥0.2/M、miss ¥2/M、output ¥3/M 复核）≤ **¥5** | 写实测与构成；超支记 partial |
| **判定** | F1 ∧ F2 ∧ F3 ∧ F5 全过 → R1 保留为已证实修复；F2 或 F3 未过 → 回退 R1（cortex revert 提交）并在台账/报告记负结果；F4 未过而 F1/F2/F3/F5 过 → R1 保留，记「机制修复已证实、总体净效应未复现」；`supersede` 仍保持 `gated/off`，本轮不改变默认值 | — | 只按预登记判定，不事后改阈值 |

## 5. 读数来源与复核

1. 派发 `semantic-carry.yml`（参数见文首），记录 run id、headSha、`memoryArmConfig`/`featureConfig`、`questionCount`、`runs`。
2. 下载 `semantic-carry-merged`，运行 `python3 tools/read-merged-population.py <merged-evidence.json> --pairing review --windows 1`，记录 `Δ_net`、`b`/`c`、McNemar p、KU 逐题与 `supersession` 普查。
3. 复核 `llmUsage` 成本；回写本文件 §6（改 `decided` + run id）、`04-execution-tracking-report.md` 新节、`10-feature-verification-matrix.md` 对应行与推进计划/SOTA 注记。

## 6. 结果（待派发）
