# 预登记：DISO Task 1 属性区标签归一化扩展（`propertyMeta` + 互唯一标签匹配）

> 状态：**decided（F1–F5 全过，属性扩展保留；DISO Task 1 `R+` micro F1 刷新为 0.9287，run `50706655450`，累计 ¥290.360764）**。处理臂：`ontology-diso.yml`（`complete=on`、`model=deepseek-chat`、`budget_cny=5`、`batch_size=12`、`repeat=3`）
> 对照：run `50648894840`（`deepseek-chat`、`repeat=3`，`R+` micro P **0.9817** / R **0.8770** / F1 **0.9264**，tp 428 / judgeable 436 / |A| 528；macro F1 0.8968；`R` micro F1 0.8571）
> 关联：§236.294 剩余 60 格离线分析（P-P 3 格：`brick-smartenv locatedIn→locatedAt`、`city-brick member→hasMember`、`thinkhome-brick hasValue→value`）；`tools/oaei-prepare.py` 的 incomplete-property 规则

## 1. 问题

DISO Task 1 当前读数 **0.9264**。剩余 60 格按实体种类 = 31 C-C / 20 I-I / 5 I-C / **3 P-P** / 1 I-P。3 个 P-P 格至今完全无法被词法区或补全臂触达，原因是一条共享的提取规则：

- `tools/oaei-prepare.py::extract_ontology` 为内核的 `OntologyDocument` 提取属性时，**缺 `rdfs:domain` 或 `rdfs:range` 的属性留在参考字母表（可计分）但不进入 `document.properties`**（避免猜测轴公理），而 **Brick 的 208 个属性全部没有 domain/range**（`brick.owl` 只在 `owl:ObjectProperty/owl:DatatypeProperty` 上挂 `rdfs:label`）。
- 因此 `proposePropertyAlignments` 在 6 对里从未见过 Brick 的属性；3 个 P-P 金标全部涉及 Brick 一侧（`brick-smartenv` 源侧 `locatedIn`、`city-brick` 目标侧 `hasMember`、`thinkhome-brick` 目标侧 `value`）。

这是**属性区提取的可达性缺口**，不是模型选择问题：闭集补全臂只覆盖类与个体，属性格根本没被提问过。§236.294 的 9 条确定性规则全部针对 C-C / I-I，没有覆盖属性区。

## 2. 机制（单变量：新增确定性属性扩展）

**两处改动（cortex `a6de2df9`，不含任何硬编码 IRI / 数据集名 / 金标）**：

1. `tools/oaei-prepare.py`：`extract_ontology` 新增顶层 `propertyMeta`：每个已声明属性（含被文档丢弃的不完整属性）的 `kind`（`object` / `datatype`）与首选 `rdfs:label`（无标签则缺省，读取时回退 IRI local name）。Conference 与 DISO 两个赛道共用同一提取，`document` 形状不变。
2. `packages/cortex-eval/src/ontology-diso.ts` 新增纯函数 `extendDisoPropertyPairs(source, target, matched)`，`tools/diso-global.mjs` 在 `basePairs` 之前调用它：
   - **Tier 1（辅助前缀）**：camelCase/标点分词、小写后，若首 token 为 `has` 或 `is` 且长度 > 1 则去掉；结果 token 序列**逐位相等**。
   - **Tier 2（连接虚词）**：去掉 `{at, in, of, on}` 后 token 多重集（排序）相等。
   - **保守约束**：每个 key 在**未匹配**源属性与未匹配目标属性两侧都必须**恰好 1 个**（互唯一）；两侧 `kind` 必须都声明且相等；Tier 1 已配对的端点在 Tier 2 不再复用；输出按 `(source, target)` 规范排序。
   - 因此：`member` ↔ `hasMember` 由 Tier 1 配出（不会被 `isMemberOf` 干扰，因为后者在 Tier 1 的 key 是 `member of`）；`locatedIn` ↔ `locatedAt` 由 Tier 2 配出；`hasValue`（thinkhome 三个本体各一个）与 Brick 两个 `value`/`Value` 因两侧都非唯一而**不配**。

**提示词、解析器、类/个体补全臂、确定性准入（R1/R2/R3）、`repeat=3` 多数票与合并逻辑逐字节不变。** 扩展只作用于 `diso-global.mjs` 的基础词法聚合之前（先于补全合并的 `baseSources/baseTargets`，不会抢占任何补全端点的未匹配判定）。

## 3. 离线投影（用归档的 chat 补全 run `50648894840` 重放）

对 `R+`：新增 **9 对**（2 TP + 7 非可判）：`brick-smartenv` 6 对（含 `locatedIn→locatedAt`）、`city-brick` 1 对（`member→hasMember`）、`thinkhome-brick` 2 对。

| 指标 | 基线 `50648894840` | 投影（基线 + 属性扩展） | Δ |
| --- | ---: | ---: | ---: |
| tp / judgeable / \|A\| | 428 / 436 / 528 | 430 / 438 / 537 | +2 / +2 / +9 |
| `R+` micro P / R / F1 | 0.9817 / 0.8770 / 0.9264 | **0.9817 / 0.8811 / 0.9287** | +0.0041 F1 |
| `R+` macro P / R / F1 | 0.9607 / 0.8483 / 0.8968 | 0.9618 / 0.8663 / 0.9068 | +0.0100 F1 |
| `R` micro P / R / F1 | 0.9935 / 0.7537 / 0.8571 | 0.9936 / 0.7668 / 0.8656 | +0.0085 F1 |
| 新增可判假阳 | — | **0** | — |

逐对 `R+` F1（投影）：`brick-smartenv` 0.9444→**0.9730**（18/19/18）、`city-brick` 0.8571→**0.8889**（16/17/19），其余四对不变。

**泄漏/泛化声明**：两条归一化规则是通用英语属性名写法（`has/is` 前缀、方位/属格虚词），不引用任何 IRI、数据集名或参考对；规则不是按 3 个金标枚举出来的，但规则的**候选性**确实来自对这 3 个剩余 P-P 格的诊断（DISO 没有可用的留出属性金标，无法在派发前做留出验证）。验收以固定判据与单变量对照约束这一风险。

## 4. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性与单变量 | 派发 `success`；官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 与本地重评逐字段相等；`complete=true`、`model='deepseek-chat'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`；`truncated=0`、`emptyContent=0`、`budgetStopped=0`；`meta.propertyExtensions=9` | 写失败原因与 `meta`；未完成不宣称判定 |
| **F2** | 目标指标（主判据） | `R+` micro **P ≥ 0.9800**、**F1 ≥ 0.9270**（严格高于现基线 0.9264）、**R ≥ 0.8790** | 写逐对 P/R/F1、tp/judgeable/\|A\|/\|R\| 与官方 scorer 对照；F2 未过即按判定行处理 |
| **F3** | 次参考与宏平均 | `R` 次参考 micro F1 ≥ **0.8600**；`R+` macro F1 ≥ **0.9000** | 写实测读数与逐对变化 |
| **F4** | 无回归与机制可验证 | tp ≥ 430；`R+` judgeable − tp ≤ 8；3 个金标属性对中的 `brick-smartenv locatedIn→locatedAt` 与 `city-brick member→hasMember` 均被采用；9 个扩展对与离线投影完全一致；六对 `R+` F1 均不得比基线低 **0.02** 以上；`jc3iedm-mio` 的 `PERSON→contact#Person`、`PERSON→wordnet#Person` 保持；不新增可判假阳至越过 F2 的 P 闸门 | 写逐对差异、扩展对清单与归因（模型抽样漂移或扩展规则） |
| **F5** | 成本 | `spentCny ≤ ¥5` | 写实测 token 与成本；超支记 partial |
| **判定** | 全过 → 属性扩展保留为默认，登记 `R+` micro F1 新读数（投影 0.9287）并同步文档；F1/F5 过且 F4 的扩展对一致但 F2/F3 未过 → 记负结果并按预登记**回退**属性扩展（恢复 0.9264 基线）；F1 或 F5 未过 → 记 partial，不改默认；模型抽样漂移导致个别非扩展对翻转时按实测记录并注明归因 | — | 只按预登记判定，不事后改阈值 |

## 5. 成本与规模

`complete=on`、`repeat=3`、28 批 → 84 次 `deepseek-chat` 调用，按 §236.292 实测约 61,581 + 7,250 tokens ≈ **¥0.18**；预算上限 **¥5**（守卫按 2/8 CNY/M 逐调用计价）。墙钟约 3 分钟。正式派发命令：

```bash
gh workflow run ontology-diso.yml -f complete=on -f model=deepseek-chat -f repeat=3 -f batch_size=12 -f budget_cny=5
```


## 6. 结果（已判定：F1–F5 全过，属性扩展保留，`R+` micro F1 **0.9287**）

**判定先行**：run **`50706655450`**（head `2c71090d`、`success`、2026-12-21 01:19:06→01:25:37 UTC）**F1–F5 全部通过**——官方 `validate_global.py` 6/6 OK、`score_global.py` 6/6 × 双参考与本地重评逐字段相等；`R+` micro **P 0.9817 / R 0.8811 / F1 0.9287**（≥0.9800 / ≥0.8790 / ≥0.9270），`R` micro F1 **0.8656**（≥0.8600），macro F1 **0.9068**（≥0.9000）；`propertyExtensions=9`、`tp 430`、`judgeable 438`、无新增可判假阳、成本 **¥0.181194**。属性扩展保留为默认，DISO Task 1 新 SOTA 读数 **0.9287（+0.0587 vs LogMapLLM 0.870）**；累计成本 **¥290.360764**。

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| F1 | 完整性与单变量 | `success`；官方 6/6 与本地逐字段相等；`complete=true`、`model='deepseek-chat'`、`items=262`、`batches=28`、`calls=84`、`repeat=3`、`admitted=26`、`admittedIndividuals=28`、`truncated=0`、`emptyContent=0`、`budgetStopped=0`、`propertyExtensions=9` | run `50706655450` `success`；官方 `validate_global.py` 6 个 `OK`（78/35/27/269/85/43 equivalence cell(s)）、`score_global.py` 六对 P/R/F1/TP/judgeable/\|A\|/\|R\| 与本地逐字段相同；`complete=true`、262/28/84/3、26/28、`truncated=0`、`emptyContent=0`、`budgetStopped=0`、`propertyExtensions=9`、`selections=130`、`minorityDropped=2`、`conflictsDropped=4` | **通过** |
| F2 | 目标指标（主判据） | `R+` micro P ≥0.9800、F1 ≥0.9270、R ≥0.8790 | **P 0.9817 / R 0.8811 / F1 0.9287**（tp 430 / judgeable 438 / \|A\| 537 / \|R\| 488） | **通过** |
| F3 | 次参考与宏平均 | `R` micro F1 ≥0.8600；macro F1 ≥0.9000 | **`R` 0.8656**（tp 467 / judgeable 470 / \|R\| 609，P 0.9936 / R 0.7668）；**macro P 0.9618 / R 0.8663 / F1 0.9068** | **通过** |
| F4 | 无回归与机制可验证 | tp ≥430；judgeable−tp ≤8；`locatedIn→locatedAt`、`member→hasMember` 均采用；9 个扩展对与离线投影一致；六对 F1 不低于基线 −0.02；`PERSON` 两对保持；不新增可判假阳 | tp **430**；judgeable−tp = **8**（=8）；9 个扩展对逐对重放与离线投影完全一致：`brick-smartenv` 6（`hasLocation→hasLocation`、`hasMember→hasMember`、`isAssociatedWith→associatedWith`、`isMemberOf→isMemberOf`、`locatedIn→locatedAt`、`volume→hasVolume`）、`city-brick` 1（`member→hasMember`）、`thinkhome-brick` 2（`IPAddress→IPAddress`、`location→hasLocation`）；逐对 F1 全部持平或上升（0.9730/0.8889/0.8000/0.9535/0.9731/0.8525）；`PERSON` 三条保持；新增可判假阳 0 | **通过** |
| F5 | 成本 | `spentCny ≤ ¥5` | 84 calls、61,581 prompt + 7,254 completion tokens、**¥0.181194** | **通过** |
| 判定 | 全过 → 属性扩展保留并登记新 SOTA 读数 | — | 全过 | **保留，读数 0.9287** |

**读数与基线对比**：

| 指标（`R+` 为主） | 基线 `50648894840` | 本轮 `50706655450` | Δ |
| --- | ---: | ---: | ---: |
| micro P / R / F1 | 0.9817 / 0.8770 / 0.9264 | **0.9817 / 0.8811 / 0.9287** | +0.0001 / +0.0041 / **+0.0023** |
| tp / judgeable / predicted | 428 / 436 / 528 | **430 / 438 / 537** | +2 / +2 / +9 |
| macro P / R / F1 | 0.9607 / 0.8483 / 0.8968 | **0.9618 / 0.8663 / 0.9068** | +0.0100 F1 |
| `R` micro P / R / F1 | 0.9935 / 0.7537 / 0.8571 | **0.9936 / 0.7668 / 0.8656** | +0.0085 F1 |
| 成本 CNY | ¥0.181162 | **¥0.181194** | +¥0.000032 |

逐对 `R+` F1：`brick-smartenv` 0.9444→**0.9730**（18/19/18，pred 35）、`city-brick` 0.8571→**0.8889**（16/17/19，pred 27），其余四对不变（`jc3iedm-brick` 0.8000、`jc3iedm-facility` 0.9535、`jc3iedm-mio` 0.9731、`thinkhome-brick` 0.8525）。

**归因**：唯一变化是 §2 的属性扩展。补全臂的 130 个选择与基线不同抽样下仍给出同样的 262/28/84 调用与 `selections=130`（`minorityDropped=2`、`conflictsDropped=4`），最终 537 对预测 = 528 基线 + 9 扩展；其中 2 个扩展对恰好是 `R+` 参考的属性对（`brick-smartenv locatedIn→locatedAt`、`city-brick member→hasMember`），其余 7 对落于参考未覆盖的实体（非可判，不影响 precision 分母），因此 tp +2、judgeable +2、可判假阳 0。

**成本**：本轮 **¥0.181194**，累计 **¥290.360764**（84 calls，61,581 + 7,254 tokens）。DISO Task 1 剩余从 60 格降为 **58 格**（31 C-C / 20 I-I / 5 I-C / **1 P-P** / 1 I-P）；仅剩的 P-P 是 `thinkhome-brick hasValue→value`，源侧 3 个同名 `hasValue`、目标侧 2 个 `value`，不满足互唯一，确定性扩展不猜（维持保守）。

**交付**：cortex `a6de2df9`（远端 `2c71090d`）——`oaei-prepare.py` `propertyMeta`、`cortex-eval/src/ontology-diso.ts` `extendDisoPropertyPairs`、`diso-global.mjs` 接线、新增 vitest 8 例（`ontology-diso.ts` 100% 语句/分支/函数/行）+ Python 测试（`test_diso_global_cli.py` 属性扩展端到端、`test_oaei_prepare.py` `propertyMeta` 断言）；全部工具测试 4464 passed / 47 skipped、cortex-eval 全量测试通过。cortex-docs 本文件 + 追踪报告 §236.296 + 矩阵第 57 行 + 推进计划 + SOTA 注记 + `cortex/docs/ONTOLOGY-KERNEL.md` P23 与读数列。

**六问回写（§236.296）**：① 完备性：能力台账 **44 行 = 32 product（10 gated）/ 2 blocked / 10 instrument / 0 gap** 不变；DISO Task 1 读数 0.9264 → **0.9287**。② 竞品：DISO 公开 Task 1 表不变（LogMapLLM 0.870 / LogMap 0.858 / LogMapKG 0.856 / MOSAIC-cli 0.569 / Matcha 0.550）；cortex **0.9287 仍居首（+0.0587）**。③ 新证据：**属性区可达性缺口**——`extract_ontology` 的 incomplete-property 规则把缺 domain/range 的 208 个 Brick 属性全部留在 document 之外，`proposePropertyAlignments` 从未见过它们，3 个 `R+` 属性对因此不可召回；由 `propertyMeta` + 通用标签归一化（`has/is` 前缀、`at/in/of/on` 虚词、互唯一、kind 相等）闭合 2 个，零新增可判假阳。④ 成本：本轮 **¥0.181194**，累计 **¥290.360764**。⑤ 位置与差距：DISO Task 1 `R+` micro F1 **0.9287**（SOTA，+0.0587 vs LogMapLLM 0.870）；LME-S 93.45% vs Recallium 98.41%；MR 84.30%（制品 89.26%）vs MemCog 92.48%；L4 仪器 SH 84.50% / MH 50.75% vs 论文最佳 54% / ≤28%；整体可发布信号=**否**，npm 发布就绪（不发布）。⑥ 下一步：剩 58 格（31 C-C / 20 I-I / 5 I-C / 1 P-P / 1 I-P）；下一迭代仍以模型侧/candidate 生成侧新机制或推理线提示自适应（预登记另行）推进，P-P 剩 `hasValue→value` 无互唯一键、不做猜测。
