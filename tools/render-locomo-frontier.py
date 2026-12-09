"""One instrument, two dispatches: accuracy against prompt tokens on MemoryBench/LoCoMo.

Both points are this repository's own store, read by the same harness (supermemoryai/memorybench at
063b86bf), the same reader (deepseek-chat), the same judge and the same twenty questions. The only
difference between them is one line in `tools/competitor-adapter/bridge.mjs`: whether the harness's
cosine floor was applied to a term-overlap score as a magnitude or as a sign.

No competitor is plotted. No published LoCoMo figure uses this reader, this judge or this subset, and
drawing one beside these two would invite a comparison the instrument cannot support. The two vertical
references locate the axis this store has to move along: the `C1` acceptance bar, and the cheapest
published per-question cost on the LongMemEval board.
"""
import matplotlib
matplotlib.use('Agg')
import pathlib

import matplotlib.pyplot as plt

POINTS = [
    ('48379125662  floor read as a magnitude', 65.00, 4414, 5, '#78909c', (30, -30)),
    ('48432726883  floor read as a sign', 100.00, 16243, 0, '#c62828', (-26, 26)),
]

fig, ax = plt.subplots(figsize=(10.4, 6.6))

for label, accuracy, tokens, empty, colour, offset in POINTS:
    ax.scatter(tokens, accuracy, marker='o', s=200, color=colour, zorder=5, edgecolor='white', linewidth=1.6)
    ax.annotate(
        f'{label}\n{accuracy:.2f}% at {tokens:,} prompt tokens per question\nquestions with no evidence: {empty} of 20',
        xy=(tokens, accuracy),
        xytext=offset,
        textcoords='offset points',
        fontsize=10,
        color=colour,
        arrowprops=dict(arrowstyle='-', color=colour, linewidth=1.1, shrinkA=0, shrinkB=8),
    )

ax.axvline(6000, color='#2e7d32', linestyle='--', linewidth=1.2, label='C1 acceptance bar: 6,000 prompt tokens')
ax.axvline(4400, color='#6d4c41', linestyle=':', linewidth=1.2, label='cheapest published cost figure (Zep, LongMemEval)')

ax.set_xlim(3200, 19500)
ax.set_ylim(56, 108)
ax.set_xlabel('prompt tokens delivered per question (contextTokens)')
ax.set_ylabel('accuracy on the same 20 questions (%)')
ax.set_title('MemoryBench / LoCoMo, conv-26 q0-q19: one line changed, +35 points and 3.7x the context', fontsize=12)
ax.grid(alpha=.25)
ax.legend(loc='upper left', fontsize=9.5, framealpha=.95)
ax.text(
    0.985, 0.005,
    '20 of 1,986 questions, one conversation. Not a LoCoMo leaderboard entry.',
    transform=ax.transAxes, ha='right', va='bottom', fontsize=8.5, color='#555555',
)

out = pathlib.Path(__file__).resolve().parents[1] / 'evidence/locomo/frontier-48432726883.png'
out.parent.mkdir(parents=True, exist_ok=True)
fig.tight_layout()
fig.savefig(out, dpi=160)
print(out)
