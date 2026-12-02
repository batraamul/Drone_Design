/**
 * Build 12 release checks:
 *  - update flow: a newer service worker is found, offered and applied, and projects survive;
 *  - performance budgets for opening every page;
 *  - storage robustness: damaged and future-schema project files are refused cleanly.
 */
import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

async function openExample(page, base = './') {
  await page.goto(`${base}#/projects`);
  await expect(page.locator('body')).toHaveAttribute('data-app-ready', 'true');
  await page.locator('.view').getByRole('button', { name: 'Start from an example' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Start from an example' });
  await dialog.locator('.choice', { hasText: 'Survey quadcopter' }).click();
  await dialog.getByRole('button', { name: 'Create this design' }).click();
  await expect(page.locator('.view h1')).toContainText('Design Summary');
}

test('update flow: a new release is detected, applied on reload, and the project is kept', async ({ browser }) => {
  test.setTimeout(120_000);
  const dir = await mkdtemp(join(tmpdir(), 'aerolab-update-'));
  await cp('_site', dir, { recursive: true });
  const port = 4290 + Math.floor(Math.random() * 400);
  const server = spawn(process.execPath, ['scripts/serve.mjs', '--root', dir, '--port', String(port), '--base', '/Drone_Design/'], { stdio: 'ignore' });
  try {
    await new Promise((r) => setTimeout(r, 600));
    const context = await browser.newContext();
    const page = await context.newPage();
    const base = `http://localhost:${port}/Drone_Design/`;
    await openExample(page, base);
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), { timeout: 20_000 }).toBe(true);
    // Publish a "new release": a changed service worker
    const swPath = join(dir, 'service-worker.js');
    const sw = await readFile(swPath, 'utf8');
    await writeFile(swPath, sw.replace(/const VERSION = '([^']+)'/, "const VERSION = '$1-next'"));
    await page.evaluate(() => { location.hash = '#/settings'; });
    await page.getByRole('button', { name: 'Check for updates' }).first().click();
    const toast = page.locator('.toast, [role="status"], [role="alert"]').filter({ hasText: 'Update available' }).first();
    await expect(toast).toBeVisible({ timeout: 30_000 });
    await toast.getByRole('button', { name: 'Reload to update' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-app-ready', 'true', { timeout: 30_000 });
    await page.evaluate(() => { location.hash = '#/projects'; });
    await expect(page.locator('.view')).toContainText('Survey quadcopter');
    await context.close();
  } finally {
    server.kill();
    await rm(dir, { recursive: true, force: true });
  }
});

test('performance: every page opens within its budget', async ({ page }) => {
  test.setTimeout(180_000);
  await openExample(page);
  const budgets = { '#/ai-lab?tab=perception': 8000 };
  const routes = ['#/dashboard', '#/summary', '#/formulas', '#/architecture', '#/design-studio', '#/micro-lab', '#/avionics', '#/link', '#/propulsion', '#/balance', '#/aerodynamics', '#/structures', '#/flight-dynamics', '#/payload', '#/mission', '#/simulator', '#/sounding', '#/ai-lab', '#/ai-lab?tab=perception', '#/ai-lab?tab=planning', '#/ai-lab?tab=learning', '#/ai-lab?tab=health', '#/safety', '#/reports', '#/learning'];
  const times = [];
  for (const route of routes) {
    const t0 = Date.now();
    await page.evaluate((h) => { location.hash = h; }, route);
    await expect(page.locator(`.view[data-view="${route.split('/')[1].split('?')[0]}"] h1`)).toBeVisible({ timeout: 20_000 });
    await page.waitForFunction(() => !document.querySelector('.view .card .muted')?.textContent?.includes('Loading'), null, { timeout: 20_000 });
    const ms = Date.now() - t0;
    times.push(`${route} ${ms} ms`);
    expect(ms, `${route} took ${ms} ms`).toBeLessThan(budgets[route] ?? 4000);
  }
  console.log(times.join('\n'));
});

test('storage: damaged and future-schema files are refused without harm', async ({ page }) => {
  await page.goto('./#/projects');
  await expect(page.locator('body')).toHaveAttribute('data-app-ready', 'true');
  const dir = await mkdtemp(join(tmpdir(), 'aerolab-import-'));
  try {
    const bad = join(dir, 'bad.aerolab.json');
    await writeFile(bad, '{ this is not json');
    const future = join(dir, 'future.aerolab.json');
    await writeFile(future, JSON.stringify({ format: 'aerolab-x/project', formatVersion: 1, project: { schemaVersion: 999, id: 'prj_future', name: 'From the future' } }));
    for (const [file, text] of [[bad, /not|invalid|could not|JSON/i], [future, /newer|schema|update/i]]) {
      const chooser = page.waitForEvent('filechooser');
      await page.locator('.page-header__actions').getByRole('button', { name: 'Import' }).click();
      await (await chooser).setFiles(file);
      await expect(page.locator('.toast, [role="alert"], [role="status"]').filter({ hasText: text }).first()).toBeVisible({ timeout: 10_000 });
    }
    await expect(page.locator('.view')).not.toContainText('From the future');
    await expect(page.locator('body')).toHaveAttribute('data-app-ready', 'true');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
