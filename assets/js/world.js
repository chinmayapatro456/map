/* world.js — the World atlas mode: 177 countries shaded from Natural Earth
   figures, geopolitical blocs highlighted on top, reference lines, and a
   country dossier.

   The country file is data/world/countries.geojson, built by
   scripts/build-world.py; India's outline inside it comes from this atlas's
   own boundary file, so the World view never contradicts the Explore view. */

import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';
import { DATA } from './config.js';
import { app, getJSON, setStatus } from './state.js';
import * as study from './study-panel.js';

const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

const WORLD_BOUNDS = [[-168, -58], [180, 78]];

/* choropleths available on the country layer */
export const CHOROPLETHS = {
  pop: { title: 'Population', key: 'pop', unit: 'people', log: true, year: '2017' },
  gdp_md: { title: 'GDP', key: 'gdp_md', unit: 'million USD', log: true, year: '2016' },
  income_grp: { title: 'Income group', key: 'income_grp', kind: 'category' },
  continent: { title: 'Continent', key: 'continent', kind: 'category' },
};

const INCOME_COLORS = {
  'High income: OECD': '#0f766e',
  'High income: nonOECD': '#0e9f8f',
  'Upper middle income': '#4f46e5',
  'Lower middle income': '#b45309',
  'Low income': '#be123c',
};

const CONTINENT_COLORS = {
  Asia: '#0f766e',
  Africa: '#b45309',
  Europe: '#4f46e5',
  'North America': '#059669',
  'South America': '#7c3aed',
  Oceania: '#0284c7',
  Antarctica: '#64748b',
  'Seven seas (open ocean)': '#94a3b8',
};

const BLOC_COLORS = [
  '#0f766e', '#b45309', '#4f46e5', '#059669', '#7c3aed', '#be185d',
  '#0284c7', '#a16207', '#c2410c', '#475569', '#15803d', '#9333ea',
];

const REF_LINES = [
  { key: 'arctic', label: 'Arctic Circle 66.5°N', lat: 66.5625 },
  { key: 'cancer', label: 'Tropic of Cancer 23.5°N', lat: 23.4375 },
  { key: 'equator', label: 'Equator 0°', lat: 0 },
  { key: 'capricorn', label: 'Tropic of Capricorn 23.5°S', lat: -23.4375 },
  { key: 'antartic', label: 'Antarctic Circle 66.5°S', lat: -66.5625 },
];

let loaded = false;
let hoverPopup = null;

export async function ensureWorldData() {
  if (loaded) return;
  setStatus('Loading world atlas…');
  try {
    const [geo, blocs] = await Promise.all([
      getJSON(DATA + '/world/countries.geojson'),
      getJSON(DATA + '/world/blocs.json').catch(() => ({ blocs: {} })),
    ]);
    app.world.geo = geo;
    app.world.blocs = blocs;
    loaded = true;
    setStatus('');
  } catch (err) {
    console.error(err);
    setStatus('Could not load the world layer: ' + err.message, true);
  }
}

const cleanClass = (v) => String(v || '').replace(/^\d+\.\s*/, '').trim();

/* ---------------------------------------------------------------- painting */
function numericPaint(def) {
  const P = { low: '#f0f9ff', mid: '#7dd3fc', high: '#0b3d6b' };
  if (app.theme === 'dark') Object.assign(P, { low: '#0b1a2b', mid: '#12507a', high: '#7dd3fc' });
  if (app.theme === 'atlas') Object.assign(P, { low: '#fbf3e2', mid: '#d9ab68', high: '#7a4712' });

  const vals = [];
  app.world.geo.features.forEach((f) => {
    const v = f.properties[def.key];
    if (typeof v === 'number' && v > 0) vals.push(def.log ? Math.log10(v) : v);
  });
  if (!vals.length) return '#e2e8f0';
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const expr = ['interpolate', ['linear'], ['get', '__w'], lo, P.low, (lo + hi) / 2, P.mid, hi, P.high];
  return ['case', ['==', ['coalesce', ['get', '__w'], null], null], '#e2e8f0', expr];
}

function categoricalPaint(def) {
  const map = def.key === 'income_grp' ? INCOME_COLORS : CONTINENT_COLORS;
  const expr = ['match', ['get', '__c']];
  Object.entries(map).forEach(([k, v]) => expr.push(k, v));
  expr.push('#cbd5e1');
  return expr;
}

function refreshProps() {
  const def = app.world.choropleth;
  const geo = app.world.geo;
  if (!geo) return;
  geo.features.forEach((f) => {
    const p = f.properties;
    if (!def) {
      p.__w = null;
      p.__c = null;
      return;
    }
    if (def.kind === 'category') {
      p.__c = cleanClass(p[def.key]);
      p.__w = null;
    } else {
      const v = p[def.key];
      p.__w = typeof v === 'number' && v > 0 ? (def.log ? Math.log10(v) : v) : null;
      p.__c = null;
    }
  });
  const src = app.map.getSource('world');
  if (src) src.setData(geo);
}

export function enterWorld() {
  const m = app.map;
  if (!m || !app.world.geo) return;
  /* the India polygons would sit on top of the country layer */
  ['states-fill', 'states-line', 'states-label', 'capitals-dot', 'capitals-label',
   'rivers-line', 'rivers-hit', 'rivers-label', 'rivers-label-pt',
   'districts-fill', 'districts-line', 'districts-label'].forEach((id) => {
    if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', 'none');
  });

  if (!m.getSource('world')) {
    m.addSource('world', { type: 'geojson', data: app.world.geo, generateId: true });
  }
  if (!m.getLayer('world-fill')) {
    m.addLayer({
      id: 'world-fill',
      type: 'fill',
      source: 'world',
      paint: { 'fill-color': '#cbd5e1', 'fill-opacity': 0.55 },
    });
  }
  if (!m.getLayer('world-line')) {
    m.addLayer({
      id: 'world-line',
      type: 'line',
      source: 'world',
      paint: {
        'line-color': app.theme === 'dark' ? '#475569' : '#94a3b8',
        'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.4, 5, 1.1],
        'line-opacity': 0.9,
      },
    });
  }
  if (!m.getLayer('world-bloc-fill')) {
    m.addLayer({
      id: 'world-bloc-fill',
      type: 'fill',
      source: 'world',
      filter: ['==', ['get', 'iso3'], '__none__'],
      paint: { 'fill-color': '#0f766e', 'fill-opacity': 0.45 },
    });
  }
  if (!m.getLayer('world-label')) {
    m.addLayer({
      id: 'world-label',
      type: 'symbol',
      source: 'world',
      minzoom: 2.2,
      layout: {
        'text-field': ['get', 'name'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 2.2, 9, 5, 12],
        'text-font': ['Noto Sans Regular'],
        'text-max-width': 7,
        'text-padding': 2,
      },
      paint: {
        'text-color': app.theme === 'dark' ? '#e2e8f0' : '#1f2937',
        'text-halo-color': app.theme === 'dark' ? '#0b1220' : '#ffffff',
        'text-halo-width': 1.3,
      },
    });
  }

  bindEvents();
  refreshProps();
  applyChoropleth(app.world.choropleth);
  applyBlocs(app.world.activeBlocs);
  REF_LINES.forEach((r) => setRefLine(r.key, app.world.refs.includes(r.key)));
  m.fitBounds(WORLD_BOUNDS, { padding: { top: 60, bottom: 60, left: 20, right: 20 }, duration: 700 });
}

export function exitWorld() {
  const m = app.map;
  if (!m) return;
  ['world-label', 'world-bloc-fill', 'world-line', 'world-fill'].forEach((id) => {
    if (m.getLayer(id)) m.removeLayer(id);
  });
  if (m.getSource('world')) m.removeSource('world');
  REF_LINES.forEach((r) => {
    const id = 'world-ref-' + r.key;
    if (m.getLayer(id)) m.removeLayer(id);
  });
  if (m.getSource('world-ref')) m.removeSource('world-ref');
  if (hoverPopup) {
    hoverPopup.remove();
    hoverPopup = null;
  }
}

export function applyChoropleth(key) {
  const m = app.map;
  app.world.choropleth = key || null;
  if (!m || !app.world.geo) return;
  const def = key ? CHOROPLETHS[key] : null;
  refreshProps();
  if (m.getLayer('world-fill')) {
    if (!def) {
      m.setPaintProperty('world-fill', 'fill-color', app.theme === 'dark' ? '#1e293b' : '#cbd5e1');
      m.setPaintProperty('world-fill', 'fill-opacity', 0.5);
    } else {
      m.setPaintProperty(
        'world-fill',
        'fill-color',
        def.kind === 'category' ? categoricalPaint(def) : numericPaint(def)
      );
      m.setPaintProperty('world-fill', 'fill-opacity', 0.82);
    }
  }
  renderWorldLegend();
}

export function applyBlocs(keys) {
  const m = app.map;
  app.world.activeBlocs = keys || [];
  if (!m || !m.getLayer('world-bloc-fill')) return;
  const blocs = (app.world.blocs && app.world.blocs.blocs) || {};
  const codes = [];
  app.world.activeBlocs.forEach((k) => {
    const b = blocs[k];
    if (b && Array.isArray(b.members)) codes.push(...b.members);
  });
  if (!codes.length) {
    m.setFilter('world-bloc-fill', ['==', ['get', 'iso3'], '__none__']);
  } else {
    m.setFilter('world-bloc-fill', ['in', ['get', 'iso3'], ['literal', [...new Set(codes)]]]);
    const idx = Object.keys(blocs).indexOf(app.world.activeBlocs[0]);
    m.setPaintProperty('world-bloc-fill', 'fill-color', BLOC_COLORS[(idx < 0 ? 0 : idx) % BLOC_COLORS.length]);
  }
  renderWorldLegend();
}

export function setRefLine(key, on) {
  const m = app.map;
  if (!m) return;
  const id = 'world-ref-' + key;
  const def = REF_LINES.find((r) => r.key === key);
  if (!def) return;
  if (!on) {
    if (m.getLayer(id)) m.removeLayer(id);
    return;
  }
  if (!m.getSource('world-ref')) {
    const feats = REF_LINES.map((r) => ({
      type: 'Feature',
      properties: { key: r.key },
      geometry: { type: 'LineString', coordinates: [[-180, r.lat], [180, r.lat]] },
    }));
    feats.push({
      type: 'Feature',
      properties: { key: 'meridian' },
      geometry: { type: 'LineString', coordinates: [[0, -80], [0, 80]] },
    });
    m.addSource('world-ref', { type: 'FeatureCollection', features: feats });
  }
  if (!m.getLayer(id)) {
    m.addLayer({
      id,
      type: 'line',
      source: 'world-ref',
      filter: ['==', ['get', 'key'], key],
      paint: {
        'line-color': app.theme === 'dark' ? '#fbbf24' : '#b45309',
        'line-width': 1.1,
        'line-dasharray': [3, 2],
        'line-opacity': 0.8,
      },
    });
  }
}

/* Prime Meridian shares the same source, so it is toggled through the refs list */
export function setMeridian(on) {
  const m = app.map;
  if (!m) return;
  const id = 'world-ref-meridian';
  if (!on) {
    if (m.getLayer(id)) m.removeLayer(id);
    return;
  }
  setRefLine('equator', true); /* makes sure the shared source exists */
  if (!m.getLayer(id)) {
    m.addLayer({
      id,
      type: 'line',
      source: 'world-ref',
      filter: ['==', ['get', 'key'], 'meridian'],
      paint: {
        'line-color': app.theme === 'dark' ? '#fbbf24' : '#b45309',
        'line-width': 1.1,
        'line-dasharray': [3, 2],
        'line-opacity': 0.8,
      },
    });
  }
}

/* ---------------------------------------------------------------- events */
function bindEvents() {
  const m = app.map;
  if (m.__worldEvents) return;
  m.on('mousemove', 'world-fill', (e) => {
    const f = e.features && e.features[0];
    if (!f) return;
    m.getCanvas().style.cursor = 'pointer';
    if (!hoverPopup) hoverPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });
    const p = f.properties;
    hoverPopup
      .setLngLat(e.lngLat)
      .setHTML('<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">' + esc(cleanClass(p.income_grp)) + '</span>')
      .addTo(m);
  });
  m.on('mouseleave', 'world-fill', () => {
    m.getCanvas().style.cursor = '';
    if (hoverPopup) hoverPopup.remove();
  });
  m.on('click', 'world-fill', (e) => {
    const f = e.features && e.features[0];
    if (f) study.openCountry(f.properties);
  });
  m.__worldEvents = true;
}

/* ----------------------------------------------------------------- panel */
export function renderWorldPanel(container) {
  if (!container) return;
  const blocs = (app.world.blocs && app.world.blocs.blocs) || {};
  const blocRows = Object.entries(blocs)
    .map(([k, b]) => {
      const n = (b.members || []).length;
      return `<label class="row"><input type="checkbox" data-bloc="${esc(k)}" ${
        app.world.activeBlocs.includes(k) ? 'checked' : ''
      } /> ${esc(b.title || k)} <span class="tag">${n}</span></label>`;
    })
    .join('');

  const refRows = REF_LINES.map(
    (r) =>
      `<label class="row"><input type="checkbox" data-ref="${esc(r.key)}" ${
        app.world.refs.includes(r.key) ? 'checked' : ''
      } /> ${esc(r.label)}</label>`
  ).join('') +
    `<label class="row"><input type="checkbox" data-ref="meridian" ${
      app.world.refs.includes('meridian') ? 'checked' : ''
    } /> Prime Meridian 0°</label>`;

  const chorRows = Object.entries(CHOROPLETHS)
    .map(
      ([k, d]) =>
        `<label class="row radio"><input type="radio" name="world-chor" value="${esc(k)}" ${
          app.world.choropleth === k ? 'checked' : ''
        } /> ${esc(d.title)}</label>`
    )
    .join('');

  const countries = ((app.world.geo && app.world.geo.features) || [])
    .map((f) => f.properties)
    .filter((p) => p.name)
    .sort((a, b) => a.name.localeCompare(b.name));

  container.innerHTML = `
    <details class="catalog-group" open>
      <summary><span>Global choropleths</span><em>${Object.keys(CHOROPLETHS).length}</em></summary>
      <label class="row radio"><input type="radio" name="world-chor" value="" ${
        app.world.choropleth ? '' : 'checked'
      } /> No shading</label>
      ${chorRows}
      <div id="world-legend" class="legend" hidden></div>
    </details>

    <details class="catalog-group">
      <summary><span>Data &amp; blocs</span><em>${Object.keys(blocs).length}</em></summary>
      ${blocRows || '<p class="foot-note">Bloc membership file not loaded.</p>'}
      <p class="foot-note">Blocs are membership lists, not boundaries — a country that belongs to two selected blocs is drawn in the first bloc's colour.</p>
    </details>

    <details class="catalog-group">
      <summary><span>Reference lines</span><em>${REF_LINES.length + 1}</em></summary>
      ${refRows}
    </details>

    <details class="catalog-group">
      <summary><span>Countries</span><em>${countries.length}</em></summary>
      <div class="catalog-filter"><input type="search" placeholder="Find a country…" aria-label="Find a country" /></div>
      <div class="country-list">
        ${countries
          .map(
            (p) =>
              `<button class="map-row" data-iso="${esc(p.iso3 || '')}"><span class="map-title">${esc(
                p.name
              )}</span><span class="map-tag">${esc(cleanClass(p.income_grp) || '')}</span></button>`
          )
          .join('')}
      </div>
    </details>
  `;

  container.querySelectorAll('[data-bloc]').forEach((box) => {
    box.addEventListener('change', () => {
      const keys = [...container.querySelectorAll('[data-bloc]')]
        .filter((b) => b.checked)
        .map((b) => b.dataset.bloc);
      applyBlocs(keys);
      if (app.hooks.syncHash) app.hooks.syncHash();
    });
  });

  container.querySelectorAll('[data-ref]').forEach((box) => {
    box.addEventListener('change', () => {
      const key = box.dataset.ref;
      if (key === 'meridian') {
        setMeridian(box.checked);
        app.world.refs = box.checked
          ? [...new Set([...app.world.refs, 'meridian'])]
          : app.world.refs.filter((k) => k !== 'meridian');
      } else {
        setRefLine(key, box.checked);
        app.world.refs = box.checked
          ? [...new Set([...app.world.refs, key])]
          : app.world.refs.filter((k) => k !== key);
      }
      if (app.hooks.syncHash) app.hooks.syncHash();
    });
  });

  container.querySelectorAll('input[name="world-chor"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      if (radio.checked) {
        applyChoropleth(radio.value || null);
        if (app.hooks.syncHash) app.hooks.syncHash();
      }
    });
  });

  const input = container.querySelector('.catalog-filter input');
  if (input) {
    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      container.querySelectorAll('.country-list .map-row').forEach((row) => {
        row.hidden = !!q && !row.textContent.toLowerCase().includes(q);
      });
    });
  }

  container.querySelectorAll('[data-iso]').forEach((row) => {
    row.addEventListener('click', () => {
      const iso = row.dataset.iso;
      const f = ((app.world.geo && app.world.geo.features) || []).find(
        (x) => x.properties.iso3 === iso
      );
      if (!f) return;
      study.openCountry(f.properties);
      const b = boundsOf(f.geometry);
      if (b && app.map) app.map.fitBounds(b, { padding: 60, duration: 700, maxZoom: 5 });
    });
  });

  renderWorldLegend();
}

function boundsOf(geom) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const walk = (c) => {
    if (typeof c[0] === 'number') {
      x0 = Math.min(x0, c[0]); y0 = Math.min(y0, c[1]);
      x1 = Math.max(x1, c[0]); y1 = Math.max(y1, c[1]);
      return;
    }
    c.forEach(walk);
  };
  if (!geom) return null;
  walk(geom.coordinates);
  return [[x0, y0], [x1, y1]];
}

export function renderWorldLegend() {
  const el = document.getElementById('world-legend');
  if (!el) return;
  const def = app.world.choropleth ? CHOROPLETHS[app.world.choropleth] : null;
  const blocs = (app.world.blocs && app.world.blocs.blocs) || {};

  const blocBits = app.world.activeBlocs
    .map((k) => (blocs[k] ? esc(blocs[k].title || k) : ''))
    .filter(Boolean);

  if (!def && !blocBits.length) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  el.hidden = false;

  let body = '';
  if (def) {
    if (def.kind === 'category') {
      const map = def.key === 'income_grp' ? INCOME_COLORS : CONTINENT_COLORS;
      body +=
        '<strong>' + esc(def.title) + '</strong><div class="legend-classes">' +
        Object.entries(map)
          .map(([k, v]) => `<span class="legend-class"><i style="background:${v}"></i>${esc(k)}</span>`)
          .join('') +
        '</div>';
    } else {
      const vals = [];
      app.world.geo.features.forEach((f) => {
        const v = f.properties[def.key];
        if (typeof v === 'number' && v > 0) vals.push(def.log ? Math.log10(v) : v);
      });
      if (vals.length) {
        const lo = Math.min(...vals), hi = Math.max(...vals);
        const show = (t) =>
          def.log
            ? Math.round(Math.pow(10, t)).toLocaleString('en-IN')
            : Math.round(t).toLocaleString('en-IN');
        body +=
          '<strong>' + esc(def.title) + ' (' + esc(def.unit) + ')</strong>' +
          '<div class="ramp" style="background:linear-gradient(90deg,#f0f9ff,#7dd3fc,#0b3d6b)"></div>' +
          '<div class="ticks"><span>' + show(lo) + '</span><span>' + show((lo + hi) / 2) + '</span><span>' + show(hi) + '</span></div>' +
          '<p class="legend-source">Natural Earth estimates, ' + esc(def.year || '') + (def.log ? ' · log scale' : '') + '</p>';
      }
    }
  }
  if (blocBits.length) {
    body += '<p class="legend-source">Blocs: ' + blocBits.join(', ') + '</p>';
  }
  el.innerHTML = body;
}
