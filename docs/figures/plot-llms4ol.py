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
task_b_pro = (1.056339 / 20 * 100, 0.8797, "v4-pro thinking, 20 cases")

task_a_exact = [
    (0.240538 / 120 * 100, 0.6115, "120 cases"),
    (4.109882 / 2018 * 100, 0.6355, "2018 cases (full)"),
]
task_a_fuzzy = (4.109882 / 2018 * 100, 0.7396, "full fuzzy (offline)")

fig, axes = plt.subplots(1, 2, figsize=(13.5, 5.6))

ax = axes[0]
ax.axhline(0.8480, color=RED, linestyle="--", linewidth=1.2,
           label="champion baseline Exact SGS 0.8480 (cost undisclosed)")
ax.axhline(0.8692, color=RED, linestyle=":", linewidth=1.2,
           label="champion baseline Semantic SGS 0.8692 (cost undisclosed)")
xs = [p[0] for p in task_b_exact]
ys = [p[1] for p in task_b_exact]
ax.plot(xs, ys, color=GOLD, marker="o", label="cortex DeepSeek Flash exact (120/600/1799)")
for (x, y, label), offset, ha in zip(task_b_exact, [(-58, 8), (0, 20), (62, -6)], ["right", "center", "left"]):
    ax.annotate(f"{label}\n{y:.4f}", (x, y), textcoords="offset points", xytext=offset,
                ha=ha, fontsize=8, color=GOLD)
ax.scatter([task_b_fuzzy[0]], [task_b_fuzzy[1]], color=GREEN, marker="^", s=70,
           label="cortex full fuzzy (offline rescore)")
ax.annotate(f"{task_b_fuzzy[2]}\n{task_b_fuzzy[1]:.4f}", (task_b_fuzzy[0], task_b_fuzzy[1]),
            textcoords="offset points", xytext=(0, -26), ha="center", fontsize=8, color=GREEN)
ax.scatter([task_b_pro[0]], [task_b_pro[1]], color=BLUE, marker="D", s=60,
           label="cortex deepseek-v4-pro thinking (20-case subset)")
ax.annotate(f"{task_b_pro[2]}\n{task_b_pro[1]:.4f} · ~33x tokens", (task_b_pro[0], task_b_pro[1]),
            textcoords="offset points", xytext=(-10, 10), ha="right", fontsize=8, color=BLUE)
ax.set_xscale("log")
ax.set_xlabel("declared cost per 100 cases (CNY, peak rates, log scale)")
ax.set_ylabel("graph similarity (official formula)")
ax.set_title("LLMs4OL 2026 Task B Reuse (1799 cases)")
ax.set_xlim(0.1, 10)
ax.set_ylim(0.76, 0.89)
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
    ax.annotate(f"{label}\n{y:.4f}", (x, y), textcoords="offset points", xytext=(0, -28),
                ha="center", fontsize=8, color=GOLD)
ax.scatter([task_a_fuzzy[0]], [task_a_fuzzy[1]], color=GREEN, marker="^", s=70,
           label="cortex full fuzzy (offline rescore)")
ax.annotate(f"{task_a_fuzzy[2]}\n{task_a_fuzzy[1]:.4f}", (task_a_fuzzy[0], task_a_fuzzy[1]),
            textcoords="offset points", xytext=(0, -26), ha="center", fontsize=8, color=GREEN)
ax.set_xscale("log")
ax.set_xlabel("declared cost per 100 cases (CNY, peak rates, log scale)")
ax.set_ylabel("graph similarity (official formula)")
ax.set_title("LLMs4OL 2026 Task A Flagship (2018 cases)")
ax.set_xlim(0.1, 10)
ax.set_ylim(0.5, 0.78)
ax.grid(True, which="both", alpha=0.25)
ax.legend(fontsize=7, loc="lower left")

fig.suptitle(
    "LLMs4OL 2026: cortex measured runs vs champion reference lines\n"
    "cortex = open-source/self-hostable (DeepSeek closed API model); champion baseline = open-weight Qwen2.5-14B-Instruct + MiniLM RAG",
    fontsize=10,
)
fig.tight_layout(rect=(0, 0, 1, 0.94))
out = HERE / "fig-llms4ol-accuracy-vs-cost.png"
fig.savefig(out, dpi=160)
print(out)
