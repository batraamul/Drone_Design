/**
 * Assurance planning (Build 14): qualification test matrices, reliability and FMECA summary,
 * requirements traceability, design baselines and research checklists.
 *
 * Scope: civilian and non-weapon roles only. Weapon-related test methods (for example
 * MIL-STD-810H Method 519 gunfire shock and Method 522 ballistic shock) are deliberately not
 * offered. Standards are cited by number, revision and clause so they can be consulted; their
 * text is not reproduced. The matrices are planning aids, not a qualification or certification.
 * See docs/engineering-models.md §30–31.
 */
import { metricValue } from './evaluate.js';
import { criticality } from './safety.js';

/** Standards cited, with the revision checked on 2026-12-02 and the source used to check it. */
export const STANDARDS = Object.freeze({
  '810': {
    id: '810', name: 'MIL-STD-810H', revision: 'MIL-STD-810H with Change Notice 1 (18 May 2022)',
    title: 'Environmental Engineering Considerations and Laboratory Tests',
    note: 'Method numbers are those of MIL-STD-810H. Tailoring is essential: the standard itself requires methods, procedures and levels to be selected for the life-cycle environment.',
    source: { title: 'MIL-STD-810 (revision history)', url: 'https://en.wikipedia.org/wiki/MIL-STD-810' },
  },
  '461': {
    id: '461', name: 'MIL-STD-461H', revision: 'MIL-STD-461H (17 April 2026), superseding MIL-STD-461G (11 December 2015)',
    title: 'Requirements for the Control of Electromagnetic Interference Characteristics of Subsystems and Equipment',
    note: 'MIL-STD-461H adds no new requirements to 461G; requirement designations are unchanged. Applicability by platform is set in the standard’s applicability table and the procurement document.',
    source: { title: 'MIL-STD-461H: A Review (In Compliance Magazine, June 2026)', url: 'https://incompliancemag.com/mil-std-461h-a-review/' },
  },
  '160': {
    id: '160', name: 'RTCA DO-160G', revision: 'RTCA DO-160G (8 December 2010) with Change 1 (16 December 2014); DO-160H in preparation',
    title: 'Environmental Conditions and Test Procedures for Airborne Equipment',
    note: 'The civil-aviation route (EUROCAE ED-14G). Categories are chosen per section for the installation.',
    source: { title: 'FAA AC 21-16G (RTCA/DO-160 versions D–G)', url: 'https://www.faa.gov/documentLibrary/media/Advisory_Circular/AC_21-16G.pdf' },
  },
});

/** Display order (numeric-looking keys would otherwise sort 160, 461, 810). */
export const STANDARD_ORDER = Object.freeze(['810', '461', '160']);

/** Operating-environment profile used to decide applicability (user-editable). */
export const DEFAULT_PROFILE = Object.freeze({ minTemp: -10, maxTemp: 45, rain: true, saltFog: false, dust: true, icing: false, solar: true, lightning: false });

export const PROFILE_FIELDS = Object.freeze([
  { key: 'minTemp', label: 'Lowest operating temperature', unit: '°C', min: -90, max: 30 },
  { key: 'maxTemp', label: 'Highest operating temperature', unit: '°C', min: 0, max: 85 },
]);
export const PROFILE_FLAGS = Object.freeze([
  { key: 'rain', label: 'Operates or is stored in rain' },
  { key: 'saltFog', label: 'Coastal or marine operation (salt fog)' },
  { key: 'dust', label: 'Sand or dust (unprepared sites)' },
  { key: 'icing', label: 'Icing or freezing rain possible' },
  { key: 'solar', label: 'Long exposure to direct sun' },
  { key: 'lightning', label: 'Operation near thunderstorms is required' },
]);

/**
 * Design facts that drive applicability.
 * @param {object} doc project document
 * @param {object} [profile] operating-environment profile
 */
export function designFacts(doc, profile = DEFAULT_PROFILE) {
  const m = doc?.modules ?? {};
  const sounding = Boolean(m.sounding?.enabled);
  const reqAlt = doc?.requirements?.operatingAltitude?.value ?? null;
  const missionAlt = m.mission?.settings?.altitude ?? 0;
  const ceiling = sounding ? Math.max(30000, m.sounding?.params?.burstAltitude ?? 0) : Math.max(reqAlt ?? 0, 0) + Math.max(missionAlt, 0);
  const items = m.components?.items ?? [];
  const has = (re) => items.some((c) => re.test(`${c.type} ${c.name ?? ''}`));
  const transmitter = Boolean(m.link) || has(/radio|telemetry|transmit|video|rc-receiver/i);
  const gnss = true; // every navigation chain in the app relies on GNSS
  const p = { ...DEFAULT_PROFILE, ...(profile ?? {}) };
  // A stratospheric ascent reaches about −70 °C regardless of the ground profile
  const minTemp = sounding ? Math.min(p.minTemp, -70) : p.minTemp;
  return { ...p, minTemp, ceiling, sounding, transmitter, gnss };
}

const yes = (reason) => ({ applicable: 'yes', reason });
const consider = (reason) => ({ applicable: 'consider', reason });
const no = (reason) => ({ applicable: 'no', reason });

/**
 * Qualification tests. `rule(f)` returns applicability for the design facts f.
 * Method and section numbers are as cited in STANDARDS; check the current document before use.
 */
export const QUAL_TESTS = Object.freeze([
  // ---- MIL-STD-810H (environmental)
  { id: '810-500', std: '810', ref: 'Method 500.6', title: 'Low pressure (altitude)', purpose: 'Operation at altitude, air transport, outgassing and heat dissipation at low density.', rule: (f) => (f.ceiling > 4500 ? yes(`Ceiling about ${Math.round(f.ceiling / 100) / 10} km.`) : consider('Air transport of the aircraft; operating ceiling is modest.')) },
  { id: '810-501', std: '810', ref: 'Method 501.7', title: 'High temperature', purpose: 'Storage and operation at high temperature; battery and electronics heating.', rule: (f) => (f.maxTemp >= 35 ? yes(`Highest operating temperature ${f.maxTemp} °C.`) : consider(`Highest operating temperature ${f.maxTemp} °C; storage in vehicles can be hotter.`)) },
  { id: '810-502', std: '810', ref: 'Method 502.7', title: 'Low temperature', purpose: 'Battery capacity, lubricants, cable and plastic brittleness, sensor drift in the cold.', rule: (f) => (f.minTemp <= 0 ? yes(`Lowest operating temperature ${f.minTemp} °C${f.sounding ? ' (stratospheric ascent)' : ''}.`) : consider(`Lowest operating temperature ${f.minTemp} °C.`)) },
  { id: '810-503', std: '810', ref: 'Method 503.7', title: 'Temperature shock', purpose: 'Sudden temperature change: carrying from a heated shelter outside, or a fast climb through the atmosphere.', rule: (f) => (f.sounding || f.maxTemp - f.minTemp >= 50 ? yes(f.sounding ? 'Balloon ascent passes from ground temperature to about −60 °C within an hour.' : `Temperature span ${f.maxTemp - f.minTemp} K.`) : consider('Moderate temperature span.')) },
  { id: '810-505', std: '810', ref: 'Method 505.7', title: 'Solar radiation (sunshine)', purpose: 'Heating of dark surfaces and degradation of plastics and composites in sunlight.', rule: (f) => (f.solar ? yes('Long exposure to direct sun.') : no('Not exposed for long periods.')) },
  { id: '810-506', std: '810', ref: 'Method 506.6', title: 'Rain', purpose: 'Water ingress through seals and connectors; wet propellers and motors.', rule: (f) => (f.rain ? yes('Operation or storage in rain.') : no('Dry operations only.')) },
  { id: '810-507', std: '810', ref: 'Method 507.6', title: 'Humidity', purpose: 'Condensation and corrosion on electronics during storage and diurnal cycles.', rule: (f) => (f.maxTemp >= 30 || f.rain ? yes('Warm or wet climate.') : consider('Temperate, dry climate.')) },
  { id: '810-509', std: '810', ref: 'Method 509.7', title: 'Salt fog', purpose: 'Corrosion of motors, bearings, connectors and fasteners near the sea.', rule: (f) => (f.saltFog ? yes('Coastal or marine operation.') : no('Inland operation.')) },
  { id: '810-510', std: '810', ref: 'Method 510.7', title: 'Sand and dust', purpose: 'Abrasion of bearings and propellers; dust ingress into electronics and cooling paths.', rule: (f) => (f.dust ? yes('Unprepared take-off sites.') : no('Clean sites only.')) },
  { id: '810-514', std: '810', ref: 'Method 514.8', title: 'Vibration', purpose: 'Propulsion-induced and transport vibration; IMU noise, fastener loosening, solder fatigue.', rule: () => yes('Every powered aircraft: motor and propeller excitation and ground transport.') },
  { id: '810-516', std: '810', ref: 'Method 516.8', title: 'Shock', purpose: 'Handling drops, hard landings, parachute or balloon-release snatch loads.', rule: (f) => yes(f.sounding ? 'Hard landings and the balloon-release snatch load.' : 'Handling drops and hard landings.') },
  { id: '810-520', std: '810', ref: 'Method 520.5', title: 'Combined temperature, humidity, vibration and altitude', purpose: 'Interaction of stresses that separate tests miss (for example cold, low pressure and vibration together).', rule: (f) => (f.sounding || f.ceiling > 6000 ? yes('Cold, low pressure and vibration occur together in flight.') : consider('Separate tests may be enough at low altitude.')) },
  { id: '810-521', std: '810', ref: 'Method 521.4', title: 'Icing / freezing rain', purpose: 'Ice on propellers, airframe and sensors; ice shedding.', rule: (f) => (f.icing || f.sounding ? yes(f.sounding ? 'Ascent passes through supercooled cloud.' : 'Icing possible in operation.') : no('No icing exposure declared.')) },
  // ---- MIL-STD-461H (electromagnetic interference), requirement designations as in 461G/461H
  { id: '461-CE102', std: '461', ref: 'CE102', title: 'Conducted emissions, power leads (10 kHz–10 MHz)', purpose: 'Noise from motor controllers and regulators fed back onto the power bus.', rule: () => yes('Brushless motor controllers switch high currents.') },
  { id: '461-CS101', std: '461', ref: 'CS101', title: 'Conducted susceptibility, power leads (30 Hz–150 kHz)', purpose: 'Avionics tolerance of ripple on the power bus.', rule: () => yes('Avionics share the propulsion battery.') },
  { id: '461-CS114', std: '461', ref: 'CS114', title: 'Conducted susceptibility, bulk cable injection', purpose: 'RF currents induced on cable bundles by nearby transmitters.', rule: () => yes('Cable bundles run close to the radios and motor wiring.') },
  { id: '461-CS116', std: '461', ref: 'CS116', title: 'Conducted susceptibility, damped sinusoidal transients', purpose: 'Switching transients on cables and power leads.', rule: () => yes('Motor and payload switching transients.') },
  { id: '461-CS117', std: '461', ref: 'CS117', title: 'Lightning induced transients, cables and power leads', purpose: 'Indirect lightning effects on wiring (aligned with DO-160 Section 22).', rule: (f) => (f.lightning ? yes('Operation near thunderstorms is required.') : consider('Usually limited applicability; set by the procurement.')) },
  { id: '461-CS118', std: '461', ref: 'CS118', title: 'Personnel borne electrostatic discharge', purpose: 'Discharges from people handling the aircraft and ground station.', rule: () => yes('Hand launch, battery changes and field handling.') },
  { id: '461-RE102', std: '461', ref: 'RE102', title: 'Radiated emissions, electric field', purpose: 'Interference from the aircraft into its own GNSS and radio receivers.', rule: (f) => yes(f.gnss ? 'Protects the GNSS and link receivers on board.' : 'Protects on-board receivers.') },
  { id: '461-RS103', std: '461', ref: 'RS103', title: 'Radiated susceptibility, electric field', purpose: 'Tolerance of strong fields from nearby transmitters and radars.', rule: () => yes('Operation near broadcast, communication and radar transmitters.') },
  { id: '461-CE106', std: '461', ref: 'CE106', title: 'Conducted emissions, antenna port', purpose: 'Spurious and harmonic output of the aircraft’s own transmitters.', rule: (f) => (f.transmitter ? yes('The design carries a radio link.') : no('No transmitter declared.')) },
  { id: '461-RE103', std: '461', ref: 'RE103', title: 'Radiated emissions, antenna spurious and harmonic outputs', purpose: 'Alternative to CE106 when the antenna is integral.', rule: (f) => (f.transmitter ? consider('Use when the antenna cannot be disconnected.') : no('No transmitter declared.')) },
  // ---- RTCA DO-160G (civil airborne equipment)
  { id: '160-4', std: '160', ref: 'Section 4', title: 'Temperature and altitude', purpose: 'Operating and ground-survival temperatures, altitude and decompression.', rule: (f) => yes(`Range ${f.minTemp} to ${f.maxTemp} °C, ceiling about ${Math.round(f.ceiling / 100) / 10} km.`) },
  { id: '160-5', std: '160', ref: 'Section 5', title: 'Temperature variation', purpose: 'Rate of temperature change in flight.', rule: (f) => (f.sounding ? yes('Fast temperature change during the ascent and glide.') : consider('Moderate climb rates.')) },
  { id: '160-6', std: '160', ref: 'Section 6', title: 'Humidity', purpose: 'Humid heat and condensation.', rule: (f) => (f.maxTemp >= 30 || f.rain ? yes('Warm or wet climate.') : consider('Temperate, dry climate.')) },
  { id: '160-7', std: '160', ref: 'Section 7', title: 'Operational shocks and crash safety', purpose: 'Landing shocks; equipment must not become a hazard in a crash.', rule: () => yes('Hard landings; batteries and payload must stay attached.') },
  { id: '160-8', std: '160', ref: 'Section 8', title: 'Vibration', purpose: 'Vibration curves for the installation zone and aircraft type.', rule: () => yes('Propulsion-induced vibration.') },
  { id: '160-10', std: '160', ref: 'Section 10', title: 'Waterproofness', purpose: 'Dripping, spraying and continuous stream of water.', rule: (f) => (f.rain ? yes('Operation in rain.') : no('Dry operations only.')) },
  { id: '160-12', std: '160', ref: 'Section 12', title: 'Sand and dust', purpose: 'Blowing sand and dust.', rule: (f) => (f.dust ? yes('Unprepared sites.') : no('Clean sites only.')) },
  { id: '160-14', std: '160', ref: 'Section 14', title: 'Salt fog', purpose: 'Salt atmosphere.', rule: (f) => (f.saltFog ? yes('Coastal or marine operation.') : no('Inland operation.')) },
  { id: '160-16', std: '160', ref: 'Section 16', title: 'Power input', purpose: 'Normal and abnormal supply voltage, interruptions and ripple.', rule: () => yes('Battery voltage sags under load and with state of charge.') },
  { id: '160-17', std: '160', ref: 'Section 17', title: 'Voltage spike', purpose: 'Spikes on power leads.', rule: () => yes('Motor regeneration and switching spikes.') },
  { id: '160-20', std: '160', ref: 'Section 20', title: 'Radio frequency susceptibility (radiated and conducted)', purpose: 'Tolerance of external RF fields (HIRF-related).', rule: () => yes('Operation near transmitters.') },
  { id: '160-21', std: '160', ref: 'Section 21', title: 'Emission of radio frequency energy', purpose: 'Limits on emissions that could disturb other receivers.', rule: () => yes('Protects GNSS and link receivers.') },
  { id: '160-22', std: '160', ref: 'Section 22', title: 'Lightning induced transient susceptibility', purpose: 'Indirect lightning effects on wiring.', rule: (f) => (f.lightning ? yes('Operation near thunderstorms is required.') : consider('Normally avoided by operating limits.')) },
  { id: '160-24', std: '160', ref: 'Section 24', title: 'Icing', purpose: 'Ice accretion on equipment.', rule: (f) => (f.icing || f.sounding ? yes('Icing exposure.') : no('No icing exposure declared.')) },
  { id: '160-25', std: '160', ref: 'Section 25', title: 'Electrostatic discharge', purpose: 'ESD from handling.', rule: () => yes('Field handling and battery changes.') },
]);

/** Weapon-related methods that are deliberately not offered. */
export const EXCLUDED_METHODS = Object.freeze(['MIL-STD-810H Method 519 (gunfire shock)', 'MIL-STD-810H Method 522 (ballistic shock)']);

export const TEST_STATUSES = Object.freeze([
  { value: 'planned', label: 'Planned' },
  { value: 'in-progress', label: 'In progress' },
  { value: 'passed', label: 'Passed' },
  { value: 'failed', label: 'Failed' },
  { value: 'waived', label: 'Not needed (justified)' },
]);

/**
 * Build the qualification matrix for a design.
 * @returns {{rows: Array, summary: {yes:number, consider:number, no:number, passed:number}}}
 */
export function qualificationMatrix(doc, assurance) {
  const facts = designFacts(doc, assurance?.profile);
  const state = assurance?.tests ?? {};
  const rows = QUAL_TESTS.map((t) => {
    const a = t.rule(facts);
    const s = state[t.id] ?? {};
    return { id: t.id, std: t.std, standard: STANDARDS[t.std].name, ref: t.ref, title: t.title, purpose: t.purpose, ...a, status: s.status ?? (a.applicable === 'no' ? 'waived' : 'planned'), note: s.note ?? '' };
  });
  const summary = { yes: 0, consider: 0, no: 0, passed: 0, failed: 0 };
  rows.forEach((r) => { summary[r.applicable] += 1; if (r.status === 'passed') summary.passed += 1; if (r.status === 'failed') summary.failed += 1; });
  return { facts, rows, summary };
}

/** Matrix as CSV (one row per test). */
export function matrixCsv(matrix) {
  const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const head = ['standard', 'reference', 'title', 'applicability', 'reason', 'status', 'note'];
  return [head.join(','), ...matrix.rows.map((r) => [r.standard, r.ref, r.title, r.applicable, r.reason, r.status, r.note].map(q).join(','))].join('\n');
}

// ---------------------------------------------------------------------------------------------
// Reliability and FMECA (after MIL-STD-1629A severity categories and MIL-HDBK-217F environments)

/** Severity category from the FMEA severity score (MIL-STD-1629A style I–IV). */
export function severityCategory(s) {
  if (s >= 9) return { id: 'I', label: 'I — Catastrophic' };
  if (s >= 7) return { id: 'II', label: 'II — Critical' };
  if (s >= 4) return { id: 'III', label: 'III — Marginal' };
  return { id: 'IV', label: 'IV — Minor' };
}

/**
 * Reliability summary for one flight.
 * @param {object} p
 * @param {Array} p.rows FMEA rows (modules.safety.rows)
 * @param {number} p.hours flight time in hours
 * @param {string} p.environment environment id (safety.ENVIRONMENTS)
 * @param {number} p.rotors lift rotors
 * @param {number} p.target acceptable probability of loss per flight
 */
export function reliabilitySummary({ rows, hours, environment, rotors, target }) {
  if (!rows?.length || !(hours > 0)) return null;
  const motorK = rotors >= 6 ? rotors - 1 : null;
  const c = criticality(rows, { hours, environment, motorK, rotors });
  // Loss of aircraft: modes of category I only, treated as independent. With a k-out-of-n motor
  // group, the motor modes count only through the probability that more than n − k motors fail.
  const isMotor = (m) => rows.find((r) => r.id === m.id)?.itemType === 'motor';
  const catI = c.modes.filter((m) => m.severity >= 9);
  const motorModes = motorK ? catI.filter(isMotor) : [];
  const single = catI.filter((m) => !motorModes.includes(m)).reduce((s, m) => s + m.cm, 0) / 1e6;
  let motorGroupLoss = 0;
  if (motorModes.length) {
    const q = 1 - Math.exp(-motorModes.reduce((s, m) => s + m.cm, 0) / 1e6 / rotors); // one motor, per flight
    let ok = 0;
    for (let j = motorK; j <= rotors; j++) ok += choose(rotors, j) * (1 - q) ** j * q ** (rotors - j);
    motorGroupLoss = 1 - ok;
  }
  const lossPerFlight = 1 - Math.exp(-single) * (1 - motorGroupLoss);
  const byCategory = ['I', 'II', 'III', 'IV'].map((id) => ({ id, modes: c.modes.filter((m) => severityCategory(m.severity).id === id).length, cm: c.modes.filter((m) => severityCategory(m.severity).id === id).reduce((s, m) => s + m.cm, 0) }));
  return { ...c, motorK, motorGroupLoss, motorModes: motorModes.map((m) => m.id), lossPerFlight, target, meetsTarget: target > 0 ? lossPerFlight <= target : null, byCategory };
}

function choose(n, k) { let c = 1; for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i; return c; }

// ---------------------------------------------------------------------------------------------
// Requirements traceability

export const VERIFICATION_METHODS = Object.freeze([
  { value: 'analysis', label: 'Analysis' },
  { value: 'simulation', label: 'Simulation' },
  { value: 'test', label: 'Test' },
  { value: 'inspection', label: 'Inspection' },
  { value: 'demonstration', label: 'Demonstration' },
]);

/** Requirement → design value → verification. `compare` returns true when met. */
export const TRACE = Object.freeze([
  { key: 'maxTakeoffMass', label: 'Maximum take-off mass', metric: 'pr-mass', compare: (v, t) => v <= t, relation: '≤', method: 'inspection', unit: 'kg', scale: 1 },
  { key: 'endurance', label: 'Endurance', metric: 'pr-endurance', compare: (v, t) => v >= t, relation: '≥', method: 'test', unit: 'min', scale: 1 / 60 },
  { key: 'range', label: 'Range', metric: 'pr-range', compare: (v, t) => v >= t, relation: '≥', method: 'demonstration', unit: 'km', scale: 1 / 1000 },
  { key: 'cruiseSpeed', label: 'Cruise speed (at least 1.3 × stall speed)', metric: 'ae-vs', compare: (v, t) => t >= 1.3 * v, relation: '', valuePrefix: 'stall ', naWhenMissing: true, method: 'analysis', unit: 'm/s', scale: 1 },
  { key: 'payloadMass', label: 'Payload mass carried', metric: null, method: 'inspection', unit: 'kg', scale: 1 },
  { key: 'operatingAltitude', label: 'Operating altitude', metric: null, method: 'analysis', unit: 'm', scale: 1 },
  { key: 'maxWindSpeed', label: 'Maximum operating wind', metric: null, method: 'simulation', unit: 'm/s', scale: 1 },
]);

/**
 * Traceability rows.
 * @param {object} doc project
 * @param {object} evaluation evaluateDesign(doc)
 * @param {object} assurance modules.assurance
 * @param {number} twinRuns number of saved digital-twin runs
 */
export function traceability(doc, evaluation, assurance, twinRuns = 0) {
  const ver = assurance?.verification ?? {};
  const rows = TRACE.map((t) => {
    const target = doc.requirements?.[t.key]?.value ?? null;
    const value = t.metric && evaluation ? metricValue(evaluation, t.metric) : null;
    const v = ver[t.key] ?? {};
    let status;
    if (target === null) status = 'no-target';
    else if (v.verified) status = 'verified';
    else if (t.metric && value === null) status = t.naWhenMissing ? 'na' : 'no-data';
    else if (t.metric) status = t.compare(value, target) ? 'met' : 'not-met';
    else status = t.key === 'maxWindSpeed' && twinRuns > 0 ? 'evidence' : 'open';
    return { key: t.key, label: t.label, target, value, relation: t.relation ?? '', valuePrefix: t.valuePrefix ?? '', unit: t.unit, scale: t.scale, method: v.method ?? t.method, note: v.note ?? '', verified: Boolean(v.verified), status };
  });
  // Design checks are derived requirements: each error is an open item
  const errors = (evaluation?.checks ?? []).filter((c) => c.severity === 'error').length;
  const counts = rows.reduce((a, r) => ({ ...a, [r.status]: (a[r.status] ?? 0) + 1 }), {});
  return { rows, counts, designErrors: errors };
}

export const TRACE_STATUS = Object.freeze({
  'no-target': { label: 'No target set', tone: 'neutral' },
  'no-data': { label: 'Not yet analysed', tone: 'neutral' },
  na: { label: 'Not applicable to this configuration', tone: 'neutral' },
  met: { label: 'Met by analysis', tone: 'success' },
  'not-met': { label: 'Not met', tone: 'danger' },
  verified: { label: 'Verified', tone: 'success' },
  evidence: { label: 'Simulation evidence', tone: 'info' },
  open: { label: 'Open', tone: 'warning' },
});

// ---------------------------------------------------------------------------------------------
// Baselines (configuration management)

/** Differences between two parts lists by name and type. */
export function partsDiff(itemsA = [], itemsB = []) {
  const key = (c) => `${c.type}|${c.name}`;
  const a = new Map(itemsA.map((c) => [key(c), c]));
  const b = new Map(itemsB.map((c) => [key(c), c]));
  const added = [...b.keys()].filter((k) => !a.has(k)).map((k) => b.get(k));
  const removed = [...a.keys()].filter((k) => !b.has(k)).map((k) => a.get(k));
  const changed = [...a.keys()].filter((k) => b.has(k) && JSON.stringify({ ...a.get(k), id: 0 }) !== JSON.stringify({ ...b.get(k), id: 0 })).map((k) => b.get(k));
  return { added, removed, changed };
}

/** Requirement values that differ between two documents. */
export function requirementsDiff(docA, docB) {
  return TRACE.map((t) => ({ key: t.key, label: t.label, a: docA.requirements?.[t.key]?.value ?? null, b: docB.requirements?.[t.key]?.value ?? null })).filter((r) => r.a !== r.b);
}

// ---------------------------------------------------------------------------------------------
// Research checklists (link security, GNSS-denied navigation) and scope of roles

const SRC = {
  mavlink: { title: 'MAVLink 2 message signing (mavlink.io)', url: 'https://mavlink.io/en/guide/message_signing.html' },
  px4sign: { title: 'PX4 MAVLink message signing', url: 'https://docs.px4.io/main/en/mavlink/message_signing' },
  easa: { title: 'EASA SIB 2022-02R4 (3 July 2026): GNSS outage and alterations', url: 'https://www.easa.europa.eu/en/domains/air-operations/global-navigation-satellite-system-outages-and-alterations' },
  rpnt: { title: 'Resilient PNT Conformance Framework v2.0 (DHS S&T / CISA, May 2022)', url: 'https://cisa.gov/resources-tools/resources/resilient-pnt-conformance-framework-version-20' },
  do326: { title: 'RTCA DO-326A Airworthiness Security Process Specification', url: 'https://www.rtca.org/' },
  remoteid: { title: 'ASTM F3411 Remote ID and tracking', url: 'https://www.astm.org/f3411-22a.html' },
};

export const CHECKLISTS = Object.freeze([
  {
    id: 'link', title: 'Command and telemetry link security', items: [
      { id: 'link-sign', text: 'Authenticate command and telemetry messages (for MAVLink 2, enable message signing with a 32-byte key per fleet or aircraft). Signing authenticates; it does not encrypt.', source: SRC.mavlink },
      { id: 'link-keys', text: 'Provision, store and rotate signing keys; reject unsigned messages on radio links (USB-only exceptions at most).', source: SRC.px4sign },
      { id: 'link-confid', text: 'Decide whether payload video or data needs confidentiality, and encrypt that link separately if so.', source: SRC.do326 },
      { id: 'link-lost', text: 'Define and test the lost-link behaviour (return, loiter or land) in the digital twin before flight.', source: null, internal: '#/simulator' },
      { id: 'link-spectrum', text: 'Confirm frequency band, power and licensing with the national spectrum authority; the Link Lab assumes legal settings.', source: null, internal: '#/link' },
      { id: 'link-rid', text: 'Broadcast Remote ID where the national rules require it.', source: SRC.remoteid },
      { id: 'link-process', text: 'Run a security risk assessment over the aircraft–ground-station interfaces (threats, assets, mitigations) and keep it with the design baseline.', source: SRC.do326 },
    ],
  },
  {
    id: 'gnss', title: 'GNSS-denied and degraded navigation', items: [
      { id: 'gnss-detect', text: 'Detect jamming and spoofing: monitor C/N₀ and AGC, and cross-check GNSS against inertial, barometric and airspeed data.', source: SRC.easa },
      { id: 'gnss-levels', text: 'Specify the resilience behaviours wanted (prevent, respond, recover) and verify each one.', source: SRC.rpnt },
      { id: 'gnss-fallback', text: 'Provide a fallback: dead reckoning with the EKF, optical flow or visual odometry near the ground, and a timed return or landing when drift exceeds a limit.', source: null, internal: '#/ai-lab' },
      { id: 'gnss-twin', text: 'Simulate GNSS loss in the digital twin and record the navigation error growth and the chosen fail-safe.', source: null, internal: '#/simulator' },
      { id: 'gnss-multi', text: 'Prefer multi-constellation, multi-frequency receivers; record the receiver and antenna in the parts list.', source: SRC.rpnt },
      { id: 'gnss-ops', text: 'Check published interference areas before operations and report events to the authority.', source: SRC.easa },
    ],
  },
]);

/** Non-weapon defence and public-service roles that the application supports, and what is out of scope. */
export const ROLES = Object.freeze({
  supported: [
    { role: 'Meteorological support (upper-air soundings, glide-sondes)', where: 'Sounding Lab' },
    { role: 'Mapping, survey and terrain data', where: 'Payload and Mission' },
    { role: 'Search and rescue, disaster assessment', where: 'Mission, Digital Twin' },
    { role: 'Logistics and medical resupply (light cargo)', where: 'Propulsion, Mission' },
    { role: 'Communications relay', where: 'Link Lab' },
    { role: 'Infrastructure and border-area inspection (imaging)', where: 'Payload, AI Lab' },
    { role: 'Training, test and evaluation', where: 'Digital Twin, Reports' },
  ],
  excluded: 'Weapon design or integration, targeting, weapon release, harmful payloads and any autonomy acting on physical controls are outside the application’s scope and are not supported.',
});

/**
 * Non-weapon application profiles: an operating environment and an operating altitude that are
 * applied to the design, so the whole model chain (air density, power, endurance) is re-sized.
 */
export const APPLICATION_PROFILES = Object.freeze([
  { id: 'high-cold', label: 'High-altitude, cold operations', detail: 'Mountain posts at about 4500 m with −30 °C batteries (Ladakh-class density altitude).', altitude: 4500, profile: { minTemp: -30, maxTemp: 25, rain: false, saltFog: false, dust: true, icing: true, solar: true, lightning: false } },
  { id: 'logistics', label: 'Logistics resupply', detail: 'Light cargo to forward posts in hot, dusty conditions.', altitude: 1500, profile: { minTemp: -5, maxTemp: 48, rain: true, saltFog: false, dust: true, icing: false, solar: true, lightning: false } },
  { id: 'coastal-sar', label: 'Coastal search and rescue', detail: 'Maritime search near the coast in rain and salt spray.', altitude: 50, profile: { minTemp: 0, maxTemp: 40, rain: true, saltFog: true, dust: false, icing: false, solar: true, lightning: false } },
  { id: 'disaster', label: 'Disaster relief and assessment', detail: 'Mapping and assessment after floods or earthquakes, often in the monsoon.', altitude: 300, profile: { minTemp: 5, maxTemp: 45, rain: true, saltFog: false, dust: true, icing: false, solar: true, lightning: true } },
  { id: 'met-support', label: 'Meteorological support', detail: 'Balloon glide-sondes and upper-air observation (enable the Sounding Lab mission).', altitude: 250, profile: { minTemp: -20, maxTemp: 45, rain: true, saltFog: false, dust: true, icing: true, solar: true, lightning: false } },
]);

/**
 * Fault tree for loss of the aircraft, as indented text: the top event is an OR of the
 * category I failure modes; a k-out-of-n motor group appears as one gate.
 */
export function faultTreeText(summary, { name = 'Design', hours } = {}) {
  if (!summary) return '';
  const p = (cm) => (1 - Math.exp(-cm / 1e6)).toExponential(2);
  const lines = [
    `# AEROLAB X fault tree — ${name}`,
    `# Flight time ${hours?.toFixed?.(2) ?? '?'} h; environment ${summary.environment.label} (×${summary.environment.factor}). Illustrative failure rates unless replaced.`,
    `TOP  Loss of aircraft in one flight   P ≈ ${summary.lossPerFlight.toExponential(2)}`,
    '  OR',
  ];
  const catI = summary.modes.filter((m) => m.severity >= 9);
  const grouped = new Set(summary.motorModes ?? []);
  for (const m of catI.filter((x) => !grouped.has(x.id))) lines.push(`    BASIC  ${m.item}: ${m.mode}   P ≈ ${p(m.cm)}`);
  if (grouped.size) {
    lines.push(`    GATE (${summary.motorK}-out-of-${summary.motorK + 1} motors must work): fails when two or more motors fail   P ≈ ${summary.motorGroupLoss.toExponential(2)}`);
    for (const m of catI.filter((x) => grouped.has(x.id))) lines.push(`      BASIC  ${m.item}: ${m.mode}   P ≈ ${p(m.cm)}`);
  }
  lines.push('# Category I modes are treated as independent; common-cause failures are not modelled.');
  return lines.join('\n');
}

export const CHECK_STATUSES = Object.freeze([
  { value: 'todo', label: 'To do' },
  { value: 'done', label: 'Done' },
  { value: 'na', label: 'Not applicable' },
]);

// ---------------------------------------------------------------------------------------------
// Data (modules.assurance)

export function defaultAssurance() {
  return { profile: { ...DEFAULT_PROFILE }, tests: {}, verification: {}, baselines: [], checklists: {}, reliability: { hours: null, target: 1e-3 } };
}

const TEST_IDS = new Set(QUAL_TESTS.map((t) => t.id));
const TRACE_KEYS = new Set(TRACE.map((t) => t.key));
const CHECK_IDS = new Set(CHECKLISTS.flatMap((c) => c.items.map((i) => i.id)));
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

export function sanitizeAssurance(input) {
  const out = defaultAssurance();
  if (!input || typeof input !== 'object') return out;
  const p = input.profile ?? {};
  for (const f of PROFILE_FIELDS) if (Number.isFinite(p[f.key])) out.profile[f.key] = Math.min(f.max, Math.max(f.min, p[f.key]));
  for (const f of PROFILE_FLAGS) if (typeof p[f.key] === 'boolean') out.profile[f.key] = p[f.key];
  if (out.profile.minTemp > out.profile.maxTemp) out.profile.minTemp = out.profile.maxTemp;
  const statuses = new Set(TEST_STATUSES.map((s) => s.value));
  for (const [id, s] of Object.entries(input.tests ?? {})) if (TEST_IDS.has(id) && s && typeof s === 'object') out.tests[id] = { status: statuses.has(s.status) ? s.status : 'planned', note: str(s.note, 300) };
  const methods = new Set(VERIFICATION_METHODS.map((m) => m.value));
  for (const [k, v] of Object.entries(input.verification ?? {})) if (TRACE_KEYS.has(k) && v && typeof v === 'object') out.verification[k] = { method: methods.has(v.method) ? v.method : 'analysis', note: str(v.note, 300), verified: v.verified === true };
  if (Array.isArray(input.baselines)) out.baselines = input.baselines.slice(0, 50).filter((b) => b && typeof b.versionId === 'string').map((b) => ({ versionId: b.versionId.slice(0, 80), number: Number.isInteger(b.number) ? b.number : null, label: str(b.label, 80) || 'Baseline', at: str(b.at, 40) }));
  const cs = new Set(CHECK_STATUSES.map((s) => s.value));
  for (const [id, s] of Object.entries(input.checklists ?? {})) if (CHECK_IDS.has(id) && cs.has(s)) out.checklists[id] = s;
  const r = input.reliability ?? {};
  if (r.hours === null || (Number.isFinite(r.hours) && r.hours > 0 && r.hours <= 100)) out.reliability.hours = r.hours ?? null;
  if (Number.isFinite(r.target) && r.target > 0 && r.target < 1) out.reliability.target = r.target;
  return out;
}

export function validateAssurance(data) {
  const errors = [];
  if (!data || typeof data !== 'object') return ['modules.assurance must be an object'];
  for (const k of ['profile', 'tests', 'verification', 'checklists', 'reliability']) if (!data[k] || typeof data[k] !== 'object') errors.push(`modules.assurance.${k} must be an object`);
  if (!Array.isArray(data.baselines)) errors.push('modules.assurance.baselines must be a list');
  if (data.profile && data.profile.minTemp > data.profile.maxTemp) errors.push('modules.assurance.profile: lowest temperature is above the highest');
  for (const id of Object.keys(data.tests ?? {})) if (!TEST_IDS.has(id)) errors.push(`modules.assurance.tests: unknown test ${id}`);
  return errors;
}
