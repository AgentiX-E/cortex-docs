#!/usr/bin/env python3
"""Two figures for the boards other than LongMemEval-S, and one that refuses to merge them.

## Why this is a second script rather than another function in `plot-landscape.py`

`plot-landscape.py` draws one board. Its figures share an axis range that only makes sense on
LongMemEval-S (84.5-97.6), and its caption says so. Adding a second board to that file would put
two coordinate systems behind one `main()`, and the first thing a later editor does with a shared
script is read one board's rows from the other board's file.

## What the mixed panel is for, and what it is not

"Rank the systems" is the question this figure exists to refuse. A LoCoMo row and a LongMemEval
row differ in the question set, the judge, the variant and usually the answer model, so a single
ordering across them would be an artifact of four variables. What the mixed panel does show is the
shape of the published frontier -- where the cheap-but-accurate region is, and which board has any
rows in it at all -- with each board in its own panel so that no reader can sort across the gap.

Its points carry numbers and its legend carries the names. That is not decoration: LongMemEval-S
puts ten cost-bearing rows inside a 5.4-point band, and ten name labels at that density print on
top of each other no matter where they are placed. A numbered point plus a table is dense and
exact; a cloud of overlapping labels is dense and unreadable, which is the worse trade.

## The absent row

`boards.json` carries an `absent` entry for cortex on LoCoMo rather than a coordinate. This
repository has LoCoMo runs and none of them is a board entry: the probes are 20 questions, the
full-corpus dispatches score 282/300/321-question subsets under a local judge. A row drawn at
whatever those happen to read would be a fifth coordinate in a panel whose whole point is that a
coordinate means a board entry. So the absence is printed on the panel, where it is a finding, and
not in a footnote, where it would be an excuse.

Usage:
    python3 docs/figures/plot-boards.py            # writes the PNGs beside this file
    python3 docs/figures/plot-boards.py --check    # exit 1 if a PNG would change
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import matplotlib

matplotlib.use('Agg')

import matplotlib.pyplot as plt  # noqa: E402  (backend must be chosen before pyplot)
from matplotlib.lines import Line2D  # noqa: E402
from matplotlib.patches import Patch  # noqa: E402

HERE = Path(__file__).resolve().parent
BOARDS = HERE / 'boards.json'
LANDSCAPE = HERE / 'landscape.json'

TYPE_COLOUR = {
    'open-source': '#1f6fb4',
    'closed-cloud': '#c0392b',
    'unstated': '#7f8c8d',
    'cortex': '#d4ac0d',
}

#: The value `landscape.json` records for cortex, and the one sentence a reader needs about it.
#:
#: The star is drawn from that file and not from a constant here, because a correction to the
#: measured number should be one edit in one place. What is written here is only the reason the
#: two boards cannot share a caption.
CORTEX = 'cortex'

#: The one row on the LoCoMo panel that moves left when its label is placed on the right: EverMemOS
#: sits at 2,300 and the axis floor is 1,000, so a right-anchored label at the default offset is
#: clipped by the axes edge. Hand-placed for the same reason `plot-landscape.py` hand-places two.
LOCOMO_OFFSETS = {
    'Zep': (10, 8),
    'EverMemOS': (-10, 10),
    'Mem0': (10, -16),
    'Memori': (10, 8),
}


def _type_legend_handles() -> list:
    return [
        Patch(facecolor=TYPE_COLOUR[name], edgecolor='black', linewidth=0.6, label=label)
        for name, label in (
            ('open-source', 'open source / self-hostable'),
            ('closed-cloud', 'closed cloud service'),
            ('unstated', 'deployment type not stated'),
        )
    ]


def _draw_named(ax, rows, label_offsets: dict[str, tuple[int, int]]) -> None:
    """Draw points with their names beside them, for a panel sparse enough to carry names."""
    for row in rows:
        ax.scatter(
            row['tokensPerQuery'],
            row['accuracy'],
            s=130,
            marker='o',
            color=TYPE_COLOUR[row['type']],
            edgecolors='black',
            linewidths=0.7,
            zorder=3,
        )
        offset = label_offsets.get(row['system'], (9, 6))
        ax.annotate(
            f"{row['system']}\n{row['accuracy']:.2f}% @ {row['tokensPerQuery']:,} tok",
            (row['tokensPerQuery'], row['accuracy']),
            textcoords='offset points',
            xytext=offset,
            ha='right' if offset[0] < 0 else 'left',
            fontsize=8.2,
            zorder=4,
        )


def plot_locomo(boards: dict, out: Path) -> None:
    board = boards['boards']['LoCoMo']
    rows = board['rows']
    fig, ax = plt.subplots(figsize=(11, 7))

    _draw_named(ax, rows, LOCOMO_OFFSETS)

    ax.set_xscale('log')
    ax.set_xlim(1_000, 12_000)
    ax.set_ylim(78, 97)
    ax.xaxis.set_major_formatter(matplotlib.ticker.FuncFormatter(lambda value, _pos: f'{value:,.0f}'))
    ax.set_xlabel('tokens per question as published by the source (log)', fontsize=10)
    ax.set_ylabel('LoCoMo accuracy (%)', fontsize=10)
    ax.set_title(
        'LoCoMo: the four rows that published both coordinates\n'
        f"As of {boards['asOf']}. {board['questions']}, so the rows are not one sample and the\n"
        'ordering below is a position on an axis, not a rank.',
        fontsize=11,
    )
    ax.grid(True, which='both', linestyle=':', alpha=0.35)
    ax.legend(handles=_type_legend_handles(), loc='lower right', fontsize=8.2, framealpha=0.95)
    ax.text(
        0.012,
        0.02,
        'cortex is absent: its LoCoMo runs are 20-question probes and 282/300/321-question subsets,\n'
        'not board entries. A coordinate at those readings would order two different questions.',
        transform=ax.transAxes,
        fontsize=7.4,
        color='#7d6608',
        ha='left',
        va='bottom',
        bbox={'boxstyle': 'round,pad=0.32', 'facecolor': 'white', 'edgecolor': '#f0e6b8', 'alpha': 0.92},
    )
    fig.tight_layout()
    fig.savefig(out, dpi=160)
    plt.close(fig)


def _numbered(ax, rows, start: int = 1) -> list[str]:
    """Draw `rows` as numbered points and return the legend lines, in the same order."""
    lines = []
    for index, row in enumerate(rows, start=start):
        ax.scatter(
            row['tokensPerQuery'],
            row['accuracy'],
            s=150,
            marker='o',
            color=TYPE_COLOUR[row['type']],
            edgecolors='black',
            linewidths=0.7,
            zorder=3,
        )
        # The number is drawn on the point rather than beside it: beside it is where the next
        # point is, and a two-digit number in white on the marker is legible at this size.
        ax.annotate(
            str(index),
            (row['tokensPerQuery'], row['accuracy']),
            ha='center',
            va='center',
            fontsize=7.6,
            color='white',
            fontweight='bold',
            zorder=4,
        )
        lines.append(
            f"{index:>2}. {row['system']:<14} {row['accuracy']:>5.2f}%  {row['tokensPerQuery']:>6,} tok"
        )
    return lines


def plot_mixed(boards: dict, landscape: dict, out: Path) -> None:
    # cortex is excluded from the numbering: it is drawn as a star with its own inline label, and a
    # table row numbered 5 with no point labelled 5 is a table that describes a marker nobody can
    # find. The star's label carries the same two numbers.
    longmemeval = sorted(
        (
            row
            for row in landscape['overall']
            if row.get('tokensPerQuery') and row['system'] != CORTEX
        ),
        key=lambda row: -row['accuracy'],
    )
    locomo = sorted(boards['boards']['LoCoMo']['rows'], key=lambda row: -row['accuracy'])
    cortex_row = next(row for row in landscape['overall'] if row['system'] == CORTEX)

    fig, (left, right) = plt.subplots(
        1, 2, figsize=(15.5, 7.6), gridspec_kw={'width_ratios': [1.35, 1]}
    )

    left_lines = _numbered(left, longmemeval)
    # cortex is not numbered into the table: its row is the one this repository measured, so it is
    # drawn as the star the other figures also use, and it is listed under the table instead.
    left.scatter(
        cortex_row['tokensPerQuery'],
        cortex_row['accuracy'],
        s=380,
        marker='*',
        color=TYPE_COLOUR['cortex'],
        edgecolors='black',
        linewidths=1.6,
        zorder=6,
    )
    left.annotate(
        f"{CORTEX} (measured here)\n{cortex_row['accuracy']:.2f}% @ {cortex_row['tokensPerQuery']:,} tok",
        (cortex_row['tokensPerQuery'], cortex_row['accuracy']),
        textcoords='offset points',
        xytext=(16, -30),
        fontsize=8.2,
        fontweight='bold',
        zorder=7,
    )
    left.text(
        0.015,
        0.985,
        '\n'.join(left_lines),
        transform=left.transAxes,
        family='monospace',
        fontsize=7.4,
        va='top',
        ha='left',
        bbox={'boxstyle': 'round,pad=0.4', 'facecolor': 'white', 'edgecolor': '#d5dbdb', 'alpha': 0.94},
        zorder=8,
    )
    left.set_title('LongMemEval-S -- 500 questions, one variant', fontsize=10.5)

    right_lines = _numbered(right, locomo)
    right.text(
        0.015,
        0.985,
        '\n'.join(right_lines),
        transform=right.transAxes,
        family='monospace',
        fontsize=7.6,
        va='top',
        ha='left',
        bbox={'boxstyle': 'round,pad=0.4', 'facecolor': 'white', 'edgecolor': '#d5dbdb', 'alpha': 0.94},
        zorder=8,
    )
    right.set_title('LoCoMo -- 1,540-1,986 questions, subset differs per row', fontsize=10.5)
    right.text(
        0.5,
        0.02,
        'cortex has no row on this board (boards.json -> absent)',
        transform=right.transAxes,
        fontsize=8.2,
        ha='center',
        color='#7d6608',
        bbox={'boxstyle': 'round,pad=0.3', 'facecolor': 'white', 'edgecolor': '#f0e6b8', 'alpha': 0.92},
        zorder=8,
    )

    for ax in (left, right):
        ax.set_xscale('log')
        ax.set_xlim(1_000, 60_000)
        ax.xaxis.set_major_formatter(
            matplotlib.ticker.FuncFormatter(lambda value, _pos: f'{value:,.0f}')
        )
        ax.set_xlabel('tokens per question (log)', fontsize=10)
        ax.grid(True, which='both', linestyle=':', alpha=0.3)
    left.set_ylim(83, 98.5)
    left.set_ylabel('accuracy on that board (%)', fontsize=10)

    handles = _type_legend_handles() + [
        Line2D([], [], marker='*', color=TYPE_COLOUR['cortex'], linestyle='', markersize=14,
               markeredgecolor='black', label='cortex (measured by this repository)')
    ]
    fig.legend(handles=handles, loc='lower center', ncol=4, fontsize=8.4, frameon=False)
    fig.suptitle(
        'Two boards, two panels: the same systems do not sit at the same place on both\n'
        'The panels share an axis range and nothing else. A row crossing the gap would be four '
        'variables, not one.',
        fontsize=11.5,
    )
    fig.tight_layout(rect=(0, 0.06, 1, 1))
    fig.savefig(out, dpi=160)
    plt.close(fig)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='exit 1 if a figure would change')
    parser.add_argument('--out-dir', type=Path, default=HERE)
    args = parser.parse_args(argv)

    boards = json.loads(BOARDS.read_text(encoding='utf-8'))
    landscape = json.loads(LANDSCAPE.read_text(encoding='utf-8'))
    targets = {
        args.out_dir / 'fig-locomo-accuracy-vs-cost.png': lambda path: plot_locomo(boards, path),
        args.out_dir / 'fig-boards-mixed.png': lambda path: plot_mixed(boards, landscape, path),
    }

    changed = []
    for path, draw in targets.items():
        before = path.read_bytes() if path.exists() else None
        draw(path)
        if before != path.read_bytes():
            changed.append(path.name)
    if args.check and changed:
        print('figures would change: ' + ', '.join(changed))
        return 1
    print(f'{len(targets)} figures written to {args.out_dir}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
