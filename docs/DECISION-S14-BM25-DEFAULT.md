# 决策：词法专用索引的默认加权改为 `bm25`（§236.358）

**Status:** adopted

## 一句话

**有无向量通道决定默认加权**：索引只跑词法通道时，默认 `bm25`；向量通道生效时，默认 `flat`（保持不变）。
把 `S14` 的读数从 **85.75%** 推到 **91.30%**（+5.55 点，`IE +14.34`、`KU +6.95`、`MR +5.37`、`ABS` 0），
`S14` 由 aim 转 **pass**；注册臂（带向量通道）一字未动，所有既有注册读数与配置指纹保持不变。

## 依据（三条，均可复算）

1. **机制读数**：`bm25` 词法臂 run `51709656128`（head `bdbb8594`，500 题 × 4 轮，`indexEmbedding=none`）
   总体 **91.30%**、`IE` 95.67%、`KU` 88.89%、`TR` 87.01%、`MR` 89.67%、`ABS` 100%。
2. **不伤害复核**：相对归档 `flat` 臂唯一越线的是 `TR`（89.76% → 87.01%，−2.75）。同代同 head 的 `flat` 对照
   run `51721379633`（`capability=TR`，127 题 × 4 轮）读 **87.01%**，与 `bm25` 题级多数票 **111/111 完全一致**，
   pooled 判定同为 442/508。归档对照的缺口是**代差**（房间表 / 呈现层），不是加权伤害。证据：
   `evidence/longmemeval/temporal-flat-control.json`、`docs/PREREGISTRATION-S14-TR-FLAT-CONTROL.md` §5。
3. **零成本离线证据**：本地 `lexical-recall` 仪器在同一冻结语料上，`TR` 金轮送达逐题相同（1434/1615、零召回 1），
   `bm25` 的增量全部落在 `IE`（+249 金轮）、`KU`（+171）、`ABS`（+61）。

## 作用域与不变项

| 项 | 变化 | 说明 |
| --- | --- | --- |
| `SearchIndex` 无 `embed`（或 `channels` 不含 `vector`）且未显式传 `lexicalWeighting` | 默认 `flat` → **`bm25`** | 词法专用部署的默认 |
| 有 `embed` 且向量通道生效 | **`flat` 不变** | 注册臂与全部归档注册读数不变；改默认是另一项测量，未做 |
| `S14` 证据 `evidence/longmemeval/lexical-index.json` | 改指 run `51709656128`（91.30%） | `S14` 读数 91.3% ≥ 88.0% → pass |
| `ACCEPTANCE-MATRIX.md`（cortex） | `S14` 行读数 85.8% → 91.3%，状态 aim → pass | `release-signal` aim miss 7 → 6 |
| `tools/arm-config-baseline.json` | **不改** | 注册臂仍是 `flat` + `injected` |
| 显式传 `lexicalWeighting` | 行为不变 | `flat` / `idf` / `bm25` 三取值照旧，非法值照旧拒绝 |

## 验证

- `cortex-memory`：2,570 tests 全绿（新增默认规则 3 用例）；`cortex-eval`：4,652 tests 全绿。
- `manual:check`（85 例 / 93 选项）、`docs:crosscheck`（82/83 marker）、`acceptance-check`（S14 91.3% pass）、
  `release-signal`（publishable YES，29/29 gate、9/9 产品面、6 aim miss 均带 onMiss）。
- 浏览器与产品面读数不受影响（默认只作用于无向量通道的索引；`minimal` 画像仍无索引）。
