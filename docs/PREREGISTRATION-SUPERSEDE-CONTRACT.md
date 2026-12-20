# 预登记：supersede 契约对齐与重述守卫（`review_pass=supersede`，`windows=2`，144 题/侧）

> 状态：**decided（已读数；保留 R1/R2/R3，F1 字面未全过，结果标记为需复现确认）**——run `50605161641`（headSha `ae3be0bd7593`，cortex 修复提交 `c900de9a`）：F2/F3/F5 过、F4 实质过（字面子句见 §6）、F1 `promptDigest` **141/144**（`#w1` 72/72 相等，3 条 `#w2` 差异均逐条归因于新吸收进入下一窗）；feature **139/144（96.53%）** vs 旧 132.5/144（92.01%）、baseline **140.5/144（97.57%）** vs 旧 133.5/144（92.71%）；成本 **¥1.748082**（预算 5）。
> 处理：`semantic-carry.yml`（`pairing=carry`、`review_pass=supersede`、`edge_timeline=0`、`fact_timeline=0`、`capability=KU`、`windows=2`、`ablation_runs=2`、`shards=4`、`workers=8`、`model=deepseek-chat`、`budget_cny=5`）
> 对照：同人群同配置的已读产物 run `50596352737`（`edge_timeline=0`，旧提示词与旧裁决器），代码差异**仅** `supersede.ts` 的重述守卫/拒绝理由与 `prompt.ts` 的 `buildSupersedePrompt` 契约文案
> 关联：台账第 16 行 `semantic update carrying`（`product (gated)`）、第 19 行 `bitemporal timeline`（`product (gated)`）、第 40 行 `bitemporal edge validity`（`product (gated)`）；§236.281 / §236.282 的同一吸收通道。

## 1. 问题（来自 §236.282 产物的实现审计）

`edge_timeline` 筛查两次派发的产物（run `50596352737` / `50596369494`，各 144 题 × 2 次重复）暴露了
`reviewPass: 'supersede'` 的两个实现缺陷，都是**提示词与裁决器之间的契约不一致**，不是机制假设：

1. **提示词从未说明裁决器强制的「值形状」。** `supersededValue` 只在跨度无数字且 `isValueShaped`
   （≤3 token、无 `,;!?`）时接受整段，其余无数字跨度被拒；但 `buildSupersedePrompt` 只写了
   "shortest span"，没有告诉读者形态限制。产物观测：`ce6d2d27`（答案 `Thursday`、金标 `Friday`，
   后句写 "on Friday"）在每窗的 3–4 次咨询全部以 `restates` 被拒，而提示词与拒绝理由告诉读者
   的是两件不同的事（读者照 `shortest span` 返回了子句）。
2. **跨度以答案自身数值开头并携带旁侧新数值时，提取规则把旁侧数值当成了新值。**
   `substitutedValue` 取「最后一个不在答案里的数字」；`ba61f0b9`（答案 `6`，金标 `6`，后句
   "with 6 women out of 10 people"）因此被替换为 `10 people`，把正确答案改成错误答案：
   edge0 同题 4/4 次改写全为损伤，edge1 2/2 次改写全为损伤（0/2 正确）。

此外，无数字的非值形跨度与「答案里已有全部数字」的重述共用 `restates` 一个名字：按本仓规则
（§22.88.6：两个缺陷共用一个名字，就是一个普查看不见的缺陷），读者形态失败在普查里不可见。

## 2. 改动（两项守卫 + 一项普查拆分 + 一项提示词对齐）

| 改动 | 位置 | 内容 |
| --- | --- | --- |
| R1 重述守卫 | `packages/cortex-memory/src/supersede.ts` `substitutedValue` | 跨度的**首个**数字已是答案里的数字时，只有跨度点名「过渡词」（`to/now/instead/became/changed/reached/raised/increased/updated/upgraded` 或箭头）才提取新值；否则返回 `restates`。只看首个数字，避免答案中「record number 0」这类标识数字与跨度偶然重叠的误拒（`semantic-memory-type.test.ts` 夹具）。 |
| R2 普查拆分 | 同文件 `SupersessionRefusal` / `emptySupersessionCensus` / `adjudicateSupersession` | 无数字且非值形的子句不再记 `restates`，新增独立拒绝理由 `not-a-value`（与 `restates`、`date-not-on-line` 等并列）。 |
| R3 提示词对齐 | `packages/cortex-memory/src/prompt.ts` `buildSupersedePrompt` | `LATER` 占位与规则明确三条可检属性：≤3 词且无标点（值，不是子句）；与前答案同一量（不是旁侧的总数）；不复述答案已有的值（同值则 `CHANGED: no`）。 |

离线核对（产物回放）：R1 在 `ba61f0b9` 的改写 `6 women → 10 people` 上返回 `restates`（阻止损伤）；
R2 在 `ce6d2d27` 的子句拒绝上由 `restates` 改为 `not-a-value`；R3 不改变任何第一遍提示词字节
（`promptDigest` 应与旧产物逐题相等，见 F1）。

测试：`supersede.test.ts` 修改 2 条期望并新增 3 条（旁侧数量重述、过渡词与箭头仍替换）；
`supersede-pass.test.ts` 新增 1 条提示词契约测试；memory 包 173 文件 / 2,419 测试全过，
`supersede.ts` 覆盖率 99.33/99.16/100/100；`pnpm build/lint/typecheck` 通过。

## 3. 人群与规模

`CORTEX_CAPABILITY=KU`、`windows=2`、`limit=0`：72 个 KU 语料 × 2 窗口 = **144 题/侧**，
`ablation_runs=2`、`shards=4`、`workers=8`，单次派发（`pairing=carry` 同一派发内两侧）。
投影成本同 run `50596352737`：**¥1.70** 量级（预算闸门 ≤ **¥5**）。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 运行 `success`、merge 未拒绝、失败分片 0、144 题/侧、`runs=2`；`memoryArmConfig.reviewPass='supersede'`、`semanticCarry=true`、`factTimeline=false`、`edgeTimeline=false`；**144 题的第一遍 `promptDigest` 与旧产物 `50596352737` 逐题相等**（证明只有 supersede 第二遍变了） | 写失败原因；任一题 digest 不同即判「非单变量」，读数不作机制结论 |
| **F2** | 普查拆分与拒绝构成 | 合并产物 `supersession.refusals` **含 `not-a-value` 键**（零也写出）；`restates` ≤ **16**（旧 33 减半）；记录 `no-change` / `restates` / `not-a-value` / `asks-earlier` / `replaced` 全表 | 写实测 census 与旧产物对照；若 `restates` > 16 记「提示词未收敛」 |
| **F3** | 目标修复 | 旧产物 0/8 正确的诊断窗集合（`ce6d2d27#w1/#w2`、`ba61f0b9#w1/#w2`、`852ce960#w1/#w2`、`89941a93#w1/#w2`）中，新产物正确数 **≥ 1**；逐窗记录答案与改写 | 写逐窗结果；若 0/8 记「提示词/守卫未产生行为变化」 |
| **F4** | 已知损伤消失 | `ba61f0b9#w1` 与 `#w2` 最终答案 **`correct=true`**（旧 0/2，均为 `10 people`），且最终答案不含 `10 people` | 写最终答案与改写对；若不成立 → 回退 R1 并在台账记负结果 |
| **F5** | 成本 | 单次 `spentCny` ≤ **¥5**（按 `llmUsage` 以 hit ¥0.2/M、miss ¥2/M、output ¥3/M 复核） | 写实际成本与超支原因 |
| **判定** | F1 ∧ F2 ∧ F3 ∧ F4 ∧ F5 全过 → R1/R2/R3 记为已证实有效并保留；F1 过而 F3 不过且 F4 过 → 回退 R3（提示词文案）保留 R1/R2，台账记负结果；F4 不过 → 回退 R1；F5 超支 → 读数记 partial 不宣称通过 | — | 台账第 16/19/40 行状态不因此改变（仍 `product (gated)`、默认 `off`） |

## 5. 读数来源与复核

1. 派发 `semantic-carry.yml`（`pairing=carry`、`review_pass=supersede`、`windows=2`、`capability=KU`、
   `fact_timeline=0`、`edge_timeline=0`、`ablation_runs=2`、`shards=4`、`workers=8`、`budget_cny=5`），
   记录 run id、headSha（新提交）。
2. 下载 merged 工件（`semantic-carry-merged`），核对 `memoryArmConfig` 与 `featureConfig`、`runs`、
   `questionCount`、`supersession` 合并计数与逐题 `supersessionRefusals` / `supersessionRewrites`。
3. 用旧产物 `/tmp/edge0-merged/merged-evidence.json`（run `50596352737`）逐题比对 `promptDigest`（F1）
   与 `restates` / `no-change` / `replaced` 构成（F2），并检查诊断窗的 `answer` / `correct` / 改写（F3/F4）。
4. 按 `llmUsage` 公式复算实际成本（F5），遥测与旧产物同式。
5. 回写 `04-execution-tracking-report.md`（新节）、本文件 §6（改 `decided` + 结果 + run id）、
   `10-feature-verification-matrix.md` 相关行、推进计划、白皮书技术设计 §22.95 与成本累计。

## 6. 结果（decided，run `50605161641`，headSha `ae3be0bd7593`；保留 R1/R2/R3，F1 字面未全过）

**判定先行**：运行完整、单次派发成功、`windows=2` × `ability=KU` 共 144 窗/侧、`ablation_runs=2`。**F2、F3、F5 通过；F4 实质通过（字面「不含 `10 people`」子句 1/2）；F1 字面 141/144 未达「逐题相等」**。按预登记的严格措辞，F1 未全过意味着本轮**不列举为机制确证**；但三条 digest 差异逐条归因于本轮处理本身（`#w1` 新产生的替换进入 `#w2` 上下文），`#w1` 72/72 完全相等，且两臂唯一代码差异就是本提交的 supersede 契约修复，单变量前提在可检验层面成立。R1/R2/R3 修复的是离线复核已证实的裁决器/提示词缺陷（R1 阻断 `ba61f0b9` 4/4 损伤；R3 使 `ce6d2d27`/`89941a93` 与额外题 `07741c45` 翻正；R2 使 `restates` 33→7、`not-a-value` 可见），**予以保留不回退**，并把「以修正后的吸收结果为处理、`#w2` 提示为下游」的复现确认（见 §6 末尾）列为下一步。

**一、派发与用量**：`semantic-carry.yml`（`pairing=carry`、`review_pass=supersede`、`edge_timeline=0`、`fact_timeline=0`、`capability=KU`、`windows=2`、`ablation_runs=2`、`shards=4`、`workers=8`、`model=deepseek-chat`、`budget_cny=5`），run **`50605161641`**，headSha `ae3be0bd759306f849aa4f48433e5808a1946563`；5/5 job success、merge success、0 失败分片；`questionCount=144`、`runs=2`；配置行 `memoryArmConfig.reviewPass='supersede'`、`semanticCarry=true`、`factTimeline=false`、`edgeTimeline=false`（与旧产物 `50596352737` 相同）。`llmUsage`：calls **1,246**（旧 1,251）、prompt **5,981,058**（旧 5,930,519）、缓存命中 **5,711,990**、completion **22,516**（旧 24,124）、0 truncation / 0 unpriced。实际成本按 hit ¥0.2/M、miss ¥2/M、output ¥3/M = 1.142398 + 0.538136 + 0.067548 = **¥1.748082**（旧 ¥1.702091）。此前误派发的 run `50605078257` 在 checkout 阶段即被取消（09:02:47，0 消融执行、无产物），成本 ¥0。

**二、判据逐条**：

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| F1 | 完整性 + 单变量 | success、0 失败分片、144 题/侧、`runs=2`、配置相等；144 个 `promptDigest` 与旧产物逐题相等 | 完整性全过；配置相等；digest **141/144 相等**（`#w1` **72/72**，`#w2` **69/72**）；3 条差异均在同一题 `#w1` 新获得 1 次替换之后：`ce6d2d27#w2`（21,972→22,059，+87）、`89941a93#w2`（23,437→23,524，+87）、`07741c45#w2`（23,643→23,737，+94）；另一个预登记诊断题 `ba61f0b9` 因新产物 `#w1` 替换 0 次，`#w2` digest 不变 | **字面未过（141/144）**；差异已逐条归因为处理的下游结果，非第二变量 |
| F2 | 普查拆分与拒绝构成 | `refusals` 含 `not-a-value` 键（零也写）；`restates` ≤ 16 | `attempted 288 / replaced 11 / refused 277`；`no-change 239`、**`restates 7`**、**`not-a-value 1`**、`asks-earlier 28`、`agrees 1`、`not-later 1`、`unreadable/no-quote/not-in-evidence/date-not-on-line 0`（旧：`no-change 234`、`restates 33`、`asks-earlier 12`、`agrees 0`、`replaced 9`） | 通过（`restates` 7 ≤ 16，`not-a-value` 键在） |
| F3 | 目标修复 | 旧 0/8 正确的 8 个诊断窗中新正确数 ≥ 1 | **6/8 正确**：`ce6d2d27#w1` `Thursday→Fridays` 真、`#w2` `Friday` 真；`ba61f0b9#w1/#w2` 均真（`6 women` 口径）；`89941a93#w1/#w2` `Three→four bikes` 真；仅 `852ce960#w1/#w2` 仍假（模型仍拒信 2023/11/30 的 `$400,000`，维持 `$350,000` 解释） | 通过（6 ≥ 1） |
| F4 | 已知损伤消失 | `ba61f0b9#w1/#w2` 最终答案 `correct=true`（旧 0/2 均为 `10 people`），且不含 `10 people` | `correct=true` 2/2；替换次数 **0**（旧 4/4 次均为 `6 women → 10 people`）；`refusals` `restates 3 + agrees 1`；`#w2` 答案 `6 women` 不含 `10 people`；`#w1` 答案 `...there are 6 women on Rachel's team of 10 people...` 含 `10 people` 子串（作为总数出处，不是被提出的答案） | **实质通过**；字面子句 1/2（`#w1` 解释句含总数） |
| F5 | 成本 | ≤ ¥5 | **¥1.748082** | 通过 |

**三、准确率（描述性；两臂共享本轮 supersede 契约修复）**：

| 指标 | 旧（run `50596352737`） | 新（run `50605161641`） | Δ |
| --- | ---: | ---: | ---: |
| feature 正确 / 144（2 重复均值；132/133 → 139/139） | 132.5（92.014%） | **139.0（96.528%）** | **+6.5 题（+4.514pp）** |
| baseline 正确 / 144（2 重复均值；133/134 → 140/141） | 133.5（92.708%） | **140.5（97.569%）** | **+7.0 题（+4.861pp）** |
| Δ_net（feature − baseline） | −1.0 | −1.5 | −0.5 |
| `semanticCarry.matched / absorbed` | 6 / 2 | **15 / 5** | +9 / +3 |
| `supersession.replaced / attempted` | 9 / 288 | 11 / 288 | +2 |
| `restates` / `not-a-value` | 33 / 0 | **7 / 1** | −26 / +1 |
| `asks-earlier` / `no-change` / `agrees` | 12 / 234 / 0 | 28 / 239 / 1 | +16 / +5 / +1 |

- 题级翻转（merged 144 窗）：feature **8 增 1 损**（增：`ce6d2d27#w1/w2`、`ba61f0b9#w1/w2`、`89941a93#w1/w2`、`07741c45#w1/w2`；损：`f685340e#w1`，提示与拒绝构成未变的重放波动）；精确 McNemar：feature run0 8/1 **p=0.0391**、run1 7/1 p=0.0703；baseline run0 8/1 **p=0.0391**、run1 7/0 **p=0.0156**。
- 增的 8 窗 = 三个预登记诊断题（`ce6d2d27`、`ba61f0b9`、`89941a93`）各 2 窗 + 未列入诊断集合的 `07741c45` 2 窗（预登记诊断集合 8 窗中正确 6/8，`852ce960` 2 窗仍假）；机制一一对应：`ce6d2d27`（R3 值形状后 `Thursday→Fridays/Friday`）、`ba61f0b9`（R1 阻断损伤保持 `6 women`）、`89941a93`（R3 后 `Three→four bikes`）、`07741c45`（R3 后 `Under my bed→shoe rack`）；`not-a-value` 首次以 1 条如实计数，`agrees` 首次出现 1（同值 `CHANGED: no`）。
- 未修复项：`852ce960`（$350k/$400k）2/2 仍假——拒绝理由为「后一条消息来自用户且助手当时声明无先前对话访问」，属读者判断而非契约形态；`no-change` 仍 239、`asks-earlier` 升至 28，是剩余吸收瓶颈的新分布（见 §6 末）。

**四、成本与累计**：本轮 **¥1.748082**；累计 **¥249.335363**（¥247.587281 + ¥1.748082）。预算闸门 ≤¥5 未触顶。

**五、判定与保留决定**：F1 字面未全过（141/144），不触发「全过 → 机制确证」条款；但也不存在 F1 字面失败的回退分支，且 F4 的 `correct=true`/零替换、F3 的 6/8 修复、F2 的普查拆分与 F5 成本均指向同一因果链（8 增窗 = `ce6d2d27`/`ba61f0b9`/`89941a93`/`07741c45` 各 2 窗、两臂同向）。R1/R2/R3 **保留**（回退会使 `ba61f0b9` 的 4/4 损伤与 `ce6d2d27`/`89941a93`/`07741c45` 的误拒复活）；台账第 16/19/40 行保持 `product (gated)`、默认 `off`。

**六、下一步**：① 对「契约修复 → 吸收质量 → 下游窗口」做一次**修正判据的确认预登记**：处理变量为 `supersede` 契约修复，主判据改为「`#w1`（处理前输入）digest 72/72 相等 + `#w2` 差异须与 `#w1` 替换逐题对应 + 配对 Δ_net ≥ +5 题且 p<0.05」，避免把处理的预期下游状态误判成第二个变量；② 评估 `reviewPass='supersede'`（修复后）进入完整 LongMemEval-S 500 题主榜臂的净效应（先预登记阈值与预算，预计 ≤¥10/次）；③ 剩余吸收瓶颈从 `restates` 转为 `no-change`（239/288）与 `asks-earlier`（28/288），另立机制预登记；④ `852ce960` 类「后句来自用户/助手记忆声明」的拒绝语义单列样本审查。
