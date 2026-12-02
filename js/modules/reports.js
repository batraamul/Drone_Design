/**
 * Engineering Reports (Build 11): a versioned, self-contained engineering report (HTML and
 * Markdown) and design data (JSON); sensitivity analysis with a tornado chart; comparison
 * with a saved version, another project or an example design.
 * Models: js/engineering/evaluate.js, report.js, safety.js.
 */
import { h, s as svg } from '../utils/dom.js';
import { icon } from '../ui/icons.js';
import { badge, button, card, emptyState, field, formatQuantity, nextId, pageHeader, selectControl } from '../ui/components.js';
import { METRICS, compareDesigns, evaluateDesign, sensitivity } from '../engineering/evaluate.js';
import { buildReport } from '../engineering/report.js';
import { DESIGN_TEMPLATES, templateProject } from '../engineering/templates.js';
import { createProject, migrateProject, sanitizeProject, PROJECT_SCHEMA_VERSION } from '../project-schema.js';
import { downloadText } from '../utils/file.js';
import { APP_VERSION, BUILD_NUMBER, BUILD_NAME } from '../version.js';

const safeName = (doc) => doc.name.replace(/[^\w-]+/g, '_');
const stamp = () => ({ appVersion: APP_VERSION, build: BUILD_NUMBER, buildName: BUILD_NAME, schemaVersion: PROJECT_SCHEMA_VERSION, generatedAt: new Date().toISOString() });
const fmt = (m, v) => (v === null || v === undefined ? '—' : formatQuantity(v, m.unit ?? '1', m.unit === '1' && m.displayUnit === '%' ? '%' : m.displayUnit, { digits: 3 }));

function tornado(sens, metric) {
  const rows = sens.rows.slice(0, 9);
  const W = 640, rowH = 30, left = 230, right = 20, top = 26;
  const H = top + rows.length * rowH + 30;
  const vals = rows.flatMap((r) => [r.low, r.high]).concat(sens.base);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const span = hi - lo || Math.abs(sens.base) * 0.1 || 1;
  const X = (v) => left + ((v - (lo - 0.05 * span)) / (1.1 * span)) * (W - left - right);
  return h('figure', { class: 'tornado' },
    svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Tornado chart: effect of ±${(sens.delta * 100).toFixed(0)} % input changes on ${metric.label}` },
      svg('text', { x: X(sens.base), y: 14, 'text-anchor': 'middle', class: 'tornado__label' }, `baseline ${fmt(metric, sens.base)}`),
      svg('line', { x1: X(sens.base), x2: X(sens.base), y1: 20, y2: H - 24, class: 'tornado__base' }),
      ...rows.flatMap((r, i) => {
        const y = top + i * rowH;
        return [
          svg('text', { x: left - 8, y: y + 19, 'text-anchor': 'end', class: 'tornado__name' }, r.label),
          svg('rect', { x: Math.min(X(r.low), X(sens.base)), y: y + 6, width: Math.max(1, Math.abs(X(r.low) - X(sens.base))), height: rowH - 12, class: 'tornado__bar tornado__bar--low' }, svg('title', null, `Input lower: ${fmt(metric, r.low)}`)),
          svg('rect', { x: Math.min(X(r.high), X(sens.base)), y: y + 6, width: Math.max(1, Math.abs(X(r.high) - X(sens.base))), height: rowH - 12, class: 'tornado__bar tornado__bar--high' }, svg('title', null, `Input higher: ${fmt(metric, r.high)}`)),
        ];
      }),
    ),
    h('figcaption', { class: 'pp__legend' }, h('span', null, h('i', { class: 'pp__key tornado-low' }), 'input lowered'), h('span', null, h('i', { class: 'pp__key tornado-high' }), 'input raised')),
  );
}

function reportCard(ctx, state) {
  const { store } = ctx;
  const make = () => {
    const doc = store.doc;
    const evaluation = evaluateDesign(doc);
    const sens = state.metric ? sensitivity(doc, state.metric, { delta: state.delta }) : null;
    return { evaluation, report: buildReport({ doc, evaluation, review: ctx.engineering.evaluate(), safety: doc.modules.safety, sensitivity: sens, twinRuns: doc.modules.twin?.runs ?? [], stamp: stamp() }) };
  };
  return card({
    title: 'Engineering report',
    icon: 'report',
    class: 'span-2',
    description: 'A self-contained document with every requirement, result, equation, input, provenance label, design check, the FMEA, saved twin runs and the limitations — stamped with the app version, build, schema and project revision. Open the HTML file in a browser and print it to PDF.',
    body: h('div', { class: 'stack' },
      h('ol', { class: 'scope-list' }, ...['Summary of key results and check counts', 'Requirements', 'Design checks with their basis', 'Calculations by discipline (equations, inputs, provenance, assumptions)', 'Sensitivity of the chosen result (below)', 'FMEA (Safety & Reliability)', 'Saved digital-twin runs', 'Limitations and data provenance'].map((t) => h('li', null, t))),
      h('div', { class: 'toolbar' },
        button({ label: 'Download report (HTML, printable)', icon: 'download', variant: 'primary', size: 'sm', onClick: () => downloadText(`${safeName(store.doc)}_report.html`, make().report.html, 'text/html') }),
        button({ label: 'Download report (Markdown)', icon: 'download', size: 'sm', onClick: () => downloadText(`${safeName(store.doc)}_report.md`, make().report.markdown, 'text/markdown') }),
        button({ label: 'Download design data (JSON)', icon: 'download', size: 'sm', onClick: () => {
          const { evaluation } = make();
          downloadText(`${safeName(store.doc)}_design-data.json`, JSON.stringify({ stamp: stamp(), project: { id: store.doc.id, name: store.doc.name, revision: store.doc.revision }, metrics: evaluation.metrics, derived: [...evaluation.derived.values()], checks: evaluation.checks, fmea: store.doc.modules.safety?.rows ?? [] }, null, 1));
        } }),
      ),
    ),
  });
}

function sensitivityCard(ctx, state, rerender) {
  const { store } = ctx;
  const evaluation = evaluateDesign(store.doc);
  const available = evaluation.metrics.filter((m) => m.value !== null);
  if (!available.some((m) => m.id === state.metric)) state.metric = available.find((m) => m.id === 'pr-endurance')?.id ?? available[0]?.id ?? null;
  if (!state.metric) return card({ title: 'Sensitivity analysis', icon: 'sliders', class: 'span-2', body: h('p', { class: 'muted' }, 'Complete the design (propulsion at least) to study sensitivity.') });
  const metric = available.find((m) => m.id === state.metric);
  const sens = sensitivity(store.doc, state.metric, { delta: state.delta });
  const mId = nextId('rp'), dId = nextId('rp');
  return card({
    title: 'Sensitivity analysis',
    icon: 'sliders',
    class: 'span-2',
    description: 'Which inputs matter most? Each input is moved down and up by the chosen amount, one at a time, and the result recomputed through the whole design chain.',
    body: h('div', { class: 'stack' },
      h('div', { class: 'requirement-list' },
        field({ id: mId, label: 'Result to study', control: selectControl({ id: mId, options: available.map((m) => ({ value: m.id, label: m.label })), value: state.metric, onChange: (v) => { state.metric = v; rerender(); } }) }),
        field({ id: dId, label: 'Change in each input', control: selectControl({ id: dId, options: [0.05, 0.1, 0.2].map((d) => ({ value: String(d), label: `± ${d * 100} %` })), value: String(state.delta), onChange: (v) => { state.delta = Number(v); rerender(); } }) }),
      ),
      sens.rows.length ? tornado(sens, metric) : h('p', { class: 'muted' }, 'No input changes this result.'),
      h('div', { class: 'table-scroll' }, h('table', { class: 'table table--compact' },
        h('thead', null, h('tr', null, ...['Input', 'Result with input lowered', 'Result with input raised', 'Elasticity'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', null, sens.rows.map((r) => h('tr', null, h('th', { scope: 'row' }, r.label), h('td', { class: 'mono num' }, fmt(metric, r.low)), h('td', { class: 'mono num' }, fmt(metric, r.high)), h('td', { class: 'mono num' }, r.elasticity === null ? '—' : r.elasticity.toFixed(2))))),
      )),
      h('p', { class: 'muted' }, 'Elasticity = (relative change in the result) / (relative change in the input): 1 means proportional, negative means the result falls as the input rises. Battery size changes capacity and mass together; propeller diameter changes the rotor geometry too.'),
    ),
  });
}

async function comparisonSources(ctx) {
  const sources = [];
  try {
    for (const v of await ctx.projects.listVersions()) sources.push({ value: `ver:${v.id}`, label: `This project, saved version ${v.number}: ${v.label}` });
    for (const p of await ctx.projects.listProjects()) if (p.id !== ctx.store.doc.id) sources.push({ value: `prj:${p.id}`, label: `Project: ${p.name}` });
  } catch { /* storage unavailable: examples only */ }
  for (const t of DESIGN_TEMPLATES) sources.push({ value: `ex:${t.id}`, label: `Example: ${t.name}` });
  return sources;
}

async function loadSource(ctx, value) {
  if (value.startsWith('ex:')) {
    const init = templateProject(value.slice(3));
    const d = createProject(init);
    d.modules = { ...d.modules, ...init.modules };
    return d;
  }
  if (value.startsWith('ver:')) return sanitizeProject(migrateProject((await ctx.projects.getVersion(value.slice(4))).snapshot).doc).doc;
  return sanitizeProject(migrateProject(await ctx.projects.getStoredProject(value.slice(4))).doc).doc;
}

function comparisonCard(ctx, state, rerender) {
  const holder = h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'Loading designs…'));
  const body = card({ title: 'Compare designs', icon: 'compare', class: 'span-2', description: 'The current design against a saved version, another project or an example, through the same models.', body: holder });
  (async () => {
    const sources = await comparisonSources(ctx);
    if (!sources.some((s) => s.value === state.compare)) state.compare = sources[0]?.value;
    const id = nextId('rp');
    const pick = field({ id, label: 'Compare with', control: selectControl({ id, options: sources, value: state.compare, onChange: (v) => { state.compare = v; rerender(); } }) });
    let other;
    try { other = await loadSource(ctx, state.compare); } catch (e) { holder.replaceChildren(pick, h('p', { class: 'field__error' }, `Could not load that design: ${e.message}`)); return; }
    const c = compareDesigns(ctx.store.doc, other);
    const label = sources.find((s) => s.value === state.compare)?.label ?? 'Other';
    holder.replaceChildren(
      pick,
      h('div', { class: 'table-scroll' }, h('table', { class: 'table table--compact compare-table' },
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Result'), h('th', { scope: 'col' }, `This design (${ctx.store.doc.name})`), h('th', { scope: 'col' }, label), h('th', { scope: 'col' }, 'Better'))),
        h('tbody', null,
          ...c.rows.map((r) => h('tr', null, h('th', { scope: 'row' }, r.label), h('td', { class: ['mono', 'num', r.winner === 'a' ? 'compare--win' : null] }, fmt(r, r.a)), h('td', { class: ['mono', 'num', r.winner === 'b' ? 'compare--win' : null] }, fmt(r, r.b)), h('td', null, r.winner === 'a' ? 'This design' : r.winner === 'b' ? 'Other' : r.better === 'target' ? 'Judge against target' : '—'))),
          h('tr', null, h('th', { scope: 'row' }, 'Errors / warnings'), h('td', { class: 'mono num' }, `${c.counts.a.error ?? 0} / ${c.counts.a.warning ?? 0}`), h('td', { class: 'mono num' }, `${c.counts.b.error ?? 0} / ${c.counts.b.warning ?? 0}`), h('td', null, '')),
        ),
      )),
    );
  })();
  return body;
}

export async function mount(container, ctx) {
  const { store } = ctx;
  const state = { metric: 'pr-endurance', delta: 0.1, compare: null };
  const header = () => pageHeader({ title: 'Engineering Reports', icon: 'report', subtitle: 'Versioned reports with every assumption, sensitivity studies and design comparisons.', badges: [badge('Build 11', 'neutral')] });
  const build = () => {
    if (!store.doc) {
      container.replaceChildren(header(), emptyState({ icon: 'report', title: 'Open a project first', message: 'Reports are generated from a project.', actions: [button({ label: 'Start from an example', icon: 'copy', variant: 'primary', onClick: () => ctx.actions.newFromExample() })] }));
      return;
    }
    const rerender = () => build();
    container.replaceChildren(header(), h('div', { class: 'page-grid' }, reportCard(ctx, state), sensitivityCard(ctx, state, rerender), comparisonCard(ctx, state, rerender)));
  };
  build();
  let timer = null;
  const offs = [store.on('change', () => { clearTimeout(timer); timer = setTimeout(build, 400); }), store.on('load', () => build())];
  return () => { clearTimeout(timer); offs.forEach((off) => off()); };
}
