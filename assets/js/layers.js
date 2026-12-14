/* layers.js — sources, layers, visibility, data shading, grid overlays.
   Every layer here is added to the map by name and re-added after a basemap
   style change, because setStyle drops all custom sources. */

import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';
import { DATA, PALETTE, LABEL_FONT, INDIA_BOUNDS } from './config.js';
import { app, getJSON, bboxOf, setStatus } from './state.js';

const pal = () => PALETTE[app.theme] || PALETTE.light;
let eventsBound = false;
let hoverPopup = null;

/* ------------------------------------------------------------------ paint */
function shadeRange() {
  const key = app.shade;
  if (key === 'none') return null;
  const vals = app.index
    .map((e) => app.indicators[e.st_code] && app.indicators[e.st_code][key])
    .filter((v) => typeof v === 'number');
  if (!vals.length) return null;
  return { min: Math.min(...vals), max: Math.max(...vals), key };
}

function shadeColor() {
  const P = pal();
  /* a categorical series (soil order, forest type) paints one colour per class */
  if (app.shadeKind === 'category') {
    const classes = app.categoryClasses || [];
    if (!classes.length) return P.nodata;
    const expr = ['match', ['get', '__c']];
    classes.forEach((c) => expr.push(c.label, c.color));
    expr.push(P.nodata);
    return expr;
  }
  const r = shadeRange();
  if (!r) return P.fill;
  const span = r.max - r.min || 1;
  const s = (t) => Math.round((r.min + span * t) * 100) / 100;
  return [
    'case',
    ['==', ['coalesce', ['get', '__v'], null], null], P.nodata,
    ['interpolate', ['linear'], ['get', '__v'],
      s(0), P.ramp[0], s(0.34), P.ramp[1], s(0.67), P.ramp[2], s(1), P.ramp[3]],
  ];
}

function fillPaint() {
  const P = pal();
  const shaded = app.shadeKind !== 'none';
  return {
    'fill-color': [
      'case',
      ['boolean', ['feature-state', 'selected'], false], P.selected,
      ['boolean', ['feature-state', 'hover'], false], P.hover,
      shadeColor(),
    ],
    /* zoom must be the outermost expression, so it wraps the feature-state cases */
    'fill-opacity': shaded
      ? ['interpolate', ['linear'], ['zoom'],
          4, ['case',
              ['boolean', ['feature-state', 'selected'], false], 0.95,
              ['boolean', ['feature-state', 'hover'], false], 0.82,
              0.74],
          9, ['case',
              ['boolean', ['feature-state', 'selected'], false], 0.88,
              ['boolean', ['feature-state', 'hover'], false], 0.78,
              0.68]]
      : ['interpolate', ['linear'], ['zoom'],
          4, ['case',
              ['boolean', ['feature-state', 'selected'], false], 0.44,
              ['boolean', ['feature-state', 'hover'], false], 0.26,
              0.12],
          9, ['case',
              ['boolean', ['feature-state', 'selected'], false], 0.14,
              ['boolean', ['feature-state', 'hover'], false], 0.16,
              0.10]],
  };
}

function linePaint() {
  const P = pal();
  return {
    'line-color': P.line,
    'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.7, 7, 1.7, 10, 2.4],
    'line-opacity': 0.8,
  };
}

/* one label point per state: the centroid of its largest polygon part, so a
   multi-part state (Andaman & Nicobar, Lakshadweep) is not labelled three times */
function ringCentroid(ring) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, n = ring.length - 1; i < n; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[i + 1];
    const f = x0 * y1 - x1 * y0;
    a += f;
    cx += (x0 + x1) * f;
    cy += (y0 + y1) * f;
  }
  if (Math.abs(a) < 1e-9) return null;
  a *= 0.5;
  return { c: [cx / (6 * a), cy / (6 * a)], area: Math.abs(a) };
}

function labelPoint(geom) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  let best = null;
  polys.forEach((poly) => {
    const r = ringCentroid(poly[0]);
    if (r && (!best || r.area > best.area)) best = r;
  });
  if (best) return best.c;
  const b = bboxOf({ type: 'Feature', properties: {}, geometry: geom });
  return [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2];
}

function buildLabelPoints() {
  return {
    type: 'FeatureCollection',
    features: app.statesGeo.features.map((f) => ({
      type: 'Feature',
      properties: { st_nm: f.properties.st_nm, st_code: f.properties.st_code },
      geometry: { type: 'Point', coordinates: labelPoint(f.geometry) },
    })),
  };
}

function districtLabelPoints() {
  const geo = app.districtGeo || { features: [] };
  return {
    type: 'FeatureCollection',
    features: geo.features.map((f) => ({
      type: 'Feature',
      properties: { district: f.properties.district, dt_code: f.properties.dt_code },
      geometry: { type: 'Point', coordinates: labelPoint(f.geometry) },
    })),
  };
}

function labelLayout() {
  const s = app.labelScale;
  return {
    'text-field': ['get', 'st_nm'],
    'text-size': ['interpolate', ['linear'], ['zoom'], 2.4, 8 * s, 3.5, 10.5 * s, 7, 14 * s, 10, 16 * s],
    'text-font': LABEL_FONT,
    'text-max-width': 8,
    'text-padding': 3,
  };
}

function labelPaint() {
  const P = pal();
  return { 'text-color': P.label, 'text-halo-color': P.halo, 'text-halo-width': 1.5 };
}

/* ---------------------------------------------------------------- states */
function addStateLayers() {
  const m = app.map;
  if (!m.getSource('states')) {
    m.addSource('states', { type: 'geojson', data: app.statesGeo, generateId: true });
  }
  if (!m.getLayer('states-fill')) {
    m.addLayer({ id: 'states-fill', type: 'fill', source: 'states', paint: fillPaint() });
  }
  if (!m.getLayer('states-line')) {
    m.addLayer({ id: 'states-line', type: 'line', source: 'states', paint: linePaint() });
  }
  if (!m.getSource('state-label-pts')) {
    m.addSource('state-label-pts', { type: 'geojson', data: app.labelGeo || buildLabelPoints() });
  }
  if (!m.getLayer('states-label')) {
    m.addLayer({
      id: 'states-label',
      type: 'symbol',
      source: 'state-label-pts',
      minzoom: 2.4,
      layout: labelLayout(),
      paint: labelPaint(),
    });
  }
  bindStateEvents();
  applyVisibility();
}

function bindStateEvents() {
  if (eventsBound) return;
  const m = app.map;
  m.on('mousemove', 'states-fill', (e) => {
    const f = e.features && e.features[0];
    if (!f) return;
    if (app.hoverId !== null && app.hoverId !== f.id) {
      m.setFeatureState({ source: 'states', id: app.hoverId }, { hover: false });
    }
    app.hoverId = f.id;
    m.setFeatureState({ source: 'states', id: f.id }, { hover: true });
    m.getCanvas().style.cursor = 'pointer';
    if (app.hooks.hoverState) app.hooks.hoverState(f.properties);
  });
  m.on('mouseleave', 'states-fill', () => {
    if (app.hoverId !== null) {
      m.setFeatureState({ source: 'states', id: app.hoverId }, { hover: false });
    }
    app.hoverId = null;
    m.getCanvas().style.cursor = '';
    if (app.hooks.hoverState) app.hooks.hoverState(null);
  });
  m.on('click', 'states-fill', (e) => {
    const f = e.features && e.features[0];
    if (!f) return;
    if (app.hooks.clickState) app.hooks.clickState(f.properties);
  });
  eventsBound = true;
}

export function loadStates(geo) {
  app.statesGeo = geo;
  app.labelGeo = buildLabelPoints();
  geo.features.forEach((f) => {
    const rec = app.indicators[f.properties.st_code] || {};
    f.properties.__v = typeof rec[app.shade] === 'number' ? rec[app.shade] : null;
    const cat = app.categories[f.properties.st_code] || {};
    f.properties.__c = typeof cat[app.categoryKey] === 'string' ? cat[app.categoryKey] : null;
  });
  addStateLayers();
}

/* --------------------------------------------------------------- districts */
function addDistrictLayers() {
  const m = app.map;
  const P = pal();
  if (!app.districtGeo) return;
  if (m.getSource('districts')) {
    m.getSource('districts').setData(app.districtGeo);
  } else {
    m.addSource('districts', { type: 'geojson', data: app.districtGeo, generateId: true });
  }
  if (!m.getLayer('districts-fill')) {
    m.addLayer({
      id: 'districts-fill',
      type: 'fill',
      source: 'districts',
      paint: { 'fill-color': P.districtFill, 'fill-opacity': 0.04 },
    });
  }
  if (!m.getLayer('districts-line')) {
    m.addLayer({
      id: 'districts-line',
      type: 'line',
      source: 'districts',
      paint: {
        'line-color': P.districtLine,
        'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.6, 8, 1.4],
        'line-opacity': 0.9,
      },
    });
  }
  if (!m.getSource('district-label-pts')) {
    m.addSource('district-label-pts', { type: 'geojson', data: districtLabelPoints() });
  }
  if (!m.getLayer('districts-label')) {
    m.addLayer({
      id: 'districts-label',
      type: 'symbol',
      source: 'district-label-pts',
      minzoom: 6,
      layout: {
        'text-field': ['get', 'district'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 6, 10 * app.labelScale, 9, 13 * app.labelScale],
        'text-font': LABEL_FONT,
        'text-max-width': 7,
      },
      paint: { 'text-color': P.districtLabel, 'text-halo-color': P.halo, 'text-halo-width': 1.3 },
    });
  }
  if (!m.__districtEvents) {
    m.on('mousemove', 'districts-fill', (e) => {
      const d = e.features && e.features[0];
      if (!d) return;
      m.getCanvas().style.cursor = 'pointer';
      if (!hoverPopup) {
        hoverPopup = new maplibregl.Popup({
          closeButton: false, closeOnClick: false, offset: 10, className: 'district-pop',
        });
      }
      const p = d.properties;
      hoverPopup
        .setLngLat(e.lngLat)
        .setHTML(
          '<strong>' + (p.district || 'District') + '</strong><br>' +
          '<span style="opacity:.7">' + (p.st_nm || '') +
          (p.dt_code ? ' · code ' + p.dt_code : '') + '</span>'
        )
        .addTo(m);
    });
    m.on('mouseleave', 'districts-fill', () => {
      m.getCanvas().style.cursor = '';
      if (hoverPopup) hoverPopup.remove();
    });
    m.on('click', 'districts-fill', (e) => {
      const d = e.features && e.features[0];
      if (d && app.hooks.clickDistrict) app.hooks.clickDistrict(d.properties);
    });
    m.__districtEvents = true;
  }
  applyVisibility();
}

export function clearDistricts() {
  const m = app.map;
  app.districtGeo = null;
  app.districtState = null;
  if (!m) return;
  ['districts-label', 'districts-line', 'districts-fill'].forEach((id) => {
    if (m.getLayer(id)) m.removeLayer(id);
  });
  if (m.getSource('districts')) m.removeSource('districts');
  if (m.getSource('district-label-pts')) m.removeSource('district-label-pts');
}

export async function loadDistricts(name) {
  const entry = app.index.find((e) => e.name === name);
  if (!entry) return null;
  setStatus('Loading ' + name + ' districts…');
  try {
    const geo = await getJSON(DATA + '/districts/' + entry.file);
    app.districtGeo = geo;
    app.districtState = name;
    clearDistrictLayerOnly();
    addDistrictLayers();
    setStatus('');
    return geo;
  } catch (err) {
    console.error(err);
    setStatus('Could not load ' + name + ' districts: ' + err.message, true);
    return null;
  }
}

function clearDistrictLayerOnly() {
  const m = app.map;
  ['districts-label', 'districts-line', 'districts-fill'].forEach((id) => {
    if (m.getLayer(id)) m.removeLayer(id);
  });
  if (m.getSource('districts')) m.removeSource('districts');
  if (m.getSource('district-label-pts')) m.removeSource('district-label-pts');
}

export function idOfState(name) {
  if (!app.statesGeo) return null;
  const i = app.statesGeo.features.findIndex((f) => f.properties.st_nm === name);
  return i < 0 ? null : i;
}

export async function selectState(name, opts = {}) {
  const m = app.map;
  const id = idOfState(name);
  if (id === null) return null;
  if (app.selectedId !== null && app.selectedId !== id) {
    m.setFeatureState({ source: 'states', id: app.selectedId }, { selected: false });
  }
  app.selectedId = id;
  m.setFeatureState({ source: 'states', id }, { selected: true });

  const geo = await loadDistricts(name);
  if (geo && opts.fit !== false) {
    m.fitBounds(bboxOf(geo), { padding: fitPadding(), duration: 850, maxZoom: 9.4 });
  }
  return geo;
}

export function clearSelection() {
  const m = app.map;
  if (app.selectedId !== null) {
    m.setFeatureState({ source: 'states', id: app.selectedId }, { selected: false });
    app.selectedId = null;
  }
  clearDistricts();
  m.fitBounds(INDIA_BOUNDS, { padding: fitPadding(24), duration: 800 });
}

export function fitPadding(extra = 0) {
  const w = window.innerWidth;
  if (w > 900) return { top: 96 + extra, bottom: 86 + extra, left: 296 + extra, right: 396 + extra };
  if (w > 700) return { top: 88 + extra, bottom: 80 + extra, left: 260 + extra, right: 40 + extra };
  return { top: 74 + extra, bottom: 220 + extra, left: 16 + extra, right: 16 + extra };
}

export function focusDistrict(name) {
  if (!app.districtGeo) return;
  const f = app.districtGeo.features.find((x) => x.properties.district === name);
  if (!f) return;
  app.map.fitBounds(bboxOf(f), { padding: fitPadding(30), duration: 700, maxZoom: 10.5 });
}

/* -------------------------------------------------------------- visibility */
export function applyVisibility() {
  const m = app.map;
  if (!m) return;
  const set = (id, on) => {
    if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
  };
  set('states-fill', app.layers.states);
  set('states-line', app.layers.states);
  set('states-label', app.layers['state-labels']);
  set('districts-fill', app.layers.districts);
  set('districts-line', app.layers.districts);
  set('districts-label', app.layers.districts);
  set('rivers-line', app.layers.rivers);
  set('rivers-hit', app.layers.rivers);
  set('rivers-label', app.layers.rivers);
  set('rivers-label-pt', app.layers.rivers);
  set('capitals-dot', app.layers.capitals);
  set('capitals-label', app.layers.capitals);
  set('grid-tropic', app.layers.tropic);
  set('grid-ist', app.layers.ist);
  set('grid-graticule', app.layers.graticule);
}

export function setVisibility(key, on) {
  app.layers[key] = on;
  applyVisibility();
}

/* ------------------------------------------------------------------ shade */
export function setShade(kind) {
  setNumeric(kind);
}

/* paint one numeric indicator from data/meta/indicators.json */
export function setNumeric(key, map) {
  app.shadeKind = key && key !== 'none' ? 'numeric' : 'none';
  app.shade = app.shadeKind === 'numeric' ? key : 'none';
  app.categoryKey = null;
  app.categoryClasses = null;
  if (map !== undefined) app.activeMap = map;
  if (!app.shadeKind) app.activeMap = null;
  recomputeProps();
  applyPaints();
  renderLegend();
}

/* paint one categorical series: classes is [{label, color}] */
export function setCategory(key, classes, map) {
  app.shadeKind = key ? 'category' : 'none';
  app.categoryKey = key || null;
  app.categoryClasses = key ? classes || [] : null;
  app.shade = 'none';
  if (map !== undefined) app.activeMap = map;
  if (!app.shadeKind) app.activeMap = null;
  recomputeProps();
  applyPaints();
  renderLegend();
}

/* write __v / __c back onto the boundary features and push them to the source */
function recomputeProps() {
  if (!app.statesGeo) return;
  app.statesGeo.features.forEach((f) => {
    const rec = app.indicators[f.properties.st_code] || {};
    f.properties.__v =
      app.shadeKind === 'numeric' && typeof rec[app.shade] === 'number' ? rec[app.shade] : null;
    const cat = app.categories[f.properties.st_code] || {};
    f.properties.__c =
      app.shadeKind === 'category' && typeof cat[app.categoryKey] === 'string'
        ? cat[app.categoryKey]
        : null;
  });
  const src = app.map && app.map.getSource('states');
  if (src) src.setData(app.statesGeo);
}

export function applyPaints() {
  const m = app.map;
  if (!m) return;
  if (m.getLayer('states-fill')) m.setPaintProperty('states-fill', 'fill-color', fillPaint()['fill-color']);
  if (m.getLayer('states-fill')) m.setPaintProperty('states-fill', 'fill-opacity', fillPaint()['fill-opacity']);
  if (m.getLayer('states-line')) m.setPaintProperty('states-line', 'line-color', linePaint()['line-color']);
  if (m.getLayer('states-label')) {
    m.setPaintProperty('states-label', 'text-color', labelPaint()['text-color']);
    m.setPaintProperty('states-label', 'text-halo-color', labelPaint()['text-halo-color']);
    m.setLayoutProperty('states-label', 'text-size', labelLayout()['text-size']);
  }
  const P = pal();
  if (m.getLayer('districts-line')) m.setPaintProperty('districts-line', 'line-color', P.districtLine);
  if (m.getLayer('districts-fill')) m.setPaintProperty('districts-fill', 'fill-color', P.districtFill);
  if (m.getLayer('districts-label')) m.setPaintProperty('districts-label', 'text-color', P.districtLabel);
  if (m.getLayer('rivers-line')) m.setPaintProperty('rivers-line', 'line-color', P.river);
  ['rivers-label', 'rivers-label-pt'].forEach((id) => {
    if (m.getLayer(id)) m.setPaintProperty(id, 'text-color', P.riverLabel);
  });
  if (m.getLayer('capitals-dot')) m.setPaintProperty('capitals-dot', 'circle-color', P.selected);
  if (m.getLayer('capitals-label')) m.setPaintProperty('capitals-label', 'text-color', P.label);
}

/* ----------------------------------------------------------------- legend */
export function renderLegend() {
  const el = document.getElementById('legend');
  if (!el) return;
  const P = pal();
  const map = app.activeMap;

  if (app.shadeKind === 'category') {
    const classes = app.categoryClasses || [];
    if (!classes.length) {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    el.hidden = false;
    el.innerHTML =
      '<strong>' + (map ? map.title : 'Categories') + '</strong>' +
      '<div class="legend-classes">' +
      classes
        .map(
          (c) =>
            '<span class="legend-class"><i style="background:' + c.color + '"></i>' +
            c.label +
            '</span>'
        )
        .join('') +
      '</div>' +
      sourceLine(map);
    return;
  }

  const r = shadeRange();
  if (!r) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  const label = map ? map.title : r.key === 'districts' ? 'Districts per state / UT' : 'Mapped area (km²)';
  const unit = map && map.unit ? ' (' + map.unit + ')' : '';
  const digits = r.max - r.min < 12 ? 2 : 0;
  const fmtv = (v) =>
    digits
      ? Number(v).toFixed(2)
      : Math.round(v).toLocaleString('en-IN');
  el.hidden = false;
  el.innerHTML =
    '<strong>' + label + unit + '</strong>' +
    '<div class="ramp" style="background:linear-gradient(90deg,' + P.ramp.join(',') + ')"></div>' +
    '<div class="ticks"><span>' +
    fmtv(r.min) +
    '</span><span>' +
    fmtv((r.min + r.max) / 2) +
    '</span><span>' +
    fmtv(r.max) +
    '</span></div>' +
    sourceLine(map);
}

/* the small grey line under a legend: where the numbers come from */
function sourceLine(map) {
  if (!map) return '';
  const bits = [];
  if (map.year) bits.push(String(map.year));
  if (map.source) bits.push(map.source);
  if (map.coverage) bits.push(map.coverage);
  return bits.length ? '<p class="legend-source">' + bits.join(' · ') + '</p>' : '';
}

/* --------------------------------------------------------------- capitals */
export async function ensureCapitals() {
  const m = app.map;
  if (!app.capitals) {
    const raw = await getJSON(DATA + '/meta/capitals.json');
    const feats = [];
    Object.entries(raw).forEach(([code, list]) => {
      if (code === '_meta') return;
      list.forEach((c) => {
        feats.push({
          type: 'Feature',
          properties: { name: c.name, state: c.state, st_code: code },
          geometry: { type: 'Point', coordinates: [c.lon, c.lat] },
        });
      });
    });
    app.capitals = { type: 'FeatureCollection', features: feats };
  }
  if (!m.getSource('capitals')) {
    m.addSource('capitals', { type: 'geojson', data: app.capitals });
  }
  const P = pal();
  if (!m.getLayer('capitals-dot')) {
    m.addLayer({
      id: 'capitals-dot',
      type: 'circle',
      source: 'capitals',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 2.6, 6, 4.2, 9, 6],
        'circle-color': P.selected,
        'circle-stroke-color': P.halo,
        'circle-stroke-width': 1.4,
      },
    });
  }
  if (!m.getLayer('capitals-label')) {
    m.addLayer({
      id: 'capitals-label',
      type: 'symbol',
      source: 'capitals',
      minzoom: 4.2,
      layout: {
        'text-field': ['get', 'name'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 4.2, 10 * app.labelScale, 8, 12 * app.labelScale],
        'text-font': LABEL_FONT,
        'text-offset': [0, 0.8],
        'text-anchor': 'top',
        'text-max-width': 7,
      },
      paint: { 'text-color': P.label, 'text-halo-color': P.halo, 'text-halo-width': 1.4 },
    });
  }
  applyVisibility();
}

/* ------------------------------------------------------------------- grid */
function lineFeature(coords, kind, name) {
  return {
    type: 'Feature',
    properties: { kind, name },
    geometry: { type: 'LineString', coordinates: coords },
  };
}

function buildGrid() {
  const feats = [
    lineFeature([[65, 23.4375], [100, 23.4375]], 'tropic', 'Tropic of Cancer 23.5°N'),
    lineFeature([[82.5, 5], [82.5, 38]], 'ist', 'IST meridian 82.5°E'),
  ];
  for (let lon = 60; lon <= 100; lon += 5) {
    feats.push(lineFeature([[lon, 5], [lon, 38]], 'graticule', lon + '°E'));
  }
  for (let lat = 5; lat <= 40; lat += 5) {
    feats.push(lineFeature([[60, lat], [100, lat]], 'graticule', lat + '°N'));
  }
  return { type: 'FeatureCollection', features: feats };
}

export function ensureGrid() {
  const m = app.map;
  if (!app.gridGeo) app.gridGeo = buildGrid();
  if (!m.getSource('grid')) m.addSource('grid', { type: 'geojson', data: app.gridGeo });
  const P = pal();
  const defs = [
    ['grid-tropic', 'tropic', P.special, [2, 1.4], 1.8],
    ['grid-ist', 'ist', P.special, [0.6, 1.6], 1.6],
    ['grid-graticule', 'graticule', P.grid, [0.4, 2], 0.8],
  ];
  defs.forEach(([id, kind, color, dash, width]) => {
    if (!m.getLayer(id)) {
      m.addLayer({
        id,
        type: 'line',
        source: 'grid',
        filter: ['==', ['get', 'kind'], kind],
        paint: {
          'line-color': color,
          'line-width': width,
          'line-dasharray': dash,
          'line-opacity': 0.85,
        },
      });
    }
  });
  applyVisibility();
}

/* ----------------------------------------------------------------- rivers */
/* Natural Earth 1:10m centrelines, clipped to the India outline by
   scripts/build-rivers.py. rank 2 = major river, 9 = minor. */
export async function ensureRivers() {
  const m = app.map;
  if (!app.rivers) app.rivers = await getJSON(DATA + '/themes/rivers.geojson');
  if (!m.getSource('rivers')) {
    m.addSource('rivers', { type: 'geojson', data: app.rivers });
  }
  const P = pal();
  const before = m.getLayer('states-label') ? 'states-label' : undefined;
  const width = (a, b, c) => [
    'interpolate', ['linear'], ['zoom'],
    3, ['case', ['<=', ['get', 'rank'], 3], a, ['<=', ['get', 'rank'], 6], b, c],
    7, ['case', ['<=', ['get', 'rank'], 3], a * 2, ['<=', ['get', 'rank'], 6], b * 2, c * 1.6],
    10, ['case', ['<=', ['get', 'rank'], 3], a * 3, ['<=', ['get', 'rank'], 6], b * 2.8, c * 2.2],
  ];
  if (!m.getLayer('rivers-hit')) {
    m.addLayer({
      id: 'rivers-hit',
      type: 'line',
      source: 'rivers',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#000000', 'line-width': 14, 'line-opacity': 0 },
    }, before);
  }
  if (!m.getLayer('rivers-line')) {
    m.addLayer({
      id: 'rivers-line',
      type: 'line',
      source: 'rivers',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.river,
        'line-width': width(1.5, 1.0, 0.6),
        'line-opacity': 0.9,
      },
    }, before);
  }
  /* Two label layers: at country zoom the rivers are so compressed that a label
     cannot follow their bends, so names sit flat at the midpoint of the line;
     from z6.3 the text follows the river itself. */
  if (!m.getLayer('rivers-label-pt')) {
    m.addLayer({
      id: 'rivers-label-pt',
      type: 'symbol',
      source: 'rivers',
      minzoom: 4.2,
      maxzoom: 6.4,
      filter: ['all', ['has', 'name'], ['<=', ['get', 'rank'], 4]],
      layout: {
        'text-field': ['get', 'name'],
        'symbol-placement': 'point',
        'text-size': ['interpolate', ['linear'], ['zoom'], 4.2, 9.5 * app.labelScale, 6.4, 11.5 * app.labelScale],
        'text-font': LABEL_FONT,
        'text-letter-spacing': 0.04,
        'text-padding': 6,
      },
      paint: { 'text-color': P.riverLabel, 'text-halo-color': P.halo, 'text-halo-width': 1.5 },
    }, before);
  }
  if (!m.getLayer('rivers-label')) {
    m.addLayer({
      id: 'rivers-label',
      type: 'symbol',
      source: 'rivers',
      minzoom: 6.4,
      filter: ['all', ['has', 'name'], ['<=', ['get', 'rank'], 7]],
      layout: {
        'text-field': ['get', 'name'],
        'symbol-placement': 'line',
        'text-size': ['interpolate', ['linear'], ['zoom'], 6.4, 10 * app.labelScale, 9, 13 * app.labelScale],
        'text-font': LABEL_FONT,
        'symbol-spacing': 300,
        'text-letter-spacing': 0.05,
        'text-max-angle': 70,
      },
      paint: { 'text-color': P.riverLabel, 'text-halo-color': P.halo, 'text-halo-width': 1.5 },
    }, before);
  }
  if (!m.__riverEvents) {
    m.on('mousemove', 'rivers-hit', (e) => {
      const r = e.features && e.features[0];
      if (!r) return;
      m.getCanvas().style.cursor = 'pointer';
      if (!hoverPopup) {
        hoverPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });
      }
      const p = r.properties;
      hoverPopup
        .setLngLat(e.lngLat)
        .setHTML(
          '<strong>' + (p.name || 'Unnamed river') + '</strong><br>' +
          '<span style="opacity:.7">' + (p.length_km ? p.length_km.toLocaleString('en-IN') + ' km inside India' : 'Natural Earth 1:10m') + '</span>'
        )
        .addTo(m);
    });
    m.on('mouseleave', 'rivers-hit', () => {
      m.getCanvas().style.cursor = '';
      if (hoverPopup) hoverPopup.remove();
    });
    m.__riverEvents = true;
  }
  applyVisibility();
}

/* --------------------------------------------------- restore after setStyle */
export function rebuild() {
  const m = app.map;
  if (!m) return;
  if (app.statesGeo) addStateLayers();
  if (app.districtGeo && app.districtState) {
    addDistrictLayers();
  }
  if (app.capitals) {
    ensureCapitals().catch(() => {});
  }
  if (app.rivers) {
    ensureRivers().catch(() => {});
  }
  if (app.gridGeo) ensureGrid();
  if (app.selectedId !== null) {
    m.setFeatureState({ source: 'states', id: app.selectedId }, { selected: true });
  }
  applyVisibility();
  applyPaints();
  renderLegend();
}
