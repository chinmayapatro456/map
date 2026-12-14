/* ==========================================================================
   a11y.js — Phase 7: the accessibility layer.

   Five things, all of them about making the atlas usable without a mouse, a
   good screen, or colour vision:

     1. Skip link, live region and focus management — every panel that opens
        says so, and every panel can be left with Escape.
     2. Keyboard map navigation — arrow keys walk from state to state, Enter
        opens the notes. The map is a tab stop, not a dead rectangle.
     3. Table view — the whole atlas as a table of 36 rows, for a screen reader
        or for anyone who would rather read than point.
     4. Collapsible layer groups, so the panel is not a wall of 20 checkboxes on
        a phone.
     5. Tap equivalents for hover-only popups, and a colour-blind-safe ramp.

   Nothing here is required for the map to draw: if this module fails to load,
   the atlas still works exactly as it did before Phase 7.
   ========================================================================== */

import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';
import { app, fmt } from './state.js';
import { PALETTE } from './config.js';
import * as layers from './layers.js';
import { t, stateName, currentLang } from './i18n.js';

/* ------------------------------------------------------------------ live */
let liveEl = null;

export function announce(message) {
  if (!liveEl) liveEl = document.getElementById('a11y-live');
  if (!liveEl) return;
  /* the same sentence twice in a row is not re-announced by most readers, so
     clear first and set on the next frame */
  liveEl.textContent = '';
  requestAnimationFrame(() => { liveEl.textContent = message; });
}

/* --------------------------------------------------------------- helpers */
const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

/* Centroid of a state, cached — used for arrow-key navigation and for the
   table view's ordering. */
const centroids = new Map();

function centroidOf(feature) {
  const code = String(feature.properties.st_code);
  if (centroids.has(code)) return centroids.get(code);
  const geom = feature.geometry;
  const rings = geom.type === 'Polygon' ? geom.coordinates : geom.coordinates.flat();
  const ring = rings[0] || [];
  let x = 0; let y = 0;
  ring.forEach((c) => { x += c[0]; y += c[1]; });
  const out = ring.length ? [x / ring.length, y / ring.length] : [82, 22];
  centroids.set(code, out);
  return out;
}

function states() {
  return (app.statesGeo && app.statesGeo.features) || [];
}

/* ------------------------------------------------------ 1. skip + focus */

function wireSkipLink() {
  const link = document.querySelector('.skip-link');
  if (!link) return;
  link.addEventListener('click', (e) => {
    e.preventDefault();
    const map = document.getElementById('map');
    if (map) {
      map.focus();
      announce(t('skip.map'));
    }
  });
}

/* Escape closes whatever is open, innermost first. app.js already handles the
   guide and the study panel; this adds the table view. */
function wireEscape() {
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const table = document.getElementById('a11y-table');
    if (table && !table.hidden) {
      closeTable();
      e.stopPropagation();
    }
  }, true);
}

/* ------------------------------------------- 2. keyboard map navigation */

const ARROWS = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

let currentCode = null;

function nearestInDirection(from, dir) {
  if (!from || !states().length) return null;
  const [fx, fy] = from;
  let best = null;
  let bestScore = Infinity;

  states().forEach((f) => {
    const c = centroidOf(f);
    const dx = c[0] - fx;
    const dy = c[1] - fy;
    /* how far along the requested direction, and how far off it */
    const along = dx * dir[0] + dy * dir[1];
    if (along <= 0.05) return;
    const across = Math.abs(dx * dir[1] - dy * dir[0]);
    /* prefer straight ahead: penalise sideways drift heavily */
    const score = along + across * 2.2;
    if (score < bestScore) {
      bestScore = score;
      best = f;
    }
  });
  return best;
}

function selectByKeyboard(feature) {
  if (!feature) return;
  const props = feature.properties;
  currentCode = String(props.st_code);
  if (app.hooks.selectState) app.hooks.selectState(props.st_nm, { fit: false });
  const note = app.notes[currentCode] || {};
  const name = stateName(currentCode, currentLang(), props.st_nm);
  announce(
    name + ' — ' + t('study.capital') + ' ' + (note.capital || '—') +
    ', ' + t('study.districts') + ' ' + (app.indicators[currentCode]?.districts ?? '—')
  );
  const map = app.map;
  if (map) {
    const c = centroidOf(feature);
    map.easeTo({ center: c, duration: 350 });
  }
}

function wireKeyboardMap() {
  const mapEl = document.getElementById('map');
  if (!mapEl) return;

  mapEl.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const dir = ARROWS[e.key];
    if (!dir) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const f = states().find((x) => String(x.properties.st_code) === currentCode);
        if (f) selectByKeyboard(f);
      } else if (e.key === 'Home') {
        e.preventDefault();
        if (app.hooks.resetView) app.hooks.resetView();
        announce('India');
      }
      return;
    }
    e.preventDefault();

    if (!states().length) return;
    const from = currentCode
      ? centroidOf(states().find((x) => String(x.properties.st_code) === currentCode) || states()[0])
      : [82, 22];

    const next = nearestInDirection(from, dir);
    if (next) selectByKeyboard(next);
  });

  /* clicking the map should also set the keyboard cursor, so the next arrow key
     starts from where the user actually is */
  const map = app.map;
  if (map) {
    map.on('click', 'states-fill', (e) => {
      const f = e.features && e.features[0];
      if (f) currentCode = String(f.properties.st_code);
    });
  }
}

/* ------------------------------------------------------ 3. the table view */

function buildTable() {
  const rows = states()
    .map((f) => {
      const code = String(f.properties.st_code);
      const note = app.notes[code] || {};
      const ind = app.indicators[code] || {};
      return {
        code,
        name: f.properties.st_nm,
        capital: note.capital || '—',
        zone: note.zone || '—',
        districts: ind.districts ?? f.properties.districts ?? '—',
        area: ind.area_km2,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const body = rows
    .map(
      (r) =>
        '<tr>' +
        '<th scope="row"><button class="linkish" data-open-state="' + esc(r.code) + '">' +
        esc(stateName(r.code, currentLang(), r.name)) + '</button></th>' +
        '<td>' + esc(r.capital) + '</td>' +
        '<td>' + esc(r.zone) + '</td>' +
        '<td class="num">' + esc(r.districts) + '</td>' +
        '<td class="num">' + (r.area ? esc(fmt(r.area)) : '—') + '</td>' +
        '</tr>'
    )
    .join('');

  return (
    '<div class="table-card panel">' +
    '<header class="drawer-head"><div><p class="eyebrow">' + esc(t('table.title')) + '</p>' +
    '<h2>' + esc(t('table.title')) + '</h2></div>' +
    '<button class="ghost" id="a11y-table-close" title="' + esc(t('table.close')) + '" ' +
    'aria-label="' + esc(t('table.close')) + '">×</button></header>' +
    '<div class="table-body"><table>' +
    '<caption>' + esc(t('table.caption')) + '</caption>' +
    '<thead><tr>' +
    '<th scope="col">' + esc(t('table.colName')) + '</th>' +
    '<th scope="col">' + esc(t('table.colCapital')) + '</th>' +
    '<th scope="col">' + esc(t('table.colZone')) + '</th>' +
    '<th scope="col">' + esc(t('table.colDistricts')) + '</th>' +
    '<th scope="col">' + esc(t('table.colArea')) + '</th>' +
    '</tr></thead><tbody>' + body + '</tbody></table></div></div>'
  );
}

let lastFocus = null;

export function openTable() {
  const host = document.getElementById('a11y-table');
  if (!host) return;
  if (!app.statesGeo) {
    announce('The boundary data is still loading.');
    return;
  }
  lastFocus = document.activeElement;
  host.innerHTML = buildTable();
  host.hidden = false;
  host.querySelector('#a11y-table-close')?.addEventListener('click', closeTable);
  host.querySelectorAll('[data-open-state]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const code = btn.dataset.openState;
      const f = states().find((x) => String(x.properties.st_code) === code);
      closeTable();
      if (f && app.hooks.selectState) app.hooks.selectState(f.properties.st_nm, { fit: true });
    });
  });
  host.querySelector('#a11y-table-close')?.focus();
  announce(t('table.title') + ' — ' + t('table.caption'));
}

export function closeTable() {
  const host = document.getElementById('a11y-table');
  if (!host) return;
  host.hidden = true;
  host.innerHTML = '';
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}

function closeMenu() {
  if (app.hooks.closeMenu) app.hooks.closeMenu();
}

function wireTable() {
  document.querySelectorAll('[data-open-table]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeMenu();
      openTable();
    });
  });
  /* rebuild the table when the language changes so the headers follow */
  document.addEventListener('bm:lang', () => {
    const host = document.getElementById('a11y-table');
    if (host && !host.hidden) openTable();
  });
}

/* ------------------------------------------- 4. collapsible layer groups */

function wireGroupFolding() {
  document.querySelectorAll('#layers .group').forEach((group) => {
    const h3 = group.querySelector('h3');
    if (!h3 || h3.querySelector('.group-toggle')) return;

    /* A real <button> inside the heading, not a role on the heading itself: the
       heading keeps working as a heading for screen-reader navigation, and the
       button gets the keyboard behaviour for free. */
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'group-toggle';
    btn.setAttribute('aria-expanded', 'true');
    while (h3.firstChild) btn.appendChild(h3.firstChild);
    h3.appendChild(btn);

    const label = btn.textContent.trim();
    btn.setAttribute('aria-label', label);

    btn.addEventListener('click', () => {
      const folded = group.classList.toggle('is-folded');
      btn.setAttribute('aria-expanded', String(!folded));
    });
  });
}

/* ------------------------------- 5. tap popups and the colour-blind ramp */

/* Parks, wetlands and rivers reveal their names on hover, which does not exist
   on a touch screen. This gives them the same popup on tap, anchored where the
   finger landed. */
const TAP_LAYERS = [
  ['parks-fill', (p) => '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.75">' +
    [esc(p.category), p.area_km2 ? fmt(p.area_km2) + ' km²' : '', esc(p.state)].filter(Boolean).join(' · ') + '</span>'],
  ['ramsar-fill', (p) => '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.75">Ramsar site · ' +
    [esc(p.district), esc(p.state)].filter(Boolean).join(', ') + '</span>'],
  ['rivers-hit', (p) => '<strong>' + esc(p.name || 'Unnamed river segment') + '</strong>' +
    (p.length_km ? '<br><span style="opacity:.75">' + fmt(p.length_km) + ' km drawn inside India</span>' : '')],
  ['highways-hit', (p) => '<strong>' + esc(p.name) + '</strong>' +
    (p.km ? '<br><span style="opacity:.75">' + fmt(p.km) + ' km</span>' : '')],
];

function wireTapPopups() {
  const map = app.map;
  if (!map) return;
  let popup = null;

  map.on('click', (e) => {
    if (app.measure && app.measure.active) return;
    const ids = TAP_LAYERS.map(([id]) => id).filter((id) => map.getLayer(id));
    if (!ids.length) return;
    const hits = map.queryRenderedFeatures(e.point, { layers: ids });
    if (!hits.length) {
      if (popup) { popup.remove(); popup = null; }
      return;
    }
    const hit = hits[0];
    const entry = TAP_LAYERS.find(([id]) => id === hit.layer.id);
    if (!entry) return;
    if (!popup) popup = new maplibregl.Popup({ closeButton: true, maxWidth: '260px', offset: 8 });
    popup.setLngLat(e.lngLat).setHTML(entry[1](hit.properties || {})).addTo(map);
  });
}

/* Colour-blind-safe choropleth: viridis, which is monotonic in lightness, so the
   ramp survives deuteranopia and protanopia and reads in greyscale too. The
   original ramps are kept so the switch is reversible. */
const CVD_RAMPS = {
  light: ['#fde725', '#5ec962', '#21918c', '#3b528b'],
  atlas: ['#fde725', '#5ec962', '#21918c', '#3b528b'],
  dark: ['#3b528b', '#21918c', '#5ec962', '#fde725'],
};

const originalRamps = {};
Object.keys(PALETTE).forEach((theme) => { originalRamps[theme] = PALETTE[theme].ramp.slice(); });

export function setColourBlindSafe(on) {
  Object.keys(PALETTE).forEach((theme) => {
    PALETTE[theme].ramp = on ? CVD_RAMPS[theme].slice() : originalRamps[theme].slice();
  });
  document.documentElement.dataset.cvd = on ? 'on' : 'off';
  localStorage.setItem('bm-cvd', on ? '1' : '0');
  app.cvd = on;
  try {
    layers.applyPaints();
    layers.renderLegend();
  } catch (err) {
    console.warn('cvd repaint', err);
  }
  announce(on ? 'Colour-blind-safe ramp on.' : 'Colour-blind-safe ramp off.');
}

function wireCvdToggle() {
  const btn = document.getElementById('opt-cvd');
  if (!btn) return;
  const start = localStorage.getItem('bm-cvd') === '1';
  btn.setAttribute('aria-checked', String(start));
  btn.setAttribute('role', 'menuitemcheckbox');
  if (start) setColourBlindSafe(true);
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const next = !(app.cvd === true);
    btn.setAttribute('aria-checked', String(next));
    setColourBlindSafe(next);
    closeMenu();
  });
}

/* --------------------------------------------------------- online/offline */
function wireNetworkStatus() {
  window.addEventListener('online', () => announce(t('a11y.online')));
  window.addEventListener('offline', () => announce(t('a11y.offline')));
}

/* ------------------------------------------------------------------ init */
export function initA11y() {
  liveEl = document.getElementById('a11y-live');
  wireSkipLink();
  wireEscape();
  wireKeyboardMap();
  wireTable();
  wireGroupFolding();
  wireTapPopups();
  wireCvdToggle();
  wireNetworkStatus();

  /* the study panel opens on a click; say so for a screen reader */
  const panel = document.getElementById('study');
  if (panel && 'MutationObserver' in window) {
    const observer = new MutationObserver(() => {
      if (panel.hidden) return;
      const title = document.getElementById('study-title');
      if (title) announce(t('study.eyebrow') + ': ' + title.textContent.trim());
    });
    observer.observe(panel, { attributes: true, attributeFilter: ['hidden'] });
  }

  app.hooks.openTable = openTable;
  app.hooks.announce = announce;
}
