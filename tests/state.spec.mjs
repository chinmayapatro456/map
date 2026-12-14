/* state.spec.mjs — clicking a state on the map, and the World atlas.
   The click test uses a real mouse event on the canvas, projected from the
   boundary file, so it exercises the same path a user's finger does. */

import { test, expect } from '@playwright/test';
import { openAtlas, expectCleanConsole } from './helpers.mjs';

test('clicking a state on the map opens its study notes', async ({ page }) => {
  const logs = await openAtlas(page);

  /* Ask the map which screen points actually hit Madhya Pradesh rather than
     guessing from a centroid: the average of a concave boundary's vertices can
     land in a neighbouring state. */
  const point = await page.evaluate(() => {
    const map = window.BM.map;
    const canvas = map.getCanvas();
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    for (let i = 1; i < 14; i += 1) {
      for (let j = 1; j < 14; j += 1) {
        const pt = { x: (w * i) / 14, y: (h * j) / 14 };
        const hits = map.queryRenderedFeatures(pt, { layers: ['states-fill'] });
        if (hits.length && hits[0].properties.st_nm === 'Madhya Pradesh') return pt;
      }
    }
    return null;
  });
  expect(point, 'a screen point over Madhya Pradesh').not.toBeNull();

  await page.locator('#map canvas').click({ position: point });

  await expect(page.locator('#study')).toBeVisible();
  await expect(page.locator('#study-title')).toContainText('Madhya Pradesh');
  await expect(page.locator('#study-body')).toContainText('Bhopal');
  await expect(page.locator('#crumbs')).toContainText('Madhya Pradesh');

  expectCleanConsole(logs);
});

test('the study panel closes and the view resets', async ({ page }) => {
  const logs = await openAtlas(page);
  await page.evaluate(() => window.BM.hooks.selectState('Odisha'));
  await expect(page.locator('#study-title')).toContainText('Odisha');
  await page.locator('#study-close').click();
  await expect(page.locator('#study')).toBeHidden();
  await page.locator('[data-ctrl="reset"]').click();
  await expect(page.locator('#crumbs')).toContainText('India');
  expectCleanConsole(logs);
});

test('the World atlas loads its countries and blocs', async ({ page }) => {
  test.slow();
  const logs = await openAtlas(page);

  await page.locator('.mode[data-mode="world"]').click();
  await expect(page.locator('#world')).toBeVisible();
  await expect(page.locator('#world-blocs .chip').first()).toBeVisible({ timeout: 30_000 });

  const counts = await page.evaluate(() => ({
    countries: window.BM.world.geo ? window.BM.world.geo.features.length : 0,
    blocs: window.BM.world.blocs.length,
  }));
  expect(counts.countries).toBe(242);
  expect(counts.blocs).toBe(12);
  await expect.poll(() => page.evaluate(() => !!window.BM.map.getLayer('world-fill'))).toBe(true);

  /* pick a bloc: members must shade in */
  await page.locator('#world-blocs .chip').first().click();
  expect(await page.evaluate(() => window.BM.world.bloc)).toBeTruthy();

  expectCleanConsole(logs);
});

test('a world link restores the bloc and the country dossier', async ({ page }) => {
  test.slow();
  const logs = await openAtlas(page, { hash: '#/world?metric=pop&bloc=brics&iso=IND' });
  await expect(page.locator('#world')).toBeVisible();
  await expect(page.locator('#study-title')).toContainText('India', { timeout: 30_000 });
  expect(await page.evaluate(() => window.BM.world.metric)).toBe('pop');
  expect(await page.evaluate(() => window.BM.world.bloc)).toBe('brics');
  expectCleanConsole(logs);
});
