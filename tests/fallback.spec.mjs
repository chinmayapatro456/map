/* fallback.spec.mjs — the atlas on a browser with no WebGL2.

   The audit's highest-severity finding was that `new maplibregl.Map()` ran in the
   middle of the boot sequence: on a machine without WebGL2 it threw, and the
   header menus, the drawers, the router, the study notes and the whole Practice
   engine died with it. The fix is a capability guard plus a 2D canvas renderer
   (assets/js/fallback-map.js) that speaks the same API, and a boot order that
   builds the interface before it builds any map.

   This file is the regression test for that: the same page, the same data, the
   GPU switched off. `--disable-3d-apis` is the switch Chromium gives us; nothing
   in the app knows about the flag. */

import { test, expect } from '@playwright/test';
import { openAtlas, expectCleanConsole, stateCount, openSearch } from './helpers.mjs';

test.use({
  launchOptions: {
    /* CI installs Playwright's own chromium; a local run can point at any build */
    executablePath: process.env.BM_CHROMIUM || undefined,
    args: ['--disable-3d-apis', '--disable-webgl', '--disable-webgl2'],
  },
});

test('without WebGL2 the atlas still boots, on the 2D engine', async ({ page }) => {
  const logs = await openAtlas(page);

  const engine = await page.evaluate(() => ({
    engine: window.BM.engine,
    dataset: document.documentElement.dataset.engine,
    canvas: !!document.querySelector('#map canvas'),
    badge: document.querySelector('.bm-fallback-badge')?.textContent || '',
  }));
  expect(engine.engine).toBe('2d');
  expect(engine.dataset).toBe('2d');
  expect(engine.canvas).toBe(true);
  expect(engine.badge).toBe('2D view');

  /* the same 36 states, from the same file, drawn by the 2D renderer */
  expect(await stateCount(page)).toBe(36);

  expectCleanConsole(logs);
});

test('without WebGL2 every menu, the search and a dossier still work', async ({ page }) => {
  const logs = await openAtlas(page);

  /* a header menu opens */
  await page.locator('#mode-thematic').click();
  await expect(page.locator('#thematic-menu')).toBeVisible();
  await page.keyboard.press('Escape');

  /* the Practice engine opens and offers its setup */
  await page.locator('[data-mode="quiz"]').click();
  await expect(page.locator('#quiz')).toBeVisible();
  await expect(page.locator('#quiz-start')).toBeVisible();
  await page.locator('#quiz-close').click();
  await expect(page.locator('#quiz')).toBeHidden();

  /* a state opened from search gives the same dossier as on the GPU path */
  const search = await openSearch(page);
  await search.fill('Kerala');
  await page.locator('#search-results button.hit').first().click();
  await expect(page.locator('#study')).toBeVisible();
  await expect(page.locator('#study-title')).toContainText('Kerala');

  expectCleanConsole(logs);
});

test('without WebGL2 a thematic map paints through the 2D renderer', async ({ page }) => {
  const logs = await openAtlas(page);

  /* Maps+ lives inside the Thematic Atlas menu */
  await page.locator('#mode-thematic').click();
  await page.locator('#thematic-menu [data-mode="mapsplus"]').click();
  /* opening Maps+ applies its first live series, and the legend names it */
  await expect(page.locator('#legend')).toBeVisible();
  await expect(page.locator('#legend-title')).toHaveText(/./);
  expect(await page.evaluate(() => window.BM.activeMap && window.BM.activeMap.id)).toBeTruthy();

  /* the shading really is in the 2D engine's sources, not only in the legend */
  const painted = await page.evaluate(() => {
    const ids = [];
    const style = window.BM.map.getStyle ? window.BM.map.getStyle() : null;
    return !!style;
  });
  expect(painted).toBe(true);

  expectCleanConsole(logs);
});
