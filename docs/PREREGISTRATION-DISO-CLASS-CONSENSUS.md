# 预登记：DISO 类通道确定性准入 + 多采样多数票解码（`repeat=3`，两次独立派发）

> 状态：**decided（run `50647161711` / `50647179834`；F1/F3/F4/F5 全过，F2 字面未过——两次仅差 1 个非可判对；按预登记记「多数票未完全稳定」并保留 R1/R2/R3，DISO Task 1 `R+` micro F1 **0.9217**，新 SOTA 读数）**
> 处理臂：`ontology-diso.yml`（`complete=on`、`model=deepseek-chat`、`budget_cny=5`、`batch_size=12`、`repeat=3`）
> 对照：基线 run `50640272321`（`R+` micro F1 **0.9109**，P 0.9834 / R 0.8484，tp 414 / judgeable 421 / |A| 509）与 §236.289 的单采样 run `50643182142`（P 0.9769 / F1 0.9174，已回退）
> 代码：`cortex` 恢复 `admitDisoCompletionItems` / `resolveDisoCompletionItems`（§236.289 原实现）并新增 `tools/diso-complete.mjs --repeat N` 多数票、`ontology-diso.yml` 的 `repeat` 输入
> 关联：`docs/PREREGISTRATION-DISO-STRUCTURAL-RESOLUTION.md` §6（§236.289 归因）、§236.290 剩余步骤表第 1 项（1b）

## 1. 问题（来自 §236.289 的逐对归因）

§236.289 的类通道确定性准入 + 结构解析离线投影为 **P 0.9815 / F1 0.9217**（相对基线新增 15 对 = 10 TP + 1 可判假阳 + 4 非可判），但实测 run `50643182142` 只有 P 0.9769 / F1 0.9174。两次 run 的输入完全相同（`items=262`、28 批、`temperature=0`、prompt tokens 均为 20,527），completion 仅差 4 token，却有 **8 对模型选择翻转**：

- `jc3iedm-mio` 丢 2 TP（`PERSON→contact#Person`、`PERSON→wordnet#Person`）+ 3 非可判（`Power_plant__hydroelectric/nuclear/thermal→PowerPlant`）；
- `jc3iedm-brick` 增 `LIGHT-4→Brick#Light`（非可判）；
- `thinkhome-brick` 增 `Campus→rec#Campus`、`Door→rec#Door`（2 可判假阳）。

结论：单次采样的模型重放方差足以吞掉 0.0015 的精度余量；确定性准入本身没有缺陷。本轮先稳定多候选决策，再恢复类通道准入。

## 2. 改动

| 位置 | 改动 |
| --- | --- |
| `packages/cortex-eval/src/ontology-diso-completion.ts` | 恢复 §236.289 的 `admitDisoCompletionItems`（单候选 `ambiguous-label` + 源类有具名父类）与 `resolveDisoCompletionItems`（同构候选全选 / 唯一命名空间提示 / 唯一父类匹配），与原实现逐字一致 |
| `tools/diso-complete.mjs` | 恢复类通道准入接线；新增 `--repeat N`（默认 1）：每个批次的同一提示调用 N 次，按 `(source,target)` 对计票，仅保留 `≥ floor(N/2)+1` 票的选择；`meta.repeat`、`meta.minorityDropped` 记录；N=1 与单采样行为逐字节一致 |
| `.github/workflows/ontology-diso.yml` | 新增 `repeat` 输入（默认 `'1'`）并传给 `--repeat` |
| 测试 | `ontology-diso-completion.test.ts` 32 测 + `ontology-diso-individuals.test.ts` 合计 `ontology-diso-completion.ts` 四维 100/100/100/100；`test_diso_completions_cli.py` 18 测（新增多数票：item 1 两票 b / 一票 a → 保留 b，item 2 两票保留，`minorityDropped=1`，三次提示逐字节相同；新增 `--repeat` 参数校验） |

## 3. 人群、规模与预算

DISO-OAEI 2026 Task 1 六对（`brick-smartenv`、`city-brick`、`jc3iedm-brick`、`jc3iedm-facility`、`jc3iedm-mio`、`thinkhome-brick`），262 个类/个体候选项、28 批；`repeat=3` → 84 次调用/次派发。单次投影成本 ≈ 3 × ¥0.0604 = **¥0.18**（重复提示命中前缀缓存时更低）；派发**两次独立运行**（A/B）验证多数票可复现，总预算 ≤ **¥1**。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 两次派发均 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`meta.complete=true`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=21` | 写失败原因；未完成不宣称判定 |
| **F2** | 可复现性 | 两次派发的最终 completions 对集合（排序后）**逐对相同**，且 `R+`/`R` 的 tp/judgeable/predicted/reference 计数相同 | 写逐对差异与计数差；不相同记「多数票未消除重放方差」 |
| **F3** | 目标指标（每次派发） | `R+` micro **P ≥ 0.9800**、**F1 ≥ 0.9150**、**R ≥ 0.8600**；`R` 次参考 micro F1 ≥ **0.8332** | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照；未过按判定处理 |
| **F4** | 无重放损伤 | 每次派发 `tp ≥ 424` 且 `judgeable ≤ 432`；`jc3iedm-mio` 的 `PERSON→contact#Person`、`PERSON→wordnet#Person` 两对均被选中；确定性新增对为 10 TP + 1 可判假阳（`brick-smartenv Region→DUL#Region`）+ 4 非可判 | 写逐对构成与丢失/新增对；出现额外可判假阳记「多数票未止住损伤」 |
| **F5** | 成本 | 每次派发 `spentCny ≤ ¥1`，两次合计 ≤ **¥2** | 写实测 token 与成本；超支记 partial |
| **判定** | F1 ∧ F2 ∧ F3 ∧ F4 ∧ F5 全过 → 保留 R1/R2/R3，DISO Task 1 `R+` micro F1 更新并记 SOTA 读数；F2 未过而 F3/F4 两次均过 → 记「多数票未完全稳定」但保留；F3 或 F4 未过 → 回退 R1/R2/R3（cortex revert 提交），基线保持 **0.9109** | — | 只按预登记判定，不事后改阈值 |

## 5. 读数来源与复核

1. 派发 `ontology-diso.yml` 两次（`complete=on`、`model=deepseek-chat`、`budget_cny=5`、`batch_size=12`、`repeat=3`），记录 run id、headSha、`diso-completions.json`、`diso-report.json`、官方 scorer 输出。
2. 对比两次派发的 completions 对集合与计数；逐对核对新增/丢失。
3. 回写本文件 §6（改 `decided` + run id）、`04-execution-tracking-report.md` 新节、`10-feature-verification-matrix.md` 对应行、`cortex/docs/ONTOLOGY-KERNEL.md` 与推进计划/SOTA 注记。

## 6. 结果（待派发）

**判定先行**：**F1 通过、F2 字面未过、F3 通过、F4 通过、F5 通过**——两次派发均 `success`、官方 scorer 6/6 与本地重评逐字段相等；两次 `R+` micro 均 **P 0.9815 / R 0.8689 / F1 0.9217**（tp 424 / judgeable 432 / |R| 488；|A| 524(A) 与 525(B)），macro P 0.9607 / R 0.8458 / F1 0.8954，`R` 次参考 micro 均 **P 0.9934 / R 0.7471 / F1 0.8529**（tp 455 / judgeable 458 / |R| 609）；两次 completions 只差 1 个非可判对（`jc3iedm-brick LIGHT-4→Brick#Light`，仅 B 有），按预登记判定「**多数票未完全稳定**」但保留 R1/R2/R3（类通道准入 + 结构解析 + 多数票解码），DISO Task 1 `R+` micro F1 由 0.9109 刷新为 **0.9217（+0.0517 vs LogMapLLM 0.870）**。

| # | 判据 | 阈值 | 实测（A / B） | 判定 |
| --- | --- | --- | --- | --- |
| F1 | 完整性与单变量 | 两次 `success`；官方 6/6 一致；`complete=true`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=21` | 全过；A：`selections=126`、`conflictsDropped=1`、`minorityDropped=2`、61,581+7,252 tokens；B：`selections=127`、`conflictsDropped=2`、`minorityDropped=1`、61,581+7,248 tokens；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地逐字段相等（`jc3iedm-brick` \|A\| 85 / 86） | 通过 |
| F2 | 可复现性 | 两次最终 completions 对集合逐对相同且计数相同 | 差 1 对：B 独有 `jc3iedm-brick LIGHT-4→Brick#Light`（非可判）；`R+`/`R` 的 tp/judgeable/reference 相同，predicted 524 vs 525 | **字面未过** |
| F3 | 目标指标（每次派发） | `R+` micro P ≥0.9800、F1 ≥0.9150、R ≥0.8600；`R` micro F1 ≥0.8332 | A/B 均 P **0.9815** / R **0.8689** / F1 **0.9217**；`R` micro F1 **0.8529** | 通过 |
| F4 | 无重放损伤 | 每次 tp ≥424、judgeable ≤432；`PERSON→contact#Person`、`PERSON→wordnet#Person` 均选中；确定性新增 10 TP + 1 可判假阳（`brick-smartenv Region→DUL#Region`）+ 4 非可判 | tp **424**、judgeable **432**；两对均选中；相对基线（tp 414 / judgeable 421 / \|A\| 509）A 新增 15 对 = 10 TP + 1 可判假阳 + 4 非可判，B 新增 16 对（多 1 非可判 `LIGHT-4`） | 通过 |
| F5 | 成本 | 每次 ≤¥1，合计 ≤¥2 | A **¥0.181178**、B **¥0.181146**，合计 **¥0.362324** | 通过 |
| 判定 | F2 未过而 F3/F4 两次均过 → 记「多数票未完全稳定」但保留 | — | F2 字面未过、F3/F4/F5 全过 | **保留 R1/R2/R3，SOTA 读数 0.9217** |

**一、读数与基线对比**：

| 指标（`R+` 为主） | §236.288 基线 | §236.289 单采样 | 本轮 A / B | Δ vs 基线 |
| --- | ---: | ---: | ---: | ---: |
| micro P | 0.9834 | 0.9769 | **0.9815 / 0.9815** | −0.0019 |
| micro R | 0.8484 | 0.8648 | **0.8689 / 0.8689** | **+0.0205** |
| micro F1 | 0.9109 | 0.9174 | **0.9217 / 0.9217** | **+0.0108** |
| tp / judgeable / predicted | 414 / 421 / 509 | 422 / 432 / 522 | **424 / 432 / 524（A）、525（B）** | tp +10、judgeable +11、predicted +15/+16 |
| macro P / R / F1 | 0.9692 / 0.8131 / 0.8785 | 0.9553 / 0.8445 / 0.8925 | **0.9607 / 0.8458 / 0.8954** | F1 +0.0169 |
| `R` micro P / R / F1 | 0.9932 / 0.7225 / 0.8365 | 0.9934 / 0.7471 / 0.8529 | **0.9934 / 0.7471 / 0.8529** | F1 +0.0164 |

逐对 `R+` F1：`brick-smartenv` 0.9444（17/18/18，pred 29）、`city-brick` 0.8571（15/16/19，pred 26）、`jc3iedm-brick` 0.8000（50/50/75，pred 85/86）、`jc3iedm-facility` 0.9535（41/43/43，pred 43）、`jc3iedm-mio` 0.9651（249/249/267，pred 265）、`thinkhome-brick` 0.8525（52/56/66，pred 76）。

**二、归因**：

- 多数票把 §236.289 中翻转的 8 对选择全部稳定：`jc3iedm-mio` 的 2 TP（`PERSON→contact#Person`、`PERSON→wordnet#Person`）两次均选中，3 个非可判 `Power_plant__*→PowerPlant` 两次均未选；`thinkhome-brick` 的 2 个可判假阳（`Campus→rec#Campus`、`Door→rec#Door`）两次均被否决。
- 相对基线新增 15 对（A）= **10 TP + 1 可判假阳（`brick-smartenv Region→DUL#Region`）+ 4 非可判**；B 多 1 个非可判对 `jc3iedm-brick LIGHT-4→Brick#Light`，不影响 tp/judgeable。
- 精度仍低于基线 0.9834（0.9815，−0.0019），来自确定性新增的 1 个可判假阳（`Region→DUL#Region`）；召回 +0.0205、F1 +0.0108。

**三、交付与成本**：cortex 提交 `fd9f7828`（远端 `8dd4b45c`）：恢复 `admitDisoCompletionItems`/`resolveDisoCompletionItems`、`tools/diso-complete.mjs --repeat N` 多数票与 `ontology-diso.yml` 的 `repeat` 输入；`census` 基线随 `cb39a1ed`（远端 `1270d1bf`）记录两个恢复导出；`ontology-diso-completion.ts` 四维 100/100/100/100，`test_diso_completions_cli.py` 18 测。本轮 **¥0.362324**（¥0.181178 + ¥0.181146），累计 **¥271.779198**。

**四、剩余**：共识后 `R+` 剩余缺失格 **64**（31 C-C：13 in_cand / 17 no_cand / 1 cand_diff；24 I-I：16 in_cand / 8 no_item；5 I-C；3 P-P；1 I-P）。
