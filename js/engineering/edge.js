/**
 * Edge-deployment estimates (Build 9). See docs/engineering-models.md §25.
 *
 * Operations per frame (1 MAC = 2 operations):
 *   classical detector ≈ 15 operations per pixel (threshold, labelling, moments) — CPU work
 *   learned detector   ≈ 20 operations per pixel (proposals and features) + 2 × MACs × proposals — CPU
 *   your model         = 2 × GMAC × 10⁹ — neural-network work, run on the accelerator if any
 * Latency t = ops_CPU / R_CPU + ops_NN / R_NN, frame rate 1/t, duty cycle u = f_req t, average power P u
 * (plus idle, not modelled), energy per frame P t.
 * R_eff are ILLUSTRATIVE sustained throughputs, well below peak marketing figures; measure
 * on the real board. The browser time measured on this device is shown beside them.
 */
export const EDGE_FIELDS = Object.freeze({
  gmac: { label: 'Your model: multiply-accumulates per frame', symbol: 'GMAC', unit: '1', displayUnits: ['1'], min: 0.0001, max: 1000, help: 'e.g. about 0.3 GMAC for a MobileNet-class classifier at 224 × 224 (Sandler et al., 2018).' },
  rate: { label: 'Frames per second needed', symbol: 'f_req', unit: 'Hz', displayUnits: ['Hz'], min: 0.1, max: 240 },
  megapixels: { label: 'Image size if no camera is chosen', symbol: 'N_px', unit: '1', displayUnits: ['1'], min: 0.01, max: 100, help: 'Millions of pixels per frame.' },
});
export const DEFAULT_EDGE = Object.freeze({ gmac: 0.3, rate: 5, megapixels: 2 });
export const defaultEdge = () => ({ ...DEFAULT_EDGE });

/** ILLUSTRATIVE compute classes: effective sustained throughput and active power. */
export const COMPUTE_CLASSES = Object.freeze([
  { id: 'mcu', name: 'Microcontroller (Cortex-M7 class)', gops: 0.4, cpuGops: 0.4, power: 0.3, mass: 0.005 },
  { id: 'sbc', name: 'Single-board computer CPU (4-core, ARM A7x class)', gops: 10, cpuGops: 10, power: 5, mass: 0.05 },
  { id: 'npu', name: 'Single-board computer with a small NPU (int8)', gops: 600, cpuGops: 10, power: 6, mass: 0.06 },
  { id: 'gpu', name: 'Embedded GPU module', gops: 3000, cpuGops: 20, power: 15, mass: 0.15 },
]);

export function workloads({ pixels, learnedMacs = 145, proposals = 200, gmac = 0.3 }) {
  return [
    { id: 'classical', label: 'Classical detector (Build 8)', cpuOps: 15 * pixels, nnOps: 0 },
    { id: 'learned', label: 'Proposals + small neural network (Build 9)', cpuOps: 20 * pixels + 2 * learnedMacs * proposals, nnOps: 0 },
    { id: 'custom', label: `Your model (${gmac} GMAC)`, cpuOps: 0, nnOps: 2 * gmac * 1e9 },
  ];
}

export function analyseEdge({ edge, cameraPixels = null, learnedMacs = 145, proposals = 200, measured = null }) {
  const s = { ...DEFAULT_EDGE, ...(edge ?? {}) };
  const pixels = cameraPixels ?? s.megapixels * 1e6;
  const loads = workloads({ pixels, learnedMacs, proposals, gmac: s.gmac });
  const table = loads.map((w) => ({
    ...w,
    ops: w.cpuOps + w.nnOps,
    classes: COMPUTE_CLASSES.map((c) => {
      const t = w.cpuOps / (c.cpuGops * 1e9) + w.nnOps / (c.gops * 1e9);
      const duty = s.rate * t;
      return { id: c.id, latency: t, fps: 1 / t, duty, ok: duty <= 0.7, energy: c.power * t, averagePower: c.power * Math.min(1, duty) };
    }),
  }));
  const checks = [];
  const custom = table.find((w) => w.id === 'custom');
  if (!custom.classes.some((c) => c.ok)) checks.push({ id: 'EDGE-RATE-001', severity: 'warning', title: 'No listed computer keeps up', message: `Your model at ${s.rate} frames per second needs more than 70 % of every compute class here. Use a smaller model, a lower frame rate or smaller images.`, equation: 'u = f_req t ≤ 0.7', inputs: [], assumptions: [], provenance: 'conceptual-estimate' });
  const derived = [
    { id: 'ed-pixels', label: 'Pixels per frame', symbol: 'N_px', value: pixels, unit: '1', equation: cameraPixels ? 'camera image width × height' : 'entered image size', inputs: [], provenance: cameraPixels ? 'analytical' : 'user-input' },
    { id: 'ed-custom-ops', label: 'Your model: operations per frame', symbol: 'ops', value: custom.nnOps, unit: '1', equation: 'ops = 2 × MAC', inputs: [], provenance: 'conceptual-estimate' },
  ];
  return { status: 'ok', settings: s, pixels, classes: COMPUTE_CLASSES, table, measured, checks, derived, notes: ['Throughputs are illustrative sustained values for each class, not benchmarks of any product. Measure on your board.'] };
}

export function validateEdge(data) {
  const errors = [];
  if (!data || typeof data !== 'object') return ['modules.ai.edge must be an object'];
  for (const [k, f] of Object.entries(EDGE_FIELDS)) {
    const v = data[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < f.min || v > f.max) errors.push(`modules.ai.edge: ${f.label} must be between ${f.min} and ${f.max}`);
  }
  return errors;
}

export function sanitizeEdge(input) {
  const out = defaultEdge();
  if (!input || typeof input !== 'object') return out;
  for (const [k, f] of Object.entries(EDGE_FIELDS)) {
    const v = input[k];
    if (typeof v === 'number' && Number.isFinite(v) && v >= f.min && v <= f.max) out[k] = v;
  }
  return out;
}
