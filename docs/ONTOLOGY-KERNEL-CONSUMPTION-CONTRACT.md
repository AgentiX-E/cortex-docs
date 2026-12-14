# 本体内核消费契约：把 `@agentix-e/cortex-core/ontology` 当库加载

本文回答下游消费者（NovaDB 的第三投影：query / grounding / reasoning）加载 Cortex 本体内核时
需要知道的全部事实：从哪个入口导入、哪些符号有保证、它们返回什么、哪些性质无需检查即可依赖，
以及本仓库用哪道门禁在交付前把这些事实钉住。所有数字均来自本仓库构建产物与门禁脚本的实测，
不来自下游转述。

## 1. 入口与运行时安全

```ts
import { ONTOLOGY_KERNEL_MANIFEST, compileOntology } from '@agentix-e/cortex-core/ontology';
```

- **入口**：`packages/cortex-core/package.json` 的 `exports["./ontology"]` 指向
  `./dist/ontology/index.js`，类型声明为 `./dist/ontology/index.d.ts`；`import`、`browser`、
  `worker`、`node`、`default` 五个条件指向同一个构建文件；包声明 `sideEffects: false`，
  `engines.node` 为 `>=22.0.0`。
- **构建闭包**：从 `dist/ontology/index.js` 出发可达 **43 个模块、119 条 import/export 说明符**，
  全部是相对说明符且留在 `dist/` 内——没有 `node:` 内置模块、没有裸包名、没有绝对路径。源码闭包
  为 **43 个文件、682,134 B（666 KiB）**，`tools/entry-guard.mjs` 以 719 KiB（666 × 1.08）为
  便携性预算。
- **运行时结论**：内核可在浏览器、无 I/O 的 worker 与 Node 中不加改动地加载；它没有 I/O、
  时钟、随机源或网络（`tools/ontology-independence.mjs` 检查源码构造与跨层边，8 个自检变异全
  被捕获）。
- **三道内部门禁**（不再依赖下游断言）：
  1. `tools/entry-guard.mjs`：源码闭包便携性（`packages/cortex-core/src/ontology/index.ts`）；
  2. `tools/bundle-guard.mjs --package packages/cortex-core --baseline tools/bundle-guard-core-baseline.json`：
     esbuild 0.28.2 以 `platform: browser` 打包两个子路径，基线为根入口 **58,554 B gzip**、
     `./ontology` **58,835 B gzip**；
  3. `tools/ontology-kernel.mjs`（`--self-test`）：检查包元数据、清单、构建闭包与 SHA-256 向量，
     并证明缺符号、错 arity、缺运行时条件、`node:` 导入、裸包导入五类缺陷都会失败。

## 2. 保证导出与清单

`ONTOLOGY_KERNEL_MANIFEST` 由同一子路径导出（`packages/cortex-core/src/ontology/manifest.ts`，
构建后 `dist/ontology/manifest.js`）。它给出：

- `subpath`: `@agentix-e/cortex-core/ontology`
- `entry`: `./dist/ontology/index.js`
- `types`: `./dist/ontology/index.d.ts`
- `runtime`: `{ browser: true, worker: true, node: ">=22.0.0", io: false }`
- `exports`: 30 条 `{ name, kind: "function", arity }`，`arity` 即 JavaScript `Function.length`

30 个保证符号（名字与 arity 由清单与门禁逐项核对）：

| 符号 | arity | 符号 | arity | 符号 | arity |
| --- | --- | --- | --- | --- | --- |
| `compileOntology` | 1 | `matchTerm` | 2 | `extractCandidates` | 2 |
| `exportOWL` | 1 | `enumerateBridges` | 2 | `normaliseSurface` | 1 |
| `exportSHACL` | 1 | `compileMetric` | 3 | `tokenise` | 1 |
| `validateShapes` | 2 | `planAnswer` | 5 | `canonicalJson` | 1 |
| `materializeRl` | 1 | `admitOperation` | 4 | `sha256Hex` | 1 |
| `declareIds` | 1 | `createProposal` | 1 | `iri` | 1 |
| `groundMentions` | 2 | `decide` | 2 | `literal` | 1 |
| `declareCatalog` | 1 | `applyPatch` | 2 | `canonicalQuads` | 1 |
| `verifyCatalog` | 1 | `diffDocuments` | 2 | `fingerprintQuads` | 1 |
| `compileModel` | 2 | `traverseTyped` | 2 | | |
| `declareDocuments` | 1 | | | | |

**对下游清单的两处订正（以当前代码与构建产物实测为准）：**

1. **`sha256Hex` 现在由子路径直接导出**。此前只能从 `dist/cache/sha256.js` 取；本轮把它加入
   `ontology/index.ts` 的导出，并把 `sha256Hex("abc")` 的 SHA-256 向量
   （`ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad`）写进门禁与契约测试。
   下游不再需要解析构建内部路径。
2. **`CortexRefusal` 不是 Cortex 的导出**。它是下游加载器（NovaDB `src/cortex.mjs`）自己的
   `Error` 子类；Cortex 内核的拒绝路径返回带标签的联合值（如 `{ ok: false, reason, detail }`），
   不是抛错类。保证符号因此是 30 个，而不是 31 个。

## 3. 返回形状

| 调用 | 返回 |
| --- | --- |
| `enumerateBridges` / `compileMetric` / `planAnswer`（metric 层） | `Artefact { body, provenance }`，不是 `{ value, ... }` |
| `materializeRl` | `{ quads, derived, inconsistencies, iterations, reachedFixpoint, fingerprint, coverage, datatypePairs }`（8 个键；比下游记录多出 `datatypePairs`） |
| `validateShapes` | `{ conforms, results, focusCensus }` |
| `groundMentions` | `{ grounded, held, fabricated, total }`，`fabricated` 是字面量类型 `0` |
| `compileModel`（成功） | `{ ok: true, model }`，`model.terms[].attribute` 对非列词项为 `""` 而非缺省 |

## 4. 拒绝条件（可写入消费者断言）

- **`exportOWL` 的 `label` 是可选字段**：类没有 `label` 时不抛错，只是不输出 `rdfs:label` 三元
  组；有 `label` 时输出 `rdfs:label` 字面量。下游旧记录所说"缺 `label` 会令
  `normaliseSurface(undefined)` 抛错"与当前实现不符——`normaliseSurface` 只对非字符串输入
  （含 `undefined`/`null`）抛错。
- **`compileModel`**：两个词项解析到同一列/同一表行时拒绝 `duplicate-target`；`entity` 或
  `relation` 词项携带 `attribute` 时拒绝 `attribute-forbidden`。
- **`traverseTyped`**：`hopCap` 必须是非负整数；`0` 合法（深度 0），负数、非整数、`NaN`、
  `Infinity` 返回 `bad-hop-cap`。
- **`groundMentions`**：两个标识符共享同一 label 时保留为 `ambiguous-label` 而不按顺序猜；
  `proposed` 标识符只有在其 label/alias 与 surface 相符时被接受（`via: "proposed"`），否则是
  `label-mismatch` 或 `unknown-identifier`；`fabricated` 恒为 `0`。
- **`decide`**：封闭转移表——`conclude` 将 `in-review` 推到 `approved`；`withdraw` 离开
  `published` 并恢复前一活动文档；`rejected` 对任何动作都是终态（`terminal-rejection`）；
  同一 actor 重复 `approve` 被拒为 `duplicate-approval`；低于 quorum 的 `publish` 被拒为
  `quorum-not-met`。

## 5. 覆盖计数（声明而非演示）

- **OWL 2 RL**：78/78 已实现，其中 17/17 为 false-headed witness；`materializeRl([]).coverage`
  逐字等于 `{ implemented: 78, declared: 78, falseHeadedImplemented: 17, falseHeadedDeclared: 17 }`。
- **SHACL 1.0 Core**：固定快照上 98/98（快照与判分方式见 `docs/ONTOLOGY-KERNEL.md` §5）。
- **契约测试**：`packages/cortex-core/src/ontology/__tests__/ontology-kernel-contract.test.ts`
  共 12 例，仅通过公开子路径 `../index.js` 导入，覆盖清单、返回形状、拒绝条件与审批转移表；
  `manifest.ts` 四维覆盖率 100/100/100/100。

## 6. 验证命令

```bash
node tools/ontology-kernel.mjs
node tools/ontology-kernel.mjs --self-test
node tools/entry-guard.mjs --package packages/cortex-core
node tools/bundle-guard.mjs --package packages/cortex-core --baseline tools/bundle-guard-core-baseline.json
pnpm --filter @agentix-e/cortex-core exec vitest run src/ontology/__tests__/ontology-kernel-contract.test.ts
```

## 7. 关联 issue

- `AgentiX-E/cortex#2`：子路径导出、清单、契约测试与包元数据（本仓库侧实现）。
- `AgentiX-E/cortex-docs#1`：消费契约文档（本文）。
