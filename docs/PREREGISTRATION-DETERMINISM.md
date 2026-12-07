# Pre-registration: `D1` — the arm reads the vectors it restored

Written **before** the dispatch. Criteria, thresholds and the consequence table are below; the run id is
filled in afterwards.

## 1. What moved

One line of the arm's assembly: the product's index is handed `withProcessEmbeddingCache(embedding)` instead
of the bare provider client. Nothing about the reader, the judge, the prompt contract, the rooms, the window
or the dataset.

**Why it had to move.** `47795560434` (`R1c`) printed

```text
Restored 291294 embedding vectors from /home/runner/work/cortex/cortex/data/embedding-cache.bin
...
selfIndex=indexes:484+turns:117332+texts:81601+hits:35747+reuse:true+rerank:0/0+degraded:0
```

`Restored 291294` says the run had the corpus' vectors on disk. `texts:81601` says it bought 81,601 of them
again: `SearchIndex` hands the memo's *misses* to `counted`, and the memo is per `CortexMemory` — which the arm
builds **once per question per pass**, 484 times in this dispatch. The provider is not reproducible across
calls (this repository says so where it priced it), so each pass ranked the same corpus on slightly different
numbers, and a boundary moved: `promptVariants` was `2` on **14 of 121** `MR` questions *inside one arm*, and
`5 of 121` prompts differed between the arm and its same-commit control.

## 2. The payload

Identical to `R1d` (`47815613441`) in every field the dispatcher takes: `capability=MR`, `limit=0`,
`ablation_runs=4`, `model` at its registered value (`deepseek-chat`), `CORTEX_JUDGE_MODEL=deepseek-chat`,
`thinking=multi-session+temporal`, the other 17 switches at their registered values.

Departures declared at dispatch: `['capability', 'judge']` — the same two `R1d` declared. `model` is **not** among
them, which is the point: `D1` is the control arm of `R1c`/`R1d` with the instrument repaired underneath it.

## 3. Criteria (all five, or the dispatch does not count)

| # | Claim | Threshold | Why this number |
| --- | --- | --- | --- |
| `D1.1` | The four passes of a question send one prompt | `promptVariants == 1` on **121/121** | 14 questions failed this on the same payload. A repair that leaves 2 is a repair that did not reach the ranking |
| `D1.2` | The memo counter did **not** move | `selfIndex` `texts` within ±5% of 81,601 | Control, not a goal. `texts` counts what the *memo* forwarded, and the memo is still per instance. If it moved, the change reached a different layer than the one this registration names and `D1.1` would be measuring something else |
| `D1.3` | The provider was asked for an order of magnitude fewer texts | log line `Embedding source: <liveTexts> text(s) bought` with `liveTexts < 10,000` | The restored cache holds 291,294 vectors for this dataset; the arm asked for 81,601. A run that still buys them did not read the cache |
| `D1.4` | The verdicts land where the reader puts them | pooled accuracy within **±4 questions** of `R1d`'s 101/121 (83.47%) | The change moves *which* vector the ranking used, not the reader. A larger move means the endpoint's per-call noise was worth accuracy — a finding, not a pass |
| `D1.5` | The judge is still pinned | artifact `judge.source == "pinned"`, `judge.model == "deepseek-chat"` | The standing condition since `R1c.4`; a run that cannot say who graded it is void |

## 4. Consequence table (written before the reading)

| Reading | Conclusion | Action |
| --- | --- | --- |
| All five hold | **The window is a function of the question.** `MR`'s reader axis becomes readable for the first time, and the two invoices already paid (`R1c` ¥11.60, `R1d` ¥6.40) bought an instrument rather than a result | Re-dispatch the treatment (`v4-pro`) on the same commit; `R1c.3`'s 121/121 becomes evaluable and the `+5` threshold is read on a pair that can carry it |
| `D1.1` fails, `D1.3` holds | The cache is read and the prompt still moves — the noise is **not** the provider's | Open the ranking digest (`I12`): per question per pass, a 16-hex digest of the ordered ids, so a flip is localisable to (question, pass, position) without a second 40-minute run |
| `D1.3` fails | The decorator is not on the path the index takes | The registration's premise is wrong and no conclusion about the reader follows; fix the wiring before dispatching anything else |
| `D1.4` fails by more than four questions | Accuracy depended on the noise | Record it: a reading taken on a non-reproducible ranking was partly a lottery, and every earlier `MR` number inherits that caveat |
| `D1.5` fails | Void | The judge pin did not survive the workflow run; fix and re-dispatch |

## 5. Cost and wall clock

One dispatch, 121 questions × 4 passes × 2 sides (feature + reference), the same shape as `R1d`, whose invoice
was **¥6.40** at 40 minutes. Upper bound declared: **¥12** (`--no-budget`, with the bound stated in the log as
the two prior `MR` runs' pattern). The predicted saving is the 81,601 embedding texts; at this dataset's
average turn length that is roughly 5M tokens, which at Zhipu's published rate is under ¥3 — so the dispatch is
not justified by its saving, it is justified by `D1.1`.

## 6. Run

`D1` = `47835013092`（commit `f4179d8c`，2026-12-07T13:50:44Z 派发；`capability=MR`、`limit=0`、
`ablation_runs=4`、`model=deepseek-chat`、判官 `pinned`/`deepseek-chat`）。读数回填在
`04-execution-tracking-report.md` §236.139 之后。
