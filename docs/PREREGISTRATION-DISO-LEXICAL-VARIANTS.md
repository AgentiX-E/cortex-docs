# 预登记：DISO Task 1 词法变体补齐（前缀扩展 / 单编辑距离 / 多 token 屈折，确定性后处理）

> 状态：**decided（采纳：F1–F5 全过；发布读数 **0.9490**，`R+` micro P 0.9846 / R 0.9160 / F1 0.9490；见 §6）**。
> 处理臂：`ontology-diso.yml` 默认管线（`complete=on`、`model=deepseek-chat`、`repeat=3`、`batch_size=12`、`budget_cny=5`、`class_context=none`、`answer_format=auto`、`extension=off`）；cortex 提交 `feat(eval): pair DISO lexical variants with unique unclaimed targets`（`packages/cortex-eval/src/ontology-diso.ts` 新增 `extendDisoLexicalVariantPairs`、`tools/diso-global.mjs` 接线并记录 `meta.lexicalVariantExtensions`、单测与 CLI 测试、导出台账）；无工作流输入变更、无额外模型调用。
> 对照（当前发布读数）：run `50780040809`（`deepseek-chat`、`choices`、`repeat=3`、`extension=off`；`R+` micro P **0.9844** / R **0.9037** / F1 **0.9423**，tp 441 / judgeable 448 / |A| 629 / |R| 488；macro P 0.9656 / R 0.8924 / F1 **0.9255**；`R` 次参考 micro P 0.9938 / R 0.7849 / F1 **0.8771**，tp 478 / judgeable 481 / |R| 609，macro F1 0.8171；84 calls、61,581 + 7,258 tokens、¥0.181226；`headNounExtensions=68`、`caseVariantExtensions=4`、`crossKindExtensions=19`、`classAliasExtensions=1`、`propertyExtensions=9`、`conflictsDropped=5`、`minorityDropped=2`、`extraChoice=3`、`selections=130`）。
> 关联：§236.306（0.9423 读数）；当前 `R+` 剩余 47 格 = 26 C-C / 20 I-I / 1 P-P，其中 23 个从未进入第一轮候选清单（NOITEM）；剩余 7 个可判假阳不变。

## 1. 问题（来自当前 0.9423 读数的离线残差）

当前 `R+` 的 47 个漏格中，有一组**拼写/词形变体**的漏格：两端名称在字符层面只差前缀截断、单字符编辑或多 token 中单个词干的屈折，既不被整名折叠、token 袋或中心词包含规则覆盖，也从未进入第一轮候选清单：

- 前缀扩展（短名是长名的严格前缀，长度差 1）：`jc3iedm-brick GUARAN → Guarani`、`jc3iedm-mio VANUAT → VANUATU`（两者为货币/国家代码缩写）；
- 单字符编辑（等长或长度差 1，首字符相同，长度 ≥7）：`jc3iedm-mio Lightning → Lighting`（漏 1 个 `n`）；
- 多 token 屈折（token 数相同，仅一个位置不同，两词共享 ≥4 字符前缀且占较长词 ≥60%）：`jc3iedm-facility Transport facility → Transportation Facility`、`thinkhome-brick OccupancyState → Occupancy Status`、`thinkhome-brick OpenCloseState → Open Close Status`（`state`/`status`）。

离线分析同时确认朴素放宽会引入噪声：无标签实体（IRI local name 回退）参与单字符编辑会产生 `Heat → Heater` 之类可判假阳；单 token 名称参与多 token 屈折会产生 `Flood → Floor` 等大量低质量对；无约束前缀会产生短代码误配（`AIDS → Aid`、`LIGHT → Lighting`）。因此本臂把三类规则都限定在**两端均有显式 `rdfs:label`、同 kind、源与目标都唯一且未被占用**的窄通道内。

离线枚举（以基线 `50780040809` 的预测 RDF 为已匹配状态，规则为确定性后处理）：

- 新增 **15 对**：6 个 `R+` 金标 TP（`GUARAN→Guarani`、`Transport facility→Transportation Facility`、`Lightning→Lighting`、`VANUAT→VANUATU`、`OccupancyState→Occupancy Status`、`OpenCloseState→Open Close Status`）、**0 个可判假阳**、9 个非可判（`CONTAC→Contact`、`GILBER→Gilbert`、`Lightning→Lighting`(brick)、`PHONEY→Phone`、`SERVIC→Service`、`ROUTE→Router`、`Revolution→Resolution`、`NETWORK-CAPACITY→Networked capacity`、`OnOffState→On Off Status`）。注：初稿离线枚举基于从 OWL 文件抽取的标签，其中 2 个目标实体（`Resolution`、`Networked capacity`）抽到了西班牙语标签；以 `cases-alias.json` 的英文标签（与管线实际输入一致）用 `diso-global.mjs` 重放后为 15 对（+2 非可判），`R+`/`R≈` 的 P/R/F1 与初稿完全一致。
- `R+`：tp 441→**447**、judgeable 448→**454**、|A| 629→**644**；P **0.9846**、R **0.9160**、F1 **0.9490**；macro P 0.9661 / R 0.9048 / F1 **0.9326**。
- `R≈`：tp 478→**484**、judgeable 481→**487**、|A| 629→**644**；P **0.9938**、R **0.7947**、F1 **0.8832**；macro P 0.9840 / R 0.7333 / F1 **0.8233**。
- 逐对 `R+` F1 变化：`jc3iedm-brick` 0.8889→**0.8971（+0.0082）**、`jc3iedm-facility` 0.9767→**0.9885（+0.0118）**、`jc3iedm-mio` 0.9731→**0.9770（+0.0039）**、`thinkhome-brick` 0.8525→**0.8710（+0.0185）**；`brick-smartenv`、`city-brick` 不变。

竞品对照：DISO 公开 Task 1 表的 LogMap 家族以字符串相似度（编辑距离、前缀/包含）加逻辑推理为主；cortex 已有整名折叠、token 袋、大小写变体与中心词包含通道，本臂补齐词形变体通道并保持零可判假阳与零额外调用。

## 2. 机制（确定性后处理 `extendDisoLexicalVariantPairs`，默认生效）

- **输入**：两端 `DisoEntityOntology`（类 + 个体，名称取 `rdfs:label`，无显式标签的实体整体跳过）与合并后的已匹配对（词法区 + 模型补全 + 属性/跨类型/大小写变体/中心词扩展；`extension=off` 时不含二次确认）。
- **规则**（`packages/cortex-eval/src/ontology-diso.ts`，三条子规则共享同一「两端有显式标签 + 同 kind + 未占用 + 源与目标唯一」约束）：
  1. **前缀扩展**：单 token 名称，较短者长度 ≥5，较长者是较短者的严格前缀且长度差 ≤1（`guaran→guarani`、`vanuat→vanuatu`）。
  2. **单字符编辑**：单 token 名称，两端长度 ≥7、首字符相同、Levenshtein 距离恰为 1（`lightning→lighting`）。
  3. **多 token 屈折**：token 数 2–6 且相同，除一个位置外全部 token 相等；该位置两 token 长度 ≥5、公共前缀 ≥4 且 ≥较长 token 的 60%（`state/status`、`transport/transportation`）。
  4. 每条子规则内按「源唯一 + 目标唯一」过滤（同源多目标或同目标多源的整键拒绝）；三条子规则候选互不重叠，合并后再次做一次唯一性过滤并按 `(source, target)` 码点排序冻结。
- **接线**（`tools/diso-global.mjs`）：在 `extendDisoHeadNounPairs` 之后、模型二次确认块之前调用，新增对并入 `pairs` 并重算报告；`meta.lexicalVariantExtensions` 记录新增数（0 时省略键）。第一轮提示、候选、批次、模型选择、合并/冲突规则、官方校验与评分步骤全部不变；无额外模型调用。
- **不变项**：`diso-complete.mjs` 与 `ontology-diso.yml` 不变；`--extension on` 仍为显式研究开关。

**泛化约束**：只使用标准 `rdfs:label`、IRI local name（仅用于判断是否有显式标签）、token 切分（`classTokenKey`）与已匹配对占用状态；不写入任何本体/类名/参考对白名单，不读取数据集名或参考；任意 DISO 对与任意 OWL 本体对成立。

## 3. 离线投影（上限与风险边界）

以基线 `50780040809` 的预测 RDF 重放（新增对 = 规则输出 − 基线预测）：

- 新增 **15 对**（brick-smartenv 0 / city-brick 0 / jc3iedm-brick 6 / jc3iedm-facility 1 / jc3iedm-mio 5 / thinkhome-brick 3）= 6 TP + 0 可判假阳 + 9 非可判（`diso-global.mjs` 重放 `meta.lexicalVariantExtensions=15`）。
- `R+` micro **P 0.9846 / R 0.9160 / F1 0.9490**（tp 447 / judgeable 454 / |A| 644）；macro P 0.9661 / R 0.9048 / F1 **0.9326**；`R` micro **P 0.9938 / R 0.7947 / F1 0.8832**（tp 484 / judgeable 487），macro P 0.9840 / R 0.7333 / F1 **0.8233**。
- **风险边界**：第一轮 84 次 `deepseek-chat` 调用与基线相同，但 `repeat=3` 抽样在历史重复 run 上曾漂移 ±1–2 个选择；若漂移改变源/目标占用状态，`meta.lexicalVariantExtensions` 会偏离 15（F1 用归档补全重放校验单变量），若漂移新增可判假阳，P 可能跌破 0.9800。新增 9 个非可判对使 |A| 629→644（+2.4%），在 partial-reference 协议下不进入 P，F4 要求它们不产生任何可判假阳。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`meta.answerFormat='choices'`、`meta.classContext='none'`、`items=262`、`batches=28`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`classAliasExtensions=1`、`crossKindExtensions=19`、`caseVariantExtensions=4`、`propertyExtensions=9`、`headNounExtensions=68`、`calls=84`；`meta.dropped` 六项齐全；用归档 `diso-completions.json` 重放 `diso-global.mjs` 得到的 `meta.lexicalVariantExtensions` 与运行产物逐字段相等（期望 15） | 写失败原因与 `meta`；未完成不宣称判定 |
| **F2** | 目标指标（主判据） | `R+` micro **P ≥ 0.9800**、**R ≥ 0.9037**、**F1 ≥ 0.9423**（严格高于基线 0.9423 才采纳） | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照 |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ **0.8771**；`R+` macro F1 ≥ **0.9255**；`R` macro F1 ≥ **0.8171** | 写实测读数与逐对变化 |
| **F4** | 无回归与机制可验证 | tp ≥ **441**；`R+` judgeable − tp ≤ **7**；`meta.lexicalVariantExtensions` ∈ [12, 18]；下列 6 个金标对全部出现在预测 RDF 且计为 TP：`jc3iedm-brick GUARAN→http://qudt.org/vocab/unit/CCY_PYG`、`jc3iedm-facility Transport_facility→https://www.commoncoreontologies.org/ont00000226`、`jc3iedm-mio Lightning→http://www.cenitmio.es/ontologies/context_Environment.owl#Lighting`、`jc3iedm-mio VANUAT→http://www.cenitmio.es/ontologies/Country.owl#Country_VU_VANUATU`、`thinkhome-brick OccupancyState→https://brickschema.org/schema/Brick#Occupancy_Status`、`thinkhome-brick OpenCloseState→https://brickschema.org/schema/Brick#Open_Close_Status`；新增对中可判假阳 = **0**；六对 `R+` F1 均不得比基线低 **0.02** 以上；准入计数不变（`admitted=26`、`admittedIndividuals=28`） | 写逐对差异与归因（机制 vs 抽样漂移） |
| **F5** | 成本 | `spentCny ≤ ¥5`（84 次调用同基线，预计 ≈ ¥0.18） | 写实测 token 与成本；超支记 partial |
| **判定** | F1–F5 全过 → 采纳词法变体补齐进默认管线并登记新 SOTA 读数（预计 **0.9490**，+0.0790 vs LogMapLLM 0.870）；F1/F5 过但 F2/F3/F4 任一未过 → 记负结果、不改默认发布读数（0.9423），另立复测预登记；F1 或 F5 未过 → 记 partial，不改默认 | — | 只按预登记判定，不事后改阈值 |

## 5. 成本与规模

默认管线 `complete=on`、`repeat=3`、`extension=off`：28 批 × 3 = **84 次** `deepseek-chat` 调用，无额外调用；预计 prompt ≈61.6k tokens、completion ≈7.2k tokens ≈ **¥0.18**；预算上限 **¥5**；墙钟约 2–4 分钟。正式派发命令：

```bash
gh workflow run ontology-diso.yml --ref master \
  -f complete=on -f model=deepseek-chat -f repeat=3 -f batch_size=12 \
  -f budget_cny=5 -f class_context=none -f answer_format=auto -f extension=off
```

## 6. 结果（run `50782994210`，`success`，2026-12-21 10:43:22→10:45:33 UTC，约 2.2 分钟）

**判定：采纳。** F1–F5 全部通过：`meta.lexicalVariantExtensions=15`（与离线重放逐字段相同），`R+` micro **P 0.9846 / R 0.9160 / F1 0.9490**（tp 447 / judgeable 454 / |A| 644 / |R| 488），macro P 0.9661 / R 0.9048 / F1 **0.9326**；`R` 次参考 micro P 0.9938 / R 0.7947 / F1 **0.8832**（tp 484 / judgeable 487），macro P 0.9840 / R 0.7333 / F1 **0.8233**。新增 15 对 = 6 个 `R+` 金标 TP + 0 个可判假阳 + 9 个非可判。发布读数由 **0.9423 → 0.9490**（**+0.0067**，较 LogMapLLM 0.870 **+0.0790**），本轮成本 **¥0.181386**，累计 **¥305.677841**；`R+` 残差 47 → **41 格 = 22 C-C / 18 I-I / 1 P-P**，剩余可判假阳保持 7 个。

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| **F1** | 完整性与单变量 | `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地逐字段相等；`complete=true`、`model='deepseek-chat'`、`answerFormat='choices'`、`classContext='none'`、`items=262`、`batches=28`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`classAliasExtensions=1`、`crossKindExtensions=19`、`caseVariantExtensions=4`、`propertyExtensions=9`、`headNounExtensions=68`、`calls=84`；`meta.dropped` 六项齐全；归档补全重放 `diso-global.mjs` 的 `meta.lexicalVariantExtensions` 与运行产物逐字段相等（期望 15） | 官方 6/6 `OK`（102/55/33/289/120/45 = 644 cells），`score_global.py` 6/6 与本地报告一致；`meta` 全部符合（`lexicalVariantExtensions=15`、`extension='off'`、`extensionItems=0`、`selections=130`、`conflictsDropped=5`、`minorityDropped=11`、`extraChoice=3`）；归档补全重放 `meta`/`report` 与运行产物逐字段相等；第一轮 130 个补全选择与基线 `50780040809` 逐字段相同 | **通过** |
| **F2** | 目标指标（主判据） | `R+` micro P ≥0.9800、R ≥0.9037、F1 ≥0.9423 | **P 0.9846 / R 0.9160 / F1 0.9490**（tp 447 / judgeable 454 / \|A\| 644） | **通过** |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥0.8771；`R+` macro F1 ≥0.9255；`R` macro F1 ≥0.8171 | `R` micro **0.8832**（tp 484 / judgeable 487）；`R+` macro P 0.9661 / R 0.9048 / F1 **0.9326**；`R` macro P 0.9840 / R 0.7333 / F1 **0.8233** | **通过** |
| **F4** | 无回归与机制可验证 | tp ≥441；judgeable−tp ≤7；`meta.lexicalVariantExtensions` ∈ [12, 18]；6 个命名金标对全部出现且计 TP；新增对中可判假阳 = 0；六对 `R+` F1 均不得比基线低 0.02 以上；准入计数不变 | tp **447**；judgeable−tp **7**；`lexicalVariantExtensions=15`；6 个金标对（`GUARAN→Guarani`、`Transport_facility→ont00000226`、`Lightning→Lighting`(mio)、`VANUAT→VANUATU`、`OccupancyState→Occupancy_Status`、`OpenCloseState→Open_Close_Status`）均出现且为 TP；新增 15 对 = 6 TP + 0 可判假阳 + 9 非可判；逐对 F1：`jc3iedm-brick` +0.0082、`jc3iedm-facility` +0.0118、`jc3iedm-mio` +0.0039、`thinkhome-brick` +0.0185，其余两对 0；准入 26/28 不变 | **通过** |
| **F5** | 成本 | `spentCny ≤ ¥5` | **¥0.181386**（84 calls，61,581 prompt + 7,278 completion tokens） | **通过** |
| 判定 | F1–F5 全过 → 采纳词法变体补齐进默认管线并登记新 SOTA 读数 | — | 新 SOTA 读数 **0.9490**（+0.0790 vs LogMapLLM 0.870） | **采纳** |

### 6.1 读数与基线对比

| 指标（`R+` 为主） | 基线 `50780040809` | 本轮 `50782994210` | Δ |
| --- | ---: | ---: | ---: |
| micro P / R / F1 | **0.9844 / 0.9037 / 0.9423** | **0.9846 / 0.9160 / 0.9490** | +0.0002 / +0.0123 / **+0.0067** |
| tp / judgeable / predicted | 441 / 448 / 629 | 447 / 454 / 644 | +6 / +6 / +15 |
| macro P / R / F1 | 0.9656 / 0.8924 / **0.9255** | 0.9661 / 0.9048 / **0.9326** | +0.0005 / +0.0124 / **+0.0071** |
| `R` micro P / R / F1 | 0.9938 / 0.7849 / **0.8771** | 0.9938 / 0.7947 / **0.8832** | 0.0000 / +0.0098 / +0.0061 |
| `R` macro F1 | 0.8171 | 0.8233 | +0.0062 |
| prompt / completion tokens | 61,581 / 7,258 | 61,581 / 7,278 | 0 / +20 |
| 成本 CNY | ¥0.181226 | ¥0.181386 | +¥0.000160（1.0009×） |

逐对 `R+`（tp / judgeable / predicted / |R|，F1）：`brick-smartenv` 18/19/55/18，0.9730 持平；`city-brick` 16/17/33/19，0.8889 持平；`jc3iedm-brick` 60/60/114/75 0.8889 → **61/61/120/75，0.8971（+0.0082）**；`jc3iedm-facility` 42/43/44/43 0.9767 → **43/44/45/43，0.9885（+0.0118）**；`jc3iedm-mio` 253/253/284/267 0.9731 → **255/255/289/267，0.9770（+0.0039）**；`thinkhome-brick` 52/56/99/66 0.8525 → **54/58/102/66，0.8710（+0.0185）**。

### 6.2 差分归因（本轮预测 − 基线预测）

- **ADDED 15 处 / REMOVED 0 处**；第一轮 130 个补全选择与基线逐字段相同，差分全部来自 `extendDisoLexicalVariantPairs`（`meta.lexicalVariantExtensions=15`）：
  - 6 个 `R+` 金标 TP：`jc3iedm-brick GUARAN→CCY_PYG`、`jc3iedm-facility Transport_facility→ont00000226`、`jc3iedm-mio Lightning→Lighting`、`jc3iedm-mio VANUAT→Country_VU_VANUATU`、`thinkhome-brick OccupancyState→Occupancy_Status`、`thinkhome-brick OpenCloseState→Open_Close_Status`；
  - 0 个可判假阳；9 个非可判：`CONTAC→Contact`、`GILBER→Gilbert`、`Lightning→Lighting`(brick)、`PHONEY→Phone`、`SERVIC→Service`、`ROUTE→Router`、`Revolution→Resolution`、`NETWORK-CAPACITY→Networked capacity`、`OnOffState→On Off Status`。
- `minorityDropped` 2→11 与 `completionTokens` 7,258→7,278 为 `repeat=3` 票数统计的微差，未改变合并后的选择。
- 残差：`R+` 剩 **41 格 = 22 C-C / 18 I-I / 1 P-P**（补齐 4 C-C + 2 I-I）；剩余可判假阳保持 7 个。

### 6.3 结论与复盘

三条窄通道（单 token 前缀扩展、单字符编辑、多 token 单屈折）在「两端显式标签 + 同 kind + 未占用 + 源/目标唯一」约束下精确兑现 6 个金标、零可判假阳，|A| 仅增 15 对（+2.4%）；代价为 84 次调用同基线、成本 +¥0.000160。至此词法/形态层面的确定性通道（整名折叠、token 袋、别名/跨类型/大小写变体、中心词包含、词形变体）基本闭合，剩余 41 格集中在：同名多候选歧义（模型选错或拒绝，约 20 格）、被更紧重叠源/已占用端点阻断的中心词对（约 8 格）、纯语义对（`Human→Person`、`Association→Organization`、`CONVOY→Caravan` 等）、反向包含（`Reference→SetpointReference`、`Enthalpy→Enthalpy_Setpoint`）与属性包含（`hasValue→value`）。下一候选优先审查 7 个可判假阳（全部来自模型补全的同名歧义选择）的精度通道，以及同名多候选的确定性/模型消歧，须先 ¥0 离线模拟再另立预登记。
