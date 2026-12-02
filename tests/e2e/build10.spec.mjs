/**
 * v0.11.0 acceptance: the digital twin flies the mission, responds to faults, replays a
 * synchronised timeline, saves a run in the project and exports it.
 */
import { test, expect } from '@playwright/test';

function collectErrors(page) {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}
const go = (page, hash) => page.evaluate((h) => { location.hash = h; }, hash);
const stat = (page, label) => page.locator('.stat', { hasText: label }).first().locator('.stat__value');

test('Digital twin: fly, inject a motor fault, replay, save and export', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('./#/projects');
  await expect(page.locator('body')).toHaveAttribute('data-app-ready', 'true');
  await page.locator('.view').getByRole('button', { name: 'Start from an example' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Start from an example' });
  await dialog.locator('.choice', { hasText: 'Survey quadcopter' }).click();
  await dialog.getByRole('button', { name: 'Create this design' }).click();
  await expect(page.locator('.view h1')).toContainText('Design Summary');
  await go(page, '#/simulator');
  await expect(page.locator('.view h1')).toContainText('Digital Twin');
  await expect(stat(page, 'Outcome')).toHaveText('Mission completed and landed at home');
  await expect(page.locator('.tw svg')).toBeVisible();
  // Replay: the readout follows the slider
  const slider = page.locator('.tw__slider');
  await slider.fill('100');
  await expect(page.locator('.tw__readout')).toContainText('101 s');
  // Fault
  const at = page.locator('.requirement[data-field="motorFaultAt"] input').first();
  await at.fill('150');
  await at.press('Enter');
  await expect(stat(page, 'Outcome')).toHaveText('Returned early');
  await expect(page.locator('.view')).toContainText('Motor-health alarm');
  // Save and export
  await page.getByRole('button', { name: 'Save this run in the project' }).click();
  await expect(page.locator('.view table').filter({ hasText: 'Seed' }).locator('tbody tr')).toHaveCount(1);
  const [json] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download run (JSON)' }).click()]);
  const data = JSON.parse(await (await import('node:fs/promises')).readFile(await json.path(), 'utf8'));
  expect(data.provenance).toBe('simulation');
  expect(data.timeline.length).toBeGreaterThan(100);
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download timeline (CSV)' }).click()]);
  expect(csv.suggestedFilename()).toMatch(/_twin\.csv$/);
  // The saved run survives a reload
  await expect(page.getByText('Saved', { exact: true }).first()).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-app-ready', 'true');
  await go(page, '#/simulator');
  await expect(page.locator('.view table').filter({ hasText: 'Seed' }).locator('tbody tr')).toHaveCount(1);
  expect(errors).toEqual([]);
});
