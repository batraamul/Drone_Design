/**
 * v0.10.0 acceptance: AI lab tabs — learned perception, path planning, safe learning, health
 * monitoring and edge estimates respond to their settings.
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
const setField = async (page, key, value) => {
  const input = page.locator(`.requirement[data-field="${key}"] input`).first();
  await input.fill(value);
  await input.press('Enter');
};

async function fromExample(page, name) {
  await page.goto('./#/projects');
  await expect(page.locator('body')).toHaveAttribute('data-app-ready', 'true');
  await page.locator('.view').getByRole('button', { name: 'Start from an example' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Start from an example' });
  await dialog.locator('.choice', { hasText: name }).click();
  await dialog.getByRole('button', { name: 'Create this design' }).click();
  await expect(page.locator('.view h1')).toContainText('Design Summary');
}

test('AI lab: tabs, learned detector and path planning', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = collectErrors(page);
  await fromExample(page, 'Survey quadcopter');
  await go(page, '#/ai-lab');
  await expect(page.locator('.view').getByRole('tab')).toHaveCount(6);
  await page.locator('.view').getByRole('tab', { name: 'Perception' }).click();
  await expect(page.locator('#ai-tab-perception')).toHaveAttribute('aria-selected', 'true');
  await expect(stat(page, 'Learned F1')).not.toHaveText('—', { timeout: 20_000 });
  await expect(page.locator('.view')).toContainText('never tested on');
  await page.locator('.view').getByRole('tab', { name: 'Path planning' }).click();
  await expect(page.locator('.pp svg')).toBeVisible();
  const rows = page.locator('.view table tbody tr');
  await expect(rows).toHaveCount(5);
  const before = await rows.first().locator('td').first().innerText();
  await page.getByRole('button', { name: 'New map' }).click();
  await expect(rows.first().locator('td').first()).not.toHaveText(before);
  expect(errors).toEqual([]);
});

test('AI lab: safe learning, health monitoring and edge estimates', async ({ page }) => {
  const errors = collectErrors(page);
  await fromExample(page, 'Survey quadcopter');
  await go(page, '#/ai-lab?tab=learning');
  await expect(stat(page, 'Violations while learning, shielded')).toHaveText('0');
  await expect(stat(page, 'Violations while learning, no shield')).not.toHaveText('0');
  await expect(page.locator('.rl svg')).toBeVisible();
  await go(page, '#/ai-lab?tab=health');
  await expect(stat(page, 'Multivariate alarm at flight')).not.toHaveText('—');
  await setField(page, 'wearStart', '0');
  await expect(stat(page, 'Multivariate alarm at flight')).toHaveText('—');
  await go(page, '#/ai-lab?tab=edge');
  await expect(page.locator('.view')).toContainText('Can it run on board?');
  await setField(page, 'gmac', '900');
  await expect(page.locator('.view .check', { hasText: 'No listed computer keeps up' })).toBeVisible();
  expect(errors).toEqual([]);
});
