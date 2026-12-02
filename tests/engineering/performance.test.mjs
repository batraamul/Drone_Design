/**
 * Build 12: performance budgets for the engineering engine (generous, to hold on slow CI).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { templateProject } from '../../js/engineering/templates.js';
import { createProject } from '../../js/project-schema.js';
import { evaluateDesign, sensitivity } from '../../js/engineering/evaluate.js';
import { analyseFusion } from '../../js/engineering/fusion.js';
import { analysePlanning } from '../../js/engineering/planning.js';
import { analyseRl } from '../../js/engineering/rl.js';
import { analyseHealth } from '../../js/engineering/health.js';

const mk = (id) => { const init = templateProject(id); const d = createProject(init); d.modules = { ...d.modules, ...init.modules }; return d; };
const time = (f) => { const t = performance.now(); f(); return performance.now() - t; };

test('engine budgets', () => {
  for (const id of ['survey-quad', 'mapping-wing', 'quadplane', 'micro-quad']) {
    const d = mk(id);
    evaluateDesign(d); // warm up
    assert.ok(time(() => evaluateDesign(d)) < 300, `${id} evaluate`);
    assert.ok(time(() => sensitivity(d, 'pr-endurance')) < 3000, `${id} sensitivity`);
  }
  assert.ok(time(() => analyseFusion()) < 3000, 'fusion');
  assert.ok(time(() => analysePlanning({ planning: null })) < 4000, 'planning');
  assert.ok(time(() => analyseRl()) < 3000, 'rl');
  assert.ok(time(() => analyseHealth()) < 500, 'health');
});
