/**
 * Flight Simulator & Digital Twin (Build 10): flies the Mission Planner route in simulation,
 * with virtual sensors, the navigation EKF, a motor-health monitor, the radio link and
 * failsafes, all on one synchronised timeline that can be replayed, saved and exported.
 * Data: modules.twin. Model: js/engineering/twin.js. Simulation only.
 */
import { h, s as svg, debounce } from '../utils/dom.js';
import { icon } from '../ui/icons.js';
import { badge, button, card, checkCard, derivedList, emptyState, field, formatQuantity, nextId, pageHeader, provenanceBadge, quantityInput, selectControl } from '../ui/components.js';
import { TWIN_FIELDS, FAILSAFE_OPTIONS, outcomeLabel, runRecord, timelineCsv } from '../engineering/twin.js';
import { downloadText } from '../utils/file.js';
import { lineChart } from '../visualisation/plots.js';
import { APP_VERSION, BUILD_NUMBER } from '../version.js';

const PATH = ['modules', 'twin'];
const fileName = (ctx, ext) => `${ctx.store.doc.name.replace(/[^\w-]+/g, '_')}_twin.${ext}`;

function numberRow(ctx, key, f) {
  const id = nextId('dt');
  const control = quantityInput({
    id,
    label: f.label,
    siUnit: f.unit,
    units: f.displayUnits,
    unit: ctx.prefs.displayUnit(`dt.${key}`, f.displayUnits[0]),
    valueSI: ctx.store.doc.modules.twin[key],
    validate: (si) => (si === null ? 'A value is required' : si < f.min || si > f.max ? `Must be between ${f.min} and ${f.max}` : null),
    onCommit: (si) => ctx.store.set([...PATH, key], si, { label: `Set ${f.label.toLowerCase()}` }),
    onUnitChange: (u) => ctx.prefs.setDisplayUnit(`dt.${key}`, u),
  });
  return { key, control, element: h('div', { class: 'requirement', dataset: { field: key } }, field({ id, label: `${f.label} (${f.symbol})`, control: control.element }), h('span', { class: 'requirement__badge' }, provenanceBadge('simulation'))) };
}

function scenarioCard(ctx) {
  const { store } = ctx;
  const rows = Object.entries(TWIN_FIELDS).map(([k, f]) => numberRow(ctx, k, f));
  const fs = Object.entries(FAILSAFE_OPTIONS).map(([k, opts]) => {
    const id = nextId('dt');
    const labels = { gnss: 'When GNSS is lost for more than 10 s', link: 'When the radio link is lost for more than 5 s', motor: 'When the motor-health monitor raises an alarm' };
    return field({ id, label: labels[k], control: selectControl({ id, options: opts.map((o) => ({ value: o.id, label: o.label })), value: store.doc.modules.twin.failsafe[k], onChange: (v) => store.set([...PATH, 'failsafe', k], v, { label: 'Set failsafe' }) }) });
  });
  const reseed = button({ label: 'New random run', icon: 'history', size: 'sm', onClick: () => store.set([...PATH, 'seed'], (store.doc.modules.twin.seed * 48271 + 11) % 2147483647, { label: 'New random twin run', coalesce: false }) });
  return {
    element: card({
      title: 'Scenario: weather, faults and failsafes',
      icon: 'warning',
      class: 'span-2',
      description: 'Times are from take-off; 0 turns a fault off. Wind comes from the Mission Planner.',
      body: h('div', { class: 'stack' }, h('div', { class: 'requirement-list' }, rows.map((r) => r.element)), h('div', { class: 'requirement-list' }, ...fs), h('div', { class: 'toolbar' }, h('span', { class: 'muted' }, `Random seed ${store.doc.modules.twin.seed}.`), reseed)),
    }),
    sync: (force) => rows.forEach((r) => r.control.update(store.doc.modules.twin[r.key], { force })),
  };
}

const EVENT_TONE = { fault: 'warn', failsafe: 'warn', alarm: 'danger', end: 'info', recovery: 'ok', info: 'info', start: 'info' };

function twinMap(run, cursor) {
  const pts = [...run.timeline.map((p) => [p.x, p.y]), ...run.route.map((p) => [p.x, p.y])];
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const W = 640, pad = 20;
  const k = (W - 2 * pad) / Math.max(x1 - x0, (y1 - y0) * 1.6, 1);
  const H = Math.max(240, (y1 - y0) * k + 2 * pad);
  const X = (x) => (pad + (x - x0) * k).toFixed(1);
  const Y = (y) => (H - pad - (y - y0) * k).toFixed(1);
  const d = (arr) => arr.map((p, i) => `${i ? 'L' : 'M'}${X(p.x)} ${Y(p.y)}`).join(' ');
  const marker = svg('circle', { r: 7, class: 'tw__now' });
  const place = (i) => {
    const p = run.timeline[Math.max(0, Math.min(run.timeline.length - 1, i))];
    marker.setAttribute('cx', X(p.x));
    marker.setAttribute('cy', Y(p.y));
  };
  place(cursor);
  const figure = h('figure', { class: 'tw' },
    svg('svg', { viewBox: `0 0 ${W} ${H.toFixed(0)}`, role: 'img', 'aria-label': `Flown path of the simulated flight, ${run.photos.length} photos, outcome: ${outcomeLabel(run.summary.outcome)}` },
      svg('rect', { x: 0, y: 0, width: W, height: H.toFixed(0), class: 'tw__bg' }),
      svg('path', { d: d(run.route), class: 'tw__plan' }),
      svg('path', { d: d(run.timeline.map((p) => ({ x: p.ekfX, y: p.ekfY }))), class: 'tw__ekf' }),
      svg('path', { d: d(run.timeline), class: 'tw__true' }),
      ...run.photos.map((p) => svg('circle', { cx: X(p.x), cy: Y(p.y), r: 2, class: 'tw__photo' })),
      svg('rect', { x: (Number(X(run.route[0].x)) - 6).toFixed(1), y: (Number(Y(run.route[0].y)) - 6).toFixed(1), width: 12, height: 12, class: 'tw__home' }),
      ...run.events.filter((e) => e.type === 'fault' || e.type === 'failsafe' || e.type === 'alarm').map((e) => {
        const p = run.timeline[Math.min(run.timeline.length - 1, Math.max(0, Math.round(e.t) - 1))];
        return svg('path', { d: `M${X(p.x)} ${Number(Y(p.y)) - 12}l6 10h-12z`, class: `tw__event tw__event--${e.type}` }, svg('title', null, `${e.t.toFixed(0)} s: ${e.message}`));
      }),
      marker,
    ),
    h('figcaption', { class: 'pp__legend' }, ...[['tw-plan', 'planned route'], ['tw-true', 'flown (true)'], ['tw-ekf', 'EKF estimate'], ['tw-photo', 'photo'], ['tw-event', 'fault or failsafe']].map(([c, l]) => h('span', null, h('i', { class: `pp__key ${c}` }), l))),
  );
  return { element: figure, place };
}

function readout(p) {
  const row = (label, value) => h('div', { class: 'tw__read' }, h('span', { class: 'muted' }, label), h('span', { class: 'mono' }, value));
  return [
    row('Time', `${p.t.toFixed(0)} s`),
    row('Mode / phase', `${p.mode} / ${p.phase}`),
    row('Height (true / baro)', `${p.alt.toFixed(1)} / ${p.baro.toFixed(1)} m`),
    row('Airspeed / ground speed', `${p.airspeed.toFixed(1)} / ${p.groundSpeed.toFixed(1)} m/s`),
    row('Wind', `${p.wind.toFixed(1)} m/s`),
    row('Power', `${p.power.toFixed(0)} W`),
    row('Battery', p.soc === null ? '—' : `${(p.soc * 100).toFixed(0)} %`),
    row('Link margin', p.linkMargin === null ? '—' : `${p.linkMargin.toFixed(1)} dB${p.linkUp ? '' : ' (lost)'}`),
    row('GNSS', p.gnssUp ? 'available' : 'lost'),
    row('Navigation error', `${p.navError.toFixed(1)} m`),
    row('Motor-health CUSUM', p.cusum.toFixed(2)),
  ];
}

function results(ctx, r) {
  const run = r.run;
  const sm = run.summary;
  const tl = run.timeline;
  const st = (label, value, unit, display, tone) => h('div', { class: ['stat', tone ? `stat--${tone}` : null] }, h('span', { class: 'stat__label' }, label), h('span', { class: 'stat__value mono' }, typeof value === 'string' ? value : Number.isFinite(value) ? formatQuantity(value, unit, display, { digits: 3 }) : '—'));
  const map = twinMap(run, tl.length - 1);
  const read = h('div', { class: 'tw__readout', 'aria-live': 'polite' }, ...readout(tl.at(-1)));
  const sliderId = nextId('dt');
  const slider = h('input', { id: sliderId, type: 'range', min: '0', max: String(tl.length - 1), step: '1', value: String(tl.length - 1), class: 'tw__slider' });
  slider.addEventListener('input', () => {
    const i = Number(slider.value);
    map.place(i);
    read.replaceChildren(...readout(tl[i]));
    slider.setAttribute('aria-valuetext', `${tl[i].t.toFixed(0)} s`);
  });
  const tone = sm.outcome === 'completed' ? 'accent' : sm.outcome === 'battery-exhausted' ? 'danger' : 'warn';
  const series = (f) => tl.map((p) => [p.t / 60, f(p)]);
  const saveRun = () => {
    const runs = ctx.store.doc.modules.twin.runs ?? [];
    const rec = runRecord(r, { appVersion: APP_VERSION });
    ctx.store.set([...PATH, 'runs'], [...runs, rec].slice(-20), { label: 'Save twin run', coalesce: false });
    ctx.notify({ level: 'success', title: 'Run saved', message: 'The run summary is kept in this project.' });
  };
  return [
    card({
      title: 'Simulated flight',
      icon: 'simulator',
      class: 'span-2',
      description: `${outcomeLabel(sm.outcome)}${sm.reason ? `: ${sm.reason}` : ''}.`,
      body: h('div', { class: 'stack' },
        h('div', { class: 'stat-grid' },
          st('Outcome', outcomeLabel(sm.outcome), null, null, tone),
          st('Flight time', sm.duration, 's', 'min'),
          st('Energy used', sm.energyUsed ?? NaN, 'J', 'Wh'),
          st('Battery left', sm.socEnd ?? NaN, '1', '%', sm.socEnd !== null && sm.socEnd < 0.2 ? 'warn' : null),
          st('Distance flown', sm.distance, 'm', 'km'),
          st('Survey lines flown', `${sm.linesFlown} of ${sm.lines}`),
          st('Photos', sm.plannedPhotos ? `${sm.photos} of ~${sm.plannedPhotos}` : String(sm.photos)),
          st('Worst navigation error', sm.maxNavError, 'm', 'm'),
        ),
        h('div', { class: 'chart-row' }, map.element, h('div', { class: 'stack' }, field({ id: sliderId, label: 'Replay: move through the flight', control: slider }), read)),
        h('div', { class: 'toolbar' },
          button({ label: 'Save this run in the project', icon: 'save', variant: 'primary', size: 'sm', onClick: saveRun }),
          button({ label: 'Download run (JSON)', icon: 'download', size: 'sm', onClick: () => downloadText(fileName(ctx, 'json'), JSON.stringify({ app: 'AEROLAB X', appVersion: APP_VERSION, build: BUILD_NUMBER, project: ctx.store.doc.name, projectId: ctx.store.doc.id, generatedAt: new Date().toISOString(), provenance: 'simulation', settings: run.settings, summary: sm, events: run.events, photos: run.photos, timeline: tl }, null, 1)) }),
          button({ label: 'Download timeline (CSV)', icon: 'download', size: 'sm', onClick: () => downloadText(fileName(ctx, 'csv'), `# AEROLAB X ${APP_VERSION} digital twin — SIMULATED DATA — ${ctx.store.doc.name}\n${timelineCsv(run)}`, 'text/csv') }),
        ),
      ),
    }),
    card({
      title: 'Timeline',
      icon: 'layers',
      class: 'span-2',
      description: 'Every channel on the same clock (one sample per second).',
      body: h('div', { class: 'stack' },
        h('div', { class: 'chart-row' },
          lineChart({ points: series((p) => p.alt), extra: [{ points: series((p) => p.baro), label: 'barometer', dashed: true }], label: 'height', title: 'Height', description: 'True height and the lagging, noisy barometer.', xLabel: 'Time (min)', yLabel: 'Height (m)' }),
          lineChart({ points: series((p) => p.power), label: 'power', title: 'Power drawn', description: 'Measured electrical power (2 % noise); a degraded motor raises it.', xLabel: 'Time (min)', yLabel: 'Power (W)', tone: 'secondary' }),
          tl[0].soc !== null ? lineChart({ points: series((p) => p.soc * 100), label: 'battery', yDomain: [0, 100], title: 'Battery energy left', description: 'Usable energy remaining.', xLabel: 'Time (min)', yLabel: 'Energy (%)' }) : null,
          tl[0].linkMargin !== null ? lineChart({ points: series((p) => Math.max(-20, p.linkMargin)), label: 'link margin', title: 'Radio link margin', description: 'From the Radio Link Laboratory budget at each moment’s distance and height.', xLabel: 'Time (min)', yLabel: 'Margin (dB)', tone: 'secondary' }) : null,
          lineChart({ points: series((p) => p.navError), extra: [{ points: series((p) => (p.gnssUp ? 0 : Math.max(...tl.map((q) => q.navError)))), label: 'GNSS lost', dashed: true }], label: 'navigation error', title: 'Navigation error', description: 'EKF position against the truth.', xLabel: 'Time (min)', yLabel: 'Error (m)' }),
          lineChart({ points: series((p) => p.cusum), extra: [{ points: [[0, 3], [tl.at(-1).t / 60, 3]], label: 'alarm level', dashed: true }], label: 'CUSUM', title: 'Motor-health monitor', description: 'Cumulative sum of the power residual.', xLabel: 'Time (min)', yLabel: 'CUSUM', tone: 'secondary' }),
        ),
        h('div', { class: 'table-scroll' }, h('table', { class: 'table table--compact' }, h('caption', null, 'Events'), h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Time'), h('th', { scope: 'col' }, 'Type'), h('th', { scope: 'col' }, 'What happened'))), h('tbody', null, run.events.map((e) => h('tr', null, h('td', { class: 'mono num' }, `${e.t.toFixed(1)} s`), h('td', null, badge(e.type, EVENT_TONE[e.type] ?? 'neutral')), h('td', null, e.message)))))),
      ),
    }),
    savedRuns(ctx),
    card({
      title: 'Checks and calculations',
      icon: 'checkCircle',
      class: 'span-2',
      body: h('div', { class: 'stack' }, r.checks.length ? h('div', { class: 'check-list' }, r.checks.map((c) => checkCard(c, ctx.prefs))) : h('p', { class: 'inspector__ok' }, icon('checkCircle', { size: 16 }), 'The simulated mission completed without problems.'), h('ul', { class: 'scope-list' }, r.notes.map((n) => h('li', null, n))), derivedList(r.derived, ctx.prefs)),
    }),
  ];
}

function savedRuns(ctx) {
  const runs = ctx.store.doc.modules.twin.runs ?? [];
  const remove = (id) => ctx.store.set([...PATH, 'runs'], runs.filter((r) => r.id !== id), { label: 'Delete saved run', coalesce: false });
  return card({
    title: 'Saved runs',
    icon: 'history',
    class: 'span-2',
    description: 'Summaries kept in the project (up to 20), with the app version that produced them, so results can be compared and reproduced (same settings and seed give the same run).',
    body: runs.length
      ? h('div', { class: 'table-scroll' }, h('table', { class: 'table table--compact' },
          h('thead', null, h('tr', null, ['Saved', 'App', 'Seed', 'Outcome', 'Time', 'Energy', 'Photos', 'Nav. error', ''].map((t) => h('th', { scope: 'col' }, t)))),
          h('tbody', null, runs.slice().reverse().map((r) => h('tr', null,
            h('td', null, new Date(r.at).toLocaleString()),
            h('td', { class: 'mono' }, r.appVersion ?? '—'),
            h('td', { class: 'mono num' }, String(r.seed)),
            h('td', null, `${outcomeLabel(r.outcome)}${r.reason ? ` (${r.reason})` : ''}`),
            h('td', { class: 'mono num' }, `${(r.duration / 60).toFixed(1)} min`),
            h('td', { class: 'mono num' }, r.energyUsed === null ? '—' : `${(r.energyUsed / 3600).toFixed(1)} Wh`),
            h('td', { class: 'mono num' }, String(r.photos)),
            h('td', { class: 'mono num' }, `${r.maxNavError.toFixed(1)} m`),
            h('td', null, button({ label: 'Delete', icon: 'trash', size: 'sm', variant: 'ghost', onClick: () => remove(r.id) })),
          ))),
        ))
      : h('p', { class: 'muted' }, 'No saved runs yet: use "Save this run in the project".'),
  });
}

export async function mount(container, ctx) {
  const { store } = ctx;
  let editor = null;
  let out = null;
  const header = () => pageHeader({ title: 'Flight Simulator & Digital Twin', icon: 'simulator', subtitle: 'Fly the planned mission in simulation: virtual sensors, navigation, link, battery and health on one replayable timeline.', badges: [badge('Build 10', 'neutral'), badge('Simulation only', 'info')] });
  const render = () => {
    if (!out) return;
    const r = ctx.engineering.twin();
    out.replaceChildren(...(r?.status === 'ok' ? results(ctx, r) : [card({ title: 'Nothing to fly yet', icon: 'simulator', class: 'span-2', body: h('div', { class: 'stack' }, h('p', null, (r?.notes ?? []).join(' ') || 'Plan a mission first.'), h('div', { class: 'toolbar' }, button({ label: 'Open the Mission Planner', icon: 'route', onClick: () => ctx.router.navigate('mission') }))) }), savedRuns(ctx)]));
  };
  const build = () => {
    out = null;
    if (!store.doc) {
      container.replaceChildren(header(), emptyState({ icon: 'simulator', title: 'Open a project first', message: 'The twin flies a project’s mission plan.', actions: [button({ label: 'Start from an example', icon: 'copy', variant: 'primary', onClick: () => ctx.actions.newFromExample() })] }));
      return;
    }
    editor = scenarioCard(ctx);
    out = h('div', { class: 'page-grid span-2 results-grid' });
    container.replaceChildren(
      header(),
      h('div', { class: 'notice notice--info', role: 'note' }, icon('info', { size: 18 }), h('p', null, h('strong', null, 'Simulation only. '), 'The twin never connects to, or commands, a real aircraft, and its results are not a substitute for flight testing. All data it produces are labelled as simulated.')),
      h('div', { class: 'page-grid' }, editor.element, out),
    );
    render();
  };
  const refresh = debounce(render, 120);
  build();
  let seed = store.doc?.modules.twin.seed;
  const offs = [
    store.on('change', ({ undo, redo }) => {
      if (!store.doc) return build();
      if (store.doc.modules.twin.seed !== seed) { seed = store.doc.modules.twin.seed; return build(); }
      if (undo || redo) editor?.sync(true);
      refresh();
    }),
    store.on('load', () => { seed = store.doc?.modules.twin.seed; build(); }),
  ];
  return () => offs.forEach((off) => off());
}
