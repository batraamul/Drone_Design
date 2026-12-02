/**
 * Radio Link Laboratory (Build 8): path loss, noise, horizon, Fresnel zone, budget, SDR demo.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freeSpaceLoss, pathLoss, noiseFloor, radioHorizon, fresnelRadius, shannonCapacity, wattsToDbm, dbmToWatts, analyseLink, defaultLink, bitErrorRate, constellationDemo, validateLink, sanitizeLink, maxFreeSpaceRange, missionReach, C0 } from '../../js/engineering/link.js';
import { erfc, qFunction, createRandom } from '../../js/engineering/random.js';

const close = (a, e, tol = 1e-9) => assert.ok(Math.abs(a - e) <= tol * Math.max(1, Math.abs(e)), `expected ${e}, got ${a}`);

test('free-space path loss matches the textbook form and the 20 dB/decade slope', () => {
  // FSPL(dB) = 20 log10(d_km) + 20 log10(f_MHz) + 32.44
  close(freeSpaceLoss(1000, 2400e6), 20 * Math.log10(1) + 20 * Math.log10(2400) + 20 * Math.log10((4 * Math.PI * 1e9) / C0), 1e-12);
  close(freeSpaceLoss(1000, 2400e6), 100.05, 1e-3);
  close(freeSpaceLoss(10000, 900e6) - freeSpaceLoss(1000, 900e6), 20, 1e-12);
});

test('two-ray model: +6 dB at an in-phase peak, falls as 40 dB/decade far out', () => {
  const f = 900e6;
  const far1 = pathLoss('two-ray', 20000, 2, 10, f).loss;
  const far2 = pathLoss('two-ray', 200000, 2, 10, f).loss;
  close(far2 - far1, 40, 0.01);
  const factors = Array.from({ length: 2000 }, (_, k) => pathLoss('two-ray', 50 + k, 2, 100, f).factor);
  close(Math.max(...factors), 20 * Math.log10(2), 1e-3);
  assert.equal(pathLoss('free-space', 1000, 2, 100, f).factor, 0);
});

test('noise floor, horizon, Fresnel radius, capacity and unit conversion', () => {
  close(noiseFloor(1e6, 0), -114, 1e-9);
  close(noiseFloor(125e3, 6), -174 + 10 * Math.log10(125e3) + 6);
  close(radioHorizon(2, 100), Math.sqrt(2 * (4 / 3) * 6371008.8 * 2) + Math.sqrt(2 * (4 / 3) * 6371008.8 * 100));
  close(radioHorizon(0, 100) / 1000, 41.2, 2e-3); // the 4.12 √h km rule
  close(fresnelRadius(1000, 2.4e9), 0.5 * Math.sqrt((C0 / 2.4e9) * 1000));
  close(shannonCapacity(1e6, 0), 1e6);
  close(wattsToDbm(0.1), 20);
  close(dbmToWatts(30), 1);
});

test('erfc and Q-function against reference values; BER for QPSK at 9.6 dB is about 1e-5', () => {
  close(erfc(0), 1, 1e-7);
  close(erfc(1), 0.157299207, 1e-6);
  close(erfc(-1), 1.842700793, 1e-6);
  close(qFunction(3), 1.349898e-3, 1e-5);
  const ber = bitErrorRate('qpsk', 10 ** 0.96);
  assert.ok(ber > 0.8e-5 && ber < 1.2e-5, String(ber));
  assert.ok(bitErrorRate('qam16', 10) > bitErrorRate('qpsk', 10));
});

test('seeded random numbers repeat and have the right moments', () => {
  const a = createRandom(5);
  const b = createRandom(5);
  for (let i = 0; i < 10; i++) assert.equal(a.uniform(), b.uniform());
  const r = createRandom(9);
  const xs = Array.from({ length: 20000 }, () => r.gaussian(2));
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length);
  assert.ok(Math.abs(mean) < 0.05 && Math.abs(sd - 2) < 0.05);
});

test('SDR demo: simulated QPSK symbol errors agree with theory', () => {
  const d = constellationDemo({ modulation: 'qpsk', snrDb: 7, symbols: 40000, seed: 3 });
  const p = bitErrorRate('qpsk', 10 ** 0.7 / 2);
  const ser = 2 * p - p * p;
  assert.ok(Math.abs(d.symbolErrorRate - ser) < 0.15 * ser, `${d.symbolErrorRate} vs ${ser}`);
  assert.equal(constellationDemo({ modulation: 'qam16' }).reference.length, 16);
});

test('link budget: margin, sensitivity and range are consistent; checks fire', () => {
  const link = defaultLink();
  const r = analyseLink({ link: { ...link, model: 'free-space' }, missionAltitude: 100 });
  close(r.received, link.settings.txPower + link.settings.txGain + link.settings.rxGain - link.settings.cableLoss - r.pathLoss);
  close(r.margin, r.received - r.sensitivity);
  close(r.sensitivity, noiseFloor(link.settings.bandwidth, link.settings.noiseFigure) + link.settings.requiredSnr);
  // At the free-space range the margin equals the fade margin
  const at = analyseLink({ link: { ...link, model: 'free-space', settings: { ...link.settings, distance: Math.min(r.rangeFreeSpace, 40000), altitude: 100 } } });
  if (r.rangeFreeSpace < 40000) close(at.margin, link.settings.fadeMargin, 1e-3);
  const far = analyseLink({ link: { ...link, settings: { ...link.settings, distance: 200000, altitude: 50 } } });
  assert.ok(far.checks.some((c) => c.id === 'LK-HOR-001'));
  const weak = analyseLink({ link: { ...link, model: 'free-space', settings: { ...link.settings, txPower: -10, distance: 20000, altitude: 2000 } } });
  assert.ok(weak.checks.some((c) => c.id === 'LK-MARGIN-001'));
  const low = analyseLink({ link: { ...link, settings: { ...link.settings, distance: 5000, altitude: 3, groundHeight: 1.5 } } });
  assert.ok(low.checks.some((c) => c.id === 'LK-FRES-001'));
  close(maxFreeSpaceRange(100, 0, 1e9), (C0 / 1e9 / (4 * Math.PI)) * 1e5);
});

test('link uses the parts-list radio and the mission reach', () => {
  const components = { items: [{ id: 't1', type: 'telemetry', provenance: 'illustrative', specs: { frequency: 2.45e9, txPower: 0.5 } }] };
  const plan = { home: { x: 0, y: 0 }, lines: [{ a: { x: 100, y: 0 }, b: { x: 300, y: 400 } }] };
  close(missionReach(plan), 500);
  const r = analyseLink({ link: { ...defaultLink(), source: 'component', componentId: 't1' }, components, missionPlan: plan, missionAltitude: 80 });
  close(r.settings.frequency, 2.45e9);
  close(r.settings.txPower, wattsToDbm(0.5));
  close(r.distance, 500);
  assert.equal(r.distanceSource, 'mission');
});

test('validation and sanitising', () => {
  assert.deepEqual(validateLink(defaultLink()), []);
  assert.ok(validateLink({ ...defaultLink(), model: 'x' }).length);
  const s = sanitizeLink({ source: 'component', model: 'free-space', settings: { frequency: 5.8e9, txPower: 999, distance: null } });
  assert.equal(s.source, 'component');
  assert.equal(s.settings.frequency, 5.8e9);
  assert.equal(s.settings.txPower, 20);
  assert.deepEqual(validateLink(s), []);
});
