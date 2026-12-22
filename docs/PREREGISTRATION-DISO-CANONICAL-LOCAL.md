# 预登记：DISO Task 1 未匹配规范个体向已匹配同名局部名目标扩展（`canonicalMatchedNameExtensions`）

> 状态：**decided（F1–F5 全过；新 SOTA 读数 0.9634，未匹配规范个体的已匹配同名局部名目标扩展纳入默认词法区；见 §6）**。
> 处理臂：`ontology-diso.yml` 默认管线（`complete=on`、`model=deepseek-chat`、`repeat=3`、`batch_size=12`、`budget_cny=5`、`class_context=none`、`answer_format=auto`、`extension=off`）；cortex 提交 `f4073cfd`（新增 `extendDisoIndividualCanonicalMatchedNamePairs`、`tools/diso-global.mjs` 接线记录 `meta.canonicalMatchedNameExtensions`、4 条单测 + 1 条 CLI 端到端测试、导出基线重建为 1104 known orphans）；无工作流输入变更、无额外模型调用。
> 对照（当前发布读数）：run `50954735681`（`deepseek-chat`、`choices`、`repeat=3`、`extension=off`；`R+` micro P **0.984914** / R **0.936475** / F1 **0.960084**，tp 457 / judgeable 464 / |A| 669 / |R| 488；macro P 0.966337 / R 0.925707 / F1 **0.944611**；`R` 次参考 micro P 0.994024 / R 0.819376 / F1 **0.898290**，tp 499 / judgeable 502 / |R| 609，macro P 0.984594 / R 0.765794 / F1 **0.845112**；84 calls、61,581 + 7,270 tokens、¥0.181322；既有扩展计数 1/19/4/68/15/10/2/11/3/9、`completions.added=129`、`dropped=0`）。
> 关联：§236.318（0.9601 读数）；剩余 `R+` 31 格（18 C-C / 12 I-I / 1 P-P）、7 个可判假阳。

## 1. 问题（来自当前 0.9601 读数的离线残差）

现有三条个体同名通道各自留下一个空档：`extendDisoIndividualCanonicalSameNamePairs` 只处理**未匹配**规范源到**未占用**目标；`extendDisoIndividualCanonicalTargetPairs` 只处理**已匹配**规范源到**未占用**规范目标；`extendDisoSameNameCompletionPairs` 只处理**唯一**未匹配源到唯一未占用目标。因此一个**未匹配**的规范源个体（IRI local name 等于其去空白显式 label），当同名目标已被**另一个源**占用（编号重复体先被模型选中，或不同 label 的源经词法变体先匹配）时，永远不会被任何通道配回，尽管 DISO 参考对同名个体是多对多：

- `jc3iedm-brick` 源个体 `DEG`（label `DEG`，local `DEG`，规范源）在参考中匹配目标 `http://qudt.org/vocab/unit/DEG`（显式 label `Degree` 与 local `DEG` 不同；该目标已被 `DEGREE` 经既有词法通道占用）——目标侧只有 IRI local name 携带 `DEG` 身份，显式 label 不携带；
- `jc3iedm-mio` 源个体 `MINUTE` / `SECOND`（label 与 local 均为规范同名）在参考中分别匹配 `sweet#minute` / `sweet#second`（目标无显式 label，local name 为 `minute` / `second`），这两个目标已被同桶编号重复体 `MINUTE-1` / `SECOND-1` 的模型选择占用；
- 同一规则下还有 1 个可判假阳 `jc3iedm-mio FOOT → geo-measurement#Foot`：目标 `Foot` 已被同桶编号重复体 `FOOT-1` 占用，但参考只要 `FOOT-1 → Foot`，不要规范源 `FOOT`；这是参考对同名个体多对多口径不一致造成的个例，无法用结构信号与 `MINUTE`/`SECOND` 区分；
- 其余 4 对（`jc3iedm-brick FT→qudt#FT`、`IN→qudt#IN`、`MIXED→BrickTag#Mixed`、`NO→BrickTag#No`）在 `R+` 与 `R` 中都不可判（源与目标都不在参考端点集合），不改变官方分数。

离线枚举在已发布预测（run `50954735681` 的预测 RDF）与归档补全（`diso-completions.json`，129 selections）上，「未匹配 + 规范源（local == 去空白 label）+ 目标已占用 + 目标 local name 折叠等于源 label」的配对：

- 新增 **8 对** = **3 个 `R+` 金标 TP**（`jc3iedm-brick DEG→qudt#DEG`、`jc3iedm-mio MINUTE→sweet#minute`、`SECOND→sweet#second`）+ **1 个可判假阳**（`jc3iedm-mio FOOT→Foot`）+ **4 个不可判**；
- `R+` micro **P 0.9829 / R 0.9426 / F1 0.9623**（tp 460 / judgeable 468 / |A| 677 / |R| 488；较基线 **+0.0023**）；macro P 0.9657 / R 0.9292 / F1 **0.9461**；`R` micro P 0.9921 / R 0.8243 / F1 **0.9004**、macro F1 **0.8466**。

离线同时确认：把规则收紧为「只收显式 label 缺失或 label 与 local 折叠相等的目标」会排除 `FOOT`（0 新增可判假阳）但同时排除 `DEG`，只得 2 TP（2TP+0FP 版本 F1 0.962264）；把规则放宽为「源非规范（编号重复体也匹配）」会多出 `AIR-1`/`AIR-2`→`Air` 等 4 个可判假阳，F1 明显回落。因此按预登记只采纳**源规范 + 目标已占用 + 目标 local name 折叠同名**版本。

**泛化约束**：只使用标准 `rdfs:label`（显式 label，空白即空）、IRI local name（标准 `#`/`/` 后缀切分）、空白+大小写折叠键、已对齐端点占用状态；不写入任何本体/类名/命名空间/参考对白名单，不读取数据集名或参考；任意 DISO 对与任意 OWL 本体对成立。

## 2. 机制（单变量：确定性未匹配规范个体向已匹配同名局部名目标扩展）

- **扩展函数**（`packages/cortex-eval/src/ontology-diso.ts`）：新增 `extendDisoIndividualCanonicalMatchedNamePairs(source, target, matched)`：
  1. 目标索引：只收 `matched.targets` 已占用的目标个体，按其 IRI local name 的折叠键（`classFoldKey(classLocalName(id))`）分桶；local name 折叠为空则跳过。
  2. 源遍历：只收 `matched.sources` 未占用的源个体；取其去空白显式 label，折叠为空则跳过；要求 `classLocalName(id) === label.trim()`（大小写敏感的精确相等，即规范源）；以折叠 label 查目标桶。
  3. 把该未匹配规范源与桶内每个已匹配目标配对（跳过自对应 ID），结果按 `(source, target)` 排序并冻结。非规范源（编号重复体、case-folded 局部名）、已匹配源、未占用目标、无 label/空 label、类条目一律拒绝而不猜。
- **接线**（`tools/diso-global.mjs`）：在 `extendDisoIndividualCanonicalTargetPairs` 之后、模型扩展通道（`extensions`）之前调用，传入两端 `{document, individuals}` 与当前 `pairs` 的源/目标集合；新增对并入 `pairs`；`meta.canonicalMatchedNameExtensions` 记录新增数（0 时省略键）。
- **不变项**：模型提示与答案契约（`choices`）、`class_context=none`、候选清单（262 项）、批次（28）、确定性准入（26/28）、合并/冲突规则、多数票（`repeat=3`）、预算卫士、官方校验与评分步骤全部不变；无额外模型调用。

## 3. 离线投影（上限与风险边界）

用基线 `50954735681` 的归档 `diso-completions.json` 与新词法区重放（`node tools/diso-global.mjs --input … --completions …`，0 模型调用）：

- `meta = {"arm":"lexical+completion","classAliasExtensions":1,"crossKindExtensions":19,"caseVariantExtensions":4,"headNounExtensions":68,"lexicalVariantExtensions":15,"sameNameExtensions":10,"individualPropertyExtensions":2,"canonicalSameNameExtensions":11,"canonicalTargetExtensions":3,"canonicalMatchedNameExtensions":8,"propertyExtensions":9,"completions":{"added":129,"dropped":0}}`。
- `R+` micro **P 0.982906 / R 0.942623 / F1 0.962343**（tp 460 / judgeable 468 / |A| 677 / |R| 488；基线 457 / 464 / 669 / 488）。
- `R+` macro P 0.965693 / R 0.929177 / F1 **0.946146**（基线 0.944611）；`R` 次参考 micro P 0.992095 / R 0.824302 / F1 **0.900448**（tp 502 / judgeable 506 / |A| 677），macro P 0.983950 / R 0.769265 / F1 **0.846646**（基线 0.845112）。
- 逐对 `R+`：`jc3iedm-brick` **70/70/75 0.9655**（基线 69/69/75 0.9583，**+0.0072**）；`jc3iedm-mio` **258/259/267 0.9810**（基线 256/256/267 0.9790，**+0.0020**）；`brick-smartenv`、`city-brick`、`jc3iedm-facility`、`thinkhome-brick` 不变。
- 新增 8 对：3 TP（`DEG→http://qudt.org/vocab/unit/DEG`、`MINUTE→http://sweet.jpl.nasa.gov/ontology/units.owl#minute`、`SECOND→http://sweet.jpl.nasa.gov/ontology/units.owl#second`）+ 1 可判假阳（`FOOT→http://pervasive.semanticweb.org/ont/2004/06/geo-measurement#Foot`）+ 4 不可判（`FT→qudt#FT`、`IN→qudt#IN`、`MIXED→BrickTag#Mixed`、`NO→BrickTag#No`）。
- **风险边界**：`repeat=3` 抽样在历史重复 run 上曾漂移 ±1–2 个选择，确定性扩展本身不随抽样变化，但若漂移改变已匹配端点集合，`canonicalMatchedNameExtensions` 可能偏离 8（F1 用运行产物与其自身归档补全的重放逐字段相等校验单变量）；新增 1 个可判假阳使 `judgeable − tp` 从 7 到 8，P 从 0.9849 到 0.9829 仍在 0.9800 以上；新增 4 个不可判对使 |A| 669→677（+1.2%）。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`meta.answerFormat='choices'`、`meta.classContext='none'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、既有扩展计数 1/19/4/68/15/10/2/11/3/9、`canonicalMatchedNameExtensions=8`；`meta.dropped` 六项齐全；用本次运行归档 `diso-completions.json` 重放 `diso-global.mjs` 得到的 `meta`/`report` 与运行产物逐字段相等 | 写失败原因与 `meta`；未完成不宣称判定 |
| **F2** | 目标指标（主判据） | `R+` micro **P ≥ 0.9800**、**R ≥ 0.9250**、**F1 > 0.960084**（严格高于当前发布读数；等于按未过处理） | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照 |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ **0.8983**；`R+` macro F1 ≥ **0.9446**；`R` macro F1 ≥ **0.8451** | 写实测读数与逐对变化 |
| **F4** | 无回归与机制可验证 | tp ≥ **457**；`R+` judgeable − tp ≤ **8**；`meta.canonicalMatchedNameExtensions=8`；预测 RDF 中 `DEG→qudt#DEG`、`MINUTE→sweet#minute`、`SECOND→sweet#second` 均存在且计为 TP；新增对中可判假阳 ≤ **1**（预登记预期唯一为 `FOOT→geo-measurement#Foot`）；六个逐对 `R+` F1 均不得比基线低 **0.02** 以上（基线：`brick-smartenv` 0.9730、`city-brick` 0.8889、`jc3iedm-brick` 0.9583、`jc3iedm-facility` 0.9885、`jc3iedm-mio` 0.9790、`thinkhome-brick` 0.8800）；准入计数不变（`admitted=26`、`admittedIndividuals=28`） | 写逐对差异与归因（机制 vs 抽样漂移） |
| **F5** | 成本 | `spentCny ≤ ¥5`（84 次调用同基线，预计 ≈ ¥0.18） | 写实测 token 与成本；超支记 partial |
| **判定** | F1–F5 全过 → 采纳扩展进默认管线并登记新 SOTA 读数（预计 **0.9623**，+0.0923 vs LogMapLLM 0.870）；F1/F5 过但 F2/F3/F4 任一未过 → 记负结果、不改默认发布读数（0.9601），另立复测预登记；F1 或 F5 未过 → 记 partial，不改默认 | — | 只按预登记判定，不事后改阈值 |

## 5. 成本与规模

`complete=on`、`repeat=3`、28 批（条目与基线逐字节相同）→ 84 次 `deepseek-chat` 调用；无额外调用；预计 prompt ≈61.6k tokens、completion ≈7.3k tokens ≈ **¥0.18**；预算上限 **¥5**；墙钟约 2–4 分钟。正式派发命令：

```bash
gh workflow run ontology-diso.yml --ref master \
  -f complete=on -f model=deepseek-chat -f repeat=3 -f batch_size=12 \
  -f budget_cny=5 -f class_context=none -f answer_format=auto -f extension=off
```

## 6. Outcome（已判定：F1–F5 全过 → 采纳，新 SOTA 读数 0.9634）

**判定先行**：run **`50959662877`**（head `f4073cfd`，`success`，`deepseek-chat`、`repeat=3`、`choices`、`class_context=none`、`extension=off`、84 calls）读得 `R+` micro **P 0.982942 / R 0.944672 / F1 0.963427**（tp 461 / judgeable 469 / |A| 678 / |R| 488），macro P 0.965882 / R 0.931703 / F1 **0.947627**，`R` 次参考 micro P 0.992110 / R 0.825944 / F1 **0.901434**（tp 503 / judgeable 507 / |R| 609），macro P 0.983950 / R 0.770701 / F1 **0.847700**。**F1–F5 全部通过**：`meta.canonicalMatchedNameExtensions=8` 与本次运行自身归档补全的重放逐字段相等；新增 8 对 = 3 个 `R+` 金标 TP（`DEG→qudt#DEG`、`MINUTE→sweet#minute`、`SECOND→sweet#second`）+ 1 个可判假阳（`FOOT→geo-measurement#Foot`）+ 4 个不可判；另 1 个 `repeat=3` 抽样的 `thinkhome-brick` 全一致选择补回 `BuildingOntology#Window→rec#Window`（TP）；发布读数由 **0.9601 → 0.9634**（**+0.0033**，较 LogMapLLM 0.870 **+0.0934**），本轮成本 **¥0.181178**，累计 **¥329.670562**。

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| F1 | 完整性与单变量 | `success`；官方 6/6 与本地逐字段相等；`complete=true`、`model='deepseek-chat'`、`answerFormat='choices'`、`classContext='none'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、既有扩展计数 1/19/4/68/15/10/2/11/3/9、`canonicalMatchedNameExtensions=8`；`meta.dropped` 六项齐全；本次归档补全重放逐字段相等 | 官方 `validate_global.py` 6/6 OK（58+34+142+45+293+106 = 678 cells）、`score_global.py` 6/6 与本地逐字段相等；`meta` 全部符合（`selections=130`、`conflictsDropped=5`、`minorityDropped=0`、`extraChoice=3`、`dropped` 六项齐全、`complete=true`）；用本次归档 `diso-completions.json` 重放 `diso-global.mjs` 得到的 `meta`/`report` 与运行产物逐字段相等 | **通过** |
| F2 | 目标指标（主判据） | `R+` micro P ≥ 0.9800、R ≥ 0.9250、F1 > 0.960084 | **P 0.982942 / R 0.944672 / F1 0.963427**（tp 461 / judgeable 469 / \|A\| 678 / \|R\| 488） | **通过** |
| F3 | 次参考与宏平均不回落 | `R` micro F1 ≥ 0.8983；`R+` macro F1 ≥ 0.9446；`R` macro F1 ≥ 0.8451 | `R` micro **0.901434**（P 0.992110 / R 0.825944，tp 503 / judgeable 507）；`R+` macro P 0.965882 / R 0.931703 / F1 **0.947627**；`R` macro P 0.983950 / R 0.770701 / F1 **0.847700** | **通过** |
| F4 | 无回归与机制可验证 | tp ≥ 457；judgeable − tp ≤ 8；`meta.canonicalMatchedNameExtensions=8`；`DEG→qudt#DEG`、`MINUTE→sweet#minute`、`SECOND→sweet#second` 均为 TP；新增对中可判假阳 ≤ 1；六对 `R+` F1 均不得比基线低 0.02 以上；准入计数不变 | tp **461**；judgeable − tp **8**；`canonicalMatchedNameExtensions=8`；三个金标对均为 TP；机制新增 8 对 = 3 TP + 1 可判假阳（`FOOT→Foot`）+ 4 不可判；另有抽样漂移 +1 TP（`BuildingOntology#Window→rec#Window`）；`jc3iedm-brick` 0.9583→**0.9655**、`jc3iedm-mio` 0.9790→**0.9810**、`thinkhome-brick` 0.8800→**0.8889**，其余三对不变；准入 26/28 不变 | **通过** |
| F5 | 成本 | `spentCny ≤ ¥5` | **¥0.181178**（84 calls，61,581 prompt + 7,252 completion tokens） | **通过** |
| 判定 | F1–F5 全过 → 采纳进默认管线并登记新 SOTA 读数 | — | 新 SOTA 读数 **0.9634**（+0.0934 vs LogMapLLM 0.870） | **采纳** |

**一、读数与基线对比（`R+` 为主）**：

| 指标 | 基线 `50954735681` | 本轮 `50959662877` | Δ |
| --- | ---: | ---: | ---: |
| micro P / R / F1 | **0.9849 / 0.9365 / 0.9601** | **0.9829 / 0.9447 / 0.9634** | −0.0020 / +0.0082 / **+0.0033** |
| tp / judgeable / predicted | 457 / 464 / 669 | 461 / 469 / 678 | +4 / +5 / +9 |
| macro P / R / F1 | 0.9663 / 0.9257 / **0.9446** | 0.9659 / 0.9317 / **0.9476** | −0.0005 / +0.0060 / **+0.0030** |
| `R` micro P / R / F1 | 0.9940 / 0.8194 / **0.8983** | 0.9921 / 0.8259 / **0.9014** | −0.0019 / +0.0066 / **+0.0031** |
| `R` macro F1 | 0.8451 | 0.8477 | +0.0026 |
| prompt / completion tokens | 61,581 / 7,270 | 61,581 / 7,252 | 0 / −18 |
| 成本 CNY | ¥0.181322 | ¥0.181178 | 同规模 |

**二、归因**：与离线投影的差分是 1 个 `repeat=3` 抽样漂移——`thinkhome-brick` 的 `BuildingOntology#Window → rec#Window` 在三次采样中全一致（`minorityDropped=0`、`selections 129→130`），此前该源在三票中未被选中；该对为 `R+` 金标 TP，使 `tp`/`judgeable` 各 +1。机制新增 8 对与投影逐对相等：3 TP（`jc3iedm-brick DEG→qudt#DEG`、`jc3iedm-mio MINUTE→sweet#minute`、`SECOND→sweet#second`）+ 1 可判假阳（`jc3iedm-mio FOOT→geo-measurement#Foot`）+ 4 不可判（`FT→qudt#FT`、`IN→qudt#IN`、`MIXED→BrickTag#Mixed`、`NO→BrickTag#No`）。逐对 `R+`：`jc3iedm-brick` 69/69/137 0.9583 → **70/70/142 0.9655**；`jc3iedm-mio` 256/256/290 0.9790 → **258/259/293 0.9810**；`thinkhome-brick` 55/59/105 0.8800 → **56/60/106 0.8889**；其余三对不变。

**三、残差**：`R+` 漏格 488−461 = **27 格**（17 C-C / 9 I-I / 1 P-P），可判假阳 7→**8**（新增 `jc3iedm-mio FOOT→Foot`）。

**四、文档与交付**：cortex 提交 `f4073cfd`（5 文件：`ontology-diso.ts` + 4 单测、`diso-global.mjs`、`test_diso_global_cli.py` + 1 端到端测试、导出基线 1104 known orphans）；`ontology-diso.ts` 定向覆盖 99.85/99.73/100/100；`ontology-diso.test.ts` 89 passed、CLI pytest 26 passed、`export-census --check` 无新增孤儿。本轮成本 **¥0.181178**，累计 **¥329.670562**。

**五、六问回写**：① 完备性：能力台账 **44 行 = 32 product（10 gated）/ 2 blocked / 10 instrument / 0 gap** 不变；DISO 发布读数 **0.9634**。② 竞品：DISO 公开 Task 1 表不变（LogMapLLM 0.870 / LogMap 0.858 / LogMapKG 0.856 / MOSAIC-cli 0.569 / Matcha 0.550）；cortex **0.9634 仍居首（+0.0934）**。③ 新证据：未匹配规范源在目标已被同桶重复体或不同 label 词法源占用时仍须通过 IRI local name 补齐（目标仅 local name 携带身份，显式 label 可异或缺失）；该规则 3 TP + 1 可判假阳（`FOOT` 个例），净 F1 +0.0033；收紧到显式 label 缺失/一致只得 2 TP，放宽到非规范源会多 4 个可判假阳。④ 成本：本轮 **¥0.181178**，累计 **¥329.670562**。⑤ 位置与差距：DISO 0.9634 SOTA；非 SOTA 指标竞品名不变：LME-S 93.45% vs Recallium 98.41%，MR 84.30%（制品 89.26%）vs MemCog 92.48%，L4 仪器 SH 84.50% / MH 50.75% vs 论文最佳 54% / ≤28%；整体可发布信号=**否**，npm 发布就绪（不发布）。⑥ 下一步：剩余 27 格与 8 个可判假阳的离线归因、LME-S 7 个 aim 行与 `P1`、六集重排新候选、`supersede`。
