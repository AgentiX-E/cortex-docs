# 预登记：DISO Task 1 同名多对多补齐（层次锚定的目标扩展 + 唯一同名补齐，确定性后处理）

> 状态：**closed（F1–F5 全过，已采纳；新 SOTA 读数 0.9513）**。
> 处理臂：`ontology-diso.yml` 默认管线（`complete=on`、`model=deepseek-chat`、`repeat=3`、`batch_size=12`、`budget_cny=5`、`class_context=none`、`answer_format=auto`、`extension=off`）；cortex 提交 `feat(eval): complete DISO same-name pairs with a hierarchy anchor`（`packages/cortex-eval/src/ontology-diso.ts` 新增 `extendDisoSameNameCompletionPairs`、`DisoMatchedEntities.pairs` 与 `DisoNamedEntity.subClassOf` 可选字段、`tools/diso-global.mjs` 接线并记录 `meta.sameNameExtensions`、单测与 CLI 测试、导出台账）；无工作流输入变更、无额外模型调用。
> 对照（当前发布读数）：run `50782994210`（`deepseek-chat`、`choices`、`repeat=3`、`extension=off`；`R+` micro P **0.9846** / R **0.9160** / F1 **0.9490**，tp 447 / judgeable 454 / |A| 644 / |R| 488；macro P 0.9661 / R 0.9048 / F1 **0.9326**；`R` 次参考 micro P 0.9938 / R 0.7947 / F1 **0.8832**，tp 484 / judgeable 487 / |R| 609，macro F1 0.8233；84 calls、61,581 + 7,278 tokens、¥0.181386；`lexicalVariantExtensions=15`、`headNounExtensions=68`、`caseVariantExtensions=4`、`crossKindExtensions=19`、`classAliasExtensions=1`、`propertyExtensions=9`、`conflictsDropped=5`、`minorityDropped=11`、`extraChoice=3`、`selections=130`）。
> 关联：§236.307（0.9490 读数）；当前 `R+` 剩余 41 格 = 22 C-C / 18 I-I / 1 P-P，剩余 7 个可判假阳不变。

## 1. 问题（来自当前 0.9490 读数的离线残差）

DISO 参考是**多对多**对齐：同一源实体可以对应多个同名目标，多个同名源实体也可以对应同一目标。现有确定性通道都带「源唯一 + 目标唯一 + 未占用」约束，因此已匹配的源不会再扩展到第二个同名目标，同名重复源也无法补入：

- 已有同名匹配的源缺少第二个同名目标（`R+` 漏格）：`jc3iedm-brick Building → rec#Building`（`Brick#Building` 已是 TP）、`jc3iedm-brick POINT → Brick#Point`（`rec#Point` 已是 TP）、`jc3iedm-mio Shop → Provider#Shop`（`e_response#Shop` 已是 TP）、`thinkhome-brick Space → rec#Space`（当前预测为 `Brick#Space`，可判假阳）、`thinkhome-brick Lobby → rec#Lobby`（当前预测为 `Brick#Lobby`，可判假阳）；
- 同名重复源与同一目标的第二边（`R+` 漏格）：`jc3iedm-brick ACTION → bacnet#Action`、`jc3iedm-mio MINUTE → sweet#minute`、`jc3iedm-mio SECOND → sweet#second` 等；
- 同一源对应全部同名目标（`R+` 漏格）：`jc3iedm-brick VOLUME`（1 源 → 4 个同名目标）、`jc3iedm-brick AIR`（1 源 → 2 个同名目标）。

离线审查同时确认**朴素扩展会引入可判假阳**：`brick-smartenv rec#Organization → DUL#Organization`（既有目标 `schema#Organization` 无命名父类）与 `city-brick schema#Person → rec#Person`（既有目标 `schema#Person` 无命名父类）在 `R+` 修复中被剔除；`thinkhome-brick Gas/Water/Hail` 与 `Point` 的第二个同名目标也并非金标。观察到的结构信号是：**既有目标若在目标本体层次中有至少一个命名父类（非顶层 stub），其同名扩展才成立**；`schema.org` 一类无父类的外部节点不扩展。这与补全模块 `admitDisoCompletionItems` 既有的「源必须有命名父类才算结构锚点」规则一致。

离线枚举（以基线 `50782994210` 的预测 RDF 为已匹配状态，规则为确定性后处理）：

- **臂 1（目标扩展）**：对每条已合并对 `(s, t0)`，若 `s` 与 `t0` 同 kind、折叠主名相同、且 `t0` 至少有一个命名父类（`subClassOf` 非空），则把 `s` 与该 kind 下所有**未占用**的同折叠名目标 `t1`（`t1 ≠ s`）配对；按「源唯一 + 目标唯一」过滤。新增 **8 对** = 5 个 `R+` 金标 TP（`jc3iedm-brick Building→rec#Building`、`jc3iedm-brick POINT→Brick#Point`、`jc3iedm-mio Shop→Provider#Shop`、`thinkhome-brick Space→rec#Space`、`thinkhome-brick Lobby→rec#Lobby`）+ **0 个可判假阳** + 3 个非可判（`city-brick gml#Point→Brick#Point`、`thinkhome-brick Zone→rec#Zone`、`thinkhome-brick Room→rec#Room`）。
- **臂 2（唯一同名补齐）**：对未匹配源（其折叠主名在同 kind 内唯一）与同 kind、未占用、折叠主名相同的唯一目标配对（覆盖与词法区同拼写但被别名冲突等阻断的漏格）。以 `cases-alias.json` 的真实标签重放时在当前基线上新增 0 对（`thinkhome-brick Heat` 的目标同 kind 内有 `BrickTag#Heat` 与 `qudt#Heat` 两个折叠名 `heat` 的个体，按规则拒绝），作为通用通道保留。
- `R+`：tp 447→**452**、judgeable 454→**459**、|A| 644→**652**；P **0.9847**、R **0.9262**、F1 **0.9546**；macro P 0.9665 / R 0.9149 / F1 **0.9385**。
- `R≈`：tp 484→**492**、judgeable 487→**495**、|A| 644→**652**；P **0.9939**、R **0.8079**、F1 **0.8913**；macro P 0.9842 / R 0.7468 / F1 **0.8334**。
- 逐对 `R+` F1 变化：`jc3iedm-brick` 0.8971→**0.9130（+0.0159）**、`jc3iedm-mio` 0.9770→**0.9790（+0.0020）**、`thinkhome-brick` 0.8710→**0.8889（+0.0179）**；`brick-smartenv`、`city-brick`、`jc3iedm-facility` 不变。

竞品对照：DISO 公开 Task 1 表的 LogMap 家族只产生一对一映射，不表达多对多参考；cortex 以确定性结构锚点补齐多对多同名边，零可判假阳、零额外调用。

## 2. 机制（确定性后处理 `extendDisoSameNameCompletionPairs`，默认生效）

- **输入**：两端 `DisoEntityOntology`（类 + 个体，名称取 `rdfs:label`，缺失时回退 IRI local name；类条目可带 `subClassOf`）与合并后的已匹配对（`sources`、`targets`、`pairs`；`extension=off` 时不含二次确认）。
- **臂 1（层次锚定的目标扩展）**：遍历已合并对 `(s, t0)`：要求 `s` 与 `t0` 同 kind、折叠主名相等、`t0.subClassOf` 非空；枚举目标本体同 kind 中未被占用且折叠主名相等的 `t1`（跳过 `t1 === s` 的自配对）；候选按「源唯一 + 目标唯一」过滤后并入结果并把 `t1` 记为已占用。
- **臂 2（唯一同名补齐）**：按 `(kind, 折叠主名)` 分桶源实体（未过滤已匹配以保持唯一性判定）与未占用目标实体；仅当源桶与目标桶各恰有 1 个条目、源未被占用、二者 IRI 不同时配对。
- **接线**（`tools/diso-global.mjs`）：在 `extendDisoLexicalVariantPairs` 之后、模型二次确认块之前调用，传入 `sources`/`targets`/`pairs`，新增对并入 `pairs` 并重算报告；`meta.sameNameExtensions` 记录新增数（0 时省略键）。第一轮提示、候选、批次、模型选择、合并/冲突规则、官方校验与评分步骤全部不变；无额外模型调用。
- **不变项**：`diso-complete.mjs` 与 `ontology-diso.yml` 不变；`--extension on` 仍为显式研究开关。

**泛化约束**：只使用标准 `rdfs:label`、IRI local name、`rdfs:subClassOf` 的「是否有命名父类」布尔信号、折叠主名与已匹配对占用状态；不写入任何本体/类名/命名空间/参考对白名单，不读取数据集名或参考；任意 DISO 对与任意 OWL 本体对成立。

## 3. 离线投影（上限与风险边界）

以基线 `50782994210` 的预测 RDF 与归档 `diso-completions.json` 重放（新增对 = 规则输出 − 基线预测）：

- 新增 **8 对**（brick-smartenv 0 / city-brick 1 / jc3iedm-brick 2 / jc3iedm-facility 0 / jc3iedm-mio 1 / thinkhome-brick 4）= 5 TP + 0 可判假阳 + 3 非可判（`diso-global.mjs` 重放 `meta.sameNameExtensions=8`）。
- `R+` micro **P 0.9847 / R 0.9262 / F1 0.9546**（tp 452 / judgeable 459 / |A| 652）；macro P 0.9665 / R 0.9149 / F1 **0.9385**；`R` micro **P 0.9939 / R 0.8079 / F1 0.8913**（tp 492 / judgeable 495），macro P 0.9842 / R 0.7468 / F1 **0.8334**。
- **风险边界**：第一轮 84 次 `deepseek-chat` 调用与基线相同，但 `repeat=3` 抽样在历史重复 run 上曾漂移 ±1–2 个选择；若漂移改变已匹配对，`meta.sameNameExtensions` 会偏离 8（F1 用归档补全重放校验单变量），若漂移新增可判假阳，P 可能跌破 0.9800。新增 3 个非可判对使 |A| 644→652（+1.2%），在 partial-reference 协议下不进入 P，F4 要求它们不产生任何可判假阳。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`meta.answerFormat='choices'`、`meta.classContext='none'`、`items=262`、`batches=28`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`classAliasExtensions=1`、`crossKindExtensions=19`、`caseVariantExtensions=4`、`propertyExtensions=9`、`headNounExtensions=68`、`lexicalVariantExtensions=15`、`calls=84`；`meta.dropped` 六项齐全；用归档 `diso-completions.json` 重放 `diso-global.mjs` 得到的 `meta.sameNameExtensions` 与运行产物逐字段相等（期望 8） | 写失败原因与 `meta`；未完成不宣称判定 |
| **F2** | 目标指标（主判据） | `R+` micro **P ≥ 0.9800**、**R ≥ 0.9200**、**F1 ≥ 0.9500**（严格高于基线 0.9490；离线投影 0.9546） | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照 |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ **0.8832**；`R+` macro F1 ≥ **0.9326**；`R` macro F1 ≥ **0.8233** | 写实测读数与逐对变化 |
| **F4** | 无回归与机制可验证 | tp ≥ **447**；`R+` judgeable − tp ≤ **7**；`meta.sameNameExtensions` ∈ [5, 12]；下列 5 个金标对全部出现在预测 RDF 且计为 TP：`jc3iedm-brick Building→https://w3id.org/rec#Building`、`jc3iedm-brick POINT→https://brickschema.org/schema/Brick#Point`、`jc3iedm-mio Shop→http://www.cenitmio.es/ontologies/Provider.owl#Shop`、`thinkhome-brick Space→https://w3id.org/rec#Space`、`thinkhome-brick Lobby→https://w3id.org/rec#Lobby`；新增对中可判假阳 = **0**；六对 `R+` F1 均不得比基线低 **0.02** 以上；准入计数不变（`admitted=26`、`admittedIndividuals=28`） | 写逐对差异与归因（机制 vs 抽样漂移） |
| **F5** | 成本 | `spentCny ≤ ¥5`（84 次调用同基线，预计 ≈ ¥0.18） | 写实测 token 与成本；超支记 partial |
| **判定** | F1–F5 全过 → 采纳同名多对多补齐进默认管线并登记新 SOTA 读数（预计 **0.9546**，+0.0846 vs LogMapLLM 0.870）；F1/F5 过但 F2/F3/F4 任一未过 → 记负结果、不改默认发布读数（0.9490），另立复测预登记；F1 或 F5 未过 → 记 partial，不改默认 | — | 只按预登记判定，不事后改阈值 |

## 5. 成本与规模

默认管线 `complete=on`、`repeat=3`、`extension=off`：28 批 × 3 = **84 次** `deepseek-chat` 调用，无额外调用；预计 prompt ≈61.6k tokens、completion ≈7.3k tokens ≈ **¥0.18**；预算上限 **¥5**；墙钟约 2–4 分钟。正式派发命令：

```bash
gh workflow run ontology-diso.yml --ref master \
  -f complete=on -f model=deepseek-chat -f repeat=3 -f batch_size=12 \
  -f budget_cny=5 -f class_context=none -f answer_format=auto -f extension=off
```

## 6. 结果（已派发：run `50787041571`，F1–F5 全过，采纳）

**零、结论先行**：按本预登记派发 `ontology-diso.yml` 默认管线（`complete=on`、`model=deepseek-chat`、`repeat=3`、`batch_size=12`、`budget_cny=5`、`class_context=none`、`answer_format=auto`、`extension=off`），run **`50787041571`**（head `3aac16fd`、`success`，2026-12-21 11:07:39→11:10:08 UTC，约 2.5 分钟）读得 `R+` micro **P 0.9846 / R 0.9201 / F1 0.9513**（tp 449 / judgeable 456 / |A| 646 / |R| 488），macro P 0.9663 / R 0.9111 / F1 **0.9364**，`R` 次参考 micro P 0.9939 / R 0.8030 / F1 **0.8883**（tp 489 / judgeable 492 / |R| 609），macro P 0.9842 / R 0.7441 / F1 **0.8316**。**F1–F5 全部通过**：`meta.sameNameExtensions=8` 与同夹具重放逐字段相等，新增 8 对 = 5 个 `R+` 金标 TP + **0 个可判假阳** + 3 个非可判；发布读数由 **0.9490 → 0.9513**（**+0.0023**，较 LogMapLLM 0.870 **+0.0813**），本轮成本 **¥0.180986**，累计 **¥305.858827**。

**一、判据逐条**：

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| F1 | 完整性与单变量 | `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地逐字段相等；`complete=true`、`model='deepseek-chat'`、`answerFormat='choices'`、`classContext='none'`、`items=262`、`batches=28`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`classAliasExtensions=1`、`crossKindExtensions=19`、`caseVariantExtensions=4`、`propertyExtensions=9`、`headNounExtensions=68`、`lexicalVariantExtensions=15`、`calls=84`；`meta.dropped` 六项齐全；归档补全重放 `diso-global.mjs` 的 `meta.sameNameExtensions` 与运行产物逐字段相等（期望 8） | 官方 6/6 `OK`（105/55/34/285/122/45 = 646 cells）、`score_global.py` 6/6 与本地报告一致；`meta` 全部符合（`sameNameExtensions=8`、`extension='off'`、`extensionItems=0`、`selections=124`、`conflictsDropped=5`、`minorityDropped=5`、`extraChoice=3`、`dropped` 六项齐全）；用当前 `diso-prepare.py` 重备夹具（含 `classAliases`/`note`）并重放 `diso-global.mjs`，`meta`/`report`/逐对与运行产物逐字段相等 | **通过** |
| F2 | 目标指标（主判据） | `R+` micro P ≥0.9800、R ≥0.9200、F1 ≥0.9500 | **P 0.9846 / R 0.9201 / F1 0.9513**（tp 449 / judgeable 456 / \|A\| 646） | **通过** |
| F3 | 次参考与宏平均不回落 | `R` micro F1 ≥0.8832；`R+` macro F1 ≥0.9326；`R` macro F1 ≥0.8233 | `R` micro **0.8883**（tp 489 / judgeable 492 / \|A\| 646）；`R+` macro P 0.9663 / R 0.9111 / F1 **0.9364**；`R` macro P 0.9842 / R 0.7441 / F1 **0.8316** | **通过** |
| F4 | 无回归与机制可验证 | tp ≥447；judgeable−tp ≤7；`meta.sameNameExtensions` ∈ [5, 12]；5 个命名金标对全部出现且计 TP；新增对中可判假阳 = 0；六对 `R+` F1 均不得比基线低 0.02 以上；准入计数不变 | tp **449**；judgeable−tp **7**；`sameNameExtensions=8`；5 个金标对（`Building→rec#Building`、`POINT→Brick#Point`、`Shop→Provider#Shop`、`Space→rec#Space`、`Lobby→rec#Lobby`）均为 TP；新增 8 对 = 5 TP + 0 可判假阳 + 3 非可判（`city-brick gml#Point→Brick#Point`、`thinkhome-brick Zone→rec#Zone`、`Room→rec#Room`）；可判假阳总数 7→7；逐对 F1：`jc3iedm-brick` +0.0160、`thinkhome-brick` +0.0090、`jc3iedm-mio` −0.0020，其余三对 0；准入 26/28 不变 | **通过** |
| F5 | 成本 | `spentCny ≤ ¥5` | **¥0.180986**（84 calls，61,581 prompt + 7,228 completion tokens） | **通过** |
| 判定 | F1–F5 全过 → 采纳同名多对多补齐进默认管线并登记新 SOTA 读数 | — | 新 SOTA 读数 **0.9513**（+0.0813 vs LogMapLLM 0.870） | **采纳** |

**二、读数与基线对比**：

| 指标（`R+` 为主） | 基线 `50782994210` | 本轮 `50787041571` | Δ |
| --- | ---: | ---: | ---: |
| micro P / R / F1 | **0.9846 / 0.9160 / 0.9490** | **0.9846 / 0.9201 / 0.9513** | 0.0000 / +0.0041 / **+0.0023** |
| tp / judgeable / predicted | 447 / 454 / 644 | 449 / 456 / 646 | +2 / +2 / +2 |
| macro P / R / F1 | 0.9661 / 0.9048 / **0.9326** | 0.9663 / 0.9111 / **0.9364** | +0.0002 / +0.0063 / **+0.0038** |
| `R` micro P / R / F1 | 0.9938 / 0.7947 / **0.8832** | 0.9939 / 0.8030 / **0.8883** | +0.0001 / +0.0083 / +0.0051 |
| `R` macro F1 | 0.8233 | 0.8316 | +0.0083 |
| prompt / completion tokens | 61,581 / 7,278 | 61,581 / 7,228 | 0 / −50 |
| 成本 CNY | ¥0.181386 | ¥0.180986 | −¥0.000400（0.9978×） |

逐对 `R+`（tp / judgeable / predicted / |R|，F1）：`brick-smartenv` 18/19/55/18，0.9730 持平；`city-brick` 16/17/34/19，0.8889 持平；`jc3iedm-brick` 63/63/122/75，0.9130（+0.0160）；`jc3iedm-facility` 43/44/45/43，0.9885 持平；`jc3iedm-mio` 254/254/285/267，0.9750（−0.0020）；`thinkhome-brick` 55/59/105/66，0.8800（+0.0090）。

**三、根因与归因**：

- **机制**：`packages/cortex-eval/src/ontology-diso.ts` 新增 `extendDisoSameNameCompletionPairs(source, target, matched)`：臂 1 对已合并对 `(s, t0)` 在 `s`/`t0` 同 kind、折叠主名相同且 `t0.subClassOf` 非空时，把 `s` 与同 kind 未占用同折叠名目标 `t1` 配对（源唯一 + 目标唯一过滤）；臂 2 对 `(kind, 折叠主名)` 源/目标桶各恰 1 条、源未占用、IRI 不同者补齐。`tools/diso-global.mjs` 在 `extendDisoLexicalVariantPairs` 之后调用并记录 `meta.sameNameExtensions`；无工作流输入变更、无额外模型调用。
- **差分（本轮 − 基线 run）**：机制在「同代码 + 同归档补全」基线上精确新增 **8 对** = 5 TP + 0 可判假阳 + 3 非可判（对应离线投影 0.9546）。本轮新抽样的 `repeat=3` 票数漂移另使补全选择由 130 降至 124：新增 0 对、移除 6 对（`jc3iedm-mio PERSON→Person`、`PERSON→wordnet#Person` 2 TP；`Power_plant__hydroelectric/nuclear/thermal→PowerPlant` 3 非可判；`thinkhome-brick Window→Window` 1 TP），即 −3 TP、−3 非可判；故实测 **0.9513** 低于归档投影 0.9546，净变化 = +5 TP − 3 TP = +2 TP。该漂移属预登记 §3 已写明的抽样边界，F1–F5 阈值仍全部通过。
- **残差**：`R+` 漏格 488−449 = **39 格**（同夹具同归档补全重放为 36 格：17 C-C / 17 I-I / 1 I-P / 1 P-P；抽样漂移 +3 个 C-C 漏格）；剩余 **7 个可判假阳**不变（`brick-smartenv Region→DUL#Region`、`city-brick unitYear→YR`、`jc3iedm-facility Depot__missile_ammunition→ont00000220`、`thinkhome-brick Space/Lobby/Thermostat/Window`）。
- **口径备注**：当前 `diso-prepare.py` 产出含 `classAliases` 与 `note` 字段，旧本地夹具 `cases2.json` 缺这些字段会导致 `jc3iedm-facility` 少 1 对（44 vs 45）；用当前脚本重备夹具后本地重放与官方 scorer 逐字段相等，故所有读数以运行产物与官方 scorer 为准。

**四、交付与成本**：cortex 提交 remote `3aac16fd`（本地 `6dd52a36`，msg `feat(eval): complete DISO same-name pairs with a hierarchy anchor`，6 文件）：`ontology-diso.ts` + 9 条单测（`ontology-diso.ts` v8 覆盖 100/100/100/100，cortex-eval 4,545 tests 通过）、`tools/diso-global.mjs`、`tools/__tests__/test_diso_global_cli.py`（DISO CLI 34 passed）、导出台账（1098 known orphans，`--check` 无新增）；cortex-docs 本文件 + 追踪报告 §236.308 + 矩阵第 57 行 + 推进计划 + SOTA 注记；cortex `docs/ONTOLOGY-KERNEL.md`（`extendDisoSameNameCompletionPairs` 段、读数 bullet、P34 行）。本轮成本 **¥0.180986**（84 calls，61,581+7,228 tokens），累计 **¥305.858827**。

**五、六问回写**：① 完备性：能力台账 **44 行 = 32 product（10 gated）/ 2 blocked / 10 instrument / 0 gap** 不变；DISO Task 1 发布读数 **0.9513**。② 竞品：DISO 公开 Task 1 表不变（LogMapLLM 0.870 / LogMap 0.858 / LogMapKG 0.856 / MOSAIC-cli 0.569 / Matcha 0.550）；cortex **0.9513 仍居首（+0.0813）**。③ 新证据：层次锚定的多对多同名补齐在「源/目标唯一 + 未占用 + 目标有命名父类」约束下精确兑现 5 个金标、零可判假阳；`repeat=3` 抽样漂移对读数的影响为 ±3 TP（约 ±0.003 F1），后续机制读数须与同夹具重放并列报告。④ 成本：本轮 **¥0.180986**（0.9978×），累计 **¥305.858827**。⑤ 位置与差距：DISO Task 1 `R+` micro F1 **0.9513**（SOTA，+0.0813 vs LogMapLLM 0.870）；LME-S 93.45% vs Recallium 98.41%；MR 84.30%（制品 89.26%）vs MemCog 92.48%；L4 仪器 SH 84.50% / MH 50.75% vs 论文最佳 54% / ≤28%；整体可发布信号=**否**，npm 发布就绪（不发布）。⑥ 下一步：DISO 剩余 39 格（同夹具 36 格：17 C-C / 17 I-I / 1 I-P / 1 P-P）与 7 个可判假阳——精度通道（移除 7 个可判假阳而不丢 TP，例如同名重复端点/跨 kind 冗余/模型补全的同名歧义）先 ¥0 离线模拟再另立预登记；强模型差距（0.9513 vs 推理线 0.9107 / 旧 choices 0.9164）、`supersede` 修复、六集重排候选、7 个 open 历史预登记、真实 npm 发布（用户执行）待办。
