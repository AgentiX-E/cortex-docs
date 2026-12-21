# 预登记：DISO Task 1 类定义上下文（`--class-context definition`）在注册臂上的读数

> 状态：**decided（负结果：F1/F5 通过，F2/F3/F4 未过 → 默认保持 `--class-context none`，`definition` 仅留显式研究开关；release 读数保持 0.9297）**。读数来自 run `50730565575`（`R+` micro P **0.9683** / R **0.8770** / F1 **0.9204**，tp 428 / judgeable 442 / |A| 551；macro F1 **0.8919**；`R` micro F1 **0.8781**；84 calls、74,142+7,394 tokens、¥0.207436）。
> 处理臂：`ontology-diso.yml`（`complete=on`、`model=deepseek-chat`、`budget_cny=5`、`batch_size=12`、`repeat=3`、`class_context=definition`）；cortex 提交 `f5fcd64d`（远端 `deda1589788f63d4c0456b47e5e41b655ffb6663`）。
> 对照：run `50711306822`（`deepseek-chat`、`choices`、`repeat=3`、`class_context` 缺席 = `none`；`R+` micro P **0.9840** / R **0.8811** / F1 **0.9297**，tp 430 / judgeable 437 / |A| 537 / |R| 488；macro F1 **0.9087**；`R` micro F1 **0.8664**；84 calls、61,581 + 7,246 tokens、¥0.18113）。
> 关联：`packages/cortex-eval/src/ontology-diso-completion.ts`（`describeClass`、`buildDisoCompletionPrompt(..., classContext)`、`normalizeNote`/`boundNote`）、`packages/cortex-core/src/ontology/projection.ts`（`OntologyClass.note`）、`tools/oaei-prepare.py`（`extract_ontology(..., include_notes=...)`）、`tools/diso-prepare.py`、`tools/diso-complete.mjs`（`--class-context`）、`.github/workflows/ontology-diso.yml`（`class_context`）。

## 1. 问题

当前类补全提示只给模型看三样东西：标签、命名空间提示、直接父类。DISO 的原始本体里其实有大量 `skos:definition` 与 `rdfs:comment`，而转换器把它们丢掉了——`extract_ontology` 只保留 `id`/`label`/`subClassOf`，只有个体侧把 ≤80 字符的短注释读成了 `alias`。

离线统计（`/tmp/diso-data/items.json` 与十份原始 OWL）：

- 126 个类补全条目中 **105 个（83.3%）** 的源类或至少一个候选类带有定义/注释；
- 当前歧义与单候选桶涉及的 203 个类中 **135 个（66.5%）** 有定义；
- 注释长度中位数 78 字符、p90 240 字符。

`R+` 上剩余的 58 个漏检里，**25 个是候选清单已经含金标**（13 个类、12 个个体）而模型没有选或选错；其中 9 个是 `ambiguous-label` 同名候选、5 个是单候选 `token-overlap` 弃权。同名候选之间唯一可用的语义证据就是定义文本。文献侧，LogMapLLM（EACL 2026，arXiv:2508.08500）的 oracle 模板同样把定义/别名/父类一起放进提示；cortex 的个体提示早就有 `alias`，类提示一直没有这一通道。

## 2. 机制（单变量：类提示多打印一段有界定义）

- **抽取**：`oaei-prepare.py` 的 `extract_ontology(data_dir, name, *, include_notes=False)` 在 `include_notes=True` 时优先取 `skos:definition`、缺省回退 `rdfs:comment`，英文优先（复用 `label_rank`），空白折叠，写入类条目 `note`；默认 `False` 时 Conference 轨道与既有形状逐字节不变。`diso-prepare.py` 传入 `include_notes=True`。
- **模型文档**：`OntologyClass` 增加可选 `note?: string`（纯展示字段，`compileOntology` 不为它发 quad，文档指纹不变）。
- **候选/提示**：`buildDisoCompletionItems` 把源类与候选类的 `note` 带进条目（空白折叠、空串视为缺席）；`buildDisoCompletionPrompt(pairId, items, format, classContext)` 在 `classContext === 'definition'` 时在每个类名后追加 `(definition: …)`，定义截断到 **200 个码点**（超出以 `…` 结尾）；默认 `'none'` 输出与基线逐字节相同。
- **工具与工作流**：`diso-complete.mjs` 增加 `--class-context none|definition`（默认 `none`），`meta.classContext` 记录取值，工作流增加 `class_context` 输入并传入；条目、候选顺序、解析器、确定性准入、多数票、合并与预算守卫不变。

**为什么是单变量**：提示里只多了一段定义文本；看不到定义的条目（`note` 缺席）在 `definition` 下也与 `none` 逐字节相同。若 F1/F5 过、F2/F3 不过，按预登记保留 `none` 默认并记负结果。

## 3. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`meta.classContext='definition'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`propertyExtensions=9`；`meta.dropped` 六项齐全 | 写失败原因与 `meta`；未完成不宣称判定 |
| **F2** | 目标指标（主判据） | `R+` micro **P ≥ 0.9800**、**R ≥ 0.8811**、**F1 ≥ 0.9300**（严格高于基线 0.9297 才采纳） | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照；F2 未过即按判定行处理 |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ **0.8664**；`R+` macro F1 ≥ **0.9087** | 写实测读数与逐对变化 |
| **F4** | 无回归与机制可验证 | tp ≥ **430**；`R+` judgeable − tp ≤ **7**；9 个属性扩展对仍在预测中；`PERSON` 两对保持；确定性准入计数不变（`admitted=26`、`admittedIndividuals=28`）；六对 `R+` F1 均不得比基线低 **0.02** 以上 | 写逐对差异与归因（模型抽样漂移或定义上下文） |
| **F5** | 成本 | `spentCny ≤ ¥5` | 写实测 token 与成本；超支记 partial |
| **判定** | F1–F5 全过 → `definition` 升为类提示默认并登记新 `R+` micro F1 读数；F1/F5 过但 F2/F3 任一未过 → 记负结果，默认保持 `none`，写逐条翻转归因；F1 或 F5 未过 → 记 partial，不改默认 | — | 只按预登记判定，不事后改阈值 |

## 4. 三个可否证的预测（写在派发之前）

> **P1**：若定义通道真的起作用，逐对净变化应集中在带 `note` 的条目上；若带定义与不带定义的条目翻转幅度相同，则收益与定义无关，按 F2 失败关闭这一族。

> **P2**：最可能的净增来自单候选 `token-overlap` 弃权（`Control_zone→AccessControlZone`、`NetworkSecurityPolicyCode→NetworkSecurityPolicy`、`DeviceStatusProfile→DeviceStatus`）；同名多候选条目（`Space`/`Building`/`Lobby`/`Point` 等）是双向的——定义可能把模型推向金标，也可能把本来对的推走。

> **P3**：前缀成本涨幅应低于 2 倍（预计 ¥0.25–0.50）：每类定义截断到 200 码点，126 个类条目按约 2.5 行/条计只增加约 1–3 万 prompt tokens。

## 5. 成本与规模

`complete=on`、`repeat=3`、`--class-context definition`、28 批 → 84 次 `deepseek-chat` 调用；基线 61,581 prompt + 7,246 completion tokens（¥0.18113），加上定义文本预计仍 **< ¥0.6**；预算上限 **¥5**。墙钟约 3–6 分钟。正式派发命令（提交 `f5fcd64d` / 远端 `deda1589788f63d4c0456b47e5e41b655ffb6663`）：

```bash
gh workflow run ontology-diso.yml --ref deda1589788f63d4c0456b47e5e41b655ffb6663 \
  -f complete=on -f model=deepseek-chat -f repeat=3 -f batch_size=12 \
  -f budget_cny=5 -f class_context=definition
```

## 6. 结果（run `50730565575`，`success`，2026-12-21 04:47:42→04:49:51 UTC）

**判定：负结果。** F1 与 F5 通过；F2、F3、F4 未过 → 默认保持 `--class-context none`，`definition` 仅留显式研究开关（提交 `f5fcd64d` 本即 opt-in，无需回退）；DISO Task 1 发布读数保持 `50711306822` 的 **0.9297**。

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`meta.classContext='definition'`、`meta.answerFormat='choices'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`propertyExtensions=9`；`meta.dropped` 六项齐全 | `success`；官方 `validate_global.py` 6/6 `OK`（40/30/85/269/85/42 cells）、`score_global.py` 6/6 与本地重评逐字段相等；`meta` 字段全部符合；`dropped` 六项齐全（`extraChoice=6`，其余 0）、`conflictsDropped=5`、`minorityDropped=0`、`selections=144` | **通过** |
| **F2** | 目标指标（主判据） | `R+` micro P ≥ 0.9800、R ≥ 0.8811、F1 ≥ 0.9300 | **P 0.9683 / R 0.8770 / F1 0.9204**（tp 428 / judgeable 442 / \|A\| 551） | **未过** |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ 0.8664；`R+` macro F1 ≥ 0.9087 | `R` micro **0.8781**（tp 479 / judgeable 482）；macro **0.8919**（P 0.9336 / R 0.8653） | **未过**（macro 跌破） |
| **F4** | 无回归与机制可验证 | tp ≥ 430；judgeable − tp ≤ 7；9 个属性扩展对仍在；`PERSON` 两对保持；准入计数不变（`admitted=26`、`admittedIndividuals=28`）；六对 F1 不低于基线 −0.02 | tp **428**；judgeable − tp **14**；9 个属性扩展对仍在、准入计数不变；`PERSON` 两对丢失（只剩 `foaf#Person`）；`brick-smartenv` −0.0499、`city-brick` −0.0240 跌破 −0.02 | **未过** |
| **F5** | 成本 | `spentCny ≤ ¥5` | **¥0.207436**（84 calls，74,142 prompt + 7,394 completion tokens） | **通过** |
| **判定** | 全过 → `definition` 升为类提示默认；F1/F5 过但 F2/F3 任一未过 → 记负结果，默认保持 `none`，写逐条翻转归因 | — | 负结果 | **默认保持 `none`，读数保持 0.9297** |

### 6.1 读数与基线对比

| 指标（`R+` 为主） | 基线 `50711306822`（`none`） | 本轮 `50730565575`（`definition`） | Δ |
| --- | ---: | ---: | ---: |
| micro P / R / F1 | **0.9840 / 0.8811 / 0.9297** | 0.9683 / 0.8770 / 0.9204 | −0.0157 / −0.0041 / **−0.0093** |
| tp / judgeable / predicted | 430 / 437 / 537 | 428 / 442 / 551 | −2 / +5 / +14 |
| macro P / R / F1 | 0.9656 / 0.8663 / 0.9087 | 0.9336 / 0.8653 / 0.8919 | −0.0319 / −0.0010 / **−0.0168** |
| `R` micro P / R / F1 | 0.9957 / 0.7668 / 0.8664 | 0.9938 / 0.7865 / **0.8781** | −0.0019 / +0.0197 / +0.0117 |
| prompt / completion tokens | 61,581 / 7,246 | 74,142 / 7,394 | +20.4% / +2.0% |
| 成本 CNY | ¥0.18113 | ¥0.207436 | +¥0.026306（1.145×） |

逐对 `R+`（tp / judgeable / predicted / |R|，F1）：

| pair | 基线 | `definition` | ΔF1 |
| --- | --- | --- | ---: |
| `brick-smartenv` | 18 / 19 / 35 / 18，0.9730 | 18 / 21 / 40 / 18，0.9231 | −0.0499 |
| `city-brick` | 16 / 17 / 27 / 19，0.8889 | 16 / 18 / 30 / 19，0.8649 | −0.0240 |
| `jc3iedm-brick` | 50 / 50 / 86 / 75，0.8000 | 49 / 49 / 85 / 75，0.7903 | −0.0097 |
| `jc3iedm-facility` | 41 / 42 / 42 / 43，0.9647 | 41 / 42 / 42 / 43，0.9647 | 0 |
| `jc3iedm-mio` | 253 / 253 / 269 / 267，0.9731 | 251 / 252 / 269 / 267，0.9672 | −0.0058 |
| `thinkhome-brick` | 52 / 56 / 78 / 66，0.8525 | 53 / 60 / 85 / 66，0.8413 | −0.0112 |

### 6.2 逐条翻转归因（`definition` 预测 − 基线预测）

预测差集：**新增 20 对 = +2 TP / +7 可判假阳 / +11 非可判；移除 6 对 = −4 TP / −2 非可判**。净：TP 430→428（−2）、可判假阳 7→14（+7）、非可判 +9、predicted 537→551（+14）。

- **+2 TP**（`thinkhome-brick` 同名多候选各新增一个第二选择）：`Space→rec#Space`、`Lobby→rec#Lobby`。
- **−4 TP**（4 个条目全部弃掉原正确单选择或收缩多选）：`jc3iedm-brick Zone_of_fire→Brick#Fire_Zone`、`jc3iedm-mio PERSON→contact#Person`、`jc3iedm-mio PERSON→wordnet#Person`、`thinkhome-brick GasSecuritySystem→Brick#Gas_System`。
- **+7 可判假阳**：`brick-smartenv Sensor→sosa#Sensor`、`Organization→dul#Organization`；`city-brick Space→Brick#Space`；`jc3iedm-mio LIGHT→Lighting`；`thinkhome-brick Point→rec#Point`、`Campus→rec#Campus`、`Door→rec#Door`。
- **+11 非可判**：`brick-smartenv Object→smartenv#Object`、`Agent→DUL#Agent`、`Agent→foaf#Agent`；`city-brick Day_of_week→Brick#DaysOfWeek` 与另一 `Space→Brick#Space`；`jc3iedm-mio Providing_security_services→SecurityServices`；`thinkhome-brick` 两个 `Building` 源各 `→rec#Building`、`WindSpeed→Brick#Wind_Speed_Sensor`、`Zone→rec#Zone`、`Room→rec#Room`。
- **−2 非可判**：`thinkhome-brick AirTemperature→Brick#Air_Temperature_Sensor`、`SpeedUpCommand→Brick#Speed_Command`。
- **选择侧**：`selections` 130→144（+14）、`extraChoice` 3→6、`minorityDropped` 1→0。变化涉及 24 个类条目，其中 22 个带定义、2 个不带（`AirTemperature`、`Door`）；105 个带定义条目翻转率 21.0%（22/105），21 个不带定义条目 9.5%（2/21）。方向确与定义文本相关，但方向是**对同名候选多选**：`Space`/`Lobby`/`Point`/`Campus`/`Door` 在保留原 `Brick#…` 的同时新增 `rec#…` 选择，`PERSON` 从三选一收缩为只保留 `foaf#Person`，`Zone_of_fire`/`GasSecuritySystem` 变为弃权。三个单候选 `token-overlap` 弃权目标（`Control_zone→AccessControlZone`、`NetworkSecurityPolicyCode→NetworkSecurityPolicy`、`DeviceStatusProfile→DeviceStatus`）一个都没有被解开。

### 6.3 三个预测的事后核对

- **P1（收益集中在带定义条目）——证伪**：翻转确实 22/24 落在带定义条目（带定义翻转率 21.0% vs 不带定义 9.5%），但带定义条目净 TP **−2**（+2/−4），7 个新增可判假阳全部来自带定义条目，方向是净损失而非收益。
- **P2（单候选 `token-overlap` 弃权的净增 + 同名多候选双向）——证伪**：三个单候选目标无一被解开；同名多候选双向确实发生，但净 −2 TP / +7 可判假阳（`brick-smartenv` +2、`city-brick` +1、`jc3iedm-mio` +1、`thinkhome-brick` +3）。
- **P3（成本涨幅 <2 倍）——成立**：1.145×（+¥0.026306），prompt tokens +20.4%、completion +2.0%，略低于预估区间下限 ¥0.25。

