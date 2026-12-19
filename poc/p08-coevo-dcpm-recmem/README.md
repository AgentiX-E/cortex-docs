# cortex-intro-poc — executable evidence for CoEvo-Mem / DCPM / RecMem

Payload for the decision recorded in `../../docs/11-coevo-dcpm-recmem-introduction.md` and the plan in `../../docs/cortex设计优化和实现推进计划.md`.
Every experiment imports the **built** cortex packages (`packages/*/dist`) and the real
standard-library helpers (`mcnemarExact`, `wilsonScoreInterval`) — nothing here re-implements
cortex's credit chain, graph, type expansion, budget filler or significance tests.

## Run

```bash
# Build the sibling cortex checkout first, then:
node p08-coevo-dcpm-recmem/run-all.mjs   # all five experiments, writes results/*.json
node p08-coevo-dcpm-recmem/src/e1-coevo.mjs  # single experiment
# CORTEX_ROOT=/path/to/cortex overrides sibling-checkout discovery.
```

No network, no LLM, no judge. Fixed seeds `[11, 23, 42, 101, 777]`, injected epoch clocks,
no `Math.random()` and no `Date.now()` in any experiment.

## What each experiment answers

| id | file | question |
| --- | --- | --- |
| E0 | `src/e0-surface.mjs` | Does the real build expose the surface the three methods need (176 core exports, credit chain, typed graph, auto-expanding credit, supersedes exclusion, budget cap)? |
| E1 | `src/e1-coevo.mjs` | Does the closed loop help (routed residual policy, memory evolution, alternating freeze vs simultaneous)? |
| E2 | `src/e2-dcpm.mjs` | What is the conditional marginal effect of supersedes chains, System2 schema/intention, cross-domain collision? |
| E3 | `src/e3-recmem.mjs` | Does fixed-slot compression preserve retrieval quality at equal token budget, and is stream consistency stable? |
| E4 | `src/e4-invariants.mjs` | What integration invariants hold (determinism, clamping, deletion, budget, supersedes) and which CI instruments pass? |

## Scope statement

E1–E3 are **synthetic proxies** with fixed deterministic worlds. They establish feasibility,
mechanism interaction and the sign of each component in a controlled setting — they are **not**
LongMemEval/LoCoMo/BEAM accuracy and must not be quoted as such. The authoritative numbers require
the preregistered A/B runs on the real harness (see the plan §7), budgeted separately.
