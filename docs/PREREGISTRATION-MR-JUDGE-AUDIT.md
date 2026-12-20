# 预登记：MR 判官跨厂牌审计（GLM-4.6 多数票重判，run `50398284811`）

> 状态：**decided**——已读数（run `50569387958`，headSha `7232cd30`）；F3 未过，MR 记录读数不变（跨厂牌多数票确认判官无误杀），不进入判官口径评审。
> 制品：run `50398284811` 的 `longmemeval-s-report`（`capability=MR`，121 题；记录判官 `deepseek:deepseek-chat`，第一重复 feature 正确 108/121 = 89.26%，13 题判错；`ablation.featureCorrectByRun` 4 重复）。
> 处理：`judge-audit.yml` `mode=regrade`、`model=zhipu:glm-4.6`、`passes=3`、`limit=121`、`population=all`、`scorer=full`（记录答案不变，仅换判官；每遍 `clearJudgeCache()`）。

## 1. 问题

MR 是唯一已注册未达标的能力（本读 89.26%，对 MemCog 92.48% 差 −3.2 点；参考管线 84.30%）。13 道判错题中若有 ≥3 道是**判官误杀**（原判官 deepseek-chat 同厂牌于读者），则 MR 的判分本身就低了 ≥1.5 点，必须先分离“模型错”与“判官错”。本轮用跨厂牌独立判官（智谱 GLM-4.6）按 LongMemEval 官方模板（逐题型原子判据：default / abstention 等）做 3 遍独立重判取多数票，复判 121 题全部记录答案。

## 2. 判据（全部预先登记）

| # | 判据 | 阈值 | 不成立时写什么 |
| --- | --- | --- | --- |
| **F1** | 完整性 | `judged=121`、无 unjudged、3 遍全部完成；记录 `artifact judge` 与 `re-grade judge` 身份两行与 `matchesArtifact=false` 警告 | 写失败/缺口，不宣称读数 |
| **F2** | 成本 | 总额 ≤ **¥5**（121×3 次短判官调用；记录 usage；无支出上限闸门，人工核对） | 写实际花费与未完成原因 |
| **F3** | 净改判（`regradeOnlyCorrect − artifactOnlyCorrect`） | **≥ +3** 题（MR +2.48 点 ≥ +1.5 点目标） | 写实际 net 与 rescued/revoked/ties；若净增 <3 则记“跨厂牌多数票确认记录判分，MR 89.26% 不变” |
| **F4** | 交叉核对 | 记录 13 道原判错题中多数票判对（rescued）的数量与题号；原判对 108 题中被多数票改判错（revoked）的题号 | — |
| **F5** | 判定规则 | F1∧F2∧F3 全过 → 认定原判官在 MR 上低估 ≥1.5 点，进入独立判官模板/口径评审（另立预登记）；否则维持记录读数 | 不允许只看 rescued 不看 revoked |

## 3. 读数与复核

1. 派发 `judge-audit.yml`（见上参数），记录 run id、headSha、`judge-regrade.json`、`judge-verdicts.json`、`parse` 未解析回复数（须 0 或不影响多数票）。
2. 由 `judge-verdicts.json` 逐题核对 13 道原判错题与 108 道原判对题的 3 遍 verdict；rescue/revoke/tie 计数与 `judge-regrade.txt` 对照。
3. 回写 `04-execution-tracking-report.md`、`10-feature-verification-matrix.md`、推进计划 §8.1/SOTA 注记；结果决定是否进入下一轮判官口径评审。

## 4. 结果（decided，run `50569387958`，headSha `7232cd30`；F3 未过，记录读数不变）

**判定先行**：**跨厂牌 3 遍多数票与原判逐题一致（120/120 agree、0 flips），F3 净改判 = 0 < +3 → 不通过**。GLM-4.6 未救回任何一题，也未改判错任何一题：MR 的 13 道失败是**回答本身的错误**（计数偏差、数值错误、1 道拒答、1 道空回答），不是判官误杀。因此 MR `84.30%`（参考管线）/ `89.26%`（本制品 108/121）对 MemCog `92.48%` 的差距是模型精度差距，不进入“独立判官模板/口径评审”，保持记录读数。

**一、派发与完整性（F1）**：`judge-audit.yml` `mode=regrade`、`run_id=50398284811`、`model=zhipu:glm-4.6`（pinned，thinking disabled，temperature 0）、`passes=3`、`limit=121`、`population=all`、`scorer=full`，run `50569387958`（`conclusion=success`，02:16Z–03:06Z）。`judge-regrade.json`：`reading.judged=120`、`channels.unjudged=0`、`parse.calls=72`、`unrecognised=0`、三遍全部完成。**有因除外 1 题**：`37f165cf` 的 `answer=null`（读者空回答），`gradableFrom` 只收非空字符串答案，故可判人口 120/121；该题仍计入 121 分母且记录为错（108/121 = 89.26%）。`artifact judge` 与 `re-grade judge` 两行齐备，`matchesArtifact=false` 警告在案。

**二、成本（F2）**：72 次短 verdict 判官调用（每遍 120 题中 exact 71 + numeric 25 走确定性通道、仅 24 题走判官 × 3 遍 = 72 次；`judge-regrade` 不输出 token usage，沿用既有审计口径按调用量核对：即使每次 2k prompt tokens 亦 ≈ ¥0.6，远低于 ¥5 上限）。本项记为工具未记账、量级 <¥1，累计成本不变 **¥230.071832**。

**三、读数与逐题核对（F3/F4）**：

| 指标 | 值 |
| --- | ---: |
| `judged` | 120（eligible；除外 1 题 `answer=null`） |
| `recordedCorrect` | 108 / 120（审核人口）；全制品 108/121 = **89.26%** |
| `regradedCorrect`（多数票） | 108 / 120 |
| `agreesWithArtifact` | **120 / 120** |
| `artifactOnlyCorrect` / `regradeOnlyCorrect` | 0 / 0 |
| `flips` / `up` / `down` / `ties` | 0 / 0 / 0 / 0（精确符号检验 p = 1.000） |
| `scorer channels`（360 verdicts） | structural 0 / exact 213 / numeric 75 / judge 72（20.0%） |

- 原判对 108 题：3 遍全票 `true`（0 撤销）。
- 原判错 12 题（有答案者）：3 遍全票 `false`（0 救回）：`6d550036`（1 vs 2）、`gpt4_a56e767c`（3 vs 四）、`46a3abf7`（2 vs 3）、`gpt4_2f8be40d`（4 vs 三）、`gpt4_15e38248`（3 vs 4）、`gpt4_7fce9456`（5 vs 四）、`d851d5ba`（$8,750 vs $3,750）、`gpt4_ab202e7f`（7 vs 五）、`gpt4_731e37d7`（$220 vs $720）、`bf659f65`（2 vs 3）、`f35224e0`（≈16 vs 27）、`a1cc6108`（拒答 vs 11）；再加 `37f165cf`（空回答 vs 856）。
- 逐题 verdict 全量见工件 `judge-verdicts.json`（120 行）；`judge-regrade.txt` 与 JSON 计数逐项一致。

**四、判据逐条**：

| # | 判据 | 阈值 | 实测 | 判定 |
| --- | --- | --- | --- | --- |
| F1 | 完整性 | judged=121、无 unjudged、3 遍完成 | judged=120（1 题 `answer=null` 有因除外）、unjudged=0、3 遍完成、身份两行与 `matchesArtifact=false` 在案 | **通过（有因除外 1 题）** |
| F2 | 成本 | ≤ ¥5 | 72 次短判官调用；工具未记 usage，量级 <¥1 | **通过** |
| F3 | 净改判 | ≥ +3 | **0**（rescued 0 / revoked 0 / ties 0） | **未过** |
| F4 | 交叉核对 | 记录 rescued/revoked 题号 | rescued ∅（0/12）；revoked ∅（0/108） | 通过 |
| F5 | 判定规则 | F1∧F2∧F3 → 判官评审；否则维持读数 | F3 未过 → 维持 MR 读数，不进判官评审 | **维持读数** |

**五、结论与下一步**：① MR 判分校准：跨厂牌 LLM 判官（deepseek-chat vs zhipu:glm-4.6）在 MR 人口上 100% 一致，判官既非宽松也非严格，评分通道（exact 213 / numeric 75 / judge 72）= 80% 确定性；MR 提升只能来自**读者答案精度**（13 道失败：计数/数值读错 11、拒答 1、空回答 1），而非判官口径。② 值得注意的是失败集中在 multi-session 的**跨会话计数与金额**（用户可通过 `sessionClock`/`factTimeline` 通道直接攻的正是这类推理）——`fact_timeline` 高剂量消融（run `50568861276` / `50568878649`）读数将直接告知该通道是否作用于这些题。③ 3 遍零翻转、24/120 题走判官 → 自有判官在 MR 上稳定，无需再做同厂牌 flip 复核。④ 成本：72 次短调用，量级 <¥1，累计 **¥230.071832**。
