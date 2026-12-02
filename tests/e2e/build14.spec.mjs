/**
 * v0.15.0 acceptance: qualification matrix, reliability and FMECA, traceability, baselines and
 * research checklists on the Safety & Reliability page (planning aids, non-weapon scope).
 */
import { test, expect } from '@playwright/test';

test('Assurance: qualification matrix, reliability, traceability, baseline and checklists', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('./#/projects');
  await expect(page.locator('body')).toHaveAttribute('data-app-ready', 'true');
  await page.locator('.view').getByRole('button', { name: 'Start from an example' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Start from an example' });
  await dialog.locator('.choice', { hasText: 'Survey quadcopter' }).click();
  await dialog.getByRole('button', { name: 'Create this design' }).click();
  await expect(page.locator('.view h1')).toContainText('Design Summary');

  // Qualification: salt fog becomes applicable when coastal operation is ticked
  await page.evaluate(() => { location.hash = '#/safety?tab=qualification'; });
  await expect(page.locator('.view')).toContainText('MIL-STD-461H');
  await expect(page.locator('.view')).toContainText('RTCA DO-160G');
  await expect(page.locator('.view')).not.toContainText('Gunfire shock');
  const salt = page.locator('tr[data-test="810-509"]');
  await expect(salt).toContainText('No');
  await page.getByLabel('Coastal or marine operation (salt fog)').check();
  await expect(salt).toContainText('Yes');
  await salt.getByLabel('Status of Method 509.7').selectOption('passed');
  await expect(page.locator('.view .stat', { hasText: 'Passed' })).toContainText('1');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download test plan (CSV)' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/test-plan\.csv$/);

  // Application profile: high-altitude cold case sets icing and the operating altitude
  await page.getByRole('button', { name: 'Apply profile: High-altitude, cold operations' }).click();
  await expect(page.locator('tr[data-test="810-521"]')).toContainText('Yes');
  await expect(page.getByLabel('Lowest operating temperature (°C)')).toHaveValue('-30');

  // Reliability needs the FMEA
  await page.getByRole('tab', { name: /Reliability/ }).click();
  await expect(page.locator('.view')).toContainText('Fill the FMEA first');
  await page.getByRole('tab', { name: /FMEA and risk/ }).click();
  await page.getByRole('button', { name: 'Fill from the design' }).click();
  await page.getByRole('tab', { name: /Reliability/ }).click();
  await expect(page.locator('.view')).toContainText('Mission reliability');
  await expect(page.locator('.view')).toContainText('Most critical failure modes');
  const [ft] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download fault tree (text)' }).click()]);
  const ftText = await (await import('node:fs/promises')).readFile(await ft.path(), 'utf8');
  expect(ftText).toContain('TOP  Loss of aircraft');

  // Traceability: mark endurance verified
  await page.getByRole('tab', { name: /Traceability/ }).click();
  const end = page.locator('tr[data-req="endurance"]');
  await expect(end).toBeVisible();
  const box = end.getByLabel('Endurance verified');
  if (await box.isEnabled()) { await box.check(); await expect(end).toContainText('Verified'); }

  // Baselines: save a version, mark it, change the design and compare
  await page.evaluate(() => { location.hash = '#/projects'; });
  await page.locator('.project-card__name a', { hasText: 'Survey quadcopter' }).click();
  await page.getByRole('tab', { name: /Versions/ }).click();
  await page.getByLabel('Version label').fill('PDR baseline');
  await page.locator('.version-form').getByRole('button', { name: 'Save version' }).click();
  await expect(page.locator('tbody tr', { hasText: 'PDR baseline' })).toBeVisible();
  await page.evaluate(() => { location.hash = '#/safety?tab=baselines'; });
  await page.locator('.view tr', { hasText: 'PDR baseline' }).getByRole('button', { name: 'Mark as baseline' }).click();
  await expect(page.locator('.view')).toContainText('Compare the current design with');
  await expect(page.locator('.view')).toContainText('No result has changed since the baseline.');

  // Reports: comparing with a saved version uses the real design (regression for v0.14.0)
  await page.evaluate(() => { location.hash = '#/reports'; });
  await page.getByLabel('Compare with').selectOption({ label: 'This project, saved version 2: PDR baseline' });
  const massRow = page.locator('.compare-table tr', { hasText: 'Take-off mass' });
  await expect(massRow.locator('td').nth(1)).not.toHaveText('—');
  await expect(massRow.locator('td').nth(0)).toHaveText(await massRow.locator('td').nth(1).innerText());

  // Checklists
  await page.evaluate(() => { location.hash = '#/safety?tab=checklists'; });
  await expect(page.locator('.view')).toContainText('MAVLink 2');
  await expect(page.locator('.view')).toContainText('EASA SIB 2022-02R4');
  await page.locator('li[data-item="link-sign"] select').selectOption('done');
  await expect(page.locator('.view')).toContainText('1 of 7 done');
  await expect(page.locator('.view')).toContainText('Weapon design or integration');
  expect(errors).toEqual([]);
});
