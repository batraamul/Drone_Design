/**
 * Learned tree detector (Build 9): region proposals from the simulated photo, described by
 * seven shape and brightness features, classified by a small neural network (nn.js) that is
 * trained here on separate simulated scenes. Compared with the Build 8 classical detector on
 * the same test photo. See docs/engineering-models.md §21. Simulation only; civilian use.
 *
 * Proposals: pixels ≥ 0.8 θ, 4-connected, at least 2 px.
 * Features: log10 area (m²), mean, max and standard deviation of the index, fill of the
 *   bounding box, bounding-box aspect ratio, equivalent diameter (m).
 * Label: 1 if the proposal centroid matches an unmatched tree within max(d/2, 1.5 GSD).
 * Training scenes use other seeds and a spread of GSD and blur, so the test photo is unseen.
 */
import { DEFAULT_PERCEPTION, SWEEP_GSD, makeScene, renderScene, detectCrowns, scoreDetections } from './perception.js';
import { createMlp, fitScaler, predict, train, parameterCount, multiplyAccumulates } from './nn.js';
import { createRandom } from './random.js';

export const NETWORK_FIELDS = Object.freeze({
  hidden: { label: 'Hidden neurons (per layer, two layers)', symbol: 'n_h', unit: '1', displayUnits: ['1'], min: 2, max: 32, integer: true },
  epochs: { label: 'Training epochs', symbol: 'E', unit: '1', displayUnits: ['1'], min: 5, max: 200, integer: true },
  learningRate: { label: 'Learning rate (Adam)', symbol: 'η', unit: '1', displayUnits: ['1'], min: 0.0001, max: 0.1 },
  trainingScenes: { label: 'Training photos', symbol: 'N_s', unit: '1', displayUnits: ['1'], min: 2, max: 20, integer: true },
});
export const DEFAULT_NETWORK = Object.freeze({ hidden: 8, epochs: 30, learningRate: 0.01, trainingScenes: 8, seed: 5 });
export const defaultNetwork = () => ({ ...DEFAULT_NETWORK });
export const FEATURE_NAMES = Object.freeze(['log10 area (m²)', 'mean index', 'max index', 'index spread', 'box fill', 'aspect ratio', 'equivalent diameter (m)']);

/** Connected regions above a low threshold, with features. */
export function proposals(image, { threshold = 0.45 } = {}) {
  const { width: W, height: H, gsd, data } = image;
  const t = 0.8 * threshold;
  const label = new Int32Array(W * H);
  const out = [];
  const stack = [];
  let next = 0;
  for (let i = 0; i < W * H; i++) {
    if (label[i] || data[i] < t) continue;
    next++;
    let area = 0, sx = 0, sy = 0, sum = 0, sum2 = 0, max = -Infinity, c0 = Infinity, c1 = -Infinity, r0 = Infinity, r1 = -Infinity;
    stack.push(i);
    label[i] = next;
    while (stack.length) {
      const p = stack.pop();
      const r = (p / W) | 0, c = p - r * W;
      const v = data[p];
      area++; sx += c; sy += r; sum += v; sum2 += v * v; if (v > max) max = v;
      if (c < c0) c0 = c; if (c > c1) c1 = c; if (r < r0) r0 = r; if (r > r1) r1 = r;
      if (c > 0 && !label[p - 1] && data[p - 1] >= t) { label[p - 1] = next; stack.push(p - 1); }
      if (c < W - 1 && !label[p + 1] && data[p + 1] >= t) { label[p + 1] = next; stack.push(p + 1); }
      if (r > 0 && !label[p - W] && data[p - W] >= t) { label[p - W] = next; stack.push(p - W); }
      if (r < H - 1 && !label[p + W] && data[p + W] >= t) { label[p + W] = next; stack.push(p + W); }
    }
    if (area < 2) continue;
    const mean = sum / area;
    const bw = c1 - c0 + 1, bh = r1 - r0 + 1;
    const areaM = area * gsd * gsd;
    out.push({
      x: (sx / area + 0.5) * gsd,
      y: (sy / area + 0.5) * gsd,
      area,
      features: [Math.log10(areaM), mean, max, Math.sqrt(Math.max(0, sum2 / area - mean * mean)), area / (bw * bh), Math.max(bw, bh) / Math.min(bw, bh), Math.sqrt((4 * areaM) / Math.PI)],
    });
  }
  return out;
}

/** Label proposals against the scene's trees (greedy, nearest first). */
export function labelProposals(scene, props, gsd) {
  const labels = new Array(props.length).fill(0);
  for (const t of scene.trees) {
    const tol = Math.max(t.d / 2, 1.5 * gsd);
    let best = -1, bestD = Infinity;
    props.forEach((p, k) => {
      if (labels[k]) return;
      const d = Math.hypot(p.x - t.x, p.y - t.y);
      if (d <= tol && d < bestD) { best = k; bestD = d; }
    });
    if (best >= 0) labels[best] = 1;
  }
  return labels;
}

function photo(settings, seed, gsd, blur) {
  const s = { ...settings, seed };
  const scene = makeScene(s, Math.min(40, Math.max(12, 400 * gsd)));
  return { scene, image: renderScene(scene, { gsd, blur, noise: s.noise, seed }) };
}

const TRAIN_GSD = [0.02, 0.04, 0.06, 0.08, 0.1, 0.13, 0.16, 0.2, 0.25, 0.3];

/** Build a training set from fresh simulated photos (other seeds than the test photo). */
export function trainingSet(settings, network) {
  const rows = [];
  const val = [];
  const n = network.trainingScenes;
  for (let k = 0; k < n + 2; k++) {
    const gsd = TRAIN_GSD[(k * 3) % TRAIN_GSD.length];
    const blur = k % 3;
    const { scene, image } = photo(settings, settings.seed + 1000 + 37 * k, gsd, blur);
    const props = proposals(image, settings);
    const labels = labelProposals(scene, props, gsd);
    props.forEach((p, i) => (k < n ? rows : val).push({ features: p.features, y: labels[i] }));
  }
  // Keep every tree and at most three background regions per tree (mostly specks of noise).
  const rng = createRandom(settings.seed + 4242);
  const thin = (set) => {
    const pos = set.filter((r) => r.y === 1);
    const neg = set.filter((r) => r.y === 0);
    const keep = Math.min(neg.length, 3 * Math.max(1, pos.length)) / Math.max(1, neg.length);
    return [...pos, ...neg.filter(() => rng.uniform() < keep)];
  };
  return { rows: thin(rows), val: thin(val) };
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Train the network and return a detector function plus training history. */
export function trainDetector(settings = DEFAULT_PERCEPTION, network = DEFAULT_NETWORK) {
  const s = { ...DEFAULT_PERCEPTION, ...settings };
  const nw = { ...DEFAULT_NETWORK, ...network };
  const t0 = now();
  const { rows, val } = trainingSet(s, nw);
  const scaler = fitScaler(rows.map((r) => r.features));
  const data = rows.map((r) => ({ x: scaler.apply(r.features), y: r.y }));
  const validation = val.map((r) => ({ x: scaler.apply(r.features), y: r.y }));
  const positives = data.filter((d) => d.y === 1).length;
  const net = createMlp([FEATURE_NAMES.length, nw.hidden, nw.hidden, 1], { seed: nw.seed });
  const t1 = now();
  const history = train(net, data, { epochs: nw.epochs, lr: nw.learningRate, seed: nw.seed, validation, weightPositive: 1 });
  const t2 = now();
  const detect = (image) => {
    const ta = now();
    const props = proposals(image, s);
    const probs = props.map((p) => predict(net, scaler.apply(p.features)));
    const detections = props.filter((_, i) => probs[i] >= 0.5).map((p, i) => ({ x: p.x, y: p.y, area: p.area, p: probs[i] }));
    return { detections, proposals: props.length, time: now() - ta };
  };
  return { net, scaler, detect, history, examples: data.length, positives, validationExamples: validation.length, timing: { data: t1 - t0, training: t2 - t1 }, parameters: parameterCount(net), macs: multiplyAccumulates(net) };
}

/** Classical against learned detector on the same unseen test photo, and across GSD. */
export function comparePerception({ perception, network, gsd, blur = 0 }) {
  const s = { ...DEFAULT_PERCEPTION, ...(perception ?? {}) };
  const model = trainDetector(s, network);
  const testPhoto = photo(s, s.seed, gsd, blur);
  const classical = detectCrowns(testPhoto.image, s);
  const learned = model.detect(testPhoto.image);
  const cScore = scoreDetections(testPhoto.scene, classical.detections, gsd);
  const lScore = scoreDetections(testPhoto.scene, learned.detections, gsd);
  const sweep = SWEEP_GSD.map((g) => {
    const p = photo(s, s.seed, g, 0);
    const c = scoreDetections(p.scene, detectCrowns(p.image, s).detections, g);
    const l = scoreDetections(p.scene, model.detect(p.image).detections, g);
    return { gsd: g, classicalF1: c.f1, learnedF1: l.f1, classicalRecall: c.recall, learnedRecall: l.recall };
  });
  return { model, scene: testPhoto.scene, image: testPhoto.image, gsd, blur, classical: { ...cScore, detections: classical.detections }, learned: { ...lScore, detections: learned.detections, time: learned.time, proposals: learned.proposals }, sweep };
}

export function validateNetwork(data) {
  const errors = [];
  if (!data || typeof data !== 'object') return ['modules.ai.network must be an object'];
  for (const [k, f] of Object.entries(NETWORK_FIELDS)) {
    const v = data[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < f.min || v > f.max || (f.integer && !Number.isInteger(v))) errors.push(`modules.ai.network: ${f.label} must be between ${f.min} and ${f.max}`);
  }
  if (!Number.isInteger(data.seed) || data.seed < 0 || data.seed > 2 ** 31) errors.push('modules.ai.network.seed must be a non-negative integer');
  return errors;
}

export function sanitizeNetwork(input) {
  const out = defaultNetwork();
  if (!input || typeof input !== 'object') return out;
  for (const [k, f] of Object.entries(NETWORK_FIELDS)) {
    const v = input[k];
    if (typeof v === 'number' && Number.isFinite(v) && v >= f.min && v <= f.max && (!f.integer || Number.isInteger(v))) out[k] = v;
  }
  if (Number.isInteger(input.seed) && input.seed >= 0 && input.seed <= 2 ** 31) out.seed = input.seed;
  return out;
}
