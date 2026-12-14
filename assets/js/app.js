/* app.js — boots the map, wires the interface, owns breadcrumbs and the theme. */

import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';
import { DATA, STYLES, INDIA_BOUNDS, INDIA_CENTER } from './config.js';
import { app, getJSON, setStatus } from './state.js';
import * as layers from './layers.js';
import * as study from './study-panel.js';
import { initSearch } from './search.js';
import { initTools, toggleMeasure, toggleNotes, notesCanvas } from './tools.js';

/* ------------------------------------------------------------------ theme */
const savedTheme = localStorage.getItem('bm-theme');
if (savedTheme && STYLES[savedTheme]) {
  app.theme = savedTheme;
  document.documentElement.dataset.theme = savedTheme;
}

/* --------------------------------------------------- boot failure handling */
function fatal(msg) {
  if (typeof window.__bmFatal === 'function') window.__bmFatal(msg);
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

/* --------------------------------------------------------------- the map */
async function boot() {
  setStatus('Loading map…');

  if (window.BharatMap && window.BharatMap.install) {
    try { window.BharatMap.install(maplibregl); } catch (err) { console.warn(err); }
  }

  const style = await fixedStyle(app.theme);

  app.map = new maplibregl.Map({
    container: 'map',
    style,
    center: INDIA_CENTER,
    zoom: 3.6,
    minZoom: 2.6,
    maxZoom: 12,
    hash: true,
    preserveDrawingBuffer: true,
    attributionControl: { compact: true },
  });

  const map = app.map;

  /* the zoom, pan and reset buttons are ours (bottom right), so no
     NavigationControl here — only the attribution stays built in */

  map.on('zoom', updateScalebar);
  map.on('move', updateScalebar);
  map.on('load', updateScalebar);

  map.on('load', async () => {
    app.mapLoaded = true;
    try {
      const [index, notes, indicators, statesGeo] = await Promise.all([
        getJSON(DATA + '/districts/_index.json'),
        getJSON(DATA + '/notes/states-notes.json'),
        getJSON(DATA + '/meta/indicators.json'),
        getJSON(DATA + '/india-states.geojson'),
      ]);
      app.index = index;
      app.notes = notes;
      app.indicators = indicators;
      layers.loadStates(statesGeo);
      app.ready = true;
      if (typeof window.__bmBooted === 'function') window.__bmBooted();
      /* a phone cannot show the country at the desktop framing — fit it */
      if (window.innerWidth <= 700) {
        map.fitBounds(INDIA_BOUNDS, { padding: { top: 54, bottom: 62, left: 6, right: 6 }, duration: 0 });
      }
      setStatus('');
      openFromUrl();
    } catch (err) {
      console.error(err);
      fatal('Could not load the boundary data: ' + err.message);
    }
  });

  map.on('style.load', () => {
    if (app.ready) layers.rebuild();
  });

  /* nothing on the page works if the basemap never finishes: say so. A slow
     connection can take a while, so this only speaks up once it is clearly stuck. */
  setTimeout(() => {
    if (!app.mapLoaded) fatal('The basemap is taking too long to load. Check your connection, then retry.');
  }, 20000);

  wireUI();
  initTools();
  updateScalebar();
  await initSearch();
}

/* ------------------------------------------------------- scale / context bar */
const CONTEXT = [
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
  study.openState(props);
  renderCrumbs('state', { state: name });
}

function resetView() {
  layers.clearSelection();
  study.close();
  renderCrumbs('india');
  if (app.map) app.map.fitBounds(INDIA_BOUNDS, { padding: layers.fitPadding(20), duration: 600 });

  /* on a phone the drawer would cover the map — start it collapsed */
  if (window.innerWidth <= 700) collapseLayers(true);
}

function collapseLayers(collapsed) {
  const el = document.getElementById('layers');
  if (!el) return;
  el.classList.toggle('is-collapsed', collapsed);
  const t = document.getElementById('layers-toggle');
  if (t) {
    t.textContent = collapsed ? '+' : '–';
    t.setAttribute('aria-expanded', String(!collapsed));
  }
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
  const closeGuide = () => { if (guide) guide.hidden = true; };
  document.getElementById('opt-guide')?.addEventListener('click', openGuide);
  document.getElementById('guide-close')?.addEventListener('click', closeGuide);
  guide?.addEventListener('click', (e) => { if (e.target === guide) closeGuide(); });

  document.getElementById('opt-link')?.addEventListener('click', async () => {
    const url = location.href;
    try {
      await navigator.clipboard.writeText(url);
      setStatus('Link copied.');
    } catch {
      setStatus('Copy failed — the address bar has the same link.');
    }
    setOpen(false);
    setTimeout(() => setStatus(''), 2400);
  });
}

/* -------------------------------------------------------------- layer keys */
const ENSURERS = {
  capitals: () => layers.ensureCapitals(),
  rivers: () => layers.ensureRivers(),
  highways: () => layers.ensureHighways(),
  ranges: () => layers.ensureRanges(),
  glaciers: () => layers.ensureGlaciers(),
  parks: () => layers.ensureParks(),
  ramsar: () => layers.ensureRamsar(),
};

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

/* ------------------------------------------------------------------ wiring */
function wireUI() {
  /* theme */
  document.querySelectorAll('[data-theme-btn]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.themeBtn === app.theme);
    btn.addEventListener('click', async () => {
      const name = btn.dataset.themeBtn;
      if (name === app.theme) return;
      app.theme = name;
      document.documentElement.dataset.theme = name;
      localStorage.setItem('bm-theme', name);
      document.querySelectorAll('[data-theme-btn]').forEach((b) =>
        b.classList.toggle('is-active', b === btn)
      );
      const style = await fixedStyle(name);
      app.map.setStyle(style);
    });
  });

  /* label size */
  document.querySelectorAll('[data-label]').forEach((btn) => {
    btn.addEventListener('click', () => {
      app.labelScale = Number(btn.dataset.label);
      document.querySelectorAll('[data-label]').forEach((b) =>
        b.classList.toggle('is-active', b === btn)
      );
      layers.applyPaints();
    });
  });

  /* modes — only Explore exists; switching away clears its overlays so a
     future mode never inherits another mode's layers */
  document.querySelectorAll('.mode').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.mode === 'explore') return;
      layers.clearModeLayers();
      setStatus(btn.textContent + ' mode is not built yet — the Explore atlas comes first.');
      setTimeout(() => setStatus(''), 3200);
    });
  });

  /* layer checkboxes */
  document.querySelectorAll('[data-layer]').forEach((box) => {
    box.addEventListener('change', async () => {
      const key = box.dataset.layer;
      if (box.checked) await ensureFor({ [key]: true });
      layers.setVisibility(key, box.checked);
    });
  });

  /* presets */
  const PRESETS = {
    political: { states: true, 'state-labels': true, districts: true, capitals: true, highways: true, rivers: false, ranges: false, glaciers: false, parks: false, ramsar: false, tropic: false, ist: false, graticule: false },
    physical: { states: true, 'state-labels': true, districts: true, capitals: false, highways: false, rivers: true, ranges: true, glaciers: true, parks: false, ramsar: false, tropic: true, ist: false, graticule: false },
    ecology: { states: true, 'state-labels': true, districts: true, capitals: false, highways: false, rivers: true, ranges: false, glaciers: false, parks: true, ramsar: true, tropic: false, ist: false, graticule: false },
    grids: { states: true, 'state-labels': true, districts: true, capitals: false, highways: false, rivers: false, ranges: false, glaciers: false, parks: false, ramsar: false, tropic: true, ist: true, graticule: true },
    clear: { states: true, 'state-labels': false, districts: true, capitals: false, highways: false, rivers: false, ranges: false, glaciers: false, parks: false, ramsar: false, tropic: false, ist: false, graticule: false },
  };

  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const preset = PRESETS[btn.dataset.preset];
      if (!preset) return;
      await ensureFor(preset);
      if (preset.tropic || preset.ist || preset.graticule) layers.ensureGrid();
      Object.entries(preset).forEach(([k, v]) => {
        app.layers[k] = v;
        const box = document.querySelector('[data-layer="' + k + '"]');
        if (box) box.checked = v;
      });
      layers.applyVisibility();
    });
  });

  /* layer filter */
  const filter = document.getElementById('layer-filter');
  if (filter) {
    filter.addEventListener('input', () => {
      const q = filter.value.trim().toLowerCase();
      document.querySelectorAll('#layers .group').forEach((group) => {
        let shown = 0;
        group.querySelectorAll('.row').forEach((row) => {
          const hit = !q || row.textContent.toLowerCase().includes(q);
          row.hidden = !hit;
          if (hit) shown += 1;
        });
        group.hidden = shown === 0;
        const count = group.querySelector('.count');
        if (count) count.textContent = q ? '' : count.dataset.n || '';
      });
    });
  }

  /* data shading */
  document.querySelectorAll('input[name="shade"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      if (radio.checked) layers.setShade(radio.value);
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
  on('btn-full', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  });
  on('layers-toggle', () => collapseLayers(!document.getElementById('layers').classList.contains('is-collapsed')));
  on('study-close', () => study.close());

  /* geographical relief */
  const relief = document.getElementById('relief-toggle');
  if (relief) {
    relief.addEventListener('click', async () => {
      const on2 = !app.relief;
      relief.setAttribute('aria-pressed', String(on2));
      relief.classList.toggle('is-active', on2);
      const legend = document.getElementById('relief-legend');
      if (legend) legend.hidden = !on2;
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

  /* keyboard: +, −, 0, Esc (search owns "/") */
  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') return;
    if (e.key === '+' || e.key === '=') app.map?.zoomIn({ duration: 250 });
    else if (e.key === '-' || e.key === '_') app.map?.zoomOut({ duration: 250 });
    else if (e.key === '0') resetView();
    else if (e.key === 'Escape') {
      const guide = document.getElementById('guide');
      if (guide && !guide.hidden) guide.hidden = true;
      else study.close();
    }
  });

  /* hooks used by the layer and panel modules */
  app.hooks.crumbs = renderCrumbs;
  app.hooks.resetView = resetView;
  app.hooks.focusDistrict = layers.focusDistrict;
  app.hooks.selectState = (name, opts) => selectState(name, opts);
  app.hooks.clickState = (props) => {
    if (app.measure && app.measure.active) return;
    selectState(props.st_nm);
  };
  app.hooks.clickDistrict = (props) => {
    study.openDistrict(props);
    renderCrumbs('district', { state: props.st_nm, district: props.district });
  };
  app.hooks.screenshot = screenshot;

  renderCrumbs('india');
  wireOptionsMenu();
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
}

/* deep link: ?s=<state-slug> */
function openFromUrl() {
  const slug = new URLSearchParams(location.search).get('s');
  if (!slug) return;
  const entry = app.index.find((e) => e.slug === slug);
  if (entry) selectState(entry.name);
}

/* exposed for debugging in the browser console */
window.BM = app;

boot().catch((err) => {
  console.error(err);
  fatal('The map could not start: ' + (err && err.message ? err.message : err));
});
