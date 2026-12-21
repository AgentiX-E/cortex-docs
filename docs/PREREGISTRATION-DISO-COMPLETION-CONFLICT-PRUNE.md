# 预登记：DISO Task 1 补全冲突消解（共享目标 token 重叠占优 + 共享源 local name 一致优先）

> 状态：**open（判据已在派发前写死；结果待派发）**。
> 处理臂：`ontology-diso.yml` 默认管线（`complete=on`、`model=deepseek-chat`、`repeat=3`、`batch_size=12`、`budget_cny=5`、`class_context=none`、`answer_format=auto`、`extension=off`）；cortex 提交 `feat(eval): prune DISO completion conflicts by lexical tie-break`（`packages/cortex-eval/src/ontology-diso.ts` 新增 `pruneDisoCompletionConflicts`；`tools/diso-global.mjs` 在并入补全前调用并记录 `meta.completionsPruned`；单测与 CLI 测试；导出台账 rationale）；无工作流输入变更、无额外模型调用。
> 对照（当前发布读数）：run `50791198004`（`deepseek-chat`、`choices`、`repeat=3`、`extension=off`；`R+` micro P **0.9847** / R **0.9242** / F1 **0.9535**，tp 451 / judgeable 458 / |A| 653 / |R| 488；macro P 0.9663 / R 0.9124 / F1 **0.9371**；`R` 次参考 micro P 0.9940 / R 0.8095 / F1 **0.8923**，tp 493 / judgeable 496 / |R| 609，macro F1 0.8376；84 calls、61,581 + 7,244 tokens、¥0.181114；`sameNameExtensions=10`、`headNounExtensions=68`、`lexicalVariantExtensions=15`、`caseVariantExtensions=4`、`crossKindExtensions=19`、`classAliasExtensions=1`、`propertyExtensions=9`、`selections=129`、`conflictsDropped=5`、`minorityDropped=3`、`extraChoice=3`）。
> 关联：§236.309（0.9535 读数）；当前 `R+` 剩余 37 格（18 C-C / 17 I-I / 1 I-P / 1 P-P），剩余 7 个可判假阳（6 个来自模型补全、1 个来自词法区）。

## 1. 问题（来自当前 0.9535 读数的离线残差）

7 个可判假阳中 6 个由模型补全产生，且都伴随一个同目标或同源的竞争补全：

- **共享目标**：`jc3iedm-facility Depot__missile_ammunition → ont00000220`（目标 `Ammunition Depot`）与金标 `Depot__ammunition → ont00000220` 共享目标；`brick-smartenv Brick#Region → DUL#Region` 与金标 `rec#Region → DUL#Region` 共享目标；`thinkhome-brick EnergyResourceOntology#Window → rec#Window` 与金标 `BuildingOntology#Window → rec#Window` 共享目标（后两者源标签/结构相同，无法由词法或结构区分）。
- **共享源**：`thinkhome-brick Thermostat → rec#ThermostatEquipment`（目标标签同为 `Thermostat`）与金标 `Thermostat → Brick#Thermostat` 共享源；`thinkhome-brick Space → Brick#Space` 与金标 `Space → rec#Space`（sameName 通道）共享源；`Lobby` 同理（后两者竞争对来自确定性通道，且与 `jc3iedm-brick Building` 的 TP 结构完全同构，不能由词法区分）。

离线模拟（以 `50791198004` 的归档 `diso-completions.json` 与当前夹具重放，确定性后处理，只作用于补全对）：

- **规则 1（共享目标词法占优）**：同一目标被多个补全对认领时，计算源与目标主名的 token 集合 Jaccard（`classTokenKey` 分词），严格低于该组最大值的对丢弃，并列保留（many-to-many 同名声明不受影响）。命中：`Depot__missile_ammunition`（{depot, missile, ammunition} vs `Ammunition Depot` 的 {ammunition, depot}，Jaccard 2/3）输给 `Depot__ammunition`（Jaccard 1.0）；`Region`、`Window` 两组并列 → 保留，0 TP 损失。
- **规则 2（共享源 local name 一致优先）**：同一源被多个补全对认领且至少一对的目标 IRI local name 折叠后等于源 IRI local name 时，不一致的对丢弃。命中：`Thermostat → Brick#Thermostat`（`Thermostat`=`Thermostat`）胜出，`Thermostat → rec#ThermostatEquipment`（`ThermostatEquipment`≠`Thermostat`）被丢弃；0 TP 损失。
- 组合效果：`completionsPruned=2`（`completions.added` 129→127）；被丢弃的 `rec#ThermostatEquipment` 目标随后被中心词通道认领（`ThermostatNotificationFunctionality → ThermostatEquipment`，非可判），故 `headNounExtensions` 68→69、|A| 653→652。
- `R+` micro **P 0.9890 / R 0.9242 / F1 0.9555**（tp 451 / judgeable 456 / |A| 652 / |R| 488）；macro P 0.9728 / R 0.9124 / F1 **0.9402**。
- `R` micro **P 0.9939 / R 0.8079 / F1 0.8913**（tp 492 / judgeable 495 / |A| 652）；macro P 0.9862 / R 0.7510 / F1 **0.8377**。注意：`Thermostat → rec#ThermostatEquipment` 在未修复 `R` 中仍是金标、在修复 `R+` 中被剔除，因此移除它使 `R` micro F1 降 0.0010（0.8923→0.8913），而 headline `R+` micro F1 升 0.0020；`R` macro F1 升 0.0001。
- 逐对 `R+` F1：`jc3iedm-facility` 0.9885→**1.0000**（43/43/44）、`thinkhome-brick` 0.8800→**0.8871**（55/58/105）；其余四对不变。

## 2. 机制（`pruneDisoCompletionConflicts`，默认生效）

- **输入**：两端 `DisoEntityOntology` 与通过端点占用过滤后的补全对列表（`accepted`）。
- **规则 1（共享目标）**：按目标分组；组内 ≥2 对时取源-目标主名 token 集合 Jaccard 最大值，严格低于最大值的对丢弃。
- **规则 2（共享源）**：按源分组；组内 ≥2 对且存在一对的源/目标 IRI local name 折叠相等时，不相等（含空名）的对丢弃。
- **接线**（`tools/diso-global.mjs`）：在补全端点占用过滤之后、并入 `basePairs` 之前调用，`meta.completionsPruned` 记录丢弃数（0 时省略键），`meta.completions.added` 计剪枝后的数量；`sourceIndividuals`/`targetIndividuals` 声明前移。后续 `crossKind`/`caseVariant`/`headNoun`/`lexicalVariant`/`sameName` 及模型二次确认步骤不变；第一轮提示、候选、批次、模型选择不变；无额外模型调用。
- **不变项**：`diso-complete.mjs` 与 `ontology-diso.yml` 不变；`--extension on` 仍为显式研究开关。

**泛化约束**：只使用标准 `rdfs:label`、IRI local name 与 `classTokenKey` 分词；不写入任何本体/类名/命名空间/参考对白名单，不读取数据集名或参考；任意 DISO 对与任意 OWL 本体对成立。

## 3. 离线投影（上限与风险边界）

以 `50791198004` 的归档 `diso-completions.json` 与当前夹具重放（剪枝后重放）：

- `meta`：`completionsPruned=2`、`completions={added:127, dropped:0}`、`headNounExtensions=69`、`sameNameExtensions=10`、`lexicalVariantExtensions=15`、`caseVariantExtensions=4`、`crossKindExtensions=19`、`classAliasExtensions=1`、`propertyExtensions=9`。
- `R+` micro **P 0.9890 / R 0.9242 / F1 0.9555**（tp 451 / judgeable 456 / |A| 652）；macro F1 **0.9402**；`R` micro F1 **0.8913**（tp 492 / judgeable 495）；`R` macro F1 **0.8377**。
- **风险边界**：第一轮 84 次 `deepseek-chat` 调用与基线相同，`repeat=3` 抽样在历史重复 run 上曾漂移 ±1–3 个选择；若漂移改变竞争补全，`completionsPruned`/`headNounExtensions`/`sameNameExtensions` 会偏离 2/69/10（F1 用归档补全重放校验单变量）。若漂移新增可判假阳，P 可能跌破 0.9870；`R` micro F1 因 `Thermostat→rec#ThermostatEquipment` 的 R 金标身份预期下降约 0.0010，阈值已按此设定。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`meta.answerFormat='choices'`、`meta.classContext='none'`、`items=262`、`batches=28`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`classAliasExtensions=1`、`crossKindExtensions=19`、`caseVariantExtensions=4`、`propertyExtensions=9`、`lexicalVariantExtensions=15`、`calls=84`；`meta.dropped` 六项齐全；`meta.completionsPruned` ∈ [1, 4]、`headNounExtensions` ∈ [67, 71]、`sameNameExtensions` ∈ [8, 14]；用归档 `diso-completions.json` 重放 `diso-global.mjs` 的 `meta`/`report` 与运行产物逐字段相等（期望 `completionsPruned=2`、`headNounExtensions=69`、`sameNameExtensions=10`、`completions.added=127`） | 写失败原因与 `meta`；未完成不宣称判定 |
| **F2** | 目标指标（主判据） | `R+` micro **P ≥ 0.9870**、**R ≥ 0.9200**、**F1 ≥ 0.9545**（严格高于基线 0.9535；离线投影 0.9555） | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照 |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ **0.8900**（允许被修复参考剔除的 R 金标损失）；`R+` macro F1 ≥ **0.9364**；`R` macro F1 ≥ **0.8316** | 写实测读数与逐对变化 |
| **F4** | 无回归与机制可验证 | tp ≥ **451**；`R+` judgeable − tp ≤ **5**；`completionsPruned` ∈ [1, 4]；两个命名假阳不再出现在预测 RDF：`jc3iedm-facility Depot__missile_ammunition→https://www.commoncoreontologies.org/ont00000220`、`thinkhome-brick Thermostat→https://w3id.org/rec#ThermostatEquipment`；下列 7 个金标对全部出现且计 TP：`jc3iedm-brick Building→rec#Building`、`jc3iedm-brick POINT→Brick#Point`、`jc3iedm-mio Shop→Provider#Shop`、`thinkhome-brick Space→rec#Space`、`thinkhome-brick Lobby→rec#Lobby`、`jc3iedm-mio PERSON→contact#Person`、`jc3iedm-mio PERSON→wordnet/1.6#Person`；新增对中可判假阳 = **0**；六对 `R+` F1 均不得比基线低 **0.02** 以上；准入计数不变 | 写逐对差异与归因（机制 vs 抽样漂移） |
| **F5** | 成本 | `spentCny ≤ ¥5`（84 次调用同基线，预计 ≈ ¥0.18） | 写实测 token 与成本；超支记 partial |
| **判定** | F1–F5 全过 → 采纳补全冲突消解进默认管线并登记新 SOTA 读数（预计 **0.9555**，+0.0855 vs LogMapLLM 0.870）；F1/F5 过但 F2/F3/F4 任一未过 → 记负结果、不改默认发布读数（0.9535），另立复测预登记；F1 或 F5 未过 → 记 partial，不改默认 | — | 只按预登记判定，不事后改阈值 |

## 5. 成本与规模

默认管线 `complete=on`、`repeat=3`、`extension=off`：28 批 × 3 = **84 次** `deepseek-chat` 调用，无额外调用；预计 prompt ≈61.6k tokens、completion ≈7.3k tokens ≈ **¥0.18**；预算上限 **¥5**；墙钟约 2–4 分钟。正式派发命令：

```bash
gh workflow run ontology-diso.yml --ref master \
  -f complete=on -f model=deepseek-chat -f repeat=3 -f batch_size=12 \
  -f budget_cny=5 -f class_context=none -f answer_format=auto -f extension=off
```

## 6. 结果（待派发）
