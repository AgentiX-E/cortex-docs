# 预登记：`P1` provider portability——注册臂换 `zhipu:glm-4.6` 读者（§236.330）

**Status:** pending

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

（待派发后回填。）
