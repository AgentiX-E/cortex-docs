# 预登记：证据块的格式密度（stamp-on-change + 角色标签省略）

> 状态：**已接线、已定价、待派发**。判据在派发前写死；接线完成于 `P5` 的实现轮（`§236.129`）。
> 账户阻塞（`46652319719`，2026-12-01T13:04 的 `1113`）已按仓库方确认解除。

## 1. 机制

证据块里每个 turn 前面都带 `[date] time` 与 `user:`。普查（`cortex/docs/AUDIT-EVIDENCE-DENSITY.md`）在
121 道 MR 题上量到：

| 成分 | 占送达块 |
|---|---:|
| turn 正文 | 83.22% |
| `[date]` 前缀 | 10.91% |
| `user:` 标签 | 3.05% |
| 序号 + 分隔 | 2.82% |
| **格式合计** | **16.78%** |

两个**无损**改动：

1. **stamp-on-change**：只有当本 turn 的 stamp 与上一个不同时才打印。121 道题里"同一 stamp 在另一个 stamp 之后
   再次出现"的次数是 **0**，所以每个 distinct stamp 恰好构成一段连续区间（中位 5 个 turn，最大 38）；一段只打一次
   与每 turn 打一次承载同一份 turn→日期映射。省 **8.42%**。
2. **uniform-role omission**：送达的 turn 全为 `user` 时（`evidenceRoles: user` 的臂就是这样，`roleCensus`
   121/121 报 `{user: n}`），省略该标签。省 **3.05%**。

合计 **11.47%**，即 45,885 字符房间里 **5,263 字符** ≈ 按臂自己 228 字符/turn 折算 **23 个 turn**。

## 2. 为什么它不是"压缩证据"

- 规则是"变了才打"，不是"每段只打第一个"：逐 turn 时间戳都不同的语料（真实聊天记录）一个字符都不会被省。
- 会话级日期本就在 `Session N` 边界上（`sessionClock`），改动让 per-turn 副本与它一致，而不是新增断言。
- 去重规则、合并句、`Session N` 头、序号全部不动。

## 3. 单变量声明

| 项 | 值 |
|---|---|
| 对照 | 登记臂（`ask=verbatim-acts`, 48,460 房间, `400`, `evidenceRoles=user`, `relevance=self-index`, `promptContract=evidence-blocks-unsourced`）|
| 处理 | 同一臂，仅 `promptContract=evidence-blocks-compact` |
| 声明字段 | `promptContract`（取值变化），其余 36 字段逐字相同，由 `--config` 比较 |
| 可达性 | 产品侧的 `PROMPT_CONTRACTS` / `RENDERING_BY_CONTRACT` / `ASSEMBLY_BY_CONTRACT` / `CONTRACT_INSTRUCTIONS` 四表与 eval 侧的三表同轮登记；`renderingRoutes` 与 `assemblyRoutes` 都由产物记录 |
| 题量 | MR 121 × 4 repetition，同 job 双格 |
| 成本 | **11.74 CNY**（实测投影：0.0243 CNY/question-run × 121 题 × 4 次）|

## 4. 判据（派发前写死）

| # | 判据 | 门槛 | 失败意味着 |
|---|---|---|---|
| `E1` | MR 正确率 | **≥ 88%（+7 题）** | 密度不是变量；剩下的只有读法，且本轴关闭 |
| `E2` | 每问 prompt token | **≤ 对照的 1.00**（同房间，字符只减不增） | 接线错误——省下来的字符没有变成房间 |
| `E3` | 送达 turn 数 | **≥ 对照 + 15** | 省下的字符没被选择层花掉（`chooseEvidence` 仍按原宽度切） |
| `E4` | 其它能力 | 无一项下降超过噪声带（§13.203.4 的 9.3 题按 121/470 折算 ≈ 4.7） | 省标签伤害了时间推理 |
| `E5` | 逐题字节审计 | 每道题的送达块只少字符、不换 turn 的**内容** | 改动泄露到内容层 |

`E3` 是这一轴的真正主张：省字符的目的不是省 token，是**给房间换回 23 个 turn**。只满足 `E2` 而不满足 `E3`
说明改动只降成本、没换覆盖，那时正确率不动是可预期的，不能当成机制失败。

## 4.1 成本的一处更正（派发前，2026-12-07）

原文写 **≈6.9 CNY（3.45/臂）**，是按**两次**重复算的；本页登记的是**四次**重复。计价器按
`capabilityRates.measured` 的 0.0243 CNY/question-run 给出 121 × 4 = 484 × 0.0243 = **11.74 CNY**，
派发时以 `--budget 12.5` 放行。低估的原因是重复数，不是价格变动；`PREREGISTRATION-LEXICAL-RECALL.md`
的 14.26 是同一条费率下的正常读法。这是本项目第三次"先算错再更正"（前两次在 `§236.128`）。

## 5. 接线方式的一处修正（派发前，2026-12-07）

原登记把处理写成**新字段** `evidenceStamps: 'on-change'`。实现轮改成了**新 contract** `evidence-blocks-compact`
（其 rendering 为 `labels-on-change`）。三处理由，都写在派发之前，因此不是事后调整判据：

1. `benchmark-cortex-memory.yml` 的 `workflow_dispatch` 输入已达 GitHub 的 25 上限（`test_no_workflow_sits_at_the_input_ceiling`
   守着这一条），而 contract 正是既有"如何渲染"的那条轴（`§13.279`、`§13.283`、`§13.346` 三次都是这么加的）。
2. 新字段要在四环接线（产品选项、arm 选项、workflow、dispatcher）并在产物里多出第 38 个字段，每一环漏一处就是
   `§13.383` 的"配置写了、运行没收到"。contract 的四张产品表 + 三张 eval 表是编译器与普查测试同时守着的。
3. 对照与处理因此只差一个字段值，`--config` 的比较不需要新代码。

**诚实登记的代价**：处理是一条 rendering、两条规则（stamp-on-change 与全 user 省略标签）捆在一起。所以 `E1`
成立时它是"这条 rendering 有效"的结论，**不是**"其中哪条规则有效"的结论；若成立，分解两规则是下一轴的第一个候选
（成本 ≈¥6.9/次，判据沿用 `E1`），若不成立则整条轴关闭，不分解。

## 6. 不 license 什么

- 不改默认值。默认仍是 per-turn（逐字节复原），因为 91.25% 与 82.64% 都是在那个渲染上测的。
- 不外推到 `TR`：普查是 MR-only 的产物，`temporal` 共用渲染器与角色过滤，**预期**成立，预期不是测量。
- 不与词项权重（`idf`）同一次派发：那是两个变量，且 `idf` 自己有独立的预登记与判据。
