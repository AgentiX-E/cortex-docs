# 预登记：`C3` 冷缓存配对（`room-24k` 冷臂 vs 冷注册臂 `48098500569`）

**Status:** 已登记，**派发前写死**；run id 在派发后回填 §6。

> 判据不新造：`C3` 仍是「缩减房间后的计费 token 比 ≤ 1.0」。这次只换**可比性**：
> `1.474` 的两臂缓存命中率（97.08% vs 92.66%）是派发顺序的产物，不是房间的产物；
> 循规则下该配对 `billComparable=false`，需在**同冷缓存**下重测一次。

## 0. 一句话

`C3` 目前的读数 `1.474` 来自 `48934124252`（注册臂，四重复，命中 **97.08%**）对 `48941029998`
（`room-24k`，四重复，命中 **92.66%**）。四重复的单提示词最多只能自己命中三次（天花板 75%），
97.08% 是前序同配置派发（`48922111488` 02:55Z、`48909071621` 00:53Z，均两重复也读 97.21% / 84.53%）
留下的暖缓存；同一配置的冷臂 `48098500569` 读 **77.26%**（+2.26pp 为跨题前缀共享）。审计见
`cortex/docs/AUDIT-CACHE-WARMTH.md`。本派发让 `room-24k` 在一次**冷缓存**下跑完，与冷注册臂
`48098500569` 配对，给 `C3` 一个缓存状态匹配的读数。

## 1. 为什么要重测：账单比是命中率的函数

`billed = prompt × (hit × 0.02 + (1 − hit))`，`billedTokenRatio = tokenRatio × F(hit_a) / F(hit_b)`。
两臂命中率相等时它恒等于 `tokenRatio`（读 token 比，此处为 **0.780**）。现有读数：

| 臂 | 读/题 | 命中率 | 计费/题 |
| --- | --: | --: | --: |
| 注册臂 `48934124252` | 7,333.6 | 97.08% | 356.5 |
| `room-24k` `48941029998` | 5,722.0 | 92.66% | 526.0 |
| 比 | 0.780 | | **1.474** |

4.42 个点的命中率差，把 22% 的读量节省翻成 47% 的计费上涨。冷缓存下同两臂在任一共同命中率上的比都等于
读量比 0.780。`C3` 的阈值（1.0）与 2% 归一化都不改；改的只是**拿哪一对填它**。

## 2. 处理与单变量声明

| 字段 | 对照（`48098500569`，冷注册臂） | 处理（本次一次派发） |
| --- | --- | --- |
| `cortex_memory_max_prompt_chars` | `abstention:24000,assistant:24000,flat:24000,knowledge-update:24000,multi-session:48460,temporal:24000` | **`abstention:24000,assistant:24000,flat:24000,knowledge-update:24000,multi-session:24000,temporal:24000`** |
| 其余 23 项派发输入 | 注册配置（`tools/arm-config-baseline.json` 的 `dispatch`） | **逐字相同**（`dispatcher --set` 只动上面一行） |
| 人群 / 重复 | 500 题（`limit=0`、`capability=all`） / `ablation_runs=4` | 相同 |
| 读者 / 思考 | `deepseek-chat` / `thinking=multi-session+temporal` | 相同 |
| 代码 | 提交 `779b207c` | 派发时远端 `master` |

`declared departures`：仅 `maxPromptChars`（注册门只认这一处偏离；`--set` 覆盖由派发脚本展开）。

## 3. 配对规则（两臂都必须是冷的）

- 对照臂 `48098500569`：四重复，命中 77.26%，**冷**（唯一一条自重复可解释的注册臂，见审计表）。
- 处理臂：本次派发，四重复；预期命中 ≈ 75%–78%。
- 两臂均须满足新规则 `cacheHitShare ≤ 1 − 1/runs + 0.04 = 0.79`，否则 `billComparable=false`，`C3` 保持无读数。
- 配对由 `tools/efficiency-frontier.mjs --same-code` 产出，写进新证据文件（§6）。

## 4. 判据（派发前写死）

| # | 判据 | 门槛 | 未过后果 |
| --- | --- | --- | --- |
| **C3-COLD-a** | 新 run：`questionCount=500`、`runs=4`、`capability=all`、仅 `maxPromptChars` 偏离基线 | 逐字成立 | 读数作废（不算负结果） |
| **C3-COLD-b** | 两臂 `cacheHitShare` 均 ≤ 0.79（新规则 `billComparable=true`） | 成立 | `C3` 记 `unrun`（缓存状态不可比，不改判） |
| **C3-COLD-c** | `billedTokenRatio`（`room-24k` / 注册臂） | **≤ 1.0** | `C3` 保持 `fail` |
| **C3-COLD-d** | 读 token 比 `tokenRatio` 如实报告（预期 0.780） | 报告值 | 只作解释，不作判据 |
| **C3-COLD-e** | 本次实付 ≤ **20 CNY**（B 包总上限 ¥40 内） | 成立 | 记超支，不事后改判 |

次要读数（不作 `C3` 判据）：新臂的准确率（`S15` 的 −1.30 点结论不改；只作核对）。

## 5. 成本与上限

- 依据：`48941029998`（12-12，`room-24k`）feature 侧 11.44M prompt（92.66% 命中）+ 1.93M 完成；
  按 `deepseek-chat` 费率（hit 0.2 / miss 2 / output 3 CNY/M）冷缓存下约 **¥13–17**，含对照侧约 ¥16–19。
- 本包上限：**¥40**（用户已批准的 B 包预算）；本次派发 `--budget 20`。
- 额度触顶即中止、不自动重派（与 `P1-V2` 同一规则）。

## 6. 读数落点与结果回填

- 新证据文件：`cortex-docs/evidence/longmemeval/frontier-room-24k-cold.json`（`efficiency-frontier.mjs --json` 原样输出）。
- `C3` 的 `source.path` 改指该文件（`frontier-room-24k.json` 保留为暖缓存记录，不再被任何行读取）。
- `billComparable=false` 时 `summary.matched.billedTokenRatio` 为 `null`，`C3` 为 `unrun`，不制造新均值。

| 项 | 值 |
| --- | --- |
| 派发 run id | 待回填 |
| 新臂命中率 / 读/题 / 计费/题 | 待回填 |
| `billedTokenRatio` / `tokenRatio` | 待回填 |
| `C3` 结论 | 待回填 |
| 实付 CNY | 待回填 |
