/**
 * Radiosonde sensor models, WMO-style profile export and re-import, and balloon-model
 * validation (Build 13, simulation only). See docs/engineering-models.md §29.
 *
 * Truth along the ascent: ISA temperature + ΔT, ISA pressure, relative humidity
 * RH(z) = max(2 %, RH₀ e^{−z/4 km}) below the tropopause and 2 % above, and wind
 * u(z) = u₀ + (u_jet − u₀) min(z, 11 km)/11 km (westerly), decreasing above 11 km.
 * Sensors (1 s samples; typical values in the spirit of the WMO CIMO Guide, WMO-No. 8):
 *   temperature: first-order lag τ_T = τ_T0 √(ρ₀/ρ); noise σ 0.1 K; daytime solar heating
 *     ΔT_sol = 0.1 K √(ρ₀/ρ), capped at 1.5 K;
 *   humidity: lag τ_U = τ_U20 e^{−0.06 (T − 20 °C)}, noise σ 1 % RH, limited to 0–100 %;
 *   pressure: noise σ 0.3 hPa; wind from GNSS: sonde lag 2 s, noise σ 0.3 m/s.
 * Lag correction: x̂ = x_s + τ dx/dt, where x_s and dx/dt come from a least-squares line
 *   over ±k samples, k = clamp(τ, 5, 120) s (smooths the noise before differentiating).
 * Tropopause (WMO 1957): the lowest level, above 500 hPa, at which the lapse rate falls to
 * 2 K/km or less and the average lapse rate to every level within the next 2 km stays ≤ 2 K/km.
 * Profiles are SIMULATED and labelled so in every export.
 */
import { isa, G0 } from './atmosphere.js';
import { createRandom } from './random.js';
import { balloonAscent } from './sounding.js';

export const RADIOSONDE_FIELDS = Object.freeze({
  tempOffset: { label: 'Temperature offset from ISA', symbol: 'ΔT', unit: 'K', displayUnits: ['K'], min: -40, max: 40 },
  surfaceRH: { label: 'Surface relative humidity', symbol: 'RH₀', unit: '1', displayUnits: ['%', '1'], min: 0.02, max: 1 },
  surfaceWind: { label: 'Surface wind (westerly)', symbol: 'u₀', unit: 'm/s', displayUnits: ['m/s', 'kn'], min: 0, max: 40 },
  jetWind: { label: 'Wind at 11 km (westerly)', symbol: 'u_jet', unit: 'm/s', displayUnits: ['m/s', 'kn'], min: 0, max: 120 },
  tauT: { label: 'Temperature sensor time constant at the surface', symbol: 'τ_T0', unit: 's', displayUnits: ['s'], min: 0.05, max: 20 },
  tauU: { label: 'Humidity sensor time constant at 20 °C', symbol: 'τ_U20', unit: 's', displayUnits: ['s'], min: 0.05, max: 20 },
});
export const DEFAULT_RADIOSONDE = Object.freeze({ tempOffset: 0, surfaceRH: 0.7, surfaceWind: 4, jetWind: 30, tauT: 0.5, tauU: 0.6, daytime: true, correctLag: true, seed: 7 });
export const defaultRadiosonde = () => ({ ...DEFAULT_RADIOSONDE });

export const STANDARD_LEVELS_HPA = Object.freeze([1000, 925, 850, 700, 500, 400, 300, 250, 200, 150, 100, 70, 50, 30, 20, 10]);

/** Dew point (°C) from temperature (°C) and RH (fraction), Magnus formula over water. */
export function dewPoint(tC, rh) {
  const a = 17.625, b = 243.04;
  const g = Math.log(Math.max(rh, 1e-4)) + (a * tC) / (b + tC);
  return (b * g) / (a - g);
}

/** Truth at height z (m AMSL). */
export function truthAt(z, s = DEFAULT_RADIOSONDE) {
  const a = isa(z);
  const T = a.temperature + s.tempOffset;
  const rh = z < 11000 ? Math.max(0.02, s.surfaceRH * Math.exp(-z / 4000)) : 0.02;
  const u = z <= 11000 ? s.surfaceWind + ((s.jetWind - s.surfaceWind) * z) / 11000 : Math.max(s.surfaceWind, s.jetWind * Math.exp(-(z - 11000) / 8000));
  const density = a.pressure / (287.05287 * T);
  return { z, T, p: a.pressure, rh, u, v: 0, density };
}

/** Ascent trajectory z(t) at 1 s steps from the balloon model (linear between its nodes). */
export function ascentTrack(params, payloadMass, gas = 'helium') {
  const asc = balloonAscent(params, payloadMass, gas);
  const pts = asc.points;
  const out = [];
  const tEnd = pts.at(-1).t;
  let j = 0;
  for (let t = 0; t <= tEnd; t += 1) {
    while (j < pts.length - 2 && pts[j + 1].t < t) j++;
    const a = pts[j], b = pts[j + 1] ?? a;
    const f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
    out.push({ t, z: a.z + f * (b.z - a.z) });
  }
  return { ascent: asc, track: out };
}

/** Simulate the sonde's measurements along a track. */
export function simulateRadiosonde(track, settings = DEFAULT_RADIOSONDE) {
  const s = { ...DEFAULT_RADIOSONDE, ...settings };
  const rng = createRandom(s.seed);
  const rho0 = 1.225;
  const rows = [];
  let Tm = null, Um = null, Wm = null;
  for (let i = 0; i < track.length; i++) {
    const { t, z } = track[i];
    const tr = truthAt(z, s);
    const tauT = s.tauT * Math.sqrt(rho0 / tr.density);
    const tauU = s.tauU * Math.exp(-0.06 * (tr.T - 273.15 - 20));
    const solar = s.daytime ? Math.min(1.5, 0.1 * Math.sqrt(rho0 / tr.density)) : 0;
    if (Tm === null) { Tm = tr.T; Um = tr.rh; Wm = tr.u; }
    else {
      Tm += (1 - Math.exp(-1 / tauT)) * (tr.T + solar - Tm);
      Um += (1 - Math.exp(-1 / tauU)) * (tr.rh - Um);
      Wm += (1 - Math.exp(-1 / 2)) * (tr.u - Wm);
    }
    rows.push({
      t, z, truth: tr, tauT, tauU,
      T: Tm + rng.gaussian(0.1),
      rh: Math.min(1, Math.max(0, Um + rng.gaussian(0.01))),
      p: tr.p + rng.gaussian(30),
      u: Wm + rng.gaussian(0.3),
      v: rng.gaussian(0.3),
    });
  }
  // Lag correction on T and RH: x̂ = x_s + τ dx/dt, with x_s and dx/dt from a least-squares line
  // over ±k samples, k = clamp(τ, 5, 120) s, so the correction does not amplify the noise.
  const slope = (key, i, k) => {
    const lo = Math.max(0, i - k), hi = Math.min(rows.length - 1, i + k);
    let n = 0, st = 0, sx = 0, stt = 0, stx = 0;
    for (let j = lo; j <= hi; j++) { const t = rows[j].t, x = rows[j][key]; n++; st += t; sx += x; stt += t * t; stx += t * x; }
    const den = n * stt - st * st;
    const b = den > 0 ? (n * stx - st * sx) / den : 0;
    return { b, mid: (sx - b * st) / n + b * rows[i].t };
  };
  rows.forEach((r, i) => {
    if (!s.correctLag) { r.Tc = r.T; r.rhc = r.rh; return; }
    const kT = Math.round(Math.min(120, Math.max(5, r.tauT)));
    const kU = Math.round(Math.min(120, Math.max(5, r.tauU)));
    const fT = slope('T', i, kT), fU = slope('rh', i, kU);
    r.Tc = fT.mid + r.tauT * fT.b;
    r.rhc = Math.min(1, Math.max(0, fU.mid + r.tauU * fU.b));
  });
  return rows;
}

const rmsOf = (xs) => Math.sqrt(xs.reduce((s, x) => s + x * x, 0) / Math.max(1, xs.length));

/** WMO first tropopause from a profile (rows sorted by height, fields z [m], T [K], p [Pa]). */
export function tropopause(levels) {
  const L = levels.filter((r) => r.p <= 50000);
  for (let i = 0; i < L.length - 1; i++) {
    const lapse = (-(L[i + 1].T - L[i].T) / (L[i + 1].z - L[i].z)) * 1000;
    if (lapse > 2) continue;
    let ok = true;
    for (let j = i + 1; j < L.length && L[j].z - L[i].z <= 2000; j++) {
      const avg = (-(L[j].T - L[i].T) / (L[j].z - L[i].z)) * 1000;
      if (avg > 2) { ok = false; break; }
    }
    if (ok) return L[i];
  }
  return null;
}

/** Interpolate a profile (log-pressure) to the standard pressure levels it spans. */
export function standardLevels(rows, pick = (r) => ({ T: r.Tc ?? r.T, rh: r.rhc ?? r.rh, u: r.u, v: r.v })) {
  const out = [];
  for (const hpa of STANDARD_LEVELS_HPA) {
    const p = hpa * 100;
    const i = rows.findIndex((r, k) => k > 0 && rows[k - 1].p >= p && r.p <= p);
    if (i < 1) continue;
    const a = rows[i - 1], b = rows[i];
    const f = (Math.log(p) - Math.log(a.p)) / (Math.log(b.p) - Math.log(a.p) || 1);
    const A = pick(a), B = pick(b);
    const lin = (x, y) => x + f * (y - x);
    const T = lin(A.T, B.T), rh = lin(A.rh, B.rh), u = lin(A.u, B.u), v = lin(A.v, B.v);
    out.push({ pressure: hpa, height: lin(a.z, b.z), temperature: T - 273.15, dewPoint: dewPoint(T - 273.15, rh), rh, windDirection: (Math.atan2(-u, -v) * 180) / Math.PI < 0 ? (Math.atan2(-u, -v) * 180) / Math.PI + 360 : (Math.atan2(-u, -v) * 180) / Math.PI, windSpeed: Math.hypot(u, v) });
  }
  return out;
}

/** Full analysis for the Sounding lab. */
export function analyseRadiosonde({ params, payloadMass, gas = 'helium', radiosonde = DEFAULT_RADIOSONDE }) {
  const s = { ...DEFAULT_RADIOSONDE, ...(radiosonde ?? {}) };
  const { ascent, track } = ascentTrack(params, payloadMass, gas);
  const rows = simulateRadiosonde(track, s);
  const eT = rows.map((r) => r.T - r.truth.T), eTc = rows.map((r) => r.Tc - r.truth.T);
  const eU = rows.map((r) => r.rh - r.truth.rh), eUc = rows.map((r) => r.rhc - r.truth.rh);
  const levels = standardLevels(rows);
  const tp = tropopause(rows.map((r) => ({ z: r.z, T: r.Tc, p: r.p })));
  const tpTrue = tropopause(rows.map((r) => ({ z: r.z, T: r.truth.T, p: r.truth.p })));
  const sim = 'simulation';
  const derived = [
    { id: 'rs-t-rms', label: 'Temperature error, raw (RMS)', symbol: 'e_T', value: rmsOf(eT), unit: 'K', equation: 'τ_T = τ_T0 √(ρ₀/ρ); solar ΔT = 0.1 K √(ρ₀/ρ) (day)', inputs: [], provenance: sim },
    { id: 'rs-t-rms-c', label: 'Temperature error after lag correction (RMS)', symbol: 'e_T,c', value: rmsOf(eTc), unit: 'K', equation: 'T̂ = T_m + τ dT_m/dt', inputs: [], provenance: sim, note: s.daytime ? 'Solar heating is a bias the lag correction cannot remove.' : '' },
    { id: 'rs-u-rms', label: 'Humidity error, raw (RMS)', symbol: 'e_U', value: rmsOf(eU), unit: '1', displayUnit: '%', equation: 'τ_U = τ_U20 e^(−0.06 (T − 20 °C))', inputs: [], provenance: sim },
    { id: 'rs-u-rms-c', label: 'Humidity error after lag correction (RMS)', symbol: 'e_U,c', value: rmsOf(eUc), unit: '1', displayUnit: '%', equation: 'Û = U_m + τ dU_m/dt', inputs: [], provenance: sim },
    ...(tp ? [{ id: 'rs-trop', label: 'Tropopause (WMO definition) from the sonde', symbol: 'z_tp', value: tp.z, unit: 'm', displayUnit: 'km', equation: 'lowest level above 500 hPa with lapse ≤ 2 K/km over the next 2 km', inputs: [{ symbol: 'z_tp,true', label: 'True tropopause', value: tpTrue?.z ?? NaN, unit: 'm', displayUnit: 'km' }], provenance: sim }] : []),
  ];
  return { status: 'ok', settings: s, ascent, rows, levels, tropopause: tp, tropopauseTrue: tpTrue, errors: { T: rmsOf(eT), Tc: rmsOf(eTc), U: rmsOf(eU), Uc: rmsOf(eUc), maxT: Math.max(...eT.map(Math.abs)) }, derived, checks: [], notes: ['Simulated sounding: never use it as an observation.'] };
}

// ---- WMO-style text export and re-import -----------------------------------------------------

/**
 * A plain-text sounding in the spirit of WMO standard-level reports (not a coded TEMP or BUFR
 * message): a header, the standard levels and the full 1 s profile. Round-trips through
 * parseProfile().
 */
export function profileText(result, { station = 'AEROLAB X SIMULATED', latitude = 0, longitude = 0, elevation = 0, launchTime = new Date().toISOString(), appVersion = '' } = {}) {
  const f = (v, d) => (Number.isFinite(v) ? v.toFixed(d) : 'NA');
  const lines = [];
  lines.push('# AEROLAB-SOUNDING 1');
  lines.push('# SIMULATED DATA - NOT AN OBSERVATION - DO NOT USE OPERATIONALLY');
  lines.push(`# station: ${station}`);
  lines.push(`# position: ${latitude.toFixed(4)} ${longitude.toFixed(4)} ${elevation.toFixed(0)}`);
  lines.push(`# launch: ${launchTime}`);
  lines.push(`# generator: AEROLAB X ${appVersion}`);
  if (result.tropopause) lines.push(`# tropopause: ${f(result.tropopause.p / 100, 1)} hPa ${f(result.tropopause.z, 0)} m`);
  lines.push('[STANDARD LEVELS]');
  lines.push('PRES_hPa HGHT_m TEMP_C DWPT_C RELH_pct DRCT_deg SKNT_kn');
  for (const l of result.levels) lines.push([f(l.pressure, 1), f(l.height, 0), f(l.temperature, 1), f(l.dewPoint, 1), f(l.rh * 100, 0), f(l.windDirection, 0), f(l.windSpeed / 0.514444, 0)].join(' '));
  lines.push('[PROFILE]');
  lines.push('TIME_s PRES_hPa HGHT_m TEMP_C RELH_pct UWND_ms VWND_ms');
  for (const r of result.rows) lines.push([f(r.t, 0), f(r.p / 100, 2), f(r.z, 1), f((r.Tc ?? r.T) - 273.15, 2), f((r.rhc ?? r.rh) * 100, 1), f(r.u, 2), f(r.v, 2)].join(' '));
  lines.push('[END]');
  return lines.join('\n');
}

/** Read a profile written by profileText(); returns header fields, standard levels and the profile. */
export function parseProfile(text) {
  const lines = String(text).split(/\r?\n/);
  if (!lines[0]?.startsWith('# AEROLAB-SOUNDING 1')) throw new Error('Not an AEROLAB X sounding file (missing "# AEROLAB-SOUNDING 1" header).');
  const header = {};
  let section = null;
  const levels = [];
  const profile = [];
  for (const line of lines.slice(1)) {
    if (!line.trim()) continue;
    if (line.startsWith('#')) {
      const m = line.match(/^#\s*([a-z]+):\s*(.*)$/i);
      if (m) header[m[1].toLowerCase()] = m[2];
      if (/SIMULATED/.test(line)) header.simulated = true;
      continue;
    }
    if (line.startsWith('[')) { section = line.replace(/[[\]]/g, ''); continue; }
    if (/^[A-Z]/.test(line)) continue; // column titles
    const v = line.trim().split(/\s+/).map((x) => (x === 'NA' ? NaN : Number(x)));
    if (section === 'STANDARD LEVELS' && v.length === 7) levels.push({ pressure: v[0], height: v[1], temperature: v[2], dewPoint: v[3], rh: v[4] / 100, windDirection: v[5], windSpeed: v[6] * 0.514444 });
    else if (section === 'PROFILE' && v.length === 7) profile.push({ t: v[0], p: v[1] * 100, z: v[2], T: v[3] + 273.15, rh: v[4] / 100, u: v[5], v: v[6] });
  }
  if (!profile.length) throw new Error('The file has no profile data.');
  return { header, levels, profile, simulated: header.simulated === true };
}

// ---- Balloon-model validation against published manufacturer data ------------------------------

/**
 * Published specifications of Totex latex sounding balloons as listed by Kaymont's reseller
 * (The Rocketman, "High altitude weather balloons (HAB)", accessed 2026-12-02): balloon mass,
 * payload range, ascent rate, burst diameter and burst-altitude range.
 */
export const BALLOON_REFERENCE = Object.freeze({
  source: 'Totex / Kaymont specifications as listed at the-rocketman.com/products/high-altitude-weather-balloons-hab (accessed 2026-12-02)',
  tolerance: 1000, // m beyond the published range
  dragCoefficient: 0.25,
  rows: [
    { mass: 350, payloadLb: [1, 2], ascent: 350, burstDiameterFt: 13.5, burstAltitudeFt: [48000, 70000] },
    { mass: 600, payloadLb: [1, 2], ascent: 350, burstDiameterFt: 19.8, burstAltitudeFt: [75000, 90000] },
    { mass: 800, payloadLb: [2, 4], ascent: 350, burstDiameterFt: 23.0, burstAltitudeFt: [90000, 100000] },
    { mass: 1000, payloadLb: [2, 4], ascent: 350, burstDiameterFt: 25.8, burstAltitudeFt: [96000, 110000] },
    { mass: 1200, payloadLb: [2, 4], ascent: 350, burstDiameterFt: 28.3, burstAltitudeFt: [96000, 110000] },
    { mass: 1500, payloadLb: [4, 6], ascent: 350, burstDiameterFt: 31.0, burstAltitudeFt: [105000, 115000] },
    { mass: 2000, payloadLb: [4, 9], ascent: 350, burstDiameterFt: 34.6, burstAltitudeFt: [107000, 117000] },
    { mass: 3000, payloadLb: [4, 12], ascent: 350, burstDiameterFt: 42.7, burstAltitudeFt: [115000, 125000] },
    { mass: 4000, payloadLb: [4, 18], ascent: 320, burstDiameterFt: 50.59, burstAltitudeFt: [118000, 130300] },
  ],
});
const FT = 0.3048, LB = 0.45359237;

/** Free lift (kg) giving the target launch ascent rate (m/s), by bisection. */
export function freeLiftForRate(params, payloadMass, rate, gas = 'helium') {
  let lo = 0.001, hi = 50;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (balloonAscent({ ...params, freeLift: mid }, payloadMass, gas).launchRate < rate) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Predict each reference balloon's burst altitude at its mid payload and published ascent rate. */
export function validateBalloonModel({ dragCoefficient = BALLOON_REFERENCE.dragCoefficient, gas = 'helium' } = {}) {
  return BALLOON_REFERENCE.rows.map((r) => {
    const params = { balloonMass: r.mass / 1000, burstDiameter: r.burstDiameterFt * FT, balloonCd: dragCoefficient, trainMass: 0, launchElevation: 0, releaseAltitude: 60000 };
    const at = (lb) => {
      const pay = lb * LB;
      const fl = freeLiftForRate(params, pay, r.ascent / 60, gas);
      return { payload: pay, freeLift: fl, burst: balloonAscent({ ...params, freeLift: fl }, pay, gas).burstAltitude };
    };
    const mid = at((r.payloadLb[0] + r.payloadLb[1]) / 2);
    const lo = r.burstAltitudeFt[0] * FT, hi = r.burstAltitudeFt[1] * FT;
    const outside = mid.burst < lo ? mid.burst - lo : mid.burst > hi ? mid.burst - hi : 0;
    return { ...r, publishedRange: [lo, hi], predicted: mid.burst, freeLift: mid.freeLift, payload: mid.payload, outside, pass: Math.abs(outside) <= BALLOON_REFERENCE.tolerance, lightest: at(r.payloadLb[0]).burst, heaviest: at(r.payloadLb[1]).burst };
  });
}

export function validateRadiosonde(data) {
  const errors = [];
  if (!data || typeof data !== 'object') return ['radiosonde settings must be an object'];
  for (const [k, f] of Object.entries(RADIOSONDE_FIELDS)) {
    const v = data[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < f.min || v > f.max) errors.push(`radiosonde: ${f.label} must be between ${f.min} and ${f.max}`);
  }
  for (const k of ['daytime', 'correctLag']) if (typeof data[k] !== 'boolean') errors.push(`radiosonde.${k} must be true or false`);
  if (!Number.isInteger(data.seed) || data.seed < 0) errors.push('radiosonde.seed must be a non-negative integer');
  return errors;
}

export function sanitizeRadiosonde(input) {
  const out = defaultRadiosonde();
  if (!input || typeof input !== 'object') return out;
  for (const [k, f] of Object.entries(RADIOSONDE_FIELDS)) {
    const v = input[k];
    if (typeof v === 'number' && Number.isFinite(v) && v >= f.min && v <= f.max) out[k] = v;
  }
  for (const k of ['daytime', 'correctLag']) if (typeof input[k] === 'boolean') out[k] = input[k];
  if (Number.isInteger(input.seed) && input.seed >= 0 && input.seed <= 2 ** 31) out.seed = input.seed;
  return out;
}

export { G0 };
