# Figures

Ten figures, four data files, four renderers. Every number in the pictures comes from `landscape.json`,
`matched-model.json`, `boards.json` or `beir.json`, which carry a `source` and a measurement unit per row — the
point of drawing them at all is that a reader can go back and check.

```bash
python3 docs/figures/plot-landscape.py     # five LongMemEval-S figures
python3 docs/figures/plot-same-ruler.py    # fig-longmemeval-same-ruler.png
python3 tools/render-room-axis.py          # fig-longmemeval-room-axis.png
python3 docs/figures/plot-boards.py        # fig-locomo-accuracy-vs-cost.png and fig-boards-mixed.png
python3 docs/figures/plot-beir.py          # fig-beir-ndcg10.png
```

Two renderers because there are two coordinate systems: `plot-landscape.py` draws one board and its axis limits
are that board's, and folding a second board into it would leave one `main()` reading one board's rows out of the
other board's file. Both scripts take `--check`, which exits 1 if a figure would change.

`landscape.json` holds published rows: a vendor's or a paper's own figure under its own answer model. `matched-model.json`
holds the rows this repository measured itself, one dispatch per system, and is kept separate on purpose — mixing the
two in one file would make a figure caption have to explain which half of a plotted point came from whom.

## Why three and not one

The review asks for accuracy against cost, split by leaderboard, plus a combined view. A single scatter would
have to place three incommensurable units on one axis:

| artifact | unit | what it measures |
| --- | --- | --- |
| QA accuracy on LongMemEval-S | percent over 500 questions | end to end, reader and judge included |
| recall@k on a sub-capability | percent, recall only | the retriever, with no reader |
| tokens per query | tokens | what one answer costs |

That is the comparison this project has retracted twice (`RETRACTIONS.md` §2, §3): a per-capability percentage
from a local grouping cannot be subtracted from one built on the published split, and a recall figure cannot be
read as an answer accuracy. So the figures stay inside one unit per axis, and the `MS`/`KU`/`TR` comparison
against Supermemory's `recall@20 with aggregation` is **not** drawn — it is a different measurement and the
document that discusses it says so in words.

## The files

| file | axes | what it answers |
| --- | --- | --- |
| `fig-longmemeval-accuracy-vs-cost.png` | left: tokens per query (log) × accuracy; right: systems that publish no cost, on the same accuracy axis | where cortex sits when both numbers exist — the only combined view |
| `fig-longmemeval-accuracy-ranking.png` | accuracy, grouped by answering reader | the same memory system spans 90.2 to 98.4 as the reader changes |
| `fig-longmemeval-cost-per-query.png` | tokens per query, with the accuracy in the label | "most accurate" and "cheapest" are different winners, and cortex is neither. Regenerated from `landscape.json` on 2026-12-12: it had no committed renderer, see rule 10 |
| `fig-longmemeval-room-axis.png` | room (characters) × `MR` accuracy, and room × prompt tokens per question | the room axis of the registered arm: 16 short questions become 1, accuracy moves 0.4 points, tokens move 21% |
| `fig-longmemeval-same-ruler.png` | left: tokens per query (log) × accuracy, with the re-graded point beside its published one; right: the gap decomposed by what each reading holds fixed | **the gap after the judge is held fixed**: their 500 answers under this repository's judge read 95.80% against their published 95.60% (`p = 1.0000`), so the instrument is not the difference and the remaining −4.60 points (`p = 0.0018`) is. Drawn from `landscape.json` plus the dispatch in `PREREGISTRATION-COMPETITOR-REGRADE.md` §10 |
| `fig-locomo-accuracy-vs-cost.png` | tokens per question (log) × LoCoMo accuracy, four rows | the rows on the second board that published **both** coordinates, and the reason cortex is not one of them |
| `fig-boards-mixed.png` | two panels sharing an axis range and nothing else: LongMemEval-S × LoCoMo | the same systems do not sit at the same place on both boards, and a row crossing the gap would be four variables rather than one |
| `fig-beir-ndcg10.png` | nDCG@10 on BEIR SciFact, eleven rows from four sources, **no cost axis** (see below) | the lexical floor and the dense arms against the systems above it: the analysis is worth 4.1 points here and the constants under a point (0.7 at most), so the four BM25 cortex rows are two analyses at two constant pairs; the self-hosted `bge-small-en-v1.5` dense arm reads 0.7200 (0 CNY, above the published 0.7130 row), the remote `embedding-3` arm 0.6385 (0.985 CNY estimated), separating the embedding weights from the arm, and the hybrid arm (product RRF over BM25 and the self-hosted dense channel) reads 0.7382 at 0 CNY, above both of its channels |
| `fig-longmemeval-matched-model.png` | prompt tokens the system caused to be read (log) × accuracy | the three competitors as **this repository** measured them: one model for the system and the reader, one judge, one sample. Drawn from `matched-model.json`, whose rows carry `n` — two of them are n=2 |

## Three rules the renderer follows, and the defects behind them

1. **An unpublished cost is not a position.** Systems without a cost figure are drawn on a second panel that
   shares the accuracy axis. The first version put them in a grey band across the top, which placed them at an
   accuracy they do not have (the band sat above every point) and pushed its label past the axes.
2. **A bar chart's y axis is a category index, not a quantity.** The second version shared one y axis between a
   scatter and a `barh`, which squashed the scatter's data into the top decile. The right panel now plots a
   marker at each system's accuracy and carries the name in the label.
3. **A crowded label moves; a marker does not.** Three systems lie within 1.9 points of each other (96.8, 96.2,
   94.9). Their labels are pushed down by a minimum spacing with a leader line back to the marker, because
   moving the marker would be a lie about the score.
4. **The axis follows the data, and a fixed axis deletes systems.** The limits used to be written down
   (`2,200`-`9,000`), which was right for the six rows that existed then and silently **clipped** the next two
   that arrived above 9,000. A point outside the axis is not a point in a surprising place -- it is an absent
   system, and the figure's whole job is to show which systems exist at which cost. Limits and ticks are now
   derived from the rows.
5. **When two labels collide, one changes side rather than both moving up.** `Maximem Synap` (95.6 at 7,400) and
   `Mem0` (94.4 at 6,787) are 1.2 points and 9% of an axis apart. The first repair pushed both labels above
   their markers, which moved the collision from the markers to the text: one system's name was then printed
   across another's. The second repair alternates sides within a crowded cluster, so each label leaves its own
   marker visible.

6. **One row is one run.** The cortex row carried `91.15` from run `44317789307` and `7,448` tokens from run
   `44017278305`: two runs, one row, and no reader could tell from the picture. That is the same defect class as
   `S17`'s pair -- a number beside a label that names a different provenance -- and it is why the row now carries
   `91.25` and `7,448`, both read out of `costEfficiency` in the same artifact (`S16`, run `44017278305`), with
   the two field names written into the row's `source`. A figure whose two coordinates come from two experiments
   is a position that no system ever occupied.

7. **A label is placed by measurement, not by a rule.** The first two attempts at keeping names off each
   other were rules over data coordinates -- alternate sides when two rows are within 1.8 points, then the
   same test with a cost ratio added. Both failed the moment the row set grew: `Perpetuity` (94.0 at 3,600)
   and `Mem0` (94.4 at 6,787) pass every such test and still printed as `PerpetuMem0`, and `KITE` at 1,600
   tokens sits in the axis's leftmost eighth, where the left-hand escape put its name off the canvas. Where
   text lands is a display-coordinate question, so the renderer now draws a candidate, asks for its bounding
   box, and keeps it only if it hits nothing already placed and stays inside the axes. The same rewrite moved
   the cost notes out of the bars and into a footnote: with `Hindsight` at 43,600 and `KITE` at 1,600 the
   short bars are nine pixels tall, and a rotated note inside one is a white smear over the bar it describes.

## `boards.json` and the row that is absent on purpose

`boards.json` carries the rows for the boards other than LongMemEval-S under the same policy as
`landscape.json`: a row exists only if its source published an accuracy **and** a token count. LoCoMo has four
such rows (Zep 94.70 at 4,878; EverMemOS 93.05 at 2,300; Mem0 92.50 at 6,956; Memori 81.95 at 1,294) and BEAM-1M
has one, which is why BEAM is named in the file and not drawn — a single row is not a board.

The file also carries an `absent` entry for cortex on LoCoMo, and that is the part worth reading. This repository
has LoCoMo runs and none of them is a board entry: the probes are 20 questions and the full-corpus dispatches are
282/300/321-question subsets under a local judge. A coordinate drawn at those readings would be a fifth point on a
panel whose whole point is that a point means a board entry, so the absence is printed on the panel where it is a
finding rather than in a footnote where it would be an excuse.

Two more rules, learned drawing these:

8. **Ten points in a 5.4-point band cannot carry ten names.** The mixed view first placed every system's name
   beside its marker and printed `PerpetuMem0` again — the same collision rule 7 fixed for six rows, at a density
   where no placement exists because the text is wider than the gap. The points now carry numbers and the names
   live in a table, which is dense and exact rather than dense and unreadable.
9. **A numbered table may not describe a marker nobody can find.** The first version numbered cortex into the
   table while drawing it as a star with its own label, so the table had a row `5. cortex` and no point labelled
   `5`. The star is excluded from the numbering and carries its two coordinates in its own label.

10. **A figure whose derivation lives in a session outlives the session as a claim.** `fig-longmemeval-cost-per-query.png`
    was drawn on 2026-11-20 by code nobody committed, and three documents kept citing it while the ledger underneath
    grew five systems. Nothing failed, because a PNG cannot be stale in a way a gate can see. It is now
    `plot_cost_per_query` inside `plot-landscape.py`, so `--check` can say whether the picture still matches the data.
    The general form: every file in this directory must be writable by a committed script, and the way to test that is
    to list the directory and look for a name no script mentions.

## What the figures do not show

- **Recall versus accuracy.** No figure mixes them.
- **Cost as money.** Tokens are what a provider publishes; a currency figure would need a rate card this
  repository does not own (`cortex-ai/src/usage.ts` states the same rule for the artifact).
- **A trend.** These are readings from different days on different stacks. The ranking figure groups by reader
  precisely so that no one reads the ordering as a progression.

## The rows added on 2026-11-20

Four rows arrived from an external re-check: Perpetuity (94.0 at 3,600), Graphon Labs (92.8 at 15,100), Honcho
(90.4 at 11,600) and Maximem Synap (95.6 at 7,400). Perpetuity is the one worth looking at twice: the cheapest
published path to 94 on this suite, at half this arm's bill. `05-competitor-analysis.md` §30 draws the
consequence, and it is not "we are behind" -- it is that the lever is which text the frame holds rather than how
much of it there is.

`Graphon` publishes two figures for one system (96.2 best case, 92.8 with a cost). Only the row that names a
cost is entered: a single row cannot hold a best case and a bill without implying they happened together.

## `fig-longmemeval-claim-vs-measurement.png`

The only figure here that draws a number twice for the same system: the claim and an independent
re-run, joined. Every other figure ranks claims; this one shows that the ranking is a ranking of
claims, because the same Mem0 reads 94.4 (vendor), 71.0 (HEAMS) and 65.7 (Lobu), and the same Zep
reads 90.2 and 71.2. The vertical dashed line is the published oracle ceiling for the suite, which
is the number that decides whether a claim is possible at all. `cortex` carries a single marker
because no third party has re-run it — the absence is drawn rather than described.
Generated by `tools/render-claim-gap.py` from `landscape.json`'s `independent` block.

## `beir.json` and the axis that is missing on purpose

`beir.json` is the first board in this directory with **one** coordinate. Every other figure plots two
because its sources publish two; `BEIR`'s do not. A dense retriever's cost is inference rather than prompt
tokens and none of the four sources behind the six rows names a token count, so a horizontal position would be
invented. An invented axis is worse than an absent one: it invites a reader to compare positions along a
dimension nobody measured, which is the defect rule 1 of the list above is about in its other form.

The two rows this repository ran do have a cost — **zero tokens per query**, because the whole arm is
arithmetic over a public corpus — and that is why the arm can be dispatched with no provider account at all.
It is written on the panel as a sentence rather than drawn as a point, because a zero on a logarithmic cost
axis is not a coordinate.

The two published `BM25` rows are both here although they describe the same scorer: `Pyserini` reads 0.6789 and
`BEIR`'s own table reads 0.6650 on the same split. That 1.4-point spread is the finding. It is the harness
difference a reader has to allow before attributing any remaining gap to a tokeniser, and it is larger than the
entire effect of this repository's two `BM25` constants (0.0022 on `SciFact`).
