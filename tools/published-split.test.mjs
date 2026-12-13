#!/usr/bin/env node
/**
 * Regression suite for `published-split.mjs`, run against the **committed** evidence files.
 *
 * The unit cases live in the tool's own `--self-test`, because they are statements about the
 * reconciliation and belong next to it. This file is the part the self-test cannot cover: whether
 * the two files on disk still reconcile. A competitor file edited to a new split, or a
 * `categories.json` written by a newer arm, changes the arithmetic without changing a line of the
 * tool, and the failure would otherwise surface as a number in a document rather than as a test.
 *
 * Three things are asserted:
 *
 *   1. the self-test passes, so the refusal paths still fire;
 *   2. both committed competitor files reconcile against our record, and the published-split rows
 *      add back to the pooled mean (the identity, re-checked from disk rather than from a fixture);
 *   3. the abstention held out per group is exactly 12 / 6 / 6 / 6 -- the allocation that makes the
 *      published numerator computable at all, and the number a reader is most likely to reproduce
 *      by hand and get wrong.
 *
 * Run: node tools/published-split.test.mjs
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { COMPETITORS, OURS, compare, competitorGroups, reconcile } from './published-split.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const failures = [];

function check(name, fn) {
  try {
    fn();
  } catch (error) {
    failures.push(`FAIL ${name}: ${error.message}`);
  }
}

check("the tool's own self-test passes", () => {
  const out = execFileSync(process.execPath, [join(HERE, 'published-split.mjs'), '--self-test'], {
    encoding: 'utf8',
  });
  if (!out.includes('8 cases pass')) throw new Error(out.trim());
});

const record = read(OURS);
const ours = reconcile(record);

check('each group holds out exactly the abstention questions it must', () => {
  const held = Object.fromEntries(ours.rows.map((r) => [r.group, r.abstentionN]));
  const expected = { SS: 6, MR: 12, TR: 6, KU: 6 };
  for (const [group, n] of Object.entries(expected)) {
    if (held[group] !== n) throw new Error(`${group}: held out ${held[group]}, expected ${n}`);
  }
  if (Object.values(held).reduce((a, b) => a + b, 0) !== 30) throw new Error('held out is not 30');
});

check('the published-split rows add back to the pooled mean', () => {
  const total = ours.rows.reduce((a, r) => a + r.correct, 0);
  if (Math.abs(total - record.pooled.passes) > 1e-9) {
    throw new Error(`${total} against ${record.pooled.passes}`);
  }
});

check('the run this reconciles is the registered arm, not a screening pair', () => {
  if (record.runs !== 4) throw new Error(`${record.runs} repetitions`);
  if (record.questionCount !== 500) throw new Error(`${record.questionCount} questions`);
});

for (const path of COMPETITORS) {
  check(`\`${path.split('/').pop()}\` reconciles`, () => {
    const result = compare(ours, competitorGroups(read(path)));
    if (Math.abs(result.residual) > 0.1) throw new Error(`residual ${result.residual}`);
    if (result.rows.length !== 4) throw new Error(`${result.rows.length} groups`);
  });
}

if (failures.length > 0) {
  process.stdout.write(`${failures.join('\n')}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write('published-split.test: 6 cases pass\n');
}
