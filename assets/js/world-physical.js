/* world-physical.js — the world atlas's physical features.
 *
 * Seven layers that answer the "physical" half of the world map, which the World
 * mode used to answer only with a single 59-feature physical file:
 *
 *   world-rivers      major rivers            data/world/rivers.geojson    (1:50m)
 *   world-lakes       the largest lakes       data/world/lakes.geojson     (1:10m)
 *   world-peaks       summits with elevation  data/world/peaks.geojson     (1:10m)
 *   world-volcanoes   Holocene volcanoes      data/world/volcanoes.geojson (Smithsonian GVP)
 *   world-seas        oceans, seas, gulfs     data/world/seas.geojson      (1:10m)
 *   world-straits     straits and channels    data/world/straits.geojson   (1:10m)
 *   world-deeps       ocean deeper than 7 km  data/world/deeps.geojson     (bathymetry)
 *
 * Each is lazy: nothing is fetched until its checkbox is ticked, and nothing is
 * drawn outside World mode. The module binds its own rows (data-world-layer), so
 * app.js needs no per-layer branch, and it re-adds its sources after a basemap
 * style change because setStyle drops every custom source.
 *
 * Nothing here invents a figure: heights, last-eruption years and depths are the
 * fields the sources publish, and data/meta/provenance.json carries the record.
 */

import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';
import { DATA, LABEL_FONT } from './config.js';
import { app, getJSON, setStatus } from './state.js';
import * as featureCard from './feature-card.js';

const C = {
  light: { ink: '#0f172a', halo: '#ffffff', river: '#2563eb', sea: '#0e7490', peak: '#a16207', volcano: '#b91c1c', deep: '#1e3a8a', lake: '#0891b2' },
  atlas: { ink: '#3a2c1c', halo: '#fdf8ee', river: '#1e5aa8', sea: '#2f7f96', peak: '#8a6a2a', volcano: '#9a3b12', deep: '#274b7a', lake: '#2f7f96' },
  dark: { ink: '#e2e8f0', halo: '#0b1220', river: '#60a5fa', sea: '#22d3ee', peak: '#d6b06a', volcano: '#f87171', deep: '#93c5fd', lake: '#38bdf8' },
};
const col = () => C[app.theme] || C.light;

export const WORLD_PHYSICAL = {
  rivers: {
    file: '/world/rivers.geojson',
    label: 'Rivers',
    kind: 'line',
    layers: ['wp-rivers-line', 'wp-rivers-label'],
    legend: { title: 'Rivers', classes: [{ label: 'Major river centreline' }], source: 'Natural Earth 1:50m', colour: 'river' },
  },
  lakes: {
    file: '/world/lakes.geojson',
    label: 'Lakes',
    kind: 'polygon',
    layers: ['wp-lakes-fill', 'wp-lakes-line'],
    legend: { title: 'Lakes', classes: [{ label: 'Named lake' }], source: 'Natural Earth 1:10m', colour: 'lake' },
  },
  peaks: {
    file: '/world/peaks.geojson',
    label: 'Peaks',
    kind: 'point',
    layers: ['wp-peaks-dot', 'wp-peaks-label'],
    legend: { title: 'Peaks', classes: [{ label: 'Summit with a published elevation' }], source: 'Natural Earth 1:10m', colour: 'peak' },
  },
  volcanoes: {
    file: '/world/volcanoes.geojson',
    label: 'Volcanoes',
    kind: 'point',
    layers: ['wp-volcano-dot'],
    legend: { title: 'Volcanoes', classes: [{ label: 'Active in the last 12,000 years' }], source: 'Smithsonian Global Volcanism Program', colour: 'volcano' },
  },
  seas: {
    file: '/world/seas.geojson',
    label: 'Seas, gulfs & bays',
    kind: 'polygon',
    layers: ['wp-seas-fill', 'wp-seas-label'],
    legend: { title: 'Seas, gulfs & bays', classes: [{ label: 'Named marine area' }], source: 'Natural Earth 1:10m', colour: 'sea' },
  },
  straits: {
    file: '/world/straits.geojson',
    label: 'Straits & channels',
    kind: 'polygon',
    layers: ['wp-straits-fill', 'wp-straits-label'],
    legend: { title: 'Straits & channels', classes: [{ label: 'Named strait, channel or sound' }], source: 'Natural Earth 1:10m', colour: 'sea' },
  },
  deeps: {
    file: '/world/deeps.geojson',
    label: 'Ocean deeps (7,000 m+)',
    kind: 'polygon',
    layers: ['wp-deeps-fill'],
    legend: {
      title: 'Ocean deeps',
      classes: [{ label: 'Deeper than 7,000 m — the trench zones' }],
      source: 'Natural Earth 1:10m bathymetry',
      colour: 'deep',
    },
  },
};

const cache = {};
let hoverPopup = null;
let bound = false;

const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

const on = (key) => Boolean(app.layers && app.layers['w-' + key]);

async function dataFor(key) {
  if (cache[key]) return cache[key];
  cache[key] = await getJSON(DATA + WORLD_PHYSICAL[key].file);
  return cache[key];
}

function addHover(m, layerId, html) {
  const flag = '__wp_' + layerId;
  if (m[flag]) return;
  m.on('mousemove', layerId, (e) => {
    const f = e.features && e.features[0];
    if (!f) return;
    m.getCanvas().style.cursor = 'pointer';
    if (!hoverPopup) hoverPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });
    hoverPopup.setLngLat(e.lngLat).setHTML(html(f.properties || {})).addTo(m);
  });
  m.on('mouseleave', layerId, () => {
    m.getCanvas().style.cursor = '';
    if (hoverPopup) hoverPopup.remove();
  });
  m[flag] = true;
}

/* add one layer's source and paint, if it is not already on the map */
async function ensureOne(key) {
  const m = app.map;
  const spec = WORLD_PHYSICAL[key];
  if (!m || !spec) return;
  const data = await dataFor(key);
  const P = col();
  const srcId = 'wp-' + key;
  if (!m.getSource(srcId)) m.addSource(srcId, { type: 'geojson', data });

  if (key === 'rivers') {
    if (!m.getLayer('wp-rivers-line')) {
      m.addLayer({
        id: 'wp-rivers-line', type: 'line', source: srcId,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': P.river, 'line-width': ['interpolate', ['linear'], ['zoom'], 0, 0.5, 4, 1.2, 8, 2.2], 'line-opacity': 0.9 },
      });
    }
    if (!m.getLayer('wp-rivers-label')) {
      m.addLayer({
        id: 'wp-rivers-label', type: 'symbol', source: srcId, minzoom: 3.4,
        layout: {
          'text-field': ['get', 'name'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 3.4, 9 * app.labelScale, 7, 12 * app.labelScale],
          'text-font': LABEL_FONT, 'text-allow-overlap': false, 'symbol-sort-key': 6,
        },
        paint: { 'text-color': P.river, 'text-halo-color': P.halo, 'text-halo-width': 1.4 },
      });
    }
    addHover(m, 'wp-rivers-line', (p) => '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">Major river</span>');
  } else if (key === 'lakes') {
    if (!m.getLayer('wp-lakes-fill')) {
      m.addLayer({ id: 'wp-lakes-fill', type: 'fill', source: srcId, paint: { 'fill-color': P.lake, 'fill-opacity': 0.55 } });
    }
    if (!m.getLayer('wp-lakes-line')) {
      m.addLayer({ id: 'wp-lakes-line', type: 'line', source: srcId, paint: { 'line-color': P.lake, 'line-width': 0.6, 'line-opacity': 0.8 } });
    }
    addHover(m, 'wp-lakes-fill', (p) => '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">Lake</span>');
  } else if (key === 'peaks') {
    if (!m.getLayer('wp-peaks-dot')) {
      m.addLayer({
        id: 'wp-peaks-dot', type: 'circle', source: srcId,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 0, 1.6, 5, 3, 9, 4.6],
          'circle-color': P.peak, 'circle-stroke-color': P.halo, 'circle-stroke-width': 1,
        },
      });
    }
    if (!m.getLayer('wp-peaks-label')) {
      m.addLayer({
        id: 'wp-peaks-label', type: 'symbol', source: srcId, minzoom: 3,
        filter: ['>=', ['get', 'elev_m'], 6000],
        layout: {
          'text-field': ['get', 'name'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 3, 9 * app.labelScale, 7, 11 * app.labelScale],
          'text-font': LABEL_FONT, 'text-offset': [0, 0.7], 'text-anchor': 'top',
          'text-allow-overlap': false, 'symbol-sort-key': 5,
        },
        paint: { 'text-color': P.peak, 'text-halo-color': P.halo, 'text-halo-width': 1.3 },
      });
    }
    addHover(m, 'wp-peaks-dot', (p) =>
      '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">' +
      (p.elev_m ? Number(p.elev_m).toLocaleString('en-IN') + ' m' : '') + '</span>');
  } else if (key === 'volcanoes') {
    if (!m.getLayer('wp-volcano-dot')) {
      m.addLayer({
        id: 'wp-volcano-dot', type: 'circle', source: srcId,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 0, 2, 5, 3.4, 9, 5],
          'circle-color': P.volcano, 'circle-stroke-color': P.halo, 'circle-stroke-width': 1,
          'circle-opacity': 0.9,
        },
      });
    }
    addHover(m, 'wp-volcano-dot', (p) => {
      const year = p.last_eruption;
      const when = year === null || year === undefined
        ? 'last eruption not dated'
        : year < 0 ? Math.abs(year).toLocaleString('en-IN') + ' BCE' : String(year);
      return '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">' +
        [esc(p.country), esc(p.type), p.elev_m ? Number(p.elev_m).toLocaleString('en-IN') + ' m' : '', when]
          .filter(Boolean).join(' · ') + '</span>';
    });
  } else if (key === 'seas' || key === 'straits') {
    const base = key === 'seas' ? 'wp-seas' : 'wp-straits';
    if (!m.getLayer(base + '-fill')) {
      m.addLayer({
        id: base + '-fill', type: 'fill', source: srcId,
        paint: {
          'fill-color': P.sea,
          'fill-opacity': ['match', ['get', 'kind'], 'strait', 0.3, 'channel', 0.3, 'sound', 0.3, 'gulf', 0.16, 0.1],
        },
      });
    }
    if (!m.getLayer(base + '-label')) {
      m.addLayer({
        id: base + '-label', type: 'symbol', source: srcId,
        layout: {
          'text-field': ['get', 'name'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 1, 9 * app.labelScale, 5, 12 * app.labelScale],
          'text-font': LABEL_FONT, 'text-transform': 'uppercase', 'text-letter-spacing': 0.12,
          'text-padding': 10, 'text-allow-overlap': false, 'symbol-sort-key': 8,
        },
        paint: { 'text-color': P.sea, 'text-halo-color': P.halo, 'text-halo-width': 1.5 },
      });
    }
    addHover(m, base + '-fill', (p) =>
      '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">' + esc(p.kind) + '</span>');
  } else if (key === 'deeps') {
    if (!m.getLayer('wp-deeps-fill')) {
      m.addLayer({ id: 'wp-deeps-fill', type: 'fill', source: srcId, paint: { 'fill-color': P.deep, 'fill-opacity': 0.35 } });
    }
    addHover(m, 'wp-deeps-fill', (p) =>
      '<strong>Ocean deeper than 7,000 m</strong><br><span style="opacity:.7">' +
      'The trench zones — Mariana, Tonga, Kermadec, Puerto Rico, Java and the rest</span>');
  }
}

/* what World mode is allowed to show: these layers never appear in an India mode */
export function applyVisibility() {
  const m = app.map;
  if (!m) return;
  const world = app.mode === 'world';
  Object.entries(WORLD_PHYSICAL).forEach(([key, spec]) => {
    const visible = world && on(key);
    spec.layers.forEach((id) => {
      if (!m.getLayer(id)) return;
      m.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
    });
  });
}

export async function toggle(key, want) {
  const spec = WORLD_PHYSICAL[key];
  if (!spec) return false;
  app.layers['w-' + key] = Boolean(want);
  if (want) {
    try {
      await ensureOne(key);
    } catch (err) {
      console.error('world physical ' + key, err);
      setStatus('Could not load the ' + spec.label + ' layer.', true);
      setTimeout(() => setStatus(''), 3200);
      app.layers['w-' + key] = false;
      return false;
    }
  }
  applyVisibility();
  if (app.hooks.worldLegend) app.hooks.worldLegend();
  return true;
}

/* after a basemap style change every custom source is gone: put back the ones on */
export function rebuild() {
  Object.keys(WORLD_PHYSICAL).forEach((key) => {
    if (on(key)) ensureOne(key).then(applyVisibility).catch(() => {});
  });
}

/* the legend groups for whatever is on, in the order a reader reads them */
export function legendGroups() {
  const P = col();
  return Object.entries(WORLD_PHYSICAL)
    .filter(([key]) => on(key))
    .map(([, spec]) => ({
      title: spec.legend.title,
      classes: spec.legend.classes.map((c) => ({ ...c, color: P[spec.legend.colour] })),
      source: spec.legend.source,
    }));
}

/* ------------------------------------------------------------- the click card */
/* The same card the India layers open: a click on a world feature gives its facts
   and the two ways out. A volcano's last eruption is the fact most worth printing,
   and a negative year is read as BCE. */
const CARD = {
  'wp-volcano-dot': (p) => ({
    kicker: 'Volcano',
    facts: [
      ['Country', p.country],
      ['Type', p.type],
      ['Elevation', typeof p.elev_m === 'number' ? p.elev_m.toLocaleString('en-IN') + ' m' : ''],
      ['Last eruption', typeof p.last_eruption === 'number'
        ? (p.last_eruption < 0 ? Math.abs(p.last_eruption).toLocaleString('en-IN') + ' BCE' : String(p.last_eruption))
        : 'not dated'],
      ['Volcanic arc', p.arc],
    ],
    query: p.name,
    source: 'Smithsonian Global Volcanism Program',
  }),
  'wp-rivers-line': (p) => ({ kicker: 'River', facts: [['Kind', p.kind]], query: p.name + ' river', source: 'Natural Earth 1:50m' }),
  'wp-lakes-fill': (p) => ({ kicker: 'Lake', facts: [['Rank', p.rank]], query: p.name + ' lake', source: 'Natural Earth 1:10m' }),
  'wp-peaks-dot': (p) => ({
    kicker: 'Peak',
    facts: [['Elevation', typeof p.elev_m === 'number' ? p.elev_m.toLocaleString('en-IN') + ' m' : ''], ['Kind', p.kind]],
    query: p.name,
    source: 'Natural Earth 1:10m',
  }),
  'wp-seas-fill': (p) => ({ kicker: 'Sea or gulf', facts: [['Kind', p.kind]], query: p.name, source: 'Natural Earth 1:10m' }),
  'wp-straits-fill': (p) => ({ kicker: 'Strait or channel', facts: [['Kind', p.kind]], query: p.name + ' strait', source: 'Natural Earth 1:10m' }),
  'wp-deeps-fill': () => ({
    kicker: 'Ocean deep',
    facts: [['Depth', 'deeper than 7,000 m'], ['Note', 'the trench zones: Mariana, Tonga, Kermadec, Puerto Rico, Java']],
    query: 'oceanic trench',
    source: 'Natural Earth 1:10m bathymetry',
  }),
};

function initCards(m) {
  if (!m || m.__wpCards) return;
  m.on('click', (e) => {
    const ids = Object.keys(CARD).filter((id) => m.getLayer(id));
    if (!ids.length) return;
    let feats = [];
    try {
      feats = m.queryRenderedFeatures(e.point, { layers: ids });
    } catch (err) {
      return;
    }
    if (!feats.length) return;
    const f = feats[0];
    const build = CARD[f.layer.id];
    if (!build) return;
    const spec = build(f.properties || {});
    featureCard.show({
      title: (f.properties || {}).name || spec.kicker,
      point: e.lngLat ? { lat: e.lngLat.lat, lng: e.lngLat.lng } : null,
      ...spec,
    });
  });
  m.__wpCards = true;
}

/* the rows are ours: app.js does not know about data-world-layer */
export function bindRows() {
  if (bound) return;
  document.querySelectorAll('[data-world-layer]').forEach((box) => {
    box.addEventListener('change', () => {
      toggle(box.dataset.worldLayer, box.checked);
    });
  });
  bound = true;
}

/* called once, after the map is up */
export function init(m) {
  bindRows();
  initCards(m);
  applyVisibility();
}
