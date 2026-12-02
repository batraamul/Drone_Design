/**
 * Safe reinforcement-learning exercise (Build 9, simulation only). See
 * docs/engineering-models.md §23.
 *
 * Gridworld: a drone flies from the take-off pad to a charging pad. Some cells are no-fly
 * (geofence); entering one ends the episode with a penalty and counts as a violation. Wind
 * drifts the drone one extra cell east with probability p_w.
 * Rewards: −1 per step, +20 at the pad, −20 for a geofence violation; at most 60 steps.
 *
 * Agents (tabular Q-learning, ε-greedy with ε decaying linearly from ε₀ to 0.02):
 *   Q(s,a) ← Q(s,a) + α [r + γ max_a' Q(s',a') − Q(s,a)]
 *   1. Unshielded: may try any action while it learns.
 *   2. Shielded: a safety shield, built from the known map and wind model, removes every
 *      action that could end in a no-fly cell (including after a wind drift). Learning then
 *      happens only among safe actions, so no violations occur during training.
 * Reference: value iteration on the same model gives the optimal policy and success rate.
 * Nothing learned here is ever connected to an aircraft.
 */
import { createRandom } from './random.js';

export const RL_FIELDS = Object.freeze({
  episodes: { label: 'Training episodes', symbol: 'N_e', unit: '1', displayUnits: ['1'], min: 10, max: 5000, integer: true },
  alpha: { label: 'Learning rate', symbol: 'α', unit: '1', displayUnits: ['1'], min: 0.01, max: 1 },
  gamma: { label: 'Discount factor', symbol: 'γ', unit: '1', displayUnits: ['1'], min: 0.5, max: 0.999 },
  epsilon: { label: 'Initial exploration', symbol: 'ε₀', unit: '1', displayUnits: ['1', '%'], min: 0, max: 1 },
  wind: { label: 'Wind drift probability (east)', symbol: 'p_w', unit: '1', displayUnits: ['1', '%'], min: 0, max: 0.5 },
});
export const DEFAULT_RL = Object.freeze({ episodes: 600, alpha: 0.3, gamma: 0.95, epsilon: 0.5, wind: 0.15, seed: 8 });
export const defaultRl = () => ({ ...DEFAULT_RL });

/** 10 × 7 map: S take-off, G charging pad, # no-fly. Row 0 is the top (north). */
export const GRID = Object.freeze([
  '..........',
  '..##....G.',
  '..##..###.',
  '......###.',
  '.#........',
  '.#..##....',
  'S...##....',
]);
export const ACTIONS = Object.freeze([
  { id: 'N', dx: 0, dy: -1, arrow: '↑' },
  { id: 'E', dx: 1, dy: 0, arrow: '→' },
  { id: 'S', dx: 0, dy: 1, arrow: '↓' },
  { id: 'W', dx: -1, dy: 0, arrow: '←' },
]);
const STEP = -1;
const GOAL = 20;
const CRASH = -20;
const MAX_STEPS = 60;

export function makeWorld(grid = GRID) {
  const h = grid.length;
  const w = grid[0].length;
  let start = 0;
  let goal = 0;
  const blocked = new Uint8Array(w * h);
  grid.forEach((row, y) => [...row].forEach((ch, x) => {
    const s = y * w + x;
    if (ch === '#') blocked[s] = 1;
    if (ch === 'S') start = s;
    if (ch === 'G') goal = s;
  }));
  return { w, h, start, goal, blocked };
}

const clampMove = (world, s, dx, dy) => {
  const x = Math.min(world.w - 1, Math.max(0, (s % world.w) + dx));
  const y = Math.min(world.h - 1, Math.max(0, Math.floor(s / world.w) + dy));
  return y * world.w + x;
};

/** Possible outcomes of action a in state s: [{ s', p }]. */
export function outcomes(world, s, a, wind) {
  const A = ACTIONS[a];
  const base = clampMove(world, s, A.dx, A.dy);
  if (wind <= 0 || world.blocked[base] || base === world.goal) return [{ s: base, p: 1 }];
  const drift = clampMove(world, base, 1, 0);
  return drift === base ? [{ s: base, p: 1 }] : [{ s: base, p: 1 - wind }, { s: drift, p: wind }];
}

/** Actions the safety shield allows in state s (none of their outcomes is a no-fly cell). */
export function safeActions(world, s, wind) {
  const ok = ACTIONS.map((_, a) => a).filter((a) => outcomes(world, s, a, wind).every((o) => !world.blocked[o.s]));
  return ok.length ? ok : ACTIONS.map((_, a) => a);
}

const reward = (world, s2) => (world.blocked[s2] ? CRASH : s2 === world.goal ? GOAL : STEP);
const terminal = (world, s) => world.blocked[s] === 1 || s === world.goal;

/** Value iteration: the optimal values and policy for the known model. */
export function valueIteration(world, { gamma = 0.95, wind = 0.15, tol = 1e-9 } = {}) {
  const n = world.w * world.h;
  const V = new Float64Array(n);
  const policy = new Int8Array(n).fill(-1);
  for (let sweep = 0; sweep < 1000; sweep++) {
    let delta = 0;
    for (let s = 0; s < n; s++) {
      if (terminal(world, s)) continue;
      let best = -Infinity, arg = 0;
      for (let a = 0; a < ACTIONS.length; a++) {
        const v = outcomes(world, s, a, wind).reduce((acc, o) => acc + o.p * (reward(world, o.s) + (terminal(world, o.s) ? 0 : gamma * V[o.s])), 0);
        if (v > best) { best = v; arg = a; }
      }
      delta = Math.max(delta, Math.abs(best - V[s]));
      V[s] = best;
      policy[s] = arg;
    }
    if (delta < tol) break;
  }
  return { V, policy };
}

function step(world, s, a, wind, rng) {
  const outs = outcomes(world, s, a, wind);
  const s2 = outs.length === 1 || rng.uniform() >= outs[1].p ? outs[0].s : outs[1].s;
  return { s2, r: reward(world, s2), done: terminal(world, s2) };
}

/** Tabular Q-learning, with or without the safety shield. */
export function qLearning(world, settings = DEFAULT_RL, { shield = false } = {}) {
  const s = { ...DEFAULT_RL, ...settings };
  const rng = createRandom(s.seed + (shield ? 1 : 0));
  const n = world.w * world.h;
  const Q = Array.from({ length: n }, () => new Float64Array(ACTIONS.length));
  const allowed = Array.from({ length: n }, (_, st) => (shield ? safeActions(world, st, s.wind) : ACTIONS.map((_, a) => a)));
  const curve = [];
  let violations = 0;
  let successes = 0;
  for (let ep = 0; ep < s.episodes; ep++) {
    const eps = Math.max(0.02, s.epsilon * (1 - ep / Math.max(1, s.episodes - 1)));
    let st = world.start;
    let ret = 0;
    let outcome = 'timeout';
    for (let t = 0; t < MAX_STEPS; t++) {
      const acts = allowed[st];
      const a = rng.uniform() < eps ? acts[Math.floor(rng.uniform() * acts.length)] : acts.reduce((b, x) => (Q[st][x] > Q[st][b] ? x : b), acts[0]);
      const { s2, r, done } = step(world, st, a, s.wind, rng);
      const target = done ? r : r + s.gamma * Math.max(...allowed[s2].map((x) => Q[s2][x]));
      Q[st][a] += s.alpha * (target - Q[st][a]);
      ret += r;
      st = s2;
      if (done) { outcome = world.blocked[s2] ? 'violation' : 'goal'; break; }
    }
    if (outcome === 'violation') violations++;
    if (outcome === 'goal') successes++;
    curve.push({ episode: ep + 1, return: ret, violations, outcome });
  }
  const policy = Array.from({ length: n }, (_, st) => (terminal(world, st) ? -1 : allowed[st].reduce((b, x) => (Q[st][x] > Q[st][b] ? x : b), allowed[st][0])));
  return { Q, policy, curve, violations, successes };
}

/** Run a fixed policy many times (no learning) to measure success and violations. */
export function evaluatePolicy(world, policy, { wind = 0.15, runs = 400, seed = 99 } = {}) {
  const rng = createRandom(seed);
  let goal = 0, crash = 0, steps = 0, ret = 0;
  for (let k = 0; k < runs; k++) {
    let st = world.start;
    for (let t = 0; t < MAX_STEPS; t++) {
      const { s2, r, done } = step(world, st, Math.max(0, policy[st]), wind, rng);
      ret += r;
      steps++;
      st = s2;
      if (done) { if (world.blocked[s2]) crash++; else goal++; break; }
    }
  }
  return { success: goal / runs, violation: crash / runs, meanReturn: ret / runs, meanSteps: steps / runs };
}

/** Greedy route (most likely path, ignoring wind) for drawing. */
export function greedyRoute(world, policy) {
  const route = [world.start];
  let st = world.start;
  for (let t = 0; t < MAX_STEPS && !terminal(world, st) && policy[st] >= 0; t++) {
    st = clampMove(world, st, ACTIONS[policy[st]].dx, ACTIONS[policy[st]].dy);
    route.push(st);
  }
  return route;
}

const q = (symbol, label, value, unit, displayUnit) => ({ symbol, label, value, unit, ...(displayUnit ? { displayUnit } : {}) });

export function analyseRl(rl = DEFAULT_RL) {
  const s = { ...DEFAULT_RL, ...(rl ?? {}) };
  const world = makeWorld();
  const optimal = valueIteration(world, { gamma: s.gamma, wind: s.wind });
  const plain = qLearning(world, s, { shield: false });
  const shielded = qLearning(world, s, { shield: true });
  const evalOpt = evaluatePolicy(world, optimal.policy, { wind: s.wind, seed: s.seed + 5 });
  const evalPlain = evaluatePolicy(world, plain.policy, { wind: s.wind, seed: s.seed + 5 });
  const evalShield = evaluatePolicy(world, shielded.policy, { wind: s.wind, seed: s.seed + 5 });
  const sim = 'simulation';
  const derived = [
    { id: 'rl-viol-plain', label: 'Geofence violations while learning (no shield)', symbol: 'n_v', value: plain.violations, unit: '1', equation: 'count of episodes ending in a no-fly cell', inputs: [q('N_e', 'Episodes', s.episodes, '1')], provenance: sim },
    { id: 'rl-viol-shield', label: 'Geofence violations while learning (shielded)', symbol: 'n_v,s', value: shielded.violations, unit: '1', equation: 'actions that could enter a no-fly cell are removed', inputs: [], provenance: sim },
    { id: 'rl-success-plain', label: 'Learned policy reaches the pad (no shield)', symbol: 'P_s', value: evalPlain.success, unit: '1', displayUnit: '%', equation: 'share of 400 test flights', inputs: [], provenance: sim },
    { id: 'rl-success-shield', label: 'Learned policy reaches the pad (shielded)', symbol: 'P_s,s', value: evalShield.success, unit: '1', displayUnit: '%', equation: 'share of 400 test flights', inputs: [], provenance: sim },
    { id: 'rl-success-opt', label: 'Optimal policy reaches the pad (value iteration)', symbol: 'P_s*', value: evalOpt.success, unit: '1', displayUnit: '%', equation: 'V(s) = max_a Σ p (r + γ V(s′))', inputs: [q('γ', 'Discount', s.gamma, '1'), q('p_w', 'Wind drift', s.wind, '1', '%')], provenance: sim },
  ];
  const checks = [];
  if (plain.violations > 0) checks.push({ id: 'RL-SAFE-001', severity: 'info', title: 'Learning by trial and error breaks the geofence', message: `The unshielded agent flew into a no-fly cell in ${plain.violations} of ${s.episodes} training episodes. The shielded agent: ${shielded.violations}. This is why learning-based control is trained in simulation, with a safety layer, and never on a real aircraft.`, equation: '', inputs: [], assumptions: [], provenance: sim });
  if (evalShield.success < 0.9 * evalOpt.success) checks.push({ id: 'RL-TRAIN-001', severity: 'info', title: 'Not trained enough yet', message: 'The shielded agent reaches the pad less often than the optimal policy. Train for more episodes or explore more at the start.', equation: '', inputs: [], assumptions: [], provenance: sim });
  return { status: 'ok', settings: s, world, optimal, plain, shielded, evaluation: { optimal: evalOpt, plain: evalPlain, shielded: evalShield }, routes: { optimal: greedyRoute(world, optimal.policy), plain: greedyRoute(world, plain.policy), shielded: greedyRoute(world, shielded.policy) }, checks, derived, notes: ['A teaching gridworld; no learned policy is ever connected to an aircraft.'] };
}

export function validateRl(data) {
  const errors = [];
  if (!data || typeof data !== 'object') return ['modules.ai.rl must be an object'];
  for (const [k, f] of Object.entries(RL_FIELDS)) {
    const v = data[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < f.min || v > f.max || (f.integer && !Number.isInteger(v))) errors.push(`modules.ai.rl: ${f.label} must be between ${f.min} and ${f.max}`);
  }
  if (!Number.isInteger(data.seed) || data.seed < 0 || data.seed > 2 ** 31) errors.push('modules.ai.rl.seed must be a non-negative integer');
  return errors;
}

export function sanitizeRl(input) {
  const out = defaultRl();
  if (!input || typeof input !== 'object') return out;
  for (const [k, f] of Object.entries(RL_FIELDS)) {
    const v = input[k];
    if (typeof v === 'number' && Number.isFinite(v) && v >= f.min && v <= f.max && (!f.integer || Number.isInteger(v))) out[k] = v;
  }
  if (Number.isInteger(input.seed) && input.seed >= 0 && input.seed <= 2 ** 31) out.seed = input.seed;
  return out;
}
