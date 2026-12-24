# 证据：分词契约与中文可达性（`evidence/tokenizer/`）

2026-12-24 立项复验时跑的确定性离线实验。**0 次模型调用、0 CNY**；语料由脚本生成，随机种子 20261224。
被测对象是 `cortex-memory` 构建产物里的**真实函数**（`contentTerms` / `lexicalRelevance` /
`planEvidenceRoom` / `SearchIndex`），不是复述的算法。

## 文件

| 文件 | 作用 |
| --- | --- |
| `exp_tokenizer.py` | 三分词器（cortex 现状 / jieba `cut_for_search` / `Intl.Segmenter`）在 120 题纯中文与 156 题双语集上的 R@1 / R@10 / MRR；`seg.mjs` 供它取 ICU 词元 |
| `seg.mjs` | 用 Node 22 的 `Intl.Segmenter` 对输入文本做词级切分（纯 JS，无原生依赖） |
| `plan_reach_single.mjs` | 对 120 个中文问题调用真实 `planEvidenceRoom`；再用同算法、只换 tokenizer 的镜像看可达性 |
| `plan_reach_multi.mjs` | 多轮候选（金证据 + 7 干扰轮）下的同一测量 |
| `search_index.mjs` | 真实 `SearchIndex`（词法通道）在 120 条中文语料上的检索读数与 census |
| `english_parity.mjs` | 混合分词器的英文严格等价检查（ASCII 段仍走 `[a-z0-9]+`） |
| `results.json` | 上述实验的汇总读数 |

## 复现

```bash
cd /workspace/cortex && pnpm build   # 需要 packages/cortex-memory/dist；脚本默认 CORTEX_ROOT=/workspace/cortex
python3 /workspace/cortex-docs/evidence/tokenizer/exp_tokenizer.py
CORTEX_ROOT=/workspace/cortex node /workspace/cortex-docs/evidence/tokenizer/plan_reach_single.mjs   # 先跑 exp_tokenizer.py 生成 /tmp/tokexp/data.json
node /workspace/cortex-docs/evidence/tokenizer/plan_reach_multi.mjs
node /workspace/cortex-docs/evidence/tokenizer/search_index.mjs
node /workspace/cortex-docs/evidence/tokenizer/english_parity.mjs
```

`exp_tokenizer.py` 依赖 Python 3 的 `jieba`（若只做配对复现可删掉 `jieba` 两臂）；其余只依赖 Node 22。

## 读数摘要

| 指标 | cortex 现状 | jieba | `Intl.Segmenter` |
| --- | ---: | ---: | ---: |
| 120 题纯中文 R@1 / R@10 / MRR | 0.0083 / 0.0833 / 0.0447 | 1.000 / 1.000 / 1.000 | 1.000 / 1.000 / 1.000 |
| 零信号查询（120 题中文） | 120 / 120 | 0 | 0 |
| 156 题双语 R@1 / R@10 / MRR | 0.6154 / 0.6154 / 0.6185 | 1.000 / 1.000 / 1.000 | 1.000 / 1.000 / 1.000 |
| 双语集里的中文 60 题 R@1 | 0 / 60 | 60 / 60 | 60 / 60 |
| 双语集里的英文 96 题 R@1 | 96 / 96 | 96 / 96 | 96 / 96 |

`planEvidenceRoom`（真实函数，120 个中文问题）：

| 候选形态 | 现状 reason 普查 | 换词元后的镜像 |
| --- | --- | --- |
| 6 个候选（1 金 + 5 干扰） | `unsignalled` 120 / 120 | `identity` 120（金候选已覆盖全部词元，无可切） |
| 8 个候选（1 金 + 7 干扰） | `unsignalled` 120 / 120 | `capped` 100 / `identity` 20 |
| 156 题双语（现状） | `capped` 96（英文）/ `unsignalled` 60（中文） | — |

`SearchIndex`（词法通道，120 条中文）：R@1 **0.0083**、R@10 0.0833、MRR 0.0447、零信号 120 / 120；census
`terms = 110`（全是数字 token，中文 0 个）。

英文等价：`english_parity.mjs` 对 4 条纯英文串（含 `alice's`、数字、连字符）逐 token 相等（4 / 4）。

## 边界

- 合成语料，不是端到端问答；测的是召回机制与到达性，不测读者。
- 双语集的英文 96 题用唯一词组合，R@1 是天花板型读数；中文集同理。它们证明的是**机制是否可达**，
  不是对外可引用的 SOTA 数字。
- `Intl.Segmenter` 的词元结果依赖运行时 ICU 版本；跨机器可复现性要求把 tokenizer 身份与版本记入
  artifact，并保留一个纯码点的确定性回退。这一点写在主计划 §3.2。

## T0 实施后复验（`after_t0.mjs` / `after_t0.json`，2026-12-24）

前置：在 `cortex` 仓库构建 `cortex-core` 与 `cortex-memory`（`npm run build`），数据仍是 `exp_tokenizer.py`
生成的同一份 `/tmp/tokexp/data.json`（seed `20261224`），全部调用**真实 `dist` 函数**（`contentTerms` /
`lexicalRelevance` / `SearchIndex` / `planEvidenceRoom` / `createTokenizer`）。

```bash
CORTEX_ROOT=/workspace/cortex node after_t0.mjs > after_t0.json
```

| 读数 | T0 前 | T0 后 |
| --- | ---: | ---: |
| `contentTerms('用户五月去日本旅行，偏好TypeScript')` | `['typescript']` | `['用户','五月','日本','旅行','偏好','typescript']` |
| 120 题中文词法 R@1 / R@10 / MRR | 0.0083 / 0.0833 / 0.0447 | 1.000 / 1.000 / 1.000 |
| 120 题中文零信号查询 | 120 | 0 |
| 中文 `SearchIndex` R@1 / 零信号 / census terms | 0.0083 / 120 / 110 | 1.000 / 0 / 167 |
| 156 题双语词法 R@1 / R@10 / MRR | 0.6154 / 0.6154 / 0.6185 | 1.000 / 1.000 / 1.000 |
| 156 题双语 `SearchIndex` R@1 / 零信号 / terms | — | 1.000 / 0 / 259 |
| `planEvidenceRoom` 中文 8 候选 reason | `unsignalled` 120 | `capped` 120 |
| tokenizer 身份 | — | `cjk-icu`，`degraded: false` |

双语提升全部来自中文 60 题；英文 96 题在 T0 前后都是 96/96（另有英文语料逐 token 等价单测作为硬门）。
