/**
 * Engineering report (Build 11): a self-contained, printable HTML document and a Markdown
 * version of the same content. Every value carries its equation, inputs, provenance and
 * assumptions; the report is stamped with the application version, build, schema version,
 * project revision and generation time. No scripts or external resources are embedded, so
 * the file can be archived and opened anywhere. See docs/engineering-models.md §28.
 */
import { convert, isKnownUnit } from './units.js';
import { rpn, priority } from './safety.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const mdEsc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

export function formatNumberPlain(v, digits = 4) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e6 || a < 1e-3) return v.toExponential(digits - 1);
  return String(Number(v.toPrecision(digits)));
}
export function formatValue(value, unit, displayUnit = unit, digits = 4) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (displayUnit === '%' && unit === '1') return `${formatNumberPlain(value * 100, digits)} %`;
  let v = value;
  let u = displayUnit ?? unit;
  try {
    if (unit && u && unit !== u && isKnownUnit(unit) && isKnownUnit(u)) v = convert(value, unit, u);
    else u = unit;
  } catch { u = unit; }
  return u && u !== '1' ? `${formatNumberPlain(v, digits)} ${u}` : formatNumberPlain(v, digits);
}

const PROVENANCE = { 'user-input': 'Your input', analytical: 'Calculated', 'conceptual-estimate': 'Concept estimate', simulation: 'Simulation', measured: 'Measured', illustrative: 'Illustrative', datasheet: 'Datasheet' };

export const LIMITATIONS = Object.freeze([
  'Conceptual-design models for education and research. They are not certified engineering tools, and no result here establishes airworthiness or permission to fly.',
  'Illustrative catalogue values are typical figures, not manufacturer data. Replace them with datasheet values before relying on any result.',
  'Simulation results (flight dynamics, digital twin, AI laboratory) come from simplified, documented models with seeded random data. They are not a substitute for software-in-the-loop testing, ground tests or flight tests.',
  'Regulatory notes are reminders, not legal advice. Check the current rules of the country of operation (in India, the Drone Rules 2021 and Digital Sky).',
]);

/**
 * @param {{ doc, evaluation, review, safety, sensitivity, twinRuns, stamp:{ appVersion, build, buildName, schemaVersion, generatedAt } }} input
 *  evaluation: evaluateDesign(doc); review: { checks: [...] } (optional, defaults to evaluation.checks)
 */
export function buildReport({ doc, evaluation, review = null, safety = null, sensitivity = null, twinRuns = [], stamp }) {
  const checks = review?.checks ?? evaluation.checks;
  const order = { error: 0, warning: 1, info: 2 };
  const sortedChecks = [...checks].sort((a, b) => (order[a.severity] ?? 3) - (order[b.severity] ?? 3));
  const sections = [];
  const parts = evaluation.parts;
  const partTitles = [['requirements', 'Requirements and air properties'], ['geometry', 'Geometry'], ['electrical', 'Electrical architecture'], ['propulsion', 'Propulsion and energy'], ['massProperties', 'Mass and balance'], ['aerodynamics', 'Aerodynamics'], ['structures', 'Structures'], ['payload', 'Payload'], ['mission', 'Mission'], ['link', 'Radio link']];
  const req = Object.entries(doc.requirements ?? {}).filter(([, r]) => r && typeof r === 'object' && 'value' in r);

  // ---------- HTML
  const h = [];
  h.push(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(doc.name)} — engineering report</title><meta name="generator" content="AEROLAB X ${esc(stamp.appVersion)}"><style>
body{font:14px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#111;max-width:1000px;margin:24px auto;padding:0 20px}
h1{font-size:24px;margin:0 0 4px}h2{font-size:18px;border-bottom:2px solid #0e7490;padding-bottom:4px;margin-top:32px}h3{font-size:15px;margin:20px 0 6px}
table{border-collapse:collapse;width:100%;margin:8px 0 16px;font-size:13px}th,td{border:1px solid #ccc;padding:4px 6px;text-align:left;vertical-align:top}th{background:#f1f5f9}
.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}.mono{font-family:ui-monospace,Consolas,monospace}.muted{color:#555}
.sev-error{color:#b91c1c;font-weight:700}.sev-warning{color:#b45309;font-weight:700}.sev-info{color:#0e7490}
.stamp{background:#f8fafc;border:1px solid #cbd5e1;padding:8px 12px;font-size:12px}.prio-high{background:#fee2e2}.prio-medium{background:#fef3c7}
@media print{body{margin:0;max-width:none}h2{break-after:avoid}table{break-inside:auto}tr{break-inside:avoid}}
</style></head><body>`);
  h.push(`<header><h1>${esc(doc.name)}</h1><p class="muted">Engineering report — conceptual design${doc.description ? ` · ${esc(doc.description)}` : ''}</p>`);
  h.push(`<table class="stamp" aria-label="Version stamp"><tr><th>Generated</th><td>${esc(stamp.generatedAt)}</td><th>Application</th><td>AEROLAB X ${esc(stamp.appVersion)} (Build ${esc(stamp.build)}${stamp.buildName ? ` — ${esc(stamp.buildName)}` : ''})</td></tr><tr><th>Project</th><td class="mono">${esc(doc.id)}</td><th>Revision / schema</th><td>revision ${esc(doc.revision)} · schema v${esc(stamp.schemaVersion)} · last change ${esc(doc.updatedAt)}</td></tr></table></header>`);
  // Summary
  h.push('<h2>1. Summary</h2>');
  h.push(`<p>Design checks: <span class="sev-error">${evaluation.counts.error ?? 0} errors</span>, <span class="sev-warning">${evaluation.counts.warning ?? 0} warnings</span>, ${evaluation.counts.info ?? 0} notes.</p>`);
  h.push('<table><thead><tr><th>Key result</th><th class="num">Value</th></tr></thead><tbody>');
  for (const m of evaluation.metrics.filter((x) => x.value !== null)) h.push(`<tr><td>${esc(m.label)}</td><td class="num">${esc(formatValue(m.value, m.unit, m.displayUnit))}</td></tr>`);
  h.push('</tbody></table>');
  // Requirements
  h.push('<h2>2. Requirements</h2><table><thead><tr><th>Requirement</th><th class="num">Value</th><th>Provenance</th></tr></thead><tbody>');
  for (const [k, r] of req) h.push(`<tr><td>${esc(k)}</td><td class="num">${esc(formatValue(r.value, r.unit ?? null))}</td><td>${esc(PROVENANCE[r.provenance] ?? r.provenance ?? 'Your input')}</td></tr>`);
  h.push('</tbody></table>');
  // Checks
  h.push('<h2>3. Design checks</h2>');
  if (!sortedChecks.length) h.push('<p>No checks were raised.</p>');
  else {
    h.push('<table><thead><tr><th>Id</th><th>Severity</th><th>Finding</th><th>Basis</th></tr></thead><tbody>');
    for (const c of sortedChecks) h.push(`<tr><td class="mono">${esc(c.id)}</td><td class="sev-${esc(c.severity)}">${esc(c.severity)}</td><td><strong>${esc(c.title)}</strong><br>${esc(c.message)}</td><td class="mono">${esc(c.equation ?? '')}</td></tr>`);
    h.push('</tbody></table>');
  }
  // Calculations
  h.push('<h2>4. Calculations</h2><p class="muted">Every value lists its equation, inputs and provenance. Assumptions are given where the model makes them.</p>');
  let n = 0;
  for (const [key, title] of partTitles) {
    const p = parts[key];
    if (!p?.derived?.length) continue;
    n++;
    h.push(`<h3>4.${n} ${esc(title)}</h3><table><thead><tr><th>Quantity</th><th class="num">Value</th><th>Equation and inputs</th><th>Provenance</th></tr></thead><tbody>`);
    for (const d of p.derived) {
      const inputs = (d.inputs ?? []).map((i) => `${esc(i.symbol)} = ${esc(formatValue(i.value, i.unit, i.displayUnit))}`).join('; ');
      const assumptions = (d.assumptions ?? []).length ? `<br><span class="muted">Assumes: ${d.assumptions.map(esc).join(' ')}</span>` : '';
      h.push(`<tr><td>${esc(d.label)}${d.symbol ? ` (<span class="mono">${esc(d.symbol)}</span>)` : ''}</td><td class="num">${esc(formatValue(d.value, d.unit, d.displayUnit))}</td><td class="mono">${esc(d.equation ?? '')}${inputs ? `<br>${inputs}` : ''}${assumptions}${d.note ? `<br><span class="muted">${esc(d.note)}</span>` : ''}</td><td>${esc(PROVENANCE[d.provenance] ?? d.provenance ?? '')}</td></tr>`);
    }
    h.push('</tbody></table>');
  }
  // Sensitivity
  if (sensitivity?.rows?.length) {
    const m = evaluation.metrics.find((x) => x.id === sensitivity.metricId);
    h.push(`<h2>5. Sensitivity of ${esc(m?.label ?? sensitivity.metricId)}</h2><p>Baseline ${esc(formatValue(sensitivity.base, m?.unit, m?.displayUnit))}; each input changed by ±${(sensitivity.delta * 100).toFixed(0)} % (or the stated step) one at a time.</p><table><thead><tr><th>Input</th><th class="num">Low</th><th class="num">High</th><th class="num">Elasticity</th></tr></thead><tbody>`);
    for (const r of sensitivity.rows) h.push(`<tr><td>${esc(r.label)}</td><td class="num">${esc(formatValue(r.low, m?.unit, m?.displayUnit))}</td><td class="num">${esc(formatValue(r.high, m?.unit, m?.displayUnit))}</td><td class="num">${r.elasticity === null ? '—' : esc(formatNumberPlain(r.elasticity, 3))}</td></tr>`);
    h.push('</tbody></table>');
  }
  // FMEA
  const rows = safety?.rows ?? [];
  h.push(`<h2>6. Failure modes and effects (FMEA)</h2>`);
  if (!rows.length) h.push('<p>No FMEA rows yet (Safety & Reliability).</p>');
  else {
    h.push('<table><thead><tr><th>Item</th><th>Failure mode</th><th>Effect</th><th>Cause</th><th class="num">S</th><th class="num">O</th><th class="num">D</th><th class="num">RPN</th><th>Controls and actions</th><th>Status</th></tr></thead><tbody>');
    for (const r of [...rows].sort((a, b) => rpn(b) - rpn(a))) h.push(`<tr class="prio-${priority(r)}"><td>${esc(r.item)}${r.quantity > 1 ? ` ×${r.quantity}` : ''}</td><td>${esc(r.failureMode)}</td><td>${esc(r.effect)}</td><td>${esc(r.cause)}</td><td class="num">${r.severity}</td><td class="num">${r.occurrence}</td><td class="num">${r.detection}</td><td class="num">${rpn(r)}</td><td>${esc(r.controls)}${r.actions ? `<br><strong>Action:</strong> ${esc(r.actions)}` : ''}</td><td>${esc(r.status)}</td></tr>`);
    h.push('</tbody></table>');
  }
  // Twin runs
  if (twinRuns?.length) {
    h.push('<h2>7. Saved digital-twin runs (simulated)</h2><table><thead><tr><th>Saved</th><th>App</th><th class="num">Seed</th><th>Outcome</th><th class="num">Time</th><th class="num">Energy</th><th class="num">Photos</th></tr></thead><tbody>');
    for (const r of twinRuns) h.push(`<tr><td>${esc(r.at)}</td><td>${esc(r.appVersion)}</td><td class="num">${esc(r.seed)}</td><td>${esc(r.outcome)}${r.reason ? ` (${esc(r.reason)})` : ''}</td><td class="num">${esc(formatValue(r.duration, 's', 'min'))}</td><td class="num">${esc(formatValue(r.energyUsed, 'J', 'Wh'))}</td><td class="num">${esc(r.photos)}</td></tr>`);
    h.push('</tbody></table>');
  }
  h.push('<h2>8. Limitations and data provenance</h2><ul>');
  for (const l of LIMITATIONS) h.push(`<li>${esc(l)}</li>`);
  h.push('</ul><p class="muted">Provenance labels: ' + Object.values(PROVENANCE).map(esc).join(' · ') + '. Model documentation: docs/engineering-models.md in the AEROLAB X repository (Apache-2.0).</p>');
  h.push('</body></html>');

  // ---------- Markdown
  const md = [];
  md.push(`# ${doc.name} — engineering report`, '', `Generated ${stamp.generatedAt} by AEROLAB X ${stamp.appVersion} (Build ${stamp.build}); project ${doc.id}, revision ${doc.revision}, schema v${stamp.schemaVersion}.`, '');
  md.push('## 1. Summary', '', `Checks: ${evaluation.counts.error ?? 0} errors, ${evaluation.counts.warning ?? 0} warnings, ${evaluation.counts.info ?? 0} notes.`, '', '| Key result | Value |', '|---|---:|');
  for (const m of evaluation.metrics.filter((x) => x.value !== null)) md.push(`| ${mdEsc(m.label)} | ${mdEsc(formatValue(m.value, m.unit, m.displayUnit))} |`);
  md.push('', '## 2. Design checks', '');
  if (!sortedChecks.length) md.push('No checks were raised.');
  for (const c of sortedChecks) md.push(`- **${c.id}** (${c.severity}) — ${c.title}: ${c.message}`);
  md.push('', '## 3. Calculations', '');
  for (const [key, title] of partTitles) {
    const p = parts[key];
    if (!p?.derived?.length) continue;
    md.push(`### ${title}`, '', '| Quantity | Value | Equation | Provenance |', '|---|---:|---|---|');
    for (const d of p.derived) md.push(`| ${mdEsc(d.label)} | ${mdEsc(formatValue(d.value, d.unit, d.displayUnit))} | ${mdEsc(d.equation ?? '')} | ${mdEsc(PROVENANCE[d.provenance] ?? d.provenance ?? '')} |`);
    md.push('');
  }
  if (rows.length) {
    md.push('## 4. FMEA', '', '| Item | Failure mode | S | O | D | RPN | Status |', '|---|---|---:|---:|---:|---:|---|');
    for (const r of [...rows].sort((a, b) => rpn(b) - rpn(a))) md.push(`| ${mdEsc(r.item)} | ${mdEsc(r.failureMode)} | ${r.severity} | ${r.occurrence} | ${r.detection} | ${rpn(r)} | ${r.status} |`);
    md.push('');
  }
  md.push('## Limitations', '', ...LIMITATIONS.map((l) => `- ${l}`), '');
  return { html: h.join('\n'), markdown: md.join('\n') };
}
