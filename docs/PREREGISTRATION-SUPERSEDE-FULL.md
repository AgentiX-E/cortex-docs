# 预登记：完整 LongMemEval-S 500 题上 `reviewPass='supersede'` 相对注册 `bare` 臂的配对净效应

> 状态：**decided（F3 主判据未过：Δ_net +2.0 题、p=0.8388；F1/F2/F4/F5 过）**——run `50624272704`（headSha `c4491acbb6f3`，¥20.131716）：500 题/侧、`runs=4`；feature **470.25/500（94.05%）** vs baseline **468.25/500（93.65%）**，`b=13 c=11`；KU 子群 feature **69.75/72（96.88%）** vs baseline **65.00/72（90.28%）**（+4.75 题，6 增 0 减，p=0.03125），非 KU −2.75 题；`supersession.attempted 288 / replaced 22 / refused 266`（`no-change 225`、`asks-earlier 29`、`restates 9`、`agrees 2`、`not-a-value 1`）。结论：完整 500 题未证实总体净收益，`supersede` **保持 gated/off**。
> 处理：`semantic-carry.yml`（`pairing=review`、`review_pass=supersede`、`capability=all`、`windows=1`、`limit=0`、`ablation_runs=4`、`shards=16`、`workers=8`、`thinking=multi-session+temporal`、`model=deepseek-chat`、`budget_cny=25`）
> 对照：同一 job 内控制侧 `reviewPass='bare'`（注册主臂默认，`tools/arm-config-baseline.json`），处理侧 `reviewPass='supersede'`；两侧同渲染 `layered`。
> 代码：`cortex` 新增 `review` pairing（`arm-pairing.ts` 的 `readArmPairing`/`pairingViolation`、`run-ablation.ts` 的 `buildPairBaseline` `case 'review'` 与 `featureConfig.reviewPair`、workflow preflight 与 spend gate、`dispatch-semantic-carry.py` 的 `LAYERED_PAIRINGS`、`read-merged-population.py` 的 `PAIR_FLAGS`）。
> 关联：`docs/PREREGISTRATION-SUPERSEDE-CONFIRM.md`（§5 结论）、`docs/PREREGISTRATION-SUPERSEDE-CONTRACT.md` §6、§236.284 剩余步骤表第 8 行；台账第 16/19/40 行（`product (gated)`、默认 `off`）。

## 1. 问题与为什么需要配对

§236.284 在 `KU × windows=2 × 144 窗/侧` 上确认了 `supersede` 修复的正效应：feature 141.0/144（97.92%）对 baseline 139.5/144（96.88%），`#w1` digest 72/72 相等。但该读数只覆盖 `KU` 的 72 个语料 × 2 窗（144 题），且 baseline 在那一轮是同一 `supersede` 配置的另一侧；产品真正要回答的是：

> 在完整 LongMemEval-S **500 题**上，把默认的 `bare` 评审 pass 换成 `supersede`，配对净效应是多少？是否值得从 `gated/off` 提升为默认？

直接比较两个独立 dispatch 会被语料时间漂移（1.7–2.1pp，即 500 题上 8.5–10.5 题）淹没，目标效应量级（+5 题）小于漂移。因此本轮新增 `pairing=review`：**同一 job 内**两侧各构建一个 `CortexMemory`，仅 `reviewPass` 不同（控制 `bare`、处理 `supersede`），其余配置逐字节相同；两侧均按注册主臂渲染 `layered`（`resolution='layered'`），`semanticCarry=false`、`factTimeline=false`、`edgeTimeline=false`、`readerSearch=false`。`supersede` 只在 `route === 'knowledge-update'` 且有首答时触发第二次咨询（`memory.ts` `#supersede`），故非 KU 题两侧提示词一致，差异应集中在 KU 与少数路由边界题。

## 2. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与配置 | 运行 `success`、merge 未拒绝、失败分片 0、**500 题/侧**、`runs=4`；`featureConfig.reviewPair=true` 且其余 `*Pair` 标志均为 `false`；`memoryArmConfig.reviewPass='supersede'`、`resolution='layered'`、`semanticCarry=false`、`factTimeline=false`、`edgeTimeline=false`；控制侧为同 job `bare`（由 `buildPairBaseline` 构造） | 写失败原因；未完成不宣称判定 |
| **F2** | 单变量与读数一致 | `read-merged-population.py --pairing review --windows 1` 接受产物且不报配对不一致；产物 `featureConfig.reviewPair=true`、`memoryArmConfig.reviewPass='supersede'`；处理确实到达：feature 侧 `supersessionReplacements` 总和 >0 且 `refusals` 含 `restates`、`not-a-value` 键 | 写配对标志/普查；非单变量则读数不作机制结论 |
| **F3** | 净效应（主判据） | 500 题上 4 重复逐题均值差 `Δ_net = Σ(feature_mean − baseline_mean)` **≥ +5 题**（≥+1.0pp）**且**整 population 精确 McNemar **p < 0.05**（`b` = baseline 均值高于 feature 的题数，`c` = feature 高于 baseline 的题数） | 写 Δ_net、b/c、p 与逐能力分解；未过则记「完整 500 题上未证实净收益」，不升级默认 |
| **F4** | 损伤守卫与子群 | KU 子群（72 题）feature 均值 **≥** baseline 均值；非 KU 子群（IE/ABS/MR/TR，428 题）净差 **≥ −3 题**；feature 最终答案不出现已知损伤值 `→10 people`（§236.284 的旧缺陷值）；`restates` 总数 ≤ 40（参考 §236.284 的 3/288 外推） | 写逐能力净差、损伤值出现次数与普查；KU 退化或出现已知损伤值 → 记「存在损伤」，默认保持 `off` |
| **F5** | 成本 | 实际成本（`llmUsage` 按 hit ¥0.2/M、miss ¥2/M、output ¥3/M 复核）≤ **¥25**（投影 ¥17.16/4 runs，layered） | 写实测与构成；超支记 partial |
| **判定** | F1 ∧ F2 ∧ F3 ∧ F4 ∧ F5 全过 → `supersede` 在完整 500 题上被证实有净收益，进入「默认值提升」评审（另立预登记/变更）；F3 未过 → 记「未证实」，保持 `gated/off`；F4 失败 → 记「存在损伤」并保留 `off` | — | 只按预登记判定，不事后改阈值 |

## 3. 人群、规模与预算

`CORTEX_CAPABILITY=all`、`windows=1`、`limit=0`：500 题/侧；`ablation_runs=4`（注册主臂重复数）；`shards=16`、`workers=8`；`model=deepseek-chat`、`thinking=multi-session+temporal`（注册读者）。投影：`node tools/spend-projection.mjs --report tools/spend-baseline.json --limit 500 --runs 4 --windows 1 --thinking multi-session+temporal --rendering layered` = **17.16 CNY**（hit 76.9%）；闸门 ≤ **¥25**。

## 4. 读数来源与复核

1. 派发 `semantic-carry.yml`（`pairing=review`、`review_pass=supersede`、`capability=all`、`windows=1`、`limit=0`、`ablation_runs=4`、`shards=16`、`workers=8`、`thinking=multi-session+temporal`、`model=deepseek-chat`、`budget_cny=25`），记录 run id、headSha、`memoryArmConfig`/`featureConfig`、`questionCount`、`runs`。
2. 下载 `semantic-carry-merged`，运行 `python3 tools/read-merged-population.py <merged-evidence.json> --pairing review --windows 1`，记录 `Δ_net`、`b`/`c`、`mcnemar_exact` p、逐能力均值与翻转题。
3. 复核 `llmUsage` 成本（hit/miss/output 三率）；回写本文件 §5（改 `decided` + run id）、`04-execution-tracking-report.md` 新节、`10-feature-verification-matrix.md` 对应行与推进计划/SOTA 注记。

## 5. 结果（decided，run `50624272704`，headSha `c4491acbb6f37dec31f3a9ffdc51ad0d14bc5d60`）

**判定先行**：运行完整（18/18 job success、merge 未拒绝、500 题/侧、`runs=4`、配置全等）。**F1、F2、F4、F5 通过；F3 主判据未过**：`Δ_net = +2.0 题`（< +5）且 `McNemar p = 0.8388`（> 0.05）。分能力看，处理只作用于 `KU`（288 次 supersede 咨询全部来自 72 道 KU 题 × 4 重复），KU 子群 **+4.75 题**（feature 69.75/72 = 96.88% vs baseline 65.00/72 = 90.28%，6 增 0 减，精确 McNemar **p=0.03125**），而非 KU 子群 **−2.75 题**（13 减 5 增，纯采样噪声；处理在构造上不触及非 KU 路由）。按预登记：**完整 500 题上未证实总体净收益，`supersede` 保持 `gated/off`**；KU 子群方向与 §236.284 一致，但总体主判据未达阈值，不升级默认。

**一、判据逐条**：

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| F1 | 完整性与配置 | success、merge 未拒绝、失败分片 0、500 题/侧、`runs=4`、配置相等 | 18/18 job success；`questionCount=500`、`runs=4`；`featureConfig.reviewPair=true` 且其余 `*Pair` 均 false；`memoryArmConfig.reviewPass='supersede'`、`resolution='layered'`、`semanticCarry=false`、`factTimeline=false`、`edgeTimeline=false` | 通过 |
| F2 | 单变量与读数一致 | `--pairing review --windows 1` 接受；处理到达；refusals 含 `restates`/`not-a-value` | 读回输出 `whole population: n=500 delta=+2.0000 b=13 c=11 McNemar p=0.8388`；`supersession.attempted=288`、`replaced=22`（>0）；refusals 含 `restates 9`、`not-a-value 1`、`no-change 225`、`asks-earlier 29`、`agrees 2` | 通过 |
| F3 | 净效应（主判据） | Δ_net ≥ +5 且 p < 0.05 | **Δ_net = +2.0 题**（470.25 − 468.25 / 500 = +0.40pp），`b=13 c=11`，**p=0.8388** | **未过** |
| F4 | 损伤守卫与子群 | KU 均值 ≥ baseline；非 KU 净差 ≥ −3；无已知损伤值 `→10 people`；`restates` ≤ 40 | KU **+4.75**（69.75 vs 65.00）；非 KU **−2.75**（−1.00 IE、−0.75 MR、−1.00 TR、0 ABS，刚过阈值）；`ba61f0b9` 4/4 `correct=true`、替换 0（唯一含 `10 people` 的答案为正确的 “6 women out of 10 people”）；`restates 9` | 通过（非 KU 余量 0.25） |
| F5 | 成本 | ≤ ¥25 | calls 5,664；prompt 31,048,791（hit 28,237,095 / miss 2,811,696）；completion 2,953,635；hit 5.647419 + miss 5.623392 + out 8.860905 = **¥20.131716** | 通过 |

**二、准确率与翻转**：

| 指标 | baseline（同 job `bare`） | feature（`supersede`） | 差值 |
| --- | ---: | ---: | ---: |
| 逐重复正确数 / 500 | 465 / 469 / 470 / 469 | 471 / 472 / 469 / 469 | +6 / +3 / −1 / 0 |
| 4 重复均值 / 500 | **468.25（93.65%）** | **470.25（94.05%）** | **+2.00 题（+0.40pp）** |
| 整 population McNemar | — | — | b=13 c=11，p=0.8388 |

| 能力 | n | baseline 均值 | feature 均值 | 净差 |
| --- | ---: | ---: | ---: | ---: |
| ABS | 30 | 30.00（100.00%） | 30.00（100.00%） | 0.00 |
| IE | 150 | 143.50（95.67%） | 142.50（95.00%） | −1.00 |
| **KU** | 72 | **65.00（90.28%）** | **69.75（96.88%）** | **+4.75** |
| MR | 121 | 109.50（90.50%） | 108.75（89.88%） | −0.75 |
| TR | 127 | 120.25（94.69%） | 119.25（93.90%） | −1.00 |

- 翻转：feature 优 11 题、baseline 优 13 题；KU 子群 **6 增 0 减**（`89941a93`、`6071bd76`、`ce6d2d27`、`a2f3aa27`、`89941a94`、`07741c45`），6 题上共 22 次替换（`2698e78f` 4 次、`89941a93` 4 次、`6071bd76` 2 次、`ce6d2d27` 4 次、`a2f3aa27` 4 次、`07741c45` 4 次），其中 16 次落在 4 个 0/4→4/4 的翻正题上、2 次落在 `6071bd76`（0.25→1）、4 次落在 `2698e78f`（两侧均 1.0，无损伤）。
- 归因：处理只在 `knowledge-update` 路由触发，288 次咨询 = 72 道 KU 题 × 4 重复；非 KU 的 −2.75 是两个同配置臂独立采样造成的噪声，不是机制回退。总体 +2.0 = KU +4.75 加非 KU −2.75，主判据因效应被 428 道非处理题稀释而未过。
- 成本累计：**¥271.175314**（¥251.043598 + ¥20.131716）；比投影 ¥17.16 高 ¥2.97，差额来自 288 次 supersede 二次咨询。

**三、结论与下一步**：按预登记 F3 未过，`supersede` 不升级为默认，台账第 16/19/40 行保持 `product (gated)`、默认 `off`。证据同时把效应定位到 KU 子群（+4.75 题、6 增 0 减、p=0.03125，与 §236.284 的 141/144 同向），并证明非 KU 噪声是总体判据的主要方差来源。若继续推进默认化，应另立预登记在**受处理子群**（KU）或提高重复数/在配对设计中对非 KU 噪声作分层判据，而不是把本轮未过的总体判据事后改写；同时吸收瓶颈转为 `no-change 225/288` 与 `asks-earlier 29/288`。
