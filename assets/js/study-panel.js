/* study-panel.js — the right-hand drawer. Every dossier has three tabs:
   Overview & Top States, State-Wise Data and Exam Notes. A state, a district,
   a heritage site and a country each open the same drawer. */

import { app, fmt, valueOf, labelOf, ranking, effectiveMap } from './state.js';
import { wikiUrl, googleUrl, gmapsUrl } from './feature-card.js';

const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

const panel = () => document.getElementById('study');
const body = () => document.getElementById('study-body');

export function close() {
  panel().hidden = true;
  if (app.hooks.crumbs) app.hooks.crumbs('india');
  /* the map gives back the width the notes column was covering */
  if (app.hooks.studyLayout) app.hooks.studyLayout();
}

function open() {
  panel().hidden = false;
  if (app.hooks.studyLayout) app.hooks.studyLayout();
}

/* --------------------------------------------------------------- tab shell */
const TABS = [
  { key: 'overview', label: 'Overview & Top States' },
  { key: 'data', label: 'State-Wise Data' },
  { key: 'notes', label: 'Exam Notes' },
];

/* ------------------------------------------------- state-PSC deep-dive packs */
/* Five packs already sit on disk in data/notes/state-psc/. Nothing loaded them, so
   the deepest study content in the repository was invisible. They are fetched the
   first time a state is opened, keyed by st_code (never by name), and cached for
   the session — opening Odisha twice costs one request. */
const PSC_PACKS = {
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '21': 'Odisha',
  '27': 'Maharashtra',
};
const pscCache = new Map();

const EXAM_NAMES = {
  upsc: 'UPSC CSE',
  opsc: 'OPSC',
  uppsc: 'UPPSC',
  bpsc: 'BPSC',
  rpsc: 'RPSC',
  mpsc: 'MPSC',
};

function pscUrl(code) {
  return './data/notes/state-psc/' + code + '.json';
}

async function loadPscPack(code) {
  if (pscCache.has(code)) return pscCache.get(code);
  const res = await fetch(pscUrl(code));
  if (!res.ok) throw new Error(pscUrl(code) + ' → HTTP ' + res.status);
  const pack = await res.json();
  pscCache.set(code, pack);
  return pack;
}

/* the pack renders as sections of study pointers, the exams it is written for, and
   the sources every claim is attributed to. No number here is invented: the pack
   carries its own attribution and it is printed, not summarised. */
function pscBody(pack) {
  const exams = (pack.exam || [])
    .map((e) => '<span class="chip plain">' + esc(EXAM_NAMES[e] || e.toUpperCase()) + '</span>')
    .join('');
  const sections = (pack.sections || [])
    .map(
      (s) => `
      <div class="field">
        <h4>${esc(s.title)}</h4>
        <ul class="notes">${(s.items || []).map((i) => '<li>' + esc(i) + '</li>').join('')}</ul>
      </div>`
    )
    .join('');
  const sources = (pack.sources || [])
    .map((s) => '<li>' + esc(s) + '</li>')
    .join('');
  return `
    <p class="tab-note">State-PSC deep-dive pack for ${esc(pack.name || 'this state')} — ${
      (pack.sections || []).length
    } sections, written for the state commission and the UPSC prelims overlap.</p>
    <div class="field">
      <h4>Written for</h4>
      <div class="chips">${exams || '<span class="chip plain">State PSC</span>'}</div>
    </div>
    ${sections}
    <div class="field">
      <h4>Sources</h4>
      <ul class="notes">${sources || '<li>No source list in this pack.</li>'}</ul>
    </div>
    <p class="foot-note">Pack: <code>data/notes/state-psc/${esc(pack.st_code || '')}.json</code>.
    Every factual line above is attributed in the pack's own source list.</p>`;
}

/* Fill the State PSC tab once its pack arrives. The tab is shown immediately, so a
   slow connection never hides the button that leads to it. The host element is passed
   in: if the drawer has been re-rendered for another state by then, this write lands
   on a detached node and is thrown away instead of overwriting the new state's tab. */
async function fillPscTab(code, host) {
  if (!host) return;
  try {
    const pack = await loadPscPack(code);
    if (!host.isConnected) return;
    host.innerHTML = pscBody(pack);
  } catch (err) {
    console.error('state-psc', code, err);
    if (!host.isConnected) return;
    host.innerHTML =
      '<p class="tab-note">The State-PSC pack for this state could not be loaded. ' +
      'It lives in <code>data/notes/state-psc/' +
      esc(code) +
      '.json</code>.</p>';
  }
}

/* The call to action for the drill engine. It used to dispatch a custom event
   that nothing listened for, so the button did nothing; it now asks the shell
   for a drill on this state through the same hook every other mode switch
   uses (assets/js/app.js → practice.js startForState). */
function quizCta(code, name) {
  return `
    <div class="study-actions" style="margin:0 0 10px">
      <button id="quiz-this-state" class="primary" data-quiz="${esc(code)}">
        <svg class="ico" aria-hidden="true"><use href="#i-check"/></svg>Quiz this State
      </button>
    </div>`;
}

function wireQuiz(code, name) {
  const btn = document.getElementById('quiz-this-state');
  if (!btn) return;
  btn.addEventListener('click', () => {
    if (app.hooks.quizState) {
      app.hooks.quizState(String(code));
      return;
    }
    /* a shell without the practice hook: say so rather than look broken */
    const el = document.getElementById('status');
    if (el) {
      el.textContent = 'Practice is not available in this build, so there is no drill to start.';
      el.hidden = false;
      setTimeout(() => {
        el.hidden = true;
      }, 4200);
    }
  });
}

/* ------------------------------------------------------------- border states */
/* data/meta/borders.json already carries the shared length of every state pair,
   computed from this atlas's own boundary file. It was used only by the Border
   Inspector, so the one fact a state dossier most needs — who it touches, and
   for how long — was three clicks away. */
function borderCard(code) {
  const rec = (app.borders && app.borders.states && app.borders.states[code]) || null;
  if (!rec) return '';
  const inner = (rec.neighbours || []).map(
    (n) =>
      '<button class="chip plain" data-goto="' + esc(n.name) + '">' + esc(n.name) +
      '<span class="count">' + Math.round(n.km).toLocaleString('en-IN') + ' km</span></button>'
  );
  const countries = (rec.countries || []).map(
    (c) =>
      '<span class="chip plain">' + esc(c.name) +
      '<span class="count">' + Math.round(c.km).toLocaleString('en-IN') + ' km</span></span>'
  );
  if (!inner.length && !countries.length) {
    return studyCard({
      title: 'Border states',
      icon: 'i-lines',
      tag: 'GS I — Geography',
      body: '<p>No shared land border of 1 km or more with another state or country.</p>',
    });
  }
  return studyCard({
    title: 'Border states',
    icon: 'i-lines',
    tag: 'GS I — Geography',
    body:
      (inner.length
        ? '<p class="layer-note">Shares a border with ' + inner.length +
          (inner.length === 1 ? ' state or UT' : ' states and UTs') + '.</p>' +
          '<div class="chips">' + inner.join('') + '</div>'
        : '<p class="layer-note">No land border with another state or UT.</p>') +
      (countries.length
        ? '<p class="layer-note">International border</p><div class="chips">' + countries.join('') + '</div>'
        : '') +
      '<p class="foot-note">Lengths are the mapped border in this atlas, not Survey of India figures.</p>',
  });
}

/* the constituent districts as an inspectable grid, with the count in the title */
function districtGrid(name, chips) {
  if (!chips.length) {
    return studyCard({
      title: 'Constituent districts',
      icon: 'i-map',
      body: '<p class="tab-note">No district file is listed for this state, so the grid cannot be drawn. ' +
        'District boundaries live in <code>data/districts/</code>, one file per state.</p>',
    });
  }
  return studyCard({
    title: 'Constituent districts (' + chips.length + ') · click to inspect',
    icon: 'i-map',
    open: false,
    body:
      '<div class="district-grid">' +
      chips.map((d) => '<button data-district="' + esc(d) + '">' + esc(d) + '</button>').join('') +
      '</div>' +
      '<p class="foot-note">Clicking a district zooms to it and opens its dossier; hovering one on the map ' +
      'names it in the card at the bottom right.</p>',
  });
}

function shell(tabs, active, contents) {
  return (
    '<div class="study-tabs" role="tablist">' +
    tabs
      .map(
        (t) =>
          `<button role="tab" data-tab="${t.key}" class="${t.key === active ? 'is-active' : ''}" aria-selected="${
            t.key === active ? 'true' : 'false'
          }">${t.label}</button>`
      )
      .join('') +
    '</div>' +
    tabs
      .map(
        (t) =>
          `<div class="study-tab" data-tab-body="${t.key}" ${t.key === active ? '' : 'hidden'}>${
            contents[t.key] || ''
          }</div>`
      )
      .join('')
  );
}

function wireTabs() {
  const root = body();
  root.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.tab;
      app.studyTab = key;
      root.querySelectorAll('[data-tab]').forEach((b) => {
        const on = b.dataset.tab === key;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', String(on));
      });
      root.querySelectorAll('[data-tab-body]').forEach((el) => {
        el.hidden = el.dataset.tabBody !== key;
      });
    });
  });
}

/* ------------------------------------------------------------ study cards */
/* A dossier is a revision interface, not a wall of notes. Each section is its
   own collapsible card with a heading, an optional exam tag, and — where the
   question bank has a matching topic — its own drill. */
function studyCard(opts) {
  const { title, icon, tag, body, open, topic } = opts;
  if (!body) return '';
  const practice = topic
    ? '<button class="linkish" data-practise="' + esc(topic) + '">Practise this topic</button>'
    : '';
  return (
    '<details class="study-card"' + (open ? ' open' : '') + '>' +
    '<summary>' +
    (icon ? '<svg class="ico" aria-hidden="true"><use href="#' + icon + '"/></svg>' : '') +
    esc(title) +
    (tag ? '<span class="exam-tag">' + esc(tag) + '</span>' : '') +
    '</summary>' +
    '<div class="study-card-body">' + body + (practice ? '<p class="foot-note">' + practice + '</p>' : '') + '</div>' +
    '</details>'
  );
}

/* wire the in-card drill buttons once per render */
function wirePractise() {
  body().querySelectorAll('[data-practise]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (app.hooks.setMode) app.hooks.setMode('practice', { topic: btn.dataset.practise });
    });
  });
}

/* --------------------------------------------------------- shared fragments */
/* Every dossier ends with the same three ways out. A state or a district is a
   name a reader can look up, and the atlas should not make them copy it into
   another tab by hand. */
function readMore(query, what) {
  return `
    <div class="study-actions read-more">
      <a class="chip primary" href="${wikiUrl(query)}" target="_blank" rel="noopener noreferrer">
        <svg class="ico" aria-hidden="true"><use href="#i-share"/></svg>Wikipedia
      </a>
      <a class="chip" href="${googleUrl(query)}" target="_blank" rel="noopener noreferrer">
        Google search
      </a>
      <a class="chip" href="${gmapsUrl(query)}" target="_blank" rel="noopener noreferrer">
        Open in Google Maps
      </a>
    </div>
    <p class="foot-note">Opens ${esc(what)} in a new tab: the Wikipedia lookup goes straight to the article when the title matches, and to Wikipedia\u2019s own search results when it does not.</p>`;
}

function activeMapCard(stCode) {
  const m = app.activeMap;
  if (!m || m.kind === 'sites') return '';
  const v = labelOf(stCode);
  const unit = m.unit ? ' ' + esc(m.unit) : '';
  return `
    <div class="field">
      <h4>${esc(m.title)}</h4>
      <p class="big-value">${esc(v)}${unit}</p>
      <p class="foot-note">${esc([m.year, m.source, m.coverage].filter(Boolean).join(' · '))}</p>
    </div>`;
}

function rankingList(limit = 5) {
  const rows = ranking();
  if (!rows.length) return '';
  const m = effectiveMap();
  const unit = m && m.unit ? ' ' + esc(m.unit) : '';
  const top = rows.slice(0, limit);
  const bottom = rows.slice(-limit).reverse();
  const line = (r, i) => `
    <li><span class="rank">${i + 1}</span>
      <button data-goto="${esc(r.name)}">${esc(r.name)}</button>
      <span class="rank-value">${esc(labelOf(r.code))}${unit}</span></li>`;
  return `
    <div class="field">
      <h4>Top ${top.length} — ${esc(m.title)}</h4>
      <ol class="rank-list">${top.map(line).join('')}</ol>
      <h4>Lowest ${bottom.length}</h4>
      <ol class="rank-list low">${bottom.map(line).join('')}</ol>
    </div>`;
}

function dataTable(stCode) {
  const rows = ranking();
  const m = effectiveMap();
  const unit = m && m.unit ? ' ' + esc(m.unit) : '';
  const title = m.title;

  if (!app.activeMap) {
    /* no thematic map painted: fall back to what the boundary file gives us */
    const fallback = app.index
      .map((e) => {
        const ind = app.indicators[e.st_code] || {};
        return `<tr class="${e.st_code === stCode ? 'is-current' : ''}">
          <td><button data-goto="${esc(e.name)}">${esc(e.name)}</button></td>
          <td class="num">${fmt(ind.area_km2)}</td>
          <td class="num">${fmt(ind.districts)}</td></tr>`;
      })
      .join('');
    return `
      <p class="tab-note">No thematic map is painted. Showing the two series every state always has — mapped area and district count.</p>
      <table class="data-table">
        <thead><tr><th>State / UT</th><th class="num">Area km²</th><th class="num">Districts</th></tr></thead>
        <tbody>${fallback}</tbody>
      </table>`;
  }

  return `
    <p class="tab-note">${esc(title)}${unit ? ' (' + unit.trim() + ')' : ''} — ${esc(
    [m && m.year, m && m.source].filter(Boolean).join(' · ')
  )}. ${esc((m && m.coverage) || '')}</p>
    <table class="data-table">
      <thead><tr><th>#</th><th>State / UT</th><th class="num">Value</th></tr></thead>
      <tbody>
        ${rows
          .map(
            (r, i) => `<tr class="${r.code === stCode ? 'is-current' : ''}">
              <td class="num muted">${i + 1}</td>
              <td><button data-goto="${esc(r.name)}">${esc(r.name)}</button></td>
              <td class="num">${esc(labelOf(r.code))}</td></tr>`
          )
          .join('')}
      </tbody>
    </table>`;
}

function examNotesBlock(note) {
  const bits = [];
  if (note.exam_notes && note.exam_notes.length) {
    bits.push(
      `<div class="field"><h4>Exam notes</h4><ul class="notes">${note.exam_notes
        .map((n) => '<li>' + esc(n) + '</li>')
        .join('')}</ul></div>`
    );
  }
  return bits.join('') || '<p class="tab-note">No exam notes for this state yet.</p>';
}

function wireGoto() {
  body().querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (app.hooks.selectState) app.hooks.selectState(btn.dataset.goto);
    });
  });
}

/* ------------------------------------------------------------ a state / UT */
export function openState(props) {
  const code = String(props.st_code || '');
  const name = props.st_nm || 'Unnamed';
  const note = app.notes[code] || {};
  const ind = app.indicators[code] || {};
  const entry = app.index.find((e) => e.name === name) || {};

  document.getElementById('study-eyebrow').textContent = 'State / Union Territory';
  document.getElementById('study-title').innerHTML =
    esc(name) + (code ? '<span class="code">' + esc(code) + '</span>' : '');

  const districts = (app.districtGeo && app.districtGeo.features) || [];
  const chips = districts
    .map((f) => f.properties.district)
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));

  const overview = `
    ${quizCta(code, name)}
    <div class="stats">
      <div class="stat"><dt>Capital</dt><dd>${esc(note.capital || '—')}</dd></div>
      <div class="stat"><dt>Districts</dt><dd>${fmt(ind.districts ?? entry.districts ?? districts.length)}</dd></div>
      <div class="stat"><dt>Mapped area</dt><dd>${ind.area_km2 ? fmt(ind.area_km2) + ' km²' : '—'}</dd></div>
      <div class="stat"><dt>State code</dt><dd>${esc(code || '—')}</dd></div>
    </div>

    <div class="study-actions">
      <button id="locate-state" class="primary">
        <svg class="ico" aria-hidden="true"><use href="#i-locate"/></svg>Locate on map
      </button>
      <button id="show-layers">
        <svg class="ico" aria-hidden="true"><use href="#i-layers"/></svg>Show related layers
      </button>
      <button id="copy-link">
        <svg class="ico" aria-hidden="true"><use href="#i-share"/></svg>Copy link
      </button>
    </div>

    ${activeMapCard(code)}

    ${studyCard({
      title: 'Physical setting',
      icon: 'i-mountain',
      tag: 'GS I — Geography',
      topic: 'physiography',
      open: true,
      body: note.zone
        ? `<p>${esc(note.zone)}</p>`
        : '<p>No physiographic note for this state yet.</p>',
    })}

    ${studyCard({
      title: 'Drainage',
      icon: 'i-lines',
      tag: 'GS I — Geography',
      topic: 'drainage',
      body: note.drainage
        ? `<p>${esc(note.drainage)}</p>`
        : '<p>No drainage note for this state yet.</p>',
    })}

    ${studyCard({
      title: 'Environment & vegetation',
      icon: 'i-shapes',
      tag: 'GS III — Environment',
      topic: 'ecology',
      body: note.forest
        ? `<p>${esc(note.forest)}</p>`
        : '<p>No forest note for this state yet.</p>',
    })}

    ${studyCard({
      title: 'History & heritage',
      icon: 'i-landmark',
      tag: 'GS I — Culture',
      body: (note.heritage_sites && note.heritage_sites.length)
        ? `<div class="chips">${note.heritage_sites
            .map((h) => '<span class="chip plain">' + esc(h) + '</span>')
            .join('')}</div>`
        : '',
    })}

    ${borderCard(code)}

    ${studyCard({
      title: 'Historical significance',
      icon: 'i-landmark',
      tag: 'GS I — History',
      body: note.history
        ? `<p>${esc(note.history)}</p>`
        : '<p class="tab-note">No historical note for this state yet. Notes live in <code>data/notes/states-notes.json</code>.</p>',
    })}

    ${rankingList(5)}

    ${districtGrid(name, chips)}

    ${readMore(name + ' state', name)}

    <div class="study-actions">
      <button id="back-india">Back to India</button>
    </div>
    <p class="foot-note">Area is computed from the boundary file, so it differs slightly from Census figures.
    Notes: NCERT, MoEFCC, UNESCO. Exam tags mark where the fact sits in the syllabus, not a claim of importance.</p>
  `;

  /* the State PSC tab only exists for the five states that have a pack on disk */
  const hasPsc = Object.prototype.hasOwnProperty.call(PSC_PACKS, code);
  const tabs = hasPsc ? [...TABS, { key: 'psc', label: 'State PSC' }] : TABS;
  const active = tabs.some((t) => t.key === app.studyTab) ? app.studyTab : 'overview';

  body().innerHTML = shell(tabs, active, {
    overview,
    data: dataTable(code),
    notes: examNotesBlock(note),
    psc: '<div data-psc-body><p class="tab-note">Loading the state PSC pack…</p></div>',
  });

  wireTabs();
  wireGoto();
  wirePractise();
  wireQuiz(code, name);
  if (hasPsc) fillPscTab(code, body().querySelector('[data-psc-body]'));

  body().querySelectorAll('[data-district]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const d = btn.dataset.district;
      if (app.hooks.focusDistrict) app.hooks.focusDistrict(d);
      if (app.hooks.crumbs) app.hooks.crumbs('district', { state: name, district: d });
    });
  });

  const back = document.getElementById('back-india');
  if (back) back.addEventListener('click', () => { if (app.hooks.resetView) app.hooks.resetView(); });

  const locate = document.getElementById('locate-state');
  if (locate) {
    locate.addEventListener('click', () => {
      if (app.hooks.selectState) app.hooks.selectState(name, { fit: true });
    });
  }

  /* "show related layers" is not "turn everything on": it is the three that
     explain this dossier — rivers and ranges for physiography, parks for the
     environment note */
  const rel = document.getElementById('show-layers');
  if (rel) {
    rel.addEventListener('click', () => {
      if (app.hooks.showLayers) app.hooks.showLayers(['rivers', 'ranges', 'parks']);
    });
  }

  const copy = document.getElementById('copy-link');
  if (copy) {
    copy.addEventListener('click', async () => {
      const url = app.hooks.link ? app.hooks.link() : location.href;
      try {
        await navigator.clipboard.writeText(url);
        copy.textContent = 'Copied';
      } catch {
        copy.textContent = url;
      }
      setTimeout(() => (copy.textContent = 'Copy link'), 1600);
    });
  }

  open();
}

/* ---------------------------------------------------------------- district */
export function openDistrict(props) {
  const name = props.district || 'District';
  const state = props.st_nm || app.districtState || '';
  /* PHASE-2: district notes are keyed by dt_code, like every other record. A district
     with no notes shows a short, honest empty state instead of a broken-looking panel. */
  const rec = (app.districtNotes || {})[String(props.dt_code || '')] || null;
  const notes = (rec && rec.notes) || [];

  document.getElementById('study-eyebrow').textContent = 'District · ' + esc(state);
  document.getElementById('study-title').innerHTML = esc(name);

  body().innerHTML = `
    <div class="stats">
      <div class="stat"><dt>State / UT</dt><dd>${esc(state)}</dd></div>
      <div class="stat"><dt>District code</dt><dd>${esc(props.dt_code || '—')}</dd></div>
    </div>
    ${
      notes.length
        ? `<div class="field"><h4>Study notes</h4><ul class="notes">${notes
            .map((n) => '<li>' + esc(n) + '</li>')
            .join('')}</ul></div>
           ${rec.source ? `<p class="foot-note">Sources: ${esc(rec.source)}</p>` : ''}`
        : `<div class="field"><h4>Study notes</h4>
             <p>No notes for this district yet — the atlas carries them for the districts that
             host a state capital, a Ramsar site, a mapped park, a UNESCO site, a major dam or a
             GI-tagged product. Notes live in <code>data/notes/districts-notes.json</code>, keyed
             by <code>dt_code</code>.</p></div>`
    }
    ${readMore(name + ' district ' + (state || ''), name)}

    <div class="study-actions">
      <button id="back-state">Back to ${esc(state)}</button>
    </div>
  `;
  const back = document.getElementById('back-state');
  if (back) {
    back.addEventListener('click', () => {
      if (app.hooks.selectState) app.hooks.selectState(state, { fit: false });
      if (app.hooks.crumbs) app.hooks.crumbs('state', { state });
    });
  }
  open();
}

/* --------------------------------------------------------- district hover card */
/* A small card at the bottom right of the map, so a reader hovering a district
   can see its name, its state and its code without leaving the pointer where it
   is. It is built here because this module already owns the district notes. */
export function showDistrictHover(props) {
  const card = document.getElementById('district-hover');
  if (!card) return;
  if (!props || !props.district) {
    card.hidden = true;
    return;
  }
  const rec = (app.districtNotes || {})[String(props.dt_code || '')] || null;
  const first = rec && rec.notes && rec.notes.length ? rec.notes[0] : '';
  card.innerHTML =
    '<span class="dh-name">' + esc(props.district) + '</span>' +
    '<span class="dh-state">' + esc(props.st_nm || app.districtState || '') +
    (props.dt_code ? ' · code ' + esc(props.dt_code) : '') + '</span>' +
    (first ? '<span class="dh-note">' + esc(first) + '</span>' : '');
  card.hidden = false;
}

/* ------------------------------------------------------------ a heritage pin */
export function openSite(site) {
  const name = site.name || 'Site';
  document.getElementById('study-eyebrow').textContent = site.title ? esc(site.title) : 'Heritage site';
  document.getElementById('study-title').innerHTML = esc(name);

  const inside = site.in_india !== false;
  body().innerHTML = `
    <div class="stats">
      <div class="stat"><dt>Location</dt><dd>${esc(site.state || '—')}</dd></div>
      <div class="stat"><dt>Coordinates</dt><dd class="mono">${esc(
        typeof site.lat === 'number' ? site.lat.toFixed(3) + '°N, ' + site.lon.toFixed(3) + '°E' : '—'
      )}</dd></div>
    </div>
    ${site.era ? `<div class="field"><h4>Period</h4><p>${esc(site.era)}</p></div>` : ''}
    ${site.note ? `<div class="field"><h4>Why it matters</h4><p>${esc(site.note)}</p></div>` : ''}
    ${
      inside
        ? ''
        : '<p class="tab-note">This site lies outside present-day India, so it is drawn in grey on the map.</p>'
    }
    ${readMore(name, name)}

    <div class="study-actions">
      <button id="copy-link">Copy link</button>
    </div>
    <p class="foot-note">Coordinates come from the published site record; they mark the site, not its boundary.</p>
  `;
  const copy = document.getElementById('copy-link');
  if (copy) {
    copy.addEventListener('click', async () => {
      const url = app.hooks.link ? app.hooks.link() : location.href;
      try {
        await navigator.clipboard.writeText(url);
        copy.textContent = 'Copied';
      } catch {
        copy.textContent = url;
      }
      setTimeout(() => (copy.textContent = 'Copy link'), 1600);
    });
  }
  open();
}

/* ------------------------------------------------------------ World mode */
/* A country dossier: the same drawer, fed from data/world/countries.geojson
   and the bloc membership in data/world/blocs.json. */
export function openCountry(props) {
  const p = props || {};
  const iso = String(p.iso3 || '');
  document.getElementById('study-eyebrow').textContent = 'Country · ' + (p.continent || 'World');
  document.getElementById('study-title').innerHTML =
    esc(p.name || 'Country') + (iso ? '<span class="code">' + esc(iso) + '</span>' : '');

  const perPerson = p.gdp_md && p.pop ? (p.gdp_md * 1e6) / p.pop : null;
  const money = (v) => (typeof v === 'number' ? 'US$ ' + fmt(Math.round(v)) : '—');

  const blocs = (app.world.blocs || [])
    .filter((b) => b.members.includes(iso) || (b.partners || []).includes(iso))
    .map((b) =>
      '<span class="chip plain">' + esc(b.name) +
      (b.partners && b.partners.includes(iso) ? ' · partner' : '') + '</span>'
    );

  body().innerHTML = `
    <div class="stats">
      <div class="stat"><dt>Population</dt><dd>${p.pop ? fmt(p.pop) : '—'}</dd></div>
      <div class="stat"><dt>GDP, nominal</dt><dd>${typeof p.gdp_md === 'number' ? 'US$ ' + (p.gdp_md / 1000).toFixed(p.gdp_md >= 100000 ? 0 : 1) + ' bn' : '—'}</dd></div>
      <div class="stat"><dt>GDP per person</dt><dd>${money(perPerson)}</dd></div>
      <div class="stat"><dt>Income group</dt><dd>${esc(p.income || '—')}</dd></div>
    </div>

    <div class="field">
      <h4>Where it sits</h4>
      <p>${esc(p.subregion || '—')}${p.region ? ' · ' + esc(p.region) : ''}${p.sovereign && p.sovereign !== p.name ? ' · part of ' + esc(p.sovereign) : ''}</p>
    </div>

    <div class="field">
      <h4>Groupings</h4>
      <div class="chips">${blocs.length ? blocs.join('') : '<span class="chip plain">Not in any bloc this atlas tracks</span>'}</div>
    </div>

    <div class="field">
      <h4>Study angle</h4>
      <p>Click another country to compare, or shade the map by population, GDP or income
      group in the World panel. Blocs overlap — a country can sit in BRICS+, the G20 and
      the SCO at once.</p>
    </div>

    ${readMore(p.name || 'country', p.name || '')}

    <div class="study-actions">
      <button id="back-world">Back to the world</button>
      <button id="copy-link">Copy link</button>
    </div>
    <p class="foot-note">Population and GDP are Natural Earth estimates${p.pop_year ? ' (' + esc(p.pop_year) + ')' : ''}, not current official figures. Bloc membership follows each group's published list, December 2026.</p>
  `;

  const back = document.getElementById('back-world');
  if (back) {
    back.addEventListener('click', () => { if (app.hooks.worldReset) app.hooks.worldReset(); });
  }
  const copy = document.getElementById('copy-link');
  if (copy) {
    copy.addEventListener('click', async () => {
      const url = app.hooks.link ? app.hooks.link() : location.href;
      try {
        await navigator.clipboard.writeText(url);
        copy.textContent = 'Copied';
      } catch {
        copy.textContent = url;
      }
      setTimeout(() => (copy.textContent = 'Copy link'), 1600);
    });
  }
  open();
}
