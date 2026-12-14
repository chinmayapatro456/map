/* app.js — boots the map, wires the interface, owns breadcrumbs and the theme. */

import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';
import { DATA, STYLES, INDIA_BOUNDS, INDIA_CENTER } from './config.js';
import { app, getJSON, setStatus } from './state.js';
import * as layers from './layers.js';
import * as study from './study-panel.js';
import * as thematic from './thematic.js';
import * as modes from './modes.js';
import { initSearch } from './search.js';
import { initTools, toggleMeasure, toggleNotes, notesCanvas } from './tools.js';
import { initGuide } from './guide.js';

/* ------------------------------------------------------------------ theme */
const savedTheme = localStorage.getItem('bm-theme');
if (savedTheme && STYLES[savedTheme]) {
  app.theme = savedTheme;
}
document.documentElement.dataset.theme = app.theme;

/* ------------------------------------------------------------- border fix */
async function fixedStyle(name) {
  const url = STYLES[name] || STYLES.light;
  if (!window.BharatMap || !window.BharatMap.fixStyle) return url;
  try {
    return await window.BharatMap.fixStyle(url);
  } catch (err) {
    console.warn('bharatmap border fix unavailable:', err);
    return url;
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
    minZoom: 2.2,
    maxZoom: 12,
    hash: false,
    preserveDrawingBuffer: true,
    attributionControl: { compact: true },
  });

  const map = app.map;
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
  map.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: 120 }), 'bottom-left');

  const showZoom = () => {
    const el = document.getElementById('zoom-readout');
    if (el) el.textContent = map.getZoom().toFixed(1) + '×';
  };
  map.on('zoom', showZoom);
  map.on('load', showZoom);

  map.on('load', async () => {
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
      await thematic.initCatalog();
      app.ready = true;
      /* a phone cannot show the country at the desktop framing — fit it */
      if (window.innerWidth <= 700) {
        map.fitBounds(INDIA_BOUNDS, { padding: { top: 54, bottom: 62, left: 6, right: 6 }, duration: 0 });
      }
      setStatus('');
      /* the URL decides the first view; otherwise open Explore as it stands */
      const restored = await modes.applyHash();
      if (!restored && location.search.includes('s=')) openFromUrl();
      syncCamera();
    } catch (err) {
      console.error(err);
      setStatus('Could not load boundary data: ' + err.message, true);
    }
  });

  map.on('style.load', () => {
    if (!app.ready) return;
    layers.rebuild();
    if (app.hooks.rebuildMode) app.hooks.rebuildMode();
  });

  /* keep the camera in the shareable URL without flooding history */
  let camTimer = null;
  const syncCamera = () => {
    if (app.hooks.syncHash) app.hooks.syncHash();
  };
  map.on('moveend', () => {
    clearTimeout(camTimer);
    camTimer = setTimeout(syncCamera, 400);
  });

  wireUI();
  initTools();
  initGuide();
  modes.initModes();
  await initSearch();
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
}

function resetView() {
  layers.clearSelection();
  study.close();
  app.lastDossier = null;
  renderCrumbs('india');
  if (app.hooks.syncHash) app.hooks.syncHash();

  /* on a phone the drawer would cover the map — start it collapsed */
  if (window.innerWidth <= 700) {
    document.getElementById('layers').classList.add('is-collapsed');
    const t = document.getElementById('layers-toggle');
    t.textContent = '+';
    t.setAttribute('aria-expanded', 'false');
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
  const family = '"DM Sans", system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.font = '600 ' + fs + 'px ' + family;
  ctx.fillStyle = 'rgba(15,23,42,0.82)';
  ctx.fillText('Bharat Map — Educational Atlas', pad, out.height - pad - Math.round(fs * 0.5));
  ctx.font = Math.round(fs * 0.78) + 'px ' + family;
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

/* ------------------------------------------------------------------ wiring */
const EXPLORE_MAPS = {
  districts: { id: 'explore-districts', kind: 'numeric', key: 'districts', title: 'Districts per state / UT', unit: 'districts' },
  area_km2: { id: 'explore-area', kind: 'numeric', key: 'area_km2', title: 'Mapped area', unit: 'km²' },
};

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

  /* layer checkboxes */
  document.querySelectorAll('[data-layer]').forEach((box) => {
    box.addEventListener('change', async () => {
      const key = box.dataset.layer;
      if (key === 'capitals' && box.checked) await layers.ensureCapitals();
      if (key === 'rivers' && box.checked) await layers.ensureRivers();
      if ((key === 'tropic' || key === 'ist' || key === 'graticule') && box.checked) {
        layers.ensureGrid();
      }
      layers.setVisibility(key, box.checked);
      if (app.hooks.syncHash) app.hooks.syncHash();
    });
  });

  /* presets */
  const PRESETS = {
    political: { states: true, 'state-labels': true, districts: true, capitals: true, rivers: false, tropic: false, ist: false, graticule: false },
    physical: { states: true, 'state-labels': true, districts: true, capitals: false, rivers: true, tropic: true, ist: false, graticule: false },
    grids: { states: true, 'state-labels': true, districts: true, capitals: false, rivers: false, tropic: true, ist: true, graticule: true },
    clear: { states: true, 'state-labels': false, districts: true, capitals: false, rivers: false, tropic: false, ist: false, graticule: false },
  };

  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const preset = PRESETS[btn.dataset.preset];
      if (!preset) return;
      if (preset.capitals) await layers.ensureCapitals();
      if (preset.rivers) await layers.ensureRivers();
      if (preset.tropic || preset.ist || preset.graticule) layers.ensureGrid();
      Object.entries(preset).forEach(([k, v]) => {
        app.layers[k] = v;
        const box = document.querySelector('[data-layer="' + k + '"]');
        if (box) box.checked = v;
      });
      layers.applyVisibility();
    });
  });

  /* data shading — the two series the boundary file can compute itself */
  document.querySelectorAll('input[name="shade"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      const map = EXPLORE_MAPS[radio.value] || null;
      if (!map) {
        layers.setNumeric('none', null);
        thematic.renderActiveBar();
      } else {
        thematic.applyMap(map);
      }
      if (app.hooks.studyRefresh) app.hooks.studyRefresh();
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
  on('layers-toggle', () => {
    const el = document.getElementById('layers');
    const collapsed = el.classList.toggle('is-collapsed');
    document.getElementById('layers-toggle').textContent = collapsed ? '+' : '–';
    document.getElementById('layers-toggle').setAttribute('aria-expanded', String(!collapsed));
  });
  on('study-close', () => {
    study.close();
    app.lastDossier = null;
  });

  /* hooks used by the layer, mode and panel modules */
  app.hooks.crumbs = renderCrumbs;
  app.hooks.resetView = resetView;
  app.hooks.focusDistrict = layers.focusDistrict;
  app.hooks.selectState = (name, opts) => selectState(name, opts);
  app.hooks.clickState = (props) => {
    if (app.measure && app.measure.active) return;
    app.lastDossier = { kind: 'state', props };
    selectState(props.st_nm);
  };
  app.hooks.clickDistrict = (props) => {
    app.lastDossier = { kind: 'district', props };
    study.openDistrict(props);
    renderCrumbs('district', { state: props.st_nm, district: props.district });
  };
  app.hooks.screenshot = screenshot;
  app.hooks.studyRefresh = () => {
    const d = app.lastDossier;
    if (!d) return;
    if (d.kind === 'state') study.openState(d.props);
    else if (d.kind === 'district') study.openDistrict(d.props);
  };

  renderCrumbs('india');

  /* on a phone the drawer would cover the map — start it collapsed */
  if (window.innerWidth <= 700) {
    document.getElementById('layers').classList.add('is-collapsed');
    const t = document.getElementById('layers-toggle');
    t.textContent = '+';
    t.setAttribute('aria-expanded', 'false');
  }
}

/* legacy deep link: ?s=<state-slug> */
function openFromUrl() {
  const slug = new URLSearchParams(location.search).get('s');
  if (!slug) return;
  const entry = app.index.find((e) => e.slug === slug);
  if (entry) selectState(entry.name);
}

/* exposed for debugging in the browser console */
window.BM = app;

boot();
