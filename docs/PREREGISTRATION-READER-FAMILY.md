# 预登记：读者家族的第二级（`R2`）

> 状态：**已登记，派发前写死**。阈值在派发之前写成；run id 在派发后回填到 §6。

## 1. 为什么换的是家族，而不是第四个同族模型

`R1` 之后，读者轴上已经花掉三次派发，**三次都在 DeepSeek 内部换**：`thinking` 开关（+4.35 总体）、
`v4-pro` non-thinking（−5.55）、`v4-pro` thinking（`MR` −3 题且作废）。而竞品按类别表的读数
（`evidence/longmemeval/synap-published-categories.json`）给出了一个这三次都没检验过的形状：

| 能力 | Synap | 我们（`S16`） | 差 |
| --- | ---: | ---: | ---: |
| multi-session | 91.7% | 83.47% | **−8.2** |
| temporal-reasoning | 97.7% | 93.70% | −4.0 |
| knowledge-update | 97.4% | 93.06% | −4.3 |
| single-session（三类合并） | 95.7–96.7% | 91.33% | −4.4 至 −5.4 |

**差距是均匀的（−4 至 −8），不是一处塌陷。** 机制缺失预测塌陷：某个能力掉队，其余不动。一个更弱的
读者预测的正是全线同步后移——同契约、同装配、同提示词，换一个更强的模型，每个能力各涨几点。

> **H2**：`MR` 的剩余差距是**读者家族**，不是读者版本。在同一批 121 题、同一份提示词字节、**同一个判官**
> 下，把读者换成 `zhipu:glm-4.6`，`MR` 会上升。

## 2. 这次为什么比 `R1` 多了一个变量，而恰恰是它让比较成立

`R1` 只改 `reader.model`，但**判官跟着读者走**：80.99% 是 `v4-pro` 判 `v4-pro`，对照是 `deepseek-chat`
判 `deepseek-chat`。两处改动一次比较，所以 −3 题既可能是读者更弱，也可能是判官更严。

这一轮的派发**改两个字段**：`reader.model`（`deepseek-chat` → `zhipu:glm-4.6`）与 `judge`（随读者 →
钉住 `deepseek-chat`）。第二个不是实验变量，它是**让第一个成为单一变量的那个动作**：

| 字段 | 对照（`S16` = `44017278305`） | 处理（`R2`） | 是否混淆 |
| --- | --- | --- | --- |
| `reader.model` | `deepseek-chat` | `zhipu:glm-4.6` | **实验变量** |
| `judge.source` / `judge.model` | `reader` / `deepseek-chat` | `pinned` / `deepseek-chat` | **否**：判官身份两个臂相同 |
| 提示词 | 装配器产物 | 同一装配器产物 | 否：`promptIdentity` 必须报 121/121 |

判官的**身份**（`providerId` + `model` + `temperature`）在两臂一致，`source` 从 `reader` 变 `pinned` 只是
记录它是被告知的而不是继承的。这是 `R1` 缺的那一格。

## 3. 判官钉住机制本身，在本轮之前是不可用的

`llm-factory.ts` 自 §13.312 起读 `CORTEX_JUDGE_MODEL`，`judge-audit.yml` 一直有输入，但
`benchmark-cortex-memory.yml`——**唯一会派发一对臂的工作流**——没有入口。本轮补上了两端，并让它们互检：

| 端 | 文件 | 测试 |
| --- | --- | --- |
| 工作流转发 `vars.CORTEX_JUDGE_MODEL` | `.github/workflows/benchmark-cortex-memory.yml` | `test_workflow_judge_pin.py` 前 4 条 |
| 派发器**每次**写该变量（空值 = 删除），命名时声明 `judge` | `tools/dispatch-cortex-memory-ab.py` | 同文件后 8 条 |
| 注册门禁把 `judge.source` 当第九个条件（注册值 `reader`） | `tools/readout-arm-run.py` | `test_registration_diff.py` 的计数与 `test_index_embedding_wiring.py` 的词汇表 |

**没有第三条的话，这次派发会在花完钱之后被门禁拒绝**（`S14` 的形状）；**没有第二条的话，上一次实验的
钉住会被下一次继承**，而产物会诚实地说 `pinned`——真实，但回答的是另一个问题。

## 4. 判据（四条，`R2.1`–`R2.3` 全部成立才算通过）

| 行 | 指标 | 阈值 | 推导 |
| --- | --- | --- | --- |
| **`R2.1`** | `MR` 配对净正确题数（四轮多数票） | **≥ +5 题** | 与 `R1.1` 同一阈值，不新设：它是 8.18 点差距的一半，也是本仪器在 121 题上的最小可判读量的 2 倍 |
| **`R2.2`** | 精确 McNemar p | **< 0.05** | 与 `S16`/`R1` 同一约定 |
| **`R2.3`** | 提示词同一性 | `identical = 121, differ = 0` | 读者更换不得改动一个字节 |
| **`R2.4`** | `MR` 拒答题数（多数票答案 = 弃权记号） | **≤ 5**（对照 **0**） | 见 §4.1 |

### 4.1 `R2.4` 的阈值在读数之前被更正过一次

登记时写的是「≤ 6（对照 3 的 2 倍）」，那个 3 来自 `R1` §5 的后果表。**它不是可测量的那个数。**
在等 `R2` 的过程中先用 `S16` 自己的产物把判据跑了一遍，得到两个事实：

| 事实 | 读数 |
| --- | --- |
| `S16` 的 121 道 `MR` 题里，多数票答案是弃权记号的 | **0** |
| `reader-rung.py` 自配对（`S16` vs `S16`） | 净 +0、`identical 121/121`、p=1（工具自检通过） |

「2 × 0」不是一个阈值，而是一个恒真式：对照为 0 时，任何「不超过 2 倍」的写法都允许 0。所以把它
改成一个**能从产物算出、且与 `R2.1` 对称**的数：**≤ 5 题**。理由不是「差不多」，而是——一个读者若
拒答超过 5 道题，它放弃的正确数就已经达到 `R2.1` 要求它净赚的全部（+5），于是「靠少答换准确率」这条
路在算术上被排除，不必再看分数。**这次更正发生在 `R2`（`44575952564`）完成之前，且不改动 `R2.1`–
`R2.3`。**

## 5. 后果表（派发前写，读数后执行）

| 读数 | 结论 | 动作 |
| --- | --- | --- |
| `R2.1`+`R2.2`+`R2.3` 成立、`R2.4` 成立 | **`MR` 的天花板是读者家族** | 用户手册增加「读者强度」一节，写明点数与账单；重述 SOTA 口径（我们的数字取自对比表里最弱的一个读者）；`M1` 增加第二级；下一步转向**产品侧**：读者注入的默认建议 |
| `R2.1` 不成立、`R2.2` 不显著 | **读者轴按两个独立家族关闭**（第三个否证） | 记入 `RETRACTIONS.md` §3；下一个候选是 20 道失败题的**判官审计**，而不是第五个读者 |
| `R2.3` 不成立 | **作废**（不是失败） | 装配器读到了读者身份字段；修完再派发 |
| `R2.4` 不成立 | **不采纳，即使准确率上升** | 与 `R1` §5 同一行 |
| 账单 > 70 CNY（上限按 §6.4 由 30 修正） | 按 `partial` 记录，超时按作废处理 | 派发前已把上界定在 30，§6.4 在任何读数前修正为 70 |

## 6. 成本与可行性（探针实测）

**探针**：run `44571308998`（`limit=3`、1 轮、`model=zhipu:glm-4.6`、判官钉住 `deepseek-chat`）。
它同时关掉了本待办表的第一项（判官钉住从未在产物里被验证过）：

| 事实 | 读数 |
| --- | --- |
| `memoryArmConfig.judge` | `{providerId: deepseek, model: deepseek-chat, source: "pinned"}` ✅ |
| `memoryArmConfig.reader` | `{providerId: zhipu, model: glm-4.6, thinking: enabled, temperature: 0}` ✅ |
| **限流** | `attempts: 35`、`rateLimited: 0`、`retried: 0`、`refused: 0` |
| 每问 prompt token | 8,002（登记房间下） |
| 注册门禁 | step 18 **success**（`judge` 已声明、可解析） |

**限流那一行是本轮最重要的可行性读数。** `41346610318` 曾在**第 12 题**上 `429` 重试耗尽，当时的每问
prompt 是 ~12k token；而在登记房间（8,002）下，35 次调用**零限流**。约束是 TPM 而不是 RPM，房间表的
−25.4% 账单在这里换来了一个副作用：**它把一个不可行的派发变成了可行的**。这不是把房间表的读数改写成
正面结论（它买到的准确率仍是 −1.85 点），而是说它解除了另一条轴的封锁。

**墙钟外推**：`R1`（121 题 × 4 轮 × 两臂，`v4-pro` thinking）的 A/B 步是 **111.7 分钟**，对照
（`deepseek-chat`）**115.8 分钟**。两臂的形状相同，节流由 `minIntervalMs=6000` 与 4 个 worker 决定而
不是由模型决定，所以 `R2` 的预期墙钟是 **110–130 分钟**，在 340 分钟预算内。

### 6.1 第一次派发被自己的守卫拒绝，而拒绝是对的（`44572976099`）

`R2` 的第一次派发（17:03Z，`fa1b8214`）**没有到达模型**：工作流第 6 步「Check the budget covers the
pace」在**五秒**内拒绝，作业随即结束。**金钱成本 0，runner 成本约 2 分钟。**

拒绝的理由是一个真实的缺陷，且不是这一轮的改动引起的：

```
pacing floor 400 min (500 questions x 1 call(s) x 8 passes x 6000 ms), budget 340
  -> THE RUN CANNOT FINISH
```

`GRADED_QUESTIONS` 的规则是 `inputs.limit == '0' && '500' || inputs.limit`——它知道 `limit`，**不知道
`capability`**。对 `capability=MR` 的派发，它按文件的 500 题算地板，而这次实际只评 **121 题**，地板是
**97 分钟**。同一个缺陷在 `limit` 上已经被修过一次（`42366809734`，20 题 smoke 被判 400 分钟地板），
这一轮它在下一层重演。

**为什么 `R1` 没撞上**：`CORTEX_LLM_MIN_INTERVAL_MS` 只在 `model` 以 `zhipu:` 开头时注入
（`startsWith(inputs.model, 'zhipu:')`）。`R1` 的读者是 `deepseek:deepseek-v4-pro`，没有节奏，因此
`--min-interval-ms` 根本没传，地板不计算。**换家族的第一次派发，第一次让「capability 作用域 + 有节奏
的供应商」这两个条件同时成立**——于是守卫第一次必须回答「121 还是 500」。

修法（`d330bad1`）：守卫读 `tools/spend-baseline.json` 的 `ablation.questionsByCapability`——**与
`spend-projection.mjs` 定价同一个普查**——所以两个前置检查不再可能对同一次派发给出相反答案。未知能力
名**拒绝**而不是记作 0；普查缺块也**拒绝**而不是退回 500。10 条测试，其中一条把「两个前置检查读同一
份普查」写成断言。

**第二个派发：`44575952564`**（17:19Z，`ffaf90e3`，`capability=MR`、`model=zhipu:glm-4.6`、
`ablation_runs=4`、判官钉 `deepseek-chat`、`--budget 30`），第 6 步 **success**。

### 6.2 `R2` 死在供应商的速率限制上，不是死在读者上（`44575952564`）

`R2` 走到 **q=22/121**（+666.8s）时停下，`benchmark-error.log` 的第一行就是结论：

```
retry: exhausted after attempts=9 retried=8 rateLimited=8 elapsed=586328ms url=…/chat/completions
LLM request failed: 429 Too Many Requests — {"error":{"code":1302,
  "message":"您的账户已达到速率限制，请您控制请求频率"}} — not retried (attempts-exhausted)
```

产物（`benchmark-cortex-memory-partial.json`）：

| 事实 | 读数 |
| --- | --- |
| 到达 / 总数 | **22 / 121**（`run=0`） |
| 调用数 | 466，其中 `rateLimited` **33**（7.1%） |
| 重试 | 8 次，累计等待 **280s**，仍是 429 |
| prompt / completion token | 813,621 / 99,611 |
| **缓存命中** | **0**（Zhipu 无 prompt 缓存，DeepSeek 同一形状是 96%） |
| 部分账单 | **≈4.8 CNY**（按 glm-4.6 报价；无缓存折扣） |

**第三次派发（诊断，`limit=10`、1 轮）把「速率」和「额度」分开了**：run `44596567825` 在 **0.4 秒**
内死在 q=2，`2 次尝试 2 次 429`，而且死在**对照臂**（`reference-pipeline`）上——那不是我们的记忆臂在
压供应商，是**账户本身在拒绝每一个请求**。

```
transport losses reached 2 of 10 (ceiling 1, 2%): at this share the pass measures the endpoint
rather than the system under test. … Raise CORTEX_LLM_MIN_INTERVAL_MS, or use an account with a
larger quota, and re-dispatch rather than reading the number this pass would produce.
```

**这就是「不能读」和「读到 0」的区别**，而这次是传输守卫自己说的：它拒绝了一次会产出 0% 的 pass。

**结论：`R2` 未读，且不构成否证。** 读者家族这条轴**没有被关闭**，它被一个账户额度挡住了：

| 时刻 | 状态 | 证据 |
| --- | --- | --- |
| 16:54Z（探针 3 题） | 可用 | 35 次调用，0 限流 |
| 17:19Z–17:30Z（`R2` 前 22 题） | 边界 | 33 次 429，8 次重试耗尽 |
| 19:16Z（探针 10 题） | 关闭 | 2 次尝试 2 次 429（对照臂） |

**代价**：两次运行合计 ≈ **5 CNY**，其中 4.8 是 `R2` 的部分账单。`R2` 的 `--budget 30` 没有被突破，
而它买到的不是读数，是**三个时间点上的额度曲线**——比一次安静的失败有用。

**下一步（不派发）**：这条轴要恢复，需要一个能回答 121×8 次调用的账户，或第三个家族
（`custom:` 前缀已经支持任意 OpenAI 兼容端点，缺的是凭据）。**判据不动**：`R2.1`–`R2.4` 原样保留，
下一次派发沿用本文件的阈值。

### 6.3 配额恢复之后的第一次派发（`50319607146`）：读者没有失败，传输上限先失败了

2026-12-18，`probe-quota.yml`（run `50319075345`）实测：DeepSeek 余额 113.24 CNY、DeepSeek chat HTTP 200、
**Zhipu chat `glm-4.6` HTTP 200**（15 tokens，reasoning 1）、Zhipu `embedding-3` HTTP 200、rerank 阶梯通过。
额度问题已经消失。把 `CORTEX_LLM_MIN_INTERVAL_MS` 从 6000 提到 12000 后，按本文件 §4 的判据派发
（run `50319607146`，head `cc1e295a`）：`--set model=zhipu:glm-4.6 --set capability=MR --set ablation_runs=4
--budget 30`，`CORTEX_JUDGE_MODEL=deepseek-chat`，价格表 `tools/prices/zhipu-glm-4-6.json`。注册门禁、预算守卫、
余额守卫三道前置检查全部 success。

**结果：104 分钟后失败于 `run=0 q=121/121`（`id=21d02d0d`，`+1762.6s`），到达 119/121。** 这一次没有 429：

| 事实 | 读数 |
| --- | --- |
| 速率限制 | `rateLimited: 0`，`refusedCalls: 0`（382 次调用、391 次尝试） |
| 失败形状 | `retry: exhausted after attempts=4 retried=3 rateLimited=0 elapsed=1273540ms`，`fetch failed` |
| 每次尝试 | `attemptsMs=[300857,300760,300753,300749]`，`deadline=600000ms budget=1200000ms` |
| 账单（本次失败） | **14.14 CNY**：prompt 2,115,234 × 4 + completion 354,671 × 16，**缓存命中 0** |

**根因：声明的 600 s 期限被 Node 的 `fetch` 在 300 s 处截断。** 重试日志写着 `deadline=600000ms`，
但每次尝试都在 ~300.75 s 以 `TypeError: fetch failed` 结束——不是 `TimeoutError`。Node 的内置 `fetch`
是 undici，`headersTimeout`/`bodyTimeout` 默认 **300 s**；OpenAI 兼容的非流式响应在生成结束前不会发出
响应头，所以一次超过 5 分钟的读取在 `AbortSignal.timeout(600000)` 之前就被传输层中断，而错误读起来
像网络故障。四次尝试都撞在同一处，重试阶梯耗尽的是 1200 s 预算而不是逻辑。

**修复**（commit `30e14e69` → 远端 `542d4543`，`packages/cortex-eval`）：新增 `reader-fetch.ts`，
`createDeadlineFetch(connectionTimeoutMs)` 用 undici `Agent` 把 `headersTimeout`/`bodyTimeout` 设到
连接上限，经适配器已有的 `fetchFn` 注入；`reader-transport.ts` 新增 `readerConnectionTimeoutMs(timeoutMs)`
= 声明期限（缺省 `DEFAULT_RETRY_TIMEOUT_MS`）**+30 s**，`buildReader` 用 `resolveReaderTransport` 的同一个
`timeoutMs` 定它。**测试口径**：`reader-fetch.test.ts` 新增 4 条（init 透传、无 init 也注入 dispatcher、
异常传播、真实本地 `node:http` 交换）；`reader-transport.test.ts` 新增 3 条（600 000 → 630 000 且 > 600 000、
缺省 → `DEFAULT_RETRY_TIMEOUT_MS + 30_000`、`resolveTimeoutMs({type:'enabled'})` → 330 000）加 1 条源码级
接线断言。随后两次纯结构提交（`89c0c9f4` → 远端 `0ddc687c` 把 `ConnectionTimeouts`/`connectionTimeoutsFor`
改为模块私有，`dfaf1f0b` → 远端 `85e59165` 把两个新导出记入 `tools/export-census-baseline.json` 的
`totals`：exports 2391→2393、withCaller 1402→1404，孤儿集不变）。cortex-eval 全量覆盖率
99.68/98.81/99.88/99.83，`reader-fetch.ts` 与 `llm-factory.ts` 100/100/100/100。

### 6.4 预算上限的修正（在任何 `R2.1`–`R2.4` 读数存在之前）

`50319607146` 没有产出任何判据读数（停在 run 0 的最后一题，未判分，按 §5 记作作废并保留 partial）。
但它留下一个可测量的价格事实：**一次 run 的 Zhipu 读者账单是 14.14 CNY**。原投影（`spend-projection.mjs`）
给四次 run 报 **14.69 CNY（LOWER BOUND）**，按 DeepSeek 基线的缓存命中 **76.9%** 与 completion 0.51M
计算；实际 Zhipu **没有提示缓存折扣**（`cacheHitPromptTokens: 0`），且 GLM-4.6 的 completion 是一次 run
**0.355M**（四次 1.42M，投影的 2.8 倍）。因此四次完整 `R2` 的实测外推是 **≈ 56.6 CNY**（读者）+ 判官（DeepSeek）
少量开销，**30 CNY 的原上限在算术上装不下这次实验**。

在**任何 `R2.1`–`R2.4` 读数都不存在**的前提下，把本文件的账单上限从 **30 CNY** 修正为 **70 CNY**
（含判官方与余量）；`R2.1`–`R2.4` 阈值、判官钉住、提示词同一性要求一律不变。这不是事后改判据：被修正的
是成本预算而不是判据，而且修正发生在第一次可读结果之前。

---

### 6.5 派发本身（`50347059442`）与它暴露的两个缺陷

第四次派发（run `50347059442`，head `85e59165`，17:14Z 起、21:42Z 报告写完，实际墙钟 **268 分钟**，在 340 分钟预算内）跑完了全部 4 轮 × 121 题。作业状态是 `failure`，但**失败发生在读数之后的审计步骤**，不是模型或传输失败：步骤 14（A/B）success，步骤 16–18 上传 success，步骤 19「Audit the artifact against itself」failure。审计 18 项里 17 项 PASS，只有一行红：

```text
FAIL  census-unit   480 outcomes, 484 question-answers (121 x 4)
```

同时 `tools/repeat-identity.mjs --require-one` 以 exit 1 退出：

```text
120/121 question(s) sent one prompt across every pass
  **moved**: 1 question(s) sent more than one prompt -- 46a3abf7(2)
```

两行是同一个事件的两种表述。题 `46a3abf7`（"How many tanks do I currently have, including the one I set up for my friend's kid?"，金标 `3`）在 4 轮里都被 Zhipu 的内容过滤拒绝（`400 Bad Request … contentFilter … code 1301`），`#consult` 抛出后 `#recordOutcome` 没有执行。后果有两个：`abstentionReasons` 只有 480 行（缺 4 个题-轮）；`#enterRoute` 进入下一题前没有清空上一题的槽位，`lastRawOutput()` 与 `lastPromptText()` 仍持有上一题 `6cb6f249`（"How many days did I take social media breaks in total?"，金标 `17`）的答案和提示词，名册因此把 `6cb6f249` 的答案发在 `46a3abf7` 名下（`answer: ""`，`rawOutput` 是 17 天的 Step 1 文本），`promptVariants` 把陈旧提示词计成第二个变体。

**修复（commit `24152efe` → 远端 `0ad32da1`）**：

- `packages/cortex-memory/src/memory.ts`：`#reasons` 增第五键 `failed`；新增私有 `#completeReader`，在 catch 中 `failed += 1` 并调用 `#resetPerQuestion()` 后重抛（覆盖答案调用、bare-decline 重试、审计 pass 与 second look 全部读者调用）；`#enterRoute` 开头调用 `#resetPerQuestion()`，使任何在写槽位前抛出的路径也不可能继承上一题。
- `packages/cortex-eval/src/report.ts` / `bench-memory-arm.ts`：`AbstentionReasons` 增 `failed`（旧产物缺失时渲染为 `n/a` 而不是测得的 0，合计与每轮计数同步纳入）；`abstentionReasonsOf` 校验 `failed` 存在时是非负整数，缺失时按 0 处理（旧系统仍可评，且真正抛错时 census 总量仍小于题-轮数，`census-unit` 仍会抓住）。
- 测试：新增 `thrown-reader-call.test.ts` 5 条（会话路由/平面路由槽位清空、`failed` 记账、后续题恢复、bare-decline 重试只记一次）；`report-abstention-census.test.ts` 3 条（`failed` 行与 0.83% 份额、`n/a` 旧产物、不伪造每轮 `failed`）；`bench-memory-arm-census.test.ts` 3 条 `failed` 非法值拒绝；4 键精确断言同步改为 5 键。cortex-memory 165 文件 2,297 测试、cortex-eval 188 文件 4,342 测试全过；覆盖率 gate 297 文件 4 维 95% 全过（memory 99.76/99.45/99.86/99.82，eval 99.69/98.81/99.88/99.84）；Verify `0ad32da1` 4/4 success。

**为什么这不是「失败」而是「作废」：** `census-unit` 与 `repeat-identity` 都是审计闸门，它们拒绝的是「这个产物可以按预注册读」这个陈述，而不是读者家族假设。修复后同一配置重派可以正常通过审计（`failed` 计入后 484 合计吻合；抛错题的所有槽位为空，`repeat-identity` 报 `opaque` 而不是 `moved`，而 `opaque` 不触发 gate）。

### 6.6 为什么 `R2.3` 在 `0/121` 处失败：对照 `S16` 早于提示词装配代码变更

`reader-rung.py --treatment <R2> --control <S16> --capability MR` 的读数里，提示词同一性是 **0/121**（121 全部 differing）。这不是读者身份污染装配器——把两臂中同一题 `0a995998` 的提示词文本逐字比对可以看到分叉位置与长度：

| 字段 | `S16`（2026-11-17） | `R2`（2026-12-18） |
| --- | ---: | ---: |
| `promptChars` | 45,627 | 45,878 |
| `deliveredPromptChars` | 48,155 | 48,406 |
| 交付轮数（`roleCensus.user`） | 191 | 193 |
| `evidenceChars` | 83,565 | 83,565 |
| 共同前缀 | 2,878 字符 | — |
| 分叉处的证据轮文本 | `…the safety concerns I should` | `…the safety concerns I should be aware of, and any must-see attractions…` |

121 题**每一题**的交付轮数都差 2–4 轮（`roleCensus` 191→193、205→207、203→207），说明 `S16` 的装配/截断口径（2026-11-17）与 `R2` 的代码不是同一份：`S16` 早于 11 月 19 日的 `relevance-order.ts` 1e-4 网格与后续的提示词装配改动。`R2` 的两臂（feature 与 reference-pipeline）在同一个 job 内比较是有效的；但 `reader-rung` 的对照是 `S16` 这份**旧修订**的产物，所以「同一提示词字节」这一条件在物理上不可能成立。于是按 §5 第三行记为 **作废**，不是失败：它不能把 `+1.65` 当有效单变量读数，也不能据此关闭读者家族轴。

**修复方式（§8）**：在当前修订 `0ad32da1` 上重派**一对**同 job 代码的产物——对照（`deepseek-chat`、判官钉住 `deepseek-chat`）与处理（`zhipu:glm-4.6`、同一判官钉住）——用 `--pair-with` 断言两边同一 HEAD，并用 `tools/prompt-identity.mjs` 要求 121/121 字节同一。`R2c` 的判据阈值保持不变。

---

## 7. 读数（`R2` 已回：作废 + partial）

原始证据：`longmemeval-s-report`（artifact `17268014669`）与 `longmemeval-s-readout`（artifact `17269197443`）。读数工具：`python3 tools/reader-rung.py --treatment <R2> --control /workspace/s16/… --capability MR` 与 `node tools/repeat-identity.mjs … --require-one --moved-cap 2`。

| 行 | 阈值 | 实测 | 结论 |
| --- | --- | --- | --- |
| `R2.1` | ≥ +5 题 | **+1.65 点**（103/121 = 85.12% 对 101/121 = 83.47%；b/c = 6/8，neither 12） | 失败（+1.65 < +5） |
| `R2.2` | p < 0.05 | **0.7905**（精确 McNemar） | 失败（不显著） |
| `R2.3` | 121/121 | **0/121**（121 differing） | 失败 → **作废** |
| `R2.4` | ≤ 5 | `abstentionReasons.llm` = **3**（4 轮 484 题-轮；末轮名册拒答 1 题 `dd2973ad`；多数票拒答题数 ≤ 3）；对照 `S16` 的 `MR` 多数票拒答 **0** | 成立（整轮仍作废） |

**判据执行**：按 §5，`R2.3` 不成立即作废（不是失败），因此**读者家族轴不因本轮关闭**；方向读数 `+1.65`、`p = 0.7905` 在统计上远离 `+5`/`0.05`，但因为它不是单变量读数，只作为「不提供采纳依据」记录，不写成否证结论。下一步是 §8 `R2c`：在当前修订上重派同一对（对照 + 处理），成本上限 §8 写死；`R2c` 读数出来前不新增第五个读者。

**其他字段**（`R2` 产物）：

| 事实 | 读数 |
| --- | --- |
| 读者 / 判官 | 读者 `zhipu:glm-4.6`（`thinking=enabled` on `multi-session`+`temporal`，`temperature=0`，`deadlineMs=600000`）；判官两臂 `deepseek/deepseek-chat`（处理 `pinned`、对照 `reader`） |
| 调用 / token | calls 1,202；prompt 6,839,885（cacheHit **0**）；completion 3,260,372；`answerChars` 372,464；`truncatedCalls` 30 |
| 侧别 | baseline 613 calls / 702,126 prompt / 28,347 completion；feature 480 calls / 6,121,952 prompt / 3,231,916 completion（30 truncated）；residual 109 calls |
| 传输 | attempts 1,216；retried 1；rateLimited 0；refusedCalls 0；retryRate 0.00082（1 次重试，非限流） |
| 自索引 | indexes 484；turns 117,332；texts 80,659；hits 36,689；embedCalls 1,715；rerank 0 |
| 拒答 / 传输损失 | provider refusals 8 (MR 8)（4 次 × 4 轮中 `46a3abf7` 的调用与重试计数）；transport losses 0（ceiling 3 of 121） |
| 审计 | 18 项中 17 PASS，仅 `census-unit` FAIL（§6.5）；`repeat-identity` exit 1（`46a3abf7(2)`） |
| **账单** | **79.53 CNY**（`6,839,885 × 4 + 3,260,372 × 16 = 27.35954 + 52.165952 = 79.525492`；价格表 `tools/prices/zhipu-glm-4-6.json`，cacheHit 0）|

**账单口径**：79.53 CNY **超过** §6.4 在任何读数前修正的 **70 CNY** 上限，按 §5 最后一行记为 **`partial`**（预算超限不改变判据结果，但必须如实记账）。派发时 `--budget 70` 是作业预算守卫与投影口径；实际账单在运行中由 token 用量决定，超出 9.53 CNY（13.6%）。**本轮累计**：此前 `29.715166`（截至 §236.255）+ 失败 run `50319607146` `14.135672` + 本轮 `79.525492` = **123.376330 CNY**（≈ 123.38 CNY；高峰费率口径，含判官调用余量按账单读回）。

---

## 8. `R2c`：在当前修订上重派同一对（作废后的仪器修复）

**派发前写死。** 起因是 §6.6：`R2` 的对照 `S16` 是 2026-11-17 修订的产物，提示词装配代码在 11 月 19 日与 12 月之间已变更（同一题交付轮数差 2–4、`promptDigest` 0/121 相同），所以 `R2.3` 不成立、整轮作废。**`R2c` 不是新的假设，也不是第五个读者**：它是 `R2` 这同一个单变量设计（`reader.model`: `deepseek-chat` → `zhipu:glm-4.6`，判官钉住 `deepseek-chat`），在对照与处理都取**当前修订 `0ad32da1`** 的条件下重读一次。

| 字段 | 对照 `R2c-control` | 处理 `R2c-treatment` |
| --- | --- | --- |
| 修订 | `0ad32da1` | `0ad32da1` |
| `reader.model` | `deepseek-chat` | `zhipu:glm-4.6`（`thinking=enabled` on `multi-session`+`temporal`，`temperature=0`） |
| `judge.source` / `judge.model` | `pinned` / `deepseek-chat` | `pinned` / `deepseek-chat` |
| `capability` | `MR`（121 题） | `MR`（121 题） |
| `ablation_runs` | 4 | 4 |
| 其余开关 | 全部取登记值 | 全部取登记值 |

**判据**：与 §4 完全一致——`R2.1` 净 ≥ +5 题、`R2.2` p < 0.05、`R2.3` 提示词 121/121、`R2.4` 拒答 ≤ 5；两臂都必须过 `readout-arm-run.py --audit`（含 `census-unit`）与 `repeat-identity --require-one`（不得有 `moved`；被内容过滤拒绝的题允许 `opaque`）。

**后果表**：与 §5 相同，除了两行成本数字以本节为准。若 `R2.1`/`R2.2` 不成立且 `R2.3` 成立 → 读者家族轴按两个独立家族关闭，记入 `RETRACTIONS.md` §3，下一步为 20 道失败题的判官审计；若 `R2.1`+`R2.2`+`R2.3` 成立、`R2.4` 成立 → 进入 §5 第一行的采纳动作；若 `R2.3` 再次不成立 → 继续作废并定位到具体开关差异（不得换读者）。

**预算**：对照 ≤ 15 CNY（DeepSeek chat 有提示缓存折扣，`S16` 实测 17.86M prompt / 2.29M completion 全量账单约 12.4 CNY，`MR` 子集约为其 24%）；处理 ≤ 100 CNY（`R2` 实测 79.53 CNY，预留 25% 余量）；**两臂合计上限 115 CNY**，超出按 `partial` 记录。`CORTEX_JUDGE_MODEL=deepseek-chat`，价格表 `tools/prices/zhipu-glm-4-6.json`；处理派发 `--budget 100`、对照 `--budget 15`。两臂以 `--pair-with` 互相钉住同一 HEAD，且在同一批并发派发中完成；派发时间从 2026-12-19 06:20 +0800 起算。

---

## 9. 读数（`R2c` 已回：读者家族轴按两个独立家族关闭）

原始证据：处理 `50402292463`（`zhipu:glm-4.6`，head `0ad32da1`，22:32Z–03:12Z，280 分钟，在 340 分钟预算内）与对照 `50398284811`（`deepseek-chat`，同一 head，22:06Z–22:27Z，21 分钟）。两臂各 121 题 × 4 轮，判官钉住 `deepseek-chat`。`readout-arm-run.py --audit` 两臂 18/18 PASS（含 `census-unit`）；`repeat-identity --require-one`：对照 121/121，处理 120/121 + 1 `opaque`（`46a3abf7` 4 轮全被 Zhipu 内容过滤拒绝，`failed: 4`，无 prompt 记录；`moved: 0`）。

| 行 | 阈值 | 实测 | 结论 |
| --- | --- | --- | --- |
| `R2.1` | ≥ +5 题 | **−12 题**（处理 97/121 = 80.17% vs 对照 109/121 = 90.08%；b/c = 12/0，neither 12） | 失败（方向为负） |
| `R2.2` | p < 0.05 | **0.0004883**（精确 McNemar；显著，方向为负） | 显著（负向） |
| `R2.3` | identical = 121, differ = 0 | 120/121 `promptDigest` 相同 + 1 opaque（内容过滤拒绝，§8 允许） | 成立（按 §8 opaque 条款；`reader-rung --require-identity` 把缺 digest 计作 moved 而输出 void，见下） |
| `R2.4` | ≤ 5 | 多数票拒答 1 题（`37f165cf`，`llm: 3`）；对照同题亦拒答 1 题 | 成立 |
| 账单 | 对照 ≤ 15、处理 ≤ 100、合计 ≤ 115 CNY | 对照 **6.306159**（6,156,233 hit × 0.2 + 1,113,194 miss × 2 + 949,508 out × 3）；处理 **84.669156**（6,844,033 × 4 + 3,580,814 × 16）；合计 **90.975315** | 成立 |

**判据执行**：按 §5 第二行与 §8 后果句，`R2.1` 不成立且 `R2.3` 成立 → **读者家族轴按两个独立家族关闭**（第三个否证），记入 `RETRACTIONS.md` §3.4 的 R2c 补记；下一步为 20 道失败题的**判官审计**，不追加第五个读者。方向读数比 §5 第二行写的「不显著」更强：处理臂显著**低于**对照臂（p = 0.00049），并且处理臂内部 `cortex-memory` 相对 `reference-pipeline` 的增益消失（feature avg 81.61% vs baseline 81.82%，−0.21 点，McNemar p = 0.541；对照臂内部为 89.88% vs 86.57%，+3.31 点）。

**工具口径差**：`reader-rung.py --require-identity` 比较两臂每题 `promptDigest`，处理臂 `46a3abf7` 因 4 轮全 `failed` 而没有 digest，被计作 `1 differing` 并输出 `void`；`repeat-identity --require-one` 对同一产物输出 `120/121 + opaque 1（moved 0）` 并通过闸门。差异来源是 `reader-rung` 未区分「被读者改动（moved）」与「题未产出提示词（opaque）」。按 §8 的 opaque 条款，`R2.3` 成立；把 `reader-rung` 的这一区分补上（先写测试）列入下一步。**已修复（cortex `7d94d0dd`，§236.262）**：`reader-rung.py` 现按 `identical / moved / opaque` 三分报告身份（opaque = 至少一侧无 `promptDigest`），仅 `moved` 在 `--require-identity` 下令对 void；对本题两臂产物重跑输出 `120 of 121 byte-identical, 0 moved, 1 opaque`，退出码 0，判读数字不变。

**R2c 运行形状（其他字段）**：

| 事实 | 对照 `50398284811` | 处理 `50402292463` |
| --- | --- | --- |
| 臂内基线 / 处理（avg，4 轮） | 86.57% / 89.88% | 81.82% / 81.61% |
| `abstentionReasons` | empty 0, threshold 0, llm 3, answered 481, failed 0（= 484） | empty 0, threshold 0, llm 3, answered 477, failed 4（= 484） |
| calls / prompt / completion | 1,217 / 7,269,427（cacheHit 6,156,233）/ 949,508 | 1,202 / 6,844,033（cacheHit 0）/ 3,580,814 |
| 传输 | attempts 1,257 / retried 0 | 1,222 calls / 1,222 requests / retried 0 / 429 12（阶梯拒绝重试） |
| 作业状态 | success | failure（仅步骤 21 `render-ceiling.py`：`questions[13].deliveredPromptChars is None`；A/B、上传、审计、读回全部 success） |

**累计账单**：`123.376330 + 6.306159 (R2c-control) + 84.669156 (R2c-treatment) = 214.351645 CNY`。
