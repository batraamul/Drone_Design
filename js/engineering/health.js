/**
 * Health monitoring laboratory (Build 9, simulation only): anomaly detection on motor data
 * and remaining-useful-life estimation for the battery. See docs/engineering-models.md §24.
 *
 * Synthetic flight log (one record per flight, seeded):
 *   motor current I = I₀ (1 + n), vibration RMS a = a₀ (1 + n), temperature rise ΔT = ΔT₀ + n
 *   bearing wear from flight F_w: a grows by a factor e^{k (f − F_w)}, ΔT by 0.15 K per flight,
 *   I by 0.1 % per flight; battery capacity C = 100 % − c₁ f − noise; internal resistance grows.
 * Detectors (trained on the first N_t flights, assumed healthy):
 *   1. Threshold: vibration above its datasheet-style limit (a₀ × 1.5).
 *   2. Mahalanobis distance: D² = (x − μ)ᵀ Σ⁻¹ (x − μ) on [I, a, ΔT]; alarm when D² exceeds
 *      the χ²₃ 99.9 % point (16.27) on two flights in a row.
 * Battery: least-squares line through the last 30 capacities; cycles until 80 % capacity, with
 *   a ±2σ band from the regression's prediction standard error.
 * Data are simulated; real maintenance decisions follow the manufacturer's instructions.
 */
import { createRandom } from './random.js';
import { solve } from './linalg.js';

export const HEALTH_FIELDS = Object.freeze({
  flights: { label: 'Flights in the log', symbol: 'N', unit: '1', displayUnits: ['1'], min: 40, max: 1000, integer: true },
  wearStart: { label: 'Bearing wear starts at flight (0 = never)', symbol: 'F_w', unit: '1', displayUnits: ['1'], min: 0, max: 1000, integer: true },
  wearRate: { label: 'Wear growth rate per flight', symbol: 'k', unit: '1', displayUnits: ['1'], min: 0, max: 0.3 },
  noise: { label: 'Measurement scatter (1σ)', symbol: 'σ', unit: '1', displayUnits: ['%', '1'], min: 0.005, max: 0.3 },
  training: { label: 'Healthy flights used for training', symbol: 'N_t', unit: '1', displayUnits: ['1'], min: 10, max: 500, integer: true },
  fade: { label: 'Battery capacity fade per cycle', symbol: 'c₁', unit: '1', displayUnits: ['%', '1'], min: 0, max: 0.01 },
});
export const DEFAULT_HEALTH = Object.freeze({ flights: 160, wearStart: 90, wearRate: 0.04, noise: 0.04, training: 40, fade: 0.0006, seed: 21 });
export const defaultHealth = () => ({ ...DEFAULT_HEALTH });
export const CHI2_3_999 = 16.266;

/** Simulated per-flight log. */
export function simulateLog(settings = DEFAULT_HEALTH) {
  const s = { ...DEFAULT_HEALTH, ...settings };
  const rng = createRandom(s.seed);
  const rows = [];
  for (let f = 1; f <= s.flights; f++) {
    const worn = s.wearStart > 0 && f >= s.wearStart;
    const w = worn ? f - s.wearStart : 0;
    const current = 9.5 * (1 + rng.gaussian(s.noise)) * (1 + 0.001 * w);
    const vibration = 0.35 * (1 + rng.gaussian(s.noise)) * (worn ? Math.exp(s.wearRate * w) : 1);
    const temperature = 22 * (1 + rng.gaussian(s.noise)) + 0.15 * w;
    const capacity = 1 - s.fade * f - Math.abs(rng.gaussian(0.004));
    const resistance = 0.012 * (1 + 0.0025 * f) * (1 + rng.gaussian(s.noise / 2));
    rows.push({ flight: f, current, vibration, temperature, capacity, resistance, worn });
  }
  return rows;
}

function meanCov(X) {
  const n = X.length;
  const d = X[0].length;
  const mu = Array.from({ length: d }, (_, j) => X.reduce((a, x) => a + x[j], 0) / n);
  const S = Array.from({ length: d }, (_, i) => Array.from({ length: d }, (_, j) => X.reduce((a, x) => a + (x[i] - mu[i]) * (x[j] - mu[j]), 0) / (n - 1)));
  return { mu, S };
}

/** Mahalanobis distance squared of each record from the healthy baseline. */
export function mahalanobis(rows, training) {
  const feat = (r) => [r.current, r.vibration, r.temperature];
  const { mu, S } = meanCov(rows.slice(0, training).map(feat));
  return rows.map((r) => {
    const dx = feat(r).map((v, i) => v - mu[i]);
    const y = solve(S, dx);
    return dx.reduce((a, v, i) => a + v * y[i], 0);
  });
}

/** Least-squares line y = a + b x with the standard error of a prediction at x*. */
export function linearFit(xs, ys) {
  const n = xs.length;
  const mx = xs.reduce((a, x) => a + x, 0) / n;
  const my = ys.reduce((a, y) => a + y, 0) / n;
  const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  const b = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / sxx;
  const a = my - b * mx;
  const s2 = xs.reduce((acc, x, i) => acc + (ys[i] - a - b * x) ** 2, 0) / Math.max(1, n - 2);
  return { a, b, sigma: Math.sqrt(s2), predictSe: (x) => Math.sqrt(s2 * (1 + 1 / n + (x - mx) ** 2 / sxx)) };
}

const firstAlarm = (flags, from = 0, consecutive = 1) => {
  for (let i = from; i < flags.length; i++) {
    let ok = true;
    for (let k = 0; k < consecutive; k++) if (!flags[i + k]) { ok = false; break; }
    if (ok) return i;
  }
  return -1;
};

const q = (symbol, label, value, unit, displayUnit) => ({ symbol, label, value, unit, ...(displayUnit ? { displayUnit } : {}) });

export function analyseHealth(health = DEFAULT_HEALTH) {
  const s = { ...DEFAULT_HEALTH, ...(health ?? {}) };
  const training = Math.min(s.training, s.flights - 5, s.wearStart > 0 ? Math.max(10, s.wearStart - 1) : s.flights);
  const rows = simulateLog(s);
  const limit = 0.35 * 1.5;
  const d2 = mahalanobis(rows, training);
  const thrFlags = rows.map((r) => r.vibration > limit);
  const mdFlags = d2.map((v) => v > CHI2_3_999);
  const thrIdx = firstAlarm(thrFlags, training, 1);
  const mdIdx = firstAlarm(mdFlags, training, 2);
  const onset = s.wearStart > 0 && s.wearStart <= s.flights ? s.wearStart : null;
  const falseAlarms = (flags) => flags.filter((f, i) => f && i >= training && (onset === null || rows[i].flight < onset)).length;
  const det = (idx) => (idx < 0 ? null : rows[idx].flight);
  const result = {
    threshold: { flight: det(thrIdx), delay: onset && thrIdx >= 0 ? rows[thrIdx].flight - onset : null, falseAlarms: falseAlarms(thrFlags), limit },
    mahalanobis: { flight: det(mdIdx), delay: onset && mdIdx >= 0 ? rows[mdIdx].flight - onset : null, falseAlarms: falseAlarms(mdFlags), limit: CHI2_3_999 },
  };
  // Battery remaining useful life
  const window = rows.slice(-30);
  const fit = linearFit(window.map((r) => r.flight), window.map((r) => r.capacity));
  const eol = fit.b < 0 ? (0.8 - fit.a) / fit.b : Infinity;
  const last = rows.at(-1).flight;
  const se = Number.isFinite(eol) ? fit.predictSe(eol) / Math.abs(fit.b) : Infinity;
  const battery = { fit, endOfLife: eol, remaining: Math.max(0, eol - last), band: 2 * se, capacityNow: rows.at(-1).capacity, resistanceNow: rows.at(-1).resistance };
  const sim = 'simulation';
  const derived = [
    { id: 'hm-thr', label: 'Threshold alarm: flights after wear began', symbol: 'Δf_thr', value: result.threshold.delay ?? NaN, unit: '1', equation: 'a > 1.5 a₀', inputs: [q('a₀', 'Healthy vibration', 0.35, '1')], provenance: sim, note: result.threshold.flight ? `Alarm at flight ${result.threshold.flight}.` : 'No alarm.' },
    { id: 'hm-md', label: 'Mahalanobis alarm: flights after wear began', symbol: 'Δf_D', value: result.mahalanobis.delay ?? NaN, unit: '1', equation: 'D² = (x − μ)ᵀ Σ⁻¹ (x − μ) > χ²₃(0.999) = 16.27, twice in a row', inputs: [q('N_t', 'Training flights', training, '1')], provenance: sim, note: result.mahalanobis.flight ? `Alarm at flight ${result.mahalanobis.flight}.` : 'No alarm.' },
    { id: 'hm-rul', label: 'Battery cycles left until 80 % capacity', symbol: 'RUL', value: battery.remaining, unit: '1', equation: 'C = a + b f (last 30 cycles); f_EOL = (0.8 − a)/b', inputs: [q('C', 'Capacity now', battery.capacityNow, '1', '%')], provenance: 'conceptual-estimate', note: Number.isFinite(battery.band) ? `±${battery.band.toFixed(0)} cycles (2σ).` : '' },
  ];
  const checks = [];
  if (onset && result.mahalanobis.flight && result.threshold.flight && result.mahalanobis.flight < result.threshold.flight) checks.push({ id: 'HM-EARLY-001', severity: 'info', title: 'The multivariate detector warns earlier', message: `Combining current, vibration and temperature raised the alarm ${result.threshold.flight - result.mahalanobis.flight} flights before the single vibration limit.`, equation: '', inputs: [], assumptions: [], provenance: sim });
  if (onset && !result.mahalanobis.flight) checks.push({ id: 'HM-MISS-001', severity: 'warning', title: 'The wear was not detected', message: 'Neither detector raised an alarm before the log ended. A slower fault or more scatter hides it; inspect motors on a schedule as well.', equation: '', inputs: [], assumptions: [], provenance: sim });
  if (battery.remaining < 50) checks.push({ id: 'HM-BAT-001', severity: 'warning', title: 'Battery near the end of its life', message: `About ${battery.remaining.toFixed(0)} cycles to 80 % capacity. Plan a replacement.`, equation: '', inputs: [], assumptions: [], provenance: 'conceptual-estimate' });
  return { status: 'ok', settings: s, training, rows, d2, onset, ...result, battery, checks, derived, falseAlarms: { threshold: result.threshold.falseAlarms, mahalanobis: result.mahalanobis.falseAlarms }, notes: ['Simulated maintenance data. Follow the manufacturer’s maintenance instructions for real aircraft.'] };
}

export function validateHealth(data) {
  const errors = [];
  if (!data || typeof data !== 'object') return ['modules.ai.health must be an object'];
  for (const [k, f] of Object.entries(HEALTH_FIELDS)) {
    const v = data[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < f.min || v > f.max || (f.integer && !Number.isInteger(v))) errors.push(`modules.ai.health: ${f.label} must be between ${f.min} and ${f.max}`);
  }
  if (!Number.isInteger(data.seed) || data.seed < 0 || data.seed > 2 ** 31) errors.push('modules.ai.health.seed must be a non-negative integer');
  return errors;
}

export function sanitizeHealth(input) {
  const out = defaultHealth();
  if (!input || typeof input !== 'object') return out;
  for (const [k, f] of Object.entries(HEALTH_FIELDS)) {
    const v = input[k];
    if (typeof v === 'number' && Number.isFinite(v) && v >= f.min && v <= f.max && (!f.integer || Number.isInteger(v))) out[k] = v;
  }
  if (Number.isInteger(input.seed) && input.seed >= 0 && input.seed <= 2 ** 31) out.seed = input.seed;
  return out;
}
