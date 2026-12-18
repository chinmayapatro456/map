/* playwright.config.mjs — smoke tests against the static site.

   The tests are hermetic: tests/helpers.mjs replaces the OpenFreeMap style with a
   minimal one, so no test depends on a tile CDN being reachable. Everything the
   app itself ships (boundaries, notes, indicators, the world file) is loaded from
   the local server exactly as GitHub Pages would serve it. */

import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
  testDir: './tests',
  /* tests/engine.test.mjs is a node:test file with its own harness — run it with
     `node --test tests/engine.test.mjs`. Playwright's default testMatch picks up
     any *.test.mjs, which imports the harness and reports its failures as if
     they were browser tests, so it is excluded here. */
  testIgnore: ['**/engine.test.mjs'],
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    /* CI uses the browser `npx playwright install` fetched. A local run can
       point at any Chromium it already has: BM_CHROMIUM=/usr/bin/chromium. */
    launchOptions: { executablePath: process.env.BM_CHROMIUM || undefined },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `node scripts/serve.mjs --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
