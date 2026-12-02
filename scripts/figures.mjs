#!/usr/bin/env node
/**
 * npm run figures — regenerates every manuscript figure from the application's own models
 * (no hand-drawn data). Writes SVG to paper/figures/ and, with Playwright's Chromium (a dev
 * dependency), a 300-dpi-equivalent PNG of each for LaTeX.
 *   node scripts/figures.mjs          SVG and PNG
 *   node scripts/figures.mjs --svg    SVG only (no browser needed)
 */
import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { isa } from '../js/engineering/atmosphere.js';
import { validateBalloonModel, analyseRadiosonde } from '../js/engineering/radiosonde.js';
import { defaultSounding } from '../js/engineering/sounding.js';
import { seedRows } from '../js/engineering/safety.js';
import { reliabilitySummary } from '../js/engineering/assurance.js';
import { sensitivity } from '../js/engineering/evaluate.js';
import { templateProject } from '../js/engineering/templates.js';
import { createProject } from '../js/project-schema.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'paper', 'figures');
const W = 640, H = 420, M = { l: 70, r: 20, t: 24, b: 56 };
const COLORS = ['#1f6fb2', '#d1495b', '#2e933c', '#7b4fa3'];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

function ticks(lo, hi, n = 5) {
  const step = 10 ** Math.floor(Math.log10((hi - lo) / n));
  const err = ((hi - lo) / n) / step;
  const s = step * (err >= 5 ? 5 : err >= 2 ? 2 : 1);
  const t = [];
  for (let k = Math.ceil(lo / s - 1e-9); k * s <= hi + 1e-9; k++) t.push(Number((k * s).toFixed(10)) || 0);
  return t;
}

/** Minimal line/marker chart. series: [{name, points:[[x,y]], dash, marker, bars:[[x,lo,hi]]}] */
function chart({ title, xLabel, yLabel, xRange, yRange, series, logY = false, legend = 'tr' }) {
  const [x0, x1] = xRange, [y0, y1] = yRange;
  const fy = logY ? Math.log10 : (v) => v;
  const X = (x) => M.l + ((x - x0) / (x1 - x0)) * (W - M.l - M.r);
  const Y = (y) => H - M.b - ((fy(y) - fy(y0)) / (fy(y1) - fy(y0))) * (H - M.t - M.b);
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Helvetica, Arial, sans-serif" font-size="13">`, `<rect width="${W}" height="${H}" fill="#fff"/>`];
  if (title) parts.push(`<title>${esc(title)}</title>`);
  const yt = logY ? Array.from({ length: Math.round(Math.log10(y1) - Math.log10(y0)) + 1 }, (_, i) => 10 ** (Math.log10(y0) + i)) : ticks(y0, y1);
  for (const v of ticks(x0, x1)) parts.push(`<line x1="${X(v)}" x2="${X(v)}" y1="${M.t}" y2="${H - M.b}" stroke="#e5e5e5"/><text x="${X(v)}" y="${H - M.b + 18}" text-anchor="middle">${v}</text>`);
  for (const v of yt) parts.push(`<line x1="${M.l}" x2="${W - M.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e5e5e5"/><text x="${M.l - 8}" y="${Y(v) + 4}" text-anchor="end">${logY ? `1e${Math.round(Math.log10(v))}` : v}</text>`);
  parts.push(`<rect x="${M.l}" y="${M.t}" width="${W - M.l - M.r}" height="${H - M.t - M.b}" fill="none" stroke="#333"/>`);
  parts.push(`<text x="${(M.l + W - M.r) / 2}" y="${H - 14}" text-anchor="middle">${esc(xLabel)}</text>`);
  parts.push(`<text transform="translate(18 ${(M.t + H - M.b) / 2}) rotate(-90)" text-anchor="middle">${esc(yLabel)}</text>`);
  series.forEach((s, i) => {
    const c = s.color ?? COLORS[i % COLORS.length];
    for (const [x, lo, hi] of s.bars ?? []) parts.push(`<line x1="${X(x)}" x2="${X(x)}" y1="${Y(lo)}" y2="${Y(hi)}" stroke="${c}" stroke-width="7" stroke-opacity="0.35"/>`);
    if (s.points?.length && !s.marker) parts.push(`<polyline fill="none" stroke="${c}" stroke-width="2" ${s.dash ? 'stroke-dasharray="6 4"' : ''} points="${s.points.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ')}"/>`);
    if (s.marker) for (const [x, y] of s.points) parts.push(s.marker === 'square' ? `<rect x="${X(x) - 4}" y="${Y(y) - 4}" width="8" height="8" fill="${c}"/>` : `<circle cx="${X(x)}" cy="${Y(y)}" r="4.5" fill="${c}"/>`);
  });
  const lx = legend === 'tl' ? M.l + 12 : legend === 'bl' ? M.l + 12 : W - M.r - 230;
  const ly = legend === 'bl' || legend === 'br' ? H - M.b - 14 - 20 * series.length : M.t + 12;
  series.forEach((s, i) => {
    const c = s.color ?? COLORS[i % COLORS.length], y = ly + 20 * i;
    parts.push(s.bars ? `<line x1="${lx}" x2="${lx + 24}" y1="${y}" y2="${y}" stroke="${c}" stroke-width="7" stroke-opacity="0.35"/>` : s.marker ? `<circle cx="${lx + 12}" cy="${y}" r="4.5" fill="${c}"/>` : `<line x1="${lx}" x2="${lx + 24}" y1="${y}" y2="${y}" stroke="${c}" stroke-width="2" ${s.dash ? 'stroke-dasharray="6 4"' : ''}/>`);
    parts.push(`<text x="${lx + 32}" y="${y + 4}">${esc(s.name)}</text>`);
  });
  parts.push('</svg>');
  return parts.join('\n');
}

const mk = (id) => { const init = templateProject(id); const d = createProject(init); d.modules = { ...d.modules, ...init.modules }; return d; };

export function buildFigures() {
  const figs = {};
  // Fig. 1: ISA temperature and the USSA-1976 table points
  const zs = Array.from({ length: 101 }, (_, i) => i * 500);
  figs['fig-isa'] = chart({
    title: 'ISA temperature profile', xLabel: 'Temperature (K)', yLabel: 'Geopotential altitude (km)', xRange: [180, 300], yRange: [0, 50], legend: 'tr',
    series: [
      { name: 'Model (atmosphere.js)', points: zs.map((h) => [isa(h, { geopotential: true }).temperature, h / 1000]) },
      { name: 'USSA-1976 table', marker: 'circle', color: '#d1495b', points: [[288.15, 0], [281.65, 1], [255.65, 5], [216.65, 11], [216.65, 20], [228.65, 32], [270.65, 47]] },
    ],
  });
  // Fig. 2: balloon burst altitude against published ranges
  const val = validateBalloonModel();
  figs['fig-balloon'] = chart({
    title: 'Balloon burst altitude validation', xLabel: 'Balloon mass (kg)', yLabel: 'Burst altitude (km)', xRange: [0, 4.2], yRange: [12, 42], legend: 'br',
    series: [
      { name: 'Published range (Totex)', bars: val.map((b) => [b.mass / 1000, b.publishedRange[0] / 1000, b.publishedRange[1] / 1000]) },
      { name: 'Model, mid payload', marker: 'circle', color: '#d1495b', points: val.map((b) => [b.mass / 1000, b.predicted / 1000]) },
    ],
  });
  // Fig. 3: radiosonde temperature error, raw and lag-corrected (night)
  const s = defaultSounding();
  const rs = analyseRadiosonde({ params: s.params, payloadMass: s.params.payloadMass, radiosonde: { ...s.radiosonde, daytime: false } });
  const step = Math.max(1, Math.floor(rs.rows.length / 400));
  const thin = rs.rows.filter((_, i) => i % step === 0);
  figs['fig-radiosonde'] = chart({
    title: 'Simulated radiosonde temperature error', xLabel: 'Temperature error (K)', yLabel: 'Height (km)', xRange: [-0.4, 0.4], yRange: [0, 42], legend: 'tl',
    series: [
      { name: `Raw (RMS ${rs.errors.T.toFixed(2)} K)`, points: thin.map((r) => [r.T - r.truth.T, r.z / 1000]), color: '#9aa9b8' },
      { name: `Lag-corrected (RMS ${rs.errors.Tc.toFixed(2)} K)`, points: thin.map((r) => [r.Tc - r.truth.T, r.z / 1000]), color: '#1f6fb2' },
    ],
  });
  // Fig. 4: loss of aircraft per flight against flight time, four and six rotors
  const rows = seedRows({ components: mk('heavy-hexa').modules.components, rotors: 6, motorTolerant: false, checks: [] });
  const ts = Array.from({ length: 24 }, (_, i) => 0.125 * (i + 1));
  const loss = (n, t) => reliabilitySummary({ rows, hours: t, environment: 'au', rotors: n, target: 1e-3 }).lossPerFlight;
  figs['fig-reliability'] = chart({
    title: 'Loss of aircraft per flight', xLabel: 'Flight time (h)', yLabel: 'Probability of loss per flight', xRange: [0, 3], yRange: [1e-5, 1e-2], logY: true, legend: 'bl',
    series: [
      { name: 'Four rotors (no motor redundancy)', points: ts.map((t) => [t, loss(4, t)]) },
      { name: 'Six rotors (5-out-of-6 motors)', points: ts.map((t) => [t, loss(6, t)]), color: '#2e933c' },
      { name: 'Target 1 in 1000 flights', points: [[0, 1e-3], [3, 1e-3]], dash: true, color: '#555' },
    ],
  });
  // Fig. 5: endurance sensitivity (tornado) for the survey quadcopter example
  const sens = sensitivity(mk('survey-quad'), 'pr-endurance', { delta: 0.1 });
  const base = sens.base / 60;
  const bars = sens.rows.filter((r) => r.low !== null && r.high !== null).sort((a, b) => Math.abs(b.high - b.low) - Math.abs(a.high - a.low)).slice(0, 6);
  const dev = Math.max(...bars.map((r) => Math.max(Math.abs(r.low / 60 - base), Math.abs(r.high / 60 - base))), 1e-9);
  const tick = ticks(0, dev, 2).filter((v) => v > 0).pop() ?? dev;
  const tw = 640, th = 80 + 44 * bars.length, cx = 470, sc = 150 / dev;
  figs['fig-sensitivity'] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${tw} ${th}" width="${tw}" height="${th}" font-family="Helvetica, Arial, sans-serif" font-size="13"><rect width="${tw}" height="${th}" fill="#fff"/><title>Endurance sensitivity</title>`,
    `<line x1="${cx}" x2="${cx}" y1="20" y2="${th - 50}" stroke="#333"/><text x="${cx}" y="${th - 10}" text-anchor="middle">Change in endurance (min) from ${base.toFixed(1)} min, inputs ±10 %</text>`,
    ...[-tick, 0, tick].map((v) => `<line x1="${cx + v * sc}" x2="${cx + v * sc}" y1="${th - 50}" y2="${th - 44}" stroke="#333"/><text x="${cx + v * sc}" y="${th - 30}" text-anchor="middle">${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}</text>`),
    ...bars.map((r, i) => {
      const y = 30 + 44 * i, lo = (r.low / 60 - base) * sc, hi = (r.high / 60 - base) * sc;
      return `<text x="${cx - 160}" y="${y + 18}" text-anchor="end" font-size="12">${esc(r.label.length > 40 ? `${r.label.slice(0, 39)}…` : r.label)}</text>`
        + `<rect x="${cx + Math.min(0, lo)}" y="${y + 4}" width="${Math.abs(lo)}" height="20" fill="#d1495b"/><rect x="${cx + Math.min(0, hi)}" y="${y + 4}" width="${Math.abs(hi)}" height="20" fill="#1f6fb2"/>`;
    }),
    `<rect x="${tw - 200}" y="8" width="12" height="12" fill="#d1495b"/><text x="${tw - 182}" y="18">input −10 %</text><rect x="${tw - 100}" y="8" width="12" height="12" fill="#1f6fb2"/><text x="${tw - 82}" y="18">input +10 %</text>`,
    '</svg>',
  ].join('\n');
  // Fig. 6: architecture (static diagram of the code structure)
  const box = (x, y, w, h, t, sub) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="#f4f7fb" stroke="#1f6fb2"/><text x="${x + w / 2}" y="${y + 22}" text-anchor="middle" font-weight="bold">${esc(t)}</text>${sub ? `<text x="${x + w / 2}" y="${y + 40}" text-anchor="middle" font-size="11">${esc(sub)}</text>` : ''}`;
  const arrow = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#333" marker-end="url(#a)"/>`;
  figs['fig-architecture'] = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360" font-family="Helvetica, Arial, sans-serif" font-size="13"><rect width="640" height="360" fill="#fff"/><title>Software architecture</title>',
    '<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#333"/></marker></defs>',
    box(20, 20, 180, 56, 'Project document', 'JSON, schema v14, IndexedDB'),
    box(230, 20, 180, 56, 'Store + derived graph', 'undo, autosave, deps'),
    box(440, 20, 180, 56, 'Pages (modules/)', '25 views, hash routes'),
    box(230, 130, 180, 56, 'Engineering models', 'js/engineering, pure ES'),
    box(20, 130, 180, 56, 'Formula registry', 'model · test · doc §'),
    box(440, 130, 180, 56, 'Reports & assurance', 'HTML/MD, CSV, fault tree'),
    box(20, 250, 180, 56, 'Unit tests (Node)', 'every model and formula'),
    box(230, 250, 180, 56, 'Benchmarks', 'published references'),
    box(440, 250, 180, 56, 'E2E + accessibility', 'Playwright, axe'),
    arrow(200, 48, 230, 48), arrow(410, 48, 440, 48), arrow(320, 76, 320, 130), arrow(200, 158, 230, 158), arrow(410, 158, 440, 158),
    arrow(290, 186, 110, 250), arrow(320, 186, 320, 250), arrow(350, 186, 530, 250),
    '</svg>',
  ].join('\n');
  figs.numbers = [
    '% Generated by npm run figures. Do not edit by hand.',
    `\\newcommand{\\RsRawT}{${rs.errors.T.toFixed(2)}}`, `\\newcommand{\\RsCorrT}{${rs.errors.Tc.toFixed(2)}}`,
    `\\newcommand{\\RsRawU}{${(100 * rs.errors.U).toFixed(1)}}`, `\\newcommand{\\RsCorrU}{${(100 * rs.errors.Uc).toFixed(1)}}`,
    `\\newcommand{\\SensBase}{${base.toFixed(1)}}`,
    `\\newcommand{\\LossQuadHalf}{${loss(4, 0.5).toExponential(1)}}`, `\\newcommand{\\LossHexHalf}{${loss(6, 0.5).toExponential(1)}}`,
  ].join('\n');
  return figs;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await mkdir(out, { recursive: true });
  const figs = buildFigures();
  const { numbers, ...svgs } = figs;
  await mkdir(join(root, 'paper', 'generated'), { recursive: true });
  await writeFile(join(root, 'paper', 'generated', 'figure-numbers.tex'), `${numbers}\n`);
  for (const [name, svg] of Object.entries(svgs)) await writeFile(join(out, `${name}.svg`), `${svg}\n`);
  console.log(`Wrote ${Object.keys(svgs).length} SVG figures to paper/figures/.`);
  if (!process.argv.includes('--svg')) {
    const { chromium } = await import('@playwright/test');
    const browser = await chromium.launch();
    const page = await browser.newPage({ deviceScaleFactor: 3 });
    for (const [name, svg] of Object.entries(svgs)) {
      await page.setContent(`<html><body style="margin:0">${svg}</body></html>`);
      await page.locator('svg').screenshot({ path: join(out, `${name}.png`) });
    }
    await browser.close();
    console.log('Wrote PNG copies (3× scale) for LaTeX.');
  }
}
