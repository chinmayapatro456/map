/* world-layers.js — the Phase 5 World-atlas physical layers: seas and gulfs,
   straits and chokepoints, deserts, island groups, plate boundaries, volcanoes
   and ocean currents.

   All of it is world-mode only, and none of it is fetched until the World tab is
   opened and the checkbox ticked, so the India atlas pays nothing for it. The
   data comes from scripts/build-world-extra.py; provenance is in
   data/world/extra-meta.json and docs/WORLD-NOTES.md.

   Ocean currents are schematic paths, not measured vectors — the popup says so. */

import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';
import { DATA, LABEL_FONT } from './config.js';
import { app, getJSON } from './state.js';

const COLORS = {
  light: {
    sea: '#2f6f9f', seaLabel: '#1e4b6e', desert: '#c98a3c', desertLabel: '#7a4a10',
    island: '#2f8f7a', islandLabel: '#1d5f52', plate: '#a23b3b',
    volcano: '#b91c1c', currentWarm: '#d9480f', currentCold: '#1c6fb8',
    strait: '#7c3aed', halo: '#ffffff', label: '#0f172a',
  },
  atlas: {
    sea: '#2f7f96', seaLabel: '#1d5468', desert: '#b8863f', desertLabel: '#6d4715',
    island: '#3f7a5a', islandLabel: '#2a5540', plate: '#8f3a2a',
    volcano: '#a63a1c', currentWarm: '#b4541c', currentCold: '#1e5aa8',
    strait: '#6b4a8f', halo: '#fdf8ee', label: '#3a2c1c',
  },
  dark: {
    sea: '#38bdf8', seaLabel: '#7dd3fc', desert: '#d6b06a', desertLabel: '#e8c894',
    island: '#34d399', islandLabel: '#6ee7b7', plate: '#f87171',
    volcano: '#fb7185', currentWarm: '#fb923c', currentCold: '#60a5fa',
    strait: '#c4b5fd', halo: '#0b1220', label: '#e2e8f0',
  },
};

const col = () => COLORS[app.theme] || COLORS.light;
let hoverPopup = null;

const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const row = (label, value) =>
  value === undefined || value === null || value === ''
    ? ''
    : '<br><span style="opacity:.72">' + label + ' ' + esc(value) + '</span>';

/* Layer order, lowest first. `kind` decides the geometry handling. */
const LAYERS = [
  { key: 'wplates', kind: 'line', file: '/world/plates.geojson', store: 'platesGeo',
    colour: 'plate', width: 1.4, dash: null, opacity: 0.85, minzoom: 0,
    html: (p) => '<strong>Plate boundary</strong>' +
      row('·', p.kind || 'boundary') + (p.name ? row('Name:', p.name) : '') },
  { key: 'wseas', kind: 'fill', file: '/world/seas.geojson', store: 'seasGeo',
    colour: 'sea', labelAt: 'label', minzoom: 2.6, labelMinzoom: 2.6,
    html: (p) => '<strong>' + esc(p.name) + '</strong>' + row('·', p.kind) },
  { key: 'wdeserts', kind: 'fill', file: '/world/deserts.geojson', store: 'desertsGeo',
    colour: 'desert', labelAt: 'label', minzoom: 1.4, labelMinzoom: 1.8,
    html: (p) => '<strong>' + esc(p.name) + '</strong>' + row('·', 'desert') },
  { key: 'wislands', kind: 'fill', file: '/world/islands.geojson', store: 'islandsGeo',
    colour: 'island', labelAt: 'label', minzoom: 1.4, labelMinzoom: 2.4,
    html: (p) => '<strong>' + esc(p.name) + '</strong>' + row('·', 'island group') },
  { key: 'wcurrents', kind: 'line', file: '/world/currents.json', store: 'currentsGeo',
    colour: 'currentCold', width: 1.6, dash: [2, 1.6], opacity: 0.9, minzoom: 0,
    html: (p) => '<strong>' + esc(p.name) + '</strong>' +
      row('·', p.kind + ' current') + (p.note ? row('·', p.note) : '') +
      '<br><span style="opacity:.6">Schematic path, not a measured vector.</span>' },
  { key: 'wstraits', kind: 'point', file: '/world/straits.json', store: 'straitsGeo',
    colour: 'strait', labelAt: 'name', minzoom: 0, labelMinzoom: 2.2,
    html: (p) => '<strong>' + esc(p.name) + '</strong>' + (p.note ? row('·', p.note) : '') },
  { key: 'wvolcanoes', kind: 'point', file: '/world/volcanoes.json', store: 'volcanoesGeo',
    colour: 'volcano', labelAt: 'name', minzoom: 0, labelMinzoom: 4.2,
    html: (p) => '<strong>' + esc(p.name) + '</strong>' +
      row('·', p.country) +
      row('Elevation:', p.elev_m ? p.elev_m.toLocaleString('en-IN') + ' m' : 'not recorded') },
];

export const WORLD_LAYER_KEYS = LAYERS.map((l) => l.key);

/* JSON point/line lists arrive as arrays; MapLibre wants GeoJSON. */
function toGeoJSON(kind, raw) {
  if (raw.type === 'FeatureCollection') return raw;
  if (kind === 'point') {
    return {
      type: 'FeatureCollection',
      features: raw.map((o) => ({
        type: 'Feature',
        properties: o,
        geometry: { type: 'Point', coordinates: [o.lon, o.lat] },
      })),
    };
  }
  if (kind === 'line') {
    return {
      type: 'FeatureCollection',
      features: raw.map((o) => ({
        type: 'Feature',
        properties: o,
        geometry: { type: 'LineString', coordinates: o.path },
      })),
    };
  }
  return raw;
}

/* Polygons carry their label anchor in properties.label, because a centroid of
   the Bay of Bengal is not where the words should go. */
function labelGeoJSON(data, field) {
  return {
    type: 'FeatureCollection',
    features: data.features
      .filter((f) => Array.isArray(f.properties[field]))
      .map((f) => ({
        type: 'Feature',
        properties: { name: f.properties.name },
        geometry: { type: 'Point', coordinates: f.properties[field] },
      })),
  };
}

function insertBefore(m) {
  if (m.getLayer('world-ref')) return 'world-ref';
  if (m.getLayer('world-line')) return 'world-line';
  return undefined;
}

function bindHover(m, layerId, html) {
  const flag = '__hover_' + layerId;
  if (m[flag]) return;
  const show = (e) => {
    const f = e.features && e.features[0];
    if (!f) return;
    m.getCanvas().style.cursor = 'pointer';
    if (!hoverPopup) {
      hoverPopup = new maplibregl.Popup({
        closeButton: false, closeOnClick: false, offset: 8, maxWidth: '280px',
      });
    }
    hoverPopup.setLngLat(e.lngLat).setHTML(html(f.properties || {})).addTo(m);
  };
  const hide = () => {
    m.getCanvas().style.cursor = '';
    if (hoverPopup) hoverPopup.remove();
  };
  m.on('mousemove', layerId, show);
  m.on('click', layerId, show);
  m.on('mouseleave', layerId, hide);
  m[flag] = true;
}

async function ensure(def) {
  const m = app.map;
  if (!m) return;
  const C = col();
  if (!app[def.store]) {
    const raw = await getJSON(DATA + def.file);
    app[def.store] = toGeoJSON(def.kind, raw);
  }
  const data = app[def.store];
  if (!m.getSource(def.key)) m.addSource(def.key, { type: 'geojson', data });
  const before = insertBefore(m);

  if (def.kind === 'fill') {
    if (!m.getLayer(def.key + '-fill')) {
      m.addLayer({
        id: def.key + '-fill', type: 'fill', source: def.key,
        paint: { 'fill-color': C[def.colour], 'fill-opacity': 0.16 },
      }, before);
    }
    if (!m.getLayer(def.key + '-line')) {
      m.addLayer({
        id: def.key + '-line', type: 'line', source: def.key,
        paint: { 'line-color': C[def.colour], 'line-width': 0.7, 'line-opacity': 0.6 },
      }, before);
    }
  } else if (def.kind === 'line') {
    const warm = def.key === 'wcurrents';
    if (!m.getLayer(def.key + '-line')) {
      m.addLayer({
        id: def.key + '-line', type: 'line', source: def.key,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: warm
          ? {
              'line-color': ['case', ['==', ['get', 'kind'], 'warm'], C.currentWarm, C.currentCold],
              'line-width': def.width,
              'line-dasharray': def.dash,
              'line-opacity': def.opacity,
            }
          : {
              'line-color': C[def.colour],
              'line-width': def.width,
              'line-opacity': def.opacity,
            },
      }, before);
    }
  } else if (def.kind === 'point') {
    if (!m.getLayer(def.key + '-dot')) {
      m.addLayer({
        id: def.key + '-dot', type: 'circle', source: def.key,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 3, 5, 5, 9, 7],
          'circle-color': C[def.colour],
          'circle-opacity': 0.9,
          'circle-stroke-color': C.halo,
          'circle-stroke-width': 1.2,
        },
      }, before);
    }
  }

  if (def.labelAt) {
    const srcId = def.key + '-labels';
    if (!m.getSource(srcId)) {
      const labelData = def.kind === 'point' ? data : labelGeoJSON(data, def.labelAt);
      m.addSource(srcId, { type: 'geojson', data: labelData });
    }
    if (!m.getLayer(srcId)) {
      m.addLayer({
        id: srcId, type: 'symbol', source: srcId,
        minzoom: def.labelMinzoom || 3,
        layout: {
          'text-field': ['get', 'name'],
          'text-size': ['interpolate', ['linear'], ['zoom'],
            def.labelMinzoom || 3, 9 * app.labelScale, 8, 12 * app.labelScale],
          'text-font': LABEL_FONT,
          'text-max-width': 9,
          'text-padding': 4,
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': C[def.colour + 'Label'] || C[def.colour],
          'text-halo-color': C.halo,
          'text-halo-width': 1.5,
        },
      }, before);
    }
  }

  bindHover(m, def.kind === 'point' ? def.key + '-dot' : def.key + (def.kind === 'line' ? '-line' : '-fill'), def.html);
  applyWorldVisibility();
}

export async function ensureWorldLayer(key) {
  const def = LAYERS.find((l) => l.key === key);
  if (!def) return;
  await ensure(def);
}

export async function ensureWorldLayers(keys) {
  await Promise.all((keys || []).map((k) => ensureWorldLayer(k).catch((err) => {
    console.error('world layer ' + k, err);
  })));
}

const idsOf = (def) => {
  const out = [];
  if (def.kind === 'fill') out.push(def.key + '-fill', def.key + '-line');
  else out.push(def.key + '-line', def.key + '-dot');
  if (def.labelAt) out.push(def.key + '-labels');
  return out;
};

export function applyWorldVisibility() {
  const m = app.map;
  if (!m) return;
  const on = app.mode === 'world';
  LAYERS.forEach((def) => {
    const shown = on && !!app.world.layers[def.key];
    idsOf(def).forEach((id) => {
      if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', shown ? 'visible' : 'none');
    });
  });
}

export function applyWorldPaints() {
  const m = app.map;
  if (!m) return;
  const C = col();
  LAYERS.forEach((def) => {
    const fillId = def.key + '-fill';
    const lineId = def.key + '-line';
    if (m.getLayer(fillId)) m.setPaintProperty(fillId, 'fill-color', C[def.colour]);
    if (m.getLayer(lineId)) {
      if (def.key === 'wcurrents') {
        m.setPaintProperty(lineId, 'line-color',
          ['case', ['==', ['get', 'kind'], 'warm'], C.currentWarm, C.currentCold]);
      } else {
        m.setPaintProperty(lineId, 'line-color', C[def.colour]);
      }
    }
    if (m.getLayer(def.key + '-dot')) {
      m.setPaintProperty(def.key + '-dot', 'circle-color', C[def.colour]);
      m.setPaintProperty(def.key + '-dot', 'circle-stroke-color', C.halo);
    }
    if (m.getLayer(def.key + '-labels')) {
      m.setPaintProperty(def.key + '-labels', 'text-color',
        C[def.colour + 'Label'] || C[def.colour]);
      m.setPaintProperty(def.key + '-labels', 'text-halo-color', C.halo);
    }
  });
}

/* After a basemap style change the sources are gone; re-add what was loaded. */
export function rebuildWorldLayers() {
  LAYERS.forEach((def) => {
    if (app[def.store]) ensure(def).catch((err) => console.error('world layer', def.key, err));
  });
}
