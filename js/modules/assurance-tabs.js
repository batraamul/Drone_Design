/**
 * Assurance tabs of the Safety & Reliability page (Build 14): qualification planning,
 * reliability and FMECA, requirements traceability, design baselines and research checklists.
 * Data: modules.assurance (schema 14). Models: js/engineering/assurance.js (docs §30–31).
 * Planning aids only: nothing here qualifies or certifies an aircraft.
 */
import { h } from '../utils/dom.js';
import { icon } from '../ui/icons.js';
import { badge, button, card, field, nextId, selectControl } from '../ui/components.js';
import { downloadText } from '../utils/file.js';
import { ENVIRONMENTS } from '../engineering/safety.js';
import { compareDesigns, evaluateDesign } from '../engineering/evaluate.js';
import { migrateProject, sanitizeProject } from '../project-schema.js';
import {
  APPLICATION_PROFILES, CHECKLISTS, CHECK_STATUSES, EXCLUDED_METHODS, STANDARD_ORDER, faultTreeText, PROFILE_FIELDS, PROFILE_FLAGS, ROLES, STANDARDS, TEST_STATUSES, TRACE_STATUS, VERIFICATION_METHODS,
  matrixCsv, partsDiff, qualificationMatrix, reliabilitySummary, requirementsDiff, severityCategory, traceability,
} from '../engineering/assurance.js';

const PATH = ['modules', 'assurance'];
const A = (ctx) => ctx.store.doc.modules.assurance;
const cache = { doc: null, ev: null };
/** Full design evaluation (the same chain as reports), cached per document state. */
function evaluation(ctx) {
  if (cache.doc !== ctx.store.doc) { cache.doc = ctx.store.doc; cache.ev = evaluateDesign(ctx.store.doc); }
  return cache.ev;
}
const set = (ctx, key, value, label) => ctx.store.set([...PATH, key], value, { label, coalesce: false });

function stat(label, value, tone) {
  return h('div', { class: ['stat', tone ? `stat--${tone}` : null] }, h('span', { class: 'stat__label' }, label), h('span', { class: 'stat__value mono' }, String(value)));
}
function sourceLink(src) {
  return h('a', { href: src.url, target: '_blank', rel: 'noopener noreferrer' }, src.title);
}
function select(options, value, onChange, ariaLabel) {
  return selectControl({ id: nextId('as'), options, value, onChange, ariaLabel });
}

// ---------------------------------------------------------------------------------------------
// Qualification planning

function profileCard(ctx) {
  const p = A(ctx).profile;
  const setProfile = (k, v) => set(ctx, 'profile', { ...A(ctx).profile, [k]: v }, 'Edit operating environment');
  const nums = PROFILE_FIELDS.map((f) => {
    const id = nextId('as');
    const el = h('input', { id, class: 'input', type: 'number', step: '1', min: String(f.min), max: String(f.max), value: String(p[f.key]) });
    el.addEventListener('change', () => { const v = Number(el.value); if (Number.isFinite(v)) setProfile(f.key, Math.min(f.max, Math.max(f.min, v))); });
    return field({ id, label: `${f.label} (${f.unit})`, control: el });
  });
  const flags = PROFILE_FLAGS.map((f) => {
    const id = nextId('as');
    const box = h('input', { id, type: 'checkbox', class: 'switch', checked: Boolean(p[f.key]) });
    box.addEventListener('change', () => setProfile(f.key, box.checked));
    return h('div', { class: 'field' }, h('label', { class: 'switch-row', for: id }, box, h('span', null, f.label)));
  });
  return card({
    title: 'Operating environment', icon: 'sun', class: 'span-2',
    description: 'Where and how the aircraft will be used. The test matrix follows from these answers and the design (altitude, sounding mission, radios).',
    body: h('div', { class: 'stack' }, h('div', { class: 'requirement-list' }, ...nums), h('div', { class: 'profile-flags' }, ...flags)),
  });
}

function applicationCard(ctx) {
  const apply = (ap) => {
    ctx.store.set([...PATH, 'profile'], { ...ap.profile }, { label: `Apply profile: ${ap.label}`, coalesce: false });
    ctx.store.set(['requirements', 'operatingAltitude', 'value'], ap.altitude, { label: `Operating altitude for ${ap.label}`, coalesce: false });
    ctx.notify({ level: 'success', title: `Profile applied: ${ap.label}`, message: `Operating environment set and the operating altitude changed to ${ap.altitude} m; every result has been recomputed. Undo with Ctrl+Z.` });
  };
  return card({
    title: 'Application profiles (non-weapon)', icon: 'roadmap', class: 'span-2',
    description: 'Apply a typical operating case: it sets the environment above and the design’s operating altitude, so power, endurance and the test matrix are all re-sized.',
    body: h('div', { class: 'profile-grid' }, APPLICATION_PROFILES.map((ap) => h('div', { class: 'profile-option' },
      h('p', null, h('strong', null, ap.label)), h('p', { class: 'muted' }, `${ap.detail} ${ap.altitude} m, ${ap.profile.minTemp} to ${ap.profile.maxTemp} °C.`),
      button({ label: 'Apply', size: 'sm', ariaLabel: `Apply profile: ${ap.label}`, onClick: () => apply(ap) }),
    ))),
  });
}

function matrixCard(ctx) {
  const m = qualificationMatrix(ctx.store.doc, A(ctx));
  const setTest = (id, patch) => { const tests = { ...A(ctx).tests }; tests[id] = { status: m.rows.find((r) => r.id === id).status, note: '', ...tests[id], ...patch }; set(ctx, 'tests', tests, 'Edit qualification test'); };
  const groups = STANDARD_ORDER.map((k) => STANDARDS[k]).map((std) => {
    const rows = m.rows.filter((r) => r.std === std.id);
    return h('section', { class: 'stack', dataset: { standard: std.id } },
      h('h3', { class: 'card__subtitle' }, `${std.name} — ${std.title}`),
      h('p', { class: 'muted' }, `${std.revision}. ${std.note} `, sourceLink(std.source)),
      h('div', { class: 'table-scroll' }, h('table', { class: 'table table--compact qual-table' },
        h('thead', null, h('tr', null, ...['Reference', 'Test', 'Applies?', 'Why', 'Status', 'Note'].map((c) => h('th', { scope: 'col' }, c)))),
        h('tbody', null, rows.map((r) => {
          const note = h('input', { class: 'input input--sm', value: r.note, maxlength: '300', 'aria-label': `Note for ${r.ref}` });
          note.addEventListener('change', () => setTest(r.id, { note: note.value }));
          return h('tr', { dataset: { test: r.id } },
            h('th', { scope: 'row', class: 'mono' }, r.ref),
            h('td', null, h('strong', null, r.title), h('br'), h('span', { class: 'muted' }, r.purpose)),
            h('td', null, badge(r.applicable === 'yes' ? 'Yes' : r.applicable === 'consider' ? 'Consider' : 'No', r.applicable === 'yes' ? 'info' : r.applicable === 'consider' ? 'warning' : 'neutral')),
            h('td', null, r.reason),
            h('td', null, select(TEST_STATUSES, r.status, (v) => setTest(r.id, { status: v }), `Status of ${r.ref}`)),
            h('td', null, note),
          );
        })),
      )),
    );
  });
  return card({
    title: 'Qualification test matrix', icon: 'check', class: 'span-2',
    description: 'Environmental, electromagnetic and airborne-equipment tests to plan for this design. "Consider" means the standard or the procurement decides; record the decision in the note.',
    body: h('div', { class: 'stack' },
      h('div', { class: 'stat-grid' }, stat('Applicable', m.summary.yes, 'accent'), stat('To consider', m.summary.consider), stat('Not applicable', m.summary.no), stat('Passed', m.summary.passed, m.summary.failed ? 'danger' : null)),
      h('div', { class: 'toolbar' }, button({ label: 'Download test plan (CSV)', icon: 'download', size: 'sm', onClick: () => downloadText(`${ctx.store.doc.name.replace(/[^\w-]+/g, '_')}-test-plan.csv`, matrixCsv(m), 'text/csv') })),
      ...groups,
      h('p', { class: 'muted' }, `Not offered (weapon-related): ${EXCLUDED_METHODS.join('; ')}. Revisions were checked on 2 December 2026; always confirm the revision required by your contract or authority.`),
    ),
  });
}

// ---------------------------------------------------------------------------------------------
// Reliability and FMECA

function flightHours(ctx, ev) {
  const set = A(ctx).reliability.hours;
  if (set) return { hours: set, from: 'set by you' };
  const ms = ev?.metrics.find((x) => x.id === 'ms-time')?.value;
  if (ms) return { hours: ms / 3600, from: 'mission plan' };
  const pe = ev?.metrics.find((x) => x.id === 'pr-endurance')?.value;
  if (pe) return { hours: pe / 3600, from: 'predicted endurance' };
  return { hours: 0.5, from: 'default' };
}

function reliabilityTab(ctx) {
  const { store } = ctx;
  const rows = store.doc.modules.safety.rows;
  const ev = evaluation(ctx);
  const rotors = (ctx.engineering.geometry()?.rotors ?? []).filter((r) => r.axis === 'z' && r.role !== 'cruise').length;
  const fh = flightHours(ctx, ev);
  const rel = A(ctx).reliability;
  const r = reliabilitySummary({ rows, hours: fh.hours, environment: store.doc.modules.safety.environment, rotors, target: rel.target });
  const envId = nextId('as'), hId = nextId('as'), tId = nextId('as');
  const hoursInput = h('input', { id: hId, class: 'input', type: 'number', min: '0.01', max: '100', step: '0.05', value: rel.hours ?? '', placeholder: fh.hours.toFixed(2) });
  hoursInput.addEventListener('change', () => { const v = Number(hoursInput.value); set(ctx, 'reliability', { ...A(ctx).reliability, hours: hoursInput.value === '' || !(v > 0) ? null : Math.min(100, v) }, 'Set flight time'); });
  const targets = [1e-2, 1e-3, 1e-4, 1e-5].map((v) => ({ value: String(v), label: `1 in ${(1 / v).toLocaleString('en')} flights` }));
  const settings = card({
    title: 'Reliability settings', icon: 'sliders',
    description: 'Part failure rates come from the FMEA rows (illustrative values unless you replace them with data).',
    body: h('div', { class: 'stack' },
      field({ id: envId, label: 'Use environment (failure-rate factor)', control: selectControl({ id: envId, options: ENVIRONMENTS.map((e) => ({ value: e.id, label: `${e.label} — ×${e.factor}` })), value: store.doc.modules.safety.environment, onChange: (v) => store.set(['modules', 'safety', 'environment'], v, { label: 'Set use environment', coalesce: false }) }) }),
      field({ id: hId, label: 'Flight time (h)', hint: `Empty: ${fh.hours.toFixed(2)} h from the ${fh.from}.`, control: hoursInput }),
      field({ id: tId, label: 'Acceptable probability of losing the aircraft', control: selectControl({ id: tId, options: targets, value: String(rel.target), onChange: (v) => set(ctx, 'reliability', { ...A(ctx).reliability, target: Number(v) }, 'Set reliability target') }) }),
    ),
  });
  if (!r) {
    return [settings, card({ title: 'Reliability and FMECA', icon: 'shield', description: 'Needs failure modes.', body: h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'Fill the FMEA first: the reliability prediction and criticality analysis use its rows and failure rates.'), h('div', { class: 'toolbar' }, h('a', { class: 'btn btn--primary btn--sm', href: '#/safety?tab=fmea' }, 'Go to the FMEA'))) })];
  }
  const sci = (v) => (v >= 0.01 ? v.toFixed(4) : v.toExponential(2));
  const summary = card({
    title: 'Reliability prediction', icon: 'shield', class: 'span-2',
    description: `Series model of all parts${r.groupNote ? `, with ${r.groupNote} (one motor may fail)` : ''}, constant failure rates × environment factor ${r.environment.factor}.`,
    body: h('div', { class: 'stack' },
      h('div', { class: 'stat-grid' },
        stat('Mission reliability', sci(r.reliability), 'accent'),
        stat('MTBF (h)', Number.isFinite(r.mtbf) ? Math.round(r.mtbf).toLocaleString('en') : '—'),
        stat('Failures per 10⁶ flights', Math.round(r.perMillionFlights).toLocaleString('en')),
        stat('Loss of aircraft per flight', sci(r.lossPerFlight), r.meetsTarget === false ? 'danger' : 'accent'),
      ),
      h('p', { class: r.meetsTarget === false ? 'field__error' : 'muted' }, r.meetsTarget === false
        ? `Above the target of 1 in ${(1 / r.target).toLocaleString('en')} flights. Reduce the category I modes below (redundancy, derating, better parts or inspection).`
        : `Within the target of 1 in ${(1 / r.target).toLocaleString('en')} flights, for the failure rates entered.`),
      h('div', { class: 'toolbar' }, button({ label: 'Download fault tree (text)', icon: 'download', size: 'sm', onClick: () => downloadText(`${ctx.store.doc.name.replace(/[^\w-]+/g, '_')}-fault-tree.txt`, faultTreeText(r, { name: ctx.store.doc.name, hours: fh.hours }), 'text/plain') })),
      h('p', { class: 'muted' }, 'Loss of aircraft counts category I modes only and treats them as independent; with six or more lift rotors, catastrophic motor modes count only when two or more motors fail. Failure rates in the FMEA are illustrative starting points, not data for your parts: replace them with supplier or field data before relying on these numbers.'),
    ),
  });
  const cats = card({
    title: 'Criticality by severity category', icon: 'layers',
    description: 'Severity categories after MIL-STD-1629A (I catastrophic … IV minor); modal criticality = β × α × λ × t, in failures per 10⁶ flights.',
    body: h('div', { class: 'table-scroll' }, h('table', { class: 'table table--compact' },
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Category'), h('th', { scope: 'col' }, 'Modes'), h('th', { scope: 'col' }, 'Criticality'))),
      h('tbody', null, r.byCategory.map((c) => h('tr', null, h('th', { scope: 'row' }, severityCategory({ I: 10, II: 8, III: 5, IV: 1 }[c.id]).label), h('td', { class: 'mono num' }, String(c.modes)), h('td', { class: 'mono num' }, c.cm.toFixed(1))))),
    )),
  });
  const top = card({
    title: 'Most critical failure modes', icon: 'warning', class: 'span-2',
    body: h('div', { class: 'table-scroll' }, h('table', { class: 'table table--compact fmeca-table' },
      h('thead', null, h('tr', null, ...['Item', 'Failure mode', 'Category', 'Criticality (per 10⁶ flights)'].map((c) => h('th', { scope: 'col' }, c)))),
      h('tbody', null, r.modes.slice(0, 10).map((md) => h('tr', null, h('th', { scope: 'row' }, md.item), h('td', null, md.mode), h('td', null, severityCategory(md.severity).id), h('td', { class: 'mono num' }, md.cm.toFixed(2))))),
    )),
  });
  return [settings, cats, summary, top];
}

// ---------------------------------------------------------------------------------------------
// Traceability

function traceTab(ctx) {
  const ev = evaluation(ctx);
  const runs = ctx.store.doc.modules.twin?.runs?.length ?? 0;
  const t = traceability(ctx.store.doc, ev, A(ctx), runs);
  const setV = (key, patch) => { const v = { ...A(ctx).verification }; const row = t.rows.find((r) => r.key === key); v[key] = { method: row.method, note: row.note, verified: row.verified, ...v[key], ...patch }; set(ctx, 'verification', v, 'Edit verification'); };
  const fmt = (r, v) => (v === null || v === undefined ? '—' : `${(v * r.scale).toLocaleString('en', { maximumFractionDigits: 2 })} ${r.unit}`);
  return [card({
    title: 'Requirements traceability', icon: 'antenna', class: 'span-2',
    description: 'Each requirement, the design value that answers it, how it will be verified and where it stands. "Met by analysis" is a prediction; mark a requirement verified only when the evidence (test, inspection or demonstration) exists.',
    body: h('div', { class: 'stack' },
      h('div', { class: 'stat-grid' },
        stat('Met or verified', (t.counts.met ?? 0) + (t.counts.verified ?? 0), 'accent'),
        stat('Not met', t.counts['not-met'] ?? 0, t.counts['not-met'] ? 'danger' : null),
        stat('Open', (t.counts.open ?? 0) + (t.counts['no-data'] ?? 0) + (t.counts.evidence ?? 0)),
        stat('Design-check errors', t.designErrors, t.designErrors ? 'danger' : null),
      ),
      h('div', { class: 'table-scroll' }, h('table', { class: 'table table--compact trace-table' },
        h('thead', null, h('tr', null, ...['Requirement', 'Target', 'Design value', 'Verification method', 'Evidence / note', 'Verified', 'Status'].map((c) => h('th', { scope: 'col' }, c)))),
        h('tbody', null, t.rows.map((r) => {
          const note = h('input', { class: 'input input--sm', value: r.note, maxlength: '300', 'aria-label': `Evidence for ${r.label}` });
          note.addEventListener('change', () => setV(r.key, { note: note.value }));
          const box = h('input', { type: 'checkbox', checked: r.verified, 'aria-label': `${r.label} verified`, disabled: r.target === null });
          box.addEventListener('change', () => setV(r.key, { verified: box.checked }));
          const st = TRACE_STATUS[r.status];
          return h('tr', { dataset: { req: r.key } },
            h('th', { scope: 'row' }, r.label),
            h('td', { class: 'mono num' }, r.target === null ? '—' : `${r.relation} ${fmt(r, r.target)}`.trim()),
            h('td', { class: 'mono num' }, r.value === null ? '—' : `${r.valuePrefix}${fmt(r, r.value)}`),
            h('td', null, select(VERIFICATION_METHODS, r.method, (v) => setV(r.key, { method: v }), `Verification method for ${r.label}`)),
            h('td', null, note),
            h('td', null, box),
            h('td', null, badge(r.status === 'evidence' ? `${st.label} (${runs} run${runs === 1 ? '' : 's'})` : st.label, st.tone)),
          );
        })),
      )),
      h('p', { class: 'muted' }, 'Targets are set on the Requirements page; design values come from the same models as the Design Summary. Every design-check error is also an open derived requirement.'),
      h('div', { class: 'toolbar' }, h('a', { class: 'btn btn--sm', href: `#/projects/${ctx.store.doc.id}?tab=requirements` }, icon('sliders', { size: 15 }), h('span', null, 'Edit requirements'))),
    ),
  })];
}

// ---------------------------------------------------------------------------------------------
// Baselines

const baselineState = { compare: null };

function baselinesTab(ctx) {
  const holder = h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'Loading saved versions…'));
  const out = card({ title: 'Design baselines', icon: 'history', class: 'span-2', description: 'A baseline is a saved version you have agreed to build or test against. Compare the current design with a baseline to see every change since then.', body: holder });
  const fill = async () => {
    let versions = [];
    try { versions = await ctx.projects.listVersions(); } catch { /* storage unavailable */ }
    const baselines = A(ctx).baselines;
    const isBase = (v) => baselines.some((b) => b.versionId === v.id);
    const mark = (v) => set(ctx, 'baselines', [...baselines, { versionId: v.id, number: v.number, label: v.label || `Version ${v.number}`, at: new Date().toISOString() }], 'Mark baseline');
    const unmark = (v) => set(ctx, 'baselines', baselines.filter((b) => b.versionId !== v.id), 'Remove baseline');
    const list = versions.length
      ? h('div', { class: 'table-scroll' }, h('table', { class: 'table table--compact' },
        h('thead', null, h('tr', null, ...['Version', 'Label', 'Saved', 'Baseline'].map((c) => h('th', { scope: 'col' }, c)))),
        h('tbody', null, versions.map((v) => h('tr', null, h('th', { scope: 'row', class: 'mono' }, String(v.number)), h('td', null, v.label || '—'), h('td', null, v.createdAt ? new Date(v.createdAt).toLocaleString() : '—'),
          h('td', null, isBase(v) ? h('span', { class: 'toolbar' }, badge('Baseline', 'success'), button({ label: 'Remove', size: 'sm', variant: 'ghost', onClick: () => unmark(v) })) : button({ label: 'Mark as baseline', size: 'sm', onClick: () => mark(v) }))))),
      ))
      : h('p', { class: 'muted' }, 'No saved versions yet. Save a version from the project bar (or Projects page), then mark it as a baseline here.');
    const parts = [list];
    if (baselines.length) {
      if (!baselines.some((b) => b.versionId === baselineState.compare)) baselineState.compare = baselines[baselines.length - 1].versionId;
      const id = nextId('as');
      parts.push(field({ id, label: 'Compare the current design with', control: selectControl({ id, options: baselines.map((b) => ({ value: b.versionId, label: `Baseline: version ${b.number ?? '?'} — ${b.label}` })), value: baselineState.compare, onChange: (v) => { baselineState.compare = v; fill(); } }) }));
      try {
        const snap = await ctx.projects.getVersion(baselineState.compare);
        const base = sanitizeProject(migrateProject(snap.snapshot).doc).doc;
        const cur = ctx.store.doc;
        const c = compareDesigns(base, cur);
        const pd = partsDiff(base.modules.components?.items, cur.modules.components?.items);
        const rd = requirementsDiff(base, cur);
        const changedMetrics = c.rows.filter((r) => r.a !== r.b);
        const num = (v) => (v === null ? '—' : Math.abs(v) >= 100 ? v.toFixed(0) : v.toPrecision(3));
        parts.push(
          h('div', { class: 'stat-grid' }, stat('Parts added', pd.added.length), stat('Parts removed', pd.removed.length), stat('Parts changed', pd.changed.length), stat('Requirements changed', rd.length)),
          h('h3', { class: 'card__subtitle' }, 'Results that changed (SI units)'),
          changedMetrics.length ? h('div', { class: 'table-scroll' }, h('table', { class: 'table table--compact' },
            h('thead', null, h('tr', null, ...['Result', 'Baseline', 'Current'].map((x) => h('th', { scope: 'col' }, x)))),
            h('tbody', null, changedMetrics.map((r) => h('tr', null, h('th', { scope: 'row' }, r.label), h('td', { class: 'mono num' }, num(r.a)), h('td', { class: 'mono num' }, num(r.b))))),
          )) : h('p', { class: 'muted' }, 'No result has changed since the baseline.'),
          pd.added.length + pd.removed.length + pd.changed.length ? h('ul', { class: 'plain-list' },
            ...pd.added.map((p) => h('li', null, badge('Added', 'info'), ` ${p.name}`)),
            ...pd.removed.map((p) => h('li', null, badge('Removed', 'warning'), ` ${p.name}`)),
            ...pd.changed.map((p) => h('li', null, badge('Changed', 'neutral'), ` ${p.name}`))) : h('p', { class: 'muted' }, 'Parts list unchanged.'),
          rd.length ? h('p', null, `Requirements changed: ${rd.map((r) => r.label).join(', ')}.`) : null,
        );
      } catch (e) {
        parts.push(h('p', { class: 'field__error' }, `Could not open that baseline: ${e.message}`));
      }
    }
    holder.replaceChildren(...parts);
  };
  fill();
  return [out];
}

// ---------------------------------------------------------------------------------------------
// Research checklists and scope

function checklistsTab(ctx) {
  const state = A(ctx).checklists;
  const lists = CHECKLISTS.map((cl) => {
    const done = cl.items.filter((i) => state[i.id] === 'done').length;
    return card({
      title: cl.title, icon: cl.id === 'link' ? 'antenna' : 'route', class: 'span-2',
      description: `${done} of ${cl.items.length} done. Research and design checklist; each item names its source.`,
      body: h('ul', { class: 'checklist' }, cl.items.map((it) => h('li', { class: 'checklist__item', dataset: { item: it.id } },
        select(CHECK_STATUSES, state[it.id] ?? 'todo', (v) => set(ctx, 'checklists', { ...A(ctx).checklists, [it.id]: v }, 'Update checklist'), `Status: ${it.text.slice(0, 40)}`),
        h('div', null, h('p', null, it.text), h('p', { class: 'muted' }, 'Source: ', it.source ? sourceLink(it.source) : h('a', { href: it.internal }, 'in this application'))),
      ))),
    });
  });
  const roles = card({
    title: 'Roles and scope', icon: 'info', class: 'span-2',
    description: 'Non-weapon defence and public-service roles the application supports.',
    body: h('div', { class: 'stack' },
      h('ul', { class: 'plain-list' }, ROLES.supported.map((r) => h('li', null, h('strong', null, r.role), h('span', { class: 'muted' }, ` — ${r.where}`)))),
      h('div', { class: 'notice notice--warning', role: 'note' }, icon('warning', { size: 18 }), h('p', null, ROLES.excluded)),
    ),
  });
  return [...lists, roles];
}

export const ASSURANCE_TABS = [
  { id: 'qualification', label: 'Qualification', icon: 'check', render: (ctx) => [applicationCard(ctx), profileCard(ctx), matrixCard(ctx)] },
  { id: 'reliability', label: 'Reliability & FMECA', icon: 'sliders', render: reliabilityTab },
  { id: 'traceability', label: 'Traceability', icon: 'antenna', render: traceTab },
  { id: 'baselines', label: 'Baselines', icon: 'history', render: baselinesTab },
  { id: 'checklists', label: 'Research checklists', icon: 'book', render: checklistsTab },
];
