/**
 * Design evaluator (Build 11): the engineering chain as one pure function of a project
 * document, for sensitivity studies, design comparison and reports. It calls the same model
 * functions, with the same inputs, as the application's derived nodes (js/app.js).
 * See docs/engineering-models.md §27.
 *
 * Sensitivity (one factor at a time): each input x is set to x(1 ± δ) (or x ± a fixed step
 * when its baseline is zero) and the output y recomputed; the swing is y(+) − y(−) and the
 * normalised sensitivity (elasticity) is S = (Δy / y₀) / (2δ).
 */
import { evaluateRequirements } from './requirements.js';
import { computeGeometry } from './geometry.js';
import { analyseElectrical } from './electrical.js';
import { aerodynamicModel, analyseAerodynamics } from './aerodynamics.js';
import { analysePropulsion } from './propulsion.js';
import { analyseMassProperties } from './mass-properties.js';
import { analyseStructures } from './structures.js';
import { analysePayload } from './payload.js';
import { planMission } from './mission.js';
import { analyseLink } from './link.js';

/** Key results: derived id, label, display unit, and which direction is better. */
export const METRICS = Object.freeze([
  { id: 'pr-mass', label: 'Take-off mass', displayUnit: 'kg', better: 'lower' },
  { id: 'pr-endurance', label: 'Endurance', displayUnit: 'min', better: 'higher' },
  { id: 'pr-range', label: 'Range', displayUnit: 'km', better: 'higher' },
  { id: 'pr-h-tw', label: 'Hover thrust-to-weight', displayUnit: '1', better: 'higher' },
  { id: 'pr-h-throttle', label: 'Hover throttle', displayUnit: '%', better: 'lower' },
  { id: 'ae-vs', label: 'Stall speed', displayUnit: 'm/s', better: 'lower' },
  { id: 'ae-ldmax', label: 'Best lift-to-drag ratio', displayUnit: '1', better: 'higher' },
  { id: 'ae-sm', label: 'Static margin', displayUnit: '%', better: 'target' },
  { id: 'st-spar-ms', label: 'Spar margin of safety', displayUnit: '1', better: 'higher' },
  { id: 'st-arm-ms', label: 'Arm margin of safety', displayUnit: '1', better: 'higher' },
  { id: 'pl-gsd', label: 'Ground resolution (GSD)', displayUnit: 'cm', better: 'lower' },
  { id: 'ms-time', label: 'Mission time', displayUnit: 'min', better: 'lower' },
  { id: 'ms-energy', label: 'Mission energy', displayUnit: 'Wh', better: 'lower' },
  { id: 'ms-flights', label: 'Flights needed', displayUnit: '1', better: 'lower' },
  { id: 'lk-margin', label: 'Link margin', displayUnit: 'dB', better: 'higher' },
]);

/** Run the chain. Returns each part's result, the key metrics and all checks. */
export function evaluateDesign(doc) {
  const reqDoc = doc.requirements ?? {};
  const m = doc.modules ?? {};
  const requirements = evaluateRequirements(reqDoc);
  const geometry = computeGeometry(m.configuration, reqDoc);
  const electrical = analyseElectrical(m.components);
  const aeroModel = aerodynamicModel({ aerodynamics: m.aerodynamics, configuration: m.configuration, geometry, requirements: reqDoc });
  const propulsion = analysePropulsion({ propulsion: m.propulsion, geometry, requirements: reqDoc, components: m.components, electrical, aero: aeroModel });
  const massProperties = analyseMassProperties({ geometry, components: m.components, propulsion: m.propulsion, requirements: reqDoc, massProperties: m.massProperties, maxThrustPerRotor: propulsion?.hover?.maxThrust ?? null, balanceX: aeroModel ? -(aeroModel.stability.xNp - 0.1 * aeroModel.mac) : null });
  const aerodynamics = aeroModel ? analyseAerodynamics({ model: aeroModel, mass: propulsion?.mass?.total, requirements: reqDoc, cg: massProperties?.mass > 0 ? -massProperties.cg.x : null }) : null;
  const structures = analyseStructures({ structures: m.structures, geometry, configuration: m.configuration, propulsion, aerodynamics, soundingLoadFactor: null });
  const speed = m.mission?.settings?.speed ?? reqDoc.cruiseSpeed?.value ?? (geometry?.wing ? 15 : 8);
  const payload = m.payload ? analysePayload({ payload: m.payload, height: m.mission?.settings?.altitude ?? 100, speed, components: m.components }) : null;
  const mission = m.mission && geometry && propulsion?.mass ? planMission({ mission: { ...m.mission, settings: { ...m.mission.settings, speed } }, payloadResult: payload, geometry, propulsion, aero: aeroModel, mass: propulsion.mass.total, requirements: reqDoc }) : null;
  const link = m.link ? analyseLink({ link: m.link, components: m.components, missionPlan: mission, missionAltitude: m.mission?.settings?.altitude ?? 100 }) : null;
  const parts = { requirements, geometry, electrical, propulsion, massProperties, aerodynamics, structures, payload, mission, link };
  const derived = new Map();
  const checks = [];
  for (const part of Object.values(parts)) {
    if (!part) continue;
    for (const d of part.derived ?? []) if (!derived.has(d.id)) derived.set(d.id, d);
    for (const c of part.checks ?? []) checks.push(c);
  }
  const metrics = METRICS.map((mt) => {
    const d = derived.get(mt.id);
    return { ...mt, value: d && Number.isFinite(d.value) ? d.value : null, unit: d?.unit ?? null };
  });
  const counts = { error: 0, warning: 0, info: 0 };
  checks.forEach((c) => { counts[c.severity] = (counts[c.severity] ?? 0) + 1; });
  return { parts, metrics, derived, checks, counts };
}

export const metricValue = (result, id) => result.metrics.find((m) => m.id === id)?.value ?? null;

const battery = (doc) => doc.modules?.components?.items?.find((c) => c.type === 'battery');

/** Inputs varied in the sensitivity study. `step` is used when the baseline is zero. */
export const SENSITIVITY_INPUTS = Object.freeze([
  {
    id: 'battery', label: 'Battery size (capacity and mass)',
    get: (d) => battery(d)?.specs?.capacity ?? null,
    set: (d, f) => { const b = battery(d); b.specs.capacity *= f; b.specs.mass *= f; },
  },
  { id: 'payload', label: 'Payload mass', get: (d) => d.requirements?.payloadMass?.value ?? null, set: (d, f, step) => { d.requirements.payloadMass.value = step ?? d.requirements.payloadMass.value * f; }, step: 0.1 },
  { id: 'speed', label: 'Cruise and survey speed', get: (d) => d.requirements?.cruiseSpeed?.value ?? null, set: (d, f) => { d.requirements.cruiseSpeed.value *= f; } },
  {
    id: 'prop', label: 'Propeller diameter',
    get: (d) => d.modules?.propulsion?.propeller?.specs?.diameter ?? null,
    set: (d, f) => { d.modules.propulsion.propeller.specs.diameter *= f; if (d.modules.configuration?.params?.propDiameter) d.modules.configuration.params.propDiameter *= f; },
  },
  { id: 'kv', label: 'Motor speed constant (K_v)', get: (d) => d.modules?.propulsion?.motor?.specs?.kv ?? null, set: (d, f) => { d.modules.propulsion.motor.specs.kv *= f; } },
  { id: 'span', label: 'Wing span', get: (d) => d.modules?.configuration?.params?.span ?? null, set: (d, f) => { d.modules.configuration.params.span *= f; } },
  { id: 'altitude', label: 'Mission height', get: (d) => d.modules?.mission?.settings?.altitude ?? null, set: (d, f) => { d.modules.mission.settings.altitude *= f; } },
  { id: 'wind', label: 'Wind speed (± 2 m/s when calm)', get: (d) => d.modules?.mission?.settings?.windSpeed ?? null, set: (d, f, step) => { d.modules.mission.settings.windSpeed = step ?? d.modules.mission.settings.windSpeed * f; }, step: 2 },
  { id: 'site', label: 'Operating altitude (± 500 m at sea level)', get: (d) => d.requirements?.operatingAltitude?.value ?? null, set: (d, f, step) => { d.requirements.operatingAltitude.value = step ?? d.requirements.operatingAltitude.value * f; }, step: 500 },
]);

/** One-factor-at-a-time sensitivity of output `metricId` to every applicable input. */
export function sensitivity(doc, metricId, { delta = 0.1 } = {}) {
  const base = evaluateDesign(doc);
  const y0 = metricValue(base, metricId);
  if (y0 === null) return { metricId, base: null, rows: [] };
  const rows = [];
  for (const input of SENSITIVITY_INPUTS) {
    const x0 = input.get(doc);
    if (x0 === null || x0 === undefined) continue;
    const zero = x0 === 0;
    if (zero && !input.step) continue;
    const run = (sign) => {
      const d = structuredClone(doc);
      if (zero) input.set(d, 1, sign * input.step);
      else input.set(d, 1 + sign * delta);
      try { return metricValue(evaluateDesign(d), metricId); } catch { return null; }
    };
    const lo = run(-1);
    const hi = run(1);
    if (lo === null || hi === null) continue;
    rows.push({ id: input.id, label: input.label, x0, low: lo, high: hi, swing: hi - lo, elasticity: zero || y0 === 0 ? null : (hi - lo) / y0 / (2 * delta), absolute: zero ? input.step : null });
  }
  rows.sort((a, b) => Math.abs(b.swing) - Math.abs(a.swing));
  return { metricId, base: y0, delta, rows };
}

/** Compare key metrics of two designs. */
export function compareDesigns(docA, docB) {
  const a = evaluateDesign(docA);
  const b = evaluateDesign(docB);
  return {
    a, b,
    rows: METRICS.map((m) => {
      const va = metricValue(a, m.id), vb = metricValue(b, m.id);
      let winner = null;
      if (va !== null && vb !== null && va !== vb && m.better !== 'target') winner = (m.better === 'higher') === (vb > va) ? 'b' : 'a';
      return { ...m, unit: a.metrics.find((x) => x.id === m.id)?.unit ?? b.metrics.find((x) => x.id === m.id)?.unit, a: va, b: vb, winner };
    }).filter((r) => r.a !== null || r.b !== null),
    counts: { a: a.counts, b: b.counts },
  };
}
