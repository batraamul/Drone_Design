/** Build 15: the validation benchmark suite passes and its outputs are well formed. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runBenchmarks, resultsMarkdown, resultsLatex, resultsMacros } from '../../benchmarks/cases.mjs';

test('every benchmark case is within tolerance and cites a source', () => {
  const res = runBenchmarks();
  const failed = res.rows.filter((r) => !r.pass).map((r) => `${r.id}: ${r.error} ${r.unit}`);
  assert.deepEqual(failed, []);
  assert.ok(res.cases >= 40);
  for (const r of res.rows) assert.ok(r.source && r.source.length > 10, r.id);
  assert.ok(res.rows.filter((r) => r.kind === 'external').length >= 40);
  assert.match(resultsMarkdown(res, 'x'), /cases pass/);
  assert.match(resultsLatex(res), /\\begin\{tabular\}/);
  assert.match(resultsMacros(res, '1.0.0'), /\\newcommand\{\\BenchPassed\}/);
});
