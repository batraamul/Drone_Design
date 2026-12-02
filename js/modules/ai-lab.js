/**
 * AI & Autonomous Intelligence Lab (Build 8 part): sensor fusion and perception, in
 * simulation only. Data: modules.ai. Models: js/engineering/fusion.js, perception.js.
 * Nothing here connects to or controls an aircraft.
 */
import { h, debounce } from '../utils/dom.js';
import { icon } from '../ui/icons.js';
import { badge, button, card, checkCard, derivedList, emptyState, field, formatQuantity, nextId, pageHeader, provenanceBadge, quantityInput } from '../ui/components.js';
import { ATTITUDE_FIELDS, NAV_FIELDS } from '../engineering/fusion.js';
import { PERCEPTION_FIELDS } from '../engineering/perception.js';
import { lineChart } from '../visualisation/plots.js';

const PATH = ['modules', 'ai'];
const DEG = 180 / Math.PI;

function numberRow(ctx, { key, f, value, prefKey, onCommit }) {
  const id = nextId('ai');
  const control = quantityInput({
    id,
    label: f.label,
    siUnit: f.unit,
    units: f.displayUnits,
    unit: ctx.prefs.displayUnit(prefKey, f.displayUnits[0]),
    valueSI: value,
    validate: (si) => (si === null ? 'A value is required' : si < f.min || si > f.max ? `Must be between ${f.min} and ${f.max} ${f.unit}` : null),
    onCommit,
    onUnitChange: (u) => ctx.prefs.setDisplayUnit(prefKey, u),
  });
  return { key, control, element: h('div', { class: 'requirement', dataset: { field: key } }, field({ id, label: `${f.label} (${f.symbol})`, control: control.element, hint: f.help }), h('span', { class: 'requirement__badge' }, provenanceBadge('simulation'))) };
}

function settingsCard(ctx, { title, iconName, description, group, fields, extra = [] }) {
  const get = () => {
    const ai = ctx.store.doc.modules.ai;
    return group.length === 2 ? ai[group[0]][group[1]] : ai[group[0]];
  };
  const rows = Object.entries(fields).map(([key, f]) => numberRow(ctx, { key, f, value: get()[key], prefKey: `ai.${group.join('.')}.${key}`, onCommit: (si) => ctx.store.set([...PATH, ...group, key], si, { label: `Set ${f.label.toLowerCase()}` }) }));
  return {
    element: card({ title, icon: iconName, class: 'span-2', description, body: h('div', { class: 'requirement-list' }, ...rows.map((r) => r.element), ...extra) }),
    sync: (force) => rows.forEach((r) => r.control.update(get()[r.key], { force })),
  };
}

const st = (label, value, unit, display, tone) => h('div', { class: ['stat', tone ? `stat--${tone}` : null] }, h('span', { class: 'stat__label' }, label), h('span', { class: 'stat__value mono' }, Number.isFinite(value) ? formatQuantity(value, unit, display, { digits: 3 }) : '—'));

function fusionResults(ctx, r) {
  const a = r.attitude;
  const n = r.navigation;
  const s = r.settings.nav;
  const errComp = a.series.map((p) => [p.t, (p.comp - p.truth) * DEG]);
  const errKf = a.series.map((p) => [p.t, (p.kf - p.truth) * DEG]);
  const angle = a.series.map((p) => [p.t, p.truth * DEG]);
  const kfAngle = a.series.map((p) => [p.t, p.kf * DEG]);
  const accAngle = a.series.filter((_, i) => i % 4 === 0).map((p) => [p.t, p.accel * DEG]);
  const clipE = 40;
  const truthPath = n.series.map((p) => [p.x, p.y]);
  const ekfPath = n.series.map((p) => [p.ekfX, p.ekfY]);
  const drPath = n.series.map((p) => [p.drX, p.drY]);
  const xs = truthPath.map((p) => p[0]);
  const ys = truthPath.map((p) => p[1]);
  const pad = 60;
  const clipPath = (pts) => pts.map(([x, y]) => [Math.max(Math.min(...xs) - pad, Math.min(Math.max(...xs) + pad, x)), Math.max(Math.min(...ys) - pad, Math.min(Math.max(...ys) + pad, y))]);
  return [
    card({
      title: 'Attitude: complementary filter against Kalman filter',
      icon: 'neural',
      class: 'span-2',
      description: 'One tilt axis over 60 s. The gyro drifts with its bias; the accelerometer is noisy and is fooled between 20 and 25 s while the aircraft accelerates.',
      body: h('div', { class: 'stack' },
        h('div', { class: 'stat-grid' },
          st('Gyro only (RMS error)', a.rms.gyro, 'rad', 'deg'),
          st('Accelerometer only', a.rms.accel, 'rad', 'deg'),
          st('Complementary filter', a.rms.comp, 'rad', 'deg', 'accent'),
          st('Kalman filter', a.rms.kf, 'rad', 'deg', 'accent'),
          st('Gyro bias found by the Kalman filter', a.biasEstimate, 'rad/s', 'deg/s'),
        ),
        h('div', { class: 'chart-row' },
          lineChart({ points: angle, extra: [{ points: kfAngle, label: 'Kalman' }, { points: accAngle, label: 'accelerometer', dashed: true }], label: 'truth', title: 'Tilt angle', description: 'True angle, Kalman estimate and the raw accelerometer angle.', xLabel: 'Time (s)', yLabel: 'Angle (°)' }),
          lineChart({ points: errComp, extra: [{ points: errKf, label: 'Kalman' }], label: 'complementary', title: 'Estimation error', description: 'Error of each filter against the truth.', xLabel: 'Time (s)', yLabel: 'Error (°)', tone: 'secondary' }),
        ),
      ),
    }),
    card({
      title: 'Navigation: GNSS, dead reckoning and an extended Kalman filter',
      icon: 'route',
      class: 'span-2',
      description: `Two minutes of flight with turns.${s.outageLength > 0 ? ` GNSS is lost from ${s.outageStart} s to ${s.outageStart + s.outageLength} s.` : ''}${s.biasStep ? ' The gyro bias jumps at 70 s.' : ''}`,
      body: h('div', { class: 'stack' },
        h('div', { class: 'stat-grid' },
          st('GNSS only, hold last fix (RMS)', n.rms.gnss, 'm', 'm'),
          st('Dead reckoning (RMS)', n.rms.deadReckoning, 'm', 'm'),
          st('EKF (RMS)', n.rms.ekf, 'm', 'm', 'accent'),
          n.rms.ekfOutage !== null ? st('EKF worst error in the outage', n.maxOutageError, 'm', 'm', n.maxOutageError > 20 ? 'warn' : null) : null,
          st('Heading error, EKF (RMS after 10 s)', n.rms.heading, 'rad', 'deg'),
          st('Gyro bias found by the EKF', n.biasEstimate, 'rad/s', 'deg/s'),
        ),
        h('div', { class: 'chart-row' },
          lineChart({ points: truthPath, extra: [{ points: clipPath(ekfPath), label: 'EKF' }, { points: clipPath(drPath), label: 'dead reckoning', dashed: true }], label: 'truth', title: 'Track (north up)', description: 'True track, EKF estimate and dead reckoning (clipped near the plot).', xLabel: 'East (m)', yLabel: 'North (m)' }),
          lineChart({ points: n.series.map((p) => [p.t, Math.min(clipE, p.eEkf)]), extra: [{ points: n.series.map((p) => [p.t, Math.min(clipE, p.eGnss)]), label: 'GNSS only', dashed: true }], label: 'EKF', yDomain: [0, clipE], title: 'Position error', description: `Errors above ${clipE} m are clipped.`, xLabel: 'Time (s)', yLabel: 'Error (m)', tone: 'secondary' }),
        ),
      ),
    }),
    card({
      title: 'Fusion checks and calculations',
      icon: 'checkCircle',
      class: 'span-2',
      body: h('div', { class: 'stack' }, r.checks.length ? h('div', { class: 'check-list' }, r.checks.map((c) => checkCard(c, ctx.prefs))) : null, h('ul', { class: 'scope-list' }, r.notes.map((x) => h('li', null, x))), derivedList(r.derived, ctx.prefs)),
    }),
  ];
}

/** Draw the simulated photo with detections on a canvas. */
function photoCanvas(run) {
  const size = 360;
  const canvas = h('canvas', { width: String(size), height: String(size), class: 'ai-photo', role: 'img', 'aria-label': `Simulated nadir photo at ${(run.gsd * 100).toFixed(1)} cm per pixel: ${run.scene.trees.length} trees, ${run.tp} found, ${run.fp} false detections, ${run.fn} missed` });
  const g = canvas.getContext && canvas.getContext('2d');
  if (!g) return canvas;
  const { width: W, data } = run.image;
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const v = Math.max(0, Math.min(1, data[Math.min(W - 1, Math.floor((y / size) * W)) * W + Math.min(W - 1, Math.floor((x / size) * W))]));
    const o = (y * size + x) * 4;
    img.data[o] = 120 - 70 * v; img.data[o + 1] = 90 + 130 * v; img.data[o + 2] = 60 - 20 * v; img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const k = size / run.scene.size;
  g.lineWidth = 2;
  run.detections.forEach((d, i) => {
    g.strokeStyle = run.matched.has(i) ? '#22d3ee' : '#f43f5e';
    g.beginPath(); g.arc(d.x * k, d.y * k, Math.max(4, Math.sqrt(d.area / Math.PI) * run.gsd * k), 0, 2 * Math.PI); g.stroke();
  });
  // Missed trees: a small cross
  const found = new Set();
  run.scene.trees.forEach((t) => {
    const hit = run.detections.some((d, i) => run.matched.has(i) && Math.hypot(d.x - t.x, d.y - t.y) <= Math.max(t.d / 2, 1.5 * run.gsd));
    if (hit) found.add(t);
  });
  g.strokeStyle = '#fbbf24';
  run.scene.trees.filter((t) => !found.has(t)).forEach((t) => {
    g.beginPath(); g.moveTo(t.x * k - 5, t.y * k - 5); g.lineTo(t.x * k + 5, t.y * k + 5); g.moveTo(t.x * k + 5, t.y * k - 5); g.lineTo(t.x * k - 5, t.y * k + 5); g.stroke();
  });
  return canvas;
}

function perceptionResults(ctx, r) {
  const run = r.run;
  const sw = r.sweep;
  return [
    card({
      title: 'Perception: counting young trees from the air',
      icon: 'camera',
      class: 'span-2',
      description: r.source === 'camera' ? `Using the Payload Laboratory camera: ${(r.gsd * 100).toFixed(2)} cm per pixel and ${r.blur.toFixed(2)} px of motion blur.` : 'No camera chosen: shown at 5 cm per pixel. Choose a camera in the Payload Laboratory to use its resolution and blur.',
      body: h('div', { class: 'stack' },
        h('div', { class: 'stat-grid' },
          st('Trees in the plot', run.scene.trees.length, '1', '1'),
          st('Pixels on an average crown', run.pixelsOnTarget, '1', '1', run.pixelsOnTarget < 25 ? 'warn' : 'accent'),
          st('Found (recall)', run.recall, '1', '%'),
          st('Correct detections (precision)', run.precision, '1', '%'),
          st('F1 score', run.f1, '1', '1', 'accent'),
          st('Detector time (this device)', run.timing.detect / 1000, 's', 'ms'),
        ),
        h('div', { class: 'chart-row' },
          h('figure', { class: 'ai-figure' }, photoCanvas(run), h('figcaption', { class: 'muted' }, 'Simulated photo (vegetation index). Cyan: trees found; red: false detections; amber crosses: missed trees.')),
          lineChart({ points: sw.map((p) => [p.gsd * 100, p.recall * 100]), extra: [{ points: sw.map((p) => [p.gsd * 100, p.precision * 100]), label: 'precision', dashed: true }, { points: sw.map((p) => [p.gsd * 100, p.f1 * 100]), label: 'F1' }], label: 'recall', marker: [r.gsd * 100, run.recall * 100], yDomain: [0, 100], title: 'Detection quality against ground resolution', description: 'Same orchard imaged from higher and higher (no blur). The dot is your camera’s setting.', xLabel: 'GSD (cm per pixel)', yLabel: 'Score (%)' }),
        ),
      ),
    }),
    card({
      title: 'Perception checks and calculations',
      icon: 'checkCircle',
      class: 'span-2',
      body: h('div', { class: 'stack' }, r.checks.length ? h('div', { class: 'check-list' }, r.checks.map((c) => checkCard(c, ctx.prefs))) : null, h('ul', { class: 'scope-list' }, r.notes.map((x) => h('li', null, x))), derivedList(r.derived, ctx.prefs)),
    }),
  ];
}

export async function mount(container, ctx) {
  const { store } = ctx;
  let editors = [];
  let fusionOut = null;
  let perceptionOut = null;
  let velocityBox = null;
  const header = () => pageHeader({ title: 'AI & Autonomous Intelligence Lab', icon: 'neural', subtitle: 'Sensor fusion and perception on simulated data: see how estimates and detections behave, and why.', badges: [badge('Build 8', 'neutral'), badge('Simulation only', 'info')] });
  const renderFusion = () => {
    if (fusionOut) fusionOut.replaceChildren(...fusionResults(ctx, ctx.engineering.fusion()));
  };
  const renderPerception = () => {
    if (perceptionOut) perceptionOut.replaceChildren(...perceptionResults(ctx, ctx.engineering.perception()));
  };
  const build = () => {
    fusionOut = null;
    perceptionOut = null;
    if (!store.doc) {
      container.replaceChildren(header(), emptyState({ icon: 'neural', title: 'Open a project first', message: 'The lab keeps its settings in a project, and perception uses the project’s camera.', actions: [button({ label: 'Start from an example', icon: 'copy', variant: 'primary', onClick: () => ctx.actions.newFromExample() })] }));
      return;
    }
    const vId = nextId('ai');
    velocityBox = h('input', { id: vId, type: 'checkbox', checked: store.doc.modules.ai.fusion.nav.useVelocity });
    velocityBox.addEventListener('change', () => store.set([...PATH, 'fusion', 'nav', 'useVelocity'], velocityBox.checked, { label: 'Use GNSS velocity', coalesce: false }));
    const seedId = nextId('ai');
    const reseed = button({ label: 'New random run', icon: 'history', size: 'sm', onClick: () => store.set([...PATH, 'fusion', 'seed'], (store.doc.modules.ai.fusion.seed * 48271 + 11) % 2147483647, { label: 'New random fusion run', coalesce: false }) });
    editors = [
      settingsCard(ctx, { title: 'Attitude sensors', iconName: 'neural', description: 'A MEMS gyro and accelerometer on one axis.', group: ['fusion', 'attitude'], fields: ATTITUDE_FIELDS }),
      settingsCard(ctx, { title: 'Navigation sensors', iconName: 'route', description: 'GNSS and an IMU in the horizontal plane; add an outage or a gyro fault.', group: ['fusion', 'nav'], fields: NAV_FIELDS, extra: [h('div', { class: 'requirement' }, h('label', { class: 'check-field', for: vId }, velocityBox, ' Use GNSS velocity in the EKF')), h('div', { class: 'requirement', id: seedId }, h('p', { class: 'muted' }, `Random seed ${store.doc.modules.ai.fusion.seed}: the same seed always gives the same run.`), reseed)] }),
      settingsCard(ctx, { title: 'Orchard and detector', iconName: 'camera', description: 'Young trees on a grid with gaps, weeds as distractors, and the detector’s threshold.', group: ['perception'], fields: PERCEPTION_FIELDS }),
    ];
    fusionOut = h('div', { class: 'page-grid span-2 results-grid' });
    perceptionOut = h('div', { class: 'page-grid span-2 results-grid' });
    container.replaceChildren(
      header(),
      h('div', { class: 'notice notice--info', role: 'note' }, icon('info', { size: 18 }), h('p', null, h('strong', null, 'Simulation only. '), 'All sensor data and images are generated here from a seeded random generator. No estimate or detection is ever connected to an aircraft, and nothing here is a flight-qualified algorithm. Civilian uses only.')),
      h('h2', { class: 'section-title' }, 'Sensor fusion'),
      h('div', { class: 'page-grid' }, editors[0].element, editors[1].element, fusionOut),
      h('h2', { class: 'section-title' }, 'Perception'),
      h('div', { class: 'page-grid' }, editors[2].element, perceptionOut),
    );
    renderFusion();
    renderPerception();
  };
  const refresh = debounce(() => {
    renderFusion();
    renderPerception();
  }, 120);
  build();
  let seed = store.doc?.modules.ai.fusion.seed;
  const offs = [
    store.on('change', ({ undo, redo }) => {
      if (!store.doc) return build();
      if (store.doc.modules.ai.fusion.seed !== seed) { seed = store.doc.modules.ai.fusion.seed; return build(); }
      if (undo || redo) { editors.forEach((e) => e.sync(true)); if (velocityBox) velocityBox.checked = store.doc.modules.ai.fusion.nav.useVelocity; }
      refresh();
    }),
    store.on('load', () => { seed = store.doc?.modules.ai.fusion.seed; build(); }),
  ];
  return () => offs.forEach((off) => off());
}
