# 预登记：把 `multi-session` 房间收到 35,000 字符，冲 `C1` ≤ 6,000（第 164 轮）

**Status:** decided — **adopted**（第 165 轮，2026-12-25）；对照 `51794300574` / 处理 `51813616563`（同 head
`06330e61`，500 × 4）；T1–T5 全过，读数为 `C1` **5,939.1**、`S1` **93.25%**。单一变量：
`cortex_memory_max_prompt_chars` 的 `multi-session` 从 48,460 变为 35,000。

> 本文件在**派发之前**写下人群、配置、判据、停止规则与预算，是 `cortex/docs/PREREGISTRATION-ROOM-TRIM-C1.md`
> 的中文工作副本。只测一个变量：六路房间表里 `multi-session` 一格（48,460 → 35,000），其余五条路由与
> 其余臂字段逐字相同、同一 commit、LongMemEval-S 500 题 × 4 轮。读数回填前本节以下不改阈值。

## 0. 一句话

`C1` 在 §13.384 采纳 `evidence-blocks-compact` 之后读 **6,619** prompt token/题/轮（`51767211533`，500 × 4），
距 6,000 的 aim 还差 **619 token**。§15 已用算术关掉渲染家族（连 header 全删也只到 6,752），§13.384 把这条
路花完了。剩下的路只有一条——房间：本预登记问，**把 `multi-session` 房间从 48,460 收到 35,000 字符**
（一个声明字段，其余五条路由不动），能否把 `C1` 压到 6,000 以下、同时五条能力门全过、配对准确率损失
留在 §15 定价的界内？

## 1. 既有读数（都不是本轮结果）

| 事实 | 读数 | 出处 |
| --- | --- | --- |
| 注册臂（compact 合约，500 × 4） | pooled **93.75%**；多数票 472/500 = 94.40%；**6,619.1** token/题/轮；`MR` 91.12%（110.25/121） | run `51767211533`，`cortex-docs/evidence/longmemeval/{categories,cost}.json` |
| 2026-12-12 构建的房间两个端点（compact 之前，`evidence-blocks-unsourced`） | 对照 `48934124252` **92.95%** @ **7,333.6** token；全路由 24,000 处理 `48941029998` **91.65%** @ **5,722.4**；配对 **−1.30 点**（多数票，精确 McNemar p = 0.031），`MR` 89.88% → 83.68%（**−6.20 点**） | `cortex-docs/evidence/longmemeval/room-24k.json` |
| 六路房间表（`S16` 对） | `multi-session` 48,460、其余五条 24,000，对 `S9` 配对 **−1 题**、7,448 token | `cortex-docs/evidence/longmemeval/route-room.json` |
| compact 下的字符斜率 | 121 条 `multi-session` 题上每字符 **0.230** token → 摊到 500 题是 **0.0557 token/题/字符房间** | `cortex/docs/COST-AND-ACCURACY.md` §18：`room-24k.json` 实测 0.0659 按 §13.384 在 `MR` 上测得的 −14.22% token 份额缩放 |
| 准确率兑换率 | **0.835 点 / 1,000 token**（§15）；12-12 端点给 0.81 点 / 1,000 token（1.30 / 1.611） | `COST-AND-ACCURACY.md` §15 与 `room-24k.json` |

## 2. 设计与算术预测

| 字段 | 对照 | 处理 |
| --- | --- | --- |
| `cortex_memory_max_prompt_chars` | 注册六路地图 `abstention:24000,assistant:24000,flat:24000,knowledge-update:24000,multi-session:48460,temporal:24000` | 同一地图，**`multi-session:35000`** |
| 其余臂字段 | `tools/arm-config-baseline.json` 逐字 | 逐字相同 |
| 人群 | LongMemEval-S **500 题** × **4 轮**（`capability=all`、`limit=0`、`ablation_runs=4`） | 同 |
| commit / head | 派发时远端 `master` | **同一 commit**（`--pair-with` 强制） |
| 读者 / 判官 | `deepseek-chat` / `deepseek-chat`（判官固定，temperature 0） | 同 |

`declared departures`：处理臂写 `cortex_memory_max_prompt_chars`；对照臂零偏离（注册配置的复现）。

compact 渲染下 121 条 `multi-session` 题平均交付 **47,935** 字符，最少也在 42,345，所以 35,000 的房顶
对这 121 条全部生效，且削减量正好是差值。

| `multi-session` 房间 | 每条 MS 题少交付字符 | 预测省 token/题/轮 | 预测 `C1` | 预测 `S1` | 预测 `S3`（`MR`） |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 48,460（注册） | — | — | 6,619 | 93.75% | 91.1% |
| 37,000 | 10,935 | 609 | 6,010 | 93.17% | 88.35% |
| **35,000（本预登记）** | **12,935** | **720** | **5,899** | **93.06%** | **87.84%** |
| 24,000 | 23,935 | 1,333 | 5,286 | 92.48% | 85.05% |

准确率一列是 12-12 端点按字符线性外推（1.30 点 / 24,460 字符），`MR` 一列是 −6.20 点 / 24,460 字符。
两列都是外推，所以下面的判据不按预测值卡死。

## 3. 判据

读法：题级多数票（500 题，4 轮多数）与逐轮 pooled 都报；成本是 feature 侧 `promptTokens` 除 500 题除
4 轮（含重试），与 `C1` 同一除法。

| # | 判据 | 阈值 | 判定 |
| --- | --- | --- | --- |
| **T1**（成本 aim） | 处理臂 `promptTokens`/题/轮 | **≤ 6,000** | 只有成立才采纳 |
| **T2**（能力门） | 处理臂 `S1` ≥ 91.0、`S2` ≥ 85.0、`S3` ≥ 85.0、`S4` ≥ 94.0、`S5` ≥ 80.0 | 全过 | 任一门不过：否决 |
| **T3**（配对损失界） | 处理 − 对照：pooled 差 ≥ **−1.5 点**，**且** 多数票净题 ≥ **−8 题** | 双过 | 不过：否决，保留 48,460 |
| **T4**（机制） | 同 head、500 × 4；`memoryArmConfig.maxPromptCharsByRoute` 只差 `multi-session`；379 条非 MS 题 `promptDigest` 两臂全同；121 条 MS 题 digest 全不同；这 121 条平均 `deliveredPromptChars` = 35,000 ± 1% | 逐字成立 | 任一不成立：读数作废，不算负结果 |
| **T5**（预算） | 每臂实付 | **≤ 20 CNY**（两臂 ≤ 40） | 触顶即停 |

**采纳规则（T1–T5 全过才执行）**：从处理臂产物重录 `tools/arm-config-baseline.json`（
`dispatch.cortex_memory_max_prompt_chars` 记 `multi-session:35000`）；用处理臂产物经各自工具重读
`categories.json`、`cost.json`、`evidence-budget.json`；`S1`–`S5` 与 `C1` 换成处理臂读数（`C1` 届时
达成 6,000 的 aim）；`packages/cortex-memory/src/rooms.ts` 的 `REGISTERED_ROOMS['multi-session']` 改为
`35_000`；§10.3 与 `USER-MANUAL` 的房间表同步。

**否证条款**：T1 不过而 T2–T5 全过 → 斜率被高估，这一刀到不了 6,000，本登记下不再派第二个切点；
T2 或 T3 不过 → 否决这一刀，保留 48,460，读数记为「这个臂上房间的价格」；T4 不过 → 作废；
两臂各一次派发，不看部分产物，不派第三次。

## 4. 成本与派发

- 对照臂：`CORTEX_JUDGE_MODEL=deepseek-chat python3 tools/dispatch-cortex-memory-ab.py --budget 20`（默认值即注册配置）。
- 处理臂：`--set cortex_memory_max_prompt_chars=abstention:24000,assistant:24000,flat:24000,knowledge-update:24000,multi-session:35000,temporal:24000 --budget 20 --pair-with <对照 run id>`。
- 预估每臂 **¥8–13**（compact 对两臂实付 ¥10.20 / ¥13.23，含双侧与判官）；两臂硬上限 **¥40**。
- 离线复核 0 CNY。

## 5. 中止记录（2026-12-25），无结论

对照臂 **`51794300574`** 在 head `06330e61` 完成（`capability=all`，500 题 × 4 轮）：pooled 1,871/2,000
= **93.55%**（四轮 467 / 465 / 471 / 468），题级多数票 467，**6,621.5** prompt token/题/轮，`MR` 89.67，
刊例花费 **9.99 CNY**；是注册 compact 合约的忠实复现，作为本对对照臂。

处理臂 **`51803596155`** 在同 head `06330e61` 派发（spend-shape 修复提交推进了 `master`，派发时短暂把
`master` 回退到对照臂提交再恢复；该 run 的 `revision.sha` 为 `06330e61`）。它在 **15:36:59Z、第 4018 次调用**
以 **`402 Payment Required -- Insufficient Balance`** 死亡，停在第 3/4 轮（`run=2 q=224/500`）；共 4,015 次
调用、prompt 10,167,667（前缀缓存命中 8,505,399，**83.7%**）、completion 1,007,091 —— 按刊例 **8.05 CNY**
（约 2.44/4 轮）。上传的 partial 为 59 KB，只有答案、无判分。失败后的 quota 探针读到账户 **-0.06 CNY、
`is_available: false`**。

根因在投影而不是单价：闸门按热缓存复跑 `51794300574`（9.99 CNY、93.4% 命中）定价，而本臂改了 121 条
`multi-session` prompt，前缀缓存按 prompt 键存放。partial 外推全程 **13.19 CNY**，与 compact 合约首轮账单
（`51767211533`，13.23 CNY、82.2% 命中）相差 0.3% 以内。`cortex/docs/COST-AND-ACCURACY.md` §21 记录事故与修复：
`renderings.shapes.layered` 改为按首轮定价（13.23 CNY），闸门届时会比对 13.23，而派发时余额 13.34 只高 0.11。
账户现已耗尽，未充值前不能再派付费任务。

**未读任何判据**：T1–T5 均未评估——无判分的 partial 不算读数，且一次没产出任何东西的中止不消耗「两臂各一次」
的计数。本登记保持 `pending`；对照臂 `51794300574` 仍是 head `06330e61` 的对照。充值 **≥ 20 CNY**
（13.23 加账户实际面对的溢价余量）后的续跑是：同 head `06330e61`、同 `--set`、`--pair-with 51794300574`
再派一次处理臂，写读数前先把 run id 补进本节。


## 6. 结果（2026-12-25 第 165 轮）：T1–T5 全过，采纳

充值后（quota 探针 `51813088533` 读到 **199.93 CNY**、`is_available=true`）在 head `06330e61` 以同 `--set`、
`--pair-with 51794300574` 重派处理臂，run **`51813616563`** 成功（约 49m54s，2,000 次作答，4 轮完整）。配对仍
同 head、500 × 4；对照 `51794300574` / 处理 `51813616563`。

| 读数 | 对照 `51794300574` | 处理 `51813616563` | 差 |
| --- | ---: | ---: | ---: |
| pooled 准确率 | 93.55%（467/465/471/468） | 93.25%（463/465/470/467） | −0.30 点 |
| 题级多数票 | 467 | 463 | −4（up 5 / down 9，McNemar p = 0.424） |
| `C1` token/题/轮 | 6,621.5 | **5,939.1** | −682.4（−10.3%） |
| 121 条 `multi-session` 平均送达字符 | 47,935.3 | 34,894.4 | −13,040.9 |
| 刊例花费（含判官） | 9.6193 CNY | 9.3008 CNY | 18.9201 CNY（一对） |

| 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- |
| T1 成本 aim | 处理臂 `promptTokens`/题/轮 ≤ 6,000 | **5,939.1**（0.99x） | pass |
| T2 能力门 | `S1` ≥ 91.0、`S2` ≥ 85.0、`S3` ≥ 85.0、`S4` ≥ 94.0、`S5` ≥ 80.0 | `S1` 93.25、`S2` 89.24、`S3` 89.46、`S4` 94.29、`S5` 100.00 | pass |
| T3 配对损失界 | pooled ≥ −1.5 点且多数票 ≥ −8 题 | −0.30 点 / −4 题 | pass |
| T4 机制 | 同 head 500×4；379 条非 MS digest 全同；121 条 MS 全不同；MS 平均送达 35,000 ± 1% | 379 全同 / 121 全不同；平均 **34,894.4**（max 34,999） | pass |
| T5 预算 | 每臂 ≤ 20 CNY | 9.6193 / 9.3008 | pass |

- **预测 vs 实测**：预登记外推 `C1` 5,899、`S1` 93.06%；实测 **5,939.1 / 93.25%**（差 40 token、+0.19 点），
  斜率与损失界都被高估了一点点。
- **机制**：379 条非 MS prompt 字节相同（T4），`TR`（95.08 → 94.29）与 `KU`（90.28 → 89.24）的移动是重复抽样的
  噪声；改了 prompt 的 `MR` 只动 −0.21 点（89.67 → 89.46）。
- **采纳落地**：从处理臂重录 `tools/arm-config-baseline.json`（run `51813616563`，accuracy 0.9325，
  promptTokensPerQuestion 5939，指纹 `sha256:7506a2c3…`）；`arm-adoptions.json` 追加 `retired` 行
  （`maxPromptCharsByRoute`，`retiredBy 51813616563`）；`REGISTERED_ROOMS['multi-session'] = 35_000`；§10.3 新增
  §13.385；`categories/cost/evidence-budget` 三件证据经各自工具从处理产物重读；`S1` 93.25%、`C1` **5,939** 达标，
  `S16` 记 5,939、`C1` 的 `onMiss` 改写，aim 缺口由 6 条缩到 5 条（`R1`、`S7`、`S8`、`S17`、`S11`）。
- **成本**：本轮刊例 **¥18.920072**（处理 9.3008 + 对照 9.6193）；`T1` 成立，否证条款不触发，不再派第二个切点；
  处理臂缓存命中 93.95%（派发投影 13.23，实际 9.30）。
- **无第三臂**：两臂各一次，不读部分产物。
