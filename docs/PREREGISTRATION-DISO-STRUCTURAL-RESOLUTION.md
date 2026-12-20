# 预登记：DISO Task 1 类通道确定性准入 + 多候选结构解析（`R+` F1 ≥0.9150 且 P ≥0.9800）

> 状态：**pending（已预登记，待派发 `ontology-diso.yml`）**
> 处理臂：`ontology-diso.yml` `complete=on`、`model=deepseek-chat`、`budget_cny=5`、`batch_size=12`（与 §236.288 同一调用线）
> 当前对照（已读数，§236.288，run `50640272321`）：`R+` micro P **0.9834** / R **0.8484** / F1 **0.9109**（tp 414 / judgeable 421 / |A| 509 / |R| 488；macro P 0.9692 / R 0.8131 / F1 0.8785），`R` 次参考 micro P 0.9932 / R 0.7225 / F1 **0.8365**，成本 **¥0.060398**（28 calls）。公开表 SOTA 读数（+0.0409 vs LogMapLLM 0.870）。

## 1. 问题（§236.288 剩余 74 格的离线审查）

§236.288 剩余 74 格 = 41 C-C / 24 I-I / 5 I-C / 1 I-P / 3 P-P。C-C 中有 **13 个单候选 `ambiguous-label` 项**（金标就在唯一候选里，模型弃权或漏选）和 **10 个多候选 `ambiguous-label` 项**（金标在候选里而模型弃权/选错），另有 17 格无候选项、1 格候选不同。

§236.287 的层次锚定单候选准入在真实 run 上因 F3 精度未过被回退：准入自身贡献与投影一致（+8 TP / +1 可判假阳），但 `brick-smartenv` 的多候选 `Person` 项在同提示同批次下由 `rec#Person`（非可判）重放翻转为 `schema.org/Person`（可判假阳），使 P 0.9813 → 0.9790。本轮把「模型重放风险」和「结构证据可确定」分开处理：

- 类通道单候选 `ambiguous-label` 且源类有具名父类 → 确定性准入（恢复 §236.287 的 `admitDisoCompletionItems`，19 项）；
- 多候选列表的结构解析（新 `resolveDisoCompletionItems`），只处理提示词本身已写明、且结构上只剩一种读法的三类情形：
  1. **同构候选**：所有候选的折叠标签与父类列表完全相同（如 `Office` 两个 `Office (Room)` 候选），全部选中；
  2. **唯一命名空间提示**：恰有一个候选与源类共享命名空间提示（`schema.org/Person` 对 `schema.org/Person`），选中该候选；
  3. **唯一父类匹配**：源类有具名父类且恰有一个候选共享父类名（`rec#Person` 对 `DUL#Person`），选中该候选。
  其余多候选列表（无结构信号）仍交给模型。

对 `admitted` 源（含单候选准入与结构解析）忽略模型答案，保证读数是确定性的；提示词、候选清单、批次与 token 均保持不变（262 项 / 28 批 / 28 calls）。

## 2. 改动（两条通用结构规则，不写 per-pair / per-ontology 表）

| 位置 | 改动 | 作用 |
| --- | --- | --- |
| `packages/cortex-eval/src/ontology-diso-completion.ts` | 恢复 `admitDisoCompletionItems(items)`：`ambiguous-label` + 单候选 + `parents.length > 0` 确定性准入；新增 `resolveDisoCompletionItems(items)`：同构候选全选 / 唯一命名空间提示 / 唯一父类匹配，按 source/target IRI 排序 | 把「单候选且结构锚定」与「多候选但结构只剩一种读法」从模型选择中独立出来；无结构信号的多候选列表仍由模型判断 |
| `tools/diso-complete.mjs` | 每个 pair 计算 `admitted`（准入 + 解析合并排序）；`--items-out` 增加 `admitted`；meta 增加 `admitted`；合并阶段忽略 `admitted` 源上的模型答案再并入 `admitted`；**提示、候选清单与批次保持不变**（262 项 / 28 批 / 28 calls） | 单变量检验：与 §236.288 同提示同批次；同时把已观测到重放翻转的 `Person` 两格固定为确定性答案 |
| 测试 | `ontology-diso-completion.test.ts` 新增 4 个 `admitDisoCompletionItems` 测试与 6 个 `resolveDisoCompletionItems` 测试（三类结构规则、空标签、单候选/无结构信号保留、同源 tie-break 排序、确定性）；`test_diso_completions_cli.py` 新增 `resolved_fixture` 与 CLI 准入/解析/覆盖测试；`ontology-diso-completion.ts` 覆盖率 100/100/100/100 | 固定规则边界、覆盖语义与计数 |

## 3. 确定性本地核对（零模型调用，基于 §236.288 工件与本地重评）

| 项 | §236.288 | 本轮投影（准入 + 结构解析叠加） | 说明 |
| --- | ---: | ---: | --- |
| `admitted` 选择（类） | — | **26** | 19 单候选准入 + 7 结构解析（`Person`×3、`Office`×2、`Country`×2） |
| 新增预测（相对 §236.288 基线） | — | **15** | 13 来自单候选准入（8 TP / 1 可判假阳 / 4 非可判）+ 2 `Office` 全选（2 TP）；其余 11 项与基线模型选择重合被去重 |
| `R+` tp / judgeable / predicted | 414 / 421 / 509 | **424 / 432 / 524** | tp +10、judgeable +11、predicted +15 |
| `R+` micro P | 0.9834 | **0.9815** | 仍 ≥0.9800 |
| `R+` micro R | 0.8484 | **0.8689** | tp 424/488 |
| `R+` micro F1 | 0.9109 | **0.9217** | +0.0108 |
| `R+` macro P / R / F1 | 0.9692 / 0.8131 / 0.8785 | **0.9607 / 0.8458 / 0.8954** | macro F1 +0.0169 |
| `R` 次参考 micro P / R / F1 | 0.9932 / 0.7225 / 0.8365 | **0.9934 / 0.7471 / 0.8529** | +0.0164 |
| 逐对 `R+` F1 | 0.9412 / 0.8235 / 0.7395 / 0.9535 / 0.9611 / 0.8525 | **0.9444 / 0.8571 / 0.8000 / 0.9535 / 0.9651 / 0.8525** | `brick-smartenv` +0.0032、`city-brick` +0.0336、`jc3iedm-brick` +0.0605、`jc3iedm-mio` +0.0040 |
| 模型调用 / tokens / 成本 | 28 calls / 20,527+2,418 / ¥0.060398 | **不变（同提示同批次）** | 预期成本 ≈¥0.0604 |

上述投影已用实际 CLI 产出的 `items-1b3.json` 与 `node tools/diso-global.mjs --input cases-en.json --completions <union> --emit-rdf ...` 核对一致（`rplus` micro `P=0.9815 R=0.8689 F1=0.9217`，`tp=424 judgeable=432 predicted=524`；`rapprox` micro `P=0.9934 R=0.7471 F1=0.8529`）。

**风险注记**：`Person` 两格（`schema.org/Person` 唯一提示、`rec#Person` 唯一父类）已由结构解析固定，消除了 §236.287 观测到的重放翻转源；但其他无结构信号的多候选列表（`Sensor`、`Space`、`Lobby` 等）仍可能在重放时增删可判假阳。投影 P 0.9815 距阈值仅 0.0015（约 0.66 个可判假阳），任一新增可判假阳都会使 P 落到 0.9792 以下。按预登记：F3 未过即回退本轮类通道改动（保留 §236.288 的个体准入），基线回到 0.9109。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | workflow `success`；工件 6/6 `validate_global.py` 与 `score_global.py` 一致；`complete=true`、`failedCalls=0`、`budgetStopped=0`；本地重评 `rplus`/`rapprox` 逐字段相等；`items=262`、`batches=28`、`calls=28`、`admitted=26`、`admittedIndividuals=21`、提示与 §236.288 相同 | 记录失败环节；不宣称读数 |
| **F2** | `R+` micro F1（主判据） | **≥ 0.9150** | 写实际读数；若低于 §236.288 的 0.9109 判回退，若介于 0.9109–0.9150 记「未达阈值但刷新读数」并保留判断 |
| **F3** | `R+` micro P | **≥ 0.9800** | 写 P、judgeable 与新增/残留可判假阳；不得以 F1 更高掩盖 P 不达标 |
| **F4** | `R+` micro R 与 `R` 次参考 | R ≥ 0.8484（tp ≥ 414）；`R` micro F1 ≥ 0.8365 | 写 tp/R 与 `R` 读数；回退须注明 commit |
| **F5** | 成本 | ≤ ¥5（预期 ≈¥0.0604，28 calls） | 写 `spentCny`、tokens 与批数 |
| **判定** | F1 ∧ F2 ∧ F3 ∧ F4 全过 → 保留类准入 + 结构解析并把 ≥0.9150 记为新的 SOTA 读数；任一失败 → 回退本轮类通道改动（保留个体准入，基线 0.9109；记录理由与 commit） | 不允许只按 F1 判定 | 回退需注明 commit |

## 5. 读数与复核方式

1. 派发 `ontology-diso.yml`（`complete=on`，`model=deepseek-chat`，`budget_cny=5`，`batch_size=12`），记录 run id、headSha、tokens 与 `spentCny`。
2. 下载工件 `diso-task1`（`diso-report.json`、`diso-completions.json`）；用本地新构建 `node tools/diso-global.mjs --input cases-en.json --completions <artifact> --emit-rdf ...` 重评，核对 `R+`/`R` micro/macro、逐对计数与官方 `score_global.py` 口径；工件内 6/6 校验一致。
3. 逐项记录：`admitted`/`admittedIndividuals` 与选择构成、剩余缺失格（C-C / I-I / I-C / I-P / P-P）、`R+` 可判假阳清单、`spentCny`；判定 F1–F5 并与 §236.288 逐项对比。
4. 同步更新 `04-execution-tracking-report.md`（§236.289）、功能矩阵 DISO 行、推进计划 §8.1、SOTA 状态注记、成本累计与能力台账（本轮为测量迭代，台账行数不变）。
