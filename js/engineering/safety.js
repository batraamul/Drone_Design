/**
 * Safety analysis (Builds 11 and 14): FMEA with risk priority numbers, a 5 × 5 risk matrix,
 * and — for Build 14 — FMECA mode criticality and a parts-count reliability prediction.
 * See docs/engineering-models.md §28 (FMEA) and §31 (FMECA, reliability).
 *
 * FMEA (AIAG/VDA-style 1–10 scales): RPN = S × O × D. High priority when RPN ≥ 200, or
 *   S ≥ 9 with O ≥ 3. Rows are seeded from the parts list and propulsion, and occurrence is
 *   raised by 2 when the design's own checks give evidence (e.g. a thin link margin).
 * FMECA (MIL-STD-1629A, Task 102 quantitative method): C_m = β α λ_p t, item criticality
 *   C_r = Σ C_m over its modes. λ_p in failures per 10⁶ h.
 * Reliability (series system, constant failure rates): λ_sys = π_E Σ n_i λ_i,
 *   MTBF = 1/λ_sys, R(t) = exp(−λ_sys t). With N rotors that tolerate one motor out (N ≥ 6
 *   with a suitable controller), the motor group is k-out-of-N: R = Σ_{j=k}^{N} C(N,j) r^j (1−r)^{N−j}.
 * Failure rates are ILLUSTRATIVE orders of magnitude, not MIL-HDBK-217F or FIDES predictions;
 * replace them with supplier or handbook data.
 */

export const SEVERITY_SCALE = Object.freeze([
  [10, 'Hazardous: loss of the aircraft over people, or injury, without warning'],
  [9, 'Loss of control or of the aircraft (crash)'],
  [7, 'Forced landing or mission abort with the aircraft recovered'],
  [5, 'Degraded performance; mission partly lost'],
  [3, 'Minor nuisance; mission continues'],
  [1, 'No noticeable effect'],
]);
export const OCCURRENCE_SCALE = Object.freeze([[10, 'Almost certain (every few flights)'], [7, 'Frequent (every few tens of flights)'], [5, 'Occasional (every few hundred flights)'], [3, 'Rare (every few thousand flights)'], [1, 'Remote']]);
export const DETECTION_SCALE = Object.freeze([[10, 'Cannot be detected before it acts'], [7, 'Hard to detect; only by close inspection'], [5, 'Detected by routine pre-flight checks'], [3, 'Detected in flight by monitoring, with a failsafe'], [1, 'Certain detection and automatic protection']]);

/** Environment factors π_E (ILLUSTRATIVE, in the spirit of MIL-HDBK-217F environments). */
export const ENVIRONMENTS = Object.freeze([
  { id: 'gb', label: 'Ground, benign (lab bench)', factor: 0.5 },
  { id: 'gf', label: 'Ground, fixed (field station)', factor: 1 },
  { id: 'au', label: 'Airborne, uninhabited (small UAV)', factor: 4 },
  { id: 'harsh', label: 'Airborne, harsh (high altitude, cold, vibration)', factor: 8 },
]);

/** Seed modes per item type: failure mode, effect, cause, S, O, D, controls, λ (per 10⁶ h, illustrative). */
const SEEDS = {
  battery: { fn: 'Store and deliver energy', mode: 'Cell degradation, swelling or over-discharge', effect: 'Voltage collapse in flight; forced landing or fire risk on charge', cause: 'Ageing, high current, cold, deep discharge', S: 9, O: 3, D: 3, controls: 'Voltage and capacity monitoring, low-battery return, storage-charge and inspection', lambda: 20, evidence: ['PR-BAT', 'MS-ENERGY', 'DT-BAT', 'EL-'] },
  regulator: { fn: 'Supply avionics', mode: 'Output loss or over-voltage', effect: 'Avionics brown-out: loss of control', cause: 'Overload, heat, input transients', S: 10, O: 2, D: 6, controls: 'Derating, redundant supply, bench test', lambda: 10, evidence: ['AV-PWR', 'EL-'] },
  'flight-controller': { fn: 'Stabilise and navigate', mode: 'Hardware or firmware fault, IMU failure', effect: 'Loss of control', cause: 'Vibration, configuration error, firmware bug', S: 10, O: 2, D: 6, controls: 'Vibration isolation, configuration review, simulator testing', lambda: 15, evidence: [] },
  companion: { fn: 'On-board computing', mode: 'Crash or overheating', effect: 'Loss of payload processing; mission degraded', cause: 'Software fault, heat', S: 4, O: 4, D: 3, controls: 'Watchdog; flight controller independent of companion', lambda: 25, evidence: [] },
  esc: { fn: 'Drive the motors', mode: 'Overheat or desynchronisation', effect: 'Loss of thrust on one rotor', cause: 'Overcurrent, poor cooling, timing', S: 9, O: 3, D: 6, controls: 'Current derating, temperature logging', lambda: 20, evidence: ['PR-ESC', 'PR-H'] },
  receiver: { fn: 'Pilot control link', mode: 'Control link loss', effect: 'Failsafe triggered (return or land)', cause: 'Range, interference, antenna shadowing', S: 6, O: 4, D: 2, controls: 'Range check, link-loss failsafe tested in simulation', lambda: 8, evidence: ['LK-'] },
  telemetry: { fn: 'Telemetry to the ground station', mode: 'Telemetry link loss', effect: 'Loss of situational awareness; failsafe', cause: 'Range, Fresnel blockage, interference', S: 5, O: 5, D: 2, controls: 'Link budget with fade margin, failsafe', lambda: 10, evidence: ['LK-'] },
  gnss: { fn: 'Position and heading', mode: 'Signal loss, multipath or interference', effect: 'Position drift; loiter or return on dead reckoning', cause: 'Obstruction, interference, compass disturbance', S: 6, O: 5, D: 3, controls: 'EKF with IMU coasting, GNSS-loss failsafe, multi-constellation receiver', lambda: 10, evidence: ['DT-NAV'] },
  sensor: { fn: 'Additional sensing', mode: 'Wrong or no reading', effect: 'Degraded estimation', cause: 'Blockage, icing, wiring', S: 5, O: 3, D: 4, controls: 'Plausibility checks, redundancy', lambda: 10, evidence: [] },
  payload: { fn: 'Mission payload', mode: 'Payload failure', effect: 'Mission data lost; aircraft unaffected', cause: 'Power, storage or trigger fault', S: 3, O: 3, D: 4, controls: 'Pre-flight test shot, storage check', lambda: 30, evidence: ['PL-', 'DT-CAM'] },
  motor: { fn: 'Produce thrust', mode: 'Bearing wear or winding failure', effect: 'Loss of thrust on one rotor', cause: 'Wear, overheating, debris', S: 9, O: 3, D: 4, controls: 'Vibration and power-residual health monitoring, scheduled inspection', lambda: 15, evidence: ['PR-MOT', 'PR-H', 'DT-'] },
  propeller: { fn: 'Convert shaft power to thrust', mode: 'Blade crack or loss', effect: 'Severe vibration and loss of thrust', cause: 'Impact, fatigue, loose mounting', S: 9, O: 2, D: 5, controls: 'Pre-flight inspection, balancing, replacement after impact', lambda: 5, evidence: [] },
  structure: { fn: 'Carry loads', mode: 'Arm or spar fracture, joint loosening', effect: 'Loss of the aircraft', cause: 'Overload, fatigue, hard landing', S: 10, O: 2, D: 5, controls: 'Margin of safety ≥ 0.5, inspection, load test', lambda: 2, evidence: ['ST-'] },
  wiring: { fn: 'Connect power and signals', mode: 'Connector or solder-joint failure', effect: 'Intermittent or total loss of a function', cause: 'Vibration, poor crimping, heat', S: 8, O: 3, D: 6, controls: 'Strain relief, locking connectors, pull test', lambda: 5, evidence: [] },
};
export const TYPE_LABELS = Object.freeze({ motor: 'Motors', propeller: 'Propellers', structure: 'Airframe structure', wiring: 'Wiring and connectors' });

export const rpn = (r) => r.severity * r.occurrence * r.detection;
export const priority = (r) => (rpn(r) >= 200 || (r.severity >= 9 && r.occurrence >= 3) ? 'high' : rpn(r) >= 100 ? 'medium' : 'low');
const clamp10 = (v) => Math.max(1, Math.min(10, Math.round(v)));

let seq = 0;
const newId = () => `fm_${Date.now().toString(36)}${(seq++).toString(36)}`;

export function emptyRow() {
  return { id: newId(), item: '', itemType: null, quantity: 1, function: '', failureMode: '', effect: '', cause: '', severity: 5, occurrence: 3, detection: 5, controls: '', actions: '', status: 'open', lambda: 10, modeRatio: 1, effectProbability: 0.5, generated: false, evidence: [] };
}

/**
 * Seed FMEA rows from the design: one per parts-list item, plus motors, propellers,
 * structure and wiring. `checks` (all design checks) raise occurrence where they apply.
 */
export function seedRows({ components, rotors = 0, motorTolerant = false, checks = [] }) {
  const rows = [];
  const add = (type, item, quantity) => {
    const s = SEEDS[type];
    if (!s) return;
    const hits = checks.filter((c) => (c.severity === 'error' || c.severity === 'warning') && s.evidence.some((p) => c.id.startsWith(p)));
    let severity = s.S;
    if ((type === 'motor' || type === 'esc' || type === 'propeller') && motorTolerant) severity = 7;
    rows.push({
      ...emptyRow(),
      item, itemType: type, quantity,
      function: s.fn, failureMode: s.mode, effect: motorTolerant && (type === 'motor' || type === 'esc' || type === 'propeller') ? `${s.effect}; the remaining rotors can still land the aircraft` : s.effect,
      cause: s.cause, severity, occurrence: clamp10(s.O + (hits.length ? 2 : 0)), detection: s.D, controls: s.controls,
      actions: hits.length ? `Resolve: ${hits.map((c) => `${c.id} (${c.title})`).join('; ')}` : '',
      lambda: s.lambda, modeRatio: 1, effectProbability: severity >= 9 ? 1 : severity >= 7 ? 0.5 : 0.1,
      generated: true, evidence: hits.map((c) => c.id),
    });
  };
  for (const c of components?.items ?? []) add(c.type, c.name, c.quantity ?? 1);
  if (rotors > 0) {
    add('motor', TYPE_LABELS.motor, rotors);
    add('propeller', TYPE_LABELS.propeller, rotors);
  }
  add('structure', TYPE_LABELS.structure, 1);
  add('wiring', TYPE_LABELS.wiring, 1);
  return rows;
}

/** Map 1–10 scores onto a 5 × 5 matrix and count rows per cell. */
export function riskMatrix(rows) {
  const band = (v) => Math.min(5, Math.max(1, Math.ceil(v / 2)));
  const grid = Array.from({ length: 5 }, () => new Array(5).fill(0));
  rows.forEach((r) => { grid[band(r.severity) - 1][band(r.occurrence) - 1]++; });
  return grid; // grid[severityBand-1][occurrenceBand-1]
}

/** FMECA mode criticality and parts-count reliability (Build 14). */
export function criticality(rows, { hours = 1, environment = 'au', motorK = null, rotors = 0 } = {}) {
  const env = ENVIRONMENTS.find((e) => e.id === environment) ?? ENVIRONMENTS[2];
  const lam = (r) => (r.lambda * env.factor) / 1e6; // per hour per unit
  const modes = rows.map((r) => ({ id: r.id, item: r.item, mode: r.failureMode, severity: r.severity, cm: r.effectProbability * r.modeRatio * lam(r) * r.quantity * hours * 1e6 }));
  // Series reliability, with an optional k-out-of-N motor group
  const items = new Map();
  rows.forEach((r) => { const key = `${r.itemType ?? r.item}|${r.item}`; if (!items.has(key)) items.set(key, { ...r, modes: 0 }); items.get(key).modes += r.modeRatio; });
  let lambdaSeries = 0;
  let groupR = 1;
  let groupNote = null;
  for (const it of items.values()) {
    const l = lam(it) * Math.min(1, it.modes);
    if (motorK && rotors > 0 && it.itemType === 'motor') {
      const r1 = Math.exp(-l * hours);
      let R = 0;
      for (let j = motorK; j <= rotors; j++) R += binom(rotors, j) * r1 ** j * (1 - r1) ** (rotors - j);
      groupR = R;
      groupNote = `${motorK}-out-of-${rotors} motors`;
    } else {
      lambdaSeries += l * it.quantity;
    }
  }
  const Rseries = Math.exp(-lambdaSeries * hours);
  const R = Rseries * groupR;
  const lambdaEquivalent = -Math.log(Math.max(R, 1e-300)) / hours;
  return { environment: env, hours, modes: modes.sort((a, b) => b.cm - a.cm), lambdaSeries, reliability: R, unreliability: 1 - R, mtbf: 1 / lambdaEquivalent, groupNote, perMillionFlights: (1 - R) * 1e6 };
}
function binom(n, k) { let c = 1; for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i; return c; }

export const ROW_FIELDS = Object.freeze(['item', 'function', 'failureMode', 'effect', 'cause', 'controls', 'actions']);

export function validateSafety(data) {
  const errors = [];
  if (!data || typeof data !== 'object') return ['modules.safety must be an object'];
  if (!Array.isArray(data.rows) || data.rows.length > 500) errors.push('modules.safety.rows must be a list of at most 500 rows');
  (data.rows ?? []).forEach((r, i) => {
    if (typeof r?.id !== 'string') errors.push(`modules.safety.rows[${i}].id must be a string`);
    for (const k of ['severity', 'occurrence', 'detection']) if (!Number.isInteger(r?.[k]) || r[k] < 1 || r[k] > 10) errors.push(`modules.safety.rows[${i}].${k} must be a whole number from 1 to 10`);
    if (!(typeof r?.lambda === 'number' && r.lambda >= 0 && r.lambda <= 1e6)) errors.push(`modules.safety.rows[${i}].lambda must be between 0 and 10⁶ per 10⁶ h`);
    for (const k of ['modeRatio', 'effectProbability']) if (!(typeof r?.[k] === 'number' && r[k] >= 0 && r[k] <= 1)) errors.push(`modules.safety.rows[${i}].${k} must be between 0 and 1`);
    if (!Number.isInteger(r?.quantity) || r.quantity < 1 || r.quantity > 100) errors.push(`modules.safety.rows[${i}].quantity must be a whole number from 1 to 100`);
    if (!['open', 'closed'].includes(r?.status)) errors.push(`modules.safety.rows[${i}].status must be open or closed`);
  });
  if (!ENVIRONMENTS.some((e) => e.id === data.environment)) errors.push('modules.safety.environment is not a known environment');
  return errors;
}

export function defaultSafety() {
  return { rows: [], seededAt: null, environment: 'au' };
}

export function sanitizeSafety(input) {
  const out = defaultSafety();
  if (!input || typeof input !== 'object') return out;
  if (Array.isArray(input.rows)) {
    out.rows = input.rows.slice(0, 500).filter((r) => r && typeof r === 'object').map((r) => {
      const row = { ...emptyRow(), id: typeof r.id === 'string' ? r.id.slice(0, 40) : newId() };
      for (const k of ROW_FIELDS) if (typeof r[k] === 'string') row[k] = r[k].slice(0, 500);
      for (const k of ['severity', 'occurrence', 'detection']) if (Number.isFinite(r[k])) row[k] = clamp10(r[k]);
      if (typeof r.lambda === 'number' && r.lambda >= 0 && r.lambda <= 1e6) row.lambda = r.lambda;
      for (const k of ['modeRatio', 'effectProbability']) if (typeof r[k] === 'number' && r[k] >= 0 && r[k] <= 1) row[k] = r[k];
      if (Number.isInteger(r.quantity) && r.quantity >= 1 && r.quantity <= 100) row.quantity = r.quantity;
      if (['open', 'closed'].includes(r.status)) row.status = r.status;
      if (typeof r.itemType === 'string' || r.itemType === null) row.itemType = r.itemType ?? null;
      row.generated = Boolean(r.generated);
      row.evidence = Array.isArray(r.evidence) ? r.evidence.filter((e) => typeof e === 'string').slice(0, 20) : [];
      return row;
    });
  }
  if (typeof input.seededAt === 'string') out.seededAt = input.seededAt.slice(0, 40);
  if (ENVIRONMENTS.some((e) => e.id === input.environment)) out.environment = input.environment;
  return out;
}
