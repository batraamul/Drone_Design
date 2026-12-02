/**
 * Build 11: design evaluator, sensitivity, comparison, FMEA/FMECA and the report.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateDesign, sensitivity, compareDesigns, metricValue, SENSITIVITY_INPUTS } from '../../js/engineering/evaluate.js';
import { seedRows, rpn, priority, riskMatrix, criticality, emptyRow, validateSafety, sanitizeSafety, defaultSafety } from '../../js/engineering/safety.js';
import { buildReport, formatValue } from '../../js/engineering/report.js';
import { templateProject } from '../../js/engineering/templates.js';
import { createProject, PROJECT_SCHEMA_VERSION } from '../../js/project-schema.js';
import { computeGeometry } from '../../js/engineering/geometry.js';
import { analyseElectrical } from '../../js/engineering/electrical.js';
import { analysePropulsion } from '../../js/engineering/propulsion.js';
import { aerodynamicModel } from '../../js/engineering/aerodynamics.js';

const mk = (id) => { const init = templateProject(id); const d = createProject(init); d.modules = { ...d.modules, ...init.modules }; return d; };

test('evaluator agrees with the individual models', () => {
  const d = mk('survey-quad');
  const ev = evaluateDesign(d);
  const geo = computeGeometry(d.modules.configuration, d.requirements);
  const aero = aerodynamicModel({ aerodynamics: d.modules.aerodynamics, configuration: d.modules.configuration, geometry: geo, requirements: d.requirements });
  const pr = analysePropulsion({ propulsion: d.modules.propulsion, geometry: geo, requirements: d.requirements, components: d.modules.components, electrical: analyseElectrical(d.modules.components), aero });
  assert.equal(metricValue(ev, 'pr-mass'), pr.mass.total);
  assert.equal(metricValue(ev, 'pr-endurance'), pr.endurance.time);
  assert.ok(metricValue(ev, 'ms-energy') > 0 && metricValue(ev, 'lk-margin') !== null);
  assert.equal(ev.counts.error, 0);
});

test('sensitivity: battery raises endurance, payload lowers it; elasticity as defined', () => {
  const d = mk('survey-quad');
  const s = sensitivity(d, 'pr-endurance', { delta: 0.1 });
  const bat = s.rows.find((r) => r.id === 'battery');
  const pay = s.rows.find((r) => r.id === 'payload');
  assert.ok(bat.high > s.base && bat.low < s.base);
  assert.ok(pay.high < pay.low);
  assert.ok(Math.abs(bat.elasticity - (bat.high - bat.low) / s.base / 0.2) < 1e-12);
  for (let i = 1; i < s.rows.length; i++) assert.ok(Math.abs(s.rows[i - 1].swing) >= Math.abs(s.rows[i].swing));
  // The study must not modify the document
  assert.equal(d.modules.components.items.find((c) => c.type === 'battery').specs.capacity, mk('survey-quad').modules.components.items.find((c) => c.type === 'battery').specs.capacity);
  assert.ok(SENSITIVITY_INPUTS.length >= 8);
});

test('comparison picks the better design per result', () => {
  const c = compareDesigns(mk('survey-quad'), mk('mapping-wing'));
  const end = c.rows.find((r) => r.id === 'pr-endurance');
  assert.equal(end.winner, 'b');
  const mass = c.rows.find((r) => r.id === 'pr-mass');
  assert.equal(mass.winner, mass.a < mass.b ? 'a' : 'b');
});

test('FMEA seeding, RPN, priority and risk matrix', () => {
  const d = mk('survey-quad');
  const rows = seedRows({ components: d.modules.components, rotors: 4, checks: [] });
  assert.equal(rows.length, d.modules.components.items.length + 4);
  rows.forEach((r) => assert.equal(rpn(r), r.severity * r.occurrence * r.detection));
  assert.equal(priority({ severity: 9, occurrence: 3, detection: 1 }), 'high');
  assert.equal(priority({ severity: 5, occurrence: 5, detection: 5 }), 'medium');
  assert.equal(priority({ severity: 2, occurrence: 2, detection: 2 }), 'low');
  const evid = seedRows({ components: d.modules.components, rotors: 4, checks: [{ id: 'LK-MARGIN-002', severity: 'warning', title: 'Thin' }] });
  const tel = evid.find((r) => r.itemType === 'telemetry');
  assert.equal(tel.occurrence, rows.find((r) => r.itemType === 'telemetry').occurrence + 2);
  assert.deepEqual(tel.evidence, ['LK-MARGIN-002']);
  const hex = seedRows({ components: d.modules.components, rotors: 6, motorTolerant: true });
  assert.equal(hex.find((r) => r.itemType === 'motor').severity, 7);
  const grid = riskMatrix(rows);
  assert.equal(grid.flat().reduce((a, b) => a + b, 0), rows.length);
});

test('FMECA and reliability: series system and k-out-of-N motors', () => {
  const rows = [{ ...emptyRow(), itemType: 'a', item: 'A', lambda: 100, quantity: 1 }, { ...emptyRow(), itemType: 'b', item: 'B', lambda: 50, quantity: 2 }];
  const c = criticality(rows, { hours: 10, environment: 'gf' });
  const lam = (100 + 2 * 50) / 1e6;
  assert.ok(Math.abs(c.reliability - Math.exp(-lam * 10)) < 1e-12);
  assert.ok(Math.abs(c.mtbf - 1 / lam) < 1e-6);
  const motors = [{ ...emptyRow(), itemType: 'motor', item: 'Motors', lambda: 1000, quantity: 6 }];
  const series = criticality(motors, { hours: 100, environment: 'gf' });
  const tolerant = criticality(motors, { hours: 100, environment: 'gf', motorK: 5, rotors: 6 });
  assert.ok(tolerant.reliability > series.reliability);
  const r1 = Math.exp(-1e-3 * 100);
  assert.ok(Math.abs(tolerant.reliability - (r1 ** 6 + 6 * r1 ** 5 * (1 - r1))) < 1e-12);
  assert.equal(c.modes[0].cm >= c.modes[1].cm, true);
});

test('safety validation and sanitising', () => {
  assert.deepEqual(validateSafety(defaultSafety()), []);
  const s = sanitizeSafety({ rows: [{ id: 'x', severity: 14, occurrence: 0, detection: 5.4, item: 'A', status: 'weird' }], environment: 'harsh' });
  assert.equal(s.rows[0].severity, 10);
  assert.equal(s.rows[0].occurrence, 1);
  assert.equal(s.rows[0].detection, 5);
  assert.equal(s.rows[0].status, 'open');
  assert.equal(s.environment, 'harsh');
  assert.deepEqual(validateSafety(s), []);
});

test('report: versioned, escaped, complete and script-free', () => {
  const d = mk('survey-quad');
  d.name = 'Test <b>&</b>';
  const ev = evaluateDesign(d);
  const rows = seedRows({ components: d.modules.components, rotors: 4 });
  const r = buildReport({ doc: d, evaluation: ev, safety: { rows }, sensitivity: sensitivity(d, 'pr-endurance'), twinRuns: [{ at: 'now', appVersion: '0.12.0', seed: 1, outcome: 'completed', duration: 600, energyUsed: 50000, photos: 90 }], stamp: { appVersion: '0.12.0', build: 11, schemaVersion: PROJECT_SCHEMA_VERSION, generatedAt: '2026-12-02T00:00:00Z' } });
  assert.match(r.html, /^<!DOCTYPE html>/);
  assert.doesNotMatch(r.html, /<script/i);
  assert.match(r.html, /Test &lt;b&gt;&amp;&lt;\/b&gt;/);
  assert.match(r.html, /AEROLAB X 0\.12\.0 \(Build 11/);
  assert.match(r.html, new RegExp(`schema v${PROJECT_SCHEMA_VERSION}`));
  for (const s of ['Design checks', 'Calculations', 'Sensitivity', 'FMEA', 'digital-twin runs', 'Limitations']) assert.ok(r.html.includes(s), s);
  assert.ok(r.markdown.startsWith('# Test'));
  assert.equal(formatValue(0.25, '1', '%'), '25 %');
  assert.equal(formatValue(3600, 's', 'min'), '60 min');
});
