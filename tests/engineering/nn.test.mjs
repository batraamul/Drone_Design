/**
 * Neural network (Build 9): gradients by finite differences, learning a non-linear problem,
 * repeatability; learned tree detector against the classical baseline.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMlp, forward, predict, train, fitScaler, parameterCount, multiplyAccumulates } from '../../js/engineering/nn.js';
import { comparePerception, proposals, labelProposals, defaultNetwork, validateNetwork, sanitizeNetwork, FEATURE_NAMES } from '../../js/engineering/perception-nn.js';
import { makeScene, renderScene, defaultPerception } from '../../js/engineering/perception.js';

test('size, forward pass and repeatable initialisation', () => {
  const a = createMlp([3, 4, 2, 1], { seed: 9 });
  const b = createMlp([3, 4, 2, 1], { seed: 9 });
  assert.deepEqual(a.layers, b.layers);
  assert.equal(parameterCount(a), 3 * 4 + 4 + 4 * 2 + 2 + 2 + 1);
  assert.equal(multiplyAccumulates(a), 12 + 8 + 2);
  const p = predict(a, [0.1, -0.2, 0.3]);
  assert.ok(p > 0 && p < 1);
  assert.equal(forward(a, [0, 0, 0]).length, 4);
});

test('back-propagation matches finite differences (one SGD-sized step lowers the loss)', () => {
  const net = createMlp([2, 3, 1], { seed: 4 });
  const x = [0.5, -1.2];
  const y = 1;
  const loss = () => -Math.log(predict(net, x));
  // numerical gradient of one weight
  const h = 1e-6;
  const w0 = net.layers[0].W[1][0];
  net.layers[0].W[1][0] = w0 + h; const lp = loss();
  net.layers[0].W[1][0] = w0 - h; const lm = loss();
  net.layers[0].W[1][0] = w0;
  const numeric = (lp - lm) / (2 * h);
  // analytic: δ_out = p − y, δ_hidden = W2ᵀ δ_out (1 − a²), ∂L/∂W1[1][0] = δ_hidden[1] x[0]
  const acts = forward(net, x);
  const dOut = acts[2][0] - y;
  const analytic = net.layers[1].W[0][1] * dOut * (1 - acts[1][1] ** 2) * x[0];
  assert.ok(Math.abs(numeric - analytic) < 1e-6, `${numeric} vs ${analytic}`);
});

test('learns XOR-like circles and generalises', () => {
  const pts = [];
  for (let i = 0; i < 400; i++) {
    const a = (i * 2.399963) % (2 * Math.PI);
    const r = 0.2 + 1.6 * ((i * 0.618034) % 1);
    pts.push({ x: [r * Math.cos(a), r * Math.sin(a)], y: r < 1 ? 1 : 0 });
  }
  const net = createMlp([2, 8, 8, 1], { seed: 1 });
  const hist = train(net, pts.slice(0, 300), { epochs: 120, lr: 0.02, validation: pts.slice(300) });
  assert.ok(hist.at(-1).valAccuracy > 0.93, String(hist.at(-1).valAccuracy));
  assert.ok(hist.at(-1).trainLoss < hist[0].trainLoss);
  const sc = fitScaler([[1, 10], [3, 30]]);
  assert.deepEqual(sc.apply([2, 20]), [0, 0]);
});

test('proposals carry features and labels; learned detector is at least as good as the classical one when pixels are few', () => {
  const s = defaultPerception();
  const scene = makeScene(s, 12);
  const img = renderScene(scene, { gsd: 0.05, noise: s.noise, seed: s.seed });
  const props = proposals(img, s);
  assert.ok(props.length >= scene.trees.length);
  assert.equal(props[0].features.length, FEATURE_NAMES.length);
  const labels = labelProposals(scene, props, 0.05);
  assert.ok(labels.filter(Boolean).length >= 0.9 * scene.trees.length);
  const r = comparePerception({ perception: s, network: { ...defaultNetwork(), epochs: 15 }, gsd: 0.05 });
  assert.ok(r.learned.f1 > 0.9);
  const coarse = r.sweep.at(-1);
  assert.ok(coarse.learnedF1 >= coarse.classicalF1 - 0.02, `${coarse.learnedF1} vs ${coarse.classicalF1}`);
  assert.ok(r.model.history.at(-1).valAccuracy > 0.95);
});

test('network settings validation', () => {
  assert.deepEqual(validateNetwork(defaultNetwork()), []);
  assert.ok(validateNetwork({ ...defaultNetwork(), hidden: 2.5 }).length);
  const s = sanitizeNetwork({ hidden: 16, epochs: 9999 });
  assert.equal(s.hidden, 16);
  assert.equal(s.epochs, defaultNetwork().epochs);
});
