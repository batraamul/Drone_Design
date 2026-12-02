/**
 * Perception laboratory (Build 8, simulation only): counting young trees in an orchard from
 * a nadir camera, and how ground resolution and motion blur change the result.
 * See docs/engineering-models.md §20.
 *
 * Scene: a square plot with tree crowns of diameter d_min…d_max on a jittered grid (some
 * gaps) and smaller weeds as distractors, on textured soil. Values are a vegetation index
 * (0 soil … 1 dense canopy).
 * Imaging at ground sample distance GSD: each pixel averages 3 × 3 sub-samples of the
 * scene, then motion blur (a box filter of b pixels along track) and sensor noise σ_n.
 * Detector (classical, explainable): threshold → 4-connected components → keep blobs whose
 * area is within [0.6 A_min, 2.5 A_max] pixels with A = π d² / (4 GSD²) and at least 4 px →
 * centroid. A detection matches a tree if it is within max(d/2, 1.5 GSD) of its centre.
 * Scores: precision = TP/(TP+FP), recall = TP/(TP+FN), F1 = 2PR/(P+R).
 *
 * This is a classical computer-vision baseline on synthetic imagery, not a neural network;
 * it shows the "pixels on target" limit that every detector shares. Civilian use only.
 */
import { createRandom } from './random.js';

export const PERCEPTION_FIELDS = Object.freeze({
  crownMin: { label: 'Smallest crown diameter', symbol: 'd_min', unit: 'm', displayUnits: ['cm', 'm'], min: 0.05, max: 5 },
  crownMax: { label: 'Largest crown diameter', symbol: 'd_max', unit: 'm', displayUnits: ['cm', 'm'], min: 0.05, max: 8 },
  spacing: { label: 'Planting spacing', symbol: 's', unit: 'm', displayUnits: ['m'], min: 0.5, max: 20 },
  noise: { label: 'Sensor noise (1σ, index units)', symbol: 'σ_n', unit: '1', displayUnits: ['1'], min: 0, max: 0.5 },
  threshold: { label: 'Detection threshold', symbol: 'θ', unit: '1', displayUnits: ['1'], min: 0.05, max: 0.95 },
  weeds: { label: 'Weeds per tree', symbol: 'n_w', unit: '1', displayUnits: ['1'], min: 0, max: 10 },
});
export const DEFAULT_PERCEPTION = Object.freeze({ crownMin: 0.4, crownMax: 0.9, spacing: 2.5, noise: 0.1, threshold: 0.45, weeds: 3, seed: 11 });
export const defaultPerception = () => ({ ...DEFAULT_PERCEPTION });

export const SWEEP_GSD = Object.freeze([0.01, 0.02, 0.04, 0.06, 0.08, 0.1, 0.13, 0.16, 0.2, 0.25, 0.3]);

/** The orchard: tree crowns and weeds in a plot of side `size` metres. */
export function makeScene(settings = DEFAULT_PERCEPTION, size = 20) {
  const s = { ...DEFAULT_PERCEPTION, ...settings };
  const rng = createRandom(s.seed);
  const trees = [];
  const n = Math.max(1, Math.floor(size / s.spacing));
  const off = (size - (n - 1) * s.spacing) / 2;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (rng.uniform() < 0.08) continue; // gap: a missing tree
      const d = s.crownMin + (Math.max(s.crownMax, s.crownMin) - s.crownMin) * rng.uniform();
      trees.push({ x: off + i * s.spacing + rng.gaussian(0.08 * s.spacing), y: off + j * s.spacing + rng.gaussian(0.08 * s.spacing), d, v: 0.75 + 0.2 * rng.uniform() });
    }
  }
  const weeds = [];
  const wn = Math.round(trees.length * s.weeds);
  for (let k = 0; k < wn; k++) weeds.push({ x: rng.uniform() * size, y: rng.uniform() * size, d: 0.06 + 0.22 * rng.uniform(), v: 0.55 + 0.3 * rng.uniform() });
  return { size, trees, weeds, seed: s.seed };
}

/** Render the scene at ground sample distance `gsd` with blur (pixels) and noise. */
export function renderScene(scene, { gsd, blur = 0, noise = 0.06, seed = 3 }) {
  const N = Math.max(8, Math.round(scene.size / gsd));
  const img = new Float32Array(N * N);
  const rng = createRandom(seed + Math.round(gsd * 1e4));
  // Soil: smooth background plus fine texture
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const x = (c + 0.5) * gsd, y = (r + 0.5) * gsd;
    img[r * N + c] = 0.2 + 0.08 * Math.sin(0.7 * x) * Math.cos(0.5 * y) + 0.05 * Math.sin(3.1 * x + 1.3 * y);
  }
  const SUB = 3;
  const draw = (o, texture) => {
    const rad = o.d / 2;
    const c0 = Math.max(0, Math.floor((o.x - rad) / gsd)), c1 = Math.min(N - 1, Math.floor((o.x + rad) / gsd));
    const r0 = Math.max(0, Math.floor((o.y - rad) / gsd)), r1 = Math.min(N - 1, Math.floor((o.y + rad) / gsd));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      let cover = 0;
      for (let a = 0; a < SUB; a++) for (let b = 0; b < SUB; b++) {
        const x = (c + (b + 0.5) / SUB) * gsd, y = (r + (a + 0.5) / SUB) * gsd;
        if ((x - o.x) ** 2 + (y - o.y) ** 2 <= rad * rad) cover++;
      }
      if (!cover) continue;
      const f = cover / (SUB * SUB);
      const centre = Math.hypot((c + 0.5) * gsd - o.x, (r + 0.5) * gsd - o.y) / rad;
      const v = o.v * (texture ? 1 - 0.25 * centre * centre : 1);
      img[r * N + c] = img[r * N + c] * (1 - f) + v * f;
    }
  };
  for (const t of scene.trees) draw(t, true);
  for (const w of scene.weeds) draw(w, false);
  let out = img;
  const b = Math.max(0, Math.round(blur));
  if (b >= 1) {
    out = new Float32Array(N * N);
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      let sum = 0, cnt = 0;
      for (let k = 0; k <= b; k++) { const cc = c - k; if (cc >= 0) { sum += img[r * N + cc]; cnt++; } }
      out[r * N + c] = sum / cnt;
    }
  }
  if (noise > 0) for (let i = 0; i < out.length; i++) out[i] += rng.gaussian(noise);
  return { width: N, height: N, gsd, data: out };
}

/** Threshold, label 4-connected blobs, filter by expected crown area, return centroids. */
export function detectCrowns(image, { threshold = 0.45, crownMin = 0.4, crownMax = 0.9 }) {
  const { width: W, height: H, gsd, data } = image;
  const label = new Int32Array(W * H);
  const aMin = Math.max(4, 0.6 * (Math.PI * crownMin * crownMin) / (4 * gsd * gsd));
  const aMax = Math.max(aMin + 1, 2.5 * (Math.PI * crownMax * crownMax) / (4 * gsd * gsd));
  const detections = [];
  let next = 0;
  let rejected = 0;
  const stack = [];
  for (let i = 0; i < W * H; i++) {
    if (label[i] || data[i] < threshold) continue;
    next++;
    let area = 0, sx = 0, sy = 0;
    stack.push(i);
    label[i] = next;
    while (stack.length) {
      const p = stack.pop();
      const r = (p / W) | 0, c = p - r * W;
      area++; sx += c; sy += r;
      const nb = [c > 0 ? p - 1 : -1, c < W - 1 ? p + 1 : -1, r > 0 ? p - W : -1, r < H - 1 ? p + W : -1];
      for (const q of nb) if (q >= 0 && !label[q] && data[q] >= threshold) { label[q] = next; stack.push(q); }
    }
    if (area >= aMin && area <= aMax) detections.push({ x: (sx / area + 0.5) * gsd, y: (sy / area + 0.5) * gsd, area });
    else rejected++;
  }
  return { detections, blobs: next, rejected, areaLimits: [aMin, aMax] };
}

/** Greedy nearest matching of detections to trees; precision, recall and F1. */
export function scoreDetections(scene, detections, gsd) {
  const used = new Set();
  let tp = 0;
  const matched = [];
  for (const t of scene.trees) {
    const tol = Math.max(t.d / 2, 1.5 * gsd);
    let best = -1, bestD = Infinity;
    detections.forEach((d, k) => {
      if (used.has(k)) return;
      const dd = Math.hypot(d.x - t.x, d.y - t.y);
      if (dd <= tol && dd < bestD) { best = k; bestD = dd; }
    });
    if (best >= 0) { used.add(best); tp++; matched.push(best); }
  }
  const fp = detections.length - tp;
  const fn = scene.trees.length - tp;
  const precision = detections.length ? tp / detections.length : 0;
  const recall = scene.trees.length ? tp / scene.trees.length : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  return { tp, fp, fn, precision, recall, f1, matched: new Set(matched) };
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** One run at a given GSD and blur: image, detections and scores. */
export function runPerception(settings = DEFAULT_PERCEPTION, { gsd, blur = 0, sceneSize = null } = {}) {
  const s = { ...DEFAULT_PERCEPTION, ...settings };
  const size = sceneSize ?? Math.min(40, Math.max(12, 400 * gsd));
  const scene = makeScene(s, size);
  const t0 = now();
  const image = renderScene(scene, { gsd, blur, noise: s.noise, seed: s.seed });
  const t1 = now();
  const det = detectCrowns(image, s);
  const t2 = now();
  const score = scoreDetections(scene, det.detections, gsd);
  return { scene, image, ...det, ...score, gsd, blur, pixelsOnTarget: (Math.PI * ((s.crownMin + s.crownMax) / 2) ** 2) / (4 * gsd * gsd), timing: { render: t1 - t0, detect: t2 - t1, pixels: image.width * image.height } };
}

/** Recall, precision and F1 against GSD for the same orchard settings. */
export function gsdSweep(settings = DEFAULT_PERCEPTION) {
  return SWEEP_GSD.map((gsd) => {
    const r = runPerception(settings, { gsd, blur: 0 });
    return { gsd, precision: r.precision, recall: r.recall, f1: r.f1, pixelsOnTarget: r.pixelsOnTarget, trees: r.scene.trees.length };
  });
}

const q = (symbol, label, value, unit, displayUnit) => ({ symbol, label, value, unit, ...(displayUnit ? { displayUnit } : {}) });

/**
 * Perception results for a project: uses the Payload Laboratory's GSD and motion blur when a
 * camera is chosen, otherwise 5 cm and no blur.
 */
export function analysePerception({ perception, payloadResult = null }) {
  const s = { ...DEFAULT_PERCEPTION, ...(perception ?? {}) };
  const g = payloadResult?.geometry;
  const gsd = g?.gsd ?? 0.05;
  const blur = g?.blurPixels ?? 0;
  const source = g ? 'camera' : 'default';
  const run = runPerception(s, { gsd: Math.max(0.003, gsd), blur });
  const sweep = gsdSweep(s);
  const derived = [
    { id: 'ai-pot', label: 'Pixels on an average crown', symbol: 'N_px', value: run.pixelsOnTarget, unit: '1', equation: 'N = π d̄² / (4 GSD²)', inputs: [q('GSD', 'Ground sample distance', gsd, 'm', 'cm'), q('d̄', 'Mean crown diameter', (s.crownMin + s.crownMax) / 2, 'm', 'cm')], provenance: 'analytical' },
    { id: 'ai-recall', label: 'Trees found (recall)', symbol: 'R', value: run.recall, unit: '1', displayUnit: '%', equation: 'R = TP / (TP + FN)', inputs: [q('TP', 'Correct detections', run.tp, '1'), q('FN', 'Missed trees', run.fn, '1')], provenance: 'simulation' },
    { id: 'ai-precision', label: 'Detections that are trees (precision)', symbol: 'P', value: run.precision, unit: '1', displayUnit: '%', equation: 'P = TP / (TP + FP)', inputs: [q('FP', 'False detections', run.fp, '1')], provenance: 'simulation' },
    { id: 'ai-f1', label: 'F1 score', symbol: 'F1', value: run.f1, unit: '1', equation: 'F1 = 2PR / (P + R)', inputs: [], provenance: 'simulation' },
    { id: 'ai-time', label: 'Detector time on this device', symbol: 't_det', value: run.timing.detect / 1000, unit: 's', displayUnit: 'ms', equation: 'measured with performance.now()', inputs: [q('N', 'Pixels', run.timing.pixels, '1')], provenance: 'measured', note: 'Measured in this browser for this synthetic image; it is not a benchmark of any particular hardware.' },
  ];
  const checks = [];
  if (run.pixelsOnTarget < 25) checks.push({ id: 'AI-GSD-001', severity: 'warning', title: 'Too few pixels on each tree', message: `An average crown covers only ${run.pixelsOnTarget.toFixed(0)} pixels. Detection becomes unreliable below about 25 px (5 × 5): fly lower or use a longer lens.`, equation: 'N_px ≥ 25', inputs: [], assumptions: [], provenance: 'analytical' });
  if (blur > 1) checks.push({ id: 'AI-BLUR-001', severity: 'info', title: 'Motion blur smears the crowns', message: `${blur.toFixed(1)} px of blur from the Payload Laboratory settings is included in the simulated image.`, equation: 'b = V t_e / GSD', inputs: [], assumptions: [], provenance: 'analytical' });
  return { status: 'ok', settings: s, gsd, blur, source, run, sweep, derived, checks, notes: ['Synthetic orchard imagery and a classical detector: a transparent baseline, not a trained neural network.'] };
}

export function validatePerception(data) {
  const errors = [];
  if (!data || typeof data !== 'object') return ['modules.ai.perception must be an object'];
  for (const [k, f] of Object.entries(PERCEPTION_FIELDS)) {
    const v = data[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < f.min || v > f.max) errors.push(`modules.ai.perception: ${f.label} must be between ${f.min} and ${f.max}`);
  }
  if (typeof data.crownMax === 'number' && typeof data.crownMin === 'number' && data.crownMax < data.crownMin) errors.push('modules.ai.perception: the largest crown must not be smaller than the smallest');
  if (!Number.isInteger(data.seed) || data.seed < 0 || data.seed > 2 ** 31) errors.push('modules.ai.perception.seed must be a non-negative integer');
  return errors;
}

export function sanitizePerception(input) {
  const out = defaultPerception();
  if (!input || typeof input !== 'object') return out;
  for (const [k, f] of Object.entries(PERCEPTION_FIELDS)) {
    const v = input[k];
    if (typeof v === 'number' && Number.isFinite(v) && v >= f.min && v <= f.max) out[k] = v;
  }
  if (out.crownMax < out.crownMin) out.crownMax = out.crownMin;
  if (Number.isInteger(input.seed) && input.seed >= 0 && input.seed <= 2 ** 31) out.seed = input.seed;
  return out;
}
