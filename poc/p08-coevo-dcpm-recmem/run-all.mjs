// Runs every experiment in a fixed order and writes results/summary.json.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const HERE = import.meta.dirname;
const SCRIPTS = ['e0-surface.mjs', 'e1-coevo.mjs', 'e2-dcpm.mjs', 'e3-recmem.mjs', 'e4-invariants.mjs'];
const outcomes = {};
for (const script of SCRIPTS) {
  try {
    const out = execFileSync(process.execPath, [join(HERE, 'src', script)], { encoding: 'utf8', timeout: 300000 });
    outcomes[script] = { status: 'pass', stdoutChars: out.length };
  } catch (error) {
    outcomes[script] = { status: `fail(${error.status ?? 'err'})`, stderr: String(error.stderr ?? '').slice(0, 500) };
  }
}
const summary = {
  generatedBy: 'cortex-intro-poc/run-all.mjs',
  node: process.version,
  scripts: outcomes,
  results: {
    e0: JSON.parse(readFileSync(join(HERE, 'results', 'e0-surface.json'), 'utf8')).checks,
    e1: JSON.parse(readFileSync(join(HERE, 'results', 'e1-coevo.json'), 'utf8')).arms,
    e2: JSON.parse(readFileSync(join(HERE, 'results', 'e2-dcpm.json'), 'utf8')).arms,
    e3: JSON.parse(readFileSync(join(HERE, 'results', 'e3-recmem.json'), 'utf8')).results,
    e4: JSON.parse(readFileSync(join(HERE, 'results', 'e4-invariants.json'), 'utf8')).guards.checks,
  },
};
writeFileSync(join(HERE, 'results', 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(outcomes, null, 2));
if (Object.values(outcomes).some((o) => o.status !== 'pass')) process.exitCode = 1;
