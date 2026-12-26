# 预登记：读者在 `knowledge-update` 路由上开启 thinking（`KU`，第 166 轮）

**Status:** decided — run `51830920525`（第 166 轮，2026-12-25）；已由 run `51833999963` 全量 500 × 4 确认（第 167 轮，§8）。登记写于派发前。单一变量：`thinking` 从
`multi-session+temporal` 变为 **`multi-session+temporal+knowledge-update`**，`capability=KU` 的
72 题 × 4 轮配对；对照为归档注册臂 `51813616563`。英文正本是
`cortex/docs/PREREGISTRATION-KU-THINKING.md`。

## 0. 一句话

注册臂 `51813616563` 上 `KU` 读 **89.24%** pooled（64.25 / 72；逐轮 64 / 64 / 65 / 64），是五项能力里
最低，且它是唯一不在读者 `thinkingRoutes`（`multi-session+temporal`）里的路由。该产物里 8 道 `KU` 错题
都是一个形状——窗口里带着**更晚**的那句话，读者却回答**更早**的那个值。本预登记问：只给
`knowledge-update` 路由打开读者 thinking，能否在**零 prompt token 成本**、可测的 completion 成本下抬起
`KU`。

## 1. 既有读数（都不是本轮结果）

| 事实 | 读数 | 出处 |
| --- | --- | --- |
| 注册臂 `KU` | pooled **64.25 / 72 = 89.24%**（64 / 64 / 65 / 64） | run `51813616563`，`evidence/longmemeval/categories.json` |
| 该臂的 `KU` 错题 | **6 条稳定**（0/4：`6a1eabeb` `852ce960` `69fee5aa` `a2f3aa27` `ba61f0b9` `07741c45`）+ **2 条摇摆**（`89941a93` 1/4、`ce6d2d27` 2/4），另有 1 条摇摆但首轮正确（`f685340e` 2/4）。8 条全部是**陈旧值选择**：更晚的陈述在已交付窗口里，读者回了更早的值 | `evidence/longmemeval/ku-thinking-case.json`（由产物 `ablation.featureCorrectByRun` 与 `questions[]` 导出） |
| 220 题配对上的读者 thinking 开关 | 全路由 `enabled` `41196814139` 对 `disabled` `41196801892`：`TR` 27→31（+3）、`KU` 29→31（32 题里 +2）、`MR` 23→24（+1），但 `IE` 88→74（−14）、`ABS` 29→28（−1）。按路由的开关（`multi-session+temporal`）由此采纳；`KU` 留在了 disabled，从未有过 `KU` 单独的读数 | 跟踪报告 §9.148 / §9.151（runs `41196801892`、`41196814139`、`41218182053`） |
| 开关的 token 代价 | 该 220 题配对 completion 44,668 → 244,885（仅 `enabled` 臂），prompt 持平（6,327,996 → 6,322,029）；按路由臂为 244,885，即每个 thinking 调用约多 **750** completion token | 跟踪报告 §9.151.4 |
| `KU` 合同本来就写了规则 | `knowledge-update` 文本：*"Use the evidence with the latest date in the evidence that is consistent with the time qualifier in the question. … If it asks for the current or most recent value, reply with the later one."* | `packages/cortex-memory/src/prompt.ts` |
| 偏好路由已生效（本轮核验，不是缺口） | `runBenchmark` 在系统声明 `answerPreference` 时走它；臂包装器转发所有 `answer*` 成员；产物里的 `route: flat` 是共享房间名，不是缺合同（`PREREGISTRATION-PREFERENCE-ROUTE.md` §3，runs `45297492685` / `45314580164` 已 decided） | `benchmark.ts` / `bench-memory-arm.ts` / `memory.ts` |

220 题读数是 32 道 `KU` 上的**单轮抽样**，是本路由上唯一的先验；只作为方向与成本引用，不作为预测靶。

## 2. 设计

| 字段 | 对照（归档） | 处理 |
| --- | --- | --- |
| `thinking` | `multi-session+temporal`（注册值） | **`multi-session+temporal+knowledge-update`** |
| 其余臂字段 | `tools/arm-config-baseline.json` 逐字 | 逐字相同，由派发脚本显式声明 |
| 人群 | 同样 72 道 `KU` 题 × 4 轮（`limit=0`、`ablation_runs=4`） | 同 |
| 读者 / 判官 | `deepseek-chat` / `deepseek-chat`（判官固定） | 同 |
| 臂 | 注册臂 `51813616563`（head `06330e61`、compact 合约、35,000 `multi-session` 房间） | 派发 head 的 `packages/`、`.github/` 与渲染工具逐字节相同；产物自带 sha |

声明偏离：`reader.thinkingRoutes`（派发脚本从 `thinking` 输入自动推导声明）。prompt 不变：`thinking`
是读者选项而不是 prompt 输入，72 条 prompt 的 `promptDigest` 必须与对照逐字节相同。

## 3. 算术预测

| 量 | 预测 | 依据 |
| --- | --- | --- |
| `KU` pooled 正确 | **67.25 – 69.25 / 72（93.4% – 96.2%）**，点估计 **68.25** | 220 题配对在 32 道 `KU` 上测到 +6.25 点，按 72 题外推 +4.5 题；失败解剖给上限 8 题、下限 0 |
| `S1`（若全量采纳） | **+0.6 ~ +0.9 点**（93.25% → ~93.9–94.2%） | 四轮均值差 ÷ 5 |
| `KU` 每题的 prompt token | **不变**（1.00x） | thinking 记在 completion；§9.151.4 实测 prompt 列持平 |
| `KU` 每轮的 completion token | **+~750**（每题每轮约 2.6 次调用） | §9.151.4 |
| 花费 | **~7 CNY**（双侧，feature + baseline，guard 费率）；上限 15 CNY | 注册配对 18.92 CNY 的 14.4% + ~4.5 CNY thinking completion |
| 墙钟 | ~15–25 分钟 | 50 分钟配对的 14.4% × 2.08 倍 thinking 比率 |

判据不按预测值卡死：220 题样本是单轮、32 题的，且 `KU` pooled 四轮本身有散布（对照 64–65）。

## 4. 判据

在 72 道 `KU` 题上对 `51813616563` 的同 72 题读；pooled = 四轮平均。

| # | 判据 | 阈值 | 判定 |
| --- | --- | --- | --- |
| **K1**（机制） | 72/72 `promptDigest` 与对照相同；`memoryArmConfig.reader.thinkingRoutes` 读 `["multi-session", "temporal", "knowledge-update"]`；偏离已声明 | 精确 | 任一失败：读数作废，不是负结果 |
| **K2**（准确率） | pooled `KU` 差 | **≥ +3.0 题**（+4.2 点，64.25 → ≥ 67.25） | ≤ +1.0：否决；1.0–3.0：同载荷再确认一次 |
| **K3**（稳定性） | 6 条稳定错题（0/4）里至少 **3 条**在 ≥ 3/4 轮转正 | 真机制应移动稳定错题，而不是摇摆题 | K2 过但本条不过：记为仅摇摆收益，不采纳 |
| **K4**（成本） | `KU` 每题每轮 prompt token ≤ 对照 **1.05x**；completion ≤ **+1,200**；feature 侧花费 ≤ **15 CNY** | 由 §3 算术 | 不过：即使 K2 过也不采纳 |
| **K5**（人群） | 题数 72；4 轮；只跑 `capability=KU` | 精确 | 不过：作废 |

**采纳规则（K1–K5 全过）**：把 `tools/dispatch-cortex-memory-ab.py`（`INPUTS`）与
`benchmark-cortex-memory.yml` 默认值的 `thinking` 改为 `multi-session+temporal+knowledge-update`，
同步 `docs/PREREGISTRATION-CORTEX-MEMORY-ARM.md` §10.3，并把读数回填本题。**`S1`–`S5` 与证据文件要等
一次同 head 的 500 题 × 4 轮全量确认之后才移动**（已发布行是 500 题口径，72 题子集不能替代）；全量确认
只有在本次通过后才派发。

**否证条款**：K2 ≤ +1.0 → `thinkingRoutes` 退回注册的两条路由，在 `RETRACTIONS.md` 记录为什么一个推理
开关没有在一个推理形状的能力上产生读数；没有新机制就不再重试 `KU` thinking。K2 在 1.0–3.0 → 同载荷
再确认一次，此前不写超出「不确定」的结论。每臂一次派发。

## 5. 成本与派发

```
python3 tools/dispatch-cortex-memory-ab.py \
  --set capability=KU \
  --set thinking=multi-session+temporal+knowledge-update \
  --budget 15
```

对照是归档产物 `51813616563`；不再派新对照（臂、读者提供方、判官、prompt 都是注册值，head 只差文档）。
归档产物下载一次后离线重读，0 CNY。

## 6. 本预登记有意不做的事

- **其它能力**：`capability=KU` 限定人群；同时触及 `flat` 或 `assistant` 的 `thinking` reach 就是上面
  220 题里 `IE` 的损失，不属于本登记。
- **改 prompt**：`knowledge-update` 块已经写了读者违反的规则；本实验只测读者在开推理时能否应用它，不
  把 prompt 改动混进同一次派发。
- **`reviewPass: 'supersede'`**：gated/off 且家族已关闭；`50624272704` 里的 +4.75 `KU` 子群只在跟踪
  报告中引用（result 已记录），不在此重开。


## 7. Outcome

run **`51830920525`** 于 head `1e5649e5` **success**（72 题 × 4 轮、`capability=KU`、
`thinking=multi-session+temporal+knowledge-update`、判官固定 `deepseek-chat`；派发脚本声明偏离
`capability`、`judge`、`thinking`）。配对花费：刊例两侧 **1.675 CNY** + 判官 0.057 = **1.732 CNY**
（上限 15）。**K1–K5 全过，采纳规则触发。**

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| **K1** 机制 | 72/72 `promptDigest` 相同；路由表含 `knowledge-update`；偏离已声明 | **72/72 相同**（`promptChars` 均值 22,020.0 两侧一致）；`["multi-session", "temporal", "knowledge-update"]`；已声明 | pass |
| **K2** 准确率 | pooled `KU` 差值 ≥ +3.0 题 | **64.25 → 70.75 / 72**（+26 题、+9.03 点；89.24% → 98.26%） | pass |
| **K3** 稳定性 | 6 条稳定错题中 ≥ 3 条在 ≥ 3/4 轮转正 | **5/6**（`6a1eabeb`、`852ce960`、`69fee5aa`、`ba61f0b9` 4/4；`a2f3aa27` 3/4；`07741c45` 0/4） | pass |
| **K4** 成本 | prompt ≤ 1.05x；completion ≤ +1,200/题/轮；feature 侧 ≤ 15 CNY | 5,040.3 prompt token；540.6 completion token；feature 侧 **1.479 CNY** | pass |
| **K5** 人群 | 72 题、4 轮、仅 `KU` | 72、4、仅 `KU` | pass |

- **逐轮**：处理 `70 / 71 / 71 / 71`，对照 `64 / 64 / 65 / 64`。题级多数票 `63 → 71`：8 条转正、0 条回退
  （McNemar 精确 p = 0.0078）。转正：`6a1eabeb` 0→4、`852ce960` 0→4、`69fee5aa` 0→4、`ba61f0b9` 0→4、
  `a2f3aa27` 0→3、`89941a93` 1→4、`ce6d2d27` 2→4、`f685340e` 2→4。仍错：`a2f3aa27`（3/4，首轮仍答
  `1,250`，因为后文的 "close to 1,300" 没有给出确切数）与 `07741c45`（0/4，鞋架那句被读成计划）。
- **机制**：与 `51813616563` 的配置差只有 `reader.thinkingRoutes` 与两个 census 计数（`admission`、
  `selfIndex`，都是 72 题面板的函数）；72 条 prompt 逐字节相同。两 head 都显式传六路由房间表
  （`multi-session: 35,000`，其余 `24,000`），故 §13.385 在两头之间的采纳不改变有效臂。
- **采纳**：`cortex/docs/PREREGISTRATION-CORTEX-MEMORY-ARM.md` §13.386 —— `INPUTS["thinking"]`、工作流
  默认值与 §10.3 `readerThinking` 条目移到三路由；`tools/arm-config-baseline.json` 的 `dispatch.thinking`
  随之移动并在 `note` 记录 `memoryArmConfig` 仍描述 `51813616563` 的两路由臂。`S1`–`S5` 与证据文件在
  全量 500 × 4 确认落地前保持 **93.25%** / **5,939** 不动。

## 8. 全量 500 × 4 确认

§7 点名的全量确认已落地：run `51833999963`（head `bf9a48fc`，500 题 × 4 轮，判官 pin `deepseek-chat`，
`--budget 20`），对照同为 `51813616563`。

| 判据 | 阈值 | 实测 | 判定 |
| --- | --- | ---: | --- |
| `S1` pooled | ≥ 91.0% | **94.55%**（1,891/2,000；逐轮 `472 / 476 / 471 / 472`，对照 93.25% / `463 / 465 / 470 / 467`） | pass |
| `K2` 500 题内 72 道 `KU` | pooled `KU` 差值 ≥ +3.0 题 | **257 → 282 / 288**（89.24% → 97.92%，+8.68 点，+25 题） | pass |
| `K3` 稳定性 | 6 条稳定错题 ≥ 3 条保持转正 | 5 条保持（`6a1eabeb`、`69fee5aa`、`ba61f0b9` 4/4；`a2f3aa27` 4/4；`852ce960` 3/4；`07741c45` 0/4） | pass |
| `K4` 成本 | prompt ≤ 1.05x；completion ≤ +1,200；feature 侧 ≤ 15 CNY | **5,946.7** prompt token（5,939.1，+0.13%）；**814.0** completion（745.1，+68.9）；feature+判官 **8.36 CNY**（7.92，+0.44） | pass |
| `K5` 人群 | 500 × 4，全能力 | 500、4、`IE`/`MR`/`KU`/`TR`/`ABS` | pass |

- **机制**：500/500 `promptDigest` 相同，平均 `promptChars` 两侧一致（24,912.6）；`memoryArmConfig` 差仅
  `reader.thinkingRoutes` 与 `selfIndex` census 计数。
- **增益来源**：500 题题级变动 19 上 / 10 下（McNemar p = 0.136）；四处未改读者调用的能力 11 上 / 9 下
  （p = 0.82，轮次抽样），`KU` 单格 **8 上 / 1 下，p = 0.039**（多数票 65 → 71）。唯一回退 `41698283`（4 → 3）。
- **替换矩阵读数**：`S1` 93.25% → 94.55%、`S2`（`KU`）89.24% → 97.92%、`S3`（`MR`）89.46% → 89.05%、
  `S4`（`TR`）94.29% → 94.88%、`S5` 100% 不变、`C1` 5,939 → 5,947；三件证据与
  `tools/arm-config-baseline.json` 从 `51833999963` 重读（§13.387）。
