/**
 * Validation benchmark suite (Build 15). Each case compares a model in js/engineering with an
 * independent reference — published tables, published manufacturer data, a closed-form
 * textbook result or an independent formula — within a stated tolerance.
 *
 * Run:  npm run benchmarks   (writes benchmarks/results.json, benchmarks/RESULTS.md and
 *                              paper/generated/benchmarks.tex)
 */
import { isa, geopotentialToGeometric } from '../js/engineering/atmosphere.js';
import { liftingLine } from '../js/engineering/aerodynamics.js';
import { freeSpaceLoss, bitErrorRate } from '../js/engineering/link.js';
import { dewPoint, validateBalloonModel, simulateRadiosonde, ascentTrack, tropopause, BALLOON_REFERENCE } from '../js/engineering/radiosonde.js';
import { qualificationMatrix, reliabilitySummary } from '../js/engineering/assurance.js';
import { seedRows } from '../js/engineering/safety.js';
import { defaultSounding } from '../js/engineering/sounding.js';

const REF = {
  ussa: 'U.S. Standard Atmosphere, 1976 (NOAA/NASA/USAF), Table I (geopotential altitude); identical to the ICAO standard atmosphere below 32 km',
  rocketman: BALLOON_REFERENCE.source,
  anderson: 'Prandtl lifting-line theory: elliptic-wing lift slope a = a₀ / (1 + a₀/(π AR)); minimum induced-drag factor near taper ratio 0.3 (Anderson, Fundamentals of Aerodynamics, §5.3)',
  friis: 'Friis free-space path loss, L = 20 log₁₀(4π d / λ) (ITU-R P.525)',
  proakis: 'BPSK/QPSK bit-error probability P_b = Q(√(2 E_b/N₀)); 9.6 dB gives ≈ 1×10⁻⁵ (Proakis & Salehi, Digital Communications)',
  buck: 'Buck (1981), J. Appl. Meteorol. 20, saturation vapour pressure over water, solved numerically for the dew point',
  wmo: 'WMO (1957) tropopause definition applied to the ISA truth profile (ISA tropopause at 11 km geopotential)',
};

/** U.S. Standard Atmosphere 1976 (geopotential altitude h in m): T in K, p in Pa, ρ in kg/m³. */
const USSA = [
  { h: 0, T: 288.15, p: 101325, rho: 1.2250 },
  { h: 1000, T: 281.65, p: 89874.6, rho: 1.11164 },
  { h: 5000, T: 255.65, p: 54019.9, rho: 0.736116 },
  { h: 11000, T: 216.65, p: 22632.1, rho: 0.363918 },
  { h: 20000, T: 216.65, p: 5474.89, rho: 0.0880349 },
  { h: 32000, T: 228.65, p: 868.019, rho: 0.0132250 },
  { h: 47000, T: 270.65, p: 110.906, rho: 0.00142753 },
];

function buckDewPoint(tC, rh) {
  const es = (t) => 6.1121 * Math.exp((18.678 - t / 234.5) * (t / (257.14 + t)));
  const target = rh * es(tC);
  let lo = -80, hi = tC;
  for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (es(mid) < target) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
const caseRow = (group, id, name, model, reference, error, tolerance, unit, source, kind = 'external') => ({ group, id, name, model, reference, error, tolerance, unit, pass: Math.abs(error) <= tolerance, source, kind });

export function runBenchmarks() {
  const rows = [];
  // 1. Standard atmosphere
  for (const r of USSA) {
    const a = isa(r.h, { geopotential: true });
    rows.push(caseRow('Atmosphere', `isa-T-${r.h}`, `Temperature at ${r.h / 1000} km`, a.temperature, r.T, a.temperature - r.T, 0.01, 'K', REF.ussa));
    rows.push(caseRow('Atmosphere', `isa-p-${r.h}`, `Pressure at ${r.h / 1000} km`, a.pressure, r.p, 100 * rel(a.pressure, r.p), 0.01, '%', REF.ussa));
    rows.push(caseRow('Atmosphere', `isa-rho-${r.h}`, `Density at ${r.h / 1000} km`, a.density, r.rho, 100 * rel(a.density, r.rho), 0.01, '%', REF.ussa));
  }
  // 2. Balloon burst altitude against manufacturer data
  for (const b of validateBalloonModel()) {
    const mid = (b.publishedRange[0] + b.publishedRange[1]) / 2;
    rows.push(caseRow('Balloon', `burst-${b.mass}`, `Burst altitude, ${b.mass} g balloon (outside the published range)`, b.predicted / 1000, mid / 1000, b.outside / 1000, BALLOON_REFERENCE.tolerance / 1000, 'km', REF.rocketman));
  }
  // 3. Wing aerodynamics: lifting line against the elliptic-wing limit
  for (const AR of [6, 8, 10]) {
    const span = 2, taper = 0.35;
    const rootChord = (2 * span) / (AR * (1 + taper));
    const ll = liftingLine({ span, rootChord, taperRatio: taper, terms: 24 });
    const ell = (2 * Math.PI) / (1 + 2 / AR);
    rows.push(caseRow('Aerodynamics', `ll-cla-${AR}`, `Lift slope, AR ${AR}, taper 0.35 (vs. elliptic wing)`, ll.cla, ell, 100 * rel(ll.cla, ell), 2, '%', REF.anderson));
    rows.push(caseRow('Aerodynamics', `ll-e-${AR}`, `Span efficiency, AR ${AR}, taper 0.35`, ll.e, 1, 100 * (1 - ll.e), 3, '% below 1', REF.anderson));
  }
  // 4. Radio link
  for (const [f, d, ref] of [[2.4e9, 1000, 100.05], [868e6, 10000, 111.21], [5.8e9, 500, 101.69]]) {
    const L = freeSpaceLoss(d, f);
    rows.push(caseRow('Radio link', `fspl-${f / 1e6}-${d}`, `Free-space loss, ${f / 1e6} MHz at ${d / 1000} km`, L, ref, L - ref, 0.05, 'dB', REF.friis));
  }
  const ber = bitErrorRate('bpsk', 10 ** 0.96);
  rows.push(caseRow('Radio link', 'ber-bpsk-9.6', 'BPSK bit-error rate at 9.6 dB', ber, 1e-5, 100 * rel(ber, 1e-5), 5, '%', REF.proakis));
  // 5. Meteorology
  for (const [t, u] of [[20, 0.5], [30, 0.8], [-20, 0.6], [0, 1]]) {
    const td = dewPoint(t, u), ref = buckDewPoint(t, u);
    rows.push(caseRow('Meteorology', `td-${t}-${u}`, `Dew point, ${t} °C and ${Math.round(u * 100)} % RH`, td, ref, td - ref, 0.15, 'K', REF.buck));
  }
  const s = defaultSounding();
  const { track } = ascentTrack(s.params, s.params.payloadMass ?? 1, s.gas ?? 'helium');
  const sondeRows = simulateRadiosonde(track, { ...s.radiosonde, tempOffset: 0 });
  const tp = tropopause(sondeRows.map((r) => ({ z: r.z, T: r.truth.T, p: r.truth.p })));
  const tpRef = geopotentialToGeometric(11000);
  rows.push(caseRow('Meteorology', 'tropopause-isa', 'WMO tropopause on the ISA profile', (tp?.z ?? NaN) / 1000, tpRef / 1000, ((tp?.z ?? NaN) - tpRef) / 1000, 0.3, 'km', REF.wmo));
  // 6. Reproducibility (internal): seeded simulations repeat exactly
  const again = simulateRadiosonde(track, { ...s.radiosonde, tempOffset: 0 });
  const same = again.length === sondeRows.length && again.every((r, i) => r.T === sondeRows[i].T && r.rh === sondeRows[i].rh);
  rows.push(caseRow('Reproducibility', 'seeded-radiosonde', 'Seeded radiosonde simulation repeats bit for bit', same ? 1 : 0, 1, same ? 0 : 1, 0, '', 'Seeded generator (js/engineering/random.js)', 'internal'));
  // 7. Assurance logic (internal): weapon-related tests never offered; redundancy lowers loss
  const doc = { modules: { components: { items: [] }, sounding: { enabled: true } }, requirements: {} };
  const m = qualificationMatrix(doc, {});
  const weaponFree = !m.rows.some((r) => /519|522|gunfire|ballistic/i.test(`${r.ref} ${r.title}`));
  rows.push(caseRow('Assurance', 'no-weapon-tests', 'No weapon-related test methods are offered', weaponFree ? 1 : 0, 1, weaponFree ? 0 : 1, 0, '', 'Project scope (docs/engineering-models.md §30)', 'internal'));
  const fm = seedRows({ components: { items: [] }, rotors: 6, motorTolerant: false, checks: [] });
  const six = reliabilitySummary({ rows: fm, hours: 0.5, environment: 'au', rotors: 6, target: 1e-3 });
  const four = reliabilitySummary({ rows: fm, hours: 0.5, environment: 'au', rotors: 4, target: 1e-3 });
  const better = six.lossPerFlight < four.lossPerFlight;
  rows.push(caseRow('Assurance', 'motor-redundancy', 'Six rotors (5-of-6) lose fewer aircraft than four', six.lossPerFlight, four.lossPerFlight, better ? 0 : 1, 0, '', 'k-out-of-n reliability (§31)', 'internal'));

  const groups = [...new Set(rows.map((r) => r.group))].map((g) => ({ group: g, cases: rows.filter((r) => r.group === g).length, passed: rows.filter((r) => r.group === g && r.pass).length }));
  return { generated: new Date().toISOString(), cases: rows.length, passed: rows.filter((r) => r.pass).length, groups, rows, references: REF };
}

const fmt = (v) => (typeof v !== 'number' ? String(v) : v === 0 ? '0' : Math.abs(v) >= 1000 || Math.abs(v) < 1e-3 ? v.toExponential(3) : v.toPrecision(5));

export function resultsMarkdown(res, version) {
  const lines = [
    '# AEROLAB X validation benchmarks',
    '',
    `Generated by \`npm run benchmarks\` (AEROLAB X ${version}). **${res.passed} of ${res.cases} cases pass.**`,
    '',
    '| Group | Cases | Passed |', '|---|---|---|',
    ...res.groups.map((g) => `| ${g.group} | ${g.cases} | ${g.passed} |`),
    '',
    '| Case | Model | Reference | Error | Tolerance | Result |', '|---|---|---|---|---|---|',
    ...res.rows.map((r) => `| ${r.name} | ${fmt(r.model)} | ${fmt(r.reference)} | ${fmt(r.error)} ${r.unit} | ${r.tolerance} ${r.unit} | ${r.pass ? 'Pass' : '**Fail**'} |`),
    '',
    '## References',
    '',
    ...Object.values(res.references).map((s) => `- ${s}`),
    '',
    'Internal cases (reproducibility, assurance logic) check the software, not the physics.',
  ];
  return lines.join('\n');
}

export function resultsLatex(res) {
  const esc = (s) => String(s).replace(/([&%#_$])/g, '\\$1').replace(/₀/g, '$_0$').replace(/−/g, '$-$').replace(/×/g, '$\\times$');
  return [
    '% Generated by npm run benchmarks. Do not edit by hand.',
    '\\begin{table}[t]', '\\centering',
    `\\caption{Validation benchmarks: ${res.passed} of ${res.cases} cases within tolerance.}`, '\\label{tab:benchmarks}',
    '\\begin{tabular}{lrr}', '\\hline', 'Group & Cases & Passed \\\\', '\\hline',
    ...res.groups.map((g) => `${esc(g.group)} & ${g.cases} & ${g.passed} \\\\`),
    '\\hline', `Total & ${res.cases} & ${res.passed} \\\\`, '\\hline', '\\end{tabular}', '\\end{table}',
  ].join('\n');
}

/** LaTeX macros with the headline numbers, so the manuscript never carries hand-copied values. */
export function resultsMacros(res, version) {
  const by = (pre) => res.rows.filter((r) => r.id.startsWith(pre));
  const maxAbs = (rows) => Math.max(...rows.map((r) => Math.abs(r.error)));
  const balloon = by('burst-');
  const inside = balloon.filter((r) => r.error === 0).length;
  const lines = {
    AppVersion: version,
    BenchCases: res.cases, BenchPassed: res.passed,
    IsaMaxPressureErr: maxAbs(by('isa-p-')).toExponential(1),
    IsaMaxDensityErr: maxAbs(by('isa-rho-')).toExponential(1),
    BalloonCases: balloon.length, BalloonInside: inside, BalloonMaxOutside: maxAbs(balloon).toFixed(2),
    LLMaxSlopeErr: maxAbs(by('ll-cla-')).toFixed(2), LLMinE: Math.min(...by('ll-e-').map((r) => r.model)).toFixed(3),
    FsplMaxErr: maxAbs(by('fspl-')).toFixed(3), BerErr: maxAbs(by('ber-')).toFixed(1),
    DewMaxErr: maxAbs(by('td-')).toFixed(3), TropErr: (1000 * maxAbs(by('tropopause'))).toFixed(0),
  };
  return ['% Generated by npm run benchmarks. Do not edit by hand.', ...Object.entries(lines).map(([k, v]) => `\\newcommand{\\${k}}{${v}}`)].join('\n');
}
