#!/usr/bin/env python3
"""Plot the LLMs4OL 2026 accuracy-versus-cost readings on one two-panel figure.

Every cortex point comes from a Runner artifact whose token ledger is recorded in the artifact
(`llms4ol-report.json`); cost is the artifact's declared peak-rate CNY divided by the number of
scored cases and scaled to 100 cases so a 120-case and a 1799-case run are on one axis. The 2026
champion/基线 numbers (arXiv:2608.27101, pro-team: Qwen2.5-14B-Instruct + all-MiniLM-L6-v2 RAG)
are drawn as horizontal reference lines only: the paper discloses truncation and output ceilings
(3072 input, 900/320 output) but no token bill, so plotting an x for it would be invented.

Provenance:
  Task B 120 exact 0.8343, 69,480+6,568 tok, CNY 0.191504  run 49553466561
  Task B 600 exact 0.8348, 349,461+33,582 tok, CNY 0.967578  run 49573362706
  Task B 1799 exact 0.8297, 1,057,986+100,104 tok, CNY 2.916804  run 49575946009
  Task B 1799 fuzzy 0.8318 (offline rescore, same token ledger)
  Task B 20 Pro thinking 0.8797, 12,911+34,820 tok, CNY 1.056339  run 49592142278
  Task A 120 exact 0.6115, 61,941+14,582 tok, CNY 0.240538  run 49555447153
  Task A 2018 exact 0.6355, 1,055,629+249,828 tok, CNY 4.109882  run 49582167810
  Task A 2018 fuzzy 0.7396 (offline rescore, same token ledger)
  Task B 1799 semantic 0.8332 (official nomic-embed-text-v1.5 vectors, offline rescore, ¥0; run 49604378566)
  Task B 1799 completion pass exact 0.9212 (incremental CNY 1.068010, 426,273+26,933 tok, run 49718116605)
  Task B 1799 completion pass fuzzy 0.9252 (offline rescore, same ledger)
  Task B 1799 completion pass semantic 0.9285 (official nomic vectors, offline rescore ¥0; run 49719011040)
  Task B 1799 term-typing pass exact 0.9240 (incremental CNY 0.011008, 4,872+158 tok, run 49752284730)
  Task B 1799 term-typing pass fuzzy 0.9280 (offline rescore, same ledger)
  Task B 1799 term-typing pass semantic 0.9313 (official nomic vectors, offline rescore ¥0; run 49752446592)
  Task A 2018 semantic 0.7372 (official nomic-embed-text-v1.5 vectors, offline rescore, ¥0; run 49604385047)
  Task A 2018 term-typing pass exact 0.6610 (incremental CNY 0.058398, 18,479+2,680 tok, run 49763930038)
  Task A 2018 term-typing pass fuzzy 0.7484 (offline rescore, same ledger)
  Task A 2018 term-typing pass semantic 0.7459 (official nomic vectors, offline rescore ¥0; run 49764309003)
  Task A 2018 constrained typing pass exact 0.6659 (incremental CNY 0.067712, 22,288+2,892 tok, run 49794637254)
  Task A 2018 constrained typing pass fuzzy 0.7539 (offline rescore, same ledger)
  Task A 2018 constrained typing pass semantic 0.7514 (official nomic vectors, offline rescore ¥0; run 49795056149)
  Task B 1799 constrained typing pass exact 0.9266 (incremental CNY 0.011072, 4,872+166 tok, run 49794649077)
  Task B 1799 constrained typing pass fuzzy 0.9291 (offline rescore, same ledger)
  Task B 1799 constrained typing pass semantic 0.9322 (official nomic vectors, offline rescore ¥0; run 49795067102)
  Task B 20 Pro low effort 0.8781, 11,331+20,668 tok, CNY 0.660015  run 49603886757
  Task A 20 Pro low effort 0.6345, 10,553+55,987 tok, CNY 1.606626  run 49604974104
  Task B 100 competitor (pro-team pipeline on DeepSeek Flash) exact 0.9127, 202,367+6,327 tok, CNY 0.455350  run 49774500122
  Task B 100 same-subset cortex exact 0.9202 (predictions from full term-typing run 49752284730, scored at zero cost)
"""
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt

HERE = Path(__file__).resolve().parent
GOLD = "#b8860b"
BLUE = "#1f77b4"
GREEN = "#2a9d8f"
RED = "#c0392b"

task_b_exact = [
    (0.191504 / 120 * 100, 0.8343, "120 cases"),
    (0.967578 / 600 * 100, 0.8348, "600 cases"),
    (2.916804 / 1799 * 100, 0.8297, "1799 cases (full)"),
]
task_b_fuzzy = (2.916804 / 1799 * 100, 0.8318, "full fuzzy (offline)")
task_b_pro = (1.056339 / 20 * 100, 0.8797, "v4-pro thinking high, 20 cases")
task_b_pro_low = (0.660015 / 20 * 100, 0.8781, "v4-pro thinking low, 20 cases")
task_b_semantic = (2.916804 / 1799 * 100, 0.8332, "full semantic (official nomic vectors)")
# The completion pass reuses the prior predictions, so its pipeline cost is the prior ledger plus
# the incremental completion bill; the plotted x is that total per 100 cases.
task_b_completion_cost = (2.916804 + 1.068010) / 1799 * 100
task_b_completion = (task_b_completion_cost, 0.9212, "completion pass exact (full)")
task_b_completion_fuzzy = (task_b_completion_cost, 0.9252, "completion pass fuzzy (offline)")
task_b_completion_semantic = (task_b_completion_cost, 0.9285, "completion pass semantic (official nomic)")
# The term-typing pass consumes the completion pass predictions, so its pipeline ledger adds the
# term-typing bill on top of the baseline and completion ledger.
# The constrained typing pass adds the relation/endpoint/typing-role constraint and the bounded
# coverage follow-up on top of the completion pass predictions; its ledger is the pipeline total.
task_b_typing_cost = 3.995886 / 1799 * 100
task_b_typing = (task_b_typing_cost, 0.9266, "constrained typing pass exact (full)")
task_b_typing_fuzzy = (task_b_typing_cost, 0.9291, "constrained typing pass fuzzy (offline)")
task_b_typing_semantic = (task_b_typing_cost, 0.9322, "constrained typing pass semantic (official nomic)")
# The pinned 2026 champion repository (pro-team) run with the same DeepSeek Flash generator on
# the same first-100 sorted cases: cost is its measured token ledger for those 100 cases.
task_b_competitor = (0.455350, 0.9127, "pro-team pipeline on DeepSeek Flash (100 cases)")
task_b_competitor_cortex = (0.455350, 0.9202, "cortex same 100 cases")

task_a_exact = [
    (0.240538 / 120 * 100, 0.6115, "120 cases"),
    (4.109882 / 2018 * 100, 0.6355, "2018 cases (full)"),
]
task_a_fuzzy = (4.109882 / 2018 * 100, 0.7396, "full fuzzy (offline)")
task_a_semantic = (4.109882 / 2018 * 100, 0.7372, "full semantic (official nomic vectors)")
task_a_pro_low = (1.606626 / 20 * 100, 0.6345, "v4-pro thinking low, 20 cases")
# The Task A closed-vocabulary term-typing pass consumes the baseline predictions; its pipeline
# ledger adds the incremental typing bill to the baseline ledger.
task_a_typing_cost = 4.177594 / 2018 * 100
task_a_typing = (task_a_typing_cost, 0.6659, "constrained typing pass exact (full)")
task_a_typing_fuzzy = (task_a_typing_cost, 0.7539, "constrained typing pass fuzzy (offline)")
task_a_typing_semantic = (task_a_typing_cost, 0.7514, "constrained typing pass semantic (official nomic)")

fig, axes = plt.subplots(1, 2, figsize=(13.5, 5.6))

ax = axes[0]
ax.axhline(0.8480, color=RED, linestyle="--", linewidth=1.2,
           label="champion baseline Exact SGS 0.8480 (cost undisclosed)")
ax.axhline(0.8692, color=RED, linestyle=":", linewidth=1.2,
           label="champion baseline Semantic SGS 0.8692 (cost undisclosed)")
xs = [p[0] for p in task_b_exact]
ys = [p[1] for p in task_b_exact]
ax.plot(xs, ys, color=GOLD, marker="o", label="cortex DeepSeek Flash exact (120/600/1799)")
for x, y, label in task_b_exact:
    if not label.startswith("1799"):
        continue
    ax.annotate(f"exact (full)\n{y:.4f}", (x, y), textcoords="offset points", xytext=(18, -26),
                ha="left", fontsize=8, color=GOLD)
ax.scatter([task_b_fuzzy[0]], [task_b_fuzzy[1]], color=GREEN, marker="^", s=70,
           label="cortex full fuzzy (offline rescore)")
ax.annotate(f"fuzzy (full)\n{task_b_fuzzy[1]:.4f}", (task_b_fuzzy[0], task_b_fuzzy[1]),
            textcoords="offset points", xytext=(18, -2), ha="left", fontsize=8, color=GREEN)
ax.scatter([task_b_semantic[0]], [task_b_semantic[1]], color=GREEN, marker="v", s=70,
           label="cortex full semantic (official nomic vectors, offline rescore)")
ax.annotate(f"semantic (full, official nomic)\n{task_b_semantic[1]:.4f}", (task_b_semantic[0], task_b_semantic[1]),
            textcoords="offset points", xytext=(18, 48), ha="left", fontsize=8, color=GREEN)
ax.scatter([task_b_pro[0]], [task_b_pro[1]], color=BLUE, marker="D", s=60,
           label="cortex deepseek-v4-pro thinking high (20-case subset)")
ax.annotate(f"{task_b_pro[2]}\n{task_b_pro[1]:.4f} · ~33x tokens", (task_b_pro[0], task_b_pro[1]),
            textcoords="offset points", xytext=(-10, 10), ha="right", fontsize=8, color=BLUE)
ax.scatter([task_b_pro_low[0]], [task_b_pro_low[1]], color=BLUE, marker="s", s=55,
           label="cortex deepseek-v4-pro thinking low (20-case subset)")
ax.scatter([task_b_completion[0]], [task_b_completion[1]], color=GOLD, marker="*", s=180,
           label="cortex vocabulary completion pass exact (full)")
ax.scatter([task_b_completion_fuzzy[0]], [task_b_completion_fuzzy[1]], color=GREEN, marker="^", s=70)
ax.scatter([task_b_completion_semantic[0]], [task_b_completion_semantic[1]], color=GREEN, marker="v", s=70)

ax.scatter([task_b_typing[0]], [task_b_typing[1]], color=GOLD, marker="P", s=150,
           label="cortex constrained typing pass exact (full)")
ax.scatter([task_b_typing_fuzzy[0]], [task_b_typing_fuzzy[1]], color=GREEN, marker="^", s=70)
ax.scatter([task_b_typing_semantic[0]], [task_b_typing_semantic[1]], color=GREEN, marker="v", s=70)
ax.scatter([task_b_competitor[0]], [task_b_competitor[1]], color="#d35400", marker="X", s=90,
           label="pro-team pipeline on DeepSeek Flash (100-case subset)")
ax.scatter([task_b_competitor_cortex[0]], [task_b_competitor_cortex[1]], color="#d35400", marker="x", s=70)
ax.annotate(
    f"pro-team pipeline on DeepSeek: {task_b_competitor[1]:.4f}\n¥0.455 / 100 cases · same 100: cortex {task_b_competitor_cortex[1]:.4f}",
    (task_b_competitor[0], task_b_competitor[1]),
    textcoords="offset points",
    xytext=(70, -82),
    ha="left",
    fontsize=7,
    color="#d35400",
)
ax.annotate(
    f"completion pass (full): exact {task_b_completion[1]:.4f} · fuzzy {task_b_completion_fuzzy[1]:.4f} · semantic {task_b_completion_semantic[1]:.4f}\n"
    f"constrained typing pass (full): exact {task_b_typing[1]:.4f} · fuzzy {task_b_typing_fuzzy[1]:.4f} · semantic {task_b_typing_semantic[1]:.4f}\n"
    "(fuzzy offline; semantic official nomic vectors, ¥0)",
    (task_b_typing[0], task_b_typing[1]),
    textcoords="offset points",
    xytext=(24, 12),
    ha="left",
    fontsize=7,
    color=GOLD,
)
ax.annotate(f"{task_b_pro_low[2]}\n{task_b_pro_low[1]:.4f}", (task_b_pro_low[0], task_b_pro_low[1]),
            textcoords="offset points", xytext=(8, -16), ha="left", fontsize=8, color=BLUE)
ax.set_xscale("log")
ax.set_xlabel("declared cost per 100 cases (CNY, peak rates, log scale)")
ax.set_ylabel("graph similarity (official formula)")
ax.set_title("LLMs4OL 2026 Task B Reuse (1799 cases)")
ax.set_xlim(0.08, 20)
ax.set_ylim(0.76, 0.955)
ax.grid(True, which="both", alpha=0.25)
ax.legend(fontsize=7, loc="lower left")

ax = axes[1]
ax.axhline(0.5353, color=RED, linestyle="--", linewidth=1.2,
           label="champion baseline Exact SGS 0.5353 (cost undisclosed)")
ax.axhline(0.6889, color="#8e44ad", linestyle="-.", linewidth=1.2,
           label="champion baseline Fuzzy SGS 0.6889 (cost undisclosed)")
ax.axhline(0.7416, color=RED, linestyle=":", linewidth=1.2,
           label="champion baseline Semantic SGS 0.7416 (cost undisclosed)")
xs = [p[0] for p in task_a_exact]
ys = [p[1] for p in task_a_exact]
ax.plot(xs, ys, color=GOLD, marker="o", label="cortex DeepSeek Flash exact (120/2018)")
for x, y, label in task_a_exact:
    if label.startswith("120"):
        continue
    ax.annotate(f"exact (full)\n{y:.4f}", (x, y), textcoords="offset points", xytext=(10, -4),
                ha="left", fontsize=8, color=GOLD)
ax.scatter([task_a_fuzzy[0]], [task_a_fuzzy[1]], color=GREEN, marker="^", s=70,
           label="cortex full fuzzy (offline rescore)")
ax.annotate(f"fuzzy (full)\n{task_a_fuzzy[1]:.4f}", (task_a_fuzzy[0], task_a_fuzzy[1]),
            textcoords="offset points", xytext=(14, 14), ha="left", fontsize=8, color=GREEN)
ax.scatter([task_a_semantic[0]], [task_a_semantic[1]], color=GREEN, marker="v", s=70,
           label="cortex full semantic (official nomic vectors, offline rescore)")
ax.annotate(f"semantic (full, official nomic)\n{task_a_semantic[1]:.4f}", (task_a_semantic[0], task_a_semantic[1]),
            textcoords="offset points", xytext=(14, -16), ha="left", fontsize=8, color=GREEN)
ax.scatter([task_a_pro_low[0]], [task_a_pro_low[1]], color=BLUE, marker="s", s=55,
           label="cortex deepseek-v4-pro thinking low (20-case subset)")
ax.annotate(f"{task_a_pro_low[2]}\n{task_a_pro_low[1]:.4f} · ~40x tokens", (task_a_pro_low[0], task_a_pro_low[1]),
            textcoords="offset points", xytext=(-8, 10), ha="right", fontsize=8, color=BLUE)
ax.scatter([task_a_typing[0]], [task_a_typing[1]], color=GOLD, marker="P", s=150,
           label="cortex constrained typing pass exact (full)")
ax.scatter([task_a_typing_fuzzy[0]], [task_a_typing_fuzzy[1]], color=GREEN, marker="^", s=70)
ax.scatter([task_a_typing_semantic[0]], [task_a_typing_semantic[1]], color=GREEN, marker="v", s=70)
ax.annotate(
    f"constrained typing pass (full): exact {task_a_typing[1]:.4f}\n"
    f"fuzzy {task_a_typing_fuzzy[1]:.4f} · semantic {task_a_typing_semantic[1]:.4f} (offline / official nomic, ¥0)",
    (task_a_typing[0], task_a_typing[1]),
    textcoords="data",
    xytext=(1.05, 0.73),
    ha="left",
    va="top",
    fontsize=7,
    color=GOLD,
)
ax.set_xscale("log")
ax.set_xlabel("declared cost per 100 cases (CNY, peak rates, log scale)")
ax.set_ylabel("graph similarity (official formula)")
ax.set_title("LLMs4OL 2026 Task A Flagship (2018 cases)")
ax.set_xlim(0.08, 20)
ax.set_ylim(0.5, 0.78)
ax.grid(True, which="both", alpha=0.25)
ax.legend(fontsize=7, loc="lower left")

fig.suptitle(
    "LLMs4OL 2026: cortex measured runs vs champion reference lines and same-model competitor run\n"
    "cortex = open-source/self-hostable (DeepSeek closed API model); champion = open-weight Qwen2.5-14B-Instruct + MiniLM RAG pipeline; X = pro-team code on DeepSeek Flash",
    fontsize=10,
)
fig.tight_layout(rect=(0, 0, 1, 0.94))
out = HERE / "fig-llms4ol-accuracy-vs-cost.png"
fig.savefig(out, dpi=160)
print(out)
