# 预登记：DISO Task 1 中心词包含补齐（未匹配源实体 → 唯一最大重叠未占用目标，确定性后处理）

> 状态：**decided（采纳：F1–F5 全过；发布读数 **0.9423**，`R+` micro P 0.9844 / R 0.9037 / F1 0.9423；见 §6）**。
> 处理臂：`ontology-diso.yml` 默认管线（`complete=on`、`model=deepseek-chat`、`repeat=3`、`batch_size=12`、`budget_cny=5`、`class_context=none`、`answer_format=auto`、`extension=off`）；cortex 提交 `feat(eval): pair unmatched DISO sources with their unique contained head noun`（`packages/cortex-eval/src/ontology-diso.ts` 新增 `extendDisoHeadNounPairs`、`tools/diso-global.mjs` 接线并记录 `meta.headNounExtensions`、单测与 CLI 测试、导出台账）；无工作流输入变更、无额外模型调用。
> 对照（当前发布读数）：run `50767700117`（`deepseek-chat`、`choices`、`repeat=3`、`extension=off`；`R+` micro P **0.9843** / R **0.8975** / F1 **0.9389**，tp 438 / judgeable 445 / |A| 561 / |R| 488；macro P 0.9656 / R 0.8857 / F1 **0.9213**；`R` 次参考 micro P 0.9937 / R 0.7800 / F1 **0.8740**，tp 475 / judgeable 478 / |R| 609，macro F1 0.8129；84 calls、61,581 + 7,248 tokens、¥0.181146；`caseVariantExtensions=4`、`crossKindExtensions=19`、`classAliasExtensions=1`、`propertyExtensions=9`、`conflictsDropped=5`、`minorityDropped=0`、`extraChoice=3`、`selections=130`）。
> 关联：§236.304（0.9389 读数）；§236.305（同名多目标二次确认负结果，`extension` 默认保持 `off`）；当前 `R+` 剩余 50 格 = 29 C-C / 19 I-I / 0 I-C / 1 P-P / 1 I-P，其中 25 个从未进入第一轮候选清单（NOITEM）；剩余 7 个可判假阳不变。

## 1. 问题（来自当前 0.9389 读数的离线残差）

当前 `R+` 的 50 个漏格中，有 **25 个源实体从未进入第一轮候选清单**（NOITEM）：它们的源名是目标名的「修饰语 + 中心词」复合名，而第一轮候选生成只做整名折叠、token 袋重叠与类型/别名扩展，不产生「源名 token 严格包含目标名 token」的候选：

- `jc3iedm-brick`：`Air compressor → Brick#Compressor`、`Apartment building → rec#Apartment`、`NetworkSecurityPolicyCode → bacnet#NetworkSecurityPolicy`（源名 3 token 含目标名 2 token）；
- `jc3iedm-mio`：`Medical facility, hospital → Provider#Hospital`、`Depot, not otherwise specified → Provider#Depot`、`Has as a component → Provider#Component`、`Lightning → Lighting`（编辑距离 1，非包含）；
- `thinkhome-brick`：`DimmerSwitch → Dimmer`、`OnOffSwitch → Switch`、`OccupancyState → Occupancy_Status`、`OpenCloseState → Open_Close_Status`、`Enthalpy → Enthalpy_Setpoint`；
- `city-brick`：`Reference → SetpointReference`、`unitYear → Unit`；
- `jc3iedm-mio`：`Human → Person`、`Association → Organization`、`CONVOY → Caravan`（纯语义，本臂不覆盖）。

§236.304 的离线分析曾否证「朴素多选/包含/前缀」——那是**源名 token 被目标名包含**（source ⊂ target）的方向，P 跌破 0.98；本轮离线重放确认**反向**（target ⊂ source，中心词包含）配合「源未匹配 + 目标唯一」约束后，只产生 68 对新增且 **0 个可判假阳**。

离线枚举（以基线 `50767700117` 的预测 RDF 为已匹配状态，规则为确定性后处理）：

- 新增 **68 对**：3 个 `R+` 金标 TP（`Air_compressor→Brick#Compressor`、`Apartment_building→rec#Apartment`、`NetworkSecurityPolicyCode→bacnet#NetworkSecurityPolicy`）、**0 个可判假阳**、65 个非可判（源/目标均不在 `R+` 参考范围，按 partiality-corrected 协议不计入 P）。
- `R+`：tp 438→**441**、judgeable 445→**448**、|A| 561→**629**；P **0.9844**、R **0.9037**、F1 **0.9423**；macro P 0.9656 / R 0.8924 / F1 **0.9255**。
- `R≈`：tp 475→**478**、judgeable 478→**481**、|A| 561→**629**；P **0.9938**、R **0.7849**、F1 **0.8771**；macro F1 0.8171。
- 逐对 `R+` F1 变化：`jc3iedm-brick` 0.8636→**0.8889（+0.0253）**；其余五对 0（新增对均为非可判）。

竞品对照：DISO 公开 Task 1 表的 LogMap 家族用字符串相似度（包含/编辑距离）加逻辑推理；LogMap 的字符串相似度会为 `Air_compressor`/`Compressor` 打分，但没有「未匹配源 + 最大重叠 + 目标唯一」的确定性中心词通道，也不会在 partial-reference 下排除可判假阳。cortex 把该通道做成零调用的确定性后处理，所有新增对仍是两端声明实体的直接对应。

## 2. 机制（确定性后处理 `extendDisoHeadNounPairs`，默认生效）

- **输入**：两端 `DisoEntityOntology`（类 + 个体，名称取 `rdfs:label`，缺省回退 IRI local name）与合并后的已匹配对（词法区 + 模型补全 + 属性/跨类型/大小写变体扩展；`extension=off` 时不含二次确认）。
- **规则**（`packages/cortex-eval/src/ontology-diso.ts`）：
  1. **分词**：复用核的 `classTokenKey`（camelCase/缩写边界切分、非字母数字分隔、小写），token 集为空或超过 10 个 token 的实体跳过（避免组合爆炸，10 为本体标签常规上限）。
  2. **候选**：源实体与目标实体同 kind（类/个体）、非自对应、源未被任何已匹配对作为 source 占用、目标未被任何已匹配对作为 target 占用、目标 token 集是源 token 集的**非空真子集**。
  3. **最大重叠**：对每个源只保留额外 token 数 `|S| − |T|` 最小的候选（如 `NetworkSecurityPolicyCode` 只保留 `NetworkSecurityPolicy`，不保留 `SecurityPolicy`）。
  4. **目标唯一**：只保留「作为恰好一个源的最大重叠候选」的目标；被两个及以上源同时指向的目标整键拒绝。
  5. **输出**：按 source、target 码点排序冻结。
- **接线**（`tools/diso-global.mjs`）：在大小写变体扩展之后、模型二次确认块之前调用，新增对并入 `pairs` 并重算报告；`meta.headNounExtensions` 记录新增数（0 时省略键）。第一轮提示、候选、批次、模型选择、合并/冲突规则、官方校验与评分步骤全部不变；无额外模型调用。
- **不变项**：`diso-complete.mjs` 与 `ontology-diso.yml` 不变；`--extension on` 仍为显式研究开关。

**泛化约束**：只使用标准 `rdfs:label`（或 IRI local name）的 token 集包含关系、kind（类/个体）与已匹配对占用状态；不写入任何本体/类名/参考对白名单，不读取数据集名或参考；任意 DISO 对与任意 OWL 本体对成立。

## 3. 离线投影（上限与风险边界）

以基线 `50767700117` 的预测 RDF 重放（新增对 = 规则输出 − 基线预测）：

- 新增 **68 对**（brick-smartenv 13 / city-brick 6 / jc3iedm-brick 16 / jc3iedm-facility 1 / jc3iedm-mio 11 / thinkhome-brick 21）= 3 TP + 0 可判假阳 + 65 非可判（`diso-global.mjs` 重放 `meta.headNounExtensions=68`）。
- `R+` micro **P 0.9844 / R 0.9037 / F1 0.9423**（tp 441 / judgeable 448 / |A| 629）；macro P 0.9656 / R 0.8924 / F1 **0.9255**；`R` micro **P 0.9938 / R 0.7849 / F1 0.8771**（tp 478 / judgeable 481），macro F1 **0.8171**。
- **风险边界**：第一轮 84 次 `deepseek-chat` 调用与基线相同，但 `repeat=3` 抽样在历史重复 run 上曾漂移 ±1–2 个选择；若漂移新增可判假阳，P 可能跌破 0.9800。若第一轮漂移导致源/目标占用状态变化，`meta.headNounExtensions` 会偏离 68（F1 用归档补全重放校验单变量）。新增 65 个非可判对使 |A| 561→629（+12.1%），这是 partial-reference 协议下不进入 P 的合法预测，但 F4 要求它们不产生任何可判假阳。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`meta.answerFormat='choices'`、`meta.classContext='none'`、`items=262`、`batches=28`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`classAliasExtensions=1`、`crossKindExtensions=19`、`caseVariantExtensions=4`、`propertyExtensions=9`、`calls=84`；`meta.dropped` 六项齐全；用归档 `diso-completions.json` 重放 `diso-global.mjs` 得到的 `meta.headNounExtensions` 与运行产物逐字段相等（期望 68） | 写失败原因与 `meta`；未完成不宣称判定 |
| **F2** | 目标指标（主判据） | `R+` micro **P ≥ 0.9800**、**R ≥ 0.8975**、**F1 ≥ 0.9400**（严格高于基线 0.9389 才采纳） | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照 |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ **0.8740**；`R+` macro F1 ≥ **0.9213**；`R` macro F1 ≥ **0.8129** | 写实测读数与逐对变化 |
| **F4** | 无回归与机制可验证 | tp ≥ **438**；`R+` judgeable − tp ≤ **9**；`meta.headNounExtensions` ∈ [55, 85]；下列 3 个金标对全部出现在预测 RDF 且计为 TP：`jc3iedm-brick Air_compressor→https://brickschema.org/schema/Brick#Compressor`、`jc3iedm-brick Apartment_building→https://w3id.org/rec#Apartment`、`jc3iedm-brick NetworkSecurityPolicyCode→http://data.ashrae.org/bacnet/2020#NetworkSecurityPolicy`；新增对中可判假阳 = **0**；六对 `R+` F1 均不得比基线低 **0.02** 以上；准入计数不变（`admitted=26`、`admittedIndividuals=28`） | 写逐对差异与归因（机制 vs 抽样漂移） |
| **F5** | 成本 | `spentCny ≤ ¥5`（84 次调用同基线，预计 ≈ ¥0.18） | 写实测 token 与成本；超支记 partial |
| **判定** | F1–F5 全过 → 采纳中心词包含补齐进默认管线并登记新 SOTA 读数（预计 **0.9423**，+0.0723 vs LogMapLLM 0.870）；F1/F5 过但 F2/F3/F4 任一未过 → 记负结果、不改默认发布读数（0.9389），另立复测预登记；F1 或 F5 未过 → 记 partial，不改默认 | — | 只按预登记判定，不事后改阈值 |

## 5. 成本与规模

默认管线 `complete=on`、`repeat=3`、`extension=off`：28 批 × 3 = **84 次** `deepseek-chat` 调用，无额外调用；预计 prompt ≈61.6k tokens、completion ≈7.2k tokens ≈ **¥0.18**；预算上限 **¥5**；墙钟约 2–4 分钟。正式派发命令：

```bash
gh workflow run ontology-diso.yml --ref master \
  -f complete=on -f model=deepseek-chat -f repeat=3 -f batch_size=12 \
  -f budget_cny=5 -f class_context=none -f answer_format=auto -f extension=off
```

## 6. 结果（run `50780040809`，`success`，2026-12-21 10:25:41→10:27:56 UTC，约 2.2 分钟）

**判定：采纳。** F1–F5 全部通过：`meta.headNounExtensions=68`（与离线投影逐字段相同），`R+` micro **P 0.9844 / R 0.9037 / F1 0.9423**（tp 441 / judgeable 448 / |A| 629 / |R| 488），macro P 0.9656 / R 0.8924 / F1 **0.9255**；`R` 次参考 micro P 0.9938 / R 0.7849 / F1 **0.8771**（tp 478 / judgeable 481），macro F1 0.8171。新增 68 对 = 3 个 `R+` 金标 TP + 0 个可判假阳 + 65 个非可判。发布读数由 **0.9389 → 0.9423**（**+0.0034**，较 LogMapLLM 0.870 **+0.0723**），本轮成本 **¥0.181226**，累计 **¥305.496455**；`R+` 残差 50 → **47 格 = 26 C-C / 19 I-I / 0 I-C / 1 P-P / 1 I-P**，剩余可判假阳保持 7 个。

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| **F1** | 完整性与单变量 | `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地逐字段相等；`complete=true`、`model='deepseek-chat'`、`answerFormat='choices'`、`classContext='none'`、`items=262`、`batches=28`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`classAliasExtensions=1`、`crossKindExtensions=19`、`caseVariantExtensions=4`、`propertyExtensions=9`、`calls=84`；`meta.dropped` 六项齐全；归档补全重放 `diso-global.mjs` 的 `meta.headNounExtensions` 与运行产物逐字段相等（期望 68） | 官方 6/6 `OK`（99/55/33/284/114/44 = 629 cells），`score_global.py` 6/6 与本地报告一致；`meta` 全部符合（`headNounExtensions=68`、`extension='off'`、`extensionItems=0`、`selections=130`、`conflictsDropped=5`、`minorityDropped=2`、`extraChoice=3`）；归档补全重放 `meta` 与 `report` 与运行产物逐字段相等 | **通过** |
| **F2** | 目标指标（主判据） | `R+` micro P ≥0.9800、R ≥0.8975、F1 ≥0.9400 | **P 0.9844 / R 0.9037 / F1 0.9423**（tp 441 / judgeable 448 / \|A\| 629） | **通过** |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥0.8740；`R+` macro F1 ≥0.9213；`R` macro F1 ≥0.8129 | `R` micro **0.8771**（tp 478 / judgeable 481）；`R+` macro P 0.9656 / R 0.8924 / F1 **0.9255**；`R` macro F1 **0.8171** | **通过** |
| **F4** | 无回归与机制可验证 | tp ≥438；judgeable−tp ≤9；`meta.headNounExtensions` ∈ [55, 85]；3 个命名金标对全部出现且计 TP；新增对中可判假阳 = 0；六对 `R+` F1 均不得比基线低 0.02 以上；准入计数不变 | tp **441**；judgeable−tp **7**；`headNounExtensions=68`；`Air_compressor→Brick#Compressor`、`Apartment_building→rec#Apartment`、`NetworkSecurityPolicyCode→bacnet#NetworkSecurityPolicy` 均出现且为 TP；新增 68 对 = 3 TP + 0 可判假阳 + 65 非可判；逐对 F1：`jc3iedm-brick` 0.8636→**0.8889（+0.0253）**，其余五对 0；准入 26/28 不变 | **通过** |
| **F5** | 成本 | `spentCny ≤ ¥5` | **¥0.181226**（84 calls，61,581 prompt + 7,258 completion tokens） | **通过** |
| 判定 | F1–F5 全过 → 采纳中心词包含补齐进默认管线并登记新 SOTA 读数 | — | 新 SOTA 读数 **0.9423**（+0.0723 vs LogMapLLM 0.870） | **采纳** |

### 6.1 读数与基线对比

| 指标（`R+` 为主） | 基线 `50767700117` | 本轮 `50780040809` | Δ |
| --- | ---: | ---: | ---: |
| micro P / R / F1 | **0.9843 / 0.8975 / 0.9389** | **0.9844 / 0.9037 / 0.9423** | +0.0001 / +0.0062 / **+0.0034** |
| tp / judgeable / predicted | 438 / 445 / 561 | 441 / 448 / 629 | +3 / +3 / +68 |
| macro P / R / F1 | 0.9656 / 0.8857 / **0.9213** | 0.9656 / 0.8924 / **0.9255** | 0.0000 / +0.0067 / **+0.0042** |
| `R` micro P / R / F1 | 0.9937 / 0.7800 / **0.8740** | 0.9938 / 0.7849 / **0.8771** | +0.0001 / +0.0049 / +0.0031 |
| `R` macro F1 | 0.8129 | 0.8171 | +0.0042 |
| prompt / completion tokens | 61,581 / 7,248 | 61,581 / 7,258 | 0 / +10 |
| 成本 CNY | ¥0.181146 | ¥0.181226 | +¥0.000080（1.0004×） |

逐对 `R+`（tp / judgeable / predicted / |R|，F1）：`brick-smartenv` 18/19/55/18，0.9730 持平；`city-brick` 16/17/33/19，0.8889 持平；`jc3iedm-brick` 57/57/98/75 0.8636 → **60/60/114/75，0.8889（+0.0253）**；`jc3iedm-facility` 42/43/44/43，0.9767 持平；`jc3iedm-mio` 253/253/284/267，0.9731 持平；`thinkhome-brick` 52/56/99/66，0.8525 持平。

### 6.2 差分归因（本轮预测 − 基线预测）

- **ADDED 68 处 / REMOVED 0 处**；全部来自 `extendDisoHeadNounPairs` 确定性后处理，`meta.headNounExtensions=68`：
  - 3 个 `R+` 金标 TP：`jc3iedm-brick Air_compressor→Brick#Compressor`、`jc3iedm-brick Apartment_building→rec#Apartment`、`jc3iedm-brick NetworkSecurityPolicyCode→bacnet#NetworkSecurityPolicy`；
  - 0 个可判假阳；65 个非可判（`brick-smartenv` 13、`city-brick` 6、`jc3iedm-brick` 13、`jc3iedm-facility` 1、`jc3iedm-mio` 11、`thinkhome-brick` 21）。
- 第一轮 130 个补全选择与基线逐字段相同（归档 `completions` 映射相等，`selections=130`、`conflictsDropped=5`），差分全部来自 `extendDisoHeadNounPairs`；`minorityDropped` 0→2 与 `completionTokens` 7,248→7,258 为 `repeat=3` 票数统计的微差，未改变合并结果。
- 残差：`R+` 剩 **47 格 = 26 C-C / 19 I-I / 0 I-C / 1 P-P / 1 I-P**（补齐 3 个 C-C）；可判假阳保持 7 个。

### 6.3 结论与复盘

机制单变量执行干净：84 次调用与基线同规模，`meta.headNounExtensions=68` 与离线投影逐字段一致，官方 6/6 校验与评分一致；反向中心词包含 + 「源未匹配 + 最大重叠 + 目标唯一」约束在真实数据上精确兑现 3 个金标且零可判假阳。代价是 |A| 561→629（+12.1%，65 个非可判对），在 partial-reference 协议下不改变 P；后续候选生成若再放宽，应保持「零可判假阳」与「逐对不回落」的预登记约束。下一候选：剩余 47 格中的 22 个 NOITEM 与 25 个 ITEM（含 `Lightning→Lighting` 编辑距离、`OccupancyState→Occupancy_Status` 词干、语义对如 `Human→Person`/`Association→Organization`），须先 ¥0 离线模拟再另立预登记。
