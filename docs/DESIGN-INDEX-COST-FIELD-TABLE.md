# 设计：`IndexCost` 字段表的单一来源

**状态**：设计完成，未实现。**前置事实**：§236.188。
**触发**：加一个 `string | null` 字段需要改 11 个文件，`pnpm check` 红了 4 次。

---

## 一、问题陈述

`IndexCost` 是产品自己报的检索账单。它的形状在这个仓库里有 **8 份副本**：

| # | 位置 | 形式 | 谁维护 |
| --- | --- | --- | --- |
| 1 | `cortex-memory/src/retrieval/search-index.ts` 的 `IndexCost` | 权威类型 | 产品 |
| 2 | 同文件的 `SearchCensus` | 单题版，字段更多（`pool`/`k`/`channels`/`embedFailure`） | 产品 |
| 3 | 同文件的 `foldIndexCost` | 逐字段相加 | 产品 |
| 4 | `cortex-eval/src/report.ts` 的 `MemoryArmConfig['selfIndex']` | **手抄**，因为 eval 不能 import memory | 评估 |
| 5 | `cortex-eval/src/bench-memory-arm.ts` 的 `INDEX_COST_COUNTERS` | 计数器名清单 | 评估 |
| 6 | 同文件的 `emptyIndexCost()` | 零值字面量 | 评估 |
| 7 | 同文件的 `indexCostAcross` | 跨实例折叠 | 评估 |
| 8 | 五份测试夹具 + `cortex-eval` 的 `cost()` helper | 各写一遍字面量 | 测试 |

`bench-memory-arm.ts` 里有一条 `unknown` 守卫——"the product reports index counter(s) this harness does not fold"——它在**运行时**把 #4/#5 钉在一起，能抓"产品多报了一个计数器而评估侧没接"。它抓不到：

- **类型层**：#4 缺字段时，spread 赋值不触发 excess/missing 检查（只有当值处恰好是对象字面量才会，§236.188 里 `emptyIndexCost()` 正是那样被抓到的）。
- **非计数器字段**：`rerankFailure` 是 `string | null`，不在 `INDEX_COST_COUNTERS` 里，那条守卫按名字过滤时要单独放行，否则每次产品多一个文本字段都会让守卫误报。
- **测试夹具**：#8 全部由 TypeScript 直接构造，只受"目标类型有该字段"约束，不受"与产品一致"约束。

一次字段改动的实际代价：**11 个文件、4 次 CI 红、约 1 小时墙钟**（每次 `pnpm check` 8 分钟，含 typecheck / 4,300 个 Python 测试 / 覆盖率门 / 导出普查 / 文档交叉校验）。

这不是"优雅"问题。它已经在连续两个字段（`rerankChars`、`rerankFailure`）上各付一次。

---

## 二、目标

1. **一个字段只在一处声明**，其余全部派生。
2. 加一个字段的改动面：**表 1 处 + 生产者 1 处 + 消费者 1 处 = 3 处**。
3. 不改变序列化形状：投影 JSON 的键集保持不变（`efficiency-frontier.mjs` 与 `room-pair-reading.py` 读它）。
4. 不改变跨版本比较语义：`selfIndex` 仍在 `CENSUS_FIELDS` 里被 `configDelta` 跳过。

## 三、设计

### 3.1 位置：`cortex-core`

```
packages/cortex-core/src/retrieval/index-cost.ts        (new)
```

理由：`cortex-memory` 与 `cortex-eval` **都**依赖 `cortex-core`，而 `cortex-eval` 不依赖 `cortex-memory`（方向是 memory → eval，见 `bench/run-ablation.ts` 的头部说明）。表放在唯一的共同祖先上，两侧都是向下引用，无循环。

### 3.2 表的形状

```ts
/** One field of the product's index bill, and what kind of thing it is. */
export type IndexCostFieldKind = 'count' | 'flag' | 'text';

export const INDEX_COST_FIELDS = {
  indexes: 'count',
  turns: 'count',
  embedCalls: 'count',
  embedTexts: 'count',
  memoHits: 'count',
  rerankCalls: 'count',
  rerankDegraded: 'count',
  rerankPairs: 'count',
  rerankChanged: 'count',
  rerankClipped: 'count',
  rerankChars: 'count',
  embedDegraded: 'count',
  queries: 'count',
  reuse: 'flag',
  rerankFailure: 'text',
} as const satisfies Record<string, IndexCostFieldKind>;
```

派生：

```ts
type OfKind<K extends IndexCostFieldKind> = {
  readonly [F in keyof typeof INDEX_COST_FIELDS as (typeof INDEX_COST_FIELDS)[F] extends K ? F : never]:
    (typeof INDEX_COST_FIELDS)[F] extends K ? (K extends 'count' ? number : K extends 'flag' ? boolean : string | null) : never;
};

export type IndexCost = OfKind<'count'> & OfKind<'flag'> & OfKind<'text'>;
export const INDEX_COST_COUNTERS = names('count');   // readonly string[]
export const INDEX_COST_TEXT = names('text');
export function emptyIndexCost(): IndexCost;         // 零值由 kind 决定
export function foldIndexCost(previous: IndexCost | undefined, census: IndexCost): IndexCost;
```

`foldIndexCost` 的语义按 kind 决定，**并且这条语义只写一次**：

| kind | 折叠 |
| --- | --- |
| `count` | 相加 |
| `flag` | 合取（`previous && next`） |
| `text` | 保留首个非空（`previous ?? next`） |

### 3.3 两侧如何消费

| 副本 | 改造 |
| --- | --- |
| `cortex-memory` 的 `IndexCost` | `export type { IndexCost } from '@agentix-e/cortex-core'`（或直接删掉本地的，改为 re-export） |
| `cortex-memory` 的 `foldIndexCost` | 删除本地实现，用 core 的（或 re-export） |
| `report.ts` 的 `selfIndex` | `readonly selfIndex?: IndexCost \| undefined;`——**import type**，不再是手抄 |
| `bench-memory-arm.ts` 的 `INDEX_COST_COUNTERS` | 改用 core 的 `names('count')` |
| `bench-memory-arm.ts` 的 `emptyIndexCost` | 改用 core 的 |
| `bench-memory-arm.ts` 的 `indexCostOf` | 校验循环改为 `for (const key of INDEX_COST_COUNTERS) ...` + `for (const key of INDEX_COST_TEXT) ...`，`unknown` 过滤改为 `key !== 'flag 名'` 之类，全部从表读取 |
| 五份测试夹具 | 统一用 `indexCostFixture(overrides)` |

`MemoryArmConfig` 里 `selfIndex` 目前是**内联字面量类型**（带 20 行注释说明每个字段）。改造后注释跟着字段走——每个字段的语义说明应该**移进表**，用 `satisfies` 旁边的一份文档常量承载：

```ts
/** Per-field prose, read by nobody at runtime and by every reader of the type. */
export const INDEX_COST_NOTES: Record<keyof typeof INDEX_COST_FIELDS, string> = { ... };
```

这是这次改造**唯一增加**的东西，也是它的主要收益：每个字段的"为什么它存在"从七处散落的注释收成一处。

### 3.4 不做什么

- **不合并 `SearchCensus` 与 `IndexCost`**。前者是单题的（`k`/`pool`/`channels`/`embedFailure` 在多次检索之间没有意义），后者是跨题的总和。合并会让"总和"里出现一个只有最后一次检索有意义的字段——这正是 §14.22 那类截断分母缺陷的形状。`SearchCensus` 的字段表**也**可以派生自同一张表（取其中 kind 兼容的子集），但那是第二步。
- **不引入 JSON Schema / zod**。序列化已经在四个地方被读（`report.ts`、`readout-arm-run.py`、`efficiency-frontier.mjs`、`room-pair-reading.py`），引入运行时校验器会让"字段是否存在"从编译期问题变成运行期问题。
- **不改任何已提交产物的可读性**。投影的 `config.selfIndex` 键集不变。

---

## 四、迁移步骤

| 步 | 内容 | 验收 |
| --- | --- | --- |
| P0 | `cortex-core` 建 `index-cost.ts`：表、派生类型、`emptyIndexCost`、`foldIndexCost`、notes | core 的分支/行覆盖 100%；`foldIndexCost` 三种 kind 各有测试 |
| P1 | `cortex-memory` 改用它：删本地 `IndexCost`/`foldIndexCost`，`SearchCensus` 保留但 `IndexCost` 由 core 派生 | memory 全量测试绿；`index-cost.test.ts` 的 `toEqual` 精确形状不变（键集一致） |
| P2 | `cortex-eval` 改用它：`report.ts` 的 `selfIndex` 改为 `IndexCost`；`bench-memory-arm.ts` 的四个副本派生 | eval 全量测试绿；**五份夹具换成 `indexCostFixture`**，diff 应当只是 import 改变 |
| P3 | 元测试：一个测试**从表生成**一个夹具，断言 `indexCostOf` 接受它、`unknown` 守卫拒绝一个多出来的键 | 这条测试是"下次加字段只改一处"的**证明**，不是声明 |

P3 的测试形状：

```ts
it('accepts every field the table declares, and refuses one it does not', () => {
  const record = indexCostFixture();                      // 从表生成
  expect(indexCostOf(systemReturning(record))).not.toBeNull();
  expect(() => indexCostOf(systemReturning({ ...record, invented: 1 }))).toThrow(/does not fold/);
});
```

---

## 五、代价与收益

| 项 | 现在 | 改造后 |
| --- | ---: | ---: |
| 声明字段的位置 | 8 | 1 |
| 加一个 `count` 字段的改动文件 | 11 | 3 |
| 加一个 `text` 字段的改动文件 | 11 | 3（表 + 生产者写它 + 消费者读它） |
| 一次改动的 CI 红 | 4 次 × 8 分钟 | 0–1 次 |
| 工作量 | — | 约 4 小时（含 TDD 与两次全量 check） |

不做这件事的代价是可测的：过去两个字段各付了一次 11 个文件 + 4 次红灯。第三个字段（`relevanceTopK` 两段式会带来 `poolCandidates` 与 `sentToRerank` 两个计数器）已经在设计里。

## 六、风险

1. **`cortex-core` 的导出面增长 5 个符号**（表、类型、两个函数、notes）。导出普查会把它们列为需要调用方的成员——而它们**有**调用方（两个包），所以不会成为孤儿。这需要一次 `export-census-baseline.json` 的 totals 更新。
2. **`report.ts` 的 20 行字段注释要搬家**。搬错了就是"字段还在、理由没了"，而理由是这批字段唯一的防线（`rerankChars` 那次事故说明了这一点）。迁移时逐字段比对，diff review 的重点在注释而不是代码。
3. **`foldIndexCost` 从 memory 搬到 core 会改变 `foldIndexCost` 的 import 路径**，而它是 `memory` 的公共导出。保留一个 re-export 以维持 `@agentix-e/cortex-memory` 的表面不变。
