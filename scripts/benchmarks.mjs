#!/usr/bin/env node
/**
 * npm run benchmarks — runs the validation suite (benchmarks/cases.mjs) and writes
 * benchmarks/results.json, benchmarks/RESULTS.md and paper/generated/benchmarks.tex.
 * Exits with status 1 if any case fails. Needs only Node ≥ 22 (no network, no browser).
 */
import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { runBenchmarks, resultsMarkdown, resultsLatex, resultsMacros } from '../benchmarks/cases.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const res = runBenchmarks();
await mkdir(join(root, 'paper', 'generated'), { recursive: true });
await writeFile(join(root, 'benchmarks', 'results.json'), `${JSON.stringify({ version, ...res }, null, 1)}\n`);
await writeFile(join(root, 'benchmarks', 'RESULTS.md'), `${resultsMarkdown(res, version)}\n`);
await writeFile(join(root, 'paper', 'generated', 'benchmarks.tex'), `${resultsLatex(res)}\n`);
await writeFile(join(root, 'paper', 'generated', 'numbers.tex'), `${resultsMacros(res, version)}\n`);
for (const g of res.groups) console.log(`${g.group.padEnd(16)} ${g.passed}/${g.cases}`);
const failed = res.rows.filter((r) => !r.pass);
for (const f of failed) console.log(`FAIL  ${f.name}: error ${f.error} ${f.unit} (tolerance ${f.tolerance})`);
console.log(`${res.passed} of ${res.cases} benchmark cases pass.`);
process.exit(failed.length ? 1 : 0);
