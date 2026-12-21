# 预登记：DISO Task 1 属性区标签归一化扩展（`propertyMeta` + 互唯一标签匹配）

> 状态：**pending（派发前注册，判据写死）**。处理臂：`ontology-diso.yml`（`complete=on`、`model=deepseek-chat`、`budget_cny=5`、`batch_size=12`、`repeat=3`）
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
