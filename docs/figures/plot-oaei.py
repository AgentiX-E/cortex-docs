#!/usr/bin/env python3
"""One figure for the OAEI Conference board on the shared ra1 reference.

## Why this is a ranking chart and not an accuracy-versus-cost plane

The published systems do not state an API or token cost, so a cost coordinate for them would be
invented. The three cortex arms do have a recorded bill, and it is printed on each panel beside the
bars rather than drawn as a coordinate for every row (the same rule as plot-beir.py).

## What is plotted

The 2025 official table uses `rar2-M3`, which is not distributed; every row here is scored on the
same distributed reference (`ra1`) by the same instrument: cortex's `tools/oaei-conference.mjs`
(concept verification profile) and `tools/oaei-competitors.mjs` over the seven systems in
`conference-track-2025.zip`. Bars are sorted by F1 within each variant, cortex in the cortex colour.

Usage:
    python3 docs/figures/plot-oaei.py            # writes the PNG beside this file
    python3 docs/figures/plot-oaei.py --check    # exit 1 if the PNG would change
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import matplotlib

matplotlib.use('Agg')
import matplotlib.pyplot as plt  # noqa: E402

HERE = Path(__file__).resolve().parent
DATA = HERE / 'oaei.json'
OUT = HERE / 'fig-oaei-ra1-f1.png'

TYPE_COLOUR = {
    'open-source': '#1f6fb4',
    'cortex': '#d4ac0d',
}


def render() -> None:
    board = json.loads(DATA.read_text())
    panels = board['boards']
    fig, axes = plt.subplots(len(panels), 1, figsize=(11.0, 10.4))
    for ax, panel in zip(axes, panels):
        rows = sorted(panel['rows'], key=lambda row: row['score'])
        labels = [row['system'] for row in rows]
        values = [row['score'] for row in rows]
        colours = [TYPE_COLOUR[row['type']] for row in rows]
        bars = ax.barh(labels, values, color=colours, edgecolor='black', linewidth=0.6, height=0.62)
        for bar, row in zip(bars, rows):
            ax.text(
                bar.get_width() + 0.004,
                bar.get_y() + bar.get_height() / 2,
                f"{row['score']:.4f}",
                va='center',
                ha='left',
                fontsize=9.5,
                fontweight='bold' if row['type'] == 'cortex' else 'normal',
            )
        low = min(values)
        high = max(values)
        span = max(high - low, 0.08)
        ax.set_xlim(max(0.0, low - span * 0.35), high + span * 0.36)
        ax.set_xlabel(f"F1 on OAEI 2025 Conference, reference {board['reference']} ({panel['variant']}), higher is better",
                      fontsize=10)
        arm = panel['cortex']
        ax.set_title(
            f"{panel['variant']}\ncortex arm: {arm['calls']} calls, {arm['promptTokens']:,} + {arm['completionTokens']:,} "
            f"tokens, {arm['cny']:.4f} CNY (run {arm['run']})",
            fontsize=11,
        )
        ax.grid(axis='x', linestyle=':', linewidth=0.8, color='#b0b0b0')
        ax.set_axisbelow(True)
        for spine in ('top', 'right'):
            ax.spines[spine].set_visible(False)
    fig.suptitle(
        'OAEI Conference (ra1, shared reference): cortex leads all three variants on F1\n'
        'same scorer for every row; the seven published systems are open-source and publish no token cost',
        fontsize=13,
    )
    fig.text(
        0.012,
        0.012,
        'Official 2025 table uses rar2-M3 (not distributed; SOTA ALIN 0.65), so these ra1 instrument readings are not\n'
        'orderable beside it. Cortex rows are lexical+oracle+concept verify with deepseek-chat, verify-batch 10; the\n'
        'published rows are the 2025 conference-track-2025.zip submissions scored by the same instrument (0 CNY).',
        fontsize=8.4,
        color='#4d5656',
    )
    fig.tight_layout(rect=(0, 0.05, 1, 0.95))
    fig.savefig(OUT, dpi=160)
    plt.close(fig)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    before = OUT.read_bytes() if OUT.exists() else None
    render()
    if args.check:
        after = OUT.read_bytes()
        if before != after:
            print(f'{OUT.name} would change', file=sys.stderr)
            return 1
        print(f'{OUT.name} is current')
    else:
        print(f'wrote {OUT}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
