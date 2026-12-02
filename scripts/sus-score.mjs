#!/usr/bin/env node
/** node scripts/sus-score.mjs study.csv — SUS score per participant and the summary. */
import { readFile } from 'node:fs/promises';
import { parseStudyCsv, susScore, summarise } from './lib/sus.mjs';

const file = process.argv[2];
if (!file) { console.error('Usage: node scripts/sus-score.mjs <study.csv>'); process.exit(2); }
const rows = parseStudyCsv(await readFile(file, 'utf8'));
const scores = rows.map((r) => { const s = susScore(r.responses); console.log(`${r.participant || '?'}\t${s.toFixed(1)}`); return s; });
const s = summarise(scores);
console.log(`n = ${s.n}; mean ${s.mean?.toFixed(1)} (SD ${s.sd?.toFixed(1)}); median ${s.median?.toFixed(1)}; 95 % CI ${s.ci95?.map((v) => v.toFixed(1)).join('–')}`);
