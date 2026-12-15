/* quiz.spec.mjs — the round the quiz engine (Phase 1) will serve.

   Phase 1 is not merged yet, so this test skips instead of failing: the suite has
   to be green on main today and start testing the quiz the day it lands. It looks
   for the engine on `window.BM.quiz` or a `#/quiz` route, and drives whichever it
   finds through a full round: answer, feedback, progress written to localStorage. */

import { test, expect } from '@playwright/test';
import { openAtlas, expectCleanConsole } from './helpers.mjs';

test('a quiz round can be played and its progress is stored', async ({ page }) => {
  const logs = await openAtlas(page);

  const engine = await page.evaluate(() => {
    const api = window.BM && window.BM.quiz;
    return {
      api: !!(api && typeof api.startRound === 'function'),
      route: !!document.querySelector('[data-mode="quiz"], #quiz, [data-quiz-start]'),
    };
  });

  test.skip(!engine.api && !engine.route, 'Phase 1 (quiz engine) is not merged yet');

  if (engine.route) {
    await page.locator('[data-mode="quiz"], [data-quiz-start]').first().click();
    await expect(page.locator('#quiz')).toBeVisible();
    await page.locator('[data-quiz-start]').first().click().catch(() => {});
  } else {
    await page.evaluate(() => window.BM.quiz.startRound({ count: 3 }));
  }

  /* answer whatever comes up until the round reports a score */
  for (let i = 0; i < 5; i += 1) {
    const option = page.locator('#quiz [data-answer], #quiz .option, #quiz .hit').first();
    if (await option.count()) await option.click().catch(() => {});
    const next = page.locator('#quiz [data-quiz-next]').first();
    if (await next.count()) await next.click().catch(() => {});
  }

  const progress = await page.evaluate(() => {
    const raw = localStorage.getItem('bharatmap.progress.v1');
    return raw ? Object.keys(JSON.parse(raw)).length : 0;
  });
  expect(progress).toBeGreaterThan(0);

  expectCleanConsole(logs);
});
