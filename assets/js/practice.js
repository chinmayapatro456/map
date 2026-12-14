/* practice.js — UPSC CSE practice engine for Bharat Map.
 *
 * Turns the 438-question bank in data/meta/questions.json into active recall:
 *
 *   · every existing question type (map-click, name-it, identify-highlighted)
 *   · three drill formats built by scripts/build-questions.py — order-sequence,
 *     pair-match and optional-drill (Geography Optional Paper II blank maps)
 *   · topic / difficulty / type / "due for revision" filters
 *   · blind-map mode: labels hidden while a question is live, the answer
 *     revealed on the map with a flyTo once it is submitted
 *   · timed Prelims sprints (10 and 20 questions, +2 / −0.66, live timer,
 *     accuracy broken down by topic)
 *   · a localStorage spaced-repetition store (1/3/7/14/30-day intervals, mistake
 *     queue, per-topic mastery, day streak) with JSON export / import
 *
 * Zero backend, zero build step. Everything is keyed on codes (st_code, dt_code,
 * iso3, fid) exactly as the rest of the atlas is — never on a display name.
 *
 * Public API
 *   initPractice(app)            load the bank, build the UI (idempotent)
 *   enterPracticeMode(opts)      open the sheet; opts = {st_code|topic|type|
 *                                difficulty|due|sprint:10|20|'drill'}
 *   exitPracticeMode()           close, restore labels and map hooks
 *
 * Integration hooks for app.js and index.html are in docs/patches/agent-3-patch.md.
 */
import { app, getJSON } from './state.js';
import { DATA } from './config.js';
import * as layers from './layers.js';

/* ------------------------------------------------------------------ config */
const STORE_KEY = 'bm-practice-v1';
const INTERVALS = [1, 3, 7, 14, 30];       /* days, Anantam-style ladder */
const SPRINT_SECONDS = { 10: 10 * 60, 20: 20 * 60 };
const MARK_RIGHT = 2;
const MARK_WRONG = -0.66;
const OBJECTIVE = new Set(['map-click', 'name-it', 'identify-highlighted', 'pair-match', 'order-sequence']);
const TOPICS = ['polity', 'ecology', 'rivers', 'ramsar', 'protected-areas', 'capitals',
  'drainage', 'physiography', 'districts', 'ranges', 'world', 'statehood', 'grids',
  'regions', 'coastline', 'history', 'passes', 'dams', 'area', 'geography'];
const TYPE_LABEL = {
  'map-click': 'Map click', 'name-it': 'Name it', 'identify-highlighted': 'Identify',
  'order-sequence': 'Order it', 'pair-match': 'Pairs', 'optional-drill': 'Optional drill',
};

/* ------------------------------------------------------------------- state */
const P = {
  ready: false,
  bank: [],
  byId: new Map(),
  fids: {},          /* fid → {layer, name, state, st_code} */
  capitalPts: {},    /* normalised capital name → {lon, lat} */
  districts: {},     /* dt_code → {district, st_nm, st_code} */
  geo: {},           /* cached theme layers for reveal */
  countries: null,
  store: null,
  session: null,
  filter: { tags: new Set(), difficulty: new Set(), type: new Set(), due: false },
  timer: null,
  el: {},            /* built DOM refs */
  hooksSaved: null,
  blindSaved: null,
  mapWired: false,
};

/* ---------------------------------------------------------------- helpers */
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

function todayKey(d = new Date()) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
}

function addDays(key, days) {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return todayKey(dt);
}

function stateName(code) {
  const hit = (app.index || []).find((e) => String(e.st_code) === String(code));
  return hit ? hit.name : String(code);
}

/* ------------------------------------------------------- spaced repetition */
function blankStore() {
  return { v: 1, q: {}, streak: { count: 0, last: null }, updated: null };
}

function loadStore() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return blankStore();
    const data = JSON.parse(raw);
    if (!data || data.v !== 1 || typeof data.q !== 'object') return blankStore();
    data.streak = data.streak || { count: 0, last: null };
    return data;
  } catch (err) {
    console.warn('practice: could not read localStorage, starting fresh', err);
    return blankStore();
  }
}

function saveStore() {
  try {
    P.store.updated = new Date().toISOString();
    localStorage.setItem(STORE_KEY, JSON.stringify(P.store));
  } catch (err) {
    console.warn('practice: could not write localStorage', err);
  }
}

function recordAnswer(q, ok) {
  const today = todayKey();
  const rec = P.store.q[q.id] || { n: 0, right: 0, wrong: 0, last: null, due: null, step: 0 };
  rec.n += 1;
  if (ok) {
    rec.right += 1;
    rec.step = Math.min(rec.step + 1, INTERVALS.length - 1);
  } else {
    rec.wrong += 1;
    rec.step = 0;
  }
  rec.last = today;
  rec.due = addDays(today, INTERVALS[rec.step]);
  P.store.q[q.id] = rec;

  const streak = P.store.streak;
  if (streak.last !== today) {
    streak.count = streak.last === addDays(today, -1) ? streak.count + 1 : 1;
    streak.last = today;
  }
  saveStore();
}

const isDue = (id) => {
  const rec = P.store.q[id];
  return !!rec && rec.due && rec.due <= todayKey();
};

const masteryOf = (tag) => {
  let n = 0, right = 0;
  for (const q of P.bank) {
    if (!q.tags || !q.tags.includes(tag)) continue;
    const rec = P.store.q[q.id];
    if (!rec) continue;
    n += rec.n;
    right += rec.right;
  }
  return { n, right, pct: n ? Math.round((right / n) * 100) : null };
};

/* ------------------------------------------------------------------ filter */
function matches(q) {
  const f = P.filter;
  if (f.due && !isDue(q.id)) return false;
  if (f.difficulty.size && !f.difficulty.has(q.difficulty || 1)) return false;
  if (f.type.size && !f.type.has(q.type)) return false;
  if (f.tags.size) {
    const tags = q.tags || [];
    let hit = false;
    f.tags.forEach((t) => { if (tags.includes(t)) hit = true; });
    if (!hit) return false;
  }
  return true;
}

function pool(opts = {}) {
  return P.bank.filter((q) => {
    if (opts.st_code) {
      const wanted = String(opts.st_code);
      if (String(q.answer_code) !== wanted && !(q.pairs || []).some((p) => String(p.code) === wanted) &&
        !(q.sites || []).some((s) => String(s.code) === wanted)) return false;
    }
    if (opts.topic && !(q.tags || []).includes(opts.topic)) return false;
    if (opts.type && q.type !== opts.type) return false;
    if (opts.objectiveOnly && !OBJECTIVE.has(q.type)) return false;
    return matches(q);
  });
}

/* -------------------------------------------------------------- data load */
async function loadBank() {
  const [bank, fids] = await Promise.all([
    getJSON(DATA + '/meta/questions.json'),
    getJSON(DATA + '/meta/feature-ids.json').catch(() => ({})),
  ]);
  P.bank = (bank.questions || []).map((q) => ({ ...q, difficulty: q.difficulty || 1 }));
  P.byId = new Map(P.bank.map((q) => [q.id, q]));
  P.fids = fids || {};

  /* capital coordinates for the map reveal — the fid layer has none */
  try {
    const caps = await getJSON(DATA + '/meta/capitals.json');
    Object.keys(caps).forEach((k) => {
      if (k === '_meta' || !Array.isArray(caps[k])) return;
      caps[k].forEach((c) => { P.capitalPts[norm(c.name)] = c; });
    });
  } catch (err) { console.warn('practice: capitals.json unavailable', err); }

  /* dt_code → district and state, for district-level reveals */
  try {
    const codes = await getJSON(DATA + '/meta/district-codes.json');
    Object.keys(codes).forEach((k) => { P.districts[k] = codes[k]; });
  } catch (err) { console.warn('practice: district-codes.json unavailable', err); }

  /* country names, for the world map-click questions (0.6 MB, fetched once) */
  try {
    P.countries = await getJSON(DATA + '/world/countries.geojson');
  } catch (err) { console.warn('practice: countries.geojson unavailable', err); }
}

/* --------------------------------------------------------------- UI build */
function buildShell() {
  if (P.el.root) return;

  const launch = document.createElement('button');
  launch.id = 'practice-launch';
  launch.type = 'button';
  launch.innerHTML = '<span>Practice</span><span class="pq-badge" hidden></span>';
  const tools = document.querySelector('#topbar .topbar-tools');
  if (tools) {
    tools.insertBefore(launch, tools.firstChild);
  } else {
    launch.classList.add('is-floating');
    document.body.appendChild(launch);
  }
  launch.addEventListener('click', () => {
    if (P.session) exitPracticeMode();
    else enterPracticeMode({});
  });
  P.el.launch = launch;
  P.el.badge = launch.querySelector('.pq-badge');

  const root = document.createElement('div');
  root.id = 'practice-root';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'UPSC practice');
  root.innerHTML = `
    <header class="pq-head">
      <div class="pq-title">
        <p class="eyebrow" style="margin:0">UPSC practice</p>
        <h2 id="pq-heading">Practice</h2>
      </div>
      <span class="pq-grow"></span>
      <span class="pq-timer" id="pq-timer" hidden>00:00</span>
      <span class="pq-score" id="pq-score" hidden>0.00</span>
      <button class="pq-icon" type="button" id="pq-close" title="Close practice (Esc)" aria-label="Close practice">✕</button>
    </header>
    <div class="pq-filters" id="pq-filters"></div>
    <div class="pq-actions" id="pq-actions"></div>
    <div class="pq-body" id="pq-body"></div>
    <footer class="pq-foot">
      <span id="pq-foot-note">Ready</span>
      <span class="pq-grow"></span>
      <div class="pq-progress"><i id="pq-progress" style="width:0%"></i></div>
    </footer>`;
  document.body.appendChild(root);

  P.el.root = root;
  P.el.heading = root.querySelector('#pq-heading');
  P.el.timer = root.querySelector('#pq-timer');
  P.el.score = root.querySelector('#pq-score');
  P.el.filters = root.querySelector('#pq-filters');
  P.el.actions = root.querySelector('#pq-actions');
  P.el.body = root.querySelector('#pq-body');
  P.el.footNote = root.querySelector('#pq-foot-note');
  P.el.progress = root.querySelector('#pq-progress');

  root.querySelector('#pq-close').addEventListener('click', () => exitPracticeMode());
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); exitPracticeMode(); }
  });

  const toast = document.createElement('div');
  toast.id = 'practice-toast';
  toast.hidden = true;
  document.body.appendChild(toast);
  P.el.toast = toast;
}

function say(text) {
  if (!P.el.toast) return;
  P.el.toast.textContent = text || '';
  P.el.toast.hidden = !text;
}

function setProgress(done, total) {
  if (P.el.progress) P.el.progress.style.width = total ? Math.round((done / total) * 100) + '%' : '0%';
}

/* ------------------------------------------------------------ home screen */
function renderHome() {
  const dueCount = P.bank.filter((q) => isDue(q.id)).length;
  const seen = Object.keys(P.store.q).length;
  const streak = P.store.streak.count || 0;
  const counts = {};
  P.bank.forEach((q) => (q.tags || []).forEach((t) => { counts[t] = (counts[t] || 0) + 1; }));

  P.el.heading.textContent = 'Practice';
  P.el.timer.hidden = true;
  P.el.score.hidden = true;
  P.el.footNote.textContent = P.bank.length + ' questions in the bank';
  setProgress(0, 1);

  const topicChips = TOPICS.filter((t) => counts[t]).map((t) => `
    <button class="pq-chip${P.filter.tags.has(t) ? ' is-on' : ''}" type="button" data-tag="${esc(t)}">
      ${esc(t)}<span class="pq-n">${counts[t]}</span></button>`).join('');

  const typeCounts = {};
  P.bank.forEach((q) => { typeCounts[q.type] = (typeCounts[q.type] || 0) + 1; });
  const typeChips = Object.keys(TYPE_LABEL).filter((t) => typeCounts[t]).map((t) => `
    <button class="pq-chip${P.filter.type.has(t) ? ' is-on' : ''}" type="button" data-type="${esc(t)}">
      ${esc(TYPE_LABEL[t])}<span class="pq-n">${typeCounts[t]}</span></button>`).join('');

  const diffChips = [1, 2, 3].map((d) => `
    <button class="pq-chip${P.filter.difficulty.has(d) ? ' is-on' : ''}" type="button" data-diff="${d}">
      ${'●'.repeat(d)}${'○'.repeat(3 - d)}</button>`).join('');

  P.el.filters.innerHTML = `
    <div class="pq-row"><span class="pq-label">Topic</span>${topicChips}</div>
    <div class="pq-row"><span class="pq-label">Format</span>${typeChips}</div>
    <div class="pq-row"><span class="pq-label">Level</span>${diffChips}
      <button class="pq-chip${P.filter.due ? ' is-on' : ''}" type="button" data-due="1">
        Due for revision<span class="pq-n">${dueCount}</span></button>
    </div>`;

  const available = pool().length;
  P.el.actions.innerHTML = `
    <button class="pq-btn pq-primary" type="button" data-start="drill">Practise ${available}</button>
    <button class="pq-btn" type="button" data-start="10"${available < 10 ? ' disabled' : ''}>Sprint · 10 Q</button>
    <button class="pq-btn" type="button" data-start="20"${available < 20 ? ' disabled' : ''}>Sprint · 20 Q</button>
    <button class="pq-btn" type="button" data-start="due"${dueCount ? '' : ' disabled'}>Revise ${dueCount} due</button>`;

  const topicRows = TOPICS.filter((t) => counts[t] && masteryOf(t).n).map((t) => {
    const m = masteryOf(t);
    return `<div class="pq-topic">
      <div class="pq-topic-head"><span>${esc(t)}</span><span>${m.pct}% of ${m.n}</span></div>
      <div class="pq-bar"><i style="width:${m.pct}%"></i></div></div>`;
  }).join('');

  P.el.body.innerHTML = `
    <div class="pq-grid">
      <div class="pq-stat"><div class="pq-stat-n">${P.bank.length}</div><div class="pq-stat-l">In the bank</div></div>
      <div class="pq-stat"><div class="pq-stat-n">${seen}</div><div class="pq-stat-l">Attempted</div></div>
      <div class="pq-stat"><div class="pq-stat-n">${dueCount}</div><div class="pq-stat-l">Due today</div></div>
      <div class="pq-stat"><div class="pq-stat-n">${streak}</div><div class="pq-stat-l">Day streak</div></div>
    </div>
    ${topicRows ? `<p class="pq-note">Topic mastery — share of your attempts that were right.</p>${topicRows}` : ''}
    <p class="pq-note">Sprints are scored the Prelims way: +2 for a right answer, −0.66 for a wrong
      one, nothing for a skip. Progress is stored in this browser only; export it to keep a backup.</p>
    <div class="pq-row">
      <button class="pq-btn" type="button" data-store="export">Export progress</button>
      <button class="pq-btn" type="button" data-store="import">Import progress</button>
      <button class="pq-btn" type="button" data-store="reset">Reset</button>
      <input type="file" accept="application/json,.json" id="pq-import" hidden>
    </div>`;

  wireHome();
}

function wireHome() {
  P.el.filters.querySelectorAll('[data-tag]').forEach((b) => b.addEventListener('click', () => {
    const t = b.dataset.tag;
    P.filter.tags.has(t) ? P.filter.tags.delete(t) : P.filter.tags.add(t);
    renderHome();
  }));
  P.el.filters.querySelectorAll('[data-type]').forEach((b) => b.addEventListener('click', () => {
    const t = b.dataset.type;
    P.filter.type.has(t) ? P.filter.type.delete(t) : P.filter.type.add(t);
    renderHome();
  }));
  P.el.filters.querySelectorAll('[data-diff]').forEach((b) => b.addEventListener('click', () => {
    const d = Number(b.dataset.diff);
    P.filter.difficulty.has(d) ? P.filter.difficulty.delete(d) : P.filter.difficulty.add(d);
    renderHome();
  }));
  P.el.filters.querySelectorAll('[data-due]').forEach((b) => b.addEventListener('click', () => {
    P.filter.due = !P.filter.due;
    renderHome();
  }));

  P.el.actions.querySelectorAll('[data-start]').forEach((b) => b.addEventListener('click', () => {
    const how = b.dataset.start;
    if (how === 'due') {
      P.filter.due = true;
      startSession({ mode: 'drill' });
    } else if (how === 'drill') {
      startSession({ mode: 'drill' });
    } else {
      startSession({ mode: 'sprint', count: Number(how) });
    }
  }));

  P.el.body.querySelectorAll('[data-store]').forEach((b) => b.addEventListener('click', () => {
    const what = b.dataset.store;
    if (what === 'export') exportProgress();
    if (what === 'import') P.el.body.querySelector('#pq-import').click();
    if (what === 'reset') resetProgress();
  }));
  const file = P.el.body.querySelector('#pq-import');
  if (file) file.addEventListener('change', () => importProgress(file));
}

/* ----------------------------------------------------------- export/import */
function exportProgress() {
  const blob = new Blob([JSON.stringify(P.store, null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'bharat-map-practice-' + todayKey() + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  say('Progress exported.');
  setTimeout(() => say(''), 2500);
}

function importProgress(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result));
      if (!data || data.v !== 1 || typeof data.q !== 'object') throw new Error('not a practice backup');
      P.store = { ...blankStore(), ...data };
      saveStore();
      renderHome();
      refreshBadge();
      say('Progress imported — ' + Object.keys(P.store.q).length + ' questions restored.');
    } catch (err) {
      say('Could not import: ' + err.message);
    }
    input.value = '';
    setTimeout(() => say(''), 3500);
  };
  reader.readAsText(file);
}

function resetProgress() {
  if (!window.confirm('Reset every stored score, interval and streak in this browser?')) return;
  P.store = blankStore();
  saveStore();
  renderHome();
  refreshBadge();
  say('Progress reset.');
  setTimeout(() => say(''), 2000);
}

function refreshBadge() {
  if (!P.el.badge) return;
  const due = P.bank.filter((q) => isDue(q.id)).length;
  P.el.badge.textContent = due;
  P.el.badge.hidden = !due;
}

/* -------------------------------------------------------------- the session */
function shuffle(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function startSession({ mode, count, opts = {} }) {
  wireMap();
  const all = pool(opts);
  let list;
  if (mode === 'sprint') {
    const objective = all.filter((q) => OBJECTIVE.has(q.type));
    list = shuffle(objective).slice(0, count || 10);
  } else if (P.filter.due && !opts.ignoreDue) {
    const due = all.filter((q) => isDue(q.id));
    const rest = all.filter((q) => !isDue(q.id));
    list = shuffle(due).concat(shuffle(rest));
  } else {
    list = shuffle(all);
  }
  if (!list.length) {
    say('No questions match those filters.');
    setTimeout(() => say(''), 2500);
    return;
  }
  P.session = {
    mode,
    count: mode === 'sprint' ? list.length : null,
    queue: list.map((q) => q.id),
    i: 0,
    answered: false,
    results: [],
    score: 0,
    endsAt: mode === 'sprint' ? Date.now() + (SPRINT_SECONDS[count] || 600) * 1000 : null,
  };
  P.el.root.hidden = false;
  P.el.heading.textContent = mode === 'sprint' ? 'Prelims sprint · ' + list.length + ' Q' : 'Practice';
  P.el.timer.hidden = mode !== 'sprint';
  P.el.score.hidden = mode !== 'sprint';
  if (mode === 'sprint') { P.el.score.textContent = '0.00'; startTimer(); }
  showQuestion();
}

function startTimer() {
  stopTimer();
  P.timer = setInterval(() => {
    if (!P.session || !P.session.endsAt) return stopTimer();
    const left = Math.max(0, Math.round((P.session.endsAt - Date.now()) / 1000));
    const mm = String(Math.floor(left / 60)).padStart(2, '0');
    const ss = String(left % 60).padStart(2, '0');
    P.el.timer.textContent = mm + ':' + ss;
    P.el.timer.classList.toggle('is-low', left <= 60);
    if (left === 0) { stopTimer(); finishSession('time'); }
  }, 250);
}

function stopTimer() {
  if (P.timer) clearInterval(P.timer);
  P.timer = null;
}

function current() {
  if (!P.session) return null;
  return P.byId.get(P.session.queue[P.session.i]) || null;
}

/* --------------------------------------------------------- render question */
function showQuestion() {
  const q = current();
  if (!q) return finishSession('done');
  P.session.answered = false;
  P.session.awaitClick = false;
  clearReveal();
  say('');

  const total = P.session.queue.length;
  setProgress(P.session.i, total);
  P.el.footNote.textContent = 'Question ' + (P.session.i + 1) + ' of ' + total;

  const tags = (q.tags || []).map((t) => `<span class="pq-tag">${esc(t)}</span>`).join('');
  const meta = `<span class="pq-tag pq-type">${esc(TYPE_LABEL[q.type] || q.type)}</span>${tags}` +
    `<span class="pq-tag">level ${q.difficulty}</span>`;

  let body = `<p class="pq-question">${esc(q.question)}</p><div class="pq-meta">${meta}</div>`;

  if (q.type === 'pair-match') {
    body += renderChoices(q);
  } else if (q.type === 'identify-highlighted') {
    body += renderChoices(q);
  } else if (q.type === 'order-sequence') {
    body += renderOrder(q);
  } else if (q.type === 'optional-drill') {
    body += renderDrill(q);
  } else if (q.level === 'state') {
    body += `<p class="pq-hint">Click the state or UT on the map. Labels are hidden while the question is live.</p>
      <div class="pq-input-row"><button class="pq-btn" type="button" data-act="reveal">Show answer</button>
      <button class="pq-btn" type="button" data-act="skip">Skip</button></div>`;
    P.session.awaitClick = true;
    blindOn();
    say('Click the state on the map');
  } else {
    body += renderTextInput(q);
  }

  P.el.body.innerHTML = body;
  wireQuestion(q);
  if (q.type !== 'optional-drill' && q.level !== 'state') blindOn();
}

function renderChoices(q) {
  return `<div class="pq-options">` + (q.choices || []).map((c, i) => `
    <button class="pq-opt" type="button" data-choice="${i}">
      <span class="pq-key">${'ABCD'[i]}</span>
      <span>${esc(choiceLabel(q, c))}</span>
    </button>`).join('') + `</div>
    <div class="pq-input-row" style="margin-top:10px">
      <button class="pq-btn" type="button" data-act="skip">Skip</button></div>`;
}

/* a choice may be a code (state / fid) or a plain phrase (pair-match options) */
function choiceLabel(q, c) {
  const s = String(c);
  if (q.type === 'pair-match') return s;
  if (P.fids[s]) return P.fids[s].name + (P.fids[s].state ? ' · ' + P.fids[s].state : '');
  if (/^\d{2}$/.test(s)) return stateName(s);
  return s;
}

function renderOrder(q) {
  return `<p class="pq-hint">Tap the four items in the order asked. Tap again to undo.</p>
    <div class="pq-order" id="pq-order">` + (q.items || []).map((it) => `
      <button class="pq-item" type="button" data-item="${esc(it.code)}">
        <span class="pq-rank">·</span><span>${esc(it.label)}</span></button>`).join('') + `</div>
    <div class="pq-input-row">
      <button class="pq-btn pq-primary" type="button" data-act="submit-order" disabled>Check order</button>
      <button class="pq-btn" type="button" data-act="skip">Skip</button></div>`;
}

function renderDrill(q) {
  const sites = q.sites || [];
  return `<p class="pq-hint">Blind-map drill: reveal each site once you have found it, then mark the ones
      you located. A 30-word note is part of the Optional answer.</p>
    <div class="pq-sites">` + sites.map((s, i) => `
      <div class="pq-site" data-site="${esc(s.code)}">
        <span class="pq-n">${i + 1}</span>
        <span class="pq-site-name">${esc(s.label)}${s.state ? ' · ' + esc(s.state) : ''}</span>
        <button class="pq-btn" type="button" data-reveal="${esc(s.code)}">Reveal</button>
        <button class="pq-btn" type="button" data-found="${esc(s.code)}">Found</button>
      </div>`).join('') + `</div>
    <div class="pq-notepad">
      <label for="pq-note">Notepad — ${q.notepad_words || 30} words</label>
      <textarea id="pq-note" placeholder="Write your note here…"></textarea>
      <div class="pq-count" id="pq-count">0 / ${q.notepad_words || 30}</div>
    </div>
    <div class="pq-input-row" style="margin-top:10px">
      <button class="pq-btn pq-primary" type="button" data-act="submit-drill">Finish drill</button>
      <button class="pq-btn" type="button" data-act="skip">Skip</button></div>`;
}

function renderTextInput(q) {
  const hint = q.level === 'district'
    ? 'Type the district name. The atlas will fly to it when you check.'
    : q.level === 'country'
      ? 'Type the country name.'
      : 'Type the name.';
  return `<p class="pq-hint">${esc(hint)}</p>
    <div class="pq-input-row">
      <input type="text" id="pq-answer" autocomplete="off" spellcheck="false" placeholder="Your answer">
      <button class="pq-btn pq-primary" type="button" data-act="submit-text">Check</button>
      <button class="pq-btn" type="button" data-act="skip">Skip</button></div>`;
}

/* --------------------------------------------------------------- wire up */
function wireQuestion(q) {
  const body = P.el.body;

  body.querySelectorAll('[data-choice]').forEach((b) => b.addEventListener('click', () => {
    if (P.session.answered) return;
    submit(Number(b.dataset.choice));
  }));

  body.querySelectorAll('[data-act="skip"]').forEach((b) => b.addEventListener('click', () => {
    if (P.session.answered) return;
    submit(null);
  }));

  body.querySelectorAll('[data-act="reveal"]').forEach((b) => b.addEventListener('click', () => {
    if (P.session.answered) return;
    submit(null, { reveal: true });
  }));

  const input = body.querySelector('#pq-answer');
  if (input) {
    input.focus();
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !P.session.answered) submit(input.value);
    });
    body.querySelectorAll('[data-act="submit-text"]').forEach((b) =>
      b.addEventListener('click', () => { if (!P.session.answered) submit(input.value); }));
  }

  const order = P.session.order = [];
  body.querySelectorAll('[data-item]').forEach((b) => b.addEventListener('click', () => {
    if (P.session.answered) return;
    const code = b.dataset.item;
    const at = order.indexOf(code);
    if (at >= 0) {
      order.splice(at, 1);
      b.classList.remove('is-placed');
      b.querySelector('.pq-rank').textContent = '·';
    } else {
      order.push(code);
      b.classList.add('is-placed');
      b.querySelector('.pq-rank').textContent = String(order.length);
    }
    const submitBtn = body.querySelector('[data-act="submit-order"]');
    if (submitBtn) submitBtn.disabled = order.length !== (q.items || []).length;
  }));
  const submitOrder = body.querySelector('[data-act="submit-order"]');
  if (submitOrder) submitOrder.addEventListener('click', () => {
    if (!P.session.answered) submit(order.slice());
  });

  /* optional drill */
  const found = P.session.found = new Set();
  body.querySelectorAll('[data-reveal]').forEach((b) => b.addEventListener('click', async () => {
    await revealCode(b.dataset.reveal);
    b.disabled = true;
    b.textContent = 'Shown';
  }));
  body.querySelectorAll('[data-found]').forEach((b) => b.addEventListener('click', () => {
    if (P.session.answered) return;
    const code = b.dataset.found;
    const card = body.querySelector(`[data-site="${cssEscape(code)}"]`);
    if (found.has(code)) { found.delete(code); card && card.classList.remove('is-done'); b.textContent = 'Found'; }
    else { found.add(code); card && card.classList.add('is-done'); b.textContent = 'Found ✓'; }
  }));
  const note = body.querySelector('#pq-note');
  if (note) {
    const cap = q.notepad_words || 30;
    note.addEventListener('input', () => {
      const words = note.value.trim() ? note.value.trim().split(/\s+/).length : 0;
      const count = body.querySelector('#pq-count');
      if (count) {
        count.textContent = words + ' / ' + cap;
        count.classList.toggle('is-over', words > cap);
      }
    });
  }
  const submitDrill = body.querySelector('[data-act="submit-drill"]');
  if (submitDrill) submitDrill.addEventListener('click', () => {
    if (!P.session.answered) submit(found.size);
  });
}

function cssEscape(s) {
  return String(s).replace(/["\\]/g, '\\$&');
}

/* --------------------------------------------------------------- grading */
function submit(given, opts = {}) {
  const q = current();
  if (!q || P.session.answered) return;
  P.session.answered = true;

  let ok = false;
  let skipped = given === null || given === undefined || given === '';
  let detail = '';

  if (skipped) {
    ok = false;
  } else if (q.type === 'pair-match') {
    ok = Number(given) === q.answer_index;
    detail = q.choices[q.answer_index];
  } else if (q.type === 'identify-highlighted') {
    ok = String((q.choices || [])[given]) === String(q.answer_code);
    detail = choiceLabel(q, q.answer_code);
  } else if (q.type === 'order-sequence') {
    const ans = q.answer_order || [];
    ok = Array.isArray(given) && given.length === ans.length && given.every((c, i) => c === ans[i]);
    detail = ans.map((c) => {
      const it = (q.items || []).find((x) => x.code === c);
      return it ? it.label : c;
    }).join(' → ');
  } else if (q.type === 'optional-drill') {
    const total = (q.sites || []).length;
    ok = Number(given) >= Math.ceil(total * 0.8);
    detail = given + ' of ' + total + ' located';
  } else if (q.level === 'state') {
    ok = String(given) === String(q.answer_code);
    detail = stateName(q.answer_code);
  } else {
    ok = nameMatches(given, q);
    detail = answerName(q);
  }

  if (skipped) {
    P.session.results.push({ id: q.id, ok: false, skipped: true, tags: q.tags || [] });
    recordAnswer(q, false);   /* a skip is not knowledge: it goes back into the queue */
  } else {
    P.session.results.push({ id: q.id, ok, skipped: false, tags: q.tags || [] });
    recordAnswer(q, ok);
    if (P.session.mode === 'sprint') {
      P.session.score += ok ? MARK_RIGHT : MARK_WRONG;
      P.el.score.textContent = P.session.score.toFixed(2);
    }
  }

  revealOnMap(q);
  showFeedback(q, { ok, skipped, detail, reveal: opts.reveal });
}

function nameMatches(given, q) {
  const target = norm(given);
  if (target.length < 2) return false;
  const names = [];
  if (P.fids[q.answer_code]) names.push(P.fids[q.answer_code].name);
  if (/^\d{3}$/.test(String(q.answer_code)) && P.districts[q.answer_code]) {
    names.push(P.districts[q.answer_code].district);
  }
  if (P.countries) {
    const hit = (P.countries.features || []).find((f) =>
      String(f.properties.iso3) === String(q.answer_code));
    if (hit) names.push(hit.properties.name || hit.properties.ADMIN);
  }
  if (!names.length && /^\d{2}$/.test(String(q.answer_code))) names.push(stateName(q.answer_code));
  return names.some((n) => {
    const cand = norm(n);
    return cand === target || (target.length >= 4 && cand.includes(target));
  });
}

function answerName(q) {
  if (P.fids[q.answer_code]) return P.fids[q.answer_code].name;
  if (P.districts[q.answer_code]) return P.districts[q.answer_code].district;
  if (/^\d{2}$/.test(String(q.answer_code))) return stateName(q.answer_code);
  return String(q.answer_code);
}

function showFeedback(q, { ok, skipped, detail, reveal }) {
  const verdict = skipped
    ? (reveal ? 'Answer revealed — not counted' : 'Skipped — no marks')
    : ok ? 'Correct' : 'Not quite';
  const cls = skipped ? 'is-skip' : ok ? 'is-right' : 'is-wrong';
  const keyPoints = (q.model_key_points || []).length
    ? `<ul class="pq-keypoints">${q.model_key_points.map((k) => `<li>${esc(k)}</li>`).join('')}</ul>`
    : '';

  const box = document.createElement('div');
  box.className = 'pq-feedback';
  box.innerHTML = `
    <p class="pq-verdict ${cls}">${esc(verdict)}${detail && !skipped && !ok ? ' — answer: ' + esc(detail) : ''}</p>
    <p class="pq-explain">${esc(q.explain || '')}</p>
    ${keyPoints}
    <p class="pq-source">Source: ${esc(q.source || '—')}${q.origin ? ' · ' + esc(q.origin) : ''}</p>
    <div class="pq-input-row" style="margin-top:10px">
      <button class="pq-btn pq-primary" type="button" data-act="next">
        ${P.session.i + 1 >= P.session.queue.length ? 'See results' : 'Next question'}</button>
    </div>`;
  P.el.body.appendChild(box);

  P.el.body.querySelectorAll('.pq-opt').forEach((b) => {
    b.disabled = true;
    const i = Number(b.dataset.choice);
    if (q.type === 'pair-match' && i === q.answer_index) b.classList.add('is-right');
    if (q.type === 'identify-highlighted' && String((q.choices || [])[i]) === String(q.answer_code)) {
      b.classList.add('is-right');
    }
  });

  const nextBtn = box.querySelector('[data-act="next"]');
  nextBtn.addEventListener('click', () => {
    P.session.i += 1;
    showQuestion();
  });
  nextBtn.focus();
}

/* ------------------------------------------------------------- map reveal */
function blindOn() {
  if (P.blindSaved) return;
  P.blindSaved = { ...app.layers };
  ['state-labels', 'capitals', 'rivers', 'ranges'].forEach((k) => {
    if (app.layers[k]) layers.setVisibility(k, false);
  });
}

function blindOff() {
  if (!P.blindSaved) return;
  const saved = P.blindSaved;
  P.blindSaved = null;
  Object.keys(saved).forEach((k) => {
    if (app.layers[k] !== saved[k]) layers.setVisibility(k, saved[k]);
  });
}

function clearReveal() {
  const m = app.map;
  if (!m) return;
  ['pq-reveal-fill', 'pq-reveal-line', 'pq-pin'].forEach((id) => {
    if (m.getLayer(id)) m.removeLayer(id);
  });
  ['pq-reveal', 'pq-pin-src'].forEach((id) => {
    if (m.getSource(id)) m.removeSource(id);
  });
}

async function revealOnMap(q) {
  const m = app.map;
  if (!m) return;
  if (q.type === 'order-sequence') { await revealCode((q.answer_order || [])[0]); return; }
  if (q.type === 'optional-drill') { await revealCode((q.sites || [])[0].code); return; }
  await revealCode(q.answer_code);
}

function fitFeature(feature) {
  const m = app.map;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const walk = (c) => {
    if (typeof c[0] === 'number') {
      x0 = Math.min(x0, c[0]); y0 = Math.min(y0, c[1]);
      x1 = Math.max(x1, c[0]); y1 = Math.max(y1, c[1]);
      return;
    }
    c.forEach(walk);
  };
  walk(feature.geometry.coordinates);
  if (!isFinite(x0)) return;
  m.fitBounds([[x0, y0], [x1, y1]], {
    padding: { top: 90, bottom: 320, left: 40, right: 40 },
    maxZoom: 9.5,
    duration: 900,
  });
}

function paintFeature(feature) {
  const m = app.map;
  if (!m || !m.isStyleLoaded()) return;
  clearReveal();
  const fc = { type: 'FeatureCollection', features: [feature] };
  m.addSource('pq-reveal', { type: 'geojson', data: fc });
  const color = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#0f766e';
  if (feature.geometry.type === 'Polygon' || feature.geometry.type === 'MultiPolygon') {
    m.addLayer({ id: 'pq-reveal-fill', type: 'fill', source: 'pq-reveal',
      paint: { 'fill-color': color, 'fill-opacity': 0.34 } });
  }
  m.addLayer({ id: 'pq-reveal-line', type: 'line', source: 'pq-reveal',
    paint: { 'line-color': color, 'line-width': 2.4, 'line-opacity': 0.95 } });
}

function dropPin(lon, lat) {
  const m = app.map;
  if (!m || !m.isStyleLoaded()) return;
  clearReveal();
  m.addSource('pq-pin-src', {
    type: 'geojson',
    data: { type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: {} },
  });
  const color = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#0f766e';
  m.addLayer({ id: 'pq-pin', type: 'circle', source: 'pq-pin-src',
    paint: { 'circle-radius': 8, 'circle-color': color, 'circle-opacity': 0.9,
      'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
  m.flyTo({ center: [lon, lat], zoom: 6.4, duration: 900 });
}

async function layerGeo(layer) {
  if (P.geo[layer]) return P.geo[layer];
  const geo = await getJSON(DATA + '/themes/' + layer + '.geojson');
  P.geo[layer] = geo;
  return geo;
}

async function revealCode(code) {
  const m = app.map;
  if (!m) return;
  const key = String(code);

  /* a fid: river, range, park, Ramsar site or capital */
  if (P.fids[key]) {
    const rec = P.fids[key];
    if (rec.layer === 'capitals') {
      const pt = P.capitalPts[norm(rec.name)];
      if (pt) dropPin(pt.lon, pt.lat);
      return;
    }
    try {
      const geo = await layerGeo(rec.layer);
      const feat = (geo.features || []).find((f) => norm(f.properties.name) === norm(rec.name));
      if (feat) { paintFeature(feat); fitFeature(feat); }
    } catch (err) { console.warn('practice: reveal failed for ' + key, err); }
    return;
  }

  /* a district */
  if (/^\d{3}$/.test(key) && P.districts[key]) {
    const d = P.districts[key];
    try {
      await layers.selectState(d.st_nm, { fit: false });
      layers.focusDistrict(d.district);
    } catch (err) { console.warn('practice: district reveal failed', err); }
    return;
  }

  /* a state / UT */
  if (/^\d{2}$/.test(key)) {
    try { await layers.selectState(stateName(key)); } catch (err) { console.warn(err); }
    return;
  }

  /* a country */
  if (/^[A-Z]{3}$/.test(key)) {
    try {
      if (!P.countries) P.countries = await getJSON(DATA + '/world/countries.geojson');
      const feat = (P.countries.features || []).find((f) => String(f.properties.iso3) === key);
      if (feat) { paintFeature(feat); fitFeature(feat); }
    } catch (err) { console.warn('practice: country reveal failed', err); }
  }
}

/* --------------------------------------------------------- session finish */
function finishSession(reason) {
  stopTimer();
  blindOff();
  clearReveal();
  say('');
  const s = P.session;
  if (!s) return;
  const done = s.results.length;
  const right = s.results.filter((r) => r.ok).length;
  const wrong = s.results.filter((r) => !r.ok && !r.skipped).length;
  const skipped = s.results.filter((r) => r.skipped).length;
  const acc = done - skipped ? Math.round((right / (done - skipped)) * 100) : 0;

  const byTopic = {};
  s.results.forEach((r) => {
    if (r.skipped) return;
    (r.tags || []).forEach((t) => {
      byTopic[t] = byTopic[t] || { n: 0, right: 0 };
      byTopic[t].n += 1;
      if (r.ok) byTopic[t].right += 1;
    });
  });
  const topicRows = Object.keys(byTopic).sort().map((t) => {
    const pct = Math.round((byTopic[t].right / byTopic[t].n) * 100);
    return `<div class="pq-topic">
      <div class="pq-topic-head"><span>${esc(t)}</span><span>${byTopic[t].right}/${byTopic[t].n}</span></div>
      <div class="pq-bar"><i style="width:${pct}%"></i></div></div>`;
  }).join('');

  P.el.heading.textContent = reason === 'time' ? 'Time up' : 'Results';
  P.el.timer.hidden = true;
  setProgress(1, 1);
  P.el.footNote.textContent = done + ' answered';

  P.el.filters.innerHTML = '';
  P.el.actions.innerHTML = `
    <button class="pq-btn pq-primary" type="button" data-again="1">Practise again</button>
    <button class="pq-btn" type="button" data-home="1">Back to filters</button>`;

  P.el.body.innerHTML = `
    ${s.mode === 'sprint' ? `<div class="pq-grid">
      <div class="pq-stat"><div class="pq-stat-n">${s.score.toFixed(2)}</div><div class="pq-stat-l">Score (+2 / −0.66)</div></div>
      <div class="pq-stat"><div class="pq-stat-n">${right}</div><div class="pq-stat-l">Correct</div></div>
      <div class="pq-stat"><div class="pq-stat-n">${wrong}</div><div class="pq-stat-l">Wrong</div></div>
      <div class="pq-stat"><div class="pq-stat-n">${acc}%</div><div class="pq-stat-l">Accuracy</div></div>
    </div>` : `<div class="pq-grid">
      <div class="pq-stat"><div class="pq-stat-n">${done}</div><div class="pq-stat-l">Attempted</div></div>
      <div class="pq-stat"><div class="pq-stat-n">${right}</div><div class="pq-stat-l">Correct</div></div>
      <div class="pq-stat"><div class="pq-stat-n">${acc}%</div><div class="pq-stat-l">Accuracy</div></div>
      <div class="pq-stat"><div class="pq-stat-n">${P.bank.filter((q) => isDue(q.id)).length}</div><div class="pq-stat-l">Due tomorrow</div></div>
    </div>`}
    ${topicRows ? `<p class="pq-note">Accuracy by topic in this session.</p>${topicRows}` : ''}
    <p class="pq-note">Missed questions come back in tomorrow's revision queue; right ones move up the
      1 / 3 / 7 / 14 / 30-day ladder.</p>`;

  P.el.body.querySelectorAll('[data-again]').forEach((b) =>
    b.addEventListener('click', () => startSession({ mode: s.mode, count: s.count })));
  P.el.body.querySelectorAll('[data-home]').forEach((b) =>
    b.addEventListener('click', () => { P.session = null; renderHome(); refreshBadge(); }));

  P.session = null;
  refreshBadge();
}

/* ------------------------------------------------------------ public API */
export async function initPractice() {
  if (P.ready) return P;
  buildShell();
  try {
    await loadBank();
  } catch (err) {
    console.error('practice: could not load the question bank', err);
    say('Practice unavailable: the question bank did not load.');
    return P;
  }
  P.store = loadStore();
  P.ready = true;
  refreshBadge();
  renderHome();

  document.addEventListener('bharatmap:start-quiz', (e) => {
    enterPracticeMode(e.detail || {});
  });
  return P;
}

export function enterPracticeMode(opts = {}) {
  if (!P.ready) return;
  if (P.session) exitPracticeMode();
  wireMap();
  P.el.root.hidden = false;

  /* reset the filters, then apply what the caller asked for */
  P.filter = { tags: new Set(), difficulty: new Set(), type: new Set(), due: false };
  if (opts.topic) P.filter.tags.add(opts.topic);
  if (opts.type) P.filter.type.add(opts.type);
  if (opts.difficulty) P.filter.difficulty.add(Number(opts.difficulty));
  if (opts.due) P.filter.due = true;

  const stCode = opts.st_code ? String(opts.st_code) : null;
  if (!stCode && !opts.topic && !opts.type && !opts.difficulty && !opts.due && !opts.sprint) {
    renderHome();
    return;
  }
  if (opts.sprint) startSession({ mode: 'sprint', count: Number(opts.sprint) || 10, opts: { st_code: stCode } });
  else if (stCode || opts.topic || opts.type) startSession({ mode: 'drill', opts: { st_code: stCode } });
  else startSession({ mode: 'drill' });
}

export function exitPracticeMode() {
  stopTimer();
  blindOff();
  clearReveal();
  say('');
  P.session = null;
  if (P.el.root) P.el.root.hidden = true;
  if (P.hooksSaved) { app.hooks.clickState = P.hooksSaved; P.hooksSaved = null; }
  if (P.el.launch) P.el.launch.classList.remove('is-on');
}

/* map wiring is deferred until the map exists, so the module can load first */
function wireMap() {
  if (P.mapWired || !app.map) return;
  const m = app.map;

  m.on('click', 'states-fill', (e) => {
    if (!P.session || !P.session.awaitClick || P.session.answered) return;
    const f = e.features && e.features[0];
    if (!f) return;
    P.session.awaitClick = false;
    say('');
    submit(String(f.properties.st_code));
  });

  /* while practice owns the map, the atlas must not open a study panel — but a
     click on the home screen still behaves the way it always did */
  P.hooksSaved = app.hooks.clickState;
  app.hooks.clickState = (props) => {
    if (!P.session && typeof P.hooksSaved === 'function') P.hooksSaved(props);
  };
  P.mapWired = true;
}

/* self-init: index.html can load this module on its own, the patch only adds
   the nav button. app.js may also call initPractice() — it is idempotent. */
window.BharatMapPractice = { initPractice, enterPracticeMode, exitPracticeMode };

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => { initPractice(); });
} else {
  initPractice();
}

/* open straight from the address bar: #/practice */
window.addEventListener('load', () => {
  if (location.hash.replace(/^#\/?/, '') === 'practice') enterPracticeMode({});
});
