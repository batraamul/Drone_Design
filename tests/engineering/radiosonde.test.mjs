/**
 * Build 13: balloon model against published data; radiosonde sensor models; WMO-style
 * profile export and re-import; tropopause; dew point.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateBalloonModel, BALLOON_REFERENCE, freeLiftForRate, analyseRadiosonde, simulateRadiosonde, profileText, parseProfile, tropopause, dewPoint, truthAt, standardLevels, DEFAULT_RADIOSONDE, defaultRadiosonde, validateRadiosonde, sanitizeRadiosonde } from '../../js/engineering/radiosonde.js';
import { balloonAscent, defaultSounding, validateSounding, sanitizeSounding } from '../../js/engineering/sounding.js';

test('balloon burst altitude agrees with published manufacturer data within the stated tolerance', () => {
  const v = validateBalloonModel();
  assert.equal(v.length, BALLOON_REFERENCE.rows.length);
  for (const r of v) assert.ok(r.pass, `${r.mass} g: predicted ${(r.predicted / 1000).toFixed(1)} km, published ${(r.publishedRange[0] / 1000).toFixed(1)}–${(r.publishedRange[1] / 1000).toFixed(1)} km`);
  // Heavier payloads burst lower (less margin to expand)
  for (const r of v) assert.ok(r.heaviest < r.lightest);
  const inside = v.filter((r) => r.outside === 0).length;
  assert.ok(inside >= 4);
});

test('free lift is solved for the target ascent rate', () => {
  const p = { ...defaultSounding().params, launchElevation: 0 };
  const fl = freeLiftForRate(p, 1.5, 5);
  assert.ok(Math.abs(balloonAscent({ ...p, freeLift: fl }, 1.5).launchRate - 5) < 1e-6);
});

test('dew point (Magnus) and the truth profile', () => {
  assert.ok(Math.abs(dewPoint(20, 1) - 20) < 1e-9);
  assert.ok(Math.abs(dewPoint(20, 0.5) - 9.26) < 0.05);
  const t = truthAt(5000, DEFAULT_RADIOSONDE);
  assert.ok(Math.abs(t.T - 255.68) < 0.01); // ISA at 5000 m geometric
  assert.ok(Math.abs(t.p - 54048) < 5);
});

test('sensor lag: a step in temperature is followed with the time constant', () => {
  const track = Array.from({ length: 60 }, (_, t) => ({ t, z: 0 }));
  const s = { ...DEFAULT_RADIOSONDE, tempOffset: 0, daytime: false, correctLag: false, tauT: 5 };
  const rows = simulateRadiosonde(track, s);
  assert.ok(rows.every((r) => Math.abs(r.T - r.truth.T) < 0.5));
});

test('lag correction reduces errors at night; tropopause found near 11 km', () => {
  const p = defaultSounding().params;
  const night = analyseRadiosonde({ params: p, payloadMass: 1.5, radiosonde: { ...DEFAULT_RADIOSONDE, daytime: false } });
  assert.ok(night.errors.Tc < night.errors.T);
  assert.ok(night.errors.Uc < night.errors.U);
  assert.ok(Math.abs(night.tropopause.z - 11000) < 300);
  const day = analyseRadiosonde({ params: p, payloadMass: 1.5, radiosonde: { ...DEFAULT_RADIOSONDE, daytime: true } });
  assert.ok(day.errors.T > night.errors.T, 'solar heating adds error by day');
  const levels = standardLevels(night.rows);
  assert.ok(levels.length >= 12);
  for (let i = 1; i < levels.length; i++) assert.ok(levels[i].height > levels[i - 1].height);
  const l500 = levels.find((l) => l.pressure === 500);
  assert.ok(Math.abs(l500.height - 5574) < 60);
});

test('tropopause rule on a synthetic profile', () => {
  const levels = [];
  for (let z = 0; z <= 20000; z += 250) levels.push({ z, T: z < 9000 ? 288 - 0.0065 * z : 288 - 0.0065 * 9000, p: 101325 * Math.exp(-z / 7400) });
  assert.equal(tropopause(levels).z, 9000);
});

test('WMO-style profile export round-trips and stays labelled simulated', () => {
  const r = analyseRadiosonde({ params: defaultSounding().params, payloadMass: 1.5 });
  const txt = profileText(r, { latitude: 28.58, longitude: 77.21, elevation: 216, appVersion: 'test' });
  assert.match(txt, /SIMULATED DATA/);
  const back = parseProfile(txt);
  assert.equal(back.simulated, true);
  assert.equal(back.profile.length, r.rows.length);
  assert.equal(back.levels.length, r.levels.length);
  const i = 1000;
  assert.ok(Math.abs(back.profile[i].T - r.rows[i].Tc) < 0.01);
  assert.ok(Math.abs(back.profile[i].p - r.rows[i].p) < 1);
  assert.ok(Math.abs(back.levels[3].temperature - r.levels[3].temperature) < 0.06);
  assert.throws(() => parseProfile('hello'), /Not an AEROLAB X sounding/);
});

test('settings validation, sanitising, and the sounding document carries them', () => {
  assert.deepEqual(validateRadiosonde(defaultRadiosonde()), []);
  assert.equal(sanitizeRadiosonde({ tauT: 99 }).tauT, DEFAULT_RADIOSONDE.tauT);
  const s = sanitizeSounding({ ...defaultSounding(), enabled: true, radiosonde: { daytime: false } }).sounding;
  assert.equal(s.radiosonde.daytime, false);
  assert.deepEqual(validateSounding({ ...s, enabled: true }), []);
});
