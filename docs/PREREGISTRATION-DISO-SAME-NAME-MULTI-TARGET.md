# 预登记：DISO Task 1 同名多对多补齐——单源多目标（取消源唯一性，保留目标唯一性）

> 状态：**closed（F1–F5 全过，已采纳；新 SOTA 读数 0.9535）**。
> 处理臂：`ontology-diso.yml` 默认管线（`complete=on`、`model=deepseek-chat`、`repeat=3`、`batch_size=12`、`budget_cny=5`、`class_context=none`、`answer_format=auto`、`extension=off`）；cortex 提交 `feat(eval): let one same-name source claim every unclaimed target`（`packages/cortex-eval/src/ontology-diso.ts` 的 `extendDisoSameNameCompletionPairs` 臂 1 取消「源唯一」过滤、保留「目标唯一」过滤；新增单测；`tools/diso-global.mjs` 注释；导出台账 rationale）；无工作流输入变更、无额外模型调用。
> 对照（当前发布读数）：run `50787041571`（`deepseek-chat`、`choices`、`repeat=3`、`extension=off`；`R+` micro P **0.9846** / R **0.9201** / F1 **0.9513**，tp 449 / judgeable 456 / |A| 646 / |R| 488；macro P 0.9663 / R 0.9111 / F1 **0.9364**；`R` 次参考 micro P 0.9939 / R 0.8030 / F1 **0.8883**，tp 489 / judgeable 492 / |R| 609，macro F1 0.8316；84 calls、61,581 + 7,228 tokens、¥0.180986；`sameNameExtensions=8`、`lexicalVariantExtensions=15`、`headNounExtensions=68`、`caseVariantExtensions=4`、`crossKindExtensions=19`、`classAliasExtensions=1`、`propertyExtensions=9`、`conflictsDropped=5`、`minorityDropped=5`、`extraChoice=3`、`selections=124`）。
> 关联：§236.308（0.9513 读数）；当前 `R+` 剩余 39 格（同夹具同归档补全重放 36 格：17 C-C / 17 I-I / 1 I-P / 1 P-P），剩余 7 个可判假阳不变。

## 1. 问题（来自当前 0.9513 读数的离线残差）

DISO 参考是**多对多**对齐：同一源实体可以对应多个同名目标。`jc3iedm-brick` 金标有 9 个源各对应 2–4 个同名目标（`AIR`、`Building`、`COIL`、`LIQUID`、`Office`、`PERSON`、`POINT`、`REGION`、`VOLUME`），`jc3iedm-mio` 有 5 个（`Country`、`LUX`、`ORGANISATION`、`PERSON`、`Shop`）。上一轮（§236.308）的臂 1 在「源唯一 + 目标唯一」过滤下，只要同一已匹配源提出两个及以上未占用同名目标，全部候选都被拒绝：

- `jc3iedm-mio PERSON` 已匹配 `foaf#Person`（其 `subClassOf` 非空，满足层次锚点），还有两个未占用同名目标 `contact#Person`、`wordnet/1.6#Person`，二者均为 `R+` 金标；源唯一过滤使两对同时被丢弃（本轮抽样漂移移除了补全给出的 `PERSON→Person` 与 `PERSON→wordnet#Person`，漂移后两对恰成为漏格）。
- 取消源唯一性后，同一源可一次补齐全部未占用同名目标，符合参考的多对多语义；保留目标唯一性（一个目标只能被一个候选占用），仍拒绝「两个已匹配同名源争抢同一未占用目标」的歧义提案。

离线枚举（以 `50787041571` 的归档 `diso-completions.json` 与当前夹具重放，全部为确定性后处理）：

- **变体 B（本轮采用：取消源唯一、保留目标唯一）**：新增 **4 对** = **2 个 `R+` 金标 TP**（`jc3iedm-mio PERSON→http://www.w3.org/2000/10/swap/pim/contact#Person`、`PERSON→http://xmlns.com/wordnet/1.6/Person`）+ **0 个可判假阳** + 2 个非可判（`brick-smartenv rec#Agent→http://xmlns.com/foaf/0.1/Agent`、`rec#Agent→https://w3id.org/smartenvironment/patterns/object.owl#Agent`）。
- **变体 C（取消两侧唯一性）**：仅多 1 个非可判（`thinkhome-brick Building→Building`），无额外 TP，不采用。
- **变体 D/G（再加对称臂：把未占用同名源扩展到已匹配目标）**：仅多 1 个非可判（`jc3iedm-brick WATER-2→Water`），无额外 TP，不采用。
- **变体 E（再加未匹配多目标补齐）**：+10 TP 但 **+6 可判假阳**（F1 0.9562、P 0.9725），拒绝。
- **变体 F（锚点放宽为任意）**：+8 可判假阳，拒绝。

## 2. 机制（`extendDisoSameNameCompletionPairs` 臂 1 过滤条件，默认生效）

- **臂 1（层次锚定的目标扩展）**：遍历已合并对 `(s, t0)`：要求 `s` 与 `t0` 同 kind、折叠主名相等、`t0.subClassOf` 非空；枚举目标本体同 kind 中未被占用且折叠主名相等的 `t1`（跳过 `t1 === s` 的自配对）；候选按 `targetCounts === 1` 过滤（**不再要求 `sourceCounts === 1`**），并入结果并把 `t1` 记为已占用。同一源可对应多个 `t1`，同一目标仍只被一个候选占用。
- **臂 2（唯一同名补齐）**：不变（`(kind, 折叠主名)` 源桶与目标桶各恰 1 条、源未占用、IRI 不同）。
- **接线**（`tools/diso-global.mjs`）：不变（`extendDisoLexicalVariantPairs` 之后、模型二次确认块之前调用，`meta.sameNameExtensions` 记录新增数）；第一轮提示、候选、批次、模型选择、合并/冲突规则、官方校验与评分步骤全部不变；无额外模型调用。
- **不变项**：`diso-complete.mjs` 与 `ontology-diso.yml` 不变；`--extension on` 仍为显式研究开关。

**泛化约束**：只使用标准 `rdfs:label`、IRI local name、`rdfs:subClassOf` 的「是否有命名父类」布尔信号、折叠主名与已匹配对占用状态；不写入任何本体/类名/命名空间/参考对白名单，不读取数据集名或参考；任意 DISO 对与任意 OWL 本体对成立。

## 3. 离线投影（上限与风险边界）

以 `50787041571` 的归档 `diso-completions.json` 与当前夹具重放（新增对 = 新规则输出 − 基线预测 RDF）：

- 新增 **4 对**（brick-smartenv 2 / city-brick 0 / jc3iedm-brick 0 / jc3iedm-facility 0 / jc3iedm-mio 2 / thinkhome-brick 0）= 2 TP + 0 可判假阳 + 2 非可判（`diso-global.mjs` 重放 `meta.sameNameExtensions=12`）。
- `R+` micro **P 0.9847 / R 0.9242 / F1 0.9535**（tp 451 / judgeable 458 / |A| 650）；macro P 0.9663 / R 0.9124 / F1 **0.9371**；`R` micro **P 0.9940 / R 0.8095 / F1 0.8923**（tp 493 / judgeable 496），macro P 0.9846 / R 0.7525 / F1 **0.8376**。
- 逐对 `R+` F1：`jc3iedm-mio` 0.9750→**0.9790（+0.0040）**；`brick-smartenv` 0.9730 持平（pred 55→57，均为非可判）；其余四对不变。
- **风险边界**：第一轮 84 次 `deepseek-chat` 调用与基线相同，但 `repeat=3` 抽样在历史重复 run 上曾漂移 ±1–3 个选择；若漂移改变已匹配对，`meta.sameNameExtensions` 会偏离 12（F1 用归档补全重放校验单变量），若漂移新增可判假阳，P 可能跌破 0.9800。新增 2 个非可判对使 |A| 646→650（+0.6%），在 partial-reference 协议下不进入 P，F4 要求它们不产生任何可判假阳。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`meta.answerFormat='choices'`、`meta.classContext='none'`、`items=262`、`batches=28`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`classAliasExtensions=1`、`crossKindExtensions=19`、`caseVariantExtensions=4`、`propertyExtensions=9`、`headNounExtensions=68`、`lexicalVariantExtensions=15`、`calls=84`；`meta.dropped` 六项齐全；用归档 `diso-completions.json` 重放 `diso-global.mjs` 得到的 `meta.sameNameExtensions` 与运行产物逐字段相等（期望 12） | 写失败原因与 `meta`；未完成不宣称判定 |
| **F2** | 目标指标（主判据） | `R+` micro **P ≥ 0.9800**、**R ≥ 0.9200**、**F1 ≥ 0.9515**（严格高于基线 0.9513；离线投影 0.9535） | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照 |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ **0.8883**；`R+` macro F1 ≥ **0.9364**；`R` macro F1 ≥ **0.8316** | 写实测读数与逐对变化 |
| **F4** | 无回归与机制可验证 | tp ≥ **449**；`R+` judgeable − tp ≤ **7**；`meta.sameNameExtensions` ∈ [9, 16]；下列 7 个金标对全部出现在预测 RDF 且计为 TP：`jc3iedm-brick Building→https://w3id.org/rec#Building`、`jc3iedm-brick POINT→https://brickschema.org/schema/Brick#Point`、`jc3iedm-mio Shop→http://www.cenitmio.es/ontologies/Provider.owl#Shop`、`thinkhome-brick Space→https://w3id.org/rec#Space`、`thinkhome-brick Lobby→https://w3id.org/rec#Lobby`、`jc3iedm-mio PERSON→http://www.w3.org/2000/10/swap/pim/contact#Person`、`jc3iedm-mio PERSON→http://xmlns.com/wordnet/1.6/Person`；新增对中可判假阳 = **0**；六对 `R+` F1 均不得比基线低 **0.02** 以上；准入计数不变（`admitted=26`、`admittedIndividuals=28`） | 写逐对差异与归因（机制 vs 抽样漂移） |
| **F5** | 成本 | `spentCny ≤ ¥5`（84 次调用同基线，预计 ≈ ¥0.18） | 写实测 token 与成本；超支记 partial |
| **判定** | F1–F5 全过 → 采纳单源多目标同名补齐进默认管线并登记新 SOTA 读数（预计 **0.9535**，+0.0835 vs LogMapLLM 0.870）；F1/F5 过但 F2/F3/F4 任一未过 → 记负结果、不改默认发布读数（0.9513），另立复测预登记；F1 或 F5 未过 → 记 partial，不改默认 | — | 只按预登记判定，不事后改阈值 |

## 5. 成本与规模

默认管线 `complete=on`、`repeat=3`、`extension=off`：28 批 × 3 = **84 次** `deepseek-chat` 调用，无额外调用；预计 prompt ≈61.6k tokens、completion ≈7.3k tokens ≈ **¥0.18**；预算上限 **¥5**；墙钟约 2–4 分钟。正式派发命令：

```bash
gh workflow run ontology-diso.yml --ref master \
  -f complete=on -f model=deepseek-chat -f repeat=3 -f batch_size=12 \
  -f budget_cny=5 -f class_context=none -f answer_format=auto -f extension=off
```

## 6. 结果（已派发：run `50791198004`，F1–F5 全过，采纳）

**零、结论先行**：按本预登记派发 `ontology-diso.yml` 默认管线（`complete=on`、`model=deepseek-chat`、`repeat=3`、`batch_size=12`、`budget_cny=5`、`class_context=none`、`answer_format=auto`、`extension=off`），run **`50791198004`**（head `de9ecf65`、`success`，2026-12-21 11:31:47→11:33:39 UTC，约 1.9 分钟）读得 `R+` micro **P 0.9847 / R 0.9242 / F1 0.9535**（tp 451 / judgeable 458 / |A| 653 / |R| 488），macro P 0.9663 / R 0.9124 / F1 **0.9371**，`R` 次参考 micro P 0.9940 / R 0.8095 / F1 **0.8923**（tp 493 / judgeable 496 / |R| 609），macro P 0.9846 / R 0.7525 / F1 **0.8376**。**F1–F5 全部通过**：`meta.sameNameExtensions=10` 与同夹具重放逐字段相等，相对基线 RDF 新增 7 对 = 2 个 `R+` 金标 TP + **0 个可判假阳** + 5 个非可判（0 移除）；发布读数由 **0.9513 → 0.9535**（**+0.0022**，较 LogMapLLM 0.870 **+0.0835**），本轮成本 **¥0.181114**，累计 **¥306.039941**。

**一、判据逐条**：

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| F1 | 完整性与单变量 | `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地逐字段相等；`complete=true`、`model='deepseek-chat'`、`answerFormat='choices'`、`classContext='none'`、`items=262`、`batches=28`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`classAliasExtensions=1`、`crossKindExtensions=19`、`caseVariantExtensions=4`、`propertyExtensions=9`、`headNounExtensions=68`、`lexicalVariantExtensions=15`、`calls=84`；`meta.dropped` 六项齐全；归档补全重放 `diso-global.mjs` 的 `meta.sameNameExtensions` 与运行产物逐字段相等（期望 12） | 官方 6/6 `OK`（105/55/34/285/122/45 = 646 cells）、`score_global.py` 6/6 与本地报告一致；`meta` 全部符合（`sameNameExtensions=10`、`extension='off'`、`extensionItems=0`、`selections=129`、`conflictsDropped=5`、`minorityDropped=3`、`extraChoice=3`、`dropped` 六项齐全）；归档补全重放 `meta`/`report`/逐对与运行产物逐字段相等（同夹具重放 `sameNameExtensions=12`，见归因） | **通过** |
| F2 | 目标指标（主判据） | `R+` micro P ≥0.9800、R ≥0.9200、F1 ≥0.9515 | **P 0.9847 / R 0.9242 / F1 0.9535**（tp 451 / judgeable 458 / \|A\| 653） | **通过** |
| F3 | 次参考与宏平均不回落 | `R` micro F1 ≥0.8883；`R+` macro F1 ≥0.9364；`R` macro F1 ≥0.8316 | `R` micro **0.8923**（tp 493 / judgeable 496 / \|A\| 653）；`R+` macro P 0.9663 / R 0.9124 / F1 **0.9371**；`R` macro P 0.9846 / R 0.7525 / F1 **0.8376** | **通过** |
| F4 | 无回归与机制可验证 | tp ≥449；judgeable−tp ≤7；`meta.sameNameExtensions` ∈ [9, 16]；7 个命名金标对全部出现且计 TP；新增对中可判假阳 = 0；六对 `R+` F1 均不得比基线低 0.02 以上；准入计数不变 | tp **451**；judgeable−tp **7**；`sameNameExtensions=10`；7 个金标对（`Building→rec#Building`、`POINT→Brick#Point`、`Shop→Provider#Shop`、`Space→rec#Space`、`Lobby→rec#Lobby`、`PERSON→contact#Person`、`PERSON→wordnet/1.6#Person`）均为 TP；新增 7 对 = 2 TP + 0 可判假阳 + 5 非可判（`brick-smartenv rec#Agent→foaf#Agent`、`rec#Agent→smartenvironment#Agent`；`jc3iedm-mio Power_plant__hydroelectric/nuclear/thermal→PowerPlant`），0 移除；可判假阳总数 7→7；逐对 F1：`jc3iedm-mio` +0.0040，其余五对不变；准入 26/28 不变 | **通过** |
| F5 | 成本 | `spentCny ≤ ¥5` | **¥0.181114**（84 calls，61,581 prompt + 7,244 completion tokens） | **通过** |
| 判定 | F1–F5 全过 → 采纳单源多目标同名补齐进默认管线并登记新 SOTA 读数 | — | 新 SOTA 读数 **0.9535**（+0.0835 vs LogMapLLM 0.870） | **采纳** |

**二、读数与基线对比**：

| 指标（`R+` 为主） | 基线 `50787041571` | 本轮 `50791198004` | Δ |
| --- | ---: | ---: | ---: |
| micro P / R / F1 | **0.9846 / 0.9201 / 0.9513** | **0.9847 / 0.9242 / 0.9535** | +0.0001 / +0.0041 / **+0.0022** |
| tp / judgeable / predicted | 449 / 456 / 646 | 451 / 458 / 653 | +2 / +2 / +7 |
| macro P / R / F1 | 0.9663 / 0.9111 / **0.9364** | 0.9663 / 0.9124 / **0.9371** | 0.0000 / +0.0013 / **+0.0007** |
| `R` micro P / R / F1 | 0.9939 / 0.8030 / **0.8883** | 0.9940 / 0.8095 / **0.8923** | +0.0001 / +0.0065 / +0.0040 |
| `R` macro F1 | 0.8316 | 0.8376 | +0.0060 |
| prompt / completion tokens | 61,581 / 7,228 | 61,581 / 7,244 | 0 / +16 |
| 成本 CNY | ¥0.180986 | ¥0.181114 | +¥0.000128（1.0007×） |

逐对 `R+`（tp / judgeable / predicted / |R|，F1）：`brick-smartenv` 18/19/57/18，0.9730 持平；`city-brick` 16/17/34/19，0.8889 持平；`jc3iedm-brick` 63/63/122/75，0.9130 持平；`jc3iedm-facility` 43/44/45/43，0.9885 持平；`jc3iedm-mio` 256/256/290/267，**0.9790（+0.0040）**；`thinkhome-brick` 55/59/105/66，0.8800 持平。

**三、根因与归因**：

- **机制**：`packages/cortex-eval/src/ontology-diso.ts` 的 `extendDisoSameNameCompletionPairs` 臂 1 取消 `sourceCounts === 1` 过滤，保留 `targetCounts === 1`：同一已匹配且层次锚定的源可一次补齐多个未占用同名目标（符合参考的多对多语义，如 `jc3iedm-mio PERSON` 的 3 个金标目标），两个源争抢同一目标仍拒绝。`tools/diso-global.mjs` 接线不变（`meta.sameNameExtensions`）；无工作流输入变更、无额外模型调用。
- **差分（同夹具同归档补全）**：以 `50787041571` 的归档 `diso-completions.json` 重放，`sameNameExtensions` 8→12（+4 对 = 2 TP `jc3iedm-mio PERSON→contact#Person`、`PERSON→wordnet/1.6#Person` + 2 非可判 `brick-smartenv rec#Agent→foaf#Agent`、`rec#Agent→smartenvironment#Agent`），0 可判假阳，对应离线投影 0.9535。
- **抽样漂移**：本轮新抽样 `repeat=3` 得到 `selections=129`（基线 124）、`minorityDropped=3`（基线 5），相对基线 RDF 另新增 3 个非可判对（`jc3iedm-mio Power_plant__hydroelectric/nuclear/thermal→PowerPlant`），0 移除；因此运行产物 `sameNameExtensions=10`（同夹具重放为 12），tp/judgeable 与投影完全一致，|A| 650→653。
- **残差**：`R+` 漏格 488−451 = **37 格**（18 C-C / 17 I-I / 1 I-P `VOLUME→Brick#volume` / 1 P-P `hasValue→value`）；剩余 **7 个可判假阳**不变（`brick-smartenv Region→DUL#Region`、`city-brick unitYear→YR`、`jc3iedm-facility Depot__missile_ammunition→ont00000220`、`thinkhome-brick Space/Lobby/Thermostat/Window`）。

**四、交付与成本**：cortex 提交 remote `de9ecf65`（本地 `7fa04bbc`，msg `feat(eval): let one same-name source claim every unclaimed target`，5 文件）：`ontology-diso.ts`（取消源唯一过滤）+ 单测（72 tests，`ontology-diso.ts` v8 覆盖 100/100/100/100，cortex-eval 4,546 tests 通过）、`tools/diso-global.mjs` 注释、导出台账 rationale（1098 known orphans，`--check` 无新增）；cortex-docs 本文件 + 追踪报告 §236.309 + 矩阵第 57 行 + 推进计划 + SOTA 注记；cortex `docs/ONTOLOGY-KERNEL.md`（机制段、读数 bullet、P35 行）。本轮成本 **¥0.181114**（84 calls，61,581+7,244 tokens），累计 **¥306.039941**。

**五、六问回写**：① 完备性：能力台账 **44 行 = 32 product（10 gated）/ 2 blocked / 10 instrument / 0 gap** 不变；DISO Task 1 发布读数 **0.9535**。② 竞品：DISO 公开 Task 1 表不变（LogMapLLM 0.870 / LogMap 0.858 / LogMapKG 0.856 / MOSAIC-cli 0.569 / Matcha 0.550）；cortex **0.9535 仍居首（+0.0835）**。③ 新证据：多对多参考要求单源可持多个同名目标；取消源唯一性后精确兑现 `PERSON` 的两个同名金标目标、零可判假阳，目标唯一性仍挡住争抢歧义。④ 成本：本轮 **¥0.181114**（1.0007×），累计 **¥306.039941**。⑤ 位置与差距：DISO Task 1 `R+` micro F1 **0.9535**（SOTA，+0.0835 vs LogMapLLM 0.870）；LME-S 93.45% vs Recallium 98.41%；MR 84.30%（制品 89.26%）vs MemCog 92.48%；L4 仪器 SH 84.50% / MH 50.75% vs 论文最佳 54% / ≤28%；整体可发布信号=**否**，npm 发布就绪（不发布）。⑥ 下一步：DISO 精度通道（离线模拟组合过滤：同目标重复补全按源-目标 token Jaccard 严格占优保留 + 同源多目标补全优先 IRI local name 折叠相等，移除 2 个可判假阳 `Depot__missile_ammunition→ont00000220` 与 `Thermostat→ThermostatEquipment`、零 TP 损失，投影 P 0.9890 / R 0.9242 / F1 0.9555、macro 0.9402）；其余 5 个可判假阳与 37 个漏格、强模型差距、`supersede` 修复、六集重排候选、7 个 open 历史预登记、真实 npm 发布（用户执行）待办。
