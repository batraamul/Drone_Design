/**
 * Micro Drone Laboratory (Build 8): why small drones fly for less time, where this design sits
 * on the scaling curve, and a quasi-steady flapping-wing hover study.
 * Data: modules.micro. Model: js/engineering/micro.js. Educational only.
 */
import { h, debounce } from '../utils/dom.js';
import { icon } from '../ui/icons.js';
import { badge, button, card, checkCard, derivedList, emptyState, field, formatQuantity, nextId, pageHeader, provenanceBadge, quantityInput, selectControl } from '../ui/components.js';
import { FLAPPING_FIELDS, FLAPPING_PRESETS, SCALING_FIELDS, flappingHover } from '../engineering/micro.js';
import { lineChart } from '../visualisation/plots.js';

const PATH = ['modules', 'micro'];

function numberRow(ctx, { key, f, value, onCommit, provenance = 'user-input' }) {
  const id = nextId('mc');
  const control = quantityInput({
    id,
    label: f.label,
    siUnit: f.unit,
    units: f.displayUnits,
    unit: ctx.prefs.displayUnit(`mc.${key}`, f.displayUnits[0]),
    valueSI: value,
    validate: (si) => (si === null ? 'A value is required' : si < f.min || si > f.max ? `Must be between ${f.min} and ${f.max} ${f.unit}` : null),
    onCommit,
    onUnitChange: (u) => ctx.prefs.setDisplayUnit(`mc.${key}`, u),
  });
  return { key, control, element: h('div', { class: 'requirement', dataset: { field: key } }, field({ id, label: `${f.label} (${f.symbol})`, control: control.element, hint: f.help }), h('span', { class: 'requirement__badge' }, provenanceBadge(provenance))) };
}

function scalingCard(ctx) {
  const st = ctx.store.doc.modules.micro.scaling;
  const rows = Object.entries(SCALING_FIELDS).map(([key, f]) => numberRow(ctx, { key, f, value: st[key], onCommit: (si) => ctx.store.set([...PATH, 'scaling', key], si, { label: `Set ${f.label.toLowerCase()}` }) }));
  return {
    element: card({ title: 'Scaling assumptions', icon: 'insect', class: 'span-2', description: 'The same quadrotor shrunk or grown: these two numbers stay fixed while everything else scales.', body: h('div', { class: 'requirement-list' }, rows.map((r) => r.element)) }),
    sync: (force) => rows.forEach((r) => r.control.update(ctx.store.doc.modules.micro.scaling[r.key], { force })),
  };
}

function flappingCard(ctx) {
  const { store } = ctx;
  const m = store.doc.modules.micro;
  const pickId = nextId('mc');
  const pick = selectControl({
    id: pickId,
    options: [...FLAPPING_PRESETS.map((p) => ({ value: p.id, label: p.name })), { value: '__own', label: 'My own wing' }],
    value: m.presetId ?? '__own',
    onChange: (v) => {
      const p = FLAPPING_PRESETS.find((x) => x.id === v);
      if (p) store.set(PATH, { ...store.doc.modules.micro, presetId: p.id, flapping: { ...p.values } }, { label: `Choose ${p.name}`, coalesce: false });
      else store.set([...PATH, 'presetId'], null, { label: 'Use my own wing', coalesce: false });
    },
  });
  const rows = Object.entries(FLAPPING_FIELDS).map(([key, f]) => numberRow(ctx, { key, f, value: m.flapping[key], provenance: m.presetId ? 'illustrative' : 'user-input', onCommit: (si) => store.set(PATH, { ...store.doc.modules.micro, presetId: null, flapping: { ...store.doc.modules.micro.flapping, [key]: si } }, { label: `Set ${f.label.toLowerCase()}` }) }));
  return {
    element: card({ title: 'Flapping-wing hover', icon: 'insect', class: 'span-2', description: 'How hummingbirds and insects hover, and what an insect-scale robot needs. Presets are rounded illustrative values.', body: h('div', { class: 'stack' }, field({ id: pickId, label: 'Flyer', control: pick }), h('div', { class: 'requirement-list' }, rows.map((r) => r.element))) }),
    sync: (force) => rows.forEach((r) => r.control.update(store.doc.modules.micro.flapping[r.key], { force })),
  };
}

function results(ctx, r) {
  const st = (label, value, unit, display, tone) => h('div', { class: ['stat', tone ? `stat--${tone}` : null] }, h('span', { class: 'stat__label' }, label), h('span', { class: 'stat__value mono' }, Number.isFinite(value) ? formatQuantity(value, unit, display, { digits: 3 }) : '—'));
  const d = r.design;
  const sweep = r.sweep;
  const endurance = sweep.map((p) => [p.mass * 1000, p.endurance / 60]);
  const fm = sweep.map((p) => [p.mass * 1000, p.figureOfMerit]);
  const eta = sweep.map((p) => [p.mass * 1000, p.motorEfficiency]);
  const f = r.flapping;
  const fl = r.settings.flapping;
  const freqs = Array.from({ length: 41 }, (_, k) => fl.frequency * (0.5 + (k / 40) * 1.5));
  const clCurve = freqs.map((fr) => [fr, flappingHover({ ...fl, frequency: fr }).clRequired]);
  const pCurve = freqs.map((fr) => [fr, flappingHover({ ...fl, frequency: fr }).specificPower]);
  const yMaxCl = Math.min(6, Math.max(2.6, ...clCurve.map((p) => p[1]).filter((v) => v < 6)));
  return [
    card({
      title: 'Small drones fly for less time',
      icon: 'insect',
      class: 'span-2',
      description: 'Typical hover time of geometrically similar quadrotors (the line) and your design (the dot). Small rotors work at low Reynolds number, small motors are less efficient and small cells store less energy.',
      body: h(
        'div',
        { class: 'stack' },
        d ? h('div', { class: 'stat-grid' },
          st('Your take-off mass', d.mass, 'kg', d.mass < 1 ? 'g' : 'kg', 'accent'),
          st('Your hover/cruise time', d.endurance, 's', 'min'),
          st('Typical for this mass', d.model.endurance, 's', 'min'),
          d.reynolds ? st('Rotor Reynolds number', d.reynolds, '1', '1') : null,
          d.figureOfMerit ? st('Expected figure of merit', d.figureOfMerit, '1', '1') : null,
        ) : h('p', { class: 'muted' }, 'Add a battery and propulsion to place your design on the curve.'),
        h('div', { class: 'chart-row' },
          lineChart({ points: endurance, xLog: true, marker: d?.endurance ? [d.mass * 1000, d.endurance / 60] : undefined, title: 'Hover time against take-off mass', description: 'Geometrically similar quadrotors with the battery share and disc loading above.', xLabel: 'Take-off mass (g)', yLabel: 'Hover time (min)' }),
          lineChart({ points: fm, extra: [{ points: eta, label: 'motor efficiency', dashed: true }], label: 'rotor figure of merit', xLog: true, yDomain: [0, 1], title: 'Why: efficiency falls at small size', description: 'Rotor figure of merit and motor efficiency (empirical fits, illustrative).', xLabel: 'Take-off mass (g)', yLabel: 'Efficiency', tone: 'secondary' }),
        ),
      ),
    }),
    card({
      title: 'Flapping-wing results',
      icon: 'insect',
      class: 'span-2',
      description: 'Quasi-steady model: real insects get extra lift from a leading-edge vortex and wake capture.',
      body: h(
        'div',
        { class: 'stack' },
        h('div', { class: 'stat-grid' },
          st('Reynolds number', f.reynolds, '1', '1'),
          st('Lift coefficient needed', f.clRequired, '1', '1', f.clRequired > 2.5 ? 'danger' : f.clRequired > 1.2 ? 'warn' : 'accent'),
          st('Wing-tip speed (mean)', f.tipSpeed, 'm/s', 'm/s'),
          st('Induced power', f.inducedPower, 'W', f.power < 0.1 ? 'mW' : 'W'),
          st('Profile power', f.profilePower, 'W', f.power < 0.1 ? 'mW' : 'W'),
          st('Power per kilogram', f.specificPower, 'W/kg', 'W/kg'),
        ),
        h('div', { class: 'chart-row' },
          lineChart({ points: clCurve.map(([x, y]) => [x, Math.min(y, yMaxCl)]), marker: [fl.frequency, Math.min(f.clRequired, yMaxCl)], yDomain: [0, yMaxCl], title: 'Lift coefficient needed against wingbeat frequency', description: 'Steady wings reach about 1; flapping wings with a leading-edge vortex about 1.5–2.5.', xLabel: 'Wingbeat frequency (Hz)', yLabel: 'C_L needed' }),
          lineChart({ points: pCurve, marker: [fl.frequency, f.specificPower], title: 'Aerodynamic power per kilogram', description: 'Faster flapping needs less lift per stroke but more profile power.', xLabel: 'Wingbeat frequency (Hz)', yLabel: 'P/m (W/kg)', tone: 'secondary' }),
        ),
      ),
    }),
    card({
      title: 'Checks and calculations',
      icon: 'checkCircle',
      class: 'span-2',
      body: h('div', { class: 'stack' },
        r.checks.length ? h('div', { class: 'check-list' }, r.checks.map((c) => checkCard(c, ctx.prefs))) : null,
        h('ul', { class: 'scope-list' }, r.notes.map((n) => h('li', null, n))),
        derivedList(r.derived, ctx.prefs),
      ),
    }),
  ];
}

export async function mount(container, ctx) {
  const { store } = ctx;
  let editors = [];
  let out = null;
  let key = null;
  const structure = () => (store.doc ? String(store.doc.modules.micro.presetId) : 'none');
  const header = () => pageHeader({ title: 'Micro Drone Laboratory', icon: 'insect', subtitle: 'Scaling limits of small and bio-inspired aircraft: rotors at low Reynolds number and flapping wings.', badges: [badge('Build 8', 'neutral'), badge('Educational models', 'info')] });
  const render = () => {
    if (!out) return;
    const r = ctx.engineering.micro();
    out.replaceChildren(...(r ? results(ctx, r) : []));
  };
  const build = () => {
    key = structure();
    out = null;
    if (!store.doc) {
      container.replaceChildren(header(), emptyState({ icon: 'insect', title: 'Open a project first', message: 'The scaling curve places your design; the micro quadcopter example is a good start.', actions: [button({ label: 'Start from an example', icon: 'copy', variant: 'primary', onClick: () => ctx.actions.newFromExample() })] }));
      return;
    }
    editors = [scalingCard(ctx), flappingCard(ctx)];
    out = h('div', { class: 'page-grid span-2 results-grid' });
    container.replaceChildren(
      header(),
      h('div', { class: 'notice notice--warning', role: 'note' }, icon('warning', { size: 18 }), h('p', null, h('strong', null, 'Teaching models. '), 'Simplified models cannot validate insect-scale flight hardware; small rotors, motors and flapping wings must be measured. The empirical fits are illustrative.')),
      h('div', { class: 'page-grid' }, ...editors.map((e) => e.element), out),
    );
    render();
  };
  const refresh = debounce(render, 80);
  build();
  const offs = [
    store.on('change', ({ undo, redo }) => {
      if (structure() !== key) return build();
      if (undo || redo) editors.forEach((e) => e.sync(true));
      refresh();
    }),
    store.on('load', () => build()),
  ];
  return () => offs.forEach((off) => off());
}
