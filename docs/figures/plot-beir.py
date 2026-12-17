#!/usr/bin/env python3
"""One figure for the BEIR board: the lexical floor, and the systems above it.

## Why this is a ranking chart and not an accuracy-versus-cost plane

Every other figure in this directory plots two coordinates because the sources publish two. BEIR's
do not: a dense retriever's cost is inference, not prompt tokens, and none of the four published
sources names a token count. A horizontal position would therefore be invented, and an invented
axis is worse than a missing one -- it invites a reader to compare positions along a dimension
nobody measured.

The two rows this repository ran do have a cost, and it is exactly zero tokens per query: the whole
arm is arithmetic over a public corpus, which is why `beir-bm25.yml` can be dispatched with no
provider account at all. That fact is printed on the panel instead of drawn as a zero coordinate,
because a point at `x = 0` on a logarithmic cost axis is not a point.

## What the bars are ordered by, and why the two published BM25 rows are both here

Descending score, with the four `cortex` rows in the cortex colour and the four published rows in the
open-source colour. The two BM25 rows differ by 1.4 points on the same split, and that difference is
the point: it is the size of the harness difference a reader has to allow for before attributing any
remaining gap to a tokeniser, and it is larger than the whole effect of this repository's two BM25
constants.

Usage:
    python3 docs/figures/plot-beir.py            # writes the PNG beside this file
    python3 docs/figures/plot-beir.py --check    # exit 1 if the PNG would change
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
DATA = HERE / 'beir.json'
OUT = HERE / 'fig-beir-ndcg10.png'

TYPE_COLOUR = {
    'open-source': '#1f6fb4',
    'closed-cloud': '#c0392b',
    'unstated': '#7f8c8d',
    'cortex': '#d4ac0d',
}


def render() -> None:
    board = json.loads(DATA.read_text())
    rows = sorted(board['rows'], key=lambda row: row['score'])
    fig, ax = plt.subplots(figsize=(11.5, 6.4))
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
            fontsize=10,
            fontweight='bold' if row['type'] == 'cortex' else 'normal',
        )
    ax.set_xlim(0.58, 0.76)
    ax.set_xlabel(
        f"{board['metric']} on BEIR {board['dataset']} ({board['queries']} queries), higher is better"
    )
    ax.set_title('The lexical floor and the systems above it\nsame corpus, same judgements, four sources', fontsize=13)
    ax.grid(axis='x', linestyle=':', linewidth=0.8, color='#b0b0b0')
    ax.set_axisbelow(True)
    for spine in ('top', 'right'):
        ax.spines[spine].set_visible(False)
    fig.text(
        0.012,
        0.015,
        'The seven cortex rows were run in this repository: four BM25 rows (two analyses at two pairs of constants;\n'
        'the analysis is worth 4.1 points here, the constants under a point), a self-hosted bge-small-en-v1.5\n'
        'dense row at 0 CNY, a remote embedding-3 dense row (0.985 CNY estimated for SciFact), and a hybrid row\n'
        'fusing the english BM25 channel and the self-hosted dense channel by the product RRF at 0 CNY. The four\n'
        'published rows name their own source in beir.json; their two BM25 readings differ by 1.4 points.',
        fontsize=8.4,
        color='#4d5656',
    )
    fig.tight_layout(rect=(0, 0.11, 1, 1))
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
