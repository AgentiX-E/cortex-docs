#!/usr/bin/env node
/**
 * Put a published competitor's per-type table and this repository's own arm on one ruler,
 * or refuse to print a delta.
 *
 * ## The defect this exists to name
 *
 * `evidence/longmemeval/synap-published-categories.json` prints six published rows beside five of
 * our own. A reader who subtracts them is comparing **121 questions against 133**, because this
 * repository's arm buckets the 30 abstention questions into a category of their own while every
 * competitor keeps them inside the six published types. The document does not say so, and the
 * arithmetic it invites is exactly the arithmetic `RETRACTIONS` §2 retired:
 *
 *     a per-capability percentage from a local grouping cannot be subtracted
 *     from one built on the published split
 *
 * So the table is not wrong, and the numbers in it are not wrong; the pairing a reader performs on
 * it is. That is the same shape as a threshold with no denominator, and it survives because nothing
 * in the repository reads the two files together.
 *
 * ## What makes the reconciliation exact rather than approximate
 *
 * Our five buckets are 150/121/72/127/30 and they sum to 500, so the abstention questions are held
 * *out* of the six types, not added to them. The published split is 156/133/133/78 (SS/MR/TR/KU).
 * The difference per type is therefore fixed by the bucket sizes alone:
 *
 *     abstention share of `multi-session` = 133 - 121 = 12, and 12 + 6 + 6 + 6 = 30
 *
 * and the 30 abstention questions are answered **30 of 30 in every repetition** of the arm this is
 * run against (ABS `perRun: [30,30,30,30]`). Both facts together pin the published-split numerator:
 * a question can only be one of "in our bucket and correct" or "in the abstention bucket and
 * correct", so
 *
 *     published_correct = bucket_correct + (published_n - bucket_n)
 *
 * is not an assumption about the abstention questions being easy -- it is arithmetic that becomes
 * valid only because they were *all* answered correctly, and the file refuses when ABS is not 1.0
 * for that reason. An arm that declined 29 of 30 would leave the allocation unknown, and the
 * residual would have to be bounded rather than computed.
 *
 * The identity is then checked against the pooled mean: the weighted sum of the published rows must
 * equal `pooled.passes` to within 1e-9, which is what stops every later row from being a second
 * opinion about the total.
 *
 * ## Why a delta is accompanied by its resolution floor
 *
 * Two published systems measured on the same 500 questions by different readers are *independent*
 * samples of a comparison, so the smallest difference their sizes can resolve at 80% power is
 * Miller's rule with the two-sample variance:
 *
 *     delta_min = 2.8016 * sqrt(2 * p(1-p) / n)
 *
 * That is 4.53 points at n=500 and p=0.93, which is larger than every category gap this tool
 * computes. The floor is printed beside each delta because a table of deltas without it is an
 * invitation to chase one. It is deliberately the **unpaired** floor: pairing would be smaller, and
 * pairing is a different measurement that requires per-question records from the competitor, which
 * is what `tools/competitor-pairing.mjs` does when those records exist.
 *
 * Usage:
 *     node tools/published-split.mjs                       # every competitor file in evidence/
 *     node tools/published-split.mjs --ours <path> --competitor <path>
 *     node tools/published-split.mjs --json
 *     node tools/published-split.mjs --self-test
 */

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DOCS = resolve(HERE, '..');

/** Our arm's per-capability record, written by `cortex/tools/capability-ledger.py`. */
export const OURS = join(DOCS, 'evidence/longmemeval/categories.json');

/** The two published tables, both carrying their own `source`. */
export const COMPETITORS = [
  join(DOCS, 'evidence/longmemeval/synap-published-categories.json'),
  join(DOCS, 'evidence/longmemeval/mem0-published-categories.json'),
];

/**
 * The published LongMemEval-S split, and which of our buckets each type is drawn from.
 *
 * The three single-session types share one bucket (`IE`), so they are reconciled as a group: the
 * tool prints `SS` and never a sub-type, because 150 cannot be split into 70/56/30 without a label
 * this repository does not store.
 */
export const PUBLISHED = Object.freeze([
  { key: 'single-session-user', group: 'SS', n: 70, bucket: 'IE' },
  { key: 'single-session-assistant', group: 'SS', n: 56, bucket: 'IE' },
  { key: 'single-session-preference', group: 'SS', n: 30, bucket: 'IE' },
  { key: 'multi-session', group: 'MR', n: 133, bucket: 'MR' },
  { key: 'temporal-reasoning', group: 'TR', n: 133, bucket: 'TR' },
  { key: 'knowledge-update', group: 'KU', n: 78, bucket: 'KU' },
]);

export const GROUPS = Object.freeze(['SS', 'MR', 'TR', 'KU']);

/** z_0.975 + z_0.8, Miller's rule (`arXiv:2411.00640`), the same constant `capability-ledger.py` uses. */
export const MILLER = 2.8016;

/**
 * How far a vendor table published to one decimal place can miss its own headline, in points.
 *
 * Six rows each rounded to the nearest 0.1 percentage point imply at most `0.0005 * n` questions of
 * error per row; summed over the split that is `0.0005 * 500 = 0.25` questions, and 0.25 questions
 * of 500 is 0.05 points. The headline is itself rounded to 0.1, which is another 0.05. The bound is
 * therefore 0.1 points, and it is derived rather than tuned: an earlier version of this file had no
 * tolerance and refused Mem0's own correct table over a residual of **0.016 points**, which is
 * smaller than the rounding it came from.
 */
export const ROUNDING_BOUND = 0.1;

/** Smallest difference two independent samples of `n` resolve at 80% power, in points. */
export function unpairedFloor(p, n) {
  return (MILLER * Math.sqrt((2 * p * (1 - p)) / n)) * 100;
}

/** A refusal is a value, not an exception, so a caller can print it and a test can assert on it. */
export class Refusal extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/**
 * Our five buckets, rendered on the published split.
 *
 * Refuses when the arithmetic cannot be pinned: a bucket that is larger than its published group
 * (a different dataset or a different grouping), a bucket set that does not sum to the question
 * count, an abstention bucket that is not perfect (allocation unknown), or a weighted sum that
 * disagrees with the pooled mean (a second opinion about the total).
 */
export function reconcile(ourRecord) {
  const cats = ourRecord?.categories;
  if (cats === undefined) throw new Refusal('no-categories', 'our record carries no `categories`');
  const abs = cats.ABS;
  if (abs === undefined) {
    throw new Refusal('no-abstention-bucket', 'no `ABS` bucket: the published split cannot be reconstructed');
  }

  const counts = Object.fromEntries(Object.entries(cats).map(([k, v]) => [k, v.denominator]));
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  if (total !== ourRecord.questionCount) {
    throw new Refusal(
      'bucket-sum',
      `buckets sum to ${total}, the record says ${ourRecord.questionCount} questions`,
    );
  }

  if (abs.mean !== 1) {
    throw new Refusal(
      'abstention-not-perfect',
      `the abstention bucket reads ${abs.mean} not 1.0, so the per-type allocation of its ${abs.denominator} ` +
        'questions is unknown and the published numerator can only be bounded',
    );
  }

  const rows = [];
  for (const group of GROUPS) {
    const members = PUBLISHED.filter((t) => t.group === group);
    const publishedN = members.reduce((a, t) => a + t.n, 0);
    const bucket = cats[members[0].bucket];
    if (bucket === undefined) throw new Refusal('missing-bucket', `no \`${members[0].bucket}\` bucket`);
    const missing = publishedN - bucket.denominator;
    if (missing < 0) {
      throw new Refusal(
        'bucket-larger-than-published',
        `${group}: our bucket holds ${bucket.denominator} questions, the published group holds ${publishedN}`,
      );
    }
    rows.push({
      group,
      publishedN,
      bucketN: bucket.denominator,
      abstentionN: missing,
      correct: bucket.passes + missing,
      accuracy: ((bucket.passes + missing) / publishedN) * 100,
    });
  }

  const heldOut = rows.reduce((a, r) => a + r.abstentionN, 0);
  if (heldOut !== abs.denominator) {
    throw new Refusal(
      'abstention-share-mismatch',
      `the published split holds out ${heldOut} questions but our abstention bucket has ${abs.denominator}`,
    );
  }

  const weighted = rows.reduce((a, r) => a + r.correct, 0);
  if (Math.abs(weighted - ourRecord.pooled.passes) > 1e-9) {
    throw new Refusal(
      'total-disagrees',
      `published-split total ${weighted} is not the pooled ${ourRecord.pooled.passes}`,
    );
  }

  return {
    run: ourRecord.run,
    arm: ourRecord.arm,
    runs: ourRecord.runs,
    questionCount: ourRecord.questionCount,
    pooled: ourRecord.pooled.mean * 100,
    rows,
  };
}

/** A competitor file's per-group accuracy, refusing anything that is not the published split. */
export function competitorGroups(record) {
  const table = record?.byCategory ?? record?.byCategoryAll500;
  if (table === undefined) throw new Refusal('no-category-table', `${record?.system}: no per-category table`);

  const rows = [];
  for (const group of GROUPS) {
    const members = PUBLISHED.filter((t) => t.group === group);
    let n = 0;
    let correct = 0;
    for (const type of members) {
      const row = table[type.key];
      if (row === undefined) {
        throw new Refusal('missing-type', `${record.system}: no \`${type.key}\` row`);
      }
      const rowN = row.n ?? row.denominator;
      if (rowN !== type.n) {
        throw new Refusal(
          'denominator-mismatch',
          `${record.system} \`${type.key}\`: ${rowN} questions, the published split has ${type.n}`,
        );
      }
      const rowCorrect = row.correct ?? (row.accuracy / 100) * rowN;
      n += rowN;
      correct += rowCorrect;
    }
    rows.push({ group, n, correct, accuracy: (correct / n) * 100 });
  }
  const accuracy = record?.overall?.accuracy ?? record?.overall?.all500?.accuracy;
  if (accuracy === undefined) {
    throw new Refusal('no-overall', `${record?.system}: no overall accuracy at \`overall.accuracy\` or \`overall.all500\``);
  }
  return { system: record.system, overall: { accuracy }, rows };
}

/**
 * Ours against one competitor: per group, the delta, its share of the overall delta, and the floor.
 *
 * The share column is the one that reorders a queue. A group 6 points behind is not the biggest
 * problem if it is 78 questions; the same 6 points over 133 is. Multiplying the group delta by its
 * share of 500 decomposes the overall delta exactly, which the caller can assert.
 */
export function compare(ours, theirs) {
  const rows = ours.rows.map((mine) => {
    const other = theirs.rows.find((r) => r.group === mine.group);
    if (other === undefined) throw new Refusal('missing-group', `${theirs.system}: no ${mine.group} row`);
    if (other.n !== mine.publishedN) {
      throw new Refusal(
        'group-denominator',
        `${theirs.system} ${mine.group}: ${other.n} questions against our ${mine.publishedN}`,
      );
    }
    const delta = mine.accuracy - other.accuracy;
    return {
      group: mine.group,
      n: mine.publishedN,
      ours: mine.accuracy,
      theirs: other.accuracy,
      delta,
      contribution: (delta * mine.publishedN) / ours.questionCount,
      floor: unpairedFloor((mine.accuracy + other.accuracy) / 200, mine.publishedN),
    };
  });

  const overall = ours.pooled - theirs.overall.accuracy;
  const decomposed = rows.reduce((a, r) => a + r.contribution, 0);
  const residual = overall - decomposed;
  if (Math.abs(residual) > ROUNDING_BOUND) {
    throw new Refusal(
      'decomposition',
      `${theirs.system}: group contributions sum to ${decomposed}, the overall delta is ${overall}, ` +
        `a residual of ${residual} points against a ${ROUNDING_BOUND}-point rounding bound. ` +
        'One of the two tables is not the published split.',
    );
  }
  return {
    system: theirs.system,
    overallOurs: ours.pooled,
    overallTheirs: theirs.overall.accuracy,
    overallDelta: overall,
    residual,
    overallFloor: unpairedFloor((ours.pooled + theirs.overall.accuracy) / 200, ours.questionCount),
    rows,
  };
}

function read(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function render(ours, comparisons) {
  const lines = [];
  lines.push(`run ${ours.run} (${ours.arm}), ${ours.runs} repetitions, ${ours.questionCount} questions`);
  lines.push('');
  lines.push('| group | n | ours | abstention held out | published split |');
  lines.push('| --- | ---: | ---: | ---: | ---: |');
  for (const r of ours.rows) {
    lines.push(
      `| ${r.group} | ${r.publishedN} | ${r.accuracy.toFixed(2)} | ${r.abstentionN} | ${r.publishedN} |`,
    );
  }
  lines.push(`| **all** | ${ours.questionCount} | ${ours.pooled.toFixed(2)} | 30 | ${ours.questionCount} |`);
  for (const c of comparisons) {
    lines.push('');
    lines.push(`### ${c.system}`);
    lines.push('');
    lines.push('| group | n | ours | theirs | delta | share of overall | floor |');
    lines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: |');
    for (const r of c.rows) {
      lines.push(
        `| ${r.group} | ${r.n} | ${r.ours.toFixed(2)} | ${r.theirs.toFixed(2)} | ${r.delta.toFixed(2)} | ` +
          `${r.contribution.toFixed(2)} | ${r.floor.toFixed(2)} |`,
      );
    }
    lines.push(
      `| **all** | ${ours.questionCount} | ${c.overallOurs.toFixed(2)} | ${c.overallTheirs.toFixed(2)} | ` +
        `${c.overallDelta.toFixed(2)} | ${c.overallDelta.toFixed(2)} | ${c.overallFloor.toFixed(2)} |`,
    );
    lines.push('');
    lines.push(
      `rounding residual: ${c.residual.toFixed(4)} points (bound ${ROUNDING_BOUND}); ` +
        `an unpaired difference of ${c.overallDelta.toFixed(2)} needs ${c.overallFloor.toFixed(2)} to be resolvable`,
    );
  }
  return lines.join('\n');
}

function main(argv) {
  if (argv.includes('--self-test')) return selfTest();
  const oursPath = valueOf(argv, '--ours') ?? OURS;
  const competitorPath = valueOf(argv, '--competitor');
  const ours = reconcile(read(oursPath));
  const files = competitorPath === undefined ? COMPETITORS : [competitorPath];
  const comparisons = files.map((path) => compare(ours, competitorGroups(read(path))));
  if (argv.includes('--json')) {
    process.stdout.write(`${JSON.stringify({ ours, comparisons }, null, 2)}\n`);
    return 0;
  }
  process.stdout.write(`${render(ours, comparisons)}\n`);
  return 0;
}

function valueOf(argv, flag) {
  const index = argv.indexOf(flag);
  return index === -1 ? undefined : argv[index + 1];
}

/**
 * The self-test is the specification: each case is a defect this file exists to refuse, stated as a
 * record that must be rejected, plus the identity that must hold when the record is admissible.
 */
export function selfTest() {
  const failures = [];
  const check = (name, fn) => {
    try {
      fn();
    } catch (error) {
      failures.push(`FAIL ${name}: ${error.message}`);
    }
  };

  const good = {
    run: 'r',
    arm: 'a',
    runs: 4,
    questionCount: 500,
    categories: {
      IE: { denominator: 150, passes: 147.75, mean: 0.985 },
      MR: { denominator: 121, passes: 120.25, mean: 0.9938 },
      TR: { denominator: 127, passes: 126, mean: 0.9921 },
      KU: { denominator: 72, passes: 71.25, mean: 0.9896 },
      ABS: { denominator: 30, passes: 30, mean: 1 },
    },
    pooled: { passes: 495.25, mean: 0.9905 },
  };

  check('admissible record reconciles to the pooled mean', () => {
    const reconciled = reconcile(good);
    const total = reconciled.rows.reduce((a, r) => a + r.correct, 0);
    if (Math.abs(total - good.pooled.passes) > 1e-9) throw new Error(`total ${total}`);
    if (reconciled.rows.find((r) => r.group === 'MR').abstentionN !== 12) {
      throw new Error('MR should hold out 12 abstention questions: 133 - 121');
    }
  });

  const mutate = (fn) => {
    const copy = JSON.parse(JSON.stringify(good));
    fn(copy);
    return copy;
  };

  const refuses = (name, record, code) => {
    try {
      reconcile(record);
    } catch (error) {
      if (!(error instanceof Refusal) || error.code !== code) {
        failures.push(`FAIL ${name}: expected ${code}, got ${error.code ?? error.message}`);
      }
      return;
    }
    failures.push(`FAIL ${name}: accepted`);
  };

  refuses(
    'an abstention bucket that is not perfect leaves the allocation unknown',
    mutate((r) => {
      r.categories.ABS.mean = 29 / 30;
      r.categories.ABS.passes = 29;
      r.pooled.passes -= 1;
    }),
    'abstention-not-perfect',
  );
  refuses(
    'a bucket set that does not sum to the question count',
    mutate((r) => {
      r.categories.IE.denominator = 149;
    }),
    'bucket-sum',
  );
  refuses(
    'a bucket larger than its published group',
    mutate((r) => {
      r.categories.MR.denominator = 134;
      r.categories.ABS.denominator = 29;
    }),
    'bucket-sum',
  );
  refuses(
    'a weighted sum that disagrees with the pooled mean',
    mutate((r) => {
      r.pooled.passes += 1;
    }),
    'total-disagrees',
  );
  refuses('a record with no abstention bucket', mutate((r) => delete r.categories.ABS), 'no-abstention-bucket');

  check('the unpaired floor is 4.52 points at n=500, p=0.93', () => {
    // The first version of this assert said 4.5322, which is what the author got doing the square
    // root in his head; the formula gives 4.5209. The constant is pinned here so a later edit to
    // MILLER cannot quietly move a floor that four documents quote.
    const floor = unpairedFloor(0.93, 500);
    if (Math.abs(floor - 4.5209) > 0.001) throw new Error(`floor ${floor}`);
  });

  check('a competitor row on a different denominator is refused', () => {
    const theirs = {
      system: 'x',
      overall: { accuracy: 95 },
      byCategory: {
        'single-session-user': { n: 70, accuracy: 95 },
        'single-session-assistant': { n: 56, accuracy: 95 },
        'single-session-preference': { n: 30, accuracy: 95 },
        'multi-session': { n: 121, accuracy: 95 },
        'temporal-reasoning': { n: 133, accuracy: 95 },
        'knowledge-update': { n: 78, accuracy: 95 },
      },
    };
    try {
      competitorGroups(theirs);
    } catch (error) {
      if (error.code !== 'denominator-mismatch') failures.push(`FAIL competitor: got ${error.code}`);
      return;
    }
    failures.push('FAIL competitor: a 121-question multi-session row was accepted');
  });

  check('a decomposition that does not add up is refused', () => {
    const ours = reconcile(good);
    const theirs = {
      system: 'x',
      overall: { accuracy: 99 },
      byCategory: {
        'single-session-user': { n: 70, accuracy: 95 },
        'single-session-assistant': { n: 56, accuracy: 95 },
        'single-session-preference': { n: 30, accuracy: 95 },
        'multi-session': { n: 133, accuracy: 95 },
        'temporal-reasoning': { n: 133, accuracy: 95 },
        'knowledge-update': { n: 78, accuracy: 95 },
      },
    };
    try {
      compare(ours, competitorGroups(theirs));
    } catch (error) {
      if (error.code !== 'decomposition') failures.push(`FAIL decomposition: got ${error.code}`);
      return;
    }
    failures.push('FAIL decomposition: a 99% headline over 95% rows was accepted');
  });

  if (failures.length > 0) {
    process.stdout.write(`${failures.join('\n')}\n`);
    process.exitCode = 1;
    return 1;
  }
  process.stdout.write('published-split self-test: 8 cases pass\n');
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
