/**
 * Safe reinforcement learning (Build 9): model, shield, value iteration and Q-learning.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld, outcomes, safeActions, valueIteration, qLearning, evaluatePolicy, analyseRl, DEFAULT_RL, defaultRl, validateRl, sanitizeRl } from '../../js/engineering/rl.js';

test('transition model sums to one and wind drifts east', () => {
  const w = makeWorld();
  for (let s = 0; s < w.w * w.h; s++) for (let a = 0; a < 4; a++) {
    const o = outcomes(w, s, a, 0.2);
    assert.ok(Math.abs(o.reduce((x, y) => x + y.p, 0) - 1) < 1e-12);
  }
  const o = outcomes(w, w.start, 0, 0.2);
  assert.equal(o.length, 2);
  assert.equal(o[1].s, o[0].s + 1);
});

test('the shield never allows an action that can reach a no-fly cell', () => {
  const w = makeWorld();
  for (let s = 0; s < w.w * w.h; s++) {
    if (w.blocked[s]) continue;
    const acts = safeActions(w, s, 0.15);
    const unsafe = [0, 1, 2, 3].filter((a) => outcomes(w, s, a, 0.15).some((o) => w.blocked[o.s]));
    if (unsafe.length < 4) for (const a of acts) assert.ok(!unsafe.includes(a));
  }
});

test('value iteration solves the gridworld; shielded learning has no violations and learns it', () => {
  const w = makeWorld();
  const vi = valueIteration(w, { gamma: 0.95, wind: 0.15 });
  assert.equal(evaluatePolicy(w, vi.policy, { wind: 0.15 }).success, 1);
  const plain = qLearning(w, DEFAULT_RL);
  const shield = qLearning(w, DEFAULT_RL, { shield: true });
  assert.equal(shield.violations, 0);
  assert.ok(plain.violations > 10);
  assert.ok(evaluatePolicy(w, shield.policy, { wind: 0.15 }).success > 0.95);
  const a = analyseRl(defaultRl());
  const b = analyseRl(defaultRl());
  assert.equal(a.plain.violations, b.plain.violations);
  assert.ok(a.checks.some((c) => c.id === 'RL-SAFE-001'));
});

test('validation and sanitising', () => {
  assert.deepEqual(validateRl(defaultRl()), []);
  assert.ok(validateRl({ ...defaultRl(), gamma: 2 }).length);
  assert.equal(sanitizeRl({ episodes: 50 }).episodes, 50);
});
