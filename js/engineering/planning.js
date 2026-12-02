/**
 * Path planning laboratory (Build 9, simulation only): route from take-off to the start of a
 * survey around no-fly zones. See docs/engineering-models.md §22.
 *
 * Map: a rectangle with circular no-fly zones (seeded), each enlarged by a safety buffer.
 * Grid planners on an 8-connected occupancy grid of cell size Δ (a cell is blocked if its
 * centre lies inside an enlarged zone):
 *   Dijkstra: g(n) = cost so far;  A*: f(n) = g(n) + h(n), octile heuristic
 *     h = Δ (max(dx,dy) + (√2 − 1) min(dx,dy))  (admissible, so A* is optimal on the grid)
 *   both are then shortened by line-of-sight smoothing (string pulling).
 * Sampling planners in continuous space:
 *   RRT: random sample (goal with probability 0.1), extend the nearest node by ≤ step, keep the
 *        edge if it misses every zone; stop at the goal.
 *   RRT*: as RRT, but choose the cheapest parent within radius r = min(γ √(ln n / n), step·3)
 *         and rewire neighbours through the new node.
 * All planners are deterministic for a given seed. Nothing here commands an aircraft.
 */
import { createRandom } from './random.js';

export const PLANNING_FIELDS = Object.freeze({
  width: { label: 'Map width', symbol: 'W', unit: 'm', displayUnits: ['m', 'km'], min: 100, max: 20000 },
  height: { label: 'Map height', symbol: 'H', unit: 'm', displayUnits: ['m', 'km'], min: 100, max: 20000 },
  zones: { label: 'No-fly zones', symbol: 'n_z', unit: '1', displayUnits: ['1'], min: 0, max: 40, integer: true },
  zoneRadius: { label: 'Typical zone radius', symbol: 'r_z', unit: 'm', displayUnits: ['m'], min: 5, max: 5000 },
  buffer: { label: 'Safety buffer around zones', symbol: 'b', unit: 'm', displayUnits: ['m'], min: 0, max: 1000 },
  cell: { label: 'Grid cell size', symbol: 'Δ', unit: 'm', displayUnits: ['m'], min: 1, max: 500 },
  rrtStep: { label: 'RRT step length', symbol: 'ε', unit: 'm', displayUnits: ['m'], min: 1, max: 2000 },
  rrtIterations: { label: 'RRT sample budget', symbol: 'N', unit: '1', displayUnits: ['1'], min: 100, max: 20000, integer: true },
});
export const DEFAULT_PLANNING = Object.freeze({ width: 1200, height: 800, zones: 9, zoneRadius: 90, buffer: 20, cell: 10, rrtStep: 40, rrtIterations: 4000, seed: 3 });
export const defaultPlanning = () => ({ ...DEFAULT_PLANNING });

/** No-fly zones that keep start and goal free. */
export function makeMap(settings = DEFAULT_PLANNING) {
  const s = { ...DEFAULT_PLANNING, ...settings };
  const rng = createRandom(s.seed);
  const start = { x: 0.06 * s.width, y: 0.08 * s.height };
  const goal = { x: 0.94 * s.width, y: 0.92 * s.height };
  const zones = [];
  let tries = 0;
  while (zones.length < s.zones && tries++ < 500) {
    const r = s.zoneRadius * (0.6 + 0.8 * rng.uniform());
    const z = { x: rng.range(0, s.width), y: rng.range(0, s.height), r };
    const clear = (p) => Math.hypot(p.x - z.x, p.y - z.y) > z.r + s.buffer + 2 * s.cell;
    if (!clear(start) || !clear(goal)) continue;
    // Keep the zone only if a route still exists (checked on a coarse 80 × 80 grid).
    const trial = { width: s.width, height: s.height, start, goal, zones: [...zones, z], buffer: s.buffer };
    if (gridSearch(trial, Math.max(s.width, s.height) / 80).found) zones.push(z);
  }
  return { width: s.width, height: s.height, start, goal, zones, buffer: s.buffer };
}

const inZone = (map, x, y) => map.zones.some((z) => Math.hypot(x - z.x, y - z.y) <= z.r + map.buffer);
const outside = (map, x, y) => x < 0 || y < 0 || x > map.width || y > map.height;

/** True if the straight segment a→b misses every enlarged zone and stays on the map. */
export function segmentFree(map, a, b) {
  if (outside(map, a.x, a.y) || outside(map, b.x, b.y)) return false;
  const dx = b.x - a.x, dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  return map.zones.every((z) => {
    const t = L2 ? Math.max(0, Math.min(1, ((z.x - a.x) * dx + (z.y - a.y) * dy) / L2)) : 0;
    return Math.hypot(a.x + t * dx - z.x, a.y + t * dy - z.y) > z.r + map.buffer;
  });
}

export const pathLength = (path) => path.reduce((s, p, i) => (i ? s + Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y) : 0), 0);

/** Binary min-heap keyed by priority. */
class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(item, key) {
    const a = this.a;
    a.push({ item, key });
    let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p].key <= a[i].key) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l].key < a[m].key) m = l;
        if (r < a.length && a[r].key < a[m].key) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top.item;
  }
}

/** Grid search: A* with the octile heuristic, or Dijkstra when `heuristic` is false. */
export function gridSearch(map, cell, { heuristic = true } = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const nx = Math.max(2, Math.round(map.width / cell)), ny = Math.max(2, Math.round(map.height / cell));
  const cx = map.width / nx, cy = map.height / ny;
  const blocked = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) blocked[j * nx + i] = inZone(map, (i + 0.5) * cx, (j + 0.5) * cy) ? 1 : 0;
  const toCell = (p) => Math.min(ny - 1, Math.floor(p.y / cy)) * nx + Math.min(nx - 1, Math.floor(p.x / cx));
  const s = toCell(map.start), g = toCell(map.goal);
  const gi = g % nx, gj = (g / nx) | 0;
  const h = (k) => {
    if (!heuristic) return 0;
    const dx = Math.abs((k % nx) - gi) * cx, dy = Math.abs(((k / nx) | 0) - gj) * cy;
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  };
  const cost = new Float64Array(nx * ny).fill(Infinity);
  const parent = new Int32Array(nx * ny).fill(-1);
  const closed = new Uint8Array(nx * ny);
  const heap = new Heap();
  cost[s] = 0;
  heap.push(s, h(s));
  let expanded = 0;
  const steps = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (heap.size) {
    const k = heap.pop();
    if (closed[k]) continue;
    closed[k] = 1;
    expanded++;
    if (k === g) break;
    const i = k % nx, j = (k / nx) | 0;
    for (const [di, dj] of steps) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
      const n = jj * nx + ii;
      if (blocked[n] || closed[n]) continue;
      if (di && dj && (blocked[j * nx + ii] || blocked[jj * nx + i])) continue; // no corner cutting
      const c = cost[k] + Math.hypot(di * cx, dj * cy);
      if (c < cost[n]) { cost[n] = c; parent[n] = k; heap.push(n, c + h(n)); }
    }
  }
  const time = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
  if (!Number.isFinite(cost[g])) return { found: false, path: [], length: Infinity, expanded, time, grid: { nx, ny, cx, cy, blocked, closed } };
  const cells = [];
  for (let k = g; k !== -1; k = parent[k]) cells.push(k);
  cells.reverse();
  const path = cells.map((k, idx) => (idx === 0 ? map.start : idx === cells.length - 1 ? map.goal : { x: ((k % nx) + 0.5) * cx, y: (((k / nx) | 0) + 0.5) * cy }));
  return { found: true, path, length: pathLength(path), cost: cost[g], expanded, time, grid: { nx, ny, cx, cy, blocked, closed } };
}

/** Line-of-sight shortcutting ("string pulling"). */
export function smoothPath(map, path) {
  if (path.length < 3) return path.slice();
  const out = [path[0]];
  let i = 0;
  while (i < path.length - 1) {
    let j = path.length - 1;
    while (j > i + 1 && !segmentFree(map, path[i], path[j])) j--;
    out.push(path[j]);
    i = j;
  }
  return out;
}

/** RRT or RRT* in continuous space. */
export function rrt(map, { step = 40, iterations = 4000, seed = 1, star = false, goalBias = 0.1 } = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const rng = createRandom(seed);
  const nodes = [{ x: map.start.x, y: map.start.y, parent: -1, cost: 0, children: [] }];
  const gamma = 2 * Math.sqrt((map.width * map.height) / Math.PI);
  let goalNode = -1;
  let it = 0;
  for (; it < iterations; it++) {
    const sample = rng.uniform() < goalBias ? map.goal : { x: rng.range(0, map.width), y: rng.range(0, map.height) };
    let near = 0, nd = Infinity;
    for (let k = 0; k < nodes.length; k++) { const dx = nodes[k].x - sample.x, dy = nodes[k].y - sample.y; const d = dx * dx + dy * dy; if (d < nd) { nd = d; near = k; } }
    nd = Math.sqrt(nd);
    const f = nd > step ? step / nd : 1;
    const p = { x: nodes[near].x + (sample.x - nodes[near].x) * f, y: nodes[near].y + (sample.y - nodes[near].y) * f };
    if (!segmentFree(map, nodes[near], p)) continue;
    let parent = near;
    let cost = nodes[near].cost + Math.hypot(p.x - nodes[near].x, p.y - nodes[near].y);
    let neighbours = [];
    if (star) {
      const r = Math.min(gamma * Math.sqrt(Math.log(nodes.length + 1) / (nodes.length + 1)), 3 * step);
      const r2 = r * r;
      for (let k = 0; k < nodes.length; k++) { const dx = nodes[k].x - p.x, dy = nodes[k].y - p.y; if (dx * dx + dy * dy <= r2) neighbours.push(k); }
      for (const k of neighbours) {
        const c = nodes[k].cost + Math.hypot(p.x - nodes[k].x, p.y - nodes[k].y);
        if (c < cost && segmentFree(map, nodes[k], p)) { cost = c; parent = k; }
      }
    }
    nodes.push({ ...p, parent, cost, children: [] });
    const idx = nodes.length - 1;
    nodes[parent].children.push(idx);
    if (star) {
      for (const k of neighbours) {
        const c = cost + Math.hypot(p.x - nodes[k].x, p.y - nodes[k].y);
        if (c + 1e-9 < nodes[k].cost && segmentFree(map, p, nodes[k])) {
          const delta = nodes[k].cost - c;
          const old = nodes[nodes[k].parent].children;
          old.splice(old.indexOf(k), 1);
          nodes[k].parent = idx;
          nodes[idx].children.push(k);
          nodes[k].cost = c;
          // propagate the saving to descendants
          const stack = [...nodes[k].children];
          while (stack.length) {
            const m = stack.pop();
            nodes[m].cost -= delta;
            stack.push(...nodes[m].children);
          }
        }
      }
    }
    const dg = Math.hypot(p.x - map.goal.x, p.y - map.goal.y);
    if (dg <= step && segmentFree(map, p, map.goal)) {
      const c = cost + dg;
      if (goalNode < 0) { nodes.push({ x: map.goal.x, y: map.goal.y, parent: idx, cost: c, children: [] }); goalNode = nodes.length - 1; nodes[idx].children.push(goalNode); if (!star) { it++; break; } }
      else if (c < nodes[goalNode].cost) { const old = nodes[nodes[goalNode].parent].children; old.splice(old.indexOf(goalNode), 1); nodes[goalNode].parent = idx; nodes[idx].children.push(goalNode); nodes[goalNode].cost = c; }
    }
  }
  const time = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
  const edges = nodes.filter((n) => n.parent >= 0).map((n) => [{ x: nodes[n.parent].x, y: nodes[n.parent].y }, { x: n.x, y: n.y }]);
  if (goalNode < 0) return { found: false, path: [], length: Infinity, nodes: nodes.length, iterations: it, edges, time };
  const path = [];
  for (let k = goalNode; k !== -1; k = nodes[k].parent) path.push({ x: nodes[k].x, y: nodes[k].y });
  path.reverse();
  return { found: true, path, length: pathLength(path), nodes: nodes.length, iterations: it, edges, time };
}

const q = (symbol, label, value, unit, displayUnit) => ({ symbol, label, value, unit, ...(displayUnit ? { displayUnit } : {}) });

/** Run all four planners and compare; optional speed (m/s) and power (W) give time and energy. */
export function analysePlanning({ planning, speed = null, power = null }) {
  const s = { ...DEFAULT_PLANNING, ...(planning ?? {}) };
  const map = makeMap(s);
  const straight = Math.hypot(map.goal.x - map.start.x, map.goal.y - map.start.y);
  const astar = gridSearch(map, s.cell, { heuristic: true });
  const dijkstra = gridSearch(map, s.cell, { heuristic: false });
  const smooth = astar.found ? smoothPath(map, astar.path) : [];
  const smoothLength = smooth.length ? pathLength(smooth) : Infinity;
  const basic = rrt(map, { step: s.rrtStep, iterations: s.rrtIterations, seed: s.seed + 1 });
  const star = rrt(map, { step: s.rrtStep, iterations: s.rrtIterations, seed: s.seed + 1, star: true });
  const planners = [
    { id: 'astar', label: 'A* (grid)', ...pick(astar), work: astar.expanded, workLabel: 'cells expanded' },
    { id: 'dijkstra', label: 'Dijkstra (grid)', ...pick(dijkstra), work: dijkstra.expanded, workLabel: 'cells expanded' },
    { id: 'astar-smooth', label: 'A* + line-of-sight smoothing', found: astar.found, path: smooth, length: smoothLength, time: astar.time, work: astar.expanded, workLabel: 'cells expanded' },
    { id: 'rrt', label: 'RRT', ...pick(basic), work: basic.nodes, workLabel: 'tree nodes' },
    { id: 'rrt-star', label: 'RRT*', ...pick(star), work: star.nodes, workLabel: 'tree nodes' },
  ];
  const best = Math.min(...planners.map((p) => p.length));
  const checks = [];
  const derived = [];
  if (!astar.found) checks.push({ id: 'PP-NOPATH-001', severity: 'warning', title: 'No route on the grid', message: 'The no-fly zones close the way, or the grid is too coarse to pass between them. Use a smaller cell size or fewer zones.', equation: '', inputs: [], assumptions: [], provenance: 'simulation' });
  if (astar.found && dijkstra.found && Math.abs(astar.cost - dijkstra.cost) > 1e-6 * astar.cost) checks.push({ id: 'PP-OPT-001', severity: 'error', title: 'A* and Dijkstra disagree', message: 'With an admissible heuristic they must find paths of equal length. This indicates a fault.', equation: '', inputs: [], assumptions: [], provenance: 'simulation' });
  derived.push(
    { id: 'pp-straight', label: 'Straight-line distance', symbol: 'd₀', value: straight, unit: 'm', equation: 'd₀ = |goal − start|', inputs: [], provenance: 'analytical' },
    { id: 'pp-astar', label: 'A* path length (grid)', symbol: 'L_A*', value: astar.length, unit: 'm', equation: 'f = g + h, h = Δ(max + (√2 − 1) min)', inputs: [q('Δ', 'Cell size', s.cell, 'm'), q('n', 'Cells expanded', astar.expanded, '1')], provenance: 'simulation' },
    { id: 'pp-dijkstra', label: 'Dijkstra cells expanded', symbol: 'n_D', value: dijkstra.expanded, unit: '1', equation: 'f = g (no heuristic)', inputs: [], provenance: 'simulation', note: `A* expanded ${astar.expanded} cells for the same path.` },
    { id: 'pp-smooth', label: 'Smoothed A* path length', symbol: 'L_s', value: smoothLength, unit: 'm', equation: 'line-of-sight shortcutting', inputs: [], provenance: 'simulation' },
    { id: 'pp-rrtstar', label: 'RRT* path length', symbol: 'L_RRT*', value: star.length, unit: 'm', equation: 'r = min(γ√(ln n / n), 3ε)', inputs: [q('ε', 'Step', s.rrtStep, 'm'), q('N', 'Samples', s.rrtIterations, '1')], provenance: 'simulation' },
  );
  if (speed > 0 && Number.isFinite(best)) {
    derived.push({ id: 'pp-time', label: 'Transit time on the shortest route', symbol: 't', value: best / speed, unit: 's', displayUnit: 'min', equation: 't = L / V', inputs: [q('V', 'Speed', speed, 'm/s')], provenance: 'analytical' });
    if (power > 0) derived.push({ id: 'pp-energy', label: 'Transit energy on the shortest route', symbol: 'E', value: (power * best) / speed, unit: 'J', displayUnit: 'Wh', equation: 'E = P L / V', inputs: [q('P', 'Power at that speed', power, 'W')], provenance: 'conceptual-estimate' });
  }
  return { status: 'ok', settings: s, map, straight, planners, astar, dijkstra, rrt: basic, rrtStar: star, smooth, best, checks, derived, notes: ['Simulated map. Real no-fly zones come from the official airspace map (in India, Digital Sky); always check them before flying.'] };
}
function pick(r) { return { found: r.found, path: r.path, length: r.length, time: r.time, edges: r.edges }; }

export function validatePlanning(data) {
  const errors = [];
  if (!data || typeof data !== 'object') return ['modules.ai.planning must be an object'];
  for (const [k, f] of Object.entries(PLANNING_FIELDS)) {
    const v = data[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < f.min || v > f.max || (f.integer && !Number.isInteger(v))) errors.push(`modules.ai.planning: ${f.label} must be between ${f.min} and ${f.max}`);
  }
  if (typeof data.width === 'number' && typeof data.cell === 'number' && (data.width / data.cell) * (data.height / data.cell) > 250000) errors.push('modules.ai.planning: the grid has more than 250 000 cells; use a larger cell');
  if (!Number.isInteger(data.seed) || data.seed < 0 || data.seed > 2 ** 31) errors.push('modules.ai.planning.seed must be a non-negative integer');
  return errors;
}

export function sanitizePlanning(input) {
  const out = defaultPlanning();
  if (!input || typeof input !== 'object') return out;
  for (const [k, f] of Object.entries(PLANNING_FIELDS)) {
    const v = input[k];
    if (typeof v === 'number' && Number.isFinite(v) && v >= f.min && v <= f.max && (!f.integer || Number.isInteger(v))) out[k] = v;
  }
  if ((out.width / out.cell) * (out.height / out.cell) > 250000) out.cell = Math.ceil(Math.sqrt((out.width * out.height) / 250000));
  if (Number.isInteger(input.seed) && input.seed >= 0 && input.seed <= 2 ** 31) out.seed = input.seed;
  return out;
}
