# 11 · CoEvo-Mem / DCPM / RecMem 引入决策记录

> 日期：2026-12-19 · 详细计划：`docs/cortex设计优化和实现推进计划.md` · 调研：`docs/权威测评集与验收方法调研.md`
> 可复跑证据：`poc/p08-coevo-dcpm-recmem/`（`node run-all.mjs`，5/5 pass，无 LLM/网络）

## 决策

| 机制 | 决策 | 默认路径 | 依据（合成代理任务，非榜单准确率） |
| --- | --- | --- | --- |
| CoEvo-Mem 闭环（残差路由器 + 记忆信用 + 交替冻结） | 条件引入（opt-in 学习臂） | 关 | router-only 相对 static +53.0pp（p=3.37×10⁻⁸⁰，先验系统性失配世界）；alternating vs simultaneous +4.0pp（p=0.0308）；memory-only −0.8pp（p=0.125，不显著）[E1] |
| DCPM 双过程 + System2 异步归纳 | 分层引入（异步旁路） | 关 | supersedes +11.6pp、schema/intention +27.4pp、碰撞 +12.5pp（p 均 <1×10⁻³⁴）；隐式 23.0%→100%，span 0pp；不变量 6/6 [E2] |
| RecMem 定长槽压缩 + 流一致性 | 限定引入（长历史归档层构件，不入主检索） | 关 | 状态 2,096 B 恒定、decoder token 216（−82%）；L=10k hit@10 61.35% vs recent 68.87%（−7.52pp），对齐 61.81% 不翻盘；KL 最大 0.217 [E3] |

## 已落地实现（cortex 仓库）

- `packages/cortex-memory/src/coevolution/`：`AlternatingSchedule`、`GatedResidualRouter`、`propagateRelationCredit`、`CoEvoLoop`；`CortexMemoryOptions.coevolution` 与 `CortexMemory.coevolution()`。
- `packages/cortex-memory/src/induction/`：`InductionGraph`、`clusterPoints`/`clusterTwoStage`/`dualSpaceCollisions`、`NightlyInduction`；`CortexMemoryOptions.induction` 与 `CortexMemory.induction()`。
- `packages/cortex-core/src/archive/`：`RecurrentArchive`、`softmaxDistribution`、`kullbackLeibler`、`streamConsistency`；从 core barrel 导出。
- 测试：`archive.test.ts`(16)、`coevolution.test.ts`(24)、`induction.test.ts`(24)、`optin-reach.test.ts`(3)；新增源码四维覆盖率 100%。
- 手册：`USER-MANUAL.md` §6.1.4 与选项表已更新（manual:check 89/89）；包体/入口闭包预算按新读数重推导并记录。

## 未取证（诚实的缺口）

- 真实榜单（LongMemEval-S / LoCoMo / BEAM / PersonaMem-v2 / DolphinBench）上的准确率与成本增量：M5 未跑，需要预注册 A/B 与 API 预算。
- 仓库当前 LongMemEval-S 记录基线为均值 93.45%（93.00–93.80，7,346 tokens/题，`cortex/SOTA-BASELINE.md` §0）；与外部高位（约 94.4–95.6%，口径不一）的差距约 2.15pp，不得用合成效应直接折算。
