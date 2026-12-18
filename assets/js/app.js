/* app.js — boots the map, wires the interface, owns breadcrumbs and the theme. */

import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';
import { DATA, STYLES, INDIA_BOUNDS, INDIA_CENTER, BUILD, FEEDBACK_EMAIL, MODES } from './config.js';
import { app, getJSON, setStatus, DEFAULT_LAYERS } from './state.js';
/* The 2D engine. MapLibre needs WebGL2; on a machine without it this renderer
   draws the same sources and layers on a canvas, so the atlas still works. */
import { webgl2Available, createFallbackMap } from './fallback-map.js';
import * as layers from './layers.js';
import * as historyTimeline from './history-timeline.js';
import * as study from './study-panel.js';
import * as world from './world.js';
import * as worldPhysical from './world-physical.js';
import * as featureCard from './feature-card.js';
import * as thematic from './thematic.js';
import * as router from './router.js';
import { initSearch } from './search.js';
import { initTools, toggleMeasure, toggleNotes, notesCanvas, toggleBlankMap, peekBlank } from './tools.js';
import * as sources from './sources.js';   /* PHASE-3: data & sources modal */
import * as legend from './legend.js';     /* one legend card for every series */
import * as tour from './tour.js';         /* the 3-step first-run tour */
import * as basemap from './basemap.js';    /* the sea and land the atlas owns */
import { MINERAL_GROUPS, CRITICAL_GROUPS, COAL_GROUPS } from './commodity-groups.js';
/* quiz-ui.js wires itself on import and publishes `app.quiz`; it has no named
   exports, so this must be a side-effect import. Importing a name that does not
   exist throws at module-evaluation time and takes the whole app down with it. */
import './quiz-ui.js';
import { initPWA, rememberLayer } from './pwa.js';
import { initA11y } from './a11y.js';

/* The freshness dots: which mode the reader has opened since this build. Two
   lines of localStorage, kept here because nothing else needs them. */
const seenKey = (mode) => 'bm-seen-' + mode;
function markSeen(mode, buildDate) {
  try { localStorage.setItem(seenKey(mode), buildDate); } catch (err) { /* the dot simply stays */ }
}
function seenOn(mode) {
  try { return localStorage.getItem(seenKey(mode)); } catch (err) { return null; }
}

/* ------------------------------------------------------------------ theme */
const savedTheme = localStorage.getItem('bm-theme');
if (savedTheme && STYLES[savedTheme]) {
  app.theme = savedTheme;
  document.documentElement.dataset.theme = savedTheme;
} else {
  /* Atlas is the default; the link in the address bar can override it */
  document.documentElement.dataset.theme = app.theme;
}

/* --------------------------------------------------- boot failure handling */
/* Every failure gets its own sentence. "Check your connection" for all of them
   was the single least useful thing this page could say, because the atlas has
   three independent network dependencies: the MapLibre module (unpkg), the
   basemap style and tiles (openfreemap), and the atlas data (same origin). */
const BOOT_COPY = {
  lib: [
    'The map library did not load',
    'MapLibre is fetched from unpkg.com and the request failed, so no map can be drawn.',
    'Check whether a content blocker or an offline connection is stopping unpkg.com, then retry.',
  ],
  style: [
    'The basemap did not load — the atlas is running without it',
    'The basemap style JSON from tiles.openfreemap.org did not arrive. Boundaries, layers and study notes still work on a plain background.',
    'Retry when the connection is back to get the full basemap and its place labels.',
  ],
  data: [
    'The boundary data did not load',
    'The map is up, but the India boundary files did not arrive, so there is nothing to click.',
    'Retry — the basemap is already cached, so this only refetches the data.',
  ],
  container: [
    'The map has no space to draw in',
    'The map container had no width or height when MapLibre started, which happens if the page is hidden during load.',
    'Bring the tab to the front and retry.',
  ],
};

function bootFail(kind, detail) {
  const [title, msg, hint] = BOOT_COPY[kind] || BOOT_COPY.lib;
  const full = hint ? msg + ' ' + hint : msg;
  if (typeof window.__bmFatal === 'function') window.__bmFatal(full, detail || '');
  setStatus(title, true);
}

/* kept for the callers that only have a message */
function fatal(msg, detail) {
  if (typeof window.__bmFatal === 'function') window.__bmFatal(msg, detail || '');
  setStatus(msg, true);
}

/* ------------------------------------------------------------- border fix */
async function fixedStyle(name) {
  const url = STYLES[name] || STYLES.light;
  if (!window.BharatMap || !window.BharatMap.fixStyle) return url;
  /* the border fix refetches the style; never let a slow fetch hold up boot */
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    return await window.BharatMap.fixStyle(url);
  } catch (err) {
    console.warn('bharatmap border fix unavailable:', err);
    return url;
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------- the fallback style */
/* A basemap provider outage must not take the atlas down with it. This style
   has no tile sources at all: one background layer, plus the glyph endpoint so
   boundary labels still have a chance to render. Every layer this app adds on
   top of it works unchanged. */
const BASEMAP_FALLBACK = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {},
  layers: [{ id: 'bm-background', type: 'background', paint: { 'background-color': '#efe4cf' } }],
};

const FALLBACK_BG = {
  light: '#d9e7f4',
  atlas: '#cfe1f2',
  dark: '#0b1520',
};

function fallbackStyle(theme) {
  return {
    ...BASEMAP_FALLBACK,
    layers: [
      {
        id: 'bm-background',
        type: 'background',
        paint: { 'background-color': FALLBACK_BG[theme] || FALLBACK_BG.atlas },
      },
    ],
  };
}

/* Ask for the style before handing the URL to MapLibre. MapLibre's own failure
   arrives as an `error` event with a stack, which is not something a learner can
   act on; a plain fetch tells us `ok` or not, and lets us pick the fallback
   before the first paint instead of after a blank canvas. */
async function probeStyle(url) {
  if (typeof url !== 'string') return true; /* BharatMap may hand back an object */
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: 'force-cache' });
    return res.ok;
  } catch (err) {
    console.warn('basemap style probe failed:', url, err);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/* --------------------------------------------------------------- the map */
/* The boundary data is started before the map is created, so the two fetches
   overlap instead of queueing. Nothing waits on it: the basemap paints, the
   chrome works, and the atlas becomes clickable when the data lands. */
function loadAtlasData() {
  return Promise.all([
    getJSON(DATA + '/districts/_index.json'),
    getJSON(DATA + '/notes/states-notes.json'),
    getJSON(DATA + '/meta/indicators.json'),
    getJSON(DATA + '/india-states.geojson'),
    /* PHASE-2: optional — a missing file must not stop the map booting */
    getJSON(DATA + '/notes/districts-notes.json').catch(() => ({})),
    /* the state border register: 48 KB, and the state dossier's border card
       cannot be drawn without it */
    getJSON(DATA + '/meta/borders.json').catch(() => null),
  ]);
}

/* one-time wiring, so a retry can rebuild the map without binding every
   listener a second time */
let wired = false;
let mapBoundWired = false;
let searchWired = false;
/* the UPSC overlay module binds to a live map; it must bind exactly once */
let upscBound = false;
let booting = false;

/* ------------------------------------------------------------ the shell UI */
/* Everything that is not the map: the header, the menus, the drawers, the dock,
   the guide and the tools. It runs BEFORE any renderer exists, so a machine
   without WebGL2 — or a browser that refuses to build a map at all — still gets
   a working atlas around the missing map. This is the whole point of the split:
   the map is one component, not the front door to the other nineteen. */
function initShellUI() {
  if (wired) return;
  wired = true;
  wireUI();
  world.bindPanel();
  wireGuide();
  initTools();
  /* these two were imported and never called, so the skip link, the keyboard
     map, the colour-blind toggle, the install button and the offline worker
     were all dead code. They are DOM-only, so they belong to the shell. */
  try { initA11y(); } catch (err) { console.warn('a11y init', err); }
  try { initPWA(); } catch (err) { console.warn('pwa init', err); }
  updateScalebar();
}

/* -------------------------------------------------- the numbers in the copy */
/* Every count the interface states is read from the data it describes, so a map
   that ships — or is parked as unavailable — cannot leave the menu claiming a
   number the register no longer holds. The static text in index.html is the
   no-JS fallback and says the same thing. */
function syncModeMenuCounts() {
  const maps = (app.catalog && app.catalog.maps) || [];
  const of = (mode) => maps.filter((m) => m.mode === mode);
  const live = (mode) => of(mode).filter((m) => m.kind !== 'unavailable').length;
  const set = (mode, text) => {
    const el = document.querySelector('#thematic-menu [data-mode="' + mode + '"] small');
    if (el && text) el.textContent = text;
  };

  const mapsPlus = of('mapsplus').length;
  if (mapsPlus) {
    const up = live('mapsplus');
    set('mapsplus', up === mapsPlus
      ? mapsPlus + ' topic maps of India'
      : up + ' of ' + mapsPlus + ' topic maps live');
  }

  const eco = of('economy').length;
  if (eco) {
    const up = live('economy');
    set('economy', up === eco
      ? eco + ' economy maps'
      : up + ' of ' + eco + ' economy maps live');
  }

  try {
    const cols = thematic.historyCollections();
    const pins = cols.reduce((n, c) => n + (c.count || 0), 0);
    if (pins) set('history', pins + ' heritage pins, ' + cols.length + ' collections');
  } catch (err) { /* the history register is optional at boot */ }
}

/* the pieces that need a live map instance */
async function initMapBoundUI() {
  if (mapBoundWired) return;
  mapBoundWired = true;
  layers.initFeatureCards(app.map);
  worldPhysical.init(app.map);
  /* the search index is 70 KB: it is fetched once, and a retry reuses it */
  if (!searchWired) {
    searchWired = true;
    await initSearch();
  }
}

/* ------------------------------------------------------------- the engine */
/* Two engines, one API. MapLibre draws with the GPU; fallback-map.js draws the
   same GeoJSON sources and layers on a 2D canvas. Everything downstream reads
   `app.map` and cannot tell which one it got. */
function createEngine(style) {
  if (webgl2Available()) {
    try {
      const map = new maplibregl.Map({
        container: 'map',
        style,
        center: INDIA_CENTER,
        zoom: 3.6,
        minZoom: 1.2,
        maxZoom: 12,
        /* hash: false — router.js owns the fragment so the URL can describe the
           mode, layers and bloc, not just the camera */
        hash: false,
        preserveDrawingBuffer: true,
        attributionControl: { compact: true },
      });
      app.engine = 'gl';
      delete document.documentElement.dataset.engine;
      return map;
    } catch (err) {
      /* a driver can hand out a WebGL2 context and still fail to draw with it */
      console.warn('MapLibre could not start; drawing the atlas in 2D instead:', err);
    }
  }
  app.engine = '2d';
  document.documentElement.dataset.engine = '2d';
  return createFallbackMap({
    container: 'map',
    style,
    center: INDIA_CENTER,
    zoom: 3.6,
    minZoom: 1.2,
    maxZoom: 12,
  });
}

async function boot() {
  if (booting) return;
  booting = true;
  try {
    await bootOnce();
  } finally {
    booting = false;
  }
}

async function bootOnce() {
  /* tell the guard in index.html that the code arrived: from here on, "nothing
     happened" means the map, not the download */
  if (typeof window.__bmAlive === 'function') window.__bmAlive();

  /* 1 — the interface first. Whatever happens to the map below, the header,
     the menus, the quiz, the study notes and the router are already alive. */
  initShellUI();

  setStatus('Drawing the basemap…');

  /* a hidden tab or a zero-height container is a real, nameable failure */
  const host = document.getElementById('map');
  if (host && (!host.clientWidth || !host.clientHeight)) {
    await new Promise((r) => requestAnimationFrame(r));
    if (!host.clientWidth || !host.clientHeight) {
      bootFail('container');
      return;
    }
  }

  const dataPromise = loadAtlasData();

  /* 2 — which engine can this browser run? */
  const hasGL = webgl2Available();
  let style = fallbackStyle(app.theme);
  if (hasGL) {
    if (window.BharatMap && window.BharatMap.install) {
      try { window.BharatMap.install(maplibregl); } catch (err) { console.warn(err); }
    }
    const wanted = await fixedStyle(app.theme);
    const reachable = await probeStyle(wanted);
    style = reachable ? wanted : fallbackStyle(app.theme);
    app.basemapDegraded = !reachable;
  } else {
    /* no GPU: the atlas draws its own sea, land and coastline, so the base map
       is not "missing", it is simply ours — basemap.js is told so */
    app.basemapDegraded = true;
  }

  app.map = createEngine(style);

  const map = app.map;

  /* the zoom, pan and reset buttons are ours (bottom right), so no
     NavigationControl here — only the attribution stays built in */

  map.on('zoom', updateScalebar);
  map.on('move', updateScalebar);
  map.on('load', updateScalebar);

  /* name the failure instead of swallowing it: MapLibre reports a dead tile
     host, a bad style and a missing glyph range all as `error` */
  map.on('error', (e) => {
    const err = (e && e.error) || {};
    const text = String(err.message || err.statusText || '');
    console.warn('maplibre error:', text || err, e && e.sourceId);
    if (app.mapLoaded) return;
    if (/style|json|parse|fetch|load/i.test(text)) app.basemapError = text;
  });

  map.on('load', async () => {
    app.mapLoaded = true;
    /* the sea and the land go on before anything else, so the atlas always
       stands on a map rather than on a blank rectangle — see basemap.js */
    await basemap.addBase(map, app.theme, { degraded: app.basemapDegraded });
    if (app.basemapDegraded) {
      /* the map works; say what is missing rather than pretending it is fine */
      setStatus('Basemap unavailable — drawing the atlas from its own boundaries.');
      setTimeout(() => setStatus(''), 6000);
    }
    try {
      /* the chrome is usable from here; only the boundaries are still coming */
      setStatus('Drawing boundaries…');
      const [index, notes, indicators, statesGeo, districtNotes, borders] = await dataPromise;
      app.index = index;
      app.notes = notes;
      app.districtNotes = districtNotes || {};
      app.borders = borders || null;
      app.indicators = indicators;
      layers.loadStates(statesGeo);
      await thematic.initCatalog();
      syncModeMenuCounts();
      app.ready = true;
      if (typeof window.__bmBooted === 'function') window.__bmBooted();
      /* a phone cannot show the country at the desktop framing — fit it */
      if (window.innerWidth <= 700) {
        map.fitBounds(INDIA_BOUNDS, { padding: { top: 54, bottom: 62, left: 6, right: 6 }, duration: 0 });
      }
      setStatus('');
      /* a reader on a machine without WebGL2 is told once, in words, that the
         map in front of them is drawn differently — rather than left to wonder
         why the relief toggle and the globe are missing */
      if (app.engine === '2d') {
        setStatus('2D view — no WebGL2 in this browser; every layer, note and round still works.');
        setTimeout(() => setStatus(''), 9000);
      }
      router.onChange(applyHash);
      /* a real path (/economy/rice-production) arrives through 404.html and
         sessionStorage; a hash link is read directly */
      const requested = router.takeRequestedPath();
      applyHash(router.parse() || requested, { initial: true });
      /* the search index is 70 KB gzipped: fetch it once the atlas is idle so
         the first keystroke never waits on the network */
      idlePreloadSearch();
      syncLayerSummary();
      /* the overlay rows are built from the register on every successful boot:
         a retry after a failed register fetch has to bring them back */
      loadUpscLayers();
      /* the news filter only draws once its own file is in, and it stays hidden
         until the reader turns the layer on */
      import('./news-filter.js').then((m) => m.initNewsFilter()).catch((err) => {
        console.warn('news filter', err);
      });
    } catch (err) {
      console.error(err);
      bootFail('data', err && err.message ? err.message : '');
    }
  });

  map.on('style.load', () => {
    if (!app.ready) return;
    layers.rebuild();
    world.rebuild();
    worldPhysical.rebuild();
    /* a theme change swaps the style, which brings every label back. tools.js
       listens for the same event and re-hides after this rebuild, so nothing is
       re-applied twice from here. */
    if (app.blank) setTimeout(() => { if (app.blank) toggleBlankMap(app.map, true); }, 0);
  });

  await initMapBoundUI();
  map.on('moveend', queueHash);
}

/* A retry that keeps what already loaded: the map instance is removed first so
   there is never a second canvas, a second set of listeners or a duplicate
   source behind the first one. */
window.__bmRetry = async function () {
  if (booting) return;
  if (app.map) {
    try { app.map.remove(); } catch (err) { console.warn('map remove', err); }
    app.map = null;
  }
  app.mapLoaded = false;
  app.ready = false;
  app.basemapDegraded = false;
  app.basemapError = '';
  /* the map-bound handlers hold a reference to the engine that was just
     removed, so they are re-bound against the new one */
  mapBoundWired = false;
  upscBound = false;
  setStatus('');
  await boot();
};

/* ------------------------------------------------------- scale / context bar */
const CONTEXT = [
  [2.3, 'World view'],
  [3.4, 'Subcontinent view'],
  [5.0, 'National overview'],
  [6.6, 'State view'],
  [8.2, 'District view'],
  [99, 'Local detail'],
];

function updateScalebar() {
  const el = document.getElementById('scalebar');
  if (!el || !app.map) return;
  const map = app.map;
  const z = map.getZoom();
  const lat = map.getCenter().lat;
  const mPerPx = (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, z);

  /* a round distance that fits in ~110 px */
  const target = mPerPx * 110;
  const pow = Math.pow(10, Math.floor(Math.log10(target)));
  const n = target / pow;
  const nice = (n >= 5 ? 5 : n >= 2 ? 2 : 1) * pow;
  const km = nice >= 1000 ? Math.round(nice / 1000) + ',000' : String(Math.round(nice));
  const dist = nice >= 1000 ? Math.round(nice / 1000) + ' km' : Math.round(nice) + ' m';

  const factor = Math.pow(2, z - 3.6);
  const scale = factor >= 10 ? Math.round(factor) : factor.toFixed(1);
  const ctx = CONTEXT.find((c) => z < c[0]) || CONTEXT[CONTEXT.length - 1];

  el.textContent = scale + '× · ' + dist + ' · ' + ctx[1];
  el.title = 'Zoom ' + z.toFixed(2) + ' · ' + km + ' across the scale bar';
}

/* --------------------------------------------------------------- actions */
function renderCrumbs(level, ctx = {}) {
  const el = document.getElementById('crumbs');
  const state = ctx.state || app.districtState;
  const parts = [{ label: 'India', level: 'india' }];
  if (level === 'state' || level === 'district') parts.push({ label: state || 'State', level: 'state' });
  if (level === 'district') parts.push({ label: ctx.district || 'District', level: 'district' });

  el.innerHTML = parts
    .map(
      (p, i) =>
        `<button class="crumb ${i === parts.length - 1 ? 'is-current' : ''}" data-level="${p.level}">${p.label}</button>`
    )
    .join('<span class="sep">/</span>');

  el.querySelectorAll('.crumb').forEach((b) => {
    b.addEventListener('click', () => {
      if (b.dataset.level === 'india') resetView();
      else if (b.dataset.level === 'state' && state) selectState(state, { fit: true });
    });
  });
}

async function selectState(name, opts = {}) {
  if (!name || !app.ready) return;
  const idx = layers.idOfState(name);
  if (idx === null) return;
  await layers.selectState(name, opts);
  const props = app.statesGeo.features[idx].properties;
  app.lastDossier = { kind: 'state', props };
  study.openState(props);
  renderCrumbs('state', { state: name });
  setTitle(name);
  /* a state is a place, not a camera move: the back button must undo it */
  writeHash({ push: true });
  if (app.hooks.tourStateClick) app.hooks.tourStateClick();
}

function resetView() {
  if (app.mode === 'world') {
    worldReset();
    return;
  }
  layers.clearSelection();
  study.close();
  renderCrumbs('india');
  setTitle(null);
  if (app.map) app.map.fitBounds(INDIA_BOUNDS, { padding: layers.fitPadding(20), duration: 600 });
  writeHash({ push: true });

  /* on a phone the drawer would cover the map — start it collapsed */
  if (window.innerWidth <= 700) collapseLayers(true);
}

function worldReset() {
  world.clearSelection();
  study.close();
  app.map.fitBounds(world.WORLD_BOUNDS, { padding: 30, duration: 700 });
  if (window.innerWidth <= 700) collapseDrawer('world', true);
}

function collapseDrawer(which, collapsed) {
  const el = document.getElementById(which);
  if (!el) return;
  el.classList.toggle('is-collapsed', collapsed);
  const t = document.getElementById(which + '-toggle');
  if (t) {
    /* the control is an icon now: it rotates, and its name follows the state */
    t.classList.toggle('is-collapsed', collapsed);
    t.setAttribute('aria-expanded', String(!collapsed));
    const name = which === 'world' ? 'world' : 'layers';
    const action = (collapsed ? 'Expand' : 'Collapse') + ' the ' + name + ' panel';
    t.title = action;
    const label = t.querySelector('.sr-only');
    if (label) label.textContent = action;
  }
}

function collapseLayers(collapsed) {
  collapseDrawer('layers', collapsed);
}

/* ------------------------------------------------------------------ modes */
/* One switch, one place: the drawers, the India layers, the breadcrumb and the
   world reference pills all follow app.mode. */
async function setMode(mode, opts = {}) {
  if (mode === 'quiz') {
    if (app.quiz && app.quiz.open) app.quiz.open();
  } else if (app.quiz && app.quiz.isOpen && app.quiz.isOpen() && !opts.keepQuiz) {
    if (app.quiz.close) app.quiz.close();
  }
  const modes = ['explore', 'mapsplus', 'economy', 'history', 'world'];
  if (!modes.includes(mode)) mode = 'explore';

  const changed = app.mode !== mode;
  app.mode = mode;
  document.documentElement.dataset.mode = mode;

  /* three collections sit under the Thematic Atlas button, so the sub-mode is
     marked inside its menu and named on the button itself */
  const THEMATIC = ['mapsplus', 'economy', 'history'];
  document.querySelectorAll('[data-mode]').forEach((b) => {
    const on = b.dataset.mode === mode;
    b.classList.toggle('is-active', on);
    if (b.getAttribute('role') === 'menuitemradio') b.setAttribute('aria-checked', String(on));
    if (b.classList.contains('mode')) {
      if (on) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
  });
  const parent = document.getElementById('mode-thematic');
  const parentLabel = document.getElementById('mode-thematic-label');
  const inThematic = THEMATIC.includes(mode);
  if (parent) {
    parent.classList.toggle('is-active', inThematic);
    parent.setAttribute('aria-pressed', String(inThematic));
  }
  if (parentLabel) {
    parentLabel.textContent = inThematic
      ? { mapsplus: 'Maps+', economy: 'Economy', history: 'History & Art' }[mode]
      : 'Thematic Atlas';
  }

  const layersEl = document.getElementById('layers');
  const worldEl = document.getElementById('world');
  const thematicMode = mode === 'mapsplus' || mode === 'economy' || mode === 'history';
  const crumbs = document.getElementById('crumbs');
  const pills = document.getElementById('world-pills');
  const isWorld = mode === 'world';

  if (layersEl) layersEl.hidden = isWorld;
  const panelMode = thematicMode ? mode : 'explore';
  document.querySelectorAll('[data-mode-panel]').forEach((el) => {
    el.hidden = el.dataset.modePanel !== panelMode;
  });
  const drawerTitle = document.getElementById('drawer-title');
  const drawerBlurb = document.getElementById('drawer-blurb');
  const MODE_TEXT = {
    explore: ['Layers', 'States, districts, rivers and grids.'],
    mapsplus: ['Maps+', 'Physical and thematic maps of India.'],
    economy: ['Economy', 'Crops, minerals, power and people.'],
    history: ['History & Art', 'Sites, eras and heritage collections.'],
  };
  const text = MODE_TEXT[mode];
  if (drawerTitle && text) drawerTitle.textContent = text[0];
  if (drawerBlurb && text) drawerBlurb.textContent = text[1];
  const picker = document.getElementById('mode-select');
  if (picker) picker.value = mode;
  if (worldEl) worldEl.hidden = !isWorld;
  /* the 25-era chronology belongs to History & Art, and its tour stops when the
     mode is left */
  const timeline = document.getElementById('history-timeline');
  if (timeline) timeline.hidden = mode !== 'history';
  if (mode === 'history') historyTimeline.init();
  else historyTimeline.leave();
  if (crumbs) crumbs.hidden = isWorld;
  if (pills) pills.hidden = !isWorld;

  const searchBox = document.getElementById('search');
  if (searchBox) {
    searchBox.placeholder = isWorld ? 'Search 241 countries and territories…' : 'Search states, districts…';
    searchBox.setAttribute('aria-label', isWorld ? 'Search countries' : 'Search states and districts');
  }

  if (isWorld) {
    /* the India overlays and the 3D relief belong to Explore */
    if (app.relief) {
      const btn = document.getElementById('relief-toggle');
      btn?.setAttribute('aria-pressed', 'false');
      btn?.classList.remove('is-active');
      layers.setRelief(false).catch(() => {});
    }
    /* the India overlays stay ticked but are hidden by layers.applyVisibility,
       so coming back to Explore restores exactly the layers you left */
    layers.applyVisibility();
    await world.enter();
    world.syncControls();
    showHint('Click any country for its dossier', 'world');
    if (changed && !opts.keepCamera) {
      app.map.fitBounds(world.WORLD_BOUNDS, { padding: 24, duration: 700 });
    }
  } else {
    world.leave();
    /* leaving a thematic mode takes its paint and its pins with it */
    if (changed) {
      thematic.clearSites();
      layers.setNumeric('none', null);
      thematic.clearOverlay();
      thematic.renderActiveBar();
      thematic.resetMapInfo();
    }
    if (thematicMode) renderThematicPanel(mode);
    layers.applyVisibility();
    if (changed && !opts.keepCamera) {
      app.map.fitBounds(INDIA_BOUNDS, { padding: layers.fitPadding(20), duration: 700 });
    }
  }

  /* The draft opens Maps+ on a painted map. So does this — after the block
     above has cleared the previous mode's paint, or it would clear this too:
     the first catalogue map of the mode, applied only when nothing is painted,
     so a reader who has already chosen a map keeps it. */
  if (mode === 'mapsplus' && !app.activeMap && app.ready) {
    const first = (app.catalog.maps || []).find((m) => m.mode === 'mapsplus' && m.kind !== 'unavailable');
    if (first) {
      thematic.applyMap(first);
      if (app.hooks.refreshHash) app.hooks.refreshHash();
    }
  }

  if (window.innerWidth <= 700) collapseDrawer(isWorld ? 'world' : 'layers', true);
  /* the freshness dot clears once a mode has been opened in this build */
  markSeen(mode, BUILD.date);
  syncFreshDots();
  setTitle(null);
  syncModeMarker(mode);
  syncEraBar(mode);
  /* the fit is animated, so describe the view once it has landed */
  if (!opts.silent) setTimeout(() => writeHash({ push: true }), 950);
}

function screenshot() {
  const mc = app.map.getCanvas();
  const out = document.createElement('canvas');
  out.width = mc.width;
  out.height = mc.height;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(mc, 0, 0);
  const nc = notesCanvas();
  if (nc) ctx.drawImage(nc, 0, 0, out.width, out.height);

  const pad = Math.round(out.width * 0.014);
  const fs = Math.max(14, Math.round(out.width * 0.0125));
  ctx.font = '600 ' + fs + 'px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = 'rgba(15,23,42,0.82)';
  ctx.fillText('Bharat Map — Educational Atlas', pad, out.height - pad - Math.round(fs * 0.5));
  ctx.font = Math.round(fs * 0.78) + 'px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = 'rgba(15,23,42,0.55)';
  ctx.fillText(
    'Boundaries from open data — not an authoritative depiction. Basemap © OpenStreetMap contributors.',
    pad,
    out.height - pad + Math.round(fs * 0.6)
  );

  const a = document.createElement('a');
  a.download = 'bharat-map.png';
  a.href = out.toDataURL('image/png');
  a.click();
}

/* ------------------------------------------------------------ options menu */
function wireOptionsMenu() {
  const btn = document.getElementById('btn-menu');
  const menu = document.getElementById('options-menu');
  if (!btn || !menu) return;
  const setOpen = (open) => {
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
  };
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    setOpen(menu.hidden);
  });
  document.addEventListener('click', (e) => {
    if (menu.hidden) return;
    if (!menu.contains(e.target) && e.target !== btn) setOpen(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !menu.hidden) setOpen(false);
  });

  const guide = document.getElementById('guide');
  const openGuide = () => { if (guide) guide.hidden = false; setOpen(false); };
  document.getElementById('opt-guide')?.addEventListener('click', openGuide);

  document.getElementById('opt-link')?.addEventListener('click', async () => {
    setOpen(false);
    await shareLink();
  });
}

/* ------------------------------------------------------------- appearance */
async function setTheme(name) {
  if (!STYLES[name] || name === app.theme) return;
  app.theme = name;
  document.documentElement.dataset.theme = name;
  localStorage.setItem('bm-theme', name);
  document.querySelectorAll('[data-theme-btn]').forEach((b) =>
    b.classList.toggle('is-active', b.dataset.themeBtn === name)
  );
  /* the 2D engine has no tile style to probe and no border plugin to patch:
     it draws the atlas's own base, so a theme change is a repaint */
  if (app.engine === '2d') {
    app.basemapDegraded = true;
    app.map.setStyle(fallbackStyle(name));
    await basemap.reapply(app.map, name, { degraded: true });
    return;
  }
  /* a theme change is a style swap, so it takes the same path as boot: probe
     first, and fall back to the plain background rather than to a blank map if
     the basemap host is down */
  const wanted = await fixedStyle(name);
  const reachable = await probeStyle(wanted);
  app.basemapDegraded = !reachable;
  app.map.setStyle(reachable ? wanted : fallbackStyle(name));
  /* a style swap throws away every source, so the base goes back on */
  await basemap.reapply(app.map, name, { degraded: !reachable });
  if (!reachable) {
    setStatus('Basemap unavailable — drawing the atlas from its own boundaries.');
    setTimeout(() => setStatus(''), 5000);
  }
}

function setLabelScale(n) {
  if (!Number.isFinite(n) || n <= 0) return;
  app.labelScale = n;
  document.querySelectorAll('[data-label]').forEach((b) =>
    b.classList.toggle('is-active', Number(b.dataset.label) === n)
  );
  /* A / A+ / A++ is one type scale, not a map-label setting: the panel, legend
     and drawer text over the map step up with it, so a reader who enlarged the
     labels for a projector is not left with 11 px rows underneath them */
  document.documentElement.dataset.uiScale = String(n);
  layers.applyPaints();
  if (app.hooks.studyLayout) app.hooks.studyLayout();
}

/* the Explore drawer's two computed series, shaped like catalog maps so the
   legend, the active-map strip and the study tables read the same object */
const EXPLORE_MAPS = {
  districts: { id: 'explore-districts', kind: 'numeric', key: 'districts', title: 'Districts per state / UT', unit: 'districts' },
  area_km2: { id: 'explore-area', kind: 'numeric', key: 'area_km2', title: 'Mapped area', unit: 'km²' },
};

function setShadeUI(kind) {
  document.querySelectorAll('input[name="shade"]').forEach((r) => {
    r.checked = r.value === kind;
  });
  const map = EXPLORE_MAPS[kind] || null;
  if (map) thematic.applyMap(map);
  else {
    layers.setNumeric('none', null);
    thematic.renderActiveBar();
  }
}

/* ------------------------------------------------------------- deep links */
/* The address bar describes the view: mode, theme, label size, the layers that
   are on, the shading, the selected state or country, and the camera. Anything
   left at its default is left out, so a plain Explore view stays a short URL. */
function activeLayers() {
  return Object.keys(app.layers).filter((k) => app.layers[k]);
}

function shareParams() {
  const p = {};
  if (app.theme !== 'atlas') p.theme = app.theme;
  if (app.labelScale !== 1) p.label = app.labelScale;

  if (app.mode === 'world') {
    const w = app.world;
    if (w.metric && w.metric !== 'none') p.metric = w.metric;
    if (w.bloc) p.bloc = w.bloc;
    if (w.refs && w.refs.length) p.ref = w.refs.join(',');
    if (w.iso) p.iso = w.iso;
  } else {
    p.layers = activeLayers().join(',');
    if (app.activeMap) p.map = app.activeMap.id;
    else if (app.shade !== 'none') p.shade = app.shade;
    const entry = app.districtState && app.index.find((e) => e.name === app.districtState);
    if (entry) p.s = entry.slug;
  }

  if (app.map) {
    const c = app.map.getCenter();
    const z = app.map.getZoom();
    const home = app.mode === 'world'
      ? { z: world.WORLD_ZOOM, c: world.WORLD_CENTER }
      : { z: 3.6, c: INDIA_CENTER };
    if (Math.abs(z - home.z) > 0.05) p.z = z.toFixed(2);
    if (Math.abs(c.lng - home.c[0]) > 0.4 || Math.abs(c.lat - home.c[1]) > 0.4) {
      p.c = c.lng.toFixed(2) + ',' + c.lat.toFixed(2);
    }
  }
  return p;
}

function writeHash(opts = {}) {
  router.write(router.build(app.mode, shareParams()), opts);
}

let hashTimer = null;
function queueHash() {
  clearTimeout(hashTimer);
  /* a pan or a zoom replaces the current entry: the back button must walk
     views, not camera positions */
  hashTimer = setTimeout(() => writeHash(), 400);
}

async function shareLink() {
  writeHash();
  const hash = location.hash;
  /* share the real path when the view has one: /economy/rice-production
     beats #/economy?map=rice_production for a link sent to a friend */
  const pretty = router.toPath(app.mode, router.paramsToObject(new URLSearchParams(hash.split('?')[1] || '')));
  const url = pretty && !pretty.endsWith('/')
    ? location.origin + pretty + hash
    : router.link();
  try {
    await navigator.clipboard.writeText(url);
    setStatus('Link to this view copied.');
  } catch (err) {
    setStatus('Copy failed — the address bar holds the same link.');
  }
  setTimeout(() => setStatus(''), 2600);
}

async function applyLayers(keys) {
  const wanted = new Set(keys || []);
  Object.keys(DEFAULT_LAYERS).forEach((k) => { app.layers[k] = wanted.has(k); });
  document.querySelectorAll('[data-layer]').forEach((box) => {
    box.checked = wanted.has(box.dataset.layer);
  });
  await ensureFor(app.layers);
  if (app.layers.tropic || app.layers.ist || app.layers.graticule) layers.ensureGrid();
  layers.applyVisibility();
}

/* Read a #/mode?... link and put the app in that state. */
async function applyHash(parsed, opts = {}) {
  if (!app.ready) return;
  if (!parsed) {
    if (opts.initial) writeHash();
    return;
  }
  const q = parsed.params;

  const theme = q.get('theme');
  if (theme && STYLES[theme]) await setTheme(theme);
  const label = Number(q.get('label'));
  if (Number.isFinite(label) && label > 0) setLabelScale(label);

  if (parsed.mode === 'world') {
    world.applyState({
      metric: q.get('metric') || undefined,
      bloc: q.get('bloc') || undefined,
      ref: q.has('ref') ? q.get('ref') : undefined,
      iso: q.get('iso') || undefined,
    });
    await setMode('world', { keepCamera: true, silent: true });
    if (q.get('iso') && app.world.geo) {
      const f = app.world.geo.features.find((x) => x.properties.iso3 === q.get('iso'));
      if (f) study.openCountry(f.properties);
    }
  } else if (parsed.mode !== 'explore') {
    await setMode(parsed.mode, { keepCamera: true, silent: true });
    const mapId = q.get('map');
    if (mapId) {
      const m = thematic.mapById(mapId);
      if (m) {
        thematic.applyMap(m);
        thematic.markActive(document.querySelector('[data-mode-panel="' + parsed.mode + '"]'));
        /* the map's own title belongs in the tab and in the shared preview */
        setTitle(null);
      }
    }
    if (parsed.mode === 'history' && q.get('sets')) {
      const sets = q.get('sets').split(',').filter(Boolean);
      thematic.setSiteCollections(sets);
      thematic.renderHistoryPanel(document.getElementById('history-panel'));
    }
  } else {
    await setMode('explore', { keepCamera: true, silent: true });
    if (q.has('layers')) await applyLayers(q.get('layers') ? q.get('layers').split(',') : []);
    if (q.get('shade')) setShadeUI(q.get('shade'));
    if (q.get('map')) {
      const m = thematic.mapById(q.get('map'));
      if (m) {
        thematic.applyMap(m);
        setTitle(null);
      }
    }
    const slug = q.get('s');
    if (slug) {
      const entry = app.index.find((e) => e.slug === slug);
      if (entry) await selectState(entry.name, { fit: !q.get('z') });
    } else if (app.districtState || app.selectedId !== null) {
      /* the back button landed on a view without a state: put the atlas back
         the way that view describes it, rather than leaving the last dossier
         open over it */
      layers.clearSelection();
      study.close();
      app.lastDossier = null;
      renderCrumbs('india');
    }
  }

  const z = Number(q.get('z'));
  const c = (q.get('c') || '').split(',').map(Number);
  if (Number.isFinite(z) && c.length === 2 && c.every(Number.isFinite)) {
    app.map.jumpTo({ center: c, zoom: z });
  }
  if (opts.initial) writeHash();
}

/* ------------------------------------------------------------------ guide */
function wireGuide() {
  const guide = document.getElementById('guide');
  if (!guide) return;
  const KEY = 'bm-guide-hidden';

  const welcome = document.getElementById('welcome');
  const open = (firstRun) => {
    guide.hidden = false;
    /* the three-way welcome is for the first visit only; a returning reader
       opening the guide from Help wants the reference, not the pitch */
    if (welcome) welcome.hidden = !firstRun;
  };
  const close = () => { guide.hidden = true; };

  document.getElementById('guide-close')?.addEventListener('click', close);
  document.getElementById('guide-start')?.addEventListener('click', close);
  guide.addEventListener('click', (e) => { if (e.target === guide) close(); });

  const hide = document.getElementById('guide-hide');
  if (hide) {
    hide.checked = localStorage.getItem(KEY) === '1';
    hide.addEventListener('change', () => {
      if (hide.checked) localStorage.setItem(KEY, '1');
      else localStorage.removeItem(KEY);
    });
  }

  guide.querySelectorAll('[data-guide-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      guide.querySelectorAll('[data-guide-tab]').forEach((t) => {
        const on = t === tab;
        t.classList.toggle('is-active', on);
        t.setAttribute('aria-selected', String(on));
      });
      guide.querySelectorAll('[data-guide-panel]').forEach((panel) => {
        panel.hidden = panel.dataset.guidePanel !== tab.dataset.guideTab;
      });
    });
  });

  /* the three welcome actions each close the guide and go somewhere real */
  guide.querySelectorAll('[data-welcome]').forEach((btn) => {
    btn.addEventListener('click', () => {
      close();
      const what = btn.dataset.welcome;
      if (what === 'thematic') setMode('mapsplus');
      else if (app.map) resetView();
    });
  });

  app.hooks.openGuide = () => open(false);

  /* the tour acts on the map instead of describing it */
  document.getElementById('guide-tour')?.addEventListener('click', () => {
    close();
    tour.start(app);
  });

  /* First visit: explain the controls once, then stay out of the way. */
  if (localStorage.getItem(KEY) !== '1') {
    setTimeout(() => {
      if (!localStorage.getItem(KEY)) open(true);
    }, 1200);
  }
}

/* --------------------------------------------------- thematic mode panels */
function renderThematicPanel(mode) {
  if (mode === 'history') {
    thematic.renderHistoryPanel(document.getElementById('history-panel'));
    return;
  }
  const panel = document.querySelector('[data-mode-panel="' + mode + '"]');
  thematic.renderCatalog(panel, mode);
  thematic.markActive(panel);
}

/* -------------------------------------------------------------- layer keys */
const ENSURERS = {
  capitals: () => layers.ensureCapitals(),
  rivers: () => layers.ensureRivers(),
  highways: () => layers.ensureHighways(),
  'highways-sh': () => layers.ensureHighways(),
  'highways-expressway': () => layers.ensureHighways(),
  'highways-other': () => layers.ensureHighways(),
  ranges: () => layers.ensureRanges(),
  glaciers: () => layers.ensureGlaciers(),
  parks: () => layers.ensureParks(),
  'national-parks': () => layers.ensureParks(),
  sanctuaries: () => layers.ensureParks(),
  ramsar: () => layers.ensureRamsar(),
  cities: () => layers.ensureCities(),
  peaks: () => layers.ensurePeaks(),
  physiography: () => layers.ensurePhysiography(),
  maritime: () => layers.ensureMaritime(),
  'intl-borders': () => layers.ensureIntlBorders(),
  coastline: () => layers.ensureCoastline(),
  lakes: () => layers.ensureLakes(),
  railways: () => layers.ensureRailways(),
  airports: () => layers.ensureAirports(),
  'urban-areas': () => layers.ensureUrbanAreas(),
  coalfields: () => layers.ensureCoalfields(),
  'coal-blocks': () => layers.ensureCoalBlocks(),
  'mineral-deposits': () => layers.ensureMineralDeposits(),
  'hydrocarbon-blocks': () => layers.ensureHydrocarbonBlocks(),
  'critical-minerals': () => layers.ensureCriticalMinerals(),
  soils: () => layers.ensureSoils(),
  'climate-zones': () => layers.ensureClimateZones(),
  'power-plants': () => layers.ensurePowerPlants(),
};

/* A commodity family has no file of its own: it filters its parent's source,
   so ticking "Copper" fetches mineral-deposits.geojson once, exactly as ticking
   the parent would. */
MINERAL_GROUPS.forEach((g) => { ENSURERS[g.key] = () => layers.ensureMineralDeposits(); });
CRITICAL_GROUPS.forEach((g) => { ENSURERS[g.key] = () => layers.ensureCriticalMinerals(); });
COAL_GROUPS.forEach((g) => { ENSURERS[g.key] = () => layers.ensureCoalBlocks(); });

async function ensureFor(keys) {
  const jobs = [];
  Object.entries(keys).forEach(([k, on]) => {
    if (on && ENSURERS[k]) jobs.push(ENSURERS[k]().catch((err) => {
      console.error('layer ' + k, err);
      setStatus('Could not load the ' + k + ' layer.', true);
      setTimeout(() => setStatus(''), 3200);
    }));
  });
  await Promise.all(jobs);
}

/* ==========================================================================
   Phase 5 — the shell pass: motion safety, visible focus, keyboard shortcuts,
   phone bottom sheets, dialog focus management, offline support, and the
   mounting points for the UPSC overlays.

   Nothing in this block draws data. The overlays arrive as their own module
   and are mounted through the hooks below, so this file keeps its single job:
   the application shell.
   ========================================================================== */

const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

/* ------------------------------------------------------- motion preference */
/* MapLibre GL JS 6 reads `prefers-reduced-motion: reduce` itself and collapses
   every camera move it is asked to animate — flyTo, easeTo, fitBounds and the
   zoom controls all land instantly, whoever called them. Measured here: a
   600 ms fitBounds takes 6 ms with the setting on, so wrapping the map methods
   would only duplicate the library and, in this version, break fitBounds.
   What is left for us is the CSS half: transitions and animations in
   style.css are switched off by the same media query. */

/* ------------------------------------------------------------ blank map (B) */
/* A blind-map pass needs the boundaries but none of the names. There used to be
   two implementations of this — one here that hid only symbol layers, and one in
   tools.js that also hid every thematic fill — with two different button ids, so
   the weaker one ran and the map kept its place names in a choropleth. tools.js
   owns the behaviour now; this function owns the button, the status line and the
   `app.blank` flag the shortcuts read. */
function setBlankMap(on) {
  const now = toggleBlankMap(app.map, !!on);
  app.blank = now;
  document.body.classList.toggle('is-blank', now);
  ['blank-toggle', 'btn-blank-map', 'opt-blank'].forEach((id) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.classList.toggle('is-active', now);
    btn.setAttribute('aria-pressed', String(now));
  });

  clearTimeout(app.blankTimer);
  if (now) {
    setStatus('Blank map — every name and fill is hidden. Press B again to restore.');
    app.blankTimer = setTimeout(() => setStatus(''), 2800);
  } else {
    setStatus('');
  }
}

/* --------------------------------------------------------- keyboard shortcuts */
/* Esc has to unwind whatever is on top, in the order a user sees it. */
function closeTopLayer() {
  const menu = document.getElementById('options-menu');
  if (menu && !menu.hidden) {
    menu.hidden = true;
    document.getElementById('btn-menu')?.setAttribute('aria-expanded', 'false');
    return;
  }
  const sourcesEl = document.getElementById('sources');
  if (sourcesEl && !sourcesEl.hidden) {
    sourcesEl.hidden = true;
    return;
  }
  const guideEl = document.getElementById('guide');
  if (guideEl && !guideEl.hidden) {
    guideEl.hidden = true;
    return;
  }
  const studyEl = document.getElementById('study');
  if (studyEl && !studyEl.hidden) {
    study.close();
    app.lastDossier = null;
    return;
  }
  if (app.blank) {
    setBlankMap(false);
    return;
  }
  /* on a phone an open sheet covers the map; Esc puts it back down */
  if (window.innerWidth <= 700) {
    ['layers', 'world'].forEach((id) => {
      const el = document.getElementById(id);
      if (el && !el.hidden && !el.classList.contains('is-collapsed')) collapseDrawer(id, true);
    });
  }
}

/* ------------------------------------------------- study notes as a column */
/* the attribution strip is legal text and grows with the reader's font, so the
   floating bars above it are placed from its measured height rather than from a
   guessed 44 px — on a phone the search-and-dock row used to sit on top of it */
function layoutBottomBars() {
  const attrib = document.getElementById('attrib');
  if (!attrib) return;
  const h = Math.round(attrib.getBoundingClientRect().height);
  if (!h) return;
  document.documentElement.style.setProperty('--attrib-h', h + 'px');
  /* The header is one row on a desktop and two on a phone, because the mode
     strip wraps rather than scrolls (a scroll container would clip the Thematic
     Atlas menu). Its height is therefore measured, not assumed: every panel and
     crumb that starts below the header reads --hdr. */
  const bar = document.getElementById('topbar');
  if (bar) {
    const hb = Math.round(bar.getBoundingClientRect().height);
    if (hb) document.documentElement.style.setProperty('--hdr', hb + 'px');
  }
}

/* The notes are a compact card beside the map, not a long panel over it: on a
   wide screen #stage gives up the column's width and the map is a real column
   beside it, so a state opened from a click is still fitted into the space the
   reader can see. On a phone the same card is a bottom sheet and nothing moves.
   (Padding the camera instead fought the fitBounds that follows a selection.) */
function layoutStudySplit() {
  const map = app.map;
  const panel = document.getElementById('study');
  if (!panel) return;
  const asColumn = !panel.hidden && window.innerWidth > 900;
  if (document.body.classList.contains('has-study') === asColumn) return;
  document.body.classList.toggle('has-study', asColumn);
  /* the map must re-measure before the caller fits a state into it */
  if (map && typeof map.resize === 'function') map.resize();
}

function wireShortcuts() {
  document.addEventListener('keyup', (e) => {
    if (e.key === ' ' && document.body.classList.contains('is-peeking')) {
      peekBlank(app.map, false);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target || {};
    const tag = String(t.tagName || '').toLowerCase();
    /* never steal a keystroke from someone who is typing */
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable) return;

    switch (e.key) {
      case '/': {
        const s = document.getElementById('search');
        if (s && document.activeElement !== s) {
          e.preventDefault();
          s.focus();
          s.select();
        }
        break;
      }
      case 'b':
      case 'B':
        e.preventDefault();
        setBlankMap(!app.blank);
        break;
      case 'r':
      case 'R':
        e.preventDefault();
        resetView();
        break;
      case '?':
        e.preventDefault();
        if (app.hooks.openGuide) app.hooks.openGuide();
        break;
      case '+':
      case '=':
        app.map?.zoomIn({ duration: 250 });
        break;
      case '-':
      case '_':
        app.map?.zoomOut({ duration: 250 });
        break;
      case '0':
        resetView();
        break;
      /* the four tools on the dock are reachable from the keyboard, and each
         one's tooltip names its key, so the shortcut is discoverable */
      case 'm':
      case 'M':
        e.preventDefault();
        document.querySelector('[data-dock="measure"]')?.click();
        break;
      case 'n':
      case 'N':
        e.preventDefault();
        document.querySelector('[data-dock="notes"]')?.click();
        break;
      case 'u':
      case 'U':
        e.preventDefault();
        if (e.shiftKey) document.getElementById('ink-redo')?.click();
        else document.getElementById('ink-undo')?.click();
        break;
      case 'p':
      case 'P':
        e.preventDefault();
        screenshot();
        break;
      /* self-testing with the names hidden: hold Space to see them, let go to
         go back to the drill. Only in blind mode, and never while a button has
         focus (Space is that button's own key). */
      case ' ':
        if (!document.body.classList.contains('is-blind-map')) break;
        if (tag === 'button' || tag === 'a' || t.getAttribute?.('role') === 'button') break;
        e.preventDefault();
        peekBlank(app.map, true);
        break;
      case 'Escape':
        closeTopLayer();
        break;
      default:
        break;
    }
  });
}

/* ---------------------------------------------------- phone bottom sheets */
function wireSheets() {
  document.querySelectorAll('.sheet-handle').forEach((handle) => {
    const drawer = handle.closest('.drawer');
    if (!drawer) return;
    let startY = 0;
    let moved = 0;
    let dragging = false;

    const toggle = (want) => {
      if (drawer.id === 'study') {
        study.close();
        app.lastDossier = null;
        return;
      }
      collapseDrawer(drawer.id, want);
      handle.setAttribute('aria-expanded', String(!want));
    };

    handle.addEventListener('pointerdown', (e) => {
      if (window.innerWidth > 700) return;
      dragging = true;
      moved = 0;
      startY = e.clientY;
      drawer.style.transition = 'none';
      try {
        handle.setPointerCapture?.(e.pointerId);
      } catch (err) {
        /* a synthetic or already-released pointer */
      }
    });

    handle.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      moved = e.clientY - startY;
      if (moved > 0) drawer.style.transform = 'translateY(' + Math.min(moved, 140) + 'px)';
    });

    const finish = () => {
      if (!dragging) return;
      dragging = false;
      drawer.style.transition = '';
      drawer.style.transform = '';
      const collapsed = drawer.classList.contains('is-collapsed');
      if (moved > 48 && !collapsed) toggle(true);
      else if (moved < -48 && collapsed) toggle(false);
    };
    handle.addEventListener('pointerup', finish);
    handle.addEventListener('pointercancel', finish);

    /* a tap rather than a drag toggles the sheet */
    handle.addEventListener('click', () => {
      if (window.innerWidth > 700 || Math.abs(moved) > 6) return;
      toggle(drawer.id !== 'study' && !drawer.classList.contains('is-collapsed'));
    });

    handle.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      handle.click();
    });
  });
}

/* ------------------------------------------------- dialog focus management */
/* #guide and #sources are opened from four different places, so the dialog is
   watched rather than each opener being patched: focus moves in, Tab stays
   inside, and focus returns to whatever was focused before. */
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function watchModal(el) {
  if (!el) return;
  let restoreTo = null;
  let trap = null;

  const open = () => {
    if (trap) return;
    restoreTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    trap = (e) => {
      if (e.key !== 'Tab') return;
      const items = Array.from(el.querySelectorAll(FOCUSABLE)).filter(
        (n) => n.offsetParent !== null || n === document.activeElement
      );
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    el.addEventListener('keydown', trap);
    const first = el.querySelector(FOCUSABLE);
    if (first) setTimeout(() => first.focus({ preventScroll: true }), 0);
  };

  const close = () => {
    if (!trap) return;
    el.removeEventListener('keydown', trap);
    trap = null;
    if (restoreTo && typeof restoreTo.focus === 'function') restoreTo.focus({ preventScroll: true });
    restoreTo = null;
  };

  const sync = () => (el.hidden ? close() : open());
  new MutationObserver(sync).observe(el, { attributes: true, attributeFilter: ['hidden'] });
  sync();
}

/* ------------------------------------------------------------ offline (PWA) */
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  /* a service worker needs a secure origin; file:// previews keep working
     without one, which is what the audit scripts and local checks use */
  if (location.protocol !== 'https:' && location.hostname !== 'localhost') return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((err) => {
      console.warn('service worker not registered:', err);
    });
  });
}

/* ---------------------------------------------------------- UPSC overlays */
/* Seven India layers and one world layer, drawn by assets/js/upsc-layers.js.
   This block owns only the rows:

     assets/js/upsc-layers.js
       export const UPSC_LAYERS                          // key -> { label, kind, file, … }
       export function initUpscLayers(map, app)          // binds the rows
       export async function toggleUpscLayer(map, key, on)
       export function rebuildUpscLayers(map)

   The rows must exist in the DOM before initUpscLayers runs, because the module
   binds every [data-upsc-layer] it finds. The gate is data/meta/provenance.json:
   a layer earns a row only once its record is live there, so a missing file can
   never turn into a dead checkbox. */

const UPSC_KEYS = [
  'passes',
  'dams',
  'tiger-reserves',
  'biosphere-reserves',
  'unesco',
  'ports-waterways',
  'places-in-news',
  'world-physical',
];

async function loadUpscLayers() {
  const group = document.getElementById('upsc-group');
  const rows = document.getElementById('upsc-rows');
  const note = document.getElementById('upsc-note');
  const pending = document.getElementById('upsc-pending');
  const worldGroup = document.getElementById('upsc-world-group');
  const worldRows = document.getElementById('upsc-world-rows');
  if (!group || !rows) return;

  /* four different things can go wrong here and each has its own sentence:
     the register, the module, an individual file, or nothing live to show */
  const say = (text, retry) => {
    if (!pending) return;
    pending.innerHTML =
      esc(text) +
      (retry
        ? ' <button class="linkish" id="upsc-retry">Try again</button>'
        : '');
    pending.hidden = false;
    if (retry) {
      const b = document.getElementById('upsc-retry');
      if (b) b.addEventListener('click', () => {
        pending.hidden = true;
        loadUpscLayers();
      });
    }
  };

  let prov = null;
  try {
    prov = await getJSON(DATA + '/meta/provenance.json');
  } catch (err) {
    console.error('provenance register', err);
    say('The provenance register did not load (' + (err && err.message ? err.message : 'request failed') +
        '), so the high-yield overlays cannot be listed yet.', true);
    return;
  }

  const layers = (prov && prov.layers) || {};
  const live = UPSC_KEYS.filter((k) => layers[k] && layers[k].status === 'live');
  if (!live.length) {
    say('The provenance register loaded, but it lists no overlay with a live status, so there is nothing to draw.', false);
    return;
  }

  let mod = null;
  try {
    mod = await import('./upsc-layers.js');
  } catch (err) {
    console.error('upsc-layers.js', err);
    say('The overlays are recorded as live, but their module (assets/js/upsc-layers.js) did not load. ' +
        'A reload usually fixes this.', true);
    return;
  }
  if (!mod || typeof mod.initUpscLayers !== 'function') {
    say('The overlay module loaded but does not export initUpscLayers, so the rows cannot be drawn.', false);
    return;
  }

  const manifest = mod.UPSC_LAYERS || {};
  const rowFor = (key) => {
    const rec = layers[key] || {};
    const entry = manifest[key] || {};
    const label = entry.label || rec.name || key;
    const count = rec.count === null || rec.count === undefined ? null : Number(rec.count);
    const tag = count === null ? entry.kind || '' : count.toLocaleString('en-IN');
    return (
      '<label class="row upsc-row" data-upsc-row="' + esc(key) + '">' +
      '<input type="checkbox" data-upsc-layer="' + esc(key) + '" />' +
      '<i class="sw sw-upsc" aria-hidden="true"></i>' +
      '<span class="row-name">' + esc(label) + '</span>' +
      (tag ? '<span class="tag">' + esc(tag) + '</span>' : '') +
      '<span class="row-state" hidden></span>' +
      '</label>'
    );
  };

  const india = live.filter((k) => k !== 'world-physical');
  const worldKeys = live.filter((k) => k === 'world-physical');

  if (india.length) {
    rows.innerHTML = india.map(rowFor).join('');
    const count = group.querySelector('.count');
    if (count) {
      count.textContent = String(india.length);
      count.dataset.n = String(india.length);
    }
    if (note) note.textContent = 'Each layer loads only when ticked. Hover a pin for its exam note; the source is on every feature.';
    group.hidden = false;
    if (pending) pending.hidden = true;
  } else {
    say('The register lists overlays, but none of them belong to the India atlas.', false);
  }
  if (worldKeys.length && worldRows && worldGroup) {
    worldRows.innerHTML = worldKeys.map(rowFor).join('');
    worldGroup.hidden = false;
  }

  /* the rows are in the DOM now, so the module can bind them — but the bind
     needs a live map. The rows are built by the shell UI, which runs before the
     engine on purpose, so the first call usually has no map yet: it returns and
     the `load` handler calls this again once the map exists. Without this guard
     the whole overlay suite was lost to one TypeError. */
  if (!app.map || upscBound) {
    refreshGroupCounts();
    return;
  }
  upscBound = true;
  try {
    mod.initUpscLayers(app.map, app);
  } catch (err) {
    upscBound = false;
    console.error('upsc-layers: init failed', err);
    if (note) note.textContent = 'The overlay module started but could not attach to the map. Reload to try again.';
    return;
  }
  /* the group header's on/total count was worked out before these rows existed */
  refreshGroupCounts();

  /* belt and braces: a row added after init is bound here. The module binds
     the rows itself, so this only covers rows the module never saw. */
  document.querySelectorAll('[data-upsc-layer]').forEach((box) => {
    if (box.dataset.upscBound) return;
    box.dataset.upscBound = '1';
    if (typeof mod.toggleUpscLayer !== 'function') return;
    box.addEventListener('change', () => {
      mod.toggleUpscLayer(app.map, box.dataset.upscLayer, box.checked).catch((err) => {
        console.error('upsc layer ' + box.dataset.upscLayer, err);
        setStatus('Could not load the ' + box.dataset.upscLayer + ' layer.', true);
        setTimeout(() => setStatus(''), 3200);
      });
    });
  });

  syncLayerSummary();
}

/* ------------------------------------------------------------ page title */
/* Every thematic map and every state is its own page as far as a shared link
   is concerned, so the title and the OG description follow the view. */
const BASE_TITLE = 'Bharat Map — India educational atlas';

function setMeta(selector, attr, value) {
  const el = document.querySelector(selector);
  if (el && value) el.setAttribute(attr, value);
}

function setTitle(place) {
  const map = app.activeMap;
  let title = BASE_TITLE;
  let desc = '';
  if (app.mode === 'world') {
    title = 'World atlas — ' + BASE_TITLE;
    desc = '241 countries and territories, seventeen geopolitical blocs, five global choropleths and a dossier for every country.';
  } else if (map && place === null) {
    title = map.title + ' — ' + BASE_TITLE;
    desc = (map.blurb || '').slice(0, 180) || (map.source || '');
  } else if (place) {
    title = place + ' — ' + BASE_TITLE;
    desc = 'Districts, drainage, physiography and exam notes for ' + place + '.';
  }
  document.title = title;
  setMeta('meta[property="og:title"]', 'content', title);
  if (desc) setMeta('meta[property="og:description"]', 'content', desc);
}

/* -------------------------------------------------------- freshness dots */
/* A dot on a mode whose data changed since this reader last opened it. It is
   cleared the moment the mode is opened, and it is a dot, not a claim: the
   drawer footer carries the date. */
function syncFreshDots() {
  document.querySelectorAll('[data-fresh]').forEach((dot) => {
    const mode = dot.dataset.fresh;
    const seen = seenOn(mode);
    dot.hidden = !!seen && seen >= BUILD.date;
  });
}

/* ------------------------------------------------------- search index idle */
/* 70 KB gzipped on the first keystroke is a visible wait. Fetch it while the
   atlas is idle instead, and let search.js find it already warm. */
function idlePreloadSearch() {
  const run = () => {
    fetch(DATA + '/meta/search-index.json', { cache: 'force-cache' }).catch(() => {});
  };
  if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 4000 });
  else setTimeout(run, 2500);
}

/* ------------------------------------------------------------ hint chip */
/* "Click any country for its dossier" is a standing instruction on the site
   this atlas is measured against. One chip, dismissed for good. */
function showHint(text, key) {
  const chip = document.getElementById('hint-chip');
  if (!chip) return;
  if (localStorage.getItem('bm-hint-' + key) === '1') return;
  chip.textContent = text;
  chip.hidden = false;
  chip.onclick = () => {
    chip.hidden = true;
    localStorage.setItem('bm-hint-' + key, '1');
  };
}

/* ------------------------------------------------------------- feedback */
function feedbackMailto(what) {
  const view = router.build(app.mode, shareParams());
  const subject = 'Bharat Map correction' + (what ? ': ' + what : '');
  const body =
    'What is wrong (a figure, a name, a location):\n\n\n' +
    'What it should be, and the source:\n\n\n' +
    '---\nView: ' + location.origin + location.pathname + view + '\n' +
    'Build: ' + BUILD.label + ' (v' + BUILD.version + ')';
  return 'mailto:' + FEEDBACK_EMAIL + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
}

function wireFeedback() {
  ['drawer-feedback', 'guide-feedback', 'opt-feedback'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', () => { location.href = feedbackMailto(''); });
  });
}

/* ------------------------------------------------------------------ wiring */
/* ------------------------------------------------------- the mode marker */
/* Four destinations, and the reader should always be able to say which one
   they are in without looking for a highlighted tab. */
const MODE_MARK = {
  explore: 'Explore',
  mapsplus: 'Maps+',
  economy: 'Economy',
  history: 'History & Art',
  world: 'World atlas',
};

/* The header answers "where am I, and what am I looking at?" with a path, not a
   caption: India › Maps+ › Population density. The last segment is the map that
   is actually painted, so the header can never describe a map the reader is not
   looking at — layers.js fires bm:activemap on every change of shade. */
function syncModeMarker(mode) {
  const el = document.getElementById('mode-marker');
  if (!el) return;
  const where = MODE_MARK[mode];
  if (!where) {
    el.hidden = true;
    return;
  }
  const parts = ['India', where];
  const map = app.activeMap;
  const thematicMode = mode === 'mapsplus' || mode === 'economy' || mode === 'history';
  if (thematicMode && map && map.title) parts.push(map.title);

  el.innerHTML = parts
    .map((p, i) => {
      const last = i === parts.length - 1;
      return '<span class="crumb' + (last ? ' is-current' : '') + '">' + esc(p) + '</span>';
    })
    .join('<span class="sep" aria-hidden="true">›</span>');
  el.setAttribute('aria-label', 'You are here: ' + parts.join(' › '));
  el.hidden = false;
}

document.addEventListener('bm:activemap', () => syncModeMarker(app.mode));

/* ---------------------------------------------------------- the era scrubber */
/* The draft walks History & Art by century, not by checkbox. Six collections in
   the order they happened, one step at a time; each step draws that collection
   and says what it is, so "which came first?" is answered by the control rather
   than by reading six era strings. */
const eraState = { i: -1 };

function renderEraBar() {
  const bar = document.getElementById('era-bar');
  if (!bar || bar.hidden) return;
  const eras = thematic.historyEras();
  const name = document.getElementById('era-name');
  const years = document.getElementById('era-years');
  const prev = document.getElementById('era-prev');
  const next = document.getElementById('era-next');
  const cur = eras[eraState.i];
  if (!name || !years) return;
  if (!cur) {
    name.textContent = 'Walk the eras';
    years.textContent = eras.length ? eras.length + ' collections, oldest first' : '';
  } else {
    name.textContent = cur.title;
    years.textContent = cur.era + ' · ' + cur.count + ' sites';
  }
  if (prev) prev.disabled = eraState.i <= 0;
  if (next) next.disabled = eraState.i >= eras.length - 1;
}

function stepEra(delta) {
  const eras = thematic.historyEras();
  if (!eras.length) return;
  const from = eraState.i < 0 ? (delta > 0 ? -1 : eras.length) : eraState.i;
  const i = Math.min(eras.length - 1, Math.max(0, from + delta));
  if (i === eraState.i) return;
  eraState.i = i;
  thematic.setSiteCollections([eras[i].key]);
  thematic.refreshHistoryPanel();
  renderEraBar();
  if (app.hooks.refreshHash) app.hooks.refreshHash();
}

function wireEraBar() {
  document.getElementById('era-prev')?.addEventListener('click', () => stepEra(-1));
  document.getElementById('era-next')?.addEventListener('click', () => stepEra(1));
  renderEraBar();
}

/* the bar belongs to History & Art, and it must not claim an era the drawer has
   since switched off */
function syncEraBar(mode) {
  const bar = document.getElementById('era-bar');
  if (!bar) return;
  const inHistory = mode === 'history';
  bar.hidden = !inHistory;
  if (!inHistory) return;
  const active = app.sitesActive || [];
  const eras = thematic.historyEras();
  const only = active.length === 1 ? eras.findIndex((e) => e.key === active[0]) : -1;
  eraState.i = only;
  renderEraBar();
}

/* --------------------------------------------------- the Thematic Atlas menu */
function closeThematicMenu() {
  const menu = document.getElementById('thematic-menu');
  const btn = document.getElementById('mode-thematic');
  if (menu) menu.hidden = true;
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

function wireThematicMenu() {
  const btn = document.getElementById('mode-thematic');
  const menu = document.getElementById('thematic-menu');
  if (!btn || !menu) return;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = menu.hidden;
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (open) menu.querySelector('.menu-item')?.focus();
  });
  document.addEventListener('click', (e) => {
    if (menu.hidden) return;
    if (e.target.closest('#thematic-menu') || e.target.closest('#mode-thematic')) return;
    closeThematicMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !menu.hidden) {
      closeThematicMenu();
      btn.focus();
    }
  });
}


/* ------------------------------------------------- collapsible layer groups */
/* The drawer carries twenty checkboxes across nine groups, which is more than a
   phone screen and about a screen and a half on a laptop. Every group is now a
   disclosure with a master switch and a live on/total count, and the choice of
   which groups are open is remembered per browser — a reader who always wants
   "Drainage & water bodies" open should not have to open it every visit. */
const GROUPS_KEY = 'bharatmap.groups.closed';

/* Only the political frame is open on a first visit. Ten expanded groups came
   to 3,436 px of scrolling — 4.7 screens — before a reader saw the second half
   of the list, so every secondary group now starts folded with its on/total
   count showing. Picking a preset opens the groups that preset uses. */
const DEFAULT_CLOSED = [
  'physical', 'relief', 'water', 'parks', 'mining', 'borders', 'infra', 'upsc',
  'grid', 'shading',
];

/* which groups a preset needs open, so choosing "Ecology" reveals its rows */
const PRESET_GROUPS = {
  political: ['political'],
  physical: ['physical', 'relief'],
  ecology: ['water', 'parks'],
  wetlands: ['water'],
  minerals: ['mining'],
  borders: ['borders', 'infra'],
  upsc: ['upsc'],
  grids: ['grid'],
  clear: ['political'],
};

function closedGroups() {
  try {
    const raw = localStorage.getItem(GROUPS_KEY);
    if (raw === null) return new Set(DEFAULT_CLOSED);
    const parsed = JSON.parse(raw || '[]');
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch (err) {
    return new Set(DEFAULT_CLOSED);
  }
}

function saveClosedGroups(set) {
  try {
    localStorage.setItem(GROUPS_KEY, JSON.stringify([...set]));
  } catch (err) {
    /* private mode: the drawer still works, it just forgets */
  }
}

/* every switch that counts as a layer, including the UPSC rows built at runtime */
function groupBoxes(group) {
  return [
    ...group.querySelectorAll(
      'input[type="checkbox"][data-layer], input[type="checkbox"][data-upsc-layer]'
    ),
  ];
}

function setGroupOpen(group, open, remember) {
  const toggle = group.querySelector('.group-toggle');
  const rows = group.querySelector('.group-rows');
  if (!toggle || !rows) return;
  group.classList.toggle('is-closed', !open);
  toggle.setAttribute('aria-expanded', String(open));
  rows.hidden = !open;
  const key = group.dataset.group;
  if (remember && key) {
    const set = closedGroups();
    if (open) set.delete(key);
    else set.add(key);
    saveClosedGroups(set);
  }
}

/* the count is the point of the group header: "3/5" says three of this group's
   five layers are on, which the group's own rows would take a scroll to work out */
export function refreshGroupCounts() {
  document.querySelectorAll('#layers .group').forEach((group) => {
    const boxes = groupBoxes(group);
    const count = group.querySelector('[data-count]');
    const all = group.querySelector('[data-all]');
    if (!boxes.length) {
      if (count) count.textContent = '';
      if (all) {
        all.checked = false;
        all.indeterminate = false;
        all.disabled = true;
      }
      return;
    }
    const on = boxes.filter((b) => b.checked).length;
    if (count) count.textContent = on + '/' + boxes.length;
    if (all) {
      all.disabled = false;
      all.checked = on === boxes.length;
      all.indeterminate = on > 0 && on < boxes.length;
    }
  });
}

function openPresetGroups(key) {
  const want = PRESET_GROUPS[key];
  if (!want) return;
  const set = closedGroups();
  want.forEach((k) => {
    const group = document.querySelector('#layers .group[data-group="' + k + '"]');
    if (group) setGroupOpen(group, true, false);
    set.delete(k);
  });
  saveClosedGroups(set);
}

function wireGroups() {
  const closed = closedGroups();
  /* the layers drawer and the world drawer now use the same disclosure, so one
     wiring covers both and they cannot drift apart */
  document.querySelectorAll('#layers .group, #world .group').forEach((group) => {
    const key = group.dataset.group || '';
    if (!group.querySelector('.group-toggle')) return;
    setGroupOpen(group, !closed.has(key), false);

    const toggle = group.querySelector('.group-toggle');
    toggle.addEventListener('click', () => {
      setGroupOpen(group, group.classList.contains('is-closed'), true);
    });

    /* the ⓘ beside the group name is the only way to the prose about that
       group: the switches above it stay a list of switches */
    const info = group.querySelector('.group-info');
    const infoNotes = info ? document.getElementById(info.getAttribute('aria-controls')) : null;
    if (info && infoNotes) {
      info.addEventListener('click', () => {
        const open = infoNotes.hidden;
        infoNotes.hidden = !open;
        info.setAttribute('aria-expanded', String(open));
      });
    }

    /* the master switch walks the same rows the preset walker does, so a layer
       that needs a file still gets its file */
    const all = group.querySelector('[data-all]');
    if (all) {
      all.addEventListener('change', async () => {
        const want = all.checked;
        all.indeterminate = false;
        for (const box of groupBoxes(group)) {
          if (box.checked === want) continue;
          box.checked = want;
          box.dispatchEvent(new Event('change'));
        }
        refreshGroupCounts();
      });
    }
  });

  const master = document.getElementById('groups-toggle');
  if (master) {
    master.addEventListener('click', () => {
      const anyOpen = [...document.querySelectorAll('#layers .group')].some(
        (g) => g.querySelector('.group-toggle') && !g.classList.contains('is-closed')
      );
      const set = closedGroups();
      document.querySelectorAll('#layers .group').forEach((group) => {
        setGroupOpen(group, !anyOpen, false);
        const key = group.dataset.group;
        if (!key) return;
        if (anyOpen) set.add(key);
        else set.delete(key);
      });
      saveClosedGroups(set);
      master.setAttribute('aria-expanded', String(!anyOpen));
      master.title = anyOpen ? 'Expand every layer group' : 'Collapse every layer group';
    });
  }

  refreshGroupCounts();
}

/* --------------------------------------------------- what is on right now */
/* The drawer can carry twenty checkboxes across eight groups. A compact
   "On now" strip means a learner can see the current setup without scrolling,
   and turn one thing off without hunting for its row. */
function rowLabelFor(box) {
  const row = box.closest('.row');
  if (!row) return box.dataset.layer || '';
  const name = row.querySelector('.row-name');
  return (name ? name.textContent : row.textContent).trim().replace(/\s+/g, ' ');
}

function syncLayerSummary() {
  const on = [];
  document.querySelectorAll('#layers [data-layer]').forEach((box) => {
    if (box.checked) on.push({ key: 'layer:' + box.dataset.layer, name: rowLabelFor(box), box });
  });
  document.querySelectorAll('[data-upsc-layer]').forEach((box) => {
    if (box.checked) on.push({ key: 'upsc:' + box.dataset.upscLayer, name: rowLabelFor(box), box });
  });

  const count = document.getElementById('active-count');
  if (count) {
    count.textContent = on.length + ' on';
    count.hidden = false;
  }

  const strip = document.getElementById('active-layers');
  const chips = document.getElementById('active-chips');
  /* the dock is the only place the count can live once the drawer is shut */
  const dockCount = document.getElementById('dock-layers-count');
  if (dockCount) {
    dockCount.textContent = String(on.length);
    dockCount.hidden = false;
    const layersBtn = document.querySelector('[data-dock="layers"]');
    if (layersBtn) layersBtn.setAttribute('aria-label', 'Layers, ' + on.length + ' on');
  }
  if (!strip || !chips) return;

  /* the three that are always on are the atlas itself: naming them every time
     is noise, so the strip speaks up only when there is a real choice on top */
  const extra = on.filter((o) => !['layer:states', 'layer:state-labels', 'layer:districts'].includes(o.key));
  if (!extra.length) {
    strip.hidden = true;
    chips.innerHTML = '';
    return;
  }
  strip.hidden = false;
  const shown = extra.slice(0, 6);
  chips.innerHTML =
    shown
      .map(
        (o) =>
          '<button class="active-chip" data-off="' +
          esc(o.key) +
          '" title="Turn this off">' +
          esc(o.name) +
          '<svg class="ico" aria-hidden="true"><use href="#i-close"/></svg></button>'
      )
      .join('') +
    (extra.length > shown.length
      ? '<span class="active-more">+' + (extra.length - shown.length) + ' more</span>'
      : '');

  chips.querySelectorAll('[data-off]').forEach((b) => {
    b.addEventListener('click', async () => {
      const key = b.dataset.off;
      if (key.startsWith('layer:')) {
        const name = key.slice(6);
        const box = document.querySelector('[data-layer="' + name + '"]');
        if (box) {
          box.checked = false;
          box.dispatchEvent(new Event('change'));
        }
      } else {
        const name = key.slice(5);
        const box = document.querySelector('[data-upsc-layer="' + name + '"]');
        if (box) {
          box.checked = false;
          box.dispatchEvent(new Event('change'));
        }
      }
      syncLayerSummary();
    });
  });
}

/* the UPSC preset and Clear all both walk the same rows: they are generated
   from the provenance register, so they are not in the static PRESETS table */
async function toggleEveryUpscRow(on) {
  const boxes = [...document.querySelectorAll('[data-upsc-layer]')];
  for (const box of boxes) {
    if (box.checked === on) continue;
    box.checked = on;
    box.dispatchEvent(new Event('change'));
  }
}

/* --------------------------------------------------- the preset row's state */
/* Political, Physical, Ecology and Grids are secondary buttons that behave like
   radio buttons: one is in force at a time, it says so, and the moment the
   reader ticks a box by hand the row admits the setup is now Custom rather than
   leaving a preset highlighted over a map it no longer describes. */
function setPresetActive(key) {
  document.querySelectorAll('[data-preset]').forEach((btn) => {
    const on = Boolean(key) && btn.dataset.preset === key;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', String(on));
  });
  const state = document.getElementById('preset-state');
  const text = document.getElementById('preset-state-text');
  if (!state) return;
  if (key) {
    state.hidden = true;
    return;
  }
  state.hidden = false;
  if (text) text.textContent = 'Custom — layers changed by hand';
}

function wireUI() {
  /* theme */
  document.querySelectorAll('[data-theme-btn]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.themeBtn === app.theme);
    btn.addEventListener('click', () => { setTheme(btn.dataset.themeBtn); });
  });

  /* label size */
  document.querySelectorAll('[data-label]').forEach((btn) => {
    btn.classList.toggle('is-active', Number(btn.dataset.label) === app.labelScale);
    btn.addEventListener('click', () => { setLabelScale(Number(btn.dataset.label)); });
  });

  /* modes — the header buttons and the three items inside the Thematic Atlas
     menu share one wiring, because they all carry data-mode */
  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      closeThematicMenu();
      setMode(btn.dataset.mode);
    });
  });
  wireThematicMenu();

  /* layer checkboxes */
  document.querySelectorAll('[data-layer]').forEach((box) => {
    box.addEventListener('change', async () => {
      const key = box.dataset.layer;
      if (box.checked) await ensureFor({ [key]: true });
      layers.setVisibility(key, box.checked);
      /* the legend describes every symbol that is on, so it follows the
         checkboxes, not only the shading */
      layers.renderLegend();
      syncLayerSummary();
      refreshGroupCounts();
      /* a hand-ticked box means the reader has left the preset they started on */
      setPresetActive(null);
    });
  });

  wireGroups();

  /* presets */
  /* Every preset names every layer key, on or off, so picking one really does
     leave the map in a known state rather than layering onto the last one. */
  const OFF = {
    capitals: false, cities: false, highways: false, rivers: false, ranges: false,
    glaciers: false, peaks: false, physiography: false, maritime: false,
    lakes: false,
    parks: false, 'national-parks': false, sanctuaries: false, ramsar: false,
    'intl-borders': false, coastline: false, railways: false, airports: false,
    'urban-areas': false, coalfields: false, 'coal-blocks': false,
    'mineral-deposits': false, 'hydrocarbon-blocks': false, 'critical-minerals': false,
    tropic: false, ist: false, graticule: false,
  };
  const BASE = { states: true, 'state-labels': true, districts: true };
  const PRESETS = {
    political: { ...BASE, ...OFF, capitals: true, cities: true, 'urban-areas': true },
    physical: { ...BASE, ...OFF, ranges: true, glaciers: true, peaks: true, physiography: true, rivers: true, lakes: true, tropic: true },
    ecology: { ...BASE, ...OFF, rivers: true, parks: true, 'national-parks': true, sanctuaries: true, ramsar: true },
    wetlands: { ...BASE, ...OFF, ramsar: true },
    minerals: { ...BASE, ...OFF, coalfields: true, 'mineral-deposits': true, 'hydrocarbon-blocks': true },
    borders: { ...BASE, ...OFF, highways: true, railways: true, airports: true, 'intl-borders': true, coastline: true },
    grids: { ...BASE, ...OFF, tropic: true, ist: true, graticule: true },
    clear: { ...BASE, ...OFF, 'state-labels': false },
  };

  document.querySelectorAll('[data-preset]').forEach((btn) => {
    const key = btn.dataset.preset;
    const desc = btn.dataset.desc || '';
    const note = document.getElementById('preset-desc');
    const say = () => { if (note && desc) note.textContent = desc; };
    btn.addEventListener('mouseenter', say);
    btn.addEventListener('focus', say);
    btn.addEventListener('click', async () => {
      say();
      /* the UPSC preset is the one that is not a fixed set of checkboxes: it
         is whatever the provenance register published as live */
      if (key === 'upsc') {
        await toggleEveryUpscRow(true);
        syncLayerSummary();
        return;
      }
      const preset = PRESETS[key];
      if (!preset) return;
      if (key === 'clear' || key === 'ecology' || key === 'physical') await toggleEveryUpscRow(false);
      await ensureFor(preset);
      if (preset.tropic || preset.ist || preset.graticule) layers.ensureGrid();
      Object.entries(preset).forEach(([k, v]) => {
        app.layers[k] = v;
        const box = document.querySelector('[data-layer="' + k + '"]');
        if (box) box.checked = v;
      });
      layers.applyVisibility();
      layers.renderLegend();
      syncLayerSummary();
      refreshGroupCounts();
      setPresetActive(key);
      openPresetGroups(key);
    });
  });

  /* layer filter, with a clear control that only appears once it has text */
  const filter = document.getElementById('layer-filter');
  const filterClear = document.getElementById('layer-filter-clear');
  if (filter) {
    const applyFilter = () => {
      const q = filter.value.trim().toLowerCase();
      if (filterClear) filterClear.hidden = !q;
      document.querySelectorAll('#layers .group').forEach((group) => {
        let shown = 0;
        group.querySelectorAll('.row').forEach((row) => {
          const hit = !q || row.textContent.toLowerCase().includes(q);
          row.hidden = !hit;
          if (hit) shown += 1;
        });
        group.hidden = shown === 0;
        /* a filter is a hunt for a switch, not for the prose: close any open
           note so the matches sit next to each other */
        if (q) {
          const info = group.querySelector('.group-info');
          const notes = info && document.getElementById(info.getAttribute('aria-controls'));
          if (notes && !notes.hidden) {
            notes.hidden = true;
            info.setAttribute('aria-expanded', 'false');
          }
        }
        /* a filtered group is opened: hiding the row inside a closed disclosure
           would look like no match at all */
        if (q && shown) setGroupOpen(group, true, false);
      });
    };
    filter.addEventListener('input', applyFilter);
    if (filterClear) {
      filterClear.addEventListener('click', () => {
        filter.value = '';
        applyFilter();
        filter.focus();
      });
    }
  }

  /* data shading */
  document.querySelectorAll('input[name="shade"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      if (radio.checked) setShadeUI(radio.value);
    });
  });

  /* buttons */
  const on = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', fn);
  };
  on('btn-measure', () => toggleMeasure());
  on('btn-notes', () => toggleNotes());
  on('btn-shot', screenshot);
  on('blank-toggle', () => setBlankMap(!app.blank));
  on('btn-share', shareLink);
  const toggleFullscreen = () => {
    const btn = document.getElementById('btn-full');
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
    /* the icon follows the state, so the control never lies about what it does */
    setTimeout(() => {
      const on2 = !!document.fullscreenElement;
      if (btn) {
        btn.setAttribute('aria-pressed', String(on2));
        btn.setAttribute('aria-label', on2 ? 'Leave fullscreen' : 'Fullscreen');
        btn.title = on2 ? 'Leave fullscreen' : 'Fullscreen';
        const use = btn.querySelector('use');
        if (use) use.setAttribute('href', on2 ? '#i-collapse' : '#i-expand');
      }
      const opt = document.getElementById('opt-full');
      if (opt) opt.textContent = on2 ? 'Leave fullscreen' : 'Fullscreen';
    }, 60);
  };
  on('btn-full', toggleFullscreen);
  /* the same three utilities, in the options menu, for medium widths */
  on('opt-share', shareLink);
  on('opt-shot', screenshot);
  on('opt-full', toggleFullscreen);
  on('layers-toggle', () => collapseLayers(!document.getElementById('layers').classList.contains('is-collapsed')));
  on('study-close', () => { study.close(); app.lastDossier = null; });

  /* the dock: one bar for every panel and drawing tool */
  document.querySelectorAll('[data-dock]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kind = btn.dataset.dock;
      if (kind === 'search') {
        const s = document.getElementById('search');
        /* on a phone the floating search bar stands down for the dock, so the
           dock brings it back — full width, at the top centre — for as long as
           the reader is searching. Without this the dock's Search button
           focused a field inside a display:none parent and did nothing. */
        document.body.classList.add('is-search-open');
        if (s) { s.focus(); s.select(); }
      } else if (kind === 'layers') {
        const el = document.getElementById('layers');
        const collapsed = el.classList.contains('is-collapsed');
        collapseLayers(!collapsed);
        btn.setAttribute('aria-expanded', String(collapsed));
      } else if (kind === 'study') {
        const el = document.getElementById('study');
        if (el.hidden) {
          /* nothing picked yet: open the state the atlas is looking at */
          if (app.lastDossier) {
            app.hooks.studyRefresh();
          } else if (app.districtState) {
            selectState(app.districtState, { fit: false });
          } else {
            setStatus('Click a state first — its notes open here.');
            setTimeout(() => setStatus(''), 2600);
          }
        } else {
          study.close();
          app.lastDossier = null;
        }
      } else if (kind === 'measure') {
        toggleMeasure();
        btn.setAttribute('aria-pressed', String(!!(app.measure && app.measure.active)));
      } else if (kind === 'notes') {
        toggleNotes();
        btn.setAttribute('aria-pressed', String(!!(app.notesTool && app.notesTool.active)));
      } else if (kind === 'more') {
        const menu = document.getElementById('options-menu');
        const open = !!(menu && menu.hidden);
        if (menu) menu.hidden = !open;
        document.getElementById('btn-menu')?.setAttribute('aria-expanded', String(open));
        btn.setAttribute('aria-expanded', String(open));
      }
    });
  });

  /* guide, tour and the two on-map toggles that used to be pills only */
  on('btn-help', () => { if (app.hooks.openGuide) app.hooks.openGuide(); });
  on('opt-relief', () => document.getElementById('relief-toggle')?.click());
  on('opt-blank', () => setBlankMap(!app.blank));
  wireFeedback();
  wireEraBar();

  /* layer counts are visual only in the markup; announce them (WCAG 1.3.1) */
  document.querySelectorAll('#layers .group').forEach((g) => {
    const count = g.querySelector('.count');
    const n = g.querySelectorAll('.row').length;
    if (!count || !n) return;
    const heading = g.querySelector('h3');
    if (heading) heading.setAttribute('aria-describedby', 'count-' + (heading.textContent || '').trim().replace(/\W+/g, '-'));
    count.id = 'count-' + (heading ? (heading.textContent || '').trim().replace(/\W+/g, '-') : 'group');
    count.textContent = String(n);
    count.dataset.n = String(n);
  });

  syncFreshDots();
  legend.initLegend();
  setTitle(null);
  syncLayerSummary();
  syncModeMarker(app.mode);
  syncEraBar(app.mode);

  /* geographical relief */
  const relief = document.getElementById('relief-toggle');
  if (relief) {
    relief.addEventListener('click', async () => {
      const on2 = !app.relief;
      relief.setAttribute('aria-pressed', String(on2));
      relief.classList.toggle('is-active', on2);
      try {
        await layers.setRelief(on2);
      } catch (err) {
        console.error('relief', err);
        setStatus('Elevation tiles could not be loaded.', true);
        setTimeout(() => setStatus(''), 3200);
      }
    });
  }

  /* map controls */
  document.querySelectorAll('[data-ctrl]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kind = btn.dataset.ctrl;
      const map = app.map;
      if (!map) return;
      if (kind === 'zoom-in') map.zoomIn({ duration: 300 });
      else if (kind === 'zoom-out') map.zoomOut({ duration: 300 });
      else if (kind === 'pan') {
        const on2 = btn.getAttribute('aria-pressed') !== 'true';
        btn.setAttribute('aria-pressed', String(on2));
        btn.classList.toggle('is-active', on2);
        if (on2) map.dragPan.disable();
        else map.dragPan.enable();
        map.getCanvas().style.cursor = on2 ? 'grab' : '';
      } else if (kind === 'reset') {
        resetView();
      }
    });
  });

  /* the world drawer's two study tabs: the sections are already in the DOM, so
     a tab only decides which half of them is visible */
  const worldBody = document.getElementById('world-body');
  if (worldBody) {
    worldBody.dataset.tab = 'physical';
    document.querySelectorAll('[data-world-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        worldBody.dataset.tab = tab.dataset.worldTab;
        document.querySelectorAll('[data-world-tab]').forEach((t) => {
          const on = t === tab;
          t.classList.toggle('is-active', on);
          t.setAttribute('aria-selected', String(on));
        });
      });
    });
  }

  /* flat map or 3D globe: MapLibre 6 can do both, and great-circle work reads
     better on the sphere. Guarded, because the projection call is optional. */
  const globe = document.getElementById('world-globe');
  if (globe) {
    globe.addEventListener('click', () => {
      const m = app.map;
      if (!m || typeof m.setProjection !== 'function') {
        setStatus('This browser cannot switch to a globe — the flat map stays.');
        setTimeout(() => setStatus(''), 3000);
        return;
      }
      const on = globe.getAttribute('aria-pressed') !== 'true';
      try {
        m.setProjection({ type: on ? 'globe' : 'mercator' });
        globe.setAttribute('aria-pressed', String(on));
        globe.textContent = on ? 'Flat' : 'Globe';
      } catch (err) {
        setStatus('The globe view failed to load — the flat map stays.');
        setTimeout(() => setStatus(''), 3000);
      }
    });
  }

  /* the phone search bar closes again on Escape or when the field is left */
  const searchField = document.getElementById('search');
  if (searchField) {
    searchField.addEventListener('blur', () => {
      setTimeout(() => {
        if (document.activeElement !== searchField) document.body.classList.remove('is-search-open');
      }, 160);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') document.body.classList.remove('is-search-open');
    });
  }

  /* keyboard: /, Q, B, R, M, N, U, P, +, −, 0, Esc */
  wireShortcuts();

  /* the study notes sit beside the map rather than on top of it: the map pads
     the width the column covers, so a state opened from a click stays centred
     in the space the reader can actually see */
  window.addEventListener('resize', () => { layoutStudySplit(); layoutBottomBars(); });
  app.hooks.studyLayout = () => layoutStudySplit();
  layoutBottomBars();
  /* the web fonts land after first paint and change the strip's height */
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => layoutBottomBars());
  }

  /* hooks used by the layer and panel modules */
  app.hooks.crumbs = renderCrumbs;
  app.hooks.resetView = resetView;
  app.hooks.focusDistrict = layers.focusDistrict;
  app.hooks.selectState = (name, opts) => selectState(name, opts);
  app.hooks.clickState = (props) => {
    if (app.quiz && app.quiz.intercept && app.quiz.intercept('state', props.st_code)) return;
    if (app.measure && app.measure.active) return;
    selectState(props.st_nm);
  };
  app.hooks.clickDistrict = (props) => {
    if (app.quiz && app.quiz.intercept && app.quiz.intercept('district', props.dt_code)) return;
    app.lastDossier = { kind: 'district', props };
    study.openDistrict(props);
    renderCrumbs('district', { state: props.st_nm, district: props.district });
    writeHash({ push: true });
  };
  /* the study panel asks for the layers that explain the dossier it is showing */
  app.hooks.showLayers = async (keys) => {
    const wanted = keys.filter((k) => k in app.layers);
    await ensureFor(Object.fromEntries(wanted.map((k) => [k, true])));
    wanted.forEach((k) => {
      app.layers[k] = true;
      const box = document.querySelector('[data-layer="' + k + '"]');
      if (box) box.checked = true;
    });
    layers.applyVisibility();
    layers.renderLegend();
    syncLayerSummary();
    setStatus('Showing ' + wanted.join(', ') + '.');
    setTimeout(() => setStatus(''), 2600);
  };
  app.hooks.screenshot = screenshot;
  app.hooks.studyRefresh = () => {
    const d = app.lastDossier;
    if (!d) return;
    if (d.kind === 'state') study.openState(d.props);
    else if (d.kind === 'district') study.openDistrict(d.props);
  };
  app.hooks.refreshHash = () => {
    if (app.map) writeHash({ push: true });
    setTitle(null);
  };
  app.hooks.setMode = (mode) => setMode(mode);
  app.hooks.refreshLayerCounts = () => refreshGroupCounts();
  app.hooks.worldPhysicalVisibility = () => worldPhysical.applyVisibility();
  app.hooks.worldLegend = () => world.renderLegend();
  app.hooks.ensureLayer = (keys) => ensureFor(keys);
  app.hooks.link = () => { writeHash(); return router.link(); };
  app.hooks.hashChanged = writeHash;
  app.hooks.worldReset = worldReset;
  app.hooks.openCountry = (props) => study.openCountry(props);
  app.hooks.clickCountry = (props) => {
    if (app.quiz && app.quiz.intercept && app.quiz.intercept('world', props.iso3)) return;
    if (!props || !props.iso3) return;
    world.focusCountry(props.iso3);
    writeHash({ push: true });
  };

  renderCrumbs('india');
  /* On a phone the layers drawer is a bottom sheet: open at boot it covers the
     map before the reader has seen it, so it starts collapsed and the dock
     button opens it. On a desktop it stays a side panel, as designed. */
  if (window.innerWidth <= 700) collapseLayers(true);
  wireOptionsMenu();
  sources.init();   /* PHASE-3: wire the "Data & sources" buttons */
  document.querySelectorAll('#layers .group').forEach((g) => {
    const count = g.querySelector('.count');
    if (count) {
      const n = g.querySelectorAll('.row').length;
      count.dataset.n = String(n);
      count.textContent = String(n);
    }
  });

  /* on a phone the drawer would cover the map — start it collapsed */
  if (window.innerWidth <= 700) collapseLayers(true);

  wireSheets();
  watchModal(document.getElementById('guide'));
  watchModal(document.getElementById('sources'));
  registerServiceWorker();
  loadUpscLayers();
  wireUpscRowState();
  syncBuildStamp();
}

/* the drawer footer is where a returning reader looks for freshness */
function syncBuildStamp() {
  const el = document.getElementById('build-stamp');
  if (el) el.textContent = BUILD.label + ' · build ' + BUILD.version + ' · ' + BUILD.stats;
}

/* Per-row state for the UPSC overlays: a 289 KB parks file must never load with
   zero feedback, and a failed file must offer its own retry instead of a generic
   toast that has already gone by the time the reader looks up. The state is
   spelled out in words, not carried by colour alone. */
function wireUpscRowState() {
  document.addEventListener('bm:upsc-state', (e) => {
    const d = (e && e.detail) || {};
    const row = document.querySelector('[data-upsc-row="' + d.key + '"]');
    if (!row) return;
    let state = row.querySelector('.row-state');
    if (!state) {
      state = document.createElement('span');
      state.className = 'row-state';
      row.appendChild(state);
    }
    state.className = 'row-state';
    state.hidden = false;

    if (d.state === 'loading') {
      state.classList.add('is-loading');
      state.innerHTML = '<span class="spinner" aria-hidden="true"></span>Loading…';
    } else if (d.state === 'error') {
      state.classList.add('is-error');
      state.innerHTML =
        '<svg class="ico" aria-hidden="true"><use href="#i-alert"/></svg>' +
        '<button class="row-retry" type="button">Retry</button>';
      const retry = state.querySelector('.row-retry');
      if (retry) {
        retry.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const box = row.querySelector('[data-upsc-layer]');
          if (!box) return;
          box.checked = true;
          box.dispatchEvent(new Event('change'));
        });
      }
    } else if (d.state === 'hidden') {
      state.hidden = true;
    } else {
      state.classList.add('is-on');
      state.innerHTML =
        '<svg class="ico" aria-hidden="true"><use href="#i-check"/></svg>On' +
        (d.count ? ' · ' + Number(d.count).toLocaleString('en-IN') : '');
    }
  });
}

/* exposed for debugging in the browser console */
window.BM = app;

boot().catch((err) => {
  console.error(err);
  fatal('The map could not start: ' + (err && err.message ? err.message : err));
});
