/* study.js — PHASE-6: retention tools.
   ============================================================================
   Progress dashboard (heatmap + weakest list), bookmarks, local notes,
   flashcards, a revision planner, printable outline maps, an enhanced PNG
   export, current-affairs pins and the local-data controls.

   It READS the Phase-1 progress store and never writes to it, except through
   quiz.js's own resetProgress(). Everything else lives under its own keys, all
   on this device:

     bharatmap.bookmarks.v1   [{type, code, name, added}]
     bharatmap.notes.v1       {"state:32": "text", "district:724": "text"}
     bharatmap.study.v1       {heat: false, plan: 7, cardIndex: 0}

   No accounts, no sync, no third-party anything. The Data tab can export,
   import and wipe the lot. */

import { app, setStatus } from './state.js';
import * as quiz from './quiz.js';
import * as news from './news.js';
import * as exporter from './export.js';

const KEYS = {
  bookmarks: 'bharatmap.bookmarks.v1',
  notes: 'bharatmap.notes.v1',
  prefs: 'bharatmap.study.v1',
};

const TABS = ['progress', 'saved', 'notes', 'cards', 'plan', 'news', 'print', 'data'];

const state = {
  open: false,
  tab: 'progress',
  selection: null,
  cards: { deck: [], i: 0, flipped: false },
  prefs: { heat: false, plan: 7 },
  preview: false,
  heat: false,
};

const $ = (id) => document.getElementById(id);

const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

/* ------------------------------------------------------------------ storage */
function readStore(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed === null || parsed === undefined ? fallback : parsed;
  } catch (err) {
    console.warn('store read', key, err);
    return fallback;
  }
}

function writeStore(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn('store write', key, err);
  }
}

/* -------------------------------------------------------------- selection */
export function setSelection(type, code, name) {
  if (!type || code === undefined || code === null) return;
  state.selection = { type, code: String(code), name: name || '' };
  markBookmarkButton();
  if (state.open && state.tab === 'notes') renderNotes();
}

function selectionKey(sel) {
  const s = sel || state.selection;
  return s ? s.type + ':' + s.code : null;
}

/* -------------------------------------------------------------- bookmarks */
export function bookmarks() {
  const list = readStore(KEYS.bookmarks, []);
  return Array.isArray(list) ? list : [];
}

function isBookmarked(sel) {
  const key = selectionKey(sel);
  if (!key) return false;
  return bookmarks().some((b) => b.type + ':' + b.code === key);
}

export function toggleBookmark(sel) {
  const s = sel || state.selection;
  if (!s) {
    setStatus('Open a state, district or country first, then save it.');
    setTimeout(() => setStatus(''), 3000);
    return;
  }
  const list = bookmarks();
  const key = s.type + ':' + s.code;
  const at = list.findIndex((b) => b.type + ':' + b.code === key);
  if (at >= 0) {
    list.splice(at, 1);
    setStatus('Removed from your saved list.');
  } else {
    list.push({ type: s.type, code: s.code, name: s.name, added: new Date().toISOString() });
    setStatus('Saved for revision.');
  }
  writeStore(KEYS.bookmarks, list);
  setTimeout(() => setStatus(''), 2400);
  markBookmarkButton();
  if (state.open) renderTab();
}

function markBookmarkButton() {
  const btn = $('study-mark');
  if (!btn) return;
  const on = isBookmarked();
  btn.classList.toggle('is-on', on);
  btn.setAttribute('aria-pressed', String(on));
  btn.title = on ? 'Remove from your saved list' : 'Save this for revision';
  btn.textContent = on ? '★' : '☆';
}

function openBookmark(b) {
  if (b.type === 'state' && app.hooks.selectState) {
    app.hooks.selectState(b.name, { fit: true });
  } else if (b.type === 'district') {
    const f = app.districtGeo
      ? app.districtGeo.features.find((x) => String(x.properties.dt_code) === String(b.code))
      : null;
    if (f && app.hooks.clickDistrict) app.hooks.clickDistrict(f.properties);
    else if (app.hooks.selectState) app.hooks.selectState(b.state || b.name, { fit: true });
  } else if (b.type === 'country' && app.world && app.world.geo) {
    const f = app.world.geo.features.find((x) => x.properties.iso3 === b.code);
    if (f && app.hooks.openCountry) app.hooks.openCountry(f.properties);
  }
}

/* ------------------------------------------------------------------ notes */
export function notes() {
  const obj = readStore(KEYS.notes, {});
  return obj && typeof obj === 'object' ? obj : {};
}

function noteFor(sel) {
  const key = selectionKey(sel);
  return key ? notes()[key] || '' : '';
}

function saveNote(sel, text) {
  const key = selectionKey(sel);
  if (!key) return;
  const all = notes();
  if (text && text.trim()) all[key] = text;
  else delete all[key];
  writeStore(KEYS.notes, all);
}

/* ------------------------------------------------------------ aggregation */
/* Which state a question belongs to: its own `region`, the state it answers
   for, or the state its feature sits in. */
export function stateOfQuestion(q) {
  if (!q) return null;
  if (q.region) return String(q.region);
  if (q.level === 'state' || q.level === 'capital') return String(q.answer_code);
  if (q.level === 'district') {
    const f = app.districtGeo
      ? app.districtGeo.features.find((x) => String(x.properties.dt_code) === String(q.answer_code))
      : null;
    if (f) return String(f.properties.st_code);
    return q.region ? String(q.region) : null;
  }
  if (q.level === 'river' || q.level === 'range' || q.level === 'park' || q.level === 'ramsar' || q.level === 'highway') {
    const f = quiz.resolveFeature(q.level, q.answer_code);
    const nm = f && f.props && (f.props.state || f.props.st_nm);
    if (nm && app.notes) {
      const hit = Object.entries(app.notes).find(([, v]) => v && v.name === nm);
      if (hit) return hit[0];
    }
  }
  return null;
}

/* Per-state mastery from the progress store. Pure: give it any progress object
   and it renders — which is how the dashboard is tested without Phase 1. */
export function aggregate(questions, progress) {
  const byState = {};
  const totals = { seen: 0, correct: 0, mastered: 0, questions: 0, boxes: [0, 0, 0, 0, 0] };
  (questions || []).forEach((q) => {
    const st = stateOfQuestion(q);
    const p = progress[q.id];
    totals.questions += 1;
    if (!st) return;
    const row = byState[st] || (byState[st] = { seen: 0, correct: 0, boxSum: 0, n: 0 });
    if (!p) return;
    row.seen += p.seen || 0;
    row.correct += p.correct || 0;
    row.boxSum += p.box || 0;
    row.n += 1;
    totals.seen += p.seen || 0;
    totals.correct += p.correct || 0;
    totals.boxes[Math.min(4, Math.max(0, p.box || 0))] += 1;
    if ((p.box || 0) >= quiz.MAX_BOX) totals.mastered += 1;
  });
  Object.values(byState).forEach((r) => {
    r.mastery = r.seen ? Math.min(1, r.correct / r.seen) : null;
    r.avgBox = r.n ? r.boxSum / r.n : 0;
  });
  return { byState, totals };
}

/* A hand-made progress object so the dashboard can be reviewed (and tested)
   before any real round has been played. */
export function sampleProgress(questions) {
  const out = {};
  (questions || []).forEach((q, i) => {
    if (i % 3 === 0) return;
    const correct = i % 4 === 0 ? 1 : i % 5 === 0 ? 0 : 2;
    out[q.id] = {
      seen: 3,
      correct,
      lastSeen: new Date(Date.now() - (i % 7) * 86400000).toISOString(),
      box: i % 4 === 0 ? 0 : i % 5 === 0 ? 1 : i % 3 === 0 ? 4 : 2,
    };
  });
  return out;
}

function currentProgress() {
  if (state.preview) return state.previewData || {};
  return quiz.readProgress();
}

/* --------------------------------------------------------------- heatmap */
function heatColours() {
  const dark = app.theme === 'dark';
  return dark
    ? { weak: '#ef4444', mid: '#fbbf24', strong: '#34d399', none: '#1b2a3d' }
    : { weak: '#dc2626', mid: '#f59e0b', strong: '#059669', none: '#e2e8f0' };
}

function ensureHeatLayer() {
  const m = app.map;
  if (!m || !m.getSource('states')) return;
  const c = heatColours();
  if (!m.getLayer('progress-heat')) {
    m.addLayer(
      {
        id: 'progress-heat',
        type: 'fill',
        source: 'states',
        paint: {
          'fill-color': [
            'case',
            ['==', ['feature-state', 'mastery'], null], c.none,
            ['interpolate', ['linear'], ['feature-state', 'mastery'],
              0, c.weak, 0.5, c.mid, 1, c.strong],
          ],
          'fill-opacity': [
            'case',
            ['==', ['feature-state', 'mastery'], null], 0.06,
            0.55,
          ],
        },
      },
      m.getLayer('states-line') ? 'states-line' : undefined
    );
  }
}

function applyHeat() {
  const m = app.map;
  if (!m || !m.getSource('states')) return;
  /* the India layers belong to Explore; another mode must not inherit them */
  const on = state.heat && app.mode === 'explore';
  if (m.getLayer('progress-heat')) {
    m.setLayoutProperty('progress-heat', 'visibility', on ? 'visible' : 'none');
  }
  if (!on) return;
  ensureHeatLayer();
  const { byState } = aggregate(quiz.allQuestions(), currentProgress());
  (app.statesGeo ? app.statesGeo.features : []).forEach((f, id) => {
    const row = byState[String(f.properties.st_code)];
    m.setFeatureState({ source: 'states', id }, { mastery: row && row.mastery !== null ? row.mastery : null });
  });
}

function setHeat(on) {
  state.heat = !!on;
  state.prefs.heat = state.heat;
  writeStore(KEYS.prefs, state.prefs);
  if (state.heat) ensureHeatLayer();
  applyHeat();
  renderTab();
}

/* ---------------------------------------------------------------- the views */
function renderTab() {
  TABS.forEach((t) => {
    const panel = document.querySelector('[data-panel="' + t + '"]');
    if (panel) panel.hidden = t !== state.tab;
    const tab = document.querySelector('.studio-tab[data-tab="' + t + '"]');
    if (tab) {
      tab.classList.toggle('is-active', t === state.tab);
      tab.setAttribute('aria-selected', String(t === state.tab));
    }
  });
  const title = $('studio-title');
  if (title) title.textContent = TAB_TITLES[state.tab] || 'Study tools';
  if (state.tab === 'progress') renderProgress();
  else if (state.tab === 'saved') renderSaved();
  else if (state.tab === 'notes') renderNotes();
  else if (state.tab === 'cards') renderCards();
  else if (state.tab === 'plan') renderPlan();
  else if (state.tab === 'news') renderNews();
  else if (state.tab === 'print') renderPrint();
  else if (state.tab === 'data') renderData();
}

const TAB_TITLES = {
  progress: 'Progress',
  saved: 'Saved for revision',
  notes: 'My notes',
  cards: 'Flashcards',
  plan: 'Revision plan',
  news: 'In the news',
  print: 'Print & export',
  data: 'My data',
};

function setTab(tab) {
  if (!TABS.includes(tab)) tab = 'progress';
  state.tab = tab;
  renderTab();
}

/* ---------------------------------------------------------------- progress */
function renderProgress() {
  const box = $('studio-progress');
  if (!box) return;
  box.innerHTML = '';

  const questions = quiz.allQuestions();
  const progress = currentProgress();
  const { byState, totals } = aggregate(questions, progress);
  const due = quiz.dueQuestions(questions);
  const mastered = Object.values(progress).filter((p) => (p.box || 0) >= quiz.MAX_BOX).length;
  const attempted = Object.keys(progress).length;
  const accuracy = totals.seen ? Math.round((totals.correct / totals.seen) * 100) : 0;

  const grid = document.createElement('div');
  grid.className = 'studio-stats';
  [
    [attempted + ' / ' + questions.length, 'questions attempted'],
    [accuracy + '%', 'accuracy'],
    [mastered, 'mastered (box 4)'],
    [due.length, 'due now'],
  ].forEach(([big, small]) => {
    const d = document.createElement('div');
    d.className = 'studio-stat';
    d.innerHTML = '<b>' + esc(big) + '</b><span>' + esc(small) + '</span>';
    grid.appendChild(d);
  });
  box.appendChild(grid);

  const controls = document.createElement('div');
  controls.className = 'studio-controls';

  const heatWrap = document.createElement('label');
  heatWrap.className = 'row inline';
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.checked = state.heat;
  cb.addEventListener('change', () => setHeat(cb.checked));
  heatWrap.appendChild(cb);
  heatWrap.appendChild(document.createTextNode(' Heatmap on the map'));
  controls.appendChild(heatWrap);

  const preview = document.createElement('button');
  preview.type = 'button';
  preview.className = 'chip' + (state.preview ? ' is-on' : '');
  preview.textContent = state.preview ? 'Sample data on' : 'Preview with sample data';
  preview.addEventListener('click', () => {
    state.preview = !state.preview;
    state.previewData = state.preview ? sampleProgress(questions) : null;
    applyHeat();
    renderProgress();
  });
  controls.appendChild(preview);
  box.appendChild(controls);

  if (!questions.length) {
    const p = document.createElement('p');
    p.className = 'studio-empty';
    p.textContent = 'No questions loaded yet — open Practice once to load the question bank.';
    box.appendChild(p);
    return;
  }

  if (state.preview) {
    const note = document.createElement('p');
    note.className = 'studio-note';
    note.textContent = 'Showing a hand-made sample so you can see the dashboard before you play. Nothing is saved.';
    box.appendChild(note);
  }

  /* weakest states */
  const weak = Object.entries(byState)
    .filter(([, r]) => r.mastery !== null)
    .sort((a, b) => a[1].mastery - b[1].mastery)
    .slice(0, 10);

  const h = document.createElement('h3');
  h.className = 'studio-h';
  h.textContent = 'Weakest states';
  box.appendChild(h);

  if (!weak.length) {
    const p = document.createElement('p');
    p.className = 'studio-empty';
    p.textContent = 'Nothing to rank yet — play a round and this list fills in.';
    box.appendChild(p);
  } else {
    const ul = document.createElement('ul');
    ul.className = 'studio-list';
    weak.forEach(([code, row]) => {
      const name = (app.notes[code] && app.notes[code].name) || 'State ' + code;
      const li = document.createElement('li');
      li.innerHTML =
        '<span class="studio-row-main"></span><span class="studio-meter"><i style="width:' +
        Math.round(row.mastery * 100) +
        '%"></i></span><span class="studio-row-num">' +
        Math.round(row.mastery * 100) + '%</span>';
      li.querySelector('.studio-row-main').textContent = name;
      li.addEventListener('click', () => {
        if (app.hooks.selectState) app.hooks.selectState(name, { fit: true });
      });
      ul.appendChild(li);
    });
    box.appendChild(ul);
  }

  /* weakest questions */
  const weakQ = questions
    .filter((q) => progress[q.id] && (progress[q.id].box || 0) === 0)
    .sort((a, b) => (progress[b.id].seen || 0) - (progress[a.id].seen || 0))
    .slice(0, 8);

  const h2 = document.createElement('h3');
  h2.className = 'studio-h';
  h2.textContent = 'Questions you keep missing';
  box.appendChild(h2);

  if (!weakQ.length) {
    const p = document.createElement('p');
    p.className = 'studio-empty';
    p.textContent = 'Nothing in box 0 — either you are clean, or you have not started.';
    box.appendChild(p);
  } else {
    const ul = document.createElement('ul');
    ul.className = 'studio-list';
    weakQ.forEach((q) => {
      const li = document.createElement('li');
      li.innerHTML = '<span class="studio-row-main"></span><span class="studio-row-num">' +
        (progress[q.id].seen || 0) + '×</span>';
      li.querySelector('.studio-row-main').textContent = q.question;
      li.addEventListener('click', () => {
        if (app.quiz) app.quiz.start({ mode: 'click', levels: [q.level], ids: [q.id] });
      });
      ul.appendChild(li);
    });
    box.appendChild(ul);
  }

  const actions = document.createElement('div');
  actions.className = 'studio-actions';
  const practise = document.createElement('button');
  practise.type = 'button';
  practise.className = 'chip primary';
  practise.textContent = 'Practise the ' + due.length + ' due';
  practise.disabled = !due.length;
  practise.addEventListener('click', () => {
    const levels = [...new Set(due.map((q) => q.level))];
    if (app.quiz) app.quiz.start({ mode: 'click', levels, ids: due.map((q) => q.id) });
  });
  actions.appendChild(practise);

  const daily = document.createElement('button');
  daily.type = 'button';
  daily.className = 'chip';
  daily.textContent = 'Daily 10';
  daily.addEventListener('click', () => {
    if (app.quiz) app.quiz.start({ mode: 'daily', levels: ['state'] });
  });
  actions.appendChild(daily);
  box.appendChild(actions);
}

/* -------------------------------------------------------------------- saved */
function renderSaved() {
  const box = $('studio-saved');
  if (!box) return;
  box.innerHTML = '';
  const list = bookmarks();

  const head = document.createElement('div');
  head.className = 'studio-controls';
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'chip primary';
  add.textContent = isBookmarked() ? '★ Saved' : '☆ Save what is open';
  add.addEventListener('click', () => toggleBookmark());
  head.appendChild(add);
  box.appendChild(head);

  if (!list.length) {
    const p = document.createElement('p');
    p.className = 'studio-empty';
    p.textContent = 'Open a state or district and press the star to keep it here.';
    box.appendChild(p);
    return;
  }

  const ul = document.createElement('ul');
  ul.className = 'studio-list';
  list
    .slice()
    .sort((a, b) => String(b.added).localeCompare(String(a.added)))
    .forEach((b) => {
      const li = document.createElement('li');
      li.innerHTML = '<span class="studio-row-main"></span><span class="studio-row-num"></span>';
      li.querySelector('.studio-row-main').textContent = b.name || b.code;
      li.querySelector('.studio-row-num').textContent = b.type;
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'studio-x';
      del.title = 'Remove';
      del.textContent = '×';
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleBookmark(b);
        renderSaved();
      });
      li.appendChild(del);
      li.addEventListener('click', () => openBookmark(b));
      ul.appendChild(li);
    });
  box.appendChild(ul);
}

/* -------------------------------------------------------------------- notes */
function renderNotes() {
  const box = $('studio-notes');
  if (!box) return;
  box.innerHTML = '';
  const sel = state.selection;
  if (!sel) {
    const p = document.createElement('p');
    p.className = 'studio-empty';
    p.textContent = 'Open a state or district on the map, then write here. Notes stay on this device.';
    box.appendChild(p);
    return;
  }
  const label = document.createElement('p');
  label.className = 'studio-label';
  label.textContent = sel.type + ' · ' + (sel.name || sel.code);
  box.appendChild(label);

  const ta = document.createElement('textarea');
  ta.className = 'studio-textarea';
  ta.rows = 8;
  ta.placeholder = 'What did you get wrong about this place? What will you check next time?';
  ta.value = noteFor(sel);
  ta.addEventListener('input', () => saveNote(sel, ta.value));
  box.appendChild(ta);

  const foot = document.createElement('p');
  foot.className = 'studio-note';
  foot.textContent = 'Saved as you type. Local only.';
  box.appendChild(foot);

  const all = notes();
  const keys = Object.keys(all);
  if (keys.length) {
    const h = document.createElement('h3');
    h.className = 'studio-h';
    h.textContent = 'All my notes (' + keys.length + ')';
    box.appendChild(h);
    const ul = document.createElement('ul');
    ul.className = 'studio-list';
    keys.forEach((key) => {
      const [type, code] = key.split(':');
      const li = document.createElement('li');
      li.innerHTML = '<span class="studio-row-main"></span><span class="studio-row-num"></span>';
      li.querySelector('.studio-row-main').textContent = String(all[key]).slice(0, 70);
      li.querySelector('.studio-row-num').textContent = type + ' ' + code;
      li.addEventListener('click', () => {
        if (type === 'state' && app.notes[code] && app.hooks.selectState) {
          app.hooks.selectState(app.notes[code].name, { fit: true });
        }
        setSelection(type, code, type === 'state' && app.notes[code] ? app.notes[code].name : code);
        renderNotes();
      });
      ul.appendChild(li);
    });
    box.appendChild(ul);
  }
}

/* --------------------------------------------------------------- flashcards */
function buildCards() {
  const cards = [];
  quiz.allQuestions().forEach((q) => {
    const f = quiz.resolveFeature(q.level, q.answer_code);
    if (!f) return;
    cards.push({
      front: q.question,
      back: f.name + (q.explain ? ' — ' + q.explain : ''),
      id: q.id,
    });
  });
  Object.entries(app.notes || {}).forEach(([code, rec]) => {
    if (!rec || code === '_meta' || !rec.name) return;
    const bits = [rec.zone, rec.drainage, rec.forest].filter(Boolean);
    const extra = (rec.exam_notes || []).slice(0, 2);
    if (!bits.length && !extra.length) return;
    cards.push({
      front: 'What do you know about ' + rec.name + '?',
      back: bits.concat(extra).join(' · '),
      id: 'note:' + code,
    });
  });
  return cards;
}

function renderCards() {
  const box = $('studio-cards');
  if (!box) return;
  box.innerHTML = '';
  if (!state.cards.deck.length) {
    state.cards.deck = quiz.shuffle(buildCards(), Math.random);
    state.cards.i = 0;
    state.cards.flipped = false;
  }
  const deck = state.cards.deck;
  if (!deck.length) {
    const p = document.createElement('p');
    p.className = 'studio-empty';
    p.textContent = 'No cards yet — open Practice once so the question bank loads.';
    box.appendChild(p);
    return;
  }
  const card = deck[state.cards.i % deck.length];

  const wrap = document.createElement('div');
  wrap.className = 'flashcard' + (state.cards.flipped ? ' is-flipped' : '');
  const front = document.createElement('p');
  front.className = 'flashcard-text';
  front.textContent = state.cards.flipped ? card.back : card.front;
  wrap.appendChild(front);
  wrap.addEventListener('click', () => {
    state.cards.flipped = !state.cards.flipped;
    renderCards();
  });
  box.appendChild(wrap);

  const meta = document.createElement('p');
  meta.className = 'studio-note';
  const stat = quiz.statFor(card.id, currentProgress());
  meta.textContent =
    (state.cards.i % deck.length) + 1 + ' of ' + deck.length + ' · box ' + stat.box +
    ' · seen ' + stat.seen + '× · tap the card to flip';
  box.appendChild(meta);

  const actions = document.createElement('div');
  actions.className = 'studio-actions';
  const prev = document.createElement('button');
  prev.type = 'button';
  prev.className = 'chip';
  prev.textContent = 'Previous';
  prev.addEventListener('click', () => {
    state.cards.i = (state.cards.i - 1 + deck.length) % deck.length;
    state.cards.flipped = false;
    renderCards();
  });
  const next = document.createElement('button');
  next.type = 'button';
  next.className = 'chip primary';
  next.textContent = 'Next card';
  next.addEventListener('click', () => {
    state.cards.i = (state.cards.i + 1) % deck.length;
    state.cards.flipped = false;
    renderCards();
  });
  const again = document.createElement('button');
  again.type = 'button';
  again.className = 'chip';
  again.textContent = 'Reshuffle';
  again.addEventListener('click', () => {
    state.cards.deck = quiz.shuffle(buildCards(), Math.random);
    state.cards.i = 0;
    state.cards.flipped = false;
    renderCards();
  });
  actions.appendChild(prev);
  actions.appendChild(next);
  actions.appendChild(again);
  box.appendChild(actions);
}

/* ------------------------------------------------------------------- planner */
/* Leitner gaps: box 0 today, then 1, 3, 7 and 14 days. The planner just counts
   what falls due on each of the next N days. */
export function planDays(questions, progress, days, now = Date.now()) {
  const out = [];
  for (let d = 0; d < days; d += 1) {
    const dayStart = new Date(now + d * 86400000);
    dayStart.setHours(0, 0, 0, 0);
    const from = dayStart.getTime();
    const to = from + 86400000;
    const due = (questions || []).filter((q) => {
      const p = (progress || {})[q.id];
      if (!p || !p.lastSeen) return d === 0;
      const at = quiz.dueAt(p);
      return at >= from && at < to;
    });
    out.push({ date: new Date(from), count: due.length, ids: due.map((q) => q.id) });
  }
  return out;
}

function renderPlan() {
  const box = $('studio-plan');
  if (!box) return;
  box.innerHTML = '';

  const controls = document.createElement('div');
  controls.className = 'studio-controls';
  [7, 30].forEach((n) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + (state.prefs.plan === n ? ' is-on' : '');
    b.textContent = n + '-day plan';
    b.addEventListener('click', () => {
      state.prefs.plan = n;
      writeStore(KEYS.prefs, state.prefs);
      renderPlan();
    });
    controls.appendChild(b);
  });
  box.appendChild(controls);

  const questions = quiz.allQuestions();
  const progress = currentProgress();
  if (!questions.length) {
    const p = document.createElement('p');
    p.className = 'studio-empty';
    p.textContent = 'Open Practice once to load the question bank.';
    box.appendChild(p);
    return;
  }

  const days = planDays(questions, progress, state.prefs.plan);
  const total = days.reduce((s, d) => s + d.count, 0);

  const head = document.createElement('p');
  head.className = 'studio-note';
  head.textContent =
    total + ' questions fall due in the next ' + state.prefs.plan +
    ' days. Gaps come from the Leitner boxes: today, then 1, 3, 7 and 14 days after a right answer.';
  box.appendChild(head);

  const ul = document.createElement('ul');
  ul.className = 'studio-list';
  days.forEach((d) => {
    const li = document.createElement('li');
    const label = d.date.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' });
    li.innerHTML = '<span class="studio-row-main"></span><span class="studio-row-num"></span>';
    li.querySelector('.studio-row-main').textContent = label + (d.date.toDateString() === new Date().toDateString() ? ' · today' : '');
    li.querySelector('.studio-row-num').textContent = d.count ? d.count + ' due' : '—';
    if (d.count) {
      li.classList.add('is-linked');
      li.addEventListener('click', () => {
        const ids = d.ids.slice(0, 20);
        const levels = [...new Set(ids.map((id) => quiz.questionById(id)).filter(Boolean).map((q) => q.level))];
        if (app.quiz) app.quiz.start({ mode: 'click', levels, ids });
      });
    }
    ul.appendChild(li);
  });
  box.appendChild(ul);
}

/* ---------------------------------------------------------------------- news */
function renderNews() {
  const box = $('studio-news');
  if (!box) return;
  news.render(box);
  const actions = document.createElement('div');
  actions.className = 'studio-actions';
  const practise = document.createElement('button');
  practise.type = 'button';
  practise.className = 'chip';
  practise.textContent = 'Practise wetlands in the news';
  practise.addEventListener('click', () => {
    if (app.quiz) app.quiz.start({ mode: 'click', levels: ['ramsar'] });
  });
  actions.appendChild(practise);
  box.appendChild(actions);
}

/* --------------------------------------------------------------------- print */
function renderPrint() {
  const box = $('studio-print');
  if (!box) return;
  box.innerHTML = '';

  const h = document.createElement('h3');
  h.className = 'studio-h';
  h.textContent = 'Blank outline maps';
  box.appendChild(h);
  const p = document.createElement('p');
  p.className = 'studio-note';
  p.textContent =
    'Opens your browser’s print dialog with a blank outline: boundaries only, no labels, no fills. Choose “Save as PDF” for a file.';
  box.appendChild(p);

  const blanks = document.createElement('div');
  blanks.className = 'studio-actions';
  [
    ['india-blank', 'India'],
    ['world-blank', 'World'],
    ['state-blank', 'This state'],
  ].forEach(([kind, label]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = label;
    b.addEventListener('click', () => exporter.printSheet(kind));
    blanks.appendChild(b);
  });
  box.appendChild(blanks);

  const h2 = document.createElement('h3');
  h2.className = 'studio-h';
  h2.textContent = 'The view you are looking at';
  box.appendChild(h2);
  const png = document.createElement('div');
  png.className = 'studio-actions';
  const savePng = document.createElement('button');
  savePng.type = 'button';
  savePng.className = 'chip primary';
  savePng.textContent = 'Save PNG with title, scale and key';
  savePng.addEventListener('click', () => exporter.png());
  png.appendChild(savePng);
  const printView = document.createElement('button');
  printView.type = 'button';
  printView.className = 'chip';
  printView.textContent = 'Print this view';
  printView.addEventListener('click', () => exporter.printSheet('view'));
  png.appendChild(printView);
  box.appendChild(png);

  const h3 = document.createElement('h3');
  h3.className = 'studio-h';
  h3.textContent = 'Share a result';
  box.appendChild(h3);
  const share = document.createElement('div');
  share.className = 'studio-actions';
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'chip';
  card.textContent = 'Result card from the last round';
  card.addEventListener('click', () => {
    const round = app.quiz && app.quiz.round ? app.quiz.round() : null;
    if (!round) {
      setStatus('Play a round first — the card needs a score.');
      setTimeout(() => setStatus(''), 3000);
      return;
    }
    resultCard(round);
  });
  share.appendChild(card);
  box.appendChild(share);
}

export function resultCard(round) {
  if (!round) return;
  exporter.resultCard(round, quiz.roundSummary(round));
}

/* ---------------------------------------------------------------------- data */
function renderData() {
  const box = $('studio-data');
  if (!box) return;
  box.innerHTML = '';

  const p = document.createElement('p');
  p.className = 'studio-note';
  p.textContent =
    'Everything this atlas remembers about you sits in this browser: your practice progress, bookmarks, notes and preferences. ' +
    'There is no account, no server and no third-party tracker. Clearing site data wipes it, so export first if you want to keep it.';
  box.appendChild(p);

  const actions = document.createElement('div');
  actions.className = 'studio-actions';

  const exp = document.createElement('button');
  exp.type = 'button';
  exp.className = 'chip primary';
  exp.textContent = 'Export my data';
  exp.addEventListener('click', exportData);
  actions.appendChild(exp);

  const imp = document.createElement('button');
  imp.type = 'button';
  imp.className = 'chip';
  imp.textContent = 'Import…';
  imp.addEventListener('click', () => $('studio-import') && $('studio-import').click());
  actions.appendChild(imp);

  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'chip';
  reset.textContent = 'Reset practice progress';
  reset.addEventListener('click', () => {
    if (!window.confirm('Clear your practice progress on this device? Bookmarks and notes stay.')) return;
    quiz.resetProgress();
    applyHeat();
    setStatus('Practice progress cleared.');
    setTimeout(() => setStatus(''), 2600);
    renderData();
  });
  actions.appendChild(reset);

  const wipe = document.createElement('button');
  wipe.type = 'button';
  wipe.className = 'chip';
  wipe.textContent = 'Delete everything';
  wipe.addEventListener('click', () => {
    if (!window.confirm('Delete progress, bookmarks and notes from this browser? This cannot be undone.')) return;
    Object.values(KEYS).forEach((k) => localStorage.removeItem(k));
    quiz.resetProgress();
    state.selection = null;
    applyHeat();
    setStatus('Local study data deleted.');
    setTimeout(() => setStatus(''), 2600);
    renderData();
  });
  actions.appendChild(wipe);
  box.appendChild(actions);

  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json,.json';
  input.id = 'studio-import';
  input.hidden = true;
  input.addEventListener('change', () => {
    const file = input.files && input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        importData(String(reader.result));
      } catch (err) {
        setStatus('That file could not be read: ' + err.message, true);
        setTimeout(() => setStatus(''), 3600);
      }
    };
    reader.readAsText(file);
  });
  box.appendChild(input);
}

function exportData() {
  const payload = {
    app: 'bharat-map',
    version: 1,
    exported: new Date().toISOString(),
    progress: quiz.readProgress(),
    bookmarks: bookmarks(),
    notes: notes(),
    prefs: state.prefs,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'bharat-map-study-data.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  setStatus('Exported. Keep the file — it restores everything on another device.');
  setTimeout(() => setStatus(''), 3400);
}

function importData(text) {
  const data = JSON.parse(text);
  if (!data || typeof data !== 'object') throw new Error('not a Bharat Map export');
  let restored = 0;
  if (data.progress && typeof data.progress === 'object') {
    quiz.writeProgress(data.progress);
    restored += Object.keys(data.progress).length;
  }
  if (Array.isArray(data.bookmarks)) writeStore(KEYS.bookmarks, data.bookmarks);
  if (data.notes && typeof data.notes === 'object') writeStore(KEYS.notes, data.notes);
  if (data.prefs && typeof data.prefs === 'object') {
    state.prefs = Object.assign(state.prefs, data.prefs);
    writeStore(KEYS.prefs, state.prefs);
  }
  applyHeat();
  renderData();
  setStatus('Imported ' + restored + ' question records from ' + (data.exported ? data.exported.slice(0, 10) : 'the file') + '.');
  setTimeout(() => setStatus(''), 3600);
}

/* ------------------------------------------------------------- open / close */
function open(tab) {
  const el = $('studio');
  if (!el) return;
  el.hidden = false;
  state.open = true;
  document.documentElement.dataset.studio = 'on';
  document.querySelectorAll('[data-open="studio"]').forEach((b) => b.classList.add('is-active'));
  if (tab) state.tab = tab;
  markBookmarkButton();
  renderTab();
}

function close() {
  const el = $('studio');
  if (!el) return;
  el.hidden = true;
  state.open = false;
  delete document.documentElement.dataset.studio;
  document.querySelectorAll('[data-open="studio"]').forEach((b) => b.classList.remove('is-active'));
  state.heat = false;
  applyHeat();
  if (app.hooks.hashChanged) app.hooks.hashChanged();
}

function refresh() {
  if (!state.open) {
    markBookmarkButton();
    return;
  }
  renderTab();
}

/* --------------------------------------------------------------------- init */
/* app.js calls this once the map exists; binding early would attach the
   style.load handler to nothing. */
let mapBound = false;
function bindMap() {
  if (mapBound || !app.map) return;
  app.map.on('style.load', () => {
    if (state.heat) {
      ensureHeatLayer();
      applyHeat();
    }
    news.rebuild();
  });
  mapBound = true;
}

function wire() {
  const el = $('studio');
  if (!el) return;
  $('studio-close').addEventListener('click', close);
  document.querySelectorAll('.studio-tab').forEach((tab) => {
    tab.addEventListener('click', () => setTab(tab.dataset.tab));
  });
  const mark = $('study-mark');
  if (mark) mark.addEventListener('click', () => toggleBookmark());

  state.prefs = Object.assign(state.prefs, readStore(KEYS.prefs, {}));
  state.heat = false;

  bindMap();

  document.addEventListener('keydown', (e) => {
    if (!state.open) return;
    if (e.key !== 'Escape') return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') return;
    close();
  });
}

app.studio = {
  open,
  close,
  refresh,
  bindMap,
  isOpen: () => state.open,
  tab: () => state.tab,
  setSelection,
  setTab,
  toggleBookmark,
  resultCard,
  setHeat,
  applyHeat,
  stateOfQuestion,
  /* exposed for the headless test in tests/engine.test.mjs */
  _aggregate: aggregate,
  _plan: planDays,
  _sample: sampleProgress,
};

news.load();
wire();
/* the dashboard and the planner read the question bank even if Practice was
   never opened, so load it quietly in the background */
quiz.loadQuestions().then(() => {
  markBookmarkButton();
  if (state.open) renderTab();
});
