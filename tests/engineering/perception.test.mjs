/**
 * Perception (Build 8): scene, render, detector and scoring behave as documented.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeScene, renderScene, detectCrowns, scoreDetections, runPerception, gsdSweep, analysePerception, defaultPerception, validatePerception, sanitizePerception } from '../../js/engineering/perception.js';

test('scene is repeatable; rendering covers crowns with their area', () => {
  const a = makeScene(defaultPerception(), 12);
  const b = makeScene(defaultPerception(), 12);
  assert.deepEqual(a.trees, b.trees);
  const one = { size: 4, trees: [{ x: 2, y: 2, d: 1, v: 1 }], weeds: [] };
  const img = renderScene(one, { gsd: 0.02, noise: 0 });
  assert.equal(img.width, 200);
  const covered = Array.from(img.data).filter((v) => v > 0.45).length * 0.02 * 0.02;
  assert.ok(Math.abs(covered - Math.PI / 4) < 0.03, String(covered));
});

test('detector finds a clean crown and ignores a small weed; scores by hand', () => {
  const scene = { size: 4, trees: [{ x: 1, y: 1, d: 0.6, v: 0.9 }, { x: 3, y: 3, d: 0.6, v: 0.9 }], weeds: [{ x: 3, y: 1, d: 0.1, v: 0.9 }] };
  const img = renderScene(scene, { gsd: 0.02, noise: 0 });
  const det = detectCrowns(img, { threshold: 0.45, crownMin: 0.5, crownMax: 0.7 });
  assert.equal(det.detections.length, 2);
  const s = scoreDetections(scene, det.detections, 0.02);
  assert.deepEqual([s.tp, s.fp, s.fn, s.precision, s.recall, s.f1], [2, 0, 0, 1, 1, 1]);
  const fake = scoreDetections(scene, [{ x: 1, y: 1 }, { x: 2, y: 2 }], 0.02);
  assert.deepEqual([fake.tp, fake.fp, fake.fn], [1, 1, 1]);
  assert.equal(fake.f1, 0.5);
});

test('recall falls when there are too few pixels on each tree; blur is applied', () => {
  const sw = gsdSweep(defaultPerception());
  assert.ok(sw[0].recall > 0.95);
  assert.ok(sw.at(-1).recall < 0.7);
  assert.ok(sw.at(-1).pixelsOnTarget < 5);
  const sharp = runPerception(defaultPerception(), { gsd: 0.05, blur: 0 });
  const blurred = runPerception(defaultPerception(), { gsd: 0.05, blur: 6 });
  assert.notDeepEqual(Array.from(sharp.image.data.slice(0, 50)), Array.from(blurred.image.data.slice(0, 50)));
});

test('analysis uses the payload camera; validation and sanitising', () => {
  const r = analysePerception({ perception: defaultPerception(), payloadResult: { geometry: { gsd: 0.3, blurPixels: 2 } } });
  assert.equal(r.source, 'camera');
  assert.ok(r.checks.some((c) => c.id === 'AI-GSD-001'));
  assert.ok(r.checks.some((c) => c.id === 'AI-BLUR-001'));
  assert.equal(analysePerception({ perception: null }).source, 'default');
  assert.deepEqual(validatePerception(defaultPerception()), []);
  assert.ok(validatePerception({ ...defaultPerception(), crownMax: 0.1, crownMin: 0.5 }).length);
  const s = sanitizePerception({ crownMin: 1, crownMax: 0.5, threshold: 9 });
  assert.equal(s.crownMax, 1);
  assert.equal(s.threshold, defaultPerception().threshold);
  assert.deepEqual(validatePerception(s), []);
});
