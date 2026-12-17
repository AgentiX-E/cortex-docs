#!/usr/bin/env node
/**
 * Regression suite for `tools/neutrality-check.mjs`.
 *
 * Asserts the gate passes on the committed documentation and fails on a copy that carries each
 * lexicon entry; the failure cases use a temporary tree so no forbidden literal is committed here.
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const GATE = join(HERE, 'neutrality-check.mjs');
let failures = 0;

function check(name, fn) {
  try {
    fn();
    process.stdout.write(`  ok   ${name}\n`);
  } catch (error) {
    failures += 1;
    process.stdout.write(`  FAIL ${name}: ${error.message}\n`);
  }
}

function run(args, allowFailure = false) {
  try {
    return execFileSync(process.execPath, [GATE, ...args], { encoding: 'utf8' });
  } catch (error) {
    if (allowFailure) return { failed: true, stdout: String(error.stdout ?? ''), status: error.status };
    throw error;
  }
}

check('the self-test passes', () => {
  const out = run(['--self-test']);
  if (!out.includes('PASS')) throw new Error(out);
});

check('the committed docs are neutral', () => {
  const out = run(['--json']);
  const report = JSON.parse(out);
  if (report.hits.length !== 0) throw new Error(JSON.stringify(report.hits));
  if (report.files < 1) throw new Error('no files scanned');
  if (!report.roots.includes('docs') || !report.roots.includes('README.md')) {
    throw new Error('roots missing');
  }
});

check('every lexicon entry fires on a copy', () => {
  const root = mkdtempSync(join(tmpdir(), 'cortex-docs-neutrality-test-'));
  try {
    mkdirSync(join(root, 'docs'));
    writeFileSync(join(root, 'README.md'), 'neutral\n');
    const samples = [
      ['o', 'per', 'on'],
      ['O', 'a', 'K'],
      ['O', 'A', 'K', '_'],
      ['O', 'C', 'K'],
      ['E_AGENT', '_OPTIMIZATION', '_FORBIDDEN'],
    ];
    samples.forEach((parts, index) => {
      writeFileSync(join(root, 'docs', `hit-${index}.md`), `uses ${parts.join('')} here\n`);
    });
    const result = run(['--root', root, '--json'], true);
    if (result.failed !== true) throw new Error('gate did not fail');
    const report = JSON.parse(result.stdout);
    if (report.hits.length !== samples.length) {
      throw new Error(`expected ${samples.length} hits, got ${report.hits.length}`);
    }
    if (report.hits.some((hit) => !hit.term.startsWith('lexicon-'))) {
      throw new Error('unexpected term label');
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

if (failures > 0) {
  process.stdout.write(`neutrality-check regression: ${failures} failure(s)\n`);
  process.exitCode = 1;
} else {
  process.stdout.write('neutrality-check regression: PASS\n');
}
