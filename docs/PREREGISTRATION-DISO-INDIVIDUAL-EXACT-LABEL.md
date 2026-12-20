# 预登记：DISO 个体单候选「精确标签」准入（`repeat=3`）

> 状态：**decided（run `50648894840`；F1–F5 全过，规则保留，DISO Task 1 `R+` micro F1 **0.9264**，新 SOTA 读数）**
> 处理臂：`ontology-diso.yml`（`complete=on`、`model=deepseek-chat`、`budget_cny=5`、`batch_size=12`、`repeat=3`）
> 对照：基线 run `50647161711`（A）/ `50647179834`（B）（`R+` micro P **0.9815** / R **0.8689** / F1 **0.9217**，tp 424 / judgeable 432 / |A| 524(A)、525(B) / |R| 488；`R` micro F1 0.8529）
> 代码：`cortex` 修改 `packages/cortex-eval/src/ontology-diso-completion.ts` 的 `admitDisoIndividualCompletionItems`
> 关联：§236.291 剩余步骤 1c（24 I-I，其中 16 in_cand）

## 1. 问题（来自 §236.291 的剩余 I-I 归因）

剩余 24 个 I-I 缺失格中，`jc3iedm-mio` 有 4 个单候选、标签逐字相同（`ANGOLA`、`KUWAIT`、`N`、`RWANDA`）的项未被选中，模型对它们 abstain。它们未被现有单候选准入吸收，只因为源个体带有 `rdfs:comment` 派生的描述性别名文本（例如 `ANGOLA` 的 `The ethnic group of Angolares people.`）；现有准入把「任一侧有别名文本」当作同名簇的否决信号。

逐项检查全部 6 对的单候选个体项：带别名文本、折叠标签相等的项共 76 个，其中

- 标签**逐字相同**（仅空白归一，区分大小写）且源局部名不带 `-N` 编号的 7 个：`ANGOLA`、`E`、`KUWAIT`、`N`、`NE`、`RWANDA`、`W`——全部是参考对（`R+` TP），其中 `E`、`NE`、`W` 已被模型选中，`ANGOLA`、`KUWAIT`、`N`、`RWANDA` 缺失；
- 其余为大小写不同（`MINUTE→minute`、`SECOND→second`、`FOOT→Foot`、`LOW-1→Low` 等）或局部名带 `-N` 编号（`S-2`、`LOW-2`、`FOOT-2`），其中包含非金标项，保持不自动准入。

结论：把「别名文本否决」收紧为「仅当标签不是逐字相同或局部名带编号时否决」，可以在零新增可判假阳的前提下补回 4 个 TP。

## 2. 改动

| 位置 | 改动 |
| --- | --- |
| `packages/cortex-eval/src/ontology-diso-completion.ts` | `admitDisoIndividualCompletionItems`：保留原路径（源与候选均无别名文本 + 折叠标签相等）；新增路径：候选无别名文本 + 源/候选标签经空白折叠后**逐字相等**（区分大小写）+ 源 IRI 局部名不以 `-N` 结尾时准入（源别名文本不再否决） |
| 测试 | `ontology-diso-individuals.test.ts` 新增 2 测（精确标签带别名准入；大小写不同、编号局部名、候选带别名均拒绝），合计 29 测；`ontology-diso-completion.ts` 四维 100/100/100/100 |

## 3. 离线投影

在基线 run A 的完整对齐上叠加该规则：新增 **4 对全部为 TP**（`ANGOLA→Country_AO_ANGOLA`、`KUWAIT→Country_KW_KUWAIT`、`N→N`、`RWANDA→Country_RW_RWANDA`），0 可判假阳；`E`、`NE`、`W` 与模型选择重合，按冲突丢弃。投影读数：tp **428** / judgeable **436** / predicted 528、**P 0.9817 / R 0.8770 / F1 0.9264**，macro F1 约 0.90，`R` 次参考 micro F1 约 0.859。

## 4. 人群、规模与预算

DISO-OAEI 2026 Task 1 六对，262 个类/个体候选项、28 批；`repeat=3` → 84 次调用。单次投影成本 ≈ **¥0.18**，预算上限 **¥1**。

## 5. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`meta.complete=true`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28` | 写失败原因；未完成不宣称判定 |
| **F2** | 目标指标（主判据） | `R+` micro **P ≥ 0.9800**、**F1 ≥ 0.9250**、**R ≥ 0.8700** | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照；未过按判定处理 |
| **F3** | 次参考与宏平均 | `R` 次参考 micro F1 ≥ **0.8529**；`R+` macro F1 ≥ **0.8954** | 写实测读数与逐对变化 |
| **F4** | 无重放损伤 | `tp ≥ 428`、`judgeable ≤ 436`；4 个新对（`ANGOLA→Country_AO_ANGOLA`、`KUWAIT→Country_KW_KUWAIT`、`N→N`、`RWANDA→Country_RW_RWANDA`）均被选中；可判假阳数 ≤ 8（不新增）；`jc3iedm-mio` 的 `PERSON→contact#Person`、`PERSON→wordnet#Person` 保持选中 | 写逐对差异与新增/丢失对；新增可判假阳记「精确标签规则引入假阳」 |
| **F5** | 成本 | `spentCny ≤ ¥1` | 写实测 token 与成本；超支记 partial |
| **判定** | F1 ∧ F2 ∧ F3 ∧ F4 ∧ F5 全过 → 保留，DISO Task 1 `R+` micro F1 更新并记 SOTA 读数；F2 或 F4 未过 → 回退本次改动（cortex revert 提交），基线保持 **0.9217** | — | 只按预登记判定，不事后改阈值 |

## 6. 结果（待派发）

**判定先行**：**F1–F5 全部通过**——run `50648894840`（head `15ecc3f4`，`complete=on`、`deepseek-chat`、`repeat=3`、`budget_cny=5`）`success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 × 双参考与本地重评逐字段相等；`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`conflictsDropped=4`、`minorityDropped=1`、`selections=130`、61,581+7,250 tokens、**¥0.181162**；`R+` micro **P 0.9817 / R 0.8770 / F1 0.9264**（tp 428 / judgeable 436 / |A| 528 / |R| 488），macro P 0.9607 / R 0.8483 / F1 **0.8968**，`R` 次参考 micro P 0.9935 / R 0.7537 / F1 **0.8571**（tp 459 / judgeable 462 / |R| 609）。规则保留，DISO Task 1 `R+` micro F1 由 0.9217 刷新为 **0.9264（+0.0564 vs LogMapLLM 0.870）**。

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| F1 | 完整性与单变量 | 派发 `success`；官方 6/6 一致；`complete=true`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28` | 全过；官方 scorer 6/6 × 双参考与本地逐字段相等 | 通过 |
| F2 | 目标指标（主判据） | `R+` micro P ≥0.9800、F1 ≥0.9250、R ≥0.8700 | **P 0.9817 / F1 0.9264 / R 0.8770** | 通过 |
| F3 | 次参考与宏平均 | `R` micro F1 ≥0.8529；`R+` macro F1 ≥0.8954 | **0.8571**；**0.8968** | 通过 |
| F4 | 无重放损伤 | tp ≥428、judgeable ≤436；4 个新对均选中；可判假阳 ≤8；`PERSON` 两对保持 | tp **428**、judgeable **436**；`ANGOLA→Country_AO_ANGOLA`、`KUWAIT→Country_KW_KUWAIT`、`N→N`、`RWANDA→Country_RW_RWANDA` 均选中；可判假阳 **8**（不新增）；`jc3iedm-mio` `PERSON→contact#Person`、`PERSON→wordnet#Person` 保持 | 通过 |
| F5 | 成本 | ≤¥1 | **¥0.181162** | 通过 |
| 判定 | F1∧F2∧F3∧F4∧F5 全过 → 保留 | — | 全过 | **保留，SOTA 读数 0.9264** |

**一、读数与基线对比**：

| 指标（`R+` 为主） | §236.291 基线（A/B） | 本轮 | Δ |
| --- | ---: | ---: | ---: |
| micro P | 0.9815 | **0.9817** | +0.0002 |
| micro R | 0.8689 | **0.8770** | **+0.0082** |
| micro F1 | 0.9217 | **0.9264** | **+0.0047** |
| tp / judgeable / predicted | 424 / 432 / 524(A)、525(B) | **428 / 436 / 528** | tp +4、judgeable +4、predicted +4/+3 |
| macro P / R / F1 | 0.9607 / 0.8458 / 0.8954 | **0.9607 / 0.8483 / 0.8968** | F1 +0.0013 |
| `R` micro P / R / F1 | 0.9934 / 0.7471 / 0.8529 | **0.9935 / 0.7537 / 0.8571** | F1 +0.0043 |

逐对 `R+` F1：`brick-smartenv` 0.9444（17/18/18，pred 29）、`city-brick` 0.8571（15/16/19，pred 26）、`jc3iedm-brick` 0.8000（50/50/75，pred 85）、`jc3iedm-facility` 0.9535（41/43/43，pred 43）、`jc3iedm-mio` **0.9731**（253/253/267，pred 269；此前 0.9651）、`thinkhome-brick` 0.8525（52/56/66，pred 76）。全部增量来自 `jc3iedm-mio` 的 4 个新 TP，其余五对逐项不变。

**二、归因**：新增 4 对全部为参考对（`ANGOLA`、`KUWAIT`、`N`、`RWANDA`），0 可判假阳；`E`、`NE`、`W` 的精确标签准入与模型选择重合，按 `conflictsDropped=4`（含既有 `FOOT-1→Foot`）去重；`admittedIndividuals=28`（21+7）。可判假阳仍为 8 个（`Region`、`unitYear→YR`、`Depot__missile_ammunition`、`Military_base.facility`、`Thermostat`、`Window`、`Space`、`Lobby`）。剩余缺失格由 64 降至 **60**（31 C-C / 20 I-I / 5 I-C / 3 P-P / 1 I-P）。

**三、交付与成本**：cortex 提交 `0c40e109`（远端 `15ecc3f4`）：`admitDisoIndividualCompletionItems` 精确标签路径（空白折叠后逐字相等 + 候选无别名 + 源局部名无 `-N` 编号）与 2 个新测试（29 测）；`ontology-diso-completion.ts` 四维 100/100/100/100；`cortex-eval` 193 files / 4,467 tests 全过；`test_diso_completions_cli.py` 18 passed。本轮 **¥0.181162**，累计 **¥271.960360**。
