/**
 * Mission Planner (Build 7): survey patterns, mission energy and export.
 * See docs/engineering-models.md §16.
 *
 *  - Area: a rotated rectangle (centre, width, length, rotation) or a polygon of lat/lon
 *    points, mapped to a local east–north plane (equirectangular, fine for areas of a few km).
 *  - Survey ("lawn-mower") lines at the camera's line spacing, along the chosen heading or
 *    the longest edge, clipped to the polygon and flown in alternating directions.
 *  - Wind triangle per leg. Fixed wings fly at constant airspeed; multirotors at constant
 *    ground speed.
 *  - Electrical power at each airspeed:
 *      fixed wing  P = P_req(V)/η + P_av, with P_req from the drag polar and η from the
 *                  cruise operating point;
 *      multirotor  P = (T v_i + D V)/η_h + P_av, with T = √(W² + D²),
 *                  v_i = T / (2ρA√(V² + v_i²)) (Glauert) and η_h from the hover point.
 *  - Phases: climb, transit out, survey lines, turns, transit back, descent; energy with a
 *    reserve against the battery's usable energy.
 *  - Exports: QGroundControl .plan (JSON, MAVLink mission items) and KML for Google Earth.
 * Planning aid only: check airspace, permissions and the plan in your ground station.
 */
import { G0, isa } from './atmosphere.js';
import { powerRequired } from './aerodynamics.js';

const R_EARTH = 6371008.8;
const DEG = Math.PI / 180;

export const MISSION_FIELDS = Object.freeze({
  altitude: { label: 'Flight height above ground', symbol: 'H', unit: 'm', displayUnits: ['m', 'ft'], min: 2, max: 5000, help: 'Many rules (e.g. India’s Drone Rules 2021 green zones) allow routine flight up to about 120 m (400 ft) AGL; check yours.' },
  speed: { label: 'Survey speed (blank = cruise-speed target)', symbol: 'V', unit: 'm/s', displayUnits: ['m/s', 'km/h'], min: 0.5, max: 80, optional: true },
  width: { label: 'Area width', symbol: 'a', unit: 'm', displayUnits: ['m', 'km'], min: 10, max: 50000 },
  length: { label: 'Area length', symbol: 'b', unit: 'm', displayUnits: ['m', 'km'], min: 10, max: 50000 },
  rotation: { label: 'Area rotation (clockwise from north)', symbol: 'θ_a', unit: 'rad', displayUnits: ['deg'], min: -Math.PI, max: Math.PI },
  heading: { label: 'Line direction (blank = along the longest side)', symbol: 'ψ_l', unit: 'rad', displayUnits: ['deg'], min: -Math.PI, max: Math.PI, optional: true },
  lineSpacing: { label: 'Line spacing without a camera', symbol: 'd_l', unit: 'm', displayUnits: ['m'], min: 1, max: 5000, help: 'Used only when no camera is chosen in the Payload Laboratory.' },
  windSpeed: { label: 'Wind speed at flight height', symbol: 'V_w', unit: 'm/s', displayUnits: ['m/s', 'km/h'], min: 0, max: 40 },
  windFrom: { label: 'Wind from (direction)', symbol: 'ψ_w', unit: 'rad', displayUnits: ['deg'], min: 0, max: 2 * Math.PI, help: 'Meteorological convention: where the wind blows from, clockwise from north (270° = westerly).' },
  reserve: { label: 'Energy reserve', symbol: 'r', unit: '1', displayUnits: ['%', '1'], min: 0, max: 0.8, help: 'Kept unused for safety; 20–30 % is common.' },
  homeOffset: { label: 'Take-off point distance from the area', symbol: 'd_h', unit: 'm', displayUnits: ['m', 'km'], min: 0, max: 50000 },
});

export const DEFAULT_MISSION = Object.freeze({
  area: { mode: 'rectangle', centre: { lat: 28.58, lon: 77.21 }, points: [] },
  settings: { altitude: 100, speed: null, width: 300, length: 400, rotation: 0, heading: null, lineSpacing: 30, windSpeed: 0, windFrom: 270 * DEG, reserve: 0.25, homeOffset: 50 },
  autopilot: 'ardupilot',
});
export const defaultMission = () => structuredClone(DEFAULT_MISSION);

// ---- Geometry ------------------------------------------------------------------------------

export function localFrame(lat0, lon0) {
  const k = Math.cos(lat0 * DEG);
  return {
    toXY: ({ lat, lon }) => ({ x: (lon - lon0) * DEG * R_EARTH * k, y: (lat - lat0) * DEG * R_EARTH }),
    toLL: ({ x, y }) => ({ lat: lat0 + y / (DEG * R_EARTH), lon: lon0 + x / (DEG * R_EARTH * k) }),
  };
}

/** Rotate (x, y) by a heading ψ (clockwise from north) into a frame whose +X is along ψ. */
const toAlong = (p, psi) => ({ x: p.x * Math.sin(psi) + p.y * Math.cos(psi), y: -p.x * Math.cos(psi) + p.y * Math.sin(psi) });
const fromAlong = (p, psi) => ({ x: p.x * Math.sin(psi) - p.y * Math.cos(psi), y: p.x * Math.cos(psi) + p.y * Math.sin(psi) });

export function polygonArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}

/** The survey polygon in local metres, and the frame used. */
export function missionPolygon(mission) {
  const s = mission.settings;
  if (mission.area.mode === 'polygon' && mission.area.points.length >= 3) {
    const pts = mission.area.points;
    const lat0 = pts.reduce((a, p) => a + p.lat, 0) / pts.length;
    const lon0 = pts.reduce((a, p) => a + p.lon, 0) / pts.length;
    const frame = localFrame(lat0, lon0);
    return { frame, origin: { lat: lat0, lon: lon0 }, local: pts.map(frame.toXY) };
  }
  const c = mission.area.centre;
  const frame = localFrame(c.lat, c.lon);
  const hw = s.width / 2;
  const hl = s.length / 2;
  // Corners with "length" along the rotation heading.
  const local = [
    { x: -hw, y: -hl },
    { x: hw, y: -hl },
    { x: hw, y: hl },
    { x: -hw, y: hl },
  ].map((p) => ({ x: p.x * Math.cos(s.rotation) + p.y * Math.sin(s.rotation), y: -p.x * Math.sin(s.rotation) + p.y * Math.cos(s.rotation) }));
  return { frame, origin: { ...c }, local };
}

/** Heading of the longest edge (clockwise from north). */
export function longestEdgeHeading(pts) {
  let best = 0;
  let heading = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    const L = Math.hypot(q.x - p.x, q.y - p.y);
    if (L > best) {
      best = L;
      heading = Math.atan2(q.x - p.x, q.y - p.y);
    }
  }
  return heading;
}

/**
 * Lawn-mower lines inside a polygon (local metres).
 * @returns {Array<{ a: {x,y}, b: {x,y} }>} in flying order, alternating direction
 */
export function surveyLines(polygon, spacing, heading) {
  const P = polygon.map((p) => toAlong(p, heading));
  const ys = P.map((p) => p.y);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);
  const n = Math.max(1, Math.ceil((yMax - yMin) / spacing));
  const start = yMin + ((yMax - yMin) - (n - 1) * spacing) / 2;
  const lines = [];
  for (let i = 0; i < n && i < 2000; i += 1) {
    const y = start + i * spacing;
    const xs = [];
    for (let k = 0; k < P.length; k += 1) {
      const p = P[k];
      const q = P[(k + 1) % P.length];
      if ((p.y <= y && q.y > y) || (q.y <= y && p.y > y)) xs.push(p.x + ((y - p.y) / (q.y - p.y)) * (q.x - p.x));
    }
    xs.sort((u, v) => u - v);
    // For concave shapes, take the outermost pair (one pass per line; fly over gaps).
    if (xs.length >= 2) {
      const a = { x: xs[0], y };
      const b = { x: xs[xs.length - 1], y };
      lines.push(lines.length % 2 === 0 ? { a, b } : { a: b, b: a });
    }
  }
  return lines.map((l) => ({ a: fromAlong(l.a, heading), b: fromAlong(l.b, heading) }));
}

// ---- Wind and power --------------------------------------------------------------------------

/** Wind vector (east, north) for wind *from* ψ_w. */
export const windVector = (speed, from) => ({ x: -speed * Math.sin(from), y: -speed * Math.cos(from) });

/**
 * Wind triangle on a track of heading ψ.
 * mode 'airspeed': given airspeed Va → ground speed (null if the wind is too strong).
 * mode 'ground': given ground speed Vg → airspeed needed.
 */
export function windTriangle(track, wind, { airspeed = null, groundSpeed = null }) {
  const t = { x: Math.sin(track), y: Math.cos(track) };
  const along = wind.x * t.x + wind.y * t.y;
  const cross = -wind.x * t.y + wind.y * t.x;
  if (airspeed !== null) {
    if (airspeed <= Math.abs(cross)) return null;
    const vg = Math.sqrt(airspeed * airspeed - cross * cross) + along;
    return vg > 0.1 ? { groundSpeed: vg, airspeed, crab: Math.asin(-cross / airspeed) } : null;
  }
  const va = Math.hypot(groundSpeed - along, cross);
  return { groundSpeed, airspeed: va, crab: Math.atan2(-cross, groundSpeed - along) };
}

/** Glauert induced velocity for thrust T at forward speed V (level flight, small tilt). */
export function inducedVelocity(T, rho, A, V) {
  const vh = Math.sqrt(T / (2 * rho * A));
  let vi = vh;
  for (let i = 0; i < 60; i += 1) {
    const next = (T / (2 * rho * A)) / Math.sqrt(V * V + vi * vi);
    vi = 0.5 * vi + 0.5 * next;
  }
  return vi;
}

/** Builds P(Va) for this design. Returns null when the propulsion data are missing. */
export function powerModel({ geometry, propulsion, aero, mass, altitude }) {
  const rho = isa(altitude).density;
  const W = mass * G0;
  const avionics = propulsion?.avionicsPower ?? 0;
  if (aero && propulsion?.cruise) {
    const c = propulsion.cruise;
    const propulsive = Math.max(c.totalPower - avionics, 1e-6);
    const eta = Math.min(0.9, Math.max(0.05, (c.thrust * c.speed) / propulsive));
    const stall = Math.sqrt((2 * W) / (rho * aero.S * aero.clMaxWing));
    return {
      kind: 'fixed-wing',
      eta,
      minSpeed: 1.2 * stall,
      power: (V) => powerRequired(aero, W, rho, Math.max(V, 1.2 * stall)).power / eta + avionics,
      // VTOL climbs and descends in hover; a fixed wing climbs on the wing.
      climbPower: propulsion.hover ? (rate) => propulsion.hover.totalPower + (W * rate) / 0.5 : (rate, V) => powerRequired(aero, W, rho, V).power / eta + (W * rate) / eta + avionics,
      descentPower: propulsion.hover ? () => 0.8 * propulsion.hover.totalPower : () => avionics + 0.15 * (c.totalPower - avionics),
      hoverPower: propulsion.hover ? propulsion.hover.totalPower : null,
      vtol: Boolean(propulsion.hover),
    };
  }
  if (propulsion?.hover) {
    const lift = (geometry.rotors ?? []).filter((r) => r.axis === 'z' && r.role !== 'cruise');
    const A = lift.reduce((s, r) => s + (Math.PI / 4) * r.diameter ** 2, 0) * (propulsion.hover.coaxial ? 0.5 : 1);
    const ph = Math.max(propulsion.hover.totalPower - avionics, 1e-6);
    const ideal = W ** 1.5 / Math.sqrt(2 * rho * A);
    const etaH = Math.min(0.9, Math.max(0.1, ideal / ph));
    const body = geometry.body ?? { diameter: 0.15, height: 0.08 };
    const cda = 1.0 * body.diameter * body.height + 0.03 * A + (geometry.wing ? 0.02 * geometry.wing.span * geometry.wing.mac : 0);
    const rotorPower = (V) => {
      const D = 0.5 * rho * cda * V * V;
      const T = Math.hypot(W, D);
      const vi = inducedVelocity(T, rho, A, V);
      return (T * vi + D * V) / etaH;
    };
    return {
      kind: 'multirotor',
      eta: etaH,
      dragArea: cda,
      minSpeed: 0,
      power: (V) => rotorPower(V) + avionics,
      climbPower: (rate) => rotorPower(0) + (W * rate) / etaH + avionics,
      descentPower: () => 0.8 * rotorPower(0) + avionics,
      hoverPower: propulsion.hover.totalPower,
    };
  }
  return null;
}

/** Best-range and best-endurance airspeeds by scanning P(V). */
export function bestSpeeds(model, vMax = 40) {
  let bestE = null;
  let bestR = null;
  for (let V = Math.max(model.minSpeed, 0.5); V <= vMax; V += 0.25) {
    const P = model.power(V);
    if (!bestE || P < bestE.power) bestE = { speed: V, power: P };
    if (!bestR || P / V < bestR.energyPerMetre) bestR = { speed: V, power: P, energyPerMetre: P / V };
  }
  return { endurance: bestE, range: bestR };
}

// ---- Plan ------------------------------------------------------------------------------------

/**
 * @param {{ mission, payloadResult, geometry, propulsion, aero, mass, requirements }} input
 *  payloadResult: analysePayload() (line and photo spacing, camera interval).
 */
export function planMission({ mission, payloadResult, geometry, propulsion, aero, mass, requirements = {} }) {
  const checks = [];
  const derived = [];
  const notes = [];
  const s = mission.settings;
  const poly = missionPolygon(mission);
  const area = polygonArea(poly.local);
  const camera = payloadResult?.status === 'ok' ? payloadResult : null;
  const spacing = camera ? camera.geometry.lineSpacing : s.lineSpacing;
  const heading = typeof s.heading === 'number' ? s.heading : longestEdgeHeading(poly.local);
  const lines = surveyLines(poly.local, spacing, heading);
  // Winged aircraft (fixed wing and VTOL) fly the survey on the wing.
  const fixedWing = Boolean(aero && propulsion?.cruise);
  const vtol = fixedWing && Boolean(propulsion?.hover);
  const cruiseTarget = requirements.cruiseSpeed?.value;
  const speed = s.speed ?? cruiseTarget ?? (fixedWing ? 15 : 8);
  const model = powerModel({ geometry, propulsion, aero, mass, altitude: requirements.operatingAltitude?.value ?? 0 });
  const result = { status: 'ok', polygon: poly, area, spacing, heading, lines, speed, fixedWing, vtol, model, checks, derived, notes };
  if (!lines.length) return { ...result, status: 'no-lines' };

  // Home: offset from the first line start, against its direction.
  const first = lines[0];
  const dir = Math.atan2(first.b.x - first.a.x, first.b.y - first.a.y);
  const home = { x: first.a.x - s.homeOffset * Math.sin(dir), y: first.a.y - s.homeOffset * Math.cos(dir) };
  result.home = home;
  const wind = windVector(s.windSpeed, s.windFrom);
  const turnRadius = fixedWing ? (speed * speed) / (G0 * Math.tan(30 * DEG)) : 0;
  const legs = [];
  const addLeg = (kind, a, b) => {
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1e-6) return;
    const track = Math.atan2(b.x - a.x, b.y - a.y);
    const w = fixedWing ? windTriangle(track, wind, { airspeed: speed }) : windTriangle(track, wind, { groundSpeed: speed });
    legs.push({ kind, a, b, length: L, track, ...(w ?? { groundSpeed: null, airspeed: null }) });
  };
  addLeg('transit', home, lines[0].a);
  lines.forEach((l, i) => {
    addLeg('survey', l.a, l.b);
    if (i < lines.length - 1) addLeg('turn', l.b, lines[i + 1].a);
  });
  addLeg('transit', lines[lines.length - 1].b, home);
  result.legs = legs;

  const impossible = legs.some((l) => l.groundSpeed === null);
  if (impossible) {
    checks.push({ id: 'MS-WIND-001', severity: 'error', title: 'The wind is too strong to fly this pattern', message: `With ${s.windSpeed.toFixed(1)} m/s of wind the aircraft cannot hold some of the tracks at ${speed.toFixed(1)} m/s airspeed. Fly faster, wait for calmer weather, or turn the lines into the wind.`, equation: 'V_a > |V_w,cross| and V_g > 0', inputs: [], assumptions: [], provenance: 'analytical' });
    return { ...result, status: 'wind' };
  }
  // Time and energy per phase
  const climbRate = fixedWing && !vtol ? 3 : 2;
  const descentRate = fixedWing && !vtol ? 3 : 1.5;
  const climbTime = s.altitude / climbRate;
  const descentTime = s.altitude / descentRate;
  const turnTime = (l) => (fixedWing ? Math.max(l.length, Math.PI * Math.max(turnRadius, spacing / 2)) / l.groundSpeed : l.length / l.groundSpeed + (2 * speed) / 2 + 2);
  const phases = { climb: { time: climbTime, energy: 0 }, transit: { time: 0, energy: 0, distance: 0 }, survey: { time: 0, energy: 0, distance: 0 }, turn: { time: 0, energy: 0, distance: 0 }, descent: { time: descentTime, energy: 0 } };
  let maxAirspeed = 0;
  for (const l of legs) {
    const t = l.kind === 'turn' ? turnTime(l) : l.length / l.groundSpeed;
    const P = model ? model.power(l.airspeed) : 0;
    phases[l.kind].time += t;
    phases[l.kind].energy += P * t;
    phases[l.kind].distance += l.length;
    maxAirspeed = Math.max(maxAirspeed, l.airspeed);
  }
  if (model) {
    phases.climb.energy = model.climbPower(climbRate, speed) * climbTime;
    phases.descent.energy = model.descentPower() * descentTime;
  }
  const time = Object.values(phases).reduce((a, p) => a + p.time, 0);
  const energy = Object.values(phases).reduce((a, p) => a + p.energy, 0);
  const usable = propulsion?.battery?.usableEnergy ?? null;
  const available = usable !== null ? usable * (1 - s.reserve) : null;
  const flights = available ? Math.max(1, Math.ceil(energy / available)) : null;
  const photos = camera ? Math.ceil(phases.survey.distance / camera.geometry.photoSpacing) + lines.length : null;
  Object.assign(result, { phases, time, energy, usable, available, flights, photos, maxAirspeed, turnRadius, wind });
  if (model) Object.assign(result, { best: bestSpeeds(model, Math.max(30, speed * 2)) });

  derived.push(
    { id: 'ms-area', label: 'Survey area', symbol: 'A', value: area, unit: 'm²', displayUnit: area > 2e5 ? 'km²' : 'm²', equation: 'Shoelace formula on the local plane', inputs: [], provenance: 'analytical' },
    { id: 'ms-lines', label: 'Number of flight lines', symbol: 'n_l', value: lines.length, unit: '1', equation: 'n = ⌈ width across lines / d_l ⌉', inputs: [{ symbol: 'd_l', label: 'Line spacing', value: spacing, unit: 'm' }], provenance: 'analytical' },
    { id: 'ms-distance', label: 'Total flight distance', symbol: 'd', value: phases.survey.distance + phases.turn.distance + phases.transit.distance, unit: 'm', displayUnit: 'km', equation: 'Σ leg lengths', inputs: [], provenance: 'analytical' },
    { id: 'ms-time', label: 'Mission time', symbol: 't', value: time, unit: 's', displayUnit: 'min', equation: 'Σ climb, transit, lines, turns, descent', inputs: [], provenance: 'conceptual-estimate', assumptions: [`Climb ${climbRate} m/s, descent ${descentRate} m/s; ${fixedWing ? `turns at 30° bank (radius ${turnRadius.toFixed(0)} m)` : 'stop-and-turn at each line end (≈ 2 s + deceleration)'}.`] },
    { id: 'ms-energy', label: 'Mission energy', symbol: 'E', value: energy, unit: 'J', displayUnit: 'Wh', equation: 'E = Σ P(V_air) t per phase', inputs: [], provenance: 'conceptual-estimate', assumptions: [fixedWing ? 'P = P_req(V)/η + P_avionics (drag polar; η from the cruise operating point).' : 'P = (T v_i + D V)/η_h + P_avionics (Glauert forward flight; η_h from the hover operating point).'] },
  );
  if (photos !== null) derived.push({ id: 'ms-photos', label: 'Photos', symbol: 'N', value: photos, unit: '1', equation: 'N = d_survey / d_p + one per line', inputs: [], provenance: 'analytical' });
  if (flights !== null) derived.push({ id: 'ms-flights', label: 'Flights (battery packs) needed', symbol: 'n_f', value: flights, unit: '1', equation: 'n = ⌈ E / (E_usable (1 − r)) ⌉', inputs: [{ symbol: 'E_usable', label: 'Usable battery energy', value: usable, unit: 'J', displayUnit: 'Wh' }, { symbol: 'r', label: 'Reserve', value: s.reserve, unit: '1', displayUnit: '%' }], provenance: 'conceptual-estimate' });
  if (result.best) derived.push(
    { id: 'ms-v-range', label: 'Best-range airspeed', symbol: 'V_br', value: result.best.range.speed, unit: 'm/s', equation: 'min P(V)/V', inputs: [], provenance: 'conceptual-estimate' },
    { id: 'ms-v-end', label: 'Best-endurance airspeed', symbol: 'V_be', value: result.best.endurance.speed, unit: 'm/s', equation: 'min P(V)', inputs: [], provenance: 'conceptual-estimate' },
  );

  if (!model) notes.push('Energy is not estimated: complete Propulsion & Energy (battery, motor) first.');
  if (available !== null && energy > available) {
    checks.push({ id: 'MS-ENERGY-001', severity: flights > 1 ? 'warning' : 'error', title: 'One battery is not enough for this mission', message: `The mission needs ${(energy / 3600).toFixed(0)} Wh; one battery gives ${(available / 3600).toFixed(0)} Wh after the ${(s.reserve * 100).toFixed(0)} % reserve. Split it into ${flights} flights, shrink the area, fly higher (wider lines) or carry more battery.`, equation: 'E ≤ E_usable (1 − r)', inputs: [], assumptions: [], provenance: 'conceptual-estimate' });
  }
  const maxWind = requirements.maxWindSpeed?.value;
  if (typeof maxWind === 'number' && s.windSpeed > maxWind) checks.push({ id: 'MS-WIND-002', severity: 'warning', title: 'Wind above the design limit', message: `The planned wind (${s.windSpeed.toFixed(1)} m/s) is above the ${maxWind.toFixed(1)} m/s wind target in Mission & targets.`, equation: 'V_w ≤ V_w,max', inputs: [], assumptions: [], provenance: 'user-input' });
  if (fixedWing && model && speed < model.minSpeed) checks.push({ id: 'MS-SPD-001', severity: 'error', title: 'Survey speed is too close to stall', message: `Fly at least ${model.minSpeed.toFixed(1)} m/s (1.2 × stall).`, equation: 'V ≥ 1.2 V_s', inputs: [], assumptions: [], provenance: 'conceptual-estimate' });
  if (!fixedWing && maxAirspeed > 0 && model?.kind === 'multirotor') {
    const tilt = Math.atan((0.5 * isa(0).density * model.dragArea * maxAirspeed ** 2) / (mass * G0));
    if (tilt > 35 * DEG) checks.push({ id: 'MS-TILT-001', severity: 'warning', title: 'Steep tilt needed into the wind', message: `Holding ${speed.toFixed(1)} m/s ground speed needs up to ${maxAirspeed.toFixed(1)} m/s airspeed and about ${(tilt / DEG).toFixed(0)}° of tilt.`, equation: 'tan φ = D / W', inputs: [], assumptions: [], provenance: 'conceptual-estimate' });
  }
  if (s.altitude > 120) checks.push({ id: 'MS-ALT-001', severity: 'info', title: 'Above 120 m (400 ft) above ground', message: 'Many regulations, including the green-zone limit of India’s Drone Rules 2021, cap routine flights at about 120 m AGL. Check the current rules and the airspace map (e.g. Digital Sky) for your site.', equation: 'H ≤ 120 m (typical rule)', inputs: [], assumptions: [], provenance: 'user-input' });
  if (camera && lines.length > 0) {
    const legSpeeds = legs.filter((l) => l.kind === 'survey').map((l) => l.groundSpeed);
    const fastest = Math.max(...legSpeeds);
    const interval = camera.geometry.photoSpacing / fastest;
    if (interval < camera.camera.specs.minInterval) checks.push({ id: 'MS-CAM-001', severity: 'error', title: 'Downwind lines are too fast for the camera', message: `With the tailwind the ground speed reaches ${fastest.toFixed(1)} m/s, needing a photo every ${interval.toFixed(2)} s; the camera needs ${camera.camera.specs.minInterval} s. Fly slower or turn the lines across the wind.`, equation: 'd_p / V_g ≥ t_min', inputs: [], assumptions: [], provenance: 'analytical' });
  }
  return result;
}

// ---- Exports -----------------------------------------------------------------------------------

/**
 * QGroundControl .plan (JSON, plan file version 1, mission version 2). MAVLink commands:
 * 22 NAV_TAKEOFF (84 NAV_VTOL_TAKEOFF for VTOL), 16 NAV_WAYPOINT, 206 DO_SET_CAM_TRIGG_DIST, 20 NAV_RETURN_TO_LAUNCH.
 * Frames: 3 = global, height relative to home; 2 = mission (no position).
 */
export function qgcPlan(plan, { autopilot = 'ardupilot', triggerDistance = null, altitude }) {
  const fixedWing = plan.fixedWing;
  const vtol = plan.vtol;
  const { frame } = plan.polygon;
  const ll = (p) => frame.toLL(p);
  const home = ll(plan.home);
  const items = [];
  const push = (command, frameId, params) => items.push({ type: 'SimpleItem', autoContinue: true, command, doJumpId: items.length + 1, frame: frameId, params });
  const nav = (command, p, first = 0) => push(command, 3, [first, 0, 0, null, Number(p.lat.toFixed(7)), Number(p.lon.toFixed(7)), altitude]);
  nav(vtol ? 84 : 22, home, fixedWing && !vtol ? 15 : 0);
  for (const l of plan.lines) {
    nav(16, ll(l.a));
    if (triggerDistance) push(206, 2, [Number(triggerDistance.toFixed(2)), 0, 1, 0, 0, 0, 0]);
    nav(16, ll(l.b));
    if (triggerDistance) push(206, 2, [0, 0, 1, 0, 0, 0, 0]);
  }
  push(20, 2, [0, 0, 0, 0, 0, 0, 0]);
  return {
    fileType: 'Plan',
    version: 1,
    groundStation: 'QGroundControl',
    mission: {
      version: 2,
      firmwareType: autopilot === 'px4' ? 12 : 3,
      vehicleType: vtol ? 22 : fixedWing ? 1 : 2, // MAV_TYPE: 1 fixed wing, 2 quadrotor, 22 VTOL fixed-rotor (quadplane)
      cruiseSpeed: plan.speed,
      hoverSpeed: plan.speed,
      plannedHomePosition: [Number(home.lat.toFixed(7)), Number(home.lon.toFixed(7)), 0],
      items,
    },
    geoFence: { circles: [], polygons: [{ inclusion: true, polygon: plan.polygon.local.map((p) => { const q = ll(p); return [Number(q.lat.toFixed(7)), Number(q.lon.toFixed(7))]; }), version: 1 }], version: 2 },
    rallyPoints: { points: [], version: 2 },
  };
}

const esc = (t) => String(t).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]);

/** KML with the survey area and the flight path (heights relative to the ground). */
export function missionKml(plan, { name = 'AEROLAB X mission', altitude }) {
  const { frame } = plan.polygon;
  const c = (p, alt = 0) => {
    const q = frame.toLL(p);
    return `${q.lon.toFixed(7)},${q.lat.toFixed(7)},${alt.toFixed(1)}`;
  };
  const ring = [...plan.polygon.local, plan.polygon.local[0]].map((p) => c(p)).join(' ');
  const path = [c(plan.home, 0), ...plan.lines.flatMap((l) => [c(l.a, altitude), c(l.b, altitude)]), c(plan.home, 0)].join(' ');
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document>
  <name>${esc(name)}</name>
  <description>Survey plan from AEROLAB X. Planning aid only: check airspace, permissions and the plan in your ground station.</description>
  <Style id="area"><LineStyle><color>ff00c8ff</color><width>2</width></LineStyle><PolyStyle><color>3300c8ff</color></PolyStyle></Style>
  <Style id="path"><LineStyle><color>ff42d6a4</color><width>2</width></LineStyle></Style>
  <Placemark><name>Survey area</name><styleUrl>#area</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${ring}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
  <Placemark><name>Flight path (${plan.lines.length} lines)</name><styleUrl>#path</styleUrl><LineString><altitudeMode>relativeToGround</altitudeMode><coordinates>${path}</coordinates></LineString></Placemark>
  <Placemark><name>Take-off and landing</name><Point><coordinates>${c(plan.home)}</coordinates></Point></Placemark>
</Document>
</kml>
`;
}

/** Parse "lat, lon" lines or KML <coordinates> (lon,lat[,alt]) into points. */
export function parseArea(text) {
  const src = String(text ?? '');
  const kml = /<coordinates>([\s\S]*?)<\/coordinates>/i.exec(src);
  let pts = [];
  if (kml) {
    pts = kml[1].trim().split(/\s+/).map((t) => t.split(',').map(Number)).filter((a) => a.length >= 2 && a.every(Number.isFinite)).map(([lon, lat]) => ({ lat, lon }));
  } else {
    pts = src.split(/\r?\n/).map((line) => line.trim().split(/[\s,;]+/).map(Number)).filter((a) => a.length >= 2 && Number.isFinite(a[0]) && Number.isFinite(a[1])).map(([lat, lon]) => ({ lat, lon }));
  }
  if (pts.length >= 2 && pts[0].lat === pts[pts.length - 1].lat && pts[0].lon === pts[pts.length - 1].lon) pts.pop();
  if (pts.length < 3 || pts.length > 200 || pts.some((p) => Math.abs(p.lat) > 85 || Math.abs(p.lon) > 180)) return null;
  return pts;
}

// ---- Validation ----------------------------------------------------------------------------------

const validLL = (p) => p && typeof p.lat === 'number' && typeof p.lon === 'number' && Math.abs(p.lat) <= 85 && Math.abs(p.lon) <= 180;

export function validateMission(data) {
  const errors = [];
  if (!data || typeof data !== 'object' || !data.area || !data.settings) return ['modules.mission must be { area, settings, autopilot }'];
  if (!['rectangle', 'polygon'].includes(data.area.mode)) errors.push('modules.mission.area.mode must be rectangle or polygon');
  if (!validLL(data.area.centre)) errors.push('modules.mission.area.centre must be { lat, lon }');
  if (!Array.isArray(data.area.points) || data.area.points.length > 200 || !data.area.points.every(validLL)) errors.push('modules.mission.area.points must be up to 200 { lat, lon }');
  if (data.area.mode === 'polygon' && data.area.points.length < 3) errors.push('A polygon area needs at least 3 points');
  for (const [k, f] of Object.entries(MISSION_FIELDS)) {
    const v = data.settings[k];
    if (v === null && f.optional) continue;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < f.min || v > f.max) errors.push(`modules.mission.settings: ${f.label} must be between ${f.min} and ${f.max}`);
  }
  if (!['ardupilot', 'px4'].includes(data.autopilot)) errors.push('modules.mission.autopilot must be ardupilot or px4');
  return errors;
}

export function sanitizeMission(input) {
  const out = defaultMission();
  if (!input || typeof input !== 'object') return out;
  if (input.area && typeof input.area === 'object') {
    if (validLL(input.area.centre)) out.area.centre = { lat: input.area.centre.lat, lon: input.area.centre.lon };
    if (Array.isArray(input.area.points)) out.area.points = input.area.points.filter(validLL).slice(0, 200).map((p) => ({ lat: p.lat, lon: p.lon }));
    if (input.area.mode === 'polygon' && out.area.points.length >= 3) out.area.mode = 'polygon';
  }
  for (const [k, f] of Object.entries(MISSION_FIELDS)) {
    const v = input.settings?.[k];
    if (v === null && f.optional) out.settings[k] = null;
    else if (typeof v === 'number' && Number.isFinite(v) && v >= f.min && v <= f.max) out.settings[k] = v;
  }
  if (['ardupilot', 'px4'].includes(input.autopilot)) out.autopilot = input.autopilot;
  return out;
}
