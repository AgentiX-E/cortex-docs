# 竞品 harness 协议核查：MRAgent / maximem harness / supermemory memorybench（§236.330）

**状态**：2026-12-23 只读核查（克隆/读源码与 README，不运行、不派发）。目的：为「固定 DeepSeek/GLM + 我方 500 题口径」的竞品 harness pilot
给出**逐项协议差异、凭据门槛与可复现路径**；全部工具均无 GPU 依赖（遵守「不需要支持 GPU」约束）。

## 0. 结论

| 仓库 | 直接可跑？ | 缺什么 | 可否 CPU |
| --- | --- | --- | --- |
| `Ji-shuo/MRAgent`（ICML 2026，arXiv 2606.06036） | **否** | `OPENROUTER_API_KEY`（读者、嵌入、判官三件套全部硬编码走 OpenRouter） | 是（torch 仅做 L2 归一化） |
| `maximem-ai/memory_and_context_eval_harness`（MIT） | **否** | `OPENAI_API_KEY`（判官）+ `GEMINI_API_KEY`（默认答案模型）+ 被测系统 key | 是 |
| `supermemoryai/memorybench` | **否** | `SUPERMEMORY_API_KEY` + `ANTHROPIC_API_KEY` / `OPENAI_API_KEY`（或 `OPENROUTER_API_KEY`） | 是 |

Runner 目前只有 `DEEPSEEK_API_KEY` 与 `ZHIPU_API_KEY`（Org secrets），因此三者**都不能原样派发**。可选路径：
① 用户新增上述任一 secret；② 把竞品 harness 的端点/模型改成 OpenAI 兼容的 DeepSeek / 智谱端点，并在新预登记里把改动逐条记为
declared departures（与本仓「注册门 + 声明偏离」同一形状）。两条路径都不需要 GPU。

## 1. `Ji-shuo/MRAgent`

**架构（从源码读出的硬事实）**

| 文件 | 事实 |
| --- | --- |
| `common/config.py` | 所有模型名映射到 OpenRouter 名字（`gemini→google/gemini-2.5-flash`、`gpt4omini→gpt-4o-mini-2024-07-18` 等）；`OPENROUTER_URL` 常量；`K1=80`（粗检索）、`K2=20`（LLM 重排）、`TAG_MAX=15`、`TAG_LIMIT=10`、`TOPIC_K=8`、`RERANK_LIMIT=20`、`MAX_ROUNDS=8`、`MAX_TOOL_CALLS=50`；路径固定为 `data/<ds>/rewrite_<model>/`、`keyword_<model>/`、`embedding/gpt_<model>/` 与 `result/<ds>/` |
| `llm/embeddings.py` | `OpenAI(api_key=OPENROUTER_API_KEY, base_url="https://openrouter.ai/api/v1")`；`model="text-embedding-3-large"`（3072 维），`batch_size=96`、`max_retries=5`、指数退避 |
| `eval/judge.py` | 硬编码 `base_url="https://openrouter.ai/api/v1"` 与 `model="openai/gpt-4o-mini"`；`ACCURACY_PROMPT` 为宽松判分（"be generous … as long as it touches on the same topic"），`temperature=0`，JSON `label` |
| `eval/evaluate_reasoning.py` | 每类输出 F1 与 LLM-judge 准确率；`category == 5`（LoCoMo adversarial）用字符串 `"Not mentioned"` 判分；`--allfile` 聚合 |
| `data/get_data.py` | 读入 `list` 形态样本（`sample_id` / `conversation` 的 `session_N` + `session_N_date_time` / `qa`）；**`dataset == "LM"` 时 `if speaker != "user": continue`——只保留 user 轮**；把 `metadata.question_date` 注入每个 `qa` |
| `run.py` | 每样本 `ThreadPoolExecutor(max_workers=10)`；`--ca` 过滤 LM 类别（README 写 `{0|1|2}`）；`LM` 的 `temporal-reasoning` 问题把 `question_date` 作为当前日期锚点；每答一题追加一行 JSONL 到 `result/` |
| `requirements.txt` | `openai==1.108.2`、`numpy`、`torch==2.8.0`（注释明写 CPU build 足够）、`regex`、`jsonschema`、`python-dotenv`、`tqdm`、`nltk`（仅 eval 用） |
| 数据 | `data/dataset_LM.json` 走 **Git LFS**（未装 LFS 时是小指针文件）；`data/dataset_locomo.json` 在库中 |

**与我方 500 题口径的差异（全部需在预登记中显式声明）**

1. **凭据**：单一 `OPENROUTER_API_KEY` 承担读者/嵌入/判官；我方只有 DeepSeek 与智谱 key。
2. **嵌入**：`text-embedding-3-large`（3072d，OpenRouter）≠ 我方 `embedding-3`（智谱，1024d）或离线 ONNX fallback。
3. **判官**：`gpt-4o-mini` + 宽松提示 ≠ 我方 `deepseek-chat`（`judge.source=reader`，LongMemEval 官方口径）。
4. **语料形态**：`get_data.py` 在 LM 上**丢弃 assistant 轮**；我方 500 题语料含 user+assistant。
5. **类别覆盖**：README 写明 LM 只跑 `--ca {0|1|2}`（其 0=multi-session、1=single-session-user、2=temporal-reasoning），
   不含 preference / knowledge-update / single-session-assistant；与我方 `IE/MR/TR/KU/ABS` 五组不可逐题对齐。
6. **重复数**：默认单次运行；我方为 4 重复掩码均值。
7. **建库成本**：每样本先做一次改写+关键词抽取（论文口径 118k token/样本，含建库），再加每题最多 8 轮、50 次工具调用；
   全 500 题成本与时长都远超本轮预算，因此只可能做**小子集 pilot**（例如单类 20–30 题），且须先立预登记。

**公平使用的方式（后续）**：新增 secret 或改端点（chat→DeepSeek/智谱 OpenAI 兼容端点；embedding→智谱 `embedding-3`；
judge 固定我方判官）；`--ca` 选一个与我方能力组可比、且在其支持范围内的类别（multi-session 与 temporal 都有对应）；
对同一子集同时跑我方 harness，结果只作 **harness 级**对照，不与 500 题主表混排。

## 2. `maximem-ai/memory_and_context_eval_harness`

- MIT，Python 3.10+。需要 `OPENAI_API_KEY`（判官）+ `GEMINI_API_KEY`（默认 LongMemEval 答案模型）+ 被测 provider 的 key
  （Synap `maximem-synap==0.5.8` / Mem0 / Zep / Supermemory）。
- **统一五步**：`Ingest → Search → Answer → Evaluate → Report`；provider 适配器负责前两步，harness 负责后三步，
  所以所有系统同一答案提示词、同一判官（`runner/types.py` 的 `Provider` 抽象；`docs/BUILD_YOUR_OWN_ADAPTER.md`、
  `docs/ADAPTER_SPEC.md`）。
- LongMemEval-S runner：`python -m benchmarks.longmemeval.run --user-prefix <p>`；只接受 S split（按文件断言，拒绝其他 split）；
  官方口径 `openai/gpt-4o` 判官 + LongMemEval 自己的按题型提示；默认答案模型 `gemini-3.8-flash`；输出 `REPORT.md`、
  `summary.json`、`by_category.json`、`manifest.json`、`questions.jsonl`，断点可恢复。
- 公开读数：470 可答题 **95.7%**（450/470）、500 题 **95.6%**（478/500）、Recall@20 **98.1%**（461/470）；
  LoCoMo 1,540 题（cat 1–4）**93.2%**（`gpt-5-mini` 答+判）。
- 规模与耗时：S split 约 **23,867 sessions / 246,750 turns**，数据集约 277 MB（需 `scripts/download_datasets.py`）；
  README 自报 Synap 在 ingest 并发 12 下仅 444 道非 single-session-assistant 题就约 **50 小时**。
- 可借鉴处：`docs/DEVIATIONS.md` 逐条记录「与公开协议的差异」——与我方 declared departures 同构；`Provider` 接口与我方
  `tools/competitor-sut/*` 的驱动接口形状一致，接入成本主要在凭据（OPENAI/GEMINI/厂商 key），不在协议。

## 3. `supermemoryai/memorybench`

- 定位「OpenBench for memory benchmarks」：Python 3.12+（或 `uv`）；`SUPERMEMORY_API_KEY` + `ANTHROPIC_API_KEY` +
  `OPENAI_API_KEY`（或 `OPENROUTER_API_KEY`）。
- 运行的是**上游作者自己的数据集、提示词与 Python 评测器**，commit 以 SHA-256 钉住；每次 HTTP 调用写入 hash-chain ledger；
  支持 `verify`（离线校验 ledger、freeze barrier、pins、重算分数）、`audit`（答案泄漏与判官提示完整性）、`report`、`compare`。
- 覆盖：BEAM（100K–10M）、LongMemEval-S（500 题，上游 `xiaowu0162/LongMemEval` 评测器）、LongMemEval-V2、LoCoMo（1,540，
  钉版 Mem0 LLM judge）、ATM-Bench（1,013）、DolphinBench（600）。
- 初始只支持 Supermemory 一个 provider 端到端，其他系统需同一 interface 接回。
- 可借鉴处：hash-chain ledger、`verify`/`audit`（判官提示完整性、答案泄漏）与 `compare`；同样缺 Runner secret，不派发。

## 4. 下一步（不派发，先决条件）

1. 若用户可提供 `OPENROUTER_API_KEY`（MRAgent）或 `OPENAI_API_KEY`+`GEMINI_API_KEY`（maximem），直接按各自默认协议跑小子集 pilot。
2. 若不能新增 secret：先写一份新预登记，把「端点改到 DeepSeek/智谱 OpenAI 兼容接口、嵌入改智谱 `embedding-3`、判官钉
   `deepseek-chat`」列为 declared departures，再按 spend-projection 同口径先估预算（单类 20–30 题上限）后派发。
3. 任何 pilot 都只作 harness 级对照（同子集同判官的两套 harness 对比），不与 cortex 500 题主表混排。
