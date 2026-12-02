/**
 * Path planning (Build 9): optimality and consistency of the planners on simulated maps.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeMap, gridSearch, smoothPath, rrt, segmentFree, pathLength, analysePlanning, DEFAULT_PLANNING, defaultPlanning, validatePlanning, sanitizePlanning } from '../../js/engineering/planning.js';

test('empty map: A* goes straight (octile), smoothing gives the straight line, RRT* close to it', () => {
  const map = { width: 1000, height: 1000, start: { x: 50, y: 50 }, goal: { x: 950, y: 950 }, zones: [], buffer: 0 };
  const a = gridSearch(map, 10);
  assert.ok(a.found);
  const s = smoothPath(map, a.path);
  assert.equal(s.length, 2);
  assert.ok(Math.abs(pathLength(s) - Math.hypot(900, 900)) < 1e-9);
  const r = rrt(map, { step: 50, iterations: 3000, seed: 2, star: true });
  assert.ok(r.found && r.length < 1.05 * Math.hypot(900, 900));
});

test('A* and Dijkstra agree on cost; A* expands fewer cells; paths avoid every zone', () => {
  for (const seed of [1, 3, 7]) {
    const map = makeMap({ ...DEFAULT_PLANNING, seed });
    const a = gridSearch(map, 10);
    const d = gridSearch(map, 10, { heuristic: false });
    assert.ok(a.found && d.found);
    assert.ok(Math.abs(a.cost - d.cost) < 1e-6 * a.cost);
    assert.ok(a.expanded < d.expanded);
    const s = smoothPath(map, a.path);
    for (let i = 1; i < s.length; i++) assert.ok(segmentFree(map, s[i - 1], s[i]));
    assert.ok(pathLength(s) <= a.length + 1e-9);
  }
});

test('segment test, repeatability and RRT* no longer than RRT', () => {
  const map = { width: 100, height: 100, start: { x: 5, y: 5 }, goal: { x: 95, y: 95 }, zones: [{ x: 50, y: 50, r: 10 }], buffer: 2 };
  assert.equal(segmentFree(map, { x: 5, y: 50 }, { x: 95, y: 50 }), false);
  assert.equal(segmentFree(map, { x: 5, y: 5 }, { x: 95, y: 5 }), true);
  const r1 = analysePlanning({ planning: defaultPlanning() });
  const r2 = analysePlanning({ planning: defaultPlanning() });
  assert.equal(r1.rrtStar.length, r2.rrtStar.length);
  assert.ok(r1.rrtStar.length <= r1.rrt.length);
  assert.equal(r1.checks.filter((c) => c.id === 'PP-OPT-001').length, 0);
  const e = analysePlanning({ planning: defaultPlanning(), speed: 10, power: 100 });
  const t = e.derived.find((d) => d.id === 'pp-time');
  assert.ok(Math.abs(t.value - e.best / 10) < 1e-9);
});

test('validation and sanitising', () => {
  assert.deepEqual(validatePlanning(defaultPlanning()), []);
  assert.ok(validatePlanning({ ...defaultPlanning(), cell: 1, width: 20000, height: 20000 }).length);
  const s = sanitizePlanning({ width: 20000, height: 20000, cell: 1 });
  assert.deepEqual(validatePlanning(s), []);
});
