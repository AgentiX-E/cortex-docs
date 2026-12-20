# 预登记：DISO Task 1 本体标签语言优先（`@en` → 无语言 → 其他语言）修复（`R+` F1 ≥0.9050 且 P ≥0.9800）

> 状态：**pending**——派发前登记；判据与预算先于产物固定。
> 处理臂：`ontology-diso.yml` `complete=on`、`model=deepseek-chat`、`budget_cny=5`、`batch_size=12`（与 §236.277 同一调用线）
> 当前对照（已读数，§236.277，run `50559747743`）：`R+` micro P **0.9808** / R **0.8381** / F1 **0.9039**（tp 409 / judgeable 417 / |A| 494 / |R| 488；macro F1 0.8577），公开表 SOTA 读数（+0.0339 vs LogMapLLM 0.870）。
> 缺省词法臂对照（§236.277，零模型）：`R+` micro P 0.9972 / R 0.7172 / F1 **0.8343**（tp 350 / judgeable 351 / |A| 394）。

## 1. 问题（实现缺陷，来自 §236.277 剩余 43 C-C 格的离线审查）

§236.277 的 43 个剩余 C-C 格中 20 个是 `noitem`（连候选清单都没有）。逐格核对发现其中 3 格是**同一个数据管线缺陷**：

- `jc3iedm-mio`：`jc3iedm#Diaphragm ↔ mio#Diaphragm`、`jc3iedm#ROAD ↔ mio#Road`、`jc3iedm#Road ↔ mio#Road`。
- 原因：`tools/oaei-prepare.py` 的 `extract_ontology` 把 `rdfs:label` 的字面值按字符串排序后取第一个（`literal_text` 明确忽略语言标签），而 `mio.owl` 的类同时带 `@es` 与 `@en` 标签：`Diafragma`/`Diaphragm`、`Carretera`/`Road`；字母序 `Diafragma`、`Carretera` 都排在英文之前，于是词法区读到的是西班牙语标签，`jc3iedm` 的英文同名类既不进入词法区、也不进入候选清单。
- 规模（对 7 个 DISO 本体的确定性普查，rdflib 直接读）：`mio.owl` 624 类中 **295 类多标签、158 类英文标签与字母序首选不同**；`smartenv.owl` 161 类中 83 类多标签、**26 类**不同；其余 5 个本体 0 类受影响。
- 共享性：`oaei-prepare.py` 的 `extract_ontology` 同时服务 OAEI Conference 赛道（`ontology-oaei.yml`）。对 Conference 7 个 OntoFarm 本体做同样的确定性普查：**0 个类有多标签、0 个类带语言标签**，因此该修复对 `ra1` 读数零影响。

## 2. 改动（一条通用排序规则，不写 per-pair / per-language 表）

| 位置 | 改动 | 作用 |
| --- | --- | --- |
| `tools/oaei-prepare.py` | 新增 `label_rank(literal)` 与 `preferred_labels(literals)`：`@en`/`@en-*` 排名 0、无语言标签排名 1、其他语言排名 2，同档按文本排序 | 英文标签成为展示标签；`extract_ontology` 的类与属性标签均改用它 |
| `tools/diso-prepare.py` | `extract_individuals` 的标签排序改用 `converter.preferred_labels` | 个体标签同样英文优先（`aliases` 仍减去全部标签集合，语义不变） |
| 测试 | `tools/__tests__/test_oaei_prepare.py` 新增多语言类标签测试（`@es`+`@en`、`@fr`+无语言、`@en-GB`+`@en` 文本序、`@es`+`@de` 文本序）；`test_diso_prepare.py` 新增个体多语言标签测试 | 固定排序语义，防止回退为忽略语言的字母序 |

## 3. 确定性本地核对（零模型调用）

| 项 | §236.277 | 本轮（修复后） | 说明 |
| --- | ---: | ---: | --- |
| 词法臂 `R+` micro P / R / F1 | 0.9972 / 0.7172 / 0.8343 | **0.9972 / 0.7254 / 0.8399** | tp 350→354（+4，0 新可判假阳），judgeable 351→355，predicted 394→398 |
| 逐对词法 `R+` F1（brick-smartenv / city-brick / jc3iedm-mio） | 0.7586 / 0.7097 / 0.9190 | **0.8387 / 0.7500 / 0.9212** | +2 / +1 / +1 TP；其余三对逐字节不变 |
| 词法臂 `R`（次参考）micro F1 | 0.7436 | **0.7487** | tp 361→365 |
| 候选项 / 批数（`--items-only`） | 254 / 27 | **262 / 28** | 英文标签让 `mio`/`smartenv` 上若干同名类进入 `ambiguous-label`（如 `Road`、`Country`、`Network`、`Window`、`Thermostat`）；+1 批 |
| 旧补全产物在新 fixture 上合并（影子投影，非正式读数） | 0.8990（本地复现） | **0.9027（本地复现）** | 新 fixture 的正式读数以本轮 run 为准 |
| OAEI Conference 受影响类 | — | **0 / 7 本体** | `ra1` 读数不变 |

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性 | workflow `success`；工件 6/6 `validate_global.py` 与 `score_global.py` 一致；`complete=true`、`failedCalls=0`、`budgetStopped=0`；本地重评 `rplus`/`rapprox` 与工件逐字段相等 | 记录失败环节；不宣称读数 |
| **F2** | `R+` micro F1（主判据） | **≥ 0.9050**（严格高于 §236.277 的 0.9039） | 写实际读数；若 <0.9039 判回退，若介于 0.9039–0.9050 记「未达阈值但刷新读数」并保留判断 |
| **F3** | `R+` micro P | **≥ 0.9800** | 写 P 与 judgeable、新增/残留可判假阳；不得以 F1 更高掩盖 P 不达标 |
| **F4** | `R+` micro R 与 `R` 次参考 | R ≥ 0.8381（tp ≥ 409）；`R` micro F1 ≥ 0.8321 | 写 tp/R 与 `R` 读数；回退须注明 commit |
| **F5** | 成本 | ≤ ¥5（预计约 ¥0.062，28 calls） | 写 `spentCny`、tokens 与批数 |
| **判定** | F1 ∧ F2 ∧ F3 ∧ F4 全过 → 保留修复并把 0.9050+ 记为新的 SOTA 读数；任一失败 → 回退本轮 Python 改动（保留测试或一并回退，记录理由） | 不允许只按 F1 判定 | 回退需注明 commit |

## 5. 读数与复核方式

1. 派发 `ontology-diso.yml`（`complete=on`，`model=deepseek-chat`，`budget_cny=5`，`batch_size=12`），记录 run id、headSha、tokens 与 `spentCny`。
2. 下载工件 `diso-task1`（`diso-report.json`、`diso-completions.json`）；用本地新构建 `node tools/diso-global.mjs --input cases-en.json --completions <artifact> --emit-rdf ...` 重评，核对 `R+`/`R` micro/macro、逐对计数与官方 `score_global.py` 口径；工件内 6/6 校验一致。
3. 逐项记录：选择构成（类/个体）、剩余缺失格（C-C / I-I / I-C / I-P / P-P）、`R+` 可判假阳清单、`spentCny`；判定 F1–F5 并与 §236.277 逐项对比。
4. 同步更新 `04-execution-tracking-report.md`（§236.286）、功能矩阵 DISO 行、推进计划 §8.1、SOTA 状态注记、成本累计与能力台账（本轮为测量迭代，台账行数不变）。

## 6. 结果（待回写）

派发完成后在此写入判据逐条、读数与结论。
