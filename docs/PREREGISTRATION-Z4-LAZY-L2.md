# 预登记：`Z4` 分层交付与成本（lazy L2，触达数 `k` 先实测）

**Status:** 已登记并已回填样本结果（2026-12-24，**付费派发前写死**）。本文件登记前已完成唯一一项 0 CNY 实测（`k`
与成本算术）；50 会话保真度小样（硬上限 **¥2**，已获用户批准）在本文件登记后派发；端到端 lazy L2
派发已于 2026-12-24 获用户明确批准（「批准 L2 端到端 lazy 派发。P1 保持冻结。」），预算声明见 §3.1，
派发结果待回填 §6。

## 0. 一句话

`Z4` 是"分层交付与成本"：把 L2 会话摘要从"对 23,867 个会话全量预生成"改为"只摘要每题检索触达的
`k` 个会话"，先零成本实测 `k`，再用 50 会话小样决定模型 producer 是否优于零成本抽取式，最后才谈任何
端到端付费派发。判据不新造指标：成本按本仓保守 guard 费率与公布费率同时报；保真度用确定性
term recall / number recall，不引入第二个裁判模型。

## 1. 零成本实测：lazy 触达 `k`（已完成，0 CNY）

- **协议**：`cortex/tools/measure-lazy-reach.mjs`；本地 LongMemEval-S 全 500 题，每题对 haystack 建
  产品 `SearchIndex({ channels: ['lexical'], k: 64 })`，取 top-64 轮次，映射回 session；
  `touched` = 命中轮次的不同会话数，`delivered` = 在 24,000 字符房间、单轮 400 字符截断下能按序印出的
  不同会话数；0 次模型调用。
- **人口**：500 题 / 23,867 会话实例 / 246,750 轮；每题平均 47.73 个会话（p50 48、p90 52、max 62）。
- **读数（冻结）**：

| 量 | mean | p50 | p90 | max | 去重 session id | guard 费率 (2/8) | 公布费率 (2/3) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| touched | **23.15** | 24 | 28 | 36 | 10,316 | per-question 84.744 / 去重 75.513 CNY | 73.167 / 65.197 CNY |
| delivered | **23.03** | 24 | 28 | 36 | 10,268 | 84.297 / 75.162 CNY | 72.781 / 64.894 CNY |

- 单会话计价：2,860 prompt + 200 output token；guard `(2860×2 + 200×8)/1e6 = 0.00732 CNY`，公布
  `(2860×2 + 200×3)/1e6 = 0.00632 CNY`。`k≈23` 意味着 lazy 真实成本约 **¥65–85**，不是 `k=3–5`
  假设下的 ¥9–16；仍比全量 ingest 349.4 CNY（glm-4.6）/150.84 CNY（DeepSeek 公布）低约 2–4 倍。
- **结论**：lazy 是唯一可讨论的付费形状；全量 ingest 继续拒绝。原始逐题读数存
  `evidence/lazy-reach/lazy-reach-500.json`。

## 2. 50 会话保真度小样（已批准，硬上限 ¥2）

- **处理**：`cortex/tools/l2-summary-sample.mjs`（`l2-summary-sample.yml` 手工 dispatch）。从去重
  19,195 个 session id 排序后等间隔取 50 个（确定性、跨能力）；`deepseek-chat`；系统提示保留事实/
  姓名/数字/日期/地点/偏好、≤120 词；transcript 截 12,000 字符、每消息 1,500 字符；`maxCompletionTokens=240`；
  摘要存 1,200 字符上限。
- **预算门**：`createUsageTally` + `llms4olDeepSeekRates`（guard 2/8）+ `estimateTokenUpperBound` +
  `canAffordCall`，预算参数 **2 CNY**；估算触顶即停、不重试、不自动重派。dry-run 最坏估算 50×0.007236 =
  **0.3618 CNY**，远低于硬上限。实际公布费率按 2/3 另算并同时报告。
- **指标**：`termRecall`（去停用词、去纯数字、长度≥3 的 token 覆盖）与 `numberRecall`（数字字面量覆盖），
  模型摘要 vs 同一 50 会话、同一字符上限的 `extractiveSessionSummary` 成对比较。
- **判据（派发前写死）**：

| # | 判据 | 门槛 | 未过后果 |
| --- | --- | --- | --- |
| **Z4-S-a** | 50 个会话全部完成，实付（guard 计账）≤ **2 CNY** | 成立 | 样本作废，不重派；只记已付金额 |
| **Z4-S-b** | 模型平均 `termRecall` ≥ 抽取式 | 成立 | 产品路径继续只用抽取式 producer |
| **Z4-S-c** | 模型平均 `numberRecall` ≥ 抽取式 | 成立 | 同上；数字退化视为不可接受 |
| **Z4-S-d** | 逐会话 `finishReason`、prompt/completion token 全部入报告 | 成立 | 报告缺项不得进 `Z4` |
| **Z4-S-e** | 不在样本中调第二个裁判模型、不改动抽取式基线 | 成立 | 违反即读数作废 |

- 样本只是 producer 保真度读数，**不是** LongMemEval 精度读数，也不改变任何产品默认路径。

## 3. 端到端 lazy L2（2026-12-24 已获批准，声明见 §3.1）

端到端派发必须是：lazy（只摘要检索触达会话）、按 session id/内容摘要记忆化、producer 由 §2 判据选出、
挂载 `summaries`/`profiles` 擦除表面并开启 isolation。任何此类派发须事先单独报"预估 CNY、硬上限、
分片预算份额"并获明确批准。

| # | 判据 | 门槛 | 未过后果 |
| --- | --- | --- | --- |
| **Z4-E-a** | 同一代码、同一人群（500 题）、同一缓存状态与注册基线配对 | 逐字成立 | 读数作废 |
| **Z4-E-b** | 端到端 guard 口径总实付 ≤ 批前声明的硬上限（参考上界 90 CNY） | 成立 | 记超支，不事后改判 |
| **Z4-E-c** | 精度非劣：相对同臂无 L2 基线 ≥ −1.0pp（500 题） | 成立 | `Z4` 记 `fail`，产品路径保持抽取式 |
| **Z4-E-d** | 擦除/隔离契约在同次构建中成立（11 表面、`forget()` 后 held=0） | 成立 | 不得接入 prompt |

### 3.1 本轮派发声明（2026-12-24，派发前写死）

- **批准**：用户明确批准「L2 端到端 lazy 派发。P1 保持冻结。」；`P1` 继续冻结，`V2` 不重派。
- **代码与范围**：`cortex` 提交 `b688515b`（`feat(memory): wire the end-to-end lazy L2 scene navigation behind
  an opt-in arm`）。全 500 题 × 4 passes（`limit=0`、`ablation_runs=4`），注册臂配置不变，
  仅以仓库变量 `CORTEX_MEMORY_L2_SUMMARIES=model` 开启 L2 场景导航（`producer=model`，DeepSeek
  `deepseek-chat`，isolation 固定作用域）；另派同树同范围 `l2Summaries=off` 的对照 run 作为同臂无 L2
  基线，两 run 以 run id 配对。分片：不分片（单 run），两个 run 共享预算。
- **预估金额**：对照 run 投影 **17.16 CNY**（注册渲染 500×4，按 `spend-baseline.json` 计）；处理 run
  基准同 17.16 + L2 按 50 会话样本公布费率 0.0040445 CNY/call × 去重触达 10,316 ≈ **41.73 CNY**
  （按守卫 2/8 费率上界 0.00732 × 10,316 = **75.51 CNY**），合计预估 **~77 CNY**，守卫口径上界
  **~92.7 CNY**（含基准）。
- **硬上限**：**总计 ≤ 90 CNY**（跨两个 run 的端到端 guard 口径实付）。执行：`CORTEX_SPEND_CAP_CNY`
  在对照 run 设为 90；对照 run 结算后，处理 run 的 fetch 级 cap 设为 `90 − 对照实付`；bench 内
  `createL2SceneNavigation` 配额 `maxCalls=13,000` / `maxCostCny=90`（覆盖去重 10,316 调用并给足余量）；
  派发脚本 `--budget 90`。触顶即停、不自动重派、不事后改判。
- **分片预算份额**：对照 run ≤ 20 CNY（预期 ~18），处理 run ≤ 70 CNY（预期 ~59，最坏触顶停在剩余上限）；
  总额 ≤ 90 CNY。

## 4. 本轮不做什么

- 不重派 V2、不恢复 P1、不派发全量 ingest L2。
- 不在未拿到样本前把模型 producer 接入产品默认路径。
- 不经由 API 猜 token：成本只以真实 usage 与冻结费率表结算。

## 5. 派发前检查

1. 两仓已推送且 CI 全绿；样本 workflow 的 YAML 合法。
2. `DEEPSEEK_API_KEY` 只从 Org secrets 注入，不入库。
3. 先 `--dry-run` 确认 `fits: true` 与最坏估算，再 dispatch；dispatch 后拉 artifact 记档，不超时重跑。
4. 任何超 ¥2 的做法停止并回报，不自行加额。


## 6. 派发回填（2026-12-24）

- run `51579486180`（`l2-summary-sample.yml`，head `4d7cf6c3`，输入 sessions=50、budget_cny=2、
  model=deepseek-chat）**success**；50/50 会话完成，`stopped=false`、`withinBudget=true`。
- 用量与花费：84,944 prompt + 10,779 completion token；guard 2/8 = **¥0.25612**，公布 2/3 = **¥0.202225**；
  低于硬上限 ¥2，未重派。
- 判据：Z4-S-a ✓（50 全完 / 0.25612 ≤ 2）；Z4-S-b ✓（term 0.2336 ≥ 0.1450）；Z4-S-c ✓（number 0.4136 ≥
  0.1900）；Z4-S-d ✓；Z4-S-e ✓。逐会话胜/负：term 38/12/0、number 37/4/9。原始证据
  `evidence/l2-summary-sample/run-51579486180.json`。
- 观察项：23/50 `finishReason=length`；实际单次 completion token 最高 547 > 请求 `max_tokens=240`，故后续
  任何硬上限不得把 240 当严格上界。结论仅限 producer 保真度，**不是** LongMemEval 精度读数；产品默认路径
  仍为抽取式，端到端 lazy L2 仍待 §3 单独报批。
