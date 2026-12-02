/**
 * Radio Link Laboratory (Build 8): telemetry, control and video link budget.
 * See docs/engineering-models.md §17.
 *
 *   λ = c / f
 *   FSPL = 20 log10(4π R / λ)                          free-space path loss (dB), slant range R
 *   two-ray (flat ground, Γ = −1): L = FSPL − 20 log10 |1 − e^(−j 2π Δ/λ)|, Δ = r_reflected − r_direct
 *   P_rx = P_tx + G_tx + G_rx − L_cable − L_path        (dBm)
 *   N = −174 dBm/Hz + 10 log10 B + NF                   thermal noise floor at 290 K
 *   S = N + SNR_req                                      receiver sensitivity
 *   margin = P_rx − S;   SNR = P_rx − N;   C = B log2(1 + SNR)
 *   radio horizon d_h = √(2kR h_g) + √(2kR h_a), k = 4/3
 *   first Fresnel zone at mid-path r₁ = √(λ R / 4), wanted clearance ≥ 0.6 r₁
 *
 * Civilian telemetry, remote control and video only. Permitted bands and powers depend on
 * the country of operation; the model never decides what is legal.
 */
import { erfc, qFunction, createRandom } from './random.js';

export const C0 = 299792458;
export const R_EARTH = 6371008.8;
export const K_FACTOR = 4 / 3;

const dB = (x) => 10 * Math.log10(x);
const fromDb = (x) => 10 ** (x / 10);

export const LINK_FIELDS = Object.freeze({
  frequency: { label: 'Frequency', symbol: 'f', unit: 'Hz', displayUnits: ['MHz', 'GHz'], min: 1e6, max: 1e11 },
  txPower: { label: 'Transmit power', symbol: 'P_tx', unit: 'dBm', displayUnits: ['dBm'], min: -30, max: 50, help: '20 dBm = 100 mW, 30 dBm = 1 W.' },
  txGain: { label: 'Aircraft antenna gain', symbol: 'G_a', unit: 'dBi', displayUnits: ['dBi'], min: -20, max: 30, help: 'About 2 dBi for a dipole; less when the airframe blocks it.' },
  rxGain: { label: 'Ground antenna gain', symbol: 'G_g', unit: 'dBi', displayUnits: ['dBi'], min: -20, max: 40, help: '2–5 dBi omni, 8–15 dBi patch or Yagi (must be pointed).' },
  cableLoss: { label: 'Cable and connector loss (both ends)', symbol: 'L_c', unit: 'dB', displayUnits: ['dB'], min: 0, max: 30 },
  bandwidth: { label: 'Receiver bandwidth', symbol: 'B', unit: 'Hz', displayUnits: ['kHz', 'MHz', 'Hz'], min: 100, max: 1e9 },
  noiseFigure: { label: 'Receiver noise figure', symbol: 'NF', unit: 'dB', displayUnits: ['dB'], min: 0, max: 20 },
  requiredSnr: { label: 'SNR needed to decode', symbol: 'SNR_req', unit: 'dB', displayUnits: ['dB'], min: -30, max: 40, help: 'Negative for spread-spectrum (LoRa) links; 10–20 dB for Wi-Fi or digital video.' },
  groundHeight: { label: 'Ground antenna height', symbol: 'h_g', unit: 'm', displayUnits: ['m', 'ft'], min: 0.1, max: 500 },
  fadeMargin: { label: 'Wanted fade margin', symbol: 'M*', unit: 'dB', displayUnits: ['dB'], min: 0, max: 40, help: '10–20 dB covers antenna nulls, banking and interference.' },
  distance: { label: 'Distance to check (blank = furthest mission point)', symbol: 'd', unit: 'm', displayUnits: ['km', 'm', 'mi'], min: 1, max: 1e6, optional: true },
  altitude: { label: 'Aircraft height (blank = mission height)', symbol: 'h_a', unit: 'm', displayUnits: ['m', 'ft'], min: 0.5, max: 40000, optional: true },
});

export const PROPAGATION_MODELS = Object.freeze([
  { id: 'free-space', label: 'Free space (clear line of sight)' },
  { id: 'two-ray', label: 'Two-ray (line of sight plus ground reflection)' },
]);
export const MODULATIONS = Object.freeze([
  { id: 'bpsk', label: 'BPSK', bits: 1 },
  { id: 'qpsk', label: 'QPSK', bits: 2 },
  { id: 'qam16', label: '16-QAM', bits: 4 },
]);

/** ILLUSTRATIVE radio classes: typical, rounded values. Use your radio's datasheet. */
export const RADIO_PRESETS = Object.freeze([
  { id: 'tel-sub1ghz', name: 'Example sub-GHz telemetry (64 kbit/s)', use: 'MAVLink telemetry to a ground station.', values: { frequency: 866e6, txPower: 20, bandwidth: 64e3, noiseFigure: 6, requiredSnr: 3 } },
  { id: 'lora-long', name: 'Example LoRa long-range link', use: 'Low-rate telemetry and control at long range.', values: { frequency: 868e6, txPower: 20, bandwidth: 125e3, noiseFigure: 6, requiredSnr: -12 } },
  { id: 'rc-2g4', name: 'Example 2.4 GHz remote control', use: 'Pilot control link.', values: { frequency: 2.44e9, txPower: 20, bandwidth: 812e3, noiseFigure: 6, requiredSnr: -5 } },
  { id: 'wifi-2g4', name: 'Example 2.4 GHz Wi-Fi / IP radio (20 MHz)', use: 'Video and data at short range.', values: { frequency: 2.44e9, txPower: 20, bandwidth: 20e6, noiseFigure: 7, requiredSnr: 10 } },
  { id: 'video-5g8', name: 'Example 5.8 GHz digital video (20 MHz)', use: 'First-person and inspection video.', values: { frequency: 5.8e9, txPower: 25, bandwidth: 20e6, noiseFigure: 7, requiredSnr: 15 } },
]);
export const radioPreset = (id) => RADIO_PRESETS.find((p) => p.id === id) ?? null;

export const DEFAULT_LINK_SETTINGS = Object.freeze({ frequency: 866e6, txPower: 20, txGain: 2, rxGain: 5, cableLoss: 1, bandwidth: 64e3, noiseFigure: 6, requiredSnr: 3, groundHeight: 2, fadeMargin: 10, distance: null, altitude: null });

export function defaultLink() {
  return { source: 'manual', componentId: null, presetId: 'tel-sub1ghz', model: 'two-ray', modulation: 'qpsk', settings: { ...DEFAULT_LINK_SETTINGS } };
}

export const wavelength = (f) => C0 / f;
export const freeSpaceLoss = (range, f) => 20 * Math.log10((4 * Math.PI * range) / wavelength(f));
export const noiseFloor = (bandwidth, noiseFigure) => -174 + dB(bandwidth) + noiseFigure;
export const radioHorizon = (h1, h2, k = K_FACTOR) => Math.sqrt(2 * k * R_EARTH * Math.max(0, h1)) + Math.sqrt(2 * k * R_EARTH * Math.max(0, h2));
export const fresnelRadius = (range, f, d1 = range / 2) => Math.sqrt((wavelength(f) * d1 * (range - d1)) / range);
export const shannonCapacity = (bandwidth, snrDb) => bandwidth * Math.log2(1 + fromDb(snrDb));
export const dbmToWatts = (p) => 10 ** ((p - 30) / 10);
export const wattsToDbm = (w) => 10 * Math.log10(w) + 30;

/** Path loss (dB) over flat ground at horizontal distance d between antennas at heights hg and ha. */
export function pathLoss(model, d, hg, ha, f) {
  const direct = Math.hypot(d, ha - hg);
  const fspl = freeSpaceLoss(direct, f);
  if (model !== 'two-ray') return { loss: fspl, fspl, factor: 0, range: direct };
  const reflected = Math.hypot(d, ha + hg);
  const phase = (2 * Math.PI * (reflected - direct)) / wavelength(f);
  // |1 + Γ e^{-jφ}| with Γ = −1 and the reflected path's extra spreading ignored (d ≫ h).
  const mag = Math.max(1e-3, Math.hypot(1 - Math.cos(phase), Math.sin(phase)));
  const factor = 20 * Math.log10(mag);
  return { loss: fspl - factor, fspl, factor, range: direct };
}

/** Bit-error rate for Gray-coded BPSK, QPSK or square 16-QAM at the given Eb/N0 (linear). */
export function bitErrorRate(modulation, ebn0) {
  if (modulation === 'qam16') return 0.75 * qFunction(Math.sqrt(0.8 * ebn0));
  return qFunction(Math.sqrt(2 * ebn0));
}

const CONSTELLATIONS = {
  bpsk: [[1, 0], [-1, 0]],
  qpsk: [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, q]) => [i / Math.SQRT2, q / Math.SQRT2]),
  qam16: (() => {
    const lv = [-3, -1, 1, 3];
    const pts = [];
    for (const i of lv) for (const q of lv) pts.push([i / Math.sqrt(10), q / Math.sqrt(10)]);
    return pts;
  })(),
};

/**
 * Educational software-defined-radio view: random symbols through an AWGN channel at the
 * given Es/N0, decided by the nearest constellation point. Returns received points (for a
 * scatter plot), the symbol-error rate and theory for comparison. Repeatable (seeded).
 */
export function constellationDemo({ modulation = 'qpsk', snrDb = 10, symbols = 2000, seed = 7 } = {}) {
  const ref = CONSTELLATIONS[modulation] ?? CONSTELLATIONS.qpsk;
  const bits = MODULATIONS.find((m) => m.id === modulation)?.bits ?? 2;
  const rng = createRandom(seed);
  const esn0 = fromDb(snrDb);
  const sigma = Math.sqrt(1 / (2 * esn0)); // per dimension, unit average symbol energy
  const points = [];
  let errors = 0;
  for (let n = 0; n < symbols; n++) {
    const k = Math.floor(rng.uniform() * ref.length);
    const i = ref[k][0] + rng.gaussian(sigma);
    const q = ref[k][1] + rng.gaussian(sigma);
    let best = 0;
    let bestD = Infinity;
    ref.forEach(([a, b], j) => {
      const dd = (a - i) ** 2 + (b - q) ** 2;
      if (dd < bestD) { bestD = dd; best = j; }
    });
    if (best !== k) errors++;
    if (points.length < 1500) points.push({ i, q, ok: best === k });
  }
  const ebn0 = esn0 / bits;
  return { modulation, bits, reference: ref, points, symbolErrorRate: errors / symbols, symbols, ber: bitErrorRate(modulation, ebn0), ebn0Db: dB(ebn0), esn0Db: snrDb };
}

/** The first telemetry radio in the parts list, if it has a frequency. */
export function linkRadioFrom(components) {
  return (components?.items ?? []).find((c) => c.type === 'telemetry' && typeof c.specs?.frequency === 'number') ?? null;
}

/** Furthest horizontal distance (m) from home in a mission plan, or null. */
export function missionReach(plan) {
  if (!plan?.home || !plan.lines?.length) return null;
  return Math.max(...plan.lines.flatMap((l) => [l.a, l.b]).map((p) => Math.hypot(p.x - plan.home.x, p.y - plan.home.y)));
}

/** Range (m) at which the free-space margin equals the wanted fade margin. */
export function maxFreeSpaceRange(budget, fadeMargin, f) {
  const allowed = budget - fadeMargin;
  return (wavelength(f) / (4 * Math.PI)) * 10 ** (allowed / 20);
}

const q = (symbol, label, value, unit, displayUnit) => ({ symbol, label, value, unit, ...(displayUnit ? { displayUnit } : {}) });

/**
 * Full link budget for a project. `components` and `missionPlan` are optional; settings are
 * taken from the linked telemetry radio when `link.source === 'component'`.
 */
export function analyseLink({ link, components = null, missionPlan = null, missionAltitude = 100 }) {
  const cfg = link ?? defaultLink();
  const s = { ...DEFAULT_LINK_SETTINGS, ...(cfg.settings ?? {}) };
  const radio = cfg.source === 'component' ? (components?.items ?? []).find((c) => c.id === cfg.componentId && c.type === 'telemetry') ?? linkRadioFrom(components) : null;
  if (radio) {
    s.frequency = radio.specs.frequency;
    if (typeof radio.specs.txPower === 'number' && radio.specs.txPower > 0) s.txPower = wattsToDbm(radio.specs.txPower);
  }
  const reach = missionReach(missionPlan);
  const d = s.distance ?? reach ?? 1000;
  const distanceSource = s.distance !== null ? 'entered' : reach !== null ? 'mission' : 'default';
  const ha = s.altitude ?? missionAltitude ?? 100;
  const f = s.frequency;
  const lambda = wavelength(f);
  const pl = pathLoss(cfg.model, d, s.groundHeight, ha, f);
  const eirp = s.txPower + s.txGain - s.cableLoss / 2;
  const budget = s.txPower + s.txGain + s.rxGain - s.cableLoss; // dB available for the path
  const prx = budget - pl.loss;
  const noise = noiseFloor(s.bandwidth, s.noiseFigure);
  const sensitivity = noise + s.requiredSnr;
  const snr = prx - noise;
  const margin = prx - sensitivity;
  const horizon = radioHorizon(s.groundHeight, ha);
  const r1 = fresnelRadius(pl.range, f);
  const bulge = (d * d) / (8 * K_FACTOR * R_EARTH);
  const midHeight = (s.groundHeight + ha) / 2 - bulge;
  const clearance = midHeight / r1;
  const rangeFs = maxFreeSpaceRange(budget - sensitivity, s.fadeMargin, f);
  const capacity = shannonCapacity(s.bandwidth, snr);

  const sweepMax = Math.max(2 * d, Math.min(rangeFs * 1.5, 5e5), 200);
  const curve = [];
  for (let k = 0; k <= 160; k++) {
    const x = 10 ** (Math.log10(10) + (k / 160) * (Math.log10(sweepMax) - 1));
    const fs = pathLoss('free-space', x, s.groundHeight, ha, f).loss;
    const tr = pathLoss('two-ray', x, s.groundHeight, ha, f).loss;
    curve.push({ d: x, freeSpace: budget - fs - sensitivity, twoRay: budget - tr - sensitivity });
  }

  const res = {
    status: 'ok', settings: s, radio, model: cfg.model, distance: d, distanceSource, altitude: ha, lambda, pathLoss: pl.loss, fspl: pl.fspl, groundFactor: pl.factor,
    eirp, received: prx, noise, sensitivity, snr, margin, horizon, fresnel: r1, clearance, rangeFreeSpace: rangeFs, capacity, curve, checks: [], derived: [], notes: [],
  };
  const inputs = [q('P_tx', 'Transmit power', s.txPower, 'dBm'), q('G_a', 'Aircraft antenna', s.txGain, 'dBi'), q('G_g', 'Ground antenna', s.rxGain, 'dBi'), q('L_c', 'Cable loss', s.cableLoss, 'dB')];
  res.derived.push(
    { id: 'lk-fspl', label: 'Free-space path loss', symbol: 'FSPL', value: pl.fspl, unit: 'dB', equation: 'FSPL = 20 log10(4π R / λ)', inputs: [q('R', 'Slant range', pl.range, 'm', 'km'), q('f', 'Frequency', f, 'Hz', 'MHz')], provenance: 'analytical' },
    ...(cfg.model === 'two-ray' ? [{ id: 'lk-ground', label: 'Ground reflection gain (negative = loss)', symbol: 'G_r', value: pl.factor, unit: 'dB', equation: 'G_r = 20 log10 |1 − e^(−j2πΔ/λ)|', inputs: [q('h_g', 'Ground antenna height', s.groundHeight, 'm'), q('h_a', 'Aircraft height', ha, 'm')], provenance: 'analytical', assumptions: ['Flat, perfectly reflecting ground (Γ = −1); real ground and terrain give shallower nulls.'] }] : []),
    { id: 'lk-prx', label: 'Received power', symbol: 'P_rx', value: prx, unit: 'dBm', equation: 'P_rx = P_tx + G_a + G_g − L_c − L_path', inputs, provenance: 'analytical' },
    { id: 'lk-noise', label: 'Noise floor', symbol: 'N', value: noise, unit: 'dBm', equation: 'N = −174 dBm/Hz + 10 log10 B + NF', inputs: [q('B', 'Bandwidth', s.bandwidth, 'Hz', s.bandwidth >= 1e6 ? 'MHz' : 'kHz'), q('NF', 'Noise figure', s.noiseFigure, 'dB')], provenance: 'analytical', assumptions: ['Thermal noise at 290 K; interference from other users is not included.'] },
    { id: 'lk-sens', label: 'Receiver sensitivity', symbol: 'S', value: sensitivity, unit: 'dBm', equation: 'S = N + SNR_req', inputs: [q('SNR_req', 'SNR needed', s.requiredSnr, 'dB')], provenance: 'analytical' },
    { id: 'lk-margin', label: 'Link margin', symbol: 'M', value: margin, unit: 'dB', equation: 'M = P_rx − S', inputs: [q('d', 'Distance', d, 'm', 'km')], provenance: 'analytical' },
    { id: 'lk-range', label: 'Range in free space with the wanted fade margin', symbol: 'R_max', value: Math.min(rangeFs, horizon), unit: 'm', displayUnit: 'km', equation: 'R_max = (λ / 4π) 10^((P_tx + G − L_c − S − M*)/20), limited by the radio horizon', inputs: [q('M*', 'Fade margin', s.fadeMargin, 'dB')], provenance: 'analytical' },
    { id: 'lk-horizon', label: 'Radio horizon', symbol: 'd_h', value: horizon, unit: 'm', displayUnit: 'km', equation: 'd_h = √(2kR h_g) + √(2kR h_a)', inputs: [q('k', 'Effective-earth factor', K_FACTOR, '1')], provenance: 'analytical' },
    { id: 'lk-fresnel', label: 'Fresnel-zone clearance at mid-path', symbol: 'c/r₁', value: clearance, unit: '1', displayUnit: '%', equation: 'r₁ = √(λR/4); clearance = (h_mid − bulge) / r₁', inputs: [q('r₁', 'First Fresnel radius', r1, 'm')], provenance: 'analytical', assumptions: ['Flat ground plus earth bulge; buildings, trees and hills are not modelled.'] },
    { id: 'lk-capacity', label: 'Shannon capacity at this SNR', symbol: 'C', value: capacity, unit: 'bit/s', displayUnit: capacity >= 1e6 ? 'Mbit/s' : 'kbit/s', equation: 'C = B log2(1 + SNR)', inputs: [q('SNR', 'Signal-to-noise ratio', snr, 'dB')], provenance: 'analytical', note: 'The upper limit; real radios reach a fraction of it.' },
  );
  if (d > horizon) res.checks.push({ id: 'LK-HOR-001', severity: 'error', title: 'Beyond the radio horizon', message: `At ${(d / 1000).toFixed(1)} km the aircraft is below the radio horizon (${(horizon / 1000).toFixed(1)} km for these antenna heights). Fly higher, raise the ground antenna or use a relay.`, equation: 'd ≤ √(2kR h_g) + √(2kR h_a)', inputs: [], assumptions: [], provenance: 'analytical' });
  if (margin < 0) res.checks.push({ id: 'LK-MARGIN-001', severity: 'error', title: 'The link fails at this distance', message: `The signal is ${(-margin).toFixed(1)} dB below what the receiver needs at ${(d / 1000).toFixed(2)} km. Use more antenna gain, a lower data rate (narrower bandwidth) or stay closer.`, equation: 'P_rx ≥ S', inputs: [], assumptions: [], provenance: 'analytical' });
  else if (margin < s.fadeMargin) res.checks.push({ id: 'LK-MARGIN-002', severity: 'warning', title: 'Thin link margin', message: `Only ${margin.toFixed(1)} dB of margin at ${(d / 1000).toFixed(2)} km; you wanted ${s.fadeMargin} dB. Antenna nulls while banking or interference can drop the link.`, equation: 'M ≥ M*', inputs: [], assumptions: [], provenance: 'analytical' });
  if (clearance < 0.6) res.checks.push({ id: 'LK-FRES-001', severity: clearance < 0 ? 'error' : 'warning', title: 'The Fresnel zone is blocked', message: `Only ${(clearance * 100).toFixed(0)} % of the first Fresnel zone is clear at mid-path (60 % wanted). Expect extra loss near the ground: raise the antennas or shorten the path.`, equation: 'clearance ≥ 0.6 r₁', inputs: [], assumptions: [], provenance: 'analytical' });
  if (eirp > 36) res.checks.push({ id: 'LK-EIRP-001', severity: 'info', title: 'High radiated power', message: `The aircraft radiates about ${eirp.toFixed(0)} dBm EIRP (${dbmToWatts(eirp).toFixed(1)} W). Check the band and power you are permitted to use in your country (in India, the WPC delicensing rules).`, equation: 'EIRP = P_tx + G − L', inputs: [], assumptions: [], provenance: 'analytical' });
  if (distanceSource === 'default') res.notes.push('No mission plan yet: the link is checked at 1 km. Enter a distance or plan a mission.');
  if (distanceSource === 'mission') res.notes.push(`Checked at the furthest mission point, ${(d / 1000).toFixed(2)} km from home.`);
  return res;
}

export function validateLink(data) {
  const errors = [];
  if (!data || typeof data !== 'object') return ['modules.link must be an object'];
  if (!['manual', 'component'].includes(data.source)) errors.push('modules.link.source must be "manual" or "component"');
  if (!(data.componentId === null || typeof data.componentId === 'string')) errors.push('modules.link.componentId must be a string or null');
  if (!(data.presetId === null || typeof data.presetId === 'string')) errors.push('modules.link.presetId must be a string or null');
  if (!PROPAGATION_MODELS.some((m) => m.id === data.model)) errors.push('modules.link.model is not a known propagation model');
  if (!MODULATIONS.some((m) => m.id === data.modulation)) errors.push('modules.link.modulation is not a known modulation');
  for (const [k, f] of Object.entries(LINK_FIELDS)) {
    const v = data.settings?.[k];
    if (v === null && f.optional) continue;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < f.min || v > f.max) errors.push(`modules.link.settings: ${f.label} must be between ${f.min} and ${f.max}`);
  }
  return errors;
}

export function sanitizeLink(input) {
  const out = defaultLink();
  if (!input || typeof input !== 'object') return out;
  if (['manual', 'component'].includes(input.source)) out.source = input.source;
  if (typeof input.componentId === 'string') out.componentId = input.componentId.slice(0, 80);
  if (input.presetId === null || typeof input.presetId === 'string') out.presetId = input.presetId === null ? null : input.presetId.slice(0, 40);
  if (PROPAGATION_MODELS.some((m) => m.id === input.model)) out.model = input.model;
  if (MODULATIONS.some((m) => m.id === input.modulation)) out.modulation = input.modulation;
  for (const [k, f] of Object.entries(LINK_FIELDS)) {
    const v = input.settings?.[k];
    if (v === null && f.optional) out.settings[k] = null;
    else if (typeof v === 'number' && Number.isFinite(v) && v >= f.min && v <= f.max) out.settings[k] = v;
  }
  return out;
}

export { erfc };
