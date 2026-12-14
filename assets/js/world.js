/* world.js — the World atlas mode: 242 countries, global choropleths, twelve
   geopolitical blocs and the five latitude / longitude reference lines.

   Data is data/world/ (built by scripts/build-world.py from Natural Earth 1:50m
   plus the blocs' own published member lists). Nothing here is fetched until
   the World mode is opened, so the India atlas stays as light as it was. */

import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';
import { DATA } from './config.js';
import { app, getJSON, fmt, setStatus } from './state.js';
/* PHASE-5: the world physical layers live in their own module. */
import * as worldLayers from './world-layers.js';

export const WORLD_BOUNDS = [[-168, -56], [178, 79]];
export const WORLD_CENTER = [16, 12];
export const WORLD_ZOOM = 1.55;

/* The five reference lines the panel and the top pills share. */
export const REFS = [
  { id: 'arctic', name: 'Arctic Circle', short: '66.5° N', lat: 66.5 },
  { id: 'cancer', name: 'Tropic of Cancer', short: '23.5° N', lat: 23.5 },
  { id: 'equator', name: 'Equator', short: '0°', lat: 0 },
  { id: 'capricorn', name: 'Tropic of Capricorn', short: '23.5° S', lat: -23.5 },
  { id: 'meridian', name: 'Prime Meridian', short: '0° lon', lon: 0 },
];

const COLORS = {
  light: {
    bare: '#dbe3ec', line: '#334155', sel: '#0f766e', member: '#1d4ed8',
    partner: '#7c3aed', ref: '#b45309', halo: '#ffffff', nodata: '#e2e8f0',
    ramp: ['#eef6fb', '#b9dcf0', '#5aa4cf', '#20699e', '#0b3d6b'],
  },
  atlas: {
    bare: '#e2d3b6', line: '#4a3722', sel: '#8a5a1c', member: '#1d3f6e',
    partner: '#6b21a8', ref: '#a3541a', halo: '#fdf8ee', nodata: '#ece0c9',
    ramp: ['#f8f0dd', '#ecd3a6', '#cf9f5c', '#a2672a', '#6b3f0d'],
  },
  dark: {
    bare: '#1b2a3d', line: '#8fa3ba', sel: '#2dd4bf', member: '#2dd4bf',
    partner: '#a78bfa', ref: '#f59e0b', halo: '#0b1220', nodata: '#16222f',
    ramp: ['#12222f', '#1d4a63', '#2b7f96', '#3fbdb4', '#8ff0dd'],
  },
};

const CATEGORIES = {
  continent: {
    label: 'Continent',
    order: ['Asia', 'Africa', 'Europe', 'North America', 'South America', 'Oceania', 'Antarctica', 'Seven seas (open ocean)'],
    colors: ['#c2410c', '#b45309', '#0f766e', '#1d4ed8', '#7c3aed', '#0891b2', '#94a3b8', '#64748b'],
  },
  income: {
    label: 'Income group (World Bank)',
    order: ['High income (OECD)', 'High income (non-OECD)', 'Upper middle income', 'Lower middle income', 'Low income'],
    colors: ['#0f766e', '#0891b2', '#d97706', '#b45309', '#7f1d1d'],
  },
};

const METRICS = {
  none: { label: 'No shading' },
  pop: { label: 'Population', field: 'pop', unit: 'people' },
  gdp: { label: 'GDP, nominal (US$)', field: 'gdp_md', scale: 1e6, unit: 'US$' },
  gdp_pc: { label: 'GDP per person (US$)', computed: (p) => (p.gdp_md && p.pop ? (p.gdp_md * 1e6) / p.pop : null), unit: 'US$' },
  income: { label: CATEGORIES.income.label, categorical: 'income' },
  continent: { label: CATEGORIES.continent.label, categorical: 'continent' },
  /* PHASE-5: World Bank 2023 and UNDP HDI, looked up by iso3 in app.world */
  pop2023: { label: 'Population, 2023 (World Bank)', source: 'ind', field: 'pop' },
  gdp_pc2023: { label: 'GDP per person, 2023 (World Bank)', source: 'ind', field: 'gdp_pc' },
  life: { label: 'Life expectancy, 2023 (World Bank)', source: 'ind', field: 'life' },
  hdi: { label: 'Human Development Index (2025)', source: 'hdi' },
};

const colors = () => COLORS[app.theme] || COLORS.light;

let hoverPopup = null;

/* --------------------------------------------------------------- geometry */
function referenceGeoJSON(active) {
  const feats = [];
  REFS.forEach((r) => {
    if (!active.includes(r.id)) return;
    if (r.lat !== undefined) {
      const coords = [];
      for (let lon = -180; lon <= 180; lon += 2) coords.push([lon, r.lat]);
      feats.push({
        type: 'Feature',
        properties: { id: r.id, label: r.name + ' · ' + r.short },
        geometry: { type: 'LineString', coordinates: coords },
      });
      feats.push({
        type: 'Feature',
        properties: { id: r.id, label: r.short, kind: 'label' },
        geometry: { type: 'Point', coordinates: [-42, r.lat] },
      });
    } else {
      const coords = [];
      for (let lat = -80; lat <= 80; lat += 2) coords.push([r.lon, lat]);
      feats.push({
        type: 'Feature',
        properties: { id: r.id, label: r.name + ' · ' + r.short },
        geometry: { type: 'LineString', coordinates: coords },
      });
      feats.push({
        type: 'Feature',
        properties: { id: r.id, label: r.short, kind: 'label' },
        geometry: { type: 'Point', coordinates: [r.lon, 62] },
      });
    }
  });
  return { type: 'FeatureCollection', features: feats };
}

/* ------------------------------------------------------------ indicators */
function valueOf(props, metric) {
  const def = METRICS[metric];
  if (!def || def.categorical) return null;
  if (def.source === 'ind') {
    const rec = app.world.indicators[props.iso3];
    return rec && typeof rec[def.field] === 'number' ? rec[def.field] : null;
  }
  if (def.source === 'hdi') {
    const v = app.world.hdi[props.iso3];
    return typeof v === 'number' ? v : null;
  }
  if (def.computed) return def.computed(props);
  const v = props[def.field];
  return typeof v === 'number' ? v : null;
}

/* Rank-based shading: raw population would leave every country but two in the
   first colour, so the ramp follows the country's rank among all countries. */
function applyMetric() {
  const kind = app.world.metric;
  const feats = app.world.geo.features;
  const def = METRICS[kind] || METRICS.none;

  if (def.categorical) {
    feats.forEach((f) => {
      f.properties.__q = null;
      f.properties.__cat = f.properties[def.categorical] || '—';
      f.properties.__v = null;
    });
    app.world.breaks = null;
    return;
  }

  feats.forEach((f) => {
    f.properties.__cat = null;
    f.properties.__v = valueOf(f.properties, kind);
  });
  const vals = feats
    .map((f) => f.properties.__v)
    .filter((v) => typeof v === 'number')
    .sort((a, b) => a - b);
  if (!vals.length) {
    app.world.breaks = null;
    return;
  }
  const at = (q) => vals[Math.min(vals.length - 1, Math.floor(q * (vals.length - 1)))];
  const breaks = [at(0), at(0.2), at(0.4), at(0.6), at(0.8), at(1)];
  app.world.breaks = breaks;
  feats.forEach((f) => {
    const v = f.properties.__v;
    if (typeof v !== 'number') { f.properties.__q = null; return; }
    let q = 0;
    for (let i = 1; i < breaks.length; i += 1) if (v >= breaks[i]) q = i;
    f.properties.__q = q / 5;
  });
}

function fillColor() {
  const C = colors();
  const kind = app.world.metric;
  const def = METRICS[kind] || METRICS.none;
  if (kind === 'none') return C.bare;
  if (def.categorical) {
    const cat = CATEGORIES[def.categorical];
    const expr = ['match', ['get', '__cat']];
    cat.order.forEach((name, i) => expr.push(name, cat.colors[i]));
    expr.push(C.nodata);
    return expr;
  }
  return [
    'step', ['coalesce', ['get', '__q'], -1],
    C.nodata, 0, C.ramp[0], 0.2, C.ramp[1], 0.4, C.ramp[2], 0.6, C.ramp[3], 0.8, C.ramp[4],
  ];
}

/* ----------------------------------------------------------------- layers */
function addLayers() {
  const m = app.map;
  const C = colors();
  if (!m.getSource('world')) {
    m.addSource('world', { type: 'geojson', data: app.world.geo });
  }
  if (!m.getLayer('world-fill')) {
    m.addLayer({
      id: 'world-fill',
      type: 'fill',
      source: 'world',
      paint: {
        'fill-color': fillColor(),
        'fill-opacity': app.world.metric === 'none' ? 0.72 : 0.88,
      },
    });
  }
  if (!m.getLayer('world-bloc-fill')) {
    m.addLayer({
      id: 'world-bloc-fill',
      type: 'fill',
      source: 'world',
      paint: {
        'fill-color': ['case', ['==', ['get', '__bloc'], 2], C.partner, C.member],
        'fill-opacity': ['case',
          ['==', ['get', '__bloc'], 2], 0.3,
          ['==', ['get', '__bloc'], 1], 0.5,
          0],
      },
    });
  }
  if (!m.getLayer('world-line')) {
    m.addLayer({
      id: 'world-line',
      type: 'line',
      source: 'world',
      paint: { 'line-color': C.line, 'line-width': 0.55, 'line-opacity': 0.75 },
    });
  }
  if (!m.getLayer('world-select')) {
    m.addLayer({
      id: 'world-select',
      type: 'line',
      source: 'world',
      filter: ['==', ['get', 'iso3'], app.world.iso || '—'],
      paint: { 'line-color': C.sel, 'line-width': 2.4, 'line-opacity': 0.95 },
    });
  }
  if (!m.getLayer('world-ref')) {
    m.addSource('world-ref', { type: 'geojson', data: referenceGeoJSON(app.world.refs) });
    m.addLayer({
      id: 'world-ref',
      type: 'line',
      source: 'world-ref',
      filter: ['==', ['geometry-type'], 'LineString'],
      paint: { 'line-color': C.ref, 'line-width': 1.1, 'line-dasharray': [3, 2], 'line-opacity': 0.9 },
    });
    m.addLayer({
      id: 'world-ref-label',
      type: 'symbol',
      source: 'world-ref',
      filter: ['==', ['geometry-type'], 'Point'],
      layout: {
        'text-field': ['get', 'label'],
        'text-size': 11,
        'text-font': ['Noto Sans Regular'],
        'text-anchor': 'bottom',
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: { 'text-color': C.ref, 'text-halo-color': C.halo, 'text-halo-width': 1.6 },
    });
  }
  bindEvents();
  applyVisibility();
}

function applyVisibility() {
  const m = app.map;
  if (!m) return;
  const on = app.mode === 'world';
  ['world-fill', 'world-bloc-fill', 'world-line', 'world-select', 'world-ref', 'world-ref-label']
    .forEach((id) => {
      if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    });
  /* PHASE-5 */
  worldLayers.applyWorldVisibility();
}

function refreshData() {
  applyMetric();
  const m = app.map;
  const src = m && m.getSource('world');
  if (src) src.setData(app.world.geo);
  if (m && m.getLayer('world-fill')) {
    m.setPaintProperty('world-fill', 'fill-color', fillColor());
    m.setPaintProperty('world-fill', 'fill-opacity', app.world.metric === 'none' ? 0.72 : 0.88);
  }
  if (m && m.getLayer('world-select')) {
    m.setFilter('world-select', ['==', ['get', 'iso3'], app.world.iso || '—']);
  }
  const refs = m && m.getSource('world-ref');
  if (refs) refs.setData(referenceGeoJSON(app.world.refs));
  renderLegend();
}

function markBloc() {
  const bloc = app.world.blocs.find((b) => b.id === app.world.bloc);
  const members = new Set(bloc ? bloc.members : []);
  const partners = new Set(bloc ? bloc.partners || [] : []);
  app.world.geo.features.forEach((f) => {
    const iso = f.properties.iso3;
    f.properties.__bloc = members.has(iso) ? 1 : partners.has(iso) ? 2 : 0;
  });
}

/* ------------------------------------------------------------- interaction */
function popupHTML(p) {
  const ind = app.world.indicators[p.iso3] || {};
  const hdi = app.world.hdi[p.iso3];
  const wb = [];
  if (typeof ind.pop === 'number') wb.push('pop ' + fmt(ind.pop) + ' (2023)');
  if (typeof ind.gdp_pc === 'number') wb.push('US$ ' + Math.round(ind.gdp_pc).toLocaleString('en-IN') + '/person');
  if (typeof ind.life === 'number') wb.push('life ' + ind.life.toFixed(1));
  if (typeof hdi === 'number') wb.push('HDI ' + hdi.toFixed(3));
  const pop = typeof p.pop === 'number' ? fmt(p.pop) : '—';
  const gdp = typeof p.gdp_md === 'number'
    ? 'US$ ' + (p.gdp_md / 1000).toFixed(p.gdp_md >= 100000 ? 0 : 1) + ' bn'
    : '—';
  return '<b>' + p.name + '</b><br><span style="color:#64748b">Population ' + pop +
    ' · GDP ' + gdp + '</span>' +
    (wb.length ? '<br><span style="color:#64748b;font-size:11px">' + wb.join(' · ') + '</span>' : '');
}

function bindEvents() {
  const m = app.map;
  if (!m || m.__worldEvents) return;
  m.on('mousemove', 'world-fill', (e) => {
    const f = e.features && e.features[0];
    if (!f) return;
    m.getCanvas().style.cursor = 'pointer';
    if (!hoverPopup) {
      hoverPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8, maxWidth: '260px' });
    }
    hoverPopup.setLngLat(e.lngLat).setHTML(popupHTML(f.properties || {})).addTo(m);
  });
  m.on('mouseleave', 'world-fill', () => {
    m.getCanvas().style.cursor = '';
    if (hoverPopup) hoverPopup.remove();
  });
  m.on('click', 'world-fill', (e) => {
    const f = e.features && e.features[0];
    if (!f) return;
    if (app.hooks.clickCountry) app.hooks.clickCountry(f.properties);
  });
  m.__worldEvents = true;
}

/* --------------------------------------------------------------- the panel */
export function renderLegend() {
  const el = document.getElementById('world-legend');
  if (!el) return;
  const kind = app.world.metric;
  const def = METRICS[kind] || METRICS.none;
  const C = colors();
  if (kind === 'none') { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;

  if (def.categorical) {
    const cat = CATEGORIES[def.categorical];
    el.innerHTML =
      '<strong>' + cat.label + '</strong>' +
      '<div class="key-list">' + cat.order.map((name, i) =>
        '<span class="key-row"><i style="background:' + cat.colors[i] + '"></i>' + name + '</span>'
      ).join('') + '</div>';
    return;
  }

  const b = app.world.breaks;
  if (!b) { el.hidden = true; return; }
  const short = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return '—';
    if (n >= 1e12) return (n / 1e12).toFixed(1) + ' tn';
    if (n >= 1e9) return (n / 1e9).toFixed(1) + ' bn';
    if (n >= 1e6) return (n / 1e6).toFixed(1) + ' m';
    if (n >= 1e3) return (n / 1e3).toFixed(1) + ' k';
    if (Math.abs(n) < 10) return n.toFixed(2);
    return n.toFixed(0);
  };
  el.innerHTML =
    '<strong>' + def.label + '</strong>' +
    '<div class="ramp" style="background:linear-gradient(90deg,' + C.ramp.join(',') + ')"></div>' +
    '<div class="ticks"><span>' + short(b[1]) + '</span><span>' + short(b[3]) + '</span><span>' + short(b[5]) + '</span></div>' +
    '<p class="foot-note">Five equal-count steps: each colour holds about a fifth of the world\'s countries.</p>';
}

function renderCountryList() {
  const box = document.getElementById('world-list');
  if (!box || !app.world.geo) return;
  const q = (document.getElementById('world-filter')?.value || '').trim().toLowerCase();
  const rows = app.world.geo.features
    .map((f) => f.properties)
    .filter((p) => !q || p.name.toLowerCase().includes(q) || p.iso3.toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name));
  box.innerHTML = rows.length
    ? rows.map((p) =>
        '<button class="country" data-iso="' + p.iso3 + '" title="' + p.name_long +
        (p.pop ? ' · population ' + fmt(p.pop) : '') + '">' +
        '<span>' + p.name + '</span></button>'
      ).join('')
    : '<p class="foot-note">No country matches that name.</p>';
  box.querySelectorAll('[data-iso]').forEach((btn) => {
    btn.addEventListener('click', () => focusCountry(btn.dataset.iso));
  });
  const count = document.querySelector('#world .group[data-group="countries"] .count');
  if (count) count.textContent = String(rows.length);
}

function renderBlocs() {
  const box = document.getElementById('world-blocs');
  if (!box) return;
  box.innerHTML = app.world.blocs
    .map((b) =>
      '<button class="chip' + (app.world.bloc === b.id ? ' primary' : '') + '" data-bloc="' + b.id +
      '" title="' + b.full + '">' + b.name + '<span class="n">' + b.members.length + '</span></button>'
    )
    .join('');

  const note = document.getElementById('bloc-note');
  const active = app.world.blocs.find((b) => b.id === app.world.bloc);
  if (note) {
    note.innerHTML = active
      ? '<b>' + active.full + '</b> — ' + active.members.length + ' members' +
        (active.partners && active.partners.length ? ' + ' + active.partners.length + ' partners' : '') +
        '. Members are dark, partners lighter. ' + active.note +
        (active.founded ? '<br><span style="opacity:.75">Founded: ' + active.founded + '</span>' : '') +
        (active.hq ? '<br><span style="opacity:.75">Seat: ' + active.hq + '</span>' : '') +
        (active.india ? '<br><span style="opacity:.75">India: ' + active.india + '</span>' : '') +
        (active.as_of ? '<br><span style="opacity:.6">As of ' + active.as_of + '</span>' : '') +
        ' <a href="' + active.source + '" target="_blank" rel="noopener">Source</a>'
      : 'Pick a bloc to shade its members — dark for members, lighter for partner countries.';
  }

  box.querySelectorAll('[data-bloc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      app.world.bloc = app.world.bloc === btn.dataset.bloc ? null : btn.dataset.bloc;
      markBloc();
      refreshData();
      renderBlocs();
      if (app.hooks.hashChanged) app.hooks.hashChanged();
    });
  });
}

function renderRefPills() {
  const box = document.getElementById('world-pills');
  if (!box) return;
  box.innerHTML = REFS.map((r) =>
    '<button class="chip' + (app.world.refs.includes(r.id) ? ' primary' : '') + '" data-refpill="' + r.id +
    '">' + r.name + ' <b>' + r.short + '</b></button>'
  ).join('');
  box.querySelectorAll('[data-refpill]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.refpill;
      app.world.refs = app.world.refs.includes(id)
        ? app.world.refs.filter((x) => x !== id)
        : app.world.refs.concat(id);
      syncRefInputs();
      refreshData();
      renderRefPills();
      if (app.hooks.hashChanged) app.hooks.hashChanged();
    });
  });
}

function syncRefInputs() {
  document.querySelectorAll('[data-ref]').forEach((box) => {
    box.checked = app.world.refs.includes(box.dataset.ref);
  });
}

/* ------------------------------------------------------------------- API */
export async function load() {
  if (app.world.geo) return;
  setStatus('Loading the world atlas…');
  try {
    const [geo, blocs, meta] = await Promise.all([
      getJSON(DATA + '/world/countries.geojson'),
      getJSON(DATA + '/world/blocs.json'),
      getJSON(DATA + '/world/meta.json'),
    ]);
    app.world.geo = geo;
    app.world.blocs = blocs.blocs;
    app.world.meta = meta;
    setStatus('');
  } catch (err) {
    console.error('world data', err);
    setStatus('The world atlas data could not be loaded.', true);
    setTimeout(() => setStatus(''), 3600);
  }
}

export async function enter() {
  await load();
  if (!app.world.geo) return;
  await loadIndicators();
  markBloc();
  applyMetric();
  addLayers();
  renderLegend();
  renderBlocs();
  renderRefPills();
  renderCountryList();
  syncRefInputs();
  /* PHASE-5: any physical layer ticked before the tab was reopened */
  worldLayers.ensureWorldLayers(
    Object.keys(app.world.layers).filter((k) => app.world.layers[k])
  );
}

export function leave() {
  applyVisibility();
}

export function rebuild() {
  if (!app.world.geo) return;
  addLayers();
  refreshData();
  worldLayers.rebuildWorldLayers();
}

/* PHASE-5: tick or untick one physical layer. */
export function setWorldLayer(key, on) {
  if (!(key in app.world.layers)) return;
  app.world.layers[key] = !!on;
  if (on) {
    worldLayers.ensureWorldLayer(key).catch((err) => {
      console.error('world layer ' + key, err);
      setStatus('Could not load that world layer.', true);
      setTimeout(() => setStatus(''), 3000);
    });
  } else {
    worldLayers.applyWorldVisibility();
  }
  if (app.hooks.hashChanged) app.hooks.hashChanged();
}

/* PHASE-5: fetch the indicator sets once, when the World tab opens. */
async function loadIndicators() {
  if (app.world.__indLoaded) return;
  app.world.__indLoaded = true;
  try {
    app.world.indicators = await getJSON(DATA + '/world/indicators.json');
  } catch (err) {
    console.error('world indicators', err);
    app.world.indicators = {};
  }
  try {
    app.world.hdi = await getJSON(DATA + '/world/hdi.json');
  } catch (err) {
    /* HDI is optional: the panel simply keeps its other metrics */
    app.world.hdi = {};
  }
}

export function setMetric(kind) {
  if (!METRICS[kind]) return;
  app.world.metric = kind;
  refreshData();
  if (app.hooks.hashChanged) app.hooks.hashChanged();
}

export function setBloc(id) {
  app.world.bloc = id || null;
  markBloc();
  refreshData();
  renderBlocs();
  if (app.hooks.hashChanged) app.hooks.hashChanged();
}

export function setRefs(ids) {
  app.world.refs = (ids || []).filter((id) => REFS.some((r) => r.id === id));
  syncRefInputs();
  refreshData();
  renderRefPills();
  if (app.hooks.hashChanged) app.hooks.hashChanged();
}

export function focusCountry(iso) {
  if (!app.world.geo) return;
  const f = app.world.geo.features.find((x) => x.properties.iso3 === iso);
  if (!f) return;
  app.world.iso = iso;
  refreshData();
  const b = bboxOfFeature(f) || WORLD_BOUNDS;
  /* a country the size of Russia and one the size of Singapore both read well
     when the fit is capped instead of chasing their bounding box */
  app.map.fitBounds(b, { padding: 90, duration: 700, maxZoom: 4.2 });
  if (app.hooks.openCountry) app.hooks.openCountry(f.properties);
  if (app.hooks.hashChanged) app.hooks.hashChanged();
}

export function clearSelection() {
  app.world.iso = null;
  if (app.world.geo) refreshData();
}

export function applyState(params) {
  if (params.metric && METRICS[params.metric]) app.world.metric = params.metric;
  if (params.wl !== undefined) {
    const wanted = new Set(String(params.wl).split(',').filter(Boolean));
    Object.keys(app.world.layers).forEach((k) => { app.world.layers[k] = wanted.has(k); });
  }
  if (params.bloc) app.world.bloc = params.bloc;
  if (params.ref !== undefined) app.world.refs = params.ref ? String(params.ref).split(',') : [];
  if (params.iso) app.world.iso = params.iso;
}

export function bindPanel() {
  document.querySelectorAll('input[name="wmetric"]').forEach((radio) => {
    radio.addEventListener('change', () => { if (radio.checked) setMetric(radio.value); });
  });
  document.querySelectorAll('[data-ref]').forEach((box) => {
    box.addEventListener('change', () => {
      const id = box.dataset.ref;
      app.world.refs = box.checked
        ? app.world.refs.concat([id])
        : app.world.refs.filter((x) => x !== id);
      refreshData();
      renderRefPills();
      if (app.hooks.hashChanged) app.hooks.hashChanged();
    });
  });
  /* PHASE-5 */
  document.querySelectorAll('[data-wlayer]').forEach((box) => {
    box.addEventListener('change', () => setWorldLayer(box.dataset.wlayer, box.checked));
  });
  const filter = document.getElementById('world-filter');
  if (filter) filter.addEventListener('input', renderCountryList);
  const toggle = document.getElementById('world-toggle');
  if (toggle) {
    toggle.addEventListener('click', () => {
      const el = document.getElementById('world');
      const collapsed = !el.classList.contains('is-collapsed');
      el.classList.toggle('is-collapsed', collapsed);
      toggle.textContent = collapsed ? '+' : '–';
      toggle.setAttribute('aria-expanded', String(!collapsed));
    });
  }
}

export function syncControls() {
  document.querySelectorAll('input[name="wmetric"]').forEach((r) => {
    r.checked = r.value === app.world.metric;
  });
  document.querySelectorAll('[data-wlayer]').forEach((box) => {
    box.checked = !!app.world.layers[box.dataset.wlayer];
  });
  syncRefInputs();
  renderBlocs();
  renderRefPills();
  renderCountryList();
  renderLegend();
}

function bboxOfFeature(f) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const walk = (c) => {
    if (typeof c[0] === 'number') {
      x0 = Math.min(x0, c[0]); y0 = Math.min(y0, c[1]);
      x1 = Math.max(x1, c[0]); y1 = Math.max(y1, c[1]);
      return;
    }
    c.forEach(walk);
  };
  if (!f.geometry) return null;
  walk(f.geometry.coordinates);
  if (!Number.isFinite(x0)) return null;
  return [[x0, y0], [x1, y1]];
}
