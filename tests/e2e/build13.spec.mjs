/**
 * v0.14.0 acceptance: radiosonde profile from the balloon ascent, export and re-import,
 * balloon model validated against published data (all labelled simulated).
 */
import { test, expect } from '@playwright/test';

test('Sounding: radiosonde profile, WMO-style export and re-import, balloon validation', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('./#/projects');
  await expect(page.locator('body')).toHaveAttribute('data-app-ready', 'true');
  await page.locator('.view').getByRole('button', { name: 'Start from an example' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Start from an example' });
  await dialog.locator('.choice', { hasText: 'Mapping fixed wing' }).click();
  await dialog.getByRole('button', { name: 'Create this design' }).click();
  await expect(page.locator('.view h1')).toContainText('Design Summary');
  await page.evaluate(() => { location.hash = '#/sounding'; });
  await expect(page.locator('.view h1')).toContainText('Stratospheric Sounding Lab');
  await page.locator('.view').getByLabel('Plan a balloon-launched glide-sonde mission for this design').check();
  await expect(page.locator('.view')).toContainText('Radiosonde profile (simulated)', { timeout: 15_000 });
  await expect(page.locator('.view')).toContainText('9 of 9 pass');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download profile (WMO-style text)' }).click()]);
  const path = await dl.path();
  const text = await (await import('node:fs/promises')).readFile(path, 'utf8');
  expect(text).toContain('# AEROLAB-SOUNDING 1');
  expect(text).toContain('SIMULATED DATA');
  await page.locator('.view input[type="file"][accept*=".txt"]').setInputFiles(path);
  await expect(page.locator('.view')).toContainText('marked SIMULATED');
  expect(errors).toEqual([]);
});
