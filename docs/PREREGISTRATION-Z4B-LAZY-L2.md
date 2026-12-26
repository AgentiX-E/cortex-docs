# 预登记：`Z4B` lazy L2 端到端重派（三路由 + 35,000 房间下的注册臂配对，第 168 轮）

**Status:** decided — run `51877707958`（第 168 轮，2026-12-26）：合法重派、非劣通过（94.60% 对
94.55%，题级 p = 0.8506），未达采纳门槛（`C1` 6,976 > 6,000）；产品默认保持 `off`，见 §8。登记写于
派发前；唯一臂变量 `CORTEX_MEMORY_L2_SUMMARIES=model`（`off` 是注册值）。

## 0. 一句话

第 155 轮 `Z4`（`PREREGISTRATION-Z4-LAZY-L2.md` §6.1）因处理 run 审计 `budget` 失败（场景导航块未从
房间扣减，121 题超 `multi-session` 房间）与 guard 合计 105.47 > 90 判 fail；修复 `47ee50a0` 之后
从未有合法读数。现在注册臂已迁到三路由 thinking + 35,000 `multi-session` 房间（`51833999963`，
`S1` 94.55%、`C1` 5,947、`MR` 89.05%），`MR` 是当前最大能力缺口；本登记在**当前注册配置**上做一次
合法的 lazy L2 `model` 处理 run，与已付基线配对，回答「lazy L2 场景导航能否在合法房间扣减下抬起
`MR` 而不拖累总体」。

## 1. 既有证据（都不是本轮结果）

| 事实 | 读数 | 出处 |
| --- | --- | --- |
| 旧 `Z4` 配对（两路由、48,460 房间，**审计失败、不合法**） | 对照 `51604695468` pooled 93.25%（1,865/2,000）→ 处理 `51613965703` 94.40%（1,888/2,000）：**+1.15pp（+23）**；按能力 `MR` 89.67% → **92.56%**（+2.89，+14）、`KU` +1.04（+3）、`TR` +0.79（+4）、`IE` +0.33（+2）、`ABS` 0；题级 17 上 / 5 下（p = 0.0169） | `evidence/z4-lazy-l2/run-51604695468.control-summary.json`、`run-51613965703.treatment-summary.json`（本轮 0 CNY 重算） |
| 旧 `Z4` 处理 run 的失败点 | 审计 `budget`：`121 over budget, e.g. 0a995998 (54401 > 48460)`、`multi-session 54461/48460 = 112.4%`；guard 口径合计 105.474384 > 90 | `evidence/z4-lazy-l2/run-51613965703.treatment-audit-failure.txt`；修复 `47ee50a0` |
| 旧处理 run 的 L2 用量 | `questions` 484（= `MR` 121 × 4 轮）、`sessions` 22,396、`lines` 16,820、`dropped` 5,576、`reused` 16,797、摘要调用 **5,599**、`chars` 8,204,700、guard 预留 40.98 CNY、failures 全 0 | `evidence/z4-lazy-l2/run-51613965703.treatment-l2-census.json` |
| 当前注册基线 | 三路由 thinking（`multi-session+temporal+knowledge-update`）、`multi-session` 35,000 / 其余 24,000、`l2Summaries=off`：`S1` **94.55%**（1,891/2,000）、`KU` 97.92%、`MR` **89.05%**、`TR` 94.88%、`IE` 96.00%、`ABS` 100.00%、`C1` **5,947**、completion 814.0/题/轮 | run `51833999963`，`evidence/longmemeval/categories.json`、`cost.json`；§13.387 |
| 代码等价 | `bf9a48fc..9e87a97e` 在 `packages/` 下只改 `cortex-eval/src/acceptance.ts`（验收文案）与 `cortex-memory/test/browser/manual-run.json`（测试元数据）；**产品代码同字节** | `git diff bf9a48fc 9e87a97e --stat` |
| 房间扣减契约已修 | `CortexMemory` 以 `blockCeiling = min(blockChars, routeRoom − 3)` 预留并把 `evidenceRoom = routeRoom − blockCeiling − 2` 传给 multi-session 组装；空块按原房间重装；21 个 `layer-navigation` 测试 | `47ee50a0`；本轮本地复跑 4 文件 75 tests 全过 |

旧 `Z4` 的 +1.15pp 只作方向先验（审计失败、旧配置、旧房间），**不是**本轮预测靶：当时 `MR` 是唯一
明显受益格，而 `MR` 正是当前唯一不足 90% 的能力；本轮要问的是在 35,000 房间、块扣 6,000 之后是否
仍成立。

## 2. 本轮臂与配对（派发前写死）

| 项 | 对照（已归档注册基线） | 处理（本批唯一付费 run） |
| --- | --- | --- |
| run / 头 | `51833999963` / `bf9a48fc` | 派发时 cortex master head（`9e87a97e`）；产品代码同字节 |
| 臂 | `l2Summaries=off`（注册值） | **`l2Summaries=model`**（`CORTEX_MEMORY_L2_SUMMARIES=model`） |
| 其余臂配置 | `tools/arm-config-baseline.json` 逐字：三路由 thinking、35,000/24,000×5 房间、`resolution=layered`、`relevanceSignal=self-index`、`relevanceTopK=256`、`promptContract=evidence-blocks-unsourced`、`ask=verbatim-acts`、`lexicalWeighting=flat`、`lexicalAnalysis=none`、`judge.source=pinned` | 逐字相同；派发脚本声明偏离 `['judge','l2Summaries']` |
| 人群 | 500 题 × 4 轮（`limit=0`、`ablation_runs=4`、`capability=all`） | 同 |
| 读者 / 判官 | `deepseek-chat` / 判官 pin `deepseek-chat` | 同（`CORTEX_JUDGE_MODEL=deepseek-chat`） |
| L2 producer | — | `model`，注入 `featureLlm`（`deepseek-chat`，由 `resolveReaderIdentity` 解析）；参数全部取产品默认：`blockChars=6000`、`lineChars=160`、`concurrency=4`、`transcriptChars=12,000`、`turnChars=1,500`、`completionTokens=240`、`temperature=0`；quota `maxCalls=13,000`、`maxCostCny=90`（guard 预留 0.00732 CNY/call） |
| 房间 | multi-session 35,000 / 其余 24,000 | 同；块扣减后证据房间 **28,998**（= 35,000 − 6,000 − 2） |
| 预算 | 已付（不重复计入本批） | `--budget 25`；运行期 `CORTEX_SPEND_CAP_CNY=25`（published 0.2/2/3 口径，派发前设置、结算后删除） |

L2 块按 `layer-navigation.ts` 打印 `SCENE NAVIGATION:` + 每交付会话一行（`Session N: <summary>`，行
≤160 字符，块 ≤6,000 字符），置于 multi-session prompt 顶部；仅该路由受影响（379 道非 multi-session
题不经过 `#promptSessionAware`）。

## 3. 机制与合法性检查（读数前冻结）

- **M1（prompt 字节）**：非 `multi-session` 的 379 题 promptDigest 与 `51833999963` **逐题相同**（379/379）。
- **M2（配置差）**：两产物 `memoryArmConfig` 展平后差集只允许 `l2Summaries`（off→model）与随动计数
  （`selfIndex.*` 与 L2 census）；`judge.source` 两侧均 pinned `deepseek-chat`。
- **M3（审计）**：处理 run 的审计 `budget` 通过——全题 `deliveredPromptChars ≤ 35,000`，`multi-session`
  不超房间；L2 census 的 `failures` 四类计数如实报告（非 0 时给出类别）。
- **M4（census）**：`benchmark-l2-census.json` 记录 `questions`、`sessions`、`lines`、`dropped`、
  `reused`、`calls`、`chars`、`costCny`、`producer`、`blockChars`、`lineChars`。

## 4. 判据（派发前写死）

| # | 判据 | 门槛 | 未过后果 |
| --- | --- | --- | --- |
| **Z4B-a** | 合法性：run `success`，M1–M4 全部成立，配对照 `51833999963` | 逐字成立 | 读数作废，不事后改判 |
| **Z4B-b** | 成本：处理 run **增量** guard 2/8 口径 ≤ **¥90**（本批新增；对照复用已付基线）且 published 口径双报 | 成立 | 超支记 `Z4B = fail`，不重派 |
| **Z4B-c** | 精度非劣：pooled `S1` ≥ 94.55% − 1.0pp = **93.55%** | 成立 | `Z4B = fail`，L2 模型路径不进入候选，产品默认保持 `off` |
| **Z4B-d** | 采纳门槛：delta > 0 且题级 McNemar（pooled 4 轮）双侧 **p < 0.05**，**且** `C1 ≤ 6,000` | 成立 | 只记录权衡（不移动默认）；若精度过而 `C1` 超，另登记成本修订 |
| **Z4B-e** | 契约：同 head CI `Verify` 全绿（含 75 个 L2 测试与擦除/隔离 11 表面）；`forget()` 后 `held=0` 不改 | 成立 | 不得接入 prompt |

本轮**不**以旧 `Z4` 的 +1.15pp 作预测靶；报告实际 `S1`/分能力/`MR` 变动、cache 命中、`C1` 与成本。

## 5. 成本预估（派发前）

- 摘要调用数：旧 `Z4` 实测 5,599 次（`MR` 121 题 × 4 轮，去重后每次一 call）；旧证据房间
  42,458 字符 → 新 28,998（68.3%）→ 预计 **~3,800** 次（区间 3,500–4,400）。按旧实测每 call
  ~520 prompt + ~95 completion token：published ≈ **¥5.0–5.8**，guard 预留 ≈ ¥26–32。
- 答案侧 prompt：受 35,000 房间约束，token 量与对照 11.89M 相当；块置顶使 multi-session 前缀缓存命中
  下降（旧对照 97.3% → 旧处理答案侧约 89.8%），答案侧 published 约 **¥8.5–9.5**。
- 合计 published：baseline 侧 ~1.7 + feature 侧 ~14–15.5 + 判官 ~0.4 ≈ **¥16–18**；guard 2/8 口径
  约 **¥48–56** ≤ ¥90。
- 运行期硬上限 `CORTEX_SPEND_CAP_CNY=25`（published 口径；对应 guard ~74 的最坏边界，仍 < 90）；
  派发 `--budget 25`（诚实值：投影工具不计 L2，只打印答案侧投影 13.23）。

## 6. 不做什么

- 不重派对照 run（复用已付注册基线），不派 `extractive` 臂（若 `model` 失败再按 0 CNY 抽取式另议）。
- 不改产品默认（`l2Summaries` 默认 `off`，`createModelSessionSummarizer` 保持 opt-in）；不改任何 L2
  参数（块/行/配额/提示词全部取注册默认）。
- 不重派 `P1`/`V2`，不做全量 ingest L2，npm 发布保持冻结。

## 7. 派发前检查

1. 两仓已推送；cortex 头 `9e87a97e` 的 CI `Verify` 已绿（第 167 轮终态）。
2. `CORTEX_SPEND_CAP_CNY=25` 已设（仓库变量，派发后删除）；`CORTEX_MEMORY_L2_SUMMARIES` 现为 `off`。
3. 派发命令：`CORTEX_JUDGE_MODEL=deepseek-chat CORTEX_MEMORY_L2_SUMMARIES=model python3 tools/dispatch-cortex-memory-ab.py --budget 25`。
4. 先 `--dry-run` 不适用本脚本（无 dry-run 开关）；投影 13.23 ≤ 25 由脚本门校验。
5. 派发后记录 run id、head、变量状态；结算后拉产物并核对 M1–M4。


## 8. 结果（第 168 轮回填）

- **run `51877707958`**（head `9e87a97e`，500 题 × 4 轮，判官 pin `deepseek-chat`，声明偏离
  `['judge','l2Summaries']`，`--budget 25`，运行期 `CORTEX_SPEND_CAP_CNY=25`）：**success**（58m35s，22
  步全绿，含 `Audit the artifact against itself` 与 `Read the artifact against the registration`）；派发
  后已删除 `CORTEX_SPEND_CAP_CNY`。对照为已归档注册基线 `51833999963`（未重复支出）。

| 指标 | 对照 `51833999963` | 处理 `51877707958` | 差值 |
| --- | ---: | ---: | ---: |
| pooled 准确率 | 94.55%（1,891/2,000） | **94.60%**（1,892/2,000） | **+0.05 点 / +1** |
| 逐轮正确 | 472 / 476 / 471 / 472 | 473 / 474 / 474 / 471 | — |
| 题级多数票（≥3/4） | 477 | 477 | 0 |
| `MR` | 89.05%（431/484） | **90.50%**（438/484） | +1.45（+7） |
| `IE` | 96.00%（576/600） | 94.83%（569/600） | −1.17（−7） |
| `KU` | 97.92%（282/288） | 98.61%（284/288） | +0.69（+2） |
| `TR` | 94.88%（482/508） | 94.69%（481/508） | −0.20（−1） |
| `ABS` | 100.00%（120/120） | 100.00%（120/120） | 0 |
| `C1` prompt token/题/轮 | 5,946.7 | **6,976.3** | +1,029.6（+17.3%） |
| cache 命中（feature） | 96.7% | 83.6% | −13.1 点 |
| completion token/题/轮 | 814.0 | 1,018.5 | +204.5（+25.1%） |
| feature calls | 2,024 | 6,954 | +4,930 |

- **机制与合法性（M1–M4 全成立）**：非 `multi-session` 的 **379/379** 题 `promptDigest` 与对照逐题相同；
  `multi-session` 121 题按构造不同；`memoryArmConfig` 展平后差只有 `l2Summaries`（off→model）与
  `selfIndex` census（`embedCalls` 9,864→9,660、`embedTexts` 505,918→495,771、`memoHits`
  235,558→245,705）；全题 `deliveredPromptChars` ≤ 35,000（`multi-session` 最大 34,983），审计
  `budget` 通过、0 题超房间；`benchmark-l2-census.json`：questions 484、sessions 19,736、lines 16,648、
  dropped 3,088、reused 14,802、**calls 4,934**、chars 7,485,161、quota 预留 36.1169 CNY、
  failures 全 0。
- **归因**：题级 13 上 / 15 下（McNemar 双侧 **p = 0.8506**）；`MR` 8 上 / 5 下（p = 0.5811；多数票
  108→110；3 道 0/4 转正 `gpt4_a56e767c` 0→4、`1a8a66a6` 0→3、`a1cc6108` 0→4，另有 `92a0aa75`
  4→0）；`IE` 1 上 / 7 下（p = 0.0703）发生在**字节相同**的 prompt 上，是重复抽样噪声；`KU` 2 上 /
  0 下、`TR` 2 上 / 3 下同样未改 prompt。总体 +1（池化）与 `MR` +7（池化）都在噪声内。
- **成本**：整 run published（0.2/2/3 含缓存）**15.1448 CNY**（feature 13.0198、baseline 1.7193、判官
  0.4057；对照 10.0718），即 **+5.0730 CNY / +50.4%**；guard 2/8 **51.0307 CNY**（feature 44.2012、
  baseline 6.3837、判官 0.4458；对照 43.6660），≤ 90 上限；每正确题 prompt token 7,374.5 对
  6,289.5（+17.2%）。70 次调用触到输出上限（0.65%；对照 0），为摘要调用 240 completion 上限所致，
  不改变块语义（行仍夹到 160 字符）。
- **判据判定**：

| # | 判据 | 实测 | 判定 |
| --- | --- | --- | --- |
| **Z4B-a** | run success、M1–M4、配对 `51833999963` | 全成立（379/379、配置差仅 `l2Summaries`+census、审计通过、census 在） | **pass** |
| **Z4B-b** | 增量 guard ≤ ¥90 | **51.0307** | **pass** |
| **Z4B-c** | pooled ≥ 93.55%（非劣） | **94.60%** | **pass** |
| **Z4B-d** | 采纳：delta > 0、题级 McNemar p < 0.05 且 `C1 ≤ 6,000` | delta +0.05、**p = 0.8506**、`C1 = 6,976` | **fail** |
| **Z4B-e** | 契约测试 / CI 绿 | head `9e87a97e` Verify 绿；75 个 L2 测试与 11 表面擦除测试不改 | **pass** |

- **结论**：`Z4B` 合法但**不采纳**——在 35,000 房间（证据 28,998）的扣减契约下，lazy L2 `model` 只给
  pooled +0.05（p = 0.85），`MR` +1.45 也未达题级显著（p = 0.58），同时 `C1` 6,976 超过 6,000、每正确题
  prompt token +17.2%、published +5.07 CNY。产品默认保持 `l2Summaries=off`（模型 producer 仍 opt-in），
  **该轴按同一形态关闭，不重派**；旧 `Z4` 的 `MR` +2.89 先验没有在房间扣减后复现到显著（+1.45，
  p = 0.58）。证据 `cortex-docs/evidence/z4b-lazy-l2/`。
