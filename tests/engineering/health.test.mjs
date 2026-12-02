/**
 * Health monitoring (Build 9): Mahalanobis distance, regression and detection behaviour.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateLog, mahalanobis, linearFit, analyseHealth, DEFAULT_HEALTH, defaultHealth, validateHealth, sanitizeHealth, CHI2_3_999 } from '../../js/engineering/health.js';

test('linear fit recovers an exact line; prediction error grows away from the data', () => {
  const xs = [1, 2, 3, 4, 5];
  const f = linearFit(xs, xs.map((x) => 2 - 0.1 * x));
  assert.ok(Math.abs(f.a - 2) < 1e-12 && Math.abs(f.b + 0.1) < 1e-12);
  const g = linearFit(xs, [1, 1.2, 0.9, 1.1, 1]);
  assert.ok(g.predictSe(20) > g.predictSe(3));
});

test('Mahalanobis distance of healthy data follows χ²₃ (mean about 3)', () => {
  const rows = simulateLog({ ...DEFAULT_HEALTH, wearStart: 0, flights: 1000 });
  const d2 = mahalanobis(rows, 1000);
  const mean = d2.reduce((a, x) => a + x, 0) / d2.length;
  assert.ok(Math.abs(mean - 3 * (999 / 1000)) < 0.05, String(mean));
  assert.ok(d2.filter((x) => x > CHI2_3_999).length < 5);
});

test('wear is detected after it starts, the multivariate detector no later than the limit', () => {
  const r = analyseHealth(defaultHealth());
  assert.ok(r.mahalanobis.flight >= r.onset);
  assert.ok(r.threshold.flight >= r.onset);
  assert.ok(r.mahalanobis.flight <= r.threshold.flight);
  assert.equal(r.falseAlarms.threshold, 0);
  const healthy = analyseHealth({ ...defaultHealth(), wearStart: 0 });
  assert.equal(healthy.mahalanobis.flight, null);
  // Battery end of life near 1 / fade cycles
  const eol = r.battery.endOfLife;
  assert.ok(Math.abs(eol - 0.2 / DEFAULT_HEALTH.fade) < 30, String(eol));
});

test('validation and sanitising', () => {
  assert.deepEqual(validateHealth(defaultHealth()), []);
  assert.ok(validateHealth({ ...defaultHealth(), flights: 5 }).length);
  assert.equal(sanitizeHealth({ wearStart: 0 }).wearStart, 0);
});
