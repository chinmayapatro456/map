/* smoke.spec.mjs — the site loads, the country is there, a link restores a view. */

import { test, expect } from '@playwright/test';
import { openAtlas, expectCleanConsole, stateCount, openSearch } from './helpers.mjs';

test('the atlas loads with all 36 states and no console errors', async ({ page }) => {
  const logs = await openAtlas(page);

  await expect(page.locator('#topbar .brand')).toBeVisible();
  await expect(page.locator('#map canvas')).toBeVisible();
  expect(await stateCount(page)).toBe(36);

  /* the three files the study panel cannot work without */
  const loaded = await page.evaluate(() => ({
    notes: Object.keys(window.BM.notes).filter((k) => k !== '_meta').length,
    indicators: Object.keys(window.BM.indicators).length,
    index: window.BM.index.length,
    theme: document.documentElement.dataset.theme,
  }));
  expect(loaded.notes).toBe(36);
  expect(loaded.indicators).toBe(36);
  expect(loaded.index).toBe(36);
  expect(loaded.theme).toBe('atlas');

  expectCleanConsole(logs);
});

test('the user guide opens on a first visit and closes again', async ({ page }) => {
  /* guide: true — this is the one test that must see the first-visit overlay */
  await openAtlas(page, { guide: true });
  const guide = page.locator('#guide');
  await expect(guide).toBeVisible({ timeout: 10_000 });
  await page.locator('#guide-start').click();
  await expect(guide).toBeHidden();
});

test('a shared link restores layers and the selected state', async ({ page }) => {
  const logs = await openAtlas(page, { hash: '#/explore?layers=states,state-labels,rivers&s=kerala' });

  await expect(page.locator('#study')).toBeVisible();
  await expect(page.locator('#study-title')).toContainText('Kerala');
  await expect(page.locator('[data-layer="rivers"]')).toBeChecked();
  /* `parks` is a layer key with no checkbox of its own: the drawer exposes the
     two halves, national parks and sanctuaries. Assert on the one a reader can
     actually see. */
  await expect(page.locator('[data-layer="national-parks"]')).not.toBeChecked();

  /* and the address bar still describes the same view */
  expect(page.url()).toContain('s=kerala');

  expectCleanConsole(logs);
});

test('theme and label size switch without breaking the map', async ({ page }) => {
  const logs = await openAtlas(page);
  await page.locator('#btn-menu').click();
  await page.locator('[data-theme-btn="dark"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.locator('[data-label="1.25"]').click();
  expect(await page.evaluate(() => window.BM.labelScale)).toBe(1.25);
  await page.locator('[data-theme-btn="atlas"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'atlas');
  expectCleanConsole(logs);
});

test('search finds a district and opens it', async ({ page }) => {
  const logs = await openAtlas(page);
  const search = await openSearch(page);
  await search.fill('Bhopal');
  const hit = page.locator('#search-results .hit').first();
  await expect(hit).toBeVisible();
  await hit.click();
  await expect(page.locator('#study')).toBeVisible();
  expectCleanConsole(logs);
});
