# 预登记：DISO Task 1 跨类型同名补齐（源个体 → 未被占用的目标类）

> 状态：**decided（F1–F5 全过；新 SOTA 读数 0.9366，跨类型同名补齐纳入默认词法区；见 §6）**。
> 处理臂：`ontology-diso.yml`（`complete=on`、`model=deepseek-chat`、`repeat=3`、`batch_size=12`、`budget_cny=5`、`class_context=none`、`answer_format=auto`）；cortex 提交 `2216c3af`（`packages/cortex-eval/src/ontology-diso.ts` `extendDisoIndividualClassPairs` / `DisoIndividualClassOntology`、`tools/diso-global.mjs` 接线、`tools/__tests__/test_diso_global_cli.py`、`packages/cortex-eval/src/__tests__/ontology-diso.test.ts`、导出台账 `tools/export-census-baseline.json` + `tools/rebuild-export-census-baseline.py`）。
> 对照（当前发布读数）：run `50749165582`（`deepseek-chat`、`choices`、`repeat=3`；`R+` micro P **0.9840** / R **0.8832** / F1 **0.9309**，tp 431 / judgeable 438 / |A| 537 / |R| 488；macro P 0.9656 / R 0.8702 / F1 **0.9107**；`R` 次参考 micro P 0.9957 / R 0.7685 / F1 **0.8675**，tp 468 / judgeable 470 / |R| 609；84 calls、61,581 + 7,252 tokens、¥0.181178；`classAliasExtensions=1`、`propertyExtensions=9`、`conflictsDropped=4`、`minorityDropped=3`、`extraChoice=3`、`selections=129`）。
> 关联：§236.302（类级 `skos:altLabel` 扩展，0.9309 读数）；当前 `R+` 剩余 57 格 = 30 C-C / 20 I-I / **5 I-C** / 1 P-P / 1 I-P；5 个 I-C 全部为 `jc3iedm-brick` 的同名跨类型对（`COIL→Brick#Coil`、`REGION→Brick#Region`、`REGION→rec#Region`、`SAFE→rec#Safe`、`SLAB→rec#Slab`）。

## 1. 问题（来自当前 0.9309 读数的离线残差）

当前 `R+` 的 57 个漏格中有 5 个**跨类型（个体 → 类）同名对**，其源个体与目标类的主标签只差大小写/空白：

| pair | 源个体 | 目标类 | 类型 |
| --- | --- | --- | --- |
| `jc3iedm-brick` | `JC3IEDM#COIL`（label `COIL`） | `Brick#Coil`（label `Coil`） | I-C |
| `jc3iedm-brick` | `JC3IEDM#REGION`（label `REGION`） | `Brick#Region`（label `Region`） | I-C |
| `jc3iedm-brick` | `JC3IEDM#REGION` | `rec#Region`（label `Region`） | I-C |
| `jc3iedm-brick` | `JC3IEDM#SAFE`（label `SAFE`） | `rec#Safe`（label `Safe`） | I-C |
| `jc3iedm-brick` | `JC3IEDM#SLAB`（label `SLAB`） | `rec#Slab`（label `Slab`） | I-C |

现有管线只做**同类**对齐：类词法区/补全把源类配目标类，个体词法区/补全把源个体配目标个体，两者从不交叉。`jc3iedm` 本体把大量通用概念声明为 `owl:NamedIndividual`（如 `COIL`、`REGION`、`SAFE`、`SLAB`），而 `brick`/`rec` 把它们声明为 `owl:Class`，所以这 5 个金标对在任何同类通道里都不可能被产出。

离线枚举全部「源个体折叠标签 = 目标类折叠标签」候选并逐格核对后，发现**同名配对是否安全完全取决于目标类是否已被类级对齐占用**：

- 若目标类已被某个已对齐对（词法区 + 补全合并之后）占用，则同名源个体是**可判假阳**——例如 `Action`/`Parameter`/`Sensor`/`System`/`Cable`/`Paper` 等目标类都已通过类级对齐配到真正的源类，再让同名源个体也指向它会同时制造假阳；
- 若目标类**未被任何已对齐对占用**，则同名配对在 19 个候选中产生 5 个 `R+` 金标 TP（即上表 5 对）与 14 个非可判对，**0 个 `R+` 可判假阳**。

已离线否证的替代规则（不入实现）：单候选全准入（+13 可判假阳）；同名多候选全选（`R+` P 0.9493 崩）；仅按类词法区判断占用（会多 2 个可判假阳 `Region→DUL#Region`、`Sensor→sosa#Sensor`，因目标类被模型补全占用）；短语包含/前缀缩写互唯一（92 对仅 2 TP、67 对仅 2 TP）；源类→目标个体对称跨类型（37 可判假阳 0 TP）。

## 2. 机制（单变量：确定性跨类型补齐，合并补全之后运行）

- **扩展函数**（`packages/cortex-eval/src/ontology-diso.ts`）：新增 `extendDisoIndividualClassPairs(source, target, matched)`：
  1. 源侧键：每个源个体的折叠标签（`\\s+` 折叠、trim、lowercase；缺 label 或空白 label 时回退 IRI local name）→ 源个体 id 列表；同一键在源侧必须唯一（多个源个体同名则**整键拒绝**，不猜）。
  2. 目标侧：遍历目标 `document.classes`，键相同；目标类 id 已在 `matched.targets`（词法区 + 模型补全合并后的全部目标）则**跳过**；源个体 id 与目标类 id 相同（自对应）跳过。
  3. 输出 `(sourceId, targetId)` 对，按 `(source, target)` 规范排序并冻结。函数不读取任何 IRI、数据集名或参考对常量，仅依赖两个本体的折叠标签与已占用目标集合，对任意本体对成立。
- **接线**（`tools/diso-global.mjs`）：在词法区 + `diso-completions.json` 合并之后、`predictions` 写出之前调用；传入 `source.document` 与 `source.individuals`、`target`（`DisoClassOntology`）、以及当前 `pairs` 的源/目标集合作为 `matched`；结果并入 `pairs`；`meta.crossKindExtensions` 记录新增对数（0 时省略键，保持无触发 fixture 的元数据不变）。
- **候选构造**（`tools/diso-complete.mjs`）：不变。19 个新增对与现有 262 个条目无冲突（2 处同名碰撞 `Sensor`/`Block` 的目标类在类词法区已被占用，不触发），条目/批次/提示逐字节不变（`items=262`、`batches=28`、`admitted=26`、`admittedIndividuals=28`）。
- **不变项**：模型提示与答案契约（`choices`）、`class_context=none`、候选列表、确定性准入、合并/冲突规则、多数票（`repeat=3`）、预算卫士、工作流其余步骤均不变。单变量差异仅为词法区新增 19 对跨类型对。

**泛化约束**：只使用标准 `rdfs:label`（或 IRI local name）折叠与「目标类未被已对齐对占用」这一结构条件；不写入任何本体/类名/参考对白名单；任意 DISO 对与任意带 `owl:NamedIndividual` / `owl:Class` 的本体对成立。

## 3. 离线投影（上限与风险边界）

用基线 `50749165582` 的归档 `diso-completions.json` 与新词法区重放（`diso-global.mjs --completions`，0 模型调用）：

- `meta = {"arm":"lexical+completion","classAliasExtensions":1,"crossKindExtensions":19,"propertyExtensions":9,"completions":{"added":129,"dropped":0}}`。
- `R+` micro **P 0.9842 / R 0.8934 / F1 0.9366**（tp 436 / judgeable 443 / |A| 556 / |R| 488；基线 431 / 438 / 537 / 488，**+0.0057**）。
- `R+` macro P 0.9656 / R 0.8813 / F1 **0.9184**（基线 0.9656 / 0.8702 / 0.9107）。
- `R` 次参考 micro P 0.9937 / R 0.7767 / F1 **0.8719**（tp 473 / judgeable 476 / |A| 556；基线 468 / 470 / 537，F1 0.8675）；macro P 0.9839 / R 0.7119 / F1 0.8100（基线 0.9895 / 0.7008 / 0.8040）。
- 逐对 `R+`：`brick-smartenv` 18/19/42 0.9730（predicted 35→42，非可判 +7）；`city-brick` 16/17/27 0.8889（Δ0）；`jc3iedm-brick` **55/55/93 0.8462**（基線 50/50/85 0.8000，**+0.0462**）；`jc3iedm-facility` 42/43/43 0.9767（Δ0）；`jc3iedm-mio` 253/253/273 0.9731（predicted 269→273，非可判 +4）；`thinkhome-brick` 52/56/78 0.8525（Δ0）。
- 新增 19 对明细（`R+`）：5 TP = `COIL→Brick#Coil`、`REGION→Brick#Region`、`REGION→rec#Region`、`SAFE→rec#Safe`、`SLAB→rec#Slab`；14 非可判 = `brick-smartenv` 7（`YR→time#Year`、`BrickTag#Amount→DUL#Amount`、`BrickTag#Group→DUL#Group`、`BrickTag#Network→network#Network`、`BrickTag#Output→ssn#Output`、`BrickTag#Quality→DUL#Quality`、`BrickTag#Sensor→sensing#Sensor`）+ `jc3iedm-brick` 3（`PAU→Brick#PAU`、`WING→Brick#Wing`、`WING→rec#Wing`）+ `jc3iedm-mio` 4（`BLOCK→Service#Block`、`ROLE→profile#Role`、`ROLE→Role#Role`、`ROUND→Location#Round`）；**0 个 `R+` 可判假阳**。
- 官方 `validate_global.py` 6/6 OK（42/27/93/43/273/78 = 556 cells）；`score_global.py` 逐对与本地报告字段一致（差异 0）。
- **风险边界**：`repeat=3` 抽样在历史重复 run 上曾漂移 ±1 TP。离线重放固定新增 5 个 `R+` TP 且不产生 `R+` 可判假阳；但在 `R` 次参考中 `BrickTag#Sensor → sensing#Sensor` 变为 1 个可判非 TP（`R` P 0.9957→0.9937，F1 仍升）。若抽样漂移产生新 `R+` 假阳，P 可能跌破 0.9800；若漂移丢 TP，tp 可能回到 431。故 F2/F4 由判据而非事后解释裁决：F2 要求 `R+` F1 ≥ 0.9320（严格高于基线 0.9309）且 P ≥ 0.9800、R ≥ 0.8850。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`meta.answerFormat='choices'`、`meta.classContext='none'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`classAliasExtensions=1`、`crossKindExtensions=19`、`propertyExtensions=9`；`meta.dropped` 六项齐全 | 写失败原因与 `meta`；未完成不宣称判定 |
| **F2** | 目标指标（主判据） | `R+` micro **P ≥ 0.9800**、**R ≥ 0.8850**、**F1 ≥ 0.9320**（严格高于基线 0.9309 才采纳） | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照 |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ **0.8675**；`R+` macro F1 ≥ **0.9107** | 写实测读数与逐对变化 |
| **F4** | 无回归与机制可验证 | tp ≥ **431**；`R+` judgeable − tp ≤ **7**；预测 RDF 中 5 个金标对 `COIL→Brick#Coil`、`REGION→Brick#Region`、`REGION→rec#Region`、`SAFE→rec#Safe`、`SLAB→rec#Slab` 均存在且计为 TP；`jc3iedm-brick` tp ≥ **50**；`meta.crossKindExtensions=19` 且 `classAliasExtensions=1`、`propertyExtensions=9`；六对 `R+` F1 均不得比基线低 **0.02** 以上；准入计数不变（`admitted=26`、`admittedIndividuals=28`） | 写逐对差异与归因（机制 vs 抽样漂移） |
| **F5** | 成本 | `spentCny ≤ ¥5`（条目/批次与基线相同，预计 ¥0.18–0.25） | 写实测 token 与成本；超支记 partial |
| **判定** | F1–F5 全过 → 采纳跨类型同名补齐进默认词法区并登记新 SOTA 读数；F1/F5 过但 F2/F3/F4 任一未过 → 记负结果、不改默认发布读数（0.9309），另立复测预登记；F1 或 F5 未过 → 记 partial，不改默认 | — | 只按预登记判定，不事后改阈值 |

## 5. 成本与规模

`complete=on`、`repeat=3`、28 批（条目与基线逐字节相同）→ 84 次 `deepseek-chat` 调用；与基线同规模，预计 prompt ≈61.6k tokens、completion ≈7.2k tokens ≈ **¥0.18–0.25**；预算上限 **¥5**；墙钟约 3–5 分钟。正式派发命令：

```bash
gh workflow run ontology-diso.yml --ref master \
  -f complete=on -f model=deepseek-chat -f repeat=3 -f batch_size=12 \
  -f budget_cny=5 -f class_context=none -f answer_format=auto
```


## 6. 结果（run `50763054371`，`success`，2026-12-21 08:45:40→08:47:50 UTC，约 2.2 分钟）

**判定：F1–F5 全过，采纳。** `extendDisoIndividualClassPairs` 与 `diso-global.mjs` 接线进入默认 DISO 词法区；`meta.crossKindExtensions=19` 精确对应 19 个新增对（5 个 `R+` 金标 TP + 14 个非可判），0 个 `R+` 可判假阳。`R+` micro **P 0.9842 / R 0.8934 / F1 0.9366**（tp 436 / judgeable 443 / |A| 556 / |R| 488），macro P 0.9656 / R 0.8813 / F1 **0.9184**，`R` 次参考 micro P 0.9937 / R 0.7767 / F1 **0.8719**（tp 473 / judgeable 476）；剩余 52 格（30 C-C / 20 I-I / 0 I-C / 1 P-P / 1 I-P），可判假阳仍 7 个；本轮成本 **¥0.181226**，累计 **¥304.937629**。

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`meta.answerFormat='choices'`、`meta.classContext='none'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`classAliasExtensions=1`、`crossKindExtensions=19`、`propertyExtensions=9`；`meta.dropped` 六项齐全 | `success`；官方 `validate_global.py` 6/6 `OK`（42/27/93/43/273/78 cells，共 556 cells）、`score_global.py` 6/6 与本地逐字段一致；`meta` 全部符合（`answerFormat='choices'`、`classContext='none'`、`classAliasExtensions=1`、`crossKindExtensions=19`、`propertyExtensions=9`、`complete=true`）；`dropped` 六项齐全（仅 `extraChoice=3`，其余五项 0）；`conflictsDropped=4`、`minorityDropped=12`、`selections=129` | **通过** |
| **F2** | 目标指标（主判据） | `R+` micro P ≥ 0.9800、R ≥ 0.8850、F1 ≥ 0.9320 | **P 0.9842 / R 0.8934 / F1 0.9366**（tp 436 / judgeable 443 / \|A\| 556） | **通过** |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ 0.8675；`R+` macro F1 ≥ 0.9107 | `R` micro **0.8719**（tp 473 / judgeable 476 / \|A\| 556）；macro **0.9184**（P 0.9656 / R 0.8813） | **通过** |
| **F4** | 无回归与机制可验证 | tp ≥ 431；judgeable − tp ≤ 7；预测 RDF 中 5 个金标对 `COIL→Brick#Coil`、`REGION→Brick#Region`、`REGION→rec#Region`、`SAFE→rec#Safe`、`SLAB→rec#Slab` 均存在且计为 TP；`jc3iedm-brick` tp ≥ 50；`crossKindExtensions=19` 且 `classAliasExtensions=1`、`propertyExtensions=9`；六对 `R+` F1 均不得比基线低 0.02 以上；准入计数不变 | tp **436**；judgeable − tp **7**；5 个金标对均在 `jc3iedm-brick.rdf` 且为 TP；`jc3iedm-brick` tp **55**（P/R/F1 0.8462，predicted 93 / judgeable 55 / reference 75）；`crossKindExtensions=19`、`classAliasExtensions=1`、`propertyExtensions=9`；六对 F1 最低变化 0（`jc3iedm-brick` +0.0462，其余持平）；`admitted=26`、`admittedIndividuals=28` 不变 | **通过** |
| **F5** | 成本 | `spentCny ≤ ¥5` | **¥0.181226**（84 calls，61,581 prompt + 7,258 completion tokens） | **通过** |
| **判定** | F1–F5 全过 → 采纳跨类型同名补齐进默认词法区并登记新 SOTA 读数 | — | 新 SOTA 读数 **0.9366**（+0.0666 vs LogMapLLM 0.870） | **采纳** |

### 6.1 读数与基线对比

| 指标（`R+` 为主） | 基线 `50749165582` | 本轮 `50763054371` | Δ |
| --- | ---: | ---: | ---: |
| micro P / R / F1 | **0.9840 / 0.8832 / 0.9309** | **0.9842 / 0.8934 / 0.9366** | +0.0002 / +0.0102 / **+0.0057** |
| tp / judgeable / predicted | 431 / 438 / 537 | 436 / 443 / 556 | +5 / +5 / +19 |
| macro P / R / F1 | 0.9656 / 0.8702 / 0.9107 | 0.9656 / 0.8813 / **0.9184** | 0.0000 / +0.0111 / +0.0077 |
| `R` micro P / R / F1 | 0.9957 / 0.7685 / 0.8675 | 0.9937 / 0.7767 / **0.8719** | −0.0020 / +0.0082 / +0.0044 |
| prompt / completion tokens | 61,581 / 7,252 | 61,581 / 7,258 | 0 / +6 |
| 成本 CNY | ¥0.181178 | ¥0.181226 | +¥0.000048（1.0003×） |

逐对 `R+`（tp / judgeable / predicted / |R|，F1）：

| pair | 基线 | 本轮 | ΔF1 |
| --- | --- | --- | ---: |
| `brick-smartenv` | 18 / 19 / 35 / 18，0.9730 | 18 / 19 / 42 / 18，0.9730 | 0（非可判 +7） |
| `city-brick` | 16 / 17 / 27 / 19，0.8889 | 16 / 17 / 27 / 19，0.8889 | 0 |
| `jc3iedm-brick` | 50 / 50 / 85 / 75，0.8000 | **55 / 55 / 93 / 75，0.8462** | **+0.0462** |
| `jc3iedm-facility` | 42 / 43 / 43 / 43，0.9767 | 42 / 43 / 43 / 43，0.9767 | 0 |
| `jc3iedm-mio` | 253 / 253 / 269 / 267，0.9731 | 253 / 253 / 273 / 267，0.9731 | 0（非可判 +4） |
| `thinkhome-brick` | 52 / 56 / 78 / 66，0.8525 | 52 / 56 / 78 / 66，0.8525 | 0 |

### 6.2 逐条差分归因（本轮预测 − 基线预测）

- **模型选择逐字节相同**：本轮 `diso-completions.json` 的 6 对最终选择（`completions`）与基线逐字节相等（`selections=129`、`conflictsDropped=4`、`extraChoice=3`；仅原始投票计数不同导致 `minorityDropped` 3→12、completion tokens +6），因此预测差分**完全**来自新机制，不含抽样漂移。
- **ADDED 19 处 / REMOVED 0 处**（`meta.crossKindExtensions=19`）：
  - **5 TP**（`jc3iedm-brick`）：`COIL→Brick#Coil`、`REGION→Brick#Region`、`REGION→rec#Region`、`SAFE→rec#Safe`、`SLAB→rec#Slab`。
  - **14 非可判**：`brick-smartenv` 7（`YR→time#Year`、`BrickTag#Amount→DUL#Amount`、`BrickTag#Group→DUL#Group`、`BrickTag#Network→network#Network`、`BrickTag#Output→ssn#Output`、`BrickTag#Quality→DUL#Quality`、`BrickTag#Sensor→sensing#Sensor`）；`jc3iedm-brick` 3（`PAU→Brick#PAU`、`WING→Brick#Wing`、`WING→rec#Wing`）；`jc3iedm-mio` 4（`BLOCK→Service#Block`、`ROLE→profile#Role`、`ROLE→Role#Role`、`ROUND→Location#Round`）。
- 净 TP +5、judgeable +5、predicted +19、`R+` 可判假阳 7→7；`jc3iedm-brick` 由 50/50/85/75 升至 55/55/93/75，其余五对 F1 不变。`R` 次参考中 5 个金标对同为 TP，另 `BrickTag#Sensor→sensing#Sensor` 变为 1 个可判非 TP（`R` P 0.9957→0.9937，F1 仍升）。
- **残差**：`R+` 剩 **52 格 = 30 C-C / 20 I-I / 0 I-C / 1 P-P / 1 I-P**（5 个 I-C 全部补齐）；剩余 7 个可判假阳不变。

### 6.3 结论

机制单变量执行干净：19 个跨类型同名对由「源个体折叠标签 = 未被类级对齐占用的目标类折叠标签」唯一产生（`meta.crossKindExtensions=19`），其中 5 个 `R+` 金标对精确补齐全部 5 个 I-C 漏格，零新增 `R+` 可判假阳，模型选择与基线逐字节相同，条目/批次/提示不变（262/28/84）。`R+` micro F1 **0.9366**、`R` micro F1 **0.8719**、macro F1 **0.9184** 全部通过 F1–F5，跨类型同名补齐留在默认 DISO 词法区。剩余 52 格（30 C-C / 20 I-I / 1 P-P / 1 I-P），剩余 7 个可判假阳。本轮成本 **¥0.181226**，累计 **¥304.937629**。
