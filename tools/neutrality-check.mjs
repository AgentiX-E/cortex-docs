#!/usr/bin/env node
/**
 * Documentation neutrality gate for the ontology-kernel consumer contract.
 *
 *     node tools/neutrality-check.mjs               # scan docs/** and README.md
 *     node tools/neutrality-check.mjs --json        # machine-readable report
 *     node tools/neutrality-check.mjs --root <dir>  # scan another checkout
 *     node tools/neutrality-check.mjs --self-test   # prove the gate can fail
 *
 * The ontology kernel is a consumer-agnostic capability. Its documentation in this repository must
 * not name a single consumer's host, gate, schema identifier, error code or evidence path, so this
 * gate scans `docs/**` and `README.md` for that lexicon and exits non-zero on any hit. The lexicon
 * is assembled from fragments so the gate's own source does not contain the literal terms.
 */

import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const ROOTS = ['docs', 'README.md'];
const SKIP_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.zip', '.gz', '.pdf']);

/** The consumer lexicon, assembled from fragments so the gate does not match its own source. */
export const LEXICON = Object.freeze([
  { label: 'lexicon-1', regex: new RegExp(`\\b${['o', 'per', 'on'].join('')}\\b`, 'i') },
  { label: 'lexicon-2', regex: new RegExp(`\\b${['O', 'a', 'K'].join('')}\\b`, 'i') },
  { label: 'lexicon-3', regex: new RegExp(['O', 'A', 'K', '_'].join('')) },
  { label: 'lexicon-4', regex: new RegExp(`\\b${['O', 'C', 'K'].join('')}\\b`) },
  { label: 'lexicon-5', regex: new RegExp(['E_AGENT', '_OPTIMIZATION', '_FORBIDDEN'].join('')) },
]);

function isSkippedFile(name) {
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return false;
  return SKIP_EXTS.has(name.slice(dot).toLowerCase());
}

function walk(target, base, files, hits) {
  let stat;
  try {
    stat = statSync(target);
  } catch {
    return;
  }
  if (stat.isDirectory()) {
    for (const entry of readdirSync(target, { withFileTypes: true })) {
      if (entry.isSymbolicLink() || entry.name === '__pycache__') continue;
      walk(join(target, entry.name), base, files, hits);
    }
    return;
  }
  if (!stat.isFile()) return;
  const name = target.slice(target.lastIndexOf('/') + 1);
  if (isSkippedFile(name)) return;
  files.push(relative(base, target));
  let text;
  try {
    text = readFileSync(target, 'utf8');
  } catch {
    return;
  }
  const lines = text.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    for (const term of LEXICON) {
      const match = term.regex.exec(line);
      if (match === null) continue;
      hits.push({
        path: relative(base, target),
        line: index + 1,
        column: match.index + 1,
        term: term.label,
        snippet: line.trim().slice(0, 160),
      });
    }
  }
}

export function scanDocumentationNeutrality(base, roots = ROOTS) {
  const files = [];
  const hits = [];
  for (const root of roots) walk(join(base, root), base, files, hits);
  files.sort();
  hits.sort(
    (a, b) =>
      (a.path < b.path ? -1 : a.path > b.path ? 1 : 0) || a.line - b.line || a.column - b.column,
  );
  return { base, roots: [...roots], files: files.length, hits };
}

function selfTest() {
  const root = mkdtempSync(join(tmpdir(), 'cortex-docs-neutrality-'));
  let failures = 0;
  const check = (name, condition) => {
    if (condition) {
      process.stdout.write(`  ok   ${name}\n`);
    } else {
      failures += 1;
      process.stdout.write(`  FAIL ${name}\n`);
    }
  };
  try {
    mkdirSync(join(root, 'docs'), { recursive: true });
    writeFileSync(join(root, 'README.md'), 'Order and Customer are neutral examples.\n');
    writeFileSync(
      join(root, 'docs', 'clean.md'),
      'stock block cook clock oaken are ordinary words\n',
    );
    const clean = scanDocumentationNeutrality(root, ['docs', 'README.md']);
    check('a neutral tree has zero hits', clean.hits.length === 0);
    const samples = [
      ['lexicon-1', ['o', 'per', 'on'].join('')],
      ['lexicon-2', ['O', 'a', 'K'].join('')],
      ['lexicon-3', `${['O', 'A', 'K', '_'].join('')}SCHEMA`],
      ['lexicon-4', ['O', 'C', 'K'].join('')],
      ['lexicon-5', ['E_AGENT', '_OPTIMIZATION', '_FORBIDDEN'].join('')],
    ];
    for (const [label, sample] of samples) {
      writeFileSync(join(root, 'docs', `${label}.md`), `line one\nuses ${sample} here\n`);
    }
    const dirty = scanDocumentationNeutrality(root, ['docs', 'README.md']);
    check('each lexicon entry fires', dirty.hits.length === samples.length);
    for (const [label] of samples) {
      check(`hit for ${label} is reported`, dirty.hits.some((hit) => hit.term === label));
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  if (failures > 0) {
    process.stdout.write(`docs-neutrality self-test: ${failures} failure(s)\n`);
    process.exitCode = 1;
  } else {
    process.stdout.write('docs-neutrality self-test: PASS\n');
  }
}

function main() {
  const argv = process.argv.slice(2);
  let base = REPO;
  let json = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--self-test') {
      selfTest();
      return;
    }
    if (arg === '--json') {
      json = true;
    } else if (arg === '--root') {
      const value = argv[index + 1];
      if (value === undefined) {
        process.stderr.write('neutrality-check: missing value for --root\n');
        process.exitCode = 2;
        return;
      }
      base = resolve(value);
      index += 1;
    } else {
      process.stderr.write(`neutrality-check: unknown argument: ${arg}\n`);
      process.exitCode = 2;
      return;
    }
  }
  const result = scanDocumentationNeutrality(base);
  if (json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    for (const hit of result.hits) {
      process.stdout.write(`${hit.path}:${hit.line}:${hit.column}: ${hit.term}: ${hit.snippet}\n`);
    }
    process.stdout.write(
      `docs neutrality: ${result.files} file(s), ${result.hits.length} hit(s)\n`,
    );
  }
  if (result.hits.length > 0) process.exitCode = 1;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
