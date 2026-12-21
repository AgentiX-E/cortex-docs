# 预登记：DISO Task 1 类级 `skos:altLabel` 同义词对扩展

> 状态：**pending**（判据在派发之前写死；读数未出）。
> 处理臂：`ontology-diso.yml`（`complete=on`、`model=deepseek-chat`、`repeat=3`、`batch_size=12`、`budget_cny=5`、`class_context=none`、`answer_format=auto`）；cortex 提交 `11a77a72`（`tools/oaei-prepare.py` `extract_ontology(include_aliases=True)`、`tools/diso-prepare.py` 携带 `classAliases`、`packages/cortex-eval/src/ontology-diso.ts` `extendDisoClassAliasPairs`、`tools/diso-global.mjs` / `tools/diso-complete.mjs` 接线）。
> 对照：run `50711306822`（`deepseek-chat`、`choices`、`repeat=3`；`R+` micro P **0.9840** / R **0.8811** / F1 **0.9297**，tp 430 / judgeable 437 / |A| 537 / |R| 488；macro P 0.9656 / R 0.8663 / F1 **0.9087**；`R` 次参考 micro P 0.9957 / R 0.7668 / F1 **0.8664**，tp 467 / judgeable 469 / |R| 609；84 calls、61,581 + 7,246 tokens、¥0.18113；`extraChoice=3`、`conflictsDropped=5`、`minorityDropped=1`、`selections=130`）。
> 关联：§236.300（同目标收敛回退 `6c10ea3e`）、§236.301（chat 线 `verdicts` 负结果，答案格式路线关闭）；离线清点见 §236.301 与推进计划（facility 类级 `skos:altLabel` 5 类 7 条，仅 `Town_hall → ont00000545` 可达）。

## 1. 问题（来自当前 0.9297 读数的离线残差）

当前 `R+` 的 58 个漏格中，`jc3iedm-facility` 有一格属于**词法区从未看见的同义词证据**：

- 源类 `http://vistology.com/ont/2006/JC3IEDM3.0/JC3IEDM.owl#Town_hall` 的 `rdfs:label` 为 `Town hall`；
- 目标类 `https://www.commoncoreontologies.org/ont00000545` 的 `rdfs:label` 为 `Seat of Local Government`，但其 `skos:altLabel` 为 `City Hall` 与 `Town Hall`；
- 两条参考（`R+` 与 `R`）都包含 `(Town_hall, ont00000545)`，而当前 `diso-prepare.py` 通过 `oaei-prepare.py` 的 `extract_ontology` 只把 `rdfs:label` 放进 `OntologyDocument.classes`，转换器从不读取 `skos:altLabel`，因此核标签提议器（以及候选列表构造器）看不到 `Town Hall`。

离线清点六对本体（Turtle/OWL 全量扫描）：类级 `skos:altLabel` 只存在于 `facility.owl` 的 **5 个类共 7 条**（`ont00000172` `Main Operating Base`、`ont00000545` `City Hall` / `Town Hall`、`ont00000737` `Forward Operating Base`、`ont00001076` `Power Plant`、`ont00001383` `Fire Hall` / `Fire House`）；`city`/`jc3iedm`/`mio`/`smartenv`/`thinkhome` 均 0 条。与 `jc3iedm` 2921 个源类逐一按折叠键（空白折叠+小写）与词元键（camelCase/分隔符切词）比对后，仅 `Town_hall → ont00000545` 一格可达，其余 6 条别名不命中任何源类。`brick.owl` 有 102 个 NamedIndividual 共 204 条 `skos:altLabel`（QUDT 量纲多语言别名），不触及任何残差格，且 individuals 转换器只读取短 `rdfs:comment` 别名，与本机制无关。

竞品对照：LogMapLLM（EACL 2026《Large Language Models as Oracles for Ontology Alignment》，`city-artificial-intelligence/logmap-llm`）把 `skos:altLabel` 同义词与直接/两级父类一起放进逐对应 Oracle 提示（`oracle_prompt_building.py`）。cortex 的强项是确定性词法区；把同一份公开 RDF 里的标准同义词证据接入词法区，不增加模型调用，也不改模型提示。

## 2. 机制（单变量：只扩展确定性词法区的类同义词证据）

- **转换器**（`tools/oaei-prepare.py`）：`extract_ontology(..., include_aliases=False)` 新增可选参数；为 `True` 时对每个声明的 `owl:Class` 读取 `skos:altLabel` 字面量（去空白、去重、排序、跳过空值与等于首选 label 的值），非空时写入顶层 `classAliases` 映射（`{classIRI: [alias...]}`）。默认 `False`，Conference 轨 fixture 逐字节不变。
- **DISO 准备**（`tools/diso-prepare.py`）：`build` 以 `include_aliases=True` 调用；`facility` fixture 携带 5 个类的 7 条别名，其余 6 个本体不产生 `classAliases` 键；`document.classes`、`individuals`、`propertyMeta`、`disjointness` 不变。
- **DISO 扩展**（`packages/cortex-eval/src/ontology-diso.ts`）：新增 `extendDisoClassAliasPairs(source, target, matched)`：
  1. 每个类的匹配名集合 = 首选 label（缺省时回退 IRI local name）+ 它的全部 `skos:altLabel`，并记录每个名字是否为 alias；空值、非字符串、重复名被跳过。
  2. 折叠键层（`\\s+` 折叠、trim、lowercase）先行，词元键层（camelCase/数字边界/分隔符切词、lowercase、单词序保留）其次，均与核标签提议器同一规范化规则。
  3. 一个键在源侧必须只落在**一个**未用类上、在目标侧也只落在**一个**未用类上；共享名至少在一侧是 alias；跳过自对应；全层内若某源类或目标类经不同键触达多于一个对象则**整层拒绝**（mutual uniqueness，不猜）。
  4. 折叠层已消耗的端点不在词元层复用；输出按 `(source, target)` 规范排序。该函数不含任何 IRI、数据集名或参考对常量，适用于任意带 `skos:altLabel` 的本体对。
- **词法汇总**（`tools/diso-global.mjs`）：在类/属性/个体词法区之后、属性扩展之前调用该函数，把结果并入 `lexicalPairs`；`meta.classAliasExtensions` 记录新增对数（0 时省略键，保持无别名的 fixture 元数据不变）。
- **候选构造与冲突过滤**（`tools/diso-complete.mjs`）：把 alias 对并入 `classMatched` 后再构造闭集条目与过滤模型选择，使模型不会重复回答已被词法证据确定的源类，且其选择不能覆盖词法对。对真实数据，`Town_hall` 本就没有候选条目、`ont00000545` 也不出现在任何候选列表中，因此条目、批次、提示逐字节不变（`items=262`、`batches=28`、`admitted=26`、`admittedIndividuals=28`）。
- **不变项**：模型提示词与答案契约（`choices`）、`class_context=none`、候选列表、确定性准入、合并/冲突规则、多数票（`repeat=3`）、预算卫士、工作流其他步骤均不变。单变量差异仅为词法区新增 1 对 `Town_hall → ont00000545`。

**泛化约束**：只读取标准 SKOS `skos:altLabel` 与核的折叠/词元规范化；不写入任何本体/类名/参考对白名单；任意 DISO 对与任意 OWL/SKOS 本体对成立。

## 3. 离线投影（上限与风险边界）

用基线 `50711306822` 的归档 `diso-completions.json` 与新词法区重放（`diso-global.mjs --completions`，0 模型调用）：

- `meta = {"arm":"lexical+completion","classAliasExtensions":1,"propertyExtensions":9,"completions":{"added":130,"dropped":0}}`。
- `R+` micro **P 0.9840 / R 0.8832 / F1 0.9309**（tp 431 / judgeable 438 / |A| 538 / |R| 488；基线 430 / 437 / 537 / 488，P 0.9840 / R 0.8811 / F1 0.9297，**+0.0012**）。
- `R+` macro P 0.9656 / R 0.8702 / F1 **0.9107**（基线 0.9656 / 0.8663 / 0.9087）。
- `R` 次参考 micro P 0.9957 / R 0.7685 / F1 **0.8675**（tp 468 / judgeable 470 / |A| 538；基线 467 / 469 / 537，F1 0.8664）；macro P 0.9895 / R 0.7008 / F1 0.8040（基线 0.9894 / 0.6969 / 0.8020）。
- 逐对：`jc3iedm-facility` 42/43/43/43 → P/R/F1 **0.9767**（基線 41/42/42/43，F1 0.9647，**+0.0120**）；其余五对 tp/judgeable/predicted/F1 与基线完全相同（Δ0）。
- 官方 `validate_global.py` 6/6 OK（35/27/86/43/269/78 cells）；`score_global.py` 逐对与本地报告字段一致（差异 0）。
- **风险边界**：`repeat=3` 抽样在历史重复 run 上曾漂移 ±1 TP（如 run `50736644184` 对基线丢 1 TP）。本机制固定增加 1 个 TP 且不产生新可判假阳（唯一新增对是参考真阳性），但若抽样漂移抵消增量，`tp` 会回到 430、F1 回到 0.9297；若漂移产生新假阳，P 可能跌破 0.9800。故 F2/F4 要求实测 `tp ≥ 431`、`F1 ≥ 0.9300` 且 `P ≥ 0.9800`，由判据而非事后解释裁决。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`meta.answerFormat='choices'`、`meta.classContext='none'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`failedCalls=0`、`budgetStopped=0`、`unparsed=0`、`propertyExtensions=9`、`classAliasExtensions=1`；`meta.dropped` 六项齐全 | 写失败原因与 `meta`；未完成不宣称判定 |
| **F2** | 目标指标（主判据） | `R+` micro **P ≥ 0.9800**、**R ≥ 0.8811**、**F1 ≥ 0.9300**（严格高于基线 0.9297 才采纳） | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照 |
| **F3** | 次参考与宏平均不回落 | `R` micro F1 ≥ **0.8664**；`R+` macro F1 ≥ **0.9087** | 写实测读数与逐对变化 |
| **F4** | 无回归与机制可验证 | tp ≥ **431**；`R+` judgeable − tp ≤ **8**；预测 RDF 中 `(Town_hall, ont00000545)` 存在且计为 TP；`jc3iedm-facility` tp ≥ **42**；`meta.classAliasExtensions=1` 且 `propertyExtensions=9`；六对 `R+` F1 均不得比基线低 **0.02** 以上；准入计数不变（`admitted=26`、`admittedIndividuals=28`） | 写逐对差异与归因（机制 vs 抽样漂移） |
| **F5** | 成本 | `spentCny ≤ ¥5`（条目/批次与基线相同，预计 ¥0.18–0.25） | 写实测 token 与成本；超支记 partial |
| **判定** | F1–F5 全过 → 采纳类级 `skos:altLabel` 扩展进默认词法区并登记新 SOTA 读数；F1/F5 过但 F2/F3/F4 任一未过 → 记负结果、不改默认发布读数（0.9297），另立复测预登记；F1 或 F5 未过 → 记 partial，不改默认 | — | 只按预登记判定，不事后改阈值 |

## 5. 成本与规模

`complete=on`、`repeat=3`、28 批（条目与基线逐字节相同）→ 84 次 `deepseek-chat` 调用；与基线同规模，预计 prompt ≈61.6k tokens、completion ≈7.2k tokens ≈ **¥0.18–0.25**；预算上限 **¥5**；墙钟约 3–5 分钟。正式派发命令：

```bash
gh workflow run ontology-diso.yml --ref master \
  -f complete=on -f model=deepseek-chat -f repeat=3 -f batch_size=12 \
  -f budget_cny=5 -f class_context=none -f answer_format=auto
```
