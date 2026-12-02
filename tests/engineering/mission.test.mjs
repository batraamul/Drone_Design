/**
 * Mission Planner (Build 7): local frame, polygon area, survey lines, wind triangle,
 * forward-flight induced velocity, energy plan, exports, validation.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localFrame, polygonArea, surveyLines, windTriangle, windVector, inducedVelocity, missionPolygon, defaultMission, planMission, qgcPlan, missionKml, parseArea, validateMission, sanitizeMission, longestEdgeHeading } from '../../js/engineering/mission.js';
import { templateProject } from '../../js/engineering/templates.js';
import { createProject } from '../../js/project-schema.js';
import { computeGeometry } from '../../js/engineering/geometry.js';
import { analyseElectrical } from '../../js/engineering/electrical.js';
import { analysePropulsion } from '../../js/engineering/propulsion.js';
import { aerodynamicModel } from '../../js/engineering/aerodynamics.js';
import { analysePayload } from '../../js/engineering/payload.js';

const close = (a, e, tol = 1e-9) => assert.ok(Math.abs(a - e) <= tol * Math.max(1, Math.abs(e)), `expected ${e}, got ${a}`);
const DEG = Math.PI / 180;

test('local frame round-trips and has the right scale', () => {
  const f = localFrame(28.58, 77.21);
  const p = f.toXY({ lat: 28.59, lon: 77.22 });
  close(p.y, 0.01 * DEG * 6371008.8);
  close(p.x, 0.01 * DEG * 6371008.8 * Math.cos(28.58 * DEG));
  const back = f.toLL(p);
  close(back.lat, 28.59);
  close(back.lon, 77.22);
});

test('rectangle area and lawn-mower lines', () => {
  const m = defaultMission();
  const poly = missionPolygon(m);
  close(polygonArea(poly.local), 300 * 400, 1e-9);
  const lines = surveyLines(poly.local, 50, 0);
  assert.equal(lines.length, 6); // 300 m across / 50 m
  lines.forEach((l) => close(Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y), 400, 1e-9));
  assert.ok(lines[0].b.y > lines[0].a.y && lines[1].b.y < lines[1].a.y, 'alternating direction');
  close(Math.abs(longestEdgeHeading(poly.local) % Math.PI), 0, 1e-9);
  const rotated = surveyLines(poly.local, 50, Math.PI / 2);
  assert.equal(rotated.length, 8); // 400 m / 50 m
});

test('wind triangle: headwind, tailwind, crosswind and the impossible case', () => {
  const fromNorth = windVector(5, 0); // blowing towards south
  close(windTriangle(0, fromNorth, { airspeed: 15 }).groundSpeed, 10);
  close(windTriangle(Math.PI, fromNorth, { airspeed: 15 }).groundSpeed, 20);
  close(windTriangle(Math.PI / 2, fromNorth, { airspeed: 13 }).groundSpeed, 12);
  assert.equal(windTriangle(Math.PI / 2, windVector(20, 0), { airspeed: 15 }), null);
  close(windTriangle(0, fromNorth, { groundSpeed: 10 }).airspeed, 15);
});

test('Glauert induced velocity: hover limit and decrease with speed', () => {
  const T = 20;
  const vh = Math.sqrt(T / (2 * 1.225 * 0.2));
  close(inducedVelocity(T, 1.225, 0.2, 0), vh, 1e-6);
  const v10 = inducedVelocity(T, 1.225, 0.2, 10);
  close(v10, T / (2 * 1.225 * 0.2) / Math.sqrt(100 + v10 * v10), 1e-6);
  assert.ok(v10 < 0.7 * vh && v10 > 0);
});

function build(id, mutate = () => {}) {
  const init = templateProject(id);
  const doc = createProject(init);
  doc.modules = { ...doc.modules, ...init.modules };
  mutate(doc);
  const req = doc.requirements;
  const geo = computeGeometry(doc.modules.configuration, req);
  const aero = aerodynamicModel({ aerodynamics: doc.modules.aerodynamics, configuration: doc.modules.configuration, geometry: geo, requirements: req });
  const pr = analysePropulsion({ propulsion: doc.modules.propulsion, geometry: geo, requirements: req, components: doc.modules.components, electrical: analyseElectrical(doc.modules.components), aero });
  const speed = doc.modules.mission.settings.speed ?? req.cruiseSpeed?.value ?? (geo.wing ? 15 : 8);
  const pl = analysePayload({ payload: doc.modules.payload, height: doc.modules.mission.settings.altitude, speed, components: doc.modules.components });
  const plan = planMission({ mission: { ...doc.modules.mission, settings: { ...doc.modules.mission.settings, speed } }, payloadResult: pl, geometry: geo, propulsion: pr, aero, mass: pr.mass.total, requirements: req });
  return { doc, pr, pl, plan };
}

test('survey quadcopter: plan from the camera, energy within one battery, multirotor power bucket', () => {
  const { plan, pl } = build('survey-quad');
  assert.equal(plan.status, 'ok');
  close(plan.spacing, pl.geometry.lineSpacing);
  assert.equal(plan.flights, 1);
  close(plan.energy, Object.values(plan.phases).reduce((a, p) => a + p.energy, 0));
  assert.ok(plan.model.power(6) < plan.model.power(0), 'forward flight first needs less power than hover');
  assert.ok(plan.model.power(25) > plan.model.power(10));
  assert.ok(plan.photos > 0);
});

test('fixed wing: headwind lines are slower, and too much wind is reported', () => {
  const calm = build('mapping-wing').plan;
  const windy = build('mapping-wing', (d) => { d.modules.mission.settings.windSpeed = 5; }).plan;
  assert.ok(windy.time > calm.time, 'wind costs time on a closed pattern');
  const gale = build('mapping-wing', (d) => { d.modules.mission.settings.windSpeed = 20; }).plan;
  assert.equal(gale.status, 'wind');
  assert.ok(gale.checks.some((c) => c.id === 'MS-WIND-001'));
});

test('micro quadcopter cannot finish the default survey on one battery', () => {
  const { plan } = build('micro-quad');
  assert.ok(plan.flights > 1);
  assert.ok(plan.checks.some((c) => c.id === 'MS-ENERGY-001'));
});

test('exports: QGroundControl plan structure and KML', () => {
  const { plan, pl, doc } = build('survey-quad');
  const q = qgcPlan(plan, { autopilot: 'px4', triggerDistance: pl.geometry.photoSpacing, altitude: doc.modules.mission.settings.altitude });
  assert.equal(q.fileType, 'Plan');
  assert.equal(q.mission.firmwareType, 12);
  assert.equal(q.mission.vehicleType, 2);
  const cmds = q.mission.items.map((i) => i.command);
  assert.equal(cmds[0], 22);
  assert.equal(cmds.at(-1), 20);
  assert.equal(cmds.filter((c) => c === 16).length, 2 * plan.lines.length);
  assert.equal(cmds.filter((c) => c === 206).length, 2 * plan.lines.length);
  q.mission.items.forEach((it, i) => assert.equal(it.doJumpId, i + 1));
  assert.equal(q.geoFence.polygons[0].polygon.length, 4);
  JSON.parse(JSON.stringify(q));
  const k = missionKml(plan, { name: 'A <b>', altitude: 100 });
  assert.match(k, /<kml xmlns/);
  assert.match(k, /relativeToGround/);
  assert.doesNotMatch(k, /<b>/);
  const vtol = build('quadplane').plan;
  const qv = qgcPlan(vtol, { altitude: 100 });
  assert.equal(qv.mission.vehicleType, 22);
  assert.equal(qv.mission.items[0].command, 84);
});

test('area parsing, validation and sanitising', () => {
  assert.equal(parseArea('28.58, 77.21\n28.59, 77.21\n28.59, 77.22').length, 3);
  assert.equal(parseArea('<coordinates>77.21,28.58,0 77.21,28.59,0 77.22,28.59,0 77.21,28.58,0</coordinates>').length, 3);
  assert.equal(parseArea('1, 2\n3, 4'), null);
  assert.deepEqual(validateMission(defaultMission()), []);
  assert.ok(validateMission({ ...defaultMission(), autopilot: 'x' }).length);
  const s = sanitizeMission({ area: { mode: 'polygon', points: [{ lat: 1, lon: 2 }] }, settings: { altitude: 50, speed: null, windSpeed: 99 } });
  assert.equal(s.area.mode, 'rectangle');
  assert.equal(s.settings.altitude, 50);
  assert.equal(s.settings.windSpeed, 0);
  assert.deepEqual(validateMission(s), []);
});
