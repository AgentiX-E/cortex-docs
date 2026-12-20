# 预登记：MR 判官跨厂牌审计（GLM-4.6 多数票重判，run `50398284811`）

> 状态：**pending**——派发前登记；Result 节在 Runner 读数后追加并给出 F1–F5 逐条判定。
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
