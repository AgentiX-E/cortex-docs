# 预登记：DISO Task 1 个体→类跨越类型（I-C）候选补全通道（`R+` F1 ≥0.9040 且 P ≥0.9800）

> 状态：**decided（未通过，已按预登记回退）**——§6 记录 Runner run `50563624333` 的读数与 F1–F5 逐条判定：F1 `R+` micro F1 **0.9002 < 0.9040 未过**、F2 P **0.9807 ≥ 0.9800 过**、F3 R **0.8320（tp 406）< 0.8381 未过**、F4 词法臂 0.8343 与 262/29/8 清单过、F5 complete/成本过；成本 ¥0.060974（预算 25）。I-C 通道及合并放宽已回退（cortex 回退提交 `2c76918c`）。
> 处理臂：`ontology-diso.yml` `complete=on`、`model=deepseek-chat`、`budget_cny=25`、`batch_size=12`（在 §236.277 同一调用线上新增第三组 I-C 项）
> 当前对照（已读数，§236.277，run `50559747743`，headSha `4788afd3`）：`R+` micro P **0.9808** / R **0.8381** / F1 **0.9039**（tp 409 / judgeable 417 / |A| 494 / |R| 488；macro F1 0.8577），公开表 SOTA 读数（+0.0339 vs LogMapLLM 0.870）。
> 预登记基线代码：cortex 本轮 I-C 通道改动（`ontology-diso-completion.ts` 候选构建/提示、`tools/diso-complete.mjs` 第三组与合并、`tools/diso-global.mjs` 合并规则）。

## 1. 问题（§236.277 剩余 79 格中的 5 个 I-C）

§236.277 结束后剩余 79 个未命中金标格按 kind 分为 43 C-C / 27 I-I / **5 I-C** / 1 I-P / 3 P-P。I-C 格全部位于 `jc3iedm-brick`，是一类**跨实体类型**的参考边：源侧把概念保留为无 `rdf:type` 的个体（JC3IEDM 全大写代码），目标侧把它建模为类（brick 同名类），且同一源个体往往也同时匹配目标侧同名个体（many-to-many 跨 kind）：

| 源个体（无 type） | 目标类候选（父类） | `R+` 金标 |
| --- | --- | --- |
| `COIL` | `Coil`（`Heat_Exchanger`） | 是 |
| `REGION` | `Region`（`Location`）、`Region`（`Space`） | **两条都是**（两候选均须选） |
| `SAFE` | `Safe`（`Furniture`） | 是 |
| `SLAB` | `Slab`（`BuildingElement`） | 是 |

现有类通道只列源类，个体通道只列源个体→目标个体，因此这 5 条边既不可能被词法臂也不可能被前两组补全覆盖。可回收方式是**确定性闭集**：无 `rdf:type` 且折叠名（大小写折叠、非字母数字剥除）等于某个**未被类通道匹配**的目标类名的源个体，列出该同名目标类候选（含父类上下文），由模型判断是否确为同一概念；同名巧合的非金项（`PAU→PAU`、`WING→Wing×2`、`BLOCK→Block`、`ROLE→Role`）必须被模型拒绝。

## 2. 改动（通用候选构建与合并规则，不写 per-pair 表）

1. **`ontology-diso-completion.ts` 新增导出** `buildDisoIndividualClassCompletionItems` / `buildDisoIndividualClassCompletionPrompt`（及类型 `DisoIndividualClassCandidate`、`DisoIndividualClassItem`、`DisoClassEntry`、`DisoIndividualClassCompletionOptions`）：
   - 源侧：跳过非对象、无字符串 id、空 id、**已有任意 `rdf:type`** 的个体（带类型即类的实例，不是概念本身）、折叠名为空的个体；
   - 目标侧：只列目标类（同名折叠），跳过已匹配目标类（`matchedTargets`）、同 id 自身、空折叠名；按 id 去重并按码点排序，候选上限默认 10（`1..26` 整数校验，越界 `RangeError`）；
   - 每项字段：`{kind:'individual-class', source, label, aliases, rule:'exact-label', candidates:[{id, label, parents}]}`，项按 `source` 码点排序；提示携带源个体 label/aliases 与目标类 label/parents，并说明同名可能仅巧合、请选择所有同概念类、不得选未列候选。
2. **`tools/diso-complete.mjs`**：每对额外构建第三组 `individualClassItems`（`sourceIndividuals`、`target.document.classes`、`classMatched.targets`）；模型循环增加第三组，任一预算/失败守卫与既有组一致；`--items-only` 输出新增 `individualClassItems` 键并计入 `items`/`batches`；组内选择带 `crossKind` 标记，合并时**仅对 I-C 选择放宽源冲突**（源个体已匹配目标个体仍允许并列映射到未匹配目标类；目标冲突与 exact repeat 仍拒绝）。
3. **`tools/diso-global.mjs`**：`--completions` 合并按同一语义放宽——当 completion 源属于词法个体匹配的源集合（`individualProposal` sources）且目标未被匹配时，接受其复用该源；已匹配目标与 exact repeat 仍拒绝，非个体源冲突仍拒绝。
4. **不改**词法提案（`proposeAlignments` / `proposePropertyAlignments` / `proposeIndividuals`）、不改类/个体两组候选与既有合并行为（对不含 `crossKind` 的选择逐字节等价）。

## 3. 确定性本地核对（零模型调用）

| 项 | §236.277 | 本轮 | 说明 |
| --- | ---: | ---: | --- |
| 类候选项 | 124 | **124** | 未改 |
| 个体候选项 | 130 | **130** | 未改 |
| I-C 候选项 | 0 | **8** | `jc3iedm-brick` 6（`COIL`/`PAU`/`REGION`/`SAFE`/`SLAB`/`WING`）+ `jc3iedm-mio` 2（`BLOCK`/`ROLE`），其余 4 对 0 |
| 总项 / 批数 | 254 / 27 | **262 / 29** | 新增 2 批（`jc3iedm-brick` 6 项 1 批、`jc3iedm-mio` 2 项 1 批） |
| I-C 候选覆盖的金标边 | 0 | **5 / 5** | `COIL→Coil`、`REGION→Region×2`、`SAFE→Safe`、`SLAB→Slab`，全部在闭集内 |
| 同名非金项（须拒绝） | — | **4 项**（6 候选） | `PAU→PAU`、`WING→Wing×2`、`BLOCK→Block`、`ROLE→Role` |
| 词法臂（`complete=off`） | 0.8343 | **0.8343** | 未改词法提案，逐字节不变 |
| 离线投影（§236.277 的 100 选择 + 理想 I-C 5 条金标） | P 0.9808 / R 0.8381 / F1 0.9039 | **P 0.9810 / R 0.8484 / F1 0.9099**（tp 414 / judgeable 422 / predicted 499；macro F1 0.8666；`R` rapprox F1 0.8376） | 影子投影；新批次构成变化与模型对 4 个非金项的拒绝程度以本轮 run 为准 |

闭集覆盖：I-C 5 个金标格全部有候选且均在模型闭集里；未触碰其余 74 格（C-C / I-I / I-P / P-P）。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | `R+` micro F1（六对合并，官方口径） | **≥ 0.9040**（严格高于 §236.277 的 0.9039） | 记录实际读数；若 >0.9039 写未达阈值但刷新读数，否则写「无提升」 |
| **F2** | `R+` micro P | **≥ 0.9800**（不因跨 kind 选择引入可判假阳） | 写 P 与 judgeable 计数、I-C 可判假阳清单；不得以 F1 更高掩盖 P 不达标 |
| **F3** | `R+` micro R | **≥ 0.8381**（tp ≥ 409，不丢既有真阳） | 写 tp/R 与 I-C TP 命中数 k（5 个金标边）；若 tp 下降须说明是批次变动还是合并规则错误 |
| **F4** | 缺省词法臂与候选清单 | 词法臂逐字节 0.8343；`--items-only` 精确为 262 项 / 29 批 / 类 124 + 个体 130 + I-C 8（其中 `jc3iedm-brick` 6、`jc3iedm-mio` 2） | 说明确定性路径被改变 |
| **F5** | 运行完整性与成本 | `complete=true`、`failedCalls=0`、`budgetStopped=0`；`spentCny` ≤ **¥25**（预计约 29 calls / ≤¥0.07） | 写 `budgetStopped>0` 或失败原因；未完成读数不宣称达标 |
| **判定** | F1 且 F2 且 F3 且 F4 且 F5 全过 → 保留 I-C 通道并记为默认；任一失败 → 回退本轮 cortex 代码改动（I-C 候选/提示、第三组、合并放宽及对应测试）并在台账记负结果 | 不允许只按 F1 判定 | 回退需注明 commit |

## 5. 读数与复核方式

1. 派发 `ontology-diso.yml`（`complete=on`、`model=deepseek-chat`、`budget_cny=25`、`batch_size=12`），记录 run id、headSha、tokens、`spentCny` 与 29 批构成。
2. 下载工件 `diso-task1`（`diso-report.json`、`diso-completions.json`、`diso-completions.json.meta`）；用本地新构建 `node tools/diso-global.mjs --input cases.json --completions <artifact> --emit-rdf ...` 重评，核对 `R+`/`R` micro/macro、逐对计数与官方 `score_global.py` 口径；工件内 6/6 `validate_global.py` 一致。
3. 逐项记录：I-C 8 项的选择（4 个有金项 5 候选应选、4 个非金项应拒）、`added`/`dropped`、I-C TP/FP 与可判假阳、跨 kind 源复用 accepted 数；判定 F1–F5 并与 §236.277 逐项对比。
4. 同步更新 `04-execution-tracking-report.md`（§236.278）、功能矩阵 DISO 行、推进计划 §8.1、SOTA 状态注记、`cortex/docs/ONTOLOGY-KERNEL.md` 与成本累计。

## 6. 结果（decided，run `50563624333`，headSha `7ae5cca1`；未通过，已回退）

**判定先行**：**F1 与 F3 未过，已按预登记回退**——`R+` micro F1 **0.9002**（< 0.9040；较 §236.277 的 0.9039 **−0.0037**）、R **0.8320**（tp 406 < 409；< 0.8381）、P **0.9807**（≥ 0.9800 过）。I-C 通道本身命中 1 条真阳（`COIL→Coil`）并选 1 条非金非可判（`PAU→PAU`）；但同一批类/个体项在重放中丢掉 4 条真阳（`jc3iedm-mio` 的 `PERSON→Person`/`PERSON→wordnet Person`，`thinkhome-brick` 的 `Window→Window`/`Door→Door`）与 3 条非金选择（`Power_plant` 三父类兄弟），净 tp −3。预登记不允许只按机制局部收益判定，也不允许事后挑批；本轮代码改动（候选/提示、第三组、合并放宽、对应测试与导出普查基线）已全部回退（cortex 提交 `2c76918c`，回退后本地树与 §236.277 提交逐字节一致；受影响测试 58 + 37 全过；`census:check` 回到 exports 2,490 / orphaned 1,054）。

**一、派发与用量**：`ontology-diso.yml` `complete=on`、`model=deepseek-chat`、`budget_cny=25`、`batch_size=12`，工件 meta：`items=262`、`batches=29`、**calls=29**、**20,763 prompt + 2,431 completion tokens**、select **95**、`spentCny` **¥0.060974**、`complete=true`；`truncated`/`emptyContent`/`failedCalls`/`budgetStopped`/`unparsed`/`notAnObject`/`missingMatches`/`conflictsDropped` 与逐原因 `dropped` 全 0。

**二、官方口径读数**（工件 `diso-report.json`；本地 `diso-global.mjs --completions` 对照复核一致）：

| 指标（`R+` 为主） | 本轮（含 I-C，run `50563624333`） | §236.277（run `50559747743`） | Δ |
| --- | ---: | ---: | ---: |
| micro P | **0.9807** | 0.9808 | −0.0001 |
| micro R | **0.8320** | 0.8381 | **−0.0061（tp 406 vs 409）** |
| micro F1 | **0.9002** | 0.9039 | **−0.0037** |
| tp / judgeable / predicted / \|R\| | 406 / 414 / 489 / 488 | 409 / 417 / 494 / 488 | tp −3，judgeable −3，predicted −5 |
| macro P / R / F1 | 0.9657 / 0.7795 / **0.8558** | 0.9662 / 0.7836 / 0.8577 | F1 −0.0019 |
| `R` 次参考 micro P / R / F1 | 0.9931 / 0.7110 / 0.8287 | 0.9932 / 0.7159 / 0.8321 | F1 −0.0034 |

逐对 `R+` F1：`brick-smartenv` 0.8750（14/18，不变）、`city-brick` 0.7879（13/19，不变）、`jc3iedm-brick` **0.7179**（42/75，pred 66；41→42 唯一 +1 TP 来自 `COIL→Coil`）、`jc3iedm-facility` 0.9535（41/43，不变）、`jc3iedm-mio` **0.9550**（244/267，pred 257；−2 TP）、`thinkhome-brick` **0.8455**（52/66，pred 77；−2 TP）。

**三、选择构成与归因（95 = 类通道 67 + 个体通道 26 + I-C 2；按同一候选清单归属）**：

- I-C 两批（`jc3iedm-brick` 6 项、`jc3iedm-mio` 2 项）共选 **2 条**：`COIL→Coil`（**TP**，金标 5 条中的 1 条）、`PAU→PAU`（非金、非可判 FP，未影响 P）；`REGION`（2 金候选）、`SAFE`、`SLAB` 与 `WING`、`BLOCK`、`ROLE` 均返回空选。I-C 净效果 = **+1 TP、+1 非可判预测**。
- 其余 93 条选择与 §236.277 的 100 条按题对比：`jc3iedm-mio` 少 5 条（2 TP `PERSON→Person`/`PERSON→wordnet Person` + 3 非金 `Power_plant__{hydroelectric,nuclear,thermal}→PowerPlant`），`thinkhome-brick` 少 2 条（均 TP：`Window→Window`、`Door→Door`）；这两题输入项、提示与批构成均未改动（I-C 批仅追加在其后），属 `deepseek-chat` 重放非确定性；回归 **−4 TP / −3 非金**，大于 I-C 的 +1 TP。
- 因此本轮读数不能归为 I-C 机制失败（它只选中 5 金标中的 1 条，且未选中任何可判假阳），但按预登记阈值与回归即回退原则，代码与导出基线全量回退。

**四、判据逐条**：

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| F1 | `R+` micro F1 | ≥ 0.9040 | **0.9002** | **未过** |
| F2 | `R+` micro P | ≥ 0.9800 | **0.9807** | 通过 |
| F3 | `R+` micro R | ≥ 0.8381（tp ≥ 409） | **0.8320**（tp 406；I-C TP k=1） | **未过** |
| F4 | 缺省词法臂 / 候选清单 | 0.8343；262/29/8 | 0.8343；262/29/8 | 通过 |
| F5 | 完整性与成本 | `complete=true`，`failedCalls=0`，`budgetStopped=0`，≤¥25 | complete=true，全 0，¥0.060974 | 通过 |
| 判定 | 任一失败 → 回退并记负结果 | — | F1、F3 失败 | **回退（`2c76918c`）** |

**五、成本**：本轮 **¥0.060974**，累计 **¥230.011078**（预算 ≤25 未触顶）。回退后 DISO Task 1 保持 §236.277 的 `R+` micro F1 **0.9039** / P 0.9808 / R 0.8381，仍为公开表 SOTA 读数（+0.0339 vs LogMapLLM 0.870）；候选清单回到 254 项 / 27 批。

**六、教训与下一步**：① 任何新增批都会让同一 `deepseek-chat` 重放波动（本轮 −4 TP），小步机制的单次读数须与同 commit 的基线配对（或重复取均值）才可归因；② I-C 闭集覆盖（5/5）已证明，但模型对 `REGION`/`SAFE`/`SLAB` 选择保守（仅 1/5），单纯追加第三批不划算；后续若要重试须把 I-C 项并入既有个体批（不增加批数）并预登记重复/配对设计，先离线确认 prompt 与批次成本；③ 参见 §04 剩余表，不改变其他优先级。
