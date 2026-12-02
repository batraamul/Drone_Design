/**
 * Micro Drone Laboratory (Build 8): scaling trends and the quasi-steady flapping model.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { figureOfMerit, smallMotorEfficiency, cellSpecificEnergy, scaledQuad, scalingSweep, flappingHover, analyseMicro, defaultMicro, validateMicro, sanitizeMicro, rotorReynolds, FLAPPING_PRESETS } from '../../js/engineering/micro.js';

const close = (a, e, tol = 1e-9) => assert.ok(Math.abs(a - e) <= tol * Math.max(1, Math.abs(e)), `expected ${e}, got ${a}`);
const RHO = 1.225;

test('empirical fits rise with size and stay in physical bounds', () => {
  for (const [lo, hi] of [[1e3, 1e4], [1e4, 1e5], [1e5, 1e6]]) assert.ok(figureOfMerit(hi) > figureOfMerit(lo));
  assert.ok(figureOfMerit(1e7) < 0.8 && figureOfMerit(100) > 0.4);
  assert.ok(smallMotorEfficiency(0.5) < smallMotorEfficiency(50) && smallMotorEfficiency(1e5) < 0.89);
  close(cellSpecificEnergy(1e6) / 3600, 180, 1e-6);
  assert.ok(cellSpecificEnergy(0.005) < cellSpecificEnergy(0.5));
});

test('scaled quadrotor: momentum theory, and smaller is shorter-lived', () => {
  const q = scaledQuad(1, { batteryFraction: 0.3, discLoading: 40 });
  const W = 9.80665;
  close(q.idealPower, W ** 1.5 / Math.sqrt(2 * RHO * (W / 40)));
  const sweep = scalingSweep({ batteryFraction: 0.3, discLoading: 40 });
  for (let i = 1; i < sweep.length; i++) assert.ok(sweep[i].endurance > sweep[i - 1].endurance);
  assert.ok(scaledQuad(0.03, {}).endurance < 8 * 60 && scaledQuad(1, {}).endurance > 20 * 60);
  close(rotorReynolds({ n: 100, diameter: 0.254, chord: 0.0254 }), (RHO * 0.75 * Math.PI * 100 * 0.254 * 0.0254) / 1.789e-5);
});

test('flapping hover by hand (Ellington quasi-steady)', () => {
  const p = { mass: 0.0035, wingLength: 0.045, chord: 0.012, frequency: 50, amplitude: 2.2 };
  const r = flappingHover(p);
  const W = 0.0035 * 9.80665;
  const w = Math.PI * 50 * 2.2;
  close(r.clRequired, (6 * W) / (RHO * 0.012 * w * w * 0.045 ** 3));
  close(r.inducedPower, (1.2 * W ** 1.5) / Math.sqrt(2 * RHO * 2.2 * 0.045 ** 2));
  close(r.reynolds, (2 * 2.2 * 50 * 0.045 * 0.012) / (1.789e-5 / RHO));
  close(r.profilePower, (RHO * (7 / Math.sqrt(r.reynolds)) * 0.012 * w ** 3 * 0.045 ** 4) / (3 * Math.PI));
  // Doubling frequency quarters the lift coefficient needed
  close(flappingHover({ ...p, frequency: 100 }).clRequired, r.clRequired / 4);
  for (const pr of FLAPPING_PRESETS) assert.ok(flappingHover(pr.values).clRequired < 2.5, pr.id);
});

test('analysis: checks for impossible wings and low-Re rotors; design placement', () => {
  const heavy = analyseMicro({ micro: { ...defaultMicro(), flapping: { mass: 0.05, wingLength: 0.05, chord: 0.01, frequency: 10, amplitude: 1 } } });
  assert.ok(heavy.checks.some((c) => c.id === 'MC-FLAP-001'));
  const r = analyseMicro({ micro: defaultMicro(), propulsion: { mass: { total: 0.03 }, hover: { op: { n: 400 }, totalPower: 4 }, endurance: { time: 300, power: 4 } }, propulsionInput: { propeller: { specs: { diameter: 0.046 } } } });
  assert.ok(r.design.reynolds < 2e4);
  assert.ok(r.checks.some((c) => c.id === 'MC-RE-001'));
  assert.ok(r.notes.some((n) => n.includes('cannot validate insect-scale')));
});

test('validation and sanitising', () => {
  assert.deepEqual(validateMicro(defaultMicro()), []);
  const s = sanitizeMicro({ flapping: { frequency: 5000, mass: 0.001 }, presetId: null });
  assert.equal(s.flapping.frequency, defaultMicro().flapping.frequency);
  assert.equal(s.flapping.mass, 0.001);
  assert.equal(s.presetId, null);
  assert.deepEqual(validateMicro(s), []);
});
