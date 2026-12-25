# 预登记：`P1` provider portability **V2**——同输入再派发一次（判据不变，预算按实测 reasoning 定价）

**Status:** 已登记，**派发前写死**；run id 在派发后回填 §6。

> 判据一个字不改：`P1` 仍是「同一 reader 等级、同一 500 题、提示字节逐字保持，跨供应商损失 ≤ 2.0 点」。
> V2 只处理上次派发（`51354405144`）两条未过的**准入判据的机器**：P1-a 的仪器（已修）与 P1-d 的预算（本次接上进程内闸）。

## 0. 一句话

第 2 次派发 `51354405144` 写出了 loss **1.30 点**（91.75% vs 93.05%，bar 2.0），但按 V1 预登记不采信：**P1-a** 读 499 identical / 0 differ / 1 missing（`46a3abf7` 被 glm-4.6 内容过滤四轮全拒，旧实现清空 prompt 槽位），**P1-d** 实付 **¥188.074525** > 上限 ¥140（reasoning 输出 7.48M vs 投影 2.10M，3.56×）。V1 §5.2 的「若要取得可采读数」列了三件事：仪器修复（已做，cortex `a189cdc7`）、预算按实测 reasoning 定价（本次：上限 **¥220** + 每分片进程内 `SpendCap` 预扣）、同输入派发一次。V2 就是这三件事。

## 1. 设计（与 V1 逐字相同，只有预算与执行机器的说明更新）

| 字段 | 对照（归档 `48098500569`） | 处理（V2 一次派发） |
| --- | --- | --- |
| 读者 `model` | `deepseek-chat` | **`zhipu:glm-4.6`**（唯一臂字段偏离） |
| 判官 `CORTEX_JUDGE_MODEL` | 跟随读者 | **钉住 `deepseek-chat`**（第二个声明偏离） |
| 其余臂字段 | 注册配置（`tools/arm-config-baseline.json` + `resolution: layered`） | **相同**（工作流字面量 21 项，`test_provider_portability_workflow.py` 双向绑定） |
| 人群 | LongMemEval-S 500 题（`limit=0`，`capability=all`） | **相同** |
| 重复 | 4（`ablation_runs=4`），temperature 0 | **相同** |
| 分片 | 无 | **`shards=8`**、`max-parallel: 4`（与 `51354405144` 相同） |
| 预算 | — | **`budget_cny=220`**（见 §4） |
| commit | `48098500569` 所在提交 | 派发时远端 `master`（含 `a189cdc7` 仪器修复与本次预算闸） |

`declared departures`：`model,judge`（合并作业 `readout-arm-run.py --registration --departs model,judge` 仍是门）。

## 2. 判据（与 V1 完全相同）

| # | 判据 | 阈值 | 未过后果 |
| --- | --- | --- | --- |
| **P1** | `lossPoints = accuracy(参考) − accuracy(处理)` | **≤ 2.0 点** | 记负结果与失败机制，不改默认 |
| **P1-a** | `promptIdentity.differ = 0` 且 `missing = 0`（500/500 `promptDigest` 逐字相等） | 成立 | 读数不作 `P1` 值 |
| **P1-b** | merge 后 `questionCount=500`、`runs=4`、`reader.model=zhipu:glm-4.6`、`judge.source=pinned`、`population.merged.shards=8` | 逐字成立 | 读数作废（不算负结果） |
| **P1-c** | merge job 注册门退出 0，且只有 `model,judge` 被报为已声明偏离 | 成立 | 先修配置再读 |
| **P1-d** | 实付 ≤ **220 CNY** | 成立 | 记 `stale`/`partial`，不事后改判 |

**P1-a 的仪器前提**（cortex `a189cdc7`）：reader 抛错时 `#completeReader` 的 catch 只清 `#lastRawOutput/#lastReview/#lastVote`（`#clearModelOutcome`），保留该题已发出的 prompt 与交付；`#enterRoute` 仍逐题 `#resetPerQuestion`；session 路由在 consult 前 `#recordEvidence(sessionTurns, assembled)`。被内容过滤拒答的题即使再次出现，其 digest 也在 `promptIdentity` 中。`thrown-reader-call.test.ts` 断言被拒题保留自身 prompt/交付、清空模型输出。

## 3. 可否证条款

- 一次派发，不看部分产物，不因结果再派第二次「找好读数」。
- 基础设施失败（某片 429 耗尽/超时/runner 死）允许按同一输入重派一次并记录，`shards`、输入与预算不变。
- **额度触顶是运行失败，不是读数**：每分片进程内 `SpendCap`（cortex `a120c9d6` + 本次在途预留修正）在请求**发出前**预扣，`spent + outstanding + reserve > cap` 抛 `SpendCapExceededError`（`retryable = false`）；该错误不是 harness 的逐题类，被 `runBenchmark` 原样重抛 → 该片退出非零 → merge 缺片失败 → 无读数。不自动重派，先报原因。
- 分片只改变答案在哪台机器上产生：merge 拒绝缺片/重叠/不同层。
- 判官与读者分开（钉 `deepseek-chat`）。

## 4. 成本：¥220 上限，按实测 reasoning 定价并按实测份额分片

**上限 220 = 上次实测 188.074525 + 17.0%**（reasoning 输出波动余量：completion 7.48M × 16 CNY/M 占账单约 64%，+17% 总余量对应 completion 约 +26%）。

上次逐片账单（run `51354405144`，`tools/provider-portability-shard-shares.json` 记录）：

| 分片 | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 合计 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 实付 CNY | 19.29 | 29.06 | 18.01 | 21.28 | 18.45 | 27.75 | 28.17 | 26.06 | **188.07** |
| 份额 | 0.1025 | 0.1545 | 0.0957 | 0.1132 | 0.0981 | 0.1475 | 0.1498 | 0.1386 | 1.000 |

**分片额度**（`tools/provider-portability-shard-caps.py --shards 8 --budget 220`，按分计、余数从最大片扣）：22.56 / 33.99 / 21.06 / 24.89 / 21.59 / 32.46 / 32.96 / 30.49，**合计 220.00**。份额按实测不按均分：片 1 与片 2 相差 1.61×（能力构成不同），均分 27.50 会卡住片 1、5、6、7。份额表按 8 片实测，工作流对其它分片数直接拒绝。

**进程内闸**：`CORTEX_SPEND_CAP_CNY` = 本片额度（`${{ matrix.cap }}`）；reader 与 judge 共享一个 `SpendCap`；每请求发送前按 `bytes/2` 的 prompt（cache-miss 价 4/0.8）+ `max(max_tokens, 8192) × reasoningFactor(1)`（输出价 16）预扣；**在途预留计入占用**（`workers=4` 并发下，仅看已结算会放过同批并发请求）；响应按 provider `usage` 结算（无 `usage`/读体失败/抛错保留预留）。`SpendCapExceededError` 不可重试（`retryable = false`，`cortex-ai/retry.ts` 不再空转梯）。

**投影门仍在**（`plan` 作业 `spend-projection.mjs --budget 220`，读 60.71 / 104.2 下界）：它是**下界**不是预算依据——上次 P1-d 正是按 2.10M completion 投影却实付 7.48M。真正的天花板是每分片进程内闸的和（220.00）。

## 5. 读数落点

- 派发完成后比较作业产出写 `cortex-docs/evidence/longmemeval/provider-portability-v2.json`（**新文件**），`P1` 验收行 source 随之指向它；`provider-portability.json` 原样保留为 `51354405144` 的 `stale` 记录。
- 若 P1 与 P1-a/b/c/d 全部成立 → `P1` 记 **pass**（研究读数达标，不改默认）；任一未过 → 如实记 `pass`/`fail`/`stale`，不事后改判据。

## 6. 结果

待派发（run id、merge/compare 结果、实付逐片表在完成后回填）。


## 7. 2026-12-25 口径修订（用户指令；本预注册原判据不改，V2 仍不派发）

产品所有者 2026-12-25 明确：`P1`（provider portability）的验收口径改为**契约级**——只要在契约上验证能够支持多 LLM Provider 并且可执行，绝不要求跑全量测评。落地为 `packages/cortex-eval/src/acceptance.ts` 的 `P1` gate：`providersCount ≥ 2`，来源 `cortex-docs/evidence/portability/guard-verification.json`，attest `probeCount=12, mustPassCount=6, repeats=5, violations=0`（run `51475524183`：`deepseek-chat` + `glm-4.6`，各 65 calls、12 probes × 5 repeats、受控回放 `as-measured → guarded → minimal`，`violations = 0`；两 run 合计 0.6861 CNY）。

本 V2 预登记的 500 题判据保持原文不变，仅作为**历史佐证**（`51354405144`：499/500 digest 相同、1.30pp 损失、实付 188.074525 CNY 超 V1 上限 ¥140，按 V1 判 stale）；V2 的 `budget_cny=220` 未使用，**不重派**。`P1` 现读 `2 ≥ 2 pass`；`release-signal` 为 `publishable: YES`。
