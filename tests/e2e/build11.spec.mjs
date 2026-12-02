/**
 * v0.12.0 acceptance: FMEA seeded from the design and editable; report downloads with version
 * stamps and assumptions; sensitivity and comparison respond.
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
  await page.locator('.view').getByRole('button', { name: 'Start from an example' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Start from an example' });
  await dialog.locator('.choice', { hasText: name }).click();
  await dialog.getByRole('button', { name: 'Create this design' }).click();
  await expect(page.locator('.view h1')).toContainText('Design Summary');
}

test('FMEA: fill from the design, edit a score, risk matrix updates', async ({ page }) => {
  const errors = collectErrors(page);
  await fromExample(page, 'Survey quadcopter');
  await go(page, '#/safety');
  await expect(page.locator('.view h1')).toContainText('Safety & Reliability');
  await page.getByRole('button', { name: 'Fill from the design' }).click();
  await expect(page.locator('.fmea-row')).toHaveCount(12);
  const first = page.locator('.fmea-row').first();
  const rpnBefore = await first.locator('.fmea-row__rpn').innerText();
  await first.locator('summary').click();
  await first.getByLabel('Detection (D)').selectOption('1');
  await expect(page.locator('.fmea-row__rpn').first()).not.toHaveText(rpnBefore);
  await expect(page.locator('.risk-matrix td').filter({ hasText: /\d/ }).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('Reports: HTML report with stamp, sensitivity tornado, comparison with an example', async ({ page }) => {
  const errors = collectErrors(page);
  await fromExample(page, 'Survey quadcopter');
  await go(page, '#/reports');
  await expect(page.locator('.view h1')).toContainText('Engineering Reports');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download report (HTML, printable)' }).click()]);
  const html = await (await import('node:fs/promises')).readFile(await dl.path(), 'utf8');
  expect(html).toMatch(/AEROLAB X \d+\.\d+\.\d+/);
  expect(html).toContain('Limitations and data provenance');
  expect(html).toContain('Calculations');
  expect(html).not.toMatch(/<script/i);
  await expect(page.locator('.tornado svg')).toBeVisible();
  await page.getByLabel('Result to study').selectOption({ label: 'Mission energy' });
  await expect(page.locator('.tornado svg')).toHaveAttribute('aria-label', /Mission energy/);
  await page.getByLabel('Compare with').selectOption({ label: 'Example: Mapping fixed wing' });
  await expect(page.locator('.compare-table')).toContainText('Mapping fixed wing');
  await expect(page.locator('.compare-table .compare--win').first()).toBeVisible();
  expect(errors).toEqual([]);
});
