/**
 * AI & Autonomous Intelligence Lab (Build 8 part): sensor fusion and perception, in
 * simulation only. Data: modules.ai. Models: js/engineering/fusion.js, perception.js.
 * Nothing here connects to or controls an aircraft.
 */
import { h, s as svg, debounce } from '../utils/dom.js';
import { icon } from '../ui/icons.js';
import { badge, button, card, checkCard, derivedList, emptyState, field, formatQuantity, nextId, pageHeader, provenanceBadge, quantityInput } from '../ui/components.js';
import { ATTITUDE_FIELDS, NAV_FIELDS } from '../engineering/fusion.js';
import { PERCEPTION_FIELDS } from '../engineering/perception.js';
import { NETWORK_FIELDS, FEATURE_NAMES } from '../engineering/perception-nn.js';
import { PLANNING_FIELDS } from '../engineering/planning.js';
import { RL_FIELDS, ACTIONS } from '../engineering/rl.js';
import { HEALTH_FIELDS } from '../engineering/health.js';
import { EDGE_FIELDS } from '../engineering/edge.js';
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
    validate: (si) => (si === null ? 'A value is required' : si < f.min || si > f.max ? `Must be between ${f.min} and ${f.max} ${f.unit === '1' ? '' : f.unit}` : f.integer && !Number.isInteger(si) ? 'Enter a whole number' : null),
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

const checksCard = (ctx, title, r) => card({
  title,
  icon: 'checkCircle',
  class: 'span-2',
  body: h('div', { class: 'stack' }, r.checks.length ? h('div', { class: 'check-list' }, r.checks.map((c) => checkCard(c, ctx.prefs))) : null, r.notes?.length ? h('ul', { class: 'scope-list' }, r.notes.map((x) => h('li', null, x))) : null, derivedList(r.derived, ctx.prefs)),
});

function learnedResults(ctx, r) {
  const m = r.model;
  const hist = m.history;
  return [
    card({
      title: 'Learned detector against the classical one',
      icon: 'neural',
      class: 'span-2',
      description: `A ${FEATURE_NAMES.length}–${m.net.sizes[1]}–${m.net.sizes[2]}–1 neural network (${m.parameters} weights) trained here on ${m.examples} regions from simulated photos that it is never tested on. Same test photo as above: ${(r.gsd * 100).toFixed(2)} cm per pixel.`,
      body: h('div', { class: 'stack' },
        h('div', { class: 'stat-grid' },
          st('Classical F1', r.classical.f1, '1', '1'),
          st('Learned F1', r.learned.f1, '1', '1', 'accent'),
          st('Learned recall', r.learned.recall, '1', '%'),
          st('Learned precision', r.learned.precision, '1', '%'),
          st('Validation accuracy', hist.at(-1).valAccuracy, '1', '%'),
          st('Training time (this device)', m.timing.training / 1000, 's', 's'),
        ),
        h('div', { class: 'chart-row' },
          lineChart({ points: hist.map((x) => [x.epoch, x.trainLoss]), extra: [{ points: hist.map((x) => [x.epoch, x.valLoss]), label: 'validation', dashed: true }], label: 'training', title: 'Learning curve', description: 'Cross-entropy loss per epoch on training and held-out validation photos.', xLabel: 'Epoch', yLabel: 'Loss' }),
          lineChart({ points: r.sweep.map((x) => [x.gsd * 100, x.learnedF1 * 100]), extra: [{ points: r.sweep.map((x) => [x.gsd * 100, x.classicalF1 * 100]), label: 'classical', dashed: true }], label: 'learned', marker: [r.gsd * 100, r.learned.f1 * 100], yDomain: [0, 100], title: 'F1 against ground resolution', description: 'The learned detector keeps working with fewer pixels per tree.', xLabel: 'GSD (cm per pixel)', yLabel: 'F1 (%)', tone: 'secondary' }),
        ),
        h('p', { class: 'muted' }, `Features: ${FEATURE_NAMES.join(', ')}. The network sees only these numbers for each bright region, so its decisions can be inspected. Measured times are for this browser and this photo; they are not a hardware benchmark.`),
      ),
    }),
  ];
}

const PLAN_STYLE = { astar: 'pp-astar', dijkstra: 'pp-dijkstra', 'astar-smooth': 'pp-smooth', rrt: 'pp-rrt', 'rrt-star': 'pp-rrtstar' };

function planMap(r) {
  const W = 640;
  const k = W / r.map.width;
  const H = r.map.height * k;
  const X = (x) => (x * k).toFixed(1);
  const Y = (y) => (H - y * k).toFixed(1);
  const pathD = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x)} ${Y(p.y)}`).join(' ');
  const edges = r.rrtStar.edges.slice(0, 2500);
  return h('figure', { class: 'pp' },
    svg('svg', { viewBox: `0 0 ${W} ${H.toFixed(0)}`, role: 'img', 'aria-label': `Map ${r.map.width} by ${r.map.height} metres with ${r.map.zones.length} no-fly zones; shortest route ${r.best.toFixed(0)} m` },
      svg('rect', { x: 0, y: 0, width: W, height: H.toFixed(0), class: 'pp__bg' }),
      svg('path', { class: 'pp__tree', d: edges.map(([a, b]) => `M${X(a.x)} ${Y(a.y)}L${X(b.x)} ${Y(b.y)}`).join('') }),
      ...r.map.zones.flatMap((z) => [svg('circle', { cx: X(z.x), cy: Y(z.y), r: ((z.r + r.map.buffer) * k).toFixed(1), class: 'pp__buffer' }), svg('circle', { cx: X(z.x), cy: Y(z.y), r: (z.r * k).toFixed(1), class: 'pp__zone' })]),
      ...r.planners.filter((p) => p.found && p.id !== 'dijkstra').map((p) => svg('path', { class: `pp__path ${PLAN_STYLE[p.id]}`, d: pathD(p.path) })),
      svg('circle', { cx: X(r.map.start.x), cy: Y(r.map.start.y), r: 6, class: 'pp__start' }),
      svg('circle', { cx: X(r.map.goal.x), cy: Y(r.map.goal.y), r: 6, class: 'pp__goal' }),
    ),
    h('figcaption', { class: 'pp__legend' }, ...[['pp-astar', 'A*'], ['pp-smooth', 'A* smoothed'], ['pp-rrt', 'RRT'], ['pp-rrtstar', 'RRT*'], ['pp-tree', 'RRT* tree'], ['pp-zone', 'no-fly zone and buffer']].map(([c, l]) => h('span', null, h('i', { class: `pp__key ${c}` }), l))),
  );
}

function planningResults(ctx, r) {
  const rows = r.planners.map((p) => h('tr', null, h('th', { scope: 'row' }, p.label), h('td', { class: 'mono num' }, p.found ? `${p.length.toFixed(0)} m` : 'not found'), h('td', { class: 'mono num' }, p.found ? `${((p.length / r.straight - 1) * 100).toFixed(1)} %` : '—'), h('td', { class: 'mono num' }, `${p.work} ${p.workLabel}`), h('td', { class: 'mono num' }, `${p.time.toFixed(1)} ms`)));
  return [
    card({
      title: 'Routes around no-fly zones',
      icon: 'route',
      class: 'span-2',
      description: `From take-off (green) to the survey start (amber), ${r.straight.toFixed(0)} m apart in a straight line.`,
      body: h('div', { class: 'stack' },
        planMap(r),
        h('div', { class: 'table-scroll' }, h('table', { class: 'table table--compact' }, h('thead', null, h('tr', null, ['Planner', 'Length', 'Longer than straight', 'Work', 'Time (this device)'].map((t) => h('th', { scope: 'col' }, t)))), h('tbody', null, rows))),
        h('p', { class: 'muted' }, 'A* and Dijkstra find the same shortest grid path; A* expands far fewer cells because its heuristic points at the goal. Grid paths zig-zag along 45° steps until smoothed. RRT finds a path fast but not a short one; RRT* keeps improving it.'),
      ),
    }),
  ];
}

function rlGrid(r) {
  const { w, h: hh, blocked, start, goal } = r.world;
  const c = 44;
  const pol = r.shielded.policy;
  const route = new Set(r.routes.shielded);
  const cells = [];
  for (let s2 = 0; s2 < w * hh; s2++) {
    const x = (s2 % w) * c, y = Math.floor(s2 / w) * c;
    const cls = blocked[s2] ? 'rl__cell rl__cell--nofly' : s2 === goal ? 'rl__cell rl__cell--goal' : s2 === start ? 'rl__cell rl__cell--start' : route.has(s2) ? 'rl__cell rl__cell--route' : 'rl__cell';
    cells.push(svg('rect', { x, y, width: c, height: c, class: cls }));
    const label = blocked[s2] ? '✕' : s2 === goal ? 'G' : pol[s2] >= 0 ? ACTIONS[pol[s2]].arrow : '';
    if (label) cells.push(svg('text', { x: x + c / 2, y: y + c / 2 + 6, 'text-anchor': 'middle', class: 'rl__label' }, label));
  }
  return h('figure', { class: 'rl' }, svg('svg', { viewBox: `0 0 ${w * c} ${hh * c}`, role: 'img', 'aria-label': 'Gridworld with the shielded agent’s learned action in each cell' }, ...cells), h('figcaption', { class: 'muted' }, 'Shielded agent’s learned action in each cell; highlighted cells are its usual route. ✕: no-fly. Wind drifts the drone east.'));
}

function rlResults(ctx, r) {
  const smooth = (curve) => curve.map((p, i) => { const a = curve.slice(Math.max(0, i - 24), i + 1); return [p.episode, a.reduce((x, y) => x + y.return, 0) / a.length]; });
  return [
    card({
      title: 'Learning to reach the charging pad without breaking the geofence',
      icon: 'neural',
      class: 'span-2',
      description: 'Two Q-learning agents train for the same number of episodes; one has a safety shield that removes any action which could end in a no-fly cell.',
      body: h('div', { class: 'stack' },
        h('div', { class: 'stat-grid' },
          st('Violations while learning, no shield', r.plain.violations, '1', '1', r.plain.violations ? 'warn' : null),
          st('Violations while learning, shielded', r.shielded.violations, '1', '1', 'accent'),
          st('Success, no shield (after learning)', r.evaluation.plain.success, '1', '%'),
          st('Success, shielded', r.evaluation.shielded.success, '1', '%'),
          st('Success, optimal (value iteration)', r.evaluation.optimal.success, '1', '%'),
        ),
        h('div', { class: 'chart-row' },
          rlGrid(r),
          lineChart({ points: smooth(r.shielded.curve), extra: [{ points: smooth(r.plain.curve), label: 'no shield', dashed: true }], label: 'shielded', title: 'Return per episode (25-episode average)', description: 'Both agents improve; the unshielded one pays for its mistakes.', xLabel: 'Episode', yLabel: 'Return' }),
          lineChart({ points: r.plain.curve.map((p) => [p.episode, p.violations]), extra: [{ points: r.shielded.curve.map((p) => [p.episode, p.violations]), label: 'shielded' }], label: 'no shield', title: 'Geofence violations during training', description: 'Cumulative count of episodes that ended in a no-fly cell.', xLabel: 'Episode', yLabel: 'Violations', tone: 'secondary' }),
        ),
      ),
    }),
  ];
}

function healthResults(ctx, r) {
  const fl = r.rows.map((x) => x.flight);
  const onsetLine = r.onset ? [{ points: [[r.onset, 0], [r.onset, Math.max(...r.rows.map((x) => x.vibration)) * 1.05]], label: 'wear begins', dashed: true }] : [];
  const fit = r.battery.fit;
  const eol = Number.isFinite(r.battery.endOfLife) ? Math.min(r.battery.endOfLife, fl.at(-1) * 3) : fl.at(-1);
  return [
    card({
      title: 'Motor health: finding bearing wear early',
      icon: 'warning',
      class: 'span-2',
      description: `Simulated log of ${r.rows.length} flights. Both detectors learn "normal" from the first ${r.training} flights.`,
      body: h('div', { class: 'stack' },
        h('div', { class: 'stat-grid' },
          r.onset ? st('Wear begins at flight', r.onset, '1', '1') : null,
          st('Vibration-limit alarm at flight', r.threshold.flight ?? NaN, '1', '1'),
          st('Multivariate alarm at flight', r.mahalanobis.flight ?? NaN, '1', '1', 'accent'),
          st('False alarms before the fault (limit)', r.falseAlarms.threshold, '1', '1'),
          st('False alarms before the fault (multivariate)', r.falseAlarms.mahalanobis, '1', '1'),
        ),
        h('div', { class: 'chart-row' },
          lineChart({ points: r.rows.map((x) => [x.flight, x.vibration]), extra: [{ points: [[1, r.threshold.limit], [fl.at(-1), r.threshold.limit]], label: 'limit', dashed: true }, ...onsetLine], label: 'vibration (g RMS)', title: 'Vibration per flight', description: 'Bearing wear makes the vibration grow; the dashed line is the fixed limit.', xLabel: 'Flight', yLabel: 'Vibration (g)' }),
          lineChart({ points: r.rows.map((x, i) => [x.flight, Math.log10(Math.max(0.01, r.d2[i]))]), extra: [{ points: [[1, Math.log10(16.27)], [fl.at(-1), Math.log10(16.27)]], label: 'χ² 99.9 %', dashed: true }], label: 'log₁₀ D²', title: 'Mahalanobis distance from normal', description: 'Current, vibration and temperature together; alarm on two flights above the line.', xLabel: 'Flight', yLabel: 'log₁₀ D²', tone: 'secondary' }),
        ),
      ),
    }),
    card({
      title: 'Battery: remaining useful life',
      icon: 'battery',
      class: 'span-2',
      description: 'A straight line through the last 30 capacity checks, extended to 80 % (a common end-of-life point).',
      body: h('div', { class: 'stack' },
        h('div', { class: 'stat-grid' },
          st('Capacity now', r.battery.capacityNow, '1', '%'),
          st('Cycles left to 80 %', r.battery.remaining, '1', '1', r.battery.remaining < 50 ? 'warn' : 'accent'),
          st('Uncertainty (± 2σ)', r.battery.band, '1', '1'),
          st('Internal resistance now', r.battery.resistanceNow, 'Ω', 'mΩ'),
        ),
        lineChart({ points: r.rows.map((x) => [x.flight, x.capacity * 100]), extra: [{ points: [[fl.at(-30), (fit.a + fit.b * fl.at(-30)) * 100], [eol, (fit.a + fit.b * eol) * 100]], label: 'trend', dashed: true }, { points: [[1, 80], [eol, 80]], label: '80 %', dashed: true }], label: 'capacity', title: 'Battery capacity per cycle', description: 'Measured capacity (simulated) and the fitted trend extended to end of life.', xLabel: 'Cycle', yLabel: 'Capacity (%)' }),
      ),
    }),
  ];
}

const sig = (x) => String(Number(x.toPrecision(3)));

function edgeResults(ctx, r) {
  const head = ['Workload', 'Operations per frame', ...r.classes.map((c) => c.name)];
  const rows = r.table.map((w) => h('tr', null, h('th', { scope: 'row' }, w.label), h('td', { class: 'mono num' }, `${sig(w.ops / 1e9)} G`), ...w.classes.map((c) => h('td', { class: ['mono', 'num', c.ok ? null : 'edge--slow'] }, `${c.latency < 1 ? `${sig(c.latency * 1000)} ms` : `${sig(c.latency)} s`} · ${c.energy < 1 ? `${sig(c.energy * 1000)} mJ` : `${sig(c.energy)} J`}${c.ok ? '' : ' ✕'}`))));
  return [
    card({
      title: 'Can it run on board?',
      icon: 'chip',
      class: 'span-2',
      description: `Time and energy per frame for ${(r.pixels / 1e6).toFixed(1)} megapixel images; ✕ means it cannot keep ${r.settings.rate} frames per second with 30 % headroom.`,
      body: h('div', { class: 'stack' },
        h('div', { class: 'table-scroll' }, h('table', { class: 'table table--compact' }, h('thead', null, h('tr', null, head.map((t) => h('th', { scope: 'col' }, t)))), h('tbody', null, rows))),
        h('p', { class: 'muted' }, `Throughput assumed (illustrative, sustained): ${r.classes.map((c) => `${c.name.split(' (')[0]} ${c.gops} GOPS for neural networks, ${c.cpuGops} GOPS on its CPU, ${c.power} W`).join('; ')}. Classical vision runs on the CPU; only neural networks use an accelerator.`),
      ),
    }),
  ];
}

const TABS = [
  ['fusion', 'Sensor fusion', 'neural'],
  ['perception', 'Perception', 'camera'],
  ['planning', 'Path planning', 'route'],
  ['learning', 'Safe learning', 'shield'],
  ['health', 'Health monitoring', 'warning'],
  ['edge', 'Edge computing', 'chip'],
];

export async function mount(container, ctx, route) {
  const { store } = ctx;
  const tab = TABS.some(([id]) => id === route?.params?.tab) ? route.params.tab : 'fusion';
  let editors = [];
  let outs = [];
  let velocityBox = null;
  const header = () => pageHeader({ title: 'AI & Autonomous Intelligence Lab', icon: 'neural', subtitle: 'Fusion, perception, planning, learning and health monitoring on simulated data: see how each method behaves, and why.', badges: [badge('Builds 8–9', 'neutral'), badge('Simulation only', 'info')] });
  const tabBar = () => h('div', { class: 'tabs tabs--page', role: 'tablist', 'aria-label': 'Laboratory sections' }, TABS.map(([id, label, ic]) => h('a', { class: 'tab', role: 'tab', id: `ai-tab-${id}`, href: `#/ai-lab?tab=${id}`, 'aria-selected': String(id === tab), 'aria-controls': 'ai-panel' }, icon(ic, { size: 15 }), h('span', null, label))));
  const sections = {
    fusion: () => {
      const vId = nextId('ai');
      velocityBox = h('input', { id: vId, type: 'checkbox', checked: store.doc.modules.ai.fusion.nav.useVelocity });
      velocityBox.addEventListener('change', () => store.set([...PATH, 'fusion', 'nav', 'useVelocity'], velocityBox.checked, { label: 'Use GNSS velocity', coalesce: false }));
      const reseed = button({ label: 'New random run', icon: 'history', size: 'sm', onClick: () => store.set([...PATH, 'fusion', 'seed'], (store.doc.modules.ai.fusion.seed * 48271 + 11) % 2147483647, { label: 'New random fusion run', coalesce: false }) });
      editors = [
        settingsCard(ctx, { title: 'Attitude sensors', iconName: 'neural', description: 'A MEMS gyro and accelerometer on one axis.', group: ['fusion', 'attitude'], fields: ATTITUDE_FIELDS }),
        settingsCard(ctx, { title: 'Navigation sensors', iconName: 'route', description: 'GNSS and an IMU in the horizontal plane; add an outage or a gyro fault.', group: ['fusion', 'nav'], fields: NAV_FIELDS, extra: [h('div', { class: 'requirement' }, h('label', { class: 'check-field', for: vId }, velocityBox, ' Use GNSS velocity in the EKF')), h('div', { class: 'requirement' }, h('p', { class: 'muted' }, `Random seed ${store.doc.modules.ai.fusion.seed}: the same seed always gives the same run.`), reseed)] }),
      ];
      outs = [[() => fusionResults(ctx, ctx.engineering.fusion())]];
    },
    perception: () => {
      editors = [
        settingsCard(ctx, { title: 'Orchard and classical detector', iconName: 'camera', description: 'Young trees on a grid with gaps, weeds as distractors, and the detector’s threshold.', group: ['perception'], fields: PERCEPTION_FIELDS }),
        settingsCard(ctx, { title: 'Neural network', iconName: 'neural', description: 'Two hidden layers trained in this browser with Adam on simulated photos.', group: ['network'], fields: NETWORK_FIELDS }),
      ];
      outs = [[() => perceptionResults(ctx, ctx.engineering.perception())], [() => learnedResults(ctx, ctx.engineering.learnedPerception())]];
    },
    planning: () => {
      const reseed = button({ label: 'New map', icon: 'history', size: 'sm', onClick: () => store.set([...PATH, 'planning', 'seed'], (store.doc.modules.ai.planning.seed * 48271 + 11) % 2147483647, { label: 'New planning map', coalesce: false }) });
      editors = [settingsCard(ctx, { title: 'Map and planners', iconName: 'route', description: 'A simulated area with circular no-fly zones; take-off at bottom left, survey start at top right.', group: ['planning'], fields: PLANNING_FIELDS, extra: [h('div', { class: 'requirement' }, reseed)] })];
      outs = [[() => planningResults(ctx, ctx.engineering.planning()), () => checksCard(ctx, 'Planning checks and calculations', ctx.engineering.planning())]];
    },
    learning: () => {
      editors = [settingsCard(ctx, { title: 'Q-learning settings', iconName: 'neural', description: 'Same settings for both agents; only the safety shield differs.', group: ['rl'], fields: RL_FIELDS })];
      outs = [[() => rlResults(ctx, ctx.engineering.rl()), () => checksCard(ctx, 'Learning checks and calculations', ctx.engineering.rl())]];
    },
    health: () => {
      editors = [settingsCard(ctx, { title: 'Flight log and fault', iconName: 'warning', description: 'Choose when a motor bearing starts to wear and how fast; the battery ages every cycle.', group: ['health'], fields: HEALTH_FIELDS })];
      outs = [[() => healthResults(ctx, ctx.engineering.health()), () => checksCard(ctx, 'Health checks and calculations', ctx.engineering.health())]];
    },
    edge: () => {
      editors = [settingsCard(ctx, { title: 'Workload', iconName: 'chip', description: 'Uses the Payload Laboratory camera’s image size when a camera is chosen.', group: ['edge'], fields: EDGE_FIELDS })];
      outs = [[() => edgeResults(ctx, ctx.engineering.edge()), () => checksCard(ctx, 'Edge checks and calculations', ctx.engineering.edge())]];
    },
  };
  let holders = [];
  const render = () => holders.forEach((el, i) => el.replaceChildren(...outs[i].flatMap((f) => [].concat(f()))));
  const build = () => {
    if (!store.doc) {
      container.replaceChildren(header(), emptyState({ icon: 'neural', title: 'Open a project first', message: 'The lab keeps its settings in a project, and perception uses the project’s camera.', actions: [button({ label: 'Start from an example', icon: 'copy', variant: 'primary', onClick: () => ctx.actions.newFromExample() })] }));
      return;
    }
    sections[tab]();
    holders = outs.map(() => h('div', { class: 'page-grid span-2 results-grid' }));
    const grid = h('div', { class: 'page-grid' }, ...editors.map((e) => e.element), ...holders);
    container.replaceChildren(
      header(),
      h('div', { class: 'notice notice--info', role: 'note' }, icon('info', { size: 18 }), h('p', null, h('strong', null, 'Simulation only. '), 'All data, images and maps are generated here from seeded random generators. No estimate, detection, route or learned policy is ever connected to an aircraft, and nothing here is flight-qualified. Civilian uses only.')),
      tabBar(),
      h('div', { id: 'ai-panel', role: 'tabpanel', 'aria-labelledby': `ai-tab-${tab}` }, grid),
    );
    render();
  };
  const refresh = debounce(render, 150);
  build();
  const seedOf = () => (store.doc ? `${store.doc.modules.ai.fusion.seed}|${store.doc.modules.ai.planning.seed}` : '');
  let seed = seedOf();
  const offs = [
    store.on('change', ({ undo, redo }) => {
      if (!store.doc) return build();
      if (seedOf() !== seed) { seed = seedOf(); return build(); }
      if (undo || redo) { editors.forEach((e) => e.sync(true)); if (velocityBox) velocityBox.checked = store.doc.modules.ai.fusion.nav.useVelocity; }
      refresh();
    }),
    store.on('load', () => { seed = seedOf(); build(); }),
  ];
  return () => offs.forEach((off) => off());
}
