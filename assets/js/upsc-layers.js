/* upsc-layers.js — the high-yield UPSC spatial layers (Agent 2).

   Seven India layers and one world physical layer, each a plain GeoJSON/JSON
   file under data/, lazy-loaded the first time its checkbox is ticked:

     passes              data/themes/passes.geojson
     dams                data/themes/dams.geojson
     tiger-reserves      data/themes/tiger-reserves.geojson
     biosphere-reserves  data/themes/biosphere-reserves.geojson
     unesco              data/themes/unesco.geojson
     ports-waterways     data/themes/ports-waterways.geojson
     places-in-news      data/themes/places-in-news.json
     world-physical      data/world/physical.geojson

   Wiring (Agent 5 owns index.html and app.js):

     import { initUpscLayers } from './upsc-layers.js';
     initUpscLayers(map, app);          // after map load, once

   Every checkbox in the layer drawer carries data-upsc-layer="<key>"; this
   module binds them itself, so app.js needs no per-layer branch. The module
   also listens for the basemap's `style.load` and rebuilds its own sources,
   because setStyle() drops every custom source on the map.

   Nothing here invents a figure: counts come from the files, and each layer's
   provenance record lives in data/meta/provenance.json. */

import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';
import { DATA, LABEL_FONT } from './config.js';
import { getJSON, setStatus } from './state.js';

/* ------------------------------------------------------------- the catalog
   `kind` picks the geometry the file holds; `file` is relative to DATA. */
export const UPSC_LAYERS = {
  passes: {
    file: '/themes/passes.geojson',
    label: 'Mountain passes',
    kind: 'points',
    minzoom: 4.6,
    color: { light: '#b45309', atlas: '#8a4a12', dark: '#fbbf24' },
    fields: ['connects'],
  },
  dams: {
    file: '/themes/dams.geojson',
    label: 'Dams & hydel projects',
    kind: 'points',
    minzoom: 4.6,
    color: { light: '#1d4ed8', atlas: '#1e5aa8', dark: '#60a5fa' },
    fields: ['river', 'purpose'],
  },
  'tiger-reserves': {
    file: '/themes/tiger-reserves.geojson',
    label: 'Tiger reserves (NTCA)',
    kind: 'points',
    minzoom: 5,
    color: { light: '#b91c1c', atlas: '#8f2d1b', dark: '#f87171' },
    fields: ['core_pa', 'notified_year', 'area_km2'],
  },
  'biosphere-reserves': {
    file: '/themes/biosphere-reserves.geojson',
    label: 'Biosphere reserves',
    kind: 'points',
    minzoom: 4.8,
    color: { light: '#15803d', atlas: '#2f6b34', dark: '#4ade80' },
    /* the 12 UNESCO MAB sites are green, national-only reserves grey: that
       distinction is exactly what a Prelims question tests */
    byField: {
      field: 'mab',
      yes: { light: '#15803d', atlas: '#2f6b34', dark: '#4ade80' },
      no: { light: '#94a3b8', atlas: '#a08a6a', dark: '#64748b' },
    },
    fields: ['mab_status', 'designated_year'],
  },
  unesco: {
    file: '/themes/unesco.geojson',
    label: 'UNESCO World Heritage',
    kind: 'points',
    minzoom: 4.4,
    color: { light: '#7c3aed', atlas: '#7a4712', dark: '#c4b5fd' },
    byField: {
      field: 'heritage_type',
      match: {
        Cultural: { light: '#7c3aed', atlas: '#7a4712', dark: '#c4b5fd' },
        Natural: { light: '#047857', atlas: '#2f6b34', dark: '#34d399' },
        Mixed: { light: '#b45309', atlas: '#8a4a12', dark: '#fbbf24' },
      },
    },
    fields: ['heritage_type', 'year_inscribed'],
  },
  'ports-waterways': {
    file: '/themes/ports-waterways.geojson',
    label: 'Ports & National Waterways',
    kind: 'mixed',
    minzoom: 4.2,
    color: { light: '#0e7490', atlas: '#1b5a66', dark: '#22d3ee' },
    fields: ['status', 'connects', 'river', 'length_km'],
  },
  'places-in-news': {
    file: '/themes/places-in-news.json',
    label: 'Places in the news',
    kind: 'places',
    minzoom: 3.4,
    color: { light: '#be185d', atlas: '#8f1d3f', dark: '#fb7185' },
    fields: ['region', 'date', 'syllabus_link'],
  },
  'world-physical': {
    file: '/world/physical.geojson',
    label: 'World physical',
    kind: 'mixed',
    minzoom: 2.2,
    color: { light: '#0369a1', atlas: '#1b5a66', dark: '#38bdf8' },
    fields: ['connects'],
  },
};

const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

const num = (v) => (typeof v === 'number' ? v.toLocaleString('en-IN') : v);

/* ------------------------------------------------------------- module state */
const store = {
  map: null,
  app: null,
  data: {},          // key -> FeatureCollection / places array
  ready: new Set(),  // keys whose source and layers are on the map
  visible: {},       // key -> boolean
  hover: null,       // the shared hover popup
  bound: new Set(),  // layer ids that already have hover handlers
  init: false,
};

const pal = () => (store.app && store.app.theme) || 'atlas';
const srcId = (key) => 'upsc-' + key;
const layerIds = (key) => ({
  point: 'upsc-' + key + '-pt',
  line: 'upsc-' + key + '-ln',
  label: 'upsc-' + key + '-lbl',
});

/* Insert below the state labels so the base atlas keeps its hierarchy. */
function beforeId(m) {
  return m.getLayer('states-label') ? 'states-label' : undefined;
}

/* --------------------------------------------------------------- popup HTML */
function tooltip(key, props) {
  const cfg = UPSC_LAYERS[key];
  const rows = [];
  const add = (label, value) => {
    if (value === undefined || value === null || value === '' || value === false) return;
    rows.push(
      '<div class="upsc-tt-row"><span>' + esc(label) + '</span><b>' + esc(num(value)) + '</b></div>'
    );
  };

  add('State', props.state);
  add('Where', props.connects);
  add('River', props.river);
  add('Purpose', props.purpose);
  add('Type', props.heritage_type);
  add('Inscribed', props.year_inscribed);
  add('MAB', props.mab_status);
  add('Designated', props.designated_year);
  add('Core', props.core_pa);
  add('Notified', props.notified_year);
  add('Area', props.area_km2 ? num(props.area_km2) + ' km²' : null);
  add('Status', props.status);
  add('Length', props.length_km ? num(props.length_km) + ' km' : null);
  add('Region', props.region);
  add('Date', props.date);
  add('Syllabus', props.syllabus_link);
  add('Current', props.current_type);

  const note = props.exam_note || props.news_summary || '';
  return (
    '<div class="upsc-tt">' +
    '<div class="upsc-tt-head"><b>' + esc(props.name) + '</b>' +
    '<span>' + esc(props.category || cfg.label) + '</span></div>' +
    (note ? '<p class="upsc-tt-note">' + esc(note) + '</p>' : '') +
    (rows.length ? rows.join('') : '') +
    '<div class="upsc-tt-src">' + esc(props.source || '') + '</div>' +
    '</div>'
  );
}

/* ---------------------------------------------------------- data loading */
function normalise(key, raw) {
  if (UPSC_LAYERS[key].kind !== 'places') return raw;
  /* places-in-news.json is a plain list, not GeoJSON: wrap it once here so the
     rest of the module only ever sees a FeatureCollection */
  return {
    type: 'FeatureCollection',
    metadata: raw.metadata || {},
    features: (raw.places || []).map((p) => ({
      type: 'Feature',
      properties: p,
      geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
    })),
  };
}

async function ensureData(key) {
  if (!store.data[key]) {
    const raw = await getJSON(DATA + UPSC_LAYERS[key].file);
    store.data[key] = normalise(key, raw);
  }
  return store.data[key];
}

/* ---------------------------------------------------------- paint & layers */
function pointColor(key) {
  const cfg = UPSC_LAYERS[key];
  const theme = pal();
  const base = cfg.color[theme] || cfg.color.atlas;
  if (cfg.byField && cfg.byField.match) {
    const entries = Object.entries(cfg.byField.match).flatMap(([label, cols]) => [
      label, cols[theme] || cols.atlas,
    ]);
    return ['match', ['get', cfg.byField.field], ...entries, base];
  }
  if (cfg.byField && cfg.byField.field) {
    const yes = cfg.byField.yes[theme] || cfg.byField.yes.atlas;
    const no = (cfg.byField.no || cfg.byField.yes)[theme] || (cfg.byField.no || cfg.byField.yes).atlas;
    return ['case', ['==', ['get', cfg.byField.field], true], yes, no];
  }
  return base;
}

function addLayers(key) {
  const m = store.map;
  const cfg = UPSC_LAYERS[key];
  const id = layerIds(key);
  const source = srcId(key);
  const theme = pal();
  const color = pointColor(key);
  const before = beforeId(m);

  if (cfg.kind === 'points' || cfg.kind === 'mixed' || cfg.kind === 'places') {
    if (!m.getLayer(id.point)) {
      m.addLayer(
        {
          id: id.point,
          type: 'circle',
          source,
          filter: ['==', ['geometry-type'], 'Point'],
          paint: {
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 3, 6, 5, 9, 7.5],
            'circle-color': color,
            'circle-opacity': 0.95,
            'circle-stroke-color': theme === 'dark' ? '#0b1220' : '#ffffff',
            'circle-stroke-width': 1.3,
          },
        },
        before
      );
    }
  }

  if (cfg.kind === 'mixed') {
    if (!m.getLayer(id.line)) {
      m.addLayer(
        {
          id: id.line,
          type: 'line',
          source,
          filter: ['==', ['geometry-type'], 'LineString'],
          paint: {
            'line-color': color,
            'line-width': ['interpolate', ['linear'], ['zoom'], 3, 1.4, 8, 2.6],
            'line-opacity': 0.9,
            'line-dasharray': key === 'world-physical' ? [2, 1.4] : [1.6, 1.1],
          },
        },
        before
      );
    }
  }

  if (!m.getLayer(id.label)) {
    m.addLayer(
      {
        id: id.label,
        type: 'symbol',
        source,
        minzoom: cfg.minzoom,
        layout: {
          'text-field': ['get', 'name'],
          'text-font': LABEL_FONT,
          'text-size': [
            'interpolate', ['linear'], ['zoom'],
            cfg.minzoom, 9 * ((store.app && store.app.labelScale) || 1),
            cfg.minzoom + 4, 12 * ((store.app && store.app.labelScale) || 1),
          ],
          'text-offset': [0, 0.9],
          'text-anchor': 'top',
          'text-max-width': 8,
          'text-allow-overlap': false,
          'text-optional': true,
        },
        paint: {
          'text-color': theme === 'dark' ? '#e2e8f0' : '#0f172a',
          'text-halo-color': theme === 'dark' ? '#0b1220' : '#ffffff',
          'text-halo-width': 1.5,
        },
      },
      before
    );
  }

  bindHover(key);
  store.ready.add(key);
}

function bindHover(key) {
  const m = store.map;
  const id = layerIds(key);
  [id.point, id.line].forEach((layer) => {
    if (!layer || !m.getLayer(layer) || store.bound.has(layer)) return;
    store.bound.add(layer);
    m.on('mousemove', layer, (e) => {
      const f = e.features && e.features[0];
      if (!f) return;
      m.getCanvas().style.cursor = 'pointer';
      if (!store.hover) {
        store.hover = new maplibregl.Popup({
          closeButton: false,
          closeOnClick: false,
          offset: 10,
          maxWidth: '300px',
          className: 'upsc-popup',
        });
      }
      store.hover.setLngLat(e.lngLat).setHTML(tooltip(key, f.properties || {})).addTo(m);
    });
    m.on('mouseleave', layer, () => {
      m.getCanvas().style.cursor = '';
      if (store.hover) store.hover.remove();
    });
    m.on('click', layer, (e) => {
      const f = e.features && e.features[0];
      if (!f) return;
      /* a click is the hook a practice engine needs: quiz.js can listen for
         this instead of duplicating the layer plumbing */
      document.dispatchEvent(
        new CustomEvent('bm:upsc-feature', {
          detail: { layer: key, properties: f.properties || {}, lngLat: e.lngLat },
        })
      );
    });
  });
}

/* ------------------------------------------------------------- public API */
export function isUpscLayerVisible(key) {
  return Boolean(store.visible[key]);
}

export function upscLayerState() {
  return { ...store.visible };
}

export function clearUpscHover() {
  if (store.hover) store.hover.remove();
}

/* Show or hide one layer, loading its file on first use. */
export async function toggleUpscLayer(map, key, visible) {
  const m = map || store.map;
  const cfg = UPSC_LAYERS[key];
  if (!m || !cfg) return false;
  store.map = m;
  store.visible[key] = Boolean(visible);

  const box = document.querySelector('[data-upsc-layer="' + key + '"]');
  if (box) box.checked = Boolean(visible);
  if (store.app && store.app.upscLayers) store.app.upscLayers[key] = Boolean(visible);

  /* the drawer row reports what is happening: a 289 KB file must not load
     with zero feedback */
  const emit = (state, count, reason) =>
    document.dispatchEvent(new CustomEvent('bm:upsc-state', { detail: { key, state, count, reason } }));

  if (!visible) {
    const id = layerIds(key);
    [id.point, id.line, id.label].forEach((layer) => {
      if (m.getLayer(layer)) m.setLayoutProperty(layer, 'visibility', 'none');
    });
    clearUpscHover();
    emit('hidden');
    return true;
  }

  if (!store.ready.has(key) || !m.getSource(srcId(key))) {
    setStatus('Loading ' + cfg.label.toLowerCase() + '…');
    emit('loading');
    try {
      const geo = await ensureData(key);
      if (!m.getSource(srcId(key))) {
        m.addSource(srcId(key), { type: 'geojson', data: geo });
      }
      addLayers(key);
      const n = geo && geo.features ? geo.features.length : 0;
      emit('loaded', n);
    } catch (err) {
      store.visible[key] = false;
      if (box) box.checked = false;
      /* name the file that failed: the row keeps its own Retry, so the toast
         does not have to be the only place the failure is reported */
      const reason = err && err.message ? err.message : 'request failed';
      console.error('upsc layer ' + key, err);
      setStatus('Could not load ' + cfg.label.toLowerCase() + ' — ' + reason, true);
      emit('error', null, reason);
      setTimeout(() => setStatus(''), 4000);
      return false;
    }
    setStatus('');
  } else {
    const geo = store.data[key];
    emit('loaded', geo && geo.features ? geo.features.length : 0);
  }

  const id = layerIds(key);
  [id.point, id.line, id.label].forEach((layer) => {
    if (m.getLayer(layer)) m.setLayoutProperty(layer, 'visibility', 'visible');
  });
  return true;
}

/* Called by this module's own `style.load` listener, and safe to call from
   app.js after a theme switch: re-adds every layer the user had switched on. */
export function rebuildUpscLayers(map) {
  const m = map || store.map;
  if (!m) return;
  store.map = m;
  store.bound.clear();
  Object.keys(store.visible).forEach((key) => {
    if (!store.visible[key]) return;
    const geo = store.data[key];
    if (!geo) {
      /* the file was never fetched before the style change: fetch it now */
      toggleUpscLayer(m, key, true);
      return;
    }
    if (!m.getSource(srcId(key))) m.addSource(srcId(key), { type: 'geojson', data: geo });
    addLayers(key);
    const id = layerIds(key);
    [id.point, id.line, id.label].forEach((layer) => {
      if (m.getLayer(layer)) m.setLayoutProperty(layer, 'visibility', 'visible');
    });
  });
}

/* Wire the drawer checkboxes and survive basemap style changes. */
export function initUpscLayers(map, appState) {
  if (store.init) {
    store.map = map;
    store.app = appState;
    return store.visible;
  }
  store.map = map;
  store.app = appState;
  store.init = true;

  if (!store.app.upscLayers) store.app.upscLayers = {};

  document.querySelectorAll('[data-upsc-layer]').forEach((box) => {
    const key = box.dataset.upscLayer;
    if (!UPSC_LAYERS[key]) return;
    store.app.upscLayers[key] = box.checked;
    if (box.checked) {
      store.visible[key] = true;
      toggleUpscLayer(map, key, true);
    }
    box.addEventListener('change', () => {
      toggleUpscLayer(map, key, box.checked);
    });
  });

  map.on('style.load', () => rebuildUpscLayers(map));

  return store.visible;
}
