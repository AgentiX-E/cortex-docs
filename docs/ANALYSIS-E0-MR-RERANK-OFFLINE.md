# E0 离线 ¥0 分析：MR 重排阶段与多会话聚合失败机制（2026-12-29）

**结论**：不采纳重排阶段（`rowVerdict: fail`，`agreement.decision` 明确 "Adoption is not taken"），也不为同一处理的更多重复付费；MR 残余失败的 19 题中 15 题（79%）是计数/求和类，且 15 题在上下文中已含全部金标轮次（`goldOverlap` 全量），瓶颈在读后聚合而不是检索排序，重排无法修复。下一步的 ¥0 候选是确定性的计数/聚合守卫（读后重算），而不是再跑重排重复。

## 1. 重排阶段确认读数（`evidence/longmemeval/rerank-stage.json`）

同 sha 对照（`101fd7acbdbb6166d30ad2cb60366d49acf71da0`），2 次重复，`poolWidth = 128`，唯一差异 `rerank`：

| 指标 | treatment `48917346674` | control `48922111488` | Δ（问题数） |
| --- | --- | --- | --- |
| overall meanAccuracy | 0.9490（474.5/500） | 0.9280（464/500） | +10.5（首次）+8.75（pooled） |
| MR meanAccuracy | 0.9091（110/121） | 0.8843（107/121） | +3（确认）+0.5（首次），pooled 1.75 |
| IE meanAccuracy | 0.9900（148.5/150） | 0.9400（141/150） | +7.5 |
| KU / TR / ABS | 0.9236 / 0.9409 / 1.0 | 0.9236 / 0.9409 / 1.0 | 0 / 0 / 0 |

- `census`：两臂各 1,000 次调用、128,000 对、0 回退、1,000 次改变顺序、31,430 次截断；读方成本 treatment ¥6.21、control ¥6.26（共 ¥12.47），重排 128,000 对另行计费。
- 判定：`S6` pass（overall pooled 8.75 ≥ 5），`S7` fail（MR 效应 0.5–3 落在两臂 pass-to-pass spread 2.5 内，"MR effect is not resolved and S7 stays fail"）；`rowVerdict: fail`。
- 规则："a second draw at the same repetition count can withdraw a pass and cannot grant one; the registered remedy for an unresolved delta is more repetitions, not another draw"；已登记补救是 4 次重复重读 `S1`（重排开、k=128），本轮不付费执行。

## 2. MR 失败机制（`evidence/longmemeval/mr-failure-mechanisms.json`，run `44017278305`，4 次重复）

- overall 456/500（91.2%）；MR 102/121（84.3%）；MR 失败 19 题：`under` 8、`over` 6、`decline` 4、`other` 1。
- 121 道 MR 中 **81 道是计数形态**；19 道失败中 **15 道是计数形态**（79%）。
- 19 道失败中 **15 道 `goldOverlap` 为全量**（如 `22/22`、`18/18`、`23/23`、`12/12`），4 道为 `most`（`23/24`、`24/30`、`29/30`、`8/10`）——金标证据几乎都在上下文里。
- 失败题的 4 次重复正确次数：16 题 0/4，3 题 3/4（均为边界计数或判读）；典型误差是数值低估/高估（`2` 答 `1`、`$720` 答 `$200`、`$3,750` 答 `$8,750`）与 4 例错误弃答（`decline`，证据齐备却答 "Cannot be determined"）。

## 3. 推理与决策

1. 重排只改变候选顺序；`goldOverlap` 表明失败题的金标轮次已在窗口内，重排对 MR 的预期收益上限接近 0，与确认读数（Δ 0.5–3、spread 2.5）一致，因此 4 次重复重排重复的期望收益低，不花这笔钱。
2. 4 例错误弃答说明存在「证据在但判为不可判定」的阈值/判读问题；14 例数值误差说明存在计数/求和的读后聚合问题（漏计、重计、把不同时间段合并或拆分）。
3. 付费臂预算（≤¥50、C1 ≤ 6,000、两次失败即停）保留给一个**新的**处理，但**不是**朴素的确定性计数/聚合守卫：本轮复核发现 `evidence/longmemeval/mr-plan-refuted.md` 已对该方向做过逐题模拟并证伪——朴素的「数条目 / 对条目值求和」在 121 题 MR 上 **COUNT −14、SUM −28**（合计约 −42 题/次），因为模型的 Step 2 去重与算术恰恰正确，错的是 Step 1 的语义枚举；把算术交给代码等于在错误的枚举上执行正确的运算，只会放大错误。因此该方向不再预注册、不花预算。若要在 MR 上再投入，候选必须针对 Step 1 的枚举完整性（例如要求逐项记录并显式给出纳入判决的结构化提示契约，而非让代码重新数自由文本），且需先离线核对 Step 1 输出是否可被稳定解析，再决定是否预注册付费臂。
4. 本轮无付费实验，累计成本不变（¥1090.109243）。

## 4. 证据文件

- `evidence/longmemeval/rerank-stage.json`
- `evidence/longmemeval/mr-failure-mechanisms.json`
- `evidence/longmemeval/cross-encoder-rerank-audit.md`
