/**
 * Radio Link Laboratory (Build 8): will the telemetry, control or video link reach the
 * furthest point of the mission? Link budget, path loss with ground reflection, radio
 * horizon, Fresnel zone, range, and an educational software-defined-radio view.
 * Data: modules.link. Model: js/engineering/link.js.
 */
import { h, s as svg, debounce } from '../utils/dom.js';
import { icon } from '../ui/icons.js';
import { badge, button, card, checkCard, derivedList, emptyState, field, formatQuantity, nextId, pageHeader, provenanceBadge, quantityInput, selectControl } from '../ui/components.js';
import { LINK_FIELDS, MODULATIONS, PROPAGATION_MODELS, RADIO_PRESETS, constellationDemo, radioPreset, wattsToDbm } from '../engineering/link.js';
import { lineChart } from '../visualisation/plots.js';
import { flowBar } from '../ui/design-flow.js';

const PATH = ['modules', 'link'];

function numberRow(ctx, { key, f, value, onCommit, provenance = 'user-input', disabled = false }) {
  const id = nextId('lk');
  const control = quantityInput({
    id,
    label: f.label,
    siUnit: f.unit,
    units: f.displayUnits,
    unit: ctx.prefs.displayUnit(`lk.${key}`, f.displayUnits[0]),
    valueSI: value,
    validate: (si) => (si === null ? (f.optional ? null : 'A value is required') : si < f.min || si > f.max ? `Must be between ${f.min} and ${f.max} ${f.unit}` : null),
    onCommit,
    onUnitChange: (u) => ctx.prefs.setDisplayUnit(`lk.${key}`, u),
  });
  if (disabled) control.element.querySelectorAll('input, select').forEach((el) => { el.disabled = true; });
  return { key, control, element: h('div', { class: 'requirement', dataset: { field: key } }, field({ id, label: `${f.label} (${f.symbol})`, control: control.element, hint: f.help }), h('span', { class: 'requirement__badge' }, provenanceBadge(provenance))) };
}

function settingRows(ctx, keys, { provenance, disabledKeys = [] } = {}) {
  const st = ctx.store.doc.modules.link.settings;
  return keys.map((key) => numberRow(ctx, { key, f: LINK_FIELDS[key], value: st[key], provenance, disabled: disabledKeys.includes(key), onCommit: (si) => ctx.store.set([...PATH, 'settings', key], si, { label: `Set ${LINK_FIELDS[key].label.toLowerCase()}` }) }));
}

function radioCard(ctx) {
  const { store } = ctx;
  const link = store.doc.modules.link;
  const radios = (store.doc.modules.components.items ?? []).filter((c) => c.type === 'telemetry' && typeof c.specs?.frequency === 'number');
  const pickId = nextId('lk');
  const value = link.source === 'component' && radios.length ? `part:${radios.find((r) => r.id === link.componentId)?.id ?? radios[0].id}` : link.presetId ? `preset:${link.presetId}` : '__own';
  const pick = selectControl({
    id: pickId,
    options: [...radios.map((r) => ({ value: `part:${r.id}`, label: `From the parts list: ${r.name}` })), ...RADIO_PRESETS.map((p) => ({ value: `preset:${p.id}`, label: p.name })), { value: '__own', label: 'My own radio (enter its data)' }],
    value,
    onChange: (v) => {
      if (v.startsWith('part:')) return store.set(PATH, { ...store.doc.modules.link, source: 'component', componentId: v.slice(5), presetId: null }, { label: 'Use the radio from the parts list', coalesce: false });
      if (v.startsWith('preset:')) {
        const p = radioPreset(v.slice(7));
        return store.set(PATH, { ...store.doc.modules.link, source: 'manual', componentId: null, presetId: p.id, settings: { ...store.doc.modules.link.settings, ...p.values } }, { label: `Choose ${p.name}`, coalesce: false });
      }
      return store.set(PATH, { ...store.doc.modules.link, source: 'manual', componentId: null, presetId: null }, { label: 'Use my own radio data', coalesce: false });
    },
  });
  const fromPart = link.source === 'component' && radios.length;
  const part = fromPart ? radios.find((r) => r.id === link.componentId) ?? radios[0] : null;
  const preset = !fromPart && link.presetId ? radioPreset(link.presetId) : null;
  const provenance = fromPart ? part.provenance ?? 'illustrative' : preset ? 'illustrative' : 'user-input';
  const rows = settingRows(ctx, fromPart ? ['bandwidth', 'noiseFigure', 'requiredSnr'] : ['frequency', 'txPower', 'bandwidth', 'noiseFigure', 'requiredSnr'], { provenance });
  return {
    element: card({
      title: 'Radio',
      icon: 'antenna',
      class: 'span-2',
      body: h(
        'div',
        { class: 'stack' },
        field({ id: pickId, label: 'Radio', control: pick }),
        fromPart ? h('p', { class: 'muted' }, `Frequency ${formatQuantity(part.specs.frequency, 'Hz', 'MHz', { digits: 4 })} and transmit power ${part.specs.txPower ? `${wattsToDbm(part.specs.txPower).toFixed(1)} dBm` : '(not given; using the value below)'} come from the part. Change them in the Avionics Laboratory.`) : null,
        preset ? h('p', { class: 'muted' }, `${preset.use} Typical rounded values; enter your radio’s datasheet for real work.`) : null,
        h('div', { class: 'requirement-list' }, rows.map((r) => r.element)),
      ),
    }),
    sync: (force) => rows.forEach((r) => r.control.update(store.doc.modules.link.settings[r.key], { force })),
  };
}

function pathCard(ctx) {
  const { store } = ctx;
  const rows = settingRows(ctx, ['txGain', 'rxGain', 'cableLoss', 'groundHeight', 'fadeMargin', 'distance', 'altitude']);
  const modelId = nextId('lk');
  const model = selectControl({ id: modelId, options: PROPAGATION_MODELS.map((m) => ({ value: m.id, label: m.label })), value: store.doc.modules.link.model, onChange: (v) => store.set([...PATH, 'model'], v, { label: 'Set propagation model' }) });
  return {
    element: card({ title: 'Antennas and path', icon: 'route', class: 'span-2', description: 'Leave distance and height blank to check the furthest point of the mission plan.', body: h('div', { class: 'requirement-list' }, ...rows.map((r) => r.element), field({ id: modelId, label: 'Propagation model', control: model })) }),
    sync: (force) => rows.forEach((r) => r.control.update(store.doc.modules.link.settings[r.key], { force })),
  };
}

function budgetTable(r) {
  const s = r.settings;
  const row = (label, value, strong = false) => h('tr', strong ? { class: 'table__total' } : null, h('th', { scope: 'row' }, label), h('td', { class: 'mono num' }, `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(1)} dB`));
  return h(
    'table',
    { class: 'table table--compact budget' },
    h('caption', null, 'Link budget, aircraft to ground'),
    h(
      'tbody',
      null,
      h('tr', null, h('th', { scope: 'row' }, 'Transmit power'), h('td', { class: 'mono num' }, `${s.txPower.toFixed(1)} dBm`)),
      row('Aircraft antenna', s.txGain),
      row('Ground antenna', s.rxGain),
      row('Cables and connectors', -s.cableLoss),
      row(`Path loss at ${(r.distance / 1000).toFixed(2)} km (${r.model === 'two-ray' ? 'two-ray' : 'free space'})`, -r.pathLoss),
      h('tr', { class: 'table__total' }, h('th', { scope: 'row' }, 'Received power'), h('td', { class: 'mono num' }, `${r.received.toFixed(1)} dBm`)),
      h('tr', null, h('th', { scope: 'row' }, 'Receiver sensitivity'), h('td', { class: 'mono num' }, `${r.sensitivity.toFixed(1)} dBm`)),
      h('tr', { class: ['table__total', r.margin < 0 ? 'budget__total--bad' : r.margin < s.fadeMargin ? 'budget__total--warn' : null] }, h('th', { scope: 'row' }, 'Margin'), h('td', { class: 'mono num' }, `${r.margin.toFixed(1)} dB`)),
    ),
  );
}

/** Scatter plot of received symbols (I/Q). */
function constellationPlot(demo) {
  const W = 280;
  const c = W / 2;
  const k = W / 4.4;
  return h(
    'figure',
    { class: 'iq' },
    svg(
      'svg',
      { viewBox: `0 0 ${W} ${W}`, role: 'img', 'aria-label': `${demo.modulation.toUpperCase()} constellation at ${demo.esn0Db.toFixed(1)} dB: ${(demo.symbolErrorRate * 100).toFixed(2)} % of symbols wrong` },
      svg('line', { x1: 0, x2: W, y1: c, y2: c, class: 'iq__axis' }),
      svg('line', { y1: 0, y2: W, x1: c, x2: c, class: 'iq__axis' }),
      ...demo.points.map((p) => svg('circle', { cx: (c + p.i * k).toFixed(1), cy: (c - p.q * k).toFixed(1), r: 1.6, class: p.ok ? 'iq__pt' : 'iq__pt iq__pt--err' })),
      ...demo.reference.map(([i, q]) => svg('circle', { cx: (c + i * k).toFixed(1), cy: (c - q * k).toFixed(1), r: 4, class: 'iq__ref' })),
      svg('text', { x: W - 6, y: c - 6, 'text-anchor': 'end', class: 'iq__label' }, 'I'),
      svg('text', { x: c + 6, y: 14, class: 'iq__label' }, 'Q'),
    ),
    h('figcaption', { class: 'muted' }, 'Received symbols with noise; red ones are decoded as the wrong symbol. Rings: the ideal points.'),
  );
}

function sdrCard(ctx, r, state) {
  const modId = nextId('lk');
  const snrId = nextId('lk');
  const mod = selectControl({ id: modId, options: MODULATIONS.map((m) => ({ value: m.id, label: m.label })), value: ctx.store.doc.modules.link.modulation, onChange: (v) => ctx.store.set([...PATH, 'modulation'], v, { label: 'Set modulation' }) });
  const snr = Math.max(-5, Math.min(30, state.snr ?? r.snr));
  const slider = h('input', { id: snrId, type: 'range', min: '-5', max: '30', step: '0.5', value: String(snr), 'aria-valuetext': `${snr} dB` });
  const out = h('div', { class: 'stack' });
  const draw = (value) => {
    const demo = constellationDemo({ modulation: ctx.store.doc.modules.link.modulation, snrDb: value, symbols: 3000 });
    out.replaceChildren(
      h('div', { class: 'chart-row' }, constellationPlot(demo), h('div', { class: 'stat-grid' },
        h('div', { class: 'stat' }, h('span', { class: 'stat__label' }, 'SNR shown (Es/N0)'), h('span', { class: 'stat__value mono' }, `${value.toFixed(1)} dB`)),
        h('div', { class: 'stat' }, h('span', { class: 'stat__label' }, 'Eb/N0'), h('span', { class: 'stat__value mono' }, `${demo.ebn0Db.toFixed(1)} dB`)),
        h('div', { class: 'stat' }, h('span', { class: 'stat__label' }, 'Symbols wrong (simulated)'), h('span', { class: 'stat__value mono' }, `${(demo.symbolErrorRate * 100).toFixed(2)} %`)),
        h('div', { class: 'stat' }, h('span', { class: 'stat__label' }, 'Bit-error rate (theory)'), h('span', { class: 'stat__value mono' }, demo.ber < 1e-12 ? '< 10⁻¹²' : demo.ber.toExponential(1))),
      )),
    );
  };
  slider.addEventListener('input', () => {
    state.snr = Number(slider.value);
    slider.setAttribute('aria-valuetext', `${slider.value} dB`);
    draw(state.snr);
  });
  draw(snr);
  return card({
    title: 'Software-defined radio view',
    icon: 'chip',
    class: 'span-2',
    description: `What the receiver sees. The link’s SNR at ${(r.distance / 1000).toFixed(2)} km is ${r.snr.toFixed(1)} dB; slide down to see the link fail. Educational: real radios add coding, which lowers the SNR they need.`,
    body: h('div', { class: 'stack' }, h('div', { class: 'requirement-list' }, field({ id: modId, label: 'Modulation', control: mod }), field({ id: snrId, label: 'SNR to show (dB)', control: slider }), h('div', { class: 'toolbar' }, button({ label: 'Back to the link’s SNR', size: 'sm', onClick: () => { state.snr = null; slider.value = String(Math.max(-5, Math.min(30, r.snr))); draw(Number(slider.value)); } }))), out),
  });
}

function results(ctx, r, state) {
  const st = (label, value, unit, display, tone) => h('div', { class: ['stat', tone ? `stat--${tone}` : null] }, h('span', { class: 'stat__label' }, label), h('span', { class: 'stat__value mono' }, Number.isFinite(value) ? formatQuantity(value, unit, display, { digits: 3 }) : '—'));
  const fs = r.curve.map((p) => [p.d / 1000, p.freeSpace]);
  const tr = r.curve.map((p) => [p.d / 1000, p.twoRay]);
  const yMin = Math.max(-40, Math.min(...tr.map((p) => p[1])));
  const yMax = Math.max(...fs.map((p) => p[1]));
  const clip = (pts) => pts.map(([x, y]) => [x, Math.max(yMin, y)]);
  const range = Math.min(r.rangeFreeSpace, r.horizon);
  return [
    card({
      title: 'Results',
      icon: 'antenna',
      class: 'span-2',
      description: `At ${formatQuantity(r.distance, 'm', 'km', { digits: 3 })} and ${r.altitude.toFixed(0)} m height${r.distanceSource === 'mission' ? ' (the furthest point of the mission)' : ''}.`,
      body: h(
        'div',
        { class: 'stack' },
        h('div', { class: 'stat-grid' },
          st('Link margin', r.margin, 'dB', 'dB', r.margin < 0 ? 'danger' : r.margin < r.settings.fadeMargin ? 'warn' : 'accent'),
          st('Received power', r.received, 'dBm', 'dBm'),
          st('Sensitivity', r.sensitivity, 'dBm', 'dBm'),
          st('Signal-to-noise ratio', r.snr, 'dB', 'dB'),
          st('Range with fade margin', range, 'm', 'km'),
          st('Radio horizon', r.horizon, 'm', 'km', r.distance > r.horizon ? 'danger' : null),
          st('First Fresnel zone clear', Math.max(0, Math.min(1, r.clearance)), '1', '%', r.clearance < 0.6 ? 'warn' : null),
          st('Shannon capacity', r.capacity, 'bit/s', r.capacity >= 1e6 ? 'Mbit/s' : 'kbit/s'),
        ),
        h('div', { class: 'chart-row' },
          lineChart({ points: clip(fs), extra: [{ points: clip(tr), label: 'two-ray', dashed: true }], label: 'free space', xLog: true, marker: [r.distance / 1000, Math.max(yMin, r.margin)], yDomain: [yMin, yMax], title: 'Link margin against distance', description: 'Above zero the link works; the dashed curve includes the ground reflection, whose nulls are where links drop.', xLabel: 'Distance (km)', yLabel: 'Margin (dB)' }),
          budgetTable(r),
        ),
      ),
    }),
    sdrCard(ctx, r, state),
    card({
      title: 'Checks and calculations',
      icon: 'checkCircle',
      class: 'span-2',
      body: h(
        'div',
        { class: 'stack' },
        r.checks.length ? h('div', { class: 'check-list' }, r.checks.map((c) => checkCard(c, ctx.prefs))) : h('p', { class: 'inspector__ok' }, icon('checkCircle', { size: 16 }), 'The link reaches with the margin you asked for.'),
        r.notes.length ? h('ul', { class: 'scope-list' }, r.notes.map((n) => h('li', null, n))) : null,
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
  const state = { snr: null };
  const structure = () => {
    const d = store.doc;
    if (!d) return 'none';
    const l = d.modules.link;
    return [l.source, l.componentId, l.presetId, l.modulation, (d.modules.components.items ?? []).filter((c) => c.type === 'telemetry').map((c) => c.id).join(',')].join('|');
  };
  const header = () => pageHeader({ title: 'Radio Link Laboratory', icon: 'antenna', subtitle: 'Will telemetry and control reach the whole mission? Path loss, margin, horizon and range.', badges: [badge('Build 8', 'neutral'), badge('Civilian links', 'info')] });
  const render = () => {
    if (!out) return;
    const r = ctx.engineering.link();
    out.replaceChildren(...(r ? results(ctx, r, state) : []));
  };
  const build = () => {
    key = structure();
    out = null;
    if (!store.doc) {
      container.replaceChildren(header(), flowBar(ctx, 'link'), emptyState({ icon: 'antenna', title: 'Open a project first', message: 'The link is checked against a project’s radio and mission.', actions: [button({ label: 'Start from an example', icon: 'copy', variant: 'primary', onClick: () => ctx.actions.newFromExample() })] }));
      return;
    }
    editors = [radioCard(ctx), pathCard(ctx)];
    out = h('div', { class: 'page-grid span-2 results-grid' });
    container.replaceChildren(
      header(),
      flowBar(ctx, 'link'),
      h('div', { class: 'notice notice--info', role: 'note' }, icon('info', { size: 18 }), h('p', null, 'Flat ground and a clear line of sight: terrain, buildings, the airframe and interference make real links shorter. Use only the bands and powers permitted in your country, and fly within your link’s proven range.')),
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
