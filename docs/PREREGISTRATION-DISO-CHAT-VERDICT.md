# 预登记：DISO Task 1 chat 线逐候选独立裁决（`answer_format=verdicts`）

> 状态：**decided（负结果：F1/F5 通过，F2/F3/F4 未过 → chat 线保持 `choices` 默认，`answer_format=verdicts` 仅留显式研究开关；见 §6）**。
> 处理臂：`ontology-diso.yml`（`complete=on`、`model=deepseek-chat`、`repeat=3`、`batch_size=12`、`budget_cny=5`、`class_context=none`、`answer_format=verdicts`）；cortex 提交 `fb02e2e6`（`answer_format` 工作流输入接到 `tools/diso-complete.mjs --answer-format`）。
> 对照：run `50711306822`（`deepseek-chat`、`choices`、`repeat=3`；`R+` micro P **0.9840** / R **0.8811** / F1 **0.9297**，tp 430 / judgeable 437 / |A| 537 / |R| 488；macro P 0.9656 / R 0.8663 / F1 **0.9087**；`R` 次参考 micro P 0.9957 / R 0.7668 / F1 **0.8664**，tp 467 / judgeable 469 / |R| 609；84 calls、61,581 + 7,246 tokens、¥0.18113；`extraChoice=3`、`conflictsDropped=5`、`minorityDropped=1`、`selections=130`）。
> 关联：`packages/cortex-eval/src/ontology-diso-completion.ts` 的 `verdicts` 分支（`parseDisoCompletion`、`COMPLETION_VERDICT_SYSTEM_PROMPT` / `INDIVIDUAL_COMPLETION_VERDICT_SYSTEM_PROMPT`，提交 `25267530`）、`tools/diso-complete.mjs --answer-format verdicts`、`.github/workflows/ontology-diso.yml` 的 `answer_format` 输入（提交 `fb02e2e6`）。

## 1. 问题（来自当前 0.9297 读数的离线残差）

当前 `R+` 的 58 个漏格里有 7 处属于**同一 `choices` 列表只选了一个、但参考是 many-to-many** 的漏选：

| 例 | 来源 | 候选（两条同标签） | 金标 | 基线选择 |
| --- | --- | --- | --- | --- |
| `Building`（C-C, `ambiguous-label`） | `jc3iedm-brick` | `Brick#Building` / `rec#Building` | 两条 | 只选 `Brick#Building` |
| `PERSON`（C-C, `ambiguous-label`） | `jc3iedm-brick` | `schema.org/Person` / `rec#Person` | 两条 | 只选 `rec#Person` |
| `POINT`（C-C, `ambiguous-label`） | `jc3iedm-brick` | `Brick#Point` / `rec#Point` | 两条 | 只选 `rec#Point` |
| `Shop`（C-C, `ambiguous-label`） | `jc3iedm-mio` | `e_response_buildings#Shop` / `Provider.owl#Shop` | 两条 | 只选前者 |
| `ORGANISATION`（C-C, `token-overlap`） | `jc3iedm-mio` | `foaf#Organization` / `wordnet#Organization` | 两条 | 只选前者 |
| `LIQUID`（I-I, `shared-key`） | `jc3iedm-brick` | `Brick#Liquid` / `BrickTag#Liquid` | 两条 | 只选一个 |
| `AIR`（I-I, `shared-key`） | `jc3iedm-brick` | `Brick#Air` / `BrickTag#Air` | 两条 | 弃权（两条全漏） |

另有反向错误：`thinkhome-brick Space`/`Lobby` 两条同标签候选中模型选了非金标那条，漏掉金标那条。

现用的 `choices` 形状让模型对每个条目只写“最佳字母”，多个同标签对应物在列表内被当作互斥选项比较。§236.298 只把逐候选布尔裁决（`verdicts`：每个候选一个独立布尔，`matches` 里 `verdicts:[true,false]`）在**推理线** `deepseek-reasoner` 上测过（run `50718731981`，`R+` F1 0.9107，负结果）；`deepseek-chat` 上的 `verdicts` 从未实测。竞品 LogMapLLM（EACL 2026，`city-artificial-intelligence/logmap-llm`：`oracle_user_prompt_templates.py` / `oracle_prompt_building.py`）同样把 LLM 当作逐对应二值 Oracle，并在论文与代码中以二元诊断问题、层级上下文与同义词列表为提示主干，与独立逐个候选裁决的形状一致。

## 2. 机制（单变量：只改 `choices` → `verdicts`，全部其他输入不变）

- 提示词换成已提交的 `COMPLETION_VERDICT_SYSTEM_PROMPT` / `INDIVIDUAL_COMPLETION_VERDICT_SYSTEM_PROMPT`：逐候选独立判断、不要求只挑一个、每个候选都有布尔结论；条目、候选顺序、父类/命名空间提示、`class_context=none` 逐字不变。
- 解析器走已提交的 `verdicts` 分支：要求每候选一个布尔、长度/类型校验；`choices` 优先；`null` 弃权；非布尔/长度错按 `badChoice` 计并拒绝该项；`token-overlap`/`token-bag` 的单选契约同样执行（单选列表至多一个 `true`）。
- 准入、合并、多数票（`--repeat 3`，`floor(3/2)+1=2`）、词法区、预算卫士、评分器、工作流其它步骤全部不变。工作流只新增 `answer_format` 显式输入（默认 `auto` 仍解析为 `choices`，默认行为逐字节不变），本次派发传 `verdicts`。

**泛化约束**：`verdicts` 契约只依赖条目/候选结构与规则，不含 IRI、数据集名或参考对；对所有 DISO 对与任意闭集词法邻域成立。

## 3. 离线投影（上限与风险边界）

- 假设 `verdicts` 只是把 `choices` 的“只选一个”改为逐候选独立后**不改变已选对的单条**、且把上表 7 处双金标补齐：`tp +7`（`+2` 来自 AIR 补两条、`+5` 来自其余五条的第二目标；LIQUID 1 条、ORGANISATION 1 条、Building/PERSON/POINT/Shop 各 1 条）→ 437 TP / 437 judgeable / 537 pred → **P 1.0000 / R 0.8955 / F1 0.9449**；若再纠正 Space/Lobby 两个错选（−2 JFP、+2 TP）→ tp 439 / judgeable 437。
- 风险边界：如果逐候选布尔把候选列表里同标签的非金标同样标 `true`（全选），§236.294 离线模拟的“多候选全选”为 +9 TP / +11 JFP（P 437/(437+11)≈0.9754 <0.9800，故必须由 F2/F4 拦住）；如果 `verdicts` 在 chat 线上过度保守（像推理线那样多标 `false`），F1 会下滑并触发回退。两种情形都按 §4 判定，不事后改阈值。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`meta.answerFormat='verdicts'`、`meta.classContext='none'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`propertyExtensions=9`、`meta.dropped` 六项齐全 | 写失败原因与 `meta`；未完成不宣称判定 |
| **F2** | 目标指标（主判据） | `R+` micro **P ≥ 0.9800**、**R ≥ 0.8811**、**F1 ≥ 0.9300**（严格高于基线 0.9297 才采纳） | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照 |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ **0.8664**；`R+` macro F1 ≥ **0.9087** | 写实测读数与逐对变化 |
| **F4** | 无回归与机制可验证 | tp ≥ **430**；`R+` judgeable − tp ≤ **8**；`meta.answerFormat='verdicts'` 且 `unparsed=0`、`failedCalls=0`；9 个属性扩展对仍在；`PERSON` 两对保持；准入计数不变（`admitted=26`、`admittedIndividuals=28`）；六对 `R+` F1 均不得比基线低 **0.02** 以上 | 写逐对差异与归因（模型抽样漂移或 verdicts 形状） |
| **F5** | 成本 | `spentCny ≤ ¥5`（预计 ¥0.18–0.25） | 写实测 token 与成本；超支记 partial |
| **判定** | F1–F5 全过 → 将 chat 线 `auto` 默认解析为 `verdicts` 并登记新 SOTA 读数（强模型保留 `choices`，另立预登记）；F1/F5 过但 F2/F3/F4 任一未过 → 记负结果，保持 `choices` 默认，`answer_format=verdicts` 仅留显式研究开关；F1 或 F5 未过 → 记 partial，不改默认 | — | 只按预登记判定，不事后改阈值 |

## 5. 成本与规模

`complete=on`、`repeat=3`、28 批 → 84 次 `deepseek-chat` 调用；与基线同规模，`verdicts` 回复略长（每候选一个布尔），预计 prompt ≈61.6k tokens、completion ≈8–10k tokens ≈ **¥0.18–0.25**；预算上限 **¥5**。墙钟约 3–5 分钟。正式派发命令：

```bash
gh workflow run ontology-diso.yml --ref master \
  -f complete=on -f model=deepseek-chat -f repeat=3 -f batch_size=12 \
  -f budget_cny=5 -f answer_format=verdicts
```

## 6. 结果（run `50742756641`，`success`，2026-12-21 06:25:16→06:28:02 UTC）

**判定：负结果。** F1 与 F5 通过；F2、F3、F4 未过 → 按预登记判定：chat 线 `auto` 保持解析为 `choices`（默认逐字节不变），`answer_format=verdicts` 仅留显式研究开关；DISO Task 1 发布读数保持 `50711306822` 的 **0.9297**。机制按设计干净执行（`meta.answerFormat='verdicts'`、`unparsed=0`、`badChoice=0`、`truncated=0`），但 chat 线上的逐候选独立布尔并未补齐 §1 的 7 处双金标：**0 处**第二金标被选入，反而 5 处先前选对的金标被整体丢弃（`Building`、`PERSON`、`POINT`、`LIQUID`、`ORGANISATION`），并净失 12 个 TP（得 3 失 15），仅以 1 个新可判假阳（`thinkhome-brick Gas→Brick#Gas`，在 `R` 下为 TP）替换掉被去除的 `Depot__missile_ammunition→ont00000220`。

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`meta.answerFormat='verdicts'`、`meta.classContext='none'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`propertyExtensions=9`；`meta.dropped` 六项齐全 | `success`；官方 `validate_global.py` 6/6 `OK`（32/27/78/41/263/77 cells）、`score_global.py` 6/6 与本地重评一致；`meta` 字段全部符合（`propertyExtensions=9`，`complete=true`）；`dropped` 六项齐全（仅 `extraChoice=8`，其余五项 0）；`conflictsDropped=3`、`minorityDropped=7`、`selections=111` | **通过** |
| **F2** | 目标指标（主判据） | `R+` micro P ≥ 0.9800、R ≥ 0.8811、F1 ≥ 0.9300 | **P 0.9835 / R 0.8566 / F1 0.9157**（tp 418 / judgeable 425 / \|A\| 518） | **未过**（P 过；R 与 F1 未过） |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ 0.8664；`R+` macro F1 ≥ 0.9087 | `R` micro **0.8534**（tp 454 / judgeable 455 / \|A\| 518）；macro **0.8903**（P 0.9661 / R 0.8371） | **未过** |
| **F4** | 无回归与机制可验证 | tp ≥ 430；judgeable − tp ≤ 8；`meta.answerFormat='verdicts'` 且 `unparsed=0`、`failedCalls=0`；9 个属性扩展对仍在；`PERSON` 两对保持；准入计数不变（`admitted=26`、`admittedIndividuals=28`）；六对 `R+` F1 均不得比基线低 0.02 以上 | tp **418**；judgeable − tp **7**；`answerFormat='verdicts'` / `unparsed=0` / `failedCalls=0` 成立；9 个属性扩展对仍在、准入计数不变；`PERSON` 两对丢失（`jc3iedm-brick` 与 `jc3iedm-mio` 共 4 条全无）；`jc3iedm-brick` −0.0712、`brick-smartenv` −0.0286 跌破 −0.02 | **未过** |
| **F5** | 成本 | `spentCny ≤ ¥5` | **¥0.209376**（84 calls，66,840 prompt + 9,462 completion tokens） | **通过** |
| **判定** | F1/F5 过但 F2/F3/F4 任一未过 → 记负结果，保持 `choices` 默认，`verdicts` 仅留显式研究开关 | — | 负结果，默认不变 | **保持 `choices`，读数保持 0.9297** |

### 6.1 读数与基线对比

| 指标（`R+` 为主） | 基线 `50711306822`（`choices`） | 本轮 `50742756641`（`verdicts`） | Δ |
| --- | ---: | ---: | ---: |
| micro P / R / F1 | **0.9840 / 0.8811 / 0.9297** | 0.9835 / 0.8566 / 0.9157 | −0.0005 / −0.0245 / **−0.0140** |
| tp / judgeable / predicted | 430 / 437 / 537 | 418 / 425 / 518 | −12 / −12 / −19 |
| macro P / R / F1 | 0.9656 / 0.8663 / 0.9087 | 0.9661 / 0.8371 / 0.8903 | +0.0005 / −0.0292 / −0.0184 |
| `R` micro P / R / F1 | 0.9957 / 0.7668 / 0.8664 | 0.9978 / 0.7455 / **0.8534** | +0.0021 / −0.0213 / −0.0130 |
| prompt / completion tokens | 61,581 / 7,246 | 66,840 / 9,462 | +8.5% / +30.6% |
| 成本 CNY | ¥0.18113 | ¥0.209376 | +¥0.028246（1.156×） |

逐对 `R+`（tp / judgeable / predicted / |R|，F1）：

| pair | 基线 | 本轮 | ΔF1 |
| --- | --- | --- | ---: |
| `brick-smartenv` | 18 / 19 / 35 / 18，0.9730 | 17 / 18 / 32 / 18，0.9444 | −0.0286 |
| `city-brick` | 16 / 17 / 27 / 19，0.8889 | 16 / 17 / 27 / 19，0.8889 | 0 |
| `jc3iedm-brick` | 50 / 50 / 86 / 75，0.8000 | 43 / 43 / 78 / 75，0.7288 | −0.0712 |
| `jc3iedm-facility` | 41 / 42 / 42 / 43，0.9647 | 41 / 41 / 41 / 43，0.9762 | +0.0115 |
| `jc3iedm-mio` | 253 / 253 / 269 / 267，0.9731 | 250 / 250 / 263 / 267，0.9671 | −0.0060 |
| `thinkhome-brick` | 52 / 56 / 78 / 66，0.8525 | 51 / 56 / 77 / 66，0.8361 | −0.0164 |

### 6.2 逐条差分归因（本轮预测 − 基线预测）

与基线 RDF 逐对差分：**5 处新增、24 处移除**（net −19 predicted，与 537→518 一致）。

- **新增 5 处** = 3 TP（`jc3iedm-mio MINUTE→units.owl#minute`、`thinkhome-brick Water→Brick#Water`、`thinkhome-brick Hail→Brick#Hail`）+ 1 可判假阳（`thinkhome-brick Gas→Brick#Gas`，在 `R` 下为 TP）+ 1 非可判（`thinkhome-brick unitMonth→MO`）。
- **移除 24 处** = 15 TP：
  `brick-smartenv Organization→Organization`；
  `jc3iedm-brick Building→Brick#Building`、`LIQUID→Brick#Liquid`、`LOCATION→Brick#Location`、`ORGANISATION→rec#Organization`、`PERSON→rec#Person`、`POINT→rec#Point`、`Zone_of_fire→Brick#Fire_Zone`；
  `jc3iedm-mio ORGANISATION→foaf#Organization`、`PERSON→contact#Person`、`PERSON→foaf#Person`、`PERSON→wordnet#Person`；
  `thinkhome-brick BuildingOntology#Window→rec#Window`、`Campus→rec#Campus`、`GasSecuritySystem→Brick#Gas_System`；
  1 可判假阳（`jc3iedm-facility Depot__missile_ammunition→ont00000220`）；
  8 非可判：
  `brick-smartenv DateTime→DateTimeDescription`、`Agent→DUL#Agent`；
  `jc3iedm-brick LIGHT-4→Brick#Light`；
  `jc3iedm-mio Power_plant__hydroelectric/nuclear/thermal→e_response_buildings#PowerPlant`（3）；
  `thinkhome-brick AirTemperature→Brick#Air_Temperature_Sensor`、`Zone→Brick#Zone`。
- **7 处双金标逐项**：全部未补齐——`AIR` 仍无预测；`Shop` 仍只选原一条；`Space`/`Lobby` 仍选非金标 `Brick#…`；`Building`/`PERSON`/`POINT`/`LIQUID`/`ORGANISATION` 连原有那一条金标也丢失。
- **行为侧**：`selections` 130→111（−19）、`minorityDropped` 1→7、`conflictsDropped` 5→3、`extraChoice` 3→8；`verdicts` 在单候选/单选规则条目上确实出现更多“多布尔为真”（`extraChoice` 3→8，被解析器单选契约裁掉），但在 `ambiguous-label`/`shared-key` 多候选条目上模型把同标签候选判成互斥并额外压低通过率，未产生第二金标。可判假阳 7 → **7**（去 `Depot__missile_ammunition`、增 `Gas`）。

### 6.3 结论

`verdicts` 的解析与提示在 chat 线上单变量执行干净（`unparsed=0`、`badChoice=0`、`truncated=0`、`answerFormat='verdicts'`、`propertyExtensions=9`），但逐候选独立布尔让 chat 线更保守（selections 111 对 130、净 TP −12、`R` micro 与 macro 同跌、两对跌破 −0.02、`PERSON` 全失），7 处双金标一处未补，F2/F3/F4 全数未过。按预登记判定记负结果，chat 线保持 `choices` 默认、`answer_format=verdicts` 保留为显式研究开关（默认行为本就已是 `choices`，无需代码回退）；发布读数保持 **0.9297**，本轮成本 **¥0.209376**，累计 **¥304.575225**。答案格式路线在 chat 与推理两条模型线上均已关闭；后续 DISO 剩余工作须转向候选生成/契约层或同义词上下文（如 `skos:altLabel`）并另立预登记。
