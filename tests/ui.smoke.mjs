/* tests/ui.smoke.mjs — loads index.html in jsdom and drives the Phase 1 and
   Phase 6 panels without a map. It catches the mistakes a syntax check cannot:
   a mistyped element id, a null lookup, a render path that throws.
   Run: node tests/ui.smoke.mjs   (needs jsdom; see docs/QUIZ.md) */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
let JSDOM;
try {
  ({ JSDOM } = require('/scratch/work/domtest/node_modules/jsdom'));
} catch (err) {
  console.log('jsdom not installed — skipping the DOM smoke test.');
  process.exit(0);
}

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const dom = new JSDOM(html, { url: 'https://example.test/', runScripts: 'outside-only', pretendToBeVisual: true });
const { window } = dom;

globalThis.window = window;
globalThis.document = window.document;
globalThis.location = window.location;
globalThis.navigator = window.navigator;
globalThis.localStorage = window.localStorage;
globalThis.HTMLElement = window.HTMLElement;
globalThis.Node = window.Node;
globalThis.Blob = window.Blob;
globalThis.FileReader = window.FileReader;
globalThis.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 0);
window.confirm = () => true;
window.URL.createObjectURL = () => 'blob:stub';
window.URL.revokeObjectURL = () => {};
/* the module code runs in Node, so Node's URL needs the same stub */
URL.createObjectURL = () => 'blob:stub';
URL.revokeObjectURL = () => {};
window.print = () => {};
window.setInterval = () => 0;
window.clearInterval = () => {};

globalThis.fetch = async (url) => {
  const rel = String(url).replace(/^\.\//, '');
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) return { ok: false, status: 404, json: async () => ({}) };
  return { ok: true, status: 200, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) };
};

const { app } = await import('../assets/js/state.js');
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
app.statesGeo = read('data/india-states.geojson');
app.notes = read('data/notes/states-notes.json');
app.index = read('data/districts/_index.json');
app.rivers = read('data/themes/rivers.geojson');
app.ranges = read('data/themes/ranges.geojson');
app.parks = read('data/themes/parks.geojson');
app.ramsar = read('data/themes/ramsar.geojson');
app.capitals = { type: 'FeatureCollection', features: [] };
app.world = { geo: read('data/world/countries.geojson') };
/* no map: every panel must survive that, because it is what a failed basemap
   looks like */
app.map = null;
app.hooks.hashChanged = () => {};
app.hooks.selectState = () => {};
app.hooks.ensureLayer = async () => {};

await import('../assets/js/quiz-ui.js');
await import('../assets/js/study.js');

let pass = 0;
const fails = [];
const ok = (name, cond, detail) => {
  if (cond) pass += 1;
  else fails.push(name + (detail ? ' — ' + detail : ''));
};
const step = (name, fn) => {
  try {
    const out = fn();
    ok(name, true);
    return out;
  } catch (err) {
    fails.push(name + ' threw: ' + err.message);
    return null;
  }
};

/* --------------------------------------------------------------- Phase 1 */
ok('quiz panel exists', !!document.getElementById('quiz'));
ok('app.quiz is exposed', !!app.quiz);

step('opening the practice panel renders setup', () => app.quiz.open());
ok('panel is visible after open', !document.getElementById('quiz').hidden);
ok('mode chips rendered', document.querySelectorAll('#quiz-modes .chip').length >= 5);
ok('level chips rendered', document.querySelectorAll('#quiz-levels .chip').length >= 5);
ok('scope chips rendered', document.querySelectorAll('#quiz-regions .chip').length >= 4);
ok('the setup blurb is filled', document.getElementById('quiz-blurb').textContent.length > 0);
await new Promise((r) => setTimeout(r, 60));
ok('the progress note is filled', document.getElementById('quiz-progress-note').textContent.length > 0,
  JSON.stringify(document.getElementById('quiz-progress-note').textContent));

/* an identify round: options are buttons, so it can be played headlessly */
const started = step('an identify round starts', () => app.quiz.start({ mode: 'identify', levels: ['state'] }));
await started;
ok('the play view is showing', !document.getElementById('quiz-play').hidden);
ok('the question has text', document.getElementById('quiz-question').textContent.length > 0);
const options = [...document.querySelectorAll('#quiz-answer .quiz-option')];
ok('four options are offered', options.length === 4, String(options.length));

const right = options.find((b) => b.dataset.code === undefined) || options[0];
step('clicking an option answers the question', () => right.click());
ok('feedback is shown', !document.getElementById('quiz-feedback').hidden);
ok('the next button appears', !document.getElementById('quiz-next').hidden);
ok('the feedback names the answer', document.getElementById('quiz-feedback').textContent.length > 10);

step('next moves on', () => document.getElementById('quiz-next').click());
ok('the counter advanced', /^2 \//.test(document.getElementById('quiz-count').textContent), document.getElementById('quiz-count').textContent);

step('a timed round starts', () => app.quiz.start({ mode: 'timed', levels: ['state'] }));
ok('timed round is playing', !document.getElementById('quiz-play').hidden);

step('closing the panel works', () => app.quiz.close());
ok('panel is hidden after close', document.getElementById('quiz').hidden);

/* --------------------------------------------------------------- Phase 6 */
ok('study panel exists', !!document.getElementById('studio'));
ok('app.studio is exposed', !!app.studio);
ok('the bookmark star is in the study header', !!document.getElementById('study-mark'));

step('opening the study panel renders progress', () => app.studio.open());
ok('panel is visible', !document.getElementById('studio').hidden);
ok('stats rendered', document.querySelectorAll('#studio-progress .studio-stat').length === 4);
ok('the heatmap toggle rendered', !!document.querySelector('#studio-progress input[type="checkbox"]'));

const sampleBtn = [...document.querySelectorAll('#studio-progress .chip')].find((b) => /sample/i.test(b.textContent));
ok('the sample-data preview button exists', !!sampleBtn);
step('sample data preview renders', () => sampleBtn.click());
ok('sample data produced a weakest list', document.querySelectorAll('#studio-progress .studio-list li').length > 0);

['saved', 'notes', 'cards', 'plan', 'news', 'print', 'data'].forEach((tab) => {
  step('tab "' + tab + '" renders', () => app.studio.setTab(tab));
  const panel = document.querySelector('[data-panel="' + tab + '"]');
  ok('tab "' + tab + '" is visible', panel && !panel.hidden);
});

step('notes render for a selection', () => {
  app.studio.setSelection('state', '32', 'Kerala');
  app.studio.setTab('notes');
});
ok('the notes box is there', !!document.querySelector('#studio-notes .studio-textarea'));
const ta = document.querySelector('#studio-notes .studio-textarea');
step('typing a note saves it', () => {
  ta.value = 'Cauvery rises at Talakaveri.';
  ta.dispatchEvent(new window.Event('input'));
});
ok('the note reached storage', !!localStorage.getItem('bharatmap.notes.v1'));

step('bookmarking the selection works', () => app.studio.toggleBookmark());
ok('the bookmark reached storage', !!localStorage.getItem('bharatmap.bookmarks.v1'));
app.studio.setTab('saved');
ok('the saved tab lists it', document.querySelectorAll('#studio-saved .studio-list li').length === 1);

step('the data tab exports', () => {
  app.studio.setTab('data');
  const exp = [...document.querySelectorAll('#studio-data .chip')].find((b) => /Export/.test(b.textContent));
  exp.click();
});

step('closing the study panel works', () => app.studio.close());
ok('panel is hidden after close', document.getElementById('studio').hidden);

/* the print sheet exists for the exporter */
ok('the print sheet is in the page', !!document.getElementById('print-sheet'));
ok('the print sheet has a title slot', !!document.getElementById('sheet-title'));

/* ---------------------------------------------------------------- report */
if (fails.length) {
  console.error('\n' + fails.length + ' failed:');
  fails.forEach((f) => console.error('  ✗ ' + f));
  console.error('\n' + pass + ' passed, ' + fails.length + ' failed');
  process.exit(1);
}
console.log(pass + ' UI checks passed.');
