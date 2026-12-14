/* tests/engine.test.mjs — headless checks for Phase 1 and Phase 6.
   Run: node tests/engine.test.mjs

   No browser and no map: the engine modules are DOM-free by design, so this
   file stubs `document`, `localStorage` and `fetch` (reading the real data
   files off disk) and then checks the things that are easy to get wrong —
   above all that every seed question's answer_code actually exists in the
   data this atlas ships. */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* ---------------------------------------------------------------- stubs */
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};
globalThis.document = {
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: () => ({ style: {}, appendChild() {}, addEventListener() {}, setAttribute() {} }),
  addEventListener: () => {},
  documentElement: { dataset: {} },
  body: { classList: { add() {}, remove() {} } },
};
globalThis.window = { addEventListener: () => {}, innerWidth: 1280, location: { hash: '', pathname: '/', search: '', origin: 'http://x' } };
globalThis.location = globalThis.window.location;
globalThis.setInterval = () => 0;
globalThis.clearInterval = () => {};
globalThis.fetch = async (url) => {
  const rel = String(url).replace(/^\.\//, '');
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) return { ok: false, status: 404, json: async () => ({}) };
  return { ok: true, status: 200, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) };
};

const { app } = await import('../assets/js/state.js');
const quiz = await import('../assets/js/quiz.js');
const study = await import('../assets/js/study.js');

/* the data the map would have loaded by now */
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
app.statesGeo = read('data/india-states.geojson');
app.notes = read('data/notes/states-notes.json');
app.index = read('data/districts/_index.json');
app.districtGeo = read('data/districts/madhya-pradesh.geojson');
app.rivers = read('data/themes/rivers.geojson');
app.ranges = read('data/themes/ranges.geojson');
app.parks = read('data/themes/parks.geojson');
app.ramsar = read('data/themes/ramsar.geojson');
app.highways = read('data/themes/highways.geojson');
const capitalsRaw = read('data/meta/capitals.json');
app.capitals = {
  type: 'FeatureCollection',
  features: Object.entries(capitalsRaw)
    .filter(([k]) => k !== '_meta')
    .flatMap(([code, list]) =>
      list.map((c) => ({
        type: 'Feature',
        properties: { name: c.name, state: c.state, st_code: code },
        geometry: { type: 'Point', coordinates: [c.lon, c.lat] },
      }))
    ),
};
app.world = { geo: read('data/world/countries.geojson') };
app.map = null;

/* ---------------------------------------------------------------- harness */
let pass = 0;
const fails = [];
function ok(name, cond, detail) {
  if (cond) {
    pass += 1;
    return;
  }
  fails.push(name + (detail ? ' — ' + detail : ''));
}
function eq(name, got, want) {
  ok(name, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));
}

/* ------------------------------------------------------------------ tests */
const questions = await quiz.loadQuestions();
ok('seed bank loads', questions.length >= 30, 'got ' + questions.length);

/* schema */
const REQUIRED = ['id', 'type', 'question', 'answer_code', 'level', 'explain', 'tags', 'source'];
const bad = questions.filter((q) => REQUIRED.some((k) => q[k] === undefined || q[k] === null || q[k] === ''));
eq('every question has the required fields', bad.map((q) => q.id), []);
eq('question ids are unique', questions.length - new Set(questions.map((q) => q.id)).size, 0);
eq('no question is keyed on a state name', questions.filter((q) => (q.level === 'state' || q.level === 'capital') && !/^\d+$/.test(String(q.answer_code))).map((q) => q.id), []);
eq('country answers are ISO-3166 alpha-3', questions.filter((q) => q.level === 'world' && !/^[A-Z]{3}$/.test(String(q.answer_code))).map((q) => q.id), []);

/* the important one: every answer_code resolves against the shipped data */
const unresolved = questions.filter((q) => !quiz.resolveFeature(q.level, q.answer_code));
eq('every answer_code resolves in the data', unresolved.map((q) => q.id + ':' + q.answer_code), []);
eq('every question is servable (layer loaded)', questions.filter((q) => !quiz.available(q)).map((q) => q.id), []);

/* levels present */
const levels = [...new Set(questions.map((q) => q.level))].sort();
ok('the bank covers several levels', levels.length >= 5, levels.join(','));

/* deck building */
const deck = quiz.buildDeck({ levels: ['state'], mode: 'click' });
ok('state deck is non-empty', deck.length > 0, String(deck.length));
ok('deck only contains the asked levels', deck.every((q) => q.level === 'state'));
eq('a forced mode overrides the question type', quiz.typeFor({ type: 'map-click' }, 'identify'), 'identify');

/* grading */
const telangana = questions.find((q) => q.id === 'q001');
ok('right click grades correct', quiz.grade(telangana, { code: '36' }, 'map-click').correct);
ok('wrong click grades wrong', !quiz.grade(telangana, { code: '37' }, 'map-click').correct);
const narmada = questions.find((q) => q.id === 'q021');
ok('theme-layer answer grades by name', quiz.grade(narmada, { code: 'Narmada' }, 'map-click').correct);
ok('typed answer accepts a close spelling', quiz.grade(narmada, { text: 'narmda' }, 'name-it').correct);
ok('typed answer rejects a different river', !quiz.grade(narmada, { text: 'Tapi' }, 'name-it').correct);
const kaziranga = questions.find((q) => q.id === 'q037');
ok('typed answer tolerates a shortened park name', quiz.grade(kaziranga, { text: 'kaziranga' }, 'name-it').correct);

/* sketch grading: a mark near the feature passes, a mark far away fails */
const range = quiz.resolveFeature('range', 'WESTERN GHATS');
const near = quiz.distanceToGeometry([73.5, 15.0], range.geometry);
ok('sketch distance is finite', Number.isFinite(near), String(near));
ok('a mark on the feature passes', quiz.grade({ level: 'range', answer_code: 'WESTERN GHATS' }, { lngLat: [73.5, 15.0] }, 'blank-outline', 75).correct);
ok('a mark in the sea fails', !quiz.grade({ level: 'range', answer_code: 'WESTERN GHATS' }, { lngLat: [88.0, 15.0] }, 'blank-outline', 75).correct);

/* identify options */
const opts = quiz.optionsFor(questions.find((q) => q.id === 'q030'), quiz.seededRandom(7));
eq('four options', opts.length, 4);
ok('options are unique', new Set(opts.map((o) => o.code)).size === 4);
ok('options include the answer', opts.some((o) => o.code === 'Brahmaputra'));

/* Leitner */
localStorage.removeItem(quiz.PROGRESS_KEY);
quiz.recordAnswer('q001', true);
eq('a first correct answer opens box 1', quiz.statFor('q001').box, 1);
quiz.recordAnswer('q001', true);
quiz.recordAnswer('q001', true);
quiz.recordAnswer('q001', true);
eq('the box caps at 4', quiz.statFor('q001').box, quiz.MAX_BOX);
quiz.recordAnswer('q001', false);
eq('a wrong answer drops it to box 0', quiz.statFor('q001').box, 0);
eq('seen counts every attempt', quiz.statFor('q001').seen, 5);
eq('correct counts only the right ones', quiz.statFor('q001').correct, 4);

/* progress survives a round trip through storage */
const progress = quiz.readProgress();
ok('progress is written to the documented key', !!localStorage.getItem('bharatmap.progress.v1'));
ok('progress has the documented shape', ['seen', 'correct', 'lastSeen', 'box'].every((k) => k in progress.q001));

/* due list */
const due = quiz.dueQuestions(questions);
ok('box-0 questions are due now', due.some((q) => q.id === 'q001'));

/* seeded randomness is reproducible */
eq('the daily seed is stable', quiz.daySeed(new Date('2026-12-15T10:00:00')), 20261215);
const a = quiz.shuffle([1, 2, 3, 4, 5, 6, 7, 8], quiz.seededRandom(42));
const b = quiz.shuffle([1, 2, 3, 4, 5, 6, 7, 8], quiz.seededRandom(42));
eq('the same seed gives the same order', a, b);

/* rounds */
localStorage.removeItem(quiz.PROGRESS_KEY);
const round = quiz.newRound({ levels: ['state'], mode: 'click', limit: 5 });
eq('a round has the asked number of items', round.items.length, 5);
const first = quiz.currentItem(round);
const rightCode = first.q.answer_code;
const res = quiz.answerQuestion(round, { code: rightCode }, 1200);
ok('answering advances the round', res.correct && round.i === 1);
quiz.answerQuestion(round, { code: '__wrong__' }, 900);
eq('a wrong answer joins the retry queue', round.retry.length, 1);
eq('a wrong answer resets the streak', round.streak, 0);
const summary = quiz.roundSummary(round);
eq('summary counts two answers', summary.total, 2);
eq('summary puts the wrong one first', summary.review[0].correct, false);
eq('accuracy is rounded', summary.accuracy, 50);

/* daily ten is seeded by the date and always ten */
const daily = quiz.newRound({ levels: ['state', 'river', 'range'], mode: 'daily' });
eq('daily 10 is ten questions', daily.items.length, 10);
eq('daily 10 is reproducible', quiz.newRound({ levels: ['state', 'river', 'range'], mode: 'daily' }).seed, daily.seed);

/* region scoping */
const ne = quiz.buildDeck({ levels: ['state'], mode: 'click', region: 'northeast' });
ok('a regional round keeps only that region', ne.length > 0 && ne.every((q) => ['12', '13', '14', '15', '16', '17', '18'].includes(String(q.answer_code))), ne.map((q) => q.answer_code).join(','));

/* ------------------------------------------------------- phase 6: study */
const studio = app.studio;
const sample = studio._sample(questions);
ok('the sample progress object is not empty', Object.keys(sample).length > 0);
const agg = studio._aggregate(questions, sample);
ok('aggregation maps questions to states', Object.keys(agg.byState).length > 0);
ok('mastery is a fraction', Object.values(agg.byState).every((r) => r.mastery === null || (r.mastery >= 0 && r.mastery <= 1)));
ok('totals count attempts', agg.totals.seen > 0);
eq('totals never exceed the answers given', agg.totals.correct <= agg.totals.seen, true);

const plan = studio._plan(questions, sample, 7);
eq('a 7-day plan has 7 rows', plan.length, 7);
ok('every row is a date', plan.every((d) => d.date instanceof Date && !Number.isNaN(d.date.getTime())));
ok('day one collects what is due today', plan[0].count >= 0);

/* stateOfQuestion: the mapping the heatmap depends on */
const stOf = questions.filter((q) => studio.stateOfQuestion(q) !== null).length;
ok('most questions map to a state', stOf > questions.length * 0.5, stOf + '/' + questions.length);
eq('a state question maps to itself', studio.stateOfQuestion(questions.find((q) => q.id === 'q001')), '36');
eq('a park question maps through its state name', studio.stateOfQuestion(questions.find((q) => q.id === 'q037')), '18');

/* ---------------------------------------------------------------- report */
if (fails.length) {
  console.error('\n' + fails.length + ' failed:');
  fails.forEach((f) => console.error('  ✗ ' + f));
  console.error('\n' + pass + ' passed, ' + fails.length + ' failed');
  process.exit(1);
}
console.log(pass + ' checks passed.');
