/**
 * Sensor fusion (Build 8): repeatable, filters beat raw sensors, EKF tracks and finds the bias.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateAttitude, simulateNavigation, analyseFusion, defaultFusion, validateFusion, sanitizeFusion, DEFAULT_FUSION } from '../../js/engineering/fusion.js';

test('attitude: repeatable; both filters beat each raw sensor; Kalman finds the gyro bias', () => {
  const a = simulateAttitude(DEFAULT_FUSION.attitude, { seed: 1 });
  const b = simulateAttitude(DEFAULT_FUSION.attitude, { seed: 1 });
  assert.deepEqual(a.rms, b.rms);
  assert.ok(a.rms.comp < a.rms.accel && a.rms.comp < a.rms.gyro);
  assert.ok(a.rms.kf < a.rms.accel && a.rms.kf < a.rms.gyro);
  assert.ok(Math.abs(a.biasEstimate - DEFAULT_FUSION.attitude.gyroBias) < 0.005);
  // Without a bias the gyro alone is far better
  const nb = simulateAttitude({ ...DEFAULT_FUSION.attitude, gyroBias: 0 }, { seed: 1 });
  assert.ok(nb.rms.gyro < a.rms.gyro / 5);
});

test('navigation: EKF beats GNSS-only and dead reckoning, drifts in an outage, tracks a bias step', () => {
  const n = simulateNavigation(DEFAULT_FUSION.nav, { seed: 2 });
  assert.ok(n.rms.ekf < n.rms.gnss && n.rms.ekf < n.rms.deadReckoning);
  assert.ok(n.maxOutageError > 2 * n.rms.ekf);
  const none = simulateNavigation({ ...DEFAULT_FUSION.nav, outageLength: 0 }, { seed: 2 });
  assert.equal(none.rms.ekfOutage, null);
  assert.ok(none.rms.ekf < 3);
  const step = simulateNavigation({ ...DEFAULT_FUSION.nav, outageLength: 0, biasStep: 0.05 }, { seed: 2 });
  assert.ok(Math.abs(step.biasEstimate - step.biasTrue) < 0.01, `${step.biasEstimate} vs ${step.biasTrue}`);
});

test('analysis, validation and sanitising', () => {
  const r = analyseFusion(defaultFusion());
  assert.ok(r.derived.some((d) => d.id === 'fu-nav-ekf' && d.provenance === 'simulation'));
  assert.deepEqual(validateFusion(defaultFusion()), []);
  assert.ok(validateFusion({ ...defaultFusion(), seed: -1 }).length);
  const s = sanitizeFusion({ seed: 7, attitude: { tau: 2, gyroNoise: 99 }, nav: { useVelocity: false } });
  assert.equal(s.seed, 7);
  assert.equal(s.attitude.tau, 2);
  assert.equal(s.attitude.gyroNoise, DEFAULT_FUSION.attitude.gyroNoise);
  assert.equal(s.nav.useVelocity, false);
  assert.deepEqual(validateFusion(s), []);
});
