# 预登记：DISO Task 1 chat 线逐候选独立裁决（`answer_format=verdicts`）

> 状态：**pending**（判据在派发之前写死；读数未出）。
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
