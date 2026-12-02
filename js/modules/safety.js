/**
 * Safety & Reliability (Builds 11 and 14): FMEA with risk priority numbers and a risk matrix,
 * seeded from the design and editable; Build 14 adds qualification planning, reliability and
 * FMECA, traceability, baselines and research checklists (js/modules/assurance-tabs.js).
 * Data: modules.safety (and modules.assurance from Build 14).
 */
import { h, debounce } from '../utils/dom.js';
import { icon } from '../ui/icons.js';
import { badge, button, card, emptyState, field, nextId, pageHeader, selectControl } from '../ui/components.js';
import { SEVERITY_SCALE, OCCURRENCE_SCALE, DETECTION_SCALE, emptyRow, priority, riskMatrix, rpn, seedRows } from '../engineering/safety.js';
import { ASSURANCE_TABS } from './assurance-tabs.js';

const PATH = ['modules', 'safety'];

function liftRotors(ctx) {
  return (ctx.engineering.geometry()?.rotors ?? []).filter((r) => r.axis === 'z' && r.role !== 'cruise').length;
}

function seedFromDesign(ctx, { replace }) {
  const { store } = ctx;
  const rotors = liftRotors(ctx);
  const seeded = seedRows({ components: store.doc.modules.components, rotors, motorTolerant: rotors >= 6, checks: ctx.engineering.evaluate()?.checks ?? [] });
  const keep = replace ? store.doc.modules.safety.rows.filter((r) => !r.generated) : store.doc.modules.safety.rows;
  store.set(PATH, { ...store.doc.modules.safety, rows: [...keep, ...seeded], seededAt: new Date().toISOString() }, { label: 'Fill the FMEA from the design', coalesce: false });
}

function scoreSelect(id, scale, value, onChange, label) {
  const options = Array.from({ length: 10 }, (_, i) => 10 - i).map((v) => {
    const text = scale.find(([s]) => s === v)?.[1];
    return { value: String(v), label: text ? `${v} — ${text}` : String(v) };
  });
  return selectControl({ id, options, value: String(value), onChange: (v) => onChange(Number(v)), label });
}

function rowEditor(ctx, row, index) {
  const { store } = ctx;
  const set = (key, value) => {
    const rows = store.doc.modules.safety.rows.map((r) => (r.id === row.id ? { ...r, [key]: value } : r));
    store.set([...PATH, 'rows'], rows, { label: `Edit FMEA ${key}` });
  };
  const text = (key, label, area = false) => {
    const id = nextId('fm');
    const el = h(area ? 'textarea' : 'input', { id, class: area ? 'textarea' : 'input', value: row[key] ?? '', rows: area ? '2' : undefined, maxlength: '500' });
    if (area) el.value = row[key] ?? '';
    el.addEventListener('change', () => set(key, el.value));
    return field({ id, label, control: el });
  };
  const sId = nextId('fm'), oId = nextId('fm'), dId = nextId('fm'), stId = nextId('fm');
  const pr = priority(row);
  return h('details', { class: ['fmea-row', `fmea-row--${pr}`], dataset: { row: row.id } },
    h('summary', null,
      h('span', { class: 'fmea-row__rpn mono', title: 'Risk priority number S × O × D' }, String(rpn(row))),
      h('span', { class: 'fmea-row__title' }, h('strong', null, row.item || `Row ${index + 1}`), h('span', { class: 'muted' }, ` — ${row.failureMode || 'failure mode not described'}`)),
      h('span', { class: 'fmea-row__scores mono' }, `S${row.severity} O${row.occurrence} D${row.detection}`),
      badge(pr === 'high' ? 'High priority' : pr === 'medium' ? 'Medium' : 'Low', pr === 'high' ? 'danger' : pr === 'medium' ? 'warning' : 'neutral'),
      row.status === 'closed' ? badge('Closed', 'success') : null,
    ),
    h('div', { class: 'fmea-row__body' },
      h('div', { class: 'requirement-list' },
        text('item', 'Item'), text('function', 'Function'), text('failureMode', 'Failure mode'), text('effect', 'Effect', true), text('cause', 'Cause', true),
        field({ id: sId, label: 'Severity (S)', control: scoreSelect(sId, SEVERITY_SCALE, row.severity, (v) => set('severity', v)) }),
        field({ id: oId, label: 'Occurrence (O)', control: scoreSelect(oId, OCCURRENCE_SCALE, row.occurrence, (v) => set('occurrence', v)) }),
        field({ id: dId, label: 'Detection (D)', control: scoreSelect(dId, DETECTION_SCALE, row.detection, (v) => set('detection', v)) }),
        text('controls', 'Current controls', true), text('actions', 'Recommended actions', true),
        field({ id: stId, label: 'Status', control: selectControl({ id: stId, options: [{ value: 'open', label: 'Open' }, { value: 'closed', label: 'Closed (actions done)' }], value: row.status, onChange: (v) => set('status', v) }) }),
      ),
      row.evidence?.length ? h('p', { class: 'muted' }, `Occurrence raised by the design checks: ${row.evidence.join(', ')}.`) : null,
      h('div', { class: 'toolbar' }, button({ label: 'Delete this row', icon: 'trash', size: 'sm', variant: 'ghost', onClick: () => store.set([...PATH, 'rows'], store.doc.modules.safety.rows.filter((r) => r.id !== row.id), { label: 'Delete FMEA row', coalesce: false }) })),
    ),
  );
}

function matrixCard(rows) {
  const grid = riskMatrix(rows);
  const tone = (s, o) => { const v = (s + 1) * (o + 1); return v >= 15 ? 'high' : v >= 8 ? 'medium' : 'low'; };
  const sevLabels = ['1–2', '3–4', '5–6', '7–8', '9–10'];
  return card({
    title: 'Risk matrix',
    icon: 'shield',
    description: 'Number of failure modes in each severity and occurrence band.',
    body: h('div', { class: 'stack' }, h('table', { class: 'risk-matrix', 'aria-label': 'Risk matrix: rows are severity, columns are occurrence' },
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Severity ↓ / Occurrence →'), ...sevLabels.map((l) => h('th', { scope: 'col' }, l)))),
      h('tbody', null, [4, 3, 2, 1, 0].map((s) => h('tr', null, h('th', { scope: 'row' }, sevLabels[s]), ...[0, 1, 2, 3, 4].map((o) => h('td', { class: `risk risk--${tone(s, o)}` }, grid[s][o] ? String(grid[s][o]) : ''))))),
    )),
  });
}

function fmeaTab(ctx) {
  const { store } = ctx;
  const rows = store.doc.modules.safety.rows;
  const sorted = [...rows].sort((a, b) => rpn(b) - rpn(a));
  const high = rows.filter((r) => priority(r) === 'high' && r.status === 'open').length;
  const head = card({
    title: 'Failure modes and effects analysis (FMEA)',
    icon: 'shield',
    class: 'span-2',
    description: 'What can fail, what happens, and how likely and detectable it is. RPN = severity × occurrence × detection (1–10 each). Fill it from the design, then review every row with your own knowledge.',
    body: h('div', { class: 'stack' },
      h('div', { class: 'stat-grid' },
        h('div', { class: 'stat' }, h('span', { class: 'stat__label' }, 'Failure modes'), h('span', { class: 'stat__value mono' }, String(rows.length))),
        h('div', { class: ['stat', high ? 'stat--danger' : 'stat--accent'] }, h('span', { class: 'stat__label' }, 'Open high-priority modes'), h('span', { class: 'stat__value mono' }, String(high))),
        h('div', { class: 'stat' }, h('span', { class: 'stat__label' }, 'Highest RPN'), h('span', { class: 'stat__value mono' }, rows.length ? String(Math.max(...rows.map(rpn))) : '—')),
        h('div', { class: 'stat' }, h('span', { class: 'stat__label' }, 'Closed'), h('span', { class: 'stat__value mono' }, String(rows.filter((r) => r.status === 'closed').length))),
      ),
      h('div', { class: 'toolbar' },
        button({ label: rows.some((r) => r.generated) ? 'Refresh the rows filled from the design' : 'Fill from the design', icon: 'restore', variant: 'primary', size: 'sm', onClick: () => seedFromDesign(ctx, { replace: true }) }),
        button({ label: 'Add a row', icon: 'plus', size: 'sm', onClick: () => store.set([...PATH, 'rows'], [...rows, { ...emptyRow(), item: 'New item' }], { label: 'Add FMEA row', coalesce: false }) }),
      ),
      rows.length ? h('div', { class: 'fmea-list' }, sorted.map((r) => rowEditor(ctx, r, rows.indexOf(r)))) : h('p', { class: 'muted' }, 'No rows yet. "Fill from the design" adds one failure mode per part, plus motors, propellers, structure and wiring, using your parts list and the design checks.'),
      h('p', { class: 'muted' }, 'High priority: RPN ≥ 200, or severity ≥ 9 with occurrence ≥ 3. Suggested scores are starting points from typical small-UAS experience, not data for your aircraft.'),
    ),
  });
  return [head, matrixCard(rows)];
}

const TABS = [['fmea', 'FMEA and risk', 'shield'], ...ASSURANCE_TABS.map((t) => [t.id, t.label, t.icon])];

export async function mount(container, ctx, route) {
  const { store } = ctx;
  const tab = TABS.some(([id]) => id === route?.params?.tab) ? route.params.tab : 'fmea';
  let out = null;
  const header = () => pageHeader({ title: 'Safety & Reliability', icon: 'shield', subtitle: 'Failure modes, risk, reliability and assurance planning for the design.', badges: [badge('Builds 11 & 14', 'neutral'), badge('Engineering aid', 'info')] });
  const render = () => {
    if (!out || !store.doc) return;
    const content = tab === 'fmea' ? fmeaTab(ctx) : ASSURANCE_TABS.find((t) => t.id === tab).render(ctx);
    // Keep open rows open across re-renders
    const open = new Set([...out.querySelectorAll('details[open]')].map((d) => d.dataset.row));
    out.replaceChildren(...content);
    out.querySelectorAll('details').forEach((d) => { if (open.has(d.dataset.row)) d.open = true; });
  };
  const build = () => {
    if (!store.doc) {
      container.replaceChildren(header(), emptyState({ icon: 'shield', title: 'Open a project first', message: 'The analysis is built from a project’s parts and results.', actions: [button({ label: 'Start from an example', icon: 'copy', variant: 'primary', onClick: () => ctx.actions.newFromExample() })] }));
      return;
    }
    out = h('div', { class: 'page-grid', id: 'safety-panel', role: 'tabpanel', 'aria-labelledby': `safety-tab-${tab}` });
    container.replaceChildren(
      header(),
      h('div', { class: 'notice notice--info', role: 'note' }, icon('info', { size: 18 }), h('p', null, 'An engineering aid for analysis and planning. It does not certify, qualify or approve an aircraft; standards are cited so you can consult them, not reproduced. Civilian and non-weapon uses only.')),
      h('div', { class: 'tabs tabs--page', role: 'tablist', 'aria-label': 'Safety sections' }, TABS.map(([id, label, ic]) => h('a', { class: 'tab', role: 'tab', id: `safety-tab-${id}`, href: `#/safety?tab=${id}`, 'aria-selected': String(id === tab), 'aria-controls': 'safety-panel' }, icon(ic, { size: 15 }), h('span', null, label)))),
      out,
    );
    render();
  };
  const refresh = debounce(render, 100);
  build();
  const offs = [store.on('change', () => (store.doc ? refresh() : build())), store.on('load', () => build())];
  return () => offs.forEach((off) => off());
}
