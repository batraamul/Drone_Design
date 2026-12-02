import { test } from 'node:test';
import assert from 'node:assert/strict';
import { susScore, summarise, parseStudyCsv } from '../../scripts/lib/sus.mjs';

test('SUS scoring follows Brooke (1996)', () => {
  assert.equal(susScore([5, 1, 5, 1, 5, 1, 5, 1, 5, 1]), 100);
  assert.equal(susScore([1, 5, 1, 5, 1, 5, 1, 5, 1, 5]), 0);
  assert.equal(susScore([3, 3, 3, 3, 3, 3, 3, 3, 3, 3]), 50);
  assert.equal(susScore([4, 2, 4, 2, 4, 2, 4, 2, 4, 2]), 75);
  assert.throws(() => susScore([3, 3]));
  assert.throws(() => susScore([0, 3, 3, 3, 3, 3, 3, 3, 3, 3]));
});

test('summary statistics and CSV parsing', () => {
  const s = summarise([70, 80, 90]);
  assert.equal(s.mean, 80);
  assert.equal(s.median, 80);
  assert.ok(Math.abs(s.sd - 10) < 1e-12);
  assert.ok(Math.abs(s.ci95[1] - (80 + (4.303 * 10) / Math.sqrt(3))) < 1e-9);
  const rows = parseStudyCsv('participant,group,sus1,sus2,sus3,sus4,sus5,sus6,sus7,sus8,sus9,sus10\n# comment\nP01,A,4,2,4,2,4,2,4,2,4,2\n');
  assert.deepEqual(rows, [{ participant: 'P01', responses: [4, 2, 4, 2, 4, 2, 4, 2, 4, 2] }]);
});
