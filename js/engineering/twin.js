/**
 * Integrated digital twin (Build 10, simulation only). See docs/engineering-models.md §26.
 *
 * Flies the Mission Planner route in simulation and connects the project's models:
 *   aircraft: point mass in the horizontal plane with altitude, the mission's power model
 *     P(V_air), climb and descent power, the battery's usable energy;
 *   guidance: carrot-following along each leg (look-ahead L = max(2V, 20 m)), speed changes
 *     limited to 3 m/s², turn rate
 *     limited to g tan 30° / V for winged aircraft and 45°/s for multirotors; winged aircraft
 *     hold airspeed, multirotors hold ground speed;
 *   wind: the mission wind plus Gauss–Markov gusts (τ = 5 s, σ per axis);
 *   virtual sensors: GNSS (σ 1.5 m, 5 Hz, velocity σ 0.2 m/s, course over ground above 3 m/s
 *     as a heading measurement of σ 0.2/V rad), IMU in the track frame
 *     (accelerations and turn rate with noise and gyro bias), barometer (σ 0.5 m, lag 0.5 s),
 *     power monitor (σ 2 %), camera triggers every photo spacing on survey lines;
 *   navigation: the Build 8 EKF runs on the virtual sensors and guidance uses its estimate,
 *     so navigation errors change the flown path;
 *   health: CUSUM on the power residual r = (P_meas − P_model)/P_model,
 *     S = max(0, S + r − k), alarm when S > h (k = 0.05, h = 3);
 *   link: margin from the Radio Link Laboratory budget at the current distance and height;
 *   failsafes: return to launch on low battery (energy to get home plus the mission reserve),
 *     on link loss longer than 5 s, or on a motor-health alarm; loiter (or continue) when GNSS
 *     is lost for more than 10 s.
 * Seeded and repeatable. Nothing here connects to, or commands, a real aircraft.
 */
import { createRandom } from './random.js';
import { createNavEkf } from './fusion.js';
import { pathLoss } from './link.js';

const G0 = 9.80665;

export const TWIN_FIELDS = Object.freeze({
  gust: { label: 'Gust strength (1σ per axis)', symbol: 'σ_g', unit: 'm/s', displayUnits: ['m/s', 'km/h', 'kn'], min: 0, max: 15 },
  gnssLossAt: { label: 'GNSS lost at (0 = never)', symbol: 't_GNSS', unit: 's', displayUnits: ['s', 'min'], min: 0, max: 36000 },
  gnssLossLength: { label: 'GNSS outage length', symbol: 'Δt_GNSS', unit: 's', displayUnits: ['s', 'min'], min: 0, max: 3600 },
  linkLossAt: { label: 'Radio link lost at (0 = never)', symbol: 't_link', unit: 's', displayUnits: ['s', 'min'], min: 0, max: 36000 },
  linkLossLength: { label: 'Link outage length', symbol: 'Δt_link', unit: 's', displayUnits: ['s', 'min'], min: 0, max: 3600 },
  motorFaultAt: { label: 'Motor degradation starts at (0 = never)', symbol: 't_m', unit: 's', displayUnits: ['s', 'min'], min: 0, max: 36000 },
  motorSeverity: { label: 'Extra power drawn by the degraded motor', symbol: 'ΔP/P', unit: '1', displayUnits: ['%', '1'], min: 0, max: 1 },
});
export const FAILSAFE_OPTIONS = Object.freeze({
  gnss: [{ id: 'loiter', label: 'Loiter on the estimate until GNSS returns' }, { id: 'continue', label: 'Continue on dead reckoning' }],
  link: [{ id: 'rtl', label: 'Return to launch' }, { id: 'continue', label: 'Continue the mission' }],
  motor: [{ id: 'rtl', label: 'Return to launch' }, { id: 'land', label: 'Land where it is' }, { id: 'continue', label: 'Continue the mission' }],
});
export const DEFAULT_TWIN = Object.freeze({
  seed: 12,
  gust: 1.5,
  gnssLossAt: 0,
  gnssLossLength: 30,
  linkLossAt: 0,
  linkLossLength: 20,
  motorFaultAt: 0,
  motorSeverity: 0.25,
  failsafe: { gnss: 'loiter', link: 'rtl', motor: 'rtl' },
});
export const defaultTwin = () => ({ ...DEFAULT_TWIN, failsafe: { ...DEFAULT_TWIN.failsafe }, runs: [] });

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Waypoint list from a mission plan: take-off at home, the lines in order, back home. */
export function routeFromPlan(plan) {
  const wps = [{ ...plan.home, kind: 'home' }];
  plan.lines.forEach((l, i) => {
    wps.push({ x: l.a.x, y: l.a.y, kind: i === 0 ? 'transit' : 'turn', line: i });
    wps.push({ x: l.b.x, y: l.b.y, kind: 'survey', line: i });
  });
  wps.push({ ...plan.home, kind: 'return' });
  return wps;
}

/**
 * Run the twin.
 * @param {{ plan, settings, altitude, wind:{speed, from}, usableEnergy, reserve, link, photoSpacing, gsdPerMetre, exposure, seed }} input
 */
export function simulateTwin({ plan, twin = DEFAULT_TWIN, altitude = 100, windSpeed = 0, windFrom = 0, usableEnergy = null, reserve = 0.25, link = null, photoSpacing = null, gsdPerMetre = null, exposure = 0.001, dt = 0.2, maxTime = 7200 }) {
  const s = { ...DEFAULT_TWIN, ...twin, failsafe: { ...DEFAULT_TWIN.failsafe, ...(twin?.failsafe ?? {}) } };
  const model = plan.model;
  const rng = createRandom(s.seed);
  const winged = Boolean(plan.fixedWing);
  const V = plan.speed;
  const route = routeFromPlan(plan);
  const meanWind = { x: -windSpeed * Math.sin(windFrom), y: -windSpeed * Math.cos(windFrom) }; // blowing towards
  const gust = { x: 0, y: 0 };
  const climbRate = winged && !plan.vtol ? 3 : 2;
  const descentRate = winged && !plan.vtol ? 3 : 1.5;
  const turnRateMax = winged ? (G0 * Math.tan((30 * Math.PI) / 180)) / Math.max(V, 1) : Math.PI / 4;
  const energy0 = usableEnergy ?? Infinity;
  const reserveEnergy = Number.isFinite(energy0) ? reserve * energy0 : 0;
  const budget = link ? link.settings.txPower + link.settings.txGain + link.settings.rxGain - link.settings.cableLoss : null;
  const linkMargin = (d, h) => (link ? budget - pathLoss(link.model, Math.max(d, 1), link.settings.groundHeight, Math.max(h, 0.5), link.settings.frequency).loss - link.sensitivity : Infinity);
  const inWindow = (t, at, len) => at > 0 && t >= at && t < at + len;

  // True state
  let x = plan.home.x, y = plan.home.y, h = 0;
  let chi = Math.atan2(route[1].y - y, route[1].x - x);
  let vg = { x: 0, y: 0 };
  let spd = 0; // commanded speed, ramped at 3 m/s²
  let energy = energy0;
  // Sensors and estimators
  const gyroBias = 0.004;
  const ekf = createNavEkf({ x0: [x, y, 0, 0, chi, 0], positionSigma: 1.5, accelNoise: 0.2 });
  let baro = 0;
  let cusum = 0;
  let healthAlarm = null;
  let wp = 1;
  let phase = 'takeoff';
  let mode = 'mission'; // mission | rtl | land | loiter | landed | exhausted
  let reason = null;
  let gnssLostFor = 0;
  let linkLostFor = 0;
  let sinceTrigger = Infinity;
  let loiterCentre = { x: 0, y: 0 };
  let distance = 0;
  const photos = [];
  const events = [{ t: 0, type: 'start', message: 'Take-off from home.' }];
  const timeline = [];
  let maxNavError = 0;
  let maxNavErrorGnss = 0;
  let t = 0;
  const gnssEvery = Math.round(1 / (5 * dt));
  const outEvery = Math.round(1 / dt);
  const event = (type, message) => events.push({ t, type, message });
  const startRtl = (why) => {
    if (mode === 'rtl' || mode === 'land' || mode === 'landed') return;
    mode = 'rtl';
    reason = why;
    event('failsafe', `Return to launch: ${why}.`);
  };
  let k = 0;
  while (t < maxTime) {
    k++;
    t = k * dt;
    // ---- Faults and their detection
    const gnssUp = !inWindow(t, s.gnssLossAt, s.gnssLossLength);
    const dHome = Math.hypot(x - plan.home.x, y - plan.home.y);
    const margin = linkMargin(dHome, h);
    const linkUp = margin >= 0 && !inWindow(t, s.linkLossAt, s.linkLossLength);
    gnssLostFor = gnssUp ? 0 : gnssLostFor + dt;
    linkLostFor = linkUp ? 0 : linkLostFor + dt;
    if (!gnssUp && Math.abs(gnssLostFor - dt) < 1e-9) event('fault', 'GNSS signal lost.');
    if (gnssUp && t > s.gnssLossAt && s.gnssLossAt > 0 && Math.abs(t - (s.gnssLossAt + s.gnssLossLength)) < dt / 2) event('recovery', 'GNSS signal back.');
    if (!linkUp && Math.abs(linkLostFor - dt) < 1e-9) event('fault', margin < 0 ? 'Radio link lost: out of range.' : 'Radio link lost.');
    if (linkLostFor > 5 && s.failsafe.link === 'rtl' && mode === 'mission') startRtl('radio link lost for more than 5 s');
    const motorFault = s.motorFaultAt > 0 && t >= s.motorFaultAt;
    if (motorFault && Math.abs(t - s.motorFaultAt) < dt / 2 + 1e-9) event('fault', `Motor starts to degrade (+${(s.motorSeverity * 100).toFixed(0)} % power).`);
    if (mode === 'loiter' && gnssUp) { mode = 'mission'; event('recovery', 'Mission resumed.'); }
    if (gnssLostFor > 10 && s.failsafe.gnss === 'loiter' && mode === 'mission') { mode = 'loiter'; loiterCentre = { x: ekf.x[0], y: ekf.x[1] }; event('failsafe', 'Loiter: GNSS lost for more than 10 s.'); }

    // ---- Guidance on the EKF estimate
    const est = ekf.x;
    let target = null;
    let wantAlt = altitude;
    if (mode === 'mission') {
      const a = route[wp - 1], b = route[wp];
      const ex = b.x - a.x, ey = b.y - a.y;
      const L2 = ex * ex + ey * ey || 1;
      const along = ((est[0] - a.x) * ex + (est[1] - a.y) * ey) / L2;
      const look = Math.max(2 * V, 20) / Math.sqrt(L2);
      const u = Math.min(1, Math.max(0, along) + look);
      target = { x: a.x + u * ex, y: a.y + u * ey };
      phase = h < altitude - 1 && wp === 1 ? 'takeoff' : b.kind === 'survey' ? 'survey' : b.kind === 'return' ? 'return' : b.kind === 'turn' ? 'turn' : 'transit';
      if (along >= 1 || Math.hypot(est[0] - b.x, est[1] - b.y) < Math.max(5, V * 0.5)) {
        if (b.kind === 'survey') sinceTrigger = Infinity;
        wp++;
        if (wp >= route.length) { mode = 'land'; event('info', 'Mission complete: landing at home.'); }
      }
    } else if (mode === 'rtl') {
      target = plan.home;
      phase = 'return';
      if (Math.hypot(est[0] - plan.home.x, est[1] - plan.home.y) < Math.max(8, V)) { mode = 'land'; event('info', 'Home reached: landing.'); }
    } else if (mode === 'loiter') {
      phase = 'loiter';
      // Circle of radius R about the point where loitering began (on the estimate).
      const R = Math.max(40, winged ? (1.5 * V * V) / (G0 * Math.tan((30 * Math.PI) / 180)) : 4 * V);
      const ang = Math.atan2(est[1] - loiterCentre.y, est[0] - loiterCentre.x) + 0.5;
      target = { x: loiterCentre.x + R * Math.cos(ang), y: loiterCentre.y + R * Math.sin(ang) };
    }
    if (mode === 'land') { wantAlt = 0; phase = 'land'; }
    // Altitude
    const climbing = h < wantAlt - 0.5;
    const descending = h > wantAlt + 0.5;
    h = climbing ? Math.min(wantAlt, h + climbRate * dt) : descending ? Math.max(wantAlt, h - descentRate * dt) : wantAlt;
    if (mode === 'land' && h <= 0) { mode = 'landed'; event('end', reason ? `Landed (${reason}).` : 'Landed at home.'); }
    // Wind and gusts (Gauss–Markov)
    const a = Math.exp(-dt / 5);
    gust.x = a * gust.x + Math.sqrt(1 - a * a) * rng.gaussian(s.gust);
    gust.y = a * gust.y + Math.sqrt(1 - a * a) * rng.gaussian(s.gust);
    const w = { x: meanWind.x + gust.x, y: meanWind.y + gust.y };
    // Heading and ground velocity
    const vgOld = vg;
    const chiOld = chi;
    const onGround = h <= 0.01 && mode !== 'mission';
    let airspeed = 0;
    if (target) {
      const want = Math.atan2(target.y - est[1], target.x - est[0]);
      const err = wrap(want - chi);
      chi = wrap(chi + Math.max(-turnRateMax * dt, Math.min(turnRateMax * dt, err)));
      const hover = (!winged || plan.vtol) && (phase === 'takeoff' || mode === 'land');
      spd = hover ? Math.max(0, spd - 3 * dt) : Math.min(V, spd + 3 * dt);
      if (hover && spd <= 0) {
        vg = { x: 0, y: 0 };
        airspeed = Math.hypot(w.x, w.y);
      } else if (winged && spd >= V - 1e-9) {
        // Hold airspeed: solve the wind triangle for the track χ.
        const cross = -w.x * Math.sin(chi) + w.y * Math.cos(chi);
        const alongW = w.x * Math.cos(chi) + w.y * Math.sin(chi);
        const gs = Math.max(0.5, Math.sqrt(Math.max(0, V * V - cross * cross)) + alongW);
        vg = { x: gs * Math.cos(chi), y: gs * Math.sin(chi) };
        airspeed = V;
      } else {
        // Multirotor, or a VTOL during transition: hold ground speed.
        vg = { x: spd * Math.cos(chi), y: spd * Math.sin(chi) };
        airspeed = Math.hypot(vg.x - w.x, vg.y - w.y);
      }
    } else {
      vg = { x: 0, y: 0 };
    }
    if (onGround || mode === 'landed' || mode === 'exhausted') vg = { x: 0, y: 0 };
    x += vg.x * dt;
    y += vg.y * dt;
    distance += Math.hypot(vg.x, vg.y) * dt;
    // Power and energy
    let P;
    if (mode === 'landed' || mode === 'exhausted') P = 0;
    else if (climbing) P = model.climbPower(climbRate, V);
    else if (descending) P = model.descentPower(descentRate);
    else P = model.power(Math.max(airspeed, winged ? V : 0));
    const Pmodel = P;
    if (motorFault && P > 0) P *= 1 + s.motorSeverity;
    energy -= P * dt;
    // ---- Virtual sensors
    const gs = Math.hypot(vg.x, vg.y);
    const gsOld = Math.hypot(vgOld.x, vgOld.y);
    const turn = wrap(chi - chiOld) / dt;
    const imu = { fwd: (gs - gsOld) / dt + rng.gaussian(0.15), left: gs * turn + rng.gaussian(0.15), rate: turn + gyroBias + rng.gaussian(0.003) };
    ekf.predict(imu.fwd, imu.left, imu.rate, dt);
    if (k % gnssEvery === 0 && gnssUp) {
      const gv = { x: vg.x + rng.gaussian(0.2), y: vg.y + rng.gaussian(0.2) };
      ekf.update([x + rng.gaussian(1.5), y + rng.gaussian(1.5), gv.x, gv.y], { position: 1.5, velocity: 0.2 });
      const sp = Math.hypot(gv.x, gv.y);
      if (sp > 3) ekf.updateHeading(Math.atan2(gv.y, gv.x), 0.2 / sp); // course over ground
    }
    baro += (dt / (0.5 + dt)) * (h + rng.gaussian(0.5) - baro);
    const Pmeas = P * (1 + rng.gaussian(0.02));
    // Health: CUSUM on the power residual
    if (Pmodel > 0 && !healthAlarm && mode !== 'landed') {
      cusum = Math.max(0, cusum + (Pmeas - Pmodel) / Pmodel - 0.05);
      if (cusum > 3) {
        healthAlarm = t;
        event('alarm', `Motor-health alarm: power ${(((Pmeas - Pmodel) / Pmodel) * 100).toFixed(0)} % above the model.`);
        if (s.failsafe.motor === 'rtl') startRtl('motor-health alarm');
        else if (s.failsafe.motor === 'land' && mode !== 'landed') { mode = 'land'; reason = 'motor-health alarm'; event('failsafe', 'Land now: motor-health alarm.'); }
      }
    }
    // Battery failsafe: energy to fly home plus the reserve
    if (Number.isFinite(energy0) && (mode === 'mission' || mode === 'loiter')) {
      const home = Math.hypot(est[0] - plan.home.x, est[1] - plan.home.y);
      const pCruise = model.power(V);
      const need = (home / Math.max(V * 0.7, 1)) * pCruise + (h / descentRate) * model.descentPower(descentRate) + reserveEnergy;
      if (energy < need) startRtl('battery low (energy to return home plus the reserve)');
    }
    if (energy <= 0 && mode !== 'landed' && mode !== 'exhausted') { mode = 'exhausted'; energy = 0; event('end', 'Battery exhausted in flight.'); }
    // Camera
    if (photoSpacing && phase === 'survey' && mode === 'mission') {
      sinceTrigger += gs * dt;
      if (sinceTrigger >= photoSpacing) {
        sinceTrigger = 0;
        const gsd = gsdPerMetre ? gsdPerMetre * h : null;
        photos.push({ t, x, y, alt: h, gsd, blur: gsd ? (gs * exposure) / gsd : null });
      }
    }
    const navError = Math.hypot(est[0] - x, est[1] - y);
    maxNavError = Math.max(maxNavError, navError);
    if (gnssUp) maxNavErrorGnss = Math.max(maxNavErrorGnss, navError);
    if (k % outEvery === 0 || mode === 'landed' || mode === 'exhausted') {
      timeline.push({ t, x, y, ekfX: ekf.x[0], ekfY: ekf.x[1], alt: h, baro, airspeed, groundSpeed: gs, power: Pmeas, energy: Number.isFinite(energy) ? energy : null, soc: Number.isFinite(energy0) ? energy / energy0 : null, linkMargin: Number.isFinite(margin) ? margin : null, linkUp, gnssUp, navError, cusum, phase, mode, wind: Math.hypot(w.x, w.y) });
    }
    if (mode === 'landed' || mode === 'exhausted') break;
  }
  if (t >= maxTime) event('end', 'Simulation time limit reached.');
  const plannedPhotos = plan.photos ?? null;
  const outcome = mode === 'exhausted' ? 'battery-exhausted' : mode !== 'landed' ? 'timeout' : wp >= route.length && !reason ? 'completed' : 'returned-early';
  return {
    status: 'ok',
    settings: s,
    route,
    timeline,
    events,
    photos,
    summary: {
      outcome,
      reason,
      duration: t,
      distance,
      energyUsed: Number.isFinite(energy0) ? energy0 - energy : null,
      socEnd: Number.isFinite(energy0) ? energy / energy0 : null,
      photos: photos.length,
      plannedPhotos,
      maxNavError,
      maxNavErrorGnss,
      healthAlarm,
      linesFlown: Math.max(0, Math.floor((wp - 1) / 2)),
      lines: plan.lines.length,
    },
  };
}

const q = (symbol, label, value, unit, displayUnit) => ({ symbol, label, value, unit, ...(displayUnit ? { displayUnit } : {}) });
const OUTCOME = { completed: 'Mission completed and landed at home', 'returned-early': 'Returned early', 'battery-exhausted': 'Battery exhausted in flight', timeout: 'Simulation time limit reached' };
export const outcomeLabel = (o) => OUTCOME[o] ?? o;

/** Run the twin for a project; returns the run plus derived values and checks. */
export function analyseTwin({ twin, plan, mission, propulsion, link, payload }) {
  if (!plan || plan.status !== 'ok' || !plan.model || !plan.lines?.length) return { status: 'no-plan', checks: [], derived: [], notes: ['Plan a mission (with Propulsion & Energy complete) to fly it in the twin.'] };
  const g = payload?.status === 'ok' ? payload.geometry : null;
  const altitude = mission.settings.altitude;
  const run = simulateTwin({
    plan,
    twin,
    altitude,
    windSpeed: mission.settings.windSpeed,
    windFrom: mission.settings.windFrom,
    usableEnergy: propulsion?.battery?.usableEnergy ?? null,
    reserve: mission.settings.reserve,
    link: link?.status === 'ok' ? link : null,
    photoSpacing: g?.photoSpacing ?? null,
    gsdPerMetre: g ? g.gsd / altitude : null,
    exposure: payload?.settings?.exposureTime ?? 0.001,
  });
  const sm = run.summary;
  const checks = [];
  const sim = 'simulation';
  if (sm.outcome === 'battery-exhausted') checks.push({ id: 'DT-BAT-001', severity: 'error', title: 'The battery ran out in flight', message: 'The aircraft would come down before reaching home. Shorten the mission, add battery or raise the reserve.', equation: '', inputs: [], assumptions: [], provenance: sim });
  if (sm.outcome === 'returned-early') checks.push({ id: 'DT-RTL-001', severity: 'warning', title: 'The mission was not completed', message: `A failsafe brought the aircraft home: ${sm.reason}. ${sm.linesFlown} of ${sm.lines} lines were flown.`, equation: '', inputs: [], assumptions: [], provenance: sim });
  if (sm.maxNavErrorGnss > 10) checks.push({ id: 'DT-NAV-001', severity: 'warning', title: 'Large navigation error with GNSS available', message: `The estimate was up to ${sm.maxNavErrorGnss.toFixed(1)} m off while GNSS was available. Check gusts and turn rates.`, equation: '', inputs: [], assumptions: [], provenance: sim });
  if (sm.plannedPhotos && sm.outcome === 'completed' && sm.photos < 0.9 * sm.plannedPhotos) checks.push({ id: 'DT-CAM-001', severity: 'warning', title: 'Fewer photos than planned', message: `${sm.photos} photos against about ${sm.plannedPhotos} planned: lines were cut short or flown too fast for the camera.`, equation: '', inputs: [], assumptions: [], provenance: sim });
  const derived = [
    { id: 'dt-time', label: 'Simulated flight time', symbol: 't', value: sm.duration, unit: 's', displayUnit: 'min', equation: 'time from take-off to landing', inputs: [], provenance: sim, note: outcomeLabel(sm.outcome) },
    ...(sm.energyUsed !== null ? [{ id: 'dt-energy', label: 'Energy used', symbol: 'E', value: sm.energyUsed, unit: 'J', displayUnit: 'Wh', equation: 'E = Σ P Δt', inputs: [q('E_planned', 'Mission plan estimate', plan.energy, 'J', 'Wh')], provenance: sim }, { id: 'dt-soc', label: 'Battery left on landing', symbol: 'SoC', value: sm.socEnd, unit: '1', displayUnit: '%', equation: 'E_left / E_usable', inputs: [], provenance: sim }] : []),
    { id: 'dt-distance', label: 'Distance flown', symbol: 'd', value: sm.distance, unit: 'm', displayUnit: 'km', equation: 'd = Σ |V_g| Δt', inputs: [], provenance: sim },
    { id: 'dt-photos', label: 'Photos taken', symbol: 'N_p', value: sm.photos, unit: '1', equation: 'one every photo spacing on survey lines', inputs: [q('N_plan', 'Planned', sm.plannedPhotos ?? NaN, '1')], provenance: sim },
    { id: 'dt-nav', label: 'Worst navigation error', symbol: 'e_max', value: sm.maxNavError, unit: 'm', displayUnit: 'm', equation: 'max |p̂_EKF − p|', inputs: [], provenance: sim },
  ];
  return { status: 'ok', run, checks, derived, notes: ['Simulation only: the twin never connects to, or commands, a real aircraft.'] };
}

/** Short record of a run, for saving in the project. */
export function runRecord(result, { appVersion, at = new Date().toISOString(), label = '' } = {}) {
  const sm = result.run.summary;
  const s = result.run.settings;
  return { id: `run-${at.replace(/[^0-9]/g, '').slice(0, 14)}-${s.seed}`, at, appVersion, label: label.slice(0, 80), seed: s.seed, outcome: sm.outcome, reason: sm.reason, duration: sm.duration, distance: sm.distance, energyUsed: sm.energyUsed, socEnd: sm.socEnd, photos: sm.photos, maxNavError: sm.maxNavError, events: result.run.events.length, faults: { gnssLossAt: s.gnssLossAt, linkLossAt: s.linkLossAt, motorFaultAt: s.motorFaultAt, gust: s.gust } };
}

/** Timeline as CSV (one row per second). */
export function timelineCsv(run) {
  const cols = ['t', 'x', 'y', 'ekfX', 'ekfY', 'alt', 'baro', 'airspeed', 'groundSpeed', 'power', 'soc', 'linkMargin', 'linkUp', 'gnssUp', 'navError', 'cusum', 'phase', 'mode', 'wind'];
  const fmt = (v) => (v === null || v === undefined ? '' : typeof v === 'number' ? (Number.isInteger(v) ? String(v) : v.toFixed(4)) : String(v));
  return [cols.join(','), ...run.timeline.map((r) => cols.map((c) => fmt(r[c])).join(','))].join('\n');
}

export function validateTwin(data) {
  const errors = [];
  if (!data || typeof data !== 'object') return ['modules.twin must be an object'];
  for (const [k, f] of Object.entries(TWIN_FIELDS)) {
    const v = data[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < f.min || v > f.max) errors.push(`modules.twin: ${f.label} must be between ${f.min} and ${f.max}`);
  }
  if (!Number.isInteger(data.seed) || data.seed < 0 || data.seed > 2 ** 31) errors.push('modules.twin.seed must be a non-negative integer');
  for (const [k, opts] of Object.entries(FAILSAFE_OPTIONS)) if (!opts.some((o) => o.id === data.failsafe?.[k])) errors.push(`modules.twin.failsafe.${k} is not a known option`);
  if (!Array.isArray(data.runs) || data.runs.length > 20) errors.push('modules.twin.runs must be a list of at most 20 runs');
  return errors;
}

export function sanitizeTwin(input) {
  const out = defaultTwin();
  if (!input || typeof input !== 'object') return out;
  for (const [k, f] of Object.entries(TWIN_FIELDS)) {
    const v = input[k];
    if (typeof v === 'number' && Number.isFinite(v) && v >= f.min && v <= f.max) out[k] = v;
  }
  if (Number.isInteger(input.seed) && input.seed >= 0 && input.seed <= 2 ** 31) out.seed = input.seed;
  for (const [k, opts] of Object.entries(FAILSAFE_OPTIONS)) if (opts.some((o) => o.id === input.failsafe?.[k])) out.failsafe[k] = input.failsafe[k];
  if (Array.isArray(input.runs)) out.runs = input.runs.filter((r) => r && typeof r === 'object' && typeof r.id === 'string' && typeof r.outcome === 'string').slice(-20).map((r) => JSON.parse(JSON.stringify(r)));
  return out;
}
