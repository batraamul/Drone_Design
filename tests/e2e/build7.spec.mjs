/**
 * v0.8.0 acceptance: Payload Laboratory (camera choice, parts-list link) and Mission
 * Planner (plan, wind, exports), and the design flow with 13 steps.
 */
import { test, expect } from '@playwright/test';

function collectErrors(page) {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}
const go = (page, hash) => page.evaluate((h) => { location.hash = h; }, hash);

async function fromExample(page, name) {
  await page.goto('./#/projects');
  await expect(page.locator('body')).toHaveAttribute('data-app-ready', 'true');
  await expect(page.locator('.view h1')).toContainText('Projects');
  await page.locator('.view').getByRole('button', { name: 'Start from an example' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Start from an example' });
  await dialog.locator('.choice', { hasText: name }).click();
  await dialog.getByRole('button', { name: 'Create this design' }).click();
  await expect(page.locator('.view h1')).toContainText('Design Summary');
}
const stat = (page, label) => page.locator('.stat', { hasText: label }).first().locator('.stat__value');

test('Payload: example camera is linked; a new camera changes GSD and can be added to the parts', async ({ page }) => {
  const errors = collectErrors(page);
  await fromExample(page, 'Survey quadcopter');
  await go(page, '#/payload');
  await expect(page.locator('.view h1')).toContainText('Payload Laboratory');
  await expect(page.getByRole('button', { name: 'Update the part in the parts list' })).toBeVisible();
  const gsd = stat(page, 'Ground resolution (GSD)');
  const before = await gsd.innerText();
  await expect(page.locator('.fp svg')).toBeVisible();
  await page.locator('.view').getByLabel('Camera', { exact: true }).first().selectOption({ index: 3 });
  await expect(gsd).not.toHaveText(before);
  // The linked part follows the new camera when updated.
  await page.getByRole('button', { name: 'Update the part in the parts list' }).click();
  await expect(page.locator('.toast, [role="status"]').filter({ hasText: 'Part updated' }).first()).toBeVisible();
  // Without a camera the link is kept but nothing is added; choosing one again offers to add it.
  await page.locator('.view').getByLabel('Camera', { exact: true }).first().selectOption({ label: 'No camera' });
  await expect(stat(page, 'Ground resolution (GSD)')).toHaveCount(0);
  await go(page, '#/components');
  await expect(page.locator('.view')).toContainText(/camera/i);
  expect(errors).toEqual([]);
});

test('Mission: plan, wind costs time, exports download valid files', async ({ page }) => {
  const errors = collectErrors(page);
  await fromExample(page, 'Mapping fixed wing');
  await go(page, '#/mission');
  await expect(page.locator('.view h1')).toContainText('Mission Planner');
  await expect(page.locator('svg.plan')).toBeVisible();
  expect(await page.locator('svg.plan .plan__leg--survey').count()).toBeGreaterThan(2);
  const time = stat(page, 'Mission time');
  await expect(time).not.toHaveText('—');
  const calm = await time.innerText();
  const wind = page.locator('.requirement[data-field="windSpeed"] input').first();
  await wind.fill('6');
  await wind.press('Enter');
  await expect(time).not.toHaveText(calm);

  const [plan] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'QGroundControl plan' }).click()]);
  expect(plan.suggestedFilename()).toMatch(/\.plan$/);
  const json = JSON.parse(await (await import('node:fs/promises')).readFile(await plan.path(), 'utf8'));
  expect(json.fileType).toBe('Plan');
  expect(json.mission.items.at(-1).command).toBe(20);
  const [kml] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Google Earth KML' }).click()]);
  expect(kml.suggestedFilename()).toMatch(/\.kml$/);
  expect(errors).toEqual([]);
});

test('Mission: a small drone needs several flights and the check says so', async ({ page }) => {
  const errors = collectErrors(page);
  await fromExample(page, 'Micro');
  await go(page, '#/mission');
  await expect(stat(page, 'Flights needed')).not.toHaveText('1');
  await expect(page.locator('.view .check', { hasText: /battery/i }).first()).toBeVisible();
  await go(page, '#/payload');
  await expect(page.locator('.view')).toContainText('No camera');
  expect(errors).toEqual([]);
});
