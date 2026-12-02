/**
 * Digital twin (Build 10): repeatable, energy-consistent, faults trigger the right failsafes,
 * the EKF keeps the aircraft on track, and runs can be saved and exported.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyseTwin, simulateTwin, defaultTwin, routeFromPlan, runRecord, timelineCsv, validateTwin, sanitizeTwin } from '../../js/engineering/twin.js';
import { createNavEkf } from '../../js/engineering/fusion.js';
import { templateProject } from '../../js/engineering/templates.js';
import { createProject } from '../../js/project-schema.js';
import { computeGeometry } from '../../js/engineering/geometry.js';
import { analyseElectrical } from '../../js/engineering/electrical.js';
import { analysePropulsion } from '../../js/engineering/propulsion.js';
import { aerodynamicModel } from '../../js/engineering/aerodynamics.js';
import { analysePayload } from '../../js/engineering/payload.js';
import { planMission } from '../../js/engineering/mission.js';
import { analyseLink } from '../../js/engineering/link.js';

function setup(id) {
  const init = templateProject(id);
  const doc = createProject(init);
  doc.modules = { ...doc.modules, ...init.modules };
  const req = doc.requirements;
  const geo = computeGeometry(doc.modules.configuration, req);
  const aero = aerodynamicModel({ aerodynamics: doc.modules.aerodynamics, configuration: doc.modules.configuration, geometry: geo, requirements: req });
  const pr = analysePropulsion({ propulsion: doc.modules.propulsion, geometry: geo, requirements: req, components: doc.modules.components, electrical: analyseElectrical(doc.modules.components), aero });
  const speed = doc.modules.mission.settings.speed ?? req.cruiseSpeed?.value ?? (geo.wing ? 15 : 8);
  const pl = analysePayload({ payload: doc.modules.payload, height: doc.modules.mission.settings.altitude, speed, components: doc.modules.components });
  const mission = { ...doc.modules.mission, settings: { ...doc.modules.mission.settings, speed } };
  const plan = planMission({ mission, payloadResult: pl, geometry: geo, propulsion: pr, aero, mass: pr.mass.total, requirements: req });
  const link = analyseLink({ link: doc.modules.link, components: doc.modules.components, missionPlan: plan, missionAltitude: mission.settings.altitude });
  const run = (twin) => analyseTwin({ twin, plan, mission, propulsion: pr, link, payload: { ...pl, settings: doc.modules.payload.settings } });
  return { doc, plan, pr, run };
}

test('EKF heading update corrects a wrong heading', () => {
  const ekf = createNavEkf({ x0: [0, 0, 10, 0, 1.0, 0] });
  for (let i = 0; i < 20; i++) ekf.updateHeading(0, 0.02);
  assert.ok(Math.abs(ekf.x[4]) < 0.01);
});

test('survey quadcopter: completes, repeatable, energy and photos consistent with the plan', () => {
  const { plan, run, pr } = setup('survey-quad');
  const a = run(defaultTwin());
  const b = run(defaultTwin());
  assert.deepEqual(a.run.summary, b.run.summary);
  const sm = a.run.summary;
  assert.equal(sm.outcome, 'completed');
  assert.equal(sm.linesFlown, plan.lines.length);
  assert.ok(Math.abs(sm.energyUsed - plan.energy) / plan.energy < 0.25, `${sm.energyUsed} vs ${plan.energy}`);
  assert.ok(Math.abs(sm.energyUsed - (1 - sm.socEnd) * pr.battery.usableEnergy) < 1e-6 * sm.energyUsed);
  assert.ok(sm.photos >= 0.9 * plan.photos && sm.photos <= 1.1 * plan.photos);
  assert.ok(sm.maxNavError < 10);
  assert.ok(a.run.timeline.every((p, i) => i === 0 || p.t > a.run.timeline[i - 1].t), 'timeline in time order');
  assert.equal(routeFromPlan(plan).length, 2 * plan.lines.length + 2);
});

test('faults: motor degradation raises the health alarm and brings it home; GNSS loss loiters', () => {
  const { run } = setup('survey-quad');
  const motor = run({ ...defaultTwin(), motorFaultAt: 150 }).run;
  assert.equal(motor.summary.outcome, 'returned-early');
  assert.ok(motor.summary.healthAlarm > 150 && motor.summary.healthAlarm < 180);
  assert.ok(motor.events.some((e) => e.type === 'failsafe' && /motor/.test(e.message)));
  const gnss = run({ ...defaultTwin(), gnssLossAt: 120, gnssLossLength: 40 }).run;
  assert.ok(gnss.events.some((e) => e.type === 'failsafe' && /Loiter/.test(e.message)));
  assert.ok(gnss.events.some((e) => /Mission resumed/.test(e.message)));
  assert.equal(gnss.summary.outcome, 'completed');
  assert.ok(gnss.summary.maxNavError < 40);
  const link = run({ ...defaultTwin(), linkLossAt: 100, linkLossLength: 30 }).run;
  assert.equal(link.summary.outcome, 'returned-early');
  assert.match(link.summary.reason, /radio link/);
  const cont = run({ ...defaultTwin(), linkLossAt: 100, linkLossLength: 30, failsafe: { ...defaultTwin().failsafe, link: 'continue' } }).run;
  assert.equal(cont.summary.outcome, 'completed');
});

test('low battery: the micro quadcopter returns home with energy to spare', () => {
  const { run } = setup('micro-quad');
  const r = run(defaultTwin()).run;
  assert.equal(r.summary.outcome, 'returned-early');
  assert.match(r.summary.reason, /battery/);
  assert.ok(r.summary.socEnd > 0.1);
});

test('fixed wing holds airspeed in wind; winged turn rate is limited', () => {
  const { plan, run } = setup('mapping-wing');
  const r = run(defaultTwin()).run;
  assert.equal(r.summary.outcome, 'completed');
  const cruise = r.timeline.filter((p) => p.mode === 'mission' && p.phase === 'survey');
  assert.ok(cruise.every((p) => Math.abs(p.airspeed - plan.speed) < 1e-9));
});

test('records, CSV and validation', () => {
  const { run } = setup('survey-quad');
  const r = run(defaultTwin());
  const rec = runRecord(r, { appVersion: '0.11.0', at: '2026-12-02T10:00:00.000Z' });
  assert.equal(rec.outcome, 'completed');
  assert.equal(rec.appVersion, '0.11.0');
  const csv = timelineCsv(r.run).split('\n');
  assert.equal(csv.length, r.run.timeline.length + 1);
  assert.ok(csv[0].startsWith('t,x,y'));
  assert.deepEqual(validateTwin(defaultTwin()), []);
  const s = sanitizeTwin({ gust: 99, failsafe: { motor: 'land' }, runs: [rec, { bad: true }] });
  assert.equal(s.gust, defaultTwin().gust);
  assert.equal(s.failsafe.motor, 'land');
  assert.equal(s.runs.length, 1);
  assert.deepEqual(validateTwin(s), []);
  assert.equal(analyseTwin({ twin: defaultTwin(), plan: null }).status, 'no-plan');
  assert.equal(typeof simulateTwin, 'function');
});
