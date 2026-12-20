# 预登记：完整 LongMemEval-S 500 题上 `reviewPass='supersede'` 相对注册 `bare` 臂的配对净效应

> 状态：**pending**——派发前登记；主判据与预算先于产物固定。
> 处理：`semantic-carry.yml`（`pairing=review`、`review_pass=supersede`、`capability=all`、`windows=1`、`limit=0`、`ablation_runs=4`、`shards=16`、`workers=8`、`thinking=multi-session+temporal`、`model=deepseek-chat`、`budget_cny=25`）
> 对照：同一 job 内控制侧 `reviewPass='bare'`（注册主臂默认，`tools/arm-config-baseline.json`），处理侧 `reviewPass='supersede'`；两侧同渲染 `layered`。
> 代码：`cortex` 新增 `review` pairing（`arm-pairing.ts` 的 `readArmPairing`/`pairingViolation`、`run-ablation.ts` 的 `buildPairBaseline` `case 'review'` 与 `featureConfig.reviewPair`、workflow preflight 与 spend gate、`dispatch-semantic-carry.py` 的 `LAYERED_PAIRINGS`、`read-merged-population.py` 的 `PAIR_FLAGS`）。
> 关联：`docs/PREREGISTRATION-SUPERSEDE-CONFIRM.md`（§5 结论）、`docs/PREREGISTRATION-SUPERSEDE-CONTRACT.md` §6、§236.284 剩余步骤表第 8 行；台账第 16/19/40 行（`product (gated)`、默认 `off`）。

## 1. 问题与为什么需要配对

§236.284 在 `KU × windows=2 × 144 窗/侧` 上确认了 `supersede` 修复的正效应：feature 141.0/144（97.92%）对 baseline 139.5/144（96.88%），`#w1` digest 72/72 相等。但该读数只覆盖 `KU` 的 78 个语料 × 2 窗（144 题），且 baseline 在那一轮是同一 `supersede` 配置的另一侧；产品真正要回答的是：

> 在完整 LongMemEval-S **500 题**上，把默认的 `bare` 评审 pass 换成 `supersede`，配对净效应是多少？是否值得从 `gated/off` 提升为默认？

直接比较两个独立 dispatch 会被语料时间漂移（1.7–2.1pp，即 500 题上 8.5–10.5 题）淹没，目标效应量级（+5 题）小于漂移。因此本轮新增 `pairing=review`：**同一 job 内**两侧各构建一个 `CortexMemory`，仅 `reviewPass` 不同（控制 `bare`、处理 `supersede`），其余配置逐字节相同；两侧均按注册主臂渲染 `layered`（`resolution='layered'`），`semanticCarry=false`、`factTimeline=false`、`edgeTimeline=false`、`readerSearch=false`。`supersede` 只在 `route === 'knowledge-update'` 且有首答时触发第二次咨询（`memory.ts` `#supersede`），故非 KU 题两侧提示词一致，差异应集中在 KU 与少数路由边界题。

## 2. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与配置 | 运行 `success`、merge 未拒绝、失败分片 0、**500 题/侧**、`runs=4`；`featureConfig.reviewPair=true` 且其余 `*Pair` 标志均为 `false`；`memoryArmConfig.reviewPass='supersede'`、`resolution='layered'`、`semanticCarry=false`、`factTimeline=false`、`edgeTimeline=false`；控制侧为同 job `bare`（由 `buildPairBaseline` 构造） | 写失败原因；未完成不宣称判定 |
| **F2** | 单变量与读数一致 | `read-merged-population.py --pairing review --windows 1` 接受产物且不报配对不一致；产物 `featureConfig.reviewPair=true`、`memoryArmConfig.reviewPass='supersede'`；处理确实到达：feature 侧 `supersessionReplacements` 总和 >0 且 `refusals` 含 `restates`、`not-a-value` 键 | 写配对标志/普查；非单变量则读数不作机制结论 |
| **F3** | 净效应（主判据） | 500 题上 4 重复逐题均值差 `Δ_net = Σ(feature_mean − baseline_mean)` **≥ +5 题**（≥+1.0pp）**且**整 population 精确 McNemar **p < 0.05**（`b` = baseline 均值高于 feature 的题数，`c` = feature 高于 baseline 的题数） | 写 Δ_net、b/c、p 与逐能力分解；未过则记「完整 500 题上未证实净收益」，不升级默认 |
| **F4** | 损伤守卫与子群 | KU 子群（78 题）feature 均值 **≥** baseline 均值；非 KU 子群（IE/ABS/MR/TR，422 题）净差 **≥ −3 题**；feature 最终答案不出现已知损伤值 `→10 people`（§236.284 的旧缺陷值）；`restates` 总数 ≤ 40（参考 §236.284 的 3/288 外推） | 写逐能力净差、损伤值出现次数与普查；KU 退化或出现已知损伤值 → 记「存在损伤」，默认保持 `off` |
| **F5** | 成本 | 实际成本（`llmUsage` 按 hit ¥0.2/M、miss ¥2/M、output ¥3/M 复核）≤ **¥25**（投影 ¥17.16/4 runs，layered） | 写实测与构成；超支记 partial |
| **判定** | F1 ∧ F2 ∧ F3 ∧ F4 ∧ F5 全过 → `supersede` 在完整 500 题上被证实有净收益，进入「默认值提升」评审（另立预登记/变更）；F3 未过 → 记「未证实」，保持 `gated/off`；F4 失败 → 记「存在损伤」并保留 `off` | — | 只按预登记判定，不事后改阈值 |

## 3. 人群、规模与预算

`CORTEX_CAPABILITY=all`、`windows=1`、`limit=0`：500 题/侧；`ablation_runs=4`（注册主臂重复数）；`shards=16`、`workers=8`；`model=deepseek-chat`、`thinking=multi-session+temporal`（注册读者）。投影：`node tools/spend-projection.mjs --report tools/spend-baseline.json --limit 500 --runs 4 --windows 1 --thinking multi-session+temporal --rendering layered` = **17.16 CNY**（hit 76.9%）；闸门 ≤ **¥25**。

## 4. 读数来源与复核

1. 派发 `semantic-carry.yml`（`pairing=review`、`review_pass=supersede`、`capability=all`、`windows=1`、`limit=0`、`ablation_runs=4`、`shards=16`、`workers=8`、`thinking=multi-session+temporal`、`model=deepseek-chat`、`budget_cny=25`），记录 run id、headSha、`memoryArmConfig`/`featureConfig`、`questionCount`、`runs`。
2. 下载 `semantic-carry-merged`，运行 `python3 tools/read-merged-population.py <merged-evidence.json> --pairing review --windows 1`，记录 `Δ_net`、`b`/`c`、`mcnemar_exact` p、逐能力均值与翻转题。
3. 复核 `llmUsage` 成本（hit/miss/output 三率）；回写本文件 §5（改 `decided` + run id）、`04-execution-tracking-report.md` 新节、`10-feature-verification-matrix.md` 对应行与推进计划/SOTA 注记。

## 5. 结果（待回写）

派发完成后在此写入判据逐条、准确率与翻转、成本、结论与下一步。
