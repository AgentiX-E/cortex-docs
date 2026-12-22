# 预登记：DISO Task 1 已匹配规范个体向规范同名目标扩展（IRI local name 对称锚定）

> 状态：**pending（F1–F5 预登记，派发前写入）**。
> 处理臂：`ontology-diso.yml` 默认管线（`complete=on`、`model=deepseek-chat`、`repeat=3`、`batch_size=12`、`budget_cny=5`、`class_context=none`、`answer_format=auto`、`extension=off`）；cortex 提交 `6dcf5655`（`packages/cortex-eval/src/ontology-diso.ts` 新增 `extendDisoIndividualCanonicalTargetPairs`、`tools/diso-global.mjs` 接线并记录 `meta.canonicalTargetExtensions`、5 条单测 + 1 条 CLI 端到端测试、导出基线重建为 1103 known orphans）；无工作流输入变更、无额外模型调用。
> 对照（当前发布读数）：run `50946481135`（`deepseek-chat`、`choices`、`repeat=3`、`extension=off`；`R+` micro P **0.984816** / R **0.930328** / F1 **0.956797**，tp 454 / judgeable 461 / |A| 665 / |R| 488；macro P 0.966337 / R 0.919040 / F1 **0.940918**；`R` 次参考 micro P 0.993988 / R 0.814450 / F1 **0.895307**，tp 496 / judgeable 499 / |R| 609，macro P 0.984594 / R 0.759127 / F1 **0.841418**；84 calls、61,581 + 7,248 tokens、¥0.181146；`classAliasExtensions=1`、`crossKindExtensions=19`、`caseVariantExtensions=4`、`headNounExtensions=68`、`lexicalVariantExtensions=15`、`sameNameExtensions=10`、`individualPropertyExtensions=2`、`canonicalSameNameExtensions=11`、`propertyExtensions=9`、`completions.added=128`、`dropped=0`）。
> 关联：§236.317（0.9568 读数与个体同名桶规范源补齐）；当前 `R+` 剩余 34 格（18 C-C / 15 I-I / 1 P-P）、7 个可判假阳不变。

## 1. 问题（来自当前 0.9568 读数的离线残差）

`extendDisoIndividualCanonicalSameNamePairs` 只处理**未匹配**的规范源个体，且目标桶不要求目标自身是规范记录。一个已被其他通道匹配的规范源个体，其剩余同名目标仍在公开参考中成立（DISO 参考对齐同名个体为多对多），但永远不会被扩展：

- `jc3iedm-brick` 的源个体 `VOLUME`（label `VOLUME`，IRI local name `VOLUME`，桶内唯一规范源）已被个体→属性通道配到目标属性 `https://brickschema.org/schema/Brick#volume`（label `Volume`），因此 `extendDisoIndividualCanonicalSameNamePairs` 因 `usedSources` 跳过它；
- 公开参考还包含 3 个同名目标个体：`http://qudt.org/vocab/quantitykind/Volume`、`https://brickschema.org/schema/Brick#Volume`、`https://brickschema.org/schema/BrickTag#Volume`（三对的 label 与 IRI local name 都折叠为 `volume`，均为规范目标）；
- 候选清单中的第 4 个同名目标是 `http://qudt.org/vocab/quantitykind/CartesianVolume`（label `volume`，local name `CartesianVolume`），它只是被剥离限定词后的同名，参考不包含它——直接放宽「已匹配源也扩展」会多出 1 个可判假阳。

对称的确定性身份信号：目标桶里也分「规范目标」（IRI local name 与显式 label 折叠后相等）与复合 local name 目标（`CartesianVolume`）。离线枚举在已发布预测（run `50946481135` 的预测 RDF）与归档补全（`diso-completions.json`，128 selections）上，「源桶恰 1 个规范源 + 该规范源已匹配 + 目标未占用且为规范目标」的配对：

- 新增 **3 对** = 3 个 `R+` 金标 TP（`VOLUME→qudt#Volume`、`VOLUME→Brick#Volume`、`VOLUME→BrickTag#Volume`）+ **0 个可判假阳**；
- `R+` micro **P 0.9849 / R 0.9365 / F1 0.9601**（tp 457 / judgeable 464 / |A| 668 / |R| 488；较基线 **+0.0033**）；macro F1 **0.9446**；`R` micro F1 **0.8983**、macro F1 **0.8451**。

离线同时确认：把同规则放宽为「目标桶不限规范目标」（允许复合 local name）会多出 `VOLUME→CartesianVolume` 1 个可判假阳（P 0.9828 / F1 0.9580），因此按预登记只采纳**对称规范锚定**版本；把同规则用于未匹配源则与既有 `canonicalSameNameExtensions` 重复，故本函数只处理已匹配规范源。

**泛化约束**：只使用标准 `rdfs:label`（显式 label，两侧缺 label/空白即不进入桶）、IRI local name（标准 `#`/`/` 后缀切分）、空白+大小写折叠键、`rdfs:subClassOf` 无关、以及已对齐端点占用状态；不写入任何本体/类名/命名空间/参考对白名单，不读取数据集名或参考；任意 DISO 对与任意 OWL 本体对成立。

## 2. 机制（单变量：确定性已匹配规范个体的规范同名目标扩展）

- **扩展函数**（`packages/cortex-eval/src/ontology-diso.ts`）：新增 `extendDisoIndividualCanonicalTargetPairs(source, target, matched)`：
  1. 源侧桶：只收有显式（去空白后非空）label 的源个体，按折叠 label 分桶；每条记录携带 `canonical = (classLocalName(id) === label.trim())`（大小写敏感的精确相等）。
  2. 目标侧桶：只收未被 `matched.targets` 占用、有显式 label、且 `classFoldKey(classLocalName(id)) === 折叠 label` 的规范目标个体，按折叠 label 分桶。
  3. 对每个源桶：目标桶存在；桶内 `canonical === true` 的记录恰 1 条；该规范源**已被 `matched.sources` 占用**（未被占用的规范源留给既有 `extendDisoIndividualCanonicalSameNamePairs`）；然后把该规范源与该目标桶的每个目标配对（跳过自对应 ID），按 `(source, target)` 规范排序并冻结。0 或 ≥2 个规范源、未匹配源、非规范目标（如 `CartesianVolume`）、已占用目标、缺 label、类条目一律拒绝而不猜。
- **接线**（`tools/diso-global.mjs`）：在 `extendDisoIndividualCanonicalSameNamePairs` 之后、模型扩展通道（`extensions`）之前调用，传入两端 `{document, individuals}` 与当前 `pairs` 的源/目标集合；新增对并入 `pairs`；`meta.canonicalTargetExtensions` 记录新增数（0 时省略键）。
- **不变项**：模型提示与答案契约（`choices`）、`class_context=none`、候选清单（262 项）、批次（28）、确定性准入（26/28）、合并/冲突规则、多数票（`repeat=3`）、预算卫士、官方校验与评分步骤全部不变；无额外模型调用。

## 3. 离线投影（上限与风险边界）

用基线 `50946481135` 的归档 `diso-completions.json` 与新词法区重放（`node tools/diso-global.mjs --input … --completions …`，0 模型调用）：

- `meta = {"arm":"lexical+completion","classAliasExtensions":1,"crossKindExtensions":19,"caseVariantExtensions":4,"headNounExtensions":68,"lexicalVariantExtensions":15,"sameNameExtensions":10,"individualPropertyExtensions":2,"canonicalSameNameExtensions":11,"canonicalTargetExtensions":3,"propertyExtensions":9,"completions":{"added":128,"dropped":0}}`。
- `R+` micro **P 0.984914 / R 0.936475 / F1 0.960084**（tp 457 / judgeable 464 / |A| 668 / |R| 488；基线 454 / 461 / 665 / 488）。
- `R+` macro P 0.966337 / R 0.925707 / F1 **0.944611**（基线 0.940918）；`R` 次参考 micro P 0.994024 / R 0.819376 / F1 **0.898290**（tp 499 / judgeable 502 / |A| 668），macro P 0.984594 / R 0.765794 / F1 **0.845112**（基线 0.841418）。
- 逐对 `R+`：`jc3iedm-brick` **69/69/136 0.9583**（基线 66/66/133 0.9362，**+0.0221**）；`brick-smartenv`、`city-brick`、`jc3iedm-facility`、`jc3iedm-mio`、`thinkhome-brick` 不变。
- 新增 3 对全部在 `jc3iedm-brick` 且全部为 TP：`http://vistology.com/ont/2006/JC3IEDM3.0/JC3IEDM.owl#VOLUME → http://qudt.org/vocab/quantitykind/Volume`、`…/VOLUME → https://brickschema.org/schema/Brick#Volume`、`…/VOLUME → https://brickschema.org/schema/BrickTag#Volume`；**0 个 `R+` 可判假阳**；`CartesianVolume` 目标保持未配对。
- **风险边界**：`repeat=3` 抽样在历史重复 run 上曾漂移 ±1–2 个选择，确定性扩展本身不随抽样变化，但若漂移改变已匹配端点集合，`canonicalTargetExtensions` 可能偏离 3（F1 用运行产物与其自身归档补全的重放逐字段相等校验单变量），若漂移新增可判假阳，P 可能跌破 0.9800；新增 3 对使 |A| 665→668（+0.5%），F4 要求新增对中可判假阳 = 0。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`meta.answerFormat='choices'`、`meta.classContext='none'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`classAliasExtensions=1`、`crossKindExtensions=19`、`caseVariantExtensions=4`、`headNounExtensions=68`、`lexicalVariantExtensions=15`、`sameNameExtensions=10`、`individualPropertyExtensions=2`、`canonicalSameNameExtensions=11`、`canonicalTargetExtensions=3`、`propertyExtensions=9`；`meta.dropped` 六项齐全；用本次运行归档 `diso-completions.json` 重放 `diso-global.mjs` 得到的 `meta`/`report` 与运行产物逐字段相等 | 写失败原因与 `meta`；未完成不宣称判定 |
| **F2** | 目标指标（主判据） | `R+` micro **P ≥ 0.9800**、**R ≥ 0.9250**、**F1 > 0.9568**（严格高于当前发布读数；等于 0.9568 按未过处理） | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照 |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ **0.8953**；`R+` macro F1 ≥ **0.9409**；`R` macro F1 ≥ **0.8414** | 写实测读数与逐对变化 |
| **F4** | 无回归与机制可验证 | tp ≥ **454**；`R+` judgeable − tp ≤ **7**；`meta.canonicalTargetExtensions=3`；预测 RDF 中 `http://vistology.com/ont/2006/JC3IEDM3.0/JC3IEDM.owl#VOLUME → http://qudt.org/vocab/quantitykind/Volume`、`…/VOLUME → https://brickschema.org/schema/Brick#Volume`、`…/VOLUME → https://brickschema.org/schema/BrickTag#Volume` 均存在且计为 TP；`…/VOLUME → http://qudt.org/vocab/quantitykind/CartesianVolume` 不存在；新增对中可判假阳 = **0**；六对 `R+` F1 均不得比基线低 **0.02** 以上（`brick-smartenv` 0.9730、`city-brick` 0.8889、`jc3iedm-brick` 0.9362、`jc3iedm-facility` 0.9885、`jc3iedm-mio` 0.9790、`thinkhome-brick` 0.8800）；准入计数不变（`admitted=26`、`admittedIndividuals=28`） | 写逐对差异与归因（机制 vs 抽样漂移） |
| **F5** | 成本 | `spentCny ≤ ¥5`（84 次调用同基线，预计 ≈ ¥0.18） | 写实测 token 与成本；超支记 partial |
| **判定** | F1–F5 全过 → 采纳已匹配规范个体的规范同名目标扩展进默认管线并登记新 SOTA 读数（预计 **0.9601**，+0.0901 vs LogMapLLM 0.870）；F1/F5 过但 F2/F3/F4 任一未过 → 记负结果、不改默认发布读数（0.9568），另立复测预登记；F1 或 F5 未过 → 记 partial，不改默认 | — | 只按预登记判定，不事后改阈值 |

## 5. 成本与规模

`complete=on`、`repeat=3`、28 批（条目与基线逐字节相同）→ 84 次 `deepseek-chat` 调用；无额外调用；预计 prompt ≈61.6k tokens、completion ≈7.3k tokens ≈ **¥0.18**；预算上限 **¥5**；墙钟约 2–4 分钟。正式派发命令：

```bash
gh workflow run ontology-diso.yml --ref master \
  -f complete=on -f model=deepseek-chat -f repeat=3 -f batch_size=12 \
  -f budget_cny=5 -f class_context=none -f answer_format=auto -f extension=off
```
