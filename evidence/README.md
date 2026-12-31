# 证据目录

这个目录**不是文档**，是记录。它存在的理由只有一条：`docs/01`–`docs/04` 里每个数字都能被追到
一次运行、一份产物或一篇论文。

**阅读顺序**：如果只想理解项目，读 `docs/` 四份即可，本目录不需要读。
只有当你需要复核某个具体结论时才进来。

## 内容

| 路径 | 是什么 | 怎么用 |
|---|---|---|
| `longmemeval/` | 94 篇验收判决、根因审计、分析脚本、dispatch 脚本、run id 与日志（2026-09 至 2026-10） | 按 `longmemeval/00-ANALYSIS-README.md` 的索引；结论已抽取进 `docs/04` §2、§4 |
| `longmemeval/run-ids/` | 每次实验的 GitHub Actions run id | 用 `dispatch/download_*.sh` 重新下载产物 |
| `longmemeval/scripts/` | 分析脚本（Python / Node），读取下载的产物 | 脚本注释写明它读什么、算什么 |
| `longmemeval/40088479628/` | **一次调用里同时测两个系统**的产物（`reference-pipeline` 43.40% 对 `cortex-memory` 80.80%，McNemar p=1.694e-33） | 复核"81.0% 与 44.2% 是两个系统"这一结论的唯一物证；`README.md` 说明它为什么存在、删了哪两个字段 |
| `tokenizer/` | 多语分词契约独立复验（2026-12-24，0 CNY）：三分词器 R@1/R@10/MRR、真实 `planEvidenceRoom`/`SearchIndex` 可达性、英文等价探针 | 脚本 + `results.json` + `README.md`；支撑 `docs/PLAN-TENCENTDB-AGENT-MEMORY-ADOPTION.md` §3.1 |
| `competitor-acceptance.json` | 竞品全量套件交叉验收（2026-12-29，0 CNY）：W3C RDF 1.1 五语法 993 用例与 SHACL Core 1.0（98）/1.2（173）夹具，对 Apache Jena 6.4.0、Eclipse RDF4J 5.3.3、rdflib 7.6.0、pySHACL 0.40.2 逐案判定 | 由 `cortex/tools/competitor-acceptance.py` 生成；`cortex/tools/__tests__/test_competitor_acceptance.py` 断言分母与一致数（`CORTEX_COMPETITOR_LIVE=1` 可复跑）；支撑 `docs/04` §236.413 与 `docs/PLAN-INGESTION-PLAYGROUND.md` §73 |
| `release-candidate-0.1.0.json` | 发布候选冻结（2026-12-29，0 CNY）：八包 0.1.0 的版本、文件数、解包字节数与规范内容摘要（`path\0sha256` 排序行，`package.json` 键排序），及发布信号（31/31 gate、9/9 product-face、5 aim miss 带 onMiss） | 由 `cortex/tools/release-candidate.mjs --emit` 生成；`cortex/tools/__tests__/test_release_candidate.py` 断言形状、`--check` 接受与摘要漂移检测；支撑 `docs/04` §236.414 与 `docs/PLAN-INGESTION-PLAYGROUND.md` §74 |
| `io-spectrum.json` | `cortex-io` 全谱验收审计（2026-12-31，0 CNY）：built registry 的 42 个输入格式（42 有外部依据 / 0 gap）、21 个导出格式（21 有外部依据 / 0 gap），逐格式列出验收依据种类（w3c-suite / third-party-corpus / third-party-fixture / competitor-oracle / independent-interop / in-repo-tests）与证据文件 | 由 `cortex/tools/io-spectrum-audit.py` 生成，`--check` 防漂移；`cortex/tools/__tests__/test_io_spectrum_audit.py` 5 例断言分母、空 gap 清单、缺失证据与漂移检测；支撑 `docs/04` §236.432、`docs/07` §129 与 `docs/PLAN-INGESTION-PLAYGROUND.md` |
| `export-acceptance.json` | `cortex-io` 八导出格式外部独立验收（2026-12-31，0 CNY）：OWL API 5.5.0 解析 OWL Functional/Xml/Manchester 三语法（21 公理摘要一致）、rdflib 7.6 SKOS 同构（15 三元组）、pySHACL 0.40.2 正反例（违规 `email`/`name`）、Python csv、独立 TSV 反转义、官方 OBO Graphs Draft-4 schema（3 节点 / 2 边） | 由 `cortex/tools/export-oracle.py` 生成，`--check` 防漂移；`cortex/tools/__tests__/test_export_oracle.py` 9 例（7 常开 + `CORTEX_OWLAPI_LIVE=1` 2 例）；支撑 `docs/04` §236.432 与 `docs/07` §129 |

POC 的代码与结果**不在这里**，在 `poc/`（代码）与 `poc/results/`（数字）。

## 为什么记录不放在 `docs/`

`docs/` 只保留四份需要维护的文档（白皮书 / 技术设计 / 执行计划 / 追踪报告）。把 94 篇判决留在
`docs/` 里，会让"文档"与"记录"混为一谈 —— 前者需要保持最新，后者**必须保持原样**。
记录一旦被持续编辑，就不再是证据。

## 引用纪律

- 记录里的 `docs/07`、`docs/09`、`docs/13` 等编号指向**历史文档**（2026-10 之前的结构），
  全文可用 git 取回，见仓库根 `README.md` 的「历史归档」。
- 记录中的数字**只读不写**。若发现记录与文档冲突，以记录为准并修文档 —— 反向操作会使证据失效。
