/* helpers.mjs — shared plumbing for the smoke tests.

   Two jobs:
     1. Make the tests hermetic. The basemap style comes from OpenFreeMap; tests
        replace it with a one-layer style so no test can fail because a tile CDN
        was slow or unreachable. The app's own data files still come from the
        local server.
     2. Boot the app and hand back the console output, so each test can assert
        that the page did not throw while it worked. */

import { expect } from '@playwright/test';

export const STUB_STYLE = {
  version: 8,
  name: 'test-basemap',
  sources: {},
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#f4ead6' } },
  ],
};

/* Console noise that comes from the stubbed basemap, not from the app. Anything
   else — a real exception, a failed fetch of our own data — is a failure. */
const IGNORED = [
  /glyphs?/i,
  /sprite/i,
  /Failed to load resource.*(fonts|tile|openfreemap)/i,
  /AbortError/i,
  /WebGL/i,
  /Failed to load resource.*favicon/i,
];

export function watchConsole(page) {
  const errors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return;
    const text = msg.text();
    if (IGNORED.some((re) => re.test(text))) return;
    if (msg.type() === 'error') errors.push(text);
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  return { errors, pageErrors };
}

/* Replace the basemap style with the stub, then open the site and wait until the
   app says it is ready (`window.BM.ready`), which happens after the boundary
   file, the notes, the indicators and the district index have all loaded.

   The user guide opens by itself 1.2 s after a first visit and its overlay
   swallows every click — so unless a test asks for the guide, the "don't show
   this again" flag is seeded before the page loads. That is the same thing a
   returning user has in localStorage; it is not a test-only code path. */
export async function openAtlas(page, { hash = '', guide = false } = {}) {
  await page.route('**/tiles.openfreemap.org/**', (route) =>
    route.fulfill({
      status: 200,
      headers: {
        'content-type': 'application/json',
        /* the style is fetched cross-origin; a synthesized response needs the
           header or the fetch is blocked before MapLibre ever sees it */
        'access-control-allow-origin': '*',
      },
      body: JSON.stringify(STUB_STYLE),
    })
  );

  if (!guide) {
    await page.addInitScript(() => {
      try { localStorage.setItem('bm-guide-hidden', '1'); } catch (err) { /* first load */ }
    });
  }

  const logs = watchConsole(page);
  await page.goto('/' + hash, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.BM && window.BM.ready === true, null, { timeout: 45_000 });

  /* a boot failure is the one thing worth reporting instead of timing out */
  const bootError = page.locator('#boot-error');
  if (await bootError.isVisible()) {
    throw new Error('The map reported a boot failure: ' + (await page.locator('#boot-error-msg').textContent()));
  }
  return logs;
}

export function expectCleanConsole(logs) {
  expect(logs.pageErrors, 'uncaught exceptions').toEqual([]);
  expect(logs.errors, 'console errors').toEqual([]);
}

/* On a phone the search box is collapsed into the dock: a test that needs it
   opens it the way a reader does — one tap on Search — instead of assuming a
   desktop layout. Returns the input, ready to fill. */
export async function openSearch(page) {
  const box = page.locator('#search');
  const width = await box.evaluate((el) => el.getBoundingClientRect().width);
  if (width < 40) {
    await page.locator('[data-dock="search"]').click();
    await expect(box).toBeVisible();
  }
  return box;
}

/* On a phone the drawers start collapsed, so a test that needs the layer panel
   opens it the way a user would. */
export async function openLayersPanel(page) {
  const panel = page.locator('#layers');
  if (await panel.evaluate((el) => el.classList.contains('is-collapsed'))) {
    await page.locator('#layers-toggle').click();
  }
  await expect(panel).toBeVisible();
}

export async function setLayer(page, key, on = true) {
  const box = page.locator(`[data-layer="${key}"]`);
  if ((await box.isChecked()) !== on) await box.setChecked(on);
}

export async function stateCount(page) {
  return page.evaluate(() => window.BM.statesGeo.features.length);
}
