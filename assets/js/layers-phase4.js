/* layers-phase4.js — the Phase 4 thematic layers: UNESCO World Heritage sites,
   mountain passes, dams, tiger and biosphere reserves, and ports.

   Kept out of layers.js on purpose: that file is shared with every other phase,
   so this one owns its sources, layers, popups and colours, and layers.js only
   calls applyPhase4Visibility() from its own applyVisibility(). The data comes
   from scripts/build-phase4-layers.py; each feature carries its source Q-id in
   `wd` (or `src: "wikipedia"`), and data/meta/layers-phase4.json holds the
   provenance block the panel footnote reads. */

import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';
import { DATA, PALETTE, LABEL_FONT } from './config.js';
import { app, getJSON } from './state.js';

const pal = () => PALETTE[app.theme] || PALETTE.light;
let hoverPopup = null;

const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const row = (label, value) =>
  value === undefined || value === null || value === ''
    ? ''
    : '<br><span style="opacity:.72">' + label + ' ' + esc(value) + '</span>';

/* One entry per layer. `key` is also the checkbox's data-layer value and the
   key in app.layers, so the panel, the preset and the hash all agree. */
const LAYERS = {
  unesco: {
    file: '/themes/unesco.geojson',
    store: 'unescoGeo',
    colour: 'heritage',
    dot: 4.6,
    label: 5.4,
    /* cultural / natural / mixed, in the order the legend lists them */
    category: {
      field: 'category',
      order: ['Cultural', 'Natural', 'Mixed'],
      colours: () => [pal().heritage, pal().heritageNatural, pal().heritageMixed],
    },
    html: (p) =>
      '<strong>' + esc(p.name) + '</strong>' +
      row('·', p.category + (p.year ? ', inscribed ' + p.year : '')) +
      row('State:', p.state) +
      (p.components > 1 ? row('·', p.components + ' component sites') : '') +
      (p.property && p.property !== p.name ? row('UNESCO name:', p.property) : ''),
  },
  passes: {
    file: '/themes/passes.geojson',
    store: 'passesGeo',
    colour: 'pass',
    dot: 4.2,
    label: 5.2,
    html: (p) =>
      '<strong>' + esc(p.name) + '</strong>' +
      row('·', p.elev_m ? p.elev_m.toLocaleString('en-IN') + ' m' : 'elevation not recorded') +
      row('State:', p.state) +
      (p.note ? row('·', p.note) : ''),
  },
  dams: {
    file: '/themes/dams.geojson',
    store: 'damsGeo',
    colour: 'dam',
    dot: 4.2,
    label: 5.6,
    html: (p) =>
      '<strong>' + esc(p.name) + '</strong>' +
      row('·', p.height_m ? p.height_m + ' m high' : 'height not recorded') +
      (p.river ? row('River:', p.river) : '') +
      (p.opened ? row('Opened:', p.opened) : '') +
      row('State:', p.state),
  },
  reserves: {
    file: '/themes/reserves.geojson',
    store: 'reservesGeo',
    colour: 'reserve',
    dot: 4.2,
    label: 6.2,
    category: {
      field: 'kind',
      order: ['Tiger reserve', 'Biosphere reserve'],
      colours: () => [pal().reserve, pal().reserveBio],
    },
    html: (p) =>
      '<strong>' + esc(p.name) + '</strong>' +
      row('·', p.kind) +
      (p.year ? row('Notified:', p.year) : '') +
      row('State:', p.state),
  },
  ports: {
    file: '/themes/ports.geojson',
    store: 'portsGeo',
    colour: 'port',
    dot: 4.6,
    label: 4.6,
    category: {
      field: 'kind',
      order: ['Major', 'Non-major'],
      colours: () => [pal().port, pal().portMinor],
    },
    html: (p) =>
      '<strong>' + esc(p.name) + '</strong>' +
      row('·', p.kind + ' port, ' + (p.coast || '') + ' coast') +
      row('State:', p.state),
  },
};

function circleColor(def) {
  if (!def.category) return pal()[def.colour];
  const expr = ['match', ['get', def.category.field]];
  const cols = def.category.colours();
  def.category.order.forEach((name, i) => expr.push(name, cols[i]));
  expr.push(pal()[def.colour]);
  return expr;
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
        closeButton: false, closeOnClick: false, offset: 10, maxWidth: '280px',
      });
    }
    hoverPopup.setLngLat(e.lngLat).setHTML(html(f.properties || {})).addTo(m);
  };
  const hide = () => {
    m.getCanvas().style.cursor = '';
    if (hoverPopup) hoverPopup.remove();
  };
  m.on('mousemove', layerId, show);
  /* a tap has no hover: the same popup on click keeps touch devices working
     without waiting for Phase 7's bottom sheet */
  m.on('click', layerId, show);
  m.on('mouseleave', layerId, hide);
  m[flag] = true;
}

async function ensure(key) {
  const m = app.map;
  const def = LAYERS[key];
  if (!m || !def) return;
  if (!app[def.store]) app[def.store] = await getJSON(DATA + def.file);
  const data = app[def.store];
  if (!m.getSource(key)) m.addSource(key, { type: 'geojson', data });
  const before = m.getLayer('states-label') ? 'states-label' : undefined;

  if (!m.getLayer(key + '-dot')) {
    m.addLayer({
      id: key + '-dot',
      type: 'circle',
      source: key,
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'],
          3, 2.6, 6, 4.2, 9, 6.2, 12, 8],
        'circle-color': circleColor(def),
        'circle-opacity': 0.92,
        'circle-stroke-color': pal().halo,
        'circle-stroke-width': 1.1,
      },
    }, before);
  }
  if (!m.getLayer(key + '-label')) {
    m.addLayer({
      id: key + '-label',
      type: 'symbol',
      source: key,
      minzoom: def.label,
      layout: {
        'text-field': ['get', 'name'],
        'text-size': ['interpolate', ['linear'], ['zoom'],
          def.label, 9.5 * app.labelScale, 10, 12 * app.labelScale],
        'text-font': LABEL_FONT,
        'text-offset': [0, 0.9],
        'text-anchor': 'top',
        'text-max-width': 8,
        'text-padding': 3,
      },
      paint: { 'text-color': pal().label, 'text-halo-color': pal().halo, 'text-halo-width': 1.4 },
    }, before);
  }
  bindHover(m, key + '-dot', def.html);
  applyPhase4Visibility();
}

export const ensureUNESCO = () => ensure('unesco');
export const ensurePasses = () => ensure('passes');
export const ensureDams = () => ensure('dams');
export const ensureReserves = () => ensure('reserves');
export const ensurePorts = () => ensure('ports');

export const PHASE4_KEYS = Object.keys(LAYERS);

/* Called from layers.applyVisibility() and from every ensure() above. */
export function applyPhase4Visibility() {
  const m = app.map;
  if (!m) return;
  const explore = app.mode === 'explore';
  Object.keys(LAYERS).forEach((key) => {
    const on = explore && !!app.layers[key];
    [key + '-dot', key + '-label'].forEach((id) => {
      if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    });
  });
}

/* Repaint after a theme switch: the colours live in PALETTE, not in CSS. */
export function applyPhase4Paints() {
  const m = app.map;
  if (!m) return;
  Object.entries(LAYERS).forEach(([key, def]) => {
    if (m.getLayer(key + '-dot')) {
      m.setPaintProperty(key + '-dot', 'circle-color', circleColor(def));
      m.setPaintProperty(key + '-dot', 'circle-stroke-color', pal().halo);
    }
    if (m.getLayer(key + '-label')) {
      m.setPaintProperty(key + '-label', 'text-color', pal().label);
      m.setPaintProperty(key + '-label', 'text-halo-color', pal().halo);
    }
  });
}

/* After a basemap style change every custom source is gone; re-add what was on. */
export function rebuildPhase4() {
  Object.keys(LAYERS).forEach((key) => {
    if (app[LAYERS[key].store]) ensure(key).catch((err) => console.error('phase 4', key, err));
  });
}
