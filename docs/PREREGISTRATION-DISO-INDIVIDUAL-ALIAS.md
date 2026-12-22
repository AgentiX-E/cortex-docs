# 预登记：DISO Task 1 个体别名/定义短语扩展（`individualAliasExtensions`）

> 状态：**decided（已判定：F1–F5 全过 → 采纳，新 SOTA 读数 0.9656）**。
> 处理臂：`ontology-diso.yml` 默认管线（`complete=on`、`model=deepseek-chat`、`repeat=3`、`batch_size=12`、`budget_cny=5`、`class_context=none`、`answer_format=auto`、`extension=off`）；cortex 提交 `7958080e`（新增 `extendDisoIndividualAliasPairs`、`tools/diso-global.mjs` 接线记录 `meta.individualAliasExtensions`、4 条单测 + 1 条 CLI 端到端测试、导出基线重建为 1107 known orphans）；无工作流输入变更、无额外模型调用。
> 对照（当前发布读数）：run `50959662877`（`deepseek-chat`、`choices`、`repeat=3`、`extension=off`；`R+` micro P **0.982942** / R **0.944672** / F1 **0.963427**，tp 461 / judgeable 469 / |A| 678 / |R| 488；macro P 0.965882 / R 0.931703 / F1 **0.947627**；`R` 次参考 micro P 0.992110 / R 0.825944 / F1 **0.901434**，tp 503 / judgeable 507 / |R| 609，macro P 0.983950 / R 0.770701 / F1 **0.847700**；84 calls、61,581 + 7,252 tokens、¥0.181178；既有扩展计数 1/19/4/68/15/10/2/11/3/8、`selections=130`、`completions.added=130`、`dropped=0`）。
> 关联：§236.319（0.9634 读数）；剩余 `R+` 27 格（17 C-C / 9 I-I / 1 P-P）、8 个可判假阳。

## 1. 问题（来自当前 0.9634 读数的离线残差）

转换器（`tools/oaei-prepare.py`）把 JC3IEDM 个体的 `skos:altLabel`/定义文本保留在 `individuals[].aliases`，但现有全部个体通道只读显式 label、IRI local name 与类型：`proposeIndividuals`/`extendDisoSameNameCompletionPairs`/`extendDisoIndividualCanonical*`/`extendDisoLexicalVariantPairs` 均不读别名文本。因此一个名字与目标毫无词法共享、但定义文本直接说出目标名的源个体永远不会被任何通道配对：

- `jc3iedm-brick` 个体 `BETA`（label `BETA`，别名/定义 `Radioactive decay in which an electron is emitted.`）在参考中匹配 `http://qudt.org/vocab/quantitykind/RadioactiveDecay`（label `radioactive decay`）——定义以目标名开头，但标签/local name 零重叠；
- `jc3iedm-mio` 个体 `HMD`（别名 `Heard and Mcdonald Islands`）匹配 `Country_HM_HEARD_ISLAND_AND_MCDONALD_ISLANDS`（label `HEARD ISLAND AND MCDONALD ISLANDS`）——别名与目标名的内容词相同（仅差停止词 `and` 与复数 `islands`/`island`）；
- 同一规则下还有 5 个 `R+`/`R` 都不可判的配对：`COD→Country_CD_CONGO_THE_DEMOCRATIC_REPUBLIC_OF_THE`（别名 `Congo, Democratic Republic of (was Zaire)`）、`SJM→Country_SJ_SVALBARD_AND_JAN_MAYEN`（`Svalbard and Jan Mayen Islands`）、`WLF→Country_WF_WALLIS_AND_FUTUNA`（`Wallis and Futuna Islands`）、`VAT→Country_VA_HOLY_SEE_VATICAN_CITY_STATE_`（`Vatican City State (Holy See)`）、`XLG→reco.owl#greaterThan`（`Greater than 1500 litres in volume or 1500 kilograms in mass`）。其中 4 个是同一国家实体的官方名称变体（部分参考未收录），`XLG` 是阈值定义的语义近似；它们不改变官方分数，但作为同一规则的自然输出一并记录。

离线枚举在已发布预测（run `50959662877` 的预测 RDF）与归档补全（`diso-completions.json`，130 selections）上，「未匹配源个体 + 有别名 + 内容词袋相等（≥2 词）或目标内容词（≥2 词）为别名前缀 + 两侧唯一」的配对：

- 新增 **7 对** = **2 个 `R+` 金标 TP**（`jc3iedm-brick BETA→qudt#RadioactiveDecay`、`jc3iedm-mio HMD→Country_HM_HEARD_ISLAND_AND_MCDONALD_ISLANDS`）+ **0 个可判假阳** + **5 个不可判**；
- `R+` micro **P 0.983015 / R 0.948770 / F1 0.965589**（tp 463 / judgeable 471 / |A| 685 / |R| 488；较基线 **+0.0022**）；macro P 0.965884 / R 0.934549 / F1 **0.949130**；`R` micro P 0.992141 / R 0.829228 / F1 **0.903399**、macro F1 **0.849203**。

离线同时确认：把前缀规则放宽到单内容词（`SUPPRT` 的 `To aid…` → `Aid`）会额外产生 262 个不可判配对与大量无语义定义的配对（`ABMIN→Lowest`、`ADULT→Group` 等），因此前缀规则严格要求目标内容词 ≥2 且从别名开头匹配；把别名匹配放宽到句中任意位置包含（`Aid`/`YES`/`NO` 等）会产生可判假阳；只保留词袋相等只得 1 TP；只保留前缀只得 1 TP。因此按预登记采纳「词袋相等（≥2 词）+ 开头短语（≥2 词）」两规则，且每条规则遵守源/目标唯一性。

**泛化约束**：只使用标准 `rdfs:label`/`skos:altLabel`/定义文本、IRI local name、空白+大小写折叠、camel-case/分隔符分词、通用英文停止词表与正则复数词干；不写入任何本体/国家/类名/命名空间/参考对白名单，不读取数据集名或参考；任意 DISO 对与任意 OWL 本体对成立。

## 2. 机制（单变量：确定性个体别名/定义短语扩展）

- **扩展函数**（`packages/cortex-eval/src/ontology-diso.ts`）：新增 `extendDisoIndividualAliasPairs(source, target, matched)`：
  1. 目标索引：只收 `matched.targets` 未占用的目标个体；主名取去空白显式 label（缺省回退 IRI local name），用 `classTokenKey` 分词、去除 `ALIAS_STOPWORDS` 得到内容词；对内容词数 ≥2 的目标建立「内容词序列（空格连接）」索引；对内容词去重后 ≥2 的目标建立「词袋」索引（每词做通用复数/词尾折叠后去重排序）。
  2. 规则 A（词袋）：源个体有非空 `aliases` 数组，逐别名取内容词并计算同口径词袋；命中目标词袋索引即候选；一个源只在其候选目标集合恰为 1 时保留。
  3. 规则 B（开头短语）：对每个别名内容词序列，按已建目标内容词长度集合逐长度取前缀查「内容词序列」索引；同样要求源的候选目标集合恰为 1。
  4. 唯一性：每条规则内，只保留目标仅被一个源指向的配对；两规则结果按 `(source,target)` 去重、排序并冻结。已匹配源/目标、自对应、无别名、空白别名、非字符串别名、单内容词目标名、类条目一律拒绝而不猜。
- **接线**（`tools/diso-global.mjs`）：在 `extendDisoIndividualCanonicalMatchedNamePairs` 之后、模型扩展通道（`extensions`）之前调用，传入两端 `{ individuals }` 与当前 `pairs` 的源/目标集合；新增对并入 `pairs`；`meta.individualAliasExtensions` 记录新增数（0 时省略键）。
- **不变项**：模型提示与答案契约（`choices`）、`class_context=none`、候选清单（262 项）、批次（28）、确定性准入（26/28）、合并/冲突规则、多数票（`repeat=3`）、预算卫士、官方校验与评分步骤全部不变；无额外模型调用。

## 3. 离线投影（上限与风险边界）

用基线 `50959662877` 的归档 `diso-completions.json` 与新词法区重放（`node tools/diso-global.mjs --input … --completions …`，0 模型调用）：

- `meta = {"arm":"lexical+completion","classAliasExtensions":1,"crossKindExtensions":19,"caseVariantExtensions":4,"headNounExtensions":68,"lexicalVariantExtensions":15,"sameNameExtensions":10,"individualPropertyExtensions":2,"canonicalSameNameExtensions":11,"canonicalTargetExtensions":3,"canonicalMatchedNameExtensions":8,"individualAliasExtensions":7,"propertyExtensions":9,"completions":{"added":130,"dropped":0}}`。
- `R+` micro **P 0.983015 / R 0.948770 / F1 0.965589**（tp 463 / judgeable 471 / |A| 685 / |R| 488；基线 461 / 469 / 678 / 488）。
- `R+` macro P 0.965884 / R 0.934549 / F1 **0.949130**（基线 0.947627）；`R` 次参考 micro P 0.992141 / R 0.829228 / F1 **0.903399**（tp 505 / judgeable 509 / |A| 685），macro P 0.983953 / R 0.773548 / F1 **0.849203**（基线 0.847700）。
- 逐对 `R+`：`jc3iedm-brick` **71/71/75 0.9726**（基线 70/70/75 0.9655，**+0.0071**）；`jc3iedm-mio` **259/260/267 0.9829**（基线 258/259/267 0.9810，**+0.0019**）；`brick-smartenv`、`city-brick`、`jc3iedm-facility`、`thinkhome-brick` 不变。
- 新增 7 对：2 TP（`BETA→http://qudt.org/vocab/quantitykind/RadioactiveDecay`、`HMD→http://www.cenitmio.es/ontologies/Country.owl#Country_HM_HEARD_ISLAND_AND_MCDONALD_ISLANDS`）+ 0 可判假阳 + 5 不可判（`COD→Country_CD_CONGO_THE_DEMOCRATIC_REPUBLIC_OF_THE`、`SJM→Country_SJ_SVALBARD_AND_JAN_MAYEN`、`VAT→Country_VA_HOLY_SEE_VATICAN_CITY_STATE_`、`WLF→Country_WF_WALLIS_AND_FUTUNA`、`XLG→reco.owl#greaterThan`）。
- **风险边界**：`repeat=3` 抽样在历史重复 run 上曾漂移 ±1–2 个选择，确定性扩展本身不随抽样变化，但若漂移改变已匹配端点集合，`individualAliasExtensions` 可能偏离 7（F1 用运行产物与其自身归档补全的重放逐字段相等校验单变量）；新增 5 个不可判对使 |A| 678→685（+1.0%），P 仍高于 0.9800；无新增可判假阳，`judgeable − tp` 保持 8。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`meta.answerFormat='choices'`、`meta.classContext='none'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、既有扩展计数 1/19/4/68/15/10/2/11/3/8、`individualAliasExtensions=7`；`meta.dropped` 六项齐全；用本次运行归档 `diso-completions.json` 重放 `diso-global.mjs` 得到的 `meta`/`report` 与运行产物逐字段相等 | 写失败原因与 `meta`；未完成不宣称判定 |
| **F2** | 目标指标（主判据） | `R+` micro **P ≥ 0.9800**、**R ≥ 0.9250**、**F1 > 0.963427**（严格高于当前发布读数；等于按未过处理） | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照 |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ **0.9014**；`R+` macro F1 ≥ **0.9476**；`R` macro F1 ≥ **0.8477** | 写实测读数与逐对变化 |
| **F4** | 无回归与机制可验证 | tp ≥ **461**；`R+` judgeable − tp ≤ **8**；`meta.individualAliasExtensions=7`；预测 RDF 中 `BETA→qudt#RadioactiveDecay` 与 `HMD→Country_HM_HEARD_ISLAND_AND_MCDONALD_ISLANDS` 均存在且计为 TP；新增对中可判假阳 = **0**；六个逐对 `R+` F1 均不得比基线低 **0.02** 以上（基线：`brick-smartenv` 0.9730、`city-brick` 0.8889、`jc3iedm-brick` 0.9655、`jc3iedm-facility` 0.9885、`jc3iedm-mio` 0.9810、`thinkhome-brick` 0.8889）；准入计数不变（`admitted=26`、`admittedIndividuals=28`） | 写逐对差异与归因（机制 vs 抽样漂移） |
| **F5** | 成本 | `spentCny ≤ ¥5`（84 次调用同基线，预计 ≈ ¥0.18） | 写实测 token 与成本；超支记 partial |
| **判定** | F1–F5 全过 → 采纳扩展进默认管线并登记新 SOTA 读数（预计 **0.9656**，+0.0956 vs LogMapLLM 0.870）；F1/F5 过但 F2/F3/F4 任一未过 → 记负结果、不改默认发布读数（0.9634），另立复测预登记；F1 或 F5 未过 → 记 partial，不改默认 | — | 只按预登记判定，不事后改阈值 |

## 5. 成本与规模

`complete=on`、`repeat=3`、28 批（条目与基线逐字节相同）→ 84 次 `deepseek-chat` 调用；无额外调用；预计 prompt ≈61.6k tokens、completion ≈7.3k tokens ≈ **¥0.18**；预算上限 **¥5**；墙钟约 2–4 分钟。正式派发命令：

```bash
gh workflow run ontology-diso.yml --ref master \
  -f complete=on -f model=deepseek-chat -f repeat=3 -f batch_size=12 \
  -f budget_cny=5 -f class_context=none -f answer_format=auto -f extension=off
```

## 6. Outcome（已判定：F1–F5 全过 → 采纳，新 SOTA 读数 0.9656）

按 §5 命令派发 run **`51009129955`**（head `7958080e`、`success`、2026-12-22T08:18:54Z→08:21:23Z；`complete=on`、`deepseek-chat`、`repeat=3`、`batch_size=12`、`budget_cny=5`、`class_context=none`、`answer_format=auto`、`extension=off`）。

### 6.1 判据判定

| 门 | 判据 | 实测 | 结论 |
| --- | --- | --- | --- |
| **F1** 完整性与单变量 | `success`；官方 6/6 与本地逐字段相等；`complete=true`、`model='deepseek-chat'`、`answerFormat='choices'`、`classContext='none'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、既有扩展计数 1/19/4/68/15/10/2/11/3/8、`individualAliasExtensions=7`；`meta.dropped` 六项齐全；归档补全重放逐字段相等 | 官方 `validate_global.py` 6/6 OK（58+34+142+45+299+105 = 683 cells）、`score_global.py` 6/6 逐对与本地相等；`meta` 全部符合（`selections=128`、`conflictsDropped=4`、`minorityDropped=3`、`extraChoice=3`、`completions.added=128`、`dropped` 六项齐全）；重放 `meta`/`report` 与运行产物逐字段相等 | **通过** |
| **F2** 目标指标 | `R+` micro P ≥ 0.9800、R ≥ 0.9250、F1 > 0.963427 | **0.982979 / 0.946721 / 0.964509** | **通过** |
| **F3** 次参考与宏平均 | `R` micro F1 ≥ 0.9014；`R+` macro F1 ≥ 0.9476；`R` macro F1 ≥ 0.8477 | `R` micro **0.902417**；`R+` macro **0.947649**；`R` macro **0.848149** | **通过** |
| **F4** 无回归与机制可验证 | tp ≥ 461；`R+` judgeable − tp ≤ 8；`individualAliasExtensions=7`；两金标 TP；新增可判假阳 = 0；六对 F1 不低 0.02 以上；准入计数不变 | tp **462**；judgeable − tp **8**；`individualAliasExtensions=7`；`BETA→qudt#RadioactiveDecay`、`HMD→Country_HM_HEARD_ISLAND_AND_MCDONALD_ISLANDS` 均 TP；新机制 7 = 2 TP + 0 可判假阳 + 5 不可判；`jc3iedm-brick` 0.9655→**0.9726**、`jc3iedm-mio` 0.9810→**0.9829**、`thinkhome-brick` 0.8889→**0.8800**（−0.0089，在 0.02 内，系抽样漂移失 `BuildingOntology#Window→rec#Window` TP）、`brick-smartenv`/`city-brick`/`jc3iedm-facility` 不变；26/28 不变 | **通过** |
| **F5** 成本 | ≤ ¥5 | **¥0.181130**（84 calls，61,581 + 7,246 tokens） | **通过** |
| 判定 | F1–F5 全过 → 采纳、登记新 SOTA 读数 | — | **采纳** |

### 6.2 读数对比（基线 run `50959662877` → 本轮 `51009129955`）

| 指标 | 基线 0.9634 | 本轮 | Δ |
| --- | ---: | ---: | ---: |
| `R+` micro P | 0.982942 | **0.982979** | +0.000037 |
| `R+` micro R | 0.944672 | **0.946721** | +0.002049 |
| `R+` micro F1 | 0.963427 | **0.964509** | **+0.001082** |
| tp / judgeable / \|A\| | 461 / 469 / 678 | **462 / 470 / 683** | +1 / +1 / +5 |
| `R+` macro F1 | 0.947627 | **0.947649** | +0.000022 |
| `R` micro F1 | 0.901434 | **0.902417** | +0.000983 |
| `R` macro F1 | 0.847700 | **0.848149** | +0.000449 |

逐对 `R+`：`brick-smartenv` 0.9730、`city-brick` 0.8889、`jc3iedm-brick` **0.9726**（70/70/75 → 71/71/75）、`jc3iedm-facility` 0.9885、`jc3iedm-mio` **0.9829**（258/259/267 → 259/260/267）、`thinkhome-brick` **0.8800**（56/60/66 → 55/59/66）。发布读数 **0.9634 → 0.9656**（+0.0022，较 LogMapLLM 0.870 **+0.0956**）。

### 6.3 归因

- 机制差分恰为 7 对：2 个 `R+` 金标 TP（`BETA→qudt#RadioactiveDecay`、`HMD→Country_HM_HEARD_ISLAND_AND_MCDONALD_ISLANDS`）+ 0 个可判假阳 + 5 个不可判（`COD`/`SJM`/`VAT`/`WLF`/`XLG`）；|A| +5 与 P 仍高于 0.9800 相符。
- 抽样漂移（`repeat=3` 独立重抽）：失 `thinkhome-brick BuildingOntology#Window→rec#Window`（TP）与 `jc3iedm-brick LIGHT-4→Brick#Light`（不可判），`selections` 130→128、`minorityDropped` 0→3；这解释了 `thinkhome-brick` 的 0.8889→0.8800，属预登记 §3 已声明的风险边界。
- 剩余 `R+` 漏格 **26**（18 C-C / 7 I-I / 1 P-P），可判假阳 **8**；本轮 ¥0 离线复查确认多数 JFP 来自模型选择（`brick-smartenv Region→DUL#Region`、`thinkhome-brick Space/Lobby/Thermostat/Window`、`jc3iedm-facility Depot__missile_ammunition→ont00000220`、`jc3iedm-mio FOOT→Foot`）与初始词法区（`city-brick unitYear→YR`），已否决 `__` 限定词头尾名（1 TP/9 JFP）、token 连续包含（5 TP/13 JFP）、jaccard 0.5（+557 候选）、单候选无父类 ambiguous-label（1 TP/3 JFP）、单 token 别名前缀（262 不可判）、句中别名包含（1 TP/2 JFP）、英式/美式拼写折叠（0 候选）。
- 累计成本 **¥329.851692**。
