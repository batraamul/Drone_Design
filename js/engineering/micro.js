/**
 * Micro Drone Laboratory (Build 8): why small drones fly for less time, and how insects and
 * hummingbirds manage. See docs/engineering-models.md §18.
 *
 * Rotor scaling (geometrically similar quadrotors, educational):
 *   rotor Reynolds number Re = ρ (0.75 Ω R) c / μ,  chord c ≈ σ π R / N_b
 *   figure of merit falls at low Re: FM(Re) = 0.78 − 0.36 / (1 + (Re / 2·10⁴)^1.2)   (empirical fit)
 *   small-motor efficiency falls with power: η_m(P) = 0.88 − 0.33 / √(1 + P / 1.5 W)     (empirical fit)
 *   small cells store less: e_b(m_b) = 180 Wh/kg · m_b / (m_b + 0.02 kg)                  (empirical fit)
 *   P_hover = W^1.5 / (√(2ρA) FM η_m η_esc) + P_avionics;   t = f_b m e_b f_use / P_hover
 *
 * Flapping wings (quasi-steady, Ellington 1984), stroke φ(t) = (Φ/2) sin(2πft), two wings:
 *   ω = π f Φ;   Ū_tip = 2 Φ f R;   Re = Ū_tip c / ν
 *   C_L,req = 6 W / (ρ c ω² R³)
 *   P_ind = k W^1.5 / √(2ρ Φ R²), k = 1.2
 *   C_D,pro = 7 / √Re;   P_pro = ρ C_D,pro c ω³ R⁴ / (3π)
 * Inertial power is assumed to be stored elastically and returned.
 *
 * These are teaching models. Simplified models cannot validate insect-scale flight hardware;
 * that needs measurement.
 */
const RHO = 1.225;
const MU = 1.789e-5;
const NU = MU / RHO;
const G0 = 9.80665;

export const SCALING_FIELDS = Object.freeze({
  batteryFraction: { label: 'Battery share of take-off mass', symbol: 'f_b', unit: '1', displayUnits: ['%', '1'], min: 0.05, max: 0.7 },
  discLoading: { label: 'Disc loading', symbol: 'DL', unit: 'Pa', displayUnits: ['Pa'], min: 5, max: 500, help: 'Weight per rotor disc area (N/m²). Small and large quadrotors are both often about 30–50 N/m².' },
});

export const FLAPPING_FIELDS = Object.freeze({
  mass: { label: 'Mass', symbol: 'm', unit: 'kg', displayUnits: ['g', 'mg', 'kg'], min: 1e-6, max: 0.5 },
  wingLength: { label: 'Wing length (root to tip)', symbol: 'R', unit: 'm', displayUnits: ['mm', 'cm', 'm'], min: 0.001, max: 0.5 },
  chord: { label: 'Mean chord', symbol: 'c', unit: 'm', displayUnits: ['mm', 'cm', 'm'], min: 0.0002, max: 0.2 },
  frequency: { label: 'Wingbeat frequency', symbol: 'f', unit: 'Hz', displayUnits: ['Hz'], min: 1, max: 1000 },
  amplitude: { label: 'Stroke amplitude', symbol: 'Φ', unit: 'rad', displayUnits: ['deg', 'rad'], min: 0.2, max: Math.PI },
});

/** ILLUSTRATIVE flyers: rounded values in the range reported in the literature. */
export const FLAPPING_PRESETS = Object.freeze([
  { id: 'hummingbird', name: 'Example hummingbird-sized flyer', values: { mass: 0.0035, wingLength: 0.045, chord: 0.012, frequency: 50, amplitude: 2.2 } },
  { id: 'bumblebee', name: 'Example bumblebee-sized flyer', values: { mass: 0.000175, wingLength: 0.0132, chord: 0.0037, frequency: 155, amplitude: 2.0 } },
  { id: 'robobee', name: 'Example insect-scale robot (about 80 mg)', values: { mass: 0.00008, wingLength: 0.015, chord: 0.0035, frequency: 120, amplitude: 1.9 } },
  { id: 'ornithopter', name: 'Example 20 g ornithopter (flapping micro air vehicle)', values: { mass: 0.02, wingLength: 0.12, chord: 0.05, frequency: 20, amplitude: 2.0 } },
]);

export const DEFAULT_MICRO = Object.freeze({ scaling: { batteryFraction: 0.3, discLoading: 40 }, flapping: { ...FLAPPING_PRESETS[0].values } });
export const defaultMicro = () => ({ scaling: { ...DEFAULT_MICRO.scaling }, flapping: { ...DEFAULT_MICRO.flapping }, presetId: 'hummingbird' });

export const figureOfMerit = (re) => 0.78 - 0.36 / (1 + (Math.max(re, 1) / 2e4) ** 1.2);
export const smallMotorEfficiency = (power) => 0.88 - 0.33 / Math.sqrt(1 + Math.max(0, power) / 1.5);
export const cellSpecificEnergy = (batteryMass) => (180 * 3600 * batteryMass) / (batteryMass + 0.02); // J/kg
export const rotorReynolds = ({ n, diameter, chord = 0.1 * diameter, rho = RHO, mu = MU }) => (rho * 0.75 * Math.PI * n * diameter * chord) / mu;

/** Hover performance of a geometrically similar quadrotor of take-off mass m (kg). */
export function scaledQuad(m, { batteryFraction = 0.3, discLoading = 40, rotors = 4, solidity = 0.1, ctOverSigma = 0.1, usable = 0.8 } = {}) {
  const W = m * G0;
  const A = W / discLoading;
  const R = Math.sqrt(A / (rotors * Math.PI));
  const tip = Math.sqrt(discLoading / (RHO * solidity * ctOverSigma));
  const chord = (solidity * Math.PI * R) / 2;
  const re = (RHO * 0.75 * tip * chord) / MU;
  const fm = figureOfMerit(re);
  const ideal = W ** 1.5 / Math.sqrt(2 * RHO * A);
  const shaft = ideal / fm;
  const eta = smallMotorEfficiency(shaft / rotors) * 0.95;
  const avionics = 0.3 + 2 * m;
  const power = shaft / eta + avionics;
  const mb = batteryFraction * m;
  const energy = mb * cellSpecificEnergy(mb) * usable;
  return { mass: m, diameter: 2 * R, tipSpeed: tip, reynolds: re, figureOfMerit: fm, motorEfficiency: eta / 0.95, idealPower: ideal, power, specificPower: power / m, avionics, energy, endurance: energy / power };
}

export function scalingSweep(settings, { from = 0.01, to = 5, points = 60 } = {}) {
  const out = [];
  for (let k = 0; k < points; k++) out.push(scaledQuad(from * (to / from) ** (k / (points - 1)), settings));
  return out;
}

/** Quasi-steady flapping-wing hover (Ellington 1984). */
export function flappingHover({ mass, wingLength: R, chord: c, frequency: f, amplitude: phi }, { k = 1.2 } = {}) {
  const W = mass * G0;
  const omega = Math.PI * f * phi;
  const uTip = 2 * phi * f * R;
  const re = (uTip * c) / NU;
  const clReq = (6 * W) / (RHO * c * omega * omega * R ** 3);
  const sweptArea = phi * R * R;
  const pInd = (k * W ** 1.5) / Math.sqrt(2 * RHO * sweptArea);
  const cdPro = 7 / Math.sqrt(re);
  const pPro = (RHO * cdPro * c * omega ** 3 * R ** 4) / (3 * Math.PI);
  const aspect = (2 * R) / c;
  return { weight: W, omega, tipSpeed: uTip, reynolds: re, clRequired: clReq, sweptArea, discLoading: W / sweptArea, inducedPower: pInd, profilePower: pPro, power: pInd + pPro, specificPower: (pInd + pPro) / mass, cdProfile: cdPro, aspectRatio: aspect, advanceRatio: 0 };
}

const q = (symbol, label, value, unit, displayUnit) => ({ symbol, label, value, unit, ...(displayUnit ? { displayUnit } : {}) });

/**
 * The Micro Drone Laboratory result for a project: scaling curve, where the design sits on it,
 * its rotor Reynolds number, and the flapping-wing study.
 */
export function analyseMicro({ micro, propulsion = null, propulsionInput = null, geometry = null }) {
  const cfg = micro ?? defaultMicro();
  const sweep = scalingSweep(cfg.scaling);
  const checks = [];
  const derived = [];
  const notes = [];
  let design = null;
  const mass = propulsion?.mass?.total;
  if (mass > 0) {
    design = { mass, model: scaledQuad(mass, cfg.scaling), endurance: propulsion.endurance?.time ?? null, power: propulsion.endurance?.power ?? propulsion.hover?.totalPower ?? null };
    const n = propulsion.hover?.op?.n;
    const D = propulsionInput?.propeller?.specs?.diameter ?? propulsionInput?.propeller?.diameter;
    if (n > 0 && D > 0) {
      design.reynolds = rotorReynolds({ n, diameter: D });
      design.figureOfMerit = figureOfMerit(design.reynolds);
      derived.push({ id: 'mc-re', label: 'Rotor Reynolds number (¾ radius, hover)', symbol: 'Re₀.₇₅', value: design.reynolds, unit: '1', equation: 'Re = ρ (0.75 Ω R) c / μ, c ≈ 0.1 D', inputs: [q('n', 'Rotor speed', n * 2 * Math.PI, 'rad/s', 'rpm'), q('D', 'Propeller diameter', D, 'm', 'mm')], provenance: 'conceptual-estimate', assumptions: ['Blade chord at ¾ radius taken as 10 % of the diameter.'] });
      derived.push({ id: 'mc-fm', label: 'Figure of merit expected at this Reynolds number', symbol: 'FM', value: design.figureOfMerit, unit: '1', equation: 'FM = 0.78 − 0.36 / (1 + (Re / 2·10⁴)^1.2)', inputs: [], provenance: 'conceptual-estimate', assumptions: ['Empirical fit to published small-rotor tests (illustrative); a measured thrust stand result replaces it.'] });
      if (design.reynolds < 2e4) checks.push({ id: 'MC-RE-001', severity: 'info', title: 'Low-Reynolds-number rotor', message: `The blades work at Re ≈ ${Math.round(design.reynolds).toLocaleString('en')}. Below about 20 000 the air is relatively more viscous: expect a figure of merit near ${design.figureOfMerit.toFixed(2)} rather than 0.7. Thin, cambered blades and measured data help.`, equation: 'Re = ρ V c / μ', inputs: [], assumptions: [], provenance: 'conceptual-estimate' });
    }
    if (design.endurance) derived.push({ id: 'mc-trend', label: 'Typical hover time for this mass (scaling trend)', symbol: 't_trend', value: design.model.endurance, unit: 's', displayUnit: 'min', equation: 't = f_b m e_b(m_b) f_use / P_hover(m)', inputs: [q('m', 'Take-off mass', mass, 'kg', mass < 1 ? 'g' : 'kg'), q('f_b', 'Battery share', cfg.scaling.batteryFraction, '1', '%'), q('DL', 'Disc loading', cfg.scaling.discLoading, 'Pa')], provenance: 'conceptual-estimate', note: 'Compare with your design’s own endurance from Propulsion & Energy.' });
    if (mass < 0.25) notes.push('Below 250 g: classed as a nano drone under India’s Drone Rules 2021 (check the current rules for your country).');
  }
  const flap = flappingHover(cfg.flapping);
  derived.push(
    { id: 'mc-f-re', label: 'Flapping-wing Reynolds number', symbol: 'Re', value: flap.reynolds, unit: '1', equation: 'Re = 2 Φ f R c / ν', inputs: [q('Φ', 'Stroke amplitude', cfg.flapping.amplitude, 'rad', 'deg'), q('f', 'Wingbeat frequency', cfg.flapping.frequency, 'Hz'), q('R', 'Wing length', cfg.flapping.wingLength, 'm', 'mm'), q('c', 'Mean chord', cfg.flapping.chord, 'm', 'mm')], provenance: 'analytical' },
    { id: 'mc-f-cl', label: 'Mean lift coefficient needed to hover', symbol: 'C_L,req', value: flap.clRequired, unit: '1', equation: 'C_L = 6 W / (ρ c ω² R³), ω = π f Φ', inputs: [q('W', 'Weight', flap.weight, 'N')], provenance: 'analytical', assumptions: ['Quasi-steady, sinusoidal stroke, rectangular wing, horizontal stroke plane.'] },
    { id: 'mc-f-pind', label: 'Induced power', symbol: 'P_ind', value: flap.inducedPower, unit: 'W', displayUnit: flap.inducedPower < 0.1 ? 'mW' : 'W', equation: 'P_ind = k W^1.5 / √(2ρ Φ R²), k = 1.2', inputs: [], provenance: 'analytical' },
    { id: 'mc-f-ppro', label: 'Profile power', symbol: 'P_pro', value: flap.profilePower, unit: 'W', displayUnit: flap.profilePower < 0.1 ? 'mW' : 'W', equation: 'P_pro = ρ C_D,pro c ω³ R⁴ / (3π), C_D,pro = 7/√Re', inputs: [], provenance: 'analytical', assumptions: ['Inertial power stored in elastic structures and returned (best case).'] },
    { id: 'mc-f-spec', label: 'Aerodynamic power per kilogram', symbol: 'P/m', value: flap.specificPower, unit: 'W/kg', equation: 'P* = (P_ind + P_pro) / m', inputs: [], provenance: 'analytical', note: 'Flight muscle delivers very roughly 50–200 W/kg; small motors with gearing and batteries struggle to match this.' },
  );
  if (flap.clRequired > 2.5) checks.push({ id: 'MC-FLAP-001', severity: 'error', title: 'The wings cannot lift this mass', message: `Hovering needs a mean C_L of ${flap.clRequired.toFixed(2)}; even with a leading-edge vortex flapping wings reach about 1.5–2.5. Flap faster, with a larger stroke or longer wings.`, equation: 'C_L,req ≤ ~2', inputs: [], assumptions: [], provenance: 'analytical' });
  else if (flap.clRequired > 1.2) checks.push({ id: 'MC-FLAP-002', severity: 'info', title: 'Needs unsteady lift', message: `A mean C_L of ${flap.clRequired.toFixed(2)} is above what a steady wing gives (about 1). Insects reach it with a stable leading-edge vortex, rotational lift and wake capture, which this quasi-steady model does not represent.`, equation: 'C_L,req > 1.2', inputs: [], assumptions: [], provenance: 'analytical' });
  notes.push('Simplified models cannot validate insect-scale flight hardware; that needs measurement.');
  return { status: 'ok', sweep, design, flapping: flap, settings: cfg, checks, derived, notes };
}

export function validateMicro(data) {
  const errors = [];
  if (!data || typeof data !== 'object') return ['modules.micro must be an object'];
  for (const [group, fields] of [['scaling', SCALING_FIELDS], ['flapping', FLAPPING_FIELDS]]) {
    for (const [k, f] of Object.entries(fields)) {
      const v = data[group]?.[k];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < f.min || v > f.max) errors.push(`modules.micro.${group}: ${f.label} must be between ${f.min} and ${f.max}`);
    }
  }
  if (!(data.presetId === null || typeof data.presetId === 'string')) errors.push('modules.micro.presetId must be a string or null');
  return errors;
}

export function sanitizeMicro(input) {
  const out = defaultMicro();
  if (!input || typeof input !== 'object') return out;
  for (const [group, fields] of [['scaling', SCALING_FIELDS], ['flapping', FLAPPING_FIELDS]]) {
    for (const [k, f] of Object.entries(fields)) {
      const v = input[group]?.[k];
      if (typeof v === 'number' && Number.isFinite(v) && v >= f.min && v <= f.max) out[group][k] = v;
    }
  }
  if (input.presetId === null || typeof input.presetId === 'string') out.presetId = input.presetId === null ? null : input.presetId.slice(0, 40);
  return out;
}
