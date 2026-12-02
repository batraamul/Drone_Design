/**
 * Build 14: qualification matrix, reliability/FMECA summary, traceability, baselines, data.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  QUAL_TESTS, STANDARDS, EXCLUDED_METHODS, CHECKLISTS, designFacts, qualificationMatrix, matrixCsv, severityCategory, reliabilitySummary,
  traceability, partsDiff, requirementsDiff, defaultAssurance, sanitizeAssurance, validateAssurance,
} from '../../js/engineering/assurance.js';
import { evaluateDesign, metricValue } from '../../js/engineering/evaluate.js';
import { seedRows } from '../../js/engineering/safety.js';
import { templateProject } from '../../js/engineering/templates.js';
import { createProject, migrateProject, validateProject } from '../../js/project-schema.js';

const mk = (id) => { const init = templateProject(id); const d = createProject(init); d.modules = { ...d.modules, ...init.modules }; return d; };

test('every test cites a known standard; weapon-related methods are not offered', () => {
  const ids = new Set();
  for (const t of QUAL_TESTS) {
    assert.ok(STANDARDS[t.std], t.id);
    assert.ok(!ids.has(t.id), `duplicate ${t.id}`); ids.add(t.id);
    assert.doesNotMatch(`${t.ref} ${t.title}`, /gunfire|ballistic|weapon|munition/i);
  }
  assert.ok(!QUAL_TESTS.some((t) => /^Method 5(19|22)/.test(t.ref)));
  assert.equal(EXCLUDED_METHODS.length, 2);
  for (const s of Object.values(STANDARDS)) assert.match(s.source.url, /^https:\/\//);
  for (const cl of CHECKLISTS) for (const it of cl.items) assert.ok(it.source?.url || it.internal, it.id);
});

test('applicability follows the environment profile and the sounding mission', () => {
  const d = mk('survey-quad');
  const dry = qualificationMatrix(d, { profile: { minTemp: 10, maxTemp: 30, rain: false, saltFog: false, dust: false, icing: false, solar: false, lightning: false } });
  const row = (m, id) => m.rows.find((r) => r.id === id);
  assert.equal(row(dry, '810-506').applicable, 'no');
  assert.equal(row(dry, '810-509').applicable, 'no');
  assert.equal(row(dry, '810-514').applicable, 'yes');
  assert.equal(row(dry, '810-506').status, 'waived');
  const wet = qualificationMatrix(d, { profile: { ...defaultAssurance().profile, saltFog: true } });
  assert.equal(row(wet, '810-509').applicable, 'yes');
  assert.equal(row(wet, '160-14').applicable, 'yes');
  // Sounding mission: stratospheric cold, icing and combined environments
  d.modules.sounding = { ...d.modules.sounding, enabled: true };
  const f = designFacts(d, defaultAssurance().profile);
  assert.ok(f.minTemp <= -70 && f.ceiling >= 30000);
  const s = qualificationMatrix(d, defaultAssurance());
  for (const id of ['810-502', '810-503', '810-520', '810-521', '160-24']) assert.equal(row(s, id).applicable, 'yes', id);
  assert.equal(s.summary.yes + s.summary.consider + s.summary.no, QUAL_TESTS.length);
  const csv = matrixCsv(s);
  assert.equal(csv.split('\n').length, QUAL_TESTS.length + 1);
  assert.match(csv, /MIL-STD-461H/);
});

test('user status overrides the default, and the summary counts it', () => {
  const d = mk('survey-quad');
  const m = qualificationMatrix(d, { ...defaultAssurance(), tests: { '810-514': { status: 'passed', note: 'Lab report 12' } } });
  assert.equal(m.rows.find((r) => r.id === '810-514').note, 'Lab report 12');
  assert.equal(m.summary.passed, 1);
});

test('severity categories (MIL-STD-1629A style)', () => {
  assert.deepEqual([10, 9, 8, 7, 6, 4, 3, 1].map((s) => severityCategory(s).id), ['I', 'I', 'II', 'II', 'III', 'III', 'IV', 'IV']);
});

test('reliability: k-out-of-N motors, loss counts category I modes, target comparison', () => {
  const d = mk('survey-quad');
  const rows = seedRows({ components: d.modules.components, rotors: 6, motorTolerant: true, checks: [] });
  const r6 = reliabilitySummary({ rows, hours: 0.5, environment: 'au', rotors: 6, target: 1e-3 });
  assert.equal(r6.motorK, 5);
  assert.ok(r6.reliability > 0.9 && r6.reliability < 1);
  assert.ok(r6.lossPerFlight > 0 && r6.lossPerFlight <= 1 - r6.reliability + 1e-12);
  assert.equal(r6.meetsTarget, r6.lossPerFlight <= 1e-3);
  const cm = r6.byCategory.reduce((s, c) => s + c.cm, 0);
  assert.ok(Math.abs(cm - r6.modes.reduce((s, m) => s + m.cm, 0)) < 1e-9);
  // Longer flight, harsher environment: less reliable
  const r2 = reliabilitySummary({ rows, hours: 1, environment: 'harsh', rotors: 6, target: 1e-3 });
  assert.ok(r2.reliability < r6.reliability && r2.lossPerFlight > r6.lossPerFlight);
  assert.equal(reliabilitySummary({ rows: [], hours: 1, environment: 'au', rotors: 4 }), null);
});

test('traceability compares targets with design values', () => {
  const d = mk('survey-quad');
  const ev = evaluateDesign(d);
  const mass = metricValue(ev, 'pr-mass');
  d.requirements.maxTakeoffMass = { ...d.requirements.maxTakeoffMass, value: mass * 1.2 };
  d.requirements.endurance = { ...d.requirements.endurance, value: metricValue(ev, 'pr-endurance') * 2 };
  const t = traceability(d, ev, defaultAssurance(), 0);
  const row = (k) => t.rows.find((r) => r.key === k);
  assert.equal(row('maxTakeoffMass').status, 'met');
  assert.equal(row('endurance').status, 'not-met');
  const v = traceability(d, ev, { ...defaultAssurance(), verification: { endurance: { method: 'test', note: 'Flight 7', verified: true } } }, 0);
  assert.equal(v.rows.find((r) => r.key === 'endurance').status, 'verified');
  d.requirements.maxWindSpeed = { ...d.requirements.maxWindSpeed, value: 10 };
  assert.equal(traceability(d, ev, defaultAssurance(), 3).rows.find((r) => r.key === 'maxWindSpeed').status, 'evidence');
});

test('baseline differences: parts and requirements', () => {
  const a = mk('survey-quad');
  const b = structuredClone(a);
  b.modules.components.items = b.modules.components.items.slice(1);
  b.modules.components.items.push({ id: 'x1', type: 'sensor', name: 'Example lidar', specs: {} });
  b.requirements.range = { ...b.requirements.range, value: 12345 };
  const pd = partsDiff(a.modules.components.items, b.modules.components.items);
  assert.equal(pd.removed.length, 1);
  assert.equal(pd.added[0].name, 'Example lidar');
  assert.deepEqual(requirementsDiff(a, b).map((r) => r.key), ['range']);
});

test('data: sanitise, validate and migrate 13 → 14', () => {
  const bad = sanitizeAssurance({ profile: { minTemp: 50, maxTemp: 20, rain: 'yes' }, tests: { nope: { status: 'passed' }, '810-514': { status: 'weird', note: 'x'.repeat(999) } }, checklists: { 'link-sign': 'done', zz: 'done' }, baselines: [{ versionId: 'v1', number: 3 }, { bad: 1 }], reliability: { hours: -1, target: 5 } });
  assert.ok(bad.profile.minTemp <= bad.profile.maxTemp);
  assert.equal(bad.profile.rain, true);
  assert.deepEqual(Object.keys(bad.tests), ['810-514']);
  assert.equal(bad.tests['810-514'].status, 'planned');
  assert.equal(bad.tests['810-514'].note.length, 300);
  assert.deepEqual(bad.checklists, { 'link-sign': 'done' });
  assert.equal(bad.baselines.length, 1);
  assert.equal(bad.reliability.target, 1e-3);
  assert.deepEqual(validateAssurance(bad), []);
  const d = mk('survey-quad');
  const old = structuredClone(d); old.schemaVersion = 13; delete old.modules.assurance;
  const res = migrateProject(old);
  assert.ok(res.doc.modules.assurance);
  assert.deepEqual(validateProject(res.doc), []);
});

test('motor redundancy lowers the loss probability; fault tree lists the gate', async () => {
  const { faultTreeText, APPLICATION_PROFILES } = await import('../../js/engineering/assurance.js');
  const d = mk('heavy-hexa');
  // Motor modes scored catastrophic (as for a non-tolerant layout), then credited with 5-of-6 redundancy
  const rows = seedRows({ components: d.modules.components, rotors: 6, motorTolerant: false, checks: [] });
  const red = reliabilitySummary({ rows, hours: 0.5, environment: 'au', rotors: 6, target: 1e-3 });
  const quad = reliabilitySummary({ rows, hours: 0.5, environment: 'au', rotors: 4, target: 1e-3 });
  assert.equal(red.motorModes.length, 1);
  assert.ok(red.motorGroupLoss > 0 && red.motorGroupLoss < 1e-6);
  assert.ok(red.lossPerFlight < quad.lossPerFlight);
  const ft = faultTreeText(red, { name: 'Hexa', hours: 0.5 });
  assert.match(ft, /^# AEROLAB X fault tree/);
  assert.match(ft, /TOP {2}Loss of aircraft/);
  assert.match(ft, /5-out-of-6 motors/);
  assert.equal(faultTreeText(null), '');
  for (const ap of APPLICATION_PROFILES) assert.deepEqual(sanitizeAssurance({ profile: ap.profile }).profile, ap.profile);
});
