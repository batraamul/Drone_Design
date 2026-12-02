/**
 * Sensor fusion laboratory (Build 8, simulation only). See docs/engineering-models.md §19.
 *
 * 1. Attitude (one axis). Truth θ(t) is a repeatable manoeuvre. Gyro g = θ̇ + b + n_g; the
 *    accelerometer gives θ_a = θ + n_a, plus a burst of disturbance while the aircraft
 *    accelerates. Compared:
 *      gyro only:          θ̂ += g Δt
 *      complementary:      θ̂ = α (θ̂ + g Δt) + (1 − α) θ_a,  α = τ / (τ + Δt)
 *      Kalman filter:      state [θ, b]; θ⁻ = θ + (g − b) Δt; update with θ_a
 * 2. Navigation (horizontal plane). Truth: constant speed with turns. IMU: body
 *    accelerations and yaw rate with noise and gyro bias (optionally a bias step); GNSS
 *    position (and velocity) at a few hertz with an optional outage. Compared:
 *      GNSS only (hold the last fix), dead reckoning (IMU only), and an extended Kalman
 *      filter with state [p_x, p_y, v_x, v_y, ψ, b_g].
 *
 * All data are simulated from a seeded random generator, so every run with the same
 * settings gives the same numbers. Estimates never drive any physical control.
 */
import { createRandom, rms } from './random.js';
import { matMul, transpose, identity, solve } from './linalg.js';

export const ATTITUDE_FIELDS = Object.freeze({
  gyroNoise: { label: 'Gyro noise (1σ per sample)', symbol: 'σ_g', unit: 'rad/s', displayUnits: ['deg/s', 'rad/s'], min: 0, max: 1 },
  gyroBias: { label: 'Gyro bias', symbol: 'b', unit: 'rad/s', displayUnits: ['deg/s', 'rad/s'], min: -0.5, max: 0.5 },
  accelNoise: { label: 'Accelerometer angle noise (1σ)', symbol: 'σ_a', unit: 'rad', displayUnits: ['deg', 'rad'], min: 0, max: 0.5, help: 'Includes vibration from the motors.' },
  burst: { label: 'Disturbance while accelerating (20–25 s)', symbol: 'd', unit: 'rad', displayUnits: ['deg', 'rad'], min: 0, max: 0.6, help: 'Linear acceleration makes the accelerometer misread the tilt.' },
  tau: { label: 'Complementary filter time constant', symbol: 'τ', unit: 's', displayUnits: ['s'], min: 0.02, max: 50 },
});

export const NAV_FIELDS = Object.freeze({
  gnssNoise: { label: 'GNSS position noise (1σ)', symbol: 'σ_p', unit: 'm', displayUnits: ['m'], min: 0.01, max: 50 },
  gnssRate: { label: 'GNSS update rate', symbol: 'f_GNSS', unit: 'Hz', displayUnits: ['Hz'], min: 0.2, max: 20 },
  accelNoise: { label: 'Accelerometer noise (1σ)', symbol: 'σ_acc', unit: 'm/s²', displayUnits: ['m/s²'], min: 0, max: 5 },
  accelBias: { label: 'Accelerometer bias (not estimated)', symbol: 'b_a', unit: 'm/s²', displayUnits: ['m/s²'], min: -1, max: 1, help: 'An uncorrected bias makes dead reckoning drift with the square of time.' },
  gyroBias: { label: 'Yaw-gyro bias', symbol: 'b_g', unit: 'rad/s', displayUnits: ['deg/s', 'rad/s'], min: -0.2, max: 0.2 },
  biasStep: { label: 'Gyro bias step at 70 s (fault)', symbol: 'Δb', unit: 'rad/s', displayUnits: ['deg/s', 'rad/s'], min: -0.2, max: 0.2 },
  outageStart: { label: 'GNSS outage starts', symbol: 't_o', unit: 's', displayUnits: ['s'], min: 0, max: 120 },
  outageLength: { label: 'GNSS outage length (0 = none)', symbol: 'Δt_o', unit: 's', displayUnits: ['s'], min: 0, max: 60 },
});

export const DEFAULT_FUSION = Object.freeze({
  seed: 42,
  attitude: { gyroNoise: 0.01, gyroBias: 0.02, accelNoise: 0.05, burst: 0.2, tau: 1 },
  nav: { gnssNoise: 2.5, gnssRate: 5, accelNoise: 0.15, accelBias: 0.05, gyroBias: 0.01, biasStep: 0, outageStart: 50, outageLength: 15, useVelocity: true },
});
export const defaultFusion = () => ({ seed: DEFAULT_FUSION.seed, attitude: { ...DEFAULT_FUSION.attitude }, nav: { ...DEFAULT_FUSION.nav } });

const thetaTruth = (t) => 0.3 * Math.sin(0.5 * t) + 0.15 * Math.sin(1.7 * t) + (t > 40 ? 0.2 * Math.min(1, (t - 40) / 2) : 0);
const thetaRate = (t) => 0.15 * Math.cos(0.5 * t) + 0.255 * Math.cos(1.7 * t) + (t > 40 && t < 42 ? 0.1 : 0);

/** One-axis attitude: gyro only, complementary filter and a two-state Kalman filter. */
export function simulateAttitude(settings = DEFAULT_FUSION.attitude, { seed = 42, duration = 60, dt = 0.01, every = 5 } = {}) {
  const s = { ...DEFAULT_FUSION.attitude, ...settings };
  const rng = createRandom(seed);
  const alpha = s.tau / (s.tau + dt);
  let gyroOnly = 0;
  let comp = 0;
  let x = [0, 0];
  let P = [[0.1, 0], [0, 0.01]];
  const qTheta = Math.max(1e-10, s.gyroNoise ** 2) * dt * dt;
  const qBias = 1e-8 * dt;
  const R = Math.max(1e-8, s.accelNoise ** 2 + (s.burst / 3) ** 2 * 0.25);
  const series = [];
  const err = { gyro: [], accel: [], comp: [], kf: [] };
  const n = Math.round(duration / dt);
  for (let k = 1; k <= n; k++) {
    const t = k * dt;
    const truth = thetaTruth(t);
    const g = thetaRate(t) + s.gyroBias + rng.gaussian(s.gyroNoise);
    const burst = t >= 20 && t < 25 ? s.burst * Math.sin((Math.PI * (t - 20)) / 5) : 0;
    const acc = truth + rng.gaussian(s.accelNoise) + burst;
    gyroOnly += g * dt;
    comp = alpha * (comp + g * dt) + (1 - alpha) * acc;
    // Kalman predict
    x = [x[0] + (g - x[1]) * dt, x[1]];
    const F = [[1, -dt], [0, 1]];
    P = matMul(matMul(F, P), transpose(F));
    P[0][0] += qTheta;
    P[1][1] += qBias;
    // Kalman update with the accelerometer angle
    const S = P[0][0] + R;
    const K = [P[0][0] / S, P[1][0] / S];
    const innov = acc - x[0];
    x = [x[0] + K[0] * innov, x[1] + K[1] * innov];
    P = [[(1 - K[0]) * P[0][0], (1 - K[0]) * P[0][1]], [P[1][0] - K[1] * P[0][0], P[1][1] - K[1] * P[0][1]]];
    err.gyro.push(gyroOnly - truth);
    err.accel.push(acc - truth);
    err.comp.push(comp - truth);
    err.kf.push(x[0] - truth);
    if (k % every === 0) series.push({ t, truth, gyro: gyroOnly, accel: acc, comp, kf: x[0], bias: x[1] });
  }
  return { series, alpha, rms: { gyro: rms(err.gyro), accel: rms(err.accel), comp: rms(err.comp), kf: rms(err.kf) }, biasEstimate: x[1], biasTrue: s.gyroBias, duration, dt };
}

const SPEED = 12;
const yawRate = (t) => (t >= 10 && t < 30 ? 0.12 : t >= 60 && t < 80 ? -0.1 : t >= 95 && t < 105 ? 0.2 : 0);

function inverse(A) {
  const n = A.length;
  const cols = identity(n).map((e) => solve(A, e));
  return transpose(cols);
}

/**
 * Reusable 6-state navigation EKF, x = [p_x, p_y, v_x, v_y, ψ, b_g] (used here and by the
 * digital twin). predict(a_fwd, a_left, r, Δt) with body-axis accelerations and yaw rate;
 * update(z) with z = [p_x, p_y] or [p_x, p_y, v_x, v_y].
 */
export function createNavEkf({ x0, positionSigma = 2.5, accelNoise = 0.15, gyroNoise = 0.003, biasWalk = 1e-6 }) {
  let x = x0.slice();
  let P = [[positionSigma ** 2, 0, 0, 0, 0, 0], [0, positionSigma ** 2, 0, 0, 0, 0], [0, 0, 100, 0, 0, 0], [0, 0, 0, 100, 0, 0], [0, 0, 0, 0, 0.5, 0], [0, 0, 0, 0, 0, 0.01]];
  return {
    get x() { return x; },
    get P() { return P; },
    predict(ax, ay, gz, dt) {
      // Rotate the accelerations at the mid-step heading (chord rule): exact to O(Δψ³) in turns.
      const mid = x[4] + 0.5 * (gz - x[5]) * dt;
      const c = Math.cos(mid), sn = Math.sin(mid);
      const axn = c * ax - sn * ay, ayn = sn * ax + c * ay;
      x = [x[0] + x[2] * dt, x[1] + x[3] * dt, x[2] + axn * dt, x[3] + ayn * dt, x[4] + (gz - x[5]) * dt, x[5]];
      const F = identity(6);
      F[0][2] = dt; F[1][3] = dt;
      F[2][4] = (-sn * ax - c * ay) * dt;
      F[3][4] = (c * ax - sn * ay) * dt;
      F[4][5] = -dt;
      P = matMul(matMul(F, P), transpose(F));
      P[2][2] += accelNoise * accelNoise * dt * dt * 4; P[3][3] += accelNoise * accelNoise * dt * dt * 4;
      P[4][4] += gyroNoise * gyroNoise * dt * dt * 4;
      P[5][5] += biasWalk * dt;
    },
    update(z, { position = positionSigma, velocity = 0.2 } = {}) {
      const m = z.length;
      const H = Array.from({ length: m }, (_, i) => Array.from({ length: 6 }, (_, j) => (j === i ? 1 : 0)));
      const R = Array.from({ length: m }, (_, i) => Array.from({ length: m }, (_, j) => (i === j ? (i < 2 ? position ** 2 : velocity ** 2) : 0)));
      const PHt = matMul(P, transpose(H));
      const S = matMul(H, PHt).map((row, i) => row.map((v, j) => v + R[i][j]));
      const K = matMul(PHt, inverse(S));
      const y = z.map((v, i) => v - x[i]);
      x = x.map((v, i) => v + K[i].reduce((acc, kk, j) => acc + kk * y[j], 0));
      const IKH = identity(6).map((row, i) => row.map((v, j) => v - K[i].reduce((acc, kk, l) => acc + kk * H[l][j], 0)));
      P = matMul(IKH, P);
      P = P.map((row, i) => row.map((v, j) => 0.5 * (v + P[j][i])));
    },
    /** Heading (track direction) measurement, e.g. GNSS course over ground when moving. */
    updateHeading(psi, sigma) {
      const S = P[4][4] + sigma * sigma;
      const K = P.map((row) => row[4] / S);
      const y = Math.atan2(Math.sin(psi - x[4]), Math.cos(psi - x[4]));
      x = x.map((v, i) => v + K[i] * y);
      const row4 = P[4].slice();
      P = P.map((row, i) => row.map((v, j) => v - K[i] * row4[j]));
      P = P.map((row, i) => row.map((v, j) => 0.5 * (v + P[j][i])));
    },
  };
}

/** Horizontal navigation: GNSS only, dead reckoning and a 6-state EKF. */
export function simulateNavigation(settings = DEFAULT_FUSION.nav, { seed = 42, duration = 120, dt = 0.02, every = 10 } = {}) {
  const s = { ...DEFAULT_FUSION.nav, ...settings };
  const rng = createRandom(seed + 1000);
  // Truth
  let px = 0, py = 0, psi = 0.3;
  // Dead reckoning (perfect start)
  let dr = { px: 0, py: 0, vx: SPEED * Math.cos(psi), vy: SPEED * Math.sin(psi), psi };
  // EKF: start with the first fix, rough velocity and a 10° heading error.
  const ekf = createNavEkf({ x0: [rng.gaussian(s.gnssNoise), rng.gaussian(s.gnssNoise), 0, 0, psi + 0.17, 0], positionSigma: s.gnssNoise, accelNoise: Math.max(1e-3, s.accelNoise) });
  let x = ekf.x;
  let held = { x: x[0], y: x[1] };
  const gnssEvery = Math.max(1, Math.round(1 / (s.gnssRate * dt)));
  const outage = (t) => s.outageLength > 0 && t >= s.outageStart && t < s.outageStart + s.outageLength;
  const sa = Math.max(1e-3, s.accelNoise);
  const sg = 0.003;
  const series = [];
  const err = { gnss: [], dr: [], ekf: [], ekfOutage: [], gnssOutage: [], heading: [] };
  let maxOutage = 0;
  const n = Math.round(duration / dt);
  for (let k = 1; k <= n; k++) {
    const t = k * dt;
    const r = yawRate(t);
    psi += r * dt;
    px += SPEED * Math.cos(psi) * dt;
    py += SPEED * Math.sin(psi) * dt;
    // IMU: body-axis accelerations (forward, left) and yaw rate
    const bias = s.gyroBias + (t >= 70 ? s.biasStep : 0);
    const ax = s.accelBias + rng.gaussian(sa);
    const ay = SPEED * r + rng.gaussian(sa);
    const gz = r + bias + rng.gaussian(sg);
    // Dead reckoning
    dr.psi += gz * dt;
    const c0 = Math.cos(dr.psi), s0 = Math.sin(dr.psi);
    dr.vx += (c0 * ax - s0 * ay) * dt;
    dr.vy += (s0 * ax + c0 * ay) * dt;
    dr.px += dr.vx * dt;
    dr.py += dr.vy * dt;
    ekf.predict(ax, ay, gz, dt);
    // GNSS update
    if (k % gnssEvery === 0 && !outage(t)) {
      const zx = px + rng.gaussian(s.gnssNoise), zy = py + rng.gaussian(s.gnssNoise);
      held = { x: zx, y: zy };
      const sv = 0.2;
      ekf.update(s.useVelocity ? [zx, zy, SPEED * Math.cos(psi) + rng.gaussian(sv), SPEED * Math.sin(psi) + rng.gaussian(sv)] : [zx, zy], { position: s.gnssNoise, velocity: sv });
    }
    x = ekf.x;
    const eG = Math.hypot(held.x - px, held.y - py);
    const eD = Math.hypot(dr.px - px, dr.py - py);
    const eE = Math.hypot(x[0] - px, x[1] - py);
    err.gnss.push(eG); err.dr.push(eD); err.ekf.push(eE);
    if (t > 10) err.heading.push(Math.atan2(Math.sin(x[4] - psi), Math.cos(x[4] - psi)));
    if (outage(t)) { err.ekfOutage.push(eE); err.gnssOutage.push(eG); maxOutage = Math.max(maxOutage, eE); }
    if (k % every === 0) series.push({ t, x: px, y: py, ekfX: x[0], ekfY: x[1], drX: dr.px, drY: dr.py, gnssX: held.x, gnssY: held.y, eGnss: eG, eDr: eD, eEkf: eE, bias: x[5], biasTrue: bias, outage: outage(t) });
  }
  return {
    series,
    rms: { gnss: rms(err.gnss), deadReckoning: rms(err.dr), ekf: rms(err.ekf), ekfOutage: err.ekfOutage.length ? rms(err.ekfOutage) : null, gnssOutage: err.gnssOutage.length ? rms(err.gnssOutage) : null, heading: rms(err.heading) },
    maxOutageError: maxOutage,
    biasEstimate: x[5],
    biasTrue: s.gyroBias + s.biasStep,
    duration,
    dt,
  };
}

const q = (symbol, label, value, unit, displayUnit) => ({ symbol, label, value, unit, ...(displayUnit ? { displayUnit } : {}) });

/** Both experiments, with derived results and checks for the page and the review. */
export function analyseFusion(fusion = defaultFusion()) {
  const cfg = fusion ?? defaultFusion();
  const att = simulateAttitude(cfg.attitude, { seed: cfg.seed });
  const nav = simulateNavigation(cfg.nav, { seed: cfg.seed });
  const sim = 'simulation';
  const derived = [
    { id: 'fu-att-comp', label: 'Attitude error, complementary filter (RMS)', symbol: 'e_CF', value: att.rms.comp, unit: 'rad', displayUnit: 'deg', equation: 'θ̂ = α(θ̂ + g Δt) + (1 − α) θ_a', inputs: [q('τ', 'Time constant', cfg.attitude.tau, 's'), q('α', 'Blend', att.alpha, '1')], provenance: sim },
    { id: 'fu-att-kf', label: 'Attitude error, Kalman filter (RMS)', symbol: 'e_KF', value: att.rms.kf, unit: 'rad', displayUnit: 'deg', equation: 'x = [θ, b]; K = P Hᵀ (H P Hᵀ + R)⁻¹', inputs: [], provenance: sim },
    { id: 'fu-att-gyro', label: 'Attitude error, gyro only (RMS)', symbol: 'e_g', value: att.rms.gyro, unit: 'rad', displayUnit: 'deg', equation: 'θ̂ = ∫ g dt (drifts with the bias)', inputs: [], provenance: sim },
    { id: 'fu-nav-ekf', displayUnit: 'm', label: 'Position error, EKF (RMS)', symbol: 'e_EKF', value: nav.rms.ekf, unit: 'm', equation: 'x = [p, v, ψ, b_g]; EKF with GNSS updates', inputs: [q('σ_p', 'GNSS noise', cfg.nav.gnssNoise, 'm'), q('f', 'GNSS rate', cfg.nav.gnssRate, 'Hz')], provenance: sim },
    { id: 'fu-nav-gnss', displayUnit: 'm', label: 'Position error, GNSS only (RMS)', symbol: 'e_GNSS', value: nav.rms.gnss, unit: 'm', equation: 'hold the last fix', inputs: [], provenance: sim },
    { id: 'fu-nav-heading', label: 'Heading error, EKF (RMS after the first 10 s)', symbol: 'e_ψ', value: nav.rms.heading, unit: 'rad', displayUnit: 'deg', equation: 'ψ̂ from gyro, corrected through GNSS velocity', inputs: [], provenance: sim },
    { id: 'fu-nav-dr', displayUnit: 'm', label: 'Position error, dead reckoning (RMS)', symbol: 'e_DR', value: nav.rms.deadReckoning, unit: 'm', equation: 'integrate IMU only', inputs: [], provenance: sim },
    ...(nav.rms.ekfOutage !== null ? [{ id: 'fu-nav-outage', displayUnit: 'm', label: 'Worst EKF position error during the GNSS outage', symbol: 'e_max', value: nav.maxOutageError, unit: 'm', equation: 'max |p̂ − p| while GNSS is lost', inputs: [q('Δt_o', 'Outage length', cfg.nav.outageLength, 's')], provenance: sim }] : []),
  ];
  const checks = [];
  if (att.rms.kf > att.rms.comp * 1.05) checks.push({ id: 'FU-ATT-001', severity: 'info', title: 'The complementary filter wins here', message: 'With these noise settings the tuned complementary filter is as good as the Kalman filter. A Kalman filter earns its keep when the gyro bias changes or noise levels are known.', equation: '', inputs: [], assumptions: [], provenance: sim });
  if (nav.rms.ekfOutage !== null && nav.maxOutageError > 20) checks.push({ id: 'FU-NAV-001', severity: 'warning', title: 'Position drifts during the GNSS outage', message: `Without GNSS the estimate drifts up to ${nav.maxOutageError.toFixed(0)} m. A fixed-wing or multirotor needs a failsafe (loiter, return or land) well before this.`, equation: '', inputs: [], assumptions: [], provenance: sim });
  return { status: 'ok', settings: cfg, attitude: att, navigation: nav, derived, checks, notes: ['All sensor data here are simulated from a seeded random generator; the same settings always give the same result.'] };
}

function checkFields(obj, fields, path, errors) {
  for (const [k, f] of Object.entries(fields)) {
    const v = obj?.[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < f.min || v > f.max) errors.push(`${path}: ${f.label} must be between ${f.min} and ${f.max}`);
  }
}
function copyFields(src, fields, dst) {
  for (const [k, f] of Object.entries(fields)) {
    const v = src?.[k];
    if (typeof v === 'number' && Number.isFinite(v) && v >= f.min && v <= f.max) dst[k] = v;
  }
}

export function validateFusion(data) {
  const errors = [];
  if (!data || typeof data !== 'object') return ['modules.ai.fusion must be an object'];
  if (!Number.isInteger(data.seed) || data.seed < 0 || data.seed > 2 ** 31) errors.push('modules.ai.fusion.seed must be a non-negative integer');
  checkFields(data.attitude, ATTITUDE_FIELDS, 'modules.ai.fusion.attitude', errors);
  checkFields(data.nav, NAV_FIELDS, 'modules.ai.fusion.nav', errors);
  if (typeof data.nav?.useVelocity !== 'boolean') errors.push('modules.ai.fusion.nav.useVelocity must be true or false');
  return errors;
}

export function sanitizeFusion(input) {
  const out = defaultFusion();
  if (!input || typeof input !== 'object') return out;
  if (Number.isInteger(input.seed) && input.seed >= 0 && input.seed <= 2 ** 31) out.seed = input.seed;
  copyFields(input.attitude, ATTITUDE_FIELDS, out.attitude);
  copyFields(input.nav, NAV_FIELDS, out.nav);
  if (typeof input.nav?.useVelocity === 'boolean') out.nav.useVelocity = input.nav.useVelocity;
  return out;
}
