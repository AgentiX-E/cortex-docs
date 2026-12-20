# 预登记：MemoryAgentBench FactConsolidation L4 仪器（确定性聚合，多跳 ≥28%，¥0）

> 状态：**decided（本地确定性运行，全部判据通过；L4 仪器已接入，能力台账第 44 行 `instrument`）**
> 处理臂：`tools/memory-agent-bench.mjs --input conflict-resolution.json`（无模型调用、无 Runner 派发）
> 数据：`ai-hyz/MemoryAgentBench` `Conflict_Resolution` 8 行 × 100 题（`factconsolidation_sh/mh` × 6k/32k/64k/262k），由 `tools/mab-prepare.py` 从公开 parquet 导出
> 对照：论文/公开表最佳记忆系统单跳 54%、多跳 ≤28%；确定性聚合（抽出候选、取最大序号、代码判）单跳 78.0%（gpt-4o-mini）/94.8%（gpt-4o）、多跳 30.2%/51.5%

## 1. 问题与仪器定义

LongMemEval-S 的 KU 只有 72 题（分辨率地板 11.05 pp），需要第二台独立仪器测同一能力（冲突解决/知识更新）。MemoryAgentBench FactConsolidation 给出编号事实池（序号越大越新）与单跳/多跳问题，金标是关系链上最新事实的值；它正好把「读最新值」变成确定性聚合问题。

仪器实现为纯函数（`packages/cortex-eval/src/memory-agent-bench.ts`）：

- **事实解析**：把编号事实按模板词表解析为 `(serial, subject, relation, object)`，覆盖 37 条固定/角色/世界级模板；
- **合并**：同一 `(subject, relation)` 多事实时，`newest` 保留最大序号、`oldest` 保留最小序号（对照臂），并构建关系图（`spouse` 对称）；
- **问答**：在问题中匹配实体提及与关系线索（长度优先、非重叠），从末两个实体提及出发枚举不重复关系的长度 ≤3 链，按线索权重打分取最优链终点；
- **判分**：官方 `normalize_answer` 归一化、exact match、substring 与 token-F1；
- **零模型调用、零成本、可重复**：同一输入两次运行输出逐字节相同。

## 2. 改动

| 位置 | 改动 |
| --- | --- |
| `packages/cortex-eval/src/memory-agent-bench.ts` | 新增 L4 仪器：`parseMabFacts` / `consolidateMabFacts` / `findMabCues` / `findMabEntities` / `answerMabQuestion` / `normalizeMabAnswer` / `mabExactMatch` / `mabSubstringMatch` / `mabF1` / `scoreMabRow` / `scoreMabDataset`；21 测覆盖四维 100/100/100/100 |
| `tools/memory-agent-bench.mjs` | CLI：读 JSON 行集、打印逐行与 pooled 指标、`--out` 写报告（meta `modelCalls=0`、`costCny=0`）；5 个 pytest 覆盖输出/标量答案/畸形输入/用法/导出脚本 |
| `tools/mab-prepare.py` | 从公开 parquet 导出 `source/context/questions/answers` 四列 JSON（数据不入库） |
| `tools/product-capability-declarations.json` + `docs/PRODUCT-CAPABILITY-LEDGER.md` | 新增第 44 行 `instrument`（`scoreMabDataset`，`memory-agent-bench.ts`，`registeredArmReach: never`）；台账 **44 行 = 32 product（10 gated）/ 2 blocked / 10 instrument / 0 gap** |
| `tools/export-census-baseline.json` + `tools/rebuild-export-census-baseline.py` | 新组 `memory-agent-bench-instrument-api`（21 个导出，理由已记录）；`admitDisoIndividualCompletionItems` 归入 DISO 组 |

## 3. 读数（本地确定性运行，¥0）

| 分组 | newest exact | newest F1 | oldest exact（对照） | 差值 |
| --- | ---: | ---: | ---: | ---: |
| 单跳 SH（4 行 / 400 题） | **84.50%**（338/400） | 0.8450 | 26.25%（105/400） | **+58.25 pp** |
| 多跳 MH（4 行 / 400 题） | **50.75%**（203/400） | 0.5095 | 0.00%（0/400） | **+50.75 pp** |
| 合计（8 行 / 800 题） | **67.63%**（541/800） | 0.6772 | 13.13%（105/800） | +54.50 pp |

逐行 `newest` exact / F1 / 解析事实 / 未命中（no-entity / no-cue / no-path）：`mh_6k` 65/0.6500/455/0,3,2；`mh_32k` 49/0.4950/2310/1,2,4；`mh_64k` 59/0.5929/4580/0,2,1；`mh_262k` 30/0.3000/18332/1,4,6；`sh_6k` 84/0.8400/455/0,14,2；`sh_32k` 90/0.9000/2310/0,7,1；`sh_64k` 80/0.8000/4580/0,11,7；`sh_262k` 84/0.8400/18332/1,13,1。事实解析 **51,354 / 51,354（100%）**；两次运行报告逐字节相同。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| F1 | 完整性与零成本 | 8/8 行、800/800 题、事实解析 ≥99%、`modelCalls=0`、`costCny=0`、重复运行逐字节一致 | 8 行 / 800 题；解析 51,354/51,354（100%）；两次输出 `cmp` 相同；0 模型调用 | 通过 |
| F2 | 单跳 SH exact | ≥54%（公开最佳记忆系统）；目标 ≥78%（确定性聚合 mini） | **84.50%** | 通过 |
| F3 | 多跳 MH exact | ≥28%（论文最佳）；目标 ≥30.2%（确定性聚合 mini） | **50.75%** | 通过 |
| F4 | 冲突解决对照 | newest − oldest：SH ≥20 pp 且 MH ≥10 pp | SH +58.25 pp、MH +50.75 pp | 通过 |
| F5 | 工程质量 | 新文件四维 100/100/100/100；CLI 测试通过；台账第 44 行 `instrument`；`census:check` 与 `ledger:check` 通过；不改变产品行为 | 21 测四维 100%；5 个 CLI 测试通过；台账 44 行；两项 gate 通过 | 通过 |
| 判定 | F1–F5 全过 → L4 仪器接入并记入台账；任一失败 → 修正后重跑（¥0） | — | 全过 | **接入** |

## 5. 结论与边界

- L4 仪器已接入：`newest` 单跳 84.50%、多跳 50.75%，显著高于论文最佳记忆系统（54% / ≤28%）与 oldest 对照（26.25% / 0%），证明仪器测到的是序号合并机制而非表面匹配；多跳 50.75% 高于确定性聚合 mini 的 30.2%，略低于 4o 的 51.5%。
- 这是**仪器**不是产品读数：它使用确定性模板解析与图遍历，不调用模型，不能与 LLM 记忆系统的端到端分数直接比较；它给出的是冲突解决机制在同一数据上的可复跑参考与失败分解（no-cue / no-path）。
- 下一步：① 1b DISO 重放稳定性 + 零可判假阳子集；② 1c DISO 24 I-I；③ #2 supersede 吸收率路径；④ #3 需新重排 backend/key。
