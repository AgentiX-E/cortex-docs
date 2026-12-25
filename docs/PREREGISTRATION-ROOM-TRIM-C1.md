# 预登记：把 `multi-session` 房间收到 35,000 字符，冲 `C1` ≤ 6,000（第 164 轮）

**Status:** pending — 派发前写死（第 164 轮，2026-12-25）；单一变量：`cortex_memory_max_prompt_chars` 的
`multi-session` 从 48,460 变为 35,000，500 题 × 4 轮双臂配对。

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
