/**
 * v0.9.0 acceptance: Radio Link Laboratory (parts-list radio, mission reach, presets, SDR view),
 * Micro Drone Laboratory (scaling and flapping), AI lab (fusion and perception), 14-step flow.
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

test('Radio link: uses the example radio and mission; distance and presets change the margin; SDR view', async ({ page }) => {
  const errors = collectErrors(page);
  await fromExample(page, 'Mapping fixed wing');
  await go(page, '#/link');
  await expect(page.locator('.view h1')).toContainText('Radio Link Laboratory');
  await expect(page.locator('.view')).toContainText('From the parts list');
  await expect(page.locator('.view')).toContainText('furthest point of the mission');
  const margin = stat(page, 'Link margin');
  const near = await margin.innerText();
  const dist = page.locator('.requirement[data-field="distance"] input').first();
  await dist.fill('60');
  await dist.press('Enter');
  await expect(margin).not.toHaveText(near);
  await expect(page.locator('.view .check', { hasText: 'radio horizon' }).first()).toBeVisible();
  await page.locator('.view').getByLabel('Radio', { exact: true }).selectOption({ label: 'Example 5.8 GHz digital video (20 MHz)' });
  await expect(page.locator('.view .check', { hasText: 'link fails' }).first()).toBeVisible();
  await expect(page.locator('.iq svg')).toBeVisible();
  await page.locator('.view').getByLabel('SNR to show (dB)').fill('-2');
  await expect(stat(page, 'Symbols wrong')).not.toHaveText('0.00 %');
  await go(page, '#/summary');
  await expect(page.locator('.flow-list__item')).toHaveCount(14);
  expect(errors).toEqual([]);
});

test('Micro Drone Laboratory: design on the scaling curve; flapping presets and impossible wings', async ({ page }) => {
  const errors = collectErrors(page);
  await fromExample(page, 'Micro');
  await go(page, '#/micro-lab');
  await expect(page.locator('.view h1')).toContainText('Micro Drone Laboratory');
  await expect(page.locator('.view')).toContainText('cannot validate insect-scale flight hardware');
  await expect(stat(page, 'Rotor Reynolds number')).toBeVisible();
  await expect(page.locator('.view')).toContainText('nano drone');
  const cl = stat(page, 'Lift coefficient needed');
  const before = await cl.innerText();
  await page.locator('.view').getByLabel('Flyer', { exact: true }).selectOption({ label: 'Example bumblebee-sized flyer' });
  await expect(cl).not.toHaveText(before);
  const freq = page.locator('.requirement[data-field="frequency"] input').first();
  await freq.fill('5');
  await freq.press('Enter');
  await expect(page.locator('.view .check', { hasText: 'cannot lift' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('AI lab: fusion results respond to an outage; perception uses the camera GSD', async ({ page }) => {
  const errors = collectErrors(page);
  await fromExample(page, 'Survey quadcopter');
  await go(page, '#/ai-lab');
  await expect(page.locator('.view h1')).toContainText('AI & Autonomous Intelligence Lab');
  await expect(page.locator('.view')).toContainText('Simulation only');
  await expect(stat(page, 'EKF worst error in the outage')).toBeVisible();
  const len = page.locator('.requirement[data-field="outageLength"] input').first();
  await len.fill('0');
  await len.press('Enter');
  await expect(page.locator('.stat', { hasText: 'EKF worst error in the outage' })).toHaveCount(0);
  await go(page, '#/ai-lab?tab=perception');
  await expect(page.locator('.view')).toContainText('Using the Payload Laboratory camera');
  await expect(page.locator('canvas.ai-photo')).toBeVisible();
  await expect(stat(page, 'F1 score')).not.toHaveText('—');
  expect(errors).toEqual([]);
});
