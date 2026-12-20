# 预登记：supersede 契约对齐与重述守卫（`review_pass=supersede`，`windows=2`，144 题/侧）

> 状态：**pending**——本文件在派发之前写定；读数写入 §6 后状态改为 `decided`。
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

## 6. 结果（待派发）
