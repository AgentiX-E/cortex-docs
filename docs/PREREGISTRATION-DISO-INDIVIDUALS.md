# 预登记：DISO Task 1 个体区补全臂（`I-I` 剩余格，共享键闭集候选）

> 状态：**decided（已读数，判据未全达）**——§5 记录 Runner run `50510873300` 的读数与 F1–F4 逐条判定：F1 **未达**（0.8989 < 0.90，但 +0.0148 vs 0.8841，仍为公开表 SOTA 读数）、F2 **不成立**（P 0.9800 → 0.9692）、F3 通过、F4 通过；成本 ¥0.060962（预算 25）。
> 处理臂：`ontology-diso.yml` `complete=on`、`model=deepseek-chat`、`budget_cny=25`、`batch_size=12`（与 §236.270 的默认补全臂同一调用线）
> 对照（已读数，§236.271）：`R+` micro P **0.9800** / R **0.8053** / F1 **0.8841**（tp 393 / judgeable 401 / |A| 465 / |R| 488；macro F1 0.8434），公开 Task 1 表 SOTA（超过 LogMapLLM 0.870）。

## 1. 问题

§236.271 的剩余 95 格（后因 §236.271 多对多个体键重评读作 0.8841）分为 44 C-C / 42 I-I / 5 I-C / 4 other。本轮只攻 **I-I 42 格**（个体区），不动类区。个体区的词法键（标签、去尾部限定词的标签、`rdfs:comment` 短别名）只在**两侧都唯一**时产出一条边（§236.270 的按键唯一规则）；因此剩余 I-I 格分两类：

1. **同名多实体（共享键在两一侧不唯一）**：如 JC3IEDM 的 `E`（5 个同名个体，含方向/评级/铁路）、`METRE`/`METRE-1`/`METRE-2`，MIO 的 `Country_AO_ANGOLA` 同名个体等。标签本身不能决定哪一个是同一事物；converter 保留的 `type`（`rdf:type` 局部名）与短 `alias` 文本是判据。
2. **限定词只在别名里**：如 `HRV` 的别名 `Croatia (local name: Hrvatska)`、`SVK` 的别名 `Slovakia (Slovak Republic)`。原实现只对主标签去尾部括号限定词，未对别名做同一处理。

## 2. 两个改动（全部通用规则，不写 per-pair 表）

| 改动 | 规则 | 已做的本地确定性核对 |
| --- | --- | --- |
| A. 别名去尾部限定词 | `individualKeys` 对每条短别名也套用既有的尾部括号限定词剥离（`unqualified`），两侧唯一性规则不变；同一源实体可因此多一条边，两个别名剥出同一基名时保持歧义 | 词法臂 `R+` micro F1 0.8315 → **0.8343**（tp 348 → 350，P 0.9971 → 0.9972，judgeable 349 → 351）；总体预测 392 → 394；新增边恰为 `HRV→Country_HR_CROATIA`、`SVK→Country_SK_SLOVAKIA` 两条真阳（零假阳）；剩余 138 格 = 89 C-C / 40 I-I / 5 I-C / 3 P-P / 1 I-P |
| B. 个体区闭集补全臂 | 对每个词法区未匹配的源个体：若它与某个未匹配目标个体共享任一歧义键（该键在源侧或目标侧计数 >1），列出所有未匹配共享键目标个体（按 id 去重排序、上限 10）为闭集候选，连同双方的 `type` 与 `alias` 文本送模型；新增个体专用系统提示（共享名不足以判定，用 type/alias 区分，宁可弃权）；答案仍由同一个闭选择解析器把字母映射回候选 id，合并仍只在「两端都未被词法区匹配」处生效 | 候选清单 265 项（类 124 + 个体 141），28 批（按对分块：类 13 批 + 个体 15 批）；个体项逐对 `brick-smartenv` 2、`city-brick` 1、`jc3iedm-brick` 105、`jc3iedm-facility` 0、`jc3iedm-mio` 29、`thinkhome-brick` 4；候选中位 1（122 项单候选、16 项双候选、3 项 3–5 候选，共 166 个候选）；**闭集覆盖 29 / 40 个剩余 I-I 格** |

闭集上限：即使模型完美地只选闭集内全部金标格，剩余 I-I 40 格最多补 29 格（其余 11 格无共享键，例如跨语言的 `SEC`↔`unitSecond`、`DEG`/`Degree` 仅局部名一致）。类区 44 C-C 格不在本轮改动内；类补全臂沿用 §236.270 的同一批 124 项与同一提示。

## 3. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | `R+` micro F1（六对合并，官方口径） | **≥ 0.90** | 记录实际读数；若 >0.8841 则写「未达 0.90 但刷新 SOTA 读数」，否则写「未提升」 |
| **F2** | `R+` micro P | **≥ 0.9800（不降）** | 写 P 的读数与新增假阳数；不得以「F1 更高」掩盖 P 下降 |
| **F3** | 闭集覆盖上限复核 | 新 `tp` ≤ 393 + 29 + 类区新增 | 超过即判读数或合并有缺陷，作废该读数先查实现错误 |
| **F4** | 零模型调用的缺省路径与旧对照 | 词法臂（`complete=off`）读数与上文确定性核对逐字节一致（0.8343） | 说明合并/键改动破坏了既有臂 |

成本上限：**≤ ¥25**（预算守卫在任何一次调用前按最坏费率定价；`deepseek-chat` 前次同类 13 批运行实测 ¥0.029604，本轮 28 批预期仍在 ¥0.1 以内）。若预算守卫提前停止（`budgetStopped>0`、`complete=false`），按未完成读数记录，只写已完成部分且不宣称达到 F1。

## 4. 读数与复核方式

1. 派发 `ontology-diso.yml`（`complete=on`，`model=deepseek-chat`，`budget_cny=25`）；下载工件 `diso-task1`（`diso-report.json`、`diso-completions.json`）。
2. 用本地新构建的 `node tools/diso-global.mjs --input cases.json --completions diso-completions.json --emit-rdf ...` 重评，核对报告里的 `R+`/`R` 两参考 micro/macro、`added`、逐对计数与官方 `score_global.py` 口径（工件内已跑官方校验与对拍）。
3. 逐项记录：`新增真阳 / 新增可判假阳 / 弃权独立成对`，并写清 F1–F4 每条的满足与否；机检与人工复核一致后才写入台账与对外数字。

## 5. 结果（decided，run `50510873300`，headSha `036eb1f0`）

**判定先行**：F1 **未达**（0.8989 < 0.90，差 0.0011）；F2 **不成立**（P 0.9800 → **0.9692**，−1.08pp）；F3 **通过**（tp 409 = 新词法 350 + 类通道新增 45 + 个体通道 14，≤ 393 + 29 + 0）；F4 **通过**（缺省词法臂 0.8343 逐字节未变）。按本文件规定：**记为「未达 0.90 阈值但刷新 SOTA 的读数」且不得以 F1 更高掩盖 P 下降**——本轮未达预登记判据，机制保持 opt-in 不改为默认。

**一、派发与用量**：`ontology-diso.yml` `complete=on`、`model=deepseek-chat`、`budget_cny=25`、`batch_size=12`，28 calls（items 265 = 类 124 + 个体 141；batches 28 = 类 13 + 个体 15），**20,569 prompt + 2,478 completion tokens**，`spentCny` **¥0.060962**，`complete=true`；`truncated`/`emptyContent`/`failedCalls`/`budgetStopped`/`unparsed`/`notAnObject`/`missingMatches`/`conflictsDropped` 与逐原因 `dropped` 全 0；选择共 **109** 条（`added=109 dropped=0`）。

**二、官方口径读数**（工件 `diso-report.json` 与本地新构建 `tools/diso-global.mjs --completions` 重评逐项一致；6/6 `validate_global.py` 与 `score_global.py` 相同）：

| 指标 | 本轮（个体补全臂） | 对照（类补全臂，§236.271） | Δ |
| --- | ---: | ---: | ---: |
| `R+` micro P | **0.9692** | 0.9800 | **−0.0108（未达 F2）** |
| `R+` micro R | **0.8381** | 0.8053 | +0.0328 |
| `R+` micro F1 | **0.8989** | 0.8841 | **+0.0148（未达 F1 0.90）** |
| tp / judgeable / \|A\| / \|R\| | 409 / 422 / 503 / 488 | 393 / 401 / 465 / 488 | tp +16，judgeable +21 |
| `R+` macro P / R / F1 | 0.9629 / 0.7820 / 0.8546 | — / — / 0.8434 | F1 +0.0112 |
| `R` micro P / R / F1 | 0.9820 / 0.7159 / 0.8281 | — / — / 0.8128 | F1 +0.0153 |

逐对 `R+` F1：`brick-smartenv` **0.8750**（P 1.0，14/18，pred 23）、`city-brick` 0.7879（P 0.9286，13/19）、`jc3iedm-brick` 0.6957（P 1.0，40/75）、`jc3iedm-facility` 0.9535（41/43）、`jc3iedm-mio` **0.9518**（P 0.9802，247/267）、`thinkhome-brick` 0.8640（P 0.9153，54/66）。

**三、选择构成（109 = 类 73 + 个体 36）**：

- 类通道 73 = **45 TP / 28 FP**——与 §236.271 类通道计数相同（仅一处 `Person→Person` FP 替换，候选清单与模型行为未受个体通道影响）。
- 个体通道 36 = **14 TP / 22 FP**；按候选列表长度分：长度 1 → **11 TP / 19 FP**，长度 2 → 3 TP / 3 FP。假阳集中在单候选列表（无歧义决策空间时模型倾向选唯一候选）：如 `NO-16..NO-26 → No`、`AGO/KWT/RWA → Country_*`、`N-1 → N`、`W-1 → W`、`MO → unitMonth`；真阳如 `E → E`、`METRE* → metre`、`MINUTE* → minute`、`SECOND* → second`、`NE → NE`、`S-1 → S`、`W → W`、`LIQUID → Liquid`、`Water`、`Hail`。词法臂（别名去限定词）另得 2 TP（`HRV → Country_HR_CROATIA`、`SVK → Country_SK_SLOVAKIA`）且 0 FP。

**四、剩余 79 格（新预测对 `R+` 参考）**：**44 C-C / 26 I-I / 5 I-C / 1 I-P / 3 P-P**（类通道未动故 C-C 仍 44；I-I 由 42 经别名限定词 −2、个体补全 −14 到 26；闭集覆盖的 29 格中 14 格已命中、其余 15 格或被选错或弃权，另 11 格无共享键仍在闭集外）。

**五、成本**：本轮 **¥0.060962**，累计应更新为 **¥229.891512**（台账下轮同步）。
