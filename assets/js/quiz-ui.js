/* quiz-ui.js — PHASE-1: the practice panel, the map highlight and the click
   capture. All the deciding lives in quiz.js; this file only draws and asks.
   It is the only file that touches the map for the quiz, so a style change
   re-adds its two sources in one place. */

import { app, setStatus } from './state.js';
import * as quiz from './quiz.js';
import * as router from './router.js';

const MARK_SRC = 'quiz-mark';
const MARK_LAYERS = ['quiz-mark-fill', 'quiz-mark-line', 'quiz-mark-dot'];
/* labels that would give the answer away while a question is live */
const LABEL_LAYERS = [
  'states-label', 'districts-label', 'rivers-label', 'rivers-label-pt',
  'ranges-label', 'capitals-label',
];

/* which rendered layer answers a click for each level */
const CLICK_LAYERS = {
  state: ['states-fill'],
  capital: ['states-fill'],
  district: ['districts-fill'],
  river: ['rivers-hit'],
  range: ['ranges-fill'],
  park: ['parks-fill'],
  ramsar: ['ramsar-fill'],
  highway: ['highways-hit'],
  world: ['world-fill'],
};

const EMPTY = { type: 'FeatureCollection', features: [] };

const state = {
  round: null,
  open: false,
  awaiting: false,
  labelsHidden: false,
  timer: null,
  askedAt: 0,
  markedAnswer: false,
  setup: { mode: 'click', levels: ['state'], region: 'all', difficulty: 'all', count: 10, timed: 0, hideLabels: true },
  prefs: null,
  questionsAsked: false,
};

/* ------------------------------------------------------------------ helpers */
const $ = (id) => document.getElementById(id);

function colours() {
  const dark = app.theme === 'dark';
  const atlas = app.theme === 'atlas';
  return {
    ask: dark ? '#a78bfa' : atlas ? '#6b21a8' : '#7c3aed',
    answer: dark ? '#34d399' : atlas ? '#2f6b3f' : '#059669',
    wrong: dark ? '#f87171' : atlas ? '#a3541a' : '#dc2626',
    halo: dark ? '#0b1220' : atlas ? '#fdf8ee' : '#ffffff',
  };
}

function emptyFC() {
  return { type: 'FeatureCollection', features: [] };
}

/* ------------------------------------------------------------- map drawing */
function ensureMarkLayers() {
  const m = app.map;
  if (!m) return;
  if (!m.getSource(MARK_SRC)) {
    m.addSource(MARK_SRC, { type: 'geojson', data: emptyFC() });
  }
  const c = colours();
  if (!m.getLayer('quiz-mark-fill')) {
    m.addLayer({
      id: 'quiz-mark-fill',
      type: 'fill',
      source: MARK_SRC,
      filter: ['==', ['geometry-type'], 'Polygon'],
      paint: {
        'fill-color': ['match', ['get', 'role'], 'answer', c.answer, c.ask],
        'fill-opacity': 0.32,
      },
    });
  }
  if (!m.getLayer('quiz-mark-line')) {
    m.addLayer({
      id: 'quiz-mark-line',
      type: 'line',
      source: MARK_SRC,
      paint: {
        'line-color': ['match', ['get', 'role'], 'answer', c.answer, c.ask],
        'line-width': 3,
        'line-opacity': 0.95,
      },
    });
  }
  if (!m.getLayer('quiz-mark-dot')) {
    m.addLayer({
      id: 'quiz-mark-dot',
      type: 'circle',
      source: MARK_SRC,
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-radius': 9,
        'circle-color': ['match', ['get', 'role'], 'answer', c.answer, c.ask],
        'circle-opacity': 0.9,
        'circle-stroke-color': c.halo,
        'circle-stroke-width': 2,
      },
    });
  }
}

function repaintMark() {
  const m = app.map;
  if (!m) return;
  const c = colours();
  if (m.getLayer('quiz-mark-fill')) {
    m.setPaintProperty('quiz-mark-fill', 'fill-color', ['match', ['get', 'role'], 'answer', c.answer, c.ask]);
  }
  if (m.getLayer('quiz-mark-line')) {
    m.setPaintProperty('quiz-mark-line', 'line-color', ['match', ['get', 'role'], 'answer', c.answer, c.ask]);
  }
  if (m.getLayer('quiz-mark-dot')) {
    m.setPaintProperty('quiz-mark-dot', 'circle-color', ['match', ['get', 'role'], 'answer', c.answer, c.ask]);
    m.setPaintProperty('quiz-mark-dot', 'circle-stroke-color', c.halo);
  }
}

function markFeature(level, code, role = 'ask') {
  const m = app.map;
  ensureMarkLayers();
  const f = quiz.resolveFeature(level, code);
  if (!m || !f) return;
  const src = m.getSource(MARK_SRC);
  if (!src) return;
  src.setData({
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: { role }, geometry: f.geometry }],
  });
}

function clearMark() {
  const m = app.map;
  if (!m) return;
  const src = m.getSource(MARK_SRC);
  if (src) src.setData(emptyFC());
}

function focusFeature(level, code) {
  const m = app.map;
  const f = quiz.resolveFeature(level, code);
  if (!m || !f) return;
  markFeature(level, code, 'answer');
  let b;
  if (f.geometry.type === 'Point') {
    m.easeTo({ center: f.geometry.coordinates, zoom: Math.max(m.getZoom(), level === 'world' ? 2.4 : 5.4), duration: 600 });
    return;
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const walk = (c) => {
    if (typeof c[0] === 'number') {
      x0 = Math.min(x0, c[0]); y0 = Math.min(y0, c[1]);
      x1 = Math.max(x1, c[0]); y1 = Math.max(y1, c[1]);
      return;
    }
    c.forEach(walk);
  };
  walk(f.geometry.coordinates);
  b = [[x0, y0], [x1, y1]];
  if (!Number.isFinite(b[0][0])) return;
  m.fitBounds(b, { padding: 80, duration: 650, maxZoom: 9.4 });
}

function setLabelsHidden(hidden) {
  const m = app.map;
  if (!m) return;
  state.labelsHidden = hidden;
  LABEL_LAYERS.forEach((id) => {
    if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', hidden ? 'none' : 'visible');
  });
  if (!hidden) app.hooks.applyVisibility && app.hooks.applyVisibility();
}

/* ----------------------------------------------------------- map intercept */
/* Called from app.js before it selects anything: while a question is waiting
   for a click, the quiz owns the click. */
function intercept(kind, code) {
  if (!state.open || !state.awaiting) return false;
  const item = quiz.currentItem(state.round);
  if (!item) return false;
  const level = item.q.level;
  /* a click on the wrong layer is still a click: swallow it so the atlas does
     not open a panel mid-question */
  if (kind !== level) return true;
  const value = item.type === 'blank-outline' ? null : { code };
  if (value) submit(value);
  return true;
}

function onMapClick(e) {
  if (!state.open || !state.awaiting) return;
  const item = quiz.currentItem(state.round);
  if (!item) return;
  const m = app.map;
  if (item.type === 'blank-outline') {
    submit({ lngLat: [e.lngLat.lng, e.lngLat.lat] });
    return;
  }
  /* states, districts and countries arrive through the app hooks; everything
     else is answered here */
  if (['state', 'capital', 'district', 'world'].includes(item.q.level)) return;
  const ids = (CLICK_LAYERS[item.q.level] || []).filter((id) => m.getLayer(id));
  if (!ids.length) return;
  const feats = m.queryRenderedFeatures(e.point, { layers: ids });
  if (!feats.length) return;
  const props = feats[0].properties || {};
  const code = props.name || props.Name;
  if (code) submit({ code });
}

/* ------------------------------------------------------------------- views */
function setView(name) {
  /* the panel carries its view, so the phone layout can drop the mode blurb
     once a round is running and give the space to the question */
  const panel = $('quiz');
  if (panel) panel.dataset.view = name;
  $('quiz-setup').hidden = name !== 'setup';
  $('quiz-play').hidden = name !== 'play';
  $('quiz-end').hidden = name !== 'end';
  $('quiz-title').textContent =
    name === 'setup' ? 'Practice' : name === 'play' ? 'Round in progress' : 'Round complete';
}

function chip(text, on, onClick, title) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chip' + (on ? ' is-on' : '');
  b.textContent = text;
  if (title) b.title = title;
  b.addEventListener('click', onClick);
  return b;
}

function renderSetup() {
  const modes = $('quiz-modes');
  modes.innerHTML = '';
  Object.entries(quiz.MODES).forEach(([id, m]) => {
    modes.appendChild(
      chip(m.label, state.setup.mode === id, () => {
        state.setup.mode = id;
        renderSetup();
      }, m.blurb)
    );
  });

  const levels = $('quiz-levels');
  levels.innerHTML = '';
  Object.entries(quiz.LEVELS).forEach(([id, l]) => {
    const ready = quiz.isLevelReady(id);
    const on = state.setup.levels.includes(id);
    const b = chip(l.label + (ready ? '' : ' ·'), on, () => {
      if (!ready) {
        setStatus('The ' + l.label.toLowerCase() + ' layer is not loaded yet — turn it on in Layers first.');
        setTimeout(() => setStatus(''), 3200);
        return;
      }
      const set = new Set(state.setup.levels);
      if (set.has(id)) set.delete(id);
      else set.add(id);
      state.setup.levels = [...set];
      if (!state.setup.levels.length) state.setup.levels = ['state'];
      renderSetup();
    }, ready ? l.label : l.label + ' — layer not loaded');
    b.classList.toggle('is-off', !ready);
    levels.appendChild(b);
  });

  const regions = $('quiz-regions');
  regions.innerHTML = '';
  const REGION_LABELS = {
    all: 'All India',
    northeast: 'Northeast',
    peninsular: 'Peninsular',
    himalayan: 'Himalayan',
    coastal: 'Coastal',
  };
  Object.entries(REGION_LABELS).forEach(([id, label]) => {
    regions.appendChild(
      chip(label, state.setup.region === id, () => {
        state.setup.region = id;
        renderSetup();
      })
    );
  });

  const hide = $('quiz-hidelabels');
  if (hide) hide.checked = state.setup.hideLabels;

  const diffWrap = $('quiz-difficulty');
  if (diffWrap) {
    diffWrap.innerHTML = '';
    [['all', 'All'], [1, 'Easy'], [2, 'Medium'], [3, 'Hard']].forEach(([val, lbl]) => {
      diffWrap.appendChild(chip(lbl, state.setup.difficulty === val, () => {
        state.setup.difficulty = val;
        renderSetup();
      }));
    });
  }
  const countWrap = $('quiz-qcount');
  if (countWrap) {
    countWrap.innerHTML = '';
    [[5, '5'], [10, '10'], [15, '15'], [20, '20'], [0, 'All']].forEach(([val, lbl]) => {
      countWrap.appendChild(chip(lbl, state.setup.count === val, () => {
        state.setup.count = val;
        renderSetup();
      }));
    });
  }
  const timerWrap = $('quiz-timer-opt');
  if (timerWrap) {
    timerWrap.innerHTML = '';
    [[0, 'Untimed'], [60, '60s'], [120, '2m']].forEach(([val, lbl]) => {
      timerWrap.appendChild(chip(lbl, state.setup.timed === val, () => {
        state.setup.timed = val;
        renderSetup();
      }));
    });
  }
  const weakWrap = $('quiz-weak-areas');
  if (weakWrap) {
    const weak = quiz.weakAreas(5);
    const st = quiz.readStreak();
    weakWrap.innerHTML =
      '<p class="quiz-streak-line">Daily streak: <b>' + st.current + 'd</b> (best ' + st.best + 'd)</p>' +
      (weak.length
        ? '<p class="quiz-weak-title">Weak areas (due for review)</p><ul class="quiz-weak-list">' +
          weak.map((w) => '<li><span>' + w.name + '</span><span>' + w.accuracy + '% (' + w.correct + '/' + w.seen + ')</span></li>').join('') +
          '</ul>'
        : '');
  }

  const blurb = quiz.MODES[state.setup.mode];
  $('quiz-blurb').textContent = blurb ? blurb.blurb : '';
  $('quiz-progress-note').textContent = progressNote();

  /* the bank is fetched once, the first time the panel is opened, so the
     progress line is real before a round is played */
  if (!state.questionsAsked) {
    state.questionsAsked = true;
    quiz.loadQuestions().then(() => {
      if (state.open && !state.round) renderSetup();
    });
  }
}

function progressNote() {
  const all = quiz.allQuestions();
  if (!all.length) return '';
  const p = quiz.readProgress();
  const seen = all.filter((q) => p[q.id]).length;
  const correct = all.filter((q) => p[q.id] && p[q.id].correct > 0).length;
  const mastered = all.filter((q) => p[q.id] && p[q.id].box >= quiz.MAX_BOX).length;
  return (
    seen + ' of ' + all.length + ' questions attempted · ' + correct +
    ' answered right at least once · ' + mastered + ' mastered'
  );
}

function renderPlay() {
  const round = state.round;
  const item = quiz.currentItem(round);
  if (!item) {
    finishRound();
    return;
  }
  const summary = quiz.roundSummary(round);
  $('quiz-count').textContent = (round.i + 1) + ' / ' + round.items.length;
  $('quiz-score').textContent = summary.correct + ' correct';
  $('quiz-streak').hidden = round.streak < 2;
  $('quiz-streak').textContent = round.streak + ' in a row';

  const q = item.q;
  /* a country question is asked on the world map, everything else on India */
  syncModeFor(q.level);
  $('quiz-question').textContent = q.question;
  const answer = $('quiz-answer');
  answer.innerHTML = '';
  answer.classList.remove('is-answered');
  const feedback = $('quiz-feedback');
  feedback.hidden = true;
  feedback.className = 'quiz-feedback';
  $('quiz-next').hidden = true;
  $('quiz-skip').hidden = false;
  state.awaiting = true;
  state.askedAt = Date.now();

  if (item.type === 'map-click') {
    answer.appendChild(hint('Click the answer on the map.'));
    clearMark();
  } else if (item.type === 'identify') {
    markFeature(q.level, q.answer_code, 'ask');
    const opts = quiz.optionsFor(q, quiz.seededRandom(Date.now()));
    const grid = document.createElement('div');
    grid.className = 'quiz-options';
    opts.forEach((o) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'quiz-option';
      b.textContent = o.name;
      b.addEventListener('click', () => {
        if (!state.awaiting) return;
        grid.querySelectorAll('button').forEach((x) => { x.disabled = true; });
        b.classList.add(o.code === q.answer_code ? 'is-right' : 'is-wrong');
        submit({ code: o.code });
      });
      grid.appendChild(b);
    });
    answer.appendChild(grid);
  } else if (item.type === 'name-it') {
    markFeature(q.level, q.answer_code, 'ask');
    const wrap = document.createElement('div');
    wrap.className = 'quiz-type';
    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = 'Type the name…';
    input.autocomplete = 'off';
    input.setAttribute('aria-label', 'Your answer');
    const listId = 'quiz-suggest';
    input.setAttribute('list', listId);
    const dl = document.createElement('datalist');
    dl.id = listId;
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'chip primary';
    go.textContent = 'Answer';
    const send = () => {
      if (!state.awaiting) return;
      const text = input.value;
      if (!text.trim()) return;
      input.disabled = true;
      go.disabled = true;
      submit({ text });
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); send(); }
    });
    input.addEventListener('input', () => {
      dl.innerHTML = '';
      quiz.suggestions(input.value, q.level, 6).forEach((name) => {
        const o = document.createElement('option');
        o.value = name;
        dl.appendChild(o);
      });
    });
    go.addEventListener('click', send);
    wrap.appendChild(input);
    wrap.appendChild(go);
    wrap.appendChild(dl);
    answer.appendChild(wrap);
    setTimeout(() => input.focus(), 60);
  } else if (item.type === 'label-map') {
    markFeature(q.level, q.answer_code, 'ask');
    const opts = quiz.optionsFor(q, quiz.seededRandom(Date.now()));
    const box = document.createElement('div');
    box.className = 'quiz-dnd';
    const target = document.createElement('div');
    target.className = 'quiz-dropzone';
    target.setAttribute('role', 'region');
    target.setAttribute('aria-label', 'Drop the matching feature name here');
    target.textContent = 'Drag & drop the matching label here (or tap a label below)';
    const tray = document.createElement('div');
    tray.className = 'quiz-drag-tray';
    let selectedCode = null;
    const place = (code, labelText) => {
      if (!state.awaiting) return;
      target.textContent = labelText;
      target.classList.add('is-filled');
      tray.querySelectorAll('button').forEach((x) => { x.disabled = true; x.draggable = false; });
      submit({ code });
    };
    target.addEventListener('dragover', (e) => { e.preventDefault(); target.classList.add('is-over'); });
    target.addEventListener('dragleave', () => target.classList.remove('is-over'));
    target.addEventListener('drop', (e) => {
      e.preventDefault();
      target.classList.remove('is-over');
      const code = e.dataTransfer.getData('text/plain');
      const found = opts.find((x) => x.code === code);
      if (found) place(found.code, found.name);
    });
    target.addEventListener('click', () => {
      if (selectedCode) {
        const found = opts.find((x) => x.code === selectedCode);
        if (found) place(found.code, found.name);
      }
    });
    opts.forEach((o) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'quiz-drag-chip';
      b.draggable = true;
      b.textContent = o.name;
      b.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', o.code);
        b.classList.add('is-dragging');
      });
      b.addEventListener('dragend', () => b.classList.remove('is-dragging'));
      b.addEventListener('click', () => {
        selectedCode = o.code;
        place(o.code, o.name);
      });
      tray.appendChild(b);
    });
    box.appendChild(target);
    box.appendChild(tray);
    answer.appendChild(box);
  } else if (item.type === 'order') {
    renderOrder(q, answer);
  } else if (item.type === 'pairs') {
    renderPairs(q, answer);
  } else if (item.type === 'blank-outline') {
    answer.appendChild(hint('Mark the place on the map from memory. Nothing is labelled.'));
    clearMark();
    setLabelsHidden(true);
    const reveal = document.createElement('button');
    reveal.type = 'button';
    reveal.className = 'chip';
    reveal.textContent = 'Reveal and skip';
    reveal.addEventListener('click', () => {
      if (!state.awaiting) return;
      markFeature(q.level, q.answer_code, 'answer');
      state.awaiting = false;
      showFeedback({ correct: false, detail: 'Revealed without an answer.' }, item);
    });
    answer.appendChild(reveal);
  }

  if (round.mode === 'timed' || round.endsAt > 0) startTimer();
}

/* Mixed decks (Daily 10, timed) can move between the India atlas and the world
   atlas, so the mode follows the question rather than the round. */
let modeTimer = null;
function syncModeFor(level) {
  if (!app.hooks.setMode) return;
  const want = level === 'world' ? 'world' : 'explore';
  if (app.mode === want) return;
  clearTimeout(modeTimer);
  modeTimer = setTimeout(() => {
    app.hooks.setMode(want, { silent: true, keepCamera: true });
  }, 30);
}

function hint(text) {
  const p = document.createElement('p');
  p.className = 'quiz-hint';
  p.textContent = text;
  return p;
}

/* Ordering: tap the names in the order asked for. A tapped name moves into the
   numbered sequence above, and tapping it again puts it back. */
function renderOrder(q, answer) {
  clearMark();
  const opts = (q.options || []).map((o) => ({
    code: o.code,
    name: o.label || (quiz.resolveFeature(q.level, o.code) || {}).name || o.code,
  }));
  const picked = [];
  answer.appendChild(hint(q.hint || 'Tap the names in the order asked for, first at the top.'));
  const seq = document.createElement('ol');
  seq.className = 'quiz-order-seq';
  const tray = document.createElement('div');
  tray.className = 'quiz-options quiz-order-tray';
  const check = document.createElement('button');
  check.type = 'button';
  check.className = 'chip primary quiz-order-check';
  check.textContent = 'Check the order';
  check.disabled = true;

  const paint = () => {
    seq.innerHTML = '';
    picked.forEach((code, i) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'quiz-order-slot';
      b.textContent = i + 1 + '. ' + (opts.find((o) => o.code === code) || {}).name;
      b.addEventListener('click', () => {
        if (!state.awaiting) return;
        picked.splice(picked.indexOf(code), 1);
        paint();
      });
      li.appendChild(b);
      seq.appendChild(li);
    });
    tray.querySelectorAll('button').forEach((b) => {
      b.disabled = !state.awaiting || picked.includes(b.dataset.code);
    });
    check.disabled = !state.awaiting || picked.length !== opts.length;
  };

  opts.forEach((o) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'quiz-option';
    b.dataset.code = o.code;
    b.textContent = o.name;
    b.addEventListener('click', () => {
      if (!state.awaiting || picked.includes(o.code)) return;
      picked.push(o.code);
      paint();
    });
    tray.appendChild(b);
  });
  check.addEventListener('click', () => {
    if (!state.awaiting || picked.length !== opts.length) return;
    check.disabled = true;
    submit({ order: picked.slice() });
  });

  answer.appendChild(seq);
  answer.appendChild(tray);
  answer.appendChild(check);
  paint();
}

/* "How many pairs are correctly matched?" — the UPSC statement question, answered
   with a count and marked at +2 / −0.66. */
function renderPairs(q, answer) {
  clearMark();
  const pairs = q.pairs || [];
  answer.appendChild(hint('Count the pairs that are correctly matched.'));
  const list = document.createElement('ol');
  list.className = 'quiz-pair-list';
  pairs.forEach((p) => {
    const li = document.createElement('li');
    li.textContent = p.label;
    list.appendChild(li);
  });
  answer.appendChild(list);
  const grid = document.createElement('div');
  grid.className = 'quiz-options quiz-pair-count';
  for (let n = 0; n <= pairs.length; n += 1) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'quiz-option';
    b.textContent = n === 0 ? 'None' : n === 1 ? 'Only 1' : 'Only ' + n;
    b.addEventListener('click', () => {
      if (!state.awaiting) return;
      grid.querySelectorAll('button').forEach((x) => { x.disabled = true; });
      b.classList.add(n === q.answer_count ? 'is-right' : 'is-wrong');
      submit({ count: n });
    });
    grid.appendChild(b);
  }
  answer.appendChild(grid);
}

function showFeedback(res, item) {
  state.awaiting = false;
  stopTimer();
  const fb = $('quiz-feedback');
  const q = item.q;
  fb.hidden = false;
  fb.className = 'quiz-feedback ' + (res.correct ? 'is-right' : 'is-wrong');
  const head = document.createElement('strong');
  head.textContent = res.correct ? 'Correct' : 'Not quite';
  fb.appendChild(head);
  if (res.detail) {
    const d = document.createElement('p');
    d.className = 'quiz-detail';
    d.textContent = res.detail;
    fb.appendChild(d);
  }
  const target = quiz.resolveFeature(q.level, q.answer_code);
  if (!res.correct && target && item.type !== 'order' && item.type !== 'pairs') {
    const p = document.createElement('p');
    p.className = 'quiz-detail';
    p.textContent = 'Answer: ' + target.name;
    fb.appendChild(p);
    markFeature(q.level, q.answer_code, 'answer');
    if (item.type !== 'blank-outline') focusFeature(q.level, q.answer_code);
  }
  if (q.explain) {
    const p = document.createElement('p');
    p.className = 'quiz-explain';
    p.textContent = q.explain;
    fb.appendChild(p);
  }
  /* the ordering drill answers with a whole sequence, so once it is marked the
     sequence list and its Check button are dead weight above the verdict */
  if (item.type === 'order') {
    const ans = $('quiz-answer');
    if (ans) ans.classList.add('is-answered');
  }
  /* the mark this answer earned under UPSC marking, shown only where the
     question is marked that way */
  if (item.type === 'pairs') {
    const mark = document.createElement('p');
    mark.className = 'quiz-mark';
    mark.textContent = (res.correct ? '+' + quiz.UPSC.right : quiz.UPSC.wrong.toFixed(2)) + ' marks';
    fb.appendChild(mark);
  }
  $('quiz-next').hidden = false;
  $('quiz-skip').hidden = true;
  $('quiz-next').textContent = quiz.currentItem(state.round) || state.round.i >= state.round.items.length
    ? 'See results'
    : 'Next';
  $('quiz-next').focus({ preventScroll: true });
}

function submit(value) {
  const item = quiz.currentItem(state.round);
  if (!item) return;
  const ms = Date.now() - state.askedAt;
  const res = quiz.answerQuestion(state.round, value, ms);
  if (!res) return;
  renderPlayMeta();
  showFeedback(res, item);
}

function renderPlayMeta() {
  const round = state.round;
  const summary = quiz.roundSummary(round);
  $('quiz-score').textContent = summary.correct + ' correct';
  $('quiz-streak').hidden = round.streak < 2;
  $('quiz-streak').textContent = round.streak + ' in a row';
  $('quiz-bar-fill').style.width = Math.round((round.i / Math.max(1, round.items.length)) * 100) + '%';
}

/* --------------------------------------------------------------- the timer */
function startTimer() {
  stopTimer();
  const round = state.round;
  if (!round || !round.endsAt) return;
  const tick = () => {
    const left = Math.max(0, round.endsAt - Date.now());
    $('quiz-bar-fill').style.width = Math.round((left / 60000) * 100) + '%';
    if (left <= 0) {
      stopTimer();
      finishRound();
    }
  };
  tick();
  state.timer = setInterval(tick, 250);
}

function stopTimer() {
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
}

/* ------------------------------------------------------------- round logic */
async function startRound(opts = {}) {
  const setup = Object.assign({}, state.setup, opts);
  const mode = setup.mode;
  /* The ordering drill only exists on capitals and the pair-counting drill on
     states, parks and wetlands. Asking for one of those modes must load the
     layer it lives on, or the round opens with nothing in it. */
  if (mode === 'order') setup.levels = ['capital'];
  if (mode === 'pairs' && !setup.levels.some((l) => ['state', 'park', 'ramsar'].includes(l))) {
    setup.levels = ['state'];
  }
  open();
  setView('play');
  $('quiz-question').textContent = 'Loading…';
  $('quiz-answer').innerHTML = '';
  $('quiz-feedback').hidden = true;

  /* the acceptance rule: a level's layer is loaded before its questions are
     served, never after. ensureLayer() takes the layer-key map the layer drawer
     uses ({capitals: true}), not a list of levels, so the levels are translated
     through quiz.LEVELS first — passing the list straight through asked for
     keys '0', '1', … and loaded nothing. */
  if (app.hooks.ensureLayer) {
    const want = {};
    setup.levels.forEach((level) => {
      const meta = quiz.LEVELS[level];
      if (meta && meta.layer) want[meta.layer] = true;
    });
    await app.hooks.ensureLayer(want);
  }
  await quiz.loadQuestions();

  if (mode === 'sketch') {
    const items = sketchItems(setup.levels, setup.seed || Date.now(), 8);
    if (!items.length) {
      setView('setup');
      setStatus('No features are loaded to sketch — turn on Rivers or Ranges first.');
      setTimeout(() => setStatus(''), 3600);
      return;
    }
    state.round = {
      id: 'r' + Date.now().toString(36),
      mode,
      seed: setup.seed || Date.now(),
      items,
      i: 0,
      answers: [],
      retry: [],
      streak: 0,
      best: 0,
      startedAt: Date.now(),
      endsAt: 0,
    };
  } else {
    const round = quiz.newRound({
      mode,
      levels: setup.levels,
      region: setup.region,
      seed: setup.seed,
      /* the dashboard and the planner hand over an explicit list */
      ids: setup.ids,
    });
    if (!round.items.length) {
      setView('setup');
      setStatus(
        'No questions match that combination yet. Try another level, or turn on the layer it needs.'
      );
      setTimeout(() => setStatus(''), 4200);
      return;
    }
    state.round = round;
  }

  if (setup.hideLabels) setLabelsHidden(true);
  ensureMarkLayers();
  clearMark();
  renderPlay();
  writeHash();
}

function sketchItems(levels, seed, n) {
  const rng = quiz.seededRandom(seed);
  const pool = [];
  levels.forEach((level) => {
    if (level === 'state' || level === 'district' || level === 'capital' || level === 'world') return;
    quiz.featureList(level).forEach((f) => pool.push({ level, code: f.code, name: f.name }));
  });
  return quiz.shuffle(pool, rng).slice(0, n).map((f) => ({
    q: {
      id: 'sketch:' + f.level + ':' + f.code,
      level: f.level,
      answer_code: f.code,
      question: 'Mark ' + f.name + '.',
      explain: '',
      ephemeral: true,
    },
    type: 'blank-outline',
  }));
}

function finishRound() {
  stopTimer();
  state.awaiting = false;
  setView('end');
  setLabelsHidden(false);
  clearMark();
  const round = state.round;
  const s = quiz.roundSummary(round);
  const card = $('quiz-scorecard');
  card.innerHTML = '';
  const stats = [
    [s.accuracy + '%', 'accuracy'],
    [s.correct + ' / ' + s.total, 'correct'],
    [s.best, 'best streak'],
    [s.avgMs ? (s.avgMs / 1000).toFixed(1) + 's' : '—', 'per question'],
  ];
  /* a round that asked UPSC-marked questions also shows the paper score */
  if ((round.answers || []).some((a) => a.type === 'pairs')) {
    stats.push([(s.upsc > 0 ? '+' : '') + s.upsc, 'UPSC score (+2 / −0.66)']);
  }
  stats.forEach(([big, small]) => {
    const d = document.createElement('div');
    d.className = 'quiz-stat';
    d.innerHTML = '<b>' + big + '</b><span>' + small + '</span>';
    card.appendChild(d);
  });

  const review = $('quiz-review');
  review.innerHTML = '';
  if (!s.review.length) {
    const li = document.createElement('li');
    li.className = 'quiz-review-empty';
    li.textContent = 'No answers this round.';
    review.appendChild(li);
  }
  s.review.forEach((a) => {
    const li = document.createElement('li');
    li.className = a.correct ? 'is-right' : 'is-wrong';
    const q = a.q || {};
    const name = quiz.resolveFeature(q.level || a.level, q.answer_code)?.name || q.answer_code || '';
    li.innerHTML =
      '<span class="quiz-review-q"></span><span class="quiz-review-a"></span>';
    li.querySelector('.quiz-review-q').textContent = q.question || a.id;
    li.querySelector('.quiz-review-a').textContent = name;
    li.addEventListener('click', () => {
      if (q.level && q.answer_code) focusFeature(q.level, q.answer_code);
    });
    review.appendChild(li);
  });

  $('quiz-retry').disabled = !round.retry.length;
  writeHash();
  if (app.hooks.studioRefresh) app.hooks.studioRefresh();
}

/* ------------------------------------------------------------ share a round */
function roundParams() {
  if (!state.round) return null;
  return {
    mode: state.round.mode,
    levels: (state.round.levels || state.setup.levels).join(','),
    region: state.round.region || state.setup.region,
    seed: state.round.seed,
  };
}

function writeHash() {
  /* app.js owns the fragment: it merges the round with the camera */
  if (app.hooks.hashChanged) app.hooks.hashChanged();
}

async function copyChallenge() {
  writeHash();
  const url = router.link();
  try {
    await navigator.clipboard.writeText(url);
    setStatus('Challenge link copied — anyone who opens it gets the same round.');
  } catch (err) {
    setStatus('Copy failed — the address bar holds the same link.');
  }
  setTimeout(() => setStatus(''), 3200);
}

/* --------------------------------------------------------------- open/close */
function open() {
  const el = $('quiz');
  if (!el) return;
  el.hidden = false;
  state.open = true;
  document.documentElement.dataset.quiz = 'on';
  document.querySelectorAll('[data-open="quiz"]').forEach((b) => b.classList.add('is-active'));
  ensureMarkLayers();
  if (!state.round) {
    renderSetup();
    setView('setup');
  } else if (state.round.i >= state.round.items.length) {
    /* a finished round reopens on its results, not on an empty question */
    finishRound();
  } else {
    setView('play');
    renderPlay();
  }
}

function close() {
  const el = $('quiz');
  if (!el) return;
  el.hidden = true;
  state.open = false;
  state.awaiting = false;
  delete document.documentElement.dataset.quiz;
  document.querySelectorAll('[data-open="quiz"]').forEach((b) => b.classList.remove('is-active'));
  stopTimer();
  setLabelsHidden(false);
  clearMark();
  if (app.hooks.hashChanged) app.hooks.hashChanged();
}

function resetProgress() {
  quiz.resetProgress();
  renderSetup();
  setStatus('Practice progress cleared on this device.');
  setTimeout(() => setStatus(''), 2600);
  if (app.hooks.studioRefresh) app.hooks.studioRefresh();
}

/* --------------------------------------------------------------------- init */
/* The map does not exist when this module loads, so app.js calls bindMap() once
   it does. Binding twice would grade every click twice. */
let mapBound = false;
function bindMap() {
  if (mapBound || !app.map) return;
  app.map.on('click', onMapClick);
  app.map.on('style.load', () => {
    if (!state.open) return;
    ensureMarkLayers();
    repaintMark();
  });
  mapBound = true;
}

function wire() {
  const el = $('quiz');
  if (!el) return;
  $('quiz-close').addEventListener('click', close);
  $('quiz-start').addEventListener('click', () => startRound());
  $('quiz-reset').addEventListener('click', resetProgress);
  $('quiz-skip').addEventListener('click', () => {
    if (!state.awaiting) return;
    const item = quiz.currentItem(state.round);
    if (!item) return;
    submit({ code: '__skipped__' });
    if (item.type === 'blank-outline') markFeature(item.q.level, item.q.answer_code, 'answer');
  });
  $('quiz-next').addEventListener('click', () => {
    if (state.round.i >= state.round.items.length) finishRound();
    else renderPlay();
  });
  $('quiz-again').addEventListener('click', () => {
    state.round = null;
    renderSetup();
    setView('setup');
  });
  $('quiz-retry').addEventListener('click', () => {
    const round = state.round;
    if (!round || !round.retry.length) return;
    const items = round.retry.slice();
    state.round = {
      id: 'r' + Date.now().toString(36),
      mode: round.mode,
      seed: Date.now(),
      levels: round.levels,
      region: round.region,
      items,
      i: 0,
      answers: [],
      retry: [],
      streak: 0,
      best: 0,
      startedAt: Date.now(),
      endsAt: 0,
    };
    setView('play');
    renderPlay();
  });
  $('quiz-share').addEventListener('click', copyChallenge);
  $('quiz-card').addEventListener('click', () => {
    if (app.studio && app.studio.resultCard) app.studio.resultCard(state.round);
    else copyChallenge();
  });
  const hide = $('quiz-hidelabels');
  if (hide) {
    hide.addEventListener('change', () => {
      state.setup.hideLabels = hide.checked;
      if (state.open && state.round) setLabelsHidden(hide.checked);
    });
  }

  bindMap();

  /* keyboard: 1–4 picks an option, Enter advances */
  document.addEventListener('keydown', (e) => {
    if (!state.open) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') return;
    if (e.key === 'Escape') {
      close();
      return;
    }
    const opts = document.querySelectorAll('.quiz-options .quiz-option');
    if (opts.length && /^[1-4]$/.test(e.key)) {
      const b = opts[Number(e.key) - 1];
      if (b && !b.disabled) b.click();
      return;
    }
    if (e.key === 'Enter' && !$('quiz-next').hidden) {
      e.preventDefault();
      $('quiz-next').click();
    }
  });
}

app.quiz = {
  open,
  close,
  bindMap,
  params: roundParams,
  start: startRound,
  intercept,
  resetProgress,
  isOpen: () => state.open,
  round: () => state.round,
  refresh: renderSetup,
  /* called by app.js when a #/quiz link is opened */
  applyParams(params) {
    const mode = params.get('mode');
    if (mode && quiz.MODES[mode]) state.setup.mode = mode;
    const levels = (params.get('levels') || '').split(',').filter(Boolean);
    if (levels.length) state.setup.levels = levels.filter((l) => quiz.LEVELS[l]);
    const region = params.get('region');
    if (region) state.setup.region = region;
    const seed = Number(params.get('seed'));
    open();
    renderSetup();
    startRound({ seed: Number.isFinite(seed) && seed ? seed : undefined });
  },
};

wire();
