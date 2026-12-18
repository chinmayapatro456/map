/* quiz.js — PHASE-1: the practice engine.
   ============================================================================
   No DOM and no map imports here on purpose: this module decides what to ask,
   grades the answer, keeps the Leitner boxes and builds the review. quiz-ui.js
   draws it, owns the map highlight and captures the clicks.

   Everything is keyed on Census `st_code` / `dt_code` and ISO-3166 alpha-3,
   never on a name. Two exceptions, both documented in docs/QUIZ.md:
     • theme layers (rivers, ranges, parks, wetlands, highways) carry no code in
       their source data, so `answer_code` is the feature name exactly as the
       pinned dataset spells it;
     • the sketch mode grades a click against the geometry, not a code.

   Progress is the cross-phase contract:
     localStorage['bharatmap.progress.v1'] = { [questionId]: {seen, correct, lastSeen, box} }
   Phase 6 reads it; nothing else writes it. */

import { app, getJSON } from './state.js';
import { DATA } from './config.js';

export const PROGRESS_KEY = 'bharatmap.progress.v1';
export const MAX_BOX = 4;
/* Leitner review gaps in days, one per box. Box 0 comes back today. */
export const INTERVALS = [0, 1, 3, 7, 14];

/* Which layer feeds each question level, and how the level is named. */
export const LEVELS = {
  state: { label: 'States & UTs', one: 'state', layer: 'states' },
  district: { label: 'Districts', one: 'district', layer: 'districts' },
  river: { label: 'Rivers', one: 'river', layer: 'rivers' },
  range: { label: 'Ranges & plateaus', one: 'range', layer: 'ranges' },
  park: { label: 'Parks & sanctuaries', one: 'park', layer: 'parks' },
  ramsar: { label: 'Ramsar wetlands', one: 'wetland', layer: 'ramsar' },
  highway: { label: 'National highways', one: 'highway', layer: 'highways' },
  capital: { label: 'Capitals', one: 'capital', layer: 'capitals' },
  world: { label: 'World countries', one: 'country', layer: 'world' },
};

/* Round modes. `type` forces one question type; null lets the question decide. */
export const MODES = {
  click: { label: 'Map click', type: 'map-click', blurb: 'Click the answer on the map.' },
  identify: { label: 'Identify', type: 'identify', blurb: 'A feature is highlighted — pick its name.' },
  name: { label: 'Name it', type: 'name-it', blurb: 'A feature is highlighted — type its name.' },
  timed: { label: 'Timed 60s', type: null, blurb: 'As many as you can in 60 seconds.' },
  daily: { label: 'Daily 10', type: null, blurb: 'Ten questions, the same for everyone today.' },
  label: { label: 'Label the map', type: 'label-map', blurb: 'Drag and drop names onto highlighted map features.' },
  sketch: { label: 'Blank outline', type: 'blank-outline', blurb: 'Mark each place from memory, then reveal.' },
  order: { label: 'Ordering', type: 'order', blurb: 'Put four features in order — north to south, or west to east.' },
  pairs: { label: 'How many pairs', type: 'pairs', blurb: 'UPSC statement style: count the correctly matched pairs, +2 for a hit and −0.66 for a miss.' },
};

/* UPSC Prelims marking, as the commission publishes it: +2 for a right answer,
   one-third of 2 off for a wrong one, nothing for a question left alone. */
/* UPSC deducts one-third of the question's marks for a wrong answer, i.e. 0.66
   of 2. Stored as the published figure rather than 2/3 so the mark shown under
   the feedback and the scorecard total agree with the syllabus wording. */
export const UPSC = { right: 2, wrong: -0.66 };

export function upscScore(answers) {
  let s = 0;
  (answers || []).forEach((a) => {
    if (a.skipped) return;
    s += a.correct ? UPSC.right : UPSC.wrong;
  });
  return Math.round(s * 100) / 100;
}

/* A level's questions can only be served if its data is on the map. */
const SOURCE_OF = {
  river: 'rivers',
  range: 'ranges',
  park: 'parks',
  ramsar: 'ramsar',
  highway: 'highways',
  capital: 'capitals',
  world: 'world',
};

/* ------------------------------------------------------------------ utils */
export function norm(s) {
  return String(s === undefined || s === null ? '' : s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/* mulberry32 — small, seeded, and the same sequence on every device, which is
   what makes a Daily 10 round identical for two people on the same day. */
export function seededRandom(seed) {
  let a = (Number(seed) || 1) >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(list, rng) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/* YYYYMMDD as a number — the Daily 10 seed. */
export function daySeed(date = new Date()) {
  return Number(
    String(date.getFullYear()) +
      String(date.getMonth() + 1).padStart(2, '0') +
      String(date.getDate()).padStart(2, '0')
  );
}

function haversineKm(a, b) {
  const R = 6371.0088;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b[1] - a[1]);
  const dLon = rad(b[0] - a[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/* Distance in km from a point to a feature: nearest vertex, nearest bbox
   centre. Good enough to grade "did you put your finger in roughly the right
   place" without pulling in a geometry library. */
export function distanceToGeometry(point, geometry) {
  if (!geometry || !point) return Infinity;
  let best = Infinity;
  const walk = (c) => {
    if (typeof c[0] === 'number') {
      const d = haversineKm(point, c);
      if (d < best) best = d;
      return;
    }
    c.forEach(walk);
  };
  walk(geometry.coordinates);
  return best;
}

/* ---------------------------------------------------------------- storage */
export function readProgress() {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (err) {
    console.warn('progress read', err);
    return {};
  }
}

export function writeProgress(obj) {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(obj || {}));
  } catch (err) {
    console.warn('progress write', err);
  }
}

export function resetProgress() {
  try {
    localStorage.removeItem(PROGRESS_KEY);
  } catch (err) {
    console.warn('progress reset', err);
  }
}


export const STREAK_KEY = 'bharatmap.streak.v1';

/* Alternate spellings and common exam aliases for fuzzy typed-answer matching */
export const ALIASES = {
  ganges: 'ganga',
  bhagirathi: 'ganga',
  jumna: 'yamuna',
  tsangpo: 'brahmaputra',
  'yarlung tsangpo': 'brahmaputra',
  dihang: 'brahmaputra',
  siang: 'brahmaputra',
  sindhu: 'indus',
  sutlej: 'satluj',
  satluj: 'sutlej',
  cauvery: 'kaveri',
  kaveri: 'cauvery',
  'dakshin ganga': 'godavari',
  orissa: 'odisha',
  uttaranchal: 'uttarakhand',
  pondicherry: 'puducherry',
  chhatisgarh: 'chhattisgarh',
  'j k': 'jammu and kashmir',
  'j and k': 'jammu and kashmir',
  'jammu kashmir': 'jammu and kashmir',
  dnhdd: 'dadra and nagar haveli and daman and diu',
  chilka: 'chilika',
  'chilka lake': 'chilika lake',
};

export function readStreak() {
  try {
    const raw = localStorage.getItem(STREAK_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object') {
      return { current: Number(parsed.current) || 0, best: Number(parsed.best) || 0, lastDay: parsed.lastDay || null };
    }
  } catch (err) { /* ignore */ }
  return { current: 0, best: 0, lastDay: null };
}

export function touchStreak(now = new Date()) {
  const s = readStreak();
  const today = now.toISOString().slice(0, 10);
  if (s.lastDay === today) return s;
  const y = new Date(now.getTime() - 86400000).toISOString().slice(0, 10);
  s.current = s.lastDay === y ? s.current + 1 : 1;
  s.best = Math.max(s.best, s.current);
  s.lastDay = today;
  try { localStorage.setItem(STREAK_KEY, JSON.stringify(s)); } catch (err) { /* ignore */ }
  return s;
}

export function accuracyByFeature(progress) {
  const p = progress || readProgress();
  const map = new Map();
  Object.entries(p).forEach(([qid, st]) => {
    const q = questionById(qid);
    const key = q ? (q.level + ':' + q.answer_code) : qid;
    const feat = q ? resolveFeature(q.level, q.answer_code) : null;
    const cur = map.get(key) || {
      key,
      level: q ? q.level : 'other',
      code: q ? q.answer_code : qid,
      name: (feat && feat.name) || (q && q.answer_name) || qid,
      seen: 0,
      correct: 0,
      box: st.box || 0,
      lastSeen: st.lastSeen || null,
    };
    cur.seen += st.seen || 0;
    cur.correct += st.correct || 0;
    cur.box = Math.min(cur.box, st.box || 0);
    map.set(key, cur);
  });
  return Array.from(map.values()).map((r) => ({
    ...r,
    accuracy: r.seen ? Math.round((r.correct / r.seen) * 100) : 0,
  }));
}

export function weakAreas(limit = 10, progress) {
  return accuracyByFeature(progress)
    .filter((r) => r.seen > 0 && (r.accuracy < 80 || r.box <= 1))
    .sort((a, b) => a.accuracy - b.accuracy || a.box - b.box || b.seen - a.seen)
    .slice(0, limit);
}

export function exportProgressJSON() {
  return JSON.stringify({
    schema: 'bharatmap.progress.export.v1',
    exportedAt: new Date().toISOString(),
    progress: readProgress(),
    streak: readStreak(),
  }, null, 2);
}

export function importProgressJSON(raw, merge = true) {
  const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
  const incoming = parsed && parsed.progress && typeof parsed.progress === 'object' ? parsed.progress : parsed;
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
    throw new Error('Invalid progress JSON format.');
  }
  const base = merge ? readProgress() : {};
  let imported = 0;
  Object.entries(incoming).forEach(([id, st]) => {
    if (!st || typeof st !== 'object') return;
    base[id] = {
      seen: Math.max(0, Number(st.seen) || 0),
      correct: Math.max(0, Number(st.correct) || 0),
      lastSeen: st.lastSeen || null,
      box: Math.max(0, Math.min(MAX_BOX, Number(st.box) || 0)),
    };
    imported += 1;
  });
  writeProgress(base);
  if (parsed && parsed.streak && typeof parsed.streak === 'object') {
    try { localStorage.setItem(STREAK_KEY, JSON.stringify(parsed.streak)); } catch (err) { /* ignore */ }
  }
  return { imported, total: Object.keys(base).length };
}

export function statFor(id, progress) {
  const p = (progress || readProgress())[id];
  return p || { seen: 0, correct: 0, lastSeen: null, box: 0 };
}

/* Leitner: a correct answer moves the card up one box, a wrong one drops it to
   box 0 so it comes back in the same session. */
export function recordAnswer(id, correct, at = Date.now()) {
  if (!id) return null;
  const progress = readProgress();
  const prev = progress[id] || { seen: 0, correct: 0, lastSeen: null, box: 0 };
  const next = {
    seen: (prev.seen || 0) + 1,
    correct: (prev.correct || 0) + (correct ? 1 : 0),
    lastSeen: new Date(at).toISOString(),
    box: correct ? Math.min(MAX_BOX, (prev.box || 0) + 1) : 0,
  };
  progress[id] = next;
  writeProgress(progress);
  return next;
}

export function dueAt(stat) {
  if (!stat || !stat.lastSeen) return 0;
  const gap = INTERVALS[Math.min(MAX_BOX, Math.max(0, stat.box || 0))] || 0;
  return new Date(stat.lastSeen).getTime() + gap * 86400000;
}

/* Questions that are due now, weakest first. Phase 6's planner uses this. */
export function dueQuestions(questions, now = Date.now()) {
  const progress = readProgress();
  return (questions || [])
    .filter((q) => {
      const s = progress[q.id];
      return !s || dueAt(s) <= now;
    })
    .sort((a, b) => (progress[a.id]?.box ?? -1) - (progress[b.id]?.box ?? -1));
}

/* -------------------------------------------------------------- questions */
const cache = { list: null, loading: null, byId: new Map() };

function asList(payload) {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.questions)) return payload.questions;
  return [];
}

/* The seed file always loads; data/meta/questions.json (Phase 2) is merged in
   when it exists. A missing or broken extra file never stops a round. */
const fidToName = new Map();

export async function loadQuestions() {
  if (cache.list) return cache.list;
  if (cache.loading) return cache.loading;
  cache.loading = (async () => {
    try {
      const fids = await getJSON(DATA + '/meta/feature-ids.json');
      const items = (fids && (fids.features || fids.items || fids)) || {};
      if (Array.isArray(items)) {
        items.forEach((it) => { if (it && it.fid && it.name) fidToName.set(String(it.fid), it.name); });
      } else if (typeof items === 'object') {
        Object.entries(items).forEach(([k, v]) => {
          if (typeof v === 'string') fidToName.set(k, v);
          else if (v && typeof v === 'object') {
            if (v.fid && v.name) fidToName.set(String(v.fid), v.name);
            else if (v.name) fidToName.set(k, v.name);
            else Object.entries(v).forEach(([k2, v2]) => {
              if (typeof v2 === 'string') fidToName.set(k2, v2);
              else if (v2 && v2.name) fidToName.set(k2, v2.name);
            });
          }
        });
      }
    } catch (err) { /* optional feature-ids */ }

    /* questions.json is the register. A `questions.seed.json` used to be listed
       here as an optional second file, but it was never shipped: every reader
       paid a 404 in the console for it. One file, one source. */
    const files = ['/meta/questions.json'];
    const seen = new Set();
    const all = [];
    for (const file of files) {
      try {
        const payload = await getJSON(DATA + file);
        asList(payload).forEach((raw) => {
          if (!raw || !raw.id || raw.answer_code === undefined || raw.answer_code === null) return;
          if (seen.has(raw.id)) return;
          seen.add(raw.id);
          const normLevel = raw.level === 'country' ? 'world' : raw.level;
          const normType = raw.type === 'identify-highlighted' ? 'identify' : raw.type;
          all.push({ ...raw, level: normLevel, type: normType });
        });
      } catch (err) {
        if (file.includes('questions.json') && !all.length) console.warn('questions', err);
      }
    }
    cache.list = all;
    cache.byId = new Map(all.map((q) => [q.id, q]));
    return all;
  })();
  return cache.loading;
}

export function allQuestions() {
  return cache.list || [];
}

export function questionById(id) {
  return cache.byId.get(id) || null;
}

/* --------------------------------------------------------------- features */
/* Every answerable feature of a level, straight from the data already on the
   page. `code` is the key the question answers with. */
export function featureList(level) {
  const out = [];
  if (level === 'state') {
    if (!app.statesGeo) return out;
    app.statesGeo.features.forEach((f) => {
      out.push({
        code: String(f.properties.st_code),
        name: f.properties.st_nm,
        props: f.properties,
        geometry: f.geometry,
      });
    });
    return out;
  }
  if (level === 'capital') {
    if (!app.capitals) return out;
    app.capitals.features.forEach((f) => {
      out.push({
        code: String(f.properties.st_code),
        name: f.properties.name,
        props: f.properties,
        geometry: f.geometry,
      });
    });
    return out;
  }
  if (level === 'district') {
    if (!app.districtGeo) return out;
    app.districtGeo.features.forEach((f) => {
      out.push({
        code: String(f.properties.dt_code),
        name: f.properties.district,
        props: f.properties,
        geometry: f.geometry,
      });
    });
    return out;
  }
  if (level === 'world') {
    if (!app.world || !app.world.geo) return out;
    app.world.geo.features.forEach((f) => {
      out.push({
        code: String(f.properties.iso3),
        name: f.properties.name,
        props: f.properties,
        geometry: f.geometry,
      });
    });
    return out;
  }
  const key = { river: 'rivers', range: 'ranges', park: 'parks', ramsar: 'ramsar', highway: 'highways' }[level];
  const geo = key ? app[key] : null;
  if (!geo || !geo.features) return out;
  geo.features.forEach((f) => {
    const name = f.properties && (f.properties.name || f.properties.Name);
    if (!name) return;
    out.push({ code: name, name, props: f.properties, geometry: f.geometry });
  });
  return out;
}

export function resolveFeature(level, code) {
  const list = featureList(level);
  const want = norm(code);
  const direct = list.find((f) => norm(f.code) === want || norm(f.name) === want);
  if (direct) return direct;
  const mappedName = fidToName.get(String(code));
  if (mappedName) {
    const wn = norm(mappedName);
    return list.find((f) => norm(f.name) === wn || norm(f.code) === wn) || null;
  }
  return null;
}

export function isLevelReady(level) {
  if (level === 'state') return !!app.statesGeo;
  if (level === 'district') return !!app.districtGeo;
  if (level === 'capital') return !!app.capitals;
  if (level === 'world') return !!(app.world && app.world.geo);
  const src = SOURCE_OF[level];
  if (!src) return false;
  return !!(app[src] && app[src].features && app[src].features.length);
}

/* The acceptance rule: never serve a question whose layer is not loaded. */
export function available(q) {
  if (!q) return false;
  if (!isLevelReady(q.level)) return false;
  /* a multi-feature question is servable only if every feature it names is on the map */
  if (q.type === 'order') {
    const order = q.answer_order || [];
    return order.length > 1 && order.every((c) => !!resolveFeature(q.level, c));
  }
  if (q.type === 'pairs') {
    const pairs = q.pairs || [];
    return pairs.length > 1 && pairs.every((p) => !!resolveFeature(q.level, p.code));
  }
  return !!resolveFeature(q.level, q.answer_code);
}

export function typeFor(q, mode) {
  const forced = MODES[mode] && MODES[mode].type;
  if (forced) return forced;
  return (q && q.type) || 'map-click';
}

/* ------------------------------------------------------------ deck build */
const REGIONS = {
  northeast: ['12', '13', '14', '15', '16', '17', '18'],
  peninsular: ['29', '32', '33', '36', '37', '21', '23', '22', '27', '24', '30'],
  himalayan: ['01', '02', '05', '12', '38', '11', '19', '35'],
  coastal: ['24', '27', '30', '29', '32', '33', '21', '37', '19', '35'],
};

export function regionCodes(region) {
  if (!region || region === 'all') return null;
  if (Array.isArray(region)) return region.map(String);
  if (REGIONS[region]) return REGIONS[region];
  return [String(region)];
}

function inRegion(q, region) {
  const codes = regionCodes(region);
  if (!codes) return true;
  if (q.region && codes.includes(String(q.region))) return true;
  if (q.level === 'state' || q.level === 'capital') return codes.includes(String(q.answer_code));
  if (q.level === 'district' && q.region) return codes.includes(String(q.region));
  return false;
}

export function buildDeck(opts = {}) {
  const levels = opts.levels && opts.levels.length ? opts.levels : ['state'];
  const mode = opts.mode || 'click';
  const rng = seededRandom(opts.seed || daySeed());
  const progress = readProgress();

  let pool = allQuestions().filter(
    (q) =>
      levels.includes(q.level) &&
      available(q) &&
      inRegion(q, opts.region) &&
      (!opts.tags || !opts.tags.length || (q.tags || []).some((t) => opts.tags.includes(t))) &&
      (!opts.exams || !opts.exams.length || !q.exam || (q.exam || []).some((e) => opts.exams.includes(e))) &&
      (!opts.difficulty || opts.difficulty === 'all' || Number(q.difficulty || 1) === Number(opts.difficulty))
  );

  /* A mode that forces a type keeps only the questions that can be asked that
     way — identify and name-it need a highlighted feature, which every level
     here has, so any single-feature question works for them. Ordering and
     pair-counting are the opposite: they are a whole question shape, so their
     modes take those questions and nothing else. */
  const forcedType = MODES[mode] && MODES[mode].type;
  if (forcedType) {
    if (forcedType === 'order' || forcedType === 'pairs') {
      pool = pool.filter((q) => (q.type || '') === forcedType);
    } else {
      pool = pool.filter((q) => {
        const t = q.type || '';
        return t !== 'order' && t !== 'pairs';
      });
    }
    /* ordering lives on one level (capitals) and pair-counting on three, so a
       mode picked before its level would otherwise open an empty round. Fall back
       to every question of that type rather than show nothing. */
    if (!pool.length) {
      pool = allQuestions().filter((q) => (q.type || '') === forcedType && available(q));
    }
  }
  if (opts.ids && opts.ids.length) {
    const want = new Set(opts.ids);
    pool = pool.filter((q) => want.has(q.id));
  }
  pool = shuffle(pool, rng);

  if (mode !== 'timed' && mode !== 'daily') {
    pool.sort((a, b) => {
      const ba = progress[a.id] ? progress[a.id].box : -1;
      const bb = progress[b.id] ? progress[b.id].box : -1;
      if (ba !== bb) return ba - bb;
      const ta = progress[a.id] && progress[a.id].lastSeen ? Date.parse(progress[a.id].lastSeen) : 0;
      const tb = progress[b.id] && progress[b.id].lastSeen ? Date.parse(progress[b.id].lastSeen) : 0;
      return ta - tb;
    });
  }

  const limit = opts.limit || 0;
  return limit > 0 ? pool.slice(0, limit) : pool;
}

/* ------------------------------------------------------------- round state */
export function newRound(opts = {}) {
  const mode = opts.mode || 'click';
  const seed = opts.seed || (mode === 'daily' ? daySeed() : Date.now());
  const limit = opts.limit || (mode === 'daily' ? 10 : mode === 'timed' ? 40 : 10);
  const questions = buildDeck({ ...opts, mode, seed, limit });
  const now = Date.now();
  return {
    id: 'r' + now.toString(36),
    mode,
    seed,
    levels: opts.levels || ['state'],
    region: opts.region || 'all',
    items: questions.map((q) => ({ q, type: typeFor(q, mode) })),
    i: 0,
    answers: [],
    retry: [],
    streak: 0,
    best: 0,
    startedAt: now,
    endsAt: (mode === 'timed' || opts.timed) ? now + ((Number(opts.timedSeconds) || 60) * 1000) : 0,
  };
}

export function currentItem(round) {
  if (!round || round.i >= round.items.length) return null;
  return round.items[round.i];
}

/* Grade one answer. `value` is {code} for a click or a choice, {text} for a
   typed name, {lngLat} for a sketch mark. */
export function grade(q, value, type, toleranceKm = 75) {
  if (!q) return { correct: false, detail: '' };
  const kind = type || q.type || 'map-click';
  if (kind === 'name-it') {
    const text = (value && (value.text || value)) || '';
    if (!norm(text)) return { correct: false, detail: 'No answer.' };
    const target = resolveFeature(q.level, q.answer_code);
    const targetName = target ? target.name : String(q.answer_code);
    const nText = norm(text);
    const aliasText = ALIASES[nText] ? norm(ALIASES[ALIASES[nText]] || ALIASES[nText]) : nText;
    const nTarget = norm(targetName);
    const aliasTarget = ALIASES[nTarget] ? norm(ALIASES[nTarget]) : nTarget;
    const best = closestName(text, featureList(q.level).map((f) => f.name));
    const ok = (best && norm(best) === nTarget) || nText === nTarget || aliasText === nTarget || nText === aliasTarget || aliasText === aliasTarget;
    return { correct: !!ok, detail: ok ? '' : best ? 'Closest was ' + best + '.' : '' };
  }
  if (kind === 'order') {
    const want = (q.answer_order || []).map(norm);
    const got = ((value && value.order) || []).map(norm);
    const ok = got.length === want.length && got.every((c, i) => c === want[i]);
    let detail = '';
    if (!ok) {
      const names = (q.answer_order || [])
        .map((c) => (resolveFeature(q.level, c) || {}).name || c)
        .join(' → ');
      detail = 'Right order: ' + names + '.';
    }
    return { correct: ok, detail };
  }
  if (kind === 'pairs') {
    const want = Number(q.answer_count);
    const got = Number(value && value.count);
    const ok = got === want;
    const flags = q.pairs || [];
    const right = flags.filter((p) => p.ok).map((p) => p.label);
    return {
      correct: ok,
      detail: ok ? '' : right.length ? 'Right: ' + right.join('; ') + '.' : 'None of them matched.',
    };
  }
  if (kind === 'blank-outline') {
    const target = resolveFeature(q.level, q.answer_code);
    if (!target || !value || !value.lngLat) return { correct: false, detail: '' };
    const km = distanceToGeometry(value.lngLat, target.geometry);
    return {
      correct: km <= toleranceKm,
      km,
      detail: Math.round(km) + ' km from ' + target.name + '.',
    };
  }
  /* map-click, identify, and label-map answer with a code or resolved feature name */
  const code = value && (value.code !== undefined ? value.code : value);
  const target = resolveFeature(q.level, q.answer_code);
  const nCode = norm(code);
  const ok =
    nCode === norm(q.answer_code) ||
    (target && (nCode === norm(target.code) || nCode === norm(target.name)));
  return { correct: !!ok, detail: '' };
}

export function answerQuestion(round, value, ms = 0, toleranceKm = 75) {
  const item = currentItem(round);
  if (!item) return null;
  const res = grade(item.q, value, item.type, toleranceKm);
  round.answers.push({
    id: item.q.id,
    level: item.q.level,
    type: item.type,
    correct: res.correct,
    value: value && (value.code !== undefined ? value.code : value.text || value.lngLat || value),
    ms: Math.max(0, Math.round(ms)),
    at: Date.now(),
    detail: res.detail,
  });
  if (res.correct) {
    round.streak += 1;
    round.best = Math.max(round.best, round.streak);
  } else {
    round.streak = 0;
    round.retry.push(item);
  }
  /* sketch items are generated on the fly and have no place in the question
     bank, so they never touch the progress store */
  if (!item.q.ephemeral) { recordAnswer(item.q.id, res.correct); touchStreak(); }
  round.i += 1;
  return { ...res, item };
}

/* Weakest first: wrong answers, then the slowest right ones. */
export function roundSummary(round) {
  if (!round) return { total: 0, correct: 0, accuracy: 0, avgMs: 0, best: 0, upsc: 0, review: [] };
  const answers = round.answers.slice();
  const correct = answers.filter((a) => a.correct).length;
  const avgMs = answers.length ? Math.round(answers.reduce((s, a) => s + a.ms, 0) / answers.length) : 0;
  const review = answers
    .slice()
    .sort((a, b) => {
      if (a.correct !== b.correct) return a.correct ? 1 : -1;
      return b.ms - a.ms;
    })
    .map((a) => ({ ...a, q: questionById(a.id) }));
  return {
    total: answers.length,
    correct,
    accuracy: answers.length ? Math.round((correct / answers.length) * 100) : 0,
    avgMs,
    best: round.best,
    upsc: upscScore(answers),
    review,
  };
}

/* ------------------------------------------------------------- fuzzy names */
export function levenshtein(a, b) {
  const s = String(a);
  const t = String(b);
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;
  let prev = Array.from({ length: t.length + 1 }, (_, i) => i);
  for (let i = 1; i <= s.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= t.length; j += 1) {
      row[j] = Math.min(
        prev[j] + 1,
        row[j - 1] + 1,
        prev[j - 1] + (s[i - 1] === t[j - 1] ? 0 : 1)
      );
    }
    prev = row;
  }
  return prev[t.length];
}

/* The name the typed text most likely means, or null when nothing is close. */
export function closestName(text, names) {
  const rawQ = norm(text);
  if (!rawQ || !names || !names.length) return null;
  const q = ALIASES[rawQ] ? norm(ALIASES[rawQ]) : rawQ;
  let best = null;
  let bestScore = Infinity;
  names.forEach((name) => {
    const n = norm(name);
    if (!n) return;
    let score;
    if (n === q) score = 0;
    else if (n.startsWith(q) || q.startsWith(n)) score = 0.5;
    else if (n.includes(q)) score = 1;
    else score = levenshtein(q, n);
    /* a short query against a long name is not a match just because the
       distance is small relative to the name */
    const allowed = Math.max(2, Math.round(q.length * 0.34));
    if (score > allowed) return;
    if (score < bestScore) {
      bestScore = score;
      best = name;
    }
  });
  return best;
}

/* Suggestions for the type-ahead box. */
export function suggestions(text, level, limit = 6) {
  const q = norm(text);
  if (!q) return [];
  return featureList(level)
    .filter((f) => norm(f.name).includes(q))
    .slice(0, limit)
    .map((f) => f.name);
}

/* Four options for an identify question: the answer plus three neighbours
   from the same level. */
export function optionsFor(q, rng = Math.random) {
  const list = featureList(q.level);
  const target = resolveFeature(q.level, q.answer_code);
  if (!target) return [];
  const others = shuffle(list.filter((f) => norm(f.code) !== norm(q.answer_code)), rng).slice(0, 3);
  return shuffle([target, ...others], rng).map((f) => ({ code: f.code, name: f.name }));
}

/* The shape of one question, for the docs and for Phase 2's validator. */
export const QUESTION_FIELDS = {
  required: ['id', 'type', 'question', 'answer_code', 'level', 'explain', 'tags', 'source'],
  optional: ['pyq', 'exam', 'region', 'difficulty'],
};

/* Keep the feature flags the roadmap asked for so a half-finished phase can be
   merged dark. */
app.features = Object.assign({ quiz: true, study: true, news: true }, app.features || {});
