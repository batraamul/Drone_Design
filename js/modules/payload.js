/**
 * Payload Laboratory (Build 7): choose an imaging camera, see the ground resolution,
 * footprint, overlap, photo interval and motion blur, and put the camera's mass and
 * power into the budgets. Data: modules.payload (+ modules.mission.settings for height
 * and speed). Model: js/engineering/payload.js.
 */
import { h, s as svg, debounce } from '../utils/dom.js';
import { icon } from '../ui/icons.js';
import { badge, button, card, checkCard, derivedList, emptyState, field, formatQuantity, nextId, pageHeader, provenanceBadge, quantityInput, selectControl } from '../ui/components.js';
import { CAMERA_CATALOGUE, CAMERA_FIELDS, PAYLOAD_SETTINGS } from '../engineering/payload.js';
import { MISSION_FIELDS } from '../engineering/mission.js';
import { createComponent, createConnection } from '../engineering/components.js';
import { provenanceInfo } from '../engineering/provenance.js';
import { flowBar } from '../ui/design-flow.js';

const PATH = ['modules', 'payload'];
const PROVENANCE = ['illustrative', 'datasheet', 'measured', 'user-input'];

function numberRow(ctx, { key, f, value, prefKey, onCommit, provenance }) {
  const id = nextId('pl');
  const control = quantityInput({
    id,
    label: f.label,
    siUnit: f.unit,
    units: f.displayUnits,
    unit: ctx.prefs.displayUnit(prefKey, f.displayUnits[0]),
    valueSI: value,
    validate: (si) => (si === null ? (f.optional ? null : 'A value is required') : si < f.min || si > f.max ? `Must be between ${f.min} and ${f.max} ${f.unit === '1' ? '' : f.unit}` : f.integer && !Number.isInteger(si) ? 'Enter a whole number' : null),
    onCommit,
    onUnitChange: (u) => ctx.prefs.setDisplayUnit(prefKey, u),
  });
  return { key, control, element: h('div', { class: 'requirement', dataset: { field: key } }, field({ id, label: `${f.label} (${f.symbol})`, control: control.element, hint: f.help }), h('span', { class: 'requirement__badge' }, provenanceBadge(provenance))) };
}

/** Add (or update) the camera as an avionics part powered from a suitable rail. */
function addToParts(ctx) {
  const { store } = ctx;
  const cam = store.doc.modules.payload.camera;
  const s = cam.specs;
  const specs = { supplyVoltageMin: Math.round(s.supplyVoltage * 0.85 * 10) / 10, supplyVoltageMax: Math.round(s.supplyVoltage * 1.15 * 10) / 10, supplyCurrent: s.power / s.supplyVoltage, logicLevel: 3.3, tolerant5V: true, mass: s.mass };
  const components = structuredClone(store.doc.modules.components);
  const existing = components.items.find((i) => i.id === store.doc.modules.payload.componentId);
  if (existing) {
    existing.specs = { ...existing.specs, ...specs };
    existing.name = cam.name;
    store.transact(`Update ${cam.name} in the parts list`, (set) => set(['modules', 'components'], components));
    ctx.notify({ level: 'success', title: 'Part updated', message: 'Mass and power in the parts list now match the camera.' });
    return;
  }
  const part = createComponent({ type: 'payload', name: cam.name, provenance: cam.provenance, source: cam.source, specs, interfaces: { usb: 1, pwm: 1 } });
  components.items.push(part);
  const rails = ctx.engineering.electrical().rails ?? [];
  const supply = rails.find((r) => r.rail && r.rail.min >= specs.supplyVoltageMin && r.rail.max <= specs.supplyVoltageMax);
  if (supply) components.connections.push(createConnection({ kind: 'power', from: supply.id, to: part.id }));
  const fc = components.items.find((i) => i.type === 'flight-controller');
  if (fc) components.connections.push(createConnection({ kind: 'pwm', from: fc.id, to: part.id }));
  store.transact(`Add ${cam.name} to the parts list`, (set) => {
    set(['modules', 'components'], components);
    set([...PATH, 'componentId'], part.id);
  });
  ctx.notify({ level: supply ? 'success' : 'warning', title: 'Camera added to the parts list', message: supply ? `Powered from ${supply.name}; triggered by the flight controller. Its mass and power are now in the budgets.` : `No ${s.supplyVoltage} V supply was found. Connect it to a suitable regulator in the Avionics Laboratory so its power is counted.` });
}

function cameraCard(ctx) {
  const { store } = ctx;
  const pl = store.doc.modules.payload;
  const cam = pl.camera;
  const pickId = nextId('cam');
  const pick = selectControl({
    id: pickId,
    options: [{ value: '__none', label: 'No camera' }, ...CAMERA_CATALOGUE.map((c) => ({ value: c.catalogueId, label: c.name })), { value: '__own', label: 'My own camera (enter its data)' }],
    value: cam ? cam.catalogueId ?? '__own' : '__none',
    onChange: (value) => {
      if (value === '__none') return store.set([...PATH, 'camera'], null, { label: 'Remove camera', coalesce: false });
      const e = CAMERA_CATALOGUE.find((c) => c.catalogueId === value);
      if (e) store.set([...PATH, 'camera'], { name: e.name, catalogueId: e.catalogueId, provenance: 'illustrative', source: '', specs: { ...e.specs } }, { label: `Choose ${e.name}`, coalesce: false });
      else store.set([...PATH, 'camera'], { name: 'My camera', catalogueId: null, provenance: 'datasheet', source: '', specs: { ...(cam?.specs ?? CAMERA_CATALOGUE[0].specs) } }, { label: 'Use my own camera', coalesce: false });
    },
  });
  if (!cam) {
    return { element: card({ title: 'Camera', icon: 'camera', class: 'span-2', body: h('div', { class: 'stack' }, field({ id: pickId, label: 'Camera', control: pick }), h('p', { class: 'muted' }, 'Choose a camera class to see the ground resolution, footprint and how fast you can fly. Presets are illustrative typical values; enter your own camera’s datasheet for real work.')) }), sync: () => {} };
  }
  const entry = CAMERA_CATALOGUE.find((c) => c.catalogueId === cam.catalogueId);
  const provId = nextId('cp');
  const prov = selectControl({ id: provId, options: PROVENANCE.map((p) => ({ value: p, label: provenanceInfo(p).label })), value: cam.provenance, onChange: (v) => store.set([...PATH, 'camera', 'provenance'], v, { label: 'Set camera data provenance' }) });
  const nameId = nextId('cn');
  const name = h('input', { id: nameId, class: 'input', type: 'text', maxlength: 120, value: cam.name });
  name.addEventListener('change', () => store.set([...PATH, 'camera', 'name'], name.value.trim() || 'Camera', { label: 'Rename camera' }));
  const rows = Object.entries(CAMERA_FIELDS).map(([key, f]) => numberRow(ctx, { key, f, value: cam.specs[key], prefKey: `cam.${key}`, provenance: cam.provenance, onCommit: (si) => store.set([...PATH, 'camera', 'specs', key], si, { label: `Set camera ${f.label.toLowerCase()}` }) }));
  const linked = (store.doc.modules.components.items ?? []).some((i) => i.id === pl.componentId);
  const partButton = button({ label: linked ? 'Update the part in the parts list' : 'Add to the parts list', icon: linked ? 'history' : 'plus', variant: linked ? 'secondary' : 'primary', size: 'sm', onClick: () => addToParts(ctx) });
  return {
    element: card({
      title: 'Camera',
      icon: 'camera',
      class: 'span-2',
      description: entry?.use ?? 'Your camera. Take the sensor size and focal length from its datasheet (not the 35 mm equivalent).',
      actions: [partButton],
      body: h(
        'div',
        { class: 'stack' },
        h('div', { class: 'requirement-list' }, field({ id: pickId, label: 'Camera', control: pick }), field({ id: nameId, label: 'Name', control: name }), field({ id: provId, label: 'Data provenance', control: prov })),
        linked ? h('p', { class: 'muted' }, icon('checkCircle', { size: 14 }), ' In the parts list: its mass and power are counted in the budgets.') : h('p', { class: 'notice notice--warning' }, icon('warning', { size: 16 }), 'Not in the parts list yet, so its mass and power are not in the budgets.'),
        h('div', { class: 'requirement-list' }, rows.map((r) => r.element)),
      ),
    }),
    sync: (force) => rows.forEach((r) => r.control.update(store.doc.modules.payload.camera?.specs?.[r.key], { force })),
  };
}

function imagingCard(ctx) {
  const { store } = ctx;
  const ms = store.doc.modules.mission.settings;
  const ps = store.doc.modules.payload.settings;
  const rows = [
    numberRow(ctx, { key: 'altitude', f: MISSION_FIELDS.altitude, value: ms.altitude, prefKey: 'ms.altitude', provenance: 'user-input', onCommit: (si) => store.set(['modules', 'mission', 'settings', 'altitude'], si, { label: 'Set flight height' }) }),
    numberRow(ctx, { key: 'speed', f: MISSION_FIELDS.speed, value: ms.speed, prefKey: 'ms.speed', provenance: 'user-input', onCommit: (si) => store.set(['modules', 'mission', 'settings', 'speed'], si, { label: 'Set survey speed' }) }),
    ...Object.entries(PAYLOAD_SETTINGS).map(([key, f]) => numberRow(ctx, { key, f, value: ps[key], prefKey: `pls.${key}`, provenance: 'user-input', onCommit: (si) => store.set([...PATH, 'settings', key], si, { label: `Set ${f.label.toLowerCase()}` }) })),
  ];
  return {
    element: card({ title: 'How you will fly it', icon: 'route', class: 'span-2', description: 'Height and speed are shared with the Mission Planner.', body: h('div', { class: 'requirement-list' }, rows.map((r) => r.element)) }),
    sync: (force) => {
      const m = store.doc.modules.mission.settings;
      const p = store.doc.modules.payload.settings;
      rows.forEach((r) => r.control.update(r.key in m ? m[r.key] : p[r.key], { force }));
    },
  };
}

/** Two consecutive photos and the neighbouring line, to scale. */
function footprintDiagram(g, settings) {
  const W = 420;
  const H = 260;
  const span = Math.max(g.footprintAcross + g.lineSpacing, g.footprintAlong + g.photoSpacing) * 1.15;
  const k = Math.min(W, H) / span;
  const rect = (x, y, cls, label) => [svg('rect', { x: (x * k).toFixed(1), y: (y * k).toFixed(1), width: (g.footprintAcross * k).toFixed(1), height: (g.footprintAlong * k).toFixed(1), class: `fp__photo ${cls}` }), label ? svg('text', { x: (x * k + 6).toFixed(1), y: (y * k + 14).toFixed(1), class: 'fp__label' }, label) : null];
  const x0 = (W / k - g.footprintAcross - g.lineSpacing) / 2;
  const y0 = (H / k - g.footprintAlong - g.photoSpacing) / 2;
  return h(
    'figure',
    { class: 'fp' },
    svg(
      'svg',
      { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Photo footprint ${g.footprintAcross.toFixed(0)} by ${g.footprintAlong.toFixed(0)} metres; photos every ${g.photoSpacing.toFixed(1)} m, lines ${g.lineSpacing.toFixed(1)} m apart` },
      ...rect(x0, y0 + g.photoSpacing, 'fp__photo--a', 'photo 1'),
      ...rect(x0, y0, 'fp__photo--b', 'photo 2'),
      ...rect(x0 + g.lineSpacing, y0 + g.photoSpacing, 'fp__photo--c', 'next line'),
      svg('path', { class: 'fp__track', d: `M${((x0 + g.footprintAcross / 2) * k).toFixed(1)} ${H - 4}V4` }),
    ),
    h('figcaption', { class: 'muted' }, `Flight direction up the page. Front overlap ${Math.round(settings.frontOverlap * 100)} %, side overlap ${Math.round(settings.sideOverlap * 100)} %.`),
  );
}

function results(ctx, r) {
  const g = r.geometry;
  const st = (label, value, unit, display, tone) => h('div', { class: ['stat', tone ? `stat--${tone}` : null] }, h('span', { class: 'stat__label' }, label), h('span', { class: 'stat__value mono' }, Number.isFinite(value) ? formatQuantity(value, unit, display, { digits: 3 }) : '—'));
  const cam = r.camera.specs;
  const target = r.settings.targetGsd;
  const toTarget = typeof target === 'number' ? g.heightForGsd(target) : null;
  return [
    card({
      title: 'Results',
      icon: 'camera',
      class: 'span-2',
      description: `At ${r.height.toFixed(0)} m above ground and ${r.speed.toFixed(1)} m/s.`,
      body: h(
        'div',
        { class: 'stack' },
        h(
          'div',
          { class: 'stat-grid' },
          st('Ground resolution (GSD)', g.gsd, 'm', 'cm', 'accent'),
          st('Footprint across', g.footprintAcross, 'm', 'm'),
          st('Footprint along', g.footprintAlong, 'm', 'm'),
          st('Photo every', g.photoSpacing, 'm', 'm'),
          st('Line spacing', g.lineSpacing, 'm', 'm'),
          st('Photo interval', g.interval, 's', 's', g.interval < cam.minInterval ? 'warn' : null),
          st('Motion blur (pixels)', g.blurPixels, '1', '1', g.blurPixels > 0.5 ? 'warn' : null),
          st('Field of view across', g.fovAcross, 'rad', 'deg'),
          st('Area per hour of lines', g.coverageRate * 3600, 'm²', 'km²'),
        ),
        h('div', { class: 'chart-row' }, footprintDiagram(g, r.settings)),
        toTarget !== null
          ? h('p', { class: 'notice notice--info' }, icon('info', { size: 16 }), `For a ${(target * 100).toFixed(2)} cm GSD fly at ${toTarget.toFixed(0)} m. `, button({ label: `Fly at ${toTarget.toFixed(0)} m`, size: 'sm', onClick: () => ctx.store.set(['modules', 'mission', 'settings', 'altitude'], Math.max(2, Math.min(5000, Math.floor(toTarget))), { label: 'Set height for target GSD', coalesce: false }) }))
          : null,
      ),
    }),
    card({
      title: 'Checks and calculations',
      icon: 'checkCircle',
      class: 'span-2',
      body: h(
        'div',
        { class: 'stack' },
        r.checks.length ? h('div', { class: 'check-list' }, r.checks.map((c) => checkCard(c, ctx.prefs))) : h('p', { class: 'inspector__ok' }, icon('checkCircle', { size: 16 }), 'The camera keeps up and the photos will be sharp.'),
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
  const structure = () => {
    const d = store.doc;
    if (!d) return 'none';
    const pl = d.modules.payload;
    return [pl.camera?.catalogueId ?? (pl.camera ? 'own' : 'none'), pl.camera?.provenance, (d.modules.components.items ?? []).some((i) => i.id === pl.componentId)].join('|');
  };
  const header = () => pageHeader({ title: 'Payload Laboratory', icon: 'camera', subtitle: 'Cameras and sensors: ground resolution, coverage, and what they add to the aircraft.', badges: [badge('Build 7', 'neutral'), badge('Civilian imaging', 'info')] });
  const render = () => {
    if (!out) return;
    const r = ctx.engineering.payload();
    out.replaceChildren(...(r?.status === 'ok' ? results(ctx, r) : []));
  };
  const build = () => {
    key = structure();
    editors = [];
    out = null;
    if (!store.doc) {
      container.replaceChildren(header(), flowBar(ctx, 'payload'), emptyState({ icon: 'camera', title: 'Open a project first', message: 'Camera results use a project’s flight height and speed.', actions: [button({ label: 'Start from an example', icon: 'copy', variant: 'primary', onClick: () => ctx.actions.newFromExample() })] }));
      return;
    }
    const cam = cameraCard(ctx);
    editors = [cam];
    const parts = [cam.element];
    if (store.doc.modules.payload.camera) {
      const img = imagingCard(ctx);
      editors.push(img);
      parts.push(img.element);
    }
    out = h('div', { class: 'page-grid span-2 results-grid' });
    container.replaceChildren(
      header(),
      flowBar(ctx, 'payload'),
      h('div', { class: 'notice notice--info', role: 'note' }, icon('info', { size: 18 }), h('p', null, 'Pinhole-camera geometry over flat ground. Respect privacy and local rules when photographing people and property.')),
      h('div', { class: 'page-grid' }, ...parts, out),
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
