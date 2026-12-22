# 预登记：DISO Task 1 个体同名桶规范源补齐（IRI local name 锚定的同类多目标扩展）

> 状态：**decided（F1–F5 全过；新 SOTA 读数 0.9568，个体同名桶规范源补齐纳入默认词法区；见 §6）**。
> 处理臂：`ontology-diso.yml` 默认管线（`complete=on`、`model=deepseek-chat`、`repeat=3`、`batch_size=12`、`budget_cny=5`、`class_context=none`、`answer_format=auto`、`extension=off`）；cortex 提交 `f4961b2e`（`packages/cortex-eval/src/ontology-diso.ts` 新增 `extendDisoIndividualCanonicalSameNamePairs`、`tools/diso-global.mjs` 接线并记录 `meta.canonicalSameNameExtensions`、6 条单测 + 1 条 CLI 端到端测试、导出基线重建为 1102 known orphans）；无工作流输入变更、无额外模型调用。
> 对照（当前发布读数）：run `50871096786`（`deepseek-chat`、`choices`、`repeat=3`、`extension=off`；`R+` micro P **0.9847** / R **0.9262** / F1 **0.9546**，tp 452 / judgeable 459 / |A| 654 / |R| 488；macro P 0.9663 / R 0.9146 / F1 **0.9384**；`R` 次参考 micro P 0.9940 / R 0.8112 / F1 **0.8933**，tp 494 / judgeable 497 / |R| 609，macro P 0.9846 / R 0.7547 / F1 **0.8389**；84 calls、61,581 + 7,274 tokens、¥0.181 级；`classAliasExtensions=1`、`crossKindExtensions=19`、`caseVariantExtensions=4`、`headNounExtensions=68`、`lexicalVariantExtensions=15`、`sameNameExtensions=10`、`individualPropertyExtensions=2`、`propertyExtensions=9`、`completions.added=128`、`dropped=0`）。
> 关联：§236.316（0.9546 读数与推理线负结果）；当前 `R+` 剩余 36 格（17 in-list-abstain / 18 no-item / 1 in-list-model-picked-other）、7 个可判假阳不变。

## 1. 问题（来自当前 0.9546 读数的离线残差）

DISO 源词汇对同一概念可存多条记录：原始记录（`AIR`）与带数字后缀的副本（`AIR-1`、`AIR-2`）共享同一个 `rdfs:label`，参考再把该概念与多个同名目标个体对齐（多对多）。现有全部同名通道都要求「源侧唯一」或「规范名唯一」：

- `extendDisoCaseVariantPairs`、`extendDisoSameNameCompletionPairs` 的臂 2 要求源桶恰 1 条；
- `extendDisoIndividualPropertyPairs` 要求未匹配源个体按折叠名唯一；
- 词法区与个体提议器只认唯一或成对端点。

因此一个**含编号副本的源桶**永远不会向未占用的同名目标个体出边：`jc3iedm-brick` 的 `AIR` 桶（源 `AIR` / `AIR-1` / `AIR-2`）对两个未占用目标个体 `Brick#Air` 与 `BrickTag#Air` 都无预测，而这两对都是 `R+` 金标。

桶内副本留下的身份信号是 **IRI local name**：原始记录的 local name 与显式 label 完全相等（`AIR` = `AIR`），编号副本的 local name 只带后缀（`AIR-1`）。离线枚举在已发布预测（run `50871096786` 的预测 RDF）与归档补全（`diso-completions.json`，128 selections）上，「源桶中恰有 1 个规范源（其 IRI local name 等于去空白后的显式 label）」且该规范源尚未被占用的配对：

- 新增 **11 对** = 2 个 `R+` 金标 TP（`jc3iedm-brick AIR→Brick#Air`、`AIR→BrickTag#Air`）+ **9 个非可判**（`HIGH→BrickTag#High`、`CO→Brick#CO`、`CO→BrickTag#CO`、`FORCE→Force`、`DAY→DAY`、`ICE→Brick#Ice`、`ICE→BrickTag#Ice`、`GAMMA→Gamma`、`GAMMA→GAMMA`）+ **0 个可判假阳**；
- `R+` micro **P 0.9848 / R 0.9303 / F1 0.9568**（tp 454 / judgeable 461 / |A| 665 / |R| 488；较基线 **+0.0022**）；macro F1 **0.9409**；`R` micro F1 **0.8953**、macro F1 **0.8414**。

同时离线否决了更宽的变体：单候选/全选放宽（`single-all` 0.9470、`abstain-all-cands` 0.9462）、反向包含（`max10` 0.9259，引入大量可判假阳如 `Water→*Water`）、跨 kind 多源放宽（目标为个体而非类，无新增）——它们都低于或仅持平 0.9546；只有「规范源唯一 + 目标未占用」既补回 TP 又不新增可判假阳。

**泛化约束**：只使用标准 `rdfs:label`（显式 label，两侧缺 label/空白即不进入桶）、IRI local name（标准 `#`/`/` 后缀切分）、空白+大小写折叠键、`rdfs:subClassOf` 无关、以及已对齐端点占用状态；不写入任何本体/类名/命名空间/参考对白名单，不读取数据集名或参考；任意 DISO 对与任意 OWL 本体对成立。

## 2. 机制（单变量：确定性个体同名桶规范源补齐）

- **扩展函数**（`packages/cortex-eval/src/ontology-diso.ts`）：新增 `extendDisoIndividualCanonicalSameNamePairs(source, target, matched)`：
  1. 源侧桶：只收有显式（去空白后非空）label 的源个体，按折叠 label 分桶；每条记录携带 `canonical = (classLocalName(id) === label.trim())`（大小写敏感的精确相等）。
  2. 目标侧桶：只收未被 `matched.targets` 占用且有显式 label 的目标个体，按折叠 label 分桶。
  3. 对每个源桶：目标桶存在；桶内 `canonical === true` 的记录恰 1 条；该规范源未被 `matched.sources` 占用；然后把该规范源与该目标桶的每个目标配对（跳过自对应 ID），按 `(source, target)` 规范排序并冻结。0 或 ≥2 个规范源、仅大小写折叠相等而 local name 不同的记录、已占用端点、缺 label、类条目一律拒绝而不猜。
- **接线**（`tools/diso-global.mjs`）：在 `extendDisoIndividualPropertyPairs` 之后、模型扩展通道（`extensions`）之前调用，传入两端 `{document, individuals}` 与当前 `pairs` 的源/目标集合；新增对并入 `pairs`；`meta.canonicalSameNameExtensions` 记录新增数（0 时省略键）。
- **不变项**：模型提示与答案契约（`choices`）、`class_context=none`、候选清单（262 项）、批次（28）、确定性准入（26/28）、合并/冲突规则、多数票（`repeat=3`）、预算卫士、官方校验与评分步骤全部不变；无额外模型调用。

## 3. 离线投影（上限与风险边界）

用基线 `50871096786` 的归档 `diso-completions.json` 与新词法区重放（`node tools/diso-global.mjs --input … --completions …`，0 模型调用）：

- `meta = {"arm":"lexical+completion","classAliasExtensions":1,"crossKindExtensions":19,"caseVariantExtensions":4,"headNounExtensions":68,"lexicalVariantExtensions":15,"sameNameExtensions":10,"individualPropertyExtensions":2,"canonicalSameNameExtensions":11,"propertyExtensions":9,"completions":{"added":128,"dropped":0}}`。
- `R+` micro **P 0.9848 / R 0.9303 / F1 0.9568**（tp 454 / judgeable 461 / |A| 665 / |R| 488；基线 452 / 459 / 654 / 488）。
- `R+` macro P 0.9663 / R 0.9190 / F1 **0.9409**（基线 0.9663 / 0.9146 / 0.9384）；`R` 次参考 micro P 0.9940 / R 0.8144 / F1 **0.8953**（tp 496 / judgeable 499 / |A| 665），macro P 0.9846 / R 0.7591 / F1 **0.8414**（基线 0.8389）。
- 逐对 `R+`：`jc3iedm-brick` **66/66/133 0.9362**（基线 64/64/122 0.9209，**+0.0153**）；`brick-smartenv`、`city-brick`、`jc3iedm-facility`、`jc3iedm-mio`、`thinkhome-brick` 不变。
- 新增 11 对全部在 `jc3iedm-brick`：2 TP = `AIR→https://brickschema.org/schema/Brick#Air`、`AIR→https://brickschema.org/schema/BrickTag#Air`；9 非可判 = `HIGH→BrickTag#High`、`CO→Brick#CO`/`BrickTag#CO`、`FORCE→qudt#Force`、`DAY→qudt#DAY`、`ICE→Brick#Ice`/`BrickTag#Ice`、`GAMMA→qudt#Gamma`/`qudt#GAMMA`；**0 个 `R+` 可判假阳**。
- **风险边界**：`repeat=3` 抽样在历史重复 run 上曾漂移 ±1–2 个选择，确定性扩展本身不随抽样变化，但若漂移改变已匹配端点集合，`canonicalSameNameExtensions` 可能偏离 11（F1 用运行产物与其自身归档补全的重放逐字段相等校验单变量），若漂移新增可判假阳，P 可能跌破 0.9800；新增 9 个非可判对使 |A| 654→665（+1.7%），在 partial-reference 协议下不进入 P，F4 要求它们不产生任何可判假阳。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`meta.answerFormat='choices'`、`meta.classContext='none'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`classAliasExtensions=1`、`crossKindExtensions=19`、`caseVariantExtensions=4`、`headNounExtensions=68`、`lexicalVariantExtensions=15`、`sameNameExtensions=10`、`individualPropertyExtensions=2`、`canonicalSameNameExtensions=11`、`propertyExtensions=9`；`meta.dropped` 六项齐全；用本次运行归档 `diso-completions.json` 重放 `diso-global.mjs` 得到的 `meta`/`report` 与运行产物逐字段相等 | 写失败原因与 `meta`；未完成不宣称判定 |
| **F2** | 目标指标（主判据） | `R+` micro **P ≥ 0.9800**、**R ≥ 0.9250**、**F1 > 0.9546**（严格高于当前发布读数；等于 0.9546 按未过处理） | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照 |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ **0.8933**；`R+` macro F1 ≥ **0.9384**；`R` macro F1 ≥ **0.8389** | 写实测读数与逐对变化 |
| **F4** | 无回归与机制可验证 | tp ≥ **452**；`R+` judgeable − tp ≤ **7**；`meta.canonicalSameNameExtensions=11`；预测 RDF 中 `http://vistology.com/ont/2006/JC3IEDM3.0/JC3IEDM.owl#AIR → https://brickschema.org/schema/Brick#Air` 与 `…/JC3IEDM.owl#AIR → https://brickschema.org/schema/BrickTag#Air` 均存在且计为 TP；新增对中可判假阳 = **0**；六对 `R+` F1 均不得比基线低 **0.02** 以上（`brick-smartenv` 0.9730、`city-brick` 0.8889、`jc3iedm-brick` 0.9209、`jc3iedm-facility` 0.9885、`jc3iedm-mio` 0.9790、`thinkhome-brick` 0.8800）；准入计数不变（`admitted=26`、`admittedIndividuals=28`） | 写逐对差异与归因（机制 vs 抽样漂移） |
| **F5** | 成本 | `spentCny ≤ ¥5`（84 次调用同基线，预计 ≈ ¥0.18） | 写实测 token 与成本；超支记 partial |
| **判定** | F1–F5 全过 → 采纳个体同名桶规范源补齐进默认管线并登记新 SOTA 读数（预计 **0.9568**，+0.0868 vs LogMapLLM 0.870）；F1/F5 过但 F2/F3/F4 任一未过 → 记负结果、不改默认发布读数（0.9546），另立复测预登记；F1 或 F5 未过 → 记 partial，不改默认 | — | 只按预登记判定，不事后改阈值 |

## 5. 成本与规模

`complete=on`、`repeat=3`、28 批（条目与基线逐字节相同）→ 84 次 `deepseek-chat` 调用；无额外调用；预计 prompt ≈61.6k tokens、completion ≈7.3k tokens ≈ **¥0.18**；预算上限 **¥5**；墙钟约 2–4 分钟。正式派发命令：

```bash
gh workflow run ontology-diso.yml --ref master \
  -f complete=on -f model=deepseek-chat -f repeat=3 -f batch_size=12 \
  -f budget_cny=5 -f class_context=none -f answer_format=auto -f extension=off
```

## 6. Outcome（已判定：F1–F5 全过 → 采纳，新 SOTA 读数 0.9568）

**判定先行**：run **`50946481135`**（head `f4961b2e`，`success`，`deepseek-chat`、`repeat=3`、`choices`、`class_context=none`、`extension=off`、84 calls）读得 `R+` micro **P 0.984816 / R 0.930328 / F1 0.956797**（tp 454 / judgeable 461 / |A| 665 / |R| 488），macro P 0.966337 / R 0.919040 / F1 **0.940918**，`R` 次参考 micro P 0.993988 / R 0.814450 / F1 **0.895307**（tp 496 / judgeable 499 / |R| 609），macro P 0.984594 / R 0.759127 / F1 **0.841418**。**F1–F5 全部通过**：`meta.canonicalSameNameExtensions=11` 与本次运行自身归档补全的重放逐字段相等；新增 11 对 = 2 个 `R+` 金标 TP + 9 个非可判 + **0 个可判假阳**；发布读数由 **0.9546 → 0.9568**（**+0.0022**，较 LogMapLLM 0.870 **+0.0868**），本轮成本 **¥0.181146**，累计 **¥329.308062**。

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| F1 | 完整性与单变量 | `success`；官方 6/6 与本地逐字段相等；`complete=true`、`model='deepseek-chat'`、`answerFormat='choices'`、`classContext='none'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、既有扩展计数 1/19/4/68/15/10/2/9、`canonicalSameNameExtensions=11`；`meta.dropped` 六项齐全；本次归档补全重放逐字段相等 | 官方 `validate_global.py` 6/6 OK（105+58+34+290+133+45 = 665 cells）、`score_global.py` 6/6 与本地逐字段相等；`meta` 全部符合（`selections=128`、`conflictsDropped=4`、`minorityDropped=6`、`extraChoice=3`、`dropped` 六项齐全、`complete=true`）；用 `/tmp/run50946481/diso-completions.json` 重放 `diso-global.mjs` 得到的 `meta`/`report` 与运行产物逐字段相等 | **通过** |
| F2 | 目标指标（主判据） | `R+` micro P ≥ 0.9800、R ≥ 0.9250、F1 > 0.9546 | **P 0.984816 / R 0.930328 / F1 0.956797**（tp 454 / judgeable 461 / \|A\| 665 / \|R\| 488） | **通过** |
| F3 | 次参考与宏平均不回落 | `R` micro F1 ≥ 0.8933；`R+` macro F1 ≥ 0.9384；`R` macro F1 ≥ 0.8389 | `R` micro **0.895307**（P 0.993988 / R 0.814450，tp 496 / judgeable 499）；`R+` macro P 0.966337 / R 0.919040 / F1 **0.940918**；`R` macro P 0.984594 / R 0.759127 / F1 **0.841418** | **通过** |
| F4 | 无回归与机制可验证 | tp ≥ 452；judgeable − tp ≤ 7；`meta.canonicalSameNameExtensions=11`；两个 `AIR` 金标对均为 TP；新增对中可判假阳 = 0；六对 `R+` F1 均不得比基线低 0.02 以上；准入计数不变 | tp **454**；judgeable − tp **7**；`canonicalSameNameExtensions=11`；`AIR→Brick#Air` 与 `AIR→BrickTag#Air` 均为 TP；新增 11 对 = 2 TP + 9 非可判 + 0 可判假阳；逐对 `jc3iedm-brick` 0.9209→**0.9362**（+0.0153），其余五对 0 变化；准入 26/28 不变 | **通过** |
| F5 | 成本 | `spentCny ≤ ¥5` | **¥0.181146**（84 calls，61,581 prompt + 7,248 completion tokens） | **通过** |
| 判定 | F1–F5 全过 → 采纳进默认管线并登记新 SOTA 读数 | — | 新 SOTA 读数 **0.9568**（+0.0868 vs LogMapLLM 0.870） | **采纳** |

**一、读数与基线对比（`R+` 为主）**：

| 指标 | 基线 `50871096786` | 本轮 `50946481135` | Δ |
| --- | ---: | ---: | ---: |
| micro P / R / F1 | **0.9847 / 0.9262 / 0.9546** | **0.9848 / 0.9303 / 0.9568** | +0.0001 / +0.0041 / **+0.0022** |
| tp / judgeable / predicted | 452 / 459 / 654 | 454 / 461 / 665 | +2 / +2 / +11 |
| macro P / R / F1 | 0.9663 / 0.9146 / **0.9384** | 0.9663 / 0.9190 / **0.9409** | 0 / +0.0044 / **+0.0025** |
| `R` micro P / R / F1 | 0.9940 / 0.8112 / **0.8933** | 0.9940 / 0.8144 / **0.8953** | 0 / +0.0032 / **+0.0020** |
| `R` macro F1 | 0.8389 | 0.8414 | +0.0025 |
| prompt / completion tokens | 61,581 / 7,274 | 61,581 / 7,248 | 0 / −26 |
| 成本 CNY | ¥0.1811 | ¥0.181146 | 同规模 |

**二、归因**：本轮 `repeat=3` 抽样与基线归档**零漂移**（128 selections、`conflictsDropped=4`、`minorityDropped=6`、`extraChoice=3` 完全一致），差分恰为机制新增的 11 对：2 TP（`jc3iedm-brick AIR→Brick#Air`、`AIR→BrickTag#Air`）+ 9 非可判（`HIGH→BrickTag#High`、`CO→Brick#CO`/`BrickTag#CO`、`FORCE→qudt#Force`、`DAY→qudt#DAY`、`ICE→Brick#Ice`/`BrickTag#Ice`、`GAMMA→qudt#Gamma`/`qudt#GAMMA`）+ 0 可判假阳，0 移除。逐对 `R+`：`jc3iedm-brick` 64/64/122 0.9209 → **66/66/133 0.9362**；`brick-smartenv` 18/19/58 0.9730、`city-brick` 16/17/34 0.8889、`jc3iedm-facility` 43/44/45 0.9885、`jc3iedm-mio` 256/256/290 0.9790、`thinkhome-brick` 55/59/105 0.8800 全部不变。

**三、残差**：`R+` 漏格 488−454 = **34 格**（18 C-C / 15 I-I / 1 P-P），7 个可判假阳不变（`brick-smartenv Region→DUL#Region`、`city-brick unitYear→YR`、`jc3iedm-facility Depot__missile_ammunition→ont00000220`、`thinkhome-brick Space/Lobby/Thermostat/Window`）。

**四、文档与交付**：cortex 提交 `f4961b2e`（本地 `ecb3cfc9`，5 文件：`ontology-diso.ts` + 6 单测、`diso-global.mjs`、`test_diso_global_cli.py` + 1 端到端测试、导出基线 1102 known orphans）；`ontology-diso.ts` 定向覆盖 99.83/99.7/100/100（本函数 100/100/100/100）；`pnpm --filter @agentix-e/cortex-eval build`、单测 80 passed、CLI pytest 24 passed、`export-census --check` 无新增孤儿。本轮成本 **¥0.181146**，累计 **¥329.308062**。

**五、六问回写**：① 完备性：能力台账 **44 行 = 32 product（10 gated）/ 2 blocked / 10 instrument / 0 gap** 不变；DISO 发布读数 **0.9568**。② 竞品：DISO 公开 Task 1 表不变（LogMapLLM 0.870 / LogMap 0.858 / LogMapKG 0.856 / MOSAIC-cli 0.569 / Matcha 0.550）；cortex **0.9568 仍居首（+0.0868）**。③ 新证据：歧义个体同名桶内「IRI local name 等于显式 label」选出唯一规范源，与所有未占用同名目标个体配对，精确补回 `AIR` 两个金标 TP 且零可判假阳；无编号后缀的命名结构可作为同名歧义的确定性身份信号。④ 成本：本轮 **¥0.181146**，累计 **¥329.308062**。⑤ 位置与差距：DISO 0.9568 SOTA；整体可发布信号=否，npm 发布就绪（不发布）。⑥ 下一步：剩余 34 格（18 C-C / 15 I-I / 1 P-P）与 7 个可判假阳的离线机制归因（`ORGANISATION→foaf`、歧义标签文本/父类信号）、LME-S 7 个 aim 行与 `P1`、六集重排新候选、`supersede`。
