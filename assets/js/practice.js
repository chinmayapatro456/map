/* practice.js — the drill engine behind the Practice tab.
 *
 * Three question types, all of them already in data/meta/questions.json:
 *
 *   map-click             click the state (or district) the question describes
 *   identify-highlighted  pick the right state from four options
 *   name-it               type the capital / river / range
 *
 * Country questions are the one exception: the world atlas is a separate
 * screen, so a country map-click is asked as a typed answer instead of
 * pretending the world map is on this canvas.
 *
 * The engine owns the panel and the map clicks while a drill is running;
 * app.js forwards clicks here through app.hooks.practice* and stops the
 * forwarding the moment Practice is left. Scores, the wrong-answer queue and
 * the 1 / 3 / 7-day ladder live in progress.js.
 *
 * Answers are codes (st_code, dt_code, iso3, fid) — never names — so a
 * question can be scored without a lookup table drifting underneath it.
 */

import { app, getJSON } from './state.js';
import { DATA } from './config.js';
import * as layers from './layers.js';
import * as progress from './progress.js';

const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

const SESSION_SIZE = 20;

/* ---------------------------------------------------------------- loading */
let bank = null;      /* { questions: [...] } */
let ids = null;       /* data/meta/feature-ids.json */
let dcode = null;     /* data/meta/district-codes.json */
let worldNames = null; /* iso3 -> country name, only if a country question runs */

async function loadBank() {
  if (bank) return bank;
  const [questions, featureIds, districts] = await Promise.all([
    getJSON(DATA + '/meta/questions.json'),
    getJSON(DATA + '/meta/feature-ids.json').catch(() => ({})),
    getJSON(DATA + '/meta/district-codes.json').catch(() => ({})),
  ]);
  ids = featureIds || {};
  dcode = districts || {};
  bank = { questions: (questions && questions.questions) || [] };
  return bank;
}

/* Country questions are typed, and the answer code is an ISO3 code. The name has
   to be in hand before the answer can be marked, so it is loaded with the bank
   rather than on demand: an unloaded table used to make every country question
   impossible to answer. */
async function ensureWorldNames() {
  if (worldNames) return worldNames;
  worldNames = {};
  try {
    const geo = await getJSON(DATA + '/world/countries.geojson');
    (geo.features || []).forEach((f) => {
      const p = f.properties || {};
      if (p.iso3) worldNames[p.iso3] = p.name || p.admin || p.iso3;
    });
  } catch (err) {
    worldNames = {};
  }
  return worldNames;
}

async function countryName(iso3) {
  await ensureWorldNames();
  return worldNames[iso3] || iso3;
}

/* ------------------------------------------------------------ answer keys */
const STOPWORDS = new Set([
  'the', 'of', 'a', 'an', 'river', 'rivers', 'range', 'ranges', 'mountain',
  'mountains', 'mt', 'mount', 'ra', 'hills', 'hill', 'plateau', 'national',
  'park', 'capital', 'city', 'state', 'india', 'indian', 'south', 'north',
]);

const norm = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOPWORDS.has(w))
    .join(' ')
    .trim();

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      row[j] = Math.min(
        prev[j] + 1,
        row[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    prev = row;
  }
  return prev[b.length];
}

/* does a typed answer name this feature? */
function namesMatch(input, name) {
  const a = norm(input);
  const b = norm(name);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 4 && (b.startsWith(a) || a.startsWith(b))) return true;
  if (a.length >= 5 && b.length >= 5 && levenshtein(a, b) <= 1) return true;
  return false;
}

function featureFor(code) {
  return (ids && ids[code]) || null;
}

function stateName(code) {
  const entry = (app.index || []).find((e) => e.st_code === code);
  return entry ? entry.name : null;
}

/* what to call an answer code in a review line */
function labelFor(code, q) {
  const f = featureFor(code);
  if (f && f.name) return f.name;
  const d = dcode && dcode[code];
  if (d && d.district) return d.district + (d.st_nm ? ', ' + d.st_nm : '');
  const st = stateName(code);
  if (st) return st;
  if (/^[A-Z]{3}$/.test(code)) return worldNames && worldNames[code] ? worldNames[code] : code;
  return code;
}

/* --------------------------------------------------------- question shape */
/* country map-click runs as a typed answer: the world atlas is a different
   screen, and a drill should never send the reader away mid-question */
function effectiveType(q) {
  if (q.type === 'map-click' && q.level === 'country') return 'name-it';
  return q.type;
}

function hintFor(q) {
  const t = effectiveType(q);
  if (t === 'map-click' && q.level === 'district') return 'Click the district on the map.';
  if (t === 'map-click') return 'Click the state on the map.';
  if (t === 'identify-highlighted') return 'Pick one of the four states.';
  if (q.level === 'country') return 'Type the country and press Enter.';
  if (q.level === 'capital') return 'Type the city and press Enter.';
  if (q.level === 'river') return 'Type the river and press Enter.';
  if (q.level === 'range') return 'Type the mountain system and press Enter.';
  return 'Type your answer and press Enter.';
}

/* --------------------------------------------------------------- session */
let session = null;
let panelEl = null;
let keyHandler = null;

const topics = () => {
  const set = new Set();
  (bank.questions || []).forEach((q) => (q.tags || []).forEach((t) => set.add(t)));
  return [...set].sort();
};

function filterQuestions({ topic, type, due }) {
  let list = bank.questions || [];
  if (due) return progress.dueQuestions(list);
  if (topic) list = list.filter((q) => (q.tags || []).includes(topic));
  if (type) list = list.filter((q) => effectiveType(q) === type);
  return list;
}

function shuffle(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* Four-choice questions ship with the right answer first in every one of them, so
   the order is dealt again per question. The order is stored on the session, not
   on the question: a retry deals a fresh hand, and the keyboard 1-4 keys follow
   what is on screen. */
function dealChoices(q) {
  if (!q || !q.choices || q.choices.length < 2) return null;
  /* a plain uniform shuffle: every slot is equally likely, including the first.
     Pushing the answer out of slot 1 would only trade one pattern for another. */
  return shuffle(q.choices);
}

function startSession(params) {
  const pool = filterQuestions(params);
  if (!pool.length) {
    session = { stage: 'empty', params };
    render();
    return;
  }
  const list = shuffle(pool).slice(0, params.size || SESSION_SIZE);
  session = {
    stage: 'run',
    params,
    list,
    index: 0,
    answers: [],
    startedAt: Date.now(),
    answered: false,
    picked: null,
    feedback: null,
  };
  prepareQuestion();
}

/* The map has to be in the right shape before the reader can click — and the
   question has to be drawn whatever its type. A typed or four-choice question
   used to return here without rendering, so a drill that opened on one of them
   showed the start screen with a question running behind it. */
async function prepareQuestion() {
  const q = current();
  if (!q) return;
  if (session) session.order = dealChoices(q);
  const t = effectiveType(q);
  if (t === 'name-it' && q.level === 'country') await ensureWorldNames();
  if (t === 'map-click' && q.level === 'district') {
    const d = dcode && dcode[q.answer_code];
    if (d && d.st_nm && app.districtState !== d.st_nm) {
      try {
        await layers.selectState(d.st_nm, { fit: true });
      } catch (err) {
        console.warn('practice: could not open ' + d.st_nm, err);
      }
    }
    if (app.hooks.crumbs) app.hooks.crumbs('state', { state: d ? d.st_nm : '' });
  } else if (t === 'map-click' && q.level === 'state') {
    if (app.districtGeo) layers.clearDistricts();
    if (app.hooks.crumbs) app.hooks.crumbs('india');
  }
  render();
}

const current = () => (session && session.stage === 'run' ? session.list[session.index] : null);

function score(correct) {
  const q = current();
  if (!q || session.answered) return;
  session.answered = true;
  session.picked = correct;
  session.answers.push({ id: q.id, correct });
  progress.record(q.id, correct, { topic: (q.tags || [])[0] || '' });
  session.feedback = correct
    ? { kind: 'ok', text: 'Correct.' }
    : { kind: 'bad', text: 'Not quite — the answer is ' + labelFor(q.answer_code, q) + '.' };
  render();
}

function advance() {
  if (!session || session.stage !== 'run') return;
  if (session.index + 1 >= session.list.length) {
    finish();
    return;
  }
  session.index += 1;
  session.answered = false;
  session.picked = null;
  session.feedback = null;
  prepareQuestion();
}

function finish() {
  const right = session.answers.filter((a) => a.correct).length;
  session.stage = 'summary';
  session.summary = {
    total: session.answers.length,
    right,
    wrong: session.answers.length - right,
    seconds: Math.round((Date.now() - session.startedAt) / 1000),
    params: session.params,
    wrongIds: session.answers.filter((a) => !a.correct).map((a) => a.id),
  };
  progress.saveSession({ at: new Date().toISOString(), ...session.summary });
  render();
}

/* retry the ones this session got wrong */
function retryWrong() {
  const idsWrong = new Set(session.summary.wrongIds);
  const list = session.list.filter((q) => idsWrong.has(q.id));
  if (!list.length) return;
  session = {
    stage: 'run',
    params: session.params,
    list,
    index: 0,
    answers: [],
    startedAt: Date.now(),
    answered: false,
    picked: null,
    feedback: null,
  };
  prepareQuestion();
}

/* A state's own drill: every question whose answer is that state or one of its
   districts. This is what the study panel's "Quiz this State" button asks for, so
   it has to work from a cold start — the bank is loaded first. */
export async function startForState(code) {
  const st = String(code || '');
  await loadBank();
  const pool = (bank.questions || []).filter((q) => {
    if (String(q.answer_code) === st) return true;
    const d = dcode && dcode[q.answer_code];
    return Boolean(d && String(d.st_code) === st);
  });
  if (!pool.length) {
    session = { stage: 'empty', params: { state: st } };
    render();
    return { started: false, count: 0 };
  }
  const list = shuffle(pool).slice(0, SESSION_SIZE);
  session = {
    stage: 'run',
    params: { state: st },
    list,
    index: 0,
    answers: [],
    startedAt: Date.now(),
    answered: false,
    picked: null,
    feedback: null,
  };
  prepareQuestion();
  return { started: true, count: list.length };
}

/* ------------------------------------------------------------- map clicks */
/* app.js calls these before its own handlers. Return true when the drill has
   taken the click, so a drill answer never also opens a study panel. */
export function onStateClick(props) {
  const q = current();
  if (!q || session.answered) return false;
  if (effectiveType(q) !== 'map-click' || q.level !== 'state') return false;
  if (!props || !props.st_code) return false;
  score(props.st_code === q.answer_code);
  return true;
}

export function onDistrictClick(props) {
  const q = current();
  if (!q || session.answered) return false;
  if (effectiveType(q) !== 'map-click' || q.level !== 'district') return false;
  if (!props || !props.dt_code) return false;
  score(props.dt_code === q.answer_code);
  return true;
}

/* leaving Practice must give the map back to the atlas */
export function stop() {
  if (keyHandler) {
    document.removeEventListener('keydown', keyHandler);
    keyHandler = null;
  }
  session = null;
}

export const active = () => !!session;

/* --------------------------------------------------------------- the view */
function topicTable() {
  const s = progress.stats(bank.questions || []);
  const rows = Object.keys(s.byTopic).sort();
  if (!rows.length) return '';
  return (
    '<table class="topic-table"><caption>Accuracy by topic</caption><thead><tr><th scope="col">Topic</th><th scope="col">Right</th><th scope="col">Wrong</th><th scope="col">Accuracy</th></tr></thead><tbody>' +
    rows
      .map((t) => {
        const r = s.byTopic[t];
        const n = r.right + r.wrong;
        const pct = n ? Math.round((r.right / n) * 100) : 0;
        return (
          '<tr><th scope="row">' +
          esc(t.replace(/-/g, ' ')) +
          '</th><td class="num">' +
          r.right +
          '</td><td class="num">' +
          r.wrong +
          '</td><td class="num">' +
          pct +
          '%</td></tr>'
        );
      })
      .join('') +
    '</tbody></table>'
  );
}

function viewIdle() {
  const s = progress.stats(bank.questions || []);
  const params = (session && session.params) || {};
  const due = progress.dueQuestions(bank.questions || []).length;
  const opts = (list, value) =>
    list
      .map(
        (v) =>
          '<option value="' + esc(v.value) + '"' + (v.value === value ? ' selected' : '') + '>' +
          esc(v.label) +
          '</option>'
      )
      .join('');

  const topicList = [{ value: '', label: 'Every topic' }].concat(
    topics().map((t) => ({ value: t, label: t.replace(/-/g, ' ') }))
  );
  const typeList = [
    { value: '', label: 'Every type' },
    { value: 'map-click', label: 'Click the map' },
    { value: 'identify-highlighted', label: 'Choose one of four' },
    { value: 'name-it', label: 'Name it' },
  ];

  return (
    '<div class="practice-card">' +
    '<p class="eyebrow">Practice</p>' +
    '<h3>Map drills from the atlas\'s own data</h3>' +
    '<p class="practice-stat"><b>' + (bank.questions || []).length + '</b><span>questions, every answer keyed to a code in this atlas</span></p>' +
    '<div class="practice-filters">' +
    '<label>Topic<select id="p-topic" aria-label="Question topic">' + opts(topicList, params.topic || '') + '</select></label>' +
    '<label>Type<select id="p-type" aria-label="Question type">' + opts(typeList, params.type || '') + '</select></label>' +
    '<label>Length<select id="p-size" aria-label="Session length">' +
    opts([{ value: '10', label: '10 questions' }, { value: '20', label: '20 questions' }, { value: '40', label: '40 questions' }], String(params.size || SESSION_SIZE)) +
    '</select></label>' +
    '</div>' +
    '<div class="practice-actions">' +
    '<button class="chip primary" id="p-start">Start a drill</button>' +
    (due ? '<button class="chip" id="p-due">Revise ' + due + ' due</button>' : '') +
    (s.answered ? '<button class="chip" id="p-again">Drill what I got wrong</button>' : '') +
    '</div>' +
    (s.answered
      ? '<p class="practice-meta">' +
        s.right +
        ' right · ' +
        s.wrong +
        ' wrong · ' +
        Math.round((s.accuracy || 0) * 100) +
        '% overall across ' +
        s.answered +
        ' questions</p>'
      : '') +
    topicTable() +
    '<p class="foot-note">Scores stay in this browser. A wrong answer comes back on a 1 / 3 / 7-day ladder.</p>' +
    '</div>'
  );
}

function viewRun() {
  const q = current();
  if (!q) return '';
  const t = effectiveType(q);
  const n = session.list.length;
  const i = session.index + 1;
  const right = session.answers.filter((a) => a.correct).length;

  let answerArea = '';
  const shown = (session.order && session.order.length ? session.order : q.choices) || [];
  if (t === 'identify-highlighted' && shown.length) {
    answerArea =
      '<div class="q-choices" role="group" aria-label="Answer choices">' +
      shown
        .map((code, k) => {
          const label = labelFor(code, q);
          const isRight = session.answered && code === q.answer_code;
          const isWrong = session.answered && !isRight && session.choicesPicked === code;
          const cls = isRight ? ' is-right' : isWrong ? ' is-wrong' : '';
          /* the tint is the second signal: the word and the glyph come first */
          const mark = isRight
            ? '<span class="q-mark"><svg class="ico" aria-hidden="true"><use href="#i-check"/></svg><span class="sr-only">Correct:</span></span>'
            : isWrong
              ? '<span class="q-mark"><svg class="ico" aria-hidden="true"><use href="#i-close"/></svg><span class="sr-only">Wrong:</span></span>'
              : '<span class="q-mark" aria-hidden="true"></span>';
          return (
            '<button class="q-choice' + cls + '" data-code="' + esc(code) + '"' +
            (session.answered ? ' disabled' : '') + '>' + mark +
            '<span class="q-key">' + (k + 1) + '</span>' + esc(label) + '</button>'
          );
        })
        .join('') +
      '</div>';
  } else if (t === 'name-it') {
    answerArea =
      '<form class="q-form" id="q-form" autocomplete="off">' +
      '<label class="sr-only" for="q-input">Your answer</label>' +
      '<input id="q-input" type="text" placeholder="Type your answer…" ' +
      (session.answered ? 'disabled ' : '') + 'autocomplete="off" />' +
      '<button class="chip primary" type="submit"' + (session.answered ? ' disabled' : '') + '>Check</button>' +
      '</form>';
  } else {
    answerArea = '<p class="q-hint">' + esc(hintFor(q)) + '</p>';
  }

  const feedback = session.feedback
    ? '<p class="q-feedback ' + session.feedback.kind + '" role="status">' +
      '<svg class="ico" aria-hidden="true"><use href="' +
      (session.feedback.kind === 'ok' ? '#i-check' : '#i-alert') +
      '"/></svg>' +
      esc(session.feedback.text) +
      '</p>'
    : '';

  return (
    '<div class="practice-card q-card">' +
    '<div class="q-head"><span class="eyebrow">Question ' + i + ' of ' + n + '</span>' +
    '<span class="q-score">' + right + ' right · ' +
    (session.answered ? Math.round((right / (session.index + 1)) * 100) : 0) + '% so far</span></div>' +
    '<button class="practice-exit" id="p-exit">' +
    '<svg class="ico" aria-hidden="true"><use href="#i-map"/></svg>Exit practice</button>' +
    '<div class="q-bar" aria-hidden="true"><span style="width:' + Math.round((session.index / n) * 100) + '%"></span></div>' +
    '<p class="q-prompt">' + esc(q.question) + '</p>' +
    '<p class="q-hint">' + esc(hintFor(q)) + '</p>' +
    answerArea +
    feedback +
    (session.answered
      ? '<p class="q-explain">' + esc(q.explain || '') + (q.source ? ' <span class="q-source">Source: ' + esc(q.source) + '</span>' : '') + '</p>' +
        '<div class="practice-actions"><button class="chip primary" id="q-next">' +
        (session.index + 1 >= n ? 'See the summary' : 'Next question') +
        '</button><button class="chip" id="q-skip">Skip</button></div>'
      : '<div class="practice-actions"><button class="chip" id="q-skip">Skip</button>' +
        (q.difficulty ? '<span class="q-diff" title="Difficulty">' + '●'.repeat(q.difficulty) + '○'.repeat(3 - q.difficulty) + '</span>' : '') +
        '</div>') +
    '</div>'
  );
}

function viewSummary() {
  const s = session.summary;
  const pct = s.total ? Math.round((s.right / s.total) * 100) : 0;
  return (
    '<div class="practice-card practice-summary">' +
    '<p class="eyebrow">Session done</p>' +
    '<h3>' + s.right + ' of ' + s.total + ' right — ' + pct + '%</h3>' +
    '<p class="practice-meta">' + s.seconds + ' seconds · ' + (s.wrong ? s.wrong + ' to revise' : 'nothing wrong') + '</p>' +
    '<div class="practice-actions">' +
    (s.wrong ? '<button class="chip primary" id="p-retry">Retry the ' + s.wrong + ' I missed</button>' : '') +
    '<button class="chip" id="p-new">New drill</button>' +
    '<button class="chip" id="p-exit">Back to the map</button>' +
    '</div>' +
    topicTable() +
    '</div>'
  );
}

function render() {
  if (!panelEl) return;
  if (!session || session.stage === 'idle') {
    panelEl.innerHTML = viewIdle();
  } else if (session.stage === 'empty') {
    const st = (session.params && session.params.state) || '';
    const stName = st ? stateName(st) || 'this state' : '';
    panelEl.innerHTML =
      '<div class="practice-card"><p class="eyebrow">Practice</p>' +
      '<h3>No questions match that filter</h3>' +
      '<p>' +
      (st
        ? 'The bank carries no question whose answer is in ' + esc(stName) + '. Pick a topic instead.'
        : 'Nothing in the bank carries that topic and type together. Widen the filter and start again.') +
      '</p>' +
      '<div class="practice-actions"><button class="chip primary" id="p-new">Back to the filters</button></div></div>';
  } else if (session.stage === 'summary') {
    panelEl.innerHTML = viewSummary();
  } else {
    panelEl.innerHTML = viewRun();
  }
  wire();
}

function readFilters() {
  const val = (id) => {
    const el = document.getElementById(id);
    return el ? el.value : '';
  };
  return {
    topic: val('p-topic'),
    type: val('p-type'),
    size: Number(val('p-size')) || SESSION_SIZE,
  };
}

function wire() {
  const on = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', fn);
  };

  on('p-start', () => startSession(readFilters()));
  on('p-due', () => startSession({ due: true, size: 20 }));
  on('p-new', () => {
    session = { stage: 'idle', params: { topic: '', type: '' } };
    render();
  });
  on('p-retry', retryWrong);
  /* leaving a drill hands the map back where it was: setMode restores the
     India extent and the layers the reader had before practising */
  on('p-exit', () => {
    if (app.hooks.setMode) app.hooks.setMode('explore');
    else if (app.hooks.resetView) app.hooks.resetView();
  });
  on('q-next', advance);
  on('q-skip', () => {
    if (!session.answered) score(false);
    else advance();
  });
  on('p-again', () => startSession({ due: true, size: SESSION_SIZE }));

  /* four-choice answering */
  panelEl.querySelectorAll('.q-choice').forEach((btn) => {
    btn.addEventListener('click', () => {
      const q = current();
      if (!q || session.answered) return;
      session.choicesPicked = btn.dataset.code;
      score(btn.dataset.code === q.answer_code);
    });
  });

  /* typed answering */
  const form = document.getElementById('q-form');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('q-input');
      const q = current();
      if (!q || session.answered || !input) return;
      const answer = input.value;
      const t = effectiveType(q);
      let ok = false;
      if (q.level === 'country') {
        const name = (worldNames && worldNames[q.answer_code]) || q.answer_code;
        ok = namesMatch(answer, name);
      } else {
        const f = featureFor(q.answer_code);
        ok = namesMatch(answer, (f && f.name) || labelFor(q.answer_code, q));
      }
      if (!ok && !answer.trim()) return;
      session.typedAnswer = answer;
      if (!ok) {
        /* one name-it near-miss is worth naming: show what was read */
        session.typedNote = 'You typed “' + answer + '”.';
      }
      score(ok);
    });
  }
}

/* ------------------------------------------------------------ keyboard */
function wireKeys() {
  if (keyHandler) return;
  keyHandler = (e) => {
    if (!session || session.stage !== 'run') return;
    const tag = String((e.target && e.target.tagName) || '').toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select';

    if (e.key === 'Enter') {
      if (session.answered && !typing) {
        e.preventDefault();
        advance();
      }
      return;
    }
    if (typing) return;
    const q = current();
    if (!q) return;
    if (session.answered) return;
    if (/^[1-4]$/.test(e.key) && effectiveType(q) === 'identify-highlighted') {
      const btn = panelEl.querySelectorAll('.q-choice')[Number(e.key) - 1];
      if (btn) {
        e.preventDefault();
        btn.click();
      }
    }
  };
  document.addEventListener('keydown', keyHandler);
}

/* ---------------------------------------------------------------- mount */
export async function mount(panel, params = {}) {
  panelEl = panel;
  if (!panelEl) return;
  await loadBank();
  wireKeys();

  /* the study panel can ask for one state's drill; it must win over a topic
     request, because it was clicked more recently */
  if (params.state) {
    panelEl.dataset.signature = JSON.stringify({ state: params.state });
    await startForState(params.state);
    return;
  }

  /* a deep link asks for a specific topic and type: start straight away */
  const asked = { topic: params.topic || '', type: params.type || '', size: SESSION_SIZE };
  const signature = JSON.stringify(asked);
  if (panelEl.dataset.signature === signature && session) {
    render();
    return;
  }
  panelEl.dataset.signature = signature;

  if (asked.topic || asked.type) {
    startSession(asked);
  } else {
    session = { stage: 'idle', params: asked };
    render();
  }
}
