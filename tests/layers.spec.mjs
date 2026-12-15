/* layers.spec.mjs — every checkbox in the layer panel loads a real overlay.
   This is the test that would have caught a layer that only *looked* wired. */

import { test, expect } from '@playwright/test';
import { openAtlas, expectCleanConsole, openLayersPanel, setLayer } from './helpers.mjs';

/* key → the MapLibre layer id that must exist once the box is ticked */
const OVERLAYS = [
  ['capitals', 'capitals-dot'],
  ['rivers', 'rivers-line'],
  ['highways', 'highways-line'],
  ['ranges', 'ranges-fill'],
  ['glaciers', 'glaciers-fill'],
  ['parks', 'parks-fill'],
  ['ramsar', 'ramsar-fill'],
  ['tropic', 'grid-tropic'],
  ['ist', 'grid-ist'],
  ['graticule', 'grid-graticule'],
];

const layerExists = (page, id) => page.evaluate((lid) => !!window.BM.map.getLayer(lid), id);
const layerVisible = (page, id) => page.evaluate((lid) => {
  const m = window.BM.map;
  return !!m.getLayer(lid) && m.getLayoutProperty(lid, 'visibility') !== 'none';
}, id);

test('each layer toggle loads and shows its overlay', async ({ page }) => {
  test.slow();
  const logs = await openAtlas(page);
  await openLayersPanel(page);

  for (const [key, layerId] of OVERLAYS) {
    await setLayer(page, key, true);
    await expect.poll(() => layerExists(page, layerId), {
      message: `${key} should add layer ${layerId}`,
      timeout: 20_000,
    }).toBe(true);
    await expect.poll(() => layerVisible(page, layerId), {
      message: `${key} should be visible`,
    }).toBe(true);

    await setLayer(page, key, false);
    await expect.poll(() => layerVisible(page, layerId), {
      message: `${key} should hide again`,
    }).toBe(false);
  }

  expectCleanConsole(logs);
});

test('the preset chips turn on the right sets of layers', async ({ page }) => {
  test.slow();
  const logs = await openAtlas(page);
  await openLayersPanel(page);

  await page.locator('[data-preset="ecology"]').click();
  await expect(page.locator('[data-layer="rivers"]')).toBeChecked();
  await expect(page.locator('[data-layer="parks"]')).toBeChecked();
  await expect(page.locator('[data-layer="ramsar"]')).toBeChecked();
  await expect(page.locator('[data-layer="highways"]')).not.toBeChecked();
  await expect.poll(() => layerExists(page, 'parks-fill')).toBe(true);

  await page.locator('[data-preset="grids"]').click();
  await expect(page.locator('[data-layer="tropic"]')).toBeChecked();
  await expect(page.locator('[data-layer="ist"]')).toBeChecked();
  await expect(page.locator('[data-layer="graticule"]')).toBeChecked();
  await expect.poll(() => layerExists(page, 'grid-tropic')).toBe(true);

  expectCleanConsole(logs);
});

test('the layer filter narrows the panel', async ({ page }) => {
  const logs = await openAtlas(page);
  await openLayersPanel(page);
  /* count what is visible both times: the panel also holds the shading radios and
     the roadmap rows, and the roadmap is a collapsed <details> until opened */
  const visibleRows = () => page.locator('#layers .row:visible').count();
  const before = await visibleRows();
  expect(before).toBeGreaterThan(5);
  await page.locator('#layer-filter').fill('ramsar');
  await expect.poll(visibleRows).toBeLessThan(before);
  await page.locator('#layer-filter').fill('');
  await expect.poll(visibleRows).toBe(before);
  expectCleanConsole(logs);
});

test('data shading recolours the states', async ({ page }) => {
  const logs = await openAtlas(page);
  await openLayersPanel(page);
  const fillBefore = await page.evaluate(() => JSON.stringify(window.BM.map.getPaintProperty('states-fill', 'fill-color')));
  await page.locator('input[name="shade"][value="area_km2"]').check();
  await expect(page.locator('#legend')).toBeVisible();
  const fillAfter = await page.evaluate(() => JSON.stringify(window.BM.map.getPaintProperty('states-fill', 'fill-color')));
  expect(fillAfter).not.toBe(fillBefore);
  expectCleanConsole(logs);
});
