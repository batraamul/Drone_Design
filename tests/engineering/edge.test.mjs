/**
 * Edge estimates (Build 9): operations, latency and the CPU/accelerator split.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyseEdge, workloads, COMPUTE_CLASSES, defaultEdge, validateEdge, sanitizeEdge } from '../../js/engineering/edge.js';

test('latency = CPU ops / CPU rate + NN ops / accelerator rate', () => {
  const r = analyseEdge({ edge: { gmac: 1, rate: 10, megapixels: 1 } });
  const custom = r.table.find((w) => w.id === 'custom');
  COMPUTE_CLASSES.forEach((c, i) => assert.ok(Math.abs(custom.classes[i].latency - 2e9 / (c.gops * 1e9)) < 1e-12));
  const classical = r.table.find((w) => w.id === 'classical');
  COMPUTE_CLASSES.forEach((c, i) => assert.ok(Math.abs(classical.classes[i].latency - 15e6 / (c.cpuGops * 1e9)) < 1e-12));
  assert.equal(workloads({ pixels: 100, gmac: 0.5 }).find((w) => w.id === 'custom').nnOps, 1e9);
});

test('a too-large model is flagged; camera pixels are used', () => {
  assert.ok(analyseEdge({ edge: { gmac: 900, rate: 60, megapixels: 1 } }).checks.some((c) => c.id === 'EDGE-RATE-001'));
  assert.equal(analyseEdge({ edge: defaultEdge(), cameraPixels: 640 * 512 }).pixels, 640 * 512);
  assert.deepEqual(validateEdge(defaultEdge()), []);
  assert.equal(sanitizeEdge({ rate: 1e6 }).rate, defaultEdge().rate);
});
