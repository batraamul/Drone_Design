/**
 * A small multilayer perceptron (Build 9), written out in full so every step can be read:
 * seeded Xavier initialisation, tanh hidden layers, sigmoid output, binary cross-entropy,
 * mini-batch Adam. No external libraries and no downloaded weights: the network is trained
 * in the browser on simulated data. See docs/engineering-models.md §21.
 *
 *   forward:   a₀ = x;  z_l = W_l a_{l−1} + b_l;  a_l = tanh(z_l) (hidden),  ŷ = σ(z_L)
 *   loss:      L = −[y ln ŷ + (1 − y) ln(1 − ŷ)]
 *   backward:  δ_L = ŷ − y;  δ_l = (W_{l+1}ᵀ δ_{l+1}) ⊙ (1 − a_l²);  ∂L/∂W_l = δ_l a_{l−1}ᵀ
 *   Adam:      m = β₁m + (1−β₁)g;  v = β₂v + (1−β₂)g²;  θ −= η m̂ / (√v̂ + ε)
 */
import { createRandom } from './random.js';

const sigmoid = (z) => (z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)));

export function createMlp(sizes, { seed = 1 } = {}) {
  const rng = createRandom(seed);
  const layers = [];
  for (let l = 1; l < sizes.length; l++) {
    const nIn = sizes[l - 1];
    const nOut = sizes[l];
    const scale = Math.sqrt(2 / (nIn + nOut));
    layers.push({ W: Array.from({ length: nOut }, () => Array.from({ length: nIn }, () => rng.gaussian(scale))), b: new Array(nOut).fill(0) });
  }
  return { sizes: [...sizes], layers };
}

export const parameterCount = (net) => net.layers.reduce((s, L) => s + L.W.length * L.W[0].length + L.b.length, 0);
export const multiplyAccumulates = (net) => net.layers.reduce((s, L) => s + L.W.length * L.W[0].length, 0);

/** Forward pass; returns activations of every layer (last = probability). */
export function forward(net, x) {
  const acts = [x];
  let a = x;
  net.layers.forEach((L, li) => {
    const last = li === net.layers.length - 1;
    a = L.W.map((row, j) => {
      let z = L.b[j];
      for (let k = 0; k < row.length; k++) z += row[k] * a[k];
      return last ? sigmoid(z) : Math.tanh(z);
    });
    acts.push(a);
  });
  return acts;
}
export const predict = (net, x) => forward(net, x).at(-1)[0];

/** Feature standardisation fitted on training data. */
export function fitScaler(X) {
  const n = X.length;
  const d = X[0].length;
  const mean = Array.from({ length: d }, (_, j) => X.reduce((s, x) => s + x[j], 0) / n);
  const std = Array.from({ length: d }, (_, j) => Math.sqrt(X.reduce((s, x) => s + (x[j] - mean[j]) ** 2, 0) / n) || 1);
  return { mean, std, apply: (x) => x.map((v, j) => (v - mean[j]) / std[j]) };
}

const bce = (p, y) => -(y * Math.log(Math.max(p, 1e-12)) + (1 - y) * Math.log(Math.max(1 - p, 1e-12)));

/**
 * Train with mini-batch Adam. `weightPositive` scales the loss of positive examples (for
 * unbalanced data). Returns the per-epoch training and validation loss and accuracy.
 */
export function train(net, data, { epochs = 60, batch = 32, lr = 0.01, seed = 1, validation = null, weightPositive = 1 } = {}) {
  const rng = createRandom(seed + 77);
  const adam = net.layers.map((L) => ({ mW: L.W.map((r) => r.map(() => 0)), vW: L.W.map((r) => r.map(() => 0)), mb: L.b.map(() => 0), vb: L.b.map(() => 0) }));
  const b1 = 0.9;
  const b2 = 0.999;
  let step = 0;
  const history = [];
  const order = data.map((_, i) => i);
  const evaluate = (set) => {
    if (!set?.length) return { loss: NaN, accuracy: NaN };
    let loss = 0;
    let ok = 0;
    for (const { x, y } of set) {
      const p = predict(net, x);
      loss += bce(p, y);
      if ((p >= 0.5 ? 1 : 0) === y) ok++;
    }
    return { loss: loss / set.length, accuracy: ok / set.length };
  };
  for (let epoch = 0; epoch < epochs; epoch++) {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng.uniform() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (let start = 0; start < order.length; start += batch) {
      const idx = order.slice(start, start + batch);
      const gW = net.layers.map((L) => L.W.map((r) => r.map(() => 0)));
      const gb = net.layers.map((L) => L.b.map(() => 0));
      for (const i of idx) {
        const { x, y } = data[i];
        const acts = forward(net, x);
        const w = y === 1 ? weightPositive : 1;
        let delta = [w * (acts.at(-1)[0] - y)];
        for (let l = net.layers.length - 1; l >= 0; l--) {
          const aPrev = acts[l];
          for (let j = 0; j < delta.length; j++) {
            gb[l][j] += delta[j];
            for (let k = 0; k < aPrev.length; k++) gW[l][j][k] += delta[j] * aPrev[k];
          }
          if (l > 0) {
            const W = net.layers[l].W;
            delta = aPrev.map((a, k) => {
              let s = 0;
              for (let j = 0; j < delta.length; j++) s += W[j][k] * delta[j];
              return s * (1 - a * a);
            });
          }
        }
      }
      step++;
      const c1 = 1 - b1 ** step;
      const c2 = 1 - b2 ** step;
      net.layers.forEach((L, l) => {
        const A = adam[l];
        for (let j = 0; j < L.W.length; j++) {
          for (let k = 0; k < L.W[j].length; k++) {
            const g = gW[l][j][k] / idx.length;
            A.mW[j][k] = b1 * A.mW[j][k] + (1 - b1) * g;
            A.vW[j][k] = b2 * A.vW[j][k] + (1 - b2) * g * g;
            L.W[j][k] -= (lr * (A.mW[j][k] / c1)) / (Math.sqrt(A.vW[j][k] / c2) + 1e-8);
          }
          const g = gb[l][j] / idx.length;
          A.mb[j] = b1 * A.mb[j] + (1 - b1) * g;
          A.vb[j] = b2 * A.vb[j] + (1 - b2) * g * g;
          L.b[j] -= (lr * (A.mb[j] / c1)) / (Math.sqrt(A.vb[j] / c2) + 1e-8);
        }
      });
    }
    const tr = evaluate(data);
    const va = evaluate(validation);
    history.push({ epoch: epoch + 1, trainLoss: tr.loss, trainAccuracy: tr.accuracy, valLoss: va.loss, valAccuracy: va.accuracy });
  }
  return history;
}
