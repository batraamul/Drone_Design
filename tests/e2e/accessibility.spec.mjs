/**
 * Build 12: automated accessibility audit (axe-core, WCAG 2.1 A and AA rules) of every page
 * with a project open, in the dark and light themes. Serious and critical violations fail.
 */
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const ROUTES = ['#/dashboard', '#/projects', '#/summary', '#/formulas', '#/architecture', '#/design-studio', '#/micro-lab', '#/avionics', '#/link', '#/propulsion', '#/power', '#/balance', '#/aerodynamics', '#/structures', '#/flight-dynamics', '#/payload', '#/mission', '#/simulator', '#/sounding', '#/ai-lab', '#/ai-lab?tab=planning', '#/ai-lab?tab=learning', '#/ai-lab?tab=health', '#/ai-lab?tab=edge', '#/safety', '#/safety?tab=qualification', '#/safety?tab=reliability', '#/safety?tab=traceability', '#/safety?tab=baselines', '#/safety?tab=checklists', '#/components', '#/reports', '#/learning', '#/learning/digital-twin', '#/settings'];

async function openExample(page) {
  await page.goto('./#/projects');
  await expect(page.locator('body')).toHaveAttribute('data-app-ready', 'true');
  await page.locator('.view').getByRole('button', { name: 'Start from an example' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Start from an example' });
  await dialog.locator('.choice', { hasText: 'Survey quadcopter' }).click();
  await dialog.getByRole('button', { name: 'Create this design' }).click();
  await expect(page.locator('.view h1')).toContainText('Design Summary');
}

for (const theme of ['dark', 'light']) {
  test(`every page passes WCAG 2.1 AA automated checks (${theme} theme)`, async ({ page }) => {
    test.setTimeout(240_000);
    await openExample(page);
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    const report = [];
    for (const route of ROUTES) {
      await page.evaluate((h) => { location.hash = h; }, route);
      await expect(page.locator('.view h1').first()).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(400);
      const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).include('.view').analyze();
      for (const v of result.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) {
        report.push(`${route} [${v.impact}] ${v.id}: ${v.help} — ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
      }
    }
    expect(report, report.join('\n')).toEqual([]);
  });
}
