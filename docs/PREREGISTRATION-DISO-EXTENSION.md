# 预登记：DISO Task 1 同名多目标二次确认（已匹配源实体 → 未占用同 kind 同名目标）

> 状态：**decided（负结果：F2/F5 过，F1/F3/F4 未过；不采纳，`extension` 默认保持 `off`，发布读数保持 0.9389；见 §6）**。
> 处理臂：`ontology-diso.yml`（`complete=on`、`model=deepseek-chat`、`repeat=3`、`batch_size=12`、`budget_cny=5`、`class_context=none`、`answer_format=auto`、`extension=on`）；cortex 提交 `feat(eval): add a same-name extension pass for matched DISO sources`（`packages/cortex-eval/src/ontology-diso-completion.ts` `buildDisoExtensionItems` / `acceptDisoExtensionSelections` / `buildDisoExtensionPrompt`、`tools/diso-complete.mjs` 二阶段扩展通道、`tools/diso-global.mjs` 接线、`tools/__tests__/test_diso_completions_cli.py`、`tools/__tests__/test_diso_global_cli.py`、`packages/cortex-eval/src/__tests__/ontology-diso-completion.test.ts`、`.github/workflows/ontology-diso.yml` `extension` 输入、导出台账）。
> 对照（当前发布读数）：run `50767700117`（`deepseek-chat`、`choices`、`repeat=3`、`extension=off`；`R+` micro P **0.9843** / R **0.8975** / F1 **0.9389**，tp 438 / judgeable 445 / |A| 561 / |R| 488；macro P 0.9656 / R 0.8857 / F1 **0.9213**；`R` 次参考 micro P 0.9937 / R 0.7800 / F1 **0.8740**，tp 475 / judgeable 478 / |R| 609；84 calls、61,581 + 7,248 tokens、¥0.181146；`caseVariantExtensions=4`、`crossKindExtensions=19`、`classAliasExtensions=1`、`propertyExtensions=9`、`conflictsDropped=5`、`minorityDropped=0`、`extraChoice=3`、`selections=130`）。
> 关联：§236.304（大小写变体补齐，0.9389 读数）；当前 `R+` 剩余 50 格 = 29 C-C / 19 I-I / 0 I-C / 1 P-P / 1 I-P；剩余 7 个可判假阳不变。

## 1. 问题（来自当前 0.9389 读数的离线残差）

当前 `R+` 的 50 个漏格中，有一类**源实体已被对齐到同名目标、但仍有未占用的同 kind 同名目标**的对：参考对齐允许同名实体 many-to-many，而第一轮候选清单是一次性给出的，模型在「同名多选」时倾向只选一个，于是第二、第三个同名目标留在残差里：

- `jc3iedm-brick`：源类 `Building` 已对齐到 `Brick#Building`（`R+` 金标），`rec#Building` 未占用且为 `R+` 金标；源类 `POINT` 已对齐到 `rec#Point`，`Brick#Point` 未占用且为 `R+` 金标；
- `jc3iedm-mio`：源类 `Shop` 已对齐到 `e_response#Shop`，`Provider#Shop` 未占用且为 `R+` 金标；
- `thinkhome-brick`：源类 `Space` 已对齐到 `Brick#Space`（该对本身是 `R+` 可判假阳），`rec#Space` 未占用且为 `R+` 金标；源类 `Lobby` 已对齐到 `Brick#Lobby`（可判假阳），`rec#Lobby` 未占用且为 `R+` 金标；
- 另有 8 对非可判候选（`brick-smartenv Agent→DUL#Agent/foaf#Agent`、`city-brick Point→rec#Point`、`jc3iedm-brick WATER-2→Brick#Water`、`thinkhome-brick Building/Zone/Room` 等）与 2 个可判假阳候选（`brick-smartenv Organization→DUL#Organization`、`city-brick Person→rec#Person`）。

离线枚举（以基线 `50767700117` 的归档 `diso-completions.json` 为已匹配状态，再叠加确定性跨类型与大小写变体扩展）得到 **14 个条目 / 15 个候选对**：5 个 `R+` 金标 TP、2 个 `R+` 可判假阳、8 个非可判；**0 个额外调用之外的确定性改动**。若模型全选 15 对：`R+` tp 443 / judgeable 452 / P 0.9801 / R 0.9078 / F1 0.9426；若只选 5 个金标：tp 443 / judgeable 450 / P 0.9844 / F1 0.9452；若全部拒绝：读数保持 0.9389。

竞品对照：DISO 公开 Task 1 表的 LogMap 家族按字符串相似度+逻辑推理做一对一/一对多匹配，没有「已匹配源实体的第二次同名候选确认」通道；cortex 在确定性词法区与第一轮补全之上增加一条受预算约束的第二轮封闭候选确认，所有候选仍由解析器映射回声明 ID，模型不能发明目标。

## 2. 机制（单变量：同名多目标二次确认，`--extension on` 显式开关）

- **候选构造**（`packages/cortex-eval/src/ontology-diso-completion.ts`）：新增 `buildDisoExtensionItems(sourceOntology, targetOntology, pairs, options)` 与形状类型 `DisoExtensionEntity` / `DisoExtensionOntology` / `DisoExtensionCandidate` / `DisoExtensionItem`：
  1. 收集两端类与个体（类取 `label ?? local name`、`subClassOf` 局部名、`note`；个体取 `label ?? local name`、`types`、`aliases`；畸形条目跳过）。
  2. 已有同名对：遍历 `pairs`，两端实体存在、同 kind、折叠名（`\s+` 折叠、trim、lowercase）相等且非自对应，记录为该源的 `existing` 上下文。
  3. 候选：对每个有 `existing` 的源实体，列出目标侧未被 `pairs` 占用、同 kind、折叠名相等的全部实体，按 IRI 码点排序、去重、`maxCandidates` 截断；无候选的源不产生条目。条目、候选与 `existing` 均规范排序冻结。
  4. 函数不读取任何 IRI、数据集名或参考对常量，仅依赖两端实体、折叠规则与已匹配对集合。
- **二阶段调用**（`tools/diso-complete.mjs`）：新增 `--extension off|on`（默认 `off`，off 时输出与基线逐字节相同）。`on` 时：
  1. 第一轮类/个体补全与合并规则完全不变（提示、条目、批次、确定性准入、多数票、冲突丢弃全部不变）。
  2. 第一轮选择按与 `diso-global.mjs` 相同的合并规则形成有效对，再叠加 `extendDisoIndividualClassPairs` 与 `extendDisoCaseVariantPairs`（使将被确定性臂占用的目标不进入扩展清单），构造扩展条目。
  3. 扩展条目作为**独立批次**追加调用（不改第一轮提示与批次），多数票阈值同 `repeat`；选择写入 payload 的 `extensions` 映射，与 `completions` 分开。
  4. `meta` 增加 `extension`、`extensionItems`、`extensionBatches`、`extensionSelections`；`items=262`、`batches=28` 不变。
- **提示**（`buildDisoExtensionPrompt`）：每个条目打印源实体、`already matched to:` 的既有同名目标、封闭候选列表 `a, b, ...` 与规则标签 `[same-name-extension]`；系统提示要求只选择「同一概念在另一词汇表中的对应」，拒绝更宽/更窄/上层本体/同名不同概念；`answer_format` 与 `class_context` 开关同第一轮（默认 `choices`、`none`）。
- **接受校验**（`acceptDisoExtensionSelections`）：`tools/diso-global.mjs` 在大小写变体扩展之后读取 `extensions`，逐对复核「目标仍未占用、源已与同 kind 同名目标配对、提议对同 kind 同名、非重复」后才并入预测；`meta.extensionCompletions` 记录接受数（0 时省略键）。
- **不变项**：第一轮提示与答案契约、候选列表、确定性准入、合并/冲突规则、多数票、预算卫士、官方校验与评分步骤均不变；`extension=off` 时输出与基线逐字节相同。

**泛化约束**：只使用标准 `rdfs:label`（或 IRI local name）折叠、kind（类/个体）与「已匹配同名对 / 未占用目标」结构条件；不写入任何本体/类名/参考对白名单；任意 DISO 对与任意 OWL 本体对成立。

## 3. 离线投影（上限与风险边界）

以基线 `50767700117` 的归档 `diso-completions.json` 重放（`diso-complete.mjs --items-only --extension on` 与离线合并）：

- 确定性扩展清单（仅词法区 + 准入）在真实夹具上为 0；叠加第一轮模型选择与确定性跨类型/大小写变体后为 **14 个条目 / 15 个候选对**（5 金标 + 2 可判假阳 + 8 非可判）。
- 扩展批次：14 条 / 每批 12 条 = **2 批**；`repeat=3` 增加 **6 次调用**，总调用 84 → **90**；预计增量成本 ≈ ¥0.01–0.03，总计 ≈ **¥0.19–0.22**。
- 若模型全选 15 对：`R+` micro **P 0.9801 / R 0.9078 / F1 0.9426**（tp 443 / judgeable 452 / |A| 576）；若只选 5 金标：**P 0.9844 / R 0.9078 / F1 0.9452**（tp 443 / judgeable 450）；若全拒绝：0.9389 不变。
- **风险边界**：第一轮 84 次调用与基线逐字节相同，但 `repeat=3` 抽样在历史重复 run 上曾漂移 ±1–2 个选择；若漂移新增可判假阳，P 可能跌破 0.9800；若模型只接受 0–1 个金标，F1 不会严格高于 0.9389。故 F2/F4 由判据而非事后解释裁决。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`meta.answerFormat='choices'`、`meta.classContext='none'`、`meta.extension='on'`、`items=262`、`batches=28`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`classAliasExtensions=1`、`crossKindExtensions=19`、`caseVariantExtensions=4`、`propertyExtensions=9`；`extensionItems ≥ 12`、`extensionBatches = ceil(extensionItems / 12)`、`calls = 84 + 3 × extensionBatches`；`meta.dropped` 六项齐全 | 写失败原因与 `meta`；未完成不宣称判定 |
| **F2** | 目标指标（主判据） | `R+` micro **P ≥ 0.9800**、**R ≥ 0.8975**、**F1 ≥ 0.9400**（严格高于基线 0.9389 才采纳） | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照 |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ **0.8740**；`R+` macro F1 ≥ **0.9213** | 写实测读数与逐对变化 |
| **F4** | 无回归与机制可验证 | tp ≥ **438**；`R+` judgeable − tp ≤ **9**；`meta.extensionCompletions ≥ 1` 且 ≤ 15；下列 5 个金标对中至少 **3** 个出现在预测 RDF 且计为 TP：`jc3iedm-brick Building→https://w3id.org/rec#Building`、`jc3iedm-brick POINT→https://brickschema.org/schema/Brick#Point`、`jc3iedm-mio Shop→http://www.cenitmio.es/ontologies/Provider.owl#Shop`、`thinkhome-brick Space→https://w3id.org/rec#Space`、`thinkhome-brick Lobby→https://w3id.org/rec#Lobby`；六对 `R+` F1 均不得比基线低 **0.02** 以上；准入计数不变（`admitted=26`、`admittedIndividuals=28`） | 写逐对差异与归因（机制 vs 抽样漂移） |
| **F5** | 成本 | `spentCny ≤ ¥5`（第一轮 84 次调用同基线，预计总计 ¥0.19–0.22） | 写实测 token 与成本；超支记 partial |
| **判定** | F1–F5 全过 → 采纳同名多目标二次确认，工作流 `extension` 默认值改为 `on` 并登记新 SOTA 读数；F1/F5 过但 F2/F3/F4 任一未过 → 记负结果、不改默认发布读数（0.9389）、`extension` 默认保持 `off`，另立复测预登记；F1 或 F5 未过 → 记 partial，不改默认 | — | 只按预登记判定，不事后改阈值 |

## 5. 成本与规模

`complete=on`、`repeat=3`、`extension=on`：第一轮 28 批 84 次调用与基线逐字节相同，扩展 2 批 × 3 = 6 次调用，总 **90 次** `deepseek-chat` 调用；预计 prompt ≈63k tokens、completion ≈7.6k tokens ≈ **¥0.19–0.22**；预算上限 **¥5**；墙钟约 3–5 分钟。正式派发命令：

```bash
gh workflow run ontology-diso.yml --ref master \
  -f complete=on -f model=deepseek-chat -f repeat=3 -f batch_size=12 \
  -f budget_cny=5 -f class_context=none -f answer_format=auto -f extension=on
```


## 6. 结果（run `50776160793`，`success`，2026-12-21 10:03:25→10:07:07 UTC，约 3.7 分钟）

**判定：负结果，不采纳。** F2 与 F5 通过，但 F1（批次数公式）、F3（宏平均回落）与 F4（命名金标对数不足、`brick-smartenv` F1 跌幅超过 0.02）未过。按预登记：发布读数保持 **0.9389**，工作流 `extension` 默认保持 `off`，`--extension on` 仅作研究开关；本轮成本 **¥0.196454**，累计 **¥305.315229**。

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`meta.answerFormat='choices'`、`meta.classContext='none'`、`meta.extension='on'`、`items=262`、`batches=28`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`classAliasExtensions=1`、`crossKindExtensions=19`、`caseVariantExtensions=4`、`propertyExtensions=9`；`extensionItems ≥ 12`、`extensionBatches = ceil(extensionItems / 12)`、`calls = 84 + 3 × extensionBatches`；`meta.dropped` 六项齐全 | `success`；官方 6/6 `OK`（44/27/98/43/273/84 = 569 cells）、`score_global.py` 6/6 与本地逐字段一致；`meta` 全部符合（`extension='on'`、`items=262`、`batches=28`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`extensionItems=14`、`classAliasExtensions=1`、`crossKindExtensions=19`、`caseVariantExtensions=4`、`propertyExtensions=9`、`complete=true`）；`dropped` 六项仅 `extraChoice=3`；**但 `extensionBatches=5`（每个本体对单独分块：2/2/3/1/6 条各 1 批），不等于 `ceil(14/12)=2`**；`calls=99=84+3×5` | **未过**（仅批次数公式） |
| **F2** | 目标指标（主判据） | `R+` micro P ≥ 0.9800、R ≥ 0.8975、F1 ≥ 0.9400 | **P 0.9821 / R 0.9016 / F1 0.9402**（tp 440 / judgeable 448 / \|A\| 569 / \|R\| 488） | **通过** |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ 0.8740；`R+` macro F1 ≥ 0.9213 | `R` micro **0.8822**（tp 483 / judgeable 486 / \|A\| 569）通过；macro P 0.9582 / R 0.8908 / F1 **0.9201**（基线 0.9213，−0.0012） | **未过** |
| **F4** | 无回归与机制可验证 | tp ≥ 438；`R+` judgeable − tp ≤ 9；`meta.extensionCompletions` 1–15；5 个命名金标对至少 3 个出现且计 TP；六对 `R+` F1 均不得比基线低 0.02 以上；准入计数不变 | tp **440**；judgeable − tp **8**；`extensionCompletions=8`；命名金标仅 **2/5**（`thinkhome-brick Space→rec#Space`、`Lobby→rec#Lobby`；`jc3iedm-brick Building`、`jc3iedm-brick POINT`、`jc3iedm-mio Shop` 模型均拒绝）；`brick-smartenv` 0.9730→**0.9474（−0.0256）**；准入 26/28 不变 | **未过** |
| **F5** | 成本 | `spentCny ≤ ¥5` | **¥0.196454**（99 calls，67,383 prompt + 7,711 completion tokens） | **通过** |
| 判定 | F1/F5 过但 F3/F4 未过 → 记负结果、不改默认发布读数（0.9389）、`extension` 默认保持 `off`，另立复测预登记 | — | 发布读数保持 **0.9389**；`--extension` 为显式研究开关 | **负结果** |

### 6.1 读数与基线对比

| 指标（`R+` 为主） | 基线 `50767700117` | 本轮 `50776160793` | Δ |
| --- | ---: | ---: | ---: |
| micro P / R / F1 | **0.9843 / 0.8975 / 0.9389** | **0.9821 / 0.9016 / 0.9402** | −0.0022 / +0.0041 / +0.0013 |
| tp / judgeable / predicted | 438 / 445 / 561 | 440 / 448 / 569 | +2 / +3 / +8 |
| macro P / R / F1 | 0.9656 / 0.8857 / **0.9213** | 0.9582 / 0.8908 / **0.9201** | −0.0074 / +0.0051 / **−0.0012** |
| `R` micro P / R / F1 | 0.9937 / 0.7800 / **0.8740** | 0.9938 / 0.7931 / **0.8822** | +0.0001 / +0.0131 / +0.0082 |
| prompt / completion tokens | 61,581 / 7,248 | 67,383 / 7,711 | +5,802 / +463 |
| 成本 CNY | ¥0.181146 | ¥0.196454 | +¥0.015308（1.0845×） |

逐对 `R+`（tp / judgeable / predicted / |R|，F1）：

| pair | 基线 | 本轮 | ΔF1 |
| --- | --- | --- | ---: |
| `brick-smartenv` | 18 / 19 / 42 / 18，0.9730 | 18 / 20 / 44 / 18，0.9474 | **−0.0256** |
| `city-brick` | 16 / 17 / 27 / 19，0.8889 | 16 / 17 / 27 / 19，0.8889 | 0 |
| `jc3iedm-brick` | 57 / 57 / 98 / 75，0.8636 | 57 / 57 / 98 / 75，0.8636 | 0 |
| `jc3iedm-facility` | 42 / 43 / 43 / 43，0.9767 | 42 / 43 / 43 / 43，0.9767 | 0 |
| `jc3iedm-mio` | 253 / 253 / 273 / 267，0.9731 | 253 / 253 / 273 / 267，0.9731 | 0 |
| `thinkhome-brick` | 52 / 56 / 78 / 66，0.8525 | **54 / 58 / 84 / 66，0.8710** | **+0.0185** |

### 6.2 逐条差分归因（本轮预测 − 基线预测）

- **ADDED 8 处 / REMOVED 0 处**；第一轮 130 个补全选择与基线**逐字节相同**（逐案集合比较 0 差异），差分完全来自扩展通道：
  - 2 个 `R+` 金标 TP：`thinkhome-brick Space→https://w3id.org/rec#Space`、`thinkhome-brick Lobby→https://w3id.org/rec#Lobby`；
  - 1 个 `R+` 可判假阳：`brick-smartenv Organization→http://www.ontologydesignpatterns.org/ont/dul/DUL.owl#Organization`（使可判假阳 7→8，`brick-smartenv` P 0.9474→0.9000）；
  - 5 个非可判：`brick-smartenv Agent→foaf#Agent`、`thinkhome-brick Building→rec#Building`（两个不同源类各 1 对）、`Zone→rec#Zone`、`Room→rec#Room`。
- 模型对 14 个扩展条目只接受 8 个候选：`jc3iedm-brick`（`Building`、`POINT`、`WATER-2`）与 `jc3iedm-mio`（`Shop`）、`city-brick`（`Point`、`Person`）的 6 个条目全部拒绝；`brick-smartenv Organization` 与 `city-brick Person` 两个可判假阳中只接受了前者。
- **残差**：`R+` 剩 **48 格 = 27 C-C / 19 I-I / 0 I-C / 1 P-P / 1 I-P**（补齐 2 个 C-C）；可判假阳 7→8。

### 6.3 结论与复盘

机制单变量执行干净：第一轮提示、批次、选择与基线逐字节相同，扩展通道只增加 8 对，`acceptDisoExtensionSelections` 复核通过 8 对（`meta.extensionCompletions=8`）。但该机制的两处设计缺陷在结果中暴露：① 模型对「已匹配后第二次同名候选」的接受率只有 8/15，且接受了 `DUL#Organization` 这个可判假阳，说明第一轮已拒绝的同名候选再问一次既不稳定也不精确；② 扩展条目按本体对分别分块，导致 14 条产生 5 批（而非预登记的 2 批），成本高于预期。按预登记判定为负结果：`--extension` 保持默认 `off` 的研究开关，发布读数保持 **0.9389**，不登记新 SOTA。下一候选应改为处理 24 个**从未进入第一轮候选清单**的漏格（token 包含/前缀、定义与别名词法证据），并另立预登记。
