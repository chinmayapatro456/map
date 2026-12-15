/* layers.js — sources, layers, visibility, data shading, grid overlays.
   Every layer here is added to the map by name and re-added after a basemap
   style change, because setStyle drops all custom sources. */

import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';
import { DATA, PALETTE, LABEL_FONT, INDIA_BOUNDS } from './config.js';
import { MINERAL_GROUPS, CRITICAL_GROUPS, COAL_GROUPS } from './commodity-groups.js';
import { app, getJSON, bboxOf, setStatus } from './state.js';
import * as legend from './legend.js';
import { showDistrictHover } from './study-panel.js';
import * as featureCard from './feature-card.js';

const pal = () => PALETTE[app.theme] || PALETTE.light;
let eventsBound = false;
let hoverPopup = null;

/* ------------------------------------------------------------------ paint */
/* Choropleth stops come from quantiles, not from min/max: a series like
   population density is so skewed that a linear ramp leaves four fifths of the
   country in the same pale first step. The legend prints the four quantiles it
   actually used, so the reader still sees real numbers. */
function quantileStops(vals) {
  const sorted = [...vals].sort((a, b) => a - b);
  const at = (t) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(t * (sorted.length - 1))))];
  const ticks = [at(0), at(1 / 3), at(2 / 3), at(1)];
  const span = ticks[3] - ticks[0] || 1;
  const stops = [];
  ticks.forEach((v, i) => {
    let x = v;
    /* interpolate needs strictly increasing inputs, and small series repeat values */
    if (i && x <= stops[i - 1]) x = stops[i - 1] + span * 0.001;
    stops.push(x);
  });
  return { ticks, stops };
}

function shadeRange() {
  const key = app.shade;
  if (key === 'none') return null;
  const vals = app.index
    .map((e) => app.indicators[e.st_code] && app.indicators[e.st_code][key])
    .filter((v) => typeof v === 'number');
  if (!vals.length) return null;
  const { ticks, stops } = quantileStops(vals);
  return { min: ticks[0], max: ticks[ticks.length - 1], ticks, stops, key, count: vals.length };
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
  const ramp = shadeRamp();
  /* the ramp is a perceptual scale of any length (viridis and the ColorBrewer
     sequential are seven classes); each quantile stop takes the colour at the
     same relative position, so the legend strip and the map agree */
  const expr = ['interpolate', ['linear'], ['get', '__v']];
  r.stops.forEach((stop, i) => {
    const t = r.stops.length === 1 ? 1 : i / (r.stops.length - 1);
    expr.push(stop, ramp[Math.round(t * (ramp.length - 1))]);
  });
  return [
    'case',
    ['==', ['coalesce', ['get', '__v'], null], null], P.nodata,
    expr,
  ];
}

/* "Districts per state" and "Mapped area" are different questions, so they get
   different scales: viridis for a count, YlGnBu for an area. Both are
   colour-blind safe and both run light to dark in one direction only. */
function shadeRamp() {
  const P = pal();
  return app.shade === 'area_km2' && P.rampArea ? P.rampArea : P.ramp;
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
  const shaded = app.shadeKind !== 'none';
  return {
    'line-color': P.line,
    /* a shaded choropleth gets a slightly heavier class boundary: on the
       Atlas theme the lowest tan class would otherwise melt into the basemap,
       and a heavier stroke also carries the classes for a reader who cannot
       separate the hues */
    'line-width': shaded
      ? ['interpolate', ['linear'], ['zoom'], 3, 1.1, 7, 2.1, 10, 2.8]
      : ['interpolate', ['linear'], ['zoom'], 3, 0.7, 7, 1.7, 10, 2.4],
    'line-opacity': shaded ? 0.92 : 0.8,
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

/* A district part smaller than this is a few pixels wide at the zoom its state
   is framed at — Lakshadweep's islands, the islets off Gujarat and Odisha — and
   a fill that small is not a mark a reader can see. Each one gets a dot at its
   own centre, drawn from the shipped geometry, so the archipelago reads as a
   chain of islands instead of an empty sea. */
const DOT_SPAN = 0.06; /* degrees: about 6.5 km */

function districtDotPoints() {
  const geo = app.districtGeo || { features: [] };
  const features = [];
  geo.features.forEach((f) => {
    if (!f.geometry) return;
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    polys.forEach((poly) => {
      const box = bboxOf({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: poly } });
      if (Math.max(box[1][0] - box[0][0], box[1][1] - box[0][1]) > DOT_SPAN) return;
      features.push({
        type: 'Feature',
        properties: { district: f.properties.district, dt_code: f.properties.dt_code },
        geometry: { type: 'Point', coordinates: labelPoint({ type: 'Polygon', coordinates: poly }) },
      });
    });
  });
  return { type: 'FeatureCollection', features };
}

function labelLayout() {
  const s = app.labelScale;
  return {
    'text-field': ['get', 'st_nm'],
    'text-size': ['interpolate', ['linear'], ['zoom'], 2.4, 8 * s, 3.5, 10.5 * s, 7, 14 * s, 10, 16 * s],
    'text-font': LABEL_FONT,
    'text-max-width': 8,
    'text-padding': 3,
    /* decluttering: MapLibre drops the lower-priority label instead of
       stacking two names on one another. Capitals beat states, states beat
       rivers, rivers beat parks (the sort key is written per layer). */
    'text-allow-overlap': false,
    'text-ignore-placement': false,
    'symbol-sort-key': ['coalesce', ['get', '__rank'], 5],
  };
}

function labelPaint() {
  const P = pal();
  const s = app.labelScale;
  /* A / A+ / A++ scales the halo and the weight as well as the size: at A++
     the old labels merged into one another on the Atlas theme. */
  return {
    'text-color': P.label,
    'text-halo-color': P.halo,
    'text-halo-width': 1.5 * s,
  };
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
      /* a state name is the first label a reader needs, but not at world
         zoom: from 3.4 the country fills the frame */
      minzoom: 3.4,
      layout: { ...labelLayout(), 'symbol-sort-key': 1 },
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
    /* a named overlay drawn on top of the state is the thing that was clicked:
       its card opens, and the state dossier does not also take the click */
    const ids = Object.keys(CARDS).filter((id) => m.getLayer(id));
    if (ids.length) {
      try {
        if (m.queryRenderedFeatures(e.point, { layers: ids }).length) return;
      } catch (err) {
        /* the query needs a loaded style; fall through to the state click */
      }
    }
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
  if (!m.getSource('district-dot-pts')) {
    m.addSource('district-dot-pts', { type: 'geojson', data: districtDotPoints() });
  }
  if (!m.getLayer('district-dots')) {
    m.addLayer({
      id: 'district-dots',
      type: 'circle',
      source: 'district-dot-pts',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 1.8, 9, 3.4],
        'circle-color': P.districtLine,
        'circle-opacity': 0.95,
        'circle-stroke-color': P.halo,
        'circle-stroke-width': 0.8,
      },
    });
  }
  if (!m.getLayer('districts-label')) {
    m.addLayer({
      id: 'districts-label',
      type: 'symbol',
      source: 'district-label-pts',
      minzoom: 6.5,
      layout: {
        'text-field': ['get', 'district'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 6, 10 * app.labelScale, 9, 13 * app.labelScale],
        'text-font': LABEL_FONT,
        'text-max-width': 7,
        /* districts are the densest label class: let MapLibre drop a name
           rather than overlap two */
        'text-allow-overlap': false,
        'text-padding': 3,
        'symbol-sort-key': 3,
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
      /* a fixed card at the bottom right rather than a popup under the pointer:
         the pointer is busy reading the boundary, and a popup covers the
         neighbouring districts the reader is comparing */
      showDistrictHover(p);
    });
    m.on('mouseleave', 'districts-fill', () => {
      m.getCanvas().style.cursor = '';
      showDistrictHover(null);
    });
    m.on('click', 'districts-fill', (e) => {
      const d = e.features && e.features[0];
      if (!d) return;
      const ids = Object.keys(CARDS).filter((id) => m.getLayer(id));
      if (ids.length) {
        try {
          if (m.queryRenderedFeatures(e.point, { layers: ids }).length) return;
        } catch (err) {
          /* fall through */
        }
      }
      if (app.hooks.clickDistrict) app.hooks.clickDistrict(d.properties);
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
  ['districts-label', 'districts-line', 'districts-fill', 'district-dots'].forEach((id) => {
    if (m.getLayer(id)) m.removeLayer(id);
  });
  if (m.getSource('districts')) m.removeSource('districts');
  if (m.getSource('district-label-pts')) m.removeSource('district-label-pts');
  if (m.getSource('district-dot-pts')) m.removeSource('district-dot-pts');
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
  ['districts-label', 'districts-line', 'districts-fill', 'district-dots'].forEach((id) => {
    if (m.getLayer(id)) m.removeLayer(id);
  });
  if (m.getSource('districts')) m.removeSource('districts');
  if (m.getSource('district-label-pts')) m.removeSource('district-label-pts');
  if (m.getSource('district-dot-pts')) m.removeSource('district-dot-pts');
}

export function idOfState(name) {
  if (!app.statesGeo) return null;
  const i = app.statesGeo.features.findIndex((f) => f.properties.st_nm === name);
  return i < 0 ? null : i;
}

/* One box per district, so a state made of pieces can be measured district by
   district. Used only by fitBoxOf below. */
function districtBoxes(geo) {
  const out = [];
  (geo.features || []).forEach((f) => {
    if (!f.geometry) return;
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, area = 0;
    polys.forEach((poly) => {
      const ring = poly[0] || [];
      let twice = 0;
      for (let i = 0; i < ring.length; i++) {
        const [x, y] = ring[i];
        const [nx, ny] = ring[(i + 1) % ring.length];
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
        twice += x * ny - nx * y;
      }
      area += Math.abs(twice / 2);
    });
    if (x0 === Infinity) return;
    out.push({ box: [x0, y0, x1, y1], area, span: Math.max(x1 - x0, y1 - y0) });
  });
  return out;
}

/* A state whose districts are flung far apart — Puducherry's four pieces, the
   three pieces of Dadra and Nagar Haveli and Daman and Diu — fits its whole
   bounding box into a frame hundreds of kilometres wide, and every piece lands
   as a few pixels: the map reads as an empty sea even though the geometry is
   right.

   When one district dominates the state's own extent, fit the cluster around
   that district instead, and let the breadcrumb and the study panel carry the
   rest. A cluster only wins if it holds a quarter of the state's mapped area;
   otherwise the whole extent is the honest frame — Lakshadweep, where the one
   district is the whole archipelago, and its islands are drawn as dots instead.

   Ordinary states are untouched: their largest district is a large share of the
   state's extent, so the full box comes back. */
function fitBoxOf(geo) {
  const whole = bboxOf(geo);
  const boxes = districtBoxes(geo);
  if (boxes.length < 2) return whole;

  const box = [whole[0][0], whole[0][1], whole[1][0], whole[1][1]];
  const wholeSpan = Math.max(box[2] - box[0], box[3] - box[1]);
  const totalArea = boxes.reduce((sum, b) => sum + b.area, 0);
  const main = boxes.reduce((a, b) => (b.area > a.area ? b : a));
  if (!main.span || main.span / wholeSpan >= 0.15) return whole;

  let cluster = main.box.slice();
  let clusterArea = main.area;
  const margin = main.span;
  for (let pass = 0; pass < 4; pass++) {
    let grew = false;
    boxes.forEach((b) => {
      const cx = (b.box[0] + b.box[2]) / 2;
      const cy = (b.box[1] + b.box[3]) / 2;
      const inside = cx >= cluster[0] - margin && cx <= cluster[2] + margin
        && cy >= cluster[1] - margin && cy <= cluster[3] + margin;
      if (!inside) return;
      const next = [
        Math.min(cluster[0], b.box[0]), Math.min(cluster[1], b.box[1]),
        Math.max(cluster[2], b.box[2]), Math.max(cluster[3], b.box[3]),
      ];
      if (next.some((v, i) => v !== cluster[i])) {
        cluster = next;
        clusterArea += b.area;
        grew = true;
      }
    });
    if (!grew) break;
  }
  if (totalArea > 0 && clusterArea / totalArea < 0.25) return whole;
  return [[cluster[0], cluster[1]], [cluster[2], cluster[3]]];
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
    m.fitBounds(fitBoxOf(geo), { padding: fitPadding(), duration: 850, maxZoom: 9.4 });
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
  /* the India layers belong to the four India modes; World must never inherit
     them, but Maps+, Economy and History all paint on top of them */
  const india = app.mode !== 'world';
  const set = (id, on) => {
    if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', on && india ? 'visible' : 'none');
  };
  set('states-fill', app.layers.states);
  set('states-line', app.layers.states);
  set('states-label', app.layers['state-labels']);
  set('districts-fill', app.layers.districts);
  set('districts-line', app.layers.districts);
  set('districts-label', app.layers.districts);
  set('district-dots', app.layers.districts);
  set('rivers-line', app.layers.rivers);
  set('rivers-hit', app.layers.rivers);
  set('rivers-label', app.layers.rivers);
  set('rivers-label-pt', app.layers.rivers);
  set('lakes-fill', app.layers.lakes);
  set('lakes-line', app.layers.lakes);
  set('lakes-label', app.layers.lakes);
  set('capitals-dot', app.layers.capitals);
  set('capitals-label', app.layers.capitals);
  set('grid-tropic', app.layers.tropic);
  set('grid-ist', app.layers.ist);
  set('grid-graticule', app.layers.graticule);
  /* the four road classes share one source and one pair of layers: four
     checkboxes, one filter, no second download — the same shape as parks */
  const roadsOn = Boolean(app.layers.highways || app.layers['highways-sh']
    || app.layers['highways-expressway'] || app.layers['highways-other']);
  set('highways-line', roadsOn);
  set('highways-hit', roadsOn);
  set('ranges-fill', app.layers.ranges);
  set('ranges-line', app.layers.ranges);
  set('ranges-label', app.layers.ranges);
  set('glaciers-fill', app.layers.glaciers);
  set('glaciers-line', app.layers.glaciers);
  /* national parks and wildlife sanctuaries share one source and one pair of
     layers: two checkboxes, two filters, no second download */
  const parksOn = Boolean(app.layers.parks || app.layers['national-parks'] || app.layers.sanctuaries);
  set('parks-fill', parksOn);
  set('parks-line', parksOn);
  set('ramsar-fill', app.layers.ramsar);
  set('ramsar-line', app.layers.ramsar);
  set('cities-dot', app.layers.cities);
  set('cities-label', app.layers.cities);
  set('peaks-dot', app.layers.peaks);
  set('peaks-label', app.layers.peaks);
  set('physio-fill', app.layers.physiography);
  set('physio-line', app.layers.physiography);
  set('physio-label', app.layers.physiography);
  set('soils-fill', app.layers.soils);
  set('soils-line', app.layers.soils);
  set('soils-label', app.layers.soils);
  set('climate-fill', app.layers['climate-zones']);
  set('climate-line', app.layers['climate-zones']);
  set('climate-label', app.layers['climate-zones']);
  set('power-plants-dot', app.layers['power-plants']);
  set('power-plants-label', app.layers['power-plants']);
  set('maritime-fill', app.layers.maritime);
  set('maritime-line', app.layers.maritime);
  set('maritime-label', app.layers.maritime);
  set('intl-border-line', app.layers['intl-borders']);
  set('coast-line', app.layers.coastline);
  set('rail-line', app.layers.railways);
  set('airport-dot', app.layers.airports);
  set('airport-label', app.layers.airports);
  set('urban-fill', app.layers['urban-areas']);
  set('urban-line', app.layers['urban-areas']);
  set('coalfield-fill', app.layers.coalfields);
  set('coalfield-line', app.layers.coalfields);
  set('coalblock-line', app.layers['coal-blocks'] || anyFamily(COAL_GROUPS));
  set('mineral-dot', app.layers['mineral-deposits'] || anyFamily(MINERAL_GROUPS));
  set('mineral-label', app.layers['mineral-deposits'] || anyFamily(MINERAL_GROUPS));
  set('hydrocarbon-fill', app.layers['hydrocarbon-blocks']);
  set('hydrocarbon-line', app.layers['hydrocarbon-blocks']);
  set('critical-dot', app.layers['critical-minerals'] || anyFamily(CRITICAL_GROUPS));
  parksFilter();
  commodityFilters();
  /* World mode's physical layers are the inverse of these: they show only in World */
  if (app.hooks.worldPhysicalVisibility) app.hooks.worldPhysicalVisibility();
}

/* the category split: 'parks' is the whole source, the two newer keys are halves
   of it. Nothing is fetched twice. */
/* The four road classes in data/themes/highways.geojson, by its `type`
   property. A reader who wants only the national grid should not have to look
   at 62 state highways to find it. */
const ROAD_TYPES = {
  highways: 'National Highway',
  'highways-sh': 'State Highway',
  'highways-expressway': 'State Expressway',
  'highways-other': 'Other Major Road',
};

function highwaysFilter() {
  const m = app.map;
  if (!m || !m.getLayer('highways-line')) return;
  const on = Object.keys(ROAD_TYPES).filter((k) => app.layers[k]).map((k) => ROAD_TYPES[k]);
  if (!on.length) return;
  const filter = on.length === Object.keys(ROAD_TYPES).length
    ? null
    : ['in', ['get', 'type'], ['literal', on]];
  ['highways-line', 'highways-hit'].forEach((id) => {
    if (!m.getLayer(id)) return;
    try {
      m.setFilter(id, filter);
    } catch (err) {
      console.warn('highways filter', err);
    }
  });
}

/* ------------------------------------------- one row per commodity family */
/* The reference site splits its Minerals drawer into named families; this does
   the same with the `commodity` string the source already carries. The parent
   row means "everything", a family row means "only this", so ticking a family
   while the parent is on still shows everything — the parent is the wider
   claim. Nothing is fetched twice: one source, one layer, one filter. */
const FAMILIES = [
  { parent: 'mineral-deposits', groups: MINERAL_GROUPS, layers: ['mineral-dot', 'mineral-label'] },
  { parent: 'critical-minerals', groups: CRITICAL_GROUPS, layers: ['critical-dot'] },
  { parent: 'coal-blocks', groups: COAL_GROUPS, layers: ['coalblock-line'], prop: 'category' },
];

function anyFamily(groups) {
  return groups.some((g) => app.layers[g.key]);
}

function commodityFilters() {
  const m = app.map;
  if (!m) return;
  FAMILIES.forEach((f) => {
    const chosen = f.groups.filter((g) => app.layers[g.key]);
    let filter = null;
    if (!app.layers[f.parent] && chosen.length) {
      const values = [...new Set(chosen.flatMap((g) => g.match))];
      filter = ['in', ['get', f.prop || 'commodity'], ['literal', values]];
    }
    f.layers.forEach((id) => {
      if (!m.getLayer(id)) return;
      try {
        m.setFilter(id, filter);
      } catch (err) {
        console.warn('commodity filter', id, err);
      }
    });
  });
}

function parksFilter() {
  const m = app.map;
  if (!m || !m.getLayer('parks-fill')) return;
  const np = Boolean(app.layers['national-parks']);
  const wc = Boolean(app.layers.sanctuaries);
  let filter = null;
  if (np && !wc) filter = ['==', ['get', 'category'], 'National Park'];
  else if (wc && !np) filter = ['!=', ['get', 'category'], 'National Park'];
  ['parks-fill', 'parks-line'].forEach((id) => {
    if (!m.getLayer(id)) return;
    try {
      m.setFilter(id, filter);
    } catch (err) {
      console.warn('parks filter', err);
    }
  });
  highwaysFilter();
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
  announceActiveMap();
}

/* the header breadcrumb names the map that is actually painted, so it has to
   hear about every change of shade — one event, no import back into app.js */
function announceActiveMap() {
  document.dispatchEvent(new CustomEvent('bm:activemap'));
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
  announceActiveMap();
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
  if (m.getLayer('states-line')) {
    m.setPaintProperty('states-line', 'line-color', linePaint()['line-color']);
    m.setPaintProperty('states-line', 'line-width', linePaint()['line-width']);
    m.setPaintProperty('states-line', 'line-opacity', linePaint()['line-opacity']);
  }
  if (m.getLayer('states-label')) {
    m.setPaintProperty('states-label', 'text-color', labelPaint()['text-color']);
    m.setPaintProperty('states-label', 'text-halo-color', labelPaint()['text-halo-color']);
    m.setPaintProperty('states-label', 'text-halo-width', labelPaint()['text-halo-width']);
    m.setLayoutProperty('states-label', 'text-size', labelLayout()['text-size']);
  }
  const P = pal();
  if (m.getLayer('districts-line')) m.setPaintProperty('districts-line', 'line-color', P.districtLine);
  if (m.getLayer('districts-fill')) m.setPaintProperty('districts-fill', 'fill-color', P.districtFill);
  if (m.getLayer('districts-label')) m.setPaintProperty('districts-label', 'text-color', P.districtLabel);
  if (m.getLayer('district-dots')) {
    m.setPaintProperty('district-dots', 'circle-color', P.districtLine);
    m.setPaintProperty('district-dots', 'circle-stroke-color', P.halo);
  }
  if (m.getLayer('rivers-line')) m.setPaintProperty('rivers-line', 'line-color', P.river);
  ['rivers-label', 'rivers-label-pt'].forEach((id) => {
    if (m.getLayer(id)) m.setPaintProperty(id, 'text-color', P.riverLabel);
  });
  if (m.getLayer('capitals-dot')) m.setPaintProperty('capitals-dot', 'circle-color', P.selected);
  if (m.getLayer('capitals-label')) m.setPaintProperty('capitals-label', 'text-color', P.label);
  if (m.getLayer('highways-line')) m.setPaintProperty('highways-line', 'line-color', P.highway);
  if (m.getLayer('ranges-fill')) m.setPaintProperty('ranges-fill', 'fill-color', P.rangeFill);
  if (m.getLayer('ranges-line')) m.setPaintProperty('ranges-line', 'line-color', P.range);
  if (m.getLayer('ranges-label')) m.setPaintProperty('ranges-label', 'text-color', P.range);
  if (m.getLayer('glaciers-fill')) m.setPaintProperty('glaciers-fill', 'fill-color', P.glacier);
  if (m.getLayer('glaciers-line')) m.setPaintProperty('glaciers-line', 'line-color', P.glacier);
  if (m.getLayer('parks-fill')) {
    m.setPaintProperty('parks-fill', 'fill-color',
      ['case', ['==', ['get', 'category'], 'National Park'], P.parkFill, P.park]);
  }
  parksFilter();
  if (m.getLayer('parks-line')) m.setPaintProperty('parks-line', 'line-color', P.park);
  if (m.getLayer('ramsar-fill')) m.setPaintProperty('ramsar-fill', 'fill-color', P.ramsar);
  if (m.getLayer('ramsar-line')) m.setPaintProperty('ramsar-line', 'line-color', P.ramsar);
  if (m.getLayer('relief-hillshade')) {
    Object.entries(hillshadePaint()).forEach(([k, v]) => m.setPaintProperty('relief-hillshade', k, v));
  }
}

/* ----------------------------------------------------------------- legend */
/* One card for every series (see legend.js). This module describes what the
   state polygons are painted with; the card decides how it looks. */
export function renderLegend() {
  if (!app.map) return;
  const P = pal();
  const map = app.activeMap;
  const overlays = overlayGroups();

  /* Every symbol on the map gets a legend row. When overlays are on top of a
     shading, the card groups them so a reader can collapse the one they are
     not currently reading. */
  const emit = (shading) => {
    const groups = [];
    if (shading) groups.push(shading);
    overlays.forEach((g) => groups.push(g));
    if (!groups.length) {
      legend.clearLegend();
      return;
    }
    if (groups.length === 1) {
      /* one series: no disclosure triangles for a single row */
      const only = groups[0];
      legend.setLegend({ ...only, title: only.title || 'Map key' });
      return;
    }
    legend.setLegend({
      title: shading ? shading.title : 'Map key',
      unit: shading ? shading.unit : '',
      vintage: shading ? shading.vintage : '',
      groups: groups.map((g, i) => ({
        ...g,
        /* with several series on, the card's heading already names the shading */
        title: g.title || (i === 0 ? 'Shading' : 'Layer ' + (i + 1)),
      })),
    });
  };

  if (app.relief && app.shadeKind === 'none') {
    emit({
      title: 'Elevation (metres)',
      ramp: ['#2f6b3f', '#8fbf6a', '#e8dfa4', '#c9a06a', '#8a6a4a', '#ffffff'],
      ticks: ['0', '500', '2,000', '5,000+'],
      note: 'Hillshade and 3D terrain; rivers are drawn on top.',
      source: 'AWS Terrain Tiles (Terrarium encoding)',
    });
    return;
  }

  if (app.shadeKind === 'category') {
    const classes = app.categoryClasses || [];
    if (!classes.length) {
      legend.clearLegend();
      return;
    }
    emit({
      title: map ? map.title : 'Categories',
      classes,
      source: sourceText(map),
      vintage: map && map.year ? 'As of ' + map.year : '',
    });
    return;
  }

  const r = shadeRange();
  if (!r) {
    if (overlays.length) {
      /* nothing shaded, but the reader still needs the key for what is on */
      legend.setLegend({ title: 'Map key', groups: overlays });
    } else {
      legend.clearLegend();
    }
    return;
  }
  const label = map ? map.title : r.key === 'districts' ? 'Districts per state / UT' : 'Mapped area';
  const digits = r.max - r.min < 12 ? 2 : 0;
  const fmtv = (v) => (digits ? Number(v).toFixed(2) : Math.round(v).toLocaleString('en-IN'));
  emit({
    title: label,
    unit: map && map.unit ? map.unit : r.key === 'area_km2' ? 'km²' : 'count',
    ramp: shadeRamp(),
    ticks: r.ticks.map(fmtv),
    /* the classes are quantiles, not equal intervals: say so, because an
       equal-interval ramp on skewed data hides the story */
    /* the count is the units this series actually has a value for, not the 36
       the atlas draws: a census series that omits five units must say 31 */
    note:
      'Four quantile classes — each colour holds about a quarter of the ' +
      (r.count || app.index.length || 36) +
      (r.count === 1 ? ' state or UT.' : ' states and UTs.'),
    source: sourceText(map) || 'Computed from this atlas\u2019s own boundary and indicator files.',
    vintage: map && map.year ? 'As of ' + map.year : '',
  });
}

/* the key for whatever overlays are currently drawn, in the order a learner
   reads them: water, landform, life, lines, points */
function overlayGroups() {
  const P = pal();
  const on = (k) => Boolean(app.layers && app.layers[k]);
  const g = [];
  if (on('rivers')) {
    g.push({
      title: 'Rivers',
      classes: [{ color: P.river, label: 'Major river or lake centreline' }],
      source: 'Natural Earth 1:10m, clipped to the subcontinent',
    });
  }
  if (on('lakes')) {
    g.push({
      title: 'Lakes & reservoirs',
      classes: [
        { color: P.ramsar, label: 'Lake polygon (Natural Earth)' },
        { color: P.river, label: 'Named lake, point (published location)' },
      ],
      source: 'Natural Earth 1:10m; curated lake locations',
    });
  }
  if (on('ranges')) {
    g.push({
      title: 'Ranges & plateaus',
      classes: [{ color: P.range, label: 'Named range or plateau' }],
      source: 'Natural Earth 1:10m',
    });
  }
  if (on('glaciers')) {
    g.push({
      title: 'Glaciers',
      classes: [{ color: P.glacier, label: 'Glaciated area or icefield' }],
      source: 'Natural Earth 1:10m',
    });
  }
  if (on('parks')) {
    g.push({
      title: 'Parks & sanctuaries',
      classes: [{ color: P.parkFill, label: 'Protected area boundary' }],
      source: 'MoEFCC via PM GatiShakti, CC0',
      note: '615 mapped of the 683 the ministry counts.',
    });
  }
  if (on('ramsar')) {
    g.push({
      title: 'Ramsar wetlands',
      classes: [{ color: P.ramsar, label: 'Wetland of international importance' }],
      source: 'Bharatmaps',
      note: '99 mapped of 103 designated on 15 Oct 2026.',
    });
  }
  if (on('highways')) {
    g.push({
      title: 'National Highways',
      classes: [{ color: P.highway, label: 'Mapped road segment' }],
      source: 'MoRTH via PM GatiShakti, CC0',
      note: '8,105 segments — not a count of numbered NHs.',
    });
  }
  if (on('capitals')) {
    g.push({
      title: 'Capitals',
      classes: [{ color: P.special, label: 'State or UT capital' }],
      source: 'data/meta/capitals.json',
    });
  }
  if (on('cities')) {
    g.push({
      title: 'Major cities',
      classes: [{ color: P.accent, label: 'Urban agglomeration, 1 lakh and above' }],
      source: 'Natural Earth 1:10m populated places',
      note: 'The 100 largest Indian urban places in the file.',
    });
  }
  if (on('peaks')) {
    g.push({
      title: 'Peaks',
      classes: [{ color: P.range, label: 'Summit with a published elevation' }],
      source: 'Natural Earth 1:10m; Wikipedia summit table',
    });
  }
  if (on('physiography')) {
    g.push({
      title: 'Physiographic zones',
      classes: [
        { color: P.rangeFill, label: 'Plateau' },
        { color: P.parkFill, label: 'Plain or delta' },
        { color: P.special, label: 'Desert' },
      ],
      source: 'Natural Earth 1:10m geography regions',
    });
  }
  if (on('maritime')) {
    g.push({
      title: 'Seas, gulfs & straits',
      classes: [{ color: P.river, label: 'Named marine area around India' }],
      source: 'Natural Earth 1:10m marine polygons',
    });
  }
  if (on('railways')) {
    g.push({
      title: 'Rail network',
      classes: [
        { color: P.highway, label: 'Electrified line (as the source records it)' },
        { color: P.grid, label: 'Line not flagged electrified' },
      ],
      source: 'Natural Earth 1:10m railroads',
      note: 'A network of mapped segments, not a count of railway lines.',
    });
  }
  if (on('airports')) {
    g.push({
      title: 'Airports',
      classes: [{ color: P.accent, label: 'Airport with a published code' }],
      source: 'Natural Earth 1:10m airports',
    });
  }
  if (on('urban-areas')) {
    g.push({
      title: 'Urban areas',
      classes: [{ color: P.special, label: 'Built-up area polygon' }],
      source: 'Natural Earth 1:10m urban areas',
    });
  }
  if (on('coalfields')) {
    g.push({
      title: 'Coalfields',
      classes: [
        { color: P.special, label: 'Gondwana coalfield (Permian)' },
        { color: P.rangeFill, label: 'Tertiary coalfield or lignite' },
      ],
      source: 'NGDR / GSI coalfield areas',
      note: '62 coalfield areas; the age is the source\u2019s own `origin` field.',
    });
  }
  if (on('coal-blocks')) {
    g.push({
      title: 'Coal blocks',
      classes: [{ color: P.special, label: 'Exploration or mining block boundary' }],
      source: 'NGDR / GSI coal blocks',
      note: '1,060 blocks, each with its coalfield, status and resource in the popup.',
    });
  }
  if (on('mineral-deposits')) {
    g.push({
      title: 'Mineral deposits',
      classes: [{ color: P.range, label: 'Deposit, coloured by commodity group' }],
      source: 'NGDR / GSI mineral deposits',
    });
  }
  if (on('hydrocarbon-blocks')) {
    g.push({
      title: 'Oil & gas blocks',
      classes: [
        { color: P.river, label: 'Onland block' },
        { color: P.glacier, label: 'Offshore or deepwater block' },
      ],
      source: 'NGDR / DGH hydrocarbon blocks',
    });
  }
  if (on('critical-minerals')) {
    g.push({
      title: 'Critical minerals',
      classes: [{ color: P.park, label: 'Lithium, rare earths, copper and other critical minerals' }],
      source: 'NGDR / GSI critical mineral occurrences',
    });
  }
  if (on('intl-borders')) {
    g.push({
      title: 'International borders',
      classes: [{ color: P.line, label: 'Land border, length in the popup' }],
      source: 'Derived from this atlas’s outline and Natural Earth countries',
    });
  }
  if (on('coastline')) {
    g.push({
      title: 'Coastline',
      classes: [{ color: P.river, label: 'Coast of India' }],
      source: 'Natural Earth 1:10m coastline',
    });
  }
  if (on('tropic') || on('ist') || on('graticule')) {
    g.push({
      title: 'Reference lines',
      classes: [{ color: P.grid, label: 'Grid, Tropic of Cancer or IST meridian' }],
    });
  }
  return g;
}

/* the small grey line under a legend: where the numbers come from */
function sourceText(map) {
  if (!map) return '';
  const bits = [];
  if (map.source) bits.push(map.source);
  if (map.coverage) bits.push(map.coverage);
  if (map.year) bits.push(map.year);
  return bits.join(' · ');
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
        /* a capital outranks every other label on the map */
        'text-allow-overlap': false,
        'symbol-sort-key': 0,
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
        'text-allow-overlap': false,
        'symbol-sort-key': 4,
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
        'text-allow-overlap': false,
        'symbol-sort-key': 4,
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


/* ---------------------------------------------- extra Explore overlays */
/* highways, ranges, glaciers, parks and Ramsar wetlands are plain GeoJSON
   files under data/themes, built by scripts/build-extra-layers.py. Each one is
   fetched the first time its checkbox is ticked, then kept in app for rebuilds
   after a basemap style change. */

function beforeFirstSymbol(m) {
  return m.getLayer('states-label') ? 'states-label' : undefined;
}

function bindHover(m, layerId, html) {
  const flag = '__hover_' + layerId;
  if (m[flag]) return;
  m.on('mousemove', layerId, (e) => {
    const f = e.features && e.features[0];
    if (!f) return;
    m.getCanvas().style.cursor = 'pointer';
    if (!hoverPopup) {
      hoverPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });
    }
    hoverPopup.setLngLat(e.lngLat).setHTML(html(f.properties || {})).addTo(m);
  });
  m.on('mouseleave', layerId, () => {
    m.getCanvas().style.cursor = '';
    if (hoverPopup) hoverPopup.remove();
  });
  m[flag] = true;
}

const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])
  );

async function overlayData(key, file) {
  if (!app[key]) app[key] = await getJSON(DATA + file);
  return app[key];
}

/* National Highways, MoRTH through PM GatiShakti (CC0). */
export async function ensureHighways() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('highways', '/themes/highways.geojson');
  const P = pal();
  if (!m.getSource('highways')) m.addSource('highways', { type: 'geojson', data });
  const before = beforeFirstSymbol(m);
  if (!m.getLayer('highways-hit')) {
    m.addLayer({
      id: 'highways-hit', type: 'line', source: 'highways',
      paint: { 'line-color': '#000000', 'line-width': 10, 'line-opacity': 0 },
    }, before);
  }
  if (!m.getLayer('highways-line')) {
    m.addLayer({
      id: 'highways-line', type: 'line', source: 'highways',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': P.highway,
        'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.5, 6, 1.1, 9, 2.4],
        'line-opacity': 0.9,
      },
    }, before);
  }
  bindHover(m, 'highways-hit', (p) =>
    '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">' +
    esc(p.type || 'Road') + (p.km ? ' · ' + esc(p.km) + ' km in ' + esc(p.state) : '') + '</span>');
  applyVisibility();
}

/* Named ranges and plateaus, Natural Earth 1:10m (public domain). */
export async function ensureRanges() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('ranges', '/themes/ranges.geojson');
  const P = pal();
  if (!m.getSource('ranges')) m.addSource('ranges', { type: 'geojson', data });
  const before = beforeFirstSymbol(m);
  if (!m.getLayer('ranges-fill')) {
    m.addLayer({
      id: 'ranges-fill', type: 'fill', source: 'ranges',
      paint: { 'fill-color': P.rangeFill, 'fill-opacity': 0.16 },
    }, before);
  }
  if (!m.getLayer('ranges-line')) {
    m.addLayer({
      id: 'ranges-line', type: 'line', source: 'ranges',
      paint: { 'line-color': P.range, 'line-width': 1, 'line-opacity': 0.55, 'line-dasharray': [3, 2] },
    }, before);
  }
  if (!m.getLayer('ranges-label')) {
    m.addLayer({
      id: 'ranges-label', type: 'symbol', source: 'ranges',
      minzoom: 4.2,
      layout: {
        'text-field': ['get', 'name'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 4.2, 9 * app.labelScale, 8, 12 * app.labelScale],
        'text-font': LABEL_FONT,
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.12,
        'text-padding': 8,
      },
      paint: { 'text-color': P.range, 'text-halo-color': P.halo, 'text-halo-width': 1.6 },
    }, before);
  }
  bindHover(m, 'ranges-fill', (p) =>
    '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">' + esc(p.kind) + '</span>');
  applyVisibility();
}

/* Glaciated areas, Natural Earth 1:10m (public domain). */
export async function ensureGlaciers() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('glaciers', '/themes/glaciers.geojson');
  const P = pal();
  if (!m.getSource('glaciers')) m.addSource('glaciers', { type: 'geojson', data });
  const before = beforeFirstSymbol(m);
  if (!m.getLayer('glaciers-fill')) {
    m.addLayer({
      id: 'glaciers-fill', type: 'fill', source: 'glaciers',
      paint: { 'fill-color': P.glacier, 'fill-opacity': 0.4 },
    }, before);
  }
  if (!m.getLayer('glaciers-line')) {
    m.addLayer({
      id: 'glaciers-line', type: 'line', source: 'glaciers',
      paint: { 'line-color': P.glacier, 'line-width': 0.8, 'line-opacity': 0.8 },
    }, before);
  }
  bindHover(m, 'glaciers-fill', (p) =>
    '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">Glaciated area · Natural Earth</span>');
  applyVisibility();
}

/* National parks and wildlife sanctuaries, MoEFCC through PM GatiShakti (CC0). */
export async function ensureParks() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('parks', '/themes/parks.geojson');
  const P = pal();
  if (!m.getSource('parks')) m.addSource('parks', { type: 'geojson', data });
  const before = beforeFirstSymbol(m);
  if (!m.getLayer('parks-fill')) {
    m.addLayer({
      id: 'parks-fill', type: 'fill', source: 'parks',
      paint: {
        'fill-color': ['case', ['==', ['get', 'category'], 'National Park'], P.parkFill, P.park],
        'fill-opacity': 0.28,
      },
    }, before);
  }
  if (!m.getLayer('parks-line')) {
    m.addLayer({
      id: 'parks-line', type: 'line', source: 'parks',
      paint: { 'line-color': P.park, 'line-width': 0.9, 'line-opacity': 0.75 },
    }, before);
  }
  bindHover(m, 'parks-fill', (p) =>
    '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">' +
    [esc(p.category), p.area_km2 ? p.area_km2.toLocaleString('en-IN') + ' km²' : '', p.state]
      .filter(Boolean).join(' · ') + '</span>');
  applyVisibility();
}

/* Ramsar wetlands, Bharatmaps / Parivesh (CC0). */
export async function ensureRamsar() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('ramsar', '/themes/ramsar.geojson');
  const P = pal();
  if (!m.getSource('ramsar')) m.addSource('ramsar', { type: 'geojson', data });
  const before = beforeFirstSymbol(m);
  if (!m.getLayer('ramsar-fill')) {
    m.addLayer({
      id: 'ramsar-fill', type: 'fill', source: 'ramsar',
      paint: { 'fill-color': P.ramsar, 'fill-opacity': 0.42 },
    }, before);
  }
  if (!m.getLayer('ramsar-line')) {
    m.addLayer({
      id: 'ramsar-line', type: 'line', source: 'ramsar',
      paint: { 'line-color': P.ramsar, 'line-width': 1, 'line-opacity': 0.9 },
    }, before);
  }
  bindHover(m, 'ramsar-fill', (p) =>
    '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">Ramsar site · ' +
    [esc(p.district), esc(p.state)].filter(Boolean).join(', ') + '</span>');
  applyVisibility();
}



/* Lakes of the subcontinent: the larger water bodies Natural Earth carries, plus
   the lakes a syllabus names, which it does not carry, as points. */
export async function ensureLakes() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('lakes', '/themes/lakes.geojson');
  const P = pal();
  if (!m.getSource('lakes')) m.addSource('lakes', { type: 'geojson', data });
  const before = m.getLayer('states-label') ? 'states-label' : undefined;
  if (!m.getLayer('lakes-fill')) {
    m.addLayer({
      id: 'lakes-fill', type: 'fill', source: 'lakes',
      filter: ['==', ['geometry-type'], 'Polygon'],
      paint: { 'fill-color': P.ramsar, 'fill-opacity': 0.5 },
    }, before);
  }
  if (!m.getLayer('lakes-line')) {
    m.addLayer({
      id: 'lakes-line', type: 'line', source: 'lakes',
      filter: ['==', ['geometry-type'], 'Polygon'],
      paint: { 'line-color': P.ramsar, 'line-width': 0.8, 'line-opacity': 0.85 },
    }, before);
  }
  /* the curated lakes are points: they get a dot and a name, not a fill */
  if (!m.getLayer('lakes-point')) {
    m.addLayer({
      id: 'lakes-point', type: 'circle', source: 'lakes',
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 2.4, 6, 3.6, 9, 5],
        'circle-color': P.river,
        'circle-stroke-color': P.halo,
        'circle-stroke-width': 1,
      },
    }, before);
  }
  if (!m.getLayer('lakes-label')) {
    m.addLayer({
      id: 'lakes-label', type: 'symbol', source: 'lakes',
      minzoom: 4.6,
      layout: {
        'text-field': ['get', 'name'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 4.6, 9 * app.labelScale, 8, 11.5 * app.labelScale],
        'text-font': LABEL_FONT,
        'text-offset': [0, 0.7],
        'text-anchor': 'top',
        'text-max-width': 7,
        'text-allow-overlap': false,
        'symbol-sort-key': 5,
      },
      paint: { 'text-color': P.riverLabel, 'text-halo-color': P.halo, 'text-halo-width': 1.3 },
    }, before);
  }
  const lakeHtml = (p) =>
    '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">' +
    [p.state ? esc(p.state) : '', p.approx ? 'lake location (point)' : 'Natural Earth 1:10m']
      .filter(Boolean).join(' · ') + '</span>';
  bindHover(m, 'lakes-fill', lakeHtml);
  bindHover(m, 'lakes-point', lakeHtml);
  applyVisibility();
}

/* ------------------------------------------------- cities, peaks, zones */
/* Six more overlays, all from open data and all lazy: data/themes/
   major-cities, peaks, physiography-zones, maritime-zones,
   international-borders and coastline, built by
   scripts/build-parity-layers.py. Each is fetched the first time its
   checkbox is ticked and kept for a rebuild after a style change. */

function newOverlay(m, name, data) {
  if (!m.getSource(name)) m.addSource(name, { type: 'geojson', data });
}

/* the 100 largest Indian urban places, Natural Earth 1:10m. */
export async function ensureCities() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('cities', '/themes/major-cities.geojson');
  const P = pal();
  newOverlay(m, 'cities', data);
  const before = beforeFirstSymbol(m);
  if (!m.getLayer('cities-dot')) {
    m.addLayer({
      id: 'cities-dot', type: 'circle', source: 'cities',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 2.2, 6, 3.6, 9, 5.4],
        'circle-color': P.accent,
        'circle-stroke-color': P.halo,
        'circle-stroke-width': 1.2,
        'circle-opacity': 0.92,
      },
    }, before);
  }
  if (!m.getLayer('cities-label')) {
    m.addLayer({
      id: 'cities-label', type: 'symbol', source: 'cities',
      minzoom: 4.4,
      layout: {
        'text-field': ['get', 'name'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 4.4, 9.5 * app.labelScale, 8, 12 * app.labelScale],
        'text-font': LABEL_FONT,
        'text-offset': [0, 0.7],
        'text-anchor': 'top',
        'text-max-width': 7,
        'text-allow-overlap': false,
        'symbol-sort-key': 2,
      },
      paint: { 'text-color': P.label, 'text-halo-color': P.halo, 'text-halo-width': 1.3 },
    }, before);
  }
  bindHover(m, 'cities-dot', (p) =>
    '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">' +
    [esc(p.state), p.pop ? Number(p.pop).toLocaleString('en-IN') + ' people (Natural Earth estimate)' : '']
      .filter(Boolean).join(' · ') + '</span>');
  applyVisibility();
}

/* summits with a published elevation. */
export async function ensurePeaks() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('peaks', '/themes/peaks.geojson');
  const P = pal();
  newOverlay(m, 'peaks', data);
  const before = beforeFirstSymbol(m);
  if (!m.getLayer('peaks-dot')) {
    m.addLayer({
      id: 'peaks-dot', type: 'circle', source: 'peaks',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 2, 6, 3.2, 9, 4.6],
        'circle-color': P.range,
        'circle-stroke-color': P.halo,
        'circle-stroke-width': 1.1,
      },
    }, before);
  }
  if (!m.getLayer('peaks-label')) {
    m.addLayer({
      id: 'peaks-label', type: 'symbol', source: 'peaks',
      minzoom: 4.8,
      layout: {
        'text-field': ['get', 'name'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 4.8, 9 * app.labelScale, 8, 11.5 * app.labelScale],
        'text-font': LABEL_FONT,
        'text-offset': [0, 0.7],
        'text-anchor': 'top',
        'text-max-width': 7,
        'text-allow-overlap': false,
        'symbol-sort-key': 5,
      },
      paint: { 'text-color': P.range, 'text-halo-color': P.halo, 'text-halo-width': 1.3 },
    }, before);
  }
  bindHover(m, 'peaks-dot', (p) =>
    '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">' +
    [p.elev_m ? Number(p.elev_m).toLocaleString('en-IN') + ' m' : '', esc(p.range), esc(p.state)]
      .filter(Boolean).join(' · ') + '</span>');
  applyVisibility();
}

/* named plains, plateaus, deserts, deltas, coasts, valleys and wetlands. */
export async function ensurePhysiography() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('physiography', '/themes/physiography-zones.geojson');
  const P = pal();
  newOverlay(m, 'physiography', data);
  const before = m.getLayer('ranges-fill') ? 'ranges-fill' : beforeFirstSymbol(m);
  if (!m.getLayer('physio-fill')) {
    m.addLayer({
      id: 'physio-fill', type: 'fill', source: 'physiography',
      paint: {
        'fill-color': ['match', ['get', 'kind'],
          'plateau', P.rangeFill,
          'plain', P.parkFill,
          'delta', P.parkFill,
          'desert', P.special,
          'coast', P.ramsar,
          'wetland', P.park,
          'valley', P.glacier,
          P.rangeFill],
        'fill-opacity': 0.16,
      },
    }, before);
  }
  if (!m.getLayer('physio-line')) {
    m.addLayer({
      id: 'physio-line', type: 'line', source: 'physiography',
      paint: { 'line-color': P.range, 'line-width': 1, 'line-opacity': 0.5, 'line-dasharray': [4, 2] },
    }, before);
  }
  if (!m.getLayer('physio-label')) {
    m.addLayer({
      id: 'physio-label', type: 'symbol', source: 'physiography',
      minzoom: 4,
      layout: {
        'text-field': ['get', 'name'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 4, 8.5 * app.labelScale, 8, 11 * app.labelScale],
        'text-font': LABEL_FONT,
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.1,
        'text-padding': 10,
        'text-allow-overlap': false,
        'symbol-sort-key': 6,
      },
      paint: { 'text-color': P.range, 'text-halo-color': P.halo, 'text-halo-width': 1.5 },
    }, before);
  }
  bindHover(m, 'physio-fill', (p) =>
    '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">' + esc(p.kind) + '</span>');
  applyVisibility();
}

/* the seas, gulfs and straits that carry India's maritime questions. */
export async function ensureMaritime() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('maritime', '/themes/maritime-zones.geojson');
  const P = pal();
  newOverlay(m, 'maritime', data);
  /* under the land layers: a sea polygon must never cover a state */
  const before = m.getLayer('states-fill') ? 'states-fill' : undefined;
  if (!m.getLayer('maritime-fill')) {
    m.addLayer({
      id: 'maritime-fill', type: 'fill', source: 'maritime',
      paint: {
        'fill-color': ['match', ['get', 'kind'], 'strait', P.special, 'gulf', P.ramsar, P.river],
        'fill-opacity': 0.12,
      },
    }, before);
  }
  if (!m.getLayer('maritime-line')) {
    m.addLayer({
      id: 'maritime-line', type: 'line', source: 'maritime',
      paint: { 'line-color': P.river, 'line-width': 1, 'line-opacity': 0.55, 'line-dasharray': [5, 3] },
    }, before);
  }
  if (!m.getLayer('maritime-label')) {
    m.addLayer({
      id: 'maritime-label', type: 'symbol', source: 'maritime',
      layout: {
        'text-field': ['get', 'name'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 3, 9 * app.labelScale, 7, 12 * app.labelScale],
        'text-font': LABEL_FONT,
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.14,
        'text-padding': 12,
        'text-allow-overlap': false,
        'symbol-sort-key': 7,
      },
      paint: { 'text-color': P.riverLabel, 'text-halo-color': P.halo, 'text-halo-width': 1.6 },
    }, before);
  }
  bindHover(m, 'maritime-fill', (p) =>
    '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">' + esc(p.kind) + '</span>');
  applyVisibility();
}

/* the land border with each neighbour, with the mapped length in the popup. */
export async function ensureIntlBorders() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('intlBorders', '/themes/international-borders.geojson');
  const P = pal();
  newOverlay(m, 'intl-borders', data);
  if (!m.getLayer('intl-border-line')) {
    m.addLayer({
      id: 'intl-border-line', type: 'line', source: 'intl-borders',
      layout: { 'line-cap': 'round' },
      paint: {
        'line-color': ['match', ['get', 'iso3'],
          'PAK', '#b45309', 'CHN', '#b91c1c', 'NPL', '#7c3aed',
          'BTN', '#15803d', 'BGD', '#0f766e', 'MMR', '#a16207', P.line],
        'line-width': ['interpolate', ['linear'], ['zoom'], 3, 2, 7, 3.4],
        'line-opacity': 0.95,
      },
    });
  }
  bindHover(m, 'intl-border-line', (p) =>
    '<strong>' + esc(p.neighbour) + ' border</strong><br><span style="opacity:.7">' +
    (p.km ? Number(p.km).toLocaleString('en-IN') + ' km as mapped here' : '') + '</span>');
  applyVisibility();
}

/* India's coastline, Natural Earth 1:10m. */
export async function ensureCoastline() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('coastline', '/themes/coastline.geojson');
  const P = pal();
  newOverlay(m, 'coast', data);
  if (!m.getLayer('coast-line')) {
    m.addLayer({
      id: 'coast-line', type: 'line', source: 'coast',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': P.river, 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 1.4, 8, 2.6], 'line-opacity': 0.9 },
    });
  }
  applyVisibility();
}


/* the rail network, Natural Earth 1:10m. The source records an `electric` and a
   `mult_track` flag per segment and no line names, so the layer is drawn as a
   network and the popup reports the flags rather than a name it does not have. */
export async function ensureRailways() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('railways', '/themes/railways.geojson');
  const P = pal();
  newOverlay(m, 'railways', data);
  const before = m.getLayer('states-label') ? 'states-label' : undefined;
  if (!m.getLayer('rail-line')) {
    m.addLayer({
      id: 'rail-line', type: 'line', source: 'railways',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['case', ['==', ['get', 'electric'], 1], P.highway, P.grid],
        'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.6, 6, 1.2, 9, 2.2],
        'line-opacity': 0.85,
        'line-dasharray': [4, 1.6],
      },
    }, before);
  }
  bindHover(m, 'rail-line', (p) =>
    '<strong>Railway segment</strong><br><span style="opacity:.7">' +
    (p.electric ? 'Flagged electrified' : 'Not flagged electrified') +
    (p.mult_track ? ' · multiple track' : '') + '</span>');
  applyVisibility();
}

/* airports with an IATA or GPS code, Natural Earth 1:10m. */
export async function ensureAirports() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('airports', '/themes/airports.geojson');
  const P = pal();
  newOverlay(m, 'airports', data);
  const before = m.getLayer('states-label') ? 'states-label' : undefined;
  if (!m.getLayer('airport-dot')) {
    m.addLayer({
      id: 'airport-dot', type: 'circle', source: 'airports',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 2.4, 6, 3.8, 9, 5.6],
        'circle-color': P.accent,
        'circle-stroke-color': P.halo,
        'circle-stroke-width': 1.2,
      },
    }, before);
  }
  if (!m.getLayer('airport-label')) {
    m.addLayer({
      id: 'airport-label', type: 'symbol', source: 'airports',
      minzoom: 5.4,
      layout: {
        'text-field': ['coalesce', ['get', 'iata'], ['get', 'icao']],
        'text-size': ['interpolate', ['linear'], ['zoom'], 5.4, 9 * app.labelScale, 9, 11 * app.labelScale],
        'text-font': LABEL_FONT,
        'text-offset': [0, 0.8],
        'text-anchor': 'top',
        'text-allow-overlap': false,
        'symbol-sort-key': 3,
      },
      paint: { 'text-color': P.label, 'text-halo-color': P.halo, 'text-halo-width': 1.3 },
    }, before);
  }
  bindHover(m, 'airport-dot', (p) =>
    '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">' +
    [esc(p.iata || p.icao || ''), esc(p.type || '')].filter(Boolean).join(' · ') + '</span>');
  applyVisibility();
}

/* built-up areas, Natural Earth 1:10m, with the area the source publishes. */
export async function ensureUrbanAreas() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('urbanAreas', '/themes/urban-areas.geojson');
  const P = pal();
  newOverlay(m, 'urban-areas', data);
  const before = m.getLayer('cities-dot') ? 'cities-dot' : beforeFirstSymbol(m);
  if (!m.getLayer('urban-fill')) {
    m.addLayer({
      id: 'urban-fill', type: 'fill', source: 'urban-areas',
      paint: { 'fill-color': P.special, 'fill-opacity': 0.22 },
    }, before);
  }
  if (!m.getLayer('urban-line')) {
    m.addLayer({
      id: 'urban-line', type: 'line', source: 'urban-areas',
      paint: { 'line-color': P.special, 'line-width': 0.6, 'line-opacity': 0.5 },
    }, before);
  }
  bindHover(m, 'urban-fill', (p) =>
    '<strong>Built-up area</strong><br><span style="opacity:.7">' +
    (p.area_km2 ? Number(p.area_km2).toLocaleString('en-IN') + ' km² in the source' : '') + '</span>');
  applyVisibility();
}


/* --------------------------------------- coal, minerals, oil and criticals */
/* Five layers from NGDR (Geological Survey of India), redistributed CC0 by
   ramSeraph/indian_land_features and rebuilt by scripts/build-ngdr-layers.py.
   They answer the question the Economy mode can only count: not how much a
   state produces, but where the seam, the block and the deposit actually are. */

/* coalfield areas, coloured by the age the source gives them */
export async function ensureCoalfields() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('coalfields', '/themes/coalfields.geojson');
  const P = pal();
  newOverlay(m, 'coalfields', data);
  const before = m.getLayer('states-fill') ? 'states-fill' : undefined;
  if (!m.getLayer('coalfield-fill')) {
    m.addLayer({
      id: 'coalfield-fill', type: 'fill', source: 'coalfields',
      paint: {
        'fill-color': ['case', ['==', ['get', 'origin'], 'Gondwana'], P.special, P.rangeFill],
        'fill-opacity': 0.3,
      },
    }, before);
  }
  if (!m.getLayer('coalfield-line')) {
    m.addLayer({
      id: 'coalfield-line', type: 'line', source: 'coalfields',
      paint: { 'line-color': P.special, 'line-width': 1, 'line-opacity': 0.75 },
    }, before);
  }
  bindHover(m, 'coalfield-fill', (p) =>
    '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">' +
    [esc(p.origin), p.area_km2 ? Number(p.area_km2).toLocaleString('en-IN') + ' km²' : '']
      .filter(Boolean).join(' · ') + '</span>');
  applyVisibility();
}

/* coal blocks: the boundaries the blocks were carved on, not the coalfield */
export async function ensureCoalBlocks() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('coalBlocks', '/themes/coal-blocks.geojson');
  const P = pal();
  newOverlay(m, 'coal-blocks', data);
  const before = m.getLayer('states-fill') ? 'states-fill' : undefined;
  if (!m.getLayer('coalblock-line')) {
    m.addLayer({
      id: 'coalblock-line', type: 'line', source: 'coal-blocks',
      paint: {
        'line-color': P.special,
        'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.5, 8, 1.2],
        'line-opacity': 0.85,
      },
    }, before);
  }
  bindHover(m, 'coalblock-line', (p) =>
    '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">' +
    [esc(p.coalfield), esc(p.status), p.resources_mt ? Number(p.resources_mt).toLocaleString('en-IN') + ' MT' : '', esc(p.company)]
      .filter(Boolean).join(' · ') + '</span>');
  applyVisibility();
}

/* one colour per commodity family, so the map reads as belts rather than dots */
function commodityColorExpr(P) {
  return ['match', ['get', 'commodity'],
    'Iron ore', '#b91c1c',
    'Manganese', '#7c3aed',
    'Copper', '#c2410c',
    'Bauxite', '#a16207',
    'Gold', '#ca8a04',
    'Chromite', '#4f46e5',
    'Lead', '#475569',
    'Zinc', '#64748b',
    'Lead-zinc', '#475569',
    'Diamond', '#0f766e',
    'Graphite', '#1f2937',
    'Limestone', '#0ea5e9',
    'Uranium', '#15803d',
    'Lithium', '#be185d',
    'Rare earths', '#9333ea',
    P.range];
}

export async function ensureMineralDeposits() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('mineralDeposits', '/themes/mineral-deposits.geojson');
  const P = pal();
  newOverlay(m, 'mineral-deposits', data);
  const before = beforeFirstSymbol(m);
  if (!m.getLayer('mineral-dot')) {
    m.addLayer({
      id: 'mineral-dot', type: 'circle', source: 'mineral-deposits',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 2.4, 6, 3.8, 9, 5.4],
        'circle-color': commodityColorExpr(P),
        'circle-stroke-color': P.halo,
        'circle-stroke-width': 1,
      },
    }, before);
  }
  if (!m.getLayer('mineral-label')) {
    m.addLayer({
      id: 'mineral-label', type: 'symbol', source: 'mineral-deposits',
      minzoom: 6,
      layout: {
        'text-field': ['get', 'commodity'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 6, 9 * app.labelScale, 9, 11 * app.labelScale],
        'text-font': LABEL_FONT,
        'text-offset': [0, 0.8],
        'text-anchor': 'top',
        'text-allow-overlap': false,
        'symbol-sort-key': 6,
      },
      paint: { 'text-color': P.label, 'text-halo-color': P.halo, 'text-halo-width': 1.3 },
    }, before);
  }
  bindHover(m, 'mineral-dot', (p) =>
    '<strong>' + esc(p.name) + ' — ' + esc(p.commodity) + '</strong><br><span style="opacity:.7">' +
    [esc(p.belt), esc(p.state), p.reserve ? 'Reserve ' + esc(p.reserve) : '', p.grade ? esc(p.grade) : '']
      .filter(Boolean).join(' · ') + '</span>');
  applyVisibility();
}

export async function ensureHydrocarbonBlocks() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('hydrocarbon', '/themes/hydrocarbon-blocks.geojson');
  const P = pal();
  newOverlay(m, 'hydrocarbon-blocks', data);
  const before = m.getLayer('states-fill') ? 'states-fill' : undefined;
  const offshore = ['any', ['==', ['get', 'where'], 'OFFSHORE'], ['==', ['get', 'where'], 'DEEPWATER'], ['==', ['get', 'where'], 'ULTRA DEEP']];
  if (!m.getLayer('hydrocarbon-fill')) {
    m.addLayer({
      id: 'hydrocarbon-fill', type: 'fill', source: 'hydrocarbon-blocks',
      paint: { 'fill-color': ['case', offshore, P.glacier, P.river], 'fill-opacity': 0.16 },
    }, before);
  }
  if (!m.getLayer('hydrocarbon-line')) {
    m.addLayer({
      id: 'hydrocarbon-line', type: 'line', source: 'hydrocarbon-blocks',
      paint: { 'line-color': ['case', offshore, P.glacier, P.river], 'line-width': 0.9, 'line-opacity': 0.7 },
    }, before);
  }
  bindHover(m, 'hydrocarbon-fill', (p) =>
    '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">' +
    [esc(p.basin), esc(p.where), esc(p.operator), esc(p.round)].filter(Boolean).join(' · ') + '</span>');
  applyVisibility();
}

export async function ensureCriticalMinerals() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('criticalMinerals', '/themes/critical-minerals.geojson');
  const P = pal();
  newOverlay(m, 'critical-minerals', data);
  const before = beforeFirstSymbol(m);
  if (!m.getLayer('critical-dot')) {
    m.addLayer({
      id: 'critical-dot', type: 'circle', source: 'critical-minerals',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 2.6, 6, 4, 9, 5.8],
        'circle-color': commodityColorExpr(P),
        'circle-stroke-color': P.halo,
        'circle-stroke-width': 1,
      },
    }, before);
  }
  bindHover(m, 'critical-dot', (p) =>
    '<strong>' + esc(p.name) + ' — ' + esc(p.commodity) + '</strong><br><span style="opacity:.7">' +
    [esc(p.state), esc(p.age), esc(p.hostrock)].filter(Boolean).join(' · ') + '</span>');
  applyVisibility();
}


/* ------------------------------------------------------- the click card */
/* A hover names a feature; a click should let the reader take it away. Every
   named layer below opens the same card — the facts the layer already carries,
   and a Wikipedia lookup plus a web search for the feature's name. The card is
   built from the feature's own properties, so a layer that gains a field gains a
   row, and nothing is asserted that the file does not hold. */
const n0 = (v, unit) => (typeof v === 'number' && isFinite(v) ? v.toLocaleString('en-IN') + (unit ? ' ' + unit : '') : '');

const CARDS = {
  'rivers-hit': {
    kicker: 'River',
    facts: (p) => [['Length drawn in the window', n0(p.length_km, 'km')], ['Natural Earth rank', p.rank]],
    query: (p) => p.name + ' river',
  },
  'ranges-fill': {
    kicker: 'Range or plateau',
    facts: (p) => [['Kind', p.kind]],
    query: (p) => p.name,
  },
  'glaciers-fill': {
    kicker: 'Glaciated area',
    facts: () => [['Note', 'Natural Earth draws the area, not one named glacier']],
    query: (p) => p.name + ' glacier',
  },
  'parks-fill': {
    kicker: 'Protected area',
    facts: (p) => [['Category', p.category], ['State', p.state], ['Area', n0(p.area_km2, 'km²')], ['Notified', p.since]],
    query: (p) => p.name + ' ' + (p.category || ''),
  },
  'ramsar-fill': {
    kicker: 'Ramsar wetland',
    facts: (p) => [['District', p.district], ['State', p.state]],
    query: (p) => p.name + ' wetland',
  },
  'lakes-fill': {
    kicker: 'Lake',
    facts: (p) => [['State or country', p.state], ['Drawn as', 'Natural Earth polygon']],
    query: (p) => p.name + ' lake',
  },
  'lakes-point': {
    kicker: 'Lake',
    facts: (p) => [['State or country', p.state], ['Drawn as', 'point at the lake\u2019s published location']],
    query: (p) => p.name + ' lake',
  },
  'cities-dot': {
    kicker: 'City',
    facts: (p) => [['State', p.state], ['Population', n0(p.pop, '(Natural Earth estimate)')]],
    query: (p) => p.name,
  },
  'peaks-dot': {
    kicker: 'Peak',
    facts: (p) => [['Elevation', n0(p.elev_m, 'm')], ['Range', p.range], ['State', p.state]],
    query: (p) => p.name,
  },
  'physio-fill': {
    kicker: 'Physiographic zone',
    facts: (p) => [['Kind', p.kind]],
    query: (p) => p.name,
  },
  'maritime-fill': {
    kicker: 'Marine area',
    facts: (p) => [['Kind', p.kind]],
    query: (p) => p.name,
  },
  'intl-border-line': {
    kicker: 'International border',
    facts: (p) => [['Neighbour', p.neighbour], ['Length as mapped here', n0(p.km, 'km')]],
    query: (p) => 'India ' + (p.neighbour || '') + ' border',
  },
  'rail-line': {
    kicker: 'Railway segment',
    facts: (p) => [['Electrified', p.electric ? 'flagged electrified' : 'not flagged'], ['Multiple track', p.mult_track ? 'yes' : 'no']],
    query: () => 'Indian Railways',
  },
  'airport-dot': {
    kicker: 'Airport',
    facts: (p) => [['IATA', p.iata], ['ICAO', p.icao], ['Type', p.type]],
    query: (p) => p.name + ' airport',
  },
  'urban-fill': {
    kicker: 'Built-up area',
    facts: (p) => [['Area in the source', n0(p.area_km2, 'km²')]],
    query: () => 'urbanisation in India',
  },
  'coalfield-fill': {
    kicker: 'Coalfield',
    facts: (p) => [['Age group', p.origin], ['Area', n0(p.area_km2, 'km²')]],
    query: (p) => p.name + ' coalfield',
  },
  'coalblock-line': {
    kicker: 'Coal block',
    facts: (p) => [
      ['Coalfield', p.coalfield], ['Category', p.category], ['Status', p.status],
      ['Area', n0(p.area_km2, 'km²')], ['Resource', n0(p.resources_mt, 'MT')], ['Allotted to', p.company],
    ],
    query: (p) => p.name + ' coal block',
  },
  'mineral-dot': {
    kicker: 'Mineral deposit',
    facts: (p) => [
      ['Commodity', p.commodity], ['Metallogenic belt', p.belt], ['State', p.state],
      ['Reserve', p.reserve], ['Grade', p.grade], ['Host rock', p.hostrock],
    ],
    query: (p) => p.name + ' ' + (p.commodity || '') + ' deposit',
  },
  'hydrocarbon-fill': {
    kicker: 'Oil or gas block',
    facts: (p) => [
      ['Basin', p.basin], ['Onland or offshore', p.where], ['Operator', p.operator],
      ['Round or licence', p.round], ['Licence type', p.licence], ['State', p.state],
      ['Area', n0(p.area_km2, 'km²')],
    ],
    query: (p) => p.name + ' ' + (p.basin || '') + ' oil field',
  },
  'critical-dot': {
    kicker: 'Critical mineral',
    facts: (p) => [
      ['Commodity', p.commodity], ['State', p.state], ['Age', p.age],
      ['Host rock', p.hostrock], ['Resource', p.resource], ['Grade', p.grade],
    ],
    query: (p) => p.name + ' ' + (p.commodity || '') + ' deposit',
  },
};

const CARD_SOURCES = {
  'rivers-hit': 'Natural Earth 1:10m rivers',
  'ranges-fill': 'Natural Earth 1:10m geography regions',
  'glaciers-fill': 'Natural Earth 1:10m glaciated areas',
  'parks-fill': 'MoEFCC via PM GatiShakti, CC0',
  'ramsar-fill': 'Bharatmaps / Parivesh, CC0',
  'lakes-fill': 'Natural Earth 1:10m lakes',
  'lakes-point': 'Published lake locations',
  'cities-dot': 'Natural Earth 1:10m populated places',
  'peaks-dot': 'Natural Earth 1:10m; Wikipedia summit table',
  'physio-fill': 'Natural Earth 1:10m geography regions',
  'maritime-fill': 'Natural Earth 1:10m marine polygons',
  'intl-border-line': 'Derived from this atlas\u2019s outline and Natural Earth countries',
  'rail-line': 'Natural Earth 1:10m railroads',
  'airport-dot': 'Natural Earth 1:10m airports',
  'urban-fill': 'Natural Earth 1:10m urban areas',
  'coalfield-fill': 'NGDR / GSI coalfield areas',
  'coalblock-line': 'NGDR / GSI coal blocks',
  'mineral-dot': 'NGDR / GSI mineral deposits',
  'hydrocarbon-fill': 'NGDR / DGH hydrocarbon blocks',
  'critical-dot': 'NGDR / GSI critical mineral occurrences',
};

/* One delegated handler for all of them: the map is asked what is under the
   click, and only the layers in CARDS are considered, so a state polygon still
   belongs to the study panel. */
export function initFeatureCards(m) {
  if (!m || m.__featureCards) return;
  m.on('click', (e) => {
    const ids = Object.keys(CARDS).filter((id) => m.getLayer(id));
    if (!ids.length) return;
    let feats = [];
    try {
      feats = m.queryRenderedFeatures(e.point, { layers: ids });
    } catch (err) {
      return;
    }
    if (!feats.length) return;
    const f = feats[0];
    const spec = CARDS[f.layer.id];
    if (!spec) return;
    const p = f.properties || {};
    const name = p.name || p.neighbour || 'Unnamed feature';
    featureCard.show({
      title: name,
      kicker: spec.kicker,
      facts: spec.facts(p),
      query: spec.query(p) || name,
      /* the click point is where the reader actually pointed, which is a truer
         "here" for Google Maps than a polygon's centroid */
      point: e.lngLat ? { lat: e.lngLat.lat, lng: e.lngLat.lng } : null,
      source: CARD_SOURCES[f.layer.id] || '',
    });
  });
  m.__featureCards = true;
}

/* --------------------------------------------------- geographical relief */
/* AWS Terrain Tiles (terrarium PNGs, no key) feed a hillshade plus real 3D
   terrain. Rivers come on with it: hypsometry alone is hard to read. */
const DEM_TILES = ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'];

function hillshadePaint() {
  const P = pal();
  return {
    'hillshade-shadow-color': P.reliefShadow,
    'hillshade-highlight-color': P.reliefHighlight,
    'hillshade-accent-color': P.reliefShadow,
    'hillshade-exaggeration': 0.45,
    'hillshade-illumination-direction': 315,
  };
}

export async function setRelief(on) {
  const m = app.map;
  if (!m) return;
  app.relief = on;
  if (on) {
    /* two sources over the same tiles: MapLibre renders a cleaner hillshade
       when terrain and shading do not share one raster-dem source */
    [['dem-hillshade', 'Elevation: AWS Terrain Tiles'], ['dem-terrain', null]].forEach(([id, attrib]) => {
      if (m.getSource(id)) return;
      const src = { type: 'raster-dem', tiles: DEM_TILES, encoding: 'terrarium', tileSize: 256, maxzoom: 12 };
      if (attrib) src.attribution = attrib;
      m.addSource(id, src);
    });
    if (!m.getLayer('relief-hillshade')) {
      const before = m.getLayer('rivers-line') ? 'rivers-line' : beforeFirstSymbol(m);
      m.addLayer({ id: 'relief-hillshade', type: 'hillshade', source: 'dem-hillshade', paint: hillshadePaint() }, before);
    }
    m.setLayoutProperty('relief-hillshade', 'visibility', 'visible');
    try {
      m.setTerrain({ source: 'dem-terrain', exaggeration: 1.2 });
    } catch (err) {
      console.warn('terrain unavailable:', err);
    }
    if (!app.layers.rivers) {
      await ensureRivers();
      app.layers.rivers = true;
      const box = document.querySelector('[data-layer="rivers"]');
      if (box) box.checked = true;
      applyVisibility();
    }
    renderLegend();
  } else {
    try {
      m.setTerrain(null);
    } catch (err) {
      console.warn('terrain reset:', err);
    }
    if (m.getLayer('relief-hillshade')) {
      m.setLayoutProperty('relief-hillshade', 'visibility', 'none');
    }
    renderLegend();
  }
}


export async function ensureSoils() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('soils', '/themes/soils.geojson');
  newOverlay(m, 'soils', data);
  if (!m.getLayer('soils-fill')) {
    m.addLayer({
      id: 'soils-fill', type: 'fill', source: 'soils',
      paint: {
        'fill-color': ['coalesce', ['get', 'color'], '#c2593f'],
        'fill-opacity': 0.36,
      },
    });
  }
  if (!m.getLayer('soils-line')) {
    m.addLayer({
      id: 'soils-line', type: 'line', source: 'soils',
      paint: { 'line-color': ['coalesce', ['get', 'color'], '#8a4b1f'], 'line-width': 1.2, 'line-opacity': 0.75 },
    });
  }
  if (!m.getLayer('soils-label')) {
    m.addLayer({
      id: 'soils-label', type: 'symbol', source: 'soils', minzoom: 4,
      layout: { 'text-field': ['get', 'name'], 'text-font': LABEL_FONT, 'text-size': 11, 'text-max-width': 10 },
      paint: { 'text-color': PALETTE[app.theme].label, 'text-halo-color': PALETTE[app.theme].halo, 'text-halo-width': 1.4 },
    });
  }
  bindHover(m, 'soils-fill', (p) => '<b>' + esc(p.name) + '</b> <span class="badge-unverified">UNVERIFIED</span><br>' + esc(p.region || ''));
  m.on('click', 'soils-fill', (e) => {
    const p = e.features && e.features[0] && e.features[0].properties;
    if (!p) return;
    featureCard.show({
      title: p.name,
      kicker: 'Soil group (schematic)',
      facts: [['Region', p.region], ['Key traits', p.notes]],
      point: e.lngLat,
      source: p.source,
      unverified: true,
    });
  });
  applyVisibility();
  renderLegend();
}

export async function ensureClimateZones() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('climateZones', '/themes/climate-zones.geojson');
  newOverlay(m, 'climate-zones', data);
  if (!m.getLayer('climate-fill')) {
    m.addLayer({
      id: 'climate-fill', type: 'fill', source: 'climate-zones',
      paint: {
        'fill-color': ['coalesce', ['get', 'color'], '#0891b2'],
        'fill-opacity': 0.32,
      },
    });
  }
  if (!m.getLayer('climate-line')) {
    m.addLayer({
      id: 'climate-line', type: 'line', source: 'climate-zones',
      paint: { 'line-color': ['coalesce', ['get', 'color'], '#0891b2'], 'line-width': 1.2, 'line-opacity': 0.75 },
    });
  }
  if (!m.getLayer('climate-label')) {
    m.addLayer({
      id: 'climate-label', type: 'symbol', source: 'climate-zones', minzoom: 4,
      layout: { 'text-field': ['get', 'code'], 'text-font': LABEL_FONT, 'text-size': 12 },
      paint: { 'text-color': PALETTE[app.theme].label, 'text-halo-color': PALETTE[app.theme].halo, 'text-halo-width': 1.6 },
    });
  }
  bindHover(m, 'climate-fill', (p) => '<b>' + esc(p.name) + '</b> <span class="badge-unverified">UNVERIFIED</span><br>' + esc(p.region || ''));
  m.on('click', 'climate-fill', (e) => {
    const p = e.features && e.features[0] && e.features[0].properties;
    if (!p) return;
    featureCard.show({
      title: p.name,
      kicker: 'Köppen climate zone (schematic)',
      facts: [['Code', p.code], ['Region', p.region], ['Characteristics', p.notes]],
      point: e.lngLat,
      source: p.source,
      unverified: true,
    });
  });
  applyVisibility();
  renderLegend();
}

export async function ensurePowerPlants() {
  const m = app.map;
  if (!m) return;
  const data = await overlayData('powerPlants', '/themes/power-plants.geojson');
  newOverlay(m, 'power-plants', data);
  if (!m.getLayer('power-plants-dot')) {
    m.addLayer({
      id: 'power-plants-dot', type: 'circle', source: 'power-plants',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 4.5, 8, 7.5],
        'circle-color': ['match', ['get', 'type'], 'Nuclear', '#dc2626', 'Hydro', '#2563eb', '#d97706'],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 1.5,
      },
    });
  }
  if (!m.getLayer('power-plants-label')) {
    m.addLayer({
      id: 'power-plants-label', type: 'symbol', source: 'power-plants', minzoom: 5.2,
      layout: { 'text-field': ['get', 'name'], 'text-font': LABEL_FONT, 'text-size': 10.5, 'text-offset': [0, 1.15], 'text-anchor': 'top', 'text-max-width': 11 },
      paint: { 'text-color': PALETTE[app.theme].label, 'text-halo-color': PALETTE[app.theme].halo, 'text-halo-width': 1.4 },
    });
  }
  bindHover(m, 'power-plants-dot', (p) => '<b>' + esc(p.name) + '</b> (' + esc(p.type) + ') <span class="badge-unverified">UNVERIFIED</span><br>' + esc(p.state || ''));
  m.on('click', 'power-plants-dot', (e) => {
    const p = e.features && e.features[0] && e.features[0].properties;
    if (!p) return;
    featureCard.show({
      title: p.name,
      kicker: (p.type || 'Power') + ' power plant',
      facts: [['State', p.state], ['Operator', p.operator], ['Notes', p.notes]],
      point: e.lngLat,
      source: p.source,
      unverified: true,
    });
  });
  applyVisibility();
  renderLegend();
}

/* Leaving Explore must not leave its overlays on the map under another mode. */
export function clearModeLayers() {
  const keys = ['capitals', 'rivers', 'lakes', 'highways', 'ranges', 'glaciers', 'parks', 'ramsar',
    'national-parks', 'sanctuaries', 'highways-sh', 'highways-expressway', 'highways-other',
    'cities', 'peaks', 'physiography', 'maritime',
    'intl-borders', 'coastline', 'railways', 'airports', 'urban-areas',
    'coalfields', 'coal-blocks', 'mineral-deposits', 'hydrocarbon-blocks',
    'critical-minerals', 'soils', 'climate-zones', 'power-plants', 'tropic', 'ist', 'graticule',
    ...COAL_GROUPS.map((g) => g.key), ...MINERAL_GROUPS.map((g) => g.key),
    ...CRITICAL_GROUPS.map((g) => g.key)];
  keys.forEach((k) => {
    app.layers[k] = false;
    const box = document.querySelector('[data-layer="' + k + '"]');
    if (box) box.checked = false;
  });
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
  if (app.highways) ensureHighways().catch(() => {});
  if (app.ranges) ensureRanges().catch(() => {});
  if (app.glaciers) ensureGlaciers().catch(() => {});
  if (app.parks) ensureParks().catch(() => {});
  if (app.ramsar) ensureRamsar().catch(() => {});
  if (app.cities) ensureCities().catch(() => {});
  if (app.peaks) ensurePeaks().catch(() => {});
  if (app.physiography) ensurePhysiography().catch(() => {});
  if (app.maritime) ensureMaritime().catch(() => {});
  if (app.intlBorders) ensureIntlBorders().catch(() => {});
  if (app.coastline) ensureCoastline().catch(() => {});
  if (app.railways) ensureRailways().catch(() => {});
  if (app.airports) ensureAirports().catch(() => {});
  if (app.urbanAreas) ensureUrbanAreas().catch(() => {});
  if (app.coalfields) ensureCoalfields().catch(() => {});
  if (app.coalBlocks) ensureCoalBlocks().catch(() => {});
  if (app.mineralDeposits) ensureMineralDeposits().catch(() => {});
  if (app.hydrocarbon) ensureHydrocarbonBlocks().catch(() => {});
  if (app.criticalMinerals) ensureCriticalMinerals().catch(() => {});
  if (app.lakes) ensureLakes().catch(() => {});
  if (app.soils) ensureSoils().catch(() => {});
  if (app.climateZones) ensureClimateZones().catch(() => {});
  if (app.powerPlants) ensurePowerPlants().catch(() => {});
  if (app.relief) setRelief(true).catch(() => {});
  if (app.gridGeo) ensureGrid();
  if (app.selectedId !== null) {
    m.setFeatureState({ source: 'states', id: app.selectedId }, { selected: true });
  }
  applyVisibility();
  applyPaints();
  renderLegend();
}
