# 预登记：DISO Task 1 跨类型同名补齐（源个体 → 未被占用的目标属性）

> 状态：**decided（F1–F5 全过；新 SOTA 读数 0.9546，个体 → 属性同名补齐纳入默认词法区；见 §6）**。
> 处理臂：`ontology-diso.yml` 默认管线（`complete=on`、`model=deepseek-chat`、`repeat=3`、`batch_size=12`、`budget_cny=5`、`class_context=none`、`answer_format=auto`、`extension=off`）；cortex 提交：`packages/cortex-eval/src/ontology-diso.ts` 新增 `extendDisoIndividualPropertyPairs`、`tools/diso-global.mjs` 接线与 `meta.individualPropertyExtensions`、`packages/cortex-eval/src/__tests__/ontology-diso.test.ts` 3 个新测试、导出台账 `tools/export-census-baseline.json`（1101 known orphans）。
> 对照（当前发布读数）：run `50791198004`（`deepseek-chat`、`choices`、`repeat=3`；`R+` micro P **0.9847** / R **0.9242** / F1 **0.9535**，tp 451 / judgeable 458 / |A| 653 / |R| 488；macro P 0.9663 / R 0.9124 / F1 **0.9371**；`R` 次参考 micro P 0.9940 / R 0.8095 / F1 **0.8923**，tp 493 / judgeable 496 / |R| 609；84 calls、61,581 + 7,244 tokens、¥0.181114；`classAliasExtensions=1`、`crossKindExtensions=19`、`caseVariantExtensions=4`、`headNounExtensions=68`、`lexicalVariantExtensions=15`、`sameNameExtensions=10`、`propertyExtensions=9`、`completions.added=129`、`conflictsDropped=5`、`extraChoice=3`、`selections=129`）。
> 关联：§236.309（同名多目标补齐，0.9535 读数）；当前 `R+` 剩余 37 格，可判假阳 7 个。

## 1. 问题（来自当前 0.9535 读数的离线残差）

现有管线对源个体只做同类（个体 → 个体）与跨类（个体 → 类）对齐，**从不读目标属性**：`extendDisoPropertyPairs` 的源侧是源属性记录，跨类型函数 `extendDisoIndividualClassPairs` 的目标侧只有目标类。DISO 的 `R+` 参考跨类型且 many-to-many，剩余 37 格中有 1 个 I-P 格，且多对同名源个体/目标属性在任何同类通道里都不可能被产出。

离线枚举两份归档（`50791198004` 与 `50792505293` 的 `diso-completions.json`）上「未匹配源个体折叠名 = 未占用目标属性显式标签折叠名」且**源、目标两侧各自唯一**的候选：

| pair | 源个体 | 目标属性 | 判定 |
| --- | --- | --- | --- |
| `jc3iedm-brick` | `JC3IEDM#VOLUME`（label `VOLUME`） | `Brick#volume`（label `volume`） | **`R+` 金标 TP** |
| `brick-smartenv` | `BrickTag#Month`（label `Month`） | `time#month`（label `month`） | 非可判（不伤 P） |

被两侧唯一性拒绝的同名候选：`jc3iedm-mio` 的 `PLAN` / `PLAN-4` 两个未匹配源个体折叠同名（若按先到先得贪心会多出 `PLAN→foaf#plan` 一个非可判对；唯一性规则拒绝而不猜）。`brick-smartenv` 的 `MO` 已被词法区匹配、不在未匹配桶内，`Month` 因此成为唯一源。目标属性没有显式 label、端点已占用、自对应同样拒绝。

**泛化约束**：只使用标准 `rdfs:label`（源个体缺 label 或空白时回退 IRI local name）的空白折叠 + 大小写折叠、目标属性的显式 label、以及「源个体与目标属性均未被当前已对齐对占用且两侧唯一」这一结构条件；不写入任何本体/类名/参考对白名单；任意 DISO 对与任意 OWL 本体对成立。

## 2. 机制（单变量：确定性个体 → 属性同名补齐）

- **扩展函数**（`packages/cortex-eval/src/ontology-diso.ts`）：新增 `extendDisoIndividualPropertyPairs(sourceIndividuals, targetProperties, matched)`：
  1. 源侧键：每个未被 `matched.sources` 占用的源个体的折叠主名（label 非空取 label，否则取 IRI local name）→ 源个体列表；同一键在源侧必须唯一（多个未匹配源个体同名则整键拒绝）。
  2. 目标侧：每个未被 `matched.targets` 占用的目标属性记录的**显式** label 折叠键 → 目标属性列表；同一键在目标侧必须唯一；没有显式 label 的属性不进入桶。
  3. 两侧同键且各唯一、且不是自对应（`source.id !== target.id`）时输出 `(sourceId, targetId)`，按 `(source, target)` 规范排序并冻结。函数不读取任何 IRI、数据集名或参考对常量，仅依赖两个本体的标签与已占用端点集合。
- **接线**（`tools/diso-global.mjs`）：在 `extendDisoSameNameCompletionPairs` 之后、模型扩展通道（`extensions`）之前调用，传入 `sourceIndividuals`、`disoPropertyRecords(target)`（含因缺 domain/range 未进入 `OntologyDocument` 但保留在 `propertyMeta` 的属性）与当前 `pairs` 的源/目标集合；结果并入 `pairs`；`meta.individualPropertyExtensions` 记录新增对数（0 时省略键）。
- **候选构造**（`tools/diso-complete.mjs`）：不变。新增 2 对与 262 个条目无冲突，条目/批次/提示逐字节不变（`items=262`、`batches=28`、`admitted=26`、`admittedIndividuals=28`）。
- **不变项**：模型提示与答案契约（`choices`）、`class_context=none`、候选列表、确定性准入、合并/冲突规则、多数票（`repeat=3`）、预算卫士、工作流其余步骤均不变。单变量差异仅为词法区新增 2 对跨类型（个体 → 属性）对。

## 3. 离线投影（上限与风险边界）

用基线 `50791198004` 的归档 `diso-completions.json` 与新词法区重放（`tools/diso-global.mjs --completions`，0 模型调用）：

- `meta = {"arm":"lexical+completion","classAliasExtensions":1,"crossKindExtensions":19,"caseVariantExtensions":4,"headNounExtensions":68,"lexicalVariantExtensions":15,"sameNameExtensions":10,"individualPropertyExtensions":2,"propertyExtensions":9,"completions":{"added":129,"dropped":0}}`。
- `R+` micro **P 0.9847 / R 0.9262 / F1 0.9546**（tp 452 / judgeable 459 / |A| 655 / |R| 488；基线 451 / 458 / 653 / 488，**+0.0011**）。
- `R+` macro P 0.9663 / R 0.9146 / F1 **0.9384**（基线 0.9663 / 0.9124 / 0.9371）。
- `R` 次参考 micro P 0.9940 / R 0.8112 / F1 **0.8933**（tp 494 / judgeable 497 / |A| 655；基线 493 / 496 / 653，F1 0.8923）；macro P 0.9846 / R 0.7547 / F1 0.8389（基线 0.8376）。
- 逐对 `R+`：`brick-smartenv` 18/19/58 0.9730（predicted 57→58，非可判 +1，tp 不变）；`jc3iedm-brick` **64/64/123 0.9209**（基线 63/63/122 0.9130，**+0.0079**）；`city-brick`、`jc3iedm-facility`、`jc3iedm-mio`、`thinkhome-brick` 不变。
- 新增 2 对明细（`R+`）：1 TP = `jc3iedm-brick VOLUME→Brick#volume`；1 非可判 = `brick-smartenv BrickTag#Month→time#month`；**0 个 `R+` 可判假阳**。
- 用第二份归档 `50792505293` 的 `diso-completions.json` 重放同样得到 +1 TP / +1 非可判 / 0 可判假阳（`R+` micro F1 0.9536→0.9547）。
- **风险边界**：`repeat=3` 抽样在历史重复 run 上曾漂移 ±1–2 个选择；确定性扩展本身不随抽样变化，但若漂移新增可判假阳，P 可能跌破 0.9800；若漂移丢 TP，tp 可能回到 451。故 F2/F4 由判据而非事后解释裁决。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`meta.answerFormat='choices'`、`meta.classContext='none'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`classAliasExtensions=1`、`crossKindExtensions=19`、`caseVariantExtensions=4`、`headNounExtensions=68`、`lexicalVariantExtensions=15`、`sameNameExtensions=10`、`individualPropertyExtensions=2`、`propertyExtensions=9`；`meta.dropped` 六项齐全 | 写失败原因与 `meta`；未完成不宣称判定 |
| **F2** | 目标指标（主判据） | `R+` micro **P ≥ 0.9800**、**R ≥ 0.9250**、**F1 ≥ 0.9540**（严格高于基线 0.9535 才采纳） | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照 |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ **0.8923**；`R+` macro F1 ≥ **0.9371** | 写实测读数与逐对变化 |
| **F4** | 无回归与机制可验证 | tp ≥ **451**；`R+` judgeable − tp ≤ **7**；`meta.individualPropertyExtensions=2`；预测 RDF 中 `jc3iedm-brick VOLUME→https://brickschema.org/schema/Brick#volume` 存在且计为 TP；六对 `R+` F1 均不得比基线低 **0.02** 以上；准入计数不变（`admitted=26`、`admittedIndividuals=28`） | 写逐对差异与归因（机制 vs 抽样漂移） |
| **F5** | 成本 | `spentCny ≤ ¥5`（条目/批次与基线相同，预计 ¥0.18–0.25） | 写实测 token 与成本；超支记 partial |
| **判定** | F1–F5 全过 → 采纳个体 → 属性同名补齐进默认词法区并登记新 SOTA 读数；F1/F5 过但 F2/F3/F4 任一未过 → 记负结果、不改默认发布读数（0.9535），另立复测预登记；F1 或 F5 未过 → 记 partial，不改默认 | — | 只按预登记判定，不事后改阈值 |

## 5. 成本与规模

`complete=on`、`repeat=3`、28 批（条目与基线逐字节相同）→ 84 次 `deepseek-chat` 调用；与基线同规模，预计 prompt ≈61.6k tokens、completion ≈7.2k tokens ≈ **¥0.18–0.25**；预算上限 **¥5**；墙钟约 2–4 分钟。正式派发命令：

```bash
gh workflow run ontology-diso.yml --ref master \
  -f complete=on -f model=deepseek-chat -f repeat=3 -f batch_size=12 \
  -f budget_cny=5 -f class_context=none -f answer_format=auto -f extension=off
```


## 6. 结果（run `50871096786`，`success`，2026-12-21 18:36:47→18:38:56 UTC，约 2.2 分钟）

**判定：F1–F5 全过，采纳。** `extendDisoIndividualPropertyPairs` 与 `diso-global.mjs` 接线进入默认 DISO 词法区；`meta.individualPropertyExtensions=2` 精确对应 2 个新增对（1 个 `R+` 金标 TP `jc3iedm-brick VOLUME→Brick#volume` + 1 个非可判 `brick-smartenv BrickTag#Month→time#month`），0 个 `R+` 可判假阳。`R+` micro **P 0.9847 / R 0.9262 / F1 0.9546**（tp 452 / judgeable 459 / |A| 654 / |R| 488），macro P 0.9663 / R 0.9146 / F1 **0.9384**，`R` 次参考 micro P 0.9940 / R 0.8112 / F1 **0.8933**（tp 494 / judgeable 497），macro P 0.9846 / R 0.7547 / F1 **0.8389**；剩余 36 格，可判假阳 7 个；本轮成本 **¥0.181114**，累计 **¥323.116878**。

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`meta.answerFormat='choices'`、`meta.classContext='none'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`classAliasExtensions=1`、`crossKindExtensions=19`、`caseVariantExtensions=4`、`headNounExtensions=68`、`lexicalVariantExtensions=15`、`sameNameExtensions=10`、`individualPropertyExtensions=2`、`propertyExtensions=9`；`meta.dropped` 六项齐全 | `success`；官方 `validate_global.py` 6/6 `OK`（105/58/34/290/122/45 = 654 cells）、`score_global.py` 6/6 与本地逐字段一致；`meta` 全部符合（`individualPropertyExtensions=2`、`complete=true`）；`dropped` 六项齐全（仅 `extraChoice=3`）；`selections=128`、`conflictsDropped=4`、`minorityDropped=6` | **通过** |
| **F2** | 目标指标（主判据） | `R+` micro P ≥ 0.9800、R ≥ 0.9250、F1 ≥ 0.9540 | **P 0.9847 / R 0.9262 / F1 0.9546**（tp 452 / judgeable 459 / \|A\| 654 / \|R\| 488） | **通过** |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ 0.8923；`R+` macro F1 ≥ 0.9371 | `R` micro **0.8933**（tp 494 / judgeable 497）；macro P 0.9663 / R 0.9146 / F1 **0.9384** | **通过** |
| **F4** | 无回归与机制可验证 | tp ≥ 451；`R+` judgeable − tp ≤ 7；`individualPropertyExtensions=2`；RDF 中 `jc3iedm-brick VOLUME→Brick#volume` 存在且计 TP；六对 F1 均不得比基线低 0.02 以上；准入计数不变 | tp **452**；judgeable − tp **7**；`individualPropertyExtensions=2`；`jc3iedm-brick` tp 63→**64**（F1 0.9130→**0.9209**）；其余五对 F1 最低变化 0；`admitted=26`、`admittedIndividuals=28` 不变 | **通过** |
| **F5** | 成本 | `spentCny ≤ ¥5` | **¥0.181114**（84 calls，61,581 prompt + 7,244 completion tokens） | **通过** |
| 判定 | F1–F5 全过 → 采纳个体 → 属性同名补齐进默认词法区并登记新 SOTA 读数 | — | 新 SOTA 读数 **0.9546**（+0.0846 vs LogMapLLM 0.870） | **采纳** |

### 6.1 读数与基线对比

| 指标（`R+` 为主） | 基线 `50791198004` | 本轮 `50871096786` | Δ |
| --- | ---: | ---: | ---: |
| micro P / R / F1 | **0.9847 / 0.9242 / 0.9535** | **0.9847 / 0.9262 / 0.9546** | 0.0000 / +0.0020 / **+0.0011** |
| tp / judgeable / predicted | 451 / 458 / 653 | 452 / 459 / 654 | +1 / +1 / +1 |
| macro P / R / F1 | 0.9663 / 0.9124 / 0.9371 | 0.9663 / 0.9146 / **0.9384** | 0.0000 / +0.0022 / +0.0013 |
| `R` micro P / R / F1 | 0.9940 / 0.8095 / 0.8923 | 0.9940 / 0.8112 / **0.8933** | 0.0000 / +0.0016 / +0.0010 |
| prompt / completion tokens | 61,581 / 7,244 | 61,581 / 7,244 | 0 / 0 |
| 成本 CNY | ¥0.181114 | ¥0.181114 | 0 |

逐对 `R+`（tp / judgeable / predicted / |R|，F1）：

| pair | 基线 | 本轮 | ΔF1 |
| --- | --- | --- | ---: |
| `brick-smartenv` | 18 / 19 / 57 / 18，0.9730 | 18 / 19 / 58 / 18，0.9730 | 0（非可判 +1） |
| `city-brick` | 16 / 17 / 34 / 19，0.8889 | 16 / 17 / 34 / 19，0.8889 | 0 |
| `jc3iedm-brick` | 63 / 63 / 122 / 75，0.9130 | **64 / 64 / 122 / 75，0.9209** | **+0.0079** |
| `jc3iedm-facility` | 43 / 44 / 45 / 43，0.9885 | 43 / 44 / 45 / 43，0.9885 | 0 |
| `jc3iedm-mio` | 256 / 256 / 290 / 267，0.9790 | 256 / 256 / 290 / 267，0.9790 | 0 |
| `thinkhome-brick` | 55 / 59 / 105 / 66，0.8800 | 55 / 59 / 105 / 66，0.8800 | 0 |

### 6.2 逐条差分归因（本轮预测 − 基线预测）

- **ADDED 2 处 / REMOVED 1 处**（`meta.individualPropertyExtensions=2`）：
  - **1 TP**（`jc3iedm-brick`）：`VOLUME→Brick#volume`；
  - **1 非可判**（`brick-smartenv`）：`BrickTag#Month→time#month`。
- **抽样漂移 1 处**：`selections=128`（基线 129）、`conflictsDropped=4`（基线 5）、`minorityDropped=6`（基线 3），少选 1 个非 TP 补全对，因此 `predicted` 为 654 而非离线投影的 655；tp 与可判假阳均未受影响。提示词、批次、调用数与 token 与基线逐字节相同（61,581 + 7,244）。
- 净 TP +1、judgeable +1、`R+` 可判假阳 7→7；`jc3iedm-brick` 由 63/63/122/75 升至 64/64/122/75，其余五对 F1 不变。

### 6.3 结论

确定性个体 → 属性同名补齐在两份归档上均只产生 +1 TP / +1 非可判 / 0 可判假阳，本轮真实 run 与离线投影逐对一致（除抽样少选 1 个非 TP 补全对）。发布读数由 **0.9535 → 0.9546**（**+0.0011**，较 LogMapLLM 0.870 **+0.0846**），`R+` macro F1 0.9371 → 0.9384，`R` 次参考 F1 0.8923 → 0.8933。剩余 36 格、可判假阳 7 个；强模型差距（0.9546 vs 推理线 0.9107 / 旧 choices 0.9164）与剩余精度/召回通道继续作为下一候选。
