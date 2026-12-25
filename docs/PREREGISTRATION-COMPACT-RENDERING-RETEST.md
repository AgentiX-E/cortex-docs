# 预登记：`evidence-blocks-compact` 的同代码代双臂复测（§236.361）

**Status:** decided

> 本文件在**派发之前**写下人群、配置、判据、停止规则与预算。只测一个变量：`cortex_memory_prompt_contract`
> 从注册值 `evidence-blocks-unsourced` 变为 `evidence-blocks-compact`，其余臂字段逐字相同、同一 commit。

## 0. 一句话

`evidence-blocks-compact`（`stamp-on-change` + 同角色省略 `role:`）在 2026-12-07 的 `MR` 121 题 × 4 轮上量过
**prompt token −10.0%**、正确题 **+4.75**（噪声带 5.22，E1 88% 未过 → 记为成本杠杆、未采纳）。那次读数长在
**旧代码代**（对照 `47740312256` 的 `MR` 只有 82.64%）。现在注册臂的 `MR` 是 **89.46%**（run `48098500569`），
水位高了 6.8 点，同样 +4.75 的题数在饱和区不可外推。本轮用**同 head 的双臂**（对照 + 处理各 121 × 4）重问一次：
在当前的 `MR` 水位上，这份**无损**的紧凑渲染还值多少题、还省多少 token？

## 1. 既有读数（都不是本轮结果）

| 事实 | 读数 | 出处 |
| --- | --- | --- |
| 送达块里会被本合约改动的字符 | 标签 `stamp` 8.42% + `role:` 3.05% = **11.47%** | `cortex/docs/AUDIT-EVIDENCE-DENSITY.md` |
| 旧代码代处理臂（`MR` 121 × 4） | prompt token 7,430,699 → **6,686,873（−10.0%）**，送达 turn **+21.94**，正确题 **+4.75**（噪声带 5.22） | 对照 `47740312256` / 处理 `47734149557` |
| 旧代码代对照臂 `MR` | **82.64%**（100/121，thinking 开） | `47740312256` |
| 当前注册臂 `MR` | **89.46%**（run `48098500569`，head `779b207c`，500 × 4） | `evidence/longmemeval/categories.json` |
| `MR` 剩余失败形状 | 32 个失败里 **金标 32/32 在窗口内** —— 不是检索不到，是读不对 | §13.204 |
| 注册臂合约 | `cortex_memory_prompt_contract = evidence-blocks-unsourced`、`ask = verbatim-acts` | `tools/arm-config-baseline.json` |

`evidence-blocks-compact` 与注册值只差 `rendering`：`labels-on-change` 相对默认 `VERBATIM_LABELS` 只省略**重复**的
日期戳与**不区分**的角色标签；正文、编号、顺序、指令块、装配顺序逐字相同（`prompt-compact-labels.test.ts` 16 条钉住）。

## 2. 设计

| 字段 | 对照 | 处理 |
| --- | --- | --- |
| `cortex_memory_prompt_contract` | **`evidence-blocks-unsourced`**（注册值） | **`evidence-blocks-compact`** |
| 其余臂字段 | 注册配置（`tools/arm-config-baseline.json`） | 逐字相同 |
| 人群 | `capability=MR`，**121 题** | 同 |
| 重复 | 4（`ablation_runs=4`），temperature 0 | 同 |
| commit / head | 派发时远端 `master` | **同一 commit**（`--pair-with` 强制） |
| 读者 / 判官 | `deepseek-chat` / `deepseek-chat`（同注册臂） | 同 |

`declared departures`：处理臂自动写入 `promptContract`；对照臂零偏离（它就是注册配置的复现）。

## 3. 判据

读法：题级配对（同一题在两臂的 4 轮均值之差），`delta = mean(处理) − mean(对照)` 的题数（单位 `count-mean`）。

| # | 判据 | 阈值 | 判定 |
| --- | --- | --- | --- |
| **C1**（非劣） | `delta`（题） | **≥ −1.0** | 成本杠杆在当前水位仍成立：允许另立预登记做**全量 500 × 4** 复核（不自动采纳为默认） |
| **C2**（成本） | 处理臂 prompt token 相对对照臂 | **≤ −8%** | 同 C1，双过才开全量门 |
| **C3**（增益候选） | `delta`（题） | **≥ +3.0** | 记「准确率增益候选」（配对增益在 121 题 × 4 上的 2σ 带 ≈ 5 题，+3 为方向性读数，不作采纳阈值） |
| **C4**（机制） | artifact `promptContract` 分别为 `evidence-blocks-unsourced` / `evidence-blocks-compact`；121 题；4 轮；其余臂字段逐字相同；两臂同 head | 逐字成立 | 任一不成立：读数作废（不算负结果），按 §4 处理 |
| **C5**（预算） | 每臂实付 | **≤ 13 CNY** | 触顶即停；两臂合计 ≤ 26 CNY |

描述性读数（不作判据）：`delta` 与 0 的关系、`IE`/`TR`/`KU`/`ABS` 的回落（该合约在除 `MR` 外的路由也改标签）；
`promptChars` 中位数与 `deliveredTurns` 的变化（复现 +21.94 turns 的机制）。

## 4. 可否证条款

- 两臂各一次派发；不看部分产物，不因结果再派第三次「找好读数」。
- 基础设施失败（非读数）允许按同一输入重派一次并记录。
- 任一条未过即写负结果，不事后改判据。
- 本预登记**不改任何默认**、不改验收矩阵任何行；采纳须另立预登记（全量 500 × 4 + 指纹重读）。
- 若 C1 或 C2 任一未过：`evidence-blocks-compact` 在当代代码的 `MR` 上记为已否决，不再复测。

## 5. 成本与派发

- 对照臂：`--set capability=MR --budget 13`（注册配置复现）。
- 处理臂：`--set capability=MR --set cortex_memory_prompt_contract=evidence-blocks-compact --budget 13 --pair-with <对照 run id>`。
- 预估每臂 **8–12 CNY**（12-07 同规模单臂实付 ¥11.74）；两臂合计硬上限 **26 CNY**。
- 离线复核 0 CNY（`tools/arm-reading-ledger.py`、`tools/scoped-spend.mjs` 读回）。

## 6. Result（第 161 轮，2026-12-25）

**派发**：对照 run **`51745679962`**（head `cdd89b83`，07:14:23Z → 07:55:33Z，41 分 10 秒，success）；处理
run **`51751496834`**（同 head，07:59:21Z → 08:39:57Z，40 分 36 秒，success）。两臂 `capability=MR`、
121 题 × 4 轮；readout 的 `config` 逐字段比对后唯一差异为 `promptContract`（`evidence-blocks-unsourced`
→ `evidence-blocks-compact`），`promptAssembly` 两臂同为 `instruction-first`。C4 成立。

| 读数 | 对照 `51745679962` | 处理 `51751496834` | 差 |
| --- | ---: | ---: | ---: |
| pooled（484 判定） | 435 / 484 = **89.88%** | 434 / 484 = **89.67%** | **−0.25 题**（按题均值） |
| 逐轮正确题 | 108 / 107 / 110 / 110 | 109 / 107 / 107 / 111 | — |
| 题级多数票 | 108 / 121 = 89.26% | 109 / 121 = 90.08% | +1 题（严格多数 110，up 4 / down 2） |
| `promptTokens`（feature 侧） | 6,212,406 | 5,329,252 | **−14.22%** |
| prompt tokens（全 run） | 7,389,223 | 6,477,053 | −12.34% |
| 送达轮次均值 | 194.3 | 214.4 | **+10.3%** |
| 送达字符中位 | 48,344 | 48,307 | −0.08%（房间打满） |
| 实付（刊例） | ¥4.906716 | ¥6.863422 | 见下 |

**判据**：

| # | 阈值 | 读数 | 判定 |
| --- | --- | ---: | --- |
| **C1** 非劣 | `delta ≥ −1.0` 题 | **−0.25** | **pass** |
| **C2** 成本 | prompt token ≤ −8% | **−14.22%** | **pass** |
| **C3** 增益候选 | `delta ≥ +3.0` 题 | −0.25 | fail |
| **C4** 机制 | 逐字成立 | 唯一差异 `promptContract` | **pass** |
| **C5** 预算 | 每臂 ≤ 13 CNY | 4.91 / 6.86（合计 11.77） | **pass** |

**结论（C1 + C2 双过）**：`evidence-blocks-compact` 在当代代码的 `MR`（89.9% 水位）上**无损且省 token**：
准确率差 −0.25 题在 121 × 4 的噪声带内，prompt token 降 **14.22%**，机制是同一字符房间（48,460）装进
**+10.3% 的轮次**（194.3 → 214.4）。这比旧代码代读到的 −10.0% 更大，因为标签省下的字符被重新买成轮次。
C3 未过：本合约不给准确率增益，它是**成本杠杆**。按 §4，全量 500 × 4 的采纳复核**另立预登记**（未在本轮派发）。

**如实记录的一条副作用**：处理臂实付（¥6.86）高于对照（¥4.91），原因是**缓存温度**而非 token 数——对照
的 prompt 与归档 MR run 逐字节相同（cache hit **96.5%**），处理的 prompt 是新文本（cache hit **76.7%**，
只剩同 run 内四次重复命中的那部分）。机制量是 prompt token（−14.22%），不是这一对被缓存温度污染的钱数。

**落点**：`evidence/longmemeval/compact-rendering-retest.json`；`04` §236.361、`07` §58、`03`、`10` §19；
cortex `docs/AUDIT-EVIDENCE-DENSITY.md` 追加「Re-tested on the registered generation」段。
