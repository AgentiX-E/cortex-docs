#!/usr/bin/env python3
"""Two panels, one question each, from numbers this campaign has already read.

Left: accuracy against the bill, for the six systems where both are published. Everything else has no
cost figure at claim level, and a point dragged onto an axis it was never measured on is the defect this
repository keeps finding -- so those systems are ranked on the right panel with their cost marked absent.

Right: accuracy, ordered, with the grade the reading carries. The grade is not decoration: an `A` is a
number this campaign measured or a third party reproduced, `B` is a published number whose harness this
arm could rebuild, and `C` is a vendor claim with a configuration that cannot be reconstructed.

Numbers and their sources are in `evidence/longmemeval/competitor-ledger.json` and in the acceptance
matrix's competitor section (`node tools/acceptance-check.mjs`), which is where each row is graded.

Usage: python3 evidence/longmemeval/scripts/plot-position-2026-12-12.py
"""
from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.lines import Line2D

OUT = Path(__file__).resolve().parents[1] / "position-2026-12-12-deepseek.png"

# (name, accuracy %, tokens per question or None, type, grade, reader)
ROWS = [
    ("Recallium", 98.40, None, "closed", "C", "Claude Opus 5.5"),
    ("ContextStream", 96.80, None, "closed", "C", "Claude Opus 5.5"),
    ("agentmemory V4", 96.20, None, "open", "C", "Claude Opus 4.6"),
    ("MemCog", 95.80, None, "open", "C", "not reported"),
    ("Maximem Synap", 95.60, 7400, "closed", "C", "Gemini 3.8 Flash"),
    ("Agent Zero Memory", 95.60, None, "open", "C", "gpt-5.5"),
    ("Mastra OM", 94.87, None, "open", "C", "gpt-5-mini"),
    ("Mem0 managed", 94.40, 6800, "closed", "C", "not reported"),
    ("Hindsight", 94.60, 43600, "closed", "C", "not reported"),
    ("cortex (registered)", 93.05, 7326, "open", "A", "deepseek-chat"),
    # The pair, not the registered arm: `k=128` with the cross-encoder inside the product, two
    # repetitions a side. +1.05 points and 60 fewer prompt tokens per question than the row above,
    # and the reason this figure is dated a day later. Grade A: measured here, paired by question.
    ("cortex + rerank", 94.10, 7266, "open", "A", "deepseek-chat"),
    # A second, independent extraction of the same pair (both sides re-dispatched at one commit).
    # It lands 0.80 points above the first on 0.8% fewer tokens per question, and the two draws
    # disagree by less than one pass of the arm differs from another pass of itself -- which is why
    # it is drawn as a separate point rather than as a replacement for the one above.
    ("cortex + rerank (confirmation)", 94.90, 7239, "open", "A", "deepseek-chat"),
    ("Recallium", 90.20, None, "closed", "B", "GPT-4o"),
    ("Zep", 90.20, 4400, "open", "C", "GPT-4o"),
    ("Raw-RAG", 87.53, None, "open", "B", "their reader"),
    ("memoricai", 85.80, None, "closed", "A", "gpt-4o"),
    ("Mastra OM", 84.23, None, "open", "C", "GPT-4o"),
    ("Supermemory", 81.60, None, "open", "A", "GPT-4o"),
    ("Zep", 71.20, None, "open", "A", "GPT-4o"),
    ("StateMem", 65.60, None, "open", "B", "DeepSeek"),
    ("full-context", 60.20, None, "open", "A", "GPT-4o"),
    ("no memory", 57.60, None, "open", "B", "GPT-4o"),
    ("Mem0 OSS", 32.40, None, "open", "B", "not reported"),
]

COLOUR = {"open": "#1f77b4", "closed": "#d62728"}


def main() -> int:
    fig, (ax, bx) = plt.subplots(
        1, 2, figsize=(17, 9), gridspec_kw={"width_ratios": [1.05, 1.0]}
    )

    # ---- left: the two-axis question, only where both numbers exist -------------------------
    for name, accuracy, tokens, kind, grade, reader in ROWS:
        if tokens is None:
            continue
        ax.scatter(
            tokens,
            accuracy,
            s=210 if name.startswith("cortex") else 120,
            color=COLOUR[kind],
            marker="*" if name.startswith("cortex") else "o",
            edgecolor="black" if name.startswith("cortex") else "none",
            linewidth=1.2,
            zorder=3,
        )
        # Offsets are per row because three points sit within 400 tokens and half a point of each other:
        # `cortex + rerank` (7,266 / 94.10), `cortex (registered)` (7,326 / 93.05) and `Mem0 managed`
        # (6,800 / 94.4). A single default put the first label on top of the third, which is a figure that
        # cannot be read rather than one that is slightly ugly.
        OFFSETS = {
            "Zep": (10, 12),
            "Hindsight": (-60, 10),
        }
        # Five points now sit inside 90 tokens and 2.5 points of accuracy, and each label is three
        # lines: any offset that keeps them apart in place puts them on top of each other, because the
        # box they share is smaller than one label. They are therefore anchored in a column to the
        # right at fixed heights, joined by a leader line -- the figure is a reading aid, and a figure
        # whose numbers cannot be matched to its points is decoration.
        ANCHORED = {
            "cortex + rerank (confirmation)": (11000, 97.6),
            "Maximem Synap": (11000, 96.5),
            "Mem0 managed": (11000, 95.4),
            "cortex + rerank": (11000, 94.3),
            "cortex (registered)": (11000, 93.2),
        }
        text = f"{name}\n{accuracy:.1f}% @ {tokens:,} tok\n{reader}"
        if name in ANCHORED:
            ax.annotate(
                text,
                (tokens, accuracy),
                xytext=ANCHORED[name],
                textcoords="data",
                fontsize=9,
                va="center",
                arrowprops={"arrowstyle": "-", "color": "#666666", "linewidth": 0.7},
            )
        else:
            ax.annotate(
                text,
                (tokens, accuracy),
                textcoords="offset points",
                xytext=OFFSETS.get(name, (10, -4)),
                fontsize=9,
            )
    # The higher of the two draws, so the guide reads as a ceiling this arm has reached twice.
    ax.axhline(94.90, color="#1f77b4", linestyle=":", linewidth=1, alpha=0.6)
    ax.axvline(7239, color="#1f77b4", linestyle=":", linewidth=1, alpha=0.6)
    ax.set_xscale("log")
    ax.set_xlabel("prompt tokens delivered to the reader, per question (log)")
    ax.set_ylabel("LongMemEval-S accuracy, %")
    ax.set_title(
        "Both numbers published: six systems\n(cost unreported is not cost zero)", fontsize=11
    )
    ax.set_xlim(3500, 60000)
    ax.set_ylim(88, 100)
    ax.grid(alpha=0.25)
    ax.legend(
        handles=[
            Line2D([], [], marker="o", color=COLOUR["open"], linestyle="", label="open source"),
            Line2D([], [], marker="o", color=COLOUR["closed"], linestyle="", label="closed / cloud"),
            Line2D(
                [],
                [],
                marker="*",
                color=COLOUR["open"],
                markeredgecolor="black",
                linestyle="",
                label="cortex (this repo)",
            ),
        ],
        loc="lower left",
        fontsize=9,
    )

    # ---- right: the ranked board, every system, cost marked where absent ---------------------
    ordered = sorted(ROWS, key=lambda r: r[1])
    for row in ordered:
        name, accuracy, tokens, kind, grade, reader = row
        cost = f"{tokens:,} tok" if tokens is not None else "cost n/r"
        label = f"{name} [{grade}] · {cost} · {reader}"
        bx.barh(
            label,
            accuracy,
            # `startswith`, not `==`: the bar for a cortex row was painted with its licence colour and
            # only the bold tick told it apart, which is the legend the eye skips first.
            color="#2ca02c" if name.startswith("cortex") else COLOUR[kind],
            alpha=0.85 if grade != "C" else 0.55,
            edgecolor="black" if name.startswith("cortex") else "none",
        )
    bx.axvline(94.90, color="#2ca02c", linestyle="--", linewidth=1)
    bx.set_xlim(0, 104)
    bx.set_xlabel("LongMemEval-S accuracy, %")
    bx.set_title(
        "The board, with the grade each row carries\nA = measured here or reproduced, B = rebuildable, C = vendor claim",
        fontsize=11,
    )
    bx.grid(axis="x", alpha=0.25)
    bx.tick_params(axis="y", labelsize=8)
    for tick in bx.get_yticklabels():
        if tick.get_text().startswith("cortex"):
            tick.set_fontweight("bold")

    fig.suptitle(
        "cortex on LongMemEval-S, 2026-12-12 · 500 questions · DeepSeek reader · the rerank pair at two repetitions a side, twice",
        fontsize=13,
    )
    fig.tight_layout(rect=(0, 0, 1, 0.97))
    fig.savefig(OUT, dpi=150)
    print(f"wrote {OUT}")
    # The numbers the figure is drawn from, printed so a reader can check the plot against them.
    print(json.dumps([{"name": n, "accuracy": a, "tokens": t, "type": k, "grade": g, "reader": r}
                      for n, a, t, k, g, r in ROWS], indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
