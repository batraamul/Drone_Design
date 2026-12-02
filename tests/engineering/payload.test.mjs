/**
 * Payload Laboratory (Build 7): camera geometry by hand, checks, validation.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cameraGeometry, analysePayload, CAMERA_CATALOGUE, defaultPayload, validatePayload, sanitizePayload, maxSpeedForInterval } from '../../js/engineering/payload.js';

const close = (a, e, tol = 1e-9) => assert.ok(Math.abs(a - e) <= tol * Math.max(1, Math.abs(e)), `expected ${e}, got ${a}`);
const cam = CAMERA_CATALOGUE[0].specs; // 13.2 × 8.8 mm, 5472 px, 8.8 mm
const opts = { height: 100, speed: 10, frontOverlap: 0.75, sideOverlap: 0.65, exposureTime: 0.001 };

test('GSD, footprint, spacing, interval and blur match hand calculations', () => {
  const g = cameraGeometry(cam, opts);
  close(g.gsd, (0.0132 * 100) / (0.0088 * 5472));
  close(g.footprintAcross, 150);
  close(g.footprintAlong, 100);
  close(g.photoSpacing, 25);
  close(g.lineSpacing, 52.5);
  close(g.interval, 2.5);
  close(g.blurPixels, (10 * 0.001) / g.gsdAlong);
  close(g.fovAcross, 2 * Math.atan(13.2 / 17.6));
  close(g.heightForGsd(g.gsd), 100);
  close(maxSpeedForInterval(g, cam), 12.5);
});

test('GSD scales linearly with height; overlap shrinks spacing', () => {
  const a = cameraGeometry(cam, opts);
  const b = cameraGeometry(cam, { ...opts, height: 200 });
  close(b.gsd, 2 * a.gsd);
  const c = cameraGeometry(cam, { ...opts, sideOverlap: 0.8 });
  assert.ok(c.lineSpacing < a.lineSpacing);
});

test('checks: camera too slow, blur, coarse GSD; none when it all fits', () => {
  const payload = { ...defaultPayload(), camera: { name: 'c', specs: cam } };
  const ok = analysePayload({ payload, height: 100, speed: 10, components: { items: [] } });
  assert.deepEqual(ok.checks.map((c) => c.id), []);
  const fast = analysePayload({ payload, height: 100, speed: 20, components: { items: [] } });
  assert.ok(fast.checks.some((c) => c.id === 'PL-INT-001'));
  const blur = analysePayload({ payload: { ...payload, settings: { ...payload.settings, exposureTime: 0.01 } }, height: 50, speed: 10, components: { items: [] } });
  assert.ok(blur.checks.some((c) => c.id === 'PL-BLUR-001'));
  const coarse = analysePayload({ payload: { ...payload, settings: { ...payload.settings, targetGsd: 0.01 } }, height: 100, speed: 10, components: { items: [] } });
  assert.ok(coarse.checks.some((c) => c.id === 'PL-GSD-001'));
  assert.equal(analysePayload({ payload: defaultPayload(), height: 100, speed: 10 }).status, 'no-camera');
});

test('validation and sanitising', () => {
  assert.deepEqual(validatePayload(defaultPayload()), []);
  const withCam = { ...defaultPayload(), camera: { name: 'x', catalogueId: null, provenance: 'datasheet', source: '', specs: { ...cam } } };
  assert.deepEqual(validatePayload(withCam), []);
  assert.ok(validatePayload({ ...withCam, camera: { ...withCam.camera, specs: { ...cam, imageWidth: 10.5 } } }).length);
  const s = sanitizePayload({ camera: { name: 'y', specs: { ...cam, focalLength: -1 } }, settings: { frontOverlap: 0.8, targetGsd: null } });
  assert.equal(s.camera, null);
  assert.equal(s.settings.frontOverlap, 0.8);
  assert.deepEqual(validatePayload(s), []);
});
