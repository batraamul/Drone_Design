/**
 * Interactive calculators embedded in lessons. Each is a real, tested model call;
 * none of them fabricates data.
 */
import { h } from '../../utils/dom.js';
import { field, formatForInput, parseNumber, provenanceBadge, selectControl, nextId } from '../../ui/components.js';
import { DIMENSIONS, convert, toSI, fromSI, unitsFor } from '../../engineering/units.js';
import { isa, densityAltitude, MIN_ALTITUDE, MAX_ALTITUDE } from '../../engineering/atmosphere.js';
import { formatNumber } from '../../utils/format.js';
import { lineChart } from '../../visualisation/plots.js';
import { wingPlanform } from '../../engineering/geometry.js';
import { rotorOperatingPoint } from '../../engineering/propulsion.js';
import { balloonAscent, defaultSounding } from '../../engineering/sounding.js';
import { G0 } from '../../engineering/atmosphere.js';
import { liftingLine } from '../../engineering/aerodynamics.js';
import { tubeSection, armCheck, MATERIALS } from '../../engineering/structures.js';

const n = (value, digits = 5) => formatNumber(value, { digits });

function numberInput({ id, value, onInput, label, unit }) {
  const input = h('input', { id, class: 'input input--number', type: 'text', inputmode: 'decimal', value: String(value), autocomplete: 'off', 'aria-label': label });
  input.addEventListener('input', () => onInput(input.value));
  return unit ? h('div', { class: 'quantity' }, input, h('span', { class: 'quantity__unit' }, unit)) : input;
}

function resultTable(rows, caption) {
  return h(
    'table',
    { class: 'table table--compact result-table' },
    h('caption', { class: 'visually-hidden' }, caption),
    h('tbody', null, rows.map(([label, value, note]) => h('tr', null, h('th', { scope: 'row' }, label), h('td', { class: 'mono' }, value), note ? h('td', { class: 'muted' }, note) : h('td')))),
  );
}

// ---- Uncertainty propagation ------------------------------------------------------------

function uncertaintyCalculator() {
  const state = { energy: '100', energyU: '5', power: '400', powerU: '10' };
  const output = h('div', { class: 'calc__output', 'aria-live': 'polite' });
  const ids = { e: nextId('u'), eu: nextId('u'), p: nextId('u'), pu: nextId('u') };
  const update = () => {
    const values = Object.fromEntries(Object.entries(state).map(([k, v]) => [k, parseNumber(v)]));
    const bad = Object.entries(values).find(([, v]) => v.error || v.value === null || v.value < 0);
    if (bad || values.power.value === 0) {
      output.replaceChildren(h('p', { class: 'field__error' }, 'Enter non-negative numbers (power must be above zero).'));
      return;
    }
    const energyJ = toSI(values.energy.value, 'Wh');
    const t = energyJ / values.power.value;
    const rel = Math.sqrt((values.energyU.value / 100) ** 2 + (values.powerU.value / 100) ** 2);
    output.replaceChildren(
      resultTable(
        [
          ['Endurance t = E / P', `${n(fromSI(t, 'min'), 4)} min`, provenanceBadge('analytical')],
          ['Relative uncertainty', `± ${n(rel * 100, 3)} %`, '√[(u_E/E)² + (u_P/P)²]'],
          ['Absolute uncertainty', `± ${n(fromSI(t * rel, 'min'), 3)} min`, 'one standard uncertainty'],
        ],
        'Uncertainty calculation result',
      ),
    );
  };
  const make = (key, id, label, unit) => field({ id, label, control: numberInput({ id, value: state[key], label, unit, onInput: (v) => { state[key] = v; update(); } }) });
  update();
  return h(
    'div',
    { class: 'calc' },
    h('div', { class: 'calc__inputs' }, make('energy', ids.e, 'Usable energy E', 'Wh'), make('energyU', ids.eu, 'Uncertainty of E', '%'), make('power', ids.p, 'Average power P', 'W'), make('powerU', ids.pu, 'Uncertainty of P', '%')),
    output,
    h('p', { class: 'calc__note' }, 'Assumes constant power and independent input uncertainties (first-order propagation).'),
  );
}

// ---- Unit converter ------------------------------------------------------------------------

function unitConverter() {
  const dimensions = Object.entries(DIMENSIONS).filter(([key]) => key !== 'dimensionless');
  const state = { dimension: 'energy', value: '74', from: 'Wh', to: 'J', capacity: '5000', voltage: '14.8' };
  const output = h('p', { class: 'calc__result mono', 'aria-live': 'polite' });
  const batteryOutput = h('div', { class: 'calc__output', 'aria-live': 'polite' });
  const fromId = nextId('cv');
  const toId = nextId('cv');
  const dimId = nextId('cv');
  const valueId = nextId('cv');
  let fromSelect;
  let toSelect;
  const unitOptions = () => unitsFor(state.dimension).map((u) => ({ value: u, label: u }));
  const rebuildSelects = () => {
    const units = unitsFor(state.dimension);
    if (!units.includes(state.from)) state.from = units[0];
    if (!units.includes(state.to)) state.to = units[1] ?? units[0];
    fromSelect.replaceWith((fromSelect = selectControl({ id: fromId, options: unitOptions(), value: state.from, onChange: (v) => { state.from = v; update(); } })));
    toSelect.replaceWith((toSelect = selectControl({ id: toId, options: unitOptions(), value: state.to, onChange: (v) => { state.to = v; update(); } })));
  };
  const update = () => {
    const parsed = parseNumber(state.value);
    if (parsed.error || parsed.value === null) {
      output.textContent = parsed.error ?? 'Enter a value to convert.';
    } else {
      const result = convert(parsed.value, state.from, state.to);
      output.textContent = `${formatForInput(parsed.value)} ${state.from} = ${n(result, 7)} ${state.to}`;
    }
    const q = parseNumber(state.capacity);
    const v = parseNumber(state.voltage);
    if (q.error || v.error || q.value === null || v.value === null || q.value < 0 || v.value < 0) {
      batteryOutput.replaceChildren(h('p', { class: 'field__error' }, 'Enter a non-negative capacity and voltage.'));
    } else {
      const energy = toSI(q.value, 'mAh') * v.value;
      batteryOutput.replaceChildren(
        resultTable(
          [
            ['Charge Q', `${n(toSI(q.value, 'mAh'), 6)} C`, `${n(q.value / 1000, 5)} Ah`],
            ['Nominal energy E = Q·V', `${n(fromSI(energy, 'Wh'), 5)} Wh`, `${n(energy / 1000, 5)} kJ`],
          ],
          'Battery energy result',
        ),
      );
    }
  };
  fromSelect = selectControl({ id: fromId, options: unitOptions(), value: state.from, onChange: (value) => { state.from = value; update(); } });
  toSelect = selectControl({ id: toId, options: unitOptions(), value: state.to, onChange: (value) => { state.to = value; update(); } });
  const dimensionSelect = selectControl({
    id: dimId,
    options: dimensions.map(([key, def]) => ({ value: key, label: def.label })),
    value: state.dimension,
    onChange: (value) => {
      state.dimension = value;
      rebuildSelects();
      update();
    },
  });
  const valueInput = numberInput({ id: valueId, value: state.value, label: 'Value to convert', onInput: (v) => { state.value = v; update(); } });
  const capId = nextId('cv');
  const voltId = nextId('cv');
  update();
  return h(
    'div',
    { class: 'calc' },
    h('h4', { class: 'calc__heading' }, 'Unit converter'),
    h('div', { class: 'calc__inputs' }, field({ id: dimId, label: 'Quantity', control: dimensionSelect }), field({ id: valueId, label: 'Value', control: valueInput }), field({ id: fromId, label: 'From', control: fromSelect }), field({ id: toId, label: 'To', control: toSelect })),
    output,
    h('h4', { class: 'calc__heading' }, 'Battery nominal energy'),
    h(
      'div',
      { class: 'calc__inputs' },
      field({ id: capId, label: 'Capacity', control: numberInput({ id: capId, value: state.capacity, label: 'Capacity', unit: 'mAh', onInput: (v) => { state.capacity = v; update(); } }) }),
      field({ id: voltId, label: 'Nominal voltage', control: numberInput({ id: voltId, value: state.voltage, label: 'Nominal voltage', unit: 'V', onInput: (v) => { state.voltage = v; update(); } }) }),
    ),
    batteryOutput,
    h('p', { class: 'calc__note' }, 'Nominal energy only: voltage sag, temperature, ageing and reserve are not included.'),
  );
}

// ---- ISA calculator ----------------------------------------------------------------------

function isaProfiles(maxAltitude) {
  const points = [];
  const top = Math.min(maxAltitude, MAX_ALTITUDE);
  for (let i = 0; i <= 80; i += 1) {
    const z = (top * i) / 80;
    points.push({ z, air: isa(z) });
  }
  return points;
}

function isaCalculator() {
  const state = { altitude: '1500', unit: 'm', mode: 'geometric', deltaT: '0' };
  const altitudeId = nextId('isa');
  const unitId = nextId('isa');
  const modeId = nextId('isa');
  const deltaId = nextId('isa');
  const output = h('div', { class: 'calc__output', 'aria-live': 'polite' });
  const charts = h('div', { class: 'chart-row' });
  const update = () => {
    const altitude = parseNumber(state.altitude);
    const deltaT = parseNumber(state.deltaT);
    if (altitude.error || altitude.value === null || deltaT.error) {
      output.replaceChildren(h('p', { class: 'field__error' }, altitude.error ?? deltaT.error ?? 'Enter an altitude.'));
      charts.replaceChildren();
      return;
    }
    let air;
    try {
      air = isa(toSI(altitude.value, state.unit), { geopotential: state.mode === 'geopotential', deltaT: deltaT.value ?? 0 });
    } catch (error) {
      output.replaceChildren(h('p', { class: 'field__error' }, error.message));
      charts.replaceChildren();
      return;
    }
    let densityAlt = '—';
    try {
      densityAlt = `${n(densityAltitude(air.density), 5)} m`;
    } catch {
      densityAlt = 'outside troposphere';
    }
    output.replaceChildren(
      h('p', { class: 'calc__meta' }, provenanceBadge('analytical'), ` ${air.layer} · geometric ${n(air.altitude, 6)} m · geopotential ${n(air.geopotentialAltitude, 6)} m`),
      resultTable(
        [
          ['Temperature T', `${n(air.temperature, 6)} K`, `${n(air.temperature - 273.15, 4)} °C`],
          ['Pressure p', `${n(air.pressure, 6)} Pa`, `${n(air.pressure / 100, 6)} hPa`],
          ['Density ρ', `${n(air.density, 5)} kg/m³`, `σ = ${n(air.densityRatio, 4)}`],
          ['Pressure ratio δ', n(air.pressureRatio, 5), 'p / p₀'],
          ['Temperature ratio θ', n(air.temperatureRatio, 5), 'T / T₀'],
          ['Speed of sound a', `${n(air.speedOfSound, 5)} m/s`, '√(γRT)'],
          ['Dynamic viscosity μ', `${n(air.dynamicViscosity, 5)} Pa·s`, 'Sutherland'],
          ['Kinematic viscosity ν', `${n(air.kinematicViscosity, 5)} m²/s`, 'μ / ρ'],
          ['Density altitude', densityAlt, 'ISA altitude with the same ρ'],
        ],
        'Standard atmosphere results',
      ),
    );
    const topAltitude = Math.max(12000, Math.min(MAX_ALTITUDE, Math.ceil((air.altitude * 1.5) / 4000) * 4000));
    const profile = isaProfiles(topAltitude);
    const km = (z) => z / 1000;
    charts.replaceChildren(
      lineChart({
        points: profile.map((p) => [p.air.temperature, km(p.z)]),
        marker: [air.temperature - (deltaT.value ?? 0), km(air.altitude)],
        title: 'ISA temperature',
        description: `Standard temperature profile from 0 to ${km(topAltitude)} km; marker at the selected altitude.`,
        xLabel: 'Temperature (K)',
        yLabel: 'Altitude (km)',
      }),
      lineChart({
        points: profile.map((p) => [p.air.density, km(p.z)]),
        marker: [isa(air.altitude).density, km(air.altitude)],
        title: 'ISA density',
        description: `Standard density profile from 0 to ${km(topAltitude)} km; marker at the selected altitude (ΔT = 0).`,
        xLabel: 'Density (kg/m³)',
        yLabel: 'Altitude (km)',
        tone: 'secondary',
      }),
    );
  };
  const altitudeInput = numberInput({ id: altitudeId, value: state.altitude, label: 'Altitude', onInput: (v) => { state.altitude = v; update(); } });
  const unitSelect = selectControl({ id: unitId, options: ['m', 'km', 'ft'].map((u) => ({ value: u, label: u })), value: state.unit, onChange: (v) => { state.unit = v; update(); } });
  const modeSelect = selectControl({
    id: modeId,
    options: [
      { value: 'geometric', label: 'Geometric (AMSL)' },
      { value: 'geopotential', label: 'Geopotential' },
    ],
    value: state.mode,
    onChange: (v) => {
      state.mode = v;
      update();
    },
  });
  const deltaInput = numberInput({ id: deltaId, value: state.deltaT, label: 'Temperature deviation', unit: 'K', onInput: (v) => { state.deltaT = v; update(); } });
  update();
  return h(
    'div',
    { class: 'calc' },
    h(
      'div',
      { class: 'calc__inputs' },
      field({ id: altitudeId, label: 'Altitude', control: altitudeInput, hint: `${MIN_ALTITUDE} m to ${Math.round(MAX_ALTITUDE)} m` }),
      field({ id: unitId, label: 'Unit', control: unitSelect }),
      field({ id: modeId, label: 'Altitude type', control: modeSelect }),
      field({ id: deltaId, label: 'ISA deviation ΔT', control: deltaInput, hint: 'At pressure altitude' }),
    ),
    output,
    charts,
  );
}

// ---- Multirotor hover (momentum theory) -------------------------------------------------

function hoverCalculator() {
  const state = { mass: '1.5', rotors: '4', diameter: '10', arm: '225', altitude: '0' };
  const ids = Object.fromEntries(Object.keys(state).map((k) => [k, nextId('hv')]));
  const output = h('div', { class: 'calc__output', 'aria-live': 'polite' });
  const charts = h('div', { class: 'chart-row' });
  const update = () => {
    const v = Object.fromEntries(Object.entries(state).map(([k, x]) => [k, parseNumber(x)]));
    const rotors = v.rotors.value;
    if (Object.values(v).some((x) => x.error || x.value === null) || v.mass.value <= 0 || v.diameter.value <= 0 || v.arm.value <= 0 || !Number.isInteger(rotors) || rotors < 3 || rotors > 12 || v.altitude.value < MIN_ALTITUDE || v.altitude.value > 20000) {
      output.replaceChildren(h('p', { class: 'field__error' }, 'Enter a positive mass, diameter and arm length, 3–12 rotors (whole number) and an altitude between −5 000 and 20 000 m.'));
      charts.replaceChildren();
      return;
    }
    const D = toSI(v.diameter.value, 'in');
    const R = toSI(v.arm.value, 'mm');
    const rho = isa(v.altitude.value).density;
    const W = v.mass.value * G0;
    const A = (rotors * Math.PI * D * D) / 4;
    const s = 2 * R * Math.sin(Math.PI / rotors);
    const power = (area) => W * Math.sqrt(W / (2 * rho * area));
    output.replaceChildren(
      resultTable(
        [
          ['Axis spacing s = 2R sin(π/n)', `${n(s * 1000, 4)} mm`, ''],
          ['Tip clearance s − D', `${n((s - D) * 1000, 4)} mm`, s - D < 0 ? 'Propellers overlap!' : s - D < 0.1 * D ? 'Below 10 % of D' : 'OK'],
          ['Total disc area A', `${n(A, 4)} m²`, provenanceBadge('analytical')],
          ['Disc loading DL', `${n(W / A, 4)} Pa`, 'm g₀ / A'],
          ['Air density ρ (ISA)', `${n(rho, 4)} kg/m³`, `at ${v.altitude.value} m`],
          ['Ideal induced velocity v_h', `${n(Math.sqrt(W / A / (2 * rho)), 4)} m/s`, '√(DL / 2ρ)'],
          ['Ideal hover power', `${n(power(A), 4)} W`, 'lower bound (figure of merit = 1)'],
        ],
        'Hover calculation result',
      ),
    );
    const points = [];
    for (let d = 5; d <= 32; d += 0.5) points.push([d, power((rotors * Math.PI * toSI(d, 'in') ** 2) / 4)]);
    charts.replaceChildren(
      lineChart({
        points,
        marker: [v.diameter.value, power(A)],
        title: 'Ideal hover power vs propeller diameter',
        description: `Ideal hover power for ${v.mass.value} kg on ${rotors} rotors, propeller diameter 5–32 in; marker at the chosen diameter.`,
        xLabel: 'Propeller diameter (in)',
        yLabel: 'Ideal power (W)',
      }),
    );
  };
  const make = (key, label, unit) => field({ id: ids[key], label, control: numberInput({ id: ids[key], value: state[key], label, unit, onInput: (x) => { state[key] = x; update(); } }) });
  update();
  return h(
    'div',
    { class: 'calc' },
    h('div', { class: 'calc__inputs' }, make('mass', 'Take-off mass m', 'kg'), make('rotors', 'Number of rotors n', ''), make('diameter', 'Propeller diameter D', 'in'), make('arm', 'Rotor distance from centre R', 'mm'), make('altitude', 'Altitude (ISA)', 'm')),
    output,
    charts,
    h('p', { class: 'calc__note' }, 'Ideal momentum theory on a regular ring of rotors, one rotor per axis. Real rotors need more power; see the lesson text.'),
  );
}

// ---- Wing planform and tail volume ------------------------------------------------------

function planformCalculator() {
  const state = { span: '2', root: '0.3', taper: '0.6', sweep: '0', sh: '0.096', sv: '0.045', arm: '0.8' };
  const ids = Object.fromEntries(Object.keys(state).map((k) => [k, nextId('pf')]));
  const output = h('div', { class: 'calc__output', 'aria-live': 'polite' });
  const update = () => {
    const v = Object.fromEntries(Object.entries(state).map(([k, x]) => [k, parseNumber(x)]));
    if (Object.values(v).some((x) => x.error || x.value === null) || v.span.value <= 0 || v.root.value <= 0 || v.taper.value <= 0 || v.taper.value > 1.5 || Math.abs(v.sweep.value) >= 80 || v.sh.value < 0 || v.sv.value < 0 || v.arm.value <= 0) {
      output.replaceChildren(h('p', { class: 'field__error' }, 'Enter positive dimensions, a taper ratio up to 1.5 and a sweep below 80°.'));
      return;
    }
    const wp = wingPlanform({ span: v.span.value, rootChord: v.root.value, taperRatio: v.taper.value, sweepLE: toSI(v.sweep.value, 'deg') });
    const VH = (v.sh.value * v.arm.value) / (wp.area * wp.mac);
    const VV = (v.sv.value * v.arm.value) / (wp.area * v.span.value);
    output.replaceChildren(
      resultTable(
        [
          ['Wing area S', `${n(wp.area, 4)} m²`, provenanceBadge('analytical')],
          ['Aspect ratio AR', n(wp.aspectRatio, 4), 'b² / S'],
          ['Mean aerodynamic chord c̄', `${n(wp.mac, 4)} m`, `at ȳ = ${n(wp.yMac, 4)} m`],
          ['Quarter-chord sweep', `${n(fromSI(wp.sweepQC, 'deg'), 4)}°`, ''],
          ['Horizontal tail volume V_H', n(VH, 3), VH < 0.4 ? 'Below the typical 0.4–0.7' : VH > 0.7 ? 'Above the typical 0.4–0.7' : 'Typical'],
          ['Vertical tail volume V_V', n(VV, 3), VV < 0.02 ? 'Below the typical 0.02–0.05' : VV > 0.05 ? 'Above the typical 0.02–0.05' : 'Typical'],
        ],
        'Planform calculation result',
      ),
    );
  };
  const make = (key, label, unit) => field({ id: ids[key], label, control: numberInput({ id: ids[key], value: state[key], label, unit, onInput: (x) => { state[key] = x; update(); } }) });
  update();
  return h(
    'div',
    { class: 'calc' },
    h('div', { class: 'calc__inputs' }, make('span', 'Span b', 'm'), make('root', 'Root chord c_r', 'm'), make('taper', 'Taper ratio λ', ''), make('sweep', 'Leading-edge sweep', '°'), make('sh', 'Horizontal tail area S_h', 'm²'), make('sv', 'Vertical tail area S_v', 'm²'), make('arm', 'Tail arm l_t', 'm')),
    output,
    h('p', { class: 'calc__note' }, 'Typical ranges from conceptual-design statistics (Raymer, table 6.4): guidance, not stability proof.'),
  );
}

// ---- Regulator input current and battery life ------------------------------------------

function regulatorCalculator() {
  const state = { cells: '4', capacity: '5000', vout: '5.3', iout: '1.07', eta: '90', iq: '10' };
  const ids = Object.fromEntries(Object.keys(state).map((k) => [k, nextId('rg')]));
  const output = h('div', { class: 'calc__output', 'aria-live': 'polite' });
  const update = () => {
    const v = Object.fromEntries(Object.entries(state).map(([k, x]) => [k, parseNumber(x)]));
    if (Object.values(v).some((x) => x.error || x.value === null) || !Number.isInteger(v.cells.value) || v.cells.value < 1 || v.cells.value > 24 || v.capacity.value <= 0 || v.vout.value <= 0 || v.iout.value < 0 || v.eta.value <= 0 || v.eta.value > 100 || v.iq.value < 0) {
      output.replaceChildren(h('p', { class: 'field__error' }, 'Enter 1–24 cells, positive capacity and output voltage, a non-negative output current and an efficiency of 1–100 %.'));
      return;
    }
    const eta = v.eta.value / 100;
    const iq = toSI(v.iq.value, 'mA');
    const vmin = v.cells.value * 3.3;
    const vmax = v.cells.value * 4.2;
    const vnom = v.cells.value * 3.7;
    const iinWorst = iq + (v.vout.value * v.iout.value) / (eta * vmin);
    const iinNom = iq + (v.vout.value * v.iout.value) / (eta * vnom);
    const power = iinNom * vnom;
    const energy = toSI(v.capacity.value, 'mAh') * vnom;
    output.replaceChildren(
      resultTable(
        [
          ['Battery voltage range', `${n(vmin, 4)} – ${n(vmax, 4)} V`, `${v.cells.value}S LiPo (3.3–4.2 V/cell)`],
          ['Regulator input current (worst case)', `${n(iinWorst * 1000, 4)} mA`, `at ${n(vmin, 3)} V`],
          ['Regulator input current (nominal)', `${n(iinNom * 1000, 4)} mA`, `at ${n(vnom, 3)} V`],
          ['Power from the battery', `${n(power, 4)} W`, provenanceBadge('analytical')],
          ['Battery life at this load', `${n(fromSI(energy / Math.max(power, 1e-12), 'h'), 4)} h`, 'no reserve, ideal capacity'],
        ],
        'Regulator calculation result',
      ),
    );
  };
  const make = (key, label, unit) => field({ id: ids[key], label, control: numberInput({ id: ids[key], value: state[key], label, unit, onInput: (x) => { state[key] = x; update(); } }) });
  update();
  return h(
    'div',
    { class: 'calc' },
    h('div', { class: 'calc__inputs' }, make('cells', 'Cells in series n', ''), make('capacity', 'Capacity Q', 'mAh'), make('vout', 'Output voltage V_out', 'V'), make('iout', 'Output current I_out', 'A'), make('eta', 'Efficiency η', '%'), make('iq', 'Quiescent current I_q', 'mA')),
    output,
    h('p', { class: 'calc__note' }, 'Switching regulator, constant load. Real batteries deliver less than their rated capacity.'),
  );
}

// ---- Motor + propeller operating point ----------------------------------------------------

function motorCalculator() {
  const state = { thrust: '350', diameter: '10', ct: '0.11', cp: '0.044', kv: '920', resistance: '100', i0: '0.5', altitude: '0' };
  const ids = Object.fromEntries(Object.keys(state).map((k) => [k, nextId('mc')]));
  const output = h('div', { class: 'calc__output', 'aria-live': 'polite' });
  const update = () => {
    const v = Object.fromEntries(Object.entries(state).map(([k, x]) => [k, parseNumber(x)]));
    if (Object.values(v).some((x) => x.error || x.value === null) || v.thrust.value <= 0 || v.diameter.value <= 0 || v.ct.value <= 0 || v.cp.value <= 0 || v.kv.value <= 0 || v.resistance.value < 0 || v.i0.value < 0 || v.altitude.value < MIN_ALTITUDE || v.altitude.value > 20000) {
      output.replaceChildren(h('p', { class: 'field__error' }, 'Enter positive thrust, diameter, coefficients and K_v, non-negative R and I₀, and an altitude between −5 000 and 20 000 m.'));
      return;
    }
    const op = rotorOperatingPoint({ thrust: toSI(v.thrust.value, 'gf'), rho: isa(v.altitude.value).density, diameter: toSI(v.diameter.value, 'in'), ct: v.ct.value, cp: v.cp.value, kv: v.kv.value, resistance: toSI(v.resistance.value, 'mΩ'), noLoadCurrent: v.i0.value });
    output.replaceChildren(
      resultTable(
        [
          ['Propeller speed', `${n(op.rpm, 4)} rpm`, 'n = √(T/(C_T ρ D⁴))'],
          ['Shaft power', `${n(op.shaftPower, 4)} W`, 'P = C_P ρ n³ D⁵'],
          ['Torque', `${n(op.torque * 1000, 4)} N·mm`, 'Q = P/(2πn)'],
          ['Motor current', `${n(op.current, 4)} A`, 'I = Q/K_t + I₀'],
          ['Motor voltage', `${n(op.voltage, 4)} V`, 'V = 60n/K_v + IR'],
          ['Motor efficiency', `${n(op.efficiency * 100, 3)} %`, provenanceBadge('analytical')],
          ['Figure of merit of the propeller', n(v.ct.value ** 1.5 / (Math.SQRT2 * v.cp.value), 3), 'C_T^1.5/(√2 C_P)'],
        ],
        'Motor operating point',
      ),
    );
  };
  const make = (key, label, unit) => field({ id: ids[key], label, control: numberInput({ id: ids[key], value: state[key], label, unit, onInput: (x) => { state[key] = x; update(); } }) });
  update();
  return h(
    'div',
    { class: 'calc' },
    h('div', { class: 'calc__inputs' }, make('thrust', 'Thrust per rotor', 'gf'), make('diameter', 'Propeller diameter', 'in'), make('ct', 'C_T', ''), make('cp', 'C_P', ''), make('kv', 'K_v', 'rpm/V'), make('resistance', 'Winding resistance', 'mΩ'), make('i0', 'No-load current', 'A'), make('altitude', 'Altitude (ISA)', 'm')),
    output,
    h('p', { class: 'calc__note' }, 'Static coefficients; steady hover. Gram-force (gf) is the thrust unit on most propeller test sheets.'),
  );
}

// ---- Balloon ascent and burst ---------------------------------------------------------------

function balloonCalculator() {
  const base = defaultSounding().params;
  const state = { balloon: '2000', burst: '10.5', payload: '1.5', train: '0.25', free: '1.2', release: '33' };
  const ids = Object.fromEntries(Object.keys(state).map((k) => [k, nextId('bc')]));
  const output = h('div', { class: 'calc__output', 'aria-live': 'polite' });
  const update = () => {
    const v = Object.fromEntries(Object.entries(state).map(([k, x]) => [k, parseNumber(x)]));
    if (Object.values(v).some((x) => x.error || x.value === null) || v.balloon.value <= 0 || v.burst.value <= 0 || v.payload.value <= 0 || v.train.value < 0 || v.free.value <= 0 || v.release.value <= 0 || v.release.value > 45) {
      output.replaceChildren(h('p', { class: 'field__error' }, 'Enter positive masses, burst diameter and free lift, and a release altitude up to 45 km.'));
      return;
    }
    const a = balloonAscent({ ...base, balloonMass: toSI(v.balloon.value, 'g'), burstDiameter: v.burst.value, trainMass: v.train.value, freeLift: v.free.value, launchElevation: 0, releaseAltitude: v.release.value * 1000 }, v.payload.value);
    output.replaceChildren(
      resultTable(
        [
          ['Neck lift to weigh off', `${n(a.neckLift, 4)} kg`, 'train + aircraft + free lift'],
          ['Helium at launch', `${n(a.launchVolume, 4)} m³`, `${n(a.launchDiameter, 3)} m diameter`],
          ['Ascent rate at launch', `${n(a.launchRate, 3)} m/s`, 'w = √(2F/(ρ C_D A))'],
          ['Predicted burst altitude', a.burstAltitude === null ? 'above 60 km' : `${n(a.burstAltitude / 1000, 3)} km`, provenanceBadge('analytical')],
          [a.reachesRelease ? 'Time to release altitude' : 'Bursts before release!', a.reachesRelease ? `${n(a.timeToRelease / 60, 3)} min` : '—', a.reachesRelease ? `mean ${n(a.meanRate, 3)} m/s` : 'use a larger balloon or less free lift'],
        ],
        'Balloon calculation result',
      ),
    );
  };
  const make = (key, label, unit) => field({ id: ids[key], label, control: numberInput({ id: ids[key], value: state[key], label, unit, onInput: (x) => { state[key] = x; update(); } }) });
  update();
  return h(
    'div',
    { class: 'calc' },
    h('div', { class: 'calc__inputs' }, make('balloon', 'Balloon mass', 'g'), make('burst', 'Burst diameter', 'm'), make('payload', 'Aircraft mass', 'kg'), make('train', 'Flight train', 'kg'), make('free', 'Free lift', 'kg'), make('release', 'Release altitude', 'km')),
    output,
    h('p', { class: 'calc__note' }, 'Helium, launch at sea level, constant drag coefficient 0.3. Real burst altitudes scatter by a few kilometres.'),
  );
}


// ---- Drag polar and stall ---------------------------------------------------------------------

function polarCalculator() {
  const state = { mass: '3', span: '2', root: '0.3', taper: '0.6', cd0: '0.025', clmax: '1.2', speed: '18', altitude: '300' };
  const ids = Object.fromEntries(Object.keys(state).map((k) => [k, nextId('pc')]));
  const output = h('div', { class: 'calc__output', 'aria-live': 'polite' });
  const update = () => {
    const v = Object.fromEntries(Object.entries(state).map(([k, x]) => [k, parseNumber(x)]));
    if (Object.values(v).some((x) => x.error || x.value === null) || v.mass.value <= 0 || v.span.value <= 0 || v.root.value <= 0 || v.taper.value <= 0 || v.taper.value > 1 || v.cd0.value <= 0 || v.clmax.value <= 0 || v.speed.value <= 0 || v.altitude.value < MIN_ALTITUDE || v.altitude.value > 20000) {
      output.replaceChildren(h('p', { class: 'field__error' }, 'Enter positive values, a taper ratio between 0 and 1, and an altitude between −5 000 and 20 000 m.'));
      return;
    }
    const b = v.span.value;
    const cr = v.root.value;
    const lam = v.taper.value;
    const S = (b * cr * (1 + lam)) / 2;
    const AR = (b * b) / S;
    const ll = liftingLine({ span: b, rootChord: cr, taperRatio: lam, a0: 6 });
    const e = 1 / (1 / ll.e + 0.38 * v.cd0.value * Math.PI * AR);
    const k = 1 / (Math.PI * AR * e);
    const rho = isa(v.altitude.value).density;
    const W = v.mass.value * G0;
    const cl = (2 * W) / (rho * v.speed.value ** 2 * S);
    const ld = cl / (v.cd0.value + k * cl * cl);
    const vs = Math.sqrt((2 * W) / (rho * S * v.clmax.value));
    const clStar = Math.sqrt(v.cd0.value / k);
    const vmd = Math.sqrt((2 * W) / (rho * S * clStar));
    output.replaceChildren(
      resultTable(
        [
          ['Wing area / aspect ratio', `${n(S, 3)} m² / ${n(AR, 3)}`, 'S = b c_r (1+λ)/2'],
          ['Span efficiency (lifting line)', n(ll.e, 3), 'e = 1/(1+δ)'],
          ['Oswald factor', n(e, 3), '1/e = 1/e_LL + 0.38 C_D0 π AR'],
          ['Best L/D', n(0.5 * Math.sqrt(1 / (v.cd0.value * k)), 3), '½ √(π AR e / C_D0)'],
          ['Cruise C_L and L/D', `${n(cl, 3)} and ${n(ld, 3)}`, 'C_L = 2W/(ρV²S)'],
          ['Stall speed', `${n(vs, 3)} m/s`, cl > 0.8 * v.clmax.value ? provenanceBadge('conceptual-estimate') : 'V_s = √(2W/(ρ S C_Lmax))'],
          ['Best-glide / best-endurance speed', `${n(vmd, 3)} / ${n(vmd / 3 ** 0.25, 3)} m/s`, 'V_md, V_mp = V_md/3^¼'],
        ],
        'Drag polar and speeds',
      ),
    );
  };
  const make = (key, label, unit) => field({ id: ids[key], label, control: numberInput({ id: ids[key], value: state[key], label, unit, onInput: (x) => { state[key] = x; update(); } }) });
  update();
  return h(
    'div',
    { class: 'calc' },
    h('div', { class: 'calc__inputs' }, make('mass', 'Mass', 'kg'), make('span', 'Span', 'm'), make('root', 'Root chord', 'm'), make('taper', 'Taper ratio', ''), make('cd0', 'C_D0', ''), make('clmax', 'Wing C_Lmax', ''), make('speed', 'Cruise speed', 'm/s'), make('altitude', 'Altitude (ISA)', 'm')),
    output,
    h('p', { class: 'calc__note' }, 'Untwisted straight-tapered wing, section slope 6 per rad. Conceptual estimate.'),
  );
}

// ---- Tube beam (arm or spar) ---------------------------------------------------------------------

function beamCalculator() {
  const state = { thrust: '15', length: '200', outer: '12', wall: '1', tip: '80', rpm: '6000' };
  const ids = Object.fromEntries(Object.keys(state).map((k) => [k, nextId('bc')]));
  const output = h('div', { class: 'calc__output', 'aria-live': 'polite' });
  const update = () => {
    const v = Object.fromEntries(Object.entries(state).map(([k, x]) => [k, parseNumber(x)]));
    if (Object.values(v).some((x) => x.error || x.value === null) || v.thrust.value <= 0 || v.length.value <= 0 || v.outer.value <= 0 || v.wall.value <= 0 || 2 * v.wall.value >= v.outer.value || v.tip.value < 0 || v.rpm.value <= 0) {
      output.replaceChildren(h('p', { class: 'field__error' }, 'Enter positive values; the wall must be thinner than half the diameter.'));
      return;
    }
    const mat = MATERIALS[0];
    const c = armCheck({ thrust: v.thrust.value, length: v.length.value / 1000, tipMass: v.tip.value / 1000, safetyFactor: 1.5, material: mat, outer: v.outer.value / 1000, wall: v.wall.value / 1000, rotorHz: v.rpm.value / 60 });
    const sec = tubeSection(v.outer.value / 1000, v.wall.value / 1000);
    output.replaceChildren(
      resultTable(
        [
          ['Second moment of area', `${n(sec.I * 1e12, 4)} mm⁴`, 'I = π(D⁴ − d⁴)/64'],
          ['Bending stress (×1.5)', `${n(c.stress / 1e6, 3)} MPa`, `allowable ${n(mat.strength / 1e6, 3)} MPa`],
          ['Margin of safety', `${n(c.margin * 100, 3)} %`, c.margin < 0 ? 'FAILS — use a bigger tube' : 'σ_allow/σ − 1'],
          ['Tip deflection', `${n(c.deflection * 1000, 3)} mm`, 'δ = F L³/(3EI)'],
          ['First bending frequency', `${n(c.frequency, 3)} Hz`, c.resonance ? `near ${c.resonance}!` : `1P = ${n(v.rpm.value / 60, 3)} Hz`],
          ['Tube mass', `${n(c.mass * 1000, 3)} g`, 'ρ A L'],
        ],
        'Carbon tube cantilever (typical properties)',
      ),
    );
  };
  const make = (key, label, unit) => field({ id: ids[key], label, control: numberInput({ id: ids[key], value: state[key], label, unit, onInput: (x) => { state[key] = x; update(); } }) });
  update();
  return h(
    'div',
    { class: 'calc' },
    h('div', { class: 'calc__inputs' }, make('thrust', 'Tip load (max thrust)', 'N'), make('length', 'Length', 'mm'), make('outer', 'Outer diameter', 'mm'), make('wall', 'Wall thickness', 'mm'), make('tip', 'Tip mass (motor + prop)', 'g'), make('rpm', 'Rotor speed in hover', 'rpm')),
    output,
    h('p', { class: 'calc__note' }, 'Carbon tube, E = 70 GPa, allowable 500 MPa (typical values). Safety factor 1.5.'),
  );
}

// ---- Centre of gravity and phugoid -----------------------------------------------------------

function cgCalculator() {
  const state = { m1: '450', x1: '120', m2: '900', x2: '0', m3: '300', x3: '-150', V: '15' };
  const ids = Object.fromEntries(Object.keys(state).map((k) => [k, nextId('cg')]));
  const output = h('div', { class: 'calc__output', 'aria-live': 'polite' });
  const update = () => {
    const v = Object.fromEntries(Object.entries(state).map(([k, x]) => [k, parseNumber(x)]));
    if (Object.values(v).some((x) => x.error || x.value === null) || v.m1.value < 0 || v.m2.value < 0 || v.m3.value < 0 || v.m1.value + v.m2.value + v.m3.value <= 0 || v.V.value <= 0) {
      output.replaceChildren(h('p', { class: 'field__error' }, 'Enter masses (g, not negative) and positions (mm); a positive speed.'));
      return;
    }
    const M = v.m1.value + v.m2.value + v.m3.value;
    const x = (v.m1.value * v.x1.value + v.m2.value * v.x2.value + v.m3.value * v.x3.value) / M;
    const I = [1, 2, 3].reduce((sum, k) => sum + (v[`m${k}`].value / 1000) * ((v[`x${k}`].value - x) / 1000) ** 2, 0);
    const wp = (Math.SQRT2 * G0) / v.V.value;
    output.replaceChildren(
      resultTable(
        [
          ['Total mass', `${n(M, 4)} g`, 'm = Σ mᵢ'],
          ['CG position', `${n(x, 4)} mm`, 'x_cg = Σ mᵢ xᵢ / Σ mᵢ'],
          ['Pitch inertia of these masses', `${n(I, 3)} kg·m²`, 'I = Σ mᵢ (xᵢ − x_cg)²'],
          ['Phugoid period (Lanchester)', `${n((2 * Math.PI) / wp, 3)} s`, 'ω_p ≈ √2 g / V'],
        ],
        'Balance and phugoid',
      ),
    );
  };
  const make = (key, label, unit) => field({ id: ids[key], label, control: numberInput({ id: ids[key], value: state[key], label, unit, onInput: (x) => { state[key] = x; update(); } }) });
  update();
  return h(
    'div',
    { class: 'calc' },
    h('div', { class: 'calc__inputs' }, make('m1', 'Battery mass', 'g'), make('x1', 'Battery position', 'mm'), make('m2', 'Airframe mass', 'g'), make('x2', 'Airframe position', 'mm'), make('m3', 'Payload mass', 'g'), make('x3', 'Payload position', 'mm'), make('V', 'Airspeed', 'm/s')),
    output,
    h('p', { class: 'calc__note' }, 'Point masses along one axis. Moving the heaviest part moves the CG most.'),
  );
}

// ---- Camera ground resolution -----------------------------------------------------------------

function gsdCalculator() {
  const state = { sw: '13.2', f: '8.8', nw: '5472', H: '100', of: '75', os: '65', V: '10', sh: '8.8' };
  const ids = Object.fromEntries(Object.keys(state).map((k) => [k, nextId('gsd')]));
  const output = h('div', { class: 'calc__output', 'aria-live': 'polite' });
  const update = () => {
    const v = Object.fromEntries(Object.entries(state).map(([k, x]) => [k, parseNumber(x)]));
    if (Object.values(v).some((x) => x.error || x.value === null) || v.sw.value <= 0 || v.sh.value <= 0 || v.f.value <= 0 || v.nw.value < 1 || v.H.value <= 0 || v.V.value <= 0 || v.of.value < 0 || v.of.value >= 100 || v.os.value < 0 || v.os.value >= 100) {
      output.replaceChildren(h('p', { class: 'field__error' }, 'Enter positive values; overlaps from 0 to 99 %.'));
      return;
    }
    const gsd = (v.sw.value * v.H.value) / (v.f.value * v.nw.value); // mm·m/mm → m
    const W = (v.sw.value * v.H.value) / v.f.value;
    const L = (v.sh.value * v.H.value) / v.f.value;
    const dp = L * (1 - v.of.value / 100);
    const dl = W * (1 - v.os.value / 100);
    output.replaceChildren(
      resultTable(
        [
          ['Ground sample distance', `${n(gsd * 100, 3)} cm/pixel`, 'GSD = s_w H / (f N_w)'],
          ['Footprint', `${n(W, 3)} m × ${n(L, 3)} m`, 'W = s_w H / f, L = s_h H / f'],
          ['Photo every', `${n(dp, 3)} m = ${n(dp / v.V.value, 3)} s`, 'd_p = L (1 − o_f)'],
          ['Line spacing', `${n(dl, 3)} m`, 'd_l = W (1 − o_s)'],
          ['Area per hour', `${n((dl * v.V.value * 3600) / 1e4, 3)} ha`, 'd_l × V × 3600 s'],
        ],
        'Camera geometry',
      ),
    );
  };
  const make = (key, label, unit) => field({ id: ids[key], label, control: numberInput({ id: ids[key], value: state[key], label, unit, onInput: (x) => { state[key] = x; update(); } }) });
  update();
  return h(
    'div',
    { class: 'calc' },
    h('div', { class: 'calc__inputs' }, make('sw', 'Sensor width', 'mm'), make('sh', 'Sensor height', 'mm'), make('f', 'Focal length', 'mm'), make('nw', 'Image width', 'px'), make('H', 'Height above ground', 'm'), make('V', 'Ground speed', 'm/s'), make('of', 'Front overlap', '%'), make('os', 'Side overlap', '%')),
    output,
    h('p', { class: 'calc__note' }, 'Nadir camera over flat ground, long side across the flight line. Defaults: a 1-inch 20 MP camera.'),
  );
}

function linkCalculator() {
  const state = { f: '866', p: '20', gt: '2', gr: '5', lc: '1', d: '5', b: '64', nf: '6', snr: '3' };
  const ids = Object.fromEntries(Object.keys(state).map((k) => [k, nextId('lkc')]));
  const output = h('div', { class: 'calc__output', 'aria-live': 'polite' });
  const update = () => {
    const v = Object.fromEntries(Object.entries(state).map(([k, x]) => [k, parseNumber(x)]));
    if (Object.values(v).some((x) => x.error || x.value === null) || v.f.value <= 0 || v.d.value <= 0 || v.b.value <= 0 || v.nf.value < 0) {
      output.replaceChildren(h('p', { class: 'field__error' }, 'Enter a positive frequency, distance and bandwidth, and a noise figure of 0 dB or more.'));
      return;
    }
    const lambda = 299792458 / (v.f.value * 1e6);
    const fspl = 20 * Math.log10((4 * Math.PI * v.d.value * 1000) / lambda);
    const prx = v.p.value + v.gt.value + v.gr.value - v.lc.value - fspl;
    const noise = -174 + 10 * Math.log10(v.b.value * 1000) + v.nf.value;
    const sens = noise + v.snr.value;
    const margin = prx - sens;
    const range = (lambda / (4 * Math.PI)) * 10 ** ((v.p.value + v.gt.value + v.gr.value - v.lc.value - sens - 10) / 20);
    output.replaceChildren(
      resultTable(
        [
          ['Free-space path loss', `${n(fspl, 4)} dB`, 'FSPL = 20 log10(4π d / λ)'],
          ['Received power', `${n(prx, 4)} dBm`, 'P_rx = P_tx + G_t + G_r − L_c − FSPL'],
          ['Noise floor', `${n(noise, 4)} dBm`, 'N = −174 + 10 log10 B + NF'],
          ['Sensitivity', `${n(sens, 4)} dBm`, 'S = N + SNR_req'],
          ['Margin', `${n(margin, 3)} dB`, 'M = P_rx − S'],
          ['Free-space range with 10 dB margin', `${n(range / 1000, 3)} km`, 'd = (λ/4π) 10^((P_tx + G − L_c − S − 10)/20)'],
        ],
        'Link budget',
      ),
    );
  };
  const make = (key, label, unit) => field({ id: ids[key], label, control: numberInput({ id: ids[key], value: state[key], label, unit, onInput: (x) => { state[key] = x; update(); } }) });
  update();
  return h(
    'div',
    { class: 'calc' },
    h('div', { class: 'calc__inputs' }, make('f', 'Frequency', 'MHz'), make('p', 'Transmit power', 'dBm'), make('gt', 'Transmit antenna gain', 'dBi'), make('gr', 'Receive antenna gain', 'dBi'), make('lc', 'Cable loss', 'dB'), make('d', 'Distance', 'km'), make('b', 'Bandwidth', 'kHz'), make('nf', 'Noise figure', 'dB'), make('snr', 'SNR needed', 'dB')),
    output,
    h('p', { class: 'calc__note' }, 'Free space, clear line of sight. Defaults: a 100 mW sub-GHz telemetry radio at 5 km. The Radio Link Laboratory adds ground reflection, horizon and Fresnel zone.'),
  );
}

function mlpCalculator() {
  const state = { layers: '7, 8, 8, 1', regions: '200', gops: '10' };
  const ids = Object.fromEntries(Object.keys(state).map((k) => [k, nextId('mlp')]));
  const output = h('div', { class: 'calc__output', 'aria-live': 'polite' });
  const update = () => {
    const sizes = state.layers.split(/[,\s]+/).filter(Boolean).map(Number);
    const reg = parseNumber(state.regions);
    const g = parseNumber(state.gops);
    if (sizes.length < 2 || sizes.some((x) => !Number.isInteger(x) || x < 1 || x > 100000) || reg.error || reg.value === null || reg.value < 0 || g.error || g.value === null || g.value <= 0) {
      output.replaceChildren(h('p', { class: 'field__error' }, 'Enter layer sizes as whole numbers separated by commas (at least two), and positive regions and throughput.'));
      return;
    }
    let params = 0;
    let macs = 0;
    for (let i = 1; i < sizes.length; i++) { params += sizes[i - 1] * sizes[i] + sizes[i]; macs += sizes[i - 1] * sizes[i]; }
    const ops = 2 * macs * reg.value;
    output.replaceChildren(
      resultTable(
        [
          ['Weights and biases', `${params.toLocaleString('en')}`, 'Σ (n_in n_out + n_out)'],
          ['Multiply-accumulates per input', `${macs.toLocaleString('en')}`, 'Σ n_in n_out'],
          ['Memory at 32-bit floats', `${n((params * 4) / 1024, 3)} KiB`, '4 bytes per parameter'],
          ['Time for all regions', `${n((ops / (g.value * 1e9)) * 1e6, 3)} µs`, 't = 2 MAC N / R'],
        ],
        'Network size',
      ),
    );
  };
  const make = (key, label, unit, text = false) => field({ id: ids[key], label, control: text ? (() => { const el = h('input', { id: ids[key], type: 'text', value: state[key], class: 'input', inputmode: 'numeric' }); el.addEventListener('input', () => { state[key] = el.value; update(); }); return el; })() : numberInput({ id: ids[key], value: state[key], label, unit, onInput: (x) => { state[key] = x; update(); } }) });
  update();
  return h(
    'div',
    { class: 'calc' },
    h('div', { class: 'calc__inputs' }, make('layers', 'Layer sizes (input, hidden…, output)', '', true), make('regions', 'Inputs per frame', ''), make('gops', 'Sustained throughput', 'GOPS')),
    output,
    h('p', { class: 'calc__note' }, 'Fully connected layers. Defaults: the Build 9 tree detector (7–8–8–1) on 200 regions per photo.'),
  );
}

export const WIDGETS = Object.freeze({
  uncertainty: uncertaintyCalculator,
  units: unitConverter,
  isa: isaCalculator,
  hover: hoverCalculator,
  planform: planformCalculator,
  regulator: regulatorCalculator,
  motor: motorCalculator,
  balloon: balloonCalculator,
  polar: polarCalculator,
  beam: beamCalculator,
  cg: cgCalculator,
  gsd: gsdCalculator,
  link: linkCalculator,
  mlp: mlpCalculator,
});
