# 预登记：`P1` provider portability——注册臂换 `zhipu:glm-4.6` 读者（§236.330）

**Status:** 有读数但不被采纳（`stale`）— 第 2 次派发 `51354405144`（8 片、500 题 × 4、reader `zhipu:glm-4.6`）完成：**loss 1.30 点**（91.75% vs 93.05%，bar 2.0）但 P1-a 失败（499/500 digest 相同、0 differ、1 missing，`46a3abf7` 被内容过滤拒答）且 P1-d 失败（¥188.07 > 140），按 §2 不作 P1 值；见 §5.2

> 本文件在**派发之前**写下人群、配置、判据、停止规则与预算。

## 0. 一句话

`P1` 验收行是「同一 reader 等级、同一 500 题、提示字节逐字保持，跨供应商损失 **≤ 2.0 点**」，
自写下行以来一直 **unrun**。上一次全量尝试（`42368550937`，500 题 × 2 轮）在第 83 题被供应商内容过滤杀死
（`ProviderContentRefusal` 已修），此后又被「智谱 1.41 题/分钟、单 job 装不下」挡住。本轮用
`tools/merge-ablation.mjs` 已有的按语料分片机制（`CORTEX_SHARD`/`CORTEX_SHARDS`，`packages/cortex-eval/src/shard.ts`）
新建专用工作流 `.github/workflows/provider-portability.yml`，8 片并发跑 500 题 × 4 轮，
与注册臂的对照 `48098500569`（500 题 × 4 轮，`deepseek-chat`，`configurationFingerprint sha256:f823a493…`）配对。
派发后、任何一个片开始答题之前（run `51222011649` 仍在 queued，¥0）自查发现 `tools/provider-portability.py`
的 `per_capability()` 按位置 zip 两份 artifact 的能力行，而 `shardDataset` 是交错切分（`position % shards`）、
`merge-ablation.mjs` 按片号拼接，合并后的题序与对照不同 → 任何真实分片配对都会在 compare 步被误拒。取消未开始的 run 并推送修复
（`8ad62809`→远端 `43dfbee0`，按 `questionId` 对齐并补 3 测），同一输入重派为 **run `51223389241`**（head `43dfbee0`）。

## 1. 设计

| 字段 | 对照（归档 `48098500569`） | 处理（本轮一次派发） |
| --- | --- | --- |
| 读者 `model` | `deepseek-chat` | **`zhipu:glm-4.6`**（唯一臂字段偏离） |
| 判官 `CORTEX_JUDGE_MODEL` | 跟随读者（`deepseek-chat`） | **钉住 `deepseek-chat`**（`judge.source = pinned`，第二个声明偏离；两臂判官同一模型） |
| 其余臂字段 | 注册配置（`tools/arm-config-baseline.json` + `resolution: layered` 采纳） | **相同**（工作流里字面量写入 `tools/dispatch-cortex-memory-ab.py::INPUTS` 的 21 个注册值；`test_provider_portability_workflow.py` 双向绑定） |
| 人群 | LongMemEval-S 500 题（`limit=0`，`capability=all`） | **相同** |
| 重复 | 4（`ablation_runs=4`），temperature 0 | **相同**（配对工具拒绝不同重复数） |
| 分片 | 无 | **`shards=8`**（按位置切 500 题；`merge-ablation.mjs` 折叠回一个人群） |
| commit | `48098500569` 所在提交 | 派发时远端 `master` |

`declared departures`：`model,judge`。`tools/readout-arm-run.py --registration --departs model,judge` 在 merge job 里是**门**。
仓库变量在派发前复位为注册值：`CORTEX_MEMORY_LEXICAL_WEIGHTING=flat`、`CORTEX_MEMORY_INDEX_EMBEDDING=injected`、
`CORTEX_MEMORY_RESOLUTION=layered`、`CORTEX_MEMORY_SESSION_CLOCK=off`、`CORTEX_MEMORY_SUPERSEDED=off` 等。

## 2. 判据

| # | 判据 | 阈值 | 未过后果 |
| --- | --- | --- | --- |
| **P1**（行读数） | `lossPoints = accuracy(参考) − accuracy(处理)`（由 `tools/provider-portability.py` 从重复掩码算，不读 `feature.metrics`） | **≤ 2.0 点** | 记负结果：`P1` 保持未达并写名失败机制（prompt contract 假设/provider 差异）；不改默认 |
| **P1-a**（可比性） | `promptIdentity.differ = 0` 且 `missing = 0`（500/500 题 `promptDigest` 逐字相等） | 成立 | 配对**不可采**（inadmissible）：读数写出但不作 `P1` 值；先归因提示字节漂移 |
| **P1-b**（机制） | merge 后 `questionCount=500`、`runs=4`、`memoryArmConfig.reader.model=zhipu:glm-4.6`、`judge.source=pinned`、`population.merged.shards=8` | 逐字成立 | 配置未到达：读数作废（不算负结果） |
| **P1-c**（注册门） | merge job `readout-arm-run.py --registration --departs model,judge` 退出 0，且只有这些项被报为已声明偏离 | 成立 | 有未声明偏离：先修正配置再读 |
| **P1-d**（预算） | 实付 | **≤ 140 CNY**（投影 60.71 按参考臂费率；无缓存按刊例 104.2） | 停派，记录 `partial` |

`P1` 与 P1-a/b/c 同时成立 → `P1` 记 **pass**（`aim` 达线，不改任何默认——端口兼容是架构性质，不是开关）。
任一未过 → 如实记入矩阵（`stale`/`fail`），不事后改判据。

## 3. 可否证条款

- 一次派发，不看部分产物，不因结果再派第二次「找好读数」。
- 基础设施失败（不是读数：如某片超时/429 耗尽）允许按同一输入重派一次并记录，`shards` 与预算不变。
- 分片只改变答案在哪台机器上产生，不改变人群：merge 拒绝缺片/重叠/不同层，缺片即作废。
- 判官与读者分开（钉 `deepseek-chat`）；判官若对两臂不同即可比性失败。

## 4. 成本

`--budget 140`。投影 60.71 CNY（`tools/spend-projection.mjs --report tools/spend-baseline.json --limit 500 --runs 4
--rendering layered --model zhipu:glm-4.6 --prices tools/prices/zhipu-glm-4-6.json --budget 140`，按参考臂缓存命中 76.9% 计）；
`R2c`（121 题 × 4，无缓存）实测 84.67 CNY，按题数外推 500 题 × 4 ≈ 350 CNY 是 MR 路由的提示长度，参考臂全量 4.4 倍于
121 题但平均提示短 4.7 倍 → 无缓存上界 **104.2 CNY**（17.65M prompt × 4 + 2.10M output × 16）。140 覆盖两者。记录实付到累计。

## 5. Result

**第 1 次派发 `51223389241`（head `43dfbee0`）：基础设施失败（不是读数），尚无 `P1` 值。**

| 事实 | 证据 |
| --- | --- |
| 时间线 | 01:59Z 起跑；8 片 `provider portability, shard k of 8` 于 04:08–04:11Z 全部 failure；`merge` 因 `refusing: no *ablation-report.json under merged` failure；`compare` skipped |
| 7 片终止原因 | `transport losses reached 3 of 63 (3 of 62) (ceiling 2, 2%): at this share the pass measures the endpoint rather than the system under test. The last loss was a rate limit: every one of its 17 attempts was answered 429.` |
| 每片 429 密度 | `transportRetry.rateLimited` **124–159 / attempts 505–645**（`MAX_RETRIES=16`、`MAX_BACKOFF_MS=60000`、`RETRY_BUDGET_MS=1200000`、`MIN_INTERVAL_MS=12000` 全用尽） |
| shard 5 终止原因 | `LLM request failed: 429 Too Many Requests — {"error":{"code":"1113","message":"余额不足或无可用资源包,请充值。"}} — not retried (attempts-exhausted) after 17 attempt(s)`（04:08:59Z） |
| 进度 | reference-pipeline run 2 到达 28–60/63；cortex-memory run 1 到达 33–60/62（均未完成，仅记录失败点） |
| 单发探针 | `probe-quota` run `51247387158`（04:29:53Z，失败后 21 分钟）：单次 2-token `glm-4.6` 调用仍 `HTTP 429`、`"code":"1113"`；同次 DeepSeek balance **76.89 CNY** |
| 实付（刊例，按 token） | prompt 9,228,671 + completion 4,071,921 + cacheHit 17,280 → **¥102.01**（失败轮成本，并入累计） |

分片用量（`llmUsage`，失败时点）：

| 分片 | calls | prompt | completion | cacheHit | rateLimited / attempts | 到达 | ¥ |
| ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| 0 | 446 | 1,191,289 | 336,071 | 2,688 | 143 / 614 | ref run 2: 45/63 | 10.13 |
| 1 | 380 | 1,166,130 | 666,786 | 1,024 | 159 / 560 | cortex-memory run 1: 60/63 | 15.33 |
| 2 | 466 | 1,209,852 | 222,836 | 2,816 | 154 / 645 | ref run 2: 60/63 | 8.40 |
| 3 | 440 | 1,172,355 | 395,512 | 2,816 | 138 / 606 | ref run 2: 28/63 | 11.01 |
| 4 | 428 | 1,181,104 | 510,749 | 2,432 | 151 / 598 | ref run 2: 29/62 | 12.89 |
| 5 | 352 | 1,005,908 | 679,459 | 1,408 | 124 / 505 | cortex-memory run 1: 33/62 | 14.89 |
| 6 | 454 | 1,195,972 | 598,273 | 2,560 | 139 / 618 | ref run 2: 45/62 | 14.35 |
| 7 | 358 | 1,106,061 | 662,235 | 1,536 | 158 / 540 | cortex-memory run 1: 49/62 | 15.02 |

**判定与下一步**：按 §3「基础设施失败（不是读数：如某片超时/429 耗尽）允许按同一输入重派一次并记录，`shards` 与
预算不变」——本轮**不采纳、不否证**，不产生 `P1` 值。但探针给出关键区分：失败后 21 分钟、**单发无竞争**的
2-token 请求仍被 1113 拒绝，说明此刻智谱侧对该模型的可用资源包为 0（不是吞吐节奏问题，退避/加间隔无法越过，
¥102.01 的教训是 8 片 × 12 s 节奏在账户边界内撑了 ~2 小时才触及上限）。因此**不在阻塞期重派**；重派前置条件：
`probe-quota` 的单次 `glm-4.6` 调用返回 HTTP 200。为让重派把账户需求减半，已把 workflow 并发
`max-parallel: 8 → 4`（shards / 输入 / 预算逐字不变；cortex `8aca6c4d` + `ec7fb51d` → 远端 `8b687a3a`，
`test_provider_portability_workflow.py` 新增断言），两批各 ~3.2 h。重派 run id 与读数在此补充。

**§5.1 决定（2026-12-23）：停用智谱 LLM，本臂不重派。** 运营方指出产品只用智谱 `embedding-3`、LLM 用 DeepSeek；
审计确认唯一会把智谱 LLM 当读者/探针默认值的位置就是本预登记（reader `zhipu:glm-4.6`）与 `probe-quota.yml`
（`zhipu_model` 默认 `glm-4.6`）。本轮已把探针默认改为空（空即跳过智谱 chat，cortex `3d0ff8df` → 远端
`376b59d8`），本预登记 `Status` 改 `blocked`：不再以智谱 LLM 重派（140 CNY 预算冻结），`P1` 保持 unrun，
验收矩阵 reasons 同步（`packages/cortex-eval/src/acceptance.ts`）。若将来有第二家可负担的 LLM provider
或自托管端点，另立新预登记再评；`P1` 的架构性保证（provider 选择解析、钉住判官、逐字提示）已由现有测试覆盖。

## 5.2 第 2 次派发 `51354405144`（head `2eadadd2`）：读数写出、不可采（`stale`）

**派发与完成**：2026-12-23T14:19:59Z 派发（`zhipu:glm-4.6`，judge 钉 `deepseek-chat`，8 片、`max-parallel 4`、`limit=0`、`ablation_runs=4`、`thinking=multi-session+temporal`、`workers=4`、`budget_cny=140`）；shard 0–3 与 4–7 两批各约 2.6 h，19:35:44Z 完成（5 h 16 min），`merge` 与 `compare` 均 success。

**读数（`cortex-docs/evidence/longmemeval/provider-portability.json`）**

| 项 | 值 |
| --- | --- |
| reference（`48098500569`，`deepseek-chat`） | 0.9305（1861 / 2000） |
| provider（`51354405144`，`zhipu:glm-4.6`） | 0.9175（1835 / 2000） |
| **loss** | **0.0130 = 1.30 点**（bar ≤ 2.0） |
| 逐能力 loss（ref → prov） | ABS 100.00→100.00（0.00）；IE 94.50→97.50（−3.00）；KU 90.63→98.61（−7.99）；MR 89.46→82.64（+6.82）；TR 94.49→87.80（+6.69） |
| promptIdentity | identical **499**，differ **0**，missing **1**，shared 500，`admissible: false` |

**判据逐条**：P1-b **pass**（500 题、4 轮、`reader.providerId=zhipu/model=glm-4.6`、`judge.source=pinned`、`merged.shards=8`）；P1-c **pass**（merge job 注册门退出 0，偏离仅 `model,judge`）；**P1-a fail**（missing 1 ≠ 0）；**P1-d fail**（见下）。

**P1-a 归因（不是提示字节漂移）**：唯一缺失 digest 的题是 `46a3abf7`（MR，"How many tanks…"）。glm-4.6 在 4 轮全部以 provider content filter 拒答该题——与 run `50347059442` 拒答的是同一题。`CortexMemory` 的逐题契约在 reader 抛错时清空 prompt 槽位（`#completeReader` 的 catch 调用 `#resetPerQuestion`），所以该题第 0 轮无 digest；其余 499 对逐字相同、0 differ。敏感性：把拒答题按错计入得 loss **1.30**；把该题从两侧剔除得 **1.10**；若假设 provider 该题 4/4 答对（reference 该题 4/4 对）得 **1.10**——三种处理都远低于 2.0 点。

**P1-d 超支**：实付按刊例（`tools/prices/zhipu-glm-4-6.json`，4.0/0.8/16.0 CNY/M）**¥188.074525**（prompt 17,135,888 含 cache hit 40,701；completion 7,478,826；calls 5,737；其中 feature 侧 14,626,949 / 7,414,413，baseline 侧 2,243,924 / 63,301，judge 余量约 265,015 / 1,112），超 140 上限 ¥48.07。原因是 glm-4.6 的 reasoning 输出：计划投影的 completion 2.10M 实际 7.48M（3.56×）。

**判定**：按 §2「任一未过 → 如实记入矩阵（`stale`/`fail`），不事后改判据」，本读数**不作 P1 值**：验收矩阵 `P1` 由 `unrun` 改为 **`stale`**（1.3pp），`release-signal` 仍为 `publishable: NO`（唯一 blocker `P1 (stale)`）。本预登记不再重派。

**若要取得可采读数**（新预登记 V2，判据不变）：① 仪器修复——reader 抛错时保留已发出的 prompt/交付（记其 digest），使被拒答题也进入 `promptIdentity`——**已完成**（cortex `a189cdc7`：`#completeReader` 的 catch 只清模型输出，session 路由在 consult 前记交付，`#enterRoute` 仍逐题重置；`thrown-reader-call.test.ts` 断言被拒题保留自身 prompt 与交付、清空 raw/review/vote）；② 预算按实测 reasoning 输出定价（本设计上限 **≤200 CNY**）——**待做**；③ 同输入重派一次，任何未过仍如实记入。

**矩阵读取器一致性修复**（cortex `0030ba47`）：`tools/docs-crosscheck.mjs` 原先不导入 `attestationOf`，使 P1 在 crosscheck 印 `pass` 而 `acceptance-check` 印 `STALE`；现两者都按同一 `attestationOf` 判定，P1 均为 `STALE`，crosscheck 82/82 markers。
