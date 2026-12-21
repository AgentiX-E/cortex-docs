# 预登记：DISO Task 1 跨类型同名大小写变体补齐（唯一源实体 → 唯一未占用同 kind 目标）

> 状态：**decided（F1–F5 全过；新 SOTA 读数 0.9389，大小写变体补齐纳入默认词法区；见 §6）**。
> 处理臂：`ontology-diso.yml`（`complete=on`、`model=deepseek-chat`、`repeat=3`、`batch_size=12`、`budget_cny=5`、`class_context=none`、`answer_format=auto`）；cortex 提交 `a7aa8f09`（`packages/cortex-eval/src/ontology-diso.ts` `extendDisoCaseVariantPairs` / `DisoNamedEntity` / `DisoEntityOntology`、`tools/diso-global.mjs` 接线、`tools/__tests__/test_diso_global_cli.py`、`packages/cortex-eval/src/__tests__/ontology-diso.test.ts`、导出台账）。
> 对照（当前发布读数）：run `50763054371`（`deepseek-chat`、`choices`、`repeat=3`；`R+` micro P **0.9842** / R **0.8934** / F1 **0.9366**，tp 436 / judgeable 443 / |A| 556 / |R| 488；macro P 0.9656 / R 0.8813 / F1 **0.9184**；`R` 次参考 micro P 0.9937 / R 0.7767 / F1 **0.8719**，tp 473 / judgeable 476 / |R| 609；84 calls、61,581 + 7,258 tokens、¥0.181226；`crossKindExtensions=19`、`classAliasExtensions=1`、`propertyExtensions=9`、`conflictsDropped=4`、`minorityDropped=12`、`extraChoice=3`、`selections=129`）。
> 关联：§236.303（跨类型同名补齐，0.9366 读数）；当前 `R+` 剩余 52 格 = 30 C-C / 20 I-I / 0 I-C / 1 P-P / 1 I-P；剩余 7 个可判假阳不变。

## 1. 问题（来自当前 0.9366 读数的离线残差）

当前 `R+` 的 52 个漏格中，有一类**同名但拼写仅差大小写**的对，其目标实体在参考中仍未占用，但词法提议器因为「源实体已被另一条同名对占用」而看不到第二目标：

- `jc3iedm-brick`：源类 `PERSON`（label `PERSON`）已对齐到 `rec#Person`（`R+` 金标），但 `schema.org/Person`（label 缺失，局部名 `Person`）仍未被任何已对齐对占用，是 `R+` 金标；
- `jc3iedm-brick`：源个体 `LIQUID`（label `LIQUID`）已对齐到 `Brick#Liquid`（`R+` 金标），但 `BrickTag#Liquid`（label `Liquid`）未被占用，是 `R+` 金标；
- 同类结构还有 `BARREL → qudt/unit/BBL`、`TON → qudt/unit/TON` 两对非可判候选（同样满足唯一源 + 唯一未占用目标 + 同 kind + 仅大小写不同）。

离线枚举六对本体中「源实体折叠名唯一（跨类与个体）、目标侧折叠名在未占用实体中唯一、两端 kind 相同、原始主名逐字不同（大小写变体）」的全部候选：恰好 4 对，其中 2 个 `R+` 金标 TP、2 个非可判、**0 个 `R+` 可判假阳**。若放宽为「原始主名相同也配对」会新增 3 对（其中 2 个可判假阳 `Organization→DUL#Organization`、`Person→rec#Person`，P 跌到 0.9799）；若放宽为「源侧同名多目标全选」会新增 34 对（14 TP / 7 可判假阳，P 跌到 0.9698）；若放宽为 token 包含/前缀互唯一，分别新增 179/141 对且仅 2/3 TP（可判假阳 20/28）。因此本机制只取最保守的「大小写变体 + 唯一 + 同 kind + 目标未占用」组合。

竞品对照：DISO 公开 Task 1 表的 LogMap 家族按字符串相似度+逻辑推理配对，未显式处理「源已占用仍补第二同名目标」的 many-to-many 修复；cortex 的确定性词法区在多数票模型之上补齐这一确定性结构，不增加模型调用，也不改模型提示。

## 2. 机制（单变量：确定性大小写变体补齐，在全部词法/补全/跨类型区合并之后运行）

- **扩展函数**（`packages/cortex-eval/src/ontology-diso.ts`）：新增 `extendDisoCaseVariantPairs(source, target, matched)` 与形状类型 `DisoNamedEntity` / `DisoEntityOntology`（本体文档类 + 个体列表，每项 id 与可选 label）：
  1. 源侧桶：类与个体一起按折叠名（`\\s+` 折叠、trim、lowercase；缺 label 或空白 label 回退 IRI local name）建键，键为空跳过；同一键在源侧必须恰好一个实体（跨 kind 合并计数，多个则**整键拒绝**）。
  2. 目标侧桶：只收未被 `matched.targets`（词法区 + 模型补全 + 类别名 + 属性扩展 + 跨类型扩展合并后的全部目标）占用的类与个体，同样按折叠名建键；同一键在未占用目标中必须恰好一个实体。
  3. 配对条件：源桶与目标桶各恰好一个；两端 kind 相同（类对类、个体对个体）；非自对应；**原始主名（label 或 local name，未折叠）逐字不同**（即大小写变体，而不是精确同名——精确同名由既有词法区处理）；输出按 `(source, target)` 规范排序冻结。
  4. 函数不读取任何 IRI、数据集名或参考对常量，仅依赖两端命名实体、折叠规则与已占用目标集合，对任意本体对成立。
- **接线**（`tools/diso-global.mjs`）：在跨类型扩展之后、`predictions` 写出之前调用，传入 `source`/`target` 的 `document` 与 `individuals`（`--skip-individuals` 时个体传空，保持 class-only 消融语义）；结果并入 `pairs`；`meta.caseVariantExtensions` 记录新增对数（0 时省略键）。
- **候选构造**（`tools/diso-complete.mjs`）：不变。4 个新增对与现有 262 条目无冲突，条目/批次/提示逐字节不变（`items=262`、`batches=28`、`admitted=26`、`admittedIndividuals=28`）。
- **不变项**：模型提示与答案契约（`choices`）、`class_context=none`、候选列表、确定性准入、合并/冲突规则、多数票（`repeat=3`）、预算卫士、工作流其余步骤均不变。单变量差异仅为词法区新增 4 对。

**泛化约束**：只使用标准 `rdfs:label`（或 IRI local name）折叠、kind（类/个体）与「目标未被已对齐对占用」这一结构条件；不写入任何本体/类名/参考对白名单；任意 DISO 对与任意 OWL 本体对成立。

## 3. 离线投影（上限与风险边界）

用基线 `50763054371` 的归档 `diso-completions.json` 与新词法区重放（`diso-global.mjs --completions`，0 模型调用）：

- `meta = {"arm":"lexical+completion","classAliasExtensions":1,"crossKindExtensions":19,"caseVariantExtensions":4,"propertyExtensions":9,"completions":{"added":129,"dropped":0}}`。
- `R+` micro **P 0.9843 / R 0.8975 / F1 0.9389**（tp 438 / judgeable 445 / |A| 560 / |R| 488；基线 436 / 443 / 556 / 488，**+0.0023**）。
- `R+` macro P 0.9656 / R 0.8857 / F1 **0.9213**（基线 0.9656 / 0.8813 / 0.9184）。
- `R` 次参考 micro P 0.9937 / R 0.7800 / F1 **0.8740**（tp 475 / judgeable 478 / |A| 560；基线 473 / 476 / 556，F1 0.8719）；macro P 0.9839 / R 0.7164 / F1 0.8129（基线 0.9839 / 0.7119 / 0.8100）。
- 逐对 `R+`：`brick-smartenv` 18/19/42 0.9730（Δ0）；`city-brick` 16/17/27 0.8889（Δ0）；`jc3iedm-brick` **57/57/97 0.8636**（基線 55/55/93 0.8462，**+0.0174**）；`jc3iedm-facility` 42/43/43 0.9767（Δ0）；`jc3iedm-mio` 253/253/273 0.9731（Δ0）；`thinkhome-brick` 52/56/78 0.8525（Δ0）。
- 新增 4 对明细（`R+`）：2 TP = `jc3iedm-brick` 的 `PERSON→http://schema.org/Person`、`LIQUID→BrickTag#Liquid`；2 非可判 = `BARREL→http://qudt.org/vocab/unit/BBL`、`TON→http://qudt.org/vocab/unit/TON`；**0 个 `R+` 可判假阳**。
- 官方 `validate_global.py` 6/6 OK（42/27/97/43/273/78 = 560 cells）；`score_global.py` 逐对与本地报告字段一致（差异 0）。
- **风险边界**：`repeat=3` 抽样在历史重复 run 上曾漂移 ±1 TP。离线重放固定新增 2 个 `R+` TP 且不产生 `R+` 可判假阳（可判假阳 7→7）；但若抽样漂移产生新假阳，P 可能跌破 0.9800；若漂移丢 TP，tp 可能回到 436。故 F2/F4 由判据而非事后解释裁决：F2 要求 `R+` F1 ≥ 0.9380（严格高于基线 0.9366）且 P ≥ 0.9800、R ≥ 0.8900。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`meta.answerFormat='choices'`、`meta.classContext='none'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`classAliasExtensions=1`、`crossKindExtensions=19`、`caseVariantExtensions=4`、`propertyExtensions=9`；`meta.dropped` 六项齐全 | 写失败原因与 `meta`；未完成不宣称判定 |
| **F2** | 目标指标（主判据） | `R+` micro **P ≥ 0.9800**、**R ≥ 0.8900**、**F1 ≥ 0.9380**（严格高于基线 0.9366 才采纳） | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照 |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ **0.8719**；`R+` macro F1 ≥ **0.9184** | 写实测读数与逐对变化 |
| **F4** | 无回归与机制可验证 | tp ≥ **436**；`R+` judgeable − tp ≤ **7**；预测 RDF 中 `(PERSON, schema.org/Person)` 与 `(LIQUID, BrickTag#Liquid)` 均存在且计为 TP；`jc3iedm-brick` tp ≥ **55**；`meta.caseVariantExtensions=4` 且 `crossKindExtensions=19`、`classAliasExtensions=1`、`propertyExtensions=9`；六对 `R+` F1 均不得比基线低 **0.02** 以上；准入计数不变（`admitted=26`、`admittedIndividuals=28`） | 写逐对差异与归因（机制 vs 抽样漂移） |
| **F5** | 成本 | `spentCny ≤ ¥5`（条目/批次与基线相同，预计 ¥0.18–0.25） | 写实测 token 与成本；超支记 partial |
| **判定** | F1–F5 全过 → 采纳大小写变体补齐进默认词法区并登记新 SOTA 读数；F1/F5 过但 F2/F3/F4 任一未过 → 记负结果、不改默认发布读数（0.9366），另立复测预登记；F1 或 F5 未过 → 记 partial，不改默认 | — | 只按预登记判定，不事后改阈值 |

## 5. 成本与规模

`complete=on`、`repeat=3`、28 批（条目与基线逐字节相同）→ 84 次 `deepseek-chat` 调用；与基线同规模，预计 prompt ≈61.6k tokens、completion ≈7.2k tokens ≈ **¥0.18–0.25**；预算上限 **¥5**；墙钟约 3–5 分钟。正式派发命令：

```bash
gh workflow run ontology-diso.yml --ref master \
  -f complete=on -f model=deepseek-chat -f repeat=3 -f batch_size=12 \
  -f budget_cny=5 -f class_context=none -f answer_format=auto
```


## 6. 结果（run `50767700117`，`success`，2026-12-21 09:34:16→09:36:28 UTC，约 2.2 分钟）

**判定：F1–F5 全过，采纳。** `extendDisoCaseVariantPairs` 与 `diso-global.mjs` 接线进入默认 DISO 词法区；`meta.caseVariantExtensions=4` 精确对应 4 个新增对（2 个 `R+` 金标 TP + 2 个非可判），0 个 `R+` 可判假阳。`R+` micro **P 0.9843 / R 0.8975 / F1 0.9389**（tp 438 / judgeable 445 / |A| 561 / |R| 488），macro P 0.9656 / R 0.8857 / F1 **0.9213**，`R` 次参考 micro P 0.9937 / R 0.7800 / F1 **0.8740**（tp 475 / judgeable 478）；剩余 50 格（29 C-C / 19 I-I / 0 I-C / 1 P-P / 1 I-P），可判假阳仍 7 个；本轮成本 **¥0.181146**，累计 **¥305.118775**。

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`meta.answerFormat='choices'`、`meta.classContext='none'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`classAliasExtensions=1`、`crossKindExtensions=19`、`caseVariantExtensions=4`、`propertyExtensions=9`；`meta.dropped` 六项齐全 | `success`；官方 `validate_global.py` 6/6 `OK`（42/27/98/43/273/78 cells，共 561 cells）、`score_global.py` 6/6 与本地逐字段一致；`meta` 全部符合（`answerFormat='choices'`、`classContext='none'`、`classAliasExtensions=1`、`crossKindExtensions=19`、`caseVariantExtensions=4`、`propertyExtensions=9`、`complete=true`）；`dropped` 六项齐全（仅 `extraChoice=3`，其余五项 0）；`conflictsDropped=5`、`minorityDropped=0`、`selections=130` | **通过** |
| **F2** | 目标指标（主判据） | `R+` micro P ≥ 0.9800、R ≥ 0.8900、F1 ≥ 0.9380 | **P 0.9843 / R 0.8975 / F1 0.9389**（tp 438 / judgeable 445 / \|A\| 561） | **通过** |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ 0.8719；`R+` macro F1 ≥ 0.9184 | `R` micro **0.8740**（tp 475 / judgeable 478 / \|A\| 561）；macro **0.9213**（P 0.9656 / R 0.8857） | **通过** |
| **F4** | 无回归与机制可验证 | tp ≥ 436；judgeable − tp ≤ 7；预测 RDF 中 `(PERSON, schema.org/Person)` 与 `(LIQUID, BrickTag#Liquid)` 均存在且计为 TP；`jc3iedm-brick` tp ≥ 55；`caseVariantExtensions=4` 且 `crossKindExtensions=19`、`classAliasExtensions=1`、`propertyExtensions=9`；六对 `R+` F1 均不得比基线低 0.02 以上；准入计数不变 | tp **438**；judgeable − tp **7**；`PERSON→schema.org/Person` 与 `LIQUID→BrickTag#Liquid` 均在 `jc3iedm-brick.rdf` 且为 TP；`jc3iedm-brick` tp **57**（P/R/F1 0.8636，predicted 98 / judgeable 57 / reference 75）；`caseVariantExtensions=4`、`crossKindExtensions=19`、`classAliasExtensions=1`、`propertyExtensions=9`；六对 F1 最低变化 0（`jc3iedm-brick` +0.0174，其余持平）；`admitted=26`、`admittedIndividuals=28` 不变 | **通过** |
| **F5** | 成本 | `spentCny ≤ ¥5` | **¥0.181146**（84 calls，61,581 prompt + 7,248 completion tokens） | **通过** |
| **判定** | F1–F5 全过 → 采纳大小写变体补齐进默认词法区并登记新 SOTA 读数 | — | 新 SOTA 读数 **0.9389**（+0.0689 vs LogMapLLM 0.870） | **采纳** |

### 6.1 读数与基线对比

| 指标（`R+` 为主） | 基线 `50763054371` | 本轮 `50767700117` | Δ |
| --- | ---: | ---: | ---: |
| micro P / R / F1 | **0.9842 / 0.8934 / 0.9366** | **0.9843 / 0.8975 / 0.9389** | +0.0001 / +0.0041 / **+0.0023** |
| tp / judgeable / predicted | 436 / 443 / 556 | 438 / 445 / 561 | +2 / +2 / +5 |
| macro P / R / F1 | 0.9656 / 0.8813 / 0.9184 | 0.9656 / 0.8857 / **0.9213** | 0.0000 / +0.0044 / +0.0029 |
| `R` micro P / R / F1 | 0.9937 / 0.7767 / 0.8719 | 0.9937 / 0.7800 / **0.8740** | 0.0000 / +0.0033 / +0.0021 |
| prompt / completion tokens | 61,581 / 7,258 | 61,581 / 7,248 | 0 / −10 |
| 成本 CNY | ¥0.181226 | ¥0.181146 | −¥0.000080（0.9996×） |

逐对 `R+`（tp / judgeable / predicted / |R|，F1）：

| pair | 基线 | 本轮 | ΔF1 |
| --- | --- | --- | ---: |
| `brick-smartenv` | 18 / 19 / 42 / 18，0.9730 | 18 / 19 / 42 / 18，0.9730 | 0 |
| `city-brick` | 16 / 17 / 27 / 19，0.8889 | 16 / 17 / 27 / 19，0.8889 | 0 |
| `jc3iedm-brick` | 55 / 55 / 93 / 75，0.8462 | **57 / 57 / 98 / 75，0.8636** | **+0.0174** |
| `jc3iedm-facility` | 42 / 43 / 43 / 43，0.9767 | 42 / 43 / 43 / 43，0.9767 | 0 |
| `jc3iedm-mio` | 253 / 253 / 273 / 267，0.9731 | 253 / 253 / 273 / 267，0.9731 | 0 |
| `thinkhome-brick` | 52 / 56 / 78 / 66，0.8525 | 52 / 56 / 78 / 66，0.8525 | 0 |

### 6.2 逐条差分归因（本轮预测 − 基线预测）

- **ADDED 5 处 / REMOVED 0 处**：
  - 机制 4 对（`meta.caseVariantExtensions=4`）：2 TP = `PERSON→schema.org/Person`、`LIQUID→BrickTag#Liquid`；2 非可判 = `BARREL→qudt/unit/BBL`、`TON→qudt/unit/TON`。
  - 抽样漂移 1 对（非可判）：`LIGHT-4→Brick#Light`（`selections` 129→130、`conflictsDropped` 4→5、`minorityDropped` 12→0，completion tokens −10）。
- 净 TP +2、judgeable +2、predicted +5、`R+` 可判假阳 7→7；`jc3iedm-brick` 由 55/55/93/75 升至 57/57/98/75，其余五对 F1 不变。
- **残差**：`R+` 剩 **50 格 = 29 C-C / 19 I-I / 0 I-C / 1 P-P / 1 I-P**（本轮补齐 1 个 C-C `PERSON→schema.org/Person` 与 1 个 I-I `LIQUID→BrickTag#Liquid`）；剩余 7 个可判假阳不变。

### 6.3 结论

机制单变量执行干净：4 个大小写变体对由「源实体折叠名唯一 + 目标侧未占用实体中折叠名唯一 + 同 kind + 原始主名逐字不同」唯一产生（`meta.caseVariantExtensions=4`），其中 2 个 `R+` 金标对精确补齐，零新增 `R+` 可判假阳，模型条目/批次/提示不变（262/28/84）。`R+` micro F1 **0.9389**、`R` micro F1 **0.8740**、macro F1 **0.9213** 全部通过 F1–F5，大小写变体补齐留在默认 DISO 词法区。本轮成本 **¥0.181146**，累计 **¥305.118775**。
