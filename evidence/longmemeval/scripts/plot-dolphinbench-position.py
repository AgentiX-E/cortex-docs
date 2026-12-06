#!/usr/bin/env python3
"""DolphinBench accuracy x dollar-cost position (official leaderboard, commit 81cb6f8).

Why a second figure exists: DolphinBench prices an agent run in USD per 600 action
tasks and grades memory-driven *actions*, while LongMemEval-S prices prompt tokens
per question and grades *answers*. They are different questions with different cost
units; plotting them on one axis would assert a shared correctness scale that does
not exist. See docs/08-benchmark-and-competitor-completeness.md section 5.

Data source: https://dolphinbench.ai/leaderboard (retrieved 2026-09-06).
Only official configurations are plotted. The past.dev self-submitted row is shown
as a separate hollow marker because its hosted validation was still queued.
"""
import pathlib

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.lines import Line2D

# (label, accuracy %, total cost USD, kind)
# kind: oss = open-source self-hostable; cloud = closed cloud service; self = unverified self-submission
OFFICIAL = [
    ('Mem0',              70.7,  96.21, 'cloud'),
    ('Hindsight',         69.5,  84.65, 'cloud'),
    ('Honcho',            68.5, 142.85, 'oss'),
    ('Hermes built-in',   65.7,  61.48, 'oss'),
    ('Supermemory',       59.2, 345.64, 'cloud'),
    ('Mem0 / MiniMax M3', 47.8, 148.02, 'cloud'),
    ('Honcho / MiniMax',  47.3, 211.85, 'oss'),
    ('Hindsight / MiniMax',41.0,158.33, 'cloud'),
    ('Built-in / MiniMax',26.5, 107.03, 'oss'),
    ('Honcho / Sonnet 5', 35.8,1565.82, 'oss'),
    ('Mem0 / Sonnet 5',   32.3,1830.57, 'cloud'),
    ('Built-in / Sonnet5',26.3,1132.75, 'oss'),
]
SELF_SUBMITTED = [('past.dev (self-reported)', 81.7, 196.72)]

STYLE = {
    'oss': dict(marker='^', color='#c62828', s=140, zorder=5),
    'cloud': dict(marker='s', color='#1565c0', s=120, zorder=4, alpha=.85),
}

fig, ax = plt.subplots(figsize=(11.5, 7.2))

for label, acc, cost, kind in OFFICIAL:
    st = STYLE[kind]
    ax.scatter(cost, acc, color=st['color'], marker=st['marker'], s=st['s'],
               alpha=st.get('alpha', 1), zorder=st['zorder'])
    # Hand-placed offsets: the official grid has three near-coincident clusters
    # (70% pair, 47% triple, 26% pair). A uniform offset stacks the labels and a
    # reader cannot tell which point a number belongs to.
    offsets = {
        'Mem0': (14, 20), 'Hindsight': (-16, -20), 'Honcho': (24, 8),
        'Hermes built-in': (-30, 12), 'Supermemory': (8, 5),
        'Mem0 / MiniMax M3': (6, 12), 'Honcho / MiniMax': (10, -14),
        'Hindsight / MiniMax': (-12, -16), 'Built-in / MiniMax': (-6, 9),
        'Honcho / Sonnet 5': (8, 8), 'Mem0 / Sonnet 5': (-10, -15),
        'Built-in / Sonnet5': (-6, 8),
    }
    dx, dy = offsets.get(label, (8, 5))
    ax.annotate(f'{label} {acc:.1f}%', (cost, acc), textcoords='offset points',
                xytext=(dx, dy), fontsize=8.2)

for label, acc, cost in SELF_SUBMITTED:
    ax.scatter(cost, acc, facecolors='none', edgecolors='#6a1b9a', marker='D',
               s=170, linewidths=2, zorder=6)
    ax.annotate(f'{label} {acc:.1f}%', (cost, acc), textcoords='offset points',
                xytext=(8, 8), fontsize=8.2, color='#6a1b9a')

ax.set_xscale('log')
ax.set_xlabel('Total cost, USD per 600 tasks (log scale) — agent + memory processing, grading excluded')
ax.set_ylabel('DolphinBench task success (%)')
ax.set_title('DolphinBench official leaderboard (commit 81cb6f8): accuracy vs cost, by harness x model')
ax.grid(alpha=.25, which='both')
ax.set_ylim(20, 90)
ax.set_xlim(45, 3200)

handles = [
    Line2D([], [], linestyle='none', marker='^', markersize=10, color='#c62828',
           label='open source / self-hostable'),
    Line2D([], [], linestyle='none', marker='s', markersize=10, color='#1565c0',
           label='closed cloud service'),
    Line2D([], [], linestyle='none', marker='D', markersize=10,
           markerfacecolor='none', markeredgecolor='#6a1b9a',
           label='unverified self-submission'),
]
ax.legend(handles=handles, fontsize=9, loc='upper right')
ax.text(0.98, 0.03,
        'NOT comparable with LongMemEval-S (different tasks, different cost unit).\n'
        'Source: dolphinbench.ai/leaderboard, retrieved 2026-09-06.',
        transform=ax.transAxes, ha='right', va='bottom', fontsize=7.8,
        bbox=dict(boxstyle='round,pad=0.4', fc='white', ec='#bbbbbb', alpha=.9))

fig.tight_layout()
OUT = pathlib.Path(__file__).resolve().parents[1] / 'dolphinbench-position-2026-12-06.png'
fig.savefig(OUT, dpi=170)
COPY = pathlib.Path('/workspace/charts/dolphinbench-position-2026-12-06.png')
COPY.parent.mkdir(parents=True, exist_ok=True)
fig.savefig(COPY, dpi=170)
print(f'wrote {OUT}')
print(f'wrote {COPY}')
