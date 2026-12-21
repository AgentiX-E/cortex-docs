# 预登记：DISO Task 1 同一目标被多个 `token-overlap` 来源争用时保留最相近来源

> 状态：**decided（负结果：F1/F5 通过，F2/F3/F4 未过 → 按预登记回退机制，发布读数保持 0.9297；见 §6）**。
> 处理臂：`ontology-diso.yml`（`complete=on`、`model=deepseek-chat`、`budget_cny=5`、`batch_size=12`、`repeat=3`、`class_context=none`）。
> 对照：run `50711306822`（`deepseek-chat`、`choices`、`repeat=3`；`R+` micro P **0.9840** / R **0.8811** / F1 **0.9297**，tp 430 / judgeable 437 / |A| 537 / |R| 488；macro P 0.9656 / R 0.8663 / F1 **0.9087**；`R` 次参考 micro P 0.9957 / R 0.7668 / F1 **0.8664**，tp 467 / judgeable 469；84 calls、61,581 + 7,246 tokens、¥0.18113；`extraChoice=3`、`conflictsDropped=5`、`minorityDropped=1`）。
> 关联：`packages/cortex-eval/src/ontology-diso-completion.ts` 的 `resolveDisoTokenOverlapTargets`（新增）、`tools/diso-complete.mjs`（合并后调用并记录 `meta.tokenOverlapDropped`）。

## 1. 问题

`R+` 上剩余 7 个可判假阳（6 个 completion + 1 个词法基线 `city-brick unitYear→YR`）里，`jc3iedm-facility` 的这一对来自 `token-overlap` 规则的固有歧义——同一个目标类被两个来源类按不同 Jaccard 分数同时命中（run `50711306822` 的归档选择与 `/tmp/diso-data/items.json`）：

| 来源类标签 | 候选（唯一） | Jaccard | 终局 |
| --- | --- | ---: | --- |
| `Depot, ammunition` | `Ammunition Depot`（`ont00000220`） | **1.000** | **TP** |
| `Depot, missile ammunition` | `Ammunition Depot`（`ont00000220`） | **0.667** | **可判假阳** |

两个条目各只有一个候选（单候选 `token-overlap`，`ncand=1`），解析器对单候选无从收敛；模型对两条都选了 `a`。候选清单已经按 Jaccard 排序，但排序只作用于同一 item 内部，没有在"两个来源争同一个目标"时使用的比较。这正是 §236.297 的"词法邻域单选契约收敛"没有覆盖到的那一半：那次规则只处理"同一 item 多选"，没处理"跨 item 同目标竞争"。

其余 6 个可判假阳不属于这一类（`ambiguous-label` 同标签列表 4 个、2 个单候选 `ambiguous-label` 确定性准入、1 个词法基线），本轮不动。

## 2. 机制（单变量：解析出终局选择之后，同目标的 `token-overlap` 竞争按 Jaccard 收敛）

`packages/cortex-eval/src/ontology-diso-completion.ts` 新增纯函数 `resolveDisoTokenOverlapTargets(items, selections)`，并在 `tools/diso-complete.mjs` 逐例合并完选择（确定性准入 + 个体 + 模型 + 多数票，且已剔除词法区冲突）**之后**调用它：

1. 只收集 `rule === 'token-overlap'` 的类 item，按 `source` 建索引。
2. 把该例已接受的选择按 `target` 分组；对每条选择计算"item 的源标签 token 集 vs 该候选标签 token 集"的 Jaccard（与候选生成同一套 `tokenSet` 分词与拼写折叠）。
3. 仅当一个目标组**至少 2 条选择、且组内每条选择都来自 token-overlap item 且目标在该 item 的候选清单内、且唯一一条的相似度严格最高**时，丢弃其余选择，写回该最高相似度的一条。
4. 平手、混合规则组（含 `ambiguous-label`/个体/候选外的目标）、单条选择：**原样返回**（参考对齐本身多对多，`ambiguous-label` 同一折叠标签的候选必然平手，不会被这条规则影响）。
5. `tools/diso-complete.mjs` 记录新计数 `meta.tokenOverlapDropped` 并打印在摘要行；`meta.selections` 按收敛后的数量计。

**没有改提示词、候选生成、准入、解析器、多数票、合并的其它部分**；只有终局两两竞争时多一步纯函数收敛。指向目标不存在的选择、非 token-overlap 的选择逐字不变。

**泛化约束**：规则只读 item 的 `rule`/`label`/`candidates[].label` 与选择对，不含任何 IRI、数据集名或参考对；对任意 DISO 对或其它词法邻域补全都成立。

## 3. 离线投影（用 run `50711306822` 的归档选择重放）

把 `jc3iedm-facility` 的 `Depot__missile_ammunition → ont00000220` 从 537 个终局预测中除去（保留 Jaccard 1.0 的 `Depot__ammunition → ont00000220`），经官方 `score_global.py` 重评：

| 指标 | 基线 `50711306822` | 投影（去重后） | Δ |
| --- | ---: | ---: | ---: |
| tp / judgeable / 预测 | 430 / 437 / 537 | 430 / 436 / 536 | 0 / −1 / −1 |
| `R+` micro P / R / F1 | 0.9840 / 0.8811 / 0.9297 | **0.9862 / 0.8811 / 0.9307** | +0.0022 / 0 / **+0.0010** |
| `R+` macro P / R / F1 | 0.9656 / 0.8663 / 0.9087 | 0.9695 / 0.8663 / **0.9106** | +0.0019 F1 |
| `R` micro P / R / F1 | 0.9957 / 0.7668 / 0.8664 | 0.9979 / 0.7668 / **0.8672** | +0.0008 F1 |

逐对 `R+` F1：`jc3iedm-facility` 0.9647 → **0.9762**（P 1.0 / R 0.9535，41/41/41，pred 42→41）；其余五对不变（`brick-smartenv` 0.9730、`city-brick` 0.8889、`jc3iedm-brick` 0.8000、`jc3iedm-mio` 0.9731、`thinkhome-brick` 0.8525）。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`propertyExtensions=9`；`meta.tokenOverlapDropped` 有定义 | 写失败原因与 `meta`；未完成不宣称判定 |
| **F2** | 目标指标（主判据） | `R+` micro **P ≥ 0.9860**、**R ≥ 0.8811**、**F1 ≥ 0.9305**（严格高于基线 0.9297 才采纳） | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照；F2 未过即按判定行处理 |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ **0.8670**；`R+` macro F1 ≥ **0.9100** | 写实测读数与逐对变化 |
| **F4** | 无回归与机制可验证 | tp ≥ **430**；`R+` judgeable − tp ≤ **6**；`meta.tokenOverlapDropped ≥ 1` 且 `jc3iedm-facility` 的 `Depot__missile_ammunition → ont00000220` 不在终局预测中、`Depot__ammunition → ont00000220` 仍在；9 个属性扩展对仍在；`PERSON` 两对保持；确定性准入计数不变（`admitted=26`、`admittedIndividuals=28`）；六对 `R+` F1 均不得比基线低 **0.02** 以上 | 写逐对差异与归因（模型抽样漂移或竞争收敛） |
| **F5** | 成本 | `spentCny ≤ ¥5` | 写实测 token 与成本；超支记 partial |
| **判定** | F1–F5 全过 → 竞争收敛保留为默认，登记新 `R+` micro F1 读数并同步文档；F1/F5 过但 F2/F3 任一未过 → 记负结果，按预登记**回退**该函数调用（恢复 0.9297 基线）；F1 或 F5 未过 → 记 partial，不改默认；模型抽样漂移导致个别非相关对翻转时按实测记录并注明归因 | — | 只按预登记判定，不事后改阈值 |

## 5. 成本与规模

`complete=on`、`repeat=3`、28 批 → 84 次 `deepseek-chat` 调用；与 run `50711306822` 同规模（61,581 prompt + 7,246 completion tokens ≈ **¥0.18**）；预算上限 **¥5**。墙钟约 3–6 分钟。正式派发命令（提交见本文件头部对照行的 cortex 提交）：

```bash
gh workflow run ontology-diso.yml --ref <cortex 本地提交后的 master 头> \
  -f complete=on -f model=deepseek-chat -f repeat=3 -f batch_size=12 -f budget_cny=5
```


## 6. 结果（run `50736644184`，`success`，2026-12-21 05:37:29→05:40:32 UTC）

**判定：负结果。** F1 与 F5 通过；F2、F3、F4 未过 → 按预登记**回退** `resolveDisoTokenOverlapTargets` 调用（cortex 回退提交 `6c10ea3e`，基线恢复 `08852fa2` 的代码面）；DISO Task 1 发布读数保持 `50711306822` 的 **0.9297**。机制本身按离线投影精确生效：唯一被它丢弃的选择正是 `jc3iedm-facility` 的 `Depot__missile_ammunition → ont00000220`（可判假阳，J 0.667），`Depot__ammunition → ont00000220`（TP，J 1.000）保留；F2/F3/F4 的失足来自 `repeat=3` 抽样漂移另丢 1 个 TP（`thinkhome-brick Window → Window`）与 1 个非可判对（`jc3iedm-brick LIGHT-4 → Brick#Light`）。

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`answerFormat='choices'`、`classContext='none'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`propertyExtensions=9`；`meta.tokenOverlapDropped` 有定义 | `success`；官方 `validate_global.py` 6/6 `OK`（35/27/85/41/269/77 cells）、`score_global.py` 6/6 与本地重评一致（逐对四舍五入到 4 位相同）；`meta` 字段全部符合（`dropped` 仅 `extraChoice=3`，其余五项 0）；`meta.tokenOverlapDropped=1`、`conflictsDropped=4`、`minorityDropped=6`、`selections=127` | **通过** |
| **F2** | 目标指标（主判据） | `R+` micro P ≥ 0.9860、R ≥ 0.8811、F1 ≥ 0.9305 | **P 0.9862 / R 0.8791 / F1 0.9296**（tp 429 / judgeable 435 / \|A\| 534） | **未过**（P 过；R 与 F1 未过） |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ 0.8670；`R+` macro F1 ≥ 0.9100 | `R` micro **0.8662**（tp 466 / judgeable 467）；macro **0.9090**（P 0.9693 / R 0.8638） | **未过** |
| **F4** | 无回归与机制可验证 | tp ≥ 430；judgeable − tp ≤ 6；`meta.tokenOverlapDropped ≥ 1` 且 `Depot__missile_ammunition → ont00000220` 不在预测中、`Depot__ammunition → ont00000220` 仍在；9 个属性扩展对仍在；`PERSON` 两对保持；准入计数不变（`admitted=26`、`admittedIndividuals=28`）；六对 `R+` F1 均不得比基线低 0.02 以上 | tp **429**（−1）；judgeable − tp **6**；`meta.tokenOverlapDropped=1`，目标 JFP 已去除且 TP 保留；9 个属性扩展对仍在；`PERSON` 两对保持；准入计数不变；六对最大跌幅 `thinkhome-brick` −0.0095 | **未过**（仅 tp 429 < 430） |
| **F5** | 成本 | `spentCny ≤ ¥5` | **¥0.18113**（84 calls，61,581 prompt + 7,246 completion tokens） | **通过** |
| **判定** | F1/F5 过但 F2/F3 任一未过 → 记负结果，按预登记回退该函数调用 | — | 负结果，已回退 | **回退，读数保持 0.9297** |

### 6.1 读数与基线对比

| 指标（`R+` 为主） | 基线 `50711306822` | 本轮 `50736644184` | Δ |
| --- | ---: | ---: | ---: |
| micro P / R / F1 | **0.9840 / 0.8811 / 0.9297** | 0.9862 / 0.8791 / 0.9296 | +0.0022 / −0.0020 / **−0.0001** |
| tp / judgeable / predicted | 430 / 437 / 537 | 429 / 435 / 534 | −1 / −2 / −3 |
| macro P / R / F1 | 0.9656 / 0.8663 / 0.9087 | 0.9693 / 0.8638 / 0.9090 | +0.0037 / −0.0025 / +0.0003 |
| `R` micro P / R / F1 | 0.9957 / 0.7668 / 0.8664 | 0.9979 / 0.7652 / **0.8662** | +0.0022 / −0.0016 / −0.0002 |
| 成本 CNY | ¥0.18113 | ¥0.18113 | 0 |

逐对 `R+`（tp / judgeable / predicted / |R|，F1）：

| pair | 基线 | 本轮 | ΔF1 |
| --- | --- | --- | ---: |
| `brick-smartenv` | 18 / 19 / 35 / 18，0.9730 | 18 / 19 / 35 / 18，0.9730 | 0 |
| `city-brick` | 16 / 17 / 27 / 19，0.8889 | 16 / 17 / 27 / 19，0.8889 | 0 |
| `jc3iedm-brick` | 50 / 50 / 86 / 75，0.8000 | 50 / 50 / 85 / 75，0.8000 | 0 |
| `jc3iedm-facility` | 41 / 42 / 42 / 43，0.9647 | 41 / 41 / 41 / 43，0.9762 | +0.0115 |
| `jc3iedm-mio` | 253 / 253 / 269 / 267，0.9731 | 253 / 253 / 269 / 267，0.9731 | 0 |
| `thinkhome-brick` | 52 / 56 / 78 / 66，0.8525 | 51 / 55 / 77 / 66，0.8430 | −0.0095 |

### 6.2 逐条差分归因（本轮预测 − 基线预测）

与基线 RDF 逐对差分：**0 处新增、恰 3 处移除**。

- **机制生效（1 处）**：`jc3iedm-facility Depot__missile_ammunition → ont00000220`（可判假阳，J 0.667）被收敛丢弃；`Depot__ammunition → ont00000220`（TP，J 1.000）保留。可判假阳 7 → **6**。
- **抽样漂移（2 处，`repeat=3` 多数票翻转）**：`thinkhome-brick Window → Window`（TP）丢失；`jc3iedm-brick LIGHT-4 → Light`（非可判）丢失。`minorityDropped` 1 → 6 与这两个翻转一致。
- 其余 126 条选择与 9 个属性扩展对、`PERSON` 两对、准入 26/28 项完全不变。

### 6.3 结论

机制单变量干净、投影精确（`tokenOverlapDropped=1`，目标 JFP 去除、TP 保留，`jc3iedm-facility` P 1.0 / F1 0.9647→0.9762），但 `repeat=3` 下另 1 个 TP 的抽样漂移使 tp 429 < 430 且 R 0.8791 < 0.8811 / F1 0.9296 < 0.9305、`R` micro F1 0.8662 < 0.8670、macro F1 0.9090 < 0.9100，F2/F3/F4 均未过。按预登记判定行回退该函数调用（cortex `6c10ea3e`，恢复 `08852fa2` 代码面），发布读数保持 **0.9297**；本轮成本 **¥0.18113**，累计 **¥304.365849**。下一机制须在候选生成/契约层且先预登记（P ≥ 0.9800 且不得丢 TP）。
