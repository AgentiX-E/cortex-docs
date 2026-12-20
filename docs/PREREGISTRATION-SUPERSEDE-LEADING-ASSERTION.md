# 预登记：supersede 重述守卫按「答案首行断言」判定（KU 72 题 × 4 重复，配对 `pairing=review`）

> 状态：**decided**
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

## 6. 结果（已判定：F1/F2/F5 过，F3 字面未过、F4 未过 → 按预登记回退 R1）

**结论先行**：run **`50646522477`**（head `154d5eda`，`success`）读得基线 4 重复均值 **66.0/72**、处理侧 **70.5/72**、Δ_net **+4.5 题**（b=2、c=5，精确 McNemar **p=0.4531**）；`852ce960` 由 0/4 修复为 **4/4**（`answer='$400,000'`，4 次替换，0 拒绝），合并普查 `supersession` `attempted=288`、`replaced=26`、`refused=262`（`no-change 226`、`asks-earlier 30`、`restates 3`、`agrees 1`、`not-a-value 1`、`not-later 1`）。**F1/F2/F5 通过，F3 字面未过（代理指标与实质条款冲突：`ba61f0b9` 4/4 正确且最终答案 `6 women` 不是 `10 people`，但处理侧把首行 `5` 替换为 `6 women`，`supersessionReplacements=1` 而非登记的 `0`），F4 未过（Δ_net +4.5 < +5.0，p=0.4531 ≥0.05）。** 按预登记「F2 或 F3 未过 → 回退 R1」的严格口径，**回退 R1**（cortex 提交 `b5e81090`，revert `ce46936b`），`supersede` 保持 `gated/off`；如实记录代理指标冲突，不事后放宽阈值。

**一、判据逐条**：

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| F1 | 完整性与单变量 | 运行 `success`、merge 未拒绝、失败分片 0、**72 题/侧**、`runs=4`；`featureConfig.reviewPair=true` 且其余 `*Pair` 标志均为 `false`；`memoryArmConfig.reviewPass='supersede'`、`resolution='layered'`；控制侧为同 job `bare`；两侧首遍 `promptDigest` 72/72 相等 | `success`；4 分片 × 18 题 = **72 题（去重 72）**、`runs=4`；逐题 `reviewPair=true`、其余 `*Pair=false`（`cortexMemory` 为基础臂）；`reviewPass='supersede'`、`resolution='layered'`；每分片 `ablation.baselinePromptDigests` 与 `questions[].promptDigest` **18/18 相等**（合计 **72/72**），`promptVariants=1` | 通过 |
| F2 | 目标修复 | `852ce960` 处理侧 ≥3/4 正确（旧 0/4）；该题 `restates ≤1`（旧 4）、`replacements ≥3`（旧 0）；合并 `replaced ≥24`（旧 22）、`restates ≤6`（旧 9） | `852ce960` **4/4 正确**、`answer='$400,000'`、`rawOutput='CHANGED: yes\nLATER: $400,000\nWHEN: 2023/11/30'`、`replacements=4`、`refusals=None`（0）；合并 `replaced=26`、`restates=3` | 通过 |
| F3 | 无损伤 | 处理侧均值 ≥70.5/72（旧 69.75）；无题 `baseline−feature ≥2`；`ba61f0b9` 4/4 正确且最终答案不以 `10 people` 为替换值（`supersessionReplacements=0`） | 均值 **70.5/72** ✓；无题 `baseline−feature ≥2` ✓；`ba61f0b9` **4/4 正确**、`answer='6 women'` ✓，但 `supersessionReplacements=1`（重写 `5 → 6 women`），`refusals={'restates':2,'agrees':1}`，登记的括号条件 `=0` **不满足** | **未过（字面）** |
| F4 | 净效应复现 | Δ_net ≥ +5.0 且 McNemar p < 0.05 | Δ_net **+4.5 题**（b=2：`89941a94` 4→3、`f685340e` 4→3；c=5：`ce6d2d27` 0→4、`a2f3aa27` 0→4、`852ce960` 0→4、`89941a93` 0→4、`07741c45` 0→4），**p=0.4531** | **未过** |
| F5 | 成本 | ≤¥5 | `llmUsage`：calls 968、promptTokens 4,461,187（cacheHit 4,274,203 / miss 186,984）、completionTokens 18,271、`unpricedCalls=0` → **¥1.283622** | 通过 |
| 判定 | F2 或 F3 未过 → 回退 R1；F4 未过而 F1/F2/F3/F5 过 → 保留并记「机制修复已证实、总体净效应未复现」 | — | F3 字面未过且 F4 未过 → **按预登记回退 R1**（cortex `b5e81090`，revert `ce46936b`） | **回退，记负结果** |

**二、代理指标冲突（如实记录，不改阈值）**：F3 的实质条款是「`ba61f0b9` 保持正确且最终答案不以 `10 people` 为替换值」，本轮实测成立（4/4 正确、最终答案 `6 women`、`10 people` 跨度被 `restates` 拒绝 2 次）；括号内的 `supersessionReplacements=0` 是登记时按「该题本来已正确、不应发生任何替换」写的代理量。R1 的 leading-line 规则使该题首行 `5` 被合法后值 `6 women` 替换（`supersessionRewrites: [{"first":"5","final":"6 women"}]`），把代理量推成 1。由于预登记明示「只按预登记判定，不事后改阈值」，本轮不接受该代理量为通过依据；回退 R1 后，后续若重试该类修复需另立预登记，把安全条款写成「最终答案不得等于被拒绝跨度值且逐题正确数不下降」，而不是替换次数等于 0。

**三、读数与基线对比**：

| 指标（KU 72 题 × 4 重复） | 基线（同 job `bare`） | 处理侧（`supersede` + R1） | Δ |
| --- | ---: | ---: | ---: |
| 4 重复均值 / 72 | 66.0 | **70.5** | **+4.5** |
| `852ce960` 正确重复数 | 0/4 | **4/4** | +4 |
| `ba61f0b9` 正确重复数 | 4/4 | 4/4 | 0 |
| `f685340e` 正确重复数 | 4/4 | 3/4 | −1 |
| `69fee5aa` 正确重复数 | 0/4 | 0/4 | 0 |
| 翻转（b / c） | — | b=2 / c=5 | McNemar p=0.4531 |
| `supersession.replaced` / `restates` | — | 26 / 3 | — |

**四、交付与成本**：cortex 回退提交 `b5e81090`（revert `ce46936b`：删除 `leadingLine` 与 3 条新测试，恢复 `substitutedValue` 的整答案数字集合）；`supersede` 默认仍为 `gated/off`，能力台账行不变。本轮 **¥1.283622**，累计 **¥273.243982**。cortex-docs 本文件 §6 + `04-execution-tracking-report.md` §236.293 + 矩阵第 57 行 + 推进计划 + SOTA 状态注记 + `cortex/docs/ONTOLOGY-KERNEL.md` P21。

**五、六问回写（§236.293）**：① 完备性：能力台账 **44 行 = 32 product（10 gated）/ 2 blocked / 10 instrument / 0 gap** 不变；DISO Task 1 读数保持 **0.9264**；`supersede` 回退后保持 gated/off。② 竞品：DISO 公开 Task 1 表不变（LogMapLLM 0.870 / LogMap 0.858 / LogMapKG 0.856 / MOSAIC-cli 0.569 / Matcha 0.550）；cortex 0.9264 仍居首（+0.0564）。③ 新证据：leading-line 修复在目标题 `852ce960` 上 4/4 生效且未造成 ≥2 损伤，但 KU 子群净效应 +4.5 未达 +5.0、McNemar p=0.4531 不显著；F3 代理量 `replacements=0` 被合法重写 `5→6 women` 触发，暴露「以替换次数为 0 代理安全」的规格缺陷。④ 成本：本轮 **¥1.283622**，累计 **¥273.243982**。⑤ 位置与差距：DISO Task 1 `R+` micro F1 **0.9264**（SOTA，+0.0564 vs LogMapLLM 0.870）；LME-S 93.45% vs Recallium 98.41%；MR 84.30%（制品 89.26%）vs MemCog 92.48%；L4 仪器 SH 84.50% / MH 50.75% vs 论文最佳 54% / ≤28%；整体可发布信号=**否**，npm 发布就绪（不发布）。⑥ 下一步：DISO 1c 剩余 20 I-I 离线分析优先，其次 1b 剩余 31 C-C；supersede 暂不再派发，直到有新的、代理量写对的预登记。
